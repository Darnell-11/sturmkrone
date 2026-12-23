// Inseln 6.0 – Bauplan einer Insel (rein, ohne three.js): Archetyp, ruhige Flächen (Dörfer, Wege, Stege, Spalten), Bergmassive, Klippenküsten,
// Landmarke, Lagune und Brandungsfelsen. Alles folgt allein aus der Inselkennung und den Inseldaten: jeder Aufbau (und jeder Spieler) bekommt dieselbe
// Insel. Das Höhenfeld rechnet daraus `form600.ts`, die Ausstattung setzt `compose600.ts`.
import type { IslandDef, IslandStyle } from '../../data/regions';
import { SITES, type SiteDef } from '../../data/settlements';
import { bayOf, kaiserLayout } from '../../data/kaiserIslands';
import type { PowerId } from '../../data/factions';
import { coastK, shelfOf, type Pier, type WalkIsland } from '../islandGround';
import { siteFrame } from '../islandBlueprint';
import { RIFT_WIDE_K, riftWallOff } from '../riftMath';
import { hashId, seeded } from '../waves';
import { clamp01 } from '../../core/mathUtil';

/** Gesteinsart (Atlas des Insel-Kits) */
export type Rock600 = 'kalk' | 'basalt';

/** Bauart der Insel: bestimmt Silhouette, Landmarke und Ausstattung */
export type Arch600 = 'vulkan' | 'atoll' | 'kaiser' | 'ruine' | 'handel' | 'lager' | 'dorf' | 'licht' | 'schaere';

export type MarkKind =
  | 'leuchtturm' | 'leuchtfeuer' | 'muehlen' | 'palast' | 'bastion' | 'eisenfort' | 'kapelle' | 'zollturm' | 'turmruine' | 'tempel' | 'bogenreihe' | 'krypta' | 'hoehle' | 'wrack' | 'wachhoehe' | 'mast';

/** Ruhige Fläche: hier bleibt das natürliche Gelände (Bauplätze, Kampfplätze); `b` = Breite des Übergangs in die Wildnis */
export interface Calm { x: number; z: number; r: number; b: number }
export interface CalmLine { pts: [number, number][]; w: number; b: number }

export interface Massif {
  /** grat = zerklüfteter Berg, kegel = Vulkan mit Krater, ring = Kesselrand um eine Hochfläche, kuppe = sanfter Hügel */
  kind: 'grat' | 'kegel' | 'ring' | 'kuppe';
  x: number; z: number; r: number; h: number; seed: number;
  /** ring: Halbmesser und Höhe der Hochfläche, Öffnung (Winkel atan2(z, x)) */
  r0?: number; h0?: number; gap?: number;
}

/** Klippenküste: Mitte (atan2(z, x)), halbe Breite (Radiant), Höhe der Oberkante (m) */
export interface Cliff { a: number; w: number; h: number }

export interface Mark { kind: MarkKind; x: number; z: number; r: number; yaw: number }

export interface SeaRock { kind: 'felsbogen' | 'felsnadel_a' | 'felsnadel_b' | 'brocken_a' | 'brocken_b' | 'basalt_a' | 'basalt_c'; x: number; z: number; yaw: number; s: number; y: number }

export interface Lagoon { x: number; z: number; r: number; depth: number; mouth: number; seed: number }

export interface Plan600 {
  id: string;
  arch: Arch600;
  rock: Rock600;
  seed: number;
  /** Rasterweite des Höhenfelds (m) */
  cell: number;
  calm: Calm[];
  lines: CalmLine[];
  massifs: Massif[];
  /** Hügel der Insel aus dem Blueprint (tragen Orte und Straßen): in der freien Natur bekommen sie Grate und Felswände */
  hills: readonly { x: number; z: number; r: number; h: number }[];
  cliffs: Cliff[];
  /** Radius der Festung in der Inselmitte samt Mauerfuß (0 = keine): eingeebnet, bevor Pfade darüber laufen */
  fort: number;
  marks: Mark[];
  /** Landeplatz: Fuß des Stegs bzw. Strand vor dem Hauptplatz (Inselkoordinaten) */
  start: { x: number; z: number; a: number };
  /** Hauptplatz der kleinen Inseln (Lager, Dorf); Siedlungs-Inseln bringen ihre Plätze mit */
  focus: { x: number; z: number; r: number } | null;
  seaRocks: SeaRock[];
  lagoon: Lagoon | null;
  /** Stärke der sanften Bodenwellen in der Wildnis (m) */
  roll: number;
  /** Anteil der Insel, der grün ist (0 … 1) */
  green: number;
}

