// 6.0 – Formen des Grasteppichs (`grassCarpet.ts`): fertige, indizierte Büschel je Landschaft mit denselben Eckpunkt-Merkmalen wie der übrige Bewuchs (Farbe,
// Windgewicht, Oberfläche), also ohne neues Programm. Farben sind fertige Grundfarben (linear) rund um das Grün des Bodens; die Instanzfarbe trägt nur noch die
// Abweichung der Wiese an dieser Stelle (`meadowTint`). So steht jeder Halm im Ton der Fläche, aus der er wächst.
import { BufferAttribute, BufferGeometry, Color } from 'three';
import type { IslandStyle } from '../data/regions';
import { markShared } from '../render/dispose';
import { hashId, seeded } from './waves';
import { meadowBase } from './islands600/mats600';
import { biomePal, type Biome } from './vegetation';

/** Kantenlänge einer Zelle (m): die Büschel füllen sie samt etwas Überlappung */
export const CARPET_CELL = 0.6;
/** nah (gebogene Halme), mittel und fern (weniger, breitere Halme), hoher Schopf, Kraut (Klee und Blüten) */
export const TUFT = { nah: 0, mittel: 1, fern: 2, schopf: 3, kraut: 4 } as const;
export const TUFTS = 5;

/** Landschaft: Anteil dürrer Halme, Halmlänge, Blütenreichtum */
const LOOK: Record<IslandStyle, [dry: number, len: number, bloom: number]> = {
  tropisch: [0.07, 1.1, 1], atoll: [0.1, 0.9, 0.8], festland: [0.13, 1, 1], weinland: [0.42, 1.05, 1], kreide: [0.2, 0.9, 1.2], nord: [0.17, 1, 0.8],
  nebel: [0.24, 1.1, 0.5], klippe: [0.32, 1, 0.7], sturm: [0.28, 1.05, 0.4], glut: [0.5, 0.8, 0.35], schlund: [0.12, 1, 0.8],
};

