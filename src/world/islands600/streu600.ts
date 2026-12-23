// 6.0 – Bodenstreu der Inseln: Steinchen, Falllaub mit Reisig und Strandgut als fertige Formen für das wandernde Raster des Grasteppichs (`world/grassCarpet.ts`).
// Offene Erde, Asche und Sand waren aus Augenhöhe eine glatte Fläche, auf der Felsen ohne Übergang standen. Jede Form füllt eine Rasterzelle; Steine sind flache,
// unregelmäßige Kuppen mit dunklem Saum im Boden (unten ist nichts, was man nie sieht), ihr Korn kommt aus der Fels-Nahkachel des Materials.
import { Color, type BufferGeometry } from 'three';
import type { IslandStyle } from '../../data/regions';
import { CARPET_CELL, Mesher, TUFTS } from '../grassCarpetGeo';
import { hashId, seeded } from '../waves';
import { rockTone } from './mats600';

/** Formen nach denen des Grasteppichs: Steine nah und fern (dieselben Steine, gröber), Laub mit Reisig, Strandgut */
export const STREU = { stein: TUFTS, steinfern: TUFTS + 1, laub: TUFTS + 2, strand: TUFTS + 3 } as const;
export const STREUS = 4;

type Rnd = () => number;
const TAU = Math.PI * 2, E = CARPET_CELL * 0.62;
const pick = <T>(a: readonly T[], rnd: Rnd): T => a[Math.floor(rnd() * a.length)];

/** Ein Stein: unregelmäßiger Umriss, flache Kuppe, unterster Ring im Boden und dunkel (Schattenfuge) */
function stein(M: Mesher, x: number, z: number, r: number, high: number, c: Color, rnd: Rnd, seg: number, rough: number, rings: readonly (readonly [w: number, y: number, k: number])[]): void {
  const f1 = rnd() * TAU, f2 = rnd() * TAU, f3 = rnd() * TAU, yaw = rnd() * TAU, flat = 0.62 + rnd() * 0.34, H = r * high, C = Math.cos(yaw), S = Math.sin(yaw), tx = (rnd() - 0.5) * 0.35, tz = (rnd() - 0.5) * 0.35, ids: number[][] = [];
  const put = (a: number, w: number, y: number, k: number): number => {
    const b = 1 + rough * (Math.sin(a * 2 + f1) * 0.6 + Math.sin(a * 3 + f2) * 0.55 + Math.sin(a * 5 + f3) * 0.42), px = Math.cos(a) * w * r * b, pz = Math.sin(a) * w * r * b * flat, up = y + (px * tx + pz * tz) * Math.max(0, y) / Math.max(H, 1e-4), sp = 0.92 + 0.16 * Math.abs(Math.sin(a * 7.3 + y * 90 + f2));
    // Normale der Kuppe: außen waagerecht, oben senkrecht
    const nx = Math.cos(a) * w, nz = (Math.sin(a) * w) / flat, ny = 0.25 + Math.max(0, y / H) * 1.35;
    return M.vert(x + px * C + pz * S, up, z - px * S + pz * C, nx * C + nz * S - tx * 0.4, ny, -nx * S + nz * C - tz * 0.4, c, k * sp, 0);
  };
  for (const [w, y, k] of rings) { const l: number[] = []; for (let i = 0; i < seg; i++) l.push(put((i / seg) * TAU, w, y * H, k)); ids.push(l); }
  const top = put(0, 0, H, 1.08);
  for (let q = 0; q + 1 < ids.length; q++) for (let i = 0; i < seg; i++) { const j = (i + 1) % seg, a = ids[q][i], b = ids[q][j], d = ids[q + 1][i], e = ids[q + 1][j]; M.tri(a, d, b, false); M.tri(b, d, e, false); }
  const L = ids[ids.length - 1];
  for (let i = 0; i < seg; i++) M.tri(L[i], top, L[(i + 1) % seg], false);
}
const NAH = [[1.02, -0.22, 0.42], [1, 0.14, 0.78], [0.84, 0.62, 0.97], [0.46, 0.93, 1.04]] as const, FERN = [[1.02, -0.2, 0.55], [0.9, 0.5, 0.9]] as const;

