// Block C2 – Farbpaletten der Hero-Figuren: natürliche Haut-, Haar-/Bart- und Augenfarben (keine Comic- oder Neon-Töne). Rein (ohne three.js).
// Gespeichert wird immer der Farbwert (#rrggbb) im Aussehen – ältere Werte außerhalb der Paletten bleiben gültig und werden nur nicht markiert.

export interface Tone { id: string; label: string; hex: string }

/** Hauttöne von nordisch-hell bis tiefbraun (die acht Töne bis 4.9.5 sind enthalten) */
export const HERO_SKIN_TONES: readonly Tone[] = [
  { id: 'nordisch', label: 'Nordisch hell', hex: '#F7DCC6' },
  { id: 'porzellan', label: 'Porzellan', hex: '#F2CFB8' },
  { id: 'hell', label: 'Hell', hex: '#F0C8A8' },
  { id: 'sand', label: 'Sand', hex: '#E8BE96' },
  { id: 'honig', label: 'Honig', hex: '#E2B48C' },
  { id: 'sonne', label: 'Sonnengebräunt', hex: '#DDA77F' },
  { id: 'goldbraun', label: 'Goldbraun', hex: '#D09A6E' },
  { id: 'bronze', label: 'Bronze', hex: '#C68A5E' },
  { id: 'karamell', label: 'Karamell', hex: '#B87C52' },
  { id: 'kupfer', label: 'Kupferbraun', hex: '#A9714A' },
  { id: 'kastanie', label: 'Kastanie', hex: '#8D5A3B' },
  { id: 'mahagoni', label: 'Mahagoni', hex: '#7A4A30' },
  { id: 'tiefbraun', label: 'Tiefbraun', hex: '#6B4229' },
  { id: 'ebenholz', label: 'Ebenholz', hex: '#56331F' },
];

/**
 * Haar- und Bartfarben. Tiefschwarz ist ein sehr dunkles Braun (kein Loch ohne Strähnen-Zeichnung), Weiß ein helles Silberweiß – alle Töne
 * bestehen `heroHairColor` (kein reines Weiß, kein Grünstich).
 */
export const HERO_HAIR_TONES: readonly Tone[] = [
  { id: 'tiefschwarz', label: 'Tiefschwarz', hex: '#1E1A18' },
  { id: 'dunkelbraun', label: 'Dunkelbraun', hex: '#3A2618' },
  { id: 'schoko', label: 'Schokobraun', hex: '#4E3222' },
  { id: 'mittelbraun', label: 'Mittelbraun', hex: '#5A3A22' },
  { id: 'kastanie', label: 'Kastanie', hex: '#6E3A22' },
  { id: 'kupferrot', label: 'Kupferrot', hex: '#7E4A30' },
  { id: 'rotblond', label: 'Rotblond', hex: '#9A6E4A' },
  { id: 'dunkelblond', label: 'Dunkelblond', hex: '#8A6A42' },
  { id: 'sonnenblond', label: 'Sonnenblond', hex: '#C9A26B' },
  { id: 'hellblond', label: 'Hellblond', hex: '#D6BE8E' },
  { id: 'aschblond', label: 'Aschblond', hex: '#A8987A' },
  { id: 'salzpfeffer', label: 'Salz & Pfeffer', hex: '#6E6A66' },
  { id: 'silbergrau', label: 'Silbergrau', hex: '#A6A8AE' },
  { id: 'weiss', label: 'Weiß', hex: '#D6D4D0' },
];

/** Augenfarben (das Milchauge ist keine Farbe, sondern das Feld `blind` der Gesichts-Bemalung) */
export const HERO_EYE_TONES: readonly Tone[] = [
  { id: 'dunkelbraun', label: 'Dunkelbraun', hex: '#4A2C1C' },
  { id: 'warmbraun', label: 'Warmbraun', hex: '#6B4426' },
  { id: 'haselnuss', label: 'Haselnuss', hex: '#7A5A2E' },
  { id: 'bernstein', label: 'Bernstein', hex: '#A87A3A' },
  { id: 'goldbraun', label: 'Goldbraun', hex: '#8A6A3A' },
  { id: 'moosgruen', label: 'Moosgrün', hex: '#5E6A3A' },
  { id: 'smaragd', label: 'Smaragdgrün', hex: '#2E7D55' },
  { id: 'meergruen', label: 'Meergrün', hex: '#5A7A7A' },
  { id: 'ozeanblau', label: 'Tiefes Ozeanblau', hex: '#2F5E9A' },
  { id: 'stahlblau', label: 'Stahlblau', hex: '#4A6E96' },
  { id: 'eisblau', label: 'Eisblau', hex: '#8FB4CC' },
  { id: 'sturmgrau', label: 'Sturmgrau', hex: '#7A8A96' },
  { id: 'anthrazit', label: 'Anthrazit', hex: '#3A3A3A' },
];

/** Name eines Tons (für Beschriftungen); unbekannte Werte: der Farbwert selbst */
export function toneLabel(list: readonly Tone[], hex: string | undefined): string {
  const h = (hex ?? '').toUpperCase();
  return list.find((t) => t.hex.toUpperCase() === h)?.label ?? h;
}
