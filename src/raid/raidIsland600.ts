// Die Raid-Insel mit dem Baukasten der neuen Inseln (`world/islands600`): EIN Höhenfeld für Netz, Laufhöhe und Bodenkontakt, Klippen, Grate, Bewuchs,
// Festung der jeweiligen Macht mit Bastionen und Seetoren, Ortschaften, Wehrgänge mit echten Treppen, Straßensperren quer zum Weg. Alles steht als
// Lage-Daten im gemeinsamen Instanz-Feld (`propField`): keine neuen Materialien, keine neuen Shader. Der Bauplan kommt allein aus dem Raid-Layout
// (`raidLayout.ts`) und dessen Zufallszahl, nie aus `Math.random`.
import type { Group, Mesh } from 'three';
import type { FactionId } from '../data/factions';
import type { IslandDef, IslandStyle } from '../data/regions';
import type { StructureType } from '../data/settlements';
import type { GlowPlaced } from '../render/glow';
import { hashId } from '../world/waves';
import { fitHills, shelfOf, type IslandGround, type WalkIsland } from '../world/islandGround';
import { noise, type Scatter } from '../world/vegetation';
import { kiesel } from '../world/islands600/flora600';
import { finish600, open600, pier600, wildSteps, type Comp600 } from '../world/islands600/compose600';
import { formSteps, sample600, SHELF_END, type Form600 } from '../world/islands600/form600';
import type { Island600 } from '../world/islands600/island600';
import { boundsOf, hasKit, KIT, type PropKind } from '../world/islands600/kit600';
import type { Placer600, Set600 } from '../world/islands600/place600';
import { cellOf, MARK_R, type MarkKind, type Plan600 } from '../world/islands600/plan600';
import type { Prop600 } from '../world/islands600/props600';
import { barrels, campfire, cargo, house, kitGlows, kitSet, set600 } from '../world/islands600/sets600';
import { roadSteps as paveSteps } from '../world/islands600/road600';
import { terrainSteps } from '../world/islands600/terrain600';
import { claim, grassAt, hits, plantBush, plantRock } from '../world/islands600/wild600';
import { clamp01 } from '../core/mathUtil';
import type { RaidLayout, RaidStructureDef } from './raidTypes';
import { siteFromLayout } from './raidSites';

const TAU = Math.PI * 2;
type P2 = [number, number];
type Tint = [number, number, number];

export const RAID_STYLE: Record<FactionId, IslandStyle> = { england: 'festland', niederlande: 'festland', deutschland: 'nord', frankreich: 'festland', kurogane: 'glut', marine: 'festland' };

/** Gesicht der Festung je Macht: Bergfried, Landmarke am Hügel, Ecktürme statt Bastionen, Stein */
interface Look { keep: [kit: string, s: number]; mark: MarkKind; towers: boolean; stone?: Tint; yard: StructureType[] }
const LOOK: Record<FactionId, Look> = {
  england: { keep: ['palast', 0.94], mark: 'leuchtturm', towers: false, yard: ['kapelle', 'lagerhaus', 'steinhaus', 'steinhaus', 'lagerhaus'] },
  niederlande: { keep: ['kontor', 1.12], mark: 'muehlen', towers: false, stone: [0.98, 0.82, 0.74], yard: ['lagerhaus', 'lagerhaus', 'steinhaus', 'kapelle', 'steinhaus'] },
  deutschland: { keep: ['eisenfort', 1.02], mark: 'zollturm', towers: true, stone: [0.78, 0.8, 0.84], yard: ['lagerhaus', 'steinhaus', 'kapelle', 'lagerhaus', 'steinhaus'] },
  frankreich: { keep: ['palast', 0.94], mark: 'kapelle', towers: false, stone: [1, 0.95, 0.84], yard: ['steinhaus', 'kapelle', 'steinhaus', 'lagerhaus', 'steinhaus'] },
  kurogane: { keep: ['pagode600', 1.35], mark: 'leuchtfeuer', towers: true, stone: [0.5, 0.47, 0.47], yard: ['steinhaus', 'steinhaus', 'lagerhaus', 'steinhaus', 'steinhaus'] },
  marine: { keep: ['eisenfort', 1.02], mark: 'leuchtturm', towers: false, stone: [1, 1, 1], yard: ['lagerhaus', 'steinhaus', 'lagerhaus', 'steinhaus', 'kapelle'] },
};

/** Steinton der Mauern je Macht (Burg und zerstörbare Bauwerke) */
export const raidStone = (f: FactionId): Tint | undefined => LOOK[f].stone;

/** Lichte Weite der Straßensperren (m): drei Mann nebeneinander und die Wegsuche (Zelle 1,6 m) kommen durch */
export const BAR_GAP = 4.4;
/** Wehrgang der Dachschützen: Maßstab eines Mauerstücks mit Treppe; Krone = 5,8 m × Höhe */
export const PERCH = { sx: 0.86, sy: 0.8, crown: 5.8 } as const;
/** Höhe der Burg über dem Meer (m) */
const CASTLE_Y: readonly [number, number] = [9, 15];

export interface RaidIsland {
  props: Prop600[]; flags: Mesh[]; glows: GlowPlaced[];
  fires: { x: number; y: number; z: number }[]; smokes: { x: number; y: number; z: number }[]; vents: { x: number; y: number; z: number }[];
  /** Standhöhe je Dachschützen-Platz (m über dem Meer) */
  perchY: Map<string, number>;
  /** Fußhöhe der zerstörbaren Bauwerke */
  footY: Map<string, number>;
  /** Kollisionskreise der Stege sind schon eingetragen; höchste Stelle des Geländes */
  top: number;
  castleY: number;
}
export interface RaidIslandOpts { layout: RaidLayout; def: IslandDef; walk: WalkIsland; solo: IslandGround; group: Group; keep: Set<Mesh>; veg: Scatter; density: number; lap?: (label: string) => void }

/** Punkt relativ zu einer Stelle, `yaw` = Blick (lokal +z nach vorn) */
export const off = (x: number, z: number, yaw: number, ox: number, oz: number): P2 => [x + ox * Math.cos(yaw) + oz * Math.sin(yaw), z - ox * Math.sin(yaw) + oz * Math.cos(yaw)];

export const raidDef = (L: RaidLayout, x: number, z: number, name = 'Raid-Insel'): IslandDef => ({
  id: `raid600:${L.factionId}:${L.seed}`, name, x, z, r: L.r, hill: 0.1, kind: 'fort', palms: 0, info: '', factionId: L.factionId,
} as unknown as IslandDef);

/** Bau-Daten der Raid-Insel (Küste, Hügel, Uferneigung) an ihrem Platz in der Welt */
export function raidWalk(L: RaidLayout, x: number, z: number): WalkIsland {
  return {
    x, z, r: L.r, beachY: 1.3, hillY: 1.2, coast: L.coast, hills: fitHills(L.r, L.coast, L.hills).map((h) => ({ ...h, x: x + h.x, z: z + h.z })),
    shelf: shelfOf(L.r), blockers: [], reliefAmp: 0.4, reliefSeed: L.seed & 0xffff,
  };
}