/** Trockenes Blatt: um die Mittelrippe gefaltet, liegt halb aufgerollt auf dem Boden */
function blatt(M: Mesher, x: number, z: number, l: number, w: number, c: Color, rnd: Rnd): void {
  const a = rnd() * TAU, dx = Math.cos(a), dz = Math.sin(a), up = 0.004 + rnd() * 0.012, curl = 0.1 + rnd() * 0.5, fold = 0.15 + rnd() * 0.5, k = 0.75 + rnd() * 0.45, mid: number[] = [], lft: number[] = [], rgt: number[] = [];
  for (let q = 0; q <= 2; q++) {
    const t = q / 2, s = (t - 0.5) * l, y = up + Math.abs(t - 0.5) * 2 * l * curl * 0.5, W = w * [0.32, 0.5, 0.12][q], ny = 1, nl = (t - 0.5) * -curl * 2;
    mid.push(M.vert(x + dx * s, y, z + dz * s, dx * nl, ny, dz * nl, c, k * 0.7, 0));
    lft.push(M.vert(x + dx * s - dz * W, y + W * fold, z + dz * s + dx * W, dx * nl + dz * fold, ny, dz * nl - dx * fold, c, k * 1.05, 0));
    rgt.push(M.vert(x + dx * s + dz * W, y + W * fold, z + dz * s - dx * W, dx * nl - dz * fold, ny, dz * nl + dx * fold, c, k * 0.92, 0));
  }
  for (let q = 0; q < 2; q++) { M.tri(mid[q], mid[q + 1], lft[q]); M.tri(lft[q], mid[q + 1], lft[q + 1]); M.tri(mid[q], rgt[q], mid[q + 1]); M.tri(rgt[q], rgt[q + 1], mid[q + 1]); }
}
/** Zweig: dreikantig, leicht geknickt, mit einem Seitentrieb */
function zweig(M: Mesher, x: number, z: number, l: number, d: number, c: Color, rnd: Rnd, side = true): void {
  let a = rnd() * TAU, X = x, Z = z, Y = d * 0.55; const seg = 4; let last: number[] = [];
  for (let q = 0; q <= seg; q++) {
    const r = d * (1 - (q / seg) * 0.55), sx = -Math.sin(a), sz = Math.cos(a), k = 0.75 + rnd() * 0.4, ring = [M.vert(X + sx * r, Y - r * 0.4, Z + sz * r, sx, 0.15, sz, c, k * 0.55, 0), M.vert(X, Y + r * 0.9, Z, 0, 1, 0, c, k * 1.1, 0), M.vert(X - sx * r, Y - r * 0.4, Z - sz * r, -sx, 0.15, -sz, c, k * 0.55, 0)];
    if (q) for (let e = 0; e < 2; e++) { M.tri(last[e], last[e + 1], ring[e]); M.tri(ring[e], last[e + 1], ring[e + 1]); }
    if (side && q === 2) zweig(M, X, Z, l * 0.4, d * 0.6, c, rnd, false);
    last = ring; a += (rnd() - 0.5) * 0.38; X += Math.cos(a) * (l / seg); Z += Math.sin(a) * (l / seg); Y = d * 0.55 + rnd() * d * 1.1;
  }
}

/** Laubfarben je Landschaft (trocken, am Boden) */
const LAUB: Partial<Record<IslandStyle, readonly string[]>> = {
  glut: ['#3a2c25', '#54392a', '#2b2422', '#6a4630'], schlund: ['#4b4152', '#5f4c58', '#3a3542'], nord: ['#6b4a2c', '#83602f', '#54402b', '#77663b'], nebel: ['#64492f', '#7a5e35', '#51422f'], weinland: ['#a5803f', '#8a6231', '#b98f4c', '#74532d'],
};
const ZWEIG: Partial<Record<IslandStyle, string>> = { glut: '#1e1a19', schlund: '#38313c' };

