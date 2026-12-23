// Inseln 6.0 – Aufsteller: setzt Bausätze (`sets600.ts`) und Einzelteile auf das Gelände. Größere Bauten ebnen ihre Standfläche ein, kleine Teile sinken
// so weit ein, dass nirgends Luft unter ihnen bleibt. Die endgültige Höhe steht erst fest, wenn alle Standflächen, Pfade und Plätze der Insel
// eingearbeitet sind – darum merkt sich der Aufsteller die Ankerstelle und rechnet die Höhen in `settle` am Schluss (Bodenkontakt ≤ 2 cm).
import type { GlowPlaced, GlowSpec } from '../../render/glow';
import { boxBlocker, type Blocker, type WalkIsland } from '../islandGround';
import { placeRoof } from '../roofFields';
import FEET_JSON from '../../data/islandFeet.json';
import { KIT, MODEL, boundsOf, roofField600, type PropKind } from './kit600';
import type { Prop600 } from './props600';
import type { HarborAsset } from '../harbor496d';

const RAD = Math.PI / 180;
/** Aufstandsflächen aus den echten Netzen (`tools/islands600/feet.mjs`): Punkte [x, y, z] im Objektraum, an denen die Unterseite aufliegt */
const FEET = FEET_JSON as unknown as Record<string, number[][]>;
/** Meeresboden tiefer als hier zählt nicht (unsichtbar unter dem Wasser) */
export const SEEN_DEPTH = -4;

/** Teil eines Bausatzes (Objektraum des Satzes; y über dem Boden des Satzes) */
export interface Ref600 {
  k: PropKind; x: number; y?: number; z: number; yaw?: number; s?: number; sx?: number; sy?: number; sz?: number; pitch?: number; roll?: number;
  tint?: [number, number, number]; /** Dachton */ roof?: [number, number, number]; spin?: number;
  /** steht für sich auf dem Boden (eigene Höhe an seiner Stelle), Halbmesser der Standfläche */
  own?: number;
  /** kein Kollider aus dem Baustein (Teil liegt oben oder steckt im Bau) */
  free?: boolean;
}
export interface Set600 {
  refs: Ref600[];
  /** Standfläche einebnen: Breite, Tiefe, Versatz x/z; ohne Angabe steht der Satz auf dem tiefsten Punkt seines Umkreises `foot` */
  pad?: [number, number, number, number];
  round?: boolean;
  foot?: number;
  /** zusätzliche Kollider: Kasten (Breite, Tiefe, x, z, Grad) mit Oberkante bzw. Sprunghöhe */
  boxes?: { b: [number, number, number, number, number?]; top?: number; low?: number }[];
  glows?: GlowSpec[];
  fire?: [number, number, number];
  smoke?: [number, number, number];
  /** Fahnen der Besitzer-Macht: Lage der Mastspitze */
  flags?: [x: number, y: number, z: number, big?: number][];
}

export interface Placed600 { x: number; y: number; z: number; yaw: number; set: Set600 }
interface Pending { p: Prop600; ax: number; az: number; foot: number; dy: number; /** steht für sich (nicht Teil eines Stapels) */ alone: boolean; /** steht auf diesem Teil (zweite Kiste) */ on?: Prop600 }

/** Halbmesser des festen Kerns (Stamm, Fels) von Teilen, deren Hülle viel breiter ist */
const CORE: Partial<Record<string, number>> = {
  'h:kokospalme': 0.3, 'h:dschungelbaum': 0.75, 'h:frangipani': 0.28, 'h:farn': 0, 'k:busch_a': 0, 'k:busch_b': 0, 'k:grasbueschel': 0,
  'k:tanne_a': 0.38, 'k:tanne_b': 0.42, 'k:kiefer': 0.4, 'k:zypresse': 0.42, 'k:laubbaum_a': 0.45, 'k:laubbaum_b': 0.45, 'k:totbaum': 0.35, 'k:lava_rand': 0,
};
/** flache Teile ohne Hindernis */
const FLAT = new Set<PropKind>(['h:feuerstelle', 'h:getreidesaecke']);

