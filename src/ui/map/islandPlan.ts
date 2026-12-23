// 6.0 – Vermessung einer Insel für ihre Detailkarte (rein, ohne DOM und ohne three.js): liest die ECHTE Geometrie der Welt – Küstenlinie, Laufhöhe,
// Hindernisse, Stege, Wege, Spalten – und macht daraus einen Plan aus Vielecken und Linien in Inselkoordinaten (Meter ab Inselmitte, +z = Norden,
// −x = Osten wie überall im Spiel). Der Plan ist die einzige Quelle für Zeichnung, Beschriftung und Zielpunkte der Karte; `tests/mapPlanAccuracy.test.ts` vergleicht ihn mit den Kollidern der Welt.
import type { IslandDef } from '../../data/regions';
import type { SiteDef, StructureType } from '../../data/settlements';
import type { Blocker, WalkIsland } from '../../world/islandGround';
import { coastK } from '../../world/islandGround';
import { polyLength, riftHalf, riftNeck } from '../../world/riftMath';
import { BANK_STEP, bankAt } from './ink';
import { siteFrame, stegLength, stegPlacement } from '../../world/islandBlueprint';
import { ANKER_GATE, ANKER_LANES, ANKER_MARKET_1B, ANKER_PIER_1E, ANKER_QUAY, ANKER_REEF, ANKER_SPOTS, ANKER_TERRACES, ANKER_WALL, ANKER_WALL_REAR, ankerLotSteps, hauptFrame, lotPoly, type LotKind } from '../../data/ankerIsland';

const RAD = Math.PI / 180;

/** Art eines gezeichneten Baus (bestimmt Dachfarbe und Zeichnung) */
export type BuildKind = 'haus' | 'huette' | 'taverne' | 'schmiede' | 'kirche' | 'lager' | 'amt' | 'palast' | 'turm' | 'leuchtturm' | 'festung' | 'tor' | 'markt' | 'kran' | 'halle' | 'ruine' | 'statue' | 'brunnen' | 'boot' | 'bau';
export interface PlanBuilding { poly: number[]; kind: BuildKind; /** runder Bau: Radius (Vieleck nähert ihn an) */ round?: number; /** Grundriss aus dem Stadtplan: nie vergrößert zeichnen (Häuser stehen Wand an Wand) */ big?: boolean }
export interface PlanPath { pts: number[]; hw: number; kind: 'strasse' | 'pfad' | 'treppe' }
export interface PlanWall { pts: number[]; hw: number; low: boolean }
export interface PlanRift {
  kind: 'kanal' | 'lava' | 'kluft' | 'sund'; w: number; pts: number[]; cross: number[]; name?: string;
  /** Uferlinie wie im Inselbau (`riftHalf`): halbe Breite rechts und links der Laufrichtung alle `BANK_STEP` Meter; fehlt sie, ist die Spalte überall `w` breit */
  bank?: number[];
  /** Breite unter den Brücken, breite Brücken der Kaiser-Inseln */ neck?: number; wide?: boolean;
}
export type PlaceKind = 'viertel' | 'ort' | 'bezirk' | 'wahrzeichen';
/** Beschrifteter Ort des Plans; `rank` 3 = immer, 1 = erst beim Heranzoomen */
export interface PlanPlace { id: string; x: number; z: number; label: string; kind: PlaceKind; rank: 1 | 2 | 3 }

export interface IslandPlan {
  id: string;
  name: string;
  /** Unterzeile der Kartusche */
  sub: string;
  r: number;
  /** halbe Kantenlänge des vermessenen Bereichs (Insel samt Stegen und Vorfeld) */
  R: number;
  /** Blattmitte und halbe Ausdehnung (Küste samt Stegen), Inselkoordinaten */
  box: { x: number; z: number; hx: number; hz: number };
  coast: Float32Array;
  /** Höhenraster (Meter über dem Meer; −99 = offenes Wasser), `n`² Werte, Zeile 0 = Norden, Spalte 0 = Westen (wie auf der Karte: oben links) */
  n: number;
  h: Float32Array;
  /** Bewuchs je Rasterzelle (0 Sand … 255 Wiese) */
  cover: Uint8Array;
  maxH: number;
  /** Höhenlinien: Stufe (m), jede fünfte ist eine Zähllinie */
  contours: { y: number; major: boolean; lines: Float32Array[] }[];
  /** Schraffen (x0, z0, x1, z1, Stärke 0 … 1): kurze Striche in Fallrichtung an steilen Hängen */
  hach: Float32Array;
  buildings: PlanBuilding[];
  plazas: number[][];
  paths: PlanPath[];
  walls: PlanWall[];
  /** Stege: ax, az, bx, bz, halbe Breite */
  piers: number[][];
  quay: number[] | null;
  reef: number[] | null;
  rifts: PlanRift[];
  /** Bäume und Felsen: x, z, Radius */
  trees: number[];
  rocks: number[];
  /** Klippen und Felswände als Umriss: erst die eine Längsseite von links nach rechts, dann die andere zurück (Punkt k liegt Punkt n − 1 − k gegenüber) */
  crags: number[][];
  /** Lavaströme, Glutseen (`lake`) und schmale Glutspalten: Linienzug und halbe Breite */
  lava: { pts: number[]; w: number; pool: boolean; lake: boolean }[];
  places: PlanPlace[];
  /** false = nie betreten: Bauten einer unbesiedelten Insel sind noch nicht vermessen */
  surveyed: boolean;
  /** Farbwelt des Landes */
  tone: 'gruen' | 'sand' | 'vulkan' | 'nord' | 'kreide' | 'jade';
}

/** Alles, was die Vermessung von der Welt braucht */
export interface PlanSource {
  def: Pick<IslandDef, 'id' | 'name' | 'x' | 'z' | 'r' | 'kind' | 'site' | 'biome'> & { mega?: boolean };
  sub?: string;
  walk: Pick<WalkIsland, 'x' | 'z' | 'r' | 'coast' | 'shelf' | 'blockers' | 'lava' | 'turf' | 'trails'>;
  /** Laufhöhe in Weltkoordinaten (−∞ = Wasser), ohne Einebnungen unter Häusern */
  height: (x: number, z: number) => number;
  /** Bauten stehen (die Insel war mindestens einmal aufgebaut) */
  built: boolean;
  site?: SiteDef | null;
  piers: readonly { ax: number; az: number; bx: number; bz: number; hw?: number }[];
  rifts?: readonly { kind: PlanRift['kind']; w: number; pts: readonly (readonly [number, number])[]; cross: readonly (readonly [number, number])[]; name?: string }[];
  /** Kampf-Bezirke großer Inseln */
  districts?: readonly { id: string; name: string; at: readonly [number, number] }[];
  /** zusätzliche Mauern und Bauten (Raid-Festung), Inselkoordinaten */
  extraWalls?: readonly PlanWall[];
  extraPlaces?: readonly PlanPlace[];
  tone?: IslandPlan['tone'];
  /** Anteil des Küstenradius, bis zu dem Wiese wächst (Vorgabe 0,86) */
  grass?: number;
}

