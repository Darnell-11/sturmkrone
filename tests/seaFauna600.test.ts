import { describe, expect, it } from 'vitest';
import { POD, SHOAL, WHALE, WHALE_DIVE, WHALE_END, bodyPoint, keyed, podLife, podNear, podSlot, shoalPath, throughWater, waterlineAt, whalePose, whaleStart, type WhalePose } from '../src/world/seaFaunaRules';
import { FAUNA } from '../src/world/fauna600';
import { LAGOONS } from '../src/world/seaFaunaRules';
import { SeaFauna, type SeaFaunaCtx, type SeaFaunaHost } from '../src/world/seaFauna';
import { FAUNA_GLOW, FaunaGlow, crownEdge, crownLight, crownRadius } from '../src/world/seaFaunaGlow';
import { readFileSync, existsSync } from 'node:fs';

const P = (): WhalePose => ({ phase: 'weg', y: 0, pitch: 0, arch: 0, run: 0 });
const S = WHALE.size;

describe('Buckelwal: Ablauf', () => {
  it('Haltung läuft ohne Sprung (Höhe, Neigung, Wölbung) durch den ganzen Auftritt', () => {
    let a = whalePose(0.001, P());
    for (let t = 0.02; t < WHALE_END; t += 0.02) {
      const b = whalePose(t, P());
      expect(Math.abs(b.y - a.y), `t=${t.toFixed(2)}`).toBeLessThan(0.09);
      expect(Math.abs(b.pitch - a.pitch), `t=${t.toFixed(2)}`).toBeLessThan(0.02);
      expect(Math.abs(b.arch - a.arch), `t=${t.toFixed(2)}`).toBeLessThan(0.08);
      a = b;
    }
  });
  it('beim Blas liegt das Spritzloch über Wasser, der Rücken ist zu sehen', () => {
    const o = { up: 0, ahead: 0 };
    for (let n = 0; n < WHALE.breaths; n++) {
      const p = whalePose(WHALE.rise + n * WHALE.breath + 1.3, P());
      expect(p.phase).toBe('blas');
      expect(bodyPoint(p, S, WHALE.nose[0], WHALE.nose[1], o).up).toBeGreaterThan(0.3);
      expect(bodyPoint(p, S, 0.09, -0.05, o).up).toBeGreaterThan(0.6);
    }
  });
  it('beim Abtauchen steht die Fluke frei über dem Wasser, danach ist der Wal verschwunden', () => {
    const o = { up: 0, ahead: 0 };
    let top = -9, held = 0;
    for (let t = WHALE_DIVE; t < WHALE_END; t += 0.05) { const u = bodyPoint(whalePose(t, P()), S, 0, WHALE.fluke[1], o).up; top = Math.max(top, u); if (u > 1.4) held += 0.05; }
    expect(top).toBeGreaterThan(2);
    expect(top).toBeLessThan(4.5);
    expect(held).toBeGreaterThan(2.2);
    const e = whalePose(WHALE_END - 0.02, P());
    expect(bodyPoint(e, S, 0.1, WHALE.fluke[1], o).up).toBeLessThan(-2.5);
    expect(whalePose(WHALE_END + 1, P()).phase).toBe('weg');
  });
  it('die Wasserlinie folgt dem Körper: am Rücken breit, vor der Schnauze und unter Wasser null, stetig entlang des Rumpfs', () => {
    const o = { hw: 0, up: 0, ahead: 0 }, p = whalePose(WHALE.rise + 1.3, P());
    let last = -1, n = 0;
    for (let lz = 0.49; lz > -0.45; lz -= 0.01) {
      waterlineAt(p, S, lz, o);
      if (o.hw > 0) { n++; expect(o.up).toBeGreaterThan(0); expect(o.hw).toBeLessThan(0.102 * S); if (last > 0.3) expect(Math.abs(o.hw - last)).toBeLessThan(0.45); }
      last = o.hw;
    }
    expect(n).toBeGreaterThan(25);
    expect(waterlineAt(p, S, -0.05, o).hw).toBeGreaterThan(0.7);
    expect(waterlineAt(whalePose(0.1, P()), S, 0, o).hw).toBe(0);
  });
  it('startet voraus und seitlich, nie auf dem Kurs', () => {
    for (const v of [0, 6, 14]) { const o = whaleStart(v, -1, 0.5, { ahead: 0, lat: 0 }); expect(Math.abs(o.lat)).toBeGreaterThan(WHALE.shy); expect(o.ahead).toBeGreaterThan(50); }
  });
});

