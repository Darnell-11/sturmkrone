// 6.0 – Kleinpflanzen und Steinchen der Inseln: Wildgras, Wiesenblumen, Feldfrüchte und Kiesel als fertige, indizierte Formen mit gebogenen Einzelhalmen, Blüten
// aus Blütenblättern und rund geschliffenen Steinen. Farben stehen linear in den Eckpunkten und sind Naturtöne (Gras reflektiert viel Gelb und kaum Blau:
// die Landschafts-Paletten der alten Formen ergaben türkisgrünes Plastik). Material, Wind und Ausdünnen kommen vom übrigen Bewuchs, kein neues Programm.
import { Color, IcosahedronGeometry, type BufferGeometry } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Mesher } from '../grassCarpetGeo';
import { biomePal, rawProto, type Biome, type Proto } from '../vegetation';

type Rnd = () => number;
const TAU = Math.PI * 2;
const pick = <T>(a: readonly T[], rnd: Rnd): T => a[Math.floor(rnd() * a.length)];

/** Laubgrün auf natürliche Anteile ziehen: Rot 45 – 70 % des Grüns, Blau höchstens 20 % (goldene, braune und graue Töne bleiben) */
export function leafTone(hex: string, rnd: Rnd, k = 1): Color {
  const c = new Color(hex);
  if (c.g > c.r * 1.12) { c.r = Math.max(c.r, c.g * (0.44 + rnd() * 0.26)); c.b = Math.min(c.b, c.g * (0.12 + rnd() * 0.08)); c.multiplyScalar(0.8); }
  return c.multiplyScalar(k);
}

/** Breites, gewölbtes Blatt (Kohl, Rosetten): runder Umriss, Mulde in der Mitte, helle Rippe */
function blatt(M: Mesher, x: number, y: number, z: number, len: number, w: number, dir: number, tilt: number, curl: number, c: Color, k0: number, k1: number, rnd: Rnd): void {
  const dx = Math.cos(dir), dz = Math.sin(dir), rows = 5, ids: number[] = [], wave = rnd() * 6;
  for (let r = 0; r <= rows; r++) {
    const t = r / rows, a = tilt + curl * t, W = w * Math.sin(Math.PI * Math.min(0.94, 0.16 + t * 0.84)) * 0.5, X = x + dx * Math.sin(tilt + curl * t * 0.5) * len * t, Z = z + dz * Math.sin(tilt + curl * t * 0.5) * len * t, Y = y + Math.cos(tilt + curl * t * 0.5) * len * t, k = k0 + (k1 - k0) * t;
    for (const s of [-1, 0, 1]) { const cup = s ? W * 0.45 + Math.sin(t * 9 + wave + s) * W * 0.12 : 0; ids.push(M.vert(X - dz * W * s - dx * Math.cos(a) * cup, Y + Math.sin(a) * cup, Z + dx * W * s - dz * Math.cos(a) * cup, -dx * Math.cos(a) + dz * s * 0.5, Math.sin(a) + 0.35, -dz * Math.cos(a) - dx * s * 0.5, c, k * (s ? 1 : 1.12), Y * 0.12)); }
  }
  for (let r = 0; r < rows; r++) for (let q = 0; q < 2; q++) { const a = ids[r * 3 + q], b = ids[r * 3 + q + 1], d = ids[r * 3 + 3 + q], e = ids[r * 3 + 4 + q]; M.tri(a, b, e); M.tri(a, e, d); }
}

