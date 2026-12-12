// Ankerglück 4.9.6e-1d: die Kathedrale im Havanna-Barock – Basilika mit hohem Mittelschiff, niedrigen Seitenschiffen unter Pultdächern und
// Strebepfeilern, zwei dreigeschossige Glockentürme (offene Glockenstube, Bronzeglocken, Terrakotta-Kuppeln mit Laterne und Eisenkreuz),
// geschweifter Volutengiebel mit Statuennische, gestuftes Portal mit Säulenpaaren und gesprengtem Giebel, Freitreppe mit Balustrade,
// Vieleck-Apsis und Vierungskuppel auf Tambour (Grünspan-Kupfer, Laterne, Goldkreuz).
// Innen: Tonnengewölbe mit Gurtbögen, Rundbogen-Arkaden zu den dunklen Seitenschiffen, Pendentifs und Tambour mit goldenem Licht, Retabel
// in dunklem Holz mit Altgold, Marmorboden, Kronleuchter an langen Ketten. Alles in Lot-Koordinaten (vorn = lokal −z); Boden und Treppe begehbar,
// Portal 3,6 × 5,6 m, Mittelgang 5,1 m frei. Die Flächen sammelt ein eigener Batch (ein Netz je Material für den ganzen Bau).
import { addAnkerFloor } from './ankerField';
import type { RGB, V3 } from './ankerGeo';
import { HARBOR_DIMS } from '../harbor496d';
import { CORAL, TILE, gableRoof, thickWall, type H, type HeroOut, type Loc, type Open, type WallOpts } from './ankerHeroes';

type P2 = readonly [number, number];

/** Maße (lokal, m): F = Podest/Fußboden über der Terrasse; NX/NI Mittelschiff-Wand außen/innen; AX/AI Seitenschiff-Wand außen/innen */
export const KATH = {
  F: 1.2, NX: 6.1, NI: 4.9, AX: 11.3, AI: 10.5, ZF: -14.2, ZFI: -13.2, ZT: -9.5, ZP: -3.8, ZC: 1.7, ZX: 2.3, ZK: 12.1, KC: 7.2,
  HS: 14.0, HE: 15.6, HA: 8.6, AC: 8.35, HX: 20.8,
  /** Turm: Mitte x, Mitte z, Breite der drei Geschosse */
  TX: 8.8, TZ: -12.2, TW: [5.4, 4.7, 4.1] as const,
} as const;

// Farben: Korallenstein außen, kühler Stein innen, Altgold, dunkles Holz, Grünspan, Terrakotta
const STONE_O: RGB = [0.9, 0.72, 0.5], STONE_D: RGB = [0.6, 0.51, 0.4];
const COOL: RGB = [0.62, 0.62, 0.64], COOL_D: RGB = [0.42, 0.42, 0.45], VAULT: RGB = [0.72, 0.71, 0.7];
const GOLD: RGB = [0.9, 0.58, 0.16], GOLD_D: RGB = [0.62, 0.4, 0.12], BRONZE: RGB = [0.24, 0.17, 0.1], IRON: RGB = [0.07, 0.07, 0.075];
const DWOOD: RGB = [0.12, 0.07, 0.04], PATINA: RGB = [0.3, 0.6, 0.46], PATINA_D: RGB = [0.16, 0.32, 0.25], TERRA: RGB = [0.62, 0.36, 0.24];
const SKYGOLD: RGB = [1.55, 1.2, 0.62];
/** Buntglas (tiefe Edelstein-Töne) */
const PANES: RGB[] = [[0.56, 0.025, 0.035], [0.025, 0.09, 0.52], [0.68, 0.34, 0.02], [0.02, 0.33, 0.11], [0.3, 0.03, 0.42], [0.68, 0.5, 0.2]];

/** Grundfläche samt Freitreppe, Strebepfeilern und Apsis (lokal): hier keine Pflanzen, Kisten oder Markisen */
export function inCathedral(lx: number, lz: number, pad = 0): boolean {
  const { AX, ZK } = KATH;
  if (Math.abs(lx) <= AX + 1.1 + pad && lz >= -20.6 - pad && lz <= ZK + pad) return true;
  return Math.hypot(lx, lz - ZK) <= 7.5 + pad;
}

// ---------- Bausteine ----------

/** Drehkörper um die senkrechte Achse durch (cx, cz); Profil [Radius, Höhe] von unten nach oben; `inward` = Innenseite (Gewölbe) */
function revolve(L: Loc, mat: string, cx: number, cz: number, prof: readonly P2[], n: number, inward = false, a0 = 0, a1 = Math.PI * 2): void {
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n, tm = (t0 + t1) / 2;
    const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1), cm = Math.cos(tm), sm = Math.sin(tm);
    for (let j = 0; j + 1 < prof.length; j++) {
      const [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, k = inward ? -1 : 1;
      const nn: V3 = [((k * dy) / l) * cm, (-k * dr) / l, ((k * dy) / l) * sm];
      const a: V3 = [cx + r0 * c0, y0, cz + r0 * s0], b: V3 = [cx + r0 * c1, y0, cz + r0 * s1], c: V3 = [cx + r1 * c1, y1, cz + r1 * s1], d: V3 = [cx + r1 * c0, y1, cz + r1 * s0];
      if (r0 < 1e-4) L.tri(mat, a, c, d, nn);
      else if (r1 < 1e-4) L.tri(mat, a, b, c, nn);
      else L.quad(mat, a, b, c, d, nn);
    }
  }
}

/** Halbkreis-Bogen in der Ebene z = zc (Mitte x = cx, Kämpfer yc): Laibung (Radius ri) und beide Stirnflächen bis Radius ro, Tiefe d */
function archBand(L: Loc, mat: string, cx: number, yc: number, zc: number, ri: number, ro: number, d: number, n = 14, faces = 3): void {
  for (let i = 0; i < n; i++) {
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n, tm = (t0 + t1) / 2;
    const P = (r: number, t: number, z: number): V3 => [cx + r * Math.cos(t), yc + r * Math.sin(t), z];
    L.quad(mat, P(ri, t0, zc - d / 2), P(ri, t1, zc - d / 2), P(ri, t1, zc + d / 2), P(ri, t0, zc + d / 2), [-Math.cos(tm), -Math.sin(tm), 0]);
    if (faces & 1) L.quad(mat, P(ri, t0, zc - d / 2), P(ro, t0, zc - d / 2), P(ro, t1, zc - d / 2), P(ri, t1, zc - d / 2), [0, 0, -1]);
    if (faces & 2) L.quad(mat, P(ri, t0, zc + d / 2), P(ro, t0, zc + d / 2), P(ro, t1, zc + d / 2), P(ri, t1, zc + d / 2), [0, 0, 1]);
  }
}

/** Halbkreis-Ring (flach) in einer Ebene x = const bzw. z = const vor einer Wand – Blendbogen, Nischenhaube */
function flatArc(L: Loc, mat: string, ax: 'x' | 'z', at: number, cu: number, yc: number, ri: number, ro: number, nrm: number, n = 12, a0 = 0, a1 = Math.PI): void {
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const P = (r: number, t: number): V3 => (ax === 'z' ? [cu + r * Math.cos(t), yc + r * Math.sin(t), at] : [at, yc + r * Math.sin(t), cu + r * Math.cos(t)]);
    L.quad(mat, P(ri, t0), P(ro, t0), P(ro, t1), P(ri, t1), ax === 'z' ? [0, 0, nrm] : [nrm, 0, 0]);
  }
}

/** Fenster-Modell (Inventar 42/46) mit Mitte (x, z), Unterkante y, Höhe h; Vorderseite zeigt in lokale Richtung (fx, fz) */
function windowModel(L: Loc, out: HeroOut, kind: 'gotikfenster' | 'rosette', x: number, z: number, y: number, h: number, fx: number, fz: number, G?: Loc): void {
  L.prop(out.props, kind, x, y, z, Math.atan2(fx, fz), h / HARBOR_DIMS[kind][2]);
  if (G) glassGlow(G, x, z, y, h, (h * HARBOR_DIMS[kind][0]) / HARBOR_DIMS[kind][2], fx, fz);
}

/**
 * 4.9.6e-1d – Innenseite eines Bleiglasfensters leuchtet (Tageslicht dahinter): farbige additive Bahnen und eine Rose oben im
 * Lichtstrahl-Material (vorhandenes Programm – eine Leuchtkarte am Modell kostete ein eigenes)
 */
function glassGlow(G: Loc, x: number, z: number, y: number, h: number, w: number, fx: number, fz: number): void {
  const tx = fz, tz = -fx, off = 0.16;
  const P = (u: number, v: number): V3 => [x + tx * u + fx * off, y + v, z + tz * u + fz * off];
  const n: V3 = [fx, 0, fz], bw = w * 0.62, v0 = h * 0.1, v1 = h * 0.66;
  for (let i = 0; i < 4; i++) {
    const u0 = -bw / 2 + (bw * i) / 4, u1 = u0 + bw / 4;
    G.B.tint(PANES[(i * 2 + 1) % PANES.length], 0.42);
    G.quad('strahl', P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1), n);
  }
  const cy = h * 0.8, r = w * 0.3;
  for (let k = 0; k < 10; k++) {
    const a0 = (k / 10) * Math.PI * 2, a1 = ((k + 1) / 10) * Math.PI * 2;
    G.B.tint(PANES[k % PANES.length], 0.5);
    G.quad('strahl', P(0, cy), P(Math.cos(a0) * r, cy + Math.sin(a0) * r), P(Math.cos(a1) * r, cy + Math.sin(a1) * r), P(0, cy), n);
  }
}

/** Säule mit Sockel und Kapitell (Mitte unten) */
function column(L: Loc, mat: string, x: number, y: number, z: number, r: number, h: number, tint: RGB): void {
  L.B.tint(tint, 0.92);
  L.box(mat, x, y, z, r * 2.6, 0.32, r * 2.6);
  L.B.tint(tint);
  L.col(mat, x, y + 0.32, z, r, r * 0.88, h - 0.7, 10);
  L.B.tint(tint, 1.06);
  L.box(mat, x, y + h - 0.38, z, r * 2.2, 0.14, r * 2.2);
  L.box(mat, x, y + h - 0.24, z, r * 2.8, 0.24, r * 2.8);
}