// ---------- Grundrisse der Bauwerke (gleiche Maße wie die Kollider in world/architecture.ts) ----------

interface Foot { boxes?: readonly (readonly [number, number, number?, number?])[]; circles?: readonly (readonly [number, number?, number?])[]; kind: BuildKind }
export const FOOT: Partial<Record<StructureType, Foot>> = {
  holzhuette: { boxes: [[5.7, 4.3]], kind: 'huette' },
  stelzenhuette: { boxes: [[5.9, 6, 0, 0.5]], kind: 'huette' },
  steinhaus: { boxes: [[6.9, 5.3]], kind: 'haus' },
  gasthaus: { boxes: [[9.8, 6.8]], kind: 'taverne' },
  scheune: { boxes: [[8.3, 6.3]], kind: 'lager' },
  wachturm: { boxes: [[3.5, 3.5]], kind: 'turm' },
  steinturm: { circles: [[3.13]], kind: 'turm' },
  fachwerkhaus: { boxes: [[6.8, 5.6]], kind: 'haus' },
  kolonialhaus: { boxes: [[7.6, 6.2]], kind: 'amt' },
  lagerhaus: { boxes: [[10.8, 7.4], [4.2, 2.4, 3.2, 4.8]], kind: 'lager' },
  kapelle: { boxes: [[7.1, 10.3], [3.3, 3.2, 0, 6.4]], kind: 'kirche' },
  marktstand: { boxes: [[3.5, 2.5, 0, 0.1]], kind: 'markt' },
  kran: { boxes: [[3.8, 3.8]], kind: 'kran' },
  zinnenturm: { circles: [[3.5]], kind: 'turm' },
  zinnenmauer: { boxes: [[6.1, 2.2]], kind: 'festung' },
  torhaus: { boxes: [[4.9, 6.8, -5.2, 0], [4.9, 6.8, 5.2, 0]], kind: 'tor' },
  leuchtturm: { circles: [[4.1]], kind: 'leuchtturm' },
  bergfried: { boxes: [[14.2, 14.2]], kind: 'festung' },
  pagode: { boxes: [[13.2, 11.2]], kind: 'halle' },
  statue: { circles: [[1.9]], kind: 'statue' },
  brunnen: { circles: [[1.35]], kind: 'brunnen' },
  boot: { boxes: [[1.7, 4]], kind: 'boot' },
  ruine: { boxes: [[10, 0.9, 0, -4], [0.9, 8, -5, 0], [0.9, 3, 5, -2.5], [2.8, 0.9, -1.2, 4], [2.4, 0.9, 3.8, 4]], kind: 'ruine' },
  ruinenbogen: { circles: [[0.95, -2.6, 0], [0.95, 2.6, 0]], kind: 'ruine' },
  saeulen: { circles: [[0.85, -4.5, 0], [0.85, -1.5, 0], [0.85, 1.5, 0], [0.85, 4.5, 0]], kind: 'ruine' },
};

/** Rechteck (Mitte, Maße, Drehung wie `boxBlocker`) als Vieleck */
export function boxPoly(x: number, z: number, w: number, d: number, yaw: number): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = d / 2, out: number[] = [];
  for (const [lx, lz] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]]) out.push(x + lx * c + lz * s, z - lx * s + lz * c);
  return out;
}
/** Bootsrumpf im Rechteck eines Kolliders: Spiegel am einen, Steven am anderen Ende der langen Seite */
export function hullPoly(x: number, z: number, w: number, d: number, yaw: number): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), long = d >= w, out: number[] = [];
  for (const [u, t] of [[-1, -0.62], [-0.5, -0.94], [0.1, -1], [0.55, -0.74], [0.84, -0.34], [1, 0], [0.84, 0.34], [0.55, 0.74], [0.1, 1], [-0.5, 0.94], [-1, 0.62]]) { const lx = (long ? t : u) * (w / 2), lz = (long ? u : t) * (d / 2); out.push(x + lx * c + lz * s, z - lx * s + lz * c); }
  return out;
}
export function circlePoly(x: number, z: number, r: number, n = 14): number[] {
  const out: number[] = [];
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; out.push(x + Math.cos(a) * r, z + Math.sin(a) * r); }
  return out;
}

export interface SiteItem { t: StructureType; cluster: string; x: number; z: number; yaw: number; len?: number; v?: string }
/** Lage aller Bauten einer Siedlungs-Insel in Inselkoordinaten – dieselbe Rechnung wie `world/settlement.ts` */
export function siteItems(site: SiteDef, r: number, coast: WalkIsland['coast']): SiteItem[] {
  const out: SiteItem[] = [];
  for (const c of site.clusters) {
    const f = siteFrame(c, r, coast), cs = Math.cos(f.phi), sn = Math.sin(f.phi);
    for (const it of c.items) {
      if (it.t === 'steg') { const p = stegPlacement(f, it.x, it.yaw, r, coast); out.push({ t: it.t, cluster: c.name, x: p.x, z: p.z, yaw: p.yaw, len: stegLength(it.len) }); continue; }
      out.push({ t: it.t, cluster: c.name, x: f.cx + it.x * cs + it.z * sn, z: f.cz - it.x * sn + it.z * cs, yaw: f.phi + (it.yaw ?? 0) * RAD, len: it.len, v: it.v });
    }
  }
  return out;
}

// ---------- Höhenlinien (Marching Squares mit Verkettung) ----------

