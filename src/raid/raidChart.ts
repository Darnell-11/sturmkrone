// Angriffskarte der Raids (6.0): was auf das Ortsblatt einer Zielinsel gezeichnet wird – Landestrand, Batterien, Mörser, Tor, Endboss und der Weg der
// Landungstruppe. Dazu der Festungsplan einer Belagerung als Quelle für das Kartenwerk (`PlanSource`): dieselbe Küste, dieselben Berge, Mauern, Viertel
// und Wege wie in der Instanz, bevor sie gebaut ist. Ohne DOM, alle Lagen in Inselkoordinaten.
import { kaiserLayout, kaiserThrone, isKaiserId, KAISER_SPEC_BY_ID } from '../data/kaiserIslands';
import { polarPt } from '../data/megaIslands';
import type { IslandDef } from '../data/regions';
import type { SiteDef } from '../data/settlements';
import type { PlanSource } from '../ui/map/islandPlan';
import type { Blocker } from '../world/islandGround';
import { roughHeight } from '../world/islands600/horizon600';
import { raidDef, raidPlan, raidWalk } from './raidIsland600';
import { buildRaidLayout } from './raidLayout';
import { siteFromLayout, siteOfKaiser, type OutpostSpot, type RaidSite } from './raidSites';
import type { RaidLayout } from './raidTypes';

// ---------- Grundriss ----------

let last: { key: string; L: RaidLayout } | null = null;
/** Grundriss einer Festung (der letzte bleibt liegen: das Fenster zeichnet bei jedem Klick neu) */
export function siegeLayout(def: Pick<IslandDef, 'id' | 'x' | 'z' | 'factionId'>, plot: number): RaidLayout {
  const key = `${def.id}:${plot}`;
  if (last?.key !== key) last = { key, L: buildRaidLayout(def.factionId ?? 'marine', plot, Math.atan2(-def.z, -def.x)) };
  return last.L;
}

// ---------- Zeichen und Wege ----------

export type MarkKind = 'landung' | 'batterie' | 'moerser' | 'boss' | 'lager';
export interface ChartMark { kind: MarkKind; x: number; z: number; label: string }
export interface ChartWay { /** Kennbuchstabe am Anfang (Weg A/B) oder '' */ tag: string; tone: 'rot' | 'gold'; pts: [number, number][] }
/** Festungswerk auf der Karte: Mauerzüge, Türme und Tore an ihrem wahren Ort; `ring` = innerster Mauerring um den Endboss, `court` = sein Umriss */
export interface ChartWorks { walls: P[][]; towers: P[]; gates: { a: P; b: P; label: string }[]; ring: { x: number; z: number; r: number }; court: P[] }
export interface ApproachChart { marks: ChartMark[]; ways: ChartWay[]; works?: ChartWorks }
type P = [number, number];

/** Burgring einer Belagerung: acht Seiten wie in `castleSteps` (raidIsland600.ts), Tore im Norden und Osten. `yaw` = Blick nach außen */
function castleRing(C: RaidLayout['castle']) {
  const n = 8, st = (Math.PI * 2) / n, R = C.ringR / Math.cos(st / 2), a0 = Math.atan2(C.gateN.x - C.x, C.gateN.z - C.z), da = Math.atan2(C.gateE.x - C.x, C.gateE.z - C.z) - a0;
  const gates = [0, ((Math.round(da / st) % n) + n) % n], half = R * Math.sin(st / 2);
  return { half, sides: Array.from({ length: n }, (_, i) => { const yaw = a0 + i * st, v = yaw + st / 2; return { yaw, x: C.x + Math.sin(yaw) * C.ringR, z: C.z + Math.cos(yaw) * C.ringR, tx: C.x + Math.sin(v) * R, tz: C.z + Math.cos(v) * R, gate: gates.indexOf(i) }; }) };
}
/** Punkte einer Mauer mit Mitte (x, z) von `from` bis `to` Metern entlang ihrer Länge */
const along = (x: number, z: number, yaw: number, from: number, to: number): [P, P] => { const c = Math.cos(yaw), s = -Math.sin(yaw); return [[x + c * from, z + s * from], [x + c * to, z + s * to]]; };

