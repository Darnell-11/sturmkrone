// Inseln 6.0 – Höhenfeld einer Insel (rein, ohne three.js). EINE Tabelle für Geländenetz, Laufhöhe, Bepflanzung und Bodenkontakt: dieselben
// Rasterpunkte, dieselbe Dreiecks-Teilung ((a, c, b) und (b, c, d), Diagonale c – b). Ablauf: natürliches Gelände (Küste, Hügel, Relief) + Wildnis aus
// dem Bauplan (`plan600.ts`: Berge, Klippen, Bodenwellen, nur außerhalb der ruhigen Flächen) → Hochflächen der Landmarken → Pfade (höchstens 24°)
// → danach ebnen die Bauten ihre Standflächen direkt in der Tabelle ein (`level`), Spalten der Großinseln liegen als eigenes Abstandsfeld darüber.
import { coastK, coastMax, type WalkIsland } from '../islandGround';
import type { Lagoon, Plan600 } from './plan600';
import { clamp01 } from '../../core/mathUtil';

const TAU = Math.PI * 2;
const ss = (t: number) => { t = t <= 0 ? 0 : t >= 1 ? 1 : t; return t * t * (3 - 2 * t); };

/** Weiches Wertrauschen 0 … 1 */
export function vn(x: number, z: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(z);
  let fx = x - i, fz = z - j;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const k = Math.imul(seed, 1274126177);
  let a = Math.imul(i, 374761393) + Math.imul(j, 668265263) + k; a = Math.imul(a ^ (a >>> 13), 1274126177);
  let b = Math.imul(i + 1, 374761393) + Math.imul(j, 668265263) + k; b = Math.imul(b ^ (b >>> 13), 1274126177);
  let c = Math.imul(i, 374761393) + Math.imul(j + 1, 668265263) + k; c = Math.imul(c ^ (c >>> 13), 1274126177);
  let d = Math.imul(i + 1, 374761393) + Math.imul(j + 1, 668265263) + k; d = Math.imul(d ^ (d >>> 13), 1274126177);
  const s = 1 / 4294967296;
  const va = ((a ^ (a >>> 16)) >>> 0) * s, vb = ((b ^ (b >>> 16)) >>> 0) * s, vc = ((c ^ (c >>> 16)) >>> 0) * s, vd = ((d ^ (d >>> 16)) >>> 0) * s;
  return (va * (1 - fx) + vb * fx) * (1 - fz) + (vc * (1 - fx) + vd * fx) * fz;
}
/** Wie weit ein Punkt im Wasser der Lagune oder ihrer Mündung liegt (m, negativ = an Land); dieselbe Form wie das Höhenfeld */
export function lagoonDist(L: Lagoon, x: number, z: number): number {
  const lx = x - L.x, lz = z - L.z, la = Math.atan2(lz, lx), R = L.r * (0.82 + 0.4 * vn(Math.cos(la) * 1.7 + 5, Math.sin(la) * 1.7 + 5, L.seed));
  const cx = Math.cos(L.mouth), cz = Math.sin(L.mouth), along = lx * cx + lz * cz, side = Math.abs(-lx * cz + lz * cx);
  return -Math.min(Math.hypot(lx, lz) - R, along > 0 ? side - 4.6 - vn(along / 9, 3, L.seed) * 2.4 : 99);
}

/** Wertrauschen mit gedrehtem, leicht verbogenem Raster (sonst liegen Grate und Rinnen sichtbar parallel zu den Weltachsen) */
function vr(x: number, z: number, s: number, seed: number): number {
  const u = (x * 0.82 + z * 0.57) / s, v = (z * 0.82 - x * 0.57) / s, w = vn(u * 0.7 + 4, v * 0.7, seed + 50) - 0.5;
  return vn(u + w * 1.1, v - w * 0.9, seed);
}
const ridged = (v: number) => 1 - Math.abs(2 * v - 1);
/** Drei Oktaven, 0 … 1 */
export const fbm3 = (x: number, z: number, seed: number): number => vn(x, z, seed) * 0.57 + vn(x * 2.03 + 7.1, z * 2.03 - 3.7, seed + 11) * 0.28 + vn(x * 4.1 - 1.9, z * 4.1 + 5.3, seed + 23) * 0.15;

/** Tiefste Stelle, die noch als Land der Insel zählt (Ende der Strandböschung); darunter liefert das Feld offenes Wasser (−∞) */
export const SHELF_END = -1.7;

/** Spalten und Kanäle: Abstand zur Wandkante je Rasterpunkt (cm, negativ = in der Spalte) und Sohlenhöhe (cm) */
export interface Rift600 { sd: Int16Array; floor: Int16Array }

/** Was von einem Höhenfeld dauerhaft in der Welt bleibt (Laufhöhe) */
export interface Ground600 { n: number; x0: number; cell: number; h: Int16Array; rift: Rift600 | null }

/** Höhe aus der Tabelle: Dreiecke wie das Netz */
export function sample600(g: Ground600, x: number, z: number): number {
  const u = (x - g.x0) / g.cell, v = (z - g.x0) / g.cell;
  if (!(u >= 0 && v >= 0) || u >= g.n - 1 || v >= g.n - 1) return -Infinity;
  const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * g.n + i, h = g.h, n = g.n;
  const lo = fx + fz <= 1;
  if (g.rift) {
    const s = g.rift.sd, sd = lo ? s[k] + (s[k + 1] - s[k]) * fx + (s[k + n] - s[k]) * fz : s[k + n + 1] + (s[k + n] - s[k + n + 1]) * (1 - fx) + (s[k + 1] - s[k + n + 1]) * (1 - fz);
    if (sd < 0) { const f = g.rift.floor; return Math.min(f[k], f[k + 1], f[k + n], f[k + n + 1]) * 0.01; }
  }
  const y = (lo ? h[k] + (h[k + 1] - h[k]) * fx + (h[k + n] - h[k]) * fz : h[k + n + 1] + (h[k + n] - h[k + n + 1]) * (1 - fx) + (h[k + 1] - h[k + n + 1]) * (1 - fz)) * 0.01;
  return y < SHELF_END ? -Infinity : y;
}

export const FAR_CM = 32000;

