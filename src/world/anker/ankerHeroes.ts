// Ankerglück 4.9.6e: die drei begehbaren Bauten – Taverne „Zum Schwarzen Anker“, die offene Meister-Schmiede und die Karibik-Kathedrale.
// Alles in Lot-Koordinaten (vorn = lokal −z), Wände mit echter Dicke (außen/innen getrennt), Öffnungen ≥ 2,8 × 3,2 m, Räume ≥ 4,5 m (Kathedrale ≥ 12 m):
// die 3rd-Person-Kamera hat überall Platz. Einrichtung als Instanz-Orte (`PropPlace`), Licht über den Lichthof-Dienst (`GlowPlaced`).
import { Vector3 } from 'three';
import type { GlowKind } from '../../render/glow';
import { HARBOR_DIMS, type HarborAsset } from '../harbor496d';
import type { Blocker } from '../islandGround';
import { addAnkerFloor } from './ankerField';
import type { Batch, RGB, V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink } from './ankerTown';

export interface PropPlace { kind: HarborAsset; x: number; y: number; z: number; yaw: number; s: number; sy?: number; pitch?: number; roll?: number }
export interface HeroOut { props: PropPlace[] }

type H = (x: number, z: number) => number;
type P2 = [number, number];

const STONE: RGB = [0.56, 0.52, 0.45], STONE_I: RGB = [0.6, 0.55, 0.47], CORAL: RGB = [0.62, 0.58, 0.5];
const WOOD: RGB = [0.5, 0.36, 0.24], WOOD_D: RGB = [0.3, 0.21, 0.14], WOOD_L: RGB = [0.66, 0.52, 0.36];
const TILE: RGB = [0.46, 0.31, 0.25];
const WARM: RGB = [1.25, 0.95, 0.55];
const TAV_FLOOR: RGB = [0.3, 0.21, 0.15], RUNNER: RGB = [0.5, 0.07, 0.07], RUNNER_D: RGB = [0.62, 0.48, 0.16];

/** Bau-Rahmen eines Lots: lokale Koordinaten → Insel, Hindernisse, Böden, Lichter */
export class Loc {
  readonly c: number; readonly s: number;
  constructor(readonly B: Batch, readonly sink: AnkerSink, readonly x: number, readonly y: number, readonly z: number, readonly yaw: number) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  P(lx: number, ly: number, lz: number): V3 { return [this.x + lx * this.c + lz * this.s, this.y + ly, this.z - lx * this.s + lz * this.c]; }
  N(lx: number, ly: number, lz: number): V3 { return [lx * this.c + lz * this.s, ly, -lx * this.s + lz * this.c]; }
  W(lx: number, lz: number): P2 { return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c]; }
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, n: V3): void {
    const q = this.N(n[0], n[1], n[2]);
    this.B.quad(mat, this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), this.P(c[0], c[1], c[2]), this.P(d[0], d[1], d[2]), q[0], q[1], q[2]);
  }
  tri(mat: string, a: V3, b: V3, c: V3, n: V3): void {
    const q = this.N(n[0], n[1], n[2]);
    this.B.tri(mat, this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), this.P(c[0], c[1], c[2]), q[0], q[1], q[2]);
  }
  box(mat: string, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, lyaw = 0, skip = 0, pitch = 0): void {
    const p = this.P(lx, ly, lz);
    this.B.box(mat, p[0], p[1], p[2], sx, sy, sz, this.yaw + lyaw, skip, pitch);
  }
  col(mat: string, lx: number, ly: number, lz: number, r0: number, r1: number, h: number, n = 10): void {
    const p = this.P(lx, ly, lz);
    this.B.column(mat, p[0], p[1], p[2], r0, r1, h, n, false);
  }
  /** Hindernis als Quader (Mitte lokal, Breite entlang lokal x); `low` = überspringbare Höhe, `camTop` = Oberkante für die Kamera (lokal) */
  block(lx: number, lz: number, w: number, d: number, o: { low?: number; camTop?: number; top?: number; lyaw?: number } = {}): void {
    const p = this.W(lx, lz);
    const b: Blocker = { x: this.sink.ox + p[0], z: this.sink.oz + p[1], r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, yaw: this.yaw + (o.lyaw ?? 0) };
    if (o.low !== undefined) b.low = o.low;
    if (o.top !== undefined) b.top = this.y + o.top;
    if (o.camTop !== undefined) b.camTop = this.y + o.camTop;
    this.sink.blockers.push(b);
  }
  round(lx: number, lz: number, r: number, low?: number): void {
    const p = this.W(lx, lz);
    const b: Blocker = { x: this.sink.ox + p[0], z: this.sink.oz + p[1], r };
    if (low !== undefined) b.low = low;
    this.sink.blockers.push(b);
  }
  floor(x0: number, z0: number, x1: number, z1: number, ly: number): void {
    addAnkerFloor([this.W(x0, z0), this.W(x1, z0), this.W(x1, z1), this.W(x0, z1)], this.y + ly);
  }
  rect(x0: number, z0: number, x1: number, z1: number): P2[] { return [this.W(x0, z0), this.W(x1, z0), this.W(x1, z1), this.W(x0, z1)]; }
  glow(kind: GlowKind, lx: number, ly: number, lz: number, size?: number, ground: number | null = 0.05, pool?: number): void {
    const p = this.P(lx, ly, lz);
    this.sink.glows.push({ kind, x: p[0], y: p[1], z: p[2], ground: ground === null ? null : this.y + ground, size, pool });
  }
  prop(out: PropPlace[], kind: HarborAsset, lx: number, ly: number, lz: number, lyaw = 0, s = 1): void {
    const p = this.P(lx, ly, lz);
    out.push({ kind, x: p[0], y: p[1], z: p[2], yaw: this.yaw + lyaw, s });
  }
  /** Blickrichtung einer Figur, die in lokale Richtung (dx, dz) schaut */
  face(dx: number, dz: number): number { const n = this.N(dx, 0, dz); return Math.atan2(n[0], n[2]); }
  smoke(lx: number, ly: number, lz: number): void { const p = this.P(lx, ly, lz); this.sink.smoke.push(new Vector3(this.sink.ox + p[0], p[1], this.sink.oz + p[2])); }
  /** derselbe Rahmen für einen anderen Flächen-Sammler */
  on(B: Batch): Loc { return new Loc(B, this.sink, this.x, this.y, this.z, this.yaw); }
}

export interface Open { u0: number; u1: number; v0: number; v1: number; arch?: boolean; pane?: RGB[] }

/** Wandfläche a → b (lokal) zwischen y0 und y1 mit Öffnungen (u entlang der Wand, v = Höhe lokal); Rundbogen: v1 = Scheitel */
function wallFace(L: Loc, mat: string, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, nx: number, nz: number, opens: readonly Open[]): void {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  const us = [0, len], vs = [y0, y1];
  for (const o of opens) { us.push(o.u0, o.u1); vs.push(o.v0, o.v1); if (o.arch) vs.push(o.v1 - (o.u1 - o.u0) / 2); }
  const uniq = (a: number[], lo: number, hi: number) => [...new Set(a.map((v) => Math.round(Math.min(hi, Math.max(lo, v)) * 1000) / 1000))].sort((p, q) => p - q);
  const U = uniq(us, 0, len), V = uniq(vs, y0, y1);
  const pt = (u: number, v: number): V3 => [ax + ux * u, v, az + uz * u];
  for (let i = 0; i + 1 < U.length; i++) for (let j = 0; j + 1 < V.length; j++) {
    const um = (U[i] + U[i + 1]) / 2, vm = (V[j] + V[j + 1]) / 2;
    let hole = false;
    for (const o of opens) if (um > o.u0 && um < o.u1 && vm > o.v0 && vm < o.v1) { hole = true; break; }
    if (!hole) L.quad(mat, pt(U[i], V[j]), pt(U[i + 1], V[j]), pt(U[i + 1], V[j + 1]), pt(U[i], V[j + 1]), [nx, 0, nz]);
  }
  for (const o of opens) if (o.arch) {
    const R = (o.u1 - o.u0) / 2, uc = (o.u0 + o.u1) / 2, ys = o.v1 - R, N = 10;
    for (let i = 0; i < N; i++) {
      const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N);
      L.quad(mat, pt(uc + R * Math.cos(t0), ys + R * Math.sin(t0)), pt(uc + R * Math.cos(t1), ys + R * Math.sin(t1)), pt(uc + R * Math.cos(t1), o.v1), pt(uc + R * Math.cos(t0), o.v1), [nx, 0, nz]);
    }
  }
}

interface WallOpts { th: number; out: string; tOut: RGB; inn: string; tInn: RGB; /** Bezugspunkt innen (lokal) */ rx?: number; rz?: number; block?: boolean; glass?: Loc; foot?: number }

