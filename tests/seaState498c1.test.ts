// 4.9.8c-1: Seegang im festen 60-Hz-Takt (naval/seaState.ts)
import { describe, expect, it } from 'vitest';
import { lerpSeaPose, newSeaBody, newSeaPose, SEA, seaBuoyancy, seaPoints, seaW0, softCap, stepSeaBody, type Buoy9 } from '../src/naval/seaState';
import { gerstnerCPU } from '../src/world/ocean';
import { SHIP_CLASSES } from '../src/data/ships';
import { ORKAN } from '../src/data/world';
import { BUOY } from '../src/naval/buoyancy';

const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;
const o = { x: 0, y: 0, z: 0 };
/** Wasserhöhe wie `Ocean.heightAt` (ohne Land-Dämpfung): Ausgangspunkt iterativ zurückrechnen */
function waterAt(x: number, z: number, t: number, scale: number): number {
  let px = x, pz = z;
  for (let i = 0; i < 3; i++) { gerstnerCPU(px, pz, t, scale, o); px -= px + o.x - x; pz -= pz + o.z - z; }
  gerstnerCPU(px, pz, t, scale, o);
  return o.y;
}

/** Ein Rumpf über `secs` Sekunden See mit Wellenstärke `scale` und Orkan `fury`; liefert größtes |Rollen|/|Stampfen| und die Bahn */
function ride(id: string, heading: number, scale: number, fury: number, secs: number, n: 5 | 9 = 9) {
  const c = cls(id), b = newSeaBody(), pts = new Float64Array(18), h = new Float64Array(9), buoy: Buoy9 = { heave: 0, pitch: 0, roll: 0 };
  let maxR = 0, maxP = 0;
  const trace: number[] = [];
  const heavy = 1 + ORKAN.heave * fury;
  for (let s = 0; s < secs * 60; s++) {
    const t = s * SEA.step;
    seaPoints(120, -80, heading, c.L, c.W, n, pts);
    for (let i = 0; i < n; i++) h[i] = waterAt(pts[i * 2], pts[i * 2 + 1], t, scale);
    seaBuoyancy(h, n, c.L, c.W, buoy);
    stepSeaBody(b, -BUOY.draft + buoy.heave, buoy.pitch * heavy, buoy.roll * heavy, 0, c.L);
    maxR = Math.max(maxR, Math.abs(b.cur.r)); maxP = Math.max(maxP, Math.abs(b.cur.p));
    trace.push(b.cur.y, b.cur.p, b.cur.r);
  }
  return { maxR, maxP, trace, body: b };
}

