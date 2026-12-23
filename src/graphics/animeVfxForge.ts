// Phase 4.6D – AnimeVfxForge: sechs scharfe, prozedurale 256×256-Texturen (Klingensichel, Flammenpinsel, Plasma-Blitz, Gischt,
// Runen-/Glasrisse, Funken-Sprites) und die verbindliche 3-Schicht-Komposition jedes Kampfeffekts:
//   1. dunkler Kontrastmantel (NormalBlending, Tusche-/Rauchfarbe) hinter dem Effekt – verhindert Überstrahlung, gibt Anime-Tiefe,
//   2. UV-gescrollter Energiekern (AdditiveBlending: Bänder, verjüngte Sicheln, gezackte Fraktal-Segmente),
//   3. Partikelsturm und Oberflächen-Reaktion (Funken, Glut, Eis, Tropfen, Gestein; Krater- bzw. Gischtringe am Berührungspunkt).
// Alles läuft über die vorab angelegten Instanz-Pools von `CataclysmFx` (nichts entsteht im Kampf). Alle Effekt-Materialien sind
// Standard-`MeshBasicMaterial` mit Textur, Eckpunkt- und Instanzfarbe, doppelseitig, ohne Nebel: durchscheinend teilen sie sich EIN
// Shader-Programm (Additiv und Normal unterscheiden nur Mischung und Deckkraft), die festen Brocken (Fels, Wolke, Eisscholle) ein zweites.
// Die Deckkraft der dunklen Schicht ist eine Material-Uniform: je Mantel gibt es vier Stufen (gleiche Textur, gleiches Programm), in die
// der Pool jedes Teil beim Ausblenden einsortiert.
import {
  AdditiveBlending, ClampToEdgeWrapping, Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshBasicMaterial,
  NormalBlending, RepeatWrapping, RGBAFormat, UnsignedByteType, type Texture,
} from 'three';
import { markShared } from '../render/dispose';
import { singlePass } from '../render/shaderPool';
import type { CataclysmFx } from '../combat/cataclysmFx';

// ---------------------------------------------------------------------------------------------------------------
// Texturen (rein und deterministisch: gleiche Pixel bei jedem Start, ohne DOM – auch in den Tests)
// ---------------------------------------------------------------------------------------------------------------

export type VfxTexKey = 'slashArc' | 'flameBrush' | 'lightningJagged' | 'waterFoam' | 'runeCrack' | 'emberSpark';
export const VFX_TEX_KEYS: readonly VfxTexKey[] = ['slashArc', 'flameBrush', 'lightningJagged', 'waterFoam', 'runeCrack', 'emberSpark'];
export const VFX_TEX_SIZE = 256;


const LAT = 64;
function lattice(seed: number): Float32Array {
  const a = new Float32Array(LAT * LAT);
  let s = (seed * 2654435761) >>> 0 || 1;
  for (let i = 0; i < a.length; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; a[i] = s / 4294967296; }
  return a;
}
/** periodisches Wertrauschen: Perioden px, py Zellen (≤ 64) */
function vn(L: Float32Array, x: number, y: number, px: number, py: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = L[y0 * LAT + x0], b = L[y0 * LAT + x1], c = L[y1 * LAT + x0], d = L[y1 * LAT + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
/** Oktaven-Rauschen auf [0, 1)² mit Grundperioden px, py (bleibt kachelbar) */
function fbm(L: Float32Array, u: number, v: number, px: number, py: number, oct: number): number {
  let sum = 0, amp = 0.5, norm = 0, fx = px, fy = py;
  for (let o = 0; o < oct; o++) {
    sum += amp * vn(L, u * fx, v * fy, Math.min(LAT, fx), Math.min(LAT, fy));
    norm += amp; amp *= 0.5; fx *= 2; fy *= 2;
  }
  return sum / norm;
}
const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (a: number, b: number, x: number) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const frac = (x: number) => x - Math.floor(x);
/** Dreieckswelle in [−1, 1] mit Periode 1 (scharfe Knicke: Blitz-Zickzack) */
const tri = (x: number) => Math.abs(frac(x) * 2 - 1) * 2 - 1;

type PixelFn = (u: number, v: number, out: Float32Array) => void;

function render(size: number, fn: PixelFn): Uint8Array {
  const data = new Uint8Array(size * size * 4);
  const o = new Float32Array(2);
  for (let y = 0; y < size; y++) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      o[0] = 0; o[1] = 0;
      fn(u, v, o);
      const i = (y * size + x) * 4;
      const l = Math.round(sat(o[0]) * 255);
      data[i] = l; data[i + 1] = l; data[i + 2] = l;
      data[i + 3] = Math.round(sat(o[1]) * 255);
    }
  }
  return data;
}

/** Klingensichel: u entlang (0 Schweif → 1 Spitze), v quer (0 innen → 1 Schneide). Gleißender Kern an der Schneide, ausgefranster Schweif */
function slashArcFn(): PixelFn {
  const L = lattice(11);
  return (u, v, o) => {
    const st = fbm(L, u, v, 3, 24, 3);
    const edge = sstep(0.6, 0.9, v) * (1 - sstep(0.955, 1, v));
    const core = Math.exp(-(((v - 0.91) / 0.022) ** 2));
    const body = v ** 1.05 * (1 - sstep(0.96, 1, v));
    // 6.0: gerissener Schweif und feine Schnittlinien entlang der Bahn; der Körper bleibt durchscheinend (Klassenfarbe), nur die Schneide gleißt
    const fray = sstep(0, 0.5, u + (st - 0.5) * 0.95);
    const tip = 1 - sstep(0.93, 1, u);
    const streak = sstep(0.4, 0.68, st);
    const fine = 0.5 + 0.5 * Math.sin(v * 92 + st * 7);
    o[1] = (body * (0.1 + 0.42 * streak * (0.45 + 0.55 * fine)) + edge * 0.5 + core) * fray * tip;
    o[0] = 0.34 + 0.66 * Math.max(edge * 0.4, core) + 0.12 * st * body;
  };
}

/** Flammenpinsel: kachelbar, Zungen laufen entlang v (Fließrichtung), turbulente Ränder mit Erosion */
function flameBrushFn(): PixelFn {
  const L1 = lattice(23), L2 = lattice(29);
  return (u, v, o) => {
    const n1 = fbm(L1, u, v, 4, 2, 3);
    const w = n1 - 0.5;
    const tong = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 5 + w * 0.9));
    const n2 = fbm(L2, u + w * 0.12, v - w * 0.22, 8, 4, 3);
    const dens = sstep(0.18, 0.86, tong * 0.55 + n2 * 0.75 - 0.22);
    o[1] = dens * (0.7 + 0.3 * n2);
    o[0] = 0.55 + 0.45 * sstep(0.5, 1, dens);
  };
}

/** Plasma-Blitz: gezackte Ader entlang v (kachelbar), heller Kern, elektrisches Glühen, ein zweiter Ast, Ränder in u laufen aus */
function lightningFn(): PixelFn {
  const L = lattice(31);
  return (u, v, o) => {
    const c = 0.5 + 0.15 * tri(v * 3 + 0.13) + 0.075 * tri(v * 7 + 0.41) + 0.032 * tri(v * 17 + 0.77) + 0.03 * (vn(L, v * 64, 0.5, 64, 2) - 0.5);
    const d = Math.abs(u - c);
    const core = 1 - sstep(0.004, 0.02, d);
    const glow = Math.exp(-((d / 0.07) ** 2));
    const cb = c + 0.19 * tri(v * 2 + 0.25) + 0.05 * tri(v * 11 + 0.6);
    const gate = sstep(0.55, 0.9, 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 2 + 0.3)));
    const db = Math.abs(u - cb);
    const bcore = (1 - sstep(0.003, 0.013, db)) * gate;
    const bglow = Math.exp(-((db / 0.045) ** 2)) * gate;
    const side = sstep(0, 0.1, u) * (1 - sstep(0.9, 1, u));
    o[1] = (core + glow * 0.5 + bcore * 0.8 + bglow * 0.28) * side;
    o[0] = 0.35 + 0.65 * Math.max(core, bcore * 0.85) + 0.15 * glow;
  };
}

/** Gischt, Eis und Wellenkronen: kachelbar, wirbelnde Schaumflächen mit Bläschen und Schlieren */
function waterFoamFn(): PixelFn {
  const L1 = lattice(41), L2 = lattice(43);
  return (u, v, o) => {
    const w1 = fbm(L1, u, v, 6, 6, 3);
    const w2 = fbm(L2, u + (w1 - 0.5) * 0.25, v - (w1 - 0.5) * 0.25, 5, 5, 3);
    let foam = sstep(0.42, 0.6, w2);
    const bub = fbm(L1, u, v, 24, 24, 2);
    foam *= 0.5 + 0.5 * sstep(0.3, 0.62, bub);
    const lines = 0.5 + 0.5 * Math.sin(2 * Math.PI * (v * 6 + w1 * 2));
    foam = sat(foam + 0.28 * sstep(0.82, 1, lines) * w2);
    o[1] = foam;
    o[0] = 0.78 + 0.22 * foam;
  };
}