/** additiver Lichtstrahl von a (oben) nach b (unten), Breite oben/unten, zum Boden hin blasser (gekreuzte Flächen) */
function shaft(G: Loc, a: V3, b: V3, w0: number, w1: number, col: RGB, k0: number, seg = 5): void {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  for (const [px, pz] of [[-dz / l, dx / l], [dx / l * 0.7071 - dz / l * 0.7071, dz / l * 0.7071 + dx / l * 0.7071]] as const) {
    for (let q = 0; q < seg; q++) {
      const t0 = q / seg, t1 = (q + 1) / seg, w0q = w0 + (w1 - w0) * t0, w1q = w0 + (w1 - w0) * t1;
      const L0: V3 = [a[0] + dx * t0, a[1] + (b[1] - a[1]) * t0, a[2] + dz * t0], L1: V3 = [a[0] + dx * t1, a[1] + (b[1] - a[1]) * t1, a[2] + dz * t1];
      // Helligkeit in vier festen Stufen (je Farbe ein Netz: wenige Zeichenaufrufe)
      const lv = Math.ceil((1 - (t0 + t1) / 2) * 4) / 4;
      G.B.tint(col, k0 * lv);
      for (const s of [1, -1]) G.quad('strahl', [L0[0] - px * w0q / 2, L0[1], L0[2] - pz * w0q / 2], [L0[0] + px * w0q / 2, L0[1], L0[2] + pz * w0q / 2], [L1[0] + px * w1q / 2, L1[1], L1[2] + pz * w1q / 2], [L1[0] - px * w1q / 2, L1[1], L1[2] - pz * w1q / 2], [pz * s, 0, -px * s]);
    }
  }
}

/** farbiger Lichtfleck auf dem Boden (additiv, drei Farbstreifen) */
function floorPatch(G: Loc, x: number, y: number, z: number, w: number, d: number, yaw: number, seed: number, k: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const P = (u: number, v: number): V3 => [x + u * c + v * s, y, z - u * s + v * c];
  for (let i = 0; i < 3; i++) {
    G.B.tint(PANES[(seed + i * 2) % PANES.length], k);
    const u0 = -w / 2 + (w * i) / 3, u1 = -w / 2 + (w * (i + 1)) / 3;
    G.quad('strahl', P(u0, -d / 2), P(u1, -d / 2), P(u1, d / 2), P(u0, d / 2), [0, 1, 0]);
  }
}

// ---------- Türme ----------

function tower(L: Loc, G: Loc, s: number): void {
  const { F, TX, TZ, TW } = KATH, B = L.B, tx = s * TX, tz = TZ;
  const [w1, w2, w3] = TW, h1 = F + 11.2, h2 = F + 17.4, h3 = F + 22.6;
  // Erdgeschoss mit Eckpilastern, Gurtgesims, Kranzgesims
  B.tint(STONE_O);
  L.box('koralle', tx, F, tz, w1, h1 - F, w1, 0, 1 | 2 | (s > 0 ? 4 : 8));
  B.tint(STONE_O, 1.06);
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) L.box('koralle', tx + cx * (w1 / 2 - 0.25), F, tz + cz * (w1 / 2 - 0.25), 0.8, h1 - F, 0.8, 0, 1 | 2);
  B.tint(STONE_D, 1.1);
  L.box('koralle', tx, F, tz, w1 + 0.4, 0.7, w1 + 0.4, 0, 1);
  B.tint(STONE_O, 1.12);
  L.box('koralle', tx, F + 5.8, tz, w1 + 0.3, 0.32, w1 + 0.3);
  L.box('koralle', tx, h1 - 0.2, tz, w1 + 0.8, 0.55, w1 + 0.8);
  // zweites Geschoss
  B.tint(STONE_O);
  L.box('koralle', tx, h1 + 0.35, tz, w2, h2 - h1 - 0.35, w2, 0, 1 | 2);
  B.tint(STONE_O, 1.06);
  for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) L.box('koralle', tx + cx * (w2 / 2 - 0.2), h1 + 0.35, tz + cz * (w2 / 2 - 0.2), 0.62, h2 - h1 - 0.35, 0.62, 0, 1 | 2);
  B.tint(STONE_O, 1.12);
  L.box('koralle', tx, h2 - 0.2, tz, w2 + 0.75, 0.55, w2 + 0.75);
  // schmale Rundbogenfenster (dunkel) in den beiden unteren Geschossen, außen und vorn
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2, fx = Math.sin(a), fz = -Math.cos(a);
    if (fx * s < -0.5) continue;
    for (const [w, y0, y1, hw] of [[w1, F + 7.0, F + 9.6, 0.45], [w2, F + 13.0, F + 15.6, 0.5]] as const) {
      const ox = tx + fx * (w / 2 + 0.02), oz = tz + fz * (w / 2 + 0.02), ux = -fz, uz = fx;
      B.tint(IRON);
      L.quad('glas', [ox - ux * hw, y0, oz - uz * hw], [ox + ux * hw, y0, oz + uz * hw], [ox + ux * hw, y1, oz + uz * hw], [ox - ux * hw, y1, oz - uz * hw], [fx, 0, fz]);
      for (let i = 0; i < 6; i++) { const t0 = Math.PI * (1 - i / 6), t1 = Math.PI * (1 - (i + 1) / 6); L.tri('glas', [ox, y1, oz], [ox + ux * hw * Math.cos(t0), y1 + hw * Math.sin(t0), oz + uz * hw * Math.cos(t0)], [ox + ux * hw * Math.cos(t1), y1 + hw * Math.sin(t1), oz + uz * hw * Math.cos(t1)], [fx, 0, fz]); }
      B.tint(STONE_O, 1.15);
      L.box('koralle', ox + fx * 0.08, y0 - 0.16, oz + fz * 0.08, Math.abs(ux) * (hw * 2 + 0.4) + Math.abs(fx) * 0.3, 0.16, Math.abs(uz) * (hw * 2 + 0.4) + Math.abs(fz) * 0.3);
    }
  }
  // Glockenstube: vier offene Rundbogen-Arkaden (Wand mit Dicke), Boden und Decke, dunkle Bronzeglocke am Joch
  const W3: WallOpts = { th: 0.55, out: 'koralle', tOut: STONE_O, inn: 'koralle', tInn: STONE_D, rx: tx, rz: tz, block: false };
  const hw3 = w3 / 2, corners: P2[] = [[tx - hw3, tz - hw3], [tx + hw3, tz - hw3], [tx + hw3, tz + hw3], [tx - hw3, tz + hw3]];
  for (let k = 0; k < 4; k++) {
    const a = corners[k], b = corners[(k + 1) % 4];
    thickWall(L, a[0], a[1], b[0], b[1], h2 + 0.35, h3, [{ u0: w3 / 2 - 0.95, u1: w3 / 2 + 0.95, v0: h2 + 0.95, v1: h2 + 4.4, arch: true }], W3);
  }
  B.tint(STONE_D);
  L.box('koralle', tx, h3 - 0.35, tz, w3 - 0.9, 0.12, w3 - 0.9, 0, 2);
  B.tint(STONE_O, 1.12);
  L.box('koralle', tx, h3, tz, w3 + 0.7, 0.5, w3 + 0.7);
  B.tint(DWOOD);
  L.box('holzKI', tx, h3 - 1.05, tz, w3 - 1.0, 0.22, 0.26);
  B.tint(BRONZE);
  revolve(L, 'gold', tx, tz, [[0.78, h3 - 2.95], [0.74, h3 - 2.85], [0.56, h3 - 2.55], [0.48, h3 - 2.05], [0.42, h3 - 1.55], [0.3, h3 - 1.25], [0.12, h3 - 1.12], [0.0, h3 - 1.1]], 12);
  B.tint(BRONZE, 0.6);
  revolve(L, 'gold', tx, tz, [[0.0, h3 - 2.95], [0.74, h3 - 2.95]], 12);
  // Kuppel: geschwungene Terrakotta-Haube mit dunklen Metallrippen, Laterne, Eisenkreuz
  const d0 = h3 + 0.5, prof: P2[] = [[hw3 + 0.1, d0], [hw3 + 0.04, d0 + 0.5], [hw3 - 0.2, d0 + 1.25], [hw3 - 0.62, d0 + 2.0], [0.95, d0 + 2.55], [0.45, d0 + 2.82]];
  B.tint(TERRA);
  revolve(L, 'terrakotta', tx, tz, prof, 16);
  B.tint(IRON, 1.4);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + Math.PI / 8; revolve(L, 'gold', tx, tz, prof.map(([r, y]) => [r + 0.05, y] as const), 1, false, a - 0.035, a + 0.035); }
  B.tint(STONE_O, 1.08);
  L.col('koralle', tx, d0 + 2.82, tz, 0.46, 0.4, 1.0, 8);
  B.tint(TERRA, 0.9);
  revolve(L, 'terrakotta', tx, tz, [[0.6, d0 + 3.82], [0.46, d0 + 4.1], [0.1, d0 + 4.42]], 8);
  B.tint(IRON);
  L.box('gold', tx, d0 + 4.35, tz, 0.08, 1.55, 0.08);
  L.box('gold', tx, d0 + 5.25, tz, 0.72, 0.08, 0.08);
  L.box('gold', tx, d0 + 5.25, tz, 0.08, 0.08, 0.72);
  void G;
  L.block(tx, tz, w1, w1, { camTop: h3 + 3 });
}

// ---------- Fassade ----------