const cache = new Map<string, BufferGeometry>();
export function streuGeo(style: IslandStyle, kind: number): BufferGeometry {
  const key = `${style}:${kind}`, hit = cache.get(key);
  if (hit) return hit;
  const stone = kind <= STREU.steinfern, rnd = seeded(hashId(`streu600:${style}:${stone ? 'stein' : kind}`)), M = new Mesher(), rock = rockTone(style), basalt = style === 'glut' || style === 'schlund' || style === 'sturm';
  /** Steinton der Insel, daneben erdige und graue Nachbarn */
  const tone = (): Color => { const v = rnd(), c = rock.clone().multiplyScalar(basalt ? 0.72 + rnd() * 0.75 : 0.5 + rnd() * 0.5); if (v < 0.3) c.multiply(new Color(1.12, 0.94, 0.74)); else if (v < 0.5) c.lerp(new Color(0.25, 0.25, 0.26), 0.45); return c; };
  if (stone) {
    const near = kind === STREU.stein;
    // ein bis zwei faustgroße Steine, darum herum kleinere; Splitter unter 1,5 cm zeigt schon die Aufnahme im Boden
    const list = Array.from({ length: 15 }, (_, i) => { const big = i < 2, r = big ? 0.032 + rnd() * 0.042 : 0.011 + rnd() * rnd() * 0.034, a = rnd() * TAU, d = big ? rnd() * 0.18 : 0.05 + Math.sqrt(rnd()) * 0.3; return { x: Math.cos(a) * d, z: Math.sin(a) * d, r, h: 0.4 + rnd() * 0.45, c: tone(), s: rnd() }; });
    for (const q of list) {
      const own = seeded(Math.floor(q.s * 1e9));
      if (near) stein(M, q.x, q.z, q.r, q.h, q.c, own, q.r > 0.04 ? 11 : 8, basalt ? 0.19 : 0.15, NAH);
      else if (q.r > 0.017) stein(M, q.x, q.z, q.r, q.h, q.c, own, 6, basalt ? 0.19 : 0.15, FERN);
    }
  } else if (kind === STREU.laub) {
    const cols = (LAUB[style] ?? ['#7d5c33', '#94713c', '#604629', '#6f6a37', '#a8813f']).map((h) => new Color(h)), twig = new Color(ZWEIG[style] ?? '#4c3a28');
    const conifer = style === 'nord' || style === 'nebel' || style === 'klippe';
    for (let i = 0; i < (conifer ? 9 : 20); i++) blatt(M, (rnd() * 2 - 1) * E, (rnd() * 2 - 1) * E, 0.026 + rnd() * 0.034, 0.016 + rnd() * 0.02, pick(cols, rnd), rnd);
    // Nadelstreu
    if (conifer) for (let i = 0; i < 70; i++) M.sprig((rnd() * 2 - 1) * E, 0.003 + rnd() * 0.006, (rnd() * 2 - 1) * E, 0.03 + rnd() * 0.03, 0.0028, rnd() * TAU, 1.5, pick(cols, rnd), 0.8 + rnd() * 0.5, 0);
    for (let i = 0; i < 2; i++) zweig(M, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4, 0.14 + rnd() * 0.2, 0.004 + rnd() * 0.004, twig, rnd);
  } else {
    const shell = ['#efe6d6', '#e2c9b2', '#d9b79c', '#f4efe6'].map((h) => new Color(h).multiplyScalar(basalt ? 0.5 : 0.86)), weed = ['#3f3d1e', '#54491f', '#2f3219'].map((h) => new Color(h)), drift = new Color('#a3937c');
    for (let i = 0; i < 4; i++) {
      // Muschelschale: gewölbter Fächer mit Rippen
      const x = (rnd() * 2 - 1) * E, z = (rnd() * 2 - 1) * E, r = 0.009 + rnd() * 0.015, a = rnd() * TAU, c = pick(shell, rnd), m = M.vert(x, r * 0.55, z, 0, 1, 0, c, 0.95, 0); let p = -1;
      for (let q = 0; q <= 7; q++) { const b = a + (q / 7 - 0.5) * 3.5, v = M.vert(x + Math.cos(b) * r, q % 2 ? 0.002 : r * 0.16, z + Math.sin(b) * r, Math.cos(b), 0.7, Math.sin(b), c, q % 2 ? 0.7 : 1, 0); if (p >= 0) M.tri(m, p, v); p = v; }
    }
    for (let i = 0; i < 6; i++) stein(M, (rnd() * 2 - 1) * E, (rnd() * 2 - 1) * E, 0.01 + rnd() * 0.016, 0.7, pick(shell, rnd).clone().multiplyScalar(0.85), rnd, 7, 0.2, FERN);
    // Tang: ein Häufchen übereinanderliegender, breiter Bänder (einzelne dünne Fäden lasen sich als Würmer)
    const hx = (rnd() - 0.5) * E, hz = (rnd() - 0.5) * E;
    for (let i = 0; i < 9; i++) {
      let x = hx + (rnd() - 0.5) * 0.12, z = hz + (rnd() - 0.5) * 0.12, a = rnd() * TAU, l = -1, r = -1; const c = pick(weed, rnd), n = 3 + Math.floor(rnd() * 3), w = 0.008 + rnd() * 0.011;
      for (let q = 0; q <= n; q++) { const y = 0.004 + rnd() * 0.012, sx = -Math.sin(a) * w, sz = Math.cos(a) * w, A = M.vert(x + sx, y, z + sz, sx * 40, 1, sz * 40, c, 0.8 + rnd() * 0.5, 0), B = M.vert(x - sx, y, z - sz, -sx * 40, 1, -sz * 40, c, 0.7 + rnd() * 0.5, 0); if (l >= 0) { M.tri(l, r, A); M.tri(r, B, A); } l = A; r = B; a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * 0.024; z += Math.sin(a) * 0.024; }
    }
    zweig(M, 0, 0.08, 0.2 + rnd() * 0.12, 0.007, drift, rnd);
  }
  const g = M.build(0);
  cache.set(key, g);
  return g;
}