/** Radiale Glas-/Raum-Splitterrisse und konzentrische Schockwellen (Mitte bei 0,5 | 0,5, nicht kachelbar) */
function runeCrackFn(): PixelFn {
  const L = lattice(57);
  const n = 15;
  const ang = new Float32Array(n), len = new Float32Array(n), wid = new Float32Array(n);
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < n; i++) { ang[i] = ((i + rnd() * 0.7) / n) * Math.PI * 2 - Math.PI; len[i] = 0.55 + 0.45 * rnd(); wid[i] = 0.009 + 0.007 * rnd(); }
  const R = [0.3, 0.55, 0.8, 0.95];
  return (u, v, o) => {
    const px = u * 2 - 1, py = v * 2 - 1;
    const r = Math.hypot(px, py), a = Math.atan2(py, px);
    let crack = 0;
    if (r > 0.03) {
      for (let i = 0; i < n; i++) {
        let da = a - ang[i];
        da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
        if (Math.abs(da) > 0.6) continue;
        const jag = (vn(L, r * 14 + i * 3.7, i * 1.3, 64, 64) - 0.5) * 0.07 * Math.sqrt(r);
        const d = Math.abs(r * Math.sin(da) - jag);
        const c = (1 - sstep(wid[i] * 0.4, wid[i], d)) * (1 - sstep(len[i] - 0.1, len[i], r)) * sstep(0.03, 0.09, r);
        if (c > crack) crack = c;
      }
    }
    let ring = 0;
    const au = a / (2 * Math.PI) + 0.5;
    for (let k = 0; k < R.length; k++) {
      const off = (vn(L, au * 32, k * 5.1, 32, 64) - 0.5) * 0.03;
      const g = sstep(0.32, 0.52, vn(L, au * 24, k * 9.7 + 3, 24, 64));
      const c = (1 - sstep(0.004, 0.016, Math.abs(r - R[k] - off))) * g;
      if (c > ring) ring = c;
    }
    const glow = Math.exp(-((r / 0.18) ** 2)) * 0.55 + Math.exp(-(((r - 0.8) / 0.12) ** 2)) * 0.16;
    const border = 1 - sstep(0.93, 1, r);
    o[1] = sat(Math.max(crack, ring * 0.9) + glow) * border;
    o[0] = 0.4 + 0.6 * Math.max(crack, ring);
  };
}

/** Funken-Atlas 2 × 2: Rauten-Funke mit Kreuzstrahlen (Stern), Glut, sechsstrahliger Eiskristall, Wassertropfen */
function emberSparkFn(): PixelFn {
  const rays6 = [0, Math.PI / 3, (2 * Math.PI) / 3];
  return (u, v, o) => {
    const cx = u < 0.5 ? 0 : 1, cy = v < 0.5 ? 0 : 1;
    const lx = ((u - cx * 0.5) / 0.5) * 2 - 1, ly = ((v - cy * 0.5) / 0.5) * 2 - 1;
    const r = Math.hypot(lx, ly);
    const border = 1 - sstep(0.86, 0.98, Math.max(Math.abs(lx), Math.abs(ly)));
    let a = 0, l = 1;
    if (cy === 1 && cx === 0) {
      // Rauten-Funke: Rautenkern, lange Längs- und kurze Querstrahlen
      const core = 1 - sstep(0.05, 0.42, Math.abs(ly) * 0.8 + Math.abs(lx) * 1.4);
      const rx = Math.exp(-Math.abs(lx) * 24) * (1 - Math.abs(ly)) ** 1.4;
      const ry = Math.exp(-Math.abs(ly) * 26) * (1 - Math.abs(lx)) ** 1.6 * 0.6;
      a = sat(core + rx + ry + Math.exp(-r * r * 7) * 0.35);
      l = 0.7 + 0.3 * core;
    } else if (cy === 1) {
      // Glut: weicher Ball mit heißem Kern
      a = Math.exp(-r * r * 3.4);
      l = 0.5 + 0.5 * Math.exp(-r * r * 14);
    } else if (cx === 0) {
      // Eiskristall: drei Achsen (sechs Strahlen) mit Seitenästen, kleiner Kern
      let ray = 0;
      for (const th of rays6) {
        const along = Math.abs(Math.cos(th) * lx + Math.sin(th) * ly), d = Math.abs(-Math.sin(th) * lx + Math.cos(th) * ly);
        ray = Math.max(ray, Math.exp(-d * 30) * (1 - along) ** 1.1);
        const bd = Math.abs(d - 0.12 * along * (1 - along) * 3.2);
        ray = Math.max(ray, Math.exp(-bd * 40) * sstep(0.25, 0.4, along) * (1 - sstep(0.55, 0.7, along)) * 0.6);
      }
      const core = 1 - sstep(0.06, 0.2, r);
      a = sat(ray + core + Math.exp(-r * r * 9) * 0.25);
      l = 0.75 + 0.25 * core;
    } else {
      // Wassertropfen: runder Bauch vorn (+y, Flugrichtung), spitzer Schweif hinten, Glanzlicht
      const yb = ly - 0.25;
      const belly = 1 - sstep(0.38, 0.47, Math.hypot(lx, yb));
      const w = 0.45 * Math.sqrt(sat((ly + 0.85) / 1.1));
      const tail = ly < 0.25 ? 1 - sstep(-0.04, 0.03, Math.abs(lx) - w) : 0;
      a = Math.max(belly, tail);
      l = 0.78 + 0.22 * Math.exp(-((lx + 0.14) ** 2 + (ly - 0.36) ** 2) * 30);
    }
    o[1] = a * border;
    o[0] = l;
  };
}

const PIXEL_FN: Record<VfxTexKey, () => PixelFn> = {
  slashArc: slashArcFn, flameBrush: flameBrushFn, lightningJagged: lightningFn, waterFoam: waterFoamFn, runeCrack: runeCrackFn, emberSpark: emberSparkFn,
};

/** RGBA-Pixel einer Textur (rein: gleiche Eingabe, gleiche Pixel; RGB = Helligkeit, A = Form) */
export function vfxTexturePixels(key: VfxTexKey, size = VFX_TEX_SIZE): Uint8Array {
  return render(size, PIXEL_FN[key]());
}

/** Kachelbar in u (S) bzw. v (T)? Fließ-Texturen wiederholen sich, Formen (Sichel, Risse, Funken) nicht */
export const VFX_TEX_WRAP: Readonly<Record<VfxTexKey, [boolean, boolean]>> = {
  slashArc: [false, false], flameBrush: [true, true], lightningJagged: [false, true], waterFoam: [true, true], runeCrack: [false, false], emberSpark: [false, false],
};

/** Karten der Grundformen: die sechs Texturen, dazu `stone` für festes Gestein (Flammen-Pinselstriche auf Fels lasen sich als bemalte Pappe) */
export type VfxMapKey = VfxTexKey | 'stone' | 'puff';
/**
 * Bruchstein, kachelbar: kantige Bruchfelder (Zellen mit eigener Neigung, zwei Größen), dazwischen Fugen mit wechselnder Tiefe, darüber Körnung;
 * Licht von oben links. Werte linear (keine Farbraum-Wandlung), Mittel rund 0,55, damit die Eckpunktfarben gelten.
 */
