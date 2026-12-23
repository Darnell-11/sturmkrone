/**
 * 6.0 – Leben der Häfen: aus dem, was auf einer Insel wirklich steht (Marktstände, Häuser, Lager, Frachtstapel, Netzgestelle, Stege), entsteht ihr
 * Inselleben-Bauplan von selbst: Wegenetz, Haustüren, Standplätze, Gesprächsrunden vor der Schenke, Streifenrunde der Wache, Strecken der
 * Kistenträger. Rein und deterministisch (keine Zufallsquelle außer der Inselkennung), ohne three.js; dieselbe Engine wie Ankerglück
 * (`islandLife.ts`) führt den Bauplan aus.
 *
 * Verfahren: Raster um den Steg, Ausbreitung vom Stegfuß über alles, was ein Mensch begehen kann (frei von Hindernissen, keine Stufe über
 * `HARBOR_PLAN.step`), Plätze nur auf erreichten Zellen. Die Wege sind die Rückwege aller Plätze zum Stegfuß, begradigt, wo freie Sicht ist.
 * In Teilschritten (Generator), damit kein Bild stockt.
 */
import type { CarryEnd, CarryRoute, DoorAnchor, FillRoleDef, IslandLifeBlueprint, LifeZone, P2, PatrolLoop, Spot } from './islandLifeBlueprint';
import { hashN } from './npcSchedule';

export const HARBOR_PLAN = {
  /** Zellgröße, halbe Kantenlänge des Rasters (m) */
  cell: 0.75, half: 45,
  /** Freiraum einer Zelle und eines Wegs (Abstand zu Hindernissen, m); die Figur selbst hat 0,30 m */
  clear: 0.42, pathClear: 0.33,
  /** höchste Stufe zwischen zwei Zellen, tiefster begehbarer Boden über dem Meer (m) */
  step: 0.42, dry: 0.55,
  /** Zellen je Teilschritt */
  chunk: 160,
  /** höchstens so viele Marktstände, Türen, Frachtplätze, Träger */
  stalls: 3, doors: 8, cargo: 6, porters: 2,
} as const;

export interface HarborProp { k: string; x: number; y: number; z: number; yaw: number; s: number; sx?: number; sz?: number }
export interface HarborPier { ax: number; az: number; bx: number; bz: number; hw: number; y: number }
/** Hindernis in Inselkoordinaten (Kreis oder gedrehtes Rechteck, wie `Blocker`) */
export interface HarborBlock { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number }
export interface HarborScene {
  id: string;
  props: readonly HarborProp[];
  pier: HarborPier;
  blocks: readonly HarborBlock[];
  /** Laufhöhe (Inselkoordinaten) wie bei den Bewohnern: `y` = Füße des Läufers (Schwellen und Veranden) */
  height(x: number, z: number, y?: number): number;
  /** drückt dort etwas den Läufer weg, das kein Hindernis der Liste ist (Podest eines Vorbaus, Dachteile)? */
  solid(x: number, z: number, y: number): boolean;
  /** Tür eines Hauses im Objektraum: Mitte des Türblatts [x, z]; null = Bauwerk ohne Tür */
  door(k: string): readonly [number, number] | null;
  /** halbe Tiefe und halbe Breite eines Bauteils (m, Maßstab 1) */
  size(k: string): { w: number; d: number };
}

const STALL = /stand$/, HOUSE = /^(k:haus_|k:kontor|k:speicher|h:(blockhuette|strohhuette|kolonialhaus|toskanahaus))/, STORE = /^k:(kontor|speicher)/;
/** Reihenfolge der Schenke: das ansehnlichste Wohnhaus am Hafen */
const TAVERN = /^(h:kolonialhaus|h:toskanahaus|k:haus_ost_a|k:haus_c|k:haus_nord_b|k:haus_b|k:haus_a|k:haus_ost_b|k:haus_nord_a|h:blockhuette|h:strohhuette)/;
const CARGO = /^h:(kiste|fass|getreidesaecke)$/, NET = /^k:netzgestell/, LAMP = /^k:laternenmast/;

interface Bucket { [k: number]: HarborBlock[] }