describe('4.9.8c-1 Seegang (60 Hz, 9 Auftriebspunkte)', () => {
  it('ist deterministisch: gleiche Eingaben ergeben bitgleiche Lagen', () => {
    const a = ride('fregatte', 0.7, 2.7, 0, 20), b = ride('fregatte', 0.7, 2.7, 0, 20);
    expect(a.trace.length).toBe(20 * 60 * 3);
    for (let i = 0; i < a.trace.length; i++) expect(Object.is(a.trace[i], b.trace[i])).toBe(true);
  });

  it('Orkan (Wellen 4,3, fury 1): die Fregatte rollt ≥ 0,3 rad, nie über die Deckel', () => {
    let best = 0, bestP = 0;
    for (const hd of [Math.PI / 2, Math.PI / 2 + 0.6, 1.0, 2.2, 0.3]) {
      const r = ride('fregatte', hd, 4.3, 1, 60);
      best = Math.max(best, r.maxR); bestP = Math.max(bestP, r.maxP);
      expect(r.maxR).toBeLessThanOrEqual(SEA.maxRoll + 1e-12);
      expect(r.maxP).toBeLessThanOrEqual(SEA.maxPitch + 1e-12);
    }
    expect(best).toBeGreaterThanOrEqual(0.3);
    expect(bestP).toBeGreaterThan(0.04);
  });

  it('kein Kentern: auch absurde Ziele (±2 rad) und Stöße bleiben unter den Deckeln', () => {
    const b = newSeaBody();
    let s = 12345;
    const rnd = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (let i = 0; i < 20000; i++) {
      stepSeaBody(b, (rnd() - 0.5) * 8, (rnd() - 0.5) * 4, (rnd() - 0.5) * 4, 0, 38);
      if (i % 500 === 0) { b.vr += 40; b.vp -= 40; }
      expect(Math.abs(b.cur.r)).toBeLessThanOrEqual(SEA.maxRoll);
      expect(Math.abs(b.cur.p)).toBeLessThanOrEqual(SEA.maxPitch);
    }
  });

  it('weiches Knie: linear bis 70 %, darüber stetig steigend und nie über dem Deckel', () => {
    expect(softCap(0.2, 0.42)).toBe(0.2);
    let prev = 0;
    for (let v = 0; v < 3; v += 0.01) {
      const c = softCap(v, 0.42);
      expect(c).toBeGreaterThanOrEqual(prev - 1e-15);
      expect(c).toBeLessThanOrEqual(0.42);
      expect(softCap(-v, 0.42)).toBeCloseTo(-c, 15);
      prev = c;
    }
  });

  it('Trägheit wächst mit der Länge: Schaluppe folgt schneller als Leviathan', () => {
    expect(seaW0(18)).toBeGreaterThan(seaW0(38));
    expect(seaW0(38)).toBeGreaterThan(seaW0(74));
    const rise = (L: number) => {
      const b = newSeaBody();
      stepSeaBody(b, 0, 0, 0, 0, L);
      for (let i = 1; i < 600; i++) { stepSeaBody(b, 0, 0, 0.2, 0, L); if (b.cur.r >= 0.1) return i; }
      return 600;
    };
    expect(rise(18)).toBeLessThan(rise(38));
    expect(rise(38)).toBeLessThan(rise(74));
  });

  it('9 und 5 Punkte sehen dieselbe schiefe Ebene gleich (Hub, Stampfen, Rollen)', () => {
    const c = cls('galeone'), pts = new Float64Array(18), h = new Float64Array(9);
    const plane = (x: number, z: number) => 0.4 + 0.03 * x - 0.05 * z;
    const out9: Buoy9 = { heave: 0, pitch: 0, roll: 0 }, out5: Buoy9 = { heave: 0, pitch: 0, roll: 0 };
    for (const hd of [0, 0.8, 2.5, -1.9]) {
      seaPoints(30, 50, hd, c.L, c.W, 9, pts);
      for (let i = 0; i < 9; i++) h[i] = plane(pts[i * 2], pts[i * 2 + 1]);
      seaBuoyancy(h, 9, c.L, c.W, out9);
      seaPoints(30, 50, hd, c.L, c.W, 5, pts);
      for (let i = 0; i < 5; i++) h[i] = plane(pts[i * 2], pts[i * 2 + 1]);
      seaBuoyancy(h, 5, c.L, c.W, out5);
      expect(out5.heave).toBeCloseTo(out9.heave, 9);
      expect(out5.pitch).toBeCloseTo(out9.pitch, 9);
      expect(out5.roll).toBeCloseTo(out9.roll, 9);
      // Ebene zum Bug hin abfallend → Bug unten = positives Stampfen
      const fx = Math.sin(hd), fz = Math.cos(hd);
      const slopeAlong = 0.03 * fx - 0.05 * fz;
      expect(Math.sign(out9.pitch)).toBe(Math.sign(-slopeAlong));
    }
  });

  it('Überblendung: alpha 0 = vorige, 1 = aktuelle Lage, dazwischen linear', () => {
    const b = newSeaBody();
    stepSeaBody(b, 1, 0.05, 0.1, 0, 30);
    stepSeaBody(b, 2, 0.1, 0.2, 0.02, 30);
    const p = newSeaPose();
    lerpSeaPose(b, 0, p); expect(p.y).toBe(b.prev.y); expect(p.r).toBe(b.prev.r);
    lerpSeaPose(b, 1, p); expect(p.y).toBe(b.cur.y); expect(p.r).toBe(b.cur.r);
    lerpSeaPose(b, 0.5, p); expect(p.y).toBeCloseTo((b.prev.y + b.cur.y) / 2, 12);
  });

  it('Hub springt nur ab 4 m Abweichung (Teleport), sonst federt er', () => {
    const b = newSeaBody();
    stepSeaBody(b, 0, 0, 0, 0, 38);
    stepSeaBody(b, 1, 0, 0, 0, 38);
    expect(b.cur.y).toBeGreaterThan(0); expect(b.cur.y).toBeLessThan(0.1);
    stepSeaBody(b, 50, 0, 0, 0, 38);
    expect(b.cur.y).toBe(50);
  });
});