/** Anfahrt von See: in weitem Bogen auf die Landestelle zu (`far` Meter davor beginnend), nie quer über die Insel */
function seaLeg(to: P, far: number, bend: number): P[] {
  const l = Math.hypot(to[0], to[1]) || 1, ux = to[0] / l, uz = to[1] / l;
  return [1, 0.62, 0.28].map((k) => [to[0] + ux * far * k - uz * bend * k * k, to[1] + uz * far * k + ux * bend * k * k] as P);
}
/** Mörser stehen dicht beieinander: ein Zeichen für die ganze Stellung */
function mortarMark(m: RaidSite['mortars']): ChartMark[] {
  if (!m.length) return [];
  const x = m.reduce((q, p) => q + p.x, 0) / m.length, z = m.reduce((q, p) => q + p.z, 0) / m.length;
  return [{ kind: 'moerser', x, z, label: m.length > 1 ? `${m.length} Mörser` : 'Mörser' }];
}
const siteMarks = (s: RaidSite, boss: string): ChartMark[] => [
  ...s.batteries.map((b) => ({ kind: 'batterie' as const, x: b.x, z: b.z, label: b.label })),
  ...mortarMark(s.mortars),
  { kind: 'boss' as const, x: s.arena.x, z: s.arena.z, label: boss },
];

/** Kleiner Überfall: zwei Küstentürme, Strand, Lager. Ohne Fundort (`spot` = null) ist die Küste noch nicht ausgekundschaftet */
export function outpostChart(spot: OutpostSpot | null, boss: string): ApproachChart {
  if (!spot) return { marks: [], ways: [] };
  const b: P = [spot.beach.x, spot.beach.z];
  return {
    marks: [
      ...spot.towers.map((t, i) => ({ kind: 'batterie' as const, x: t.x, z: t.z, label: i ? 'Küstenturm Steuerbord' : 'Küstenturm Backbord' })),
      { kind: 'landung', x: b[0], z: b[1], label: 'Landestrand' }, { kind: 'lager', x: spot.x, z: spot.z, label: boss },
    ],
    ways: [{ tag: '', tone: 'rot', pts: [...seaLeg(b, 90, 46), b, [spot.x, spot.z]] }],
  };
}

/** Kaiser-Zitadelle: Seesperre → Bucht → äußeres Tor → Ringweg → inneres Tor → Thronhof */
export function kaiserChart(id: string, boss: string): ApproachChart | null {
  const s = siteOfKaiser(id);
  if (!s || !isKaiserId(id)) return null;
  const spec = KAISER_SPEC_BY_ID[id], L = kaiserLayout(spec), T = kaiserThrone(spec), land = s.landings[0], at: P = [land.x, land.z], g = L.outerGates[0], n = L.innerGates[0];
  const pts: P[] = [...seaLeg(at, spec.r * 0.34, spec.r * 0.12), at, polarPt(g, L.outerWall), polarPt(g, L.road)];
  // Ringweg: der kürzere Bogen vom äußeren zum inneren Tor
  const turn = ((n - g + 540) % 360) - 180, steps = Math.max(2, Math.round(Math.abs(turn) / 15)), inner = polarPt(n, L.innerWall);
  for (let i = 1; i <= steps; i++) pts.push(polarPt(g + (turn * i) / steps, L.road));
  pts.push(inner, [T.x, T.z]);
  // zwei Mauerringe mit je zwei Toren, alle 30° ein Turm
  const works: ChartWorks = { walls: [], towers: [], gates: [], ring: { x: 0, z: 0, r: L.innerWall }, court: Array.from({ length: 36 }, (_, i) => polarPt(i * 10, L.innerWall) as P) };
  for (const [R, gates, label] of [[L.outerWall, L.outerGates, 'Kaiser-Tor'], [L.innerWall, L.innerGates, 'Inneres Tor']] as const) {
    const gap = (10 / R) * (180 / Math.PI), from = gates[0], span = (d: number): number => ((d - from) % 360 + 360) % 360, cut = [...gates].sort((p, q) => span(p) - span(q));
    cut.forEach((q, i) => {
      const a0 = q + gap, len = (span(cut[(i + 1) % cut.length]) - span(q) + 360) % 360 || 360, m = Math.max(4, Math.ceil((len - gap * 2) / 6));
      works.walls.push(Array.from({ length: m + 1 }, (_, k) => polarPt(a0 + ((len - gap * 2) * k) / m, R) as P));
      works.gates.push({ a: polarPt(q - gap, R) as P, b: polarPt(q + gap, R) as P, label });
      for (let d = 30; d < len - 12; d += 30) works.towers.push(polarPt(q + d, R) as P);
    });
  }
  return {
    works,
    marks: [...siteMarks(s, boss), { kind: 'landung', x: at[0], z: at[1], label: 'Kaiserbucht' }],
    ways: [{ tag: '', tone: 'rot', pts }],
  };
}