describe('Delfinschule an der Bugwelle', () => {
  it('Plätze liegen außerhalb des Rumpfs und nicht übereinander', () => {
    for (const [L, W] of [[14, 4.6], [30, 8], [52, 13]]) {
      const at: { along: number; lat: number }[] = [];
      for (let i = 0; i < POD.max; i++) at.push(podSlot(i, L, W, { along: 0, lat: 0 }));
      for (const a of at) expect(a.along > L / 2 + 1 || Math.abs(a.lat) > W * 0.275 + 1.5, `${a.along}/${a.lat}`).toBe(true);
      for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(at[i].along - at[j].along, at[i].lat - at[j].lat)).toBeGreaterThan(1.2);
    }
  });
  it('kommt weich an und geht wieder', () => {
    expect(podNear(0, 30)).toBe(0); expect(podNear(POD.arrive + 5, 30)).toBe(1); expect(podNear(podLife(30), 30)).toBe(0);
  });
});

describe('Fischschwarm', () => {
  it('die Bahn bleibt im Umkreis und läuft stetig', () => {
    for (const seed of [0.1, 0.5, 0.93]) for (let f = 0; f < 6.3; f += 0.05) {
      const o = shoalPath(f, 4, seed, { x: 0, z: 0, dx: 0, dz: 0 });
      expect(Math.hypot(o.x, o.z)).toBeLessThan(4 * 1.45);
      expect(Math.hypot(o.dx, o.dz)).toBeGreaterThan(0.05);
    }
  });
  it('liegt im Bild an derselben Stelle, aber vor der Wasserfläche', () => {
    const cam = { x: 3, y: 9, z: -4 }, fish = { x: 12, y: -0.9, z: 7 }, k = throughWater(cam.y, 0, fish.y);
    const q = { x: cam.x + (fish.x - cam.x) * k, y: cam.y + (fish.y - cam.y) * k, z: cam.z + (fish.z - cam.z) * k };
    expect(q.y).toBeCloseTo(0.16, 5);
    expect((q.x - cam.x) / (q.z - cam.z)).toBeCloseTo((fish.x - cam.x) / (fish.z - cam.z), 6);
    expect(throughWater(0.5, 0, -1)).toBe(0);
    expect(throughWater(9, 0, 0.4)).toBe(0);
  });
});