function facade(L: Loc, G: Loc, out: HeroOut): void {
  const { F, NX, ZF, ZFI, HE } = KATH, B = L.B, zf = ZF;
  // Sockel, Geschoss-Gesims, Kranzgesims
  B.tint(STONE_D, 1.1);
  // 4.9.8a-Polish: Sockel nur links und rechts des Portals (er lief als 0,6 m hoher Steinbalken ohne Kollision quer durch den Torbogen)
  const PH = 1.8;
  for (const s of [-1, 1]) L.box('koralle', (s * (PH + NX)) / 2, F, zf - 0.15, NX - PH, 0.6, 0.3, 0, 1);
  B.tint(STONE_O, 1.12);
  L.box('koralle', 0, F + 7.4, zf - 0.3, 2 * NX, 0.45, 0.6);
  L.box('koralle', 0, F + HE - 0.1, zf - 0.35, 2 * NX + 0.5, 0.55, 0.9);
  // Pilaster an den Turmkanten
  B.tint(STONE_O, 1.05);
  for (const s of [-1, 1]) for (const [x, y0, y1] of [[5.7, F + 0.6, F + 7.4], [5.7, F + 7.85, F + HE - 0.1]] as const) L.box('koralle', s * x, y0, zf - 0.12, 0.7, y1 - y0, 0.24, 0, 1);
  // Portal: drei zurückspringende Rundbögen auf Gewänden (3,6 × 5,6 m lichte Öffnung)
  const yc = F + 3.8;
  for (let i = 0; i < 3; i++) {
    const ri = 1.8 + i * 0.36, ro = ri + 0.36, zc = zf - 0.11 - i * 0.22;
    B.tint(STONE_O, 1.1 - i * 0.03);
    archBand(L, 'koralle', 0, yc, zc, ri, ro, 0.22, 14, 1);
    for (const s of [-1, 1]) L.box('koralle', s * (ri + 0.18), F, zf - 0.11 * (i + 1), 0.36, yc - F, 0.22 * (i + 1), 0, 1);
  }
  // Säulenpaare auf Sockeln, Gebälk, gesprengter Giebel
  for (const s of [-1, 1]) {
    B.tint(STONE_D, 1.15);
    L.box('koralle', s * 3.25, F, zf - 0.55, 1.6, 0.75, 0.9, 0, 1);
    for (const x of [2.9, 3.6]) column(L, 'koralle', s * x, F + 0.75, zf - 0.55, 0.22, 4.4, STONE_O);
    B.tint(STONE_O, 1.12);
    L.box('koralle', s * 3.25, F + 5.15, zf - 0.5, 1.9, 0.62, 1.0);
    // gesprengter Giebel: steigendes Gesims von außen zur Mitte, dahinter ein Steinkeil
    const x0 = s * 4.2, x1 = s * 2.05, y0 = F + 5.77, y1 = F + 7.05, za = zf - 0.95, zb = zf - 0.05;
    L.quad('koralle', [x0, y0, za], [x1, y1, za], [x1, y1 + 0.32, za], [x0, y0 + 0.32, za], [0, 0, -1]);
    L.quad('koralle', [x0, y0 + 0.32, za], [x1, y1 + 0.32, za], [x1, y1 + 0.32, zb], [x0, y0 + 0.32, zb], [s * -0.5, 1, 0]);
    L.quad('koralle', [x0, y0, za], [x1, y1, za], [x1, y1, zb], [x0, y0, zb], [0, -1, 0]);
    L.quad('koralle', [x1, y1, za], [x1, y1, zb], [x1, y1 + 0.32, zb], [x1, y1 + 0.32, za], [-s, 0, 0]);
    B.tint(STONE_O, 0.98);
    L.tri('koralle', [x0, y0, za + 0.3], [x1, y0, za + 0.3], [x1, y1, za + 0.3], [0, 0, -1]);
    // Statuennische mit Engel (47): Pilaster, Muschelhaube, dunkle Rückwand
    const nx = s * 4.85;
    B.tint(COOL_D, 0.5);
    L.quad('koralle', [nx - 0.62, F + 0.75, zf - 0.02], [nx + 0.62, F + 0.75, zf - 0.02], [nx + 0.62, F + 4.0, zf - 0.02], [nx - 0.62, F + 4.0, zf - 0.02], [0, 0, -1]);
    flatArc(L, 'koralle', 'z', zf - 0.02, nx, F + 4.0, 0, 0.62, -1, 8);
    B.tint(STONE_O, 1.1);
    for (const e of [-1, 1]) L.box('koralle', nx + e * 0.74, F + 0.6, zf - 0.2, 0.24, 3.45, 0.4, 0, 1);
    flatArc(L, 'koralle', 'z', zf - 0.4, nx, F + 4.0, 0.62, 0.86, -1, 10);
    L.box('koralle', nx, F + 0.6, zf - 0.42, 1.3, 0.4, 0.84, 0, 1);
    L.prop(out.props, 'engel', nx, F + 1.0, zf - 0.45, Math.PI, 1.0);
  }
  // Mittelachse über dem Portal: kleiner Engel auf Konsole zwischen den Giebelstücken
  B.tint(STONE_O, 1.1);
  L.box('koralle', 0, F + 5.85, zf - 0.4, 1.4, 0.3, 0.8);
  L.prop(out.props, 'engel', 0, F + 6.15, zf - 0.38, Math.PI, 0.52);
  // Rosenfenster (46) im Obergeschoss: Modell außen und innen, Rahmen aus Pilastern und Segmentgiebel
  windowModel(L, out, 'rosette', 0, zf + 0.14, F + 8.35, 4.6, 0, -1);
  windowModel(L, out, 'rosette', 0, ZFI - 0.14, F + 8.35, 4.6, 0, 1, G);
  B.tint(STONE_O, 1.1);
  for (const s of [-1, 1]) L.box('koralle', s * 1.55, F + 7.85, zf - 0.2, 0.5, 5.6, 0.4, 0, 1);
  L.box('koralle', 0, F + 13.45, zf - 0.32, 3.7, 0.4, 0.64);
  flatArc(L, 'koralle', 'z', zf - 0.42, 0, F + 13.85, 1.35, 1.75, -1, 10, 0.25, Math.PI - 0.25);
  // geschweifter Volutengiebel (Statuennische, Steinkreuz)
  const y0 = F + HE + 0.45, half: P2[] = [];
  for (let i = 0; i <= 6; i++) { const x = 6.1 - (1.8 * i) / 6; half.push([x, 0.25 + 1.75 * (i / 6) ** 2]); }
  half.push([3.4, 2.0]);
  for (let i = 1; i <= 8; i++) { const x = 3.4 - (2.2 * i) / 8; half.push([x, 2.0 + 2.6 * Math.sin(((i / 8) * Math.PI) / 2)]); }
  half.push([0, 5.1]);
  const outline: P2[] = [...half.map(([x, y]) => [-x, y] as const), ...half.slice().reverse().slice(1).map(([x, y]) => [x, y] as const)];
  B.tint(STONE_O);
  for (let i = 0; i + 1 < outline.length; i++) {
    const [xa, ya] = outline[i], [xb, yb] = outline[i + 1];
    for (const [z, nz] of [[zf, -1], [ZFI, 1]] as const) L.quad('koralle', [xa, y0, z], [xb, y0, z], [xb, y0 + yb, z], [xa, y0 + ya, z], [0, 0, nz]);
    const ex = yb - ya, ey = -(xb - xa), el = Math.hypot(ex, ey) || 1;
    B.tint(STONE_O, 1.12);
    L.quad('koralle', [xa, y0 + ya, zf - 0.18], [xb, y0 + yb, zf - 0.18], [xb, y0 + yb, ZFI], [xa, y0 + ya, ZFI], [-ex / el, -ey / el, 0]);
    L.quad('koralle', [xa, y0 + ya - 0.22, zf - 0.18], [xb, y0 + yb - 0.22, zf - 0.18], [xb, y0 + yb, zf - 0.18], [xa, y0 + ya, zf - 0.18], [0, 0, -1]);
    B.tint(STONE_O);
  }
  // Voluten (Schnecken) als Scheiben mit Ring
  for (const s of [-1, 1]) {
    B.tint(STONE_O, 1.15);
    flatArc(L, 'koralle', 'z', zf - 0.2, s * 3.85, y0 + 2.0, 0.12, 0.52, -1, 16, 0, Math.PI * 2);
    B.tint(STONE_D, 0.9);
    flatArc(L, 'koralle', 'z', zf - 0.21, s * 3.85, y0 + 2.0, 0, 0.12, -1, 8, 0, Math.PI * 2);
  }
  // Nische mit Statue im Giebel
  B.tint(COOL_D, 0.45);
  L.quad('koralle', [-0.7, y0 + 0.5, zf - 0.03], [0.7, y0 + 0.5, zf - 0.03], [0.7, y0 + 3.0, zf - 0.03], [-0.7, y0 + 3.0, zf - 0.03], [0, 0, -1]);
  flatArc(L, 'koralle', 'z', zf - 0.03, 0, y0 + 3.0, 0, 0.7, -1, 8);
  B.tint(STONE_O, 1.12);
  for (const e of [-1, 1]) L.box('koralle', e * 0.82, y0 + 0.35, zf - 0.24, 0.24, 2.7, 0.42);
  flatArc(L, 'koralle', 'z', zf - 0.42, 0, y0 + 3.0, 0.7, 0.98, -1, 10);
  L.box('koralle', 0, y0 + 0.3, zf - 0.38, 1.25, 0.25, 0.7);
  L.prop(out.props, 'engel', 0, y0 + 0.55, zf - 0.36, Math.PI, 0.9);
  // Steinkreuz auf dem Scheitel
  B.tint(STONE_O, 1.15);
  L.box('koralle', 0, y0 + 5.0, zf - 0.5 + 0.5, 0.7, 0.35, 0.6);
  L.box('koralle', 0, y0 + 5.35, zf + 0.0, 0.26, 1.75, 0.26);
  L.box('koralle', 0, y0 + 6.35, zf + 0.0, 1.0, 0.26, 0.26);
  void G;
}

// ---------- Freitreppe, Platz ----------

