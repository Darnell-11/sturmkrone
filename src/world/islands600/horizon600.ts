// Inseln 6.0 – Silhouette am Horizont (ab etwa 1 200 m Abstand): dieselben Berge, Klippen, Lagunen und Landmarken wie in der begehbaren Insel, aus dem
// Bauplan gerechnet (rein, ohne Geländenetz). So erkennt man eine Insel schon an der Kimm: Vulkankegel, Mühlen auf der Kuppe, Leuchtturm am Kliff.
import type { IslandDef, IslandStyle } from '../../data/regions';
import { KAISER_SITE_DEFS } from '../../data/kaiserIslands';
import { coastK, WATERLINE, type Pier, type WalkIsland } from '../islandGround';
import { buildHorizonData, type HorizonData } from '../islandHorizon';
import { clamp01 } from '../../core/mathUtil';
import { lagoonDist, massifAt } from './form600';
import { calmDist, planIsland, type MarkKind, type Plan600 } from './plan600';

const TAU = Math.PI * 2, SEG = 44, RINGS = [0.16, 0.32, 0.46, 0.6, 0.72, 0.83, 0.93, 1];
/** Ringe einer Berghaube als Anteil des Halbmessers */
const DOME = [0.16, 0.36, 0.58, 0.8, 1];
const ss = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };

/** Baupläne für Kimm und Seekarte (nur Zahlen, nie verändert; der Inselaufbau rechnet seinen eigenen) */
const plans = new Map<string, Plan600>();
function farPlan(def: IslandDef, style: IslandStyle, walk: WalkIsland, piers: readonly Pier[]): Plan600 {
  let p = plans.get(def.id);
  if (!p) { p = planIsland({ def, style, coast: walk.coast, piers, hills: walk.hills.map((h) => ({ x: h.x - def.x, z: h.z - def.z, r: h.r, h: h.h })) }); plans.set(def.id, p); }
  return p;
}

/** Umriss der Landmarken: Türme aus Ringen [Höhe, Halbmesser] über der Standfläche (m) */
const SHAPE: Partial<Record<MarkKind, readonly (readonly [number, number])[]>> = {
  leuchtturm: [[0, 3.4], [22, 2.3], [23, 3.1], [30, 0.5]], leuchtfeuer: [[0, 2.6], [7, 1.8], [8, 2.4], [10, 0.4]], muehlen: [[0, 3.6], [9, 2.6], [14, 0.4]],
  palast: [[0, 13], [11, 12], [17, 4]], bastion: [[0, 8.2], [8, 7.6], [9.3, 7.8]], eisenfort: [[0, 8.4], [8, 8], [12, 3]], kapelle: [[0, 4.5], [6, 4], [14, 0.3]],
  zollturm: [[0, 4.4], [14, 3.8], [18, 0.4]], turmruine: [[0, 3.8], [9, 3.2], [13, 1]], tempel: [[0, 7], [6, 6.4], [8, 2]], wachhoehe: [[0, 2.2], [8, 1.7], [10, 0.3]], mast: [[0, 0.5], [14, 0.2]],
};

/** Hochburg der Kaiserinseln (Bergfried der Krone und der Hanse, Kuppelfeste, Burgturm mit fünf Dächern): Höhe, Halbmesser; dazu vier Ecktürme in `eck` Metern */
const BURG: Record<string, { sh: readonly (readonly [number, number])[]; eck: number; eckH: number }> = {
  zitadelle: { sh: [[0, 17], [14, 15], [15, 9.5], [30, 9], [44, 6], [58, 0.4]], eck: 27, eckH: 21 },
  domfeste: { sh: [[0, 18], [15.5, 16], [16, 9.6], [32, 9], [42, 5.4], [53, 0.4]], eck: 27, eckH: 18 },
  tenshu: { sh: [[0, 13], [10, 14.4], [12, 10], [22, 11], [25, 7], [34, 7.6], [43, 0.6]], eck: 27, eckH: 15 },
};
/** Lage der Hochburg aus dem Bauplan der Kaiserinsel (Inselkoordinaten) */
export function keepOf(id: string): { x: number; z: number; yaw: number; kind: string } | null {
  for (const c of KAISER_SITE_DEFS[id]?.clusters ?? []) for (const b of c.items) if (b.v && BURG[b.v] && c.at) {
    const yaw = Math.atan2(c.at[0], c.at[1]) + (c.turn ?? 0) * Math.PI / 180;
    return { x: c.at[0] + b.x * Math.cos(yaw) + b.z * Math.sin(yaw), z: c.at[1] - b.x * Math.sin(yaw) + b.z * Math.cos(yaw), yaw, kind: b.v };
  }
  return null;
}