/** Höhenlinien einer Stufe; Rasterwerte `h` (n × n), Ausgabe in Inselkoordinaten über (R, n) */
export function isolines(h: Float32Array, n: number, R: number, y: number): Float32Array[] {
  const cell = (R * 2) / (n - 1);
  // Kantenpunkte: Kennung = 2·(Zeile·n + Spalte) (+0 waagerecht, +1 senkrecht)
  const nextOf = new Map<number, number[]>();
  const link = (a: number, b: number) => { let q = nextOf.get(a); if (!q) nextOf.set(a, (q = [])); q.push(b); q = nextOf.get(b); if (!q) nextOf.set(b, (q = [])); q.push(a); };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const o = j * n + i, a = h[o] > y, b = h[o + 1] > y, c = h[o + n + 1] > y, d = h[o + n] > y;
    const m = (a ? 1 : 0) | (b ? 2 : 0) | (c ? 4 : 0) | (d ? 8 : 0);
    if (m === 0 || m === 15) continue;
    const T = o * 2, L = o * 2 + 1, B = (o + n) * 2, Rr = (o + 1) * 2 + 1;
    switch (m) {
      case 1: case 14: link(L, T); break;
      case 2: case 13: link(T, Rr); break;
      case 3: case 12: link(L, Rr); break;
      case 4: case 11: link(Rr, B); break;
      case 6: case 9: link(T, B); break;
      case 7: case 8: link(L, B); break;
      case 5: link(L, T); link(Rr, B); break;
      case 10: link(T, Rr); link(L, B); break;
    }
  }
  const at = (e: number, out: number[]) => {
    const o = e >> 1, i = o % n, j = (o / n) | 0, ha = h[o];
    if (e & 1) { const t = (y - ha) / (h[o + n] - ha || 1e-6); out.push(R - i * cell, R - (j + Math.max(0, Math.min(1, t))) * cell); } else { const t = (y - ha) / (h[o + 1] - ha || 1e-6); out.push(R - (i + Math.max(0, Math.min(1, t))) * cell, R - j * cell); }
  };
  const seen = new Set<number>(), lines: Float32Array[] = [];
  const walk = (start: number) => {
    const chain = [start]; seen.add(start);
    for (let dir = 0; dir < 2; dir++) {
      let cur = start;
      for (;;) {
        const q = nextOf.get(cur)!;
        let nx = -1;
        for (const e of q) if (!seen.has(e)) { nx = e; break; }
        if (nx < 0) break;
        seen.add(nx); if (dir === 0) chain.push(nx); else chain.unshift(nx); cur = nx;
      }
      if ((nextOf.get(start)!.length < 2)) break;
    }
    const closed = chain.length > 2 && nextOf.get(chain[0])!.includes(chain[chain.length - 1]);
    if (chain.length < 6) return;
    const out: number[] = [];
    for (const e of chain) at(e, out);
    if (closed) out.push(out[0], out[1]);
    lines.push(smoothLine(out, closed));
  };
  // offene Linien zuerst an ihren Enden beginnen
  for (const [e, q] of nextOf) if (q.length === 1 && !seen.has(e)) walk(e);
  for (const e of nextOf.keys()) if (!seen.has(e)) walk(e);
  return lines;
}
/** eine Runde Ecken schneiden (Chaikin): runde, gestochene Linien statt Rastertreppen */
function smoothLine(p: number[], closed: boolean): Float32Array {
  const n = p.length / 2, out: number[] = [];
  if (!closed) out.push(p[0], p[1]);
  for (let i = 0; i < n - 1; i++) {
    const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[i * 2 + 2], by = p[i * 2 + 3];
    out.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
  }
  if (closed) out.push(out[0], out[1]); else out.push(p[n * 2 - 2], p[n * 2 - 1]);
  return Float32Array.from(out);
}

const LOT_KIND: Record<LotKind, BuildKind> = {
  haus: 'haus', kontor: 'amt', palast: 'palast', kaserne: 'festung', kloster: 'kirche', huette: 'huette', lager: 'lager', taverne: 'taverne', schmiede: 'schmiede', kathedrale: 'kirche', hafenamt: 'amt', turm: 'turm', bastion: 'festung',
};

const flatP = (P: readonly (readonly number[])[]): number[] => { const o: number[] = []; for (const q of P) o.push(q[0], q[1]); return o; };

/** Höhenstufen: rund acht bis zwölf Linien, immer glatte Zahlen */
export function contourStep(maxH: number): number { for (const s of [0.5, 1, 2, 2.5, 5, 10, 20]) if (maxH / s <= 11) return s; return 25; }

/** Umriss, Stege und Blattkasten: billig genug für sofort (die Insel-Vorschau braucht ihre Lage, bevor der Plan vermessen ist) */
export function planOutline(src: Pick<PlanSource, 'def' | 'walk' | 'piers'>): Pick<IslandPlan, 'coast' | 'piers' | 'box' | 'R'> {
  const { def, walk } = src;
  const lut = !!(walk.coast as { lut?: Float32Array }).lut;
  const N = lut ? 420 : Math.min(260, Math.max(96, Math.round(def.r * 1.1)));
  const coast = new Float32Array(N * 2);
  let maxR = 0;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, e = walk.r * coastK(walk.coast, a);
    coast[k * 2] = Math.cos(a) * e; coast[k * 2 + 1] = Math.sin(a) * e;
    maxR = Math.max(maxR, e);
  }
  let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity;
  const grow = (x: number, z: number) => { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (z < bz0) bz0 = z; if (z > bz1) bz1 = z; };
  for (let k = 0; k < N; k++) grow(coast[k * 2], coast[k * 2 + 1]);
  const piers: number[][] = [];
  let reach = maxR;
  for (const p of src.piers) {
    const q = [p.ax - def.x, p.az - def.z, p.bx - def.x, p.bz - def.z, p.hw ?? 1.5];
    if (Math.max(Math.hypot(q[0], q[1]), Math.hypot(q[2], q[3])) > walk.r * 3) continue;
    piers.push(q); grow(q[2], q[3]); reach = Math.max(reach, Math.max(Math.abs(q[2]), Math.abs(q[3])) + 12);
  }
  const R = Math.max(reach * 1.06, maxR * 1.12, 50);
  return { coast, piers, R, box: { x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2, hx: (bx1 - bx0) / 2, hz: (bz1 - bz0) / 2 } };
}