const TAU = Math.PI * 2;
const wrap = (a: number) => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };

/** Rasterweite: kleine Inseln fein, Großinseln etwas gröber (Speicher und Dreiecke) */
export const cellOf = (r: number): number => (r <= 45 ? 1 : r <= 80 ? 1.25 : r <= 140 ? 1.5 : r <= 460 ? 2 : 2.5);

export function rockOf(style: IslandStyle): Rock600 { return style === 'glut' || style === 'schlund' || style === 'sturm' ? 'basalt' : 'kalk'; }

export function archOf(def: IslandDef, style: IslandStyle): Arch600 {
  if (def.skerry) return 'schaere';
  if (def.kaiser || def.kind === 'citadel' || def.kind === 'marinefort') return 'kaiser';
  if (def.kind === 'lighthouse') return 'licht';
  if (def.id === 'korallenkranz' || def.id === 'bernsteinbucht') return 'atoll';
  if (style === 'glut') return def.kind === 'harbor' && !def.site ? 'handel' : 'vulkan';
  if (def.kind === 'ruin') return 'ruine';
  if (def.kind === 'harbor') return 'handel';
  if (def.kind === 'camp' || def.kind === 'boss' || def.kind === 'treasure') return 'lager';
  return 'dorf';
}

/** Inseln mit offener Lagune: die Atolle, dazu Buchten und Lagunen, die ihr Name verspricht */
const LAGOON_IDS: ReadonlySet<string> = new Set(['korallenkranz', 'bernsteinbucht', 'nordlichtatoll', 'mondsichelatoll', 'sandbankatoll', 'fleuratoll', 'fluesterlagune', 'knochenriff', 'korallenbucht', 'irrlichtbucht']);

/** Trägt die Insel (vielleicht) eine Lagune? (das Meer fragt dann nach ihrem Uferabstand) */
export const mayHaveLagoon = (id: string): boolean => LAGOON_IDS.has(id);

/** Größtes freies Rund für die Lagune (abseits von Plätzen, Wegen und Stegen) mit einer Mündung, die niemandem den Weg abschneidet */
function findLagoon(plan: Plan600, r: number, E: (a: number) => number, seed: number): Lagoon | null {
  let best: Lagoon | null = null, bs = 0;
  for (let i = 0; i < 48; i++) for (let j = 0; j < 7; j++) {
    const a = (i / 48) * TAU, e = E(a), d = e * (0.2 + j * 0.09), x = Math.cos(a) * d, z = Math.sin(a) * d;
    const R = Math.min(r * 0.32, 30, (calmDist(plan, x, z) - 3) / 1.22, (e - d - 5) / 1.15);
    if (R < 9 || R < bs) continue;
    for (const off of [0.25, -0.25, 0.6, -0.6]) {
      const m = a + off, cx = Math.cos(m), cz = Math.sin(m);
      let ok = true;
      for (let t = R; ok && t < e * 1.6; t += 3) {
        const px = x + cx * t, pz = z + cz * t;
        if (Math.hypot(px, pz) > E(Math.atan2(pz, px)) + 4) break;
        if (calmDist(plan, px, pz) < 9 || plan.cliffs.some((c) => Math.abs(wrap(Math.atan2(pz, px) - c.a)) < c.w && Math.hypot(px, pz) > E(Math.atan2(pz, px)) - 14)) ok = false;
      }
      if (ok) { best = { x, z, r: R, depth: 3.2, mouth: m, seed: seed & 0xfff }; bs = R; break; }
    }
  }
  return best;
}