/** Arbeitsstand beim Aufbau: Gleitkomma-Höhen, Küstenabstand, Trampelpfade, Sperren gegen spätere Einebnungen */
export class Form600 {
  readonly n: number;
  readonly x0: number;
  readonly cell: number;
  h: Float32Array;
  /** Gelände vor den Bauten (für Uferhöhen der Brücken) */
  raw: Float32Array | null = null;
  /** Abstand zur Küstenlinie landeinwärts (m, negativ = im Wasser) */
  q: Float32Array;
  /** festgetretener Boden 0 … 1 */
  dirt: Float32Array;
  /** wie fest eine Höhe schon vergeben ist (0 … 1): früher angemeldete Flächen gewinnen */
  lock: Float32Array;
  rift: { sd: Float32Array; floor: Float32Array } | null = null;
  /** Gelände unter Pflaster (m): nur das Netz sinkt, die Laufhöhe bleibt (die Fahrbahn liegt genau darauf) */
  sink: Float32Array | null = null;
  /** Eigene Farbe des Grunds je Rasterpunkt (0xRRGGBB, 0 = keine): Felder, Stadtboden */
  hue: Uint32Array | null = null;
  paths: [number, number][][] = [];
  /** Höchster Punkt des Geländes (m) */
  top = 0;
  constructor(readonly plan: Plan600, r: number, coast: WalkIsland['coast'], shelf: number) {
    this.cell = plan.cell;
    const half = Math.ceil((r * coastMax(coast) * (1 + shelf) * 1.1 + 3) / this.cell) * this.cell;
    this.x0 = -half;
    this.n = Math.round((half * 2) / this.cell) + 1;
    const c = this.n * this.n;
    this.h = new Float32Array(c); this.q = new Float32Array(c); this.dirt = new Float32Array(c); this.lock = new Float32Array(c);
  }

  /** Höhe in der Tabelle (Dreiecke wie das Netz), ohne Spalten; außerhalb −9 */
  at(x: number, z: number, src: Float32Array = this.h): number {
    const u = (x - this.x0) / this.cell, v = (z - this.x0) / this.cell, n = this.n;
    if (!(u >= 0 && v >= 0) || u >= n - 1 || v >= n - 1) return -9;
    const i = u | 0, j = v | 0, fx = u - i, fz = v - j, k = j * n + i;
    return fx + fz <= 1 ? src[k] + (src[k + 1] - src[k]) * fx + (src[k + n] - src[k]) * fz : src[k + n + 1] + (src[k + n] - src[k + n + 1]) * (1 - fx) + (src[k + 1] - src[k + n + 1]) * (1 - fz);
  }
  /** Laufhöhe (mit Spalten, −∞ = offenes Wasser) */
  walk(x: number, z: number): number {
    if (this.rift) {
      const sd = this.at(x, z, this.rift.sd);
      if (sd < 0) { const n = this.n, k = Math.floor((z - this.x0) / this.cell) * n + Math.floor((x - this.x0) / this.cell), f = this.rift.floor; return Math.min(f[k], f[k + 1], f[k + n], f[k + n + 1]); }
    }
    const y = this.at(x, z);
    return y < SHELF_END ? -Infinity : y;
  }
  /** Steigung (Höhe je Meter) */
  slope(x: number, z: number, d = this.cell): number {
    return Math.hypot(this.at(x + d, z) - this.at(x - d, z), this.at(x, z + d) - this.at(x, z - d)) / (2 * d);
  }

