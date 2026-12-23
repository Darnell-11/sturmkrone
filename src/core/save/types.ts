// Aufbau eines Spielstands. Bei jeder Änderung: SAVE_VERSION erhöhen und in migrations.ts eine Migration ergänzen.
import { classOfCreation, type ClassSave } from '../../data/classes';
import type { MegaSaveState } from '../../data/megaIslands';
import type { KaiserSaveState } from '../../data/kaiserBattle';
import { defaultLook, type CharacterLook } from '../../data/characterParts';
import { DEFAULT_SHIP_LOOK, type AmmoId, type ShipLook } from '../../data/ships';
import { START_MARINE_STANDING, type FactionId } from '../../data/factions';
import { emptyEconomy, type EconomyState } from '../../data/economy';
import { neutralEvolution, starterEvolution, type ShipEvolution } from '../../data/shipEvolution';
import { emptyCosmetics, type ShipCosmeticsSave } from '../../data/shipCosmetics';
import { newInstance, type InstanceSave } from '../../story/tutorialInstance';
import { emptyStory, type StoryState } from '../../story/storyState';
import { emptyUnlocks, type ConquestRecord, type Unlocks } from '../../raid/occupation';
import { emptyRaidSave, type RaidSave } from '../../raid/raidSave';
import { emptyReputation, type FactionReputationState } from '../../data/reputation';
import type { WorldEventState } from '../../world/worldEventDirector';
import type { FactionWarState } from '../../world/factionWarEngine';
import { emptyChart, type ChartState } from '../../world/mapDiscovery';
import { emptyTalents, type TalentSave } from '../talentRules';
import { newAllegiance, type AllegianceSave } from '../../data/allegiance';
import type { WarQuestState } from '../../story/warQuests';
import type { Waypoint } from '../../ui/map/waypoint';
import type { CrewRoster } from '../../crew/crewTypes';
import { starterRoster } from '../../crew/crewRules';
import type { ArmadaState } from '../../fleet/fleetTypes';
import { emptyArmada } from '../../fleet/fleetRules';

export const SAVE_VERSION = 31;

export interface QuestProgress { id: string; step: number; count: number }

export interface ProgressState {
  flags: Record<string, unknown>;
  quest: number;
  /** Laufende Aufträge */
  quests: QuestProgress[];
  /** Abgeschlossene Aufträge */
  done: string[];
  /** Offene Schatzkarten (Insel-IDs) */
  maps: string[];
  stats: { kills: number; sunk: number; boarded: number; treasures: number; rescued: number };
  /** Ansehen bei den Weltmächten, −100 … +100 (seit Version 12; bisher nur `marine`: ab 20 verbündet, unter 0 feindlich, siehe data/factions.ts) */
  standing: Partial<Record<FactionId, number>>;
  /**
   * Eroberte Festungsinseln (seit Version 13), Schlüssel = Insel-ID: Besatzungs-Timer `occupiedUntil` (Uhr = `meta.playTime`), Zahl der
   * Eroberungen und Stand der Rückeroberungs-Flotte (raid/occupation.ts). Fehlt in älteren Spielständen (dann leer).
   */
  conquest?: Record<string, ConquestRecord>;
  /** Dauerhafte Freischaltungen aus Raids: Fraktions-Segel, Verzierungen und erbeutete Boss-Stücke – gehen bei einer Rückeroberung nie verloren */
  unlocks?: Unlocks;
  /** 6.0 (seit Version 31): kleine Überfälle, Kajüten-Kasse, Raid-Zähler und Trophäen-Offiziere (raid/raidSave.ts); fehlt in älteren Ständen (dann leer) */
  raids?: RaidSave;
  /** 6.0 (seit Version 31): Gedächtnis der Hauptgeschichte – Entscheidungen, Geschenke, übersprungene Kapitel (story/storyState.ts); fehlt es, ordnet `placeStory` den Stand ein */
  story?: StoryState;
  /** Fraktions-Ehre, Kopfgeld und Baupläne aus Seeschlachten (seit Version 14); das Ansehen steht in `standing`. Fehlt in älteren Spielständen (dann leer). */
  reputation?: FactionReputationState;
  /** Handel, Fracht, Unterhalt, Fahndungsdruck und freigeschaltete Munition (seit Version 16, data/economy.ts); fehlt in älteren Spielständen */
  economy?: EconomyState;
  /**
   * 4.7A (seit Version 24): Instanz – Gewitter-Prolog, private Einführung „Ankerglück“ oder geteilte Welt (story/tutorialInstance.ts).
   * Neue Spiele beginnen im Prolog; Stände der Version 23 und älter stehen in der geteilten Welt (`legacyInstance`).
   */
  instance?: InstanceSave;
  /**
   * 4.7E (seit Version 26): einmalige, dauerhafte Team-Wahl vor dem Rat der Gesandten und Fortschritt der Hauptkampagne (data/allegiance.ts).
   * Ältere Stände: kein Team – der Rat wartet in Ankerglück.
   */
  allegiance?: AllegianceSave;
  /**
   * 4.9.8c-7 (seit Version 28): Endgame-Kosmetik, die das Admin-Menü „Schiffe & Kosmetik (Admin)“ freigeschaltet hat – getrennt vom Verdienten
   * (`ship.cosmetics`), damit „Admin-Freischaltungen zurücksetzen“ genau diese Gaben entfernt (data/adminCosmetics.ts). Fehlt = keine.
   */
  adminCosmetics?: ShipCosmeticsSave;
}

