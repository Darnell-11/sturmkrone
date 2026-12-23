// Patch 4.9.8a-Polish – Ankerglück-Nähte (Treppen-Absätze, durchgehende Stützmauern), ruhige Schatten (Hysterese, Kachelmitte, CSM-Stufe),
// Regen drinnen aus und feiner, dunklere Nächte mit weicherem Lampenlicht, Wetterstufe Orkan über dem Sturm, Bass-Punch der schweren Klänge.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, MeshDepthMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BANK, PUNCH_SOUNDS, RETIRED_SOUNDS, dbToGain, punchCurve, resolveSound, type AudioManifest } from '../src/audio/AudioSampleBank';
import { ORKAN_AUDIO } from '../src/audio/islandSoundscape';
import { ORKAN, WEATHER, WEATHER_IDS } from '../src/data/world';
import { LAMP_CULL, LampShadowCull, nearSphere, partitionNear } from '../src/render/lampShadowCull';
import { installShaderPool } from '../src/render/shaderPool';
import { LAMP_LOOK, LAMP_SHADOW, LampPool, lampShared } from '../src/render/lamps';
import { LOD_BAND, shadowBand, showLimit } from '../src/render/lodBand';
import { RETAIN, retainMiter } from '../src/world/anker/ankerFort';
import { CSM_DIR_STEP, NIGHT_ENV_CUT, NIGHT_FILL_CUT } from '../src/world/environment';
import { RAIN_FALL } from '../src/render/fxShaderParts';
import { ORKAN_RAIN, RAIN_TILT, rainWind, Weather, type RainLook } from '../src/world/weather';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const look = (): RainLook => ({ horizon: new Color(0.5, 0.55, 0.65), lit: 0.6, sunK: 0.4, sunDir: new Vector3(0, 1, 0) });

function rain(id: 'sturm' | 'orkan', indoor = 0) {
  const scene = new Scene(), w = new Weather(scene), cam = new PerspectiveCamera();
  w.auto = false;
  w.setMaxDrops(2600);
  w.setWeather(id, true);
  w.indoor = indoor;
  w.render(1, cam, look());
  const d0 = (w as unknown as { drift: Vector3 }).drift.clone();
  w.render(1.05, cam, look());
  const d1 = (w as unknown as { drift: Vector3 }).drift.clone();
  return { w, drawn: w.dropsDrawn, drift: d1.sub(d0).length() };
}

