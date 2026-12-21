/**
 * Etappe 5.0a – Wegenetz an Deck (`ShipNavGraph`): schiffslokale Wegpunkte auf Hauptdeck, Back, Achterdeck und Unterdeck aller sieben
 * Gold-Master-Klassen, verbunden nur über freie Strecken gleicher Höhe; Treppen sind eigene Kanten (Rampe, Höhe exakt wie `DeckGround.level`).
 * Dazu Arbeitsplätze (Steuer, Ausguck, Kanonen, Pumpe, Planken, Lecks, Belegnägel, Barkasse, Kajütenwache, Reling).
 * Rein: kein three.js, kein Zufall; Node lädt die Datei in den Tests. Raum: x Steuerbord(+)/Backbord, z nach vorn, Höhe über dem Hauptdeck.
 */
import { lowerHalfAt, type LowerDeck } from '../data/shipSockets';
import { LANE } from './crewContext';

export interface NavQuarter { z0: number; z1: number; top: number; stairX: readonly number[]; stairW: number; stairLen: number; flare?: number; doorHalf?: number }
export interface NavFore { z0: number; top: number; stairX: readonly number[]; stairW: number; stairLen: number }
export interface NavBlocker { cx: number; cz: number; hx: number; hz: number; cabin?: boolean }

/** Was das Wegenetz vom Schiff braucht (aus `ShipModel` im Spiel, aus `goldMasterLayout` in Tests) */
export interface NavPlan {
  L: number;
  halfWidth(z: number): number;
  quarter: NavQuarter;
  fore: NavFore | null;
  lower: LowerDeck | null;
  /** Gold-Master: Unterdeck-Wände 0,26 m innen (wie `DeckGround.roomOf`) */
  gm: boolean;
  blockers: readonly NavBlocker[];
  /** Arbeitsplätze (Schiffsraum, y absolut wird nicht gebraucht) */
  posts: {
    helm: { x: number; z: number };
    /** offene Pforten je Seite (z) */
    guns: readonly number[];
    pumps: readonly { x: number; z: number }[];
    crate: { x: number; z: number } | null;
    /** Lecks im Unterdeck (Innenseite der Bordwand) */
    breaches: readonly { id: number; x: number; z: number }[];
    masts: readonly number[];
    launchZ: number | null;
    capstanZ: number | null;
  };
}

export type NavTag =
  | 'helm' | 'helmMate' | 'lookout' | 'gun' | 'pump' | 'crate' | 'breach' | 'pins' | 'launch' | 'cabinGuard' | 'rail' | 'capstan' | 'below' | 'idle';

export interface NavNode {
  x: number; z: number;
  /** 0 Hauptdeck und Back, 1 Achterdeck, 3 Unterdeck */
  zone: 0 | 1 | 3;
  /** Höhe über dem Hauptdeck */
  y: number;
  tag: NavTag | null;
  /** Seite (+1 Steuerbord / −1 Backbord) bei Kanonen und Reling; Leck-Kennung bei `breach` */
  side: number;
  key: number;
  /** Blickrichtung (Schiffsraum, 0 = zum Bug) an Arbeitsplätzen */
  face: number;
}

/** Kante (gerichtet); `lane` = erlaubter Versatz nach rechts in Laufrichtung (5.0a-2: Gassen auf Treppen und in Gängen, 0 = mittig) */
export interface NavEdge { to: number; len: number; stair: boolean; lane: number }

/** Laufkreis der Figuren (m) und Rasterabstand */
export const NAV = { r: 0.3, step: 1.05, sample: 0.15, link: 1.55 } as const;

// ---------- Höhe der Fläche (Spiegel von `DeckGround.level`) ----------

function stairCx(q: NavQuarter, sx: number, t: number) { const f = q.flare ?? 0; return sx + Math.sign(sx) * f * (1 - t) * (1 - t); }
function stairNx(q: NavQuarter, sx: number, t: number) {
  const f = q.flare ?? 0;
  const dx = -2 * Math.sign(sx) * f * (1 - t), dz = -q.stairLen, l = Math.hypot(dx, dz);
  return -dz / l;
}

