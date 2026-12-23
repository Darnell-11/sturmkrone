// Patch 4.94A – Fighter-Licht, Ozean mit Planar-Spiegelung, Schiffs-Auftrieb, PBR-Inselboden, Kumulus-Wolken und Sonnenstrahlen, drei Grafikstufen
// mit EINER Shader-Fassung. Rein gerechnet (ohne Grafikkarte): Regeln und Zahlen, die im Browser nicht verloren gehen dürfen.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DataTexture, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { PIPELINE, QUALITY_IDS, QUALITY_TIERS, RENDER_LOOK, lowerTier, migrateTier, mobileDprCap, permutationKey, tierFeatures } from '../src/data/qualityTiers';
import { budgetConfig } from '../src/render/watchdog';
import { DECK_ROUGH, FIGHTER_HEX, FIGHTER_LIGHT, LANTERN_LIGHT, deckRoughness, deckWetTarget, godRayStrength, hexLinear, stormOf } from '../src/data/lightLook';
import { CLIFF_SLOPE_DEG, TERRAIN_BANDS, TERRAIN_ROUGH, cliffAmount, terrainLayerAt, terrainRoughness } from '../src/data/terrainLook';
import { OCEAN_DEPTH, SHALLOW_LIMIT_M, seaWeights } from '../src/data/oceanLook';
import { BUOY, bowPlunge, bowWaterline, buoyancy4 } from '../src/naval/buoyancy';
import { NO_MIRROR_LAYER, PlanarReflection, mirrorY, noMirror, planarShared } from '../src/render/planarReflection';
import { SHAFT, shaftAngleK, shaftHash } from '../src/render/glow';
import { toon, toonShared } from '../src/render/toon';
import { Ocean } from '../src/world/ocean';
import { sampleSky, newSkySample } from '../src/data/skyLook';
import { buildCoverField } from '../src/render/cloudField';
import { TERRAIN_2K_KINDS, TERRAIN_2K_SIZE, forgeSizeForTier } from '../src/graphics/pbrMaterialForge';

const src = (p: string) => readFileSync(p, 'utf8');