describe('Orkan über dem Sturm', () => {
  const S = WEATHER.sturm, O = WEATHER.orkan;
  it('der Sturm bleibt unverändert, der Orkan ist dunkler, nässer, rauer und seltener', () => {
    expect(S).toEqual({ label: 'Sturm', clouds: 1, cloudDark: 0.88, visibility: 0.4, grey: 0.8, rain: 1, waves: 2.7, wind: 1, lightning: 8, light: 0.36, weight: 0.8, fury: 0 });
    expect(WEATHER_IDS).toContain('orkan');
    expect(O.fury).toBe(1);
    expect(O.cloudDark).toBeGreaterThan(S.cloudDark);
    expect(O.light).toBeLessThan(S.light);
    expect(O.visibility).toBeLessThan(S.visibility);
    expect(O.waves).toBeGreaterThan(S.waves);
    expect(O.lightning).toBeGreaterThan(S.lightning);
    // selten im Wechsel: höchstens ein Sechstel des Sturms
    expect(O.weight).toBeLessThanOrEqual(S.weight / 6);
    for (const id of WEATHER_IDS) if (id !== 'orkan') expect(WEATHER[id].fury, id).toBe(0);
  });

  it('Orkan-Regen: dichter und schräger als im Sturm, aber immer sichtbar fallend, drinnen kein einziger Tropfen', () => {
    const s = rain('sturm'), o = rain('orkan');
    expect(o.drawn).toBeGreaterThan(s.drawn * 1.3);
    // Update 6.0: quer zum Blick peitscht der Orkan-Regen schräger als der Sturm, höchstens `RAIN_TILT.tilt` gegen das Lot; in Blickrichtung davon
    // läuft er kaum (sonst zielen alle Fäden auf einen Punkt im Bild: Sternentunnel statt Regen)
    const at = (fury: number, d: number) => { const v = rainWind(1, fury, Math.sin(d), Math.cos(d), 0, 1, { x: 0, z: 0 }); return { x: v.x, z: v.z, h: Math.hypot(v.x, v.z) }; };
    expect(at(1, Math.PI / 2).h).toBeGreaterThan(at(0, Math.PI / 2).h * 1.3);
    for (let d = 0; d < 6.3; d += 0.1) for (const f of [0, 1]) {
      const v = at(f, d);
      expect(Math.atan2(v.h, RAIN_FALL) * 57.3).toBeLessThanOrEqual(RAIN_TILT.tilt + 0.1);
      expect(v.z).toBeLessThanOrEqual(RAIN_TILT.away + 1e-9); expect(v.x * Math.sin(d)).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(o.drift).toBeGreaterThan(0); expect(ORKAN_RAIN.slant).toBeGreaterThan(1.4);
    expect(rain('orkan', 1).drawn).toBe(0);
    expect(rain('sturm', 1).drawn).toBe(0);
  });

  it('der Titel-Halt setzt die Orkan-Stärke zurück (sauberer Rückweg ins Hauptmenü)', () => {
    const { w } = rain('orkan');
    expect(w.p.fury).toBeGreaterThan(0.99);
    w.hold({ rain: 0 }, true);
    expect(w.p.fury).toBe(0);
  });

  it('Land, See und Klang: nur Zuschläge auf vorhandene Werte, in maßvollen Grenzen', () => {
    for (const v of [ORKAN.wet, ORKAN.plantWind]) { expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(1); }
    expect(ORKAN.veilR[0]).toBeLessThan(ORKAN.veilR[1]);
    // 4.9.8a-Final: Orkan-Klang auf Wunsch voller (Wind 0,45, Regen 0,4) – Grenze 0,35 → 0,5
    for (const k of ['wind', 'sea', 'rain', 'sail', 'bow'] as const) { expect(ORKAN_AUDIO[k]).toBeGreaterThan(0); expect(ORKAN_AUDIO[k]).toBeLessThanOrEqual(0.5); }
    expect(ORKAN_AUDIO.bowHz).toBeGreaterThan(1);
    expect(ORKAN_AUDIO.gustK).toBeGreaterThan(0);
    expect(ORKAN_AUDIO.gustK).toBeLessThan(1);
  });

  it('alle Stellen, die den Sturm kennen, kennen auch den Orkan', () => {
    const game = read('src/core/game.ts'), sea = read('src/world/seaWorld.ts');
    expect(game).toMatch(/target === 'sturm' \|\| env\.weather\.target === 'orkan'/);
    expect(game).toMatch(/storm: wp\.fury/);
    // 4.9.8c-7: das laufende Wetter (`weather.target`), nicht der Speicherwert – ein Admin-Orkan zählt mit, wird aber nie gespeichert
    expect(sea).toMatch(/weather\.target === 'sturm' \|\| this\.env\.weather\.target === 'orkan'/);
  });
});

describe('Bass-Punch', () => {
  const m498 = JSON.parse(read('public/audio/498a/manifest.json')) as AudioManifest;
  const main = JSON.parse(read('public/audio/audio-manifest.json')) as AudioManifest;
  const m496 = JSON.parse(read('public/audio/496b/manifest.json')) as AudioManifest;

  it('Sättigung: weich, punktsymmetrisch, monoton und nie über ±1', () => {
    const c = punchCurve(BANK.punch.drive);
    expect(c.length % 2).toBe(1);
    expect(Math.abs(c[(c.length - 1) / 2])).toBeLessThan(1e-6);
    expect(c[0]).toBeCloseTo(-1, 6);
    expect(c[c.length - 1]).toBeCloseTo(1, 6);
    for (let i = 1; i < c.length; i++) expect(c[i]).toBeGreaterThan(c[i - 1]);
    for (let i = 0; i < c.length; i++) expect(c[i]).toBeCloseTo(-c[c.length - 1 - i], 6);
  });

  it('Band 55 – 110 Hz, maßvolle Anhebung, Spitzen unter dem Begrenzer gehalten', () => {
    const P = BANK.punch;
    expect(P.bandHz).toEqual([55, 110]);
    expect(P.shelfHz).toBeGreaterThanOrEqual(55);
    expect(P.shelfHz).toBeLessThanOrEqual(110);
    expect(P.shelfDb).toBeGreaterThan(0);
    expect(P.shelfDb).toBeLessThanOrEqual(4);
    expect(P.wet).toBeLessThanOrEqual(0.4);
    // die Anhebung wird mit dem Ausgangs-Trim ausgeglichen: Summe ≤ +2 dB
    expect(P.shelfDb + P.trimDb).toBeLessThanOrEqual(2);
    expect(dbToGain(P.trimDb)).toBeLessThan(1);
  });

  it('nur schwere Kampfklänge – jeder hat eine Aufnahme, keine Stimmen, Schritte, Oberfläche, Wetter oder Umgebung', () => {
    const has = (id: string) => !!(m498.sounds[id] ?? main.sounds[id] ?? m496.sounds[id]);
    for (const id of PUNCH_SOUNDS) {
      expect(resolveSound(id), id).toBe(id);
      expect(RETIRED_SOUNDS[id], id).toBeUndefined();
      expect(has(id), id).toBe(true);
      expect(id).not.toMatch(/^(voice|step|p496\.step|u\.|ui\.|w\.|z\.|amb\.)/);
    }
    for (const id of ['s.cannon', 'fist.bone', 'k.swing_heavy', 'ult.subpunch']) expect(PUNCH_SOUNDS.has(id), id).toBe(true);
    for (const id of ['k.swing_light', 'k.hit', 'w.thunder', 'u.click']) expect(PUNCH_SOUNDS.has(id), id).toBe(false);
  });

  it('Großschwert-Treffer erzwingen den Punch, die Kette hängt vor dem Effekt-Bus (nicht im Schiffsinneren)', () => {
    const a = read('src/audio/audio.ts'), b = read('src/audio/AudioSampleBank.ts');
    expect(a).toMatch(/name === 'hit' && \(weapon \?\? this\.weapon\) === 'grossschwert'/);
    expect(b).toMatch(/bus === 'sfx' && !o\.inside && !o\.room/);
    expect(b).toMatch(/this\.punchIn = this\.buildPunch\(c, sfx\)/);
  });
});

describe('Ruhige Schatten', () => {
  it('Hysterese: an innerhalb der Reichweite, aus erst dahinter – kein Blinken an der Grenze', () => {
    const on = 30, edge = 30.5 ** 2, inside = 29.5 ** 2;
    expect(shadowBand(inside, on, false)).toBe(true);
    expect(shadowBand(edge, on, false)).toBe(false);
    // wer an ist, bleibt bis 15 % + 3 m dahinter an
    expect(shadowBand(edge, on, true)).toBe(true);
    expect(shadowBand((on * LOD_BAND.shadow.k + LOD_BAND.shadow.add + 0.1) ** 2, on, true)).toBe(false);
    // Pendeln der Kamera um ±0,5 m an der Grenze schaltet nicht hin und her
    let st = shadowBand(inside, on, false), flips = 0;
    for (let i = 0; i < 120; i++) { const d = on + 0.5 * Math.sin(i * 0.7), n = shadowBand(d * d, on, st); if (n !== st) flips++; st = n; }
    expect(flips).toBeLessThanOrEqual(1);
    expect(showLimit(40, true)).toBeGreaterThan(40);
    expect(showLimit(40, false)).toBe(40);
  });

  it('4.9.8a-Hotfix: Kleinteile zählen wieder mit der Kugel EINER Form (keine ganze Stadt als Schattenwerfer), mit Hysterese', () => {
    const r = read('src/render/renderer.ts');
    expect(r).not.toMatch(/ud\.skC = /);
    expect(r).not.toMatch(/ud\.skBR = /);
    expect(r).toMatch(/shadowBand\(d2, range \+ r, m\.castShadow\)/);
  });

  it('Stadt-Requisiten haben genau einen Schatten-Schalter (kein Gegeneinander mit shadowLod)', () => {
    const town = read('src/world/anker/ankerTown.ts'), r = read('src/render/renderer.ts');
    expect(town).toMatch(/q\.m\.userData\.skOwn = true/);
    expect(town).toMatch(/if \(q\.shade\) \{ q\.m\.userData\.skOwn = true; if \(q\.lo\) q\.lo\.userData\.skOwn = true; \}/);
    expect(town).toMatch(/if \(q\.shade\) q\.lo\.castShadow = cast/);
    // die Prüfung steht VOR jeder Zuweisung an castShadow in shadowLod
    const body = r.slice(r.indexOf('private shadowLod('), r.indexOf('private keepWaterMask('));
    expect(body.indexOf('if (ud.skOwn) return;')).toBeGreaterThan(0);
    expect(body.indexOf('if (ud.skOwn) return;')).toBeLessThan(body.indexOf('m.castShadow = '));
  });

  it('die Sonnenrichtung der Schattenkarten springt nur in Stufen von 0,2°', () => {
    expect(CSM_DIR_STEP).toBeGreaterThan(0.002);
    expect(CSM_DIR_STEP).toBeLessThan(0.006);
  });

  it('Würfel-Schatten der Laterne: nahe Instanzen nach vorn, gleiche Menge, Farbe wandert mit', () => {
    // fünf Instanzen auf der x-Achse bei 0, 30, 5, 60, 10 m; Lampe bei 0, Reichweite 12 m, Radius je 1 m
    const xs = [0, 30, 5, 60, 10], n = xs.length;
    const mat = new Float32Array(n * 16), col = new Float32Array(n * 3), pos = new Float32Array(n * 3), rad = new Float32Array(n).fill(1);
    xs.forEach((x, i) => { mat[i * 16 + 12] = x; mat[i * 16 + 15] = 1; col[i * 3] = x; pos[i * 3] = x; });
    const out = { k: 0, swapped: false };
    partitionNear(mat, col, pos, rad, n, 0, 0, 0, 12, LAMP_CULL.margin, out);
    expect(out.k).toBe(3);
    expect(out.swapped).toBe(true);
    const tx = (i: number) => mat[i * 16 + 12];
    expect([tx(0), tx(1), tx(2)].sort((a, b) => a - b)).toEqual([0, 5, 10]);
    expect([0, 1, 2, 3, 4].map(tx).sort((a, b) => a - b)).toEqual([0, 5, 10, 30, 60]);
    for (let i = 0; i < n; i++) { expect(col[i * 3]).toBe(tx(i)); expect(pos[i * 3]).toBe(tx(i)); }
    // zweiter Lauf an derselben Stelle tauscht nichts mehr (kein erneutes Hochladen)
    partitionNear(mat, col, pos, rad, n, 0, 0, 0, 12, LAMP_CULL.margin, out);
    expect(out.k).toBe(3);
    expect(out.swapped).toBe(false);
  });

  it('Würfel-Schatten der Laterne: stehendes Licht nimmt jedes zweite Bild auf, ein Sprung sofort', () => {
    const scene = new Scene(), pool = new LampPool(scene, 2);
    pool.setCount(2);
    pool.setShadows(true);
    const fire = new Object3D(); fire.userData.fire = true; fire.userData.fixed = true; fire.position.set(3, 1, 0); scene.add(fire);
    const l0 = pool.lights[0], sh = l0.shadow as unknown as { map: unknown; needsUpdate: boolean; autoUpdate: boolean };
    const night = lampShared.night; lampShared.night = 1;
    const focus = new Vector3(0, 1, 0);
    const shots: boolean[] = [];
    const step = () => { sh.needsUpdate = false; pool.update(1 / 60, focus, [fire]); shots.push(sh.needsUpdate); expect(sh.autoUpdate).toBe(false); };
    for (let i = 0; i < 40; i++) step(); // einblenden; ohne Karte nimmt jedes Bild auf
    expect(shots.every(Boolean)).toBe(true);
    sh.map = {}; // Karte besteht (sonst legt sie erst der Renderer an)
    shots.length = 0;
    for (let i = 0; i < 20; i++) step();
    expect(shots.filter(Boolean).length).toBe(10);
    // Sprung des Trägers um 2 m: sofort neu aufnehmen
    shots.length = 0; fire.position.x += 2; step();
    expect(shots[0]).toBe(true);
    expect(LAMP_SHADOW.every).toBe(2);
    lampShared.night = night;
  });

  it('Würfel-Schatten der Laterne: Seiten ohne nahe Instanz fallen weg, die Hüllkugel umschließt die nahen', () => {
    const pos = new Float32Array([0, 0, 0, 4, 0, 0, 0, 0, 6]), rad = new Float32Array([1, 0.5, 2]);
    const s = { x: 0, y: 0, z: 0, r: 0 };
    nearSphere(pos, rad, 3, s);
    for (let i = 0; i < 3; i++) expect(Math.hypot(pos[i * 3] - s.x, pos[i * 3 + 1] - s.y, pos[i * 3 + 2] - s.z) + rad[i]).toBeLessThanOrEqual(s.r + 1e-6);
    const src = read('src/render/lampShadowCull.ts');
    expect(src).toMatch(/if \(f !== this\.frustum \|\| !e\.near\) return f\.intersectsObject\(im\);/);
    expect(src).toMatch(/if \(e\.k === 0\) return false;/);
  });

  it('Würfel-Schatten der Laterne: Stadt-Instanzen melden sich an, die Seewelt führt die Auswahl nach', () => {
    const props = read('src/world/anker/ankerProps.ts'), geo = read('src/world/anker/ankerGeo.ts'), sea = read('src/world/seaWorld.ts');
    const cull = read('src/render/lampShadowCull.ts');
    expect(props).toMatch(/if \(im\.castShadow\) lampShadowCull\.register\(im\)/);
    expect(geo).toMatch(/if \(im\.castShadow\) lampShadowCull\.register\(im\)/);
    expect(sea).toMatch(/lampShadowCull\.update\(this\.lampPool\.lights\[0\] \?\? null\)/);
    expect(cull).toMatch(/\(before \?\? proto\.onBeforeShadow\)\.call/);
  });

  it('Würfel-Schatten der Laterne: kürzt nur im Durchgang dieser Lampe und behält die Schattenregel des Shader-Pools', () => {
    installShaderPool();
    const im = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 4);
    const col = new InstancedBufferAttribute(new Float32Array(12), 3);
    im.instanceColor = col;
    const cull = new LampShadowCull();
    cull.register(im);
    const lampCam = new PerspectiveCamera(), sunCam = new PerspectiveCamera(), depth = new MeshDepthMaterial();
    const inner = cull as unknown as { cam: unknown; entries: { k: number }[] };
    inner.cam = lampCam; inner.entries[0].k = 1;
    const pass = (hook: 'onBeforeShadow' | 'onAfterShadow', cam: PerspectiveCamera) =>
      (im[hook] as (...a: unknown[]) => void).call(im, null, null, null, cam, im.geometry, depth, null);
    // Lampe: Instanzfarbe aus dem Schattendurchgang (kein eigenes Schattenprogramm mit Farbe), Zahl gekürzt, danach beides zurück
    pass('onBeforeShadow', lampCam);
    expect(im.instanceColor).toBeNull();
    expect(im.count).toBe(1);
    pass('onAfterShadow', lampCam);
    expect(im.instanceColor).toBe(col);
    expect(im.count).toBe(4);
    // Sonnen-Kaskade: Farbe ebenfalls aus dem Durchgang, aber nie gekürzt
    pass('onBeforeShadow', sunCam);
    expect(im.instanceColor).toBeNull();
    expect(im.count).toBe(4);
    pass('onAfterShadow', sunCam);
    expect(im.instanceColor).toBe(col);
  });
});