function stairway(L: Loc, G: Loc, Hh: H, out: HeroOut): void {
  const { F } = KATH, B = L.B, z0 = -15.6, w = 9.0, run = 0.37, foot = (Hh(...L.W(0, -20)) - L.y), n = Math.max(4, Math.round((F - foot) / 0.18)), rise = (F - foot) / n;
  // Stufen (die unterste liegt eine Stufe über dem Platz), Böden je Tritt
  for (let k = 0; k < n - 1; k++) {
    const y = F - (k + 1) * rise, za = z0 - k * run, zb = za - run;
    B.tint(k % 2 ? STONE_O : [STONE_O[0] * 0.96, STONE_O[1] * 0.96, STONE_O[2] * 0.95]);
    L.box('koralle', 0, y - 1.6, (za + zb) / 2, w, 1.6, run, 0, 1);
    B.tint(STONE_D, 1.2);
    L.box('koralle', 0, y - 0.035, zb + 0.02, w, 0.035, 0.05, 0, 1);
    L.floor(-w / 2, zb, w / 2, za, y);
  }
  const zEnd = z0 - (n - 1) * run;
  // Balustrade: Sockel, Docken, Handlauf (steigend), Pfeiler mit Kandelabern oben und Feuerkörben unten
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.3);
    B.tint(STONE_O, 1.06);
    const yTop = F, yBot = foot, len = z0 - zEnd, slope = (yTop - yBot) / len, pitch = Math.atan(slope);
    // Treppenwange: steigende Mauer bis unter die Docken
    const ybL = yBot - 1.0;
    for (const e of [-1, 1]) L.quad('koralle', [x + e * 0.3, ybL, zEnd], [x + e * 0.3, ybL, z0], [x + e * 0.3, yTop, z0], [x + e * 0.3, yBot, zEnd], [e, 0, 0]);
    L.quad('koralle', [x - 0.3, yBot, zEnd], [x + 0.3, yBot, zEnd], [x + 0.3, yTop, z0], [x - 0.3, yTop, z0], [0, 1, -slope]);
    L.quad('koralle', [x - 0.3, ybL, zEnd], [x + 0.3, ybL, zEnd], [x + 0.3, yBot, zEnd], [x - 0.3, yBot, zEnd], [0, 0, -1]);
    for (let i = 1; i < 10; i++) {
      const z = z0 - (len * i) / 10, yb = yTop - slope * (z0 - z);
      B.tint(STONE_O, 1.12);
      L.col('koralle', x, yb, z, 0.09, 0.07, 0.72, 6);
    }
    L.box('koralle', x, (yTop + yBot) / 2 + 0.72, (z0 + zEnd) / 2, 0.42, 0.16, len / Math.cos(pitch), 0, 0, -pitch);
    L.block(x, (z0 + zEnd) / 2, 0.6, len, { camTop: F + 1.0 });
    // Pfeiler oben (mit eisernem Kandelaber und Kerzen) und unten (mit Feuerkorb)
    for (const [z, yb, top] of [[z0 - 0.05, yTop, true], [zEnd - 0.2, yBot, false]] as const) {
      B.tint(STONE_O, 1.1);
      L.box('koralle', x, yb - 0.4, z, 0.8, 1.55, 0.8, 0, 1);
      L.box('koralle', x, yb + 1.15, z, 0.95, 0.18, 0.95);
      L.block(x, z, 0.8, 0.8, { camTop: F + 1.5 });
      B.tint(IRON);
      if (top) {
        L.box('gold', x, yb + 1.33, z, 0.06, 0.9, 0.06);
        for (const e of [-1, 1]) L.box('gold', x + e * 0.2, yb + 2.0, z, 0.42, 0.04, 0.04);
        for (const e of [-1, 0, 1]) {
          B.tint([0.92, 0.88, 0.78]);
          L.box('kathPI', x + e * 0.38, yb + 2.04, z, 0.07, 0.24, 0.07);
          G.B.tint([1.7, 1.2, 0.5]);
          G.box('licht', x + e * 0.38, yb + 2.3, z, 0.04, 0.08, 0.04);
          B.tint(IRON);
        }
        L.glow('lamp', x, yb + 2.45, z, 0.26, yb, 2.2);
      } else {
        // Feuerkorb: Dreibein, Korb aus Eisenbändern, Glut
        for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; L.box('gold', x + Math.cos(a) * 0.18, yb + 1.33, z + Math.sin(a) * 0.18, 0.05, 0.55, 0.05); }
        revolve(L, 'gold', x, z, [[0.12, yb + 1.85], [0.38, yb + 2.05], [0.46, yb + 2.3]], 8);
        G.B.tint([1.9, 0.9, 0.3]);
        G.box('licht', x, yb + 1.95, z, 0.5, 0.18, 0.5);
        L.glow('fire', x, yb + 2.15, z, 0.62, yb, 3.2);
      }
    }
  }
  // Platz davor: freie Achse aus großen Steinplatten mit dunklen Randbändern bis zur Freitreppe von unten
  const lay = (x0: number, x1: number, za: number, zb: number, tint: RGB) => {
    // 3 × 3 Teilflächen: die Platte folgt dem Gelände auch über Knicke (sonst steht sie bis 11 cm über der Laufhöhe)
    const N = 3, V = (i: number, j: number): V3 => { const x = x0 + ((x1 - x0) * i) / N, z = za + ((zb - za) * j) / N; return [x, Hh(...L.W(x, z)) - L.y + 0.02, z]; };
    B.tint(tint);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) L.quad('koralle', V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1), [0, 1, 0]);
    // Laufboden auf Plattenhöhe: das Gelände hat hier Mulden von gut 10 cm unter der Platte (Fuß sänke sonst ein)
    let ys = 0;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) ys += V(i, j)[1];
    L.floor(Math.min(x0, x1), Math.min(za, zb), Math.max(x0, x1), Math.max(za, zb), ys / ((N + 1) * (N + 1)));
  };
  for (let i = 0; i < 6; i++) {
    const za = zEnd - 0.2 - i * 1.0, zb = za - 0.97;
    for (let j = 0; j < 3; j++) lay(-1.5 + j * 1.0, -0.52 + j * 1.0, zb, za, (i + j) % 2 ? [0.62, 0.58, 0.52] : [0.68, 0.64, 0.57]);
    for (const s of [-1, 1]) lay(s > 0 ? 1.55 : -1.85, s > 0 ? 1.85 : -1.55, zb, za, [0.36, 0.33, 0.3]);
  }
  void out;
}

// ---------- Kathedrale ----------