describe('4.94A Drei Grafikstufen, eine Shader-Fassung', () => {
  it('es gibt genau Kino Ultra, Hoch und Mobil Querformat – mit den Werten der Vorgabe', () => {
    expect([...QUALITY_IDS]).toEqual(['mobile', 'high', 'ultra']);
    expect(QUALITY_TIERS.ultra.label).toBe('Kino Ultra');
    expect(QUALITY_TIERS.high.label).toBe('Hoch');
    expect(QUALITY_TIERS.mobile.label).toBe('Mobil Querformat');
    // Pixel-Deckel
    expect(QUALITY_TIERS.ultra.dprCap).toBe(2);
    // 4.9.8a-Hotfix: am PC volle Pixeldichte (min(DPR, 2)) auch auf Hoch
    expect(QUALITY_TIERS.high.dprCap).toBe(2);
    expect(mobileDprCap(3)).toBe(1.25);
    expect(mobileDprCap(12)).toBe(1.5);
    // Schattenkarten 2048 / 1024 / 512
    expect(QUALITY_TIERS.ultra.shadows.mapSize).toBe(2048);
    expect(QUALITY_TIERS.high.shadows.mapSize).toBe(1024);
    expect(QUALITY_TIERS.mobile.shadows.mapSize).toBe(512);
    // Planar-Spiegelung nur auf Kino Ultra, in halber Auflösung
    expect(QUALITY_TIERS.ultra.planar).toBe(0.5);
    expect(QUALITY_TIERS.high.planar).toBe(0);
    expect(QUALITY_TIERS.mobile.planar).toBe(0);
    // Teilchendichte und Sonnenstrahlen steigen mit der Stufe
    expect(QUALITY_TIERS.mobile.particles).toBeLessThan(QUALITY_TIERS.high.particles);
    expect(QUALITY_TIERS.high.particles).toBeLessThan(QUALITY_TIERS.ultra.particles);
    expect(QUALITY_TIERS.mobile.fx.godRays).toBeLessThan(QUALITY_TIERS.high.fx.godRays);
    expect(QUALITY_TIERS.ultra.fx.godRays).toBe(1);
    expect(tierFeatures('ultra').waterReflections).toBe(3);
    expect(tierFeatures('high').waterReflections).toBe(2);
    expect(tierFeatures('mobile').waterReflections).toBe(1);
  });

  it('alles, was Programme bestimmt, ist für jede Stufe und jede Sparstufe identisch (kein Neuübersetzen beim Umschalten)', () => {
    const keys = new Set<string>();
    for (const q of QUALITY_IDS) for (let b = 0; b <= 3; b++) keys.add(permutationKey(budgetConfig(QUALITY_TIERS[q], b)));
    expect(keys.size).toBe(1);
    for (const q of QUALITY_IDS) {
      const c = QUALITY_TIERS[q];
      expect(c.shadows.enabled).toBe(true);
      expect(c.shadows.cascades).toBe(PIPELINE.cascades);
      expect(c.post.enabled && c.post.bloom && c.post.colorGrading && c.post.godRays).toBe(true);
      // 4.9.6a: Anti-Toon-PBR-Welt ohne Tusche-Konturen (kein Kanten-Effekt, keine Hüllen-Netze)
      expect(c.post.outlines).toBe(false);
      expect(c.lamps).toBeLessThanOrEqual(PIPELINE.lamps);
      expect(c.fx.wakeN).toBeLessThanOrEqual(PIPELINE.wake);
    }
    expect(QUALITY_TIERS.mobile.fx.tier).toBe(0);
    expect(QUALITY_TIERS.high.fx.tier).toBe(1);
    expect(QUALITY_TIERS.ultra.fx.tier).toBe(2);
  });

  it('der Renderer baut EINE Pipeline (fester Schlüssel), fasst beim Stufenwechsel kein Material an und ändert nie den Schattentyp', () => {
    const r = src('src/render/renderer.ts');
    expect(r).toContain("{ enabled: ready, tier: 'pipeline', budget: 0, mobile: false, samples: 0 }");
    const apply = r.slice(r.indexOf('applyQuality(tier: QualityTier'), r.indexOf('setPlanarScene('));
    expect(apply).not.toMatch(/needsUpdate/);
    expect(apply).toMatch(/sm\.enabled = true;/);
    // Schleifenlängen der Hilfsdurchgänge kommen aus PIPELINE, nicht aus der Stufe
    expect(src('src/render/gtao.ts')).toContain('DIRS: String(PIPELINE.ao.dirs), STEPS: String(PIPELINE.ao.steps)');
    expect(src('src/render/ssr.ts')).toContain('STEPS: String(PIPELINE.ssrSteps)');
    expect(r).toContain('samples: PIPELINE.godRaySamples');
    // Lichter: alle Laternenlichter bleiben sichtbar, das Schatten-Flag des ersten bleibt gesetzt
    const lamps = src('src/render/lamps.ts');
    expect(lamps).toContain('l.visible = true;');
    expect(lamps).toContain('this.lights[i].castShadow = i === 0;');
    // Kaskaden: Zahl fest, beim Wechsel nur Kartengröße, Reichweite, Takt
    const env = src('src/world/environment.ts');
    expect(env).toContain('cascades: PIPELINE.cascades');
    expect(env).not.toMatch(/disposeCsm/);
  });

  it('alte Stufennamen werden abgebildet; die automatische Senkung kennt drei Stufen', () => {
    expect(migrateTier('low')).toBe('mobile');
    expect(migrateTier('mid')).toBe('mobile');
    expect(migrateTier('high')).toBe('high');
    expect(migrateTier('max')).toBe('ultra');
    expect(migrateTier('ultra')).toBe('ultra');
    expect(migrateTier(7)).toBeNull();
    expect(lowerTier('ultra')).toBe('high');
    expect(lowerTier('high')).toBe('mobile');
    expect(lowerTier('mobile')).toBeNull();
    expect(forgeSizeForTier('ultra')).toBe(1024);
    expect(forgeSizeForTier('mobile')).toBe(512);
  });
});