export function stonePixels(size = VFX_TEX_SIZE): Uint8Array { const data = new Uint8Array(size * size * 4); for (const _ of stoneSteps(data, size)); return data; }
/** dieselben Pixel in Teilschritten (eine Zeile je Schritt): am Stück kostet der Stein gut 100 ms */
function* stoneSteps(data: Uint8Array, size: number): Generator<void> {
  const A = lattice(211), B = lattice(223), C = lattice(227), h = new Float32Array(size * size), tone = new Float32Array(size * size);
  /** Zellen im Raster n × n: [Höhe der geneigten Bruchfläche, Abstand zur Fuge, Ton] */
  const cells = (u: number, v: number, n: number, L: Float32Array, o: number, out: Float32Array) => {
    const X = u * n, Y = v * n, ix = Math.floor(X), iy = Math.floor(Y);
    let d1 = 9, d2 = 9, bx = 0, by = 0, dx1 = 0, dy1 = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = (((ix + i) % n) + n) % n, cy = (((iy + j) % n) + n) % n, q = ((cy + o) % LAT) * LAT + cx;
      const px = ix + i + 0.12 + 0.76 * L[q], py = iy + j + 0.12 + 0.76 * L[q + 20], dx = X - px, dy = Y - py, d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; bx = cx; by = cy; dx1 = dx; dy1 = dy; } else if (d < d2) d2 = d;
    }
    const q = ((by + o) % LAT) * LAT + bx;
    out[0] = (L[q + 30] - 0.5) * dx1 * 1.5 + (L[q + 40] - 0.5) * dy1 * 1.5 + (L[q + 10] - 0.5) * 0.35; out[1] = d2 - d1; out[2] = L[q + 50] - 0.5;
  };
  const g = new Float32Array(3), k = new Float32Array(3);
  for (let y = 0; y < size; y++, yield) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size, wx = fbm(B, u, v, 6, 6, 4) - 0.5, wy = fbm(C, u, v, 6, 6, 4) - 0.5, i = y * size + x;
    cells(u + wx * 0.09, v + wy * 0.09, 4, A, 3, g); cells(u + wx * 0.05, v + wy * 0.05, 11, C, 17, k);
    const open = sstep(0.35, 0.7, fbm(A, u, v, 4, 4, 2)), open2 = sstep(0.45, 0.75, fbm(B, u, v, 7, 7, 2));
    h[i] = 0.62 * g[0] + 0.26 * k[0] + 0.3 * fbm(A, u, v, 8, 8, 4) + 0.12 * vn(B, u * 60, v * 60, 60, 60) - (0.05 + 0.16 * open) * (1 - sstep(0, 0.07, g[1])) - 0.1 * open2 * (1 - sstep(0, 0.12, k[1]));
    tone[i] = 0.1 * g[2] + 0.08 * k[2] + 0.22 * (fbm(C, u, v, 8, 8, 4) - 0.5);
  }
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++, yield) for (let x = 0; x < size; x++) {
    const c = at(x, y), relief = (c - at(x + 1, y + 1)) * 2.1 + (c - at(x + 3, y + 3)) * 0.9 + (c - at(x + 7, y + 7)) * 0.35, i = y * size + x;
    const l = Math.pow(sat(0.7 + tone[i] + (c - 0.2) * 0.3 + Math.max(-0.42, Math.min(0.3, relief))), 1.5), o = i * 4;
    data[o] = Math.round(l * 255); data[o + 1] = Math.round(l * 0.975 * 255); data[o + 2] = Math.round(l * 0.94 * 255); data[o + 3] = 255;
  }
}
let STONE: DataTexture | null = null;
export function stoneTexture(): DataTexture {
  if (STONE) return STONE;
  // ebenes Steingrau, bis `bakeStone` nach dem Hauptmenü die Bruchfelder einträgt (die Startzeit zahlt nichts)
  const px = new Uint8Array(VFX_TEX_SIZE * VFX_TEX_SIZE * 4); for (let i = 0; i < px.length; i += 4) { px[i] = 146; px[i + 1] = 142; px[i + 2] = 137; px[i + 3] = 255; }
  const t = new DataTexture(px, VFX_TEX_SIZE, VFX_TEX_SIZE, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.name = 'vfx-stone'; t.needsUpdate = true;
  return (STONE = markShared(t));
}

/**
 * Staubballen für Rauch, Nebel und Staub der Forge (6.0): weich verschmolzene Kuppen, darin Schwaden mit helleren Graten, der Rand franst über Rauschen aus. Ohne
 * gerichtetes Licht, denn jeder Ballen liegt gedreht im Bild. Vorher die „Glut“ des Funken-Atlas: ein runder, glatter Tupfer.
 */
export function puffPixels(size = VFX_TEX_SIZE): Uint8Array { const data = new Uint8Array(size * size * 4); for (const _ of puffSteps(data, size)); return data; }
function* puffSteps(data: Uint8Array, size: number): Generator<void> {
  const A = lattice(307), B = lattice(311), C = lattice(313), n = 22, L = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + A[i * 5], r = 0.6 * Math.sqrt((i + 0.3) / n); L[i * 3] = Math.cos(a) * r; L[i * 3 + 1] = Math.sin(a) * r * 0.86; L[i * 3 + 2] = (0.44 - 0.3 * r) * (0.6 + 0.8 * A[i * 7]); }
  for (let y = 0; y < size; y++, yield) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size, wx = fbm(A, u, v, 5, 5, 4) - 0.5, wy = fbm(B, u, v, 5, 5, 4) - 0.5, w2 = fbm(C, u, v, 13, 13, 3) - 0.5;
    const X = u * 2 - 1 + wx * 0.75 + w2 * 0.16, Y = v * 2 - 1 + wy * 0.75 - w2 * 0.16;
    // Kuppen weich vereinigt (p-Norm): Wölbung ohne harte Fugen
    let s = 0;
    for (let i = 0; i < n; i++) { const dx = X - L[i * 3], dy = Y - L[i * 3 + 1], R = L[i * 3 + 2], q = 1 - (dx * dx + dy * dy) / (R * R); if (q > 0) { const h = q * R; s += h * h * h; } }
    const h = Math.cbrt(s), r = Math.hypot(u * 2 - 1, v * 2 - 1);
    // Schwaden: gefaltetes Rauschen, vom selben Wirbel verzogen
    const f1 = 1 - Math.abs(2 * fbm(B, u + wx * 0.2, v + wy * 0.2, 9, 9, 4) - 1), f2 = fbm(A, u + wy * 0.12, v - wx * 0.12, 20, 20, 3), fine = 0.65 * f1 + 0.35 * f2;
    const a = sstep(0.0, 0.34, h + (fine - 0.66) * 0.42) * sstep(0, 0.08, h) * (1 - sstep(0.55, 0.98, r + (0.6 - fine) * 0.5)) * (1 - sstep(0.86, 0.98, r)), o = (y * size + x) * 4;
    const l = Math.round(255 * sat(0.68 + 0.42 * h + (fine - 0.66) * 0.6 + (w2 + wx) * 0.12));
    data[o] = data[o + 1] = data[o + 2] = l; data[o + 3] = Math.round(255 * sat(a));
  }
}
let PUFF: DataTexture | null = null;
export function puffTexture(): DataTexture {
  if (PUFF) return PUFF;
  // weicher Ballen, bis `bakeStone` nach dem Hauptmenü die Kuppen einträgt
  const S = VFX_TEX_SIZE, px = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = (x + 0.5) / S * 2 - 1, v = (y + 0.5) / S * 2 - 1, q = Math.max(0, 1 - u * u - v * v), o = (y * S + x) * 4; px[o] = px[o + 1] = px[o + 2] = 225; px[o + 3] = Math.round(255 * q * q); }
  const t = new DataTexture(px, S, S, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.name = 'vfx-puff'; t.needsUpdate = true;
  return (PUFF = markShared(t));
}
/** Maße des Nachbild-Vierecks in Metern (Figur 1,75 m, seitlich Platz für die Schleier) */
export const GHOST_W = 1.5, GHOST_H = 1.9;
/** Ausfallschritt aus Kapseln [x0, y0, x1, y1, Radius] in Metern, Füße bei y = 0 */
const GHOST_POSE = [
  [0.12, 1.6, 0.13, 1.64, 0.1], [0.07, 1.4, -0.02, 1, 0.15], [0.1, 1.38, 0.34, 1.24, 0.05], [0.34, 1.24, 0.5, 1.36, 0.045], [0.02, 1.38, -0.24, 1.16, 0.05], [-0.24, 1.16, -0.4, 0.98, 0.045],
  [0.02, 0.94, 0.27, 0.56, 0.08], [0.27, 0.56, 0.22, 0.1, 0.06], [-0.04, 0.94, -0.24, 0.5, 0.08], [-0.24, 0.5, -0.5, 0.14, 0.055],
] as const;

/**
 * Nachbild einer Figur im Ausfallschritt (6.0): waagrecht zerrissene Windschleier in der Gestalt, die zu beiden Seiten ausfransen, der Umriss glimmt nur stellenweise (RGBA, Zeilen von
 * unten nach oben, nur Alpha trägt das Bild). Eine gefüllte weiße Gestalt las sich als Piktogramm.
 */