export interface GearState {
  weapon: number; armor: number; potions: number; shrine: number;
  /** Gefundene Talismane (IDs) und der angelegte */
  trinkets: string[];
  trinket: string | null;
  /** Inventar (alles optional: alte Spielstände bekommen Standardwerte, siehe core/inventory.ts ensureGear) */
  /** Verbrauchsgüter außer Proviant (ID → Anzahl) */
  items?: Record<string, number>;
  /** Gekaufte Kopfbedeckungen und die angelegte */
  heads?: string[];
  head?: string | null;
  /** Schnellleiste (Tasten 1–4): Güter-IDs */
  bar?: (string | null)[];
  /** Angelegte Waffen- und Rüstungsstufe, falls nicht die höchste */
  weaponEq?: number;
  armorEq?: number;
  /** Gekaufte Ausrüstungsstücke (IDs aus GEAR) und die angelegten je Platz (seit Version 11) */
  owned?: string[];
  worn?: Partial<Record<'hands' | 'legs' | 'feet' | 'offhand', string | null>>;
  /** Beute-Ausrüstung (data/gear.ts): besessene Stücke, angelegte je Platz und eigene Farben (Haupt-, Zierfarbe) */
  loot?: string[];
  outfit?: Partial<Record<'head' | 'shoulder' | 'chest' | 'cloak' | 'hands' | 'legs' | 'feet' | 'mainhand' | 'offhand', string | null>>;
  dyes?: Record<string, [string, string]>;
  /** 6.0 (seit Version 31): Kleiderschrank – für immer freigeschaltete Aussehen der Socket-Ausrüstung (gear600/wardrobe.ts) */
  wardrobe?: string[];
  /** 6.0: gezeigtes Aussehen je Platz, getrennt von den Werten (fehlt = wie angelegt, 'aus' = nichts zeigen) */
  transmog?: Partial<Record<'head' | 'shoulder' | 'chest' | 'cloak' | 'hands' | 'legs' | 'feet' | 'mainhand' | 'offhand', string>>;
}