describe('4.94A Fighter-Licht (ACES, Bloom, Terminator, zweifarbige Kante)', () => {
  it('Belichtung 1,08 am Tag und 1,16 zur goldenen Stunde und im Sturm; Bloom 0,92 / 0,36 / 0,52', () => {
    expect(RENDER_LOOK.exposure).toBe(1.08);
    expect(RENDER_LOOK.exposure * RENDER_LOOK.phaseExposure.goldeneStunde).toBeCloseTo(1.16, 9);
    expect(RENDER_LOOK.exposure * RENDER_LOOK.stormExposure).toBeCloseTo(1.16, 9);
    expect(RENDER_LOOK.bloom).toMatchObject({ threshold: 0.92, intensity: 0.36, radius: 0.52 });
    expect(src('src/render/renderer.ts')).toContain('this.gl.toneMapping = ACESFilmicToneMapping;');
    expect(stormOf(0, 1)).toBe(0);
    expect(stormOf(1, 0.3)).toBe(1);
  });

  it('Farben der Art Direction: Terminator #FF9A76, Kante #FFD89B / #9CC8FF, Ozean-Gegenkante #38BDF8, Laternen #FF9E44', () => {
    expect(FIGHTER_HEX).toMatchObject({ rimDay: '#FFD89B', rimNight: '#9CC8FF', rimOcean: '#38BDF8', terminator: '#FF9A76', lantern: '#FF9E44' });
    expect(LANTERN_LIGHT).toBe(0xff9e44);
    const lin = hexLinear('#FF9A76');
    expect(lin[0]).toBeCloseTo(1, 6);
    expect(lin[1]).toBeGreaterThan(lin[2]);
    expect(FIGHTER_LIGHT.rimDay[0]).toBeGreaterThan(FIGHTER_LIGHT.rimDay[2]);   // warm
    expect(FIGHTER_LIGHT.rimNight[2]).toBeGreaterThan(FIGHTER_LIGHT.rimNight[0]); // kühl
    expect(FIGHTER_LIGHT.rimOcean[2]).toBeGreaterThan(FIGHTER_LIGHT.rimOcean[0] * 10);
  });

  it('das Licht läuft über geteilte Uniforms: Figuren, Waffen und Schiffe behalten ihre Programme (kein neuer Schlüssel)', () => {
    const a = toon({ color: '#c08063', surface: 'skin' }), b = toon({ color: '#3A2618', surface: 'cloth' }), c = toon({ color: '#8899aa', surface: 'steel' });
    expect(new Set([a, b, c].map((m) => m.customProgramCacheKey())).size).toBe(1);
    // Planken mit und ohne Deck-Nässe: gleiches Programm (uSkDeckK ist ein Uniform)
    const dry = toon({ color: '#F2E4CE', puddles: 0.3, unique: true }), wet = toon({ color: '#F2E4CE', puddles: 0.3, unique: true, deck: 1 });
    expect(wet.customProgramCacheKey()).toBe(dry.customProgramCacheKey());
    const t = src('src/render/toon.ts');
    for (const u of ['uRimIntensity', 'uRimWarm', 'uRimCool', 'uSkTerm', 'uDeckWetness', 'uSkDeckK', 'uCausticsStrength']) expect(t).toContain(`uniform ${u === 'uRimWarm' || u === 'uRimCool' || u === 'uSkTerm' ? 'vec3' : 'float'} ${u};`);
    expect(toonShared.rimIntensity.value).toBeGreaterThan(0);
    // Wrap-Diffuse und Terminator stehen im Lichtmodell der Figuren, die Doppelkante im Figuren-Block
    expect(t).toMatch(/skNlW = \(nl \+ skWrap\) \/ \(1\.0 \+ skWrap\)/);
    expect(t).toMatch(/uRimWarm \* skLineW \+ uRimCool \* skLineC/);
  });

  it('nasse Planken: Rauheit 0,78 → 0,22; Seegang, Sturm und Regen machen das Deck nass', () => {
    expect(DECK_ROUGH).toEqual({ dry: 0.78, wet: 0.22 });
    expect(deckRoughness(0)).toBeCloseTo(0.78, 6);
    expect(deckRoughness(1)).toBeCloseTo(0.22, 6);
    expect(deckRoughness(0.5)).toBeGreaterThan(0.22);
    expect(deckWetTarget(1, 0.2, 0)).toBe(0);            // ruhige See: trocken
    expect(deckWetTarget(2.4, 0.9, 0)).toBeGreaterThan(0.95); // Sturm: ganz nass
    expect(deckWetTarget(1, 0.1, 0.8)).toBe(0.8);        // Regen allein
    expect(src('src/render/toon.ts')).toContain('r = mix(r, r * 0.282, uDeckWetness * uSkDeckK);');
    expect(0.78 * 0.282).toBeCloseTo(0.22, 2);
    expect(src('src/entities/ship/shipBuilder.ts').match(/deck: 1, \.\.\.deckKit\.pbr/g)?.length).toBe(3);
  });
});