describe('Nacht, Lampen, Regen-Tropfen', () => {
  it('Nacht-Fülllicht um 15 – 25 % gesenkt', () => {
    for (const k of [NIGHT_FILL_CUT, NIGHT_ENV_CUT]) { expect(k).toBeGreaterThanOrEqual(0.15); expect(k).toBeLessThanOrEqual(0.25); }
  });

  it('Lampen (seit 4.9.8a-Hotfix): flacher Abfall, Feuer reicht weiter als Laternen, keine Raum-Drossel mehr', () => {
    expect(LAMP_LOOK.decay).toBeGreaterThanOrEqual(1);
    expect(LAMP_LOOK.decay).toBeLessThan(1.5);
    expect('leak' in LAMP_LOOK).toBe(false);
    expect(LAMP_LOOK.fireDist).toBeGreaterThan(LAMP_LOOK.lampDist);
  });

  it('feinere Tropfen in der Nahschicht, Spritzer nur draußen', () => {
    const w = read('src/world/weather.ts'), s = read('src/world/seaWorld.ts');
    expect(w).toMatch(/len: 1\.2, width: 0\.016, alpha: 0\.5/);
    expect(s).toMatch(/W\.indoor >= 0\.5/);
    expect(s).toMatch(/tw\.room\(x - tw\.def\.x, y, z - tw\.def\.z\)/);
  });
});