export interface ShipState {
  /** Aktuelle Klasse (Index in SHIP_CLASSES) */
  tier: number;
  /** Gekaufte Klassen */
  owned: number[];
  look: ShipLook;
  ammo: AmmoId;
  /** Rumpfzustand 0 … 1 */
  hull: number;
  /** Segelzustand (Segel-HP) und Crew-% 0 … 1; fehlt in älteren Spielständen (dann 1). 4.9.8c-7: die Crew ist entfernt – `crew`/`crewPools` werden nur noch mitgeführt */
  sail?: number;
  crew?: number;
  /**
   * Anteil je Besatzungsgruppe 0 … 1 (`matrosen`, `truppen`), seit der Zwei-Stufen-Crew. Fehlt in älteren Spielständen:
   * dann gilt `crew` für die Seeleute und die Truppen sind leer. `crew` bleibt als Seeleute-Anteil für alte Programmversionen erhalten.
   */
  crewPools?: Record<string, number>;
  /** Ausbauten der Werft (je 0 … 5): Kanonen, Rumpf, Segel */
  /**
   * Ausbaustufen (Evolution) je Schiffsklasse, Schlüssel = Klassenindex als Text (seit Version 17, ersetzt `up`): Rumpf, Segel und Kanonen je 1 … 5
   * (data/shipEvolution.ts). Fehlt ein Eintrag, gilt ein neues Schiff (1/1/1).
   */
  evo: Record<string, ShipEvolution>;
  /** 4.9.8c-6: besessene Endgame-Kosmetik (Galionsfiguren, Gold-Fassungen, Schiffs-Effekte); fehlt in älteren Ständen (= nichts) */
  cosmetics?: ShipCosmeticsSave;
}

/**
 * Crew aus Ständen bis 4.9.8c (2.9.88 bis 4.9.8c). 4.9.8c-7 hat die Crew entfernt: das Feld bleibt nur, damit alte Spielstände unverändert laden –
 * das Spiel liest und schreibt es nicht mehr (neue Spiele tragen die leere Form).
 */
export interface CrewState {
  /** Angeheuerte Crew (Kennungen der entfernten Crew-Tabelle) */
  hired: string[];
  /**
   * Offiziere im Land- und Entertrupp in Rangfolge. Es kämpfen die ersten `officerSlots(Schiffsklasse)`; weitere bleiben als Reserve
   * erhalten (nichts wird gelöscht, wenn man auf ein kleineres Schiff wechselt).
   */
  party: string[];
  /** Treue 0 … 100 */
  loyalty: Record<string, number>;
  /** Massentruppen (Stufe 2): Truppentyp → Köpfe (data/troops.ts). Namenlos, ohne Treue. Fehlt in älteren Spielständen (dann leer). */
  troops?: Record<string, number>;
  /** Plätze im Land-/Entertrupp, die beim letzten Speichern galten (früher aus der Schiffsklasse); nur noch mitgeführt */
  officerSlots?: number;
}

export interface SkillState {
  /** Gelernte Fähigkeiten mit Stufe */
  learned: Record<string, number>;
  /** Drei Plätze für aktive Fähigkeiten */
  slots: (string | null)[];
  /** Freie Fähigkeitspunkte */
  sp: number;
  /** Zweige, deren Faji erwacht ist */
  awakened: string[];
}

export type Faction = 'pirat' | 'marine';
export type FightStyle = 'faust' | 'schwert' | 'effekt';