/** Höhe über dem Hauptdeck an (lx, lz) in einer Zone – Treppen als Rampe; exakt dieselbe Rechnung wie `DeckGround.level` */
export function deckLevel(p: Pick<NavPlan, 'quarter' | 'fore' | 'lower'>, lx: number, lz: number, zone: number): number {
  const lo = p.lower;
  if (lo) {
    const st = lo.stair;
    if (Math.abs(lx - st.x) <= st.w / 2 + 0.08 && lz <= st.zTop && lz >= st.zBot) return lo.drop * (st.zTop - lz) / (st.zTop - st.zBot);
    if (zone === 3) return lo.drop;
  }
  const q = p.quarter, f = p.fore;
  if (f) {
    if (lz >= f.z0) return f.top;
    if (lz > f.z0 - f.stairLen) for (const sx of f.stairX) if (Math.abs(lx - sx) <= f.stairW / 2 + 0.08) return f.top * (1 - (f.z0 - lz) / f.stairLen);
  }
  if (lz <= q.z1) return lz >= q.z0 - 0.5 ? (zone === 2 ? 0 : q.top) : 0;
  if (lz < q.z1 + q.stairLen) {
    const t = 1 - (lz - q.z1) / q.stairLen;
    for (const sx of q.stairX) if (Math.abs(lx - stairCx(q, sx, t)) * stairNx(q, sx, t) <= q.stairW / 2 + 0.08) return q.top * (1 - (lz - q.z1) / q.stairLen);
  }
  return 0;
}

// ---------- Freiraum ----------

/** Ist ein Kreis (r) an (x, z) in der Zone frei: in der Bordwand, außerhalb aller Hindernisse dieser Zone, nicht über Luken? */
export function navClear(p: NavPlan, x: number, z: number, zone: number, r: number = NAV.r): boolean {
  const q = p.quarter, lo = p.lower;
  if (zone === 3) {
    if (!lo || z < lo.z0 + r || z > lo.z1 - r) return false;
    const hw = lowerHalfAt(lo, z) + (p.gm ? -0.26 : 0.15) - r;
    if (Math.abs(x) > hw) return false;
    const st = lo.stair;
    // unter der Treppe und neben ihren Wangen steht man nicht (Rückwand am oberen Ende)
    if (Math.abs(x - st.x) < st.w / 2 + 0.12 + r && z > st.zBot - 0.02 && z < st.zTop + 0.12 + r) return false;
    for (const pl of lo.pillars ?? []) if (Math.hypot(x - pl.x, z - pl.z) < pl.r + r) return false;
    for (const b of lo.boxes ?? []) if (Math.abs(x - b.cx) < b.hx + r && Math.abs(z - b.cz) < b.hz + r) return false;
    return true;
  }
  const hw = Math.max(0.3, p.halfWidth(z) * 0.85 - r);
  if (Math.abs(x) > hw) return false;
  if (zone === 1) {
    if (z > q.z1 - 0.07 - r || z < q.z0 + 0.45) return false;
  } else {
    if (z < q.z1 + 0.07 + r && !(z > q.z1 && onQuarterStair(p, x, z))) return false;
    if (f0(p) !== null && z >= (f0(p) as number) && z < (f0(p) as number) + 0.07 + r) return false;
    if (z > p.L / 2 - 1.2) return false;
    // die Luke zum Unterdeck: auf dem Hauptdeck gesperrt (nur die Treppen-Kante führt hinein)
    if (lo) { const st = lo.stair; if (Math.abs(x - st.x) < st.w / 2 + 0.06 + r && z > st.zBot - 0.08 - r && z < st.zTop + 0.02) return false; }
    // Treppen samt Wangen (nur die Treppen-Kanten führen darüber)
    if (z > q.z1 && z < q.z1 + q.stairLen + r) for (const sx of q.stairX) { const t = clampT(1 - (z - q.z1) / q.stairLen); if (Math.abs(x - stairCx(q, sx, t)) < q.stairW / 2 + 0.06 + r) return false; }
    const f = p.fore;
    if (f && z > f.z0 - f.stairLen - r && z < f.z0 + 0.02) for (const sx of f.stairX) if (Math.abs(x - sx) < f.stairW / 2 + 0.06 + r) return false;
  }
  for (const b of p.blockers) {
    if (b.cabin) continue;
    const inCastle = b.cz <= q.z1 && b.cz >= q.z0 - 0.5;
    if (zone === 1 ? !inCastle : inCastle) continue;
    if (Math.abs(x - b.cx) < b.hx + r && Math.abs(z - b.cz) < b.hz + r) return false;
  }
  return true;
}

const f0 = (p: NavPlan): number | null => (p.fore ? p.fore.z0 : null);
const clampT = (t: number) => Math.max(0, Math.min(1, t));

function onQuarterStair(p: NavPlan, x: number, z: number): boolean {
  const q = p.quarter;
  if (z < q.z1 || z > q.z1 + q.stairLen) return false;
  const t = 1 - (z - q.z1) / q.stairLen;
  return q.stairX.some((sx) => Math.abs(x - stairCx(q, sx, t)) <= q.stairW / 2 - NAV.r * 0.6);
}

