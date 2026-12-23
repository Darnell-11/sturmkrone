/**
 * Etappe 5.0b – alle Zahlen und Texte der Armada: Kaufpreise, Klassen-Aufstieg, Reparatur, Expeditions-Routen, Begleiter-Formel und die fünf
 * Gesetze der Begleitschiffe. Reine Daten ohne three.js.
 */
import type { FleetFormation, FleetStance, RouteId } from './fleetTypes';

/** Flottenschiffe neben dem Flaggschiff (6 Schiffs-Plätze gesamt) */
export const ARMADA_MAX = 5;
/** Begleiter-Plätze auf See */
export const ESCORT_SLOTS = 3;
/** Gold je Kauf: 1. … 5. Flottenschiff (immer eine Schaluppe 1/1/1) */
export const BUY_PRICES: readonly number[] = [15000, 35000, 75000, 140000, 240000];
/** Klassennamen (Index = Klasse 0 … 6) */
export const CLASS_LABEL: readonly string[] = ['Schaluppe', 'Brigg', 'Korvette', 'Fregatte', 'Galeone', 'Linienschiff', 'Leviathan'];
/** Höchstlänge eines Schiffsnamens */
export const NAME_MAX = 24;

/** Klassen-Aufstieg: Gold und Hartholz für den Schritt von Klasse i auf i + 1 (Schaluppe → Brigg … Linienschiff → Leviathan) */
export const PROMOTE_COST: readonly { gold: number; wood: number }[] = [
  { gold: 12000, wood: 20 },
  { gold: 28000, wood: 35 },
  { gold: 52000, wood: 55 },
  { gold: 90000, wood: 80 },
  { gold: 150000, wood: 110 },
  { gold: 240000, wood: 150 },
];

/** Reparatur: Gold je fehlendem Anteil Rumpf (Klasse 0 … 6); Bergung eines schwer beschädigten Schiffs kostet das 1,5-Fache */
export const REPAIR_GOLD: readonly number[] = [900, 1400, 2100, 3000, 4200, 5800, 8000];
export const SALVAGE_K = 1.5;
/** Verkauf: Anteil des Werts (Kaufpreis-Stufe + Aufstiege + Ausbauten) */
export const SELL_K = 0.35;

/** Begleiter auf See: max(0, 4 − Spielerschiffe) */
export const ESCORT_BASE = 4;
export const escortCap = (playerShips: number): number => Math.max(0, Math.min(ESCORT_SLOTS, ESCORT_BASE - Math.max(1, Math.floor(Number.isFinite(playerShips) ? playerShips : 1))));

/** Rumpf unter diesem Anteil: das Begleitschiff zieht sich zurück und gilt als schwer beschädigt */
export const WRECK_AT = 0.04;
/** Begleiten erst ab diesem Rumpf */
export const ESCORT_MIN_HP = 0.25;

export interface RouteDef {
  id: RouteId;
  name: string;
  /** Dauer in Minuten (schnelle Segel kürzen bis zur unteren Grenze) */
  min: number;
  max: number;
  risk: 'niedrig' | 'mittel' | 'hoch';
  /** Grund-Erfolgsaussicht und Abzug je Risiko */
  base: number;
  /** Erfahrung des Kapitäns */
  xp: number;
  /** Rumpfschaden je Ausgang (Anteil, von … bis) */
  dmg: Record<'triumph' | 'erfolg' | 'flucht', [number, number]>;
  desc: string;
}

export const ROUTES: readonly RouteDef[] = [
  {
    id: 'konvoi', name: 'Handels-Konvoi', min: 15, max: 30, risk: 'niedrig', base: 0.78, xp: 140,
    dmg: { triumph: [0, 0.06], erfolg: [0.05, 0.16], flucht: [0.3, 0.5] },
    desc: 'Geleit für Kauffahrer entlang der inneren Ringe: Gold, Holz und Planken, Munition, Verbände und Rum.',
  },
  {
    id: 'kaperfahrt', name: 'Kaperfahrt', min: 30, max: 60, risk: 'mittel', base: 0.6, xp: 360,
    dmg: { triumph: [0.04, 0.12], erfolg: [0.12, 0.3], flucht: [0.4, 0.65] },
    desc: 'Jagd auf feindliche Prisen: viel Gold, Kaperbriefe, seltene und epische Schmuckstücke, starke Erfahrung.',
  },
  {
    id: 'tiefsee', name: 'Sturmkrone-Tiefsee-Jagd', min: 60, max: 120, risk: 'hoch', base: 0.42, xp: 800,
    dmg: { triumph: [0.08, 0.2], erfolg: [0.2, 0.42], flucht: [0.55, 0.85] },
    desc: 'Hinaus in den Sturmgürtel: Kaperbriefe in Bündeln, epische bis mythische Schmuckstücke, höchste Erfahrung.',
  },
];
export const ROUTE_BY_ID: Readonly<Record<RouteId, RouteDef>> = Object.fromEntries(ROUTES.map((r) => [r.id, r])) as Record<RouteId, RouteDef>;
export const isRoute = (v: unknown): v is RouteId => v === 'konvoi' || v === 'kaperfahrt' || v === 'tiefsee';