class Terrain {
  readonly n: number;
  readonly h: Float32Array;
  /** 0 unbekannt, 1 offen, 2 fertig, 3 gesperrt */
  readonly st: Uint8Array;
  readonly dist: Float32Array;
  readonly from: Int32Array;
  readonly x0: number;
  readonly z0: number;
  private buckets: Bucket = {};
  /** Umkreis der Häuser: nur dort lohnt die teure Prüfung der Podeste [x, z, r²] */
  private houses: number[] = [];
  constructor(readonly sc: HarborScene, cx: number, cz: number) {
    const C = HARBOR_PLAN.cell;
    this.n = Math.ceil((HARBOR_PLAN.half * 2) / C);
    this.x0 = cx - (this.n * C) / 2; this.z0 = cz - (this.n * C) / 2;
    const N = this.n * this.n;
    this.h = new Float32Array(N).fill(NaN); this.st = new Uint8Array(N); this.dist = new Float32Array(N).fill(Infinity); this.from = new Int32Array(N).fill(-1);
    const H = HARBOR_PLAN.half + 6;
    for (const p of sc.props) if (HOUSE.test(p.k) && Math.abs(p.x - cx) < H + 8 && Math.abs(p.z - cz) < H + 8) { const s = sc.size(p.k), r = Math.hypot(s.w, s.d) * Math.max(p.sx ?? p.s, p.sz ?? p.s) + 2.5; this.houses.push(p.x, p.z, r * r); }
    for (const b of sc.blocks) {
      const R = b.r + 1;
      if (Math.abs(b.x - cx) > H + R || Math.abs(b.z - cz) > H + R) continue;
      for (let i = Math.floor((b.x - R) / 4); i <= Math.floor((b.x + R) / 4); i++) for (let j = Math.floor((b.z - R) / 4); j <= Math.floor((b.z + R) / 4); j++) (this.buckets[i * 4096 + j] ??= []).push(b);
    }
  }
  px(i: number) { return this.x0 + ((i % this.n) + 0.5) * HARBOR_PLAN.cell; }
  pz(i: number) { return this.z0 + (Math.floor(i / this.n) + 0.5) * HARBOR_PLAN.cell; }
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / HARBOR_PLAN.cell), j = Math.floor((z - this.z0) / HARBOR_PLAN.cell);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  /** Kreis mit Radius r frei von Hindernissen? */
  free(x: number, z: number, r: number) {
    const l = this.buckets[Math.floor(x / 4) * 4096 + Math.floor(z / 4)];
    if (!l) return true;
    for (let i = 0; i < l.length; i++) {
      const b = l[i], dx = x - b.x, dz = z - b.z;
      if (dx * dx + dz * dz > (b.r + r) ** 2) continue;
      if (b.hw === undefined) return false;
      const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), ex = Math.max(0, Math.abs(dx * c - dz * s) - b.hw), ez = Math.max(0, Math.abs(dx * s + dz * c) - (b.hd ?? 0));
      if (ex * ex + ez * ez < r * r) return false;
    }
    return true;
  }
  /** Podest oder Vorbau, der den Läufer auf Höhe `y` wegdrückt? */
  wall(x: number, z: number, y: number) { return this.nearHouse(x, z) && this.sc.solid(x, z, y); }
  private nearHouse(x: number, z: number) {
    const h = this.houses;
    for (let i = 0; i < h.length; i += 3) if ((h[i] - x) ** 2 + (h[i + 1] - z) ** 2 < h[i + 2]) return true;
    return false;
  }
  ok(i: number) { return i >= 0 && this.st[i] === 2; }

  /** Ausbreitung vom Startpunkt (Kosten = Weglänge); ein `yield` je `chunk` Zellen */
  *flood(sx: number, sz: number): Generator<void> {
    const n = this.n, C = HARBOR_PLAN.cell, heap: number[] = [], key: number[] = [], D = this.dist;
    const swap = (a: number, b: number) => { const t = heap[a], u = key[a]; heap[a] = heap[b]; key[a] = key[b]; heap[b] = t; key[b] = u; };
    const push = (c: number) => { let k = heap.push(c) - 1; key.push(D[c]); while (k > 0) { const p = (k - 1) >> 1; if (key[p] <= key[k]) break; swap(p, k); k = p; } };
    const pop = () => {
      const c = heap[0], e = heap.length - 1;
      swap(0, e); heap.pop(); key.pop();
      for (let k = 0; ;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < e && key[l] < key[m]) m = l; if (r < e && key[r] < key[m]) m = r; if (m === k) break; swap(m, k); k = m; }
      return c;
    };
    let s = -1, best = 9;
    for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) {
      const i = this.at(sx + di * C, sz + dj * C);
      if (i < 0) continue;
      const x = this.px(i), z = this.pz(i), d = Math.hypot(x - sx, z - sz), h = this.sc.height(x, z);
      if (d < best && h > HARBOR_PLAN.dry && this.free(x, z, HARBOR_PLAN.clear)) { best = d; s = i; this.h[i] = h; }
    }
    if (s < 0) return;
    D[s] = 0; this.st[s] = 1; push(s);
    let k = 0;
    while (heap.length) {
      const c = pop();
      if (this.st[c] === 2) continue;
      this.st[c] = 2;
      if (++k % HARBOR_PLAN.chunk === 0) yield;
      const ci = c % n, cj = (c - ci) / n, hc = this.h[c], x = this.px(c), z = this.pz(c);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= n || j >= n) continue;
        const m = j * n + i;
        if (this.st[m] >= 2) continue;
        const X = x + di * C, Z = z + dj * C;
        if (this.st[m] === 0) {
          if (!this.free(X, Z, HARBOR_PLAN.clear)) { this.st[m] = 3; continue; }
          const h = this.sc.height(X, Z, hc);
          if (!(h > HARBOR_PLAN.dry) || this.wall(X, Z, h)) { this.st[m] = 3; continue; }
          this.h[m] = h;
        }
        const diag = di !== 0 && dj !== 0;
        if (Math.abs(this.h[m] - hc) > HARBOR_PLAN.step * (diag ? 1.25 : 1)) continue;
        if (diag && !this.free(x + di * C * 0.5, z + dj * C * 0.5, HARBOR_PLAN.pathClear)) continue;
        const d = D[c] + (diag ? 1.4142 : 1) * C;
        if (d >= D[m] - 1e-6) continue;
        D[m] = d; this.from[m] = c;
        this.st[m] = 1;
        push(m);
      }
    }
  }

  /** gerade Strecke frei und ohne Stufe begehbar? */
  sight(ax: number, az: number, bx: number, bz: number): boolean {
    const L = Math.hypot(bx - ax, bz - az), k = Math.max(1, Math.ceil(L / 0.3));
    let prev = NaN, y = this.h[this.at(ax, az)];
    for (let i = 0; i <= k; i++) {
      const x = ax + ((bx - ax) * i) / k, z = az + ((bz - az) * i) / k, c = this.at(x, z);
      if (!this.ok(c) || !this.free(x, z, HARBOR_PLAN.pathClear)) return false;
      const h = this.h[c];
      if (Math.abs(h - prev) > HARBOR_PLAN.step) return false;
      prev = h;
    }
    // Podeste zuletzt (teuer): nur auf Strecken, die sonst frei sind
    if (this.houses.length) for (let i = 0; i <= k; i++) {
      const x = ax + ((bx - ax) * i) / k, z = az + ((bz - az) * i) / k, h = this.h[this.at(x, z)];
      if (this.nearHouse(x, z)) { y = this.sc.height(x, z, y); if (Math.abs(y - h) > HARBOR_PLAN.step || this.sc.solid(x, z, y)) return false; } else y = h;
    }
    return true;
  }
}