// ---------- Aufbau ----------

export class ShipNavGraph {
  readonly nodes: NavNode[] = [];
  readonly adj: NavEdge[][] = [];
  /** Kennungen der Lecks → Knoten */
  readonly breachNode = new Map<number, number>();
  /**
   * 5.0a-4: Tau-Zone je Belegnagel-Platz (Knoten → 1 Achterdeck-Klampen/Besan-Schoten, 2 Nagelbänke an den Wanten, 3 Bug-Klampen/Vorleinen,
   * 4 Mastfuß-Fallen – höchstens EIN Platz je Mast)
   */
  readonly ropeZone = new Map<number, 1 | 2 | 3 | 4>();
  private readonly dist: Float64Array;
  private readonly prev: Int32Array;
  private readonly done: Uint8Array;
  private readonly heap: number[] = [];

  constructor(readonly plan: NavPlan) {
    this.build();
    const n = this.nodes.length;
    this.dist = new Float64Array(n); this.prev = new Int32Array(n); this.done = new Uint8Array(n);
  }

  /** Höhe an einer Stelle einer Zone (für Figuren zwischen zwei Knoten) */
  level(x: number, z: number, zone: number): number { return deckLevel(this.plan, x, z, zone); }

  private add(x: number, z: number, zone: 0 | 1 | 3, tag: NavTag | null = null, side = 0, face = 0): number {
    const i = this.nodes.length;
    this.nodes.push({ x, z, zone, y: deckLevel(this.plan, x, z, zone), tag, side, key: i, face });
    this.adj.push([]);
    return i;
  }

  private link(a: number, b: number, stair = false) {
    if (a === b || this.adj[a].some((e) => e.to === b)) return;
    const A = this.nodes[a], B = this.nodes[b];
    const len = Math.hypot(A.x - B.x, A.z - B.z, (A.y - B.y) * 1.5);
    this.adj[a].push({ to: b, len, stair, lane: -1 }); this.adj[b].push({ to: a, len, stair, lane: -1 });
  }

  /** Gasse einer Treppenkante aus der Laufbreite (beide Richtungen) */
  private stairLane(a: number, b: number, w: number) {
    const lane = Math.max(0, Math.min(LANE.max, w / 2 - LANE.clear));
    for (const e of this.adj[a]) if (e.to === b) e.lane = lane;
    for (const e of this.adj[b]) if (e.to === a) e.lane = lane;
  }