/** Wildgras-Horst: überhängende Halme, dazwischen dürre und Rispen (0 niedrig und dicht, 1 mit Rispen, 2 hoch und licht) */
export function wildGras(biome: Biome, v: number): Proto {
  const k = ((v % 3) + 3) % 3;
  return rawProto(`insel:gras:${biome}:${k}`, (rnd) => {
    const M = new Mesher(), pal = biomePal(biome), n = [46, 38, 32][k], H = [0.34, 0.46, 0.62][k], straw = leafTone(pal.reed, rnd, 0.95);
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.12, dry = rnd() < 0.16, h = H * (0.5 + rnd() * 0.62), sh = 0.8 + rnd() * 0.4, c = dry ? straw : leafTone(rnd() < 0.8 ? pick(pal.grass, rnd) : pal.leaf[2], rnd);
      M.blade(Math.cos(a) * q, Math.sin(a) * q, h, 0.009 + rnd() * 0.009, a + (rnd() - 0.5) * 1.2, 0.3 + rnd() * 0.95, 3, c, 0.4 * sh, 1.16 * sh);
    }
    for (let i = 0; i < [2, 6, 5][k]; i++) {
      const a = rnd() * TAU, q = rnd() * 0.08, h = H * (1.15 + rnd() * 0.4), x = Math.cos(a) * q, z = Math.sin(a) * q, l = 0.1 + rnd() * 0.25;
      M.blade(x, z, h, 0.006, a, l, 3, straw, 0.5, 1.1);
      for (let e = 0; e < 5; e++) M.sprig(x + Math.cos(a) * l * h * (0.55 + e * 0.1), h * (0.72 + e * 0.055), z + Math.sin(a) * l * h * (0.55 + e * 0.1), 0.05 - e * 0.005, 0.009, a + e * 2.4, 0.75, straw, 1.15, h);
    }
    return M.build();
  }, { near: 90, cast: false, outline: false, soft: true });
}

/** Wiesenblumen: Margeriten, Mohn, Glockenblumen-Kerzen – je Horst eine Hauptfarbe, Blätter am Fuß */
export function wiesenBlume(biome: Biome, v: number): Proto {
  const k = ((v % 3) + 3) % 3;
  return rawProto(`insel:blume:${biome}:${k}`, (rnd) => {
    const M = new Mesher(), pal = biomePal(biome), stem = leafTone(pal.grass[2], rnd, 0.85), eye = new Color(k === 1 ? '#2a2018' : '#b8811e'), main = new Color(pal.flowers[(k * 2 + 1) % pal.flowers.length]).multiplyScalar(0.8), side = new Color(pal.flowers[(k + 3) % pal.flowers.length]).multiplyScalar(0.8);
    for (let i = 0; i < 22; i++) { const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.2; M.blade(Math.cos(a) * q, Math.sin(a) * q, 0.1 + rnd() * 0.16, 0.012 + rnd() * 0.01, a, 0.2 + rnd() * 0.5, 3, leafTone(pal.grass[i % 3], rnd), 0.45, 1.1); }
    for (let i = 0; i < 7 - k; i++) {
      const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.24, x = Math.cos(a) * q, z = Math.sin(a) * q, h = 0.26 + rnd() * 0.24, c = rnd() < 0.8 ? main : side;
      if (k < 2) { M.flower(x, z, h, k ? 0.034 + rnd() * 0.01 : 0.026 + rnd() * 0.01, k ? 5 : 11, a, stem, c, eye); continue; }
      M.blade(x, z, h * 1.35, 0.009, a, 0.08, 2, stem, 0.55, 1);
      for (let e = 0; e < 14; e++) { const t = e / 14; M.sprig(x + Math.cos(a) * 0.05 * h, h * (0.62 + t * 0.7), z + Math.sin(a) * 0.05 * h, 0.034 * (1 - t * 0.65), 0.015 * (1 - t * 0.5), a + e * 2.4, 0.35, c, 0.8 + t * 0.35, h); }
    }
    return M.build();
  }, { near: 85, cast: false, outline: false, soft: true });
}

