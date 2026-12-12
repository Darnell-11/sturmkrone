import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WET_CLEAR_DRY, resetWetness, updateWetness, wetShared } from '../src/render/wetness';

const read = (p: string) => readFileSync(p, 'utf8');

describe('4.9.8a-Hotfix: Klar ist trocken', () => {
  it('nach einem Orkan trocknet „Klar“ in gut zwei Sekunden ganz (Nässe und Pfützen 0 %)', () => {
    resetWetness();
    // 60 s Orkan-Regen: alles nass, Pfützen stehen
    for (let i = 0; i < 60 * 60; i++) updateWetness(1 / 60, 1.6, 0);
    expect(wetShared.uWet.value).toBeGreaterThan(0.9);
    expect(wetShared.uPuddle.value).toBeGreaterThan(0.3);
    // Wechsel auf Klar, der Regen blendet noch aus (Wetter-Übergang ~12 s): trotzdem trocken nach 2,5 s
    let rain = 1.6;
    for (let i = 0; i < 150; i++) { rain *= 0.985; updateWetness(1 / 60, rain, 1, true); }
    expect(wetShared.uWet.value).toBe(0);
    expect(wetShared.uPuddle.value).toBe(0);
    expect(1 / WET_CLEAR_DRY.wet).toBeLessThanOrEqual(2.5);
    expect(1 / WET_CLEAR_DRY.puddle).toBeLessThanOrEqual(2.5);
  });

  it('ohne klares Zielwetter bleibt das bisherige langsame Trocknen (Regen → Bewölkt)', () => {
    resetWetness();
    for (let i = 0; i < 60 * 30; i++) updateWetness(1 / 60, 1, 0);
    const w0 = wetShared.uWet.value;
    for (let i = 0; i < 60 * 3; i++) updateWetness(1 / 60, 0, 0.5);
    expect(wetShared.uWet.value).toBeGreaterThan(w0 - 0.1);
    resetWetness();
  });

  it('die Umwelt übergibt das klare Zielwetter, ein harter Wechsel auf Klar setzt die Nässe sofort zurück', () => {
    const env = read('src/world/environment.ts'), wx = read('src/world/weather.ts');
    expect(env).toMatch(/updateWetness\([^;]*this\.weather\.isClear\(\)[,)]/);
    expect(wx).toMatch(/if \(this\.isClear\(\)\) resetWetness\(\)/);
    // Klar heißt: Ziel „klar“, kein Sturmrand, keine Regenzelle, keine gehaltenen Regenwerte
    const body = wx.slice(wx.indexOf('isClear(): boolean'), wx.indexOf('isClear(): boolean') + 420);
    expect(body).toMatch(/this\.target !== 'klar'/);
    expect(body).toMatch(/edgeStorm/);
    expect(body).toMatch(/held/);
    expect(body).toMatch(/c\.params\.rain/);
  });
});

