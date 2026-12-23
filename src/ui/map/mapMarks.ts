// 6.0 – Wörterbuch der Karten: welche Zeichen es gibt und welche Weltdaten die beiden Kartenblätter, Kompass und Minikarte lesen.
// Reine Typen und Tabellen; das Spiel füllt `WorldMapData`, gezeichnet wird in `glyphs.ts`, `chartLive.ts`, `planLive.ts`, `../minimap.ts`.
import type { IslandDef, RegionDef } from '../../data/regions';
import type { FactionId } from '../../data/factions';

/** Zeichen auf Kompass, Minikarte, Ortskarte und Seekarte */
export type PoiKind = 'enemy' | 'boss' | 'quest' | 'turnin' | 'npc' | 'target' | 'fort' | 'citadel' | 'alarm' | 'battle'
  | 'galeone' | 'blockade' | 'flotsam' | 'worldboss' | 'convoy'
  // Begegnungen (4.5C): Schiffbrüchige, Schmuggler-Rendezvous, Schatzsuche, Kriegs-Nachschub
  | 'castaway' | 'smuggler' | 'hunt' | 'supply'
  // 6.0: Schatzwrack, Geisterschiff, Havarist im Sturm, Piratenjäger
  | 'wreck' | 'ghost' | 'distress' | 'hunters'
  // Kaiser-Zitadelle (4.5D), Live-Kriegs-Einsatz (4.7E), Gruppenmitglied (4.9), Hafenmeister (5.0b)
  | 'kaiser' | 'warquest' | 'party' | 'harbormaster'
  // 6.0: Orte der Ortskarte, eigener Wegpunkt, eigenes Schiff, Überfälle
  | 'tavern' | 'smith' | 'trader' | 'shrine' | 'yard' | 'ship' | 'pier' | 'chest' | 'waypoint' | 'gate' | 'battery' | 'isle' | 'raid';
export interface Poi {
  x: number; z: number; kind: PoiKind; name?: string;
  /** Farbe der Macht (Grenzfestung, Endgame-Festung) */
  color?: string;
  /** Fahrt-/Blickrichtung (rad, wie `heading` der Schiffe): das Zeichen dreht sich mit, statt aufrecht zu stehen */
  heading?: number;
  /** kleines Auftragszeichen am Dienst (dieser Händler, Schmied oder Wirt hat Arbeit oder wartet auf Antwort) */
  badge?: 'quest' | 'turnin';
}

/** Küstenlinie einer Insel, wie sie in der Welt gebaut ist */
export interface ShapeLike { x: number; z: number; base?: number; r: number; coast?: { a: number; f: number; p: number }[] }

export interface MapMarkers {
  player: { x: number; z: number; heading: number };
  enemies: { x: number; z: number; legend?: boolean; ally?: boolean }[];
  target: { x: number; z: number } | null;
  digs: { x: number; z: number }[];
  /** Blickrichtung der Kamera (Minikarte dreht sich so, dass oben = Blick) */
  view?: number;
  /** Sichtweite der Minikarte in Metern */
  range?: number;
  pois?: Poi[];
  /** eigener Wegpunkt */
  waypoint?: { x: number; z: number } | null;
}

/** Farbenblind-Modus (vom Spiel gesetzt) */
export const mapPalette = { colorblind: false };

/** Topografie einer Insel: Hügel und Spalten in Inselkoordinaten, Stege in Weltkoordinaten */
export interface MapTopo {
  hills: readonly { x: number; z: number; r: number; h: number }[];
  piers: readonly { ax: number; az: number; bx: number; bz: number }[];
  rifts: readonly { kind: 'kanal' | 'lava' | 'kluft' | 'sund'; w: number; pts: readonly [number, number][]; cross: readonly [number, number][] }[];
}

/** See-Region mit eigenem Namen und Farbton */
export interface MapSea { id: string; name: string; x: number; z: number; r: number; tint: [number, number, number]; info?: string }
/** Laufende Expedition: Weg auf der Karte (flach x, z, …), Fortschritt 0 … 1, Restzeit in Sekunden */
export interface MapExpedition { id: string; name: string; ship: string; pts: number[]; k: number; left: number; back: boolean; color: string }
/** Überfall oder Groß-Raid: Totenkopfstufe 1 … 5, Zustand und Beute-Hinweis */
export interface MapRaid { id: string; x: number; z: number; r: number; name: string; skulls: number; big: boolean; status: string; open: boolean; line: string; loot: string[]; level: number }
/** Biolumineszenz: Gebiet, Stärke 0 … 1 */
export interface MapGlow { x: number; z: number; r: number; k: number }

