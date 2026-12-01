// Patch 4.94A – Höhen- und Neigungsschichten des Inselbodens als reine Daten (ohne three.js). Dieselben Zahlen stehen im Programmtext des
// Gelände-Shaders (render/toon.ts, Oberfläche `sand` und Hangfels) und in der Rechnung auf der CPU (Tests, Werkzeuge).
//
//   (1) Nasse Gezeitenzone       0,0 – 1,4 m über Wasser   dunkler, spiegelnder Ufersand, Rauheit ~0,18, Wellen-Benetzung, Kaustik-Licht
//   (2) Sonnengebleichter Strand 1,4 – 4,5 m               heller Korallensand, feine Körnung, Rauheit ~0,82
//   (3) Dichter Tropenboden      über 4,5 m, flach         Dschungelmoos, Gras, Walderde
//   (4) Steile Klippen           Neigung über 38°          verwitterter dunkler Vulkan- und Kalkfels mit grünen Moos-Adern

/** Obergrenzen der Schichten in Metern über der ruhigen Wasserlinie */
export const TERRAIN_BANDS = { tidal: 1.4, beach: 4.5 } as const;

/** Rauheit je Schicht */
export const TERRAIN_ROUGH = { tidal: 0.18, beach: 0.82, soil: 0.9, cliff: 0.86 } as const;

/** Neigung, ab der Fels einsetzt (Grad), und wie der Shader sie liest: 1 − n.y, Beginn und Breite des Übergangs */
export const CLIFF_SLOPE_DEG = 38;
const one = (deg: number) => 1 - Math.cos((deg * Math.PI) / 180);
export const TERRAIN_SLOPE = {
  /** Beginn bei 36° */
  start: one(CLIFF_SLOPE_DEG - 2),
  /** voll Fels ab ~41° */
  span: one(CLIFF_SLOPE_DEG + 3) - one(CLIFF_SLOPE_DEG - 2),
} as const;

export type TerrainLayer = 'tidal' | 'beach' | 'soil' | 'cliff';

const smooth = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** Fels-Anteil 0 … 1 bei Geländeneigung `slopeDeg` (wie `skSteep` im Shader) */
export function cliffAmount(slopeDeg: number): number {
  return smooth(TERRAIN_SLOPE.start, TERRAIN_SLOPE.start + TERRAIN_SLOPE.span, one(slopeDeg));
}

/** Vorherrschende Schicht an einer Stelle: Höhe über Wasser (m) und Neigung (Grad) */
export function terrainLayerAt(height: number, slopeDeg: number): TerrainLayer {
  if (cliffAmount(slopeDeg) >= 0.5) return 'cliff';
  if (height < TERRAIN_BANDS.tidal) return 'tidal';
  if (height < TERRAIN_BANDS.beach) return 'beach';
  return 'soil';
}

/** Rauheit des Bodens an einer Stelle (Gezeitenzone → Strand weich überblendet wie im Shader; Fels nach Neigung eingemischt) */
export function terrainRoughness(height: number, slopeDeg: number): number {
  const wet = 1 - smooth(TERRAIN_BANDS.tidal - 0.5, TERRAIN_BANDS.tidal + 0.12, height);
  const soil = smooth(TERRAIN_BANDS.beach - 0.2, TERRAIN_BANDS.beach + 1.3, height);
  let r = TERRAIN_ROUGH.beach + (TERRAIN_ROUGH.tidal - TERRAIN_ROUGH.beach) * wet;
  r += (TERRAIN_ROUGH.soil - r) * soil;
  const c = cliffAmount(slopeDeg);
  return r + (TERRAIN_ROUGH.cliff - r) * c;
}