describe('4.9.8a-Hotfix: Nachtlicht', () => {
  // Stärke einer Laterne im Abstand d nach three.js (Abfall d^-decay, weiche Kante (1 − (d/Reichweite)^4)^2)
  const at = (i: number, decay: number, dist: number, d: number) => (i / Math.max(d ** decay, 0.01)) * Math.max(0, 1 - (d / dist) ** 4) ** 2;

  it('Laternen: Bernstein 2 600 – 2 900 K, Reichweite 10 – 14 m (Feuer weiter), keine Wand-Drossel', async () => {
    const { LAMP_KELVIN, LAMP_LOOK } = await import('../src/render/lamps');
    expect(LAMP_KELVIN.lamp).toBeGreaterThanOrEqual(2600);
    expect(LAMP_KELVIN.lamp).toBeLessThanOrEqual(2900);
    expect(LAMP_KELVIN.fire).toBeGreaterThanOrEqual(2400);
    expect(LAMP_LOOK.lampDist).toBeGreaterThanOrEqual(10);
    expect(LAMP_LOOK.lampDist).toBeLessThanOrEqual(14);
    expect(LAMP_LOOK.fireDist).toBeGreaterThan(LAMP_LOOK.lampDist);
    const src = read('src/render/lamps.ts') + read('src/world/seaWorld.ts');
    expect(src).not.toMatch(/\.sameSpace\b|LAMP_LOOK\.leak|leak: 0/);
  });

  it('kein Ausbrennen nah am Träger, Lichtinsel auf 3 m wie bisher, weiter auf 6 – 10 m, weich aus bis zur Reichweite', async () => {
    const { LAMP_LOOK } = await import('../src/render/lamps');
    const L = LAMP_LOOK;
    const polish = { i: 3.9, decay: 1.85, dist: 24 };
    // Mantel des Trägers (Licht 0,55 m neben der Hand): mindestens 2,5 × weniger als in der Polish-Fassung
    expect(at(L.lamp, L.decay, L.lampDist, 0.55)).toBeLessThan(at(polish.i, polish.decay, polish.dist, 0.55) / 2.5);
    // Lichtinsel auf 3 m: höchstens ±15 % gegenüber vorher
    const p3 = at(polish.i, polish.decay, polish.dist, 3), n3 = at(L.lamp, L.decay, L.lampDist, 3);
    expect(Math.abs(n3 / p3 - 1)).toBeLessThan(0.15);
    // breiter: auf 6 m heller als vorher
    expect(at(L.lamp, L.decay, L.lampDist, 6)).toBeGreaterThan(at(polish.i, polish.decay, polish.dist, 6));
    // die Kante läuft stetig aus (kein Sprung zwischen 0,9 und 1,0 der Reichweite)
    expect(at(L.lamp, L.decay, L.lampDist, L.lampDist * 0.9)).toBeLessThan(0.02);
  });

  it('Pool der 6 nächsten Lichter auf Hoch und Kino Ultra, Mondnacht tiefblau und silbern, Brunnen ohne Eigenleuchten', async () => {
    const { QUALITY_TIERS } = await import('../src/data/qualityTiers');
    const { TIME_KEYS } = await import('../src/data/world');
    expect(QUALITY_TIERS.high.lamps).toBe(6);
    expect(QUALITY_TIERS.ultra.lamps).toBe(6);
    for (const k of TIME_KEYS.filter((t) => t.name === 'Mondnacht')) {
      const r = (k.ambientSky >> 16) & 255, g = (k.ambientSky >> 8) & 255, b = k.ambientSky & 255;
      expect(b / g).toBeGreaterThan(1.75);
      expect(b).toBeGreaterThan(r * 2.5);
      // Mond: silbern = wenig gesättigt (Blau höchstens 20 % über Rot)
      const mr = (k.light >> 16) & 255, mb = k.light & 255;
      expect(mb / mr).toBeLessThan(1.2);
    }
    const fx = read('src/render/fxShaderParts.ts');
    // Wasserfäden und Tropfen: nie über 1,0 (Bloom-Schwelle 1,12), nachts mit dem Tageslicht gedämpft
    expect(fx).toMatch(/vec3\(0\.62, 0\.78, 0\.9\) \* \(0\.72 \+ 0\.28 \* s\) \* mix\(0\.1, 1\.0, uDay\)/);
    expect(fx).toMatch(/vec3\(0\.82, 0\.9, 0\.95\) \* mix\(0\.1, 1\.0, uDay\)/);
  });
});

