// Update 6.0 (A3) – See-Regionen: sechs Meere mit eigenem Charakter als reine Daten (ohne three.js, ohne DOM). Sie liegen ÜBER den Sektoren der Mächte
// (data/regions.ts) und ändern weder Besitz noch Spielstand. EINE Quelle für:
//  - Weltkarte: Name, Mitte, Halbmesser, Blattfarbe, Satz (ui/map/mapLinks.ts führt dieselben Zahlen; tests/seaRegions600.test.ts hält beide gleich)
//  - Stimmung: `atmo` tönt Himmel, Dunst, Licht und Wasser leicht (world/regionAtmosphere.ts hängt sie als Brennpunkte ein, nur Uniforms)
//  - Begegnungen: `events` und `cells` gewichten Welt-Ereignisse und Wetterzellen (world/worldEventDirector.ts)
//  - Meeresleuchten: `glow` (world/biolum.ts trägt das Gebiet der Flüsternden Tiefsee mit denselben Zahlen)
import type { AtmoProfile } from '../world/regionAtmosphere';
import type { WeatherCellKind, WorldEventKind } from './seaEvents';

export type SeaRegionId = 'smaragd' | 'asche' | 'tiefsee' | 'handel' | 'frost' | 'wracks';

export interface SeaRegionDef {
  id: SeaRegionId;
  name: string;
  /** Mitte (Weltkoordinaten) und Halbmesser (m) */
  x: number; z: number; r: number;
  /** Farbe des Meeresblatts auf der Karte (sRGB 0 … 255) */
  tint: readonly [number, number, number];
  /** ein Satz für den Zeiger auf der Karte */
  info: string;
  /** Wasser-, Licht- und Dunst-Nuance; null = der unverfälschte Grundton der Welt (Heimatsee) */
  atmo: AtmoProfile | null;
  /** Faktoren auf die Häufigkeit der Welt-Ereignisse (fehlt = 1) */
  events: Partial<Record<WorldEventKind, number>>;
  /** Faktoren auf die Häufigkeit der Wetterzellen (fehlt = 1) */
  cells: Partial<Record<WeatherCellKind, number>>;
  /** Neigung zum Meeresleuchten gegenüber der übrigen See (1 = wie überall) */
  glow: number;
}

const polar = (deg: number, dist: number) => ({ x: Math.round(Math.sin((deg * Math.PI) / 180) * dist), z: Math.round(Math.cos((deg * Math.PI) / 180) * dist) });