/** Bauplan: ruhige Flächen unter Burg, Vierteln, Wegen und Bauwerken; dahinter Grate, Klippen, Brandungsfelsen und eine Landmarke der Macht */
export function raidPlan(L: RaidLayout, walk: WalkIsland): Plan600 {
  const c = Math.cos(L.rot), s = Math.sin(L.rot), K = (x: number, z: number): P2 => [x * c - z * s, x * s + z * c], seed = hashId(`${L.factionId}:${L.seed}`);
  const A = (deg: number) => (deg * Math.PI) / 180 + L.rot, C = L.castle, look = LOOK[L.factionId];
  const [mx, mz] = K(150, -165), at = (x: number, z: number): { x: number; z: number } => { const p = K(x, z); return { x: p[0], z: p[1] }; };
  const calm: Plan600['calm'] = [{ x: C.x, z: C.z, r: C.ringR + 17, b: 26 }];
  for (const d of L.districts) calm.push({ x: d.x, z: d.z, r: d.radius * 0.86, b: 18 });
  for (const q of L.structures) calm.push({ x: q.x, z: q.z, r: (q.kind === 'battery' ? 15 : 12) + (q.kind === 'wall' ? q.w / 2 : 0), b: 12 });
  for (const q of L.slots) calm.push({ x: q.x, z: q.z, r: 16, b: 12 });
  const lines: Plan600['lines'] = [{ pts: L.paths.A, w: 16, b: 14 }, { pts: L.paths.B, w: 18, b: 16 }];
  for (const p of L.piers) lines.push({ pts: [[p.ax, p.az], [p.bx, p.bz]], w: 14, b: 8 });
  const plan: Plan600 = {
    id: `raid600:${L.factionId}:${L.seed}`, arch: 'kaiser', rock: L.factionId === 'kurogane' ? 'basalt' : 'kalk', seed, cell: cellOf(L.r),
    calm, lines,
    massifs: [
      { kind: 'grat', ...at(-196, 34), r: 92, h: 46, seed: seed & 0xfff }, { kind: 'grat', ...at(-130, -188), r: 84, h: 54, seed: (seed >>> 4) & 0xfff },
      { kind: 'kuppe', ...at(28, -228), r: 66, h: 34, seed: (seed >>> 8) & 0xfff },
    ],
    hills: walk.hills.map((h) => ({ x: h.x - walk.x, z: h.z - walk.z, r: h.r, h: h.h })),
    cliffs: [{ a: A(180), w: 0.62, h: 22 }, { a: A(236), w: 0.42, h: 30 }, { a: A(288), w: 0.36, h: 19 }],
    marks: [{ kind: look.mark, x: mx, z: mz, r: MARK_R[look.mark], yaw: Math.atan2(C.x - mx, C.z - mz) }],
    start: { x: L.paths.A[0][0], z: L.paths.A[0][1], a: A(90) }, focus: null, seaRocks: [], lagoon: null, fort: 0, roll: 2.4, green: L.factionId === 'kurogane' ? 0.3 : 0.84,
  };
  // Brandungsfelsen vor den Klippen: Bogen und Nadeln, nie in der Bucht, vor dem Strand oder im Schussfeld der Batterien
  const E = (a: number) => { let k = 1; for (const t of L.coast) k += t.a * Math.sin(a * t.f + t.p); return L.r * k; };
  const kinds: Plan600['seaRocks'][number]['kind'][] = plan.rock === 'basalt' ? ['basalt_a', 'basalt_c', 'basalt_a', 'felsnadel_b'] : ['felsnadel_a', 'brocken_b', 'felsnadel_b', 'brocken_a'];
  [[196, 24, 1.1], [172, 34, 1.3], [221, 22, 1], [248, 30, 1.2], [276, 21, 0.9], [301, 26, 1.1]].forEach(([deg, d, k], i) => {
    const a = A(deg), e = E(a) * (1 + walk.shelf * 0.4) + d;
    plan.seaRocks.push({ kind: kinds[(i + (seed & 3)) % kinds.length], x: Math.cos(a) * e, z: Math.sin(a) * e, yaw: a * 3 + i, s: k, y: -1.6 * k });
  });
  if (plan.rock === 'kalk') { const a = A(209), e = E(a) * (1 + walk.shelf * 0.4) + 18; plan.seaRocks.push({ kind: 'felsbogen', x: Math.cos(a) * e, z: Math.sin(a) * e, yaw: Math.PI / 2 - a, s: 1.15, y: -1.7 }); }
  return plan;
}

const cannon = (x: number, y: number, z: number, yaw: number, s = 1.12): Prop600 => ({ k: 'h:kanone', x, y, z, yaw: yaw + Math.PI / 2, s });
/** Kanonen auf den Ankern eines Bausteins */
function guns(id: string, x: number, y: number, z: number, yaw: number, s: number, dirOf: (ax: number, az: number) => number, every = 1, sy = s): Prop600[] {
  const out: Prop600[] = []; let i = 0;
  for (const [n, a] of Object.entries(KIT[id]?.anchors ?? {})) {
    if (!n.startsWith('kanone') || i++ % every) continue;
    const [ax, ay, az] = a as number[], [px, pz] = off(x, z, yaw, ax * s, az * s);
    out.push(cannon(px, y + ay * sy, pz, yaw + dirOf(ax, az), 1.12 * Math.min(1, s + 0.1)));
  }
  return out;
}
const BASTION_DIR = (ax: number, az: number) => (Math.abs(ax) > 4.5 && az < 0 ? (Math.sign(ax) * Math.PI) / 2 : Math.sign(ax) * (Math.abs(ax) > 2 ? 0.9 : 0.3));

// ---------- Zerstörbare Bauwerke (Seetor, Mauern, Türme, Batterien) ----------