describe('4.9.8a-Hotfix: Orkan wie in einem Piratenfilm, Sturm unverändert', () => {
  it('Orkan: höhere Wellen, mehr Blitze, Regen, Pfützen, Gischt – Sturm und Regen behalten ihre Werte', async () => {
    const { WEATHER, ORKAN } = await import('../src/data/world');
    const { ORKAN_RAIN } = await import('../src/world/weather');
    expect(WEATHER.orkan.waves).toBeGreaterThanOrEqual(4.2);
    expect(WEATHER.orkan.lightning).toBeGreaterThan(15);
    expect(ORKAN.deckSpray).toBeGreaterThan(7);
    expect(ORKAN.veil).toBeGreaterThan(5);
    expect(ORKAN.puddle).toBeGreaterThan(0);
    expect(ORKAN.heave).toBeGreaterThan(0);
    expect(ORKAN_RAIN.drops).toBeGreaterThan(0.65);
    expect(ORKAN_RAIN.slant).toBeGreaterThan(1.4);
    // Sturm wie in 4.9.8a-Polish (alles im Orkan hängt an `fury`, das im Sturm 0 ist)
    const s = WEATHER.sturm;
    expect([s.waves, s.lightning, s.rain, s.wind, s.light, s.fury]).toEqual([2.7, 8, 1, 1, 0.36, 0]);
    expect(WEATHER.regen.fury).toBe(0);
  });

  it('Monsterwellen: nur über Sturm-Höhe steiler, GPU und CPU rechnen dieselbe Steilheit, ohne Überschlag der Oberfläche', async () => {
    const { ORKAN_SEA } = await import('../src/world/ocean');
    const { WEATHER } = await import('../src/data/world');
    expect(ORKAN_SEA.from).toBeGreaterThan(WEATHER.sturm.waves);
    expect(ORKAN_SEA.from + ORKAN_SEA.span).toBeLessThanOrEqual(WEATHER.orkan.waves + 1e-6);
    const src = read('src/world/ocean.ts');
    expect(src).toMatch(/float hsB = hs \+ /);
    expect(src).toMatch(/const hsB = hs \+ ORKAN_SEA\.steep/);
    expect(src).toMatch(/i < ORKAN_SEA\.big \? 'hsB' : 'hs'/);
    expect(src).toMatch(/i < ORKAN_SEA\.big \? hsB : hs/);
    // Faltung: die Jacobi-Determinante der waagrechten Verschiebung bleibt positiv (Stichprobe wie im Wasser-Shader)
    const { WAVES } = await import('../src/data/world');
    const C = WAVES.map((w, i) => {
      const k = (Math.PI * 2) / w.length, a = (w.dir * Math.PI) / 180, c = Math.sqrt(9.81 / k) * 0.42, gk = k / (7 + i * 2);
      return { k, c, dx: Math.cos(a), dz: Math.sin(a), h: w.steep / (k * 5), gk, gw: gk * c * 0.5, gp: i * 2.1, ga: [0.34, 0.3, 0.24][i] ?? 0 };
    });
    const sc = WEATHER.orkan.waves, hsB = 1 + ORKAN_SEA.steep * Math.min(1, (sc - ORKAN_SEA.from) / ORKAN_SEA.span);
    const hx = (x: number, z: number, t: number) => {
      let ox = 0, oz = 0;
      C.forEach((w, i) => {
        const gE = w.ga > 0 ? 1 + w.ga * Math.sin(w.gk * (w.dx * x + w.dz * z) - w.gw * t + w.gp) : 1;
        const cf = Math.cos(w.k * (w.dx * x + w.dz * z - w.c * t)), hk = w.h * (i < ORKAN_SEA.big ? hsB : 1) * (0.5 + 0.5 * gE);
        ox += w.dx * hk * cf; oz += w.dz * hk * cf;
      });
      return [ox, oz];
    };
    let seed = 7, minDet = 9;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let n = 0; n < 6000; n++) {
      const x = rnd() * 6000 - 3000, z = rnd() * 6000 - 3000, t = rnd() * 500, e = 0.05;
      const a = hx(x, z, t), bx = hx(x + e, z, t), bz = hx(x, z + e, t);
      minDet = Math.min(minDet, (1 + (bx[0] - a[0]) / e) * (1 + (bz[1] - a[1]) / e) - ((bz[0] - a[0]) / e) * ((bx[1] - a[1]) / e));
    }
    expect(minDet).toBeGreaterThan(0.15);
  });

  it('Regen leuchtet nur im Orkan im Laternenlicht; Pfützen-Zuschlag nur im Orkan; Klar bleibt trocken', async () => {
    const wx = read('src/world/weather.ts');
    expect(wx).toMatch(/Math\.min\(1, l\.intensity \/ 2\) \* fury/);
    expect(wx).toMatch(/if \(visible\) this\.feedLamps\(fury\)/);
    const env = read('src/world/environment.ts');
    expect(env).toMatch(/1 \+ ORKAN\.puddle \* this\.weather\.p\.fury/);
    // Klar trocknet auch mit Orkan-Pfützen-Zuschlag vollständig
    resetWetness();
    for (let i = 0; i < 60 * 40; i++) updateWetness(1 / 60, 1.6, 0, false, 1.4);
    expect(wetShared.uPuddle.value).toBeGreaterThan(1);
    for (let i = 0; i < 60 * 4; i++) updateWetness(1 / 60, 0, 1, true, 1);
    expect(wetShared.uPuddle.value).toBe(0);
    expect(wetShared.uWet.value).toBe(0);
  });
});

describe('4.9.8a-Hotfix: Brunnenpflaster und Gischtschleier', () => {
  it('Radialpflaster um den Löwenbrunnen: u je Ring mit ganzen Kacheln rundherum, nicht mehr Winkel × Radius (Scherung zu Strichen)', () => {
    const src = read('src/world/anker/ankerProps.ts');
    const i = src.indexOf('const octRing'), body = src.slice(i, src.indexOf('octRing(R2 * 0.55', i));
    expect(i).toBeGreaterThan(0);
    expect(body).toMatch(/Math\.round\(\(Math\.PI \* \(r0 \+ r1\)\) \/ 2\.2\)/);
    expect(body).not.toMatch(/a0 \* r0 \/ 2\.2|a1 \* r1 \/ 2\.2/);
    // Scherung in Kacheln je Ringbreite: vorher bis 4,4, jetzt 0
    const shearOld = (a: number, r0: number, r1: number) => Math.abs(a * r1 / 2.2 - a * r0 / 2.2);
    expect(shearOld(Math.PI * 2, 5, 6.6)).toBeGreaterThan(4);
  });

  it('Gischtschleier laufen über dem Boden weich aus (Bodenhöhe je Schleier), auf See unverändert', () => {
    const sp = read('src/world/seaSpray.ts'), sw = read('src/world/seaWorld.ts');
    expect(sp).toMatch(/attribute float aFloor/);
    expect(sp).toMatch(/smoothstep\(0\.0, 0\.9, vSprH\)/);
    expect(sp).toMatch(/floor = SEA_FLOOR/);
    expect(sp).toMatch(/customProgramCacheKey = \(\) => 'sk-seaspray1'/);
    expect(sw).toMatch(/0\.3 \+ 0\.3 \* fury, gy, ORKAN\.veilAlpha\)/);
    // Brunnenwasser im Orkan halb so hell (Sturm unverändert: fury = 0)
    expect(sw).toMatch(/updateFountains\(dt, clamp01\(0\.18 \+ 0\.82 \* this\.env\.palette\.sunVis\) \* \(1 - 0\.5 \* this\.env\.weather\.p\.fury\)/);
    expect(sp).toMatch(/\(0\.5 \+ 0\.35 \* rough\) \* alphaK/);
  });
});