/** Sammelt Halme, Blätter und Blüten in eine indizierte Form (auch für die Kleinpflanzen in `islands600/flora600.ts`) */
export class Mesher {
  pos: number[] = []; nor: number[] = []; col: number[] = []; wind: number[] = []; idx: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: Color, k: number, w: number): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nor.push(nx / l, ny / l, nz / l); this.col.push(c.r * k, c.g * k, c.b * k); this.wind.push(w);
    return this.wind.length - 1;
  }
  tri(a: number, b: number, c: number, both = true): void { this.idx.push(a, b, c); if (both) this.idx.push(a, c, b); }
  /** Ein Halm: wächst senkrecht, neigt sich zur Spitze; die Normalen laufen über die Breite auseinander (wirkt gerundet) und zeigen überwiegend nach oben */
  blade(x: number, z: number, h: number, w: number, dir: number, lean: number, seg: number, c: Color, root: number, tip: number, tipCol: Color | null = null): void {
    const dx = Math.cos(dir), dz = Math.sin(dir), sx = -dz, sz = dx;
    let a = -1, b = -1;
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, off = lean * h * Math.pow(t, 1.8), y = h * t * (1 - 0.22 * lean * t * t), W = w * 0.5 * (1 - 0.35 * t), f = root + (tip - root) * Math.pow(t, 0.75), wd = h * 0.34 * Math.pow(t, 1.5), cc = tipCol && t > 0.7 ? tipCol : c;
      if (k === seg) { const q = this.vert(x + dx * off, y, z + dz * off, dx * 0.25, 1, dz * 0.25, cc, f, wd); this.tri(a, b, q); return; }
      const l = this.vert(x + dx * off - sx * W, y, z + dz * off - sz * W, -sx * 0.45 + dx * 0.25, 1, -sz * 0.45 + dz * 0.25, cc, f, wd), r = this.vert(x + dx * off + sx * W, y, z + dz * off + sz * W, sx * 0.45 + dx * 0.25, 1, sz * 0.45 + dz * 0.25, cc, f, wd);
      if (k) { this.tri(a, b, l); this.tri(b, r, l); }
      a = l; b = r;
    }
  }
  /** Kurzes Blatt in der Höhe (Rispe, Ähre, Granne): `tilt` = Neigung gegen die Senkrechte (rad), `h` = Höhe der Pflanze für den Wind */
  sprig(x: number, y: number, z: number, len: number, w: number, dir: number, tilt: number, c: Color, k: number, h: number, seg = 1): void {
    const dx = Math.cos(dir), dz = Math.sin(dir), sx = -dz * w * 0.5, sz = dx * w * 0.5, s = Math.sin(tilt) * len, u = Math.cos(tilt) * len, wd = h * 0.34;
    if (seg === 1) { const l = this.vert(x - sx, y, z - sz, dx * 0.4 - sx, 1, dz * 0.4 - sz, c, k * 0.85, wd), r = this.vert(x + sx, y, z + sz, dx * 0.4 + sx, 1, dz * 0.4 + sz, c, k * 0.85, wd), t = this.vert(x + dx * s, y + u, z + dz * s, dx * 0.4, 1, dz * 0.4, c, k * 1.1, wd); this.tri(l, r, t); return; }
    const m = 0.42, f = this.vert(x, y, z, dx * 0.4, 1, dz * 0.4, c, k * 0.72, wd), l = this.vert(x + dx * s * m - sx, y + u * m, z + dz * s * m - sz, dx * 0.4 - sx * 30, 1, dz * 0.4 - sz * 30, c, k, wd), r = this.vert(x + dx * s * m + sx, y + u * m, z + dz * s * m + sz, dx * 0.4 + sx * 30, 1, dz * 0.4 + sz * 30, c, k * 0.92, wd), t = this.vert(x + dx * s, y + u, z + dz * s, dx * 0.4, 1, dz * 0.4, c, k * 1.12, wd);
    this.tri(f, r, l); this.tri(l, r, t);
  }
  /** Kleeblatt: drei herzförmige Blättchen, flach über dem Boden */
  clover(x: number, y: number, z: number, r: number, turn: number, c: Color): void {
    for (let q = 0; q < 3; q++) {
      const a = turn + q * 2.094, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, w = y * 0.25;
      const m = this.vert(x + dx * r * 0.08, y, z + dz * r * 0.08, 0, 1, 0, c, 0.7, w), l = this.vert(x + dx * r * 0.75 + sx * r * 0.5, y + r * 0.22, z + dz * r * 0.75 + sz * r * 0.5, sx * 0.4, 1, sz * 0.4, c, 1.12, w);
      const n = this.vert(x + dx * r * 0.88, y + r * 0.06, z + dz * r * 0.88, 0, 1, 0, c, 1, w), o = this.vert(x + dx * r * 0.75 - sx * r * 0.5, y + r * 0.22, z + dz * r * 0.75 - sz * r * 0.5, -sx * 0.4, 1, -sz * 0.4, c, 1.12, w);
      this.tri(m, l, n); this.tri(m, n, o);
    }
  }
  /** Blüte: Stängel mit leicht geneigtem Kranz aus Blütenblättern und dunkler Mitte */
  flower(x: number, z: number, h: number, r: number, petals: number, dir: number, stem: Color, c: Color, eye: Color): void {
    this.blade(x, z, h, 0.007, dir, 0.18, 2, stem, 0.6, 1);
    const X = x + Math.cos(dir) * h * 0.18, Z = z + Math.sin(dir) * h * 0.18, y = h * 0.96, w = h * 0.34, tx = Math.cos(dir) * 0.45, tz = Math.sin(dir) * 0.45, at = (px: number, pz: number, up: number): number => y + up - px * tx - pz * tz;
    for (let q = 0; q < petals; q++) {
      const a = dir + (q / petals) * 6.2832, b = Math.PI / petals, p = (ang: number, rr: number, up: number, k: number): number => { const px = Math.cos(ang) * rr, pz = Math.sin(ang) * rr; return this.vert(X + px, at(px, pz, up), Z + pz, tx, 1, tz, c, k, w); };
      const m = p(a, r * 0.12, 0, 0.72), l = p(a + b * 0.8, r * 0.72, r * 0.16, 0.96), o = p(a, r, r * 0.1, 1.08), n = p(a - b * 0.8, r * 0.72, r * 0.16, 0.96);
      this.tri(m, l, o); this.tri(m, o, n);
    }
    const e: number[] = []; for (let q = 0; q < 5; q++) { const px = Math.cos(q * 1.2566) * r * 0.24, pz = Math.sin(q * 1.2566) * r * 0.24; e.push(this.vert(X + px, at(px, pz, r * 0.12), Z + pz, tx, 1, tz, eye, 1, w)); }
    this.tri(e[0], e[1], e[2]); this.tri(e[0], e[2], e[3]); this.tri(e[0], e[3], e[4]);
  }
  /** `surf`: Oberfläche im Bewuchs-Shader (2 = durchleuchtetes Grün, 0 = Stein) */
  build(surf = 2): BufferGeometry {
    const n = this.wind.length, g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3)); g.setAttribute('aWind', new BufferAttribute(new Float32Array(this.wind), 1));
    g.setAttribute('aSurf', new BufferAttribute(new Float32Array(n).fill(surf), 1)); g.setAttribute('aBk', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setIndex(new BufferAttribute(Uint16Array.from(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox();
    return markShared(g);
  }
}

const cache = new Map<string, BufferGeometry>();
export function tuftGeo(style: IslandStyle, biome: Biome, kind: number): BufferGeometry {
  const key = `${style}:${kind}`;
  let g = cache.get(key);
  if (!g) { g = makeTuft(style, biome, kind); cache.set(key, g); }
  return g;
}

function makeTuft(style: IslandStyle, biome: Biome, kind: number): BufferGeometry {
  // nah, mittel und fern ziehen dieselben Zufallszahlen: die gröberen Stufen sind Auszüge der feinen, der Wechsel fällt nicht auf
  const lawn = kind <= TUFT.fern, rnd = seeded(hashId(`teppich600:${style}:${lawn ? 'wiese' : kind}`)), M = new Mesher(), pal = biomePal(biome), [dry, len, bloom] = LOOK[style] ?? LOOK.festland;
  const base = meadowBase(style), L = (c: Color): number => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, lum = L(base);
  // Halmfarben: Boden-Grün, daneben die Gräser der Landschaft auf dessen Helligkeit gezogen; dürre Halme strohgelb und heller
  const tone = (hex: string, k: number, toBase: number): Color => { const c = new Color(hex); return c.multiplyScalar((lum * k) / Math.max(L(c), 1e-3)).lerp(base.clone().multiplyScalar(k), toBase); };
  const fresh = [tone(pal.grass[0], 1.05, 0.55), tone(pal.grass[1], 1.25, 0.5), tone(pal.grass[2], 0.85, 0.45), base.clone().multiplyScalar(1.1), base.clone().multiplyScalar(0.95)];
  const straw = [tone(pal.reed, 1.9, 0.12), tone(pal.reed, 1.45, 0.25)], pick = (): Color => (rnd() < dry ? straw[rnd() < 0.5 ? 0 : 1] : fresh[Math.floor(rnd() * fresh.length)]);
  const E = CARPET_CELL * 0.62, mean = new Color(0, 0, 0);
  for (const f of fresh) mean.add(f.clone().multiplyScalar((1 - dry) / fresh.length));
  for (const f of straw) mean.add(f.clone().multiplyScalar(dry / 2));
  if (lawn) {
    // rund 830 Halme je Quadratmeter um die Figur: von Augenhöhe schließt sich der Teppich, dazwischen bleibt nur Schatten
    const n = 300, step = kind === TUFT.nah ? 1 : kind === TUFT.mittel ? 3 : 6;
    let take = 0;
    for (let i = 0; i < n; i++) {
      const x = (rnd() * 2 - 1) * E, z = (rnd() * 2 - 1) * E, h = (0.07 + Math.pow(rnd(), 1.5) * 0.165) * len, w = 0.0065 + rnd() * 0.007, dir = rnd() * 6.2832, lean = 0.25 + rnd() * 0.85, c = pick(), sh = 0.82 + rnd() * 0.36;
      if ((take += 1) < step) continue;
      take -= step;
      // gröbere Stufen: jeder Halm steht für mehrere, seine Farbe rückt zum Mittel der Wiese (einzelne helle oder dürre Halme würden dort zu gelben Schnipseln)
      const wide = kind === TUFT.nah ? 1 : kind === TUFT.mittel ? 2.2 : 3.6, far = kind === TUFT.fern ? 0.7 : kind === TUFT.mittel ? 0.35 : 0, C = far ? c.clone().lerp(mean, far) : c, q = 1 + (sh - 1) * (1 - far * 0.6);
      M.blade(x, z, h, w * wide, dir, lean, kind === TUFT.nah ? 3 : 1, C, [0.42, 0.62, 0.74][kind] * q, [1.62, 1.36, 1.16][kind] * q);
    }
  } else if (kind === TUFT.schopf) {
    for (let i = 0; i < 26; i++) {
      const a = rnd() * 6.2832, q = Math.sqrt(rnd()) * 0.13, ear = rnd() < 0.2 + dry * 0.5, h = (0.2 + Math.pow(rnd(), 1.3) * 0.36) * len * (ear ? 1.3 : 1), c = ear ? straw[1] : pick(), sh = 0.84 + rnd() * 0.32;
      M.blade(Math.cos(a) * q, Math.sin(a) * q, h, ear ? 0.009 : 0.012 + rnd() * 0.01, a + (rnd() - 0.5) * 1.4, 0.3 + rnd() * 0.75, 3, c, 0.36 * sh, 1.22 * sh);
      if (ear) for (let e = 0; e < 4; e++) M.blade(Math.cos(a) * (q + h * 0.2) + (rnd() - 0.5) * 0.03, Math.sin(a) * (q + h * 0.2) + (rnd() - 0.5) * 0.03, h * (0.92 + e * 0.05), 0.012, rnd() * 6.28, 0.35, 2, straw[0], 0.5, 1.15);
    }
  } else {
    const leaf = tone(pal.leaf[0], 0.95, 0.35), stem = tone(pal.grass[2], 0.9, 0.4), blooms = pal.flowers.map((f) => new Color(f).multiplyScalar(0.82)), eye = new Color('#8a5a18');
    for (let i = 0; i < 24; i++) M.clover((rnd() * 2 - 1) * E, 0.028 + rnd() * 0.045, (rnd() * 2 - 1) * E, 0.014 + rnd() * 0.012, rnd() * 6.28, leaf);
    const kinds = [blooms[Math.floor(rnd() * blooms.length)], blooms[Math.floor(rnd() * blooms.length)]];
    for (let i = 0; i < Math.round(7 * bloom); i++) { const k = i % 3 === 0 ? 1 : 0; M.flower((rnd() * 2 - 1) * E, (rnd() * 2 - 1) * E, 0.11 + rnd() * 0.15, k ? 0.014 + rnd() * 0.006 : 0.02 + rnd() * 0.01, k ? 5 : 8, rnd() * 6.28, stem, kinds[k], eye); }
  }
  return M.build(kind === TUFT.mittel ? 2.2 : kind === TUFT.fern ? 2.36 : 2);
}

// ---------- Farbe der Wiese ----------

// Nachbildung der großflächigen Farbflecken aus dem Boden-Shader (render/toon.ts: DETAIL_FRAG.grass und der Tropenboden in HARBOR_COLOR_GLSL)
const fr = (v: number): number => v - Math.floor(v), ss = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function h2(x: number, y: number): number { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); }
export function n2(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1);
  return a + (b - a) * f + (c - a + (a - b - c + d) * f) * g;
}
const f2 = (x: number, y: number): number => n2(x, y) * 0.5 + n2(x * 2.03, y * 2.03) * 0.3 + n2(x * 4.1, y * 4.1) * 0.2;
function h3(x: number, y: number, z: number): number { const a = fr(x * 0.3183099 + 0.1) * 17, b = fr(y * 0.3183099 + 0.1) * 17, c = fr(z * 0.3183099 + 0.1) * 17; return fr(a * b * c * (a + b + c)); }
/** Schichten des Raumrauschens liegen bei festem z: zwei Ebenen, dazwischen gemischt */
function n3(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let f = x - i, g = y - j, e = z - k; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); e = e * e * (3 - 2 * e);
  let r = 0;
  for (let q = 0; q < 2; q++) {
    const w = q ? e : 1 - e; if (w === 0) continue;
    const a = h3(i, j, k + q), b = h3(i + 1, j, k + q), c = h3(i, j + 1, k + q), d = h3(i + 1, j + 1, k + q);
    r += w * (a + (b - a) * f + (c - a + (a - b - c + d) * f) * g);
  }
  return r;
}
const f3 = (x: number, y: number, z: number): number => n3(x, y, z) * 0.55 + n3(x * 2.13 + 7.1, y * 2.13 + 7.1, z * 2.13 + 7.1) * 0.3 + n3(x * 4.71 + 2.3, y * 4.71 + 2.3, z * 4.71 + 2.3) * 0.15;