/** Vermessung in Häppchen (jeder Schritt deutlich unter 3 ms), Ergebnis ist der fertige Plan */
export function* planSteps(src: PlanSource): Generator<void, IslandPlan> {
  const { def, walk } = src, anker = def.kind === 'town', { coast, piers, R, box } = planOutline(src);
  yield;
  // Höhenraster
  const n = Math.max(72, Math.min(168, Math.round((R * 2) / 3)));
  const cell = (R * 2) / (n - 1);
  const h = new Float32Array(n * n), cover = new Uint8Array(n * n), grass = src.grass ?? src.site?.grass ?? 0.86;
  let maxH = 0;
  // Steht die Insel, zeichnet die Karte ihre echten Wiesen, Strände und kahlen Stellen; sonst einen Grasrand nach dem Abstand zur Küste
  const T = anker ? undefined : walk.turf, turfAt = (x: number, z: number): number => {
    const m = T!.n - 1, u = Math.max(0, Math.min(m - 1e-6, (x - T!.x0) / T!.cell)), v = Math.max(0, Math.min(m - 1e-6, (z - T!.x0) / T!.cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * T!.n + i, V = T!.v;
    return (V[o] * (1 - a) + V[o + 1] * a) * (1 - b) + (V[o + T!.n] * (1 - a) + V[o + T!.n + 1] * a) * b;
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = R - i * cell, z = R - j * cell, y = src.height(def.x + x, def.z + z);
      const v = Number.isFinite(y) ? y : -99;
      h[j * n + i] = v;
      if (v > maxH) maxH = v;
      if (v > 0) {
        // Wiese: bis zum Bewuchs-Rand der Insel, mit unruhiger Kante; Ankerglück nach der Höhe über dem Strand
        const q = anker ? (v - 1.75) / 0.7 : T ? (turfAt(x, z) + 6) / 26 : (grass - Math.hypot(x, z) / Math.max(1, walk.r * coastK(walk.coast, Math.atan2(z, x))) + Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * 0.014 + Math.sin(z * 0.17 + x * 0.05) * 0.012) / 0.035;
        cover[j * n + i] = q <= 0 ? 0 : q >= 1 ? 255 : q * 255;
      }
    }
    yield;
  }
  // Höhenlinien: auf dem Land, aus einem leicht geglätteten Raster (Bodenwellen der Laufhöhe wären nur Zittern); Wasser liegt knapp unter dem Strand
  const land = new Float32Array(h.length), soft = new Float32Array(h.length);
  for (let k = 0; k < h.length; k++) land[k] = h[k] < 0.2 ? 0.2 : h[k];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, l = i ? o - 1 : o, r = i < n - 1 ? o + 1 : o, t = j ? o - n : o, b = j < n - 1 ? o + n : o;
    soft[o] = land[o] * 0.4 + (land[l] + land[r] + land[t] + land[b]) * 0.15;
  }
  yield;
  const step = contourStep(maxH), contours: IslandPlan['contours'] = [];
  for (let y = Math.ceil(2.6 / step) * step; y < maxH; y += step) {
    const lines = isolines(soft, n, R, y);
    if (lines.length) contours.push({ y, major: Math.round(y / step) % 4 === 0, lines });
    yield;
  }
  // Schraffen in Fallrichtung
  const ha: number[] = [];
  const st = Math.max(1, Math.round(4.2 / cell));
  for (let j = st; j < n - st; j += st) {
    for (let i = st; i < n - st; i += st) {
      const jx = ((i * 7 + j * 13) % 5) * 0.2 - 0.4, jz = ((i * 11 + j * 5) % 5) * 0.2 - 0.4;
      const o = j * n + i;
      if (land[o] < 1) continue;
      const gx = (land[o + 1] - land[o - 1]) / (2 * cell), gz = (land[o + n] - land[o - n]) / (2 * cell), s = Math.hypot(gx, gz);
      if (s < 0.34 || h[o - 1] < 0 || h[o + 1] < 0 || h[o - n] < 0 || h[o + n] < 0) continue;
      // Spalte wächst nach −x, Zeile nach −z: Fallrichtung in der Welt = (gx, gz)
      const l = Math.min(5.4, 2.2 + s * 3.2), k = Math.min(1, (s - 0.3) / 1.1), x = R - (i + jx) * cell, z = R - (j + jz) * cell;
      ha.push(x, z, x + (gx / s) * l, z + (gz / s) * l, k);
    }
    if (j % (st * 8) === 0) yield;
  }
  yield;
  const plan: IslandPlan = {
    id: def.id, name: def.name, sub: src.sub ?? '', r: def.r, R, box, coast, n, h, cover, maxH, contours, hach: Float32Array.from(ha),
    buildings: [], plazas: [], paths: [], walls: [], piers, quay: null, reef: null, rifts: [], trees: [], rocks: [], crags: [], lava: [], places: [],
    surveyed: src.built || !!def.site || anker, tone: src.tone ?? 'gruen',
  };
  (src.rifts ?? []).forEach((f, i) => {
    // gewachsene Ufer, Engstellen an den Brücken und spitze Enden rechnet dieselbe Funktion wie beim Aushub
    const d = src.site?.rifts?.[i], r: PlanRift = { kind: f.kind, w: f.w, pts: flatP(f.pts), cross: flatP(f.cross), name: f.name };
    if (d?.form) { const L = polyLength(d.pts), n = Math.max(1, Math.ceil(L / BANK_STEP)); r.bank = []; for (let k = 0; k <= n; k++) { const s = Math.min(L, k * BANK_STEP); r.bank.push(riftHalf(d, s, L, -1), riftHalf(d, s, L, 1)); } r.neck = riftNeck(d); }
    if (d?.wide) r.wide = true;
    plan.rifts.push(r);
  });
  for (const f of walk.lava ?? []) { const [ax, az] = f.pts[0], [bx, bz] = f.pts[f.pts.length - 1]; plan.lava.push({ pts: flatP(f.pts), w: f.w, pool: !!f.pool, lake: f.pts.length > 6 && Math.hypot(ax - bx, az - bz) < 0.5 }); }
  // ---- Bauten ----
  const taken: { x: number; z: number; r: number }[] = [];
  const add = (poly: number[], kind: BuildKind, x: number, z: number, r: number, round?: number) => { plan.buildings.push({ poly, kind, round, big: anker }); taken.push({ x, z, r }); };
  /** Kollider von Bauten und Mauern nach 4-m-Feldern (Kaiser-Inseln haben 20 000 Kollider und 900 Bauteile: nie alle gegen alle) */
  const cells = new Map<number, Blocker[]>(), cellOf = (x: number, z: number) => Math.floor(x / 4) * 8192 + Math.floor(z / 4);
  if (src.site && src.built && !anker) for (let k = 0; k < walk.blockers.length; k++) {
    const b = walk.blockers[k];
    if (!b.part || !NATURE.test(b.part)) { const at = cellOf(b.x - def.x, b.z - def.z), l = cells.get(at); if (l) l.push(b); else cells.set(at, [b]); }
    if (k % 3000 === 2999) yield;
  }
  /** Kollider eines Baus, dessen Mitte hier steht (der größte, wenn mehrere); Fels, Bäume und Kisten zählen nicht, Mauern nur auf Wunsch */
  const standing = (x: number, z: number, tol: number, wall = false): Blocker | null => {
    let hit: Blocker | null = null;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const b of cells.get(cellOf(x + i * 4, z + j * 4)) ?? [])
      if (Math.abs(b.x - def.x - x) < tol && Math.abs(b.z - def.z - z) < tol && (!hit || b.r > hit.r) && (!b.part || partKind(b.part) !== null || (wall && WALL.some(([q]) => q.test(b.part!))))) hit = b;
    return hit;
  };
  if (!anker) for (const t of walk.trails ?? []) for (const pts of dryRuns(plan, t)) plan.paths.push({ pts, hw: 1.1, kind: 'pfad' });
  if (anker) yield* ankerPlan(plan, add);
  else if (src.site) {
    for (const rd of src.site.roads) plan.paths.push({ pts: flatP(rd.pts), hw: rd.w / 2, kind: rd.w < 2 ? 'pfad' : 'strasse' });
    const first = new Map<string, { x: number; z: number; n: number }>();
    for (const it of siteItems(src.site, walk.r, walk.coast)) {
      if (it.t === 'steg') continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      const at = (ox: number, oz: number): [number, number] => [it.x + ox * c + oz * s, it.z - ox * s + oz * c];
      if (it.t === 'zaun' || it.t === 'mauer') {
        if (src.built) continue; // steht die Insel, zeichnen ihn die Kollider
        const L = (it.len ?? 8) / 2, [ax, az] = at(-L, 0), [bx, bz] = at(L, 0);
        plan.walls.push({ pts: [ax, az, bx, bz], hw: it.t === 'mauer' ? 0.4 : 0.15, low: true });
        taken.push({ x: it.x, z: it.z, r: 1 });
        continue;
      }
      if (it.t === 'feld') continue;
      const f = FOOT[it.t];
      if (!f) continue; // ohne hinterlegten Grundriss zeichnet ihn sein Kollider
      const g = first.get(it.cluster);
      if (g) { g.x += it.x; g.z += it.z; g.n++; } else first.set(it.cluster, { x: it.x, z: it.z, n: 1 });
      if (it.t === 'zinnenmauer' && (!src.built || standing(it.x, it.z, 0.6, true))) { const [ax, az] = at(-3.05, 0), [bx, bz] = at(3.05, 0); plan.walls.push({ pts: [ax, az, bx, bz], hw: 1.1, low: false }); taken.push({ x: it.x, z: it.z, r: 1.5 }); continue; }
      // Steht die Insel schon, gilt je Bauteil sein Kollider: Lage, Größe und Drehung kommen von ihm, nur die Art aus der Siedlung. Fehlt er dort, hat der
      // Inselbau etwas anderes hingestellt – das zeichnen unten die Kollider selbst.
      const part = (x: number, z: number, w: number, d: number, round: boolean) => {
        const b = src.built ? standing(x, z, 0.6) : null;
        if (src.built && !b) return;
        // was da steht, geht vor (Pagode statt Kapelle); nur bei schlichten Häusern sagt die Siedlung, wozu sie dienen (Taverne, Amt)
        const own = b?.part ? partKind(b.part) : null, kind = own && own !== 'haus' && own !== 'huette' && own !== 'amt' ? own : f.kind;
        if (b?.hw !== undefined && b.hd !== undefined) add(boxPoly(b.x - def.x, b.z - def.z, b.hw * 2, b.hd * 2, b.yaw ?? 0), kind, b.x - def.x, b.z - def.z, Math.min(b.hw, b.hd) + 0.4);
        else if (b) add(circlePoly(b.x - def.x, b.z - def.z, b.r), kind, b.x - def.x, b.z - def.z, b.r, b.r);
        else if (round) add(circlePoly(x, z, w), kind, x, z, w, w);
        else add(boxPoly(x, z, w, d, it.yaw), kind, x, z, Math.min(w, d) / 2 + 0.4);
      };
      for (const [w, d, ox = 0, oz = 0] of f.boxes ?? []) { const [x, z] = at(ox, oz); part(x, z, w, d, false); }
      for (const [cr, ox = 0, oz = 0] of f.circles ?? []) { const [x, z] = at(ox, oz); part(x, z, cr, cr, true); }
      if (it.t === 'leuchtturm') plan.places.push({ id: 'leuchtturm', x: it.x, z: it.z, label: 'Leuchtturm', kind: 'wahrzeichen', rank: 2 });
      if (it.t === 'statue') plan.places.push({ id: 'statue', x: it.x, z: it.z, label: 'Standbild', kind: 'wahrzeichen', rank: 1 });
    }
    for (const c of src.site.clusters) { const g = first.get(c.name); if (!g || g.n < 2) continue;
      // zwei gleichnamige Nachbarn („Batterie“ links und rechts des Hangs) tragen gemeinsam einen Namen
      const label = ownName(c.name, def.name), x = g.x / g.n, z = g.z / g.n, twin = plan.places.find((q) => q.kind === 'viertel' && q.label === label && Math.hypot(q.x - x, q.z - z) < 120);
      if (twin) { twin.x = (twin.x + x) / 2; twin.z = (twin.z + z) / 2; } else plan.places.push({ id: `c:${c.name}`, x, z, label, kind: 'viertel', rank: 2 });
    }
  }
  yield;
  // ---- alles Übrige aus den Kollidern der Welt ----
  if (src.built) {
    // gestufte Bauten (Pagode, Turm) sind mehrere Kollider über derselben Mitte: gezeichnet wird ihr größter Grundriss
    const spot = (b: Blocker) => `${Math.round(b.x * 5)}|${Math.round(b.z * 5)}`, area = (b: Blocker) => (b.hw !== undefined && b.hd !== undefined ? 4 * b.hw * b.hd : 0), widest = new Map<string, Blocker>(), STEP = 2.4;
    if (!anker) for (const b of walk.blockers) if (area(b) > STEP) { const at = spot(b), o = widest.get(at); if (!o || area(b) > area(o)) widest.set(at, b); }
    yield;
    for (let k = 0; k < walk.blockers.length; k++) {
      const b = walk.blockers[k];
      if (inRift(plan, b.x - def.x, b.z - def.z)) continue; // Ufersperren der Spalten
      if (area(b) > STEP && (widest.get(spot(b)) ?? b) !== b) continue;
      if (b.part) k += fromPart(plan, walk.blockers, k, def.x, def.z, taken);
      else fromBlocker(plan, b, b.x - def.x, b.z - def.z, taken, anker, src.height(b.x, b.z) > 0.9);
      if (k % 48 === 47) yield;
    }
  }
  if (src.extraWalls) plan.walls.push(...src.extraWalls);
  for (const d of src.districts ?? []) plan.places.push({ id: `b:${d.id}`, x: d.at[0], z: d.at[1], label: d.name, kind: 'bezirk', rank: 3 });
  if (src.extraPlaces) plan.places.push(...src.extraPlaces);
  return plan;
}