export function cathedral(L: Loc, G: Loc, Hh: H, out: HeroOut): void {
  const K = KATH, { F, NX, NI, AX, AI, ZF, ZFI, ZT, ZP, ZC, ZX, ZK, KC, HS, HE, HA, AC, HX } = K, B = L.B;
  // ----- Podest: Korallenstein-Sockel bis zum Gelände, Böden, Kanten-Hindernisse (nur von der Terrasse aus) -----
  B.tint(STONE_D);
  const podR = 6.95;
  L.box('koralle', 0, -2.6, (-15.6 + ZC + 0.6) / 2, 2 * (AX + 0.75), 2.6 + F, ZC + 0.6 + 15.6, 0, 1);
  L.box('koralle', 0, -2.6, (ZC + ZK) / 2, 2 * (NX + 0.85), 2.6 + F, ZK - ZC, 0, 1);
  L.col('koralle', 0, -2.6, ZK, podR, podR, 2.6 + F - 0.004, 10);
  for (let i = 0; i < 10; i++) { const a0 = (i / 10) * Math.PI * 2, a1 = ((i + 1) / 10) * Math.PI * 2; L.tri('koralle', [0, F - 0.004, ZK], [podR * Math.cos(a0), F - 0.004, ZK + podR * Math.sin(a0)], [podR * Math.cos(a1), F - 0.004, ZK + podR * Math.sin(a1)], [0, 1, 0]); }
  B.tint(STONE_O, 1.1);
  for (const s of [-1, 1]) L.box('koralle', s * (AX + 0.8), F - 0.22, (-15.6 + ZC + 0.6) / 2, 0.2, 0.22, ZC + 0.6 + 15.6, 0, 1);
  L.floor(-AX - 0.75, -15.6, AX + 0.75, ZC + 0.6, F);
  L.floor(-NX - 0.85, ZC, NX + 0.85, ZK, F);
  const apsePoly: [number, number][] = [];
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; apsePoly.push(L.W(podR * Math.cos(a), ZK + podR * Math.sin(a))); }
  addAnkerFloor(apsePoly, L.y + F);
  L.block(0, (-15.6 + ZC + 0.6) / 2, 2 * (AX + 0.75), ZC + 0.6 + 15.6, { top: F });
  L.block(0, (ZC + ZK) / 2, 2 * (NX + 0.85), ZK - ZC, { top: F });
  // 4.9.6e-Fix: Zehneck – Kreis bis zur Mitte der Seitenflächen (der Umkreis stand an jeder Seite 0,35 m als unsichtbare Wand vor dem Sockel)
  { const p = L.W(0, ZK); L.sink.blockers.push({ x: L.sink.ox + p[0], z: L.sink.oz + p[1], r: podR * Math.cos(Math.PI / 10) + 0.08, top: L.y + F }); }

  // ----- Wände -----
  const Wn: WallOpts = { th: NX - NI, out: 'koralle', tOut: STONE_O, inn: 'kathSI', tInn: COOL, glass: G, rx: 0, rz: -2 };
  const Wi: WallOpts = { ...Wn, out: 'kathSI', tOut: COOL };
  // Fassade (Portal 3,6 × 5,6 m), Rosenfenster-Öffnung darüber
  thickWall(L, -NX, ZF, NX, ZF, F, F + HE, [{ u0: NX - 1.8, u1: NX + 1.8, v0: F, v1: F + 5.6, arch: true }, { u0: NX - 0.92, u1: NX + 0.92, v0: F + 8.45, v1: F + 12.9, arch: true }], { ...Wn, th: ZFI - ZF });
  for (const s of [-1, 1]) {
    const x = s * NX;
    // Turmseite (volle Höhe), Arkade unten (zum Seitenschiff), Obergaden oben (Buntglas), Vierung (hohes Maßwerkfenster)
    thickWall(L, x, ZFI, x, ZT, F, F + HE, [], Wn);
    const bays: Open[] = [{ u0: 0.6, u1: 5.1, v0: F, v1: F + 8.25, arch: true }, { u0: 6.3, u1: 10.6, v0: F, v1: F + 8.25, arch: true }];
    thickWall(L, x, ZT, x, ZC, F, F + 10.0, bays, Wi);
    const cl = (u: number, k: number): Open => ({ u0: u - 0.7, u1: u + 0.7, v0: F + 10.5, v1: F + 13.4, arch: true, pane: PANES.slice(k % 3, (k % 3) + 3) });
    thickWall(L, x, ZT, x, ZC, F + 10.0, F + HE, [cl(2.85, 0), cl(8.45, 1)], { ...Wn, block: false });
    thickWall(L, x, ZC, x, ZK, F, F + HX, [{ u0: 5.5 - 1.1, u1: 5.5 + 1.1, v0: F + 6.4, v1: F + 12.6, arch: true, pane: PANES.slice(2, 5) }], { ...Wn, bare: true });
    windowModel(L, out, 'gotikfenster', s * (NI - 0.22), ZC + 5.5, F + 6.3, 6.4, -s, 0);
    // Seitenschiff: Außenwand mit zwei Maßwerkfenstern (42), Stirnwand zur Vierung, Front am Turm
    const ax = s * AX;
    thickWall(L, ax, ZT, ax, ZC, F, F + HA, [2.85, 8.45].map((u, k) => ({ u0: u - 0.8, u1: u + 0.8, v0: F + 2.3, v1: F + 6.5, arch: true, pane: PANES.slice((k + 2) % 4, ((k + 2) % 4) + 3) })), { ...Wn, th: AX - AI, bare: true, rz: -4 });
    for (const u of [2.85, 8.45]) windowModel(L, out, 'gotikfenster', s * (AI - 0.12), ZT + u, F + 2.2, 4.4, -s, 0);
    // 4.9.8a-Polish: die Stirnfläche am Arkadenpfeiler liegt im Innenraum (durch den letzten Arkadenbogen sichtbar): kühler Innenstein
    thickWall(L, x, ZC, ax, ZC, F, F + HA, [], { ...Wn, th: 0.8, rx: s * 8, rz: -4, cap: 'kathSI', tCap: COOL });
    B.tint(COOL);
    L.quad('kathSI', [x, F, ZT + 0.02], [ax - s * 0.8, F, ZT + 0.02], [ax - s * 0.8, F + AC, ZT + 0.02], [x, F + AC, ZT + 0.02], [0, 0, 1]);
  }
  // Apsis: halbes Zehneck, Rosenfenster (46) in den beiden Seitenfeldern
  const apseV: P2[] = [];
  for (let k = 0; k <= 5; k++) { const a = (k * Math.PI) / 5; apseV.push([NX * Math.cos(a), ZK + NX * Math.sin(a)]); }
  for (let k = 0; k < 5; k++) {
    const [ax, az] = apseV[k], [bx, bz] = apseV[k + 1], len = Math.hypot(bx - ax, bz - az), win = k === 0 || k === 4;
    thickWall(L, ax, az, bx, bz, F, F + HE, win ? [{ u0: len / 2 - 0.85, u1: len / 2 + 0.85, v0: F + 5.4, v1: F + 10.0, arch: true }] : [], { ...Wn, rz: ZK });
    if (win) {
      const am = ((k + 0.5) * Math.PI) / 5, mx = (ax + bx) / 2, mz = (az + bz) / 2, cm = Math.cos(am), sm = Math.sin(am);
      windowModel(L, out, 'rosette', mx - cm * 1.06, mz - sm * 1.06, F + 5.3, 4.8, -cm, -sm, G);
      windowModel(L, out, 'rosette', mx - cm * 0.14, mz - sm * 0.14, F + 5.3, 4.8, cm, sm);
    }
  }
  // Vierungsblock über den Dächern (Stirnseiten), Gesims
  B.tint(STONE_O);
  for (const [z, nz] of [[ZC, -1], [ZK, 1]] as const) L.quad('koralle', [-NX, F + HE - 0.5, z], [NX, F + HE - 0.5, z], [NX, F + HX, z], [-NX, F + HX, z], [0, 0, nz]);
  B.tint(STONE_O, 1.12);
  for (const s of [-1, 1]) { L.box('koralle', s * (NX + 0.05), F + HX - 0.1, (ZC + ZK) / 2, 0.8, 0.5, ZK - ZC + 0.8); L.box('koralle', 0, F + HX - 0.1, s < 0 ? ZC : ZK, 2 * NX + 0.8, 0.5, 0.8); }

  // ----- Strebepfeiler -----
  B.tint(STONE_O, 0.98);
  for (const s of [-1, 1]) {
    for (const z of [ZP, ZC - 0.2]) {
      L.box('koralle', s * (AX + 0.5), F, z, 1.0, 6.9, 1.1, 0, 1);
      L.box('koralle', s * (AX + 0.35), F + 6.9, z, 0.7, 0.9, 1.0, 0, 1, 0);
      L.box('koralle', s * (NX + 0.4), F + HA + 0.9, z, 0.8, HE - HA - 1.3, 1.0, 0, 1);
    }
    L.box('koralle', s * (NX + 0.45), F, ZK - 0.2, 0.9, HE - 1.0, 1.0, 0, 1);
  }
  for (let k = 1; k < 5; k++) { const a = (k * Math.PI) / 5, r = NX + 0.45; L.box('koralle', r * Math.cos(a), F, ZK + r * Math.sin(a), 1.0, HE - 1.4, 0.9, Math.PI / 2 - a, 1); }

  // ----- Dächer -----
  gableRoof(L, -NX, NX, ZFI - 0.3, ZC, F + HE, 4.6, 0.45, false, TILE, null, null, CORAL);
  for (const s of [-1, 1]) {
    const xo = s * (AX + 0.45), xi = s * (NX + 0.02), yo = F + HA - 0.08, yi = F + 10.0;
    B.tint(TILE, 0.95);
    L.quad('ziegel', [xo, yo, ZT - 0.2], [xo, yo, ZC + 0.45], [xi, yi, ZC + 0.45], [xi, yi, ZT - 0.2], [s * 0.25, 1, 0]);
    B.tint(STONE_O, 1.1);
    L.box('koralle', s * (AX + 0.1), F + HA - 0.32, (ZT + ZC) / 2, 0.75, 0.34, ZC - ZT + 0.4);
    // Regenrinne aus Metall mit Fallrohr
    B.tint(IRON, 2.4);
    L.box('gold', s * (AX + 0.55), F + HA - 0.36, (ZT + ZC) / 2, 0.16, 0.14, ZC - ZT + 0.6);
    L.box('gold', s * (AX + 0.58), F, ZT + 0.3, 0.11, HA - 0.36, 0.11);
  }
  // Apsis-Dach: halber Kegel bis an den Vierungsblock
  B.tint(TILE);
  const apex: V3 = [0, F + HE + 4.4, ZK];
  for (let k = 0; k < 5; k++) {
    const r = NX + 0.45, a0 = (k * Math.PI) / 5, a1 = ((k + 1) * Math.PI) / 5, am = (a0 + a1) / 2;
    L.tri('ziegel', [r * Math.cos(a0), F + HE - 0.25, ZK + r * Math.sin(a0)], [r * Math.cos(a1), F + HE - 0.25, ZK + r * Math.sin(a1)], apex, [Math.cos(am), 1.2, Math.sin(am)]);
    B.tint(STONE_O, 1.1);
    L.box('koralle', (NX + 0.12) * Math.cos(am), F + HE - 0.6, ZK + (NX + 0.12) * Math.sin(am), 0.6, 0.38, 2 * (NX + 0.4) * Math.sin(Math.PI / 10), Math.PI / 2 - am);
    B.tint(TILE);
  }

  // ----- Vierungskuppel außen: Tambour mit acht Fenstern, Grünspan-Kuppel mit Rippen, Laterne, Goldkreuz -----
  const dr = 5.5, dy0 = F + HX + 0.4, dy1 = dy0 + 3.6;
  for (let j = 0; j < 24; j++) {
    const t0 = (j / 24) * Math.PI * 2, t1 = ((j + 1) / 24) * Math.PI * 2, tm = (t0 + t1) / 2, cm = Math.cos(tm), sm = Math.sin(tm);
    const P = (r: number, t: number, y: number): V3 => [r * Math.cos(t), y, KC + r * Math.sin(t)];
    B.tint(STONE_O);
    if (j % 3 === 1) {
      L.quad('koralle', P(dr, t0, dy0), P(dr, t1, dy0), P(dr, t1, dy0 + 0.7), P(dr, t0, dy0 + 0.7), [cm, 0, sm]);
      L.quad('koralle', P(dr, t0, dy1 - 0.7), P(dr, t1, dy1 - 0.7), P(dr, t1, dy1), P(dr, t0, dy1), [cm, 0, sm]);
      B.tint(IRON);
      L.quad('glas', P(dr - 0.3, t0, dy0 + 0.7), P(dr - 0.3, t1, dy0 + 0.7), P(dr - 0.3, t1, dy1 - 0.7), P(dr - 0.3, t0, dy1 - 0.7), [cm, 0, sm]);
      B.tint(STONE_D);
      for (const [t, e] of [[t0, 1], [t1, -1]] as const) L.quad('koralle', P(dr, t, dy0 + 0.7), P(dr - 0.3, t, dy0 + 0.7), P(dr - 0.3, t, dy1 - 0.7), P(dr, t, dy1 - 0.7), [-Math.sin(t) * e, 0, Math.cos(t) * e]);
    } else L.quad('koralle', P(dr, t0, dy0), P(dr, t1, dy0), P(dr, t1, dy1), P(dr, t0, dy1), [cm, 0, sm]);
    if (j % 3 === 0) { B.tint(STONE_O, 1.1); L.box('koralle', (dr + 0.12) * Math.cos(t0), dy0, KC + (dr + 0.12) * Math.sin(t0), 0.42, dy1 - dy0, 0.32, Math.PI / 2 - t0); }
  }
  B.tint(STONE_O, 1.12);
  revolve(L, 'koralle', 0, KC, [[dr - 0.2, dy0 - 0.4], [dr + 0.35, dy0 - 0.4], [dr + 0.35, dy0], [dr - 0.1, dy0]], 24);
  revolve(L, 'koralle', 0, KC, [[dr - 0.1, dy1], [dr + 0.5, dy1], [dr + 0.5, dy1 + 0.4], [dr + 0.1, dy1 + 0.4]], 24);
  const cy = dy1 + 0.4, cupola: P2[] = [[5.65, cy], [5.52, cy + 0.9], [5.15, cy + 2.0], [4.45, cy + 3.2], [3.4, cy + 4.25], [2.05, cy + 5.05], [1.05, cy + 5.4]];
  B.tint(PATINA);
  revolve(L, 'patina', 0, KC, cupola, 24);
  B.tint(PATINA_D);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; revolve(L, 'patina', 0, KC, cupola.map(([r, y]) => [r + 0.08, y] as const), 1, false, a - 0.04, a + 0.04); }
  const ly0 = cy + 5.4;
  B.tint(STONE_O, 1.08);
  L.col('koralle', 0, ly0, KC, 1.02, 0.95, 2.1, 8);
  B.tint(IRON);
  for (let k = 0; k < 8; k++) { const a = ((k + 0.5) / 8) * Math.PI * 2; L.box('glas', 0.99 * Math.cos(a), ly0 + 0.5, KC + 0.99 * Math.sin(a), 0.32, 1.1, 0.04, Math.PI / 2 - a); }
  B.tint(STONE_O, 1.12);
  revolve(L, 'koralle', 0, KC, [[0.9, ly0 + 2.1], [1.22, ly0 + 2.1], [1.22, ly0 + 2.35], [1.0, ly0 + 2.35]], 12);
  B.tint(PATINA);
  revolve(L, 'patina', 0, KC, [[1.1, ly0 + 2.35], [0.92, ly0 + 2.8], [0.48, ly0 + 3.2], [0.1, ly0 + 3.42]], 12);
  B.tint(GOLD, 1.15);
  revolve(L, 'gold', 0, KC, [[0.05, ly0 + 3.4], [0.2, ly0 + 3.5], [0.22, ly0 + 3.65], [0.15, ly0 + 3.8], [0.0, ly0 + 3.86]], 10);
  L.box('gold', 0, ly0 + 3.82, KC, 0.13, 2.1, 0.13);
  L.box('gold', 0, ly0 + 5.1, KC, 1.05, 0.13, 0.13);

  // ----- Türme, Fassade, Freitreppe -----
  for (const s of [-1, 1]) tower(L, G, s);
  facade(L, G, out);
  stairway(L, G, Hh, out);
  interior(L, G, out);
  // Kamera: Decken (Seitenschiffe, Gewölbe, Kuppel)
  L.sink.ceilings.push({ poly: L.rect(-AX, ZT, -NX, ZC), y0: L.y + F + AC, y1: L.y + F + 11, room: true });
  L.sink.ceilings.push({ poly: L.rect(NX, ZT, AX, ZC), y0: L.y + F + AC, y1: L.y + F + 11, room: true });
  L.sink.ceilings.push({ poly: L.rect(-NX - 0.5, ZF - 0.5, NX + 0.5, ZX), y0: L.y + F + 16.6, y1: L.y + F + 22, room: true });
  L.sink.ceilings.push({ poly: L.rect(-NX, ZX, NX, ZK + NX), y0: L.y + F + 24.5, y1: L.y + F + 36, room: true });
  void ZP; void HS;
}

// ---------- Innenraum ----------

/**
 * 4.9.6e-Fix – geknüpfter Läufer nach dem Vorbild des Orientteppichs der Taverne (lokal, Mitte cx, Länge z0 … z1, halbe Breite a, Unterkante y):
 * dunkle Kante mit Rauten-Fries, rotes Feld, zwei Goldborten, Medaillons in Abständen mit Zwischenrauten, Eck-Rauten, Fransen, Seitenkanten.
 * Material `kathTeppichI`: Flor-Satz `gewebe` (Knoten, Abrash-Bänder, Fasern) als echte Oberfläche, die Farben kommen aus den Eckpunkten
 */