export type Frucht = 'weizen' | 'stoppel' | 'kohl' | 'reis' | 'lavendel';
/** Feldfrüchte: Weizen mit nickenden Ähren und Grannen, Stoppeln, Kohlköpfe, junger Reis, Lavendelkissen (Grundfläche rund 0,8 m) */
export function frucht(art: Frucht, v: number): Proto {
  const k = ((v % 3) + 3) % 3;
  return rawProto(`insel:feld:${art}:${k}`, (rnd) => {
    const M = new Mesher(), C = (h: string, s = 1): Color => new Color(h).multiplyScalar(s);
    if (art === 'weizen') {
      const gold = [C('#d9b465'), C('#cda553'), C('#e3c47c')], halm = [C('#b99a50'), C('#a89a52')];
      const wind = rnd() * TAU;
      for (let i = 0; i < 40; i++) {
        const x = (rnd() * 2 - 1) * 0.42, z = (rnd() * 2 - 1) * 0.42, h = 0.74 + rnd() * 0.24, a = wind + (rnd() - 0.5) * 2.2, l = 0.1 + rnd() * 0.14, c = pick(gold, rnd), sh = 0.86 + rnd() * 0.28;
        M.blade(x, z, h, 0.0085, a, l, 1, pick(halm, rnd), 0.38, 1.05 * sh);
        const X = x + Math.cos(a) * l * h * 0.92, Z = z + Math.sin(a) * l * h * 0.92, y = h * 0.93;
        // Ähre: drei schmale Blätter über Kreuz, dazu Grannen
        for (let e = 0; e < 3; e++) M.sprig(X, y, Z, 0.1, 0.021, a + e * 1.047, 0.2 + (e ? 0 : 0.14), c, sh * (1 - e * 0.07), h, 2);
        for (let e = 0; e < 3; e++) M.sprig(X, y + 0.05, Z, 0.09, 0.0035, a + 0.5 + e * 2.1, 0.32, c, sh * 1.15, h);
      }
      for (let i = 0; i < 10; i++) M.blade((rnd() * 2 - 1) * 0.42, (rnd() * 2 - 1) * 0.42, 0.34 + rnd() * 0.24, 0.012, rnd() * TAU, 0.6 + rnd() * 0.5, 2, pick(halm, rnd), 0.4, 1.05);
    } else if (art === 'stoppel') {
      for (let i = 0; i < 44; i++) M.blade((rnd() * 2 - 1) * 0.5, (rnd() < 0.5 ? -0.22 : 0.22) + (rnd() - 0.5) * 0.1, 0.1 + rnd() * 0.1, 0.0085, rnd() * TAU, rnd() * 0.3, 1, C(pick(['#c9ab66', '#b8975a', '#d8c084'], rnd)), 0.5, 1.1);
      for (let i = 0; i < 12; i++) M.sprig((rnd() * 2 - 1) * 0.5, 0.02 + rnd() * 0.02, (rnd() * 2 - 1) * 0.5, 0.2 + rnd() * 0.16, 0.007, rnd() * TAU, 1.45, C('#cfb678'), 1, 0);
    } else if (art === 'kohl') {
      for (let r = 0; r < 4; r++) for (let i = 0; i < 6; i++) { const a = (i / 6 + r * 0.29) * TAU + rnd() * 0.35, s = 0.88 + rnd() * 0.24; blatt(M, Math.cos(a) * 0.03, [0, 0.02, 0.045, 0.07][r], Math.sin(a) * 0.03, [0.27, 0.22, 0.17, 0.13][r] * s, [0.25, 0.22, 0.18, 0.13][r] * s, a, [1.25, 0.85, 0.5, 0.25][r], [0.25, 0, -0.55, -1.1][r], C(pick(r > 1 ? ['#a9bd84', '#b4c690'] : ['#6f8f62', '#7d9b70', '#648558'], rnd)), [0.4, 0.5, 0.62, 0.75][r], [0.95, 1.02, 1.1, 1.12][r], rnd); }
    } else if (art === 'reis') {
      for (let i = 0; i < 46; i++) { const b = Math.floor(rnd() * 3), a = rnd() * TAU; M.blade((b - 1) * 0.28 + Math.cos(a) * 0.05, (b % 2) * 0.2 - 0.1 + Math.sin(a) * 0.05, 0.34 + rnd() * 0.22, 0.009 + rnd() * 0.004, a, 0.25 + rnd() * 0.5, 2, C(pick(['#86a53c', '#9ab84a', '#74963a'], rnd)), 0.42, 1.2); }
    } else {
      for (let i = 0; i < 26; i++) { const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.15; M.blade(Math.cos(a) * q, Math.sin(a) * q, 0.14 + rnd() * 0.1, 0.012, a, 0.5 + rnd() * 0.5, 2, C(pick(['#8d9674', '#7c8a63'], rnd)), 0.4, 1); }
      for (let i = 0; i < 54; i++) {
        const a = rnd() * TAU, q = Math.sqrt(rnd()) * 0.16, l = 0.25 + q * 3, h = (0.34 + rnd() * 0.14) * (1 - q * 0.8), x = Math.cos(a) * q, z = Math.sin(a) * q, c = C(pick(['#7d64b4', '#8f74c4', '#6a559c'], rnd));
        M.blade(x, z, h, 0.008, a, l, 1, C('#7f8a5c'), 0.4, 0.95);
        for (let e = 0; e < 5; e++) M.sprig(x + Math.cos(a) * l * h * (0.66 + e * 0.08), h * (0.68 + e * 0.07), z + Math.sin(a) * l * h * (0.66 + e * 0.08), 0.045, 0.017, a + e * 2.1, 0.4, c, 0.78 + e * 0.1, h);
      }
    }
    return M.build();
  }, { near: 110, cast: false, outline: false, soft: true });
}