/** Belagerung: Weg A durchs Seetor in den Burghafen, Weg B vom Strand durch die vier Viertel */
export function siegeChart(def: Pick<IslandDef, 'id' | 'x' | 'z' | 'factionId'>, plot: number, boss: string): ApproachChart {
  const L = siegeLayout(def, plot), s = siteFromLayout(def.id, L), A = L.paths.A, B = L.paths.B;
  const mid = (kind: 'kai' | 'strand', or: P): P => { const l = s.landings.filter((q) => q.kind === kind); return l.length ? [l.reduce((q, p) => q + p.x, 0) / l.length, l.reduce((q, p) => q + p.z, 0) / l.length] : or; };
  const a = mid('kai', A[0]), b = mid('strand', B[0]), gate: P = [L.gate.x, L.gate.z], end: P = [L.castle.arena.x, L.castle.arena.z];
  const ring = castleRing(L.castle), works: ChartWorks = { walls: [], towers: [], gates: [], ring: { x: L.castle.x, z: L.castle.z, r: L.castle.ringR }, court: ring.sides.map((q) => [q.tx, q.tz] as P) };
  for (const q of ring.sides) {
    works.towers.push([q.tx, q.tz]);
    if (q.gate < 0) { works.walls.push(along(q.x, q.z, q.yaw, -ring.half, ring.half)); continue; }
    works.walls.push(along(q.x, q.z, q.yaw, -ring.half, -9), along(q.x, q.z, q.yaw, 9, ring.half));
    const [g0, g1] = along(q.x, q.z, q.yaw, -9, 9); works.gates.push({ a: g0, b: g1, label: q.gate ? 'Ostpforte' : 'Burgtor' });
  }
  for (const b of L.structures) {
    if (b.kind === 'wall') works.walls.push(along(b.x, b.z, b.yaw, -b.w / 2, b.w / 2));
    else if (b.kind === 'tower') works.towers.push([b.x, b.z]);
    else if (b.kind === 'seagate') { const [g0, g1] = along(b.x, b.z, b.yaw, -b.w / 2, b.w / 2); works.gates.push({ a: g0, b: g1, label: 'Seetor' }); }
  }
  return {
    works,
    marks: [
      ...siteMarks(s, boss),
      { kind: 'landung', x: a[0], z: a[1], label: 'Burghafen' }, { kind: 'landung', x: b[0], z: b[1], label: 'Landestrand' },
    ],
    ways: [{ tag: 'A', tone: 'gold', pts: [...seaLeg(gate, L.r * 0.36, L.r * 0.12), gate, a, ...A, end] }, { tag: 'B', tone: 'rot', pts: [...seaLeg(b, L.r * 0.36, -L.r * 0.12), b, ...B, end] }],
  };
}

// ---------- Anzeige ----------

/** Angriffskarte in Prozent der Kartenfläche: die Oberfläche setzt nur noch Zeichen */
export interface ApproachView {
  /** Kennung und Kantenlänge der gemalten Insel (`Game.islandPreview`) */
  isle: string; size: number;
  /** `lead` = das Zeichen ist zur Seite gerückt: Linie von ihm zu seinem wahren Ort */
  marks: { kind: MarkKind; u: number; v: number; label: string; lead: { u: number; v: number } | null }[];
  ways: { tag: string; tone: ChartWay['tone']; d: string; u: number; v: number }[];
  /** Festungswerk als Linienzüge, Türme und Tore */
  walls: string; court: string; towers: { u: number; v: number }[]; gates: { d: string; u: number; v: number; label: string }[];
}
const r1 = (q: number): number => Math.round(q * 1000) / 10;

/** Weg als weich geführte Linie (Quadratbögen durch die Seitenmitten), in Prozent der Fläche */
export function wayPath(pts: readonly (readonly [number, number])[]): string {
  if (pts.length < 2) return '';
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) d += `Q${r1(pts[i][0])} ${r1(pts[i][1])} ${r1((pts[i][0] + pts[i + 1][0]) / 2)} ${r1((pts[i][1] + pts[i + 1][1]) / 2)}`;
  const e = pts[pts.length - 1];
  return `${d}L${r1(e[0])} ${r1(e[1])}`;
}