/** Wand mit Dicke: Außen- und Innenfläche, Laibungen, Scheiben (Buntglas) und Hindernisse zwischen den Türen */
function thickWall(L: Loc, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, opens: readonly Open[], o: WallOpts): void {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  let nx = uz, nz = -ux;
  if (nx * ((ax + bx) / 2 - (o.rx ?? 0)) + nz * ((az + bz) / 2 - (o.rz ?? 0)) < 0) { nx = -nx; nz = -nz; }
  const B = L.B, th = o.th, ix = -nx * th, iz = -nz * th;
  B.tint(o.tOut);
  wallFace(L, o.out, ax, az, bx, bz, y0 - (o.foot ?? 0), y1, nx, nz, opens);
  B.tint(o.tInn);
  wallFace(L, o.inn, ax + ix, az + iz, bx + ix, bz + iz, y0, y1, -nx, -nz, opens);
  const pt = (u: number, v: number, k: number): V3 => [ax + ux * u + ix * k, v, az + uz * u + iz * k];
  for (const q of opens) {
    const R = (q.u1 - q.u0) / 2, top = q.arch ? q.v1 - R : q.v1;
    B.tint(o.tOut, 0.86);
    L.quad(o.out, pt(q.u0, q.v0, 0), pt(q.u0, q.v0, 1), pt(q.u0, top, 1), pt(q.u0, top, 0), [ux, 0, uz]);
    L.quad(o.out, pt(q.u1, q.v0, 0), pt(q.u1, q.v0, 1), pt(q.u1, top, 1), pt(q.u1, top, 0), [-ux, 0, -uz]);
    if (q.v0 > y0 + 0.06) L.quad(o.out, pt(q.u0, q.v0, 0), pt(q.u1, q.v0, 0), pt(q.u1, q.v0, 1), pt(q.u0, q.v0, 1), [0, 1, 0]);
    if (!q.arch) L.quad(o.out, pt(q.u0, q.v1, 0), pt(q.u1, q.v1, 0), pt(q.u1, q.v1, 1), pt(q.u0, q.v1, 1), [0, -1, 0]);
    else {
      const uc = (q.u0 + q.u1) / 2, N = 10;
      for (let i = 0; i < N; i++) {
        const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N), tm = (t0 + t1) / 2;
        L.quad(o.out, pt(uc + R * Math.cos(t0), top + R * Math.sin(t0), 0), pt(uc + R * Math.cos(t1), top + R * Math.sin(t1), 0), pt(uc + R * Math.cos(t1), top + R * Math.sin(t1), 1), pt(uc + R * Math.cos(t0), top + R * Math.sin(t0), 1),
          [-ux * Math.cos(tm), -Math.sin(tm), -uz * Math.cos(tm)]);
      }
    }
    // Buntglas in der Wandmitte (beidseitig sichtbar)
    if (q.pane && o.glass) {
      const G = o.glass, nb = Math.max(2, Math.round((top - q.v0) / 0.52)), uc = (q.u0 + q.u1) / 2, nc = 4, cw = (q.u1 - q.u0) / nc, np = q.pane.length;
      for (const k of [0.45, 0.55]) {
        const sgn: V3 = k < 0.5 ? [nx, 0, nz] : [-nx, 0, -nz], lum = k < 0.5 ? 0.7 : 1.35;
        // Mosaik aus kleinen Feldern (Rautenfolge), außen gedämpft, innen leuchtend
        for (let j = 0; j < nb; j++) for (let h = 0; h < nc; h++) {
          const c = q.pane[(j * 2 + h * 3 + ((j + h) % 3 === 0 ? 1 : 0) + (h === 1 || h === 2 ? j : 0)) % np], v0 = q.v0 + ((top - q.v0) * j) / nb, v1 = q.v0 + ((top - q.v0) * (j + 1)) / nb;
          G.B.tint(c, lum);
          G.quad('licht', pt(q.u0 + cw * h, v0, k), pt(q.u0 + cw * (h + 1), v0, k), pt(q.u0 + cw * (h + 1), v1, k), pt(q.u0 + cw * h, v1, k), sgn);
        }
        if (q.arch) for (let i = 0; i < 8; i++) {
          const t0 = Math.PI * (1 - i / 8), t1 = Math.PI * (1 - (i + 1) / 8);
          G.B.tint(q.pane[(i * 2 + 1) % np], lum);
          G.tri('licht', pt(uc, top, k), pt(uc + R * Math.cos(t0), top + R * Math.sin(t0), k), pt(uc + R * Math.cos(t1), top + R * Math.sin(t1), k), sgn);
        }
      }
      // Bleiruten und Steinpfosten: Mittelpfosten, Querstege
      const wl = q.u1 - q.u0, mid = pt(uc, q.v0, 0.5), yawW = Math.atan2(-uz, ux);
      B.tint([0.1, 0.1, 0.11]);
      L.box('steinI', mid[0], q.v0, mid[2], 0.07, top - q.v0 + (q.arch ? R : 0), 0.16, yawW);
      for (const f of [0.25, 0.75]) { const m2 = pt(q.u0 + wl * f, q.v0, 0.5); L.box('steinI', m2[0], q.v0, m2[2], 0.035, top - q.v0, 0.14, yawW); }
      for (let j = 1; j * 1.56 < top - q.v0 + 0.3; j++) L.box('steinI', mid[0], q.v0 + j * 1.56 - 0.03, mid[2], wl, 0.06, 0.14, yawW);
      // 4.9.6e-1c: Bleiruten zwischen allen Feldern (dunkel, 2,5 cm), dazu Speichen im Bogen – liest sich als echtes Bleiglas
      B.tint([0.05, 0.05, 0.055]);
      for (let h = 1; h < nc; h++) { if (h === 2) continue; const m2 = pt(q.u0 + cw * h, q.v0, 0.5); L.box('steinI', m2[0], q.v0, m2[2], 0.025, top - q.v0, 0.13, yawW); }
      for (let j = 1; j < nb; j++) { const v = q.v0 + ((top - q.v0) * j) / nb; L.box('steinI', mid[0], v - 0.0125, mid[2], wl, 0.025, 0.13, yawW); }
      if (q.arch) for (let i = 1; i < 8; i++) {
        const t = Math.PI * (1 - i / 8), ex = Math.cos(t), ey = Math.sin(t), px = -ey * 0.0125, py = ex * 0.0125;
        for (const [k, sg] of [[0.43, 1], [0.57, -1]] as const) {
          const nn: V3 = [nx * sg, 0, nz * sg];
          L.quad('steinI', pt(uc + px, top + py, k), pt(uc - px, top - py, k), pt(uc + R * ex - px, top + R * ey - py, k), pt(uc + R * ex + px, top + R * ey + py, k), nn);
        }
      }
    }
  }
  if (o.block !== false) {
    const doors = opens.filter((q) => q.v0 <= y0 + 0.06).sort((p, q) => p.u0 - q.u0);
    let s0 = 0;
    const seg = (a: number, b: number) => { if (b - a > 0.05) L.block(ax + ux * (a + b) / 2 + ix / 2, az + uz * (a + b) / 2 + iz / 2, b - a, th, { lyaw: Math.atan2(-uz, ux), camTop: y1 }); };
    for (const d of doors) { seg(s0, d.u0); s0 = d.u1; }
    seg(s0, len);
  }
}

/** Satteldach: First entlang lokal x (`alongX`) oder z; Ziegel außen, optional Holz innen (offener Dachstuhl), Giebeldreiecke */
function gableRoof(L: Loc, x0: number, x1: number, z0: number, z1: number, yE: number, rise: number, over: number, alongX: boolean, tile: RGB, inner: string | null, gable: string | null, tGable: RGB): void {
  const B = L.B;
  const M = (p: number, y: number, q: number): V3 => (alongX ? [p, y, q] : [q, y, p]);
  const p0 = alongX ? x0 : z0, p1 = alongX ? x1 : z1, q0 = alongX ? z0 : x0, q1 = alongX ? z1 : x1, qm = (q0 + q1) / 2, half = (q1 - q0) / 2, k = rise / half, yR = yE + rise, yO = yE - over * k;
  const len = Math.hypot(half, rise), ny = half / len, nq = rise / len;
  for (const s of [-1, 1]) {
    const qe = s < 0 ? q0 - over : q1 + over, n = M(0, ny, s * nq);
    B.tint(tile);
    L.quad('ziegel', M(p0 - over, yO, qe), M(p1 + over, yO, qe), M(p1 + over, yR, qm), M(p0 - over, yR, qm), n);
    B.tint(WOOD_D);
    // Unterseite des Überstands und Stirnbrett
    L.quad('holz', M(p0 - over, yO - 0.06, qe), M(p1 + over, yO - 0.06, qe), M(p1 + over, yE - 0.06, s < 0 ? q0 : q1), M(p0 - over, yE - 0.06, s < 0 ? q0 : q1), M(0, -ny, -s * nq));
    L.quad('holz', M(p0 - over, yO - 0.16, qe), M(p1 + over, yO - 0.16, qe), M(p1 + over, yO + 0.04, qe), M(p0 - over, yO + 0.04, qe), M(0, 0, s));
    if (inner) { B.tint(WOOD); L.quad(inner, M(p0, yE - 0.1, s < 0 ? q0 : q1), M(p1, yE - 0.1, s < 0 ? q0 : q1), M(p1, yR - 0.1, qm), M(p0, yR - 0.1, qm), M(0, -ny, -s * nq)); }
  }
  B.tint(tile, 0.8);
  const rm = M((p0 + p1) / 2, yR - 0.05, qm);
  L.box('ziegel', rm[0], rm[1], rm[2], alongX ? p1 - p0 + 2 * over : 0.42, 0.2, alongX ? 0.42 : p1 - p0 + 2 * over);
  for (const s of [-1, 1]) {
    const p = s < 0 ? p0 : p1;
    if (gable) { B.tint(tGable); L.tri(gable, M(p, yE, q0), M(p, yE, q1), M(p, yR, qm), M(s, 0, 0)); }
    if (inner) { B.tint(tGable, 0.9); L.tri(gable ?? inner, M(p - s * 0.35, yE, q0), M(p - s * 0.35, yE, q1), M(p - s * 0.35, yR, qm), M(-s, 0, 0)); }
    // Ortgang: Überstand am Giebel von unten
    B.tint(WOOD_D);
    for (const t of [-1, 1]) L.quad('holz', M(p, yE - 0.05, t < 0 ? q0 : q1), M(p + s * over, yE - 0.05, t < 0 ? q0 : q1), M(p + s * over, yR - 0.05, qm), M(p, yR - 0.05, qm), M(0, -ny, -t * nq));
  }
}

