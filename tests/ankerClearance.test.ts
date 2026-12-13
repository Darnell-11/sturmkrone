// Patch 4.9.8a-Hotfix – Bau-Prüfung der Stadt Ankerglück ohne Browser: die ganze Stadt wird offline aus `terrain.bin` und `layout.json`
// gebaut, dann gelten harte Abstandsregeln. Keine Stützmauer in einer Haus-, Seiten- oder Gassentreppe, keine Mauerlinie durch ein Haus,
// keine losen Mauerstücke unter 1 m, keine doppelten Mauern auf derselben Kante, keine Löcher in der Laufhöhe und keine offenen
// Außenecken an Sockeln und Gesimsen der Häuser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ANKER_STAIRS, ankerHeight, clearAnkerFloors, fineGround, fineMask, setAnkerFine, settleAnkerGround, sinkAnkerGround } from '../src/world/anker/ankerField';
import { Batch, Modules, seededOf } from '../src/world/anker/ankerGeo';
import { ankerCitySteps, cornerJoin, ringJoin } from '../src/world/anker/ankerCity';
import { edgeWallSteps, fieldStepSteps, floorWallSteps, fortSteps, pruneRetains } from '../src/world/anker/ankerFort';
import { heroSteps } from '../src/world/anker/ankerHeroes';
import { inCathedral } from '../src/world/anker/ankerCathedral';
import { inLaneCore, laneVeto, propSteps } from '../src/world/anker/ankerProps';
import type { RetainFoot, StairFoot } from '../src/world/anker/ankerTown';
import { ANKER_LANES, ANKER_CAPE_PAVE, ANKER_PIRATE_ZONE, ANKER_TERRACES, ANKER_TOWN_BASE, pointInPoly } from '../src/data/ankerIsland';

const DIR = join(__dirname, '..', 'public', 'assets', 'world', 'harbor_496d', 'anker');
type P = [number, number];
type Lot = { id: string; kind: string; x: number; z: number; w: number; d: number; yaw: number; poly: P[] };
const run = <T>(g: Generator<void, T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
const inP = (poly: readonly (readonly [number, number])[], x: number, z: number) => pointInPoly(poly as P[], x, z);
const segD = (x: number, z: number, a: readonly number[], b: readonly number[]) => {
  const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / l2));
  return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
};
const edgeD = (poly: readonly (readonly [number, number])[], x: number, z: number) => { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, segD(x, z, poly[i], poly[(i + 1) % poly.length])); return m; };
/** tiefer als `tol` im Vieleck */
const deep = (poly: readonly (readonly [number, number])[], x: number, z: number, tol: number) => inP(poly, x, z) && edgeD(poly, x, z) > tol;
/** Punkte über ein Viereck (Grundriss eines Mauerstücks samt Streifen) */
function area(poly: readonly (readonly [number, number])[], step = 0.15): P[] {
  const out: P[] = [], [a, b, c, d] = poly;
  for (let u = 0.02; u <= 0.98; u += step / Math.max(0.2, Math.hypot(b[0] - a[0], b[1] - a[1])))
    for (let v = 0.02; v <= 0.98; v += step / Math.max(0.2, Math.hypot(d[0] - a[0], d[1] - a[1]))) {
      const x0 = a[0] + (b[0] - a[0]) * u, z0 = a[1] + (b[1] - a[1]) * u, x1 = d[0] + (c[0] - d[0]) * u, z1 = d[1] + (c[1] - d[1]) * u;
      out.push([x0 + (x1 - x0) * v, z0 + (z1 - z0) * v]);
    }
  return out;
}
/** Punkte auf der Mauerlinie */
function line(l: readonly (readonly [number, number])[]): P[] {
  const [a, b] = l, n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n] as P);
}

let R: RetainFoot[] = [];
let doorFeet: StairFoot[] = [];
let lots: Lot[] = [];
let inTownZone: (x: number, z: number) => boolean = () => false;
let fine: ReturnType<typeof setAnkerFine>;
let SINK: any;
let BATCH: Batch;
let propBlockers: any[] = [];