  /** Rasterpunkte im Umkreis abarbeiten */
  private box(x: number, z: number, R: number, fn: (k: number, px: number, pz: number) => void) {
    const n = this.n, c = this.cell, i0 = Math.max(0, Math.ceil((x - R - this.x0) / c)), i1 = Math.min(n - 1, Math.floor((x + R - this.x0) / c));
    const j0 = Math.max(0, Math.ceil((z - R - this.x0) / c)), j1 = Math.min(n - 1, Math.floor((z + R - this.x0) / c));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * n + i, this.x0 + i * c, this.x0 + j * c);
  }

  /**
   * Standfläche einebnen: alle Rasterpunkte, deren Dreiecke die Fläche berühren, liegen genau auf ihrer Höhe (Rand um eine Zelle erweitert), nach
   * außen weicher Übergang. Schon vergebene Höhen (`lock`) bleiben. `fixedY` tiefer als das Gelände = Spalte: das Gelände bleibt stehen, die Sohle
   * kommt ins Abstandsfeld (senkrechte, metergenaue Kante statt einer Böschung hinter der Mauer).
   */
  level(x: number, z: number, w: number, d: number, yaw: number, blend: number, round: boolean, fixedY?: number, lock = 1, atY?: number, soft = false): number {
    const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2, hd = round ? w / 2 : d / 2;
    if (fixedY !== undefined) {
      const rf = (this.rift ??= { sd: new Float32Array(this.n * this.n).fill(300), floor: new Float32Array(this.n * this.n).fill(fixedY) });
      this.box(x, z, Math.hypot(hw, hd) + 4 * this.cell, (k, px, pz) => {
        const dx = px - x, dz = pz - z, lx = Math.abs(dx * c - dz * s) - hw, lz = Math.abs(dx * s + dz * c) - hd;
        const sd = lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz);
        if (sd < rf.sd[k]) { rf.sd[k] = sd; rf.floor[k] = fixedY; }
      });
      return fixedY;
    }
    let sum = 0, cnt = 0;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const lx = (i / 4 - 0.5) * 2 * hw, lz = (j / 4 - 0.5) * 2 * hd;
      if (round && lx * lx + lz * lz > hw * hw * 1.02) continue;
      const y = this.at(x + lx * c + lz * s, z - lx * s + lz * c);
      if (y > SHELF_END) { sum += y; cnt++; }
    }
    if (!cnt) return 0;
    const y = atY ?? sum / cnt, grow = this.cell * (round ? 1.42 : 1);
    this.box(x, z, Math.hypot(hw, hd) + grow * 1.5 + blend, (k, px, pz) => {
      const dx = px - x, dz = pz - z;
      let sd: number;
      if (round) sd = Math.max(0, Math.hypot(dx, dz) - hw - grow);
      else { const lx = Math.abs(dx * c - dz * s) - hw - grow, lz = Math.abs(dx * s + dz * c) - hd - grow; sd = Math.hypot(Math.max(lx, 0), Math.max(lz, 0)); }
      if (sd >= blend) return;
      // in der Standfläche selbst zählt nur eine echte ältere Standfläche, nicht deren auslaufende Schulter (sonst stünde der Bau schief)
      const t = ss(1 - sd / blend), free = sd <= 0 && this.lock[k] < 0.8 ? 1 : 1 - this.lock[k];
      this.h[k] += (y - this.h[k]) * t * free;
      this.lock[k] = Math.max(this.lock[k], (soft ? (sd <= 0 ? 1 : 0) : t * t) * lock);
    });
    return y;
  }

  /**
   * Festungsplateau: der ganze Mauerring steht auf einer Höhe (Median des Geländes unter der Mauer), nach außen eine kurze Böschung. Ein Rest der
   * alten Form bleibt als sanfte Neigung stehen. Schon vergebene Flächen (Landmarken) bleiben. Rückgabe = Höhe
   */
  plateau(R: number, blend = 13, keep = 0.07): number {
    const ys: number[] = [];
    for (let i = 0; i < 48; i++) for (const d of [R, R * 0.7]) { const a = (i * Math.PI) / 24, y = this.at(Math.cos(a) * d, Math.sin(a) * d); if (y > SHELF_END) ys.push(Math.max(1.3, y)); }
    ys.sort((a, b) => a - b);
    const y0 = Math.min(9, Math.max(2.4, ys[ys.length >> 1] ?? 2.4));
    this.box(0, 0, R + blend, (k, x, z) => {
      const d = Math.hypot(x, z) - R;
      if (d >= blend || (d > 0 && this.h[k] < 0.4)) return;
      const t = d <= 0 ? 1 : ss(1 - d / blend);
      this.h[k] += (y0 + (this.h[k] - y0) * keep - this.h[k]) * t * (1 - this.lock[k]);
    });
    return y0;
  }

  /** Pfad einschneiden: Höhenverlauf mit begrenzter Steigung, weiche Schultern, festgetretene Erde */
  /** `dry`: nichts verändern, nur die Höhe zurückgeben, mit der der Weg diese Hochfläche (Kreis) erreicht */
  carve(pts: [number, number][], w: number, grade: number, soil = 1, dry?: { x: number; z: number; r: number }): number {
    const P = resample(pts, 1.5), n = P.length;
    if (n < 3) return NaN;
    // der Anfang (Landeplatz oder älterer Weg) steht fest, von dort höchstens `grade` Steigung: so ist jeder Pfad auf ganzer Länge begehbar
    const Y = P.map(([x, z]) => Math.max(0.9, this.at(x, z))), step = (i: number) => Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) * grade;
    for (let i = 1; i < n; i++) Y[i] = Math.max(Y[i - 1] - step(i), Math.min(Y[i - 1] + step(i), Y[i]));
    for (let it = 0; it < 6; it++) for (let i = 1; i < n - 1; i++) Y[i] = (Y[i - 1] + Y[i] * 2 + Y[i + 1]) / 4;
    if (dry) { const i = P.findIndex(([x, z]) => Math.hypot(x - dry.x, z - dry.z) < dry.r); return Y[i < 0 ? n - 1 : i]; }
    const sh = Math.max(3.4, this.cell * 2.6), best = new Map<number, number>(), val = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const y = Y[i];
      this.box(P[i][0], P[i][1], w / 2 + sh, (k, px, pz) => { const d = Math.hypot(px - P[i][0], pz - P[i][1]); if (d < (best.get(k) ?? 1e9)) { best.set(k, d); val.set(k, y); } });
    }
    for (const [k, d] of best) {
      const t = ss(1 - (d - w / 2 - this.cell * 0.5) / sh);
      if (t <= 0) continue;
      this.h[k] += (val.get(k)! - this.h[k]) * t * (1 - this.lock[k]);
      this.dirt[k] = Math.max(this.dirt[k], soil * ss(1 - (d - w * 0.32) / (w * 0.42 + this.cell * 0.4)));
      if (d < w / 2 + this.cell) this.lock[k] = Math.max(this.lock[k], 0.7);
    }
    return Y[n - 1];
  }

  /** Höhen und Sperren im Umkreis merken; Rückgabe stellt sie wieder her */
  keep(x: number, z: number, R: number): () => void {
    const ks: number[] = [], hs: number[] = [], ls: number[] = [];
    this.box(x, z, R, (k) => { ks.push(k); hs.push(this.h[k]); ls.push(this.lock[k]); });
    return () => { for (let i = 0; i < ks.length; i++) { this.h[ks[i]] = hs[i]; this.lock[ks[i]] = ls[i]; } };
  }
  /** Boden festtreten (Plätze, Hausvorfelder, Wege), ohne die Höhe zu ändern */
  tread(x: number, z: number, r: number, k = 1) {
    this.box(x, z, r * 1.25, (i, px, pz) => { const d = Math.hypot(px - x, pz - z) / r; this.dirt[i] = Math.max(this.dirt[i], k * ss((1.25 - d) / 0.55)); });
  }

  /** Rechteckige Fläche mit eigener Bodenfarbe (Feld, Hof): die Wiese weicht, der Rand bleibt eine Rasterweite weich */
  plot(x: number, z: number, hw: number, hd: number, yaw: number, hue: number, k = 1) {
    const H = (this.hue ??= new Uint32Array(this.n * this.n)), s = Math.sin(yaw), c = Math.cos(yaw), e = this.cell * 0.9;
    this.box(x, z, Math.hypot(hw, hd) + e, (i, px, pz) => {
      const dx = px - x, dz = pz - z, d = Math.max(Math.abs(dx * c - dz * s) - hw, Math.abs(dx * s + dz * c) - hd);
      if (d > e) return;
      this.dirt[i] = Math.max(this.dirt[i], k * ss(0.5 - d / (2 * e)));
      if (d < e * 0.6 || !H[i]) H[i] = hue;
    });
  }

  sinkAt(x: number, z: number, r: number, m: number) {
    const s = (this.sink ??= new Float32Array(this.n * this.n));
    this.box(x, z, r, (i, px, pz) => { if (Math.hypot(px - x, pz - z) < r) s[i] = Math.max(s[i], m); });
  }

  /** Endgültige Tabelle für die Welt (cm) */
  freeze(): Ground600 {
    const c = this.n * this.n, h = new Int16Array(c);
    for (let k = 0; k < c; k++) { h[k] = Math.round(this.h[k] * 100); this.h[k] = h[k] * 0.01; }
    let rift: Rift600 | null = null;
    if (this.rift) {
      rift = { sd: new Int16Array(c), floor: new Int16Array(c) };
      for (let k = 0; k < c; k++) { rift.sd[k] = Math.max(-FAR_CM, Math.min(FAR_CM, Math.round(this.rift.sd[k] * 100))); rift.floor[k] = Math.round(this.rift.floor[k] * 100); this.rift.sd[k] = rift.sd[k] * 0.01; this.rift.floor[k] = rift.floor[k] * 0.01; }
    }
    return { n: this.n, x0: this.x0, cell: this.cell, h, rift };
  }

  /**
   * Bewuchs an einer Stelle: über 0 liegt Wiese (≈ 8 Einheiten je Meter Abstand zum Strandrand), Rand ausgefranst. Eine Quelle für Wiesendecke und
   * Bepflanzung. `s` = Steigung an der Stelle
   */
  green(k: number, x: number, z: number, s: number): number {
    const p = this.plan, y = this.h[k], q = this.q[k], sd = p.seed & 0xffff;
    if (y < 0.75) return -90;
    // nie feiner als das Raster: sonst zackt der Rand von Dreieck zu Dreieck (das feine Ausfransen macht der Shader je Bildpunkt)
    const w1 = Math.max(4.2, this.cell * 3), nz = (vn(x / w1, z / w1, sd + 71) - 0.5) * 44;
    // Strandbreite: karge Inseln breit, üppige schmal, in Zungen
    const B = 5 + (1 - p.green) * 22 + vn(x / 19, z / 19, sd + 3) * 11;
    const beach = Math.max((q - B) * 7, (y - 3.1) * 34);
    const steep = (0.92 - s) * 130;
    // kahle Stellen wachsen mit der Insel: auf Großinseln ergäben 24-m-Flecken aus der Höhe ein Tarnmuster
    const L = 24 + 38 * clamp01((-this.x0 - 200) / 360), cover = p.green > 0.75 ? 100 : (p.green - 1 + fbm3(x / L, z / L, sd + 9) * 1.18 + 0.04) * 260;
    return Math.min(beach, steep, cover, 66 - this.dirt[k] * 128) + nz * (1 - 0.55 * clamp01(this.dirt[k] * 5));
  }
}