/** Unversehrtes Bauwerk und seine Trümmer als Requisiten; Maße kommen aus dem Layout, damit Treffer, Kollider und Bild übereinstimmen */
export function structureProps(def: RaidStructureDef, y: number, tint: Tint | undefined, seed: number): { intact: Prop600[]; rubble: Prop600[] } {
  const { x, z, yaw, w, d } = def, T = tint ? { tint } : {}, intact: Prop600[] = [], rubble: Prop600[] = [];
  let q = seed >>> 0;
  const rnd = () => { q = (q + 0x6d2b79f5) >>> 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const put = (list: Prop600[], k: PropKind, ox: number, dy: number, oz: number, o: Partial<Prop600> = {}, dyaw = 0) => { const [px, pz] = off(x, z, yaw, ox, oz); list.push({ k, x: px, y: y + dy, z: pz, yaw: yaw + dyaw, s: 1, ...T, ...o }); };
  /** Fundament bis unter die Wasserlinie */
  const base = (bw: number, bd: number, top = 0.35, h = 6.4) => put(intact, 'k:sockel_block', 0, top, 0, { sx: bw / 4, sy: h / 4, sz: bd / 4 });
  const stub = (n: number, along: number, deep: number, big = 1) => {
    for (let i = 0; i < n; i++) put(rubble, i % 3 === 2 ? 'k:brocken_b' : 'k:brocken_a', (rnd() - 0.5) * along, -0.35 + rnd() * 0.5, (rnd() - 0.5) * deep, { s: (0.4 + rnd() * 0.55) * big, pitch: (rnd() - 0.5) * 0.5 }, rnd() * TAU);
  };
  if (def.kind === 'wall') {
    const n = Math.max(1, Math.round(w / 12)), sx = w / n / 12;
    base(w + 0.8, d + 1);
    for (let i = 0; i < n; i++) {
      const ox = -w / 2 + (i + 0.5) * (w / n), [px, pz] = off(x, z, yaw, ox, 0);
      put(intact, 'k:seemauer', ox, 0.35, 0, { sx });
      intact.push(...guns('seemauer', px, y + 0.35, pz, yaw, 1, () => 0, 2));
      // Trümmer: abgesackte, verkantete Mauerstücke, Kronen knapp über dem Wasser
      put(rubble, 'k:seemauer', ox + (rnd() - 0.5) * 1.5, -4.6 - rnd() * 1.5, (rnd() - 0.5) * 1.4, { sx: sx * 0.72, roll: (rnd() - 0.5) * 0.3, pitch: (rnd() - 0.5) * 0.34 }, (rnd() - 0.5) * 0.34);
    }
    stub(5 + n * 3, w, d * 2.1);
  } else if (def.kind === 'seagate') {
    const s = w / 20.8;
    // zwei Pfeiler-Fundamente, dazwischen Wasser: das geöffnete Tor ist eine echte Durchfahrt
    for (const sd of [-1, 1]) put(intact, 'k:sockel_block', sd * w * 0.335, 0.3, 0, { sx: (w * 0.34) / 4, sy: 1.7, sz: (d + 2.4) / 4 });
    put(intact, 'k:seetor', 0, 0.2, 0, { s, sy: s * 0.94 });
    for (let i = -1; i <= 1; i++) put(intact, 'k:palisade', i * 2.6 * s, -1.2, -0.6, { sx: 0.46 * s, sy: 1.5, sz: 1.3, tint: [0.62, 0.55, 0.5] });
    for (const sd of [-1, 1]) {
      put(rubble, 'k:sockel_block', sd * w * 0.36, 0.1 + rnd() * 0.4, (rnd() - 0.5) * 1.2, { sx: (w * 0.24) / 4, sy: 1.6, sz: d / 4, roll: sd * 0.06 });
      put(rubble, 'k:seemauer', sd * w * 0.38, -2.8 - rnd(), 0, { sx: 0.5, roll: sd * 0.2, pitch: (rnd() - 0.5) * 0.3 }, Math.PI / 2 + (rnd() - 0.5) * 0.3);
      for (let i = 0; i < 5; i++) put(rubble, i % 2 ? 'k:brocken_a' : 'k:brocken_b', sd * (w * 0.3 + rnd() * w * 0.2), -0.1 + rnd() * 0.5, (rnd() - 0.5) * d * 1.8, { s: 0.45 + rnd() * 0.5, pitch: (rnd() - 0.5) * 0.6 }, rnd() * TAU);
      put(rubble, 'h:baumstamm', sd * w * 0.27, 0.15, (rnd() - 0.5) * 5, { s: 0.9, pitch: 0.2 }, rnd() * TAU);
    }
  } else if (def.kind === 'tower') {
    base(w + 1.2, d + 1.2, 0.35, 6.8);
    put(intact, 'k:mauerturm', 0, 0.3, 0, { s: 1, sx: w / 7.7, sz: d / 7.7 });
    put(rubble, 'k:mauerturm', 0.6, -8.6, 0.4, { s: 1, sx: w / 8.4, sz: d / 8.4, roll: 0.13, pitch: -0.1 }, 0.5);
    stub(9, w * 1.5, d * 1.5, 1.1);
  } else {
    const s = w / 15.4;
    if (y < 0.6) base(w + 1, d + 1);
    put(intact, 'k:bastion', 0, 0, 0, { s });
    intact.push(...guns('bastion', x, y, z, yaw, s, BASTION_DIR));
    put(rubble, 'k:bastion', 0, -4.1 * s, 0, { s: s * 0.94, roll: 0.09, pitch: 0.07 }, 0.12);
    for (let i = 0; i < 3; i++) put(rubble, 'h:kanone', (rnd() - 0.5) * w, 0.35, d * 0.42 + rnd() * 2.5, { s: 1, roll: 0.5 + rnd() * 0.8, pitch: rnd() * 0.4 }, rnd() * TAU);
    stub(10, w * 1.35, d * 1.35, 0.95);
  }
  return { intact, rubble };
}

// ---------- Festung ----------

interface Ctx { c: Comp600; L: RaidLayout; look: Look; form: Form600 }

/** Freie Stelle, trocken und nicht zu steil? */
/** Tiefster Baugrund (m über dem Meer): am offenen Strand hält 1 m die Brandung fern, das Tiefland der Kaiser-Inseln liegt hinter Mauern und Deichen */
const dry = (c: Comp600) => (c.def.kaiser ? 0.62 : 1);
export const open = (c: Comp600, x: number, z: number, r: number, sl = 0.5) => !hits(c, x, z, r) && c.I.form.at(x, z) >= dry(c) && c.I.form.slope(x, z, Math.max(2, r)) <= sl;
export function put(c: Comp600, S: Set600 | null, x: number, z: number, yaw: number, r: number, blend = 3, dirt = 0.6): boolean {
  if (!S || c.P.clash(S, x, z, yaw) > 0.3 || hits(c, x, z, r) || c.I.form.at(x, z) < dry(c)) return false;
  c.P.set(S, x, z, yaw, blend);
  if (dirt && S.pad) c.I.form.tread(x, z, Math.max(S.pad[0], S.pad[1]) * 0.56, dirt);
  return true;
}
export const thing = (c: Comp600, k: PropKind, x: number, z: number, yaw: number, s = 1, r = 0.8, o: Parameters<Placer600['one']>[5] = {}) => { if (!open(c, x, z, r)) return false; c.P.one(k, x, z, yaw, s, o); return true; };
export const stack = (c: Comp600, refs: Set600['refs'], x: number, z: number, yaw: number, r = 1.4) => { if (!open(c, x, z, r)) return false; c.P.set({ refs: refs.map((q) => (q.free ? q : { ...q, own: 0.3 })) }, x, z, yaw); return true; };
export const lamp = (c: Comp600, x: number, z: number, yaw: number) => { if (!open(c, x, z, 0.5)) return false; c.P.set({ refs: [{ k: 'k:laternenmast', x: 0, z: 0, s: 1 }], foot: 0.3, glows: kitGlows('laternenmast') }, x, z, yaw); return true; };
export const brazier = (c: Comp600, x: number, z: number, s = 1.1) => { if (!thing(c, 'h:feuerstelle', x, z, x * 1.7, s, 0.9)) return false; c.P.glow('fire', x, 0.34, z, 1.25 * s, 9); return true; };
/** Hoher Mast mit dem Tuch der Macht */
export const mast = (c: Comp600, x: number, z: number, yaw: number, s = 0.62, big = 1.1) => {
  const S = kitSet('fahnenmast', s);
  if (!open(c, x, z, 1) || c.P.clash(S, x, z, yaw) > 0.05) return false;
  const y = c.P.set(S, x, z, yaw, 2), a = KIT.fahnenmast.anchors.flagge as number[], [fx, fz] = off(x, z, yaw, a[0] * s, a[2] * s);
  c.P.flags.push({ x: fx, y: y + a[1] * s, z: fz, big });
  return true;
};

function* castleSteps({ c, L, look, form }: Ctx): Generator<void> {
  const { P, rnd } = c, C = L.castle, tint = look.stone, sides = 8, st = TAU / sides, R = C.ringR / Math.cos(st / 2);
  const a0 = Math.atan2(C.gateN.x - C.x, C.gateN.z - C.z), da = Math.atan2(C.gateE.x - C.x, C.gateE.z - C.z) - a0;
  // Seite des Osttors: ein Viertel weiter (links- oder rechtsherum, je nach Drehsinn des Layouts)
  const east = ((Math.round(da / st) % sides) + sides) % sides, gates = [0, east];
  const V = Array.from({ length: sides }, (_, i) => { const a = a0 + (i + 0.5) * st; return { x: C.x + Math.sin(a) * R, z: C.z + Math.cos(a) * R, yaw: a }; });
  const byGate = (i: number) => gates.some((g) => i === g || i === (g + sides - 1) % sides);
  for (let i = 0; i < sides; i++) {
    const v = V[i], bast = look.towers ? byGate(i) : i % 2 === 0 || byGate(i);
    if (bast) {
      const y = P.set(kitSet('bastion', 0.92, { tint }), v.x, v.z, v.yaw, 4);
      for (const g of guns('bastion', v.x, y, v.z, v.yaw, 0.92, BASTION_DIR)) P.fix(g.k, g.x, g.y, g.z, g.yaw, g.s, { free: true });
    } else P.set(kitSet('mauerturm', 1.05, { round: true, tint }), v.x, v.z, v.yaw, 4);
    yield;
  }
  for (let i = 0; i < sides; i++) {
    const p = V[(i + sides - 1) % sides], q = V[i], dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, yaw = a0 + i * st;
    const wall = (from: number, to: number, stair: boolean) => {
      const l = to - from, n = Math.max(1, Math.round(l / 12)), sx = l / n / 12;
      for (let k = 0; k < n; k++) {
        const t = from + (k + 0.5) * (l / n), x = p.x + ux * t, z = p.z + uz * t, id = stair && k === n >> 1 ? 'seemauer_treppe' : 'seemauer';
        const y = P.set({ refs: [{ k: `k:${id}`, x: 0, z: 0, s: 1, sx, tint }], pad: [12 * sx, 4.8, 0, -0.2] }, x, z, yaw, 4);
        if (k % 2 === 0) for (const g of guns('seemauer', x, y, z, yaw, 1, () => 0, 2)) P.fix(g.k, g.x, g.y, g.z, g.yaw, g.s, { free: true });
      }
    };
    if (gates.includes(i)) {
      const m = len / 2, gx = p.x + ux * m, gz = p.z + uz * m, y = P.set(kitSet('seetor', 1, { tint, margin: 1.6 }), gx, gz, yaw, 5);
      for (const k of ['flagge_l', 'flagge_r']) { const a = KIT.seetor.anchors[k] as number[], [fx, fz] = off(gx, gz, yaw, a[0], a[2]); P.flags.push({ x: fx, y: y + a[1], z: fz, big: 1.15 }); }
      form.level(...off(gx, gz, yaw, 0, 8), 8, 14, yaw, 5, false); form.level(...off(gx, gz, yaw, 0, -8), 8, 14, yaw, 5, false);
      for (let t = -16; t <= 16; t += 2) form.tread(...off(gx, gz, yaw, 0, t), 3.6, 1);
      if (m - 10.2 > 6.4) { wall(5, m - 10.2, false); wall(m + 10.2, len - 5, false); }
      for (const sd of [-1, 1]) { lamp(c, ...off(gx, gz, yaw, sd * 5, 8.6), yaw); brazier(c, ...off(gx, gz, yaw, sd * 5.2, -7.6)); mast(c, ...off(gx, gz, yaw, sd * 12.5, 9), yaw, 0.6, 1.05); }
    } else wall(look.towers && !byGate(i) ? 3.4 : 5, len - 5, true);
    yield;
  }
  // Bergfried mit Blick auf den Kampfplatz
  const K = C.keep, ky = Math.atan2(C.arena.x - K.x, C.arena.z - K.z), [kk, ks] = look.keep, kid = hasKit(kk) ? kk : 'palast';
  const y = P.set(kitSet(kid, ks, { tint: kid === 'palast' || kid === 'kontor' ? undefined : tint, round: kid === 'eisenfort', flag: false }), K.x, K.z, ky, 5);
  if (kid === 'eisenfort') { for (const g of guns('eisenfort', K.x, y, K.z, ky, ks, (ax, az) => Math.atan2(ax, az))) P.fix(g.k, g.x, g.y, g.z, g.yaw, g.s, { free: true }); P.flags.push({ x: K.x, y: y + 16.4 * ks, z: K.z, big: 1.6 }); }
  else { const a = (KIT[kid].anchors.flagge ?? KIT[kid].anchors.first ?? [0, KIT[kid].max[1] - 0.6, 0]) as number[], [fx, fz] = off(K.x, K.z, ky, a[0] * ks, a[2] * ks); P.flags.push({ x: fx, y: y + a[1] * ks, z: fz, big: 1.7 }); }
  form.tread(C.arena.x, C.arena.z, C.arena.r + 5, 1);
  const lane = (from: { x: number; z: number }) => { for (let t = 0; t <= 1; t += 0.05) form.tread(from.x + (C.arena.x - from.x) * t, from.z + (C.arena.z - from.z) * t, 3.6, 1); };
  lane(C.gateN); lane(C.gateE); lane(K);
  yield;
  // Hof: Kampfplatz mit Feuerschalen, zwei hohe Banner vor dem Bergfried, Gebäude an der Mauer, Zelte, Munition, Kanonenreihe
  for (let i = 0; i < 8; i++) { const a = a0 + (i + 0.5) * (TAU / 8); brazier(c, C.arena.x + Math.sin(a) * (C.arena.r + 2.4), C.arena.z + Math.cos(a) * (C.arena.r + 2.4), 1.2); }
  for (const sd of [-1, 1]) mast(c, ...off(K.x, K.z, ky, sd * 15.5, 9), ky, 0.74, 1.5);
  // Mörserstellungen genau dort, wo `raidSites` die Mörser schießen lässt: steil gerichtetes Rohr im Kranz aus Schanzwerk, Pulver und Kugeln daneben
  for (const m of siteFromLayout('', L).mortars) {
    if (!open(c, m.x, m.z, 2.4)) continue;
    P.one('h:kanone', m.x, m.z, m.yaw + Math.PI / 2, 1.35, { roll: -0.72, dy: 0.42 });
    for (const k of [-1, 0, 1]) P.one('k:trockenmauer', ...off(m.x, m.z, m.yaw + k * 1.05, 0, 3.1), m.yaw + k * 1.05, 1, { sx: 0.72, sy: 0.42 });
    claim(c, m.x, m.z, 3.6);
    stack(c, barrels(rnd), ...off(m.x, m.z, m.yaw, 4.9, -1.6), m.yaw, 1); stack(c, cargo(rnd), ...off(m.x, m.z, m.yaw, -4.9, -1.6), m.yaw, 1);
  }
  put(c, set600('brunnen', rnd, undefined, c.style, c.look), ...off(C.x, C.z, a0, -27, 14), a0, 2.6);
  const inner = C.ringR - 6;
  let hi = 0;
  for (let i = 0; i < 16 && hi < look.yard.length; i++) {
    const a = a0 + (i + 0.5) * (TAU / 16), t = look.yard[hi], S = t === 'steinhaus' ? house(rnd, c.climate, true, c.look) : set600(t, rnd, undefined, c.style, c.look), dep = t === 'kapelle' ? 8.6 : 7.4;
    const x = C.x + Math.sin(a) * (inner - dep), z = C.z + Math.cos(a) * (inner - dep);
    if (Math.hypot(x - K.x, z - K.z) < 25 || [C.gateN, C.gateE].some((g) => Math.hypot(g.x - x, g.z - z) < 22)) continue;
    if (put(c, S, x, z, Math.atan2(C.x - x, C.z - z), t === 'kapelle' ? 6 : 6.6)) { hi++; i++; }
    yield;
  }
  for (let i = 0; i < 14; i++) { const a = a0 + rnd() * TAU, d = inner - 3.4, x = C.x + Math.sin(a) * d, z = C.z + Math.cos(a) * d; if (i % 5 === 4) put(c, kitSet('zelt', 1), x, z, a + Math.PI, 3.2, 2, 0.4); else stack(c, i % 2 ? barrels(rnd) : cargo(rnd), x, z, a, 1.7); }
  // Betrieb im Hof: Wachweg innen an der Mauer entlang, dazwischen Stapelplätze der Garnison (Waffenständer, Säcke, Karren, Fässer) auf festgetretener Erde
  for (let a = 0; a < TAU; a += 0.045) form.tread(C.x + Math.sin(a) * (inner - 1.6), C.z + Math.cos(a) * (inner - 1.6), 2.4, 0.95);
  for (let i = 0, ok = 0; i < 26 && ok < 7; i++) {
    const a = a0 + (i * 0.381966 + 0.11) * TAU, d = C.arena.r + 8 + rnd() * Math.max(2, inner - C.arena.r - 18), x = C.x + Math.sin(a) * d, z = C.z + Math.cos(a) * d, yaw = Math.atan2(C.arena.x - x, C.arena.z - z), at = (ox: number, oz: number) => off(x, z, yaw, ox, oz);
    if (!open(c, x, z, 4.2) || Math.hypot(x - C.arena.x, z - C.arena.z) < C.arena.r + 6 || Math.hypot(x - K.x, z - K.z) < 20) continue;
    form.tread(x, z, 5.4, 1); for (let t = 0; t <= 1; t += 0.1) form.tread(x + (C.arena.x - x) * t, z + (C.arena.z - z) * t, 1.8, 0.9);
    thing(c, 'h:waffenstaender', ...at(0, 1.8), yaw, 1, 1); if (ok % 2) thing(c, 'h:karren', ...at(-3.4, -0.6), yaw + 0.5, 1, 1.6); else put(c, kitSet('zelt', 0.94), ...at(-3.2, -1.8), yaw + 0.35, 2.7, 2, 0.6);
    stack(c, cargo(rnd), ...at(2.7, -0.4), yaw, 1.2); stack(c, barrels(rnd), ...at(1.2, -2.9), yaw, 1.1); thing(c, 'h:getreidesaecke', ...at(3.2, 2.2), yaw + 0.8, 1, 0.7);
    ok++; yield;
  }
  for (const g of [C.gateN, C.gateE]) { const gy = Math.atan2(g.x - C.x, g.z - C.z); for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) thing(c, 'h:kanone', ...off(g.x, g.z, gy, sd * (6.6 + i * 3), -11 - i * 1.2), gy + Math.PI / 2, 1.05, 1.2); }
}