/** Grundriss des Hauptteils eines Satzes (Hülle des Bausteins bzw. Wände des Hauses): gedrehtes Rechteck */
export interface Plot { x: number; z: number; hw: number; hd: number; c: number; s: number }
export function plotOf(set: Set600, x: number, z: number, yaw: number): Plot {
  const r = set.refs[0], id = r.k.slice(2), m = r.k[0] === 'k' ? KIT[id] : undefined, wall = m ? undefined : MODEL[id as HarborAsset]?.wall, bs = boundsOf(r.k), sx = r.sx ?? r.s ?? 1, sz = r.sz ?? r.s ?? 1;
  const [w, d, ox, oz] = m ? [m.max[0] - m.min[0], m.max[2] - m.min[2], (m.max[0] + m.min[0]) / 2, (m.max[2] + m.min[2]) / 2] : wall ?? [bs.w, bs.d, 0, 0], c = Math.cos(yaw), s = Math.sin(yaw), k = set.round ? 0.82 : 1;
  return { x: x + (ox * sx + r.x) * c + (oz * sz + r.z) * s, z: z - (ox * sx + r.x) * s + (oz * sz + r.z) * c, hw: (w * k * sx) / 2, hd: (d * k * sz) / 2, c, s };
}
/** Eindringtiefe zweier gedrehter Rechtecke (0 = getrennt) */
export const plotOverlap = (a: Plot, b: Plot): number => Math.max(0, -plotGap(a, b));
/** Abstand zweier gedrehter Rechtecke auf der trennenden Achse (m); unter 0: so tief stecken sie ineinander */
export function plotGap(a: Plot, b: Plot): number {
  let m = Infinity;
  for (const [ux, uz] of [[a.c, -a.s], [a.s, a.c], [b.c, -b.s], [b.s, b.c]]) {
    const ra = a.hw * Math.abs(a.c * ux - a.s * uz) + a.hd * Math.abs(a.s * ux + a.c * uz), rb = b.hw * Math.abs(b.c * ux - b.s * uz) + b.hd * Math.abs(b.s * ux + b.c * uz);
    m = Math.min(m, ra + rb - Math.abs((b.x - a.x) * ux + (b.z - a.z) * uz));
  }
  return -m;
}
/** Festungsteile greifen absichtlich ineinander (Mauer in Bastion, Tor in Mauer) */
const FORT = /seemauer|bastion|seetor|mauerturm|palisade|mauer_ost|turm_ost|torburg_ost/;
/** Mauerstücke stehen genau in der Flucht ihres Rings (sie greifen 2,5 m tief ins Gelände) oder gar nicht: ein verschobenes Stück risse die Mauer auf */
const WALL = /seemauer|mauer_ost/;
export const interlock = (a: Set600, b: Set600): boolean => FORT.test(a.refs[0]?.k ?? '') && FORT.test(b.refs[0]?.k ?? '');

/** Häuser haben eine Tür (vorn, +z): davor bleibt ein Schritt frei */
const DOORED = /haus|kontor|huette|kapelle/;
const doorOf = (S: Set600, x: number, z: number, yaw: number): Plot => { const c = Math.cos(yaw), s = Math.sin(yaw), l = S.pad![1] / 2 + 1.1; return { x: x + s * l, z: z + c * l, hw: 0.9, hd: 1.1, c, s }; };