beforeAll(() => {
  const bin = readFileSync(join(DIR, 'terrain.bin'));
  fine = setAnkerFine(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  clearAnkerFloors();
  const layout = JSON.parse(readFileSync(join(DIR, 'layout.json'), 'utf8'));
  lots = layout.lots;
  const sink: any = { blockers: [], decks: [], roofs: [], glows: [], lights: [], smoke: [], ceilings: [], ox: 0, oz: 160, doors: [], flags: [] };
  const B = new Batch(96), lit = new Batch(96), mod = new Modules(96);
  run(ankerCitySteps({ b: B, lit, mod, sink, H: ankerHeight, lots, models: [] } as any));
  const kl = lots.find((l) => l.kind === 'kathedrale')!, kc = Math.cos((kl.yaw * Math.PI) / 180), ks = Math.sin((kl.yaw * Math.PI) / 180);
  const inKath = (x: number, z: number) => inCathedral((x - kl.x) * kc - (z - kl.z) * ks, (x - kl.x) * ks + (z - kl.z) * kc);
  const inLot = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of lots) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inP(l.poly, x, z)) return true; return false; };
  const halls = lots.filter((l) => l.kind === 'taverne' || l.kind === 'schmiede');
  const inHall = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of halls) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inP(l.poly, x, z)) return true; return false; };
  run(edgeWallSteps(B, sink, ankerHeight, layout.lots, inHall));
  const fort = run(fortSteps(B, sink, ankerHeight, layout));
  const hero = run(heroSteps(B, new Batch(0), sink, ankerHeight, layout, new Batch(0)));
  run(floorWallSteps(B, sink, ankerHeight, inLot, inHall));
  sinkAnkerGround(inLot);
  inTownZone = (x, z) => !pointInPoly(ANKER_CAPE_PAVE, x, z) && (pointInPoly(ANKER_TOWN_BASE, x, z) || pointInPoly(ANKER_PIRATE_ZONE, x, z) || ANKER_TERRACES.some((t) => pointInPoly(t.poly, x, z)) || fineMask(fine, fine.cob, x, z) > 0);
  run(fieldStepSteps(B, sink, inTownZone, inLot));
  const nb = sink.blockers.length;
  run(propSteps({ B, G: new Batch(0), sink, H: ankerHeight, layout, rnd: seededOf('ankerglueck:props'), inLot, cannons: fort.cannons, anchor: fort.anchor, lanterns: fort.lanterns, bastion: fort.bastion, places: hero.props } as any));
  propBlockers = sink.blockers.slice(nb);
  settleAnkerGround();
  pruneRetains(B, sink);
  SINK = sink; BATCH = B;
  R = sink.retains ?? [];
  doorFeet = sink.stairFeet ?? [];
});