/** Stufen vor einem Eingang (Mitte cx, Vorderkante zF, nach lokal −z hinunter bis zum Gelände) */
function frontSteps(L: Loc, Hh: H, cx: number, zF: number, width: number, top = 0.05): void {
  const w = L.W(cx, zF - 1.6), g = Hh(w[0], w[1]);
  const drop = L.y + top - (Number.isFinite(g) ? g : L.y);
  if (drop < 0.14) return;
  const n = Math.min(9, Math.ceil(drop / 0.19)), rise = drop / n, run = 0.36;
  L.B.tint(CORAL);
  for (let k = 0; k < n - 1; k++) {
    const y = top - (k + 1) * rise, z1 = zF - k * run, z0 = z1 - run;
    L.box('koralle', cx, y - 1.6, (z0 + z1) / 2, width + (n - 2 - k) * 0, 1.6, run, 0, 1);
    L.floor(cx - width / 2, z0, cx + width / 2, z1, y);
  }
}

/** Hängelaterne: Kette, Käfig, warmer Kern, Lichtquelle */
function lantern(L: Loc, G: Loc, lx: number, yTop: number, lz: number, drop: number): void {
  L.B.tint(WOOD_D, 0.6);
  L.box('holz', lx, yTop - drop, lz, 0.03, drop, 0.03);
  L.box('holz', lx, yTop - drop - 0.34, lz, 0.24, 0.04, 0.24);
  L.box('holz', lx, yTop - drop - 0.04, lz, 0.26, 0.05, 0.26);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.box('holz', lx + dx * 0.1, yTop - drop - 0.32, lz + dz * 0.1, 0.025, 0.3, 0.025);
  G.B.tint(WARM);
  G.box('licht', lx, yTop - drop - 0.29, lz, 0.13, 0.22, 0.13);
  L.glow('lamp', lx, yTop - drop - 0.18, lz, 0.32);
}