/** Grundriss eines einzelnen Teils (Zaunstück, Kiste) */
const partPlot = (r: { k: PropKind; s?: number; sx?: number; sz?: number }, x: number, z: number, yaw: number, k = 0.8): Plot => { const b = boundsOf(r.k), s = r.s ?? 1; return { x, z, hw: (b.w * k * (r.sx ?? s)) / 2, hd: (b.d * k * (r.sz ?? s)) / 2, c: Math.cos(yaw), s: Math.sin(yaw) }; };
/** Zaun- und Mauerstücke öffnen sich über einer Straße */
const HEDGE = /holzzaun|trockenmauer/;
/** alle Teile eines losen Satzes (Lagerfeuer, Fässer, Heu) neben der Fahrbahn? */
export function looseClear(S: Set600, x: number, z: number, yaw: number, gap: (p: Plot) => number): boolean {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return S.refs.every((r) => HEDGE.test(r.k) || gap(partPlot(r, x + r.x * c + r.z * s, z - r.x * s + r.z * c, yaw + (r.yaw ?? 0))) > 0.35);
}

export interface PlacerHost {
  def: { x: number; z: number; r: number };
  walk: WalkIsland;
  hAt: (x: number, z: number) => number;
  /** liegt die Stelle in einer Spalte (Kanal, Lavagraben)? Dort steht nichts */
  sunk?: (x: number, z: number) => boolean;
  /** Abstand eines Grundrisses zur nächsten Fahrbahn (m); nur während die Siedlung entsteht */
  road?: (p: Plot) => number;
  /** Kollider melden (Weltkoordinaten) */
  block: (b: Blocker) => void;
}

export class Placer600 {
  readonly props: Prop600[] = [];
  readonly placed: Placed600[] = [];
  private pend: Pending[] = [];
  /** Bauteile mit eigenem Fundament auf eingeebneter Fläche (Fußpunkt wird in `settle` geprüft) */
  private based: Prop600[] = [];
  /** Felswände auf fester Höhe: ihr Fuß wird nach dem letzten Erdbau noch einmal geprüft (ein Meeresarm kann daneben entstanden sein) */
  private rooted: Prop600[] = [];
  private lights: { g: GlowPlaced; ax: number; az: number; foot: number; dy: number; gy: number | null }[] = [];
  private hot: { f: { x: number; y: number; z: number }; ax: number; az: number; foot: number; dy: number }[] = [];
  readonly fires: { x: number; y: number; z: number }[] = [];
  readonly smokes: { x: number; y: number; z: number }[] = [];
  readonly glows: GlowPlaced[] = [];
  /** Mastfahnen; `big` = Größe des Tuchs */
  readonly flags: { x: number; y: number; z: number; big: number }[] = [];
  constructor(readonly host: PlacerHost) {}

  /** größte Überschneidung eines Satzes mit schon stehenden Bauten (m) */
  clash(S: Set600, x: number, z: number, yaw: number): number {
    if (!S.pad) return 0;
    const a = plotOf(S, x, z, yaw), R = Math.hypot(a.hw, a.hd), front = DOORED.test(S.refs[0]?.k ?? '') ? doorOf(S, x, z, yaw) : null;
    let m = 0;
    for (const q of this.placed) {
      if (!q.set.pad || Math.abs(q.x - x) + Math.abs(q.z - z) > R + 34 || interlock(S, q.set)) continue;
      const b = plotOf(q.set, q.x, q.z, q.yaw);
      m = Math.max(m, plotOverlap(a, b), front ? plotOverlap(front, b) : 0, DOORED.test(q.set.refs[0]?.k ?? '') ? plotOverlap(a, doorOf(q.set, q.x, q.z, q.yaw)) : 0);
    }
    return m;
  }
  /** freier Platz für einen Satz: an der Stelle selbst oder so nah wie möglich daneben (auf trockenem, etwa gleich hohem Boden); `null` = kein Platz */
  room(S: Set600, x: number, z: number, yaw: number, far = 21, ok?: (x: number, z: number) => boolean): [number, number] | null {
    // Ecken und Mitte auf festem Land (nicht im Kanal, nicht im Wasser)
    const firm = (px: number, pz: number) => {
      const p = plotOf(S, px, pz, yaw);
      for (const [i, j] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const qx = p.x + i * p.hw * p.c + j * p.hd * p.s, qz = p.z - i * p.hw * p.s + j * p.hd * p.c; if (this.host.sunk?.(qx, qz) || this.host.hAt(qx, qz) < 0.7) return false; }
      // vor der Tür bleibt Platz bis zum Graben
      return !this.host.sunk?.(p.x + (p.hd + 4) * p.s, p.z + (p.hd + 4) * p.c);
    };
    const wall = WALL.test(S.refs[0]?.k ?? ''), quay = wall || /kran|steg/.test(S.refs[0]?.k ?? '');
    if ((!ok || ok(x, z)) && this.clash(S, x, z, yaw) <= 0.3 && (!S.pad || quay || firm(x, z))) return [x, z];
    if (wall) return null;
    const y0 = Math.max(1.2, this.host.hAt(x, z));
    for (let d = 1.5; d <= far; d += 1.5) for (let i = 0; i < 12; i++) {
      const a = yaw + (i * Math.PI) / 6, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, y = this.host.hAt(px, pz);
      if (y > 1.1 && Math.abs(y - y0) < 1.6 + d * 0.14 && (!ok || ok(px, pz)) && firm(px, pz) && this.clash(S, px, pz, yaw) <= 0.05) return [px, pz];
    }
    return null;
  }