export function resample(pts: [number, number][], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.round(l / step));
    for (let q = 0; q < m; q++) out.push([ax + ((bx - ax) * q) / m, az + ((bz - az) * q) / m]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/**
 * Grate und Spitzen brechen: wo zwischen Wegeinschnitten, Standflächen und Bänken nur eine Messerkante oder ein Zacken von ein, zwei Rasterweiten stehen
 * bleibt, sähe das Netz nach Pyramide aus. Klippenkanten (eine Seite flach) und vergebene Höhen bleiben. `skip` = Punkte, an denen schon etwas steht.
 */
export function* bluntSteps(F: Form600, skip?: (x: number, z: number) => boolean): Generator<void, number> {
  // erst die breiten Grate, dann Zacken von einer Rasterweite (sie falten das Netz großer Inseln zu einzelnen Dreiecken)
  const D = Math.max(2, Math.round(3.6 / F.cell));
  return Math.max(yield* bluntPass(F, D, 0.46, skip), yield* bluntPass(F, D >> 1, 0.4, skip));
}
function* bluntPass(F: Form600, D: number, slope: number, skip?: (x: number, z: number) => boolean): Generator<void, number> {
  const { n, x0, cell, h, q, lock } = F, R = D * cell, O = [D, D * n, D * n + D, D * n - D], RR = [R, R, R * Math.SQRT2, R * Math.SQRT2];
  // nur dort suchen, wo der erste Durchgang etwas findet (samt Umkreis)
  let list: number[] | null = null, moved = 0, work = 0;
  for (let it = 0; it < 7; it++) {
    const next: number[] = [], ny: number[] = [];
    const visit = (k: number) => {
      const y = h[k];
      if (y < 2.6 || q[k] < 3 || lock[k] > 0.45) return;
      let edge = 0, tip = 9;
      for (let p = 0; p < 4; p++) { const a = (y - h[k + O[p]]) / RR[p], b = (y - h[k - O[p]]) / RR[p], m = a < b ? a : b; if (m > edge) edge = m; if (m < tip) tip = m; }
      const cut = Math.max(edge - slope, (tip - 0.2) * 1.4) * R * 0.5;
      if (cut > 0.02) { next.push(k); ny.push(y - cut * (1 - lock[k])); }
    };
    if (!list) { for (let j = D; j < n - D; j++) { for (let i = D; i < n - D; i++) visit(j * n + i); if ((work += n) > 2600) { work = 0; yield; } } }
    else { for (const k of list) visit(k); yield; }
    const near = new Set<number>();
    for (let i = 0; i < next.length; i++) {
      const k = next[i];
      if (skip && skip(x0 + (k % n) * cell, x0 + Math.floor(k / n) * cell)) continue;
      moved = Math.max(moved, h[k] - ny[i]); h[k] = ny[i];
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) near.add(k + b * n + a);
    }
    if (!near.size) break;
    list = [...near].filter((k) => { const i = k % n, j = (k - i) / n; return i >= D && i < n - D && j >= D && j < n - D; });
  }
  return moved;
}

/** Ecken abrunden (Chaikin) */
const round2 = (p: [number, number][]): [number, number][] => {
  for (let it = 0; it < 2; it++) {
    const o: [number, number][] = [p[0]];
    for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i]; o.push([ax * 0.75 + bx * 0.25, az * 0.75 + bz * 0.25], [ax * 0.25 + bx * 0.75, az * 0.25 + bz * 0.75]); }
    o.push(p[p.length - 1]);
    p = o;
  }
  return p;
};