describe('4.94A Ozean: Tiefe, Kaustiken, HDR- und Planar-Spiegelung', () => {
  it('bis 4 m Türkis, darunter Saphir – die Grenzen stehen als Daten und im Programmtext', () => {
    expect(SHALLOW_LIMIT_M).toBe(4);
    expect(OCEAN_DEPTH.shallow[1]).toBe(4);
    expect(OCEAN_DEPTH.mid[0]).toBe(4);
    for (const d of [0.2, 1, 2, 3, 3.9]) { const w = seaWeights(d, 20); expect(w.deep + w.abyss).toBeLessThan(0.001); }
    expect(seaWeights(9.5, 100).deep).toBeGreaterThan(0.99);
  });

  it('der Meeres-Shader trägt Planar-Bild, HDR-Umgebungskarte, Lichtnetz-Stärke und Stufe als Uniforms – ein Programm für alle Stufen', () => {
    const ocean = new Ocean();
    ocean.uniforms.uWaterN.value = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    const u = ocean.uniforms as unknown as Record<string, { value: unknown }>;
    for (const k of ['uQualityTier', 'uCausticsStrength', 'uWakeN', 'uSkEnv', 'uEnvOn', 'uPlanar', 'uPlanarVP', 'uUsePlanarReflection']) expect(u[k]).toBeDefined();
    expect(u.uPlanar).toBe(planarShared.uPlanar);
    expect(u.uUsePlanarReflection).toBe(planarShared.uUsePlanarReflection);
    const o = src('src/world/ocean.ts');
    expect(o).toContain('if (float(i) >= uWakeN) break;');
    expect(o).toContain('textureCubeUV(uSkEnv, R, skEr)');
    expect(o).toContain('uPlanarVP * vec4(vSkW.x, 0.0, vSkW.z, 1.0)');
    expect(o).not.toMatch(/this\.material = this\.makeMaterial\(\);\s*this\.mesh\.material/);
  });

  it('Planar-Spiegelung: gespiegelte Kamera, eigene Zeichen-Ebene statt Ein-/Ausblenden, kein Schnittebenen-Schalter', () => {
    expect(mirrorY(12, 0)).toBe(-12);
    expect(mirrorY(3, 1)).toBe(-1);
    const o = noMirror(new PerspectiveCamera());
    expect(o.layers.mask).toBe(1 << NO_MIRROR_LAYER);
    const pr = new PlanarReflection();
    expect(pr.camera.layers.mask).toBe(1);                // die Spiegelkamera sieht nur Ebene 0
    expect(pr.camera.layers.test(o.layers)).toBe(false);  // Meer, Himmel, Gischt fehlen im Spiegelbild
    const p = src('src/render/planarReflection.ts');
    expect(p).not.toMatch(/clippingPlanes/);
    expect(p).toMatch(/gl\.shadowMap\.autoUpdate = false;/);
    // Texturmatrix: ein Punkt auf der Wasserebene vor der Kamera landet im Bild (0 … 1)
    const cam = new PerspectiveCamera(55, 16 / 9, 0.1, 4800);
    cam.position.set(0, 10, 0); cam.lookAt(0, 0, -40); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const m = cam.matrixWorld.elements;
    const mc = pr.camera;
    mc.position.set(m[12], mirrorY(m[13], 0), m[14]);
    mc.up.set(m[4], -m[5], m[6]);
    mc.lookAt(new Vector3(m[12] - m[8], mirrorY(m[13] - m[9], 0), m[14] - m[10]));
    mc.fov = cam.fov; mc.aspect = cam.aspect; mc.near = cam.near; mc.far = 1400; mc.updateProjectionMatrix(); mc.updateMatrixWorld();
    const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const vp = bias.multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse);
    const e = vp.elements, x = 0, y = 0, z = -40;
    const w = e[3] * x + e[7] * y + e[11] * z + e[15];
    const u0 = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w, v0 = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w;
    expect(w).toBeGreaterThan(0);
    expect(u0).toBeCloseTo(0.5, 3);
    expect(v0).toBeGreaterThan(0); expect(v0).toBeLessThan(1);
    pr.dispose();
  });
});

