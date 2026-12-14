// 4.9.8a-Wall-Fix: Kollisions-Parität in Ankerglück, 1 : 1 in beide Richtungen (offline gebaut wie im Spiel):
//  A) kein unsichtbarer Blocker – jeder Blocker der Stadt gehört zu sichtbarer Geometrie (eigene Dreiecke/Bauteile, ein Haus-Modell auf
//     seinem Bauplatz oder ein Ausstattungs-Modell);
//  B) kein durchlaufbarer Block – jeder sichtbare Kasten über 0,35 m im Körperband hat einen Blocker oder eine Lauffläche obendrauf.
// Mauerstummel in Gassen prüft `patch498aWallFix.test.ts`, die Nordmauer `patch498aWall2.test.ts`.
import { beforeAll, describe, expect, it } from 'vitest';
import { ANKER_PIERS } from '../src/data/ankerIsland';
import { Batch, Modules } from '../src/world/anker/ankerGeo';
import { ankerHeight } from '../src/world/anker/ankerField';
import { buildAnkerOffline, type AnkerBuilt } from './helpers/ankerBuild';

type Blk = { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number; top?: number; low?: number };
/** Körper der Spielfigur: was niedriger als 0,35 m ist, steigt man hinauf; Kästen, deren Unterkante über 1,6 m liegt, gehen über den Kopf */
const STEP = 0.35, HEAD = 1.6;

let A: AnkerBuilt;
const batches = new Set<Batch>();
const mods: number[] = [];
/** x, y (Unterkante), z, sx, sy, sz, yaw, pitch, fest (1) / Licht, Glas, Tuch (0) */
const boxes: number[][] = [];
let tris: number[] = [];
const GRID = 4, grid = new Map<string, number[]>();

beforeAll(() => {
  const B = Batch.prototype as any, M = Modules.prototype as any;
  const ob = B.buf, obx = B.box, om = M.put;
  B.buf = function (...a: unknown[]) { batches.add(this); return ob.apply(this, a); };
  B.box = function (mat: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, skip = 0, pitch = 0) {
    boxes.push([x, y, z, sx, sy, sz, yaw, pitch, mat === 'licht' || mat === 'glas' || mat === 'tuch' ? 0 : 1]);
    return obx.call(this, mat, x, y, z, sx, sy, sz, yaw, skip, pitch);
  };
  M.put = function (kind: string, x: number, y: number, z: number, yaw: number, sx = 1, sy = sx, sz = sx, ...rest: unknown[]) {
    mods.push(x, y, z, Math.max(sx, sz, 0.3), sy);
    return om.call(this, kind, x, y, z, yaw, sx, sy, sz, ...rest);
  };
  try { A = buildAnkerOffline(); } finally { B.buf = ob; B.box = obx; M.put = om; }
  tris = [];
  for (const b of batches) for (const buf of (b as any).bufs.values()) {
    const P = buf.pos, I = buf.idx;
    for (let i = 0; i < I.length; i += 3) for (const k of [I[i], I[i + 1], I[i + 2]]) tris.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  }
  for (let t = 0; t < tris.length / 9; t++) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let v = 0; v < 3; v++) { const x = tris[t * 9 + v * 3], z = tris[t * 9 + v * 3 + 2]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    if (x1 - x0 > 400 || z1 - z0 > 400) continue; // Meer- und Grundplatten
    for (let i = Math.floor(x0 / GRID); i <= Math.floor(x1 / GRID); i++) for (let j = Math.floor(z0 / GRID); j <= Math.floor(z1 / GRID); j++) {
      const k = i + ',' + j; let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(t);
    }
  }
}, 180000);

