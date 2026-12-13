// Ankerglück 4.9.6e: die drei begehbaren Bauten – Taverne „Zum Schwarzen Anker“, die offene Meister-Schmiede und die Karibik-Kathedrale.
// Alles in Lot-Koordinaten (vorn = lokal −z), Wände mit echter Dicke (außen/innen getrennt), Öffnungen ≥ 2,8 × 3,2 m, Räume ≥ 4,5 m (Kathedrale ≥ 12 m):
// die 3rd-Person-Kamera hat überall Platz. Einrichtung als Instanz-Orte (`PropPlace`), Licht über den Lichthof-Dienst (`GlowPlaced`).
import { Vector3 } from 'three';
import type { GlowKind, GlowPlaced } from '../../render/glow';
import { HARBOR_DIMS, type HarborAsset } from '../harbor496d';
import type { Blocker } from '../islandGround';
import { SMITHY_ANVIL } from '../../data/ankerIsland';
import { addAnkerFloor } from './ankerField';
import type { Batch, RGB, V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink } from './ankerTown';
import { cathedral } from './ankerCathedral';

export interface PropPlace { kind: HarborAsset; x: number; y: number; z: number; yaw: number; s: number; sy?: number; pitch?: number; roll?: number }
/** Ausstattung der Bauten; `dust` = Goldstaub-Punkte in den Lichtstrahlen der Kathedrale (Inselkoordinaten) */
export interface HeroOut { props: PropPlace[]; dust?: V3[] }

export type H = (x: number, z: number) => number;
type P2 = [number, number];

export const STONE: RGB = [0.56, 0.52, 0.45], STONE_I: RGB = [0.6, 0.55, 0.47], CORAL: RGB = [0.62, 0.58, 0.5];
export const WOOD: RGB = [0.5, 0.36, 0.24], WOOD_D: RGB = [0.3, 0.21, 0.14], WOOD_L: RGB = [0.66, 0.52, 0.36];
export const TILE: RGB = [0.46, 0.31, 0.25];
export const WARM: RGB = [1.25, 0.95, 0.55];
export const TAV_FLOOR: RGB = [0.3, 0.21, 0.15], RUNNER: RGB = [0.5, 0.07, 0.07], RUNNER_D: RGB = [0.62, 0.48, 0.16];