  /** Bausatz aufstellen; Rückgabe = Bodenhöhe */
  set(S: Set600, x: number, z: number, yaw: number, blend = 3): number {
    const { def, walk, hAt } = this.host, c = Math.cos(yaw), s = Math.sin(yaw);
    const wx = (ox: number, oz: number) => x + ox * c + oz * s, wz = (ox: number, oz: number) => z - ox * s + oz * c;
    let y: number, fixed = true;
    if (S.pad) {
      const [w, d, ox, oz] = S.pad;
      y = walk.addPad ? walk.addPad(def.x + wx(ox, oz), def.z + wz(ox, oz), w, d, yaw, blend, !!S.round) : hAt(x, z);
      y = hAt(wx(ox, oz), wz(ox, oz));
    } else { y = hAt(x, z); fixed = false; }
    const foot = S.foot ?? 0.5;
    this.placed.push({ x, y, z, yaw, set: S });
    const lone: Prop600[] = [], gone: Prop600[] = [];
    for (const r of S.refs) {
      const px = wx(r.x, r.z), pz = wz(r.x, r.z), py = yaw + (r.yaw ?? 0), sc = r.s ?? 1;
      // Kleinteile am Rand der Standfläche, deren Platz in einer Spalte oder über einer Böschungskante läge, entfallen
      const small = r.k[0] === 'h' && !MODEL[r.k.slice(2) as HarborAsset]?.wall;
      if (small && (this.host.sunk?.(px, pz) || (S.pad && Math.abs(hAt(px, pz) - y) > 0.9))) continue;
      if (this.host.road && (small || HEDGE.test(r.k)) && this.host.road(partPlot(r, px, pz, py)) < (small ? 0.25 : 0)) { gone.push({ k: r.k, x: px, y, z: pz, yaw: py, s: sc }); continue; }
      // obere Kiste eines Stapels: steht auf dem Teil darunter und fällt mit ihm weg
      const on = small && r.free && (r.y ?? 0) > 0.2 ? lone.reduce<Prop600 | undefined>((a, q) => (Math.hypot(q.x - px, q.z - pz) < Math.min(1, a ? Math.hypot(a.x - px, a.z - pz) : 1) ? q : a), undefined) : undefined;
      if (small && r.free && (r.y ?? 0) > 0.2 && (!on || gone.some((q) => Math.hypot(q.x - px, q.z - pz) < 1))) continue;
      const p: Prop600 = { k: r.k, x: px, y: y + (r.y ?? 0), z: pz, yaw: py, s: sc };
      if (r.sx !== undefined) p.sx = r.sx; if (r.sy !== undefined) p.sy = r.sy; if (r.sz !== undefined) p.sz = r.sz;
      if (r.pitch) p.pitch = r.pitch; if (r.roll) p.roll = r.roll; if (r.tint) p.tint = r.tint; if (r.roof) p.roof = r.roof; if (r.spin) p.spin = r.spin;
      this.props.push(p);
      // Kleinteile stehen immer für sich auf dem Boden, auch neben einem Haus auf eingeebneter Fläche
      const loose = small && !r.free && Math.abs(r.y ?? 0) < 0.2;
      if (fixed && r.own === undefined && r.k[0] === 'k' && !r.y && (!r.free || r.k.startsWith('k:sockel_')) && KIT[r.k.slice(2)]?.family === 'bau') this.based.push(p);
      if (loose) lone.push(p);
      if (on) this.pend.push({ p, ax: px, az: pz, foot: 0, dy: r.y ?? 0, alone: false, on });
      else if (r.own !== undefined || (fixed && loose)) this.pend.push({ p, ax: px, az: pz, foot: r.own ?? 0, dy: r.y ?? 0, alone: true });
      else if (!fixed) this.pend.push({ p, ax: x, az: z, foot, dy: r.y ?? 0, alone: loose });
      if (!r.free) this.solid(r.k, px, pz, py, p, fixed && r.own === undefined ? p.y : null);
    }
    for (const q of S.boxes ?? []) {
      const [w, d, ox, oz, by = 0] = q.b, bl = boxBlocker(def.x + wx(ox, oz), def.z + wz(ox, oz), w, d, yaw + by * RAD);
      if (q.low !== undefined) bl.low = q.low; else if (q.top !== undefined) bl.top = y + q.top;
      this.host.block(bl);
    }
    for (const g of S.glows ?? []) this.light(g, x, z, yaw, y, fixed ? 0 : foot, fixed);
    if (S.fire) { const f = { x: wx(S.fire[0], S.fire[2]), y: y + S.fire[1], z: wz(S.fire[0], S.fire[2]) }; this.fires.push(f); if (!fixed) this.hot.push({ f, ax: x, az: z, foot, dy: S.fire[1] }); }
    if (S.smoke) this.smokes.push({ x: wx(S.smoke[0], S.smoke[2]), y: y + S.smoke[1], z: wz(S.smoke[0], S.smoke[2]) });
    for (const f of S.flags ?? []) this.flags.push({ x: wx(f[0], f[2]), y: y + f[1], z: wz(f[0], f[2]), big: f[3] ?? 1 });
    return y;
  }