function tavern(L: Loc, G: Loc, Hh: H, out: HeroOut, wallTint: RGB): void {
  const B = L.B, hw = 7.5, hd = 5.5, zV = -2.9, Hw = 5.0, th = 0.4;
  // 4.9.6e-1c: rauchig-warmer Ocker-Putz über der Täfelung statt hellem Kalk
  const x0 = -hw + 0.15, x1 = hw - 0.15, z1 = hd - 0.15, len = x1 - x0, inn: RGB = [0.5, 0.36, 0.22];
  // Sockel, Böden (Veranda-Bohlen, Terrakotta in der Schankstube)
  B.tint(STONE);
  L.box('stein', 0, -2.4, 0, 2 * hw, 2.4, 2 * hd, 0, 1 | 2);
  L.floor(-hw, -hd, hw, hd, 0.05);
  B.tint(WOOD);
  for (let k = 0; k < 10; k++) { const xa = -hw + (k * 2 * hw) / 10, xb = xa + (2 * hw) / 10; B.tint(WOOD, 0.9 + ((k * 7) % 5) * 0.04); L.quad('holz', [xa, 0.05, -hd], [xb, 0.05, -hd], [xb, 0.05, zV], [xa, 0.05, zV], [0, 1, 0]); }
  // 4.9.6e-1b: dunkler Dielenboden der Schankstube (Bohlen quer, Ton wechselt je Bohle)
  for (let k = 0; k < 14; k++) { const xa = -hw + (k * 2 * hw) / 14, xb = xa + (2 * hw) / 14; B.tint(TAV_FLOOR, 0.86 + ((k * 5) % 7) * 0.035); L.quad('holzI', [xa, 0.05, zV], [xb, 0.05, zV], [xb, 0.05, hd], [xa, 0.05, hd], [0, 1, 0]); }
  frontSteps(L, Hh, 0, -hd, 5.2);
  // Wände der Schankstube
  const W: WallOpts = { th, out: 'putz', tOut: wallTint, inn: 'putzI', tInn: inn, rx: 0, rz: 1.2, glass: G };
  const win = (u: number, w = 1.5, v0 = 1.1, v1 = 3.1): Open => ({ u0: u - w / 2, u1: u + w / 2, v0, v1 });
  const door: Open = { u0: len / 2 - 1.6, u1: len / 2 + 1.6, v0: 0.05, v1: 3.55 };
  thickWall(L, x0, zV, x1, zV, 0.05, Hw, [door, win(2.7), win(len - 2.7)], W);
  thickWall(L, x0, zV, x0, z1, 0.05, Hw, [win(2.6), win(6.0)], W);
  thickWall(L, x1, zV, x1, z1, 0.05, Hw, [win(1.7)], W);
  thickWall(L, x0, z1, x1, z1, 0.05, Hw, [win(3.2, 1.3, 3.0, 4.1), win(len - 3.2, 1.3, 3.0, 4.1)], W);
  // 4.9.6e-1b: dunkle Holzvertäfelung bis unter die Fenster (Rück- und Seitenwände, Front innen), Abschlussleiste
  // 4.9.6e-1c: hohe, dunkle Kassetten-Täfelung (1,05 m an den Fensterwänden, 1,65 m an der Rückwand) mit Rahmenleisten und Stielen
  const WH = 1.05, WR = 1.65;
  B.tint(WOOD_D, 0.82);
  L.box('holzI', 0, 0.05, z1 - th - 0.03, len - 2 * th, WR, 0.06);
  L.box('holzI', x0 + th + 0.03, 0.05, (zV + z1) / 2, 0.06, WH, z1 - zV - 2 * th);
  L.box('holzI', x1 - th - 0.03, 0.05, (zV + z1) / 2 - 2.6, 0.06, WH, z1 - zV - 2 * th - 5.4);
  for (const [a, b] of [[x0 + th, -1.75], [1.75, x1 - th]] as const) L.box('holzI', (a + b) / 2, 0.05, zV + th + 0.03, b - a, WH, 0.06);
  B.tint([0.17, 0.115, 0.08]);
  L.box('holzI', 0, WR + 0.05, z1 - th - 0.05, len - 2 * th, 0.09, 0.12);
  L.box('holzI', 0, 0.05, z1 - th - 0.05, len - 2 * th, 0.16, 0.1);
  L.box('holzI', x0 + th + 0.05, WH + 0.05, (zV + z1) / 2, 0.1, 0.08, z1 - zV - 2 * th);
  L.box('holzI', x1 - th - 0.05, WH + 0.05, (zV + z1) / 2 - 2.6, 0.1, 0.08, z1 - zV - 2 * th - 5.4);
  for (let x = x0 + th + 0.45; x < x1 - th - 0.3; x += 0.92) L.box('holzI', x, 0.05, z1 - th - 0.07, 0.07, WR, 0.04);
  for (let z = zV + th + 0.45; z < z1 - th - 0.3; z += 0.92) L.box('holzI', x0 + th + 0.07, 0.05, z, 0.04, WH, 0.07);
  // Ständerbalken vor den Wänden bis unter die Deckenbalken
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('holzI', bx, 0.05, z1 - th - 0.1, 0.22, Hw - 0.05, 0.16);
  // Holz: Türrahmen, Stürze, offene Läden an der Fassade
  B.tint(WOOD_D);
  for (const s of [-1, 1]) L.box('holz', s * 1.7, 0.05, zV - 0.05, 0.2, 3.6, 0.5);
  L.box('holz', 0, 3.55, zV - 0.05, 3.8, 0.24, 0.5);
  for (const u of [2.7, len - 2.7]) {
    const cx = x0 + u;
    B.tint(WOOD_D);
    L.box('holz', cx, 3.1, zV - 0.03, 1.9, 0.16, 0.12);
    L.box('holz', cx, 0.98, zV - 0.08, 1.8, 0.12, 0.22);
    L.box('holz', cx, 1.1, zV + th / 2, 0.06, 2.0, 0.06);
    L.box('holz', cx, 2.06, zV + th / 2, 1.5, 0.06, 0.06);
    B.tint([0.2, 0.34, 0.36]);
    for (const s of [-1, 1]) L.box('holz', cx + s * 1.16, 1.1, zV - 0.05, 0.74, 2.0, 0.06);
  }
  // Decke mit Balken (lichte Höhe 4,68 m), Satteldach
  B.tint(WOOD_D, 1.2);
  L.quad('holzI', [x0, Hw, zV], [x1, Hw, zV], [x1, Hw, z1], [x0, Hw, z1], [0, -1, 0]);
  // 4.9.6e-1c: kräftige Deckenbalken (0,38 × 0,48 m), Unterzug, Querbalken dazwischen, Kopfbänder an den Ständern
  B.tint([0.17, 0.11, 0.075]);
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('holzI', bx, Hw - 0.48, (zV + z1) / 2, 0.38, 0.48, z1 - zV - 2 * th);
  L.box('holzI', 0, Hw - 0.78, (zV + z1) / 2, len - 2 * th, 0.3, 0.32);
  B.tint([0.2, 0.135, 0.09]);
  for (let z = zV + th + 0.6; z < z1 - th - 0.3; z += 1.15) L.box('holzI', 0, Hw - 0.2, z, len - 2 * th, 0.2, 0.16);
  B.tint([0.17, 0.11, 0.075]);
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('holzI', bx, Hw - 1.45, z1 - th - 0.55, 0.14, 0.14, 1.0, 0, 0, 0.78);
  gableRoof(L, -hw, hw, zV - 0.2, hd, Hw + 0.12, 2.7, 0.6, true, TILE, null, 'putz', wallTint);
  L.sink.ceilings.push({ poly: L.rect(-hw, zV, hw, hd), y0: L.y + Hw - 0.08, y1: L.y + Hw + 3.6 });
  // Veranda: Pfosten, Geländer, Pultdach
  const zP = -hd + 0.22, yV = 3.36;
  for (const px of [-7.15, -2.5, 2.5, 7.15]) { B.tint(WOOD_D); L.box('holz', px, 0.05, zP, 0.24, yV - 0.05, 0.24); L.round(px, zP, 0.22); }
  B.tint(WOOD_D);
  L.box('holz', 0, yV, zP, 2 * hw - 0.2, 0.22, 0.26);
  for (const [a, b] of [[-7.15, -2.5], [2.5, 7.15]] as const) {
    L.box('holz', (a + b) / 2, 0.98, zP, b - a, 0.09, 0.12);
    L.box('holz', (a + b) / 2, 0.3, zP, b - a, 0.07, 0.08);
    for (let k = 1; k < 9; k++) L.box('holz', a + ((b - a) * k) / 9, 0.3, zP, 0.06, 0.7, 0.06);
    L.block((a + b) / 2, zP, b - a, 0.16, { low: 1.05 });
  }
  for (const s of [-1, 1]) {
    L.box('holz', s * 7.15, 0.98, (zP + zV) / 2, 0.12, 0.09, zV - zP);
    for (let k = 1; k < 5; k++) L.box('holz', s * 7.15, 0.3, zP + ((zV - zP) * k) / 5, 0.06, 0.7, 0.06);
    L.block(s * 7.15, (zP + zV) / 2, 0.16, zV - zP, { low: 1.05 });
  }
  B.tint(TILE, 0.92);
  L.quad('ziegel', [-hw - 0.3, yV + 0.14, -hd - 0.45], [hw + 0.3, yV + 0.14, -hd - 0.45], [hw + 0.3, 4.45, zV], [-hw - 0.3, 4.45, zV], [0, 0.94, -0.34]);
  B.tint(WOOD);
  L.quad('holz', [-hw - 0.3, yV + 0.06, -hd - 0.45], [hw + 0.3, yV + 0.06, -hd - 0.45], [hw + 0.3, 4.37, zV], [-hw - 0.3, 4.37, zV], [0, -0.94, 0.34]);
  for (const s of [-1, 1]) L.tri('holz', [s * (hw + 0.3), yV + 0.1, -hd - 0.45], [s * (hw + 0.3), yV + 0.1, zV], [s * (hw + 0.3), 4.41, zV], [s, 0, 0]);
  L.sink.ceilings.push({ poly: L.rect(-hw, -hd - 0.4, hw, zV), y0: L.y + yV, y1: L.y + 4.6 });
  // Wirtshausschild über dem Eingang: Brett auf dem Verandadach, schwarzer Anker davor
  B.tint([0.1, 0.09, 0.09]);
  L.box('holz', 0, yV + 0.3, -hd - 0.3, 3.0, 1.0, 0.08);
  B.tint(WOOD_L);
  L.box('holz', 0, yV + 0.24, -hd - 0.31, 3.16, 0.08, 0.12);
  L.box('holz', 0, yV + 1.28, -hd - 0.31, 3.16, 0.08, 0.12);
  L.prop(out.props, 'anker', 0, yV + 0.36, -hd - 0.42, 0, 0.31);
  for (const s of [-1, 1]) lantern(L, G, s * 2.5, yV, -hd + 0.62, 0.45);
  // Kamin an der rechten Wand: Steinkamin (Modell 28, Front in den Raum), flackerndes Feuer, Schlot außen mit Rauch; darüber
  // der gemauerte Rauchfang bis zur Decke
  const fz = 2.2, fx = x1 - th, [kw, kd, kh] = HARBOR_DIMS.steinkamin;
  L.prop(out.props, 'steinkamin', fx - kd / 2 - 0.02, 0.05, fz, -Math.PI / 2, 1);
  B.tint(STONE_I, 0.8);
  L.box('steinI', fx - 0.3, kh + 0.05, fz, 0.6, Hw - kh - 0.05, kw * 0.7);
  L.glow('fire', fx - kd * 0.45, 0.32, fz, 0.42, 0.05, 4.6);
  L.block(fx - kd / 2, fz, kd, kw, { camTop: Hw });
  B.tint(STONE);
  L.box('stein', x1 + 0.4, -2.2, fz, 1.0, Hw + 2.2 + 3.4, 1.4, 0, 1);
  B.tint(CORAL);
  L.box('koralle', x1 + 0.4, Hw + 3.4, fz, 1.2, 0.2, 1.6);
  L.smoke(x1 + 0.4, Hw + 3.8, fz);
  L.block(x1 + 0.4, fz, 1.0, 1.4, { camTop: Hw + 3.4 });
  // Licht (gedimmt, warm): zwei Kerzen-Kronleuchter (Modell 32) unter den Deckenbalken, eine Hängelaterne am Eingang, warme Fenster
  for (const [cx, cz] of [[-3.45, 0.2], [3.45, 0.9]] as const) {
    const top = Hw - 0.36, [, , ch] = HARBOR_DIMS.kronleuchter, y = top - 0.55 - ch;
    L.prop(out.props, 'kronleuchter', cx, y, cz, cx, 1);
    L.B.tint(WOOD_D, 0.5);
    L.box('holz', cx, y + ch - 0.05, cz, 0.03, 0.62, 0.03);
    L.glow('lamp', cx, y + ch * 0.45, cz, 0.36, 0.05, 3.0);
  }
  lantern(L, G, 0, Hw - 0.36, -1.7, 0.6);
  for (const u of [2.7, len - 2.7]) L.glow('window', x0 + u, 2.0, zV - 0.3, 0.9, 0.05);
  // Einrichtung: Tresen an der Rückwand – das Modell hat sein Regal auf lokal −z: um 180° gedreht steht es bündig an der Wand, der
  // Schanktisch zeigt in den Raum (4.9.6e-1b); warmes Tresenlicht darüber. Dazu runde Tische, Hocker, Krüge, Fässer
  const zc = z1 - th - 1.55;
  L.prop(out.props, 'tresen', -3.0, 0.05, zc, Math.PI, 1);
  L.block(-3.0, zc, 5.0, 2.9, { low: 1.3 });
  lantern(L, G, -4.3, Hw - 0.32, zc - 0.55, 1.35);
  lantern(L, G, -1.7, Hw - 0.32, zc - 0.55, 1.35);
  L.glow('lamp', -3.0, 1.25, zc - 0.6, 0.5, 0.05, 3.4);
  // lange Tischgruppe (Modell 36) in der Raummitte, Wandregal (33) zwischen den Fenstern links, rotes Banner (35) an der Rückwand,
  // Kerzen-Gruppen (44) auf Tischen und am Kaminsims
  L.prop(out.props, 'tafel', 0.2, 0.05, 0.4, 0.12, 1);
  L.block(0.2, 0.4, HARBOR_DIMS.tafel[0] * 0.95, HARBOR_DIMS.tafel[1] * 0.85, { low: 0.85, lyaw: 0.12 });
  L.prop(out.props, 'kerzen', 0.5, 0.05 + 0.78, 0.4, 0.5, 0.9);
  const rs = 0.9, [rw, rd] = HARBOR_DIMS.wandregal;
  L.prop(out.props, 'wandregal', x0 + th + 0.1 + (rd * rs) / 2, 0.05, 1.4, Math.PI / 2, rs);
  L.block(x0 + th + 0.1 + (rd * rs) / 2, 1.4, rd * rs, rw * rs, { camTop: 2.0 });
  L.prop(out.props, 'banner', 1.5, 1.95, z1 - th - 0.14, Math.PI, 1);
  L.prop(out.props, 'kerzen', fx - kd + 0.25, 0.05 + kh * 0.47, fz - 0.62, 0, 0.7);
  const tables: P2[] = [[-4.9, -0.7], [4.3, -0.9], [4.2, 3.0]];
  tables.forEach(([tx, tz], i) => {
    L.prop(out.props, 'tisch', tx, 0.05, tz, i * 0.7, 0.86);
    L.round(tx, tz, 0.72, 0.8);
    for (let k = 0; k < 3; k++) { const a = i * 1.3 + (k * Math.PI * 2) / 3; L.prop(out.props, 'hocker', tx + Math.cos(a) * 1.18, 0.05, tz + Math.sin(a) * 1.18, a, 0.72); }
    for (let k = 0; k < 2; k++) { const a = i * 2.1 + k * 2.6; L.prop(out.props, 'krug', tx + Math.cos(a) * 0.36, 0.05 + 0.76 * 0.86, tz + Math.sin(a) * 0.36, a * 3, 1.15); }
    if (i !== 1) L.prop(out.props, 'kerzen', tx - 0.12, 0.05 + 0.76 * 0.86, tz + 0.1, i, 0.55);
  });
  for (let k = 0; k < 3; k++) L.prop(out.props, 'hocker', -4.6 + k * 1.5, 0.05, zc - 1.95, k, 0.86);
  // 4.9.6e-1c: vorne in der Mitte – Läufer vom Eingang zur Tafel, Fass-Stehtisch mit Hockern und Kerzen, Kerzen auf dem Sims
  B.tint(RUNNER, 0.95);
  L.quad('holzI', [-0.85, 0.062, zV + 0.45], [0.85, 0.062, zV + 0.45], [0.85, 0.062, -0.75], [-0.85, 0.062, -0.75], [0, 1, 0]);
  B.tint(RUNNER_D, 0.9);
  for (const s2 of [-1, 1]) L.quad('holzI', [s2 * 0.85, 0.064, zV + 0.45], [s2 * 0.7, 0.064, zV + 0.45], [s2 * 0.7, 0.064, -0.75], [s2 * 0.85, 0.064, -0.75], [0, 1, 0]);
  {
    const bx = -2.3, bz = -1.55;
    L.prop(out.props, 'fass', bx, 0.05, bz, 0.4, 1.05);
    B.tint(WOOD_D, 0.9);
    L.box('holzI', bx, 1.02, bz, 0.95, 0.06, 0.95, 0.35);
    L.prop(out.props, 'kerzen', bx + 0.1, 1.08, bz - 0.05, 0.3, 0.55);
    L.prop(out.props, 'krug', bx - 0.25, 1.08, bz + 0.18, 1.2, 1.1);
    L.round(bx, bz, 0.55, 1.1);
    for (let k = 0; k < 2; k++) { const a = 2.4 + k * 1.9; L.prop(out.props, 'hocker', bx + Math.cos(a) * 1.0, 0.05, bz + Math.sin(a) * 1.0, a, 0.8); }
    L.glow('lamp', bx + 0.1, 1.32, bz - 0.05, 0.18, 0.05, 1.6);
  }
  L.prop(out.props, 'kerzen', 2.4, 0.05, -2.2, 1.1, 0.8);
  L.glow('lamp', 2.4, 0.4, -2.2, 0.2, 0.05, 1.6);
  for (const [bx, bz, s] of [[6.4, 4.5, 1.1], [5.5, 4.6, 1.0], [6.5, 3.6, 0.95], [-6.6, -4.2, 1.05], [6.2, -4.3, 1.0]] as const) { L.prop(out.props, 'fass', bx, 0.05, bz, bx * 3, s); L.round(bx, bz, 0.42 * s, 1.0); }
}

