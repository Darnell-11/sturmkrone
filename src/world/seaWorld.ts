import { ANKER_DUMMIES, ANKER_NPC } from '../data/ankerIsland';
import { audio } from '../audio/audio';
import type { SoundPlace } from '../audio/islandSoundscape';
import type { TroopFoe, TroopSquad, TroopWorld } from '../entities/troops/squad';
import { TroopRenderer } from '../entities/troops/troopRender';
import { navForIsland, releaseNavForIsland } from '../ai/navGrid';
import {
  Color,
  Fog,
  Group,
  MathUtils,
  Matrix3,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Sphere,
  Vector3,
  type Camera,
  type InstancedMesh,
  type Intersection,
  type Line,
} from 'three';
import { CAM_STAGES, FOOT_CAM, INTERIOR_CAM, PivotSmoother, ShoulderCamRig, camStageOf, walkYawOf } from '../graphics/shoulderCamRig';
/** 4.93A-Fix: Bezug des Spieler-Zooms zu Fuß (bisheriger Standardabstand, m) – die 4-Stufen-Kamera skaliert ihren Abstand damit */
/** 4.9.8c-8: Segel-Sicht an Deck – Deckkraft eines verdeckenden Tuchs, Dicke der Prüfplatte (m, Bauch), Blend-Tempo (1/s) */
export const SAIL_SIGHT = { ghost: 0.22, depth: 1.4, rate: 7 } as const;
const _sailInv = new Matrix4();
const _sailA = new Vector3();
const _sailB = new Vector3();
const FOOT_DIST_REF = 6.5;
import { SeaSpray } from './seaSpray';
import { ShipLightRig } from '../render/shipLights';
import type { Input } from '../core/input/input';
import type { StyleId } from '../data/animations';
import { randomLook, sanitizeLook, type CharacterLook, type NpcRole } from '../data/characterParts';
import { CAMERA_PLANES, type QualityConfig } from '../data/qualityTiers';
import { HOME_SPAWN, ORKAN, ORKAN_CAM, ORKAN_DOCK_MSG, orkanDockBlocked, WORLD_SCALE } from '../data/world';
import { visibleSeaDepth } from '../data/oceanLook';
import { showLimit } from '../render/lodBand';
import { WATER_RESCUE, pierLandEnd, playerWaterY, rescueKind } from '../data/waterWalk';
import { FLAGSHIP, GRADES, TUTORIAL } from '../data/prologue';
import { buildOccFlag, updateOccFlag, type OccFlag } from './occupationFlag';
import { highestTower } from '../raid/raidSites';
import { PrologueLive, type PrologueHost, type PrologueUi } from './prologueLive';
import type { WorldGates } from '../story/tutorialInstance';
import { SharedPresence, type PresenceHost } from './sharedPresence';
import { MmoLive, type MmoLiveHost } from './mmoLive';
import { PartyMarkers } from './partyMarkers';
import { SharedEntities } from './sharedEntities';
import { RemoteActionFx } from './remoteActionFx';
import { swingCode, chainStage, SWING_CODE } from '../combat/actionBroadcast';
import type { EntKillNet } from '../net/mmoProtocol';
import { elementVoice, formVoiceLayer } from '../audio/classVoices';
import { SEA_ART, SEA_GEIST, SEA_ULT, helmTravel, seaArtCd, seaArtDamage, seaFamily, seaGeistDamage, seaUltAnchor, PRIEST_FLEET_BLESS } from '../data/seaArts';
import { SEA_CINE_SCALE } from '../graphics/formCinema';
import { ART_ACTIONS, GEIST_ACTIONS, HELM_GEIST_ACTIONS, type ActionId } from '../data/actions';
import { ARENA, ARENA_DEMO, KINO_PHASE_CHIPS, LEGEND_STAGE_CHIPS, arenaTargets, seaCameraPose, type ArenaCam, type ArenaKind, type ArenaPart } from '../data/showcaseArena';
import type { MmoClient } from '../net/mmoClient';
import type { PlayerState } from '../net/mmoProtocol';
import { rideToWorld, safeZoneAt, worldToRide, type PartyStance } from '../net/partyRules';
import { safeZones } from '../social/safeZones';
import type { BotWorld } from '../net/shardBots';
import { chartAround, seedStartCharts, seeRange, type ChartZone } from './mapDiscovery';
import { MEGA_BY_ID, clearDistrict, commanderRoam, commanderShouldAppear, districtWorld, districtsToWake, isMegaId, megaFromSave, megaLevel, megaToSave, newMegaRuntime, type MegaId, type MegaRuntime, type MegaSaveState } from '../data/megaIslands';
import { FAST_TRAVEL, findBerth } from './fastTravel';
import type { CharacterAssets } from '../entities/character/assets';
import { LAMP_LOOK, LampPool, lampShared } from '../render/lamps';
import { TalkLights } from './talkLights';
import { lampShadowCull } from '../render/lampShadowCull';
import { installMatrixSkip } from '../render/matrixSkip';
import { GlowSystem, glowHub, makeEmitter, tiltPool, type GlowPlaced } from '../render/glow';
import { assetPool } from '../core/assetStreamingPool';
import { forgeUpgrade, TERRAIN_2K_BYTES, TERRAIN_2K_KINDS } from '../graphics/pbrMaterialForge';
import { godRayShared } from '../render/renderer';
import { Character } from '../entities/character/character';
import { CLOTH_WIND, type HandPoseId } from '../data/characterRig';
import { shieldFor, weaponsFor } from '../entities/character/weapons';
import { heroWeaponOf, holdHeroWeapon, streamHeroSabre, type HeroWeaponId } from '../entities/character/heroWeapons';

/** 4.8B: Darstellungsstile, deren Waffe ein Mitspieler sichtbar tragen kann */
const REMOTE_STYLES: readonly StyleId[] = ['faust', 'saebel', 'langklinge', 'zweihaender', 'doppel', 'effekt'];
/** 4.9.5b: Halter-Kennung der Meshy-Waffe je Pool-Figur der Mitspieler (`holdHeroWeapon`) */
const mmoHolders = new WeakMap<object, string>();
let mmoHolderN = 0;
const mmoHolder = (c: object): string => { let k = mmoHolders.get(c); if (!k) { k = `mmo:${mmoHolderN++}`; mmoHolders.set(c, k); } return k; };
import { villagerLook } from '../life/castLook';
import { TownFolk } from '../life/townFolk';
import { CargoView } from '../life/cargoView';
import { HarborLife } from '../life/harborLife';
import { IslandLife } from '../life/islandLife';
import type { Porters } from '../life/porters';
import { HarborMasterNpc } from './harborMaster';
import { harborPartner, officerPartner, TalkStage, townPartner, type TalkPartner } from './talkStage';
import { TALK_CAM } from '../graphics/talkCam';
import { HARBOR_MASTER } from '../fleet/harborMasterSpot';
import { lifePauseNext } from '../life/lifeRules';
import { IslandWildlife } from '../life/islandWildlife';
import { faunaState, type FaunaState } from '../life/lifeRules';
import { weatherMode } from '../life/npcSchedule';
import { LIFE_BLUEPRINTS } from '../data/lifeBlueprints';
import { PlayerFoot } from '../entities/player/playerFoot';
import { addOutlinesSteps } from '../render/outline';
import { toonShared } from '../render/toon';
import { GearAura } from '../graphics/gearAura';
import { disposeObject, markShared } from '../render/dispose';
import { HorizonLayer } from './islandHorizon';
import { buildBlueprints, islandForm, shapeOf, walkOf, type IslandBlueprint } from './islandBlueprint';
import { WorldStreamer, type StreamHost } from './worldStreamer';
import { EDGE_WARNING, applyEdgeDrift, clampToHardRadius, edgeWarningLevel, newEdgeZone } from './stormEdge';
import { Environment, type EnvState } from './environment';
import { BIOLUM_HOUR, SeaGlowLive } from './seaGlowLive';
import { glowNightK, type BiolumNews } from './biolum';
import { coastK, deckHeight, IslandGround, type Blocker, type WalkIsland } from './islandGround';
import { BLEND_ARM, CINE_ARM, CameraBlend, DampedValue, dynamicFovExtra, FocusPulse, FOOT_ARM, HitShake, navalFrame, NearFade, orbitBlend, SEA_ARM, SpringArm, SwellFollow, YARD_ARM, smoothK, type CameraWorld, type NavalFrame } from '../graphics/cameraRig';
import { deckGlide, deckGlideShape } from '../graphics/deckGlide';
import { helmOffset } from './deckSwap';
import { FactionWarEngine, NationRegistry, cleanFactionWar, warWorldFromDefs, type FactionWarState, type WarNotice } from './factionWarEngine';
import { FactionWarLive } from './factionWarLive';
import { factionBanner } from './factionArch';
import { factionRole } from './factionMats';
import { HORDE_DMG, hordePalette } from '../raid/horde';
import { baseFov } from '../render/lens';
import type { IslandShape } from './ocean';
import { ParticleSystem, type EmitOpts } from './particles';
import { hashId, seeded } from './waves';
import { SITES } from '../data/settlements';
import { setSiteNight } from './architecture';
import { lampPhase, paneCount } from '../render/lampPhase';
import { Scatter, type VegChunk } from './vegetation';
import { harborLoad, loadHarbor496d, type HarborAssets } from './harbor496d';
import { SkirmishLive, type SkirmishIsland } from '../raid/skirmishLive';
import type { AssaultHost } from '../raid/assault';
import type { RaidHooks } from '../raid/raidHooks';
import { ankerBuild, ankerShell, type AnkerTown } from './anker/ankerTown';
import { Object3D, type BufferGeometry, type Material, type Texture } from 'three';

/** Netz, Linie, Punkte oder Instanz-Netz mit Geometrie (für das Vorrechnen der Begrenzungskugeln) */
type BoundsHolder = Object3D & { geometry: BufferGeometry; isInstancedMesh?: boolean; boundingSphere?: unknown; computeBoundingSphere?: () => void };
import { IslandFauna } from './fauna';
import { texDetail } from '../render/texDetail';
import type { IslandStyle } from '../data/regions';
import { CombatFx } from '../combat/fx';
import { ActionFx } from '../combat/actionFx';
import { FORM_NODES } from '../data/classes';
import { ACTION_STYLES, actionStyleOf, type ActionStyleId } from '../data/actionStyles';
import { WILL } from '../data/fajiArts';
import type { FighterView } from '../ui/fighterHud';
import { AnimeImpactRig } from '../graphics/animeImpactRig';
import { UltimateCinematics, kickDirection, makeAnchors, makeCam, reachTarget, type CineSight, type UltimateCinematic } from '../graphics/ultimateCinematics';
import { sightGridHit, sightGridOf } from '../graphics/sightGrid';
import { CataclysmFx } from '../combat/cataclysmFx';
import { loadVfxMeshes, vfxMeshesReady } from '../graphics/vfxMeshes';
import { streamGearModels } from '../entities/character/gear/glbGear';
import { AnimeVfxForge, bu } from '../graphics/animeVfxForge';
import { CataclysmDirector } from './cataclysmDirector';
import { createFighter, type FighterState } from '../combat/actionCombatEngine';
import { skyfallShift, type ShipFootprint } from '../combat/skyfallClearance';
import type { ActionHit, ActionMove, ActionSkill, UltimateSpec } from '../data/actionKit';
import { decisiveHit, formCinema, geistCinema, hitReach, projectileTime, type FormCinema } from '../graphics/formCinema';
import { DIRECTOR_PHASES, DIRECTOR_TIMELINES, EndgameDirector, SABRE_ULT, autoActionOf, directorTimeline, formTimeline, isKinoStyle, isSabreStyle, stageAt, ultimateActionOf, type DirectorTimeline } from '../graphics/endgameDirector';
import { SABRE_COMBO, SABRE_CRY, SABRE_KIT, SABRE_SFX, SABRE_TUNING, danceRate } from '../data/sabreForms';
import { loadSabreVfx } from '../graphics/vfxMeshes';
import { bearingTo, cannonStationFor, combatModeOf, stationSide, type CannonStation, type CombatMode } from '../combat/combatModes';
import { CombatSystem } from '../combat/combat';
import type { LootDrop } from '../data/loot';
import { eventAllowed, WorldEvents } from './events';
import { ENEMIES, type EnemyKind } from '../data/combat';
import type { Faction } from '../core/save/types';
import type { CombatOverlay } from '../ui/combatOverlay';
import type { Enemy } from '../entities/enemy';
import { pointAt, polyLength } from './riftMath';
import type { MapTopo } from '../ui/map/mapMarks';
import { FajiController } from '../faji/fajiController';
import type { SkillState } from '../core/save/types';
import { Ship, type SeaEnv } from '../entities/ship/ship';
import { gmSweepProps, goldMasterTierStale, requestGoldMaster, retierGoldMaster, setGoldMasterTier } from '../entities/ship/goldMasterModel';
import { hasGoldMaster } from '../data/shipGoldMaster';

/** 4.9.8c-2: fremde Gold-Master-Schiffe laden das Modell erst in diesem Abstand zum eigenen Schiff (m) */
const GM_FOREIGN_NEAR = 350;
import { buildShip } from '../entities/ship/shipBuilder';
import { pumpShipSplits } from '../entities/ship/shipSplit';
import { TargetLockLive, type TargetHost } from './targetLockLive';
import { TARGET, aimYaw } from '../combat/targetLock';
import { visualKey } from '../data/shipVisuals';
import type { ShipEvolution } from '../data/shipEvolution';
import { AMMO, AMMO_IDS, DEFAULT_SHIP_LOOK, FLAGS, factionShipLook, SEA_SPEED, SHIP_CLASSES, TITLE_SHIP, type AmmoId, type FlagId, type ShipLook } from '../data/ships';
import { COSMETIC_QA } from '../data/shipCosmetics';
import { TitleDirector } from './titleDirector';
import { TitleStage } from './titleStage';
import { NavalSystem, type BattleMark, type BattleResult, type EnemyShip } from '../naval/naval';
import { cutsLeft, type AiBoardEnd } from '../naval/aiBoarding';
import { crewHorn, crewThud } from '../crew/crewSound';
import { officerDef } from '../crew/crewOfficers';
import { CompositeGround, DeckGround, type BridgeRt, type DeckLocal, type Ground, type Pier } from './islandGround';
import { MAX_DRY, dryHullSpec, dryInside, toHullSpace, type DryHullSpec } from './dryHull';
import { bilgeSurfaceAt, updateTestHull } from '../entities/ship/testHull';
import { DockingSystem } from './dockingSystem';
import { deckGate, deckWalkHalf, frameHeight, type BoardingPhase } from './docking';
import { berthModeOf } from '../data/berthPlan';
import { fallreepSide, pierTenderSpot, stepTenderHop, TENDER, tenderLabel, type PierTenderSpot, type TenderDir, type TenderHop, type TenderStep } from './tenderBoat';
import { TenderLive, type TenderPose } from './tenderLive';
import { actAt, ELEMENT_COLORS } from '../data/skills';
import { BERNSTEINSEE, REGIONS, regionAt, seaLevelAt, type IslandDef, type RegionDef } from '../data/regions';
import { FACTIONS, marineStance, type FactionId } from '../data/factions';
import { RaidDirector, type RaidEnd, type RaidHostWorld, type RaidView } from '../raid/raidDirector';
import { KaiserLive } from './kaiserLive';
import type { KaiserSaveState } from '../data/kaiserBattle';
import type { KaiserId } from '../data/kaiserIslands';
import { Garrison, makePlayerBanner, playerPalette } from './garrison';
import { beaconFade, GoalBeacon } from './goalBeacon';
import type { RaidWorld } from '../raid/raidWorld';
import type { RaidPartyContext } from '../raid/raidTypes';
import type { LootOwned } from '../raid/raidLoot';
import { MARINE_SERVICE_STANDING } from '../raid/raidRules';
import { SmokeSystem, type PuffOpts } from './smoke';
import { HearthSmoke } from '../vfx/hearthSmoke';
import { setShipFxHost } from '../entities/ship/shipEffects';
import { flipbooks } from '../render/vfxFlipbookPool';
import { battleFx } from '../vfx/battleFx';
import { crystalGlow } from '../vfx/elementVfx';
import { fajiCrystal } from './fajiCrystal';
import { groundSigns } from '../vfx/groundSigns';
import { aaaVfx } from '../vfx/aaaVfxPools';
import { setElementPool, setElementSmoke } from '../faji/elementFx';
import { distToSegment, wrapAngle } from '../core/mathUtil';
import { fmtDist } from '../core/format';
import { DebrisSystem } from './debris';
import { DamageControlLive, type DamageLiveHost } from './damageControlLive';
import { BOARD_X } from '../crew/crewBoarding';
import { CrewDeck, type CrewDeckHost } from '../crew/crewDeck';
/** 5.0a: Befehlsrad offen – die Seekamera dreht nicht */
const NO_LOOK = { x: 0, y: 0 } as const;
import type { CrewCommand } from '../crew/crewCommand';
import type { RailArchetype } from '../crew/crewData';
import type { ShipDamageNet } from '../net/mmoProtocol';
import { islandLabel, styleKit, type StyleKit } from './islandStyle';
import { build600Steps, emptySink } from './islands600/build600';
import { hasInnerWater, lagoonShore } from './islands600/island600';
import { chartHills, horizon600 } from './islands600/horizon600';
import { glowBay, type Mark } from './islands600/plan600';
import { propField, type Prop600 } from './islands600/props600';
import { grassCarpet } from './grassCarpet';
import { loadKit600 } from './islands600/kit600';
import { kitProbe } from './kitProbe';
import { flyFlags, hoist, updateMastFlags } from './islands600/flags600';
import type { Sprite } from 'three';
import type { TexUpload } from '../naval/naval';
import { ABYSS_LAIR, SeaBoss } from '../naval/seaBoss';
import { SEA } from '../naval/seaState';
import { WorldEventsLive } from './worldEventsLive';
import { TreasureHuntView, MAX_SITES, type HuntSiteView } from './treasureHunt';
import { DIRECTOR, HUNT } from '../data/seaEvents';
import type { FarSite } from './farBattle';
import { nationFlare } from './worldEventView';
import type { SupplyFront, WorldEvent } from './worldEventDirector';
import type { WorldEventState } from './worldEventDirector';
import { mergeByMaterialSteps } from './town';
import { updateBeams } from './lighthouseBeam';
import { updateFountains } from './fountain';
import { SeaLife } from './life';
import { windShared } from '../render/wind';
import { SeaFauna, type SeaFaunaCtx } from './seaFauna';
import { warmupExtras, warmupHeroWorld, warmupRest, warmupShaders } from '../core/warmup';
import { clamp01 } from '../core/mathUtil';
import type { WebGLRenderer } from 'three';
import { VILLAGE_NPCS, type TownNpcDef } from '../data/quests';
import { SKYFALL_ULTIMATE } from '../data/cataclysms';
import { CABIN_MIRROR, cabinMirrorX } from '../gear600/cabinMirror';
/** 4.9.8c-2: Laternenlicht im Unterdeck (Kajütenlicht-Anker): Höhe unter der Deckendecke, Spielraum zu Heck und Bug, Nachführen (1/s), Stärke */
const LOW_DECK_LAMP = { below: 0.75, aft: 4, fore: 1.8, follow: 2.5, intensity: 5 } as const;

// Feste Partikelfarben (die Partikel kopieren die Farbe – so entsteht pro Bild kein neues Objekt)
/** 4.7A: Eingabe, solange der Prolog Regie führt (die Figur steht, die Kamera gehört der Regie) */
const HELD_ZERO = { x: 0, y: 0 };
const HELD_EDGES: readonly number[] = [];
const HELD_INPUT = {
  pressed: () => false, down: () => false, move: () => HELD_ZERO, lookDelta: () => HELD_ZERO, lookAxis: () => HELD_ZERO,
  zoomDelta: () => 0, click: () => null, consumeAttack: () => false,
  // 4.9.6c-2: Gangart-Flanken der Umschalt-Taste (keine) und Kombi-Zähler – sonst bricht die Fußfigur bei festgehaltener Eingabe ab
  gaitEdges: () => HELD_EDGES, shiftComboSeq: 0, lastDevice: 'keyboard',
} as unknown as Input;
/** 4.7A: Kennung des Kurogane-Stoßtrupps der Einführung */
export const TUTORIAL_RAID_TAG = 'einfuehrung:kurogane';
const FOAM_COL = new Color(0.95, 0.98, 1);
/** Gischt am Leib des Tiefenschlunds (ein geteiltes Wertepaket, je Bild nichts Neues) */
/** 4.7D: Funken an Bodos Amboss, Mündungsfeuer und Rauch des Kurogane-Überfalls */
const FORGE_SPARK = new Color(3.2, 1.7, 0.5);
const FORGE_GLOW = new Color(3.4, 1.2, 0.3);
const ASSAULT_FIRE = new Color(3, 1.1, 0.3);
const ASSAULT_SMOKE = new Color(0.16, 0.14, 0.14);
const SPLASH_COL = new Color(0.7, 0.76, 0.82);
/** 4.9.8a-Polish: Spritzerfarbe nach Licht (je Takt neu gesetzt) */
const _splash = new Color();
const WHEEL_L = new Vector3();
const WHEEL_R = new Vector3();
const EMBER_COL = new Color(3.2, 1.3, 0.3);
const CRYSTAL_COL = new Color(1.4, 0.8, 2.4), DOM_P = new Vector3();
/** 4.7B: Lebenslicht der Heilung (Priester, Lebensstrom-Fokus) */
const HEAL_COL = new Color(0.6, 3, 1.2);
const DIG_COL = new Color(0.9, 0.8, 0.6);

/** Gegnerlager je Inselstufe */
const CAMP_BY_LEVEL: EnemyKind[][] = [
  ['matrose', 'matrose', 'musketier'],
  ['matrose', 'matrose', 'schildtraeger', 'musketier'],
  ['matrose', 'schildtraeger', 'musketier', 'fajiwirker', 'matrose'],
  ['matrose', 'schildtraeger', 'musketier', 'fajiwirker', 'schlaeger'],
  ['hauptmann', 'matrose', 'schildtraeger', 'musketier', 'fajiwirker', 'schlaeger'],
];


/** Inselstil einer Region */
const styleOf = (regionId?: string): IslandStyle => REGIONS.find((r) => r.id === regionId)?.style ?? 'tropisch';

type V3 = { x: number; y: number; z: number };

/** Was die Welt von einer Insel dauerhaft weiß: Lage, Größe, Definition und Stilbaukasten (reine Daten, JSON-tauglich bis auf den Stilbaukasten) */
interface IslandSpec { x: number; z: number; r: number; hill: number; palms: number; tower: boolean; def: IslandDef; kit: StyleKit }

/**
 * Alles, was die Darstellung (ACTIVE_HIGH) einer Insel besitzt und beim Abbau freigibt. Lichtquellen und Listen-Einträge werden erst beim Tausch
 * (`commitIsland`) angemeldet und beim Abbau (`disposeIsland`) wieder abgemeldet; dazwischen ist die Insel nur ein Baum ohne Verbindung zur Szene.
 */
interface IslandVis {
  group: Group;
  vegChunks: VegChunk[];
  label: Sprite | null;
  lamps: Mesh[];
  /** Lichtquellen (Hof, Flamme, Bodenlicht): Beschreibung bis zum Tausch, danach `carriers` (Träger für echte Lichter) */
  glows: { list: GlowPlaced[]; ox: number; oz: number }[];
  carriers: Object3D[];
  fauna: { def: IslandDef; x: number; z: number; r: number; trees: V3[]; bushes: V3[]; style: IslandStyle; edge: (a: number) => number } | null;
  entry: { g: Group; x: number; z: number; r: number; id: string } | null;
  /** 6.0: Requisiten der Insel für das gemeinsame Instanz-Feld (`propField`) */
  props: Prop600[];
  /** 6.0: Mastflaggen (färben sich mit dem Besitzer) */
  flags: Mesh[];
  /** Landmarken der Insel (Inselkoordinaten, aus dem Bauplan) */
  marks: readonly Mark[];
  committed: boolean;
  /** Herr, den das Namensschild zeigt (4.5A: wechselt mit der Insel) */
  labelOwner?: string;
}

/** Eine Insel der Hauptkarte: die dauerhaften Daten (`walk` mit Küste, Hindernissen, Einebnungen; `shape` für das Wasser) und ihre Darstellung, solange sie steht */
interface IslandSlot {
  index: number;
  spec: IslandSpec;
  /** Die reinen Daten der Insel (Phase 4.3B) */
  bp: IslandBlueprint;
  walk: WalkIsland;
  shape: IslandShape;
  vis: IslandVis | null;
  /** Hindernisse, Einebnungen, Feuerstellen, Dorf und Wachrunden liegen in der Welt (nach dem ersten vollständigen Aufbau) */
  detailDone: boolean;
}

const newIslandVis = (): IslandVis => ({ group: new Group(), vegChunks: [], label: null, lamps: [], glows: [], carriers: [], fauna: null, entry: null, props: [], flags: [], marks: [], committed: false });

/** Register der Nationen des Mächte-Ökosystems (Phase 4.5A): alle Mächte aus data/nations.ts; neue Nationen kämen hier mit `register` dazu */
export const WAR_REGISTRY = new NationRegistry();
/** Keine Gegner: die Wachen eines neuen Inselherrn schreiten nur ihre Runden ab */
const NO_FOES: never[] = [];

/** Eintrag entfernen, ohne die Liste zu verschieben (Reihenfolge ist hier gleichgültig) */
/** Prüfpunkte der Schiffshülle entlang der Länge gegen die Stege */
const PIER_PROBES = [-0.46, -0.3, -0.15, 0, 0.15, 0.3, 0.46];

function swapRemove<T>(a: T[], v: T): void { const i = a.indexOf(v); if (i >= 0) { a[i] = a[a.length - 1]; a.pop(); } }

interface WakePoint { x: number; z: number; age: number; strength: number; dx: number; dz: number; hw: number; spd: number }

export type SeaMode = 'sail' | 'foot';
export interface SeaState { boat: { x: number; z: number; heading: number } | null; env: EnvState }

/**
 * Testwelt: Schiff, Inseln, Spielfigur zu Fuß, Bewohner und die komplette Umgebung.
 * Echte Regionen, Städte und Schiffe folgen in den Meilensteinen 5 und 6.
 */
/** Standbild bei wirksamen Treffern (Sekunden) */
const HIT_STOP = 0.035;

/** Kamerablick der Werft: Gesamtansicht, Bug und Rammsporn, Segel und Takelage, Breitseite und Kanonen */
/** 4.9.8c-6: `figure` = Nahansicht der Galionsfigur für den Reiter „Deko & Galionsfigur“ (sonnige Bugseite) */
export type YardView = 'all' | 'bow' | 'sail' | 'gun' | 'figure';

/** Grundton der Gischtfahnen (mit dem Horizont gemischt) */
const SPRAY_WHITE = new Color(1, 1, 1);
/** Gischt in Leucht-Nächten: dasselbe Blau wie die See, aus der sie gerissen wird */
const SPRAY_GLOW = new Color(0.1, 0.62, 1.05);
/**
 * Sichtprüfung der Kino-Kamera (4.6I): Strecke Kamera → Motiv gegen nahe Schiffe. Netze über das Sicht-Raster (`graphics/sightGrid.ts`,
 * je Geometrie einmal gebaut), die Takelage als Linie über den Raycaster (6 cm Toleranz, Standard wäre 1 m). Läuft nur beim Akt-Wechsel;
 * three legt bei Linien Treffer-Objekte an – vertretbar, weil es nicht je Bild geschieht.
 */
const RIG_RAY = new Raycaster();
/** beide Bordseiten (feste Liste: keine Zuweisung je Bild) */
const SIDES2: readonly number[] = [-1, 1];
const RIG_HITS: Intersection[] = [];
const RIG_DIR = new Vector3();
/** 4.9.8c-7: Trefferpunkt des Schadens-Tests im Admin-Menü (Schiffsraum) */
const LEAK_AT = new Vector3();
RIG_RAY.params.Line = { threshold: 0.06 };
const RIG_ORIGIN = new Vector3();
const RIG_INV = new Matrix4();
const RIG_M3 = new Matrix3();
const RIG_LO = new Vector3();
const RIG_LD = new Vector3();
const RIG_SPHERE = new Sphere();
/** Ist ein Objekt bis hinauf zur Wurzel sichtbar (ausgeblendete Kajütendächer, gefallene Masten, Takelage nach dem Zerbrechen)? */
function visibleIn(o: Object3D, root: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) { if (!p.visible) return false; if (p === root) return true; }
  return false;
}
const CINE_TMP = new Vector3();
/** 4.93B-1: Klänge des Säbel-Kits (zwölf Effekte und die Sprachzeile des Ultimates) */
/** 4.93B-1-Overhaul: alle Klänge, die 13 Sprachzeilen und die Musik-Untermalung des Säbel-Kits */
/** 4.9.8a: ohne Sprachzeilen (Sprachaufnahmen sind stillgelegt) */
const SABRE_KIT_AUDIO: readonly string[] = [...SABRE_KIT.sounds, SABRE_KIT.music];
/** 4.93B-1: Landeabstände hinter dem Ziel (m), der Reihe nach versucht */
const SABRE_LAND_STEPS = [SABRE_ULT.landBehind, 7.75, 7, 6.25, 5.5, 4.75, 4, 3.25, 2.5] as const;
const CINE_TMP2 = new Vector3();
const CINE_P = { x: 0, y: 0, z: 0 };
const CINE_KICK = { x: 0, y: 0, z: 0 };

/** 4.6J: lebender Land-Gegner hinter einem Ziel (Kämpfer, Elite, Boss) oder null – nur diese kann das Kampfsystem fest erfassen */
function landFoe(c: { kind: string; ref: unknown }): Enemy | null {
  if (c.kind !== 'fighter' && c.kind !== 'elite' && c.kind !== 'boss') return null;
  const e = c.ref as Enemy | null;
  return e && e.alive ? e : null;
}

/** Fix 2: Hindernisse mit beiden halben Seiten darunter (m) zählen nicht für die Kamera (Pfeiler, Säulen, Türpfosten, Balken) */
const CAM_THIN = 0.38;

/**
 * 4.9.8c-2: gerade Treppe im Schiffsraum für die Kamera-Welt (Mitte `sx`, Breite `w`, unten `zB`/`yB`, oben `zT`/`yT`, Höhen über dem Hauptdeck):
 * fest sind die Stufen bis 35 cm über der Lauflinie und beidseits ein Handlauf-Band (Oberkante 0,9 m über der Linie, 16 cm Nahebenen-Abstand)
 */
function camStairHit(lx: number, ly: number, lz: number, sx: number, w: number, zB: number, yB: number, zT: number, yT: number): boolean {
  const dx = Math.abs(lx - sx);
  if (dx > w / 2 + 0.25) return false;
  const k = (lz - zB) / (zT - zB);
  if (k < -0.05 || k > 1.05) return false;
  const line = yB + (yT - yB) * Math.max(0, Math.min(1, k));
  if (ly < line - 0.3) return false;
  // 4.9.8c-8: nur die Stufen selbst (massiv); die Handläufe zählen nicht mehr (Kamera-Whitelist: dünne Teile stoßen die Kamera nie heran)
  return ly < line + 0.35 && dx < w / 2 + 0.1;
}

/** 4.9.8c-3: Untergang des eigenen Schiffs: Figur löst sich nach `release` s ins Wasser, Rettung nach `end` s */
const OWN_SINK = { release: 1.2, end: 6.5 } as const;
/** 4.9.8c-3: Hafenschutz um Ankerglück (Inselmitte, Umkreis in m) */
const ANKER_CENTER = { x: 0, z: 160, guard: 550 } as const;
const _groundHit = new Vector3();
const NO_SPOTS: readonly { x: number; y: number; z: number }[] = [];
/** 4.9.8c-6: Lage der Galionsfigur für die Werft-Kamera (je Bild wiederverwendet) */
const _yardFig = new Vector3();

export class SeaWorld {
  readonly scene = new Scene();
  /** Silhouetten der Inseln auf HORIZON_LOD */
  readonly horizon = new HorizonLayer(this.scene);
  /** Was der WorldStreamer von der Darstellung verlangt (die Netze kommen und gehen, die Daten bleiben) */
  private readonly streamHost: StreamHost = {
    showHorizon: (i) => { const sl = this.slots[i]; this.horizon.show(i, sl.walk, sl.spec.def.kind, sl.spec.x, sl.spec.z, sl.spec.def.kind === 'town' ? undefined : () => horizon600(sl.spec.def, sl.bp.style, sl.walk, sl.bp.piers)); },
    hideHorizon: (i) => this.horizon.hide(i),
    buildActive: (i) => this.islandStages(this.slots[i], !this.slots[i].detailDone),
    commitActive: (i) => this.commitIsland(this.slots[i]),
    disposeActive: (i) => this.disposeIsland(this.slots[i]),
    restyleActive: (i) => this.dressOwner(this.slots[i]),
  };
  /** Chunk-Streaming der Inseln (UNLOADED, HORIZON_LOD, ACTIVE_HIGH); erst nach `settleStreaming` aktiv */
  readonly streamer = new WorldStreamer(this.streamHost);
  private streamReady = false;
  /** Sammelliste der Netze einer Insel für die Begrenzungskugeln (geteilt, nach jedem Aufbau geleert) */
  private readonly islandGeoScratch: BoundsHolder[] = [];
  /** Sammelliste der Texturen einer Insel vor dem Hochladen (geteilt, nach jedem Aufbau geleert: hält nichts fest) */
  private readonly islandTexScratch: Texture[] = [];
  /** Shader einer neu gebauten Insel parallel vorübersetzen (setzt das Spiel: `Renderer.warmObjectAsync`); der Tausch wartet darauf */
  warmIsland: ((o: Object3D) => Promise<void>) | null = null;
  /** Messung (Entwicklung): Abschnitt → Millisekunden, solange gesetzt (siehe `islandStages`) */
  islandProfile: Record<string, number> | null = null;
  /** Sturm-Zone am Weltrand: Stärke 0 … 1 (für Wetter, Wind, Anzeige) und Arbeitsobjekt */
  edgeK = 0;
  private readonly edgeZone = newEdgeZone();
  readonly camera = new PerspectiveCamera(55, 1, CAMERA_PLANES.near, CAMERA_PLANES.far);
  readonly env: Environment;
  /** Punkt, auf den Kamera, Schatten und Tiefenunschärfe zielen */
  readonly focus = new Vector3();
  /** Inseln (Mittelpunkt und Radius) – für Karte und Flachwasser */
  islands: IslandShape[] = [];
  readonly ground = new IslandGround();
  /** Gemeinsamer Boden: Insel + Stege, aktive Decks (eigenes, geentertes) und Brücken (Gangway, Planken, Leitern, Watweg) */
  readonly composite = new CompositeGround(this.ground);
  mode: SeaMode = 'sail';
  /** Text der Kontextaktion (z. B. „An Land gehen“) oder null */
  contextLabel: string | null = null;
  /** 4.9.8c-3: Taste der Kontext-Plakette – `talk` (E) für die Arbeit an Lecks, Pumpe, Plankenkiste und Eimer, sonst `interact` */
  contextKey: 'interact' | 'talk' | 'work' = 'interact';
  /** 4.9.8c-3: Schadenskontrolle des eigenen Schiffs (Strahlen, Arbeit an Bord, Pumpe, Hafenschutz, Mitspieler-Paket) */
  readonly damageLive: DamageControlLive;
  /** 5.0a: Crew-Revolution – Regeln (`Game.crewCmd`) und Deckleben (Figuren, Wege, Schadenskontrolle, Reling-Effekte) */
  crewCmd: CrewCommand | null = null;
  crewDeck: CrewDeck | null = null;
  /** Faktor der nächsten Breitseite (Eisenbart überlädt jede dritte) */
  crewSalvoK: (() => number) | null = null;
  /** Reling-Archetyp und Stufe der Spielfigur (Feuer frei an der Reling) */
  crewArchetype: () => RailArchetype = () => 'inferno';
  crewLevel: () => number = () => 1;
  /** Kartentisch in der Kajüte geöffnet ([E], nach dem Kamera-Fokus) */
  onCrewTable: (() => void) | null = null;
  /** Spiegel in der Kajüte ([E]): Kleiderschrank/Editor */
  onMirror: (() => void) | null = null;
  /** Befehlsrad offen: Maus/Stick wählen den Befehl, die Seekamera dreht nicht mit */
  camFreeze = false;
  private tableT = 0;
  private tableCam: { pitch: number; dist: number } | null = null;

  /** 5.0b: Hafenmeister im Stand am Hauptsteg (Figur) und [E] am Tresen */
  harborMaster: HarborMasterNpc | null = null;
  onHarborMaster: (() => void) | null = null;
  private harborT = 0;
  private harborCam: { yaw: number; pitch: number; dist: number } | null = null;

  /** 5.0b: Kamera auf den Tresen des Hafenmeisters richten (an) bzw. zurück (aus) */
  harborFocus(on: boolean) {
    const hm = this.harborMaster, f = this.foot;
    if (on && !this.harborCam && hm && f) {
      this.harborCam = { yaw: this.footYaw, pitch: this.footPitch, dist: this.footDist };
      this.footYaw = Math.atan2(hm.x - f.x, hm.z - f.z);
      this.footPitch = Math.min(this.footPitch, 0.12);
      this.footDist = FOOT_DIST_REF * FOOT_CAM.zoomMin * 1.25;
    } else if (!on && this.harborCam) {
      this.footPitch = this.harborCam.pitch;
      this.footDist = this.harborCam.dist;
      this.harborCam = null;
    }
  }

  /** 5.0b: Kamera an den Rekrutierungstisch der Taverne – zum Gesprächspartner (Wirt), tief und nah; aus = zurück wie beim Hafenmeister */
  tavernFocus(on: boolean) {
    const n = this.talkNpc, f = this.foot;
    // 6.0: aus dem Gespräch heraus steht der Wirt schon groß im Bild
    if (this.talk.on) return;
    if (!on) { this.harborFocus(false); return; }
    if (this.harborCam || !n || !f) return;
    this.harborCam = { yaw: this.footYaw, pitch: this.footPitch, dist: this.footDist };
    this.footYaw = Math.atan2(n.char.holder.position.x - f.x, n.char.holder.position.z - f.z);
    this.footPitch = Math.min(this.footPitch, 0.1);
    this.footDist = FOOT_DIST_REF * FOOT_CAM.zoomMin * 1.15;
  }

  /** 5.0a: Kamera über den Kartentisch beugen (an) bzw. zurück (aus) */
  crewTableFocus(on: boolean) {
    if (on && !this.tableCam) {
      this.tableCam = { pitch: this.footPitch, dist: this.footDist };
      this.footPitch = FOOT_CAM.pitchMax;
      this.footDist = FOOT_DIST_REF * FOOT_CAM.zoomMin;
    } else if (!on && this.tableCam) {
      this.footPitch = this.tableCam.pitch;
      this.footDist = this.tableCam.dist;
      this.tableCam = null;
    }
  }
  /** 4.9.8c-3: sinkende Schiffe dieses Bilds (Strudel; nichts Neues je Bild) */
  private readonly sinkList: Ship[] = [];
  /** 4.9.8c-3: Untergang des eigenen Schiffs – Figur schon ins Wasser gelöst */
  private sinkReleased = false;
  /** 4.9.8c-3: Prüfschalter `?schaden` (kein Hafenschutz in Ankerglück, Prüf-Helfer `__schaden`) */
  readonly damageQa = typeof location !== 'undefined' && /[?&]schaden(?:[=&]|$)/.test(location.search);

  onMessage: (text: string) => void = () => {};
  onModeChange: (mode: SeaMode) => void = () => {};
  /** Ein Schiff der Spieler-Flotte ist gesunken (Kennung aus dem Spielstand): das Spiel schleppt es in den Hafen */
  onFleetLost: (fleetShipId: string) => void = () => {};
  /** 5.0b: ein Begleitschiff hat ein Ziel kampfunfähig geschossen (Erfahrung des Kapitäns) */
  onFleetKill: (fleetShipId: string) => void = () => {};
  onKill: (e: Enemy) => void = () => {};
  onGold: (n: number) => void = () => {};
  onPlayerDown: () => void = () => {};
  onShipSunk: (e: EnemyShip) => void = () => {};
  onLoot: (gold: number, shard: boolean) => void = () => {};
  onBoardWon: (e: EnemyShip) => void = () => {};
  /** Seeschlacht an einer Grenze beginnt in der Nähe / endet (nur wenn der Spieler eingriff: Bilanz); Kopfgeld je Macht kommt aus dem Spielstand */
  onBattleStart: (m: BattleMark, where: string) => void = () => {};
  onBattleEnd: (r: BattleResult) => void = () => {};
  /** 6.0: Beginn und Ende der „Leuchtenden See“ am Ort des Spielers */
  onBiolum: (n: BiolumNews) => void = () => {};
  bountyOf: (id: FactionId) => number = () => 0;
  onTalk: (npc: TownNpcDef) => void = () => {};
  /** 6.0 (Geschichte): steht mit dem Hafenmeister bzw. einem Offizier an Deck ein Gespräch an? Dann nennt [E] diese Person (`uid` nur beim Offizier) */
  storyWaits: (who: 'hafenmeister' | 'offizier') => { name: string; uid: string } | null = () => null;
  onStoryTalk: (who: 'hafenmeister' | 'offizier') => void = () => {};
  onDig: (island: string) => void = () => {};
  onEnterIsland: (def: IslandDef) => void = () => {};
  onIslandCleared: (id: string) => void = () => {};
  /** Beute aufgehoben (Beute-Säule): Spielstand und Anzeige setzt das Spiel */
  onLootDrop: (d: LootDrop) => void = () => {};
  /** Zufällige Zonen-Ereignisse (Invasion, Elite-Jäger) */
  private events = new WorldEvents({
    banner: (t, s) => this.overlay?.showBanner(t, s),
    cutin: (t, c) => this.overlay?.showCutin(t, c),
    message: (t) => this.onMessage(t),
    gold: (n) => this.onGold(n),
    drop: (x, z, d) => { const g = this.ground.height(x, z); this.combat?.loot.drop(x, (Number.isFinite(g) ? g : 0) + 1, z, d, 3); },
  });
  /** Braucht ein laufender Auftrag diese Insel freigekämpft? Dann ignoriert sie die Ruhezeit */
  questWantsClear: (id: string) => boolean = () => false;
  /** Auf einer bewohnten Insel gelandet (Geschenk der Dorfbewohner) */
  onVillage: (id: string) => void = () => {};
  /** Mega-Insel (4.3.6): ein Kampf-Bezirk ist geräumt oder der Insel-Kommandant gefallen (Beute vergibt das Spiel) */
  onMegaVictory: (id: MegaId, name: string, level: number, commander: boolean) => void = () => {};
  /** Kaiser-Zitadelle (4.5D): der Kaiser ist gefallen (Lohn vergibt das Spiel); `first` = erster Sieg über ihn */
  onKaiserVictory: (id: KaiserId, first: boolean) => void = () => {};
  /** Schatzsuche (4.5C): die Schatzjäger schlagen zu (Meldung für das Spiel) */
  onHuntAmbush: (ev: WorldEvent, hunters: number) => void = () => {};
  private assets: CharacterAssets | null = null;
  /** Dorfbewohner der ruhigen Inseln, nur solange man dort an Land ist */
  private visitors: TownFolk[] = [];
  private hullList: { x: number; z: number; h: number; L: number; W: number; speed: number; vis: number; trail?: boolean }[] = [];
  /** Faji-Kristall einer Ruine erweckt */
  onCrystal: (id: string) => void = () => {};
  onRescue: () => void = () => {};
  onHarbor: (def: IslandDef) => void = () => {};
  onEnterRegion: (r: RegionDef) => void = () => {};
  onSeaBossDown: () => void = () => {};
  onDiscover: (islandId: string) => void = () => {};
  /** Angeln: true = Fang, false = abgebrochen oder zu spät */
  onFish: (caught: boolean) => void = () => {};
  /** Leerer Fähigkeitsplatz: Faji-Baum öffnen */
  onOpenSkills: () => void = () => {};
  private fishing: { wait: number; bite: number } | null = null;
  /** Soll der Tiefenschlund erscheinen (Kapitel 7)? */
  bossWanted = false;
  seaBoss: SeaBoss | null = null;
  private bossGone = 0;
  private lastRegion = '';
  onBottle: () => void = () => {};
  private lastIsland: string | null = null;
  private hostilesBefore = 0;
  /** Der Boden der Welt für alle Läufer: `CompositeGround` (Insel, Stege, Decks und Brücken in einer Pipeline) */
  /** 4.7C: Insel, auf der die Spielfigur zuletzt festen Boden hatte (zu Fuß übers Wasser zu einer anderen Insel) */
  private footIsland: WalkIsland | null = null;
  private readonly groundProxy: Ground = {
    height: (x, z, y) => this.composite.height(x, z, y),
    constrain: (x, z, r, y, free) => this.composite.constrain(x, z, r, y, free),
    ladderAt: (id, t, o) => this.composite.ladderAt(id, t, o),
    ladderLength: (id) => this.composite.ladderLength(id),
  };
  /** Angeforderte Trefferpause (vom Spiel in Echtzeit abgearbeitet) */
  /** Trefferpause: t = Zeitlupe (Sekunden), freeze = echtes Standbild (Sekunden, läuft in Echtzeit ab) */
  hitstop = { t: 0, scale: 0.05, freeze: 0 };
  // ---------- 4.6B: Mini-Zwischensequenz, Impact-Frames und Kataklysmus-Regie ----------
  /** Kamera-Einstellung und Impact-Frames der Ultimates (Echtzeit, nur lokal) */
  readonly animeRig = new AnimeImpactRig();
  /**
   * 4.93A: Kino-Endgame-Regie der eigenen Figur (vier Phasen je Form und Ultimate, `graphics/endgameDirector.ts`). Solange sie läuft,
   * gehören ihr Sichtfeld-Puls, Untersicht, Pose, Faust-Glut, Impact-Frame, Hit-Stop und Klang der Aktion – kein alter Auslöser läuft mit.
   */
  readonly kino = new EndgameDirector();
  /** Stimme der Kino-DSP für die laufende Aktion (−1 = keine) */
  private kinoVoice = -1;
  /** Ursprung, Ziel und Richtung der laufenden Regie-Aktion; `sea` = über dem Meer bzw. vom Steuerrad */
  private readonly kinoAt = { ox: 0, oy: 0, oz: 0, tx: 0, ty: 0, tz: 0, yaw: 0, sea: false, reach: 0 };
  private readonly kinoTimes = { t1: 0, t2: 0, total: 0, silenceMs: 0, apexMs: 0 };
  /** Treffer einer Form vom Steuerrad im Treffermoment (Zielschiff, Schaden, Platz der Form) */
  private readonly kinoHelmHit = { t: null as EnemyShip | null, dmg: 0, slot: 0, style: '' };
  /** Sprung des Kapitäns auf die Bugreling während einer Form am Steuerrad (Anteil 0 … 1) */
  private readonly helmLeap = { on: false, k: 0, yaw: 0 };
  private kinoHandR: HandPoseId | null = null;
  private kinoHandL: HandPoseId | null = null;
  private kinoPoseOn = false;
  /** Zähler der Kino-Endgame-Regie (Prüfungen) */
  readonly kinoStats = { forms: 0, helmForms: 0, autos: 0, ults: 0, impacts: 0, releases: 0, frames: 0, cannons: 0, bow: 0, broadsides: 0, legacyBlocked: 0, remoteShakes: 0 };
  /** Effekt-Pool und Regie der Kataklysmen (Schiffe zerteilen, Meer spalten, Sog) */
  cataclysmFx!: CataclysmFx;
  /** 4.6D: Schmiede der 3-Schicht-Effekte (Texturen, Mäntel, Partikel, Oberflächen-Reaktion) auf den Pools von `cataclysmFx` */
  vfx!: AnimeVfxForge;
  cataclysm!: CataclysmDirector;
  /** 4.6I: Kino-Regie der Ultimates (3-Akt-Choreografie, Echtzeit, nur lokal), ihre Bezugspunkte, Kamera und ihr Spring-Arm */
  readonly cine = new UltimateCinematics();
  private readonly cineAnchors = makeAnchors();
  private readonly cineCam = makeCam();
  private readonly armCine = new SpringArm(CINE_ARM);
  private readonly cinePivot = new Vector3();
  private readonly cineWant = new Vector3();
  private cineAct = -1;
  /** Handhaltungen vor der Pose (zurück nach Akt 1/2) und sichtbares Abheben der Figur (m) */
  private cineHandR: HandPoseId | null = null;
  private cineHandL: HandPoseId | null = null;
  private cineLiftY = 0;
  /** Schärfepunkt der Kino-Regie (Blickpunkt der Einstellung) für die Tiefenunschärfe; null außerhalb der Sequenz */
  cineFocus: Vector3 | null = null;
  private readonly rigLook = new Vector3();
  private readonly rigCam = new Vector3();
  private readonly rigHead = new Vector3();
  private readonly freeLook = new Vector3();
  private rigFov = 0;
  private rigFovK = 0;
  private readonly rigShips: Group[] = [];
  /** halbe Länge der Schiffe in `rigShips` (Sichtprüfung: das Motiv-Schiff verdeckt sich nicht selbst) */
  private readonly rigShipR: number[] = [];
  /** Hindernis-Netze und -Linien der Schiffe in `rigShips` (gleiche Reihenfolge) */
  private readonly rigOcc: Object3D[][] = [];
  /** Hindernis-Listen je Schiffsbaum, gepuffert mit der Zahl der Nachfahren (eine Zweiteilung hängt neue Netze ein) */
  private readonly cineOcc = new WeakMap<Object3D, { n: number; list: Object3D[] }>();
  /** Vorbauen der Sicht-Raster des eigenen Schiffs: für welchen Baum, welche Liste, wie weit */
  private sightWarmFor: Object3D | null = null;
  private sightWarmList: Object3D[] = [];
  private sightWarmI = 0;
  private headBone: import('three').Object3D | null = null;
  private headBoneOf: unknown = null;
  /** Start des Vorstoßes beim Auslösen (Iaijutsu, Zyklon) */
  private ultSX = 0;
  private ultSZ = 0;
  /** Glas-Risse über dem Bild (setzt Game: Overlay) */
  onCracks: (n: number) => void = () => {};
  /** Meisterschaft einer Faji-Kunst gewonnen (setzt Game: Spielstand, Formstufe) */
  onFajiMastery: (style: ActionStyleId, pts: number) => void = () => {};
  /** Tastenkappe für Sturm-Erwachen (setzt Game) */
  awakenKeyLabel = '';
  /** Verdunkeln des Bildes durch ein Ultimate (Blutmond, Gewitter, Schwarzes Loch; Game senkt damit die Belichtung) */
  darkK = 0;
  /** 4.6E Himmelssturz: Anteil 0 … 1, zu dem die Kamera zu Fuß zum Himmel blickt (setzt die Kataklysmus-Regie) */
  skyLookK = 0;
  private readonly trailP = new Vector3();
  // ---------- Kamera-Engine (graphics/cameraRig.ts, Abschluss Phase 4.4) ----------
  /** Treffer-Erschütterung (gerichteter Stoß, Schwingung, Zittern); `scale` = Regler „Kamera-Erschütterung“ */
  readonly hitShake = new HitShake();
  /** Fokus-Puls für Paraden und finale Boss-Treffer */
  readonly focusPulse = new FocusPulse();
  private readonly camBlend = new CameraBlend();
  /** 4.93A-Fix: 4-Stufen-Kamera (Erkundung, Nahkampf, Deckgefecht, Steuerrad-Kommando) */
  readonly camRig = new ShoulderCamRig();
  private camRigYaw = 0;
  /** 4.9.6e-Fix: Anteil des Innenraum-Profils der Fußkamera (0 draußen … 1 in Kathedrale, Taverne, Schmiede, Schmugglerhöhle) */
  private readonly roomK = new DampedValue(0);
  /** 4.9.8c-1: Anteil „Spielfigur im Unterdeck“ (kein Regen unter Deck) */
  private readonly lowDeckK = new DampedValue(0);
  /** steht die Fußkamera gerade im Innenraum-Profil? (`camSolid`: ohne Traufen-Rand) */
  private camRoom = false;
  /** Steuerrad-Kommando: Übergang auf das erhöhte Achterdeck (0 … 1, 0,35 s) */
  private helmCamK = 0;
  private readonly armFoot = new SpringArm(FOOT_ARM);
  /** prüft den überblendeten Weg zu Fuß (ohne eigene Glättung) */
  private readonly armBlend = new SpringArm(BLEND_ARM);
  private readonly armSea = new SpringArm(SEA_ARM);
  private readonly armYard = new SpringArm(YARD_ARM);
  private readonly swell = new SwellFollow();
  private readonly fovExtra = new DampedValue(0);
  private readonly naval4: NavalFrame = { back: 0, up: 0 };
  private aimK = 0;
  private lastFlow = 1;
  private camKey = '';
  private readonly camAnchor = new Vector3();
  private readonly camWant = new Vector3();
  private readonly footWant = new Vector3();
  private footWantInit = false;
  /** 6.0: weicher Seitenschritt der Deckkamera vor dem Flaggenstock (m quer); der Blickpunkt geht mit */
  private deckDodge = 0;
  /**
   * 4.9.8c-1: Spielfigur im Schiffsraum. An Bord ist die Lage (lx, ly, lz, Zone) des Decks die einzige Wahrheit: die Logik setzt den Fuß exakt auf
   * die Fläche, die Darstellung rechnet die Figur mit der GEZEICHNETEN Rumpfmatrix in die Welt (0,0 cm Abheben/Einsinken auch im Orkan).
   * Wechsel Welt ↔ Schiffsraum erst nach drei gleichen Schritten (`flip`), der Sprung der Darstellung klingt über `riderOff` ab.
   */
  private readonly rider = { on: false, deck: null as DeckGround | null, zone: 0, grounded: false, fresh: true, flip: 0, lx: 0, ly: 0, lz: 0, px: 0, py: 0, pz: 0 };
  private readonly riderL: DeckLocal = { lx: 0, ly: 0, lz: 0 };
  /** 4.9.8c-1: Abfrageliste der Stege für den Reede-Hafen (keine Zuweisung je Bild) */
  private readonly reedePiers: Pier[] = [];
  /** Zone der Spielfigur an Deck (0 Hauptdeck, 1 Achterdeck, 2 Kajüte, 3 Unterdeck; −1 = nicht im Schiffsraum) – Prüfrumpf-Anzeige und Tests */
  get riderZone(): number { return this.rider.on ? this.rider.zone : -1; }
  private readonly riderW = { x: 0, y: 0, z: 0 };
  private readonly riderOff = new Vector3();
  private riderDrawn = false;
  /** Rumpfmatrix des vorigen Bilds (Kamera fährt die Bewegung des Decks starr mit) und das Deck, zu dem sie gehört */
  private readonly riderPrevM = new Float64Array(16);
  private riderPrevDeck: DeckGround | null = null;
  private readonly riderRoom = { z0: 0, z1: 0, half: 0, floor: 0, ceil: 0 };
  /**
   * 4.9.8c-2: Spielfigur auf einer Brücke (Gangway, Planke): Lage als Anteil der Länge (t) und seitlich (l). Die Brücke hängt am Steg und am
   * bewegten Deck; die Figur fährt mit der Planke mit (0,0 cm Rutschen im Orkan), und der Schiffsraum übernimmt sie erst, wenn sie die Brücke verlässt.
   */
  private readonly bridgeHold = { b: null as BridgeRt | null, t: 0, l: 0 };
  private readonly bridgeSL = { s: 0, l: 0 };
  /** Raum der Kamera im Unterdeck: Deck, dessen Unterdeck die Kamera betreten darf (sonst ist alles unter dem Hauptdeck fest) */
  private camLowerDeck: DeckGround | null = null;
  /** 4.9.8c-2: Deck unter der Fußfigur für die Kamera-Welt (Schiffsraum über `riderPrevM`) und ihre Zone; nur im Fuß-Zweig gesetzt, sonst null */
  private camDeck: DeckGround | null = null;
  private camDeckZone = 0;
  private readonly camLowL: DeckLocal = { lx: 0, ly: 0, lz: 0 };
  private readonly camLowRoom = { z0: 0, z1: 0, half: 0, floor: 0, ceil: 0 };
  // Umgebung der Kamera, je Bild gesammelt (keine neuen Felder je Bild)
  private camIslands: WalkIsland[] = [];
  private camPiers: Pier[] = [];
  private readonly camBlockers: Blocker[] = [];
  private readonly camShips: Ship[] = [];
  private readonly camWorld: CameraWorld = {
    floorAt: (x, z, y) => this.camFloor(x, z, y),
    solid: (x, y, z) => this.camSolid(x, y, z),
  };
  /** Ungerichtetes Zittern (0 … 1), läuft über die Kamera-Engine */
  private get shake(): number { return this.hitShake.rumble; }
  private set shake(v: number) { this.hitShake.rumble = v; }
  combat: CombatSystem | null = null;
  /** Neue Figuren und Objekte für das Zeichnen vorbereiten (setzt das Spiel: Shader parallel übersetzen) */
  warmHook: ((o: Object3D) => void) | null = null;
  /** 4.7D: Schiff des Spielstands (Schaluppe der Einführung): der Prolog baut es im Ladescreen vor, damit der Strand ruckelfrei beginnt */
  homeShipSpec: { tier: number; look: ShipLook } | null = null;
  /** 4.7D: wie `warmHook`, mit Versprechen (Pre-Warm-Ladescreen des Prologs wartet, bis alle Programme bereitstehen) */
  warmAsyncHook: ((o: Object3D) => Promise<void>) | null = null;
  /** Texturen hochladen (Renderer.uploadTexture/textureReady): neue Schiffe laden ihre Texturen Bild für Bild vor dem ersten Auftritt */
  texHook: TexUpload | null = null;
  playerFaction: Faction = 'pirat';
  /** Ansehen bei einer Weltmacht (−100 … 100); setzt das Spiel aus dem Spielstand (progress.standing). Marine: ab 20 verbündet, unter 0 feindlich. */
  standingOf: (id: FactionId) => number = () => 0;
  /** Laufende Belagerung (instanzierter Raid): solange gesetzt, ist die Hauptkarte pausiert und nur die Raid-Insel ist da */
  raid: RaidDirector | null = null;
  /** 4.9.8c-5: Beiboote der Reede (lädt erst mit Linienschiff oder Leviathan) und die laufende Überfahrt */
  tender: TenderLive | null = null;
  tenderHop: TenderHop | null = null;
  /** Schwarzblende der Überfahrt 0 … 1 (Game legt sie auf `.title-fade`) */
  tenderFade = 0;
  private readonly tenderStepOut: TenderStep = { fade: 0, move: false, done: false };
  private tenderSpot: PierTenderSpot | null = null;
  private tenderPierPose: TenderPose = { x: 0, z: 0, yaw: 0 };
  private readonly tenderSidePose: TenderPose = { x: 0, z: 0, yaw: 0 };
  /** Fallreep des ankernden Schiffs: Seite, Weltversatz der Bootsmitte zur Schiffsmitte bei Kurs `h0` (gilt für eine Reede) */
  private fallreep: { reede: object; side: 1 | -1; ox: number; oz: number; h0: number } | null = null;
  /** ein harter Kamera-Schnitt im nächsten Bild (unter der Schwarzblende) */
  private camCutOnce = false;
  /** Hauptkarte während eines Raids (Inseln, Definitionen, Stege, Küstenformen, Rauch- und Feuerstellen) */
  private mainSaved: { islands: WalkIsland[]; defs: IslandDef[]; piers: Pier[]; shapes: IslandShape[]; vents: { x: number; y: number; z: number }[]; fires: { x: number; y: number; z: number }[]; chimneys: { x: number; y: number; z: number }[] } | null = null;
  private raidHostObj: RaidHostWorld | null = null;
  private raidMsgCd = 0;
  /** Oberfläche des Raids: Ziele und Hinweise (null = kein Raid) */
  onRaidView: (v: RaidView | null) => void = () => {};
  /** Der Raid ist zu Ende (Sieg oder Rückzug): die Welt ist schon wiederhergestellt */
  onRaidEnd: (info: RaidEnd) => void = () => {};
  /** Anfrage, eine Festungsinsel zu belagern (Kontext-Taste an der Küste der Endgame-Inseln und des Marine-Hauptquartiers) */
  onRaidRequest: (def: IslandDef) => void = () => {};
  private fx: CombatFx | null = null;
  /** Nachbilder und Leuchtstreifen der Action-Kampf-Engine (4.6A) */
  private actionFx: ActionFx | null = null;
  private overlay: CombatOverlay | null = null;
  private dust: ParticleSystem;
  faji: FajiController | null = null;
  private style: StyleId = 'saebel';
  private cleared = new Map<number, number>();
  private downT = 0;
  private cinematic = 0;

  private boat: Group;
  /** Das eigene Schiff */
  ship: Ship;
  naval: NavalSystem | null = null;
  /**
   * Das lebendige Meer (Phase 4.3C): Welt-Ereignisse, Handelskonvois, Meeresströmungen und Wetterzellen (world/worldEventsLive.ts über dem reinen
   * `WorldEventDirector`). Entsteht zusammen mit dem Seesystem; der Zustand kommt aus dem Spielstand (`seedSeaEvents`).
   */
  seaEvents: WorldEventsLive | null = null;
  /** Zustand aus dem Spielstand, bevor das Seesystem steht (`Game` setzt ihn beim Laden) */
  private pendingSeaEvents: { state: WorldEventState | null; seed: number } = { state: null, seed: 0x5eaf00d };
  /** Tempo-Bonus (Ausbauten, Talente) */
  shipSpeedMult = 1;
  /** Rumpf-Bonus (Ausbauten) */
  hullBonus = 0;
  /** Reichweite der Breitseiten (Talente) */
  rangeMult = 1;
  private sailCd = 0;
  private boarding: EnemyShip | null = null;
  /** Das Deck, auf dem die Spielfigur gerade steht (aus der Lage abgeleitet; null auf Insel, Steg und Brücke) */
  private deckGround: DeckGround | null = null;
  /** Deck des eigenen Schiffs (bleibt bestehen, bis das Schiff umgebaut wird) und das des geenterten Schiffs */
  private ownDG: DeckGround | null = null;
  private preyDG: DeckGround | null = null;
  /** Anlegen, Gangway, Leitern und Enterbrücken */
  docking!: DockingSystem;
  /** Das Gefecht auf dem Feindschiff ist gewonnen (Brücken werden eingeholt, sobald die Spielfigur wieder an Bord ist) */
  private boardWon = false;
  private boardBack = 0;
  private boardRetreat = false;
  /** Wartet das Spiel noch auf die Rückkehr der Spielfigur aufs eigene Deck (nach Landgang) */
  private landed = false;
  private climbPose = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Steht die Spielfigur auf einem Schiffsdeck (Entern, an Bord)? */
  get onDeck() { return !!this.deckGround || this.mode === 'sail'; }
  private readonly woodPiers: Pier[] = [];
  /** 4.9.6b: Spielfigur steht auf Holz – Deck oder Steg (Schritt-Klang `holz`); Steg = über dem Rechteck eines Stegs auf seiner Höhe */
  get onWood(): boolean {
    if (this.onDeck) return true;
    if (this.mode !== 'foot' || !this.foot) return false;
    const f = this.foot, list = this.ground.getNearbyPiers(f.x, f.z, 40, this.woodPiers);
    for (const p of list) {
      const vx = p.bx - p.ax, vz = p.bz - p.az, len = Math.hypot(vx, vz) || 1;
      const dx = f.x - p.ax, dz = f.z - p.az;
      const along = (dx * vx + dz * vz) / len, across = Math.abs(dx * -vz + dz * vx) / len;
      if (along >= -0.3 && along <= len + 0.3 && across <= p.hw + 0.3 && Math.abs(f.y - p.y) < 0.6) return true;
    }
    return false;
  }
  /** Inseldaten (gleiche Reihenfolge wie ground.islands) */
  islandDefs: IslandDef[] = [];
  town: AnkerTown | null = null;
  life: SeaLife | null = null;
  /** 6.0 (2.2): Wal, Delfinschule, Fischschwärme (`world/seaFauna.ts`) */
  seaFauna: SeaFauna | null = null;
  private readonly faunaCtx: SeaFaunaCtx = { ship: { x: 0, z: 0, heading: 0, speed: 0, L: 30, W: 8 }, focus: { x: 0, z: 0 }, cam: { x: 0, y: 0, z: 0 }, sailing: false, storm: 0 };
  /** Die Inseln der Hauptkarte (Daten dauerhaft, Darstellung gestreamt); entdeckte Inseln (IDs) setzt das Spiel */
  private slots: IslandSlot[] = [];
  discovered = new Set<string>();
  /** Kartierte Zonen um Häfen und Leuchttürme (Phase 4.3D, world/mapDiscovery.ts); im Spielstand unter `world.chart` */
  chartZones: ChartZone[] = [];
  private readonly chartScratch: string[] = [];
  /** Rauchende Vulkankrater */
  private smokeVents: { x: number; y: number; z: number }[] = [];
  /** Stege als Strecke a→b mit halber Breite (Schiffskollision) */
  private piers: Pier[] = [];
  /** Arbeitsliste der Steg-Abfrage (Broadphase) */
  private nearPiers: Pier[] = [];
  private lamps: Mesh[] = [];
  /** Inselgruppen der aufgebauten Inseln (für das Ausblenden jenseits der Sichtweite) */
  private islandGroups: { g: Group; x: number; z: number; r: number; id: string }[] = [];
  /** Lagerfeuer auf den Inseln (Rauch und Glut) */
  private campfires: { x: number; y: number; z: number }[] = [];
  /** Schornsteine der Dörfer */
  private chimneys: { x: number; y: number; z: number }[] = [];
  private readonly hearths = new HearthSmoke();
  private readonly hearthLists: (readonly { x: number; y: number; z: number }[])[] = [[], []];
  /** Kacheln mit Gras, Blumen, Farn und Büschen: jenseits ihrer Sichtweite ausgeblendet */
  private vegChunks: VegChunk[] = [];
  private vegLod = 1;
  /** Dorfmitte der handgebauten Länder (dort schlendern die Bewohner) */
  private villages = new Map<string, { x: number; z: number; r: number }>();
  /** Krabben, Schildkröten, Vögel, Glühwürmchen und springende Fische */
  readonly fauna: IslandFauna;
  private spray: ParticleSystem;
  /** Gischtfahnen von den Wellenkämmen bei Sturm (4.4B) */
  private seaSpray!: SeaSpray;
  /** 6.0: Spuren im Wasser und Leuchtende See (`world/seaGlowLive.ts`) */
  seaGlow!: SeaGlowLive;
  private sparks: ParticleSystem;
  /** Pulverdampf, Schornsteine, Vulkane, Rauchsäulen */
  readonly smoke: SmokeSystem;
  /** Splitter, Planken und Fässer */
  readonly debris: DebrisSystem;
  private wake: WakePoint[] = [];

  private player: Character | null = null;
  /** 4.92: Bereich der Welt für das Netz – in einer gemeinsamen Belagerung die Raid-Instanz der Gruppe, sonst die offene Welt ('') */
  get netScope(): string { return this.raid?.netScope ?? ''; }
  /** 4.92: Aussehen der Titelfigur (Klassenvorschau vom Startbildschirm ohne Spielstand) */
  get playerLook(): CharacterLook | null { return this.player?.look ?? null; }
  private foot: PlayerFoot | null = null;
  /** 4.6G: Aura der Endgame-Ausrüstung der Spielfigur (Stärke = Einstellung „Ausrüstungs-Aura“) */
  readonly gearAura = new GearAura();
  /** 4.6G: die Effekt-Pools sind gerade an eine Studio-Bühne (Editor) ausgeliehen */
  private vfxLent: Object3D | null = null;

  /**
   * Effekt-Pools (Instanz-Netze der AnimeVfxForge) an eine andere Szene ausleihen – der Charakter-Editor zeigt Aura und Sturm-Erwachen mit
   * denselben Pools und Programmen, ohne eigene anzulegen. null gibt sie zurück.
   */
  lendVfx(scene: Object3D | null, cam: Camera | null) {
    const fx = this.cataclysmFx;
    if (!fx) return null;
    if (scene) { scene.add(fx.group); fx.setCamera(cam); this.vfxLent = scene; }
    else { this.scene.add(fx.group); fx.setCamera(this.camera); this.vfxLent = null; }
    return this.vfx;
  }
  /** Spielfigur zu Fuß (Faji-Formen, Aura, Prüfungen) */
  get playerFoot(): PlayerFoot | null { return this.foot; }
  /** 4.9.8b: alle Bewohner der Heimatinsel (Haupt- und Fill-Figuren aus dem Blueprint) plus Kapitäne der geteilten Welt */
  private npcs: TownFolk[] = [];
  /** 4.9.8b: Inselleben der Heimatinsel (Blueprint, Tagesablauf, Wetter) */
  townLife: IslandLife | null = null;
  /** 4.9.8b: Tierwelt der Heimatinsel */
  wildlife: IslandWildlife | null = null;
  /** 6.0: Hafenleben der übrigen Welt (leiht sich die Bewohner von Ankerglück, solange die Stadt ruht) und die Lasten aller Kistenträger */
  harborLife: HarborLife | null = null;
  readonly cargo = new CargoView();
  private readonly cargoSets: (Porters | null)[] = [null, null];
  private readonly faunaSt: FaunaState = { gullsFly: 1, gullsShown: 1, gullHeight: 1, fishDepth: 1, dogsShelter: false, catsShelter: false, crabs: true };
  /** Gesprächspartner zu Fuß (4.6F): spricht und gestikuliert, solange das Dialogfenster offen ist */
  private talkNpc: TownFolk | null = null;

  /** 6.0: Gesprächs-Bühne – Kamera über die Schulter, Gegenschuss, Mund, Mienen, Blickkontakt */
  readonly talk = new TalkStage({
    player: () => (this.mode === 'foot' ? this.player : null),
    face: (x, z, dt) => {
      const f = this.foot;
      if (!f) return;
      const d = MathUtils.euclideanModulo(Math.atan2(x - f.x, z - f.z) - f.yaw + Math.PI, Math.PI * 2) - Math.PI;
      f.drive(f.x, f.y, f.z, f.yaw + d * (1 - Math.exp(-7 * dt)), false);
    },
    aspect: () => this.camera.aspect,
    gather: () => {
      const A = this.cineAnchors, h = this.player!.holder.position;
      for (const p of [A.feet, A.impact, A.threat]) { p.x = h.x; p.y = h.y; p.z = h.z; }
      this.cineGather();
    },
    sight: {
      free: (ax, ay, az, bx, by, bz) => this.cineSight.free(ax, ay, az, bx, by, bz, 0.3),
      room: (x, y, z) => {
        const r = TALK_CAM.clear;
        this.gatherCam(x, z, 3);
        if (this.camSolid(x, y, z) || y < this.camFloor(x, z, y + 0.4) + r) return false;
        for (const [dx, dy, dz] of [[r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r], [0, r, 0]]) if (this.cineSight.free(x + dx, y + dy, z + dz, x, y, z, 0) < 1) return false;
        return true;
      },
    },
    others: (visit) => {
      for (const n of this.npcs) visit(n.char.holder);
      for (const n of this.visitors) visit(n.char.holder);
      for (const n of this.captains) visit(n.char.holder);
      if (this.harborMaster) visit(this.harborMaster.holder);
      if (this.crewDeck) for (const a of this.crewDeck.agents) if (a.slot) visit(a.slot.char.holder);
    },
  });
  private readonly spot = { x: 0, y: 0, z: 0 };
  private officerWaits: { name: string; uid: string } | null = null;
  /** Wartet ein Offizier in Reichweite auf ein Gespräch der Geschichte? */
  private storyOfficer(x: number, y: number, z: number): boolean {
    const o = this.officerWaits = this.storyWaits('offizier');
    if (!o || !this.crewDeck?.figureOf(o.uid, this.spot)) return false;
    return Math.abs(this.spot.y - y) < 1.4 && Math.hypot(this.spot.x - x, this.spot.z - z) < 2.4;
  }
  private talkOfficer() {
    const o = this.officerWaits, ch = o && this.crewDeck?.figureOf(o.uid, this.spot);
    if (ch) { this.beginTalk(officerPartner(this.crewDeck!, o!.uid, ch)); this.onStoryTalk('offizier'); }
  }
  /** 6.0: wartender Offizier in Sprechweite der Spielfigur (Zeichen über dem Kopf); Ergebnis nicht festhalten */
  officerNear(): boolean { const f = this.foot; return !!f && this.mode === 'foot' && this.ownDeck && !this.boarding && this.threat < 0.1 && this.storyOfficer(f.x, f.y, f.z); }
  /** 6.0 (Filmlicht): Decke oder Dach bis 7 m über dem Kopf (Taverne, Kathedrale, Kajüte) */
  private roofOver(p: { x: number; y: number; z: number }): boolean {
    if (this.deckGround?.inCabin) return true;
    this.gatherCam(p.x, p.z, 2);
    for (let h = 0.5; h < 7; h += 0.3) if (this.camSolid(p.x, p.y + h, p.z)) return true;
    return false;
  }
  /** 6.0 (Filmlicht): fällt die Sonne auf diesen Punkt? Häuser, Mauern, Gelände und Rümpfe bis 26 m in Richtung Sonne */
  private sunReaches(p: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): boolean {
    this.gatherCam(p.x + d.x * 12, p.z + d.z * 12, 15);
    for (let s = 0.8; s < 26; s += 0.8) if (this.camSolid(p.x + d.x * s, p.y + d.y * s, p.z + d.z * s)) return false;
    return true;
  }
  /** Steht ein wartender Offizier näher als das Steuerrad? Dann gilt ihm die Taste (sonst käme man beim Navigator am Rad nie ins Gespräch) */
  private officerBefore(x: number, y: number, z: number, helm: number): boolean {
    return !this.boarding && this.threat < 0.1 && this.storyOfficer(x, y, z) && Math.hypot(this.spot.x - x, this.spot.z - z) < helm;
  }
  /** 6.0: Lage eines Offiziers an Deck des eigenen Schiffs (Kompass); `null` = nicht zu sehen. Ergebnis nicht festhalten. */
  officerSpot(uid: string | null): { x: number; y: number; z: number } | null { return uid && this.crewDeck?.figureOf(uid, this.spot) ? this.spot : null; }

  /** 6.0: Gespräch beginnen – die Kamera gleitet hinter die Schulter der Spielfigur und kommt später auch dorthin zurück */
  private beginTalk(p: TalkPartner) {
    this.talk.begin(p, this.camera.position);
    const f = this.foot, q = p.char.holder.position;
    f?.restWeapon();
    if (f) this.footYaw = Math.atan2(q.x - f.x, q.z - f.z);
    this.rider.px = this.rider.lx; this.rider.py = this.rider.ly; this.rider.pz = this.rider.lz;
  }

  /** Während des Gesprächs (Spiel pausiert): Kampf, Fahrt und Uhrzeit stehen; Seegang, Bewohner, Mannschaft und Flammen leben weiter */
  dialogTick(dt: number) {
    if (!this.talk.on) return;
    this.env.clock += dt;
    this.stepSeaShips(dt);
    this.updateNpcs(dt);
    this.crewDeck?.step(dt);
    this.talk.tick(dt);
    this.env.talkLight(dt);
  }

  /** Gespräch beendet: Mund zu, Blick frei */
  endTalk() {
    this.talkNpc = null;
    this.talk.end();
  }
  private outlineNpcs = true;

  private x = 0;
  private z = 0;
  private heading = 0;
  private speed = 0;
  private boostCd = 0;
  private cdBow = 0;

  private camYaw = 0;
  private camPitch = 0.3;
  private camDist = 22;
  /** Blickrichtung der Seekamera (folgt Schiff oder Gegner) */
  private seaYaw = 0;
  private camIdle = 0;
  /** Geglättete Seekamera: Blickwinkel, Abstand, Höhe und Ankerpunkt werden einzeln nachgeführt (sonst schneidet die Kamera beim Umschwenken durchs Schiff) */
  private lampPool!: LampPool;
  private talkLights!: TalkLights;
  private shipLights!: ShipLightRig;
  private glow!: GlowSystem;
  private glowNight = 0;
  /** Unsichtbare feste Träger für echte Lichter an Feuern und Fackeln (LampPool wählt die nächsten) */
  private fireCarriers: Object3D[] = [];
  private windowCarriers = 0;
  /** Lichtträger und Fahnen der Raid-Insel, solange sie die Hauptkarte ersetzt */
  private raidVis: { carriers: Object3D[]; flags: Mesh[] } | null = null;
  private lampList: Object3D[] = [];
  private camAz = 0;
  /** Kameraradius und Höhenwinkel der Schiffskamera (geglättet) */
  private camR = 0;
  private camE = 0;
  /** Draufsicht 0 … 1: wächst, wenn man über den größten Zoom hinaus herauszoomt (Ziel und geglätteter Wert) */
  private camTop = 0;
  private camTopS = 0;
  /** Segel gerade durchsichtig (zu Fuß an Deck oder in der Draufsicht)? */
  private sailFaded = false;
  /** 4.9.8c-8: Schiffe, deren Segel die Sicht prüfen (Wert: alle Tücher blass, nur in der Draufsicht) */
  private readonly sailSight = new Map<Ship, boolean>();
  private camAx = 0;
  private camAz2 = 0;
  private camSailInit = false;
  private footYaw = 0;
  /** Zielerfassung: Überblendfaktor 0 … 1 und letzte Richtung zum Ziel (für den Kamera-Ausschnitt) */
  private prevLock: { alive: boolean } | null = null;
  private lockK = 0;
  private lockDX = 0;
  private lockDZ = 0;
  private footPitch: number = FOOT_CAM.pitch;
  /** 4.9.6c: zuletzt gesehener Schrittzähler der Spielfigur (Schritt-Impuls der Kamera) */
  private camStepSeen = 0;
  private footDist = FOOT_DIST_REF;
  /** Titelbild: Kamerafahrt des Prachtschiffs in drei Stimmungen (siehe titleDirector.ts) */
  readonly title: TitleDirector;
  readonly titleStage: TitleStage;
  private tmp = new Vector3();
  private fwdTmp = new Vector3();
  private npcTmp = new Vector3();

  /** Reine Daten jeder Insel (Phase 4.3B), in der Reihenfolge von `islandDefs` */
  blueprints: IslandBlueprint[] = [];

  /**
   * deferred = true: die Inseln werden NICHT im Konstruktor gebaut, sondern stückweise über `buildSteps()` (Ladebildschirm:
   * der Browser bleibt dazwischen ansprechbar und der Balken bewegt sich). Ohne Angabe läuft alles wie bisher in einem Zug.
   */
  constructor(deferred = false) {
    installMatrixSkip(this.scene);
    this.env = new Environment(this.scene);
    // 4.9.8c-13: das erste Schiff ist gleich das Titelschiff (Gold-Master-Galeone, in main.ts vor dem Spiel geladen) – kein prozeduraler Platzhalter
    this.ship = new Ship(this.scene, TITLE_SHIP.tier, TITLE_SHIP.look, 'pirat', 0, true);
    this.boat = this.ship.model.group;
    this.docking = new DockingSystem({
      scene: this.scene, ground: this.ground, composite: this.composite, ship: this.ship,
      ownDeck: () => this.ownDeckGround(),
      waterY: (x, z) => this.env.heightAt(x, z),
      floorDepth: (x, z) => visibleSeaDepth(x, z, this.env.ocean.shoreDist(x, z)),
      say: (t) => this.onMessage(t),
      onBoard: (ph) => this.onBoardPhase(ph),
      bump: (x, y, z) => { this.shake = Math.max(this.shake, 0.5); this.hitShake.impulse(x - this.ship.x, 0, z - this.ship.z, 0.8); audio.play('crack', 0.7, { x, y, z }); this.spray.emit(26, x, this.env.heightAt(x, z), z, { speed: 5, up: 4.5, life: 1.1, color: new Color(0.85, 0.92, 0.95), gravity: 12, spread: 3.5 }); },
    });
    this.ship.onRepaired = (r) => {
      this.onMessage(r.sail > 0.5 || r.hull > 0.5 ? `Geflickt: Segel +${Math.round(r.sail)} HP${r.hull > 0.5 ? `, Rumpf +${Math.round(r.hull)}` : ''}.` : 'Fertig geflickt.');
      audio.play('level', 0.4);
    };

    this.fauna = new IslandFauna(this.scene);
    // 4.9.8a-Hotfix: ohne Raum-Drossel (siehe `LAMP_LOOK`): die sechs nächsten Laternen, Feuer und Fenster bekommen echtes Licht
    this.lampPool = new LampPool(this.scene, 6);
    this.talkLights = new TalkLights(this.lampPool, this.talk.sight, (p, d) => this.sunReaches(p, d), (p) => this.roofOver(p));
    this.scene.add(propField.group, grassCarpet.group);
    // 4.9.8a-Hotfix: im Orkan leuchtet der Regen im Schein dieser Lichter auf
    this.env.weather.lamps = this.lampPool.lights;
    // feste Lichter des eigenen Schiffs (Laternen, Kajüte): die Lichtzahl der Szene ändert sich nie mehr mit dem Schiff (4.4B)
    this.shipLights = new ShipLightRig(this.scene);
    glowHub.clear();
    this.glow = new GlowSystem(this.scene);
    this.ground.piers = this.piers;
    // Blueprint-Phase: alle Inseln als reine Daten (kein Netz, kein Material)
    this.prepareIslands();
    this.spray = new ParticleSystem(this.scene, false, 0.8, 'nass');
    this.seaSpray = new SeaSpray(this.scene);
    this.sparks = new ParticleSystem(this.scene, true, 0.32);
    this.dust = new ParticleSystem(this.scene, false, 0.7);
    this.fauna.spray = this.spray;
    this.fauna.sparks = this.sparks;
    // 6.0: Spuren aller Schiffe, Einschlagringe, Leuchtende See und Licht der Gischt
    this.seaGlow = new SeaGlowLive({
      env: this.env, spray: this.spray, sparks: this.sparks,
      ship: (i) => (i === 0 ? this.ship ?? null : this.naval?.enemies[i - 1]?.ship ?? null),
      focus: () => this.focus,
      free: () => this.gates.traffic && !this.raid && !this.title.active && !this.prologue,
      news: (n) => this.onBiolum(n),
    });
    this.smoke = new SmokeSystem(this.scene);
    setElementSmoke(this.smoke);
    this.installShipFxHost();
    this.debris = new DebrisSystem(this.scene);
    this.damageLive = new DamageControlLive(this.damageHost());
    if (this.damageQa) this.installDamageQa();
    // 4.9.8c-3: Treibgut bleibt außerhalb des eigenen Rumpfs (unter Deck), außer das Schiff sinkt gerade selbst
    this.debris.hull = (x, y, z, out) => {
      const s = this.ship;
      if (!s?.model || s.sinking > 0) return false;
      const dx = x - s.x, dz = z - s.z, hw = s.cls.W * 0.5 + 0.35, hl = s.cls.L * 0.5 + 0.3;
      if (dx * dx + dz * dz > hl * hl + hw * hw) return false;
      if (y > s.model.group.position.y + s.model.deckY) return false;
      const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
      const lz = dx * sh + dz * ch, lx = dx * ch - dz * sh;
      if (Math.abs(lz) > hl || Math.abs(lx) > hw) return false;
      const nx = lx < 0 ? -hw : hw;
      out.x = s.x + nx * ch + lz * sh; out.z = s.z - nx * sh + lz * ch;
      return true;
    };
    this.debris.onSplash = (x, z, big) => {
      // 4.9.8c-3: viele kleine Tropfen statt großer Teilchen (die wirkten auf dem Meer als weiße Kugeln um jedes Wrack)
      this.spray.emit(big ? 18 : 7, x, this.env.heightAt(x, z) + 0.1, z, { speed: big ? 2.5 : 1.5, up: big ? 4.6 : 2.8, life: 0.7, color: FOAM_COL, spread: 0.4, size: big ? 0.42 : 0.34 });
      this.seaGlow.splash(x, z, big ? 1.9 : 0.9, 0.8);
    };
    this.cataclysmFx = new CataclysmFx(this.scene);
    // 4.93A-Fix: Element-Einschläge (Faji, Seekräfte) zeichnen über die Instanz-Netze dieses Pools
    setElementPool(this.cataclysmFx);
    // 4.93A-Fix: die Blender-Netze der Kino-Endgame-Regie streamt der AssetStreamingPool nach dem Hauptmenü (`streamDeferred`); der Pool
    // übernimmt sie, sobald sie da sind (bis dahin zeichnen ihre Grundformen nichts)
    if (vfxMeshesReady()) this.cataclysmFx.adoptMeshes();
    this.cataclysmFx.setCamera(this.camera);
    // 4.9.8c-11: globaler Flipbook-Pool (zwei Netze; der Atlas lädt erst beim ersten Ausstoß)
    flipbooks().attach(this.scene);
    flipbooks().sea = (x, z) => this.env.heightAt(x, z);
    // 6.0 (1.4): Effekt-Baukasten der Seeschlacht und die glühenden Bodenzeichen (beide auf den Pools darüber)
    battleFx().bind({
      spray: this.spray, sparks: this.sparks, dust: this.dust, smoke: this.smoke, debris: this.debris, sea: (x, z) => this.env.heightAt(x, z),
      land: (x, z) => { const i = this.ground.islandAt(x, z); return !!i && this.ground.height(x, z) > 0.3; },
      ground: (x, z, y) => this.ground.height(x, z, y),
      scorch: (x, y, z, size, crater) => { this.fx?.decals.spawn(crater ? 'crack' : 'burn', x, y, z, size, '#ffffff', crater ? 7 : 9, 4); },
      soil: (x, z, out) => this.soilAt(x, z, out),
    });
    const signs = groundSigns();
    signs.attach(this.scene);
    signs.sea = (x, z) => this.env.heightAt(x, z);
    signs.ground = (x, z, y) => this.ground.height(x, z, y);
    // 4.9.8c-12: Erosions-Bänder und 3D-Blitze (zwei Netze, vorgewärmt über Mini-Stellvertreter)
    aaaVfx().attach(this.scene);
    this.vfx = new AnimeVfxForge(this.cataclysmFx);
    this.cataclysm = this.makeCataclysm();
    if (this.vfx.surface) this.vfx.surface.dust = (x, z, out) => battleFx().dustTone(x, z, out);
    // Meereswerte für die Fahrphysik im Titelbild: ohne Sturmschaden an den Segeln (dort reißt nichts), ein Objekt für alle Schritte
    const titleSea: SeaEnv = { heightAt: (x, z) => this.env.heightAt(x, z), windDir: 0, windStrength: 0, storm: 0, time: 0 };
    this.titleStage = this.makeTitleStage();
    this.title = new TitleDirector({
      env: this.env,
      ship: this.ship,
      scenery: this.titleStage,
      seaEnv: () => { titleSea.windDir = this.env.windDir; titleSea.windStrength = this.env.weather.p.wind; titleSea.time = this.env.clock; return titleSea; },
      sea: (x, z) => this.env.heightAt(x, z),
      free: (x, z, r) => !this.ground.islandAt(x, z, r) && !this.piers.some((p) => distToSegment(x, z, p.ax, p.az, p.bx, p.bz) < r + p.hw),
      moved: (cut) => {
        const s = this.ship;
        this.x = s.x; this.z = s.z; this.heading = s.heading; this.speed = s.speed;
        if (cut) { this.wake = []; this.env.ocean.setWake(this.wake); this.seaYaw = s.heading; }
      },
    });
    if (!deferred) for (const _ of this.buildSteps()) { /* alles in einem Zug */ }
  }

  /** 6.0: Farbe des Bodens für Einschläge: heller Sand am Strand und auf Plätzen, sonst feuchte Erde unter der Wiese */
  private soilAt(x: number, z: number, out: Color): boolean {
    const i = this.ground.islandAt(x, z), kit = i ? this.slots.find((s) => s.walk === i)?.spec.kit : undefined;
    if (!i || !kit) return false;
    out.copy((kit.sand as unknown as { color: Color }).color);
    const T = i.turf, tx = T ? Math.round((x - i.x - T.x0) / T.cell) : 0, tz = T ? Math.round((z - i.z - T.x0) / T.cell) : 0;
    if ((i.lift?.(x - i.x, z - i.z) ?? 0) > 0.05 || (T && tx >= 0 && tz >= 0 && tx < T.n && tz < T.n && T.v[tz * T.n + tx] > 0)) { out.r = out.r * 0.3 + 0.1; out.g = out.g * 0.27 + 0.07; out.b = out.b * 0.25 + 0.045; }
    return true;
  }

  /** 6.0: Bühne des Startbildschirms (Begleitschiffe, Gegner, Delfine, Achterdeck-Crew, Vorladen von Hafen und Festungsinsel) */
  private makeTitleStage(): TitleStage {
    const w = this;
    return new TitleStage({
      scene: w.scene, spray: w.spray, smoke: w.smoke, mist: w.seaSpray,
      outline: () => w.outlineNpcs, naval: () => w.naval, assets: () => w.assets,
      height: (x, z) => w.env.heightAt(x, z),
      splash: (x, z, r, power) => w.seaGlow.splash(x, z, r, power),
      veil: (x, y, z, vx, vy, vz, size, life, alpha, fall) => w.seaSpray.jet(x, y, z, vx, vy, vz, size, life, alpha, fall),
      bolt: () => (w.env.weather as unknown as { bolt: Mesh }).bolt ?? null,
      camera: () => w.camera.position,
      harbour: () => w.harborReady().then(() => w.islandKitP ?? undefined),
      warm: (o) => w.warmHook?.(o),
      warmed: (o) => w.warmAsyncHook?.(o) ?? Promise.resolve(),
      heavy: () => { const h = w.slots[0]?.vis; return w.town ? [w.town.group, propField.group, ...(h ? [h.group, ...h.vegChunks.map((c) => c.mesh)] : [])] : []; }, upload: () => w.texHook,
      folk: () => [...w.npcs, ...w.visitors, ...w.captains].map((n) => n.char).concat(w.harborMaster ? [w.harborMaster.char] : []),
      lampShadow: () => { const l = w.lampPool.lights[0]; if (l.shadow.intensity > 0) l.shadow.needsUpdate = true; },
      pool: (x, z, r, power) => w.seaGlow['addRing'](x, z, r, 0.6, w.env.biolum.at(x, z) * power),
      trace: (ax, az, bx, bz, r, foam, glow) => w.env.ocean.trace.add(ax, az, bx, bz, r, foam, glow),
      lamp: (i) => w.lampPool.lent(i), lend: (n) => w.lampPool.lend(n), shafts: (k) => { godRayShared.low = k; },
      live: () => w.title.active,
      island: (id) => { const s = w.slots.find((q) => q.spec.def.id === id); return !!s?.vis?.committed && propField.ready; },
      lean: () => { const c = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection; return !!c && (!!c.saveData || /^(slow-)?2g$|^3g$/.test(c.effectiveType ?? '')); },
    });
  }

  /**
   * Startumgebung aufbauen (Ladebildschirm): Wasser und Brandung aus den Küstenformen, dann holt der WorldStreamer alle Inseln im
   * ACTIVE-Radius um den Heimatplatz (Ankerglück samt Stadt) auf ACTIVE_HIGH – erst hier entstehen Netze, und nur für diese Inseln.
   */
  *buildSteps(): Generator<number, void> {
    this.env.setIslands(this.islands);
    yield 0.3;
    // Silhouetten: Shader werden mit dem Rest vorübersetzt (`settleStreaming` räumt die Probestücke wieder ab)
    this.horizon.warmUp();
    yield 0.4;
    this.streamer.forceSyncAround(HOME_SPAWN.x, HOME_SPAWN.z);
    yield 1;
  }

  /**
   * Nach dem Laden (Shader sind übersetzt): ab jetzt streamt `render` je Bild. Bringt die Welt um den aktuellen Ort auf ihre Stufen
   * (Silhouetten im Horizont-Radius); liefert die Zahl der Inseln, die gerade voll stehen.
   */
  settleStreaming(): number {
    this.horizon.warmDone();
    this.streamReady = true;
    this.streamer.forceSyncAround(this.x, this.z);
    return this.streamer.counts().active;
  }

  /** Interessenpunkte melden und einen Streaming-Schritt ausführen (je Bild einmal, vor dem Ausblenden jenseits der Sichtweite) */
  private streamTick() {
    if (!this.streamReady || this.raid) return;
    const st = this.streamer;
    st.beginInterest();
    // 4.7D: während des Prologs zählt nur Ankerglück (das Erwachen am Strand braucht dann keinen Aufbau). Die Bühnen auf offener See
    // (Grünmarkt, die Sturmjagd) brauchen keine Inseln – Kamera und Schiff dort würden sonst mitten in einer Szene Inseln bauen lassen.
    if (this.prologue) { st.addInterest(HOME_SPAWN.x, HOME_SPAWN.z); st.update(); return; }
    st.addInterest(this.x, this.z);
    if (this.mode === 'foot' && this.foot) st.addInterest(this.foot.x, this.foot.z);
    st.addInterest(this.camera.position.x, this.camera.position.z);
    // 6.0: die Festungsinsel der Morgenrot-Szene baut sich schon während der Szenen davor auf
    const ti = this.title.active ? this.titleStage.interest() : null;
    if (ti) st.addInterest(ti.x, ti.z);
    // Die aktiven Flottenschiffe (und Begleiter) halten ihre Umgebung geladen: wie später das Interest-Management der Spieler im Mehrspielerbetrieb
    const en = this.naval?.enemies;
    if (en) for (let i = 0; i < en.length; i++) { const e = en[i]; if (e.fleetId || e.companion) st.addInterest(e.ship.x, e.ship.z); }
    st.update();
  }

  /**
   * 4.9.8c-6: Teilchen der Schiffs-Effekte über die vorhandenen Systeme (Funken additiv, Nebel/Rauch/Dampf als weiche Wolken): kein neues
   * Programm, keine Objekte je Aufruf (Optionen einmal angelegt)
   */
  private installShipFxHost() {
    const sp: EmitOpts = { speed: 0.35, up: 1, life: 2, color: new Color(), gravity: -1.1, spread: 0.5, size: 0.55, vx: 0, vz: 0 };
    const tone = new Color(), ink = new Color(), white = new Color(1, 1, 1);
    const mist: PuffOpts = { n: 1, size: 1.5, grow: 4.6, life: 3.4, tone, vx: 0, vy: -0.05, vz: 0, spread: 0.5, rise: -0.04, drag: 1.1, alpha: 0.3, glow: 0, wind: 0.85, jitter: 0.9 };
    const smoke: PuffOpts = { n: 1, size: 0.8, grow: 3.4, life: 3.6, tone: 0.06, vx: 0, vy: 1.4, vz: 0, spread: 0.35, rise: 1.3, drag: 1.2, alpha: 0.58, glow: 0.18, wind: 0.85, jitter: 0.25 };
    const steam: PuffOpts = { n: 10, size: 1.5, grow: 5, life: 2.6, tone: 0.94, vx: 0, vy: 3.6, vz: 0, spread: 1.7, rise: 1.9, drag: 1.6, alpha: 0.72, glow: 0, wind: 0.7, jitter: 0.5 };
    const world = this;
    setShipFxHost({
      spark(x, y, z, vx, vy, vz, life, col, n, g) {
        sp.up = vy; sp.life = life; sp.color = col; sp.vx = vx; sp.vz = vz; sp.gravity = g ?? -1.1;
        world.sparks.emit(n, x, y, z, sp);
      },
      puff(kind, x, y, z, vx, vz, n, col) {
        const o = kind === 'mist' ? mist : kind === 'smoke' ? smoke : steam;
        if (kind === 'mist') { const m = Math.max(col.r, col.g, col.b) || 1; tone.setRGB(col.r / m, col.g / m, col.b / m).multiplyScalar(0.42).addScalar(0.08); }
        else if (kind === 'smoke') o.glow = 0.18 * Math.min(1, col.r / 3);
        o.n = n; o.vx = vx; o.vz = vz;
        world.smoke.puff(x, y, z, o);
      },
      arc(pts, n, width, life, col, full) {
        const fx = world.cataclysmFx, b = fx.brush, kc = 0.75 + 0.85 * (1 - Math.min(1, world.glowNight * 1.5)); // bei Tag heller (sonst geht der Kern im hellen Himmel unter)
        const m = Math.max(col.r, col.g, col.b) || 1;                       // dunkler Mantel aus dem Farbton (HDR-Farbe erst normieren)
        ink.setRGB(0.02 + (col.r / m) * 0.07, 0.015 + (col.g / m) * 0.045, 0.03 + (col.b / m) * 0.09);
        for (let i = 0; i + 1 < n; i++) {
          const o = i * 3, ax = pts[o], ay = pts[o + 1], az = pts[o + 2];
          const dx = pts[o + 3] - ax, dy = pts[o + 4] - ay, dz = pts[o + 5] - az;
          const len = Math.hypot(dx, dy, dz);
          if (len < 1e-3) continue;
          const yaw = Math.atan2(dx, dz), pitch = Math.acos(Math.max(-1, Math.min(1, dy / len)));
          if (full) { b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width * 2.4, len * 1.04, width * 2.4).span(life * 1.1).col(ink, 1).fade(0.01, 0.5); fx.emit('jagInk'); }
          b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width, len * 1.04, width).span(life).col(col, kc).fade(0.01, 0.55); b.flicker = 0.4; fx.emit('jag');
          if (full && i % 3 === 0) { b.reset().at(ax, ay, az).rot(yaw, pitch, 0).size(width * 0.35, len * 1.02, width * 0.35).span(life * 0.85).col(white, 2).fade(0.01, 0.6); b.flicker = 0.4; fx.emit('jag'); }
        }
      },
      get windX() { return world.smoke.wind.x; },
      get windZ() { return world.smoke.wind.z; },
      get night() { return world.glowNight; },
    });
  }

  /** Wind als Vektor (m/s) für Rauch und Treibgut */
  private windVec() {
    const k = 1.5 + this.env.weather.p.wind * 7 + this.env.weather.p.fury * ORKAN.airWind;
    return { x: Math.sin(this.env.windDir) * k, z: Math.cos(this.env.windDir) * k };
  }

  /** Verzögerte Ereignisse in Spielzeit (stehen in der Pause still, verschwinden mit der Welt) */
  private timers: { t: number; fn: () => void }[] = [];
  private later(sec: number, fn: () => void) { this.timers.push({ t: sec, fn }); }
  private runTimers(dt: number) {
    if (!this.timers.length) return;
    const due: (() => void)[] = [];
    let n = 0;
    for (const t of this.timers) { t.t -= dt; if (t.t <= 0) due.push(t.fn); else this.timers[n++] = t; }
    this.timers.length = n;
    for (const fn of due) fn();
  }

  private updateAir(dt: number) {
    this.runTimers(dt);
    const w = this.windVec();
    this.smoke.wind = w;
    this.glow.wind = w;
    this.smoke.update(dt);
    this.debris.update(dt, (x, z) => this.env.heightAt(x, z), w);
    this.rainSplashes(dt);
  }

  private splashAcc = 0;
  /** 4.9.8a-Polish: Zahl der ausgestoßenen Regenspritzer seit dem Start (Prüfungen: drinnen bleibt sie stehen) */
  rainSplashN = 0;
  /** Regentropfen spritzen rund um die Spielfigur auf Boden, Deck und Wasser auf */
  private rainSplashes(dt: number) {
    const W = this.env.weather, rain = W.p.rain;
    // 4.9.8a-Polish: drinnen keine Spritzer – dieselbe Innenraum-Erkennung wie die Tropfen (`Weather.indoor`: Kathedrale, Taverne, Schmiede,
    // Kajüte); vorher spritzte es im Kirchenschiff weiter, obwohl dort kein Tropfen mehr fiel
    if (rain < 0.2 || W.indoor >= 0.5) { this.splashAcc = 0; return; }
    this.splashAcc += dt * (rain - 0.1) * 70;
    if (this.splashAcc < 1) return;
    const pp = this.playerPos;
    const g = this.groundProxy, tw = this.town;
    // feine, halb durchsichtige Tröpfchen: Farbe folgt dem Licht (nachts keine hellen Kugeln), klein und flach
    const lit = 0.32 + 0.68 * W.lit;
    _splash.copy(SPLASH_COL).multiplyScalar(lit);
    while (this.splashAcc >= 1) {
      this.splashAcc -= 1;
      const a = Math.random() * Math.PI * 2, r = 1.5 + Math.sqrt(Math.random()) * 13;
      const x = pp.x + Math.sin(a) * r, z = pp.z + Math.cos(a) * r;
      const gy = g.height(x, z), wy = this.env.heightAt(x, z);
      const y = Number.isFinite(gy) ? Math.max(gy, wy) : wy;
      // unter einem Dach (Kirchenschiff, Taverne, Schmiede: dieselben Raumdecken wie die Innenraum-Kamera) spritzt nichts
      if (tw?.room && tw.room(x - tw.def.x, y, z - tw.def.z)) continue;
      // Aufprall: auf Wasser ein Ring (und nur ein feiner Spritzer), auf festem Grund (Deck, Sand, Steg) ein kleiner Spritzkranz mit Streuung
      const water = !Number.isFinite(gy) || gy <= wy + 0.02;
      if (water) {
        this.spray.emit(1, x, y + 0.03, z, { speed: 0.45, up: 0.9, life: 0.2, color: _splash, gravity: 14, spread: 0.02, size: 0.12, lit: true });
      } else {
        const big = Math.random() < 0.2;
        this.spray.emit(big ? 2 : 1, x, y + 0.03, z, { speed: big ? 0.9 : 0.6, up: big ? 1.5 : 1.1, life: big ? 0.26 : 0.2, color: _splash, gravity: 16, spread: big ? 0.05 : 0.03, size: big ? 0.17 : 0.13, lit: true });
      }
      this.rainSplashN++;
    }
  }

  // ---------- Aufbau ----------

  /**
   * Blueprint-Phase beim Weltstart (Phase 4.3B): jede Insel nur als Daten – Küste, Hügel, Böschung, Kollisionsradius, Stege, Markt, Ring, Gefahr,
   * Rasterzellen (world/islandBlueprint.ts). Kein Netz, kein Material: die begehbare Insel (`walk`) trägt Küste und Hügel, Hindernisse und
   * Einebnungen kommen beim ersten Aufbau durch den WorldStreamer dazu. Die Stege liegen sofort in `ground.piers` (Liegeplätze, Schiffskollision).
   */
  private prepareIslands() {
    // Alle Regionen sind handgemacht: Bernsteinsee in der Mitte, fünf Meere im Ring, dazu die Themen-Inseln der offenen Welt
    const specs: IslandSpec[] = REGIONS.flatMap((reg) => reg.islands.map((d) => ({
      x: d.x, z: d.z, r: d.r, hill: d.hill, palms: d.palms, tower: d.kind === 'lighthouse', def: d, kit: styleKit(d.biome ?? reg.style ?? 'tropisch'),
    })));
    this.islandDefs = specs.map((s) => s.def);
    this.blueprints = buildBlueprints(this.islandDefs, REGIONS);
    const shapes: IslandShape[] = [];
    for (const spec of specs) {
      const bp = this.blueprints[this.slots.length];
      const slot: IslandSlot = { index: this.slots.length, spec, bp, walk: walkOf(bp), shape: shapeOf(bp), vis: null, detailDone: false };
      this.slots.push(slot);
      // 6.0: Atolle – das Meer kennt den Uferabstand in der Lagune (türkises Flachwasser statt Brandungsschaum über der ganzen Insel)
      if (hasInnerWater(spec.def)) slot.shape.shore = lagoonShore(spec.def, bp.style, slot.walk, bp.piers);
      shapes.push(slot.shape);
      this.ground.add(slot.walk);
      for (const p of bp.piers) this.piers.push(p);
      // Ankerglück (Stadt, Bewohner, Hafenmenüs) bleibt immer stehen, sobald es einmal gebaut ist
      this.streamer.addIsland({ id: bp.id, x: bp.x, z: bp.z, r: bp.r }, { pinned: spec.def.kind === 'town' });
    }
    this.islands = shapes;
    // 6.0: Leuchtbuchten der Ruinen- und Schatzinseln
    this.env.biolum.setBays(this.slots.flatMap((s) => glowBay(s.spec.def, s.bp.style, s.walk.coast, s.bp.piers) ?? []));
  }

  /**
   * Eine Insel in Teilschritten aufbauen (der WorldStreamer führt je Bild einen aus): 1 Gelände, 2 Bauten, Stege und Bewuchs, 3 Verschmelzen,
   * Instanzen, Schilder, Konturen. Nichts davon steht in der Szene, bis `commitIsland` es tauscht; bricht der Aufbau ab (`return()`), räumt das `finally` auf.
   *
   * `first` = erster Aufbau beim Laden: schreibt die Daten der Insel in die Welt. Jeder spätere Aufbau rechnet dieselben Daten (alles deterministisch,
   * je Insel aus ihrer Kennung gewürfelt) noch einmal in eine Kopie und wirft sie weg: die Welt behält ihre Daten, nur die Darstellung entsteht neu.
   */
  private *islandStages(slot: IslandSlot, first: boolean): Generator<void | 'gpu', void> {
    const s = slot.spec;
    const { r } = s;
    const vis = slot.vis = newIslandVis();
    let ok = false;
    // Messhilfe (Entwicklung): `world.islandProfile = {}` sammelt die Zeit je Abschnitt in Millisekunden
    let lastLap = this.islandProfile ? performance.now() : 0;
    const lap = (label: string) => { const P = this.islandProfile; if (!P) return; const n = performance.now(); P[label] = (P[label] ?? 0) + n - lastLap; lastLap = n; };
    try {
      const town = s.def.kind === 'town';
      // Form aus dem Blueprint (dieselbe Rechnung wie dort: gleiche Zufallsfolge aus der Kennung); der Aufbau würfelt danach weiter
      const form = { coast: islandForm(s.def).coast };
      // Handgebaute Länder (Festland, Themen-Inseln) bringen Küste und Hügel aus ihren Daten mit
      const site = s.def.site ? SITES[s.def.site] : null;
      let walk: WalkIsland;
      if (first) {
        // erster Aufbau: Hindernisse und Einebnungen entstehen in der begehbaren Insel der Welt (bricht er ab, setzt `finally` sie zurück)
        walk = slot.walk;
        walk.blockers.length = 0; walk.pads = undefined; walk.lift = undefined; walk.addPad = undefined; walk.decks = undefined; walk.roofs = undefined;
      } else {
        // Kopie der Insel für den Neuaufbau: gleiche Form, leere Hindernisse und Einebnungen (die Rechnung füllt sie noch einmal, die Kopie wird verworfen)
        walk = { ...slot.walk, blockers: [], pads: undefined, lift: undefined, addPad: undefined, walkways: undefined, decks: undefined, roofs: undefined, field: undefined, fieldRaw: undefined };
      }
      // Bau-Daten sammeln sich hier; nach einem vollständigen ersten Aufbau wandern sie in die Welt (Stege liefert der Blueprint)
      const sink = emptySink();

      const isl = new Group();
      isl.position.set(s.x, 0, s.z);
      vis.group = isl;
      const glow = new Set<Mesh>();
      if (town) {
        // 4.9.6e: Ankerglück ist eine Großinsel mit gebackenem Höhenfeld. Hier (vor dem Menü, ohne Datei) entstehen nur die grobe Silhouette,
        // die Wege der Bewohner und die Schiffs-Sperren; Gelände, Stadt und Ausstattung baut `streamHarbor` nach dem Hauptmenü.
        if (!this.town) {
          this.town = ankerShell(s.def, walk);
          this.scene.add(this.town.group);
          this.ground.shipBlockers.push(...this.town.shipBlockers);
        }
        const label = islandLabel(s.def.name, s.def.kind, s.def.level, undefined, this.ownerName(s.def));
        label.position.set(s.x, 62, s.z);
        label.visible = false;
        vis.label = label;
        if (first) slot.detailDone = true;
        ok = true;
        return;
      }
      const style = s.def.biome ?? styleOf(s.def.region);
      // 6.0: Höhenfeld, Stege, Bauten, Landmarken, Bewuchs und Geländenetz (`world/islands600/build600.ts`)
      const veg = new Scatter();
      const b600 = yield* build600Steps({ def: s.def, style, walk, piers: slot.bp.piers, group: isl, keep: glow, veg, density: texDetail.density, sink, lap });
      const hillTop = b600.top;
      vis.props = b600.props; vis.flags = b600.flags; vis.marks = b600.comp.I.plan.marks;
      for (const list of b600.glows) vis.glows.push({ list, ox: s.x, oz: s.z });
      vis.fauna = { def: s.def, x: s.x, z: s.z, r, trees: b600.trees, bushes: b600.bushes, style, edge: (ang) => r * coastK(form.coast, ang) };
      yield; // ---- Stufe 2: Bauten, Stege, Felsen, Palmen

      yield* mergeByMaterialSteps(isl, glow);
      lap('3a Verschmelzen');
      // Fenster und Lampen der Dörfer (ein gemeinsames Leuchtmaterial): weder Kontur noch Schatten
      isl.traverse((o) => {
        const mm = (o as Mesh).material as Material | Material[] | undefined;
        if (mm && !Array.isArray(mm) && mm.userData.glow) o.userData.noOutline = true;
      });
      // instanzierter Bewuchs erst nach dem Verschmelzen (InstancedMesh darf nicht mit verschmolzen werden)
      vis.vegChunks.push(...veg.build(isl));
      lap('3b Bewuchs-Instanzen');
      // Namensschild (wie in 1.0): erscheint, sobald die Insel entdeckt ist
      const label = islandLabel(s.def.name, s.def.kind, s.def.level, site?.label, this.ownerName(s.def));
      label.position.set(s.x, 1.2 + hillTop + 22, s.z);
      label.visible = false;
      vis.label = label;
      isl.traverse((o) => {
        if ((o as Mesh).isMesh && !o.userData.noOutline) { o.castShadow = true; o.receiveShadow = true; }
      });
      lap('3c Schild und Schatten');
      yield* addOutlinesSteps(isl);
      lap('3d Konturen');
      // Messhilfe: die Zahlen, die ein Neuaufbau berechnet hat (müssen denen des ersten Aufbaus gleichen: der Bau ist deterministisch)
      if (this.islandProfile) { this.islandProfile['#Hindernisse'] = walk.blockers.length; this.islandProfile['#Einebnungen'] = walk.pads?.length ?? 0; this.islandProfile['#Stege'] = sink.piers.length; }
      // Shader der Insel parallel vorübersetzen, bevor sie getauscht wird (sonst übersetzt der erste Bildaufbau alles am Stück)
      const warm = this.warmIsland?.(isl);
      if (warm) {
        let ready = false;
        warm.then(() => { ready = true; }, () => { ready = true; });
        for (let k = 0; k < 240 && !ready; k++) yield;
      }
      // Begrenzungskugeln jetzt rechnen, in Häppchen von 2 ms (4.3.6): sonst rechnet sie der erste Sichtbarkeitstest im Bild nach dem Tausch, bei einer
      // Mega-Insel rund 15 ms am Stück
      {
        const list = this.islandGeoScratch;
        list.length = 0;
        isl.traverse((o) => { if ((o as BoundsHolder).geometry) list.push(o as BoundsHolder); });
        let tb = performance.now();
        for (let k = 0; k < list.length; k++) {
          const o = list[k];
          if (o.isInstancedMesh && o.boundingSphere === null) o.computeBoundingSphere?.();
          if (o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
          if (performance.now() - tb > 2) { yield; tb = performance.now(); }
        }
        list.length = 0;
      }
      // Texturen vor dem Tausch hochladen, je Bild höchstens eine (4.3.6): beim ersten Besuch einer Mega-Insel kamen gemeinsame Texturen (Stein, Obsidian,
      // Marmor, Flaggen, Statuen) sonst alle im ersten Bild nach dem Tausch auf die Grafikkarte (bis 390 ms). Später geladene Inseln finden sie schon vor.
      const tu = this.texHook;
      if (tu) {
        const texs = this.islandTexScratch;
        texs.length = 0;
        isl.traverse((o) => {
          const m = (o as { material?: Material | Material[] }).material;
          if (!m) return;
          for (const mat of Array.isArray(m) ? m : [m]) {
            for (const k in mat) {
              const v = (mat as unknown as Record<string, unknown>)[k] as Texture | null;
              if (v && v.isTexture && v.image && !texs.includes(v)) texs.push(v);
            }
          }
        });
        for (let k = 0; k < texs.length; k++) if (!tu.ready(texs[k]) && tu.upload(texs[k])) yield 'gpu';
        texs.length = 0;
      }
      if (first) {
        // Bau-Daten des ersten Aufbaus gehören ab jetzt der Welt (jeder spätere Aufbau rechnet sie identisch nach und verwirft seine Kopie)
        for (const f of sink.campfires) this.campfires.push(f);
        for (const f of sink.chimneys) this.chimneys.push(f);
        for (const f of sink.smokeVents) this.smokeVents.push(f);
        for (const [k, v] of sink.villages) this.villages.set(k, v);
        for (const [k, v] of sink.patrols) this.patrolRoutes.set(k, v);
        slot.detailDone = true;
      }
      ok = true;
      // ---- Stufe 3 endet hier: fertig gebaut, noch nicht in der Szene (Tausch: commitIsland)
    } finally {
      if (!ok) {
        this.disposeIsland(slot);
        // abgebrochener erster Aufbau: halbe Bau-Daten nicht stehen lassen (der nächste Versuch beginnt sauber)
        if (first) { const w = slot.walk; w.blockers.length = 0; w.pads = undefined; w.lift = undefined; w.addPad = undefined; w.decks = undefined; w.roofs = undefined; w.field = undefined; w.fieldRaw = undefined; }
      }
    }
  }

  /**
   * Die fertig gebaute Insel in die Welt hängen: Szene, Listen (Sichtweite, Bewuchs-Kacheln, Lampen), Lichtquellen (Hof, Flamme, Bodenlicht),
   * Tiere, Namensschild, Banner des Spielers bei besetzten Inseln. Gegenstück: `disposeIsland`.
   */
  private commitIsland(slot: IslandSlot) {
    const vis = slot.vis;
    if (!vis || vis.committed) return;
    const s = slot.spec;
    vis.committed = true;
    this.scene.add(vis.group);
    vis.entry = { g: vis.group, x: s.x, z: s.z, r: s.r, id: s.def.id };
    this.islandGroups.push(vis.entry);
    for (const c of vis.vegChunks) this.vegChunks.push(c);
    for (const l of vis.lamps) this.lamps.push(l);
    for (const g of vis.glows) this.addGlows(g.list, g.ox, g.oz, vis);
    if (vis.label) this.scene.add(vis.label);
    propField.register(vis, vis.props, s.x, s.z, s.r); grassCarpet.register(vis, vis.group, s.x, s.z, s.r, slot.walk);
    flyFlags(vis.flags, true);
    const f = vis.fauna;
    // 4.9.8b: Inseln mit Inselleben-Blueprint haben ihre eigene, wettergesteuerte Tierwelt (`life/islandWildlife.ts`)
    if (f && !LIFE_BLUEPRINTS[f.def.id]) this.fauna.addIsland(f.def, f.x, f.z, f.r, f.trees, f.bushes, f.style, f.edge);
    this.dressOwner(slot);
  }

  /**
   * Die Darstellung einer Insel abbauen (auch eine halb oder fertig gebaute, nie gezeigte): Netze und Instanz-Puffer werden freigegeben, die geteilten
   * Materialien, Shader und Vorlagen bleiben im gemeinsamen Zwischenspeicher (Nachbarinseln behalten ihre Texturen). Die Daten der Insel bleiben.
   */
  private disposeIsland(slot: IslandSlot) {
    const vis = slot.vis;
    if (!vis) return;
    slot.vis = null;
    const s = slot.spec;
    if (vis.committed) {
      glowHub.removeOwner(vis);
      for (const c of vis.carriers) { c.removeFromParent(); swapRemove(this.fireCarriers, c); }
      for (const l of vis.lamps) swapRemove(this.lamps, l);
      if (vis.vegChunks.length) { const gone = new Set(vis.vegChunks); this.vegChunks = this.vegChunks.filter((c) => !gone.has(c)); }
      if (vis.entry) swapRemove(this.islandGroups, vis.entry);
      propField.unregister(vis); grassCarpet.unregister(vis);
      flyFlags(vis.flags, false);
      this.fauna.removeIsland(s.def.id);
      this.bannerTwins.delete(s.def.id);
      this.occFlags.delete(s.def.id);
    }
    // Konturen und Beleuchtung hängen am Baum: den ganzen Baum auf einmal freigeben (nie Kinder vorher abhängen)
    disposeObject(vis.group);
    if (vis.label) { markShared(vis.label.geometry); disposeObject(vis.label); }
    releaseNavForIsland(slot.walk);
  }

  /** Spielfigur und Bewohner erzeugen, sobald die Figuren-Daten geladen sind */
  /** Shader aller Figuren- und Effektarten vorkompilieren (beim Laden, hinter dem Ladebildschirm) */
  async warmup(renderer: WebGLRenderer, renderFrame: () => void, progress: (k: number) => void, onBlocking?: (on: boolean) => void, precompile?: (only?: readonly Object3D[]) => Promise<void>, prepare?: () => void) {
    if (!this.assets || !this.fx) { progress(1); return; }
    // Partikelsysteme einmal anstoßen (Puffer, Attribute, erste Aktualisierung), dann sofort ablaufen lassen
    const at = this.camera.position;
    this.spray.emit(24, at.x, 0.5, at.z + 8, { speed: 3, up: 5, life: 0.6, color: FOAM_COL, spread: 1 });
    this.dust.emit(12, at.x, 0.5, at.z + 8, { speed: 2, up: 3, life: 0.6, color: DIG_COL, spread: 1 });
    this.sparks.emit(12, at.x, 0.5, at.z + 8, { speed: 4, up: 4, life: 0.6, color: EMBER_COL, spread: 1 });
    // Lebendiges Meer: Signale, Wände, Schaumlinien, Leviathan und Kanonenkugeln einmal zeigen, damit ihre Shader jetzt übersetzt werden (Fix aus 4.3.3)
    this.seaEvents?.prewarm(true, at);
    this.huntView?.prewarm(true, at);
    const balls = this.naval?.prewarmProps(at) ?? null;
    if (balls) { balls.name = 'warmProps'; this.scene.add(balls); this.warmProps = balls; }
    // 6.0 – Kaltstart: vor dem Menü nur, was das Startbild zeigt; Ereignisse, Beute und Kugeln (tief unter dem Meer) folgen in `warmupRest`
    await warmupShaders({ renderer, scene: this.scene, camera: this.camera, renderFrame, onBlocking, precompile, prepare, cull: () => this.cullFigures(), whole: [this.ship.model.group], later: ['seaEvents', 'leviathan', 'treasureHunt', 'warmProps'] }, progress);
    this.spray.update(10); this.dust.update(10);
  }

  private warmProps: Group | null = null;
  /**
   * 6.0 – Kaltstart: gleich nach dem Startbild der Rest der Szene. Der Auftrag geht sofort an die Grafikkarte (vor `settleStreaming`: solange alle Inseln
   * stehen); danach zeichnen einige Bilder die Vorwärm-Objekte einmal unsichtbar tief unter dem Meer, dann verschwinden sie.
   */
  async warmupRest(precompile: () => Promise<void>): Promise<void> {
    try { await warmupRest(precompile); await new Promise((r) => setTimeout(r, 150)); } finally {
      const at = this.camera.position;
      this.seaEvents?.prewarm(false, at);
      this.huntView?.prewarm(false, at);
      this.warmProps?.removeFromParent();
      this.warmProps = null;
    }
  }

  /**
   * Zweite Vorwärm-Stufe (4.4B): Gegner-Figuren, Rüstungssets, alle Schiffsklassen und Effekte unsichtbar im Hintergrund vorübersetzen,
   * während das Menü steht. Das Spiel startet erst danach (`Game.awaitWarm`).
   */
  warmupExtras(renderer: WebGLRenderer, precompile?: () => Promise<void>): Promise<void> {
    if (!this.assets || !this.fx) return Promise.resolve();
    return warmupExtras({ renderer, scene: this.scene, camera: this.camera, assets: this.assets, fx: this.fx, particles: this.sparks, precompile, cataclysm: this.cataclysmFx });
  }

  /** 4.9.6c-2: beim ersten Spielstart Weltfiguren auf echtes PBR umstellen und ihre Programme vorübersetzen (siehe `warmupHeroWorld`) */
  warmupHeroWorld(renderer: WebGLRenderer, warmObj: (o: Object3D) => Promise<void>): Promise<void> {
    if (!this.assets || !this.fx) return Promise.resolve();
    return warmupHeroWorld({ renderer, scene: this.scene, camera: this.camera, assets: this.assets, fx: this.fx, particles: this.sparks, cataclysm: this.cataclysmFx }, warmObj, () => { this.lampPool.lights[0].shadow.needsUpdate = true; });
  }

  setCharacters(assets: CharacterAssets, look: CharacterLook, style: StyleId, overlay?: CombatOverlay) {
    for (const _ of this.setCharactersSteps(assets, look, style, overlay)) { /* in einem Zug */ }
  }

  /** Wie setCharacters, liefert aber nach jeder Figur den Fortschritt 0 … 1 (Ladebildschirm) */
  *setCharactersSteps(assets: CharacterAssets, look: CharacterLook, style: StyleId, overlay?: CombatOverlay): Generator<number, void> {
    this.assets = assets;
    this.player?.dispose();
    this.player = new Character(assets, look, true, true);
    // 4.93B-1: Säbel ziehen bzw. einrasten – Glanz an der Scheidenmündung und Klang
    this.player.onSabreSheath = this.onSabreSheath;
    this.scene.add(this.player.holder);
    if (overlay) this.overlay = overlay;
    if (!this.combat && this.overlay) {
      this.fx = new CombatFx(this.scene, this.sparks, this.dust);
      this.fx.decals.ground = (x, z) => this.groundProxy.height(x, z);
      this.actionFx = new ActionFx(this.scene);
      this.actionFx.cam = this.camera;
      this.naval = new NavalSystem(this.scene, this.seaEnv, this.fx, this.overlay, this.spray, this.sparks, this.ground, {
        shake: (a) => { this.shake = Math.max(this.shake, a); },
        kick: (dx, dz, k) => this.hitShake.impulse(dx, 0, dz, k),
        hitstop: (t) => { this.hitstop.t = Math.max(this.hitstop.t, t); this.hitstop.scale = 0.05; },
        message: (t) => this.onMessage(t),
        sunk: (e) => this.onShipSunk(e),
        loot: (g, shard) => this.onLoot(g, shard),
        fleetLost: (id) => this.onFleetLost(id),
        fleetKill: (id) => this.onFleetKill(id),
        battleStart: (m, w) => this.onBattleStart(m, w),
        battleEnd: (r) => this.onBattleEnd(r),
        peerHit: (e, dmg) => { if (e.peer?.mmo) this.onPeerHit?.(e.peer.mmo, dmg, false); },
        // 4.9: geteilte Gegner – Treffer eines eigenen Gegners auf ein Mitspieler-Schiff, Übertragung von Breitseiten und Bugschüssen
        entPeerHit: (e, id, dmg) => this.sharedEnts?.peerHit(e, id, dmg),
        volley: (s, side, n, tx, tz, bow) => this.sharedEnts?.volley(s, side, n, tx, tz, bow),
        waterHit: (x, z) => { this.seaGlow.splash(x, z, 3.4); },
        // 6.0: Schlacht am Horizont (Blitz, verspäteter Donner) und was von ihr bleibt (Trümmer, Überlebende)
        farShot: (x, y, z, dx, dz) => this.seaEvents?.view.far.shot(x, y, z, dx, dz),
        battleLoss: (e) => { if (!this.raid) this.seaEvents?.battleLoss(e); },
        boardReady: () => this.boardReady(),
        aiBoard: (e, what) => this.onAiBoard(e, what),
      });
      this.naval.player = this.ship;
      this.naval.bountyOf = (id) => this.bountyOf(id);
      this.naval.standingOf = (id) => this.standingOf(id);
      this.naval.smoke = this.smoke;
      this.naval.detail = this.smoke.scale;
      this.naval.debris = this.debris;
      this.naval.texUpload = { ready: (t) => this.texHook?.ready(t) ?? true, upload: (t) => this.texHook?.upload(t) ?? false };
      this.createSeaEvents();
      this.combat = new CombatSystem(this.scene, this.fx, this.overlay, assets, this.groundProxy, {
        heal: (n) => { if (this.foot) this.foot.hp = Math.min(this.foot.maxHp, this.foot.hp + n); },
        hitstop: (t, scale = 0.05) => { this.hitstop.t = Math.max(this.hitstop.t, t); this.hitstop.scale = Math.min(this.hitstop.scale, scale); this.camRig.punch(Math.min(1, t * 9)); },
        shake: (a) => { this.shake = Math.max(this.shake, a); },
        impact: (dx, dz, k) => this.impact(dx, dz, k),
        kill: (e) => { if (e.def.raid === 'boss' || e.def.boss) this.focusPulse.trigger(1, 1.3); this.onKill(e); },
        projTrail: (x, y, z, vx, vy, vz, col, r) => this.cataclysm.projTrail(x, y, z, vx, vy, vz, col, r),
        focus: (k) => this.focusPulse.trigger(k, 0.9),
        gold: (n) => this.onGold(n),
        message: (t) => this.onMessage(t),
        loot: (d) => this.onLootDrop(d),
        // Gischt (4.6C): Bremsspur im Flachwasser, Gegner fällt über Bord
        splash: (x, _y, z, big) => this.spray.emit(big ? 28 : 4, x, this.env.heightAt(x, z) + 0.1, z, { speed: big ? 3.6 : 1.6, up: big ? 7.5 : 2.4, life: big ? 1.1 : 0.55, color: FOAM_COL, spread: big ? 0.9 : 0.3 }),
      });
      this.combat.smoke = this.smoke;
      this.combat.sparks = this.sparks;
      // 4.6D: jeder Treffer der Figur mit Funken in Schlagrichtung, Staub/Gischt; Hochschleudern mit Energiespirale
      // 4.8B: Treffer gegen Kapitäne verfeindeter Nationen zu Fuß gehen an den Shard
      this.combat.onPeerHit = (id, raw) => this.onPeerHit?.(id, raw, true);
      this.combat.vfxHit = (x, y, z, dx, dz, col, el, heavy, crit, launch) => {
        this.cataclysm.hitImpact(x, y, z, dx, dz, col, el, heavy, crit);
        // 4.93B-1-Overhaul: jeder Säbel-Treffer mit hell aufblitzenden Metall-Funken und Salzwasser-Gischt
        if (isSabreStyle(this.foot?.fighter.style)) this.cataclysm.kino.sabreHit(x, y, z, dx, dz, heavy || crit);
        if (launch >= 6) this.cataclysm.launchFx(x, y, z, col);
      };
      this.combat.onSpawn = (o) => this.warmHook?.(o);
      // 4.91: geteilte Landgegner – Hiebe und Flächen auf Mitspieler, Warnflächen der Bosse für alle
      this.combat.onPeerStrike = (e, peer, dmg) => this.sharedEnts?.peerHitFoe(e, peer, dmg);
      this.combat.onTelegraph = (e, shape, x, z, yaw, size, width, delay) => this.sharedEnts?.sendTele(e, shape, x, z, yaw, size, width, delay);
      const home = this.ground.islands[0];
      for (const [dx, dz] of ANKER_DUMMIES) this.combat.addDummy(home.x + dx, home.z + dz, Math.atan2(-dx, -dz));
    }
    this.combat?.leaveIsland();
    this.events.cancel();
    this.foot = new PlayerFoot(this.player, style, {
      combat: this.combat, fx: this.fx, overlay: this.overlay,
      onDown: () => { this.downT = 3.2; this.onPlayerDown(); },
      actionFx: this.actionFx,
      shake: (k) => { this.shake = Math.max(this.shake, k); },
      slowmo: (t, k) => { this.hitstop.t = Math.max(this.hitstop.t, t); this.hitstop.scale = Math.min(this.hitstop.scale, k); },
      focus: (k) => this.focusPulse.trigger(k, 0.9),
      heavyKey: () => this.heavyKeyLabel,
      awakenKey: () => this.awakenKeyLabel,
      onUltimate: (_mv, spec, f) => this.ultimateBegins(spec, f),
      onUltStrike: (_mv, spec, f) => {
        // 4.93A: jedes Ultimate ging schon beim Auslösen an die Mitspieler (ganze Zeitachse: Aufladung, Entladung, Einschlag)
        this.ultimateStrikes(spec, f);
      },
      onAwaken: (on) => {
        const f = this.foot?.fighter;
        const st = f ? ACTION_STYLES[f.style] : null;
        this.cataclysm.setAwakenAura(on && f ? f : null, st?.color, st?.accent);
        audio.play(on ? 'cutin' : 'whoosh', on ? 0.9 : 0.5);
      },
      onMastery: (style, pts) => this.onFajiMastery(style, pts),
      onAwakenWave: (f, c, a) => this.cataclysm.awakenWave(f, c, a),
      onChain: (ax, ay, az, bx, by, bz, c) => this.cataclysm.chain(ax, ay, az, bx, by, bz, c),
      onKingWave: (x, y, z, r) => this.cataclysm.kingWave(x, y, z, r),
      // 4.7C: Wasserlauf – Kräuselringe und Fontänen
      onWater: (x, y, z, kind) => { this.cataclysm.waterStepFx(x, y, z, kind); this.seaGlow.splash(x, z, kind === 4 ? 2.4 : 0.9, kind === 4 ? 1 : 0.75); if (kind === 4) audio.play('splash', 0.6, { x, y, z }); },
      onExhausted: (x, y, z) => this.onExhausted(x, y, z),
      // 4.7B: Heilung (Priester, Lebensstrom) – Funken, Verbündete im Radius; Geistes-Faji – Darstellung und Klang
      onHeal: (k, r, f) => {
        this.sharedEnts?.sendAct('heal', f.x, f.y, f.z, f.yaw, f.style, 'priester', Math.round(Math.max(3, r)), f.x, f.y, f.z, this.mode === 'sail' || this.ownDeck);
        this.sparks.emit(20, f.x, f.y + 1, f.z, { speed: 1.4, up: 3, life: 0.9, color: HEAL_COL, gravity: -1, spread: 0.6 });
        if (r > 0) this.healAllies(f.x, f.z, r, k);
        // 4.8A: Gruppe und Verbündete im Radius, dazu ein angewählter verbündeter Mitspieler (gezielte Heilung über das Gruppenfenster)
        this.onPartyHeal?.(f.x, f.z, r, k);
        audio.play('moonChime', 0.6, { x: f.x, y: f.y, z: f.z });
      },
      onGeist: (kind, b, _c, f) => {
        this.sharedEnts?.sendAct('geist', f.x, f.y, f.z, f.yaw, f.style, ACTION_STYLES[f.style].element, kind, f.x + Math.sin(f.yaw) * 12, f.y, f.z + Math.cos(f.yaw) * 12, this.mode === 'sail' || this.ownDeck);
        this.cataclysm.geistFx(kind, f, kind >= 3 ? b : 0);
        // 4.91: 3-Akt-Regie (Aufladung, Hit-Stop mit Impact-Bildern, Druckwellen und Nachbeben)
        this.geistCine(kind, f);
        audio.play(kind === 4 ? 'quakeRumble' : kind === 3 ? 'thunderClap' : kind === 2 ? 'moonChime' : 'cutin', kind === 4 ? 1 : 0.7, { x: f.x, y: f.y, z: f.z });
        if (kind === 4) this.shake = Math.max(this.shake, 1);
      },
      // 4.6C: Sturm-Verfolgung, Klingen-Clash, Schwungfenster der Kampfkünste, Momentum-Spur
      onChase: (ox, oy, oz, f) => {
        this.cataclysm.chain(ox, oy + 1.1, oz, f.x, f.y + 1.1, f.z, ACTION_STYLES[f.style].accent);
        this.cataclysm.stormStepFx(ox, oy, oz, f.x, f.y, f.z, f.yaw, ACTION_STYLES[f.style].accent);
        audio.play('chase', 0.9, { x: f.x, y: f.y, z: f.z });
      },
      onClash: (x, y, z, yaw) => { this.cataclysm.clash(x, y, z, yaw); audio.play('clash', 1, { x, y, z }); },
      impactFrames: (n) => this.animeRig.impact(n),
      // 4.91: 3-Akt-Regie der Formen I – X (Aufladung beim Start, Treffermoment beim stärksten Treffer)
      onSkill: (slot, mv, f) => this.formAct1(slot, mv, f),
      onFormHit: (slot, mv, h, f) => this.formAct2(slot, mv, h, f),
      // 4.93A: Aufprall eines Faustkämpfers (Sturzangriff aus der Luft): Stoßkrone, Risse bzw. Gischt aus den Blender-Netzen statt Ring + Riss + Siegel
      onGroundSlam: (x, y, z, r, f) => {
        const au = autoActionOf(f.style);
        if (!au) return;
        this.cataclysm.kino.formImpact(DIRECTOR_TIMELINES[au.id], x, y, z, f.yaw, Math.max(0.7, Math.min(1.6, r / 4)), false);
        audio.kinoImpact(au.id, -1, { x, y, z }, !this.ground.islandAt(x, z), 0.8);
      },
      // 4.93B-1 Säbel: Gezeiten-Rhythmus, Gischt-Sicheln, Gezeiten-Parade
      onTide: (stacks, gained, f) => this.sabreTide(stacks, gained, f),
      onSickle: (stacks, f) => {
        this.cataclysm.kino.tideSickle(f.x, f.y, f.z, f.yaw, stacks);
        audio.sabre(SABRE_SFX.dash, 0.32, { x: f.x, y: f.y + 1, z: f.z }, 1.3);
      },
      onParry: (landed, f) => this.sabreParry(landed, f),
      // 4.93A: jede Stufe des Standard-Angriffs (Kette, Verzweigung, Schwer, Luft, Meteor, Finisher) geht beim Start an die Mitspieler –
      // sie sehen den Clip an der Figur und im Treffermoment die Wirkung. Formen und Ultimates melden sich selbst (auch beim Start).
      onMove: (mv, kind, f) => {
        if (kind === 'skill' || kind === 'ultimate' || kind === 'swap') return;
        const st = ACTION_STYLES[f.style];
        const far = mv.hits.length ? mv.hits[mv.hits.length - 1] : null;
        const reach = st.faji ? 14 : far ? (far.shape === 'line' ? far.range : far.shape === 'circle' ? Math.max(1.2, far.offset) : 2.2) : 2.2;
        const tx = f.x + Math.sin(f.yaw) * reach, tz = f.z + Math.cos(f.yaw) * reach;
        const code = swingCode(f.style, mv.id);
        this.sharedEnts?.sendAct('swing', f.x, f.y, f.z, f.yaw, f.style, mv.vfx || st.element, 0, tx, this.kinoY(tx, tz, f.y), tz, this.mode === 'sail' || this.ownDeck, code);
        // 4.93-Audio: Kampfruf der Spielfigur bei Kombo-Stufe 3+, schwerem Schlag und Finisher (selten, nie zu dicht);
        // 4.93B-1-Overhaul: der Säbel ruft beim Kombo-Finisher (Stufe 6) „Durchbruch!“ – die Formen haben ihre eigenen Rufe
        if (isSabreStyle(f.style)) { if (chainStage(code) === 6) audio.heroCry(SABRE_CRY.finisher, 0.95); }
        else if (chainStage(code) >= 3 || code === SWING_CODE.heavy || code === SWING_CODE.finisher) audio.heroShout('combo', code === SWING_CODE.finisher ? 0.6 : 0.18);
      },
      onSwing: (mv, h, f) => {
        const st = ACTION_STYLES[f.style];
        // 4.93B-1: die einzelnen Schnitte der Säbel-Formen (Zehnfach-Tanz mit steigender Tonhöhe, Halbmond-Salve, Tornado, Wirbelklinge)
        if (isSabreStyle(f.style) && f.moveKind === 'skill') this.sabreTick(mv, h, f);
        // 4.93A: Regie-Aktionen (Formen der ausgebauten Klassen) haben ihre eigene 4-Phasen-Regie – kein alter Standard-Effekt, kein
        // Einzelton, keine zweite Übertragung (die Form ging beim Start an die Mitspieler)
        if (!this.kino.legacyAllowed(mv.id)) { this.kinoStats.legacyBlocked++; return; }
        this.cataclysm.swingFx(h, f, mv.color || st.color, mv.vfx || st.element, mv.meteor, !!mv.heal);
        const at = { x: f.x, y: f.y, z: f.z };
        // die eigene Stimme der Klasse (ab Form 6 mit tiefer Schicht); 4.93A: die Übertragung an die Mitspieler geschieht einmal beim Start
        // des Angriffs (`onMove`, `formAct1`) – nicht mehr je Trefferfenster
        const slot = this.foot ? this.foot.engine.formSlot(mv) : 0;
        const el = mv.vfx || st.element;
        if (slot > 0) { audio.play(elementVoice(f.style, el, slot), 0.65, at); const layer = formVoiceLayer(slot); if (layer) audio.play(layer, 0.45, at); }
        if (h.shape === 'line') audio.play('bladeWave', 0.8, at);
        else if (h.shape === 'circle') audio.play('eruption', 0.8, at);
        if (st.faji) audio.power(st.element === 'sonne' ? 'licht' : st.element === 'schwarzloch' ? 'schatten' : st.element === 'mond' ? 'geist' : st.element, 0.6, at);
      },
      // 4.6D: Kettenschläge als Klingen-/Faustbögen, Dash-Nachbilder, Sturm-Schritt mit Blitz-Silhouetten
      onSlash: (mv, h, f, step) => {
        const st = ACTION_STYLES[f.style];
        // 4.93A: der vierte Schlag der Faustkämpfer-Kette (Vakuum-Stoß, Erd-Schmetterschlag) ist eine Regie-Aktion
        const tl = directorTimeline(mv.id);
        if (tl) { this.kinoAutoHit(tl, mv, h, f); return; }
        // 4.93B-1: die Stufen 1 – 5 der 6er-Speed-Kombo – je Stufe eigene Schnittspur, eigener Klang, leichte Kamera-Neigung
        if (isSabreStyle(f.style) && !mv.air) { const sg = chainStage(swingCode(f.style, mv.id)); if (sg >= 1 && sg <= 5) { if (mv.hits.indexOf(h) === 0) this.sabreStage(sg, f); return; } }
        this.cataclysm.slashFx(h, f, mv.color || st.color, mv.vfx || st.element, step, st.visual === 'faust' || st.faji, !f.grounded);
      },
      onDash: (ax, ay, az, bx, by, bz, f, air) => { this.camRig.dash(); this.cataclysm.dashFx(ax, ay, az, bx, by, bz, ACTION_STYLES[f.style].accent, air); },
      onStormStep: (ox, oy, oz, f) => this.cataclysm.stormStepFx(ox, oy, oz, f.x, f.y, f.z, f.yaw, ACTION_STYLES[f.style].accent),
      // 4.6E: Talent-Entladungen – Nachbeben des Ultimates, Element-Entladung beim Sturm-Schritt
      onAftershock: (x, z, r, f) => this.cataclysm.aftershockFx(x, z, r, ACTION_STYLES[f.style].accent),
      onStormBurst: (x, z, r, f) => this.cataclysm.stormBurstFx(x, f.y, z, r, ACTION_STYLES[f.style].accent, ACTION_STYLES[f.style].element),
      trail: (x, y, z, k) => {
        const wy = this.env.heightAt(x, z);
        if (y - wy < 0.45) this.spray.emit(3, x, wy + 0.1, z, { speed: 1.2 + k * 2, up: 1.4 + k, life: 0.5, color: FOAM_COL, spread: 0.25 });
        else this.fx?.puff(this.trailP.set(x, y + 0.05, z), k > 0.6 ? 2 : 1);
      },
    }, this.pendingAction ?? undefined);
    if (this.combat) this.combat.player = this.foot;
    this.style = style;
    this.faji = null;
    this.equip(style);
    this.attachToHelm();
    yield 0.1;

    // 4.9.8b: Inselleben der Heimatinsel aus ihrem Blueprint (Haupt-Figuren je Mechanik, Fill-Bevölkerung mit Tagesablauf)
    if (!this.townLife) {
      const home = this.ground.islands[0], def = this.islandDefs[0], bp = def ? LIFE_BLUEPRINTS[def.id] : undefined;
      if (bp && home) {
        const life = new IslandLife(bp, home.x, home.z, {
          assets, ground: this.ground, outline: this.outlineNpcs, add: (o) => this.scene.add(o),
          // 4.9.5: Waffenmeister Konrad trägt sein eigenes Gewand (Oberteil, Hose und Stiefel in einem Netz, heroWear.ts)
          dress: (id, look) => id === 'konrad' ? { ...look, gender: 'male', top: 'konrad', legs: 'keiner', feet: 'keiner', hands: 'keiner', hat: 'keiner' } : look,
        });
        for (const k of life.build(this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0)) yield 0.1 + 0.85 * k;
        life.onStrike = (x, y, z) => this.strikeAnvil(x, y, z);
        life.wireStrikes();
        this.townLife = life;
        for (const f of life.all) this.npcs.push(f);
        this.scene.add(this.cargo.group);
        this.harborLife = new HarborLife({
          assets, ground: this.ground,
          slots: this.slots.filter((s) => (s.spec.def.kind === 'harbor' || s.spec.def.kind === 'quiet') && !s.spec.def.skerry && s.bp.piers.length > 0)
            .map((s) => ({ id: s.spec.def.id, x: s.spec.def.x, z: s.spec.def.z, piers: s.bp.piers })),
          props: (id) => { const s = this.slots.find((q) => q.spec.def.id === id); return s?.vis?.committed && s.detailDone ? s.vis.props : null; },
          blockers: (id) => this.slots.find((q) => q.spec.def.id === id)?.walk.blockers ?? [],
          calm: (id) => {
            const def = this.islandDefs.find((d) => d.id === id);
            if (!def || this.war?.siegeOf(id) || this.skirmish?.current?.e.islandId === id) return false;
            return !def.kaiser || (!!this.team && (this.ownerFaction(def) ?? def.factionId) === this.team);
          },
          foes: (x, z, r) => !!this.combat?.enemies.some((e) => e.alive && Math.hypot(e.x - x, e.z - z) < r),
          tread: (spots) => grassCarpet.tread(spots),
        });
        // 5.0b: der Hafenmeister im Holzstand am Hauptsteg (gleiche Figur-Technik wie die Bewohner)
        this.harborMaster = new HarborMasterNpc(assets, home.x, home.z, (x, z) => this.ground.height(x, z), this.outlineNpcs);
        this.scene.add(this.harborMaster.holder);
        // 4.9.8b: Tierwelt der Insel aus demselben Blueprint (Möwen, Fische, Hunde, Katzen, Krabben)
        this.wildlife = new IslandWildlife(bp, home.x, home.z, life.nav, {
          height: (x, z, y) => this.ground.height(x, z, y),
          water: (x, z) => this.env.heightAt(x, z),
          blocked: (x, z, r, y) => { const c = this.ground.constrain(x, z, r, y); return Math.abs(c.x - x) + Math.abs(c.z - z) > 0.04; },
          warm: (o) => this.warmHook?.(o),
          upload: (t) => { this.texHook?.upload(t); },
        }, this.scene);
        this.wildlife.folk = life.all;
      }
    }
    if (!this.life) {
      this.life = new SeaLife(this.scene, this.islandDefs, this.spray, this.ground.piers, HOME_SPAWN);
      this.seaFauna ??= this.makeSeaFauna();
      this.life.onSplash = (x, z, r) => { this.seaGlow.splash(x, z, r); };
      if (this.seaEvents) this.seaEvents.drift = this.life.rafts;
      for (let i = 0; i < 2; i++) this.spawnFloaterSomewhere('raft');
      this.spawnFloaterSomewhere('bottle');
    }
  }

  private makeSeaFauna(): SeaFauna {
    return new SeaFauna({
      scene: this.scene,
      height: (x, z) => this.env.heightAt(x, z),
      shore: (x, z) => this.env.ocean.shoreDist(x, z),
      depth: (x, z) => visibleSeaDepth(x, z, this.env.ocean.shoreDist(x, z)),
      splash: (x, z, r, p) => this.seaGlow.splash(x, z, r, p),
      wake: (ax, az, bx, bz, r, foam, glow) => this.env.ocean.trace.add(ax, az, bx, bz, r, foam, glow),
      jet: (x, y, z, vx, vy, vz, size, life, alpha, fall, floor) => this.seaSpray.jet(x, y, z, vx, vy, vz, size, life, alpha, fall, floor),
      puff: (x, y, z, o) => this.smoke.puff(x, y, z, o),
      light: (x, y, z, vx, vy, vz, size, life, k, fall) => this.sparks.light(x, y, z, vx, vy, vz, size, life, k, fall),
      clock: () => windShared.uSkTime.value,
      glow: () => this.env.biolum.k,
      warm: (o) => this.warmHook?.(o),
      upload: (t) => { this.texHook?.upload(t); },
    });
  }

  /** Je Bild, nach den Schiffen: Meerestiere (ruhen im Raid, im Titelbild und in der privaten Instanz) */
  private frameSeaFauna(dt: number, s: Ship) {
    const f = this.seaFauna;
    if (!f) return;
    if (this.raid || this.title.active || this.prologue || !this.gates.traffic) { f.rest(); return; }
    const c = this.faunaCtx, p = this.focus, cam = this.camera.position, q = c.ship;
    q.x = s.hullFx.x; q.z = s.hullFx.z; q.heading = s.hullFx.h; q.speed = s.speed; q.L = s.cls.L; q.W = s.cls.W;
    c.focus.x = p.x; c.focus.z = p.z; c.cam.x = cam.x; c.cam.y = cam.y; c.cam.z = cam.z;
    c.sailing = this.mode === 'sail'; c.storm = Math.max(this.env.weather.p.fury ?? 0, this.env.weather.p.rain * 0.55);
    f.frame(dt, c);
  }

  /** 6.0: Schlachten und Belagerungen des Kriegs der Mächte, die gerade nur als Daten laufen (Blitze, Rauch und Donner am Horizont) */
  private warSites(out: FarSite[]) {
    const s = this.war?.state;
    if (!s || this.raid) return;
    const near = (x: number, z: number) => Math.hypot(x - this.x, z - this.z) < DIRECTOR.beaconRange;
    for (const b of s.battles) if (!b.ended && !b.live && near(b.x, b.z)) out.push({ id: b.id, x: b.x, z: b.z, a: nationFlare(b.nationA), b: nationFlare(b.nationB), r: 170 });
    for (const g of s.sieges) {
      const a = s.armadas.find((q) => q.id === g.armadaId);
      if (a && !a.live && g.progress < 1 && near(a.x, a.z)) out.push({ id: g.id, x: a.x, z: a.z, a: nationFlare(g.attacker), b: nationFlare(g.defender), r: 110 });
    }
  }

  /** Das lebendige Meer anlegen (einmal, sobald das Seesystem steht): Director, Strömungen, Signale, Leviathan */
  private createSeaEvents() {
    if (this.seaEvents || !this.naval) return;
    const w = this;
    this.seaEvents = new WorldEventsLive({
      groupSize: () => this.groupSize(),
      scene: this.scene,
      naval: this.naval,
      weather: this.env.weather,
      ocean: this.env.ocean.uniforms,
      smoke: this.smoke,
      spray: this.spray,
      heightAt: (x, z) => this.env.heightAt(x, z),
      foam: (ax, az, bx, bz, r, k) => this.env.ocean.trace.add(ax, az, bx, bz, r, k, 0),
      get ship() { return w.ship; },
      focus: () => this.playerPos,
      sailing: () => this.mode === 'sail' && !this.ship.moored,
      warm: (o) => this.warmHook?.(o),
      shake: (a) => { this.shake = Math.max(this.shake, a); },
      hurt: (dmg, x, z) => { if (dmg > 0) this.overlay?.number(new Vector3(x, 4, z), Math.round(dmg), 'hurt'); this.overlay?.hurt(); },
      fog: () => { const f = this.scene.fog as Fog; return { color: f.color, far: f.far }; },
      // Kriegs-Nachschub (4.5C): die laufenden Belagerungen des Kriegs der Mächte
      fronts: () => this.war?.supplyFronts(this.frontsTmp) ?? [],
      // 6.0: in Leucht-Nächten zieht das Geisterschiff
      glowNight: () => this.env.biolum.tonight(this.env.day, this.env.time) && glowNightK(this.env.time) > 0.35,
      warSites: (out) => this.warSites(out),
      warShips: (add) => { if (!this.raid) this.warLive?.farShips(add); },
    }, this.islandDefs, this.pendingSeaEvents.state, this.pendingSeaEvents.seed);
    this.seaEvents.onNews = (n) => this.onSeaNews(n);
    this.eventKit();
    if (this.life) this.seaEvents.drift = this.life.rafts;
    this.huntView = new TreasureHuntView(this.scene);
    this.createWarLive();
  }

  // ---------- Ökosystem der Mächte (Phase 4.5A) ----------

  /** Engine (reine Daten: Kassen, Diplomatie, Armadas, Schlachten, Belagerungen, Inselbesitz) */
  war: FactionWarEngine | null = null;
  /** Live-Schicht: echte Schiffe und Truppen in Spielernähe */
  warLive: FactionWarLive | null = null;
  /** Meldungen des Ökosystems an das Spiel (setzt `Game`) */
  onWarNews: (n: WarNotice) => void = () => {};
  private readonly nearFade = new NearFade();
  /** 4.9.8c-7: weich nachgeführte Höhe des Kamera-Drehpunkts (Treppen, Schwellen), im Schiffsraum gerechnet */
  private readonly pivot = new PivotSmoother();
  private pivotPrevY = Number.NaN;
  /** Wachen der Inseln, die einen neuen Herrn haben (nur in Spielernähe) */
  private readonly warGarrisons = new Map<string, Garrison>();
  private warGarT = 0;
  /** Die Spielfigur als Ziel feindlicher Belagerungstrupps (4.5B; stabiles Objekt, Werte frisch aus dem Kampfsystem) */
  private readonly warPlayerFoe: TroopFoe = (() => {
    const w = this;
    return { get x() { return w.combat?.player?.x ?? 0; }, get z() { return w.combat?.player?.z ?? 0; }, radius: 0.55, get alive() { return !!w.combat?.player?.active; } };
  })();

  /** Die Definitionen der Hauptkarte (auch während eines Raids, der sie vorübergehend tauscht) */
  private mainDefs(): IslandDef[] { return this.mainSaved?.defs ?? this.islandDefs; }

  /**
   * Ökosystem aus dem Spielstand übernehmen (oder neu beginnen, wenn es fehlt oder unbrauchbar ist): Inseldaten → Engine, danach alle stehenden Inseln
   * nach ihrem Besitzer einkleiden.
   */
  seedFactionWar(raw: unknown, seed: number) {
    this.warLive?.releaseAll();
    for (const g of this.warGarrisons.values()) g.dispose();
    this.warGarrisons.clear();
    const w = warWorldFromDefs(this.mainDefs(), WAR_REGISTRY);
    const state = cleanFactionWar(raw, WAR_REGISTRY, w.islands);
    this.war = new FactionWarEngine(WAR_REGISTRY, w.islands, w.obstacles, state, seed);
    this.warLive = null;
    this.createWarLive();
    for (const sl of this.slots) if (sl.vis?.committed) this.dressOwner(sl);
  }

  /** Live-Schicht anlegen, sobald Engine und Seesystem stehen */
  private createWarLive() {
    if (this.warLive || !this.war || !this.naval) return;
    const w = this;
    this.warLive = new FactionWarLive({
      scene: this.scene,
      naval: this.naval,
      get ship() { return w.ship; },
      focus: () => this.playerPos,
      warm: (o) => this.warmHook?.(o),
      islandWalk: (id) => {
        const k = this.islandDefs.findIndex((d) => d.id === id);
        const sl = k >= 0 ? this.slots[k] : undefined;
        if (!sl?.vis?.committed || sl.spec.def.id !== id) return null;
        return { walk: sl.walk, nav: navForIsland(sl.walk) };
      },
      troopBase: () => this.troopWorld,
      get playerId() { return w.playerEntityId; },
      // Landkampf an den Kontrollpunkten (4.5B): wie die Verbände im Raid treffen feindliche Trupps Spielfigur (abgeschwächt) und Verbündete
      playerFoe: () => this.warPlayerFoe,
      crew: () => this.combat?.allies ?? NO_FOES,
      strike: (t, dmg, dx, dz, heavy) => {
        const c = this.combat;
        if (!c) return;
        if (t === this.warPlayerFoe) c.strikePlayer(dmg * HORDE_DMG.player, dx, dz, heavy);
        else (t as { receive?(d: number, x: number, z: number): void }).receive?.(dmg * HORDE_DMG.crew, dx, dz);
      },
      onFoot: () => this.mode === 'foot' && !!this.foot && this.landed && !this.raid,
      setMass: (list) => { const c = this.combat; if (c && !this.raid) c.mass = list ?? []; },
    }, this.war);
    // Grenzfesten in fremder Hand stellen keine Marine-Patrouillen
    this.naval.fortOwner = (id) => {
      const o = this.war?.ownerOf(id) ?? 'marine';
      return WAR_REGISTRY.get(o)?.heraldry ?? null;
    };
  }

  /**
   * Ein Logikschritt des Ökosystems: Engine (Spielzeit), Meldungen, echte Schiffe und Truppen. 4.7E: die Welt-Simulation der fünf Mächte läuft
   * dauerhaft auf der ganzen Karte – auch in der privaten Einführung und während eines Raids, nur mit Daten (keine Netze); nur im Titelbild und auf
   * der Prolog-Bühne ruht sie. Echte Schiffe und Truppen (Live-Schicht) gibt es weiterhin nur in der geteilten Welt außerhalb eines Raids.
   */
  private updateWar(dt: number) {
    const war = this.war;
    if (!war) return;
    const halt = this.title.active || this.gates.stage;
    const rest = halt || !!this.raid || !this.gates.traffic;
    if (!halt) {
      war.update(dt);
      const news = war.drain();
      for (let i = 0; i < news.length; i++) this.onWarNotice(news[i]);
    }
    if (this.warLive) { this.warLive.paused = rest; this.warLive.update(dt); }
    this.updateWarGarrisons(dt);
  }

  /** 4.7E: Inseln, die während eines Raids den Herrn gewechselt haben (die Hauptkarte ruht): nach dem Raid neu einkleiden */
  private readonly warRestyle = new Set<string>();

  private onWarNotice(n: WarNotice) {
    if (n.type === 'gefallen') {
      // die Insel steht gerade da: neu einkleiden (Banner, Laternen, Namensschild, Wachen); sonst liest der nächste Aufbau den neuen Herrn
      if (this.raid) this.warRestyle.add(n.islandId);
      else {
        const k = this.islandDefs.findIndex((d) => d.id === n.islandId);
        if (k >= 0) this.streamer.restyle(k);
      }
      const g = this.warGarrisons.get(n.islandId);
      if (g) { g.dispose(); this.warGarrisons.delete(n.islandId); }
    }
    this.onWarNews(n);
  }

  // ---------- 4.7E: Team des Spielers ----------

  /** Team (Macht-Kennung), dem der Spieler die Treue geschworen hat; setzt das Spiel (`Game.applyAllegiance`) */
  team: string | null = null;
  setTeam(team: string | null) { this.team = team; }

  /** Verbündete Trupps in Spielernähe für die Ziel-Erfassung: Wachen eroberter Team-Inseln und die Team-Seite einer Belagerung (Liste wiederverwendet) */
  private readonly alliedList: TroopSquad[] = [];
  alliedSquads(): readonly TroopSquad[] {
    const out = this.alliedList;
    out.length = 0;
    const team = this.team, war = this.war;
    if (!team || !war) return out;
    for (const [id, g] of this.warGarrisons) if (war.ownerOf(id) === team) for (const q of g.squads) out.push(q);
    const sq = this.warLive?.siegeSquads, sv = this.warLive?.siegeView;
    const sg = sv ? war.siegeById(sv.siegeId) : null;
    if (sq && sg) {
      const side = sg.attacker === team ? 0 : sg.defender === team ? 1 : -1;
      if (side >= 0) for (const q of sq[side]) out.push(q);
    }
    return out;
  }

  /** Macht (Heraldik) des aktuellen Herrn einer Insel; Inseln außerhalb des Ökosystems behalten ihren Besitzer aus den Daten */
  ownerFaction(def: IslandDef): FactionId | null {
    const war = this.war;
    if (!war || !war.island(def.id)) return def.factionId ?? null;
    const o = war.ownerOf(def.id);
    return o ? WAR_REGISTRY.get(o)?.heraldry ?? def.factionId ?? null : null;
  }

  /** Hat die Insel einen anderen Herrn als beim Weltstart? */
  ownerShifted(def: IslandDef): boolean { return !!this.war?.ownerChanged(def.id); }

  /** Name des Herrn für das Namensschild */
  private ownerName(def: IslandDef): string | undefined {
    if (this.ownerShifted(def)) { const n = WAR_REGISTRY.get(this.war!.ownerOf(def.id)); return n?.name; }
    return def.factionId ? FACTIONS[def.factionId].name : undefined;
  }

  /**
   * Eine stehende Insel nach ihrem Herrn einkleiden (Laden einer Insel und Besitzerwechsel): Banner (Flagge des Spielers bei einer Besatzung, sonst die
   * Macht des neuen Herrn), Laternenfarbe, Namensschild. Die Bauten selbst bleiben die des Gründers (gleiche Kollision, deterministischer Aufbau).
   */
  private dressOwner(slot: IslandSlot | undefined) {
    const vis = slot?.vis;
    if (!slot || !vis) return;
    const def = slot.spec.def;
    const occ = this.occupied.get(def.id);
    const shifted = this.ownerShifted(def);
    const fid = shifted ? this.ownerFaction(def) : null;
    if (occ) this.swapBanners(def.id, occ.look);
    else if (shifted || this.bannerTwins.has(def.id)) this.swapBanners(def.id, null, fid);
    this.swapLanterns(vis.group, fid);
    for (const f of vis.flags) hoist(f, fid, occ ? { flag: occ.look.flag, color: occ.look.flagColor, power: null } : null);
    const want = this.ownerName(def);
    if (vis.label && vis.labelOwner !== want) {
      if (vis.labelOwner !== undefined || shifted) {
        const site = def.site ? SITES[def.site] : null;
        const old = vis.label;
        const label = islandLabel(def.name, def.kind, def.level, site?.label, want);
        label.position.copy(old.position);
        label.visible = old.visible;
        if (vis.committed) { this.scene.remove(old); this.scene.add(label); }
        markShared(old.geometry); disposeObject(old);
        vis.label = label;
      }
      vis.labelOwner = want;
    }
  }

  /** Laternen der Bauten in der Farbe des Herrn (Kurogane: glühend rot); null = zurück zur Farbe des Gründers */
  private swapLanterns(g: Group, fid: FactionId | null) {
    g.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const orig = (m.userData.lanternOrig as Material | undefined) ?? m.material;
      if (!(orig as Material).userData?.factionLantern) return;
      if (fid) { m.userData.lanternOrig = orig; m.material = factionRole(fid, 'lantern'); }
      else if (m.userData.lanternOrig) { m.material = orig; delete m.userData.lanternOrig; }
    });
  }

  /** Wachen der Inseln mit neuem Herrn: erscheinen unter 520 m, verschwinden jenseits von 780 m (nicht bei laufenden Belagerungstrupps) */
  private updateWarGarrisons(dt: number) {
    const war = this.war;
    const pp = this.playerPos;
    for (const g of this.warGarrisons.values()) g.update(dt, this.env.clock, { x: pp.x, z: pp.z, yaw: 0 });
    this.warGarT -= dt;
    if (this.warGarT > 0) return;
    this.warGarT = 0.5;
    if (!war || this.raid || !this.assets) {
      for (const g of this.warGarrisons.values()) g.dispose();
      this.warGarrisons.clear();
      return;
    }
    const siegeIsland = this.warLive?.siegeView ? war.siegeById(this.warLive.siegeView.siegeId)?.islandId ?? null : null;
    for (const w of war.islands) {
      if (!war.ownerChanged(w.id)) continue;
      const have = this.warGarrisons.get(w.id);
      const d = Math.hypot(w.x - pp.x, w.z - pp.z) - w.r;
      const k = this.islandDefs.findIndex((x) => x.id === w.id);
      const sl = k >= 0 ? this.slots[k] : undefined;
      const ok = !!sl?.vis?.committed && !this.occupied.has(w.id) && siegeIsland !== w.id && !war.besieged(w.id);
      if (have && (!ok || d > 780)) { have.dispose(); this.warGarrisons.delete(w.id); continue; }
      if (have || !ok || d > 520) continue;
      const fid = this.ownerFaction(sl!.spec.def);
      if (!fid) continue;
      const isl = sl!.walk;
      const nav = navForIsland(isl);
      const routes = this.patrolRoutes.get(w.id) ?? [this.ringRoute(isl)];
      const world = { ...this.troopWorld, enemies: () => NO_FOES, nav: () => nav };
      this.warGarrisons.set(w.id, new Garrison(this.scene, hordePalette(fid), routes, Math.max(4, sl!.spec.def.level ?? 8), this.playerEntityId, world, nav));
    }
  }

  /** Rundgang um die Inselmitte (Inseln ohne eigene Wachrunden) */
  private ringRoute(isl: WalkIsland): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; out.push({ x: isl.x + Math.sin(a) * isl.r * 0.45, z: isl.z + Math.cos(a) * isl.r * 0.45 }); }
    return out;
  }

  /** Zustand des Ökosystems für den Spielstand (echte Schiffe vorher zurückschreiben; im Spielstand ist nichts „live“) */
  factionWarSnapshot(): FactionWarState | null {
    if (!this.war) return null;
    this.warLive?.flush();
    const s = this.war.snapshot();
    for (const a of s.armadas) a.live = false;
    for (const b of s.battles) b.live = false;
    for (const g of s.sieges) g.live = false;
    return s;
  }

  /** Zustand des lebendigen Meeres aus dem Spielstand übernehmen (vor oder nach dem Aufbau des Seesystems) */
  seedSeaEvents(state: WorldEventState | null, seed: number) {
    this.pendingSeaEvents = { state, seed };
    this.seaEvents?.load(state, seed);
  }

  /** Meldungen des lebendigen Meeres an das Spiel (Belohnungen, Markt, Hinweise; setzt `Game`) */
  onSeaNews: (n: import('./worldEventsLive').SeaEventNews) => void = () => {};

  /** Floß oder Flasche irgendwo in der Bernsteinsee, nicht auf Inseln */
  private spawnFloaterSomewhere(kind: 'raft' | 'bottle') {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, d = 150 + Math.random() * 650 * WORLD_SCALE;
      const x = BERNSTEINSEE.x + Math.cos(a) * d, z = BERNSTEINSEE.z + Math.sin(a) * d;
      if (!this.ground.islandAt(x, z, 40)) { this.life?.spawnFloater(kind, x, z); return; }
    }
  }

  /** Grabstellen für Schatzkarten und Schatz-Aufträge setzen */
  setDigs(islandIds: string[]) {
    if (!this.life) return;
    for (const d of [...this.life.digs]) if (!islandIds.includes(d.island)) this.life.removeDig(d);
    for (const id of new Set(islandIds)) {
      if (this.life.digs.some((d) => d.island === id)) continue;
      const def = this.islandDefs.find((i) => i.id === id);
      if (def) this.life.addDig(def, (x, z) => { const h = this.ground.height(x, z); return Number.isFinite(h) ? h : 1.3; });
    }
  }

  /** Fähigkeiten der Spielfigur einrichten (nach dem Laden eines Spielstands) */
  setSkills(skills: SkillState, level: number) {
    if (!this.player || !this.foot || !this.combat || !this.fx || !this.overlay) return;
    this.faji = new FajiController(skills, this.foot, this.player, this.combat, this.fx, this.sparks, this.scene, this.groundProxy, this.overlay,
      (a) => { this.shake = Math.max(this.shake, a); },
      (t) => { this.hitstop.t = Math.max(this.hitstop.t, t); this.hitstop.scale = 0.05; });
    this.faji.refresh(level, this.style);
    this.faji.onEmpty = () => this.onOpenSkills();
  }

  /** Tastenkappe für „Schwer“ (Finisher-Hinweis), setzt das Spiel */
  heavyKeyLabel = '';
  /** Action-Stil für die nächste Spielfigur (Spielstand), solange noch keine steht */
  private pendingAction: ActionStyleId | null = null;

  /** Action-Stil setzen ohne Kampf-Effekt (Laden, an Bord, Editor) */
  setActionStyle(id: ActionStyleId) {
    this.pendingAction = id;
    if (!this.foot) return;
    if (this.foot.actionStyle !== id) this.foot.engine.switchStyle(id);
    const vis = ACTION_STYLES[id].visual;
    if (vis !== this.style) { this.foot.style = vis; this.style = vis; this.equip(vis); }
    // 4.9.5b: gleicher Darstellungsstil, andere Spezialisierung (Feuer → Eis): andere Meshy-Waffe
    else if (this.player && heroWeaponOf(vis, id) !== this.heroWeapon) this.equip(vis);
  }

  /** Aktueller Action-Stil der Spielfigur */
  get actionStyle(): ActionStyleId { return this.foot?.actionStyle ?? this.pendingAction ?? actionStyleOf(this.style); }

  /** Was das Fighter-HUD braucht: Stil, Abklingzeiten der vier Kampfkünste, Treffer, letzter Angriff, Luft, Finisher; null = nicht zu Fuß */
  fighterView(): FighterView | null {
    const f = this.foot;
    // 4.9: auch am Steuerrad (Formen, Geistes-Faji und Ultimate wirken dort über dem Meer; Abklingzeiten aus `helmCd`)
    const helm = !!f && this.mode === 'sail' && this.helmArtsReady;
    if (!f || (!helm && (this.mode !== 'foot' || !f.onFoot))) return null;
    const st = f.fighter;
    const v = this.fighterTmp;
    const def = ACTION_STYLES[st.style];
    v.style = st.style;
    // 4.7B: zehn Formen – frei über den Klassenbaum (Form k an Knoten 1, 6, 12 … 54)
    for (let i = 0; i < 10; i++) {
      const sk = def.skills[i];
      v.cd[i] = helm ? (sk ? Math.min(1, this.helmCd[i] / seaArtCd(sk.cd)) : 0) : f.engine.skillFrac(i + 1);
      v.locked[i] = i + 1 > st.formsOpen;
      v.lockForm[i] = FORM_NODES[i];
    }
    for (let i = 0; i < 4; i++) { v.geistRank[i] = helm ? Math.max(1, st.geistRank[i]) : st.geistRank[i]; v.geist[i] = helm ? Math.min(1, this.helmGeistCd[i] / SEA_GEIST[i].cd) : f.engine.geistFrac(i); }
    v.classLabel = this.classLabel;
    v.role = this.classRole;
    v.hits = st.hits;
    v.label = st.lastLabel;
    v.air = !st.grounded;
    v.finisher = !!st.finisherId;
    v.perfect = st.counterT > 0;
    v.counter = st.counterStance > 0;
    v.will = f.engine.willFrac;
    v.awakeS = st.awakenT;
    v.awake = st.awakenT > 0 ? st.awakenT / WILL.awakenDur : 0;
    v.ult = f.engine.ultAvailable;
    v.ultName = def.ultimate?.label ?? '';
    v.aura = st.aura;
    v.form = def.faji ? st.form : 0;
    v.formFrac = def.faji ? this.formFracOf(st.style) : 0;
    return v;
  }
  /** 4.7B: Klasse und Rolle für das Fighter-HUD (setzt das Spiel) */
  classLabel = '';
  classRole = '';
  private readonly fighterTmp: FighterView & { cd: number[]; locked: boolean[]; lockForm: number[]; geistRank: number[]; geist: number[] } = {
    style: 'saebel', cd: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], hits: 0, label: '', air: false, finisher: false, perfect: false, counter: false,
    will: 0, awake: 0, awakeS: 0, ult: false, ultName: '', aura: 0, form: 0, formFrac: 0, locked: new Array<boolean>(10).fill(false), lockForm: new Array<number>(10).fill(1),
    geistRank: [0, 0, 0, 0], geist: [0, 0, 0, 0], classLabel: '', role: '',
  };
  /** Fortschritt zur nächsten Faji-Form (setzt das Spiel aus der Meisterschaft) */
  formFracOf: (style: ActionStyleId) => number = () => 0;

  // ---------- 4.6B: Ultimates in der Welt ----------

  /** Regie der Kataklysmen mit ihrem Anschluss an Meer, Himmel, Boden, Schiffe und Trümmer */
  private makeCataclysm(): CataclysmDirector {
    const w = this;
    const dir = new Vector3();
    return new CataclysmDirector({
      fx: this.cataclysmFx,
      vfx: this.vfx,
      get combatFx() { return w.fx; },
      get naval() { return w.naval; },
      get debris() { return w.debris; },
      isLand: (x, z) => { const isl = w.ground.islandAt(x, z); if (!isl) return false; const h = w.groundProxy.height(x, z); return Number.isFinite(h) && h > 0.3; },
      groundY: (x, z, y) => { const h = w.groundProxy.height(x, z, y + 2); return Number.isFinite(h) && h > -50 ? h : w.env.heightAt(x, z); },
      waterY: (x, z) => w.env.heightAt(x, z),
      setTrench: (ax, az, bx, bz, hw, depth) => w.env.ocean.setTrench(ax, az, bx, bz, hw, depth),
      setRift: (x, y, z, k, color) => {
        const u = w.env.sky.skyU;
        if (k <= 0) { if (u.uRift.value.w !== 0) u.uRift.value.w = 0; return; }
        dir.set(x, y + 650, z).sub(w.camera.position).normalize();
        u.uRift.value.set(dir.x, dir.y, dir.z, k);
        u.uRiftCol.value.copy(color);
      },
      shake: (k) => { w.shake = Math.max(w.shake, k); },
      lightning: (x, z) => w.env.weather.strikeAt(w.camera.position, x, z),
      cracks: (n) => w.onCracks(n),
      sound: (n, v, x, y, z) => audio.play(n, v, { x, y, z }),
      impactFrames: (n) => w.animeRig.impact(n),
      darken: (k) => { w.darkK = k; },
      skyLook: (k) => { w.skyLookK = k; },
      decisive: () => w.cineDecisive(),
      trenchStart: (x, z, dx, dz) => w.ownTrenchStart(x, z, dx, dz),
      // 4.91: Formen und Geistes-Faji – Kamera-Annäherung (Akt 1), Hit-Stop und Impact-Bilder im Treffermoment (Akt 2)
      focus: (k, dur) => w.focusPulse.trigger(k, dur),
      formStop: (c) => w.formStop(c),
    });
  }

  /**
   * 4.91: Akt 2 einer Form bzw. eines Geistes-Faji – Hit-Stop (die Spielzeit läuft im Zeitmaß `stopScale`) und Anime-Impact-Bilder (Stufe I – VII
   * nur Tusche, VIII – X mit invertiertem erstem Bild). Während eines Ultimates führt dessen Kino-Regie Zeit und Bild.
   */
  private formStop(c: FormCinema) {
    if (this.cine.active) return;
    if (c.hitstop > 0) { this.hitstop.t = Math.max(this.hitstop.t, c.hitstop); this.hitstop.scale = Math.min(this.hitstop.scale, c.stopScale); }
    if (c.frames > 0) this.animeRig.impact(c.frames, c.soft);
    this.formStats.stops++;
  }

  /** 4.91: Zähler der Form-Regie (Prüfungen) */
  readonly formStats = { charges: 0, hits: 0, stops: 0, geist: 0, sea: 0 };

  /** 4.91 Akt 1 einer Form zu Fuß (Start der Form): Aufladung an der Figur */
  private formAct1(slot: number, mv: ActionMove | null, f: FighterState) {
    if (slot <= 0 || this.cine.active) return;
    // 4.93A: Kino-Endgame-Regie statt der 3-Akt-Kurzregie (nie beides)
    const tl = mv ? directorTimeline(mv.id) : null;
    if (tl && mv) { this.kinoFootBegin(tl, mv, f); return; }
    const st = ACTION_STYLES[f.style];
    this.cataclysm.formCharge(formCinema(slot), f.x, f.y, f.z, mv?.color || st.color, st.accent, 1, mv?.vfx || st.element);
    this.formStats.charges++;
    // 4.93A: die Form geht beim Start an die Mitspieler (Clip an der Figur, Wirkung im Treffermoment)
    { const reach = st.faji ? 14 : 2.2, tx = f.x + Math.sin(f.yaw) * reach, tz = f.z + Math.cos(f.yaw) * reach;
      this.sharedEnts?.sendAct('art', f.x, f.y, f.z, f.yaw, f.style, mv?.vfx || st.element, slot, tx, f.y, tz, this.mode === 'sail' || this.ownDeck); }
  }

  /**
   * 4.91 Akt 2 + 3 einer Form zu Fuß: im Treffermoment ihres stärksten Treffers. Geschosse schlagen erst am Ziel ein (weiche Zielhilfe bzw.
   * volle Reichweite): dort fällt der Treffermoment nach der Flugzeit.
   */
  private formAct2(slot: number, mv: ActionMove, h: ActionHit, f: FighterState) {
    if (slot <= 0 || this.cine.active) return;
    const tl = directorTimeline(mv.id);
    if (tl) { this.kinoFootHit(tl, h, f); return; }
    const st = ACTION_STYLES[f.style], c = formCinema(slot);
    const col = mv.color || st.color, el = mv.vfx || st.element;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    this.formStats.hits++;
    if (h.projectile) {
      const d = Math.max(4, Math.min(h.range, this.softTargetDist(f, h.range)));
      const x = f.x + fx * d, z = f.z + fz * d;
      this.cataclysm.queueFormImpact(projectileTime(d, h.projectile.speed), c, x, f.y, z, f.yaw, col, st.accent, el);
      return;
    }
    const a = hitReach(h);
    this.cataclysm.formImpact(c, f.x + fx * a, f.y, f.z + fz * a, f.yaw, col, st.accent, el);
  }

  /** Abstand zum nächsten Gegner in Blickrichtung (Kegel ±35°) bis `max` m – sonst `max` */
  private softTargetDist(f: FighterState, max: number): number {
    const c = this.combat;
    if (!c) return max;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    let best = max;
    for (const e of c.enemies) {
      if (!e.alive) continue;
      const dx = e.x - f.x, dz = e.z - f.z, d = Math.hypot(dx, dz);
      if (d >= best || d < 0.5) continue;
      if ((dx * fx + dz * fz) / d < 0.82) continue;
      best = d;
    }
    return best;
  }

  /** 4.91: Geistes-Faji zu Fuß bzw. an Deck – Aufladung und Treffermoment fallen zusammen (die Kraft wirkt sofort) */
  private geistCine(kind: number, f: FighterState) {
    if (this.cine.active) return;
    const st = ACTION_STYLES[f.style], c = geistCinema(kind);
    const col = kind === 2 ? '#3AE89A' : kind === 1 || kind === 4 ? '#FFD27A' : '#9A6AFF';
    this.cataclysm.formCharge(c, f.x, f.y, f.z, col, st.accent, 1, kind === 2 ? 'sonne' : kind === 4 ? 'koenig' : st.element);
    this.cataclysm.formImpact(c, f.x, f.y, f.z, f.yaw, col, kind === 2 ? '#FFE9A8' : st.accent, kind === 2 ? 'sonne' : kind === 4 ? 'koenig' : st.element);
    this.formStats.geist++;
  }

  // ---------- 4.93A: Kino-Endgame-Regie (vier Phasen je Form und Ultimate) ----------

  /** Kampfmodus der Spielfigur: am Steuerrad (auch ein Wirken, das vom Steuerrad ausging) oder zu Fuß */
  combatMode(): CombatMode { return combatModeOf({ sailing: this.mode === 'sail', helmCast: this.helmUlt.live }); }

  private kinoTm(tl: DirectorTimeline) { const k = this.kinoTimes; k.t1 = tl.t1; k.t2 = tl.t2; k.total = tl.total; k.silenceMs = tl.silenceMs; k.apexMs = tl.apexSilenceMs; return k; }

  /** Boden- bzw. Wasserhöhe für die Regie-Effekte */
  private kinoY(x: number, z: number, y: number): number {
    if (!this.ground.islandAt(x, z)) return this.env.heightAt(x, z);
    const h = this.groundProxy.height(x, z, y + 2);
    return Number.isFinite(h) && h > -50 ? h : this.env.heightAt(x, z);
  }

  /** Wie weit vor der Figur wirkt ein Treffer (m)? Linien bis zum nächsten Gegner bzw. ihrer Reichweite, Kreise an ihrem Versatz */
  private kinoReach(h: ActionHit, f: FighterState, mv: ActionMove | null): number {
    if (mv && mv.dashTo > 0) return mv.dashTo;
    if (h.shape === 'line') return Math.max(4, Math.min(h.range, this.softTargetDist(f, h.range)));
    if (h.shape === 'circle') return h.offset;
    return Math.max(1.5, h.range * 0.55);
  }

  /** Regie-Form zu Fuß beginnen (Phase 1): Zeitachse, Aufbau an der Figur, Klang der ganzen Form, Übertragung an die Mitspieler */
  private kinoFootBegin(tl: DirectorTimeline, mv: ActionMove, f: FighterState) {
    const st = ACTION_STYLES[f.style];
    const h = mv.hits[decisiveHit(mv.hits)] ?? mv.hits[0];
    const reach = h ? this.kinoReach(h, f, mv) : 2;
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const A = this.kinoAt;
    A.ox = f.x; A.oy = f.y; A.oz = f.z; A.yaw = f.yaw; A.reach = reach;
    A.tx = f.x + fx * reach; A.tz = f.z + fz * reach; A.ty = this.kinoY(A.tx, A.tz, f.y);
    A.sea = !this.ground.islandAt(f.x, f.z);
    this.kino.begin(tl.id, 'foot');
    this.cataclysm.kino.formBuild(tl, f.x, f.y, f.z, f.yaw, 1, A.sea);
    this.kinoVoice = audio.kinoBegin(tl.id, this.kinoTm(tl), { x: f.x, y: f.y, z: f.z }, A.sea, 1, true);
    // 4.93B-1: Dash-Schnitte des Säbels (Finte, Sturmschritt) neigen die Schulterkamera kurz in die Schnittrichtung
    if (tl.style === 'saebel' && (tl.slot === 2 || tl.slot === 4)) this.camRig.cutRoll(tl.slot === 2 ? -1 : 1, SABRE_TUNING.rollDeg);
    this.sharedEnts?.sendAct('art', f.x, f.y, f.z, f.yaw, f.style, mv.vfx || st.element, tl.slot, A.tx, A.ty, A.tz, this.mode === 'sail' || this.ownDeck);
    this.formStats.charges++;
    this.kinoStats.forms++;
  }

  /** Treffermoment einer Regie-Form zu Fuß (stärkster Treffer der Engine): Phase 3 – Einschlag am Ziel, Impact-Frame, Hit-Stop, Kamera-Stoß */
  private kinoFootHit(tl: DirectorTimeline, h: ActionHit, f: FighterState) {
    const d = this.kinoReach(h, f, null);
    const x = f.x + Math.sin(f.yaw) * d, z = f.z + Math.cos(f.yaw) * d;
    const A = this.kinoAt;
    A.tx = x; A.tz = z; A.ty = this.kinoY(x, z, f.y); A.yaw = f.yaw;
    this.cataclysm.kino.formImpact(tl, x, A.ty, z, f.yaw, 1, false);
    this.formStats.hits++;
    // 4.93A/4.93B-1 Gesetz 3: zu Fuß prallt die Form an jedem Schiffsrumpf im Wirkungsbereich ab – Funkenflug und metallisches Klirren
    this.footDeflect(x, A.ty, z, f, tl.style === 'saebel');
    if (this.kino.id === tl.id && this.kino.impactNow()) this.kinoImpactFx(tl);
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 4.93B-1 Säbel („Korsaren-Sturmflut“): Kettenstufen, Gezeiten-Rhythmus, Parade, Mehrfach-Schnitte, Ultimate-Kaskade, Kit
  // ---------------------------------------------------------------------------------------------------------------

  /** Untergrund unter den Füßen für Splitter, Sand bzw. Gischt des Deck-Fegers */
  private footSurface(f: FighterState): 'deck' | 'sand' | 'water' {
    if (this.deckGround) return 'deck';
    return this.ground.islandAt(f.x, f.z) ? 'sand' : 'water';
  }

  readonly sabreStats = { stages: 0, ticks: 0, parries: 0, parryLanded: 0, deflects: 0, tideMax: 0, vanish: 0, lands: 0, clicks: 0, kitLoads: 0, kitReleases: 0, sprintTrail: 0, iai: 0, tsuba: 0, dives: 0, landBack: 0, stormMax: 0 };

  /** Kettenstufe 1 – 5: Schnittspur, Klang, Kamera-Neigung (Stufe 2 Nahkampf) – die Stufe 6 führt die Regie (`saebel.l6`) */
  private sabreStage(stage: number, f: FighterState) {
    const sd = SABRE_COMBO[stage - 1];
    this.cataclysm.kino.sabreSwing(stage, f.x, f.y, f.z, f.yaw, f.tide, this.footSurface(f));
    audio.sabre(sd.sfx, 0.85, { x: f.x, y: f.y + 1.1, z: f.z });
    if (sd.camRoll) this.camRig.cutRoll(sd.camRoll, SABRE_TUNING.rollDeg * 0.7);
    this.sabreStats.stages++;
  }

  /** Gezeiten-Rhythmus: Anzeige beim vollen Rhythmus, Zählung für Prüfungen */
  private sabreTide(stacks: number, gained: number, f: FighterState) {
    if (stacks > this.sabreStats.tideMax) this.sabreStats.tideMax = stacks;
    if (gained && stacks === 5 && this.overlay) this.overlay.number(this.sabreP.set(f.x, f.y + 2.5, f.z), 'Gezeiten-Rhythmus ×5', 'crit');
  }
  private readonly sabreP = new Vector3();

  /** Einzelne Schnitte der Säbel-Formen (Fenster der Engine) */
  private sabreTick(mv: ActionMove, h: ActionHit, f: FighterState) {
    const slot = this.foot ? this.foot.engine.formSlot(mv) : 0, i = mv.hits.indexOf(h), K = this.cataclysm.kino;
    const at = this.sabreP.set(f.x, f.y + 1.1, f.z);
    if (slot === 10 && i >= 0 && i < 10) {
      // Zehnfach-Korsaren-Tanz: zehn Schnitte, jeder einen Ton höher
      K.sabreCut(i, f.x, f.y, f.z, f.yaw);
      audio.sabre(SABRE_SFX.combo[i % 5], 0.7, at, danceRate(i));
      if (i % 3 === 2) this.camRig.cutRoll(i % 2 ? 1 : -1, SABRE_TUNING.rollDeg * 0.6);
    } else if (slot === 5 && i < 2) {
      K.sabreCut(i * 3 + 1, f.x, f.y, f.z, f.yaw);
      audio.sabre(SABRE_SFX.combo[i ? 1 : 0], 0.75, at, 1.05 + i * 0.08);
    } else if ((slot === 6 || slot === 3) && i < mv.hits.length - 1) {
      audio.sabre(SABRE_SFX.combo[2], 0.45, at, 1 + i * 0.06);
    } else return;
    this.sabreStats.ticks++;
  }

  /** Gezeiten-Parade: Stahl auf Stahl – Klirren, Funken, garantierter Krit-Konter mit 0,06 s Hit-Stop und Impact-Frame der Regie */
  private sabreParry(landed: number, f: FighterState) {
    this.cataclysm.kino.parryFlash(f.x, f.y, f.z, f.yaw);
    audio.sabre(SABRE_SFX.parry, 1, { x: f.x, y: f.y + 1.2, z: f.z });
    // 4.93B-1-Overhaul: der erfolgreiche Konter – „Zu langsam!“
    if (landed) audio.heroCry(SABRE_CRY.counter, 1);
    const tl = this.kino.tl;
    if (tl && tl.style === 'saebel' && tl.slot === 7 && this.kino.impactNow()) this.kinoImpactFx(tl, SABRE_TUNING.parryHitStop);
    this.hitstop.t = Math.max(this.hitstop.t, SABRE_TUNING.parryHitStop);
    this.hitstop.scale = Math.min(this.hitstop.scale, 0.05);
    this.camRig.punch(0.8);
    this.hitShake.impulse(Math.sin(f.yaw), -0.2, Math.cos(f.yaw), 0.5);
    if (this.overlay) this.overlay.number(this.sabreP.set(f.x, f.y + 2.4, f.z), landed ? 'Gezeiten-Parade! Konter' : 'Gezeiten-Parade!', 'crit');
    this.sabreStats.parries++;
    if (landed) this.sabreStats.parryLanded++;
  }

  /**
   * Gesetz 3 zu Fuß: eine Form trifft nie ein Schiff – liegt ein Rumpf im Wirkungsbereich, prallt sie an ihm mit Funkenflug ab (Säbel: dazu
   * metallisches Klirren). Wirkung keine (die Sperre im Kampfsystem lässt nur Fußgegner zu).
   */
  private footDeflect(x: number, y: number, z: number, f: FighterState, clink: boolean) {
    const nav = this.naval;
    if (!nav) return;
    for (const e of nav.enemies) {
      const sh = e.ship;
      if (!sh.alive) continue;
      const dx = sh.x - x, dz = sh.z - z, d = Math.hypot(dx, dz);
      if (d > sh.cls.L * 0.5 + 3) continue;
      const ox = sh.x - f.x, oz = sh.z - f.z, ol = Math.hypot(ox, oz) || 1;
      const hx = sh.x - (ox / ol) * sh.cls.W * 0.5, hz = sh.z - (oz / ol) * sh.cls.W * 0.5, hy = Math.max(y + 1, sh.model.group.position.y + sh.model.deckY * 0.6);
      this.cataclysm.kino.deflect(hx, hy, hz, Math.atan2(ox, oz), Math.min(4, sh.cls.W * 0.5));
      if (clink) audio.sabre(SABRE_SFX.parry, 0.6, { x: hx, y: hy, z: hz }, 1.25);
      this.sabreStats.deflects++;
      break;
    }
  }

  /**
   * Säbel-Kit auf Abruf (0 Bytes vor dem Hauptmenü): Hüftscheide und Effekt-Netz der Schnittbögen über den AssetStreamingPool – Bereich
   * 'class:saebel' bei Klassenwahl, 'mmo:saebel' bei Sichtkontakt zu einem Säbel-Mitspieler. Danach legt die Figur ihre Waffe neu an (Scheide).
   */
  wantSabreKit(scope: 'class:saebel' | 'mmo:saebel' | 'preview:saebel') {
    if (this.sabreScopes.has(scope)) return;
    this.sabreScopes.add(scope);
    this.sabreStats.kitLoads++;
    // Klänge: die eigene Klasse lädt sie über `bank.enterClass` (Bereich audio:class:saebel); die Vorschau und der Sichtkontakt zu einem
    // Säbel-Mitspieler laden die zwölf Klänge und die Sprachzeile hier in ihren eigenen Bereich (frei mit `dropSabreKit`)
    // 4.93B-1-Overhaul (Klassenvorschau-Synchro): sofort und parallel – die Vorschau spielt Stimmen und Klingen-Klänge vom ersten Knopfdruck an
    if (scope === 'preview:saebel') void audio.bank.prefetchNow(SABRE_KIT_AUDIO, scope);
    else if (scope !== 'class:saebel') void audio.bank.prefetch(SABRE_KIT_AUDIO, scope);
    void Promise.all([
      streamGearModels(SABRE_KIT.gear, scope, false),
      // 4.9.5b: Säbel und Scheide der Spielfigur vom Meshy-Rohmodell (derselbe Bereich, frei mit `dropSabreKit`)
      streamHeroSabre(scope),
      loadSabreVfx(scope, () => this.cataclysmFx.adoptMeshes()),
    ]).then(() => {
      if (!this.sabreScopes.has(scope)) return;
      if (this.player && isSabreStyle(this.foot?.fighter.style)) { this.equip(this.style); this.player.refitScabbard(); }
      this.mmoLive?.forEachRig((c) => c.refitScabbard());
    });
  }
  private readonly sabreScopes = new Set<string>();

  /** Klasse der Spielfigur (je Bild, billig): wer Säbel ist, hält das Kit; beim Klassenwechsel gibt der Pool es frei */
  sabreKitFor(style: string) {
    if (style === 'saebel') this.wantSabreKit('class:saebel');
    else this.dropSabreKit('class:saebel');
  }

  /** Bereich des Säbel-Kits verlassen: was kein anderer Bereich mehr braucht, entsorgt der Pool (`dispose` der Geometrien) */
  dropSabreKit(scope: string) {
    if (!this.sabreScopes.has(scope)) return;
    this.sabreScopes.delete(scope);
    void import('../core/assetStreamingPool').then(({ assetPool }) => assetPool.leaveScope(scope));
    this.sabreStats.kitReleases++;
  }

  /**
   * Ultimate „Sturmflut der Hundert Schnitte“ je Bild (Echtzeit der Regie): in der Gischt-Explosion verschwindet der Kapitän (zu Fuß), bei der
   * Landung steht er hinter dem Ziel und steckt den Säbel weg, beim Klick rastet er ein. Am Steuerrad bleibt der Kapitän am Bug.
   */
  private sabreUltFrame(t: number, t0: number) {
    const pl = this.player, foot = this.foot;
    if (!pl || !foot) return;
    const U = SABRE_ULT, helm = this.kino.mode === 'helm' || this.helmUlt.live, A = this.kinoAt, K = this.cataclysm.kino;
    // die Klänge der Scheide (Ziehen, Klick) kommen während der Sturmflut aus der Klang-Choreografie (audio.kinoBegin) – nie doppelt
    this.sabreUltClick = t < U.total;
    // Akt I – Einstellung 1: Iai-Haltung, der Säbel steckt in der Hüftscheide (Hand am Griff, Hand am Scheidenmund)
    if (t0 <= 0.001 && t > 0) { pl.iaiReady(); this.sabreStats.iai++; }
    // Einstellung 3: der Daumen drückt die Klinge zwei Zentimeter aus der Scheide – Glanz am Scheidenmund, ein weißer Blitz über die Schneide
    if (t0 < U.drawClick && t >= U.drawClick) {
      const hip = pl.charSockets?.get('hipLeft') ?? null;
      if (hip) { hip.getWorldPosition(CINE_TMP); K.tsubaFlash(CINE_TMP.x, CINE_TMP.y + 0.1, CINE_TMP.z, foot.fighter.yaw); }
      this.sabreStats.tsuba++;
    }
    // Akt II – Einstellung 4: Blitz-Antritt – er zieht und verschwindet (zu Fuß; am Steuerrad bleibt er am Bug und zieht dort)
    if (t0 < U.vanish && t >= U.vanish) {
      pl.sheatheSabre(false);
      if (!helm) { pl.holder.visible = false; this.sabreHidden = true; }
      this.sabreStats.vanish++;
    }
    // Einstellung 10: über dem pulsierenden Azur-Gitter erscheint er und stößt von oben zum X-Kreuzschnitt herab – nur in der Darstellung
    // (die Kampf-Position bleibt bis zur Landung am Start: der X-Kreuzschnitt der Engine trifft von dort aus die Zone)
    if (!helm && t >= U.grid && t < U.appear) {
      if (t0 < U.grid) { pl.holder.visible = true; this.sabreHidden = false; this.sabreStats.dives++; }
      const k = Math.min(1, (t - U.grid) / Math.max(0.05, U.strike - U.grid));
      this.sabreDiveY = U.diveH * (1 - k * k) + 0.9 * k;
      this.sabreDiveX = A.tx - foot.x; this.sabreDiveZ = A.tz - foot.z;
      const gy = this.kinoY(A.tx, A.tz, foot.y);
      if (Number.isFinite(gy)) this.sabreDiveY += gy - foot.y;
    } else { this.sabreDiveY = 0; this.sabreDiveX = 0; this.sabreDiveZ = 0; }
    // Akt III – Einstellung 12: Slow-Motion-Landung hinter dem Ziel, mit dem Rücken zum Gegner
    if (t0 < U.appear && t >= U.appear) {
      if (!helm) this.sabreLand();
      if (this.sabreHidden) { pl.holder.visible = true; this.sabreHidden = false; }
      this.sabreStats.lands++;
    }
    // langsam und kontrolliert zurück in die Scheide (0,65 s Echtzeit) …
    if (t >= U.sheathFrom && t < U.click) pl.sheathProgress((t - U.sheathFrom) / U.sheathDur);
    // … exakt im Einrast-Klick zerreißt das Gitter (Welt-Zeitachse der Kataklysmus-Regie)
    if (t0 < U.click && t >= U.click) {
      pl.finishSheath();
      foot.sabreRested();
      this.sabreStats.clicks++;
    }
  }
  private sabreHidden = false;
  private sabreUltClick = false;
  /** 4.93B-1-Overhaul: Versatz der Darstellung des Kapitäns über dem Azur-Gitter (Einstellung 10, m) */
  private sabreDiveY = 0;
  private sabreDiveX = 0;
  private sabreDiveZ = 0;

  /**
   * Landung hinter dem Ziel: Linie vom Start durch die Zielzone, ein Stück dahinter auf festem Boden (sonst so nah wie möglich). Gibt es dort
   * keinen Halt (Küste, Klippe), taucht der Kapitän am Start wieder auf – mit dem Rücken zum Ziel, wie nach dem Durchschnitt.
   */
  private sabreLand() {
    const foot = this.foot, A = this.kinoAt;
    if (!foot) return;
    const dx = A.tx - A.ox, dz = A.tz - A.oz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, yaw = Math.atan2(ux, uz);
    for (const back of SABRE_LAND_STEPS) {
      const x = A.tx + ux * back, z = A.tz + uz * back;
      if (this.deckGround) { foot.place(x, z, yaw, this.deckGround); return; }
      if (!this.ground.islandAt(x, z)) continue;
      const h = this.groundProxy.height(x, z, A.oy + 2);
      if (!Number.isFinite(h) || Math.abs(h - A.oy) > 2.5) continue;
      this.sabreStats.landBack = back;
      foot.place(x, z, yaw, this.groundProxy);
      return;
    }
    foot.place(foot.x, foot.z, yaw + Math.PI, this.groundProxy);
  }

  /** Säbel gezogen bzw. eingerastet (Figur der Spielfigur): Glanz an der Scheidenmündung, Klang (beim Ultimate klickt die Regie selbst) */
  private readonly onSabreSheath = (kind: 'draw' | 'click', x: number, y: number, z: number) => {
    this.cataclysm.kino.bladeGlint(x, y, z, kind === 'draw');
    if (!(this.sabreUltClick && this.kino.tl?.id === 'saebel.u')) audio.sabre(kind === 'draw' ? SABRE_SFX.draw : SABRE_SFX.sheath, 0.9, { x, y, z });
  };

  /**
   * Vierter Schlag der Faustkämpfer-Kette (Auto-Angriff zu Fuß): beim ersten Trefferfenster löst sich die Kraft (Vakuum-Stoß: die komprimierte
   * Luftdruckkugel schießt 18 m weit; Erd-Schmetterschlag: der Boden bebt in 6 m). Kurze Zeitachse ohne Impact-Frame.
   */
  private kinoAutoHit(tl: DirectorTimeline, mv: ActionMove, h: ActionHit, f: FighterState) {
    if (mv.hits.indexOf(h) !== 0) return;
    const st = ACTION_STYLES[f.style];
    const far = mv.hits[mv.hits.length - 1];
    const reach = far.shape === 'line' ? far.range : Math.max(1.2, far.offset);
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const A = this.kinoAt;
    A.ox = f.x; A.oy = f.y; A.oz = f.z; A.yaw = f.yaw; A.reach = reach; A.sea = !this.ground.islandAt(f.x, f.z);
    A.tx = f.x + fx * reach; A.tz = f.z + fz * reach; A.ty = this.kinoY(A.tx, A.tz, f.y);
    // nur der Sichtfeld-Puls der Kette: die Zeitachse beginnt hier bei der Entladung (Phase 1 war der Schwung des Schlags)
    if (!this.kino.active || this.kino.tl?.kind === 'auto') this.kino.begin(tl.id, 'foot');
    const K = this.cataclysm.kino;
    K.formRelease(tl, f.x, f.y, f.z, A.tx, A.ty, A.tz, f.yaw, 1, A.sea);
    if (far.shape === 'line') this.cataclysm.vfx.surfaceHit(A.tx, A.ty, A.tz, 1.4, this.cataclysmColor(st.color), 0.9, (tl.t2 - tl.t1) + 0.2);
    else K.formImpact(tl, A.tx, A.ty, A.tz, f.yaw, 1, false);
    audio.kinoImpact(tl.id, -1, { x: f.x, y: f.y, z: f.z }, A.sea, 0.75);
    this.hitShake.shake(tl.shake * 0.6);
    this.kinoStats.autos++;
  }

  private readonly kinoCol = new Color();
  private cataclysmColor(hex: string): Color { return this.kinoCol.set(hex); }

  /**
   * Wie dunkel ist das Bild gerade (0 = heller Tag … 1 = Nacht unter verdunkeltem Himmel)? Die Tusche-Schwelle der Impact-Frames rückt um
   * diesen Wert nach unten – sonst kippt eine dunkle Szene ganz ins Schwarze (invertiert: ganz ins Weiße) und der Frame zeigt keine Formen.
   */
  private impactLift(): number {
    const ph = this.env.phases;
    const k = Math.max(this.darkK, this.cataclysm.kinoDark) * 0.75 + ph.nacht * 0.5 + ph.goldeneStunde * 0.2 + ph.morgengrauen * 0.15;
    return k < 0 ? 0 : k > 1 ? 1 : k;
  }

  /** Phase 3 der Regie: Manga-Impact-Frame nach Millisekunden, Hit-Stop (Zeitmaß 0,04) und gerichteter Kamera-Stoß */
  private kinoImpactFx(tl: DirectorTimeline, stopCap = Infinity) {
    if (tl.impactMs > 0 && !this.cine.active) {
      this.animeRig.impactFor(tl.impactMs, tl.impactStyle, this.impactLift());
      // 4.93B-1: der Frame steht volle Länge, der Hit-Stop darf kürzer sein (Gezeiten-Parade: 0,06 s)
      this.hitstop.t = Math.max(this.hitstop.t, Math.min(tl.impactMs / 1000, stopCap));
      this.hitstop.scale = Math.min(this.hitstop.scale, tl.hitStop);
      this.kinoStats.frames++;
    } else if (tl.style === 'saebel' && tl.kind === 'form' && !this.cine.active) {
      // 4.93B-1-Overhaul: auch die Säbel-Formen ohne Impact-Frame (I – III) halten im Treffermoment 0,045 s an (spürbare Wucht)
      this.hitstop.t = Math.max(this.hitstop.t, SABRE_TUNING.microStop[1] - 0.01);
      this.hitstop.scale = Math.min(this.hitstop.scale, 0.05);
    }
    const yaw = this.kinoAt.yaw, fx = Math.sin(yaw), fz = Math.cos(yaw);
    switch (tl.shakeDir) {
      case 'down': this.hitShake.impulse(fx * 0.3, -1, fz * 0.3, tl.shake); break;
      case 'up': this.hitShake.impulse(0, 1, 0, tl.shake); break;
      case 'side': this.hitShake.impulse(Math.cos(yaw), -0.2, -Math.sin(yaw), tl.shake); break;
      case 'radial': this.hitShake.impulse(0, -0.7, 0, tl.shake * 0.8); break;
      default: this.hitShake.impulse(fx, -0.25, fz, tl.shake); break;
    }
    this.hitShake.shake(tl.shake * 0.7);
    this.kinoStats.impacts++;
  }

  /**
   * Form vom Steuerrad über die Kino-Endgame-Regie: der Kapitän springt auf die Bugreling (Phase 1), die Kraft fliegt im Maßstab der Schiffe
   * bis 650 m zum angewählten Zielschiff (Phase 2) und schlägt genau im Treffermoment ein (Phase 3: Schaden, Impact-Frame), Nachbeben am Ziel.
   */
  private kinoHelmForm(tl: DirectorTimeline, sk: ActionSkill, nav: NavalSystem, s: Ship, t: EnemyShip | null, slot: number): boolean {
    const f = this.foot!.fighter, st = ACTION_STYLES[f.style];
    const sy = s.model.group.position.y + s.model.deckY;
    // Rundum-Formen (Parade, Bollwerk, Weltbeben) wirken am eigenen Schiff, alle anderen am Ziel – mit Vorhalt auf den Treffermoment
    const self = slot === 3 || (f.style === 'erdspalter' && slot === 10) || (f.style === 'saebel' && slot === 7);
    const hx = Math.sin(s.heading), hz = Math.cos(s.heading);
    let tx = t ? t.ship.x + Math.sin(t.ship.heading) * t.ship.speed * tl.t2 : s.x + hx * 140;
    let tz = t ? t.ship.z + Math.cos(t.ship.heading) * t.ship.speed * tl.t2 : s.z + hz * 140;
    let ty = t ? t.ship.model.group.position.y + t.ship.model.deckY * 0.6 : this.env.heightAt(tx, tz);
    const ox = self ? s.x : s.x + hx * s.cls.L * 0.44, oz = self ? s.z : s.z + hz * s.cls.L * 0.44, oy = sy + 0.3;
    if (self) { tx = s.x; tz = s.z; ty = sy; }
    const yaw = self ? s.heading : Math.atan2(tx - s.x, tz - s.z);
    const A = this.kinoAt;
    A.ox = ox; A.oy = oy; A.oz = oz; A.tx = tx; A.ty = ty; A.tz = tz; A.yaw = yaw; A.sea = true; A.reach = Math.hypot(tx - ox, tz - oz);
    this.kino.begin(tl.id, 'helm');
    this.helmLeap.on = true; this.helmLeap.k = 0; this.helmLeap.yaw = yaw - s.heading;
    this.player?.sheathe(false, 0.2, true);
    this.player?.playClip(sk.clip, { loop: false, fade: 0.1, restart: true });
    const hit = this.kinoHelmHit;
    hit.t = self ? null : t; hit.dmg = seaArtDamage(this.combat?.atk ?? 14, nav.playerLevel, slot); hit.slot = slot; hit.style = f.style;
    this.cataclysm.kino.playForm(tl, ox, oy, oz, tx, ty, tz, yaw, SEA_CINE_SCALE, true, this.kinoHelmDone);
    this.kinoVoice = audio.kinoBegin(tl.id, this.kinoTm(tl), { x: s.x, y: sy, z: s.z }, true, 1, true);
    this.sharedEnts?.sendAct('art', s.x, sy, s.z, yaw, f.style, sk.vfx || st.element, slot, tx, ty, tz, true, 0, true);
    this.formStats.sea++;
    this.kinoStats.helmForms++;
    return true;
  }

  /** Treffermoment einer Form vom Steuerrad (aus der Warteschlange der Kino-Effekte, in Spielzeit): Wirkung nur auf Schiffe, dann Phase 3 */
  private readonly kinoHelmDone = (tl: DirectorTimeline) => {
    const hit = this.kinoHelmHit, nav = this.naval, t = hit.t, s = this.ship, A = this.kinoAt;
    hit.t = null;
    if (nav) {
      const erd = hit.style === 'erdspalter';
      if (t && t.ship.alive && t.ship.sinking <= 0) {
        nav.artHit(t, hit.dmg, 'crit');
        this.helmStats.hits++;
        const dx = Math.sin(A.yaw), dz = Math.cos(A.yaw);
        // Zusatzwirkung je Form: der Sog reißt das Zielschiff quer, der Käfig lässt es das Feuer einstellen, die Fessel hält es fest,
        // Rammstoß und Ansturm drücken es zurück
        const sab = hit.style === 'saebel';
        if (sab) {
          // 4.93B-1 Säbel am Steuerrad: der Klingen-Tornado zerfetzt die Segel (nur am eigenen Gegner, nie an der Kopie eines Mitspielers),
          // der Ozean-Reißer und der Zehnfach-Tanz brechen Masten, der Sturmschritt-Stich schiebt das Schiff zurück
          const own = !(t.shared && !t.shared.owner);
          if (hit.slot === 6 && own) t.ship.sail = Math.max(0, t.ship.sail - 0.38);
          else if ((hit.slot === 9 || hit.slot === 10) && own) t.ship.blowMasts(1);
          else if (hit.slot === 4) { t.ship.shoveX += dx * 4; t.ship.shoveZ += dz * 4; }
        } else if (!erd && hit.slot === 6) { t.ship.shoveX += dz * 7; t.ship.shoveZ -= dx * 7; }
        else if (!erd && hit.slot === 8) t.ship.ceasefire = Math.max(t.ship.ceasefire, 2.5);
        else if (erd && hit.slot === 6) t.ship.frozen = Math.max(t.ship.frozen, 1.6);
        else if (hit.slot === 1 || hit.slot === 4) { t.ship.shoveX += dx * 4; t.ship.shoveZ += dz * 4; }
        // Kaiser-Vakuumkanone: der Strahl durchschlägt ein zweites Schiff hinter dem Ziel
        if (!erd && hit.slot === 10) {
          let best: EnemyShip | null = null, bd = 140;
          for (const e of nav.harmableAround(t.ship.x, t.ship.z, 140, this.helmAround)) {
            if (e === t) continue;
            const ex = e.ship.x - t.ship.x, ez = e.ship.z - t.ship.z, along = ex * dx + ez * dz, across = Math.abs(ex * dz - ez * dx);
            if (along > 4 && along < bd && across < e.ship.cls.L * 0.5 + 8) { bd = along; best = e; }
          }
          if (best) { nav.artHit(best, hit.dmg * 0.7, 'crit'); this.helmStats.hits++; this.cataclysm.kino.formImpact(tl, best.ship.x, best.ship.model.group.position.y + best.ship.model.deckY * 0.6, best.ship.z, A.yaw, SEA_CINE_SCALE * 0.8, true); }
        }
      } else if (hit.slot === 3 || (hit.style === 'saebel' && hit.slot === 7)) {
        // Parade bzw. Bollwerk am eigenen Schiff (4.93B-1: auch die Gezeiten-Parade und die Wirbelklinge des Säbels): Feinde im Umkreis stellen
        // kurz das Feuer ein (ihre Geschosse prallen ab)
        for (const e of nav.harmableAround(s.x, s.z, 150, this.helmAround)) e.ship.ceasefire = Math.max(e.ship.ceasefire, 2.2);
      } else if (erd && hit.slot === 10) {
        // Weltbeben-Stoß: das ganze Schlachtfeld bebt
        for (const e of nav.harmableAround(s.x, s.z, 220, this.helmAround)) { nav.artHit(e, hit.dmg * 0.55, 'crit'); e.ship.frozen = Math.max(e.ship.frozen, 0.8); this.helmStats.hits++; }
      }
    }
    if (this.kino.id === tl.id && this.kino.impactNow()) this.kinoImpactFx(tl);
  };

  /**
   * 4.93A: Standard-Angriff am Steuerrad (Linksklick) = die Schiffs-Kanonen. Je nach Peilung des angewählten bzw. nächsten Feindschiffs die
   * Bugjagd (voraus) oder die Breitseite seiner Seite (Backbord, Steuerbord); ohne Ziel die Bugjagd geradeaus. Rückgabe: gefeuerte Stellung.
   */
  private fireCannons(nav: NavalSystem, s: Ship): CannonStation | null {
    const at = nav.aimTarget;
    const foe = at && at.ship.alive && at.ship.sinking <= 0 && nav.playerMayHarm(at) ? at.ship : this.nearestFoe(s.x, s.z, this.seaRange * 1.25);
    // 6.0: kein Feindschiff in Reichweite, aber ein Küstenturm oder eine Batterie im Fächer → Breitseite dorthin
    const spot = foe ? null : nav.sideAim(1, this.seaRange) ?? nav.sideAim(-1, this.seaRange), aim = foe ?? spot;
    const st = cannonStationFor(aim ? bearingTo(s.x, s.z, s.heading, aim.x, aim.z) : null);
    if (st === 'bugjagd') {
      if (this.cdBow > 0) return null;
      this.cdBow = 1.2 * s.reloadScale;
      // 4.9.8c-4: Gold-Master-Schiffe tragen erst ab Kanonen-Stufe 3 Buggeschütze auf der Back
      if (!nav.bowShot(s, nav.canDmg, s.ammo)) { this.onMessage('Keine Buggeschütze – Jagdstücke gibt es ab Kanonen-Stufe 3 (Werft)'); return null; }
      this.kinoStats.bow++;
    } else {
      const side = stationSide(st);
      if (side > 0 ? s.reloadL > 0 : s.reloadR > 0) return null;
      nav.playerBroadside(s, side, this.seaRange, nav.canDmg * (this.crewSalvoK?.() ?? 1), s.ammo);
      if (side > 0) s.reloadL = this.reloadTime; else s.reloadR = this.reloadTime;
      this.kinoStats.broadsides++;
    }
    this.kinoStats.cannons++;
    return st;
  }

  /**
   * Je gezeichnetem Bild (Echtzeit): die Regie führt Pose, Faust-Glut, Verdunkeln und den Sprung auf die Bugreling; bei Formen zu Fuß löst sie
   * mit dem Beginn von Phase 2 die Entladung aus. Kamera und Sichtfeld lesen `kino` direkt (Fuß- und See-Kamera).
   */
  private applyKino(frameDt: number, inMenu: boolean) {
    const k = this.kino;
    const kt0 = k.t;
    k.update(frameDt);
    const tl = k.tl, pl = this.player;
    // 4.93B-1: Sturmflut – Verschwinden, Landung hinter dem Ziel, Klick der Scheide (Echtzeit der Regie)
    if (tl && tl.id === 'saebel.u' && !inMenu) this.sabreUltFrame(k.t, kt0);
    this.sabreSprintTrail(frameDt);
    // Verdunkeln der Formen (Ultimates dunkeln über ihre Welt-Zeitachse ab)
    this.cataclysm.kinoDark = tl && tl.kind !== 'ultimate' && !inMenu ? k.darkK : 0;
    if (!tl || inMenu) { this.kinoRelease(); return; }
    const K = this.cataclysm.kino, A = this.kinoAt;
    if (tl.kind === 'form' && k.mode === 'foot' && k.entered === 'entladung' && this.foot) {
      // Phase 2: die Kraft löst sich an der Figur (dort, wo sie jetzt steht) und erreicht das Ziel im Treffermoment
      const f = this.foot.fighter, fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
      const dash = Math.hypot(f.x - A.ox, f.z - A.oz) > 1.5;
      const ox = dash ? A.ox : f.x, oz = dash ? A.oz : f.z;
      const tx = dash ? A.tx : f.x + fx * A.reach, tz = dash ? A.tz : f.z + fz * A.reach;
      K.formRelease(tl, ox, f.y, oz, tx, this.kinoY(tx, tz, f.y), tz, f.yaw, 1, A.sea);
      this.kinoStats.releases++;
    }
    // der Treffer der Welt blieb aus (Form abgebrochen): die Regie hat den Treffermoment selbst gesetzt
    if (k.entered === 'einschlag' && k.late && tl.kind !== 'ultimate') this.kinoImpactFx(tl);
    if (this.cine.active || !pl) return;
    // Pose und Faust-Glut (Ultimates führt die Kino-Regie der Ultimates selbst)
    const pose = k.pose, rx = pl.rigX;
    if (pose && tl.kind !== 'auto') {
      if (rx) { rx.cine.k = k.poseK; rx.cine.crouch = pose.crouch; rx.cine.lean = pose.lean; rx.cine.look = pose.look; rx.cine.twist = pose.twist; }
      this.kinoPoseOn = true;
      if (pose.fists && k.poseK > 0.25 && this.kinoHandR === null) {
        this.kinoHandR = rx?.handPose('r') ?? 'offen'; this.kinoHandL = rx?.handPose('l') ?? 'offen';
        pl.setHandPose('r', 'faust'); pl.setHandPose('l', 'faust');
      } else if (k.poseK < 0.15 && this.kinoHandR !== null && k.phase === 'nachbeben') {
        pl.setHandPose('r', this.kinoHandR); pl.setHandPose('l', this.kinoHandL ?? 'offen');
        this.kinoHandR = null; this.kinoHandL = null;
      }
      if (pose.whirl > 0 && k.poseK > 0.01) {
        const w = pose.whirl * k.poseK * Math.min(0.05, frameDt) * 6, ph = k.clock * 9;
        pl.kick(Math.cos(ph) * w, w * 0.5, Math.sin(ph) * w);
      }
      if (k.mode === 'foot') this.cineLiftY = pose.lift * k.liftK;
    }
    if (k.glowK > 0.05 && k.pose?.fists) {
      const so = pl.charSockets;
      const life = Math.max(0.004, (1.6 / 60) * (this.hitstop.t > 0 ? this.hitstop.scale : 1));
      for (let side = 0; side < 2; side++) {
        const node = so?.get(side ? 'handOff' : 'handMain') ?? null;
        if (!node) continue;
        node.getWorldPosition(CINE_TMP);
        K.fistGlow(CINE_TMP.x, CINE_TMP.y, CINE_TMP.z, tl.style, k.glowK, life);
      }
    }
    // Sprung auf die Bugreling (Formen am Steuerrad): in Phase 1 hinauf, im Nachbeben zurück ans Steuerrad
    if (this.helmLeap.on) {
      const want = k.mode !== 'helm' ? 0 : k.phase === 'aufbau' ? k.liftK : k.phase === 'nachbeben' ? 1 - Math.min(1, Math.max(0, (k.u - 0.3) / 0.6)) : 1;
      this.helmLeap.k = want;
    }
  }

  /**
   * 4.93A: Kampf-Aktionen der Mitspieler je gezeichnetem Bild (Echtzeit). Ihre Effekte und ihr Klang laufen im Takt ihrer Zeitachsen; für den
   * Betrachter bleibt die eigene Kamera frei – er bekommt nur die Himmelsverdunkelung der Aktion und im Treffermoment einen Kamera-Stoß,
   * der mit der Entfernung abnimmt und ab 90 m ganz ausbleibt. Kamera-Fahrt, Impact-Frame und Hit-Stop gehören allein dem Ausführenden.
   */
  private applyRemoteActs(frameDt: number, inMenu: boolean) {
    const rf = this.remoteFx;
    if (!rf) return;
    if (inMenu) { if (rf.stage.active > 0) rf.reset(); return; }
    const p = this.playerPos;
    rf.update(frameDt, p.x, p.z);
    const st = rf.stage;
    if (st.dark > this.cataclysm.kinoDark) this.cataclysm.kinoDark = st.dark;
    if (st.shakeNow > 0) { this.hitShake.shake(st.shakeNow); this.kinoStats.remoteShakes++; }
  }

  /**
   * 4.93B-1-Overhaul: „Der Himmel verdunkelt sich zu Sturmgrau-Blau“ – die Licht-Stimmung `sturm` des Prologs (`Environment.grade`: Himmel,
   * Wolken, Nebelfarbe, Sonnen- und Himmelslicht, Meer; nur Farben und Uniforms, kein neues Programm) folgt der Verdunkelung der eigenen
   * Sturmflut bzw. der eines Mitspielers in der Nähe (`RemoteActionStage.storm`). Sichtweite und Nebelform bleiben (die Teleobjektiv-Einstellung
   * am Steuerrad zeigt das Zielschiff in 650 m). Läuft der Prolog, führt er `grade` allein.
   */
  private stormGradeFrame(frameDt: number, inMenu: boolean) {
    if (this.prologueRunning) { if (this.stormOwn) this.env.grade.discHide = 0; this.stormK = 0; this.stormOwn = false; return; }
    const own = !inMenu && this.kino.tl?.id === 'saebel.u' ? Math.min(1, this.darkK / 0.82) : 0;
    const remote = !inMenu && this.remoteFx ? this.remoteFx.stage.storm : 0;
    const want = own > remote ? own : remote;
    if (want <= 0 && !this.stormOwn) return;
    const gr = this.env.grade;
    if (!this.stormOwn) {
      const g = GRADES.sturm;
      gr.horizon.set(g.horizon); gr.zenith.set(g.zenith); gr.fog.set(g.fog); gr.light.set(g.light); gr.amb.set(g.amb); gr.sea.set(g.sea);
      gr.lightK = g.lightK; gr.ambK = g.ambK; gr.seaK = g.seaK; gr.exposure = g.exposure; gr.fogFar = 0; gr.fogShape = -1;
      // Sonne, Mond und Sterne verschwinden rasch hinter der Front (ab k ≈ 0,4 ganz)
      gr.discHide = 2.5;
      this.stormOwn = true;
    }
    // hinein so schnell wie die Verdunkelung, hinaus weich
    this.stormK += (want - this.stormK) * (want > this.stormK ? 1 : Math.min(1, frameDt * 4));
    if (want <= 0 && this.stormK < 0.004) { gr.k = 0; gr.discHide = 0; this.stormK = 0; this.stormOwn = false; return; }
    gr.k = GRADES.sturm.k * this.stormK;
    this.sabreStats.stormMax = Math.max(this.sabreStats.stormMax, gr.k);
  }
  private stormK = 0;
  private stormOwn = false;

  /** 4.93B-1: Sprint mit gezogenem Säbel – die tief nachgezogene Klinge zieht eine feine Salzwasser-Luftspur */
  private sabreSprintTrail(dt: number) {
    const foot = this.foot, pl = this.player;
    if (!foot || !pl || this.mode !== 'foot' || foot.sabreSprint < 0.5) return;
    this.sabreTrailT -= dt;
    if (this.sabreTrailT > 0) return;
    this.sabreTrailT = 0.05;
    const node = pl.charSockets?.get('handMain');
    if (!node) return;
    node.getWorldPosition(this.sabreP);
    const f = foot.fighter;
    this.cataclysm.vfx.burst('drop', this.sabreP.x - Math.sin(f.yaw) * 0.55, this.sabreP.y - 0.25, this.sabreP.z - Math.cos(f.yaw) * 0.55, 2, 0.6, this.sabreSalt, bu(0.4, 0.07, 0.35, 0.05, 3));
    this.sabreStats.sprintTrail++;
  }
  private sabreTrailT = 0;
  private readonly sabreSalt = new Color('#CFF6FF');

  /** Regie beendet: Pose, Hände und Sprung zurück (der Kapitän steht wieder in seiner Ausgangshaltung bzw. am Steuerrad) */
  private kinoRelease() {
    const pl = this.player;
    if (this.sabreHidden && pl) { pl.holder.visible = true; this.sabreHidden = false; }
    if (this.kinoPoseOn) {
      this.kinoPoseOn = false;
      if (!this.cine.active) { if (pl?.rigX) pl.rigX.cine.k = 0; this.cineLiftY = 0; }
    }
    if (pl && this.kinoHandR !== null) { pl.setHandPose('r', this.kinoHandR); pl.setHandPose('l', this.kinoHandL ?? 'offen'); this.kinoHandR = null; this.kinoHandL = null; }
    if (this.helmLeap.on) {
      this.helmLeap.on = false; this.helmLeap.k = 0;
      if (pl && this.mode === 'sail') { pl.holder.position.copy(this.ship.model.helm); pl.holder.rotation.set(0, 0, 0); pl.sheathe(true, 0.4, true); pl.play('steer', { fade: 0.2 }); }
    }
  }

  /** Lage des Kapitäns während des Sprungs auf die Bugreling (im Schiffsraum; je Bild, solange die Figur am Steuerrad hängt) */
  private placeHelmLeap() {
    const pl = this.player, L = this.helmLeap;
    if (!pl || !L.on || this.mode !== 'sail') return;
    const m = this.ship.model, k = L.k < 0 ? 0 : L.k > 1 ? 1 : L.k;
    const bowY = (m.fore ? m.fore.top : m.deckY) + 0.05, bowZ = this.ship.cls.L * 0.4;
    const e = k * k * (3 - 2 * k);
    pl.holder.position.set(m.helm.x * (1 - e), m.helm.y + (bowY - m.helm.y) * e + Math.sin(Math.PI * k) * 2.2 * (k < 1 ? 1 : 0), m.helm.z + (bowZ - m.helm.z) * e);
    pl.holder.rotation.set(0, L.yaw * e, 0);
  }

  // ---------- 4.6I: Kino-Regie der Ultimates (3-Akt-Choreografie) ----------

  /** Schiffe für die Sichtprüfung der Kino-Kamera: eigenes Schiff und alle Rümpfe nahe der Figur oder dem Treffer-/Gefahrenpunkt */
  private cineGather() {
    const ships = this.rigShips;
    ships.length = 0;
    this.rigShipR.length = 0;
    this.rigOcc.length = 0;
    const A = this.cineAnchors;
    const near = (s: { x: number; z: number; cls: { L: number }; model: { group: Group } } | null | undefined) => {
      if (!s) return;
      const r = s.cls.L * 0.6;
      if (Math.hypot(s.x - A.feet.x, s.z - A.feet.z) < r + 60 || Math.hypot(s.x - A.impact.x, s.z - A.impact.z) < r + 40 || Math.hypot(s.x - A.threat.x, s.z - A.threat.z) < r + 30) {
        ships.push(s.model.group); this.rigShipR.push(s.cls.L * 0.5); this.rigOcc.push(this.occludersOf(s.model.group));
      }
    };
    near(this.ship);
    if (this.naval) for (const e of this.naval.enemies) near(e.ship);
  }

  /**
   * Hindernisse eines Schiffs für die Sichtprüfung: alle festen Netze (Rumpf, Deck, Aufbauten, Masten, Segel) und die Takelage – ohne
   * Instanz-Kleinkram (Kanonen, Fässer, Laternen), Konturen und Figuren. Neu gesammelt, wenn sich die Zahl der Nachfahren ändert.
   */
  private occludersOf(g: Object3D): Object3D[] {
    let n = 0;
    g.traverse(() => { n++; });
    const had = this.cineOcc.get(g);
    if (had && had.n === n) return had.list;
    const list: Object3D[] = [];
    g.traverse((o) => {
      const m = o as Mesh & { isLine?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isPoints?: boolean; isSprite?: boolean };
      if (m.isLine) { list.push(o); return; }
      if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh) return;
      const mat = m.material as Material | Material[];
      if (!Array.isArray(mat) && (mat.userData as { outline?: boolean }).outline) return;
      list.push(o);
    });
    this.cineOcc.set(g, { n, list });
    return list;
  }

  /**
   * Sichtprüfung der Kino-Kamera (`CineSight`): Anteil der Strecke A → B ohne Hindernis. Schiffe per Strahl (Rümpfe, Aufbauten, Masten und
   * die Takelage als Linien mit 6 cm Toleranz), Mauern, Bauten, Brücken und Gelände über die Kamera-Welt (`camSolid`/`camFloor`) abgetastet.
   */
  private readonly cineSight: CineSight = {
    free: (ax, ay, az, bx, by, bz, margin = 0.25) => {
      // A = Motiv (Blickpunkt), B = Kamera. Geprüft wird vom Objektiv aus zum Motiv hin, höchstens 26 m weit und bis `margin` vor das Motiv
      // (Standard 0,25 m; die Brust der Figur 6 cm): was nah vor der Linse liegt (Mast, Segel, Takelage, Reling, Fels), füllt das Bild; ein
      // fernes Hindernis vor einem fernen Motiv bleibt klein – und das Motiv selbst steht oft mitten in Rauch, Trümmern und seinem eigenen Rumpf
      const dx = ax - bx, dy = ay - by, dz = az - bz;
      const d = Math.hypot(dx, dy, dz);
      if (!(d > 1e-3)) return 1;
      const L = Math.min(d - margin, 26);
      if (!(L > 0.05)) return 1;
      let first = L + 1;
      if (this.rigShips.length) {
        const ux = dx / d, uy = dy / d, uz = dz / d;
        RIG_DIR.set(ux, uy, uz);
        RIG_ORIGIN.set(bx, by, bz);
        RIG_RAY.set(RIG_ORIGIN, RIG_DIR);
        RIG_RAY.near = 0.05;
        const fe = this.cineAnchors.feet;
        const subjectAway = Math.hypot(ax - fe.x, az - fe.z) > 5;
        for (let i = 0; i < this.rigShips.length; i++) {
          const g = this.rigShips[i];
          // das Motiv selbst (getroffenes Schiff, Einschlag an Deck) verdeckt sich nicht: sein Rumpf zählt nicht als Hindernis
          if (subjectAway && Math.hypot(g.position.x - ax, g.position.z - az) < this.rigShipR[i]) continue;
          // nur Rümpfe nahe der geprüften Strecke (Abstand Punkt–Strecke)
          const px = g.position.x - bx, pz = g.position.z - bz, ex = ux * L, ez = uz * L;
          const u = Math.max(0, Math.min(1, (px * ex + pz * ez) / Math.max(1e-6, ex * ex + ez * ez)));
          if (Math.hypot(px - ex * u, pz - ez * u) > this.rigShipR[i] + 8) continue;
          for (const o of this.rigOcc[i]) {
            if (!visibleIn(o, g)) continue;
            const far = Math.min(first, L);
            if ((o as Line).isLine) {
              // Takelage: Linien mit 6 cm Toleranz (wenige Abschnitte, three genügt)
              RIG_RAY.far = far;
              RIG_HITS.length = 0;
              o.raycast(RIG_RAY, RIG_HITS);
              for (const h of RIG_HITS) if (h.distance < first) first = h.distance;
              continue;
            }
            const m = o as Mesh;
            const geo = m.geometry;
            if (!geo.boundingSphere) geo.computeBoundingSphere();
            // Hüllkugel in Weltlage gegen die Strecke, dann das Sicht-Raster der Geometrie in Netzlage (Richtung nicht normiert: gleiches t)
            RIG_SPHERE.copy(geo.boundingSphere!).applyMatrix4(m.matrixWorld);
            const cx = RIG_SPHERE.center.x - bx, cy = RIG_SPHERE.center.y - by, cz = RIG_SPHERE.center.z - bz;
            const tc = Math.max(0, Math.min(far, cx * ux + cy * uy + cz * uz));
            const qx = cx - ux * tc, qy = cy - uy * tc, qz = cz - uz * tc;
            if (qx * qx + qy * qy + qz * qz > RIG_SPHERE.radius * RIG_SPHERE.radius) continue;
            const grid = sightGridOf(geo);
            if (!grid) continue;
            RIG_INV.copy(m.matrixWorld).invert();
            RIG_LO.set(bx, by, bz).applyMatrix4(RIG_INV);
            RIG_LD.set(ux, uy, uz).applyMatrix3(RIG_M3.setFromMatrix4(RIG_INV));
            const t = sightGridHit(grid, RIG_LO.x, RIG_LO.y, RIG_LO.z, RIG_LD.x, RIG_LD.y, RIG_LD.z, 0.05, far);
            if (t < first) first = t;
          }
        }
        RIG_HITS.length = 0;
      }
      // Mauern, Bauten, Fels, Brückendecks und Gelände: Abtastung von der Kamera aus (steht sie selbst im Material, ist nichts frei)
      const ux = dx / d, uy = dy / d, uz = dz / d;
      this.gatherCam(bx + ux * L * 0.5, bz + uz * L * 0.5, L / 2 + 4);
      const n = Math.min(16, Math.max(4, Math.round(L / 1.2)));
      for (let i = 0; i <= n; i++) {
        const s = (L * i) / n, x = bx + ux * s, y = by + uy * s, z = bz + uz * s;
        if (this.camSolid(x, y, z) || y < this.camFloor(x, z, Math.max(ay, by)) - 0.25) { first = Math.min(first, s); break; }
      }
      return first >= L ? 1 : first / L;
    },
  };

  /**
   * Sicht-Raster des eigenen Schiffs im Leerlauf vorbauen – ein Netz je Bild (je höchstens rund 0,5 ms), nach einem Schiffswechsel neu –,
   * damit der erste Akt-Wechsel eines Ultimates nicht erst bauen muss. Fremde Schiffe bauen ihr Raster beim ersten Strahl (rund 4 ms je Schiff).
   */
  private warmSight() {
    const g = this.ship?.model.group;
    if (!g) return;
    if (g !== this.sightWarmFor) { this.sightWarmFor = g; this.sightWarmList = this.occludersOf(g); this.sightWarmI = 0; }
    const list = this.sightWarmList;
    while (this.sightWarmI < list.length) {
      const o = list[this.sightWarmI++] as Mesh;
      if (!o.isMesh) continue;
      sightGridOf(o.geometry);
      break;
    }
  }

  /** Bezugspunkte der Kino-Regie aus Figur, Kataklysmus-Regie und Ausgangsort füllen */
  private fillCineAnchors() {
    const A = this.cineAnchors, pl = this.player!, f = this.foot!;
    const hp = pl.holder.position;
    A.yaw = pl.holder.rotation.y;
    A.feet.x = hp.x; A.feet.y = hp.y; A.feet.z = hp.z;
    const head = this.headPos(this.rigHead);
    A.head.x = head.x; A.head.y = head.y; A.head.z = head.z;
    A.chest.x = head.x; A.chest.y = head.y - 0.42; A.chest.z = head.z;
    const so = pl.charSockets;
    const hand = so?.get('handMain') ?? null;
    if (hand) { hand.getWorldPosition(CINE_TMP); A.hand.x = CINE_TMP.x; A.hand.y = CINE_TMP.y; A.hand.z = CINE_TMP.z; }
    else { A.hand.x = head.x + Math.sin(A.yaw) * 0.35; A.hand.y = head.y - 0.55; A.hand.z = head.z + Math.cos(A.yaw) * 0.35; }
    const hip = so?.get('hipLeft') ?? null;
    if (hip) { hip.getWorldPosition(CINE_TMP); A.hip.x = CINE_TMP.x; A.hip.y = CINE_TMP.y; A.hip.z = CINE_TMP.z; }
    else { A.hip.x = hp.x + Math.cos(A.yaw) * 0.18; A.hip.y = hp.y + 0.95; A.hip.z = hp.z - Math.sin(A.yaw) * 0.18; }
    this.cataclysm.cineThreat(A.threat);
    this.cataclysm.cineImpact(A.impact);
    // 4.93B-1-Overhaul: Sturmflut vom Steuerrad – Akt 2 im Teleobjektiv am Zielschiff (Maßstab der Zielzone)
    A.tele = this.cine.def?.kind === 'sevenSeas' && this.helmUlt.live && !!this.helmUlt.target;
    A.scale = A.tele ? Math.max(1, this.cataclysm.kino.flurryRadius / SABRE_ULT.radius) : 1;
    // Mitte des Wegs: vom Start des Vorstoßes bis zur Figur (Iaijutsu, Zyklon), sonst zwischen Figur und Treffer
    const dashed = Math.hypot(f.x - this.ultSX, f.z - this.ultSZ) > 4;
    A.path.x = dashed ? (this.ultSX + f.x) / 2 : (hp.x + A.impact.x) / 2;
    A.path.z = dashed ? (this.ultSZ + f.z) / 2 : (hp.z + A.impact.z) / 2;
    A.path.y = hp.y + 1.2;
    A.sky.x = hp.x + Math.sin(A.yaw) * 18; A.sky.y = hp.y + 30; A.sky.z = hp.z + Math.cos(A.yaw) * 18;
    // Hände für die Pose-Effekte der Kataklysmus-Regie (Faust-Glut, Sphäre in der Handfläche, Flammen um die Arme)
    const pa = this.cataclysm.poseAt;
    const off = so?.get('handOff') ?? null;
    pa.on = true;
    pa.rx = A.hand.x; pa.ry = A.hand.y; pa.rz = A.hand.z;
    if (off) { off.getWorldPosition(CINE_TMP); pa.lx = CINE_TMP.x; pa.ly = CINE_TMP.y; pa.lz = CINE_TMP.z; }
    else { pa.lx = head.x + Math.cos(A.yaw) * 0.3; pa.ly = head.y - 0.55; pa.lz = head.z - Math.sin(A.yaw) * 0.3; }
    pa.hx = head.x; pa.hy = head.y; pa.hz = head.z;
    // 4.93B-1: Klinge in der rechten Hand (Ansatz → Spitze) für das Aufladen der Sturmflut
    pa.blade = pl.bladeLine(CINE_TMP, CINE_TMP2);
    if (pa.blade) { pa.bx = CINE_TMP.x; pa.by = CINE_TMP.y; pa.bz = CINE_TMP.z; pa.tx = CINE_TMP2.x; pa.ty = CINE_TMP2.y; pa.tz = CINE_TMP2.z; }
  }

  /**
   * 4.6I: Beginn der Ozean-Teilung vor der Figur (m entlang der Blickrichtung): 3 m hinter der äußersten Ecke des eigenen Rumpfs in dieser
   * Richtung (Bug, Heck oder Bordwand). Der Graben senkt das Wasser – und alles, was darauf schwimmt; begann er unter dem eigenen Bug, versank
   * das Schiff samt Figur und Kino-Kamera darin, bis er sich nach 6 s schloss.
   */
  private ownTrenchStart(x: number, z: number, dx: number, dz: number): number {
    const s = this.ship;
    if (!s || !s.alive || s.sinking > 0 || Math.hypot(s.x - x, s.z - z) > s.cls.L * 0.5 + 25) return 4;
    const hx = Math.sin(s.heading), hz = Math.cos(s.heading), hl = s.cls.L * 0.5, hw = s.cls.W * 0.5;
    let far = -Infinity;
    for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
      const cx = s.x + hx * hl * a + hz * hw * b, cz = s.z + hz * hl * a - hx * hw * b;
      far = Math.max(far, (cx - x) * dx + (cz - z) * dz);
    }
    return Math.max(4, far + 3);
  }

  /** Der entscheidende Treffer (Haken der Kataklysmus-Regie): Akt 3 – Doppel-Impact-Frame, Stoß, Fokus, Klang */
  private cineDecisive(): boolean {
    if (this.cine.active && this.cine.impacted) return true;
    const def = this.cine.def;
    this.cine.impact();
    this.cineImpactFx(def);
    return true;
  }

  /** Bildwirkung des Treffermoments: Impact-Bilder (invertiert → Tusche, Standbild), gerichteter Kamera-Stoß, Fokus-Puls, Riss und Donner */
  private cineImpactFx(def: UltimateCinematic | null) {
    if (def?.kino) {
      // 4.93A Phase 3 eines Kino-Endgame-Ultimates: Manga-Impact-Frame nach Millisekunden (den Hit-Stop mit Zeitmaß 0,04 setzt die Kino-Regie),
      // gerichteter Kamera-Stoß, Schicht 3 + 4 der Kino-DSP – kein alter Einzelton, kein Fokus-Puls
      const tl = DIRECTOR_TIMELINES[def.kino.action];
      this.kino.impactNow();
      // 4.93A-Fix: szenenspezifische Manga-Tusche-Folge (3-Takt-Blitz-Stakkato, 2-Takt-Tektonik-Bruch, 3-Takt-Kataklysmus) – nur die eigene
      // Aktion; Mitspieler bekommen nie einen fremden Vollbild-Frame (`world/remoteActionStage.ts`)
      if (tl.manga) this.animeRig.impactBeats(tl.manga.beats, tl.manga.signal, this.impactLift());
      else this.animeRig.impactFor(def.kino.impactMs, def.kino.impactStyle, this.impactLift());
      if (this.foot) { kickDirection(def, this.foot.yaw, CINE_KICK); this.hitShake.impulse(CINE_KICK.x, CINE_KICK.y, CINE_KICK.z, def.kick); }
      this.hitShake.shake(1);
      const A = this.cineAnchors;
      audio.kinoImpact(def.kino.action, this.kinoVoice, { x: A.impact.x, y: A.impact.y, z: A.impact.z }, this.kinoAt.sea, 1);
      this.kinoStats.impacts++;
      this.kinoStats.frames++;
      void tl;
      return;
    }
    this.animeRig.impact(def ? def.frames : 3);
    this.focusPulse.trigger(1, 1.1);
    if (def && this.foot) {
      kickDirection(def, this.foot.yaw, CINE_KICK);
      this.hitShake.impulse(CINE_KICK.x, CINE_KICK.y, CINE_KICK.z, def.kick);
    }
    this.hitShake.shake(1);
    audio.play('impactCrack', 1);
    audio.play('boom', 0.7);
  }

  /** Kino-Regie beendet oder abgebrochen: Pose, Hände, Clip und Abheben zurück */
  private cineRelease() {
    const pl = this.player;
    if (this.foot) this.foot.cineClip = -1;
    if (pl?.rigX) pl.rigX.cine.k = 0;
    if (pl && this.cineHandR !== null) { pl.setHandPose('r', this.cineHandR); this.cineHandR = null; }
    if (pl && this.cineHandL !== null) { pl.setHandPose('l', this.cineHandL); this.cineHandL = null; }
    this.cineLiftY = 0;
    this.cineAct = -1;
    this.cineFocus = null;
    this.cataclysm.poseAt.on = false;
  }

  /**
   * Kamera, Pose und Leuchten der Kino-Regie über die freie Kamera legen (je Bild nach der Fuß-Kamera). Die Einstellung kommt aus
   * `UltimateCinematics.pose`, ein Spring-Arm vom Blickpunkt hält sie aus Fels, Mauern und Rümpfen, `camK` blendet auf einer Kugelbahn um
   * den Kopf hinein und in der Rückkehr weich in die freie Kamera zurück.
   */
  private applyCinematic(cam: PerspectiveCamera, inMenu: boolean, frameDt: number) {
    const cine = this.cine;
    this.rigFovK = 0;
    if (!cine.active) { if (this.cineAct !== -1 || this.cineHandR !== null || this.cineLiftY !== 0) this.cineRelease(); if (!inMenu) this.warmSight(); return; }
    if (!this.player || !this.foot || inMenu || this.mode !== 'foot' || this.yardOn) { cine.reset(); this.cineRelease(); return; }
    const pl = this.player, f = this.foot, def = cine.def!, pose = def.pose, A = this.cineAnchors;
    this.fillCineAnchors();
    // Sichtlinien einmal je Akt prüfen (Masten, Takelage, Mauern, Gelände) und die freieste Variante wählen
    if (cine.resolvePending && cine.inActs) { this.cineGather(); cine.resolve(cine.actIndex, A, this.cineSight); }
    const k = cine.camK;
    if (k > 0.001) {
      const p = cine.pose(A, this.cineCam);
      this.cinePivot.set(p.lx, p.ly, p.lz);
      this.cineWant.set(p.px, p.py, p.pz);
      // nahe Blickpunkte (Hand, Kopf) sind zugleich Drehpunkt des Arms; bei fernen (Welle, Einschlag 30 m voraus) hält der Arm nur die Kamera
      // selbst aus Fels, Mauern, Rümpfen und dem Wasser (Drehpunkt 5 m vor ihr) – die Sichtlinie zum Motiv prüft die Regie je Akt
      const dl = this.cinePivot.distanceTo(this.cineWant);
      if (dl > 6) this.cinePivot.lerp(this.cineWant, 1 - 5 / dl);
      this.gatherCam((this.cinePivot.x + p.px) / 2, (this.cinePivot.z + p.pz) / 2, Math.min(dl, 6) / 2 + 6);
      if (cine.actIndex !== this.cineAct) { this.cineAct = cine.actIndex; this.armCine.reset(); }
      this.armCine.solve(this.cinePivot, this.cineWant, this.camWorld, frameDt, this.rigCam);
      // Kugelbahn von der freien Kamera in die Einstellung (nie gerade durch den Kopf)
      cam.getWorldDirection(this.freeLook).multiplyScalar(6).add(cam.position);
      orbitBlend(cam.position, false, this.rigCam, this.rigHead, k, cam.position);
      this.rigLook.set(p.lx, p.ly, p.lz);
      this.freeLook.lerp(this.rigLook, k);
      cam.lookAt(this.freeLook);
      if (p.roll) cam.rotateZ(p.roll * k);
      this.rigFov = p.fov;
      this.rigFovK = k;
    }
    this.cineFocus = k > 0.5 ? this.rigLook : null;
    // Pose der Figur (Akt 1, teils bis Akt 2): Clip-Stand, Kauern, Vorlage, Blick, Hände, Arm-Ziele, Wirbelwind an Mantel und Haar
    const pk = cine.poseK;
    f.cineClip = cine.clipU;
    const rx = pl.rigX;
    if (rx) { rx.cine.k = pk; rx.cine.crouch = pose.crouch; rx.cine.lean = pose.lean; rx.cine.look = pose.look; rx.cine.twist = pose.twist; }
    // 4.93B-1-Overhaul: eigene Pose je Takt von Akt 1 (weich übergeblendet)
    const bp = def.kino?.beatPose, bb = def.kino?.beats;
    if (rx && bp && bb && cine.phase === 'prep') {
      const tA = cine.u * def.dur[0];
      let bi = 0;
      for (let i = 1; i < bb.length; i++) if (tA >= bb[i].from) bi = i;
      const nx = Math.min(bp.length - 1, bi + 1), w = bi === nx ? 0 : Math.max(0, Math.min(1, (tA - (bb[bi].to - 0.12)) / 0.12));
      const a0 = bp[bi], a1 = bp[nx], e = w * w * (3 - 2 * w);
      rx.cine.crouch = a0.crouch + (a1.crouch - a0.crouch) * e; rx.cine.lean = a0.lean + (a1.lean - a0.lean) * e;
      rx.cine.look = a0.look + (a1.look - a0.look) * e; rx.cine.twist = a0.twist + (a1.twist - a0.twist) * e;
    }
    if (pk > 0.25 && this.cineHandR === null) {
      this.cineHandR = rx?.handPose('r') ?? 'offen';
      this.cineHandL = rx?.handPose('l') ?? 'offen';
      pl.setHandPose('r', pose.handR);
      pl.setHandPose('l', pose.handL);
    } else if (pk < 0.15 && this.cineHandR !== null && cine.phase !== 'prep') {
      pl.setHandPose('r', this.cineHandR); pl.setHandPose('l', this.cineHandL ?? 'offen');
      this.cineHandR = null; this.cineHandL = null;
    }
    if (pk > 0.01) {
      const ku = cine.phase === 'prep' ? cine.u : 1;
      // 4.93B-1-Overhaul Iai: Hände an Griff und Scheidenmund der echten Hüftscheide (folgt dem tiefen Kauern)
      const iai = def.kind === 'sevenSeas' && cine.phase === 'prep' && !!pl.charSockets?.get('hipLeft');
      for (let s = 0; s < 2; s++) {
        const r = s ? pose.reachL : pose.reachR;
        if (!r) continue;
        reachTarget(r, ku, A.feet.x, A.feet.y, A.feet.z, A.yaw, CINE_P);
        if (iai) {
          const fx = Math.sin(A.yaw), fz = Math.cos(A.yaw), lx = Math.cos(A.yaw), lz = -Math.sin(A.yaw);
          // Griff: etwas vor und über dem Scheidenmund, zur Körpermitte hin; Scheidenmund: am Hüftanker
          CINE_P.x = A.hip.x + (s ? 0.02 : 0.11) * fx - (s ? 0 : 0.05) * lx; CINE_P.y = A.hip.y + (s ? 0.02 : 0.09); CINE_P.z = A.hip.z + (s ? 0.02 : 0.11) * fz - (s ? 0 : 0.05) * lz;
        }
        const node = pl.charSockets?.get(s ? 'handOff' : 'handMain') ?? null;
        if (node) { node.getWorldPosition(CINE_TMP); CINE_TMP.lerp(CINE_TMP2.set(CINE_P.x, CINE_P.y, CINE_P.z), pk); }
        else CINE_TMP.set(CINE_P.x, CINE_P.y, CINE_P.z);
        pl.reach(s ? 'l' : 'r', CINE_TMP);
      }
      // Wirbelwind: Stoff und Haar wirbeln um die Figur
      if (pose.whirl > 0) {
        const w = pose.whirl * pk * Math.min(0.05, frameDt) * 6, ph = cine.clock * 9;
        pl.kick(Math.cos(ph) * w, w * 0.5, Math.sin(ph) * w);
      }
    }
    // sichtbares Abheben (Sprung, Raketen-Aufstieg): nur so weit, wie die Engine die Figur noch nicht selbst gehoben hat
    this.cineLiftY = Math.max(0, cine.lift - Math.max(0, f.y - A.origin.y));
    // Augen-Leuchten
    if (cine.glow > 0.02) {
      const y = A.yaw, fx = Math.sin(y), fz = Math.cos(y), rx2 = Math.cos(y), rz = -Math.sin(y);
      const ex = A.head.x + fx * 0.085, ey = A.head.y + 0.035, ez = A.head.z + fz * 0.085;
      // Lebensdauer ≈ anderthalb Bilder in Spielzeit (Zeitlupe beachten), sonst stapeln sich die Glanzpunkte zu einem weißen Fleck
      const ts = cine.timeScale;
      this.cataclysm.eyeGlow(ex + rx2 * 0.032, ey, ez + rz * 0.032, ex - rx2 * 0.032, ey, ez - rz * 0.032, cine.glow, this.cataclysm.chargeColor, Math.max(0.003, (1.5 / 60) * ts));
    }
  }

  /** 4.6H: Grundrisse der eigenen Schiffe (Flaggschiff und Begleiter der Flotte) – Himmelssturz schlägt nie auf ihren Decks ein */
  private ownShipPrints(): ShipFootprint[] {
    const out: ShipFootprint[] = [];
    const s = this.ship;
    if (s && s.alive) out.push({ x: s.x, z: s.z, heading: s.heading, L: s.cls.L, W: s.cls.W });
    for (const e of this.naval?.enemies ?? []) {
      if (!(e.companion || e.fleetId) || !e.ship.alive || e.ship.sinking > 0) continue;
      out.push({ x: e.ship.x, z: e.ship.z, heading: e.ship.heading, L: e.ship.cls.L, W: e.ship.cls.W });
    }
    return out;
  }

  /** 4.6H: Verschiebung der Himmelssturz-Einschläge (Engine und Darstellung gleich); andere Ultimates bleiben, wo sie sind */
  private skyShiftFor(spec: UltimateSpec, f: FighterState): number {
    const s = spec.kind === 'skyfall' ? skyfallShift(f.x, f.z, f.yaw, this.ownShipPrints()) : 0;
    if (this.foot) this.foot.engine.ultShift = s;
    return s;
  }

  /**
   * Ultimate ausgelöst (4.6I): die maßgeschneiderte 3-Akt-Choreografie beginnt – Akt 1 (Pose, Fokus-Kamera, Aura) in Zeitlupe, die Welt
   * sammelt Energie. Die Kino-Regie setzt ab jetzt das Zeitmaß (nur lokal) und prüft die Sichtlinie der ersten Einstellung sofort.
   */
  private ultimateBegins(spec: UltimateSpec, f: FighterState) {
    this.ultSX = f.x; this.ultSZ = f.z;
    this.skyShiftFor(spec, f);
    const def = this.cine.start(spec.kind, spec);
    this.cineAct = -1;
    const A = this.cineAnchors;
    A.origin.x = f.x; A.origin.y = f.y; A.origin.z = f.z;
    this.cataclysm.beginCharge(spec, f, def.dur[0], spec.shot);
    if (this.player && this.mode === 'foot') {
      this.fillCineAnchors();
      this.cineGather();
      this.cine.resolve(0, A, this.cineSight);
    }
    const act = ultimateActionOf(spec.kind);
    if (act) {
      // 4.93A: Kino-Endgame-Ultimate – Zeitachse der Regie und Schicht 1 + 2 der Kino-DSP (samt der Stille vor dem Einschlag); die alten
      // Einzeltöne (`cineDrop`, `cutin`) spielen nicht mehr mit
      const tl = DIRECTOR_TIMELINES[act];
      const mode = this.combatMode();
      this.kino.begin(act, mode);
      if (act === 'saebel.u') this.player?.sheatheSabre(false);
      const K = this.kinoAt;
      K.ox = f.x; K.oy = f.y; K.oz = f.z; K.yaw = f.yaw; K.sea = !this.ground.islandAt(f.x, f.z) || this.ownDeck || mode === 'helm';
      const tgt = this.helmUlt.live ? this.helmUlt.target : null;
      K.tx = tgt ? tgt.ship.x : f.x + Math.sin(f.yaw) * Math.max(8, spec.center); K.tz = tgt ? tgt.ship.z : f.z + Math.cos(f.yaw) * Math.max(8, spec.center);
      K.ty = this.kinoY(K.tx, K.tz, f.y);
      this.kinoVoice = audio.kinoBegin(act, this.kinoTm(tl), { x: f.x, y: f.y, z: f.z }, K.sea, 1, false);
      // für die Mitspieler: die ganze Zeitachse ab jetzt (Aufbau am Kapitän, Entladung und Einschlag am Ziel)
      this.sharedEnts?.sendAct('ult', f.x, f.y, f.z, f.yaw, f.style, spec.kind, 0, K.tx, K.ty, K.tz, K.sea, 0, this.helmUlt.live);
      this.kinoStats.ults++;
      return;
    }
    // Ultimates der noch nicht ausgebauten Klassen: ebenfalls beim Auslösen an die Mitspieler (Aufladung an der Figur, Einschlag am Ziel)
    {
      const tgt = this.helmUlt.live ? this.helmUlt.target : null, c = Math.max(8, spec.center);
      const tx = tgt ? tgt.ship.x : f.x + Math.sin(f.yaw) * c, tz = tgt ? tgt.ship.z : f.z + Math.cos(f.yaw) * c;
      this.sharedEnts?.sendAct('ult', f.x, f.y, f.z, f.yaw, f.style, spec.kind, 0, tx, this.kinoY(tx, tz, f.y), tz, this.mode === 'sail' || this.ownDeck || this.helmUlt.live, 0, this.helmUlt.live);
    }
    // Zeitlupe: Sub-Bass-Fall mit Herzschlag, dazu der Schriftzug-Klang
    audio.play('cineDrop', 1);
    audio.play('cutin', 0.6);
  }

  /**
   * Einschlag der Engine: der Welt-Effekt beginnt. Den Treffermoment (Doppel-Impact-Frame, Akt 3) meldet die Kataklysmus-Regie über
   * `decisive` – sofort (Blitz-Zäsur, Klick, Hauptblitz) oder `lag` später (Welle, Säge, Sog, Meteoriten erreichen ihr Ziel).
   */
  private ultimateStrikes(spec: UltimateSpec, f: FighterState) {
    // 4.91: auf See entsteht die Wirkung am angewählten Ziel (bis 650 m, Flächen-Ultimates über der feindlichen Flotte)
    // 4.93A: nur ein Wirken vom Steuerrad trifft Schiffe – zu Fuß (Insel, Deck, Wasserlauf) wirkt das Ultimate allein auf Gegner zu Fuß
    const mode = this.combatMode();
    const anchor = mode === 'helm' ? this.seaUltAnchorFor(spec, f) : null;
    this.cataclysm.strike(spec, f, this.ultSX, this.ultSZ, anchor ? 0 : this.skyShiftFor(spec, f), anchor, mode);
    this.hitShake.shake(0.55);
    // 4.92: Flotten-Segen des Priesters – auf See (am Steuer, an Deck) heilt das Erzengel-Himmelsgericht auch das eigene Schiff und jedes
    // Schiff der eigenen Flotte im Umkreis; über jedem gesegneten Schiff steht eine Lichtsäule mit smaragdenem Lebenslicht
    if (spec.kind === 'himmelsgericht' && (this.mode === 'sail' || this.ownDeck || this.helmUlt.live)) this.fleetBlessing(PRIEST_FLEET_BLESS.heal, PRIEST_FLEET_BLESS.radius);
  }

  /** 4.92: Flotten-Segen – eigenes Schiff und Flotte im Umkreis (m) um `k` des Rumpfs heilen, Lichtsäule über jedem Schiff */
  fleetBlessing(k: number, r: number): number {
    const s = this.ship, nav = this.naval;
    let n = 0;
    const bless = (sh: Ship) => {
      if (!sh.alive || sh.sinking > 0) return;
      sh.hull = Math.min(sh.maxHull, sh.hull + sh.maxHull * k);
      const y = sh.model.group.position.y + sh.model.deckY;
      this.cataclysm.vfx.spiral(sh.x, y, sh.z, sh.cls.W * 0.6, 9, HEAL_COL, 1.3, 3, 7);
      this.cataclysm.lightPillar(sh.x, y, sh.z, '#FFF4C8', '#6AF0B0', sh.cls.W * 0.4);
      n++;
    };
    bless(s);
    if (nav) for (const e of nav.enemies) if ((e.fleetId || e.companion) && Math.hypot(e.ship.x - s.x, e.ship.z - s.z) <= r) bless(e.ship);
    this.cataclysm.stats.fleetBlessings += n;
    audio.play('choirBell', 0.9, { x: s.x, y: 2, z: s.z });
    return n;
  }

  /** Kopfmitte der Spielfigur (Knochen des Kopfs, sonst Höhe aus der Figur) */
  private headPos(out: Vector3): Vector3 {
    const pl = this.player!;
    if (this.headBoneOf !== pl.holder) {
      this.headBoneOf = pl.holder;
      this.headBone = pl.holder.getObjectByName('J_Bip_C_Head') ?? null;
    }
    if (this.headBone) { this.headBone.getWorldPosition(out); out.y += 0.06; return out; }
    return out.set(pl.holder.position.x, pl.holder.position.y + 1.62, pl.holder.position.z);
  }

  /** 6.0: Programme der Spielfigur (Haut, Stoff, Bart, Waffe) parallel übersetzen, bevor eine Bühne sie zeigt */
  warmPlayer(warm: (o: Object3D) => Promise<void>): Promise<void> { return this.player ? warm(this.player.holder) : Promise.resolve(); }

  /** Aussehen und Kampfstil der Spielfigur ändern (`action`: Action-Stil, sonst der passende zum Kampfstil) */
  updatePlayer(look: CharacterLook, style: StyleId, action?: ActionStyleId) {
    if (!this.player || !this.foot) return;
    this.player.setLook(look);
    this.lookVersion++;
    this.foot.style = style;
    this.style = style;
    const act = action ?? (ACTION_STYLES[this.foot.actionStyle].visual === style ? this.foot.actionStyle : actionStyleOf(style));
    if (this.foot.actionStyle !== act) this.foot.engine.switchStyle(act);
    this.pendingAction = act;
    this.equip(style);
    if (this.mode === 'sail') this.player.play('steer', { fade: 0.01 });
  }

  /** 4.8B: anwesende Gruppenmitglieder samt Spieler (1 … 5) für die Skalierung von Kaisern und Weltbossen (setzt das Spiel) */
  groupSize: () => number = () => 1;
  /** 4.8B: zählt jede Änderung an Aussehen, Ausrüstung oder Klinge der Spielfigur (der MMO-Steckbrief folgt) */
  lookVersion = 0;
  /** Aussehen der gekauften Klinge */
  weaponLook: { blade: string; glow?: boolean } = { blade: '#C9D2DA' };
  setWeaponLook(look: { blade: string; glow?: boolean }) {
    if (look.blade === this.weaponLook.blade && look.glow === this.weaponLook.glow) return;
    this.weaponLook = look;
    this.lookVersion++;
    this.equip(this.style);
  }

  /** Schild in der Nebenhand (Farbe) oder null; wird nur getragen, wenn der Kampfstil die linke Hand frei lässt */
  private offhand: string | null = null;
  setOffhand(color: string | null) {
    if (color === this.offhand) return;
    this.offhand = color;
    this.equip(this.style);
  }

  /** 4.9.5b: Meshy-Waffe, die die Spielfigur gerade trägt (Bereich `hw:player` im AssetStreamingPool) */
  private heroWeapon: HeroWeaponId | null = null;

  private equip(style: StyleId) {
    if (!this.player) return;
    const act = this.actionStyle;
    // Meshy-Waffe der Spezialisierung auf Abruf; bis sie geladen ist, hält die Figur einen leeren Platzhalter (kein altes Rollen-Modell)
    const id = heroWeaponOf(style, act);
    if (id !== this.heroWeapon) { this.heroWeapon = id; this.lookVersion++; }
    holdHeroWeapon('player', id);
    const w = weaponsFor(style, { ...this.weaponLook, act }, true);
    this.player.hold('r', w.right);
    this.player.hold('l', w.left ?? (this.offhand && style !== 'zweihaender' && style !== 'langklinge' ? shieldFor(this.offhand) : null));
    // Am Steuer sind die Hände am Rad: Klingen und Schild stecken auf dem Rücken (4.6G), Fäuste und Fokus ruhen; beim Verlassen kommen sie wieder
    this.player.sheathe(this.mode === 'sail', 0.8, true);
  }

  private attachToHelm() {
    if (!this.player) return;
    this.boat = this.ship.model.group;
    this.boat.add(this.player.holder);
    this.player.holder.position.copy(this.ship.model.helm);
    this.player.holder.scale.setScalar(1);
    this.player.holder.rotation.set(0, 0, 0);
    this.player.sheathe(true, 0.8, true);
    this.player.play('steer', { fade: 0.2 });
  }

  /** Figuren weiter weg als das werden nicht gezeichnet (je Grafikstufe) */
  private figureDist = 110;
  /** 6.0: Figuren warten unsichtbar, bis die Vorwärm-Stufe hinter dem Menü ihre Programme übersetzt hat (sonst stand das Titelbild beim allerersten Start) */
  private figuresWait = false;
  holdFigures(on: boolean) {
    if (this.figuresWait && !on && this.player) this.player.holder.visible = true;
    this.figuresWait = on;
  }
  private cullFigures() {
    const cp = this.camera.position;
    const lim = this.figuresWait ? 0 : this.figureDist * this.figureDist;
    if (this.figuresWait && this.player) this.player.holder.visible = false;
    const set = (h: { position: Vector3; visible: boolean } | undefined) => { if (h) h.visible = (h.position.x - cp.x) ** 2 + (h.position.z - cp.z) ** 2 < lim; };
    this.townLife?.cull(cp, lim);
    set(this.harborMaster?.holder);
    for (const n of this.npcs) if (!n.station && !n.townDef?.id.startsWith('mmo')) { /* Fill-Figuren: schon über townLife */ }
    for (const n of this.visitors) set(n.char.holder);
    for (const n of this.captains) set(n.char.holder);
    // 4.8A: Figuren-Budget – sichtbare MMO-Kapitäne ersetzen ebenso viele anonyme Stadtbewohner (die fernsten ohne Namen und ohne festen Platz):
    // die Stadt wird nicht voller, die Bildzeit bleibt wie vor der MMO-Schicht
    let swap = this.mmoLive?.stats.shown ?? 0;
    while (swap > 0) {
      let far: TownFolk | null = null, fd = -1;
      for (const n of this.npcs) {
        if (n.townDef || n.station || n.hero || !n.char.holder.visible) continue;
        const d = (n.x - cp.x) ** 2 + (n.z - cp.z) ** 2;
        if (d > fd) { fd = d; far = n; }
      }
      if (!far) break;
      far.char.holder.visible = false;
      swap--;
    }
    for (const e of this.combat?.enemies ?? []) set(e.char.holder);
    // 6.0: Lasten der Kistenträger hängen an den fertig gestellten Figuren dieses Bildes
    this.cargoSets[0] = this.townLife && !this.lifePause.paused && !this.raid ? this.townLife.porters : null;
    this.cargoSets[1] = this.harborLife?.porters ?? null;
    this.cargo.update(this.cargoSets, cp);
    // Raid: die Hauptkarte ruht (Inseln, Bewuchs, Stadt unsichtbar; matrixSkip überspringt unsichtbare Teilbäume), nur die Instanz wird gezeichnet
    this.horizon.root.visible = !this.raid;
    // 6.0: das Instanz-Feld bleibt an (die Raid-Insel meldet ihre Bauten dort an, die Hauptkarte ist währenddessen abgemeldet: `suspendMain`)
    propField.group.visible = true;
    if (this.raid) {
      for (const i of this.islandGroups) i.g.visible = false;
      for (const c of this.vegChunks) c.mesh.visible = false;
      if (this.town) this.town.group.visible = false;
      this.raid.world?.cull(cp.x, cp.z, this.vegLod);
      return;
    }
    // Inseln im Nebel jenseits der Nebelweite gar nicht erst zeichnen (spart auf Handys viele Zeichenaufrufe); die Nebelweite folgt dem Wetter
    const vd = (this.scene.fog as Fog).far * 1.02;
    for (const i of this.islandGroups) i.g.visible = Math.hypot(i.x - cp.x, i.z - cp.z) < vd + i.r * 1.2;
    // Gras, Blumen und Büsche nur in der Nähe zeichnen (Kacheln mit eigener Sichtweite)
    for (const c of this.vegChunks) {
      // 4.9.8a-Polish: Hysterese (ausblenden erst 8 % + 4 m hinter der Sichtweite) – an der Grenze blinkten Büsche samt Schatten im Wellentakt
      const dx = c.x - cp.x, dz = c.z - cp.z, on = c.max * this.vegLod + c.r, lim = showLimit(on, c.mesh.visible);
      c.mesh.visible = dx * dx + dz * dz < lim * lim;
    }
    const home = BERNSTEINSEE.islands[0];
    if (this.town) this.town.group.visible = Math.hypot(home.x - cp.x, home.z - cp.z) < vd + home.r * 1.5;
  }

  /** 4.94A: Abklingzeit der Gischtwand beim Eintauchen des Bugs */
  private plungeCd = 0;

  /** 4.94A: stehen alle Schattenkarten (Kaskaden und Laternenlicht)? Erst dann darf der Spiegel-Durchgang des Meeres laufen. */
  get shadowsReady(): boolean { return this.env.shadowsReady && this.lampPool.shadowReady; }

  applyQuality(c: QualityConfig) {
    // 4.9.8c-2: Gold-Master-Schiffe laden ab „Kino Ultra“ den 4K-Satz, sonst den 2K-Satz (ein geladenes Modell bleibt bis zum Neustart)
    setGoldMasterTier(c.fx.tier >= 2 ? 'ultra' : c.fx.tier >= 1 ? 'high' : 'mobile');
    this.figureDist = c.figureDistance;
    // 4.6F: Detailstufen des Figuren-Rigs (Stoff, Füße, Blick) folgen der Grafikstufe
    Character.setRigDetail(c.figureDistance / 112);
    this.lampPool.setCount(c.lamps);
    this.lampPool.setShadows(c.lampShadow, c.fx.tier <= 0 ? 256 : 512);
    // Wechsel auf „Kino Ultra“ im laufenden Spiel: die 2K-Geländekarten nachladen (nach dem Hauptmenü; beim Start übernimmt es streamDeferred)
    if (c.fx.tier >= 2 && this.terrain2kArmed) void this.streamTerrain2k().catch(() => 0);
    this.glow.quality = c.fx.tier > 0 ? 1 : 0.5;
    this.glow.heat = !!c.post.heat;
    // Sparstufen des Leistungs-Wächters kürzen die Sichtweite von Gras, Büschen und Blumen (weniger Zeichenaufrufe)
    this.vegLod = Math.max(0.4, Math.min(1.25, c.viewDistance / 800)) * (1 - 0.17 * (c.budget ?? 0));
    propField.detail = this.vegLod; propField.invalidate();
    this.env.applyQuality(c);
    // Kaskaden-Lichter sofort anlegen (nicht erst im ersten Bild): alles, was ab jetzt übersetzt wird, kennt die endgültige Lichtzahl (4.4B)
    this.env.ensureCsm(this.camera);
    this.spray.scale = c.particles;
    this.seaSpray.scale = c.particles;
    this.sparks.scale = c.particles;
    this.dust.scale = c.particles;
    this.smoke.scale = c.particles;
    if (this.naval) this.naval.detail = c.particles;
    // Stürme aus hunderten Fäusten, Sicheln und Splittern werden auf schwachen Geräten dünner
    if (this.cataclysmFx) this.cataclysm.detailK = Math.max(0.35, Math.min(1, c.particles));
    if (this.vfx) this.vfx.detail = Math.max(0.35, Math.min(1, c.particles));
    this.debris.scale = c.particles;
    if (this.fx) this.fx.scale = c.particles;
  }

  // ---------- Spielstand ----------

  getState(): SeaState {
    // Während eines Raids gilt als Lage des Schiffs der Ausgangsort (die Instanz wird nie gespeichert)
    const o = this.raid?.originPos;
    return { boat: o ? { x: o.x, z: o.z, heading: o.heading } : { x: this.x, z: this.z, heading: this.heading }, env: this.env.getState() };
  }

  setState(s: Partial<SeaState>) {
    // Laden, Titelbild, neues Spiel: ein laufender Überfall verfällt (der Posten baut sich beim nächsten Anfahren neu auf)
    this.skirmish?.clear();
    if (s.boat) {
      this.x = s.boat.x; this.z = s.boat.z; this.heading = s.boat.heading;
      // nie an Land aufwachen (alte Spielstände nach dem Umbau der Karte, Teleport): an die nächste Küste hinaus
      const isl = this.ground.islandAt(this.x, this.z, 14);
      if (isl) { const p = this.ground.pushOut(isl, this.x, this.z, isl.r * 0.14 + 18); this.x = p.x; this.z = p.z; }
      // 4.9.6e: nie in einem Steg aufwachen (Stände aus dem alten Ankerglück lagen am früheren Steg – dort steht jetzt der neue Hauptsteg):
      // steckt der Rumpf in einem Steg, geht es an den Heimatplatz vor dem Hafen
      const hw = this.ship.cls.W * 0.5 - 0.3;
      if (this.piers.some((q) => distToSegment(this.x, this.z, q.ax, q.az, q.bx, q.bz) < q.hw + hw)) { this.x = HOME_SPAWN.x; this.z = HOME_SPAWN.z; this.heading = HOME_SPAWN.heading; }
    } else {
      this.x = HOME_SPAWN.x; this.z = HOME_SPAWN.z; this.heading = HOME_SPAWN.heading;
    }
    if (s.env) this.env.setState(s.env);
    this.speed = 0;
    this.camYaw = 0;
    this.camTop = this.camTopS = 0;
    this.wake = [];
    const sh = this.ship;
    sh.x = this.x; sh.z = this.z; sh.heading = this.heading; sh.speed = 0; sh.sailLevel = 1; sh.throttle = 0.5; this.seaYaw = this.heading;
    sh.prev = { x: sh.x, z: sh.z, heading: sh.heading };
    this.naval?.clear();
    // Laden, Raid-Rückkehr, Schnellreise: alle Inseln im ACTIVE-Radius stehen sofort fertig da, bevor Physik und Kollision anlaufen
    if (this.streamReady && !this.raid) this.streamer.forceSyncAround(this.x, this.z);
    this.docking.reset();
    if (this.boarding) this.boarding.boarded = false;
    this.boarding = null; this.preyDG = null; this.boardWon = false; this.boardRetreat = false; this.landed = false;
    if (this.mode === 'foot') {
      this.combat?.leaveIsland();
      if (this.combat) this.combat.allies = [];
      this.events.cancel();
      if (this.foot) { this.foot.onFoot = false; this.foot.revive(); }
      this.downT = 0;
      if (this.ownDeck) { this.ownDeck = false; this.deckGround = null; this.setSailFade(this.ship, false); }
      this.setMode('sail');
    }
  }

  /** Eigenes Schiff: Klasse, Aussehen, Munition, Zustand (aus Spielstand oder Werft) */
  setShip(tier: number, look: ShipLook, ammo: AmmoId, hullFrac: number, faction: Faction, sailFrac?: number) {
    // neues Schiffsmodell: Deck und Brücken hängen am alten – abbauen und danach (falls es am Steg lag) neu festmachen
    // 4.9.8c-10: steht die Figur an Deck (Gold-Master-Tausch, Admin-Klassenwechsel), bleibt sie im Schiffsraum an ihrem Platz, statt ohne Boden
    // zurückzubleiben (bis 4.9.8c-9 zeigte das Deck danach ins Leere: `deckGround` null, die Figur fiel durchs neue Modell)
    const keep = this.deckKeep();
    // zu Fuß führt nur das Schiff selbst seine Lage (`this.x/z` folgen ihm nur am Steuer): sonst spränge der Rumpf beim Umbau an die alte Stelle
    if (keep) { this.x = this.ship.x; this.z = this.ship.z; this.heading = this.ship.heading; }
    const wasMoored = !!this.ship.moored && (this.mode === 'sail' || !!keep);
    this.docking?.reset();
    this.ownDG = null;
    const onBoard = this.player && this.player.holder.parent === this.ship.model.group;
    if (onBoard) this.scene.add(this.player!.holder);
    // 4.9.8c-6: Prüf-Schalter der Kosmetik gilt nur für das Modell dieser Sitzung (der Spielstand behält seine Auswahl)
    const qa = COSMETIC_QA.look;
    if (qa) look = { ...look, fig: qa.fig, figGold: qa.figGold, fx: qa.fx };
    this.ship.rebuild(tier, look, this.hullBonus);
    (this.ship as any).faction = faction;
    this.ship.ammo = ammo;
    this.ship.hull = Math.max(1, this.ship.maxHull * Math.max(0.05, Math.min(1, hullFrac)));
    if (sailFrac !== undefined) this.ship.sail = sailFrac;
    // 4.9.8c-7: das Spielerschiff segelt ohne eigene Crew-Verwaltung (Arbeitskraft fest, siehe `Ship.crewWork`)
    this.ship.crew = 1;
    this.ship.x = this.x; this.ship.z = this.z; this.ship.heading = this.heading;
    this.ship.prev = { x: this.x, z: this.z, heading: this.heading };
    this.boat = this.ship.model.group;
    if (this.naval) this.naval.player = this.ship;
    if (this.mode === 'sail') this.attachToHelm();
    if (wasMoored) { const b = this.docking.findBerth(); if (b) this.docking.moor(b); }
    if (keep) this.deckRestore(keep);
  }

  /**
   * 4.9.8c-13: Gold-Master-Modell und Kern-Ausstattung der eigenen Klasse laden, BEVOR `setShip` sie baut (Spielstart hinter dem Ladebildschirm,
   * Admin-Klassenwechsel). Steht noch das Titelschiff der Hoch-Fassung in der Szene und spielt die Sitzung auf einer anderen Stufe, wird es geparkt
   * und die Fassung der Sitzung geladen.
   */
  async readyOwnShip(tier: number, evo?: Pick<ShipEvolution, 'hullTier' | 'cannonTier'>): Promise<void> {
    const cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
    if (!hasGoldMaster(cls.id)) return;
    if (goldMasterTierStale(cls.id) && this.ship.cls.id === cls.id && !this.ship.legacyHidden) {
      this.ship.park();
      retierGoldMaster(cls.id);
    }
    const t0 = performance.now();
    while (!Ship.spawnReady(tier, evo, true) && performance.now() - t0 < 20000) await new Promise<void>((r) => setTimeout(r, 40));
  }

  /** 4.9.8c-10: Lage der Figur an Deck im Schiffsraum vor einem Umbau des eigenen Schiffs (null = nicht an Deck) */
  private deckKeep() {
    const f = this.foot, old = this.ownDG;
    if (this.mode !== 'foot' || !this.ownDeck || !f || !old || this.deckGround !== old) return null;
    const own = this.ship;
    const loc = old.localOf(f.x, f.z, f.y, { lx: 0, ly: 0, lz: 0 });
    const zone = old.zoneAt(f.x, f.z, f.y);
    return {
      loc, zone, helm: helmOffset(loc.lx, loc.lz, own.model.helm.z, zone === (own.model.quarter ? 1 : 0)),
      yawRel: f.yaw - own.heading, camRel: this.footYaw - own.heading, reede: this.docking?.reede ?? null,
    };
  }

  /**
   * 4.9.8c-10: Eigenes Schiff auf das geladene Gold-Master-Modell umbauen, während die Figur an Deck steht. Lage im Schiffsraum und Zone
   * (Hauptdeck, Achterdeck, Kajüte, Unterdeck) bleiben, die neue Deckfläche schiebt sie nur aus Aufbauten heraus; passt die Zone danach nicht,
   * steht sie am Steuerrad (wie beim Gang an Deck). Liegeplatz und Reede bleiben erhalten.
   */
  private swapGoldMasterOnDeck() {
    const own = this.ship;
    this.setShip(Math.max(0, SHIP_CLASSES.indexOf(own.cls)), own.look, own.ammo, own.hull / Math.max(1, own.maxHull), own.faction);
  }

  /** 4.9.8c-10: Figur nach einem Umbau auf das neue Deck setzen (gleiche Lage im Schiffsraum und Zone, sonst ans Steuerrad) */
  private deckRestore(k: NonNullable<ReturnType<SeaWorld['deckKeep']>>) {
    const f = this.foot!, own = this.ship;
    const { loc, zone, yawRel, camRel, reede, helm } = k;
    if (reede && this.docking && !this.docking.reede && !own.moored) this.docking.reede = reede;
    const dg = this.ownDeckGround();
    this.deckGround = dg;
    const M = own.model, Q = M.quarter, lo = M.lower;
    const ly = zone === 1 && Q ? Q.top : zone === 3 && lo ? lo.drop : 0;
    // 6.0: wer am Steuerrad stand, steht auch am neuen wieder dahinter (jede Klasse trägt es an einer anderen Stelle)
    const w = dg.worldOf(loc.lx, ly, helm === null ? loc.lz : M.helm.z + helm, { x: 0, y: 0, z: 0 });
    let c = dg.constrain(w.x, w.z, f.radius, w.y + 0.05);
    let y = dg.height(c.x, c.z, w.y + 0.05);
    if (dg.zoneAt(c.x, c.z, y + 0.02) !== zone) {
      c = dg.world(0, M.helm.z - 0.15);
      y = dg.height(c.x, c.z);
    }
    f.place(c.x, c.z, own.heading + yawRel, this.groundProxy);
    f.y = y;
    if (f.prev) f.prev.y = y;
    this.footYaw = own.heading + camRel;
    this.setSailFade(own, true);
    this.camCutOnce = true;
  }

  /** Was Trupps von der Welt sehen (Gegner, Treffer, Boden, Netz) */
  private _troopWorld: TroopWorld | null = null;
  private get troopWorld(): TroopWorld {
    return this._troopWorld ??= {
      enemies: () => this.combat?.foes ?? [],
      hit: (e, dmg, dx, dz, col, heavy, src) => this.combat?.foeHit(e as Enemy | TroopSquad, dmg, dx, dz, col, heavy, src),
      ground: this.groundProxy,
      nav: () => {
        if (this.deckGround || !this.foot) return null;
        const isl = this.ground.islandAt(this.foot.x, this.foot.z, 4);
        return isl ? navForIsland(isl) : null;
      },
      shot: (x, y, z, tx, tz) => {
        const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
        this.sparks.emit(7, x + (dx / d) * 0.9, y, z + (dz / d) * 0.9, { speed: 3, up: 0.6, life: 0.35, color: new Color(1.0, 0.82, 0.5).multiplyScalar(3), gravity: -0.5, spread: 0.5 });
        audio.play('swing', 0.35, { x, y, z });
      },
      text: (x, y, z, t) => this.overlay?.number(new Vector3(x, y, z), t, 'hurt'),
    };
  }

  /** Lebenspunkte und Angriffskraft der Spielfigur (aus Stufe und Ausrüstung) */
  setGearDefense(d: { reduce: number; armor: number; resist: number }) { if (this.foot) { this.foot.gearReduce = d.reduce; this.foot.gearArmor = d.armor; this.foot.gearResist = d.resist; } }

  setPlayerPower(maxHp: number, atk: number) {
    if (this.foot) {
      const frac = this.foot.maxHp > 0 ? this.foot.hp / this.foot.maxHp : 1;
      this.foot.maxHp = maxHp;
      this.foot.hp = Math.max(1, Math.round(maxHp * frac));
    }
    if (this.combat) this.combat.atk = atk;
  }

  /** Faji-Erwachen: kurze Zwischensequenz mit kreisender Kamera und Aura */
  awaken(color: string) {
    this.cinematic = 3.6;
    const p = this.mode === 'foot' && this.foot ? new Vector3(this.foot.x, this.foot.y, this.foot.z) : new Vector3(this.x, 1.3, this.z);
    this.player?.play('summon', { restart: true, fade: 0.1 });
    for (let i = 0; i < 4; i++) {
      this.later((400 + i * 650) / 1000, () => {
        this.fx?.shockwave(p, 6 + i * 4, color);
        this.sparks.emit(60, p.x, p.y + 0.5, p.z, { speed: 3, up: 12, life: 1.6, color: new Color(color).multiplyScalar(3), gravity: -2, spread: 1.2 });
        this.shake = Math.max(this.shake, 0.6);
        if (i === 3) { this.overlay?.impactFrame(); this.overlay?.speedlines(1); }
      });
    }
  }

  /** Volle Heilung (Stufenaufstieg, Rast) */
  healPlayer() { if (this.foot) this.foot.hp = this.foot.maxHp; }

  get playerHp() { return this.foot ? { hp: this.foot.hp, max: this.foot.maxHp } : null; }
  /** Ausdauer zu Fuß (null auf See): Anteil 0 … 1 und ob „zu wenig“ gerade blinkt */
  get playerStamina() { return this.foot && this.foot.onFoot ? { frac: this.foot.stamina / this.foot.maxStamina, flash: this.foot.staminaFlash > 0 } : null; }

  /** 4.7B: Verbündete (Trupps in `combat.allies`) im Radius heilen (Priester-Formen, Himmelsgericht) */
  private healAllies(x: number, z: number, r: number, k: number) {
    const list = this.combat?.allies;
    if (!list) return;
    for (const a of list) if (a.alive && Math.hypot(a.x - x, a.z - z) <= r + a.radius) a.heal?.(k);
  }

  /** Heilt um einen Anteil der Lebenspunkte (Proviant) */
  healFrac(f: number) {
    if (!this.foot) return;
    this.foot.hp = Math.min(this.foot.maxHp, this.foot.hp + this.foot.maxHp * f);
    const p = new Vector3(this.foot.x, this.foot.y + 1, this.foot.z);
    if (this.mode === 'foot') this.sparks.emit(24, p.x, p.y, p.z, { speed: 1.5, up: 3, life: 1, color: new Color(0.6, 3, 0.8), gravity: -1, spread: 0.6 });
  }

  /** 4.6J: MMO-Ziel-Erfassung (Tab, Umschalt+Tab, rechter Stick, Ziel-Knopf, Klick, Antippen; Zielring, Ziel-Fenster, Zielhilfe) */
  private _targets: TargetLockLive | null = null;
  get targets(): TargetLockLive { return (this._targets ??= new TargetLockLive(this.targetHost())); }

  private targetHost(): TargetHost {
    const w = this;
    return {
      mode: () => (w.mode === 'foot' && w.foot ? 'foot' : 'sail'),
      camera: () => w.camera,
      viewer: (o) => {
        const f = w.foot;
        if (w.mode === 'foot' && f) { o.x = f.x; o.y = f.y; o.z = f.z; o.yaw = w.footYaw; }
        else { o.x = w.ship.x; o.y = 0; o.z = w.ship.z; o.yaw = w.cameraYaw; }
      },
      combat: () => w.combat,
      naval: () => w.naval,
      npcs: () => w.targetNpcs(),
      // 4.5A/4.7E: Macht nach dem aktuellen Herrn der Insel (nicht dem Gründer)
      powerAt: (x, z) => { const isl = w.ground.islandAt(x, z); const d = isl ? w.islandDefs.find((x2) => x2.x === isl.x && x2.z === isl.z) : undefined; return (d && w.ownerFaction(d)) || ''; },
      teamPower: () => w.team ?? '',
      alliedSquads: () => w.alliedSquads(),
      players: () => w.mmoLive?.targets ?? [],
      peerInfo: (e) => w.mmoPeerInfo(e),
      groundY: (x, z, y) => { const h = w.groundProxy.height(x, z, y + 1.5); return Number.isFinite(h) && h > -50 ? h : w.env.heightAt(x, z); },
      waterY: (x, z) => w.env.heightAt(x, z),
      playerFaction: () => w.playerFaction,
      time: () => w.env.clock,
    };
  }

  /** Bewohner und Besucher für die Ziel-Erfassung (eine wiederverwendete Liste) */
  private readonly npcList: TownFolk[] = [];
  private targetNpcs(): readonly TownFolk[] {
    const l = this.npcList;
    l.length = 0;
    for (const n of this.npcs) l.push(n);
    for (const n of this.visitors) l.push(n);
    return l;
  }

  /**
   * 4.6J: Ziel-Erfassung je Logikschritt – Klick/Tipp, Durchschalten, Lock-on (feste Kamera-Erfassung des angewählten Feindes),
   * Abgleich mit der festen Erfassung des Kampfsystems und Zielhilfe für Breitseiten und Bugkanone.
   */
  private updateTargets(input: Input) {
    const T = this.targets;
    const f = this.mode === 'foot' ? this.foot : null;
    const c = f ? this.combat : null;
    const ck = input.click();
    if (ck) {
      const hit = T.pickAt(ck.x, ck.y, innerWidth, innerHeight);
      // ein Klick auf Bewohner oder Verbündete wählt nur – er schlägt bzw. feuert nicht
      if (hit && hit.relation !== 'hostile') input.consumeAttack();
      if (hit && c?.lock) c.lock = landFoe(hit);
    }
    const prev = input.pressed('targetPrev');
    if (prev || input.pressed('targetNext')) {
      const sel = T.cycle(prev ? -1 : 1);
      // eine feste Erfassung wandert mit (Tab schaltet weiter wie früher); andere Ziele lösen sie
      if (c?.lock) c.lock = sel ? landFoe(sel) : null;
    }
    if (c && f && input.pressed('lockon')) {
      const foe = T.active ? landFoe(T.sel) : null;
      if (c.lock) c.lock = null;
      else if (foe) c.lock = foe;
      else { c.toggleLock(f.x, f.z, this.footYaw); const nl = c.lock as Enemy | null; if (nl) T.selectId(nl.entityId, 'lock'); }
    }
    // die feste Erfassung wechselte selbst (Retarget nach dem Tod des Ziels): die Auswahl folgt
    if (c?.lock && c.lock.alive && c.lock.entityId !== T.state.id) T.selectId(c.lock.entityId, 'lock');
    T.update();
    if (this.naval) this.naval.aimTarget = T.active && T.sel.kind === 'ship' && T.sel.relation !== 'friendly' ? (T.sel.ref as EnemyShip) : null;
  }

  /** 4.6J: angewähltes Feind-Ziel an Land (Kennung für die Zielhilfe der Kampfkünste) oder '' */
  /**
   * 4.9.8a-Final: steht hier fester Grund über der Ruhelinie des Meeres (Gelände, Terrasse, Straße, Kaimauer, Steg, Deck)? Dann hebt keine
   * Welle die Figur an, und es gibt weder Auftrieb noch Schwimmen (der Hochsee-Gang galt vorher auch über dem Kai)
   */
  private bowY = Number.NaN;
  private slamCd = 0;
  private boltSeen = 0;
  /** 4.9.8a-Final: Bugschlag und nahe Blitze lassen die Kamera im Orkan kurz zittern (über `hitShake`, der Regler „Kamerawackeln“ gilt) */
  private orkanCam(dt: number, fury: number): void {
    const W = this.env.weather, C = ORKAN_CAM;
    this.slamCd -= dt;
    if (W.bolts !== this.boltSeen) {
      this.boltSeen = W.bolts;
      const d = Math.hypot(W.boltX - this.camera.position.x, W.boltZ - this.camera.position.z);
      if (fury > 0.05 && d < C.boltR) this.hitShake.shake(C.bolt * fury * (1 - d / C.boltR));
    }
    if (this.mode !== 'sail' || this.raid || fury <= 0.05 || !(dt > 0)) { this.bowY = Number.NaN; return; }
    const s = this.ship, fx = Math.sin(s.heading), fz = Math.cos(s.heading), L = s.cls.L * 0.42;
    const y = this.env.heightAt(s.x + fx * L, s.z + fz * L);
    const v = this.bowY === this.bowY ? (y - this.bowY) / dt : 0;
    this.bowY = y;
    if (v > C.slamV && this.slamCd <= 0) { this.slamCd = C.gap; this.hitShake.impulse(-fx, -0.5, -fz, C.slam * fury); }
  }

  /** 4.9.8a-Final: Anlegesperre im Orkan */
  dockLocked(): boolean { return orkanDockBlocked(this.env.weather.p.fury); }

  /** 6.0: Regeln der Biolumineszenz (`k`, `event`, `areas()`, `splash()`, `hold`; siehe `world/biolum.ts`) */
  get biolum() { return this.env.biolum; }

  /**
   * 6.0: „Die Leuchtende See“ sofort auslösen (Admin, Ereignisse): klare Nacht am Ort des Spielers, das Gebiet liegt um ihn herum. `false`, solange
   * Prolog, Raid oder ein erzwungener Orkan läuft.
   */
  triggerBiolum(): boolean {
    const e = this.env, w = e.weather;
    if (this.prologue || this.raid || w.forcedSeconds > 0) return false;
    if (glowNightK(e.time) < 0.98) e.time = BIOLUM_HOUR;
    w.setState('klarheit', w.p.rain > 0.1 || w.p.cloudDark > 0.2 ? 6 : 12);
    e.biolum.trigger(this.focus.x, this.focus.z);
    return true;
  }

  solidUnder(x: number, z: number, y: number): boolean {
    return playerWaterY(this.groundProxy.height(x, z, y), 0) !== 0;
  }

  private softTargetId(): string {
    const T = this._targets;
    return T && T.active && T.sel.domain === 'land' && T.sel.relation === 'hostile' ? T.sel.id : '';
  }

  /** Position der Spielfigur (an Land) oder des Schiffs, dazu die Blickrichtung */
  private lockVec = new Vector3();
  /** Brustposition des erfassten Gegners (für die Tiefenunschärfe); null = kein Lock-on */
  get lockFocus(): Vector3 | null {
    const l = this.mode === 'foot' ? this.combat?.lock : null;
    if (!l || !l.alive) return null;
    return this.lockVec.copy(l.char.holder.position).setY(l.char.holder.position.y + 1.3);
  }

  /** Höhe der Spielfigur zu Fuß (für den 3D-Hörer) */
  get playerFootY() { return this.foot?.y ?? 0; }

  get playerPos() {
    if (this.mode === 'foot' && this.foot) return { x: this.foot.x, z: this.foot.z, heading: this.foot.yaw };
    return { x: this.x, z: this.z, heading: this.heading };
  }

  /**
   * 4.9.8a: Ort der Spielfigur für das Insel-Klangbild (`audio.setPlace`): an Land = zu Fuß und nicht an Deck; Insel = nächste innerhalb
   * r + 160 m (Ursprung wie die Stadt-Daten); Innenraum über die Raum-Abfrage der Stadt; Uhrzeit. Schreibt in `out` (nichts Neues je Bild).
   */
  soundPlace(out: SoundPlace): SoundPlace {
    const f = this.mode === 'foot' ? this.foot : null;
    const x = f ? f.x : this.x, z = f ? f.z : this.z, y = f ? f.y : 3;
    out.x = x; out.y = y; out.z = z;
    out.onLand = !!f && !this.deckGround;
    let best: IslandDef | null = null, bd = Infinity;
    for (const d of this.islandDefs) {
      const e = Math.hypot(d.x - x, d.z - z) - d.r;
      if (e < bd) { bd = e; best = d; }
    }
    // 4.9.8a-Fix: auch vom Wasser aus bis r + 160 m (die Küsten-Brandung hängt am echten Abstand zur Wasserlinie, nicht am Kreis)
    if (best && bd < 160) {
      const isl = this.soundIsland;
      isl.id = best.id; isl.x = best.x; isl.z = best.z; isl.r = best.r;
      out.island = isl;
    } else out.island = null;
    const tw = this.town;
    out.inRoom = out.onLand && !!tw?.room && tw.room(x - tw.def.x, y, z - tw.def.z);
    out.hour = this.env.time;
    return out;
  }
  private readonly soundIsland = { id: '', x: 0, z: 0, r: 0 };

  /** Blickrichtung der Kamera auf der Wasserebene (Bogenmaß wie heading) */
  get cameraYaw() {
    this.camera.getWorldDirection(this.tmp);
    return Math.atan2(this.tmp.x, this.tmp.z);
  }

  /** Weltposition einer Stadtbewohnerin/eines Stadtbewohners */
  npcPos(id: string) {
    const n = this.npcs.find((m) => m.townDef?.id === id) ?? this.visitors.find((m) => m.townDef?.id === id);
    return n ? { x: n.x, z: n.z } : null;
  }

  /** Lebende Gegner an Land (für Minikarte und Kompass) */
  footEnemies(): { x: number; z: number; boss: boolean }[] {
    const out: { x: number; z: number; boss: boolean }[] = [];
    for (const e of this.combat?.enemies ?? []) if (e.alive) out.push({ x: e.x, z: e.z, boss: !!e.def.boss });
    return out;
  }

  /** 6.0: Aussehen eines Gesprächspartners in der Welt (Bildnis im Gespräch) */
  talkLook(id: string) { return (this.npcs.find((n) => n.townDef?.id === id) ?? this.visitors.find((n) => n.townDef?.id === id))?.char.look ?? null; }

  /** Sprechende in der Nähe (Stadt und Dörfer), nächste zuerst */
  talkables(x: number, z: number, maxDist: number): { npc: TownFolk; dist: number }[] {
    const out: { npc: TownFolk; dist: number }[] = [];
    for (const n of this.npcs) if (n.townDef) { const d = Math.hypot(n.x - x, n.z - z); if (d < maxDist) out.push({ npc: n, dist: d }); }
    for (const n of this.visitors) if (n.townDef) { const d = Math.hypot(n.x - x, n.z - z); if (d < maxDist) out.push({ npc: n, dist: d }); }
    return out.sort((a, b) => a.dist - b.dist);
  }

  private wyrmPrep: Generator<void> | null = null;
  private wyrmLamp = false;
  /** Geliehene Lampe der Rachenglut zurückgeben (Abnahme wieder wie bei allen Laternen) */
  private wyrmLampOff() {
    if (!this.wyrmLamp) return;
    this.wyrmLamp = false;
    const l = this.lampPool.lent(0); if (l) { l.intensity = 0; l.decay = LAMP_LOOK.decay; }
    this.lampPool.lend(0);
  }
  private updateSeaBoss(dt: number) {
    const lairD = Math.hypot(this.x - ABYSS_LAIR.x, this.z - ABYSS_LAIR.z), nearLair = lairD < 420, fine = (this.naval?.detail ?? 1) >= 1;
    // 6.0: die Formen der Schlange entstehen auf der Anfahrt, je Logikschritt höchstens ein Teil
    if (this.bossWanted && !this.seaBoss && lairD < 900) { this.wyrmPrep ??= SeaBoss.prepare(fine); this.wyrmPrep.next(); }
    if (!this.seaBoss && this.bossWanted && nearLair) {
      this.seaBoss = new SeaBoss(this.scene, 15, fine);
      if (this.naval) this.naval.extraTarget = this.seaBoss;
    }
    const b = this.seaBoss;
    if (!b) return;
    b.update(dt, (x, z) => this.env.heightAt(x, z), this.mode === 'sail' ? this.ship : null, {
      shake: (a) => { this.shake = Math.max(this.shake, a); },
      splash: (x, z, big) => { battleFx().waterColumn(x, z, big ? 2 : 0.8); audio.play('splash', big ? 1.4 : 1, { x, z }); },
      hitPlayer: (dmg) => { this.ship.damage(dmg, 'kugel', null); this.shake = Math.max(this.shake, 0.5); this.overlay?.hurt(); this.overlay?.number(new Vector3(this.ship.x, 4, this.ship.z), dmg, 'hurt'); },
      roar: () => audio.play('roar'),
      jet: (x, y, z, vx, vy, vz, size, life, alpha, fall) => this.seaSpray.jet(x, y, z, vx, vy, vz, size, life, alpha, fall),
      foam: (ax, az, bx, bz, r, k) => this.env.ocean.trace.add(ax, az, bx, bz, r, k, 0),
      glow: (at, k) => {
        // Glut im Rachen als echtes Licht: eine geliehene Lampe des LampPool (gleiche Lichtzahl); im Gespräch gehören die Lampen dem Filmlicht
        if (this.talk.framed) return;
        const want = k > 0 && b.alive; if (want) this.lampPool.lend(1); else this.wyrmLampOff(); this.wyrmLamp = want;
        const l = want ? this.lampPool.lent(0) : null; if (l) { l.position.copy(at); l.color.setRGB(0.2, 0.86, 0.8); l.intensity = 11 * k * (0.9 + 0.1 * Math.sin(this.env.clock * 23)); l.distance = 24; l.decay = 1.1; }
      },
    });
    const show = b.alive && nearLair && this.mode === 'sail';
    this.overlay?.setBoss(show ? { name: 'Der Tiefenschlund', title: 'Herr der Tiefe', frac: b.frac } : null);
    if (b.dead && this.bossGone === 0) {
      this.bossGone = 8;
      this.overlay?.setBoss(null);
      this.overlay?.impactFrame();
      this.shake = Math.max(this.shake, 1);
      this.onSeaBossDown();
    }
    if (this.bossGone > 0) {
      this.bossGone -= dt;
      if (this.bossGone <= 0) { b.dispose(); this.seaBoss = null; if (this.naval) this.naval.extraTarget = null; this.bossWanted = false; this.bossGone = -1; }
    }
    if (!nearLair && !this.bossWanted && b.alive) { this.wyrmLampOff(); b.dispose(); this.seaBoss = null; if (this.naval) this.naval.extraTarget = null; }
  }

  /** Reichweite der Breitseiten wie in 1.0 (72 + 3 je Schiffsklasse, Ausguck mehr) */
  /** Faji-Kristall auf einer befreiten Ruine (wie in 1.0) */
  private domGlow = 0;
  private crystal: { mesh: Mesh; x: number; z: number; y: number; id: string; glow: number } | null = null;
  showCrystal(id: string) {
    const def = this.islandDefs.find((i) => i.id === id);
    if (!def || this.crystal?.id === id) return;
    this.crystal?.mesh.removeFromParent();
    const h = this.ground.height(def.x, def.z);
    const y = (Number.isFinite(h) ? h : 1.3) + 1.95;
    const m = fajiCrystal();
    m.position.set(def.x, y, def.z);
    this.scene.add(m);
    this.crystal = { mesh: m, x: def.x, z: def.z, y, id, glow: 0 };
    this.onMessage('Ein Faji-Kristall leuchtet in der Mitte der Insel!');
  }

  private calmT = 0;
  /** Wie in 1.0: in ruhigen Momenten heilen Schiff und Spielfigur langsam */
  private regen(dt: number) {
    const calm = this.threat < 0.05 && !this.bossNear && !(this.mode === 'foot' && this.combat?.hostilesLeft);
    if (!calm) { this.calmT = 0; return; }
    this.calmT += dt;
    if (this.calmT < 4) return;
    const s = this.ship;
    if (s.alive && !s.sinking && s.hull < s.maxHull) s.hull = Math.min(s.maxHull, s.hull + s.maxHull * 0.02 * dt);
    const f = this.foot;
    if (f && f.hp > 0 && f.hp < f.maxHp) f.hp = Math.min(f.maxHp, f.hp + f.maxHp * 0.05 * dt);
  }

  private lastZone = 0;
  /** Warnung beim Einfahren in Gewässer, die deutlich über der eigenen Stufe liegen (wie in 1.0) */
  private checkZone() {
    if (this.mode !== 'sail' || !this.naval) return;
    const zone = seaLevelAt(this.x, this.z);
    if (zone === this.lastZone) return;
    if (this.lastZone && zone > this.lastZone && zone >= this.naval.playerLevel + 3) this.onMessage(`Gefährliche Gewässer (Stufe ${zone})!`);
    this.lastZone = zone;
  }

  /** Übungsschiff für die Einführung (Aufgaben „Versenken“ und „Entern“) */
  ensureTraining(board: boolean) {
    if (this.mode !== 'sail' || this.cinematic > 0) return;
    const e = this.naval?.ensureTraining(board);
    if (!e) return;
    this.onMessage(board
      ? 'Ein angeschlagenes Übungsschiff! Fahr nah heran und drück „Entern!“ – dann kämpfst du an Deck.'
      : 'Ein Übungsschiff! Bring es seitlich in einen der Fächer und feuere mit „Links“ oder „Rechts“.');
  }

  /** 6.0: Zielmarke der aktuellen Aufgabe (weiche Lichtsäule, `world/goalBeacon.ts`) */
  private beacon: GoalBeacon | null = null;
  private beaconTarget: { x: number; z: number; r: number } | null = null;
  setBeacon(t: { x: number; z: number; r: number } | null) { this.beaconTarget = t; }
  private updateBeacon() {
    const t = this.beaconTarget, pos = this.playerPos, d = t ? Math.hypot(t.x - pos.x, t.z - pos.z) : 0;
    // 4.7D: keine Lichtsäule, solange der Prolog läuft (Ego-Sicht am Strand) – sie erscheint mit der Steuerung
    // im Kampf gegen den Tiefenschlund ist das Tier selbst das Ziel: keine Lichtsäule quer durch seinen Leib
    if (!t || this.prologueRunning || beaconFade(t.r, d) <= 0 || (this.seaBoss?.alive && Math.hypot(t.x - ABYSS_LAIR.x, t.z - ABYSS_LAIR.z) < 60)) { this.beacon?.hide(); return; }
    if (!this.beacon) this.scene.add((this.beacon = new GoalBeacon()).group);
    const gy = this.ground.height(t.x, t.z);
    this.beacon.place(t.x, Number.isFinite(gy) ? Math.max(0, gy) : 0, t.z, t.r, d, this.camera.position.x, this.camera.position.z, this.env.clock, this.env.palette.sunVis);
  }

  /** Liegt ein Gegner im Feuerfächer dieser Seite? (Knopf-Hervorhebung) */
  fanHot(side: number) { return this.mode === 'sail' && !!this.naval?.inFan(side, this.seaRange); }

  get seaRange() { return (75 + Math.max(0, SHIP_CLASSES.indexOf(this.ship.cls)) * 6) * this.rangeMult; }
  /** Kennung der lokalen Spielfigur (jede Absicht nennt ihren Urheber; ein Server vergibt später weitere) */
  get playerEntityId(): string { return this.foot?.entityId ?? 'foot-local'; }
  /** Nachladezeit wie in 1.0 */
  get reloadTime() { return 1.9 * (this.naval?.reloadMult ?? 1) * this.ship.reloadScale; }

  /** Entermanöver läuft (Haken, Heranziehen, Gefecht an Deck): für die Musik */
  get isBoarding() { return !!this.boarding; }

  /** Lage der Belagerung für die Musik (null: keine Instanz) */
  get musicRaid() { return this.raid?.musicState() ?? null; }

  /** Kampfnähe 0 … 1 (für die Musik) */
  get threat() {
    if (this.mode === 'foot') return this.combat && this.combat.hostilesLeft > 0 && this.combat.enemies.some((e) => e.alive && e.engaged) ? 1 : this.combat?.hostilesLeft ? 0.4 : 0;
    const f = this.nearestFoe(this.x, this.z, 220);
    return f ? clamp01(1.3 - Math.hypot(f.x - this.x, f.z - this.z) / 160) : 0;
  }

  /** Legende oder Boss in der Nähe? */
  get bossNear() {
    if (this.mode === 'foot') return !!this.combat?.enemies.some((e) => e.alive && e.kind === 'legende');
    if (this.seaBoss?.alive && Math.hypot(this.x - ABYSS_LAIR.x, this.z - ABYSS_LAIR.z) < 300) return true;
    return !!this.naval?.enemies.some((e) => e.role === 'legende' && e.ship.alive && Math.hypot(e.ship.x - this.x, e.ship.z - this.z) < 200);
  }

  /** Nächstes feindliches Schiff (für die Kampfkamera) */
  private nearestFoe(x: number, z: number, range: number) {
    let best: { x: number; z: number } | null = null, bd = range;
    const nav = this.naval;
    for (const e of nav?.enemies ?? []) {
      if (e.companion || !e.ship.alive || e.ship.sinking || (e.role === 'haendler' && e.state !== 'engage')) continue;
      // 4.8A: Mitspieler-Schiffe, Helfer, eigene Flotte, Prisen und Schiffe des eigenen Teams sind keine Gegner (Kampfmusik, „im Gefecht“ für den Shard)
      if (e.peer || e.helper || e.fleetId || e.captured || nav?.isTeamShip(e)) continue;
      const d = Math.hypot(e.ship.x - x, e.ship.z - z);
      if (d < bd) { bd = d; best = e.ship; }
    }
    return best;
  }

  /** Lebende Feindschiffe (für Karte und Auftragspfeil) */
  /** Laufende Seeschlachten für Kompass und Weltkarte */
  get battleMarks(): BattleMark[] { return this.naval?.battleMarks() ?? []; }

  get enemyShips() {
    return (this.naval?.enemies ?? []).filter((e) => e.ship.alive && !e.ship.sinking).map((e) => ({ x: e.ship.x, z: e.ship.z, legend: e.role === 'legende', ally: !!e.companion }));
  }

  /** Nächstes Treibgut einer Art */
  nearestFloater(kind: 'raft' | 'bottle') { return this.life?.nearest(kind, this.x, this.z) ?? null; }

  /** 4.9.8c-11: der globale Flipbook-Pool (Prüfskripte lesen Zustand und Zahlen) */
  get flipPool() { return flipbooks(); }

  /** Testwerkzeug: Schiff an eine Position setzen */
  teleport(x: number, z: number, heading: number) {
    this.setState({ boat: { x, z, heading } });
  }

  /**
   * Karte um einen Hafen oder Leuchtturm anlegen (Anlegen, Leuchtfeuer): alle normalen Inseln im Umkreis von 3 200 m gelten als entdeckt, Geheim-Inseln
   * nicht. Liefert die neu kartierten Kennungen (ein gemeinsames Feld: nach dem Aufruf sofort auswerten).
   */
  chartAroundIsland(def: IslandDef): readonly string[] {
    if (this.raid) return [];
    chartAround(this.islandDefs, this.discovered, this.chartZones, def, this.chartScratch);
    return this.chartScratch;
  }

  private topoCache = new Map<string, MapTopo>();
  private readonly topoPt = { x: 0, z: 0, dx: 0, dz: 0 };

  /** 6.0: Inseldaten für das Kartenwerk (nur lesen): bleibt auch während einer Belagerung die ganze offene Welt */
  get mapSlots(): readonly { readonly spec: { readonly def: IslandDef }; readonly bp: IslandBlueprint; readonly walk: WalkIsland; readonly detailDone: boolean }[] { return this.slots; }
  /** Schatztruhe einer laufenden Schatzsuche, sobald sie gefunden ist */
  get treasureSpot(): { readonly x: number; readonly z: number } | null { return this.huntChest; }

  /** Seekarten-Topografie einer Insel (4.3.6): Hügel und Spalten (Inselkoordinaten), Stege (Welt); einmal gerechnet und gemerkt */
  topoOf(id: string): MapTopo | undefined {
    const hit = this.topoCache.get(id);
    if (hit) return hit;
    const slot = this.slots.find((s) => s.spec.def.id === id);
    if (!slot) return undefined;
    const site = slot.spec.def.site ? SITES[slot.spec.def.site] : null;
    const t: MapTopo = {
      hills: chartHills(slot.spec.def, slot.bp.style, slot.walk, slot.bp.piers),
      piers: slot.bp.piers,
      rifts: (site?.rifts ?? []).map((r) => {
        const L = polyLength(r.pts);
        return { kind: r.kind, w: r.w, pts: r.pts, cross: r.cross.map((c): [number, number] => { pointAt(r.pts, c * L, this.topoPt); return [this.topoPt.x, this.topoPt.z]; }) };
      }),
    };
    this.topoCache.set(id, t);
    return t;
  }

  /** Lage des Spielers für die Schnellreise: auf See, im Kampf, im Sturm, gejagt (Werte neu berechnet, nichts gemerkt) */
  travelState(): { sailing: boolean; inCombat: boolean; inStorm: boolean; hunted: boolean } {
    const nav = this.naval;
    const sailing = this.mode === 'sail' && !this.raid && !this.boarding && !this.landed;
    const foes = !!nav?.enemies.some((e) => !e.companion && !e.helper && e.ship.alive && e.ship.sinking <= 0 && !e.ship.disabled && e.state === 'engage' && e.role !== 'haendler');
    const inCombat = this.threat >= 0.05 || this.bossNear || foes || this.battleMarks.some((m) => Math.hypot(m.x - this.x, m.z - this.z) < 900);
    const cell = this.seaEvents?.playerCell;
    const inStorm = regionAt(this.x, this.z).id === 'sturm' || this.edgeK > 0.001 || this.env.weather.target === 'sturm' || this.env.weather.target === 'orkan' || (!!cell?.cell && cell.cell.kind === 'gewitter' && cell.k > 0.05);
    const hunted = !!nav?.enemies.some((e) => e.hunter && e.ship.alive && e.ship.sinking <= 0) || (nav?.pendingHunters ?? 0) > 0;
    return { sailing, inCombat, inStorm, hunted };
  }

  private readonly berthSpot = { x: 0, z: 0, heading: 0 };

  /**
   * Schnellreise (Phase 4.3D): das Flaggschiff kollisionsfrei auf offenes Wasser vor den Zielhafen setzen. Erst baut `forceSyncAround` alles im Umkreis des
   * Hafens fertig (Daten, Kollision, Darstellung), dann wird ein Platz seewärts der Stegspitze gesucht, mindestens `FAST_TRAVEL.arrivalClear` von Küste und
   * Stegen entfernt; die Begleitschiffe laufen dort mit demselben Abstand neu aus (`arrivalClear`). false = kein freier Platz, nichts bewegt sich.
   */
  travelToPort(id: string): boolean {
    if (this.raid || !this.naval) return false;
    const slot = this.slots.find((s) => s.spec.def.id === id);
    if (!slot) return false;
    const def = slot.spec.def, W = this.ship.cls.W, L = this.ship.cls.L;
    this.streamer.forceSyncAround(def.x, def.z);
    const nav = this.naval, clear = FAST_TRAVEL.arrivalClear + 5;
    const spot = findBerth({ x: def.x, z: def.z, r: slot.bp.r }, slot.bp.piers, L * 0.7 + 30, (x, z) => nav.freeWater(x, z, W, clear), this.berthSpot);
    if (!spot) return false;
    // laufende Ereignis-Schiffe werden wieder zu Daten (sie entstehen am neuen Ort bei Bedarf neu)
    this.seaEvents?.releaseAll();
    this.naval.arrivalClear = FAST_TRAVEL.arrivalClear;
    this.teleport(spot.x, spot.z, spot.heading);
    return true;
  }

  /** Zustand der Karte (Spielstand laden): entdeckte Inseln und Zonen; Start-Karten (Ankerglück, Ring 1) sind immer dabei */
  setChart(islands: readonly string[], zones: readonly ChartZone[]) {
    const ids = new Set(this.islandDefs.map((d) => d.id));
    this.discovered = new Set(islands.filter((id) => ids.has(id)));
    seedStartCharts(this.islandDefs, this.discovered);
    this.discovered.add('ankerglueck');
    this.chartZones = zones.map((z) => ({ ...z }));
  }

  /** Zurück zum Heimatplatz vor dem Steg von Ankerglück (siehe HOME_SPAWN) */
  teleportHome() {
    this.teleport(HOME_SPAWN.x, HOME_SPAWN.z, HOME_SPAWN.heading);
  }

  // ---------- 4.7A: Gewitter-Prolog, private Instanz „Ankerglück“, geteilte Welt ----------

  /** Gewitter-Prolog (nur zwischen „Neues Spiel“ und dem Erwachen am Strand) */
  private prologue: PrologueLive | null = null;
  /** der Prolog führt Regie: Figur und Kamera folgen ihm (nur auf dem Deck frei) */
  private prologueHold = false;
  /** Was die Instanz gerade erlaubt (Game setzt es aus `progress.instance`): offener Verkehr, Mitspieler, Leine um Ankerglück */
  private gates: WorldGates = { traffic: true, presence: true, leash: false, stage: false };
  /** andere Kapitäne der geteilten Welt (bis zum Netz in Phase 4.8 lokale Stellvertreter) */
  private presence: SharedPresence | null = null;
  private leashMsgT = 0;
  /** die Schaluppe ist in der Einführung noch nicht übergeben: unsichtbar am Heimatplatz geparkt */
  private stowed = false;

  /**
   * 4.7D: Prolog starten (Neues Spiel): die 7-Szenen-Kino-Inszenierung. Erst bereitet der Pre-Warm-Ladescreen alles vor (Grünmarkt, die
   * Schwarze Krone, Schwarzbart, die Admirals-Flotte, Texturen, Programme, Musik), dann beginnt Szene 1 aus dem Schwarz.
   */
  startPrologue(look: CharacterLook, ui: PrologueUi, seed = 0x51a7) {
    this.prologue?.abort();
    this.prologueHold = true;
    this.prologue = new PrologueLive(this.prologueHost(ui), ui, seed);
    void this.prologue.prepare(look);
  }

  /** Prolog überspringen (Schaltfläche „Prolog überspringen“) */
  skipPrologue() { this.prologue?.skip(); }
  /** Prolog ohne Meldung abbauen (zurück ins Hauptmenü) */
  abortPrologue() { this.prologue?.abort(); this.prologue = null; this.prologueHold = false; }
  get prologueRunning(): boolean { return !!this.prologue?.active; }
  /** Der Prolog bereitet noch vor (Ladescreen) */
  get prologueLoading(): boolean { return !!this.prologue?.active && this.prologue.preparing; }
  /** 21:9-Kinobalken des Prologs (0 … 1) */
  get prologueBars(): number { return this.prologue?.active ? this.prologue.bars : 0; }
  /** Zeitmaß der Prolog-Regie (Zeitlupe in Szene 5); 1 außerhalb */
  get prologueTimeScale(): number { return this.prologue?.active ? this.prologue.timeScale : 1; }
  get prologuePhase(): string { return this.prologue?.active ? this.prologue.phase : ''; }
  /** Regie-Zustand und Zahlen (Prüfungen) */
  get prologueState() { return this.prologue?.active ? this.prologue.state : null; }
  get prologueLive(): PrologueLive | null { return this.prologue?.active ? this.prologue : null; }
  /** Pausenmenü: Regie und Musik des Prologs halten an */
  set prologuePaused(on: boolean) { this.prologue?.pause(on); }
  /** Ziel des Laufs auf dem Deck (die freie Kanone) für Kompass und Auftragspfeil; null außerhalb der Deck-Phase */
  get prologueGoal(): { x: number; z: number } | null { return this.prologue?.active ? this.prologue.goal : null; }

  private prologueHost(ui: PrologueUi): PrologueHost {
    const w = this;
    void ui;
    return {
      scene: w.scene,
      ship: () => w.ship,
      naval: () => w.naval,
      fx: () => w.cataclysmFx,
      vfx: () => w.vfx,
      env: () => w.env,
      assets: () => w.assets,
      foot: () => w.foot,
      player: () => w.player,
      deck: () => w.deckGround,
      stageShip: (x, z, heading, look) => {
        w.teleport(x, z, heading);
        w.setShip(FLAGSHIP.tier, FLAGSHIP.look, 'kugel', 1, w.playerFaction, 1);
        w.player?.setLook(look);
        w.goDeck();
        // die pechschwarzen Segel bleiben im Prolog sichtbar (die Kino-Einstellungen zeigen das ganze Schiff)
        w.setSailFade(w.ship, false);
      },
      openSea: (away, minD, dir) => w.openSeaSpot(away, minD, dir),
      setControl: (on) => { w.prologueHold = !on; },
      placeFoot: (x, z, yaw) => { if (w.foot) { w.foot.place(x, z, yaw, w.groundProxy); w.footYaw = yaw; } },
      poseFoot: (x, y, z, yaw) => w.foot?.pose(x, y, z, yaw),
      shiftFoot: (dx, dz, fresh) => w.foot?.carry(dx, dz, fresh),
      groundY: (x, z, y) => w.groundProxy.height(x, z, y),
      waterY: (x, z) => w.env.heightAt(x, z),
      impact: (n) => w.animeRig.impact(n),
      shake: (k) => w.hitShake.shake(k),
      warmAsync: (o) => w.warmAsyncHook?.(o) ?? Promise.resolve(),
      uploadTexture: (t) => w.naval?.uploadTexture(t) ?? false,
      setTrench: (ax, az, bx, bz, hw, depth) => w.env.ocean.setTrench(ax, az, bx, bz, hw, depth),
      lightCarriers: (list, on) => {
        for (const c of list) { if (on) { if (!w.fireCarriers.includes(c)) w.fireCarriers.push(c); } else swapRemove(w.fireCarriers, c); }
      },
      playerId: () => w.playerEntityId,
      prebuildHome: async () => {
        const spec = w.homeShipSpec;
        if (!spec) return;
        const cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, spec.tier))];
        // 4.9.8c-13: das Heimatschiff gleich als Gold-Master (Modell vorher laden; der Pool hält es, solange es bereitliegt)
        await w.readyOwnShip(spec.tier, w.ship.evo);
        const model = buildShip(cls, spec.look, w.ship.heroModel, w.ship.evo);
        Ship.keepSpare(Ship.modelKey(cls.id, spec.look, w.ship.heroModel, w.ship.evo), model);
        await (w.warmAsyncHook?.(model.group) ?? Promise.resolve());
        // Texturen (gemalte Segel und Rumpf) Stück für Stück hochladen
        const list: Texture[] = [];
        model.group.traverse((o) => { const m = (o as Mesh).material; if (!m) return; for (const mat of Array.isArray(m) ? m : [m]) for (const k in mat) { const v = (mat as unknown as Record<string, unknown>)[k] as Texture | null; if (v && (v as Texture).isTexture && (v as Texture).image && !list.includes(v)) list.push(v); } });
        for (const t of list) { if (w.texHook?.upload(t)) await new Promise<void>((r) => requestAnimationFrame(() => r())); }
      },
      // erst nach dem laufenden Bild melden: das Spiel baut dann Strand, Schiff und Einführung auf (nie mitten im Weltschritt)
      finished: (skipped) => { w.prologueHold = false; queueMicrotask(() => ui.finished(skipped)); },
    };
  }

  /**
   * Freie See für die Prolog-Bühnen: keine Insel im Aufbau-Umkreis (es entsteht nichts nebenbei), immer derselbe Ort; `away` = mindestens
   * `minD` m von diesem Punkt entfernt (Grünmarkt und die Sturmjagd liegen weit auseinander).
   */
  private openSeaSpot(away: { x: number; z: number } | null = null, minD = 0, dir?: number): { x: number; z: number } {
    // 4.7D.1: bevorzugte Richtung (Prolog: die Schwarze Krone liegt hinter Grünmarkt) – fächerförmig um sie herum, dann wie bisher
    // Vorrang hat die Richtung: erst weiter hinaus, dann erst seitlich ausweichen (kleinster Winkelfehler)
    if (away && dir !== undefined && Number.isFinite(dir)) {
      for (let k = 0; k < 37; k++) {
        const a = dir + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.05;
        for (let r = Math.max(minD, 1); r <= minD + 6000; r += 300) {
          const x = away.x + Math.sin(a) * r, z = away.z + Math.cos(a) * r;
          if (Math.hypot(x, z) < 14000 && !this.ground.islandAt(x, z, 1250)) return { x, z };
        }
      }
    }
    for (let r = 2600; r < 9000; r += 450) {
      for (let i = 0; i < 16; i++) {
        const a = 0.4 + (i / 16) * Math.PI * 2;
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        if (away && Math.hypot(x - away.x, z - away.z) < minD) continue;
        if (!this.ground.islandAt(x, z, 1250)) return { x, z };
      }
    }
    return { x: HOME_SPAWN.x + (away ? minD : 0), z: HOME_SPAWN.z - 2400 };
  }

  /** Instanz-Regeln anwenden (nach dem Laden und bei jedem Übergang Prolog → Einführung → geteilte Welt) */
  setGates(g: WorldGates) {
    this.gates = { ...g };
    if (this.naval) this.naval.quiet = !g.traffic;
    if (!g.presence) { this.presence?.dispose(); this.presence = null; }
  }
  get worldGates(): Readonly<WorldGates> { return this.gates; }
  /** Mitspieler in Sicht (Prüfungen) */
  get presenceCounts() { return this.presence?.counts() ?? { town: 0, sea: 0, pending: 0 }; }

  /**
   * Einführung: Ankerglück braucht dich – 4.7C ohne unsichtbare Wand: wer die Bucht verlässt, bekommt nur eine Erinnerung (die See ist frei,
   * aber in der privaten Instanz noch leer: kein Verkehr, keine Ereignisse).
   */
  private keepOnLeash(dt: number) {
    this.leashMsgT -= dt;
    const home = this.ground.islands[0], s = this.ship;
    if (Math.hypot(s.x - home.x, s.z - home.z) <= TUTORIAL.leash || this.leashMsgT > 0) return;
    this.leashMsgT = 20;
    this.onMessage('Die offene See ruft – doch Ankerglück braucht dich noch. Die Bernsteinsee füllt sich erst nach der Einführung mit Leben.');
  }

  private presenceHost(): PresenceHost {
    const w = this;
    return {
      home: () => w.homeIsland,
      playerDist: () => { const h = w.ground.islands[0], p = w.playerPos; return Math.hypot(p.x - h.x, p.z - h.z) - h.r; },
      addTownCaptain: (c) => {
        if (!w.assets || !w.townLife) return null;
        // 4.9.8b: Kapitäne der geteilten Welt stehen ruhig an einem Knoten des Wegenetzes (fest aus ihrer Kennung), ohne Gesten
        let hsh = 2166136261;
        for (let i = 0; i < c.id.length; i++) hsh = Math.imul(hsh ^ c.id.charCodeAt(i), 16777619);
        const life = w.townLife, nav = life.nav, k = (hsh >>> 0) % nav.n;
        const n = new TownFolk(w.assets, randomLook(seeded(hsh >>> 0), 'pirat'), w.ground, 'pirat', hsh >>> 0, w.outlineNpcs, 1.1, true);
        const x = life.ox + nav.x[k], z = life.oz + nav.z[k], yaw = ((hsh >>> 8) % 628) / 100;
        n.station = { x, z, yaw };
        n.tgt.x = x; n.tgt.z = z; n.tgt.yaw = yaw; n.tgt.act = 'stand';
        n.placeAt(x, z, yaw);
        n.townDef = { id: c.id, name: c.name, role: 'buerger', title: c.title, x: x - life.ox, z: z - life.oz, yaw, greet: c.greet };
        w.scene.add(n.char.holder);
        w.npcs.push(n);
        w.captains.push(n);
        w.warmHook?.(n.char.holder);
        return n;
      },
      removeTownCaptain: (h) => {
        const n = h as TownFolk;
        const i = w.npcs.indexOf(n);
        if (i >= 0) w.npcs.splice(i, 1);
        const j = w.captains.indexOf(n);
        if (j >= 0) w.captains.splice(j, 1);
        if (w.talkNpc === n) w.talkNpc = null;
        n.dispose();
      },
      queueShip: (c, x, z, heading, look, pts, done) => w.naval?.queuePeer(x, z, heading, c.tier, look, c.name, pts, (e) => done(e)),
      shipLive: (sh) => !!w.naval?.enemies.includes(sh as EnemyShip) && (sh as EnemyShip).ship.alive,
      removeShip: (sh) => { const e = sh as EnemyShip; if (w.naval?.enemies.includes(e)) w.naval.removeEventShip(e); },
    };
  }

  // ---------- 4.8A: MMO-Mitspieler, Gruppen, Mitfahrt an Deck ----------

  /** Mitspieler der MMO-Schicht (Figuren aus dem Pool, Schiffe, Mitfahrer) – null ohne Verbindung */
  mmoLive: MmoLive | null = null;
  /** Haltung zu einem Team (setzt das Spiel aus der Welt-KI: `FactionWarEngine.partyStance`) */
  mmoStance: ((team: string) => PartyStance) | null = null;
  /** Heilung der Spielfigur mit Radius (Priester, Lebensstrom): das Spiel reicht sie an Gruppe und Verbündete weiter */
  onPartyHeal: ((x: number, z: number, r: number, k: number) => void) | null = null;
  /** Treffer auf ein Mitspieler-Schiff (Spieler gegen Spieler, der Shard prüft) */
  onPeerHit: ((id: string, dmg: number, land: boolean) => void) | null = null;
  /** Taste „Zurück an Bord deines Schiffs“ während einer Mitfahrt */
  onRideEnd: (() => void) | null = null;
  private rideE: EnemyShip | null = null;
  private readonly rideLast = { x: 0, z: 0, heading: 0 };
  private readonly rideTmp = { x: 0, z: 0 };
  private readonly rideW = { x: 0, y: 0, z: 0 };

  /** 4.9: Ringe und Schild-Ansichten der Gruppenmitglieder (nur mit MMO-Verbindung) */
  partyMarks: PartyMarkers | null = null;
  /** 4.9: geteilte Gegner und Kampf-Übertragung (nur mit MMO-Verbindung) */
  sharedEnts: SharedEntities | null = null;
  private remoteFx: RemoteActionFx | null = null;
  /** 4.9: ein geteilter Gegner trifft das eigene Schiff; Abschuss eines geteilten Gegners mit Gutschrift (setzt das Spiel) */
  onEntHitMe: ((name: string, dmg: number, pen: number) => void) | null = null;
  onSharedKill: ((k: EntKillNet, owner: boolean) => void) | null = null;

  /** MMO-Client anschließen (geteilte Welt): ersetzt die Stellvertreter aus 4.7A */
  attachMmo(client: MmoClient) {
    this.detachMmo();
    this.presence?.dispose(); this.presence = null;
    this.mmoLive = new MmoLive(this.mmoLiveHost(), client);
    this.remoteFx = new RemoteActionFx(this.cataclysm.vfx, this.cataclysm.kino);
    // 4.93B-1: Sichtkontakt (CombatActionBroadcast) zu einem Säbel-Mitspieler lädt das Säbel-Kit
    this.remoteFx.onSabre = () => this.wantSabreKit('mmo:saebel');
    this.sharedEnts = new SharedEntities({
      naval: () => this.naval,
      client: () => this.mmoLive?.client ?? null,
      // 4.92: auch in einer gemeinsamen Belagerung (Bereich = Raid-Instanz der Gruppe); eine Belagerung allein bleibt ungeteilt
      active: () => this.gates.presence && (!this.raid || this.netScope !== '') && !this.prologue && !this.title.active,
      scope: () => this.netScope,
      shipDenied: (e) => { if (e.guardId?.startsWith('kaiser:')) this.kaiserLive?.guardSunkElsewhere(e.guardId); },
      beast: () => (this.raid ? null : this.seaEvents ?? null),
      raidStructure: (id, frac) => this.raid?.applyRemoteStructure(id, frac),
      ownShip: () => this.ship,
      me: (o) => { const p = this.playerPos; o.x = p.x; o.z = p.z; },
      peerShip: (id) => { const e = this.mmoLive?.shipOf(id); return e && e.ship.alive ? e.ship : null; },
      peerAt: (id, out) => {
        const live = this.mmoLive;
        if (!live) return false;
        const ch = live.rigOf(id);
        if (ch && ch.holder.visible) { const p = ch.holder.position; out.x = p.x; out.y = p.y; out.z = p.z; out.yaw = ch.holder.rotation.y; return true; }
        const e = live.shipOf(id);
        if (e) { const s = e.ship; out.x = s.x; out.y = s.model.group.position.y + s.model.deckY; out.z = s.z; out.yaw = s.heading; return true; }
        return false;
      },
      playAct: (a, x, y, z, yaw, from) => this.remoteFx?.play(a, x, y, z, yaw, from),
      hitMe: (name, dmg, pen) => this.onEntHitMe?.(name, dmg, pen),
      kill: (k, owner) => this.onSharedKill?.(k, owner),
      // 4.91: Landgegner – nur an Land (nicht beim Entern eines fremden Decks, nicht an Bord)
      combat: () => this.combat,
      foesShared: () => this.mode === 'foot' && !this.ownDeck && !this.boarding,
      spawnFoe: (ce) => this.spawnMirrorFoe(ce),
      foeHitMe: (name, dmg, x, z) => this.foeStrikeMe(name, dmg, x, z),
      foeDenied: (e, wait) => this.foeDeniedHere(e, wait),
      lookOf: (l) => {
        const base = l.power && l.power in FACTIONS ? factionShipLook(l.power as FactionId) : DEFAULT_SHIP_LOOK('pirat');
        return {
          ...base, hull: l.hull, stripe: l.stripe, sail: l.sail, flag: (l.flag in FLAGS ? l.flag : base.flag) as FlagId, flagColor: l.flagColor,
          figurehead: l.figurehead as typeof base.figurehead, power: l.power && l.power in FACTIONS ? (l.power as FactionId) : undefined,
        };
      },
    });
    this.partyMarks = new PartyMarkers({
      live: () => this.mmoLive,
      waterY: (x, z) => this.env.heightAt(x, z),
      camPos: (out) => { const p = this.camera.position; out.x = p.x; out.y = p.y; out.z = p.z; },
    });
  }

  // ---------- 4.9: Kräfte am Steuerrad (Regeln in data/seaArts.ts) ----------

  /** Abklingzeiten am Steuer (Formen 1 – 10, Geistes-Faji 1 – 4) in Spielzeit */
  readonly helmCd = new Float32Array(10);
  readonly helmGeistCd = new Float32Array(4);
  private readonly helmAround: EnemyShip[] = [];
  private readonly helmCol = new Color();
  private readonly helmAcc = new Color();
  private readonly helmInk = new Color();
  private readonly helmWhite = new Color(2.4, 2.4, 2.6);
  /** Zähler für Prüfungen */
  readonly helmStats = { arts: 0, geist: 0, ults: 0, hits: 0, locked: 0, far: 0, anchored: 0 };

  /** 4.9: Form bzw. Geistes-Faji am Steuer auslösen (Klick in der Kampfleiste, Prüfungen) */
  helmArt(slot: number): boolean { return !!this.naval && this.mode === 'sail' && this.castHelmArt(slot, this.naval, this.ship); }
  helmGeist(slot: number): boolean { return !!this.naval && this.mode === 'sail' && this.castHelmGeist(slot, this.naval, this.ship); }

  /** Am Steuer liegen Formen auf 1 – 5 (die Güter auf denselben Tasten ruhen dann wie zu Fuß) */
  get helmArtsReady(): boolean { return !!this.foot && this.foot.fighter.formsOpen > 0; }

  /** Abklingzeiten herunterzählen (je Logikschritt, auch zu Fuß) */
  private tickHelmCd(dt: number) {
    for (let i = 0; i < 10; i++) if (this.helmCd[i] > 0) this.helmCd[i] = Math.max(0, this.helmCd[i] - dt);
    for (let i = 0; i < 4; i++) if (this.helmGeistCd[i] > 0) this.helmGeistCd[i] = Math.max(0, this.helmGeistCd[i] - dt);
  }

  private helmPowers(input: Input, nav: NavalSystem, s: Ship) {
    const foot = this.foot;
    if (!foot) return;
    for (let i = 0; i < 10; i++) if (input.pressed(ART_ACTIONS[i])) this.castHelmArt(i + 1, nav, s);
    for (let k = 0; k < 4; k++) if (input.pressed(HELM_GEIST_ACTIONS[k])) this.castHelmGeist(k + 1, nav, s);
    if (input.pressed('awaken')) this.helmUltimate();
  }

  /** Farben des eigenen Stils (Kern leuchtend, Akzent, Tusche) */
  private helmColors(style: string) {
    const st = ACTION_STYLES[style as keyof typeof ACTION_STYLES];
    this.helmCol.set(st?.color ?? '#9fe8ff').multiplyScalar(1.8);
    this.helmAcc.set(st?.accent ?? '#ffffff').multiplyScalar(1.4);
    this.cataclysm.vfx.inkOf(this.helmCol, this.helmInk);
  }

  /**
   * Form am Steuer: See-Projektion der Familie zum angewählten bzw. nächsten Schiff – Faust: Druckwellen-Faust über das Wasser, Klinge:
   * Fernschnitt-Welle, Faji: Element-Geschoss, Priester: Lichtlanze und Heilung des eigenen Schiffs. Schaden beim Eintreffen.
   */
  castHelmArt(slot: number, nav: NavalSystem, s: Ship): boolean {
    const foot = this.foot;
    if (!foot || !s.alive) return false;
    const f = foot.fighter, eng = foot.engine, st = eng.style;
    if (slot > f.formsOpen) { this.helmStats.locked++; this.onMessage(`Form ${slot} ist im Klassenbaum noch nicht freigeschaltet.`); return false; }
    if (this.helmCd[slot - 1] > 0) return false;
    const sk = st.skills[slot - 1];
    if (!sk) return false;
    // 4.91: Ziel = angewähltes Schiff (Tab/Klick) bis 650 m, sonst das nächste voraus; ein angewähltes Ziel außer Reichweite kostet nichts
    const t = nav.pickArtTarget(SEA_ART.range, SEA_ART.cone);
    if (!t && nav.lockFar > 0) { this.helmStats.far++; this.onMessage(`Ziel außer Reichweite: ${fmtDist(nav.lockFar)} – Kräfte am Steuer reichen ${fmtDist(SEA_ART.range)}.`); return false; }
    this.helmCd[slot - 1] = seaArtCd(sk.cd);
    s.noteAttack();
    this.helmStats.arts++;
    // 4.93A: ausgebaute Klassen wirken ihre Formen über die Kino-Endgame-Regie (kein Einheits-Druckring, kein Spiegel der Land-Treffer)
    const ktl = formTimeline(f.style, slot);
    if (ktl) return this.kinoHelmForm(ktl, sk, nav, s, t, slot);
    const fam = seaFamily(f.style), el = sk.vfx || st.element;
    const sy = s.model.group.position.y + s.model.deckY;
    const near = fam === 'faust' || fam === 'klinge';
    const dist0 = t ? Math.hypot(t.ship.x - s.x, t.ship.z - s.z) : 140;
    // Vorhalt: wohin fährt das Ziel während der Flugzeit? (zielgenau auch auf 650 m)
    const lead = t ? helmTravel(dist0) : 0;
    const tx = t ? t.ship.x + Math.sin(t.ship.heading) * t.ship.speed * lead : s.x + Math.sin(s.heading) * 140;
    const tz = t ? t.ship.z + Math.cos(t.ship.heading) * t.ship.speed * lead : s.z + Math.cos(s.heading) * 140;
    const yaw = Math.atan2(tx - s.x, tz - s.z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const ox = s.x + (near ? dx * s.cls.L * 0.45 : 0), oz = s.z + (near ? dz * s.cls.L * 0.45 : 0), oy = sy + (near ? 1.2 : 2.6);
    const ty = t ? t.ship.model.group.position.y + t.ship.model.deckY * 0.6 : this.env.heightAt(tx, tz);
    const dist = Math.hypot(tx - ox, tz - oz), travel = helmTravel(dist);
    const k = 0.8 + slot * 0.06;
    this.helmColors(f.style);
    const v = this.cataclysm.vfx, col = this.helmCol, acc = this.helmAcc, ink = this.helmInk;
    // 4.91 Akt 1: Aufladung am Steuer – Energiesäule, Aura-Wirbel, dunkler Himmel, die Kamera rückt heran
    const cc = formCinema(slot);
    this.cataclysm.formCharge(cc, s.x - Math.sin(s.heading) * s.cls.L * 0.3, sy, s.z - Math.cos(s.heading) * s.cls.L * 0.3, st.color, st.accent, 1.6, st.element);
    this.formStats.sea++;
    if (fam === 'faust') {
      v.pressureRing(ox, oy, oz, yaw, true, 2.4 * k, acc, 0.3);
      v.machCone(ox, oy, oz, dx, 0, dz, Math.min(60, dist), 3 * k, col, 0.22);
      for (let i = 1; i <= 6; i++) { const d = (i / 6) * dist; v.burst('drop', ox + dx * d, this.env.heightAt(ox + dx * d, oz + dz * d) + 0.2, oz + dz * d, 6, 5, FOAM_COL, { up: 6, size: 0.45, delay: (d / dist) * travel }); }
    } else if (fam === 'klinge') {
      v.slash(ox, oy, oz, yaw, 0, 0, 3.2 * k, col, ink, { life: travel + 0.22, vx: dx * SEA_ART.speed, vz: dz * SEA_ART.speed, sparks: 6, k });
      v.slash(ox, oy + 0.3, oz, yaw, -1.1, 0, 2.6 * k, this.helmWhite, ink, { life: travel + 0.18, vx: dx * SEA_ART.speed, vz: dz * SEA_ART.speed, sparks: 0, k: 0.8 });
      for (let i = 1; i <= 5; i++) { const d = (i / 5) * dist; v.burst('drop', ox + dx * d, this.env.heightAt(ox + dx * d, oz + dz * d) + 0.1, oz + dz * d, 5, 4, FOAM_COL, { up: 4, size: 0.4, delay: (d / dist) * travel }); }
    } else {
      // Faji und Priester: Energie-Ader in drei Schichten (Kern, Akzent, weißer Faden) vom Steuer zum Ziel
      v.bolt(ox, oy, oz, tx, ty + 1, tz, col, 0.55 * k, travel + 0.2, { depth: 4, branches: 2, jitter: 0.06 });
      v.bolt(ox, oy, oz, tx, ty + 1, tz, fam === 'priester' ? this.helmWhite : acc, 0.22 * k, travel + 0.14, { depth: 3, branches: 0, jitter: 0.03 });
      if (fam === 'priester') {
        s.hull = Math.min(s.maxHull, s.hull + s.maxHull * SEA_ART.healK * slot);
        v.spiral(s.x, sy, s.z, s.cls.W * 0.5, 4, HEAL_COL, 0.9, 3, 5);
      }
    }
    audio.play(elementVoice(f.style, el, slot), 0.8, { x: s.x, y: sy, z: s.z });
    const layer = formVoiceLayer(slot);
    if (layer) audio.play(layer, 0.5, { x: s.x, y: sy, z: s.z });
    this.sharedEnts?.sendAct('art', s.x, sy, s.z, yaw, f.style, el, slot, tx, ty, tz, true, 0, true);
    // 4.92: Geschoss-Formen zeigen ihre Mündung (Kern-Glut, Rauchkranz, Funkengarbe) am eigenen Schiff – wie zu Fuß, im Maßstab des Meeres
    this.helmFormMirror(sk, st.id, el, ox, oy - 1.3, oz, yaw, true);
    const dmg = seaArtDamage(this.combat?.atk ?? 14, nav.playerLevel, slot);
    nav.schedule(travel, () => {
      // 4.91 Akt 2 + 3 am Ziel: Hit-Stop, Impact-Bilder, Druckwellen, Gischt-Risse im Wasser, Element-Eruption, Nachbeben
      const hx = t && t.ship.alive ? t.ship.x : tx, hz = t && t.ship.alive ? t.ship.z : tz;
      // 4.92: dieselbe Form wie zu Fuß – ihre echten Treffer (Klingenwelle, Eruption, Sichel, Wirbel, Meteor-Krater, Heilwelle) am Ziel
      this.helmFormMirror(sk, st.id, el, hx, this.env.heightAt(hx, hz), hz, yaw, false);
      this.cataclysm.formImpact(cc, hx, ty, hz, yaw, st.color, st.accent, el, SEA_CINE_SCALE);
      v.burst(el === 'eis' ? 'ice' : el === 'feuer' || el === 'sonne' ? 'ember' : 'spark', hx, ty + 1, hz, 16, 8 * k, acc, { up: 5, life: 0.8 });
      if (t && t.ship.alive && t.ship.sinking <= 0) { nav.artHit(t, dmg); this.helmStats.hits++; }
    });
    return true;
  }

  /** 4.92: Stellvertreter der Figur für die Formen am Steuer und eine vorab angelegte, maßstäblich vergrößerte Kopie je Treffer */
  private readonly helmProxy = createFighter('steuer-form', 'saebel');
  /** eigener Stellvertreter der Geistes-Faji (die Willens-Aura folgt ihm, die Formen verschieben ihren) */
  private readonly helmGeistProxy = createFighter('steuer-geist', 'saebel');
  private readonly helmHitCopy = {} as ActionHit;

  /**
   * 4.92: Form am Steuer = dieselbe Form wie zu Fuß. Ihre echten Treffer laufen über `CataclysmDirector.swingFx` (dieselbe Regie wie an Land,
   * im Maßstab des Meeres `SEA_CINE_SCALE`): `muzzle` = beim Abfeuern die Mündung der Geschoss-Treffer am eigenen Schiff, sonst am Ziel die
   * Treffer ohne Geschoss – Klingenwellen laufen eine Länge vor dem Schiff an und durch es hindurch, Kreise und Bögen umschließen es.
   */
  private helmFormMirror(sk: ActionSkill, style: ActionStyleId, el: string, x: number, y: number, z: number, yaw: number, muzzle: boolean) {
    const p = this.helmProxy, h = this.helmHitCopy, K = SEA_CINE_SCALE;
    const st = ACTION_STYLES[style];
    let n = 0;
    for (const src of sk.hits) {
      if (!!src.projectile !== muzzle) continue;
      Object.assign(h, src);
      h.range = src.range * K; h.width = src.width * K; h.offset = 0;
      const back = src.shape === 'line' ? h.range * 0.6 : 0;
      p.x = x - Math.sin(yaw) * back; p.y = y; p.z = z - Math.cos(yaw) * back; p.yaw = yaw; p.style = style;
      this.cataclysm.swingFx(h, p, sk.color || st.color, sk.vfx || el, !!sk.meteor, !!sk.heal);
      n++;
    }
    if (n) this.cataclysm.stats.helmMirrors++;
  }

  /** Geistes-Faji am Steuer: Willensdruck (Feinde stellen das Feuer ein, Geschütze sofort geladen), Heilung, Donnerlanze, Beben */
  castHelmGeist(slot: number, nav: NavalSystem, s: Ship): boolean {
    const foot = this.foot;
    const g = SEA_GEIST[slot - 1];
    if (!foot || !g || !s.alive || this.helmGeistCd[slot - 1] > 0) return false;
    // 4.91: die Donnerlanze trifft das angewählte Schiff bis 650 m – ein angewähltes Ziel außer Reichweite kostet nichts
    const lance = g.effect === 'thunder' ? nav.pickArtTarget(g.range, SEA_ART.cone) : null;
    if (g.effect === 'thunder' && !lance && nav.lockFar > 0) { this.helmStats.far++; this.onMessage(`Ziel außer Reichweite: ${fmtDist(nav.lockFar)} – Kräfte am Steuer reichen ${fmtDist(g.range)}.`); return false; }
    this.helmGeistCd[slot - 1] = g.cd;
    // Lebensstrom-Fokus heilt nur – kein Angriff, keine Sperre der Feld-Reparatur
    if (g.effect !== 'heal') s.noteAttack();
    this.helmStats.geist++;
    const f = foot.fighter;
    this.helmColors(f.style);
    const v = this.cataclysm.vfx, col = this.helmCol, acc = this.helmAcc;
    const sy = s.model.group.position.y + s.model.deckY, at = { x: s.x, y: sy, z: s.z };
    let tx = s.x + Math.sin(s.heading) * 40, tz = s.z + Math.cos(s.heading) * 40;
    const dmg = seaGeistDamage(this.combat?.atk ?? 14, nav.playerLevel, g.effect);
    // 4.91 Akt 1 am Steuer (Aufladung); Akt 2 + 3 am Schiff (Wille, Heilung, Beben) bzw. am Ziel der Donnerlanze
    const gc = geistCinema(slot), gcol = slot === 2 ? '#3AE89A' : slot === 3 ? '#9A6AFF' : '#FFD27A';
    const st = ACTION_STYLES[f.style];
    this.cataclysm.formCharge(gc, s.x - Math.sin(s.heading) * s.cls.L * 0.3, sy, s.z - Math.cos(s.heading) * s.cls.L * 0.3, gcol, st.accent, 1.6, slot === 2 ? 'sonne' : slot === 4 ? 'koenig' : st.element);
    if (g.effect !== 'thunder') this.cataclysm.formImpact(gc, s.x, sy, s.z, s.heading, gcol, slot === 2 ? '#FFE9A8' : st.accent, slot === 2 ? 'sonne' : slot === 4 ? 'koenig' : st.element, g.effect === 'quake' ? 2 : 1.6);
    // 4.92: dieselbe Geistes-Regie wie zu Fuß (Willens-Korona, Lebensstrom, Erwachter Donner, Königsdruck-Kuppel) – am Schiff bzw. am Ziel der
    // Donnerlanze, im Maßstab des Meeres
    const gp = this.helmGeistProxy;
    gp.x = s.x; gp.y = sy; gp.z = s.z; gp.yaw = s.heading; gp.style = f.style;
    if (g.effect !== 'thunder') { this.cataclysm.geistFx(slot, gp, slot === 4 ? g.range * 0.5 : slot === 3 ? 6 * SEA_CINE_SCALE : 0); this.cataclysm.stats.helmMirrors++; }
    this.formStats.sea++;
    switch (g.effect) {
      case 'will': {
        for (const e of nav.harmableAround(s.x, s.z, g.range, this.helmAround)) e.ship.ceasefire = Math.max(e.ship.ceasefire, 3);
        s.reloadL = 0; s.reloadR = 0;
        v.corona(s.x, sy + 2, s.z, s.heading, s.cls.L * 0.45, col, acc, 0.8);
        v.auraSwirl(s.x, sy, s.z, col, acc, 1.6, 0.6);
        v.pressureRing(s.x, sy + 0.5, s.z, 0, false, g.range * 0.5, col, 0.7);
        audio.play('cutin', 0.8, at);
        break;
      }
      case 'heal': {
        s.repair(0.14);
        v.spiral(s.x, sy, s.z, s.cls.W * 0.6, 5, HEAL_COL, 1.1, 3, 5);
        v.burst('spark', s.x, sy + 1.5, s.z, 24, 3, HEAL_COL, { up: 3, life: 1, grav: -1 });
        audio.play('choirBell', 0.8, at);
        break;
      }
      case 'thunder': {
        const t = lance;
        if (t) { tx = t.ship.x; tz = t.ship.z; }
        const wy = this.env.heightAt(tx, tz);
        const tp = this.helmProxy;
        tp.x = tx; tp.y = wy; tp.z = tz; tp.yaw = s.heading; tp.style = f.style;
        this.cataclysm.geistFx(3, tp, 6 * SEA_CINE_SCALE);
        this.cataclysm.stats.helmMirrors++;
        this.cataclysm.formImpact(gc, tx, wy, tz, s.heading, gcol, st.accent, 'blitz', SEA_CINE_SCALE);
        v.bolt(tx, wy + 44, tz, tx, wy + 2, tz, this.helmWhite, 0.9, 0.35, { depth: 5, branches: 3, jitter: 0.12 });
        v.bolt(tx + 2, wy + 40, tz - 1, tx, wy + 2, tz, col, 0.5, 0.3, { depth: 4, branches: 2, jitter: 0.1 });
        v.surfaceHit(tx, wy, tz, 6, col, 1.6);
        audio.play('thunderClap', 1, { x: tx, y: wy, z: tz });
        if (t) { nav.artHit(t, dmg); this.helmStats.hits++; }
        break;
      }
      case 'quake': {
        const wy = this.env.heightAt(s.x, s.z);
        for (let r = 1; r <= 3; r++) v.pressureRing(s.x, wy + 0.4, s.z, 0, false, g.range * (0.35 + r * 0.22), r === 2 ? this.helmWhite : col, 0.5 + r * 0.12);
        v.surfaceHit(s.x, wy, s.z, 10, col, 1.8);
        for (const e of nav.harmableAround(s.x, s.z, g.range, this.helmAround)) { nav.artHit(e, dmg); e.ship.frozen = Math.max(e.ship.frozen, 1.2); this.helmStats.hits++; }
        audio.play('fistQuake', 1, at);
        this.shake = Math.max(this.shake, 0.9);
        break;
      }
    }
    this.sharedEnts?.sendAct('geist', s.x, sy, s.z, s.heading, f.style, ACTION_STYLES[f.style].element, slot, tx, sy, tz, true, 0, true);
    return true;
  }

  /** Ultimate am Steuer: volle Willenskraft – der Kapitän geht an Deck und entfesselt Erwachen bzw. Ultimate über dem Meer (Kino-Regie) */
  helmUltimate(): boolean {
    const foot = this.foot;
    if (!foot) return false;
    const f = foot.fighter;
    if (!(f.will >= WILL.max || f.awakenT > 0)) { this.onMessage('Die Willenskraft ist noch nicht voll – das Ultimate braucht sie ganz.'); return false; }
    if (f.awakenT > 0 && !f.ultReady && f.will < WILL.max) { this.onMessage('Das Ultimate dieses Erwachens ist schon entfesselt.'); return false; }
    // 4.91: Ziel = angewähltes Schiff (Tab/Klick) bis 650 m, sonst das nächste voraus – dort entsteht das Ultimate (Flächen-Ultimates über der
    // feindlichen Flotte); ein angewähltes Ziel außer Reichweite kostet nichts
    const nav = this.naval;
    const t = nav ? nav.pickArtTarget(SEA_ULT.range, SEA_ART.cone) : null;
    if (!t && nav && nav.lockFar > 0) { this.helmStats.far++; this.onMessage(`Ziel außer Reichweite: ${fmtDist(nav.lockFar)} – das Ultimate am Steuer reicht ${fmtDist(SEA_ULT.range)}.`); return false; }
    const fromHelm = this.mode === 'sail';
    if (fromHelm) this.goDeck();
    this.helmUlt.target = t; this.helmUlt.back = fromHelm; this.helmUlt.wait = 0; this.helmUlt.live = true;
    // 4.93A: ein Wirken vom Steuerrad trifft nur Schiffe – die Treffer der Engine auf Gegner zu Fuß ruhen, bis der Kapitän wieder am Ruder steht
    foot.helmCast = true;
    // der Kapitän entfesselt es von der Bugreling aus
    if (fromHelm && this.deckGround) {
      const s = this.ship, bx = s.x + Math.sin(s.heading) * s.cls.L * 0.36, bz = s.z + Math.cos(s.heading) * s.cls.L * 0.36;
      const c = this.deckGround.constrain(bx, bz, 0.4, foot.y + 1);
      if (Number.isFinite(c.x) && Math.hypot(c.x - s.x, c.z - s.z) > s.cls.L * 0.15) foot.place(c.x, c.z, t ? Math.atan2(t.ship.x - c.x, t.ship.z - c.z) : s.heading, this.deckGround);
    }
    // ohne Erwachen: erst Erwachen, kurz darauf das Ultimate selbst (am Steuer genügt ein Druck auf V)
    this.helmUlt.chainU = f.awakenT > 0 && f.ultReady ? 0 : 0.35;
    // die Figur dreht sich an Deck zum Ziel (Kino-Regie und Wirkung schauen dorthin)
    if (t) foot.face(Math.atan2(t.ship.x - f.x, t.ship.z - f.z));
    // V gilt als gedrückt: im nächsten Schritt an Deck Erwachen bzw. Ultimate (wie an Land, mit allen 15 Choreografien)
    f.bufU = f.clock;
    this.helmStats.ults++;
    this.ship.noteAttack();
    return true;
  }

  /** 4.91: laufendes Ultimate vom Steuer (Ziel, danach zurück ans Ruder) */
  private readonly helmUlt = { target: null as EnemyShip | null, back: false, wait: 0, live: false, chainU: 0 };
  private readonly fleetPt = { x: 0, z: 0 };

  /**
   * 4.91: Wirkungsort eines Ultimates auf See – das angewählte bzw. vom Steuer gewählte Ziel bis 650 m (`seaUltAnchor`); null = die Wirkung
   * entsteht wie an Land vor der Figur.
   */
  private seaUltAnchorFor(spec: UltimateSpec, f: FighterState) {
    const nav = this.naval;
    if (!nav) return null;
    let t = this.helmUlt.live ? this.helmUlt.target : null;
    // an Deck ohne Steuer: nur ein angewähltes Schiff (Tab/Klick) verlegt die Wirkung
    if (!t && (this.ownDeck || this.mode === 'sail')) t = nav.aimTarget;
    if (!t || !t.ship.alive || t.ship.sinking > 0 || !nav.playerMayHarm(t)) return null;
    nav.fleetCenter(t, SEA_ULT.fleetR, this.fleetPt);
    const a = seaUltAnchor(spec.kind, spec, f.x, f.z, t.ship.x, t.ship.z, this.fleetPt.x, this.fleetPt.z);
    if (a) this.helmStats.anchored++;
    return a;
  }

  /** Nach einem Ultimate vom Steuer zurück ans Ruder (sobald die Kino-Regie ausgeklungen ist) */
  private stepHelmReturn(dt: number) {
    const h = this.helmUlt;
    if (!h.live) return;
    if (h.chainU > 0) {
      h.chainU -= dt;
      const f = this.foot?.fighter;
      if (h.chainU <= 0 && f && f.awakenT > 0 && f.ultReady) f.bufU = f.clock;
      h.wait = 0;
      return;
    }
    if (this.cine.active || this.cataclysm.active) { h.wait = 0; return; }
    h.wait += dt;
    if (h.wait < 0.7) return;
    h.live = false; h.target = null;
    if (this.foot) this.foot.helmCast = false;
    if (h.back && this.mode === 'foot' && this.ownDeck && this.foot && this.foot.hp > 0) this.toHelm();
    h.back = false;
  }

  /** 4.9: Kamerawackeln von außen (Treffer eines geteilten Gegners auf das eigene Schiff) */
  shakeCamera(k: number) { this.shake = Math.max(this.shake, k); }

  /** 4.91: Kopie eines Landgegners, den ein Mitspieler aufgestellt hat (Art, Stufe, Name, Macht); zählt nicht für „Insel befreit“ (Kennzeichen) */
  private spawnMirrorFoe(ce: { role: string; level: number; name: string; x: number; z: number; y: number; hdg: number; look: { power: string } }): Enemy | null {
    const c = this.combat;
    if (!c) return null;
    const kind = (ce.role in ENEMIES ? ce.role : 'matrose') as EnemyKind;
    const power = ce.look.power && ce.look.power in FACTIONS ? (ce.look.power as FactionId) : undefined;
    const list = c.spawnWave([kind], ce.level, power === 'marine' ? 'marine' : 'pirat', 'mmo', { x: ce.x, z: ce.z }, 0, { name: ce.name, power, calm: true });
    const e = list[0];
    if (!e) return null;
    e.y = ce.y; e.yaw = ce.hdg;
    return e;
  }

  /** 4.91: ein geteilter Landgegner (gesteuert von einem Mitspieler) trifft die eigene Figur – Parade, Ausweichen und Rüstung greifen */
  private foeStrikeMe(name: string, dmg: number, x: number, z: number) {
    const c = this.combat, f = this.foot;
    if (!c || !f || this.mode !== 'foot') return;
    let dx = f.x - x, dz = f.z - z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    c.strikePlayer(dmg, dx, dz, dmg > f.maxHp * 0.12);
    void name;
  }

  /** 4.91: dieser Gegner ist beim Shard gesperrt (Lager geräumt, Boss besiegt): abbauen, Insel ruht bis zur Wiederkehr, kein „Insel befreit“ */
  private foeDeniedHere(e: Enemy, wait: number) {
    const c = this.combat;
    if (!c) return;
    // 4.92: gemeinsame Belagerung – den Gegner hat ein Mitspieler schon besiegt: er zählt als gefallen und tritt nicht wieder an
    if (this.raid) { this.raid.foeTakenElsewhere(e); return; }
    c.removeEnemy(e);
    this.campQuiet = 3;
    this.hostilesBefore = 0;
    const isl = c.activeIsland;
    const idx = isl ? this.ground.islands.indexOf(isl) : -1;
    if (idx >= 0) {
      this.cleared.set(idx, Math.max(this.cleared.get(idx) ?? 0, this.env.clock + wait));
      const def = this.islandDefs[idx];
      if (def && this.deniedNote !== def.id) { this.deniedNote = def.id; this.onMessage(`${def.name} ist geräumt – das Lager kehrt in etwa ${Math.max(1, Math.ceil(wait / 60))} Minuten zurück.`); }
    }
  }
  /** 4.91: nach einer Sperre kurz kein „Insel befreit“ (die Lager-Gegner verschwinden, ohne besiegt worden zu sein) */
  private campQuiet = 0;
  private deniedNote = '';

  detachMmo() {
    this.endRide(false);
    this.sharedEnts?.clear();
    this.sharedEnts = null;
    this.remoteFx = null;
    this.partyMarks?.dispose();
    this.partyMarks = null;
    this.mmoLive?.dispose();
    this.mmoLive = null;
    if (this.combat) this.combat.peerCount = 0;
  }

  /** 4.8B: treffbare Mitspieler (zu Fuß, Krieg, keine Schutzzone) als Ziele der Action-Kampf-Engine – vorab angelegte Einträge */
  private syncPeerFoes() {
    const c = this.combat, live = this.mmoLive;
    if (!c) return;
    let n = 0;
    if (live && this.mode === 'foot') {
      for (const t of live.targets) {
        if (!t.harm || !t.alive || n >= c.peerFoes.length) continue;
        const p = c.peerFoes[n++];
        p.id = t.id; p.x = t.x; p.y = t.y; p.z = t.z; p.mhp = Math.max(1, t.mhp);
        const r = live.client.remotes.get(t.id);
        p.yaw = r ? r.view.yaw : 0;
      }
    }
    c.peerCount = n;
    // 4.91: Mitspieler zu Fuß in der Nähe (60 m) – Ziele der eigenen geteilten Landgegner (Hiebe, Geschosse, Warnflächen über den Shard)
    let m = 0;
    if (live && this.mode === 'foot') {
      const me = this.playerPos;
      for (const t of live.targets) {
        if (!t.alive || m >= c.remotePeers.length || Math.hypot(t.x - me.x, t.z - me.z) > 60) continue;
        const q = c.remotePeers[m++];
        q.id = t.id; q.x = t.x; q.y = t.y; q.z = t.z;
        const r = live.client.remotes.get(t.id);
        q.yaw = r ? r.view.yaw : 0;
      }
    }
    c.remotePeerN = m;
  }

  /**
   * 4.8B: Treffer eines verfeindeten Kapitäns zu Fuß (schon vom Shard geprüft und skaliert): Parade, Ausweichen und Rüstung der Spielfigur
   * greifen wie bei jedem Gegner. Richtung vom Angreifer zur Figur.
   */
  pvpStrike(fromId: string, dmg: number) {
    const c = this.combat, f = this.foot;
    if (!c || !f || this.mode !== 'foot') return;
    const r = this.mmoLive?.client.remotes.get(fromId);
    let dx = 0, dz = 1;
    if (r) { dx = f.x - r.view.x; dz = f.z - r.view.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; }
    c.strikePlayer(dmg, dx, dz, dmg >= f.maxHp * 0.08);
  }

  private mmoLiveHost(): MmoLiveHost {
    const w = this;
    return {
      scene: w.scene,
      makeRig: (i, female) => {
        if (!w.assets) return null;
        let look: CharacterLook | null = null;
        for (let k = 0; k < 32 && !look; k++) { const l = randomLook(seeded(0x6d6d1 + i * 7919 + k * 104729), 'pirat'); if ((l.gender === 'female') === female) look = l; }
        const c = new Character(w.assets, look ?? randomLook(seeded(0x6d6d1 + i), 'pirat'), w.outlineNpcs);
        c.walkVariant = 'mc:02_walk'; // 4.9.8b-Polish: Gehen des Helden (KayKit-Gänge sitzen schief auf der Hero-Figur)
        // 4.93B-1: Säbel der Mitspieler – Glanz und Klang (gedämpft nach Entfernung) beim Ziehen und Einrasten
        c.onSabreSheath = (kind, x, y, z) => { w.cataclysm.kino.bladeGlint(x, y, z, kind === 'draw'); audio.sabre(kind === 'draw' ? SABRE_SFX.draw : SABRE_SFX.sheath, 0.7, { x, y, z }); };
        c.setGround((x, z, y) => w.groundProxy.height(x, z, y));
        c.stepVol = 0.3;
        return c;
      },
      groundY: (x, z, y) => { const h = w.groundProxy.height(x, z, y); return Number.isFinite(h) ? h : y; },
      naval: () => w.naval,
      ownShip: () => w.ship,
      viewer: (o) => { const p = w.playerPos; o.x = p.x; o.z = p.z; },
      me: (o) => { const p = w.playerPos; o.x = p.x; o.z = p.z; },
      figureDist: () => w.figureDist,
      // 4.93A: laufende Kampf-Aktion eines Mitspielers (Clip, Kampfpose, Sprung auf die Bugreling) und die Glut an seinen Fäusten
      castOf: (id) => w.remoteFx?.stage.castOf(id) ?? null,
      fistGlow: (x, y, z, style, k) => w.cataclysm.kino.fistGlow(x, y, z, style, k, Math.max(0.004, (1.6 / 60) * (w.hitstop.t > 0 ? w.hitstop.scale : 1))),
      stance: (team) => w.mmoStance?.(team) ?? 'neutral',
      safeAt: (x, z) => safeZoneAt(safeZones(), x, z)?.name ?? '',
      warm: (o) => w.warmHook?.(o),
      // 4.8B: echtes Aussehen eines Kapitäns (geprüft gegen die bekannten Werte) samt sichtbarer Ausrüstung und Klassen-Waffe auf dem Rücken
      dress: (char, app, base) => {
        let look: CharacterLook = base;
        if (app) {
          look = sanitizeLook({ ...app.look }, 'pirat');
          if (app.extra.length) look.extra = app.extra.slice();
          if (app.dye.length) { const dye: Record<string, [string, string]> = {}; for (const [id, a, b] of app.dye) dye[id] = [a, b]; look.dye = dye; }
        }
        char.setLook(look);
        const style = app && (REMOTE_STYLES as readonly string[]).includes(app.style) ? (app.style as StyleId) : null;
        // 4.93B-1: Sichtkontakt zu einem Säbel-Mitspieler lädt das Säbel-Kit (Hüftscheide, Schnittbögen, Klänge)
        if (style === 'saebel') w.wantSabreKit('mmo:saebel');
        if (style) {
          // 4.9.5b: Meshy-Waffe der Spezialisierung (`app.act`, sonst Standard des Stils) auf Abruf je Pool-Figur (Bereich `hw:mmo:<n>`)
          const act = app!.act && (ACTION_STYLES as Record<string, { visual: StyleId } | undefined>)[app!.act]?.visual === style ? (app!.act as ActionStyleId) : null;
          holdHeroWeapon(mmoHolder(char), heroWeaponOf(style, act));
          const wpn = weaponsFor(style, { blade: app!.blade, glow: app!.glow, act }, true);
          char.hold('r', wpn.right);
          char.hold('l', wpn.left);
          char.sheathe(true, 0.3, false);
        } else { holdHeroWeapon(mmoHolder(char), null); char.hold('r', null); char.hold('l', null); }
        w.warmHook?.(char.holder);
      },
    };
  }

  /** Welt für die MMO-Kapitäne des lokalen Shards (Straßen von Ankerglück, freies Wasser, Orte) */
  mmoBotWorld(): BotWorld {
    const w = this;
    let pts: { x: number; z: number }[] | null = null;
    return {
      home: () => w.homeIsland,
      townPoints: () => {
        if (pts) return pts;
        const home = w.ground.islands[0];
        const list: { x: number; z: number }[] = [];
        for (const st of home?.walkways ?? []) for (let i = 0; i < st.pts.length - 1; i++) {
          const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
          list.push({ x: (ax + bx) / 2, z: (az + bz) / 2 });
        }
        // nur Punkte auf der Insel (die Straßen von Ankerglück), höchstens 24
        pts = home ? list.filter((p) => Math.hypot(p.x - home.x, p.z - home.z) < home.r * 0.85).slice(0, 24) : [];
        return pts;
      },
      constrain: (x, z, out) => { const c = w.ground.constrain(x, z); out.x = c.x; out.z = c.z; },
      seaFree: (x, z) => !w.ground.islandAt(x, z, 30),
      zoneAt: (x, z, sea) => w.mmoZone(x, z, sea),
    };
  }

  /** Ort für Gruppenfenster und Betrachten: Insel (an Land oder dicht davor), sonst das Meer der Region */
  mmoZone(x: number, z: number, sea: boolean): string {
    const isl = this.ground.islandAt(x, z, sea ? 60 : 30);
    const def = isl ? this.islandDefs[this.ground.islands.indexOf(isl)] : null;
    if (def) return def.name;
    return regionAt(x, z).name;
  }

  /** Lage der Spielfigur für den Shard (ohne Leben, Willenskraft und Ort – die ergänzt das Spiel) */
  mmoPose(out: PlayerState): PlayerState {
    const foot = this.mode === 'foot' && !!this.foot;
    out.ride = '';
    // 4.9.8c-1: Lage im Schiffsraum (Kurs relativ zum Rumpf, Deckszone) – für Mitfahrt und künftige Mehrdeck-Schiffe
    const rd = this.rider, rship = foot && rd.on && rd.deck ? (rd.deck.host as { heading: number }) : null;
    out.ryaw = rship ? wrapAngle(this.foot!.yaw - rship.heading) : 0;
    out.rzone = rship ? (rd.zone as 0 | 1 | 2 | 3) : 0;
    if (this.rideE && foot) {
      const e = this.rideE, f = this.foot!;
      out.x = f.x; out.y = f.y; out.z = f.z; out.yaw = f.yaw; out.dom = 'sea'; out.spd = 0;
      out.ride = e.peer?.mmo ?? '';
      if (rd.on && rd.deck && rd.deck.host === e.ship) { out.rx = rd.lx; out.ry = Math.max(-3.5, rd.ly); out.rz = rd.lz; }
      else {
        worldToRide(e.ship, f.x, f.z, this.rideTmp);
        out.rx = this.rideTmp.x; out.rz = this.rideTmp.z; out.ry = Math.max(-1.5, f.y - (e.ship.model.group.position.y + e.ship.model.deckY));
      }
    } else if (foot && (this.landed || !this.ownDeck)) {
      const f = this.foot!;
      out.x = f.x; out.y = f.y; out.z = f.z; out.yaw = f.yaw; out.dom = 'land'; out.spd = f.speed;
    } else {
      // am Steuer oder an Deck des eigenen Schiffs: das Schiff ist der Spieler
      const s = this.ship;
      out.x = s.x; out.y = 0; out.z = s.z; out.yaw = s.heading; out.dom = 'sea'; out.spd = Math.abs(s.speed);
    }
    out.hdg = this.ship.heading;
    out.hull = this.ship.hull; out.mhull = this.ship.maxHull;
    out.combat = this.threat >= 0.05 || this.bossNear || (this.mode === 'foot' && !!this.combat?.hostilesLeft);
    return out;
  }

  get riding(): string { return this.rideE?.peer?.mmo ?? ''; }
  get ridingShip(): EnemyShip | null { return this.rideE; }

  /** Anzeige eines Mitspieler-Schiffs im Zielfenster: Name des Kapitäns, Schiff, Klasse, Team */
  mmoPeerInfo(e: EnemyShip): { name: string; category: string; nation: string; crest: string; level: number } | null {
    const id = e.peer?.mmo, live = this.mmoLive;
    if (!id || !live) return null;
    const r = live.client.remotes.get(id);
    if (!r) return null;
    const p = r.profile;
    const f = p.team ? FACTIONS[p.team as FactionId] : null;
    return { name: p.name, category: `${e.ship.cls.n} · Kapitän${p.classLabel ? ` · ${p.classLabel}` : ''}`, nation: f ? `Team ${f.name}` : 'Ungebunden', crest: f?.color ?? '#9AA3AE', level: p.level };
  }

  /** Kann die Spielfigur gerade zum Anführer an Bord gehen? (auf See, eigenes Schiff, kein Entern, kein Raid) */
  canRide(): boolean { return !!this.player && !!this.foot && !this.rideE && !this.boarding && !this.raid && !this.docking.session && !this.prologue && (this.mode === 'sail' || this.ownDeck); }

  /** An Bord des Anführer-Schiffs gehen (der Shard hat zugestimmt): zu Fuß an Deck, Platz relativ zum Schiff; das eigene Schiff ankert */
  rideOn(e: EnemyShip, rx: number, rz: number): boolean {
    if (!this.canRide() || !this.player || !this.foot) return false;
    this.ship.throttle = 0; this.ship.speed = 0; this.ship.sailLevel = 0;
    this.rideE = e;
    this.preyDG = new DeckGround(e.ship);
    this.composite.setDecks(this.ownDeckGround(), this.preyDG);
    this.ownDeck = false;
    this.landed = false;
    this.scene.add(this.player.holder);
    const p = this.preyDG.world(rx, rz);
    this.footDist = FOOT_DIST_REF;
    this.footPitch = FOOT_CAM.pitch;
    this.foot.place(p.x, p.z, e.ship.heading, this.groundProxy);
    this.foot.onFoot = true;
    this.footYaw = e.ship.heading;
    this.setSailFade(e.ship, true);
    this.setMode('foot');
    this.deckGround = this.preyDG;
    this.rideLast.x = e.ship.x; this.rideLast.z = e.ship.z; this.rideLast.heading = e.ship.heading;
    this.onMessage('An Bord des Anführers – du fährst mit. [R] bringt dich zurück auf dein Schiff.');
    return true;
  }

  /**
   * Mitfahrt beenden: ein Beiboot bringt dich zurück ans Steuer. `alongside` = dein Schiff kommt längsseits neben das Schiff des Anführers
   * (sonst liegt es, wo du es verlassen hast).
   */
  endRide(alongside = true) {
    const e = this.rideE;
    if (!e) return;
    this.rideE = null;
    this.setSailFade(e.ship, false);
    this.preyDG = null;
    this.composite.setDecks(this.ownDeckGround(), null);
    if (alongside && this.naval?.enemies.includes(e)) {
      const s = this.ship, es = e.ship;
      for (const side of [1, -1]) {
        const off = es.cls.W * 0.5 + s.cls.W * 0.5 + 34;
        const a = es.heading + side * Math.PI / 2;
        const x = es.x + Math.sin(a) * off, z = es.z + Math.cos(a) * off;
        if (this.ground.islandAt(x, z, 25)) continue;
        s.x = x; s.z = z; s.heading = es.heading; s.speed = 0;
        s.prev = { x, z, heading: es.heading };
        break;
      }
    }
    this.toHelm();
  }

  /** Je Schritt: die Figur fährt mit dem Schiff des Anführers mit (Lage und Drehung); ist es fort oder fällt sie über Bord, endet die Mitfahrt */
  private carryRider() {
    const e = this.rideE, f = this.foot;
    if (!e || !f) return;
    if (!this.naval?.enemies.includes(e) || !e.ship.alive || !Number.isFinite(e.ship.x + e.ship.z)) {
      this.onMessage('Das Schiff des Anführers ist außer Sicht – ein Beiboot bringt dich zurück an Bord.');
      this.onRideEnd?.();
      if (this.rideE) this.endRide(false);
      return;
    }
    if (this.mode === 'foot' && this.deckGround !== this.preyDG && f.onWater) {
      this.onMessage('Über Bord! Ein Beiboot fischt dich heraus und bringt dich zurück zu deinem Schiff.');
      this.onRideEnd?.();
      if (this.rideE) this.endRide(true);
      return;
    }
    const s = e.ship, L = this.rideLast;
    if (s.x !== L.x || s.z !== L.z || s.heading !== L.heading) {
      worldToRide(L, f.x, f.z, this.rideTmp);
      rideToWorld(s, 0, this.rideTmp.x, 0, this.rideTmp.z, this.rideW);
      f.carry(this.rideW.x - f.x, this.rideW.z - f.z, false);
      const dh = s.heading - L.heading;
      if (Number.isFinite(dh)) this.footYaw += dh;
      L.x = s.x; L.z = s.z; L.heading = s.heading;
    }
  }

  /** Ankerglück: Mitte und Radius (die Plätze der Bewohner gelten relativ dazu) */
  get homeIsland(): { x: number; z: number; r: number } { const h = this.ground.islands[0]; return { x: h.x, z: h.z, r: h.r }; }

  /** Begehbarer Punkt auf Ankerglück nahe (lx, lz) relativ zur Inselmitte (Welt), z. B. für das Erwachen am Strand */
  shoreSpot(lx: number, lz: number): { x: number; z: number } {
    const home = this.ground.islands[0];
    const cx = home.x + lx, cz = home.z + lz;
    for (let ring = 0; ring < 14; ring++) {
      const n = ring === 0 ? 1 : 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, r = ring * 2.5;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const h = this.ground.height(x, z);
        if (!Number.isFinite(h) || h < 0.35) continue;
        const c = this.groundProxy.constrain(x, z, 0.45, h);
        if (Math.hypot(c.x - x, c.z - z) > 0.6) continue;
        return { x, z };
      }
    }
    return { x: home.x, z: home.z };
  }

  /** Spielfigur an Land setzen (Erwachen am Strand von Ankerglück) */
  landPlayer(x: number, z: number, yaw: number) {
    if (!this.foot || !this.player) return;
    if (this.mode !== 'foot') this.goDeck();
    // 4.7C: das eigene Deck gehört immer zum Boden (vom Wasser aus kann man an Bord springen)
    this.ownDeckGround();
    this.deckGround = null;
    this.ownDeck = false;
    this.foot.place(x, z, yaw, this.groundProxy);
    this.footYaw = yaw;
    this.footWantInit = false;
    this.arriveAshore();
  }

  /**
   * Einführung: die Schaluppe verstauen (unsichtbar am Heimatplatz – man hat noch kein Schiff) oder übergeben (sie liegt am Steg von
   * Ankerglück fest, die Gangway fährt aus). Liefert, ob ein Liegeplatz gefunden wurde.
   */
  stowShip(on: boolean): boolean {
    const sh = this.ship;
    if (on) {
      this.stowed = true;
      this.docking.reset();
      sh.moored = null;
      sh.x = HOME_SPAWN.x; sh.z = HOME_SPAWN.z; sh.heading = HOME_SPAWN.heading; sh.speed = 0; sh.throttle = 0;
      sh.prev = { x: sh.x, z: sh.z, heading: sh.heading };
      sh.model.group.visible = false;
      return true;
    }
    this.stowed = false;
    sh.model.group.visible = !sh.legacyHidden;
    const slot = this.slots.find((q) => q.spec.def.id === 'ankerglueck');
    const nav = this.naval;
    if (!slot || !nav) return false;
    const def = slot.spec.def;
    const spot = findBerth({ x: def.x, z: def.z, r: slot.bp.r }, slot.bp.piers, sh.cls.L * 0.7 + 30, (x, z) => nav.freeWater(x, z, sh.cls.W, 12), this.berthSpot);
    if (spot) { sh.x = spot.x; sh.z = spot.z; sh.heading = spot.heading; }
    sh.speed = 0; sh.throttle = 0;
    sh.prev = { x: sh.x, z: sh.z, heading: sh.heading };
    const b = this.docking.findBerth();
    if (!b) return false;
    this.docking.moor(b);
    // gleich am Liegeplatz (kein langes Gleiten): Taue und Gangway folgen in den nächsten Sekunden
    sh.x = b.x; sh.z = b.z; sh.heading = b.heading;
    sh.prev = { x: b.x, z: b.z, heading: b.heading };
    return true;
  }
  get shipStowed(): boolean { return this.stowed; }

  /** Einführung: Kurogane-Spähboot vor der Küste (greift an; zählt als Abschuss für den Auftrag) */
  spawnScout(level: number): EnemyShip | null {
    const nav = this.naval;
    if (!nav) return null;
    const home = this.ground.islands[0];
    const base = Math.atan2(this.ship.x - home.x, this.ship.z - home.z);
    for (let k = 0; k < 14; k++) {
      const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3;
      const r = home.r + TUTORIAL.scoutDist;
      const x = home.x + Math.sin(a) * r, z = home.z + Math.cos(a) * r;
      if (!nav.freeWater(x, z, 8, 30)) continue;
      const e = nav.spawnStage(x, z, a + Math.PI, 0, 'kurogane', 'Kurogane-Spähboot', level, 'jaeger', false);
      e.provoked = true;
      e.state = 'engage';
      return e;
    }
    return null;
  }

  /**
   * 4.7D – Einführung: Bodos Schmiedestück. Der Hammerschmied hämmert am Amboss, bei jedem Schlag stieben Funken, zum Schluss glüht das fertige
   * Stück auf; danach `done` (die Ausrüstung wechselt in die Hand). Fehlt Bodo, sofort `done`.
   */
  forgeShow(id: string, blows: number, dur: number, done: () => void) {
    const n = this.npcs.find((q) => q.townDef?.id === id);
    if (!n) { done(); return; }
    n.char.playClip('Hammering', { loop: true, fade: 0.15 });
    const fx = Math.sin(n.yaw), fz = Math.cos(n.yaw);
    const ax = n.x + fx * 0.85, az = n.z + fz * 0.85;
    const gy = this.ground.height(ax, az);
    const ay = (Number.isFinite(gy) ? gy : 1.6) + 0.95;
    for (let i = 0; i < blows; i++) {
      this.later(0.3 + (i * (dur - 0.7)) / Math.max(1, blows - 1), () => {
        this.vfx.burst('spark', ax, ay, az, 28, 7.5, FORGE_SPARK, { up: 3.2, size: 0.24, life: 0.45 });
        this.vfx.burst('ember', ax, ay + 0.15, az, 5, 1.6, FORGE_GLOW, { up: 1.4, size: 0.32, life: 0.8 });
        audio.play('clang', 0.95, { x: ax, z: az });
      });
    }
    this.later(dur, () => {
      this.vfx.burst('spark', ax, ay + 0.3, az, 46, 9, FORGE_SPARK, { up: 5, size: 0.28, life: 0.6 });
      this.vfx.burst('ember', ax, ay + 0.5, az, 10, 2.4, FORGE_GLOW, { up: 2.4, size: 0.5, life: 1.1 });
      audio.play('fanfareRare', 0.7);
      done();
    });
  }

  /** Das Kurogane-Kriegsschiff des inszenierten Überfalls (bis die private Instanz sich auflöst) */
  private assaultShip: EnemyShip | null = null;

  /**
   * 4.7D – Einführung: inszenierter Kurogane-Angriff. Ein Kriegsschiff läuft vor den Hafen von Ankerglück und feuert `salvos` Breitseiten in
   * `lead` Sekunden auf Steg und Hafenkante (Einschläge mit Gischt, Splittern und kleinen Bränden – sie verletzen niemanden), die Glocke läutet
   * Alarm. Danach landet der Stoßtrupp (TutorialFlow).
   */
  tutorialAssault(lead: number, salvos: number) {
    const nav = this.naval;
    if (!nav) return;
    const home = this.ground.islands[0];
    // vor dem Hafen: in Verlängerung der Linie Inselmitte → Hafenmeisterei, hinter dem Stegende
    const hx = home.x + ANKER_NPC.ilse[0], hz = home.z + ANKER_NPC.ilse[1];
    const dx = hx - home.x, dz = hz - home.z, d = Math.hypot(dx, dz) || 1;
    let sx = hx + (dx / d) * 175, sz = hz + (dz / d) * 175;
    for (let k = 0; k < 10 && !nav.freeWater(sx, sz, 9, 20); k++) { sx += (dx / d) * 25; sz += (dz / d) * 25; }
    // Breitseite zur Stadt: Bug quer zur Linie Schiff → Hafen
    const e = nav.spawnStage(sx, sz, Math.atan2(dx, dz) + Math.PI / 2, 2, 'kurogane', 'Kurogane-Kriegsschiff', 3, 'jaeger');
    e.ship.frozen = 1e9; e.ship.ceasefire = 1e9; e.ship.unsinkable = true;
    this.assaultShip = e;
    audio.play('bell', 1);
    audio.play('horn', 0.8);
    this.onMessage('Alarm! Ein Kurogane-Kriegsschiff liegt vor dem Hafen und eröffnet das Feuer!');
    for (let k = 0; k < salvos; k++) {
      this.later(0.5 + (k * lead) / salvos, () => {
        const s = e.ship;
        if (!s.alive) return;
        const tx0 = hx - s.x, tz0 = hz - s.z, td = Math.hypot(tx0, tz0) || 1;
        for (let g = 0; g < 3; g++) {
          const mx = s.x + (tx0 / td) * s.cls.W * 0.6 + (tz0 / td) * (g - 1) * 4, mz = s.z + (tz0 / td) * s.cls.W * 0.6 - (tx0 / td) * (g - 1) * 4;
          const my = this.env.heightAt(s.x, s.z) + s.model.deckY + 0.8;
          this.vfx.burst('spark', mx, my, mz, 10, 10, ASSAULT_FIRE, { up: 1, size: 0.5, life: 0.25, dirX: tx0 / td, dirZ: tz0 / td, focus: 0.7 });
          this.vfx.burst('smoke', mx, my, mz, 4, 3, ASSAULT_SMOKE, { up: 1, size: 3.4, life: 2.6 });
          // Einschlag ein Stück vor bzw. auf der Hafenkante
          const ix = hx + (Math.random() - 0.5) * 30 - (tx0 / td) * (8 + Math.random() * 22), iz = hz + (Math.random() - 0.5) * 30 - (tz0 / td) * (8 + Math.random() * 22);
          this.later(0.45 + g * 0.12, () => {
            const land = this.ground.height(ix, iz);
            const iy = Number.isFinite(land) && land > 0.4 ? land : this.env.heightAt(ix, iz);
            if (Number.isFinite(land) && land > 0.4) { this.vfx.burst('ember', ix, iy + 0.4, iz, 18, 7, ASSAULT_FIRE, { up: 5, size: 0.4 }); this.vfx.burst('splinter', ix, iy + 0.3, iz, 10, 6, ASSAULT_SMOKE, { up: 5, size: 0.35 }); }
            else this.vfx.burst('drop', ix, iy + 0.4, iz, 22, 8, FOAM_COL, { up: 8, size: 0.4 });
            this.vfx.burst('smoke', ix, iy + 0.8, iz, 4, 2, ASSAULT_SMOKE, { up: 2, size: 3, life: 2.4 });
            audio.play('boom', 0.8, { x: ix, z: iz });
          });
        }
        s.kick(0.12);
        audio.play('broadside', 0.9, { x: s.x, z: s.z });
        this.hitShake.shake(0.25);
      });
    }
  }

  /** Kurogane-Kriegsschiff des Überfalls abbauen (die Instanz löst sich auf, Rückkehr ins Menü) */
  endAssault() {
    const e = this.assaultShip;
    this.assaultShip = null;
    if (e && this.naval?.enemies.includes(e)) this.naval.removeEventShip(e);
  }

  /** Einführung: Kurogane-Stoßtrupp landet im Hafen (Gegner mit `TUTORIAL_RAID_TAG`) */
  spawnRaid(kinds: EnemyKind[], level: number, lx: number, lz: number): number {
    const c = this.combat;
    if (!c) return 0;
    const at = this.shoreSpot(lx, lz);
    c.spawnWave(kinds, level, 'pirat', TUTORIAL_RAID_TAG, at, 4.5, { power: 'kurogane' });
    return kinds.length;
  }
  /** lebende Angreifer des Stoßtrupps */
  raidLeft(): number { return this.combat?.tagLeft(TUTORIAL_RAID_TAG) ?? 0; }

  /** Auftragspfeil der Einführung: Übungspuppen, Schiff, Angreifer */
  tutorialTarget(act: string): { x: number; z: number } | null {
    const home = this.ground.islands[0];
    switch (act) {
      case 'combo': case 'dash': case 'target': return { x: home.x + (ANKER_DUMMIES[0][0] + ANKER_DUMMIES[1][0]) / 2, z: home.z + (ANKER_DUMMIES[0][1] + ANKER_DUMMIES[1][1]) / 2 };
      case 'helm': return this.stowed ? null : { x: this.ship.x, z: this.ship.z };
      case 'art': case 'raid': {
        const e = this.combat?.enemies.find((q) => q.alive && q.tag === TUTORIAL_RAID_TAG);
        return e ? { x: e.x, z: e.z } : null;
      }
      default: return null;
    }
  }

  /** Zähler für die Handlungen der Einführung (Schlagkette, Sturm-Schritt, Ziel erfasst, eingesetzte Faji-Künste, Steuer) */
  tutorialProbe(): { hits: number; dashing: boolean; targeted: boolean; artSkills: number; geistUses: number; atHelm: boolean; salvo: number; faji: boolean } {
    const f = this.foot;
    return {
      hits: f?.fighter.hits ?? 0,
      dashing: !!f && f.fighter.phase === 'dash',
      targeted: !!this._targets?.state.id,
      artSkills: f?.tally.artSkills ?? 0,
      geistUses: f?.tally.geist ?? 0,
      atHelm: this.mode === 'sail' && !this.stowed,
      salvo: f?.tally.salvo ?? 0,
      faji: !!f && !!ACTION_STYLES[f.fighter.style]?.faji,
    };
  }

  private setMode(m: SeaMode) {
    this.mode = m;
    if (m === 'sail') this.attachToHelm();
    else this.equip(this.style);
    this.onModeChange(m);
  }

  // ---------- Logik ----------

  update(dt: number, input: Input) {
    this.env.update(dt, this.focus);
    this.seaGlow.step();
    this.stepGoldMaster(dt);
    // 4.9.8c-1: Seegang aller aktiven Schiffe im festen 60-Hz-Takt (vor Fuß und Steuer: das Deck kennt so schon die Lage dieses Schritts)
    this.stepSeaShips(dt);

    // Vorläufig: das eigene Schiff geht nicht unter, solange die Spielfigur nicht am Steuer steht
    this.ship.unsinkable = this.mode !== 'sail';
    // 4.9.8c-3: … aber Treffer schlagen weiter Lecks (die Bilge ist zu Fuß die Gefahr); Bilge-Umwelt, Hafenschutz, Ächzen, Mitspieler-Paket
    this.ship.leakWhileSafe = !this.prologue;
    this.damageLive.step(dt);
    if (this.damageLive.wantsSink() && !this.prologue) this.floodSink();
    this.crewDeck?.step(dt);
    if (this.tableT > 0) { this.tableT -= dt; if (this.tableT <= 0) this.onCrewTable?.(); }
    if (this.harborT > 0) { this.harborT -= dt; if (this.harborT <= 0) this.onHarborMaster?.(); }
    if (this.cinematic > 0) this.cinematic -= dt;
    else {
      // 4.7A: führt der Prolog Regie, stehen Figur und Kamera still (auf dem Deck läuft man frei); fliegt die Figur über Bord, setzt er sie selbst
      const held = !!this.prologue && this.prologueHold;
      if (!held) this.updateTargets(input);
      if (this.mode === 'sail') this.updateSail(dt, held ? HELD_INPUT : input);
      else if (!this.prologue?.scriptedFoot) this.updateFoot(dt, held ? HELD_INPUT : input);
    }
    if (this.prologue) {
      this.prologue.update(dt);
      if (!this.prologue.active) { this.prologue = null; this.prologueHold = false; }
    }

    // Anlegen, Gangway, Enterhaken und Brücken vorrücken; danach feststellen, wo die Spielfigur steht (Deck, Brücke, Land)
    // Entern: verschwindet oder sinkt das Feindschiff mitten im Heranziehen oder Kampf (Weltwechsel, Raid-Start, Absturz anderer Systeme),
    // bricht der Ablauf sauber ab: Brücken und zweites Deck weg, die Figur steht wieder an Bord (kein Hängenbleiben in der Enter-Kamera)
    if (this.boarding && !this.boardWon) {
      const be = this.boarding;
      if (!this.naval?.enemies.includes(be) || be.ship.sinking > 0 || !be.ship.alive || !Number.isFinite(be.ship.x + be.ship.z)) {
        this.onMessage('Das Feindschiff ist gesunken – du kletterst zurück an Bord.');
        this.rescueToShip();
      }
    }
    this.docking.update(dt);
    this.stepAiBoard(dt);
    this.updateTender(dt);
    this.updateWhere(dt);
    this.stepWaterRescue(dt);
    this.tickHelmCd(dt);
    this.stepHelmReturn(dt);
    this.stepArena(dt);
    this.updateContext(input);
    this.raidMsgCd -= dt;
    if (!this.raid) {
      this.updateWorldEvents();
      this.updateMega(dt);
      this.ensureKaiser()?.update(dt);
      this.ensureSkirmish()?.update(dt);
      this.updateHunt(dt);
      this.life?.update(dt, (x, z) => this.env.heightAt(x, z), this.ship, this.mode === 'sail');
    }
    if (this.town?.crystal) {
      const p = this.town.crystal.getWorldPosition(DOM_P);
      if (Math.hypot(p.x - this.x, p.z - this.z) < 140) this.domGlow = crystalGlow(p.x, p.y, p.z, dt, this.domGlow, 0.6);
    }
    // Vulkane: dicke Aschesäulen mit Glut am Krater, weithin sichtbar
    if (Math.random() < dt * 3) for (const p of this.smokeVents) if (Math.hypot(p.x - this.x, p.z - this.z) < 900) this.smoke.puff(p.x, p.y, p.z, { size: 5, grow: 26, life: 14, tone: 0.28, vy: 5, spread: 1.5, rise: 0.5, drag: 0.5, alpha: 0.65, glow: 0.6, wind: 0.8, jitter: 3 });
    // Lagerfeuer auf den Inseln: dünne Rauchfahne und Funken
    for (const f of this.campfires) {
      const dd = Math.hypot(f.x - this.playerPos.x, f.z - this.playerPos.z);
      if (dd > 450) continue;
      if (Math.random() < dt * 2.5) this.smoke.puff(f.x, f.y + 0.6, f.z, { size: 0.4, grow: 3, life: 5, tone: 0.34, vy: 1.8, spread: 0.12, rise: 0.7, alpha: 0.32, glow: 0.4, wind: 0.6 });
      if (dd < 120 && Math.random() < dt * 8) this.sparks.emit(1, f.x, f.y + 0.3, f.z, { speed: 0.4, up: 2.5, life: 0.9, color: EMBER_COL, gravity: -1.5, spread: 0.4 });
    }
    // Schornsteine der Hafenstadt, der Dörfer und der Inseln: gemeinsames Kontingent (`vfx/hearthSmoke.ts`)
    this.hearthLists[0] = this.town?.smoke ?? NO_SPOTS; this.hearthLists[1] = this.chimneys;
    this.hearths.update(dt, this.hearthLists, this.playerPos.x, this.playerPos.z, this.env.time, this.smoke);
    this.updateWake(dt);
    // Flotte: liegt das Flaggschiff am Steg oder vor der Küste (Bordleiter) oder ist der Spieler von Bord, ankern die Begleitschiffe auf Abstand
    if (this.naval) this.naval.fleetAnchored = this.mode !== 'sail' || !!this.ship.moored || !!this.docking.ladderId;
    this.naval?.update(dt, this.mode === 'sail' && this.cinematic <= 0);
    // 4.7A: private Einführung – das Schiff bleibt in der Bucht; geteilte Welt – andere Kapitäne in Ankerglück und auf See
    if (this.gates.leash && this.mode === 'sail') this.keepOnLeash(dt);
    if (this.gates.presence && !this.raid && !this.title.active) {
      // 4.8A: Mitspieler kommen über die MMO-Schicht (lokaler Shard oder Server); ohne sie bleiben die Stellvertreter aus 4.7A
      if (this.mmoLive) { this.mmoLive.update(dt); this.carryRider(); this.syncPeerFoes(); this.sharedEnts?.update(dt); }
      else {
        if (!this.presence && this.assets && this.naval) this.presence = new SharedPresence(this.presenceHost());
        this.presence?.update(dt);
      }
      // Mitspieler-Schiffe entstehen auch, während man zu Fuß in Ankerglück ist (sonst baut die Warteschlange nur auf See)
      if (this.mode !== 'sail') this.naval?.pumpIdle();
    }
    // Das lebendige Meer ruht im Raid, im Titelbild (dort gehört das Wetter der Regie) und in der privaten Instanz; sonst ersetzen die Wetterzellen das Globalwetter
    if (this.seaEvents) {
      const rest = !!this.raid || this.title.active || !this.gates.traffic;
      this.seaEvents.paused = rest;
      this.env.weather.cellsDrive = !rest;
      if (rest) this.env.weather.cell = null;
      this.seaEvents.update(dt);
    }
    this.raid?.update(dt);
    this.updateGarrisons(dt);
    if (this.occFlags.size) this.updateOccFlags(dt);
    this.updateWar(dt);
    this.regen(dt);
    this.checkZone();
    if (this.crystal) {
      const c = this.crystal;
      c.glow = crystalGlow(c.x, c.mesh.position.y, c.z, dt, c.glow);
      if (Math.random() < dt * 8) this.sparks.emit(1, c.x + (Math.random() - 0.5) * 1.5, c.y - 1, c.z + (Math.random() - 0.5) * 1.5, { speed: 0.3, up: 2.5, life: 1, color: CRYSTAL_COL, gravity: -1, spread: 0.2 });
    }
    this.updateBeacon();
    this.naval?.updateBars(this.camera, this.mode === 'sail');
    this.naval?.updateAim(dt, this.mode === 'sail' && this.cinematic <= 0 && this.ship.alive, this.seaRange, this.ship.reloadL <= 0, this.ship.reloadR <= 0);
    this.spray.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.updateAir(dt);
    {
      const pp = this.playerPos;
      // 4.9.8a-Hotfix: im Orkan halb so hell (der Platz liegt im Sturmdunkel, das Wasser leuchtete sonst weiß heraus); Sturm unverändert
      updateFountains(dt, clamp01(0.18 + 0.82 * this.env.palette.sunVis) * (1 - 0.5 * this.env.weather.p.fury), this.env.palette.horizon, this.env.palette.zenith);
      // Leuchtturm: nur abends und nachts oder bei schlechter Sicht (Nebel, Regen, Sturm); klarer Tag = aus
      const wp = this.env.weather.p, bad = Math.max(wp.grey * 1.25, wp.rain * 1.2, wp.lightning);
      updateBeams(dt, clamp01((0.75 - this.env.palette.sunVis) * 2.2), clamp01((bad - 0.3) / 0.35));
      this.fauna.update(dt, pp.x, pp.z, 1 - this.env.palette.sunVis, (x, z) => this.ground.height(x, z), (x, z) => this.env.heightAt(x, z), this.camera.position);
    }
    this.updateNpcs(dt);
    // 4.93A-Fix: ferne Schattenkaskaden während der Kino-Regie eines Ultimates seltener zeichnen
    this.env.csmCinematic = this.cine.active;
    // 4.93A-Fix (Gesetz 3): Kampfmodus je Bild an den Torwächter des Kampfsystems
    this.combat?.modeGate.set(this.combatMode());
    this.combat?.update(dt, this.camera);
    // Angeln: Warten auf den Biss, dann kurzes Zeitfenster
    if (this.fishing) {
      const f = this.fishing;
      if (!this.ownDeck || Math.abs(this.ship.speed) > 2.5) { this.fishing = null; if (this.mode === 'foot') this.player?.play('idle'); }
      else if (f.bite > 0) { f.bite -= dt; if (f.bite <= 0) { this.fishing = null; this.player?.play('idle'); this.onFish(false); } }
      else { f.wait -= dt; if (f.wait <= 0) { f.bite = 1.3; this.player?.play('fishReel', { fade: 0.1 }); audio.play('splash', 0.7); this.onMessage('Biss! Schnell einholen!'); } }
    }
    this.updateSeaBoss(dt);
    this.fx?.update(dt);
    this.actionFx?.update(dt);
    this.player?.update(dt);
    // Nach K.O. wirst du an Bord gebracht
    if (this.downT > 0) {
      this.downT -= dt;
      if (this.downT <= 0) {
        this.foot?.revive();
        this.rescueToShip();
        this.onMessage('Du bist wieder an Bord deines Schiffs.');
      }
    }
    // Eigenes Schiff gesunken: es wird notdürftig geflickt und in den Hafen geschleppt
    // 4.7D: nicht im Prolog – dort teilt der Sieben-Farben-Strahl die Schwarze Krone, und ihre Hälften versinken (die Regie baut ab)
    // 4.9.8c-3: dramatischer Untergang (6,5 s): nach 1,2 s löst sich die Figur ins Wasser, am Ende Rettung nach Ankerglück
    if (this.ship.sinking >= OWN_SINK.release && !this.sinkReleased && !this.prologue && !this.raid) this.releaseFromSinking();
    if (this.ship.sinking > (this.raid ? 4 : OWN_SINK.end) && !this.prologue) {
      this.ship.sinking = 0;
      this.sinkReleased = false;
      this.damageLive.cancel();
      this.ship.resetDamage();
      this.waterRescue = null;
      this.overlay?.spray(false);
      this.ship.repair(0.5);
      if (this.raid && !this.raid.over) {
        // Raid: das Flaggschiff ist gesunken, die Flotte zieht sich zurück (die Instanz wird abgebaut, das Schiff kehrt zum Ausgangsort zurück)
        this.raid.retreat('Dein Flaggschiff ist gesunken – die Flotte zieht sich zurück.');
        this.onPlayerDown();
      } else if (!this.raid) {
        this.naval?.clear();
        this.skirmish?.shipLost();
        this.teleportHome();
        this.onMessage('Dein Schiff ist gesunken! Es wurde zurück in den Hafen geschleppt.');
        this.onPlayerDown();
      }
    }
    if (this.ship.hull <= 0 && this.ship.sinking === 0) this.ship.sinking = 0.01;
  }

  /** 4.9.8c-1: wiederverwendete Umgebung für den Seegang-Schritt (Höhe und Orkan; nichts Neues je Schritt) */
  private readonly seaStepEnv: SeaEnv = { heightAt: (x, z) => this.env.heightAt(x, z), windDir: 0, windStrength: 0, time: 0, fury: 0 };

  /**
   * 4.9.8c-1: deterministischer Seegang (Hub, Stampfen, Rollen) für das eigene Schiff, das Werft-Schiff und alle Schiffe der Seewelt –
   * nah mit 9 Auftriebspunkten, jenseits von `SEA.farDist` mit 5. Die Darstellung interpoliert zwischen den Schritten (`Ship.render`).
   */
  private stepSeaShips(dt: number) {
    const e = this.seaStepEnv;
    e.fury = this.env.weather.p.fury;
    e.time = this.env.clock;
    this.ship.seaStep(dt, e, true);
    this.yardShip?.seaStep(dt, e, true);
    const en = this.naval?.enemies;
    if (!en) return;
    const foot = this.mode === 'foot' && this.foot;
    const px = foot ? this.foot!.x : this.x, pz = foot ? this.foot!.z : this.z;
    const far2 = SEA.farDist * SEA.farDist;
    for (let i = 0; i < en.length; i++) {
      const sh = en[i].ship;
      const dx = sh.x - px, dz = sh.z - pz;
      sh.seaStep(dt, e, dx * dx + dz * dz < far2);
    }
  }

  get seaEnv(): SeaEnv {
    const env = this.env;
    // Sturmstärke: Wellenhöhe ab Regenwetter (1,7) bis Sturm (2,7)
    const storm = clamp01((env.weather.p.waves - 1.8) / 0.9);
    // Sichtbarkeit der Sonne wie am Himmel (dichte Wolken verdecken sie): sonst glühen Segel und Flaggen im Unwetter, als schiene sie dahinter
    return { heightAt: (x, z) => env.heightAt(x, z), windDir: env.windDir, windStrength: env.weather.p.wind, storm, fury: env.weather.p.fury, time: env.clock, sunDir: env.palette.sunDir, sunVis: env.palette.sunVis * (1 - env.weather.p.grey * 0.9) };
  }

  /** Sturm-Zone am Weltrand setzen: Stärke 0 … 1 und Richtung nach innen; zieht Wetter und Wind mit (überblendet langsam, wie jede Wetteränderung) */
  private setEdge(k: number, inX: number, inZ: number) {
    this.edgeK = k;
    this.env.weather.edgeStorm = k;
    this.env.edgeWind = k;
    if (k > 0) this.env.edgeWindDir = Math.atan2(inX, inZ);
  }

  /** Warnstufe der Anzeige (0 keine, 1 Hinweis, 2 Gefahr) und ihr Text: „Unerforschte Sturmsee – Rückkehr empfohlen“ */
  get edgeWarning(): { level: 0 | 1 | 2; k: number; text: string } { return { level: edgeWarningLevel(this.edgeK), k: this.edgeK, text: EDGE_WARNING }; }

  private updateSail(dt: number, input: Input) {
    const s = this.ship;
    const mv = input.move();
    // Fahrstufen mit Vor/Zurück (Tippen), Steuern mit Links/Rechts
    // Gashebel wie in 1.0: Tasten halten = mehr/weniger Fahrt, Stick nach vorn/hinten = direkt
    const before = s.throttle ?? 0.5;
    let th = before;
    if (input.lastDevice === 'keyboard') {
      if (input.down('up')) th = Math.min(1, th + dt * 0.8);
      if (input.down('down')) th = Math.max(0, th - dt * 0.8);
    } else if (Math.hypot(mv.x, mv.y) > 0.2) th = MathUtils.clamp(0.5 + mv.y * 0.65, 0, 1);
    // Festgemacht oder beim Entern herangezogen: Fahrt gesperrt (das Schiff bewegt der Ablauf in `docking`)
    // 4.9.8c-1: Reede – beim Hinausgleiten gesperrt; vor Anker lichtet Gas geben den Anker
    const reede = this.docking.reede;
    if (reede?.phase === 'anchored' && th > 0.08 && th > before) { this.docking.weighReede(); th = Math.max(th, 0.1); }
    const locked = !!s.moored || !!this.docking.session || !!this.docking.reede;
    s.throttle = locked ? 0 : th;
    if (!locked && ((before < 0.95 && th >= 0.95) || (before > 0.05 && th <= 0.05))) { this.onMessage(th > 0.5 ? 'Volle Fahrt!' : 'Anker geworfen'); audio.play('sail'); }
    this.sailCd -= dt;
    this.faji?.tick(dt);
    if (locked) { s.orkanHelm = 0; s.settle(); }
    else {
      // Meeresströmungen (bis +35 % in Strömungsrichtung) und Flauten wirken auf die Fahrt (Phase 4.3C)
      const flow = this.seaEvents && !this.raid ? this.seaEvents.flowK(s.x, s.z, s.heading) : 1;
      this.lastFlow = flow;
      // 4.9.8a-Final: Orkan-Kräfte am Steuer (nicht im Raid, Prolog oder Titelbild)
      s.orkanHelm = this.raid || this.prologue ? 0 : this.env.weather.p.fury;
      s.steer(dt, mv.x, this.seaEnv, this.shipSpeedMult * flow);
      // Bugwellen-Boost: in der Strömung schäumt das Wasser am Bug stärker
      const boost = flow - 1;
      if (boost > 0.04 && s.speed > 4 && Math.random() < dt * 40 * boost) {
        const fx = Math.sin(s.heading), fz = Math.cos(s.heading), side = Math.random() < 0.5 ? -1 : 1;
        const bx = s.x + fx * s.cls.L * 0.5 + Math.cos(s.heading) * side * s.cls.W * 0.35, bz = s.z + fz * s.cls.L * 0.5 - Math.sin(s.heading) * side * s.cls.W * 0.35;
        this.spray.emit(3, bx, this.env.heightAt(bx, bz) + 0.4, bz, { speed: 2.5 + s.speed * 0.15, up: 2.5, life: 0.9, color: FOAM_COL, spread: 0.6, vx: Math.cos(s.heading) * side * 3, vz: -Math.sin(s.heading) * side * 3 });
      }
    }
    const storm = this.env.weather.p.waves;
    if (!locked && storm > 1.5) {
      s.x += Math.sin(this.env.clock * 0.3) * (storm - 1.5) * 0.6 * dt;
      s.z += Math.cos(this.env.clock * 0.23) * (storm - 1.5) * 0.6 * dt;
    }
    // Nicht auf Inseln auffahren
    const o = locked ? { hit: false, x: s.x, z: s.z } : this.ground.pushShip(s.x, s.z, s.heading, s.cls.L, s.cls.W);
    if (o.hit) {
      // 4.9.8c-3: Berührungspunkt im Schiffsraum (gegen die Schubrichtung, auf der Rumpf-Ellipse): Grundberührung schlägt dort ein Leck
      const gx = s.x - o.x, gz = s.z - o.z, gl = Math.hypot(gx, gz) || 1, ch = Math.cos(s.heading), sh = Math.sin(s.heading);
      _groundHit.set(((gx * ch - gz * sh) / gl) * s.cls.W * 0.5, 0.9, ((gx * sh + gz * ch) / gl) * s.cls.L * 0.5);
      s.x = o.x; s.z = o.z;
      if (s.speed > 6) { this.shake = Math.max(this.shake, 0.5); this.onMessage('Auf Grund gelaufen!'); s.damage(s.speed * 1.5, 'kugel', _groundHit); }
      s.speed *= 0.4;
    }
    if (!locked) this.collidePiers(s);
    // Natürlicher Weltrand (4.3A): Sturmsee mit Gegenströmung, Gegenwind und Gewitterwolken statt unsichtbarer Wand (Raids haben eigene Grenzen: nur die Kappe)
    {
      const zone = this.edgeZone;
      if (this.raid) { clampToHardRadius(s); this.setEdge(0, 0, 0); }
      else {
        const hit = applyEdgeDrift(s, dt, zone);
        this.setEdge(hit ? zone.k : 0, zone.inX, zone.inZ);
        // Der Sturm schüttelt das Schiff, je tiefer es hineinfährt
        if (hit && zone.k > 0.3) this.shake = Math.max(this.shake, 0.12 * zone.k);
      }
    }
    this.x = s.x; this.z = s.z; this.heading = s.heading; this.speed = s.speed;

    this.boostCd = Math.max(0, this.boostCd - dt);
    this.cdBow = Math.max(0, this.cdBow - dt);
    // 4.9.6c Teil 2: Umschalt ist an Land die Gangart-Taste – auf See gibt sie (wie Leertaste und X) weiter Schub
    if (!locked && (input.pressed('dodge') || input.pressed('jump') || input.pressed('gait')) && this.boostCd <= 0) {
      s.boost = 2.5;
      this.boostCd = 8;
      this.shake = Math.max(this.shake, 0.5);
      this.overlay?.speedlines(0.6);
      this.onMessage('Volle Kraft voraus!');
    }
    if (!locked && input.pressed('heavy')) {
      // nächste freigeschaltete Munition (gesperrte werden übersprungen)
      for (let k = 1; k <= AMMO_IDS.length; k++) {
        const next = AMMO_IDS[(AMMO_IDS.indexOf(s.ammo) + k) % AMMO_IDS.length];
        if (!this.ammoOk || this.ammoOk(next)) { this.selectAmmo(next); break; }
      }
    }
    const nav = this.naval;
    if (nav && s.alive && !locked) {
      // 4.93A: Linksklick am Steuerrad = Schiffs-Kanonen (Bugjagd voraus, sonst die Breitseite der Seite des Ziels)
      if (input.pressed('attack')) this.fireCannons(nav, s);
      // Breitseiten wie in 1.0: antippen (oder halten) = feuern, gezielt wird automatisch
      for (const [act, side] of [['fireLeft', 1], ['fireRight', -1]] as const) {
        const ready = side > 0 ? s.reloadL <= 0 : s.reloadR <= 0;
        if ((input.pressed(act) || input.down(act)) && ready) {
          nav.playerBroadside(s, side, this.seaRange, nav.canDmg * (this.crewSalvoK?.() ?? 1), s.ammo);
          const r = this.reloadTime;
          if (side > 0) s.reloadL = r; else s.reloadR = r;
        }
      }
      // Faji auf See
      const slot = (['skill1', 'skill2', 'skill3'] as const).findIndex((a) => input.pressed(a));
      if (slot >= 0 && this.faji) {
        const { def, why } = this.faji.useSea(slot);
        if (why === 'leer') this.onOpenSkills();
        else if (why === 'land' && def) this.onMessage(`${def.n} wirkt nur an Land.`);
        else if (why === 'faji') this.onMessage('Zu wenig Faji.');
        else if (!why && def?.act?.sea) {
          const lvl = this.faji.levelOf(def.id);
          const ok = nav.castSea(actAt(def, lvl) ?? def.act, lvl, this.combat?.atk ?? 14);
          if (ok) {
            this.faji.commitSea(def);
            if (def.act.ult || def.act.cost >= 40) this.overlay?.showCutin(`${def.n}!`, ELEMENT_COLORS[def.act.el]);
            else this.overlay?.number(new Vector3(this.x, 9, this.z), def.n, 'info');
          } else this.onMessage('Kein Ziel in Reichweite.');
        }
      }
      // 4.9: Kräfte am Steuerrad – Formen 1 – 10, Geistes-Faji (Umschalt + Q/R/T/G), Ultimate (V: an Deck, über dem Meer)
      this.helmPowers(input, nav, s);
    }

    const ld = this.camFreeze ? NO_LOOK : input.lookDelta();
    const la = this.camFreeze ? NO_LOOK : input.lookAxis();
    const lx = ld.x * 0.006 + la.x * 2.2 * dt;
    const ly = ld.y * 0.004 + la.y * 1.4 * dt;
    if (lx || ly) this.camIdle = 0; else this.camIdle += dt;
    // Winkel immer in −π … π halten: sonst dreht die Kamera nach langem Drehen auf dem Rückweg ganze Runden zurück
    this.camYaw = wrapAngle(this.camYaw - lx);
    this.camPitch = MathUtils.clamp(this.camPitch + ly, 0.06, 1.1);
    // Blickwinkel bleibt, wo der Spieler ihn hingedreht hat; erst nach langer Ruhe und nur unter Fahrt schwenkt er sanft hinter das Schiff zurück
    if (this.camIdle > 8 && this.speed > 3) this.camYaw *= 1 - Math.min(1, dt * 0.5);
    // Zoom: Rauszoomen bis zum Maximum, danach kippt die Kamera Stück für Stück in die Draufsicht; Reinzoomen kippt zuerst zurück
    const zd = input.zoomDelta() * 2;
    if (zd > 0) {
      const room = 45 - this.camDist;
      const used = Math.min(zd, room);
      this.camDist += used;
      this.camTop = Math.min(1, this.camTop + (zd - used) / 16);
    } else if (zd < 0) {
      const back = Math.min(-zd, this.camTop * 16);
      this.camTop -= back / 16;
      this.camDist = Math.max(12, this.camDist + zd + back);
    }
    this.focus.set(this.x, 0, this.z);
  }

  /** 4.9.8c-7: waagerechte Kamera-Gierung, aus der WASD läuft (Wunsch-Gierung der Fußkamera, ohne Kollision, Zoom und Schulterversatz) */
  private walkYaw(): number { return walkYawOf(this.footYaw, this.camRig.yawOffset, !!this.deckGround?.inCabin); }

  private updateFoot(dt: number, input: Input) {
    const f = this.foot;
    if (!f || !this.player) return;
    // Das eigene Schiff wird zu Fuß nicht gesteuert: stillhalten, sonst zittert es zwischen alter und neuer Lage
    this.ship.settle();
    this.speed = 0;
    const ld = input.lookDelta();
    const la = input.lookAxis();
    this.footYaw -= ld.x * 0.006 + la.x * 2.4 * dt;
    this.footPitch = MathUtils.clamp(this.footPitch + ld.y * 0.004 + la.y * 1.5 * dt, FOOT_CAM.pitchLow, FOOT_CAM.pitchMax);
    // 4.9.6c: Mausrad-Zoom nur in der Spanne, die der Kino-Abstand (2,1 … 4,6 m) zulässt – keine toten Rad-Schritte
    this.footDist = MathUtils.clamp(this.footDist + input.zoomDelta() * 0.5, FOOT_DIST_REF * FOOT_CAM.zoomMin, FOOT_DIST_REF * FOOT_CAM.zoomMax);
    const c = this.combat;
    // Lock-on (F, T, mittlere Maustaste) und Durchschalten laufen seit 4.6J über `updateTargets`
    // Ziel gefallen: zum nächsten Gegner in Reichweite wechseln statt die Erfassung zu verlieren
    if (c && !c.lock && this.prevLock && !this.prevLock.alive) c.retarget(f.x, f.z, this.footYaw);
    this.prevLock = c?.lock ?? null;
    const lock = c?.lock?.alive ? c.lock : null;
    const lockYaw = lock ? Math.atan2(lock.x - f.x, lock.z - f.z) : null;
    // weiche Zielerfassung: Überblendfaktor und Richtung zum Ziel (für Kamera-Ausschnitt)
    this.lockK += ((lock ? 1 : 0) - this.lockK) * (1 - Math.exp(-dt * 4));
    if (lock) { this.lockDX = lock.x - f.x; this.lockDZ = lock.z - f.z; }
    if (this.docking.isClimbing) {
      // Klettern (Strickleiter, Enterleiter): die Figur folgt der Leiter, Eingaben ruhen
      const cp = this.climbPose;
      if (this.docking.stepClimb(dt, cp)) f.drive(cp.x, cp.y, cp.z, cp.yaw, true);
    } else {
      // X am Gamepad springt und handelt: steht eine Handlung an (Kontextplakette), gewinnt die Handlung
      f.jumpBlocked = !!this.contextLabel;
      // 4.9.8c-1: am Boden eines Decks fährt die Figur mit der Planke mit (Hub, Rollen, Stampfen) – sonst rutscht sie beim Rollen übers Deck
      this.carryDeck();
      // 4.9.8c-2: ebenso auf der Gangway (die Planke folgt dem Deck an einem und dem Steg am anderen Ende)
      this.carryBridge();
      // 4.7C: Wasseroberfläche unter der Figur (Wasserlauf); im Prolog trägt das Meer nicht (Schwarzbarts Flaggschiff setzt die Figur selbst)
      // 4.9.8a-Final: auf festem Grund (Gelände, Terrassen, Straßen, Kai, Stege, Decks über der Ruhelinie) hat die Welle keinen Einfluss
      // 4.9.8c-5: an Bord trägt das Deck, nie die Welle (Unterdeck unter der Wasserlinie, Orkan-Kamm über Deck; `onFloatingDeck`)
      f.waterY = this.prologue || this.onFloatingDeck(f.x, f.z, f.y) ? Number.NaN : playerWaterY(this.groundProxy.height(f.x, f.z, f.y), this.env.heightAt(f.x, f.z));
      // 4.9.8c-7: WASD strikt aus der waagerechten Kamera-Gierung (mit dem Seitwinkel der Stufe); Arm, Zoom und Neigung wirken nicht darauf
      f.update(dt, input, this.walkYaw(), this.groundProxy, lockYaw, lock?.entityId ?? '', this.softTargetId());
    }
    this.stepRider(this.docking.isClimbing);
    // Entern: Deck geräumt?
    this.updateBoardVictory(dt);
    // 4.6J: Faji-Fähigkeiten zielen auf die feste Erfassung, sonst auf das angewählte Feind-Ziel in Reichweite
    let fajiYaw = lockYaw;
    if (fajiYaw === null && this.softTargetId()) { const a = aimYaw(f.x, f.z, this.targets.sel, TARGET.artAim); if (!Number.isNaN(a)) fajiYaw = a; }
    this.faji?.update(dt, input, this.style, fajiYaw);
    if (lockYaw !== null && !(ld.x || la.x)) {
      // Erfasstes Ziel: Kamera hinter die Figur, Blick aufs Ziel
      const diff = MathUtils.euclideanModulo(lockYaw - this.footYaw + Math.PI, Math.PI * 2) - Math.PI;
      this.footYaw += diff * (1 - Math.exp(-dt * 5));
      // Neigung: bei höher stehendem Ziel etwas flacher blicken, bei tiefer stehendem steiler (bleibt in Bildschirmmitte)
      if (!ld.y && !la.y) this.footPitch += (MathUtils.clamp(0.4 + (f.y - lock!.y) * 0.05, 0.22, 0.62) - this.footPitch) * (1 - Math.exp(-dt * 3));
    } else if (f.speed > 4 && !(ld.x || la.x)) {
      // 4.9.8c-7: die Kamera schwenkt nur bei Läufen nahe der Blickrichtung leise hinter die Figur (gegen die Lauf-Gierung gemessen): seitliches
      // Laufen (A/D) dreht die Kamera nicht mehr mit – sonst liefe die Figur bei gehaltener Taste im Kreis
      const diff = MathUtils.euclideanModulo(f.yaw - this.walkYaw() + Math.PI, Math.PI * 2) - Math.PI;
      if (Math.abs(diff) < 0.6) this.footYaw += diff * Math.min(1, dt * 0.8);
    }
    this.focus.set(f.x, f.y, f.z);
    this.updateEvents(dt);
    // Boot liegt vor Anker und schaukelt nur
    this.speed = 0;
  }

  /**
   * 4.9.8c-1: Spielfigur im Schiffsraum fortschreiben (nach dem Fuß-Schritt). Am Boden eines Decks sitzt der Fuß danach EXAKT auf der Fläche der
   * Zone (die Engine folgt dem Boden sonst mit Verzögerung: im Orkan bis ~11 cm), und die Lage (lx, ly, lz) dieses und des vorigen Schritts steht
   * für die Darstellung bereit. Klettern, Fallen ins Wasser oder ein anderes Deck beenden den Schiffsraum.
   */
  private stepRider(climbing: boolean) {
    const f = this.foot, r = this.rider, L = this.riderL, bh = this.bridgeHold;
    if (!f) { r.on = false; bh.b = null; return; }
    // 4.9.8c-2: auf einer Brücke gilt die Brücke – auch wo sie über dem Rumpfgrundriss liegt (Fallreep-Pforte): sonst hielte der Schiffsraum die
    // Figur auf Deckshöhe über der abfallenden Gangway und ließe sie an der Bordwand bis zu 0,5 m fallen bzw. hinaufspringen
    const br = climbing ? null : this.composite.bridgeUnder(f.x, f.z, f.y, this.bridgeSL);
    bh.b = br && br.def.kind !== 'wade' && f.fighter.grounded ? br : null;
    if (bh.b) { bh.t = this.bridgeSL.s / bh.b.f.len; bh.l = this.bridgeSL.l; }
    // (ohne Deck-Bindung: wer die Brücke aufs Deck verlässt, ist sofort wieder im Schiffsraum)
    if (br) { r.on = false; r.flip = 0; r.deck = null; return; }
    const dg = climbing ? null : this.composite.deckAtPoint(f.x, f.z, f.y);
    let want = false;
    if (dg) { dg.localOf(f.x, f.z, f.y, L); want = L.ly > -3.6 && L.ly < 7; }
    // Schwelle mit Spiel: erst nach drei gleichen Schritten wechseln (ein anderes Deck und Klettern sofort)
    if (want && r.on && dg !== r.deck) { r.on = false; r.flip = 0; }
    if (climbing) { r.on = false; r.flip = 0; }
    else if (want !== r.on) {
      if (++r.flip >= 3 || (want && r.deck !== dg)) {
        r.flip = 0;
        r.on = want;
        if (want) { r.deck = dg; r.fresh = true; }
      }
    } else r.flip = 0;
    if (!r.on || !r.deck) return;
    const d = r.deck;
    r.grounded = f.fighter.grounded;
    if (r.grounded && dg === d) {
      const h = d.height(f.x, f.z, f.y);
      if (Math.abs(h - f.y) < 0.6) f.y = h;
    }
    d.localOf(f.x, f.z, f.y, L);
    r.zone = d.zoneAt(f.x, f.z, f.y);
    // am Boden gilt die Fläche der Zone im Schiffsraum (die senkrechte Suche in der Welt trifft an Kanten wie dem Treppenkopf im Rollen ~1 mm daneben)
    if (r.grounded && dg === d) { const sl = d.surfaceAt(L.lx, L.lz, r.zone); if (Math.abs(sl - L.ly) < 0.05) L.ly = sl; }
    if (r.fresh) { r.px = L.lx; r.py = L.ly; r.pz = L.lz; r.fresh = false; }
    else { r.px = r.lx; r.py = r.ly; r.pz = r.lz; }
    r.lx = L.lx; r.ly = L.ly; r.lz = L.lz;
  }

  /**
   * 4.9.8c-1: Fuß an seiner Stelle im Schiffsraum halten. Die Lage des letzten Schritts (lx, ly, lz) gilt unter der NEUEN Rumpfmatrix (nach
   * `stepSeaShips`): so bewegt nur das eigene Laufen die Figur über die Planken (0,0 cm Rutschen in der Ruhe). In der Luft, beim Klettern und bei
   * großen Sprüngen (Teleport) nicht.
   */
  private carryDeck() {
    const f = this.foot, r = this.rider;
    if (!f || !r.on || !r.deck || !r.grounded || !f.fighter.grounded) return;
    const w = r.deck.worldOf(r.lx, r.ly, r.lz, this.riderW);
    const dx = w.x - f.x, dz = w.z - f.z;
    if (!Number.isFinite(dx + dz + w.y) || dx * dx + dz * dz > 4) return;
    f.carry(dx, dz, false);
    f.y = w.y;
  }

  /**
   * 4.9.8c-2: Fuß an seiner Stelle auf der Brücke halten (gleicher Anteil der Länge, gleicher Abstand zur Mittellinie) – die Brücke wird vorher aus
   * den Ankern dieses Schritts neu gerechnet (das Deck hat sich in `stepSeaShips` schon bewegt). In der Luft und bei großen Sprüngen nicht.
   */
  private carryBridge() {
    const f = this.foot, h = this.bridgeHold, b = h.b;
    if (!f || !b || !f.fighter.grounded) return;
    this.composite.update();
    if (!b.ok || b.def.out < 0.98 || !this.composite.bridge(b.def.id)) { h.b = null; return; }
    const fr = b.f, s = h.t * fr.len;
    const dx = fr.ax + fr.ux * s - fr.uz * h.l - f.x, dz = fr.az + fr.uz * s + fr.ux * h.l - f.z;
    if (!Number.isFinite(dx + dz) || dx * dx + dz * dz > 1) { h.b = null; return; }
    f.carry(dx, dz, false);
    f.y = frameHeight(fr, s);
  }

  /**
   * 4.9.8c-1: trockene Rümpfe für den Ozean – das eigene Schiff (und der Prüfrumpf) zuerst, dann die der Kamera nächsten Schiffe bis 160 m.
   * Sinkende und zerteilte Schiffe laufen voll (keine Maske), ebenso Gold-Master-Schiffe in der Fern-Stufe (4.9.8c-5: die vereinfachte Hülle hat keinen
   * Innenraum und liegt am Kiel teils innerhalb der Maske – im Orkan sah man dort einen Spalt). Die Matrix ist die GEZEICHNETE Lage dieses Bilds (`group.matrix`; die Gruppen
   * hängen direkt an der Szene). Nichts Neues je Bild.
   */
  private feedDryHulls() {
    const out = this.dryOut, cand = this.dryCand, cam = this.camera.position;
    cand.length = 0;
    let n = 0;
    const ok = (sh: Ship) => sh.alive && sh.sinking <= 0 && !sh.split && sh.model.group.visible && !sh.farModel;
    const put = (sh: Ship) => {
      if (n >= MAX_DRY) return;
      let spec = this.drySpecs.get(sh);
      const full = !!(sh.look.power && FACTIONS[sh.look.power].ship.fullness);
      // offenes Hauptdeck zwischen den Kastellen (dort endet die Maske an der Deck-Oberfläche)
      const md = sh.model, hl = sh.cls.L / 2, wz0 = md.quarter ? md.quarter.z1 : -hl, wz1 = md.fore ? md.fore.z0 : hl;
      // 4.9.8c-5: Blender-Rumpf (Gold-Master) mit seinem eigenen Unterwasser-Profil
      const gm = !!sh.goldMaster;
      if (!spec || spec.D !== md.deckY || spec.full !== full || spec.hl !== hl || spec.wz0 !== wz0 || spec.wz1 !== wz1 || !!spec.gm !== gm) { spec = dryHullSpec(sh.cls, md.deckY, full, { z0: wz0, z1: wz1 }, gm); this.drySpecs.set(sh, spec); }
      const g = sh.model.group;
      g.updateMatrix();
      out[n].m = g.matrix.elements; out[n].spec = spec; n++;
    };
    if (ok(this.ship)) put(this.ship);
    for (const e of this.naval?.enemies ?? []) {
      const sh = e.ship;
      if (sh === this.ship || !ok(sh)) continue;
      const d = Math.hypot(sh.x - cam.x, sh.z - cam.z) - sh.cls.L * 0.5;
      if (d < 160) cand.push(sh);
    }
    if (cand.length > 1) cand.sort((p, q) => Math.hypot(p.x - cam.x, p.z - cam.z) - Math.hypot(q.x - cam.x, q.z - cam.z));
    for (let i = 0; i < cand.length && n < MAX_DRY; i++) put(cand[i]);
    this.dryN = n;
    // 4.9.8c-2: steht die Kamera im trockenen Inneren eines Rumpfs, prüft die Maske je Pixel auch den kameranahen Rand (Kantenglättung)
    let inside = false;
    for (let i = 0; i < n && !inside; i++) { toHullSpace(out[i].m, cam.x, cam.y, cam.z, this.dryP); inside = dryInside(out[i].spec, this.dryP.x, this.dryP.y, this.dryP.z); }
    this.env.ocean.setDryHulls(out, n, inside);
  }
  /**
   * 4.9.8c-2: Innen-Merkmal der Maske mit der Kamera DIESES Bilds – die Rümpfe stehen vor dem Kamera-Abschnitt fest, die Kamera erst danach
   * (beim Hinabsteigen ins Unterdeck galt sonst ein Bild lang die Kamera über Deck)
   */
  private dryCamCheck() {
    const cam = this.camera.position, out = this.dryOut;
    let inside = false;
    for (let i = 0; i < this.dryN && !inside; i++) { toHullSpace(out[i].m, cam.x, cam.y, cam.z, this.dryP); inside = dryInside(out[i].spec, this.dryP.x, this.dryP.y, this.dryP.z); }
    this.env.ocean.setDryNear(inside);
  }
  private readonly dryP = { x: 0, y: 0, z: 0 };
  private readonly dryOut = Array.from({ length: MAX_DRY }, () => ({ m: [] as ArrayLike<number>, spec: null as unknown as DryHullSpec }));
  private readonly dryCand: Ship[] = [];
  private readonly drySpecs = new WeakMap<Ship, DryHullSpec>();
  /** Zahl der Rümpfe mit Trocken-Maske im letzten Bild (Prüfung) */
  dryN = 0;

  /** Zonen-Ereignisse: nur zu Fuß auf einer Insel ohne Lager (kein Boss, keine Ruine), lebendig und ab Stufe 2 */
  private updateEvents(dt: number) {
    const c = this.combat, f = this.foot;
    if (!c || !f) return;
    const isl = c.activeIsland ?? this.ground.islandAt(f.x, f.z);
    const def = isl ? this.islandDefs[this.ground.islands.indexOf(isl)] : null;
    const allowed = eventAllowed({
      island: isl && def ? def.kind : null, onFoot: f.onFoot, down: f.state === 'down' || this.downT > 0, boarding: !!this.boarding, ownDeck: this.ownDeck,
      campLeft: c.campLeft, raid: !!this.raid, skirmish: !!this.skirmish?.running, kaiser: !!this.kaiserLive?.assaulting, level: c.mods.playerLevel,
    });
    this.events.update(dt, { allowed, combat: c, isl, level: c.mods.playerLevel, faction: this.playerFaction, px: f.x, pz: f.z });
  }

  private updateContext(input: Input) {
    this.contextLabel = null;
    this.contextKey = 'interact';
    // 4.9.8c-3: Schadenskontrolle zuerst (bricht laufende Arbeit selbst ab, sobald die Figur nicht mehr an Deck steht)
    const dmgLabel = this.damageLive.context(input);
    if (!this.player || !this.foot || this.prologue) return;
    const ship = this.ship;
    if (this.mode === 'sail') {
      // Enterhaken, Heranziehen und Gleiten an den Liegeplatz laufen von selbst
      if (this.docking.session) return;
      // 6.0: ein Gegner hat Haken geworfen – die Gegenwehr geht vor
      const ab = this.naval?.aiBoard;
      if (ab?.phase === 'haken') {
        this.contextLabel = `Taue kappen! (noch ${cutsLeft(ab)}×)`;
        if (input.pressed('interact')) { this.naval!.cutRopes(); this.shake = Math.max(this.shake, 0.1); crewThud(0.3, false); }
        return;
      }
      const dock = ship.moored;
      if (dock) {
        // Festgemacht: im Hafen öffnet die Taste das Hafenmenü, sonst geht es über die Gangway an Land (Ablegen steht am Steuerrad)
        if (dock.phase !== 'moored') return;
        const isl = this.ground.islandAt(this.x, this.z, 30 + ship.cls.W);
        const def = isl ? this.islandDefs[this.ground.islands.indexOf(isl)] : null;
        if (def && (def.kind === 'town' || def.kind === 'harbor') && !def.kaiser) {
          this.contextLabel = 'Hafen';
          if (input.pressed('interact')) this.onHarbor(def);
        } else {
          this.contextLabel = 'An Land gehen';
          if (input.pressed('interact')) this.goAshore();
        }
        return;
      }
      const prey = this.naval?.boardable();
      if (prey) {
        this.contextLabel = 'Entern!';
        if (input.pressed('interact')) this.board(prey);
        return;
      }
      // 6.0: Arbeit längsseits (Schatzwrack, Havarist) läuft von selbst; die Plakette zeigt Stand und Hinweis
      const wk = this.seaEvents?.work;
      if (wk && !this.docking.ladderId) { this.contextLabel = wk.label; this.contextKey = 'work'; return; }
      if (this.docking.ladderId) {
        this.contextLabel = 'Anker lichten';
        if (input.pressed('interact')) { this.docking.raiseLadder(); this.onMessage('Anker gelichtet – die Leiter ist eingeholt.'); }
        return;
      }
      // 4.9.8c-1: vor Anker auf der Reede – der Hafen des Stegs bleibt erreichbar (wie vom Liegeplatz)
      const rd = this.docking.reede;
      if (rd) {
        if (rd.phase !== 'anchored') return;
        const pier = this.ground.getNearbyPiers(ship.x, ship.z, 500, this.reedePiers).find((p) => p.id === rd.pierId);
        const isl = pier ? this.ground.islandAt(pier.ax, pier.az, 30) : null;
        const def = isl ? this.islandDefs[this.ground.islands.indexOf(isl)] : null;
        if (def && (def.kind === 'town' || def.kind === 'harbor') && !def.kaiser) {
          this.contextLabel = 'Hafen';
          if (input.pressed('interact')) this.onHarbor(def);
        } else {
          this.contextLabel = 'Ruder verlassen';
          if (input.pressed('interact')) this.goDeck();
        }
        return;
      }
      const reedeAt = this.docking.reedeNear();
      if (reedeAt) {
        if (this.dockLocked()) {
          this.contextLabel = 'Ankern – Orkan!';
          if (input.pressed('interact')) this.onMessage(ORKAN_DOCK_MSG);
          return;
        }
        this.contextLabel = 'Auf Reede ankern';
        if (input.pressed('interact')) this.docking.anchorReede(reedeAt);
        return;
      }
      const berth = this.docking.findBerth();
      if (berth) {
        // 4.9.8a-Final: im Orkan kein Anlegen (Ablegen bleibt erlaubt)
        if (this.dockLocked()) {
          this.contextLabel = 'Anlegen – Orkan!';
          if (input.pressed('interact')) this.onMessage(ORKAN_DOCK_MSG);
          return;
        }
        this.contextLabel = 'Anlegen';
        if (input.pressed('interact')) this.docking.moor(berth);
        return;
      }
      const isl = this.ground.islandAt(this.x, this.z, 30 + ship.cls.W);
      if (isl) {
        const def = this.islandDefs[this.ground.islands.indexOf(isl)];
        if (this.raidContext(def, input)) return;
        if (def?.kaiser && this.kaiserLive && !this.kaiserLive.canLand(def)) {
          // Kaiser-Zitadelle hinter der Seesperre: kein Anlanden, solange die Hafenkette steht
          this.contextLabel = 'Seesperre';
          if (input.pressed('interact')) this.onMessage(this.kaiserLive.landReason(def));
          return;
        }
        if (this.docking.canDropLadder()) {
          this.contextLabel = 'Ankern & Leiter auswerfen';
          if (input.pressed('interact')) this.goAshore();
        } else if ((def?.kind === 'town' || def?.kind === 'harbor') && !def?.kaiser) {
          this.contextLabel = 'Hafen';
          if (input.pressed('interact')) { ship.throttle = 0; this.onHarbor(def); }
        } else {
          this.contextLabel = 'An Land gehen';
          if (input.pressed('interact')) this.goAshore();
        }
      } else {
        // Ruder loslassen: man bleibt am Rad stehen und geht zu Fuß weiter
        this.contextLabel = 'Ruder verlassen';
        if (input.pressed('interact')) this.goDeck();
      }
      return;
    }
    const f = this.foot;
    if (this.docking.isClimbing) return;
    // 4.9.8c-5: Überfahrt im Beiboot läuft – keine andere Taste
    if (this.tenderHop) return;
    {
      const td = this.tenderContextDir(f.x, f.z);
      if (td) {
        this.contextLabel = tenderLabel(td, this.ship.cls.n, this.tenderHarborName());
        if (input.pressed('interact')) this.tenderHop = { dir: td, t: 0, moved: false };
        return;
      }
    }
    // 4.8A: an Bord des Anführers – zurück aufs eigene Schiff
    if (this.rideE) {
      this.contextLabel = 'Zurück an Bord deines Schiffs';
      if (input.pressed('interact')) this.onRideEnd?.();
      return;
    }
    // Leiter in Reichweite (Strickleiter am Ufer, Enterleitern): hinauf oder hinab klettern
    const lad = this.fishing ? null : this.docking.ladderNear(f.x, f.y, f.z);
    if (lad) {
      const coast = lad.id === 'ladder-coast';
      this.contextLabel = lad.atBottom ? (coast ? 'An Bord klettern' : 'Leiter hinaufklettern') : (coast ? 'Zum Ufer hinabklettern' : 'Leiter hinabklettern');
      if (input.pressed('interact')) {
        this.player.play('walk', { fade: 0.15 });
        this.docking.climb(lad.id, lad.atBottom, () => this.player?.play('idle', { fade: 0.2 }));
      }
      return;
    }
    if (this.ownDeck) {
      if (dmgLabel) { this.contextLabel = dmgLabel; this.contextKey = 'talk'; return; }
      const dg = this.deckGround;
      const onOwn = !!dg && dg === this.ownDG;
      const atRail = dg ? dg.railDistance(f.x, f.z) < 0.9 : false;
      if (this.fishing) {
        const fi = this.fishing;
        this.contextLabel = fi.bite > 0 ? 'Einholen!' : 'Angel einholen';
        if (input.pressed('interact')) {
          if (fi.bite > 0) { this.player.play('fishCatch', { restart: true, onDone: () => this.player?.play('idle') }); audio.play('splash'); this.onFish(true); }
          else { this.player.play('idle', { fade: 0.2 }); this.onFish(false); }
          this.fishing = null;
        }
      } else if (input.pressed('talk') && onOwn && !this.boarding && this.threat < 0.1 && this.storyOfficer(f.x, f.y, f.z)) {
        // 6.0 (Geschichte): „Sprechen“ gilt immer dem wartenden Offizier, auch direkt am Steuerrad
        this.talkOfficer();
      } else if (onOwn && !this.boarding && dg!.onQuarter(f.x, f.z, f.y) && dg!.distTo(f.x, f.z, 0, ship.model.helm.z) < 1.5 && !this.officerBefore(f.x, f.y, f.z, dg!.distTo(f.x, f.z, 0, ship.model.helm.z))) {
        // am Steuerrad: festgemacht = Ablegen (Gangway und Taue werden eingeholt), vor Anker = Anker lichten, sonst ans Steuer
        this.contextLabel = ship.moored ? 'Ablegen' : this.docking.ladderId ? 'Anker lichten' : 'Ans Steuer';
        if (input.pressed('interact')) {
          if (ship.moored) this.docking.castOff();
          else if (this.docking.ladderId) { this.docking.raiseLadder(); this.onMessage('Anker gelichtet – die Leiter ist eingeholt.'); }
          this.toHelm();
        }
      } else if (onOwn && !this.boarding && this.threat < 0.1 && this.storyOfficer(f.x, f.y, f.z)) {
        // 6.0 (Geschichte): ein Offizier an Deck hat etwas zu sagen
        this.contextLabel = `Sprechen: ${this.officerWaits!.name}`; this.contextKey = 'talk';
        if (input.pressed('interact')) this.talkOfficer();
      } else if (onOwn && !this.boarding && dg!.inCabin && this.onMirror && dg!.distTo(f.x, f.z, cabinMirrorX(ship.model.quarter.doorHalf), ship.model.quarter.cabin.zB) < CABIN_MIRROR.reach) {
        // 6.0: Spiegel neben der Kajütentür – Kleiderschrank und Aussehen
        this.contextLabel = 'Spiegel (Aussehen)';
        if (input.pressed('interact')) this.onMirror();
      } else if (onOwn && !this.boarding && dg!.inCabin && this.onCrewTable) {
        // 5.0a: Kartentisch der Kajüte – Offiziere, Moral, Mannschaft (die Kamera beugt sich erst über den Tisch)
        this.contextLabel = 'Kartentisch (Crew)';
        if (input.pressed('interact') && this.tableT <= 0) { this.crewTableFocus(true); this.tableT = 0.45; }
      } else if (this.boarding && onOwn && !this.boardWon && !this.boardRetreat) {
        this.contextLabel = 'Rückzug: Brücken einholen';
        if (input.pressed('interact')) { this.boardRetreat = true; this.onMessage('Rückzug! Die Brücken werden eingeholt.'); }
      } else if (atRail && onOwn && !this.boarding && this.threat < 0.1) {
        this.contextLabel = 'Angeln';
        if (input.pressed('interact')) {
          this.fishing = { wait: 2.5 + Math.random() * 5, bite: 0 };
          this.player.play('fishCast', { restart: true, onDone: () => this.player?.play('fishIdle', { fade: 0.2 }) });
          audio.play('whoosh', 0.6);
        }
      }
    } else {
      // Schatzsuche (4.5C): die Truhe erst bergen, wenn die Schatzjäger vertrieben sind
      const hc = this.huntChest;
      if (hc && Math.hypot(hc.x - f.x, hc.z - f.z) < HUNT.claimR) {
        if ((this.combat?.tagLeft(hc.tag) ?? 0) > 0) { this.contextLabel = 'Erst die Schatzjäger vertreiben!'; return; }
        this.contextLabel = 'Schatztruhe bergen';
        if (input.pressed('interact')) {
          this.player.play('pickup', { restart: true, onDone: () => this.player?.play('idle') });
          this.fx?.shockwave(new Vector3(hc.x, f.y, hc.z), 3, '#E3B04B');
          this.dust.emit(30, hc.x, f.y + 0.3, hc.z, { speed: 3, up: 5, life: 1, color: DIG_COL });
          this.huntChest = null;
          this.huntView?.hideChest();
          this.seaEvents?.huntClaim(hc.evId);
        }
        return;
      }
      // 6.0: Beutekiste eines gestürmten Außenpostens
      const loot = this.skirmish?.chestLabel(f.x, f.z);
      if (loot) {
        this.contextLabel = loot;
        if (input.pressed('interact') && this.skirmish!.openChest()) this.player.play('pickup', { restart: true, onDone: () => this.player?.play('idle') });
        return;
      }
      const cr = this.crystal && Math.hypot(this.crystal.x - f.x, this.crystal.z - f.z) < 3.2 && !this.combat?.hostilesLeft ? this.crystal : null;
      const dig = this.life?.digs.find((dd) => Math.hypot(dd.x - f.x, dd.z - f.z) < 2.6);
      if (cr) {
        this.contextLabel = 'Faji-Kristall erwecken';
        if (input.pressed('interact')) {
          this.player.play('interact', { restart: true, loop: false, onDone: () => this.player?.play('idle') });
          this.fx?.shockwave(new Vector3(cr.x, f.y, cr.z), 8, '#C77DFF');
          this.sparks.emit(60, cr.x, cr.y, cr.z, { speed: 7, up: 6, life: 1.2, color: CRYSTAL_COL, spread: 0.5 });
          cr.mesh.removeFromParent();
          this.crystal = null;
          this.onCrystal(cr.id);
        }
        return;
      }
      // 5.0b: Hafenmeister am Tresen – [E] richtet die Kamera auf den Stand und öffnet Flotte & Werft
      const hm = this.harborMaster;
      if (hm && this.onHarborMaster && hm.holder.visible && !dig && hm.counterDist(f.x, f.z) < HARBOR_MASTER.talkR && Math.abs(f.y - hm.y) < 1.6) {
        // 6.0: steht eine Szene der Geschichte an, spricht er zuerst
        const wait = this.storyWaits('hafenmeister');
        if (wait) {
          this.contextLabel = `Sprechen: ${wait.name}`; this.contextKey = 'talk';
          if (input.pressed('interact') || input.pressed('talk')) { this.beginTalk(harborPartner(hm)); this.onStoryTalk('hafenmeister'); }
          return;
        }
        this.contextLabel = HARBOR_MASTER.prompt;
        if (input.pressed('interact') && this.harborT <= 0) { this.harborFocus(true); this.harborT = 0.45; }
        return;
      }
      const npc = this.talkables(f.x, f.z, 3.2)[0]?.npc;
      if (dig) {
        this.contextLabel = 'Graben';
        if (input.pressed('interact')) {
          this.player.play('pickup', { restart: true, onDone: () => this.player?.play('idle') });
          this.fx?.shockwave(new Vector3(dig.x, f.y, dig.z), 3, '#E3B04B');
          this.dust.emit(30, dig.x, f.y + 0.3, dig.z, { speed: 3, up: 5, life: 1, color: DIG_COL });
          this.life?.removeDig(dig);
          this.onDig(dig.island);
        }
      } else if (npc?.townDef) {
        this.contextLabel = `Sprechen: ${npc.townDef.name}`; this.contextKey = 'talk';
        if (input.pressed('interact') || input.pressed('talk')) {
          // 4.9.8b: die Person bleibt stehen und dreht sich ruhig zur Spielfigur (kein Sprung, keine Geste aus der Clip-Kiste)
          this.talkNpc = npc;
          this.beginTalk(townPartner(npc));
          this.onTalk(npc.townDef);
        }
      }
    }
  }

  /** Inseln in der Nähe und geräumte Lager melden (für Aufträge) */
  private updateWorldEvents() {
    // 4.7A: die Prolog-Bühne auf hoher See entdeckt nichts und betritt keine Region (Seekarte, Musik und Wetter gehören dem Spielstand)
    if (this.prologue) return;
    // Ankunft an der echten Küstenlinie messen (wie das Hafenmenü), nicht an einem Kreis – sonst ließ sich bei
    // langgestreckten Inseln der Hafen öffnen, bevor die Ankunft zählte
    const isl = this.ground.islandAt(this.x, this.z, 45);
    let near = isl ? this.ground.islands.indexOf(isl) : -1;
    if (near < 0) near = this.islandDefs.findIndex((d) => Math.hypot(d.x - this.x, d.z - this.z) < d.r + 45);
    const id = near >= 0 ? this.islandDefs[near].id : null;
    // Inseln entdecken (Sichtweite wie in 1.0, Ausguck weiter) und Schilder zeigen
    const px = this.mode === 'foot' && this.foot ? this.foot.x : this.x, pz = this.mode === 'foot' && this.foot ? this.foot.z : this.z;
    // Entdecken geht über die Daten der Inseln (auch unter ACTIVE_HIGH), das Schild gehört zur Darstellung und gibt es nur, solange die Insel steht.
    // Reichweite (world/mapDiscovery.ts): normale Inseln ab 1 600 m Küstenabstand (Ausguck weiter), Geheim-Inseln erst ab 1 400 m
    for (let k = 0; k < this.slots.length; k++) {
      const sp = this.slots[k].spec, id2 = sp.def.id;
      const d = Math.hypot(sp.x - px, sp.z - pz);
      if (!this.discovered.has(id2) && d - sp.r <= seeRange(sp.def, this.rangeMult)) { this.discovered.add(id2); this.onDiscover(id2); }
      const lab = this.slots[k].vis?.label;
      if (lab) lab.visible = !this.raid && this.discovered.has(id2) && d < 760 && d > sp.r + 25;
    }
    const reg = regionAt(this.x, this.z);
    if (reg.id !== this.lastRegion) { this.lastRegion = reg.id; this.onEnterRegion(reg); }
    if (id && id !== this.lastIsland) this.onEnterIsland(this.islandDefs[near]);
    this.lastIsland = id;
    const c = this.combat;
    if (c?.activeIsland && !this.boarding) {
      // nur Lager-Gegner zählen (Gegner eines Weltereignisses nicht: sie dürfen „Insel befreit“ nicht auslösen)
      const left = c.campLeft;
      if (this.campQuiet > 0) { this.campQuiet -= 1 / 60; this.hostilesBefore = left; }
      else if (left === 0 && this.hostilesBefore > 0) {
        const def = this.islandDefs[this.ground.islands.indexOf(c.activeIsland)];
        if (def) { this.onIslandCleared(def.id); this.overlay?.showBanner('Insel befreit!', def.name); }
      }
      this.hostilesBefore = left;
    } else this.hostilesBefore = 0;
    // Treibgut einsammeln
    if (this.mode === 'sail' && this.life) {
      for (const k of this.life.collect(this.x, this.z, this.ship.cls.W + 9)) {
        if (k === 'raft') { this.onRescue(); this.later(60, () => this.spawnFloaterSomewhere('raft')); }
        else { this.onBottle(); this.later(90, () => this.spawnFloaterSomewhere('bottle')); }
      }
    }
  }

  /** Auf dem eigenen Deck unterwegs (wie in 1.0) */
  private ownDeck = false;

  /**
   * Stege: das Schiff legt seitlich an. Die Hülle (Rechteck aus Länge und Breite) wird von der Stegkante abgehalten, nicht mehr
   * ruckartig gestoppt: das Schiff gleitet daran entlang, dreht sich sanft parallel zum Steg und verliert nur wenig Fahrt.
   */
  private collidePiers(s: Ship) {
    // Broadphase (4.3A): nur die Stege in Hüllennähe
    const near = this.ground.getNearbyPiers(s.x, s.z, s.cls.W * 0.5 + 1, this.nearPiers);
    for (let pi = 0; pi < near.length; pi++) {
      const p = near[pi];
      const vx = p.bx - p.ax, vz = p.bz - p.az;
      const len = Math.hypot(vx, vz) || 1;
      const ux = vx / len, uz = vz / len;
      const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
      let worst = 0, wnx = 0, wnz = 0;
      for (const k of PIER_PROBES) {
        const px = s.x + fx * s.cls.L * k, pz = s.z + fz * s.cls.L * k;
        const t = clamp01(((px - p.ax) * ux + (pz - p.az) * uz) / len);
        const cx = p.ax + vx * t, cz = p.az + vz * t;
        let dx = px - cx, dz = pz - cz;
        let d = Math.hypot(dx, dz);
        const min = p.hw + s.cls.W * 0.5 + 0.35;
        if (d >= min) continue;
        if (d < 1e-3) { dx = -uz; dz = ux; d = 1; }
        const pen = min - d;
        if (pen > worst) { worst = pen; wnx = dx / d; wnz = dz / d; }
      }
      if (worst <= 0) continue;
      s.x += wnx * worst;
      s.z += wnz * worst;
      // Fahrt nur so weit bremsen, wie das Schiff auf die Kante zuhält
      const into = Math.max(0, -(fx * wnx + fz * wnz)) * Math.sign(s.speed || 1);
      s.speed *= 1 - 0.35 * Math.min(1, into * 1.2) - 0.01;
      // sanft parallel zum Steg drehen
      let target = Math.atan2(ux, uz);
      let da = wrapAngle(target - s.heading);
      if (Math.abs(da) > Math.PI / 2) { target += Math.PI; da = wrapAngle(target - s.heading); }
      s.heading += da * Math.min(0.06, 0.02 + worst * 0.05);
    }
  }

  /** 4.9.8c-5: steht ein Läufer im Rumpfgrundriss eines Decks, dessen Schiff nicht sinkt? (dann gibt es dort kein Meer unter den Füßen) */
  private onFloatingDeck(x: number, z: number, y: number): boolean {
    const dk = this.composite.deckAtPoint(x, z, y);
    if (!dk) return false;
    const id = dk.shipId;
    if (this.ship.entityId === id) return this.ship.sinking <= 0;
    for (const e of this.naval?.enemies ?? []) if (e.ship.entityId === id) return e.ship.sinking <= 0;
    return true;
  }

  /** Deck des eigenen Schiffs; wird beim Umbau des Schiffs neu angelegt */
  private ownDeckGround(): DeckGround {
    if (!this.ownDG) { this.ownDG = new DeckGround(this.ship); this.composite.setDecks(this.ownDG, this.preyDG); }
    return this.ownDG;
  }

  /** 5.0a: Crew anschließen (Game, einmal) – das Deckleben entsteht hier, die Figuren füllt es selbst nach dem Laden auf */
  attachCrew(cmd: CrewCommand) {
    this.crewCmd = cmd;
    this.crewDeck ??= new CrewDeck(this.crewDeckHost(), cmd);
  }

  /** 5.0a: Spieler an Bord des eigenen Schiffs (am Steuer oder zu Fuß an Deck) – dort gelten die Crew-Befehle F1 – F4 */
  crewPresent(): boolean {
    return !this.prologue && !this.title.active && (this.mode === 'sail' || (this.mode === 'foot' && this.ownDeck)) && this.ship.alive && this.ship.sinking <= 0;
  }

  /** 5.0a: Mitspieler, die an Deck des eigenen Schiffs mitfahren (Vorrang Spieler > Offiziere > Matrosen) */
  crewRiders(): number { return this.mmoLive?.ridersMine() ?? 0; }

  private crewDeckHost(): CrewDeckHost {
    const w = this;
    const dl = { lx: 0, ly: 0, lz: 0 };
    return {
      scene: w.scene,
      outline: w.outlineNpcs,
      assets: () => w.assets,
      ship: () => w.ship,
      // 5.0a: am Steuer gibt es noch kein Deck-Boden-Objekt (es entsteht sonst erst beim Betreten des Decks) – darum hier anlegen lassen
      deck: () => w.ownDeckGround(),
      show: () => !w.prologue && !w.title.active && w.gates.presence && !(w.crewCmd?.isDormant() ?? true) && w.ship.alive && w.ship.sinking <= 0 && !!w.ship.model.gm,
      player: (out) => {
        if (w.mode !== 'foot' || !w.ownDeck || !w.ownDG || w.deckGround !== w.ownDG) return false;
        const f = w.foot;
        if (!f) return false;
        w.ownDG.localOf(f.x, f.z, f.y, dl as never);
        out.lx = dl.lx; out.lz = dl.lz;
        const zn = w.ownDG.zoneAt(f.x, f.z, f.y);
        out.zone = zn === 3 ? 3 : zn === 1 ? 1 : 0;
        return true;
      },
      atHelm: () => w.mode === 'sail',
      camera: () => w.camera.position,
      figureDist: () => w.figureDist,
      ground: (x, z, y) => { const h = w.groundProxy.height(x, z, y); return Number.isFinite(h) ? h : y; },
      warm: (o) => w.warmHook?.(o),
      vfx: () => w.cataclysm.vfx,
      foes: (x, z, r, out) => (w.naval ? w.naval.cataclysmShips(x, z, r, out) : 0),
      railHit: (e, dmg) => { w.naval?.cataclysmHit(e, dmg, w.ship.penTier); },
      heal: (k) => { const s = w.ship; if (s.alive && s.sinking <= 0) s.hull = Math.min(s.maxHull, s.hull + k * s.maxHull); },
      captainArchetype: () => w.crewArchetype(),
      level: () => w.crewLevel(),
      // 5.0a-4: Entern aus dem echten Enter-System (Sitzung, Brücken, Feindschiff, Verteidiger)
      boarding: (out) => {
        const ses = w.docking.session, e = w.boarding;
        if (!ses || !e || !w.preyDG) return false;
        out.phase = ses.phase; out.prey = e; out.preyDeck = w.preyDG; out.done = w.boardWon || w.boardRetreat;
        out.n = 0;
        for (const b of w.docking.bridgeList) {
          const rt = w.composite.bridge(b.id);
          if (!rt) continue;
          const i = out.n++;
          out.ids[i] = b.id; out.kinds[i] = b.kind === 'ladder' ? 'ladder' : 'plank';
          out.ownA[i] = rt.def.a.ref === 'ship' && rt.def.a.shipId === w.ship.entityId;
          out.ok[i] = rt.ok && rt.def.out > 0.98;
        }
        return true;
      },
      bridgeEnds: (id, out) => {
        const rt = w.composite.bridge(id);
        if (!rt || !rt.ok) return false;
        const f = rt.f;
        out.ax = f.ax; out.ay = f.ay; out.az = f.az; out.bx = f.bx; out.by = f.by; out.bz = f.bz;
        return true;
      },
      boardFoes: (out) => {
        out.length = 0;
        const c = w.combat;
        if (!c || !w.boarding) return 0;
        for (const e of c.enemies) if (e.alive) out.push(e);
        return out.length;
      },
      boardHit: (e, dmg, dx, dz) => { w.combat?.allyHit(e, dmg, dx, dz, '#e8d9b0', dmg > 18); },
      healPlayer: (k) => { const f = w.foot; if (f && f.hp > 0) f.hp = Math.min(f.maxHp, f.hp + k * f.maxHp); },
    };
  }

  /** 4.9.8c-3: Anschluss der Schadenskontrolle (nur Rückrufe; die Schicht hält keinen Welt-Zustand fest) */
  private damageHost(): DamageLiveHost {
    return {
      ship: () => this.ship,
      foot: () => this.foot,
      player: () => this.player,
      onOwnDeck: () => this.mode === 'foot' && this.ownDeck && !!this.ownDG && this.deckGround === this.ownDG && !this.fishing && !this.docking.isClimbing
        && this.downT <= 0 && !this.prologue && this.cinematic <= 0,
      aboard: () => !this.prologue && (this.mode === 'sail' || (this.mode === 'foot' && this.ownDeck)) && this.ship.sinking <= 0,
      railDistance: (x, z) => (this.ownDG ? this.ownDG.railDistance(x, z) : 99),
      camera: () => this.camera.position,
      heightAt: (x, z) => this.env.heightAt(x, z),
      fury: () => this.env.weather.p.fury,
      frozen: () => this.damageFrozen(),
      // 4.9.8c-5: auch vor Anker auf der Reede (Linienschiff, Leviathan) lenzt die Hafenmannschaft – sie rudert mit dem Beiboot herüber
      // 6.0: stürmt der Kapitän einen Posten oder eine Festung, hält die Ankerwache das Schiff derweil über Wasser
      docked: () => !!this.ship.moored || this.docking.reede?.phase === 'anchored' || (this.mode === 'foot' && !this.ownDeck && (!!this.raid || !!this.skirmish?.running || !!this.kaiserLive?.assaulting)),
      spray: this.spray,
      dust: this.dust,
      sparks: this.sparks,
      debris: this.debris,
      kick: (dx, dz, k) => this.hitShake.impulse(dx, 0, dz, k),
      shake: (k) => { this.shake = Math.max(this.shake, k); },
      message: (t) => this.onMessage(t),
      netSend: (d) => this.mmoLive?.client?.shipDamage(d),
    };
  }

  /**
   * 4.9.8c-3: Prüf-Helfer für `?schaden` (versteckt): `__schaden.hit(stufe, sockel?)` schlägt ein Leck der Stufe 1 – 3 (mit Splittern, Klang,
   * Kamera-Stoß), `patch(sockel?)` flickt sofort (Brett bleibt), `bilge(prozent)`, `bucket()` = voller Eimer in der Hand, `stand(ort)` stellt die Figur
   * an die Pumpe, die Kiste, ein Leck oder ins Unterdeck, `sink()` = vollgelaufen, `state()` liest den Zustand.
   */
  private installDamageQa() {
    const w = this;
    const v = new Vector3();
    const sockOf = (i: number) => {
      const s = w.ship, d = s.hullDamage;
      if (i >= 0) return i;
      let best = -1;
      for (let k = 0; k < d.n; k++) if (!d.levels[k] && !d.isPatched(k) && (best < 0 || s.damageSockets[k].row < s.damageSockets[best].row)) best = k;
      return best;
    };
    (window as unknown as { __schaden: unknown }).__schaden = {
      hit(stage = 1, i = -1) {
        const s = w.ship, d = s.hullDamage, k = sockOf(i);
        if (k < 0) return -1;
        const sk = s.damageSockets[k];
        for (let n = 0; n < 4 && d.levels[k] < Math.max(1, Math.min(3, stage)); n++) s.breach(v.set(sk.x, sk.y, sk.z), 1);
        return k;
      },
      patch(i = -1) {
        const d = w.ship.hullDamage;
        for (let k = 0; k < d.n; k++) if ((i < 0 || k === i) && d.levels[k]) { d.planks = Math.max(d.planks, 2); d.repairTick(k, 9, null); }
        return d.scarCount();
      },
      bilge(pct: number) { w.ship.hullDamage.bilge = Math.max(0, Math.min(100, pct)); return w.ship.hullDamage.bilge; },
      bucket() { w.damageLive.bucket = 2; return true; },
      sink() { w.ship.hullDamage.bilge = 100; return w.damageLive.wantsSink(); },
      reset() { w.damageLive.cancel(); w.ship.resetDamage(); w.damageLive.hand.planks = 0; },
      stand(where: 'pump' | 'crate' | 'lower' | 'breach' | 'grate', i = -1) {
        const s = w.ship, f = w.foot, pts = s.damagePoints;
        if (!f) return false;
        if (w.mode === 'sail') w.goDeck();
        let lx = 0, ly = s.model.deckY, lz = 0, look = 0;
        if (where === 'pump') { const pp = pts.pumps[Math.max(0, i)] ?? pts.pump; if (!pp) return false; lx = pp.x; ly = pp.y; lz = pp.z; look = Math.atan2(pp.pivot[0] - lx, pp.pivot[2] - lz); }
        else if (where === 'crate') { lx = pts.planks.x; ly = pts.planks.y; lz = pts.planks.z; look = Math.atan2(pts.planks.base[0] - lx, pts.planks.base[2] - lz); }
        else if (where === 'lower') { ly = pts.breach.floorY; lz = -4; }
        else if (where === 'grate') { lz = 4.7; }
        else {
          const k = i >= 0 ? i : s.hullDamage.levels.findIndex((q) => q > 0);
          const sk = s.damageSockets[Math.max(0, k)];
          const nx = sk.in[0], nz = sk.in[2], l = Math.hypot(nx, nz) || 1;
          lx = sk.inner[0] + (nx / l) * 0.6; lz = sk.inner[2] + (nz / l) * 0.6; ly = pts.breach.floorY;
          look = Math.atan2(sk.inner[0] - lx, sk.inner[2] - lz);
        }
        s.model.group.updateWorldMatrix(true, false);
        v.set(lx, ly, lz).applyMatrix4(s.model.group.matrixWorld);
        f.place(v.x, v.z, s.heading + look, w.groundProxy);
        f.y = v.y; f.prev.y = v.y;
        w.footYaw = s.heading + look;
        return true;
      },
      state() {
        const s = w.ship, d = s.hullDamage, L = w.damageLive;
        return { levels: Array.from(d.levels.subarray(0, d.n)), patched: d.patched, bilge: d.bilge, inflow: d.lastInflow, planks: d.planks, hand: L.hand.planks,
          task: L.task, progress: L.progress, bucket: L.bucket, frozen: s.damageEnv.frozen, sinking: s.sinking, label: w.contextLabel, key: w.contextKey,
          stats: { ...L.stats }, mode: w.mode, ownDeck: w.ownDeck, landed: w.landed };
      },
    };
  }

  /**
   * 4.9.8c-7 Admin-Menü „Schadens-Test (Lecks)“: `n` Lecks der Stufe 2 an den tiefsten freien Sockeln des eigenen Rumpfs – derselbe Weg wie ein
   * Kugeltreffer (`Ship.breach`, Funken, Klang, Wasser über den Schadens-Ablauf). Der Hafenschutz bleibt: am Steg dringt kein Wasser ein.
   * Rückgabe: Zahl der neuen Lecks und ob gerade Hafenschutz gilt.
   */
  adminLeaks(n = 2, level = 2): { made: number; frozen: boolean; zone: number } {
    const s = this.ship, d = s.hullDamage;
    if (this.prologue || !s.alive || s.sinking > 0) return { made: 0, frozen: true, zone: 0 };
    let made = 0;
    for (let i = 0; i < n; i++) {
      let best = -1;
      for (let k = 0; k < d.n; k++) if (!d.levels[k] && !d.isPatched(k) && (best < 0 || s.damageSockets[k].row < s.damageSockets[best].row)) best = k;
      if (best < 0) break;
      const sk = s.damageSockets[best];
      for (let t = 0; t < 6 && d.levels[best] < level; t++) s.breach(LEAK_AT.set(sk.x, sk.y, sk.z), 1);
      if (d.levels[best] > 0) made++;
      else break;
    }
    return { made, frozen: this.damageFrozen(), zone: s.damagePoints.breach.zone };
  }

  /** 4.9.8c-3: Schadenspaket eines Mitspielers – Lecks, Flickbretter und Bilge seines Schiffs (Kopie: kein eigener Zufluss, keine Obergrenze) */
  applyPeerDamage(from: string, d: ShipDamageNet) {
    const e = this.mmoLive?.shipOf(from);
    if (!e) return;
    e.ship.damageEnv.frozen = true;
    e.ship.damageEnv.cap = 100;
    e.ship.hullDamage.applyNet(d);
    this.damageLive.stats.applied++;
  }

  /**
   * 4.9.8c-3: Hafenschutz – kein Zufluss und kein Untergang am Ankerglück-Steg (Umkreis 550 m), festgemacht oder vor Anker an jedem Steg, im
   * Entern und im Prolog. `?schaden` hebt den Schutz in Ankerglück auf (Prüfung).
   */
  private damageFrozen(): boolean {
    if (this.prologue) return true;
    const s = this.ship;
    if (s.moored || this.docking.ladderId || this.docking.session || (this.boarding && !this.boardWon)) return true;
    if (this.damageQa) return false;
    return Math.hypot(s.x - ANKER_CENTER.x, s.z - ANKER_CENTER.z) < ANKER_CENTER.guard;
  }

  /** 4.9.8c-3: vollgelaufen – das Schiff geht unter (Bilge 100 %), auch wenn der Rumpf noch hält */
  private floodSink() {
    const s = this.ship;
    if (s.sinking > 0) return;
    s.sinking = 0.01;
    audio.play('sink', 1, s);
    this.debris.wreck(s.x, s.z, s.cls.L * 0.5, s.cls.W, s.heading, s.look.hull);
    this.shake = Math.max(this.shake, 0.7);
    this.onMessage('Das Schiff ist vollgelaufen – es sinkt!');
  }

  /**
   * 4.9.8c-3: Untergang des eigenen Schiffs – die Figur löst sich sauber aus dem Schiffsraum ins freie Wasser (am Steuer erst an Deck): auf der Seite,
   * die oben bleibt, 4 m vor der Bordwand; Deck-Bindung, Brücken-Halt, Angel, Eimer und Hammer enden. Am Ende rettet `teleportHome` nach Ankerglück.
   */
  private releaseFromSinking() {
    this.sinkReleased = true;
    const f = this.foot, s = this.ship;
    this.damageLive.cancel();
    if (!f || !this.player || this.docking.session || this.boarding) return;
    if (this.mode === 'sail') this.goDeck();
    else if (!this.ownDeck) return;
    const side = s.sinkHighSide || 1, ch = Math.cos(s.heading), sh = Math.sin(s.heading);
    // Lage längs des Rumpfs behalten (im vorderen oder hinteren Drittel springt man dort über Bord)
    const lz = Math.max(-s.cls.L * 0.3, Math.min(s.cls.L * 0.3, (f.x - s.x) * sh + (f.z - s.z) * ch));
    const lx = side * (s.cls.W * 0.5 + 4);
    const wx = s.x + lx * ch + lz * sh, wz = s.z - lx * sh + lz * ch;
    this.ownDeck = false; this.landed = true; this.footIsland = null; this.deckGround = null; this.fishing = null;
    this.forgetRider();
    f.place(wx, wz, Math.atan2(wx - s.x, wz - s.z), this.groundProxy);
    this.footYaw = f.yaw;
    this.setSailFade(s, false);
    const y = this.env.heightAt(wx, wz);
    this.spray.emit(24, wx, y + 0.2, wz, { speed: 2.6, up: 4.5, life: 1, color: FOAM_COL, spread: 0.6 });
    audio.play('splash', 1, { x: wx, z: wz });
    this.onMessage('Über Bord! Schwimm weg vom sinkenden Schiff.');
  }

  /** 6.0: gemerkte Lage auf Deck und Brücke vergessen (die Figur wird neu aufgestellt und nicht mitgenommen) */
  private forgetRider() {
    const r = this.rider;
    r.on = false; r.deck = null; r.flip = 0; r.fresh = true;
    this.bridgeHold.b = null;
  }

  private goDeck() {
    if (!this.player || !this.foot) return;
    this.ownDeck = true;
    this.landed = false;
    this.ship.throttle = 0;
    const dg = this.ownDeckGround();
    this.deckGround = dg;
    this.scene.add(this.player.holder);
    // Der Steuermann bleibt am Steuerrad stehen (kein Versetzen): von dort läuft man selbst die Treppe hinunter aufs Hauptdeck
    const start = dg.world(0, this.ship.model.helm.z - 0.15);
    this.footDist = FOOT_DIST_REF;
    this.footPitch = FOOT_CAM.pitch;
    // 6.0: die Merkstelle vom letzten Gang an Deck verwerfen – lag sie unter 2 m entfernt, zog `carryDeck` die Figur im nächsten Schritt dorthin zurück
    this.forgetRider();
    this.foot.place(start.x, start.z, this.ship.heading, this.groundProxy);
    this.foot.onFoot = true;
    this.footYaw = this.ship.heading;
    this.setSailFade(this.ship, true);
    this.setMode('foot');
  }

  private toHelm() {
    this.ownDeck = false;
    this.landed = false;
    this.deckGround = null;
    this.fishing = null;
    if (this.foot) this.foot.onFoot = false;
    this.setSailFade(this.ship, false);
    this.setMode('sail');
  }

  /**
   * Segel, die die Sicht verdecken könnten. 4.9.8c-8: an Deck (und beim Entern) bleiben die Segel voll sichtbar; nur ein Tuch, das wirklich
   * zwischen Kamera und Figur hängt, blendet weich auf `SAIL_SIGHT.ghost` ab (`updateSailSight` je Bild). `all` = alle Tücher (Draufsicht
   * am Steuer, dort verdecken sie das ganze Deck).
   */
  private setSailFade(ship: Ship, fade: boolean, all = false) {
    if (ship === this.ship) this.sailFaded = fade;
    if (fade) this.sailSight.set(ship, all); else this.sailSight.delete(ship);
    if (!fade) for (const s of ship.model.sails) this.sailOpacity(s, 1);
    else if (all) for (const s of ship.model.sails) this.sailOpacity(s, SAIL_SIGHT.ghost);
  }

  /**
   * Deckkraft eines Segels; `transparent` wechselt nur an der Schwelle (sonst jedes Bild ein `needsUpdate`).
   * 4.9.8c-8: ein durchscheinendes Segel schreibt weiter Tiefe – ohne Tiefe hielt die Tiefenunschärfe das Tuch für Himmel und
   * verschmierte es zu einem dunklen, verwaschenen Kasten (Hafenhimmel); alles dahinter ist zu diesem Zeitpunkt schon gezeichnet.
   */
  private sailOpacity(s: Mesh, op: number) {
    const m = s.material as { transparent: boolean; opacity: number; depthWrite: boolean; needsUpdate: boolean };
    m.opacity = op;
    const see = op < 0.995;
    if (m.transparent !== see) { m.transparent = see; m.depthWrite = true; m.needsUpdate = true; }
  }

  /**
   * 4.9.8c-8: je Bild für Schiffe im Sicht-Modus: Strecke Kamera → Kopf der Figur gegen die Segelfläche (lokal: Rechteck sw × sh um
   * die Segelmitte, Bauch bis `SAIL_SIGHT.depth`); getroffene Tücher blenden ab, freie wieder auf.
   */
  private updateSailSight(cam: PerspectiveCamera, frameDt: number) {
    if (!this.sailSight.size) return;
    const head = this.focus;
    const k = Math.min(1, frameDt * SAIL_SIGHT.rate);
    for (const [ship, all] of this.sailSight) {
      if (all) continue;
      for (const s of ship.model.sails) {
        const sw = (s.userData.sw as number) ?? 4, sh = (s.userData.sh as number) ?? 4;
        s.updateWorldMatrix(true, false);
        _sailInv.copy(s.matrixWorld).invert();
        _sailA.copy(cam.position).applyMatrix4(_sailInv);
        _sailB.copy(head).applyMatrix4(_sailInv);
        let hit = false;
        const d = SAIL_SIGHT.depth;
        // Strecke gegen die Platte |z| ≤ d schneiden und den Abschnitt gegen das Rechteck prüfen
        const dz = _sailB.z - _sailA.z;
        let t0 = 0, t1 = 1;
        if (Math.abs(dz) < 1e-6) { if (Math.abs(_sailA.z) > d) t1 = -1; }
        else { const ta = (-d - _sailA.z) / dz, tb = (d - _sailA.z) / dz; t0 = Math.max(0, Math.min(ta, tb)); t1 = Math.min(0.97, Math.max(ta, tb)); }
        if (t1 > t0) {
          for (let i = 0; i <= 4 && !hit; i++) {
            const t = t0 + ((t1 - t0) * i) / 4;
            const x = _sailA.x + (_sailB.x - _sailA.x) * t, y = _sailA.y + (_sailB.y - _sailA.y) * t;
            hit = Math.abs(x) < sw * 0.5 && Math.abs(y) < sh * 0.5;
          }
        }
        const cur = (s.material as { opacity: number }).opacity;
        const want = hit ? SAIL_SIGHT.ghost : 1;
        const next = Math.abs(want - cur) < 0.01 ? want : cur + (want - cur) * k;
        if (next !== cur) this.sailOpacity(s, next);
      }
    }
  }

  /** Ablegen vom Steg (Hafenmenü, Steuerrad); vor Anker: Anker lichten. Nur am Steuer (See-Modus). */
  castOff() {
    if (this.mode !== 'sail') return;
    if (this.ship.moored) this.docking.castOff();
    else if (this.docking.ladderId) { this.docking.raiseLadder(); this.onMessage('Anker gelichtet – die Leiter ist eingeholt.'); }
  }

  /**
   * An Land gehen (Hafenmenü, Kontext-Taste): Liegt das Schiff am Steg, läuft man von Bord über die Gangway. Vor einer Küste ohne Steg
   * fällt der Anker und man lässt die Strickleiter an der ufernäheren Bordseite herab. Sonst muss das Schiff näher heran.
   * Es gibt kein Versetzen: die Figur steht am Steuerrad und geht selbst.
   */
  goAshore() {
    if (this.mode !== 'sail') return;
    {
      // Festungsinseln der Weltmächte und das Marine-Hauptquartier werden belagert, nicht einfach betreten; im Raid gilt die Landungsregel
      const isl0 = this.ground.islandAt(this.x, this.z, 30 + this.ship.cls.W);
      const d0 = isl0 ? this.islandDefs[this.ground.islands.indexOf(isl0)] : undefined;
      if (!this.raid && d0 && this.isRaidIsland(d0) && !this.occupied.has(d0.id)) { this.onRaidRequest(d0); return; }
      // Kaiser-Zitadelle (4.5D): anlanden erst, wenn die Hafenkette gefallen ist
      if (!this.raid && d0?.kaiser && this.kaiserLive && !this.kaiserLive.canLand(d0)) { this.onMessage(this.kaiserLive.landReason(d0)); return; }
      if (this.raid && !this.ship.moored) {
        const l = this.raid.landing(this.x, this.z);
        if (!l.ok) { this.onMessage(l.reason); return; }
      }
    }
    const dock = this.ship.moored;
    if (dock) {
      if (dock.phase !== 'moored') { this.onMessage('Das Schiff legt gerade an …'); return; }
      this.onMessage('Die Gangway ist ausgefahren – lauf an Land.');
      this.goDeck();
      return;
    }
    if (this.docking.ladderId || this.docking.dropLadder()) {
      this.onMessage('Die Strickleiter hängt an der Bordwand – klettere hinab ins flache Wasser.');
      this.goDeck();
      return;
    }
    this.onMessage('Zu weit vom Ufer: lege an einem Steg an oder fahre näher an den Strand heran.');
  }

  /** 6.0 Master-Admin: Spielfigur an Land stellen (Prüfsprung vor eine Festung; das Schiff bleibt vor Anker) */
  adminLand(x: number, z: number, yaw: number): boolean {
    if (!this.player || !this.foot) return false;
    if (this.mode !== 'foot') this.goDeck();
    this.ownDeck = false;
    this.deckGround = null;
    this.foot.place(x, z, yaw, this.groundProxy);
    this.footYaw = yaw;
    this.arriveAshore();
    return true;
  }

  /** 6.0 Master-Admin: nach dem Sprung vor eine Landungsbucht liegt das Schiff ohne Fahrt, Bug zum Strand (mit halbem Segel trieb es sonst an der Küste entlang) */
  adminBay(bx: number, bz: number) {
    const s = this.ship, dx = bx - s.x, dz = bz - s.z;
    if (Math.hypot(dx, dz) > 2) { this.heading = this.seaYaw = s.heading = s.prev.heading = Math.atan2(dx, dz); this.camYaw = 0; }
    this.speed = s.speed = s.throttle = 0;
  }

  /** 6.0 Master-Admin: Kamera in eine Himmelsrichtung drehen (Sonnenaufgang, Mond) */
  faceYaw(yaw: number) { if (this.mode === 'foot') this.footYaw = yaw; else this.camYaw = wrapAngle(yaw - this.seaYaw); }

  /** Die Spielfigur hat Gangway oder Watweg verlassen und steht an Land: Insel-Ereignisse beginnen */
  private arriveAshore(hint: WalkIsland | null = null) {
    const f = this.foot;
    if (!f) return;
    const isl = this.ground.islandAt(f.x, f.z, 8) ?? hint ?? this.ground.islandAt(this.x, this.z, 60);
    this.footIsland = isl;
    this.ownDeck = false;
    this.landed = true;
    this.fishing = null;
    this.setSailFade(this.ship, false);
    if (!isl) return;
    if (this.raid) this.raid.onAshore(this.ship.x, this.ship.z);
    else {
      this.spawnCamp(isl);
      const k = this.ground.islands.indexOf(isl);
      if (k >= 0) this.skirmish?.onAshore(this.islandDefs[k].id);
    }
  }

  // ---------- 4.9.8c-5: Beiboot der Reede ----------

  /** Steg des Beiboots: der Steg der Reede, sonst (Reede-Klasse noch unterwegs) der Hauptsteg der Heimat */
  private tenderPier(): Pier | null {
    const rd = this.docking.reede;
    if (rd) return this.ground.getNearbyPiers(rd.x, rd.z, 500, this.reedePiers).find((p) => p.id === rd.pierId) ?? null;
    return this.ground.getNearbyPiers(HOME_SPAWN.x, HOME_SPAWN.z, 600, this.reedePiers).find((p) => p.id === this.homePierId()) ?? null;
  }

  /** Kennung des Hauptstegs der Heimat (der erste Steg der Stadt Ankerglück) */
  private homePierId(): string | undefined {
    const isl = this.ground.islandAt(HOME_SPAWN.x, HOME_SPAWN.z, 400);
    const k = isl ? this.ground.islands.indexOf(isl) : -1;
    const bp = k >= 0 ? this.slots[k]?.bp : undefined;
    const p0 = bp?.piers[0];
    if (!p0) return undefined;
    return this.ground.getNearbyPiers(p0.bx, p0.bz, 30, this.reedePiers).find((p) => Math.hypot(p.bx - p0.bx, p.bz - p0.bz) < 0.5)?.id;
  }

  /** Name des Hafens am Steg des Beiboots */
  private tenderHarborName(): string {
    const p = this.tenderPier();
    const isl = p ? this.ground.islandAt(p.ax, p.az, 30) : null;
    const def = isl ? this.islandDefs[this.ground.islands.indexOf(isl)] : null;
    return def?.name ?? 'Land';
  }

  /** Welche Überfahrt bietet die Kontext-Taste hier an (Figur zu Fuß)? */
  private tenderContextDir(x: number, z: number): TenderDir | null {
    const rd = this.docking.reede;
    if (!this.tender?.ready || rd?.phase !== 'anchored' || this.raid || this.boarding || this.ship.sinking > 0) return null;
    const sp = this.tenderSpot;
    if (this.landed && sp && Math.hypot(x - sp.standX, z - sp.standZ) < TENDER.reachPier) return 'ship';
    const fr = this.fallreep;
    if (this.ownDeck && fr && this.deckGround === this.ownDG) {
      const s = this.ship, gz = deckGate(s.model, s.cls.L), p = this.ownDeckGround().world(fr.side * deckWalkHalf(s.model, gz), gz);
      if (Math.hypot(x - p.x, z - p.z) < TENDER.reachDeck) return 'shore';
    }
    return null;
  }

  /** Je Logikschritt: Modell anfordern oder freigeben, Boote setzen, Überfahrt vorrücken */
  private updateTender(dt: number) {
    const s = this.ship;
    const want = berthModeOf(s.cls) === 'reede' && !this.raid && !this.prologueRunning && !this.title.active;
    if (want && !this.tender) this.tender = new TenderLive(this.scene);
    this.tender?.setWanted(want);
    if (!want || !this.tender) { this.tenderHop = null; this.tenderFade = 0; this.tenderSpot = null; this.fallreep = null; return; }
    const pier = this.tenderPier();
    this.tenderSpot = pier ? pierTenderSpot(pier) : null;
    const rd = this.docking.reede;
    const anchored = rd?.phase === 'anchored';
    if (!anchored) this.fallreep = null;
    else if (!this.fallreep || this.fallreep.reede !== rd) {
      const dg = this.ownDeckGround(), gz = deckGate(s.model, s.cls.L), hw = s.model.halfWidth(gz);
      const tip = pier ? { x: pier.bx, z: pier.bz } : { x: s.x, z: s.z };
      const side = fallreepSide(tip, dg.world(hw, gz), dg.world(-hw, gz));
      const b = dg.world(side * (hw + TENDER.hullGap + TENDER.halfW), gz);
      this.fallreep = { reede: rd, side, ox: b.x - s.x, oz: b.z - s.z, h0: s.heading };
    }
    const cam = this.camera.position;
    const sp = this.tenderSpot;
    let pierPose: TenderPose | null = null;
    if (sp && Math.hypot(sp.x - cam.x, sp.z - cam.z) < TENDER.show) { const pp = this.tenderPierPose; pp.x = sp.x; pp.z = sp.z; pp.yaw = sp.yaw; pierPose = pp; }
    let sidePose: TenderPose | null = null;
    const fr = this.fallreep;
    if (fr && Math.hypot(s.x - cam.x, s.z - cam.z) < TENDER.show + s.cls.L) {
      const dh = s.heading - fr.h0, c = Math.cos(dh), si = Math.sin(dh), q = this.tenderSidePose;
      // Drehung des Versatzes um die Hochachse (Kurs wächst im Uhrzeigersinn von oben: Bug = (sin h, cos h))
      q.x = s.x + fr.ox * c + fr.oz * si; q.z = s.z - fr.ox * si + fr.oz * c; q.yaw = s.heading;
      sidePose = q;
    }
    this.tender.place(pierPose, sidePose, (x, z) => this.env.heightAt(x, z), this.env.clock);
    const h = this.tenderHop;
    if (!h) { this.tenderFade = 0; return; }
    // abbrechen, wenn die Lage nicht mehr passt (Raid, Untergang, Steuer, Reede weg) – die Blende geht sofort auf
    if (this.mode !== 'foot' || !anchored || s.sinking > 0 || !this.foot) { this.tenderHop = null; this.tenderFade = 0; return; }
    const st = stepTenderHop(h, dt, this.tenderStepOut);
    this.tenderFade = st.fade;
    if (st.move) this.tenderMove(h.dir, pier);
    if (st.done) this.tenderHop = null;
  }

  /** Versetzen in der Mitte der Schwarzphase: an Land auf den Steg bzw. an Deck ans Fallreep (Taste nie mehr als einmal) */
  private tenderMove(dir: TenderDir, pier: Pier | null) {
    const f = this.foot, sp = this.tenderSpot, fr = this.fallreep;
    if (!f) return;
    if (dir === 'shore') {
      if (!sp || !pier) return;
      this.ownDeck = false;
      this.deckGround = null;
      f.place(sp.standX, sp.standZ, sp.standYaw, this.groundProxy);
      this.footYaw = sp.standYaw;
      this.camCutOnce = true;
      this.arriveAshore(this.ground.islandAt(pier.ax, pier.az, 30));
      this.onMessage(`Das Beiboot setzt dich nach ${this.tenderHarborName()} über.`);
    } else {
      if (!fr) return;
      const s = this.ship, dg = this.ownDeckGround(), gz = deckGate(s.model, s.cls.L);
      const p = dg.world(fr.side * (deckWalkHalf(s.model, gz) - 0.25), gz);
      const yaw = Math.atan2(s.x - p.x, s.z - p.z);
      f.place(p.x, p.z, yaw, this.groundProxy);
      this.footYaw = yaw;
      this.deckGround = dg;
      this.camCutOnce = true;
      // `updateWhere` erkennt das eigene Deck unter der Figur und ruft `returnedToShip` (Landgang endet wie über die Gangway)
    }
  }

  /** Die Spielfigur steht nach dem Landgang wieder auf dem eigenen Deck (über Gangway oder Strickleiter) */
  private returnedToShip() {
    this.landed = false;
    this.ownDeck = true;
    this.footIsland = null;
    const c = this.combat;
    if (c?.activeIsland) {
      const idx = this.ground.islands.indexOf(c.activeIsland);
      if (c.hostilesLeft === 0) this.cleared.set(idx, this.env.clock + 300);
      c.leaveIsland();
    }
    this.leaveMega();
    this.kaiserLive?.leaveIsland();
    this.skirmish?.leaveIsland();
    this.events.cancel();
    this.foot?.stopEffects();
    for (const n of this.visitors) n.dispose();
    this.visitors = [];
    if (this.combat) this.combat.allies = [];
    this.setSailFade(this.ship, true);
    this.onMessage('Wieder an Bord. Am Steuerrad kannst du ablegen.');
  }

  // ---------- Besatzung (Insel in der Hand des Spielers) ----------

  /** Rundgänge der Wachen je Festungsinsel (Weltkoordinaten), beim Aufbau der Inseln gesammelt */
  private patrolRoutes = new Map<string, { x: number; z: number }[][]>();
  /** Besetzte Inseln: Flagge des Spielers und die Wachen (nur solange der Spieler in der Nähe ist) */
  private occupied = new Map<string, { look: ShipLook; level: number; garrison: Garrison | null }>();
  isOccupied(id: string) { return this.occupied.has(id); }
  get occupiedIds(): string[] { return [...this.occupied.keys()]; }

  /** Insel besetzen (look = Flagge des Spielers) oder wieder freigeben (null): Banner tauschen, Wachen auf- bzw. abziehen */
  setOccupied(id: string, look: ShipLook | null, level = 15) {
    const had = this.occupied.get(id);
    if (!look) {
      if (had) { had.garrison?.dispose(); this.occupied.delete(id); }
      // zurück an den Herrn der Insel (bei einem Besitzerwechsel dessen Banner)
      const def = this.islandDefs.find((d) => d.id === id);
      this.swapBanners(id, null, def && this.ownerShifted(def) ? this.ownerFaction(def) : null);
      return;
    }
    if (had) { had.look = look; had.level = level; } else this.occupied.set(id, { look, level, garrison: null });
    this.swapBanners(id, look);
  }

  /** Zwillinge der Banner (Flagge des Spielers) je besetzter Insel */
  private bannerTwins = new Map<string, Object3D[]>();
  /** 6.0: große Sturmkrone-Flagge auf dem höchsten Turm je besetzter Insel (steht mit den Netzen der Insel) */
  private readonly occFlags = new Map<string, OccFlag>();
  /** Die Flagge steigt jetzt am Mast auf (nach der Wahl „Flagge hissen“) */
  raiseOccFlag(id: string) { const f = this.occFlags.get(id); if (f) f.t = 0; }
  private updateOccFlags(dt: number) {
    for (const f of this.occFlags.values()) updateOccFlag(f, dt, this.env.windDir, 0.35 + this.env.weather.p.wind * 0.65);
  }
  private dropOccFlag(id: string) {
    const f = this.occFlags.get(id);
    if (!f) return;
    this.occFlags.delete(id);
    f.root.removeFromParent();
    disposeObject(f.root);
  }

  /**
   * Banner der Macht gegen die Flagge des Spielers tauschen (und zurück). Die Banner-Meshes sind beim Verschmelzen der Insel eigene Netze geblieben
   * und tragen die Lage ihres Banners (`userData.bannerPose`); die Zwillinge stehen am selben Platz im selben Maß.
   */
  private swapBanners(id: string, look: ShipLook | null, fid: FactionId | null = null) {
    const grp = this.islandGroups.find((i) => i.id === id);
    if (!grp) return;
    for (const t of this.bannerTwins.get(id) ?? []) { t.removeFromParent(); if (!t.userData.playerBanner) disposeObject(t); }
    this.bannerTwins.delete(id);
    this.dropOccFlag(id);
    const poses = new Set<{ x: number; y: number; z: number; yaw: number; k: number }>();
    const swap = !!look || !!fid;
    grp.g.traverse((o) => { const p = o.userData.bannerPose; if (p) { poses.add(p); o.visible = !swap; } });
    if (!swap) return;
    const twins: Object3D[] = [];
    for (const p of poses) {
      // Flagge des Spielers (Besatzung) oder Banner der Macht, die die Insel erobert hat (4.5A)
      const t = look ? makePlayerBanner(look, p.k) : factionBanner(fid!, p.k).g;
      t.position.set(p.x, p.y, p.z);
      t.rotation.y = p.yaw;
      grp.g.add(t);
      twins.push(t);
    }
    this.bannerTwins.set(id, twins);
    const walk = look ? this.slots.find((s) => s.spec.def.id === id)?.walk : null, top = walk ? highestTower(walk.blockers) : null;
    if (look && top) {
      const f = buildOccFlag(look, { x: top.x - grp.x, y: top.y, z: top.z - grp.z }, false);
      grp.g.add(f.root);
      this.occFlags.set(id, f);
    }
  }

  /** Wachen der besetzten Inseln: erscheinen, wenn der Spieler näher als 520 m ist, verschwinden jenseits von 780 m */
  private updateGarrisons(dt: number) {
    if (!this.occupied.size || this.raid) return;
    const pp = this.playerPos;
    for (const [id, o] of this.occupied) {
      const idx = this.islandDefs.findIndex((d) => d.id === id);
      const def = this.islandDefs[idx];
      if (!def) continue;
      const d = Math.hypot(def.x - pp.x, def.z - pp.z);
      if (!o.garrison && d < 520 && this.assets && this.combat) {
        const routes = this.patrolRoutes.get(id);
        const isl = this.ground.islands[idx];
        if (routes?.length && isl) o.garrison = new Garrison(this.scene, playerPalette(o.look), routes, o.level, this.playerEntityId, this.garrisonWorld(isl), navForIsland(isl));
      } else if (o.garrison && d > 780) { o.garrison.dispose(); o.garrison = null; }
      if (o.garrison) o.garrison.update(dt, this.env.clock, { x: pp.x, z: pp.z, yaw: 0 });
    }
  }

  /** Was die Wachen von der Welt sehen: Boden und Begehbarkeits-Netz ihrer Insel (auch wenn der Spieler auf dem Schiff steht), Gegner, Treffer */
  private garrisonWorld(isl: WalkIsland): TroopWorld {
    const base = this.troopWorld;
    return { ...base, nav: () => navForIsland(isl) };
  }

  /** Rückeroberungs-Flotte der ursprünglichen Macht aufbauen (Besatzung); Anzahl der Schiffe, die tatsächlich erscheinen */
  spawnRecon(def: IslandDef, o: { x: number; z: number; heading: number; homeX: number; homeZ: number; count: number; level: number }): number {
    const n = this.naval;
    if (!n || !def.factionId) return 0;
    const fid = def.factionId;
    return n.spawnReconFleet({ islandId: def.id, ...o, power: fid, look: factionShipLook(fid), name: `${FACTIONS[fid].name}-Rückeroberungsflotte` }).length;
  }
  reconAlive(id: string): number { return this.naval?.reconAlive(id) ?? 0; }
  clearRecon(id: string) { this.naval?.clearRecon(id); }

  // ---------- Belagerungs-Raids ----------

  /** Ist das eine Insel, die belagert wird (Endgame-Festung oder Marine-Hauptquartier)? */
  isRaidIsland(def: IslandDef) { return def.kind === 'citadel' || def.marine === 'hq'; }

  /**
   * Kontext-Taste an einer Raid-Insel. Ohne Raid: „Belagerung vorbereiten“ (Marine mit hohem Dienststatus: „Hafen“, ihr sicherer Stützpunkt).
   * Im Raid: an der Küste nur dort an Land, wo eine Landungsbucht freigegeben ist. Liefert true, wenn die Taste hier behandelt wurde.
   */
  private raidContext(def: IslandDef | undefined, input: Input): boolean {
    if (!def) return false;
    if (!this.raid) {
      if (!this.isRaidIsland(def)) return false;
      const safe = (def.marine === 'hq' && this.standingOf('marine') >= MARINE_SERVICE_STANDING) || this.occupied.has(def.id);
      this.contextLabel = safe ? 'Hafen' : 'Belagerung vorbereiten';
      if (input.pressed('interact')) { this.ship.throttle = 0; this.onRaidRequest(def); }
      return true;
    }
    if (this.docking.canDropLadder()) {
      const l = this.raid.landing(this.x, this.z);
      if (l.ok) {
        this.contextLabel = 'Ankern & Leiter auswerfen';
        if (input.pressed('interact')) this.goAshore();
      } else if (this.raidMsgCd <= 0) { this.raidMsgCd = 7; this.onMessage(l.reason); }
    }
    return true;
  }

  /** Belagerung beginnen: Instanz bauen, Hauptkarte pausieren, Flotte vor die Küste. false, wenn gerade nicht möglich */
  private deferred: Promise<void> | null = null;
  /**
   * 4.93A-Fix: was nicht zum Hauptmenü gehört, lädt danach über den AssetStreamingPool – die Kino-Effekt-Netze (Bereich 'vfx', der
   * Effekt-Pool übernimmt sie) und die Modelle der Raid-Endbosse (Bereich 'raid'). Einmal; ein Spielstart und die Vorschau warten darauf.
   */
  /**
   * 4.94A – prozedurale 2K-PBR-Karten des Inselbodens (nur „Kino Ultra“): entstehen nach dem Hauptmenü im Hintergrund (Web Worker, 0 Bytes
   * Download) und werden über den AssetStreamingPool gehalten; der Tausch ändert nur Texturinhalte. Mehrfache Aufrufe teilen sich den Eintrag.
   */
  /** Erst nach dem Hauptmenü UND der zweiten Vorwärm-Stufe darf das Gelände in 2K nachladen (setzt das Spiel) */
  terrain2kArmed = false;

  /** Nach dem Hauptmenü und dem Vorwärmen: 2K-Geländekarten freigeben und – auf „Kino Ultra“ – gleich anstoßen */
  armTerrain2k() {
    this.terrain2kArmed = true;
    if (this.env.fx.tier >= 2) void this.streamTerrain2k().catch(() => 0);
  }

  streamTerrain2k(): Promise<number> {
    return assetPool.get('forge:terrain2k', () => forgeUpgrade(), { scope: 'terrain', pin: true, bytes: () => TERRAIN_2K_BYTES * TERRAIN_2K_KINDS.length });
  }

  /**
   * 4.9.7a: nur die Kino-Effekt-Netze (5 kleine Dateien) – für Klassenvorschau und Klassenwahl auf Abruf; nichts davon lädt mehr im Hintergrund
   * des Hauptmenüs (Menü und Editor bleiben ruckelfrei)
   */
  streamVfx(): Promise<void> {
    this.vfxP ??= loadVfxMeshes().then(() => { this.cataclysmFx.adoptMeshes(); }, (e) => { console.warn('Effekt-Netze nicht geladen', e); });
    return this.vfxP;
  }
  private vfxP: Promise<void> | null = null;

  /** Kino-Effekt-Netze – 4.9.7a: erst im Welt-Ladebildschirm (`Game.awaitWarm`); Boss-Modelle seit 4.9.8b-MemOpt nur auf Abruf (`ON_DEMAND_MODELS`) */
  streamDeferred(): Promise<void> {
    if (this.deferred) return this.deferred;
    // 6.0: der Gefechts-Atlas (Säulen, Mündungen, Bodenzeichen) steht, bevor die erste Kanone spricht
    this.deferred = Promise.all([this.streamVfx(), flipbooks().ensureBattle()]).then(() => {}, (e) => { console.warn('Nachladen nach dem Hauptmenü unvollständig', e); });
    return this.deferred;
  }

  /** 4.9.6d: Hafen-Umbau von Ankerglück (Modelle, echte Oberflächen); 4.9.7a: erst nach `gate` UND nur auf ausdrücklichen Wunsch des
   *  Welt-Ladebildschirms (kein Byte vor „Welt betreten“); ohne Dateien bleibt die alte Ausstattung */
  streamHarborAfter(gate: Promise<unknown>): Promise<void> {
    this.harborP ??= gate.then(() => this.streamHarbor(), () => this.streamHarbor());
    return this.harborP;
  }

  /** Spielstart: auf den Hafen-Umbau warten (startet ihn, falls noch kein Tor gesetzt ist) */
  harborReady(): Promise<void> {
    return this.harborP ?? this.streamHarborAfter(Promise.resolve());
  }

  /**
   * 4.9.7a: Fortschritt des Hafen-Umbaus 0 … 1 für den Welt-Ladebildschirm: 55 % Dateien (gezählt in `harborLoad`), 45 % Bauabschnitte der
   * Großinsel (`ankerBuild` meldet sie); 1, sobald alles steht (oder es nichts zu bauen gibt)
   */
  get harborProgress(): number {
    if (this.harborDone && this.harborBuilt) return 1;
    if (!this.harborP) return 0;
    const files = harborLoad.total ? Math.min(1, harborLoad.done / harborLoad.total) : 1;
    return files * 0.55 + this.harborBuildK * 0.45;
  }
  /** wurde der Hafen-Umbau schon angestoßen? (Prüfungen: vor „Welt betreten“ immer false) */
  get harborRequested(): boolean { return !!this.harborP; }

  private harborP: Promise<void> | null = null;
  private harborDone = false;
  private harborBuilt = false;
  private harborBuildK = 0;
  /** 6.0: Modelle der Ereignisse auf See (Hafen-Satz als Instanzen, Floß), sobald der Hafen-Satz geladen ist */
  private eventKit() {
    if (!this.harborModels || !this.seaEvents) return;
    this.seaEvents.setKit(this.harborModels);
    const h = { warm: (o: Object3D) => this.warmHook?.(o), upload: (t: Texture) => { this.texHook?.upload(t); } };
    this.seaEvents.view.rafts.load(h);
    this.life?.bottles.load(h);
    this.wildlife?.load();
    this.fauna.load(h);
  }
  /** 6.0: Hafen-Modelle für die Außenposten der kleinen Überfälle (nur als Instanzen, nie freigeben) */
  private harborModels: HarborAssets['models'] | null = null;
  private async streamHarbor(): Promise<void> {
    const town = this.town;
    if (!town || this.harborDone) { this.harborBuilt = true; return; }
    try {
      const lite = typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
      const a = await loadHarbor496d(lite);
      this.harborModels = a.models;
      this.eventKit();
      if (this.harborDone) return;
      this.harborDone = true;
      const slot = this.slots.find((q) => q.spec.def.kind === 'town');
      if (!slot) { this.harborBuilt = true; return; }
      await ankerBuild(town, a, {
        progress: (k) => { this.harborBuildK = k; },
        walk: slot.walk,
        // 6.0: hinter dem Startbildschirm lädt die noch versteckte Stadt nach dem Übersetzen in Portionen auf die Grafikkarte
        warm: async (o) => { await (this.warmAsyncHook ?? this.warmIsland)?.(o); await this.titleStage.cradle(o); },
        upload: this.texHook ? (t) => { if (!this.titleStage.gentle) this.texHook!.upload(t); } : null,
        addVeg: (chunks) => { for (const c of chunks) this.vegChunks.push(c); },
        addPierBlockers: (list) => { this.ground.pierBlockers.push(...list); },
        seaHeight: (x, z) => this.env.heightAt(x, z),
        addGlows: (list) => { if (slot.vis) this.addGlows(list, slot.spec.x, slot.spec.z, slot.vis); },
        refreshSea: () => this.env.setIslands(this.islands),
        landMask: (data, w, h, x0, z0, calm) => this.env.ocean.setLandMask(data, w, h, x0, z0, calm),
      });
      this.ground.reindex();
      this.islandKitP ??= this.streamIslandKit(a);
    } catch (e) {
      console.warn('Ankerglück (4.9.6e): Stadt nicht geladen – es bleibt die grobe Insel', e);
    }
    // Start vor einer anderen Insel als Ankerglück: ihre Häuser und Bäume gehören noch hinter den Ladebildschirm
    const near = this.slots.find((q) => q.spec.def.kind !== 'town' && Math.hypot(q.spec.x - this.x, q.spec.z - this.z) - q.spec.r < 700);
    if (near && this.islandKitP) await this.islandKitP;
    this.harborBuilt = true;
  }

  private islandKitP: Promise<void> | null = null;
  /** gemeinsames Instanz-Feld der Insel-Requisiten (Prüfskripte lesen `stats`) */
  readonly islandProps = propField;
  /** 6.0: Gras um die Kamera (Prüfzugang wie `islandProps`) */
  readonly grassCarpet = grassCarpet;
  /** 6.0: Insel-Kit (Klippen, Festungen, Häuser, Bäume) nach dem Hafen im Hintergrund laden; danach erscheinen die Requisiten aller Inseln */
  private async streamIslandKit(a: HarborAssets): Promise<void> {
    try {
      const kit = await loadKit600(a, () => new Promise((r) => setTimeout(r, 0)));
      // Texturen einzeln hochladen, bevor die ersten Instanzen gezeichnet werden (sonst alle im selben Bild)
      // 6.0: erst die Programme der Requisiten (je Material ein Probe-Netz), sonst wartet das erste Bild mit Bäumen und Häusern auf sie
      const probe = kitProbe(kit);
      await this.warmAsyncHook?.(probe);
      await this.titleStage.cradle(probe);
      if (this.texHook) for (const t of kit.textures) { if (!this.texHook.ready(t)) this.texHook.upload(t); await new Promise((r) => setTimeout(r, 20)); }
      propField.setKit(kit);
      this.cargo.setParts((k) => propField.partsOf(k));
    } catch (e) { console.warn('Insel-Kit nicht geladen – die Inseln bleiben karg', e); }
  }

  startRaid(def: IslandDef, ctx: RaidPartyContext, opts: { level: number; playerId: string; firstClear: boolean; conquestsBefore?: number; owned?: () => LootOwned }): boolean {
    if (this.raid || !this.naval || !this.combat || !this.assets) return false;
    const align = def.factionId === 'marine' ? 'marine' : this.playerFaction === 'pirat' ? 'marine' : 'pirat';
    // eine laufende Kaiser-Schlacht räumt das Feld (die Instanz ersetzt die Hauptkarte)
    this.kaiserLive?.leaveIsland();
    this.kaiserLive?.deactivate();
    this.skirmish?.clear();
    this.raid = new RaidDirector(this.raidHost(), def, ctx, { ...opts, align });
    audio.bank.enterScene('raid', ['ship.cannon', 'ship.broadside', 'ship.splinter', 'ship.mastbreak', 'fist.shockwave', 'sea.spray']);
    // 4.92: Bauwerke einer gemeinsamen Belagerung an die Mitspieler der Instanz
    this.raid.onStructure = (id, frac) => this.sharedEnts?.sendBau(id, frac);
    this.raid.begin();
    return true;
  }

  /** Belagerung ohne Abschluss verwerfen (Spiel beenden, anderer Spielstand): baut alles ab, ruft aber `onRaidEnd` nicht auf */
  abortRaid() {
    const r = this.raid;
    if (!r) return;
    this.raid = null;
    r.dispose();
    this.onRaidView(null);
  }

  /** Rückzug aus der Belagerung (Pausenmenü) */
  retreatRaid(why = 'Rückzug befohlen: die Flotte zieht sich zurück.') { this.raid?.retreat(why); }

  private raidHost(): RaidHostWorld {
    return this.raidHostObj ??= {
      scene: this.scene, ground: this.ground, naval: this.naval!, combat: this.combat!, smoke: this.smoke, sparks: this.sparks, debris: this.debris,
      playerShip: this.ship,
      shipPos: () => ({ x: this.ship.x, z: this.ship.z, heading: this.ship.heading }),
      footOnIsland: () => {
        const f = this.foot;
        if (this.mode !== 'foot' || !f || this.deckGround) return null;
        return this.ground.islandAt(f.x, f.z, 6) ? { x: f.x, y: f.y, z: f.z } : null;
      },
      message: (t) => this.onMessage(t),
      banner: (t, s) => this.overlay?.showBanner(t, s),
      cutin: (t) => this.overlay?.showCutin(t, '#A8322A'),
      teleportShip: (x, z, h) => this.teleport(x, z, h),
      suspendMain: (w, def) => this.suspendMain(w, def),
      resumeMain: () => this.resumeMain(),
      setRaidPiers: (p) => { this.piers.length = 0; this.piers.push(...p); this.ground.touchPiers(); this.docking.clearBerthCache(); },
      setWeather: (id) => { this.env.weather.auto = false; this.env.weather.setWeather(id, false); },
      view: (v) => this.onRaidView(v),
      // 6.0: Offiziere und Enter-Matrosen an Land, Mörser und Küsten-Bombardement
      ...(this.raidHooks ? { assault: () => this.assaultHost() } : {}),
      // Rückkehr aus der Belagerung: das Schiff steht wieder am Ausgangsort (teleportShip lief noch mit gesetztem `raid`), jetzt die Inseln dort sofort fertig bauen
      ended: (i) => { this.raid = null; audio.bank.enterScene(''); if (this.streamReady) this.streamer.forceSyncAround(this.x, this.z); this.onRaidEnd(i); },
    };
  }

  // ---------- 6.0: Landungstruppe, Bombardement und kleine Überfälle ----------

  /** Anschluss an das Spiel (Spielstand, Talente, Lohn); setzt `Game` beim Aufbau */
  raidHooks: RaidHooks | null = null;
  /** Kleine Überfälle in der offenen Welt (`raid/skirmishLive.ts`) */
  skirmish: SkirmishLive | null = null;
  private assaultHostObj: AssaultHost | null = null;

  /** Welt-Seite der Landungstruppe und des Küsten-Bombardements (Raid und Überfall teilen sie) */
  assaultHost(): AssaultHost {
    const w = this, k = this.raidHooks!;
    const ld = { entityId: this.foot!.entityId, x: 0, y: 0, z: 0, yaw: 0, hp: 0, maxHp: 0, ill: false };
    return this.assaultHostObj ??= {
      scene: w.scene, combat: w.combat!, ground: w.ground, naval: w.naval!, smoke: w.smoke,
      nav: () => w.combat?.nav ?? null,
      deck: () => w.crewDeck,
      roster: () => k.roster(),
      tier: () => Math.max(0, SHIP_CLASSES.indexOf(w.ship.cls)),
      time: () => k.time(),
      boarding: () => k.boarding(),
      party: () => k.party(),
      leader: () => {
        const f = w.foot;
        if (w.mode !== 'foot' || !f || w.deckGround || f.state === 'down') return null;
        ld.entityId = f.entityId; ld.x = f.x; ld.y = f.y; ld.z = f.z; ld.yaw = f.yaw; ld.hp = f.hp; ld.maxHp = f.maxHp; ld.ill = f.bound;
        return ld;
      },
      healLeader: (q) => { const f = w.foot; if (f && f.hp > 0) f.hp = Math.min(f.maxHp, f.hp + q * f.maxHp); },
      cleanseLeader: () => w.foot?.unbind(),
      vfx: () => w.cataclysm.vfx,
      camera: () => w.camera.position,
      message: (t) => w.onMessage(t),
      changed: () => k.changed(),
      ship: () => w.ship,
      seaY: (x, z) => w.env.heightAt(x, z),
      landY: (x, z) => w.ground.height(x, z),
      shake: (q) => { w.shake = Math.max(w.shake, q); },
    };
  }

  /** [F1] an Land: Küsten-Bombardement der ankernden Flotte. null = hier nicht zuständig, sonst '' oder der Grund */
  callBombardment(): string | null { return this.raid ? this.raid.callBombardment() : this.skirmish?.callBombardment() ?? this.kaiserLive?.callBombardment() ?? null; }

  private ensureSkirmish(): SkirmishLive | null {
    if (this.skirmish) return this.skirmish;
    const n = this.naval, c = this.combat, k = this.raidHooks, w = this;
    if (!n || !c || !k) return null;
    const wind = { dir: 0, strength: 0 };
    return this.skirmish = new SkirmishLive({
      scene: w.scene, ground: w.ground, naval: n, combat: c, smoke: w.smoke, sparks: w.sparks, debris: w.debris,
      ship: () => w.ship,
      defs: () => w.islandDefs,
      island: (id) => w.skirmishIsland(id),
      foot: () => { const f = w.foot; return w.mode === 'foot' && f && !w.deckGround ? f : null; },
      enabled: (id) => w.gates.traffic && w.gates.presence && !w.raid && !w.prologue && !w.title.active && !w.war?.siegeOf(id),
      owner: (id) => { const d = w.islandDefs.find((q) => q.id === id); return d ? w.ownerFaction(d) : null; },
      friendly: (f) => k.friendly(f),
      raids: () => k.raids(),
      time: () => k.time(),
      align: () => (w.playerFaction === 'pirat' ? 'marine' : 'pirat'),
      models: () => w.harborModels,
      assault: () => w.assaultHost(),
      light: (x, y, z, seed, fire) => {
        const q = new Object3D();
        q.position.set(x, y, z); q.userData.seed = seed; q.userData.fire = fire; q.userData.fixed = true;
        w.scene.add(q); q.updateMatrixWorld(true);
        w.fireCarriers.push(q);
        return () => { q.removeFromParent(); swapRemove(w.fireCarriers, q); };
      },
      wind: () => { wind.dir = w.env.windDir; wind.strength = 0.35 + w.env.weather.p.wind * 0.65; return wind; },
      groupSize: () => w.groupSize(),
      playerId: () => w.playerEntityId,
      siegeK: () => w.bastionK,
      look: () => w.ship.look,
      message: (t) => w.onMessage(t),
      banner: (t, s) => w.overlay?.showBanner(t, s),
      view: (v) => w.onRaidView(v),
      won: (e, s, downed) => k.won(e, s, downed),
    });
  }

  private skirmishIsland(id: string): SkirmishIsland | null {
    const s = this.slots.find((q) => q.spec.def.id === id);
    if (!s?.vis?.committed || !s.detailDone) return null;
    const keepOut: { x: number; z: number; r: number }[] = [];
    for (const p of s.bp.piers) for (let i = 0; i <= 5; i++) keepOut.push({ x: p.ax + ((p.bx - p.ax) * i) / 5 - s.walk.x, z: p.az + ((p.bz - p.az) * i) / 5 - s.walk.z, r: 24 });
    const v = this.villages.get(id);
    if (v) keepOut.push({ x: v.x - s.walk.x, z: v.z - s.walk.z, r: v.r * 0.8 });
    const veg: InstancedMesh[] = [];
    s.vis.group.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) veg.push(o as InstancedMesh); });
    const vis = s.vis;
    return { walk: s.walk, keepOut, veg, props: vis.props, hide: (gone, x, z, r) => {
      grassCarpet.keepClear(vis, x, z, r);
      if (s.vis === vis && vis.committed && vis.props.length) propField.register(vis, gone ? vis.props.filter((p) => !gone.has(p)) : vis.props, s.spec.x, s.spec.z, s.spec.r);
    } };
  }

  /** Hauptkarte pausieren: Inseln, Definitionen, Stege, Küstenformen und Dampfquellen tauschen gegen die Raid-Insel (Ausblenden besorgt `cullFigures`) */
  private suspendMain(w: RaidWorld, def: IslandDef) {
    // Schiffe der Welt-Ereignisse und Konvois werden wieder zu Daten (die Instanz ersetzt die Hauptkarte); ebenso Armadas und Truppen der Mächte
    this.seaEvents?.releaseAll();
    this.warLive?.releaseAll();
    for (const g of this.warGarrisons.values()) g.dispose();
    this.warGarrisons.clear();
    this.mainSaved = {
      islands: this.ground.islands.splice(0), defs: this.islandDefs, piers: this.piers.splice(0), shapes: this.islands,
      vents: this.smokeVents, fires: this.campfires, chimneys: this.chimneys,
    };
    this.ground.islands.push(w.walk);
    this.ground.reindex();
    this.islandDefs = [def];
    this.dressRaid(w, true);
    this.env.setIslands([w.shape]);
    this.docking.clearBerthCache();
  }

  /** Lichter, Fahnen, Feuer und Rauch der Raid-Insel an die Welt hängen (`on`) bzw. wieder abnehmen; die Requisiten der Hauptkarte ruhen solange */
  private dressRaid(w: RaidWorld | null, on: boolean) {
    for (const s of this.slots) if (s.vis?.committed) {
      if (on) { propField.unregister(s.vis); grassCarpet.unregister(s.vis); }
      else { propField.register(s.vis, s.vis.props, s.spec.x, s.spec.z, s.spec.r); grassCarpet.register(s.vis, s.vis.group, s.spec.x, s.spec.z, s.spec.r, s.walk); }
      flyFlags(s.vis.flags, !on);
    }
    if (on && w) {
      const i = w.isle, at = (p: { x: number; y: number; z: number }) => ({ x: w.walk.x + p.x, y: p.y, z: w.walk.z + p.z });
      this.raidVis = { carriers: [], flags: i.flags };
      this.addGlows(i.glows, w.walk.x, w.walk.z, this.raidVis);
      flyFlags(i.flags, true);
      this.smokeVents = i.vents.map(at); this.campfires = i.fires.map(at); this.chimneys = i.smokes.map(at);
    } else if (this.raidVis) {
      const v = this.raidVis;
      this.raidVis = null;
      glowHub.removeOwner(v);
      for (const c of v.carriers) { c.removeFromParent(); swapRemove(this.fireCarriers, c); }
      flyFlags(v.flags, false);
    }
  }

  /** Hauptkarte wieder einsetzen (Raid-Insel ist schon aus der Szene entfernt oder wird es sofort) */
  private resumeMain() {
    const m = this.mainSaved;
    if (!m) return;
    this.dressRaid(null, false);
    this.ground.islands.length = 0;
    this.ground.islands.push(...m.islands);
    this.ground.reindex();
    this.islandDefs = m.defs;
    this.piers.length = 0;
    this.piers.push(...m.piers);
    this.ground.touchPiers();
    this.smokeVents = m.vents; this.campfires = m.fires; this.chimneys = m.chimneys;
    this.env.setIslands(m.shapes);
    this.docking.clearBerthCache();
    this.mainSaved = null;
    this.cullFigures();
    // 4.7E: was während des Raids gefallen ist, trägt jetzt die Farben des neuen Herrn
    for (const id of this.warRestyle) { const k = this.islandDefs.findIndex((d) => d.id === id); if (k >= 0) this.streamer.restyle(k); }
    this.warRestyle.clear();
  }

  // ---------- Mega-Inseln (4.3.6): Kampf-Bezirke und Insel-Kommandant in der offenen Welt ----------

  /** Zustand je Mega-Insel (geräumte Bezirke, Kommandant) – hält, solange das Spiel läuft */
  private megaRt = new Map<MegaId, MegaRuntime>();
  /** Insel, auf der die Spielfigur gerade an Land ist, und der Kommandant als Gegner (solange er steht) */
  private megaHere: { id: MegaId; isl: WalkIsland; commander: Enemy | null } | null = null;
  // ----- Schatzsuche an Land (4.5C) -----
  private huntView: TreasureHuntView | null = null;
  /** Truhe der laufenden Schatzsuche (nach dem Hinterhalt): Ereignis, Lage, Kennung der Schatzjäger */
  private huntChest: { evId: string; x: number; y: number; z: number; tag: string } | null = null;
  private readonly huntList: WorldEvent[] = [];
  private readonly huntSites: HuntSiteView[] = Array.from({ length: MAX_SITES }, () => ({ x: 0, z: 0, r: 0 }));
  private readonly frontsTmp: SupplyFront[] = [];
  private readonly megaWake: number[] = [];
  private readonly megaPt = { x: 0, z: 0 };

  /** Ruhezeiten aller Mega-Inseln für den Spielstand (4.4A) */
  megaSnapshot(): MegaSaveState { return megaToSave(this.megaRt.values(), this.env.clock); }

  // ---------- Kaiser-Zitadellen (4.5D): Seesperre, Festungsringe, Kaiser ----------

  private kaiserLive: KaiserLive | null = null;
  /** Talente (4.6E): Faktor auf den Schaden gegen Kaiser-Bastionen (setzt `Game.applyPower`) */
  bastionK = 1;
  /** Stand aus dem Spielstand, bis die Kaiser-Schlacht zum ersten Mal gebraucht wird */
  private kaiserSaved: KaiserSaveState | null = null;

  /** Ruhezeiten und Siege der Kaiser für den Spielstand */
  kaiserSnapshot(): KaiserSaveState { return this.kaiserLive?.snapshot() ?? this.kaiserSaved ?? {}; }

  /** Stand aus dem Spielstand übernehmen (Laden): besiegte Kaiser ruhen weiter */
  setKaiserState(saved: KaiserSaveState | null | undefined) {
    this.kaiserSaved = saved ?? null;
    this.kaiserLive?.setState(saved);
  }

  /** 6.0: wer aus der Landungstruppe beim letzten Kaiser-Sieg zu Boden ging */
  get kaiserDowned(): number { return this.kaiserLive?.lastDowned.length ?? 0; }
  /** Für Karte und Inselinfo */
  kaiserInfo(id: KaiserId) { return this.ensureKaiser()?.info(id) ?? null; }

  private ensureKaiser(): KaiserLive | null {
    if (this.kaiserLive) return this.kaiserLive;
    const n = this.naval, c = this.combat;
    if (!n || !c) return null;
    const w = this;
    this.kaiserLive = new KaiserLive({
      bastionK: () => this.bastionK,
      groupSize: () => this.groupSize(),
      assault: () => (this.raidHooks ? this.assaultHost() : null),
      view: (v) => this.onRaidView(v),
      scene: this.scene, ground: this.ground, naval: n, combat: c, smoke: this.smoke, sparks: this.sparks,
      get playerShip() { return w.ship; },
      defs: () => this.islandDefs,
      footOnIsland: () => {
        const f = this.foot;
        if (this.mode !== 'foot' || !f || this.deckGround) return null;
        return this.ground.islandAt(f.x, f.z, 6) ? { x: f.x, y: f.y, z: f.z } : null;
      },
      clock: () => this.env.clock,
      align: () => (this.playerFaction === 'pirat' ? 'marine' : 'pirat'),
      message: (t) => this.onMessage(t),
      banner: (t, s) => this.overlay?.showBanner(t, s),
      cutin: (t) => this.overlay?.showCutin(t, '#A8322A'),
      victory: (id, first) => this.onKaiserVictory(id, first),
    });
    this.kaiserLive.setState(this.kaiserSaved);
    return this.kaiserLive;
  }

  /** Ruhezeiten aus dem Spielstand übernehmen (Laden): geräumte Bezirke und besiegte Kommandanten ruhen weiter */
  setMegaState(saved: MegaSaveState | null | undefined) {
    this.leaveMega();
    this.megaRt.clear();
    for (const rt of megaFromSave(saved, this.env.clock)) this.megaRt.set(rt.id, rt);
  }

  /** Landgang auf einer Mega-Insel: keine Garnison auf einmal, sondern Bezirk für Bezirk, wenn man ihm nahe kommt */
  private enterMega(isl: WalkIsland, id: MegaId) {
    const c = this.combat;
    if (!c) return;
    const m = MEGA_BY_ID[id];
    if (!this.megaRt.has(id)) this.megaRt.set(id, newMegaRuntime(id));
    c.beginEvent(isl);
    this.megaHere = { id, isl, commander: null };
    const names = m.districts.map((d) => d.name).join(', ');
    this.onMessage(`${m.name} – ${m.title}: ${m.info.split('.')[0]}. Umkämpfte Bezirke: ${names}.`);
  }

  /** Zurück an Bord: nicht geräumte Bezirke ziehen sich zurück, der Kommandant verschwindet bis zum nächsten Landgang */
  private leaveMega() {
    const h = this.megaHere;
    if (!h) return;
    const rt = this.megaRt.get(h.id);
    if (rt) {
      for (const d of rt.districts) if (d.state === 'aktiv') d.state = 'ruhig';
      if (rt.commander.state === 'unterwegs') rt.commander.state = 'fern';
    }
    this.megaHere = null;
  }

  /** Laufhöhe für die Pfähle der Schatzsuche (einmal angelegt, kein neuer Abschluss je Bild) */
  private readonly huntGround = (x: number, z: number) => this.ground.height(x, z);
  private readonly huntSpot = { x: 0, z: 0 };

  /**
   * Schatzsuche an Land (4.5C): Pfähle um die Suchbereiche in Spielernähe. Betritt die Spielfigur den Suchbereich, schlagen die Schatzjäger zu (einmal je
   * Suche) und die Truhe steht halb ausgegraben in der Mitte – zu bergen über die Kontext-Taste, sobald die Jäger vertrieben sind. Lohn: das Spiel über `eventEnd`.
   */
  private updateHunt(dt: number) {
    const live = this.seaEvents, view = this.huntView;
    if (!live || !view) return;
    const foot = this.mode === 'foot' && this.foot;
    const px = foot ? this.foot!.x : this.x, pz = foot ? this.foot!.z : this.z;
    live.huntsNear(px, pz, 900, this.huntList);
    const n = Math.min(MAX_SITES, this.huntList.length);
    for (let k = 0; k < n; k++) { const s = this.huntList[k].site!, o = this.huntSites[k]; o.x = s.x; o.z = s.z; o.r = s.r; }
    view.setSites(this.huntSites, n, this.huntGround, dt);
    // die Truhe einer beendeten Suche verschwindet
    const hc = this.huntChest;
    if (hc) { const ev = live.director.eventById(hc.evId); if (!ev || ev.phase === 'beendet') { this.huntChest = null; view.hideChest(); } }
    const f = this.foot, c = this.combat;
    if (!foot || !f || !c) return;
    for (let k = 0; k < n; k++) {
      const ev = this.huntList[k], s = ev.site!;
      if (Math.hypot(s.x - f.x, s.z - f.z) > s.r) continue;
      const isl = this.ground.islandAt(f.x, f.z, 6);
      if (!isl) continue;
      const tag = `hunt:${ev.id}`;
      if (!ev.ambushed) {
        live.huntAmbush(ev.id);
        c.beginEvent(isl);
        const count = HUNT.ambush[Math.max(0, Math.min(4, ev.dangerTier - 1))];
        const pool: EnemyKind[] = ['schlaeger', 'musketier', 'matrose', 'schildtraeger', 'fajiwirker'];
        const kinds: EnemyKind[] = ev.dangerTier >= 3 ? ['hauptmann', ...pool.slice(0, count - 1)] : pool.slice(0, count);
        // Schatzjäger sind Gesetzlose: sie greifen jeden an, der ihnen den Schatz streitig macht
        c.spawnWave(kinds, ev.level, 'pirat', tag, s, 11);
        this.onHuntAmbush(ev, kinds.length);
      }
      if (!this.huntChest || this.huntChest.evId !== ev.id) {
        const spot = this.huntSpot;
        if (c.nav) c.nav.snap(s.x, s.z, 1.2, spot); else { spot.x = s.x; spot.z = s.z; }
        const y = this.ground.height(spot.x, spot.z);
        this.huntChest = { evId: ev.id, x: spot.x, y: Number.isFinite(y) ? y : 1.3, z: spot.z, tag };
        view.showChest(spot.x, this.huntChest.y, spot.z, Math.atan2(f.x - spot.x, f.z - spot.z));
      }
    }
  }

  /** Je Bild an Land auf einer Mega-Insel: Bezirke wecken, Kommandant erscheinen und umherziehen lassen, Siege melden */
  private updateMega(dt: number) {
    const h = this.megaHere, c = this.combat, f = this.foot;
    if (!h || !c || !f || this.mode !== 'foot') return;
    const rt = this.megaRt.get(h.id)!;
    const m = MEGA_BY_ID[h.id];
    const def = this.islandDefs.find((d) => d.id === h.id);
    const tier = def?.dangerTier ?? 3;
    const enemyFaction: Faction = this.playerFaction === 'pirat' ? 'marine' : 'pirat';
    const now = this.env.clock;
    // eine eroberte Mega-Insel (4.5A): Bezirke und Kommandant tragen die Uniform des neuen Herrn
    const megaPower = def && this.ownerShifted(def) ? this.ownerFaction(def) ?? undefined : undefined;
    // 1. Bezirke, denen man nahe kommt, ziehen auf: Elite-Trupps patrouillieren um die Bezirksmitte, bis sie die Spielfigur entdecken
    districtsToWake(rt, f.x, f.z, now, this.megaWake);
    for (let k = 0; k < this.megaWake.length; k++) {
      const i = this.megaWake[k], d = m.districts[i];
      districtWorld(m, d, this.megaPt);
      const lv = megaLevel(tier, d.lvl);
      c.spawnWave(d.squad, lv, enemyFaction, `mega:${h.id}:${d.id}`, this.megaPt, d.r * 0.45, { calm: true, power: megaPower });
      this.onMessage(`${d.name}: Elite-Trupps halten den Bezirk! (Stufe ${lv})`);
    }
    // 2. Der Kommandant erscheint mit dem ersten Bezirk und zieht seine Runde
    if (commanderShouldAppear(rt, now)) {
      const route = m.commander.route;
      const di = Math.max(0, m.districts.findIndex((d) => d.id === route[rt.commander.leg % route.length]));
      districtWorld(m, m.districts[di], this.megaPt);
      const lv = megaLevel(tier, m.commander.lvl);
      const spawned = c.spawnWave(['legende', ...m.commander.guard], lv, enemyFaction, `mega:${h.id}:kommandant`, this.megaPt, 6, { name: m.commander.name, calm: true, power: megaPower });
      h.commander = spawned.find((e) => e.kind === 'legende') ?? null;
      rt.commander.state = 'unterwegs'; rt.commander.roamT = 0;
      this.overlay?.showCutin(m.commander.name, '#A8322A');
      this.onMessage(`${m.commander.name}, ${m.commander.title}, zieht mit seiner Leibwache durch ${m.name}! (Stufe ${lv})`);
    }
    const cmd = h.commander;
    if (cmd) {
      if (!cmd.alive) {
        rt.commander.state = 'besiegt';
        rt.commander.until = now + 1500;
        h.commander = null;
        this.onMegaVictory(h.id, m.commander.name, megaLevel(tier, m.commander.lvl), true);
      } else {
        const next = commanderRoam(rt, dt, cmd.aggro);
        if (next >= 0) {
          districtWorld(m, m.districts[next], this.megaPt);
          // Kommandant und Leibwache ziehen zum nächsten Bezirk seiner Runde (ihr Patrouillenkreis wandert mit)
          for (const e of c.enemies) if (e.alive && e.tag === `mega:${h.id}:kommandant` && !e.aggro) { e.homeX = this.megaPt.x + (Math.random() - 0.5) * 6; e.homeZ = this.megaPt.z + (Math.random() - 0.5) * 6; }
        }
      }
    }
    // 3. Geräumte Bezirke: Schatztruhe (Beute-Säule) in der Bezirksmitte, Lohn vergibt das Spiel
    for (let i = 0; i < rt.districts.length; i++) {
      const d = rt.districts[i];
      if (d.state !== 'aktiv' || c.tagLeft(`mega:${h.id}:${d.id}`) > 0) continue;
      clearDistrict(rt, i, now);
      const dd = m.districts[i];
      districtWorld(m, dd, this.megaPt);
      const gy = this.ground.height(this.megaPt.x, this.megaPt.z);
      c.loot.drop(this.megaPt.x, (Number.isFinite(gy) ? gy : 1.3) + 1, this.megaPt.z, { rarity: 'episch', kind: 'gold', value: 60 + megaLevel(tier, dd.lvl) * 8 }, 1.5);
      this.overlay?.showBanner(`${dd.name} geräumt!`, 'Eine Schatztruhe öffnet sich');
      this.onMegaVictory(h.id, dd.name, megaLevel(tier, dd.lvl), false);
    }
  }

  /**
   * Festungsinseln der Weltmächte (`citadel`) und der Marine (`marinefort`: Grenzfestungen und Hauptquartier Weißwacht).
   * Marine: bei gutem Ansehen (verbündet) oder im Lager der Marine kein Angriff, das Hauptquartier lässt sich nicht angreifen; neutral:
   * die Wachen beobachten nur; feindlich (Piratenstatus, schlechtes Ansehen): die Garnison greift an. Die Festungen der fünf Mächte
   * halten immer ihre Garnison in der Uniform der Macht, der Kommandant wartet im Hof.
   */
  private spawnFortress(isl: WalkIsland, def: IslandDef, idx: number) {
    const c = this.combat;
    if (!c) return;
    const fid: FactionId = this.ownerFaction(def) ?? 'marine';
    const F = FACTIONS[fid];
    const hq = def.marine === 'hq';
    // 4.7E: die Festung des eigenen Teams öffnet die Tore – keine Garnison gegen den Spieler
    if (this.team && fid === this.team) { this.onMessage(`${def.name}: Die Garnison von ${F.name} salutiert – hier bist du unter Verbündeten.`); return; }
    if (def.kind === 'marinefort' && fid === 'marine') {
      const stance = marineStance(this.standingOf('marine'));
      if (stance === 'verbuendet') {
        this.onMessage(hq ? `${def.name}: Die Marine grüßt dich. Das Hauptquartier ist für Verbündete tabu – hier wird nicht gekämpft.` : `${def.name}: Die Marine lässt dich passieren. Verbündete werden nicht angegriffen.`);
        return;
      }
      if (stance === 'neutral') { this.onMessage(`${def.name}: Die Wachen mustern dich misstrauisch. Ärger gibt es nur, wenn du ihn suchst.`); return; }
    }
    if (this.occupied.has(def.id)) { this.onMessage(`${def.name} ist in deiner Hand: Deine Wachen halten Burg und Stadt.`); return; }
    const until = this.cleared.get(idx) ?? 0;
    if (until > this.env.clock && !this.questWantsClear(def.id)) { this.onMessage(`${def.name} ist ruhig – fürs Erste.`); return; }
    const lv = def.level ?? 12;
    const garrison: EnemyKind[] = ['hauptmann', 'hauptmann', 'fajiwirker', 'musketier', 'musketier', 'schildtraeger', 'schildtraeger', 'schlaeger'];
    const kinds: EnemyKind[] = def.boss ? ['legende', ...garrison] : garrison;
    // Marine-Soldaten sind „marine“ (Beute, Entern), alle anderen Mächte stehen gegen das Lager des Spielers
    const align: Faction = fid === 'marine' ? 'marine' : this.playerFaction === 'pirat' ? 'marine' : 'pirat';
    c.enterIsland(isl, kinds, lv, align, def.boss, { power: fid, spread: 0.3 });
    this.onMessage(def.boss ? `${def.name}: ${def.boss} erwartet dich – ${F.name} verteidigt seine Festung! (Stufe ${lv})` : `${def.name}: ${F.name}-Garnison! (Stufe ${lv})`);
  }

  /** Was auf der Insel passiert: Stadt, Lager, Legende oder Ruhe */
  private spawnCamp(isl: WalkIsland) {
    const c = this.combat;
    const idx = this.ground.islands.indexOf(isl);
    const def = this.islandDefs[idx];
    if (!c || !def) return;
    const where = `${def.name}`;
    if (def.skerry) { this.onMessage(`${where}: ${def.info}`); return; }
    // Belagerung (4.5B): Landkampf um die Kontrollpunkte statt Ruhe oder Lager; Partei ergreift man im Schlacht-Banner oder per Kriegsauftrag
    const siege = this.war?.siegeOf(def.id);
    if (siege) {
      const nm = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.name ?? id : 'niemand');
      const side = this.war!.helperSide(siege.id, this.playerEntityId);
      const msg = `${where} wird belagert: ${nm(siege.attacker)} gegen ${nm(siege.defender).replace(/^Die /, 'die ')}! ${side ? `Du kämpfst für die ${side === 'angreifer' ? 'Angreifer' : 'Verteidiger'} – erobere und halte die Kontrollpunkte.` : 'Ergreife oben im Schlacht-Banner Partei und kämpfe um die Kontrollpunkte.'}`;
      if (def.mega && isMegaId(def.id)) this.enterMega(isl, def.id);
      this.onMessage(msg);
      return;
    }
    if (def.kaiser && this.team && (this.ownerFaction(def) ?? def.factionId) === this.team) {
      // 4.7E: der Kaiser des eigenen Teams empfängt Verbündete, er kämpft nicht gegen sie
      this.onMessage(`${def.name}: Der Kaiser deines Teams empfängt dich als Verbündeten – hier wird nicht gekämpft.`);
      return;
    }
    if (def.kaiser && this.ensureKaiser()) { this.kaiserLive!.onAshore(isl, def); return; }
    if (def.mega && isMegaId(def.id)) { this.enterMega(isl, def.id); return; }
    if (def.kind === 'town') { this.onMessage(`Willkommen in ${where}! Sprich mit den Leuten – und probier deine Kombos an den Puppen.`); return; }
    if (def.kind === 'harbor') { this.onMessage(`${where}: ${def.info}`); return; }
    if (def.kind === 'quiet' && this.assets) {
      // ein kleines Dorf wie in 1.0: Leute schlendern umher und begrüßen die Seefahrer
      // handgebaute Länder: mehr Leute, und sie bleiben rund um ihr Dorf
      const site = def.site ? SITES[def.site] : null;
      const v = this.villages.get(def.id);
      const home: WalkIsland = v ? { ...isl, x: v.x, z: v.z, r: v.r } : isl;
      // 4.9.8b: Dorfleute stehen ruhig an freien Plätzen rund ums Dorf (fest aus der Inselkennung, kein Schlendern, keine Gesten)
      const folk: NpcRole[] = ['fischer', 'buerger', 'buerger', 'haendler', 'buerger', 'fischer', 'buerger', 'haendler'];
      const named = VILLAGE_NPCS[def.id] ?? [];
      // 6.0: am belebten Hafen kommen nur die Leute mit Namen dazu, der Rest hat dort schon sein Tagwerk
      const nFolk = this.harborLife?.island === def.id ? 0 : Math.max(1, (site ? site.villagers : 3) - named.length);
      const people: { role: NpcRole; d: TownNpcDef | null }[] = [...named.map((d) => ({ role: d.role, d })), ...folk.slice(0, nFolk).map((role) => ({ role, d: null }))];
      const rng = seeded(hashId(def.id) ^ 0x498b);
      for (const p of people) {
        const spot = this.villageSpot(home, rng);
        if (!spot) continue;
        // der Wurf bleibt auch bei Benannten stehen (gleiche Plätze); ihr Gesicht ist fest (dasselbe wie im Logbuch)
        const rolled = randomLook(rng, p.role);
        const n = new TownFolk(this.assets!, p.d ? villagerLook(p.d.id, p.role) : rolled, this.ground, p.role, (rng() * 4294967296) >>> 0, this.outlineNpcs, 1.1, !!p.d);
        n.townDef = p.d;
        n.station = { x: spot[0], z: spot[1], yaw: spot[2] };
        n.tgt.x = spot[0]; n.tgt.z = spot[1]; n.tgt.yaw = spot[2]; n.tgt.act = 'stand';
        n.placeAt(spot[0], spot[1], spot[2]);
        this.scene.add(n.char.holder);
        this.visitors.push(n);
      }
      this.onMessage(`${where}: ${def.info}`);
      // 6.0: solange dort ein Außenposten steht, verstecken sich die Leute (kein Geschenk mitten im Sturm)
      if (this.skirmish?.current?.e.islandId !== def.id) this.onVillage(def.id);
      return;
    }
    if (def.kind === 'marinefort' || def.kind === 'citadel') { this.spawnFortress(isl, def, idx); return; }
    if (def.kind !== 'camp' && def.kind !== 'boss' && def.kind !== 'ruin') { this.onMessage(`${where}: ${def.info}`); return; }
    const until = this.cleared.get(idx) ?? 0;
    if (until > this.env.clock && !this.questWantsClear(def.id)) { this.onMessage(`${where} ist ruhig – fürs Erste.`); return; }
    const enemyFaction: Faction = this.playerFaction === 'pirat' ? 'marine' : 'pirat';
    if (def.kind === 'boss') {
      const lv = def.level ?? 6;
      c.enterIsland(isl, lv >= 9 ? ['legende', 'hauptmann', 'fajiwirker', 'musketier', 'schildtraeger', 'schlaeger'] : ['legende', 'matrose', 'musketier', 'schildtraeger'], lv, enemyFaction, def.boss ?? 'Die Legende', { power: def.factionId ?? undefined });
      this.keyCamp(def.id);
      this.onMessage(`${where}: ${def.boss ?? 'Eine Legende'} erwartet dich!`);
      return;
    }
    if (def.kind === 'ruin') {
      const lv = def.level ?? 5;
      c.enterIsland(isl, ['fajiwirker', 'fajiwirker', 'schlaeger', 'musketier', 'schildtraeger', ...(lv >= 12 ? ['hauptmann' as const] : [])], lv, enemyFaction, undefined, { power: def.factionId ?? undefined });
      this.keyCamp(def.id);
      this.onMessage(`${where}: Faji-Wirker hüten die Ruine! (Stufe ${lv})`);
      return;
    }
    const level = def.level ?? 1;
    c.enterIsland(isl, CAMP_BY_LEVEL[Math.min(CAMP_BY_LEVEL.length - 1, level - 1)], level, enemyFaction, undefined, { power: def.factionId ?? undefined });
    this.keyCamp(def.id);
    this.onMessage(`${where}: Feindliches Lager! (Stufe ${level})`);
  }

  /**
   * 4.91: feste Schlüssel des Inselllagers („isl:<Insel>:<Platz>“) – stellen zwei Spieler dasselbe Lager auf, führt der Shard sie zu EINEM
   * Lager zusammen; nach dem Räumen bleibt es für alle gesperrt, bis der Shard es wieder freigibt
   */
  private keyCamp(id: string) {
    const c = this.combat;
    if (!c) return;
    let i = 0;
    for (const e of c.enemies) if (!e.tag && !e.netKey) e.netKey = `isl:${id}:${i++}`;
  }

  /**
   * Entern (Black Flag): Enterhaken fliegen, beide Schiffe werden Bord an Bord gezogen, dann schlagen Planken (Deckshöhe bis 1,8 m
   * Unterschied) oder Leitern über. Der Ablauf steckt in `DockingSystem`; hier bleibt das Gefecht.
   */
  private board(e: EnemyShip) {
    if (!this.player || !this.foot || !this.combat || this.docking.session) return;
    this.boarding = e;
    e.boarded = true;
    this.boardWon = false;
    this.boardRetreat = false;
    this.boardBack = 0;
    this.ship.speed = 0; this.ship.sailLevel = 0; this.ship.throttle = 0;
    e.ship.speed = 0; e.ship.sailLevel = 0; e.ship.frozen = 999; e.ship.ceasefire = 120;
    this.preyDG = new DeckGround(e.ship);
    this.docking.startBoarding(e.ship, this.preyDG);
    this.overlay?.showCutin('Entern!', '#A8322A');
    this.overlay?.speedlines(1);
    // 4.93-Audio: Enterhaken-Wurf, Haken schlägt ein, Seilzug – „Enterhaken los!“
    audio.grapple({ x: e.ship.x, z: e.ship.z });
  }

  // ---------- 6.0 · Ein Gegner will uns entern ----------

  private readonly boardGuard = { hands: 0, officer: false };
  private boarderT = 0;

  /** Abwehr am Enter-Posten – oder null, wenn gerade niemand entern darf (nicht am Steuer, festgemacht, vor Anker, im Raid, beim Überfall …) */
  private boardReady(): { hands: number; officer: boolean } | null {
    const s = this.ship;
    if (this.mode !== 'sail' || !this.player || this.prologue || this.raid || this.boarding || this.docking.session || this.docking.ladderId || this.docking.reede || s.moored || this.skirmish?.running
      || s.sinking > 0 || !s.alive || !this.gates.traffic || this.rideE) return null;
    const g = this.boardGuard, c = this.crewCmd;
    g.hands = c?.plan.entern ?? 0;
    g.officer = !!c?.crew.officers.some((x) => officerDef(x.o.def)?.role === 'enterer');
    return g;
  }

  /** Ankündigung, fliegende Haken, Ausgang */
  private onAiBoard(e: EnemyShip | null, what: 'anlauf' | 'haken' | AiBoardEnd) {
    const name = e?.name ? `Die „${e.name}“` : 'Der Gegner';
    if (what === 'anlauf') {
      crewHorn(0.22);
      this.onMessage(`${name} geht längsseits – sie wollen uns entern! Halt Abstand oder zerschieß ihren Rumpf.`);
      return;
    }
    if (what === 'haken') {
      this.boarderT = 0;
      this.overlay?.showCutin('Enterhaken!', '#A8322A');
      audio.grapple({ x: this.ship.x, z: this.ship.z });
      this.onMessage('Enterhaken liegen auf unserer Reling! Taue kappen, volle Fahrt oder eine Breitseite aus nächster Nähe.');
      return;
    }
    this.docking.foeHooks(null);
    if (what === 'bord') {
      if (e && this.boardReady()) { this.board(e); this.onMessage(`${name} liegt Bord an Bord. Räum ihr Deck – dann gehört ihr Schiff uns!`); }
      return;
    }
    if (!what) return;
    crewThud(0.36, true);
    this.onMessage({ gekappt: 'Taue gekappt! Der Angriff ist abgewehrt.', losgerissen: 'Losgerissen! Ihre Haken klatschen ins Wasser.', zerschossen: 'Volltreffer aus nächster Nähe – sie lassen die Taue fahren.', aufgegeben: 'Der Gegner bricht den Enterversuch ab.' }[what]);
  }

  /** Je Schritt: Taue nachführen, solange Haken liegen */
  private stepAiBoard(dt: number) {
    const N = this.naval, b = N?.aiBoard;
    if (!b || b.phase !== 'haken') return;
    this.boarderT += dt;
    const e = N!.enemies.find((o) => o.ship.entityId === b.attackerId);
    if (e) this.docking.foeHooks(e.ship, this.boarderT, b.cut);
  }

  /** Phasenwechsel des Enterkampfs (aus `DockingSystem`) */
  private onBoardPhase(ph: BoardingPhase) {
    const e = this.boarding;
    if (!e) return;
    if (ph === 'hooks') this.onMessage('Enterhaken fliegen! Die Schiffe werden zusammengezogen …');
    else if (ph === 'bridging') { this.onMessage(this.docking.session?.bridgeType === 'ladders' ? 'Belagerungsleitern haken sich an der Bordwand fest!' : 'Enterplanken schlagen auf die Reling!'); audio.play('board', 0.7); }
    else if (ph === 'fight') this.startBoardFight(e);
    else if (ph === 'done') this.endBoardCleanup(e);
  }

  /** Die Brücken stehen: Besatzung des Feindschiffs erscheint, die Spielfigur geht von ihrem Steuerrad aus los */
  private startBoardFight(e: EnemyShip) {
    if (!this.player || !this.foot || !this.combat || !this.preyDG) return;
    // Besatzung des Feindschiffs: 2 bis 7 Gegner nach Klasse und verbliebener Mannschaft
    const crewN = Math.max(2, Math.min(7, Math.round(e.ship.cls.crew * (0.4 + e.ship.crew * 0.6))));
    const kinds: EnemyKind[] = [];
    if (e.role === 'legende') kinds.push('legende');
    else if (e.ship.cls.L > 25) kinds.push('hauptmann');
    const pool: EnemyKind[] = e.level >= 4 ? ['matrose', 'schildtraeger', 'musketier', 'schlaeger', 'fajiwirker'] : ['matrose', 'matrose', 'musketier', 'schildtraeger'];
    while (kinds.length < crewN) kinds.push(pool[Math.floor(Math.random() * pool.length)]);
    this.combat.enterDeck(this.preyDG, kinds, e.level, e.ship.faction, e.name, e.power);
    // 5.0a-3: die Bord-Crew kämpft an der Reling mit und nimmt echten HP-Schaden (`CrewCommand.boardTick`)
    this.crewCmd?.boardBegin();
    this.goDeck();
    // steiler von oben: bei den größeren Schiffen stand sonst ein Mast mitten im Bild
    this.footPitch = 0.78;
    this.setSailFade(e.ship, true);
    this.onMessage(this.docking.session?.bridgeType === 'ladders' ? 'Zu den Leitern und hinauf aufs Feindschiff!' : 'Lauf über die Planken aufs Feindschiff!');
  }

  /** Enterkampf entschieden: Beute und Rückweg */
  private updateBoardVictory(dt: number) {
    const c = this.combat, f = this.foot;
    const e = this.boarding;
    if (!e || !c || !f || this.docking.session?.phase !== 'fight') return;
    const left = c.hostilesLeft;
    if (!this.boardWon && left > 0) this.crewCmd?.boardTick(dt, left, e.level);
    if (!this.boardWon && left === 0) {
      this.boardWon = true;
      this.crewCmd?.boardEnd();
      this.overlay?.showBanner('Schiff erobert!', 'Lauf zurück an Bord – die Beute gehört dir');
      this.onBoardWon(e);
    }
    if (!(this.boardWon || this.boardRetreat) || !this.ownDG || this.deckGround !== this.ownDG) { this.boardBack = 0; return; }
    // wieder auf dem eigenen Deck: Planken und Leitern werden eingeholt
    this.boardBack += dt;
    // 5.0a-4: die Brücken bleiben liegen, bis der Enter-Trupp zurück an Bord ist (höchstens `returnWait`, danach holt ihn die Sicherung)
    const away = this.crewDeck?.away ?? 0;
    if (this.boardBack > 0.6 && (away === 0 || this.boardBack > BOARD_X.returnWait)) this.docking.endBoarding();
  }

  /** Brücken sind abgebaut: Feindschiff freigeben (oder erobern), Gefecht beenden */
  private endBoardCleanup(e: EnemyShip) {
    this.setSailFade(e.ship, false);
    e.boarded = false;
    e.ship.frozen = 0;
    e.ship.ceasefire = 0;
    const won = this.boardWon;
    if (this.crewCmd?.boardLog.active) this.crewCmd.boardEnd();
    this.boarding = null;
    this.boardWon = false; this.boardRetreat = false; this.boardBack = 0;
    this.preyDG = null;
    this.combat?.leaveIsland();
    this.events.cancel();
    if (this.combat) this.combat.allies = [];
    if (won) this.naval?.capture(e);
    this.onMessage(won ? 'Brücken eingeholt – die Prise geht unter, die Beute treibt herüber.' : 'Brücken eingeholt.');
  }

  /**
   * Notfall (K.O. der Spielfigur): du wirst an Bord gebracht, Brücken und Leitern werden sofort eingeholt. Ein Erzähl-Sprung,
   * kein Laufweg: nur hier, nicht beim Landgang, Entern oder Anlegen.
   */
  /** 4.9: Erschöpfung beim Wasserlaufen – Gischt-Blende, dann sauber an Deck bzw. an Land (`stepWaterRescue`) */
  private waterRescue: { t: number; done: boolean } | null = null;
  private readonly rescuePt = { x: 0, z: 0, yaw: 0 };
  private readonly rescuePiers: Pier[] = [];
  private readonly rescueIsles: WalkIsland[] = [];
  /** Zählt Rettungen (Prüfungen): an Deck, am Steg, am Strand */
  readonly rescueStats = { deck: 0, pier: 0, shore: 0 };

  private onExhausted(x: number, y: number, z: number) {
    if (this.waterRescue || this.prologue || this.mode !== 'foot' || !this.foot) return;
    this.waterRescue = { t: 0, done: false };
    const vfx = this.cataclysm.vfx;
    vfx.burst('drop', x, y + 0.3, z, 22, 9, FOAM_COL, { up: 9, size: 0.55, life: 1.2 });
    vfx.burst('mist', x, y + 0.8, z, 6, 2.5, FOAM_COL, { up: 2, size: 4, life: 1.6 });
    vfx.surfaceHit(x, y, z, 2.6, FOAM_COL, 1);
    audio.play('splash', 1, { x, y, z });
    audio.play('tidalRoar', 0.35, { x, y, z });
    this.overlay?.spray(true);
  }

  /** Je Logikschritt: Blende hinein, Ortswechsel auf dem Höhepunkt, Blende hinaus */
  private stepWaterRescue(dt: number) {
    const r = this.waterRescue;
    if (!r) return;
    r.t += dt;
    if (!r.done && r.t >= WATER_RESCUE.fade) { r.done = true; this.rescueFromWater(); }
    if (r.t >= WATER_RESCUE.fade + WATER_RESCUE.hold) this.overlay?.spray(false);
    if (r.t >= WATER_RESCUE.fade + WATER_RESCUE.hold + WATER_RESCUE.out) this.waterRescue = null;
  }

  /** Ortswechsel: an Deck des eigenen Schiffs (am Achterdeck neben dem Steuerrad), sonst ans Land des nächsten Stegs bzw. an den Strand */
  private rescueFromWater() {
    const f = this.foot;
    if (!f) return;
    const shipReady = !this.stowed && this.ship.alive && !this.raid && !this.boarding && !this.docking.session && this.mode === 'foot';
    let pierDist = Infinity, pier: Pier | null = null;
    if (!shipReady) for (const p of this.ground.getNearbyPiers(f.x, f.z, WATER_RESCUE.pierRange, this.rescuePiers)) {
      const d = Math.min(Math.hypot(p.ax - f.x, p.az - f.z), Math.hypot(p.bx - f.x, p.bz - f.z));
      if (d < pierDist) { pierDist = d; pier = p; }
    }
    const kind = rescueKind({ shipReady, pierDist });
    const pt = this.rescuePt;
    if (kind === 'deck') {
      this.ownDeck = true; this.landed = false; this.footIsland = null;
      const dg = this.ownDeckGround();
      this.deckGround = dg;
      const at = dg.world(0, this.ship.model.helm.z - 1.4);
      f.place(at.x, at.z, this.ship.heading, this.groundProxy);
      this.footYaw = this.ship.heading;
      this.setSailFade(this.ship, true);
      this.onMessage('Erschöpft – du wirst an Bord gezogen.');
    } else {
      let isle: WalkIsland | null = null, best = Infinity;
      for (const i of this.ground.getNearbyIslands(f.x, f.z, 2400, this.rescueIsles)) { const d = Math.hypot(i.x - f.x, i.z - f.z) - i.r; if (d < best) { best = d; isle = i; } }
      if (kind === 'pier' && pier) pierLandEnd(pier, isle?.x ?? pier.ax, isle?.z ?? pier.az, pt);
      else if (isle) {
        // Strand: von der Inselmitte Richtung Figur, bis der Boden über dem Wasser liegt
        const dx = f.x - isle.x, dz = f.z - isle.z, d = Math.hypot(dx, dz) || 1;
        pt.x = isle.x; pt.z = isle.z; pt.yaw = Math.atan2(-dx, -dz);
        for (let k = 0.95; k > 0.1; k -= 0.05) {
          const x = isle.x + (dx / d) * isle.r * k, z = isle.z + (dz / d) * isle.r * k, h = this.ground.height(x, z);
          if (Number.isFinite(h) && h > 0.6) { pt.x = x; pt.z = z; break; }
        }
      } else { pt.x = HOME_SPAWN.x; pt.z = HOME_SPAWN.z; pt.yaw = 0; }
      this.ownDeck = false; this.deckGround = null; this.landed = true;
      f.place(pt.x, pt.z, pt.yaw, this.groundProxy);
      this.footYaw = pt.yaw;
      this.onMessage(kind === 'pier' ? 'Erschöpft – du schleppst dich an den Steg.' : 'Erschöpft – die Brandung spült dich an den Strand.');
    }
    this.rescueStats[kind]++;
    f.stamina = f.maxStamina * WATER_RESCUE.stamina;
    this.cataclysm.vfx.burst('drop', f.x, f.y + 0.4, f.z, 10, 4, FOAM_COL, { up: 4, size: 0.4, life: 0.8 });
    audio.play('splash', 0.7, { x: f.x, y: f.y, z: f.z });
  }

  private rescueToShip() {
    this.skirmish?.leaveIsland(true);
    if (this.boarding) { this.docking.abortBoarding(); }
    const c = this.combat;
    if (c?.activeIsland) {
      const idx = this.ground.islands.indexOf(c.activeIsland);
      if (c.hostilesLeft === 0) this.cleared.set(idx, this.env.clock + 300);
      c.leaveIsland();
    }
    this.events.cancel();
    if (this.foot) { this.foot.stopEffects(); this.foot.onFoot = false; }
    for (const n of this.visitors) n.dispose();
    this.visitors = [];
    if (this.combat) this.combat.allies = [];
    this.ownDeck = false;
    this.landed = false;
    this.deckGround = null;
    this.setSailFade(this.ship, false);
    this.setMode('sail');
  }

  /** Wo steht die Spielfigur? Leitet das Deck unter ihr ab und löst Landung und Rückkehr aus (zu Fuß über Gangway, Watweg oder Planke) */
  private updateWhere(_dt: number) {
    const f = this.foot;
    if (this.mode !== 'foot' || !f) return;
    this.deckGround = this.composite.deckAtPoint(f.x, f.z, f.y);
    if (this.docking.isClimbing || this.cinematic > 0 || this.downT > 0 || this.boarding) return;
    const onOwn = !!this.ownDG && this.deckGround === this.ownDG;
    if (this.ownDeck && !onOwn && !this.composite.onBridge(f.x, f.z, f.y)) {
      if (this.ship.moored || this.docking.ladderId) { if (Number.isFinite(this.ground.height(f.x, f.z))) this.arriveAshore(); }
      // 4.7C: über die Reling ins Meer gesprungen (auf See, ohne Gangway): das Schiff ist verlassen, zurück geht es übers Deck
      // 6.0: oder ohne festzumachen direkt auf einen Steg oder den Strand gesprungen – auch das ist ein Landgang (sonst blieb die Insel ohne Leben und Wachen)
      else if (f.onWater || (!this.deckGround && f.fighter.grounded && this.ground.islandAt(f.x, f.z, 8))) { this.ownDeck = false; this.landed = true; this.footIsland = null; this.setSailFade(this.ship, false); }
    } else if (this.landed && onOwn && this.ship.sinking <= 0) this.returnedToShip();
    // 4.7C: zu Fuß übers Wasser an einer (anderen) Insel angekommen – dort beginnt das Leben der Insel wie nach einer Landung
    if (this.landed && !this.deckGround && !f.onWater && !this.raid && f.fighter.grounded) {
      const isl = this.ground.islandAt(f.x, f.z, 0);
      if (isl && isl !== this.footIsland) {
        this.footIsland = isl;
        if (this.combat?.activeIsland !== isl) { this.leaveIslandOnFoot(); this.spawnCamp(isl); this.skirmish?.onAshore(this.islandDefs[this.ground.islands.indexOf(isl)]?.id ?? ''); }
      }
    }
    // 6.0: im Groß-Raid übers Wasser an den Strand gelaufen – die Landung zählt, sobald sie offen ist (Truppe und Garnison wie beim Beiboot)
    if (this.raid?.session.state.landingOpen && this.landed && !this.footIsland && !this.deckGround && !f.onWater && f.fighter.grounded && this.ground.islandAt(f.x, f.z, 0)) this.arriveAshore();
  }

  /** 4.7C: die Insel zu Fuß verlassen (übers Wasser): Lager, Ereignisse und Besucher der alten Insel enden */
  private leaveIslandOnFoot() {
    const c = this.combat;
    if (c?.activeIsland) {
      const idx = this.ground.islands.indexOf(c.activeIsland);
      if (c.hostilesLeft === 0) this.cleared.set(idx, this.env.clock + 300);
      c.leaveIsland();
    }
    this.leaveMega();
    this.kaiserLive?.leaveIsland();
    this.skirmish?.leaveIsland();
    this.events.cancel();
    for (const n of this.visitors) n.dispose();
    this.visitors = [];
  }

  private readonly noOthers = new Float32Array(5);
  /** 4.9.8b-MemOpt: Pause des Insellebens auf hoher See (Zustand und Zähler für Prüfungen) */
  readonly lifePause = { paused: false, shore: 0, resumes: 0 };
  private readonly lifeLv = { market: 1, hammer: 1, gulls: 1, tavern: 0.4 };
  private updateNpcs(dt: number) {
    const p = this.mode === 'foot' && this.foot ? this.npcTmp.set(this.foot.x, this.foot.y, this.foot.z) : null;
    const sp = p && this.foot ? this.foot.speed : 0;
    const cam = this.camera.position;
    // 4.9.8b-MemOpt: weiter als 400 m vor der Küste von Ankerglück ruhen Bewohner und Tiere (Animation, Wege, KI); ab 380 m geht es nahtlos
    // nach der jetzigen Weltzeit weiter (`IslandLife.resume`). Die Insel bleibt angeheftet: kein Neuladen bei der Rückkehr.
    const home = this.townLife ? this.ground.islands[0] : null;
    if (home) {
      const shore = Math.hypot(this.x - home.x, this.z - home.z) - home.r;
      const was = this.lifePause.paused;
      this.lifePause.shore = shore;
      this.lifePause.paused = lifePauseNext(was, shore);
      if (was && !this.lifePause.paused) {
        this.lifePause.resumes++;
        this.harborLife?.release();
        this.townLife!.resume(this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0);
      }
    }
    const paused = this.lifePause.paused;
    if (this.townLife && !paused) {
      this.townLife.update(dt, this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0, p, sp, cam);
      const hm = this.harborMaster;
      if (hm && hm.holder.visible) hm.update(dt, p, Math.hypot(cam.x - hm.x, cam.z - hm.z));
      audio.setLife(this.townLife.audio(this.env.time, this.lifeLv));
    }
    // 6.0: ruht Ankerglück, arbeiten seine Leute im nächsten freundlichen Hafen (außerhalb der Sicht gesetzt und gelöst)
    const hl = this.harborLife;
    if (hl && this.townLife) {
      const free = paused && !this.raid && !this.title.active && !this.prologue && this.gates.traffic;
      hl.update(dt, p ? p.x : this.x, p ? p.z : this.z, free, this.harborPool(), this.figureDist, this.figureDist < 90 ? 0.6 : 1, this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0);
      const l = hl.life;
      // Marktstimmen, Schmiede, Schenke folgen Stunde und Wetter des Hafens, in dem gerade Leute sind
      if (l) { l.update(dt, this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0, p, sp, cam); audio.setLife(l.audio(this.env.time, this.lifeLv)); }
    }
    if (!paused) this.wildlife?.update(dt, this.env.time, this.env.weather.target, this.env.weather.p.fury ?? 0, p, sp, this.ship ? this.ship : null, cam);
    // Möwen der übrigen See folgen demselben Wetter-Tor (Orkan: keine, Sturm: wenige und tief)
    if (this.life) {
      const f = faunaState(this.env.time, weatherMode(this.env.weather.target, this.env.weather.p.fury ?? 0), this.faunaSt);
      this.life.gate.shown = f.gullsShown; this.life.gate.height = f.gullHeight;
    }
    for (const n of this.captains) n.update(dt, p, sp, this.noOthers, 0, Math.hypot(cam.x - n.x, cam.z - n.z));
    for (const n of this.visitors) n.update(dt, p, sp, this.noOthers, 0, Math.hypot(cam.x - n.x, cam.z - n.z));
  }

  /** 6.0: Fill-Bewohner mit ihrer Rolle (fest nach dem Aufbau der Stadt) */
  private poolMemo: { f: TownFolk; role: string }[] | null = null;
  private harborPool() {
    const t = this.townLife!;
    if (!this.poolMemo || this.poolMemo.length !== t.fill.length) this.poolMemo = t.fill.map((f, i) => ({ f, role: t.roster[i].def.role }));
    return this.poolMemo;
  }

  /** 4.9.8b: Kapitäne der geteilten Welt in der Stadt (stehen ruhig, eigene Liste neben dem Inselleben) */
  private readonly captains: TownFolk[] = [];

  /** 4.9.8b: freier Stehplatz rund um ein Dorf (keine Hindernisse, nicht im Wasser), Blick zur Dorfmitte */
  private villageSpot(home: WalkIsland, rng: () => number): [number, number, number] | null {
    for (let i = 0; i < 30; i++) {
      const a = rng() * Math.PI * 2, r = home.r * (0.15 + rng() * 0.45);
      const x = home.x + Math.cos(a) * r, z = home.z + Math.sin(a) * r;
      const y = this.ground.height(x, z);
      if (!Number.isFinite(y) || y < 0.6) continue;
      const c = this.ground.constrain(x, z, 0.6, y);
      if (Math.hypot(c.x - x, c.z - z) > 0.01) continue;
      if (this.visitors.some((v) => Math.hypot(v.x - x, v.z - z) < 2.2)) continue;
      return [x, z, Math.atan2(home.x - x, home.z - z)];
    }
    return null;
  }

  /** 4.9.8b: Amboss-Schlag des Schmieds – Klang genau am Amboss, im Takt der Animation */
  private strikeAnvil(x: number, y: number, z: number) {
    audio.anvilStrike(x, y, z);
  }

  /**
   * Startbildschirm: das Prachtschiff (Galeone im Gold der Sturmkrone) segelt durch drei Stimmungen, Zeit und Wetter gehören der Regie
   * (siehe titleDirector.ts). Das Schiff steht auf einem neuen Platz und das eigene Schiff kommt beim Spielstart aus dem Spielstand zurück.
   */
  titleMood() {
    this.title.stop();
    this.setState({ boat: null });
    this.setShip(TITLE_SHIP.tier, TITLE_SHIP.look, 'kugel', 1, 'pirat', 1);
    // Inselschilder gehören zum Spiel (nach „Zurück zum Titel“ blieben die zuletzt gezeigten stehen und sähen aus der Ferne wie dunkle Striche aus)
    for (const sl of this.slots) { const lab = sl.vis?.label; if (lab) lab.visible = false; }
    this.title.start();
  }

  // ---------------------------------------------------------------------------------------------------------------
  // 4.91: Klassen-Vorschau der Charaktererstellung in der echten Welt (echte Engine, Effekt-Schmiede, 3-Akt-Kino-Regie)
  // ---------------------------------------------------------------------------------------------------------------

  /** Zustand der Vorschau (die Maße stehen in `data/showcaseArena.ts`) */
  readonly arena = {
    on: false, sea: false, style: 'schwert' as StyleId, action: 'saebel' as ActionStyleId,
    targets: [null, null, null] as (EnemyShip | null)[], pending: [false, false, false], respawnT: [0, 0, 0],
    win: null as { x: number; y: number; w: number; h: number } | null,
    gates: null as WorldGates | null,
    idleT: 0, demoI: 0, demoT: 0,
    /** zeitversetzte Eingaben (Kombo-Schläge, Ultimate nach dem Erwachen) */
    queue: [] as { t: number; a: ActionId; ult?: boolean }[],
    part: null as ArenaPart | null, act: -1,
    spot: { x: 0, z: 0, yaw: 0, dx: 0, dz: 0 },
    stats: { plays: 0, attacks: 0, forms: 0, geist: 0, ults: 0, legends: 0, demo: 0, targets: 0, respawns: 0, sea: 0, land: 0 },
  };
  private readonly arenaCamPose: ArenaCam = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 50 };
  /**
   * Rückruf beim Wechsel des Vorschau-Teils bzw. Ultimate-Akts (Anzeige im Fenster der Charaktererstellung). 4.93A: `chips` = die Anzeige der
   * Kino-Endgame-Regie (vier Phasen, beim Himmelssturz vier Stufen); null = die drei Akte der älteren Regie.
   */
  onArenaPart: ((p: ArenaPart | null, act: number, chips: readonly string[] | null) => void) | null = null;
  /** Eingabe der Welt (Vorschau-Knöpfe drücken über sie) */
  arenaInput: Input | null = null;

  /**
   * Vorschau beginnen: Titelbild verlassen, Welt still (keine Begegnungen, keine Mitspieler), die Figur mit dem Aussehen aus dem Editor in der
   * gewählten Klasse auf Stufe 60 (alle zehn Formen, Ultimate, Geistes-Faji) – an Land auf dem Übungsplatz, auf See am Steuer.
   */
  startArena(look: CharacterLook, style: StyleId, action: ActionStyleId, sea: boolean) {
    const a = this.arena;
    if (!this.foot || !this.player) return;
    if (!a.on) {
      this.leaveTitle();
      a.gates = { ...this.gates };
      this.setGates({ traffic: false, presence: false, leash: false, stage: false });
      a.on = true;
      // 6.0: immer heller Vormittag bei klarem Wetter, egal welche Titelszene gerade lief
      this.env.setState({ time: ARENA.hour, weather: 'klar' });
      this.env.timeSpeed = 0;
      this.env.weather.auto = false;
    }
    this.setArenaClass(look, style, action);
    this.setArenaSea(sea, true);
    // 6.0: harter Schnitt vom Titelbild – die Überblendung quer über die Bucht ließ die Figur beim Öffnen sekundenlang als Punkt im Fenster stehen
    this.camCutOnce = true;
  }

  /** Klasse der Vorschau wechseln (Aussehen bleibt) */
  setArenaClass(look: CharacterLook, style: StyleId, action: ActionStyleId) {
    const a = this.arena, foot = this.foot;
    if (!foot) return;
    a.style = style; a.action = action;
    // 4.93B-1: die Vorschau ist eine Klassenwahl – für den Säbel lädt das Säbel-Kit (eigener Bereich, frei beim Wechsel bzw. Verlassen)
    if (action === 'saebel') this.wantSabreKit('preview:saebel'); else this.dropSabreKit('preview:saebel');
    this.updatePlayer(look, style, action);
    this.setActionStyle(action);
    foot.engine.setClass(10, true);
    foot.engine.setGeist([5, 5, 5, 5]);
    this.cine.reset();
    this.arenaReset();
  }

  /** Vorschau an Land bzw. auf See */
  setArenaSea(sea: boolean, force = false) {
    const a = this.arena;
    if (!a.on || (!force && a.sea === sea)) return;
    a.sea = sea;
    this.cine.reset();
    this.cataclysm.reset();
    this.arenaReset();
    if (sea) this.arenaToSea(); else this.arenaToLand();
  }

  private arenaReset() {
    const a = this.arena;
    if (this.foot) this.foot.engine.forceUlt = null;
    a.queue.length = 0; a.idleT = 0; a.demoI = 0; a.demoT = 0; a.part = null; a.act = -1;
    for (let i = 0; i < 10; i++) this.helmCd[i] = 0;
    for (let i = 0; i < 4; i++) this.helmGeistCd[i] = 0;
    this.helmUlt.live = false; this.helmUlt.target = null; this.helmUlt.back = false; this.helmUlt.chainU = 0;
    if (this.foot) this.foot.helmCast = false;
    this.kino.end();
    this.kinoRelease();
    audio.kinoSilence();
    this.onArenaPart?.(null, -1, null);
  }

  /** 4.93A: Anzeige des Vorschau-Teils – Ultimates der Kino-Endgame-Regie zeigen vier Phasen, der Himmelssturz vier Stufen */
  private arenaChips(p: ArenaPart | null): readonly string[] | null {
    if (!p) return null;
    if (p.kind === 'legend') return LEGEND_STAGE_CHIPS;
    return p.kind === 'ult' && isKinoStyle(this.arena.action) ? KINO_PHASE_CHIPS : null;
  }

  /** an Land: Übungsplatz von Ankerglück vor den Übungspuppen */
  private arenaToLand() {
    const a = this.arena, foot = this.foot!, c = this.combat;
    this.arenaClearTargets();
    const home = this.ground.islands[0];
    const dm = c ? c.trainingDummies : [];
    const dx = dm.length ? dm.reduce((s, d) => s + d.x, 0) / dm.length : home.x;
    const dz = dm.length ? dm.reduce((s, d) => s + d.z, 0) / dm.length : home.z + ANKER_DUMMIES[0][1];
    // die Figur steht zur Inselmitte hin vor den Puppen
    const ix = home.x - dx, iz = home.z - dz, il = Math.hypot(ix, iz) || 1;
    const fx = dx + (ix / il) * ARENA.landDist, fz = dz + (iz / il) * ARENA.landDist;
    a.spot.x = fx; a.spot.z = fz; a.spot.dx = dx; a.spot.dz = dz; a.spot.yaw = Math.atan2(dx - fx, dz - fz);
    if (this.mode === 'sail') this.goDeck();
    this.ship.moored = null;
    this.ownDeck = false;
    this.deckGround = null;
    foot.place(fx, fz, a.spot.yaw, this.groundProxy);
    foot.onFoot = true;
    this.landed = true;
    this.footIsland = this.ground.islandAt(fx, fz, 8);
    this.footYaw = a.spot.yaw + ARENA.view;
    this.setSailFade(this.ship, false);
    this.setMode('foot');
    a.stats.land++;
  }

  /** auf See: freie See vor Ankerglück, die Figur am Steuer, Zielschiff und zwei Begleiter in rund 140 m */
  private arenaToSea() {
    const a = this.arena, home = this.ground.islands[0];
    let x = home.x, z = home.z - ARENA.fromHome, heading = Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.3;
      const px = home.x + Math.sin(ang) * ARENA.fromHome, pz = home.z + Math.cos(ang) * ARENA.fromHome;
      const h = ang + Math.PI / 2;
      const ok = !this.ground.islandAt(px, pz, ARENA.clear) && !this.ground.islandAt(px + Math.cos(h) * ARENA.targetDist, pz - Math.sin(h) * ARENA.targetDist, ARENA.clear * 0.6);
      if (ok) { x = px; z = pz; heading = h; break; }
    }
    this.teleport(x, z, heading);
    const s = this.ship;
    s.moored = null; s.speed = 0; s.throttle = 0; s.sailLevel = 1;
    this.arenaClearTargets();
    a.respawnT[0] = a.respawnT[1] = a.respawnT[2] = 0.01;
    a.stats.sea++;
  }

  private arenaClearTargets() {
    const a = this.arena, nav = this.naval;
    for (let i = 0; i < 3; i++) {
      const e = a.targets[i];
      if (e && nav && nav.enemies.includes(e)) nav.removeEventShip(e);
      a.targets[i] = null; a.respawnT[i] = 0;
    }
    if (nav && nav.aimTarget?.showcase) nav.aimTarget = null;
  }

  /** Vorschau-Teil abspielen (Knopf): Standardangriff, Form 1 … 10, Geistes-Faji 1 … 4, Ultimate */
  arenaPlay(kind: ArenaKind, slot = 0) {
    const a = this.arena, foot = this.foot, input = this.arenaInput;
    if (!a.on || !foot || !input) return;
    a.idleT = 0;
    a.stats.plays++;
    if (this.cine.active) return;
    const f = foot.fighter;
    const nav = this.naval, s = this.ship;
    a.part = { kind, slot }; a.act = -1;
    this.onArenaPart?.(a.part, -1, this.arenaChips(a.part));
    if (kind === 'attack') {
      a.stats.attacks++;
      if (a.sea && nav) {
        const t = a.targets[0];
        if (t && t.ship.alive) {
          const toT = Math.atan2(t.ship.x - s.x, t.ship.z - s.z), side = Math.sin(toT - s.heading) > 0 ? -1 : 1;
          s.reloadL = 0; s.reloadR = 0;
          nav.broadside(s, side, Math.hypot(t.ship.x - s.x, t.ship.z - s.z), Math.max(30, nav.canDmg), 'kugel', t.ship);
        }
      } else for (let i = 0; i < ARENA.lightHits; i++) a.queue.push({ t: i * ARENA.lightGap, a: 'attack' });
      return;
    }
    if (kind === 'form') {
      a.stats.forms++;
      const n = Math.max(1, Math.min(10, slot));
      if (a.sea && nav) { this.helmCd[n - 1] = 0; this.castHelmArt(n, nav, s); }
      else { f.skillCd[n - 1] = 0; input.inject(ART_ACTIONS[n - 1]); }
      return;
    }
    if (kind === 'geist') {
      a.stats.geist++;
      const n = Math.max(1, Math.min(4, slot));
      if (a.sea && nav) { this.helmGeistCd[n - 1] = 0; this.castHelmGeist(n, nav, s); }
      else { f.geistCd[n - 1] = 0; input.inject(GEIST_ACTIONS[n - 1]); }
      return;
    }
    // Ultimate: volle Willenskraft, Erwachen, kurz darauf das Ultimate (auf See vom Steuer gegen das Zielschiff). In der Vorschau darf man es
    // immer wieder abspielen: ein schon genutztes Erwachen klingt im nächsten Schritt aus (Aura aus), dann beginnt alles von vorn
    // 4.92: `legend` = das legendäre Ultimate der Stufe 101 (Himmelssturz: Meteoriten-Kataklysmus) – für jede Klasse
    foot.engine.forceUlt = kind === 'legend' ? SKYFALL_ULTIMATE : null;
    if (kind === 'legend') a.stats.legends++;
    a.stats.ults++;
    if (f.awakenT > 0 && !f.ultReady) f.awakenT = 0.001;
    f.will = WILL.max;
    if (a.sea) { if (a.targets[0] && nav) nav.aimTarget = a.targets[0]; this.helmUltimate(); }
    else if (f.awakenT > 0 && f.ultReady) input.inject('awaken');
    else { input.inject('awaken'); a.queue.push({ t: ARENA.chain, a: 'awaken', ult: true }); }
  }

  /** Fenster der Vorschau (CSS-Pixel); null = ganzer Bildschirm */
  arenaWindow(r: { x: number; y: number; w: number; h: number } | null) { this.arena.win = r; }

  /** Vorschau beenden (Zielschiffe weg, Welt wie vorher); `title` = zurück zum Titelbild */
  endArena(title: boolean) {
    const a = this.arena;
    if (!a.on) return;
    this.cine.reset();
    this.cataclysm.reset();
    this.arenaReset();
    this.arenaClearTargets();
    a.on = false;
    this.dropSabreKit('preview:saebel');
    a.win = null;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    if (a.gates) this.setGates(a.gates);
    a.gates = null;
    this.env.timeSpeed = 1;
    this.env.weather.auto = true;
    if (title) this.titleMood();
  }

  /**
   * Akt-Anzeige des Ultimates (je Logikschritt UND je gezeichnetem Bild: im Hit-Stop des Impact-Frames läuft kaum ein Logikschritt).
   * 4.93A: die Kino-Endgame-Regie zeigt ihre vier Phasen (Aufbau, Entladung, Einschlag, Nachbeben), der Himmelssturz seine vier Stufen;
   * läuft die Regie schon aus, während die Kamera noch zurückfährt, bleibt die letzte Marke stehen.
   */
  private arenaActTick() {
    const a = this.arena;
    if (!a.on) return;
    const chips = this.arenaChips(a.part), ktl = this.kino.tl;
    let act = -1;
    if (chips) {
      if (ktl && ktl.kind === 'ultimate' && this.kino.phase !== 'idle') act = ktl.stages.length === chips.length ? stageAt(ktl, this.kino.t) : DIRECTOR_PHASES.indexOf(this.kino.phase);
      else if (this.cine.active) act = a.act;
    } else act = this.cine.active ? this.cine.actIndex : -1;
    if (act !== a.act) { a.act = act; if (a.part) this.onArenaPart?.(a.part, act, chips); }
  }

  /** je Logikschritt: Figur und Schiff halten, Zielschiffe neu aufstellen, zeitversetzte Eingaben, Vorführung ohne Klick, Akt-Anzeige */
  private stepArena(dt: number) {
    const a = this.arena;
    if (!a.on) return;
    const foot = this.foot, nav = this.naval, input = this.arenaInput;
    if (foot) { foot.hp = foot.maxHp; foot.fighter.stamina = Math.max(foot.fighter.stamina, 50); }
    const s = this.ship;
    s.hull = s.maxHull;
    if (a.sea) {
      s.speed = 0; s.throttle = 0;
      for (let i = 0; i < 3; i++) {
        const e = a.targets[i];
        if (e && (!nav?.enemies.includes(e) || !e.ship.alive || e.ship.sinking > 0)) {
          // gesunken (Ultimate, Breitseite): nach kurzer Zeit ein neues an derselben Stelle
          if (a.respawnT[i] <= 0) a.respawnT[i] = ARENA.respawn;
          a.respawnT[i] -= dt;
          if (a.respawnT[i] <= 0) { if (nav && nav.enemies.includes(e)) nav.removeEventShip(e); a.targets[i] = null; a.respawnT[i] = 0.01; }
          continue;
        }
        if (!e && !a.pending[i] && a.respawnT[i] > 0) {
          a.respawnT[i] -= dt;
          if (a.respawnT[i] <= 0 && nav) {
            const spot = arenaTargets(s.x, s.z, s.heading)[i];
            a.pending[i] = true;
            const idx = i;
            nav.queueShowcase(spot.x, spot.z, spot.heading, spot.tier, idx === 0 ? 'kurogane' : 'england', idx === 0 ? 'Zielschiff „Schwarze Brandung“' : 'Begleitschiff', (ne) => {
              a.pending[idx] = false;
              if (!a.on || !a.sea) { nav.removeEventShip(ne); return; }
              a.targets[idx] = ne; a.respawnT[idx] = 0;
              a.stats.targets++;
              if (idx === 0) nav.aimTarget = ne;
            });
            a.stats.respawns++;
          }
        }
        if (e && i === 0 && nav && !nav.aimTarget) nav.aimTarget = e;
      }
    }
    // zeitversetzte Eingaben
    if (input) for (let i = a.queue.length - 1; i >= 0; i--) {
      const q = a.queue[i];
      q.t -= dt;
      if (q.t > 0) continue;
      a.queue.splice(i, 1);
      if (q.ult && foot && !(foot.fighter.awakenT > 0 && foot.fighter.ultReady)) continue;
      input.inject(q.a);
    }
    this.arenaActTick();
    // Vorführung ohne Klick – nie, während man an Land frei läuft oder die Kamera dreht (Spielkamera seit 4.93B-1-Overhaul)
    if (this.cine.active || this.cataclysm.active) return;
    if (input && !a.sea) {
      const mv = input.move(), ld = input.lookDelta();
      if (mv.x || mv.y || ld.x || ld.y) a.idleT = 0;
    }
    a.idleT += dt;
    if (a.idleT < ARENA.idle) return;
    a.demoT -= dt;
    if (a.demoT > 0) return;
    const p = ARENA_DEMO[a.demoI % ARENA_DEMO.length];
    a.demoI++;
    a.demoT = ARENA.demoGap;
    a.stats.demo++;
    const idle = a.idleT;
    this.arenaPlay(p.kind, p.slot);
    a.idleT = idle;
  }

  /**
   * Kamera der Vorschau: auf See die weite Seegefechts-Kamera (außer in der Kino-Regie). An Land seit 4.93B-1-Overhaul die echte Spielkamera
   * (4-Stufen-Schulterkamera mit Spring-Arm, wie im Spiel: frei über die Insel laufen, rechte Maustaste ziehen = drehen, Mausrad = Zoom) –
   * die feste Seitenansicht zwischen Figur und Puppen verlor die Figur, sobald sie den Übungsplatz verließ. Bildmitte und Sichtfeld folgen
   * in beiden Fällen dem Vorschaufenster.
   */
  private arenaCamera(cam: PerspectiveCamera) {
    const a = this.arena, C = this.arenaCamPose;
    const r = a.win;
    const aspW = r ? r.w / Math.max(1, r.h) : cam.aspect;
    if (!this.cine.active && a.sea) {
      const s = this.ship, t = a.targets[0];
      const tx = t ? t.ship.x : s.x + Math.cos(s.heading) * ARENA.targetDist, tz = t ? t.ship.z : s.z - Math.sin(s.heading) * ARENA.targetDist;
      seaCameraPose(s.x, s.z, s.cls.L, tx, tz, aspW, C);
      cam.position.set(C.px, C.py, C.pz);
      cam.lookAt(C.lx, C.ly, C.lz);
      cam.fov = C.fov;
      this.focus.set(C.lx, C.ly, C.lz);
    }
    if (r) {
      const W = innerWidth, H = innerHeight;
      cam.fov = Math.min(150, (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * (H / Math.max(80, r.h))) * 180) / Math.PI);
      cam.setViewOffset(W, H, W / 2 - (r.x + r.w / 2), H / 2 - (r.y + r.h / 2), W, H);
    } else cam.clearViewOffset();
  }

  /** Beim Betreten des Spiels läuft der Tag wieder, das Wetter wechselt wieder von selbst */
  leaveTitle() {
    this.title.stop();
    this.title.releaseCamera(this.camera);
    this.env.timeSpeed = 1;
    this.env.weather.auto = true;
  }

  /** Munition wählen (Taste und Knopf der Schiffstafel) */
  /** Spezialmunition ist erst nach dem Freischalten im Hafen wählbar (Game setzt die Prüfung); null = alles erlaubt */
  ammoOk: ((id: AmmoId) => boolean) | null = null;
  ammoLockText: ((id: AmmoId) => string) | null = null;
  onAmmoUnlock: (() => void) | null = null;
  selectAmmo(id: AmmoId) {
    if (this.ammoOk && !this.ammoOk(id)) { this.onMessage(this.ammoLockText?.(id) ?? 'Diese Munition ist noch nicht freigeschaltet.'); return; }
    this.ship.ammo = id;
    this.onMessage(`Munition: ${AMMO[id].n} – ${AMMO[id].d}`);
  }

  /** Im Menü: Wellen, Gischt und Leben laufen weiter; Schiff, Zeit und Wetter führt die Regie (`title`) in `render` */
  idle(dt: number) {
    this.env.update(dt, this.focus);
    this.updateWake(dt);
    this.spray.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    this.updateAir(dt);
    this.fx?.update(dt);
    this.updateNpcs(dt);
    this.player?.update(dt);
    // Möwen kreisen, Fischerboote fahren und Treibgut schaukelt schon im Startbildschirm
    this.life?.update(dt, (x, z) => this.env.heightAt(x, z), this.ship, false);
  }

  private updateWake(dt: number) {
    // Altes Kielwasser an Ort und Stelle entfernen (kein neues Array pro Bild)
    let n = 0;
    for (const w of this.wake) { w.age += dt; if (w.age < 6) this.wake[n++] = w; }
    this.wake.length = n;
    // Spurpunkt alle 2,4 m Fahrweg (nicht nach Zeit): dichte, gleichmäßige Bahn, die in Kurven sauber mitbiegt
    if (Math.abs(this.speed) > 1.5) {
      const f = this.fwd();
      const back = this.ship.cls.L * 0.42;
      const px = this.x - f.x * back, pz = this.z - f.z * back;
      const last = this.wake[0];
      if (!last || Math.hypot(px - last.x, pz - last.z) >= 2.4) {
        // Spurpunkt am Heck: bleibt im Wasser liegen; Richtung = tatsächliche Fahrtrichtung (Abdrift in Kurven)
        const cs = this.ship.course;
        this.wake.unshift({ x: px, z: pz, age: 0, strength: Math.min(1, Math.abs(this.speed) / 10), dx: Math.sin(cs), dz: Math.cos(cs), hw: this.ship.cls.W * 0.5, spd: Math.abs(this.speed) });
        if (this.wake.length > 32) this.wake.length = 32;
      }
    }
    this.env.ocean.setWake(this.wake);
  }

  /** Fahrtrichtung (in einen wiederverwendeten Vektor – sofort benutzen, nicht aufheben) */
  /** Wirksamer Treffer: 30–40 ms Standbild und ein Kamerastoß in Trefferrichtung, der federnd zurückschwingt */
  impact(dirX: number, dirZ: number, strength: number) {
    // 4.93A: während einer Form bzw. eines Ultimates der Kino-Endgame-Regie hält nur sie die Zeit an (Hit-Stop im Impact-Frame). Die
    // Standbilder einzelner Treffer verschöben den Treffermoment gegen die Zeitachse (elf Ticks der Hundert-Fäuste: 0,4 s – die Regie fiel
    // dann auf ihren Rückfall); ihr Stoß bleibt als leichtes Trommeln, den großen Stoß setzt die Regie im Treffermoment
    const ktl = this.kino.tl;
    if (ktl && ktl.kind !== 'auto') { this.hitShake.impulse(dirX, 0, dirZ, strength * 0.35); return; }
    this.hitstop.freeze = Math.max(this.hitstop.freeze, HIT_STOP);
    // gerichteter Stoß und Schwingung entlang der Trefferachse (Kamera-Engine, Regler „Kamera-Erschütterung“)
    this.hitShake.impulse(dirX, 0, dirZ, strength);
  }

  private fwd(h = this.heading) { return this.fwdTmp.set(Math.sin(h), 0, Math.cos(h)); }

  // ---------- Umgebung für den Spring-Arm der Kamera (4.4) ----------

  /** Inseln, Bauten, Stege und Schiffe um einen Punkt sammeln (je Bild einmal, in feste Listen) */
  private gatherCam(cx: number, cz: number, r: number) {
    this.ground.getNearbyIslands(cx, cz, r, this.camIslands);
    this.ground.getNearbyPiers(cx, cz, r, this.camPiers);
    const bl = this.camBlockers;
    bl.length = 0;
    for (const isl of this.camIslands) {
      for (const b of isl.blockers) {
        // Kleinkram (Kisten, Fässer) verdeckt nichts; Häuser, Mauern, Türme schon. 4.9.6e-Fix: niedrige Hindernisse (Bänke, Tische, Hocker,
        // Fässer, Kisten, Geländer, Büsche – alles mit `low`) ebenso wenig: die Kamera fährt darüber hinweg, statt an die Figur heranzurücken
        // Kurze Wandstücke zwischen Fenstern und Säulen kennen ihre Oberkante (`camTop`) und zählen trotz kleinem Radius
        if (b.low !== undefined || (b.r < 0.9 && b.camTop === undefined)) continue;
        // Fix 2: Pfeiler, Säulen, Türpfosten und Balken (beide Seiten unter `CAM_THIN`) verdecken kurz, schieben die Kamera aber nie heran
        if (b.hw !== undefined && b.hd !== undefined && b.hw < CAM_THIN && b.hd < CAM_THIN) continue;
        const dx = b.x - cx, dz = b.z - cz, br = b.camR ?? b.r;
        if (dx * dx + dz * dz < (r + br) * (r + br)) bl.push(b);
      }
    }
    const sh = this.camShips;
    sh.length = 0;
    if (this.ship.alive && this.ship.model.group.visible) sh.push(this.ship);
    if (this.naval) for (const e of this.naval.enemies) {
      const s = e.ship;
      if (!s.alive) continue;
      const dx = s.x - cx, dz = s.z - cz, rr = r + s.cls.L * 0.6;
      if (dx * dx + dz * dz < rr * rr) sh.push(s);
    }
  }

  /** Geländehöhe ohne Brückendecks (−∞ über offenem Wasser) */
  private camTerrain(x: number, z: number): number {
    let y = -Infinity;
    for (const isl of this.camIslands) { const h = this.ground.islandHeight(isl, x, z, true, true, false); if (h > y) y = h; }
    return y;
  }

  /** Boden unter einem Punkt für die Kamera: Wasser, Gelände und begehbare Flächen unter der Bezugshöhe (Brücken, Stege, Decks) */
  private camFloor(x: number, z: number, yRef: number): number {
    let f = this.env.heightAt(x, z);
    const t = this.camTerrain(x, z);
    if (t > f) f = t;
    for (const isl of this.camIslands) {
      if (!isl.decks) continue;
      for (const d of isl.decks) { const y = deckHeight(d, x, z); if (y > f && y <= yRef + 0.3) f = y; }
    }
    for (const p of this.camPiers) { if (p.y > f && p.y <= yRef + 0.3 && this.inPier(p, x, z)) f = p.y; }
    for (const s of this.camShips) {
      const top = s.model.group.position.y + s.model.deckY;
      if (top > f && top <= yRef + 0.3 && this.hullLocal(s, x, z)) f = top;
    }
    return f;
  }

  /** Liegt der Punkt in festem Material: Fels und Gelände, Brückendeck samt Brüstung, Steg, Bauwerk, Schiffsrumpf, Achterkastell? */
  private camSolid(x: number, y: number, z: number): boolean {
    const t = this.camTerrain(x, z);
    if (y < t - 0.05) return true;
    for (const isl of this.camIslands) {
      if (!isl.decks) continue;
      for (const d of isl.decks) {
        const top = deckHeight(d, x, z);
        if (top === -Infinity) continue;
        if (y > top - 0.9 && y < top + 0.1) return true;
        // 4.9.8c-8: die Brüstung an den Längsseiten zählt nicht mehr (Geländer, Kamera-Whitelist)
      }
    }
    // 4.9.8c-8: Stege (Planken, Pfosten, Kanten-Unterseiten) sind nie fest für die Kamera – sie hält sich über `camFloor` über dem Steg und
    // gleitet an ihm entlang, statt an die Figur heranzustoßen
    // Großinsel: Decken über Arkaden und Innenräumen
    if (this.town?.solid && this.town.solid(x - this.town.def.x, y, z - this.town.def.z)) return true;
    for (const b of this.camBlockers) {
      const dx = x - b.x, dz = z - b.z;
      const base = t > -Infinity ? t : 0;
      // Dachüberstände und Traufen ragen über den Grundriss hinaus: ab 2,2 m Höhe ein Rand von 0,8 m (4.9.6e-Fix: nicht in Innenräumen –
      // dort zog der Rand jede Wand 0,8 m in den Raum und die Kamera an die Figur)
      // Fix 2: der Rand gilt nur in Traufhöhe (oberste 1,5 m) – vorher machte er jede Hauswand ab 2,2 m einen Meter dick, und die steil
      // angehobene Kamera fand an einer hohen Wand (Taverne) keinen Platz
      const br = b.camR ?? b.r, topY = b.camTop ?? b.top ?? base + (br < 3 ? 4.5 : 9);
      const m = y > base + 2.2 && y > topY - 1.5 && !this.camRoom ? 0.8 : 0.15;
      if (dx * dx + dz * dz > (br + m) * (br + m)) continue;
      let inside = true;
      if (b.hw !== undefined && b.hd !== undefined) {
        const yaw = b.yaw ?? 0, c = Math.cos(yaw), s = Math.sin(yaw);
        inside = Math.abs(dx * c - dz * s) <= b.hw + m && Math.abs(dx * s + dz * c) <= b.hd + m;
      }
      if (!inside) continue;
      // Höhe aus der Größe: Hütten und Mauern ~4,5 m, große Bauten ~9 m. 4.9.6e-Fix: bekannte Oberkante (`top`: Dach, Brüstung, Boden eines
      // begehbaren Baus wie der Kathedrale) geht vor – die Kathedrale galt sonst bis 9 m als fester Klotz und die Kamera steckte in der Figur
      if (y < topY) return true;
    }
    const low = this.camLowerDeck, own = this.camDeck;
    for (const s of this.camShips) {
      // 4.9.8c-1: steht die Figur im Unterdeck, ist dessen Raum frei (die Kamera bleibt über `roomOf` darin); alles andere unter Deck bleibt fest
      if (low && low.host === s) {
        const L = low.localWith(this.riderPrevM, x, y, z, this.camLowL), room = low.roomOf(3, L.lz, this.camLowRoom);
        if (room && L.lz >= room.z0 && L.lz <= room.z1 && Math.abs(L.lx) <= room.half && L.ly >= room.floor - 0.3 && L.ly <= room.ceil) {
          // 4.9.8c-2: die Lukentreppe ist fest (Stufen, Wangen und der Raum darunter bis 35 cm über der Lauflinie) – hinter einer Figur auf der
          // Treppe stand die Kamera sonst 0,3 cm über den Stufen und schnitt sie mit der Nahebene an
          const lo = low.lowerDeck, st = lo?.stair;
          if (lo && st && Math.abs(L.lx - st.x) < st.w / 2 + 0.25 && L.lz > st.zBot - 0.2 && L.lz < st.zTop + 0.2) {
            const k = Math.max(0, Math.min(1, (L.lz - st.zBot) / (st.zTop - st.zBot))), line = lo.drop * (1 - k);
            if (L.ly < line + 0.35) return true;
            // 4.9.8c-8: Handläufe zählen nicht (Kamera-Whitelist)
          }
          continue;
        }
      }
      // 4.9.8c-2: das Schiff unter der Figur im Schiffsraum der gezeichneten Lage (Krängung und Stampfen eingerechnet) – waagerecht gerechnet lag
      // die Achterdeck-Fläche im Orkan (0,36 rad Rollen) bis 0,8 m daneben, und die Kamera schnitt sie an; fremde Schiffe weiter waagerecht
      let lz: number | null, lx: number, rel: number;
      const mine = own !== null && own.host === s;
      if (mine) {
        const L = own.localWith(this.riderPrevM, x, y, z, this.camLowL);
        if (Math.abs(L.lz) > s.cls.L * 0.5 * 0.97 || Math.abs(L.lx) > s.model.halfWidth(L.lz) * 0.96) continue;
        lz = L.lz; lx = L.lx; rel = L.ly;
      } else {
        lz = this.hullLocal(s, x, z);
        if (lz === null) continue;
        const dx = x - s.x, dz = z - s.z;
        lx = dx * Math.cos(s.heading) - dz * Math.sin(s.heading); rel = y - s.model.group.position.y - s.model.deckY;
      }
      if (mine) {
        // eigenes Schiff: 16 cm über den Planken frei halten (Ecken der Nahebene); der Lukenschacht über der Treppe ist frei bis 35 cm über der Lauflinie
        const lo = own.lowerDeck, st = lo?.stair;
        // 4.9.8c-8: Geländer der Niedergangsluke zählt nicht mehr (Kamera-Whitelist: nur Rumpf, Decks, Kastelle, Kajütenwände)
        if (lo && st && rel < 0.16 && Math.abs(lx - st.x) < st.w / 2 - 0.16 && lz > st.zBot + 0.16 && lz < st.zTop - 0.16) {
          const line = lo.drop * (1 - Math.max(0, Math.min(1, (lz - st.zBot) / (st.zTop - st.zBot))));
          if (rel < Math.max(line + 0.35, lo.ceil)) return true;
        } else if (rel < 0.16 && rel > -s.model.deckY - 4) return true;
        // Treppen zu Achterdeck und Back: Stufen und Handläufe (im Orkan strich die Kamera hinter einer absteigenden Figur am Handlauf entlang)
        const qd = s.model.quarter, fd = s.model.fore;
        if (qd) for (const sx of qd.stairX) if (camStairHit(lx, rel, lz, sx, qd.stairW, qd.z1 + qd.stairLen, 0, qd.z1, qd.top)) return true;
        if (fd) for (const sx of fd.stairX) if (camStairHit(lx, rel, lz, sx, fd.stairW, fd.z0 - fd.stairLen, 0, fd.z0, fd.top)) return true;
      } else if (rel < -0.05 && rel > -s.model.deckY - 4) return true;
      const q = s.model.quarter;
      // 4.9.8c-7: steht die Figur in der Kajüte (Dach ausgeblendet), ist deren Raum frei – vorher zählte das ganze Achterkastell als fest, und
      // bei hohen Kastellen (Linienschiff 4,7 m, Leviathan 5,5 m) lag die Wunschlage darin: die Kamera klappte auf 0,3 m über die Figur zusammen
      let cabFree = false;
      if (mine && this.camDeckZone === 2 && q?.cabin && rel > 0) {
        const room = own.roomOf(2, lz, this.camLowRoom);
        cabFree = !!room && lz >= room.z0 && lz <= room.z1 && Math.abs(lx) <= room.half;
      }
      // Achterdeck; auf dem eigenen Schiff mit 16 cm Abstand darüber (Ecken der Nahebene), außer in der Kajüte (Dach ausgeblendet)
      if (q && !cabFree && lz >= q.z0 - 0.3 && lz <= q.z1 && rel < q.top + (mine && this.camDeckZone !== 2 ? 0.16 : 0) && rel > 0) return true;
      // 4.9.8c-8 Kamera-Whitelist: Brustwehr/Geländer, Masten, Rahen, Takelage, Laternen, Kanonen, Fässer und Figuren sind NIE fest – nur
      // Rumpf, Decks, Kastelle und Kajütenwände (vorher stieß die Kamera an jedem Mast und Handlauf ruckartig an die Figur heran)
    }
    return false;
  }

  /** Liegt (x, z) auf dem Steg? */
  private inPier(p: Pier, x: number, z: number): boolean {
    const ax = p.bx - p.ax, az = p.bz - p.az, l2 = ax * ax + az * az || 1;
    const t = ((x - p.ax) * ax + (z - p.az) * az) / l2;
    if (t < 0 || t > 1) return false;
    const qx = p.ax + ax * t - x, qz = p.az + az * t - z;
    return qx * qx + qz * qz <= p.hw * p.hw;
  }

  /** Längsposition im Schiff (Rumpfumriss über `halfWidth`) oder null außerhalb */
  private hullLocal(s: Ship, x: number, z: number): number | null {
    const dx = x - s.x, dz = z - s.z;
    const hl = s.cls.L * 0.5;
    if (dx * dx + dz * dz > hl * hl + s.cls.W * s.cls.W) return null;
    const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
    const lz = dx * sh + dz * ch, lx = dx * ch - dz * sh;
    if (Math.abs(lz) > hl * 0.97) return null;
    return Math.abs(lx) <= s.model.halfWidth(lz) * 0.96 ? lz : null;
  }

  // ---------- Werft-Vorschau und Werft-Kamera (Phase 4.2C) ----------

  private yardOn = false;
  private yardShip: Ship | null = null;
  private yardHid: Ship | null = null;
  private yardKey = '';
  private yardViewId: YardView = 'all';
  private yardPose = { th: 0.95, e: 0.2, r: 28, tx: 0, ty: 3, tz: 0, sx: 0, sy: 0, init: false, side: 1 };

  get yardView(): YardView { return this.yardViewId; }
  /** Ein Vorschau-Schiff steht gerade an der Stelle des eigenen? */
  get yardPreviewing(): boolean { return !!this.yardShip; }

  /** Die Werft ist offen: eigene Kamera (Gesamtansicht, Bug, Segel, Breitseite) und Platz für das Werftfenster; das Schiff steht im freien Teil des Bildes */
  beginYard() { if (!this.yardOn) { this.yardOn = true; this.yardPose.init = false; } }

  /** Werft geschlossen: Vorschau abbauen, echtes Schiff wieder zeigen, Kamera zurück zur Segelkamera */
  endYard() {
    this.clearShipPreview();
    if (!this.yardOn) return;
    this.yardOn = false;
    this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.camSailInit = false;
  }

  setYardView(v: YardView) { this.yardViewId = v; }

  /**
   * Vorschau vor dem Kauf: ein zweites Schiff (Klasse und Ausbauten frei wählbar) steht an der Stelle des eigenen, das eigene wird solange unsichtbar
   * (`Ship.setPreviewHidden`). Gleiche Vorschau noch einmal: nichts zu tun. `clearShipPreview` baut das Vorschau-Schiff vollständig ab.
   */
  previewShip(tier: number, evo: ShipEvolution) {
    const s = this.ship, l = s.look;
    const key = `${tier}|${visualKey(evo)}|${l.hull}|${l.sail}|${l.stripe}|${l.figurehead}|${l.flag}|${l.flagColor}|${l.power ?? ''}|${l.lanterns ? 1 : 0}`;
    if (this.yardShip && this.yardKey === key) { this.yardWant = null; return; }
    // 4.9.8c-13: Werft-Vorschau erst, wenn Gold-Master und Kern-Ausstattung geladen sind (bis dahin bleibt die bisherige Vorschau; `render` holt
    // die Vorschau nach) – nie wieder der alte Rumpf als Platzhalter
    if (!Ship.spawnReady(tier, evo, true)) { this.yardWant = { tier, evo: { ...evo } }; return; }
    this.yardWant = null;
    this.yardShip?.dispose();
    // 4.9.8c-6: eigenes Schiff (`own`): zeigt die ausgerüstete Kosmetik und holt die volle Fassung der Props wie das Original
    const ps = new Ship(this.scene, tier, { ...l }, this.playerFaction, 0, false, evo, undefined, true);
    this.yardShip = ps;
    this.yardKey = key;
    if (this.yardHid !== s) { this.yardHid?.setPreviewHidden(false); s.setPreviewHidden(true); this.yardHid = s; }
  }

  /** 4.9.8c-13: gewünschte Werft-Vorschau, deren Modell noch lädt */
  private yardWant: { tier: number; evo: ShipEvolution } | null = null;

  clearShipPreview() {
    this.yardWant = null;
    if (this.yardShip) { this.yardShip.dispose(); this.yardShip = null; this.yardKey = ''; }
    if (this.yardHid) { this.yardHid.setPreviewHidden(false); this.yardHid = null; }
  }

  /** Werft-Kamera: weicher Schwenk auf den gewählten Schiffsbereich (Maße aus Länge und Masthöhe der gezeigten Klasse), das Schiff weicht dem Werftfenster aus */
  private yardCamera(cam: PerspectiveCamera, frameDt: number, x: number, wy: number, z: number, h: number) {
    const c = (this.yardShip ?? this.ship).cls, L = c.L, mh = c.mh;
    let th = 0.95, e = 0.2, r = 0.85 * L + 0.8 * mh, ty = 0.3 * mh, tz = 0;
    switch (this.yardViewId) {
      case 'bow': th = 0.7; e = 0.15; r = 0.36 * L + 6; ty = 2.4 + 0.05 * L; tz = 0.42 * L; break;
      case 'sail': th = 1.25; e = 0.1; r = 0.5 * L + 0.95 * mh; ty = 0.5 * mh; break;
      case 'gun': th = 1.5; e = 0.05; r = 0.52 * L + 6; ty = 1.2 + 0.1 * L; break;
      case 'figure': {
        // 4.9.8c-6: nah an die Galionsfigur (bzw. die Bugspitze ohne Figur), schräg von vorn auf der Sonnenseite (mit Hysterese, kein Hin- und Herspringen)
        const sh0 = this.yardShip ?? this.ship, fig = sh0.model.cosmetic?.fig;
        e = 0.1; r = 3.4 + 0.05 * L; tz = 0.47 * L; ty = 1.4 + 0.03 * L;
        if (fig) {
          fig.getWorldPosition(_yardFig);
          const dx = _yardFig.x - x, dz = _yardFig.z - z, c0 = Math.cos(h), s0 = Math.sin(h);
          tz = dx * s0 + dz * c0; ty = _yardFig.y - wy + 0.2;
        }
        const ld = this.env.palette.lightDir, p0 = this.yardPose;
        const lit = (sg: number) => Math.sin(h + 0.8 * sg) * ld.x + Math.cos(h + 0.8 * sg) * ld.z;
        if (lit(-p0.side) > lit(p0.side) + 0.25) p0.side = -p0.side;
        th = 0.8 * p0.side;
        break;
      }
    }
    const portrait = innerHeight > innerWidth;
    r *= portrait ? 1.85 : 1.3;
    // rechts (Querformat) bzw. unten (Hochformat) liegt das Werftfenster: das Bild wird so verschoben, dass das Schiff im freien Teil steht
    const sx = portrait ? 0 : Math.min(0.2, 240 / Math.max(1, innerWidth)), sy = portrait ? 0.3 : 0;
    const p = this.yardPose;
    const k = p.init ? 1 - Math.exp(-Math.min(frameDt, 0.1) * 3.2) : 1;
    p.th += (th - p.th) * k; p.e += (e - p.e) * k; p.r += (r - p.r) * k;
    p.tx += (0 - p.tx) * k; p.ty += (ty - p.ty) * k; p.tz += (tz - p.tz) * k;
    p.sx += (sx - p.sx) * k; p.sy += (sy - p.sy) * k;
    p.init = true;
    const ch = Math.cos(h), sh = Math.sin(h);
    const T = this.tmp.set(x + p.tx * ch + p.tz * sh, wy + p.ty, z - p.tx * sh + p.tz * ch);
    const psi = h + p.th + 0.06 * Math.sin(this.env.clock * 0.4);
    const ce = Math.cos(p.e);
    this.camWant.set(T.x + Math.sin(psi) * ce * p.r, T.y + Math.sin(p.e) * p.r, T.z + Math.cos(psi) * ce * p.r);
    // Spring-Arm (4.4): beim Umschalten der Ansichten nie durch Stege, Nachbarschiffe oder Rumpfteile
    this.gatherCam(T.x, T.z, p.r + 12);
    this.camAnchor.copy(T);
    this.armYard.solve(this.camAnchor, this.camWant, this.camWorld, frameDt, cam.position, !p.init);
    cam.lookAt(T);
    this.focus.copy(T);
    const asp = cam.aspect;
    cam.setViewOffset(1000 * asp, 1000, p.sx * 1000 * asp, p.sy * 1000, 1000 * asp, 1000);
  }

  // ---------- Darstellung ----------

  /** 4.9.8c-2: Takt der Gold-Master-Prüfung (s) */
  private gmTick = 0;
  /**
   * 4.9.8c-2 Gold-Master: Modell erst anfordern, wenn es gebraucht wird (eigenes Schiff dieser Klasse oder ein fremdes im Umkreis von
   * `GM_FOREIGN_NEAR` – weiter draußen zeigt es ohnehin die Fern-Stufe, und Kapitäne des Shards vor dem Hafen laden beim Hafenstart nichts;
   * Warmstart 0 B), danach Schiffe mit altem Rumpf tauschen – das eigene nur am Steuer oder wenn niemand auf seinem Deck läuft,
   * fremde nur, solange sie heil und nicht im Entern sind, eins je Takt.
   */
  private stepGoldMaster(dt: number) {
    this.gmTick -= dt;
    if (this.gmTick > 0) return;
    this.gmTick = 0.5;
    const own = this.ship;
    if (hasGoldMaster(own.cls.id)) requestGoldMaster(own.cls.id);
    // 4.9.8c-6: vorgeladene, nie aufgestellte Props (Werft-Vorschau abgebrochen, Gegner vor dem Umbau versenkt) nach 4 s ohne Anforderung entsorgen
    gmSweepProps(performance.now());
    const enemies = this.naval?.enemies ?? [];
    for (const e of enemies) {
      const sh = e.ship;
      if (!hasGoldMaster(sh.cls.id)) continue;
      const dx = sh.x - own.x, dz = sh.z - own.z;
      if (dx * dx + dz * dz < GM_FOREIGN_NEAR * GM_FOREIGN_NEAR) requestGoldMaster(sh.cls.id);
    }
    const dk = this.docking;
    const calm = !dk?.busyBoarding && !this.prologueHold && !this.prologue;
    // 4.9.8c-13: ein verborgenes Alt-Modell (Sicherheitsnetz in `Ship.guardLegacy`) sofort tauschen, sonst bliebe das eigene Schiff unsichtbar
    if (own.legacyHidden && own.gmStale && (this.mode === 'sail' || !this.ownDeck)) {
      this.setShip(Math.max(0, SHIP_CLASSES.indexOf(own.cls)), own.look, own.ammo, own.hull / Math.max(1, own.maxHull), own.faction);
      return;
    }
    if (own.legacyHidden && own.gmStale && this.ownDeck) { this.swapGoldMasterOnDeck(); return; }
    for (const e of enemies) {
      const sh = e.ship;
      if (!sh.legacyHidden) continue;
      if (!sh.alive || sh.sinking > 0 || sh.disabled || e.boarded || sh.split) { sh.revealLegacy(); continue; }
      if (sh.gmStale) sh.rebuildShipMesh();
    }
    if (own.gmStale && calm && (this.mode === 'sail' || !this.ownDeck)) {
      this.setShip(Math.max(0, SHIP_CLASSES.indexOf(own.cls)), own.look, own.ammo, own.hull / Math.max(1, own.maxHull), own.faction);
      return;
    }
    // 4.9.8c-10: auch mit der Figur an Deck tauschen – bis 4.9.8c-9 blieb das kastige Ersatzmodell stehen, solange man an Deck lief
    if (own.gmStale && calm && this.mode === 'foot' && this.ownDeck && this.ownDG && this.deckGround === this.ownDG && !this.fishing && !this.tenderHop && !dk?.isClimbing) {
      this.swapGoldMasterOnDeck();
      return;
    }
    for (const e of enemies) {
      const sh = e.ship;
      if (!sh.gmStale || !sh.alive || sh.sinking > 0 || sh.disabled || e.boarded || sh.split) continue;
      sh.rebuildShipMesh();
      break;
    }
  }

  render(alpha: number, frameDt: number, inMenu: boolean) {
    // 4.9.8c-2: Fern-Stufe der Gold-Master-Schiffe nach der Kamera des letzten Bildes
    Ship.viewX = this.camera.position.x; Ship.viewZ = this.camera.position.z;
    TroopRenderer.eye.copy(this.camera.position);
    // 4.9.8c-8: Lage der Spielfigur für die Nah-Deckelung der Schiffslichter (nie weiß ausgebrannte Haut am Steuer)
    if (this.player && (this.mode === 'foot' || this.ownDeck)) { const fp = this.player.holder.position; Ship.figX = fp.x; Ship.figY = fp.y + 1.2; Ship.figZ = fp.z; }
    else Ship.figX = NaN;
    if (this.yardShip?.gmStale) this.yardShip.rebuildShipMesh();
    if (this.yardWant && Ship.spawnReady(this.yardWant.tier, this.yardWant.evo, true)) this.previewShip(this.yardWant.tier, this.yardWant.evo);
    // Titelbild: die Regie fährt das Schiff (in Echtzeit je Bild, nicht in den 60-Hz-Schritten: auch auf schnellen Bildschirmen ruckelfrei)
    if (inMenu) {
      if (!this.title.active) this.title.start();
      this.title.update(frameDt);
      this.titleStage.tick(frameDt);
    }
    this.streamTick();
    this.cullFigures();
    if (inMenu) this.titleStage.late();
    // 4.6J: laufende Schiffs-Zerlegungen mit festem Budget je Bild weiterführen (statt eines 20 – 35-ms-Bilds)
    pumpShipSplits();
    // 4.6J: Zielring (im Menü und während der Kino-Regie eines Ultimates verborgen)
    this._targets?.render(inMenu || this.cine.active);
    // 4.9: Gruppenmitglieder: Ringe auf Boden/Wasser und Lage der Namensschilder (im Menü, in der Kino-Regie und im Prolog verborgen)
    this.partyMarks?.render(frameDt, inMenu || this.cine.active || !!this.prologue);
    const s = this.ship;
    const x = MathUtils.lerp(s.prev.x, s.x, alpha);
    const z = MathUtils.lerp(s.prev.z, s.z, alpha);
    const h = s.prev.heading + (s.heading - s.prev.heading) * alpha;
    const env = this.env;
    const pal = env.palette;
    // Lichter gehen bei Nacht an und im Unwetter schon am Tag (dunkle Wolken)
    const night = Math.max(1 - pal.sunVis, Math.min(1, Math.max(0, env.weather.p.grey - 0.4) * 2.2));
    const sea = this.seaEnv;
    lampShared.set(night);
    this.glowNight = night;
    this.horizon.update((this.scene.fog as Fog).color, pal.sunVis, night, env.clock, (this.scene.fog as Fog).far);
    // 4.6F: Seewind an Mänteln, Haaren und Bändern; Kamera als Betrachter für die Detailstufen der Figuren
    {
      const wk = (1.5 + env.weather.p.wind * 7) * CLOTH_WIND.share;
      Character.setWind(Math.sin(env.windDir) * wk, Math.cos(env.windDir) * wk);
      Character.setViewer(this.camera.position);
    }

    const wy = env.heightAt(x, z);
    const f = this.fwd(h);
    s.render(alpha, sea, night, frameDt);
    // 4.9.8c-1 Prüfrumpf: Bilge-Stand und Schwappen gegen die gezeichnete Lage
    if (s.model.testHull) updateTestHull(s.model.testHull, s.bilgeLevel / 100, s.model.group.rotation.z, s.model.group.rotation.x, frameDt);
    this.shipLights.follow(s.model, s.model.group.visible && !this.raid);
    if (this.yardShip) {
      // Vorschau-Schiff folgt dem eigenen (gleicher Ort, gleiche See)
      const ys = this.yardShip;
      ys.x = ys.prev.x = s.x; ys.z = ys.prev.z = s.z; ys.heading = ys.prev.heading = s.heading; ys.course = s.course; ys.speed = 0;
      ys.render(alpha, sea, night, frameDt);
    }
    // Steuermann lehnt sich beim Drehen des Rades in die Kurve
    if (this.mode === 'sail' && this.player && this.boat === s.model.group) {
      this.player.holder.rotation.z = -s.steerAmount * 0.12;
      // Hände greifen das drehende Steuerrad (Griffe auf 10 und 2 Uhr, drehen mit dem Rad mit)
      s.model.group.updateMatrixWorld(true);
      const wheel = s.model.wheel;
      wheel.updateMatrixWorld(true);
      // 4.9.8c-4: das Gold-Master-Rad nennt seine Griffe selbst (Gruppe um π gedreht, Felge bei ±50°)
      const gp = wheel.userData.grip as { l: number[]; r: number[] } | undefined;
      if (gp) {
        wheel.localToWorld(WHEEL_L.set(gp.l[0], gp.l[1], gp.l[2]));
        wheel.localToWorld(WHEEL_R.set(gp.r[0], gp.r[1], gp.r[2]));
      } else {
        wheel.localToWorld(WHEEL_L.set(0.3, 0.5, -0.07));
        wheel.localToWorld(WHEEL_R.set(-0.3, 0.5, -0.07));
      }
      this.player.reach('l', WHEEL_L);
      this.player.reach('r', WHEEL_R);
      // 4.6F: der Blick geht in Fahrtrichtung voraus
      this.player.lookAt(x + f.x * 40, wy + 4, z + f.z * 40);
    }
    for (const e of this.naval?.enemies ?? []) e.ship.render(alpha, sea, night, frameDt);
    // Gangway, Planken, Leitern und Taue folgen der bewegten Bordwand (Matrizen der Schiffe sind jetzt aktuell)
    this.docking.frame(frameDt);
    // 4.9.8c-3: Leck-Strahlen, Werkzeug in der Hand, Lenzpumpe und Wasserrauschen; Strudel und Blasen über sinkenden Schiffen
    if (!inMenu) {
      this.damageLive.render(frameDt);
      this.crewDeck?.render(frameDt, alpha);
      this.raid?.render();
      this.skirmish?.render();
      this.kaiserLive?.render();
      const sl = this.sinkList;
      sl.length = 0;
      if (s.sinking > 0) sl.push(s);
      for (const e of this.naval?.enemies ?? []) if (e.ship.sinking > 0) sl.push(e.ship);
      if (sl.length) this.damageLive.sinkVortex(sl, frameDt);
    }
    // Das Wasser zeichnet Rumpfschaum und Bugwelle: eigenes Schiff zuerst, dann die nächsten (höchstens sechs, nur in Sichtweite)
    {
      const hulls = this.hullList;
      hulls.length = 0;
      const add = (sh: Ship) => { if (sh.alive && sh.model.group.visible) hulls.push({ x: sh.hullFx.x, z: sh.hullFx.z, h: sh.hullFx.h, L: sh.cls.L, W: sh.cls.W, speed: sh.hullFx.speed, vis: 1 - clamp01((Math.hypot(sh.hullFx.x - x, sh.hullFx.z - z) - 220) / 140) }); };
      add(s);
      if (hulls.length && this.wake.length > 1) hulls[0].trail = true;
      const near = (this.naval?.enemies ?? []).map((e) => e.ship).filter((sh) => sh !== s && sh.alive && Math.hypot(sh.hullFx.x - x, sh.hullFx.z - z) < 360);
      near.sort((p, q) => Math.hypot(p.hullFx.x - x, p.hullFx.z - z) - Math.hypot(q.hullFx.x - x, q.hullFx.z - z));
      // 6.0: auch der Rücken des Wals teilt das Wasser (gleicher Schaum wie an einem Rumpf)
      const wal = this.seaFauna?.whaleHull;
      if (wal && wal.vis > 0 && hulls.length) hulls.push(wal);
      for (let i = 0; i < near.length && hulls.length < 6; i++) add(near[i]);
      this.env.ocean.setHulls(hulls);
      this.seaGlow.frame(frameDt);
      this.frameSeaFauna(frameDt, s);
      this.feedDryHulls();
    }
    const L = s.cls.L;
    // Gischt wird dort geschleudert, wo der Rumpf das Wasser verdrängt: von den Bugflanken seitlich weg, am Heck feiner Wirbel
    if (s.speed > 2.5 && this.mode === 'sail') {
      const sp = Math.min(1, s.hullFx.speed);
      const W = s.cls.W;
      const rx = f.z, rz = -f.x;
      const flank = (side: number) => {
        if (Math.random() > frameDt * (14 + 70 * sp)) return;
        const back = L * (0.02 + Math.random() * 0.22);
        const px = x + f.x * (L * 0.5 - back) + rx * side * W * 0.42;
        const pz = z + f.z * (L * 0.5 - back) + rz * side * W * 0.42;
        this.spray.emit(2, px, this.env.heightAt(px, pz) + 0.15, pz, { speed: 0.3, up: 1.8 + 3.2 * sp, life: 0.55 + 0.4 * sp, color: FOAM_COL, gravity: 11, spread: 0.3, size: 0.22, vx: rx * side * (1.5 + 4 * sp) + f.x * sp, vz: rz * side * (1.5 + 4 * sp) + f.z * sp });
      };
      flank(1); flank(-1);
      if (Math.random() < frameDt * 40 * sp) {
        const px = x + f.x * L * 0.52, pz = z + f.z * L * 0.52;
        this.spray.emit(2, px, this.env.heightAt(px, pz) + 0.2, pz, { speed: 0.9, up: 2.5 + 3 * sp, life: 0.5, color: FOAM_COL, gravity: 10, spread: W * 0.3, size: 0.4, vx: f.x * 2 * sp, vz: f.z * 2 * sp });
      }
      if (Math.random() < frameDt * 26 * sp) {
        const px = x - f.x * L * 0.48, pz = z - f.z * L * 0.48;
        this.spray.emit(4, px, this.env.heightAt(px, pz) + 0.1, pz, { speed: 0.7, up: 1.1, life: 0.6, color: FOAM_COL, gravity: 6, spread: W * 0.6, size: 0.18 });
      }
      // 4.94A – V-förmiges Heck-Kielwasser: Schaumflocken auf den beiden Armen hinter dem Heck (gleicher Öffnungswinkel wie die Kelvin-Kämme
      // im Meeres-Shader), mit der Fahrt dichter; gepoolte Instanzen der Gischt, nichts Neues je Bild
      // Update 6.0: den Schaum der Arme malt jetzt die Spur im Wasser (render/seaTrace.ts); hier fliegen nur noch feine Spritzer nah am Heck
      // (über die ganze Länge verstreut lagen die Tropfen als weiße Perlen auf dem Meer)
      if (Math.random() < frameDt * 30 * sp) {
        const behind = L * (0.05 + Math.random() * 0.4);
        const side = Math.random() < 0.5 ? -1 : 1;
        const lat = W * 0.35 + behind * 0.34;
        const px = x - f.x * (L * 0.5 + behind) + rx * side * lat, pz = z - f.z * (L * 0.5 + behind) + rz * side * lat;
        this.spray.emit(3, px, this.env.heightAt(px, pz) + 0.05, pz, { speed: 0.5, up: 0.5 + 0.7 * sp, life: 0.3 + 0.2 * sp, color: FOAM_COL, gravity: 7, spread: 0.9, size: 0.07 + 0.04 * sp, vx: rx * side * (0.6 + 1.2 * sp), vz: rz * side * (0.6 + 1.2 * sp) });
      }
      // 4.94A – Eintauchen bei hoher Fahrt (Ship.bowPlunge): der Bug sticht in die Welle, eine Gischtwand schlägt zu beiden Seiten hoch und
      // weht als Schleier über das Vorschiff
      this.plungeCd -= frameDt;
      if (s.bowPlunge > 0.22 && this.plungeCd <= 0) {
        const k = s.bowPlunge;
        this.plungeCd = 0.28;
        const bx = x + f.x * L * 0.5, bz = z + f.z * L * 0.5;
        const wy = this.env.heightAt(bx, bz);
        for (const side of SIDES2) {
          this.spray.emit(Math.round(6 + 12 * k), bx + rx * side * W * 0.25, wy + 0.3, bz + rz * side * W * 0.25, { speed: 1.2 + 2 * k, up: 4 + 5.5 * k, life: 0.8 + 0.5 * k, color: FOAM_COL, gravity: 10, spread: W * 0.35, size: 0.34 + 0.3 * k, vx: rx * side * (2.2 + 3.5 * k) + f.x * 1.5, vz: rz * side * (2.2 + 3.5 * k) + f.z * 1.5 });
        }
        this.seaSpray.emit(bx, wy + 0.8, bz, f.x * s.speed * 0.5 + Math.sin(this.env.windDir) * 3, f.z * s.speed * 0.5 + Math.cos(this.env.windDir) * 3, 0.5 + 0.5 * k);
      }
    }
    // 4.9.8a-Polish: Orkan – Gischt fegt von der Luvseite über das eigene Deck (auch vor Anker) und Gischtschleier ziehen an Land durch die
    // Gassen; beides mit den weichen Schleiern der Sturm-Gischt (gepoolt, kein neues Material), drinnen nichts
    {
      const fury = env.weather.p.fury;
      // 4.9.8a-Final: dezente Kamera-Stöße – Bugschlag in steiler See und nahe Blitze
      this.orkanCam(frameDt, fury);
      if (fury > 0.05 && !this.raid) {
        const wdx = Math.sin(env.windDir), wdz = Math.cos(env.windDir);
        if (this.mode === 'sail' || this.ownDeck) {
          let n = fury * ORKAN.deckSpray * frameDt * this.seaSpray.scale * (0.6 + 0.4 * Math.min(1, Math.abs(s.speed) / 10));
          const Wd = s.cls.W;
          while (n > 0 && Math.random() < n) {
            n -= 1;
            const along = (Math.random() - 0.5) * L * 0.8;
            const px = x + f.x * along - wdx * Wd * 0.6, pz = z + f.z * along - wdz * Wd * 0.6;
            const sp = 7 + 5 * Math.random();
            this.seaSpray.emit(px, env.heightAt(px, pz) + 1.6 + Math.random() * 1.6, pz, wdx * sp, wdz * sp, 0.55 + 0.45 * fury);
          }
        } else if (this.mode === 'foot' && env.weather.indoor < 0.5) {
          let n = fury * ORKAN.veil * frameDt * this.seaSpray.scale;
          const pp = this.playerPos, g = this.groundProxy, tw = this.town;
          while (n > 0 && Math.random() < n) {
            n -= 1;
            // Schleier entstehen luvwärts der Figur (vor ihr oder seitlich) und ziehen mit dem Wind an ihr vorbei
            const a = Math.atan2(-wdx, -wdz) + (Math.random() - 0.5) * 2.2, r = ORKAN.veilR[0] + Math.random() * (ORKAN.veilR[1] - ORKAN.veilR[0]);
            const px = pp.x + Math.sin(a) * r, pz = pp.z + Math.cos(a) * r;
            const gy = g.height(px, pz);
            if (!Number.isFinite(gy)) continue;
            if (tw?.room && tw.room(px - tw.def.x, gy, pz - tw.def.z)) continue;
            const sp = 6 + 4 * Math.random();
            this.seaSpray.emit(px, gy + 0.6 + Math.random() * 1.8, pz, wdx * sp, wdz * sp, 0.3 + 0.3 * fury, gy, ORKAN.veilAlpha);
          }
        }
      }
    }
    // Gischtfahnen (4.4B): bei Wind und Seegang reißt der Wind Gischt von den hohen Kämmen rund um das Schiff (nur echte Kämme: die Wasserhöhe
    // am Ort muss nahe am Wellenberg liegen) und trägt sie als weiche Schleier in Windrichtung davon
    {
      const wp = env.weather.p;
      const rough = clamp01((wp.waves - 1.05) / 1.3) * (0.45 + 0.55 * wp.wind);
      if (rough > 0.02 && !this.raid) {
        // 4.9.8a-Polish: im Orkan reißt der Wind mehr und schneller Gischt von den Kämmen
        // Update 6.0: viele Proben, wenige Treffer – nur auf der Lippe eines echten Kamms (davor und dahinter fällt das Wasser ab). Dort reißt eine
        // zusammenhängende Fahne aus fünf Schleiern ab; einzelne Schleier mitten im Hang standen als helle Wischer auf dunklem Wasser
        let n = rough * 170 * frameDt * this.seaSpray.scale * (1 + 1.2 * wp.fury);
        const ux = Math.sin(env.windDir), uz = Math.cos(env.windDir);
        const wk = 4 + 10 * wp.wind + 6 * wp.fury;
        const wdx = Math.sin(env.windDir) * wk, wdz = Math.cos(env.windDir) * wk;
        while (n > 0 && Math.random() < n) {
          n -= 1;
          const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 120;
          const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          const hy = env.heightAt(px, pz);
          if (hy < 0.6 * wp.waves || env.heightAt(px + ux * 5, pz + uz * 5) > hy - 0.3 || env.heightAt(px - ux * 7, pz - uz * 7) > hy - 0.15) continue;
          // Update 6.0: erst der Sturm reißt Fahnen ab. Bei frischem Wind standen die wenigen Schleier als einzelne weiße Kleckse über dem Wasser;
          // dort trägt der Kammschaum im Meeres-Shader die Brecher
          const torn = clamp01((rough - 0.3) / 0.45);
          // (die Schleier überlappen zu einer durchgehenden, dünnen Fahne; steil von oben gesehen ist sie nur ein Hauch über dem Schaum)
          const cp = this.camera.position, steep = clamp01((cp.y - hy) / Math.max(Math.hypot(cp.x - px, cp.y - hy, cp.z - pz), 1) * 1.7);
          const veil = torn * torn * 0.42 * (1 - 0.75 * steep);
          if (veil > 0.01) for (let k = -3; k <= 3; k++) {
            const o = k * 1.35 + (Math.random() - 0.5) * 0.8, qx = px + uz * o, qz = pz - ux * o;
            this.seaSpray.emit(qx, env.heightAt(qx, qz) + 0.15, qz, wdx, wdz, rough, undefined, veil * (1 - 0.24 * Math.abs(k)), 0.95);
          }
        }
      }
      // Brandungsgischt (4.4C): an Küsten, Schären und Mega-Klippen schlägt die Brandung bei Seegang hoch. Stichproben rund um das Schiff,
      // getroffen wird nur die Brandungslinie (Küstenabstand ≤ 4 m aus demselben Feld wie der Meeres-Shader) – verschmilzt mit Bugwelle und Kammgischt
      const surf = clamp01((wp.waves - 0.95) / 1.2);
      if (surf > 0.02 && !this.raid) {
        const oc = env.ocean;
        const tries = Math.round(48 * this.seaSpray.scale);
        let hits = 0;
        for (let k = 0; k < tries && hits < 3; k++) {
          const a = Math.random() * Math.PI * 2, r = 18 + Math.random() * 230;
          const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          if (oc.shoreDist(px, pz) > 4) continue;
          if (Math.random() > surf * frameDt * 9) continue;
          hits++;
          this.seaSpray.emit(px, env.heightAt(px, pz) + 0.4, pz, Math.sin(env.windDir) * (2 + 5 * wp.wind), Math.cos(env.windDir) * (2 + 5 * wp.wind), 0.5 + 0.5 * surf);
        }
      }
      {
        // Update 6.0: Gischt ist nur so hell wie das Licht, das auf sie fällt – nachts und im Orkan stand sie als leuchtend weißer Fleck am Heck;
        // ein Blitz reißt sie kurz aus dem Dunkel
        const w = env.weather, day = env.palette.sunVis * (1 - 0.9 * clamp01(w.p.fury));
        this.seaSpray.color.copy((this.scene.fog as Fog).color).lerp(SPRAY_WHITE, 0.07 + 0.65 * day + 0.1 * env.moonLight * (1 - w.p.grey))
          .multiplyScalar(0.78 + 0.3 * w.p.light).addScalar(0.5 * Math.min(1, w.flash) * clamp01(w.p.fury))
          .lerp(SPRAY_GLOW, 0.8 * clamp01(env.biolum.k));
      }
      // 4.9.8c-1: im Unterdeck keine Gischt (die Deck-Schleier fliegen unter der Planke quer durch den Raum)
      // 4.9.8c-2: ebenso in der Kajüte (Dach ausgeblendet, die Kamera steht über dem Raum – die Schleier über dem Achterdeck flogen durchs Bild)
      this.seaSpray.update(frameDt, this.camera.position, this.mode === 'foot' && this.deckGround?.inCabin ? 1 : this.lowDeckK.value);
    }
    for (const l of this.lamps) l.scale.setScalar(0.6 + night * 0.7);
    setSiteNight(night);
    propField.setNight(night);
    if (this.town) {
      // 6.0: Fenster für Fenster (Scheiben nach Schwelle geordnet, nur die Zahl der gezeichneten ändert sich)
      for (const l of this.town.lights) {
        const at = l.userData.panes as Float32Array | undefined;
        if (!at) { l.visible = night > 0.2; continue; }
        const n = paneCount(at, night);
        l.visible = n > 0; l.geometry.drawRange.count = n * 6;
      }
      this.town.update?.(0, this.env.clock, night, this.camera.position.x, this.camera.position.z);
    }

    const cam = this.camera;
    // 4.9.8c-2: Schiffsraum-Kamerawelt gilt nur für die Fußkamera dieses Bildes (die Rumpfmatrix `riderPrevM` wäre sonst veraltet)
    this.camDeck = null; this.camLowerDeck = null;
    if (this.mode !== 'foot' || inMenu || this.yardOn) { this.pivotPrevY = Number.NaN; this.pivot.reset(); }
    if (this.yardOn && !inMenu) {
      this.camSailInit = false;
      this.yardCamera(cam, frameDt, x, wy, z, h);
    } else if (this.mode === 'foot' && this.foot && this.player && !inMenu) {
      this.camSailInit = false;
      // Segel aus der Draufsicht wieder undurchsichtig machen (zu Fuß an Land oder im Menü sieht man sonst durch sie hindurch)
      if (this.sailFaded && !this.ownDeck) this.setSailFade(this.ship, false);
      const p = this.foot;
      let px = MathUtils.lerp(p.prev.x, p.x, alpha);
      let pz = MathUtils.lerp(p.prev.z, p.z, alpha);
      let py = MathUtils.lerp(p.prev.y, p.y, alpha);
      const pyaw = p.prev.yaw + (MathUtils.euclideanModulo(p.yaw - p.prev.yaw + Math.PI, Math.PI * 2) - Math.PI) * alpha;
      // 4.9.8c-1: an Bord im Schiffsraum zeichnen – Lage zwischen den Schritten im Schiffsraum überblenden und mit der gezeichneten Rumpfmatrix in die
      // Welt rechnen; am Boden genau auf die Fläche der Zone (Treppen eingeschlossen). Wechsel zur Welt-Überblendung ohne Sprung (`riderOff`).
      const rd = this.rider, rdg = rd.on ? rd.deck : null;
      const drawM = rdg ? rdg.drawnMatrix() : null;
      if (rdg && drawM) {
        const lx = MathUtils.lerp(rd.px, rd.lx, alpha), lz = MathUtils.lerp(rd.pz, rd.lz, alpha);
        const ly = rd.grounded ? rdg.surfaceAt(lx, lz, rd.zone) : MathUtils.lerp(rd.py, rd.ly, alpha);
        const w = rdg.pointWith(drawM, lx, ly, lz, this.riderW);
        if (!this.riderDrawn) this.riderOff.set(px - w.x, py - w.y, pz - w.z).add(this.riderOff);
        px = w.x; py = w.y; pz = w.z;
        this.riderDrawn = true;
      } else if (this.riderDrawn) {
        // zurück in die Welt: den letzten Schiffsraum-Ort als Versatz mitnehmen
        const last = this.player.holder.position;
        this.riderOff.set(last.x - this.sabreDiveX - px, last.y - this.cineLiftY - this.sabreDiveY - py, last.z - this.sabreDiveZ - pz);
        this.riderDrawn = false;
      }
      if (this.riderOff.lengthSq() > 1e-10) {
        if (this.riderOff.lengthSq() > 4) this.riderOff.set(0, 0, 0);
        px += this.riderOff.x; py += this.riderOff.y; pz += this.riderOff.z;
        this.riderOff.multiplyScalar(Math.exp(-12 * frameDt));
      }
      this.player.holder.position.set(px + this.sabreDiveX, py + this.cineLiftY + this.sabreDiveY, pz + this.sabreDiveZ);
      this.player.holder.rotation.set(0, pyaw, 0);
      // In der Kapitänskajüte: steilere, nähere Kamera über der Figur (das Dach ist ausgeblendet), Kajütenlicht an.
      // Die Zone der Spielfigur kommt aus ihrer eigenen Höhe (4.4.1), nicht aus dem gemeinsamen Zustand aller Läufer auf dem Deck
      this.deckGround?.notePlayer(p.x, p.z, p.y);
      const inCab = !!this.deckGround?.inCabin;
      // 4.93-Audio: Schiffsinneres – Außenwind, Kanonen und Kampf dumpf (Tiefpass ~950 Hz), Rumpf-Grollen und Planken nach vorn
      audio.setInterior(inCab ? 1 : 0);
      const cabLight = this.ship.model.cabinLight;
      if (cabLight) {
        // 4.9.8c-2: im Unterdeck (Zone 3) wandert das Kajütenlicht als warmes Laternenlicht unter den Deckbalken mit der Figur mit (die Zahl der
        // Lichter bleibt fest, kein neues Programm); erst wenn es dort erloschen ist, kehrt es an seinen Platz in der Kajüte zurück
        const lo = this.ship.model.lower, low = !!lo && !inCab && this.rider.on && this.rider.zone === 3;
        const home = (cabLight.userData.home ??= cabLight.position.clone()) as Vector3;
        const lows = cabLight.userData.lowSpots as Vector3[] | undefined;
        if (lo && low && lows?.length) {
          // 4.9.8c-4 Gold-Master: das Licht sitzt in der nächsten echten Hänge-Laterne unter den Balken (Wechsel erst 1,5 m näher, weich)
          let best = (cabLight.userData.lowIdx as number | undefined) ?? 0, bd = Math.abs(lows[best].z - this.rider.lz) - 1.5;
          for (let i = 0; i < lows.length; i++) { const d = Math.abs(lows[i].z - this.rider.lz); if (d < bd) { bd = d; best = i; } }
          cabLight.userData.lowIdx = best;
          const t = lows[best];
          if (cabLight.position.y > this.ship.model.deckY) cabLight.position.copy(t);
          else cabLight.position.lerp(t, Math.min(1, frameDt * LOW_DECK_LAMP.follow));
        } else if (lo && low) {
          const D = this.ship.model.deckY, ty = D + lo.ceil - LOW_DECK_LAMP.below, tz = MathUtils.clamp(this.rider.lz, lo.z0 + LOW_DECK_LAMP.aft, lo.z1 - LOW_DECK_LAMP.fore);
          if (cabLight.position.y > D) cabLight.position.set(0, ty, tz);
          else cabLight.position.set(0, ty, cabLight.position.z + (tz - cabLight.position.z) * Math.min(1, frameDt * LOW_DECK_LAMP.follow));
        } else if (cabLight.intensity < 0.05 && cabLight.position.y !== home.y) cabLight.position.copy(home);
        cabLight.intensity += ((inCab ? 4.5 : low ? LOW_DECK_LAMP.intensity : 0) - cabLight.intensity) * Math.min(1, frameDt * 6);
      }
      // Himmelssturz: die Kamera sinkt hinter die Figur und blickt zum Himmel (stürzende Meteoriten, Planet), danach zurück
      const sky = inCab ? 0 : this.skyLookK;
      // 4.93A: Low-Angle-Zoom der Kino-Endgame-Regie (Formen): die Kamera sinkt hinter der Figur ab und rückt heran
      const kf = this.kino.active && this.kino.mode === 'foot' && !this.cine.active && !inCab ? this.kino : null;
      // 4.93A-Fix: 4-Stufen-Kamera – Erkundung/Deck (Schulter, ~2,4 m, 58°), Nahkampf (~3,4 m, Sprint-Roll, Hit-Punch), Deckgefecht
      // (diagonal überhöht); Abstand × Zoom des Spielers (Mausrad, Bezug FOOT_DIST_REF)
      const rig = this.camRig;
      rig.setStage(camStageOf({ onFoot: true, sailing: false, combatK: this.foot.combatK, onDeck: !!this.deckGround, boarding: !!this.boarding }));
      const turn = (MathUtils.euclideanModulo(this.footYaw - this.camRigYaw + Math.PI, Math.PI * 2) - Math.PI) / Math.max(1e-3, frameDt);
      this.camRigYaw = this.footYaw;
      this.helmCamK = 0;
      // 4.9.6c: Schritt-Impuls – jeder Fußaufsatz der Spielfigur gibt der Kamera einen kurzen, gedämpften Stoß nach unten
      const stc = this.player.stepCount;
      if (stc !== this.camStepSeen) { this.camStepSeen = stc; if (!p.airborne) rig.step(this.player.stepSpeed); }
      rig.update(frameDt, MathUtils.clamp((p.speed - 4.2) / 1.8, 0, 1), p.dodging, turn, p.speed);
      // 4.9.6e-Fix: Innenraum-Profil (2,7 m) unter den Decken von Kathedrale, Taverne, Schmiede und Schmugglerhöhle, weich überblendet
      // 4.9.8c-7: auch das Unterdeck eines Schiffs ist ein Innenraum (Kamera 2,0 m statt 3,1 m)
      // 4.9.8c-7: die Kapitänskajüte ebenso (2,0 m statt 3,1 m, steil über der Figur bei ausgeblendetem Dach)
      const tw = this.town, inRoom = (!!tw?.room && tw.room(px - tw.def.x, py, pz - tw.def.z)) || (!!rdg && rd.zone === 3) || inCab;
      const roomK = this.roomK.step(inRoom ? 1 : 0, INTERIOR_CAM.rate * 2.5, frameDt);
      this.camRoom = roomK > 0.5;
      // 4.9.8c-8: Innenräume (Kajüte, Unterdeck, Häuser) mit flachem Schulterblick statt Vogelperspektive – Neigung höchstens `INTERIOR_CAM.pitchMax`
      const fPitchA = Math.max(rig.pitchMin * (1 - sky), this.footPitch + (0.1 - this.footPitch) * sky);
      const fPitch0 = fPitchA + (Math.min(fPitchA, INTERIOR_CAM.pitchMax) - fPitchA) * this.roomK.value;
      const fPitch = kf ? fPitch0 + (0.06 - fPitch0) * Math.min(1, kf.lowK) * 0.7 : fPitch0;
      const cp = Math.cos(fPitch);
      // Zielerfassung: Kamera rückt mit wachsendem Abstand zum Ziel zurück und blickt ein Stück zu ihm hin (Figur und Ziel im Bild)
      const ld = Math.hypot(this.lockDX, this.lockDZ);
      const lk = this.lockK * (ld > 0.01 ? 1 : 0);
      // 4.9.6c: Abstand hart 2,1 … 4,6 m (Zoom, Zielerfassung und Treffer-Stoß eingeschlossen) – nie die Ameisen-Perspektive
      const distOut = Math.min(rig.distFor(this.footDist / FOOT_DIST_REF, lk * MathUtils.clamp((ld - 5) * 0.3, 0, 3.5)), inCab ? 4.8 : 99);
      const dist = distOut + (Math.min(distOut, INTERIOR_CAM.dist * MathUtils.clamp(this.footDist / FOOT_DIST_REF, FOOT_CAM.zoomMin, 1.15)) - distOut) * roomK;
      const shift = ld > 0.01 ? (lk * Math.min(3.2, ld * 0.28)) / ld : 0;
      // Fokus-Puls (Parade, Finisher): kurz näher heran
      const distF = dist * this.focusPulse.distK * (kf ? 1 - 0.16 * Math.min(1, kf.lowK) : 1);
      // Schulter rechts (in der Kajüte und beim Blick zum Himmel mittig), Seitwinkel im Deckgefecht
      const sideK = (rig.side + (INTERIOR_CAM.side - rig.side) * roomK) * (1 - sky), camYaw = this.footYaw + (inCab ? 0 : rig.yawOffset);
      const rx = -Math.cos(this.footYaw) * sideK, rz = Math.sin(this.footYaw) * sideK, hgt = rig.height + (INTERIOR_CAM.height - rig.height) * roomK;
      // 4.9.8c-7: Höhe des Drehpunkts weich (Treppen, Gangways, Schwellen) – nur die eigene Höhenänderung der Figur, die des Decks nicht
      let ownDy = py - this.pivotPrevY;
      if (rdg && drawM && this.riderPrevDeck === rdg && Number.isFinite(this.pivotPrevY)) {
        const L = rdg.localWith(drawM, px, py, pz, this.riderL), a = rdg.pointWith(this.riderPrevM, L.lx, L.ly, L.lz, this.riderW);
        ownDy = a.y - this.pivotPrevY;
      }
      const pyC = py + this.pivot.step(ownDy, frameDt);
      this.pivotPrevY = py;
      this.tmp.set(px - Math.sin(camYaw) * distF * cp + rx, pyC + hgt + Math.sin(fPitch) * distF, pz - Math.cos(camYaw) * distF * cp + rz);
      // 6.0: an Deck gleitet die Wunschlage vor der Heckreling und über Laternen und Bordwand (vorher steckte sie auf der Schaluppe am Steuerrad im Heck)
      let dodge = 0;
      if (rdg && drawM && rd.zone < 2) {
        const hs = rdg.host as Ship, shape = deckGlideShape(hs.cls);
        if (shape) {
          const F = rdg.localWith(drawM, px, py, pz, this.riderL), fz = F.lz, fx = F.lx, L = rdg.localWith(drawM, this.tmp.x, this.tmp.y, this.tmp.z, this.riderL);
          dodge = deckGlide(shape, L, fz, hs.model.halfWidth(L.lz), fx);
          const w = rdg.pointWith(drawM, L.lx, L.ly, L.lz, this.riderW);
          this.tmp.set(w.x, w.y, w.z);
        }
      }
      this.deckDodge += (dodge - this.deckDodge) * smoothK(9, frameDt);
      if (Math.abs(this.deckDodge) < 1e-3) this.deckDodge = 0;
      // Wunschposition weich nachführen, dann Spring-Arm vom Kopf der Figur: Fels, Hänge, Bauten, Brücken (darüber und darunter), Stege und Rümpfe
      if (!this.footWantInit) { this.footWant.copy(this.tmp); this.footWantInit = true; }
      else {
        // 4.9.8c-1: Kamera im Schiffsraum – sie fährt die Bewegung des Decks unter der Figur starr mit und glättet nur das eigene Laufen; der
        // Blick bleibt waagerecht (kein Mitrollen). 4.9.8c-7: auch der Hub voll (vorher 80 %): sonst wanderte die Figur im Stand im Bild
        // (Blickpunkt mit vollem Hub, Linse mit 80 %) – Lage und Blick verschieben sich gleich, der Horizont bleibt ruhig
        if (rdg && drawM && this.riderPrevDeck === rdg) {
          const pm = this.riderPrevM, L = rdg.localWith(drawM, px, py, pz, this.riderL), a = rdg.pointWith(pm, L.lx, L.ly, L.lz, this.riderW);
          this.footWant.x += px - a.x; this.footWant.y += py - a.y; this.footWant.z += pz - a.z;
        }
        this.footWant.lerp(this.tmp, smoothK(rig.followRate, frameDt));
      }
      if (rdg && drawM) { for (let i = 0; i < 16; i++) this.riderPrevM[i] = drawM[i]; this.riderPrevDeck = rdg; } else this.riderPrevDeck = null;
      this.camLowerDeck = rdg && rd.zone === 3 ? rdg : null;
      this.camDeck = rdg && drawM ? rdg : null; this.camDeckZone = rd.zone;
      this.camAnchor.set(px + rx * 0.5, pyC + Math.min(hgt, 1.6), pz + rz * 0.5);
      this.gatherCam(px, pz, distF + 6);
      this.armFoot.solve(this.camAnchor, this.footWant, this.camWorld, frameDt, cam.position);
      cam.position.y += rig.bobY;
      // 4.9.8c-1: Kajüte und Unterdeck – die Kamera bleibt im Raum (Bordwände, Schotten, Decke im Schiffsraum der gezeichneten Lage)
      if (rdg && drawM && (rd.zone === 2 || rd.zone === 3)) {
        const L = rdg.localWith(drawM, cam.position.x, cam.position.y, cam.position.z, this.riderL);
        const room = rdg.roomOf(rd.zone, L.lz, this.riderRoom);
        if (room) {
          let lz = MathUtils.clamp(L.lz, room.z0, room.z1);
          const hw = rdg.roomOf(rd.zone, lz, this.riderRoom)!.half;
          let lx = MathUtils.clamp(L.lx, -hw, hw), ly = MathUtils.clamp(L.ly, room.floor, room.ceil);
          // 4.9.8c-2: über der Lukentreppe drückte die Decken-Klemme die Kamera in die Stufen (oberes Ende) und an die Handläufe – dort bleibt sie
          // 35 cm über der Lauflinie zwischen den Handläufen, notfalls oben im Lukenschacht (16 cm vor dessen Wänden)
          const lo = rd.zone === 3 ? rdg.lowerDeck : null, st = lo?.stair;
          if (lo && st && Math.abs(lx - st.x) < st.w / 2 + 0.25 && lz > st.zBot - 0.2 && lz < st.zTop + 0.2) {
            const line = lo.drop * (1 - MathUtils.clamp((lz - st.zBot) / (st.zTop - st.zBot), 0, 1)), sw = st.w / 2 - 0.16;
            if (ly < line + 0.35 || (Math.abs(lx - st.x) > sw && ly < line + 1.1)) {
              lx = MathUtils.clamp(lx, st.x - sw, st.x + sw);
              ly = Math.max(ly, line + 0.35);
              if (ly > room.ceil) lz = MathUtils.clamp(lz, st.zBot + 0.16, st.zTop - 0.16);
            }
          }
          // 4.9.8c-2: über dem Bilge-Spiegel bleiben (25 cm; von unten ist die Wasserfläche unsichtbar)
          const th = rd.zone === 3 && rdg.host === this.ship ? this.ship.model.testHull : null, wy = th ? bilgeSurfaceAt(th, lx, lz) : null;
          if (wy !== null && ly <= room.ceil) ly = Math.min(room.ceil, Math.max(ly, wy + 0.25));
          const w = rdg.pointWith(drawM, lx, ly, lz, this.riderW);
          cam.position.set(w.x, w.y, w.z);
        }
      }
      // Peitschen-Schwenk (Phase 2): der Blick schnellt der Flugbahn hinterher
      let wx = 0, wz = 0;
      if (kf && kf.whipK > 0.001) {
        const dx = this.kinoAt.tx - px, dz = this.kinoAt.tz - pz, dl = Math.hypot(dx, dz);
        if (dl > 0.5) { const w = kf.whipK * Math.min(3.2, dl * 0.35) / dl; wx = dx * w; wz = dz * w; }
      }
      // 4.9.6c: Blickpunkt auf Brust-/Schulterhöhe (leicht zum Horizont statt steil herab), mit dem Schritt-Impuls verschoben (keine Nickbewegung)
      if (this.deckDodge !== 0 && drawM) { wx += drawM[0] * this.deckDodge; wz += drawM[2] * this.deckDodge; }
      cam.lookAt(px + this.lockDX * shift + Math.sin(this.footYaw) * sky * 4 + wx + rx, pyC + FOOT_CAM.lookY + (hgt - 1.3) * 0.6 + sky * 3.2 + rig.bobY, pz + this.lockDZ * shift + Math.cos(this.footYaw) * sky * 4 + wz + rz);
      // Sprint-Roll (Nahkampf, Erkundung): die Kamera neigt sich in Sprint, Kurve und Ausweichrolle
      if (Math.abs(rig.roll) > 1e-4 && !inCab) cam.rotateZ(rig.roll);
      this.focus.set(px, py + 1, pz);
    } else if (inMenu) {
      this.camSailInit = false;
      // Segel aus der Draufsicht wieder undurchsichtig machen (zu Fuß an Land oder im Menü sieht man sonst durch sie hindurch)
      if (this.sailFaded && !this.ownDeck) this.setSailFade(this.ship, false);
      // Titelbild: die Kamerafahrt der Regie; auf breiten Bildschirmen steht das Motiv rechts neben dem Menü, im Hochformat darüber
      this.title.frame(cam, innerWidth / innerHeight);
      this.focus.copy(this.title.focus);
    } else {
      // Kampfkamera wie in 1.0: das nächste Feindschiff kommt mit ins Bild
      const portrait = innerHeight > innerWidth;
      const foe = this.nearestFoe(x, z, this.seaRange * 1.7);
      const want = foe ? Math.atan2(foe.x - x, foe.z - z) : h;
      this.seaYaw += (MathUtils.euclideanModulo(want - this.seaYaw + Math.PI, Math.PI * 2) - Math.PI) * Math.min(1, frameDt * (foe ? 1.4 : 1.8));
      const sep = foe ? Math.hypot(foe.x - x, foe.z - z) : 0;
      // Abstand und Höhe wie in 1.0 (Hochformat weiter weg), Zoom und Neigung vom Spieler. Echte Umlaufbahn: Radius R und Höhenwinkel E um den Schiffsmittelpunkt
      const wantAz = this.seaYaw + Math.PI + this.camYaw;
      const zoom = this.camDist / 22;
      // Klassen- und Gefechts-Skalierung (cameraRig.navalFrame): Schaluppe nah, Leviathan weit; beim Zielen mit Breitseiten etwas höher
      this.aimK += ((this.naval?.aiming ? 1 : 0) - this.aimK) * smoothK(2.5, frameDt);
      const nf = navalFrame(L, portrait, sep, s.boost > 0, zoom, this.aimK, env.weather.p.waves, this.naval4);
      const back0 = nf.back, up0 = nf.up;
      const wantR = Math.hypot(back0, up0);
      // Grundwinkel (bei Standardneigung 0,3) plus Neigung des Spielers: steil nach oben bis fast senkrecht
      const wantE = MathUtils.clamp(Math.atan2(up0, back0) + (this.camPitch - 0.3) * 1.3, 0.1, 1.32);
      this.camTopS += (this.camTop - this.camTopS) * Math.min(1, frameDt * 3);
      const tk = this.camTopS * this.camTopS * (3 - 2 * this.camTopS); // weiches Überblenden
      if (!this.camSailInit) { this.camAz = wantAz; this.camR = wantR; this.camE = wantE; this.camAx = x; this.camAz2 = z; this.camSailInit = true; }
      // Winkel auf dem kürzesten Weg nachführen, Radius und Höhenwinkel weich, der Ankerpunkt folgt dem Schiff mit leichter Verzögerung (Fahrtgefühl)
      this.camAz += (MathUtils.euclideanModulo(wantAz - this.camAz + Math.PI, Math.PI * 2) - Math.PI) * Math.min(1, frameDt * 5);
      this.camR += (wantR - this.camR) * Math.min(1, frameDt * 3);
      this.camE += (wantE - this.camE) * Math.min(1, frameDt * 3);
      const lag = Math.min(1, frameDt * 7);
      this.camAx += (x - this.camAx) * lag;
      this.camAz2 += (z - this.camAz2) * lag;
      if (Math.hypot(x - this.camAx, z - this.camAz2) > 40) { this.camAx = x; this.camAz2 = z; }
      // Draufsicht: Höhenwinkel fast senkrecht, aus ungefähr derselben Entfernung wie beim größten Zoom (nur wenig höher, damit mehr Meer ins Bild kommt)
      // 4.93A: Low-Angle-Zoom der Formen am Steuerrad – tiefer und näher hinter dem Schiff
      const ks = this.kino.active && this.kino.mode === 'helm' && !this.cine.active ? this.kino : null;
      const E = Math.max(0.08, MathUtils.lerp(this.camE, 1.5, tk) - (ks ? 0.22 * Math.min(1, ks.lowK) * (1 - tk) : 0));
      const R = this.camR * (1 + 0.12 * tk) * (ks ? 1 - 0.14 * Math.min(1, ks.lowK) : 1);
      // in der Draufsicht verdecken die Segel das Deck: durchsichtig
      const wantFade = tk > 0.5;
      if (wantFade !== this.sailFaded) this.setSailFade(this.ship, wantFade, true);
      // Dünung: der Drehpunkt hebt und senkt sich langsam und begrenzt mit dem Wasser am Schiff (verträglich gegen Reisekrankheit)
      // 4.93A-Fix: Steuerrad-Kommando – der Drehpunkt rückt weich (0,35 s) auf das erhöhte Achterdeck (achtern, Kastellhöhe), Sichtfeld 62°
      const rig = this.camRig, HS = CAM_STAGES.helm;
      rig.setStage('helm');
      rig.update(frameDt);
      this.helmCamK = Math.min(1, this.helmCamK + frameDt / HS.blend);
      const qk = (1 - tk) * this.helmCamK * this.helmCamK * (3 - 2 * this.helmCamK), qd = L * HS.dist * qk;
      const qx = -Math.sin(h) * qd, qz = -Math.cos(h) * qd;
      const pivotY = 1.5 + HS.height * qk + this.swell.update(env.heightAt(x, z), frameDt) * (1 - tk);
      const ce = Math.cos(E);
      this.tmp.set(this.camAx + qx + Math.sin(this.camAz) * ce * R, pivotY + Math.sin(E) * R, this.camAz2 + qz + Math.cos(this.camAz) * ce * R);
      // Spring-Arm vom Schiff zur Kamera: Klippen, Inseln, Stege und andere Rümpfe ziehen die Kamera heran, Wasser bleibt unter ihr
      this.camAnchor.set(this.camAx + qx, pivotY + 2 + L * 0.08, this.camAz2 + qz);
      this.gatherCam(this.camAx, this.camAz2, R + 20);
      this.armSea.solve(this.camAnchor, this.tmp, this.camWorld, frameDt, cam.position);
      // Blick: immer in Blickrichtung der Kamera vor das Schiff (das Schiff steht im unteren Bilddrittel); mit Gegner Richtung Feind, in der Draufsicht genau auf das Schiff.
      // (Früher zeigte der Blick immer in Fahrtrichtung, auch bei seitlich gedrehter Kamera – das Schiff wanderte aus dem Bild und die Kamera „drehte ein“.)
      const vx = -Math.sin(this.camAz), vz = -Math.cos(this.camAz);
      // Je steiler der Blick von oben, desto weniger weit vor dem Schiff (sonst wandert es unten aus dem Bild)
      const aheadK = MathUtils.clamp(Math.cos(E) / Math.cos(Math.atan2(up0, back0)), 0, 1.15);
      const ahead = (foe ? sep * 0.45 : 12 + L) * aheadK * (1 - tk);
      // Peitschen-Schwenk (Phase 2): der Blick schnellt zum Ziel der Form
      let swx = 0, swz = 0;
      if (ks && ks.whipK > 0.001) {
        const dx = this.kinoAt.tx - x, dz = this.kinoAt.tz - z, dl = Math.hypot(dx, dz);
        if (dl > 1) { const w = ks.whipK * Math.min(46, dl * 0.3) / dl; swx = dx * w; swz = dz * w; }
      }
      cam.lookAt(x + vx * ahead + swx + qx * 0.4, 2 + HS.height * qk * 0.5, z + vz * ahead + swz + qz * 0.4);
      // Die Kamera rollt leicht mit dem Schiff: Dünung und Rückstoß der Breitseiten werden spürbar (in der Draufsicht nicht)
      const g = s.model.group.rotation;
      const rel = this.camAz + Math.PI - h;
      // (Kamera-Z zeigt nach hinten, Schiffs-Z nach vorn – daher das Minus)
      cam.rotateZ(-(g.z * Math.cos(rel) - g.x * Math.sin(rel)) * 0.3 * (1 - tk));
      this.focus.set(x, wy + 2, z);
    }
    if (this.cinematic > 0 && !inMenu) {
      // Zwischensequenz: Kamera kreist nah um die Figur – am Steuer um das ganze Schiff (6.0: der enge Kreis um die Schiffsmitte lief durch den Rumpf)
      const f = this.mode === 'foot' ? this.foot : null, L = this.ship.cls.L, t = 3.6 - this.cinematic, a = t * 1.1;
      const px = f ? f.x : x, pz = f ? f.z : z, r = f ? 4.5 + this.cinematic * 0.8 : L * 0.72 + this.cinematic * 2;
      cam.position.set(px + Math.sin(a) * r, f ? f.y + 1.2 + t * 0.5 : wy + Math.max(6, L * 0.28) + t, pz + Math.cos(a) * r);
      cam.lookAt(px, f ? f.y + 1.3 : wy + L * 0.16, pz);
    }
    // 4.6I: Kino-Regie der Ultimates (Echtzeit: Akte, Zeitmaß, Kamera, Pose), Kataklysmus-Regie (Spielzeit für die Effekte, Echtzeit für
    // Aufladen und Himmel). Bleibt der Treffer der Welt aus, setzt die Regie ihn selbst – dann zeigt die Welt die Impact-Bilder hier.
    this.cine.update(frameDt, this.animeRig.framesLeft);
    if (this.cine.forced) { this.cine.forced = false; this.cineImpactFx(this.cine.def); }
    this.applyCinematic(cam, inMenu, frameDt);
    // 4.93A: Kino-Endgame-Regie (Echtzeit) – nach der Ultimate-Regie, damit die Pose der Formen nie von einem späteren Takt überschrieben wird
    this.applyKino(frameDt, inMenu);
    this.placeHelmLeap();
    this.arenaActTick();
    this.applyRemoteActs(frameDt, inMenu);
    // 4.7D: die Prolog-Regie (Echtzeit) und ihre Kamera; Licht und Schatten folgen dann ihrem Blick (Grünmarkt liegt weit von der Figur)
    if (!inMenu && this.prologue) this.prologue.frame(frameDt);
    const proCam = !inMenu && !!this.prologue && this.prologue.camera(cam, frameDt);
    if (proCam && this.prologue) this.focus.copy(this.prologue.focus);
    // 6.0: Gespräch – Kamera über die Schulter bzw. im Gegenschuss (harter Schnitt nur zwischen den beiden, hinein und hinaus gleitet sie)
    const talkCam = this.talk.camera(cam, frameDt) && !inMenu && !proCam;
    {
      const hs = this.hitstop;
      const gameK = this.cine.active ? this.cine.timeScale : hs.freeze > 0 ? 0 : hs.t > 0 ? hs.scale : 1;
      battleFx().update(frameDt * gameK, cam, this.scene.fog as Fog | null);
      flipbooks().update(frameDt * gameK, cam);
      groundSigns().update(frameDt * gameK);
      aaaVfx().update(frameDt * gameK, cam, this.smoke.wind.x, this.smoke.wind.z, this.ship ? Math.max(0, this.ship.speed) : 0);
      this.cataclysm.update(frameDt * gameK, frameDt);
    }
    this.stormGradeFrame(frameDt, inMenu);
    // 4.9.8c-8: Segel nur blass, wenn sie wirklich zwischen Kamera und Figur hängen
    if (!inMenu) this.updateSailSight(cam, frameDt);
    // 4.6G: Aura der Endgame-Ausrüstung (Teilchen über die Effekt-Schmiede, im Kampf stärker) und Glanz der Energie-Säume
    {
      const fightK = this.foot?.combatK ?? 0;
      toonShared.gearGlow.value = GearAura.glowFor(this.gearAura.level, fightK);
      if (!inMenu && this.vfxLent === null) this.gearAura.update(frameDt, this.player, this.vfx, fightK);
    }
    // Sichtfeld (4.4): auf See wächst es mit der Fahrt, in Windstraßen (Strömung bis +35 %) und beim Rammstoß um bis zu 8°; zu Fuß zieht der
    // Fokus-Puls es kurz zusammen. Im Titelbild führt die Regie.
    this.focusPulse.update(frameDt);
    if (!inMenu && !proCam) {
      const s0 = this.ship;
      const seaMode = !this.yardOn && this.mode !== 'foot';
      const vmax = Math.max(1, s0.cls.spd * SEA_SPEED);
      const want = seaMode ? dynamicFovExtra(Math.abs(s0.speed) / vmax, Math.max(0, this.lastFlow - 1), s0.boost > 0 ? 1 : 0) : 0;
      const extra = this.fovExtra.step(want, 2.2, frameDt);
      // 4.93A: Sichtfeld der Kino-Endgame-Regie (Aufbau −5° … −11°, Nachbeben +7°); Ultimates führen ihr Sichtfeld über ihre Einstellungen
      // 4.93A-Fix: Grund-Sichtfeld aus der 4-Stufen-Kamera (zu Fuß 58° / 60°, am Steuerrad 62°; Hochformat + 12°) statt fest 55°
      const rigFov = !this.yardOn && (this.mode === 'foot' || seaMode) ? this.camRig.fovFor(innerHeight > innerWidth) : baseFov(innerWidth, innerHeight);
      let fov = rigFov + extra + this.focusPulse.fovDelta + (this.cine.active ? 0 : this.kino.fovDelta);
      // Zwischensequenz: Sichtfeld der Einstellung (Gesicht eng, Himmel weit)
      if (this.rigFovK > 0) fov += (this.rigFov - fov) * this.rigFovK;
      if (talkCam) fov = this.talk.fov;
      if (Math.abs(cam.fov - fov) > 0.01) cam.fov = fov;
    }
    // Weiche Perspektivwechsel (Anlegen, Bordleiter, Entern, Landgang, Schnellreise, Werft): Wechsel der Kameraart oder Sprung des Fokus
    {
      const key = inMenu ? 'menu' : proCam ? 'cine' : talkCam ? 'talk' : this.yardOn ? 'yard' : this.cinematic > 0 ? 'cine' : this.mode === 'foot' ? 'foot' : 'sail';
      const jump = this.camBlend.focusJump(this.focus);
      if (this.camCutOnce) {
        // 4.9.8c-5: Überfahrt im Beiboot – harter Schnitt unter der Schwarzblende (keine Überblendung quer über die Reede)
        this.camCutOnce = false;
        if (this.camBlend.blending) this.camBlend.cancel();
        this.camKey = key;
        this.armFoot.reset(); this.armSea.reset(); this.armYard.reset(); this.armBlend.reset(); this.swell.reset();
        this.footWantInit = false;
      } else if (proCam) {
        // 4.7D: die Prolog-Regie schneidet hart – jede neue Einstellung ist ein Schnitt. Weder Fokus-Sprünge noch der Wechsel IN die
        // Regie-Kamera blenden über (sonst flog die Kamera nach jedem Schnitt eine halbe Sekunde lang quer über die Flotte, gemessen mit
        // 1 900 zusätzlich gezeichneten Schiffsteilen). Zurück zur Spielerkamera (Deck, Strand) blendet es weiter weich über.
        if (this.camBlend.blending) this.camBlend.cancel();
        if (key !== this.camKey) {
          this.camKey = key;
          this.armFoot.reset(); this.armSea.reset(); this.armYard.reset(); this.armBlend.reset(); this.swell.reset();
          this.footWantInit = false;
        }
      } else if (key !== this.camKey || (jump > 4 && !(this.cine.active && this.cine.camK > 0.5))) {
        // 4.93B-1: solange die Kino-Regie eines Ultimates die Kamera führt, schneidet sie selbst – ein Fokus-Sprung (die Landung des Säbel-
        // Kapitäns 13 m hinter dem Ziel) startet keine Überblendung (sonst hing die Kamera 0,7 s an der alten Stelle, die Figur blieb im Bild aus)
        // 4.93A-Fix: vom Deck ans Steuerrad gleitet die Kamera in 0,35 s auf das erhöhte Achterdeck (Steuerrad-Kommando)
        if (this.camKey !== '' && !(key === 'menu' && this.camKey === 'menu')) this.camBlend.start(this.focus, jump > 60 ? 1.1 : this.camKey === 'menu' ? 1.0 : key === 'talk' || this.camKey === 'talk' ? TALK_CAM.blend : key === 'sail' && this.camKey === 'foot' ? CAM_STAGES.helm.blend : 0.7);
        this.camKey = key;
        this.armFoot.reset(); this.armSea.reset(); this.armYard.reset(); this.armBlend.reset(); this.swell.reset();
        this.footWantInit = false;
      }
      if (this.talk.cut) { this.talk.cut = false; if (talkCam && this.camBlend.blending) this.camBlend.cancel(); }
      this.camBlend.apply(cam, this.focus, frameDt);
      // auch der überblendete Weg steckt nie im Gelände, unter Wasser oder in einem Rumpf: zu Fuß wird die Sichtlinie vom Kopf geprüft
      // (Kugelbahn um den Fokus, darum nie durch den Kopf), danach der Punkt über Boden und aus festem Material gehoben
      if (this.camBlend.blending && key !== 'menu' && key !== 'cine') {
        const c = cam.position;
        if (key === 'foot' || key === 'talk') {
          this.gatherCam(this.camAnchor.x, this.camAnchor.z, this.camAnchor.distanceTo(c) + 4);
          this.camWant.copy(c);
          // eigene Glättung, immer weich heran (sonst flackert die Länge, wenn die Bahn hinter einer Kante entlangläuft); Boden und Ausweg inklusive
          this.armBlend.solve(this.camAnchor, this.camWant, this.camWorld, frameDt, c);
        } else {
          this.gatherCam(c.x, c.z, 8);
          const floor = this.camFloor(c.x, c.z, Math.max(c.y, this.camAnchor.y)) + 0.45;
          if (c.y < floor) c.y = floor;
          for (let k = 0; k < 8 && this.camSolid(c.x, c.y, c.z); k++) c.y += 0.5;
        }
      }
    }
    // 4.91: Klassen-Vorschau in der Welt – weite Seegefechts- bzw. Arena-Kamera und Bildmitte im Vorschaufenster
    if (this.arena.on && !inMenu) this.arenaCamera(cam);
    cam.updateProjectionMatrix();
    // Nahbereichs-Ausblenden (4.5A): rückt die Kamera an einer engen Wand näher als 0,70 m an den Kopf, blendet die eigene Figur weich aus
    if (this.player) {
      const near = this.mode === 'foot' && !inMenu && !proCam && !talkCam && !this.yardOn && this.cinematic <= 0 && this.cine.camK < 0.02 ? cam.position.distanceTo(this.camAnchor) : 99;
      this.player.setNearFade(this.nearFade.update(near, frameDt));
    }
    // Treffer-Erschütterung (gerichteter Stoß, Schwingung, Zittern) – läuft in Echtzeit, auch im Standbild; im Menü aus
    // (auf See wächst der gerichtete Anteil mit dem Abstand der Kamera, sonst wäre ein Stoß aus 40 m kaum zu sehen; das Zittern bleibt gleich)
    if (inMenu) this.hitShake.clear();
    else {
      const far = !this.yardOn && this.mode !== 'foot' ? MathUtils.clamp(cam.position.distanceTo(this.focus) / 10, 1, 3.5) : 1;
      cam.position.add(this.hitShake.update(frameDt, Math.random, far));
    }
    // Laternen: die nächsten Träger bekommen echtes Licht
    {
      const list = this.lampList;
      list.length = 0;
      // 4.9.8b: nur sichtbare Laternen (Stadtleute tragen ihre nur, wenn sie sie brauchen – Wachen bei Nacht)
      for (const ch of Character.lamped) if (ch.lamp && ch.lamp.visible && ch.holder.visible) list.push(ch.lamp);
      for (const c of this.fireCarriers) list.push(c);
      this.lampPool.update(frameDt, cam.position.distanceTo(this.focus) < 60 ? this.focus : cam.position, list);
      this.talkLights.frame(frameDt, this.talk, env.palette.sunVis, Math.min(1, env.phases.goldeneStunde + env.phases.morgengrauen * 0.6), env.palette.sunVis > 0.1 ? env.palette.sunDir : env.palette.moonDir);
      env.faceRoom = this.talkLights.fill;
      // 6.0: Requisiten der Inseln (Detailstufen nach Abstand) und ihre Mastflaggen im selben Wind wie die Schiffe
      const wind = 0.35 + env.weather.p.wind * 0.65;
      propField.setLamp(this.lampPool.lights[0] ?? null);
      propField.update(cam, frameDt, wind); grassCarpet.update(cam, this.ground, this.vegLod, true);
      updateMastFlags(frameDt, env.windDir, wind);
      // 4.9.8a-Polish: Würfel-Schatten der Laterne nur aus nahen Instanzen der Stadt (statt ganzer Kacheln: am Kai 6,1 Mio. Dreiecke je Bild)
      lampShadowCull.update(this.lampPool.lights[0] ?? null);
    }
    // Dach der Kajüte nur ausgeblendet, solange jemand drinnen steht (nach Sprüngen, Landgang oder Schiffswechsel wieder sichtbar)
    if (!this.deckGround?.inCabin) { const roof = this.ship.model.cabinRoof; if (roof && !roof.visible) roof.visible = true; }
    // Lichtschein und Flammen aller Lampen und Feuer (nach der Kamera, damit nichts hinterherhinkt)
    // nachts liegt immer ein leichter Dunst in der Luft: Lichthöfe wachsen und werden weicher, unter Laternen zeichnen sich Lichtkegel ab
    this.glow.mist = Math.min(1, Math.max(env.weather.p.rain * 0.9, (1 - env.weather.p.visibility) * 0.9, this.glowNight * 0.24));
    {
      // 4.94A – Sonnenstrahlen (Lichtkegel im Glow-Pool): Lichtrichtung, Farbe, Stärke (uGodRayAlpha × Stufe), Zahl je Stufe, Wolkenzug
      const sh = this.glow.shafts, su = env.sky.skyU, cw = env.sky.cloudU.uWind.value;
      sh.dir.copy(su.uSunDir.value).negate().normalize();
      sh.color.copy(su.uSunCol.value);
      sh.strength = godRayShared.uGodRayAlpha.value * env.fx.godRays * 0.5;
      sh.count = env.fx.tier >= 2 ? 14 : env.fx.tier >= 1 ? 8 : 4;
      sh.driftX = -cw.x * env.clock * 1.6;
      sh.driftZ = -cw.y * env.clock * 1.6;
    }
    this.glow.update(frameDt, cam, this.glowNight, env.weather.p.rain);
    // Lebendiges Meer: Schaumlinien der Strömungen, Horizont-Signale, Wolken- und Nebelwände (nicht im Titelbild und im Raid)
    if (this.seaEvents && this.spray.tint) this.seaEvents.view.laneLight.copy(this.spray.tint);
    this.seaEvents?.render(frameDt, cam, pal.sunVis * (1 - env.weather.p.grey * 0.6), !inMenu && !this.raid);
    // 4.9.8a-Fix: unter Decken (Kathedrale, Taverne, Schmiede, Höhle, Kapitänskajüte) fällt kein Regen – Anteil = geglättete Innenraum-Kamera
    // 4.9.8c-1: ebenso im Unterdeck (Zone 3 des Prüfrumpfs; geglättet wie die Innenraum-Kamera)
    const lowK = this.lowDeckK.step(this.mode === 'foot' && this.rider.on && this.rider.zone === 3 ? 1 : 0, INTERIOR_CAM.rate * 2.5, frameDt);
    env.weather.indoor = this.mode === 'foot' && !inMenu ? (this.deckGround?.inCabin ? 1 : Math.max(this.roomK.value, lowK)) : 0;
    this.dryCamCheck();
    env.render(cam, this.focus);
  }

  /** 6.0: Bodenhöhe unter dem Bodenlicht der Laternen */
  private readonly poolFloor = (x: number, z: number) => this.ground.height(x, z);

  /** Lichtquellen einer Insel anmelden (Inselkoordinaten + Versatz); Feuer und Fackeln bekommen zusätzlich ein echtes Licht */
  private addGlows(list: GlowPlaced[], ox: number, oz: number, vis: { carriers: Object3D[] }) {
    for (const g of list) {
      const x = ox + g.x, z = oz + g.z;
      // `owner` = die Darstellung der Insel: beim Abbau meldet `glowHub.removeOwner` alle Lichter der Insel auf einmal ab
      const em = glowHub.add(makeEmitter(g.kind, x, g.y, z, { ground: g.ground, size: g.size, pool: g.pool, pdx: g.pdx, pdz: g.pdz, glint: g.glint, owner: vis }));
      tiltPool(em, this.poolFloor);
      // Fenster: nur die unteren (mit Bodenlicht) und davon jedes zweite bekommen ein echtes Licht, sonst gäbe es hunderte Träger
      if (g.kind === 'window' && (g.ground === null || (this.windowCarriers++ & 1))) continue;
      const c = new Object3D();
      c.userData.seed = em.seed;
      const soft = g.kind === 'lamp' || g.kind === 'window';
      // Laternen und Fenster leuchten als weiche, warme Punktlichter (kein Feuer): der LampPool wählt die nächsten und blendet sie weich über
      c.position.set(x, soft ? g.y - 0.1 : g.y + Math.max(0.6, (g.size ?? 1) * 0.5), z);
      if (g.kind !== 'fire') c.userData.ph = lampPhase(x, z);
      c.userData.fire = !soft; c.userData.fixed = true; if (g.day && g.room) { c.userData.dayK = g.day; c.userData.dayRoom = [ox + g.room[0], oz + g.room[1], Math.cos(g.room[2]), Math.sin(g.room[2]), g.room[3], g.room[4]]; } c.userData.lightK = g.kind === 'fire' ? 1.7 : g.kind === 'lamp' ? 1.15 : g.kind === 'window' ? 0.55 : 0.3;
      // 6.0 (C2): Laternen, die tief stehen (Treppenstufen, Geländer), leuchten aus Kopfhöhe und kräftiger: sonst streift ihr Licht nur das Pflaster
      if (g.kind === 'lamp' && g.ground !== null && g.y - g.ground < 1.6 && !g.room) { c.position.y = g.ground + 2; c.userData.lightK = 1.75; }
      this.scene.add(c);
      c.updateMatrixWorld(true);
      this.fireCarriers.push(c);
      vis.carriers.push(c);
    }
  }
}
