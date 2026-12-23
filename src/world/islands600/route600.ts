// Straßenführung (6.0): Die Siedlungspläne geben Straßen als grobe Linienzüge zwischen Bauplätzen an. Nach dem Aufstellen der Bauten legt `routeSteps` sie um
// Mauern, Häuser und Brückenköpfe herum durch die Tore und lässt sie vor der Tür enden statt in einer Hauswand. Freie Straßen bleiben, wie sie im Plan stehen.
import { clamp01 } from '../../core/mathUtil';
import type { Blocker } from '../islandGround';
import { plotGap, plotOf, type Placed600, type Plot } from './place600';
import { segDist } from './plan600';

export type Pt = [number, number];
export interface Lane { pts: Pt[]; w: number }
/** gebaute Straße; `plan` = Nummer im Siedlungsplan */
export interface Routed extends Lane { plan: number }

/** Abstand (m) eines Grundrisses zur nächsten Fahrbahn; unter 0 ragt er hinein */
export function laneGap(lanes: readonly Lane[], p: Plot): number {
  const R = Math.hypot(p.hw, p.hd);
  let best = Infinity;
  for (const q of lanes) for (let i = 1; i < q.pts.length; i++) {
    const [ax, az] = q.pts[i - 1], [bx, bz] = q.pts[i];
    if (segDist(p.x, p.z, ax, az, bx, bz) - R - q.w / 2 > best) continue;
    // Straßenstück als gedrehtes Rechteck: Abstand der Rechtecke entlang der trennenden Achse
    const l = Math.hypot(bx - ax, bz - az) || 1;
    best = Math.min(best, plotGap(p, { x: (ax + bx) / 2, z: (az + bz) / 2, hw: q.w / 2, hd: l / 2, s: (bx - ax) / l, c: (bz - az) / l }));
  }
  return best;
}

/** Hindernisse einer Insel im Raster, für Abstandsfragen in Inselkoordinaten */
const BIN = 8, REACH = 4;
export class Solids {
  private bins = new Map<number, Blocker[]>();
  constructor(blockers: readonly Blocker[], private X: number, private Z: number) {
    for (const b of blockers) {
      const x = b.x - X, z = b.z - Z, R = b.r + REACH;
      for (let j = Math.floor((z - R) / BIN); j <= Math.floor((z + R) / BIN); j++) for (let i = Math.floor((x - R) / BIN); i <= Math.floor((x + R) / BIN); i++) {
        const k = i * 4096 + j, l = this.bins.get(k);
        if (l) l.push(b); else this.bins.set(k, [b]);
      }
    }
  }
  /** Freiraum um eine Stelle (m, höchstens `REACH`; unter 0 im Hindernis) */
  gap(x: number, z: number): number {
    let m = REACH;
    for (const b of this.bins.get(Math.floor(x / BIN) * 4096 + Math.floor(z / BIN)) ?? []) {
      const dx = x + this.X - b.x, dz = z + this.Z - b.z;
      if (b.hw === undefined) { m = Math.min(m, Math.hypot(dx, dz) - b.r); continue; }
      const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), u = Math.abs(dx * c - dz * s) - b.hw, v = Math.abs(dx * s + dz * c) - (b.hd ?? b.hw);
      m = Math.min(m, u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v));
    }
    return m;
  }
}

/** Linienzug in Schritte von höchstens `step` Metern teilen */
export function dense(pts: readonly Pt[], step: number): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}
/** überflüssige Punkte auf (fast) geraden Stücken weglassen */
function thin(p: Pt[], tol = 0.2): Pt[] {
  if (p.length < 3) return p;
  let best = 0, at = 0;
  const [ax, az] = p[0], [bx, bz] = p[p.length - 1];
  for (let i = 1; i < p.length - 1; i++) { const d = segDist(p[i][0], p[i][1], ax, az, bx, bz); if (d > best) { best = d; at = i; } }
  return best <= tol ? [p[0], p[p.length - 1]] : [...thin(p.slice(0, at + 1), tol).slice(0, -1), ...thin(p.slice(at), tol)];
}