function smithy(L: Loc, G: Loc, Hh: H, out: HeroOut): void {
  const B = L.B, hw = 6.5, hd = 5.0, yP = 3.1, yE = 5.0;
  // Sockel und Boden aus Steinplatten
  B.tint(STONE);
  L.box('stein', 0, -2.4, 0, 2 * hw, 2.4, 2 * hd, 0, 1 | 2);
  // 4.9.6e-1b: verrußter Steinboden – je Feld dunkler, je näher an Esse und Amboss (Ruß und Zunder), keine Deckschichten (kein Z-Fighting)
  const nx = 10, nz = 8;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = -hw + (2 * hw * i) / nx, xb = -hw + (2 * hw * (i + 1)) / nx, za = -hd + (2 * hd * j) / nz, zb = -hd + (2 * hd * (j + 1)) / nz;
    const mx = (xa + xb) / 2, mz = (za + zb) / 2, d = Math.min(Math.hypot(mx - 3.0, mz - 3.2), Math.hypot(mx - 1.1, mz - 0.9) + 0.8);
    const k = 0.55 + 0.45 * Math.min(1, d / 6.5) - ((i * 7 + j * 3) % 5) * 0.02;
    B.tint([0.4 * k, 0.37 * k, 0.33 * k]);
    L.quad('koralle', [xa, 0.05, za], [xb, 0.05, za], [xb, 0.05, zb], [xa, 0.05, zb], [0, 1, 0]);
  }
  L.floor(-hw, -hd, hw, hd, 0.05);
  frontSteps(L, Hh, 0, -hd, 2 * hw - 1.2);
  // Bruchstein-Pfeiler, darauf Fachwerk-Ständer und Rähm
  const px = [-hw + 0.55, 0, hw - 0.55], pz = [-hd + 0.55, hd - 0.55];
  for (const x of px) for (const z of pz) {
    B.tint(STONE);
    L.box('stein', x, 0.05, z, 0.95, yP, 0.95);
    B.tint(CORAL);
    L.box('koralle', x, yP + 0.05, z, 1.1, 0.16, 1.1);
    B.tint(WOOD_D);
    L.box('holz', x, yP + 0.21, z, 0.3, yE - yP - 0.21, 0.3);
    L.block(x, z, 0.95, 0.95, { camTop: yE });
  }
  B.tint(WOOD_D);
  for (const z of pz) L.box('holz', 0, yE - 0.3, z, 2 * hw - 0.6, 0.3, 0.32);
  for (const x of px) L.box('holz', x, yE - 0.3, 0, 0.3, 0.3, 2 * hd - 0.8);
  // Kopfbänder (schräge Streben) an den Ständern
  for (const x of px) for (const z of pz) for (const s of [-1, 1]) {
    if (Math.abs(x + s * 0.9) > hw) continue;
    L.box('holz', x + s * 0.62, yE - 1.25, z, 0.14, 1.3, 0.14, 0, 0, 0);
    L.box('holz', x + s * 0.62, yE - 0.45, z, 1.1, 0.12, 0.14);
  }
  // halbhohe Bruchsteinmauern hinten und seitlich (vorn offen)
  B.tint(STONE);
  for (const [a, b] of [[px[0], px[1]], [px[1], px[2]]] as const) {
    L.box('stein', (a + b) / 2, 0.05, pz[1], b - a - 0.95, 1.15, 0.5);
    L.block((a + b) / 2, pz[1], b - a - 0.95, 0.5, { low: 1.2 });
  }
  for (const x of [px[0], px[2]]) { B.tint(STONE); L.box('stein', x, 0.05, 0.9, 0.5, 1.15, pz[1] - pz[0] - 0.95 - 1.8); L.block(x, 0.9, 0.5, pz[1] - pz[0] - 0.95 - 1.8, { low: 1.2 }); }
  B.tint(CORAL);
  for (const [a, b] of [[px[0], px[1]], [px[1], px[2]]] as const) L.box('koralle', (a + b) / 2, 1.2, pz[1], b - a - 0.9, 0.1, 0.62);
  // Dach: offener Dachstuhl mit Ziegeln, Fachwerk-Giebel
  gableRoof(L, -hw, hw, -hd, hd, yE, 2.6, 0.85, true, TILE, 'holz', 'putz', [0.8, 0.74, 0.6]);
  B.tint(WOOD_D);
  for (const s of [-1, 1]) {
    const gx = s * (hw - 0.02);
    L.box('holz', gx, yE, 0, 0.16, 2.5, 0.2);
    L.box('holz', gx, yE + 1.1, 0, 0.16, 0.18, 2 * hd * 0.52);
    for (const t of [-1, 1]) L.box('holz', gx, yE, t * hd * 0.5, 0.16, 1.25, 0.18);
  }
  L.sink.ceilings.push({ poly: L.rect(-hw - 0.8, -hd - 0.8, hw + 0.8, hd + 0.8), y0: L.y + yE - 0.1, y1: L.y + yE + 3.4 });
  // Esse mit Werkbank an der Rückwand, gemauerter Schlot dahinter, Amboss davor
  const ex = 3.0, ez = hd - 1.75;
  L.prop(out.props, 'esse', ex, 0.05, ez, Math.PI, 1.08);
  L.block(ex, ez, 3.0, 1.5, { camTop: 2.8 });
  B.tint(STONE);
  L.box('stein', ex + 0.2, 0.05, hd - 0.6, 1.5, yE + 3.6, 1.1);
  B.tint(CORAL);
  L.box('koralle', ex + 0.2, yE + 3.65, hd - 0.6, 1.7, 0.2, 1.3);
  L.smoke(ex + 0.2, yE + 4.1, hd - 0.6);
  L.glow('fire', ex, 1.12, ez - 0.25, 0.5, 0.05, 3.6);
  G.B.tint([1.5, 0.55, 0.14]);
  G.box('licht', ex, 1.0, ez - 0.2, 0.7, 0.06, 0.42);
  B.tint(WOOD_D);
  L.box('holz', 1.1, 0.05, 0.9, 0.62, 0.5, 0.62, 0.4);
  L.prop(out.props, 'amboss', 1.1, 0.55, 0.9, 0.4, 1);
  L.round(1.1, 0.9, 0.55, 1.0);
  // Abschreck-Fass, Kisten, Werkzeug-Bord
  for (const [bx, bz, s] of [[-0.6, 3.3, 1.05], [-5.0, 3.5, 1.0], [-4.1, 3.7, 0.9]] as const) { L.prop(out.props, 'fass', bx, 0.05, bz, bx, s); L.round(bx, bz, 0.42 * s, 1.0); }
  for (const [bx, bz, s, a] of [[-5.1, 2.3, 1.0, 0.2], [-5.0, 1.2, 0.85, 0.9], [5.3, -0.4, 0.9, 0.5]] as const) { L.prop(out.props, 'kiste', bx, 0.05, bz, a, s); L.block(bx, bz, 0.9 * s, 0.9 * s, { low: 0.9, lyaw: a }); }
  // Werkbank (Modell 40) an der Rückwand unter dem Werkzeug-Bord, zwei Waffenständer (41) an den Seitenmauern, Abschreck-Wanne,
  // Kohlehaufen neben der Esse, Zangen; der Weg Amboss → Esse bleibt frei
  const [bw, bd, bh] = HARBOR_DIMS.werkbank;
  L.prop(out.props, 'werkbank', -2.6, 0.05, pz[1] - 0.25 - bd / 2, Math.PI, 1);
  L.block(-2.6, pz[1] - 0.25 - bd / 2, bw * 0.95, bd * 0.8, { low: 1.0 });
  B.tint(WOOD);
  L.box('holz', -2.6, bh + 0.45, pz[1] - 0.3, 3.2, 0.08, 0.34);
  L.box('holz', -2.6, bh + 1.05, pz[1] - 0.3, 3.2, 0.08, 0.34);
  B.tint([0.2, 0.2, 0.22]);
  for (let k = 0; k < 5; k++) L.box('steinI', -3.9 + k * 0.62, bh + 0.53, pz[1] - 0.3, 0.1, 0.5, 0.06, 0.2 * k);
  const [ww, wd] = HARBOR_DIMS.waffenstaender;
  L.prop(out.props, 'waffenstaender', px[0] + 0.3 + wd / 2, 0.05, -1.3, Math.PI / 2, 1);
  L.block(px[0] + 0.3 + wd / 2, -1.3, wd, ww * 0.95, { low: 1.4 });
  L.prop(out.props, 'waffenstaender', px[2] - 0.3 - wd / 2, 0.05, 1.35, -Math.PI / 2, 1);
  L.block(px[2] - 0.3 - wd / 2, 1.35, wd, ww * 0.95, { low: 1.4 });
  // Abschreck-Wanne: Bohlenkasten, dunkles Wasser 6 cm unter der Kante
  B.tint(WOOD_D);
  L.box('holz', -1.05, 0.05, 0.35, 1.5, 0.66, 0.72, 0.25);
  B.tint([0.05, 0.07, 0.08]);
  L.box('steinI', -1.05, 0.62, 0.35, 1.36, 0.02, 0.58, 0.25);
  L.block(-1.05, 0.35, 1.5, 0.72, { low: 0.7, lyaw: 0.25 });
  B.tint([0.24, 0.24, 0.26]);
  for (const [dx, dz, a] of [[0.55, -0.42, 0.3], [0.7, -0.4, -0.2]] as const) L.box('steinI', -1.05 + dx, 0.05, 0.35 + dz, 0.04, 0.95, 0.04, a, 0, 0.32);
  // Kohlehaufen: gestufte, unregelmäßige Brocken
  B.tint([0.09, 0.085, 0.08]);
  for (let k = 0; k < 9; k++) { const a = k * 2.4, r = 0.15 + (k % 3) * 0.17; L.box('steinI', 1.0 + Math.cos(a) * r, 0.05, 3.75 + Math.sin(a) * r * 0.7, 0.34 - (k % 3) * 0.06, 0.3 - (k % 3) * 0.07, 0.3, a); }
  L.round(1.0, 3.75, 0.55, 0.4);
  lantern(L, G, -3.2, yE - 0.3, -0.6, 0.9);
  lantern(L, G, 0, yE - 0.3, -hd + 0.55, 0.6);
}

