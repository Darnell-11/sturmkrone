/**
 * Etappe 5.0b – die eigene Armada im Spielstand (`SaveData.armada`): bis zu fünf Flottenschiffe neben dem Flaggschiff, laufende See-Expeditionen,
 * wartende Logbücher, Formation und Haltung der Begleitschiffe. EINE Datenquelle: das Flaggschiff steht weiter in `SaveData.ship`, Kapitäne und
 * Matrosen der Flottenschiffe tragen ihre Zuteilung am Crew-Mitglied (`Officer.ship`, `Sailor.ship` in `crew/crewTypes.ts`). Reine, JSON-taugliche
 * Daten: keine Netze, keine Funktionen.
 */
import type { ShipEvolution } from '../data/shipEvolution';

/** Liegt im Dock · fährt als Begleitschiff · ist auf Expedition · schwer beschädigt (im Dock, Reparatur nötig) */
export type ArmadaStatus = 'dock' | 'escort' | 'expedition' | 'wrecked';
/** Keil · Flanke · Nachhut */
export type FleetFormation = 'keil' | 'flanke' | 'nachhut';
/** Fokus auf mein Ziel · Eskortieren (nur Selbstverteidigung) · Aggressiv · Abstand/Rückzug */
export type FleetStance = 'fokus' | 'eskorte' | 'aggressiv' | 'rueckzug';
/** Handels-Konvoi · Kaperfahrt · Sturmkrone-Tiefsee-Jagd */
export type RouteId = 'konvoi' | 'kaperfahrt' | 'tiefsee';
export type ExpeditionOutcome = 'triumph' | 'erfolg' | 'flucht';

/** Ein Flottenschiff (nie das Flaggschiff) */
export interface ArmadaShip {
  uid: string;
  /** vom Spieler beim Kauf vergeben */
  name: string;
  /** Klasse 0 … 6 (Index in `SHIP_CLASSES`) */
  cls: number;
  /** eigene Ausbaustufen Rumpf/Segel/Kanonen (neu gekauft 1/1/1) */
  evo: ShipEvolution;
  /** Rumpf 0 … 1 (0 = schwer beschädigt, nie versenkt) */
  hp: number;
  status: ArmadaStatus;
  /** Begleiter-Platz 0 … 2 (nur bei `escort`), sonst −1 */
  slot: number;
}

/** Eine laufende Expedition: läuft über die Wanduhr (`Date.now()`), auch offline */
export interface Expedition {
  uid: string;
  /** Flottenschiff (uid) */
  ship: string;
  route: RouteId;
  /** Start in ms (Wanduhr) */
  startedAt: number;
  /** Dauer in ms */
  duration: number;
  /** Zufall der Auflösung (deterministisch) */
  seed: number;
  /** Erfolgsaussicht 0 … 1 beim Start (Anzeige) */
  chance: number;
}

/** Eine Beute-Zeile des Logbuchs */
export interface LogLoot { kind: 'gold' | 'good' | 'letters' | 'bandages' | 'rum' | 'trinket' | 'gear'; n: number; good?: string; rarity?: string }

/** Logbuch einer heimgekehrten Expedition (wartet auf „Beute einsammeln“) */
export interface Logbook {
  uid: string;
  ship: string;
  shipName: string;
  route: RouteId;
  outcome: ExpeditionOutcome;
  loot: LogLoot[];
  /** Erfahrung des Kapitäns */
  xp: number;
  /** Rumpfschaden 0 … 1 */
  damage: number;
  /** Kapitän (uid) beim Start */
  captain: string | null;
  /** Heimkehr in ms (Wanduhr) */
  at: number;
}

export interface ArmadaState {
  v: 2;
  ships: ArmadaShip[];
  expeditions: Expedition[];
  logs: Logbook[];
  formation: FleetFormation;
  stance: FleetStance;
  /** Name des Flaggschiffs (leer = Klassenname) */
  flagName: string;
  /** nächste Kennung */
  seq: number;
}