export interface HarborPlan { bp: IslandLifeBlueprint; /** Mitte des Hafenlebens (Inselkoordinaten) */ cx: number; cz: number; /** Prüfungen */ cells: number }

const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

/** Bauplan eines Hafens (Generator: Teilschritte); null = dort ist kein Platz für Leute */
export function* harborPlanSteps(sc: HarborScene): Generator<void, HarborPlan | null> {
  const P = sc.pier, H = HARBOR_PLAN;
  let seed = 7;
  for (let i = 0; i < sc.id.length; i++) seed = hashN(seed, sc.id.charCodeAt(i), i);
  // Landende des Stegs (näher an der Inselmitte), Richtung landeinwärts
  const flip = Math.hypot(P.ax, P.az) > Math.hypot(P.bx, P.bz);
  const rx = flip ? P.bx : P.ax, rz = flip ? P.bz : P.az, tx = flip ? P.ax : P.bx, tz = flip ? P.az : P.bz;
  const pl = Math.max(1, Math.hypot(tx - rx, tz - rz)), ix = (rx - tx) / pl, iz = (rz - tz) / pl;
  // Rastermitte: 20 m landeinwärts vom Stegfuß – Steg, Kai, Markt und erste Häuserreihen
  const cx = rx + ix * 20, cz = rz + iz * 20;
  const T = new Terrain(sc, cx, cz);
  yield;
  yield* T.flood(rx + ix * 1.2, rz + iz * 1.2);
  let cells = 0;
  for (let i = 0; i < T.st.length; i++) if (T.st[i] === 2) cells++;
  if (cells < 150) return null;
  const near = sc.props.filter((p) => Math.abs(p.x - cx) < H.half && Math.abs(p.z - cz) < H.half);
  const dRoot = (x: number, z: number) => Math.hypot(x - rx, z - rz);

  // ---- Platzsuche: nächste erreichte Zelle, mit Abstand zu schon vergebenen Plätzen
  const used: [number, number, number][] = [];
  const spot = (x: number, z: number, max: number, room = 0.95, test?: (x: number, z: number, i: number) => boolean): P2 | null => {
    const R = Math.ceil(max / H.cell);
    let b = -1, bd = max;
    for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const i = T.at(x + di * H.cell, z + dj * H.cell);
      if (!T.ok(i)) continue;
      const X = T.px(i), Z = T.pz(i), d = Math.hypot(X - x, Z - z);
      if (d >= bd || used.some((u) => Math.hypot(u[0] - X, u[1] - Z) < room + u[2]) || (test && !test(X, Z, i))) continue;
      bd = d; b = i;
    }
    if (b < 0) return null;
    const X = T.px(b), Z = T.pz(b);
    used.push([X, Z, 0]);
    return [X, Z];
  };
  const loc = (p: HarborProp, lx: number, lz: number): P2 => {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), X = lx * (p.sx ?? p.s), Z = lz * (p.sz ?? p.s);
    return [p.x + X * c + Z * s, p.z - X * s + Z * c];
  };
  const look = (x: number, z: number, X: number, Z: number) => Math.atan2(X - x, Z - z);
  const onPier = (x: number, z: number) => { const t = (x - rx) * -ix + (z - rz) * -iz; return t > 0.5 && Math.abs((x - rx) * iz - (z - rz) * ix) < P.hw + 0.2; };

  // ---- Marktstände: Händler dahinter, Kundschaft davor
  const vendor: Spot[] = [], buyer: Spot[] = [];
  const stalls = near.filter((p) => STALL.test(p.k)).sort((a, b) => dRoot(a.x, a.z) - dRoot(b.x, b.z)).slice(0, H.stalls);
  for (const p of stalls) {
    const s = sc.size(p.k), back = loc(p, 0, -(s.d + 0.55)), v = spot(back[0], back[1], 1.1, 0.8);
    // Rückseite verstellt: der Händler steht neben seinem Stand
    const side = v ?? spot(...loc(p, s.w + 0.6, 0.1), 1.1, 0.8) ?? spot(...loc(p, -s.w - 0.6, 0.1), 1.1, 0.8);
    if (!side) continue;
    const f = loc(p, 0, 1.2);
    vendor.push([side[0], side[1], look(side[0], side[1], f[0], f[1])]);
    for (const o of [-0.55, 0.6]) { const q = loc(p, o, s.d + 0.85), b = spot(q[0], q[1], 0.8, 0.7); if (b) buyer.push([b[0], b[1], look(b[0], b[1], p.x, p.z)]); }
  }
  yield;

  // ---- Häuser: Türen, Schenke, Lager
  const houses = near.filter((p) => HOUSE.test(p.k)).sort((a, b) => dRoot(a.x, a.z) - dRoot(b.x, b.z));
  const doors: (DoorAnchor & { p: HarborProp })[] = [];
  for (const p of houses) {
    if (doors.length >= H.doors) break;
    const d = sc.door(p.k);
    if (!d) continue;
    const at = loc(p, d[0], d[1] + 0.55), q = spot(at[0], at[1], 1.5, 0.4, (x, z) => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return (x - p.x) * s + (z - p.z) * c > d[1] * (p.sz ?? p.s) - 0.4; });
    if (q) doors.push({ x: q[0], z: q[1], yaw: p.yaw + Math.PI, p });
  }
  if (!doors.length) {
    // Steg ohne Haus (Lände einer großen Insel): nach Feierabend geht es ins Inselinnere, bis ans Ende des erreichbaren Bodens
    let b = -1;
    for (let i = 0; i < T.st.length; i++) if (T.st[i] === 2 && (T.px(i) - rx) * ix + (T.pz(i) - rz) * iz > 12 && T.dist[i] < 75 && (b < 0 || T.dist[i] > T.dist[b])) b = i;
    if (b >= 0) doors.push({ x: T.px(b), z: T.pz(b), yaw: Math.atan2(ix, iz), p: { k: 'weg', x: T.px(b), y: 0, z: T.pz(b), yaw: Math.atan2(-ix, -iz), s: 1 } });
  }
  const rank = (k: string) => { const m = ['h:kolonialhaus', 'h:toskanahaus', 'k:haus_ost_a', 'k:haus_c', 'k:haus_nord_b', 'k:haus_b', 'k:haus_a']; const i = m.indexOf(k); return i < 0 ? m.length : i; };
  const inn = doors.filter((d) => TAVERN.test(d.p.k)).sort((a, b) => rank(a.p.k) + dRoot(a.x, a.z) / 14 - rank(b.p.k) - dRoot(b.x, b.z) / 14)[0] ?? doors[0];

  // ---- Gesprächsrunden: vor der Schenke, am Markt, am Stegfuß (rundum frei, 1,5 m)
  const talk: Spot[] = [];
  const round = (x: number, z: number, max: number) => {
    const c = spot(x, z, max, 2.1, (X, Z, i) => {
      if (onPier(X, Z)) return false;
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, m = T.at(X + Math.sin(a) * 1.1, Z + Math.cos(a) * 1.1); if (!T.ok(m) || Math.abs(T.h[m] - T.h[i]) > 0.3) return false; }
      return true;
    });
    if (!c) return false;
    used[used.length - 1][2] = 1;
    talk.push([c[0], c[1], (hashN(seed, talk.length, 9) % 628) / 100]);
    return true;
  };
  /** abends steht man im Licht: Runden rücken an die nächste Laterne heran (sonst plaudert nachts niemand zu erkennen) */
  const lamps = near.filter((p) => LAMP.test(p.k));
  const lit = (x: number, z: number, max: number, reach: number) => {
    let l: HarborProp | null = null, d = reach;
    for (const p of lamps) { const e = Math.hypot(p.x - x, p.z - z); if (e < d) { d = e; l = p; } }
    if (!l || d < 2.4) return round(x, z, max);
    return round(l.x + ((x - l.x) / d) * 2, l.z + ((z - l.z) / d) * 2, 2.6) || round(x, z, max);
  };
  if (inn) {
    const f = Math.sin(inn.p.yaw), g = Math.cos(inn.p.yaw);
    lit(inn.x + f * 2.6 + g * 1.6, inn.z + g * 2.6 - f * 1.6, 4, 11);
    round(inn.x + f * 3.4 - g * 2.6, inn.z + g * 3.4 + f * 2.6, 4);
  }
  if (stalls.length) { let mx = 0, mz = 0; for (const s of stalls) { mx += s.x / stalls.length; mz += s.z / stalls.length; } round(mx, mz, 9); }
  else round(rx + ix * 18, rz + iz * 18, 10);
  lit(rx + ix * 6 + iz * 4, rz + iz * 6 - ix * 4, 6, 14);
  yield;
  // Abendrunden: nur Plätze im Licht (Laterne bis 4,5 m, Haustür der Schenke); zu wenige, dann kommen die nächsten Laternen am Steg dazu
  const bright = (t: Spot) => lamps.some((p) => Math.hypot(p.x - t[0], p.z - t[1]) < 4.5) || (!!inn && Math.hypot(inn.x - t[0], inn.z - t[1]) < 5.5);
  const dusk = talk.filter(bright);
  for (const p of lamps.map((l) => [dRoot(l.x, l.z), l] as const).sort((a, b) => a[0] - b[0]).slice(0, 5)) {
    if (dusk.length >= 3) break;
    const l = p[1], d = Math.max(0.1, p[0]);
    if (p[0] > 45 || dusk.some((t) => Math.hypot(t[0] - l.x, t[1] - l.z) < 6)) continue;
    if (round(l.x + ((rx + ix * 8 - l.x) / d) * 1.9, l.z + ((rz + iz * 8 - l.z) / d) * 1.9, 2.8)) { const t = talk[talk.length - 1]; if (bright(t)) dusk.push(t); }
    yield;
  }

  // ---- Fracht: Plätze an Kisten- und Fassstapeln, Netze, Reling des Stegs
  const cargo: Spot[] = [], nets: Spot[] = [], rail: Spot[] = [];
  const goods = near.filter((p) => CARGO.test(p.k) && Math.abs(p.y - sc.height(p.x, p.z)) < 0.6).sort((a, b) => dRoot(a.x, a.z) - dRoot(b.x, b.z));
  const heaps: HarborProp[] = [];
  for (const g of goods) { if (heaps.length < H.cargo && !heaps.some((h) => Math.hypot(h.x - g.x, h.z - g.z) < 3.2)) heaps.push(g); }
  for (const g of heaps) { const q = spot(g.x, g.z, 2.2, 0.9); if (q) cargo.push([q[0], q[1], look(q[0], q[1], g.x, g.z)]); }
  for (const p of near) if (NET.test(p.k) && nets.length < 2) { const q = spot(p.x, p.z, 2.4, 0.9); if (q) nets.push([q[0], q[1], look(q[0], q[1], p.x, p.z)]); }
  for (const [t, side] of [[0.94, 1], [0.7, -1], [0.45, 1], [0.24, -1]] as const) {
    const d = pl * t, sx = rx - ix * d + iz * (P.hw - 0.7) * side, sz = rz - iz * d - ix * (P.hw - 0.7) * side, q = spot(sx, sz, 1.4, 1.1, (x, z) => onPier(x, z));
    if (q) rail.push([q[0], q[1], Math.atan2(iz * side, -ix * side)]);
  }
  yield;

  // ---- Träger: vom Lager (oder Frachtstapel) an Land hinaus auf den Steg
  const carry: CarryRoute[] = [];
  const stores = doors.filter((d) => STORE.test(d.p.k)).map((d) => ({ x: d.x + Math.sin(d.p.yaw) * 1.4, z: d.z + Math.cos(d.p.yaw) * 1.4, X: d.x, Z: d.z }));
  const landEnds = [...stores, ...heaps.filter((g) => !onPier(g.x, g.z) && dRoot(g.x, g.z) > 7).map((g) => ({ x: g.x, z: g.z, X: g.x, Z: g.z }))];
  const setDown = (X: number, Z: number, h: number) => {
    const c = T.at(X, Z);
    return T.ok(c) && Math.abs(T.h[c] - h) < 0.12 && Math.abs(sc.height(X, Z) - h) < 0.12 && T.free(X, Z, 0.27) && !used.some((u) => u[2] < 1 && Math.hypot(u[0] - X, u[1] - Z) < 0.55);
  };
  /** Ablageplätze: zwei Stellen vor den Füßen des Trägers, möglichst zur Seite des Lagers bzw. zur Stegkante hin */
  const end = (x: number, z: number, max: number, wantYaw: number | null, pier: boolean): CarryEnd | null => {
    let got: CarryEnd | null = null;
    const q = spot(x, z, max, 1.2, (X, Z, i) => {
      if (onPier(X, Z) !== pier) return false;
      const base = wantYaw ?? look(X, Z, x, z);
      for (let k = 0; k < 12; k++) {
        const yaw = base + ((k & 1 ? 1 : -1) * Math.ceil(k / 2) * Math.PI) / 6;
        const s: Spot[] = [];
        for (const o of [-0.72, 0.72]) { const a = yaw + o, sx = X + Math.sin(a) * CARRY_REACH, sz = Z + Math.cos(a) * CARRY_REACH; if (setDown(sx, sz, T.h[i])) s.push([sx, sz, a + ((hashN(seed, i, k) % 40) - 20) / 100]); }
        if (s.length === 2) { got = { at: [X, Z, wrap(yaw)], slots: [s[0], s[1]] }; return true; }
        if (pier && k > 3) break;
      }
      return false;
    });
    if (!q || !got) return null;
    const g = got as CarryEnd;
    for (const s of g.slots) used.push([s[0], s[1], 0]);
    return g;
  };
  for (let r = 0; r < H.porters && landEnds.length; r++) {
    let A: CarryEnd | null = null;
    while (landEnds.length && !A) { const e = landEnds.shift()!; A = end(e.x, e.z, 3, look(e.x, e.z, e.X, e.Z) || null, false); }
    if (!A) break;
    const side = r ? -1 : 1;
    let B: CarryEnd | null = null;
    for (const t of r ? [0.42, 0.55, 0.3] : [0.8, 0.68, 0.5]) { const d = pl * t; B ??= end(rx - ix * d + iz * (P.hw * 0.35) * side, rz - iz * d - ix * (P.hw * 0.35) * side, 1.6, Math.atan2(iz * side, -ix * side), true); }
    if (B) carry.push({ id: `traeger_${r + 1}`, a: A, b: B, loads: r ? ['fass', 'kiste', 'fass'] : ['kiste', 'fass', 'kiste'] });
  }
  yield;

  // ---- Streife: Stegkopf – Stegfuß – Markt – Schenke – Lager; Posten an einer Haustür
  const loopPts: P2[] = [];
  const mark = (x: number, z: number, max: number, test?: (x: number, z: number, i: number) => boolean) => { const q = spot(x, z, max, 0, test); if (q) { used.pop(); if (!loopPts.some((l) => Math.hypot(l[0] - q[0], l[1] - q[1]) < 5)) loopPts.push(q); } };
  mark(rx - ix * (pl - 2.2), rz - iz * (pl - 2.2), 2); mark(rx + ix * 3, rz + iz * 3, 4);
  if (talk[0]) mark(talk[0][0] + 2.4, talk[0][1] + 1.2, 5);
  if (stalls[0]) mark(...loc(stalls[0], 0.4, 4), 4);
  for (const d of doors.slice(0, 5)) mark(d.x + Math.sin(d.p.yaw) * 2.6, d.z + Math.cos(d.p.yaw) * 2.6, 3);
  const far = heaps[heaps.length - 1]; if (far) mark(far.x, far.z, 4);
  // im Kreis ordnen (Winkel um den Schwerpunkt) – die Runde läuft um den Hafen, nicht kreuz und quer
  const land = loopPts.filter((p) => !onPier(p[0], p[1])), tip = loopPts.filter((p) => onPier(p[0], p[1]));
  let gx = 0, gz = 0; for (const p of land) { gx += p[0] / land.length; gz += p[1] / land.length; }
  land.sort((a, b) => Math.atan2(a[0] - gx, a[1] - gz) - Math.atan2(b[0] - gx, b[1] - gz));
  let k0 = 0; land.forEach((p, i) => { if (dRoot(p[0], p[1]) < dRoot(land[k0][0], land[k0][1])) k0 = i; });
  const ring = [...land.slice(k0), ...land.slice(0, k0)], loop: P2[] = [...tip, ...ring];
  const postAt: Spot = inn ? [inn.x + Math.sin(inn.p.yaw) * 0.9, inn.z + Math.cos(inn.p.yaw) * 0.9, inn.p.yaw] : [rx + ix * 2, rz + iz * 2, Math.atan2(-ix, -iz)];
  const post = spot(postAt[0], postAt[1], 3, 0.5);
  const patrols: PatrolLoop[] = loop.length >= 2 ? [{ id: 'hafen', pts: loop, post: post ? [post[0], post[1], postAt[2]] : [loop[0][0], loop[0][1], postAt[2]] }] : [];

  // ---- Wegenetz: Rückwege aller Plätze zum Stegfuß; Abzweige bleiben Knoten, dazwischen begradigt
  const targets: P2[] = [];
  const add = (l: readonly (Spot | P2)[]) => { for (const p of l) targets.push([p[0], p[1]]); };
  add(vendor); add(buyer); add(talk); add(cargo); add(nets); add(rail); add(loop); add(doors.map((d) => [d.x, d.z] as P2));
  for (const c of carry) { add([c.a.at, c.b.at]); }
  for (const p of patrols) add([p.post]);
  const deg = new Map<number, number>(), fixed = new Set<number>();
  for (const t of targets) {
    let c = T.at(t[0], t[1]);
    if (!T.ok(c)) continue;
    fixed.add(c);
    while (c >= 0 && !deg.has(c)) { deg.set(c, 0); const f = T.from[c]; if (f >= 0 && deg.has(f)) fixed.add(f); c = f; }
  }
  yield;
  const paths: { id: string; pts: P2[] }[] = [], nodes: P2[] = [];
  const node = (x: number, z: number) => { if (!nodes.some((q) => Math.abs(q[0] - x) + Math.abs(q[1] - z) < 0.02)) nodes.push([x, z]); };
  let looks = 0;
  for (const s of fixed) {
    const chain = [s];
    let c = T.from[s];
    while (c >= 0) { chain.push(c); if (fixed.has(c)) break; c = T.from[c]; }
    if (chain.length < 2) { node(T.px(s), T.pz(s)); continue; }
    const pts: P2[] = [[T.px(s), T.pz(s)]];
    for (let i = 0; i < chain.length - 1;) {
      let j = Math.min(chain.length - 1, i + 28);
      while (j > i + 1 && !T.sight(T.px(chain[i]), T.pz(chain[i]), T.px(chain[j]), T.pz(chain[j]))) { j--; if (++looks % 5 === 0) yield; }
      pts.push([T.px(chain[j]), T.pz(chain[j])]); i = j;
    }
    for (const p of pts) node(p[0], p[1]);
    paths.push({ id: `w${paths.length}`, pts });
  }
  yield;
  // Querverbindungen: nahe Knoten verschiedener Äste mit freier Sicht (sonst liefen Leute für drei Meter über den Stegfuß)
  const dOf = (p: P2) => T.dist[T.at(p[0], p[1])];
  let cross = 0;
  for (let i = 0; i < nodes.length && cross < 90; i++) {
    let made = 0;
    for (let j = i + 1; j < nodes.length && made < 3; j++) {
      const a = nodes[i], b = nodes[j], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (d < 0.8 || d > 9) continue;
      // Umweg über den Baum höchstens dOf(a) + dOf(b); lohnt sich die Abkürzung?
      if (dOf(a) + dOf(b) < d * 2.2) continue;
      if (++looks % 5 === 0) yield;
      if (!T.sight(a[0], a[1], b[0], b[1])) continue;
      paths.push({ id: `q${cross++}`, pts: [a, b] }); made++;
    }
    if (i % 3 === 2) yield;
  }

  // ---- Bevölkerung
  const zone = (id: string, kind: LifeZone['kind'], spots: Spot[], more: Partial<LifeZone> = {}): LifeZone => ({ id, kind, spots, ...more });
  const zones: LifeZone[] = [zone('stand', 'stand', vendor), zone('kunden', 'stand', buyer), zone('runde', 'talk', talk), zone('abend', 'talk', dusk), zone('fracht', 'work', cargo), zone('netz', 'work', nets, { clip: 'net' }), zone('reling', 'stand', rail)];
  const roles: FillRoleDef[] = [];
  const eve = dusk.length >= 2 ? ['abend'] : dusk.length ? ['abend', 'abend', 'runde'] : ['runde'];
  const day = (zonesA: string[], act: 'work' | 'stand' | 'carry', a: number, m: number, zonesE: string[], e: number, n: number) => ({
    morgen: { zones: zonesA, act, out: a }, mittag: { zones: zonesA, act, out: m }, abend: { zones: zonesE, act: 'stand' as const, out: e }, nacht: { zones: zonesE, act: 'stand' as const, out: n },
  });
  if (carry.length) roles.push({ role: 'dock', count: carry.length, npc: 'buerger', speed: [1.15, 1.35], scale: [0.98, 1.08], hardy: true, schedule: day(['fracht'], 'carry', 1, 1, eve, 0.6, 0), rain: [], orkan: [] });
  if (cargo.length + nets.length) roles.push({ role: 'dock', count: Math.min(3, cargo.length + nets.length), npc: 'buerger', speed: [1.1, 1.4], scale: [0.98, 1.08], hardy: true, schedule: day(['fracht', 'netz', 'fracht'], 'work', 0.95, 0.95, eve, 0.4, 0), rain: [], orkan: [] });
  if (talk.length) roles.push({ role: 'seemann', count: Math.min(5, talk.length * 2), npc: 'pirat', speed: [1.05, 1.35], scale: [0.96, 1.08], schedule: day(['runde', 'runde', 'reling'], 'stand', 0.7, 0.95, eve, 0.95, 0.45), rain: [], orkan: [] });
  if (patrols.length) roles.push({ role: 'wache', count: 2, npc: 'marine', speed: [1.0, 1.15], scale: [1.0, 1.07], hardy: true, schedule: { morgen: { zones: [], act: 'patrol', out: 1 }, mittag: { zones: [], act: 'patrol', out: 1 }, abend: { zones: [], act: 'patrol', out: 1 }, nacht: { zones: [], act: 'patrol', out: 1 } }, rain: [], orkan: [] });
  if (vendor.length) roles.push({ role: 'kunde', count: vendor.length, npc: 'buerger', speed: [0.95, 1.2], scale: [0.94, 1.04], hardy: true, schedule: day(['stand'], 'stand', 1, 1, eve, 0.3, 0), rain: [], orkan: [] });
  roles.push({ role: 'buerger', count: 3, npc: 'buerger', speed: [0.85, 1.15], scale: [0.9, 1.02], schedule: day(buyer.length ? ['kunden', 'runde', 'kunden'] : ['runde', 'reling'], 'stand', 0.8, 0.95, eve, 0.45, 0), rain: [], orkan: [] });
  const bp: IslandLifeBlueprint = {
    id: sc.id, seed, heroNpcs: [],
    fillPopulation: { roles, zones, patrolLoops: patrols, shelters: [], seatAnchors: [], doors: doors.map(({ x, z, yaw }) => ({ x, z, yaw })), orkanGuards: 1, carry },
    nav: { paths, join: 0.05 },
    wildlife: { gullPerches: [], gullZones: [], fishZones: [], dogZones: [], catZones: [], crabZones: [] },
    audio: { market: { x: stalls[0]?.x ?? cx, z: stalls[0]?.z ?? cz, r: 24 }, tavern: { x: inn?.x ?? cx, z: inn?.z ?? cz, r: 9 } },
  };
  return { bp, cx: rx + ix * 8, cz: rz + iz * 8, cells };
}

/** Abstand Träger – abgestellte Last (m) */
export const CARRY_REACH = 0.78;
