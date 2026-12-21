import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CustomBlending, DoubleSide, OneFactor, OneMinusSrcAlphaFactor } from 'three';
import {
  AAA_VFX_SHADERS, FLIPBOOK_FRAG, LIGHTNING_FRAG, LIGHTNING_VERT, RIBBON_FRAG, RIBBON_VERT, FLIPBOOK_VERT, VFX_PAL, VFX_PALETTES,
  flipbookMaterial, lightningMaterial, ribbonMaterial, vfxRamp,
} from '../src/vfx/aaaVfxShaders';
import { AAA_VFX, BoltPool, RibbonPool, boltBranch, ribbonSpec } from '../src/vfx/aaaVfxPools';
import { AAA_FX, AAA_LOOK, FLIP_LOOK, SHIP_FX, cannonPairs, jetLen, muzzleSide, sailRibbonPlan } from '../src/entities/ship/shipEffects';
import { SHIP_EFFECT_IDS } from '../src/data/shipCosmetics';
import { FLIPBOOK_IDS } from '../src/render/vfxFlipbookPool';

// 4.9.8c-12: AAA-Endgame-VFX – drei dedizierte Shader (+3 Programme), turbulente Flipbooks, Kanonen-Kegel an offenen Pforten,
// Flammen-Vorhänge und Schleier an gesetzten Segeln, dicke 3D-Blitze.

