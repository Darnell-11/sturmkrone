/**
 * 4.9.8a-Polish: Hysterese der Abstands-Schalter (rein, ohne three.js). Ohne Band flackerten Schatten und Kleinkram, sobald die Kamera an der
 * Grenze pendelte (Kamerafeder zu Fuß, Wellengang auf See): an erst innerhalb der Reichweite, aus erst ein Stück dahinter.
 */
export const LOD_BAND = Object.freeze({
  /** Schatten werfen: aus erst jenseits `on · k + add` (m) */
  shadow: Object.freeze({ k: 1.15, add: 3 }),
  /** sichtbar: aus erst jenseits `on · k + add` (m) */
  show: Object.freeze({ k: 1.08, add: 4 }),
});

/** Schattenwurf mit Hysterese über das Abstandsquadrat `d2`; `on` = Einschalt-Reichweite, `was` = bisheriger Zustand */
export function shadowBand(d2: number, on: number, was: boolean): boolean {
  const lim = was ? on * LOD_BAND.shadow.k + LOD_BAND.shadow.add : on;
  return d2 < lim * lim;
}

/** Ausschalt-Grenze der Sichtbarkeit: solange sichtbar, gilt die weitere Grenze */
export function showLimit(on: number, was: boolean): number {
  return was ? on * LOD_BAND.show.k + LOD_BAND.show.add : on;
}