function cathTower(L: Loc, G: Loc, tx: number, tz: number, w: number, h: number): void {
  const B = L.B;
  B.tint(CORAL);
  L.box('koralle', tx, -2.5, tz, w, h + 2.5, w, 0, 1 | 2);
  B.tint(CORAL, 1.12);
  for (const y of [7.2, 13.4, h - 5.2, h]) L.box('koralle', tx, y, tz, w + 0.4, 0.3, w + 0.4);
  // Glockenstube: dunkle Schallöffnungen mit Rundbogen auf allen vier Seiten
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), ox = tx + s * (w / 2 + 0.02), oz = tz + c * (w / 2 + 0.02);
    B.tint([0.05, 0.05, 0.06]);
    const q = (u: number, v: number): V3 => [ox + c * u, v, oz - s * u];
    L.quad('glas', q(-0.8, h - 4.6), q(0.8, h - 4.6), q(0.8, h - 1.9), q(-0.8, h - 1.9), [s, 0, c]);
    for (let i = 0; i < 6; i++) { const t0 = Math.PI * (1 - i / 6), t1 = Math.PI * (1 - (i + 1) / 6); L.tri('glas', q(0, h - 1.9), q(0.8 * Math.cos(t0), h - 1.9 + 0.8 * Math.sin(t0)), q(0.8 * Math.cos(t1), h - 1.9 + 0.8 * Math.sin(t1)), [s, 0, c]); }
    B.tint(CORAL, 1.1);
    L.box('koralle', ox + s * 0.05, h - 4.75, oz + c * 0.05, k % 2 ? 0.2 : 2.0, 0.16, k % 2 ? 2.0 : 0.2);
    // schmales Fenster im Schaft
    B.tint([0.06, 0.06, 0.07]);
    L.quad('glas', q(-0.3, 9.2), q(0.3, 9.2), q(0.3, 11.2), q(-0.3, 11.2), [s, 0, c]);
  }
  // achteckige Laterne und Ziegelhaube mit Kreuz
  B.tint(CORAL);
  L.col('koralle', tx, h + 0.3, tz, w * 0.36, w * 0.34, 2.2, 8);
  B.tint(TILE);
  L.col('ziegel', tx, h + 2.5, tz, w * 0.44, 0.08, 3.4, 8);
  B.tint([0.75, 0.6, 0.25]);
  L.box('holz', tx, h + 5.9, tz, 0.1, 1.3, 0.1);
  L.box('holz', tx, h + 6.7, tz, 0.7, 0.1, 0.1);
  L.block(tx, tz, w, w, { camTop: h + 4 });
  void G;
}