export function ghostPixels(h = VFX_TEX_SIZE): Uint8Array { const data = new Uint8Array(h * h * 2); for (const _ of ghostSteps(data, h)); return data; }
function* ghostSteps(out: Uint8Array, h: number): Generator<void> {
  const w = h / 2, d = new Float32Array(w), ss = sstep;
  const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), u = ss(0, 1, x - X), v = ss(0, 1, y - Y); return (hash(X, Y) * (1 - u) + hash(X + 1, Y) * u) * (1 - v) + (hash(X, Y + 1) * (1 - u) + hash(X + 1, Y + 1) * u) * v; };
  const sm = new Float32Array(w), px = GHOST_W / w;
  for (let j = 0; j < h; j++, yield) {
    // der Umriss flattert waagrecht, damit keine glatten Röhren stehen bleiben
    const y = ((j + 0.5) / h) * GHOST_H, flutter = (noise(3, y * 15) - 0.5) * 0.11 + (noise(9, y * 44) - 0.5) * 0.05 - GHOST_W / 2;
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) * px + flutter;
      let m = 9;
      for (const [ax, ay, bx, by, r] of GHOST_POSE) { const ex = bx - ax, ey = by - ay, t = sat(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)), qx = x - ax - ex * t, qy = y - ay - ey * t; m = Math.min(m, Math.sqrt(qx * qx + qy * qy) - r); }
      d[i] = m;
    }
    // Schleier: Deckung der Gestalt, die nach beiden Seiten abklingt
    let r = 0; for (let i = 0; i < w; i++) sm[i] = r = Math.max(r - px * 2.1, ss(0.03, -0.05, d[i]));
    r = 0; for (let i = w - 1; i >= 0; i--) { r = Math.max(r - px * 2.1, ss(0.03, -0.05, d[i])); if (r > sm[i]) sm[i] = r; }
    const row = ss(0, 0.04, j / h) * ss(0, 0.03, 1 - j / h);
    for (let i = 0; i < w; i++) {
      const m = d[i], u = i / w, s = 0.62 * noise(u * 3 + 11, y * 22) + 0.38 * noise(u * 7 + 5, y * 55), tear = ss(0.4, 0.8, s);
      const rim = Math.exp(-((m / 0.035) ** 2)) * ss(0.35, 0.75, noise(u * 6 + 31, y * 9)), body = ss(0.03, -0.09, m), o = (j * w + i) * 4;
      out[o] = out[o + 1] = out[o + 2] = 255;
      out[o + 3] = Math.round(255 * sat(row * ss(0, 0.12, u) * ss(0, 0.12, 1 - u) * (0.26 * rim + body * (0.07 + 0.42 * tear) + (1 - body) * sm[i] * sm[i] * tear * 0.5)));
    }
  }
}
let GHOST: DataTexture | null = null;
/** Bild der Nachbilder (`combat/actionFx.ts`); leer, bis `bakeStone` es nach dem Hauptmenü rechnet */
export function ghostTexture(): DataTexture {
  if (GHOST) return GHOST;
  const t = new DataTexture(new Uint8Array(VFX_TEX_SIZE * VFX_TEX_SIZE * 2), VFX_TEX_SIZE / 2, VFX_TEX_SIZE, RGBAFormat, UnsignedByteType);
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.name = 'vfx-ghost'; t.needsUpdate = true;
  return (GHOST = markShared(t));
}
let baking: Promise<void> | null = null;
/** Bruchfelder der Stein-Textur, Schwaden der Staubballen und das Nachbild in Scheiben von wenigen Millisekunden rechnen und je einmal hochladen (ruft das Laden der Effekt-Netze auf) */
export function bakeStone(slice = 4): Promise<void> {
  return (baking ??= (async () => {
    for (const [t, steps] of [[stoneTexture(), stoneSteps], [puffTexture(), puffSteps], [ghostTexture(), ghostSteps]] as const) {
      const px = t.image.data as Uint8Array, next = new Uint8Array(px.length), it = steps(next, VFX_TEX_SIZE);
      for (let done = false; !done;) {
        const end = performance.now() + slice;
        while (!(done = !!it.next().done) && performance.now() < end);
        if (!done) await new Promise((r) => setTimeout(r, 0));
      }
      px.set(next); t.needsUpdate = true;
    }
  })());
}

let TEXTURES: Record<VfxTexKey, DataTexture> | null = null;
/** Zeit für das Erzeugen der sechs Texturen (ms, Startzeit-Prüfung) */
export let vfxTextureMs = 0;