export interface RouteOpts {
  lanes: readonly Lane[];
  solids: Solids;
  hAt: (x: number, z: number) => number;
  /** Graben, Kanal oder Kluft unter der Stelle? */
  sunk?: (x: number, z: number) => boolean;
  placed: readonly Placed600[];
}
/** Mindestabstand der Straßenmitte zu festen Körpern und Rasterweite der Wegsuche (m) */
const NEED = 1.05, CELL = 1;

/** Weg um Hindernisse: kürzeste freie Verbindung im Raster, danach gerade gezogen; `null` = kein Durchkommen */
function* detour(o: RouteOpts, lane: readonly Pt[], from: Pt, to: Pt, margin: number): Generator<void, Pt[] | null> {
  const { solids, hAt } = o;
  const x0 = Math.min(from[0], to[0]) - margin, z0 = Math.min(from[1], to[1]) - margin, w = Math.ceil((Math.max(from[0], to[0]) + margin - x0) / CELL) + 1, h = Math.ceil((Math.max(from[1], to[1]) + margin - z0) / CELL) + 1, n = w * h;
  /** Preis je Zelle, 0 = gesperrt, erst beim Betreten gerechnet */
  const cost = new Float32Array(n).fill(-1), g = new Float32Array(n).fill(Infinity), from_ = new Int32Array(n).fill(-1), y = new Float32Array(n);
  const near = (x: number, z: number) => { for (let i = 1; i < lane.length; i++) if (segDist(x, z, lane[i - 1][0], lane[i - 1][1], lane[i][0], lane[i][1]) < 3) return true; return false; };
  const open = (x: number, z: number) => solids.gap(x, z) >= NEED && ((hAt(x, z) > 0.8 && !o.sunk?.(x, z)) || near(x, z));
  const costAt = (k: number) => {
    if (cost[k] >= 0) return cost[k];
    const x = x0 + (k % w) * CELL, z = z0 + Math.floor(k / w) * CELL;
    y[k] = hAt(x, z);
    return (cost[k] = open(x, z) ? 1 + 1.4 * clamp01((3 - solids.gap(x, z)) / 3) : 0);
  };
  const cell = (p: Pt) => Math.round((p[1] - z0) / CELL) * w + Math.round((p[0] - x0) / CELL);
  const A = cell(from), B = cell(to), bx = B % w, bz = Math.floor(B / w);
  // Halde nach geschätzter Gesamtlänge
  const heap: number[] = [], key: number[] = [];
  const push = (k: number, f: number) => { let i = heap.length; heap.push(k); key.push(f); while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= f) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = f; };
  const pop = (): number => {
    const top = heap[0], k = heap.pop()!, f = key.pop()!, m = heap.length;
    if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && key[c + 1] < key[c]) c++; if (key[c] >= f) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = k; key[i] = f; }
    return top;
  };
  costAt(A); g[A] = 0; push(A, 0);
  const done = new Uint8Array(n);
  let work = 0, hit = false;
  while (heap.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === B) { hit = true; break; }
    if ((++work & 255) === 0) yield;
    const i = k % w, j = Math.floor(k / w);
    for (let q = 0; q < 8; q++) {
      const di = [1, -1, 0, 0, 1, 1, -1, -1][q], dj = [0, 0, 1, -1, 1, -1, 1, -1][q], a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= w || b >= h) continue;
      const m = b * w + a, c = m === B ? Math.max(1, costAt(m)) : costAt(m);
      if (!c || done[m]) continue;
      const l = di && dj ? Math.SQRT2 : 1, up = Math.abs(y[m] - y[k]) / l;
      if (up > 0.9) continue;
      const e = g[k] + l * CELL * c * (1 + 3 * up);
      if (e < g[m]) { g[m] = e; from_[m] = k; push(m, e + Math.hypot(a - bx, b - bz) * CELL); }
    }
  }
  if (!hit) return null;
  const raw: Pt[] = [];
  for (let k = B; k >= 0; k = from_[k]) raw.push([x0 + (k % w) * CELL, z0 + Math.floor(k / w) * CELL]);
  raw.reverse(); raw[0] = from; raw[raw.length - 1] = to;
  // gerade ziehen: so weit springen, wie die Sicht frei ist
  const clear = (p: Pt, q: Pt) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.ceil(l / 0.6); for (let t = 1; t < m; t++) if (!open(p[0] + ((q[0] - p[0]) * t) / m, p[1] + ((q[1] - p[1]) * t) / m)) return false; return true; };
  const out: Pt[] = [raw[0]];
  for (let i = 0; i < raw.length - 1;) { let j = Math.min(raw.length - 1, i + 40); while (j > i + 1 && !clear(raw[i], raw[j])) j--; out.push(raw[j]); i = j; yield; }
  return out;
}