function cathedral(L: Loc, G: Loc, Hh: H, out: HeroOut): void {
  const B = L.B, hw = 9, hd = 17, th = 0.8, Hn = 13.2, tw = 5.6, zT = -hd + tw, tx = hw - tw / 2;
  // 4.9.6e-1c: tiefere Edelstein-Töne (Rubin, Saphir, Bernstein, Smaragd, Amethyst, Altgold)
  const PANES: RGB[] = [[0.56, 0.025, 0.035], [0.025, 0.09, 0.52], [0.68, 0.34, 0.02], [0.02, 0.33, 0.11], [0.3, 0.03, 0.42], [0.68, 0.5, 0.2]];
  // 4.9.6e-1b: hell-weißer Innenraum (Putz, Boden heller), roter Läufer statt Terrakotta-Gang
  const inn: RGB = [0.97, 0.95, 0.9];
  // Sockel, Boden (Steinplatten, Mittelgang mit rotem Läufer)
  B.tint(STONE);
  L.box('stein', 0, -2.6, 0, 2 * hw + 0.6, 2.6, 2 * hd + 0.6, 0, 1 | 2);
  L.floor(-hw, -hd, hw, hd, 0.06);
  B.tint([0.78, 0.76, 0.71]);
  L.quad('koralleI', [-hw, 0.06, -hd], [hw, 0.06, -hd], [hw, 0.06, hd], [-hw, 0.06, hd], [0, 1, 0]);
  B.tint(RUNNER);
  L.box('putzI', 0, 0.06, (-hd + 0.4 + 11.6) / 2, 1.5, 0.025, 11.6 + hd - 0.4, 0, 2);
  B.tint(RUNNER_D);
  for (const sx of [-1, 1]) L.box('putzI', sx * 0.7, 0.06, (-hd + 0.4 + 11.6) / 2, 0.08, 0.03, 11.6 + hd - 0.4, 0, 2);
  frontSteps(L, Hh, 0, -hd - 0.2, 8.4, 0.06);
  // Zwillingstürme
  for (const s of [-1, 1]) cathTower(L, G, s * tx, -hd + tw / 2, tw, 22);
  // Mittelfassade: Rundbogenportal (3,4 × 5,0 m), Rosette, geschweifter Giebel
  const W: WallOpts = { th, out: 'koralle', tOut: CORAL, inn: 'putzI', tInn: inn, rx: 0, rz: 0, glass: G, foot: 2.6 };
  const fx0 = -hw + tw - 0.1, fx1 = hw - tw + 0.1, fl = fx1 - fx0, zF = -hd + 0.9, Hf = 16.4;
  thickWall(L, fx0, zF, fx1, zF, 0.06, Hf, [{ u0: fl / 2 - 1.7, u1: fl / 2 + 1.7, v0: 0.06, v1: 5.06, arch: true }], W);
  B.tint(CORAL, 1.12);
  L.box('koralle', 0, Hf, zF + th / 2, fl + 0.3, 0.3, th + 0.3);
  L.tri('koralle', [fx0, Hf + 0.3, zF], [fx1, Hf + 0.3, zF], [0, Hf + 2.9, zF], [0, 0, -1]);
  L.tri('koralle', [fx0, Hf + 0.3, zF + th], [fx1, Hf + 0.3, zF + th], [0, Hf + 2.9, zF + th], [0, 0, 1]);
  B.tint([0.75, 0.6, 0.25]);
  L.box('holz', 0, Hf + 2.9, zF + th / 2, 0.12, 1.5, 0.12);
  L.box('holz', 0, Hf + 3.8, zF + th / 2, 0.8, 0.12, 0.12);
  // Portal-Gewände und Bogenwulst
  B.tint(CORAL, 1.14);
  for (const s of [-1, 1]) L.box('koralle', s * 2.0, 0.06, zF - 0.14, 0.5, 3.4, 0.3);
  for (let i = 0; i < 10; i++) {
    const t0 = Math.PI * (1 - i / 10), t1 = Math.PI * (1 - (i + 1) / 10), r0 = 1.75, r1 = 2.25, z = zF - 0.12, ys = 3.36;
    L.quad('koralle', [r0 * Math.cos(t0), ys + r0 * Math.sin(t0), z], [r0 * Math.cos(t1), ys + r0 * Math.sin(t1), z], [r1 * Math.cos(t1), ys + r1 * Math.sin(t1), z], [r1 * Math.cos(t0), ys + r1 * Math.sin(t0), z], [0, 0, -1]);
  }
  // Rosette: Steinkranz, Speichen, buntes Glas (außen und innen)
  const ry = 10.6, rR = 2.0;
  for (const [z, nz] of [[zF - 0.05, -1], [zF + th + 0.05, 1]] as const) {
    for (let i = 0; i < 16; i++) {
      const t0 = (i / 16) * Math.PI * 2, t1 = ((i + 1) / 16) * Math.PI * 2;
      G.B.tint(PANES[(i * 2 + (i % 3)) % PANES.length], nz < 0 ? 0.7 : 1.35);
      G.tri('licht', [0, ry, z], [rR * Math.cos(t0), ry + rR * Math.sin(t0), z], [rR * Math.cos(t1), ry + rR * Math.sin(t1), z], [0, 0, nz]);
      B.tint(CORAL, 1.15);
      L.quad('koralle', [rR * Math.cos(t0), ry + rR * Math.sin(t0), z + nz * 0.04], [rR * Math.cos(t1), ry + rR * Math.sin(t1), z + nz * 0.04], [(rR + 0.34) * Math.cos(t1), ry + (rR + 0.34) * Math.sin(t1), z + nz * 0.04], [(rR + 0.34) * Math.cos(t0), ry + (rR + 0.34) * Math.sin(t0), z + nz * 0.04], [0, 0, nz]);
    }
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), w = 0.06;
      L.quad('koralle', [0.3 * c - s * w, ry + 0.3 * s + c * w, z + nz * 0.03], [rR * c - s * w, ry + rR * s + c * w, z + nz * 0.03], [rR * c + s * w, ry + rR * s - c * w, z + nz * 0.03], [0.3 * c + s * w, ry + 0.3 * s - c * w, z + nz * 0.03], [0, 0, nz]);
    }
  }
  // Langhaus: Seitenwände mit Rundbogenfenstern (Buntglas), Chorwand mit großem Fenster
  const zl = hd - zT, nwin = 5;
  const sideOpens = (flip: boolean): Open[] => Array.from({ length: nwin }, (_, k) => { const u = ((k + 0.5) * zl) / nwin, uu = flip ? zl - u : u; return { u0: uu - 0.8, u1: uu + 0.8, v0: 4.2, v1: 10.2, arch: true, pane: PANES.slice(k % 3, (k % 3) + 3) }; });
  thickWall(L, -hw, zT, -hw, hd, 0.06, Hn, sideOpens(false), W);
  thickWall(L, hw, zT, hw, hd, 0.06, Hn, sideOpens(false), W);
  thickWall(L, -hw, hd, hw, hd, 0.06, Hn, [{ u0: hw - 1.3, u1: hw + 1.3, v0: 5.2, v1: 11.6, arch: true, pane: [PANES[2], PANES[0], PANES[1]] }], W);
  B.tint(CORAL, 1.12);
  for (const s of [-1, 1]) L.box('koralle', s * (hw + 0.02), Hn - 0.3, (zT + hd) / 2, 0.3, 0.3, zl);
  // Strebepfeiler außen zwischen den Fenstern
  B.tint(CORAL, 0.96);
  for (const s of [-1, 1]) for (let k = 0; k <= nwin; k++) { const z = zT + (k * zl) / nwin; if (k === 0) continue; L.box('koralle', s * (hw + 0.45), -2.5, z - (k === nwin ? 0.4 : 0), 0.9, 2.5 + 9.5, 0.9, 0, 1); }
  // offener Dachstuhl (First 17,6 m), Zugbalken
  gableRoof(L, -hw, hw, zT - 0.2, hd, Hn, 4.4, 0.5, false, TILE, 'holzI', 'koralle', CORAL);
  B.tint(WOOD_D, 1.2);
  for (let k = 0; k < 6; k++) L.box('holzI', 0, Hn - 0.5, zT + 1.6 + k * 4.9, 2 * hw - 2 * th, 0.42, 0.34);
  // Vorhalle zwischen den Türmen: Decke unter der Orgelempore
  B.tint(WOOD);
  L.quad('holzI', [fx0, 7.4, zF + th], [fx1, 7.4, zF + th], [fx1, 7.4, zT], [fx0, 7.4, zT], [0, -1, 0]);
  L.quad('holzI', [fx0, 7.7, zF + th], [fx1, 7.7, zF + th], [fx1, 7.7, zT], [fx0, 7.7, zT], [0, 1, 0]);
  B.tint(WOOD_D);
  L.box('holzI', 0, 7.7, zT - 0.1, fl, 1.0, 0.14);
  // Dach über der Vorhalle (zwischen den Türmen)
  B.tint(TILE);
  L.quad('ziegel', [fx0, Hf - 0.4, zF], [fx1, Hf - 0.4, zF], [fx1, Hn + 4.4, zT + 0.4], [fx0, Hn + 4.4, zT + 0.4], [0, 1, 0]);
  B.tint(inn, 0.9);
  L.quad('putzI', [fx0, Hf - 0.6, zF + th], [fx1, Hf - 0.6, zF + th], [fx1, Hf - 0.6, zT], [fx0, Hf - 0.6, zT], [0, -1, 0]);
  L.sink.ceilings.push({ poly: L.rect(-hw - 0.6, -hd - 0.3, hw + 0.6, hd + 0.6), y0: L.y + Hn - 0.1, y1: L.y + 26 });
  L.sink.ceilings.push({ poly: L.rect(fx0, zF, fx1, zT), y0: L.y + 7.3, y1: L.y + 8.0 });
  // Säulenreihen mit Gebälk
  const cx = 4.7, cz = [-7.6, -3.0, 1.6, 6.2, 10.6];
  for (const s of [-1, 1]) {
    for (const z of cz) {
      B.tint(CORAL, 1.05);
      L.box('koralle', s * cx, 0.06, z, 1.3, 0.4, 1.3);
      L.col('koralle', s * cx, 0.46, z, 0.52, 0.46, 9.0, 12);
      L.box('koralle', s * cx, 9.46, z, 1.4, 0.5, 1.4);
      L.round(s * cx, z, 0.68);
    }
    B.tint(inn);
    L.box('putzI', s * cx, 9.96, (cz[0] + cz[4]) / 2, 0.9, 1.3, cz[4] - cz[0] + 1.4);
  }
  // Altarraum: zwei Stufen, Altar mit Tuch, Kreuz, Leuchter
  const za = 11.6;
  B.tint(CORAL, 1.08);
  L.box('koralle', 0, 0.06, (za + hd - th) / 2, 11.0, 0.18, hd - th - za);
  L.box('koralle', 0, 0.24, (za + 0.5 + hd - th) / 2, 10.0, 0.18, hd - th - za - 0.5);
  L.floor(-5.5, za, 5.5, hd - th, 0.24);
  L.floor(-5.0, za + 0.5, 5.0, hd - th, 0.42);
  // Läufer über die Stufen bis vor den Altar
  B.tint(RUNNER);
  L.box('putzI', 0, 0.24, za + 0.25, 1.5, 0.025, 0.5, 0, 2);
  L.box('putzI', 0, 0.42, (za + 0.5 + 13.5) / 2, 1.5, 0.025, 13.5 - za - 0.5, 0, 2);
  // Engelsstatuen (47) zu beiden Seiten des Altars, Stein-Lesepult (48), Gold-Kelch (45) und Kerzen-Gruppe (44), rote Banner (35)
  for (const s of [-1, 1]) {
    const [ew, ed] = HARBOR_DIMS.engel;
    L.prop(out.props, 'engel', s * 3.5, 0.42, hd - th - 0.12 - ed / 2, Math.PI - s * 0.25, 1);
    L.block(s * 3.5, hd - th - 0.12 - ed / 2, ew * 0.7, ed * 0.8, { camTop: 2.9, lyaw: -s * 0.25 });
    L.prop(out.props, 'banner', s * 2.6, 4.7, hd - th - 0.11, Math.PI, 1.15);
  }
  L.prop(out.props, 'lesepult', -2.4, 0.42, 12.85, Math.PI + 0.35, 1);
  L.round(-2.4, 12.85, 0.5, 1.4);
  L.prop(out.props, 'kelch', 0.55, 1.495, 14.05, 0, 1);
  L.prop(out.props, 'kerzen', 4.3, 0.42, 12.85, 0.4, 0.9);
  L.glow('lamp', 4.3, 0.42 + 0.5, 12.85, 0.2, 0.42, 1.8);
  B.tint(CORAL, 1.15);
  L.box('koralle', 0, 0.42, 14.2, 2.8, 1.05, 1.1);
  B.tint([0.95, 0.93, 0.88]);
  L.box('putzI', 0, 1.47, 14.2, 3.0, 0.05, 1.2);
  B.tint([0.5, 0.1, 0.1]);
  L.box('putzI', 0, 0.9, 13.63, 1.0, 0.6, 0.03);
  L.block(0, 14.2, 2.8, 1.1, { low: 1.5 });
  B.tint(WOOD_D);
  L.box('holzI', 0, 2.0, hd - th - 0.12, 0.22, 2.9, 0.14);
  L.box('holzI', 0, 3.9, hd - th - 0.12, 1.5, 0.22, 0.14);
  const candle = (x: number, yb: number, z: number, h: number) => {
    B.tint([0.7, 0.56, 0.22]);
    L.box('holzI', x, yb, z, 0.16, 0.05, 0.16);
    L.box('holzI', x, yb + 0.05, z, 0.05, h, 0.05);
    B.tint([0.95, 0.92, 0.82]);
    L.box('putzI', x, yb + 0.05 + h, z, 0.06, 0.2, 0.06);
    G.B.tint([1.6, 1.15, 0.5]);
    G.box('licht', x, yb + 0.27 + h, z, 0.035, 0.07, 0.035);
  };
  for (const s of [-1, 1]) { candle(s * 1.1, 1.52, 14.2, 0.25); L.glow('lamp', s * 1.1, 1.52 + 0.6, 14.2, 0.2, 0.42); }
  for (const s of [-1, 1]) { candle(s * 3.6, 0.42, 12.4, 1.5); L.glow('lamp', s * 3.6, 0.42 + 1.85, 12.4, 0.24, 0.42); }
  for (const s of [-1, 1]) for (const z of [cz[0], cz[2]]) { candle(s * (cx - 0.95), 0.06, z, 1.5); L.glow('lamp', s * (cx - 0.95), 1.9, z, 0.22, 0.06); }
  // Bankreihen: Kirchenbänke (Modell 49), Sitz zum Altar, je Reihe minimal versetzt
  const bs = 0.8, [kbw, kbd] = HARBOR_DIMS.kirchenbank;
  for (const s of [-1, 1]) for (let k = 0; k < 8; k++) {
    const z = -8.2 + k * 2.3, x = s * 2.75 + (((k * 5 + (s > 0 ? 2 : 0)) % 3) - 1) * 0.03;
    L.prop(out.props, 'kirchenbank', x, 0.06, z, ((k * 7) % 3 - 1) * 0.008, bs);
    L.block(x, z, kbw * bs, kbd * bs, { low: 1.05 });
  }
  // dezente Lichtstrahlen durch die Fenster der rechten Seite (additiv, zum Boden hin auslaufend)
  for (let k = 0; k < nwin; k++) {
    const z = zT + ((k + 0.5) * zl) / nwin, xw = hw - th, k0 = 0.12;
    const c = PANES[(k + 1) % PANES.length], col: RGB = [0.75 + c[0] * 0.5, 0.68 + c[1] * 0.5, 0.5 + c[2] * 0.5];
    // parallele Strahlen: Oberkante und Unterkante des Fensters laufen im selben Winkel zum Boden; zum Boden hin blasser (sechs Streifen)
    for (const dz of [-0.55, 0, 0.55]) {
      const top = (t: number): V3 => [xw - 9.6 * t, 10.0 - 9.9 * t, z + dz + 1.8 * t], bot = (t: number): V3 => [xw - 4.2 * t, 4.4 - 4.3 * t, z + dz + 0.8 * t];
      for (let q = 0; q < 6; q++) {
        const t0 = q / 6, t1 = (q + 1) / 6;
        G.B.tint(col, k0 * (1 - (t0 + t1) / 2) ** 1.1);
        for (const n of [1, -1]) G.quad('strahl', top(t0), bot(t0), bot(t1), top(t1), [0, 0, n]);
      }
    }
  }
  // Laternen am Portal
  for (const s of [-1, 1]) { lantern(L, G, s * 2.9, 4.6, zF - 0.55, 0.3); B.tint(WOOD_D, 0.6); L.box('holz', s * 2.9, 4.56, zF - 0.3, 0.05, 0.05, 0.6); }
}

/** Die drei Bauten setzen; `G` sammelt Leuchtflächen und Lichtstrahlen (eigene Netze, werfen keinen Schatten) */
export function* heroSteps(B: Batch, glass: Batch, sink: AnkerSink, Hh: H, layout: AnkerLayout): Generator<void, HeroOut> {
  const out: HeroOut = { props: [] };
  for (const l of layout.lots) {
    if (l.kind !== 'taverne' && l.kind !== 'schmiede' && l.kind !== 'kathedrale') continue;
    const L = new Loc(B, sink, l.x, layout.floors[l.kind], l.z, (l.yaw * Math.PI) / 180), G = L.on(glass);
    if (l.kind === 'taverne') tavern(L, G, Hh, out, [0.78, 0.62, 0.36]);
    else if (l.kind === 'schmiede') smithy(L, G, Hh, out);
    else cathedral(L, G, Hh, out);
    yield;
  }
  return out;
}