describe('4.94A Schiffs-Auftrieb an vier Punkten', () => {
  const out = { heave: 0, pitch: 0, roll: 0 };
  it('Hub ist das Mittel der vier Punkte; die Welle hebt den Bug (negatives Stampfen) und das Bord', () => {
    buoyancy4(1, 1, 1, 1, 30, 8, out);
    expect(out).toEqual({ heave: 1, pitch: 0, roll: 0 });
    buoyancy4(1.5, 0.5, 1, 1, 30, 8, out);   // Welle unter dem Bug
    expect(out.heave).toBeCloseTo(1, 9);
    expect(out.pitch).toBeLessThan(0);
    expect(out.roll).toBe(0);
    buoyancy4(1, 1, 1.4, 0.6, 30, 8, out);   // Welle unter Backbord
    expect(out.pitch).toBe(0);
    expect(out.roll).toBeGreaterThan(0);
    // große Schiffe stampfen bei gleicher Welle weniger
    const small = buoyancy4(1.5, 0.5, 1, 1, 15, 5, { heave: 0, pitch: 0, roll: 0 }).pitch;
    const big = buoyancy4(1.5, 0.5, 1, 1, 70, 16, { heave: 0, pitch: 0, roll: 0 }).pitch;
    expect(Math.abs(big)).toBeLessThan(Math.abs(small));
  });

  it('Eintauchen nur bei hoher Fahrt gegen eine Welle über der Bug-Wasserlinie', () => {
    const line = bowWaterline(0, 0, 30);
    expect(line).toBe(BUOY.draft);
    expect(bowPlunge(line + 2, line, 12)).toBe(1);
    expect(bowPlunge(line + 2, line, 3)).toBe(0);     // langsam: kein Eintauchen
    expect(bowPlunge(line + 0.1, line, 12)).toBe(0);  // ruhige See: kein Eintauchen
    expect(bowPlunge(line + 0.9, line, 8)).toBeGreaterThan(0);
    // Bug schon unten (positives Stampfen): die Wasserlinie liegt tiefer, die Welle steht höher darüber
    expect(bowWaterline(0, 0.1, 30)).toBeLessThan(line);
    const s = src('src/entities/ship/ship.ts');
    // 4.9.8c-1: neun Auftriebspunkte im festen 60-Hz-Takt statt vier je Bild (`naval/seaState.ts`); `buoyancy4` bleibt als reine Rechnung
    expect(s).toContain('seaBuoyancy(_seaH, n, L, W, this.buoy)');
    expect(src('src/world/seaWorld.ts')).toContain('s.bowPlunge > 0.22');
  });
});

describe('4.94A Inselboden in vier Schichten', () => {
  it('Gezeitenzone bis 1,4 m (Rauheit ~0,18), Strand bis 4,5 m (~0,82), darüber Tropenboden; Klippen ab 38°', () => {
    expect(TERRAIN_BANDS).toEqual({ tidal: 1.4, beach: 4.5 });
    expect(CLIFF_SLOPE_DEG).toBe(38);
    expect(terrainLayerAt(0.4, 5)).toBe('tidal');
    expect(terrainLayerAt(2.5, 5)).toBe('beach');
    expect(terrainLayerAt(8, 10)).toBe('soil');
    expect(terrainLayerAt(8, 50)).toBe('cliff');
    expect(terrainLayerAt(0.5, 60)).toBe('cliff');
    expect(cliffAmount(30)).toBe(0);
    expect(cliffAmount(38)).toBeGreaterThan(0.2);
    expect(cliffAmount(38)).toBeLessThan(0.8);
    expect(cliffAmount(45)).toBe(1);
    expect(terrainRoughness(0.2, 0)).toBeCloseTo(TERRAIN_ROUGH.tidal, 2);
    expect(terrainRoughness(3, 0)).toBeCloseTo(TERRAIN_ROUGH.beach, 2);
    expect(terrainRoughness(9, 0)).toBeCloseTo(TERRAIN_ROUGH.soil, 2);
    expect(terrainRoughness(9, 60)).toBeCloseTo(TERRAIN_ROUGH.cliff, 2);
  });

  it('die Schichten stehen im Gelände-Programm; 2K-Karten kommen erst nach dem Hauptmenü über den AssetStreamingPool', () => {
    const t = src('src/render/toon.ts');
    expect(t).toContain('TERRAIN_BANDS.tidal');
    expect(t).toContain('TERRAIN_SLOPE.start');
    expect(t).toMatch(/Moos-Adern/);
    expect(TERRAIN_2K_SIZE).toBe(2048);
    expect(TERRAIN_2K_KINDS).toContain('sand');
    const w = src('src/world/seaWorld.ts');
    expect(w).toContain("assetPool.get('forge:terrain2k'");
    // nur nach Hauptmenü UND Vorwärmen (armTerrain2k) und nur auf Kino Ultra
    expect(w).toMatch(/if \(this\.env\.fx\.tier >= 2\) void this\.streamTerrain2k\(\)/);
    expect(src('src/core/game.ts')).toMatch(/this\.warmExtras\?\.then\(\(\) => this\.world\.armTerrain2k\(\)\)/);
    expect(src('src/main.ts')).not.toMatch(/forgeUpgrade|streamTerrain2k/);
  });
});