/**
 * Faktoren der Wiese an einer Stelle gegen ihre Grundfarbe (r, g, b in `out[o …]`) – Weltlage für die Trocken- und Dunkelflecken, Insellage für Erde, Moos und
 * dürre Stellen. Rückgabe: Anteil Erde (0 … 1), dort wächst weniger.
 */
export function meadowTint(x: number, z: number, lx: number, lz: number, out: Float32Array, o: number): number {
  const m = ss(0.35, 0.75, f2(x * 0.035, z * 0.035)), p = 1 + (f2(x * 0.018 + 11, z * 0.018 + 11) - 0.5) * 0.55, d = ss(0.55, 0.8, f2(x * 0.03 + 5, z * 0.03 + 5)) * 0.75, q = p * (1 + (n2(x * 0.45, z * 0.45) - 0.5) * 0.24);
  let r = (0.72 + 0.73 * m) * (1 - 0.26 * d) * q, g = (0.92 + 0.36 * m) * (1 - 0.16 * d) * q, b = (0.72 - 0.02 * m) * (1 - 0.3 * d) * q;
  const ta = f3(lx * 0.085, lz * 0.085, 31), tb = f3(lx * 0.29, lz * 0.29, 33), te = ss(0.54, 0.78, ta + 0.3 * (tb - 0.5)), tm = ss(0.52, 0.76, tb) * (1 - te), ty = ss(0.6, 0.82, f3(lx * 0.045, lz * 0.045, 37)), tg = n3(lx * 0.75, lz * 0.75, 41);
  // die Erdflecken selbst färben nur den Boden: Halme darin bleiben grün, nur etwas trockener
  r *= (1 + 0.45 * ty * 0.75) * (1 - 0.44 * tm * 0.7) * (1 + 0.12 * te) * (0.8 + 0.34 * tg); g *= (1 + 0.06 * ty * 0.75) * (1 - 0.3 * tm * 0.7) * (1 - 0.06 * te) * (0.9 + 0.18 * tg); b *= (1 + 0.15 * ty * 0.75) * (1 - 0.38 * tm * 0.7) * (0.78 + 0.18 * tg);
  out[o] = r; out[o + 1] = g; out[o + 2] = b;
  return te;
}