/** Näherung der Geländehöhe (m über dem Meer): Hügel der Insel, Berge, Klippen, Lagune – ohne Wege und Einebnungen */
export function roughHeight(plan: Plan600, walk: WalkIsland, x: number, z: number): number {
  const a = Math.atan2(z, x), d = Math.hypot(x, z), e = walk.r * coastK(walk.coast, a), inl = e - d;
  if (plan.lagoon && inl > 0 && lagoonDist(plan.lagoon, x, z) > 0) return 0;
  let y = walk.beachY;
  for (const h of walk.hills) { const t = Math.hypot(h.x - walk.x - x, h.z - walk.z - z) / h.r; if (t < 1) y = Math.max(y, walk.hillY + h.r * h.h * (1 - t * t) ** 1.6); }
  let wild = 0;
  for (const m of plan.massifs) wild = Math.max(wild, massifAt(m, x, z));
  let up = wild * ss(inl / Math.min(26, e * 0.32));
  for (const c of plan.cliffs) { const da = Math.abs(((a - c.a + Math.PI * 5) % TAU) - Math.PI); if (da < c.w) up += c.h * 0.85 * ss((c.w - da) * e / 14) * ss((inl + 6) / 6) * (1 - ss((inl - 6) / 22)); }
  // Abstand zu Bauten und Wegen ist das Teuerste hier: nur dort fragen, wo überhaupt etwas aufragt
  return up > 0 ? y + up * ss(calmDist(plan, x, z) / 11) : y;
}