/** Straßen an die gebaute Siedlung anpassen */
export function* routeSteps(o: RouteOpts): Generator<void, Routed[]> {
  const { solids } = o, out: Routed[] = [];
  const free = (p: Pt) => solids.gap(p[0], p[1]) >= NEED;
  /** Endet die Straße in einem Bauwerk, führt sie vor dessen Tür (Vorderseite +Z des Bausteins) */
  const door = (p: Pt): Pt | null => {
    let best: Pt | null = null, bd = 6;
    for (const q of o.placed) {
      if (!q.set.pad) continue;
      const a = plotOf(q.set, q.x, q.z, q.yaw), dx = p[0] - a.x, dz = p[1] - a.z, d = Math.max(Math.abs(dx * a.c - dz * a.s) - a.hw, Math.abs(dx * a.s + dz * a.c) - a.hd);
      if (d >= bd) continue;
      for (const l of [2.4, 4, 6]) { const g: Pt = [a.x + a.s * (a.hd + l), a.z + a.c * (a.hd + l)]; if (free(g)) { best = g; bd = d; break; } }
    }
    return best;
  };
  for (const [plan, lane] of o.lanes.entries()) {
    const P = dense(lane.pts, 1), n = P.length;
    let a = 0, b = n - 1;
    while (a < n && !free(P[a])) a++;
    while (b > a && !free(P[b])) b--;
    yield;
    // ganz zugebaut: die Straße entfällt
    if (b - a < 4) continue;
    let run: Pt[] = [], whole = a === 0 && b === n - 1;
    const flush = () => { if (run.length > 5) out.push({ pts: thin(run), w: lane.w, plan }); run = []; };
    if (a > 0) { const g = door(P[0]); if (g) { const w = yield* detour(o, lane.pts, g, P[a], 24); if (w) run.push(...dense(w, 1).slice(0, -1)); } }
    for (let i = a; i <= b; i++) {
      if (free(P[i])) { run.push(P[i]); continue; }
      whole = false;
      let j = i;
      while (j <= b && !free(P[j])) j++;
      // ein Stück vor und hinter dem Hindernis ansetzen: weicher Bogen statt Haken an der Wand
      let back = 0; while (back < 3 && run.length > 2) { run.pop(); back++; }
      let k = j; while (k < Math.min(b, j + 3) && free(P[k + 1])) k++;
      const s = run[run.length - 1] ?? P[Math.max(a, i - 1)];
      const w = (yield* detour(o, lane.pts, s, P[k], 26)) ?? (yield* detour(o, lane.pts, s, P[k], 64));
      if (w) { if (!run.length) run.push(w[0]); run.push(...dense(w, 1).slice(1)); } else { flush(); run.push(P[k]); }
      i = k;
      yield;
    }
    if (b < n - 1) { const g = door(P[n - 1]), s = run[run.length - 1]; if (g && s) { const w = yield* detour(o, lane.pts, s, g, 24); if (w) run.push(...dense(w, 1).slice(1)); } }
    if (whole) out.push({ pts: lane.pts, w: lane.w, plan });
    else {
      // wo der Umweg auf einer schon gebauten Straße läuft, mündet er ein (zwei Fahrbahnen übereinander flimmern)
      const all = run, near = (p: Pt) => out.some((q) => q.pts.some((b, i) => i > 0 && segDist(p[0], p[1], q.pts[i - 1][0], q.pts[i - 1][1], b[0], b[1]) < (q.w + lane.w) * 0.3)), hit = all.map(near);
      yield;
      run = [];
      for (let i = 0; i < all.length; i++) {
        // ein Schritt in die andere Fahrbahn hinein schließt die Einmündung
        if (!hit[i] || (i > 0 && !hit[i - 1]) || (i + 1 < all.length && !hit[i + 1])) run.push(all[i]); else flush();
      }
      flush();
    }
    yield;
  }
  return out;
}
