/**
 * 4.9.8b-Polish – geteilte Detail-Texturen der Figuren-Oberflächen (Haut, Stoffgewebe). Prozedural erzeugt, kachelbar, ORMH-Belegung wie die
 * Schmiede (R = Verdeckung, G = Rauheit, B = 0, A = Höhe) und über `forgeTex` am Figuren-Material angeschlossen: dieselben Uniforms wie Bart
 * und Schmiede, darum kein neues Shader-Programm. Eine Textur je Art für alle Figuren (Held, Haupt-Figuren, Bewohner), nie freigegeben.
 *
 * Speicher: Haut 192² + Stoff 128² RGBA = 147 + 64 KB (mit Mip-Stufen ≈ 0,28 MB, unter 0,3 MB). 6.0 Schicht 1: Köper (Röcke, Mäntel, Filz),
 * Leder-Narbung und gebürsteter Stahl dazu, je 128² (zusammen ≈ 0,26 MB) – dieselben Uniforms, erst beim ersten Gebrauch erzeugt.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type Texture } from 'three';
import { markShared } from '../../render/dispose';

/** Größe, Kachel (m), Relieftiefe (m) und Grundrauheit der Textur (Mittel des G-Kanals) je Art */
export const SURFACE_DETAIL = {
  skin: { size: 192, tile: 0.05, depth: 0.00014, rough: 0.72 },
  cloth: { size: 128, tile: 0.016, depth: 0.0004, rough: 0.9 },
  twill: { size: 128, tile: 0.0135, depth: 0.00034, rough: 0.88 },
  leather: { size: 128, tile: 0.034, depth: 0.00042, rough: 0.6 },
  steel: { size: 128, tile: 0.06, depth: 0.00012, rough: 0.5 },
} as const;
export type DetailKind = keyof typeof SURFACE_DETAIL;

