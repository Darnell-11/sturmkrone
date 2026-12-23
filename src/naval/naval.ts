import { audio } from '../audio/audio';
import { HULL_DAMAGE } from '../data/hullDamage';
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Color,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  SrcAlphaFactor,
  ZeroFactor,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type Camera,
  type Scene,
} from 'three';
import { registerWarm } from '../render/shaderPool';
/** Netz für die Vorwärm-Stufe vormerken und zurückgeben */
const registerWarmMesh = <T extends import('three').Object3D>(o: T): T => { registerWarm(o); return o; };
import { NoColorSpace, type Material, type Object3D, type Texture } from 'three';
import type { CombatFx } from '../combat/fx';
import { AMMO, DEFAULT_SHIP_LOOK, factionShipLook, HULL_COLORS, SAIL_COLORS, SEA_SPEED, SHIP_CLASSES, type AmmoId, type NavalRole, type ShipLook } from '../data/ships';
import { BORDER_FORTS, BORDERS, FACTIONS, borderDistance, marineStance, sectorAt, type FactionId, type PowerId } from '../data/factions';
import { BATTLE, battleSite, compassWord, nextDelay, sideSize, type BattleSite } from './battleRules';
import { cannotBeSunk } from './shipSim';
import { spotInFan, type AimSpot } from './aimSpot';
import { AI_BOARD, startAiBoard, stepAiBoard, wantsBoard, type AiBoardEnd, type AiBoardInput, type AiBoardState, type AiBoardWish } from './aiBoarding';
import { PredictiveMaritimeSteering, aiSpreadK, arriveRadius, createAiNav, fireRangeOf, newSteerCommand, newSteerSelf, newSteerTarget, noteRam, resetGoal, FLANK, flankGoal, standoffOf, type AiNavState, type SteerCommand, type SteerSelf, type SteerTarget } from './shipSteering';
import { clamp, clamp01, distToSegment, wrapAngle } from '../core/mathUtil';
import { ESCORT_DMG_K, FIRE_LINE_MARGIN, FLEET_ANCHOR_CLEAR, FLEET_RECALL_DIST, STANCE_RANGE } from '../fleet/fleetData';
import { fleetSpawnPoint, formationPoint, lineOfFireClear, type FlagMotion, type FlagPose, type FormationOffset, type Hull2, type HullPose } from '../fleet/fleetFormation';
import type { FleetFormation, FleetStance } from '../fleet/fleetTypes';
import { aiCannon, aiHullFactor, capVolley, dangerOfLevel, WORLD_BOSS_HIT_CAP, type VolleyWindow } from '../data/balanceConfig';
import { canSplitShip, type ShipSplitInfo } from '../data/cataclysms';
import type { ShipCut } from '../data/actionKit';
import type { SeaShipRole } from '../world/tradeConvoys';
import { JAEGER, type WorldBossId } from '../data/seaEvents';
import type { ShipEvolution } from '../data/shipEvolution';
import { portIndices, aiEvolution, evoStats } from '../data/shipEvolution';
import { gmSalvoK } from '../data/shipEvoLook';
import { aiMayRam, hasSwivels, ramContact, ramDamage, ramImpulse, swivelCooldown, swivelDamage, swivelTarget, type Kin } from './ramming';
import { RAM, SWIVEL } from '../data/balanceConfig';
import { REP, hasService, isHostile, isPeaceful, judgeBattle, newStats, type BattleStats } from '../data/reputation';
import { broadsideSide, canHarm, relationOf, type RelationContext, type TargetRelation } from '../combat/targetLock';
import { PLAYABLE_RADIUS } from '../data/world';
import { Ship, type SeaEnv } from '../entities/ship/ship';
import type { SwivelMount } from '../entities/ship/shipEvoParts';
import { toon } from '../render/toon';
import type { CombatOverlay } from '../ui/combatOverlay';
import type { IslandGround, Pier } from '../world/islandGround';
import type { ParticleSystem } from '../world/particles';
import type { SmokeSystem } from '../world/smoke';
import { crateGeo, type DebrisSystem } from '../world/debris';
import { hasProp, propGroup } from '../world/worldProps';
import { CRYSTAL_FOOT, fajiCrystal } from '../world/fajiCrystal';
import { battleFx } from '../vfx/battleFx';
import { groundSigns, type GroundSign } from '../vfx/groundSigns';
import { seaHalo, elementComet, ghostBroadside, ghostVeil, palOfHex, seaRush } from '../vfx/elementVfx';
import { BERNSTEINSEE, regionAt, seaLevelAt } from '../data/regions';
import { ElementFx } from '../faji/elementFx';
import { ELEMENT_COLORS, type ActiveDef, type Element } from '../data/skills';
import { keepIf } from '../core/arrays';
import { pickHelmTarget } from '../data/seaArts';

const G = 9.8;
const BALL_SPEED = 46;
/** 4.9.8c-3: Zielbogen – Abschnitte und halbe Breite des Bands (m) */
const ARC_SEG = 32;
const ARC_HALF_W = 0.42;
/** Zielmarke der Breitseite: Altgold */
const MARK_GOLD = { r: 1.15, g: 0.72, b: 0.22 } as const;

/** Ab dieser Entfernung zum Spieler (Meter) bekommen Schüsse und Treffer der KI untereinander nur den kleinen Rauchfleck */
const FAR_FX = 240;
/** 4.92: Stufe der Zielschiffe der Klassen-Vorschau (Gefahrenstufe 3: Klingen-Ultimates zerteilen sie wie im Spiel) */
export const SHOWCASE_LEVEL = 12;
/** Hilfsvektoren der Drehbassen-Darstellung (nichts in der Spielschleife neu anlegen) */
const _mz = new Vector3();
const AXIS_UP = new Vector3(0, 1, 0);
const SWIVEL_TRACER = new Color(3.4, 2.2, 0.6);
/** Schwenkzeit vor dem Schuss und Haltezeit auf dem Ziel (Sekunden) */
const SWIVEL_AIM_T = 0.4;
/** Geisterfeuer der Spektral-Breitseite */
const SPECTRAL_COL = new Color(0.6, 3.2, 2.4);
/** 4.9.8a-Fix: Einschlag an Land – Erdbrocken, Steinfunken, Staub (statt Wassersäule) */
const PIER_WOOD = '#7a5a3a', CRATE_WOOD = '#6F4C2B';
const SWIVEL_HOLD_T = 2.4;

/** Ort eines Ultimate-Einschlags in Festungen (wiederverwendet) */
const _blast = new Vector3();
/** Lage eines fliegenden Druckschlags (nur im selben Takt gelesen) */
const SHOT_P = new Vector3();

/** 5.0b: ein Begleitschiff auf See (aus der Armada, `Game.syncFleet`): Kennung = uid des Flottenschiffs */
export interface EscortSpec { id: string; name: string; cls: number; evo: ShipEvolution; hp: number; look: ShipLook; slot: number }

export interface EnemyShip {
  ship: Ship;
  role: NavalRole;
  level: number;
  state: 'patrol' | 'engage' | 'flee';
  wander: { x: number; z: number };
  aiT: number;
  name?: string;
  companion?: boolean;
  /** 5.0b: Begleitschiff der Armada (uid des Flottenschiffs, fleet/fleetTypes.ts); Söldner-Begleiter im Raid haben keine */
  fleetId?: string;
  /** 5.0b: schwer beschädigtes Begleitschiff zieht sich zurück (Sekunden bis zum Abbau); nie versenkt */
  retreatT?: number;
  /** 5.0b: zuletzt von diesem Begleitschiff getroffen (Gutschrift an den Spieler, Erfahrung an den Kapitän) */
  escortHit?: { id: string; t: number };
  /** Legende der Rangliste */
  legendId?: string;
  /** Geisterschiff (nur nachts im Nebelarchipel) */
  ghost?: boolean;
  /** Zustand der KI-Lenkung (Manöver, Haltezeit, Kurs, Segel, Ziel-Kennung): reine Daten, siehe naval/shipSteering.ts */
  nav?: AiNavState;
  /** Hinweis „jetzt entern“ schon gezeigt */
  weakNoted?: boolean;
  /** Übungsschiff aus der Einführung (wie in 1.0): angeschlagen, schießt schwächer */
  training?: boolean;
  /** 4.91: Zielschiff der Klassen-Vorschau (liegt still, schießt nie, zählt nie als Abschuss; die Vorschau stellt es nach dem Untergang neu auf) */
  showcase?: boolean;
  /** Durch Entern erobert (nicht versenkt) */
  captured?: boolean;
  /** Weltmacht des Schiffs (data/factions.ts): bestimmt Rumpf, Segelmuster und Flagge; Marine-Schiffe können friedlich sein (siehe Ansehen) */
  power?: FactionId;
  /** Marine-Patrouillenboot einer Grenzfestung (BORDER_FORTS-ID): kreuzt auf der Grenzlinie */
  station?: string;
  /** Der Spieler hat auf dieses Marine-Schiff geschossen: es ist ab jetzt feindlich */
  provoked?: boolean;
  /** Wachschiff einer Raid-Instanz bzw. Schiff einer Rückeroberungs-Flotte: hält seine Station, wird nie entfernt */
  raid?: 'guard' | 'recon';
  /** Rückeroberungs-Flotte (Besatzung): Kennung der Insel, die sie zurückholen will */
  reconId?: string;
  /** 6.0: die Blockade ist gebrochen – das übrige Wachschiff stellt das Feuer ein, läuft zum Ziel ab und verschwindet am Horizont */
  routed?: { t: number; x: number; z: number };
  /** 6.0: Wachschiff eines schlafenden Außenpostens – liegt vor Anker und wehrt sich erst, wenn jemand den Posten oder das Schiff angreift */
  dormant?: boolean;
  /** 6.0: laufendes Flankenmanöver eines Begleitschiffs (`on` = unterwegs auf die Gegenseite, `t` = Sekunden darin bzw. Pause danach) */
  flank?: { on: boolean; t: number };
  home?: { x: number; z: number };
  /** 4.7A: Bühnen-Schiff einer Inszenierung (Prolog): sinkt sichtbar, zählt aber nie als Abschuss (keine Beute, keine Erfahrung, kein Auftrag) */
  stage?: boolean;
  /** 4.7A: Schiff eines anderen Kapitäns (geteilte Welt; bis zum Netz in 4.8 ein lokaler Stellvertreter): fährt seine Runde, kämpft nie, ist unverwundbar für den Spieler */
  /**
   * 4.7A/4.8A: Schiff eines anderen Kapitäns. `mmo` = Kennung des Mitspielers (MMO-Schicht: bewegt über Schnappschüsse statt über die KI,
   * Beziehung `rel` und Schadens-Erlaubnis `harm` setzt `world/mmoLive.ts` nach Gruppe, Diplomatie und Schutzzonen)
   */
  peer?: { pts: number[]; leg: number; mmo?: string; rel?: TargetRelation; harm?: boolean };
  /** Kennung in der Raid-Sitzung (RaidGuardDef.guardId) */
  guardId?: string;
  /** Teilnehmer einer Seeschlacht an der Grenze (KI gegen KI): Nummer der Schlacht und Seite (0, 1; 2 = Marine-Patrouille, die eingreift) */
  battle?: { id: number; side: 0 | 1 | 2 };
  /** Marine-Schiff, das dem Spieler (Dienststatus) gegen feindliche Schiffe hilft */
  helper?: boolean;
  /** Kopfgeldjäger oder Fahnder einer Macht, hinter dem Spieler her */
  hunter?: boolean;
  /** Zeitpunkt des letzten Treffers durch den Spieler (Takt des Seesystems) */
  lastPlayerHit?: number;
  /** Schiff wurde für Enterphase und Nur-Entern-Regel eingerichtet (Ship.canDisable / noKill) */
  armed?: boolean;
  /** Der Abschuss (Enterphase oder Untergang) zählt schon in der Bilanz der Seeschlacht */
  countedSunk?: boolean;
  /** Zeit des letzten Hinweises „nur Entern“ */
  noKillHint?: number;
  /** Wird gerade vom Spieler geentert (setzt die Seewelt): Schüsse anderer Schiffe richten nichts an, eine Seeschlacht läuft weiter, bis der Enterkampf entschieden ist */
  boarded?: boolean;
  /** Schiff eines Welt-Ereignisses oder Handelskonvois (Phase 4.3C): die Seewelt (world/worldEventsLive.ts) führt es, die KI fährt nach `aiEvent` */
  ev?: EventShipLink;
  /** 4.9: geteilter Gegner der MMO-Schicht (world/sharedEntities.ts) */
  shared?: SharedLink;
}

/**
 * 4.9: Verbindung eines Schiffs zum geteilten Gegner beim Shard: Kennung (leer, bis der Shard sie vergibt), eigener Schlüssel, Besitzer (steuert
 * KI und Leben, meldet beides) oder Kopie (folgt dem Schnappschuss, ohne KI; Schaden geht über `Ship.netHit` an den Shard), Ziel der
 * Aggro-Tabelle als Schiff in 3D (nur beim Besitzer), Untergang gemeldet
 */
export interface SharedLink { id: string; key: string; owner: boolean; aggro: Ship | null; dead: boolean }

/** Was ein Ereignis-Schiff beim Erscheinen braucht (Klasse, Aussehen, Stufe, Ausbau, Rumpf, Verbindung zum Ereignis) */
export interface EventShipSpec {
  x: number; z: number; heading: number; classTier: number; level: number; look: ShipLook; role: NavalRole; power?: FactionId; name: string;
  evo: ShipEvolution; hullFrac: number; sailFrac: number; maxHull?: number; link: EventShipLink; ghost?: boolean;
  /** 6.0: Tiefgang der Ladung (m), Schlagseite (rad), gebrochene Masten (Havarist) */
  laden?: number; listing?: number; masts?: number;
}

/**
 * Verbindung eines KI-Schiffs zu seinem Welt-Ereignis oder Konvoi (reine Daten): Besitzer und Eintrag im Zustand des Directors, Rolle, Route, Formation
 * und Zone. Opt-In: ein Ereignis-Schiff greift den Spieler nur an, wenn er in die Zone fährt (Blockade, Weltboss) oder zuerst schießt (`provoked`).
 */
export interface EventShipLink {
  /** Kennung des Ereignisses bzw. Konvois und des Schiffseintrags (`SeaShipRec.id`) */
  owner: string;
  recId: string;
  role: SeaShipRole;
  /** Führer der Formation (entityId des Frachters bzw. der Galeone) */
  leadId: string | null;
  /** Route (flach x, z, …; dieselbe Liste wie im Ereignis) und nächster Wegpunkt */
  route: number[] | null;
  leg: number;
  /** Zone: wer hineinfährt, wird angegriffen */
  zone: { x: number; z: number; r: number } | null;
  /** Beute eines Korsaren (entityId des Frachters) */
  preyId: string | null;
  bossId: WorldBossId | null;
  /** Platz in der Formation (0 = Führer) */
  slot: number;
  /** Laufende Salve gegen den Spieler (Anti-One-Shot der Weltbosse) */
  volley?: VolleyWindow;
}

/** Eine laufende Seeschlacht zwischen zwei Mächten an einer Grenzlinie */
export interface SeaBattle {
  id: number;
  site: BattleSite;
  t: number;
  stats: BattleStats;
  marineDone: boolean;
  smokeT: number;
  /** 6.0: Schiff, aus dem die Rauchfahne steigt, und Kennungen von Fahne und Pulverdampf */
  smoker?: Ship | null;
  smokeId?: readonly [string, string];
  announced: boolean;
  /** Der Spieler hat mindestens einmal getroffen */
  engaged: boolean;
  /** Gegen welche Seite die Marine kämpft (bevorzugt die der Schwarzsegel) */
  marineFoe: 0 | 1;
  ended?: boolean;
  /** Großschlacht der FactionWarEngine (Kennung der Schlacht, Phase 4.5A): ohne Zeitlimit und ohne Marine-Eingreifen; Schiffe und Ende führt die Seewelt */
  war?: string;
}

/** Markierung einer laufenden Seeschlacht für Kompass und Weltkarte */
export interface BattleMark { id: number; x: number; z: number; a: FactionId; b: FactionId; left: [number, number]; borderIndex: number }

/** Ergebnis einer Seeschlacht an das Spiel (nur wenn der Spieler eingegriffen hat): Bilanz und Grund des Endes */
export interface BattleResult { id: number; stats: BattleStats; reason: 'besiegt' | 'zeit' | 'verlassen'; sides: [FactionId, FactionId] }

/** Ein Gegner in Teilschritten (queueEnemy) */
interface SpawnJob { it: Generator<SpawnYield, EnemyShip | null>; hunter: boolean; done?: (e: EnemyShip) => void }
/** Was ein Bauschritt meldet: nichts (weiter, solange Zeit ist), `'gpu'` (Textur hochgeladen: Schluss für dieses Bild), `'wait'` (wartet auf den Browser) */
export type SpawnYield = void | 'gpu' | 'wait';
/** Textur-Upload der Grafikkarte (Renderer) */
export interface TexUpload { ready(t: Texture): boolean; upload(t: Texture): boolean; /** Uniforms eines schon übersetzten Materials (6.0, Vorladen der Titelbühne) */ uniforms?(m: Material): Record<string, { value: unknown }> | undefined }
interface Ball {
  mesh: Mesh; vel: Vector3; /** null: Kugel einer Küstenbatterie */ owner: Ship | null; dmg: number; ammo: AmmoId; life: number; trail: number;
  /** 4.9: nur Darstellung (Breitseite eines Mitspielers bzw. seines Gegners): Einschlag zeigen, nichts verrechnen */
  fake?: boolean;
  /** 4.9: Pfeifen im Vorbeiflug schon gespielt */
  whistled?: boolean;
}

/** Bauwerke, die Kugeln der eigenen Flotte treffen können (Seetor, Mauern, Batterien der Raid-Insel) */
export interface BallTarget {
  hitBall(p: Vector3, dmg: number, ammo: AmmoId): boolean;
  /** 6.0: Ziele, die der Feuerfächer des Spielers aufnimmt (immer dieselbe Liste, `alive`/`hot` werden nachgeführt) */
  aims?(): readonly AimSpot[];
}
const NO_SPOTS: readonly AimSpot[] = [];
const spotY = (t: Ship | AimSpot): number => (t as Partial<AimSpot>).aimY ?? 0.6;
interface Crate { mesh: Object3D; x: number; z: number; gold: number; shard: boolean; t: number; glow: number; foam: number }

export interface NavalHooks {
  shake(a: number): void;
  /** Gerichteter Kamerastoß (Welt-Richtung, Stärke 0 … 1,5): eigene Breitseite (Rückstoß), Kanonentreffer, Rammstoß */
  kick?(dirX: number, dirZ: number, strength: number): void;
  hitstop(t: number): void;
  message(t: string): void;
  sunk(e: EnemyShip): void;
  loot(gold: number, shard: boolean): void;
  /** 5.0b: ein Begleitschiff ist schwer beschädigt und zieht sich zurück (kein Untergang): „Schwer beschädigt (im Dock)“, Kapitän schwer verwundet */
  fleetLost?(fleetShipId: string): void;
  /** 5.0b: ein Begleitschiff hat ein Ziel kampfunfähig geschossen oder versenkt (Beute und Erfahrung gehören dem Spieler, Erfahrung auch dem Kapitän) */
  fleetKill?(fleetShipId: string): void;
  /** Seeschlacht beginnt in der Nähe (Meldung) bzw. endet (nur wenn der Spieler eingegriffen hat: Auswertung) */
  battleStart?(m: BattleMark, where: string): void;
  battleEnd?(r: BattleResult): void;
  /** 4.8A: Treffer des Spielers auf das Schiff eines Mitspielers (Spieler gegen Spieler): der Shard prüft und rechnet, nicht die eigene Welt */
  peerHit?(e: EnemyShip, dmg: number): void;
  /** 4.9: ein eigener geteilter Gegner trifft das Schiff eines Mitspielers (der Shard reicht es weiter) */
  entPeerHit?(e: EnemyShip, playerId: string, dmg: number): void;
  /** 4.9: eine Breitseite bzw. ein Bugschuss wurde abgefeuert (Spieler oder KI): Übertragung an die Mitspieler */
  volley?(ship: Ship, side: number, n: number, tx: number, tz: number, bow: boolean): void;
  /** 6.0: eine Kugel schlägt ins Wasser (Schaumring, in leuchtenden Nächten eine Licht-Fontäne) */
  waterHit?(x: number, z: number): void;
  /** 6.0: ein Schiff feuert weit weg vom Spieler (Seeschlacht am Horizont): Blitz und verspäteter Donner (world/farBattle.ts) */
  farShot?(x: number, y: number, z: number, dx: number, dz: number): void;
  /** 6.0: ein Schiff einer Macht ist in einer Schlacht gesunken (ohne den Spieler): Trümmer und Überlebende */
  battleLoss?(e: EnemyShip): void;
  /** 6.0: Kann das Schiff des Spielers gerade geentert werden (am Steuer, frei auf See)? Liefert die Abwehr am Enter-Posten, sonst null */
  boardReady?(): { hands: number; officer: boolean } | null;
  /** 6.0: Enter-Versuch eines Gegners – Ankündigung, fliegende Haken, Ausgang (`e` fehlt, wenn der Angreifer verschwunden ist) */
  aiBoard?(e: EnemyShip | null, what: 'anlauf' | 'haken' | AiBoardEnd): void;
}


/** Feindschiffe, Kanonenkugeln, Beute und Faji auf See. */
export class NavalSystem {
  enemies: EnemyShip[] = [];
  player: Ship | null = null;
  playerFaction: 'pirat' | 'marine' = 'pirat';
  playerLevel = 1;
  playerRank = 0;
  /** Ansehen bei einer Weltmacht (setzt die Welt aus dem Spielstand); Marine: ab 20 verbündet, unter 0 feindlich */
  standingOf: (id: FactionId) => number = () => 0;
  /** 4.6J: Mächte, mit denen der Spieler verbündet ist (setzt das Spiel: Marine-Dienst, Kriegsaufträge); ihre Schiffe nehmen keinen Schaden vom Spieler */
  readonly allyPowers = new Set<string>();
  /**
   * 4.7E: Team des Spielers (einmalig geschworen): seine Schiffe sind dauerhaft verbündet – nie provozierbar, nie Ziel von Kanonen, Rammstößen oder
   * Ultimates, sie greifen den Spieler nie an und helfen ihm gegen Feinde. Setzt nur `Game.syncAllies`.
   */
  teamPower: string | null = null;
  /** 4.7E: Mächte im Krieg mit dem Team: ihre Schiffe sind Feinde (roter Zielring), auch bei gutem Ansehen */
  readonly warFoes = new Set<string>();
  /** 4.7E: gehört das Schiff zum Team des Spielers? */
  isTeamShip(e: EnemyShip): boolean { return !!this.teamPower && e.power === this.teamPower; }
  /** 4.6J: angewähltes Ziel der MMO-Erfassung (setzt die Seewelt je Bild): Breitseiten und Bugkanone richten sich darauf aus */
  aimTarget: EnemyShip | null = null;
  /** Beziehungs-Kontext für `relationOf` (Ansehen prüft hier schon `peaceful`, darum ohne eigene Schwellen) */
  private readonly relCtx: RelationContext = { standing: () => 0, allies: this.allyPowers, peaceAt: Number.POSITIVE_INFINITY, allyAt: Number.POSITIVE_INFINITY };

  /**
   * 4.6J: Beziehung eines Schiffs zum Spieler (reine Regel `relationOf`): eigene Flotte und Marine-Helfer verbündet, verbündete Mächte ebenfalls
   * (solange nicht provoziert), friedliche Durchfahrt neutral, sonst Feind.
   */
  shipRelation(e: EnemyShip): TargetRelation {
    if (e.peer?.mmo) return e.peer.rel ?? 'neutral';
    if (e.showcase) return 'hostile';
    const calm = this.peaceful(e);
    return relationOf({
      own: !!(e.companion || e.fleetId || e.captured), ally: !!(e.helper || e.peer) || this.isTeamShip(e), provoked: !!e.provoked,
      hostile: !!((e.raid && !e.dormant) || e.hunter) || (!calm && !(e.power && this.allyPowers.has(e.power))) || (!!e.power && this.warFoes.has(e.power)), power: e.power, civilian: calm,
    }, this.relCtx);
  }