const src = (p: string) => readFileSync(p, 'utf8');
const LUM = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe('4.9.8c-12 – drei Shader', () => {
  const mats = [ribbonMaterial(), flipbookMaterial(), lightningMaterial()];

  it('genau drei neue Programme, jedes ein wiederverwendetes Einzelmaterial, vormultipliert gemischt', () => {
    expect(AAA_VFX_SHADERS).toEqual(['VfxErosionRibbonShader', 'VfxTurbulentFlipbookShader', 'VfxLightningArcShader']);
    expect(mats.map((m) => m.userData.vfx12)).toEqual([...AAA_VFX_SHADERS]);
    // Singleton: ein zweiter Aufruf liefert dasselbe Material (= dasselbe Programm)
    expect(ribbonMaterial()).toBe(mats[0]);
    expect(flipbookMaterial()).toBe(mats[1]);
    expect(lightningMaterial()).toBe(mats[2]);
    for (const m of mats) {
      expect(m.type).toBe('ShaderMaterial');
      expect(m.transparent).toBe(true);
      expect(m.depthWrite).toBe(false);
      expect(m.toneMapped).toBe(false);
      expect(m.fog).toBe(false);
      expect(m.lights).toBe(false);
      expect(m.side).toBe(DoubleSide);
      expect(m.blending).toBe(CustomBlending);
      expect([m.blendSrc, m.blendDst]).toEqual([OneFactor, OneMinusSrcAlphaFactor]);
      expect(m.forceSinglePass).toBe(true);
    }
    // keine weiteren ShaderMaterial-Programme in den neuen Modulen
    const all = src('src/vfx/aaaVfxShaders.ts') + src('src/vfx/aaaVfxPools.ts') + src('src/render/vfxFlipbookPool.ts');
    expect(all.match(/new ShaderMaterial\(/g)?.length ?? 0).toBe(1);
  });

  it('Bänder: zwei gegenläufige Rauschlagen, Domain-Warping, harte Erosion, Fresnel, Wind und Fahrt', () => {
    expect(RIBBON_VERT).toMatch(/uWind/);
    expect(RIBBON_VERT).toMatch(/uShipSpeed/);
    expect(RIBBON_FRAG).toMatch(/uNoise/);
    // zwei Lagen mit entgegengesetztem Lauf
    expect(RIBBON_FRAG.match(/texture2D\(uNoise/g)!.length).toBeGreaterThanOrEqual(3);
    expect(RIBBON_FRAG).toMatch(/-\s*uTime|uTime\s*\*\s*-/);
    expect(RIBBON_FRAG).toMatch(/smoothstep/);
    expect(RIBBON_FRAG).toMatch(/skRamp/);
  });

  it('Flipbook: Überblenden N → N+1, Erosion am Lebensende, Rauch mit Licht und Schatten', () => {
    expect(FLIPBOOK_VERT).toMatch(/aUvB/);
    expect(FLIPBOOK_FRAG).toMatch(/mix\(/);
    expect(FLIPBOOK_FRAG).toMatch(/uAtlas/);
    expect(FLIPBOOK_FRAG).toMatch(/skRamp/);
  });

  it('Blitz: dicker Kern, Korona, Flackern', () => {
    expect(LIGHTNING_VERT).toMatch(/aSide/);
    expect(LIGHTNING_FRAG).toMatch(/uTime/);
    expect(LIGHTNING_FRAG).toMatch(/skRamp/);
  });

  it('Shader-Fallen: pow und sqrt nur mit max(…), smoothstep nie mit umgekehrten festen Rändern', () => {
    for (const g of [RIBBON_VERT, RIBBON_FRAG, FLIPBOOK_VERT, FLIPBOOK_FRAG, LIGHTNING_VERT, LIGHTNING_FRAG]) {
      for (const m of g.matchAll(/\b(pow|sqrt)\(([^,)]*)/g)) expect(m[2], m[0]).toMatch(/^max\(|^\d|^clamp\(|^abs\(/);
      for (const m of g.matchAll(/smoothstep\(\s*(-?\d*\.?\d+)\s*,\s*(-?\d*\.?\d+)\s*,/g)) expect(Number(m[1]), m[0]).toBeLessThan(Number(m[2]));
    }
  });

  it('HDR-Rampe: Kern der leuchtenden Paletten > 1,6, Rauch und Abgrund dunkel; CPU-Rampe stetig', () => {
    for (const p of ['hellfire', 'ghostfire', 'storm', 'royal', 'blood', 'ember'] as const) expect(LUM(VFX_PALETTES[p][0]), p).toBeGreaterThan(1.6);
    expect(Math.max(...VFX_PALETTES.abyss[0])).toBeLessThan(0.3);
    expect(Math.max(...VFX_PALETTES.smoke[0])).toBeLessThan(1);
    const a = vfxRamp('hellfire', 0.5), b = vfxRamp('hellfire', 0.5001);
    for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(0.01);
    expect(vfxRamp('storm', 1)).toEqual([...VFX_PALETTES.storm[0]]);
    expect(vfxRamp('storm', -5)).toEqual([...VFX_PALETTES.storm[2]]);
  });
});

describe('4.9.8c-12 – Pools', () => {
  it('Bänder: begrenzt, dunkle Vorhänge zuerst, nach dem Hochladen leer, keine neuen Puffer', () => {
    const p = new RibbonPool();
    const s = ribbonSpec();
    const buf = p.geo.getAttribute('position').array;
    s.dark = false;
    expect(p.ribbon(s)).toBe(true);
    s.dark = true;
    expect(p.ribbon(s)).toBe(true);
    expect(p.stats.dropped).toBe(0);
    for (let i = 0; i < AAA_VFX.ribbonCap + 10; i++) p.ribbon(s);
    expect(p.n).toBe(AAA_VFX.ribbonCap);
    expect(p.stats.dropped).toBe(12);
    p.flush();
    expect(p.stats.last).toBe(AAA_VFX.ribbonCap);
    expect(p.n).toBe(0);
    expect(p.geo.getAttribute('position').array).toBe(buf);
    // ungültige Länge verwirft still
    s.len = 0;
    expect(p.ribbon(s)).toBe(false);
  });

  it('Blitz-Äste deterministisch; Blitze altern und verschwinden', () => {
    const pts = new Float32Array([0, 0, 0, 1, 0.2, 0, 2, 0, 0.1, 3, 0.1, 0, 4, 0, 0]);
    const a = new Float32Array(AAA_VFX.boltPts * 3), b = new Float32Array(AAA_VFX.boltPts * 3);
    const na = boltBranch(pts, 5, 2, 1.5, 1234, 5, a), nb = boltBranch(pts, 5, 2, 1.5, 1234, 5, b);
    expect(na).toBe(nb);
    expect([...a.slice(0, na * 3)]).toEqual([...b.slice(0, nb * 3)]);
    for (const v of a.slice(0, na * 3)) expect(Number.isFinite(v)).toBe(true);
    const B = new BoltPool();
    B.bolt(pts, 5, 0.2, 0.15, VFX_PAL.storm, 1.5, 7, 2);
    expect(B.stats.spawned).toBeGreaterThanOrEqual(2);
    const cam = { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 5, 10, 1] } } as unknown as import('three').Camera;
    B.flush(0.016, cam);
    expect(B.stats.alive).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < 20; i++) B.flush(0.05, cam);
    expect(B.stats.alive).toBe(0);
  });
});

describe('4.9.8c-12 – Flipbooks', () => {
  const man = JSON.parse(src('public/assets/vfx/manifest.json'));

  it('turbulent und mächtig: jedes Bild füllt 70 – 85 % der Zelle, Rand frei', () => {
    expect(man.version).toBeGreaterThanOrEqual(2);
    for (const id of FLIPBOOK_IDS) {
      const e = man.atlases[id];
      expect(e.stats.length, id).toBe(16);
      let mean = 0;
      for (const f of e.stats) {
        expect(f.extent, `${id}`).toBeGreaterThanOrEqual(0.6);
        expect(f.extent, `${id}`).toBeLessThanOrEqual(0.92);
        expect(f.edge, `${id}`).toBeLessThan(0.02);
        mean += f.extent / 16;
      }
      expect(mean, id).toBeGreaterThanOrEqual(0.7);
      expect(mean, id).toBeLessThanOrEqual(0.85);
    }
  });

  it('jede Effekt-Palette existiert; Rauch des Blutmonds ist Abgrund', () => {
    for (const id of SHIP_EFFECT_IDS) {
      const L = FLIP_LOOK[id];
      for (const p of [L.pal, L.smokePal, L.tailPal, L.sparkPal]) expect(VFX_PAL[p], `${id} ${p}`).toBeGreaterThanOrEqual(0);
      expect(L.ball).toBe('ember_burst');
    }
    expect(FLIP_LOOK.bloodmoon_abyss.smokePal).toBe('abyss');
    expect(FLIP_LOOK.ghostfire.pal).toBe('ghostfire');
  });
});

describe('4.9.8c-12 – Kanonen-Kegel nur an offenen Pforten', () => {
  it('Mündungen stammen nur aus den Geschütz-Listen des Gold-Masters, Leviathan 14 je Seite + Bug passen in den Deckel', () => {
    const b = src('src/entities/ship/shipBuilder.ts');
    expect(b).toMatch(/const mz = gfit \? \[\.\.\.gfit\.muzzlesL, \.\.\.gfit\.muzzlesR, \.\.\.gfit\.bowMuzzles\] : \[\];/);
    expect(SHIP_FX.muzzleMax).toBeGreaterThanOrEqual(14 * 2 + 2);
    // der Rig zeichnet Kegel nur für diese Anker (cos.muzzles), nie für Pforten-Positionen
    const s = src('src/entities/ship/shipEffects.ts');
    const tick = s.slice(s.indexOf('private aaaTick'), s.indexOf('private flipShot'));
    expect(tick).toMatch(/const M = this\.cos\.muzzles/);
    expect(tick).not.toMatch(/ports|gmOpenOf/);
  });

  it('Kegel 1,5 – 2,2 m (seit 4.9.8c-13), pulsierend; Seiten und Rohr-zu-Rohr-Paare nur auf derselben Bordseite', () => {
    // 4.9.8c-13: schlanke Zungen 1,5 – 2,2 m, Vorhänge 1,1 – 2,4 m (seidige Schleier statt Tücher)
    expect(jetLen(0)).toBeCloseTo(1.5, 6);
    expect(jetLen(1)).toBeCloseTo(2.2, 6);
    expect(jetLen(Number.NaN)).toBeCloseTo(1.5, 6);
    expect(muzzleSide(3.2)).toBe(1);
    expect(muzzleSide(-3.2)).toBe(-1);
    expect(muzzleSide(0.2)).toBe(0);
    const pairs: number[] = [];
    cannonPairs([-1, -1, -1, 1, 1, 0, 0], pairs);
    expect(pairs).toEqual([0, 1, 1, 2, 3, 4]);
    cannonPairs([0], pairs);
    expect(pairs).toEqual([]);
    expect(AAA_LOOK.hellfire.jaw).toBe(true);
  });
});

describe('4.9.8c-12 – Segel-Bänder gerefft gegen gesetzt', () => {
  const o = { on: false, h: 0, veil: 0 };

  it('gerefft: keine Bänder (nur Glimmen und Rauch an der Rah); gesetzt: Vorhang 1,1 – 2,4 m (seit 4.9.8c-13)', () => {
    for (const id of SHIP_EFFECT_IDS) {
      const L = AAA_LOOK[id];
      sailRibbonPlan(0.15, 12, L, o);
      expect(o.on, id).toBe(false);
      expect(o.h + o.veil).toBe(0);
      sailRibbonPlan(AAA_FX.reefRibbon - 0.01, 12, L, o);
      expect(o.on, id).toBe(false);
      sailRibbonPlan(1, 0, L, o);
      expect(o.on, id).toBe(true);
      expect(o.h).toBeGreaterThanOrEqual(1.1 * Math.min(1, L.curtain) - 1e-9);
      expect(o.h).toBeLessThanOrEqual(2.4 + 1e-9);
      expect(o.veil).toBe(0);
    }
    sailRibbonPlan(1, 0, AAA_LOOK.hellfire, o);
    expect(o.h).toBeCloseTo(2.4, 6);
  });

  it('bei Fahrt: Schleier 5 – 10 m nach achtern, wächst mit dem Tempo', () => {
    sailRibbonPlan(1, AAA_FX.veilFull, AAA_LOOK.hellfire, o);
    expect(o.veil).toBeCloseTo(10, 6);
    sailRibbonPlan(1, AAA_FX.veilMin + 0.5, AAA_LOOK.hellfire, o);
    const slow = o.veil;
    expect(slow).toBeGreaterThan(5 - 1e-9);
    sailRibbonPlan(1, AAA_FX.veilMin + 4, AAA_LOOK.hellfire, o);
    expect(o.veil).toBeGreaterThan(slow);
    sailRibbonPlan(1, Number.NaN, AAA_LOOK.hellfire, o);
    expect(o.veil).toBe(0);
  });

  it('das Unterkanten-Glühen färbt nur das untere Drittel (gleiches Segel-Programm), das Tuch-Leuchten ist leise', () => {
    const f = src('src/render/flags.ts');
    expect(f).toMatch(/uniform vec3 uHem;/);
    expect(f).toMatch(/smoothstep\(0\.6, 1\.0, skEy\)/);
    expect(SHIP_FX.sailGlow[1]).toBeLessThanOrEqual(0.03);
    // der Rig liest den Segelstand je Segel (scale.y des Segels), nicht den Gesamtwert
    const s = src('src/entities/ship/shipEffects.ts');
    expect(s).toMatch(/reef = e0\.parent \? e0\.parent\.scale\.y : 1/);
  });

  it('Segel-Geometrie aus 4.9.8c-11 unverändert (Trapez, Stufen-Reffen, Besan, keine Vorsegel)', () => {
    const b = src('src/entities/ship/shipBuilder.ts');
    expect(b).toMatch(/gmSpanker = !!GL && c\.masts\.length >= 3/);
    expect(b).not.toMatch(/jibSail|foreStaysail|vorsegel\(/i);
  });
});

describe('4.9.8c-12 – Budgets', () => {
  it('0 Meshy- und 0 ElevenLabs-Credits, 655 geschützte Dateien', () => {
    const led = src('tools/ships/credits_498c12.md');
    const rows = led.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    expect(rows.length).toBe(0);
    expect(led).toMatch(/Meshy: 0 Credits/);
    expect(led).toMatch(/ElevenLabs: 0 Credits/);
    expect(led).toMatch(/655 \/ 655/);
  });
});