/** Welche Landmarken zu Bauart und Landschaft passen (die Kennung wählt eine davon) */
function markPool(def: IslandDef, arch: Arch600, style: IslandStyle): MarkKind[] {
  const cold = style === 'nord' || style === 'nebel' || style === 'sturm' || style === 'schlund' || style === 'klippe';
  if (arch === 'schaere') return def.kind === 'lighthouse' ? ['leuchtturm'] : ['leuchtfeuer', 'turmruine', 'wrack', 'krypta', 'bogenreihe', 'mast', 'hoehle', 'kapelle'];
  if (arch === 'licht') return ['leuchtturm'];
  if (arch === 'vulkan') return def.kind === 'boss' ? ['leuchtfeuer'] : ['eisenfort', 'eisenfort', 'leuchtfeuer'];
  if (arch === 'atoll') return ['wrack'];
  if (arch === 'ruine') return ['tempel', 'turmruine', 'tempel', 'krypta', 'bogenreihe'];
  if (arch === 'kaiser') return ['bastion', 'leuchtturm', 'bastion'];
  if (def.kind === 'treasure') return ['krypta', 'hoehle', 'tempel', 'turmruine', 'bogenreihe'];
  if (def.kind === 'boss') return ['krypta', 'turmruine', 'leuchtfeuer', 'hoehle'];
  if (arch === 'lager') return ['wachhoehe', 'hoehle', 'leuchtfeuer', 'krypta', 'turmruine'];
  if (arch === 'handel') return cold ? ['leuchtturm', 'kapelle', 'zollturm', 'muehlen', 'turmruine'] : ['muehlen', 'leuchtturm', 'kapelle', 'zollturm', 'tempel'];
  return cold ? ['kapelle', 'turmruine', 'leuchtfeuer', 'leuchtturm', 'krypta'] : ['muehlen', 'tempel', 'kapelle', 'leuchtturm', 'bogenreihe'];
}

/** Halbmesser der ebenen Hochfläche unter einer Landmarke (m) */
export const MARK_R: Record<MarkKind, number> = {
  leuchtturm: 7.5, leuchtfeuer: 5, muehlen: 11, palast: 21, bastion: 12.5, eisenfort: 12.5, kapelle: 10.5, zollturm: 8.5, turmruine: 8, tempel: 12, bogenreihe: 12.5, krypta: 8.5, hoehle: 11, wrack: 11, wachhoehe: 8, mast: 4,
};

/** Küstenfestungen der großen Inseln tragen Flügelmauern und Hofbauten und brauchen mehr Platz */
export const markR = (k: MarkKind, r: number): number => (k === 'bastion' && r > 130 ? 20 : MARK_R[k]);

export interface PlanInput { def: IslandDef; style: IslandStyle; coast: WalkIsland['coast']; piers: readonly Pier[]; hills: readonly { x: number; z: number; r: number; h: number }[] }

export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = clamp01(((px - ax) * dx + (pz - az) * dz) / l2);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}