describe('Ankerglück-Nähte (seit 4.9.8a-Hotfix: ebene Stützmauern, keine Antrittsplatten)', () => {
  it('Treppen ohne Antrittsplatten und Tritt-Überstand: die Tritte reichen genau bis an die Wangenmauer', () => {
    const t = read('src/world/anker/ankerTerrain.ts'), fd = read('src/world/anker/ankerField.ts');
    expect(t).toMatch(/const wt = s\.hw \+ 0\.06;/);
    expect(t).not.toMatch(/STAIR_LANDING/);
    expect(fd).not.toMatch(/STAIR_LANDING|stairLanding/);
  });

  it('die Stadtmauer bleibt gehrt: beide Bänder teilen die Kante, keine Lücke und keine Überlappung', () => {
    const RB = RETAIN.band;
    for (const deg of [2, 5, 15, 45, 90, 110]) {
      const a = 0, b = (deg * Math.PI) / 180;
      const ha: [number, number] = [Math.cos(a), Math.sin(a)], hb: [number, number] = [Math.cos(b), Math.sin(b)];
      const m = retainMiter(ha[0], ha[1], hb[0], hb[1])!;
      expect(m, `${deg}°`).not.toBeNull();
      expect(m[0] * RB * ha[0] + m[1] * RB * ha[1]).toBeCloseTo(RB, 6);
      expect(m[0] * RB * hb[0] + m[1] * RB * hb[1]).toBeCloseTo(RB, 6);
    }
    expect(retainMiter(1, 0, -1, 0.05)).toBeNull();
  });

  it('Stützmauern liegen eben (eine Höhe je Stück) und enden bündig an Treppen und Häusern', () => {
    const f = read('src/world/anker/ankerFort.ts');
    expect(f).not.toMatch(/interface RetainEnd|retainJoin|bandFloor|endReach/);
    expect(f).not.toMatch(/S\.c0 = |S\.c1 = /);
    expect(f).toMatch(/function clipPiece/);
    // 4.9.8a-Rescue: offene Enden 0,5 m Überstand, geschnittene Enden bündig bzw. nur bis an die Wange (`ov0`, gemessen in `clipPiece`)
    expect(f).toMatch(/const x0 = first \? \(S\.cut0 \? S\.ov0 \?\? 0 : 0\.5\) : 0/);
  });
});