// ---------- Viertel ----------

function buildingSet({ c }: Ctx, t: string): [Set600 | null, number] {
  const { rnd, style, look, climate } = c, T = (id: StructureType): Set600 | null => set600(id, rnd, undefined, style, look);
  switch (t) {
    case 'mod:kontor_giebel': return [kitSet('kontor', 0.86), 8.4];
    case 'mod:kran_rad': return [kitSet('hafenkran', 1), 4];
    case 'mod:bastion_stern': case 'mod:bastion_granit': return [kitSet('zollturm', 1), 5.6];
    case 'mod:pavillon_barock': return [kitSet('denkmal600', 1.5), 4];
    case 'mod:haus_kuro': return [rnd() < 0.4 ? kitSet('pagode600', 0.82) : house(rnd, climate, true, look), 6.6];
    case 'mod:zellenblock_marine': return [kitSet('eisenfort', 0.72, { round: true, margin: 1.6 }), 7.6];
    case 'wachturm': return [kitSet('wachturm_holz', 1), 3.6];
    case 'steinhaus': return [house(rnd, climate, true, look), 6.2];
    case 'holzhuette': return [T('holzhuette') ?? house(rnd, climate, false, look), 5.4];
    case 'lagerhaus': return [T('lagerhaus'), 7.4];
    case 'marktstand': return [T('marktstand'), 2.6];
    case 'kapelle': return [T('kapelle'), 6.6];
    case 'kran': return [T('kran'), 4];
    default: return [T(t as StructureType), 6];
  }
}