/** Halbmesser der Zeichen in Bildpunkten der Karte (wie in `raids.css`); `tag` = Kennbuchstabe eines Weges, `rose` = Windrose unten rechts */
const MARK_R: Record<MarkKind | 'tag' | 'rose', number> = { boss: 16, lager: 16, landung: 12, batterie: 10.5, moerser: 10.5, tag: 14, rose: 32 };
const RANK: Record<MarkKind, number> = { boss: 0, lager: 0, landung: 1, batterie: 2, moerser: 3 };
type UV = readonly [number, number];
/**
 * Karte auf die gemalte Insel legen (`at` = Inselkoordinaten → Anteil, kommt vom Kartenwerk). Kein Zeichen deckt ein anderes: Endboss und Mörser rücken
 * aus dem Mauerring heraus, die übrigen weichen aus, und eine feine Linie zeigt den wahren Ort. Gesucht wird der nächste freie Platz, der möglichst
 * wenig von Weg und Mauern zudeckt.
 */
export function approachView(c: ApproachChart, isle: string, size: number, at: (x: number, z: number) => UV): ApproachView {
  const lim = (q: number, r: number): number => Math.max((r + 3) / size, Math.min(1 - (r + 3) / size, q)), put = (p: P): UV => at(p[0], p[1]);
  const lines = c.ways.map((w) => w.pts.map(put)), walls = (c.works?.walls ?? []).map((w) => w.map(put)), px = (p: UV, q: UV): number => Math.hypot(p[0] - q[0], p[1] - q[1]) * size;
  const ways = c.ways.map((w, i) => ({ tag: w.tag, tone: w.tone, d: wayPath(lines[i]), u: lim(lines[i][0][0], MARK_R.tag), v: lim(lines[i][0][1], MARK_R.tag) }));
  // fest: Kennbuchstaben am Anfang der Anfahrt, die Windrose in der Ecke
  const taken: { p: UV; r: number }[] = [{ p: [1 - MARK_R.rose / size, 1 - MARK_R.rose / size], r: MARK_R.rose }];
  if (ways.length > 1) for (const w of ways) taken.push({ p: [w.u, w.v], r: MARK_R.tag });
  /** Stützpunkte alle ~6 Bildpunkte: so viel Weg und Mauer läge unter dem Zeichen */
  const dots = (l: readonly UV[][]): UV[] => l.flatMap((q) => q.slice(1).flatMap((b, i) => { const a = q[i], n = Math.max(1, Math.round(px(a, b) / 6)); return Array.from({ length: n }, (_, k): UV => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }));
  const trail = dots(lines), stone = dots(walls), R = c.works?.ring, mid: UV | null = R ? at(R.x, R.z) : null, ringPx = R ? px(mid!, at(R.x + R.r, R.z)) : 0;
  const marks = c.marks.map((m) => ({ kind: m.kind, label: m.label, home: at(m.x, m.z) })).sort((p, q) => RANK[p.kind] - RANK[q.kind]).map((m) => {
    const r = MARK_R[m.kind], clear = mid && px(m.home, mid) < ringPx ? ringPx + r + 4 : 0;
    const cost = (p: UV, d: number): number => {
      if (clear && px(p, mid!) < clear) return Infinity;
      if (p[0] !== lim(p[0], r) || p[1] !== lim(p[1], r) || taken.some((t) => px(p, t.p) < r + t.r + 1.5)) return Infinity;
      let k = d; for (const q of stone) if (px(p, q) < r + 1) k += 3; if (m.kind !== 'landung') for (const q of trail) if (px(p, q) < r + 2) k += 3.5;
      return k;
    };
    const home: UV = [lim(m.home[0], r), lim(m.home[1], r)];
    let best: UV = home, bc = cost(home, 0);
    for (let d = 3; d < size * 0.5 && d < bc; d += 3) for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2, p: UV = [home[0] + (Math.cos(a) * d) / size, home[1] + (Math.sin(a) * d) / size], q = cost(p, d);
      if (q < bc) { bc = q; best = p; }
    }
    taken.push({ p: best, r });
    return { kind: m.kind, u: r1(best[0]), v: r1(best[1]), label: m.label, lead: px(best, m.home) > r * 0.8 ? { u: r1(m.home[0]), v: r1(m.home[1]) } : null };
  });
  const seg = (q: readonly UV[]): string => q.map((p, i) => `${i ? 'L' : 'M'}${r1(p[0])} ${r1(p[1])}`).join('');
  return {
    isle, size, marks, ways: ways.map((w) => ({ ...w, u: r1(w.u), v: r1(w.v) })), walls: walls.map(seg).join(''), court: c.works?.court.length ? `${seg(c.works.court.map(put))}Z` : '',
    towers: (c.works?.towers ?? []).map((t) => { const [u, v] = put(t); return { u: r1(u), v: r1(v) }; }),
    gates: (c.works?.gates ?? []).map((g) => { const a = put(g.a), b = put(g.b); return { d: seg([a, b]), u: r1((a[0] + b[0]) / 2), v: r1((a[1] + b[1]) / 2), label: g.label }; }),
  };
}