/** Liegt ein Hindernis im Band einer Spalte (Kanal, Lava, Kluft)? */
function inRift(plan: IslandPlan, x: number, z: number, pad = 3.4): boolean {
  for (const f of plan.rifts) for (let i = 0, run = 0; i + 3 < f.pts.length; i += 2) {
    const ex = f.pts[i + 2] - f.pts[i], ez = f.pts[i + 3] - f.pts[i + 1], t = Math.max(0, Math.min(1, ((x - f.pts[i]) * ex + (z - f.pts[i + 1]) * ez) / (ex * ex + ez * ez || 1)));
    const off = Math.hypot(x - f.pts[i] - ex * t, z - f.pts[i + 1] - ez * t), l = Math.hypot(ex, ez);
    if (off < f.w * 0.5 + pad && off < bankAt(f, run + l * t, ex * (z - f.pts[i + 1]) - ez * (x - f.pts[i]) > 0 ? 1 : -1) + pad) return true;
    run += l;
  }
  return false;
}
/** Trampelpfad in trockene Stücke geteilt: wo er eine Spalte quert, endet er am Ufer (im Spiel liegt dort Wasser über ihm) */
function dryRuns(plan: IslandPlan, t: readonly (readonly [number, number])[]): number[][] {
  if (t.length < 2) return [];
  const out: number[][] = []; let cur: number[] = [], wet = false;
  for (let i = 0; i < t.length; i++) {
    const [x, z] = t[i], [ax, az] = t[Math.max(0, i - 1)], n = plan.rifts.length ? Math.max(1, Math.ceil(Math.hypot(x - ax, z - az) / 1.5)) : 1;
    for (let k = 1; k <= n; k++) {
      const px = ax + ((x - ax) * k) / n, pz = az + ((z - az) * k) / n;
      if (plan.rifts.length && inRift(plan, px, pz, 0.6)) { wet = true; if (cur.length > 4) out.push(cur); cur = []; } else cur.push(px, pz);
    }
  }
  if (!wet) return [flatP(t)];
  if (cur.length > 4) out.push(cur);
  return out;
}