/** Berghöhe an einer Stelle (ohne Masken) */
export function massifAt(m: Plan600['massifs'][number], x: number, z: number): number {
  const dx = x - m.x, dz = z - m.z;
  let d = Math.hypot(dx, dz);
  if (d > m.r * 1.35) return 0;
  const a = Math.atan2(dz, dx);
  if (m.kind === 'kuppe') {
    // Umriss verzogen (Sporne und Buchten statt eines Kreises)
    const wq = m.r * 0.72; d = Math.hypot(dx + (vr(x, z, wq, m.seed + 11) - 0.5) * m.r * 0.95, dz + (vr(x, z, wq, m.seed + 12) - 0.5) * m.r * 0.95);
    const t = d / m.r; if (t >= 1.3) return 0;
    // Weinberg-Hügel: versetzte Nebenkuppen und flache Mulden statt einer glatten Halbkugel
    const u = t * (0.84 + 0.5 * vr(x, z, m.r * 0.62, m.seed + 8) - 0.05);
    return u >= 1 ? 0 : m.h * Math.pow(1 - u * u, 1.45) * (0.56 + 0.3 * vr(x, z, m.r * 0.4, m.seed) + 0.26 * ridged(vr(x, z, m.r * 0.44, m.seed + 13)) + 0.13 * ridged(vr(x, z, Math.max(11, m.r * 0.17), m.seed + 9)));
  }
  if (m.kind === 'kegel') {
    d *= 1 + (vn(x / (m.r * 0.5), z / (m.r * 0.5), m.seed) - 0.5) * 0.3;
    const t = d / m.r, rc = 0.2;
    if (t >= 1) return 0;
    // Hang: zum Gipfel steiler, Rinnen vom Kraterrand hinab; Krater als Schüssel
    const gully = Math.abs(Math.sin(a * 5.5 + vn(x / 13, z / 13, m.seed + 5) * 2.6)) * 0.13 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
    if (t < rc) { const u = t / rc; return m.h * (0.62 + 0.24 * u * u * u); }
    const s = (t - rc) / (1 - rc);
    return Math.max(0, m.h * (0.86 + 0.06 * vn(a * 3, m.seed, 7)) * Math.pow(1 - s, 1.45) * (1 - gully));
  }
  if (m.kind === 'ring') {
    const r0 = m.r0!, h0 = m.h0!;
    if (d <= r0) return h0;
    let da = a - m.gap!; da -= Math.round(da / TAU) * TAU;
    const open = 1 - ss((Math.abs(da) - 0.2) / 0.38);
    const rm = r0 + (m.r - r0) * 0.3 * (0.85 + 0.4 * vn(a * 2.2 + 9, m.seed, 3));
    const crest = m.h * (0.7 + 0.42 * vn(a * 3.1, 4.4, m.seed) + 0.12 * vn(x / 5, z / 5, m.seed + 2));
    let y: number;
    if (d < rm) y = h0 + (crest - h0) * ss(((d - r0) / (rm - r0)) * 1.05);
    else { const s = (d - rm) / (m.r - rm); y = s >= 1 ? 0 : crest * Math.pow(1 - s, 1.35) * (1 - Math.abs(Math.sin(a * 7 + vn(x / 9, z / 9, m.seed + 5) * 2.4)) * 0.16 * Math.sin(s * Math.PI)); }
    const ramp = Math.max(0, h0 - (d - r0) * 0.3);
    return y + (ramp - y) * open;
  }
  // zerklüfteter Berg: verbogener Umriss, Grate, Felsbänke (Terrassen)
  const w = m.r * 0.55;
  d *= 0.86 + (vn(x / w, z / w, m.seed) * 0.62 + vn(x / (w * 0.4), z / (w * 0.4), m.seed + 1) * 0.26) * 0.62;
  const t = d / m.r;
  if (t >= 1) return 0;
  const q = m.r * 0.46, ridge = ridged(vr(x, z, q, m.seed + 2)), mid = ridged(vr(x, z, q * 0.45, m.seed + 4)), fine = ridged(vr(x, z, Math.max(6.5, m.r * 0.13), m.seed + 3));
  // steiler Gipfel auf breitem Fuß; Grate ziehen sich bis unten durch, am Fuß werden sie kräftiger
  const base = 0.62 * Math.pow(1 - t, 1.25) + 0.38 * Math.pow(1 - t * t, 1.9), k = Math.min(1, t * 1.6);
  let y = m.h * 1.12 * base * (1 - 0.42 * k * (1 - ridge) - 0.2 * (1 - mid) - 0.06 * (1 - fine));
  // Felsbänke nur angedeutet und ungleich hoch
  const st = 4.2 + (m.seed % 5) * 0.4 + ridge * 1.4, f = y / st, fl = Math.floor(f);
  y += (fl * st + st * ss((f - fl - 0.3) / 0.7) - y) * 0.26 * ridge;
  return Math.max(0, y);
}