describe('Regie ohne Modelle und Dateien', () => {
  let wakes = 0;
  let splashes = 0;
  const drops: number[][] = [];
  const host = (glow = 0): SeaFaunaHost => ({ scene: { add() {} } as never, height: () => 0, shore: () => 500, depth: () => 5, splash: () => { splashes++; return 0; }, wake: () => { wakes++; }, jet() {}, puff() {}, light: (...a) => { drops.push(a); }, clock: () => 0, glow: () => glow, warm() {}, upload() {} });
  const ctx = (): SeaFaunaCtx => ({ ship: { x: 0, z: 0, heading: 0, speed: 9, L: 30, W: 8 }, focus: { x: 0, z: 0 }, cam: { x: 0, y: 12, z: -30 }, sailing: true, storm: 0 });
  it('ohne geladene Modelle erscheint nichts und nichts bricht', () => {
    const f = new SeaFauna(host());
    (f as unknown as { asked: boolean }).asked = true;
    for (let i = 0; i < 6000; i++) f.frame(1 / 60, ctx());
    expect(f.stats.whales + f.stats.pods + f.stats.shoals).toBe(0);
    f.rest();
  });
  it('mit Modellen: Wal, Schule und Schwarm kommen in zehn Minuten vor; im Sturm bleiben Wal und Delfine unten', () => {
    const run = (storm: number) => {
      const f = new SeaFauna(host()), fake = { put() {}, hide() {}, clear() {}, commit() {}, shine() {}, mirror() {}, tint() {} };
      Object.assign(f as unknown as object, { asked: true, school: { wal: fake, delfin: fake, fisch: fake } });
      const c = ctx(); c.storm = storm;
      for (let i = 0; i < 36000; i++) { c.ship.z += 0.15; c.focus.z = c.ship.z; c.cam.z = c.ship.z - 30; f.frame(1 / 60, c); }
      return f.stats;
    };
    const calm = run(0), wild = run(1);
    expect(calm.whales).toBeGreaterThanOrEqual(2); expect(calm.whales).toBeLessThanOrEqual(6);
    expect(calm.blows).toBeGreaterThanOrEqual(calm.whales * 2);
    // die Fluke taucht je Auftritt genau einmal ein; der Rücken zieht Schaumlinien
    expect(calm.flukes).toBeLessThanOrEqual(calm.whales); expect(calm.flukes).toBeGreaterThan(0); expect(wakes).toBeGreaterThan(300);
    expect(calm.pods).toBeGreaterThanOrEqual(5); expect(calm.leaps).toBeGreaterThan(30);
    expect(wild.whales).toBe(0); expect(wild.pods).toBe(0);
  });
  it('Leuchtende See: Lichttropfen in vielen Größen, die im Fallen verlöschen; Lichtkränze statt Schaumringen; dunkle Nacht bleibt dunkel', () => {
    const run = (glow: number) => {
      drops.length = 0; splashes = 0;
      const f = new SeaFauna(host(glow)), fake = { put() {}, hide() {}, clear() {}, commit() {}, shine() {}, mirror() {}, tint() {} };
      Object.assign(f as unknown as object, { asked: true, school: { wal: fake, delfin: fake, fisch: fake } });
      const c = ctx(); c.cam = { x: 0, y: 8, z: 0 };
      expect(f.callPod(c, 8)).toBe(true);
      for (let i = 0; i < 60 * 24; i++) { c.ship.z += 0.15; c.focus.z = c.cam.z = c.ship.z; f.frame(1 / 60, c); }
      return f;
    };
    const dark = run(0);
    expect(drops.length).toBe(0); expect(dark.light.stats.crowns).toBe(0); expect(splashes).toBeGreaterThan(10);
    const lit = run(1);
    expect(lit.light.stats.crowns).toBeGreaterThan(10); expect(splashes).toBe(0);
    const size = drops.map((d) => d[6]).sort((a, b) => a - b), q = (k: number) => size[Math.floor(k * (size.length - 1))];
    expect(q(0.98) / q(0.1)).toBeGreaterThan(3);
    // der Funken-Pool hat 1 600 Plätze: selbst acht Delfine lassen Platz für alle übrigen Funken
    expect(drops.reduce((s, d) => s + d[7], 0) / 24).toBeLessThan(1300);
    for (const d of drops) {
      for (const v of d) expect(Number.isFinite(v)).toBe(true);
      expect(d[8]).toBeLessThanOrEqual(1.001);
      // fallende Tropfen erlöschen spätestens knapp unter der Wasserlinie, Körner auf dem Wasser steigen nicht auf
      if (d[9] > 0) expect(d[1] + d[4] * d[7] - 4.9 * d[7] * d[7]).toBeGreaterThan(-0.9); else expect(d[4]).toBe(0);
    }
  });
  it('Lichtkranz: weitet sich stetig, der Rand franst mit der Zeit aus', () => {
    let last = 0;
    for (let t = 0; t <= FAUNA_GLOW.life; t += 0.1) { const r = crownRadius(1, t); expect(r).toBeGreaterThan(last); last = r; }
    const rag = (u: number) => { let lo = 9, hi = 0; for (let a = 0; a < 6.28; a += 0.05) { const e = crownEdge(a, 0.37, u); lo = Math.min(lo, e); hi = Math.max(hi, e); } return hi - lo; };
    expect(rag(1)).toBeGreaterThan(rag(0) * 2.5);
    // glimmt an, ist beim Aufweiten am hellsten und verlischt: sonst bliebe in der Spurkarte (sie hält das Hellste fest) eine Scheibe stehen
    expect(crownLight(0)).toBeLessThan(0.3); expect(crownLight(0.22)).toBeGreaterThan(0.7); expect(crownLight(1)).toBeLessThan(0.01);
    for (let u = 0; u <= 1; u += 0.02) expect(crownLight(u)).toBeLessThanOrEqual(1);
  });
  it('Wasservorhang der Fluke: Lichttropfen in jeder Höhe, keiner lebt unter der Wasserlinie weiter', () => {
    const D: number[][] = [], g = new FaunaGlow({ height: () => 0, wake: () => undefined, light: (...d) => { D.push(d); } });
    for (let i = 0; i < 400; i++) g.rain(0, 3, 0, 0, 0, 3, 1);
    expect(D.filter((d) => d[1] < 2).length).toBeGreaterThan(60); expect(D.filter((d) => d[1] > 2.4).length).toBeGreaterThan(60);
    for (const d of D) { expect(d[1]).toBeGreaterThan(0); expect(d[1] + d[4] * d[7] - 4.9 * d[7] * d[7]).toBeGreaterThan(-0.9); }
  });
  it('Fußabdruck des Wals: der Kreis bleibt leer, der Lichtkranz öffnet sich langsam und bleibt ein weicher Schimmer', () => {
    const marks: [number, number, number][] = [], grains: number[] = [];
    const g = new FaunaGlow({ height: () => 0, wake: (ax, az, bx, bz, r, _f, glow) => { marks.push([Math.hypot((ax + bx) / 2, (az + bz) / 2), r, glow]); }, light: (x, _y, z) => { grains.push(Math.hypot(x, z)); } });
    g.print(0, 0, 3.8, 1);
    const mid = (t: number) => { marks.length = 0; for (let i = 0; i < t * 60; i++) g.frame(1 / 60, { x: 0, z: 10 }); return marks.reduce((s, m) => s + m[0], 0) / marks.length; };
    const early = mid(1); expect(Math.min(...marks.map((m) => m[0] - m[1]))).toBeGreaterThan(0.6);
    const late = mid(5); expect(late).toBeGreaterThan(early * 1.25);
    expect(Math.max(...marks.map((m) => m[2]))).toBeLessThanOrEqual(0.82);
    expect(Math.min(...grains)).toBeGreaterThan(2);
    mid(10); marks.length = 0; g.frame(1 / 60, { x: 0, z: 10 }); expect(marks.length).toBe(0);
  });
  it('Lichttropfen liegen mittig in ihrem Viereck: der Zufallsanteil der Zelle verschiebt die Bildlage nicht', () => {
    const src = readFileSync('src/render/fxShaderParts.ts', 'utf8');
    expect(src).toMatch(/vUv = \(skDrop \? uv : uv \+ vec2\(mod\(vCell, 2\.0\)/);
    expect(src).toMatch(/vec2 skP = vUv \* 4\.0 - 1\.0/);
  });
  it('Fischschwärme nehmen zuerst die Lagune', () => {
    LAGOONS.set('test', { x: 20, z: 0, r: 20 });
    const f = new SeaFauna(host()), fake = { put() {}, hide() {}, clear() {}, commit() {}, shine() {}, mirror() {}, tint() {} };
    Object.assign(f as unknown as object, { asked: true, school: { fisch: fake } });
    for (let i = 0; i < 300; i++) f.frame(1 / 60, ctx());
    LAGOONS.delete('test');
    expect(f.stats.shoals).toBe(2);
  });
});

describe('Bestand', () => {
  it('jedes Tier hat Modell und Karten, der Klötzchen-Wal und die alten Delfine sind fort', () => {
    for (const k of Object.keys(FAUNA)) for (const e of ['.glb', '_c.webp', '_n.webp', '_orm.webp']) expect(existsSync(`public/assets/world/fauna600/${k}${e}`), k + e).toBe(true);
    const life = readFileSync('src/world/life.ts', 'utf8'), fauna = readFileSync('src/world/fauna.ts', 'utf8');
    expect(/whale|dolphin/i.test(life)).toBe(false);
    expect(/fishMesh/.test(fauna)).toBe(false);
    expect(keyed(1, [0, 2], [0, 2])).toBeCloseTo(1, 5);
  });
  it('Schwarmgröße bleibt klein', () => { expect(SHOAL.max * SHOAL.fish).toBeLessThanOrEqual(64); });
});