describe('Ankerglück-Bauprüfung (4.9.8a-Hotfix)', () => {
  it('die Stadt hat Stützmauern und erfasste Haustreppen (sonst prüft der Test nichts)', () => {
    expect(R.length).toBeGreaterThan(400);
    expect(doorFeet.length).toBeGreaterThan(50);
  });

  it('keine Stützmauer samt Streifen in einer Haus- oder Seitentreppe, keine Mauerlinie auf einer Gassentreppe', () => {
    const lanes = ANKER_STAIRS.map((s) => {
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, px = -uz, pz = ux, w = s.hw;
      return [[s.ax + px * w, s.az + pz * w], [s.bx + px * w, s.bz + pz * w], [s.bx - px * w, s.bz - pz * w], [s.ax - px * w, s.az - pz * w]] as P[];
    });
    const bad: string[] = [];
    for (const r of R) {
      const pts = area(r.poly), lp = line(r.line);
      const f = doorFeet.find((s) => pts.some(([x, z]) => deep(s.poly, x, z, 0.05)));
      if (f) bad.push(`${r.src} in ${f.kind}-Treppe bei (${r.line[0][0].toFixed(1)}, ${(r.line[0][1] + 160).toFixed(1)})`);
      else if (lanes.some((q) => lp.some(([x, z]) => deep(q, x, z, 0.05)))) bad.push(`${r.src} auf Gassentreppe bei (${r.line[0][0].toFixed(1)}, ${(r.line[0][1] + 160).toFixed(1)})`);
    }
    expect(bad).toEqual([]);
  });

  it('keine Mauerlinie durch ein Haus', () => {
    const bad = R.filter((r) => lots.some((l) => line(r.line).some(([x, z]) => deep(l.poly, x, z, 0.15)))).map((r) => `${r.src} bei (${r.line[0][0].toFixed(1)}, ${(r.line[0][1] + 160).toFixed(1)})`);
    expect(bad).toEqual([]);
  });

  it('keine losen Mauerstücke unter 1 m mit zwei offenen Enden', () => {
    const bad = R.filter((r) => r.first && r.last && r.len < 1).map((r) => `${r.src} ${r.len.toFixed(2)} m bei (${r.line[0][0].toFixed(1)}, ${(r.line[0][1] + 160).toFixed(1)})`);
    expect(bad).toEqual([]);
  });

  it('keine doppelte Mauer auf derselben Kante (zwei gleich hohe Fronten nebeneinander lesen sich als lose Scheibe)', () => {
    const bad: string[] = [];
    for (let i = 0; i < R.length; i++) {
      const A = R[i], [a0, a1] = A.line, L = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1, ex = (a1[0] - a0[0]) / L, ez = (a1[1] - a0[1]) / L;
      if (A.top <= A.low + 0.1) continue;
      for (let j = i + 1; j < R.length; j++) {
        const Bq = R[j], [b0, b1] = Bq.line, M = Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) || 1;
        if (Bq.top <= Bq.low + 0.1 || Math.abs(Bq.top - A.top) > 0.1 || Math.abs(Bq.low - A.low) > 0.1) continue;
        if (Math.abs(((b1[0] - b0[0]) * ex + (b1[1] - b0[1]) * ez) / M) < 0.97) continue;
        const lat = (q: readonly number[]) => Math.abs((q[0] - a0[0]) * -ez + (q[1] - a0[1]) * ex);
        if (lat(b0) > 0.3 || lat(b1) > 0.3) continue;
        const s0 = (b0[0] - a0[0]) * ex + (b0[1] - a0[1]) * ez, s1 = (b1[0] - a0[0]) * ex + (b1[1] - a0[1]) * ez;
        // die Enden überlappen an Ecken bewusst je 0,5 m (Überstand): erst darüber ist es eine zweite Mauer
        if (Math.min(L, Math.max(s0, s1)) - Math.max(0, Math.min(s0, s1)) > 1.2) bad.push(`${A.src}/${Bq.src} bei (${a0[0].toFixed(1)}, ${(a0[1] + 160).toFixed(1)})`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('keine Löcher in der Laufhöhe der Stadt (kein Punkt fällt über 0,8 m unter alle vier Nachbarn)', () => {
    const holes: string[] = [];
    for (let x = -130; x <= 125; x += 0.5) for (let z = -190; z <= 80; z += 0.5) {
      if (!inTownZone(x, z) || !(fineGround(fine, x, z) > 0.2)) continue;
      const h = ankerHeight(x, z), lo = Math.min(ankerHeight(x + 0.3, z), ankerHeight(x - 0.3, z), ankerHeight(x, z + 0.3), ankerHeight(x, z - 0.3));
      if (!Number.isFinite(h) || h < lo - 0.8) holes.push(`(${x}, ${z + 160}) ${h.toFixed(2)} statt ${lo.toFixed(2)}`);
    }
    expect(holes).toEqual([]);
  });

  it('Sockel und Gesimse schließen jede Außenecke aller Häuser: Gehrung bis zum gemeinsamen Außenpunkt oder Fase, kein Stachel', () => {
    const open: string[] = [];
    let corners = 0, bevels = 0;
    for (const l of lots) {
      const n = l.poly.length;
      const E = l.poly.map((a, i) => {
        const q = l.poly[(i + 1) % n], L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1, ex = (q[0] - a[0]) / L, ez = (q[1] - a[1]) / L;
        let nx = ez, nz = -ex;
        if (inP(l.poly, (a[0] + q[0]) / 2 + nx * 0.05, (a[1] + q[1]) / 2 + nz * 0.05)) { nx = -nx; nz = -nz; }
        return { a: a as P, q: q as P, ex, ez, nx, nz, L };
      });
      for (let i = 0; i < n; i++) {
        const A = E[i], K = E[(i + 1) % n];
        if (A.ex * K.nx + A.ez * K.nz < 0.05) continue; // Innenecke oder gerader Stoß
        corners++;
        for (const [oa, ob] of [[0.1, 0.1], [0.1, 0.12], [0.12, 0.1], [0.14, 0.14], [0.15, 0.15], [0.08, 0.08], [0.16, 0.16]]) {
          const c = cornerJoin(A.ex, A.ez, A.nx, A.nz, K.nx, K.nz, oa, ob)!;
          const PA = [A.q[0] + A.ex * c.tA + A.nx * oa, A.q[1] + A.ez * c.tA + A.nz * oa], PB = [A.q[0] - K.ex * c.tB + K.nx * ob, A.q[1] - K.ez * c.tB + K.nz * ob];
          if (c.tA > 2.5 * Math.max(oa, ob) + 1e-9 || c.tB > 2.5 * Math.max(oa, ob) + 1e-9) open.push(`${l.id} Ecke ${i}: Stachel`);
          if (c.bevel) bevels++;
          else if (Math.hypot(PA[0] - PB[0], PA[1] - PB[1]) > 1e-6) open.push(`${l.id} Ecke ${i}: ${Math.hypot(PA[0] - PB[0], PA[1] - PB[1]).toFixed(3)} m offen`);
          // die Bänder selbst bekommen dieselben Werte (Ende der einen, Anfang der anderen Kante)
          const out = (x: number) => (x === i ? oa : ob), Ji = ringJoin(E, i, out, () => true), Jk = ringJoin(E, (i + 1) % n, out, () => true);
          if (Math.abs((Ji.s1 ?? 0) - c.tA) > 1e-9 || Math.abs((Jk.s0 ?? 0) + c.tB) > 1e-9 || (c.bevel && !Ji.bevel)) open.push(`${l.id} Ecke ${i}: Anschluss`);
        }
      }
    }
    expect(corners).toBeGreaterThan(300);
    expect(bevels).toBeLessThan(corners);
    expect(open).toEqual([]);
  });

  it('Sockel, Gesimse und Hütten-Bänder laufen über den Ecken-Anschluss', () => {
    const c = readFileSync(join(__dirname, '..', 'src', 'world', 'anker', 'ankerCity.ts'), 'utf8');
    expect((c.match(/band\(B, '(stein|koralle|holz)', a, q, nx, nz,[^;]*ringJoin\(/g) ?? []).length).toBe(6);
    expect(c).not.toMatch(/band\(B, '(stein|koralle|holz)', a, q, nx, nz, [^;]*, (0\.\d+|arc \? 0\.12 : 0\.1|flat \? 0\.16 : 0\.1)\);/);
  });
});

// Patch 4.9.8a-Final – Treppen vollständig (Stand vor 4.9.8a-Polish), Wege frei, keine losen Platten
const FIX = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'ankerStairs498.json'), 'utf8')) as { doors: [number, number, number, number, number, number, string][]; lanes: [string, number, number, number, number, number, number, number, number][] };
/** liegt der Punkt im Grundriss eines Blockers (Kreis oder gedrehter Kasten, lokale Koordinaten)? */
function inBlocker(b: any, x: number, z: number, pad = 0): boolean {
  const bx = b.x - SINK.ox, bz = b.z - SINK.oz;
  if (b.hw === undefined || b.hd === undefined) return Math.hypot(x - bx, z - bz) < b.r + pad;
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), dx = x - bx, dz = z - bz;
  const u = dx * c - dz * s, v = dx * s + dz * c;
  return Math.abs(u) < b.hw + pad && Math.abs(v) < b.hd + pad;
}

describe('Ankerglück 4.9.8a-Final: Treppen, Wege, lose Platten', () => {
  it('Treppen-Zahl, Lage und Ausrichtung gleich dem Stand vor 4.9.8a-Polish (5cdcef8): 57 Haustreppen mit 182 Stufen, 7 Gassentreppen', () => {
    const now = (SINK.doors as any[]).filter((d) => d.steps > 0);
    expect(now.length).toBe(FIX.doors.length);
    expect(now.reduce((a, d) => a + d.steps, 0)).toBe(FIX.doors.reduce((a, d) => a + d[5], 0));
    for (const [x, z, y, nx, nz, steps, kind] of FIX.doors) {
      const d = now.find((q) => Math.abs(q.x - x) < 0.02 && Math.abs(q.z - z) < 0.02);
      expect(d, `Haustreppe bei (${x}, ${z}) fehlt`).toBeTruthy();
      expect([+d.y.toFixed(2), +d.nx.toFixed(3), +d.nz.toFixed(3), d.steps, d.kind]).toEqual([y, nx, nz, steps, kind]);
    }
    expect(ANKER_STAIRS.length).toBe(FIX.lanes.length);
    for (const [id, ax, az, bx, bz, ay, by, hw, n] of FIX.lanes) {
      const s = ANKER_STAIRS.find((q) => q.id === id && q.ax === ax && q.az === az)!;
      expect(s, `Gassentreppe ${id} fehlt`).toBeTruthy();
      expect([s.bx, s.bz, s.ay, s.by, s.hw, s.n]).toEqual([bx, bz, ay, by, hw, n]);
    }
  });

  it('alle Gassen und Treppen (Pier → Unterstadt → Gassen → Markt → Oberstadt, Dom, Bastion) sind auf der Mittellinie frei und ohne Sprung begehbar', () => {
    const bad: string[] = [];
    const solid = (SINK.blockers as any[]).filter((b) => b.r < 8 && !(b.low !== undefined && b.low <= 0.45));
    for (const L of ANKER_LANES) {
      if (L.trail) continue;
      let prev = NaN;
      for (let i = 1; i < L.pts.length; i++) {
        const a = L.pts[i - 1], b = L.pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.3));
        for (let k = 0; k <= n; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n, h = ankerHeight(x, z);
          if (!Number.isFinite(h)) { bad.push(`${L.id} ohne Boden bei (${x.toFixed(1)}, ${z.toFixed(1)})`); continue; }
          if (Number.isFinite(prev) && Math.abs(h - prev) > 0.5) bad.push(`${L.id} Sprung ${(h - prev).toFixed(2)} m bei (${x.toFixed(1)}, ${z.toFixed(1)})`);
          prev = h;
          // frei, wenn quer über die Gasse (innere 70 %) ein Durchgang von Schulterbreite (Figur 0,35 m + 0,1 m Luft) bleibt
          const tx = -(b[1] - a[1]), tz = b[0] - a[0], tl = Math.hypot(tx, tz) || 1;
          let free = false;
          for (let o = -0.7 * L.hw; o <= 0.7 * L.hw + 1e-6 && !free; o += 0.1) {
            const px = x + (tx / tl) * o, pz = z + (tz / tl) * o;
            free = !solid.some((bl) => inBlocker(bl, px, pz, 0.45) && !(bl.top !== undefined && bl.top < h + 0.45));
          }
          if (!free) bad.push(`${L.id} versperrt bei (${x.toFixed(1)}, ${z.toFixed(1)})`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('keine Requisite (Kiste, Fass, Poller, Bank) im Kern einer Gasse oder auf einer Gassentreppe', () => {
    const bad = propBlockers.filter((b) => b.r < 3 && inLaneCore(b.x - SINK.ox, b.z - SINK.oz, b.hw !== undefined ? Math.min(b.hw, b.hd) : b.r)).map((b) => [+(b.x - SINK.ox).toFixed(1), +(b.z - SINK.oz).toFixed(1), b.r]);
    expect(bad).toEqual([]);
    expect(laneVeto.count).toBeGreaterThan(0);
  });

  it('keine losen Platten mehr: ein zweiter Prüflauf gegen das fertige Gelände findet kein Stück ohne Stufe und keinen schwebenden Streifen', () => {
    expect(pruneRetains(BATCH, SINK)).toEqual({ pieces: 0, aprons: 0 });
  });
});
