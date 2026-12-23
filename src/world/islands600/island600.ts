// Inseln 6.0 – Anschluss an den Inselaufbau (`SeaWorld.islandStages`): Bauplan, Höhenfeld und Geländenetz einer Insel als ein Baustein.
import type { Mesh } from 'three';
import type { IslandDef, IslandStyle } from '../../data/regions';
import { SITES } from '../../data/settlements';
import type { PowerId } from '../../data/factions';
import { kaiserLayout } from '../../data/kaiserIslands';
import { coastK, WATERLINE, type IslandGround, type Pier, type WalkIsland } from '../islandGround';
import { RIFT_LOOK } from '../megaRifts';
import { pointAt, polyLength, riftHalf } from '../riftMath';
import { calmDist, mayHaveLagoon, planIsland, type Plan600 } from './plan600';
import { formSteps, lagoonDist, sample600, SHELF_END, type Form600 } from './form600';
import { terrainSteps } from './terrain600';
import { LAGOONS } from '../seaFaunaRules';

export interface Island600 {
  plan: Plan600;
  form: Form600;
  /** Geländenetze aus dem Endstand (nach allen Einebnungen); schreibt die Laufhöhe in die begehbare Insel */
  meshSteps(style: IslandStyle): Generator<void, Mesh[]>;
  /** Farbe (0 … 1) und Trockenheit des Geländenetzes an einer Stelle; nur zwischen `meshSteps` und dem Ende des Aufbaus */
  soil?: (x: number, z: number, out: number[]) => void;
}

/** Wasser im Inselinneren: Lagune, Meeresarm, Kanal, Graben (dort muss das Meer seinen Uferabstand kennen, sonst liegt geschlossener Schaum darauf) */
const wetRifts = (def: IslandDef) => (def.site ? SITES[def.site]?.rifts ?? [] : []).filter((r) => RIFT_LOOK[r.kind].floor < -0.5);
export const hasInnerWater = (def: IslandDef): boolean => def.kind !== 'town' && (mayHaveLagoon(def.id) || wetRifts(def).length > 0);

/** Abstand zum Ufer in den Spalten einer Insel (m, positiv = Wasser): Abschnitte in groben Zellen, damit nur Nachbarn gerechnet werden */
function riftWater(def: IslandDef): ((x: number, z: number) => number) | null {
  const rifts = wetRifts(def);
  if (!rifts.length) return null;
  const C = 24, cells = new Map<number, number[]>(), key = (i: number, j: number) => (i + 2048) * 4096 + j + 2048, seg: number[][] = [];
  const add = (ax: number, az: number, bx: number, bz: number, hw: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 10)), id = seg.push([ax, az, bx - ax, bz - az, hw]) - 1, R = hw + 2;
    for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n; for (let u = Math.floor((x - R) / C); u <= Math.floor((x + R) / C); u++) for (let v = Math.floor((z - R) / C); v <= Math.floor((z + R) / C); v++) { const q = key(u, v), l = cells.get(q); if (!l) cells.set(q, [id]); else if (l[l.length - 1] !== id) l.push(id); } }
  };
  const p = { x: 0, z: 0, dx: 0, dz: 0 };
  for (const r of rifts) {
    if (!r.form) { for (let i = 1; i < r.pts.length; i++) add(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], r.w / 2); continue; }
    // gewachsene Ufer: kurze Stücke mit der örtlichen Breite, Mittellinie zwischen beiden Ufern
    const total = polyLength(r.pts), n = Math.ceil(total / 5);
    let px = 0, pz = 0;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * total, a = riftHalf(r, s, total, 1), b = riftHalf(r, s, total, -1), m = (a - b) / 2;
      pointAt(r.pts, s, p);
      const x = p.x - p.dz * m, z = p.z + p.dx * m;
      if (i) add(px, pz, x, z, Math.max(0.5, (a + b) / 2));
      px = x; pz = z;
    }
  }
  return (x, z) => {
    const l = cells.get(key(Math.floor(x / C), Math.floor(z / C)));
    let best = -1;
    if (l) for (const i of l) { const [ax, az, dx, dz, hw] = seg[i], t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); best = Math.max(best, hw - Math.hypot(x - ax - dx * t, z - az - dz * t)); }
    return best;
  };
}
/** Stilles Binnenwasser: gleich hinter der Uferlinie so viel Abstand, dass keine Brandung mehr läuft, Tiefe bis zum hellen Türkis */
const still = (d: number) => (d <= 0 ? 0 : Math.min(48, 9 + d * 3));

/** Küstenabstand einer Insel mit Binnenwasser für das Meer (m, 0 an Land; Inselkoordinaten): offene See wie sonst, dazu Becken, Mündung, Meeresarme */
export function lagoonShore(def: IslandDef, style: IslandStyle, walk: WalkIsland, piers: readonly Pier[]): (lx: number, lz: number) => number {
  let L: Plan600['lagoon'] | undefined;
  const wl = 1 + walk.shelf * WATERLINE, arms = riftWater(def), lag = mayHaveLagoon(def.id);
  return (lx, lz) => {
    if (L === undefined) L = lag ? planIsland({ def, style, coast: walk.coast, piers, hills: hillsOf(def, walk) }).lagoon : null;
    const open = Math.hypot(lx, lz) - def.r * coastK(walk.coast, Math.atan2(lz, lx)) * wl;
    if (open > 48) return open;
    return Math.max(0, open, L ? still(lagoonDist(L, lx, lz) - 1) : 0, arms ? still(arms(lx, lz)) : 0);
  };
}
const hillsOf = (def: IslandDef, walk: WalkIsland) => walk.hills.map((h) => ({ x: h.x - def.x, z: h.z - def.z, r: h.r, h: h.h }));

/**
 * Bauplan und Höhenfeld einer Insel; hängt Laufhöhe (`field`), Uferhöhe ohne Bauten (`fieldRaw`) und Einebnung (`addPad`) in die begehbare Insel.
 * `solo` enthält nur diese Insel (Rechnung in Weltkoordinaten).
 */
export function* island600Steps(def: IslandDef, style: IslandStyle, walk: WalkIsland, solo: IslandGround, piers: readonly Pier[]): Generator<void, Island600> {
  const plan = planIsland({ def, style, coast: walk.coast, piers, hills: hillsOf(def, walk) });
  walk.field = undefined; walk.fieldRaw = undefined;
  // Fischschwärme stehen gern in Lagunen (`world/seaFauna.ts`)
  if (plan.lagoon) LAGOONS.set(def.id, { x: def.x + plan.lagoon.x, z: def.z + plan.lagoon.z, r: plan.lagoon.r });
  yield;
  const roads = def.site ? SITES[def.site]?.roads ?? [] : [];
  const form = yield* formSteps(plan, def.r, walk.coast, walk.shelf, (x, z) => solo.islandHeight(walk, def.x + x, def.z + z, false, false), roads);
  // Thron-Zitadelle: der ganze Hof liegt auf einer Ebene (Kampfplatz des Kaisers, Tor, Bergfried)
  if (def.kaiser && def.factionId) form.level(0, 0, 62, 62, (kaiserLayout({ r: def.r, power: def.factionId as PowerId }).innerGates[0] * Math.PI) / 180, 14, false);
  for (const rd of roads) for (let i = 1; i < rd.pts.length; i++) {
    const [ax, az] = rd.pts[i - 1], [bx, bz] = rd.pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.5));
    for (let k = 0; k <= n; k++) form.tread(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, rd.w * 0.62, 1);
    yield;
  }
  walk.field = (x, z) => form.walk(x, z);
  walk.fieldRaw = (x, z) => { const y = form.at(x, z, form.raw!); return y < SHELF_END ? -Infinity : y; };
  walk.addPad = (wx, wz, w, d, yaw, blend = 2.4, round = false, fixedY) => form.level(wx - def.x, wz - def.z, w, d, yaw, blend, round, fixedY);
  const I: Island600 = {
    plan, form,
    *meshSteps(st) {
      const g = form.freeze();
      const t = yield* terrainSteps(form, st), wiese = t.meshes.find((m) => m.name === 'insel:wiese');
      if (wiese) wiese.userData.turf = { g, veg: t.turf, lawn: t.lawn, wild: t.wild, dry: t.dry, style: st };
      walk.field = (x, z) => sample600(g, x, z);
      walk.fieldRaw = undefined;
      walk.addPad = undefined;
      I.soil = (x, z, out) => {
        const n = form.n, u = Math.max(0, Math.min(n - 1.001, (x - form.x0) / form.cell)), v = Math.max(0, Math.min(n - 1.001, (z - form.x0) / form.cell)), i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * n + i;
        const w0 = (1 - fx) * (1 - fz), w1 = fx * (1 - fz), w2 = (1 - fx) * fz, w3 = fx * fz;
        for (let q = 0; q < 3; q++) out[q] = (t.col[k * 3 + q] * w0 + t.col[k * 3 + 3 + q] * w1 + t.col[(k + n) * 3 + q] * w2 + t.col[(k + n) * 3 + 3 + q] * w3) / 255;
        out[3] = (t.dry[k] * w0 + t.dry[k + 1] * w1 + t.dry[k + n] * w2 + t.dry[k + n + 1] * w3) / 255;
      };
      return t.meshes;
    },
  };
  return I;
}

/** Ist eine Stelle frei für Bewuchs und Kleinteile: trocken, nicht zu steil, nicht auf Pfad oder Landmarke? */
export function openGround(I: Island600, def: IslandDef, coast: WalkIsland['coast'], x: number, z: number, r: number, maxSlope = 0.55): boolean {
  const F = I.form, y = F.at(x, z);
  if (y < 1 || Math.hypot(x, z) > def.r * coastK(coast, Math.atan2(z, x)) - 1.5) return false;
  if (F.slope(x, z, Math.max(F.cell, r)) > maxSlope) return false;
  for (const m of I.plan.marks) if (Math.hypot(m.x - x, m.z - z) < m.r * 0.9 + r) return false;
  const k = Math.round((z - F.x0) / F.cell) * F.n + Math.round((x - F.x0) / F.cell);
  return F.dirt[k] < 0.35;
}
export { calmDist };