/** Bau-Rahmen eines Lots: lokale Koordinaten → Insel, Hindernisse, Böden, Lichter */
export class Loc {
  readonly c: number; readonly s: number;
  constructor(readonly B: Batch, readonly sink: AnkerSink, readonly x: number, readonly y: number, readonly z: number, readonly yaw: number) { this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  P(lx: number, ly: number, lz: number): V3 { return [this.x + lx * this.c + lz * this.s, this.y + ly, this.z - lx * this.s + lz * this.c]; }
  N(lx: number, ly: number, lz: number): V3 { return [lx * this.c + lz * this.s, ly, -lx * this.s + lz * this.c]; }
  W(lx: number, lz: number): P2 { return [this.x + lx * this.c + lz * this.s, this.z - lx * this.s + lz * this.c]; }
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, n: V3, uv?: readonly number[]): void {
    const q = this.N(n[0], n[1], n[2]);
    this.B.quad(mat, this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), this.P(c[0], c[1], c[2]), this.P(d[0], d[1], d[2]), q[0], q[1], q[2], uv);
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
  floor(x0: number, z0: number, x1: number, z1: number, ly: number, reach?: number): void {
    addAnkerFloor([this.W(x0, z0), this.W(x1, z0), this.W(x1, z1), this.W(x0, z1)], this.y + ly, reach === undefined ? undefined : { reach });
  }
  /** Raum (lokal x0 … x1, z0 … z1) für Innenraum-Lampen am Tag: Mitte, Drehung, halbe Maße */
  room(x0: number, z0: number, x1: number, z1: number): NonNullable<GlowPlaced['room']> { const p = this.P((x0 + x1) / 2, 0, (z0 + z1) / 2); return [p[0], p[2], this.yaw, (x1 - x0) / 2, (z1 - z0) / 2]; }
  rect(x0: number, z0: number, x1: number, z1: number): P2[] { return [this.W(x0, z0), this.W(x1, z0), this.W(x1, z1), this.W(x0, z1)]; }
  /**
   * `day` (4.9.6e-1d): Innenraum-Lampe, die auch am Tag mit diesem Anteil ihrer Nachtstärke brennt (echtes Licht aus dem LampPool), solange
   * der Blickpunkt im Raum `room` steht (`Loc.room`)
   */
  glow(kind: GlowKind, lx: number, ly: number, lz: number, size?: number, ground: number | null = 0.05, pool?: number, day?: number, room?: GlowPlaced['room']): void {
    const p = this.P(lx, ly, lz);
    const g: GlowPlaced = { kind, x: p[0], y: p[1], z: p[2], ground: ground === null ? null : this.y + ground, size, pool };
    if (day && room) { g.day = day; g.room = room; }
    this.sink.glows.push(g);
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
export function wallFace(L: Loc, mat: string, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, nx: number, nz: number, opens: readonly Open[]): void {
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

export interface WallOpts {
  th: number; out: string; tOut: RGB; inn: string; tInn: RGB; /** Bezugspunkt innen (lokal) */ rx?: number; rz?: number; block?: boolean; glass?: Loc; foot?: number; /** 4.9.6e-1d: Buntglas ohne Steinpfosten und Bleiruten (das Fenster-Modell davor trägt das Maßwerk) */ bare?: boolean;
  /** 4.9.8a-Polish: Material und Ton der Stirnflächen an den Wandenden (Standard: Außenmaterial wie die Laibungen) */
  cap?: string; tCap?: RGB;
}

/** Wand mit Dicke: Außen- und Innenfläche, Laibungen, Scheiben (Buntglas) und Hindernisse zwischen den Türen */
export function thickWall(L: Loc, ax: number, az: number, bx: number, bz: number, y0: number, y1: number, opens: readonly Open[], o: WallOpts): void {
  const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  let nx = uz, nz = -ux;
  if (nx * ((ax + bx) / 2 - (o.rx ?? 0)) + nz * ((az + bz) / 2 - (o.rz ?? 0)) < 0) { nx = -nx; nz = -nz; }
  const B = L.B, th = o.th, ix = -nx * th, iz = -nz * th;
  B.tint(o.tOut);
  wallFace(L, o.out, ax, az, bx, bz, y0 - (o.foot ?? 0), y1, nx, nz, opens);
  B.tint(o.tInn);
  wallFace(L, o.inn, ax + ix, az + iz, bx + ix, bz + iz, y0, y1, -nx, -nz, opens);
  const pt = (u: number, v: number, k: number): V3 => [ax + ux * u + ix * k, v, az + uz * u + iz * k];
  // 4.9.8a-Polish: Stirnflächen an beiden Enden. Ohne sie ist die Wand ein offener Hohlkörper: an T-Stößen (Arkade an Querwand)
  // und offenen Enden blickte man in den Wandkörper und durch die einseitigen Flächen hindurch auf die Straße.
  B.tint(o.tCap ?? o.tOut, o.tCap ? 1 : 0.86);
  const capMat = o.cap ?? o.out, yc0 = y0 - (o.foot ?? 0);
  L.quad(capMat, pt(0, yc0, 0), pt(0, yc0, 1), pt(0, y1, 1), pt(0, y1, 0), [-ux, 0, -uz]);
  L.quad(capMat, pt(len, yc0, 1), pt(len, yc0, 0), pt(len, y1, 0), pt(len, y1, 1), [ux, 0, uz]);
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
      if (o.bare) continue;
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
export function gableRoof(L: Loc, x0: number, x1: number, z0: number, z1: number, yE: number, rise: number, over: number, alongX: boolean, tile: RGB, inner: string | null, gable: string | null, tGable: RGB): void {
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
/** `pool` (4.9.6e-1e): Radius des Bodenlichts (Innenräume klein, sonst stapeln sich die Lichtflecken nachts zu einer hellen Fläche) */
export function lantern(L: Loc, G: Loc, lx: number, yTop: number, lz: number, drop: number, pool?: number, day?: number, room?: GlowPlaced['room']): void {
  L.B.tint(WOOD_D, 0.6);
  L.box('holz', lx, yTop - drop, lz, 0.03, drop, 0.03);
  L.box('holz', lx, yTop - drop - 0.34, lz, 0.24, 0.04, 0.24);
  L.box('holz', lx, yTop - drop - 0.04, lz, 0.26, 0.05, 0.26);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) L.box('holz', lx + dx * 0.1, yTop - drop - 0.32, lz + dz * 0.1, 0.025, 0.3, 0.025);
  G.B.tint(WARM);
  G.box('licht', lx, yTop - drop - 0.29, lz, 0.13, 0.22, 0.13);
  L.glow('lamp', lx, yTop - drop - 0.18, lz, 0.32, 0.05, pool, day, room);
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
  // 4.9.6e-1d (Tavernen-Fix): dunkle, geölte Dielen aus der echten Bohlen-Oberfläche der Stege (Fugen, Maserung, Normalen; eigene dunkle
  // Kopie `tavDieleI`), Bohlen quer zum Raum – UV in Metern wie am Steg (4 m × 2,56 m je Kachel)
  for (let k = 0; k < 6; k++) {
    const xa = -hw + (k * 2 * hw) / 6, xb = xa + (2 * hw) / 6;
    L.quad('tavDieleI', [xa, 0.05, zV], [xb, 0.05, zV], [xb, 0.05, hd], [xa, 0.05, hd], [0, 1, 0], [xa / 4, zV / 2.56, xb / 4, zV / 2.56, xb / 4, hd / 2.56, xa / 4, hd / 2.56]);
  }
  frontSteps(L, Hh, 0, -hd, 5.2);
  // Wände der Schankstube
  const W: WallOpts = { th, out: 'putz', tOut: wallTint, inn: 'tavPutzI', tInn: inn, rx: 0, rz: 1.2, glass: G };
  const win = (u: number, w = 1.5, v0 = 1.1, v1 = 3.1): Open => ({ u0: u - w / 2, u1: u + w / 2, v0, v1 });
  const door: Open = { u0: len / 2 - 1.6, u1: len / 2 + 1.6, v0: 0.05, v1: 3.55 };
  thickWall(L, x0, zV, x1, zV, 0.05, Hw, [door, win(2.7), win(len - 2.7)], W);
  // 4.9.6e-1e: zwei große Karibik-Fenster in der freien linken Außenwand (draußen 12 m weit kein Nachbarbau, ebener Vorplatz, dann die
  // tiefere Gasse): 1,9 × 2,32 m, Brüstung = Oberkante der Täfelung
  const SW = [2.4, 6.25] as const, swW = 1.9, swV0 = 1.18, swV1 = 3.5;
  thickWall(L, x0, zV, x0, z1, 0.05, Hw, SW.map((u) => win(u, swW, swV0, swV1)), W);
  for (const u of SW) sideWindow(L, G, x0, zV + u, swW, swV0, swV1, th);
  thickWall(L, x1, zV, x1, z1, 0.05, Hw, [win(1.7)], W);
  thickWall(L, x0, z1, x1, z1, 0.05, Hw, [win(3.2, 1.3, 3.0, 4.1), win(len - 3.2, 1.3, 3.0, 4.1)], W);
  // 4.9.6e-1b: dunkle Holzvertäfelung bis unter die Fenster (Rück- und Seitenwände, Front innen), Abschlussleiste
  // 4.9.6e-1c: hohe, dunkle Kassetten-Täfelung (1,05 m an den Fensterwänden, 1,65 m an der Rückwand) mit Rahmenleisten und Stielen
  const WH = 1.05, WR = 1.65;
  B.tint(WOOD_D, 0.82);
  L.box('tavHolzI', 0, 0.05, z1 - th - 0.03, len - 2 * th, WR, 0.06);
  L.box('tavHolzI', x0 + th + 0.03, 0.05, (zV + z1) / 2, 0.06, WH, z1 - zV - 2 * th);
  L.box('tavHolzI', x1 - th - 0.03, 0.05, (zV + z1) / 2 - 2.6, 0.06, WH, z1 - zV - 2 * th - 5.4);
  for (const [a, b] of [[x0 + th, -1.75], [1.75, x1 - th]] as const) L.box('tavHolzI', (a + b) / 2, 0.05, zV + th + 0.03, b - a, WH, 0.06);
  B.tint([0.17, 0.115, 0.08]);
  L.box('tavHolzI', 0, WR + 0.05, z1 - th - 0.05, len - 2 * th, 0.09, 0.12);
  L.box('tavHolzI', 0, 0.05, z1 - th - 0.05, len - 2 * th, 0.16, 0.1);
  L.box('tavHolzI', x0 + th + 0.05, WH + 0.05, (zV + z1) / 2, 0.1, 0.08, z1 - zV - 2 * th);
  L.box('tavHolzI', x1 - th - 0.05, WH + 0.05, (zV + z1) / 2 - 2.6, 0.1, 0.08, z1 - zV - 2 * th - 5.4);
  for (let x = x0 + th + 0.45; x < x1 - th - 0.3; x += 0.92) L.box('tavHolzI', x, 0.05, z1 - th - 0.07, 0.07, WR, 0.04);
  for (let z = zV + th + 0.45; z < z1 - th - 0.3; z += 0.92) L.box('tavHolzI', x0 + th + 0.07, 0.05, z, 0.04, WH, 0.07);
  // Ständerbalken vor den Wänden bis unter die Deckenbalken
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('tavHolzI', bx, 0.05, z1 - th - 0.1, 0.22, Hw - 0.05, 0.16);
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
  L.quad('tavHolzI', [x0, Hw, zV], [x1, Hw, zV], [x1, Hw, z1], [x0, Hw, z1], [0, -1, 0]);
  // 4.9.6e-1d: Schattenwerfer über der Decke – einseitige Dachflächen werfen im Schattendurchgang (Rückseiten) keinen Schatten,
  // die Mittagssonne fiel sonst durch das Dach auf Dielen und Wände; nach unten gerichtet, von außen und innen unsichtbar
  L.quad('holz', [x0, Hw + 0.04, zV], [x1, Hw + 0.04, zV], [x1, Hw + 0.04, z1], [x0, Hw + 0.04, z1], [0, -1, 0]);
  // 4.9.6e-1c: kräftige Deckenbalken (0,38 × 0,48 m), Unterzug, Querbalken dazwischen, Kopfbänder an den Ständern
  B.tint([0.17, 0.11, 0.075]);
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('tavHolzI', bx, Hw - 0.48, (zV + z1) / 2, 0.38, 0.48, z1 - zV - 2 * th);
  L.box('tavHolzI', 0, Hw - 0.78, (zV + z1) / 2, len - 2 * th, 0.3, 0.32);
  B.tint([0.2, 0.135, 0.09]);
  for (let z = zV + th + 0.6; z < z1 - th - 0.3; z += 1.15) L.box('tavHolzI', 0, Hw - 0.2, z, len - 2 * th, 0.2, 0.16);
  B.tint([0.17, 0.11, 0.075]);
  for (const bx of [-5.2, -1.75, 1.75, 5.2]) L.box('tavHolzI', bx, Hw - 1.45, z1 - th - 0.55, 0.14, 0.14, 1.0, 0, 0, 0.78);
  gableRoof(L, -hw, hw, zV - 0.2, hd, Hw + 0.12, 2.7, 0.6, true, TILE, null, 'putz', wallTint);
  L.sink.ceilings.push({ poly: L.rect(-hw, zV, hw, hd), y0: L.y + Hw - 0.08, y1: L.y + Hw + 3.6, room: true });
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
  for (const s of [-1, 1]) lantern(L, G, s * 2.5, yV, -hd + 0.62, 0.45, 1.8);
  // Kamin an der rechten Wand: Steinkamin (Modell 28, Front in den Raum), flackerndes Feuer, Schlot außen mit Rauch; darüber
  // der gemauerte Rauchfang bis zur Decke
  const fz = 2.2, fx = x1 - th, [kw, kd, kh] = HARBOR_DIMS.steinkamin;
  L.prop(out.props, 'steinkamin', fx - kd / 2 - 0.02, 0.05, fz, -Math.PI / 2, 1);
  B.tint(STONE_I, 0.8);
  L.box('tavSteinI', fx - 0.3, kh + 0.05, fz, 0.6, Hw - kh - 0.05, kw * 0.7);
  // 4.9.6e-1d: Vorrang in der Schankstube auch am Tag (Feuer brennt ohnehin)
  const stube = L.room(x0 + th, zV + th, x1 - th, z1 - th);
  L.glow('fire', fx - kd * 0.45, 0.32, fz, 0.42, 0.05, 2.6, 1, stube);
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
    // 4.9.6e-1d: die Kronleuchter brennen auch am Tag (echtes, warmes Licht über Tische, Schrank und Regal)
    L.glow('lamp', cx, y + ch * 0.45, cz, 0.36, 0.05, 1.8, 0.62, stube);
  }
  // 4.9.6e-1e (Nacht-Fix): Innen-Laternen mit kleinem Bodenlicht (11 m große Lichtflecken summierten sich nachts zu einer beigen Fläche)
  lantern(L, G, 0, Hw - 0.36, -1.7, 0.6, 1.4);
  // 4.9.6e-1e (Nacht-Fix): Fensterschein ohne Bodenlicht – der Fleck (Radius 2,8 m) reichte durch die Wand bis in die Stube
  for (const u of [2.7, len - 2.7]) L.glow('window', x0 + u, 2.0, zV - 0.3, 0.9, null);
  // Einrichtung: Tresen an der Rückwand – das Modell hat sein Regal auf lokal −z: um 180° gedreht steht es bündig an der Wand, der
  // Schanktisch zeigt in den Raum (4.9.6e-1b); warmes Tresenlicht darüber. Dazu runde Tische, Hocker, Krüge, Fässer
  const zc = z1 - th - 1.55;
  L.prop(out.props, 'tresen', -3.0, 0.05, zc, Math.PI, 1);
  L.block(-3.0, zc, 5.0, 2.9, { low: 1.3 });
  lantern(L, G, -4.3, Hw - 0.32, zc - 0.55, 1.35, 1.3);
  lantern(L, G, -1.7, Hw - 0.32, zc - 0.55, 1.35, 1.3);
  // 4.9.6e-1e: das warme Tresenlicht stand bisher HINTER der Schankfront (zc − 0,6 liegt im Tresen, Front bei zc − 1,12) und ließ die
  // Front im Schatten – jetzt hängt eine dritte Laterne 0,6 m vor der Front (Kern 2,3 m hoch, brennt auch am Tag): die Holzfront liest
  // sich, die Dielen davor bekommen einen kleinen Lichtfleck
  lantern(L, G, -3.0, Hw - 0.32, zc - 1.75, 2.2, 1.6, 0.8, stube);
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
  // 4.9.6e-1c: vorne in der Mitte – Fass-Stehtisch mit Hockern und Kerzen, Kerzen auf dem Sims; 4.9.6e-1d (Tavernen-Fix): gemusterter
  // Orientteppich zwischen Eingang und Tafel (eigenes Tuch-Material `tavTeppichI`, Muster aus Eckpunktfarben)
  rug(L, 0, -1.65, 1.25, 0.85);
  {
    const bx = -2.3, bz = -1.55;
    L.prop(out.props, 'fass', bx, 0.05, bz, 0.4, 1.05);
    B.tint(WOOD_D, 0.9);
    L.box('tavHolzI', bx, 1.02, bz, 0.95, 0.06, 0.95, 0.35);
    L.prop(out.props, 'kerzen', bx + 0.1, 1.08, bz - 0.05, 0.3, 0.55);
    L.prop(out.props, 'krug', bx - 0.25, 1.08, bz + 0.18, 1.2, 1.1);
    L.round(bx, bz, 0.55, 1.1);
    for (let k = 0; k < 2; k++) { const a = 2.4 + k * 1.9; L.prop(out.props, 'hocker', bx + Math.cos(a) * 1.0, 0.05, bz + Math.sin(a) * 1.0, a, 0.8); }
    L.glow('lamp', bx + 0.1, 1.32, bz - 0.05, 0.18, 0.05, 1.6);
  }
  L.prop(out.props, 'kerzen', 2.4, 0.05, -2.2, 1.1, 0.8);
  L.glow('lamp', 2.4, 0.4, -2.2, 0.2, 0.05, 1.6);
  // 4.9.6e-1d: Holzschrank (29) an der Rückwand, Bücherregal (38) zwischen Seitenfenster und Kamin, Kerzen (44) auch auf dem dritten Tisch,
  // Wandschmuck: zwei gerahmte Seestücke und ein Steuerruder-Anker über dem Regal
  {
    const [sw, sd] = HARBOR_DIMS.holzschrank;
    L.prop(out.props, 'holzschrank', 3.55, 0.05, z1 - th - sd / 2 - 0.03, Math.PI, 1);
    L.block(3.55, z1 - th - sd / 2 - 0.03, sw, sd, { camTop: 2.1 });
    const bs = 0.9, [bw, bd] = HARBOR_DIMS.buecherregal, bx = x1 - th - (bd * bs) / 2 - 0.03;
    L.prop(out.props, 'buecherregal', bx, 0.05, 0.47, -Math.PI / 2, bs);
    L.block(bx, 0.47, bd * bs, bw * bs, { camTop: 2.0 });
    L.prop(out.props, 'kerzen', tables[1][0] + 0.1, 0.05 + 0.76 * 0.86, tables[1][1] - 0.1, 2.2, 0.55);
    L.glow('lamp', tables[1][0] + 0.1, 0.95, tables[1][1] - 0.1, 0.16, 0.05, 1.4);
    // Seestück über dem Wandregal (links), zweites rechts an der Rückwand
    {
      const px = x0 + th + 0.04, pz = 1.4;
      B.tint([0.42, 0.3, 0.12]);
      L.box('tavHolzI', px, 2.35, pz, 0.05, 0.95, 1.25);
      B.tint([0.16, 0.11, 0.07]);
      L.quad('tavHolzI', [px + 0.03, 2.43, pz + 0.54], [px + 0.03, 2.43, pz - 0.54], [px + 0.03, 3.22, pz - 0.54], [px + 0.03, 3.22, pz + 0.54], [1, 0, 0]);
      const qx = 6.15, qz = z1 - th - 0.04;
      B.tint([0.42, 0.3, 0.12]);
      L.box('tavHolzI', qx, 2.2, qz, 1.1, 0.85, 0.05);
      B.tint([0.09, 0.13, 0.16]);
      L.quad('tavHolzI', [qx + 0.47, 2.28, qz - 0.03], [qx - 0.47, 2.28, qz - 0.03], [qx - 0.47, 2.97, qz - 0.03], [qx + 0.47, 2.97, qz - 0.03], [0, 0, -1]);
    }
    L.prop(out.props, 'anker', 3.55, 2.25, z1 - th - 0.12, Math.PI, 0.24);
  }
  for (const [bx, bz, s] of [[6.4, 4.5, 1.1], [5.5, 4.6, 1.0], [6.5, 3.6, 0.95], [-6.6, -4.2, 1.05], [6.2, -4.3, 1.0]] as const) { L.prop(out.props, 'fass', bx, 0.05, bz, bx * 3, s); L.round(bx, bz, 0.42 * s, 1.0); }
  // 4.9.6e-1d (Tavernen-Fix): warm-goldene Sonnenstreifen durch die beiden Frontfenster (flache Sonne, schräg in den Raum) – Fensterkreuz
  // als Lücke, Lichtflecken auf Dielen, Teppich und Tischplatten, dazu ein zarter Lichtschacht je Fenster (nur am Tag, wie alle Strahlen)
  const tops: SunTop[] = [
    ...tables.map(([tx, tz]): SunTop => ({ y: 0.05 + 0.76 * 0.86, hit: (x, z) => Math.hypot(x - tx, z - tz) < 0.6 })),
    { y: 1.08, hit: (x, z) => Math.hypot(x + 2.3, z + 1.55) < 0.44 },
  ];
  const room = [x0 + th + 0.04, zV + th + 0.04, x1 - th - 0.04, z1 - th - 0.04] as const;
  const SUN: V3 = [-0.35, -0.5, 0.79];
  for (const u of [2.7, len - 2.7]) sunWindow(G, x0 + u, zV + th, 1, 0, 0.75, 1.1, 3.1, 2.06, SUN, tops, room);
}

/**
 * 4.9.6e-1e: Seitenfenster in einer Wand bei lokal x = xo (außen = −x) um z = zc: tiefe Laibung (Wand + 5 cm Holzfutter = 0,45 m),
 * Fensterbank innen und außen, Sturz, zwei halb aufgeschlagene Holzlamellen-Läden (Rahmen, schräge Lamellen) im Blau-Grün der
 * Frontläden, nachts warmer Fensterschein nach außen. Nur vorhandene Holz-Materialien (`holz` außen, `tavHolzI` innen)
 */
function sideWindow(L: Loc, G: Loc, xo: number, zc: number, w: number, v0: number, v1: number, th: number): void {
  const B = L.B, z0 = zc - w / 2, z1 = zc + w / 2, h = v1 - v0;
  // Holzfutter: Leibungsbretter steht 5 cm vor der Fassade, Sturz, Außenbank mit Tropfkante
  B.tint(WOOD_D, 0.95);
  for (const z of [z0 - 0.06, z1 + 0.06]) L.box('holz', xo - 0.015, v0 - 0.04, z, 0.13, h + 0.12, 0.12);
  L.box('holz', xo - 0.015, v1, zc, 0.13, 0.14, w + 0.26);
  B.tint(WOOD, 0.9);
  L.box('holz', xo - 0.08, v0 - 0.09, zc, 0.2, 0.07, w + 0.34);
  // Fensterbank innen (ruht auf der Leiste der Täfelung)
  B.tint(WOOD_D, 1.05);
  L.box('tavHolzI', xo + th + 0.02, v0 - 0.05, zc, 0.2, 0.05, w + 0.1);
  // Läden: je Flügel halbe Breite, am Futter angeschlagen, 112° nach außen aufgeschwenkt (liegen schräg an der Fassade, der Blick bleibt frei)
  const lw = w / 2, open = (112 * Math.PI) / 180;
  for (const sg of [-1, 1]) {
    const hz = sg < 0 ? z0 - 0.1 : z1 + 0.1;
    const dx = -Math.sin(open), dz = -sg * Math.cos(open);
    const yaw = Math.atan2(-dz, dx), at = (k: number): [number, number] => [xo - 0.09 + dx * lw * k, hz + dz * lw * k];
    B.tint([0.2, 0.34, 0.36]);
    // Rahmen: zwei Stiele, drei Riegel
    for (const k of [0.04, 0.96]) { const p = at(k); L.box('holz', p[0], v0, p[1], 0.07, h, 0.04, yaw); }
    for (const v of [v0, v0 + h / 2 - 0.05, v1 - 0.1]) { const p = at(0.5); L.box('holz', p[0], v, p[1], lw, 0.1, 0.045, yaw); }
    // Lamellen (schräg gestellt), Abstand 9 cm
    B.tint([0.17, 0.3, 0.32]);
    const p = at(0.5);
    for (let v = v0 + 0.13; v < v1 - 0.14; v += 0.09) { if (Math.abs(v - (v0 + h / 2)) < 0.07) continue; L.box('holz', p[0], v, p[1], lw - 0.1, 0.012, 0.075, yaw, 0, 0.62); }
    // Haken an der Wand
    B.tint([0.12, 0.11, 0.1]);
    L.box('holz', xo - 0.06, v0 + h * 0.45, hz + dz * 0.15 - sg * 0.0, 0.08, 0.025, 0.025);
  }
  // nachts warmer Schein nach draußen
  L.glow('window', xo - 0.35, v0 + h * 0.4, zc, 0.95, null);
  void G;
}

/** Tischplatte o. Ä., auf die Sonnenlicht fällt (lokale Höhe, Treffer-Test lokal) */
interface SunTop { y: number; hit: (x: number, z: number) => boolean }

/**
 * Sonnenstreifen eines Fensters (lokal): Öffnung entlang (ux, uz) um (cx, cz), Breite ±hw, Höhe v0 … v1, Kämpfer bei vm. Je Scheibe
 * (Fensterkreuz bleibt als Schattenlinie frei) fünf ineinander liegende Lichtflecken entlang d auf dem Boden – zusammen ein weicher
 * Rand –, die obere Scheibe fällt weiter in den Raum und ist blasser. Trifft der Strahl eine Tischplatte, liegt dort ein eigener Fleck.
 * Alles im Lichtstrahl-Material (je Helligkeit ein Netz); dazu ein zarter senkrechter Lichtschacht mit weichen Rändern.
 */
function sunWindow(G: Loc, cx: number, cz: number, ux: number, uz: number, hw: number, v0: number, v1: number, vm: number, d: V3, tops: readonly SunTop[], room: readonly [number, number, number, number]): void {
  const GOLD: RGB = [1.0, 0.5, 0.14], gap = 0.05, FLOOR = 0.082;
  const at = (u: number, v: number): V3 => [cx + ux * u, v, cz + uz * u];
  /** Strahl ab Fensterpunkt p bis zur Höhe y (auf dem Boden an den Wänden des Raums gehalten) */
  const drop = (p: V3, y: number, clamp = false): V3 => {
    const t = (p[1] - y) / -d[1], qx = p[0] + d[0] * t, qz = p[2] + d[2] * t;
    return clamp ? [Math.min(room[2], Math.max(room[0], qx)), y, Math.min(room[3], Math.max(room[1], qz))] : [qx, y, qz];
  };
  const inRoom = (q: V3) => q[0] > room[0] && q[0] < room[2] && q[2] > room[1] && q[2] < room[3];
  for (const [ua, ub] of [[-hw, -gap], [gap, hw]] as const) for (const [va, vb, k] of [[v0, vm - gap, 1], [vm + gap, v1, 0.7]] as const) {
    // Boden: fünf Lagen, je 4,5 cm (im Fenster gemessen) eingerückt
    G.B.tint(GOLD, 0.068 * k);
    for (let l = 0; l < 5; l++) {
      const e = l * 0.045, a0 = ua + e, a1 = ub - e, b0 = va + e, b1 = vb - e;
      if (a1 - a0 < 0.04 || b1 - b0 < 0.04) break;
      G.quad('strahl', drop(at(a0, b0), FLOOR, true), drop(at(a1, b0), FLOOR, true), drop(at(a1, b1), FLOOR, true), drop(at(a0, b1), FLOOR, true), [0, 1, 0]);
    }
    // Tischplatten: Zellen der Scheibe, deren Strahl eine Platte trifft
    G.B.tint(GOLD, 0.3 * k);
    const n = 6;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const c0 = ua + ((ub - ua) * i) / n, c1 = ua + ((ub - ua) * (i + 1)) / n, e0 = va + ((vb - va) * j) / n, e1 = va + ((vb - va) * (j + 1)) / n;
      const mid = at((c0 + c1) / 2, (e0 + e1) / 2);
      let y = -1;
      for (const tp of tops) { const q = drop(mid, tp.y); if (tp.y > y && tp.hit(q[0], q[2]) && inRoom(q)) y = tp.y; }
      if (y < 0) continue;
      y += 0.012;
      G.quad('strahl', drop(at(c0, e0), y), drop(at(c1, e0), y), drop(at(c1, e1), y), drop(at(c0, e1), y), [0, 1, 0]);
    }
  }
  // zarter Lichtschacht: senkrechte Fläche von der Fenstermitte zum Fleck, drei Streifen (außen halb so hell), zum Boden hin blasser
  const mTop = at(0, (v0 + v1) / 2), mEnd = drop(mTop, 0.1), hv = (v1 - v0) / 2, seg = 4;
  for (let q = 0; q < seg; q++) {
    const A = (t: number): V3 => [mTop[0] + (mEnd[0] - mTop[0]) * t, mTop[1] + (mEnd[1] - mTop[1]) * t, mTop[2] + (mEnd[2] - mTop[2]) * t];
    const a0 = A(q / seg), a1 = A((q + 1) / seg), k = q < 2 ? 0.045 : 0.025;
    for (const [s0, s1, kk] of [[-1, -0.45, 0.5], [-0.45, 0.45, 1], [0.45, 1, 0.5]] as const) {
      G.B.tint(GOLD, k * kk);
      G.quad('strahl', [a0[0], a0[1] + hv * s0, a0[2]], [a1[0], a1[1] + hv * s0, a1[2]], [a1[0], a1[1] + hv * s1, a1[2]], [a0[0], a0[1] + hv * s1, a0[2]], [uz === 0 ? 0 : 1, 0, uz === 0 ? 1 : 0]);
    }
  }
}

/** Orientteppich (lokal, Mitte cx/cz, halbe Maße a × b): dunkler Rand, Goldbord, rotes Feld, Medaillon, Eck-Rauten, Fransen */
function rug(L: Loc, cx: number, cz: number, a: number, b: number): void {
  const B = L.B, M = 'tavTeppichI';
  const R = (x0: number, z0: number, x1: number, z1: number, y: number, c: RGB) => { B.tint(c); L.quad(M, [cx + x0, y, cz + z0], [cx + x1, y, cz + z0], [cx + x1, y, cz + z1], [cx + x0, y, cz + z1], [0, 1, 0]); };
  const D = (x: number, z: number, rx: number, rz: number, y: number, c: RGB) => { B.tint(c); L.quad(M, [cx + x, y, cz + z - rz], [cx + x + rx, y, cz + z], [cx + x, y, cz + z + rz], [cx + x - rx, y, cz + z], [0, 1, 0]); };
  const frame = (x: number, z: number, w: number, y: number, c: RGB) => { R(-x, -z, x, -z + w, y, c); R(-x, z - w, x, z, y, c); R(-x, -z + w, -x + w, z - w, y, c); R(x - w, -z + w, x, z - w, y, c); };
  const DARK: RGB = [0.16, 0.035, 0.04], FIELD: RGB = [0.56, 0.06, 0.05], GOLD: RGB = [0.74, 0.52, 0.16], NAVY: RGB = [0.05, 0.09, 0.24], CREAM: RGB = [0.82, 0.72, 0.52];
  R(-a, -b, a, b, 0.062, DARK);
  R(-a + 0.2, -b + 0.2, a - 0.2, b - 0.2, 0.065, FIELD);
  frame(a - 0.16, b - 0.16, 0.04, 0.067, GOLD);
  frame(a - 0.27, b - 0.27, 0.025, 0.067, GOLD);
  // Rauten-Fries im Rand (lange Seiten) und Medaillon in der Mitte
  for (let x = -a + 0.3; x <= a - 0.29; x += 0.22) for (const s of [-1, 1]) D(x, s * (b - 0.09), 0.055, 0.045, 0.067, CREAM);
  D(0, 0, 0.62, 0.42, 0.068, GOLD);
  D(0, 0, 0.5, 0.33, 0.07, NAVY);
  D(0, 0, 0.3, 0.2, 0.072, FIELD);
  D(0, 0, 0.12, 0.08, 0.074, GOLD);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { D(sx * (a - 0.5), sz * (b - 0.48), 0.13, 0.1, 0.068, NAVY); D(sx * (a - 0.5), sz * (b - 0.48), 0.06, 0.045, 0.07, GOLD); }
  // Fransen an den kurzen Seiten
  for (const s of [-1, 1]) for (let z = -b + 0.04; z < b - 0.03; z += 0.06) R(s > 0 ? a : -a - 0.09, z, s > 0 ? a + 0.09 : -a, z + 0.025, 0.056, CREAM);
}

/**
 * 4.9.8a-Rescue: Maße der Meister-Schmiede (lokal, vorn = −z zur Gasse). Halle 13 × 10 m auf einem Bruchstein-Sockel, drei Seiten mit
 * halbhohen Mauern (außen bündig mit der Sockelkante, im Hang zugleich Stützmauer), vorn offen mit einer Steintreppe zur Gasse.
 */
export const SMITHY_HALL = {
  hw: 6.5, hd: 5.0, yE: 5.0, rise: 2.6, over: 0.85,
  /** Bruchsteinmauern hinten und seitlich (Höhe über dem Boden, Dicke) */
  wallH: 1.15, wallTh: 0.55,
  /**
   * Steintreppe zur Gasse: Mitte (lokal x), Laufbreite, Auftritt, höchste Steigung, Wangenbreite. Die Gasse vor der Halle fällt nach
   * rechts ab (links bodengleich, rechts bis 1,2 m tiefer): die Treppe steht im rechten Feld (0,7 – 0,9 m, Weg Gasse → Amboss → Esse)
   */
  stairX: 2.45, stairW: 2.6, tread: 0.34, step: 0.18, cheek: 0.26, landing: 0.75, sinkReach: 0.35,
  /** gemauerte Esse an der Rückwand: Mitte x, Vorderkante z, Breite; Schlot (Vorderkante z) bis 1 m über den First */
  forgeX: 3.1, forgeZ: 2.95, forgeW: 2.4, flueZ: 3.7,
  /** Binder des offenen Dachstuhls (lokal x; der Schlot steht zwischen 2,0 und 4,3) */
  trusses: [-4.15, -2.05, 0, 2.0, 4.3],
} as const;

/** Kreisscheibe (Deckfläche nach oben) */
function disc(L: Loc, mat: string, cx: number, y: number, cz: number, r: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    L.tri(mat, [cx, y, cz], [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r], [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r], [0, 1, 0]);
  }
}

/** Rad mit waagerechter Achse entlang lokal x (Mitte cx, cy, cz): Lauffläche und zwei Stirnflächen */
function wheelX(L: Loc, mat: string, cx: number, cy: number, cz: number, r: number, t: number, n: number): void {
  const p = (a: number, x: number): V3 => [x, cy + Math.sin(a) * r, cz + Math.cos(a) * r];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    L.quad(mat, p(a0, cx - t / 2), p(a1, cx - t / 2), p(a1, cx + t / 2), p(a0, cx + t / 2), [0, Math.sin(am), Math.cos(am)]);
    for (const sd of [-1, 1]) L.tri(mat, [cx + (sd * t) / 2, cy, cz], p(a0, cx + (sd * t) / 2), p(a1, cx + (sd * t) / 2), [sd, 0, 0]);
  }
}