  /** Gassen der übrigen Kanten: rechts der Laufrichtung frei (drei Proben je Kante, erst 0,28 m, dann 0,25 m), sonst mittig */
  private flatLanes() {
    const p = this.plan;
    const ok = (A: NavNode, B: NavNode, off: number) => {
      const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz);
      if (l < 1e-6) return false;
      const rx = (-dz / l) * off, rz = (dx / l) * off;
      for (const t of [0.15, 0.5, 0.85]) {
        const x = A.x + dx * t + rx, z = A.z + dz * t + rz;
        if (!navClear(p, x, z, A.zone, NAV.r * 0.75) || Math.abs(deckLevel(p, x, z, A.zone) - A.y) > 1e-3) return false;
      }
      return true;
    };
    for (const A of this.nodes) for (const e of this.adj[A.key]) {
      if (e.lane >= 0) continue;
      const B = this.nodes[e.to];
      e.lane = e.stair ? 0 : ok(A, B, LANE.max) ? LANE.max : ok(A, B, LANE.min) ? LANE.min : 0;
    }
  }

  /** Strecke frei und auf gleicher Höhe (keine Kante über Stufen, Kastell-Wände oder Luken) */
  segmentOk(a: NavNode, b: NavNode): boolean {
    if (a.zone !== b.zone || Math.abs(a.y - b.y) > 1e-3) return false;
    const d = Math.hypot(a.x - b.x, a.z - b.z), n = Math.max(1, Math.ceil(d / NAV.sample));
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      if (!navClear(this.plan, x, z, a.zone)) return false;
      if (Math.abs(deckLevel(this.plan, x, z, a.zone) - a.y) > 1e-3) return false;
    }
    return true;
  }

  /** nächster freier Punkt um (x, z) in einer Zone (Spiralsuche) */
  private snap(x: number, z: number, zone: 0 | 1 | 3, y?: number): { x: number; z: number } | null {
    for (let ring = 0; ring <= 10; ring++) {
      const rr = ring * 0.12, steps = ring === 0 ? 1 : 10 + ring * 2;
      for (let s = 0; s < steps; s++) {
        const a = (s / steps) * Math.PI * 2, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
        if (!navClear(this.plan, px, pz, zone)) continue;
        if (y !== undefined && Math.abs(deckLevel(this.plan, px, pz, zone) - y) > 1e-3) continue;
        return { x: px, z: pz };
      }
    }
    return null;
  }

  private build() {
    const p = this.plan, q = p.quarter, f = p.fore, lo = p.lower;
    // gleichmäßiges Raster je Fläche (Hauptdeck, Back, Achterdeck, Unterdeck), Abstand NAV.step längs und quer
    const area = (zone: 0 | 1 | 3, z0: number, z1: number, wantY: number) => {
      for (let z = z0; z <= z1 + 1e-6; z += NAV.step) {
        const hw = zone === 3 && lo ? lowerHalfAt(lo, z) + (p.gm ? -0.26 : 0.15) : p.halfWidth(z) * 0.85;
        // freie Abschnitte der Reihe (fein abgetastet): Rasterpunkte darin, schmale Gänge bekommen ihren Mittelpunkt
        let a = NaN;
        for (let x = -hw; x <= hw + 0.04; x += 0.04) {
          const ok = x <= hw && navClear(p, x, z, zone) && Math.abs(deckLevel(p, x, z, zone) - wantY) < 1e-3;
          if (ok && Number.isNaN(a)) a = x;
          if ((!ok || x + 0.04 > hw + 0.04) && !Number.isNaN(a)) {
            const b = ok ? x : x - 0.04;
            let put = 0;
            const i0 = Math.ceil(a / NAV.step - 1e-6), i1 = Math.floor(b / NAV.step + 1e-6);
            for (let i = i0; i <= i1; i++) { if (!navClear(p, i * NAV.step, z, zone)) continue; this.add(i * NAV.step, z, zone); put++; }
            if (!put) this.add((a + b) / 2, z, zone);
            else {
              // Ränder des Abschnitts (Gänge an Wänden und Treppen entlang)
              if (i0 * NAV.step - a > 0.35) this.add(a, z, zone);
              if (b - i1 * NAV.step > 0.35) this.add(b, z, zone);
            }
            a = NaN;
          }
        }
      }
    };
    const mainZ1 = f ? f.z0 - 0.4 : p.L / 2 - 1.6;
    area(0, q.z1 + 0.42, mainZ1, 0);
    if (f) area(0, f.z0 + 0.42, p.L / 2 - 1.3, f.top);
    area(1, q.z0 + 0.7, q.z1 - 0.42, q.top);
    if (lo) area(3, lo.z0 + 0.45, lo.z1 - 0.45, lo.drop);
    // Nachbarn verbinden (gleiche Höhe, freie Strecke): nach z sortiert, nur innerhalb des Verbindungsradius
    const N = this.nodes, ord = N.map((n) => n.key).sort((a, b) => N[a].z - N[b].z);
    for (let ii = 0; ii < ord.length; ii++) {
      const a = N[ord[ii]];
      for (let jj = ii + 1; jj < ord.length; jj++) {
        const b = N[ord[jj]];
        if (b.z - a.z > NAV.link) break;
        if (Math.hypot(a.x - b.x, a.z - b.z) > NAV.link) continue;
        if (this.segmentOk(a, b)) this.link(a.key, b.key);
      }
    }
    // Treppen: je Lauf eine Kette Vorplatz oben – Rampe oben – Rampe unten – Vorplatz unten (Höhe auf der Rampe exakt wie das Deck)
    const landing = (cands: readonly (readonly [number, number])[], zone: 0 | 1 | 3, y: number): { x: number; z: number } | null => {
      for (const [x, z] of cands) if (navClear(p, x, z, zone) && Math.abs(deckLevel(p, x, z, zone) - y) < 1e-3) return { x, z };
      return null;
    };
    const around = (x: number, z: number, dir: number, w: number) => {
      const out: [number, number][] = [];
      for (const d of [0.42, 0.32, 0.24]) for (const dx of [0, -0.1, 0.1, -0.2, 0.2, -0.3, 0.3]) out.push([x + dx, z + dir * d]);
      for (const d of [0.42, 0.55, 0.7]) for (const k of [0.3, 0.5, 0.7, 0.9, 1.1]) for (const e of [-1, 1]) out.push([x + e * (w / 2 + k * 0.6), z + dir * d]);
      return out;
    };
    const chain = (topOut: { x: number; z: number } | null, zt: 0 | 1 | 3, rampTop: [number, number], rampBot: [number, number], botOut: { x: number; z: number } | null, zb: 0 | 1 | 3, w: number) => {
      if (!topOut || !botOut) return -1;
      const a = this.add(topOut.x, topOut.z, zt), b = this.add(rampTop[0], rampTop[1], zt), c = this.add(rampBot[0], rampBot[1], zb), d = this.add(botOut.x, botOut.z, zb);
      this.link(a, b, true); this.link(b, c, true); this.link(c, d, true);
      this.stairLane(a, b, w); this.stairLane(b, c, w); this.stairLane(c, d, w);
      this.attach(a); this.attach(d);
      return d;
    };
    const runs = (sx: number, w: number) => (w >= 2.4 ? [sx - w / 4, sx + w / 4] : [sx]);
    for (const sx of q.stairX) {
      const xb = stairCx(q, sx, 0), zb = q.z1 + q.stairLen;
      chain(landing(around(sx, q.z1, -1, q.stairW), 1, q.top), 1, [sx, q.z1 + 0.12], [stairCx(q, sx, 0.05), zb - q.stairLen * 0.05], landing(around(xb, zb, 1, q.stairW), 0, 0), 0, q.stairW);
    }
    if (f) for (const sx of f.stairX) {
      const zb = f.z0 - f.stairLen;
      chain(landing(around(sx, f.z0, 1, f.stairW), 0, f.top), 0, [sx, f.z0 - 0.12], [sx, zb + 0.12], landing(around(sx, zb, -1, f.stairW), 0, 0), 0, f.stairW);
    }
    if (lo) {
      const st = lo.stair;
      let foot = -1;
      for (const rx of runs(st.x, st.w)) {
        const d = chain(landing(around(rx, st.zTop, 1, st.w), 0, 0), 0, [rx, st.zTop - 0.12], [rx, st.zBot + 0.12], landing(around(rx, st.zBot, -1, st.w), 3, lo.drop), 3, st.w >= 2.4 ? st.w / 2 : st.w);
        if (foot < 0 && d >= 0) foot = d;
      }
      // Fuß der Lukentreppe: hier verschwinden verdrängte Matrosen unter Deck
      if (foot >= 0) { this.nodes[foot].tag = 'below'; this.nodes[foot].face = Math.PI; }
    }
    // Arbeitsplätze
    const post = (x: number, z: number, zone: 0 | 1 | 3, tag: NavTag, side = 0, face = 0, y?: number) => {
      const s = this.snap(x, z, zone, y ?? (zone === 1 ? q.top : zone === 3 && lo ? lo.drop : undefined));
      if (!s) return -1;
      const i = this.add(s.x, s.z, zone, tag, side, face);
      this.attach(i);
      if (this.adj[i].length) return i;
      this.nodes.pop(); this.adj.pop();
      return -1;
    };
    const P = p.posts;
    post(P.helm.x + 0.7, P.helm.z - 0.2, 1, 'helm', 0, 0);
    post(-0.9, (q.z0 + q.z1) / 2, 1, 'helmMate', 0, Math.PI / 2);
    if (f) post(0, p.L / 2 - 1.7, 0, 'lookout', 0, 0, f.top); else post(0, mainZ1, 0, 'lookout', 0, 0, 0);
    for (const gz of P.guns) for (const side of [-1, 1]) {
      const hw = p.halfWidth(gz) * 0.85 - NAV.r - 0.55;
      post(side * hw, gz - 0.55, 0, 'gun', side, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    }
    for (const pm of P.pumps) post(pm.x, pm.z - 0.75, 0, 'pump', 0, 0, 0);
    if (lo && P.crate) post(P.crate.x * 0.4, P.crate.z, 3, 'crate', 0, P.crate.x > 0 ? Math.PI / 2 : -Math.PI / 2);
    if (lo) for (const b of P.breaches) {
      const i = post(b.x * 0.62, b.z, 3, 'breach', b.id, b.x > 0 ? Math.PI / 2 : -Math.PI / 2);
      if (i >= 0) this.breachNode.set(b.id, i);
    }
    // 5.0a-4: Belegnägel in vier Tau-Zonen statt zweier Plätze je Mastfuß (dort drängten sich die Matrosen); Blick genau auf Tau bzw. Nagel
    const pin = (i: number, rz: 1 | 2 | 3 | 4) => { if (i >= 0) this.ropeZone.set(i, rz); };
    const railX = (z: number) => p.halfWidth(z) * 0.85 - NAV.r - 0.12;
    const out = (side: number) => (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    // 4 · Mastfuß: je Mast ein Platz (Seite wechselt von Mast zu Mast), Blick zum Mast
    P.masts.forEach((mz, k) => { const side = k % 2 ? -1 : 1; pin(post(side * 0.95, mz + 0.9, 0, 'pins', side, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0), 4); });
    // 2 · Nagelbänke an den Wanten: je Mast beide Seiten an der Bordwand, Blick nach außen auf die Nagelbank
    for (const mz of P.masts) for (const side of [-1, 1]) { const z = mz - 0.7; pin(post(side * railX(z), z, 0, 'pins', side, out(side), 0), 2); }
    // 1 · Achterdeck: Klampen und Besan-Schoten an beiden Seiten
    for (const side of [-1, 1]) { const z = q.z0 + (q.z1 - q.z0) * 0.3; pin(post(side * railX(z), z, 1, 'pins', side, out(side)), 1); }
    // 3 · Bug: Klampen und Vorleinen an beiden Seiten (auf der Back, ohne Back am Bug des Hauptdecks)
    for (const side of [-1, 1]) {
      const z = f ? f.z0 + 0.9 : mainZ1 - 0.5;
      pin(post(side * railX(z) * 0.9, z, 0, 'pins', side, out(side) * 0.6, f ? f.top : 0), 3);
    }
    if (P.launchZ !== null) for (const side of [-1, 1]) post(side * (p.halfWidth(P.launchZ) * 0.55), P.launchZ, 0, 'launch', side, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
    if (P.capstanZ !== null) post(0.9, P.capstanZ + 0.4, 0, 'capstan', 0, -Math.PI / 2, 0);
    post((q.doorHalf ?? 0.6) + 0.55, q.z1 + 0.55, 0, 'cabinGuard', 0, 0, 0);
    // Reling (Fernkampf-Archetypen, Enterer, Lehnen, Ausschau): je Seite ein Platz je 4 m Hauptdeck, vier bis acht
    const mainZ0 = q.z1 + q.stairLen + 0.45;
    const railN = Math.max(4, Math.min(8, Math.round((mainZ1 - mainZ0) / 4)));
    for (const side of [-1, 1]) for (let k = 0; k < railN; k++) {
      const z = mainZ0 + (mainZ1 - mainZ0) * (0.15 + (0.7 * k) / (railN - 1));
      post(side * (p.halfWidth(z) * 0.85 - NAV.r - 0.08), z, 0, 'rail', side, side > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    }
    // Ruheplätze auf dem Achterdeck und der Back
    post(0.9, q.z0 + 1.1, 1, 'idle', 0, Math.PI);
    if (f) post(-0.8, f.z0 + 0.8, 0, 'idle', 0, 0, f.top);
    this.mend();
    this.flatLanes();
  }

  /** Zusammenhangs-Komponenten (Kennung je Knoten) */
  components(): { comp: Int32Array; sizes: number[] } {
    const n = this.nodes.length, comp = new Int32Array(n).fill(-1), sizes: number[] = [];
    for (let i = 0; i < n; i++) {
      if (comp[i] >= 0) continue;
      const id = sizes.length, st = [i];
      comp[i] = id;
      let c = 0;
      while (st.length) { const u = st.pop()!; c++; for (const e of this.adj[u]) if (comp[e.to] < 0) { comp[e.to] = id; st.push(e.to); } }
      sizes.push(c);
    }
    return { comp, sizes };
  }

  /** Getrennte Stücke über eine feine Rastersuche (10 cm) mit dem größten Stück verbinden; Zwischenpunkte werden Knoten */
  private mend() {
    for (let round = 0; round < 40; round++) {
      const { comp, sizes } = this.components();
      if (sizes.length <= 1) return;
      const main = sizes.indexOf(Math.max(...sizes));
      let progress = false;
      for (let c = 0; c < sizes.length; c++) {
        if (c === main) continue;
        // die Knoten des Stücks nach Nähe zu Knoten anderer Stücke gleicher Höhe probieren (die 12 nächsten)
        const mem: { i: number; d: number }[] = [];
        for (let i = 0; i < comp.length; i++) {
          if (comp[i] !== c) continue;
          const A = this.nodes[i];
          let d = Infinity;
          for (const n of this.nodes) if (comp[n.key] !== c && n.zone === A.zone && Math.abs(n.y - A.y) < 1e-3) d = Math.min(d, Math.hypot(n.x - A.x, n.z - A.z));
          if (d < 4.2) mem.push({ i, d });
        }
        mem.sort((u, v) => u.d - v.d);
        let ok = false;
        for (const m of mem.slice(0, 12)) { if (this.bridge(m.i, comp)) { ok = true; break; } }
        if (ok) { progress = true; break; }
      }
      if (!progress) break;
    }
    this.prune();
  }

  /** Abgeschlossene Taschen (unerreichbar, auch für die Spielfigur) entfernen: nur das größte Stück bleibt */
  private prune() {
    const { comp, sizes } = this.components();
    if (sizes.length <= 1) return;
    const main = sizes.indexOf(Math.max(...sizes));
    const map = new Int32Array(this.nodes.length).fill(-1);
    const nodes: NavNode[] = [], adj: NavEdge[][] = [];
    for (const n of this.nodes) if (comp[n.key] === main) { map[n.key] = nodes.length; nodes.push(n); }
    for (const n of nodes) adj.push(this.adj[n.key].filter((e) => map[e.to] >= 0).map((e) => ({ to: map[e.to], len: e.len, stair: e.stair, lane: e.lane })));
    for (const n of nodes) n.key = map[n.key];
    for (const [id, k] of [...this.breachNode]) { if (map[k] >= 0) this.breachNode.set(id, map[k]); else this.breachNode.delete(id); }
    const rz = [...this.ropeZone];
    this.ropeZone.clear();
    for (const [k, z] of rz) if (map[k] >= 0) this.ropeZone.set(map[k], z);
    this.nodes.length = 0; this.nodes.push(...nodes);
    this.adj.length = 0; this.adj.push(...adj);
  }

  /** Feine Breitensuche von Knoten i zum nächsten Knoten eines anderen Stücks (gleiche Zone und Höhe), Weg vereinfacht als Knotenkette */
  private bridge(i: number, comp: Int32Array): boolean {
    const A = this.nodes[i], p = this.plan, R = 4.2, C = 0.1, W = Math.round((R * 2) / C) + 1;
    const ox = A.x - R, oz = A.z - R;
    const targets: number[] = [];
    for (const n of this.nodes) if (comp[n.key] !== comp[i] && comp[n.key] >= 0 && n.zone === A.zone && Math.abs(n.y - A.y) < 1e-3 && Math.abs(n.x - A.x) < R && Math.abs(n.z - A.z) < R && this.adj[n.key].length) targets.push(n.key);
    if (!targets.length) return false;
    const free = new Int8Array(W * W).fill(-1), prev = new Int32Array(W * W).fill(-1);
    const ok = (k: number) => {
      if (free[k] < 0) { const x = ox + (k % W) * C, z = oz + Math.floor(k / W) * C; free[k] = navClear(p, x, z, A.zone) && Math.abs(deckLevel(p, x, z, A.zone) - A.y) < 1e-3 ? 1 : 0; }
      return free[k] === 1;
    };
    const start = Math.round((A.z - oz) / C) * W + Math.round((A.x - ox) / C);
    const q = [start];
    prev[start] = start;
    let hit = -1, hitCell = -1;
    for (let h = 0; h < q.length && hit < 0; h++) {
      const k = q[h], kx = k % W, kz = Math.floor(k / W), x = ox + kx * C, z = oz + kz * C;
      for (const t of targets) { const n = this.nodes[t]; if (Math.abs(n.x - x) < 0.12 && Math.abs(n.z - z) < 0.12) { hit = t; hitCell = k; break; } }
      if (hit >= 0) break;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const nx = kx + dx, nz = kz + dz;
        if (nx < 0 || nz < 0 || nx >= W || nz >= W) continue;
        const nk = nz * W + nx;
        if (prev[nk] >= 0 || !ok(nk)) continue;
        prev[nk] = k; q.push(nk);
      }
    }
    if (hit < 0) return false;
    // Weg rückwärts, dann gierig vereinfachen (Sichtlinie über `segmentOk`)
    const pts: { x: number; z: number }[] = [];
    for (let k = hitCell; ; k = prev[k]) { pts.push({ x: ox + (k % W) * C, z: oz + Math.floor(k / W) * C }); if (k === start) break; }
    pts.reverse();
    let cur = i;
    let at = 0;
    const probe = { x: 0, z: 0, zone: A.zone, y: A.y } as NavNode;
    while (at < pts.length - 1) {
      let j = pts.length - 1;
      const from = this.nodes[cur];
      for (; j > at + 1; j--) { probe.x = pts[j].x; probe.z = pts[j].z; if (this.segmentOk(from, probe)) break; }
      if (j === pts.length - 1) { probe.x = this.nodes[hit].x; probe.z = this.nodes[hit].z; if (this.segmentOk(from, probe)) { this.link(cur, hit); return true; } }
      const nn = this.add(pts[j].x, pts[j].z, A.zone);
      this.link(cur, nn);
      cur = nn; at = j;
    }
    this.link(cur, hit);
    return true;
  }

  /** neuen Knoten an die nächsten sichtbaren Rasterknoten hängen */
  private attach(i: number) {
    const a = this.nodes[i];
    const cand: { j: number; d: number }[] = [];
    for (let j = 0; j < this.nodes.length; j++) {
      if (j === i) continue;
      const b = this.nodes[j];
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d > NAV.link * 2.2 || b.zone !== a.zone || Math.abs(a.y - b.y) > 1e-3) continue;
      cand.push({ j, d });
    }
    cand.sort((u, v) => u.d - v.d);
    let n = 0;
    for (const c of cand) { if (n >= 4) break; if (this.segmentOk(a, this.nodes[c.j])) { this.link(i, c.j); n++; } }
  }

  /** Knoten mit einem Tag (Liste) */
  tagged(tag: NavTag): number[] { const out: number[] = []; for (const n of this.nodes) if (n.tag === tag) out.push(n.key); return out; }

  /** nächster Knoten zu (x, z) in einer Zone (nur mit Kanten) */
  nearest(x: number, z: number, zone: number): number {
    let best = -1, bd = Infinity;
    for (const n of this.nodes) {
      if (n.zone !== zone || this.adj[n.key].length === 0) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) { bd = d; best = n.key; }
    }
    return best;
  }

  /** Weg von a nach b (Dijkstra mit Binärhaufen, Knotenliste in `out` von a bis b); false = keiner */
  path(a: number, b: number, out: number[]): boolean {
    out.length = 0;
    if (a < 0 || b < 0) return false;
    if (a === b) { out.push(a); return true; }
    const dist = this.dist, prev = this.prev, done = this.done, h = this.heap;
    dist.fill(Infinity); prev.fill(-1); done.fill(0); h.length = 0;
    dist[a] = 0; this.hpush(a);
    while (h.length) {
      const u = this.hpop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === b) break;
      for (const e of this.adj[u]) {
        const nd = dist[u] + e.len;
        if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; this.hpush(e.to); }
      }
    }
    if (!Number.isFinite(dist[b])) return false;
    for (let u = b; u !== -1; u = prev[u]) out.push(u);
    out.reverse();
    return true;
  }

  private hpush(v: number) {
    const h = this.heap, d = this.dist;
    h.push(v);
    let i = h.length - 1;
    while (i > 0) { const pi = (i - 1) >> 1; if (d[h[pi]] <= d[h[i]]) break; const t = h[pi]; h[pi] = h[i]; h[i] = t; i = pi; }
  }

  private hpop(): number {
    const h = this.heap, d = this.dist, top = h[0], last = h.pop()!;
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < h.length && d[h[l]] < d[h[m]]) m = l;
        if (r < h.length && d[h[r]] < d[h[m]]) m = r;
        if (m === i) break;
        const t = h[m]; h[m] = h[i]; h[i] = t; i = m;
      }
    }
    return top;
  }

  /** Alle Knoten mit Kanten erreichbar von `from` (Prüfung: Zusammenhang) */
  reachable(from: number): number {
    const seen = new Uint8Array(this.nodes.length), st = [from];
    seen[from] = 1;
    let c = 0;
    while (st.length) { const u = st.pop()!; c++; for (const e of this.adj[u]) if (!seen[e.to]) { seen[e.to] = 1; st.push(e.to); } }
    return c;
  }
}

