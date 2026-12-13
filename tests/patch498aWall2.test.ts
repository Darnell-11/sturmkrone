// 4.9.8a-Wall-2: die hohe Nordmauer hinten um Ankerglück (`ANKER_WALL_REAR`). Sie gab es in keinem früheren Stand (13f1617 bis c0939c8 hatten
// hinten nur Stützmauern und seit dem Wall-Fix eine Zinnen-Brüstung); jetzt steht dort eine volle Stadtmauer wie im Osten: Wehrgang 5,4 m über
// der Stadtseite, Brüstung mit Zinnen, Blocker auf ganzer Länge, zwei Aufgänge, Endturm – mit Abstand zu Häusern, Gassen, Treppen und Pfad.
import { beforeAll, describe, expect, it } from 'vitest';
import { ANKER_LANES, ANKER_WALL, ANKER_WALL_REAR, rearWallGap, segDist } from '../src/data/ankerIsland';
import { ankerFloorAt, ankerHeight, stairHeight } from '../src/world/anker/ankerField';
import { REAR_WALL, WALL } from '../src/world/anker/ankerFort';
import type { RetainFoot, StairFoot } from '../src/world/anker/ankerTown';
import { buildAnkerOffline, type AnkerBuilt } from './helpers/ankerBuild';

let A: AnkerBuilt;
let R: RetainFoot[];
type Blk = { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number; top?: number; camTop?: number };

beforeAll(() => {
  A = buildAnkerOffline();
  R = A.sink.retains as RetainFoot[];
}, 180000);