/** Periodisches Wertrauschen (Gitter `cells` × `cellsY` je Kachel, nahtlos), 0 … 1 */
function periodicNoise(x: number, y: number, cells: number, seed: number, cellsY = cells): number {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const h = (a: number, b: number) => {
    const ax = ((a % cells) + cells) % cells, by = ((b % cellsY) + cellsY) % cellsY;
    let n = Math.imul(ax * 374761393 + by * 668265263 + seed * 2147483647, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Periodische Zellen (Worley, `n` × `n` je Kachel): Abstand zum nächsten und zweitnächsten Kern in Zellbreiten */
const cellOut = { f1: 0, f2: 0, id: 0 };
function periodicCells(u: number, v: number, n: number, seed: number) {
  const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = ((xi + i) % n + n) % n, cy = ((yi + j) % n + n) % n;
    // Kern der Zelle aus dem Wertrauschen an ganzzahligen Stellen (eigener Startwert je Achse)
    const jx = periodicNoise(cx, cy, n, seed), jy = periodicNoise(cx, cy, n, seed + 17);
    const d = Math.hypot(xi + i + 0.15 + jx * 0.7 - x, yi + j + 0.15 + jy * 0.7 - y);
    if (d < f1) { f2 = f1; f1 = d; id = periodicNoise(cx, cy, n, seed + 31); } else if (d < f2) f2 = d;
  }
  cellOut.f1 = f1; cellOut.f2 = f2; cellOut.id = id;
  return cellOut;
}

/** Werte (Höhe 0 … 1, Rauheit 0 … 1, Verdeckung 0 … 1) je Bildpunkt – rein, für Tests */
export function detailTexel(kind: DetailKind, u: number, v: number, out: { h: number; r: number; ao: number }) {
  const D = SURFACE_DETAIL[kind];
  if (kind === 'skin') {
    // Hautrelief: weiche Grundwellung, feines Korn und eingesenkte Poren (matter als die Haut dazwischen)
    const base = periodicNoise(u * 6, v * 6, 6, 11) * 0.5 + periodicNoise(u * 24, v * 24, 24, 23) * 0.5;
    const grain = periodicNoise(u * 64, v * 64, 64, 37);
    const pn = periodicNoise(u * 40, v * 40, 40, 51);
    const pore = pn > 0.78 ? Math.min(1, (pn - 0.78) / 0.12) : 0;
    out.h = Math.min(1, Math.max(0, 0.55 + (base - 0.5) * 0.45 + (grain - 0.5) * 0.25 - pore * 0.45));
    out.r = Math.min(1, Math.max(0, D.rough + (grain - 0.5) * 0.08 + pore * 0.12 - (base - 0.5) * 0.05));
    out.ao = 1 - pore * 0.18;
  } else if (kind === 'twill') {
    // Köper: schräge Grate (Wolltuch der Röcke und Mäntel, Filz der Hüte), Garn quer zum Grat fein gedreht, Faserflaum darüber
    const n = 8, g = (u + v) * n, f = g - Math.floor(g);
    const ridge = Math.pow(Math.sin(Math.PI * f), 0.7);
    const ply = 0.5 + 0.5 * Math.sin(2 * Math.PI * ((u - v) * n * 2 + f * 0.5));
    const slub = periodicNoise(u * 8, v * 8, 8, 91), fuzz = periodicNoise(u * 48, v * 48, 48, 97);
    out.h = Math.min(1, Math.max(0, ridge * (0.72 + 0.16 * ply + 0.16 * slub) + (fuzz - 0.5) * 0.16));
    out.r = Math.min(1, Math.max(0, D.rough + (fuzz - 0.5) * 0.08 - ridge * 0.03 + 0.02));
    out.ao = 0.8 + 0.2 * Math.min(1, ridge * 1.2);
  } else if (kind === 'leather') {
    // Leder: unregelmäßige Narben-Schuppen mit feinen Furchen, einzelne Knickfalten; die Kuppen sind blank gerieben
    const c = periodicCells(u, v, 14, 7), edge = Math.min(1, (c.f2 - c.f1) / 0.34), id = c.id;
    const fine = periodicCells(u, v, 34, 41), fe = Math.min(1, (fine.f2 - fine.f1) / 0.4);
    const fold = Math.abs(periodicNoise(u * 5, v * 5, 5, 61) - 0.5) * 2, crease = fold < 0.09 ? 1 - fold / 0.09 : 0;
    const top = edge * edge * (3 - 2 * edge);
    out.h = Math.min(1, Math.max(0, top * (0.62 + 0.22 * id) + fe * 0.14 - crease * 0.35));
    out.r = Math.min(1, Math.max(0, D.rough + 0.1 * (1 - top) - 0.07 * top * id + crease * 0.1));
    out.ao = 1 - 0.3 * (1 - top) - crease * 0.15;
  } else if (kind === 'steel') {
    // Stahl: gebürstete Riefen längs, leise Hammerspuren, vereinzelte Kratzer und matte Gebrauchsflecken
    const brush = periodicNoise(u * 4, v * 64, 4, 103, 64) * 0.6 + periodicNoise(u * 9, v * 96, 9, 107, 96) * 0.4;
    const dent = periodicNoise(u * 7, v * 7, 7, 109), worn = periodicNoise(u * 3, v * 3, 3, 113);
    const s = u * 3 + v * 5, sf = s - Math.floor(s), scr = sf < 0.02 && periodicNoise(u * 12, v * 12, 12, 127) > 0.62 ? 1 : 0;
    out.h = Math.min(1, Math.max(0, 0.5 + (dent - 0.5) * 0.5 + (brush - 0.5) * 0.22 - scr * 0.3));
    out.r = Math.min(1, Math.max(0, D.rough + (brush - 0.5) * 0.16 + (worn - 0.5) * 0.22 - scr * 0.12));
    out.ao = 1 - 0.12 * (1 - dent);
  } else {
    // Leinwandbindung: Kett- und Schussfäden im Wechsel (8 je Kachel), jeder Faden mit leichter Dickenschwankung
    const n = 8, x = u * n, y = v * n, cx = Math.floor(x), cy = Math.floor(y);
    const over = (cx + cy) % 2 === 0;
    const fx = x - cx, fy = y - cy;
    const across = over ? Math.sin(Math.PI * fy) : Math.sin(Math.PI * fx);
    const along = over ? Math.sin(Math.PI * fx) : Math.sin(Math.PI * fy);
    // Fadenverdickung: längs des Fadens langsam (4 je Kachel), quer je Faden ein eigener Wert (8 je Kachel)
    const slub = over ? periodicNoise(u * 4, y, 4, 71, n) : periodicNoise(x, v * 4, n, 73, 4);
    const fuzz = periodicNoise(u * 48, v * 48, 48, 89);
    const yarn = Math.pow(Math.max(0, across), 0.6) * (0.75 + 0.25 * along);
    out.h = Math.min(1, Math.max(0, yarn * (0.8 + 0.25 * slub) + (fuzz - 0.5) * 0.12));
    out.r = Math.min(1, Math.max(0, D.rough + (fuzz - 0.5) * 0.06 - yarn * 0.03 + 0.015));
    out.ao = 0.78 + 0.22 * Math.min(1, yarn * 1.3);
  }
  return out;
}

const cache = new Map<DetailKind, DataTexture>();

/** Geteilte Detail-Textur einer Art (einmal erzeugt, geschützt) */
export function surfaceDetailTex(kind: DetailKind): Texture {
  let t = cache.get(kind);
  if (t) return t;
  const n = SURFACE_DETAIL[kind].size, data = new Uint8Array(n * n * 4), o = { h: 0, r: 0, ao: 0 };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    detailTexel(kind, x / n, y / n, o);
    const i = (y * n + x) * 4;
    data[i] = Math.round(o.ao * 255); data[i + 1] = Math.round(o.r * 255); data[i + 2] = 0; data[i + 3] = Math.round(o.h * 255);
  }
  t = new DataTexture(data, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  t.name = `sk-detail-${kind}`;
  markShared(t);
  cache.set(kind, t);
  return t;
}

/** `forgeTex`-Angabe für das Figuren-Material (Kachel über `forgeScale`) */
export function surfaceDetail(kind: DetailKind): { forgeTex: { tex: Texture; depth: number; rough: number }; forgeScale: number } {
  const D = SURFACE_DETAIL[kind];
  return { forgeTex: { tex: surfaceDetailTex(kind), depth: D.depth, rough: D.rough }, forgeScale: D.tile };
}
