/**
 * Grafikspeicher je Grafikkarte (4.9.8c-1). Ersetzt die alte Namensliste, die jede RTX 50x0 (auch die 8-GB-RTX 5060) auf „Kino Ultra“ hob.
 * „Kino Ultra“ hält Figuren-Texturen in voller Größe und künftig 4K-/2K-Schiffe (bis ~12 GB) – darum gilt sie nur für Karten mit echten
 * **≥ 12 GB** UND der nötigen Rechenleistung (`ultra`). Alles mit 8 – 11 GB fährt „Hoch“ (Figuren 1024², Etappe 1), Handys immer „Mobil“.
 * Modelle, die es mit zwei Speichergrößen gibt (RTX 4060 Ti / 5060 Ti 8 oder 16 GB, RX 9060 XT 8 oder 16 GB), zählen als die kleinere:
 * der Browser verrät die Größe nicht, und eine zu hohe Stufe lagert Texturen in den Hauptspeicher aus (Ruckeln).
 * Reihenfolge: genauere Namen (Ti, Super, XT, Laptop) vor den allgemeinen. Rein, ohne DOM – der Test prüft ≥ 12 Kartennamen.
 */
export interface GpuVram {
  /** Grafikspeicher in GB (bei zwei Größen die kleinere) */
  gb: number;
  /** Rechenleistung reicht für „Kino Ultra“ (zusammen mit gb ≥ ULTRA_MIN_GB) */
  ultra: boolean;
  /** Mobil-Chip im Notebook (eigene Speichergröße, meist schwächer als die Desktop-Karte gleichen Namens) */
  laptop?: boolean;
}

/** Mindestspeicher für „Kino Ultra“ */
export const ULTRA_MIN_GB = 12;

type Row = [RegExp, number, boolean];
const L = String.raw`(?:\s*laptop|\s*mobile|\s*max-q)`;

/** Notebook-Chips: zuerst prüfen (gleiche Nummern wie am Desktop, weniger Speicher) */
const LAPTOP: Row[] = [
  [new RegExp(String.raw`rtx\s*5090${L}`), 24, true],
  [new RegExp(String.raw`rtx\s*5080${L}`), 16, true],
  [new RegExp(String.raw`rtx\s*5070\s*ti${L}`), 12, false],
  [new RegExp(String.raw`rtx\s*50[5-7]0${L}`), 8, false],
  [new RegExp(String.raw`rtx\s*4090${L}`), 16, true],
  [new RegExp(String.raw`rtx\s*4080${L}`), 12, false],
  [new RegExp(String.raw`rtx\s*40[5-7]0${L}`), 8, false],
  [new RegExp(String.raw`rtx\s*30[5-9]0(\s*ti)?${L}`), 6, false],
  [/radeon\s*rx\s*\d{4}\s*[ms]\b/, 8, false],
];

const DESKTOP: Row[] = [
  // NVIDIA RTX 50
  [/rtx\s*5090/, 32, true],
  [/rtx\s*5080/, 16, true],
  [/rtx\s*5070\s*ti/, 16, true],
  [/rtx\s*5070/, 12, true],
  [/rtx\s*5060\s*ti/, 8, false],
  [/rtx\s*5060/, 8, false],
  [/rtx\s*5050/, 8, false],
  // NVIDIA RTX 40
  [/rtx\s*4090/, 24, true],
  [/rtx\s*4080/, 16, true],
  [/rtx\s*4070\s*ti/, 12, true],
  [/rtx\s*4070/, 12, false],
  [/rtx\s*4060\s*ti/, 8, false],
  [/rtx\s*4060/, 8, false],
  // NVIDIA RTX 30 / 20
  [/rtx\s*3090/, 24, true],
  [/rtx\s*3080\s*ti/, 12, true],
  [/rtx\s*3080/, 10, false],
  [/rtx\s*3070/, 8, false],
  [/rtx\s*3060\s*ti/, 8, false],
  [/rtx\s*3060/, 12, false],
  [/rtx\s*3050/, 8, false],
  [/rtx\s*2080\s*ti/, 11, false],
  [/rtx\s*20[6-8]0/, 8, false],
  // AMD Radeon
  [/rx\s*9070/, 16, true],
  [/rx\s*9060/, 8, false],
  [/rx\s*7900\s*xtx/, 24, true],
  [/rx\s*7900/, 16, true],
  [/rx\s*7800/, 16, false],
  [/rx\s*7700/, 12, false],
  [/rx\s*7600\s*xt/, 16, false],
  [/rx\s*7600/, 8, false],
  [/rx\s*6[89][05]0/, 16, false],
  [/rx\s*67[05]0/, 12, false],
  [/rx\s*66[05]0/, 8, false],
  // Intel Arc
  [/arc.*\bb580/, 12, false],
  [/arc.*\bb570/, 10, false],
  [/arc.*\ba770/, 8, false],
  [/arc.*\ba7[05]0/, 8, false],
];

/**
 * Grafikspeicher einer Karte aus ihrem (rohen oder gekürzten) Namen, null = unbekannt.
 * Apple M… Max/Ultra teilen sich viel Arbeitsspeicher mit dem Chip und zählen als Ultra-tauglich, „Pro“ als Hoch.
 */
export function gpuVram(raw: string): GpuVram | null {
  const s = raw.toLowerCase();
  if (/apple m\d+ (max|ultra)/.test(s)) return { gb: 32, ultra: true };
  if (/apple m\d+ pro/.test(s)) return { gb: 16, ultra: false };
  for (const [re, gb, ultra] of LAPTOP) if (re.test(s)) return { gb, ultra, laptop: true };
  for (const [re, gb, ultra] of DESKTOP) if (re.test(s)) return { gb, ultra };
  return null;
}

/** Darf diese Karte „Kino Ultra“ fahren? (≥ 12 GB und Ultra-taugliche Leistung) */
export function vramAllowsUltra(v: GpuVram | null): boolean {
  return !!v && v.ultra && v.gb >= ULTRA_MIN_GB;
}