/** Abstand eines Punkts zum Rand der nächsten ruhigen Fläche (negativ = darin) */
/** Abstand zu einem Linienzug (m) */
export function polyDist(pts: readonly (readonly [number, number])[], x: number, z: number): number {
  let b = Infinity;
  for (let i = 1; i < pts.length; i++) b = Math.min(b, segDist(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  return b;
}
export function calmDist(p: Pick<Plan600, 'calm' | 'lines'>, x: number, z: number): number {
  let best = Infinity;
  for (const c of p.calm) best = Math.min(best, Math.hypot(x - c.x, z - c.z) - c.r);
  // Quadrate vergleichen, je Weg nur eine Wurzel (die Abfrage läuft beim Planen und an der Kimm tausendfach)
  for (const l of p.lines) {
    let q = Infinity;
    for (let i = 1; i < l.pts.length; i++) {
      const ax = l.pts[i - 1][0], az = l.pts[i - 1][1], dx = l.pts[i][0] - ax, dz = l.pts[i][1] - az, t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
      const ex = ax + dx * t - x, ez = az + dz * t - z, s = ex * ex + ez * ez;
      if (s < q) q = s;
    }
    if (q < Infinity) best = Math.min(best, Math.sqrt(q) - l.w / 2);
  }
  return best;
}

/** Grabstelle der Schatzkarten (gleiche Formel wie `SeaLife.addDig`) */
export function digSpot(def: Pick<IslandDef, 'x' | 'z' | 'r'>): { x: number; z: number } {
  const a = (def.x * 13 + def.z * 7) % TAU;
  return { x: Math.cos(a) * def.r * 0.55, z: Math.sin(a) * def.r * 0.55 };
}

function siteCalm(plan: Plan600, def: IslandDef, site: SiteDef, coast: WalkIsland['coast']) {
  for (const c of site.clusters) {
    const f = siteFrame(c, def.r, coast);
    // Umkreis der Bauten des Platzes (ohne Stege, die liegen am Wasser)
    let ext = 5;
    for (const it of c.items) if (it.t !== 'steg') ext = Math.max(ext, Math.hypot(it.x, it.z) + (it.len ? it.len / 2 : 5));
    plan.calm.push({ x: f.cx, z: f.cz, r: Math.max(Math.min(c.clear, ext + 6), ext + 2), b: 12 });
  }
  for (const rd of site.roads) plan.lines.push({ pts: rd.pts, w: rd.w + 5, b: 9 });
  for (const rf of site.rifts ?? []) plan.lines.push({ pts: rf.pts, w: 2 * riftWallOff(rf.w) + 14 * (rf.wide ? RIFT_WIDE_K * 0.8 : 1), b: 12 });
}

/** Radius des Mauerrings einer Festungsinsel (Mitte der Bastionen) */
export const fortR = (def: Pick<IslandDef, 'id' | 'kind' | 'r'>): number => (def.kind === 'boss' ? Math.min(def.r * (def.id === 'festungnordwacht' ? 0.55 : 0.5), 60) : def.r * (def.r > 200 ? 0.56 : 0.55));

/** Bauplan einer Insel */
/** Landeplatz: Landseite des ersten Stegs, sonst der Strand zur Weltmitte hin (Kaiser: die Hafenbucht); Inselkoordinaten */
function landingOf(def: IslandDef, E: (a: number) => number, piers: PlanInput['piers']): { start: Plan600['start']; sa: number } {
  let sa = Math.atan2(-def.z, -def.x);
  if (def.kaiser && def.factionId) { const b = (bayOf(def.factionId as PowerId) * Math.PI) / 180; sa = Math.atan2(Math.cos(b), Math.sin(b)); }
  if (!piers.length) return { start: { x: Math.cos(sa) * (E(sa) - 4), z: Math.sin(sa) * (E(sa) - 4), a: sa }, sa };
  const p = piers[0], lx = p.ax - def.x, lz = p.az - def.z, l = Math.hypot(lx, lz) || 1;
  return { start: { x: lx - (lx / l) * 3, z: lz - (lz / l) * 3, a: Math.atan2(lz, lx) }, sa };
}

/** Leuchtbucht: vor dem Landeplatz alter Ruinen- und Schatzinseln glimmt das Wasser in jeder klaren Nacht (`Biolum.setBays`, Weltkoordinaten) */
export function glowBay(def: IslandDef, style: IslandStyle, coast: PlanInput['coast'], piers: PlanInput['piers']): { x: number; z: number; r: number; name: string } | null {
  if (def.kaiser || (archOf(def, style) !== 'ruine' && def.kind !== 'treasure')) return null;
  const E = (a: number) => def.r * coastK(coast, a), { a } = landingOf(def, E, piers).start, d = E(a) + 26;
  return { x: def.x + Math.cos(a) * d, z: def.z + Math.sin(a) * d, r: Math.max(95, Math.min(190, def.r * 1.5)), name: def.name };
}

export function planIsland(o: PlanInput): Plan600 {
  const { def, style, coast, piers } = o;
  const seed = hashId(def.id) ^ 0x600a;
  const rnd = seeded(seed);
  const r = def.r, E = (a: number) => r * coastK(coast, a);
  const site = def.site ? SITES[def.site] : null;
  const arch = archOf(def, style), rock = rockOf(style);
  const big = r > 250;
  const { start, sa } = landingOf(def, E, piers);
  const plan: Plan600 = {
    id: def.id, arch, rock, seed, cell: cellOf(r), calm: [], lines: [], massifs: [], hills: big ? o.hills : [], cliffs: [], fort: 0, marks: [], start, focus: null, seaRocks: [], lagoon: null,
    roll: arch === 'kaiser' ? 1.4 : big ? 3.2 : Math.min(2.6, 0.6 + r * 0.018),
    green: site ? site.grass : arch === 'kaiser' ? 0.8 : style === 'glut' ? 0.28 : style === 'schlund' ? 0.55 : style === 'sturm' ? 0.6 : def.kind === 'treasure' ? 0.6 : 0.82,
  };
  // ---------- ruhige Flächen ----------
  const dig = digSpot(def);
  plan.calm.push({ x: dig.x, z: dig.z, r: 3.2, b: 5 });
  for (const p of piers) {
    const lx = p.ax - def.x, lz = p.az - def.z, l = Math.hypot(lx, lz) || 1;
    plan.lines.push({ pts: [[lx + (lx / l) * 14, lz + (lz / l) * 14], [lx - (lx / l) * 12, lz - (lz / l) * 12]], w: 13, b: 10 });
  }
  if (!piers.length) plan.lines.push({ pts: [[Math.cos(sa) * E(sa) * 1.2, Math.sin(sa) * E(sa) * 1.2], [Math.cos(sa) * (E(sa) - 10), Math.sin(sa) * (E(sa) - 10)]], w: Math.min(16, r * 0.34), b: 8 });
  if (site) siteCalm(plan, def, site, coast);
  else {
    const inland = (k: number) => ({ x: Math.cos(sa) * E(sa) * k, z: Math.sin(sa) * E(sa) * k });
    switch (def.kind) {
      case 'camp': { const c = inland(r < 50 ? 0.3 : 0.4); plan.focus = { ...c, r: 17.5 }; plan.calm.push({ ...c, r: 18.5, b: 6 }); break; }
      case 'harbor': {
        // Hafendorf: Bogen hinter dem Steg bis zur Inselmitte
        const c = inland(0.42); plan.focus = { ...c, r: r * 0.44 };
        plan.calm.push({ x: c.x, z: c.z, r: r * 0.46, b: 9 }, { ...inland(0.68), r: r * 0.36, b: 8 });
        break;
      }
      case 'quiet': { if (!def.skerry) { const c = inland(0.32); plan.focus = { ...c, r: Math.min(20, r * 0.46) }; plan.calm.push({ ...c, r: Math.min(21, r * 0.48), b: 7 }); } break; }
      case 'ruin': plan.calm.push({ x: 0, z: 0, r: r * 0.5, b: 8 }); break;
      case 'boss': { const R = fortR(def); if (arch !== 'vulkan' && R > 20) plan.fort = R + 8; } plan.calm.push({ x: 0, z: 0, r: arch === 'vulkan' ? r * 0.3 : r * 0.62, b: 8 }); break;
      case 'citadel': case 'marinefort': plan.fort = fortR(def) + 8; plan.calm.push({ x: 0, z: 0, r: r * (r > 200 ? 0.68 : 0.7), b: 9 }); break;
      case 'treasure': { const c = inland(0.45); plan.focus = { ...c, r: 7 }; plan.calm.push({ ...c, r: 8, b: 6 }); break; }
      default: break;
    }
  }
  if (def.kaiser && def.factionId) { const L = kaiserLayout({ r, power: def.factionId as PowerId }); plan.calm.push({ x: 0, z: 0, r: L.outerMoat + 58, b: 18 }); }
  // ---------- Klippenküsten: Abschnitte ohne Stege, Plätze und Wege ----------
  const N = 96, okC: boolean[] = [];
  const startGuard = Math.min(0.9, (r < 60 ? 15 : 24) / E(sa));
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU - Math.PI, e = E(a);
    let free = Math.min(calmDist(plan, Math.cos(a) * e, Math.sin(a) * e), calmDist(plan, Math.cos(a) * (e - 9), Math.sin(a) * (e - 9)));
    if (Math.abs(wrap(a - start.a)) < startGuard) free = 0;
    okC.push(free > (r < 60 ? 6 : 10));
  }
  const runs: { a0: number; n: number }[] = [];
  for (let i = 0; i < N; i++) if (okC[i] && !okC[(i + N - 1) % N]) { let n = 0; while (n < N && okC[(i + n) % N]) n++; runs.push({ a0: (i / N) * TAU - Math.PI, n }); }
  if (!runs.length && okC[0]) runs.push({ a0: start.a + startGuard, n: Math.floor(((TAU - 2 * startGuard) / TAU) * N) });
  const cover = arch === 'schaere' ? 0.62 : arch === 'atoll' ? 0.16 : arch === 'kaiser' ? 0.42 : style === 'kreide' || style === 'klippe' ? 0.58 : style === 'atoll' ? 0.1 : style === 'tropisch' || style === 'weinland' ? 0.34 : 0.46;
  const hBase = arch === 'atoll' || style === 'atoll' ? 4.5 : Math.min(style === 'kreide' || style === 'klippe' ? 13 : 11, 5.2 + r * 0.055);
  let budget = TAU * cover;
  runs.sort((p, q) => q.n - p.n);
  for (const run of runs) {
    let span = (run.n / N) * TAU, a = run.a0;
    // lange freie Küste: Klippen und Buchten wechseln
    while (span * E(a) > 24 && budget > 0.12) {
      const want = Math.min(span, budget, (arch === 'schaere' ? 1.6 : 0.62) + rnd() * (r < 60 ? 0.9 : 0.55), 150 / E(a));
      const w = Math.max(want, 24 / E(a));
      if (w > span + 1e-6) break;
      plan.cliffs.push({ a: wrap(a + w / 2), w: w / 2, h: hBase * (0.78 + rnd() * 0.5) });
      budget -= w;
      const bay = Math.max(0.2 + rnd() * 0.4, (r < 60 ? 10 : 26) / E(a));
      a += w + bay; span -= w + bay;
    }
  }
  // ---------- Bergmassive ----------
  const addCalmHill = (m: Massif) => { plan.massifs.push(m); };
  const hiK = arch === 'schaere' ? 0.3 : style === 'atoll' || arch === 'atoll' ? 0.16 : style === 'weinland' || style === 'festland' ? 0.24 : 0.34;
  if (arch === 'vulkan' && def.kind === 'boss' && !site) {
    // Kesselrand um die Kampf-Hochfläche, offen zum Landeplatz
    addCalmHill({ kind: 'ring', x: 0, z: 0, r: r * 0.92, h: Math.min(34, r * 0.5), seed: seed & 0xffff, r0: r * 0.3, h0: Math.min(9, r * 0.15), gap: start.a });
  } else {
    // freie Plätze suchen: weit weg von Dörfern und Wegen, gern an einer Klippenküste
    const cand: { x: number; z: number; c: number; s: number; a: number }[] = [];
    const nA = big ? 64 : 40;
    for (let i = 0; i < nA; i++) for (let k = 1; k <= 7; k++) {
      const a = (i / nA) * TAU + (k % 2) * (Math.PI / nA), e = E(a), d = e * (0.08 + k * 0.105);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const c = calmDist(plan, x, z), edge = e - d;
      const onCliff = plan.cliffs.some((q) => Math.abs(wrap(a - q.a)) < q.w * 0.9);
      const room = Math.min(c, edge + (onCliff ? r * 0.16 : -4));
      if (room < 5) continue;
      cand.push({ x, z, c: room, s: Math.min(room, r * 0.42) * (0.85 + rnd() * 0.3) * (onCliff ? 1.2 : 1), a });
    }
    cand.sort((p, q) => q.s - p.s);
    const nM = arch === 'schaere' ? 1 : big ? 7 : r > 130 ? 4 : r > 70 ? 3 : 2;
    let first = true;
    for (const c of cand) {
      if (plan.massifs.length >= nM) break;
      const rad = Math.min(c.c * 1.18 + 3, r * (big ? 0.26 : first ? 0.55 : 0.36));
      if (rad < 9) continue;
      if (plan.massifs.some((m) => Math.hypot(m.x - c.x, m.z - c.z) < (m.r + rad) * 0.62)) continue;
      const volc = arch === 'vulkan' && first && rad > 13;
      const h = volc ? Math.min(rad * 0.82, 62) : Math.min(rad * (0.52 + rnd() * 0.3), r * hiK * (first ? 1.2 : 0.85), big ? 58 : 38);
      plan.massifs.push({ kind: volc ? 'kegel' : style === 'weinland' || (style === 'festland' && !first) ? 'kuppe' : 'grat', x: c.x, z: c.z, r: rad, h: Math.max(4, h), seed: (seed >>> 3) + plan.massifs.length * 131 });
      first = false;
    }
  }
  // ---------- Lagune (Schmuggler-Atoll, Atolle und versteckte Buchten) ----------
  if (LAGOON_IDS.has(def.id)) plan.lagoon = findLagoon(plan, r, E, seed);
  if (plan.lagoon) {
    plan.massifs = plan.massifs.filter((m) => Math.hypot(m.x - plan.lagoon!.x, m.z - plan.lagoon!.z) > m.r + plan.lagoon!.r * 0.7);
  }
  // ---------- Landmarken ----------
  const pool = markPool(def, arch, style);
  // Schären einer Großinsel zählen durch (jede anders), sonst entscheidet die Kennung
  const nr = /^(.*)_schaere(\d+)$/.exec(def.id), pick0 = nr ? (hashId(nr[1]) >>> 4) + +nr[2] * 3 : hashId(def.id + 'mark') >>> 4;
  const kind = pool[pick0 % pool.length];
  // Abstand zu Plätzen und Wegen je Rasterstelle: für alle Landmarken nur einmal gerechnet
  const calmAt = new Map<number, number>(), nAll = big ? 60 : 36;
  const calmOf = (i: number, j: number, strand: boolean, x: number, z: number) => { const q = (strand ? 1000 : 0) + i * 10 + j; let c = calmAt.get(q); if (c === undefined) { c = calmDist(plan, x, z); calmAt.set(q, c); } return c; };
  const placeMark = (k: MarkKind, prefer: 'gipfel' | 'kueste' | 'strand'): boolean => {
    const R = markR(k, r);
    let best: Mark | null = null, bs = -Infinity;
    const nA = nAll;
    for (let i = 0; i < nA; i++) for (let j = 0; j < 9; j++) {
      const a = (i / nA) * TAU, e = E(a), d = prefer === 'strand' ? e * (0.8 + j * 0.02) : e * (0.05 + j * 0.095);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const edge = e - d;
      if (prefer !== 'strand' && edge < R + 5) continue;
      if (calmOf(i, j, prefer === 'strand', x, z) < R * (prefer === 'strand' ? 0.8 : 0.72)) continue;
      if (plan.lagoon && Math.hypot(x - plan.lagoon.x, z - plan.lagoon.z) < plan.lagoon.r + R) continue;
      if (plan.marks.some((m) => Math.hypot(m.x - x, m.z - z) < m.r + R + (big ? 40 : 6))) continue;
      const cliff = plan.cliffs.some((q) => Math.abs(wrap(a - q.a)) < q.w);
      if (prefer === 'strand' && cliff) continue;
      let top = 0, crater = false;
      for (const m of plan.massifs) {
        const t = Math.hypot(m.x - x, m.z - z) / m.r;
        if (t < 1) top += m.h * (1 - t * t);
        if (m.kind === 'kegel' && t < 0.75) crater = true;
        if (m.kind === 'ring') crater = Math.hypot(x, z) < (m.r0 ?? 0) + R + 2;
      }
      if (crater) continue;
      const s = (prefer === 'gipfel' ? top * 1.4 : prefer === 'kueste' ? (cliff ? 14 : 0) - edge * 0.35 + top * 0.5 : 6) + rnd() * 2 - Math.max(0, R + 7 - edge) * 1.5;
      if (s > bs) { bs = s; best = { kind: k, x, z, r: R, yaw: Math.atan2(start.x - x, start.z - z) }; }
    }
    if (!best) return false;
    plan.marks.push(best);
    return true;
  };
  const preferOf = (k: MarkKind): 'gipfel' | 'kueste' | 'strand' => (k === 'wrack' ? 'strand' : k === 'leuchtturm' || k === 'bastion' || k === 'zollturm' || (k === 'leuchtfeuer' && arch !== 'vulkan') ? 'kueste' : 'gipfel');
  if (arch === 'licht' || (def.skerry && def.kind === 'lighthouse')) plan.marks.push({ kind: 'leuchtturm', x: 0, z: 0, r: MARK_R.leuchtturm, yaw: Math.atan2(start.x, start.z) });
  else if (def.kind === 'ruin' && !site) placeMark(kind === 'tempel' ? 'turmruine' : kind, 'gipfel');
  else if (!placeMark(kind, preferOf(kind))) { for (const k of ['leuchtfeuer', 'mast'] as MarkKind[]) if (placeMark(k, 'gipfel')) break; }
  // Vulkan-Bastion: das Signalfeuer hoch am Berg, das Eisenfort unten am Wasser
  if (arch === 'vulkan' && r > 70) for (const k of ['leuchtfeuer', 'eisenfort'] as MarkKind[]) if (!plan.marks.some((m) => m.kind === k)) placeMark(k, k === 'eisenfort' ? 'kueste' : 'gipfel');
  // große Inseln tragen mehrere Landmarken in verschiedenen Himmelsrichtungen
  if (r > 130) for (let i = 1; i < (big ? 4 : 2); i++) { const k = pool[(pick0 + i) % pool.length]; placeMark(k, preferOf(k)); }
  // ein Wrack am Strand (Schatzinseln, Lager, Ruinen und jede dritte übrige)
  if (!plan.marks.some((m) => m.kind === 'wrack') && r > 30 && (def.kind === 'treasure' || def.kind === 'ruin' || (seed >>> 5) % 5 === 0)) placeMark('wrack', 'strand');
  // ---------- Brandungsfelsen vor den Klippen ----------
  const shelf = shelfOf(r);
  for (const c of plan.cliffs) {
    const n = 1 + Math.floor(rnd() * (r < 60 ? 1.6 : 2.4));
    for (let i = 0; i < n; i++) {
      const a = c.a + (rnd() * 2 - 1) * c.w * 0.85, e = E(a), d = e + Math.min(12, e * shelf * 0.62) * (0.35 + rnd() * 0.6);
      const roll = rnd();
      const k: SeaRock['kind'] = rock === 'basalt' ? (roll < 0.45 ? 'basalt_a' : roll < 0.7 ? 'basalt_c' : 'felsnadel_a') : roll < 0.3 && r > 44 ? 'felsnadel_b' : roll < 0.62 ? 'felsnadel_a' : roll < 0.85 ? 'brocken_b' : 'brocken_a';
      const s = (0.62 + rnd() * 0.4) * Math.min(1, 0.55 + r / 130);
      if (plan.seaRocks.some((q) => Math.hypot(q.x - Math.cos(a) * d, q.z - Math.sin(a) * d) < 9)) continue;
      plan.seaRocks.push({ kind: k, x: Math.cos(a) * d, z: Math.sin(a) * d, yaw: rnd() * TAU, s, y: -1.6 * s });
    }
  }
  // ein natürlicher Felsbogen an der längsten Klippe (jede zweite Kalkstein-Insel ab mittlerer Größe)
  if (rock === 'kalk' && r > 40 && plan.cliffs.length && (seed >>> 7) % 2 === 0) {
    const c = plan.cliffs.reduce((m, q) => (q.w * E(q.a) > m.w * E(m.a) ? q : m));
    const a = c.a + c.w * (rnd() < 0.5 ? -0.7 : 0.7), e = E(a), d = e + 2, s = Math.min(1, 0.62 + r / 300);
    plan.seaRocks = plan.seaRocks.filter((q) => Math.hypot(q.x - Math.cos(a) * d, q.z - Math.sin(a) * d) > 17);
    // der Bogen läuft vom Klippenfuß ins Meer: seine Länge (x) zeigt nach außen
    plan.seaRocks.push({ kind: 'felsbogen', x: Math.cos(a) * d, z: Math.sin(a) * d, yaw: -a, s, y: -1.2 });
  }
  return plan;
}