/** Rund geschliffene Bodenkiesel im Ton des Inselfelsens: weiche Normalen, unregelmäßige Umrisse, halb im Boden (ersetzt auf den Inseln die kantigen Zwölfflächner) */
export function kiesel(rock: 'kalk' | 'basalt', v: number): Proto {
  const k = ((v % 3) + 3) % 3;
  return rawProto(`insel:kiesel:${rock}:${k}`, (rnd) => {
    const M = new Mesher(), cols = rock === 'kalk' ? ['#b7ab96', '#cdc3b0', '#a2967f', '#c0ab8a', '#8f8878'] : ['#77747a', '#8a8580', '#67686c', '#958a7c', '#5d5a5c'], base = mergeVertices(stripped(new IcosahedronGeometry(1, 1))), P = base.attributes.position, I = base.index!, n = 7 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const r = i === 0 ? 0.07 + rnd() * 0.06 : 0.016 + rnd() * rnd() * 0.06, a = rnd() * TAU, d = i === 0 ? 0 : 0.08 + rnd() * 0.32, yaw = rnd() * TAU, sx = r, sy = r * (0.42 + rnd() * 0.3), sz = r * (0.62 + rnd() * 0.4), c = new Color(pick(cols, rnd)), f1 = rnd() * 6, f2 = rnd() * 6, C = Math.cos(yaw), S = Math.sin(yaw), ids: number[] = [];
      for (let q = 0; q < P.count; q++) {
        const x = P.getX(q), y = P.getY(q), z = P.getZ(q), b = 1 + 0.13 * Math.sin(x * 2.7 + f1) * Math.cos(z * 2.3 + f2) + 0.07 * Math.sin(y * 4 + f2 + x * 3), X = x * sx * b, Z = z * sz * b, nx = x / sx, nz = z / sz;
        // unten dunkler Erdrand, oben hell: der Stein sitzt im Boden statt darauf
        ids.push(M.vert(Math.cos(a) * d + X * C + Z * S, y * sy * b + sy * 0.28, Math.sin(a) * d - X * S + Z * C, nx * C + nz * S, y / sy, -nx * S + nz * C, c, 0.5 + 0.55 * Math.min(1, Math.max(0, y * 0.9 + 0.55)), 0));
      }
      for (let q = 0; q < I.count; q += 3) M.tri(ids[I.getX(q)], ids[I.getX(q + 1)], ids[I.getX(q + 2)], false);
    }
    base.dispose();
    return M.build(0);
  }, { near: 70, cast: false, outline: false });
}
function stripped(g: BufferGeometry): BufferGeometry { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }
