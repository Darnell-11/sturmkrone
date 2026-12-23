/**
 * Patch 4.9.8b – Inselleben als reine Daten (ohne three.js, ohne DOM): Haupt-Figuren (je eine Mechanik), Fill-Bevölkerung mit Tagesablauf,
 * Wege, Unterstände, Sitzplätze und die Tierwelt einer Insel. Die Engine (`islandLife.ts`, `islandWildlife.ts`) kennt keine Insel beim Namen –
 * eine neue Insel ist ein neues Blueprint (Vorlage: `data/ankerLifeBlueprint.ts`, zweites Beispiel `data/outpostLifeBlueprint.ts`).
 *
 * Alle Orte in Inselkoordinaten (Welt = Inselmitte + Ort). `Spot` = [x, z, Blickrichtung wie `rotation.y`].
 */
import type { NpcRole } from '../data/characterParts';

export type P2 = readonly [number, number];
export type Spot = readonly [number, number, number];

/** Tagesabschnitte: Morgen 06 – 11, Mittag 11 – 18, Abend 18 – 01, tiefe Nacht 01 – 06 */
export type DayPhase = 'morgen' | 'mittag' | 'abend' | 'nacht';
export const DAY_PHASES: readonly DayPhase[] = ['morgen', 'mittag', 'abend', 'nacht'];
/** Wetter-Stufen des Lebens (Bewölkt und Nebel zählen als klar) */
export type WeatherMode = 'klar' | 'regen' | 'sturm' | 'orkan';

/** Arbeit einer Haupt-Figur an ihrer Station (ruhige Rollen-Animation, nie ein Emote) */
export type HeroWork = 'hammer' | 'counter' | 'stall' | 'net' | 'harbor' | 'yard' | 'shrine' | 'mayor' | 'drill' | 'host';

/**
 * Haupt-Figur: genau eine Person je Mechanik (Laden, Auftrag, Anheuern, Schmiede). `id` = Kennung in `TOWN_NPCS` (Dialog, Laden, Aufträge,
 * Auftragsmarken über `SeaWorld.npcPos`). `shelter` liegt trocken und offen an der Station (nie hinter einer Tür) – dorthin im Orkan.
 */
export interface HeroNpcDef {
  id: string;
  work: Spot;
  act: HeroWork;
  shelter: Spot;
  /** welche Mechanik hängt an der Figur (Prüfbogen und Integritätstest) */
  interaction: 'shop' | 'quest' | 'hire' | 'forge' | 'dialog';
  /** Requisiten an der Station (nur Beschreibung für Prüfbogen und Test) */
  props: string;
}

/** Rollen der Fill-Bevölkerung */
export type FillRole = 'dock' | 'kunde' | 'seemann' | 'wache' | 'buerger';

/** Was eine Fill-Figur gerade tut */
export type LifeAct = 'stand' | 'work' | 'talk' | 'sit' | 'patrol' | 'inside' | 'shelter' | 'stroll' | 'carry';

/** Ort-Gruppe mit Standplätzen (eine Person je Platz; `talk`-Zonen: Plätze = Mitte einer Gesprächsrunde aus 2 – 3 Leuten) */
export interface LifeZone {
  id: string;
  kind: 'work' | 'stand' | 'talk' | 'stroll';
  spots: readonly Spot[];
  /** trocken (Arkade, Vordach, Innenraum)? */
  covered?: boolean;
  /** Innenraum (Taverne, Kathedrale, Schmiede): drinnen gezählt, Regen fällt dort nie */
  indoor?: boolean;
  /** 6.0: Arbeit an diesen Plätzen (`WORK_CLIP`), wenn sie von der Rolle abweicht (Netze flicken) */
  clip?: HeroWork | 'dock' | 'guard';
}

/** 6.0: Lasten der Kistenträger */
export type CargoKind = 'kiste' | 'fass';
/** Ende einer Trägerstrecke: Standplatz und zwei Ablageplätze vor den Füßen */
export interface CarryEnd { at: Spot; slots: readonly [Spot, Spot] }
/**
 * 6.0: Strecke eines Kistenträgers (Lager ↔ Steg). Drei Lasten sind unterwegs: je eine wartet an jedem Ende, eine trägt der Mann – am Ziel stellt
 * er seine ab und nimmt die andere mit zurück. So entsteht und verschwindet nie eine Kiste vor den Augen des Spielers.
 */
export interface CarryRoute { id: string; a: CarryEnd; b: CarryEnd; loads: readonly [CargoKind, CargoKind, CargoKind] }