export interface SaveData {
  version: number;
  meta: {
    created: number;
    updated: number;
    /** Gespielte Zeit in Sekunden */
    playTime: number;
    /** Spielversion, mit der zuletzt gespeichert wurde */
    gameVersion: string;
    /** 6.0: Revision – zählt mit jedem Speichern hoch; bei zwei Fassungen desselben Platzes gewinnt die höhere (src/db). Fehlt in Ständen vor 6.0. */
    rev?: number;
  };
  player: {
    name: string;
    faction: Faction;
    style: FightStyle;
    blade: string;
    /** Zweite Waffe (Platz 2, StyleId) und aktiver Platz 0/1 – fehlt in alten Spielständen (dann gilt der Standard) */
    alt?: string;
    slot?: 0 | 1;
    /** Action-Stil der Spielfigur (4.6A: einer der sechs physischen Stile oder Faji-Wirken) – fehlt in alten Spielständen (dann gilt der Kampfstil) */
    actionStyle?: string;
    /** Faji-Künste (4.6B): ausgerüstete Kunst, Meisterschaft je Kunst (Formstufe 1 – 7), Willenskraft-Aura – fehlt in alten Spielständen (`cleanFaji`) */
    faji?: { equipped: string | null; mastery: Record<string, number>; aura: number };
    /**
     * 4.7B (seit Version 25): feste Klasse – Faustkämpfer, Schwertkämpfer oder Faji-Wirker mit genau einer Spezialisierung, gelernte Knoten des
     * 60-Punkte-Klassenbaums, Ränge der Geistes-Faji (data/classes.ts). Fehlt der Eintrag (alter Stand), leitet ihn die Migration ab.
     */
    cls?: ClassSave;
    /** Stufe 1 … 100 aus Erfahrung; 101 nur nach der Aufstiegs-Prüfung (Phase 4.6E, `talents.ascended`) */
    level: number;
    xp: number;
    gold: number;
    fame: number;
    look: CharacterLook;
  };
  world: {
    boat: { x: number; z: number; heading: number } | null;
    /** Uhrzeit 0 … 24 */
    time: number;
    /** Wetter-ID aus data/world.ts */
    weather: string;
    /** 6.0: Spieltag seit Beginn (Mondphase, Leuchtnächte); fehlt in alten Ständen = 0 */
    day?: number;
    /**
     * Das lebendige Meer (seit Version 19, Phase 4.3C): Welt-Ereignisse, Handelskonvois und Wetterzellen als reine Daten (world/worldEventDirector.ts).
     * null = noch keins (es entsteht beim Spielstart neu).
     */
    seaEvents?: WorldEventState | null;
    /**
     * Entdeckte Inseln und kartierte Zonen der Weltkarte (Phase 4.3D, in Version 19 ergänzt; world/mapDiscovery.ts). Fehlt der Eintrag (Spielstand der Version 18
     * oder ein früher Stand der Version 19), gelten alle bereits besuchten oder eroberten Inseln als entdeckt (`chartOnLoad`).
     */
    chart?: ChartState;
    /**
     * Ruhezeiten der Mega-Inseln (4.4A, ohne neue Versionsnummer: fehlt das Feld, ist alles bereit): verbleibende Sekunden je geräumtem Bezirk
     * (15 Minuten) und besiegtem Insel-Kommandanten (25 Minuten), siehe `megaToSave`/`cleanMegaSave` in data/megaIslands.ts.
     */
    mega?: MegaSaveState;
    /**
     * Kaiser-Zitadellen (4.5D, ohne neue Versionsnummer: fehlt das Feld, stehen alle fünf unentdeckt und in voller Stärke): verbleibende Ruhezeit des
     * besiegten Kaisers (45 Minuten) und die Zahl der Siege je Kaiser, siehe `kaiserToSave`/`cleanKaiserSave` in data/kaiserBattle.ts.
     */
    kaiser?: KaiserSaveState;
    /**
     * Das Ökosystem der Mächte (seit Version 20, Phase 4.5A, world/factionWarEngine.ts): Kassen, Ressourcen, Verträge, Armadas, Großschlachten,
     * Belagerungen und der Besitz eroberbarer Inseln als reine Daten. null = noch keins (es entsteht beim Spielstart aus den Inseldaten neu).
     */
    factionWar?: FactionWarState | null;
    /**
     * 4.7E (seit Version 27): Live-Kriegs-Quests aus der laufenden Welt-Simulation (story/warQuests.ts) – Zustand, gemeinsame Fortschrittszähler und
     * Beiträge je Spieler, getrennt vom Rendering (Gruppen in Phase 4.8A).
     */
    warQuests?: WarQuestState | null;
    /** 6.0 (seit Version 31): eigener Wegpunkt auf der Karte in Weltkoordinaten (ui/map/waypoint.ts); null oder fehlend = keiner */
    waypoint?: Waypoint | null;
  };
  progress: ProgressState;
  gear: GearState;
  skills: SkillState;
  ship: ShipState;
  crew: CrewState;
  /** Besiegte Legenden der Rangliste */
  legends: string[];
  /**
   * Talente (seit Version 22, Phase 4.6E, core/talentRules.ts): investierte Ränge in 18 Bäumen, Meisterschafts-Siegel, kosmische Punkte, Aufstieg auf
   * Stufe 101, besiegte Kaiser-Inseln, gesammelte und gebundene Kaiser-Relikte und Mythische Baupläne, ausgerüstete Ultimate-Evolutionen.
   */
  talents?: TalentSave;
  /**
   * 5.0a (seit Version 29): die Bord-Crew (crew/crewTypes.ts) – Offiziere mit Posten, Sternen und Schmuck, Deck-Matrosen mit Verträgen, Kaperbriefe,
   * Kaper-Münzen, Pity-Zähler, Moral. `crew` (oben) ist der alte Stand bis 4.9.8c-7 und wird nur noch geladen, nie gelesen.
   */
  roster?: CrewRoster;
  /**
   * 5.0b (seit Version 30): die eigene Armada (fleet/fleetTypes.ts) – bis zu fünf Flottenschiffe neben dem Flaggschiff, Expeditionen über die Wanduhr,
   * Logbücher, Formation und Haltung. Ersetzt die Flotte aus 4.3.1 (`fleet`) und den leeren Platzhalter aus 5.0a (`fleet5`), beide werden beim Laden umgewandelt.
   */
  armada?: ArmadaState;
  /** Vollständiger Spielstand aus Sturmkrone 1.0 – bleibt erhalten, damit spätere Meilensteine Crew, Fähigkeiten usw. übernehmen können. */
  legacy10?: Record<string, unknown>;
}