  /** 4.6J: darf der Spieler (bzw. seine Flotte) dieses Schiff beschädigen? (Treffer-Prüfung `canHarm`) */
  playerMayHarm(e: EnemyShip): boolean { return e.peer?.mmo ? !!e.peer.harm : canHarm('friendly', this.shipRelation(e)); }
  /** 6.0: Riffe auf offener See (Schatzwracks): Hindernisse für die Fühler der KI; das Spielerschiff schiebt die Seewelt selbst zurück */
  readonly reefs: { id: string; x: number; z: number; r: number }[] = [];
  /** Raid-Instanz aktiv: keine natürlichen Begegnungen, keine Grenzpatrouillen, Wachschiffe bleiben bestehen */
  raidMode = false;
  /**
   * 4.7A: private Instanz (Gewitter-Prolog, Einführung „Ankerglück“): keine natürlichen Begegnungen, keine Grenzpatrouillen, keine
   * Kopfgeldjäger und keine Seeschlachten – nur, was die Einführung selbst aufstellt (Spähboot, Bühnen-Schiffe)
   */
  quiet = false;
  /** Anzahl Begleitschiffe im Raid (eigene plus Söldner); null = nach Rang wie sonst */
  raidEscorts: number | null = null;
  /** Laufende Seeschlachten an den Grenzlinien (höchstens eine zugleich) */
  battles: SeaBattle[] = [];
  /** Seeschlachten aus: für Prüfungen und Raids */
  battlesOn = true;
  /** Detailstufe der Grafikstufe (Teilchenfaktor: 0,35 Low, 0,6 Mid, ab 1 High): bestimmt Schiffe je Seite und Aufwand der Schlachteffekte */
  detail = 1;
  private battleId = 0;
  private battleT = nextDelay(true);
  private clock = 0;
  /** Kopfgeld auf den Spieler je Macht (setzt das Spiel aus dem Spielstand): zieht Kopfgeldjäger an */
  bountyOf: (id: FactionId) => number = () => 0;
  private huntT = 90;
  /** Bauwerke der Raid-Insel, die Kugeln der eigenen Flotte treffen */
  raidTargets: BallTarget | null = null;
  /** Zusätzliches Ziel für Kanonenkugeln (Seeungeheuer) */
  extraTarget: { hitTest(p: Vector3): boolean; damage(n: number): void } | null = null;
  /** Weltboss-Ungeheuer (Tiefsee-Leviathan): Kugeln des Spielers und seiner Flotte treffen seinen Körper */
  bossTarget: { hitTest(p: Vector3): boolean; damage(n: number, pen: number): number } | null = null;
  /** Fahrtfaktor eines Schiffs aus Meeresströmung und Wetterzelle (setzt die Seewelt; 1 = keiner) */
  flowK: (s: Ship) => number = () => 1;
  /** Besitzer einer Grenzfeste (4.5A: eroberbar); nur Festen in Marine-Hand stellen Patrouillenboote */
  fortOwner: (fortId: string) => FactionId | null = () => 'marine';
  /** Faktor auf die Sichtweite der KI an einem Ort (Nebelbänke; setzt die Seewelt) */
  sightK: (x: number, z: number) => number = () => 1;
  /** Der Spieler hat ein Schiff eines Welt-Ereignisses oder Konvois getroffen, gerammt oder beschossen (setzt die Seewelt, Phase 4.3C) */
  onEventHit: (e: EnemyShip) => void = () => {};
  /** Kanonenschaden des Spielers */
  canDmg = 14;
  reloadMult = 1;
  /** Pulverdampf, Rauchsäulen und Wrackteile (setzt die Welt) */
  smoke: SmokeSystem | null = null;
  debris: DebrisSystem | null = null;
  private balls: Ball[] = [];
  private crates: Crate[] = [];
  private spawnT = 20;
  private ballGeo = new SphereGeometry(0.3, 14, 10);
  // Beutekisten und Brandkugeln teilen sich Netz und Material (vorher je Stück neu angelegt und nie freigegeben)
  private crateGeo = crateGeo();
  private fireMat = new MeshBasicMaterial({ color: new Color(4, 1.6, 0.4) });
  // Zielfächer wie in 1.0: hell links und rechts, rot, sobald ein Gegner darin ist
  private fanGroup = new Group();
  private fans: Mesh[] = [];
  private fanMats = [0, 1].map(() => new ShaderMaterial({
    uniforms: { uColor: { value: new Color(0xffffff) }, uOpacity: { value: 0.06 }, uIn: { value: 8 }, uOut: { value: 72 }, uArc: { value: 0 }, uTime: { value: 0 }, uLen: { value: 6 } },
    vertexShader: 'varying vec3 vP; varying vec2 vU; void main(){ vP = position; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // Fächer: kaum sichtbare Fläche (sie färbt sonst den Rumpf des Ziels), dafür ein feiner heller Saum am Rand der Reichweite.
    // Zielbogen (`uArc`): Leuchtspur mit hellem Kern und weichen Rändern, Lichtpunkte laufen auf der Wurfbahn zum Ziel
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uIn, uOut, uArc, uTime, uLen; varying vec3 vP; varying vec2 vU;
      void main() {
        float t = clamp((length(vP.xz) - uIn) / (uOut - uIn), 0.0, 1.0);
        float fill = smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.85, 0.97, t)) * (0.2 + 0.5 * t) * 0.16;
        float rim = smoothstep(0.9, 0.965, t) * (1.0 - smoothstep(0.975, 1.0, t)) * 1.6;
        float c = 1.0 - abs(vU.y * 2.0 - 1.0), run = fract(vU.x * uLen - uTime);
        float core = smoothstep(0.5, 0.95, c) * (0.35 + 0.65 * smoothstep(0.0, 0.5, run) * (1.0 - smoothstep(0.62, 0.9, run)));
        // ohne Ziel (uArc 2) wandern nur Lichtpunkte die Bahn entlang: als durchgehende Linie stand sie wie ein Draht über dem Meer
        float frei = step(1.5, uArc), punkt = smoothstep(0.15, 0.9, c) * smoothstep(0.42, 0.485, run) * (1.0 - smoothstep(0.49, 0.515, run)) * (1.0 - 0.7 * vU.x);
        float arc = mix(c * c * 0.26 + core, punkt, frei) * smoothstep(0.0, 0.06, vU.x) * (1.0 - 0.5 * smoothstep(0.94, 1.0, vU.x));
        gl_FragColor = vec4(uColor * mix(1.0, 1.0 + 0.9 * core, min(uArc, 1.0)), mix(fill + rim, arc, min(uArc, 1.0)) * uOpacity);
      }`,
    transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
    // Alpha-Kanal nicht verändern: er markiert Wasser für Konturen und Schattierung
    blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  }));
  private fanRange = 0;
  /** 4.93A-Fix: ein Fächer-Netz für die Vorwärm-Stufe (das Programm der Zielfächer entstand sonst beim ersten Zielen auf See) */
  readonly fanWarm = registerWarmMesh(new Mesh(new RingGeometry(8, 72, 40, 1, 0, 1.24).rotateX(-Math.PI / 2), this.fanMats[0]));
  /** Zielmarken der beiden Breitseiten auf den Wellen um das Ziel (`vfx/groundSigns.ts`) */
  private readonly marks: (GroundSign | null)[] = [null, null];
  /**
   * 4.9.8c-3: Zielbogen am Steuer – die echte Wurfbahn der aktiven Breitseite je Seite (Mündung → Aufschlag, gleiche Ballistik wie `broadside`)
   * als waagrechtes, halbdurchsichtiges Band. Warmes Gold, wenn die Salve ein feindliches Schiff sicher trifft, sonst ein blasser Bogen bis zur
   * Reichweite. Material = Kopie der Zielfächer (gleiches Programm, eigene Werte); Netz vorab angelegt, je Bild nur die Lage.
   */
  private readonly arcs = [0, 1].map(() => {
    const geo = new BufferGeometry();
    const pos = new BufferAttribute(new Float32Array((ARC_SEG + 1) * 2 * 3), 3);
    pos.setUsage(DynamicDrawUsage);
    geo.setAttribute('position', pos);
    const uv = new Float32Array((ARC_SEG + 1) * 4);
    for (let k = 0; k <= ARC_SEG; k++) { uv[k * 4] = uv[k * 4 + 2] = k / ARC_SEG; uv[k * 4 + 3] = 1; }
    geo.setAttribute('uv', new BufferAttribute(uv, 2));
    const idx: number[] = [];
    for (let k = 0; k < ARC_SEG; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, c, b, b, c, d); }
    geo.setIndex(idx);
    const mat = this.fanMats[0].clone();
    mat.uniforms.uArc.value = 1;
    const m = new Mesh(geo, mat);
    m.name = 'zielbogen';
    m.renderOrder = 4;
    m.frustumCulled = false;
    m.visible = false;
    this.fanGroup.add(m);
    return m;
  });
  /** 4.9.8c-3: Zähler für Prüfungen (Bögen gezeigt, davon gold) */
  readonly arcStats = { shown: 0, gold: 0 };
  private aimT = 0;
  /** Steht ein Ziel im Schussfeld einer Breitseite (Zielkreis sichtbar)? Die Segelkamera hebt sich dann etwas (cameraRig.navalFrame) */
  aiming = false;
  private trainCd = 0;

  /** Elementeffekte der Faji-Kräfte auf See (dieselbe Effektsprache wie an Land, nur in Schiffsgröße) */
  private efx: ElementFx;
  /** Fallende Meteore und fliegende Druckschläge */
  private shots: { size: number; drawn: number; from: Vector3; to: Vector3; t: number; dur: number; arc: number; trail: Element; done: () => void }[] = [];
  /** Verzögerte Treffer in Spielzeit (stehen in der Pause still, anders als setTimeout) */
  private timers: { t: number; fn: () => void }[] = [];
  private later(sec: number, fn: () => void) { this.timers.push({ t: sec, fn }); }
  /** Fällige Aufgaben ausführen */
  private stepTimers(dt: number) {
    if (!this.timers.length) return;
    // nur wenn wirklich etwas fällig ist, eine kleine Liste bilden (sonst kein neues Array pro Schritt)
    let anyDue = false;
    for (const x of this.timers) { x.t -= dt; if (x.t <= 0) anyDue = true; }
    if (!anyDue) return;
    const due = this.timers.filter((x) => x.t <= 0);
    keepIf(this.timers, (x) => x.t > 0);
    for (const x of due) x.fn();
  }
  /** 6.0: Kugeln, Einschläge und Zeitgeber ohne Spielbetrieb weiterführen (Orkan-Gefecht im Startbildschirm; keine KI, kein Schaden) */
  stageStep(dt: number) { this.updateBalls(dt); this.updateShots(dt); this.stepTimers(dt); }
  /** 6.0: Bühne zu Ende: fliegende Schein-Kugeln und ihre Zeitgeber verwerfen */
  stageEnd() {
    for (const b of this.balls) b.mesh.removeFromParent();
    this.balls.length = 0;
    this.timers.length = 0;
  }
  /** 4.9: Aufgabe in Spielzeit planen (Kräfte am Steuer: Treffer, wenn die Projektion ankommt) */
  schedule(sec: number, fn: () => void) { this.later(sec, fn); }
  /** Vorausschauende KI-Lenkung (Fühler, Wendekreis, Gefechts-Zustandsmaschine) */
  private readonly steering: PredictiveMaritimeSteering;
  /** Arbeitsliste der Steg-Abfrage (Broadphase) für `freeWater` */
  private readonly nearPiers: Pier[] = [];
  /** Schiffe auf der Seite des Spielers (Flaggschiff, Begleiter, Marine-Helfer): ihre Kugeln treffen einander nie (je Schritt in `registerObstacles` gefüllt) */
  private readonly friendly = new Set<Ship>();

  constructor(private scene: Scene, private env: SeaEnv, private fx: CombatFx, private overlay: CombatOverlay, private spray: ParticleSystem, private sparks: ParticleSystem, private ground: IslandGround, private hooks: NavalHooks) {
    this.efx = new ElementFx(scene, fx, sparks, { shake: (a) => hooks.shake(a), hitstop: (t) => hooks.hitstop(t), speedlines: (v) => overlay.speedlines(v) }, (x, z) => env.heightAt(x, z));
    this.steering = new PredictiveMaritimeSteering(ground, env, PLAYABLE_RADIUS);
    this.fanGroup.renderOrder = 3;
    scene.add(this.fanGroup);
  }

  // ---------- Zielhilfe (wie in 1.0) ----------

  /** Nächster Gegner im Feuerfächer einer Seite (side +1 links, −1 rechts) */
  sideTarget(side: number, range: number): Ship | null {
    const p = this.player;
    if (!p) return null;
    // 4.6J: das angewählte Ziel gewinnt, wenn es auf dieser Seite in Reichweite liegt (erweiterter Fächer)
    const at = this.aimTarget;
    if (at && at.ship.alive && !at.ship.sinking && this.playerMayHarm(at) && broadsideSide(p.heading, p.x, p.z, at.ship.x, at.ship.z, range) === side) return at.ship;
    const dir = p.heading + side * Math.PI / 2;
    let best: Ship | null = null, bd = range * 1.08;
    for (const e of this.enemies) {
      const s = e.ship;
      if (e.companion || !s.alive || s.sinking) continue;
      // 4.6J: Verbündete nie automatisch anvisieren; Neutrale nur, wenn angewählt
      const rel = this.shipRelation(e);
      if (rel !== 'hostile') continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < 6 || d > bd) continue;
      const a = ((Math.atan2(s.x - p.x, s.z - p.z) - dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(a) > 0.62) continue;
      bd = d; best = s;
    }
    return best;
  }

  /** 6.0: worauf die Breitseite dieser Seite zielt: Feindschiff oder Bauwerk (Turm, Batterie, Seetor, Bastion). Das angewählte Schiff geht immer vor. */
  sideAim(side: number, range: number): Ship | AimSpot | null {
    const s = this.sideTarget(side, range), p = this.player, L = this.raidTargets?.aims?.() ?? NO_SPOTS;
    const b = p && L.length ? spotInFan(L, p, side, range) : null;
    if (!b || !p) return s;
    if (!s) return b;
    if (!b.hot || s === this.aimTarget?.ship) return s;
    return Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(s.x - p.x, s.z - p.z) ? b : s;
  }

  /** 4.6J: darf ein Schuss des Spielers dieses Schiff beschädigen? (fremde Schiffe ohne Eintrag: ja) */
  private harmableByPlayer(s: Ship): boolean {
    for (const e of this.enemies) if (e.ship === s) return this.playerMayHarm(e);
    return true;
  }

  /** Liegt gerade ein Gegner im Feuerfächer dieser Seite? (für die Knöpfe „Links“/„Rechts“) */
  inFan(side: number, range: number) { return !!this.sideAim(side, range); }

  /**
   * Übungsschiff für die Einführung: taucht vor dem Bug auf, wenn die aktuelle Aufgabe Versenken
   * oder Entern verlangt. Zum Entern ist es schon angeschlagen. Gibt das Schiff zurück, wenn es neu ist.
   */
  ensureTraining(board: boolean): EnemyShip | null {
    const p = this.player;
    if (!p || this.trainCd > 0 || this.enemies.some((e) => e.training && e.ship.alive)) return null;
    // 4.9.8c-13: erst, wenn das Gold-Master-Modell da ist (nie ein Alt-Modell)
    if (!Ship.spawnReady(0, aiEvolution('rookie', 1))) return null;
    this.trainCd = 4;
    for (let tries = 0; tries < 10; tries++) {
      const a = p.heading + (Math.random() - 0.5) * 1.2;
      const x = p.x + Math.sin(a) * 150, z = p.z + Math.cos(a) * 150;
      if (Math.hypot(x, z) > PLAYABLE_RADIUS - 150 || this.ground.islandAt(x, z, 40)) continue;
      const foe: 'pirat' | 'marine' = this.playerFaction === 'pirat' ? 'marine' : 'pirat';
      const ship = new Ship(this.scene, 0, DEFAULT_SHIP_LOOK(foe), foe, 0, false, aiEvolution('rookie', 1));
      ship.x = x; ship.z = z; ship.heading = Math.atan2(p.x - x, p.z - z) + Math.PI / 2;
      ship.prev = { x, z, heading: ship.heading };
      ship.hull = ship.maxHull * (board ? 0.3 : 0.7);
      const e: EnemyShip = { ship, role: 'patrouille', level: 1, state: 'patrol', wander: { x, z }, aiT: 0, name: 'Übungsschiff', training: true };
      this.enemies.push(e);
      return e;
    }
    return null;
  }

  /** Fächer und Zielringe jeden Frame nachführen */
  /** 4.93-Audio: war die Breitseite je Seite im letzten Bild bereit? (Crew-Ruf beim Wechsel auf bereit) und Rumpf-Anteil für „Wasser im Unterdeck!“ */
  private readyWas = [true, true];
  private hullWas = 1;

  updateAim(dt: number, show: boolean, range: number, readyL: boolean, readyR: boolean) {
    const p = this.player;
    this.aimT += dt;
    this.fanGroup.visible = show && !!p;
    for (const a of this.arcs) a.visible = false;
    if (!show || !p) { this.unmark(0); this.unmark(1); return; }
    if (Math.abs(range - this.fanRange) > 0.5) {
      this.fanRange = range;
      for (const f of this.fans) { this.fanGroup.remove(f); f.geometry.dispose(); }
      this.fans = [1, -1].map((s, i) => {
        const start = s > 0 ? -0.62 : Math.PI - 0.62;
        const inner = p.cls.W * 0.6 + 4;
        this.fanMats[i].uniforms.uIn.value = inner;
        this.fanMats[i].uniforms.uOut.value = range;
        const m = new Mesh(new RingGeometry(inner, range, 40, 1, start, 1.24).rotateX(-Math.PI / 2), this.fanMats[i]);
        m.renderOrder = 3;
        this.fanGroup.add(m);
        return m;
      });
    }
    this.fanGroup.position.set(p.x, 1.15, p.z);
    this.fanGroup.rotation.y = p.heading;
    const near = this.enemies.some((e) => !e.companion && e.ship.alive && e.role !== 'haendler' && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) < range * 1.8);
    // Crew ruft, sobald eine Breitseite im Gefecht wieder geladen ist; und wenn der Rumpf unter ein Drittel fällt
    if (show && near) {
      const rd = [readyL, readyR];
      for (let i = 0; i < 2; i++) { if (rd[i] && !this.readyWas[i]) audio.crewCall('crew_breitseite', 14); this.readyWas[i] = rd[i]; }
    } else { this.readyWas[0] = readyL; this.readyWas[1] = readyR; }
    const hf = p.maxHull > 0 ? p.hull / p.maxHull : 1;
    if (hf < 0.34 && this.hullWas >= 0.34 && p.alive) audio.crewCall('crew_wasser', 30);
    this.hullWas = hf;
    this.aiming = false;
    [1, -1].forEach((side, i) => {
      const t = this.sideAim(side, range);
      const m = this.fanMats[i];
      const ready = side > 0 ? readyL : readyR;
      if (t) {
        this.aiming = true;
        m.uniforms.uColor.value.setHex(0xffc27a);
        m.uniforms.uOpacity.value = ready ? 0.32 + Math.sin(this.aimT * 5) * 0.06 : 0.12;
        // Schiffe: Marke auf den Wellen; Bauwerke: auf Treffhöhe
        const sea = !('aimY' in t);
        this.marks[i] = groundSigns().mark(this.marks[i], t.x, sea ? 0 : Math.max(1.5, spotY(t)), t.z, t.cls.L * 0.7, sea, MARK_GOLD, ready ? 1 : 0.42, ready ? 0.22 : 0.05);
      } else {
        this.unmark(i);
        m.uniforms.uColor.value.setHex(0xfff2dc);
        m.uniforms.uOpacity.value = near ? 0.05 : 0;
      }
      if (near || t) this.aimArc(p, i, side, range, t, ready);
    });
  }

  private unmark(i: number) { const m = this.marks[i]; if (m) { groundSigns().close(m); this.marks[i] = null; } }

  /** 4.9.8c-3: Band des Zielbogens einer Seite nachführen (Raum der Fächergruppe: Ursprung Schiffsmitte auf 1,15 m, gedreht mit dem Kurs) */
  private aimArc(p: Ship, i: number, side: number, range: number, t: Ship | AimSpot | null, ready: boolean) {
    const arc = this.arcs[i];
    const mz = side > 0 ? p.model.muzzlesL : p.model.muzzlesR;
    if (!mz.length) return;
    const mu = mz[mz.length >> 1];
    const ammo = AMMO[p.ammo];
    const ch = Math.cos(p.heading), sh = Math.sin(p.heading);
    const x0 = mu.x, y0 = mu.y, z0 = mu.z;
    let x1: number, z1: number;
    if (t) {
      const dx = t.x - p.x, dz = t.z - p.z;
      x1 = dx * ch - dz * sh; z1 = dx * sh + dz * ch;
    } else { x1 = x0 + side * range * ammo.range; z1 = z0; }
    const ddx = x1 - x0, ddz = z1 - z0, D = Math.hypot(ddx, ddz);
    if (D < 4) return;
    const ux = ddx / D, uz = ddz / D, hw = ARC_HALF_W * (t ? 1.45 : 1);
    const speed = BALL_SPEED * ammo.speed, T = D / speed;
    // gleiche Bahn wie die Kugeln: Abschuss in Mündungshöhe, Aufschlag auf 0,6 m (Wasserlinie des Ziels)
    const vy = 0.5 * G * T - (y0 - (t ? spotY(t) : 0.6)) / T;
    const P = (arc.geometry.getAttribute('position') as BufferAttribute).array as Float32Array;
    for (let k = 0; k <= ARC_SEG; k++) {
      const f = k / ARC_SEG, tau = T * f;
      const x = x0 + ddx * f, z = z0 + ddz * f, y = y0 + vy * tau - 0.5 * G * tau * tau - 1.15;
      const o = k * 6;
      P[o] = x - uz * hw; P[o + 1] = y; P[o + 2] = z + ux * hw;
      P[o + 3] = x + uz * hw; P[o + 4] = y; P[o + 5] = z - ux * hw;
    }
    const pos = arc.geometry.getAttribute('position') as BufferAttribute;
    pos.needsUpdate = true;
    const mat = arc.material as ShaderMaterial;
    const r0 = Math.hypot(x0, z0), r1 = Math.hypot(x1, z1);
    mat.uniforms.uIn.value = Math.min(r0, r1 - 1);
    mat.uniforms.uOut.value = Math.max(r1, r0 + 1) * 1.01;
    mat.uniforms.uTime.value = (this.aimT * (ready ? 1.5 : 0.5)) % 1000;
    mat.uniforms.uLen.value = Math.max(2, Math.round(D / 9));
    mat.uniforms.uArc.value = t ? 1 : 2;
    if (t) {
      // kräftiges Bernstein-Gold (blassere Töne mischen sich über blauem Meer zu Beige)
      mat.uniforms.uColor.value.setRGB(1.0, 0.58, 0.12);
      mat.uniforms.uOpacity.value = ready ? 0.95 : 0.34;
      this.arcStats.gold++;
    } else {
      mat.uniforms.uColor.value.setHex(0xfff2dc);
      mat.uniforms.uOpacity.value = ready ? 0.3 : 0.12;
    }
    arc.visible = true;
    this.arcStats.shown++;
  }

  /** Lebensbalken über beschädigten Feindschiffen (wie in 1.0) */
  private barPos = new Vector3();
  updateBars(camera: Camera, show: boolean) {
    const p = this.player;
    for (const e of this.enemies) {
      const s = e.ship;
      const vis = show && !e.companion && s.alive && !s.sinking && s.hull < s.maxHull && !!p && Math.hypot(s.x - p.x, s.z - p.z) < 320;
      this.barPos.set(s.x, s.model.deckY + s.cls.mh + 3, s.z);
      this.overlay.setBar(e, vis ? this.barPos : null, vis ? s.hull / s.maxHull : -1, e.role === 'legende' || !!e.ghost, camera, vis && this.isWeak(e) ? 'ENTERN' : '', s.model.group, s.model.deckY + s.cls.mh + 3);
    }
  }

  /** Spieler-Breitseite: zielt automatisch auf den Gegner im Fächer (mit Vorhalt) */
  playerBroadside(ship: Ship, side: number, range: number, dmg: number, ammo: AmmoId) {
    this.broadside(ship, side, range, dmg, ammo, this.sideAim(side, range));
    this.hooks.shake(0.3);
    // Rückstoß: die Kamera weicht von der feuernden Seite weg (Feuerrichtung = (cos h, −sin h) × Seite)
    this.hooks.kick?.(-Math.cos(ship.heading) * side, Math.sin(ship.heading) * side, 0.55);
  }

  // ---------- Feuern ----------

  /** Breitseite: alle Kanonen einer Seite; mit Ziel wird Vorhalt berechnet */
  broadside(ship: Ship, side: number, range: number, dmg: number, ammo: AmmoId, target: Ship | AimSpot | null = null) {
    const all = side > 0 ? ship.model.muzzlesL : ship.model.muzzlesR;
    // Stückpforten: Kanonen-Stufe 1 bestückt nur die Hälfte, Stufe 2 drei Viertel, ab Stufe 3 alle.
    // 4.9.8c-4 Gold-Master: die Listen enthalten nur die offenen, bestückten Pforten der Stufe (1 / 3 / 5 / 7 / 8); die Kugeln teilen sich den
    // Schaden der bisherigen Salve (`gmSalvoK`), die Gesamtwirkung je Stufe bleibt wie in der Balance
    const gm = !!ship.model.gmFit;
    const muzzles = gm ? all : portIndices(all.length, ship.portsOf(all.length)).map((i) => all[i]);
    if (gm) dmg *= gmSalvoK(ship.portsOf(ship.cls.can), muzzles.length);
    ship.noteAttack();
    audio.play('broadside', ship === this.player ? 1 : 0.8, { x: ship.x, z: ship.z });
    const left = new Vector3(Math.cos(ship.heading), 0, -Math.sin(ship.heading)).multiplyScalar(side);
    const speed = BALL_SPEED * AMMO[ammo].speed;
    const n = muzzles.length;
    // Rückstoß: das Schiff krängt von der feuernden Seite weg und schaukelt zurück
    ship.kick(side * (0.035 + Math.min(0.05, n * 0.006)));
    muzzles.forEach((m, i) => {
      const w = m.clone().applyMatrix4(ship.model.group.matrixWorld);
      let dir: Vector3, r: number, carry = 1;
      if (target) {
        const T = Math.hypot(target.x - w.x, target.z - w.z) / speed;
        const lo = n > 1 ? (i / (n - 1) - 0.5) * target.cls.L * 0.6 : 0;
        const ex = target.x + Math.sin(target.heading) * (target.speed * T + lo);
        const ez = target.z + Math.cos(target.heading) * (target.speed * T + lo);
        dir = new Vector3(ex - w.x, 0, ez - w.z);
        // KI-Schützen streuen jenseits von 115 m immer stärker (bis ×4 bei 140 m); der Spieler zielt wie bisher, die Kanoniere an F1 straffen die Streuung (5.0a-2)
        const sk = ship === this.player ? ship.crewSpreadK : aiSpreadK(dir.length());
        r = dir.length() * (1 + (Math.random() * 0.06 - 0.03) * sk);
        dir.normalize().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.03 * sk);
        carry = 0;
      } else {
        const sk = ship === this.player ? ship.crewSpreadK : aiSpreadK(range);
        dir = left.clone().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.08 * sk);
        r = range * AMMO[ammo].range * (0.97 + (Math.random() - 0.5) * 0.1 * sk);
      }
      const t = r / speed;
      const vel = dir.multiplyScalar(speed).add(new Vector3(Math.sin(ship.heading) * ship.speed * 0.5 * carry, 0.5 * G * t - (w.y - (target ? spotY(target) : 0.6)) / t, Math.cos(ship.heading) * ship.speed * 0.5 * carry));
      // gestaffelt in Spielzeit (setTimeout lief in der Pause weiter und feuerte auch nach dem Untergang)
      this.later((i * 40) / 1000, () => { if (ship.alive) { this.spawnBall(w, vel, ship, dmg, ammo); ship.gunFired(side, i, w, vel); } });
    });
    // 4.9: Übertragung an die Mitspieler (Ziel: angewähltes Schiff bzw. Punkt in Schussweite querab)
    if (this.hooks.volley && n > 0) {
      const tx = target ? target.x : ship.x + left.x * range, tz = target ? target.z : ship.z + left.z * range;
      this.hooks.volley(ship, side, n, tx, tz, false);
    }
  }

  /**
   * 4.9: Breitseite eines Mitspielers bzw. seines geteilten Gegners darstellen (keine Wirkung): Kanonendonner, Mündungsfeuer, Pulverdampf,
   * Kugeln mit Rauchspur zum Ziel, Einschlag am Schiff bzw. Wassersäule. `n` Kanonen (höchstens die Stückpforten der Seite).
   */
  remoteBroadside(ship: Ship, side: number, n: number, tx: number, tz: number) {
    const all = side > 0 ? ship.model.muzzlesL : ship.model.muzzlesR;
    if (!all.length) return;
    const count = Math.max(1, Math.min(all.length, n));
    audio.play('broadside', 0.85, { x: ship.x, z: ship.z });
    ship.kick(side * (0.035 + Math.min(0.05, count * 0.006)));
    ship.model.group.updateWorldMatrix(true, false);
    for (let i = 0; i < count; i++) {
      const m = all[Math.floor((i * all.length) / count)];
      const w = m.clone().applyMatrix4(ship.model.group.matrixWorld);
      const lo = count > 1 ? (i / (count - 1) - 0.5) * 8 : 0;
      const ex = tx + Math.cos(ship.heading) * lo * 0.2, ez = tz - Math.sin(ship.heading) * lo * 0.2;
      const dir = new Vector3(ex - w.x, 0, ez - w.z);
      const r = Math.max(20, dir.length());
      dir.normalize().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.03);
      const t = r / BALL_SPEED;
      const vel = dir.multiplyScalar(BALL_SPEED).add(new Vector3(0, 0.5 * G * t - (w.y - 0.6) / t, 0));
      const gi = Math.floor((i * all.length) / count);
      this.later((i * 40) / 1000, () => { if (ship.alive) { this.spawnBall(w, vel, ship, 0, 'kugel', true); ship.gunFired(side, gi, w, vel); } });
    }
  }

  /** 4.9: Bugschuss eines Mitspielers bzw. seines Gegners darstellen (keine Wirkung) */
  remoteBow(ship: Ship, tx: number, tz: number) {
    const yaw = Math.atan2(tx - ship.x, tz - ship.z);
    const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const bm = ship.model.bowMuzzles;
    if (bm && !bm.length) return;
    audio.play('boom', 0.9, { x: ship.x, z: ship.z });
    if (bm) {
      // 4.9.8c-4: aus den Mündungen der Buggeschütze auf der Back
      ship.model.group.updateWorldMatrix(true, false);
      bm.forEach((m, i) => {
        const w = m.clone().applyMatrix4(ship.model.group.matrixWorld);
        this.later((i * 60) / 1000, () => { if (ship.alive) { this.spawnBall(w, f.clone().multiplyScalar(BALL_SPEED + ship.speed).setY(6), ship, 0, 'kugel', true); ship.gunFired(0, i); } });
      });
      return;
    }
    const from = new Vector3(ship.x, ship.model.deckY + 0.6, ship.z).addScaledVector(f, ship.cls.L / 2);
    this.spawnBall(from, f.multiplyScalar(BALL_SPEED + ship.speed).setY(6), ship, 0, 'kugel', true);
  }

  /** Küstenbatterie feuert auf ein Schiff (mit Vorhalt, leichte Streuung); die Kugel gehört keinem Schiff */
  fireBattery(from: Vector3, target: Ship, dmg: number) {
    const T = Math.hypot(target.x - from.x, target.z - from.z) / BALL_SPEED;
    const ex = target.x + Math.sin(target.heading) * target.speed * T, ez = target.z + Math.cos(target.heading) * target.speed * T;
    const dir = new Vector3(ex - from.x, 0, ez - from.z);
    const r = dir.length() * (0.95 + Math.random() * 0.1);
    dir.normalize().applyAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 0.05);
    const t = Math.max(0.2, r / BALL_SPEED);
    battleFx().muzzle(from.x, from.y, from.z, dir.x, dir.z, 1.15);
    const vel = dir.multiplyScalar(BALL_SPEED).setY(0.5 * G * t - (from.y - 0.6) / t);
    audio.play('boom', 1, { x: from.x, z: from.z });
    this.spawnBall(from.clone(), vel, null, dmg, 'kugel');
  }

  /**
   * Wachschiff einer Raid-Instanz: stark gepanzert (Rumpf, Segel-HP und Mannschaft über den Klassenwerten), hält seine Station und
   * greift ab 520 m an. `kind` skaliert mit der Gruppe: je weiterer Spieler 60 % mehr Rumpf.
   */
  spawnGuard(d: { guardId: string; tier: number; x: number; z: number; heading: number; hull: number; sail: number; crew: number; name: string }, look: ShipLook, level: number, power: FactionId, groupScale = 1): EnemyShip {
    const cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, d.tier))];
    const ship = new Ship(this.scene, d.tier, look, power === 'marine' ? 'marine' : 'pirat', Math.round(cls.hp * (d.hull * groupScale - 1 + level * 0.03)), false, aiEvolution('raid', dangerOfLevel(level)));
    ship.sim.sail.max = Math.round(ship.sim.sail.max * d.sail * groupScale);
    ship.sim.sail.hp = ship.sim.sail.max;
    const m = ship.sim.crew.pools.matrosen;
    if (m) { m.max = Math.round(m.max * d.crew); m.n = m.max; }
    ship.x = d.x; ship.z = d.z; ship.heading = d.heading;
    ship.prev = { x: d.x, z: d.z, heading: d.heading };
    const e: EnemyShip = { ship, role: 'jaeger', level, state: 'patrol', wander: { x: d.x, z: d.z }, aiT: 0, name: d.name, power, raid: 'guard', home: { x: d.x, z: d.z }, guardId: d.guardId };
    this.enemies.push(e);
    return e;
  }

  /**
   * 6.0: Wachschiff eines Außenpostens in Teilschritten (kein Ruckler in der offenen Welt): schläft vor Anker (`dormant`), bis der Posten
   * angegriffen wird. Rumpf und Tuch wie bei `spawnGuard`, nur schwächer gepanzert.
   */
  *spawnSentrySteps(d: { guardId: string; tier: number; x: number; z: number; heading: number; hull: number; name: string }, look: ShipLook, level: number, power: FactionId | null): Generator<SpawnYield, EnemyShip> {
    const tier = Math.max(0, Math.min(SHIP_CLASSES.length - 1, d.tier)), cls = SHIP_CLASSES[tier];
    const ship = yield* Ship.buildSteps(this.scene, tier, look, power === 'marine' ? 'marine' : 'pirat', Math.round(cls.hp * Math.max(0, d.hull - 1 + level * 0.03)), false, aiEvolution('patrouille', dangerOfLevel(level)));
    yield* this.uploadSteps(ship);
    ship.x = d.x; ship.z = d.z; ship.heading = d.heading;
    ship.prev = { x: d.x, z: d.z, heading: d.heading };
    const e: EnemyShip = { ship, role: 'jaeger', level, state: 'patrol', wander: { x: d.x, z: d.z }, aiT: 0, name: d.name, power: power ?? undefined, raid: 'guard', home: { x: d.x, z: d.z }, guardId: d.guardId, dormant: true };
    this.enemies.push(e);
    return e;
  }

  /**
   * 4.7A: Bühnen-Schiff einer Inszenierung (Prolog: Marine-Kriegsschiffe und die sieben Admirals-Flaggschiffe; Einführung: Spähboot).
   * Feste Klasse und Macht, sofort gebaut (nur beim Aufbau einer Szene rufen, nie mitten im Spiel), steht still, bis man ihm Fahrt gibt.
   */
  spawnStage(x: number, z: number, heading: number, tier: number, power: FactionId, name: string, level = 1, role: NavalRole = 'patrouille', scripted = true, look?: ShipLook): EnemyShip {
    const t = Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier));
    const foe = power === 'marine' ? 'marine' : 'pirat';
    // 4.7D: eigenes Aussehen einer Inszenierung (die dunklen Schattenhüllen der sieben Admirals-Flaggschiffe)
    const ship = new Ship(this.scene, t, look ?? factionShipLook(power), foe, 0, false, aiEvolution(role === 'legende' ? 'flaggschiff' : role, dangerOfLevel(level)));
    ship.x = x; ship.z = z; ship.heading = heading;
    ship.prev = { x, z, heading };
    ship.speed = 0;
    const e: EnemyShip = { ship, role, level, state: 'patrol', wander: { x, z }, aiT: 0, name, power, stage: scripted || undefined };
    this.enemies.push(e);
    return e;
  }

  /**
   * Rückeroberungs-Flotte der ursprünglichen Macht (Besatzung einer Festungsinsel): `count` Kriegsschiffe laufen in Linie vor die Insel,
   * halten dort Station und greifen alles in 520 m an. Die Schiffe bleiben bestehen, bis sie versenkt sind (`reconAlive`). Stärke je Schiff:
   * Rumpf etwa ×1,5 und Mannschaft ×1,3 über der Klasse (Wachschiffe der Belagerung: ×2,1).
   */
  spawnReconFleet(o: { islandId: string; x: number; z: number; heading: number; homeX: number; homeZ: number; count: number; level: number; power: FactionId; look: ShipLook; name: string }): EnemyShip[] {
    const out: EnemyShip[] = [];
    const tiers = [4, 4, 5, 4, 6, 4];
    // quer zur Fahrtrichtung in einer Linie, 70 m Abstand
    const nx = Math.cos(o.heading), nz = -Math.sin(o.heading);
    for (let i = 0; i < o.count; i++) {
      const off = (i - (o.count - 1) / 2) * 70;
      const tier = tiers[i % tiers.length];
      const cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
      const ship = new Ship(this.scene, tier, { ...o.look }, o.power === 'marine' ? 'marine' : 'pirat', Math.round(cls.hp * (2.0 - 1 + o.level * 0.03)), false, aiEvolution('raid', dangerOfLevel(o.level)));
      ship.sim.sail.max = Math.round(ship.sim.sail.max * 1.5);
      ship.sim.sail.hp = ship.sim.sail.max;
      const m = ship.sim.crew.pools.matrosen;
      if (m) { m.max = Math.round(m.max * 1.3); m.n = m.max; }
      ship.x = o.x + nx * off; ship.z = o.z + nz * off; ship.heading = o.heading;
      ship.prev = { x: ship.x, z: ship.z, heading: o.heading };
      const hx = o.homeX + nx * off, hz = o.homeZ + nz * off;
      const e: EnemyShip = { ship, role: 'jaeger', level: o.level, state: 'patrol', wander: { x: hx, z: hz }, aiT: 0, name: `${o.name} ${i + 1}`, power: o.power, raid: 'recon', home: { x: hx, z: hz }, reconId: o.islandId };
      this.enemies.push(e);
      out.push(e);
    }
    return out;
  }

  /**
   * 6.0: Die Blockade ist gebrochen – was von der Wachflotte noch schwimmt, streicht das Gefecht und läuft von der Insel (Mitte cx, cz) weg auf See hinaus.
   * Sonst versenkte der Rest das ankernde Flaggschiff, während der Kapitän an Land stürmt. Liefert die Zahl der Abziehenden.
   */
  routGuards(cx: number, cz: number): number {
    let n = 0;
    for (const e of this.enemies) {
      if (e.raid !== 'guard' || e.routed || !e.ship.alive || e.ship.disabled || e.captured) continue;
      const dx = e.ship.x - cx, dz = e.ship.z - cz, d = Math.hypot(dx, dz) || 1;
      e.routed = { t: 0, x: cx + (dx / d) * 2600, z: cz + (dz / d) * 2600 };
      e.ship.ceasefire = 999;
      n++;
    }
    return n;
  }

  /** Wachschiffe abziehen, deren Kennung mit `prefix` beginnt (Seesperre einer Kaiser-Zitadelle, wenn man fortsegelt) */
  clearGuards(prefix: string) {
    keepIf(this.enemies, (e) => {
      if (!e.guardId || !e.guardId.startsWith(prefix)) return true;
      e.ship.dispose();
      this.overlay.setBar(e, null, -1, false, null);
      return false;
    });
  }

  /** Wie viele Schiffe der Rückeroberungs-Flotte einer Insel sind noch im Gefecht? */
  reconAlive(islandId: string): number {
    let n = 0;
    for (const e of this.enemies) if (e.reconId === islandId && e.ship.alive && !e.captured) n++;
    return n;
  }

  /** Rückeroberungs-Flotte einer Insel abziehen (die Besatzung endet oder die Flotte hat gesiegt) */
  clearRecon(islandId: string) {
    keepIf(this.enemies, (e) => {
      if (e.reconId !== islandId) return true;
      e.ship.dispose();
      this.overlay.setBar(e, null, -1, false, null);
      return false;
    });
  }

  /**
   * Bugkanone nach vorn. 4.9.8c-4: Gold-Master-Schiffe feuern aus ihren Buggeschützen (Kanonen-Stufe 1 – 2: keine, 3: eins, ab 4: zwei;
   * der Schaden von 0,8 × `dmg` verteilt sich auf sie). Rückgabe: ob geschossen wurde.
   */
  bowShot(ship: Ship, dmg: number, ammo: AmmoId): boolean {
    const bm = ship.model.bowMuzzles;
    if (bm && !bm.length) return false;
    ship.noteAttack();
    let yaw = ship.heading;
    // 4.6J: angewähltes Ziel im Bugkegel (±26°, bis 260 m): die Bugkanone richtet sich mit Vorhalt darauf aus
    const at = ship === this.player ? this.aimTarget : null;
    if (at && at.ship.alive && !at.ship.sinking && this.playerMayHarm(at)) {
      const t = at.ship, T = Math.hypot(t.x - ship.x, t.z - ship.z) / BALL_SPEED;
      const ex = t.x + Math.sin(t.heading) * t.speed * T, ez = t.z + Math.cos(t.heading) * t.speed * T;
      const want = Math.atan2(ex - ship.x, ez - ship.z);
      const off = Math.atan2(Math.sin(want - ship.heading), Math.cos(want - ship.heading));
      if (Math.abs(off) < 0.45 && Math.hypot(ex - ship.x, ez - ship.z) < 260) yaw = want;
    }
    const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    audio.play('boom', 1, { x: ship.x, z: ship.z });
    if (bm) {
      ship.model.group.updateWorldMatrix(true, false);
      const each = (dmg * 0.8) / bm.length;
      bm.forEach((m, i) => {
        const w = m.clone().applyMatrix4(ship.model.group.matrixWorld);
        const vel = f.clone().multiplyScalar(BALL_SPEED + ship.speed).setY(6);
        this.later((i * 60) / 1000, () => { if (ship.alive) { this.spawnBall(w, vel, ship, each, ammo); ship.gunFired(0, i, w, vel); } });
      });
    } else {
      const from = new Vector3(ship.x, ship.model.deckY + 0.6, ship.z).addScaledVector(f, ship.cls.L / 2);
      this.spawnBall(from, f.multiplyScalar(BALL_SPEED + ship.speed).setY(6), ship, dmg * 0.8, ammo);
    }
    // 4.9: Übertragung an die Mitspieler (Ziel: 180 m voraus in Schussrichtung)
    this.hooks.volley?.(ship, 0, 1, ship.x + Math.sin(yaw) * 180, ship.z + Math.cos(yaw) * 180, true);
    return true;
  }

  private spawnBall(pos: Vector3, vel: Vector3, owner: Ship | null, dmg: number, ammo: AmmoId, fake = false) {
    const mat = ammo === 'brand' ? this.fireMat : toon({ color: AMMO[ammo].color, spec: 1 });
    const m = new Mesh(this.ballGeo, mat);
    m.position.copy(pos);
    this.scene.add(m);
    this.balls.push({ mesh: m, vel, owner, dmg, ammo, life: 6, trail: 0, fake });
    // Mündungsfeuer
    const h = Math.hypot(vel.x, vel.z) || 1;
    const dx = vel.x / h, dz = vel.z / h;
    // Blitz, Feuerlanze und Pulverdampf (6.0: `vfx/battleFx.ts`; ferne Schüsse der Seeschlacht bekommen von selbst die sparsame Fassung)
    battleFx().muzzle(pos.x, pos.y, pos.z, dx, dz, 1, owner === this.player);
    // 6.0: Schlacht am Horizont: heller Blitz und der Donner erst nach seiner Laufzeit (world/farBattle.ts)
    if (owner && owner !== this.player && this.player && Math.hypot(pos.x - this.player.x, pos.z - this.player.z) > FAR_FX) this.hooks.farShot?.(pos.x + dx * 1.5, pos.y, pos.z + dz * 1.5, dx, dz);
    if (owner === this.player) this.hooks.shake(0.18);
  }

  // ---------- Spawnen ----------

  private zoneLevel(x: number, z: number) { return seaLevelAt(x, z); }

  /**
   * Ein Schiff segelt am Horizont herein (nicht direkt vor der Nase) und folgt seiner eigenen Route.
   * Heimatnahe Gewässer: vor allem Händler; weiter draußen mehr Patrouillen und Jäger.
   * Ab und zu fährt ein Händler mit Begleitschutz.
   */
  private *spawnEnemySteps(px: number, pz: number, forceRole?: NavalRole, near?: { x: number; z: number; heading: number }, forcePower?: FactionId, hunter = false): Generator<SpawnYield, EnemyShip | null> {
    // Stärke hängt am Meer, nicht an der eigenen Stufe: wer aufsteigt, wird in alten Gewässern
    // spürbar überlegen – und muss sich in neue Meere erst hineinkämpfen.
    const zone = this.zoneLevel(px, pz);
    const lvl = Math.max(1, zone + Math.floor(Math.random() * 3) - 1);
    const roll = Math.random();
    const merchantShare = zone <= 2 ? 0.45 : zone <= 6 ? 0.32 : 0.22;
    const hunterShare = zone <= 2 ? 0.15 : zone <= 6 ? 0.3 : 0.42;
    const role: NavalRole = forceRole ?? (roll < merchantShare ? 'haendler' : roll < merchantShare + hunterShare ? 'jaeger' : 'patrouille');
    for (let tries = 0; tries < 10; tries++) {
      const a = Math.random() * Math.PI * 2;
      const d = 420 + Math.random() * 140;
      const x = near ? near.x - Math.sin(near.heading) * 28 + (Math.random() - 0.5) * 20 : px + Math.cos(a) * d;
      const z = near ? near.z - Math.cos(near.heading) * 28 + (Math.random() - 0.5) * 20 : pz + Math.sin(a) * d;
      if (Math.hypot(x, z) > PLAYABLE_RADIUS - 150 || this.ground.islandAt(x, z, 40)) continue;
      let foe: 'pirat' | 'marine' = role === 'haendler' ? (Math.random() < 0.5 ? 'pirat' : 'marine') : this.playerFaction === 'pirat' ? 'marine' : 'pirat';
      const tier = Math.max(0, Math.min(role === 'haendler' ? 3 : 5, Math.floor(lvl / 2) + Math.floor(Math.random() * 2) - (role === 'haendler' ? 0 : 1)));
      // Die Macht des Meeres (Kuchenstück, Besitzer der nächsten Insel, Marine an den Grenzlinien) bestimmt, wessen Schiff hier fährt
      // Sektor-Treue: in jedem Kuchenstück fahren hauptsächlich Kriegs- UND Handelsschiffe der Macht des Sektors (Farben, Segelmuster, Flagge,
      // Galionsfigur aus data/factions.ts), die man schon von weitem erkennt; Handelsschiffe sind kleiner und flüchten
      const power = forcePower ?? this.powerAt(x, z);
      const useFaction = !!power;
      const look = useFaction ? factionShipLook(power!) : DEFAULT_SHIP_LOOK(foe);
      if (useFaction) foe = power === 'marine' ? 'marine' : power === 'kurogane' ? 'pirat' : foe;
      if (role === 'haendler' && !useFaction) { look.hull = HULL_COLORS[Math.floor(Math.random() * 3)]; look.sail = SAIL_COLORS[Math.floor(Math.random() * 3)]; look.flag = 'anker'; look.flagColor = '#2F6E4F'; look.figurehead = 'keine'; }
      // erfahrene Crews halten mehr aus (sonst wären Schiffe in hohen Meeren aus Papier)
      // Das Modell entsteht über mehrere Bilder (Ship.buildSteps): ein Schiff am Stück kostet 50 – 110 ms und ruckelt; danach seine Texturen, je Bild eine
      const ship = yield* Ship.buildSteps(this.scene, tier, look, foe, Math.round(SHIP_CLASSES[tier].hp * (aiHullFactor(lvl) - 1)), false, aiEvolution(near ? 'eskorte' : hunter ? 'jaeger' : role === 'legende' ? 'flaggschiff' : role, dangerOfLevel(lvl)));
      yield* this.uploadSteps(ship);
      // Route: quer durch das Gebiet, am Spieler vorbei statt direkt auf ihn zu
      const toP = Math.atan2(px - x, pz - z);
      const heading = near ? near.heading : toP + (Math.random() < 0.5 ? 1 : -1) * (0.5 + Math.random() * 0.7);
      ship.x = x; ship.z = z; ship.heading = heading;
      ship.prev = { x, z, heading: ship.heading };
      const far = 900;
      const wander = { x: x + Math.sin(heading) * far, z: z + Math.cos(heading) * far };
      const e: EnemyShip = { ship, role, level: lvl, state: 'patrol', wander, aiT: 60, power: useFaction ? power! : undefined };
      if (useFaction) e.name = hunter ? (power === 'marine' ? 'Marine-Fahndungsschiff' : `Kopfgeldjäger von ${FACTIONS[power!].name}`) : `${FACTIONS[power!].name}-${role === 'haendler' ? 'Handelsschiff' : 'Kriegsschiff'}`;
      if (hunter) { e.hunter = true; e.provoked = true; e.state = 'engage'; }
      this.enemies.push(e);
      // Händler mit Begleitschutz
      if (role === 'haendler' && !near && zone >= 2 && Math.random() < 0.35) yield* this.spawnEnemySteps(px, pz, 'patrouille', { x, z, heading }, power ?? undefined);
      return e;
    }
    return null;
  }

  /** Texturen hochladen (die Seewelt reicht `Renderer.textureReady/uploadTexture` herein) */
  texUpload: TexUpload | null = null;
  /** > 0: ein Bau läuft am Stück (spawnEnemy, spawnEventShip) – dann wird nicht auf den Browser gewartet (kein ImageBitmap) */
  private syncBuild = 0;

  /**
   * Texturen eines frisch gebauten Schiffs hochladen, solange es noch unsichtbar ist, je Bild höchstens eine (`'gpu'` beendet den Schritt dieses Bildes: der Upload
   * kostet die Grafikkarte, nicht die Uhr der CPU, darum hielt das Zeitbudget ihn nicht auf). Gemalte Segel und Tuchflaggen (`userData.staticCanvas`) werden vorher asynchron zu ImageBitmaps (etwa viermal
   * schneller hochzuladen, die Leinwand wird frei); solange das läuft, wartet der Schritt (`'wait'`). Wird der Aufbau verworfen, baut `finally` das Schiff ab.
   */
  private *uploadSteps(ship: Ship): Generator<SpawnYield, void> {
    const tu = this.texUpload;
    if (!tu) return;
    const list: Texture[] = [];
    ship.model.group.traverse((o) => {
      const m = (o as Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) for (const k in mat) { const v = (mat as unknown as Record<string, unknown>)[k] as Texture | null; if (v && v.isTexture && v.image && !list.includes(v)) list.push(v); }
    });
    if (!list.some((t) => !tu.ready(t))) return;
    let done = false;
    ship.model.group.visible = false;
    try {
      for (const t of list) {
        if (tu.ready(t)) continue;
        const img = t.image as unknown;
        if (this.syncBuild === 0 && t.userData?.staticCanvas && t.flipY && img instanceof HTMLCanvasElement && typeof createImageBitmap === 'function') {
          const job = { bmp: null as ImageBitmap | null, end: false };
          // wie three.js beim Hochladen einer Leinwand: gespiegelt, ohne Vormultiplikation, Farbraum-Umrechnung nur bei Farbtexturen
          createImageBitmap(img, { imageOrientation: 'flipY', premultiplyAlpha: t.premultiplyAlpha ? 'premultiply' : 'none', colorSpaceConversion: t.colorSpace === NoColorSpace ? 'none' : 'default' })
            .then((b) => { job.bmp = b; job.end = true; }, () => { job.end = true; });
          while (!job.end) yield 'wait';
          if (job.bmp) {
            // ein anderes Schiff kann die geteilte Textur inzwischen umgestellt haben
            if (t.image === img) { t.image = job.bmp; t.flipY = false; t.needsUpdate = true; } else job.bmp.close();
          }
        }
        if (tu.upload(t)) yield 'gpu';
      }
      done = true;
    } finally {
      if (done) ship.model.group.visible = !ship.legacyHidden; else ship.dispose();
    }
  }

  /** Zeitbudget je Logikschritt für den Bau normaler Schiffe (ms); Ereignis-Schiffe haben ihr eigenes (WorldEventsLive.BUILD_MS) */
  static readonly SPAWN_BUILD_MS = 2.5;
  private spawnJobs: SpawnJob[] = [];
  private spawnLive: SpawnJob | null = null;

  /**
   * Einen Gegner in Teilschritten anfordern (Patrouillen, Jäger, Kopfgeldjäger, Händler samt Eskorte): das Schiffsmodell entsteht über mehrere Bilder, je Logikschritt
   * höchstens `SPAWN_BUILD_MS`, immer nur eins zugleich; das Schiff erscheint erst im letzten Schritt. `done` bekommt es dann (oder gar nichts, wenn kein Platz frei war).
   */
  queueEnemy(px: number, pz: number, forceRole?: NavalRole, near?: { x: number; z: number; heading: number }, forcePower?: FactionId, hunter = false, done?: (e: EnemyShip) => void) {
    this.spawnJobs.push({ it: this.spawnEnemySteps(px, pz, forceRole, near, forcePower, hunter), hunter, done });
  }

  /** Noch nicht fertig gebaute Jäger (zählen mit, damit nicht zu viele auf einmal angefordert werden) und alle wartenden Aufträge */
  get pendingHunters(): number { return this.spawnJobs.reduce((n, j) => n + (j.hunter ? 1 : 0), this.spawnLive?.hunter ? 1 : 0); }
  get pendingSpawns(): number { return this.spawnJobs.length + (this.spawnLive ? 1 : 0); }

  /** Sofort und am Stück (Werkzeuge, Tests, Prüfskripte): wie `queueEnemy`, aber fertig, bevor die Funktion zurückkehrt */
  spawnEnemy(px: number, pz: number, forceRole?: NavalRole, near?: { x: number; z: number; heading: number }, forcePower?: FactionId, hunter = false): EnemyShip | null {
    const it = this.spawnEnemySteps(px, pz, forceRole, near, forcePower, hunter);
    this.syncBuild++;
    try { for (;;) { const r = it.next(); if (r.done) return r.value; } } finally { this.syncBuild--; }
  }

  /**
   * 4.7A: Schiff eines anderen Kapitäns (geteilte Welt) über die Warteschlange bauen – Bild für Bild wie jedes neue Schiff (kein Ruckeln).
   * `pts` = Wegpunkte seiner Runde (x, z, x, z, …).
   */
  queuePeer(x: number, z: number, heading: number, tier: number, look: ShipLook, name: string, pts: number[], done?: (e: EnemyShip) => void, mmo?: string, evo?: ShipEvolution) {
    const self = this;
    function* steps(): Generator<SpawnYield, EnemyShip | null> {
      // 4.9.8c-6b: Mitspieler-Schiffe (`mmo`) zeigen die Kosmetik ihrer Zuteilung (`look.fig/fx` aus dem Mitspieler-Budget), alle anderen keine
      const ship = yield* Ship.buildSteps(self.scene, Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier)), look, 'pirat', 0, false, evo ?? aiEvolution('patrouille', 1), false, !!mmo);
      yield* self.uploadSteps(ship);
      ship.x = x; ship.z = z; ship.heading = heading;
      ship.prev = { x, z, heading };
      const e: EnemyShip = { ship, role: 'patrouille', level: 1, state: 'patrol', wander: { x, z }, aiT: 0, name, stage: true, peer: mmo ? { pts, leg: 0, mmo, rel: 'neutral', harm: false } : { pts, leg: 0 } };
      self.enemies.push(e);
      return e;
    }
    this.spawnJobs.push({ it: steps(), done, hunter: false });
  }

  /**
   * 4.7A: noch nicht hochgeladene Texturen eines Schiffs (gemalte Segel, Rumpf, Flaggen) – eine Inszenierung lädt sie einzeln unter einer
   * Schwarzblende hoch, statt im ersten Bild, in dem das Schiff erscheint (bis 4096², 35 – 360 ms je Stück)
   */
  pendingTextures(ship: Ship, out: Texture[]): Texture[] {
    const tu = this.texUpload;
    if (!tu) return out;
    ship.model.group.traverse((o) => {
      const m = (o as Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) for (const k in mat) { const v = (mat as unknown as Record<string, unknown>)[k] as Texture | null; if (v && v.isTexture && v.image && !tu.ready(v) && !out.includes(v)) out.push(v); }
    });
    return out;
  }
  /** Eine Textur jetzt hochladen (true = hochgeladen) */
  uploadTexture(t: Texture): boolean { return !!this.texUpload?.upload(t); }

  /** Warteschlange auch ohne Fahrt abarbeiten (Mitspieler-Schiffe der geteilten Welt, während man zu Fuß ist) */
  pumpIdle() { if (this.spawnLive || this.spawnJobs.length) this.pumpSpawns(); }

  /** Warteschlange sofort am Stück abarbeiten (nur bei einem Übergang mit Banner, z. B. wenn sich die private Instanz auflöst) */
  flushSpawns() {
    this.syncBuild++;
    try {
      for (let guard = 0; guard < 32 && (this.spawnLive || this.spawnJobs.length); guard++) {
        const job = this.spawnLive ?? this.spawnJobs.shift() ?? null;
        this.spawnLive = job;
        if (!job) break;
        for (;;) { const r = job.it.next(); if (r.done) { this.spawnLive = null; if (r.value) job.done?.(r.value); break; } }
      }
    } finally { this.syncBuild--; }
  }

  /** Je Logikschritt: den laufenden Bau ein Stück weiterführen (höchstens `SPAWN_BUILD_MS`), sonst den nächsten Auftrag beginnen */
  private pumpSpawns() {
    if (!this.spawnLive) { this.spawnLive = this.spawnJobs.shift() ?? null; if (!this.spawnLive) return; }
    const job = this.spawnLive;
    const t0 = performance.now();
    for (;;) {
      const r = job.it.next();
      if (r.done) { this.spawnLive = null; if (r.value) job.done?.(r.value); return; }
      if (r.value === 'gpu' || r.value === 'wait' || performance.now() - t0 >= NavalSystem.SPAWN_BUILD_MS) return;
    }
  }

  /** Aufträge und halbe Bauten verwerfen (ein halbes Modell hing noch nicht in der Szene) */
  private dropSpawns() {
    for (const j of this.spawnJobs) j.it.return(null);
    this.spawnJobs.length = 0;
    this.spawnLive?.it.return(null);
    this.spawnLive = null;
  }

  /**
   * Welche Macht fährt an diesem Punkt? Außerhalb der Bernsteinsee das Kuchenstück (data/factions.ts), an den Grenzlinien (±420 m) oft die
   * Marine; in der Bernsteinsee der Besitzer der nächsten Insel (bis 800 m), sonst keine (die alten Schiffe). Händler tragen nur Niederlande.
   */
  private powerAt(x: number, z: number): FactionId | null {
    if (regionAt(x, z) === BERNSTEINSEE) {
      let best: FactionId | null = null, bd = 800;
      for (const i of BERNSTEINSEE.islands) {
        if (!i.factionId) continue;
        const d = Math.hypot(i.x - x, i.z - z) - i.r;
        if (d < bd) { bd = d; best = i.factionId; }
      }
      return best;
    }
    const bd = borderDistance(x, z);
    if (bd.dist < 420 && Math.random() < 0.35) return 'marine';
    const own = sectorAt(x, z).factionId;
    // dicht an der Grenzlinie fährt manchmal ein Schiff der Nachbarmacht (Handel und Streifen über die Linie)
    if (bd.dist < 700 && Math.random() < 0.16) { const [a, b] = BORDERS[bd.borderIndex].between; return own === a ? b : a; }
    return own;
  }

  /** Marine-Schiffe greifen nur an, wenn das Ansehen unter 0 liegt oder man auf sie geschossen hat */
  private peaceful(e: EnemyShip): boolean {
    if (e.peer) return true;
    // 4.7E: das eigene Team greift den Spieler nie an; Sektor-Schiffe der Kriegsgegner des Teams sind nie friedlich (Ereignis- und Armada-Schiffe
    // bleiben Opt-In: sie wehren sich erst, wenn man auf sie schießt)
    if (this.isTeamShip(e)) return true;
    if (!e.ev && e.power && this.warFoes.has(e.power)) return false;
    // Welt-Ereignisse und Konvois (Opt-In): friedlich, bis der Spieler zuerst schießt oder sie ihn angreifen (Korsaren nie)
    if (e.ev) return !e.provoked && e.ev.role !== 'korsar' && e.state !== 'engage';
    if (e.dormant && !e.provoked) return true;
    if (e.provoked || e.companion || e.raid || e.hunter || !e.power) return false;
    if (e.power === 'marine') return marineStance(this.standingOf('marine')) !== 'feindlich';
    // andere Mächte: friedliche Durchfahrt im Sektor ab gutem Ansehen (Ehre aus Seeschlachten)
    return isPeaceful(this.standingOf(e.power));
  }

  /** Dienststatus bei der Marine: ihre Schiffe helfen im Kampf */
  private marineService(): boolean { return hasService(this.standingOf('marine')); }

  private patrolT = 0;
  /**
   * Marine-Patrouillenboote bei den fünf Grenzfestungen: je Festung zwei Boote, die auf der Grenzlinie kreuzen, solange der Spieler
   * näher als 560 m ist (weiter weg werden Schiffe ohnehin entfernt). Sie fahren Marine-Weiß mit blauen Streifen.
   */
  private ensureBorderPatrols(dt: number) {
    const p = this.player;
    if (!p) return;
    this.patrolT -= dt;
    if (this.patrolT > 0) return;
    this.patrolT = 3;
    for (const f of BORDER_FORTS) {
      if (this.fortOwner(f.id) !== 'marine') continue;
      const a = (BORDERS[f.borderIndex].deg * Math.PI) / 180;
      const fx = Math.sin(a) * f.radius, fz = Math.cos(a) * f.radius;
      if (Math.hypot(p.x - fx, p.z - fz) > 560) continue;
      let have = this.enemies.reduce((n, e) => n + (e.station === f.id && e.ship.alive && !e.ship.sinking ? 1 : 0), 0);
      for (let tries = 0; have < 2 && tries < 8; tries++) {
        // auf der dem Spieler zugewandten Seite der Festung, 150 bis 300 m von ihr entfernt, mit etwas Versatz quer zur Linie
        const toward = Math.sign((p.x - fx) * Math.sin(a) + (p.z - fz) * Math.cos(a)) || 1;
        const t = f.radius + toward * (150 + Math.random() * 150 + have * 90), off = (Math.random() - 0.5) * 110;
        const x = Math.sin(a) * t + Math.cos(a) * off, z = Math.cos(a) * t - Math.sin(a) * off;
        if (this.ground.islandAt(x, z, 40) || Math.hypot(x, z) > PLAYABLE_RADIUS - 150) continue;
        const lvl = f.level, tier = this.gmTier(Math.max(2, Math.min(4, Math.floor(lvl / 3))), 2, 4);
        if (tier < 0) break;
        const ship = new Ship(this.scene, tier, factionShipLook('marine'), 'marine', Math.round(SHIP_CLASSES[tier].hp * (aiHullFactor(lvl) - 1)), false, aiEvolution('grenze', dangerOfLevel(lvl)));
        ship.x = x; ship.z = z; ship.heading = a + (Math.random() < 0.5 ? 0 : Math.PI);
        ship.prev = { x, z, heading: ship.heading };
        this.enemies.push({ ship, role: 'patrouille', level: lvl, state: 'patrol', wander: { x, z }, aiT: 0, power: 'marine', station: f.id, name: 'Marine-Patrouillenboot' });
        have++;
      }
    }
  }

  // ---------- Seeschlachten (KI gegen KI) ----------

  /** Das Ziel eines Schiffs in einer Seeschlacht: das nächste Schiff der Gegenseite (die Marine: Schwarzsegel bzw. die gewählte Seite) */
  private battleFoe(e: EnemyShip): Ship | null {
    const me = e.battle!, s = e.ship;
    const bt = this.battles.find((x) => x.id === me.id);
    let best = 520, foe: Ship | null = null;
    for (const o of this.enemies) {
      const ob = o.battle;
      if (o === e || !ob || ob.id !== me.id || !o.ship.alive || o.ship.sinking > 0 || o.boarded || o.ship.disabled) continue;
      const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z);
      let hostile: boolean;
      if (me.side === 2) hostile = ob.side !== 2 && (o.power === 'kurogane' || (bt ? bt.marineFoe === ob.side : true));
      else if (ob.side === 2) hostile = d < 240;                                // die Flotten wehren sich gegen die Marine in der Nähe
      else hostile = ob.side !== me.side;
      if (hostile && d < best) { best = d; foe = o.ship; }
    }
    return foe;
  }

  /** Ziel für ein Marine-Schiff mit Dienststatus: ein feindliches Schiff in der Nähe des Spielers (keine Marine, keine Händler, keine Schiffe einer Seeschlacht) */
  private helperFoe(e: EnemyShip, p: Ship): Ship | null {
    const s = e.ship;
    let best = 420, foe: Ship | null = null;
    for (const o of this.enemies) {
      // nie gegen die eigene Macht (Marine-Helfer gegen Marine, 4.7E: Team-Helfer gegen das Team)
      if (o === e || o.companion || o.battle || o.role === 'haendler' || (!!o.power && o.power === e.power) || this.isTeamShip(o) || !o.ship.alive || o.ship.sinking > 0 || o.ship.disabled) continue;
      if (this.peaceful(o)) continue;
      if (Math.hypot(o.ship.x - p.x, o.ship.z - p.z) > 380) continue;
      const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z);
      if (d < best) { best = d; foe = o.ship; }
    }
    return foe;
  }

  /** Treffer des Spielers auf ein Schiff einer Seeschlacht: Bilanz führen */
  private noteBattleHit(s: Ship, dealt: number) {
    const e = this.enemies.find((o) => o.ship === s);
    if (!e?.battle || e.battle.side === 2 || dealt <= 0) return;
    const bt = this.battles.find((x) => x.id === e.battle!.id);
    if (!bt) return;
    bt.stats.dmg[e.battle.side] += dealt;
    if (!bt.engaged) { bt.engaged = true; this.hooks.message('Du greifst in die Seeschlacht ein – die Flotten werden sich merken, wen du beschießt.'); }
  }

  /** Neue Seeschlacht an der Grenzlinie: zwei Flotten zu 2 bis 3 Kriegsschiffen, 130 m auseinander, beiderseits der Linie */
  private startBattle(site: BattleSite) {
    const p = this.player!;
    const zone = this.zoneLevel(site.x, site.z);
    const lvl = Math.max(2, zone + Math.floor(Math.random() * 3) - 1);
    const id = ++this.battleId;
    const powers: [FactionId, FactionId] = [site.a, site.b];
    // schwächere Geräte (Low, Mid): höchstens zwei Schiffe je Seite (sechs Schiffe samt Rauch kosten dort mehr als die halbe Bildzeit)
    const cap = this.detail < 1 ? 2 : 3;
    const sizes = [Math.min(cap, sideSize()), Math.min(cap, sideSize())];
    // auf Low (Teilchenfaktor unter 0,5) fährt eine Seite nur mit einem Schiff: drei Schiffe statt vier
    if (this.detail < 0.5) sizes[Math.random() < 0.5 ? 0 : 1] = 1;
    const hulls: number[] = [0, 0], counts = [0, 0];
    for (const side of [0, 1] as const) {
      for (let i = 0; i < sizes[side]; i++) {
        const spread = (i - (sizes[side] - 1) / 2) * 52 + (Math.random() - 0.5) * 16;
        const dir = side === 0 ? -1 : 1;
        const x = site.x + site.across.x * dir * BATTLE.split + site.along.x * spread, z = site.z + site.across.z * dir * BATTLE.split + site.along.z * spread;
        if (Math.hypot(x, z) > PLAYABLE_RADIUS - 150 || this.ground.islandAt(x, z, 40)) continue;
        const power = powers[side];
        const tier = this.gmTier(Math.max(1, Math.min(4, Math.floor(lvl / 2) + Math.floor(Math.random() * 2))), 1, 4);
        if (tier < 0) continue;
        const foe: 'pirat' | 'marine' = power === 'kurogane' ? 'pirat' : 'marine';
        const ship = new Ship(this.scene, tier, factionShipLook(power), foe, Math.round(SHIP_CLASSES[tier].hp * (aiHullFactor(lvl) - 1)), false, aiEvolution('grenze', dangerOfLevel(lvl)));
        ship.x = x; ship.z = z;
        // beide Flotten fahren erst aufeinander zu, dann in Breitseitenabstand umeinander
        ship.heading = Math.atan2(-site.across.x * dir, -site.across.z * dir) + (Math.random() - 0.5) * 0.4;
        ship.prev = { x, z, heading: ship.heading };
        this.enemies.push({ ship, role: 'patrouille', level: lvl, state: 'engage', wander: { x, z }, aiT: 0, name: `${FACTIONS[power].name}-Kriegsschiff`, power, battle: { id, side } });
        hulls[side] += ship.maxHull; counts[side]++;
      }
    }
    if (!counts[0] || !counts[1]) {
      // kein Platz für beide Seiten: wieder abbauen
      keepIf(this.enemies, (e) => { if (e.battle?.id !== id) return true; e.ship.dispose(); return false; });
      this.battleT = 8;
      return;
    }
    const marineFoe: 0 | 1 = powers[0] === 'kurogane' ? 0 : powers[1] === 'kurogane' ? 1 : Math.random() < 0.5 ? 0 : 1;
    const b: SeaBattle = { id, site, t: 0, stats: newStats(site.a, site.b, hulls[0] / counts[0], hulls[1] / counts[1]), marineDone: false, smokeT: 0, announced: false, engaged: false, marineFoe };
    this.battles.push(b);
    const m = this.battleMark(b);
    if (m) this.hooks.battleStart?.(m, compassWord(p.x, p.z, m.x, m.z));
  }

  /** Marine-Patrouille greift ein: ein bis zwei Boote aus 380 m Entfernung, bevorzugt gegen die Schwarzsegel */
  private marineStep(b: SeaBattle) {
    const site = b.site, n = 1 + (this.detail >= 1 && Math.random() < 0.4 ? 1 : 0);
    const dir = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const x = site.x + site.across.x * dir * 380 + site.along.x * (i - 0.5) * 70, z = site.z + site.across.z * dir * 380 + site.along.z * (i - 0.5) * 70;
      if (Math.hypot(x, z) > PLAYABLE_RADIUS - 150 || this.ground.islandAt(x, z, 40)) continue;
      const lvl = Math.max(2, this.zoneLevel(x, z));
      const tier = this.gmTier(Math.max(2, Math.min(4, Math.floor(lvl / 3) + 1)), 2, 4);
      if (tier < 0) continue;
      const ship = new Ship(this.scene, tier, factionShipLook('marine'), 'marine', Math.round(SHIP_CLASSES[tier].hp * (aiHullFactor(lvl) - 1)), false, aiEvolution('grenze', dangerOfLevel(lvl)));
      ship.x = x; ship.z = z; ship.heading = Math.atan2(site.x - x, site.z - z);
      ship.prev = { x, z, heading: ship.heading };
      this.enemies.push({ ship, role: 'patrouille', level: lvl, state: 'engage', wander: { x, z }, aiT: 0, name: 'Marine-Patrouillenboot', power: 'marine', battle: { id: b.id, side: 2 } });
    }
    this.hooks.message('Marine-Patrouillenboote greifen in die Seeschlacht ein!');
  }

  /** Markierung einer Schlacht: Schwerpunkt ihrer lebenden Schiffe und Zahl der Überlebenden je Seite; null, wenn keine mehr da ist */
  private battleMark(b: SeaBattle): BattleMark | null {
    let x = 0, z = 0, n = 0;
    const left: [number, number] = [0, 0];
    for (const e of this.enemies) {
      if (e.battle?.id !== b.id || !e.ship.alive || e.ship.sinking > 0) continue;
      x += e.ship.x; z += e.ship.z; n++;
      if (e.battle.side !== 2 && !e.ship.disabled) left[e.battle.side]++;
    }
    return n ? { id: b.id, x: x / n, z: z / n, a: b.site.a, b: b.site.b, left, borderIndex: b.site.borderIndex } : null;
  }

  /** Rauch einer Schlacht: die Quelle bleibt bei einem Schiff, bis es sinkt oder ein anderes deutlich schlechter dran ist (Prüfung einmal je Sekunde) */
  private battleSmoke(b: SeaBattle, dt: number, m: BattleMark) {
    b.smokeT -= dt;
    if (b.smokeT <= 0 || (b.smoker && b.smoker.sinking > 6)) {
      b.smokeT = 1;
      let best: Ship | null = null, lo = 0.55;
      for (const e of this.enemies) {
        const s = e.ship;
        if (e.battle?.id !== b.id || !s.alive || s.sinking > 0) continue;
        const f = s.hull / Math.max(1, s.maxHull) - (s === b.smoker ? 0.2 : 0);
        if (f < lo) { lo = f; best = s; }
      }
      b.smoker = best;
    }
    b.smokeId ??= [`schlacht${b.id}`, `dampf${b.id}`];
    const s = b.smoker, old = b.t > 25;
    if (s) this.smoke!.plume(b.smokeId[0], s.x, s.model.group.position.y + s.model.deckY + 1.5, s.z, 'schlacht', false);
    this.smoke!.plume(b.smokeId[1], m.x, 6, m.z, 'dampf', old);
  }

  /** Alle laufenden Schlachten für Kompass und Weltkarte */
  battleMarks(): BattleMark[] {
    const out: BattleMark[] = [];
    for (const b of this.battles) { const m = this.battleMark(b); if (m) out.push(m); }
    return out;
  }

  private updateBattles(dt: number, active: boolean) {
    this.clock += dt;
    const p = this.player;
    if (!p) return;
    if (active && this.battlesOn && !this.raidMode && !this.quiet && !this.battles.length) {
      this.battleT -= dt;
      if (this.battleT <= 0) {
        const site = battleSite(p.x, p.z);
        if (site) this.startBattle(site); else this.battleT = 6;
      }
    }
    if (!this.battles.length) return;
    for (const b of this.battles) {
      b.t += dt;
      const m = this.battleMark(b);
      if (!b.war && !b.marineDone && b.t >= BATTLE.marineAfter) { b.marineDone = true; if (Math.random() < BATTLE.marineChance) this.marineStep(b); }
      // 6.0: von weitem sichtbar: eine zusammenhängende Rauchfahne aus dem am schwersten getroffenen Schiff, dazu der Pulverdampf über dem Kampfplatz
      if (m && this.smoke && Math.hypot(m.x - p.x, m.z - p.z) < 3200) this.battleSmoke(b, dt, m);
      let reason: BattleResult['reason'] | null = null;
      // Großschlachten beendet die Seewelt (die Engine entscheidet über Sieg, Rückzug und Vernichtung)
      if (b.war) continue;
      if (!m) reason = 'verlassen';
      else if (m.left[0] === 0 || m.left[1] === 0) reason = 'besiegt';
      else if (b.t > BATTLE.duration) reason = 'zeit';
      // mitten im Enterkampf bleibt die Schlacht bestehen: die Prise zählt erst, wenn sie erobert ist
      if (reason && !this.enemies.some((o) => o.battle?.id === b.id && o.boarded)) this.finishBattle(b, reason);
    }
    keepIf(this.battles, (b) => !b.ended);
  }

  private finishBattle(b: SeaBattle, reason: BattleResult['reason']) {
    b.ended = true;
    // Überlebende lösen sich aus dem Gefecht und segeln weiter (ihre Macht bleibt dieselbe)
    for (const e of this.enemies) {
      if (e.battle?.id !== b.id) continue;
      e.battle = undefined;
      e.state = 'patrol';
      const a = Math.random() * Math.PI * 2;
      e.wander = { x: e.ship.x + Math.cos(a) * 700, z: e.ship.z + Math.sin(a) * 700 };
      e.aiT = 30;
    }
    this.battleT = nextDelay(false);
    if (b.engaged) this.hooks.battleEnd?.({ id: b.id, stats: b.stats, reason, sides: [b.site.a, b.site.b] });
  }

  /** Nach einem Doppelspiel: die Jäger kommen bald */
  callHunters() { this.huntT = Math.min(this.huntT, 14); }

  /**
   * Großschlacht der FactionWarEngine öffnen (Phase 4.5A): eine Seeschlacht ohne Zeitlimit und ohne Marine-Patrouille. Die Seewelt (world/factionWarLive.ts)
   * setzt die Seiten der Schiffe (`EnemyShip.battle`) und schließt sie wieder; Kompass, Weltkarte und die Ehre-Wertung des Spielers laufen wie bei
   * den Grenzschlachten. Liefert die Nummer der Schlacht.
   */
  openWarBattle(warId: string, a: FactionId, b: FactionId, x: number, z: number): number {
    const have = this.battles.find((x2) => x2.war === warId && !x2.ended);
    if (have) return have.id;
    const id = ++this.battleId;
    const site = { borderIndex: -1, x, z, a: a as PowerId, b: b as PowerId, along: { x: 1, z: 0 }, across: { x: 0, z: 1 } };
    this.battles.push({ id, site, t: 0, stats: newStats(a, b, 400, 400), marineDone: true, smokeT: 0, announced: true, engaged: false, marineFoe: 0, war: warId });
    return id;
  }

  /** Großschlacht schließen (die Engine hat entschieden): Überlebende lösen sich, die Wertung des Spielers läuft wie bei jeder Schlacht */
  closeWarBattle(id: number): void {
    const b = this.battles.find((x) => x.id === id && !x.ended);
    if (!b) return;
    this.finishBattle(b, 'besiegt');
    keepIf(this.battles, (x) => !x.ended);
  }

  /** Eine Schlacht ohne Wartezeit beginnen (Prüfungen, Weltwerkstatt); liefert false, wenn keine Grenze in der Nähe liegt */
  forceBattle(): boolean {
    const p = this.player;
    if (!p || this.battles.length) return false;
    const site = battleSite(p.x, p.z);
    if (!site) return false;
    this.startBattle(site);
    return this.battles.length > 0;
  }

  /**
   * Kopfgeldjäger und Fahnder: wer bei einer Macht Kopfgeld hat, den jagen ihre Schiffe (höchstens zwei zugleich, im Abstand von
   * etwa 70 bis 120 Sekunden; je höher das Kopfgeld, desto wahrscheinlicher).
   */
  private updateHunters(dt: number) {
    const p = this.player;
    if (!p) return;
    this.huntT -= dt;
    if (this.huntT > 0) return;
    this.huntT = 70 + Math.random() * 50;
    if (this.enemies.filter((e) => e.hunter && e.ship.alive).length + this.pendingHunters >= 2) return;
    let pick: FactionId | null = null, w = 0;
    for (const f of Object.keys(FACTIONS) as FactionId[]) {
      // 4.7E: das eigene Team schickt nie Kopfgeldjäger
      if (f === this.teamPower) continue;
      const b = this.bountyOf(f);
      if (b <= 0) continue;
      w += b;
      if (Math.random() * w < b) pick = f;
    }
    if (!pick || Math.random() > Math.min(0.9, w / 1100)) return;
    this.queueEnemy(p.x, p.z, 'jaeger', undefined, pick, true, (e) => this.hooks.message(`${e.name ?? 'Ein Jäger'} hat deine Spur aufgenommen!`));
  }

  /** Gegner bekommen die Enterphase; Legenden (auch Marine-Legenden) und die zwei größten Klassen sind nur durch Entern zu besiegen */
  private arm(e: EnemyShip) {
    e.armed = true;
    const s = e.ship;
    if (e.companion || s === this.player) return;
    s.canDisable = true;
    s.noKill = cannotBeSunk({ tier: Math.max(0, SHIP_CLASSES.indexOf(s.cls)), legend: e.role === 'legende' || !!e.legendId });
  }

  /** Beginn der Enterphase (Wirkung auf die Welt: Knall, Trümmer, Meldung, Bilanz der Schlacht) */
  private onDisabled(e: EnemyShip, byPlayer: boolean) {
    const s = e.ship;
    audio.play('sink', 0.7, s);
    // 6.0: der Knall reißt das Deck an drei Stellen auf
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    for (let i = -1; i <= 1; i++) battleFx().hullHit(s.x + fx * i * s.cls.L * 0.24, s.model.deckY + 1.2, s.z + fz * i * s.cls.L * 0.24, i * 0.4, 1, s.look.hull, true, 1.5);
    this.hooks.shake(byPlayer ? 0.6 : 0.25);
    if (!byPlayer) return;
    const bt = e.battle && e.battle.side !== 2 ? this.battles.find((x) => x.id === e.battle!.id) : undefined;
    if (bt && e.battle && !e.countedSunk) { e.countedSunk = true; bt.engaged = true; bt.stats.sunk[e.battle.side as 0 | 1]++; }
    const name = e.name ?? 'Das Schiff';
    this.overlay.showBanner('Kampfunfähig!', s.noKill ? 'Dieses Schiff geht durch Kanonen nie unter – entere es!' : 'Entere es oder gib ihm den Gnadenstoß');
    this.hooks.message(s.noKill ? `${name} ist besiegt – nur Entern kann es noch erledigen (Kanonen und Kräfte richten nichts mehr aus).` : `${name} ist besiegt: entere es – oder ein weiterer Treffer versenkt es.`);
  }

  /** Sichtweite, ab der ein Schiff angreift (vorher segelt es seine Route) – einmal im Gefecht, bleibt es länger dran */
  private sight(e: EnemyShip) {
    const base = e.hunter ? 1100 : e.raid ? 520 : e.role === 'legende' ? 480 : e.role === 'jaeger' ? 300 : e.ghost ? 320 : 220;
    // in einer Nebelbank entdeckt man einander spät (Phase 4.3C); wer schon kämpft, verliert sein Ziel nicht
    return e.state === 'engage' ? Math.max(base, 420) : base * this.sightK(e.ship.x, e.ship.z);
  }

  /**
   * 4.9.8c-13: Klasse für einen Spawn ohne Alt-Modell: die gewünschte, wenn ihr Gold-Master bereit ist (fordert ihn sonst an), sonst die nächste
   * schon geladene Klasse in [lo, hi]; −1 = noch keine bereit (der Spawn wartet einen Takt)
   */
  private gmTier(tier: number, lo: number, hi: number): number {
    if (Ship.spawnReady(tier)) return tier;
    let best = -1;
    for (let t = lo; t <= hi; t++) if (t !== tier && Ship.readyNow(t) && (best < 0 || Math.abs(t - tier) < Math.abs(best - tier))) best = t;
    return best;
  }

  /** Legende der Rangliste in ihrem Heimatgewässer auftauchen lassen */
  spawnLegend(l: { id: string; n: string; lvl: number; tier: number; col: string; faction: 'pirat' | 'marine' }, x: number, z: number, levelBonus = 0) {
    if (this.enemies.some((e) => e.legendId === l.id && e.ship.alive)) return null;
    // 4.9.8c-13: Modell der Klasse erst laden (der Aufrufer versucht es im nächsten Takt wieder)
    if (!Ship.spawnReady(Math.min(6, l.tier + 1))) return null;
    const look = DEFAULT_SHIP_LOOK(l.faction);
    look.sail = l.col; look.flagColor = l.col; look.lanterns = true;
    const ship = new Ship(this.scene, Math.min(6, l.tier + 1), look, l.faction, 300 + l.lvl * 40, false, aiEvolution('flaggschiff', dangerOfLevel(l.lvl)));
    ship.x = x; ship.z = z;
    const p = this.player;
    ship.heading = p ? Math.atan2(p.x - x, p.z - z) : 0;
    ship.prev = { x, z, heading: ship.heading };
    const e: EnemyShip = { ship, role: 'legende', level: l.lvl + levelBonus, state: 'engage', wander: { x, z }, aiT: 0, name: l.n, legendId: l.id };
    this.enemies.push(e);
    return e;
  }

  /** Geisterschiff: durchscheinend, leuchtend, jagt den Spieler */
  spawnGhost(px: number, pz: number, level: number) {
    for (let tries = 0; tries < 8; tries++) {
      const a = Math.random() * Math.PI * 2, d = 220 + Math.random() * 80;
      const x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d;
      if (this.ground.islandAt(x, z, 40)) continue;
      const look = DEFAULT_SHIP_LOOK('pirat');
      look.hull = '#2A3A3A'; look.sail = '#BFEFE4'; look.stripe = '#7FE0C8'; look.flagColor = '#1E1A20'; look.lanterns = true;
      const gt = this.gmTier(Math.min(4, 1 + Math.floor(level / 3)), 1, 4);
      if (gt < 0) return null;
      const ship = new Ship(this.scene, gt, look, 'pirat', 120, false, aiEvolution('grenze', dangerOfLevel(level)));
      ship.haunt();
      ship.x = x; ship.z = z; ship.heading = Math.atan2(px - x, pz - z);
      ship.prev = { x, z, heading: ship.heading };
      this.enemies.push({ ship, role: 'jaeger', level, state: 'engage', wander: { x, z }, aiT: 0, name: 'Geisterschiff', ghost: true });
      ghostVeil(x, z, ship.heading, ship.cls.L, ship.cls.W);
      return true;
    }
    return false;
  }

  /** 6.0: Geisterschiff abtauchen lassen (`k` 0 = fährt, 1 = ganz unter Wasser) */
  diveGhost(e: EnemyShip, k: number) { e.ship.dive = clamp01(k); e.ship.speedCap = 2.2; }

  /** 6.0: ein Schiff geht ohne Zutun unter (vollgelaufener Havarist): kein Lohn, keine Bilanz */
  founder(e: EnemyShip) {
    if (!e.ship.alive || e.ship.sinking > 0) return;
    if (e.ev) e.ev.owner = '';
    e.ship.hull = 0;
    e.ship.sinking = 0.01;
    audio.play('sink', 0.8, e.ship);
  }

  /**
   * Schiff eines Welt-Ereignisses oder Konvois auf See setzen (Phase 4.3C). Klasse, Aussehen, Stufe, Ausbaustufen, Rumpf und Segel kommen vom Gastgeber
   * (world/worldEventsLive.ts), die KI fährt es nach `link` (Route, Formation, Zone). Weltbosse (`link.bossId`) bekommen ihren Rumpf aus `worldBossHull`
   * (`maxHull`) und den Anti-One-Shot-Deckel `WORLD_BOSS_HIT_CAP`. Der Gastgeber setzt höchstens ein solches Schiff je Bild (gegen Ruckler).
   */
  spawnEventShip(o: EventShipSpec): EnemyShip {
    const it = this.spawnEventShipSteps(o);
    this.syncBuild++;
    Ship.syncSpawn++;
    try { for (;;) { const r = it.next(); if (r.done) return r.value; } } finally { this.syncBuild--; Ship.syncSpawn--; }
  }

  /** Wie `spawnEventShip`, aber in Teilschritten: das Modell entsteht über mehrere Bilder (`Ship.buildSteps`), das Schiff erscheint erst im letzten */
  *spawnEventShipSteps(o: EventShipSpec): Generator<SpawnYield, EnemyShip> {
    const tier = clamp(Math.round(o.classTier), 0, SHIP_CLASSES.length - 1);
    const cls = SHIP_CLASSES[tier];
    const style: 'pirat' | 'marine' = o.link.role === 'korsar' || !o.power || o.power === 'kurogane' ? 'pirat' : 'marine';
    const bonus = o.maxHull ? Math.max(0, o.maxHull - cls.hp) : Math.round(cls.hp * (aiHullFactor(o.level) - 1));
    const ship = yield* Ship.buildSteps(this.scene, tier, o.look, style, bonus, false, o.evo);
    yield* this.uploadSteps(ship);
    if (o.ghost) ship.haunt();
    // 6.0: beladene Kauffahrer liegen tief; ein Havarist hängt zur Seite und hat Masten verloren
    ship.laden = o.laden ?? 0;
    ship.listing = o.listing ?? 0;
    if (o.masts) ship.blowMasts(o.masts);
    ship.hull = Math.max(1, ship.maxHull * clamp01(o.hullFrac));
    ship.sail = clamp01(o.sailFrac);
    ship.x = o.x; ship.z = o.z; ship.heading = o.heading;
    ship.prev = { x: o.x, z: o.z, heading: o.heading };
    if (o.link.bossId) ship.hitCap = ship.maxHull * WORLD_BOSS_HIT_CAP;
    const e: EnemyShip = { ship, role: o.role, level: o.level, state: 'patrol', wander: { x: o.x, z: o.z }, aiT: 0, name: o.name, power: o.power, ev: o.link };
    this.enemies.push(e);
    return e;
  }

  /**
   * Kanonenkugeln aller Munitionsarten und Beutekisten einmal zeigen (Ladebildschirm): ihre Shader werden dort übersetzt statt beim ersten Schuss
   * auf See (Fix aus 4.3.3: Spawn- und Schuss-Ruckler). Der Aufrufer hängt die Gruppe danach wieder ab; Netze und Materialien sind geteilt.
   */
  prewarmProps(at: Vector3): Group {
    const g = new Group();
    const put = (m: Object3D) => { m.position.set(at.x, at.y - 2000, at.z); m.traverse((o) => { o.frustumCulled = false; }); g.add(m); };
    for (const id of Object.keys(AMMO) as AmmoId[]) put(new Mesh(this.ballGeo, id === 'brand' ? this.fireMat : toon({ color: AMMO[id].color, spec: 1 })));
    put(this.shardCrate());
    put(this.lootCrate());
    return g;
  }

  /** Hat der Spieler dieses Schiff in den letzten `within` Sekunden getroffen? */
  hitByPlayer(e: EnemyShip, within = 10): boolean { return e.lastPlayerHit !== undefined && this.clock - e.lastPlayerHit < within; }

  // ---------- Kataklysmus-Ultimates (4.6B): Schiffe im Wirkungsbereich, Schaden, Zweiteilung, Sog ----------

  /** Gegnerschiffe im Umkreis r (Mitte bis Mitte minus halbe Länge), die ein Ultimate treffen darf: keine Begleiter, keine geenterten, keine friedlichen */
  cataclysmShips(x: number, z: number, r: number, out: EnemyShip[]): number {
    let n = 0;
    out.length = 0;
    for (const e of this.enemies) {
      const s = e.ship;
      if (!s.alive || s.sinking > 0 || this.cataclysmFriendly(e)) continue;
      if (Math.hypot(s.x - x, s.z - z) - s.cls.L * 0.5 > r) continue;
      out.push(e);
      n++;
    }
    return n;
  }

  /** Nie Ziel eines Ultimates: Begleiter und Flotte, Helfer, geenterte, friedliche Schiffe */
  cataclysmFriendly(e: EnemyShip): boolean {
    return !!(e.companion || e.fleetId || e.helper || e.boarded || e.captured) || this.peaceful(e) || !this.playerMayHarm(e);
  }

  /**
   * Schaden eines Ultimates an einem Schiff (läuft über `Ship.damage`: Panzerung, Weltboss-Deckel, Enterphase); zählt als Treffer des Spielers
   * (Beute, Seeschlacht, Ansehen). Liefert den Rumpfschaden.
   */
  cataclysmHit(e: EnemyShip, dmg: number, pen: number): number {
    if (this.cataclysmFriendly(e)) return 0;
    if (e.peer?.mmo) { this.hooks.peerHit?.(e, dmg); return dmg; }
    e.lastPlayerHit = this.clock;
    if (e.power === 'marine' || e.ev) e.provoked = true;
    const d = e.ship.damage(dmg, 'kugel', null, 'hull', pen);
    if (!e.ship.alive) this.sink(e.ship);
    return d;
  }

  /**
   * Schiff zerteilen und versenken (Gnadenstoß des Spielers): nur, wenn `canSplitShip` es erlaubt (Kriegsschiffe bis Gefahrenstufe 4,
   * Boss-Schiffe unter 15 % Rumpf). Schiffe, die nie untergehen (Legenden, Klassen 5/6), werden stattdessen sofort manövrierunfähig (nur Entern).
   * Liefert 'split', 'disabled' oder ''.
   */
  cataclysmSplit(e: EnemyShip, cut: Exclude<ShipCut, ''>, seed: number, lift = 0, sections = 2): 'split' | 'disabled' | '' {
    const s = e.ship;
    if (!s.alive || s.sinking > 0 || this.cataclysmFriendly(e) || e.peer?.mmo) return '';
    const boss = !!(e.legendId || e.role === 'legende' || s.hitCap > 0 || s.noKill);
    const info: ShipSplitInfo = { tier: dangerOfLevel(e.level), boss, hullFrac: s.maxHull > 0 ? s.hull / s.maxHull : 0, friendly: false };
    if (!canSplitShip(info, cut)) return '';
    e.lastPlayerHit = this.clock;
    if (e.power === 'marine' || e.ev) e.provoked = true;
    if (s.noKill) { if (!s.disabled) s.enterPhase(); return 'disabled'; }
    if (!s.splitApart(cut, seed, lift, sections)) return '';
    s.hull = 0;
    this.sink(s);
    return 'split';
  }

  /**
   * Einschlag eines Ultimates in Festungen (Säbel-Sperrfeuer, Blitzsäule; 4.6C): trifft Bastionen, Batterien und Festungsmauern
   * der laufenden Belagerung bzw. Kaiser-Zitadelle wie eine schwere Kanonenkugel. Liefert, ob ein Ziel getroffen wurde.
   */
  cataclysmBlast(x: number, y: number, z: number, dmg: number): boolean {
    return !!this.raidTargets && this.raidTargets.hitBall(_blast.set(x, y, z), dmg, 'kugel');
  }

  /** Sog (Schwarzes Loch): Schiff um höchstens `step` m zum Punkt ziehen und leicht eindrehen */
  cataclysmPull(e: EnemyShip, cx: number, cz: number, step: number) {
    const s = e.ship;
    if (this.cataclysmFriendly(e) || s.moored) return;
    const dx = cx - s.x, dz = cz - s.z, d = Math.hypot(dx, dz);
    if (d < 0.5) return;
    const k = Math.min(step, d - 0.5) / d;
    s.x += dx * k; s.z += dz * k;
    s.speed *= 0.97;
  }

  /** Uhr des Seesystems (Spielzeit, s) */
  get time(): number { return this.clock; }

  /** Ein Ereignis-Schiff ohne Untergang abbauen (es wird wieder zu reinen Daten) */
  removeEventShip(e: EnemyShip) {
    const i = this.enemies.indexOf(e);
    if (i < 0) return;
    this.enemies.splice(i, 1);
    e.ship.dispose();
    this.overlay.setBar(e, null, -1, false, null);
  }

  /** Bei Tagesanbruch lösen sich Geisterschiffe auf */
  clearGhosts() {
    for (const e of this.enemies) if (e.ghost && e.ship.alive) {
      ghostVeil(e.ship.x, e.ship.z, e.ship.heading, e.ship.cls.L, e.ship.cls.W);
      e.ship.dispose();
      e.ship.sinking = 99;
    }
  }

  // ---------- 5.0b: Begleitschiffe der Armada (fleet/) ----------

  /** Begleitschiffe auf See in der Reihenfolge ihrer Plätze, Formation und Haltung (setzt `Game.syncFleet`) */
  private escortSpecs: EscortSpec[] = [];
  fleetForm: FleetFormation = 'keil';
  fleetStance: FleetStance = 'eskorte';
  /** Ziel des Kapitäns für die Haltung „Fokus“: das angewählte Ziel (`aimTarget`), sonst das zuletzt vom Spieler getroffene Schiff (≤ 20 s) */
  fleetFocus(): EnemyShip | null {
    const a = this.aimTarget;
    if (a && a.ship.alive && !a.ship.disabled) return a;
    let best: EnemyShip | null = null, bt = this.clock - 20;
    for (const e of this.enemies) if (!e.fleetId && e.lastPlayerHit !== undefined && e.lastPlayerHit > bt && e.ship.alive && !e.ship.disabled) { bt = e.lastPlayerHit; best = e; }
    return best;
  }
  /** Das Flaggschiff liegt am Steg oder vor der Küste (Bordleiter) oder der Spieler ist von Bord: die Flotte ankert auf der Reede (setzt die Seewelt je Bild) */
  fleetAnchored = false;
  /** Abstand zu Küste und Stegen (m), den neu auslaufende Begleitschiffe nach einer Schnellreise halten; 0 = normal (die Seewelt setzt ihn, `ensureFleet` nimmt ihn zurück) */
  arrivalClear = 0;
  private readonly fleetPt = { x: 0, z: 0 };
  /** Bewegung des Flaggschiffs für die Formation (Tempo, Drehgeschwindigkeit des Bugs, geglättet) und Arbeitsobjekte */
  private readonly flagMo: FlagMotion = { speed: 0, yawRate: 0 };
  private flagPrevH = Number.NaN;
  private readonly slotOff: FormationOffset = { side: 0, ahead: 0 };
  /** 5.0b: Rümpfe der drei Begleit-Plätze (je Aufruf neu gefüllt, nichts Neues je Bild) */
  private readonly slotLine: (Hull2 | null)[] = [null, null, null];
  private readonly escortFlag = { heading: 0, speed: 0, yawRate: 0, side: 0 };
  private readonly flagPoseTmp: FlagPose = { x: 0, z: 0, heading: 0, L: 0, W: 0 };
  /** Gesetz 3: Rümpfe der Freunde für die Schusslinie (vorab angelegt, je Prüfung gefüllt) */
  private readonly friendHulls: HullPose[] = Array.from({ length: 8 }, () => ({ x: 0, z: 0, heading: 0, L: 0, W: 0 }));
  private readonly friendView: HullPose[] = [];
  /** Zähler für Tests und Prüfrunde */
  readonly fleetStats = { holdFire: 0, ceaseBoard: 0, credited: 0, retreats: 0, flanks: 0, flanked: 0, siege: 0 };

  /**
   * Die Begleitschiffe auf See, Formation und Haltung setzen (Spielstand, Hafenmeister, Kartentisch, Flottenrad). Schiffe, die nicht mehr fahren sollen,
   * verlassen die Szene (wer sich gerade zurückzieht, beendet erst seinen Rückzug); neue laufen in `ensureFleet` aus. `reset`: alle entfernen (anderer Spielstand).
   */
  setFleet(specs: readonly EscortSpec[], form: FleetFormation, stance: FleetStance, reset = false) {
    this.escortSpecs = specs.slice(0, 3);
    this.fleetForm = form;
    this.fleetStance = stance;
    keepIf(this.enemies, (e) => {
      if (!e.fleetId) return true;
      const spec = this.escortSpecs.find((r) => r.id === e.fleetId);
      // ein Umbau (Klasse, Ausbau) lässt das Schiff frisch auslaufen
      const stale = !!spec && (SHIP_CLASSES.indexOf(e.ship.cls) !== spec.cls || e.ship.evo.hullTier !== spec.evo.hullTier || e.ship.evo.sailTier !== spec.evo.sailTier || e.ship.evo.cannonTier !== spec.evo.cannonTier);
      if (!reset && !stale && ((e.retreatT ?? 0) > 0 || !!spec)) return true;
      e.ship.dispose();
      this.overlay.setBar(e, null, -1, false, null);
      return false;
    });
  }

  /** Zustand der ausgelaufenen Begleitschiffe (Rumpf als Anteil) für Spielstand und Anzeige */
  fleetStatus(): { id: string; hp: number; sailHp: number; alive: boolean }[] {
    const out: { id: string; hp: number; sailHp: number; alive: boolean }[] = [];
    for (const e of this.enemies) if (e.fleetId && !(e.retreatT! > 0)) out.push({ id: e.fleetId, hp: e.ship.maxHull > 0 ? Math.max(0, e.ship.hull / e.ship.maxHull) : 0, sailHp: e.ship.sail, alive: e.ship.alive && !e.ship.disabled });
    return out;
  }

  /** Ein ausgelaufenes Flottenschiff abbauen (es läuft mit den Daten seines Eintrags frisch aus, zum Beispiel nach einem Ausbau in der Werft) */
  removeFleetShip(id: string) {
    const i = this.enemies.findIndex((e) => e.fleetId === id);
    if (i < 0) return;
    const e = this.enemies[i];
    this.enemies.splice(i, 1);
    e.ship.dispose();
    this.overlay.setBar(e, null, -1, false, null);
  }

  /** Das Schiff einer Flotten-Kennung (falls ausgelaufen) */
  fleetShipOf(id: string): Ship | null { return this.enemies.find((e) => e.fleetId === id)?.ship ?? null; }

  /** Offenes Wasser für ein Schiff der Breite `W`: `clear` Meter Abstand zur Küste (samt Böschung) und zu allen Stegen */
  freeWater(x: number, z: number, W: number, clear: number): boolean {
    if (this.ground.shipClearance(x, z, W, clear + 10) < clear) return false;
    const near = this.ground.getNearbyPiers(x, z, clear + W * 0.5, this.nearPiers);
    for (let i = 0; i < near.length; i++) { const q = near[i]; if (distToSegment(x, z, q.ax, q.az, q.bx, q.bz) - q.hw - W * 0.5 < clear) return false; }
    return true;
  }

  /** Drehgeschwindigkeit des Flaggschiffs aus dem Kurs der letzten Schritte (rad/s, positiv = der Bug dreht nach Backbord), über ~0,3 s geglättet */
  private updateFlagMotion(dt: number) {
    const p = this.player, f = this.flagMo;
    if (!p || dt <= 1e-6) return;
    if (Number.isFinite(this.flagPrevH)) f.yawRate += (wrapAngle(p.heading - this.flagPrevH) / dt - f.yawRate) * Math.min(1, dt * 3.5);
    this.flagPrevH = p.heading;
    f.speed = p.speed;
  }

  private flagPose(p: Ship): FlagPose {
    const f = this.flagPoseTmp;
    f.x = p.x; f.z = p.z; f.heading = p.heading; f.L = p.cls.L; f.W = p.cls.W;
    return f;
  }

  /** Flottenschiffe auslaufen lassen (jedes fehlende, auf seinem Platz der Formation) und im Raid die bezahlten Söldner-Begleiter, die über die eigene Flotte hinausgehen */
  private ensureFleet() {
    const p = this.player;
    if (!p) return;
    for (let i = 0; i < this.escortSpecs.length; i++) {
      const rec = this.escortSpecs[i];
      if (!this.enemies.some((e) => e.fleetId === rec.id)) this.spawnFleetShip(rec, p);
    }
    if (this.arrivalClear > 0) this.arrivalClear = 0;
    const want = Math.max(0, (this.raidEscorts ?? 0) - this.escortSpecs.length);
    const have = this.enemies.filter((e) => e.companion && !e.fleetId && e.ship.alive).length;
    if (have >= want) return;
    const look = { ...p.look };
    const et = Math.max(0, Math.min(3, Math.floor(this.playerRank / 3)));
    if (!Ship.spawnReady(et)) return;
    const ship = new Ship(this.scene, et, look, this.playerFaction);
    ship.x = p.x - Math.sin(p.heading) * 40 + (have ? 20 : -20);
    ship.z = p.z - Math.cos(p.heading) * 40;
    ship.heading = p.heading;
    ship.prev = { x: ship.x, z: ship.z, heading: ship.heading };
    this.enemies.push({ ship, role: 'patrouille', level: this.playerLevel, state: 'engage', wander: { x: 0, z: 0 }, aiT: 0, companion: true });
    this.hooks.message('Ein Söldner-Begleitschiff schließt sich deiner Flotte an!');
  }

  private spawnFleetShip(rec: EscortSpec, p: Ship) {
    const cls = SHIP_CLASSES[rec.cls];
    if (!cls) return;
    if (!Ship.spawnReady(rec.cls, rec.evo)) return;
    const hullBonus = Math.round(cls.hp * (evoStats(rec.evo).hullHpK - 1));
    // 5.0b: Begleiter sind keine Prachtschiffe des Kapitäns (own = false: keine Kosmetik, kein begehbares Unterdeck), Aussehen und Wappen wie das Flaggschiff
    const ship = new Ship(this.scene, rec.cls, { ...rec.look }, this.playerFaction, hullBonus, false, { ...rec.evo });
    ship.hull = ship.maxHull * Math.max(0.05, rec.hp);
    // Gesetz 5: kein Untergang – bei 0 HP bleibt das Schiff liegen und zieht sich zurück (`retreatFleet`)
    ship.canDisable = true;
    // Ausfahrt auf dem eigenen Platz der Formation; liegt der an Land oder am Steg, auf der Nachhut oder weiter hinter dem Flaggschiff
    const pt = this.fleetPt, pose = this.flagPose(p);
    // liegt das Flaggschiff fest oder ist es gerade per Schnellreise angekommen, laufen sie gleich mit dem Ankerabstand aus
    const clear = Math.max(this.fleetAnchored ? FLEET_ANCHOR_CLEAR : 20, this.arrivalClear);
    fleetSpawnPoint(this.fleetForm, rec.slot, pose, cls, (x, z) => this.freeWater(x, z, cls.W, clear), pt);
    ship.place(pt.x, pt.z, p.heading);
    ship.speed = p.speed;
    this.enemies.push({ ship, role: 'patrouille', level: this.playerLevel, state: 'patrol', wander: { x: 0, z: 0 }, aiT: 0, companion: true, armed: true, fleetId: rec.id, name: rec.name });
  }

  /** Gesetz 5: ein Begleitschiff ist kampfunfähig – Feuer einstellen, zurückziehen, dem Spiel melden (Dock, Kapitän verwundet); kein Untergang */
  private retreatFleet(e: EnemyShip) {
    if (e.retreatT !== undefined || !e.fleetId) return;
    e.retreatT = 6;
    e.ship.ceasefire = 99;
    this.fleetStats.retreats++;
    this.hooks.fleetLost?.(e.fleetId);
  }

  /** Gesetz 3: liegt ein befreundeter Rumpf (Flaggschiff, andere Begleiter, Helfer, Prisen) in der Schusslinie von `s` nach `target`? */
  private fireLineClear(s: Ship, target: { x: number; z: number }): boolean {
    const v = this.friendView;
    v.length = 0;
    const put = (o: Ship) => {
      if (v.length >= this.friendHulls.length || o === s || o === target || !o.alive) return;
      const h = this.friendHulls[v.length];
      h.x = o.x; h.z = o.z; h.heading = o.heading; h.L = o.cls.L; h.W = o.cls.W;
      v.push(h);
    };
    if (this.player) put(this.player);
    for (const o of this.enemies) if (o.companion || o.helper || o.captured || o.peer || o.boarded) put(o.ship);
    return lineOfFireClear(s.x, s.z, target.x, target.z, v, FIRE_LINE_MARGIN);
  }

  /** Kanonenschaden eines Begleitschiffs: wie beim Flaggschiff aus Stufe, Klasse und Kanonen-Ausbau, aber `ESCORT_DMG_K` schwächer (die Besatzung zielt schlechter) */
  private fleetDamage(e: EnemyShip): number {
    const tier = Math.max(0, SHIP_CLASSES.indexOf(e.ship.cls));
    return (12 + this.playerLevel * 1.4) * (1 + tier * 0.06) * evoStats(e.ship.evo).cannonDmgK * ESCORT_DMG_K;
  }

  /** Darf ein Begleitschiff auf dieses Schiff feuern? Nie auf Freunde, Friedliche, Händler, Kampfunfähige – und Gesetz 4: nie auf das Schiff, das der Spieler entert */
  private escortMayHit(o: EnemyShip): boolean {
    if (o.boarded) { this.fleetStats.ceaseBoard++; return false; }
    return !(o.companion || o.helper || o.captured || o.peer || o.role === 'haendler' || !o.ship.alive || o.ship.sinking > 0 || o.ship.disabled || this.peaceful(o) || this.isTeamShip(o));
  }

  /** Nächster Gegner eines Begleitschiffs je Haltung: „Fokus“ = das Ziel des Kapitäns; sonst feindlich, in Reichweite des Schiffs und an der Leine des Flaggschiffs */
  private fleetFoe(e: EnemyShip, p: Ship, stance: FleetStance): Ship | null {
    const r = STANCE_RANGE[stance], s = e.ship;
    const fe = stance === 'fokus' ? this.fleetFocus() : null;
    if (fe) {
      if (this.escortMayHit(fe) && Math.hypot(fe.ship.x - p.x, fe.ship.z - p.z) < r.leash) return fe.ship;
    }
    let best = stance === 'fokus' ? STANCE_RANGE.eskorte.self : r.self, foe: Ship | null = null;
    for (const o of this.enemies) {
      if (!this.escortMayHit(o)) continue;
      if (Math.hypot(o.ship.x - p.x, o.ship.z - p.z) > r.leash) continue;
      const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z);
      if (d < best) { best = d; foe = o.ship; }
    }
    return foe;
  }

  /**
   * 6.0, Flankenmanöver: Kämpft das Flaggschiff selbst gegen das Ziel, fährt der Begleiter im Bogen auf dessen Gegenseite, statt daneben zu kreisen – das Ziel
   * steht dann zwischen zwei Breitseiten. Höchstens `FLANK.maxT` Sekunden je Anlauf, danach `FLANK.rest` Pause. True = der Befehl steht in `steerCmd`.
   */
  private flankRun(e: EnemyShip, nav: AiNavState, foe: Ship, p: Ship, slot: number, dt: number): boolean {
    const s = e.ship, f = (e.flank ??= { on: false, t: FLANK.rest });
    const R = standoffOf(Math.max(0, SHIP_CLASSES.indexOf(s.cls))) * 1.1, g = this.steerGoal;
    const open = flankGoal(foe, p, s, R, slot % 2 ? 1 : -1, g);
    const far = Math.hypot(foe.x - p.x, foe.z - p.z) > FLANK.reach || Math.hypot(foe.x - s.x, foe.z - s.z) > FLANK.reach;
    f.t += dt;
    if (!f.on) {
      if (far || open > FLANK.start || f.t < FLANK.rest || s.hull < s.maxHull * 0.4) return false;
      f.on = true; f.t = 0;
      this.fleetStats.flanks++;
      resetGoal(nav);
    } else if (far || open > FLANK.done || f.t > FLANK.maxT) { f.on = false; f.t = 0; if (open > FLANK.done) this.fleetStats.flanked++; return false; }
    const cmd = this.steerCmd, self = this.steerSelf;
    this.steering.reachableGoal(self, g.x, g.z, g);
    this.steering.cruise(nav, self, g.x, g.z, 1, 16, null, dt, cmd);
    s.aiSail = cmd.sail;
    return true;
  }

  /** Nächste stehende Küstenbatterie an der Leine des Flaggschiffs */
  private siegeTargetOf(s: Ship, p: Ship, leash: number): AimSpot | null {
    let best: AimSpot | null = null, bd = 420;
    for (const t of this.raidTargets?.aims?.() ?? NO_SPOTS) {
      if (!t.alive || !t.fleet || !t.hot || Math.hypot(t.x - p.x, t.z - p.z) > leash) continue;
      const d = Math.hypot(t.x - s.x, t.z - s.z);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  /** Breitseite eines Begleitschiffs auf eine Küstenbatterie (gleiche Regeln wie `duelFire`: Seite zeigt, geladen, Schussweite, kein Freund davor) */
  private siegeFire(e: EnemyShip, t: AimSpot, dist: number, tier: number) {
    const s = e.ship, rel = wrapAngle(Math.atan2(t.x - s.x, t.z - s.z) - s.heading), side = rel > 0 ? 1 : -1;
    if (Math.abs(Math.abs(rel) - Math.PI / 2) > 0.3 || (side > 0 ? s.reloadL : s.reloadR) > 0 || dist > fireRangeOf(tier) + 12 || s.ceasefire > 0 || s.frozen > 0) return;
    if (!this.fireLineClear(s, t)) { this.fleetStats.holdFire++; return; }
    this.broadside(s, side, dist, this.fleetDamage(e), 'kugel', t);
    this.fleetStats.siege++;
    const reload = aiCannon(e.level, false).reload * s.reloadScale;
    if (side > 0) s.reloadL = reload; else s.reloadR = reload;
  }

  /** Breitseite auf ein Ziel, wenn die Seite zeigt (quer zum Kurs, ±0,3 rad), geladen ist und es in Schussweite steht; `dmg` null = Wert der KI-Stufe */
  private duelFire(e: EnemyShip, target: Ship, dist: number, tier: number, dmgOverride: number | null) {
    const s = e.ship;
    const rel = wrapAngle(Math.atan2(target.x - s.x, target.z - s.z) - s.heading);
    const side = rel > 0 ? 1 : -1;
    const aligned = Math.abs(Math.abs(rel) - Math.PI / 2) < 0.3;
    const ready = side > 0 ? s.reloadL <= 0 : s.reloadR <= 0;
    if (!aligned || !ready || dist >= fireRangeOf(tier) || s.ceasefire > 0 || s.frozen > 0) return;
    // Gesetz 3 (Begleitschiffe): nie quer über Freunde feuern
    if (e.fleetId && !this.fireLineClear(s, target)) { this.fleetStats.holdFire++; return; }
    // Vorhalt ohne Vektor: das Ziel läuft, während die Kugel fliegt
    const lt = dist / BALL_SPEED;
    const range = Math.hypot(target.x + Math.sin(target.heading) * target.speed * lt - s.x, target.z + Math.cos(target.heading) * target.speed * lt - s.z);
    const cal = aiCannon(e.level, e.role === 'legende');
    this.broadside(s, side, range, dmgOverride ?? cal.dmg, e.role === 'legende' && Math.random() < 0.3 ? 'brand' : 'kugel');
    const reload = cal.reload * s.reloadScale;
    if (side > 0) s.reloadL = reload; else s.reloadR = reload;
  }

  /**
   * Ein Flottenschiff des Spielers: ankern, wenn das Flaggschiff festgemacht hat; sonst je Befehl – `hold` Formation und Selbstverteidigung, `attack` Gegner in Reichweite
   * angreifen (Breitseite, ab Rumpf-Stufe 4 Rammsporn), `rally` mit allem Tuch zurück auf den Platz, ohne zu feuern. Nachzügler weit hinten werden auf ihren Platz gesetzt.
   */
  private aiFleet(e: EnemyShip, nav: AiNavState, dt: number): number {
    const s = e.ship, p = this.player!;
    const self = this.steerSelf, tgt = this.steerTgt, cmd = this.steerCmd, goal = this.steerGoal;
    // Gesetz 5: wer kampfunfähig ist, zieht sich zurück (ohne zu feuern) und verlässt nach einigen Sekunden die Szene
    if (s.disabled || s.hull <= 0) this.retreatFleet(e);
    if (e.retreatT !== undefined) {
      e.retreatT -= dt;
      s.speedCap = 0;
      e.state = 'flee';
      return 0;
    }
    const spec = this.escortSpecs.find((r) => r.id === e.fleetId);
    const slot = spec ? spec.slot : 0;
    // Platz in der Formation; in einer engen Kurve fällt die Innenseite in die Kiellinie zurück (mit vollem Abstand hinter dem Schiff, das dort schon fährt)
    // Rümpfe aller Plätze (Gesetz 2 auch zwischen den Begleitern; Rückfall hinter das Schiff, das in der Kurve vorn in der Kiellinie fährt)
    const line = this.slotLine;
    for (let k = 0; k < 3; k++) { const r = this.escortSpecs.find((x) => x.slot === k); line[k] = r ? SHIP_CLASSES[r.cls] : null; }
    formationPoint(this.fleetForm, slot, this.flagPose(p), s.cls, goal, this.flagMo, line, this.slotOff);
    const gx = goal.x, gz = goal.z;
    s.speedCap = null;
    if (Math.hypot(p.x - s.x, p.z - s.z) > FLEET_RECALL_DIST && this.freeWater(gx, gz, s.cls.W, 20)) { s.place(gx, gz, p.heading); s.speed = p.speed; }
    this.fillSteerSelf(e, self);
    if (this.fleetAnchored) {
      this.steering.anchor(nav, self, gx, gz, FLEET_ANCHOR_CLEAR, dt, cmd);
      s.aiSail = cmd.sail;
      if (cmd.hold) { s.speedCap = 0; if (s.speed < 0.6) s.speed = 0; }
      e.state = 'patrol';
      return cmd.turn;
    }
    nav.anchorSet = false;
    const stance = this.fleetStance;
    const foe = stance === 'rueckzug' ? null : this.fleetFoe(e, p, stance);
    const tier = Math.max(0, SHIP_CLASSES.indexOf(s.cls));
    const hunt = stance === 'aggressiv' || stance === 'fokus';
    if (foe && hunt) {
      const fd = Math.hypot(foe.x - s.x, foe.z - s.z);
      if (this.flankRun(e, nav, foe, p, slot, dt)) {
        // auf dem Weg zur Gegenseite: Breitseite im Vorbeifahren, wenn die Seite gerade zeigt
        e.state = 'engage';
        this.duelFire(e, foe, fd, tier, this.fleetDamage(e));
        return cmd.turn;
      }
      this.fillSteerTarget(foe, tgt);
      this.stagger(nav, s);
      this.steering.fight(nav, self, tgt, dt, cmd);
      s.aiSail = cmd.sail;
      e.state = cmd.state === 'DISENGAGE' ? 'flee' : 'engage';
      if (cmd.state !== 'DISENGAGE') this.duelFire(e, foe, cmd.dist, tier, this.fleetDamage(e));
      return cmd.turn;
    }
    const fort = !foe && hunt ? this.siegeTargetOf(s, p, STANCE_RANGE[stance].leash) : null;
    if (fort) {
      // 6.0: kein Schiff mehr im Weg – die Begleiter nehmen die Küstenbatterien unter Feuer (ein stehendes Ziel: umkreisen, Seite zeigen, Salve)
      tgt.id = fort.id; tgt.x = fort.x; tgt.z = fort.z; tgt.heading = 0; tgt.speed = 0; tgt.L = 14; tgt.W = 14; tgt.mass = 1e9; tgt.disabled = false;
      self.canRam = false;
      this.stagger(nav, s);
      this.steering.fight(nav, self, tgt, dt, cmd);
      s.aiSail = cmd.sail;
      e.state = 'engage';
      if (cmd.state !== 'DISENGAGE') this.siegeFire(e, fort, cmd.dist, tier);
      return cmd.turn;
    }
    const ef = this.escortFlag;
    ef.heading = p.heading; ef.speed = p.speed; ef.yawRate = this.flagMo.yawRate; ef.side = this.slotOff.side;
    this.steering.escort(nav, self, gx, gz, ef, stance === 'rueckzug', dt, cmd);
    s.aiSail = cmd.sail;
    // Steht das Flaggschiff, steht die Flotte auf ihren Plätzen (Tempo 0)
    if (cmd.hold) { s.speedCap = 0; if (s.speed < 0.6) s.speed = 0; }
    e.state = 'patrol';
    if (foe) this.duelFire(e, foe, Math.hypot(foe.x - s.x, foe.z - s.z), tier, this.fleetDamage(e));
    return cmd.turn;
  }

  // ---------- 4.9: geteilte Gegner (MMO) ----------

  /**
   * Kopie eines geteilten Gegners über die Warteschlange bauen (Bild für Bild wie jedes neue Schiff). Sie fährt nach dem Schnappschuss, hat
   * keine KI und zählt als Gegner in der Nähe (dann erzeugt dieser Client keine weiteren Schiffe dazu).
   */
  /**
   * 4.91: Zielschiff der Klassen-Vorschau in Teilschritten (Texturen unsichtbar Bild für Bild): liegt still, schießt nie, zählt nie als
   * Abschuss (`stage`), ist immer treffbar (`showcase`).
   */
  /** 4.91: passives Zielschiff der Klassen-Vorschau auf See (Bühne: keine KI, kein Abschuss) */
  queueShowcase(x: number, z: number, heading: number, tier: number, power: FactionId, name: string, done: (e: EnemyShip) => void) {
    const self = this;
    function* steps(): Generator<SpawnYield, EnemyShip | null> {
      const t = Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier));
      const ship = yield* Ship.buildSteps(self.scene, t, factionShipLook(power), power === 'marine' ? 'marine' : 'pirat', 0, false, aiEvolution('patrouille', 3));
      yield* self.uploadSteps(ship);
      ship.x = x; ship.z = z; ship.heading = heading;
      ship.prev = { x, z, heading };
      ship.speed = 0;
      ship.canDisable = false;
      // 4.92: Stufe 12 = Gefahrenstufe 3 – Klingen-Ultimates zerteilen das Zielschiff wie im Spiel (Stufe 30 lag in Stufe 5: nie zerteilt)
      const e: EnemyShip = { ship, role: 'patrouille', level: SHOWCASE_LEVEL, state: 'patrol', wander: { x, z }, aiT: 0, name, power, stage: true, showcase: true, provoked: true };
      self.enemies.push(e);
      return e;
    }
    this.spawnJobs.push({ it: steps(), done, hunter: false });
  }

  queueMirror(link: SharedLink, tier: number, look: ShipLook, evo: ShipEvolution, name: string, role: NavalRole, level: number, x: number, z: number, heading: number, hull: number, maxHull: number, done: (e: EnemyShip) => void) {
    const self = this;
    function* steps(): Generator<SpawnYield, EnemyShip | null> {
      const t = Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier));
      const extra = Math.max(0, Math.round(maxHull - SHIP_CLASSES[t].hp));
      const ship = yield* Ship.buildSteps(self.scene, t, look, look.power === 'marine' ? 'marine' : 'pirat', extra, false, evo);
      yield* self.uploadSteps(ship);
      ship.x = x; ship.z = z; ship.heading = heading;
      ship.prev = { x, z, heading };
      ship.maxHull = Math.max(1, maxHull);
      ship.hull = Math.max(1, Math.min(ship.maxHull, hull));
      const power = (look.power ?? undefined) as FactionId | undefined;
      const e: EnemyShip = { ship, role, level, state: 'patrol', wander: { x, z }, aiT: 0, name, power, provoked: true, shared: link };
      self.enemies.push(e);
      return e;
    }
    this.spawnJobs.push({ it: steps(), done, hunter: false });
  }

  /** Treffer eines Mitspielers auf einen eigenen geteilten Gegner verrechnen (zählt wie ein Treffer des Spielers: Enterphase, Gnadenstoß) */
  applyNetHit(e: EnemyShip, base: number, ammo: AmmoId, zone: 'hull' | 'sail', pen: number): number {
    const s = e.ship;
    if (!s.alive || s.sinking > 0) return 0;
    e.provoked = true;
    e.lastPlayerHit = this.clock;
    if (e.state !== 'engage' && e.role !== 'haendler') e.state = 'engage';
    const wasDisabled = s.disabled;
    const dmg = s.damage(base, ammo, null, zone, pen);
    const p = new Vector3(s.x, s.model.deckY + 1.5, s.z);
    if (dmg > 0) {
      this.overlay.number(p.clone().setY(p.y + 1.5), dmg, 'hull');
      this.fx.hit(p, 'heavy', ammo === 'brand' ? '#FF7A2A' : '#FFD08A');
    }
    if (!wasDisabled && s.disabled) this.onDisabled(e, true);
    if (!s.alive) this.sink(s);
    return dmg;
  }

  /** 4.9: schwebende Schadenszahl über einem Schiff (Treffer eines Mitspielers auf einen geteilten Gegner) */
  showNumber(x: number, y: number, z: number, n: number) { this.overlay.number(new Vector3(x, y, z), n, 'hull'); }

  /** Kopie versenken (nur Darstellung: Wrack, Rauch, Gischt; keine Beute) */
  sinkMirror(e: EnemyShip) {
    const s = e.ship;
    if (s.sinking > 0) return;
    s.hull = 0;
    this.sink(s);
  }

  /** Kopie zeigt die Enterphase (Masten knicken, Segel weg, Brand) */
  disableMirror(e: EnemyShip) {
    const s = e.ship;
    if (s.disabled || s.sinking > 0) return;
    s.enterPhase();
    this.onDisabled(e, false);
  }

  /** Einschlag einer Darstellungs-Kugel: Krachen, Funken, Splitter, Rauch (ohne Zahl, ohne Schaden) */
  private fakeImpact(s: Ship, b: Ball, sailHit: boolean) {
    const p = b.mesh.position;
    audio.play('crack', 0.8, p);
    const h = Math.hypot(b.vel.x, b.vel.z) || 1;
    if (sailHit) battleFx().sailHit(p.x, p.y, p.z, b.vel.x / h, b.vel.z / h, s.look.sail, b.ammo === 'brand');
    else battleFx().hullHit(p.x, p.y, p.z, b.vel.x / h, b.vel.z / h, s.look.hull, b.ammo === 'brand');
  }

  // ---------- Schleife ----------

  update(dt: number, active: boolean) {
    const p = this.player;
    this.trainCd -= dt;
    if (p && active) {
      // Begegnungen statt Dauerbeschuss: nach einem Gefecht kehrt erst Ruhe ein, neue Schiffe kommen vom Horizont
      const fighting = this.enemies.some((e) => !e.companion && !e.battle && e.ship.alive && !e.ship.sinking && e.state === 'engage' && e.role !== 'haendler');
      if (!fighting) this.spawnT -= dt;
      else this.spawnT = Math.max(this.spawnT, 20 + Math.random() * 10);
      const zone = this.zoneLevel(p.x, p.z);
      // nur Schiffe in der Nähe zählen (vorbeigesegelte nicht), Händler halb
      const present = this.enemies.reduce((n, e) => n + (!e.companion && !e.battle && !e.hunter && !e.ev?.owner && e.ship.alive && !e.legendId && !e.station && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) < 650 ? (e.role === 'haendler' ? 0.5 : 1) : 0), 0);
      const cap = zone <= 2 ? 2 : zone <= 6 ? 3 : 4;
      if (!this.raidMode && !this.quiet && this.spawnT <= 0 && present < cap) {
        this.spawnT = (zone <= 2 ? 30 : 25) + Math.random() * 30;
        if (this.pendingSpawns < 2) this.queueEnemy(p.x, p.z);
      }
      this.pumpSpawns();
      this.ensureFleet();
      if (!this.raidMode && !this.quiet) { this.ensureBorderPatrols(dt); this.updateHunters(dt); }
    }
    this.updateBattles(dt, !!p && active);
    for (const e of this.enemies) {
      if (!e.armed) this.arm(e);
      // Wer lange ohne Spieler brennt (kein Kommandoschiff), geht nach 150 s weit weg vom Spieler von selbst unter
      if (e.ship.disabled && !e.ship.noKill && !e.boarded && e.ship.disabledFor > 150 && e.ship.sinking <= 0 && (!p || Math.hypot(e.ship.x - p.x, e.ship.z - p.z) > 350)) { e.ship.hull = 0; this.sink(e.ship); }
    }
    this.registerObstacles();
    this.updateFlagMotion(dt);
    for (const e of this.enemies) this.ai(e, dt);
    this.tickAiBoard(dt);
    for (const e of this.enemies) this.damageFx(e.ship, dt);
    if (p) this.damageFx(p, dt);
    // Weit entfernte entfernen, gesunkene aufräumen
    // Schiffe der Welt-Ereignisse und Konvois baut die Seewelt selbst ab (sie werden wieder zu Daten), hier nur, wenn sie gesunken sind
    // 4.7D: Bühnen-Schiffe einer Inszenierung (Prolog-Flotten vor Grünmarkt, kilometerweit vom eigenen Schiff) baut ihre Regie selbst ab
    const gone = (e: EnemyShip) => (!!e.routed && (e.routed.t > 150 || (!!p && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) > 1000))) || (e.retreatT !== undefined && e.retreatT <= 0) || (e.ship.sinking > 9 && !e.stage) || (!!p && !e.companion && !e.raid && !e.ev?.owner && !e.stage && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) > (e.battle ? 1900 : e.state === 'engage' || e.legendId ? 1200 : 900));
    keepIf(this.enemies, (e) => {
      if (!gone(e)) return true;
      e.ship.dispose();
      this.overlay.setBar(e, null, -1, false, null);
      return false;
    });
    if (p && active) { this.updateRamming(); this.updateSwivels(dt); }
    this.updateBalls(dt);
    this.updateCrates(dt);
    this.updateShots(dt);
    this.stepTimers(dt);
  }

  // ---------- Rammsporn und Deck-Drehbassen (Schiffs-Evolution, naval/ramming.ts) ----------

  private ramCd = new Map<string, number>();
  private swivelCd = new Map<string, number>();
  /** Zielzustand der Drehbassen je Schiff: Ziel, Zeitpunkt des Schusses, bis wann sie noch auf das Ziel zeigen */
  private swivelAim = new Map<string, { t: Ship; fireAt: number; until: number; fired: boolean }>();

  private kin(s: Ship): Kin { return { x: s.x, z: s.z, heading: s.heading, course: s.course, speed: s.speed, L: s.cls.L, W: s.cls.W }; }
  /** Schiff, das den Spieler angreifen darf: im Gefecht, Jäger, gereizt oder Raid-Wache (friedliche Schiffe rammen und beschießen nie von selbst) */
  private hostileAI(e: EnemyShip) { return !e.routed && !e.dormant && (e.state === 'engage' || !!e.hunter || !!e.provoked || !!e.raid); }

  /** Der Spieler hat ein Schiff gerammt oder mit Drehbassen beschossen: Marine und Mächte werden feindlich (wie bei Kanonenschüssen) */
  private provokeBy(s: Ship, how: string) {
    const en = this.enemies.find((o) => o.ship === s);
    if (!en || this.isTeamShip(en)) return;
    if (en.power === 'marine' && !en.provoked) { en.provoked = true; if (!en.companion) this.hooks.message(`${how} ein Schiff der Marine – sie wird dich jagen!`); }
    else if (en.power && !en.provoked && !en.companion) en.provoked = true;
    en.lastPlayerHit = this.clock;
    if (en.ev) { en.provoked = true; this.onEventHit(en); }
  }

  /** Folgen eines Treffers ohne Kugel: Untergang oder Enterphase auslösen */
  private afterHit(s: Ship, wasDisabled: boolean, byPlayer: boolean) {
    if (!s.alive) { this.sink(s); return; }
    const en = this.enemies.find((o) => o.ship === s);
    if (en && !wasDisabled && s.disabled) this.onDisabled(en, byPlayer);
  }

  /**
   * Rammen: Freunde (Spieler, Begleiter) gegen Gegner und kampfbereite Gegner gegen Freunde. Der Bug-Kegel prüft `ramContact`; Schaden und Eigenschaden
   * rechnet `ramDamage` (Rumpf-Stufe ≥ 4 = Rammsporn: voller Schaden, nur 30 % Eigenschaden gegenüber einem Schiff ohne Sporn, Stufe 5 panzerbrechend).
   */
  private updateRamming() {
    const p = this.player;
    if (!p) return;
    const live = (s: Ship) => s.alive && s.sinking <= 0 && !s.moored;
    const friends: Ship[] = [p, ...this.enemies.filter((e) => (e.companion || e.helper) && live(e.ship)).map((e) => e.ship)].filter(live);
    const foes = this.enemies.filter((e) => !e.companion && !e.helper && !e.battle && !e.boarded && live(e.ship));
    for (const f of friends) for (const e of foes) {
      // 4.6J: verbündete Mächte werden nicht gerammt (Treffer-Prüfung); sie berühren sich nur über die normale Kollision
      if (f === p && !this.playerMayHarm(e)) continue;
      this.tryRam(f, e.ship);
      if (this.hostileAI(e) && !e.ship.disabled) this.tryRam(e.ship, f);
    }
    // KI gegen KI: ein Schiff einer Seeschlacht im Rammangriff (Rumpf-Stufe ≥ 4, `RAM_CHARGE`) stößt sein Kampfziel; beide Rümpfe nehmen Schaden und prallen ab (Gegenstoß)
    for (const e of this.enemies) {
      if (!e.battle || !live(e.ship) || e.nav?.aiState !== 'RAM_CHARGE') continue;
      const foe = this.battleFoe(e);
      if (foe && live(foe) && aiMayRam({ aiState: e.nav.aiState, hullTier: e.ship.evo.hullTier, disabled: e.ship.disabled }, foe)) this.tryRam(e.ship, foe);
    }
    // Pausen vergangener Paare aufräumen
    if (this.ramCd.size > 64) for (const [k, t] of this.ramCd) if (t < this.clock) this.ramCd.delete(k);
  }

  private tryRam(a: Ship, b: Ship) {
    if (a.speed < RAM.minSpeed * 0.5 && b.speed < RAM.minSpeed * 0.5) return;
    if (Math.hypot(a.x - b.x, a.z - b.z) > (a.cls.L + b.cls.L) * 0.6) return;
    const key = `${a.entityId}>${b.entityId}`;
    if ((this.ramCd.get(key) ?? -1) > this.clock) return;
    const c = ramContact(this.kin(a), this.kin(b));
    if (!c.hit) return;
    this.ramCd.set(key, this.clock + RAM.cooldown);
    a.noteAttack();
    const d = ramDamage(c.relSpeed, a.maxHull, a.evo.hullTier);
    const fx = Math.sin(a.heading), fz = Math.cos(a.heading), tfx = Math.sin(b.heading), tfz = Math.cos(b.heading);
    const ex = c.x - b.x, ez = c.z - b.z;
    const local = new Vector3(ex * tfz - ez * tfx, 0, ex * tfx + ez * tfz);
    const wasB = b.disabled, wasA = a.disabled;
    const byPlayer = a === this.player;
    const dealt = b.ramHit(b === this.player ? this.bossCap(a, d.target) : d.target, d.pen, local);
    const rammer = this.enemies.find((o) => o.ship === a);
    if (rammer?.nav) noteRam(rammer.nav);
    const self = a.ramHit(d.self, null, new Vector3(0, 0, a.cls.L * 0.5));
    a.speed *= RAM.rammerSlow;
    b.speed *= RAM.targetSlow;
    // Abprall: Hüllen auseinanderschieben und das Zielschiff seitlich wegdrücken, der Rammer federt zurück (Massen = Rumpfpunkte)
    const imp = ramImpulse(c, a.maxHull, b.maxHull);
    a.x += imp.sepA.x; a.z += imp.sepA.z; b.x += imp.sepB.x; b.z += imp.sepB.z;
    a.shoveX += imp.shoveA.x; a.shoveZ += imp.shoveA.z; b.shoveX += imp.shoveB.x; b.shoveZ += imp.shoveB.z;
    // 6.0: berstende Planken an der Bruchstelle, das Wasser schießt zwischen den Rümpfen hoch
    battleFx().hullHit(c.x, 1.4, c.z, fx, fz, b.look.hull, false, d.ram ? 1.5 : 1);
    this.debris?.splinters(c.x, 1.3, c.z, fx, fz, d.ram ? 12 : 4, b.look.hull, 0.4);
    battleFx().waterColumn(c.x, c.z, d.ram ? 0.55 : 0.35);
    audio.play('crack', 1, { x: c.x, z: c.z });
    if (a === this.player || b === this.player) {
      this.hooks.shake(d.ram && byPlayer ? 0.75 : 0.55);
      // Stoß in Fahrtrichtung des Rammers: der Rammer ruckt nach vorn, der Gerammte wird weggestoßen
      this.hooks.kick?.(fx, fz, d.ram ? 1.25 : 0.8);
      this.hooks.hitstop(0.07);
      if (b === this.player || (a === this.player && self > 0)) this.overlay.hurt();
      if (dealt > 0) this.overlay.number(new Vector3(c.x, 3, c.z), Math.round(dealt), b === this.player ? 'hurt' : 'hull');
      if (self > 0) this.overlay.number(new Vector3(a.x, 3.6, a.z), Math.round(self), a === this.player ? 'hurt' : 'hull');
      if (byPlayer) this.hooks.message(d.ram ? `Rammstoß! ${Math.round(dealt)} Rumpfschaden, dein Rammsporn hält.` : `Zusammenstoß! Ohne Rammsporn leidet dein Schiff selbst (${Math.round(self)} Rumpfschaden).`);
    }
    if (byPlayer) { this.provokeBy(b, 'Du hast gerammt:'); this.noteBattleHit(b, dealt); }
    this.afterHit(b, wasB, byPlayer);
    this.afterHit(a, wasA, false);
  }

  /**
   * Deck-Drehbassen (Kanonen-Stufe ≥ 4): feuern von selbst Kartätschen auf feindliche Schiffe im Umkreis von 45 m (Crew, etwas Tuch, wenig Rumpf),
   * mit eigener Pause je Schiff. Friedliche und kampfunfähige Schiffe sowie geenterte werden verschont.
   */
  private updateSwivels(dt: number) {
    const p = this.player;
    if (!p) return;
    if (this.swivelAim.size > 64) for (const [k, v] of this.swivelAim) if (v.until < this.clock) this.swivelAim.delete(k);
    const live = (s: Ship) => s.alive && s.sinking <= 0 && !s.moored;
    type Shooter = { ship: Ship; e: EnemyShip | null };
    const shooters: Shooter[] = [];
    if (live(p) && !p.disabled) shooters.push({ ship: p, e: null });
    for (const e of this.enemies) if (live(e.ship) && !e.ship.disabled && !e.boarded) shooters.push({ ship: e.ship, e });
    for (const sh of shooters) {
      const s = sh.ship;
      if (!hasSwivels(s.evo.cannonTier)) continue;
      // Zielen in jedem Bild: auf das letzte Ziel, solange es gilt, sonst zurück in die Ruhestellung; der Schuss fällt, sobald die Rohre schwenken konnten
      const st = this.swivelAim.get(s.entityId);
      const tgt = st && st.until > this.clock && st.t.alive && st.t.sinking <= 0 ? st.t : null;
      this.aimSwivels(s, tgt, dt);
      if (st && !st.fired && tgt) {
        if (this.clock >= st.fireAt) { st.fired = true; this.fireSwivels(s, tgt, sh.e, p); }
        continue;
      }
      const friend = sh.e === null || sh.e.companion || sh.e.helper;
      if (!friend && !this.hostileAI(sh.e!)) continue;
      if ((this.swivelCd.get(s.entityId) ?? 0) > this.clock) continue;
      const foeShips: Ship[] = friend
        ? this.enemies.filter((o) => !o.companion && !o.helper && !o.battle && !o.boarded && live(o.ship) && !o.ship.disabled && this.hostileAI(o)).map((o) => o.ship)
        : [p, ...this.enemies.filter((o) => (o.companion || o.helper) && live(o.ship)).map((o) => o.ship)].filter((x) => live(x));
      const k = swivelTarget({ x: s.x, z: s.z, L: s.cls.L }, foeShips.map((t) => ({ x: t.x, z: t.z, L: t.cls.L })));
      if (k < 0) continue;
      this.swivelCd.set(s.entityId, this.clock + swivelCooldown(s.evo.cannonTier) * (0.9 + Math.random() * 0.2));
      // Ziel merken: die Drehbassen schwenken sofort, der Schuss fällt nach `SWIVEL_AIM_T` Sekunden (die Pause läuft ab jetzt)
      this.swivelAim.set(s.entityId, { t: foeShips[k], fireAt: this.clock + SWIVEL_AIM_T, until: this.clock + SWIVEL_HOLD_T, fired: false });
    }
  }

  /** Schwenkt die Drehbassen eines Schiffs auf das Ziel (nur Rohre an der Zielseite) oder zurück nach außen; setzt nur Drehwinkel, nichts wird neu angelegt */
  private aimSwivels(s: Ship, t: Ship | null, dt: number) {
    const ms = s.model.swivels;
    if (!ms.length) return;
    let lx = 0, lz = 0;
    if (t) {
      // Ziel im Schiffskoordinatensystem (+x = Backbord, +z = voraus)
      const dx = t.x - s.x, dz = t.z - s.z, c = Math.cos(s.heading), sn = Math.sin(s.heading);
      lx = dx * c - dz * sn; lz = dx * sn + dz * c;
    }
    const k = 1 - Math.exp(-9 * dt);
    for (const m of ms) {
      let want = 0;
      if (t && m.side * lx > 0) want = Math.max(-1.25, Math.min(1.25, Math.atan2(-m.side * (lz - m.z), m.side * (lx - m.x))));
      const r = m.mount.rotation;
      r.y += (want - r.y) * k;
      m.aim = r.y;
    }
  }

  /** Mündung einer Drehbasse in Weltkoordinaten (mit dem aktuellen Halterwinkel) */
  private swivelMuzzle(s: Ship, m: SwivelMount, out: Vector3): Vector3 {
    out.copy(m.muzzle).applyAxisAngle(AXIS_UP, m.mount.rotation.y).add(m.mount.position);
    return s.model.group.localToWorld(out);
  }

  /** Der Schuss: Schaden auf das Ziel (Kartätsche auf Rumpf), Mündungsfeuer, Pulverdampf und Leuchtspuren, Meldungen und Folgen */
  private fireSwivels(s: Ship, t: Ship, e: EnemyShip | null, p: Ship) {
    s.noteAttack();
    const dx = t.x - s.x, dz = t.z - s.z, dl = Math.hypot(dx, dz) || 1;
    const base = swivelDamage(e && !e.companion ? aiCannon(e.level).dmg : this.canDmg * (e ? 0.6 : 1));
    const local = new Vector3((Math.random() - 0.5) * t.cls.W * 0.8, 0, (Math.random() - 0.5) * t.cls.L * 0.6);
    const wasT = t.disabled;
    const dealt = t.damage(t === p ? this.bossCap(s, base) : base, 'kartaetsche', local, 'hull', SWIVEL.pen);
    this.swivelFx(s, t, dx / dl, dz / dl);
    audio.play('crack', 0.45, { x: s.x, z: s.z });
    if (s === p || t === p) {
      if (dealt > 0) this.overlay.number(new Vector3(t.x, 3.2, t.z), Math.round(dealt), t === p ? 'hurt' : 'hull');
      if (t === p) this.overlay.hurt();
    }
    if (s === p) { this.provokeBy(t, 'Deine Drehbassen haben auf'); this.noteBattleHit(t, dealt); }
    this.afterHit(t, wasT, s === p);
  }

  /** Darstellung eines Drehbassen-Schusses: jede Drehbasse an der Zielseite blitzt, qualmt und schickt eine Reihe glühender Kartätschenkugeln zum Ziel */
  private swivelFx(s: Ship, t: Ship, nx: number, nz: number) {
    const pl = this.player;
    const far = !!pl && s !== pl && t !== pl && Math.hypot(s.x - pl.x, s.z - pl.z) > FAR_FX;
    const lx = nx * Math.cos(s.heading) - nz * Math.sin(s.heading);       // Zielseite im Schiffssystem
    let n = 0;
    for (const m of s.model.swivels) {
      if (m.side * lx <= 0) continue;
      const w = this.swivelMuzzle(s, m, _mz);
      n++;
      const ox = t.x - w.x, oz = t.z - w.z, ol = Math.hypot(ox, oz) || 1, ux = ox / ol, uz = oz / ol;
      if (far && n > 1) continue;
      battleFx().muzzle(w.x, w.y, w.z, ux, uz, 0.45, s === pl);
      if (far) continue;
      // Leuchtspur: fünf schnelle Funken entlang der Schusslinie bis kurz vor die Bordwand des Ziels, nach hinten breiter (Kartätschenstreuung)
      const reach = Math.max(2, Math.min(SWIVEL.range, ol - t.cls.W * 0.45));
      for (let i = 0; i < 5; i++) {
        const d = reach * (i + 0.5) / 5;
        this.sparks.emit(1, w.x + ux * d, w.y, w.z + uz * d, { speed: 0, up: 0, life: 0.2, color: SWIVEL_TRACER, gravity: 0, spread: 0.1 + d * 0.035, size: 0.55, vx: ux * 70, vz: uz * 70 });
      }
    }
    if (n === 0 && !far) {
      // ohne sichtbare Rohre (Sicherheitsnetz): wie bisher aus Schiffsmitte in Zielrichtung
      const mx = s.x + nx * s.cls.W * 0.4, mz = s.z + nz * s.cls.W * 0.4;
      battleFx().muzzle(mx, 2.2, mz, nx, nz, 0.45, s === pl);
    }
  }

  /** Rauch und Glut über beschädigten, brennenden und sinkenden Schiffen – von weitem sichtbar */
  private damageFx(s: Ship, dt: number) {
    if (!this.smoke || (!s.alive && s.sinking <= 0) || s.sinking > 9) return;
    const frac = s.maxHull > 0 ? s.hull / s.maxHull : 0;
    const deck = s.model.group.position.y + s.model.deckY;
    if (s.sinking > 0) { battleFx().sinking(s, dt, s.sinking); return; }
    if (s.disabled) {
      // Enterphase: das ganze Deck brennt – Flammen an festen Brandherden, dicker schwarzer Qualm, Funkenflug (6.0: `vfx/battleFx.ts`)
      battleFx().burning(s, dt, 1);
      if (s.crashed) {
        s.crashed = false;
        this.debris?.splinters(s.x, deck + 1, s.z, 0, 1, 20, s.look.hull, 0.4);
        const side = s.cls.W * 0.7;
        battleFx().waterColumn(s.x + Math.cos(s.heading) * side, s.z - Math.sin(s.heading) * side, 0.6);
        audio.play('crack', 0.9, s);
      }
      return;
    }
    // offenes Feuer brennt an mehreren Herden; schwere Schäden (unter 30 %) schwelen mit einer Flamme, leichtere rauchen nur – je schlimmer, desto dichter
    if (s.fire > 0) battleFx().burning(s, dt, 0.7);
    else if (frac < 0.3) battleFx().burning(s, dt, 0.32);
    else if (frac < 0.55) battleFx().smoulder(s, dt, (0.55 - frac) / 0.25);
  }

  /** Leuchtende Welle vom eigenen Schiff zum Ziel, mit Gischt am Einschlag */
  private seaWave(t: Ship, color: string, big = false) {
    const p = this.player;
    if (!p) return;
    seaRush(palOfHex(color), p.x, p.z, t.x, t.z, big);
    this.spray.emit(big ? 70 : 35, t.x, 1, t.z, { speed: big ? 9 : 6, up: big ? 12 : 8, life: 1.4, color: new Color(color).lerp(new Color(1, 1, 1), 0.5), spread: t.cls.W });
  }

  // ---------- KI-Lenkung (naval/shipSteering.ts) ----------

  /** Arbeitsobjekte der Lenkung: nichts davon wird je Bild neu angelegt */
  private readonly steerSelf = newSteerSelf();
  private readonly steerTgt = newSteerTarget();
  private readonly steerCmd = newSteerCommand();
  private readonly steerGoal = { x: 0, z: 0 };

  /** Das lenkende Schiff für die Lenkung beschreiben (Zahlen aus Schiff, Ausbaustufen und Segelzustand) */
  private fillSteerSelf(e: EnemyShip, o: SteerSelf, flee = false, ramOk = !e.battle && !e.training) {
    const s = e.ship;
    o.id = s.entityId; o.x = s.x; o.z = s.z; o.heading = s.heading; o.speed = s.speed;
    o.L = s.cls.L; o.W = s.cls.W; o.classTier = Math.max(0, SHIP_CLASSES.indexOf(s.cls)); o.mass = s.maxHull;
    o.hullFrac = s.maxHull > 0 ? s.hull / s.maxHull : 0; o.sailFrac = s.sail; o.hullTier = s.evo.hullTier;
    o.turnMult = s.turnMult; o.turnK = s.evoS.turnK; o.perfTurn = s.perf.turn;
    o.vFull = s.cls.spd * SEA_SPEED * s.evoS.speedK * s.perf.speed;
    o.upwindK = s.evoS.upwindK; o.speedCap = s.speedCap ?? 99;
    o.reloadL = s.reloadL; o.reloadR = s.reloadR;
    // Wer nie flieht: Legenden, Wachschiffe und Rückeroberungsflotten, Begleiter, Geisterschiffe, das Übungsschiff der Einführung
    o.brave = e.role === 'legende' || !!e.raid || (!!e.companion && !e.fleetId) || !!e.ghost || !!e.training;
    // Rammstöße wertet `updateRamming` aus: Spieler gegen Feinde, Begleiter und Helfer gegen Feinde und – seit 4.3.1 – die Schiffe einer Seeschlacht gegeneinander
    // (Ziel = anderes Schlachtschiff). Zielt ein Schlachtschiff auf den Spieler, gilt der Stoß nicht: dort fehlt die Auswertung
    o.canRam = ramOk;
    o.flee = flee;
  }

  private fillSteerTarget(t: Ship, o: SteerTarget) {
    o.id = t.entityId; o.x = t.x; o.z = t.z; o.heading = t.heading; o.speed = t.speed;
    o.L = t.cls.L; o.W = t.cls.W; o.mass = t.maxHull; o.disabled = t.disabled;
  }

  /** Befehl der Lenkung umsetzen: stufenloses Segel, Zustand für den Rest des Spiels; liefert das Ruder */
  private applyCmd(e: EnemyShip, cmd: SteerCommand, setState = true): number {
    e.ship.aiSail = cmd.sail;
    if (setState) e.state = cmd.state === 'TRANSIT' ? 'patrol' : cmd.state === 'DISENGAGE' ? 'flee' : 'engage';
    return cmd.turn;
  }

  /** Ein Gefecht beginnt: die Seiten laden unterschiedlich weit nach, damit nicht alle Schiffe gleichzeitig feuern */
  private stagger(nav: AiNavState, s: Ship) {
    if (nav.aiState !== 'TRANSIT') return;
    const w = Math.random() * 2;
    if (s.reloadL < w) s.reloadL = w;
    if (s.reloadR < w) s.reloadR = w;
  }

  /** Neuer Weg für Streifen und Händler: auf freier Strecke (Küsten, Stege, Mauern, Weltrand), sonst gedreht; setzt den Fortschritt zurück */
  private setWander(e: EnemyShip, nav: AiNavState, self: SteerSelf, x: number, z: number) {
    this.steering.reachableGoal(self, x, z, this.steerGoal);
    e.wander.x = this.steerGoal.x; e.wander.z = this.steerGoal.z;
    resetGoal(nav);
  }

  /** Alle Schiffe außer den Flottenschiffen des Spielers: Streifen, Händler, Feinde, Seeschlachten und Söldner-Begleiter. Liefert das Ruder. */
  private aiGeneral(e: EnemyShip, nav: AiNavState, dt: number): number {
    const s = e.ship;
    const p = this.player;
    const self = this.steerSelf, tgt = this.steerTgt, cmd = this.steerCmd;
    let turn = 0;
    if (e.dormant) {
      // 6.0: Wachschiff vor Anker – kein Tuch, der Bug schwoit langsam in den Wind
      if (e.provoked) e.dormant = false;
      else { s.ceasefire = Math.max(s.ceasefire, 0.5); s.aiSail = 0; s.speed *= Math.max(0, 1 - dt * 0.6); e.state = 'patrol'; return 0; }
    }
    if (e.routed) {
      // 6.0: gebrochene Blockade – mit allem Tuch hinaus aufs Meer, ohne zu feuern
      e.routed.t += dt;
      s.ceasefire = 99; s.speedCap = null;
      this.fillSteerSelf(e, self);
      this.steering.cruise(nav, self, e.routed.x, e.routed.z, 1, 60, null, dt, cmd);
      turn = this.applyCmd(e, cmd, false);
      e.state = 'flee';
      return turn;
    }
    // Ziel: Begleiter kämpfen gegen Feinde, Feinde gegen den Spieler (und Begleiter); Schiffe einer Seeschlacht gegeneinander
    let target: Ship | null = null;
    /** Schiff gegen Schiff (Seeschlacht, Marine-Hilfe): kämpft wie ein Begleiter gegen sein Ziel */
    let duel = false;
    if (e.battle) {
      const foe = this.battleFoe(e);
      const dp = p?.alive ? Math.hypot(p.x - s.x, p.z - s.z) : 9999;
      // wer vom Spieler beschossen wurde (oder ihm feindlich gesinnt ist), wendet sich ihm zu, sobald er nah ist
      if (p?.alive && dp < 220 && (e.provoked || (!!e.power && isHostile(this.standingOf(e.power))))) target = p;
      else if (foe) { target = foe; duel = true; }
    } else if (!e.companion && !e.raid && !e.hunter && !e.ev && p?.alive && ((e.power === 'marine' && this.marineService()) || this.isTeamShip(e)) && this.peaceful(e)) {
      // Dienststatus: die Marine hilft im Kampf gegen Schiffe, die den Spieler bedrohen; 4.7E: die Kriegsschiffe des eigenen Teams ebenso
      const foe = this.helperFoe(e, p);
      e.helper = !!foe;
      if (foe) { target = foe; duel = true; }
    } else if (e.companion) {
      let best = 260;
      for (const o of this.enemies) if (!o.companion && o.ship.alive && !o.ship.disabled && o.role !== 'haendler' && !(o.ev && this.peaceful(o))) { const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z); if (d < best) { best = d; target = o.ship; } }
    } else if (p?.alive && e.role !== 'haendler' && !this.peaceful(e)) target = p;
    // 4.9: geteilter Gegner – die Aggro-Tabelle des Shards bestimmt das Ziel (das Schiff eines Mitspielers statt der eigenen Spielfigur)
    const ag = e.shared?.owner ? e.shared.aggro : null;
    if (ag && ag.alive && !ag.sinking && (target === p || (!target && e.role !== 'haendler' && e.provoked))) target = ag;
    const dist = target ? Math.hypot(target.x - s.x, target.z - s.z) : 9999;

    if (e.companion && !target && p) {
      // In Formation hinter dem Spieler (der Platz liegt oft im Wendekreis: die Lenkung refft, statt zu kreisen)
      const fx = p.x - Math.sin(p.heading) * 35 + Math.cos(p.heading) * 18, fz = p.z - Math.cos(p.heading) * 35 - Math.sin(p.heading) * 18;
      this.fillSteerSelf(e, self);
      this.steering.cruise(nav, self, fx, fz, Math.hypot(fx - s.x, fz - s.z) > 30 ? 1 : 0.55, 12, p.entityId, dt, cmd);
      turn = this.applyCmd(e, cmd, false);
    } else if (e.role === 'haendler') {
      const threatened = !!p && (Math.hypot(p.x - s.x, p.z - s.z) < 120 || s.hull < s.maxHull);
      s.speedCap = 11 - Math.max(0, SHIP_CLASSES.indexOf(s.cls)) * 0.4;
      this.fillSteerSelf(e, self, threatened);
      if (threatened && p) {
        // Flucht: weg vom Spieler mit allem Tuch, mindestens 4 bis 6 s lang
        this.fillSteerTarget(p, tgt);
        this.steering.fight(nav, self, tgt, dt, cmd);
      } else {
        const ar = Math.max(30, arriveRadius(self));
        if (e.aiT <= 0 || nav.replan || Math.hypot(e.wander.x - s.x, e.wander.z - s.z) < ar) { e.aiT = 20; this.setWander(e, nav, self, s.x + (Math.random() - 0.5) * 600, s.z + (Math.random() - 0.5) * 600); }
        this.steering.cruise(nav, self, e.wander.x, e.wander.z, 0.55, ar, null, dt, cmd);
      }
      turn = this.applyCmd(e, cmd);
    } else if (target && !e.companion && !duel && dist < this.sight(e)) {
      turn = this.fightHostile(e, nav, target, dist, dt);
    } else if (target && (e.companion || duel) && dist < 420) {
      turn = this.fightDuel(e, nav, target, dist, dt);
    } else {
      if (!e.companion) s.speedCap = 10;
      this.fillSteerSelf(e, self);
      const ar = Math.max(40, arriveRadius(self));
      if (e.aiT <= 0 || nav.replan || Math.hypot(e.wander.x - s.x, e.wander.z - s.z) < ar) {
        e.aiT = 25;
        const st = e.station ? BORDER_FORTS.find((f) => f.id === e.station) : null;
        let wx: number, wz: number;
        if (st) {
          // Grenzstreife: auf der Grenzlinie hin und her, 200 bis 700 m beiderseits der Festung
          const a = (BORDERS[st.borderIndex].deg * Math.PI) / 180, t = st.radius + (Math.random() < 0.5 ? -1 : 1) * (200 + Math.random() * 500), off = (Math.random() - 0.5) * 120;
          wx = Math.sin(a) * t + Math.cos(a) * off; wz = Math.cos(a) * t - Math.sin(a) * off;
        } else if (e.raid && e.home) {
          // Wachschiff: kreuzt vor seiner Station
          const a = Math.random() * Math.PI * 2;
          wx = e.home.x + Math.cos(a) * 120; wz = e.home.z + Math.sin(a) * 120;
        } else {
          const a = Math.random() * Math.PI * 2;
          wx = s.x + Math.cos(a) * 400; wz = s.z + Math.sin(a) * 400;
        }
        this.setWander(e, nav, self, wx, wz);
      }
      this.steering.cruise(nav, self, e.wander.x, e.wander.z, 0.55, ar, null, dt, cmd);
      turn = this.applyCmd(e, cmd);
    }
    return turn;
  }

  // ---------- 6.0 · Ein Gegner will entern (Regeln: naval/aiBoarding.ts) ----------

  /** Laufender Enter-Versuch gegen das Schiff des Spielers: höchstens einer, danach haben alle Gegner Pause */
  aiBoard: AiBoardState | null = null;
  private aiBoardRest = 45;
  private aiBoardSeen = 0;
  private cutPresses = 0;
  /** Tastendruck „Taue kappen“: zählt im nächsten Logikschritt */
  cutRopes(): void { this.cutPresses++; }

  /** Wer überhaupt entern darf: Kriegsschiffe auf offener See – keine Händler, Legenden, Bosse, Wachschiffe, Geister, Mitspieler oder Schiffe einer Seeschlacht */
  private mayBoard(e: EnemyShip): boolean {
    return this.playerLevel >= 4 && !this.raidMode && e.role !== 'haendler' && e.role !== 'legende' && !e.companion && !e.raid && !e.training && !e.ghost && !e.peer && !e.shared
      && !e.battle && !e.showcase && !e.ev?.bossId && !e.boarded && !e.ship.disabled && !e.ship.noKill;
  }

  /** Längsseits gehen und Haken werfen. Liefert das Ruder, solange dieses Schiff es versucht, sonst null. */
  private boardRun(e: EnemyShip, nav: AiNavState, p: Ship, dt: number): number | null {
    let b = this.aiBoard;
    const s = e.ship;
    if (b && b.attackerId !== s.entityId) return null;
    const dx = s.x - p.x, dz = s.z - p.z, sh = Math.sin(p.heading), ch = Math.cos(p.heading);
    const lat = dx * ch - dz * sh, over = Math.max(0, Math.abs(dx * sh + dz * ch) - (s.cls.L + p.cls.L) * 0.36);
    const gap = Math.hypot(over, Math.max(0, Math.abs(lat) - (s.cls.W + p.cls.W) * 0.5));
    if (!b) {
      if (this.aiBoardRest > 0 || !this.mayBoard(e)) return null;
      const w = this.boardWish;
      w.selfFrac = s.hull / Math.max(1, s.maxHull); w.selfMax = s.maxHull; w.foeFrac = p.hull / Math.max(1, p.maxHull); w.foeMax = p.maxHull;
      w.gap = gap; w.foeSpeed = p.speed; w.rest = this.aiBoardRest;
      if (!wantsBoard(w) || !this.hooks.boardReady?.()) return null;
      b = this.aiBoard = startAiBoard(s.entityId, p.entityId, lat >= 0 ? 1 : -1);
      this.cutPresses = 0;
      this.hooks.aiBoard?.(e, 'anlauf');
    }
    this.aiBoardSeen = this.clock;
    const crew = this.hooks.boardReady?.() ?? null, was = b.phase, inp = this.boardIn;
    inp.gap = gap; inp.slip = p.speed - s.speed * Math.cos(s.heading - p.heading); inp.hull = s.hull / Math.max(1, s.maxHull);
    inp.presses = this.cutPresses; inp.hands = crew?.hands ?? 0; inp.officer = !!crew?.officer; inp.off = !crew || s.disabled || s.sinking > 0 || !s.alive || e.boarded === true;
    this.cutPresses = 0;
    const end = stepAiBoard(b, inp, dt);
    if (was === 'anlauf' && b.phase === 'haken') { this.boardPace = s.speed; this.hooks.aiBoard?.(e, 'haken'); }
    if (end) { this.endAiBoard(e, end); return null; }
    // an den Tauen hält der Angreifer nur noch mit, was er beim Wurf an Fahrt hatte: wer Tuch setzt, reißt sich los
    const tier = Math.max(0, SHIP_CLASSES.indexOf(s.cls));
    s.speedCap = b.phase === 'haken' ? Math.max(3.5, this.boardPace + 1.5) : 16 - tier * 0.35;
    this.fillSteerSelf(e, this.steerSelf, false, false);
    this.fillSteerTarget(p, this.steerTgt);
    this.steering.alongside(nav, this.steerSelf, this.steerTgt, b.side, 2.2, dt, this.steerCmd);
    return this.applyCmd(e, this.steerCmd);
  }
  private readonly boardWish: AiBoardWish = { selfFrac: 0, selfMax: 0, foeFrac: 0, foeMax: 0, gap: 0, foeSpeed: 0, rest: 0 };
  private readonly boardIn: AiBoardInput = { gap: 0, slip: 0, hull: 0, presses: 0, hands: 0, officer: false, off: false };
  private boardPace = 0;

  private endAiBoard(e: EnemyShip | null, end: AiBoardEnd) {
    this.aiBoard = null;
    this.aiBoardRest = end === 'aufgegeben' ? AI_BOARD.rest : AI_BOARD.restBeaten;
    this.hooks.aiBoard?.(e, end);
  }

  /** Je Schritt: Pause zählen; ist der Angreifer weg oder hat er ein anderes Ziel, endet der Versuch (nie hängende Taue) */
  private tickAiBoard(dt: number) {
    if (this.aiBoardRest > 0) this.aiBoardRest -= dt;
    const b = this.aiBoard;
    if (!b || this.clock - this.aiBoardSeen < 0.5) return;
    this.endAiBoard(this.enemies.find((o) => o.ship.entityId === b.attackerId) ?? null, 'aufgegeben');
  }

  /**
   * Gefecht gegen den Spieler (wie in 1.0: in Breitseitenabstand umkreisen, feuern, sobald eine Seite zeigt – mit der Zustandsmaschine aus Anmarsch,
   * Umkreisen, Rammen und Rückzug). Liefert das Ruder.
   */
  private fightHostile(e: EnemyShip, nav: AiNavState, target: Ship, dist: number, dt: number): number {
    const s = e.ship;
    const self = this.steerSelf, tgt = this.steerTgt, cmd = this.steerCmd;
    if (target === this.player) { const run = this.boardRun(e, nav, target, dt); if (run !== null) return run; }
    const tier = Math.max(0, SHIP_CLASSES.indexOf(s.cls));
    s.speedCap = (14.5 - tier * 0.4 + (e.role === 'legende' ? 2 : 0) + (e.ghost ? 1 : 0)) * (this.isWeak(e) ? 0.45 : 1);
    if (!e.weakNoted && !e.boarded && !this.aiBoard && (e.ev?.role !== 'havarist' || e.provoked) && this.isWeak(e)) { e.weakNoted = true; this.hooks.message(`${e.name ?? 'Das Schiff'} ist schwer angeschlagen – fahr heran und entere es!`); }
    this.fillSteerSelf(e, self);
    this.fillSteerTarget(target, tgt);
    this.stagger(nav, s);
    this.steering.fight(nav, self, tgt, dt, cmd);
    const turn = this.applyCmd(e, cmd);
    if (cmd.state !== 'DISENGAGE' && dist < fireRangeOf(tier) && s.ceasefire <= 0 && s.frozen <= 0) {
      const toP = Math.atan2(target.x - s.x, target.z - s.z);
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1;
        if ((side > 0 ? s.reloadL : s.reloadR) > 0) continue;
        if (Math.abs(wrapAngle(s.heading + side * Math.PI / 2 - toP)) > 0.4) continue;
        const lv = e.level;
        const dmg = (6 + tier * 2) * (1 + 0.12 * (lv - 1) + 0.004 * (lv - 1) * (lv - 1)) * (e.role === 'legende' ? 1.4 : 1);
        // Der Fliegende Klabautermann feuert Spektral-Breitseiten: abwechselnd Kartätschen gegen die Mannschaft und Kugeln, mit grünem Geisterfeuer
        const spectral = e.ev?.bossId === 'klabautermann';
        const ammo: AmmoId = spectral ? (Math.random() < 0.5 ? 'kartaetsche' : 'kugel') : e.role === 'legende' && Math.random() < 0.3 ? 'brand' : 'kugel';
        this.broadside(s, side, dist, dmg, ammo, target);
        if (spectral) this.spectralFx(s, side);
        const reload = (2.4 + Math.random()) / Math.sqrt(lv * 0.5 + 0.5) * s.reloadScale;
        if (side > 0) s.reloadL = reload; else s.reloadR = reload;
        break;
      }
    }
    return turn;
  }

  /** Schiff gegen Schiff (Seeschlacht, Marine-Hilfe, Konvoi-Eskorte gegen Korsaren): kämpft wie ein Begleiter gegen sein Ziel. Liefert das Ruder. */
  private fightDuel(e: EnemyShip, nav: AiNavState, target: Ship, dist: number, dt: number): number {
    const s = e.ship;
    const self = this.steerSelf, tgt = this.steerTgt, cmd = this.steerCmd;
    const tier = Math.max(0, SHIP_CLASSES.indexOf(s.cls));
    this.fillSteerSelf(e, self, false, !e.training);
    this.fillSteerTarget(target, tgt);
    this.stagger(nav, s);
    this.steering.fight(nav, self, tgt, dt, cmd);
    const turn = this.applyCmd(e, cmd);
    // Breitseite: Ziel quer zum eigenen Kurs, Schuss nur, wenn die Seite zeigt und geladen ist
    if (cmd.state !== 'DISENGAGE') this.duelFire(e, target, dist, tier, e.companion ? this.canDmg * 0.6 : null);
    return turn;
  }

  /** Grünes Geisterfeuer entlang der feuernden Seite (Spektral-Breitseite des Klabautermanns) */
  private spectralFx(s: Ship, side: number) {
    const lx = Math.cos(s.heading) * side, lz = -Math.sin(s.heading) * side;
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    for (let i = -2; i <= 2; i++) {
      const x = s.x + lx * (s.cls.W * 0.6) + fx * i * s.cls.L * 0.15, z = s.z + lz * (s.cls.W * 0.6) + fz * i * s.cls.L * 0.15;
      ghostBroadside(x, s.model.deckY - 0.6, z, lx, lz);
      this.sparks.emit(4, x, s.model.deckY, z, { speed: 5, up: 2, life: 0.9, color: SPECTRAL_COL, gravity: -0.5, spread: 0.6, vx: lx * 9, vz: lz * 9 });
    }
  }

  /**
   * Anti-One-Shot gegen Weltbosse: alles, was ein Weltboss binnen `WORLD_BOSS_VOLLEY_S` gegen das Spielerschiff anrichtet (Kugeln, Rammstoß, Drehbassen),
   * zählt als eine Salve und nimmt höchstens `WORLD_BOSS_PLAYER_HIT_CAP` des Rumpfs (data/balanceConfig.ts `capVolley`).
   */
  private bossCap(attacker: Ship, dmg: number): number {
    const p = this.player;
    if (!p) return dmg;
    const en = this.enemies.find((o) => o.ship === attacker);
    const L = en?.ev;
    if (!L?.bossId) return dmg;
    const win = (L.volley ??= { t: -99, sum: 0 });
    return capVolley(win, this.clock, dmg, p.maxHull);
  }

  private shipByEntity(id: string | null): Ship | null {
    if (!id) return null;
    if (this.player?.entityId === id) return this.player;
    for (const o of this.enemies) if (o.ship.entityId === id) return o.ship;
    return null;
  }

  /** Nächster kampffähiger Korsar, der den Konvoi `owner` überfällt, im Umkreis `range` */
  private corsairOf(owner: string, s: Ship, range: number): Ship | null {
    let best = range, foe: Ship | null = null;
    for (const o of this.enemies) {
      if (o.ev?.role !== 'korsar' || o.ev.owner !== owner || !o.ship.alive || o.ship.disabled || o.ship.sinking > 0) continue;
      const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z);
      if (d < best) { best = d; foe = o.ship; }
    }
    return foe;
  }

  /** 6.0: nächster Pirat für die Piratenjäger: Korsaren der Konvois und Schwarzsegler der Kurogane (nie die Flotte des Spielers) */
  private pirateNear(s: Ship, range: number): Ship | null {
    let best = range, foe: Ship | null = null;
    for (const o of this.enemies) {
      if (o.companion || o.fleetId || o.helper || o.captured || o.boarded || o.peer || o.battle || o.raid || o.ghost || !o.ship.alive || o.ship.disabled || o.ship.sinking > 0) continue;
      if (!(o.ev ? o.ev.role === 'korsar' : o.power === 'kurogane')) continue;
      const d = Math.hypot(o.ship.x - s.x, o.ship.z - s.z);
      if (d < best) { best = d; foe = o.ship; }
    }
    return foe;
  }

  /** Einem Ereignis-Schiff seine Route entlang (Frachter, Galeone, Weltboss): Wegpunkt für Wegpunkt mit Ankunftsradius, Sackgassen überspringen */
  /** 4.7A: Schiff eines anderen Kapitäns: fährt gemächlich seine Runde um die Insel (Wegpunkte im Kreis), kämpft nie */
  private aiPeer(e: EnemyShip, nav: AiNavState, dt: number): number {
    const s = e.ship, P = e.peer!, self = this.steerSelf, cmd = this.steerCmd;
    this.fillSteerSelf(e, self);
    const n = P.pts.length >> 1;
    if (n < 2) { s.aiSail = 0.2; return 0; }
    const ar = Math.max(50, arriveRadius(self));
    if (nav.replan || Math.hypot(P.pts[P.leg * 2] - s.x, P.pts[P.leg * 2 + 1] - s.z) < ar) { P.leg = (P.leg + 1) % n; resetGoal(nav); }
    s.speedCap = 7;
    e.state = 'patrol';
    this.steering.cruise(nav, self, P.pts[P.leg * 2], P.pts[P.leg * 2 + 1], 0.55, ar * 0.5, null, dt, cmd);
    return this.applyCmd(e, cmd);
  }

  private followRoute(e: EnemyShip, nav: AiNavState, dt: number, sail: number): number {
    const s = e.ship, L = e.ev!, self = this.steerSelf, cmd = this.steerCmd;
    this.fillSteerSelf(e, self);
    const r = L.route;
    if (!r || r.length < 4) { s.aiSail = 0.3; return 0; }
    const ar = Math.max(60, arriveRadius(self));
    const last = r.length / 2 - 1;
    let k = Math.min(Math.max(1, L.leg), last);
    while (k < last && Math.hypot(r[k * 2] - s.x, r[k * 2 + 1] - s.z) < ar) k++;
    if (nav.replan && k < last) { k++; resetGoal(nav); }
    if (k !== L.leg) resetGoal(nav);
    L.leg = k;
    this.steering.cruise(nav, self, r[k * 2], r[k * 2 + 1], sail, ar * 0.5, null, dt, cmd);
    return this.applyCmd(e, cmd);
  }

  /**
   * KI der Schiffe von Welt-Ereignissen und Konvois (Phase 4.3C). Opt-In: angegriffen wird nur, wer in die Zone fährt (Blockade, Weltboss) oder zuerst
   * schießt. Frachter und Galeone folgen ihrer Route und fliehen vor Angreifern, Eskorten halten Formation und werfen sich Korsaren entgegen, Korsaren
   * jagen den Frachter, Blockade-Wachen kreuzen vor dem Hafen, Weltbosse ziehen ihre Bahn. Liefert das Ruder.
   */
  private aiEvent(e: EnemyShip, nav: AiNavState, dt: number): number {
    const s = e.ship, p = this.player, L = e.ev!;
    const self = this.steerSelf, tgt = this.steerTgt, cmd = this.steerCmd;
    const pAlive = !!p && p.alive && p.sinking <= 0;
    const dp = pAlive ? Math.hypot(p!.x - s.x, p!.z - s.z) : 9999;
    // die Zone einer Blockade liegt fest vor dem Hafen, die eines Weltbosses zieht mit ihm
    const moves = L.role === 'boss' || L.role === 'geist' || L.role === 'jaeger';
    const zx = moves ? s.x : L.zone?.x ?? 0, zz = moves ? s.z : L.zone?.z ?? 0;
    const inZone = pAlive && !!L.zone && Math.hypot(p!.x - zx, p!.z - zz) < L.zone.r;
    let foe: Ship | null = null, vsPlayer = false;
    if (L.role === 'korsar') {
      if (e.provoked && dp < 700) { foe = p; vsPlayer = true; }
      else { const prey = this.shipByEntity(L.preyId); if (prey && prey.alive && !prey.disabled && prey.sinking <= 0) foe = prey; }
    } else if (L.role === 'eskorte') {
      if (e.provoked && dp < 650) { foe = p; vsPlayer = true; }
      else foe = this.corsairOf(L.owner, s, 480);
    } else if (L.role === 'wache' || L.role === 'boss' || L.role === 'schmuggler') {
      // in der Nebelbank des Klabautermanns sieht man ihn später kommen – und er einen selbst
      const reach = (L.role === 'boss' ? 900 : 700) * Math.max(0.6, this.sightK(s.x, s.z));
      if ((inZone || e.provoked) && dp < reach) { foe = p; vsPlayer = true; }
    } else if (L.role === 'geist') {
      // 6.0: das Geisterschiff schläft, bis ihm jemand zu nahe kommt oder es trifft
      if ((inZone || e.provoked) && dp < 700) { foe = p; vsPlayer = true; }
    } else if (L.role === 'jaeger') {
      // 6.0: Piratenjäger stürzen sich auf Korsaren – und auf Kapitäne mit Kopfgeld ihrer Macht (nie auf das eigene Team)
      if (dp < 700 && (e.provoked || (inZone && !!e.power && !this.isTeamShip(e) && this.bountyOf(e.power) > 0 && !this.peaceful(e)))) { foe = p; vsPlayer = true; }
      else foe = this.pirateNear(s, JAEGER.hunt);
    }
    if (foe && vsPlayer) return this.fightHostile(e, nav, foe, dp, dt);
    if (foe) return this.fightDuel(e, nav, foe, Math.hypot(foe.x - s.x, foe.z - s.z), dt);
    switch (L.role) {
      case 'frachter': case 'galeone': {
        const threat = (pAlive && !!e.provoked && dp < 260) || !!this.corsairOf(L.owner, s, 240);
        s.speedCap = L.role === 'galeone' ? 9.5 : 9;
        // 6.0: der zweite Kauffahrer eines Konvois fährt im Kielwasser des ersten
        if (L.slot > 0 && !threat) {
          const lead = this.shipByEntity(L.leadId);
          if (lead && lead !== s && lead.alive && lead.sinking <= 0 && !lead.disabled) {
            const back = lead.cls.L * 0.5 + s.cls.L * 0.5 + 34;
            this.fillSteerSelf(e, self);
            const f = this.escortFlag;
            f.heading = lead.heading; f.speed = lead.speed; f.yawRate = 0; f.side = 0;
            s.speedCap = 11;
            this.steering.escort(nav, self, lead.x - Math.sin(lead.heading) * back, lead.z - Math.cos(lead.heading) * back, f, false, dt, cmd);
            return this.applyCmd(e, cmd);
          }
        }
        if (threat && pAlive && e.provoked) {
          // Flucht vor dem Spieler: mit allem Tuch weg, mindestens eine Haltezeit lang
          this.fillSteerSelf(e, self, true);
          this.fillSteerTarget(p!, tgt);
          this.steering.fight(nav, self, tgt, dt, cmd);
          return this.applyCmd(e, cmd);
        }
        return this.followRoute(e, nav, dt, threat ? 1 : 0.8);
      }
      case 'eskorte': {
        const lead = this.shipByEntity(L.leadId);
        if (!lead || !lead.alive || lead.sinking > 0) return this.followRoute(e, nav, dt, 0.8);
        const side = L.slot % 2 ? 1 : -1, back = 40 + 22 * Math.floor((L.slot - 1) / 2);
        const lx = Math.cos(lead.heading), lz = -Math.sin(lead.heading), fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
        const px = lead.x + lx * side * 42 - fx * back, pz = lead.z + lz * side * 42 - fz * back;
        s.speedCap = 12;
        this.fillSteerSelf(e, self);
        const f = this.escortFlag;
        f.heading = lead.heading; f.speed = lead.speed; f.yawRate = 0; f.side = side;
        this.steering.escort(nav, self, px, pz, f, false, dt, cmd);
        return this.applyCmd(e, cmd);
      }
      case 'wache': {
        const z0 = L.zone ?? { x: e.wander.x, z: e.wander.z, r: 200 };
        s.speedCap = 8;
        this.fillSteerSelf(e, self);
        const ar = Math.max(40, arriveRadius(self));
        if (e.aiT <= 0 || nav.replan || Math.hypot(e.wander.x - s.x, e.wander.z - s.z) < ar) {
          e.aiT = 30;
          const a = Math.random() * Math.PI * 2;
          this.setWander(e, nav, self, z0.x + Math.cos(a) * 170, z0.z + Math.sin(a) * 170);
        }
        this.steering.cruise(nav, self, e.wander.x, e.wander.z, 0.4, ar, null, dt, cmd);
        return this.applyCmd(e, cmd);
      }
      case 'boss': s.speedCap = 7; return this.followRoute(e, nav, dt, 0.5);
      // 6.0: Geisterschiff zieht langsam und ohne Ziel; Piratenjäger fahren ihre Streife in Kiellinie; ein Havarist treibt
      case 'geist': s.speedCap = 5; return this.followRoute(e, nav, dt, 0.4);
      case 'havarist': s.speedCap = 0.8; s.aiSail = 0; return 0;
      case 'jaeger': {
        const lead = this.shipByEntity(L.leadId);
        s.speedCap = 13;
        if (!lead || lead === s || !lead.alive || lead.sinking > 0 || lead.disabled) return this.followRoute(e, nav, dt, 0.9);
        const back = 46 * L.slot;
        this.fillSteerSelf(e, self);
        const f = this.escortFlag;
        f.heading = lead.heading; f.speed = lead.speed; f.yawRate = 0; f.side = 0;
        this.steering.escort(nav, self, lead.x - Math.sin(lead.heading) * back, lead.z - Math.cos(lead.heading) * back, f, false, dt, cmd);
        return this.applyCmd(e, cmd);
      }
      // Schmuggler-Rendezvous (4.5C): vor Anker, die Segel geborgen – bis jemand das Treffen hochnimmt (dann kämpft er wie eine Wache)
      case 'schmuggler': s.speedCap = 1.2; s.aiSail = 0; return 0;
      default: {
        // Korsar ohne Beute: abdrehen, weg vom Spieler (die Seewelt baut ihn in der Ferne ab)
        s.speedCap = 11;
        this.fillSteerSelf(e, self);
        if (e.aiT <= 0 || nav.replan) {
          e.aiT = 40;
          const a = pAlive ? Math.atan2(s.x - p!.x, s.z - p!.z) : s.heading;
          this.setWander(e, nav, self, s.x + Math.sin(a) * 900, s.z + Math.cos(a) * 900);
        }
        this.steering.cruise(nav, self, e.wander.x, e.wander.z, 0.9, 60, null, dt, cmd);
        return this.applyCmd(e, cmd);
      }
    }
  }

  private ai(e: EnemyShip, dt: number) {
    const s = e.ship;
    const p = this.player;
    if (!s.alive) return;
    // Enterphase: das Schiff treibt brennend und wehrlos (keine Geschütze, kein Fahrtziel)
    if (s.disabled) { e.state = 'patrol'; s.sailLevel = 0; s.throttle = 0; s.aiSail = null; s.steer(dt, 0, this.env); return; }
    // 4.8A: Mitspieler-Schiffe fahren nach den Schnappschüssen des Shards (world/mmoLive.ts), nicht nach der KI
    if (e.peer?.mmo) { e.state = 'patrol'; return; }
    // 4.9: Kopien geteilter Gegner ebenso (world/sharedEntities.ts); gesteuert wird beim Besitzer
    if (e.shared && !e.shared.owner) { e.state = s.speed > 0.5 ? 'engage' : 'patrol'; return; }
    // 4.91: Zielschiffe der Klassen-Vorschau liegen still und schießen nie
    if (e.showcase) { e.state = 'patrol'; s.speed = 0; s.throttle = 0; s.aiSail = null; s.steer(dt, 0, this.env); return; }
    e.aiT -= dt;
    const nav = e.nav ?? (e.nav = createAiNav(s.entityId));
    // Schiffe einer Großschlacht (Armadas der FactionWarEngine) kämpfen wie in einer Seeschlacht, auch wenn sie sonst als Ereignis-Schiffe fahren
    const turn = e.peer ? this.aiPeer(e, nav, dt) : e.fleetId && p?.alive ? this.aiFleet(e, nav, dt) : e.ev && !e.battle ? this.aiEvent(e, nav, dt) : this.aiGeneral(e, nav, dt);
    // Inseln, Stege, Schiffe und Weltrand weicht die Lenkung selbst aus (Fühler); `pushShip` bleibt die letzte Sicherung gegen Grundberührung.
    // Meeresströmungen tragen KI-Schiffe genauso wie den Spieler, Flauten bremsen sie (Phase 4.3C)
    s.steer(dt, turn, this.env, this.flowK(s));
    const o = this.ground.pushShip(s.x, s.z, s.heading, s.cls.L, s.cls.W);
    if (o.hit) { s.x = o.x; s.z = o.z; }
  }

  /** Vor dem Durchlauf der KI: alle lebenden Schiffe (auch den Spieler) als Hindernisse für die Fühler eintragen */
  private registerObstacles() {
    const st = this.steering;
    st.clearObstacles();
    this.friendly.clear();
    if (this.player) this.friendly.add(this.player);
    // 4.6J: auch eigene Flotte, eroberte Schiffe und Schiffe verbündeter Mächte (kein Eigenbeschuss in Massenschlachten)
    for (const e of this.enemies) if (e.companion || e.helper || e.fleetId || e.captured || e.peer || this.isTeamShip(e) || (e.power && !e.provoked && this.allyPowers.has(e.power))) this.friendly.add(e.ship);
    for (const e of this.enemies) {
      const s = e.ship;
      if (s.alive) st.addObstacle(s.entityId, s.x, s.z, Math.sin(s.course) * s.speed, Math.cos(s.course) * s.speed, Math.max(s.cls.W * 0.5, s.cls.L * 0.32));
      // 6.0: sinkende Rümpfe treiben noch eine Weile im Weg – auch ein Wrack ist ein Hindernis
      else if (s.sinking > 0) st.addObstacle(s.entityId, s.x, s.z, 0, 0, Math.max(s.cls.W * 0.5, s.cls.L * 0.36));
    }
    // 6.0: Riffe der Schatzwracks (die Seewelt trägt sie ein)
    for (const r of this.reefs) st.addObstacle(r.id, r.x, r.z, 0, 0, r.r);
    const p = this.player;
    if (p?.alive) st.addObstacle(p.entityId, p.x, p.z, Math.sin(p.course) * p.speed, Math.cos(p.course) * p.speed, Math.max(p.cls.W * 0.5, p.cls.L * 0.32));
  }

  private shipsForHit(): Ship[] {
    const list = this.enemies.map((e) => e.ship);
    if (this.player) list.push(this.player);
    return list;
  }

  private updateBalls(dt: number) {
    for (const b of this.balls) {
      b.life -= dt;
      b.vel.y -= G * dt;
      b.mesh.position.addScaledVector(b.vel, dt);
      const p = b.mesh.position;
      b.mesh.scale.setScalar(battleFx().ballScale(p.x, p.z));
      // 4.9: fremde Kugeln pfeifen, wenn sie dicht am eigenen Schiff vorbeifliegen (einmal je Kugel)
      const pl = this.player;
      if (!b.whistled && b.owner !== pl && pl && Math.abs(p.x - pl.x) < 32 && Math.abs(p.z - pl.z) < 32) { b.whistled = true; audio.play('ballWhistle', 0.8, p); }
      // feine Rauchspur hinter der Kugel
      b.trail -= dt;
      if (this.smoke && b.trail <= 0) {
        b.trail = 0.07;
        battleFx().ballTrail(p.x, p.y, p.z, b.vel.x, b.vel.y, b.vel.z, b.ammo === 'brand');
      }
      for (const s of this.shipsForHit()) {
        if (s === b.owner || !s.alive) continue;
        // Kein Beschuss unter Freunden: Begleitschiffe feuern oft quer über das Flaggschiff hinweg
        if (b.owner && this.friendly.has(b.owner) && this.friendly.has(s)) continue;
        if (Math.hypot(p.x - s.x, p.z - s.z) > s.cls.L * 0.6 + 2) continue;
        // In Schiffskoordinaten prüfen
        const local = s.model.group.worldToLocal(p.clone());
        if (Math.abs(local.z) > s.cls.L / 2 || Math.abs(local.x) > s.model.halfWidth(local.z) + 0.4) continue;
        if (local.y < -1.2 || local.y > s.model.deckY + s.cls.mh) continue;
        // 4.6J: Kugeln des Spielers durchfliegen verbündete Schiffe (Treffer-Prüfung `canHarm`; erst nach dem Treffertest, die Suche ist linear)
        if (b.owner === this.player && !this.harmableByPlayer(s)) continue;
        const sailHit = local.y > s.model.deckY + 2.5;
        // 4.9: Darstellungs-Kugel (Breitseite eines Mitspielers): nur der Einschlag, der Schaden kommt über den Shard
        if (b.fake) { this.fakeImpact(s, b, sailHit); b.life = 0; break; }
        this.hitShip(s, b, local, sailHit);
        b.life = 0;
        break;
      }
      // Raid: Kugeln der eigenen Flotte gegen Seetor, Mauern und Batterien
      // 4.9: Darstellungs-Kugeln treffen nur Wasser (Wassersäule) – nie Bauwerke, Bosse oder Ziele
      if (b.fake) {
        // 4.9.8a-Fix: auch Darstellungs-Kugeln schlagen an Land als Erde/Stein ein, nie als Wasser
        if (b.life > 0 && this.landImpact(p)) b.life = 0;
        if (b.life > 0 && p.y < this.env.heightAt(p.x, p.z)) {
          b.life = 0;
          audio.play('splash', 0.8, p);
          battleFx().waterColumn(p.x, p.z);
          this.hooks.waterHit?.(p.x, p.z);
        }
        if (b.life <= 0) b.mesh.removeFromParent();
        continue;
      }
      if (b.life > 0 && this.raidTargets && b.owner && (b.owner === this.player || this.enemies.some((e) => e.companion && e.ship === b.owner)) && this.raidTargets.hitBall(p, b.dmg, b.ammo)) b.life = 0;
      if (b.life > 0 && b.owner && this.bossTarget && this.friendly.has(b.owner) && this.bossTarget.hitTest(p)) {
        b.life = 0;
        const dealt = this.bossTarget.damage(b.dmg * AMMO[b.ammo].hull, b.owner.penTier);
        audio.play('heavy', 1, p);
        this.fx.hit(p.clone(), 'heavy', '#9FE8FF');
        if (b.owner === this.player) { this.overlay.number(p.clone().setY(p.y + 1.5), Math.round(dealt), 'hull'); this.hooks.hitstop(0.03); }
      }
      if (b.life > 0 && b.owner === this.player && this.extraTarget?.hitTest(p)) {
        b.life = 0;
        this.extraTarget.damage(b.dmg);
        audio.play('heavy', 1, p);
        this.fx.hit(p.clone(), 'heavy', '#9FE8FF');
        this.overlay.number(p.clone().setY(p.y + 1.5), Math.round(b.dmg), 'hit');
        this.hooks.hitstop(0.03);
      }
      // 4.9.8a-Fix: Boden, Fels, Dach oder Steg über dem Wasser zuerst – dort gibt es keine Wassersäule (vorher prüfte die Kugel nur die
      // Meereshöhe und ließ mitten auf Ankerglück Fontänen aufsteigen)
      if (b.life > 0 && this.landImpact(p)) b.life = 0;
      if (b.life > 0 && p.y < this.env.heightAt(p.x, p.z)) {
        b.life = 0;
        audio.play('splash', 0.9, p);
        // Wassersäule: Körper, Krone, Zusammenfall und Ringe auf der See (6.0: `vfx/battleFx.ts`)
        battleFx().waterColumn(p.x, p.z);
        this.hooks.waterHit?.(p.x, p.z);
      }
      if (b.life <= 0) b.mesh.removeFromParent();
    }
    keepIf(this.balls, (b) => b.life > 0);
  }

  /** Einschläge an Land seit dem Start (Prüfungen: Kanonen auf Ankerglück lösen nur diese aus, keine Wassersäule) */
  readonly landHits = { land: 0, pier: 0 };

  /**
   * 4.9.8a-Fix: Kugel trifft Gelände, Dach oder Steg über der Wasserlinie? Dann Erd-/Stein- bzw. Holz-Einschlag (Klang `landhit`/`woodImpact`,
   * Erdbrocken, Funken, Staub) und true. Unter Wasser liegender Grund zählt nicht (dort schlägt sie ins Wasser).
   */
  private landImpact(p: Vector3): boolean {
    const gh = this.ground.height(p.x, p.z, p.y);
    if (!(gh > -1e6) || p.y > gh + 0.1) return false;
    if (gh < this.env.heightAt(p.x, p.z) - 0.05) return false;
    const y = gh + 0.15;
    if (!this.ground.islandAt(p.x, p.z)) {
      // Steg: Bohlen splittern
      this.landHits.pier++;
      audio.play('woodImpact', 0.9, p);
      battleFx().hullHit(p.x, y, p.z, 0, 0, PIER_WOOD);
      return true;
    }
    this.landHits.land++;
    audio.play('landhit', 1, p);
    battleFx().landHit(p.x, gh, p.z);
    return true;
  }

  private hitShip(s: Ship, b: Ball, local: Vector3, sailHit: boolean) {
    // Schüsse auf ein Marine-Schiff: es wird feindlich, das Ansehen leidet beim Versenken (siehe Game.onShipSunk)
    if (b.owner === this.player) {
      const en = this.enemies.find((o) => o.ship === s);
      if (en?.power === 'marine' && !en.provoked) { en.provoked = true; if (!en.companion) this.hooks.message('Du hast auf ein Schiff der Marine geschossen – sie wird dich jagen!'); }
      // Wer auf das Schiff einer Macht schießt, hat sich ihr Wohlwollen verspielt: auch friedliche Schiffe greifen nun an
      else if (en?.power && !en.provoked && !en.companion) en.provoked = true;
      if (en) en.lastPlayerHit = this.clock;
      // Welt-Ereignis oder Konvoi: wer zuerst schießt, hat die ganze Gruppe gegen sich (Opt-In)
      if (en?.ev) { en.provoked = true; this.onEventHit(en); }
    }
    // 5.0b, Gesetz 5: Treffer eines Begleitschiffs zählen für den Spieler (Beute, Abschuss, Kriegspunkte) und merken sich das Begleitschiff (Erfahrung des Kapitäns)
    const byEscort = b.owner && b.owner !== this.player ? this.enemies.find((o) => o.ship === b.owner && !!o.fleetId) : undefined;
    if (byEscort) {
      const en = this.enemies.find((o) => o.ship === s);
      if (en && !en.companion) { en.lastPlayerHit = this.clock; en.escortHit = { id: byEscort.fleetId!, t: this.clock }; if (en.power && !en.provoked) en.provoked = true; this.fleetStats.credited++; }
    }
    // Treffer im Tuch zählen als Segelzone: die Munition bleibt, was sie ist (Kettenkugeln zerfetzen am stärksten)
    // Schiffe in einer Seeschlacht zerlegen sich nicht in Sekunden: Schüsse der KI untereinander wirken gedämpft, damit der Spieler Zeit zum Eingreifen hat
    const target = b.owner !== this.player && s !== this.player ? this.enemies.find((o) => o.ship === s) : undefined;
    const foeBattle = !!b.owner && !!target?.battle;
    // wer gerade geentert wird, geht den anderen Schiffen nicht unter den Füßen des Spielers verloren
    // Kampfunfähige Schiffe erledigt nur der Spieler (Gnadenstoß); Schüsse anderer Schiffe prallen auf Wrack und Flammen
    if (target?.ship.disabled && b.owner !== this.player) {
      battleFx().hullHit(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, 0, 0, s.look.hull, false, 0.8);
      return;
    }
    const wasDisabled = s.disabled;
    // Großschlachten der Mächte (4.5A) sind entscheidend: dort wirken KI-Treffer untereinander verstärkt (sonst zöge sich eine 3D-Schlacht ewig hin)
    const warBattle = foeBattle && !!this.battles.find((x) => x.id === target!.battle!.id)?.war;
    let base = b.dmg * (target?.boarded ? 0 : warBattle ? BATTLE.warDamage : foeBattle ? BATTLE.aiDamage : 1);
    if (s === this.player && b.owner) base = this.bossCap(b.owner, base);
    // 4.8A: Treffer auf ein Mitspieler-Schiff rechnet der Shard (Spieler gegen Spieler); hier nur Rückmeldung und Darstellung
    const peerEn = b.owner === this.player ? this.enemies.find((o) => o.ship === s && !!o.peer?.mmo) : undefined;
    if (peerEn) this.hooks.peerHit?.(peerEn, base);
    // 4.9: Kugel eines eigenen geteilten Gegners auf ein Mitspieler-Schiff: der Shard reicht den Treffer an den Kapitän weiter
    const aiPeer = b.owner && b.owner !== this.player ? this.enemies.find((o) => o.ship === s && !!o.peer?.mmo) : undefined;
    if (aiPeer) { const sh = this.enemies.find((o) => o.ship === b.owner); if (sh?.shared?.owner && aiPeer.peer?.mmo) this.hooks.entPeerHit?.(sh, aiPeer.peer.mmo, base); }
    const dmg = peerEn || aiPeer ? Math.round(base) : s.damage(base, b.ammo, sailHit ? null : local, sailHit ? 'sail' : 'hull', b.owner?.penTier ?? 3);
    const en2 = peerEn ? undefined : this.enemies.find((o) => o.ship === s);
    if (en2?.fleetId && s.disabled) this.retreatFleet(en2);
    else if (en2 && !wasDisabled && s.disabled) { this.onDisabled(en2, b.owner === this.player || !!byEscort); if (byEscort) this.hooks.fleetKill?.(byEscort.fleetId!); }
    // Schiffe, die nie untergehen: weitere Treffer wirken nicht, der Hinweis kommt höchstens alle 8 s
    else if (en2 && wasDisabled && s.noKill && s.disabledFor >= 2 && b.owner === this.player && this.clock - (en2.noKillHint ?? -99) > 8) { en2.noKillHint = this.clock; this.hooks.message('Dieses Schiff geht durch Kanonen nie unter – nur Entern besiegt es!'); }
    if (b.owner === this.player) this.noteBattleHit(s, dmg);
    const p = b.mesh.position.clone();
    // Treffer weit weg vom Spieler, an denen er nicht beteiligt ist: ein Rauchfleck genügt (kein Ton, keine Funken, keine Splitter)
    const pl = this.player;
    if (foeBattle && pl && Math.hypot(p.x - pl.x, p.z - pl.z) > FAR_FX) {
      this.smoke?.puff(p.x, p.y, p.z, { n: 1, size: 1.4, grow: 5, life: 2.8, tone: 0.5, spread: 0.8, rise: 0.8, alpha: 0.6 });
      if (!s.alive) this.sink(s);
      return;
    }
    // 4.9: Rumpftreffer krachen in Holz (Bruch, Splitter, dumpfer Stoß); Tuchtreffer bleiben ein trockenes Reißen
    audio.play(sailHit ? 'crack' : 'woodImpact', 1, p);
    // 6.0: Lichtriss, Glutball und brennende Splitter in Schussrichtung – im Tuch dagegen Fetzen und Fasern
    const h = Math.hypot(b.vel.x, b.vel.z) || 1;
    if (sailHit) battleFx().sailHit(p.x, p.y, p.z, b.vel.x / h, b.vel.z / h, s.look.sail, b.ammo === 'brand');
    else battleFx().hullHit(p.x, p.y, p.z, b.vel.x / h, b.vel.z / h, s.look.hull, b.ammo === 'brand');
    // die Zahlen der KI-Schlacht würden nur den Bildschirm füllen: sie zeigen nur, was der Spieler austeilt oder einsteckt
    if (dmg > 0 && !foeBattle) this.overlay.number(p.clone().setY(p.y + 1.5), dmg, s === this.player ? 'hurt' : sailHit ? 'hit' : 'hull');
    if (s === this.player) {
      this.hooks.shake(0.45);
      // gerichtet in Flugrichtung der Kugel; schwere Treffer (Bosse, Breitseiten großer Schiffe) stoßen stärker
      this.hooks.kick?.(b.vel.x / h, b.vel.z / h, 0.55 + Math.min(0.75, (dmg / Math.max(1, s.maxHull)) * 6));
      this.overlay.hurt();
    }
    else if (b.owner === this.player) this.hooks.hitstop(0.03);
    if (!s.alive) this.sink(s);
  }

  private sink(s: Ship) {
    if (s.sinking > 0) return;
    s.sinking = 0.01;
    audio.play('sink', 1, s);
    const e = this.enemies.find((x) => x.ship === s);
    // Wrackteile, Fässer und die letzte Explosion – auch beim eigenen Schiff; Brand, Blasen, Strudel und auftauchende Trümmer führt `damageFx` weiter
    this.debris?.wreck(s.x, s.z, s.cls.L, s.cls.W, s.heading, s.look.hull);
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    for (let i = -1; i <= 1; i++) battleFx().hullHit(s.x + fx * i * s.cls.L * 0.26, s.model.deckY + 0.8, s.z + fz * i * s.cls.L * 0.26, 0, 0, s.look.hull, true, 1.9);
    if (s === this.player) return;
    battleFx().waterColumn(s.x + fz * s.cls.W * 0.7, s.z - fx * s.cls.W * 0.7, 0.8);
    battleFx().waterColumn(s.x - fz * s.cls.W * 0.7, s.z + fx * s.cls.W * 0.7, 0.7);
    if (e?.fleetId) this.hooks.fleetLost?.(e.fleetId);
    // 4.9: Kopie eines geteilten Gegners: Beute und Wertung kommen über den Shard (Abschuss mit Gutschrift)
    if (e && !e.companion && !e.stage && !(e.shared && !e.shared.owner)) {
      // Seeschlacht: versenkt der Spieler beide Seiten, gibt es maximalen Doppel-Loot (×2,5); was die KI versenkt, zählt nicht als Abschuss des Spielers
      const byPlayer = e.lastPlayerHit !== undefined && this.clock - e.lastPlayerHit < 10;
      let lootK = 1;
      const bt = e.battle ? this.battles.find((x) => x.id === e.battle!.id) : undefined;
      if (bt && e.battle && e.battle.side !== 2) {
        if (byPlayer && !e.countedSunk) { e.countedSunk = true; bt.stats.sunk[e.battle.side]++; }
        lootK = judgeBattle(bt.stats).kind === 'both' ? REP.both.lootMult : byPlayer ? 1 : 0.7;
      }
      if (!e.battle || byPlayer) this.hooks.sunk(e);
      // 6.0: Verluste einer Schlacht zwischen Mächten lassen Trümmer und Überlebende zurück
      if (e.battle && !byPlayer) this.hooks.battleLoss?.(e);
      // Beute: deutlich mehr als früher (weniger, aber bedeutendere Gefechte); Händler sind am reichsten
      const n = 2 + Math.floor(s.cls.L / 12) + (lootK > 1 ? 2 : 0);
      const total = (45 + e.level * 26) * lootK * (1 + Math.max(0, SHIP_CLASSES.indexOf(s.cls)) * 0.25) * (e.role === 'haendler' ? 2.6 : e.role === 'legende' ? 4 : 1);
      for (let i = 0; i < n; i++) this.spawnCrate(s.x + (Math.random() - 0.5) * s.cls.W * 2, s.z + (Math.random() - 0.5) * s.cls.L * 0.8, Math.round(total / n * (0.7 + Math.random() * 0.6)), Math.random() < (e.role === 'legende' ? 0.8 : 0.14 / n));
    }
  }

  /** treibende Beutetruhe: Holz, Eisenbeschläge und Schloss wie die Kisten am Kai (gleiche Materialien); ohne Modell die Bretterkiste */
  private lootCrate(): Group {
    const g = new Group();
    if (!hasProp('kiste')) { g.add(new Mesh(this.crateGeo, toon(CRATE_WOOD))); return g; }
    const k = propGroup('kiste', (role) => role === 'iron' ? toon({ color: '#3A3C40', spec: 0.6, forge: 'kanonenstahl' }) : role === 'brass' ? toon({ color: '#E3B04B', spec: 1, metalness: 1, roughness: 0.4 })
      : toon({ color: role === 'darkwood' ? '#4A3220' : '#8A6A44', forge: 'fachwerk' }));
    k.scale.setScalar(1.2); k.position.y = -0.5; g.add(k);
    return g;
  }

  /** Truhe mit Faji-Splitter: ein Kristall hat den Deckel durchwachsen (früher leuchtete die ganze Kiste flach violett) */
  private shardCrate(): Group {
    const g = this.lootCrate(), k = fajiCrystal();
    k.scale.setScalar(0.3); k.position.set(0.05, 0.5 + CRYSTAL_FOOT * 0.3 - 0.06, -0.04); k.rotation.set(0.1, 0.7, -0.12);
    g.add(k);
    return g;
  }

  private spawnCrate(x: number, z: number, gold: number, shard: boolean) {
    const m = shard ? this.shardCrate() : this.lootCrate();
    m.position.set(x, 0, z);
    this.scene.add(m);
    this.crates.push({ mesh: m, x, z, gold, shard, t: 0, glow: 0, foam: Math.random() * 0.5 });
  }

  private updateCrates(dt: number) {
    const p = this.player;
    for (const c of this.crates) {
      c.t += dt;
      // Beute treibt zum Schiff (wie in 1.0)
      if (p) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz) || 1; if (d < p.cls.L * 2.2) { const k = Math.min(d, 26 * dt); c.x += (dx / d) * k; c.z += (dz / d) * k; } }
      c.mesh.position.set(c.x, this.env.heightAt(c.x, c.z) - 0.06, c.z);
      c.foam += dt; if (c.foam > 0.5) { c.foam = 0; battleFx().collar(c.x, c.z, 3); }
      c.mesh.rotation.set(Math.sin(c.t * 1.3) * 0.2, c.t * 0.3, Math.cos(c.t) * 0.2);
      if (c.shard && p && Math.hypot(p.x - c.x, p.z - c.z) < 260) c.glow = seaHalo(c.x, c.mesh.position.y + 0.9, c.z, dt, c.glow, 0.62);
      if (p && Math.hypot(p.x - c.x, p.z - c.z) < p.cls.W + 6) {
        c.t = -1;
        this.hooks.loot(c.gold, c.shard);
        // 4.9.8c-3: Treibgut bringt Planken für die Plankenkiste (höchstens bis zum vollen Bestand)
        const pl = p.hullDamage.addPlanks(HULL_DAMAGE.flotsamPlanks);
        if (pl > 0) this.overlay.number(new Vector3(c.x, 4.2, c.z), `+${pl} Planken`, 'info');
        if (c.shard) audio.play('shard');
        this.overlay.number(new Vector3(c.x, 3, c.z), c.shard ? 'Faji-Splitter!' : `+${c.gold} Gold`, c.shard ? 'info' : 'gold');
      }
      if (c.t > 120) c.t = -1;
      if (c.t < 0) c.mesh.removeFromParent();
    }
    keepIf(this.crates, (c) => c.t >= 0);
  }

  // ---------- Entern ----------

  /** Gegner, das gerade geentert werden kann */
  /** Angeschlagen genug zum Entern? */
  isWeak(e: EnemyShip) {
    const s = e.ship;
    return s.disabled || s.hull < s.maxHull * 0.35 || s.crew < 0.3 || (e.role === 'haendler' && s.hull < s.maxHull * 0.6);
  }

  boardable(): EnemyShip | null {
    const p = this.player;
    // wie in 1.0: kein Tempolimit, angeschlagene Schiffe (unter 35 %) in Reichweite
    if (!p) return null;
    let best: EnemyShip | null = null, bd = Infinity;
    for (const e of this.enemies) {
      const s = e.ship;
      if (e.companion || !s.alive || s.sinking > 0) continue;
      // 4.9: Kopien geteilter Gegner entert nur, wer sie steuert (der Besitzer); Mitspieler-Schiffe nie
      if ((e.shared && !e.shared.owner) || e.peer) continue;
      if (!this.isWeak(e)) continue;
      // 6.0: einem Havaristen hilft man längsseits; entern lässt er sich erst, wenn der Spieler ihn angegriffen hat
      if (e.ev?.role === 'havarist' && !e.provoked) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < (s.cls.L + p.cls.L) / 2 + 20 && d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /**
   * Erobertes Schiff: die Prise wird versenkt, die Beute treibt herüber.
   * Belohnung und Legenden-Sieg vergibt das Spiel über onBoardWon – nicht zusätzlich als „versenkt“
   * (sonst zählte eine geenterte Legende gleichzeitig als Sieg und als Revanche).
   */
  capture(e: EnemyShip) {
    const bt = e.battle && e.battle.side < 2 ? this.battles.find((x) => x.id === e.battle!.id) : undefined;
    if (bt && e.battle) { bt.engaged = true; if (!e.countedSunk) { e.countedSunk = true; bt.stats.sunk[e.battle.side as 0 | 1]++; } }
    e.captured = true;
    e.boarded = false;
    e.ship.hull = 0;
    e.ship.sinking = 0.01;
    // Doppelspiel in einer Seeschlacht: auch die Prise bringt den Doppel-Loot
    const lootK = bt && judgeBattle(bt.stats).kind === 'both' ? REP.both.lootMult : 1;
    audio.play('sink', 0.8, e.ship);
    this.debris?.wreck(e.ship.x, e.ship.z, e.ship.cls.L * 0.6, e.ship.cls.W, e.ship.heading, e.ship.look.hull);
    this.spawnCrate(e.ship.x, e.ship.z, Math.round((90 + e.level * 34) * lootK * (1 + Math.max(0, SHIP_CLASSES.indexOf(e.ship.cls)) * 0.25) * (e.role === 'legende' ? 4 : e.role === 'haendler' ? 2.8 : 1.2)), e.role === 'legende' || lootK > 1 || Math.random() < 0.18);
  }

  // ---------- Faji auf See ----------

  // ---------- 4.9: Kräfte am Steuerrad (Formen, Geistes-Faji; Regeln in data/seaArts.ts, Darstellung in der Seewelt) ----------

  /** Ziel einer Form am Steuer: das angewählte Schiff (wenn treffbar und in Reichweite), sonst das nächste treffbare Schiff */
  /**
   * Ziel einer Kraft am Steuer: 4.91 – das angewählte Schiff (Tab/Klick, Zielrahmen) bis `range`; ist es weiter weg, steht sein Abstand in
   * `lockFar` (die Kraft wird nicht verschwendet). Ohne Anwahl das nächste treffbare Schiff im Kegel voraus (±`cone` rad), sonst das nächste
   * im Umkreis.
   */
  pickArtTarget(range: number, cone = 0.85): EnemyShip | null {
    const p = this.player;
    this.lockFar = 0;
    if (!p) return null;
    const t = pickHelmTarget(p, this.aimTarget, this.enemies, range, cone, (e) => this.playerMayHarm(e), this.lockRes);
    this.lockFar = this.lockRes.far;
    return t;
  }
  private readonly lockRes = { far: 0 };

  /** 4.91: Abstand des angewählten Schiffs, wenn es für eine Kraft am Steuer zu weit weg war (0 = in Reichweite bzw. keins) */
  lockFar = 0;

  /** 4.91: Mittelpunkt der feindlichen Flotte um ein Ziel (treffbare Schiffe bis `r` m um das Ziel) – schreibt in `out` */
  fleetCenter(t: EnemyShip, r: number, out: { x: number; z: number }): { x: number; z: number } {
    let sx = 0, sz = 0, n = 0;
    for (const e of this.enemies) {
      const s = e.ship;
      if (e.companion || e.fleetId || !s.alive || s.sinking > 0 || !this.playerMayHarm(e)) continue;
      if (Math.hypot(s.x - t.ship.x, s.z - t.ship.z) > r) continue;
      sx += s.x; sz += s.z; n++;
    }
    out.x = n ? sx / n : t.ship.x; out.z = n ? sz / n : t.ship.z;
    return out;
  }

  /** Treffbare Schiffe im Umkreis (Beben, Willensdruck) – in `out` */
  harmableAround(x: number, z: number, r: number, out: EnemyShip[]): EnemyShip[] {
    out.length = 0;
    for (const e of this.enemies) {
      const s = e.ship;
      if (e.companion || e.fleetId || !s.alive || s.sinking > 0 || !this.playerMayHarm(e)) continue;
      if (e.peer && !e.peer.mmo) continue;
      if (Math.hypot(s.x - x, s.z - z) <= r) out.push(e);
    }
    return out;
  }

  /** Treffer einer Kraft des Spielers auf ein Schiff (Zahl, Enterphase, Untergang; Mitspieler und geteilte Kopien über den Shard) */
  artHit(e: EnemyShip, dmg: number, style: 'elem' | 'crit' = 'elem'): number {
    if (!e.ship.alive || e.ship.sinking > 0) return 0;
    if (e.peer?.mmo) { if (e.peer.harm) this.hooks.peerHit?.(e, dmg); return 0; }
    const was = e.ship.disabled;
    if (e.power && !e.provoked && !e.companion && !this.isTeamShip(e)) e.provoked = true;
    const real = e.ship.damage(dmg, 'kugel', null, 'hull', this.player?.penTier ?? 3);
    if (real > 0) this.overlay.number(new Vector3(e.ship.x, e.ship.model.deckY + 6, e.ship.z), real, style);
    e.lastPlayerHit = this.clock;
    if (!was && e.ship.disabled) this.onDisabled(e, true);
    if (!e.ship.alive) this.sink(e.ship);
    return real;
  }

  private nearest(range: number): EnemyShip | null {
    const p = this.player;
    if (!p) return null;
    let best: EnemyShip | null = null, bd = range;
    for (const e of this.enemies) { if (e.companion || !e.ship.alive) continue; const d = Math.hypot(e.ship.x - p.x, e.ship.z - p.z); if (d < bd) { bd = d; best = e; } }
    return best;
  }

  private inRange(range: number) {
    const p = this.player!;
    return this.enemies.filter((e) => !e.companion && e.ship.alive && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) < range);
  }

  /** Mitte eines Schiffs auf Deckhöhe (dort schlagen Faji-Kräfte ein) */
  private deckPos(sh: Ship) { return new Vector3(sh.x, sh.model.deckY * 0.6, sh.z); }

  /** Geschoss von a nach b (Meteor aus dem Himmel, Druckschlag übers Wasser), ruft am Ziel done() */
  private shoot(from: Vector3, to: Vector3, el: Element, size: number, dur: number, arc: number, done: () => void) {
    this.shots.push({ size, drawn: 1, from: from.clone(), to: to.clone(), t: 0, dur, arc, trail: el, done });
  }

  private updateShots(dt: number) {
    for (const s of this.shots) {
      s.t += dt;
      const k = Math.min(1, s.t / s.dur), q = SHOT_P.lerpVectors(s.from, s.to, k);
      q.y += Math.sin(k * Math.PI) * s.arc;
      // Kopf, Flammen- bzw. Schleierschweif und Ruß in der Signatur des Elements; Tempo aus der Bahn
      const vy = (s.to.y - s.from.y + Math.cos(k * Math.PI) * Math.PI * s.arc) / s.dur;
      s.drawn = elementComet(s.trail, q.x, q.y, q.z, (s.to.x - s.from.x) / s.dur, vy, (s.to.z - s.from.z) / s.dur, s.size, dt, s.drawn);
      const hot = s.trail === 'meteor' || s.trail === 'feuer';
      if (Math.random() < dt * 50) {
        this.sparks.emit(3, q.x, q.y, q.z, { speed: 2, up: 1, life: 0.7, color: new Color(ELEMENT_COLORS[s.trail]).multiplyScalar(2.2), gravity: hot ? -2 : 0, spread: 0.8 });
        if (hot) this.smoke?.puff(q.x, q.y, q.z, { n: 1, size: 2.5, grow: 6, life: 2.4, tone: 0.2, vy: 1, spread: 1, rise: 0.4, alpha: 0.7, glow: 0.8 });
      }
      if (k >= 1) s.done();
    }
    keepIf(this.shots, (s) => s.t < s.dur);
  }

  /**
   * Wirkung einer Fähigkeit auf See. Liefert false, wenn kein Ziel da ist.
   * Jede Kraft trifft mit ihrer eigenen Effektsprache in Schiffsgröße: Blitze aus dem Himmel, fallende Meteore,
   * Felsen aus dem Meer, Strudel, Druckwellen, fliegende Klingenhiebe.
   */
  castSea(a: ActiveDef, level: number, power: number): boolean {
    const p = this.player;
    const kind = a.sea;
    if (!p || !kind) return false;
    const el = a.el;
    const color = ELEMENT_COLORS[el];
    // stärkere Kräfte (Ultimates) treffen auf See auch härter
    const mult = Math.min(3, Math.max(0.75, a.dmg(level) / 1.6));
    const dmg = power * (1.4 + level * 0.3) * mult;
    const big = a.ult ? 1.35 : 1;
    const hit = (e: EnemyShip, d: number) => {
      if (!e.ship.alive) return;
      if (e.peer?.mmo) { if (e.peer.harm) this.hooks.peerHit?.(e, d); return; }
      const was = e.ship.disabled;
      const real = e.ship.damage(d, 'kugel', null);
      this.overlay.number(new Vector3(e.ship.x, e.ship.model.deckY + 6, e.ship.z), real, a.ult ? 'crit' : 'elem');
      e.lastPlayerHit = this.clock;
      if (!was && e.ship.disabled) this.onDisabled(e, true);
      else if (was && e.ship.noKill && e.ship.disabledFor >= 2 && this.clock - (e.noKillHint ?? -99) > 8) { e.noKillHint = this.clock; this.hooks.message('Dieses Schiff geht durch Kräfte nie unter – nur Entern besiegt es!'); }
      if (!e.ship.alive) this.sink(e.ship);
    };
    const own = new Vector3(p.x, p.model.deckY + 1.5, p.z);
    switch (kind) {
      case 'salvo': {
        const t = this.nearest(160);
        const yaw = t ? Math.atan2(t.ship.x - p.x, t.ship.z - p.z) : p.heading;
        const n = a.shape === 'dash' ? 12 : 8;
        for (let i = 0; i < n; i++) {
          const dir = new Vector3(Math.sin(yaw + (i - (n - 1) / 2) * 0.05), 0, Math.cos(yaw + (i - (n - 1) / 2) * 0.05));
          const d = t ? Math.hypot(t.ship.x - p.x, t.ship.z - p.z) : 80;
          const vel = dir.multiplyScalar(BALL_SPEED).setY(0.5 * G * (d / BALL_SPEED));
          this.later((i * 60) / 1000, () => this.spawnBall(new Vector3(p.x, p.model.deckY + 1, p.z), vel, p, dmg * 0.4, 'brand'));
        }
        this.efx.impact(own, 'feuer', 1.2);
        return true;
      }
      case 'freeze': {
        const t = this.nearest(150); if (!t) return false;
        const light = a.shape === 'bolt';
        t.ship.frozen = (light ? 2 : 4) + level;
        this.seaWave(t.ship, '#8FE8FF');
        this.efx.impact(this.deckPos(t.ship).setY(0.3), 'eis', (light ? 2.4 : 3.2) * big);
        hit(t, dmg * (light ? 0.7 : 0.5));
        return true;
      }
      case 'strike': {
        const list = a.shape === 'rain' ? this.inRange(170) : [this.nearest(160)].filter((e): e is EnemyShip => !!e);
        if (!list.length) return false;
        list.forEach((e, i) => this.later((i * 180) / 1000, () => {
          this.efx.impact(this.deckPos(e.ship), 'blitz', 3.2 * big);
          this.hooks.shake(0.4);
          hit(e, dmg * (a.shape === 'rain' ? 1.1 : 1.3));
          e.ship.crew = Math.max(0, e.ship.crew - 0.08);
        }));
        return true;
      }
      case 'wind': {
        p.boost = 5;
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), 30, color);
        this.efx.impact(new Vector3(p.x, 0.5, p.z), 'sturm', 3);
        for (const e of this.inRange(70)) { e.ship.x += (e.ship.x - p.x) * 0.3; e.ship.z += (e.ship.z - p.z) * 0.3; }
        return true;
      }
      case 'wave': {
        const list = this.inRange(130); if (!list.length) return false;
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), 60, color);
        for (const e of list) {
          this.seaWave(e.ship, color, true);
          this.efx.impact(this.deckPos(e.ship).setY(0.2), 'flut', 3.2 * big);
          hit(e, dmg * 0.8);
          e.ship.x += (e.ship.x - p.x) * 0.25; e.ship.z += (e.ship.z - p.z) * 0.25;
        }
        return true;
      }
      case 'repair': {
        p.repair(0.3 + level * 0.05);
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), 20, '#7CE07A');
        this.efx.impact(own, 'licht', 2.2);
        this.overlay.number(new Vector3(p.x, 6, p.z), 'Repariert!', 'heal');
        return true;
      }
      case 'ceasefire': {
        const list = this.inRange(160);
        for (const e of list) { e.ship.ceasefire = (a.ult ? 6 : 4) + level; this.efx.impact(this.deckPos(e.ship), 'geist', 2); }
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), 80, color);
        return true;
      }
      case 'reload': {
        p.reloadL = p.reloadR = 0; this.reloadMult = 0.5; this.later((8000) / 1000, () => { this.reloadMult = 1; });
        this.efx.impact(own, el, 1.6);
        return true;
      }
      case 'cleave': {
        // wie in 1.0: der Hieb fliegt zum nächsten Feindschiff und trifft alles auf der Linie
        const t = this.nearest(170);
        if (!t) return false;
        const yaw = Math.atan2(t.ship.x - p.x, t.ship.z - p.z);
        const f = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        const blade = el === 'klinge' || el === 'licht' || el === 'schatten';
        if (blade) {
          // riesige Klingenwelle, bei Kreuzschnitt zwei gekreuzte
          const n = Math.max(1, Math.min(2, a.count ?? 1));
          for (let i = 0; i < n; i++) this.fx.smear(new Vector3(p.x, p.model.deckY + 2, p.z).addScaledVector(f, 10), yaw + (n > 1 ? (i - 0.5) * 0.5 : 0), 0.1, 30 * big, 0.6, color);
        } else {
          // Faust oder Aura: sichtbarer Druckschlag, der übers Wasser fliegt
          this.shoot(own, this.deckPos(t.ship), el, 1.6 * big, 0.35, 2, () => {});
          for (let i = 1; i <= 4; i++) this.later((i * 60) / 1000, () => this.fx.shockwave(new Vector3(p.x, 0.4, p.z).addScaledVector(f, i * 14), 6 + i * 2, color));
        }
        const d0 = Math.hypot(t.ship.x - p.x, t.ship.z - p.z) || 1;
        for (const e of this.inRange(170)) {
          const rel = new Vector3(e.ship.x - p.x, 0, e.ship.z - p.z);
          const along = rel.dot(f);
          const off = rel.clone().addScaledVector(f, -along).length();
          if (along > 0 && off < e.ship.cls.W + 6) {
            this.later((blade ? Math.min(1.5, along / d0) * 200 : 350) / 1000, () => {
              this.seaWave(e.ship, color, level >= 3);
              this.efx.impact(this.deckPos(e.ship), el, 2.4 * big);
              hit(e, dmg * 1.6);
            });
          }
        }
        this.hooks.shake(0.3);
        return true;
      }
      case 'meteor': case 'rain': {
        const list = this.inRange(170); if (!list.length) return false;
        const meteors = kind === 'meteor';
        const per = meteors && a.ult ? 2 : 1;
        let i = 0;
        for (const e of list) for (let k = 0; k < per; k++) {
          const delay = 200 + i++ * 260;
          this.later((delay) / 1000, () => {
            if (!e.ship.alive) return;
            const to = this.deckPos(e.ship).add(new Vector3((Math.random() - 0.5) * e.ship.cls.W, 0, (Math.random() - 0.5) * e.ship.cls.L * 0.5));
            if (meteors) {
              // Meteor stürzt schräg aus dem Himmel, Glut- und Rauchschweif, dann Einschlag mit Krater, Feuer und Splittern
              const away = new Vector3(to.x - p.x, 0, to.z - p.z).normalize();
              const from = to.clone().addScaledVector(away, -90).setY(150);
              this.shoot(from, to, 'meteor', 2.6 * big, 0.85, 0, () => {
                if (!e.ship.alive) return;
                this.efx.impact(to, 'meteor', 3.4 * big);
                this.seaWave(e.ship, '#FF9A3A', true);
                this.debris?.splinters(to.x, to.y, to.z, 0, 0, 14, '#6A4A2A');
                this.hooks.shake(0.6);
                hit(e, dmg / per);
                e.ship.fire = Math.max(e.ship.fire, 8);
              });
            } else {
              this.efx.impact(to, el, 3 * big);
              this.hooks.shake(0.35);
              hit(e, dmg * 0.9);
              if (el === 'feuer') e.ship.fire = Math.max(e.ship.fire, 6);
            }
          });
        }
        return true;
      }
      case 'still': {
        const list = this.inRange(160);
        for (const e of list) { e.ship.frozen = a.ult ? 5 : 4; e.ship.ceasefire = 3; this.efx.impact(this.deckPos(e.ship), el, 2.6); }
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), 120, color);
        this.efx.impact(own, el, 2.5);
        return true;
      }
      case 'shock': {
        // Druckwelle ums eigene Schiff: trifft alle nahen Schiffe und stößt sie weg
        const r = a.ult ? 140 : 95;
        const list = this.inRange(r); if (!list.length) return false;
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), r * 0.7, color);
        this.efx.impact(new Vector3(p.x, 0.4, p.z), el === 'klinge' ? 'sturm' : el, 2.6 * big);
        for (const e of list) {
          const d = Math.hypot(e.ship.x - p.x, e.ship.z - p.z) || 1;
          this.later(((d / r) * 300) / 1000, () => {
            this.seaWave(e.ship, color, !!a.ult);
            this.efx.impact(this.deckPos(e.ship), el, 2 * big);
            hit(e, dmg * (a.count && a.count > 1 ? 1.2 : 1));
            e.ship.x += ((e.ship.x - p.x) / d) * 14; e.ship.z += ((e.ship.z - p.z) / d) * 14;
            if (a.status === 'stun') e.ship.frozen = Math.max(e.ship.frozen, 1.5);
          });
        }
        this.hooks.shake(0.5);
        return true;
      }
      case 'brace': {
        // Faji-Panzer ums eigene Schiff
        p.shield = Math.max(p.shield, (a.dur ?? 5) + 2);
        p.shieldK = a.buff?.invuln ? 0.9 : Math.min(0.8, Math.max(0.45, a.buff?.reduce ?? 0.5));
        if (a.heal) p.repair(a.heal * 0.5);
        this.fx.shockwave(new Vector3(p.x, 0.4, p.z), p.cls.L, color);
        this.efx.impact(own, el, 2);
        this.overlay.number(new Vector3(p.x, p.model.deckY + 7, p.z), 'Faji-Panzer!', 'info');
        return true;
      }
      case 'barrage': {
        const t = this.nearest(140); if (!t) return false;
        const n = 7;
        for (let i = 0; i < n; i++) this.later((i * 90) / 1000, () => {
          if (!t.ship.alive) return;
          const to = this.deckPos(t.ship).add(new Vector3((Math.random() - 0.5) * t.ship.cls.W, Math.random() * 3, (Math.random() - 0.5) * t.ship.cls.L * 0.6));
          this.shoot(own.clone().add(new Vector3((Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3)), to, el, 0.9, 0.25, 1, () => {
            this.fx.shockwave(to.clone().setY(0.6), 5, color);
            this.efx.impact(to, el, 1.2);
            if (Math.random() < 0.5) this.debris?.splinters(to.x, to.y, to.z, 0, 0, 4, '#6A4A2A');
            hit(t, (dmg * 1.5) / n);
          });
        });
        this.hooks.shake(0.25);
        return true;
      }
      case 'quake': {
        // Felsen brechen unter dem Schiff aus dem Meer und halten es fest
        const t = this.nearest(150); if (!t) return false;
        const at = this.deckPos(t.ship).setY(0.2);
        this.efx.impact(at, 'erde', 3.2 * big);
        this.seaWave(t.ship, '#C9A26B', true);
        t.ship.frozen = Math.max(t.ship.frozen, 2.5);
        this.debris?.splinters(at.x, t.ship.model.deckY, at.z, 0, 0, 10, '#6A4A2A');
        this.hooks.shake(0.45);
        hit(t, dmg * 1.25);
        return true;
      }
      case 'pull': {
        // Strudel beim nächsten Schiff: zieht alle Schiffe in der Nähe zusammen und zerrt am Rumpf
        const t = this.nearest(160); if (!t) return false;
        const c = new Vector3(t.ship.x, 0.3, t.ship.z);
        const list = this.enemies.filter((e) => !e.companion && e.ship.alive && Math.hypot(e.ship.x - c.x, e.ship.z - c.z) < (a.ult ? 90 : 60));
        this.efx.impact(c, el, 3.4 * big);
        this.fx.shockwave(c, a.ult ? 40 : 28, color);
        for (const e of list) {
          e.ship.x += (c.x - e.ship.x) * 0.45; e.ship.z += (c.z - e.ship.z) * 0.45;
          e.ship.frozen = Math.max(e.ship.frozen, a.ult ? 3 : 1.8);
          for (let k = 0; k < 3; k++) this.later((300 + k * 350) / 1000, () => hit(e, dmg * (a.ult ? 0.5 : 0.35)));
        }
        this.hooks.shake(0.4);
        return true;
      }
      case 'poison': {
        const t = this.nearest(150); if (!t) return false;
        this.efx.impact(this.deckPos(t.ship), 'gift', 3.2);
        t.ship.crew = Math.max(0, t.ship.crew - 0.3);
        t.ship.ceasefire = Math.max(t.ship.ceasefire, 3 + level);
        for (let k = 0; k < 4; k++) this.later((400 + k * 600) / 1000, () => hit(t, dmg * 0.3));
        return true;
      }
    }
    return false;
  }

  clear() {
    this.dropSpawns();
    // auch Lebensbalken, Beutekisten und Faji-Wellen entfernen (blieben sonst nach dem Untergang stehen)
    for (const e of this.enemies) { e.ship.dispose(); this.overlay.setBar(e, null, -1, false, null as unknown as Camera); }
    this.enemies = [];
    for (const b of this.balls) b.mesh.removeFromParent();
    this.balls = [];
    for (const c of this.crates) c.mesh.removeFromParent();
    this.crates = [];
  }
}