// ---- Bausteine des Inselbaus (`Blocker.part`): was gezeichnet wird, sagt ihr Name, nicht die Form ihres Kolliders ----
const TREE = /^(kiefer|laubbaum|tanne|totbaum|kokospalme|frangipani|zypresse|dschungelbaum)/;
const CRAG = /^(klippe|basalt|brocken|fels|hoehle|lava_rand)/;
const NATURE = new RegExp(`${TREE.source}|${CRAG.source}`);
/** Mauerwerk und Zäune: Linien, keine Dächer (zweiter Wert: niedrig, ohne Zinnen) */
const WALL: readonly (readonly [RegExp, boolean])[] = [[/^(seemauer|bastion|mauer_ost)/, false], [/^(palisade|trockenmauer|holzzaun)/, true]];
/** Kleinzeug, das auf keiner Karte steht */
const CLUTTER = /^(fass|kiste|karren|laternenmast|poller|kanone|fahnenmast|waffenstaender|anschlagbrett|anker|eisentruhe|treibholz|baumstamm|netzgestell|engel|brueckenkopf|busch|grasbueschel|prunktruhe|tisch|hocker|getreidesaecke)/;
const PART_KIND: readonly (readonly [RegExp, BuildKind])[] = [
  [/_ruine|^ruine|^saeulen|^krypta/, 'ruine'], [/^(strohhuette|blockhuette|zelt|galgen)/, 'huette'], [/^kontor/, 'amt'], [/^kapelle/, 'kirche'], [/^palast/, 'palast'], [/^tenshu/, 'halle'], [/^(zitadelle|domfeste|eisenfort)/, 'festung'],
  [/^pagode/, 'halle'], [/^speicher/, 'lager'], [/^hafenkran/, 'kran'], [/^leuchtturm/, 'leuchtturm'], [/^(mauerturm|turm|zollturm|leuchtfeuer|wachturm|muehle)/, 'turm'], [/^(torburg|seetor|tor_|palisadentor)/, 'tor'],
  [/^denkmal/, 'statue'], [/^brunnen/, 'brunnen'], [/stand$/, 'markt'], [/^(ruderboot|wrack)/, 'boot'],
];
/** Bauart, in der die Karte einen Baustein zeichnet; `null`: kein Bau (Baum, Fels, Mauer, Kleinzeug) */
export function partKind(part: string): BuildKind | null {
  if (NATURE.test(part) || CLUTTER.test(part) || WALL.some(([q]) => q.test(part))) return null;
  for (const [q, k] of PART_KIND) if (q.test(part)) return k;
  return 'haus';
}