export function createSave(name: string, faction: Faction, gameVersion: string, now = Date.now()): SaveData {
  return {
    version: SAVE_VERSION,
    meta: { created: now, updated: now, playTime: 0, gameVersion },
    player: {
      name: name.trim().slice(0, 24) || (faction === 'pirat' ? 'Fynn' : 'Rekrut'),
      faction,
      style: 'schwert',
      blade: 'saebel',
      level: 1,
      xp: 0,
      gold: 200,
      fame: 0,
      look: defaultLook(faction),
      // 4.7B: feste Klasse (das Spiel setzt sie bei der Erschaffung aus Kampfstil und Klinge)
      cls: classOfCreation('schwert', 'saebel'),
    },
    world: { boat: null, time: 9, weather: 'klar', day: 0, seaEvents: null, chart: emptyChart(), mega: {}, kaiser: {}, factionWar: null, warQuests: null, waypoint: null },
    // 4.7A: neue Spiele beginnen im Gewitter-Prolog (danach die private Einführung „Ankerglück“); 4.7E: der Rat der Gesandten wartet
    progress: { ...defaultProgress(faction), instance: newInstance(), allegiance: newAllegiance(), raids: emptyRaidSave((now % 2147483647) | 1), story: emptyStory() },
    gear: { weapon: 0, armor: 0, potions: 3, shrine: 0, trinkets: [], trinket: null, items: {}, heads: [], head: null, bar: ['proviant', null, null, null], owned: [], worn: {}, wardrobe: [], transmog: {} },
    // 4.6H: ein gemeinsamer Punktetopf – der Startpunkt (früher ein Faji-Punkt) liegt als Bonus-Talentpunkt bereit
    skills: { learned: {}, slots: [null, null, null], sp: 0, awakened: [] },
    ship: defaultShip(faction),
    crew: { hired: [], party: [], loyalty: {} },
    legends: [],
    talents: { ...emptyTalents(), bonus: 1 },
    // 5.0a: Starter-Offizier, volle Matrosen-Crew der Klasse, zehn Willkommens-Kaperbriefe
    roster: starterRoster((now % 2147483647) | 1, 0),
    armada: emptyArmada(),
  };
}

export function defaultProgress(faction: Faction = 'pirat'): ProgressState {
  return { flags: {}, quest: 0, quests: [], done: [], maps: [], stats: { kills: 0, sunk: 0, boarded: 0, treasures: 0, rescued: 0 }, standing: { marine: START_MARINE_STANDING[faction] }, conquest: {}, unlocks: emptyUnlocks(), reputation: emptyReputation(), economy: emptyEconomy() };
}

export function defaultShip(faction: Faction, tier = 0): ShipState {
  const owned = Array.from({ length: tier + 1 }, (_, i) => i);
  // Das Startschiff beginnt auf Stufe 2/2/2; mitgelieferte höhere Klassen (alte Spielstände, Werkstatt) auf den neutralen Grundwerten (Stufe 3)
  const evo: Record<string, ShipEvolution> = {};
  for (const c of owned) evo[String(c)] = tier === 0 ? starterEvolution() : neutralEvolution();
  return { tier, owned, look: DEFAULT_SHIP_LOOK(faction), ammo: 'kugel', hull: 1, evo, cosmetics: emptyCosmetics() };
}