/**
 * 4.9.8a-Rescue: die Meister-Schmiede, neu gebaut. Massiver Bruchstein-Sockel bis unter den tiefsten Grund rundum (Deckplatten-Gesims),
 * saubere Steintreppe mit Wangen zur Gasse (Grundriss als Treppenfuß: Stützmauern enden an der Wange, ihre Stufen bekommen keinen
 * Mauerring), schwere Eichenständer mit Kopfbändern, offener Dachstuhl (fünf Binder, Pfetten, Sparrenlage), Ziegeldach mit Lüftungsfirst,
 * gemauerte Esse mit Glutbett (Feuer aus dem Laternen-Pool), Rauchfang und Schlot, Amboss auf dem Eichenstumpf, Löschtrog, Schleifstein,
 * Blasebalg, Waffenständer, Kohlehaufen. Jedes Hindernis deckt genau ein sichtbares Teil; die Decke über der ganzen Halle hält Regen
 * und Spritzer draußen (`town.room`).
 */
function smithy(L: Loc, G: Loc, Hh: H, out: HeroOut): void {
  const B = L.B, S = SMITHY_HALL, { hw, hd, yE, rise } = S, yR = yE + rise, th = S.wallTh, wTop = 0.05 + S.wallH;
  const BRICK: RGB = [0.5, 0.25, 0.18], IRON: RGB = [0.16, 0.16, 0.17], OAK: RGB = [0.44, 0.31, 0.2], STEP: RGB = [0.5, 0.47, 0.42];
  const WATER: RGB = [0.05, 0.075, 0.085], FORGE: RGB = [1.5, 0.55, 0.14];
  const gAt = (lx: number, lz: number) => { const w = L.W(lx, lz), g = Hh(w[0], w[1]); return Number.isFinite(g) ? g - L.y : NaN; };

  // ---- Sockel: Bruchstein bis 0,5 m unter den tiefsten Grund rundum, Deckplatten-Gesims (8 cm vorstehend, 2 cm unter dem Boden) ----
  let gMin = 0;
  for (let t = -1; t <= 1.0001; t += 0.1) {
    for (const [lx, lz] of [[t * (hw + 0.4), -hd - 0.4], [t * (hw + 0.4), hd + 0.4], [-hw - 0.4, t * (hd + 0.4)], [hw + 0.4, t * (hd + 0.4)]] as const) {
      const g = gAt(lx, lz);
      if (g === g) gMin = Math.min(gMin, g);
    }
  }
  const bot = Math.min(-2.4, gMin - 0.5);
  B.tint(STONE, 0.9);
  L.box('stein', 0, bot, 0, 2 * hw, 0.05 - bot, 2 * hd, 0, 1 | 2);
  B.tint(CORAL, 0.92);
  L.box('koralle', 0, -0.13, 0, 2 * hw + 0.16, 0.16, 2 * hd + 0.16, 0, 1 | 2);
  {
    const X = hw + 0.08, Z = hd + 0.08, y = 0.03;
    L.quad('koralle', [-X, y, -Z], [X, y, -Z], [hw, y, -hd], [-hw, y, -hd], [0, 1, 0]);
    L.quad('koralle', [X, y, Z], [-X, y, Z], [-hw, y, hd], [hw, y, hd], [0, 1, 0]);
    L.quad('koralle', [-X, y, Z], [-X, y, -Z], [-hw, y, -hd], [-hw, y, hd], [0, 1, 0]);
    L.quad('koralle', [X, y, -Z], [X, y, Z], [hw, y, hd], [hw, y, -hd], [0, 1, 0]);
  }
  // verrußter Steinplatten-Boden: je Feld dunkler, je näher an Esse und Amboss (Ruß und Zunder), keine Deckschichten (kein Z-Fighting)
  const A = SMITHY_ANVIL;
  const nx = 13, nz = 10;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const xa = -hw + (2 * hw * i) / nx, xb = -hw + (2 * hw * (i + 1)) / nx, za = -hd + (2 * hd * j) / nz, zb = -hd + (2 * hd * (j + 1)) / nz;
    const mx = (xa + xb) / 2, mz = (za + zb) / 2, d = Math.max(0, Math.min(Math.hypot(mx - S.forgeX, mz - S.forgeZ - 0.6) - 0.8, Math.hypot(mx - A.lx, mz - A.lz) + 0.3));
    const k = 0.55 + 0.45 * Math.min(1, d / 6) - ((i * 7 + j * 3) % 5) * 0.02;
    B.tint([0.4 * k, 0.37 * k, 0.33 * k]);
    L.quad('koralle', [xa, 0.05, za], [xb, 0.05, za], [xb, 0.05, zb], [xa, 0.05, zb], [0, 1, 0]);
  }
  L.floor(-hw, -hd, hw, hd, 0.05);

  // ---- Steintreppe zur Gasse (wie die Haustreppen der Stadt): ebenes Podest vor der Halle, dann Stufen dem Grund folgend bis unter ihn,
  // Wangen mit begehbarer Oberkante, ab drei Stufen ein Holzgeländer. Vor der Halle bleibt der Grund erst eben und fällt dann steil zur Gasse ----
  const sx = S.stairX, sw = S.stairW, ru = S.tread, cw = S.cheek, cu = sw / 2 + cw / 2, LD = S.landing;
  const gMid = (o: number) => { let g = Infinity; for (const u of [-sw / 4, 0, sw / 4]) { const h = gAt(sx + u, -hd - o); if (h === h) g = Math.min(g, h); } return g === Infinity ? 0 : g; };
  const gLow = (o: number) => { let g = Infinity; for (const u of [-cu - cw / 2, 0, cu + cw / 2]) { const h = gAt(sx + u, -hd - o); if (h === h) g = Math.min(g, h); } return g === Infinity ? -0.6 : g; };
  const tops: number[] = [];
  if (0.05 - Math.min(gMid(0.3), gMid(0.6), gMid(LD + 0.3)) > 0.22) {
    let lv = 0.05;
    for (let i = 0; i < 9; i++) {
      const o0 = LD + i * ru, lo = Math.min(gMid(o0 + 0.04), gMid(o0 + ru * 0.5), gMid(o0 + ru + 0.25));
      if (lv - lo <= S.step + 0.01) break;
      lv = Math.max(lv - S.step, lo + 0.02);
      tops.push(lv);
    }
  }
  const n = tops.length, end = LD + n * ru;
  if (n) {
    const seg = (o0: number, o1: number, top: number, k: number) => {
      const b = Math.min(gLow(o0), gLow(o1)) - 0.4;
      B.tint(STEP, k);
      L.box('stein', sx, b, -hd - (o0 + o1) / 2, sw, top - b, o1 - o0);
      // Absenken nur unter der Treppe und ihren Wangen (`reach`): das Gelände daneben behält seine Stufe, die Hangmauer läuft bis an die Wange
      L.floor(sx - sw / 2, -hd - o1, sx + sw / 2, -hd - o0, top, S.sinkReach);
      B.tint(STEP, 0.86);
      for (const sd of [-1, 1]) {
        L.box('stein', sx + sd * cu, b, -hd - (o0 + o1) / 2, cw, top + 0.28 - b, o1 - o0);
        L.floor(sx + sd * cu - cw / 2, -hd - o1, sx + sd * cu + cw / 2, -hd - o0, top + 0.28, S.sinkReach);
      }
    };
    seg(0, LD, 0.05, 1.04);
    for (let i = 0; i < n; i++) seg(LD + i * ru, LD + (i + 1) * ru, tops[i], 0.97 + (i % 2) * 0.05);
    for (const sd of [-1, 1]) L.block(sx + sd * cu, -hd - end / 2, cw, end, { low: 0.62 });
    if (n >= 3) {
      B.tint(WOOD, 0.85);
      const zHi = -hd - 0.3, zLo = -hd - end + 0.15, yHi = 0.05 + 0.28, yLo = tops[n - 1] + 0.28, dz = zHi - zLo, dy = yHi - yLo;
      for (const sd of [-1, 1]) {
        for (const [z, y] of [[zHi, yHi], [zLo, yLo]] as const) L.box('holz', sx + sd * cu, y, z, 0.08, 0.9, 0.08);
        L.box('holz', sx + sd * cu, (yHi + yLo) / 2 + 0.87 - 0.035, (zHi + zLo) / 2, 0.07, 0.07, Math.hypot(dz, dy), 0, 0, -Math.atan2(dy, dz));
      }
    }
    // Grundriss (Podest bis Treppenfuß, samt Wangen): Stützmauern enden an der Wange, Podest und Stufen bekommen keinen Mauerring
    const w2 = cu + cw / 2 + 0.02;
    (L.sink.stairFeet ??= []).push({ poly: L.rect(sx - w2, -hd - end - 0.05, sx + w2, -hd + 0.12), kind: 'tuer', rail: n >= 3 });
  }

  // ---- Bruchsteinmauern: hinten und an beiden Seiten bis an die vorderen Ständer, außen bündig mit dem Sockel, Decksteine ----
  const fx = S.forgeX, cz0 = S.flueZ, wallZ = hd - th / 2, wallX = hw - th / 2, zF = -hd + 0.4;
  // Decksteine stehen nur quer zur Mauer 3 cm über (an Ecken und am Schlot keine doppelten Deckflächen)
  const wall = (cx: number, cz: number, w: number, d: number, alongX: boolean) => {
    B.tint(STONE, 0.95);
    L.box('stein', cx, 0.05, cz, w, S.wallH, d);
    B.tint(CORAL, 0.9);
    L.box('koralle', cx, wTop, cz, alongX ? w : w + 0.06, 0.1, alongX ? d + 0.06 : d);
    L.block(cx, cz, w, d, { low: wTop + 0.1 });
  };
  wall((-hw + fx - 0.6) / 2, wallZ, fx - 0.6 + hw, th, true);
  wall((fx + 0.6 + hw) / 2, wallZ, hw - fx - 0.6, th, true);
  for (const sd of [-1, 1]) wall(sd * wallX, (zF + 0.3 + hd - th) / 2, th, hd - th - zF - 0.3, false);

  // ---- schwere Eichenständer: vorn auf Steinsockeln, hinten auf der Mauer; Rähm ringsum, Kopfbänder ----
  const PX = [-hw + 0.3, 0, hw - 0.3], PZ = [zF, wallZ], post = 0.42, yPl = yE - 0.42;
  for (const x of PX) for (let k = 0; k < 2; k++) {
    const z = PZ[k], y0 = k === 0 ? 0.83 : wTop + 0.1;
    if (k === 0) {
      B.tint(STONE, 0.95);
      L.box('stein', x, 0.05, z, 0.6, 0.7, 0.6);
      B.tint(CORAL, 0.9);
      L.box('koralle', x, 0.75, z, 0.68, 0.08, 0.68);
      L.block(x, z, 0.6, 0.6, { camTop: yE });
    } else L.block(x, z, post, post, { camTop: yE });
    B.tint(WOOD_D);
    L.box('holz', x, y0, z, post, yPl - y0, post);
  }
  // Rähm entlang x, Querbalken entlang z einen Zentimeter höher und tiefer (keine deckungsgleichen Flächen an den Kreuzungen)
  B.tint(WOOD_D);
  for (const z of PZ) L.box('holz', 0, yPl, z, 2 * hw + 0.2, 0.34, 0.4);
  for (const x of [PX[0], PX[2]]) L.box('holz', x, yPl - 0.01, (PZ[0] + PZ[1]) / 2, 0.36, 0.36, PZ[1] - PZ[0] + 0.4);
  const brace = (x: number, z: number, dx: number, dz: number) => {
    const l1 = 0.95, y0 = yPl - l1, off = post / 2;
    if (dx) L.box('holz', x + dx * off, y0, z, 0.15, l1 * Math.SQRT2, 0.15, Math.PI / 2, 0, (dx * Math.PI) / 4);
    else L.box('holz', x, y0, z + dz * off, 0.15, l1 * Math.SQRT2, 0.15, 0, 0, (dz * Math.PI) / 4);
  };
  for (const x of PX) for (let k = 0; k < 2; k++) {
    const z = PZ[k];
    if (x > PX[0]) brace(x, z, -1, 0);
    if (x < PX[2]) brace(x, z, 1, 0);
    brace(x, z, 0, k === 0 ? 1 : -1);
  }

  // ---- offener Dachstuhl: fünf Binder (Zugbalken, Hängesäule, Bindersparren, Kehlbalken, Streben), Pfetten, Sparrenlage ----
  // Unterkante der Dachschalung über lokal z; Balken unter der Schalung liegen mit der Oberkante an ihr
  const yB = (z: number) => yE - 0.1 + rise * (1 - Math.abs(z) / hd);
  const under = (x: number, za: number, zb: number, w: number, t: number) => {
    const ya = yB(za) - t * 0.56, yb = yB(zb) - t * 0.56, len = Math.hypot(zb - za, yb - ya);
    L.box('holz', x, ya, za, w, len, t, 0, 0, Math.atan2(zb - za, yb - ya));
  };
  const yKp = yR - 0.5, zC = hd * (1 - 1.67 / rise) - 0.05;
  for (const x of S.trusses) {
    B.tint(WOOD_D, 0.95);
    if (x !== PX[0] && x !== PX[2]) L.box('holz', x, yPl - 0.01, (PZ[0] + PZ[1]) / 2, 0.26, 0.36, PZ[1] - PZ[0] + 0.4);
    L.box('holz', x, yE - 0.08, 0, 0.24, yKp - (yE - 0.08), 0.24);
    L.box('holz', x, yE + 1.32, 0, 0.16, 0.2, 2 * zC);
    for (const s of [-1, 1]) {
      under(x, s * (hd - 0.2), s * 0.12, 0.2, 0.24);
      const za = s * 0.14, ya = yE - 0.08, zb = s * 2.4, yb = yB(zb) - 0.27, len = Math.hypot(zb - za, yb - ya);
      L.box('holz', x, ya, za, 0.14, len, 0.16, 0, 0, Math.atan2(zb - za, yb - ya));
    }
  }
  B.tint(WOOD_D, 0.9);
  L.box('holz', 0, yKp, 0, 2 * hw - 0.1, 0.26, 0.26);
  for (const s of [-1, 1]) L.box('holz', 0, yB(2.3) - 0.16 - 0.2, s * 2.3, 2 * hw - 0.1, 0.2, 0.18);
  B.tint(WOOD, 0.8);
  for (let x = -hw + 0.4; x <= hw - 0.3; x += 0.78) {
    if (S.trusses.some((t) => Math.abs(t - x) < 0.3)) continue;
    for (const s of [-1, 1]) under(x, s * (s > 0 && Math.abs(x - fx) < 0.8 ? cz0 - 0.1 : hd - 0.05), s * 0.1, 0.1, 0.14);
  }
  // Dach: Ziegel, Schalung innen, verputzte Giebel mit Fachwerk
  gableRoof(L, -hw, hw, -hd, hd, yE, rise, S.over, true, TILE, 'holz', 'putz', [0.8, 0.74, 0.6]);
  B.tint(WOOD_D);
  for (const s of [-1, 1]) {
    const gx = s * (hw - 0.02);
    L.box('holz', gx, yE, 0, 0.16, 2.5, 0.2);
    L.box('holz', gx, yE + 1.1, 0, 0.16, 0.18, 2 * hd * 0.52);
    for (const t of [-1, 1]) L.box('holz', gx, yE, t * hd * 0.5, 0.16, 1.25, 0.18);
  }
  // Lüftungsfirst: Dachreiter mit Lamellen über der Werkstatt (Pfosten, Schwelle, Lamellen, eigenes Ziegeldach, Stirnbretter)
  {
    const vx0 = -3.6, vx1 = 1.9, vz = 0.62, vy = yR + 0.5, yt = yR - (rise / hd) * vz;
    B.tint(WOOD_D, 0.85);
    for (const sd of [-1, 1]) {
      const z = sd * vz;
      for (const x of [vx0, (vx0 + vx1) / 2, vx1]) L.box('holz', x, yt - 0.06, z, 0.12, vy - yt + 0.06, 0.12);
      L.box('holz', (vx0 + vx1) / 2, yt - 0.06, z, vx1 - vx0, 0.12, 0.12);
      L.box('holz', (vx0 + vx1) / 2, vy - 0.1, z, vx1 - vx0, 0.1, 0.12);
      for (let y = yt + 0.1; y < vy - 0.14; y += 0.11) L.box('holz', (vx0 + vx1) / 2, y, z, vx1 - vx0 - 0.12, 0.016, 0.14, 0, 0, sd * 0.6);
    }
    for (const xe of [vx0, vx1]) for (const sd of [-1, 1]) for (const nn of [-1, 1]) L.quad('holz', [xe, yt, sd * vz], [xe, yR + 0.12, 0], [xe, vy, 0], [xe, vy, sd * vz], [nn, 0, 0]);
    gableRoof(L, vx0 - 0.12, vx1 + 0.12, -vz - 0.06, vz + 0.06, vy, 0.42, 0.24, true, TILE, null, 'holz', WOOD_D);
  }
  // die Decke deckt Halle, Dachüberstand und Treppe: drinnen kein Regen, keine Spritzer, Innenraum-Kamera
  L.sink.ceilings.push({ poly: L.rect(-hw - 0.8, -hd - 0.8, hw + 0.8, hd + 0.8), y0: L.y + yE - 0.1, y1: L.y + yE + 3.4, room: true });

  // ---- gemauerte Esse: Herd mit Deckplatten und Glutbett, Rauchfang aus vorkragenden Ziegellagen, Schlot durch das Dach ----
  const fz0 = S.forgeZ, fzB = hd - th, fw = S.forgeW, fh = 0.9, ct = 0.1, yTop = yR + 1.0;
  B.tint(BRICK);
  L.box('stein', fx, 0.05, (fz0 + fzB) / 2, fw, fh - 0.05, fzB - fz0);
  B.tint(CORAL, 0.75);
  L.box('koralle', fx, fh, 3.07, fw + 0.12, ct, 0.36);
  L.box('koralle', fx, fh, (3.75 + fzB) / 2, fw + 0.12, ct, fzB - 3.75);
  for (const sd of [-1, 1]) L.box('koralle', fx + sd * 0.955, fh, 3.5, 0.61, ct, 0.5);
  // Glutbett: glühende Kohle (Leuchtfläche über der Bloom-Schwelle), dunkle Brocken am Rand, glühende dazwischen
  B.tint([0.07, 0.06, 0.055]);
  L.box('steinI', fx, fh - 0.02, 3.5, 1.3, 0.04, 0.5);
  G.B.tint(FORGE);
  G.box('licht', fx, fh, 3.5, 1.0, 0.05, 0.36);
  for (let k = 0; k < 16; k++) {
    const a = k * 2.399, r = 0.32 + (k % 3) * 0.1, px = fx + Math.cos(a) * r * 1.12, pz = 3.5 + Math.sin(a) * r * 0.42, sz = 0.09 + (k % 4) * 0.025;
    if (k % 3 === 1) { G.B.tint(FORGE); G.box('licht', px * 0.6 + fx * 0.4, fh + 0.02, pz, sz * 0.8, sz * 0.6, sz * 0.8, a); }
    else { B.tint([0.08, 0.07, 0.065], 1 + (k % 2) * 0.3); L.box('steinI', px, fh + 0.02, pz, sz, sz * 0.7, sz, a); }
  }
  L.glow('fire', fx, 1.12, 3.5, 0.5, 0.05, 3.6);
  // Rauchfang: Sturzbalken vorn auf zwei Eisenstangen, drei vorkragende Ziegellagen bis an den Schlot
  B.tint(WOOD_D);
  L.box('holz', fx, 1.95, 2.86, fw + 0.3, 0.24, 0.2);
  B.tint(IRON);
  for (const sd of [-1, 1]) L.box('steinI', fx + sd * (fw / 2 - 0.08), fh + ct, 2.9, 0.05, 1.95 - fh - ct, 0.05);
  B.tint(BRICK, 0.55);
  for (const [y0, y1, w, z0] of [[2.19, 2.55, fw + 0.1, 2.78], [2.55, 2.9, fw - 0.4, 3.0], [2.9, 3.25, fw - 0.9, 3.25]] as const) L.box('stein', fx, y0, (z0 + cz0) / 2, w, y1 - y0, cz0 - z0);
  // Schlot: bündig mit der Sockelkante, durch das Dach bis 1 m über den First, Deckplatte und Kaminkopf
  B.tint(BRICK, 0.92);
  L.box('stein', fx, 0.05, (cz0 + hd) / 2, 1.2, yTop - 0.05, hd - cz0);
  B.tint(CORAL, 0.8);
  L.box('koralle', fx, yTop, (cz0 + hd) / 2, 1.45, 0.16, hd - cz0 + 0.25);
  B.tint(BRICK, 0.6);
  L.box('stein', fx, yTop + 0.16, (cz0 + hd) / 2, 0.55, 0.38, 0.55);
  L.smoke(fx, yTop + 0.7, (cz0 + hd) / 2);
  L.block(fx, (fz0 + fzB) / 2, fw, fzB - fz0, { camTop: fh + ct });
  L.block(fx, (cz0 + hd) / 2, 1.2, hd - cz0, { camTop: yTop });

  // ---- Blasebalg links der Esse: Bock, Bretter, Lederbalg, Düse in den Herd, Hebel ----
  {
    const bx0 = 0.4, bx1 = 1.55, bz = 3.5, bw = 0.62, yb0 = 0.56, yN = 0.6, yK = 1.0, bp = Math.atan2(yK - yN, bx1 - bx0), bl = Math.hypot(yK - yN, bx1 - bx0);
    B.tint(WOOD_D);
    for (const x of [bx0 + 0.15, bx1 - 0.15]) for (const sd of [-1, 1]) L.box('holz', x, 0.05, bz + sd * 0.25, 0.07, yb0 - 0.05, 0.07);
    L.box('holz', (bx0 + bx1) / 2, yb0 - 0.05, bz, bx1 - bx0, 0.05, bw);
    B.tint(WOOD, 0.9);
    L.box('holz', (bx0 + bx1) / 2, (yN + yK) / 2, bz, bw, 0.04, bl, Math.PI / 2, 0, bp);
    L.box('holz', bx0 - 0.22, yK + 0.06, bz, 0.05, 0.05, 0.5, Math.PI / 2, 0, bp);
    B.tint([0.32, 0.19, 0.1]);
    for (const sd of [-1, 1]) {
      const z = bz + sd * (bw / 2 - 0.02);
      L.quad('tuch', [bx0, yb0, z], [bx1, yb0, z], [bx1, yN, z], [bx0, yK, z], [0, 0, sd]);
    }
    L.quad('tuch', [bx0, yb0, bz - bw / 2 + 0.02], [bx0, yb0, bz + bw / 2 - 0.02], [bx0, yK, bz + bw / 2 - 0.02], [bx0, yK, bz - bw / 2 + 0.02], [-1, 0, 0]);
    B.tint(IRON);
    L.box('steinI', (bx1 + fx - fw / 2 + 0.08) / 2, yb0 + 0.01, bz, fx - fw / 2 + 0.08 - bx1, 0.08, 0.08);
    L.block((bx0 + bx1) / 2, bz, bx1 - bx0 + 0.1, bw + 0.1, { low: 1.05 });
  }

  // ---- Amboss auf dem Eichenstumpf (Bodos Platz dahinter, die Esse im Rücken) ----
  B.tint(OAK);
  L.col('holz', A.lx, 0.05, A.lz, 0.38, 0.34, 0.5, 12);
  B.tint(OAK, 1.35);
  disc(L, 'holz', A.lx, 0.55, A.lz, 0.34, 12);
  B.tint(IRON);
  for (const y of [0.14, 0.44]) { const r = 0.38 - (0.04 * (y - 0.05)) / 0.5 + 0.012; L.col('steinI', A.lx, y, A.lz, r, r, 0.05, 12); }
  L.prop(out.props, 'amboss', A.lx, 0.55, A.lz, 0, 1);
  L.block(A.lx, A.lz, HARBOR_DIMS.amboss[0], 0.76, { low: 1.1 });

  // ---- Löschtrog aus Stein neben dem Amboss: Wasser 6 cm unter der Kante, Zangen ----
  {
    const tx = 3.9, tz = 1.45, tw = 1.3, td = 0.62, rim = 0.08;
    B.tint(CORAL, 0.82);
    L.box('koralle', tx, 0.05, tz, tw, 0.51, td, 0, 2);
    for (const sd of [-1, 1]) {
      L.box('koralle', tx, 0.56, tz + sd * (td / 2 - rim / 2), tw, 0.1, rim);
      L.box('koralle', tx + sd * (tw / 2 - rim / 2), 0.56, tz, rim, 0.1, td - 2 * rim);
    }
    B.tint(WATER);
    L.quad('steinI', [tx - tw / 2 + rim, 0.6, tz - td / 2 + rim], [tx + tw / 2 - rim, 0.6, tz - td / 2 + rim], [tx + tw / 2 - rim, 0.6, tz + td / 2 - rim], [tx - tw / 2 + rim, 0.6, tz + td / 2 - rim], [0, 1, 0]);
    B.tint(IRON);
    for (const [dx, a] of [[-0.25, 0.2], [-0.08, -0.12]] as const) L.box('steinI', tx + dx, 0.05, tz - td / 2 - 0.3, 0.035, 0.9, 0.035, a, 0, 0.33);
    L.block(tx, tz, tw, td, { low: 0.66 });
  }

  // ---- Schleifstein: Trog mit Wasser, zwei Lagerböcke, Sandsteinrad mit Kurbel ----
  {
    const gx = -4.55, gz = 1.7, gr = 0.4, gy = 0.85;
    B.tint(WOOD_D);
    L.box('holz', gx, 0.05, gz, 0.46, 0.5, 0.95, 0, 2);
    B.tint(WATER);
    L.quad('steinI', [gx - 0.22, 0.54, gz - 0.46], [gx + 0.22, 0.54, gz - 0.46], [gx + 0.22, 0.54, gz + 0.46], [gx - 0.22, 0.54, gz + 0.46], [0, 1, 0]);
    B.tint(WOOD_D);
    for (const sd of [-1, 1]) L.box('holz', gx + sd * 0.17, 0.55, gz, 0.07, gy + 0.06 - 0.55, 0.12);
    B.tint(IRON);
    L.box('steinI', gx, gy - 0.025, gz, 0.6, 0.05, 0.05);
    L.box('steinI', gx + 0.31, gy - 0.26, gz, 0.04, 0.28, 0.04);
    L.box('steinI', gx + 0.38, gy - 0.28, gz, 0.16, 0.04, 0.04);
    B.tint([0.66, 0.6, 0.5]);
    wheelX(L, 'koralle', gx, gy, gz, gr, 0.13, 18);
    L.block(gx, gz, 0.75, 0.95, { low: 1.0 });
  }

  // ---- Waffenständer an beiden Seitenmauern, Werkbank mit Werkzeugwand auf der Rückmauer ----
  const [ww, wd] = HARBOR_DIMS.waffenstaender;
  const rx = hw - th - 0.05 - wd / 2;
  L.prop(out.props, 'waffenstaender', -rx, 0.05, -0.2, Math.PI / 2, 1);
  L.block(-rx, -0.2, wd, ww * 0.95, { low: 1.4 });
  L.prop(out.props, 'waffenstaender', rx, 0.05, 0.15, -Math.PI / 2, 1);
  L.block(rx, 0.15, wd, ww * 0.95, { low: 1.4 });
  const [bw, bd] = HARBOR_DIMS.werkbank;
  const wbx = -2.6, wbz = hd - th - 0.04 - bd / 2;
  L.prop(out.props, 'werkbank', wbx, 0.05, wbz, Math.PI, 1);
  L.block(wbx, wbz, bw * 0.95, bd * 0.8, { low: 1.0 });
  B.tint(WOOD);
  for (const sd of [-1, 1]) L.box('holz', wbx + sd * 1.55, wTop + 0.1, wallZ, 0.12, yPl - wTop - 0.1, 0.12);
  B.tint(WOOD, 0.85);
  L.box('holz', wbx, wTop + 0.1, wallZ + 0.04, 3.0, 1.45, 0.05);
  B.tint(WOOD_D);
  L.box('holz', wbx, 2.05, wallZ - 0.11, 3.1, 0.05, 0.26);
  B.tint(IRON);
  for (let k = 0; k < 6; k++) L.box('steinI', wbx - 1.25 + k * 0.5, 1.42, wallZ - 0.01, 0.05, 0.5, 0.04);
  for (let k = 0; k < 4; k++) L.box('steinI', wbx - 1.05 + k * 0.7, 2.1, wallZ - 0.11, 0.28, 0.1, 0.1, 0.15 * k);

  // ---- Fässer, Kisten, Kohlehaufen neben der Esse ----
  for (const [bx, bz, s] of [[-5.48, 3.8, 1.0], [-4.62, 3.95, 0.9]] as const) { L.prop(out.props, 'fass', bx, 0.05, bz, bx, s); L.round(bx, bz, 0.44 * s, 1.0 * s); }
  for (const [bx, bz, s, a] of [[5.3, -3.1, 0.95, 0.25], [4.35, -3.5, 0.8, 0.9]] as const) { L.prop(out.props, 'kiste', bx, 0.05, bz, a, s); L.block(bx, bz, 0.94 * s, 0.94 * s, { low: 0.9 * s, lyaw: a }); }
  B.tint([0.09, 0.085, 0.08]);
  for (let k = 0; k < 14; k++) {
    const a = k * 2.4, r = 0.1 + (k % 4) * 0.12;
    L.box('steinI', 4.95 + Math.cos(a) * r, 0.05 + (k % 4 === 0 ? 0.16 : 0), 3.55 + Math.sin(a) * r * 0.8, 0.34 - (k % 3) * 0.06, 0.3 - (k % 3) * 0.07, 0.3, a);
  }
  L.round(4.95, 3.55, 0.6, 0.45);
  // Laternen an den Zugbalken (über dem Weg von der Treppe zur Esse)
  lantern(L, G, 0, yPl, -1.4, 1.0);
  lantern(L, G, S.trusses[1], yPl, 1.3, 1.0);
}

/** Die drei Bauten setzen; `G` sammelt Leuchtflächen und Lichtstrahlen (eigene Netze, werfen keinen Schatten) */
export function* heroSteps(B: Batch, glass: Batch, sink: AnkerSink, Hh: H, layout: AnkerLayout, kath: Batch = B): Generator<void, HeroOut> {
  const out: HeroOut = { props: [], dust: [] };
  for (const l of layout.lots) {
    if (l.kind !== 'taverne' && l.kind !== 'schmiede' && l.kind !== 'kathedrale') continue;
    const L = new Loc(B, sink, l.x, layout.floors[l.kind], l.z, (l.yaw * Math.PI) / 180), G = L.on(glass);
    if (l.kind === 'taverne') tavern(L, G, Hh, out, [0.78, 0.62, 0.36]);
    else if (l.kind === 'schmiede') smithy(L, G, Hh, out);
    // 4.9.6e-1d: die Kathedrale in einem eigenen Flächen-Sammler (ein Netz je Material für den ganzen Bau)
    else cathedral(L.on(kath), G, Hh, out);
    yield;
  }
  return out;
}