/** Umriss um die Kollider-Scheiben eines Felsstücks: an gleichmäßigen Stellen entlang der langen Seite die äußersten Kanten, leicht unregelmäßig wie gebrochener Stein */
function cragOutline(B: readonly Blocker[], k: number, n: number, X: number, Z: number, yaw: number): number[] | null {
  const c = Math.cos(yaw), s = Math.sin(yaw), o = B[k], R: number[] = [];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = k; i < k + n; i++) {
    const b = B[i], dx = b.x - o.x, dz = b.z - o.z, lx = dx * c - dz * s, lz = dx * s + dz * c, hw = b.hw!, hd = b.hd!;
    R.push(lx - hw, lx + hw, lz - hd, lz + hd);
    x0 = Math.min(x0, lx - hw); x1 = Math.max(x1, lx + hw); z0 = Math.min(z0, lz - hd); z1 = Math.max(z1, lz + hd);
  }
  const flip = z1 - z0 > x1 - x0, a0 = flip ? z0 : x0, a1 = flip ? z1 : x1, L = a1 - a0, a = flip ? 2 : 0, q = flip ? 0 : 2;
  if (L < 1.8) return null; // Geröll
  const m = Math.max(3, Math.min(9, Math.round(L / 2.3) + 1)), top: number[] = [], low: number[] = [];
  const out = (u: number, w: number, to: number[]) => { const lx = flip ? w : u, lz = flip ? u : w; to.push(o.x - X + lx * c + lz * s, o.z - Z - lx * s + lz * c); };
  for (let i = 0; i < m; i++) {
    const u = a0 + (L * i) / (m - 1), g = L / (m - 1) / 2;
    let lo = 1e9, hi = -1e9;
    for (let r = 0; r < R.length; r += 4) if (R[r + a] <= u + g * 0.6 && R[r + a + 1] >= u - g * 0.6) { lo = Math.min(lo, R[r + q]); hi = Math.max(hi, R[r + q + 1]); }
    if (lo > hi) { lo = (flip ? x0 : z0) * 0.5; hi = (flip ? x1 : z1) * 0.5; }
    const mid = (lo + hi) / 2, half = ((hi - lo) / 2) * (i === 0 || i === m - 1 ? 0.62 : 1), j = (p: number) => { const v = Math.sin((o.x + i * 5.3) * 12.9898 + (o.z + p) * 78.233) * 43758.5453; return v - Math.floor(v); };
    const du = (i === 0 || i === m - 1 ? 0 : (j(3) - 0.5) * g * 0.9);
    out(u + du, mid - half * (0.8 + 0.32 * j(1)), top); out(u + du * 0.4, mid + half * (0.8 + 0.32 * j(2)), low);
  }
  for (let i = low.length - 2; i >= 0; i -= 2) top.push(low[i], low[i + 1]);
  return top;
}

/** Zeichnet den Baustein an Stelle `k` der Liste. Rückgabe: wie viele der folgenden Kollider mit erledigt sind (Zelt und Holzturm bestehen aus Wänden und Pfosten) */
function fromPart(plan: IslandPlan, B: readonly Blocker[], k: number, X: number, Z: number, taken: readonly { x: number; z: number; r: number }[]): number {
  const b = B[k], part = b.part!, x = b.x - X, z = b.z - Z, box = b.hw !== undefined && b.hd !== undefined, hw = b.hw ?? b.r, hd = b.hd ?? b.r, lo = Math.min(hw, hd), hi = Math.max(hw, hd), yaw = b.yaw ?? 0;
  if (TREE.test(part)) { plan.trees.push(x, z, b.r); return 0; }
  if (CRAG.test(part)) {
    if (!box) { if (hi >= 0.9) plan.rocks.push(x, z, b.r); return 0; }
    // Ein Klippenstück besteht aus vielen Scheiben hintereinander: sie werden EIN Umriss
    let n = 1;
    while (B[k + n]?.part === part && B[k + n].hw !== undefined && Math.abs((B[k + n].yaw ?? 0) - yaw) < 1e-6 && Math.hypot(B[k + n].x - b.x, B[k + n].z - b.z) < 24) n++;
    const poly = cragOutline(B, k, n, X, Z, yaw);
    if (poly) plan.crags.push(poly);
    return n - 1;
  }
  if (CLUTTER.test(part)) return 0;
  const free = (px: number, pz: number) => { for (const t of taken) { const dx = t.x - px, dz = t.z - pz; if (dx * dx + dz * dz < (t.r + 0.35) * (t.r + 0.35)) return false; } return true; };
  for (const [q, low] of WALL) if (q.test(part)) {
    if (!box || hi < (low ? 0.8 : 1.2) || !free(x, z)) return 0;
    const c = Math.cos(yaw), s = Math.sin(yaw), ex = hw >= hd ? c * hi : s * hi, ez = hw >= hd ? -s * hi : c * hi;
    // zweite Reihe eines Wehrgangs (Brüstung auf der Mauer) liegt im Körper der ersten
    if (low || lo > 0.6) plan.walls.push({ pts: [x - ex, z - ez, x + ex, z + ez], hw: Math.min(lo, 2.2), low });
    return 0;
  }
  const kind = partKind(part)!;
  if (part === 'zelt') {
    const o = B[k + 1];
    if (!box || hw > hd || o?.part !== part || o.hw === undefined || o.hd === undefined || o.hw > o.hd) return 0;
    const cx = (b.x + o.x) / 2 - X, cz = (b.z + o.z) / 2 - Z, w = Math.hypot(b.x - o.x, b.z - o.z);
    if (w > 1 && w < 9 && free(cx, cz)) plan.buildings.push({ poly: boxPoly(cx, cz, w + hw * 2, hd * 2, yaw), kind });
    return 1;
  }
  if (part === 'wachturm_holz') {
    let n = 1, cx = x, cz = z;
    if (box) return 0;
    while (n < 4 && B[k + n]?.part === part && B[k + n].hw === undefined && Math.hypot(B[k + n].x - b.x, B[k + n].z - b.z) < 9) { cx += B[k + n].x - X; cz += B[k + n].z - Z; n++; }
    if (n === 4) { cx /= 4; cz /= 4; const r = Math.hypot(x - cx, z - cz); if (free(cx, cz)) plan.buildings.push({ poly: boxPoly(cx, cz, r * 1.42 + 0.8, r * 1.42 + 0.8, Math.atan2(x - cx, z - cz) + Math.PI / 4), kind }); }
    return n - 1;
  }
  if (!free(x, z)) return 0;
  if (box) { if (lo >= (kind === 'ruine' || kind === 'boot' || kind === 'markt' ? 0.35 : 0.8) && lo * hi > (kind === 'ruine' ? 0.9 : 1.1)) plan.buildings.push({ poly: (kind === 'boot' ? hullPoly : boxPoly)(x, z, hw * 2, hd * 2, yaw), kind }); }
  else if (b.r >= 1.3) plan.buildings.push({ poly: circlePoly(x, z, b.r), kind, round: b.r });
  else if (kind === 'ruine' && b.r >= 0.3) plan.rocks.push(x, z, b.r); // Säulen
  return 0;
}