/** Hat der Blocker eigene Dreiecke oder Bauteile über dem Boden in seinem Kasten (+ 0,25 m)? */
function hasGeometry(b: Blk, x: number, z: number, g: number): boolean {
  const hw = (b.hw ?? b.r) + 0.25, hd = (b.hd ?? b.r) + 0.25, c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  const yTop = Math.min(b.top ?? g + 4, g + 4);
  for (let i = 0; i < mods.length; i += 5) {
    const px = mods[i] - x, pz = mods[i + 2] - z, mr = mods[i + 3];
    if (px * px + pz * pz > (b.r + mr + 1) ** 2) continue;
    if (Math.abs(px * c - pz * s) <= hw + mr && Math.abs(px * s + pz * c) <= hd + mr) return true;
  }
  const R = b.r + 0.5, cand = new Set<number>();
  for (let i = Math.floor((x - R) / GRID); i <= Math.floor((x + R) / GRID); i++) for (let j = Math.floor((z - R) / GRID); j <= Math.floor((z + R) / GRID); j++) for (const t of grid.get(i + ',' + j) ?? []) cand.add(t);
  const L = [0, 0, 0, 0, 0, 0];
  for (const t of cand) {
    let y0 = 1e9, y1 = -1e9;
    for (let v = 0; v < 3; v++) {
      const px = tris[t * 9 + v * 3] - x, py = tris[t * 9 + v * 3 + 1], pz = tris[t * 9 + v * 3 + 2] - z;
      y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      L[v * 2] = px * c - pz * s; L[v * 2 + 1] = px * s + pz * c;
    }
    if (y1 < g + 0.3 || y0 > yTop) continue;
    // Trennachsen-Test Dreieck gegen Kasten (Kastenachsen und Dreieckskanten)
    const out = (ax: number, az: number, lo: number, hi: number) => {
      let a0 = 1e9, a1 = -1e9;
      for (let v = 0; v < 3; v++) { const p = L[v * 2] * ax + L[v * 2 + 1] * az; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
      return a1 < lo || a0 > hi;
    };
    if (out(1, 0, -hw, hw) || out(0, 1, -hd, hd)) continue;
    let hit = true;
    for (let e = 0; e < 3 && hit; e++) {
      const ex = L[((e + 1) % 3) * 2] - L[e * 2], ez = L[((e + 1) % 3) * 2 + 1] - L[e * 2 + 1], nx = -ez, nz = ex;
      const r = Math.abs(nx) * hw + Math.abs(nz) * hd, d = L[e * 2] * nx + L[e * 2 + 1] * nz, o = L[((e + 2) % 3) * 2] * nx + L[((e + 2) % 3) * 2 + 1] * nz;
      if (Math.max(d, o) < -r || Math.min(d, o) > r) hit = false;
    }
    if (hit) return true;
  }
  return false;
}

/** Blocker (Inselkoordinaten), der den Punkt bis mindestens `top` deckt */
function blocked(x: number, z: number, top: number): boolean {
  return (A.sink.blockers as Blk[]).some((b) => {
    const px = x - (b.x - A.sink.ox), pz = z - (b.z - A.sink.oz);
    if (px * px + pz * pz > (b.r + 1) ** 2) return false;
    const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), lx = px * c - pz * s, lz = px * s + pz * c;
    return Math.abs(lx) <= (b.hw ?? b.r) + 0.05 && Math.abs(lz) <= (b.hd ?? b.r) + 0.05 && (b.top ?? 99) >= top;
  });
}

/** Unterbau unter den Bohlen eines Stegs (Widerlager an der Stegwurzel): oben drauf läuft man auf dem Steg */
function underPier(x: number, z: number, top: number): boolean {
  return ANKER_PIERS.some((p) => {
    const L = Math.hypot(p.bx - p.ax, p.bz - p.az), ux = (p.bx - p.ax) / L, uz = (p.bz - p.az) / L;
    const u = (x - p.ax) * ux + (z - p.az) * uz, o = Math.abs(-(x - p.ax) * uz + (z - p.az) * ux);
    return u >= -1 && u <= L && o <= p.hw + 0.3 && top <= p.y;
  });
}

describe('Kollisions-Parität Ankerglück (4.9.8a-Wall-Fix)', () => {
  it('A: kein unsichtbarer Blocker – jeder gehört zu Geometrie, einem Haus-Modell oder einem Ausstattungs-Modell', () => {
    const props = new Set(A.propBlockers);
    const n = { geo: 0, lot: 0, prop: 0 }, invisible: string[] = [];
    for (const b of A.sink.blockers as Blk[]) {
      if (b.r >= 8) continue; // Großflächen (Hallen, Plattformen) prüfen ihre eigenen Tests
      const x = b.x - A.sink.ox, z = b.z - A.sink.oz, g = ankerHeight(x, z);
      if (!Number.isFinite(g)) continue;
      if (props.has(b)) n.prop++;
      else if (A.inLot(x, z)) n.lot++;
      else if (hasGeometry(b, x, z, g)) n.geo++;
      else invisible.push(`${x.toFixed(1)},${(z + 160).toFixed(1)} r ${b.r.toFixed(2)}`);
    }
    expect(invisible).toEqual([]);
    // die Zuordnung greift wirklich (sonst prüfte der Test nichts)
    expect(n.geo).toBeGreaterThan(300);
    expect(n.lot).toBeGreaterThan(300);
    expect(n.prop).toBeGreaterThan(300);
  });

  it('B: jeder sichtbare Kasten über 0,35 m im Körperband hat einen Blocker (oder ist oben begehbar)', () => {
    const open: string[] = [];
    let checked = 0;
    for (const [x, y, z, sx, sy, sz, , pitch, solid] of boxes) {
      if (!solid || pitch || Math.max(sx, sz) < STEP || sy < STEP) continue;
      const g = ankerHeight(x, z);
      if (!Number.isFinite(g)) continue;
      const top = y + sy;
      if (top - g < STEP || y > g + HEAD) continue;
      if (A.inLot(x, z)) continue; // Teil eines Hauses: der Haus-Blocker deckt den Bauplatz
      checked++;
      if (blocked(x, z, top - 0.3)) continue;
      if (g >= top - 0.45) continue; // Lauffläche oben drauf (Stufe, Podest, Deckstein)
      // Brett an einer Hauswand (Kellerluke): dünner als 10 cm und höchstens 0,5 m vor dem Bauplatz – der Haus-Blocker hält den Körper davor
      if (Math.min(sx, sz) <= 0.1 && [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([dx, dz]) => A.inLot(x + dx, z + dz))) continue;
      if (underPier(x, z, top)) continue;
      open.push(`${x.toFixed(1)},${(z + 160).toFixed(1)} y ${y.toFixed(2)}…${top.toFixed(2)} Boden ${g.toFixed(2)} ${sx.toFixed(2)}×${sy.toFixed(2)}×${sz.toFixed(2)}`);
    }
    expect(open).toEqual([]);
    expect(checked).toBeGreaterThan(40);
  });
});