  /** Einzelnes Teil auf den Boden stellen: sinkt bis zum tiefsten Punkt seiner Standfläche ein */
  one(k: PropKind, x: number, z: number, yaw: number, s = 1, o: Partial<Pick<Ref600, 'sx' | 'sy' | 'sz' | 'pitch' | 'roll' | 'tint' | 'spin' | 'free'>> & { foot?: number; dy?: number } = {}): Prop600 {
    const b = boundsOf(k), core = CORE[k];
    const foot = o.foot ?? (core !== undefined ? Math.max(0.25, core * 1.6 * s) : Math.min(b.w, b.d) * 0.42 * s);
    const p: Prop600 = { k, x, y: this.host.hAt(x, z), z, yaw, s };
    if (o.sx !== undefined) p.sx = o.sx; if (o.sy !== undefined) p.sy = o.sy; if (o.sz !== undefined) p.sz = o.sz;
    if (o.pitch) p.pitch = o.pitch; if (o.roll) p.roll = o.roll; if (o.tint) p.tint = o.tint; if (o.spin) p.spin = o.spin;
    this.props.push(p);
    this.pend.push({ p, ax: x, az: z, foot, dy: o.dy ?? 0, alone: true });
    if (!o.free) this.solid(k, x, z, yaw, p, null);
    return p;
  }