const inside = (b: Blk, x: number, z: number): boolean => {
  const px = x - (b.x - A.sink.ox), pz = z - (b.z - A.sink.oz);
  if (px * px + pz * pz > (b.r + 1) ** 2) return false;
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), lx = px * c - pz * s, lz = px * s + pz * c;
  return Math.abs(lx) <= (b.hw ?? b.r) + 0.02 && Math.abs(lz) <= (b.hd ?? b.r) + 0.02;
};
/** höchste Blocker-Oberkante (mit `top`) über einem Punkt */
const topAt = (x: number, z: number): number => (A.sink.blockers as Blk[]).reduce((m, b) => (b.top !== undefined && b.top < 60 && inside(b, x, z) ? Math.max(m, b.top) : m), -Infinity);
/** Stücke der Linie mit Normale zur Stadt (innen) */
const pieces = () => {
  const out: { a: readonly number[]; b: readonly number[]; L: number; ux: number; uz: number; ix: number; iz: number }[] = [];
  for (let i = 1; i < ANKER_WALL_REAR.length; i++) {
    const a = ANKER_WALL_REAR[i - 1], b = ANKER_WALL_REAR[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let ix = uz, iz = -ux;
    if (ix * (REAR_WALL.cx - a[0]) + iz * (REAR_WALL.cz - a[1]) < 0) { ix = -ix; iz = -iz; }
    out.push({ a, b, L, ux, uz, ix, iz });
  }
  return out;
};

describe('Nordmauer hinten um Ankerglück (4.9.8a-Wall-2)', () => {
  it('läuft von der Schlupfpforte bis zur Südwest-Ecke des Westviertels (über 230 m)', () => {
    const [a, b] = ANKER_WALL[0], ux = a[0] - b[0], uz = a[1] - b[1], L = Math.hypot(ux, uz);
    const north = [a[0] + (ux / L) * 5.2, a[1] + (uz / L) * 5.2];
    expect(Math.hypot(ANKER_WALL_REAR[0][0] - north[0], ANKER_WALL_REAR[0][1] - north[1])).toBeLessThan(0.5);
    const e = ANKER_WALL_REAR[ANKER_WALL_REAR.length - 1];
    expect(Math.hypot(e[0] + 106, e[1] + 12)).toBeLessThan(1.5);
    expect(pieces().reduce((s, p) => s + p.L, 0)).toBeGreaterThan(230);
  });

  it('Wehrgang 5,4 m über dem Grund (innen mindestens 5 m), Körper und Zinnen-Brüstung ohne Lücke', () => {
    let n = 0;
    for (const p of pieces()) {
      for (let s = 1.5; s <= p.L - 1.5; s += 1.5) {
        const x = p.a[0] + p.ux * s, z = p.a[1] + p.uz * s, qx = x + p.ix * 2.4, qz = z + p.iz * 2.4;
        const top = topAt(x, z);
        expect(top, `${x.toFixed(1)}, ${(z + 160).toFixed(1)}`).toBeGreaterThan(-Infinity);
        // am Aufstieg aus der Senke auf die Ecke der Oberstadt-Ost (Linienpunkt 6) steigt der Wehrgang noch: die Terrassenecke liegt innen
        // bis 3,5 m unter ihm (nicht erreichbar), darum dort nur die übrigen Prüfungen
        const jn = Math.hypot(x - ANKER_WALL_REAR[6][0], z - ANKER_WALL_REAR[6][1]) < 3.5;
        if (!jn && !ankerFloorAt(qx, qz) && stairHeight(qx, qz) !== stairHeight(qx, qz)) expect(top - ankerHeight(qx, qz), `${x.toFixed(1)}, ${(z + 160).toFixed(1)}`).toBeGreaterThan(WALL.h - 0.4);
        // Brüstung außen: Blocker bis über die Zinnen
        expect(topAt(x - p.ix * 1.1, z - p.iz * 1.1)).toBeGreaterThan(top + WALL.par + 0.5);
        n++;
      }
    }
    expect(n).toBeGreaterThan(130);
  });

  it('hält Abstand zu Häusern, Gassen, Treppen und dem Schmugglerpfad', () => {
    for (const l of A.lots) {
      const P = l.poly;
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s <= L; s += 0.5) expect(rearWallGap(a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L), l.id).toBeGreaterThan(2);
      }
    }
    for (const L of ANKER_LANES) {
      for (let i = 1; i < L.pts.length; i++) {
        const a = L.pts[i - 1], b = L.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let s = 0; s <= len; s += 0.5) expect(rearWallGap(a[0] + ((b[0] - a[0]) * s) / len, a[1] + ((b[1] - a[1]) * s) / len) - L.hw, L.id).toBeGreaterThan(L.trail ? 6 : 3);
      }
    }
    for (const f of (A.sink.stairFeet ?? []) as StairFoot[]) for (const q of f.poly) expect(rearWallGap(q[0], q[1])).toBeGreaterThan(2);
    // die Mauer läuft nie über eine Gassenlinie
    for (const p of pieces()) for (const L of ANKER_LANES) for (let i = 1; i < L.pts.length; i++) {
      expect(segDist(L.pts[i][0], L.pts[i][1], p.a[0], p.a[1], p.b[0], p.b[1])).toBeGreaterThan(L.hw + WALL.th / 2);
    }
  });

  it('Stützmauern unter der Mauer tragen keine eigene Brüstung', () => {
    const under = R.filter((r) => rearWallGap((r.line[0][0] + r.line[1][0]) / 2, (r.line[0][1] + r.line[1][1]) / 2) < REAR_WALL.gap);
    expect(under.length).toBeGreaterThan(40);
    for (const r of under) expect(r.par).toBe(false);
  });

  it('zwei Aufgänge führen von der Stadtseite auf den Wehrgang', () => {
    const P = pieces();
    expect(REAR_WALL.stairs.length).toBe(2);
    for (const [i, t0, t1] of REAR_WALL.stairs) {
      const p = P[i], off = WALL.th / 2 + 0.95;
      const at = (t: number): [number, number] => [p.a[0] + p.ux * p.L * t + p.ix * off, p.a[1] + p.uz * p.L * t + p.iz * off];
      const dir = Math.sign(t1 - t0), [bx, bz] = at(t1 - (dir * 0.4) / p.L), [fx, fz] = at(t0 + (dir * 0.2) / p.L);
      const wall = topAt(p.a[0] + p.ux * p.L * t1, p.a[1] + p.uz * p.L * t1);
      expect(ankerHeight(bx, bz), `oben ${i}`).toBeGreaterThan(wall - 0.5);
      expect(ankerHeight(fx, fz), `unten ${i}`).toBeLessThan(wall - WALL.h + 0.8);
    }
  });

  it('ein Turm schließt das Südwest-Ende (höher als der Wehrgang)', () => {
    const e = ANKER_WALL_REAR[ANKER_WALL_REAR.length - 1], wall = topAt(e[0], e[1] + 3);
    const tw = (A.sink.blockers as Blk[]).filter((b) => b.top === undefined && (b.camTop ?? 0) > wall + 2 && inside(b, e[0], e[1]));
    expect(tw.length).toBe(1);
  });
});