function runner(L: Loc, cx: number, z0: number, z1: number, a: number, y: number): void {
  const B = L.B, M = 'kathTeppichI', b = (z1 - z0) / 2, cz = (z0 + z1) / 2, len = z1 - z0;
  const R = (x0: number, za: number, x1: number, zb: number, yy: number, c: RGB) => { B.tint(c); L.quad(M, [cx + x0, yy, cz + za], [cx + x1, yy, cz + za], [cx + x1, yy, cz + zb], [cx + x0, yy, cz + zb], [0, 1, 0]); };
  const D = (x: number, z: number, rx: number, rz: number, yy: number, c: RGB) => { B.tint(c); L.quad(M, [cx + x, yy, cz + z - rz], [cx + x + rx, yy, cz + z], [cx + x, yy, cz + z + rz], [cx + x - rx, yy, cz + z], [0, 1, 0]); };
  const frame = (x: number, z: number, w: number, yy: number, c: RGB) => { R(-x, -z, x, -z + w, yy, c); R(-x, z - w, x, z, yy, c); R(-x, -z + w, -x + w, z - w, yy, c); R(x - w, -z + w, x, z - w, yy, c); };
  const DARK: RGB = [0.15, 0.03, 0.035], FIELD: RGB = [0.5, 0.05, 0.045], GOLD: RGB = [0.74, 0.52, 0.16], NAVY: RGB = [0.05, 0.09, 0.24], CREAM: RGB = [0.82, 0.72, 0.52];
  const y1 = y + 0.004, y2 = y + 0.008, y3 = y + 0.012, y4 = y + 0.016;
  R(-a, -b, a, b, y, DARK);
  // Seitenkanten des Flors (der Läufer liegt 2 cm über den Platten)
  B.tint(DARK);
  for (const s of [-1, 1]) L.quad(M, [cx + s * a, y - 0.012, cz - b], [cx + s * a, y - 0.012, cz + b], [cx + s * a, y, cz + b], [cx + s * a, y, cz - b], [s, 0, 0]);
  for (const s of [-1, 1]) L.quad(M, [cx - a, y - 0.012, cz + s * b], [cx + a, y - 0.012, cz + s * b], [cx + a, y, cz + s * b], [cx - a, y, cz + s * b], [0, 0, s]);
  R(-a + 0.15, -b + 0.15, a - 0.15, b - 0.15, y1, FIELD);
  frame(a - 0.11, b - 0.11, 0.035, y2, GOLD);
  frame(a - 0.2, b - 0.2, 0.022, y2, GOLD);
  for (let z = -b + 0.22; z <= b - 0.21; z += 0.19) for (const s of [-1, 1]) D(s * (a - 0.055), z, 0.03, 0.045, y2, CREAM);
  const nm = Math.max(1, Math.round(len / 2.6)), st = len / nm;
  for (let k = 0; k < nm; k++) {
    const z = -b + st * (k + 0.5);
    D(0, z, a * 0.62, a * 0.95, y2, GOLD);
    D(0, z, a * 0.5, a * 0.78, y3, NAVY);
    D(0, z, a * 0.3, a * 0.48, y4, FIELD);
    D(0, z, a * 0.12, a * 0.2, y4 + 0.004, GOLD);
    if (k < nm - 1) {
      D(0, z + st / 2, 0.09, 0.14, y2, CREAM);
      for (const s of [-1, 1]) { D(s * a * 0.4, z + st / 2, 0.07, 0.1, y2, NAVY); D(s * a * 0.4, z + st / 2, 0.03, 0.045, y3, GOLD); }
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { D(sx * (a - 0.34), sz * (b - 0.4), 0.11, 0.15, y2, NAVY); D(sx * (a - 0.34), sz * (b - 0.4), 0.05, 0.07, y3, GOLD); }
  // Fransen an den Stirnseiten
  for (const s of [-1, 1]) for (let x = -a + 0.03; x < a - 0.02; x += 0.05) R(x, s > 0 ? b : -b - 0.08, x + 0.022, s > 0 ? b + 0.08 : -b, y - 0.002, CREAM);
}

function interior(L: Loc, G: Loc, out: HeroOut): void {
  const { F, NX, NI, AX, AI, ZFI, ZT, ZP, ZC, ZX, ZK, KC, HS, HE, AC } = KATH, B = L.B;
  // ----- Boden: polierter Marmor im Schachmuster (2K-Satz `marmor`: Maserung, Kratzer, matte Laufspuren), roter Läufer -----
  // 4.9.6e-Fix: jede Platte mit echter Fuge (6 mm, Mörtelbett 3 mm tiefer) und 12-mm-Fase rundum – die Kanten fangen das Licht wie poliert
  const tile = 1.225, gap = 0.006, bev = 0.012, yT = F + 0.012, yE = F + 0.0095;
  const floorRect = (x0: number, x1: number, z0: number, z1: number) => {
    B.tint([0.15, 0.145, 0.135]);
    L.quad('marmorI', [x0, F + 0.008, z0], [x1, F + 0.008, z0], [x1, F + 0.008, z1], [x0, F + 0.008, z1], [0, 1, 0]);
    for (let x = x0; x < x1 - 0.01; x += tile) for (let z = z0; z < z1 - 0.01; z += tile) {
      const xa = Math.min(x + tile, x1), za = Math.min(z + tile, z1), i = Math.round((x - x0) / tile), j = Math.round((z - z0) / tile), k = (((i * 7 + j * 13) % 5) - 2) * 0.025;
      B.tint((i + j) % 2 ? [0.075 + k * 0.5, 0.07 + k * 0.5, 0.072 + k * 0.5] : [0.33 + k, 0.31 + k, 0.28 + k]);
      const a = x + gap / 2, b = xa - gap / 2, c = z + gap / 2, d = za - gap / 2;
      L.quad('marmorI', [a + bev, yT, c + bev], [b - bev, yT, c + bev], [b - bev, yT, d - bev], [a + bev, yT, d - bev], [0, 1, 0]);
      L.quad('marmorI', [a, yE, c], [b, yE, c], [b - bev, yT, c + bev], [a + bev, yT, c + bev], [0, 1, 0]);
      L.quad('marmorI', [b - bev, yT, d - bev], [b, yE, d], [a, yE, d], [a + bev, yT, d - bev], [0, 1, 0]);
      L.quad('marmorI', [a, yE, c], [a + bev, yT, c + bev], [a + bev, yT, d - bev], [a, yE, d], [0, 1, 0]);
      L.quad('marmorI', [b - bev, yT, c + bev], [b, yE, c], [b, yE, d], [b - bev, yT, d - bev], [0, 1, 0]);
    }
  };
  floorRect(-NI, NI, ZFI, 8.4);
  for (const s of [-1, 1]) floorRect(s < 0 ? -AI : NI, s < 0 ? -NI : AI, ZT, ZC);
  runner(L, 0, ZFI + 0.3, 8.4, 0.75, F + 0.016);
  L.floor(-AI, ZFI, AI, ZC, F);
  L.floor(-NI, ZC, NI, 8.4, F);
  // Altarstufen (drei Tritte) in der Vierung, oben in die Apsis (halbes Zehneck innen)
  const apIn: P2[] = [];
  for (let k = 0; k <= 5; k++) { const a = (k * Math.PI) / 5; apIn.push([4.84 * Math.cos(a), ZK + 4.84 * Math.sin(a)]); }
  for (let k = 0; k < 3; k++) {
    const z = 8.4 + k * 0.4, y = F + (k + 1) * 0.18;
    B.tint([0.56 - k * 0.02, 0.53 - k * 0.02, 0.49 - k * 0.02]);
    L.box('marmorI', 0, F, (z + ZK) / 2, 2 * NI, y - F, ZK - z, 0, 1 | 32);
    L.floor(-NI, z, NI, ZK, y);
  }
  B.tint([0.52, 0.49, 0.45]);
  for (let k = 0; k < 5; k++) L.tri('marmorI', [0, F + 0.54, ZK], [apIn[k][0], F + 0.54, apIn[k][1]], [apIn[k + 1][0], F + 0.54, apIn[k + 1][1]], [0, 1, 0]);
  addAnkerFloor(apIn.map(([x, z]) => L.W(x, z)), L.y + F + 0.54);
  runner(L, 0, 9.2, 11.9, 0.75, F + 0.544);
  // ----- Pilaster, Kapitelle, Gebälk am Mittelschiff -----
  for (const s of [-1, 1]) {
    const x = s * (NI - 0.14);
    for (const z of [ZT, ZP, ZX - 0.35]) {
      B.tint(COOL, 1.05);
      L.box('kathSI', x, F, z, 0.32, 0.55, 1.25, 0, 1);
      L.box('kathSI', x, F + 0.55, z, 0.26, HS - 0.6 - 0.55, 0.95, 0, 1 | 2);
      B.tint(GOLD_D);
      L.box('goldI', x, F + HS - 1.0, z, 0.36, 0.14, 1.15);
      B.tint(COOL, 1.12);
      L.box('kathSI', x, F + HS - 0.86, z, 0.4, 0.3, 1.25);
      L.block(x - s * 0.02, z, 0.36, 1.25, { camTop: F + HS });
    }
    // Arkaden-Kämpfer und Bogenkranz zur Mittelschiffseite
    for (const [z0, z1] of [[ZT + 0.6, ZP - 0.6], [ZP + 0.6, ZC - 0.6]] as const) {
      B.tint(COOL, 1.1);
      flatArc(L, 'kathSI', 'x', s * (NI - 0.02), (z0 + z1) / 2, F + 6.0, (z1 - z0) / 2, (z1 - z0) / 2 + 0.32, -s, 12);
      for (const z of [z0, z1]) L.box('kathSI', s * (NI - 0.05), F + 5.8, z, 0.14, 0.2, 0.5);
    }
    // Gebälk unter dem Gewölbe (umlaufend am Mittelschiff), Goldfries
    B.tint(COOL, 1.12);
    L.box('kathSI', s * (NI - 0.2), F + HS - 0.56, (ZFI + ZX) / 2, 0.4, 0.56, ZX - ZFI);
    B.tint(GOLD_D);
    L.box('goldI', s * (NI - 0.405), F + HS - 0.42, (ZFI + ZX) / 2, 0.02, 0.12, ZX - ZFI);
  }
  // ----- Tonnengewölbe über dem Mittelschiff, Gurtbögen alle 5,5 – 5,7 m -----
  const yS = F + HS, n = 16;
  B.tint(VAULT);
  for (let i = 0; i < n; i++) {
    const t0 = (Math.PI * i) / n, t1 = (Math.PI * (i + 1)) / n, tm = (t0 + t1) / 2;
    const P = (t: number, z: number): V3 => [NI * Math.cos(t), yS + NI * Math.sin(t), z];
    L.quad('kathPI', P(t0, ZFI), P(t1, ZFI), P(t1, ZX), P(t0, ZX), [-Math.cos(tm), -Math.sin(tm), 0]);
  }
  for (const z of [ZFI + 0.45, ZT, ZP, ZX - 0.35]) { B.tint(COOL, 1.06); archBand(L, 'kathSI', 0, yS, z, NI - 0.42, NI, 0.95, 16); }
  // Gewölbe-Stirn an der Fassade
  B.tint(VAULT, 0.92);
  flatArc(L, 'kathPI', 'z', ZFI + 0.01, 0, yS, 0, NI, 1, 16);
  // ----- Seitenschiffe: flache Kassettendecke mit Balken (dunkel, kühl) -----
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -AI : NX, x1 = s < 0 ? -NX : AI;
    B.tint(COOL_D);
    L.quad('kathPI', [x0, F + AC, ZT], [x1, F + AC, ZT], [x1, F + AC, ZC - 0.8], [x0, F + AC, ZC - 0.8], [0, -1, 0]);
    B.tint(DWOOD, 1.2);
    for (let z = ZT + 0.7; z < ZC - 0.8; z += 1.4) L.box('holzKI', (x0 + x1) / 2, F + AC - 0.26, z, x1 - x0, 0.26, 0.22);
  }
  // ----- Vierung: Gurtbögen, Blendbögen, Pendentifs, Tambour mit goldenem Licht, Innenkuppel mit Rippen -----
  B.tint(COOL, 1.1);
  archBand(L, 'kathSI', 0, yS, ZK - 0.3, NI - 0.42, NI, 0.9, 16);
  for (const s of [-1, 1]) flatArc(L, 'kathSI', 'x', s * (NI - 0.03), KC, yS, NI - 0.45, NI - 0.02, -s, 16);
  // Pendentifs: Kugelfläche über dem Vierungsquadrat (Radius = halbe Diagonale), nur außerhalb des Kuppelrings
  const R2 = 2 * NI * NI, ring = yS + NI, gn = 14, cell = (2 * NI) / gn;
  B.tint(VAULT, 0.96);
  for (let i = 0; i < gn; i++) for (let j = 0; j < gn; j++) {
    const xa = -NI + i * cell, xb = xa + cell, za = -NI + j * cell, zb = za + cell;
    if (Math.max(Math.hypot(xa, za), Math.hypot(xb, za), Math.hypot(xb, zb), Math.hypot(xa, zb)) <= NI + 0.01) continue;
    const Y = (x: number, z: number) => Math.min(ring, yS + Math.sqrt(Math.max(0, R2 - x * x - z * z)));
    const xm = (xa + xb) / 2, zm = (za + zb) / 2;
    L.quad('kathPI', [xa, Y(xa, za), KC + za], [xb, Y(xb, za), KC + za], [xb, Y(xb, zb), KC + zb], [xa, Y(xa, zb), KC + zb], [-xm, -(Y(xm, zm) - yS), -zm]);
  }
  // Kranzgesims am Kuppelring, Tambour innen (acht leuchtende Fenster), Innenkuppel
  B.tint(COOL, 1.15);
  revolve(L, 'kathSI', 0, KC, [[NI + 0.05, ring], [NI - 0.42, ring], [NI - 0.42, ring + 0.36], [NI + 0.05, ring + 0.36]], 24, true);
  const dt = ring + 0.36, db = dt + 3.4;
  for (let j = 0; j < 24; j++) {
    const t0 = (j / 24) * Math.PI * 2, t1 = ((j + 1) / 24) * Math.PI * 2, tm = (t0 + t1) / 2;
    const P = (r: number, t: number, y: number): V3 => [r * Math.cos(t), y, KC + r * Math.sin(t)];
    B.tint(VAULT, 0.9);
    if (j % 3 === 1) {
      L.quad('kathPI', P(NI, t0, dt), P(NI, t1, dt), P(NI, t1, dt + 0.5), P(NI, t0, dt + 0.5), [-Math.cos(tm), 0, -Math.sin(tm)]);
      L.quad('kathPI', P(NI, t0, db - 0.45), P(NI, t1, db - 0.45), P(NI, t1, db), P(NI, t0, db), [-Math.cos(tm), 0, -Math.sin(tm)]);
      for (const [t, e] of [[t0, 1], [t1, -1]] as const) L.quad('kathPI', P(NI, t, dt + 0.5), P(NI + 0.35, t, dt + 0.5), P(NI + 0.35, t, db - 0.45), P(NI, t, db - 0.45), [-Math.sin(t) * e, 0, Math.cos(t) * e]);
      G.B.tint(SKYGOLD);
      G.quad('licht', P(NI + 0.35, t0, dt + 0.5), P(NI + 0.35, t1, dt + 0.5), P(NI + 0.35, t1, db - 0.45), P(NI + 0.35, t0, db - 0.45), [-Math.cos(tm), 0, -Math.sin(tm)]);
    } else L.quad('kathPI', P(NI, t0, dt), P(NI, t1, dt), P(NI, t1, db), P(NI, t0, db), [-Math.cos(tm), 0, -Math.sin(tm)]);
  }
  B.tint(COOL, 1.15);
  revolve(L, 'kathSI', 0, KC, [[NI + 0.05, db], [NI - 0.35, db], [NI - 0.35, db + 0.32], [NI + 0.05, db + 0.32]], 24, true);
  const dome: P2[] = [];
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2 - 0.17); dome.push([NI * Math.cos(t), db + 0.32 + NI * Math.sin(t)]); }
  B.tint(VAULT, 0.95);
  revolve(L, 'kathPI', 0, KC, dome, 24, true);
  B.tint(GOLD_D);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; revolve(L, 'goldI', 0, KC, dome.map(([r, y]) => [r - 0.06, y] as const), 1, true, a - 0.05, a + 0.05); }
  // Laterne: Himmelslicht im Auge der Kuppel
  const eye = dome[dome.length - 1];
  G.B.tint([1.6, 1.42, 1.05]);
  revolve(G, 'licht', 0, KC, [[0, eye[1] + 0.6], [eye[0], eye[1] + 0.6]], 12);
  // ----- Apsis: Halbkuppel mit Rippen -----
  const half: P2[] = [];
  for (let i = 0; i <= 8; i++) { const t = (i / 8) * (Math.PI / 2); half.push([NI * Math.cos(t), yS + NI * Math.sin(t)]); }
  B.tint(VAULT, 0.9);
  revolve(L, 'kathPI', 0, ZK, half, 12, true, 0, Math.PI);
  B.tint(GOLD_D);
  for (let k = 1; k < 5; k++) { const a = (k * Math.PI) / 5; revolve(L, 'goldI', 0, ZK, half.map(([r, y]) => [r - 0.06, y] as const), 1, true, a - 0.05, a + 0.05); }
  // ----- Hochaltar, Retabel (≈ 9,7 m, dunkles Holz mit Altgold), Engel, Kelch, Kerzen, Lesepult -----
  const yd = F + 0.54, za = 12.55;
  B.tint([0.62, 0.58, 0.53]);
  L.box('marmorI', 0, yd, za, 3.0, 1.05, 1.1);
  L.box('marmorI', 0, yd + 1.05, za, 3.3, 0.09, 1.3);
  B.tint(GOLD);
  L.box('goldI', 0, yd + 0.12, za - 0.56, 2.4, 0.78, 0.03);
  B.tint([0.92, 0.9, 0.85]);
  L.box('kathPI', 0, yd + 1.14, za, 3.4, 0.02, 1.0);
  L.block(0, za, 3.3, 1.3, { low: 1.6 });
  L.prop(out.props, 'kelch', 0.0, yd + 1.16, za - 0.1, 0, 1);
  const candle = (x: number, yb: number, z: number, h: number) => {
    B.tint(GOLD);
    L.box('goldI', x, yb, z, 0.15, 0.05, 0.15);
    L.box('goldI', x, yb + 0.05, z, 0.045, h, 0.045);
    B.tint([0.94, 0.92, 0.84]);
    L.box('kathPI', x, yb + 0.05 + h, z, 0.055, 0.22, 0.055);
    G.B.tint([1.7, 1.2, 0.5]);
    G.box('licht', x, yb + 0.29 + h, z, 0.035, 0.07, 0.035);
  };
  for (const x of [-1.25, -0.8, 0.8, 1.25]) candle(x, yd + 1.16, za + 0.2, 0.35 + (Math.abs(x) > 1 ? 0 : 0.15));
  for (const s of [-1, 1]) L.glow('lamp', s * 1.0, yd + 1.9, za + 0.2, 0.22, 0.54, 2.4);
  const zr = 15.05, rd = 0.7;
  B.tint(DWOOD);
  L.box('holzKI', 0, yd, zr + rd / 2, 5.4, 1.2, rd);
  L.box('holzKI', 0, yd + 1.2, zr + rd / 2 + 0.15, 5.4, 4.2, rd - 0.3);
  L.box('holzKI', 0, yd + 5.4, zr + rd / 2, 5.7, 0.6, rd);
  L.box('holzKI', 0, yd + 6.0, zr + rd / 2 + 0.15, 3.8, 2.8, rd - 0.3);
  L.box('holzKI', 0, yd + 8.8, zr + rd / 2, 4.1, 0.5, rd);
  B.tint(GOLD);
  for (const y of [yd + 1.12, yd + 5.38, yd + 5.92, yd + 8.78, yd + 9.28]) L.box('goldI', 0, y, zr - 0.02, y > yd + 8 ? 4.15 : y > yd + 5.5 && y < yd + 6 ? 5.75 : 5.45, 0.08, 0.06);
  // Säulen (vergoldet) und Nischen: unten vier Säulen mit zwei Engeln (47), oben zwei Säulen; Mitte: Strahlenkranz (Gloriole) mit Kreuz
  for (const x of [-2.35, -1.0, 1.0, 2.35]) column(L, 'goldI', x, yd + 1.2, zr - 0.05, 0.17, 4.2, GOLD);
  for (const x of [-1.35, 1.35]) column(L, 'goldI', x, yd + 6.0, zr - 0.05, 0.15, 2.8, GOLD);
  for (const s of [-1, 1]) {
    B.tint([0.06, 0.05, 0.05]);
    L.quad('holzKI', [s * 1.25, yd + 1.5, zr + 0.13], [s * 2.1, yd + 1.5, zr + 0.13], [s * 2.1, yd + 4.6, zr + 0.13], [s * 1.25, yd + 4.6, zr + 0.13], [0, 0, -1]);
    B.tint(GOLD_D, 1.2);
    flatArc(L, 'goldI', 'z', zr + 0.1, s * 1.675, yd + 4.6, 0.42, 0.52, -1, 8);
    L.prop(out.props, 'engel', s * 1.675, yd + 1.5, zr - 0.12, Math.PI + s * 0.12, 0.62);
    B.tint(GOLD);
    flatArc(L, 'goldI', 'z', zr - 0.02, s * 2.25, yd + 6.6, 0.12, 0.42, -1, 12, 0, Math.PI * 2);
  }
  B.tint([0.05, 0.04, 0.04]);
  L.quad('holzKI', [-0.75, yd + 1.5, zr + 0.13], [0.75, yd + 1.5, zr + 0.13], [0.75, yd + 4.5, zr + 0.13], [-0.75, yd + 4.5, zr + 0.13], [0, 0, -1]);
  B.tint(GOLD);
  flatArc(L, 'goldI', 'z', zr + 0.1, 0, yd + 4.5, 0.66, 0.78, -1, 10);
  L.box('goldI', 0, yd + 1.7, zr + 0.02, 0.12, 2.5, 0.08);
  L.box('goldI', 0, yd + 3.45, zr + 0.02, 1.0, 0.12, 0.08);
  // Gloriole im Obergeschoss: Scheibe, 24 Strahlen, warmer Schein dahinter
  const gy = yd + 7.4, gz = zr - 0.06;
  B.tint(GOLD, 1.12);
  flatArc(L, 'goldI', 'z', gz, 0, gy, 0, 0.36, -1, 16, 0, Math.PI * 2);
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, l = k % 2 ? 0.95 : 1.3;
    L.quad('goldI', [Math.cos(a - 0.05) * 0.38, gy + Math.sin(a - 0.05) * 0.38, gz], [Math.cos(a) * l, gy + Math.sin(a) * l, gz], [Math.cos(a) * l, gy + Math.sin(a) * l, gz], [Math.cos(a + 0.05) * 0.38, gy + Math.sin(a + 0.05) * 0.38, gz], [0, 0, -1]);
  }
  G.B.tint([1.45, 1.05, 0.45]);
  flatArc(G, 'licht', 'z', gz + 0.06, 0, gy, 0, 0.62, -1, 12, 0, Math.PI * 2);
  // Bekrönung: gesprengter Giebel in Gold, Kreuz
  B.tint(GOLD);
  for (const s of [-1, 1]) L.quad('goldI', [s * 2.0, yd + 9.3, zr - 0.04], [s * 0.6, yd + 9.85, zr - 0.04], [s * 0.6, yd + 10.05, zr - 0.04], [s * 2.0, yd + 9.5, zr - 0.04], [0, 0, -1]);
  L.box('goldI', 0, yd + 9.3, zr + 0.1, 0.12, 1.1, 0.1);
  L.box('goldI', 0, yd + 9.95, zr + 0.1, 0.55, 0.12, 0.1);
  L.block(0, zr + rd / 2, 5.7, rd + 0.2, { camTop: F + 10.5 });
  L.glow('lamp', 0, gy, zr - 0.5, 0.5, 0.54, 3.0);
  // Leuchter auf den Altarstufen (Kerzengruppen, 44), Lesepult (48)
  for (const s of [-1, 1]) { L.prop(out.props, 'kerzen', s * 3.6, F + 0.54, 10.0, s * 0.5, 1.15); L.glow('lamp', s * 3.6, F + 1.1, 10.0, 0.22, 0.54, 2.0); }
  L.prop(out.props, 'lesepult', -3.3, F, 7.5, Math.PI + 0.35, 1);
  L.round(-3.3, 7.5, 0.5, 1.4);
  // ----- Kirchenbänke (49): Mittelgang 5,1 m, Sitz zum Altar -----
  const bs = 0.68, [kbw, kbd] = HARBOR_DIMS.kirchenbank;
  for (const s of [-1, 1]) for (let k = 0; k < 8; k++) {
    const z = -8.4 + k * 1.25, x = s * 3.72;
    L.prop(out.props, 'kirchenbank', x, F, z, ((k * 7) % 3 - 1) * 0.006, bs);
    L.block(x, z, kbw * bs, kbd * bs, { low: 1.05 });
  }
  // ----- Kronleuchter (32) an langen Ketten, Banner (35) an den Pfeilern -----
  const [, , ch] = HARBOR_DIMS.kronleuchter, cs = 1.7;
  for (const [z, yb, top] of [[-11.35, F + 6.8, yS + NI], [-6.65, F + 6.8, yS + NI], [-1.05, F + 6.8, yS + NI], [KC, F + 9.2, db + 0.32 + NI * Math.sin(Math.PI / 2 - 0.17)]] as const) {
    L.prop(out.props, 'kronleuchter', 0, yb, z, z * 0.3, cs);
    B.tint(IRON, 1.6);
    L.box('goldI', 0, yb + ch * cs - 0.08, z, 0.05, top - (yb + ch * cs - 0.08), 0.05);
    L.glow('lamp', 0, yb + ch * cs * 0.45, z, 0.55, F, 4.0);
  }
  for (const s of [-1, 1]) for (const z of [ZT, ZP]) L.prop(out.props, 'banner', s * (NI - 0.45), F + 4.4, z, -s * Math.PI / 2, 1.2);
  // ----- Seitenschiffe: Seitenaltäre, Beichtstühle, Sakristei-Nische mit Bücherregal (38) -----
  for (const s of [-1, 1]) {
    const xw = s * AI;
    // Seitenaltar unter dem ersten Fenster
    B.tint([0.55, 0.52, 0.48]);
    L.box('marmorI', xw - s * 0.45, F, -6.65, 0.85, 1.05, 1.7);
    B.tint(GOLD_D, 1.2);
    L.box('goldI', xw - s * 0.88, F + 0.15, -6.65, 0.03, 0.72, 1.3);
    L.prop(out.props, 'kerzen', xw - s * 0.45, F + 1.05, -6.3, 0.3 * s, 0.8);
    L.glow('lamp', xw - s * 0.45, F + 1.5, -6.3, 0.18, F, 1.8);
    L.block(xw - s * 0.45, -6.65, 0.85, 1.7, { low: 1.1 });
    // Beichtstuhl an der Pfeiler-Achse: dunkles Holz, drei Felder mit Rundbogen, rote Vorhänge
    const bx = xw - s * 0.55, bz = ZP;
    B.tint(DWOOD);
    L.box('holzKI', bx, F, bz, 1.1, 2.55, 2.5);
    L.box('holzKI', bx - s * 0.05, F + 2.55, bz, 1.25, 0.22, 2.7);
    for (const e of [-1, 0, 1]) {
      const fz = bz + e * 0.8, fx = bx - s * 0.56;
      B.tint(e === 0 ? DWOOD : [0.32, 0.04, 0.05], e === 0 ? 0.7 : 1);
      L.quad(e === 0 ? 'holzKI' : 'kathPI', [fx, F + 0.12, fz - 0.32], [fx, F + 0.12, fz + 0.32], [fx, F + 1.95, fz + 0.32], [fx, F + 1.95, fz - 0.32], [-s, 0, 0]);
      B.tint(GOLD_D);
      flatArc(L, 'goldI', 'x', fx - s * 0.01, fz, F + 1.95, 0.3, 0.36, -s, 6);
    }
    L.block(bx, bz, 1.1, 2.5, { camTop: F + 2.8 });
    // zweite Kerzengruppe am zweiten Joch (Votivkerzen)
    L.prop(out.props, 'kerzen', xw - s * 0.4, F, -1.05, 0.7 * s, 0.9);
    L.glow('lamp', xw - s * 0.4, F + 0.5, -1.05, 0.18, F, 1.6);
    L.round(xw - s * 0.4, -1.05, 0.35, 0.6);
  }
  // Sakristei-Nische (rechts, Stirnwand des Seitenschiffs): Bücherregal im Rundbogen
  {
    const z = ZC - 0.8, [bw, bd] = HARBOR_DIMS.buecherregal;
    B.tint(COOL, 1.1);
    for (const e of [-1, 1]) L.box('kathSI', 8.3 + e * 1.2, F, z - 0.15, 0.3, 2.8, 0.3, 0, 1);
    flatArc(L, 'kathSI', 'z', z - 0.31, 8.3, F + 2.8, 1.05, 1.35, -1, 10);
    L.prop(out.props, 'buecherregal', 8.3, F, z - bd / 2 - 0.02, Math.PI, 1);
    L.block(8.3, z - bd / 2, bw, bd, { camTop: F + 2.3 });
    // links: Seitenaltar mit Altarbild (Goldrahmen, dunkle Leinwand)
    B.tint([0.55, 0.52, 0.48]);
    L.box('marmorI', -8.3, F, z - 0.45, 1.8, 1.05, 0.8);
    L.block(-8.3, z - 0.45, 1.8, 0.8, { low: 1.1 });
    B.tint(GOLD);
    L.box('goldI', -8.3, F + 1.7, z - 0.05, 1.9, 2.5, 0.08);
    B.tint([0.1, 0.06, 0.05]);
    L.quad('kathPI', [-9.1, F + 1.85, z - 0.1], [-7.5, F + 1.85, z - 0.1], [-7.5, F + 4.05, z - 0.1], [-9.1, F + 4.05, z - 0.1], [0, 0, -1]);
    L.prop(out.props, 'kerzen', -8.3, F + 1.05, z - 0.45, 0.2, 0.75);
    L.glow('lamp', -8.3, F + 1.5, z - 0.45, 0.18, F, 1.8);
  }
  // ----- Licht: goldene Strahlen aus dem Tambour auf den Altar, Strahlen durch die Seitenfenster, farbige Lichtflecken am Boden -----
  const sunGold: RGB = [1.0, 0.78, 0.42];
  for (const [a, dx] of [[-2.2, -0.6], [-1.75, 0.15], [-2.65, 0.75]] as const) {
    const top: V3 = [NI * Math.cos(a), dt + 1.7, KC + NI * Math.sin(a)];
    shaft(G, top, [dx, F + 1.3, za + 0.1], 0.9, 1.8, sunGold, 0.16);
  }
  for (const s of [-1, 1]) for (const z of [-6.65, -1.05]) {
    shaft(G, [s * (AI - 0.2), F + 5.6, z], [s * (AI - 3.2), F + 0.05, z + 1.2], 1.2, 1.7, [0.95, 0.85, 0.65], 0.07, 4);
    floorPatch(G, s * (AI - 2.6), F + 0.025, z + 1.0, 1.3, 1.9, 0.35 * s, (z > -3 ? 1 : 3) + (s > 0 ? 0 : 2), 0.16);
  }
  for (const s of [-1, 1]) {
    shaft(G, [s * (NI - 0.2), F + 10.5, KC], [s * (NI - 4.2), F + 0.6, KC + 1.2], 1.8, 2.6, [0.95, 0.82, 0.62], 0.08, 5);
    floorPatch(G, s * 1.6, F + 0.555, 10.6, 1.6, 2.2, -0.3 * s, s > 0 ? 2 : 4, 0.14);
  }
  // Schwebender Goldstaub in den Strahlen (ein Punkte-Netz, in ankerTown)
  for (let i = 0; i < 520; i++) {
    const h = (i * 2654435761) >>> 0, r1 = (h % 1000) / 1000, r2 = ((h >>> 10) % 1000) / 1000, r3 = ((h >>> 20) % 1000) / 1000;
    const inDome = i % 3 !== 0;
    const lx = inDome ? -1.4 + r1 * 2.8 : (r1 < 0.5 ? -1 : 1) * (AI - 1 - r2 * 2.5), lz = inDome ? 9.2 + r2 * 4.8 : -7.5 + r3 * 7.5, ly = inDome ? F + 1.6 + r3 * 14 : F + 0.6 + r2 * 4.6;
    out.dust?.push(L.P(lx, ly, lz));
  }
  void HE; void AX;
}