export const SEA_REGION_DEFS: readonly SeaRegionDef[] = [
  {
    // Grundton der Welt: smaragdgrünes Flachwasser, klare Luft – bewusst ohne Tönung, daran messen sich alle anderen Meere
    id: 'smaragd', name: 'Smaragd-Passat', ...polar(200, 900), r: 2900, tint: [44, 112, 92], info: 'Steter Wind, klares grünes Wasser: die Heimatsee rund um Ankerglück.',
    atmo: null, glow: 1,
    events: { treibgut: 1.3, schiffbruch: 1.2, schatzjagd: 1.2, blockade: 0.5, schmuggler: 0.6, piratenjaeger: 1.4 }, cells: { flaute: 0.6, gewitter: 0.6, nebelbank: 0.5 },
  },
  {
    // Vulkanstaub in der Luft, rostiges Licht, bleigraues Wasser; die Glut steht unter den Wolken
    id: 'asche', name: 'Asche-Meer', ...polar(142, 7700), r: 2500, tint: [112, 62, 44], info: 'Ascheregen und Glutschein um die Vulkan-Bastion. Der Grund ist schwarz.',
    atmo: { sky: [0.6, 0.42, 0.34], skyK: 0.18, fog: [0.44, 0.35, 0.32], fogK: 0.24, light: [1.0, 0.76, 0.56], lightK: 0.2, lightMul: 0.96, haze: 0.94, glow: [1.0, 0.32, 0.1], glowK: 0.1, sea: [0.1, 0.13, 0.15], seaK: 0.24 }, glow: 0.6,
    events: { blockade: 1.6, nachschub: 1.5, treibgut: 0.8, schatzgaleone: 0.8, sturmbergung: 1.5, piratenjaeger: 1.3 }, cells: { gewitter: 1.6, flaute: 0.8 },
  },
  {
    // tintenblaues, stilles Wasser unter hohem Himmel; nachts das hellste Meeresleuchten der Welt
    id: 'tiefsee', name: 'Flüsternde Tiefsee', ...polar(31, 11600), r: 2300, tint: [38, 66, 118], info: 'Kein Lot findet hier Grund. In klaren Nächten leuchtet das Wasser öfter als irgendwo sonst.',
    atmo: { sky: [0.34, 0.46, 0.78], skyK: 0.16, fog: [0.36, 0.48, 0.72], fogK: 0.18, light: [0.84, 0.92, 1.0], lightK: 0.16, lightMul: 0.97, haze: 0.96, glow: [0.12, 0.62, 0.9], glowK: 0.05, sea: [0.01, 0.06, 0.3], seaK: 0.42 }, glow: 3,
    events: { weltboss: 1.6, treibgut: 1.5, schatzgaleone: 0.5, blockade: 0.4, nachschub: 0.6, geisterschiff: 1.8, schatzwrack: 1.3, piratenjaeger: 0.4 }, cells: { nebelbank: 1.4, gewitter: 0.6 },
  },
  {
    // goldener Dunst über befahrenem Wasser, weite Sicht: hier sieht man den nächsten Konvoi lange kommen
    id: 'handel', name: 'Kaiser-Handelsstraße', ...polar(246, 8800), r: 2500, tint: [120, 96, 50], info: 'Die Konvois der Mächte ziehen hier Tag und Nacht – und mit ihnen die Kaperfahrer.',
    atmo: { sky: [0.92, 0.78, 0.52], skyK: 0.14, fog: [0.86, 0.76, 0.56], fogK: 0.16, light: [1.0, 0.9, 0.7], lightK: 0.2, lightMul: 1.08, haze: 1.04, glow: [0, 0, 0], glowK: 0, sea: [0.04, 0.3, 0.32], seaK: 0.24 }, glow: 0.8,
    events: { schatzgaleone: 2.2, schmuggler: 1.6, nachschub: 1.5, blockade: 1.3, treibgut: 0.6, schiffbruch: 0.7, piratenjaeger: 1.8, schatzwrack: 0.7 }, cells: { nebelbank: 0.5, gewitter: 0.7 },
  },
  {
    // blankes, kaltes Wasser, blaugrünes Streulicht, Nebelbänke aus dem Norden
    id: 'frost', name: 'Nordlicht-See', ...polar(332, 11900), r: 2200, tint: [74, 108, 124], info: 'Kaltes, blankes Wasser unter grünen Himmelsbändern.',
    atmo: { sky: [0.56, 0.82, 0.86], skyK: 0.18, fog: [0.66, 0.82, 0.86], fogK: 0.22, light: [0.84, 0.95, 1.0], lightK: 0.2, lightMul: 1.0, haze: 0.95, glow: [0.2, 0.9, 0.6], glowK: 0.04, sea: [0.04, 0.3, 0.36], seaK: 0.3 }, glow: 1.2,
    events: { schiffbruch: 1.7, schatzjagd: 1.2, blockade: 0.7, schmuggler: 0.8, geisterschiff: 1.4, sturmbergung: 1.2 }, cells: { nebelbank: 1.8, flaute: 1.2, gewitter: 0.8 },
  },
  {
    // bleiernes Violett, gedämpftes Licht: ein Meer voller Untiefen und Spieren
    id: 'wracks', name: 'Friedhof der Kronen', ...polar(96, 10900), r: 2200, tint: [66, 58, 86], info: 'Um die Sturmkrone-Ruinen liegen mehr Schiffe auf dem Grund als im Hafen.',
    atmo: { sky: [0.44, 0.4, 0.58], skyK: 0.2, fog: [0.46, 0.44, 0.56], fogK: 0.26, light: [0.88, 0.86, 1.0], lightK: 0.2, lightMul: 0.94, haze: 0.92, glow: [0, 0, 0], glowK: 0, sea: [0.07, 0.12, 0.2], seaK: 0.32 }, glow: 1.3,
    events: { schatzjagd: 2, treibgut: 1.8, schiffbruch: 1.6, weltboss: 1.3, nachschub: 0.6, schatzwrack: 2.2, geisterschiff: 1.6, sturmbergung: 1.4, piratenjaeger: 0.5 }, cells: { gewitter: 1.6, nebelbank: 1.2, flaute: 0.7 },
  },
];

/** See-Region an einem Ort (bei Überlappung die, in der man weiter innen liegt); null = offene See ohne Namen */
export function seaRegionAt(x: number, z: number): SeaRegionDef | null {
  let best: SeaRegionDef | null = null, bt = 1;
  for (const s of SEA_REGION_DEFS) { const t = Math.hypot(x - s.x, z - s.z) / s.r; if (t < bt) { bt = t; best = s; } }
  return best;
}
/** Häufigkeit einer Ereignisart an einem Ort (1 = wie auf offener See) */
export const seaEventK = (kind: WorldEventKind, x: number, z: number): number => seaRegionAt(x, z)?.events[kind] ?? 1;
/** Häufigkeit einer Wetterzelle an einem Ort */
export const seaCellK = (kind: WeatherCellKind, x: number, z: number): number => seaRegionAt(x, z)?.cells[kind] ?? 1;