/** Höhenfeld in Teilschritten. `nat` = natürliches Gelände (Küste, Hügel, Relief) in Inselkoordinaten, −∞ jenseits der Böschung */
export function* formSteps(plan: Plan600, r: number, coast: WalkIsland['coast'], shelf: number, nat: (x: number, z: number) => number, roads: readonly { w: number; pts: [number, number][] }[] = []): Generator<void, Form600> {
  const F = new Form600(plan, r, coast, shelf), { n, x0, cell, h, q } = F;
  // Wildnis-Maske: 0 auf ruhigen Flächen, 1 in der freien Natur
  const free = new Float32Array(n * n).fill(1);
  const paint = (x: number, z: number, R: number, sdOf: (px: number, pz: number) => number, b: number) => {
    const i0 = Math.max(0, Math.ceil((x - R - x0) / cell)), i1 = Math.min(n - 1, Math.floor((x + R - x0) / cell)), j0 = Math.max(0, Math.ceil((z - R - x0) / cell)), j1 = Math.min(n - 1, Math.floor((z + R - x0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const t = ss(sdOf(x0 + i * cell, x0 + j * cell) / b), k = j * n + i; if (t < free[k]) free[k] = t; }
  };
  const ring = plan.massifs.find((m) => m.kind === 'ring');
  for (const c of plan.calm) { if (ring && c.x === 0 && c.z === 0) continue; paint(c.x, c.z, c.r + c.b, (x, z) => Math.hypot(x - c.x, z - c.z) - c.r, c.b); yield; }
  for (const l of plan.lines) for (let i = 1; i < l.pts.length; i++) {
    const [ax, az] = l.pts[i - 1], [bx, bz] = l.pts[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    paint((ax + bx) / 2, (az + bz) / 2, Math.sqrt(L2) / 2 + l.w / 2 + l.b, (x, z) => { const t = clamp01(((x - ax) * dx + (z - az) * dz) / L2); return Math.hypot(x - ax - dx * t, z - az - dz * t) - l.w / 2; }, l.b);
    if ((i & 3) === 3) yield;
  }
  const L = plan.lagoon, sd = plan.seed & 0xffff;
  let work = 0;
  for (let j = 0; j < n; j++) {
    const z = x0 + j * cell;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * cell, k = j * n + i, d = Math.hypot(x, z), a = Math.atan2(z, x);
      if (d > r * 1.75) { h[k] = -9; q[k] = -99; continue; }
      if (++work > 900) { work = 0; yield; }
      const e = r * coastK(coast, a), inl = e - d;
      q[k] = inl;
      // Hügel in der freien Natur: Umriss verzogen, damit keine kreisrunden Kuppen stehen (an Orten, Straßen und an der Küste unverändert)
      const bend = plan.hills.length ? free[k] * ss((inl - 16) / 26) * 30 : 0;
      let y = bend > 0.5 ? nat(x + (vr(x, z, 58, sd + 64) + vr(x, z, 23, sd + 65) * 0.45 - 0.725) * 2 * bend, z + (vr(x, z, 58, sd + 66) + vr(x, z, 23, sd + 67) * 0.45 - 0.725) * 2 * bend) : nat(x, z);
      // Berge treten vor der Festung zurück: kein Anschnitt an der Mauer
      if (plan.fort && y > 3 && d < plan.fort + 75) y = 3 + (y - 3) * ss((d - plan.fort - 5) / 70);
      if (!(y > -50)) { h[k] = Math.max(-9, SHELF_END - (d - e * (1 + shelf)) * 0.6 - 0.02); continue; }
      const f = free[k];
      // Hügel der großen Inseln: in der freien Natur Grate, Mulden und Felsbänke statt glatter Kuppen (unter Orten und Straßen bleiben sie ruhig)
      if (f > 0 && y > 3.4 && inl > 6) {
        const up = y - 3.4, k1 = ss(up / 7) * f * ss((inl - 6) / 14), rg = ridged(vr(x, z, 46, sd + 61)), md = ridged(vr(x, z, 19, sd + 62)), fi = ridged(vr(x, z, 8.5, sd + 63));
        y += k1 * Math.min(11, 2.2 + up * 0.42) * ((rg - 0.52) * 1.25 + (md - 0.5) * 0.55 + (fi - 0.5) * 0.16);
        const st = 5.2 + rg * 1.6, q1 = y / st, fl = Math.floor(q1);
        y += (fl * st + st * ss((q1 - fl - 0.3) / 0.7) - y) * 0.3 * k1 * rg;
      }
      // Klippe = Höhenrücken entlang der Küste: außen Abbruch, landeinwärts auslaufend, die Enden in Metern (nicht als Winkel, sonst entstehen Keile zur Mitte)
      let cl = 0, hc = 0;
      if (inl > -14 && inl < 60) for (const c of plan.cliffs) {
        let da = a - c.a; da -= Math.round(da / TAU) * TAU;
        const half = c.w * e, t = ss((half - Math.abs(da) * (e * 0.35 + d * 0.65) + (vn(x / 9, z / 9, sd + 31) - 0.4) * 9) / Math.min(16, half * 0.7) + 0.1);
        if (t > cl) { cl = t; hc = c.h; }
      }
      const deep = Math.min(e * 0.6, 15 + hc * 1.9) * (0.75 + 0.5 * vn(x / 17, z / 17, sd + 33));
      let wild = 0;
      if (f > 0) {
        const wf = Math.min(26, e * 0.32), fade = ss((inl + cl) / (wf + (5.5 - wf) * cl));
        if (fade > 0) {
          let mt = 0;
          for (const m of plan.massifs) if (m !== ring) mt = Math.max(mt, massifAt(m, x, z)) + Math.min(mt, massifAt(m, x, z)) * 0.25;
          wild = fade * (plan.roll * Math.max(-0.22, 1.7 * (fbm3(x / 31, z / 31, sd + 40) - 0.36)) + mt);
        }
        if (cl > 0) {
          const back = clamp01((inl - 5) / deep), ridge = ridged(vr(x, z, Math.max(12, cell * 9), sd + 6));
          const c = cl * hc * ss((inl + 0.4) / 5.2) * (1 - back) * (1 - back) * (1 + 2 * back) * (0.72 + 0.4 * ridge);
          // in einen Berg an der Küste geht der Rücken über, statt sich aufzutürmen
          wild = Math.max(wild, c) + Math.min(wild, c) * 0.35;
        }
        wild *= f;
      }
      if (ring) wild += massifAt(ring, x, z) * f * ss((inl + 1) / 8);
      y += wild;
      if (L) {
        // Lagune: ausgefranstes Becken mit Durchfahrt zum Meer
        const s = -lagoonDist(L, x, z);
        if (s < 9) y += (SHELF_END + 0.06 - y) * ss((9 - s) / 13) * (inl > 0 ? 1 : 0.5);
      }
      h[k] = inl > 0 ? Math.max(y, SHELF_END + 0.05) : y;
    }
  }
  if (plan.fort) { F.plateau(plan.fort); yield; }
  yield* ribSteps(F, free);
  yield* bandSteps(F, free);
  // Hochflächen der Landmarken (am Hang mit breiter Schulter)
  const pads: ({ y: number; r: number; move: (y: number) => void } | null)[] = [];
  for (const m of plan.marks) {
    if (m.kind === 'wrack') { pads.push(null); continue; }
    const b = Math.min(11, 4 + m.r * 0.5), back = F.keep(m.x, m.z, m.r + b + 5), set = (y?: number) => F.level(m.x, m.z, m.r * 2, m.r * 2, 0, b, true, undefined, 0.95, y, true);
    pads.push({ y: set(), r: m.r + F.cell * 1.42, move: (y: number) => { back(); set(y); } });
    yield;
  }
  // Pfade: vom Landeplatz (große Inseln: vom nächsten Weg) zu jeder Landmarke und zum Hauptplatz
  const src: [number, number][] = [[plan.start.x, plan.start.z]];
  for (const rd of roads) for (const p of resample(rd.pts, 9)) if (F.at(p[0], p[1]) > 0.8) src.push(p);
  const goals: { x: number; z: number; r: number; pad?: { y: number; r: number; move: (y: number) => void } | null }[] = [];
  if (plan.focus) goals.push({ x: plan.focus.x, z: plan.focus.z, r: Math.max(3, plan.focus.r * 0.5) });
  else if (!roads.length) goals.push({ x: 0, z: 0, r: r * 0.2 });
  for (const m of plan.marks) goals.push({ x: m.x, z: m.z, r: m.r * (m.kind === 'wrack' ? 1.1 : 0.86), pad: pads[plan.marks.indexOf(m)] });
  for (const g of goals) {
    const p = yield* routeSteps(F, src, g, plan.marks);
    if (!p) continue;
    const c = hairpins(round2(p));
    // schafft der Weg die Höhe nicht, rückt die Hochfläche der Landmarke auf die erreichbare Höhe
    if (g.pad) { const y = F.carve(c, 2.8, 0.4, 1, { x: g.x, z: g.z, r: g.pad.r }); if (Math.abs(y - g.pad.y) > 0.2) { g.pad.move(y); for (const q of F.paths) F.carve(q, 2.8, 0.42); yield; } }      // der Umzug stellt den alten Hang wieder her: frühere Pfade neu einschneiden
    yield;
    F.carve(c, 2.8, 0.42);
    F.paths.push(c);
    for (let i = 0; i < c.length; i += 6) src.push(c[i]);
    yield;
  }
  yield* bluntSteps(F);
  let top = 0;
  for (let k = 0; k < h.length; k++) if (h[k] > top) top = h[k];
  F.top = top;
  F.raw = Float32Array.from(h);
  return F;
}

/**
 * Felsstufen: steile Hänge brechen in Bänke und Absätze um (die Wände selbst stellt `wild600.outcropSteps` aus dem Kit davor). Bankhöhe und Lage wandern
 * mit ruhigem Rauschen, in Lücken läuft der Hang als Rampe durch – dort finden die Pfade hinauf. Ruhige Flächen, Wege und flache Hänge bleiben, wie sie sind.
 */
/**
 * Sporne und Rinnen: vom Gipfel laufen Rippen mit Rinnen dazwischen den Hang hinab, wie Regen und Frost sie aus dem Berg schneiden. Ohne sie stand
 * zwischen den Felsbändern ein glatter Kegel, auf dem nur die Textur lag.
 */
function* ribSteps(F: Form600, free: Float32Array): Generator<void> {
  const { n, x0, cell, h, q, plan } = F, src = Float32Array.from(h), sd = plan.seed & 0xffff;
  const mounts = [...plan.massifs.filter((m) => m.kind !== 'ring' && m.kind !== 'kegel').map((m) => ({ x: m.x, z: m.z, r: m.r })), ...plan.hills.filter((m) => m.r * m.h > 7).map((m) => ({ x: m.x, z: m.z, r: m.r }))];
  let work = 0;
  for (const [mi, m] of mounts.entries()) {
    const i0 = Math.max(2, Math.ceil((m.x - m.r - x0) / cell)), i1 = Math.min(n - 3, Math.floor((m.x + m.r - x0) / cell)), j0 = Math.max(2, Math.ceil((m.z - m.r - x0) / cell)), j1 = Math.min(n - 3, Math.floor((m.z + m.r - x0) / cell));
    const R0 = m.r * 0.55, w1 = Math.max(cell * 6.5, Math.min(17, m.r * 0.24)), s0 = sd + 90 + mi * 5;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * n + i, y = src[k];
      if (y < 3 || q[k] < 7 || free[k] < 0.1) continue;
      const x = x0 + i * cell, z = x0 + j * cell, d = Math.hypot(x - m.x, z - m.z), t = d / m.r;
      if (t > 1 || t < 0.12) continue;
      const sl = Math.hypot(src[k + 2] - src[k - 2], src[k + 2 * n] - src[k - 2 * n]) / (4 * cell);
      if (sl < 0.28) continue;
      if (++work > 320) { work = 0; yield; }
      // Winkel als Lauflänge auf einem Kreis (nahtlos), leicht verwunden: die Rinnen laufen auseinander und gabeln sich
      const a = Math.atan2(z - m.z, x - m.x) + (vr(x, z, 47, s0) - 0.5) * 0.85 + (vr(x, z, 17, s0 + 1) - 0.5) * 0.2, u = Math.cos(a) * R0, v = Math.sin(a) * R0;
      const rib = ridged(vr(u, v, w1, s0 + 2)), side = ridged(vr(u + d * 0.12, v - d * 0.12, w1 * 0.5, s0 + 3));
      const amp = Math.min(3.1, 0.5 + (y - 3) * 0.11) * ss((sl - 0.28) / 0.34) * ss((t - 0.12) / 0.2) * ss((1 - t) / 0.16) * free[k] * ss((q[k] - 7) / 8);
      h[k] += amp * ((rib - 0.52) * 1.5 + (side - 0.5) * 0.5 * ss((t - 0.3) / 0.3));
    }
  }
  yield;
}
function* bandSteps(F: Form600, free: Float32Array): Generator<void> {
  const { n, x0, cell, h, q, plan } = F, src = Float32Array.from(h), sd = plan.seed & 0xffff, cone = plan.massifs.filter((m) => m.kind === 'kegel'), soft = (plan.massifs.some((m) => m.kind === 'kuppe') ? 0.7 : 1) * (plan.arch === 'schaere' ? 0.5 : 1);
  let work = 0;
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const k = j * n + i, y = src[k];
    if (y < 3.4 || q[k] < 8 || free[k] < 0.05) continue;
    const gx = src[k + 2] - src[k - 2], gz = src[k + 2 * n] - src[k - 2 * n], sl = Math.hypot(gx, gz) / (4 * cell);
    if (sl < 0.2) continue;
    if (++work > 260) { work = 0; yield; }
    const x = x0 + i * cell, z = x0 + j * cell;
    let w = free[k] * free[k] * ss((sl - 0.2) / 0.2) * ss((vr(x, z, 62, sd + 81) - 0.26) / 0.16) * ss((y - 3.4) / 2.4) * ss((q[k] - 8) / 8) * soft;
    // jeder Berg hat eine schroffe und eine sanfte Seite: auf der sanften bleibt der Hang ein Aufstieg mit flachen Buckeln
    const face = vr(x, z, 150, sd + 85) * 12.6, lee = (-gx * Math.cos(face) - gz * Math.sin(face)) / (sl * 4 * cell);
    w *= 0.12 + 0.88 * ss((lee + 0.45) / 0.55);
    // Vulkankegel: der Lavahang bleibt glatt, nur der Fuß trägt Säulenbänke
    for (const m of cone) w *= ss((Math.hypot(x - m.x, z - m.z) / m.r - 0.62) / 0.3);
    if (w < 0.02) continue;
    // Bankhöhe 7 … 13 m, die Bänke steigen und fallen am Hang entlang (keine Höhenlinien), dazwischen verspringt die Kante in Nischen und Vorsprünge
    const st = 7 + 6 * vr(x, z, 105, sd + 82), u = y / st + (vr(x, z, 46, sd + 83) - 0.5) * 1.5 + (vr(x, z, 13, sd + 86) - 0.5) * 0.42 + (vr(x, z, 5.5, sd + 84) - 0.5) * 0.12, fr = u - Math.floor(u);
    // Absatz (flach) → Wand → Kante; die Wand bleibt mindestens gut anderthalb Rasterweiten breit, sonst bricht sie in Zacken
    const f = Math.max(0.13, Math.min(0.6, (1.7 * cell * sl) / st)), a0 = 0.91 - f, up = 0.931 - a0 * 0.36;
    const p = fr < a0 ? fr * 0.36 : fr < 0.91 ? a0 * 0.36 + ((fr - a0) / f) * up : 0.931 + ((fr - 0.91) / 0.09) * 0.069;
    h[k] = y + (p - fr) * st * w;
  }
  yield;
}