/** Ein Kollider der Welt ohne Namen (Ankerglück, Festungsringe, Brücken) wird nach seiner Form Haus, Mauer, Baum oder Fels – was schon als benannter Bau gezeichnet ist, bleibt weg */
function fromBlocker(plan: IslandPlan, b: Blocker, x: number, z: number, taken: readonly { x: number; z: number; r: number }[], anker: boolean, ashore: boolean): void {
  if (b.low !== undefined && (b.hw === undefined || Math.max(b.hw, b.hd ?? 0) < 1.6)) return; // Fässer, Kisten
  for (const t of taken) { const dx = t.x - x, dz = t.z - z; if (dx * dx + dz * dz < (t.r + 0.35) * (t.r + 0.35)) return; }
  if (b.hw !== undefined && b.hd !== undefined) {
    const lo = Math.min(b.hw, b.hd), hi = Math.max(b.hw, b.hd), yaw = b.yaw ?? 0;
    if (hi < 1.2) return;
    if (lo <= 0.75 || hi / lo > 3.4 || (lo <= 1.4 && hi / lo > 1.45)) {
      if (anker) return; // Mauern, Wangen und Brüstungen der Stadt kommen aus ihren Bauplänen
      const c = Math.cos(yaw), s = Math.sin(yaw), alongX = b.hw >= b.hd, ex = alongX ? c * hi : s * hi, ez = alongX ? -s * hi : c * hi;
      plan.walls.push({ pts: [x - ex, z - ez, x + ex, z + ez], hw: lo, low: b.low !== undefined || lo <= 0.5 });
      return;
    }
    if (anker && lo < 1.6) return;
    if (lo * hi < 2.4) return;
    plan.buildings.push({ poly: boxPoly(x, z, b.hw * 2, b.hd * 2, yaw), kind: anker ? 'bau' : lo > 5.5 ? 'festung' : 'haus' });
    return;
  }
  if (b.r < 0.28) return;
  if (b.top !== undefined && b.r >= 2.2) { if (!anker || b.r > 5) plan.buildings.push({ poly: circlePoly(x, z, b.r), kind: 'turm', round: b.r }); return; }
  if (b.r <= 0.7 && ashore) plan.trees.push(x, z, b.r);
  else plan.rocks.push(x, z, b.r);
}

// ---------- Ankerglück: Stadtplan aus denselben Daten, aus denen die Stadt gebaut wird ----------

function* ankerPlan(plan: IslandPlan, add: (poly: number[], kind: BuildKind, x: number, z: number, r: number, round?: number) => void): Generator<void, void> {
  for (const t of ANKER_TERRACES) plan.plazas.push(flatP(t.poly));
  for (const l of ANKER_LANES) plan.paths.push({ pts: flatP(l.pts), hw: l.hw, kind: l.stairs ? 'treppe' : l.trail ? 'pfad' : 'strasse' });
  for (const l of yield* ankerLotSteps()) add(flatP(lotPoly(l)), LOT_KIND[l.kind], l.x, l.z, Math.min(l.w, l.d) / 2);
  for (const w of [...ANKER_WALL, ANKER_WALL_REAR]) plan.walls.push({ pts: flatP(w), hw: 1.3, low: false });
  const g = ANKER_GATE;
  add(boxPoly(g.x, g.z, 9, 4.6, g.yaw * RAD), 'tor', g.x, g.z, 3);
  // Zollhaus und Rum-Stegbar auf dem Hauptsteg
  const F = hauptFrame(), E = ANKER_PIER_1E;
  for (const [q, kind] of [[E.zoll, 'amt'], [E.bar, 'taverne']] as const) {
    const P = [F.at(q.u0, q.o0), F.at(q.u1, q.o0), F.at(q.u1, q.o1), F.at(q.u0, q.o1)];
    add(flatP(P), kind, (P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2, 3);
  }
  const S = ANKER_SPOTS;
  add(circlePoly(S.brunnen[0], S.brunnen[1], 3.4, 20), 'brunnen', S.brunnen[0], S.brunnen[1], 3.4, 3.4);
  add(boxPoly(S.kran[0], S.kran[1], 3.8, 3.8, 0.3), 'kran', S.kran[0], S.kran[1], 2.4);
  for (const [x, z] of S.stacks) plan.rocks.push(x, z, 5.5);
  plan.quay = flatP(ANKER_QUAY); plan.reef = flatP(ANKER_REEF);
  const P = (id: string, x: number, z: number, label: string, kind: PlaceKind, rank: 1 | 2 | 3) => plan.places.push({ id, x, z, label, kind, rank });
  P('markt', -15, -57, 'Marktplatz', 'viertel', 2);
  P('piratenplatz', -66, -52, 'Piratenplatz', 'viertel', 2);
  P('ostplatz', 64, -49, 'Ostplatz', 'viertel', 2);
  P('sonnenplatz', 24, 11, 'Sonnenplatz', 'viertel', 2);
  P('domplatz', -56, -8, 'Domplatz', 'viertel', 2);
  P('oberstadt', -92, 10, 'Oberstadt', 'viertel', 2);
  P('kap', 98, -146, 'Kap', 'viertel', 1);
  P('kathedrale', -54, 14, 'Kathedrale', 'wahrzeichen', 2);
  P('bastion', 98, -168, 'Kap-Bastion', 'wahrzeichen', 2);
  P('brunnen', S.brunnen[0], S.brunnen[1], 'Löwenbrunnen', 'wahrzeichen', 2);
  P('kristall', S.kristall[0], S.kristall[1], 'Faji-Kristall', 'wahrzeichen', 1);
  P('wrack', S.wrack[0], S.wrack[1], 'Altes Wrack', 'wahrzeichen', 2);
  P('hoehle', S.hoehle[0], S.hoehle[1], 'Schmugglerhöhle', 'wahrzeichen', 2);
  P('pfad', -146, 42, 'Schmugglerpfad', 'viertel', 1);
  P('anschlag', ANKER_MARKET_1B.anschlagbrett[0], ANKER_MARKET_1B.anschlagbrett[1], 'Anschlagbrett', 'ort', 1);
  P('stadttor', g.x, g.z, 'Stadttor', 'ort', 1);
  P('lagune', -118, -84, 'Lagune', 'viertel', 1);
}

/** Ortsname ohne vorangestellten Inselnamen („Kronenklippe · mole“ → „Mole“): der steht schon in der Kartusche */
export function ownName(name: string, island: string): string {
  const s = name.startsWith(island) ? name.slice(island.length).replace(/^[\s·:,-]+/, '') : name;
  return s ? s[0].toUpperCase() + s.slice(1) : name;
}

/** Vermessung am Stück (Tests, kleine Inseln) */
export function makePlan(src: PlanSource): IslandPlan {
  const g = planSteps(src);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