export interface WorldMapData {
  islands: IslandDef[];
  regions: RegionDef[];
  known: (id: string) => boolean;
  /** Auftragszeichen je Insel ('!' Auftrag, '?' Abgabe) */
  islandMarks: Map<string, 'quest' | 'turnin'>;
  markers: MapMarkers;
  shape?: (id: string) => ShapeLike | undefined;
  /** Seekarten-Topografie einer Insel: Hügel, Stege, Spalten mit Brücken */
  topo?: (id: string) => MapTopo | undefined;
  /** Ansehen bei den Weltmächten, für die Haltung der Marine im Inselfenster */
  standing?: Partial<Record<FactionId, number>>;
  /** Heutiger Herr einer Insel (Krieg der Mächte): Banner auf der Karte */
  owner?: (def: IslandDef) => FactionId | null;
  /** Besetzte Festungsinseln (Spieler-Flagge, Countdown); im Endspurt mit der Lage der Rückeroberungs-Flotte */
  occupations?: { id: string; x: number; z: number; r: number; name: string; text: string; endgame: boolean; fleet?: { x: number; z: number } }[];
  /** Laufende Seeschlachten an den Grenzen (Mitte, beteiligte Mächte, Überlebende je Seite) */
  battles?: { id: number; x: number; z: number; a: FactionId; b: FactionId; left: [number, number] }[];
  /** Krieg der Mächte: Armadas unterwegs, Belagerungen mit Fortschritt, Großschlachten fern vom Spieler (die nahen stehen in `battles`) */
  wars?: {
    /** `tx`/`tz`: Ziel der Armada (Frontlinie) */
    armadas: { x: number; z: number; heading: number; color: string; name: string; ships: number; relief: boolean; tx?: number; tz?: number; kind?: 'angriff' | 'entsatz' | 'patrouille' | 'konvoi' | 'blockade' }[];
    /** `id` = Insel; `points` = Kontrollpunkte als Kurztext */
    sieges: { id?: string; x: number; z: number; r: number; color: string; name: string; progress: number; points?: string }[];
    battles: { x: number; z: number; name: string }[];
    /** Bündnislinien zwischen den Hauptstädten: Zweier-Bündnis oder Koalition */
    alliances?: { ax: number; az: number; bx: number; bz: number; color: string; coalition: boolean }[];
    /** Eroberte Inseln (anderer Herr als beim Weltstart) in der Farbe des neuen Herrn */
    conquered?: { x: number; z: number; r: number; color: string }[];
    /** Seeblockaden vor Häfen in der Farbe der Blockademacht */
    blockades?: { x: number; z: number; r: number; color: string; name: string }[];
  };
  /** Team des Spielers: seine Inseln tragen einen grünen Bündnis-Ring */
  team?: FactionId | null;
  /** laufende Live-Kriegs-Einsätze des Teams (Marker folgen den Einheiten) */
  warQuests?: { x: number; z: number; name: string; color: string; tracked: boolean }[];
  /** Gruppenmitglieder (Lage, Fahrt-/Blickrichtung falls bekannt, Name, auf See oder an Land) */
  party?: { x: number; z: number; heading?: number; name: string; sea: boolean }[];
  /** Offener Horizont: die Unbekannten Äußeren Meere sind gesichtet */
  horizon?: boolean;
  /** Wie oft eine Festungsinsel schon erobert wurde (Insel-ID → Zahl; bleibt auch nach einer Rückeroberung) */
  conquests?: Record<string, number>;
  /** Lebendiges Meer: Welt-Ereignisse, Konvois, Strömungen (Mittellinie flach x, z, …) und Wetterzellen */
  seaEvents?: { x: number; z: number; kind: PoiKind; name: string; color?: string }[];
  convoys?: { x: number; z: number; name: string; threatened: boolean; heading?: number }[];
  currents?: { name: string; pts: number[] }[];
  cells?: { x: number; z: number; r: number; kind: 'gewitter' | 'nebelbank' | 'flaute'; label: string }[];
  /** Kartierte Zonen um Häfen und Leuchttürme; alles andere ist unkartiertes Pergament */
  chartZones?: { x: number; z: number; r: number }[];
  /** Liegt eine Hafen-Blockade (Welt-Ereignis) vor dieser Insel? */
  blockaded?: (id: string) => boolean;
  /** 6.0: See-Regionen, Expeditionen, Überfälle, Biolumineszenz */
  seas?: MapSea[];
  expeditions?: MapExpedition[];
  raids?: MapRaid[];
  glow?: MapGlow[];
  /** Name des Auftragsziels (für die Beschriftung) */
  targetName?: string;
}