/** Spitzkehren aufweiten: zwei Arme eines Pfads liegen nie näher als `gap` m nebeneinander, sonst entsteht dazwischen eine Stufe statt einer Kehre */
export function hairpins(pts: [number, number][], gap = 5): [number, number][] {
  const P = resample(pts, 1.5).map(([x, z]) => [x, z] as [number, number]), n = P.length;
  if (n < 10) return pts;
  let moved = false;
  for (let it = 0; it < 14; it++) {
    for (let i = 2; i < n - 2; i++) for (let j = i + 4; j < Math.min(n - 2, i + 13); j++) {
      const dx = P[j][0] - P[i][0], dz = P[j][1] - P[i][1], d = Math.hypot(dx, dz) || 0.01, want = Math.min(gap, (j - i) * 0.95);
      if (d >= want) continue;
      const k = ((want - d) / d) * 0.22;
      P[j][0] += dx * k; P[j][1] += dz * k; P[i][0] -= dx * k; P[i][1] -= dz * k; moved = true;
    }
    if (!moved) return pts;
    for (let i = 2; i < n - 2; i++) { P[i][0] += ((P[i - 1][0] + P[i + 1][0]) / 2 - P[i][0]) * 0.3; P[i][1] += ((P[i - 1][1] + P[i + 1][1]) / 2 - P[i][1]) * 0.3; }
  }
  return P;
}