// ---------- Festungsplan für das Kartenwerk ----------

const HOUSE: Record<string, [number, number]> = { steinhaus: [6.9, 5.3], holzhuette: [5.7, 4.3], lagerhaus: [10.8, 7.4], marktstand: [3.5, 2.5], kapelle: [7.1, 10.3], kran: [3.8, 3.8], wachturm: [3.6, 3.6] };
let plan: { key: string; src: PlanSource } | null = null;

/** Festungsinsel als Quelle für das Ortsblatt: Küste und Berge der Instanz, Burgring mit Türmen, Seemauern, Batterien, Häuser der Viertel, beide Wege */
export function siegePlanSource(def: Pick<IslandDef, 'id' | 'name' | 'x' | 'z' | 'factionId'>, plot: number, tone?: PlanSource['tone']): PlanSource {
  const key = `${def.id}:${plot}`;
  if (plan?.key === key) return plan.src;
  const L = siegeLayout(def, plot), walk = raidWalk(L, 0, 0), form = raidPlan(L, walk), blockers: Blocker[] = [], walls: { pts: number[]; hw: number; low: boolean }[] = [];
  const box = (x: number, z: number, w: number, d: number, yaw: number) => { blockers.push({ x, z, r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, yaw }); };
  const tower = (x: number, z: number, r: number) => { blockers.push({ x, z, r, top: 12 }); };
  const wall = (x: number, z: number, yaw: number, from: number, to: number, hw: number, low = false) => { const c = Math.cos(yaw), s = -Math.sin(yaw); walls.push({ pts: [x + c * from, z + s * from, x + c * to, z + s * to], hw, low }); };
  const C = L.castle, ring = castleRing(C), half = ring.half;
  for (const q of ring.sides) {
    tower(q.tx, q.tz, 6);
    if (q.gate < 0) { wall(q.x, q.z, q.yaw, -half, half, 2.2); continue; }
    wall(q.x, q.z, q.yaw, -half, -9, 2.2); wall(q.x, q.z, q.yaw, 9, half, 2.2);
    for (const s of [-1, 1]) box(q.x + Math.cos(q.yaw) * 7 * s, q.z - Math.sin(q.yaw) * 7 * s, 6, 7, q.yaw);
  }
  box(C.keep.x, C.keep.z, 17, 15, Math.atan2(C.arena.x - C.keep.x, C.arena.z - C.keep.z));
  for (const s of L.structures) {
    if (s.kind === 'wall') wall(s.x, s.z, s.yaw, -s.w / 2, s.w / 2, s.d / 2);
    else if (s.kind === 'seagate') for (const e of [-1, 1]) box(s.x + Math.cos(s.yaw) * s.w * 0.33 * e, s.z - Math.sin(s.yaw) * s.w * 0.33 * e, s.w * 0.32, s.d, s.yaw);
    else if (s.kind === 'tower') tower(s.x, s.z, Math.max(2.4, s.w / 2));
    else box(s.x, s.z, s.w, s.d, s.yaw);
  }
  for (const d of L.districts) {
    for (const b of d.buildings) { const [w, e] = HOUSE[b.t] ?? [8, 7]; box(b.x, b.z, w, e, b.yaw); }
    for (const b of d.barricades) { wall(b.x, b.z, b.yaw, -7, -2.4, 0.5, true); wall(b.x, b.z, b.yaw, 2.4, 7, 0.5, true); }
    for (const p of d.perches) wall(p.x, p.z, p.yaw, -5, 5, 1.4);
  }
  walk.blockers = blockers;
  const site: SiteDef = { label: 'Belagerung', coast: L.coast, hills: [], grass: form.green, clusters: [], roads: [{ w: 4.2, pts: L.paths.A }, { w: 4.6, pts: L.paths.B }], villagers: 0 };
  const edge = (x: number, z: number): number => { const a = Math.atan2(z, x); let k = 1; for (const t of L.coast) k += t.a * Math.sin(a * t.f + t.p); return L.r * k; };
  const src: PlanSource = {
    def: { ...raidDef(L, 0, 0, def.name), id: `festung:${def.id}` }, sub: 'Belagerung', walk, built: true, site, tone, extraWalls: walls, grass: form.green,
    height: (x, z) => (Math.hypot(x, z) > edge(x, z) ? -Infinity : roughHeight(form, walk, x, z)),
    piers: L.piers.map((p) => ({ ax: p.ax, az: p.az, bx: p.bx, bz: p.bz, hw: p.hw })),
  };
  plan = { key, src };
  return src;
}