/** Die sechs Texturen, einmal erzeugt (geteilt, gegen Freigabe geschützt) */
export function vfxTextures(): Record<VfxTexKey, DataTexture> {
  if (TEXTURES) return TEXTURES;
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const out = {} as Record<VfxTexKey, DataTexture>;
  for (const key of VFX_TEX_KEYS) {
    const tex = new DataTexture(vfxTexturePixels(key), VFX_TEX_SIZE, VFX_TEX_SIZE, RGBAFormat, UnsignedByteType);
    const [ws, wt] = VFX_TEX_WRAP[key];
    tex.wrapS = ws ? RepeatWrapping : ClampToEdgeWrapping;
    tex.wrapT = wt ? RepeatWrapping : ClampToEdgeWrapping;
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.name = `vfx-${key}`;
    tex.needsUpdate = true;
    out[key] = markShared(tex);
  }
  TEXTURES = out;
  if (typeof performance !== 'undefined') vfxTextureMs = performance.now() - t0;
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Materialien: ein Programm für alle durchscheinenden Schichten, eines für feste Brocken
// ---------------------------------------------------------------------------------------------------------------

export type VfxBlend = 'add' | 'ink' | 'solid';
/** Deckkraft-Stufen der dunklen Mäntel (Normal-Mischung): der Pool sortiert jedes Teil beim Ausblenden in die passende Stufe */
export const INK_LEVELS: readonly number[] = [1, 0.72, 0.46, 0.22];

const SCROLLERS: { tex: Texture; speed: number }[] = [];
const SCROLL_TEX = new Map<string, Texture>();
const MATS = new Map<string, MeshBasicMaterial>();

/** Textur mit eigenem UV-Lauf (Kopie mit gemeinsamer Bildquelle: kein zweites Bild im Speicher, nur eine eigene Verschiebung) */
function scrollTexture(key: VfxTexKey, speed: number): Texture {
  const id = `${key}:${speed}`;
  let t = SCROLL_TEX.get(id);
  if (!t) {
    t = markShared(vfxTextures()[key].clone());
    SCROLL_TEX.set(id, t);
    SCROLLERS.push({ tex: t, speed });
  }
  return t;
}

/** Material einer Effekt-Schicht (geteilt, im Cache): Textur, Mischung, UV-Lauf (je s entlang v), Stufe der Deckkraft (nur `ink`) */
export function vfxMaterial(key: VfxMapKey, blend: VfxBlend, scroll = 0, level = 0): MeshBasicMaterial {
  const id = `${key}|${blend}|${scroll}|${level}`;
  let m = MATS.get(id);
  if (!m) {
    const map = key === 'stone' ? stoneTexture() : key === 'puff' ? puffTexture() : scroll !== 0 ? scrollTexture(key, scroll) : vfxTextures()[key];
    m = new MeshBasicMaterial({
      map, vertexColors: true, side: DoubleSide, fog: false,
      transparent: blend !== 'solid', depthWrite: blend === 'solid',
      blending: blend === 'add' ? AdditiveBlending : NormalBlending,
      opacity: blend === 'ink' ? INK_LEVELS[Math.max(0, Math.min(INK_LEVELS.length - 1, level))] : 1,
    });
    m.name = `vfx-${id}`;
    // 4.93A-Fix: durchscheinende doppelseitige Schichten in EINEM Durchgang (three.js zeichnete Rück- und Vorderseite getrennt: zwei
    // Programme, zwei Zeichenaufrufe und zwei Programmsuchen je Netz und Bild) – additiv ist die Reihenfolge ohnehin gleichgültig, die
    // dunklen Mäntel haben je Instanz eine Farbe (die Mischung zweier gleichfarbiger Lagen hängt nicht von der Reihenfolge ab)
    singlePass(m);
    MATS.set(id, markShared(m));
  }
  return m;
}

/** UV-Lauf aller Fließ-Texturen weiterschieben (je Bild; Spielzeit, damit die Zeitlupe mitwirkt) */
export function advanceVfxScroll(dt: number) {
  for (const s of SCROLLERS) {
    const o = s.tex.offset;
    o.y = (o.y + s.speed * dt) % 1;
    if (o.y < 0) o.y += 1;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Die Schmiede: 3-Schicht-Effekte auf den Pools von CataclysmFx
// ---------------------------------------------------------------------------------------------------------------

/** Was die Schmiede über die Welt wissen muss (Berührungspunkte: Krater an Land, Gischt auf dem Wasser) */
export interface VfxSurface {
  isLand(x: number, z: number): boolean;
  groundY(x: number, z: number, y: number): number;
  waterY(x: number, z: number): number;
  /** Farbe des aufgewirbelten Bodens im Licht der Tageszeit; false = unbekannt (es gilt die Farbe des Aufrufers) */
  dust?(x: number, z: number, out: Color): boolean;
}

const WHITE = new Color(1, 1, 1), DUSTY = new Color();
const FOAM = new Color(0.92, 0.97, 1);
const DUST = new Color(0.62, 0.55, 0.45);
const ROCK = new Color(0.55, 0.5, 0.46);
const SPLINTER = new Color(0.5, 0.36, 0.22);
const C1 = new Color();
const VIVID = new Color();
const C2 = new Color();
const rnd = Math.random;
/** Zwischenspeicher der Fraktal-Blitze (Hauptader bis 64 Abschnitte, Äste bis 16) – kein Speicher je Aufruf */
const PTS = new Float32Array(3 * 65);
const BPT = new Float32Array(3 * 17);

/** Optionen eines Klingen-/Faust-Bogens */
export interface SlashOpts {
  /** Lebensdauer (s Spielzeit) */
  life?: number;
  /** Helligkeit des Kerns */
  k?: number;
  /** Funken je Bogen (× Teilchenfaktor) */
  sparks?: number;
  /** Bogen fliegt mit (m/s) – Klingenwellen */
  vx?: number; vy?: number; vz?: number;
  /** Faust statt Klinge: kürzer, dicker, Druckring vorn */
  fist?: boolean;
  /** Rotation um die eigene Achse (rad/s) – Wirbel */
  spin?: number;
  /** Verzögerung (s) */
  delay?: number;
}

/** Optionen eines Fraktal-Blitzes */
export interface BoltOpts {
  /** Unterteilungen der Hauptader (2^depth Abschnitte, höchstens 6) */
  depth?: number;
  /** Nebenblitze */
  branches?: number;
  /** Zackigkeit (Anteil der Länge) */
  jitter?: number;
  /** Einschlag am Ende (Krater bzw. Gischt) */
  impact?: number;
  flicker?: number;
}

export type BurstKind = 'spark' | 'ember' | 'ice' | 'drop' | 'rock' | 'splinter' | 'smoke' | 'mist' | 'dust';

/** Optionen eines Partikelsturms */
export interface BurstOpts {
  up?: number;
  /** Richtung (normiert) und Bündelung 0 … 1 (0 = rundum) */
  dirX?: number; dirY?: number; dirZ?: number; focus?: number;
  life?: number;
  size?: number;
  grav?: number;
  /** Streuung der Startpunkte (m) */
  spread?: number;
  delay?: number;
}

/**
 * 4.93A-Fix: wiederverwendete Burst-Optionen (Zero-GC) – `burst` liest alle Werte sofort am Anfang und hält das Objekt nicht fest. Für
 * Aufrufe ohne Richtung: `bu(up, size, life, spread, grav, delay)`; ohne Optionen gilt `NO_BURST`.
 */
const BURST_O: BurstOpts = {};
export const NO_BURST: Readonly<BurstOpts> = Object.freeze({});
export const bu = (up?: number, size?: number, life?: number, spread?: number, grav?: number, delay?: number): BurstOpts => {
  BURST_O.up = up; BURST_O.size = size; BURST_O.life = life; BURST_O.spread = spread; BURST_O.grav = grav; BURST_O.delay = delay;
  BURST_O.dirX = undefined; BURST_O.dirY = undefined; BURST_O.dirZ = undefined; BURST_O.focus = undefined;
  return BURST_O;
};

/** Blitz-Optionen (wiederverwendet; `bolt` liest sie sofort): Tiefe der Unterteilung, Äste, Zittern */
const BOLT_O: BoltOpts = { depth: 3, branches: 1, jitter: 0.2 };
const NO_BOLT: Readonly<BoltOpts> = Object.freeze({});
export const bo = (depth: number, branches: number, jitter: number): BoltOpts => { BOLT_O.depth = depth; BOLT_O.branches = branches; BOLT_O.jitter = jitter; return BOLT_O; };

/** Gerichtete Burst-Optionen (wiederverwendet): Richtung (dx, dy, dz), Bündelung, dann wie `bu` */
export const bd = (dx: number, dy: number, dz: number, focus: number, up?: number, size?: number, life?: number): BurstOpts => {
  const o = bu(up, size, life);
  o.dirX = dx; o.dirY = dy; o.dirZ = dz; o.focus = focus;
  return o;
};

export class AnimeVfxForge {
  /** Teilchenfaktor der Grafikstufe (setzt die Welt): Stürme werden auf schwachen Geräten dünner, die Schichten bleiben */
  detail = 1;
  surface: VfxSurface | null = null;
  /** Zähler für Prüfungen */
  readonly stats = { slashes: 0, bolts: 0, segments: 0, branches: 0, impacts: 0, craters: 0, splashes: 0, spirals: 0, bursts: 0, glass: 0, silhouettes: 0, funnels: 0, coronas: 0 };

  constructor(readonly fx: CataclysmFx) {}

  /** Dunkle Tusche-Farbe zu einer Energiefarbe (tief, leicht getönt: Gold → Dunkelrot, Blau → Indigo) */
  inkOf(c: Color, out = C2): Color {
    return out.setRGB(0.02 + c.r * 0.07, 0.015 + c.g * 0.045, 0.03 + c.b * 0.09);
  }

  /** satte Fassung einer Farbe (Farbton bleibt, Pastell wird kräftig) – eigener Arbeitsspeicher, gilt bis zum nächsten Aufruf */
  private vivid(c: Color): Color {
    const m = Math.max(c.r, c.g, c.b, 1e-3);
    return VIVID.setRGB((c.r / m) ** 3, (c.g / m) ** 3, (c.b / m) ** 3).multiplyScalar(m);
  }

  private n(k: number): number { return Math.max(1, Math.round(k * this.detail)); }

  // ---------- Schicht 1 + 2 + 3: Klingen- und Faustbögen ----------

  /**
   * Klingen-/Faust-Sichel in drei Schichten: dunkler Tusche-Mantel (größer, länger), leuchtender Kern in Stilfarbe mit weißer Schneide,
   * Richtungsfunken entlang der Schwungbahn. Lage wie die Grundform `sickle`: flach in der XZ-Ebene, Spitze nach +Z, `roll` kippt die Ebene.
   */
  slash(x: number, y: number, z: number, yaw: number, pitch: number, roll: number, radius: number, core: Color, ink: Color, o: SlashOpts = {}) {
    const fx = this.fx, b = fx.brush;
    const life = o.life ?? 0.2, k = o.k ?? 1, sp = o.spin ?? 0, delay = o.delay ?? 0;
    const vx = o.vx ?? 0, vy = o.vy ?? 0, vz = o.vz ?? 0;
    const r = radius * (o.fist ? 0.75 : 1);
    // 1 – Tusche-Mantel
    b.reset().at(x, y, z).rot(yaw, pitch, roll).vel(vx, vy, vz).spin(sp).size(r * 0.75, 1, r * 0.75, r * 1.2, 1, r * 1.2).span(life * 1.35, delay).col(ink, 1).fade(0.02, 0.55);
    fx.emit('sickleInk');
    // 2 – Energiekern in der satten Klassenfarbe (Pastelltöne wären additiv nur weiß) und gleißende Schneide
    core = this.vivid(core);
    b.reset().at(x, y, z).rot(yaw, pitch, roll).vel(vx, vy, vz).spin(sp).size(r * 0.62, 1, r * 0.62, r, 1, r).span(life, delay).col(core, 2.5 * k).fade(0.01, 0.55);
    fx.emit('sickle');
    b.reset().at(x, y, z).rot(yaw, pitch, roll).vel(vx, vy, vz).spin(sp).size(r * 0.6, 1, r * 0.6, r * 0.96, 1, r * 0.96).span(life * 0.7, delay).col(WHITE, 1.5 * k).fade(0.01, 0.6);
    fx.emit('sickle');
    // 3 – Funken entlang der Bahn (tangential zur Sichel, nach außen gestreut)
    const ns = this.n(o.sparks ?? 5);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), srr = Math.sin(roll);
    for (let i = 0; i < ns; i++) {
      const a = (rnd() - 0.2) * 1.5;
      // Punkt auf der Sichel (Schiffsraum der Sichel: x = sin a, z = cos a), mit `roll` um die Vorwärtsachse gekippt
      const lx = Math.sin(a) * r, lz = Math.cos(a) * r;
      const ly = lx * srr, lxx = lx * cr;
      const px = x + lxx * cy + lz * sy, pz = z - lxx * sy + lz * cy, py = y + ly;
      const tx = Math.cos(a) * cr, tz = -Math.sin(a);
      const dx = tx * cy + tz * sy, dz = -tx * sy + tz * cy, dy = Math.cos(a) * srr;
      const s = 6 + rnd() * 9;
      b.reset().at(px, py, pz).vel(dx * s + vx, dy * s + 1.5 + vy, dz * s + vz).size(0.09, 0.5, 1, 0.03, 0.12, 1).span(0.22 + rnd() * 0.18, delay).col(i % 2 ? core : WHITE, 2.4).fade(0.01, 0.5);
      b.grav = 9; b.drag = 1.5;
      fx.emit('spark');
    }
    if (o.fist) {
      b.reset().at(x + sy * r * 0.9, y, z + cy * r * 0.9).rot(yaw, Math.PI / 2, 0).size(r * 0.25, 1, r * 0.25, r * 0.85, 1, r * 0.85).span(life * 1.2, delay).col(core, 1.6 * k).fade(0.01, 0.6);
      fx.emit('shock');
    }
    this.stats.slashes++;
  }

  // ---------- Fraktal-Blitze ----------

  /** Mittelpunkt-Verschiebung von A nach B in `pts` (n + 1 Punkte); liefert n */
  private fractal(pts: Float32Array, ax: number, ay: number, az: number, bx: number, by: number, bz: number, depth: number, jitter: number): number {
    const n = 1 << depth;
    pts[0] = ax; pts[1] = ay; pts[2] = az;
    pts[n * 3] = bx; pts[n * 3 + 1] = by; pts[n * 3 + 2] = bz;
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    let amp = len * jitter;
    for (let step = n; step > 1; step >>= 1) {
      const h = step >> 1;
      for (let i = 0; i < n; i += step) {
        const i0 = i * 3, i1 = (i + step) * 3, im = (i + h) * 3;
        // zufällige Richtung, die Strecke entlang abgezogen (bleibt seitlich)
        let ox = rnd() - 0.5, oy = rnd() - 0.5, oz = rnd() - 0.5;
        const dx = pts[i1] - pts[i0], dy = pts[i1 + 1] - pts[i0 + 1], dz = pts[i1 + 2] - pts[i0 + 2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        const pr = (ox * dx + oy * dy + oz * dz) / (dl * dl);
        ox -= dx * pr; oy -= dy * pr; oz -= dz * pr;
        const ol = Math.hypot(ox, oy, oz) || 1;
        const m = (amp * (0.6 + rnd() * 0.8)) / ol;
        pts[im] = (pts[i0] + pts[i1]) * 0.5 + ox * m;
        pts[im + 1] = (pts[i0 + 1] + pts[i1 + 1]) * 0.5 + oy * m;
        pts[im + 2] = (pts[i0 + 2] + pts[i1 + 2]) * 0.5 + oz * m;
      }
      amp *= 0.55;
    }
    return n;
  }

  /** Abschnitte eines Pfads als kamera-zugewandte Plasma-Streifen (Kern) mit dunklem Mantel */
  private segments(pts: Float32Array, n: number, core: Color, ink: Color, width: number, life: number, flicker: number, inkK = 2.6) {
    const fx = this.fx, b = fx.brush;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      const ax = pts[o], ay = pts[o + 1], az = pts[o + 2];
      const dx = pts[o + 3] - ax, dy = pts[o + 4] - ay, dz = pts[o + 5] - az;
      const len = Math.hypot(dx, dy, dz);
      if (len < 1e-3) continue;
      const yaw = Math.atan2(dx, dz), pitch = Math.acos(Math.max(-1, Math.min(1, dy / len)));
      b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width * inkK, len * 1.04, width * inkK).span(life * 1.15).col(ink, 1).fade(0.01, 0.5);
      fx.emit('jagInk');
      b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width, len * 1.04, width).span(life).col(core, 2.6).fade(0.01, 0.55);
      b.flicker = flicker;
      fx.emit('jag');
      if (i % 3 === 0) {
        b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width * 0.35, len * 1.02, width * 0.35).span(life * 0.8).col(WHITE, 2.2).fade(0.01, 0.6);
        b.flicker = flicker;
        fx.emit('jag');
      }
      this.stats.segments++;
    }
  }

  /**
   * Mehrgliedriger, gezackter 3D-Fraktal-Blitz von A nach B: Hauptader (2^depth Abschnitte) mit verästelten Nebenblitzen, jede Ader mit
   * dunklem Mantel; am Ende auf Wunsch Einschlag mit Krater- bzw. Gischtring und Funkenregen.
   */
  bolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, core: Color, width: number, life: number, o: Readonly<BoltOpts> = NO_BOLT) {
    const ink = this.inkOf(core, C1);
    const depth = Math.max(1, Math.min(6, o.depth ?? 3));
    const n = this.fractal(PTS, ax, ay, az, bx, by, bz, depth, o.jitter ?? 0.14);
    this.segments(PTS, n, core, ink, width, life, o.flicker ?? 0.4);
    const nb = Math.round((o.branches ?? 0) * Math.max(0.5, this.detail));
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    for (let k = 0; k < nb; k++) {
      const i = Math.max(1, Math.min(n - 1, Math.floor(n * (0.15 + rnd() * 0.7))));
      const px = PTS[i * 3], py = PTS[i * 3 + 1], pz = PTS[i * 3 + 2];
      const dx = PTS[i * 3 + 3] - px, dy = PTS[i * 3 + 4] - py, dz = PTS[i * 3 + 5] - pz;
      const dl = Math.hypot(dx, dy, dz) || 1;
      const bl = len * (0.12 + rnd() * 0.22);
      // Ast: ungefähr in Laufrichtung, kräftig zur Seite gedreht
      const ex = px + (dx / dl) * bl * 0.6 + (rnd() - 0.5) * bl * 1.3, ey = py + (dy / dl) * bl * 0.6 + (rnd() - 0.6) * bl * 0.8, ez = pz + (dz / dl) * bl * 0.6 + (rnd() - 0.5) * bl * 1.3;
      const bn = this.fractal(BPT, px, py, pz, ex, ey, ez, Math.max(1, Math.min(4, depth - 2)), 0.2);
      this.segments(BPT, bn, core, ink, width * 0.5, life * 0.8, 0.55, 2.2);
      this.stats.branches++;
    }
    if ((o.impact ?? 0) > 0) this.surfaceHit(bx, by, bz, o.impact!, core, 1);
    this.stats.bolts++;
  }

  // ---------- Oberflächen-Reaktion ----------

  /** Berührungspunkt: an Land dunkler Krater, Runen-Schockring, Gesteinsbrocken und Staub; auf dem Wasser Gischtring, Krone und Tropfen */
  surfaceHit(x: number, y: number, z: number, radius: number, core: Color, k = 1, delay = 0) {
    const fx = this.fx, b = fx.brush;
    const s = this.surface;
    const land = s ? s.isLand(x, z) : true;
    const gy = s ? (land ? s.groundY(x, z, y) : s.waterY(x, z)) : y;
    const r = Math.max(0.6, radius);
    // Schockring (Kern) – an Land Runen-Risse, auf See ein heller Druckring
    b.reset().at(x, gy + 0.08, z).rot(rnd() * 6).size(r * 0.2, 1, r * 0.2, r * 1.9, 1, r * 1.9).span(0.42, delay).col(core, 2 * k).fade(0.01, 0.65);
    fx.emit('shock');
    if (land) {
      b.reset().at(x, gy + 0.05, z).rot(rnd() * 6).size(r * 0.4, 1, r * 0.4, r * 1.3, 1, r * 1.3).span(1.6 + r * 0.1, delay).col(this.inkOf(core, C1), 1).fade(0.02, 0.45);
      fx.emit('crater');
      this.burst('rock', x, gy + 0.2, z, 3 * k + r * 0.6, 4 + r, ROCK, bu(5 + r, 0.18 + r * 0.06, undefined, undefined, undefined, delay));
      this.burst('dust', x, gy + 0.3, z, 3 * k + r * 0.4, 2.2 + r * 0.6, DUST, bu(1.2, 0.9 + r * 0.25, 0.9, undefined, undefined, delay));
      this.stats.craters++;
    } else {
      b.reset().at(x, gy + 0.06, z).rot(rnd() * 6).size(r * 0.3, 1, r * 0.3, r * 1.7, 1, r * 1.7).span(1.1, delay).col(FOAM, 1).fade(0.02, 0.55);
      fx.emit('foam');
      b.reset().at(x, gy - 0.1, z).rot(rnd() * 6).size(r * 0.35, r * 0.2, r * 0.35, r * 0.8, r * 1.3, r * 0.8).span(0.75, delay).col(FOAM, 1).fade(0.02, 0.5);
      b.vy = 1.5; b.grav = 4;
      fx.emit('splash');
      this.burst('drop', x, gy + 0.2, z, 5 * k + r, 3 + r * 0.8, FOAM, bu(5 + r * 1.1, 0.2 + r * 0.03, undefined, undefined, 14, delay));
      this.burst('mist', x, gy + 0.4, z, 2 * k + r * 0.3, 1.6 + r * 0.4, FOAM, bu(1.5, 1.1 + r * 0.3, 0.9, undefined, undefined, delay));
      this.stats.splashes++;
    }
    this.burst('spark', x, gy + 0.3, z, 4 * k, 7 + r, core, bu(4, undefined, undefined, undefined, undefined, delay));
    this.stats.impacts++;
  }

  // ---------- Partikelstürme ----------

  /** Partikelsturm einer Art (Funken, Glut, Eis, Tropfen, Gestein, Holzsplitter, Rauch, Nebel, Staub) */
  burst(kind: BurstKind, x: number, y: number, z: number, n: number, speed: number, color: Color, o: Readonly<BurstOpts> = NO_BURST) {
    const fx = this.fx, b = fx.brush;
    const cnt = this.n(n);
    const up = o.up ?? 2, sz = o.size ?? 0.3, spread = o.spread ?? 0.2, focus = o.focus ?? 0;
    const dx0 = o.dirX ?? 0, dy0 = o.dirY ?? 0, dz0 = o.dirZ ?? 0;
    const delay = o.delay ?? 0;
    for (let i = 0; i < cnt; i++) {
      let vx = rnd() - 0.5, vy = rnd() - 0.3, vz = rnd() - 0.5;
      const l = Math.hypot(vx, vy, vz) || 1;
      vx /= l; vy /= l; vz /= l;
      if (focus > 0) { vx = vx * (1 - focus) + dx0 * focus; vy = vy * (1 - focus) + dy0 * focus; vz = vz * (1 - focus) + dz0 * focus; }
      const s = speed * (0.45 + rnd() * 0.75);
      const px = x + (rnd() - 0.5) * spread, py = y + (rnd() - 0.5) * spread, pz = z + (rnd() - 0.5) * spread;
      switch (kind) {
        case 'spark':
          b.reset().at(px, py, pz).vel(vx * s, vy * s + up, vz * s).size(sz * 0.32, sz * 1.8, 1, sz * 0.1, sz * 0.5, 1).span(o.life ?? 0.25 + rnd() * 0.25, delay).col(i % 3 ? color : WHITE, 2.6).fade(0.01, 0.5);
          b.grav = o.grav ?? 10; b.drag = 1.2;
          fx.emit('spark');
          break;
        case 'ember':
          b.reset().at(px, py, pz).vel(vx * s, vy * s + up, vz * s).rot(0, 0, rnd() * 6).spin(0, 0, (rnd() - 0.5) * 6).size(sz, sz, 1, sz * 0.4, sz * 0.4, 1).span(o.life ?? 0.6 + rnd() * 0.6, delay).col(color, 2.2).fade(0.05, 0.6);
          b.grav = o.grav ?? -1.5; b.drag = 1.6; b.flicker = 0.25;
          fx.emit('ember');
          break;
        case 'ice':
          b.reset().at(px, py, pz).vel(vx * s, vy * s + up, vz * s).rot(0, 0, rnd() * 6).spin(0, 0, (rnd() - 0.5) * 10).size(sz, sz, 1, sz * 0.5, sz * 0.5, 1).span(o.life ?? 0.7 + rnd() * 0.5, delay).col(i % 3 ? color : WHITE, 1.8).fade(0.02, 0.5);
          b.grav = o.grav ?? 9; b.drag = 0.8;
          fx.emit('ice');
          break;
        case 'drop':
          b.reset().at(px, py, pz).vel(vx * s * 0.8, Math.abs(vy) * s * 0.5 + up, vz * s * 0.8).size(sz * 0.7, sz * 1.5, 1, sz * 0.5, sz * 1.1, 1).span(o.life ?? 0.7 + rnd() * 0.5, delay).col(color, 1).fade(0.02, 0.4);
          b.grav = o.grav ?? 14; b.drag = 0.4;
          fx.emit('drop');
          break;
        case 'rock': case 'splinter': {
          // viele kleine, wenige große Brocken
          const q = rnd(), r = sz * (0.4 + q * q * 1.0);
          b.reset().at(px, py, pz).vel(vx * s, Math.abs(vy) * s * 0.6 + up, vz * s).rot(rnd() * 6, rnd() * 6, rnd() * 6).spin(rnd() * 10, rnd() * 10).size(kind === 'splinter' ? r * 0.35 : r, kind === 'splinter' ? r * 1.6 : r, kind === 'splinter' ? r * 0.3 : r).span(o.life ?? 1.1 + rnd() * 0.6, delay).col(kind === 'splinter' ? SPLINTER : color, 1).fade(0.01, 0.2);
          b.grav = o.grav ?? 20;
          fx.emit('rock');
          break;
        }
        case 'smoke': case 'mist': case 'dust':
          // Staub trägt die Farbe des Bodens (Sand, Wiese, Pflaster), Rauch und Nebel die des Aufrufers
          if (kind === 'dust' && i === 0 && this.surface?.dust?.(px, pz, DUSTY)) color = DUSTY;
          b.reset().at(px, py, pz).vel(vx * s * 0.5, Math.abs(vy) * s * 0.3 + up, vz * s * 0.5).rot(0, 0, rnd() * 6).spin(0, 0, (rnd() - 0.5) * 1.5).size(sz * 0.5, sz * 0.5, 1, sz * 1.6, sz * 1.6, 1).span(o.life ?? 1 + rnd() * 0.6, delay).col(color, 1).fade(0.08, 0.6);
          b.grav = o.grav ?? -0.4; b.drag = 1.4;
          fx.emit('smoke');
          break;
      }
    }
    this.stats.bursts++;
  }

  // ---------- Spiralen, Trichter, Korona ----------

  /** Aufsteigende Energie-Spirale (Launcher, Wirbel): gewundene Bänder mit dunklem Rauchband dahinter, Glut steigt mit */
  spiral(x: number, y: number, z: number, radius: number, height: number, core: Color, life: number, n = 3, spin = 7) {
    const fx = this.fx, b = fx.brush;
    const ink = this.inkOf(core, C1), tiers = Math.min(4, Math.max(1, Math.round(height / (radius * 3.2))));
    C2.copy(core).lerp(WHITE, 0.4);
    b.reset().at(x, y, z).rot(rnd() * 6).spin(spin * 0.8).size(radius * 0.9, height * 0.3, radius * 0.9, radius * 1.35, height * 1.05, radius * 1.35).span(life * 1.2).col(ink, 1).fade(0.05, 0.5);
    fx.emit('ribbonInk');
    for (let i = 0; i < n; i++) {
      // hohe Wirbel aus gestapelten Zungen: ein einzelnes Band wäre meterbreit und kreuzte sich mit seiner Rückseite zu einem Drahtkorb
      const a0 = (i / n) * Math.PI * 2 + rnd() * 0.3, hs = height / tiers;
      for (let j = 0; j < tiers; j++) {
        const w = radius * (1 + 0.16 * rnd()) * (0.92 + (0.24 * j) / tiers), up = j / tiers;
        b.reset().at(x, y + up * height * 0.94, z).rot(a0 + j * 2.1).spin(spin * (1 + 0.25 * up)).size(w * 0.6, hs * 0.3, w * 0.6, w * 1.12, hs * 1.3, w * 1.12).span(life * (0.8 + 0.2 * rnd()), up * life * 0.22).col(i % 2 ? C2 : core, i % 2 ? 0.75 : 1.25).fade(0.05, 0.6);
        fx.emit('ribbon');
      }
    }
    this.burst('ember', x, y + height * 0.3, z, 5, 1.5, core, bu(height * 1.6, 0.22, undefined, radius * 1.4));
    this.stats.spirals++;
  }

  /** Trichter-Tornado: dunkler Mantel, leuchtender Kern, gewundene Bänder (Wind-Ultimate, Sog, Wirbel) */
  funnel(x: number, y: number, z: number, height: number, radius: number, core: Color, ink: Color, life: number) {
    const fx = this.fx, b = fx.brush;
    b.reset().at(x, y, z).spin(3.5).size(radius * 0.6, height * 0.4, radius * 0.6, radius * 1.12, height, radius * 1.12).span(life).col(ink, 1).fade(0.08, 0.25);
    fx.emit('funnelInk');
    b.reset().at(x, y, z).spin(6).size(radius * 0.5, height * 0.4, radius * 0.5, radius, height * 0.98, radius).span(life).col(core, 1.4).fade(0.08, 0.25);
    fx.emit('funnel');
    b.reset().at(x, y, z).rot(1.3).spin(-8).size(radius * 0.35, height * 0.4, radius * 0.35, radius * 0.72, height * 0.95, radius * 0.72).span(life * 0.96).col(WHITE, 0.9).fade(0.08, 0.25);
    fx.emit('funnel');
    this.stats.funnels++;
  }

  /** Sonnen-Korona: dunkler Hitze-Kontrastring, Flammenkranz (UV-Lauf), züngelnde Bänder – ohne weiße Überstrahlung */
  corona(x: number, y: number, z: number, yaw: number, radius: number, core: Color, accent: Color, life: number) {
    const fx = this.fx, b = fx.brush;
    b.reset().at(x, y, z).rot(yaw, Math.PI / 2, 0).size(radius * 0.8, 1, radius * 0.8, radius * 1.55, 1, radius * 1.55).span(life).col(this.inkOf(accent, C1), 1).fade(0.06, 0.3);
    fx.emit('crater');
    for (let k = 0; k < 3; k++) {
      b.reset().at(x, y, z).rot(yaw, Math.PI / 2, k * 0.7).spin(0, 0, (k % 2 ? -1 : 1) * (0.8 + k * 0.4)).size(radius * (0.9 + k * 0.18), 1, radius * (0.9 + k * 0.18), radius * (1.05 + k * 0.2), 1, radius * (1.05 + k * 0.2)).span(life).col(k === 1 ? core : accent, 1.25 - k * 0.2).fade(0.06, 0.3);
      fx.emit('ring');
    }
    for (let i = 0; i < 6; i++) {
      b.reset().at(x, y, z).rot(yaw + (i / 6) * Math.PI * 2, Math.PI / 2, 0).spin(0, 0, 1.2).size(radius * 0.3, radius * 0.5, radius * 0.3, radius * 0.75, radius * 1.4, radius * 0.75).span(life * 0.9).col(accent, i % 2 ? 1.1 : 0.8).fade(0.08, 0.35);
      fx.emit('ribbon');
    }
    this.stats.coronas++;
  }

  // ---------- Nachbilder, Glas-Schnitte, Schockringe ----------

  /** Silhouettenartiges Blitz-Nachbild einer Figur (Füße bei y): Kopf, Schultern, Flanken, Beine als gezackte Plasma-Umrisse */
  silhouette(x: number, y: number, z: number, yaw: number, core: Color, life = 0.32) {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    // Umriss im Figurenraum (seitlich, Höhe): Kopf oben, Schultern, Hüfte, Füße
    const O = [-0.12, 1.86, 0.12, 1.86, 0.27, 1.5, 0.36, 1.0, 0.18, 0.95, 0.24, 0.05, 0, 0.9, -0.24, 0.05, -0.18, 0.95, -0.36, 1.0, -0.27, 1.5, -0.12, 1.86];
    const ink = this.inkOf(core, C1);
    for (let i = 0; i + 3 < O.length; i += 2) {
      const ax = x + rx * O[i], ay = y + O[i + 1], az = z + rz * O[i];
      const bx = x + rx * O[i + 2], by = y + O[i + 3], bz = z + rz * O[i + 2];
      const n = this.fractal(BPT, ax, ay, az, bx, by, bz, 2, 0.16);
      // feine Risse in der Luft: breiter und heller liefen sie zu einem weißen Männchen zusammen
      this.segments(BPT, n, core, ink, 0.034, life, 0.6, 1.5);
    }
    this.burst('spark', x, y + 1, z, 6, 6, core, bu(1.5, undefined, undefined, 0.8));
    this.stats.silhouettes++;
  }

  /** 3D-Glas-Schnittflächen in der Luft: Splitter-Ebenen mit Runen-Rissen, die aufreißen und auseinanderdriften */
  glass(x: number, y: number, z: number, yaw: number, n: number, size: number, core: Color, life = 0.9) {
    const fx = this.fx, b = fx.brush;
    const cnt = this.n(n);
    // dunkler Raum hinter dem zerspringenden Glas (Tusche-Mantel): ein senkrechter Riss ins Schwarze
    b.reset().at(x, y, z).rot(yaw, Math.PI / 2, rnd() * 6).size(size * 0.3, 1, size * 0.3, size * 1.5, 1, size * 1.5).span(life * 0.8).col(this.inkOf(core, C1), 1).fade(0.01, 0.5);
    fx.emit('crater');
    for (let i = 0; i < cnt; i++) {
      const a = yaw + (rnd() - 0.5) * 2.4, d = rnd() * size * 1.4;
      const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d, py = y + (rnd() - 0.3) * size;
      const s = size * (0.35 + rnd() * 0.6);
      b.reset().at(px, py, pz).rot(rnd() * 6, (rnd() - 0.5) * 2.4, (rnd() - 0.5) * 2.4).spin((rnd() - 0.5) * 2, (rnd() - 0.5) * 2, (rnd() - 0.5) * 2).vel((rnd() - 0.5) * 3, rnd() * 1.5, (rnd() - 0.5) * 3).size(s * 0.6, s * 0.6, s * 0.6, s, s, s).span(life * (0.7 + rnd() * 0.5)).col(i % 3 ? core : WHITE, 1.8).fade(0.01, 0.45);
      fx.emit('glass');
    }
    this.stats.glass++;
  }

  // ---------- 4.6I: Bausteine der Ultimate-Kino-Regie ----------

  /**
   * Pfeilförmiger Luftdruck-Kegel (Mach-Konus) vor einem stürzenden Körper: Spitze an (x, y, z), Öffnung entgegen der Flugrichtung (dx, dy, dz),
   * zwei Schichten (heller Stoß-Kern, weiter Kegel in Farbe) und ein Druckring am Kegelrand. Lebensdauer kurz – je Bild neu ausgestoßen, folgt
   * er dem Körper.
   */
  machCone(x: number, y: number, z: number, dx: number, dy: number, dz: number, length: number, radius: number, core: Color, life = 0.06) {
    const fx = this.fx, b = fx.brush;
    const l = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / l, uy = dy / l, uz = dz / l;
    const yaw = Math.atan2(ux, uz), pitch = Math.acos(Math.max(-1, Math.min(1, uy)));
    // Grundfläche liegt `length` hinter der Spitze (Spitze = y 1 der Grundform)
    b.reset().at(x - ux * length, y - uy * length, z - uz * length).rot(yaw, pitch, 0).size(radius, length, radius).span(life).col(WHITE, 1.7).fade(0.01, 0.6);
    fx.emit('cone');
    const L2 = length * 1.5;
    b.reset().at(x - ux * L2, y - uy * L2, z - uz * L2).rot(yaw, pitch, 0).size(radius * 1.6, L2, radius * 1.6).span(life * 1.2).col(core, 1.2).fade(0.01, 0.6);
    fx.emit('cone');
    b.reset().at(x - ux * length * 0.98, y - uy * length * 0.98, z - uz * length * 0.98).rot(yaw, pitch, 0).size(radius * 0.9, 1, radius * 0.9, radius * 1.25, 1, radius * 1.25).span(life * 1.5).col(core, 1.4).fade(0.01, 0.6);
    fx.emit('shock');
  }

  /**
   * Spiralförmig aufreißende Wolkendecke über (x, y, z): drei dunkle Wolkenarme (Tusche-Sicheln in mehreren Radien, zur Spirale versetzt) mit
   * leuchtenden Rändern, die sich drehen und nach außen öffnen; dazu dunkle Ballen am Rand. Die Öffnung selbst zeigt der Himmel (`uRift`).
   */
  skyVortex(x: number, y: number, z: number, radius: number, core: Color, ink: Color, life: number, spin = 0.5, delay = 0) {
    const fx = this.fx, b = fx.brush;
    for (let arm = 0; arm < 3; arm++) {
      for (let k = 0; k < 3; k++) {
        const r = radius * (0.45 + k * 0.32);
        const a = (arm / 3) * Math.PI * 2 + k * 0.85;
        // flache Sichel in der Waagrechten, von unten gesehen ein gekrümmter Wolkenarm; wächst und öffnet sich
        b.reset().at(x, y + k * 3, z).rot(a, 0, 0).spin(spin * (1 + k * 0.3)).size(r * 0.55, 1, r * 0.55, r, 1, r).span(life, delay + k * 0.02).col(ink, 1).fade(0.12, 0.35);
        b.ease = 1;
        fx.emit('sickleInk');
        if (k > 0) {
          b.reset().at(x, y + k * 3 - 0.5, z).rot(a + 0.12, 0, 0).spin(spin * (1 + k * 0.3)).size(r * 0.5, 1, r * 0.5, r * 0.96, 1, r * 0.96).span(life * 0.9, delay + k * 0.02).col(core, 0.9).fade(0.12, 0.4);
          fx.emit('sickle');
        }
      }
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = radius * (1.15 + 0.2 * (i % 2));
      b.reset().at(x + Math.sin(a) * r, y + 2 + (i % 3), z + Math.cos(a) * r).rot(0, 0, i).spin(0, 0, 0.3).size(radius * 0.25, radius * 0.25, 1, radius * 0.45, radius * 0.45, 1).span(life, delay).col(ink, 1).fade(0.15, 0.35);
      fx.emit('smoke');
    }
  }

  /**
   * Lokale Aura der Vorbereitung um eine Figur (Füße bei y): aufsteigende Glut und Funken auf Spiralbahnen, ein enger Lichtring am Boden –
   * klein und kurzlebig, damit die Nahaufnahme das Gesicht nicht überstrahlt (Ring außerhalb 0,9 m).
   */
  auraSwirl(x: number, y: number, z: number, core: Color, accent: Color, k = 1, life = 0.12) {
    const fx = this.fx, b = fx.brush;
    const n = this.n(3 * k);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, r = 0.9 + rnd() * 0.9, h = rnd() * 1.6;
      const ta = a + Math.PI / 2, sp = 2.5 + rnd() * 2;
      b.reset().at(x + Math.sin(a) * r, y + h, z + Math.cos(a) * r).vel(Math.sin(ta) * sp, 2.4 + rnd() * 2.6, Math.cos(ta) * sp).size(0.12, 0.12, 1, 0.04, 0.04, 1).span(life * (0.7 + rnd() * 0.6)).col(i % 2 ? core : accent, 2.4).fade(0.05, 0.5);
      b.grav = -2; b.drag = 1;
      fx.emit('ember');
    }
    b.reset().at(x, y + 0.04, z).rot(rnd() * 6).spin(3).size(0.9, 1, 0.9, 1.5, 1, 1.5).span(life).col(accent, 1.2 * k).fade(0.05, 0.5);
    fx.emit('ring');
  }

  /** Senkrechter oder liegender Druckring mit dunklem Saum (Clash, Überschall, Kollaps) */
  pressureRing(x: number, y: number, z: number, yaw: number, vertical: boolean, radius: number, core: Color, life = 0.4, vx = 0, vz = 0) {
    const fx = this.fx, b = fx.brush;
    const pitch = vertical ? Math.PI / 2 : 0;
    b.reset().at(x, y, z).rot(yaw, pitch, 0).vel(vx, 0, vz).size(radius * 0.25, 1, radius * 0.25, radius * 1.15, 1, radius * 1.15).span(life * 1.2).col(this.inkOf(core, C1), 1).fade(0.01, 0.5);
    fx.emit('crater');
    b.reset().at(x, y, z).rot(yaw, pitch, 0).vel(vx, 0, vz).size(radius * 0.2, 1, radius * 0.2, radius, 1, radius).span(life).col(core, 2.2).fade(0.01, 0.6);
    fx.emit('shock');
  }
}