/** Streifenrunde der Wache (geschlossene Schleife); `post` = trockener Posten im Orkan */
export interface PatrolLoop { id: string; pts: readonly P2[]; post: Spot }

/** Sitzplatz auf echtem Möbel (Hocker, Bank): `y` = Oberkante der Sitzfläche (Inselhöhe), Blick = `yaw` */
export interface SeatAnchor { x: number; z: number; y: number; yaw: number; kind: 'hocker' | 'bank'; zone: string }

/** Haustür: hier gehen Leute „nach Hause“ (Figur blendet am Türblatt aus und tritt dort wieder heraus) */
export interface DoorAnchor { x: number; z: number; yaw: number }

/** Zeile des Tagesablaufs einer Rolle: Zonen (gewichtet über Wiederholung), Tätigkeit, Anteil draußen */
export interface PhaseRule { zones: readonly string[]; act: LifeAct; out: number }
export type RoleSchedule = Record<DayPhase, PhaseRule>;

export interface FillRoleDef {
  role: FillRole;
  count: number;
  /** Aussehen und Lebensprofil (`randomLook`, `NPC_LIFE`) */
  npc: NpcRole;
  /** Gehtempo m/s und Körpergröße (Faktor) */
  speed: readonly [number, number];
  scale: readonly [number, number];
  schedule: RoleSchedule;
  /** Unterstand bei Regen/Sturm (Zonen) und im Orkan (Zonen; leer = nach Hause) */
  rain: readonly string[];
  orkan: readonly string[];
  /** wird nass erst ab Sturm (Hafenarbeiter, Wachen) */
  hardy?: boolean;
}

export interface FillPopulation {
  roles: readonly FillRoleDef[];
  zones: readonly LifeZone[];
  patrolLoops: readonly PatrolLoop[];
  /** Zonen-Kennungen, die als Unterstand zählen (Prüfbogen) */
  shelters: readonly string[];
  seatAnchors: readonly SeatAnchor[];
  doors: readonly DoorAnchor[];
  /** Wachen, die im Orkan ihren Posten halten (Rest geht ins Trockene) */
  orkanGuards: number;
  /** 6.0: Strecken der Kistenträger (Tätigkeit `carry`; eine Person je Strecke) */
  carry?: readonly CarryRoute[];
}

/** Wege: Linienzüge (Gassen, Kai, Stege, Hallen); die Engine verbindet Punkte, die sich treffen (≤ 1,2 m) */
export interface LifeNavDef { paths: readonly { id: string; pts: readonly P2[] }[]; /** 6.0: Abstand, ab dem Punkte verschiedener Linien ein Knoten werden (m; Standard `NAV.join`) */ join?: number }

export interface GullPerch { x: number; y: number; z: number; yaw: number }
export interface WildlifeDef {
  /** Sitzplätze der Möwen auf echten Kanten (Poller, Brüstungen, First) */
  gullPerches: readonly GullPerch[];
  /** Flugkreise (Mitte, Radius, Höhe) über Hafen, Kai, Kathedrale, Mauern */
  gullZones: readonly { x: number; z: number; r: number; y: number }[];
  /** Fischschwärme: Mitte, Radius, Tiefe unter der Wasseroberfläche (immer unter Wasser) */
  fishZones: readonly { x: number; z: number; r: number; depth: number }[];
  /** Hunde: Plätze (stehen/liegen) und Unterstand */
  dogZones: readonly { spots: readonly Spot[]; shelter: Spot }[];
  /** Katzen: Sitzplätze x, z, Höhe, Blickrichtung (Kiste, Mäuerchen, Fischersteg), dazu der Absprungpunkt am Boden (fehlt er: gleicher Ort), und Unterstand */
  catZones: readonly { spots: readonly (readonly [number, number, number, number, number?, number?])[]; shelter: Spot }[];
  /** Krabben: Linien auf nassem Sand (Wasserlinie) */
  crabZones: readonly { pts: readonly P2[] }[];
}

/** Klang-Ankerpunkte des Lebens (Markt-Gemurmel, Taverne, Möwen am Kai) */
export interface LifeAudioDef { market: { x: number; z: number; r: number }; tavern: { x: number; z: number; r: number } }

export interface IslandLifeBlueprint {
  id: string;
  /** Startwert aller Entscheidungen (Tagesablauf, Aussehen, Tempo) */
  seed: number;
  heroNpcs: readonly HeroNpcDef[];
  fillPopulation: FillPopulation;
  nav: LifeNavDef;
  wildlife: WildlifeDef;
  audio: LifeAudioDef;
}
