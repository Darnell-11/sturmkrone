// Patch 4.9.8a-Rescue (C) – die neu gebaute Meister-Schmiede von Ankerglück, offline aus `terrain.bin` und `layout.json`.
// 1. Trocken: eine Raum-Decke (`room`) überspannt Halle, Dachüberstand und Steintreppe (drinnen kein Regen, keine Spritzer).
// 2. Ein Amboss: Bau, Bodos Platz (`forgeShow` legt das Werkstück 0,85 m vor ihn) und der 3D-Amboss-Klang liegen auf demselben Punkt.
// 3. Steintreppe: als Treppen-Grundriss gemeldet (Stützmauern enden an der Wange), keine Boden-Ringmauern mehr vor der Halle.
// 4. Begehbar: von der Treppe aus erreicht man jede Seite des Ambosses und die Esse (keine unsichtbaren Hindernisse im Weg).
import { beforeAll, describe, expect, it } from 'vitest';
import { ANKER_NPC, SMITHY_ANVIL, pointInPoly } from '../src/data/ankerIsland';
import { ANKERGLUECK_AUDIO } from '../src/data/islandAudio';
import { SMITHY_HALL } from '../src/world/anker/ankerHeroes';
import type { RetainFoot, StairFoot } from '../src/world/anker/ankerTown';
import { buildAnkerOffline, type AnkerBuilt, type Lot } from './helpers/ankerBuild';

type P = [number, number];
let A: AnkerBuilt;
let sm: Lot;
let c = 1, s = 0, floorY = 0;
/** lokal (Lot-Rahmen wie `Loc`) → Inselkoordinaten */
const W = (lx: number, lz: number): P => [sm.x + lx * c + lz * s, sm.z - lx * s + lz * c];
/** Inselkoordinaten → lokal */
const toL = (x: number, z: number): P => { const dx = x - sm.x, dz = z - sm.z; return [dx * c - dz * s, dx * s + dz * c]; };
let foot: StairFoot | undefined;

beforeAll(() => {
  A = buildAnkerOffline();
  sm = A.lots.find((l) => l.kind === 'schmiede')!;
  const a = (sm.yaw * Math.PI) / 180;
  c = Math.cos(a); s = Math.sin(a);
  floorY = A.layout.floors.schmiede;
  const front = W(SMITHY_HALL.stairX, -SMITHY_HALL.hd - 0.2);
  foot = (A.sink.stairFeet as StairFoot[]).find((f) => pointInPoly(f.poly, front[0], front[1]));
}, 180000);