/** Straßensperren mit ihrer Linie: Index zählt vom Strand zur Burg; an jeder dritten steht ein Palisadentor statt der offenen Gasse */
const linesOf = (L: RaidLayout) => L.districts.flatMap((d) => d.barricades.map((b) => ({ b, d, n: +b.barricadeId.slice(7) }))).sort((p, q) => p.n - q.n);
const isGate = (n: number) => n % 3 === 1;
/** So weit reicht eine Linie über Wehrgang und Turm hinaus */
const LINE_TAIL = 15;

/** Graben mit flachem Wall dahinter, quer zum Weg: die Fahrbahn bleibt ein Damm, außen laufen beide im Gelände aus. Höchstens 0,8 m tief, überall begehbar */
function* trenchSteps({ L, form: F }: Ctx): Generator<void> {
  for (const { b } of linesOf(L)) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), w = b.wings ?? [8, 8], R = Math.max(w[0], w[1]) + LINE_TAIL + 6;
    const lo = (v: number) => Math.max(1, Math.floor((v - R - F.x0) / F.cell)), hi = (v: number) => Math.min(F.n - 2, Math.ceil((v + R - F.x0) / F.cell));
    for (let j = lo(b.z); j <= hi(b.z); j++) for (let i = lo(b.x); i <= hi(b.x); i++) {
      const px = F.x0 + i * F.cell, pz = F.x0 + j * F.cell, dx = px - b.x, dz = pz - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      const bow = Math.max(0, Math.abs(lx) - 12) ** 2 * 0.02, v = lz - bow, end = w[lx < 0 ? 0 : 1] + LINE_TAIL, k = j * F.n + i;
      if (v < -11 || v > 4 || F.h[k] < 1.7) continue;
      const along = clamp01((Math.abs(lx) - 3.8) / 2.4) * clamp01((end + 3 - Math.abs(lx)) / 5) * (1 - F.lock[k]);
      if (along <= 0) continue;
      const g = Math.exp(-(((v + 7) / 1.9) ** 2)), r = Math.exp(-(((v + 2.6) / 2.1) ** 2));
      F.h[k] += along * (r * 0.55 - g * 0.85); F.dirt[k] = Math.max(F.dirt[k], along * Math.min(1, g * 0.95 + r * 0.8));
    }
    yield;
  }
}

function* districtSteps(x: Ctx, perches: { id: string; x: number; z: number; yaw: number }[]): Generator<void> {
  const { c, L, form, look } = x, { P } = c;
  // Mannschaften und Hauptmänner brauchen freien Boden
  for (const d of L.districts) { for (const s of d.squads) claim(c, s.x, s.z, 5.2); for (const w of d.waves) claim(c, w.x, w.z, 4.2); }
  for (const k of L.captains) claim(c, k.x, k.z, 5);
  // zuerst die Wehrgänge der Schützen: Mauerstück mit echter Treppe, die Spielfigur und jeder Nahkämpfer kommt hinauf; die Brustwehr blickt zum Strand
  for (const d of L.districts) for (const p of d.perches) {
    const { yaw } = p;
    P.set({ refs: [{ k: 'k:seemauer_treppe', x: 0, z: 0, s: 1, sx: PERCH.sx, sy: PERCH.sy, tint: look.stone }], pad: [12 * PERCH.sx, 7.4, 0, -1.2] }, p.x, p.z, yaw, 3);
    form.tread(...off(p.x, p.z, yaw, 0, -4), 5, 0.7);
    perches.push({ id: p.perchId, x: p.x, z: p.z, yaw });
    mast(c, ...off(p.x, p.z, yaw, 6.4, -3.8), yaw, 0.5, 0.9);
    // Munition, Säcke und ein Feuer im Schutz der Mauer
    for (const sd of [-1, 1]) { stack(c, sd > 0 ? cargo(c.rnd) : barrels(c.rnd), ...off(p.x, p.z, yaw, sd * 4.2, -5.6), yaw, 1.3); thing(c, 'h:getreidesaecke', ...off(p.x, p.z, yaw, sd * 2, -8.2), yaw + sd, 1, 0.8); }
    thing(c, 'h:waffenstaender', ...off(p.x, p.z, yaw, -3.2, -3.9), yaw + Math.PI, 1, 0.8);
    yield;
  }
  for (const d of L.districts) for (const b of d.buildings) {
    const [S, r] = buildingSet(x, b.t), at = (ox: number, oz: number) => off(b.x, b.z, b.yaw, ox, oz);
    if (!S || c.P.clash(S, b.x, b.z, b.yaw) || !put(c, S, b.x, b.z, b.yaw, r, 3, 0.8)) continue;
    // Vorplatz: ausgetretene Erde von der Tür bis zur Straße, an den Hausecken Vorräte, Zaun oder Karren in Verlängerung der Hausfront
    for (let q = 1; q < 6; q++) form.tread(...at(0, q * 1.4 + r * 0.4), 2.2, 0.9);
    if (b.t === 'wachturm' || b.t === 'marktstand') { stack(c, b.t === 'wachturm' ? barrels(c.rnd) : cargo(c.rnd, 0, 0, 0.6), ...at(b.t === 'wachturm' ? 3.6 : 3, -1), b.yaw, 1.2); yield; continue; }
    for (const sd of [-1, 1]) {
      const v = c.rnd(), front = r * 0.62;
      if (v < 0.42) for (let q = 0; q < 2; q++) thing(c, look.stone && L.factionId !== 'marine' ? 'k:trockenmauer' : 'k:holzzaun', ...at(sd * (r + 1.7 + q * 4.2), front), b.yaw, 1, 1.5);
      else if (v < 0.62) thing(c, d.districtId === 'strand' ? 'h:ruderboot' : 'h:karren', ...at(sd * (r + 1.9), front - 1), b.yaw + sd * 0.25 + (d.districtId === 'strand' ? 0 : Math.PI / 2), 1, 1.7);
      else if (v < 0.76 && d.districtId !== 'aufstieg') put(c, kitSet('netzgestell', 1), ...at(sd * (r + 2.4), front - 1.4), b.yaw, 2.2, 1.5, 0);
      stack(c, c.rnd() < 0.5 ? cargo(c.rnd) : barrels(c.rnd), ...at(sd * (r - 0.6), front + 1.7), b.yaw, 1.25);
    }
    yield;
  }
}

function* lineSteps({ c, L, form }: Ctx): Generator<void> {
  const { P, rnd } = c;
  // Straßensperren quer zum Weg: Palisaden beiderseits der Gasse bis an Wehrgang und Turm, dahinter weiter über die Flanken; davor schräge Sturmpfähle am Graben
  const inLine = L.districts.flatMap((d) => [...d.perches.map((p) => ({ x: p.x, z: p.z, r: 6.2 })), ...d.buildings.map((q) => ({ x: q.x, z: q.z, r: q.t === 'wachturm' ? 3.4 : 7 })), ...d.squads.map((s) => ({ x: s.x, z: s.z, r: 5.6 })), ...d.waves.map((s) => ({ x: s.x, z: s.z, r: 3.4 }))]).concat(L.captains.map((s) => ({ x: s.x, z: s.z, r: 4 })), L.gateSquads.map((s) => ({ x: s.x, z: s.z, r: 5.6 })), L.structures.map((s) => ({ x: s.x, z: s.z, r: Math.max(s.w, s.d) * 0.6 + 2 })));
  for (const { b, n } of linesOf(L)) {
    const w = b.wings ?? [8, 8], at = (ox: number, oz: number) => off(b.x, b.z, b.yaw, ox, oz);
    const gate = isGate(n) && P.clash(kitSet('palisadentor', 1.4), b.x, b.z, b.yaw + Math.PI) < 0.05;
    if (gate) P.set({ ...kitSet('palisadentor', 1.4), pad: undefined }, b.x, b.z, b.yaw + Math.PI, 0);
    for (const sd of [-1, 1]) {
      const end = w[sd < 0 ? 0 : 1];
      // das Tor bringt seine Flügel mit (lichte Weite wie die Gasse)
      if (!gate) P.one('k:palisade', ...at(sd * (BAR_GAP / 2 + 1.9), 0), b.yaw + sd * 0.1, 1, { sx: 0.6, sy: 0.72, sz: 1.2 });
      stack(c, sd > 0 ? cargo(rnd) : barrels(rnd), ...at(sd * (BAR_GAP / 2 + 2.6), 2.6), b.yaw, 1.1);
      thing(c, 'h:getreidesaecke', ...at(sd * (BAR_GAP / 2 + 1.6), -1.9), b.yaw, 1, 0.6);
      // Flanke: Palisadenzug auf dem Wall, leicht nach hinten gebogen, am Ende ein Geschütz oder ein Feuerkorb
      let last = 0;
      for (let ox = BAR_GAP / 2 + (gate ? 5.7 : 5.4); ox < end + 15; ox += 3.55) {
        // lückenlos vom Tor bis über die Flanke: nur Wehrgang und Turm unterbrechen den Zug (sie stehen selbst in der Linie)
        const oz = Math.max(0, ox - 12) ** 2 * 0.02, [px, pz] = at(sd * ox, oz - 0.6);
        if (inLine.some((s) => Math.hypot(s.x - px, s.z - pz) < s.r) || [L.paths.A, L.paths.B].some((w) => { const e = nearestOn(w, px, pz); return Math.hypot(e[0] - px, e[1] - pz) < 5.2; }) || form.at(px, pz) < 1 || form.slope(px, pz, 2) > 0.7) continue;
        P.one('k:palisade', px, pz, b.yaw - sd * Math.atan(Math.max(0, ox - 12) * 0.04), 1, { sx: 0.6, sy: 0.7 + rnd() * 0.12, sz: 1.15 }); last = ox;
      }
      for (let ox = 5.2; ox < Math.max(end, last) + 1; ox += 2.06) { const [px, pz] = at(sd * ox, Math.max(0, ox - 12) ** 2 * 0.02 - 4.5); if (open(c, px, pz, 0.9, 0.9)) P.one('k:palisade', px, pz, b.yaw + Math.PI + (rnd() - 0.5) * 0.1, 1, { sx: 0.35, sy: 0.46 + rnd() * 0.1, sz: 0.9, pitch: 0.7 + rnd() * 0.2, foot: 0.5, dy: 0.1 }); }
      if (n % 2 === 0) { const [gx, gz] = at(sd * (Math.max(end, last) + 3.4), 1.4); if (open(c, gx, gz, 2, 0.5)) { form.tread(gx, gz, 3.4, 1); P.one('h:kanone', gx, gz, b.yaw - Math.PI / 2, 1.1); claim(c, gx, gz, 1.6); stack(c, barrels(rnd), ...at(sd * (Math.max(end, last) + 3.4), 4.6), b.yaw, 1.1); } }
    }
    brazier(c, ...at(BAR_GAP / 2 + 4.6, 3.6)); brazier(c, ...at(-(BAR_GAP / 2 + 1.2), 4.6), 0.95);
    mast(c, ...at(-(BAR_GAP / 2 + 5.4), 3), b.yaw + Math.PI, 0.46, 0.85);
    yield;
  }
  // Laternen am Wegrand, abwechselnd links und rechts
  for (const [pts, w] of [[L.paths.A, 4.2], [L.paths.B, 4.6]] as const) {
    let run = 9, side = 1;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, yaw = Math.atan2(ux, uz);
      for (let t = 0; t < l; t += 1) if (++run >= 21) { const o = side * (w / 2 + 1.7); if (lamp(c, ax + ux * t + uz * o, az + uz * t - ux * o, yaw - (side * Math.PI) / 2)) { run = 0; side = -side; } }
    }
    yield;
  }
}

/** Feldlager eines Verbands: festgetretener Platz, Feuer in der Mitte, Zelte im Halbrund mit dem Eingang zum Feuer, Waffenständer, Vorräte, Fahne */
function camp({ c, form }: Ctx, x: number, z: number, yaw: number, tents: number): void {
  const at = (ox: number, oz: number) => off(x, z, yaw, ox, oz);
  form.tread(x, z, 7.4, 1);
  if (open(c, ...at(0, 7.3), 1.4)) c.P.set(campfire(c.rnd), ...at(0, 7.3), yaw);
  for (let i = 0; i < tents; i++) { const a = (i - (tents - 1) / 2) * 0.66, [px, pz] = at(Math.sin(a) * 9.2, 7.3 + Math.cos(a) * 6.2 - (tents > 2 ? 0 : 1)); if (put(c, kitSet('zelt', 0.98 + c.rnd() * 0.1), px, pz, yaw + a + Math.PI + (c.rnd() - 0.5) * 0.14, 2.9, 2, 0.6)) form.tread(...at(Math.sin(a) * 4.6, 7.3 + Math.cos(a) * 3), 2.4, 0.9); }
  thing(c, 'h:waffenstaender', ...at(6.6, 0.6), yaw - Math.PI / 2, 1, 0.9); thing(c, 'h:waffenstaender', ...at(-6.6, 1.4), yaw + Math.PI / 2, 1, 0.9);
  stack(c, cargo(c.rnd), ...at(7.2, 4.6), yaw, 1.3); stack(c, barrels(c.rnd), ...at(-7.4, 5), yaw, 1.2); thing(c, 'h:getreidesaecke', ...at(-5.2, 8), yaw, 1.05, 0.7);
  mast(c, ...at(-8.4, 1.6), yaw + Math.PI, 0.42, 0.8);
}

/** Lager hinter jeder Linie, Boote am Strand, Brunnen am Markt, Trampelpfade zwischen allem */
function* dressSteps(x: Ctx): Generator<void> {
  const { c, L, form } = x, { rnd } = c;
  const by = (k: string) => L.districts.find((d) => d.districtId === k)!;
  for (const d of L.districts) for (const [i, s] of d.squads.entries()) {
    // Lager liegt landeinwärts hinter dem Verband
    camp(x, s.x, s.z, s.yaw + Math.PI, i === 0 ? 4 : 3);
    const q = nearestOn(L.paths.B, s.x, s.z), n = Math.ceil(Math.hypot(q[0] - s.x, q[1] - s.z) / 1.6);
    for (let k = 0; k <= n; k++) form.tread(s.x + ((q[0] - s.x) * k) / n, s.z + ((q[1] - s.z) * k) / n, 1.8, 0.9);
    yield;
  }
  const S = by('strand'), M = by('markt'), E = (a: number) => c.E(a);
  // Strand: gelandete und aufgebockte Boote entlang der Wasserlinie, Netze, Treibgut
  { const a0 = Math.atan2(S.z, S.x); for (let i = -7; i <= 7; i++) { const a = a0 + i * 0.075 + (rnd() - 0.5) * 0.03, d = E(a) - 7 - rnd() * 5, px = Math.cos(a) * d, pz = Math.sin(a) * d, yaw = Math.PI / 2 - a + (rnd() - 0.5) * 0.5; if (i % 3 === 0) put(c, kitSet('netzgestell', 1), px, pz, yaw, 2.4, 1.5, 0); else if (i % 3 === 1) stack(c, cargo(rnd), px, pz, yaw, 1.4); else thing(c, 'h:ruderboot', px, pz, yaw, 1.05, 2.1); } yield; }
  // Markt: Brunnen neben der Straße, drumherum gepflegter Platz
  for (let i = 0, ok = false; i < 24 && !ok; i++) { const q = nearestOn(L.paths.B, M.x, M.z), a = rnd() * TAU, k = 8 + rnd() * 9; ok = put(c, set600('brunnen', rnd, undefined, c.style, c.look), q[0] + Math.sin(a) * k, q[1] + Math.cos(a) * k, a, 2.8, 2, 1); }
  for (const d of L.districts) c.clear.push({ x: d.x, z: d.z, r: d.radius * 0.42 });
  c.clear.push({ x: L.castle.x, z: L.castle.z, r: L.castle.ringR + 8 });
}

/** Ein Durchgang 3 × 3-Glättung über die Trittflächen (gewichtet 1-2-1), Kern bleibt voll festgetreten */
export function softDirt(F: Pick<Form600, 'n' | 'dirt'>): void {
  const { n, dirt } = F, row = new Float32Array(n), up = new Float32Array(n);
  for (let j = 1; j < n - 1; j++) {
    const o = j * n;
    for (let i = 0; i < n; i++) row[i] = dirt[o + i];
    for (let i = 1; i < n - 1; i++) {
      const s = row[i] * 4 + (row[i - 1] + row[i + 1] + (j > 1 ? up[i] : dirt[o - n + i]) + dirt[o + n + i]) * 2 + (j > 1 ? up[i - 1] + up[i + 1] : 0) + dirt[o + n + i - 1] + dirt[o + n + i + 1];
      dirt[o + i] = s / (j > 1 ? 16 : 14);
    }
    up.set(row);
  }
}

/** Nächster Punkt auf einem Linienzug */
function nearestOn(pts: readonly (readonly [number, number])[], x: number, z: number): P2 {
  let best = Infinity, bx = x, bz = z;
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)), d = Math.hypot(ax + dx * t - x, az + dz * t - z); if (d < best) { best = d; bx = ax + dx * t; bz = az + dz * t; } }
  return [bx, bz];
}

/**
 * Bodenbewuchs entlang eines Wegs, wo gekämpft wird und die Kamera flach steht: Gras in Schöpfen bis an den Wegrand, Buschgruppen, Geröll am Bankett.
 * Die allgemeine Wiese verteilt ihre Büschel über die ganze Insel und bleibt auf großen Inseln dünn. `per` = Fläche je Büschel (m²)
 */