/** Aussicht: höchstens / mindestens */
export const CHANCE_MAX = 0.97;
export const CHANCE_MIN = 0.15;
/** Anteil der Erfolge, die ein Triumph sind */
export const TRIUMPH_SHARE = 0.42;
/** 6.0: Aussicht auf ein Socket-Ausrüstungsstück aus der Tiefsee-Jagd (Erfolg / Triumph) und seine Seltenheiten */
export const DEEP_GEAR = { erfolg: 0.22, triumph: 0.45, table: [['episch', 0.68], ['legendaer', 0.26], ['mythisch', 0.06]] } as const;
/** So viele wartende Logbücher hält die Kajüte; darüber hinaus sticht keine neue Expedition in See (nie verfällt Beute) */
export const LOG_MAX = 40;
/** Beute-Faktor je Ausgang */
export const OUTCOME_LOOT: Record<'triumph' | 'erfolg' | 'flucht', number> = { triumph: 1.5, erfolg: 1, flucht: 0.35 };
export const OUTCOME_LABEL: Record<'triumph' | 'erfolg' | 'flucht', string> = { triumph: 'Triumph', erfolg: 'Erfolg', flucht: 'Knappe Flucht' };
/** eine Expedition, deren Start mehr als einen Tag in der Zukunft liegt (Uhr zurückgestellt), beginnt neu */
export const CLOCK_SKEW_MS = 24 * 3600 * 1000;

export const FORMATIONS: readonly { id: FleetFormation; label: string; desc: string }[] = [
  { id: 'keil', label: 'Keil', desc: 'Zwei Schiffe schräg hinter den Flanken, eines in der Kiellinie.' },
  { id: 'flanke', label: 'Flanke', desc: 'Breite Linie neben dem Flaggschiff: beide Breitseiten frei.' },
  { id: 'nachhut', label: 'Nachhut', desc: 'Kiellinie hinter dem Flaggschiff: schmal und sicher.' },
];
export const STANCES: readonly { id: FleetStance; label: string; short: string; desc: string }[] = [
  { id: 'fokus', label: 'Fokus auf mein Ziel', short: 'Fokus', desc: 'Alle Begleiter greifen das Ziel des Kapitäns an.' },
  { id: 'eskorte', label: 'Eskorte / Defensiv', short: 'Eskorte', desc: 'Formation halten, nur feuern, wer der Flotte nahe kommt.' },
  { id: 'aggressiv', label: 'Aggressiv', short: 'Aggressiv', desc: 'Feinde in Reichweite selbstständig angreifen.' },
  { id: 'rueckzug', label: 'Abstand / Rückzug', short: 'Rückzug', desc: 'Jede Verfolgung abbrechen und zum Flaggschiff zurück.' },
];
export const isFormation = (v: unknown): v is FleetFormation => v === 'keil' || v === 'flanke' || v === 'nachhut';
export const isStance = (v: unknown): v is FleetStance => v === 'fokus' || v === 'eskorte' || v === 'aggressiv' || v === 'rueckzug';

/** Gegner, auf die ein Begleitschiff je Haltung feuert bzw. losfährt: Reichweite um sich und um das Flaggschiff (m) */
export const STANCE_RANGE: Record<FleetStance, { self: number; leash: number }> = {
  fokus: { self: 420, leash: 600 },
  eskorte: { self: 110, leash: 300 },
  aggressiv: { self: 360, leash: 520 },
  rueckzug: { self: 0, leash: 0 },
};

/** Gesetz 2: Abstand zu anderen Schiffen mindestens das 1,6-Fache der größeren Schiffslänge (Mitte zu Mitte) */
export const SPACING_K = 1.6;
/** Gesetz 3: eine Schusslinie gilt als frei, wenn sie jeden befreundeten Rumpf um so viel (m) verfehlt */
export const FIRE_LINE_MARGIN = 6;
/** Kanonenschaden eines Begleitschiffs gegenüber einem Spielerschiff gleicher Stufe (die Besatzung zielt schlechter als der Kapitän) */
export const ESCORT_DMG_K = 0.7;
/** Erfahrung des Kapitäns für einen Abschuss seines Begleitschiffs */
export const ESCORT_KILL_XP = 90;

/** Ab dieser Entfernung zum Flaggschiff (m) werden Nachzügler direkt auf ihren Platz gesetzt (Schnellreise, Heimschleppen, Raid-Wechsel) */
export const FLEET_RECALL_DIST = 700;
/** Gesetz 1: beim Ankern halten Begleitschiffe mindestens so viel Abstand (m) zu allen Stegen und zur Küste (Reede, nie im Hafenbecken) */
export const FLEET_ANCHOR_CLEAR = 45;

/** Schiffsnamen-Vorschläge beim Kauf (eigene Schöpfungen) */
export const NAME_IDEAS: readonly string[] = [
  'Sturmmöwe', 'Gischtläufer', 'Nebelkrähe', 'Salzherz', 'Graue Witwe', 'Wellenbrecher', 'Seewolf', 'Kupferflosse', 'Ankerglück II', 'Donnerkiel',
  'Morgenrot', 'Schwarze Brise', 'Eisenmöwe', 'Treibgut', 'Silberkiel',
];