describe('Meister-Schmiede (4.9.8a-Rescue C)', () => {
  it('die Raum-Decke deckt Halle, Dachüberstand und Treppe (100 % trocken)', () => {
    const { hw, hd, yE } = SMITHY_HALL;
    const room = (A.sink.ceilings as { poly: P[]; y0: number; room?: boolean }[]).filter((q) => q.room && pointInPoly(q.poly, sm.x, sm.z));
    expect(room.length).toBe(1);
    expect(room[0].y0).toBeCloseTo(floorY + yE - 0.1, 3);
    const pts: P[] = [];
    for (let lx = -hw - 0.7; lx <= hw + 0.7; lx += 0.35) for (let lz = -hd - 0.7; lz <= hd + 0.7; lz += 0.35) pts.push(W(lx, lz));
    expect(foot).toBeTruthy();
    for (const p of foot!.poly) { const l = toL(p[0], p[1]); if (l[1] > -hd - 0.75) pts.push(p); }
    const wet = pts.filter((p) => !pointInPoly(room[0].poly, p[0], p[1]));
    expect(wet).toEqual([]);
  });

  it('Amboss, Bodos Platz und der 3D-Amboss-Klang liegen auf demselben Punkt', () => {
    const anvil = A.heroProps.filter((p) => p.kind === 'amboss' && Math.hypot(p.x - sm.x, p.z - sm.z) < 9);
    expect(anvil.length).toBe(1);
    const at = W(SMITHY_ANVIL.lx, SMITHY_ANVIL.lz);
    expect(Math.hypot(anvil[0].x - at[0], anvil[0].z - at[1])).toBeLessThan(0.01);
    const snd = ANKERGLUECK_AUDIO.emitters.find((e) => e.id === 'amboss')!;
    expect(Math.hypot(snd.x - anvil[0].x, snd.z - anvil[0].z)).toBeLessThan(0.01);
    // forgeShow: Werkstück = Bodos Lage + (sin, cos)(Blick) · 0,85
    const [bx, bz, by] = ANKER_NPC.bodo;
    expect(Math.hypot(bx + Math.sin(by) * 0.85 - anvil[0].x, bz + Math.cos(by) * 0.85 - anvil[0].z)).toBeLessThan(0.02);
    for (const n of [ANKER_NPC.bodo, ANKER_NPC.grete]) expect(pointInPoly(sm.poly, n[0], n[1])).toBe(true);
  });

  it('die Steintreppe ist ein Treppen-Grundriss; vor der Halle liegt keine Boden-Ringmauer mehr', () => {
    expect(foot?.kind).toBe('tuer');
    const { hw, hd } = SMITHY_HALL;
    const bad = (A.sink.retains as RetainFoot[]).filter((r) => r.src === 'floor' && r.line.some((q) => {
      const l = toL(q[0], q[1]);
      return Math.abs(l[0]) < hw + 0.3 && l[1] > -hd - 2 && l[1] < hd + 0.3;
    }));
    expect(bad.map((r) => r.line.map((q) => `(${q[0].toFixed(1)}, ${(q[1] + 160).toFixed(1)})`).join('→'))).toEqual([]);
  });

  it('von der Treppe aus ist jede Seite des Ambosses und die Esse erreichbar (Spielfigur 0,35 m)', () => {
    const { hw, hd, forgeX, forgeZ } = SMITHY_HALL, rP = 0.35, step = 0.1;
    const near = (A.sink.blockers as { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number }[])
      .filter((b) => Math.hypot(b.x - sm.x, b.z - 160 - sm.z) < 14);
    const free = (lx: number, lz: number) => {
      const [x, z] = W(lx, lz);
      for (const b of near) {
        const dx = x - b.x, dz = z - (b.z - 160);
        if (b.hw === undefined || b.hd === undefined) { if (Math.hypot(dx, dz) < b.r + rP) return false; continue; }
        const bc = Math.cos(b.yaw ?? 0), bs = Math.sin(b.yaw ?? 0), u = dx * bc - dz * bs, v = dx * bs + dz * bc;
        const ex = Math.max(0, Math.abs(u) - b.hw), ez = Math.max(0, Math.abs(v) - b.hd);
        if (Math.hypot(ex, ez) < rP) return false;
      }
      return true;
    };
    const inside = (lx: number, lz: number) => {
      if (Math.abs(lx) <= hw && lz >= -hd && lz <= hd) return true;
      const p = W(lx, lz);
      return pointInPoly(foot!.poly, p[0], p[1]);
    };
    const x0 = -hw, z0 = -hd - 3, nx = Math.round((2 * hw) / step) + 1, nz = Math.round((2 * hd + 3) / step) + 1;
    const seen = new Uint8Array(nx * nz), id = (lx: number, lz: number) => Math.round((lz - z0) / step) * nx + Math.round((lx - x0) / step);
    const start: P = [SMITHY_HALL.stairX, -hd - 0.45];
    expect(inside(start[0], start[1]) && free(start[0], start[1])).toBe(true);
    const q: number[] = [id(start[0], start[1])];
    seen[q[0]] = 1;
    while (q.length) {
      const k = q.pop()!, i = k % nx, j = Math.floor(k / nx);
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
        const n = b * nx + a;
        if (seen[n]) continue;
        const lx = x0 + a * step, lz = z0 + b * step;
        if (!inside(lx, lz) || !free(lx, lz)) continue;
        seen[n] = 1;
        q.push(n);
      }
    }
    const { lx: ax, lz: az } = SMITHY_ANVIL;
    const goals: [string, number, number][] = [['vor dem Amboss', ax, az - 0.8], ['links', ax - 1.0, az], ['rechts', ax + 0.95, az], ['Bodos Platz', ax, az + 0.85], ['vor der Esse', forgeX, forgeZ - 0.5]];
    expect(goals.filter(([, lx, lz]) => !seen[id(lx, lz)]).map((g) => g[0])).toEqual([]);
  });
});