  /** Teil auf feste Höhe stellen (Klippenwand am Wasser, Teil auf einer Mauerkrone); `roof`: Oberseite begehbar */
  fix(k: PropKind, x: number, y: number, z: number, yaw: number, s = 1, o: Partial<Pick<Ref600, 'sx' | 'sy' | 'sz' | 'pitch' | 'roll' | 'tint' | 'spin' | 'free'>> & { roof?: boolean } = {}): Prop600 {
    const p: Prop600 = { k, x, y, z, yaw, s };
    if (o.sx !== undefined) p.sx = o.sx; if (o.sy !== undefined) p.sy = o.sy; if (o.sz !== undefined) p.sz = o.sz;
    if (o.pitch) p.pitch = o.pitch; if (o.roll) p.roll = o.roll; if (o.tint) p.tint = o.tint; if (o.spin) p.spin = o.spin;
    if (this.root(p)) this.rooted.push(p);
    this.props.push(p);
    if (!o.free) this.solid(k, x, z, yaw, p, o.roof ? p.y : null, o.roof);
    return p;
  }

  /** Lichtquelle anmelden (Objektraum eines Satzes) */
  private light(g: GlowSpec, x: number, z: number, yaw: number, y: number, foot: number, fixed: boolean) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const q: GlowPlaced = { kind: g.kind, x: x + g.x * c + g.z * s, y: y + g.y, z: z - g.x * s + g.z * c, ground: g.gy == null ? null : y + g.gy, size: g.size, pool: g.pool, pdx: (g.px ?? 0) * c + (g.pz ?? 0) * s, pdz: -(g.px ?? 0) * s + (g.pz ?? 0) * c };
    this.glows.push(q);
    this.lights.push({ g: q, ax: x, az: z, foot: fixed ? -1 : foot, dy: g.y, gy: g.gy ?? null });
  }
  glow(kind: GlowPlaced['kind'], x: number, dy: number, z: number, size: number, pool: number, foot = 0.3) {
    this.light({ kind, x: 0, y: dy, z: 0, gy: 0, size, pool }, x, z, 0, this.host.hAt(x, z), foot, false);
  }

  /** Kollider und Laufflächen eines Teils. `y` = feste Bodenhöhe (sonst nur Sprunghöhe) */
  private solid(k: PropKind, x: number, z: number, yaw: number, p: Prop600, y: number | null, roof = false) {
    const { def, walk } = this.host, id = k.slice(2), sx = p.sx ?? p.s, sy = p.sy ?? p.s, sz = p.sz ?? p.s, c = Math.cos(yaw), s = Math.sin(yaw);
    const put = (bl: Blocker, top: number | undefined, low: boolean) => {
      if (top !== undefined) { if (y === null || low || top * sy < 1.35) bl.low = top * sy; else bl.top = y + top * sy; bl.camTop = (y ?? this.host.hAt(x, z)) + top * sy; }
      bl.part = id;
      this.host.block(bl);
    };
    const core = CORE[k];
    if (core !== undefined) { if (core > 0) this.host.block({ x: def.x + x, z: def.z + z, r: core * p.s, part: id }); return; }
    if (FLAT.has(k)) return;
    if (k[0] === 'k') {
      const m = KIT[id];
      if (!m) return;
      for (const [w, d, ox, oz, deg = 0, top, low] of m.boxes) {
        const quarter = Math.abs(Math.sin(deg * RAD)) > 0.7;
        put(boxBlocker(def.x + x + ox * sx * c + oz * sz * s, def.z + z - ox * sx * s + oz * sz * c, w * (quarter ? sz : sx), d * (quarter ? sx : sz), yaw + deg * RAD), top, !!low);
      }
      for (const [r, ox, oz, top] of m.circles) put({ x: def.x + x + ox * sx * c + oz * sz * s, z: def.z + z - ox * sx * s + oz * sz * c, r: r * Math.max(sx, sz) }, top, false);
      if (y !== null && (roof || m.floors.length || m.family === 'bau')) { const f = roofField600(k); if (f && f.top > -1e6) (walk.roofs ??= []).push(placeRoof(f, def.x + x, y, def.z + z, yaw, sx, sy, sz)); }
      return;
    }
    const m = MODEL[id as HarborAsset];
    if (m?.wall) {
      const [w, d, ox, oz] = m.wall, f = y !== null ? roofField600(k) : null, bl = boxBlocker(def.x + x + ox * sx * c + oz * sz * s, def.z + z - ox * sx * s + oz * sz * c, w * sx, d * sz, yaw);
      if (f && y !== null) { bl.top = y + f.low * sy; (walk.roofs ??= []).push(placeRoof(f, def.x + x, y, def.z + z, yaw, sx, sy, sz)); }
      bl.part = id;
      this.host.block(bl);
      return;
    }
    const b = boundsOf(k), bw = b.w * sx * 0.86, bd = b.d * sz * 0.86, h = b.h * sy;
    if (Math.max(bw, bd) < 0.32 || h < 0.28) return;
    const bl: Blocker = Math.abs(bw - bd) < 0.25 * Math.max(bw, bd) ? { x: def.x + x, z: def.z + z, r: (bw + bd) / 4 } : boxBlocker(def.x + x, def.z + z, bw, bd, yaw);
    if (h < 1.35) bl.low = h;
    bl.part = id;
    this.host.block(bl);
  }

  /** Höhe, bis zu der ein Teil sinken muss, damit seine Aufstandsfläche nirgends in der Luft hängt */
  seat(p: Prop600, edge = 0): number {
    const f = FEET[p.k];
    if (!f) return Infinity;
    const { hAt } = this.host, c = Math.cos(p.yaw), s = Math.sin(p.yaw), sx = p.sx ?? p.s, sy = p.sy ?? p.s, sz = p.sz ?? p.s, cp = Math.cos(p.pitch ?? 0), sp = Math.sin(p.pitch ?? 0), cr = Math.cos(p.roll ?? 0), sr = Math.sin(p.roll ?? 0);
    let y = Infinity;
    for (const [fx, fy, fz] of f) {
      const X = fx * sx, Y = Math.min(0, fy) * sy, Z = fz * sz, x1 = X * cr - Y * sr, y1 = X * sr + Y * cr, y2 = y1 * cp - Z * sp, z2 = y1 * sp + Z * cp;
      const ox = x1 * c + z2 * s, oz = z2 * c - x1 * s;
      let g = hAt(p.x + ox, p.z + oz);
      // Felswände auch knapp daneben: an der Kante eines Meeresarms entscheidet sonst die Rundung der Höhentabelle
      if (edge) for (let i = 0; i < 4; i++) g = Math.min(g, hAt(p.x + ox + (i < 2 ? (i ? edge : -edge) : 0), p.z + oz + (i > 1 ? (i > 2 ? edge : -edge) : 0)));
      y = Math.min(y, Math.max(SEEN_DEPTH, g) - y2);
    }
    return y;
  }
  /** Findlinge und Felsgruppen stecken im Boden: ihre Unterkante ist rund, auf den Punkt gesetzt schwebte sie sichtbar über dem Sand */
  private bury(p: Prop600): number { const m = p.k[0] === 'k' ? KIT[p.k.slice(2)] : undefined; return m?.family === 'natur' ? Math.min(0.32, 0.04 + 0.13 * boundsOf(p.k).h * (p.sy ?? p.s)) : 0.005; }
  /** Stützmauer unter Bauten, deren Fundament den Hang nicht erreicht (Mauer am Kliff, Kran an der Kaikante) */
  private found() {
    for (const p of this.based) {
      const id = p.k.slice(2), m = KIT[id], f = FEET[p.k] ?? [m.min[0], m.max[0]].flatMap((fx) => [m.min[2], m.max[2]].map((fz) => [fx, m.min[1], fz])), sx = p.sx ?? p.s, sy = p.sy ?? p.s, sz = p.sz ?? p.s, c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      // jeder Fußpunkt für sich: auch Vortreppen und Veranden ohne tiefes Fundament dürfen nicht hängen
      let lo = Infinity, hang = 0, bot = p.y;
      const at = (ox: number, oz: number) => { lo = Math.min(lo, Math.max(SEEN_DEPTH, this.host.hAt(p.x + ox * c + oz * s, p.z - ox * s + oz * c))); };
      for (const [fx, fy, fz] of f) {
        const g = Math.max(SEEN_DEPTH, this.host.hAt(p.x + fx * sx * c + fz * sz * s, p.z - fx * sx * s + fz * sz * c)), y = p.y + Math.min(0, fy) * sy;
        lo = Math.min(lo, g);
        if (y - g > 0.01) { hang = Math.max(hang, y - g); bot = Math.max(bot === p.y ? -1e9 : bot, y); }
      }
      if (hang < 0.01) continue;
      const w = (m.max[0] - m.min[0]) * sx + 0.1, d = (m.max[2] - m.min[2]) * sz + 0.1, ox = ((m.max[0] + m.min[0]) / 2) * sx, oz = ((m.max[2] + m.min[2]) / 2) * sz, top = Math.min(p.y - 0.02, bot + 0.45), h = top - lo + 0.5;
      for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) at(ox + (cx * w) / 2, oz + (cz * d) / 2);
      this.props.push({ k: 'k:sockel_block', x: p.x + ox * c + oz * s, y: top, z: p.z - ox * s + oz * c, yaw: p.yaw, s: 1, sx: w / 4, sy: Math.max(h, top - lo + 0.5) / 4, sz: d / 4, ...(p.tint ? { tint: p.tint } : {}) });
    }
  }

  /** Felswand auf fester Höhe: reicht ihr Fuß nicht bis zum Boden, wird sie nach unten gestreckt (die Oberkante bleibt, wo sie ist) */
  private root(p: Prop600): boolean {
    const m = p.k[0] === 'k' ? KIT[p.k.slice(2)] : undefined, f = m?.family === 'natur' ? FEET[p.k] : undefined;
    if (!f) return false;
    for (let i = 0; i < 3; i++) {
      const y = this.seat(p, 0.3) - 0.03;
      if (y >= p.y) return true;
      const H = m!.max[1], sy = p.sy ?? p.s, top = p.y + H * sy, foot = -Math.min(...f.map((q) => q[1])), g = y - foot * sy, n = Math.min(sy * 2.2, (top - g) / (H + foot));
      if (n <= sy) { p.y = y; return true; }
      p.sy = n; p.y = top - H * n;
      if (i === 2) p.y = Math.min(p.y, this.seat(p, 0.3) - 0.03);
    }
    return true;
  }

  /** tiefster Boden im Umkreis (Mitte, acht Punkte, halber Halbmesser) */
  private low(x: number, z: number, r: number): number {
    const { hAt } = this.host;
    let y = hAt(x, z);
    if (r > 0.05) for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, cx = Math.cos(a), cz = Math.sin(a); y = Math.min(y, hAt(x + cx * r, z + cz * r)); if (r > 1) y = Math.min(y, hAt(x + cx * r * 0.5, z + cz * r * 0.5)); }
    return y;
  }

  /** Endgültige Höhen, nachdem das Gelände der Insel feststeht */
  *settle(): Generator<void, void> {
    this.found();
    yield;
    let n = 0;
    for (const p of this.rooted) { if ((++n & 63) === 0) yield; this.root(p); }
    for (const q of this.pend) { if ((++n & 127) === 0) yield; if (q.on) q.p.y = q.on.y + boundsOf(q.on.k).h * (q.on.sy ?? q.on.s) - 0.01;
    else { q.p.y = this.low(q.ax, q.az, q.foot) + q.dy; if (q.alone) q.p.y = Math.min(q.p.y, this.seat(q.p) - this.bury(q.p)); } }
    yield;
    for (const q of this.hot) q.f.y = this.low(q.ax, q.az, q.foot) + q.dy;
    for (const l of this.lights) if (l.foot >= 0) { const y = this.low(l.ax, l.az, l.foot); l.g.y = y + l.dy; if (l.gy !== null) l.g.ground = y + l.gy; }
  }
}