export function* verge600(c: Comp600, pts: readonly (readonly [number, number])[], half: number, reach: number, per = 4.2): Generator<void> {
  const { rnd, rg, veg, hAt } = c, F = c.I.form, sd = c.I.plan.seed & 0xfff, green = c.I.plan.green;
  let len = 0; const run = [0]; for (let i = 1; i < pts.length; i++) run.push((len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
  const at = (s: number, o: number): P2 => { let i = 1; while (i < pts.length - 1 && run[i] < s) i++; const l = run[i] - run[i - 1] || 1, t = (s - run[i - 1]) / l, ux = (pts[i][0] - pts[i - 1][0]) / l, uz = (pts[i][1] - pts[i - 1][1]) / l; return [pts[i - 1][0] + ux * l * t + uz * o, pts[i - 1][1] + uz * l * t - ux * o]; };
  const greenAt = (x: number, z: number) => { const k = Math.round((z - F.x0) / F.cell) * F.n + Math.round((x - F.x0) / F.cell); return F.green(k, x, z, F.slope(x, z)); };
  // Buschgruppen und Geröll (feste Folge: sie sind Teil des Bauplans)
  const nB = Math.round((len * reach) / 170);
  for (let i = 0; i < nB; i++) {
    if ((i & 7) === 7) yield;
    const [x, z] = at(rnd() * len, (rnd() < 0.5 ? -1 : 1) * (half + 2.2 + rnd() * reach)), rocky = rnd() < 0.42 || greenAt(x, z) < 12;
    if (F.at(x, z) < 1.2 || hits(c, x, z, 1.1)) continue;
    const n = rocky ? 2 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 4);
    for (let q = 0; q < n; q++) { const a = rnd() * TAU, d = q ? 0.7 + rnd() * (rocky ? 1.3 : 2.4) : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (hits(c, px, pz, 0.45)) continue; if (rocky) plantRock(c, px, pz, q ? 0.1 + rnd() * 0.16 : 0.24 + rnd() * 0.26); else plantBush(c, px, pz, 0.55 + rnd() * 0.45); }
  }
  // Grasschöpfe: dicht am Wegrand, nach außen lockerer, in Flecken nach Rauschen; Kiesel auf der getretenen Erde
  const nG = Math.round(((len * 2 * reach) / per) * Math.max(0.35, Math.min(1.2, c.density)) * (0.3 + green * 0.8));
  for (let i = 0; i < nG; i++) {
    if ((i & 63) === 63) yield;
    const [x, z] = at(rg() * len, (rg() < 0.5 ? -1 : 1) * (half + 0.3 + reach * rg() ** 1.35)), gr = greenAt(x, z), patch = noise(x / 5.5 + 3, z / 5.5, sd);
    if (F.at(x, z) < 1.1 || hits(c, x, z, 0.1)) continue;
    if (gr < 4) { if (rg() < 0.24) veg.add(kiesel(c.I.plan.rock, Math.floor(rg() * 3)), x, hAt(x, z), z, rg() * TAU, 0.7 + rg() * 0.6); continue; }
    if (patch < 0.34 && rg() < 0.7) continue;
    grassAt(c, x, z, (gr < 30 ? 0.75 : 0.95) + patch * 0.35);
  }
}

// ---------- Ablauf ----------

export function* raidIslandSteps(o: RaidIslandOpts): Generator<void, RaidIsland> {
  const { layout: L, def, walk, solo, group, keep } = o, X = def.x, Z = def.z, style = RAID_STYLE[L.factionId], look = LOOK[L.factionId], lap = o.lap ?? (() => {});
  const plan = raidPlan(L, walk), roads = [{ w: 4.2, pts: L.paths.A }, { w: 4.6, pts: L.paths.B }];
  walk.field = undefined; walk.fieldRaw = undefined; walk.lift = undefined;
  const form = yield* formSteps(plan, L.r, walk.coast, walk.shelf, (x, z) => solo.islandHeight(walk, X + x, Z + z, false, false), roads);
  // Burgplateau auf begrenzter Höhe, danach beide Wege mit sanfter Steigung hinauf und Standflächen der Küstenbauwerke
  const C = L.castle, nat = form.at(C.x, C.z), y0 = Math.max(CASTLE_Y[0], Math.min(CASTLE_Y[1], nat));
  form.level(C.x, C.z, 2 * (C.ringR + 11), 2 * (C.ringR + 11), 0, 30, true, undefined, 1, y0);
  const footY = new Map<string, number>();
  for (const s of L.structures) {
    const y = form.at(s.x, s.z);
    if (s.kind === 'battery') footY.set(s.structureId, form.level(s.x, s.z, s.w + 5, s.d + 6, s.yaw, 6, false, undefined, 1, Math.max(1.5, Math.min(4.5, y))));
    else { footY.set(s.structureId, 0.2); if (s.kind === 'tower' && y > 0.8) form.level(s.x, s.z, s.w + 3, s.d + 3, s.yaw, 5, false, undefined, 1, Math.min(2.2, y)); }
  }
  // Wege vom Ufer hinauf: der Anfang steht fest, von dort höchstens diese Steigung (überall begehbar)
  for (const rd of roads) { form.carve(rd.pts, rd.w + 1.6, 0.2); yield; }
  for (const rd of roads) for (let i = 1; i < rd.pts.length; i++) {
    const [ax, az] = rd.pts[i - 1], [bx, bz] = rd.pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.5));
    for (let k = 0; k <= n; k++) form.tread(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, rd.w * 0.66, 1);
  }
  walk.field = (x, z) => form.walk(x, z);
  walk.fieldRaw = (x, z) => { const y = form.at(x, z, form.raw!); return y < SHELF_END ? -Infinity : y; };
  walk.addPad = (wx, wz, w, d, yaw, blend = 2.4, round = false, fixedY) => form.level(wx - X, wz - Z, w, d, yaw, blend, round, fixedY);
  walk.pads = []; walk.decks = [];
  const I: Island600 = {
    plan, form,
    *meshSteps(st) {
      // Trittflächen weich auslaufen lassen: der Wiesenrand folgt sonst den Rasterlinien (gerade Kanten und Treppenstufen quer durch die Wiese)
      for (let q = 0; q < 2; q++) { softDirt(form); yield; }
      const g = form.freeze(), t = yield* terrainSteps(form, st), wiese = t.meshes.find((m) => m.name === 'insel:wiese');
      if (wiese) wiese.userData.turf = { g, veg: t.turf, lawn: t.lawn, wild: t.wild, dry: t.dry, style: st };
      walk.field = (x, z) => sample600(g, x, z); walk.fieldRaw = undefined; walk.addPad = undefined;
      return t.meshes;
    },
  };
  lap('1 Höhenfeld');
  yield;
  const hAt = (x: number, z: number) => Math.max(-2, solo.height(X + x, Z + z)), c = open600({ group, def, style, walk, hAt, keep, veg: o.veg, density: o.density, I });
  if (look.stone && L.factionId !== 'marine') c.stone = look.stone;
  // Wege, Kampfplatz und Ringe der Burgverbände bleiben frei
  const free = (pts: P2[], r: number) => { for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2); for (let k = 0; k <= n; k++) claim(c, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, r); } };
  const x: Ctx = { c, L, look, form }, out: RaidIsland = { props: [], flags: [], glows: [], fires: [], smokes: [], vents: [], perchY: new Map(), footY, top: form.top, castleY: y0 }, perches: { id: string; x: number; z: number; yaw: number }[] = [];
  for (const s of L.structures) claim(c, s.x, s.z, Math.max(s.w, s.d) * 0.62 + 1.5);
  // Wege als Fläche: Sperren und Laternen stehen erst danach, darum hier nur die Gasse in der Mitte
  free(L.paths.A, 2.3); free(L.paths.B, 2.4);
  free([[C.gateN.x, C.gateN.z], [C.arena.x, C.arena.z]], 3.2); free([[C.gateE.x, C.gateE.z], [C.arena.x, C.arena.z]], 3.2);
  for (const d of L.districts) for (const b of d.barricades) for (const oz of [-6, -4, -1.4, 1.4, 4, 6]) claim(c, ...off(b.x, b.z, b.yaw, 0, oz), 2.5);
  claim(c, C.arena.x, C.arena.z, C.arena.r + 1);
  for (const s of [...C.squads, ...L.gateSquads]) claim(c, s.x, s.z, 5);
  for (const w of C.waves) claim(c, w.x, w.z, 4);
  yield* castleSteps(x);
  lap('2 Burg');
  yield* trenchSteps(x);
  yield* districtSteps(x, perches);
  yield* lineSteps(x);
  // Die Gasse durch jede Linie bleibt auch von Steinen am Straßenrand frei (sie stehen dicht hinter dem Bordstein)
  for (const d of L.districts) for (const b of d.barricades) for (const oz of [-7, -4.5, -2, 0, 2, 4.5, 7]) claim(c, ...off(b.x, b.z, b.yaw, 0, oz), 3.7);
  // Beide Aufstiege sind gepflastert wie die Straßen der Hauptinseln, bis durch das Tor auf den Kampfplatz
  for (const [pts, w] of [[L.paths.A, 4.2], [L.paths.B, 4.6]] as const) yield* paveSteps(c, group, keep, pts.map((p) => [p[0], p[1]] as P2), w, L.factionId === 'frankreich', false);
  // Im Hof läuft EINE Straße von Tor zu Tor über den Kampfplatz (vorher endeten beide stumpf in der Erde)
  yield* paveSteps(c, group, keep, [[C.gateN.x, C.gateN.z], [C.arena.x, C.arena.z], [C.gateE.x, C.gateE.z]], 4.4, L.factionId === 'frankreich', false);
  // Kein Rinnenwasser auf dem Aufmarschweg: hier zieht täglich Tross durch, trockenes Pflaster bis zum nächsten Regen (Pfützen kommen dann übers Wetter)
  for (const m of group.children) if (m.name === 'insel:pflaster') ((m as Mesh).geometry.attributes.aSkHv.array as Float32Array).fill(0);
  yield* dressSteps(x);
  lap('3 Viertel');
  for (const p of L.piers) {
    const len = Math.hypot(p.bx - p.ax, p.bz - p.az), yaw = Math.atan2(p.bx - p.ax, p.bz - p.az), fx = Math.sin(yaw), fz = Math.cos(yaw), solid = pier600(c, p.ax, p.az, yaw, len - 2.5);
    for (let d = -4; d < len; d += 2) c.occ.add({ x: X + p.ax + fx * d, z: Z + p.az + fz * d, r: 2.6 });
    for (const [r, ox, oz] of solid ?? []) walk.blockers.push({ x: X + p.ax + fx * oz + fz * ox, z: Z + p.az + fz * oz - fx * ox, r });
  }
  yield* wildSteps(c);
  yield* verge600(c, L.paths.B, 2.6, 26, 9); yield* verge600(c, L.paths.A, 2.4, 20, 9);
  lap('4 Wildnis');
  for (const m of yield* I.meshSteps(style)) { group.add(m); keep.add(m); }
  yield;
  const done = yield* finish600(c);
  for (const m of [...done.lava, ...done.flags]) { group.add(m); keep.add(m); }
  // Standhöhe der Schützen: die Krone des Wehrgangs aus demselben Laufflächen-Raster wie für die Spielfigur
  for (const p of perches) {
    const g = hAt(p.x, p.z), [cx, cz] = [p.x, p.z], roof = solo.height(X + cx, Z + cz, g + PERCH.crown * PERCH.sy + 0.3);
    out.perchY.set(p.id, Number.isFinite(roof) && roof > g + 2 ? roof : g + PERCH.crown * PERCH.sy);
  }
  out.props = c.P.props; out.flags = done.flags; out.glows = done.glows; out.fires = done.fires; out.smokes = done.smokes; out.vents = c.vents; out.top = form.top;
  lap('5 Geländenetz');
  return out;
}

/** Größte Ausdehnung einer Requisite (für die Sichtweite eigener Gruppen) */
export const propRadius = (p: Prop600): number => boundsOf(p.k).r * Math.max(p.sx ?? p.s, p.sy ?? p.s, p.sz ?? p.s);