describe('4.94A Wolken und Sonnenstrahlen', () => {
  it('Sonnenstrahlen: nur mit Sonne und Wolkenlücken, zur goldenen Stunde stärker, winkelabhängig, im bestehenden Kegel-Pool', () => {
    expect(godRayStrength(0, 0, 0, 0.5)).toBe(0);                 // Nacht
    expect(godRayStrength(1, 1, 0, 1)).toBeLessThan(0.1);         // geschlossene Decke
    const clear = godRayStrength(1, 0, 0, 0.05), broken = godRayStrength(1, 0.1, 0, 0.5);
    expect(broken).toBeGreaterThan(clear);
    expect(godRayStrength(1, 0.1, 1, 0.5)).toBeGreaterThanOrEqual(broken);
    expect(shaftAngleK(1)).toBe(1);
    expect(shaftAngleK(-1)).toBeCloseTo(0.24, 6);
    expect(shaftAngleK(0)).toBeGreaterThan(shaftAngleK(-1));
    for (let i = -5; i < 5; i++) { const h = shaftHash(i, i * 3 + 1); expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(1); }
    expect(shaftHash(4, 9)).toBe(shaftHash(4, 9));
    expect(SHAFT.far).toBeGreaterThan(SHAFT.near);
    const g = src('src/render/glow.ts');
    expect(g).toContain('put(C, fx - dir.x * len');      // derselbe Kegel-Pool wie die Laternen
    expect(g).not.toMatch(/new InstancedMesh|makeLayer\(scene, MAX_SHAFT/);
    expect(src('src/render/flameShaders.ts')).toContain('iSize.y < 0.0 ? uShaftDir');
  });

  it('der Himmel zeichnet Kumulus mit Silberrand und goldener Lichtkurve; die Luft streut Rayleigh und Mie', () => {
    // Update 6.0: die Wolken sind echte Körper (Strahlenmarsch in render/cloudPass.ts) statt gemalter Schichten – die Absicht bleibt dieselbe
    const s = src('src/world/sky.ts'), m = src('src/render/cloudPass.ts');
    // Kumulus: quellende Ballen (Worley), Eigenschatten zum Licht, runde Kuppen über flacher Basis
    expect(m).toMatch(/float worley\(vec3 p, float per\)/);
    expect(m).toMatch(/lp \+= uLight \* ls;/);
    expect(m).toMatch(/smoothstep\(0\.0, 0\.05, hn\)/);
    // Silberrand: dünne, durchleuchtete Säume zur Sonne hin
    expect(s).toMatch(/lining = uSunCol \* a \* thin \* pow\(max\(cs, 1e-4\)/);
    expect(s).toMatch(/c \+= lining \*/);
    // goldene Lichtkurve: abends sind die Wolken klar wärmer als mittags (Rot gegen Blau, linear)
    const day = sampleSky(12.5, newSkySample()), eve = sampleSky(17.7, newSkySample());
    expect(eve[30] / eve[32]).toBeGreaterThan(3 * (day[30] / day[32]));
    // Bedeckung: das Feld ist gleichverteilt, eine Schwelle 1 − x lässt genau den Anteil x bewölkt
    const f = buildCoverField(96);
    for (const x of [0.2, 0.5, 0.8]) expect(f.filter((v) => v / 256 > 1 - x).length / f.length).toBeCloseTo(x, 1);
    // Luft: Rayleigh und Mie, im Dunst der Welt und am Himmel
    const a = src('src/render/atmosphere.ts');
    expect(a).toContain('skMie');
    expect(a).toContain('skRay');
    expect(s).toContain('skMieG');
    expect(QUALITY_TIERS.mobile.fx.cloudOctaves).toBeLessThan(5); // Mobil: eine Wolkenschicht
    expect(QUALITY_TIERS.ultra.fx.cloudOctaves).toBe(6);
  });
});