/** Nav-Plan aus dem Gold-Master-Bauplan einer Klasse (Tests, Werkzeuge) */
export function navPlanOf(gm: {
  L: number; quarter: NavQuarter; fore: NavFore; lower: LowerDeck; blockers: readonly NavBlocker[]; points: { helm: readonly number[]; capstan: readonly number[] | null };
  damage: { pumps: readonly { stand: readonly number[] }[]; crate: { stand: readonly number[] } }; sockets: readonly { i: number; inner: readonly number[] }[];
  masts: readonly { z: number }[]; deckLife: { centre: { z: number } | null }; ports: readonly { z: number }[];
}, halfWidth: (z: number) => number, openPorts: readonly number[]): NavPlan {
  return {
    L: gm.L, halfWidth, quarter: gm.quarter, fore: gm.fore, lower: gm.lower, gm: true, blockers: gm.blockers,
    posts: {
      helm: { x: gm.points.helm[0], z: gm.points.helm[2] },
      guns: openPorts.map((i) => gm.ports[i]?.z).filter((z): z is number => typeof z === 'number'),
      pumps: gm.damage.pumps.map((p) => ({ x: p.stand[0], z: p.stand[2] + 0.75 })),
      crate: { x: gm.damage.crate.stand[0], z: gm.damage.crate.stand[2] },
      breaches: gm.sockets.map((s) => ({ id: s.i, x: s.inner[0], z: s.inner[2] })),
      masts: gm.masts.map((m) => m.z),
      launchZ: gm.deckLife.centre?.z ?? null,
      capstanZ: gm.points.capstan ? gm.points.capstan[2] : null,
    },
  };
}