/** Silhouette einer Insel als Zahlenfelder (dieselbe Form wie `buildHorizonData`, das Gischtband kommt von dort) */
export function horizon600(def: IslandDef, style: IslandStyle, walk: WalkIsland, piers: readonly Pier[]): HorizonData {
  const base = buildHorizonData(walk, def.kind);
  const plan = farPlan(def, style, walk, piers);
  const pos: number[] = [0, roughHeight(plan, walk, 0, 0), 0], idx: number[] = [];
  const wl = 1 + walk.shelf * WATERLINE;
  let top = pos[1];
  for (const k of RINGS) for (let i = 0; i < SEG; i++) {
    const a = (i / SEG) * TAU, e = walk.r * coastK(walk.coast, a) * k, x = Math.cos(a) * e, z = Math.sin(a) * e, y = roughHeight(plan, walk, x, z);
    top = Math.max(top, y); pos.push(x, y, z);
  }
  const water = pos.length / 3;
  for (let i = 0; i < SEG; i++) { const a = (i / SEG) * TAU, e = walk.r * coastK(walk.coast, a) * wl; pos.push(Math.cos(a) * e, 0.05, Math.sin(a) * e); }
  for (let i = 0; i < SEG; i++) {
    const j = (i + 1) % SEG;
    idx.push(0, 1 + j, 1 + i);
    for (let r = 1; r <= RINGS.length; r++) { const p = 1 + (r - 1) * SEG, q = r === RINGS.length ? water : 1 + r * SEG; idx.push(p + i, p + j, q + i, p + j, q + j, q + i); }
  }
  // Jeder Berg bekommt seine eigene Haube aus Ringen um den Gipfel: im groben Inselraster wären es glatte Dreiecke, die beim Näherkommen umspringen
  const dome = (x: number, z: number, r: number): void => {
    const n = r > 60 ? 12 : 8, b = pos.length / 3, y0 = roughHeight(plan, walk, x, z);
    pos.push(x, y0, z); top = Math.max(top, y0);
    for (const k of DOME) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + k * 2, px = x + Math.cos(a) * r * k, pz = z + Math.sin(a) * r * k, y = roughHeight(plan, walk, px, pz); top = Math.max(top, y); pos.push(px, k === 1 ? Math.min(y, walk.beachY) : y, pz); }
    for (let i = 0; i < n; i++) idx.push(b, b + 1 + (i + 1) % n, b + 1 + i);
    for (let q = 0; q + 1 < DOME.length; q++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = b + 1 + q * n, s = p + n; idx.push(p + i, p + j, s + i, p + j, s + j, s + i); }
  };
  for (const m of plan.massifs) if (m.kind !== 'ring' && calmDist(plan, m.x, m.z) >= 6) dome(m.x, m.z, m.r);
  for (const h of walk.hills) if (h.r * h.h > 6) dome(h.x - walk.x, h.z - walk.z, h.r);
  let beacon = base.beacon;
  /** Turm aus Ringen; liefert die Höhe der Spitze */
  const tower = (x: number, z: number, y0: number, sh: readonly (readonly [number, number])[], n = 7, turn = 0): number => {
    const b = pos.length / 3;
    for (const [h, r] of sh) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + turn; pos.push(x + Math.cos(a) * r, y0 + h, z + Math.sin(a) * r); }
    for (let k = 0; k + 1 < sh.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, p = b + k * n, q = p + n; idx.push(p + i, p + j, q + i, p + j, q + j, q + i); }
    const tip = y0 + sh[sh.length - 1][0];
    top = Math.max(top, tip);
    return tip;
  };
  const keep = def.kaiser ? keepOf(def.id) : null;
  if (keep) {
    const B = BURG[keep.kind], c = Math.cos(keep.yaw), s = Math.sin(keep.yaw), y0 = roughHeight(plan, walk, 0, 0) - 5;
    tower(keep.x, keep.z, y0, B.sh, 6, Math.PI / 6 - keep.yaw);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lx = u * B.eck, lz = v * B.eck; tower(lx * c + lz * s, -lx * s + lz * c, y0, [[0, 4.6], [B.eckH, 4.2], [B.eckH + 7, 0.3]], 5); }
  }
  for (const m of plan.marks) {
    const sh = SHAPE[m.kind];
    if (!sh) continue;
    const y0 = roughHeight(plan, walk, m.x, m.z), tip = tower(m.x, m.z, y0, sh);
    if (m.kind === 'leuchtturm' && beacon?.dayK !== 0.28) beacon = { x: m.x, y: tip - 4, z: m.z, dayK: 0.28, size: 1.3 };
    else if (m.kind === 'leuchtfeuer' && (!beacon || beacon.dayK === 0)) beacon = { x: m.x, y: tip - 1, z: m.z, dayK: 0.12, size: 1.1 };
  }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx), foamPos: base.foamPos, foamIdx: base.foamIdx, top, beacon };
}

/** Berge der Insel als Hügel für die Seekarte (Inselkoordinaten; `h` = Höhe je Halbmesser wie bei `Hill`) */
export function chartHills(def: IslandDef, style: IslandStyle, walk: WalkIsland, piers: readonly Pier[]): { x: number; z: number; r: number; h: number }[] {
  const hills = walk.hills.map((h) => ({ x: h.x - def.x, z: h.z - def.z, r: h.r, h: h.h }));
  if (def.kind === 'town') return hills;
  return [...hills, ...farPlan(def, style, walk, piers).massifs.filter((m) => m.kind !== 'ring').map((m) => ({ x: m.x, z: m.z, r: m.r * 0.9, h: m.h / m.r }))];
}