/** Weg über das Gelände (Dijkstra auf grobem Raster, Steigung kostet), von mehreren Startpunkten zu einem Ziel */
export function* routeSteps(F: Form600, src: readonly [number, number][], goal: { x: number; z: number; r: number }, avoid: readonly { x: number; z: number; r: number }[] = []): Generator<void, [number, number][] | null> {
  const g = Math.max(2.5, F.cell * (F.n > 330 ? 3 : 2)), half = -F.x0, N = Math.floor((half * 2) / g) + 1;
  const cost = new Float32Array(N * N).fill(Infinity), prev = new Int32Array(N * N).fill(-1), H = new Float32Array(N * N).fill(-99);
  const X = (i: number) => -half + i * g;
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) { const x = X(i), z = X(j); H[j * N + i] = F.rift && F.at(x, z, F.rift.sd) < 1.5 ? -99 : F.at(x, z); } if ((j & 31) === 31) yield; }
  // fremde Hochflächen umgehen
  const near = avoid.filter((m) => Math.hypot(m.x - goal.x, m.z - goal.z) > 1), toll = (x: number, z: number) => { for (const m of near) if (Math.hypot(m.x - x, m.z - z) < m.r + 3) return 5; return 1; };
  const heap: number[] = [], key: number[] = [];
  const push = (k: number, c: number) => { let i = heap.length; heap.push(k); key.push(c); while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= c) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = k; key[i] = c; };
  const pop = (): number => {
    const top = heap[0], k = heap.pop()!, c = key.pop()!, m = heap.length;
    if (m) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= m) break; if (q + 1 < m && key[q + 1] < key[q]) q++; if (key[q] >= c) break; heap[i] = heap[q]; key[i] = key[q]; i = q; } heap[i] = k; key[i] = c; }
    return top;
  };
  for (const [x, z] of src) { const i = Math.round((x + half) / g), j = Math.round((z + half) / g); if (i < 1 || j < 1 || i > N - 2 || j > N - 2) continue; const k = j * N + i; if (cost[k] > 0) { cost[k] = 0; H[k] = Math.max(H[k], F.at(x, z)); push(k, 0); } }
  let end = -1, it = 0;
  const done = new Uint8Array(N * N);
  while (heap.length) {
    const k = pop();
    if (done[k]) continue;
    done[k] = 1;
    if ((++it & 2047) === 0) yield;
    const i = k % N, j = (k / N) | 0;
    if (Math.hypot(X(i) - goal.x, X(j) - goal.z) <= goal.r + g * 0.5) { end = k; break; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 1 || jj < 1 || ii > N - 2 || jj > N - 2) continue;
      const m = jj * N + ii;
      if (done[m] || H[m] < 0.7) continue;
      const ds = g * (di && dj ? 1.414 : 1), s = Math.abs(H[m] - H[k]) / ds;
      const c = cost[k] + ds * toll(X(ii), X(jj)) * (1 + (s / 0.3) ** 2 * 1.6 + (s > 0.5 ? (s - 0.5) * 26 : 0) + (H[m] < 1.1 ? 0.6 : 0));
      if (c < cost[m]) { cost[m] = c; prev[m] = k; push(m, c); }
    }
  }
  if (end < 0) return null;
  const out: [number, number][] = [];
  for (let k = end; k >= 0; k = prev[k]) out.push([X(k % N), X((k / N) | 0)]);
  out.reverse();
  out.push([goal.x + (out[out.length - 1][0] - goal.x) * 0.4, goal.z + (out[out.length - 1][1] - goal.z) * 0.4]);
  // jeden zweiten Punkt weglassen: ruhigere Kurven
  const slim = out.filter((_, i) => i === 0 || i === out.length - 1 || i % 2 === 0);
  return slim.length > 1 ? slim : null;
}
