import { EVO_QA, SHIP_QA } from '../data/shipEvoLook';
import { ANKER_NPC } from '../data/ankerIsland';
import { DamageHud } from '../ui/damageHud';
import { HULL_DAMAGE } from '../data/hullDamage';
import { SEA_WEAR } from '../naval/seaWear';
import { armHeroWeapons, armPlayerHeroWeapon, heroWeaponFor, streamHeroSabre } from '../entities/character/heroWeapons';
import { heroMissing } from '../entities/character/heroKit';
import { TargetFrame } from '../ui/targetFrame';
import { MmoClient, type PartyWarn, type PendingInvite } from '../net/mmoClient';
import { PartyPlates } from '../ui/partyPlates';
import type { PartyMarkView } from '../world/partyMarkers';
import { createMmoTransport, type MmoTransport } from '../net/mmoTransport';
import { OnlineStatus, mmoTabId } from '../net/onlineStatus';
import { serverChoice } from '../net/serverUrl';
import { APP_BOOL_KEYS, APP_COLOR_KEYS, APP_ENUM_KEYS, type AppearanceNet, type DiploPair, type LootItemNet } from '../net/mmoProtocol';
import { affinityOf, gradeOf, gradeRank, rollsFor, shipNeedOf, GRADE_LABEL } from '../net/groupLoot';
import { LootRollWindow, type RollCardInfo } from '../ui/lootRollWindow';
import { glyphSvg } from '../ui/itemArt';
import type { GlyphKind } from '../data/catalog';
import { MMO, newProfile, type EntKillNet, type InspectInfo, type PartyView, type PlayerProfile, type PlayerState, type ShareKind } from '../net/mmoProtocol';
import { groupAllowed, rideSlot, safeZoneAt } from '../net/partyRules';
import { safeZones } from '../social/safeZones';
import { buildPlayerMenu, inspectView, type PlayerMenuAction } from '../social/playerMenu';
import { CHAT_DEF, stickyLabel } from '../social/chat';
import { ChatWindow } from '../ui/chatWindow';
import { PartyFrames, type PartyFrameView } from '../ui/partyFrames';
import { PartyPrompt } from '../ui/partyPrompt';
import { InspectPanel, PlayerMenuUi } from '../ui/playerMenuUi';
import { lowerTier, QUALITY_TIERS, type QualityTier } from '../data/qualityTiers';
import { FACTION_LABELS, rankIndex, rankName } from '../data/ranks';
import { TOUCH_FOOT, TOUCH_FOOT_PAGE2, TOUCH_SEA, TOUCH_SEA_PAGE2, TOUCH_SEA_PAGE3 } from '../data/touchLayout';
import { ACTION_STYLES, isActionStyle, visualStyleOf, type ActionStyleId } from '../data/actionStyles';
import {
  CLASS_BASES, SPECS, SPECS_OF, autoFill, formsGained, resetClass, awakenGeist, chooseSpec, classBase, classBuffs, classElement, classFree, classFromLegacy, classOfCreation,
  classRole, classSpec, classSpent, classStyle, classTitle, cleanClass, fitClass, formsOpen, learnGeist, learnNext, lockElement, ultOpen,
  GEIST, SPEC_BLADE, type ClassSave, type SpecId,
} from '../data/classes';
import { TALENT_CAP, softCap } from '../data/balanceConfig';
import { FighterHud } from '../ui/fighterHud';
import { AnimeImpactOverlay } from '../ui/animeImpactOverlay';
import { PrologueOverlay } from '../ui/prologueOverlay';
import { TUT_FLAGS, TutorialFlow, type TutorialHost } from './tutorialFlow';
import type { ClassView } from '../ui/classScreen';
import { BEACH_START, SALVO_ELEMENT, SHIP_COACH, TUTORIAL, TUTORIAL_QUESTS, combatCoach, linenLook } from '../data/prologue';
import { TUTORIAL_END, dissolve, enterTutorial, isPrivate, legacyInstance, skipIntro, worldGates } from '../story/tutorialInstance';
import { DAY_MINUTES, HOME_SPAWN } from '../data/world';
import { ADMIN_ORKAN_HOURS, ADMIN_TIME, adminGrantAll, adminOnly, effectiveCosmetics, evoLabel, lookAfterAdminReset } from '../data/adminCosmetics';
import { FAJI_ART_IDS, FORM_NAMES, MASTERY_CAP, WILL, WILL_AURAS, cleanFaji, formOf, formProgress, isFajiArt, type AuraId, type FajiArtId, type FajiSave } from '../data/fajiArts';
import { FORM_THRESHOLDS } from '../data/fajiArts';
import { harborStandardLook, type CharacterLook } from '../data/characterParts';
import type { WeatherId } from '../data/world';
import { castName, setPlaqueEnabled, showPlaque } from '../ui/nautical';
import { setOwnWeapon } from '../ui/nautical/itemPics';
import { itemArt } from '../ui/views/shopView';
import { SOCKET_BY_ID, SOCKET_IDS_ALL, type SocketDropSource, type SocketPiece } from '../gear600/catalog';
import { SOCKET_COINS, resolveSocketRarities, rollSocketDrop, socketOffers, type SocketOffer } from '../gear600/drops';
import { clothColors, setTransmog, shownPiece, unlockLook, visibleGear, withTryOn } from '../gear600/wardrobe';
import { DECK_SCOPE } from '../gear600/deckLayout';
import type { WardrobeHost } from '../gear600/wardrobeView';
import { RARITY_INFO } from '../crew/crewData';
import { CharacterAssets } from '../entities/character/assets';
import { Character } from '../entities/character/character';
import { setHeroAnisotropy } from '../entities/character/heroFace';
import { Vector3, type ShaderMaterial, type Texture } from 'three';
import { assetPool, isMobile } from './assetStreamingPool';
import { vfxMeshesReady } from '../graphics/vfxMeshes';
import { SkyProbe } from '../render/ibl';
import { enterStudio, holdStudio, leaveStudio } from '../render/studioLook';
import { preload } from './preload';
import { LoadingScreen } from '../ui/loadingScreen';
import { WorldLoadingScreen } from '../ui/worldLoadingScreen';
import { WORLD_LOAD_STEPS } from '../data/worldLore';

/** 4.9.7a: Abschnitte des Welt-Ladebildschirms */
type WorldLoadStep = keyof typeof WORLD_LOAD_STEPS;
import { runSteps, tick } from './yield';
import { toonShared } from '../render/toon';
import type { Enemy } from '../entities/enemy';
import { CombatOverlay } from '../ui/combatOverlay';
import { BRANCHES, branchPoints, SK, type Branch } from '../data/skills';
import { AMMO, SAIL_LEVELS, SHIP_CLASSES, type AmmoId, type ShipLook } from '../data/ships';
import { FIGUREHEADS, SHIP_EFFECTS, cosmeticKey, emptyCosmetics, grantCosmetic, grantName, isFigureheadId, isShipEffectId, milestoneCosmetics, rollCosmetic, type CosmeticGrant, type CosmeticSource, type FigureheadCosmeticId, type ShipCosmeticsSave, type ShipEffectId } from '../data/shipCosmetics';
import { BRANCH_FIELD, EVO_MAX, applyShipPurchase, evoCost, evoEffectText, evoMaterial, evoStats, evoValue, evolutionOf, newShipEvolution, shipEvolutionTier, tierOf, tradeInRefund, type EvoBranch, type ShipEvolution } from '../data/shipEvolution';
import { classCompareRows, evoCompareRows, evoPlan, withTier, type CompareRow, type YardInfo, type YardPick } from '../data/yardPreview';
import type { YardView } from '../world/seaWorld';
import { FAME_THRESHOLDS } from '../data/ranks';
import { SkillStage } from '../world/skillStage';
import { CryptStage } from '../world/cryptStage';
import { showcaseOf } from '../data/classShowcase';
import { arenaLabel, type ArenaPhase } from '../data/showcaseArena';
import { FactionSelect } from '../ui/factionSelect';
import { CharacterSelect, type CharSlotView } from '../ui/characterSelect';
import { downloadText, formatDate, formatPlayTime, pickFile } from '../ui/dom';
import { INTRO_TRAILER_CONFIG, introAutoplay } from '../data/introTrailer';
import { introSeen, introTestMode } from '../ui/introTrailer';
import { ClassShowcase } from '../ui/classShowcase';
import { CreationFlow, previewCreation } from '../data/creationFlow';
import { detectWebGpu, AutoQuality, benchmarkGpu, detectTier, gatherDeviceInfo, needsBench, type DeviceInfo, type Detected } from '../render/quality';
import { GameRenderer } from '../render/renderer';
import { setTexDetail } from '../render/texDetail';
import { setFigureTexMax } from '../render/figureTex';
import { forgePrewarm, forgeSizeForTier } from '../graphics/pbrMaterialForge';
import type { CharacterEditor, EditorGearHost, EditorResult } from '../ui/editor';
import { editorStageShift, heroFixedLook, styleIdOf, underwearLook } from '../ui/editorLooks';

/** Block C2: der Charakter-Editor (Code, Theme-Bausteine, Editor-Daten) ist ein eigener Teil des Builds und lädt erst beim Öffnen */
/** 6.0: Achterdeck der Editor-Bühne aufbauen, sobald es geladen ist (`still` = die Bühne steht noch) */
async function dressEditorStage(stage: EditorStage, mirror: boolean, upload: (t: Texture) => void, still: () => boolean, gone: () => boolean) {
  try {
    const m = await import('../world/deckSet'), kit = await m.loadDeckKit(isMobile(), upload);
    if (still()) stage.dress(m.DeckSet, kit, mirror); else if (gone()) assetPool.leaveScope(DECK_SCOPE);
  } catch (e) { console.warn('Editor-Bühne nicht geladen', e); }
}
function undressEditorStage(stage: EditorStage | null) { stage?.undress(); assetPool.leaveScope(DECK_SCOPE); }
type EditorModule = typeof import('../ui/editor');
let editorModule: EditorModule | null = null;
let editorLoading: Promise<EditorModule> | null = null;
function loadEditorModule(): Promise<EditorModule> {
  return (editorLoading ??= import('../ui/editor').then((m) => (editorModule = m)));
}
import { Hud, type SeaView } from '../ui/hud';
import { SectorBanner } from '../ui/sectorBanner';
import { EdgeWarning } from '../ui/edgeWarning';
import { Menus } from '../ui/menus';
import { PortraitStudio } from '../graphics/portraitStudio';
import { facePic, lookFace, portraits } from '../ui/portraitRenderer';
import { faceMemo, memoWho, shrinkFace } from '../ui/faceMemo';
import { TouchControls } from '../ui/touchControls';
import { EditorStage } from '../world/editorStage';
import { SeaWorld, WAR_REGISTRY, type SeaMode } from '../world/seaWorld';
import { warshipsAlive, type ArmadaState, type SiegeSide, type WarContract, type WarNotice } from '../world/factionWarEngine';
import { WarBanner, type WarHudView } from '../ui/warBanner';
import { BLOCKADE_CARGO, CONTRACT_DEFS, PURPOSE_LABEL, WAR } from '../data/nations';
import { formatClock } from '../world/timeOfDay';
import { Input } from './input/input';
import { GameLoop } from './loop';
import { SaveManager } from './save/saveManager';
import { createSave, type GearState, type SaveData } from './save/types';
import { DialogOverlay } from '../ui/dialogOverlay';
import { InventoryScreen, type InvItem, type InventoryHost } from '../ui/inventory';
import { addItem, armorEq, bagConsumables, computeStats, ensureGear, headEq, itemCount, takeItem, weaponEq, wornGear, type StatSheet } from './inventory';
import { ARMOR, ARMOR_LOOK, BAR_SLOTS, CONSUMABLE_BY_ID, CONSUMABLES, GEAR, GEAR_BY_ID, GEAR_SLOTS, GLOBAL_ITEM_CD, HEADS, HEAD_BY_ID, HEAD_ICON, PROVIANT, REST_PRICE, SHRINE_PRICE, TRINKET_ICON, WEAPON_LINES, WEAPONS, type GearSlot, type SlotId } from '../data/items';
import { NpcMarkers, type NpcMark } from '../ui/npcMarkers';
import { QuestLog } from '../ui/questLog';
import { DialogSession, type DialogNpc } from '../story/dialog';
import { MasterAdmin } from './masterAdmin';
import { EVENING, StoryCommand, type ChapterCard } from './storyCommand';
import { headingWord } from '../story/storyGoals';
import { ACTS, chapterLabel } from '../data/storyActs';
import { HARBOR_MASTER_ID, OFFICER_ID } from '../data/storyScenes';
import type { StyleId } from '../data/animations';
import { SettingsStore } from './settings';
import { StateMachine } from './state';
import { saveSystem } from '../db/saveSystem';
import { audio, classSounds, weaponForStyle, type Mood } from '../audio/audio';
import { NO_PLACE, type SoundPlace } from '../audio/islandSoundscape';
import { BANK_PRELOAD, MENU_PRELOAD } from '../audio/AudioSampleBank';
import { MOCAP_SFX_PRELOAD } from '../data/mocap496b';
import { EDGE_WALL } from '../data/world';
import { QuestSystem, stepText } from '../story/questSystem';
import { TOWN_NPCS, VILLAGE_NPCS, type QuestDef, type TownNpcDef } from '../data/quests';
import { BERNSTEINSEE, REGIONS, regionAt, sectorLabel, type IslandDef, type RegionDef } from '../data/regions';
import { SEA_REGION_DEFS, seaRegionAt } from '../data/seaRegions';
import { IDLE_MUSIC, type MusicContext } from '../audio/musicDirector';
import type { MusicSector } from '../data/musicTracks';
import { FACTIONS, FACTION_IDS, STANCE_LABEL, STANDING_EVENTS, borderDistance, clampStanding, marineStance, sectorAt, type FactionId, type PowerId } from '../data/factions';
import { AMMO_UNLOCK, GOODS, GOOD_BY_ID, WAR_DEMAND, bagMax, cargoCap, emptyEconomy, profileOf, type EconomyState, type GoodId } from '../data/economy';
import { applySalvage, buyGood, takeCargo, cargoUsed, rollSalvage, decayHeat, eqPriceOf, inspectCargo, marketAt, marketPrice, moraleEfficiency, quoteBuy, quoteSell, recordLedger, roleOf, sellGood, playerUpkeepInput, tariffOf, trendOf, upkeepOf, warCargo, yardRepairCost, type MarketSite, type Tariff } from './economyEngine';
import { REP, applyOutcome, battleOutcome, blueprintDiscount, emptyReputation, harborDiscount, hasService, honorTitle, isPeaceful, repTier } from '../data/reputation';
import type { BattleMark, BattleResult, EnemyShip } from '../naval/naval';
import { ENEMIES, type EnemyKind } from '../data/combat';
import { createRaidContext } from '../raid/raidSession';
import { type RaidEnd, type RaidView } from '../raid/raidDirector';
import { RAID_SHARE_TTL, parseRaidShare, plotOf, raidInstanceOf, raidShareFits, raidShareRef, siegePlot, siegeSeed } from '../raid/raidShare';
import { ESCORT_MAX, MARINE_RAID_PENALTY, MERCENARY_ESCORT_PRICE, mercenarySlots, raidAccess } from '../raid/raidRules';
import { RaidPanel } from '../ui/raidPanel';
import { OccupationBanner } from '../ui/occupationBanner';
import { OccupationSystem } from './occupationSystem';
import { RaidCommand } from './raidCommand';
import { raidTribute, siegeScene } from './raidView';
import { approachView, kaiserChart, outpostChart, siegeChart, siegePlanSource, type ApproachView } from '../raid/raidChart';
import { RAID_BY_ID } from '../raid/raidCatalog';
import { toneOf } from '../ui/map/chartData';
import { styleOfDef } from '../world/islandBlueprint';
import { clampWaypoint } from '../ui/map/waypoint';
import { emptyUnlocks } from '../raid/occupation';
import { SHARD_NAME } from '../data/crafting';
import { TIER_DEFS, groupBonusRarities, playerCannonDmg, tierOfRank, type Tier } from '../data/balanceConfig';
import { UPGRADE_RECIPE, WEAPON_RECIPE, craftCheck, paySeals, payRecipe, payWeapon, sealTotal, recipeOf, sealsOf, shopGate, weaponCraftCheck, type Recipe, type SealPurse } from '../data/crafting';
import type { PersonalLoot } from '../raid/raidLoot';
import { mintEntityId, type EntityId } from '../sim/entityId';
import { PerfWatchdog } from '../render/watchdog';
import { drawMiniMap, type MapOpts } from '../ui/minimap';
import { mapPalette, type MapMarkers, type Poi, type PoiKind, type WorldMapData } from '../ui/map/mapMarks';
import { MapDesk } from '../ui/map/mapDesk';
import { MapScreen } from '../ui/map/mapScreen';
import type { IslandPreview } from '../ui/map/mapService';
import { Compass } from '../ui/compass';
import { ART_ACTIONS, GEIST_ACTIONS, HELM_GEIST_ACTIONS, PAD_CHORD_LABEL, artOnKey, type ActionId } from '../data/actions';
import { FleetCommand } from '../fleet/fleetCommand';
import { emptyArmada } from '../fleet/fleetRules';
import { harborBell } from '../fleet/fleetSound';
import type { ArmadaState as FleetArmada, FleetStance } from '../fleet/fleetTypes';
import { rollTrinket, TRINKET_BY_ID } from '../data/trinkets';
import { RARITIES, RARITY, type Rarity } from '../data/rarity';
import { type LootDrop } from '../data/loot';
import { CAT_LABEL, EQUIP_BY_ID, GEAR_CATS, catOf, type GearCat } from '../data/equipment';
import { endgameEarned, GEAR_SET_BY_ID } from '../data/gear';
import { clearOld, ensureLoot, grantLoot, lootDef, rollGearByTier, rollLootGear, setLine, wearLoot, wornLoot } from './gearBag';
import { ACHIEVEMENTS } from '../data/achievements';
import { needsRepair, REPAIR_MATERIALS, shipTooltip, type ShipSimState } from '../naval/shipSim';
import { fmtDist, fmtInt } from './format';
import { AFTERMATH, BLOCKADE_RUN, CONVOY, DIRECTOR, GHOST, HUNT, JAEGER, RESCUE, SMUGGLER, STORM_RESCUE, SUPPLY, WEATHER_CELL_DEFS, WORLD_BOSSES, WRECK } from '../data/seaEvents';
import type { RescueChoice, WorldEvent } from '../world/worldEventDirector';
import type { EncounterView } from '../ui/menus';
import { chartLevel, chartOnLoad, chartToSave, chartsSurroundings } from '../world/mapDiscovery';
import { MEGA_BY_ID, rollMegaLoot, type MegaId } from '../data/megaIslands';
import { KAISER_SPEC_BY_ID, isKaiserId, type KaiserId } from '../data/kaiserIslands';
import { rollKaiserLoot } from '../data/kaiserBattle';
import { travelQuote, type TravelQuote } from '../world/fastTravel';
import { convoyLoot, convoyPurse, deliverConvoy, unitsLeft } from '../world/tradeConvoys';
import { rollWorldBossLoot } from '../naval/worldBosses';
import { compassWord } from '../naval/battleRules';
import { CAMPAIGNS, OPEN_HORIZON, flagshipName } from '../data/campaigns';
import { PLEDGE_STANDING, TEAM_IDS, TEAM_PITCH, councilCards, newAllegiance, pledge, type AllegianceSave } from '../data/allegiance';
import { WAR_QUEST, WAR_QUEST_LABEL, WarQuestDirector, cleanWarQuests, newWarQuestState, type WarQuest, type WarQuestEvent, type WarQuestKind, type WarQuestReward } from '../story/warQuests';
import { RadioBanner } from '../ui/radioBanner';
import { TitleGhost } from '../ui/titleGhost';
import { TITLE_FIGHT_VOL, TitleAmbience } from '../audio/titleAmbience';
import type { TitleDirector } from '../world/titleDirector';
import type { SeaEventNews } from '../world/worldEventsLive';
import { wrapAngle } from './mathUtil';
import type { RepairMaterial } from '../sim/intents';
import { QUESTS, QUEST_BY_ID, retireQuests } from '../data/quests';
import { hostileLegends, legendBerth, LEGEND_BY_ID, rankRows } from '../data/legends';
import { clamp01 } from './mathUtil';
import {
  applyXp, ascend, ascensionRevealed, ascensionRows, captainFx, chooseUltimate, claimMilestone, cosmicTotal, defenseFx, emptyTalents, formFloor, freeCosmic, freePoints, learn, learnBlock, grantBonus, kaiserWinAscended,
  poolTotal, syncKaiser, techSpentOf, xpNeedAt, type TalentSave, type TalentWorld,
} from './talentRules';
import { buildTalentCombat, talentKey } from '../combat/talentCombat';
import { MILESTONE_BY_ID, NODE_BY_ID, TALENT, COSMIC_SOURCES, TREE_BY_ID } from '../data/talentTrees';
import type { TradeTalent } from './economyEngine';
import { Ship } from '../entities/ship/ship';
import { CrewCommand } from '../crew/crewCommand';
import { adminBoardScene, adminElite, adminExpire, adminFallen, adminLetters, adminMorale, adminMythicPulls, adminSpareOfficer, adminWound } from '../crew/crewAdmin';
import { emptyBoardReport, rollBoardPrize, splitGoods, type BoardReport } from '../crew/boardPrize';
import { CrewWheel, nextFormation, type FleetWheelOrder, type WheelPick } from '../ui/crewWheel';
import { CrewKeyGate, type CrewKeyResult } from '../crew/crewKeys';
import type { CrewPreset } from '../crew/crewStations';
import { CLASS_ARCHETYPE, CREW_ORDERS, SPEC_ARCHETYPE, type CrewOrder } from '../crew/crewData';

export const GAME_VERSION = __APP_VERSION__;

/** 4.7B: Touch-Knöpfe zu Fuß samt zweiter Seite der Formen (6 – 10 auf den Plätzen von 1 – 5) */
const FOOT_TOUCH = [...TOUCH_FOOT, ...TOUCH_FOOT_PAGE2];
/** 4.91: Touch-Knöpfe am Steuer samt zweiter und dritter Seite der Form-Plätze (Formen 6 – 10, Geistes-Faji) – volle Klassen-Leiste */
const SEA_TOUCH = [...TOUCH_SEA, ...TOUCH_SEA_PAGE2, ...TOUCH_SEA_PAGE3];
/** 4.91: Knöpfe der Klassen-Leiste am Steuer (ruhen, solange keine Form freigeschaltet ist) */
const SEA_CLASS_TOUCH: readonly string[] = [...ART_ACTIONS, 'formPage', 'awaken', ...HELM_GEIST_ACTIONS];

const AUTOSAVE_SECONDS = 30;

/** Kurzzeichen der Ausrüstungsplätze im Inventar */
const LOOT_ICON: Record<GearCat, string> = { head: '🪖', shoulder: '🛡', chest: '🦺', cloak: '🧣', hands: '🧤', legs: '👖', feet: '🥾', mainhand: '🗡', offhand: '🔪' };

/** „englischer Kriegs-Nachschub“, „Kriegs-Nachschub der Marine“ (4.5C; Herkunft über das Adjektiv der Nation, nie als Genitiv) */
function supplyName(power: FactionId | null | undefined): string {
  if (!power || !FACTIONS[power]) return 'Kriegs-Nachschub';
  return power === 'marine' ? 'Kriegs-Nachschub der Marine' : `${FACTIONS[power].adjective}er Kriegs-Nachschub`;
}

/** 4.6J: wiederverwendete Liste für `syncAllies` */
const ALLY_CONTRACTS: WarContract[] = [];

/** 4.9: leere Ansichtsliste der Gruppen-Schilder (ohne MMO-Verbindung) */
const NO_PARTY_VIEWS: readonly PartyMarkView[] = [];


/** 4.9.6b: Pegel der Hafen-Atmosphäre (Anteil): im Spiel am Hafen, im Hauptmenü und im Editor gedämpft */
/** 5.0a: Crew-Befehle → Aktionen (Tasten F1 – F4) */
const CREW_ORDER_ACTIONS: Record<CrewOrder, ActionId> = { feuer: 'crewFire', schaden: 'crewRepair', eimer: 'crewBail', segel: 'crewSails', entern: 'crewBoard' };
/** 5.0a: alte Begleitflotte in der Laufzeit gekappt (5.0b) */

export class Game {
  readonly state = new StateMachine();
  /** 4.93-Audio: die Klang-Engine mit ihrer zentralen Audio-Bank (`audio.bank`) – für Prüfungen und die Konsole */
  readonly audio = audio;
  readonly settings: SettingsStore;
  readonly saves: SaveManager;
  /** 6.0: Browser-Speicher und Datenbank (src/db/saveSystem.ts); `main.ts` hat sie schon abgeglichen */
  readonly saveSystem = saveSystem();
  readonly renderer: GameRenderer;
  readonly world: SeaWorld;
  readonly input: Input;
  readonly hud: Hud;
  /** 5.0a: Crew-Revolution (Offiziere, Matrosen, Moral, Befehle F1 – F4); die Figuren an Deck zeichnet `SeaWorld.crewDeck` */
  readonly crewCmd: CrewCommand;
  /** 5.0b: die Armada (Flottenschiffe, Begleiter 4 − N, Hafenmeister, Kartentisch, Expeditionen) – EINE Datenquelle `SaveData.armada` */
  readonly fleetCmd: FleetCommand;
  /** 6.0: die Geschichte in drei Akten: Folgen der Antworten, Geschenke, Kartenziele */
  readonly story: StoryCommand;
  /** 6.0: Testknöpfe des Master-Admins (Himmel, Startbildschirm, Groß-Raid, Geschichte) */
  readonly master: MasterAdmin;
  /** 6.0: Story-Tafeln neuer Kapitel, die auf ruhiges Spiel warten (nach Gespräch, Sieg, Fenster) */
  private readonly chapterCards: ChapterCard[] = [];
  /** 6.0: stilles Kapitel, dessen Name nach dem Gespräch als Plakette erscheint */
  private quietChapter: QuestDef | null = null;
  /** 6.0: Raids und Überfälle – Beute, Wahl nach dem Sieg, Kajüten-Kasse, Raid-Planer */
  readonly raidCmd: RaidCommand;
  /** Letzte Belagerung (Bilanz und Beute für „Festung erobert!“) und Wartezeit, bis das Bild aufgeht */
  private lastSiege: { end: RaidEnd; loot: PersonalLoot | null } | null = null;
  private choiceT = 2.2;
  /** Admin: 8-Spieler-Verdrängungs-Simulator (zusätzliche Spieler an Bord, 0 = aus) */
  crewSimPlayers = 0;
  /** 5.0a: Befehlsrad (G auf See halten) */
  private readonly crewWheel: CrewWheel;
  /** 5.0a-2: F1 – F5 kurz/halten/Umschalt (Logikzeit in `crewKeyT`) */
  private readonly crewKeys = new CrewKeyGate();
  private crewKeyT = 0;
  private wheelHold = 0;
  /** 4.9.8c-3: Kapitänstafel der Schadenskontrolle (Lecks, Bilge, Planken) */
  private readonly damageHud: DamageHud;
  readonly touch: TouchControls;
  readonly menus: Menus;
  readonly loop: GameLoop;
  readonly deviceInfo: DeviceInfo;
  /** Rechenzeit der PBR-Schmiede im Hauptfaden beim Start (ms; 0 = alles kam aus den Workern) */
  forgeMs = 0;
  readonly detected: Detected;
  /** Spielsitzung: steigt bei neuem Spiel, Laden und Rückkehr ins Menü – verzögerte Anzeigen alter Sitzungen verfallen */
  private session = 0;
  /** Verzögert ausführen, aber nur, wenn inzwischen kein anderes Spiel geladen oder das Menü geöffnet wurde */
  private after(fn: () => void, ms: number) {
    const s = this.session;
    setTimeout(() => { if (s === this.session && this.state.is('play', 'pause')) fn(); }, ms);
  }
  /** WebGPU im Browser verfügbar? (nur Anzeige: das Spiel rendert bewusst mit WebGL 2, siehe detectWebGpu) */
  webgpu: 'pruefe' | 'ja' | 'nein' = 'pruefe';
  assets: CharacterAssets | null = null;
  readonly overlay: CombatOverlay;
  /** Impact-Frames und Zwischensequenz der Ultimates (4.6B) */
  private impactOverlay!: AnimeImpactOverlay;

  private slot: number | null = null;
  private save: SaveData | null = null;
  private autoQuality = new AutoQuality();
  private watchdog = new PerfWatchdog();
  private autosaveTimer = 0;
  private saveFailedShown = false;
  private stage: EditorStage | null = null;
  /** 4.7D.1 / 4.9.7a: dreistufiger Einstieg (Seitenwahl → Aussehen → Klassen-Showcase) und seine Oberflächen */
  private creation: CreationFlow | null = null;
  private sideSelect: FactionSelect | null = null;
  /** 4.9.7a: Charakterwahl in der Krypta (eigene 3D-Bühne, nie Hafen-Dateien) */
  private crypt: CryptStage | null = null;
  private charSelect: CharacterSelect | null = null;
  private showcase: ClassShowcase | null = null;
  private creationSlot = 0;
  /** 4.6G: Studio-Bühne gerade sichtbar (Meldungen ausgeblendet) */
  private studioShown = false;
  private skyProbe: SkyProbe;
  private listenDir = new Vector3();
  private editor: CharacterEditor | null = null;
  private uiRoot: HTMLElement;
  /** Schwarzblende zwischen den Einstellungen des Titelbilds (liegt unter den Menüs, über der 3D-Welt) */
  private titleFade!: HTMLElement;
  /** 6.0: Überblendung der Kinoszenen (`ui/titleGhost.ts`) und ihr leiser Szenenklang */
  private titleGhost!: TitleGhost;
  private readonly titleAmb = new TitleAmbience();
  /** Bildnisse dürfen schon im Startbildschirm entstehen (zweite Vorwärm-Stufe durch) */
  private menuReady = false;
  private fadeShown = -1;
  /** 4.7A: Anzeige des Gewitter-Prologs und der Einführung (Titelkarte, Untertitel, Banner, Schwarzblende, Überspringen, Lehrtafel) */
  private prologueUi!: PrologueOverlay;
  /** 4.7A: Ablauf der privaten Einführung „Ankerglück“ (nur solange die Instanz privat ist) */
  private tutorial: TutorialFlow | null = null;
  /** „Prolog und Einführung überspringen“ wartet auf das Ende des Prologs */
  private introSkipAll = false;
  /** Erste Faji-Kunst gewählt, die Engine hat den Wechsel aber verweigert (Figur gerade getroffen): bis zu 2 s erneut versuchen */
  /** 4.7B: Stilwechsel der Engine während eines Treffers verweigert (Bodo, Klassenwahl): noch einmal versuchen */
  private styleRetry: { id: ActionStyleId; t: number } | null = null;
  /** Kino-Phase des Prologs gerade gezeigt (Klasse `pro-cine` am Dokument: Schadenszahlen und Leisten ruhen) */
  private proCineShown = false;
  private dialogUi!: DialogOverlay;
  private markers!: NpcMarkers;
  /** 4.9: Namensschilder der Gruppenmitglieder über Kopf bzw. Masttopp */
  private partyPlates!: PartyPlates;
  private questLog: QuestLog | null = null;
  private inventoryUi: InventoryScreen | null = null;
  private compass!: Compass;
  /** 4.6J: Ziel-Fenster (Target Frame) unter dem Kompass */
  private targetFrame!: TargetFrame;
  /** 4.8A: MMO-Schicht – Client, Transport (lokaler Shard oder Server) und ihre Anzeigen */
  private mmo: MmoClient | null = null;
  private mmoTransport: MmoTransport | null = null;
  private chatUi!: ChatWindow;
  private partyUi!: PartyFrames;
  private promptUi!: PartyPrompt;
  private playerMenuUi!: PlayerMenuUi;
  private inspectUi!: InspectPanel;
  private mmoUiT = 0;
  /** 4.8.1: Diplomatie an den Relay-Server melden (s bis zum nächsten Bericht) */
  private diploT = 0;
  private diploKey = '';
  private diploCheck = 0;
  /** 4.8.1: Live-Zähler für den Startbildschirm (Server- oder Lokal-Shard), läuft die ganze Seite über */
  readonly online = new OnlineStatus(serverChoice(), mmoTabId());
  /** zuletzt gemeldeter Steckbrief (Vergleich ohne neue Zeichenketten) */
  private readonly mmoKey = { level: -1, team: '', spec: '', ship: -1, gear: -1, name: '', look: -1, cos: '' };
  /** 4.8B: Beutewürfel-Fenster und laufende Nummer eigener Funde (Kennung je Würfel-Sitzung) */
  private lootUi!: LootRollWindow;
  private lootSeq = 0;
  private readonly partyRows: PartyFrameView[] = [];
  private pendingRide: { e: EnemyShip; rx: number; rz: number } | null = null;
  private shareNoteT = 0;
  /** 4.9: letzte Meldung „… feuert auf dich!“ (geteilte Gegner) */
  private entHitNoteT = -99;
  private rightDown: { x: number; y: number; t: number } | null = null;
  private sectorBanner!: SectorBanner;
  private edgeWarning!: EdgeWarning;
  private raidPanel!: RaidPanel;
  /** Besatzung eroberter Festungsinseln (Timer, Flotte, Tribut) und ihr Banner oben in der Mitte */
  occupation!: OccupationSystem;
  private occBanner!: OccupationBanner;
  /** Taktik-Banner für Großschlachten und Belagerungen in Reichweite (4.5B) */
  private warBanner!: WarBanner;
  /** 4.7E: Funkspruch-Banner der Live-Kriegs-Quests (Zone `tc`) */
  private radio!: RadioBanner;
  /** 4.7E: Live-Kriegs-Quests aus der Welt-Simulation (Zustand im Spielstand `world.warQuests`, getrennt vom Rendering) */
  readonly warQuestDir = new WarQuestDirector();
  private readonly warQuestEvents: WarQuestEvent[] = [];
  private readonly warQuestScratch: WarQuest[] = [];
  private readonly foeScratch: string[] = [];
  private warQuestT = 0;
  /** 4.7E: nach dem Gespräch mit dem Bürgermeister öffnet sich der Rat der Gesandten */
  private councilDue = false;
  private occT = 0;
  /** Letzte Anzeige-Daten der Belagerung (Ziele, Markierungen für Karte und Kompass) */
  private raidView: RaidView | null = null;
  /** Spielerkennung in Raid-Gruppen (im Mehrspielerbetrieb ersetzt sie die des Servers) */
  private localPlayerId: EntityId = mintEntityId('foot');
  /** 6.0: Kartentisch (Taste M) und das Pult, das ihn, Minikarte, Kompass und Wegpunkt mit der Welt verbindet */
  private worldMap: MapScreen | null = null;
  private desk!: MapDesk;
  /** Laufende Stärkungen (Güter), Abklingzeiten je Gut und die gemeinsame Pause der Leiste (Sekunden, nicht gespeichert) */
  private buffs: { id: string; t: number }[] = [];
  private itemCd = new Map<string, number>();
  private globalCd = 0;
  private dialogSession: DialogSession | null = null;
  private dialogNpc: DialogNpc | null = null;
  /** 6.0: wohin das Ende eines Gesprächs führt, das aus einem Fenster kam (Hafenmenü, Tresen, Kartentisch) */
  private dialogAfter: (() => void) | null = null;
  /** 6.0: Auftragsstände zu Beginn des Gesprächs (Kennung → Schritt) */
  private readonly dialogGoals = new Map<string, number>();
  private markPos = new Map<string, Vector3>();
  private quests: QuestSystem | null = null;
  /** Im laufenden Gespräch abgeschlossene Aufträge (für die Abschlusstexte) */
  private justDone: QuestDef[] | null = null;
  private mapT = 0;
  private legendT = 2;
  /** Wann eine geflohene Legende wieder auftauchen darf (Spielzeit) */
  private legendCd = new Map<string, number>();

  /** Die Inseln sind noch nicht gebaut (start() baut sie stückweise hinter dem Ladebildschirm) */
  private worldPending = false;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, deferWorld = false) {
    this.worldPending = deferWorld;
    this.uiRoot = uiRoot;
    this.online.start();
    const sys = this.saveSystem;
    this.settings = new SettingsStore(sys.store);
    this.settings.onChange(() => sys.settingsChanged());
    this.saves = new SaveManager(sys.store, GAME_VERSION, sys);
    sys.onForeign = () => { if (this.save) this.hud.toast('Dieser Charakter läuft auch in einem anderen Fenster. Es gilt, was zuletzt gespeichert wird – der andere Stand liegt in den Sicherungen.', 7); };

    // 4.94A: jede Stufe zeichnet über die Nachbearbeitung (eine Shader-Fassung) – die Kantenglättung liegt im Effekt-Puffer, nie im Bildpuffer
    this.renderer = new GameRenderer(canvas, false);
    // Grafikstufe vor dem Bau der Welt festlegen: die Texturen werden in passender Auflösung gemalt
    this.deviceInfo = gatherDeviceInfo(this.renderer.gl.getContext());
    // Verbirgt der Browser die Grafikkarte (Firefox, Brave …) oder ist sie unbekannt, misst ein kurzer Test die Leistung
    let bench: number | null = null;
    const ctx = this.renderer.gl.getContext();
    if (needsBench(this.deviceInfo) && typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext) {
      bench = benchmarkGpu(ctx);
      this.renderer.gl.resetState();
    }
    this.detected = detectTier(this.deviceInfo, bench);
    detectWebGpu().then((ok) => { this.webgpu = ok ? 'ja' : 'nein'; });
    this.renderer.mobile = this.deviceInfo.mobile;
    this.renderer.memoryGb = this.deviceInfo.memoryGb;
    // Lade-Pipeline kennt jetzt die Grafikkarte (KTX2-Formate)
    preload.init(this.renderer.gl);
    const s = this.settings.data;
    // „Automatisch“: bei jedem Start neu erkennen (so bekommen starke PCs auch neue Stufen wie Ultra)
    if (!s.quality || s.qualityAuto) this.settings.update({ quality: this.detected.tier, qualityAuto: true });
    const startTier = QUALITY_TIERS[this.settings.data.quality ?? this.detected.tier];
    const caps = this.renderer.gl.capabilities;
    setTexDetail(startTier.textureScale, Math.min(startTier.anisotropy, caps.getMaxAnisotropy()), startTier.detail, startTier.textureBoost);
    // 4.9.8c-1: Figuren-Karten auf Hoch/Mobil 1024², Ultra in voller Größe (vor dem ersten Laden einer Figur)
    setFigureTexMax(startTier.figureTexMax);
    // PBR-Schmiede (4.4A): alle Sätze stehen vor dem Bau der Welt bereit (meist schon aus den Workern), geteilt und gegen Freigabe geschützt
    this.forgeMs = forgePrewarm(forgeSizeForTier(this.settings.data.quality ?? this.detected.tier), Math.min(startTier.anisotropy, caps.getMaxAnisotropy()));
    // Alle Modell-Texturen (Figuren, Blender-Bauten) laden mit derselben Filterung wie die gemalten
    preload.setAnisotropy(Math.min(startTier.anisotropy, caps.getMaxAnisotropy()));
    // 4.9.5b: Hero-Figuren (Gesicht, Kleidung, Haar) immer mit der höchsten anisotropen Filterung der Grafikkarte – scharf auch unter flachem Winkel
    setHeroAnisotropy(caps.getMaxAnisotropy());
    this.world = new SeaWorld(deferWorld);
    this.world.env.maxTex = caps.maxTextureSize;
    this.world.warmHook = (o) => this.renderer.warmObject(o);
    // 4.7D: der Pre-Warm-Ladescreen des Prologs wartet, bis alle Programme seiner Bühnen bereitstehen
    this.world.warmAsyncHook = (o) => this.renderer.warmObjectAsync(o);
    this.world.texHook = { ready: (t) => this.renderer.textureReady(t), upload: (t) => this.renderer.uploadTexture(t), uniforms: (m) => (this.renderer.gl.properties.get(m) as { uniforms?: Record<string, { value: unknown }> }).uniforms };
    // Spiegelungen (IBL): der Himmel wird regelmäßig als vorgefilterte Umgebungskarte aufgenommen
    this.skyProbe = new SkyProbe(this.renderer.gl, this.world.env.sky.dome.material as ShaderMaterial);
    this.renderer.onQualityChange((c) => this.world.applyQuality(c));
    this.renderer.onQualityChange((_c, tier) => { document.documentElement.dataset.fx = tier === 'mobile' && this.deviceInfo.mobile ? 'lite' : 'full'; });
    this.renderer.onQualityChange((c) => {
      this.skyProbe.setInterval(c.ibl);
      toonShared.envOn.value = c.ibl > 0 ? 1 : 0;
    });
    this.useWorldView();
    this.renderer.applyQuality(this.settings.data.quality ?? this.detected.tier);

    this.input = new Input(canvas);
    this.hud = new Hud(uiRoot);
    this.damageHud = new DamageHud(this.hud.regions.tl);
    this.touch = new TouchControls(uiRoot, this.input);
    this.touch.onSeat = () => this.hud?.relayout();
    this.touch.setLayout(SEA_TOUCH);
    this.titleFade = document.createElement('div');
    this.titleFade.className = 'title-fade';
    uiRoot.appendChild(this.titleFade);
    this.titleGhost = new TitleGhost(uiRoot);
    this.prologueUi = new PrologueOverlay(uiRoot, canvas);
    this.prologueUi.onSkip = (all) => this.skipIntroClicked(all);
    this.menus = new Menus(uiRoot, this);
    this.menus.onError = () => this.hud.toast('Das hat leider nicht geklappt – bitte noch einmal versuchen.', 3);

    // Zonen des HUD: oben Mitte stapeln sich Kompass, Sektor, Besatzungsbanner und Boss-Leiste (in dieser Reihenfolge angelegt)
    const zone = this.hud.regions;
    this.compass = new Compass(zone.tc);
    const deskWorld = () => this.world;
    this.desk = new MapDesk({
      foreignPlan: (id) => this.siegePlan(id),
      get world() { return deskWorld(); },
      save: () => this.save, quests: () => this.quests, pois: () => this.mapPois(),
      target: () => this.questTarget() ?? this.warTarget(), targetName: () => (this.raidView?.goal ? this.raidView.goal.title : this.questTarget() ? this.story.goalName() ?? this.quests?.tracked()?.q.title : this.warTarget() ? 'Kriegsauftrag' : undefined),
      raidInfo: () => this.raidCmd.info(), party: () => this.partyMapMarks(), toast: (t) => { this.hud.toast(t, 3); audio.play('map'); }, persist: () => { this.persist(); },
    }, uiRoot);
    this.targetFrame = new TargetFrame(zone.tc);
    this.sectorBanner = new SectorBanner(zone.tc);
    // 6.0: neues Gewässer als Film-Titel in der Bildmitte; der Streifen oben bleibt dem Musiktitel
    this.sectorBanner.onEnter = (s) => showPlaque(s.name.replace(/^Sektor /, '').split(' · ')[0], s.epithet);
    this.edgeWarning = new EdgeWarning(zone.tc);
    this.occBanner = new OccupationBanner(zone.tc);
    this.warBanner = new WarBanner(zone.tc);
    this.warBanner.onJoin = (side) => this.joinWarSide(side);
    this.radio = new RadioBanner(zone.tc);
    this.radio.onOpen = () => this.openQuestLog('krieg');
    this.overlay = new CombatOverlay(uiRoot, zone.tc);
    this.overlay.blocks = () => this.hud.blocks();
    this.overlay.setVisible(false);
    // 4.6B: Impact-Frames und Mini-Zwischensequenz (Vollbild über dem 3D-Bild, unter dem HUD)
    this.impactOverlay = new AnimeImpactOverlay(uiRoot, canvas);
    this.dialogUi = new DialogOverlay(uiRoot);
    this.markers = new NpcMarkers(uiRoot);
    this.partyPlates = new PartyPlates(uiRoot);
    this.raidPanel = new RaidPanel(zone.ml);
    // 4.8A: Gruppenfenster (links), Einladung und Kriegsausbruch (oben Mitte), Chat (unten links), Rechtsklick-Menü und Betrachten
    this.partyUi = new PartyFrames(zone.ml);
    this.partyUi.onPick = (id) => { this.targetPlayer(id); };
    this.partyUi.onMenu = (id, x, y) => this.openPlayerMenu(id, x, y);
    this.partyUi.onHeaderMenu = (x, y) => this.openSelfMenu(x, y);
    this.promptUi = new PartyPrompt(zone.tc);
    this.promptUi.onAccept = () => this.mmo?.accept();
    this.promptUi.onDecline = () => this.mmo?.decline();
    this.chatUi = new ChatWindow(zone.ml, {
      onSubmit: (line) => this.mmo?.submit(line),
      onName: (id, name, x, y, menu) => { if (menu) this.openPlayerMenu(id, x, y); else this.chatUi.open(`/w ${name} `); },
      canOpen: () => !!this.mmo && this.state.is('play') && !this.menus.visible && !this.dialogUi.isOpen,
      busyKey: () => !!this.world.contextLabel,
      quickReply: () => (this.mmo?.canQuickReply() ? this.mmo.lastWhisper?.name ?? '' : ''),
      channel: () => { const st = this.mmo?.sticky ?? { ch: 'sagen' as const }; return { text: stickyLabel(st), color: CHAT_DEF[st.ch].color }; },
      onOpenChange: (open) => { if (open) this.input.releaseAll(); },
    });
    this.chatUi.setVisible(false);
    // 4.8B: Beutewürfel (rechts unter Karte und Auftrag, endet über den unteren Leisten; am Handy einklappbar)
    this.lootUi = new LootRollWindow(zone.tr, (id, choice) => this.mmo?.roll(id, choice), (it) => this.describeLoot(it), () => this.hud.obstacles('.loot-rolls, .hud-notice, .nt-plaque'));
    this.hud.onLayout = () => { this.lootUi.fit(); this.chatUi.refit(); };
    this.playerMenuUi = new PlayerMenuUi(uiRoot);
    this.inspectUi = new InspectPanel(uiRoot);
    // Rechtsklick auf die Spielwelt (ohne Ziehen: Ziehen mit gedrückter rechter Taste dreht die Kamera) und auf das Zielfenster
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 2) this.rightDown = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    addEventListener('pointerup', (e) => {
      const d = this.rightDown;
      if (e.button !== 2 || !d) return;
      this.rightDown = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 6 && performance.now() - d.t < 450) this.rightClickWorld(e.clientX, e.clientY);
    });
    this.targetFrame.el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.targetFrameMenu(e.clientX, e.clientY); });
    {
      let press = 0;
      this.targetFrame.el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') return; const x = e.clientX, y = e.clientY; press = window.setTimeout(() => this.targetFrameMenu(x, y), 450); });
      const stop = () => window.clearTimeout(press);
      this.targetFrame.el.addEventListener('pointerup', stop);
      this.targetFrame.el.addEventListener('pointercancel', stop);
    }
    this.occupation = new OccupationSystem({
      save: () => this.save,
      world: this.world,
      toast: (t, secs) => this.hud.toast(t, secs),
      banner: (t, sub) => this.overlay.showBanner(t, sub),
      fame: (n) => this.grantXp(0, n),
      persist: () => this.persist(),
      cue: (k) => { audio.play(k); if (k === 'horn') audio.director?.sting('alarm'); },
      tributeK: () => 1 + this.capFx().tribute,
    });
    this.raidCmd = new RaidCommand({
      save: () => this.save, world: this.world, occupation: this.occupation,
      boarding: () => this.capFx().boarding,
      party: () => this.raidParty(),
      friendly: (f) => f === this.teamId() || !!this.world.naval?.allyPowers.has(f) || isPeaceful(this.save?.progress.standing?.[f] ?? 0),
      xp: (n) => this.grantXp(n, Math.round(n * 0.08)),
      wood: (n) => (this.save ? n - (applySalvage(this.eco(), [{ good: 'hartholz', units: n }], this.save.ship.tier).taken[0]?.units ?? 0) : n),
      gear: (r, src) => this.grantSocketGear(r, src, -1),
      toast: (t, d) => this.hud.toast(t, d ?? 3),
      persistNow: () => this.persistNow(),
      showOutpost: (p) => {
        audio.play('win'); audio.director?.sting('conquest');
        this.after(() => { if (this.state.is('play')) { this.state.set('pause'); this.menus.showOutpost(p, () => this.resume()); } else this.hud.toast(`${p.entry.name} ist genommen: +${fmtInt(p.spoils.gold)} Gold.`, 4); }, 1400);
      },
    });
    this.world.raidHooks = this.raidCmd.hooks();
    // 6.0: die Geschichte in drei Akten
    this.story = new StoryCommand({
      save: () => this.save, quests: () => this.quests, world: this.world,
      open: () => !!this.save && !isPrivate(this.save.progress.instance ?? legacyInstance()) && !this.world.raid,
      raidInfo: () => this.raidCmd.info(),
      giveSocket: (id) => { const p = SOCKET_BY_ID[id]; if (p) this.giveSockets([p], -1); },
      xp: (n, fame) => this.grantXp(n, fame),
      standing: (id, d) => this.shiftStanding(id, d),
      fleetChanged: () => { this.syncFleet(); this.persist(); },
      event: (e, only) => this.questEvent(e, only),
      startNext: (q) => this.startAutoChapters(q),
      rewardText: (q) => this.rewardText(q),
      war: (kind) => {
        if (kind === 'flagship') return this.nearestFlagship();
        const q = kind === 'war' ? this.trackedWarQuest() ?? this.nearestWarQuest(null) : this.nearestWarQuest(['invasion', 'gegenangriff']);
        return q ? { x: q.x, z: q.z } : null;
      },
      persist: () => this.persist(),
    });
    // 6.0: Testknöpfe des Master-Admins
    this.master = new MasterAdmin({
      save: () => this.save, world: this.world, quests: () => this.quests,
      busy: () => (!this.save ? 'Kein Spielstand.' : this.world.prologueRunning ? 'Im Vorspiel führt die Geschichte Regie.'
        : isPrivate(this.save.progress.instance ?? legacyInstance()) ? 'Erst nach der Einführung in Ankerglück.' : this.world.isBoarding ? 'Erst das Entern beenden.' : ''),
      beginRaid: (def) => this.beginRaid(def, 0),
      play: () => { this.menus.hide(); this.resume(); },
      goal: () => this.story.goal(), storyState: () => this.story.state(),
      storyMoved: () => { const late = this.story.loaded(); this.startAutoChapters(); this.refreshDigs(); return late; },
      title: (i) => { this.quitToMenu(); this.playTitleScene(i); },
      persist: () => this.persist(),
    });
    this.world.storyWaits = (who) => this.story.waiting(who);
    this.world.onStoryTalk = (who) => this.talkStory(who);
    this.world.onMessage = (m) => this.hud.toast(m);
    this.world.onModeChange = (m) => this.onModeChange(m);
    this.world.onFleetLost = (id) => this.fleetCmd.onLost(id);
    this.world.onFleetKill = (id) => this.fleetCmd.onKill(id);
    this.world.onKill = (e) => this.onKill(e);
    this.world.onGold = (n) => { if (this.save) this.save.player.gold += Math.round(n * this.goldMult()); };
    this.world.standingOf = (id) => this.save?.progress.standing?.[id] ?? 0;
    this.world.bountyOf = (id) => this.save?.progress.reputation?.bounty[id] ?? 0;
    this.world.onBattleStart = (m, where) => this.battleStarted(m, where);
    this.world.onBattleEnd = (r) => this.battleEnded(r);
    this.world.onSeaNews = (n) => this.seaNews(n);
    // 6.0: „Die Leuchtende See“ – Titel-Plakette und Bordbuch-Zeile
    this.world.onBiolum = (n) => {
      if (!this.state.is('play')) return;
      if (n.kind === 'start') { showPlaque(n.name, n.sub, { dur: 5, force: n.forced }); this.hud.toast('Das Meer beginnt zu leuchten. Jede Welle, jeder Schlag des Ruders zieht Licht hinter sich her.', 6); }
      else this.hud.toast('Das Leuchten im Wasser verlischt.', 4);
    };
    this.world.onHuntAmbush = (ev, hunters) => {
      audio.play('horn');
      this.overlay.showBanner('Hinterhalt!', `${hunters} Schatzjäger auf ${ev.islandName} – vertreibe sie, dann birg die Truhe`);
    };
    this.world.onWarNews = (n) => this.warNews(n);
    this.world.onRaidRequest = (def) => this.openRaidRequest(def);
    this.world.onRaidView = (v) => { this.raidView = v; this.raidPanel.update(v); };
    this.world.onRaidEnd = (info) => this.raidEnded(info);
    this.world.onShipSunk = (e) => {
      if (!this.save || e.captured) return;
      const p = this.save.player;
      // 4.9: geteilte Gegner verteilt der Shard selbst (Abschuss mit Gutschrift an alle Beteiligten): dann kein zusätzlicher Gruppenfortschritt
      if (!e.companion) { this.save.progress.stats.sunk++; this.questEvent({ type: 'sink' }); if (!e.shared?.id) this.mmo?.share('sink', e.role, 1, e.ship.x, e.ship.z); }
      // Ansehen: die Marine merkt sich versenkte Schiffe, Kurogane-Schwarzsegler zu versenken gefällt ihr
      if (!e.companion && e.power === 'marine') this.shiftStanding('marine', STANDING_EVENTS.marineShipSunk);
      else if (!e.companion && e.power === 'kurogane') this.shiftStanding('marine', STANDING_EVENTS.kuroganeShipSunk);
      // Schiffe der anderen Mächte: außerhalb einer Seeschlacht kostet jedes versenkte Schiff Ansehen; Kopfgeldjäger zu versenken senkt das Kopfgeld
      if (!e.companion && e.power && !e.battle) {
        if (e.hunter) this.payBountyDown(e.power, 120);
        else if (e.power !== 'marine') this.shiftStanding(e.power, REP.sinkOutside);
      }
      if (!e.companion) { this.salvageShip(e, false); this.crewCmd.victory(); this.crewLoot(e.level, e.role === 'legende' || !!e.legendId); }
      if (e.ghost && !e.companion) this.questEvent({ type: 'ghost' });
      if (e.legendId) { this.defeatLegend(e.legendId, false); return; }
      if (e.ghost && Math.random() < 0.4) this.dropTrinket('selten', 0.15);
      // Seegefechte sind seltener geworden – dafür zählt jedes einzelne mehr
      else if ((e.role === 'jaeger' || e.role === 'patrouille') && Math.random() < 0.1 + e.level * 0.005) this.dropTrinket('gewoehnlich', e.level * 0.01);
      const mult = e.role === 'legende' ? 6 : e.role === 'haendler' ? 1.6 : e.ghost ? 4 : e.role === 'jaeger' ? 3.2 : 2.8;
      this.grantXp(Math.round((25 + e.level * 10) * mult), e.role === 'legende' ? 250 : e.role === 'haendler' ? (p.faction === 'pirat' ? 6 : -6) : 14 + e.level);
      if (e.role === 'legende') audio.play('win');
      this.overlay.showBanner(e.role === 'legende' ? `${e.name} besiegt!` : 'Schiff versenkt!', e.role === 'haendler' ? 'Ein Handelsschiff' : '');
    };
    this.world.onLoot = (gold, shard) => {
      if (!this.save) return;
      this.save.player.gold += Math.round(gold * this.goldMult(true));
      if (shard) { this.grantTalentBonus(1); this.hud.toast('Faji-Splitter: +1 Talentpunkt!', 3); }
    };
    this.world.onBoardWon = (e) => {
      if (!this.save) return;
      const p = this.save.player;
      this.save.progress.stats.boarded++;
      if (e.power === 'marine') this.shiftStanding('marine', STANDING_EVENTS.marineShipBoarded);
      else if (e.power && !e.battle && !e.hunter) this.shiftStanding(e.power, REP.boardOutside);
      // ein geenterter Kopfgeldjäger zählt wie ein versenkter: das Kopfgeld sinkt
      if (e.hunter && e.power) this.payBountyDown(e.power, 120);
      this.questEvent({ type: 'board' });
      if (e.ghost && !e.companion) this.questEvent({ type: 'ghost' });
      // 5.0a-3: Prise und Enterkampf sammelt der Bericht der Kaper-Übersicht „Schiff geentert!“ (statt einzelner Meldungen)
      if (!e.companion) {
        const rep = emptyBoardReport(e.name);
        const sv = this.salvageShip(e, true, true);
        if (sv) { splitGoods(sv.taken.map((d) => ({ good: d.good, name: GOOD_BY_ID[d.good].n, units: d.units })), rep); rep.lostUnits = sv.lost; }
        this.crewCmd.victory();
        const tr = this.crewLoot(e.level, e.role === 'legende' || !!e.legendId, true);
        if (tr) rep.trinkets.push({ name: tr.name, rarity: tr.rarity, slot: tr.slot });
        this.boardPrize(e, rep);
        // 6.0: Socket-Ausrüstung aus der Kapitänskajüte (Legenden und Kriegsschiffe öfter als Händler)
        this.socketDrop('entern', 4200, e.role === 'legende' || !!e.legendId ? 4 : e.role === 'haendler' ? 0.6 : 1);
        this.openBoarding(rep, 1400);
      }
      // Legenden: genau ein Sieg (früher zählte Entern zusätzlich als „versenkt“ – und damit als Revanche)
      if (e.legendId) { this.defeatLegend(e.legendId, true); return; }
      if (e.ghost && Math.random() < 0.5) this.dropTrinket('selten', 0.2);
      // Entern ist riskanter als Versenken – und lohnt sich darum etwas mehr
      const mult = e.role === 'haendler' ? 2 : e.ghost ? 4.5 : 3.4;
      this.grantXp(Math.round((25 + e.level * 10) * mult) + 40, e.role === 'haendler' ? (p.faction === 'pirat' ? 8 : -6) : 24 + e.level);
    };
    this.world.onTalk = (npc) => this.talkTo(npc);
    this.world.onHarbor = (def) => this.openHarbor(def);
    this.world.onEnterRegion = (r) => this.enterRegion(r);
    this.world.onFish = (caught) => this.fishResult(caught);
    this.world.onOpenSkills = () => this.openSkills();
    this.world.onDiscover = (id) => {
      const s = this.save;
      if (!s) return;
      const list = (s.progress.flags.disc as string[] | undefined) ?? [];
      if (list.includes(id)) return;
      s.progress.flags.disc = [...list, id];
      const def = this.world.islandDefs.find((i) => i.id === id);
      if (def && this.state.is('play')) showPlaque(def.name, 'Neue Insel entdeckt');
    };
    this.world.onSeaBossDown = () => {
      if (!this.save) return;
      audio.play('win');
      this.save.progress.flags.tiefenschlund = true;
      const g = Math.round(5000 * this.goldMult(true));
      this.save.player.gold += g;
      this.after(() => this.overlay.showCutin('Der Tiefenschlund fällt!', '#9FE8FF'), 300);
      this.overlay.showBanner('Der Tiefenschlund ist besiegt!', `+${g.toLocaleString('de-DE')} Gold · Der Weg zur Schlundkrone ist frei`);
      this.grantXp(3000, 500);
      this.dropTrinket('legendaer', 0, 'siegelsplitter');
      this.questEvent({ type: 'slay', target: 'tiefenschlund' });
    };
    this.world.onEnterIsland = (def) => this.enterIsland(def);
    this.world.onIslandCleared = (id) => this.islandCleared(id);
    this.world.onLootDrop = (d) => this.onLootPickup(d);
    this.world.questWantsClear = (id) => !!this.save?.progress.quests.some((p) => { const st = QUEST_BY_ID[p.id]?.steps[p.step]; return st?.type === 'clear' && st.island === id; });
    this.world.onCrystal = (id) => this.awakenCrystal(id);
    this.world.onVillage = (id) => this.villageGift(id);
    this.world.onMegaVictory = (id, name, level, commander) => this.megaVictory(id, name, level, commander);
    this.world.onKaiserVictory = (id, first) => this.kaiserVictory(id, first);
    this.world.groupSize = () => this.partyPresent();
    this.world.onRescue = () => {
      if (!this.save) return;
      this.save.progress.stats.rescued++;
      const gold = 40 + this.save.player.level * 6;
      this.save.player.gold += gold;
      audio.play('bell');
      this.overlay.showBanner('Schiffbrüchige gerettet!', `Zum Dank: ${gold} Gold`);
      this.grantXp(30, 12);
      this.questEvent({ type: 'rescue' });
    };
    this.world.onBottle = () => this.findBottle();
    // 4.6B: Glas-Risse (Iaijutsu), Meisterschaft der Faji-Künste, Fortschritt zur nächsten Form
    this.world.onCracks = (n) => this.impactOverlay.cracks(n);
    this.world.onFajiMastery = (style, pts) => this.gainMastery(style, pts);
    this.world.formFracOf = (st) => { const f = this.save?.player.faji; return f && isFajiArt(st) ? formProgress(f.mastery[st] ?? 0) : 0; };
    this.world.onDig = (id) => this.dig(id);
    this.hud.onMap = () => this.openWorldMap();
    this.world.onPlayerDown = () => {
      audio.play('ko');
      this.overlay.showBanner('K.O.', 'Du wirst in Sicherheit gebracht …');
      if (this.save) {
        const lost = Math.floor(this.save.player.gold * 0.1);
        this.save.player.gold -= lost;
        if (lost > 0) this.after(() => this.hud.toast(`${lost} Gold gingen verloren.`, 3), 3500);
      }
    };
    audio.attachUnlock();
    // Regler über die Audio-Schnittstelle (3.0-Menü, HUD) landen in den Geräteeinstellungen; umgekehrt setzt applySettings sie
    audio.onPrefsChange((p) => this.settings.update({ volume: { master: p.masterVolume, music: p.musicVolume, sfx: p.sfxVolume, ambient: p.ambienceVolume, voice: p.voiceVolume }, muted: p.muted, muteWhenUnfocused: p.muteWhenUnfocused }));
    audio.onTrackChange((n) => this.sectorBanner.setTrack(n?.title ?? null, n?.category === 'region' || n?.category === 'harbor'));
    this.world.ammoOk = (id) => this.eco().ammo.includes(id);
    this.world.ammoLockText = (id) => { const v = this.ammoView(id); return v.gate || `${AMMO[id].n} ist noch nicht freigeschaltet: beim Munitionsmeister in der Werft (${v.price} Gold).`; };
    this.hud.onAmmo = (id) => this.world.selectAmmo(id);
    this.hud.onFleetOrder = (o) => this.setFleetStance(o);
    this.hud.onFleetFormation = () => this.wheelPick('f:formation');
    this.crewCmd = new CrewCommand({
      roster: () => this.save?.roster ?? null,
      tier: () => this.save?.ship.tier ?? 0,
      playersAboard: () => 1 + Math.max(this.crewSimPlayers, this.world.crewRiders()),
      troopPrice: () => this.capFx().troopPrice ?? 0,
      priceK: () => this.crewK(),
      gold: () => this.save?.player.gold ?? 0,
      spendGold: (n) => { const p = this.save?.player; if (!p || p.gold < n) return false; p.gold -= n; return true; },
      now: () => this.save?.meta.playTime ?? 0,
      dormant: () => !this.save || isPrivate(this.save.progress.instance ?? legacyInstance()),
      ship: () => this.world.ship,
      toast: (t, d) => this.hud.toast(t, d ?? 3),
    });
    this.world.attachCrew(this.crewCmd);
    this.fleetCmd = new FleetCommand({
      armada: () => (this.save ? this.armada() : null),
      roster: () => this.save?.roster ?? null,
      flag: () => {
        const s = this.save;
        if (!s) return null;
        const sh = this.world.ship;
        return { tier: s.ship.tier, evo: { ...evolutionOf(s.ship, s.ship.tier) }, hull: sh.maxHull > 0 ? Math.max(0.05, sh.hull / sh.maxHull) : s.ship.hull };
      },
      setFlag: (f) => this.takeFlagship(f.tier, f.evo, f.hull),
      look: () => ({ ...(this.save?.ship.look ?? this.world.ship.look) }),
      gold: () => this.save?.player.gold ?? 0,
      spendGold: (n) => { const p = this.save?.player; if (!p || p.gold < n) return false; p.gold -= n; return true; },
      addGold: (n) => { if (this.save) this.save.player.gold += Math.max(0, Math.round(n)); },
      cargo: (g) => (this.save ? this.eco().cargo[g as GoodId]?.n ?? 0 : 0),
      takeCargo: (g, n) => !!this.save && takeCargo(this.eco(), g as GoodId, n),
      addGoods: (list) => { if (this.save) applySalvage(this.eco(), list.map((x) => ({ good: x.id as GoodId, units: x.n })), this.save.ship.tier); },
      yardK: () => this.yardK(),
      hireK: () => this.crewK() * (1 - (this.capFx().troopPrice ?? 0)),
      gate: (cls, evo, branch) => this.evoGateFor(cls, evo, branch),
      naval: () => this.world.naval ?? null,
      partyShips: () => (this.world.mode === 'sail' ? Math.max(0, this.partyPresent() - 1 - this.world.crewRiders()) : 0),
      now: () => this.save?.meta.playTime ?? 0,
      wallNow: () => Date.now(),
      dormant: () => !this.save || isPrivate(this.save.progress.instance ?? legacyInstance()),
      renewAll: () => this.crewCmd.renewAll(),
      // 6.0: Tiefsee-Beute – die Expedition würfelt nur die Güten, das Stück kommt aus der gemeinsamen Drop-Tabelle
      grantGear: (rarities) => this.grantSocketGear(rarities, 'tiefsee', -1),
      toast: (t, d) => this.hud.toast(t, d ?? 3),
      persist: () => this.persist(),
    });
    this.world.crewSalvoK = () => this.crewCmd.salvoK() * this.story.cannonK;
    this.world.crewArchetype = () => { const sl = this.save?.player.cls?.slots[0]; return (sl?.spec && SPEC_ARCHETYPE[sl.spec]) || (sl ? CLASS_ARCHETYPE[sl.base] : null) || 'inferno'; };
    this.world.crewLevel = () => this.save?.player.level ?? 1;
    this.hud.onCrewOpen = () => this.openCrewTable('stab');
    this.hud.onCrewStation = (st, action) => this.crewStation(st, action);
    this.crewWheel = new CrewWheel(this.hud.root);
    this.crewWheel.onPick = (o) => { this.crewWheel.close(); this.world.camFreeze = false; this.wheelHold = 0; this.wheelPick(o); };
    // 5.0a: [E] am Kartentisch der Kajüte – die Kamera beugt sich über den Tisch, dann öffnet er sich
    this.world.onCrewTable = () => this.openCrewTable('stab', true);
    // 6.0: [E] am Spiegel der Kajüte – Kleiderschrank und Aussehen
    this.world.onMirror = () => this.openMirror();
    // 5.0b: [E] am Tresen des Hafenmeisters (die Kamera richtet sich erst auf den Stand)
    this.world.onHarborMaster = () => this.openHarborMaster('buy');
    this.hud.onPause = () => this.pause();
    this.hud.onFaji = () => this.openSkills();
    this.hud.onOptions = () => { if (this.state.is('play')) { this.pause(); this.menus.showSettings(() => this.menus.showPause()); } };
    this.hud.onContext = (down) => this.input.setVirtual('interact', down);
    this.applySettings();
    this.settings.onChange(() => this.applySettings());
    this.input.onDeviceChange(() => {
      this.updateTouchVisibility();
      if (this.state.is('play')) this.hud.hint(this.controlsHint(), 8);
    });

    this.state.onChange((next) => {
      this.input.gameplayActive = next === 'play';
      this.hud.setVisible(next === 'play');
      // 4.6G.2: im Charakter-Editor keine Welt-, Handels- oder Ereignismeldungen über der Bühne
      this.hud.setQuiet(next === 'editor');
      this.hud.holdInMenus = next !== 'menu' && next !== 'editor';
      this.overlay.setVisible(next === 'play' || next === 'pause');
      this.updateTouchVisibility();
      if (next !== 'play') this.input.releaseAll();
      // 3B-Abschluss: die Meshy-Waffe der Spielfigur erst im Spiel (im Menü kostete sie ein Programm)
      else armPlayerHeroWeapon();
    });

    // 4.9.8a: Zeiger über Knöpfen der Menüs (nur Maus): leiser Hover-Klick, einmal je Knopf (die Bank drosselt zusätzlich)
    this.uiRoot.addEventListener('pointerover', (e) => {
      if (e.pointerType !== 'mouse' || this.state.is('play')) return;
      const b = (e.target as Element | null)?.closest?.('button, [data-a]') ?? null;
      if (b !== this.hoverEl) { this.hoverEl = b; if (b) audio.play('hover', 0.7); }
    });
    document.addEventListener('visibilitychange', () => {
      audio.setFocused(!document.hidden);
      if (document.hidden) {
        if (this.state.is('play')) this.pause();
        else this.persist();
        // im Hintergrund darf der Browser die Seite jederzeit beenden: die Datenbank jetzt nachziehen
        void this.saveSystem.flush();
      } else { this.loop.resetClock(); this.sceneChanged(4); }
    });
    addEventListener('pagehide', () => this.persistNow());

    this.renderer.gl.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.hud.toast('Grafik wurde vom Gerät zurückgesetzt – einen Moment …', 4);
    });

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: (alpha, frameDt) => this.render(alpha, frameDt),
    });
  }

  /**
   * Hinter dem Ladebildschirm: Inseln und Städte, Figuren und Shader in kleinen Stücken vorbereiten. Der Plan (Gewichte) steht in
   * main.ts. Der Browser bekommt nach jedem Stück Luft (core/yield.ts): Balken bewegt sich, die Seite hängt nicht.
   */
  async start(loading: LoadingScreen = new LoadingScreen()) {
    if (!preload.hasPlan) {
      preload.plan(0.23, { world: 0.3, prepare: 0.1, shaders: 0.37 });
      preload.onProgress((p, phase) => loading.set(p, phase));
    }
    try {
      if (this.worldPending) {
        preload.setPhase('Inseln und Städte werden aufgebaut …');
        await runSteps(this.world.buildSteps(), (p) => preload.step('world', p));
        this.worldPending = false;
      }
      preload.step('world', 1);
      // Titelbild: das Prachtschiff segelt durch Abendgold, Sturm und Mondnacht (Zeit und Wetter gehören der Regie, bis das Spiel beginnt)
      this.world.titleMood();
      // 4.9.5: vor dem Hauptmenü nur die Hero-Skelette (aus den Daten, 0 Bytes) – Körper, Kleidung, Animationen und Waffen lädt `assets.load()` danach
      this.assets = CharacterAssets.shell();
      this.assets.onLoaded = () => this.heroAssetsArrived();
      preload.completeFiles();
      preload.step('prepare', 0.02, 'Figuren werden vorbereitet …');
      await tick();
      // 4.9.6b: Titel-/Hafen-Figur ist die Standardfigur (saubere Frisur ohne Kopfbedeckung) statt einer Zufallsfigur mit Kopftuch
      await runSteps(this.world.setCharactersSteps(this.assets, harborStandardLook(), 'saebel', this.overlay), (p) => preload.step('prepare', p));
      preload.step('prepare', 1);
      // Shader vorkompilieren, damit Gegner, Treffer und Fähigkeiten beim ersten Mal nicht ruckeln
      preload.setPhase('Effekte werden vorbereitet …');
      await this.world.warmup(this.renderer.gl, () => this.render(1, 1 / 60), (k) => preload.step('shaders', k), (on) => loading.setBlocking(on), (only) => this.renderer.precompile(this.world.scene, this.world.camera, only), () => {
        // zweimal: das erste Bild stellt die Kamera, das zweite die Detailstufen danach (Nah-Modell des Schiffs)
        this.renderer.mute = true;
        try { this.render(1, 1 / 60); this.render(1, 1 / 60); } finally { this.renderer.mute = false; }
      });
    } catch (e) {
      console.error(e);
      this.hud.toast('Figuren konnten nicht geladen werden – prüfe die Verbindung.', 5);
    }
    // Streaming (4.3B): Shader einer neu gebauten Insel parallel vorübersetzen, der Tausch wartet darauf. Erst ab hier (6.0): die Inseln des Starts
    // übersetzten sonst schon beim Aufbau Programme, die das Startbild gar nicht zeigt (Wildgras)
    this.world.warmIsland = (o) => this.renderer.warmObjectAsync(o);
    // 6.0 – Kaltstart: was das Startbild nicht zeigt, übersetzt die Grafikkarte ab jetzt neben dem Menü (Auftrag, solange noch alle Inseln stehen)
    const rest = this.world.warmupRest(() => this.renderer.precompile(this.world.scene, this.world.camera)).catch((e) => { console.error(e); });
    // Alle Inseln standen bis hierher ganz da (damit alle Shader übersetzt sind): jetzt streamt der WorldStreamer, nur die Inseln in der Nähe behalten ihre Netze
    this.world.settleStreaming();
    this.world.holdFigures(true);
    // Die Spielschleife erst jetzt starten: hinter dem deckenden Ladebildschirm kostete jedes Bild nur Zeit
    this.loop.start();
    await loading.finish();
    this.state.set('menu');
    this.menus.showMain();
    // 4.93-Audio: erst jetzt darf die Audio-Bank Dateien laden (Manifest in Leerlaufzeit); die häufigsten Klänge entschlüsselt sie, sobald die
    // zweite Vorwärm-Stufe durch ist – vor dem Hauptmenü kein einziger Audio-Download
    audio.bank.arm();
    // 4.9.7a: Cinematic-Trailer beim allerersten Start (Merker im Browser) bzw. zur Prüfung mit ?testIntro=1 – solange keine Datei
    // freigegeben ist (`INTRO_TRAILER_CONFIG.enabled`), passiert nichts (kein Video-Element, keine Anfrage)
    if (introAutoplay(INTRO_TRAILER_CONFIG, introSeen(), introTestMode())) this.menus.showTrailer(true);
    // Zweite Vorwärm-Stufe im Hintergrund (4.4B): Gegner, Rüstungssets, Schiffsklassen und Effekte übersetzt die Grafikkarte, während das
    // Menü schon bedienbar ist (früher stand dafür der Ladebildschirm rund 4 s länger). Ein Spielstart wartet darauf (`awaitWarm`).
    // 4.9.5: Figuren-Dateien (Animationen, Waffen, Körper, Starter-Kleidung) erst jetzt; die Vorwärm-Stufe braucht sie (angezogene Figuren)
    const chars = this.assets ? this.assets.load().catch((e) => { console.error(e); this.hud.toast('Figuren konnten nicht geladen werden – prüfe die Verbindung.', 5); }) : Promise.resolve();
    this.warmExtras = chars.then(() => this.world.warmupExtras(this.renderer.gl, () => this.renderer.precompile(this.world.scene, this.world.camera))).catch((e) => { console.error(e); }).then(() => rest);
    // 4.9.8a: im Hauptmenü nur die Oberflächen-Klicks – Insel-, Wetter- und Kampfklang erst nach „Welt betreten“ (`worldAudio`)
    void this.warmExtras.then(() => this.world.holdFigures(false));
    void this.warmExtras?.then(() => audio.bank.prefetch(MENU_PRELOAD));
    // 4.9.5b, Block B: Meshy-Waffen der Figuren (Spielfigur, Editor, Mitspieler) laden erst ab hier auf Abruf
    void this.warmExtras?.then(() => armHeroWeapons());
    // 4.94A: prozedurale 2K-Geländekarten (nur „Kino Ultra“) erst nach Hauptmenü UND Vorwärmen – im Hintergrund, 0 Bytes Download
    void this.warmExtras?.then(() => this.world.armTerrain2k());
    // 6.0: danach die Kulissen der übrigen Kinoszenen, eine nach der anderen; der Spielstart findet sie fertig vor
    void this.warmExtras?.then(() => this.prepareTitleScenes());
    // 4.9.7a: Kino-Effekt-Netze und Raid-Boss-Modelle laden erst im Welt-Ladebildschirm nach „Welt betreten“ bzw. „Segel setzen“
    // (`enterWorld` → `awaitWarm`)
  }

  /**
   * 6.0: Kulissen der Kinoszenen im Hintergrund des Startbildschirms bauen (`world/titleStage.ts`: Delfine, Crew, Schiffe, Ankerglück, Festungsinsel).
   * Szene 1 läuft längst; jede weitere kommt in den Reigen, sobald ihre Kulissen stehen. Ankerglück und das Insel-Kit braucht der Spielstart ohnehin.
   */
  private prepareTitleScenes() {
    this.menuReady = true;
    this.world.title.onStrike = (d) => this.titleAmb.thunder(d);
    this.world.titleStage.arm();
  }

  /** 6.0: Szene des Startbildschirms zeigen (0 … 6; Szenen-Wechsler, Admin). Sie beginnt, sobald ihre Kulissen stehen. false = nicht im Startbildschirm */
  playTitleScene(index: number): boolean { return this.state.is('menu') && this.world.title.choose(index); }
  /** Szenen des Startbildschirms wieder von selbst wechseln lassen */
  resumeTitleScenes() { this.world.title.resume(); }
  /** 6.0: das eben entwickelte Gesicht des eigenen Kapitäns klein merken („Weiter“ im Hauptmenü zeigt es beim nächsten Start sofort) */
  private rememberFace(key: string, c: HTMLCanvasElement) {
    const m = /^(me|stand:(\d+))#(\w+)$/.exec(key), slot = !m ? null : m[2] ? Number(m[2]) : this.slotPlaying;
    if (!m || slot === null) return;
    const name = m[2] && this.slotPlaying !== slot ? this.saves.load(slot).data?.player.name : this.save?.player.name;
    if (!name || faceMemo.has(memoWho(slot, name), m[3])) return;
    const url = shrinkFace(c);
    if (url) faceMemo.put(memoWho(slot, name), m[3], url);
  }

  /** Fortsetzen-Vorschau: der Kapitän des Stands mit angelegter Ausrüstung, sein Schiff, der letzte Ort und die Spielzeit */
  continuePreview(d: SaveData): { look: CharacterLook; ship: string; place: string; time: string } {
    return { look: this.displayLook(d), ship: SHIP_CLASSES[d.ship.tier]?.n ?? SHIP_CLASSES[0].n, place: this.placeName(d.world.boat), time: formatPlayTime(d.meta.playTime) };
  }
  /** Regie des Startbildschirms (Szenen-Wechsler) */
  get titleShow(): TitleDirector { return this.world.title; }

  /** 4.9.5: Körper, Kleidung, Animationen und Waffen sind da – wartende Figuren anziehen und ihre Waffen gegen die Modelle tauschen */
  private heroAssetsArrived() {
    Character.heroArrived();
  }

  /** Läuft die zweite Vorwärm-Stufe noch? (null = fertig) */
  private warmExtras: Promise<void> | null = null;
  /** 6.0: Atelier der gerenderten Bildnisse (`ui/portraitRenderer.ts`) */
  private atelier: PortraitStudio | null = null;
  /** Stand des Aussehens, zu dem das Gesicht im HUD-Medaillon gehört */
  private faceV = -1;

  /**
   * Vor dem Spielstart (hinter dem Welt-Ladebildschirm): zweite Vorwärm-Stufe, dann Kino-Effekte und Raid-Bosse, dann der Hafen-Umbau von
   * Ankerglück (4.9.7a: erst hier, nie im Hauptmenü). `step` meldet den laufenden Abschnitt an den Ladebildschirm.
   */
  private async awaitWarm(step: (s: WorldLoadStep) => void = () => {}) {
    const p = this.warmExtras;
    this.world.titleStage.rush();
    step('warm');
    if (p) {
      await p;
      this.warmExtras = null;
    }
    step('deferred');
    await this.world.streamDeferred();
    step('harbor');
    await this.world.harborReady();
    // 4.9.6c-2: erst beim Spielstart tragen die Weltfiguren echtes PBR (Menü und Editor bleiben ohne PBR-Figuren-Programme). Beim neuen Spiel
    // sind die Programme schon im Klassen-Showcase übersetzt (`prewarmHeroPbr`); beim Weiterspielen wartet das Spiel nie darauf: die Figuren
    // tragen bis dahin den Toon-Look und ziehen sich um, sobald das Übersetzen im Hintergrund fertig ist (kalt rund 3 s je Programm)
    const hw = this.prewarmHeroPbr();
    let ready = false;
    void hw.then(() => { ready = true; });
    await new Promise((r) => setTimeout(r, 0));
    if (ready) Character.setWorldPbr(true);
    else void hw.then(() => Character.setWorldPbr(true));
  }

  /**
   * 4.9.6c-2: PBR-Programme der Weltfiguren im Hintergrund übersetzen (einmal je Seite) – startet im Klassen-Showcase, spätestens beim Spielstart
   */
  prewarmHeroPbr(): Promise<void> {
    return (this.heroPbrWarm ??= this.world.warmupHeroWorld(this.renderer.gl, (o) => this.renderer.warmObjectAsync(o)).catch((e) => { console.error(e); }));
  }
  private heroPbrWarm: Promise<void> | null = null;

  private useWorldView() {
    this.renderer.setView(this.world.scene, this.world.camera);
    // 4.94A: nur die Seewelt hat ein Meer – dort (und nur auf „Kino Ultra“) läuft die Planar-Spiegelung
    this.renderer.setPlanarScene(this.world.scene, 0);
    this.renderer.planarGate = () => this.world.shadowsReady;
    this.renderer.setEffectSources(this.world.env.sunMesh, this.world.focus);
  }

  // ---------- Schleife ----------

  private update(dt: number) {
    // Figuren: letzter Logikstand wird Ausgangspunkt für das weiche Gleiten bis zum nächsten Schritt
    Character.beginStep();
    this.input.poll();
    this.input.beginStep();
    // 4.8A: MMO-Schicht (Mitspieler, Gruppe, Chat) – startet in der geteilten Welt von selbst, ruht im Menü
    this.mmoTick(dt);
    if (this.state.is('play')) {
      if (this.input.pressed('pause')) { this.pause(); return; }
      if (this.input.pressed('map')) { this.openWorldMap(); return; }
      // 4.6H: N und K öffnen dasselbe Talent- und Kampfkunst-Menü (K beginnt bei den Faji-Künsten)
      if (this.input.pressed('skills')) { this.openTalents('faji'); return; }
      if (this.input.pressed('talents')) { this.openTalents(); return; }
      if (this.input.pressed('quests')) { this.openQuestLog(); return; }
      // 4.7B: Touch/Gamepad – die Form-Knöpfe 1 – 5 zeigen die Formen 6 – 10
      if (this.input.pressed('formPage')) this.toggleFormPage();
      if (this.input.pressed('potion')) this.usePotion();
      this.wheelStep(dt);
      if (this.input.pressed('inventory')) { this.openInventory(); return; }
      // 4.9: am Steuerrad gehören 1 – 5 (und Umschalt + 1 – 5) ebenfalls den Formen; Umschalt + Q/R/T/G den Geistes-Faji – kurz nach Umschalt
      // gedrückt (gehaltener Schub feuert mit Q weiter die Breitseite), zu Fuß wirken diese Tasten wie ohne Umschalt
      const sail = this.world.mode === 'sail';
      this.input.comboWindowMs = sail ? 350 : 0;
      if (sail) this.input.comboOff.clear(); else for (const a of HELM_GEIST_ACTIONS) this.input.comboOff.add(a);
      const artKeys = this.world.mode === 'foot' || (sail && this.world.helmArtsReady);
      const binds = this.input.getKeyBindings();
      for (let i = 0; i < BAR_SLOTS; i++) {
        const a = `item${i + 1}` as ActionId;
        if (!this.input.pressed(a)) continue;
        // zu Fuß gehören gemeinsame Tasten den Kampfkünsten des Stils (1–4)
        if (artKeys && artOnKey(binds, a)) continue;
        this.useItem(this.save?.gear.bar?.[i] ?? null);
      }
      // Flottenbefehle auf See (6 / 7 / Z seit 4.9, Gamepad R3 + Kreuz): nur mit mindestens einem aktiven Begleitschiff
      // 5.0a: die alte Begleitflotte ruht bis Etappe 5.0b (Tasten 6/7/Z ohne Wirkung); 5.0a-2: Stationen F1 – F5 Mann für Mann auf See und an Deck
      this.crewKeyT += dt;
      if (this.save && this.world.crewPresent()) this.crewKeyStep(); else { this.crewKeys.reset(); if (this.save) this.raidKeyStep(); }
      this.stepChoice(dt);
      this.tickItems(dt);
      this.legendT -= dt;
      if (this.legendT <= 0) { this.legendT = 1; this.updateLegends(); this.checkAchievements(); }
      this.world.update(dt, this.input);
      // 4.7A: Einführung „Ankerglück“ (beobachtet Aufträge und Welt, meldet Handlungen)
      if (this.tutorial && this.state.is('play')) this.tutorial.update(dt);
      if (this.styleRetry) {
        const r = this.styleRetry;
        r.t -= dt;
        if (this.world.actionStyle === r.id || r.t <= 0 || this.save?.player.actionStyle !== r.id) this.styleRetry = null;
        else { this.world.setActionStyle(r.id); this.syncFajiForm(); }
      }
      if (this.save) this.save.meta.playTime += dt;
      this.occupation.update(dt);
      this.stepEconomy(dt);
      this.stepWarQuests(dt);
      this.occT -= dt;
      if (this.occT <= 0) { this.occT = 0.4; this.refreshOccBanner(); this.warBanner.update(this.warHudView()); this.checkBlockadeDelivery(); }
      this.autosaveTimer += dt;
      // Ausgefallene oder geheilte Offiziere eines Raids stehen bald im Spielstand (gesammelt, nicht bei jedem Treffer)
      if (this.raidCmd.dirty) { this.raidCmd.dirty = false; this.autosaveTimer = Math.max(this.autosaveTimer, AUTOSAVE_SECONDS - 4); }
      if (this.autosaveTimer >= AUTOSAVE_SECONDS) this.persist();
    } else if (this.state.is('editor') && this.arenaOn) {
      // 4.91: Klassen-Vorschau in der Welt – die Welt läuft (Figur, Schiffe, Kampf, Effekte), gespeichert wird nichts
      this.world.update(dt, this.input);
    } else if (this.state.is('pause') && this.dialogNpc) {
      // 4.6F: im Gespräch leben Partner und Spielfigur weiter (Atem, Blinzeln, Mund, Gesten)
      this.world.dialogTick(dt);
    } else if (this.state.is('editor') && this.inventoryUi && this.input.pressed('inventory')) {
      this.closeInventory();
    } else if (this.state.is('menu')) {
      this.world.idle(dt);
    }
  }

  private render(alpha: number, frameDt: number) {
    // Grafikstufe wird gerade angewendet (Shader werden parallel übersetzt): nicht zeichnen, sonst übersetzt das Zeichnen sie am Stück und der Browser hängt
    if (this.qualitySwitching) return;
    this.updateAudio(frameDt);
    this.prologueUi.update(frameDt);
    const inMenu = this.state.is('menu', 'boot');
    // 6.0: die eingefrorene Ebene der Szenen-Überblendung gehört nur dem Startbildschirm
    if (!inMenu && this.titleGhost.busy) this.titleGhost.clear();
    {
      // 4.9.8c-5: Schwarzblende der Überfahrt im Beiboot
      const fade = Math.round((this.state.is('play') ? this.world.tenderFade : 0) * 200) / 200;
      if (fade !== this.fadeShown) { this.fadeShown = fade; this.titleFade.style.opacity = String(fade); this.titleFade.hidden = fade === 0; }
    }
    // 4.6G: Welt-Meldungen (Ereignisse, Krieg) nicht über die Studio-Bühne legen – Klasse nur beim Wechsel setzen
    const inStudio = this.state.is('editor') && !!this.stage;
    if (inStudio !== this.studioShown) {
      this.studioShown = inStudio;
      document.documentElement.classList.toggle('in-studio', inStudio);
      // 4.9.5b: Studio-Licht statt der Figuren-Werte der letzten Tageszeit; beim Verlassen kommen die Werte der Welt zurück
      if (inStudio) enterStudio(this.renderer.gl);
      else { leaveStudio(this.skyProbe.enabled); this.skyProbe.refresh(); }
    }
    // 4.9.7a: die Seitenwahl ist reines DOM/SVG und deckt das ganze Bild – darunter wird nichts gezeichnet
    if (this.sideSelect) { this.compass.setVisible(false); return; }
    // 6.0: ebenso die offene Karte (der Wetter-, Wellen- und Figurenstand bleibt bis zum Schließen stehen)
    if (this.worldMap) { this.compass.setVisible(false); this.desk.frame(frameDt, false, this.world.camera); return; }
    if (this.state.is('editor') && this.stage) {
      holdStudio(this.renderer.gl);
      // Kompassleiste gehört zum Spiel: im Editor und in den Fenstern (Inventar, Fähigkeiten) nicht darüber zeigen
      this.compass.setVisible(false);
      // Studio: neutrale Farbstimmung, nicht die der letzten Tageszeit
      this.renderer.setMood(0, 0);
      this.renderer.setExposure(1);
      this.stage.update(frameDt);
      // ein laufendes Impact-Bild nie im Editor stehen lassen (der Filter liegt auf dem Canvas) – außer den Impact-Frames der
      // Ultimate-Vorschau im Klassen-Showcase (4.7D.1)
      this.impactOverlay.apply('none', 0, 0, '#fff', frameDt);
      // 4.9.5b: Seitenverhältnis aus der echten Canvas-Größe (die Bühnen verschieben den Ausschnitt jetzt ohne es zu verbiegen)
      const vw = this.renderer.viewWidth(), vh = this.renderer.viewHeight();
      const portrait = vh > vw || vw < 700;
      // Block C2: der Charakter-Editor liegt in einem zentrierten Rahmen (ui/uiTheme.ts) – die Figur steht in dessen freier Fläche
      if (this.editor) { const fs = editorStageShift(vw, vh); this.stage.frame(vw / Math.max(1, vh), fs.portrait, fs.fraction, this.editor.free); }
      // 6.0: im Inventar steht sie zwischen den Ausrüstungsplätzen
      else if (this.inventoryUi) this.stage.frame(vw / Math.max(1, vh), portrait, portrait ? 0.6 : Math.min(592, vw * 0.46) / vw, this.inventoryUi.free);
      else this.stage.frame(vw / Math.max(1, vh), portrait, portrait ? 0.48 : Math.min(420, vw * 0.44) / vw);
      this.renderer.render(frameDt);
      return;
    }
    // Trefferpause: Spielzeit kurz fast anhalten (läuft in Echtzeit ab)
    const hs = this.world.hitstop;
    const cine = this.world.cine;
    // 4.6I: während der Kino-Regie eines Ultimates bestimmt allein sie das Zeitmaß (Zeitlupe, Standbild im Treffermoment) – Trefferpausen
    // einzelner Treffer würden den entscheidenden Treffer gegen die Akte verschieben
    if (cine.active) { hs.freeze = 0; hs.t = 0; hs.scale = 1; this.loop.timeScale = cine.timeScale; }
    // Standbild (30–40 ms) bei wirksamen Treffern, danach die etwas längere Zeitlupe schwerer Treffer
    else if (hs.freeze > 0) { this.loop.timeScale = 0; hs.freeze -= frameDt; }
    else if (hs.t > 0) { this.loop.timeScale = hs.scale; hs.t -= frameDt; }
    else { this.loop.timeScale = 1; hs.scale = 1; }
    // 4.7D: Zeitlupe der Prolog-Regie (Szene 5: Sturz ins Meer); im Pausenmenü halten Regie und Musik an
    {
      const pts = this.world.prologueTimeScale;
      if (pts < 0.999 && !cine.active) this.loop.timeScale = Math.min(this.loop.timeScale, pts);
      this.world.prologuePaused = this.state.is('pause');
    }
    // 6.0: im Gespräch steht die Fahrt still, der Seegang nicht: ohne Zwischenwert zittert kein Schiff unter der ruhigen Kamera
    const a = this.state.is('play', 'pause') && !this.dialogNpc ? alpha : 1;
    // 6.0: Bildnisse der Offiziere, Matrosen und Stadtleute – je Bild höchstens ein kleiner Schritt, nie in Gefecht, Kino oder Titelbild
    if (inMenu ? this.menuReady : !this.warmExtras) {
      this.atelier ??= this.assets ? new PortraitStudio({ gl: this.renderer.gl, scene: this.world.scene, camera: this.world.camera, assets: this.assets, probeOn: () => this.skyProbe.enabled }) : null;
      portraits.attach(this.atelier);
      portraits.onPrint ??= (f, c) => this.rememberFace(f.key, c);
      // im Startbildschirm nur, solange keine Überblendung läuft (die Fortsetzen-Vorschau zeigt den eigenen Kapitän)
      portraits.pump(cine.active || this.world.prologueRunning || (this.state.is('play') && this.world.threat > 0.12) || this.titleGhost.busy);
    }
    this.world.render(a, frameDt, inMenu);
    // das eben neu berechnete Zeitmaß der Kino-Regie gilt schon für die nächsten Logikschritte; ihr Impact-Frame ersetzt den weißen Blitz
    if (cine.active) this.loop.timeScale = cine.timeScale;
    this.overlay.quiet = cine.active;
    {
      // Impact-Frames zählen GEZEICHNETE Bilder (2 – 4), Kinobalken, HUD-Ausblendung und Aura-Glühen folgen der Kino-Regie
      const rig = this.world.animeRig;
      // 4.7D: der Prolog zeichnet seine eigenen 21:9-Kinobalken (PrologueOverlay); das HUD blendet in den Film-Szenen und im Ladescreen aus
      const proBars = inMenu ? 0 : this.world.prologueBars;
      // 4.93A: zeitgesteuerte Manga-Impact-Frames (ms) und die Speedlines der Entladung (Phase 2 der Kino-Endgame-Regie)
      const kd = this.world.kino;
      this.impactOverlay.apply(rig.frame(frameDt), inMenu ? 0 : cine.barsK, inMenu ? 0 : cine.glow, this.world.cataclysm.chargeHex, frameDt, inMenu || !kd.tl ? 0 : kd.speedK, kd.tl ? kd.tl.accent : '#ffffff', rig.timedSeq, rig.lift, rig.signal, rig.cut);
      // in den Kino-Phasen des Prologs keine Schadenszahlen, Lebensleisten und Kombo-Zähler der Deckkämpfe über dem Bild
      const proCine = proBars > 0.5 || this.world.prologueLoading;
      if (proCine !== this.proCineShown) { this.proCineShown = proCine; document.documentElement.classList.toggle('pro-cine', proCine); }
      this.prologueUi.setPlay(!inMenu && this.world.prologueRunning && !proCine);
    }
    if (!this.renderer.mute) this.skyProbe.update(frameDt);
    {
      // Farbstimmung der Nachbearbeitung nach Tageszeit (Mondlicht-Blau nachts, Bernstein zur goldenen Stunde)
      const pal = this.world.env.palette;
      const dark = 1 - pal.sunVis;
      const nightK = clamp01((dark - 0.2) / 0.7);
      const lowSun = clamp01((0.5 - pal.sunDir.y) / 0.38);
      // 6.0: am Tag füllt der Himmel die Schatten (nicht im Orkan, nicht unter der Regie und nicht im verdunkelten Ultimate)
      this.renderer.setMood(nightK, pal.sunVis * lowSun, pal.sunVis * (1 - this.world.env.weather.p.fury) * (1 - this.world.env.grade.k) * (1 - this.world.darkK));
      // Belichtung je Tagesphase (Environment.exposureK, 4.4C)
      // Ultimates verdunkeln kurz das Bild (Blutmond-Finsternis, Gewitterwolke, Schwarzes Loch)
      // 4.6J: Akt-2-Bildregelung der Kino-Regie (Himmelsspalter, Sintflutdrache: weniger Überstrahlung, schärfere Konturen)
      const cine = this.world.cine;
      this.renderer.setExposure(this.world.env.exposureK * (1 - 0.55 * this.world.darkK) * cine.exposureK);
      this.renderer.setBloomK(cine.bloomK);
    }
    // Gegner, Crew und Stadtleute zwischen den 60-Hz-Logikschritten weich darstellen
    Character.present(a);
    // Tiefenunschärfe: beim Erfassen eines Gegners auf ihn scharfstellen
    // 4.6I: in der Kino-Regie eines Ultimates liegt die Schärfe auf dem Motiv der Einstellung (Hand, Gefahr, Einschlag)
    // 6.0: im Gespräch liegt die Schärfe auf dem Gesicht der sprechenden Figur
    const talk = this.dialogNpc && this.world.talk.framed ? this.world.talk : null;
    this.renderer.dofTarget = this.state.is('play') ? this.world.cineFocus ?? this.world.lockFocus : talk ? talk.focus : null;
    this.renderer.dofPortrait += ((talk ? 1 : 0) - this.renderer.dofPortrait) * (1 - Math.exp(-4 * frameDt));
    this.renderer.dofSnap = (this.state.is('play') && !!this.world.cineFocus) || (!!talk && talk.sharp);
    // Waffenschweife nach dem Ausrichten aller Figuren abtasten (Echtzeit, bei jedem Bild glatt)
    Character.renderTrails(frameDt);
    // 6.0: nach einem Szenenschnitt des Startbildschirms liegt die Schärfe sofort auf dem neuen Motiv
    if (inMenu) this.renderer.dofSnap = this.world.title.time < 0.25;
    this.renderer.render(frameDt);
    // 6.0: Szene zu Ende – das eben gezeichnete Bild bleibt als Ebene stehen, darunter beginnt die nächste (kein Schwarz, kein zweites Rendern)
    this.titleGhost.drawn();
    if (inMenu && this.world.title.cutDue) { this.titleGhost.grab(this.renderer.gl.domElement); this.world.title.cut(); }
    this.overlay.update(this.state.is('play') ? frameDt * this.loop.timeScale : 0, this.world.camera);
    this.updateNpcMarkers();
    // 4.9: Namensschilder der Gruppe (Lage aus `SeaWorld.partyMarks`, je gezeichnetem Bild)
    const pm = this.world.partyMarks;
    this.partyPlates.update(pm ? pm.views : NO_PARTY_VIEWS, pm && this.state.is('play') && !this.dialogUi.isOpen ? pm.count : 0, this.world.camera);
    this.updateCompass();
    // 6.0: Karten in kleinen Häppchen vorbereiten, Weltmarke des eigenen Wegpunkts führen
    this.desk.frame(frameDt, this.state.is('play') && !!this.save && !this.world.prologueRunning, this.world.camera);
    // 4.6J: Ziel-Fenster (nur im Spiel; während der Kino-Regie blendet das HUD ohnehin aus)
    this.targetFrame.update(this.state.is('play') ? this.world.targets.view : null);
    if (!this.state.is('play')) this.damageHud.update(null, false, frameDt);
    if (this.state.is('play')) {
      const s = this.settings.data;
      if (this.save) {
        const hp = this.world.playerHp;
        const p = this.save.player;
        this.hud.setStats(hp ? hp.hp / hp.max : 1, p.level >= TALENT.levelCap ? 1 : p.xp / xpNeedAt(p.level), p.gold, hp ? { now: hp.hp, max: hp.max } : null);
        const stm = this.world.playerStamina;
        this.hud.setStamina(stm ? stm.frac : null, !!stm?.flash);
        const sh = this.world.ship;
        const sailing = this.world.mode === 'sail';
        this.hud.setSea(sailing ? this.seaView(sh) : null);
        // Sektor-Einblendung beim Überqueren einer Grenze (Kurs, Wind und Fahrt stehen seit 4.9.7b-Polish in der Schiffstafel: `seaView`)
        const where = sectorLabel(this.world.playerPos.x, this.world.playerPos.z);
        this.sectorBanner.update(sailing && !this.world.raid ? where : null);
        if (sailing && !this.world.raid) this.enterSea();
        this.edgeWarning.update(sailing && !this.world.raid ? this.world.edgeWarning : null);
        this.updateFleetHud(sailing);
        this.updateCrewHud();
        const fj = this.world.faji;
        this.hud.setFaji(fj ? fj.faji / fj.maxFaji : 1, this.freeTalentPoints(), fj?.faji, fj?.maxFaji);
        if (fj) {
          const views = fj.slots();
          const foot = this.world.mode === 'foot';
          const b = this.input.getKeyBindings();
          const keys = this.input.lastDevice === 'gamepad' ? ['LT', 'RT', 'RB'] : (['skill1', 'skill2', 'skill3'] as const).map((a) => this.input.keyLabel(b[a][0] ?? ''));
          // auch auf See sichtbar (wie in 1.0): Fähigkeiten ohne Seewirkung sind abgeblendet
          // 4.7B: die alten Faji-Techniken (F1 – F3) lernt man nicht mehr – leere Plätze bleiben unsichtbar
          this.hud.setSkillBar(this.input.lastDevice !== 'touch' && views.some((v) => !!v.id), views, keys, !foot);
          views.forEach((v, i) => this.touch.setButton(`skill${i + 1}`, v.short, v.cdFrac, v.ready && (foot || v.sea), v.color, !foot && !!v.id && !v.sea, !v.id));
          if (!foot) for (const [act, side] of [['fireLeft', 1], ['fireRight', -1]] as const) this.touch.setHot(act, this.world.fanHot(side));
        }
      }
      const dyn = this.renderer.dynRes.scale;
      this.hud.setFps(s.showFps, `${this.loop.fps} fps · ${QUALITY_TIERS[this.renderer.tier].label}${this.renderer.budget ? ` · Spar ${this.renderer.budget}` : ''}${dyn < 0.999 ? ` · ${Math.round(dyn * 100)} %` : ''}`);
      const env = this.world.env;
      const cell = this.world.seaEvents?.playerCell;
      const wLabel = cell?.cell && cell.k > 0.35 ? WEATHER_CELL_DEFS[cell.cell.kind].label : env.biolum.event > 0.35 ? 'Leuchtende See' : env.weather.label;
      this.hud.setEnv(`${formatClock(env.time)} · ${env.timeName} · ${wLabel}`);
      // 4.9.8c-3: Arbeit an Lecks, Pumpe, Kiste und Eimer zeigt die Taste „Sprechen“ (E); Gamepad und Handy nutzen die Aktions-Taste
      const kb = this.input.getKeyBindings();
      const kCode = (this.world.contextKey === 'talk' ? kb.talk[0] : undefined) ?? kb.interact[0] ?? 'KeyR';
      const key = this.input.lastDevice === 'keyboard' ? this.input.keyLabel(kCode)
        : this.input.lastDevice === 'gamepad' ? 'X' : null;
      // 6.0: Arbeit längsseits (Schatzwrack, Havarist) läuft von selbst; das Ankerzeichen trägt den Fortschrittsring
      const work = this.world.contextKey === 'work' ? this.world.seaEvents?.work ?? null : null;
      this.hud.setContext(this.world.contextLabel, work ? '⚓' : key);
      // 4.9.8c-3: Fortschrittsring der gehaltenen Arbeit und Kapitänstafel der Schadenskontrolle
      const dl = this.world.damageLive;
      this.hud.setContextProgress(work ? work.p : this.world.contextKey === 'talk' && dl.task !== 'none' ? dl.progress : null);
      this.damageHud.update(dl.hudView(this.damageHud.scratch), !this.world.prologueRunning, frameDt);
      this.updateQuestHud(frameDt);
      {
        const b = this.input.getKeyBindings();
        const items = ['item1', 'item2', 'item3', 'item4'] as const;
        // zu Fuß ruhen Güter auf den Tasten der Kampfkünste: liegt die ganze Leiste darauf, bleibt sie weg (das Fighter-HUD hat den Platz)
        const foot = this.world.mode === 'foot' || (this.world.mode === 'sail' && this.world.helmArtsReady);
        const allArt = foot && items.every((a) => artOnKey(b, a) !== null);
        this.hud.setItemBar(this.input.lastDevice !== 'touch' && !allArt, this.itemBarViews(), items.map((a) => this.input.keyLabel(b[a][0] ?? '')));
        this.updateFighterHud(frameDt, b);
      }
      // Erst die Auflösung anpassen (unsichtbarer), die ganze Grafikstufe erst senken, wenn das nicht reicht
      // Leistungs-Wächter: unter 50 fps zuerst unsichtbare Last abbauen (Schatten, AO, Vegetation), erst danach Auflösung und Grafikstufe
      if (s.qualityAuto) {
        const lv = this.watchdog.sample(frameDt);
        if (lv !== null) { this.renderer.setBudget(lv); this.renderer.dynRes.rewarm(); this.autoQuality.reset(); }
      } else if (this.watchdog.level > 0) { this.watchdog.reset(); this.renderer.setBudget(0); }
      const budgetSpent = !s.qualityAuto || this.watchdog.level >= PerfWatchdog.MAX;
      // Bremst der Prozessor (Zeichenaufrufe) statt der Grafikkarte, bringen weniger Pixel nichts: die Auflösung bleibt dann unangetastet
      // (sonst würde das Bild ohne Gewinn unscharf, bis der Probelauf der dynamischen Auflösung es zurücknimmt)
      const cpuBound = this.loop.cpuMs > 0.85 * this.loop.frameMs && this.loop.frameMs > 15;
      if (s.dynamicResolution && !cpuBound && (budgetSpent || this.watchdog.level >= 2) && this.renderer.dynRes.sample(frameDt)) this.renderer.resize();
      if (s.qualityAuto && budgetSpent) {
        if (s.dynamicResolution && this.renderer.dynRes.hasRoom) this.autoQuality.reset();
        else if (this.autoQuality.sample(frameDt)) { this.watchdog.reset(); this.autoLower(); }
      }
    }
  }

  private autoLower() {
    const lower = lowerTier(this.renderer.tier);
    if (!lower) return;
    this.settings.update({ quality: lower });
    // 4.94A: ein Stufenwechsel stellt nur Uniforms, Pixelverhältnis und Puffergrößen um – nichts wird neu übersetzt, das Bild läuft weiter
    this.renderer.applyQuality(lower);
    this.sceneChanged(8);
    this.hud.toast(`Grafikstufe auf „${QUALITY_TIERS[lower].label}“ gesenkt, damit es flüssig läuft.`, 3.5);
  }

  /**
   * Szenenwechsel (an Land gehen, Ablegen, Entern, Schnellreise): Figuren, Gegner und Inselteile werden aufgebaut, neue Shader übersetzt.
   * Die Wächter messen danach erst wieder nach einer Schonfrist, sonst senkte ein einziger Ruckler beim Betreten einer Insel
   * Auflösung oder Grafikstufe.
   */
  private sceneChanged(grace = 6) {
    this.watchdog.rewarm(grace);
    this.renderer.dynRes.rewarm(grace);
    this.autoQuality.reset(grace + 2);
  }

  private onModeChange(m: SeaMode) {
    this.sceneChanged();
    this.touch.setLayout(m === 'foot' ? FOOT_TOUCH : SEA_TOUCH);
    this.dockSocial(m);
    if (this.state.is('play')) this.hud.hint(this.controlsHint(), 8);
  }

  // ---------- Klang ----------

  /** 4.9.8a: Arbeitsobjekt für den Klang-Ort (je Bild wiederverwendet) */
  private readonly place: SoundPlace = { ...NO_PLACE };
  /** 4.9.8a: ESC-Pause (Welt-Klang abgesenkt) – endet, sobald wieder gespielt wird */
  private audioPaused = false;
  /** 4.9.8a: Knopf unter dem Mauszeiger (Hover-Klick nur beim Wechsel) */
  private hoverEl: Element | null = null;

  /** 4.9.8a: Welt-Klang einschalten (einmal je Welt): Insel-Klangbild an, häufigste Aufnahmen vorladen */
  private worldAudio() {
    if (audio.inWorld) return;
    audio.enterWorld();
    audio.bank.prefetch([...BANK_PRELOAD, ...MOCAP_SFX_PRELOAD]);
  }

  private updateAudio(dt: number) {
    const w = this.world;
    const pos = w.playerPos;
    audio.setListener(pos.x, pos.z, w.cameraYaw);
    // 3D-Hörer: Richtung von der Kamera aus (links/rechts passt zum Bild), Entfernung ab den „Ohren“ der Spielfigur
    w.camera.getWorldDirection(this.listenDir);
    const ly = this.world.mode === 'foot' ? (this.world.playerFootY ?? 0) + 1.5 : 3;
    const cp = w.camera.position;
    audio.setListener3D(cp.x, cp.y, cp.z, this.listenDir.x, this.listenDir.y, this.listenDir.z);
    audio.setEars(pos.x, ly, pos.z);
    audio.setLite(this.renderer.mobile || this.renderer.tier === 'mobile');
    if (this.state.is('play')) this.audioPaused = false;
    audio.setWorldPaused(this.audioPaused);
    if (this.state.is('play', 'pause')) {
      this.worldAudio();
      const env = w.env;
      const town = w.islandDefs.find((i) => i.kind === 'town');
      const dTown = town ? Math.hypot(town.x - pos.x, town.z - pos.z) : 9999;
      const threat = w.threat;
      const night = env.time < 5.5 || env.time > 20.5;
      const mood: Mood = w.bossNear ? 'boss' : threat > 0.65 ? 'battle' : dTown < 150 ? 'harbor' : night && this.region.id === 'bernsteinsee' ? 'night' : 'sea';
      // Seeschlacht: volles Blech, Taiko-Ensemble und Chor in der Kampfschicht
      audio.setMood(mood, threat, this.region.song ?? 'sea', w.mode === 'sail');
      // Untergrund der Schritte: Deck und Stege aus Holz, Stadt gepflastert, sonst Sand und Gras
      // 4.9.6b: auch Stege zählen als Holz (eigene Schritt-Aufnahmen je Untergrund)
      audio.surface = w.onWood ? 'holz' : dTown < 70 ? 'stein' : 'sand';
      // 4.93-Audio: Waffe (Hieb-Klang), Stimme der Spielfigur (Kampfrufe) und Klassen-Klänge (Speicher-Bereich je Klasse)
      if (this.save) {
        const st = this.currentAction();
        audio.weapon = weaponForStyle(st);
        audio.heroVoice = this.save.player.look.gender === 'female' ? 'w' : 'm';
        audio.bank.enterClass(st, classSounds(st));
        // 4.93B-1: Säbel-Kit (Hüftscheide, Schnittbögen) nur mit der Klasse Säbel; beim Klassenwechsel gibt der Pool es frei
        this.world.sabreKitFor(st);
      }
      const wp = env.weather.p;
      const edge = Math.hypot(pos.x, pos.z);
      // Umgebung nach Fahrt, Seegang und Küstennähe: knarzendes Holz, Wind in den Segeln, Bugwelle, Möwen nur in Küstennähe
      const sailing = w.mode === 'sail';
      const speed01 = sailing ? Math.min(1, Math.abs(w.ship.speed) / 14) : 0;
      let coast = 9999;
      for (const i of w.islandDefs) coast = Math.min(coast, Math.hypot(i.x - pos.x, i.z - pos.z) - i.r);
      const coastal = Math.max(0, 1 - coast / 340);
      const calmDock = sailing && !!w.ship.moored;
      audio.setAmbience({
        // 6.0: in der Flaute wird auch das Meer still (Seegang unter 1 dämpft das Rauschen)
        waves: (w.mode === 'foot' ? 0.55 : 0.95) * (0.5 + 0.5 * Math.min(1, wp.waves)), wind: 0.06 + wp.wind * 0.94, rain: wp.rain,
        town: Math.max(0, 1 - dTown / 170),
        // 4.9.6b: Hafen-Atmosphäre (eigene Aufnahme) nah am Hafen voll, auf See ausgeblendet
        harbor: clamp01(1 - (dTown - 60) / 260),
        gulls: night || wp.rain > 0.3 ? 0.05 : 0.08 + 0.55 * coastal,
        deep: clamp01((edge - (EDGE_WALL - 450)) / 400),
        sailwind: sailing && !calmDock ? Math.min(1, wp.wind) * (0.3 + 0.7 * speed01) : 0,
        bow: calmDock ? 0 : speed01,
        creak: sailing ? Math.min(1, (calmDock ? 0.25 : 0.12) + 0.45 * Math.min(1, wp.waves / 2.7) + 0.4 * speed01) : w.onDeck ? 0.25 : 0,
        // 4.9.8a-Polish: Orkan (dieselben Schichten, lauter und heller)
        storm: wp.fury,
      });
      audio.setMusicContext(this.musicContext(w, pos, dTown, threat));
      // 4.9.8a: Ort der Figur für das Insel-Klangbild (Küste, Punktquellen, Innenräume, Tag/Nacht)
      audio.setPlace(w.soundPlace(this.place));
    } else if (this.state.is('menu', 'boot')) {
      // 4.9.8a: Hauptmenü und Vorschau ohne Insel-, Wetter- oder Kampfklang (nur Menümusik und Oberflächen-Klicks)
      audio.setMood('menu');
      audio.setMusicContext(IDLE_MUSIC);
    }
    // 6.0: leiser Szenenklang des Startbildschirms (erst nach der ersten Eingabe); Kampfklänge der Bühne gedämpft
    {
      const t = w.title, on = this.state.is('menu') && t.active;
      audio.stageK = on ? TITLE_FIGHT_VOL : 1;
      this.titleAmb.update(dt, on ? t.shot.id : null);
    }
    audio.update(dt);
  }

  /**
   * Lage für den MusicDirector: Region unter der Spielfigur (Ankerglück im Kernmeer, sonst das Kuchenstück, an Marine-Festungen die Marine),
   * Hafen, Fahrt, Wetter, Gefahr, Schlacht, Entern und Belagerung.
   */
  private musicContext(w: SeaWorld, pos: { x: number; z: number }, dTown: number, threat: number): MusicContext {
    const wp = w.env.weather.p;
    let sector: MusicSector = regionAt(pos.x, pos.z).id === BERNSTEINSEE.id ? 'ankergluck' : sectorAt(pos.x, pos.z).factionId;
    let harborSector: MusicSector = sector;
    let harbor = !!w.ship.moored && w.mode === 'sail';
    for (const i of w.islandDefs) {
      const d = Math.hypot(i.x - pos.x, i.z - pos.z);
      if (i.kind === 'marinefort' && d < i.r + 520) sector = 'marine';
      if ((i.kind === 'town' || i.kind === 'harbor') && d < i.r + 110) {
        harbor = true;
        harborSector = i.kind === 'town' ? 'ankergluck' : (regionAt(i.x, i.z).id === BERNSTEINSEE.id ? 'ankergluck' : sectorAt(i.x, i.z).factionId);
      }
    }
    const speed = w.mode === 'sail' ? Math.min(1, Math.abs(w.ship.speed) / 14) : 0;
    const storm = Math.max(clamp01((wp.waves - 1.8) / 0.8), Math.min(1, wp.lightning / 6));
    const battle = w.battleMarks.some((m) => Math.hypot(m.x - pos.x, m.z - pos.z) < 900);
    void dTown;
    // 4.93-Audio: Sieg (gewonnene Schlacht, Legende, Belagerung) und Boss-Klimax (Weltboss/Legende in Kampfnähe)
    const raid = w.musicRaid;
    const victory = audio.victoryActive || (!!raid && raid.over && raid.phase === 'victory');
    return {
      mode: w.mode === 'foot' ? 'foot' : 'sail', sector, harbor, harborSector, speed, wind: Math.min(1, wp.wind), storm, threat,
      seaBattle: battle && w.mode === 'sail', boarding: w.isBoarding, raid, victory, apex: w.bossNear && threat > 0.45,
    };
  }

  // ---------- Fortschritt ----------

  /** Alle Werte der Spielfigur aus Ausrüstung, Talisman und Stärkungen (Inventar zeigt sie, applyPower wendet sie an) */
  playerStats(gearOverride?: Partial<GearState>): StatSheet {
    const s = this.save!;
    const buff = { atk: 0, reduce: 0, crit: 0 };
    for (const b of this.buffs) {
      const d = CONSUMABLE_BY_ID[b.id]?.buff;
      if (d) { buff.atk += d.atk ?? 0; buff.reduce += d.reduce ?? 0; buff.crit += d.crit ?? 0; }
    }
    return computeStats({
      level: s.player.level,
      gear: gearOverride ? { ...s.gear, ...gearOverride } : s.gear,
      style: s.player.style,
      hpPassive: this.world.faji?.passives.hpMax ?? 0,
      critPassive: this.world.faji?.passives.crit ?? 0,
      buff,
    });
  }

  /** Aussehen mit angelegter Kopfbedeckung und Rüstung (das gespeicherte Aussehen bleibt unverändert) */
  private displayLook(d: SaveData | null = this.save, base?: CharacterLook, tryOn?: string[] | null) {
    const p = d!.player;
    const look = structuredClone(base ?? p.look);
    const g = d!.gear;
    const head = headEq(g);
    // 4.6G: eine Brille aus dem Kopf-Platz setzt nur die Brille – ein Hut der Figur bleibt
    if (head) { if (head.glasses) look.glasses = head.glasses; else { look.hat = head.hat; look.hatColor = head.color; } }
    const al = ARMOR_LOOK[armorEq(g)];
    const extra: string[] = [];
    if (al) { const { extra: more, ...rest } = al; Object.assign(look, rest); if (more) extra.push(...more); }
    // einzeln angelegte Stücke: Schienen als zusätzliche Teile, Stiefel ersetzen das Schuhwerk
    // Beute-Ausrüstung: ersetzt auf ihrem Platz, was sonst getragen wird; Farben je Stück aus dem Spielstand
    const loot = wornLoot(g);
    if (loot.length && g.dyes && Object.keys(g.dyes).length) look.dye = g.dyes;
    // 6.0: Kleiderschrank – das gewählte Aussehen ersetzt je Platz das angelegte Stück (Werte bleiben beim angelegten)
    extra.push(...visibleGear(g, loot.map((l) => l.id)));
    for (const d of wornGear(g)) {
      if (d.slot === 'feet') { look.shoes = 'stiefel'; if (d.shoesColor) look.shoesColor = d.shoesColor; } else if (d.equip) extra.push(d.equip);
    }
    // Anprobe: zusätzliche Stücke nur zur Anzeige (ersetzen auf ihrem Platz, ohne etwas anzulegen)
    const shown = tryOn?.length ? withTryOn(extra, tryOn) : extra;
    if (shown.length) look.extra = shown;
    // 6.0 Schicht 1: Rumpf-, Umhang- und Bein-Ausrüstung kleidet das Grund-Outfit in ihre Farben (eigene Farben des Editors gehen vor)
    const cloth = clothColors(look, shown, g.dyes, al ? [al.outfitColor ?? '#7A5230', al.coatColor ?? '#C9A24A'] : null);
    delete look.clothA; delete look.clothB;
    if (cloth.clothA) look.clothA = cloth.clothA;
    if (cloth.clothB) look.clothB = cloth.clothB;
    return look;
  }

  private applyPower() {
    if (!this.save) return;
    const lvl = this.save.player.level;
    const gear = this.save.gear;
    ensureGear(gear);
    const wdef = WEAPONS[weaponEq(gear)];
    if (wdef) this.world.setWeaponLook({ blade: wdef.col, glow: !!wdef.glow });
    this.world.setOffhand(wornGear(gear).find((d) => d.slot === 'offhand')?.shield ?? null);
    // 4.9.8c-4: Prüf-Schalter `?evo=` überdeckt die Stufen dieser Sitzung (nie gespeichert); 4.9.8c-7: davor das Admin-Menü (ebenso nie gespeichert)
    const evo = this.adminEvo ?? EVO_QA.evo ?? evolutionOf(this.save.ship, this.save.ship.tier);
    const evoS = evoStats(evo);
    const up = { can: 0 };
    void up;
    const tb = (gear.trinket ? TRINKET_BY_ID[gear.trinket]?.bonus : null) ?? {};
    // Alle Werte aus einer Stelle (core/inventory.ts): Ausrüstung, Talisman, Stärkungen
    const st = this.playerStats();
    // 4.6E: Talente – Leben und Rüstung aus allen Bäumen, Kapitänswerte für Schiff, Truppen, Belagerung
    const tdef = defenseFx(this.talentSave());
    const cap = this.capFx();
    // 4.7B: Max-LP aus dem Klassenbaum (mit den Talenten gedeckelt)
    const ccls = this.classSave();
    this.world.setPlayerPower(st.hp * (1 + softCap(tdef.hp + (ccls ? classBuffs(ccls).hp : 0), TALENT_CAP.hp)), st.atk);
    this.world.bastionK = 1 + cap.bastion;
    this.world.setGearDefense(st);
    // 4.9.8c-7: ohne Crew wirken nur Talisman und Talente (Grundwerte = Solo-Kapitän)
    this.world.shipSpeedMult = (1 + (tb.speed ?? 0)) * (1 + cap.sail);
    this.world.ship.turnMult = 1 + cap.turn;
    this.world.rangeMult = 1 + cap.range;
    // Rumpf-Stufe: 75 % (Stufe 1) … 145 % (Stufe 5) der Klassenbasis (Stufe 3 = alte Grundwerte)
    // Ausbaustufen (Rumpf-Panzerung, Segel, Kanonen, Rammsporn, Drehbassen) zuerst setzen: jeder Neubau des Modells unten baut schon mit den neuen Stufen
    this.world.ship.setEvolution(evo);
    const hullBonus = Math.round(SHIP_CLASSES[this.save.ship.tier].hp * (evoS.hullHpK - 1 + cap.hull));
    if (hullBonus !== this.world.hullBonus) {
      this.world.hullBonus = hullBonus;
      this.world.setShip(this.save.ship.tier, this.save.ship.look, this.world.ship.ammo, this.world.ship.hull / Math.max(1, this.world.ship.maxHull), this.save.player.faction);
    }
    // Sichtbarer Ausbau (Flickbretter … Rammsporn, Segel, Pforten, Drehbassen): ändert er sich, baut `SeaWorld.setShip` das Modell neu (Deck, Steuerrad und Gangway werden ohne Sprung neu gebunden)
    if (this.world.ship.visualStale) this.world.setShip(this.save.ship.tier, this.save.ship.look, this.world.ship.ammo, this.world.ship.hull / Math.max(1, this.world.ship.maxHull), this.save.player.faction);
    // Stilbonus der Waffenlinie: Foki laden Faji schneller nach, Kampfhandschuhe treffen öfter voll
    if (this.world.faji) this.world.faji.extraRegen = st.fajiRegen;
    if (this.world.combat) this.world.combat.critChance = st.crit;
    if (this.world.combat) this.world.combat.attackTier = WEAPONS[weaponEq(gear)]?.tier ?? 1;
    const nav = this.world.naval;
    if (nav) {
      nav.playerLevel = lvl;
      nav.playerFaction = this.save.player.faction;
      nav.playerRank = rankIndex(this.save.player.fame);
      nav.canDmg = playerCannonDmg(lvl, this.save.ship.tier, evo.cannonTier) * (1 + (tb.cannon ?? 0)) * (1 + cap.cannon);
      nav.reloadMult = 1 - cap.reload;
    }
    this.applyTalents();
  }

  /** Gold-Bonus aus Talisman und Talenten (Beute) */
  private goldMult(loot = false) {
    const t = this.save?.gear.trinket ? TRINKET_BY_ID[this.save.gear.trinket]?.bonus.gold ?? 0 : 0;
    return (1 + t) * (loot ? 1 + this.capFx().loot : 1);
  }

  /** Angeln: Fang je nach Region, manchmal eine Flaschenpost */
  private fishResult(caught: boolean) {
    const s = this.save;
    if (!s) return;
    if (!caught) { this.hud.toast('Der Fisch ist weg …', 2); return; }
    s.progress.flags.fish = Number(s.progress.flags.fish ?? 0) + 1;
    const lv = this.region.level ?? 1;
    const fishes = [['Sardine', 8], ['Makrele', 14], ['Bernsteinbarsch', 24], ['Nebelaal', 35], ['Glutforelle', 45], ['Sturmhai', 70], ['Tiefseeleuchter', 110]] as const;
    const roll = Math.random();
    if (roll < 0.06) { this.findBottle(); return; }
    const idx = Math.min(fishes.length - 1, Math.floor(Math.random() * 3) + Math.floor(lv / 3));
    const [n, v] = fishes[idx];
    const gold = Math.round(v * this.goldMult());
    s.player.gold += gold;
    if (s.gear.potions < PROVIANT.max && Math.random() < 0.4) { s.gear.potions++; this.hud.toast(`Gefangen: ${n}! +${gold} Gold und +1 Proviant`, 3); }
    else this.hud.toast(`Gefangen: ${n}! +${gold} Gold`, 3);
    audio.play('coin');
    this.grantXp(6 + idx * 4, 0);
  }

  /** Würfeln in der Taverne: zwei Würfel gegen Baldo */
  dice(bet: number): string {
    const s = this.save;
    if (!s) return '';
    if (s.player.gold < bet) return 'Dafür reicht dein Gold nicht.';
    const r = () => 1 + Math.floor(Math.random() * 6);
    const me = [r(), r()], him = [r(), r()];
    const a = me[0] + me[1], b = him[0] + him[1];
    const face = (d: number[]) => d.map((x) => '⚀⚁⚂⚃⚄⚅'[x - 1]).join(' ');
    audio.play('dig');
    if (a > b) { s.player.gold += bet; s.progress.flags.dicewins = Number(s.progress.flags.dicewins ?? 0) + 1; audio.play('coin'); this.persist(); return `Du: ${face(me)} (${a}) · Baldo: ${face(him)} (${b}) – Gewonnen! +${bet} Gold`; }
    if (a < b) { s.player.gold -= bet; this.persist(); return `Du: ${face(me)} (${a}) · Baldo: ${face(him)} (${b}) – Verloren. −${bet} Gold`; }
    return `Du: ${face(me)} (${a}) · Baldo: ${face(him)} (${b}) – Unentschieden!`;
  }

  private islandCleared(id: string) {
    const s = this.save;
    if (!s) return;
    const def = this.world.islandDefs.find((i) => i.id === id);
    // Ruinen und Bosse hüten Schätze
    if (def && (def.kind === 'ruin' || def.kind === 'boss') && !s.progress.flags[`loot_${id}`]) {
      s.progress.flags[`loot_${id}`] = true;
      const lv = def.level ?? 5;
      const gold = Math.round((def.kind === 'boss' ? 600 : 250) * (1 + lv * 0.25) * this.goldMult(true));
      const sp = def.kind === 'boss' ? 2 : 1;
      s.player.gold += gold;
      this.grantTalentBonus(sp);
      audio.play('treasure');
      this.after(() => this.overlay.showBanner(def.kind === 'boss' ? `${def.boss ?? 'Boss'} besiegt!` : 'Schatz der Ruine!', `+${gold.toLocaleString('de-DE')} Gold · +${sp} Talentpunkt${sp > 1 ? 'e' : ''}`), 2600);
      if (def.kind === 'boss') this.grantXp(400 + lv * 60, 150 + lv * 25);
      if (id === 'schlundkrone') this.dropTrinket('legendaer', 0, 'tiefenauge');
      else this.dropTrinket(def.kind === 'boss' ? 'episch' : 'selten', lv * 0.01);
      if (def.kind === 'boss' && this.playerRank >= 5) this.dropWarlord(0.3, def.boss ?? 'Bossinsel');
    }
    // Ruinen: der Faji-Kristall wartet in der Inselmitte
    if (def?.kind === 'ruin' && !s.progress.flags[`crystal_${id}`]) this.world.showCrystal(id);
    this.questEvent({ type: 'clear', island: id });
  }

  /** Geschenk der Dorfbewohner (wie in 1.0): höchstens alle 10 Minuten je Insel */
  private villageGift(id: string) {
    const s = this.save;
    if (!s) return;
    const key = `gift_${id}`;
    const last = Number(s.progress.flags[key] ?? 0);
    if (Date.now() - last < 10 * 60 * 1000) return;
    s.progress.flags[key] = Date.now();
    const def = this.world.islandDefs.find((i) => i.id === id);
    const gold = Math.round(30 + (def?.level ?? Math.max(1, Math.floor(s.player.level / 2))) * 15);
    s.player.gold += gold;
    if (s.gear.potions < PROVIANT.max) s.gear.potions++;
    audio.play('treasure');
    this.after(() => this.overlay.showBanner('Die Dorfbewohner freuen sich', `Du bekommst ${gold} Gold und Proviant`), 700);
    this.persist();
  }

  /** Faji-Kristall erweckt (wie in 1.0): +2 Punkte und eine neue Fähigkeit, die gleich auf einen freien Platz kommt */
  private awakenCrystal(id: string) {
    const s = this.save;
    if (!s || s.progress.flags[`crystal_${id}`]) return;
    s.progress.flags[`crystal_${id}`] = true;
    // 4.6H: zwei Talentpunkte in den gemeinsamen Topf, die geschenkte Technik bringt ihren Punkt gleich mit (bleibt geschenkt)
    this.grantTalentBonus(2);
    const fresh = Object.values(SK).filter((d) => d.act && d.t === 1 && !d.lv && !d.needs?.length && !(s.skills.learned[d.id] > 0));
    const pick = fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : null;
    if (pick) {
      s.skills.learned[pick.id] = 1;
      this.grantTalentBonus(1);
      const free = s.skills.slots.indexOf(null);
      if (free >= 0) s.skills.slots[free] = pick.id;
    }
    audio.play('level');
    this.overlay.showCutin('Faji-Kristall!', '#C77DFF');
    this.after(() => this.overlay.showBanner('Dein Faji erwacht', `+2 Talentpunkte${pick ? ` und die Faji-Technik „${pick.n}“` : ''}`), 900);
    this.grantXp(200, 150);
    this.world.faji?.refresh(s.player.level, this.activeStyle());
    this.applyPower();
    this.persist();
  }

  // ---------- Talismane und Erfolge ----------

  /** Talisman als Beute; ein fester (id) oder zufällig ab einer Seltenheit */
  private dropTrinket(min: Rarity, luck = 0, id?: string, exact = false): boolean {
    const s = this.save;
    if (!s) return false;
    const t = id ? TRINKET_BY_ID[id] : rollTrinket(min, luck, s.gear.trinkets, exact);
    if (!t || s.gear.trinkets.includes(t.id)) return false;
    s.gear.trinkets.push(t.id);
    if (!s.gear.trinket) s.gear.trinket = t.id;
    const r = RARITY[t.rarity];
    audio.play('shard');
    this.after(() => this.overlay.showBanner(`${r.mark} ${t.n}`, `Talisman gefunden (${r.n}) · ${t.d}`), 1200);
    this.applyPower();
    this.persist();
    return true;
  }

  /**
   * Beute-Säule aufgehoben: Talisman (genau in der Seltenheit der Säule), Gold oder Proviant. Gibt es keinen neuen
   * Talisman dieser Seltenheit mehr, wird daraus Gold – nichts geht verloren.
   */
  private onLootPickup(d: LootDrop) {
    const s = this.save;
    if (!s) return;
    // 4.8B: in einer Gruppe wird geteilt bzw. gewürfelt
    if (this.partyLoot(d)) return;
    const r = RARITY[d.rarity];
    const pp = this.world.playerPos;
    const h = this.world.ground.height(pp.x, pp.z);
    const above = () => new Vector3(pp.x, (Number.isFinite(h) ? h : 0) + 2.4, pp.z);
    const gold = () => {
      const g = Math.round(d.value * this.goldMult(true));
      s.player.gold += g;
      this.overlay.number(above(), `${r.mark} +${g} Gold`, 'gold');
    };
    // Seltene Funde: Karte und Fanfare (selten ◆, episch ★, legendär ♛)
    const tier = RARITIES.indexOf(d.rarity);
    if (tier >= 1) this.overlay.lootCard(`${r.mark} ${r.n}er Fund`, d.kind === 'trinket' ? 'Talisman' : d.kind === 'gear' ? 'Ausrüstung' : d.kind === 'proviant' ? 'Proviant' : `${Math.round(d.value * this.goldMult(true))} Gold`, r.col, tier);
    if (d.kind === 'trinket') { if (!this.dropTrinket(d.rarity, 0, undefined, true)) gold(); return; }
    if (d.kind === 'gear') { if (!this.dropGear(d.rarity)) gold(); return; }
    if (d.kind === 'proviant') {
      // ab selten oft ein besonderes Gut (Festmahl, Stärkung, Essenz) statt schlichtem Proviant
      const pool = tier >= 1 ? CONSUMABLES.filter((c) => c.rarity === d.rarity) : [];
      const def = pool.length ? pool[Math.floor(Math.random() * pool.length)] : CONSUMABLE_BY_ID.proviant;
      if (addItem(s.gear, def.id, 1, this.bagMax(def))) { this.overlay.number(above(), `${r.mark} +1 ${def.n}`, 'heal'); return; }
    }
    gold();
  }

  // ---------- 6.0: Socket-Ausrüstung (eine Drop-Tabelle: gear600/drops.ts) ----------

  /** Wurf aus einer Beutequelle (höchstens ein neues Stück je Ereignis), Meldung nach `delay` ms; null = nichts gefallen */
  socketDrop(src: SocketDropSource, delay = 2600, chanceK = 1): SocketPiece | null {
    const s = this.save;
    if (!s) return null;
    ensureLoot(s.gear);
    const p = rollSocketDrop(src, s.gear.loot!, Math.random, chanceK);
    if (p) this.giveSockets([p], delay);
    return p;
  }

  /** Fertige Güten einer Beute (Überfälle, Tiefsee-Expeditionen) als Stücke gutschreiben; ist eine Güte vollständig, gibt es Gold. Liefert die Namen. */
  grantSocketGear(rarities: readonly string[], src: SocketDropSource, delay = 2600): string[] {
    const s = this.save;
    if (!s || !rarities.length) return [];
    ensureLoot(s.gear);
    const r = resolveSocketRarities(src, rarities, s.gear.loot!, Math.random);
    s.player.gold += r.gold;
    this.giveSockets(r.pieces, delay);
    return [...r.pieces.map((p) => p.n), ...(r.gold ? [`${fmtInt(r.gold)} Gold`] : [])];
  }

  /** Stücke in den Beutel (angelegt, wenn der Platz frei oder das Stück besser ist), Aussehen für immer frei; `delay` < 0 = ohne Meldung */
  private giveSockets(list: readonly SocketPiece[], delay: number) {
    const s = this.save;
    if (!s || !list.length) return;
    for (const p of list) { const d = EQUIP_BY_ID[p.id]; if (d) grantLoot(s.gear, d); }
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    if (delay < 0) return;
    list.forEach((p, i) => this.after(() => {
      audio.play('treasure');
      showPlaque(p.n, `${RARITY_INFO[p.rarity].label} · ${GEAR_SET_BY_ID[p.set]?.n ?? ''}`, { dur: 4.5, force: true });
    }, delay + i * 900));
  }

  /** Auslage des Kaper-Münzen-Kontors: drei Stücke je See-Tag, nur noch nicht gefundene */
  socketOffers(): SocketOffer[] {
    const s = this.save;
    return s ? socketOffers(Math.floor(s.meta.playTime / 1200), s.gear.loot ?? []) : [];
  }

  /** Stück im Kontor gegen Kaper-Münzen kaufen; leerer Text = gekauft */
  buySocket(id: string): string {
    const s = this.save, o = this.socketOffers().find((x) => x.piece.id === id);
    if (!s?.roster || !o) return 'Dieses Stück liegt heute nicht aus.';
    if (s.roster.coins < o.coins) return 'Zu wenig Kaper-Münzen.';
    s.roster.coins -= SOCKET_COINS[o.piece.rarity];
    this.giveSockets([o.piece], -1);
    this.persistNow();
    return '';
  }

  /** Admin: alle 18 Socket-Teile samt Sets in den Beutel und den Kleiderschrank (angelegt bleibt, was angelegt ist) */
  adminAllSockets(): number {
    const s = this.save;
    if (!s) return 0;
    ensureLoot(s.gear);
    let n = 0;
    for (const id of SOCKET_IDS_ALL) { if (!s.gear.loot!.includes(id)) { s.gear.loot!.push(id); n++; } unlockLook(s.gear, id); }
    this.persistNow();
    return n;
  }

  /** Kleiderschrank gilt für alle Kapitäne dieses Rechners: Aussehen, das irgendein Spielstand gefunden hat */
  private sharedLooks(): string[] {
    const all = new Set<string>();
    for (const x of this.saves.list()) for (const id of [...(x.data?.gear.wardrobe ?? []), ...(x.data?.gear.loot ?? [])]) if (SOCKET_BY_ID[id]) all.add(id);
    return SOCKET_IDS_ALL.filter((id) => all.has(id));
  }

  /** Rüstungsteil als Beute: genau in der Seltenheit der Säule; leer ausgehen gibt es nur, wenn alles dieser Seltenheit schon gefunden ist */
  private dropGear(rarity: Rarity): boolean {
    const s = this.save;
    if (!s) return false;
    ensureLoot(s.gear);
    // Zufallsbeute gibt nie Ausrüstung über der Stufe des eigenen Rangs: keine Endgame-Teile aus frühen Truhen
    const d = rollLootGear(rarity, s.player.level, s.gear.loot!, Math.random, tierOfRank(this.playerRank));
    if (!d || !grantLoot(s.gear, d)) return false;
    const r = RARITY[rarity];
    audio.play('shard');
    this.after(() => this.overlay.showBanner(`${r.mark} ${d.n}`, `${CAT_LABEL[catOf(d)]} gefunden (${r.n}) · ${d.d}`), 1200);
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return true;
  }

  equipTrinket(id: string | null) {
    const s = this.save;
    if (!s || (id && !s.gear.trinkets.includes(id))) return;
    s.gear.trinket = id;
    this.applyPower();
    this.persist();
  }

  private checkAchievements() {
    const s = this.save;
    if (!s) return;
    for (const a of ACHIEVEMENTS) {
      const k = `ach_${a.id}`;
      if (s.progress.flags[k] || !a.check(s)) continue;
      s.progress.flags[k] = true;
      s.player.gold += a.gold;
      if (a.fame) s.player.fame += a.fame;
      audio.play('shard', 0.8);
      this.hud.toast(`🏆 Erfolg: ${a.n}${a.gold ? ` · +${a.gold} Gold` : ''}`, 4);
      return; // einer pro Prüfung, damit sie nicht übereinander erscheinen
    }
  }

  // ---------- Legenden ----------

  /** Legenden kreuzen in ihren Heimatgewässern (ab Kapitel 1 abgeschlossen) */
  private updateLegends() {
    const s = this.save;
    const nav = this.world.naval;
    // Geisterschiffe: nachts im Nebelarchipel
    if (s && nav) {
      const night = this.world.env.time < 5 || this.world.env.time > 21;
      const ghosts = nav.enemies.filter((e) => e.ghost && e.ship.alive).length;
      // 6.0: das Geisterschiff der Geschichte wartet im Nebel zu jeder Tageszeit, genau eines
      const story = this.story.wantsGhost;
      if (!night && ghosts && !story) nav.clearGhosts();
      else if (story ? !ghosts && this.region.id === 'nebel' && this.world.mode === 'sail' && Math.random() < 0.2
        : night && this.region.id === 'nebel' && this.world.mode === 'sail' && ghosts < 2 && Math.random() < 0.03) {
        if (nav.spawnGhost(this.world.playerPos.x, this.world.playerPos.z, Math.max(5, s.player.level))) {
          audio.play('roar', 0.5);
          this.overlay.showBanner('Ein Geisterschiff!', 'Aus dem Nebel gleitet ein Schiff ohne Crew …');
        }
      }
    }
    if (s) this.world.bossWanted = !s.progress.flags.tiefenschlund && s.progress.quests.some((p) => QUEST_BY_ID[p.id]?.steps[p.step]?.type === 'slay');
    if (!s || !nav || this.world.mode !== 'sail' || !s.progress.done.includes('k1')) return;
    const pos = this.world.playerPos;
    const t = s.meta.playTime;
    // Immer nur eine Legende zugleich, mit Pause dazwischen, nie direkt vor der Hafenstadt
    if (nav.enemies.some((e) => e.legendId && e.ship.alive) || (this.legendCd.get('*') ?? 0) > t) return;
    const town = this.world.islandDefs.find((i) => i.kind === 'town');
    if (town && Math.hypot(town.x - pos.x, town.z - pos.z) < town.r + 160) return;
    for (const l of hostileLegends(s.player.faction)) {
      const beaten = s.legends.includes(l.id);
      const revenge = beaten && !s.progress.flags[`rev_${l.id}`] && t - Number(s.progress.flags[`beat_${l.id}`] ?? 0) > 900;
      if (beaten && !revenge) continue;
      if ((this.legendCd.get(l.id) ?? 0) > t) continue;
      if (nav.enemies.some((e) => e.legendId === l.id)) continue;
      const home = this.world.islandDefs.find((i) => i.id === l.home);
      if (!home || Math.hypot(home.x - pos.x, home.z - pos.z) > home.r + 260) continue;
      const hull = SHIP_CLASSES[Math.min(l.tier, SHIP_CLASSES.length - 1)], at = legendBerth(home, pos, hull.L, (x, z) => nav.freeWater(x, z, hull.W, 12), Math.random);
      const e = at && nav.spawnLegend(l, at.x, at.z, revenge ? 4 : 0);
      if (!e) continue;
      this.legendCd.set(l.id, t + 600);
      this.legendCd.set('*', t + 180);
      audio.play('horn');
      this.after(() => audio.play('roar', 0.6), 900);
      this.overlay.showCutin(revenge ? `Revanche: ${l.n}!` : `${l.n} taucht auf!`, l.col);
      this.overlay.showBanner(revenge ? 'Die Legende will Rache!' : 'Legende gesichtet!', `${l.n}, ${l.t} (Stufe ${l.lvl + (revenge ? 4 : 0)})`);
      this.after(() => this.hud.toast(`${l.n}: „${l.hello}“`, 5), 2500);
      return;
    }
  }

  private defeatLegend(id: string, boarded: boolean) {
    const s = this.save;
    const l = LEGEND_BY_ID[id];
    if (!s || !l) return;
    audio.play('win');
    if (s.legends.includes(id)) {
      // Revanche gewonnen
      s.progress.flags[`rev_${id}`] = true;
      const g = Math.round(l.ruhm * 0.3 * this.goldMult(true));
      s.player.gold += g;
      this.grantXp(200 + l.lvl * 30, Math.round(l.ruhm * 0.1));
      this.overlay.showBanner(`Revanche gewonnen!`, `${l.n} gibt sich geschlagen · +${g} Gold`);
      this.dropTrinket('selten', 0.2);
      this.cosmeticDrop('privateerBoss', 3600);
    } else {
      s.legends.push(id);
      s.progress.flags[`beat_${id}`] = s.meta.playTime;
      this.milestone('legende_erste');
      const g = Math.round(l.ruhm * (boarded ? 0.9 : 0.6) * this.goldMult(true));
      s.player.gold += g;
      this.grantTalentBonus(1);
      this.dropTrinket('episch', 0.1);
      this.cosmeticDrop('privateerBoss', 4200);
      this.after(() => this.overlay.showCutin('Legende besiegt!', '#FFD166'), 400);
      this.overlay.showBanner(`${l.n} ist besiegt!`, `+${g.toLocaleString('de-DE')} Gold und ein Talentpunkt – du steigst in der Rangliste auf`);
      this.grantXp(300 + l.lvl * 40, Math.round(l.ruhm * 0.5));
    }
    this.after(() => this.hud.toast(`${l.n}: „${l.bye}“`, 5), 3000);
    this.persist();
  }

  /** Rangliste für das Menü */
  rankList() {
    const s = this.save;
    if (!s) return [];
    return rankRows(s.player.faction, s.legends, { name: s.player.name, title: rankName(s.player.faction, s.player.fame), lvl: s.player.level, ruhm: s.player.fame }, s.meta.playTime);
  }

  private onKill(e: Enemy) {
    const xp = Math.round(e.def.xp * (1 + 0.2 * (e.level - 1)));
    this.overlay.number(e.head.setY(e.y + 2.8), `+${xp} EP`, 'xp');
    this.grantXp(xp, e.def.boss ? 200 : e.def.elite ? 15 : 3);
    if (this.save) this.save.progress.stats.kills++;
    this.questEvent({ type: 'kill', kind: e.kind });
    // 4.8A: geteilter Fortschritt – die Gruppe in der Nähe zählt den Abschuss mit (4.91: geteilte Landgegner verteilt der Shard selbst)
    if (!e.shared?.id) this.mmo?.share('kill', e.kind, 1, e.x, e.z);
  }

  // ---------- Aufträge und Welt ----------

  get questSys() { return this.quests; }
  get saveData() { return this.save; }
  /** Platz des laufenden Spiels (null = Hauptmenü) */
  get slotPlaying(): number | null { return this.save ? this.slot : null; }

  private questEvent(e: Parameters<QuestSystem['event']>[0], only?: (quest: string) => boolean) {
    if (this.quests?.event(e, only)) { this.refreshDigs(); this.persist(); }
  }

  /** Lohn eines Auftrags in Worten (Gespräch, Auftragsbuch) */
  rewardText(q: QuestDef): string {
    const r = q.reward;
    return [`${fmtInt(r.gold)} Gold`, `${fmtInt(r.xp)} EP`, `${fmtInt(r.fame)} Ruhm`, r.sp ? `${r.sp} Talentpunkt${r.sp > 1 ? 'e' : ''}` : '', r.letters ? `${r.letters} Kaperbrief${r.letters > 1 ? 'e' : ''}` : ''].filter(Boolean).join(' · ');
  }

  private onQuestDone(q: QuestDef) {
    const s = this.save;
    if (!s) return;
    s.player.gold += q.reward.gold;
    if (q.reward.sp) this.grantTalentBonus(q.reward.sp);
    if (q.reward.letters && s.roster) s.roster.letters += q.reward.letters;
    if (this.justDone) this.justDone.push(q);
    else if (!this.dialogSession) this.hud.toast(`Auftrag erfüllt: ${q.title}`, 3.5);
    // Hauptgeschichte: nächstes Kapitel startet von selbst
    this.after(() => this.startAutoChapters(q), 3200);
    if (q.id === 'k5') this.after(() => this.storyAwakening(), 2400);
    // 6.0: das Ende der drei Akte ist die Entscheidung über die Krone (Gespräch mit Gerstenkorn)
    // Der Abspann wartet, bis Gerstenkorn ausgeredet hat (stepChapterCards); der Merker übersteht auch ein Beenden mitten im Gespräch
    if (q.id === 'a3_epilog') s.progress.flags.abspann = true;
    // 4.7E: letztes Kapitel der Hauptkampagne – kein Abspann, sondern der offene Horizont
    if (q.campaign === 7) this.after(() => this.openHorizon(), 3600);
    audio.play('questDone');
    // im Gespräch steht der Abschluss schon unter dem Text
    if (!this.dialogSession) this.overlay.showBanner(q.main ? 'Kapitel abgeschlossen!' : 'Auftrag erfüllt!', q.title);
    this.grantXp(q.reward.xp, q.reward.fame);
  }

  /** Kapitel, die nach einem Auftrag (oder beim Laden) von selbst beginnen */
  private startAutoChapters(after?: QuestDef): QuestDef[] {
    const s = this.save;
    const qs = this.quests, out: QuestDef[] = [];
    if (!s || !qs) return out;
    // 4.9: entfallene Aufträge (alte Schaluppen-Startquest bei Ilse) räumen; Stände ohne Team bekommen den Rat der Gesandten direkt,
    // sobald sie in der geteilten Welt sind (auch Stände vor 4.7A ohne Einführung)
    if (!after) {
      retireQuests(s.progress);
      if (!this.teamId() && !qs.isActive('rat') && !qs.isDone('rat') && !isPrivate(s.progress.instance ?? legacyInstance())) qs.accept('rat');
    }
    for (const n of QUESTS) {
      if (!n.auto || !n.after || (after && n.after !== after.id)) continue;
      // 4.7E: Kapitel anderer Teams beginnen nie
      if (n.team && n.team !== this.teamId()) continue;
      if (!s.progress.done.includes(n.after) || qs.isActive(n.id) || qs.isDone(n.id)) continue;
      qs.accept(n.id);
      out.push(n);
      // 6.0: ein neues Kapitel der drei Akte rückt an die erste Stelle; stille Kapitel (Gespräch führt direkt weiter) zeigen nur ihren Namen
      if (n.act) qs.setTracked(null);
      this.refreshDigs();
      this.persist();
      if (!n.quiet) this.chapterCards.push(this.story.card(n, qs.introOf(n), after && !this.dialogSession ? after : undefined));
      else this.quietChapter = n;
    }
    this.stepChapterCards();
    return out;
  }

  /** 6.0: wartende Story-Tafel zeigen, sobald das Spiel ruhig läuft (0,5-s-Takt und nach Gesprächen) */
  private stepChapterCards(): boolean {
    if (!this.save || !this.state.is('play') || this.world.prologueRunning || this.world.raid || this.world.threat > 0.2) return false;
    if (this.save.progress.flags.abspann) { this.ending(); return true; }
    if (this.quietChapter && !this.chapterCards.length) { const q = this.quietChapter; this.quietChapter = null; showPlaque(q.title, chapterLabel(q.id), { dur: 4.5, force: true }); }
    if (!this.chapterCards.length) return false;
    const c = this.chapterCards.shift()!;
    audio.play('horn');
    this.state.set('pause');
    this.menus.showStory(c.title, c.text, () => {
      this.resume();
      if (c.act) { audio.director?.sting('conquest'); showPlaque(ACTS[c.act].title, `Akt ${ACTS[c.act].roman}`, { dur: 6, force: true }); }
    }, c.kicker, c.art);
    return true;
  }

  /** Faji-Erwachen als Story-Moment (Kapitel 5) */
  private storyAwakening() {
    const s = this.save;
    if (!s) return;
    const branch = (Object.keys(BRANCHES) as Branch[]).filter((b) => !s.skills.awakened.includes(b)).sort((a, b) => branchPoints(s.skills.learned, b) - branchPoints(s.skills.learned, a))[0];
    if (branch) this.checkAwakening(branch);
  }

  /** Abspann nach der Entscheidung über die Krone (6.0); die Welt bleibt offen */
  private ending() {
    const s = this.save;
    if (!s) return;
    delete s.progress.flags.abspann;
    audio.play('win');
    this.showPlayer();
    const c = this.story.ending(), done = () => { this.resume(); this.overlay.showBanner('Ende der Hauptgeschichte', 'Die Welt bleibt offen: Legenden, Revanchen, Schätze und Aufträge warten.'); };
    if (this.state.is('play')) this.state.set('pause');
    this.menus.showStory(c.title, c.text, done, c.kicker, c.art);
    this.persist();
  }

  /** Name, Rang und Stufe im HUD (6.0: mit dem Titel aus der Entscheidung über die Krone) */
  private showPlayer(rank?: string, level?: number) {
    const p = this.save?.player;
    if (!p) return;
    this.hud.setPlayer(p.name, [this.story.title() || FACTION_LABELS[p.faction], rank ?? rankName(p.faction, p.fame), `Stufe ${level ?? p.level}`].join(' · '));
  }

  /** Grabstellen: Schatz-Aufträge und gefundene Schatzkarten */
  private refreshDigs() {
    if (!this.save || !this.quests) return;
    this.world.setDigs([...this.quests.treasureIslands(), ...this.save.progress.maps]);
  }

  /** Gespräch zu Fuß: Anime-Dialogfenster mit Schreibmaschinentext und Antworten */
  private talkTo(npc: TownNpcDef) {
    const qs = this.quests;
    if (!qs || !this.save || !this.state.is('play')) return;
    this.justDone = [];
    // Stadtbewohner: wer hier spricht, ist in Ankerglück angekommen; Dorfbewohner melden nur das Gespräch
    if (TOWN_NPCS.some((n) => n.id === npc.id)) this.questEvent({ type: 'enter', island: 'ankerglueck' });
    this.openDialog(npc, { look: this.world.talkLook(npc.id) });
  }

  /** 6.0: Hafenmeister oder Offizier an Deck haben etwas zu sagen (Schritt der Geschichte); `after` = danach (Tresen-Fenster, Kartentisch) */
  private talkStory(who: string, after?: () => void) {
    const p = this.story.person(who);
    if (!p || !this.quests || !this.save) { after?.(); return; }
    this.justDone = [];
    this.openDialog(p.npc, { look: p.look, face: p.face, after });
  }

  /**
   * Gespräch öffnen. Steht mit der Person eine Szene der Geschichte an, schließt erst ihr letzter Knoten den Auftragsschritt ab (Abbrechen geht
   * jederzeit, die Szene beginnt dann neu); alle anderen Aufträge zählen das Ansprechen sofort.
   */
  private openDialog(npc: DialogNpc, o: { look?: CharacterLook | null; face?: string; after?: () => void } = {}) {
    const qs = this.quests!, save = this.save!, scene = this.story.sceneFor(npc.id);
    this.dialogGoals.clear();
    for (const p of save.progress.quests) this.dialogGoals.set(p.id, p.step);
    this.questEvent({ type: 'talk', npc: npc.id }, scene ? (id) => id !== scene.q.id : undefined);
    const done = this.justDone ?? [];
    this.justDone = null;
    if (!this.state.is('pause')) this.state.set('pause');
    this.dialogNpc = npc;
    this.dialogAfter = o.after ?? null;
    this.dialogSession = new DialogSession({
      npc, done, scene, facts: this.story.facts(npc.id === OFFICER_ID ? this.story.role() : undefined),
      offers: () => qs.available(npc.id),
      running: () => save.progress.quests.map((p) => QUEST_BY_ID[p.id]).filter((q) => q && q.giver === npc.id).map((q) => ({ q, step: qs.step(q.id)?.text ?? '' })),
      introOf: (q) => qs.introOf(q),
      rewardText: (q) => this.rewardText(q),
      accept: (id) => this.acceptQuest(id),
    });
    const talk = this.world.talk;
    this.dialogUi.show(this.dialogSession.start(), (id) => this.dialogChoose(id), () => this.endDialog(), {
      id: o.face ?? npc.id, look: o.look,
      self: { name: save.player.name, title: 'Kapitän', look: this.displayLook() },
      stage: { line: (c, sec) => talk.line(c, sec), hush: () => talk.hush(), answers: (m, turn) => talk.answers(m, turn) },
    });
  }

  private dialogChoose(id: string) {
    const s = this.dialogSession, npc = this.dialogNpc;
    if (!s || !npc) return;
    const r = s.choose(id);
    if ('end' in r) { this.endDialog(); return; }
    if ('shop' in r) {
      this.dialogUi.hide();
      this.menus.dialogExit = () => this.endDialog();
      // aus dem Laden zurück ins Gespräch
      const back = () => { this.menus.hide(); this.dialogUi.show(s.menu(), (c) => this.dialogChoose(c), () => this.endDialog()); };
      const town = TOWN_NPCS.find((n) => n.id === npc.id);
      if (r.table) this.menus.showTavern(back);
      else if (town?.shop === 'tavern') this.menus.showDialog(town);
      else if (town) this.menus.openShop(town, back);
      else back();
      return;
    }
    this.dialogUi.set(r.view);
  }

  private endDialog() {
    this.world.endTalk();
    this.dialogUi.hide();
    this.dialogSession = null;
    this.dialogNpc = null;
    this.menus.hide();
    const after = this.dialogAfter;
    this.dialogAfter = null;
    // 4.7E: der Bürgermeister hat in den Ratssaal geführt – der Rat der Gesandten tagt
    if (this.takeCouncilDue()) { this.openCouncil(after ?? undefined); return; }
    this.followGoal();
    if (after) { after(); return; }
    this.resume();
    this.stepChapterCards();
  }

  /**
   * 6.0: Ein Gespräch hat einen Auftrag gebracht oder weitergeführt: genau der wird verfolgt, sein Ziel steht damit von selbst auf Insel- und
   * Weltkarte, Minikarte und Kompass. Ein eigener Wegpunkt des Spielers ist ein getrenntes Feld und bleibt unberührt.
   */
  private followGoal() {
    const s = this.save, qs = this.quests;
    if (!s || !qs) return;
    const moved = s.progress.quests.filter((p) => this.dialogGoals.get(p.id) !== p.step);
    this.dialogGoals.clear();
    if (!moved.length) return;
    const next = moved.find((p) => QUEST_BY_ID[p.id]?.act) ?? moved[moved.length - 1];
    qs.setTracked(next.id);
    this.persist();
    const step = qs.step(next.id), g = this.story.goal(), pos = this.world.playerPos;
    if (!step) return;
    // der Name steht oft schon im Auftragstext („Sprich mit Hafenmeister Lotblei …“): dann nur Entfernung und Richtung
    const named = g?.name && !step.text.includes(g.name.split(' ').pop()!) ? `${g.name}, ` : '';
    const at = g ? `${named}${fmtDist(Math.hypot(g.x - pos.x, g.z - pos.z))} nach ${headingWord(g.x - pos.x, g.z - pos.z)}` : '';
    this.after(() => { if (this.state.is('play')) this.hud.toast(`${stepText(step, next.count)}${at ? ` · ${at}` : ''}`, 5); }, 700);
  }

  // ---------- Inventar ----------

  private closeInventory() {
    this.inventoryUi?.dispose();
    this.inventoryUi = null;
    this.stage?.releaseKit();
    undressEditorStage(this.stage);
    this.stage = null;
    this.useWorldView();
    this.renderer.resize();
    this.state.set('play');
    this.input.flush();
    this.loop.resetClock();
  }

  /** Inventar (Taste I): Figur im 3D-Fenster, Ausrüstung, Werte, Raster und Schnellleiste */
  openInventory() {
    const s = this.save;
    if (!s || !this.assets || !this.state.is('play') || this.inventoryUi) return;
    this.menus.hide();
    ensureGear(s.gear);
    const stage = new SkillStage();
    this.stage = stage;
    const style = () => this.activeStyle();
    stage.show(this.assets, this.displayLook(), style(), this.world.actionStyle);
    this.renderer.setView(stage.scene, stage.camera);
    this.renderer.setEffectSources(null, stage.focus);
    this.state.set('editor');
    const g = s.gear;
    const wl = () => WEAPON_LINES[s.player.style];
    const rar = (r: keyof typeof RARITY) => RARITY[r].col;
    const items = (): InvItem[] => {
      const out: InvItem[] = [];
      HEADS.forEach((h) => { if (g.heads!.includes(h.id)) out.push({ key: `head:${h.id}`, cat: 'head', name: h.n, icon: HEAD_ICON, color: rar(h.rarity), desc: h.d, stat: '', equipped: g.head === h.id }); });
      ARMOR.forEach((a, i) => { if (i <= g.armor) out.push({ key: `armor:${i}`, cat: 'armor', name: a.n, icon: a.icon, color: '#8AA0B8', desc: `Rüstungsstufe ${i + 1}`, stat: `+${a.hp} Leben`, equipped: armorEq(g) === i }); });
      WEAPONS.forEach((w, i) => { if (i <= g.weapon) out.push({ key: `weapon:${i}`, art: `weapon:${s.player.style}:${i}`, cat: 'weapon', name: wl().names[i] ?? w.n, icon: wl().icon, color: w.col, desc: `Waffenstufe ${i + 1}`, stat: wl().stat(w, i), equipped: weaponEq(g) === i }); });
      GEAR.forEach((d) => { if (g.owned!.includes(d.id)) out.push({ key: `gear:${d.id}`, cat: d.slot, name: d.n, icon: d.icon, color: rar(d.rarity), desc: d.d, stat: '', equipped: g.worn![d.slot] === d.id }); });
      for (const id of g.loot ?? []) {
        const d = lootDef(id);
        if (d) out.push({ key: `loot:${id}`, cat: catOf(d), name: d.n, icon: LOOT_ICON[catOf(d)], color: rar(d.rarity!), desc: `${RARITY[d.rarity!].n} · ${d.d}`, stat: setLine(d, g), equipped: g.outfit?.[catOf(d)] === id });
      }
      g.trinkets.forEach((id) => { const t = TRINKET_BY_ID[id]; if (t) out.push({ key: `trinket:${id}`, cat: 'trinket', name: t.n, icon: '📿', color: rar(t.rarity), desc: `${RARITY[t.rarity].n}er Talisman`, stat: t.d, equipped: g.trinket === id }); });
      bagConsumables(g).forEach(({ def, n }) => out.push({ key: `cons:${def.id}`, cat: 'cons', name: def.n, icon: def.icon, color: def.color, desc: def.d, stat: `Abklingzeit ${def.cd} s`, equipped: false, count: n, cid: def.id }));
      return out;
    };
    const overrideFor = (key: string): Partial<typeof g> | null => {
      const [kind, id] = key.split(':');
      if (kind === 'head') return { head: id };
      if (kind === 'armor') return { armorEq: +id };
      if (kind === 'weapon') return { weaponEq: +id };
      if (kind === 'trinket') return { trinket: id };
      if (kind === 'gear' && GEAR_BY_ID[id]) return { worn: { ...g.worn, [GEAR_BY_ID[id].slot]: id }, outfit: GEAR_BY_ID[id].slot === 'offhand' ? g.outfit : { ...g.outfit, [GEAR_BY_ID[id].slot]: null } };
      if (kind === 'loot') {
        const d = lootDef(id);
        if (!d) return null;
        const c = catOf(d);
        return { outfit: { ...g.outfit, [c]: id }, head: c === 'head' ? null : g.head, worn: c === 'hands' || c === 'legs' || c === 'feet' ? { ...g.worn, [c]: null } : g.worn };
      }
      return null;
    };
    const refreshLook = () => { this.world.updatePlayer(this.displayLook(), style()); stage.show(this.assets!, this.displayLook(), style(), this.world.actionStyle); };
    const apply = () => { this.applyPower(); this.persist(); refreshLook(); this.inventoryUi?.refresh(); };
    const host: InventoryHost = {
      items,
      equipped: () => {
        const h = headEq(g), wi = weaponEq(g), ai = armorEq(g), t = g.trinket ? TRINKET_BY_ID[g.trinket] : null;
        const none = null;
        const lootView = (c: GearCat) => { const d = lootDef(g.outfit?.[c]); return d && g.loot?.includes(d.id) ? { name: d.n, icon: LOOT_ICON[c], color: rar(d.rarity!) } : none; };
        const worn = (slot: GearSlot) => { const d = wornGear(g).find((x) => x.slot === slot); return d ? { name: d.n, icon: d.icon, color: rar(d.rarity) } : none; };
        return {
          hands: lootView('hands') ?? worn('hands'), legs: lootView('legs') ?? worn('legs'), feet: lootView('feet') ?? worn('feet'), offhand: lootView('offhand') ?? worn('offhand'),
          shoulder: lootView('shoulder'), chest: lootView('chest'), cloak: lootView('cloak'), mainhand: lootView('mainhand'),
          head: lootView('head') ?? (h ? { name: h.n, icon: HEAD_ICON, color: rar(h.rarity) } : none),
          armor: { name: ARMOR[ai].n, icon: ARMOR[ai].icon, color: '#8AA0B8' },
          weapon: { name: wl().names[wi] ?? WEAPONS[wi].n, icon: wl().icon, color: WEAPONS[wi].col },
          trinket: t ? { name: t.n, icon: TRINKET_ICON, color: rar(t.rarity) } : none,
        };
      },
      stats: (key) => {
        const cur = this.playerStats();
        const ov = key ? overrideFor(key) : null;
        return { cur, next: ov ? this.playerStats(ov) : null };
      },
      bar: () => (g.bar ?? []).map((id) => { const d = id ? CONSUMABLE_BY_ID[id] : null; return d ? { id: d.id, name: d.n, icon: d.icon, color: d.color, count: itemCount(g, d.id) } : null; }),
      gold: () => s.player.gold,
      turn: (dx, dy) => stage.rotate(dx, dy),
      aura: (color) => stage.setAura(color),
      equip: (key) => {
        const [kind, id] = key.split(':');
        if (kind === 'head') { g.head = id; g.outfit!.head = null; }
        else if (kind === 'loot') wearLoot(g, id);
        else if (kind === 'armor') g.armorEq = +id;
        else if (kind === 'weapon') g.weaponEq = +id;
        else if (kind === 'trinket') g.trinket = id;
        else if (kind === 'gear' && GEAR_BY_ID[id]) { g.worn![GEAR_BY_ID[id].slot] = id; if (GEAR_BY_ID[id].slot !== 'offhand') g.outfit![GEAR_BY_ID[id].slot as GearCat] = null; }
        else return;
        // 4.9.8a: Ausrüsten klingt nach dem Stück – Waffen, Rüstung und Helme metallisch, sonst Leder und Stoff
        audio.play(kind === 'weapon' || kind === 'armor' || kind === 'head' ? 'equipMetal' : 'equip');
        apply();
      },
      unequip: (slot: SlotId) => {
        if ((GEAR_CATS as string[]).includes(slot)) { g.outfit![slot as GearCat] = null; clearOld(g, slot as GearCat); }
        if (slot === 'head') g.head = null;
        else if (slot === 'trinket') g.trinket = null;
        else if ((GEAR_SLOTS as string[]).includes(slot)) g.worn![slot as GearSlot] = null;
        else if (!(GEAR_CATS as string[]).includes(slot)) return;
        audio.play('switch');
        apply();
      },
      use: (cid) => { this.useItem(cid); this.inventoryUi?.refresh(); },
      setBar: (slot, cid) => {
        const bar = g.bar!;
        if (cid) for (let i = 0; i < bar.length; i++) if (bar[i] === cid) bar[i] = null;
        bar[slot] = cid;
        this.persist();
      },
      close: () => this.closeInventory(),
    };
    this.inventoryUi = new InventoryScreen(this.uiRoot, host);
    // 6.0: dasselbe Achterdeck wie im Charakter-Editor (auf Abruf; die Figur steht schon, der Hafen blendet ein)
    void dressEditorStage(stage, false, (t) => this.renderer.uploadTexture(t), () => this.stage === stage && this.state.is('editor'), () => !this.state.is('editor'));
  }

  /** Auftragsbuch (Taste L); 4.7E: mit Reiter „Krieg“ (Live-Einsätze des Teams) und der Hauptkampagne */
  openQuestLog(tab: 'laufend' | 'erledigt' | 'krieg' = 'laufend') {
    const s = this.save, qs = this.quests;
    if (!s || !qs || !this.state.is('play') || this.questLog) return;
    this.state.set('pause');
    const close = () => {
      this.questLog?.dispose();
      this.questLog = null;
      this.resume();
    };
    this.questLog = new QuestLog(this.uiRoot, {
      qs, progress: s.progress,
      giverName: (id) => castName(id) || id,
      onTrack: (id) => { qs.setTracked(id); delete s.progress.flags.trackWar; this.persist(); this.hud.toast('Auftrag wird verfolgt.', 1.6); },
      onClose: close,
      tab,
      war: () => this.warQuestViews(),
      onTrackWar: (id) => { s.progress.flags.trackedWar = id; s.progress.flags.trackWar = true; this.persist(); this.updateRadioTrack(); this.hud.toast('Kriegseinsatz wird verfolgt – der Kompass zeigt hin.', 2); },
      campaign: this.campaignView(),
    });
  }

  /** Schwebende Zeichen (!/?) und die Aufforderung „E · Sprechen“ über Gesprächspartnern in der Nähe */
  private updateNpcMarkers() {
    const qs = this.quests, save = this.save;
    const foot = this.state.is('play') && this.world.mode === 'foot' && !this.dialogUi.isOpen && !!qs && !!save;
    if (!foot) { this.markers.update([], null, ''); return; }
    const pos = this.world.playerPos;
    const list = this.world.talkables(pos.x, pos.z, 30);
    const key = this.input.keyLabel(this.input.getKeyBindings().talk[0] ?? 'KeyE');
    const marks: NpcMark[] = list.map(({ npc, dist }, i) => {
      const d = npc.townDef!;
      const mark = qs!.available(d.id).length ? '!' : save!.progress.quests.some((p) => { const st = qs!.step(p.id); return st?.type === 'talk' && st.npc === d.id; }) ? '?' : '';
      const p = this.markPos.get(d.id) ?? new Vector3();
      this.markPos.set(d.id, p);
      p.copy(npc.char.holder.position).y += 2.5;
      return { id: d.id, name: d.name, pos: p, mark, near: i === 0 && dist < 3.2 };
    });
    // Offizier an Deck, der etwas zu sagen hat (auch wenn er am Steuerrad steht und dort „Ans Steuer“ angeboten wird)
    const of = this.world.officerNear() ? this.story.waiting(OFFICER_ID) : null, os = of && this.world.officerSpot(of.uid);
    if (of && os) {
      const p = this.markPos.get(OFFICER_ID) ?? new Vector3();
      this.markPos.set(OFFICER_ID, p);
      marks.push({ id: OFFICER_ID, name: of.name, pos: p.set(os.x, os.y + 2.5, os.z), mark: '?', near: true });
    }
    this.markers.update(marks, this.world.camera, key);
  }

  /** Gespräch aus dem Hafenmenü (Spiel ist schon pausiert) */
  talkInHarbor(npc: TownNpcDef) {
    if (!this.quests) return;
    this.justDone = [];
    // wer im Hafen mit den Leuten spricht, ist in Ankerglück angekommen
    this.questEvent({ type: 'enter', island: 'ankerglueck' });
    // 6.0: steht eine Szene der Geschichte an, spielt sie auch hier (danach zurück ins Hafenmenü)
    if (this.story.waits(npc.id)) { const back = this.menus.dialogExit; this.menus.hide(); this.openDialog(npc, { look: this.world.talkLook(npc.id), after: back }); return; }
    this.questEvent({ type: 'talk', npc: npc.id });
    const done = this.justDone;
    this.justDone = null;
    this.menus.showDialog(npc, done);
  }

  private openHarbor(def: IslandDef) {
    if (!this.state.is('play')) return;
    // Schwarzmarkt (Schmugglerhäfen, 4.3B): keine Macht führt hier Aufsicht – kein Tarif, keine Kontrolle, keine Hafensperre.
    // Herr des Hafens ist der aktuelle Besitzer (4.5A: Inseln wechseln im Krieg der Mächte den Besitzer)
    const fid = profileOf(def).blackMarket ? null : this.world.ownerFaction(def) ?? (def.marine ? 'marine' : null);
    // Hafensperre: wer bei einer Macht verfemt ist (Ansehen ≤ −60), darf in ihren Häfen nicht anlegen
    if (fid && this.tariff(fid).closed) {
      this.hud.toast(`${FACTIONS[fid].name} hat den Hafen von ${def.name} für dich gesperrt. Mehr Ansehen oder ein Freihafen hilft.`, 5);
      return;
    }
    this.harborFid = fid;
    this.harborDef = def;
    this.chartFrom(def, 'Anlegen');
    this.afterDocking(def);
    // 6.0: trotz der Sperre festgemacht: Lohn für den Durchbruch, einmal je Blockade
    const run = this.world.seaEvents?.director.runBlockade(def.id);
    if (run && this.save) {
      const B = BLOCKADE_RUN, gold = Math.round(B.gold * run.dangerTier * this.goldMult(true));
      this.save.player.gold += gold;
      const u = (this.save.progress.unlocks ??= emptyUnlocks());
      u.shards = Math.min(9999, u.shards + B.shards);
      if (fid) { this.shiftStanding(fid, B.standing); this.addHonor(fid, B.honor); }
      this.grantXp(B.xp + run.level * 14, B.fame);
      this.overlay.showBanner('Blockadebrecher!', `${def.name} jubelt: +${fmtInt(gold)} Gold · ${B.shards} Relikt-Splitter · Ruhm +${B.fame}${fid ? ` · ${FACTIONS[fid].name} +${B.standing} Ansehen` : ''}`);
      audio.play('win');
    }
    if (this.world.seaEvents?.director.blockadeOf(def.id)) this.hud.toast(`Blockade vor ${def.name}: alle Handelspreise sind doppelt so hoch, die Schnellreise hierher ist gesperrt – bis jemand die Blockade bricht.`, 6);
    audio.play('bell');
    this.state.set('pause');
    this.menus.showHarbor('', def);
  }

  // ---------- Belagerungs-Raids ----------

  /** Taste an der Küste einer Festungsinsel: Belagerung vorbereiten (Marine mit hohem Dienststatus: sicherer Hafen statt Kampf) */
  private openRaidRequest(def: IslandDef) {
    const s = this.save;
    if (!s || !this.state.is('play') || this.world.raid) return;
    // 4.7E: die Festungen des eigenen Teams sind sichere Häfen – nie ein Raid gegen das eigene Team
    const team = this.teamId();
    if (team && (def.factionId === team || this.world.ownerFaction(def) === team)) {
      this.hud.toast(`${def.name} ist eine Festung deines Teams (${FACTIONS[team].name}) – hier wird nicht gekämpft. Werft, Rast und Truppen stehen dir offen.`, 5);
      this.openHarbor(def);
      return;
    }
    const access = raidAccess(def.factionId ?? 'marine', { marineStanding: s.progress.standing?.marine ?? 0, occupied: this.occupation.occupied(def.id) });
    if (access.safeBase) { this.hud.toast(access.reason, 4); this.openHarbor(def); return; }
    audio.play('bell');
    this.state.set('pause');
    this.menus.showRaid(def);
  }

  /** Daten für das Briefing-Menü */
  raidBriefing(def: IslandDef) {
    // 4.9.8c-13: die Wachflotte (Klassen 4 – 6) lädt schon, während die Lage-Tafel offen ist (nie ein Alt-Modell beim Start)
    for (const t of [4, 5, 6]) Ship.spawnReady(t);
    const s = this.save;
    if (!s) return null;
    const own = Math.min(ESCORT_MAX, this.fleetCmd.atSea().length);
    return {
      access: raidAccess(def.factionId ?? 'marine', { marineStanding: s.progress.standing?.marine ?? 0, occupied: this.occupation.occupied(def.id) }),
      conquests: this.occupation.conquests(def.id),
      own, mercSlots: mercenarySlots(own, 0), price: MERCENARY_ESCORT_PRICE, max: ESCORT_MAX,
      level: def.level ?? 15, playerLevel: s.player.level, firstClear: !s.progress.flags[`raidwon_${def.id}`],
    };
  }

  /** Belagerung beginnen. Liefert eine Fehlermeldung oder null; bei Erfolg geht das Spiel weiter (Seeschlacht) */
  beginRaid(def: IslandDef, mercs: number): string | null {
    const s = this.save;
    const b = this.raidBriefing(def);
    if (!s || !b) return 'Kein Spielstand.';
    if (!b.access.allowed) return b.access.reason;
    const m = Math.max(0, Math.min(mercs, b.mercSlots));
    const cost = m * b.price;
    if (s.player.gold < cost) return 'Nicht genug Gold für die Söldner.';
    const fid = def.factionId ?? 'marine';
    // 4.92: gemeinsame Belagerung – hat ein Gruppenmitglied eben dieselbe Festung belagert, dieselbe Instanz (gleicher Startwert, gleiche Festung,
    // dieselben Gegner über das geteilte Register); sonst eine neue, die in einer Gruppe gleich an alle geht
    const offer = this.raidInvite(def.id);
    // 6.0: der Grundriss steht vorher fest (Angriffskarte im Raid-Planer), nur der Versuch ist neu
    const seed = offer ? offer.seed : siegeSeed(this.siegePlotOf(def), s.meta.created + s.meta.playTime);
    const raidInstanceId = raidInstanceOf(def.id, seed);
    const ctx = createRaidContext({ raidInstanceId, factionId: fid, seed, leaderPlayerId: this.localPlayerId, escorts: b.own, mercenaries: m, flagshipId: this.world.ship.entityId });
    const party = (this.mmo?.partySize ?? 0) > 1;
    if (party || offer) ctx.shared = true;
    s.player.gold -= cost;
    this.menus.hide();
    this.resume();
    const owned = () => ({ gear: [...(s.gear.loot ?? []), ...(s.progress.unlocks?.bossLoot ?? [])], sails: s.progress.unlocks?.sails ?? [], ornaments: s.progress.unlocks?.ornaments ?? [] });
    if (!this.world.startRaid(def, ctx, { level: b.level, playerId: this.localPlayerId, firstClear: b.firstClear, conquestsBefore: this.occupation.conquests(def.id), owned })) { s.player.gold += cost; return 'Die Belagerung kann gerade nicht beginnen.'; }
    // 4.92: die Gruppe einladen (Startwert und Insel); wer folgt, kämpft in derselben Instanz
    if (ctx.shared && !offer) { const p = this.world.playerPos; this.mmo?.share('raid', raidShareRef(def.id, seed), 1, p.x, p.z); }
    if (offer) this.hud.toast(`Gemeinsame Belagerung mit ${offer.name}: dieselbe Festung, dieselben Gegner.`, 4);
    // Ein Angriff auf das Marine-Hauptquartier macht die Marine zum Feind
    if (fid === 'marine') this.shiftStanding('marine', -MARINE_RAID_PENALTY);
    this.persist();
    return null;
  }

  /** Belagerung zu Ende (Sieg oder Rückzug): Lohn und Folgen; die Welt ist schon wiederhergestellt */
  private raidEnded(info: RaidEnd) {
    const s = this.save;
    this.raidView = null;
    this.raidPanel.update(null);
    // das Wetter der Region gilt wieder (für die Belagerung war es auf „bewölkt“ gestellt)
    this.enterRegion(this.region);
    if (!s) return;
    const def = this.world.islandDefs.find((d) => d.id === info.defId);
    const name = def?.name ?? 'Die Festung';
    if (info.outcome === 'victory' && info.reward) {
      const r = info.reward;
      s.player.gold += r.gold;
      this.grantXp(r.xp, r.fame);
      const firstWin = !s.progress.flags[`raidwon_${info.defId}`];
      s.progress.flags[`raidwon_${info.defId}`] = true;
      this.milestone(`raid_${info.defId}`);
      // 4.9.8c-6: Raid-Endboss – Galionsfigur, Effekt oder Gold-Fassung (persönlicher Wurf)
      this.cosmeticDrop('raidBoss', 5200);
      this.socketDrop('raidboss', 7400);
      // Marine-Hauptquartier erobert: die Marine ist dein erbitterter Feind
      if (info.factionId === 'marine') s.progress.standing.marine = -100;
      // Persönliche Beute dieses Spielers (jeder Teilnehmer hat seinen eigenen Wurf) und die Besatzung der Insel
      const mine = info.loot.find((l) => l.participantId === this.localPlayerId);
      if (mine) this.applyRaidLoot(mine);
      // 6.0: erst die Wahl entscheidet über Besatzung oder Plünderung („Festung erobert!“, `stepChoice`)
      this.lastSiege = { end: info, loot: mine ?? null };
      this.choiceT = 2.6;
      this.raidCmd.fortressTaken(info.defId, { first: firstWin, batteries: info.batteries, down: info.downed.length });
      this.overlay.showBanner(`${name} erobert!`, `+${r.gold.toLocaleString('de-DE')} Gold · +${r.xp.toLocaleString('de-DE')} Erfahrung${info.route ? ` · Route ${info.route}` : ''}`);
      audio.play('win');
      audio.director?.sting('conquest');
    } else this.hud.toast(`Rückzug von ${name}: deine Flotte kehrt um. Die Festung steht noch.`, 4);
    this.persistNow();
  }

  /** Die persönliche Beute des Spielers anwenden: Gold, Erfahrung, Boss-Stücke (ins Beutel und angelegt, falls besser), Segel und Verzierungen (dauerhaft) */
  private applyRaidLoot(l: PersonalLoot) {
    const s = this.save;
    if (!s) return;
    ensureLoot(s.gear);
    s.progress.unlocks ??= emptyUnlocks();
    const u = s.progress.unlocks;
    for (const it of l.items) {
      switch (it.kind) {
        case 'gold': s.player.gold += it.amount ?? 0; break;
        case 'xp': this.grantXp(it.amount ?? 0, 0); break;
        case 'gear': { const d = EQUIP_BY_ID[it.id]; if (d) { grantLoot(s.gear, d); if (!u.bossLoot.includes(it.id)) u.bossLoot.push(it.id); } break; }
        case 'warlord': { const d = EQUIP_BY_ID[it.id]; if (d) grantLoot(s.gear, d); break; }
        case 'seal': { const f = it.id.replace('seal:', '') as FactionId; u.seals[f] = Math.min(999, (u.seals[f] ?? 0) + (it.amount ?? 0)); break; }
        case 'shard': u.shards = Math.min(9999, u.shards + (it.amount ?? 0)); break;
        case 'sail': if (!u.sails.includes(it.id)) u.sails.push(it.id); break;
        case 'ornament': if (!u.ornaments.includes(it.id)) u.ornaments.push(it.id); break;
      }
    }
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
  }

  /** Banner oben in der Mitte: Rückeroberung (immer, solange sie droht) oder die nächste besetzte Insel in der Nähe */
  private refreshOccBanner() {
    if (!this.state.is('play') || this.world.raid) { this.occBanner.update(null); return; }
    const views = this.occupation.views();
    if (!views.length) { this.occBanner.update(null); return; }
    const pos = this.world.playerPos;
    let best: (typeof views)[number] | null = null, bd = Infinity;
    for (const v of views) {
      const d = this.world.islandDefs.find((x) => x.id === v.islandId);
      if (!d) continue;
      const dist = Math.hypot(d.x - pos.x, d.z - pos.z);
      const warn = v.phase === 'endgame' && v.counter === 'inbound';
      const score = warn ? dist - 1e6 : dist;
      if ((warn || dist < 900) && score < bd) { bd = score; best = v; }
    }
    this.occBanner.update(best);
  }

  /** Besatzung einer Insel für Menüs (Hafen, Werft) */
  islandOccupation(id: string) { return this.occupation.views().find((v) => v.islandId === id) ?? null; }

  /** 6.0: benanntes Meer befahren (data/seaRegions.ts) – beim ersten Mal mit Banner, danach nur der Name; am Rand kein Hin und Her */
  private seaName: string | null | undefined = undefined;
  private enterSea() {
    const s = this.save, { x, z } = this.world.playerPos, r = seaRegionAt(x, z), id = r?.id ?? null;
    if (!s || id === this.seaName) return;
    const first = this.seaName === undefined;
    if (!first && !r) { const old = SEA_REGION_DEFS.find((q) => q.id === this.seaName); if (old && Math.hypot(x - old.x, z - old.z) < old.r + 160) return; }
    this.seaName = id;
    if (first || !r) return;
    const key = `meer_${r.id}`;
    if (s.progress.flags[key]) { this.hud.toast(r.name, 2.5); return; }
    s.progress.flags[key] = true;
    if (r.id !== 'smaragd') { audio.play('horn'); this.overlay.showBanner(r.name, r.info); }
  }

  /** Region betreten: Banner beim ersten Mal, vorherrschendes Wetter, Musik */
  region: RegionDef = BERNSTEINSEE;
  private enterRegion(r: RegionDef) {
    const s = this.save;
    this.region = r;
    const env = this.world.env;
    if (r.weather) { env.weather.auto = false; env.weather.setWeather(r.weather, false); }
    else if (!env.weather.auto) { env.weather.auto = true; env.weather.setWeather('klar', false); }
    if (!s || !this.state.is('play')) return;
    const key = `region_${r.id}`;
    if (!s.progress.flags[key]) {
      s.progress.flags[key] = true;
      if (r.id !== 'bernsteinsee') {
        audio.play('horn');
        this.overlay.showBanner(r.name, `${r.desc ?? ''}${r.level && r.level > s.player.level + 2 ? ` · Empfohlen ab Stufe ${r.level}` : ''}`);
      }
    } else this.hud.toast(r.name, 2.5);
  }

  acceptQuest(id: string) {
    if (!this.quests) return;
    this.quests.accept(id);
    // Schon dort? Dann zählt der Ort sofort
    const step = this.quests.step(id);
    if (step?.type === 'goto') {
      const def = this.world.islandDefs.find((i) => i.id === step.island);
      const pos = this.world.playerPos;
      if (def && Math.hypot(def.x - pos.x, def.z - pos.z) < def.r + 45) this.quests.event({ type: 'enter', island: def.id });
    }
    this.refreshDigs();
    this.persist();
  }

  private enterIsland(def: IslandDef) {
    const s = this.save;
    if (!s) return;
    // nicht erweckter Kristall einer befreiten Ruine wartet weiter
    if (def.kind === 'ruin' && s.progress.flags[`loot_${def.id}`] && !s.progress.flags[`crystal_${def.id}`]) this.world.showCrystal(def.id);
    // Leuchtfeuer: wer an einen Leuchtturm herankommt, entzündet ihn und kartiert die Gewässer ringsum
    if (def.kind === 'lighthouse') this.chartFrom(def, 'Leuchtfeuer');
    const key = `seen_${def.id}`;
    if (!s.progress.flags[key]) {
      s.progress.flags[key] = true;
      showPlaque(def.name, def.info ?? '', { dur: 4.5, force: true });
    } else showPlaque(def.name);
    this.questEvent({ type: 'enter', island: def.id });
  }

  /**
   * Mega-Insel (4.3.6): ein geräumter Bezirk gibt eine Schatztruhe (Gold), Regionalware der Insel und mit Glück einen Relikt-Splitter; der Insel-Kommandant dazu
   * Boss-Siegel der Macht der Insel (beim Kaiser-Atoll der des Sektors), Relikt-Splitter und mit 60 % ein Stück der Kriegsherren-Beute. Der erste Sieg über einen
   * Kommandanten gibt ein Siegel mehr.
   */
  private megaVictory(id: MegaId, name: string, level: number, commander: boolean) {
    const s = this.save;
    if (!s) return;
    const m = MEGA_BY_ID[id];
    const def = this.world.islandDefs.find((i) => i.id === id);
    const sector = sectorAt(def?.x ?? 0, def?.z ?? 0).factionId as PowerId;
    const loot = rollMegaLoot(m, level, commander, sector, Math.random);
    const gold = Math.round(loot.gold * this.goldMult(true));
    s.player.gold += gold;
    this.grantXp(loot.xp, loot.fame);
    const goods = this.takeGoods(loot.goods);
    const u = (s.progress.unlocks ??= emptyUnlocks());
    u.shards = Math.min(9999, u.shards + loot.shards);
    let sealText = '';
    if (loot.seals) {
      const first = !s.progress.flags[`megaboss_${id}`];
      s.progress.flags[`megaboss_${id}`] = true;
      this.milestone(`mega_${id}`);
      const n = loot.seals.n + (first ? 1 : 0);
      u.seals[loot.seals.power] = Math.min(999, (u.seals[loot.seals.power] ?? 0) + n);
      sealText = ` · ${n} Boss-Siegel (${FACTIONS[loot.seals.power].name})${first ? ' · Erster Sieg!' : ''}`;
    }
    if (loot.warlord) this.dropWarlord(1, name);
    audio.play(commander ? 'win' : 'treasure');
    if (commander) this.after(() => this.overlay.showCutin(`${name} besiegt!`, '#E3B04B'), 300);
    this.overlay.showBanner(commander ? `${name} besiegt!` : `Schatztruhe: ${name}`, `+${fmtInt(gold)} Gold · ${goods}${loot.shards ? ` · ${loot.shards} Relikt-Splitter` : ''}${sealText}`);
    this.persist();
    this.inventoryUi?.refresh();
  }

  /**
   * Kaiser-Zitadelle (4.5D): Sieg über den Kaiser. Gold, Erfahrung und viel Ruhm, Regionalware der Insel, Kaiser-Siegel (neue Währung) und Boss-Siegel der
   * Macht, Relikt-Splitter, beim ersten Sieg ein mythischer Bauplan (sonst ein Kaiser-Relikt) und sicher ein Stück der Kriegsherren-Beute.
   */
  private kaiserVictory(id: KaiserId, first: boolean) {
    const s = this.save;
    if (!s) return;
    const k = KAISER_SPEC_BY_ID[id];
    const loot = rollKaiserLoot(id, first, Math.random);
    const gold = Math.round(loot.gold * this.goldMult(true));
    s.player.gold += gold;
    this.grantXp(loot.xp, loot.fame);
    const goods = this.takeGoods(loot.goods);
    const u = (s.progress.unlocks ??= emptyUnlocks());
    u.shards = Math.min(9999, u.shards + loot.shards);
    u.seals[loot.seals.power] = Math.min(999, (u.seals[loot.seals.power] ?? 0) + loot.seals.n);
    u.kaiserSeals = Math.min(999, (u.kaiserSeals ?? 0) + loot.kaiserSeals);
    const relics = (u.kaiserRelics ??= []);
    if (!relics.includes(loot.relic.id)) relics.push(loot.relic.id);
    s.progress.flags[`kaiser_${id}`] = true;
    // 4.7E: Kapitel VI der Hauptkampagne (Kaiser des Erzrivalen)
    this.questEvent({ type: 'kaiser', kaiser: id });
    if (loot.warlord) this.dropWarlord(1, k.boss.name);
    // 4.6E: Meisterschafts-Siegel (erster Sieg), Kaiser-Stand der Talente, nach dem Aufstieg Sternenprüfung bzw. Revanche (kosmischer Punkt)
    {
      const t = this.talentSave();
      const wins: Record<string, number> = {};
      for (const kid of Object.keys(s.world.kaiser ?? {})) wins[kid] = (s.world.kaiser as Record<string, { wins: number }>)[kid]?.wins ?? 0;
      wins[id] = Math.max(1, wins[id] ?? 0);
      syncKaiser(t, wins, u.kaiserRelics ?? []);
      this.milestone(`kaiser_${id}`);
      const cosmic = kaiserWinAscended(t, id);
      if (cosmic) {
        const src = COSMIC_SOURCES.find((c) => c.id === cosmic);
        this.after(() => this.overlay.showBanner('Kosmischer Punkt!', `${src?.label ?? ''} · im Kosmos-Baum einsetzen (Taste N)`), 7800);
      }
      if (!t.ascended && t.kaiserDefeated.length >= 5 && first) this.after(() => this.overlay.showBanner('Der Himmel antwortet …', 'Alle fünf Kaiser sind gefallen – im Talent-Fenster (Taste N) öffnet sich die Aufstiegs-Prüfung.'), 8400);
    }
    // 4.6G: je besiegtem Kaiser ein Stück der Kaiser-Regalia
    this.grantEndgame(6000);
    // 4.9.8c-6: Kaiser-Kosmetik (Königsglut bzw. eine Gold-Fassung) und Meilensteine (erster Kaiser: Blitze, drei: Gekrönter Tod)
    this.cosmeticDrop('kaiser', 9000);
    this.socketDrop('raidboss', 10600, 1.5);
    this.grantMilestoneCosmetics(11800);
    // 6.0: der Thronschatz (Wahl entfällt: der Kaiser kehrt zurück), zählt für die Trophäen-Offiziere
    this.lastSiege = null;
    this.choiceT = 9;
    this.raidCmd.fortressTaken(id, { first, batteries: 2, down: this.world.kaiserDowned });
    // 4.8B: Gruppen-Bonus (zusätzliche Würfel-Beute, mehr Kapitäne = höhere Chance auf Episch/Legendär)
    this.groupBonusLoot(k.boss.name);
    audio.play('victory');
    this.after(() => this.overlay.showCutin(`${k.boss.name} besiegt!`, '#E3B04B'), 300);
    this.overlay.showBanner(`${k.boss.name} besiegt!`, `+${fmtInt(gold)} Gold · ${goods} · ${loot.kaiserSeals} Kaiser-Siegel · ${loot.seals.n} Boss-Siegel (${FACTIONS[loot.seals.power].name}) · ${loot.shards} Relikt-Splitter`);
    this.after(() => this.overlay.showBanner(loot.relic.first ? loot.relic.name : `Kaiser-Relikt: ${loot.relic.name}`, `${loot.relic.info} · Die Zitadelle ruht 45 Minuten.`), 4200);
    this.persist();
    this.inventoryUi?.refresh();
  }

  /** Flaschenpost: Schatzkarte zu einer ruhigen Insel */
  private findBottle() {
    const s = this.save;
    if (!s) return;
    const quest = this.quests?.treasureIslands() ?? [];
    const pool = this.world.islandDefs.filter((i) => (i.kind === 'quiet' || i.kind === 'treasure') && !i.uncharted && !s.progress.maps.includes(i.id) && !quest.includes(i.id));
    if (!pool.length) { s.player.gold += 50; this.hud.toast('Flaschenpost: ein paar Münzen (+50 Gold)', 3); return; }
    const near = pool.filter((i) => Math.hypot(i.x - BERNSTEINSEE.x, i.z - BERNSTEINSEE.z) < BERNSTEINSEE.r);
    const from = near.length && Math.random() < 0.75 ? near : pool;
    const pick = from[Math.floor(Math.random() * from.length)];
    s.progress.maps.push(pick.id);
    audio.play('treasure');
    this.overlay.showBanner('Flaschenpost!', `Eine Schatzkarte – ein X auf ${pick.name}`);
    this.refreshDigs();
    this.persist();
  }

  private dig(island: string) {
    const s = this.save;
    if (!s) return;
    audio.play('dig');
    const i = s.progress.maps.indexOf(island);
    if (i >= 0) {
      s.progress.maps.splice(i, 1);
      s.progress.stats.treasures++;
      const gold = Math.round((120 + Math.random() * 180) * (1 + s.player.level * 0.08) * this.goldMult(true));
      s.player.gold += gold;
      const shard = Math.random() < 0.35;
      if (shard) this.grantTalentBonus(1);
      audio.play('treasure');
      this.overlay.showBanner('Schatz gefunden!', `${gold} Gold${shard ? ' und ein Faji-Splitter (+1 Talentpunkt)' : ''}`);
      this.grantXp(40, 10);
      if (Math.random() < 0.25) this.dropTrinket('gewoehnlich', 0.1);
    } else this.hud.toast('Gefunden!', 2);
    this.questEvent({ type: 'treasure', island });
    this.refreshDigs();
    this.persist();
  }

  private usePotion() { this.useItem('proviant'); }

  /** Gut aus der Schnellleiste oder dem Inventar benutzen: heilt, stärkt oder füllt Faji auf */
  useItem(id: string | null): boolean {
    const s = this.save;
    const def = id ? CONSUMABLE_BY_ID[id] : null;
    if (!s || !def) return false;
    if (def.repair) return this.repairAtSea(def.repair);
    const hp = this.world.playerHp;
    if (this.world.mode !== 'foot') { this.hud.toast(`${def.n}: nur an Land.`); return false; }
    if (itemCount(s.gear, def.id) <= 0) { this.hud.toast(`Kein ${def.n} mehr${def.id === 'proviant' ? ' – Mara verkauft welchen am Markt.' : '.'}`, 3); return false; }
    if ((this.itemCd.get(def.id) ?? 0) > 0 || this.globalCd > 0) return false;
    if (def.heal && !def.buff && !def.faji && hp && hp.hp >= hp.max) { this.hud.toast('Du bist satt und gesund.'); return false; }
    const fj = this.world.faji;
    if (def.faji && !def.heal && fj && fj.faji >= fj.maxFaji - 0.5) { this.hud.toast('Dein Faji ist voll.'); return false; }
    takeItem(s.gear, def.id);
    this.itemCd.set(def.id, def.cd);
    this.globalCd = GLOBAL_ITEM_CD;
    let msg = def.n;
    if (def.heal) {
      const heal = def.heal;
      this.world.healFrac(heal);
      msg = `+${Math.round(Math.min(1, heal) * 100)} % Leben`;
      audio.play('eat');
    }
    if (def.faji && fj) { fj.faji = Math.min(fj.maxFaji, fj.faji + fj.maxFaji * def.faji); msg = `+${Math.round(def.faji * 100)} % Faji`; audio.play('shard'); }
    if (def.buff) {
      this.buffs = this.buffs.filter((b) => b.id !== def.id);
      this.buffs.push({ id: def.id, t: def.buff.dur });
      this.applyPower();
      msg = `${def.n} wirkt ${def.buff.dur} s`;
      audio.play('level', 0.5);
    }
    this.hud.toast(`${def.icon} ${msg} · noch ${itemCount(s.gear, def.id)}`);
    this.inventoryUi?.refresh();
    return true;
  }

  /** Stärkungen und Abklingzeiten ticken lassen (Logikschritt) */
  private tickItems(dt: number) {
    this.globalCd = Math.max(0, this.globalCd - dt);
    for (const [k, v] of this.itemCd) { if (v - dt <= 0) this.itemCd.delete(k); else this.itemCd.set(k, v - dt); }
    if (!this.buffs.length) return;
    let ended = false;
    for (const b of this.buffs) b.t -= dt;
    const before = this.buffs.length;
    this.buffs = this.buffs.filter((b) => b.t > 0);
    if (this.buffs.length !== before) ended = true;
    if (ended) { this.applyPower(); this.hud.toast('Eine Stärkung ist abgeklungen.', 2); }
  }

  /** Schnellleiste für die Anzeige: Gut, Menge, Abklingzeit (Anteil, 1 = gerade benutzt) und Stärkung läuft */
  private itemBarViews() {
    const g = this.save!.gear;
    return (g.bar ?? []).map((id) => {
      const def = id ? CONSUMABLE_BY_ID[id] : null;
      if (!def) return { id: null as string | null, icon: '', name: '', color: '#6a6458', count: 0, cdFrac: 0, ready: false, active: 0 };
      const own = this.itemCd.get(def.id) ?? 0;
      const buff = this.buffs.find((b) => b.id === def.id);
      const count = itemCount(g, def.id);
      return { id: def.id as string | null, icon: def.icon, name: def.n, color: def.color, count, cdFrac: Math.min(1, Math.max(own > 0 ? own / def.cd : 0, this.globalCd > 0 ? this.globalCd / GLOBAL_ITEM_CD * 0.5 : 0)), ready: count > 0 && own <= 0 && this.globalCd <= 0, active: buff && def.buff ? buff.t / def.buff.dur : 0 };
    });
  }

  // ---------- Läden ----------

  /** Ansehen für die Ladentore: beim Hafen der Macht, in der du liegst; sonst das beste Ansehen bei irgendeiner Macht */
  private shopStanding(): number {
    const st = this.save?.progress.standing ?? {};
    return this.harborFid ? st[this.harborFid] ?? 0 : Math.max(0, ...Object.values(st).map((v) => v ?? 0));
  }

  /**
   * Das eine Tor für alle Läden (Anzeige UND Kauf fragen hier): leer = erlaubt, sonst der Grund als Text.
   * Stufe 4 ist nie käuflich (Beute), Stufe 5 nur über die Siegel-Schmiede, Stufe 3 braucht Ansehen beim Hafen.
   */
  gateText(tier: Tier, rank = 0): string {
    const s = this.save;
    if (!s) return '';
    const r = shopGate({ tier, rank, playerRank: rankIndex(s.player.fame), standing: this.shopStanding() });
    if (r.ok) return '';
    if (r.kind === 'rank') return `Rang „${rankName(s.player.faction, FAME_THRESHOLDS[r.needRank])}“ nötig.`;
    if (r.kind === 'rep') return `Ansehen „${repTier(r.needStanding).label}“ bei der Hafenmacht nötig.`;
    if (r.kind === 'beute') return 'Nicht käuflich: das gibt es nur als Beute (Grenzfestungen, Ereignisflotten, Aufträge).';
    return 'Relikte kauft man nicht: sammle Boss-Siegel und lass sie schmieden.';
  }

  /** Siegel und Splitter des Spielers */
  sealPurse(): SealPurse {
    return (this.save!.progress.unlocks ??= emptyUnlocks());
  }

  /** Rezept eines Boss-Stücks samt dem, was fehlt (Anzeige in Schmiede und Kompendium) */
  craftView(itemId: string): { recipe: Recipe; have: { seals: number; shards: number; gold: number; honor: number }; owned: boolean; reason: string } | null {
    const s = this.save, r = recipeOf(itemId);
    if (!s || !r) return null;
    const purse = this.sealPurse();
    const honor = s.progress.reputation?.honor?.[r.factionId] ?? 0;
    const owned = (s.progress.unlocks?.bossLoot ?? []).includes(itemId) || (s.gear.loot ?? []).includes(itemId);
    const chk = craftCheck(r, { gold: s.player.gold, playerRank: rankIndex(s.player.fame), honor, purse, owned });
    return { recipe: r, have: { seals: sealsOf(purse, r.factionId), shards: purse.shards, gold: s.player.gold, honor }, owned, reason: chk.ok ? '' : chk.reason };
  }

  /** Boss-Stück schmieden: Rang, Ehre, Siegel, Splitter und Gold werden geprüft und erst dann bezahlt */
  craftBossPiece(itemId: string): string {
    const s = this.save, v = this.craftView(itemId);
    const d = EQUIP_BY_ID[itemId];
    if (!s || !v || !d) return '';
    if (v.reason) return v.reason;
    payRecipe(v.recipe, this.sealPurse());
    s.player.gold -= v.recipe.gold;
    ensureLoot(s.gear);
    grantLoot(s.gear, d);
    const u = (s.progress.unlocks ??= emptyUnlocks());
    if (!u.bossLoot.includes(itemId)) u.bossLoot.push(itemId);
    audio.play('crack');
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return `${d.n} geschmiedet!`;
  }

  /** Waffe der Stufe 5 (letzter Eintrag von WEAPONS) schmieden */
  craftWeaponView() {
    const s = this.save;
    if (!s) return null;
    const idx = WEAPONS.length - 1;
    const chk = weaponCraftCheck({ gold: s.player.gold, playerRank: rankIndex(s.player.fame), purse: this.sealPurse(), owned: s.gear.weapon >= idx });
    return { index: idx, recipe: WEAPON_RECIPE, reason: chk.ok ? '' : chk.reason };
  }

  craftWeapon(): string {
    const s = this.save, v = this.craftWeaponView();
    if (!s || !v) return '';
    if (v.reason) return v.reason;
    payWeapon(this.sealPurse());
    s.player.gold -= WEAPON_RECIPE.gold;
    s.gear.weapon = v.index;
    delete s.gear.weaponEq;
    audio.play('crack');
    this.applyPower();
    this.world.healPlayer();
    this.persist();
    return `${WEAPON_LINES[s.player.style].names[v.index] ?? WEAPONS[v.index].n} geschmiedet!`;
  }

  /**
   * Beute der Stufe 4 („Kriegsherr“): ein Stück, das der Laden nie verkauft. Fällt mit der übergebenen Chance bei Bossinseln,
   * Raid-Siegen, Seeschlachten und Legenden. Wählt Waffe/Rüstung der Schmiede (falls noch nicht erreicht) oder ein Set-Stück.
   */
  private dropWarlord(chance: number, label: string): boolean {
    const s = this.save;
    if (!s || Math.random() >= chance) return false;
    ensureLoot(s.gear);
    const wi = WEAPONS.findIndex((w) => w.tier === 4), ai = ARMOR.findIndex((a) => a.tier === 4);
    const choices: ('set' | 'weapon' | 'armor')[] = ['set', 'set', 'set', 'set'];
    if (wi >= 0 && s.gear.weapon < wi) choices.push('weapon');
    if (ai >= 0 && s.gear.armor < ai) choices.push('armor');
    const pick = choices[Math.floor(Math.random() * choices.length)];
    let text = '';
    if (pick === 'weapon') { s.gear.weapon = wi; delete s.gear.weaponEq; text = WEAPON_LINES[s.player.style].names[wi] ?? WEAPONS[wi].n; }
    else if (pick === 'armor') { s.gear.armor = ai; delete s.gear.armorEq; text = ARMOR[ai].n; }
    else {
      const d = rollGearByTier(4, s.gear.loot!);
      if (!d || !grantLoot(s.gear, d)) return false;
      text = d.n;
    }
    audio.play('shard');
    this.after(() => this.overlay.showBanner(`Kriegsherren-Beute: ${text}`, `${label} · Stufe 4 (${TIER_DEFS[4].grade})`), 1400);
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return true;
  }

  /** Verbrauchsgut kaufen (Proviant gibt es weiter über buyPotions) */
  buyItem(id: string): string {
    const s = this.save, def = CONSUMABLE_BY_ID[id];
    if (!s || !def) return '';
    const gate = this.gateText(def.tier);
    if (gate) return gate;
    if (itemCount(s.gear, id) >= this.bagMax(def)) return 'Deine Taschen sind voll.';
    const price = this.priceAt(def.price);
    if (s.player.gold < price) return 'Nicht genug Gold.';
    s.player.gold -= price;
    addItem(s.gear, id, 1, this.bagMax(def));
    // erster Kauf: gleich in einen freien Platz der Schnellleiste legen
    const bar = s.gear.bar ?? [];
    if (!bar.includes(id)) { const free = bar.indexOf(null); if (free >= 0) bar[free] = id; }
    this.persist();
    return `${def.n} gekauft.`;
  }

  /** Ausrüstungsstück (Hände, Beine, Füße, Nebenhand) kaufen und gleich anlegen */
  buyPiece(id: string): string {
    const s = this.save, d = GEAR_BY_ID[id];
    if (!s || !d) return '';
    ensureGear(s.gear);
    if (s.gear.owned!.includes(id)) return '';
    const gate = this.gateText(d.tier, d.rank);
    if (gate) return gate;
    if (s.player.gold < d.price) return `Dafür fehlen ${d.price - s.player.gold} Gold.`;
    s.player.gold -= d.price;
    s.gear.owned!.push(id);
    s.gear.worn![d.slot] = id;
    if (d.slot !== 'offhand') (s.gear.outfit ??= {})[d.slot] = null;
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return `${d.n} gekauft und angelegt.`;
  }

  /** Rüstungsteil eines Sets (Ausrüster) kaufen und gleich anlegen */
  buyLoot(id: string): string {
    const s = this.save, d = lootDef(id);
    if (!s || !d) return '';
    ensureLoot(s.gear);
    if (s.gear.loot!.includes(id)) return '';
    const price = d.price ?? 0;
    const gate = this.gateText(d.tier ?? 1);
    if (gate) return gate;
    if (s.player.level < (d.level ?? 1)) return `Stufe ${d.level} nötig.`;
    if (s.player.gold < price) return `Dafür fehlen ${price - s.player.gold} Gold.`;
    s.player.gold -= price;
    s.gear.loot!.push(id);
    wearLoot(s.gear, id);
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return `${d.n} gekauft und angelegt.`;
  }

  /** Eigene Farben eines Stücks (Haupt-, Zierfarbe); null = Werksfarben */
  dyeLoot(id: string, colors: [string, string] | null) {
    const s = this.save;
    if (!s || !lootDef(id)) return;
    ensureLoot(s.gear);
    if (colors) s.gear.dyes![id] = colors; else delete s.gear.dyes![id];
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.persist();
  }

  /** Kopfbedeckung kaufen und gleich aufsetzen */
  buyHead(id: string): string {
    const s = this.save, h = HEAD_BY_ID[id];
    if (!s || !h || s.gear.heads?.includes(id)) return '';
    const gate = this.gateText(h.tier, h.rank);
    if (gate) return gate;
    if (s.player.gold < h.price) return `Dafür fehlen ${h.price - s.player.gold} Gold.`;
    s.player.gold -= h.price;
    (s.gear.heads ??= []).push(id);
    s.gear.head = id;
    (s.gear.outfit ??= {}).head = null;
    this.world.updatePlayer(this.displayLook(), this.activeStyle());
    this.applyPower();
    this.persist();
    return `${h.n} gekauft und aufgesetzt.`;
  }

  buyGear(kind: 'weapon' | 'armor', i: number): string {
    const s = this.save;
    if (!s) return '';
    const list = kind === 'weapon' ? WEAPONS : ARMOR;
    const item = list[i];
    const cur = s.gear[kind];
    if (!item || i <= cur) return '';
    const gate = this.gateText(item.tier, item.rank);
    if (gate) return gate;
    const cost = Math.max(0, item.price - Math.floor(list[cur].price / 2));
    if (s.player.gold < cost) return `Dafür fehlen ${cost - s.player.gold} Gold.`;
    s.player.gold -= cost;
    s.gear[kind] = i;
    if (kind === 'weapon') delete s.gear.weaponEq; else { delete s.gear.armorEq; this.world.updatePlayer(this.displayLook(), this.activeStyle()); }
    this.applyPower();
    this.world.healPlayer();
    this.persist();
    const name = kind === 'weapon' ? WEAPON_LINES[s.player.style].names[i] ?? item.n : item.n;
    return `${name} gekauft${cost < item.price ? ` (${cost} Gold nach Inzahlungnahme)` : ''}!`;
  }

  buyPotions(n: number): string {
    const s = this.save;
    if (!s) return '';
    const want = Math.min(n, PROVIANT.max - s.gear.potions);
    const afford = Math.min(want, Math.floor(s.player.gold / PROVIANT.price));
    if (want <= 0) return 'Deine Taschen sind voll.';
    if (afford <= 0) return 'Nicht genug Gold.';
    s.gear.potions += afford;
    s.player.gold -= afford * PROVIANT.price;
    this.persist();
    return `${afford} × ${PROVIANT.n} gekauft.`;
  }

  buyShrine(): string {
    const s = this.save;
    if (!s) return '';
    const price = SHRINE_PRICE(s.gear.shrine);
    if (s.player.gold < price) return `Der Schrein verlangt ${price} Gold.`;
    s.player.gold -= price;
    s.gear.shrine++;
    this.grantTalentBonus(1);
    this.world.awaken('#B98CFF');
    this.persist();
    return '+1 Talentpunkt!';
  }

  /** Taverne: übernachten, bis zum Morgen */
  rest(): string {
    const s = this.save;
    if (!s) return '';
    const price = this.restPrice();
    if (s.player.gold < price) return `Ein Bett kostet ${price} Gold.`;
    s.player.gold -= price;
    this.world.healPlayer();
    const env = this.world.env;
    // 6.0: wer das leuchtende Meer sucht, schläft bis zum Abend
    const eve = this.story.running('glow');
    env.time = eve ? EVENING : 7;
    if (env.weather.target === 'sturm' || env.weather.target === 'orkan' || eve) env.weather.setWeather('klar', true);
    this.persist();
    if (eve) return 'Du schläfst, bis die Sonne im Meer versinkt. Draußen ist es dunkel genug für jedes Leuchten.';
    return 'Du schläfst tief und fest. Ein neuer Morgen bricht an – Leben voll aufgefüllt.';
  }

  // ---------- Auftragsanzeige und Karte ----------

  /** Wohin führt der verfolgte Auftrag? */
  private questTarget(): { x: number; z: number } | null {
    // 4.7A: auf dem Deck des Flaggschiffs zeigt der Pfeil zur Treppe auf das Achterdeck
    const pg = this.world.prologueGoal;
    if (pg) return pg;
    // 6.0: im Raid führen Kompass, Karte und Auftragszeile zum Raid-Ziel, der fremde Auftrag ruht
    if (this.raidView?.goal) return this.raidView.goal;
    // 6.0: eine Tabelle für alle Schritte (story/storyGoals.ts); am Ziel verschwindet die Marke
    return this.story.goal();
  }

  /** Küstenformen und vorgemalte Kacheln für die Minikarte (6.0: aus dem Kartenpult) */
  private readonly mapOpts: MapOpts = { shape: (id) => this.desk.shape(id), slate: (id) => this.desk.service.slate(id) };

  /** Auftragszeichen je Insel: ! = hier wartet ein Auftrag, ? = hier lässt sich einer abgeben (Stadt und Dörfer) */
  private questIslandMarks(): Map<string, 'quest' | 'turnin'> {
    const out = new Map<string, 'quest' | 'turnin'>();
    const qs = this.quests, s = this.save;
    if (!qs || !s) return out;
    const mark = (id: string) => qs.available(id).length ? 'quest' as const : s.progress.quests.some((p) => { const st = qs.step(p.id); return st?.type === 'talk' && st.npc === id; }) ? 'turnin' as const : null;
    const put = (island: string, ids: string[]) => {
      const marks = ids.map(mark);
      const m = marks.includes('turnin') ? 'turnin' : marks.includes('quest') ? 'quest' : null;
      if (m) out.set(island, m);
    };
    put('ankerglueck', [...TOWN_NPCS.map((n) => n.id), HARBOR_MASTER_ID]);
    for (const [island, npcs] of Object.entries(VILLAGE_NPCS)) put(island, npcs.map((n) => n.id));
    return out;
  }

  /** Orientierungspunkte für Minikarte und Kompass: Feinde (rot), Bosse (Totenkopf), Auftragspersonen (! / ?), Ziel */
  /**
   * 4.9: Gruppenmitglieder für Minikarte, Kompass und Seekarte: Lage aus dem interpolierten Schnappschuss (in Sichtweite, mit Fahrt- bzw.
   * Blickrichtung) oder aus den Gruppen-Vitalwerten (auch weit weg, dann ohne Richtung)
   */
  private partyPois(out: Poi[]) {
    const c = this.mmo, party = c?.party;
    if (!c || !party) return;
    for (const m of party.members) {
      if (m.id === c.id) continue;
      const r = c.remotes.get(m.id);
      if (r && r.live) {
        out.push({ x: r.view.x, z: r.view.z, kind: 'party', name: m.name, heading: r.last.dom === 'sea' && !r.last.ride ? r.view.hdg : r.view.yaw });
        continue;
      }
      const v = c.vitals.get(m.id);
      if (v) out.push({ x: v.x, z: v.z, kind: 'party', name: m.name });
    }
  }

  private mapPois(): Poi[] {
    const out: Poi[] = [];
    const qs = this.quests, s = this.save;
    this.partyPois(out);
    // Belagerung: Landungsplätze (Stern), Seetor (Krone), Batterien (rot), Burg (Totenkopf)
    if (this.raidView) for (const m of this.raidView.marks) out.push({ x: m.x, z: m.z, kind: m.kind === 'slot' ? 'target' : m.kind === 'gate' ? 'citadel' : m.kind === 'battery' ? 'enemy' : 'boss', name: m.name });
    // Besetzte Inseln (goldene Fahne) und die anrückende Rückeroberungs-Flotte (Alarm)
    for (const p of this.occupation.pois()) out.push({ x: p.x, z: p.z, kind: p.kind, name: p.name, color: p.color });
    const foot = this.world.mode === 'foot';
    if (foot) {
      for (const e of this.world.footEnemies()) out.push({ x: e.x, z: e.z, kind: e.boss ? 'boss' : 'enemy' });
      // Kontrollpunkte einer Belagerung (4.5B): Festungszeichen in der Farbe der haltenden Seite
      const live = this.world.warLive, war = this.world.war;
      const sv = live?.siegeView, sg = sv ? war?.siegeById(sv.siegeId) : null;
      if (live && sg) live.siegePoints.forEach((p, i) => {
        const h = sg.points[i]?.hold ?? 0;
        const owner = h >= 0.999 ? sg.attacker : h <= -0.999 ? sg.defender : null;
        out.push({ x: p.x, z: p.z, kind: 'fort', name: sg.points[i]?.name, color: owner ? WAR_REGISTRY.get(owner)?.color : '#E8E2D4' });
      });
      const pos = this.world.playerPos;
      // 5.0b: Hafenmeister (Messing-Anker im Ring) – Flotte & Werft
      const hm = this.world.harborMaster;
      if (hm && Math.hypot(hm.x - pos.x, hm.z - pos.z) < 600) out.push(this.story.waits(HARBOR_MASTER_ID) ? { x: hm.x, z: hm.z, kind: 'turnin', name: 'Hafenmeister Lotblei' } : { x: hm.x, z: hm.z, kind: 'harbormaster', name: 'Hafenmeister' });
      if (qs && s) for (const { npc } of this.world.talkables(pos.x, pos.z, 400)) {
        const id = npc.townDef!.id;
        const k = qs.available(id).length ? 'quest' as const : s.progress.quests.some((p) => { const st = qs.step(p.id); return st?.type === 'talk' && st.npc === id; }) ? 'turnin' as const : null;
        out.push({ x: npc.x, z: npc.z, kind: k ?? 'npc', name: npc.townDef!.name });
      }
      return out;
    }
    // auf See: Marine-Grenzfestungen und die sechs großen Außenfestungen (immer sichtbar: Wahrzeichen der Weltordnung)
    for (const d of this.world.islandDefs) {
      if (d.kind === 'marinefort' && d.marine === 'border') out.push({ x: d.x, z: d.z, kind: 'fort', name: d.name, color: FACTIONS.marine.color });
      else if (d.kind === 'citadel' || d.marine === 'hq') out.push({ x: d.x, z: d.z, kind: 'citadel', name: d.name, color: d.marine === 'hq' ? '#F4F7FC' : d.factionId ? FACTIONS[d.factionId].color : undefined });
    }
    // 4.7E: Live-Kriegs-Einsätze des Teams (Wappenschild mit Funkwellen)
    this.warQuestPois(out);
    // Seeschlachten an den Grenzen (Welt-Ereignis): gekreuzte Kanonen auf Kompass, Minikarte und Seekarte
    for (const b of this.world.battleMarks) out.push({ x: b.x, z: b.z, kind: 'battle', name: `Seeschlacht ${FACTIONS[b.a].name} gegen ${FACTIONS[b.b].name}` });
    // Lebendiges Meer: Horizont-Signale der Welt-Ereignisse (bis zur Sichtweite der Signale) und Konvois in der Nähe
    this.seaPois(out, DIRECTOR.beaconRange, 2400);
    // Boss-Inseln und Inseln mit Auftragspersonen, nur entdeckte
    const marks = this.questIslandMarks();
    for (const d of this.world.islandDefs) {
      if (!this.world.discovered.has(d.id)) continue;
      if (d.kind === 'boss') out.push({ x: d.x, z: d.z, kind: 'boss', name: d.boss ?? d.name });
      const m = marks.get(d.id);
      if (m) out.push({ x: d.x, z: d.z, kind: m, name: d.name });
    }
    return out;
  }

  mapMarkers(): MapMarkers {
    const pos = this.world.playerPos;
    const foot = this.world.mode === 'foot';
    return {
      player: pos,
      enemies: foot ? [] : this.world.enemyShips,
      target: this.questTarget() ?? this.warTarget(),
      digs: (this.world.life?.digs ?? []).map((d) => ({ x: d.x, z: d.z })),
      view: this.world.cameraYaw,
      range: foot ? 85 : 420,
      pois: this.desk.pois(),
      waypoint: this.desk.waypoint,
    };
  }

  /** Lebendiges Meer auf der Weltkarte: alle laufenden Ereignisse und Konvois, Strömungen und Wetterzellen */
  private seaMapData(): Pick<WorldMapData, 'seaEvents' | 'convoys' | 'currents' | 'cells'> {
    const live = this.world.seaEvents;
    if (!live || this.world.raid) return { seaEvents: [], convoys: [], currents: [], cells: [] };
    const pois: Poi[] = [];
    this.seaPois(pois, Infinity, 0);
    return {
      seaEvents: pois.map((p) => ({ x: p.x, z: p.z, kind: p.kind, name: p.name ?? '', color: p.color })),
      convoys: live.convoyMarks(),
      currents: live.lanes.map((l) => ({ name: l.name, pts: l.pts })),
      cells: live.director.state.cells.map((c) => ({ x: c.x, z: c.z, r: c.r, kind: c.kind, label: WEATHER_CELL_DEFS[c.kind].label })),
    };
  }

  private chartList: IslandDef[] = [];
  private readonly knownIsland = (id: string): boolean => this.world.discovered.has(id);
  private chartKey = '';
  /**
   * 4.9.7b: EINE Inselliste für beide Karten (Minikarte und Weltkarte): Geheim-Inseln fehlen, bis sie entdeckt sind, normale Inseln erscheinen bis
   * dahin als Umriss, Inseln mit neuem Herrn (4.5A) tragen seine Farbe. Neu gebaut nur, wenn sich Entdeckung oder Besitz ändern.
   */
  chartIslands(): IslandDef[] {
    const w = this.world;
    let key = `${w.discovered.size}|${w.chartZones?.length ?? 0}`;
    for (const i of w.islandDefs) if (w.ownerShifted(i)) key += `|${i.id}:${w.ownerFaction(i)}`;
    if (key === this.chartKey) return this.chartList;
    this.chartKey = key;
    this.chartList = w.islandDefs.filter((i) => chartLevel(i, w.discovered) !== 'hidden').map((i) => (w.ownerShifted(i) ? { ...i, factionId: w.ownerFaction(i) } : i));
    return this.chartList;
  }

  /** Daten der Weltkarte */
  private worldMapData(): WorldMapData {
    return {
      // unkartierte Geheim-Inseln (4.3B) erscheinen erst, wenn sie entdeckt sind
      // Geheim-Inseln (4.3B) fehlen auf der Karte, bis sie entdeckt sind; normale Inseln erscheinen bis dahin als schemenhafte Umrisse
      // Inseln mit neuem Herrn (4.5A) tragen auf der Karte seine Farbe und seinen Namen
      islands: this.chartIslands(),
      regions: REGIONS,
      known: (id) => this.world.discovered.has(id),
      islandMarks: this.questIslandMarks(),
      markers: { ...this.mapMarkers(), pois: undefined },
      shape: this.mapOpts.shape,
      standing: this.save?.progress.standing,
      battles: this.world.battleMarks,
      occupations: this.occupation.views().map((v) => {
        const d = this.world.islandDefs.find((x) => x.id === v.islandId);
        const rec = this.occupation.record(v.islandId);
        const f = d && rec && v.counter === 'inbound' ? this.occupation.fleetSpot(d, rec, this.save?.meta.playTime ?? 0) : undefined;
        return { id: v.islandId, x: d?.x ?? 0, z: d?.z ?? 0, r: d?.r ?? 100, name: v.name, text: v.text, endgame: v.phase === 'endgame', fleet: f ? { x: f.x, z: f.z } : undefined };
      }),
      conquests: Object.fromEntries(this.occupation.conquered.map((r) => [r.islandId, r.conquestCount])),
      wars: this.warMapData(),
      // 4.7E: Team-Inseln (grüner Ring), Live-Einsätze, offener Horizont
      team: this.teamId(),
      warQuests: this.warQuestMapData(),
      // 4.9: Gruppenmitglieder (Schiffspfeil mit Namen)
      party: this.partyMapMarks(),
      horizon: !!this.save?.progress.allegiance?.horizon,
      ...this.seaMapData(),
      chartZones: this.world.chartZones,
      blockaded: (id) => !!this.world.seaEvents?.director.blockadeOf(id),
      topo: (id) => this.world.topoOf(id),
    };
  }

  /** 4.9: Gruppenmitglieder für die Seekarte (Lage, Richtung falls in Sicht, Name, auf See oder an Land) */
  private partyMapMarks(): WorldMapData['party'] {
    const c = this.mmo, party = c?.party;
    if (!c || !party) return [];
    const out: NonNullable<WorldMapData['party']> = [];
    for (const m of party.members) {
      if (m.id === c.id) continue;
      const r = c.remotes.get(m.id);
      if (r && r.live) {
        const sea = r.last.dom === 'sea' && !r.last.ride;
        out.push({ x: r.view.x, z: r.view.z, heading: sea ? r.view.hdg : r.view.yaw, name: m.name, sea });
        continue;
      }
      const v = c.vitals.get(m.id);
      if (v) out.push({ x: v.x, z: v.z, name: m.name, sea: v.dom === 'sea' });
    }
    return out;
  }

  /** Krieg der Mächte für die Weltkarte: Armadas, Belagerungen, Großschlachten (die in Spielernähe zeigt das Seesystem schon als Seeschlacht) */
  private warMapData(): WorldMapData['wars'] {
    const war = this.world.war;
    if (!war) return undefined;
    const color = (id: string) => WAR_REGISTRY.get(id)?.color ?? '#DDD';
    const nm = (id: string) => WAR_REGISTRY.get(id)?.name ?? id;
    const s = war.state;
    // Bündnislinien zwischen den Hauptstädten (Zweier-Bündnis gold, Koalition violett); eroberte Inseln mit Rahmen in der Farbe des neuen Herrn
    const capital = (id: string) => { const c = WAR_REGISTRY.get(id)?.capital; return c ? war.island(c) : undefined; };
    const alliances: NonNullable<NonNullable<WorldMapData['wars']>['alliances']> = [];
    for (const r of s.relations) {
      if (r.state !== 'allianz') continue;
      const A = capital(r.a), B = capital(r.b);
      if (A && B) alliances.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, color: war.bilateral(r.a, r.b) ? '#E8CB7C' : '#C79BFF', coalition: !war.bilateral(r.a, r.b) });
    }
    const held = (pts: readonly { hold: number }[]) => `Kontrollpunkte: ${pts.filter((p) => p.hold >= 0.999).length} Angreifer, ${pts.filter((p) => p.hold <= -0.999).length} Verteidiger, ${pts.filter((p) => p.hold > -0.999 && p.hold < 0.999).length} umkämpft`;
    return {
      armadas: s.armadas.filter((a) => a.status !== 'aufgeloest' && !a.battleId).map((a) => {
        const w = war.island(a.target);
        // 4.7E: Patrouillen und Blockaden ohne Frontlinie (Konvois mit Linie zu ihrem Ziel)
        const line = a.purpose !== 'patrouille' && a.purpose !== 'blockade';
        return { x: a.x, z: a.z, heading: a.heading, color: color(a.nation), name: `${PURPOSE_LABEL[a.purpose]} ${nm(a.nation)}`, ships: a.ships.filter((x) => !x.down).length, relief: a.purpose === 'entsatz', tx: line ? w?.x : undefined, tz: line ? w?.z : undefined, kind: a.purpose };
      }),
      blockades: s.armadas.filter((a) => a.status === 'blockade').map((a) => { const w = war.island(a.target)!; return { x: w.x, z: w.z, r: w.r, color: color(a.nation), name: `Blockade von ${w.name}` }; }),
      sieges: s.sieges.filter((g) => !g.ended).map((g) => { const w = war.island(g.islandId)!; return { id: w.id, x: w.x, z: w.z, r: w.r, color: color(g.attacker), name: `Belagerung von ${w.name}`, progress: g.progress, points: held(g.points) }; }),
      battles: s.battles.filter((b) => !b.ended && !b.live).map((b) => ({ x: b.x, z: b.z, name: `Großschlacht ${nm(b.nationA)} ⚔ ${nm(b.nationB)}` })),
      alliances,
      conquered: war.islands.filter((w) => war.ownerChanged(w.id) && war.ownerOf(w.id)).map((w) => ({ x: w.x, z: w.z, r: w.r, color: color(war.ownerOf(w.id)!) })),
    };
  }

  /** Weltlage der Mächte für das Fenster „Ruf & Ehre“: Inseln, Mega-Inseln, Anteil an den Ressourcen, Kriege, Pakte, Koalitionen */
  worldPowerView() {
    const war = this.world.war;
    if (!war) return null;
    const s = war.state;
    const LABEL = { allianz: 'Allianz', handelspakt: 'Handelspakt', neutral: 'Neutral', rivalitaet: 'Rivalität', krieg: 'Krieg' } as const;
    const rows = WAR_REGISTRY.list().map((d) => {
      const n = s.nations[d.id];
      const rel = (st: keyof typeof LABEL) => WAR_REGISTRY.list().filter((o) => o.id !== d.id && war.stateOf(d.id, o.id) === st).map((o) => o.name);
      return {
        id: d.id, name: d.name, color: d.color, islands: n?.islands ?? 0, megas: n?.megas ?? 0, share: n?.share ?? 0, hegemon: s.hegemon === d.id,
        // Zweier-Bündnis (4.5B) getrennt von Koalitionspartnern gegen den Hegemon
        war: rel('krieg'), pacts: rel('handelspakt'), rivals: rel('rivalitaet'),
        allies: WAR_REGISTRY.list().filter((o) => o.id !== d.id && war.bilateral(d.id, o.id)).map((o) => o.name),
        coalition: WAR_REGISTRY.list().filter((o) => o.id !== d.id && war.stateOf(d.id, o.id) === 'allianz' && !war.bilateral(d.id, o.id)).map((o) => o.name),
        armadas: s.armadas.filter((a) => a.nation === d.id && a.status !== 'aufgeloest').length,
        gold: Math.round(n?.stock.gold ?? 0), steel: Math.round(n?.stock.kanonenstahl ?? 0), wood: Math.round(n?.stock.hartholz ?? 0),
      };
    });
    return { rows, sieges: s.sieges.filter((g) => !g.ended).length, battles: s.battles.filter((b) => !b.ended).length, coalitions: s.coalitions.map((c) => ({ against: WAR_REGISTRY.get(c.against)?.name ?? c.against, members: c.members.map((m) => WAR_REGISTRY.get(m)?.name ?? m) })), stats: { ...s.stats } };
  }

  /** Karte um einen Hafen oder Leuchtturm: alle normalen Inseln in 3 200 m werden entdeckt; meldet, wie viele neu sind */
  private chartFrom(def: IslandDef, via: string) {
    if (!chartsSurroundings(def) || this.world.raid) return;
    const fresh = this.world.chartAroundIsland(def).filter((id) => id !== def.id);
    if (fresh.length && this.state.is('play')) this.hud.toast(`${via}: ${fresh.length} ${fresh.length === 1 ? 'Insel' : 'Inseln'} ringsum auf der Seekarte eingetragen.`, 3.5);
    if (fresh.length) this.persist();
  }

  /** Seekarten-Schnellreise (4.3D): Bedingungen, Kosten und Hinweise für einen Hafen (null: unbekannte Insel) */
  fastTravelQuote(id: string): TravelQuote | null {
    const s = this.save;
    const def = this.world.islandDefs.find((i) => i.id === id);
    if (!s || !def) return null;
    const fid = profileOf(def).blackMarket ? null : def.factionId ?? (def.marine ? 'marine' : null);
    const t = this.tariff(fid);
    const ts = this.world.travelState();
    const eco = this.eco();
    return travelQuote({
      dest: def, discovered: this.world.discovered.has(def.id), from: this.world.playerPos,
      standing: fid ? s.progress.standing?.[fid] ?? 0 : 0, tariff: t.factor,
      blockade: !!this.world.seaEvents?.director.blockadeOf(def.id),
      inCombat: ts.inCombat, inStorm: ts.inStorm, heat: eco.heat, hunted: ts.hunted, cargoUnits: GOODS.reduce((n, g) => n + (eco.cargo[g.id]?.n ?? 0), 0),
      sailing: ts.sailing, gold: s.player.gold, provisions: s.gear.potions,
    });
  }

  /**
   * Reise antreten: Gold und Proviant zahlen, Schiff vor den Hafen setzen (die Seewelt baut die Umgebung fertig und stellt die Begleitschiffe in Formation),
   * Karte um den Hafen anlegen. Liefert null bei Erfolg, sonst den Grund (nichts bezahlt).
   */
  fastTravel(id: string): string | null {
    const s = this.save;
    const q = this.fastTravelQuote(id);
    if (!s || !q) return 'Unbekanntes Ziel.';
    if (!q.ok) return q.reasons[0] ?? 'Keine Reise möglich.';
    const def = this.world.islandDefs.find((i) => i.id === id)!;
    this.fleetCmd.pullState();
    if (!this.world.travelToPort(id)) return `Vor ${def.name} ist kein freier Liegeplatz zu finden. Versuche es später.`;
    s.player.gold -= q.gold;
    s.gear.potions = Math.max(0, s.gear.potions - q.provisions);
    this.chartFrom(def, 'Ankunft');
    this.syncFleet();
    audio.play('bell');
    this.persist();
    return null;
  }

  /** Kartentisch (Taste M): an Land, am Steg und im Hafen zuerst die Ortskarte, auf See die Weltseekarte; `focus` = Insel, die gezeigt werden soll */
  openWorldMap(focus?: string) {
    if (!this.save || !this.state.is('play') || this.worldMap) return;
    this.state.set('pause');
    this.menus.hide();
    audio.play('map');
    const close = () => {
      this.worldMap?.dispose();
      this.worldMap = null;
      this.resume();
    };
    const id = focus ?? this.desk.here() ?? undefined;
    this.worldMap = new MapScreen(this.uiRoot, {
      service: this.desk.service,
      data: () => this.desk.world(this.worldMapData()), chart: () => this.desk.chart(),
      here: () => this.desk.here(), local: (i) => this.desk.local(i), setWaypoint: (w) => this.desk.setWaypoint(w),
      onLayers: (l) => this.desk.setLayers(l), onSize: (w, h) => this.desk.notePort(w, h),
      close,
      logbook: () => { this.worldMap?.dispose(); this.worldMap = null; this.resume(); this.openQuestLog(); },
      travelQuote: (id) => this.fastTravelQuote(id),
      kaiserInfo: (id) => (isKaiserId(id) ? this.world.kaiserInfo(id) : null),
      travel: (id) => {
        const err = this.fastTravel(id);
        if (err) return err;
        const dest = this.world.islandDefs.find((i) => i.id === id);
        close();
        this.overlay.showBanner('Seekarten-Reise', dest ? `Du erreichst ${dest.name}` : 'Angekommen');
        return null;
      },
    }, id && (focus || this.desk.prefersLocal()) ? { layer: 'local', id } : { layer: 'world', id: focus });
  }

  /** Anzeige der Schiffstafel (Rumpf, Segel, Geschützdeck, Munition) */
  private seaView(sh: SeaWorld['ship']): SeaView {
    return {
      name: sh.cls.n, level: SAIL_LEVELS[sh.sailLevel].n, hull: sh.hull / sh.maxHull, sail: sh.sail, ammo: sh.ammo,
      reloadL: sh.reloadL / this.world.reloadTime, reloadR: sh.reloadR / this.world.reloadTime, fire: sh.fire > 0,
      repair: sh.sim.repair ? 1 - sh.sim.repair.left / sh.sim.repair.total : null,
      tip: shipTooltip(sh.sim),
      // Kurs, Wind (Richtung relativ zum Bug, Stärke) und Fahrt: ersetzen den früheren runden Steuerkompass unten links
      nav: { heading: sh.heading, windRel: this.world.env.windDir - sh.heading, wind: this.world.env.weather.p.wind, speed: sh.speed },
      ...this.seaFlowView(sh),
    };
  }

  /** Strömung und Wetterzelle für die Schiffstafel (Phase 4.3C) */
  private seaFlowView(sh: SeaWorld['ship']): { flow: SeaView['flow']; cell: SeaView['cell'] } {
    const live = this.world.seaEvents;
    if (!live || this.world.raid) return { flow: null, cell: null };
    const c = live.playerCurrent;
    const name = live.currentName;
    const flow = name ? { name, boost: live.playerBoost(), rel: c.heading - sh.heading } : null;
    const ce = live.playerCell;
    const cell = ce.cell && ce.k > 0.05 ? { label: WEATHER_CELL_DEFS[ce.cell.kind].label, icon: WEATHER_CELL_DEFS[ce.cell.kind].icon, kind: ce.cell.kind, k: ce.k } : null;
    return { flow, cell };
  }

  /** Ist die Schnellreise zu diesem Hafen gesperrt (Hafen-Blockade des lebendigen Meeres)? Für die kommende Schnellreise (4.3D) und die Weltkarte. */
  travelLocked(islandId: string): boolean { return !!this.world.seaEvents?.director.travelLocked(islandId); }

  // ---------- Das lebendige Meer (Phase 4.3C) ----------

  /** Ehre bei einer Macht erhöhen (wie nach Seeschlachten) */
  private addHonor(f: FactionId, n: number) {
    const s = this.save;
    if (!s || n <= 0) return;
    const rep = (s.progress.reputation ??= emptyReputation());
    rep.honor[f] = (rep.honor[f] ?? 0) + n;
  }

  /** Waren aus einem Ereignis an Bord nehmen (Frachtraum begrenzt); liefert den Text für die Meldung */
  private takeGoods(drops: { good: GoodId; units: number }[]): string {
    const s = this.save!;
    const r = applySalvage(this.eco(), drops, s.ship.tier, this.tradeTalent());
    const got = r.taken.map((d) => `${d.units} × ${GOOD_BY_ID[d.good].n}`).join(', ');
    return (got || 'nichts (Frachtraum voll)') + (r.lost > 0 ? ` · ${r.lost} Einheiten fanden keinen Platz` : '');
  }

  /**
   * Meldungen des lebendigen Meeres: Horizont-Signale ankündigen (nur in Sichtweite), Konvois beliefern echte Märkte, Belohnungen für verteidigte
   * Konvois, geplünderte Frachter, aufgebrachte Schatz-Galeonen, gebrochene Blockaden, geborgenes Treibgut und besiegte Weltbosse.
   */
  private seaNews(n: SeaEventNews) {
    const s = this.save;
    if (!s) return;
    const pos = this.world.playerPos;
    const where = (x: number, z: number) => `${compassWord(pos.x, pos.z, x, z)}, ${fmtDist(Math.hypot(x - pos.x, z - pos.z))}`;
    const playing = this.state.is('play');
    switch (n.type) {
      case 'spawn': {
        const ev = n.event;
        // eine Schatzkarte aus einem Fund des Spielers meldet sich immer, auch fern (die Karte liegt ja an Bord)
        if ((n.dist > DIRECTOR.beaconRange && !(ev.kind === 'schatzjagd' && ev.mapped)) || !playing) return;
        const txt = ev.kind === 'schatzgaleone' ? `Am Horizont steigt eine goldene Leuchtrakete auf: eine Schatz-Galeone auf dem Weg nach ${ev.destName} (${where(ev.x, ev.z)}).`
          : ev.kind === 'blockade' ? `Schwarzer Rauch vor ${ev.islandName}: eine Flotte blockiert den Hafen (${where(ev.x, ev.z)}). Dort kostet alles das Doppelte.`
          : ev.kind === 'schatzwrack' ? `Möwen kreisen über einem Riff: dort liegt ein zerbrochenes Schatzschiff (${where(ev.x, ev.z)}). Leg dich längsseits, dann holt das Beiboot die Truhe.`
          : ev.kind === 'geisterschiff' ? `Grüne Irrlichter über dem leuchtenden Meer: ein Schiff ohne Mannschaft zieht seine Bahn (${where(ev.x, ev.z)}). Lass es ziehen – oder weck es auf.`
          : ev.kind === 'sturmbergung' ? `Rote Notraketen im Gewitter: ein Kauffahrer mit gebrochenem Mast läuft voll Wasser (${where(ev.x, ev.z)}). Leg dich längsseits, bevor er sinkt.`
          : ev.kind === 'piratenjaeger' ? `Weiße und blaue Raketen: Piratenjäger${ev.power ? ` (${FACTIONS[ev.power].name})` : ''} auf Streife (${where(ev.x, ev.z)}). Wer keine Rechnung offen hat, den lassen sie ziehen.`
          : ev.kind === 'treibgut' && ev.battle ? `Die Kanonen schweigen. Trümmer der Schlacht treiben ${where(ev.x, ev.z)}: wer zuerst kommt, birgt.`
          : ev.kind === 'schiffbruch' && ev.battle ? `Zwischen den Trümmern winken Überlebende${ev.power ? ` (${FACTIONS[ev.power].name})` : ''} von einem Floß (${where(ev.x, ev.z)}). Fahr langsam heran.`
          : ev.kind === 'treibgut' ? (ev.name === 'Wrackfeld' ? `Das Wrackfeld liegt ${where(ev.x, ev.z)}: Möwen kreisen über Fässern und Kisten der gesunkenen Ladung.` : `Möwen kreisen über treibenden Trümmern: ein Treibgut-Feld (${where(ev.x, ev.z)}).`)
          : ev.kind === 'schiffbruch' ? `Rote Notruf-Fackeln am Horizont: Schiffbrüchige treiben auf einem Floß (${where(ev.x, ev.z)}). Fahr langsam heran, um sie anzusprechen.`
          : ev.kind === 'schmuggler' ? `Violett-goldene Leuchtraketen: ein Schmuggler-Rendezvous${ev.islandName ? ` vor ${ev.islandName}` : ''} (${where(ev.x, ev.z)}). Langsam heranfahren, um zu handeln.`
          : ev.kind === 'schatzjagd' ? (ev.mapped ? `Die Schatzkarte zeigt einen Suchbereich auf ${ev.islandName} (${where(ev.x, ev.z)}). Rote Wimpel markieren die Stelle – Vorsicht vor Schatzjägern.` : `Dünner Rauch über ${ev.islandName}: Schatzjäger graben dort nach einem Schatz (${where(ev.x, ev.z)}). Wer zuerst findet, gewinnt.`)
          : ev.kind === 'nachschub' ? `Signalfeuer am Horizont: ein ${supplyName(ev.power)} läuft von ${ev.fromName} zur belagerten Insel ${ev.destName} (${where(ev.x, ev.z)}). Begleite ihn – oder fang ihn ab.`
          : `Ein Gewitterwirbel über der Tiefsee, ein tiefes Nebelhorn: ${ev.name} zieht seine Bahn (${where(ev.x, ev.z)}).`;
        this.hud.toast(txt, 6);
        return;
      }
      case 'encounter': this.openEncounter(n.event); return;
      case 'supplyRaid':
        if (n.dist < 2600 && playing) this.hud.toast(`Kaperschiffe ${n.event.foe && FACTIONS[n.event.foe as FactionId] ? `(${FACTIONS[n.event.foe as FactionId].name}) ` : ''}greifen den Nachschub nach ${n.event.destName} an! Schütze den Transporter.`, 6);
        return;
      case 'convoyThreat':
        if (n.dist < 2600 && playing) this.hud.toast(`Korsaren greifen den Konvoi ${n.convoy.fromName} → ${n.convoy.toName} an (${where(n.convoy.x, n.convoy.z)})! Hilf ihm – oder halte dich heraus.`, 7);
        return;
      case 'convoyDefended': {
        const r = n.reward;
        const gold = Math.round(r.gold * this.goldMult(true));
        s.player.gold += gold;
        if (r.power) { this.shiftStanding(r.power, r.standing); this.addHonor(r.power, r.honor); }
        this.grantXp(60 + n.convoy.level * 12, 10 + n.convoy.dangerTier * 4);
        this.overlay.showBanner('Konvoi verteidigt!', `+${fmtInt(gold)} Gold${r.power ? ` · ${FACTIONS[r.power].name} +${r.standing} Ansehen · Ehre +${r.honor}` : ''}`);
        audio.play('win');
        this.persist();
        return;
      }
      case 'convoyPlundered': {
        const c = n.convoy;
        const near = Math.hypot(c.x - pos.x, c.z - pos.z) < 2600;
        if (!n.byPlayer) { if (near && playing) this.hud.toast(n.last ? `Korsaren haben den Konvoi ${c.fromName} → ${c.toName} geplündert – ${c.toName} bleibt knapp an ${GOOD_BY_ID[c.good].n}.` : `Korsaren haben einen Kauffahrer des Konvois ${c.fromName} → ${c.toName} versenkt. Der andere segelt weiter.`, 6); return; }
        // 6.0: jeder Kauffahrer bringt seine Ladung, seine Kaufmannskasse und mit Glück einen Relikt-Splitter (geentert mehr als versenkt)
        const got = this.takeGoods(convoyLoot({ good: c.good, units: n.units }, borderDistance(c.x, c.z).dist, n.boarded, Math.random));
        const gold = Math.round(convoyPurse(c, n.boarded) * this.goldMult(true));
        s.player.gold += gold;
        const lucky = Math.random() < CONVOY.shardChance[c.dangerTier - 1];
        if (lucky) { const u = (s.progress.unlocks ??= emptyUnlocks()); u.shards = Math.min(9999, u.shards + 1); }
        this.grantXp(80 + c.level * 12, 10 + c.dangerTier * 4);
        this.overlay.showBanner(n.last ? 'Konvoi geplündert!' : 'Kauffahrer aufgebracht!', `+${fmtInt(gold)} Gold · ${got}${lucky ? ' · 1 Relikt-Splitter' : ''} · ${n.last ? `${c.toName} bleibt knapp an ${GOOD_BY_ID[c.good].n}` : 'ein weiterer Kauffahrer flieht noch'}`);
        this.hud.toast(`Beute aus dem ${n.boarded ? 'geenterten' : 'versenkten'} Kauffahrer: ${fmtInt(gold)} Gold, ${got}.`, 6);
        this.persist();
        return;
      }
      case 'convoyArrived': {
        const c = n.convoy;
        const def = this.world.islandDefs.find((i) => i.id === c.to);
        const site = def ? this.marketSite(def) : null;
        if (!def || !site) return;
        const d = deliverConvoy(this.eco(), site, s.meta.playTime, c.good, unitsLeft(c));
        const near = Math.hypot(def.x - pos.x, def.z - pos.z) < 2200 || this.harborDef?.id === def.id;
        if (near && d.units > 0) this.hud.toast(`Ein Konvoi aus ${c.fromName} ist in ${def.name} eingelaufen: ${GOOD_BY_ID[c.good].n} +${Math.round(d.units)} (Preis ${Math.round(d.priceBefore)} → ${Math.round(d.priceAfter)} Gold).`, 6);
        return;
      }
      case 'crate': {
        const c = n.crate;
        if (c.kind === 'karte') {
          const quest = this.quests?.treasureIslands() ?? [];
          const isl = c.islandId ? this.world.islandDefs.find((i) => i.id === c.islandId) : null;
          // seit 4.5C: die Karte markiert einen echten Suchbereich auf der Insel (Schatzsuche mit Hinterhalt); nur wenn schon drei Suchen laufen, wird es ein X wie früher
          const hunt = isl && !quest.includes(isl.id) ? this.world.seaEvents?.treasureMap(isl.id) ?? null : null;
          if (hunt) {
            audio.play('treasure');
            this.overlay.showBanner('Schatzkarte im Treibgut!', `Ein Suchbereich auf ${isl!.name} – rote Wimpel markieren die Stelle`);
          } else if (isl && !s.progress.maps.includes(isl.id) && !quest.includes(isl.id)) {
            s.progress.maps.push(isl.id);
            this.refreshDigs();
            audio.play('treasure');
            this.overlay.showBanner('Schatzkarte im Treibgut!', `Ein X auf ${isl.name}`);
          } else { s.player.gold += 120; this.hud.toast('Eine aufgeweichte Karte – nicht mehr zu lesen. In der Kiste lagen noch 120 Gold.', 4); }
        } else if (c.kind === 'ware' && c.good) this.hud.toast(`Geborgen: ${this.takeGoods([{ good: c.good, units: c.units }])}.`, 3);
        else {
          const id = c.kind === 'planken' ? 'planken' : 'segeltuch';
          const def = CONSUMABLE_BY_ID[id];
          const got = def ? addItem(s.gear, id, c.units, this.bagMax(def)) : 0;
          if (got > 0) this.hud.toast(`Geborgen: ${got} × ${def!.n}.`, 3); else { s.player.gold += 40 * c.units; this.hud.toast(`Geborgen (Taschen voll, verkauft): +${40 * c.units} Gold.`, 3); }
        }
        this.inventoryUi?.refresh();
        return;
      }
      // 6.0: das Beiboot hat die Truhe aus dem Schatzwrack geholt
      case 'salvaged': {
        const ev = n.event;
        const gold = Math.round((WRECK.gold + WRECK.goldPerLevel * ev.level) * this.goldMult(true));
        s.player.gold += gold;
        const shards = WRECK.shards[0] + Math.floor(Math.random() * (WRECK.shards[1] - WRECK.shards[0] + 1));
        const u = (s.progress.unlocks ??= emptyUnlocks());
        u.shards = Math.min(9999, u.shards + shards);
        s.progress.stats.treasures++;
        this.grantXp(170 + ev.level * 16, 16 + ev.level);
        audio.play('treasure');
        this.overlay.showBanner('Schatzwrack geborgen!', `+${fmtInt(gold)} Gold · ${shards} Relikt-Splitter`);
        if (Math.random() < WRECK.gearChance) this.dropGear(ev.dangerTier >= 4 ? 'episch' : ev.dangerTier >= 2 ? 'selten' : 'gewoehnlich');
        this.cosmeticDrop('treasure', 3400);
        this.socketDrop('truhe', 5200);
        // in der Kajüte lag vielleicht noch eine Karte: ein Suchbereich auf einer Insel der Gegend
        if (Math.random() < WRECK.mapChance) {
          const busy = this.quests?.treasureIslands() ?? [];
          let best: IslandDef | null = null, bd = 6000;
          for (const i of this.world.islandDefs) { const d = Math.hypot(i.x - ev.x, i.z - ev.z); if (d > 900 && d < bd && !i.mega && !i.kaiser && !i.uncharted && !busy.includes(i.id) && !s.progress.maps.includes(i.id)) { bd = d; best = i; } }
          if (best && this.world.seaEvents?.treasureMap(best.id)) this.hud.toast(`In der Truhe lag eine Schatzkarte: ein Suchbereich auf ${best.name}.`, 6);
        }
        this.persist();
        this.inventoryUi?.refresh();
        return;
      }
      case 'eventEnd': {
        const ev = n.event;
        const near = n.dist < DIRECTOR.beaconRange;
        if (ev.kind === 'schatzwrack' || ev.kind === 'geisterschiff' || ev.kind === 'sturmbergung' || ev.kind === 'piratenjaeger') { this.seaDramaEnd(ev, near && playing); return; }
        // die vier Begegnungen der Phase 4.5C haben eigene Ausgänge und Belohnungen (siehe encounterEnd)
        if (ev.kind === 'schiffbruch' || ev.kind === 'schmuggler' || ev.kind === 'schatzjagd' || ev.kind === 'nachschub') { this.encounterEnd(ev, near && playing); return; }
        if (ev.outcome !== 'gesiegt' || !ev.byPlayer) {
          if (!near || !playing) return;
          if (ev.kind === 'blockade' && ev.outcome === 'abgelaufen') this.hud.toast(`Die Blockade vor ${ev.islandName} löst sich auf – die Preise dort sinken wieder.`, 5);
          else if (ev.kind === 'schatzgaleone' && ev.outcome === 'entkommen') this.hud.toast(`Die Schatz-Galeone hat ${ev.destName} erreicht – die Leuchtraketen verlöschen.`, 5);
          else if (ev.kind === 'weltboss' && ev.outcome === 'abgelaufen') this.hud.toast(`${ev.name} taucht ab in die Tiefe – der Gewitterwirbel zieht ab.`, 5);
          else if (ev.kind === 'treibgut' && ev.outcome === 'geborgen') this.hud.toast('Das Treibgut-Feld ist geborgen.', 3);
          return;
        }
        if (ev.kind === 'schatzgaleone') {
          const gold = Math.round((2200 + 140 * ev.level) * this.goldMult(true));
          s.player.gold += gold;
          const u = (s.progress.unlocks ??= emptyUnlocks());
          const shards = 2 + Math.floor(Math.random() * 3);
          u.shards = Math.min(9999, u.shards + shards);
          const got = this.takeGoods([{ good: 'luxusgueter', units: 6 + Math.floor(ev.level / 3) }, { good: 'seide', units: 5 + Math.floor(ev.level / 4) }]);
          this.grantXp(400 + ev.level * 30, 40 + ev.level);
          this.overlay.showBanner('Schatz-Galeone aufgebracht!', `+${fmtInt(gold)} Gold · ${shards} Relikt-Splitter · ${got}`);
          audio.play('treasure');
          this.cosmeticDrop('treasure', 3400);
          this.socketDrop('truhe', 5200, 2);
          if (this.playerRank >= 5) this.dropWarlord(0.35, 'Schatz-Galeone');
        } else if (ev.kind === 'blockade') {
          const gold = Math.round(800 * ev.dangerTier * this.goldMult(true));
          s.player.gold += gold;
          const isl = this.world.islandDefs.find((i) => i.id === ev.islandId);
          const owner = isl?.factionId ?? null;
          if (owner) { this.shiftStanding(owner, 8); this.addHonor(owner, 20); }
          this.grantXp(300 + ev.level * 25, 30 + ev.level);
          this.overlay.showBanner('Blockade gebrochen!', `+${fmtInt(gold)} Gold${owner ? ` · ${FACTIONS[owner].name} +8 Ansehen · Ehre +20` : ''} · ${ev.islandName}: Preise wieder normal, Schnellreise frei`);
          audio.play('win');
        } else if (ev.kind === 'weltboss' && ev.bossId) {
          const bd = WORLD_BOSSES[ev.bossId];
          const sector = sectorAt(ev.x, ev.z).factionId;
          const loot = rollWorldBossLoot(ev.bossId, n.firstKill, sector, Math.random);
          const gold = Math.round(loot.gold * this.goldMult(true));
          s.player.gold += gold;
          const u = (s.progress.unlocks ??= emptyUnlocks());
          u.seals[loot.seals.power] = Math.min(999, (u.seals[loot.seals.power] ?? 0) + loot.seals.n);
          u.shards = Math.min(9999, u.shards + loot.shards);
          this.shiftStanding(loot.seals.power, 6);
          this.addHonor(loot.seals.power, 25);
          this.grantXp(loot.xp, loot.fame);
          // garantiert ein Stück der Stufe 4 (Kriegsherren-Beute)
          this.dropWarlord(1, bd.name);
          // 4.8B: Gruppen-Bonus
          this.groupBonusLoot(bd.name);
          s.progress.flags[`weltboss_${ev.bossId}`] = true;
          this.milestone(`weltboss_${ev.bossId}`);
          // 4.9.8c-6: Kosmetik der Quelle (Geister-Linienschiff, Orkan-Flaggschiff, Leviathan); sonst Chance auf eine Gold-Fassung
          const cosSrc: CosmeticSource = ev.bossId === 'klabautermann' ? 'ghostFleet' : ev.bossId === 'leviathan' ? 'leviathan' : 'stormBoss';
          if (!this.cosmeticDrop(cosSrc, 4600)) this.cosmeticDrop('worldBoss', 4600);
          audio.play('win');
          this.after(() => this.overlay.showCutin(`${bd.name} besiegt!`, '#9FE8FF'), 300);
          this.overlay.showBanner(`${bd.name} besiegt!`, `+${fmtInt(gold)} Gold · ${loot.seals.n} Boss-Siegel (${FACTIONS[loot.seals.power].name}) · ${loot.shards} Relikt-Splitter · Stufe-4-Beute${n.firstKill ? ' · Erster Sieg!' : ''}`);
        }
        this.persist();
        this.inventoryUi?.refresh();
        return;
      }
    }
  }

  // ---------- Begegnungen auf See und an Land (4.5C) ----------

  /** Schiffbrüchige oder Schmuggler-Rendezvous: Fenster mit der Wahl (das Spiel pausiert); `msg` = Rückmeldung nach einem Kauf */
  private openEncounter(ev: WorldEvent, msg = '') {
    const live = this.world.seaEvents, s = this.save;
    if (!live || !s) return;
    if (!this.state.is('play') && !this.state.is('pause')) { live.answered(ev.id); return; }
    if (this.state.is('play')) audio.play('bell', 0.6);
    this.state.set('pause');
    const close = () => { live.answered(ev.id); this.resume(); };
    if (ev.kind === 'schiffbruch') {
      const n = ev.survivors ?? 3;
      const port = live.director.nearestPort(ev.x, ev.z);
      const pdef = port ? this.world.islandDefs.find((i) => i.id === port.id) : null;
      const owner = pdef ? this.world.ownerFaction(pdef) : null;
      const gold = Math.round(RESCUE.escortGold * ev.dangerTier * n * this.goldMult(true));
      this.menus.showEncounter({
        kicker: ev.battle ? 'Nach der Schlacht' : 'Notruf-Fackeln', title: ev.battle ? 'Überlebende!' : 'Schiffbrüchige!', color: '#E8624A',
        text: ev.battle ? `${n} Seeleute${ev.power ? ` (${FACTIONS[ev.power].name})` : ''} klammern sich an ein Floß aus Wrackteilen. Ihr Schiff ist eben in der Schlacht gesunken, der Pulverdampf hängt noch über dem Wasser. „Ihr müsst uns nicht helfen, Käpt’n. Aber wir vergessen es Euch nie.“` : `${n} Seeleute klammern sich an ein Floß aus Wrackteilen. Ihr Schiff ist vor zwei Tagen gesunken, das Trinkwasser geht zur Neige. „Nehmt uns mit, Käpt’n – wir tun alles, was Ihr sagt!“`,
        msg,
        choices: [
          { id: 'eskorte', label: port ? `Nach ${port.name} bringen` : 'In einen Hafen bringen', tag: `${fmtInt(gold)} Gold`, button: 'An Bord nehmen',
            sub: `Bring sie innerhalb von ${Math.round(RESCUE.escortTime / 60)} Minuten in den nächsten Hafen: ${fmtInt(gold)} Gold${owner ? `, dazu Ansehen und Ehre bei ${owner === 'marine' ? 'der Marine' : FACTIONS[owner].name}` : ''}.`,
            disabled: port ? undefined : 'Kein freier Hafen in Reichweite.' },
          { id: 'wrack', label: 'Wrack-Koordinaten bergen', tag: 'Wrackfeld', button: 'Zum Wrack',
            sub: 'Der Steuermann verrät dir die Lage ihres Wracks: ein reiches Wrackfeld mit Ladung und einer sicheren Schatzkarte. Die Leute setzt dein Beiboot am nächsten Ufer ab.' },
        ],
      }, (id) => this.rescueChoice(ev, id as RescueChoice), close);
      return;
    }
    if (ev.kind === 'schmuggler') {
      const rep = (s.progress.reputation ??= emptyReputation());
      const gold = Math.round(SMUGGLER.bustGold * ev.dangerTier * this.goldMult(true));
      const choices: EncounterView['choices'] = (ev.offers ?? []).map((o) => {
        const have = o.kind === 'bauplan' && o.power ? rep.blueprints.includes(`bauplan_${o.power}`) : false;
        const label = o.kind === 'bauplan' ? `Bauplan der Werften (${FACTIONS[o.power!].name})` : o.kind === 'splitter' ? `${o.units} Relikt-Splitter` : `${o.units} × ${GOOD_BY_ID[o.good!].n}`;
        const sub = o.kind === 'bauplan' ? 'Ein gestohlener Werftplan: senkt die Kosten jeder Werft dauerhaft (je Macht ein Bauplan).'
          : o.kind === 'splitter' ? 'Leuchtende Splitter aus versunkenen Ruinen – Material für Boss-Schmiedestücke.'
          : `${GOOD_BY_ID[o.good!].war ? 'Kriegsware' : 'Luxusware'} ohne Zollsiegel. Im Frachtraum, bis du sie verkaufst – Vorsicht vor Kontrollen.`;
        return {
          id: o.id, label, sub, price: o.price, button: 'Kaufen',
          disabled: o.sold ? 'Schon verkauft.' : have ? 'Diesen Bauplan hast du schon.' : s.player.gold < o.price ? 'Dafür reicht dein Gold nicht.' : undefined,
        };
      });
      choices.push({ id: 'bust', label: 'Für die Marine hochnehmen', kind: 'danger', tag: `${fmtInt(gold)} Gold`, button: 'Hochnehmen',
        sub: `Die Schmuggler wehren sich. Versenkst oder enterst du sie: ${fmtInt(gold)} Gold, Ansehen bei der Marine +${SMUGGLER.bustStanding} und die beschlagnahmte Ware.` });
      this.menus.showEncounter({
        kicker: 'Violett-goldene Leuchtraketen', title: ev.islandName ? `Schmuggler-Rendezvous vor ${ev.islandName}` : 'Schmuggler-Rendezvous', color: '#8E5BD6',
        text: '„Nur Bargeld, keine Fragen, keine Namen.“ Ein Kapitän mit violettem Halstuch winkt dich längsseits. Auf seinem Deck stapeln sich Kisten ohne Siegel.',
        info: `Fahndungsdruck je Geschäft +${SMUGGLER.heatPerDeal} · Gold: ${fmtInt(s.player.gold)}`,
        msg, choices,
      }, (id) => this.smugglerPick(ev, id), close);
      return;
    }
    close();
  }

  /** Antwort an die Schiffbrüchigen: eskortieren oder Wrack-Koordinaten (4.9.8c-7: das Anheuern als Crew gibt es nicht mehr) */
  private rescueChoice(ev: WorldEvent, choice: RescueChoice) {
    const live = this.world.seaEvents, s = this.save;
    if (!live || !s) return;
    const done = live.rescue(ev.id, choice);
    this.resume();
    if (!done) { this.hud.toast('Die Schiffbrüchigen sind fort.', 3); return; }
    if (choice === 'eskorte') {
      audio.play('quest');
      this.overlay.showBanner('Schiffbrüchige an Bord', `Bring sie nach ${done.rescue?.portName} – ${Math.round(RESCUE.escortTime / 60)} Minuten Frist`);
    } else {
      const r = done.rescue;
      const pos = this.world.playerPos;
      this.grantXp(30 + ev.level * 5, 5);
      if (r?.wreckX !== undefined && r.wreckZ !== undefined) {
        audio.play('quest');
        this.overlay.showBanner('Wrack-Koordinaten', `Das Wrackfeld liegt ${compassWord(pos.x, pos.z, r.wreckX, r.wreckZ)}, ${fmtDist(Math.hypot(r.wreckX - pos.x, r.wreckZ - pos.z))} entfernt`);
      } else { s.player.gold += 150; this.hud.toast('Die Stelle ist nicht mehr zu finden – der Steuermann drückt dir 150 Gold in die Hand.', 5); }
    }
    this.persist();
  }

  /** Schmuggler: Angebot kaufen oder das Treffen hochnehmen */
  private smugglerPick(ev: WorldEvent, id: string) {
    const live = this.world.seaEvents, s = this.save;
    if (!live || !s) return;
    if (id === 'bust') {
      live.bust(ev.id);
      this.resume();
      audio.play('horn');
      this.overlay.showBanner('Im Namen der Marine!', 'Die Schmuggler kappen die Leinen und greifen zu den Waffen');
      return;
    }
    const o = ev.offers?.find((x) => x.id === id);
    if (!o || o.sold) { this.openEncounter(ev, 'Schon verkauft.'); return; }
    if (s.player.gold < o.price) { this.openEncounter(ev, 'Dafür reicht dein Gold nicht.'); return; }
    let text = '';
    if (o.kind === 'ware' && o.good) {
      // nur bezahlen, was in den Frachtraum passt
      const r = applySalvage(this.eco(), [{ good: o.good, units: o.units }], s.ship.tier, this.tradeTalent());
      const got = r.taken.reduce((a, d) => a + d.units, 0);
      if (got <= 0) { this.openEncounter(ev, 'Dein Frachtraum ist voll.'); return; }
      const price = Math.round((o.price * got) / o.units);
      live.director.buyOffer(ev.id, o.id);
      s.player.gold -= price;
      text = `${got} × ${GOOD_BY_ID[o.good].n} für ${fmtInt(price)} Gold an Bord`;
    } else {
      if (!live.director.buyOffer(ev.id, o.id)) { this.openEncounter(ev, 'Schon verkauft.'); return; }
      s.player.gold -= o.price;
      if (o.kind === 'bauplan' && o.power) {
        const rep = (s.progress.reputation ??= emptyReputation());
        if (!rep.blueprints.includes(`bauplan_${o.power}`)) rep.blueprints.push(`bauplan_${o.power}`);
        text = `Bauplan (${FACTIONS[o.power].name}) gekauft: Werften rechnen dir ${Math.round(blueprintDiscount(rep.blueprints) * 100)} % weniger`;
      } else {
        const u = (s.progress.unlocks ??= emptyUnlocks());
        u.shards = Math.min(9999, u.shards + o.units);
        text = `${o.units} Relikt-Splitter gekauft`;
      }
    }
    const eco = this.eco();
    eco.heat = Math.min(100, eco.heat + SMUGGLER.heatPerDeal);
    audio.play('coin');
    this.persist();
    this.inventoryUi?.refresh();
    this.openEncounter(ev, text);
  }

  /** Ausgang einer Begegnung (4.5C): Lohn, Meldung und – beim Kriegs-Nachschub – die Wirkung auf die Belagerung */
  private encounterEnd(ev: WorldEvent, near: boolean) {
    const s = this.save;
    if (!s) return;
    switch (ev.kind) {
      case 'schiffbruch': {
        if (ev.rescue?.choice !== 'eskorte') return;
        if (ev.outcome === 'gerettet') {
          const n = ev.survivors ?? 3;
          const gold = Math.round(RESCUE.escortGold * ev.dangerTier * n * this.goldMult(true));
          s.player.gold += gold;
          const def = this.world.islandDefs.find((i) => i.id === ev.rescue!.portId);
          const owner = def ? this.world.ownerFaction(def) : null;
          if (owner) { this.shiftStanding(owner, RESCUE.escortStanding); this.addHonor(owner, RESCUE.escortHonor); }
          // 6.0: Überlebende einer Seeschlacht: auch ihre eigene Flotte vergisst das nicht
          const fleet = ev.battle ? ev.power : null;
          if (fleet) { this.shiftStanding(fleet, AFTERMATH.standing); this.addHonor(fleet, AFTERMATH.honor); }
          this.grantXp(120 + ev.level * 14, 12 + ev.level);
          audio.play('win');
          this.overlay.showBanner('Schiffbrüchige gerettet!', `${ev.rescue.portName}: +${fmtInt(gold)} Gold${owner ? ` · ${FACTIONS[owner].name} +${RESCUE.escortStanding} Ansehen · Ehre +${RESCUE.escortHonor}` : ''}${fleet ? ` · Flotte (${FACTIONS[fleet].name}) +${AFTERMATH.standing} Ansehen` : ''}`);
        } else this.hud.toast(`Die Frist ist um: die Schiffbrüchigen gehen am nächsten Ufer von Bord – ohne Lohn für dich.`, 5);
        break;
      }
      case 'schmuggler': {
        if (ev.outcome !== 'gesiegt' || !ev.byPlayer) { if (near && ev.outcome === 'abgelaufen') this.hud.toast('Die Schmuggler lichten die Anker – das Rendezvous ist vorbei.', 4); return; }
        const gold = Math.round(SMUGGLER.bustGold * ev.dangerTier * this.goldMult(true));
        s.player.gold += gold;
        this.shiftStanding('marine', SMUGGLER.bustStanding);
        this.addHonor('marine', SMUGGLER.bustHonor);
        const left = (ev.offers ?? []).filter((o) => o.kind === 'ware' && !o.sold && o.good).map((o) => ({ good: o.good!, units: Math.ceil(o.units / 2) }));
        const got = left.length ? this.takeGoods(left) : '';
        this.grantXp(200 + ev.level * 18, 20 + ev.level);
        audio.play('win');
        this.overlay.showBanner('Schmuggler hochgenommen!', `+${fmtInt(gold)} Gold · Marine +${SMUGGLER.bustStanding} Ansehen${got ? ` · beschlagnahmt: ${got}` : ''}`);
        break;
      }
      case 'schatzjagd': {
        if (ev.outcome !== 'geborgen' || !ev.byPlayer) { if (near && ev.outcome === 'abgelaufen') this.hud.toast(`Die Schatzsuche auf ${ev.islandName} ist vorbei – andere waren schneller.`, 4); return; }
        const gold = Math.round((HUNT.gold + HUNT.goldPerLevel * ev.level) * (ev.mapped ? 1.25 : 1) * this.goldMult(true));
        s.player.gold += gold;
        const shards = HUNT.shards[0] + Math.floor(Math.random() * (HUNT.shards[1] - HUNT.shards[0] + 1));
        const u = (s.progress.unlocks ??= emptyUnlocks());
        u.shards = Math.min(9999, u.shards + shards);
        s.progress.stats.treasures++;
        this.grantXp(160 + ev.level * 16, 14 + ev.level);
        audio.play('treasure');
        this.overlay.showBanner('Schatz geborgen!', `${ev.islandName}: +${fmtInt(gold)} Gold · ${shards} Relikt-Splitter`);
        // Ausrüstung: Seltenheit nach der Gefahr der Insel (nie über dem eigenen Rang, das regelt die Beute selbst)
        if (Math.random() < HUNT.gearChance) this.dropGear(ev.dangerTier >= 4 ? 'episch' : ev.dangerTier >= 2 ? 'selten' : 'gewoehnlich');
        this.cosmeticDrop('treasure', 3400);
        this.socketDrop('truhe', 5200);
        this.questEvent({ type: 'treasure', island: ev.islandId ?? '' });
        break;
      }
      case 'nachschub': {
        const war = this.world.war;
        const side = ev.side ?? 'angreifer';
        const foe = ev.foe && FACTIONS[ev.foe as FactionId] ? (ev.foe as FactionId) : null;
        const me = this.world.playerEntityId;
        if (ev.outcome === 'angekommen') {
          if (ev.siegeId) war?.supplyArrived(ev.siegeId, side, { troops: SUPPLY.arriveTroops, morale: SUPPLY.arriveMorale, progress: SUPPLY.arriveProgress });
          if (ev.byPlayer) {
            const gold = Math.round(SUPPLY.escortGold * ev.dangerTier * this.goldMult(true));
            s.player.gold += gold;
            if (ev.power) { this.shiftStanding(ev.power, SUPPLY.standing); this.addHonor(ev.power, SUPPLY.honor); war?.awardMerit(me, ev.power, SUPPLY.meritEscort, `Nachschub nach ${ev.destName} eskortiert`, ev.islandId ?? null); }
            this.grantXp(240 + ev.level * 20, 22 + ev.level);
            audio.play('win');
            this.overlay.showBanner('Nachschub eskortiert!', `${ev.destName}: +${fmtInt(gold)} Gold${ev.power ? ` · ${FACTIONS[ev.power].name} +${SUPPLY.standing} Ansehen · Kriegspunkte` : ''}`);
          } else if (near) this.hud.toast(`Der ${supplyName(ev.power)} hat ${ev.destName} erreicht – die ${side === 'angreifer' ? 'Belagerer' : 'Verteidiger'} schöpfen neue Kraft.`, 5);
        } else if (ev.outcome === 'gesiegt') {
          if (ev.siegeId) war?.supplyLost(ev.siegeId, side, SUPPLY.lostMorale);
          if (ev.byPlayer) {
            const gold = Math.round(SUPPLY.interceptGold * ev.dangerTier * this.goldMult(true));
            s.player.gold += gold;
            const units = SUPPLY.cargo[0] + Math.floor(Math.random() * (SUPPLY.cargo[1] - SUPPLY.cargo[0] + 1));
            const got = this.takeGoods([{ good: 'kanonenstahl', units: Math.ceil(units / 2) }, { good: 'hartholz', units: Math.ceil(units / 2) }, { good: 'medizin', units: Math.ceil(units / 3) }]);
            if (ev.power) this.shiftStanding(ev.power, -SUPPLY.standing);
            if (foe) { this.shiftStanding(foe, SUPPLY.standing); this.addHonor(foe, SUPPLY.honor); war?.awardMerit(me, foe, SUPPLY.meritIntercept, `Nachschub nach ${ev.destName} abgefangen`, ev.islandId ?? null); }
            this.grantXp(220 + ev.level * 18, 20 + ev.level);
            audio.play('win');
            this.overlay.showBanner('Nachschub abgefangen!', `+${fmtInt(gold)} Gold · ${got}${foe ? ` · ${FACTIONS[foe].name} +${SUPPLY.standing} Ansehen · Kriegspunkte` : ''}`);
          } else if (near) this.hud.toast(`Der ${supplyName(ev.power)} nach ${ev.destName} ist verloren.`, 5);
        } else if (near) this.hud.toast(`Der ${supplyName(ev.power)} nach ${ev.destName} hat sich verspätet und kehrt um.`, 4);
        break;
      }
    }
    this.persist();
    this.inventoryUi?.refresh();
  }

  /** 6.0: Ausgang von Schatzwrack, Geisterschiff, Sturm-Bergung und Piratenjägern (die Truhe des Wracks zahlt `salvaged` aus) */
  private seaDramaEnd(ev: WorldEvent, near: boolean) {
    const s = this.save;
    if (!s) return;
    const mine = ev.outcome === 'gesiegt' && ev.byPlayer;
    if (ev.kind === 'schatzwrack') {
      if (near && !ev.claimed) this.hud.toast('Die Brandung hat das Schatzwrack zerschlagen. Nur die Möwen sind noch da.', 4);
      return;
    }
    if (ev.kind === 'geisterschiff') {
      if (!mine) { if (near && ev.outcome === 'abgelaufen') this.hud.toast('Das Leuchten vergeht, und mit ihm das Geisterschiff. Nur Nebel bleibt über dem Wasser.', 5); return; }
      const gold = Math.round((GHOST.gold + GHOST.goldPerLevel * ev.level) * this.goldMult(true));
      s.player.gold += gold;
      const shards = GHOST.shards[0] + Math.floor(Math.random() * (GHOST.shards[1] - GHOST.shards[0] + 1));
      const u = (s.progress.unlocks ??= emptyUnlocks());
      u.shards = Math.min(9999, u.shards + shards);
      this.grantXp(320 + ev.level * 26, GHOST.fame);
      audio.play('treasure');
      this.overlay.showBanner('Geisterschiff gebannt!', `+${fmtInt(gold)} Gold · ${shards} Relikt-Splitter · Ruhm +${GHOST.fame}`);
      if (Math.random() < 0.5) this.dropGear(ev.dangerTier >= 3 ? 'episch' : 'selten');
      this.cosmeticDrop('ghostFleet', 3600);
      this.socketDrop('truhe', 5200, 2);
    } else if (ev.kind === 'sturmbergung') {
      const R = STORM_RESCUE;
      if (ev.outcome === 'gerettet') {
        const gold = Math.round(R.gold * ev.dangerTier * this.goldMult(true));
        s.player.gold += gold;
        if (ev.power) { this.shiftStanding(ev.power, R.standing); this.addHonor(ev.power, R.honor); }
        s.progress.stats.rescued++;
        this.grantXp(200 + ev.level * 18, 20 + ev.level);
        audio.play('win');
        this.overlay.showBanner('Havarist gerettet!', `Der Kapitän dankt mit ${fmtInt(gold)} Gold${ev.power ? ` · ${FACTIONS[ev.power].name} +${R.standing} Ansehen · Ehre +${R.honor}` : ''}`);
      } else if (mine) {
        // wer einen Wehrlosen ausraubt, bekommt die Ladung – und den Ruf dazu
        const lo = R.units[0], hi = R.units[1], n = () => lo + Math.floor(Math.random() * (hi - lo + 1));
        const got = this.takeGoods([{ good: 'gewuerze', units: n() }, { good: 'stoffe', units: n() }]);
        if (ev.power) this.shiftStanding(ev.power, -R.plunderStanding);
        this.overlay.showBanner('Havarist ausgeraubt', `${got}${ev.power ? ` · ${FACTIONS[ev.power].name} −${R.plunderStanding} Ansehen` : ''}`);
        audio.play('bell');
      } else { if (near && ev.outcome === 'verloren') this.hud.toast('Zu spät: der Kauffahrer ist gesunken. Seine Ladung treibt noch auf dem Wasser.', 5); return; }
    } else if (ev.kind === 'piratenjaeger') {
      if (!mine) return;
      const gold = Math.round(JAEGER.gold * ev.dangerTier * ev.ships.length * this.goldMult(true));
      s.player.gold += gold;
      this.grantXp(180 + ev.level * 18, 22 + ev.dangerTier * 6);
      audio.play('win');
      this.overlay.showBanner('Piratenjäger besiegt!', `Ihre Kopfgeldkasse: +${fmtInt(gold)} Gold`);
    }
    this.persist();
    this.inventoryUi?.refresh();
  }

  /** Zeichen des lebendigen Meeres für Kompass und Karten: Ereignisse in Sichtweite der Signale, Konvois in der Nähe */
  private seaPois(out: Poi[], range: number, convoyRange: number) {
    const live = this.world.seaEvents;
    if (!live || this.world.raid) return;
    const pos = this.world.playerPos;
    const KIND: Record<string, PoiKind> = { schatzgaleone: 'galeone', blockade: 'blockade', treibgut: 'flotsam', weltboss: 'worldboss', schiffbruch: 'castaway', schmuggler: 'smuggler', schatzjagd: 'hunt', nachschub: 'supply', schatzwrack: 'wreck', geisterschiff: 'ghost', sturmbergung: 'distress', piratenjaeger: 'hunters' };
    // eine Eskorte Schiffbrüchiger zeigt ihren Zielhafen immer, eine Schatzkarte ihren Suchbereich auch fern
    for (const m of live.marks()) if (m.escort || Math.hypot(m.x - pos.x, m.z - pos.z) < range || (m.kind === 'schatzjagd' && live.director.eventById(m.id)?.mapped)) out.push({ x: m.x, z: m.z, kind: KIND[m.kind], name: m.name, color: m.kind === 'nachschub' && m.power ? FACTIONS[m.power].color : undefined });
    for (const c of live.convoyMarks()) if (Math.hypot(c.x - pos.x, c.z - pos.z) < convoyRange) out.push({ x: c.x, z: c.z, kind: 'convoy', name: c.name, color: c.threatened ? '#FF4A3A' : undefined });
  }

  /** Kompassleiste: Punkte mit Peilung (Welt) und Entfernung */
  private updateCompass() {
    const on = this.state.is('play') && !!this.save;
    this.compass.setVisible(on);
    if (!on) return;
    const pos = this.world.playerPos;
    this.compass.update(this.world.cameraYaw, this.desk.compass(), sectorLabel(pos.x, pos.z));
  }

  /** Ansehen bei einer Weltmacht ändern (−100 … 100); wechselt die Haltung der Marine, meldet das eine Nachricht */
  private shiftStanding(id: FactionId, delta: number) {
    const s = this.save;
    if (!s) return;
    s.progress.standing ??= {};
    const before = s.progress.standing[id] ?? 0, after = clampStanding(before + delta);
    s.progress.standing[id] = after;
    if (id === 'marine' && marineStance(before) !== marineStance(after)) {
      const st = marineStance(after);
      this.hud.toast(`Die Marine ist dir jetzt ${STANCE_LABEL[st]} gesinnt${st === 'feindlich' ? ' – ihre Schiffe und Festungen greifen an!' : st === 'verbuendet' ? ' – kein Angriff, ihre Hauptquartiere sind tabu.' : '.'}`, 4);
    }
    // Dienststatus der Marine: ihre Schiffe helfen im Kampf, Weißwacht ist dein Stützpunkt
    if (id === 'marine' && hasService(before) !== hasService(after)) this.hud.toast(hasService(after) ? 'Marine-Dienststatus erreicht: Ihre Schiffe helfen dir im Kampf, Weißwacht ist dein sicherer Stützpunkt.' : 'Der Marine-Dienststatus ist verloren.', 5);
    // andere Mächte: Stufenwechsel melden (ab „Freundlich“ passieren ihre Schiffe friedlich)
    if (id !== 'marine' && delta !== 0 && repTier(before).id !== repTier(after).id) {
      this.hud.toast(`Ansehen bei ${FACTIONS[id].name}: ${repTier(after).label}${isPeaceful(after) && !isPeaceful(before) ? ' – ihre Schiffe lassen dich in ihrem Sektor friedlich passieren.' : !isPeaceful(after) && isPeaceful(before) ? ' – die friedliche Durchfahrt ist vorbei.' : '.'}`, 4);
    }
  }

  // ---------- Fraktions-Ehre und Ruf (Seeschlachten an den Grenzen) ----------

  /** Macht des Hafens, in dem der Spieler gerade liegt (Rabatt nach Ansehen); null auf See und in Ankerglück */
  private harborFid: FactionId | null = null;
  /** Insel des geöffneten Hafens (Markt, Kontor) */
  harborDef: IslandDef | null = null;

  /** Hafen-Tarif der Macht, in deren Hafen du liegst (Ansehen und Ehre: bis −25 %, feindlich: Schwarzmarkt +35 %, ab −60 gesperrt); Freihäfen: Grundpreis */
  tariff(fid: FactionId | null = this.harborFid): Tariff {
    const s = this.save;
    return tariffOf(fid ? s?.progress.standing?.[fid] ?? 0 : 0, fid ? s?.progress.reputation?.honor?.[fid] ?? 0 : 0, !!fid);
  }
  /** Faktor auf Werft-Preise (Reparatur, Ausbau, Munition): Tarif minus Baupläne, zwischen 0,4 und 1,6 */
  private yardK() { return Math.min(1.6, Math.max(0.4, this.tariff().factor - blueprintDiscount(this.save?.progress.reputation?.blueprints ?? []))); }
  /** Faktor auf Heuer, Truppen, Bett und Waren */
  private crewK() { return this.tariff().factor; }
  /** Preis im Laden dieses Hafens: Grundpreis mal Tarif, aufgerundet */
  priceAt(base: number) { return Math.max(base > 0 ? 1 : 0, Math.ceil(base * this.crewK())); }
  restPrice() { return Math.max(1, Math.round(REST_PRICE * this.crewK())); }

  /** Anzeige im Hafenmenü: Ansehen bei der Hafenmacht und was es einbringt */
  harborStanding() {
    const f = this.harborFid;
    if (!f) return null;
    const st = this.save?.progress.standing?.[f] ?? 0;
    return { id: f, name: FACTIONS[f].name, color: FACTIONS[f].color, tier: repTier(st).label, discount: Math.max(0, this.tariff().discount), surcharge: Math.max(0, -this.tariff().discount), blueprints: blueprintDiscount(this.save?.progress.reputation?.blueprints ?? []) };
  }

  get inHarbor() { return !!this.harborFid; }

  /** In Ankerglück: alle anderthalb Minuten die Bildnisse der Taverne auffrischen (Bewerber und Anwärter wechseln); drei kleine Schritte über drei Takte */
  private warmFaces() {
    if (this.faceStep < 0) { if (performance.now() < this.faceAt) return; this.faceStep = 0; }
    const p = this.world.playerPos;
    if (!this.state.is('play') || this.world.threat > 0.12 || Math.hypot(p.x - HOME_SPAWN.x, p.z - HOME_SPAWN.z) > 260) return;
    this.faceStep = this.menus.warmTavern(this.faceStep);
    if (this.faceStep < 0) this.faceAt = performance.now() + 90_000;
  }
  private faceStep = 0;
  private faceAsk = 0;
  private faceAt = 0;

  /** Daten für das Fenster „Ruf & Ehre“ */
  reputationView() {
    const s = this.save;
    const rep = s?.progress.reputation ?? emptyReputation();
    return {
      rows: FACTION_IDS.map((id) => {
        const st = s?.progress.standing?.[id] ?? 0;
        return { id, name: FACTIONS[id].name, color: FACTIONS[id].color, standing: st, tier: repTier(st).label, honor: rep.honor[id] ?? 0, title: honorTitle(rep.honor[id] ?? 0), bounty: rep.bounty[id] ?? 0, discount: harborDiscount(st) };
      }),
      service: hasService(s?.progress.standing?.marine ?? 0),
      blueprints: [...rep.blueprints],
      blueprintDiscount: blueprintDiscount(rep.blueprints),
      battles: rep.battles,
      log: [...rep.log].reverse(),
      gold: s?.player.gold ?? 0,
    };
  }

  /** Kopfgeld bei einer Macht bezahlen (nur im Hafen): die Jäger lassen von dir ab, das Ansehen erholt sich etwas */
  payBounty(f: FactionId): string {
    const s = this.save;
    const rep = s?.progress.reputation;
    if (!s || !rep) return '';
    const b = rep.bounty[f] ?? 0;
    if (b <= 0) return 'Auf dich ist kein Kopfgeld ausgesetzt.';
    if (!this.harborFid) return 'Kopfgeld lässt sich nur in einem Hafen begleichen.';
    if (s.player.gold < b) return `Das Kopfgeld beträgt ${b} Gold – dafür fehlen ${b - s.player.gold}.`;
    s.player.gold -= b;
    delete rep.bounty[f];
    this.shiftStanding(f, STANDING_EVENTS.bountyPaid);
    audio.play('coin');
    this.persist();
    return `Kopfgeld bei ${FACTIONS[f].name} beglichen (${b} Gold).`;
  }

  /** Kopfgeld senken (zum Beispiel wenn ein Jäger versenkt wurde) */
  private payBountyDown(f: FactionId, n: number) {
    const rep = this.save?.progress.reputation;
    const b = rep?.bounty[f] ?? 0;
    if (!rep || b <= 0) return;
    if (b - n <= 0) delete rep.bounty[f]; else rep.bounty[f] = b - n;
  }

  private battleStarted(m: BattleMark, where: string) {
    this.hud.toast(`⚔ Seeschlacht: ${FACTIONS[m.a].name} gegen ${FACTIONS[m.b].name} im ${where}! Rauch und Geschützdonner am Horizont.`, 6);
    audio.play('bell', 0.5);
  }

  /**
   * Eine Seeschlacht, in die der Spieler eingegriffen hat, ist vorbei: Bilanz auswerten. Nur eine Seite beschossen = Partei ergriffen
   * (Ehre und Ansehen beim Verbündeten; die andere Macht ist verstimmt); beide Seiten = Doppelspiel (Doppel-Loot, Waren, Bauplan, aber
   * Ansehensverlust bei beiden Mächten und der Marine, Kopfgeld und Jäger).
   */
  private battleEnded(r: BattleResult) {
    const s = this.save;
    if (!s) return;
    const rep = (s.progress.reputation ??= emptyReputation());
    const o = battleOutcome(r.stats, rep.blueprints);
    if (o.verdict.kind === 'none') return;
    const name = (f: string) => FACTIONS[f as FactionId].name;
    const lines: string[] = [];
    applyOutcome(rep, o, (f, d) => this.shiftStanding(f, d), s.meta.playTime, o.text);
    for (const [f, d] of Object.entries(o.honor)) lines.push(`Ehre ${name(f)} +${d}`);
    for (const [f, d] of Object.entries(o.standing)) lines.push(`${name(f)} ${d > 0 ? '+' : '−'}${Math.abs(d as number)} Ansehen`);
    if (o.verdict.kind === 'both') {
      const got: string[] = [];
      for (let i = 0; i < o.goods; i++) {
        const id = ['segeltuch', 'planken', 'proviant'][i % 3];
        if (addItem(s.gear, id, 1, this.bagMax(CONSUMABLE_BY_ID[id])) > 0) got.push(CONSUMABLE_BY_ID[id].n); else s.player.gold += 60;
      }
      if (got.length) lines.push(`Waren: ${got.join(', ')}`);
      if (o.blueprint) lines.push(`Bauplan ${name(o.blueprint.replace('bauplan_', ''))}: Werft −${Math.round(REP.blueprintDiscount * 100)} %`);
      lines.push(`Kopfgeld ${Object.entries(o.bounty).map(([f, d]) => `${name(f)} ${d}`).join(', ')}`);
      this.world.naval?.callHunters();
    }
    const [A, B] = r.sides;
    this.overlay.showBanner(o.verdict.kind === 'both' ? 'Doppelspiel!' : 'Partei ergriffen!', o.verdict.kind === 'both' ? `${name(A)} und ${name(B)} jagen dich · Doppel-Loot` : o.text);
    this.hud.toast(lines.join(' · '), 8);
    audio.play(o.verdict.kind === 'both' ? 'crack' : 'win');
    // 4.93-Audio: Partei ergriffen und gewonnen – das Sieg-Thema
    if (o.verdict.kind !== 'both') audio.celebrate(14);
    if (this.playerRank >= 5) this.dropWarlord(o.verdict.kind === 'both' ? 0.25 : 0.15, 'Seeschlacht an der Grenze');
    this.persist();
    this.inventoryUi?.refresh();
  }

  private updateQuestHud(frameDt: number) {
    const s = this.save;
    if (!s) return;
    this.hud.setPotions(s.gear.potions);
    const goal = this.raidView?.goal ?? null, t = goal || this.raidCmd.pending ? null : this.quests?.tracked();
    // Übungsschiff wie in 1.0, sobald eine frühe Aufgabe Versenken oder Entern verlangt
    if (t && (t.q.id === 'k1' || t.q.id === 'a1_prise') && (t.step.type === 'sink' || t.step.type === 'board')) this.world.ensureTraining(t.step.type === 'board');
    const bt = t ? this.questTarget() : null;
    this.world.setBeacon(bt ? { x: bt.x, z: bt.z, r: this.story.goal()?.r ?? 12 } : null);
    if (goal) {
      const pos = this.world.playerPos, dx = goal.x - pos.x, dz = goal.z - pos.z;
      this.hud.setQuest({ title: goal.title, step: goal.step, angle: wrapAngle(this.world.cameraYaw - Math.atan2(dx, dz)), dist: Math.hypot(dx, dz), frac: goal.frac, raid: true });
    } else if (!t) this.hud.setQuest(null);
    else {
      const target = bt;
      const pos = this.world.playerPos;
      let angle: number | null = null, dist: number | null = null;
      if (target) {
        const dx = target.x - pos.x, dz = target.z - pos.z;
        dist = Math.hypot(dx, dz);
        const rel = this.world.cameraYaw - Math.atan2(dx, dz);
        angle = wrapAngle(rel);
      }
      const need = 'count' in t.step ? t.step.count ?? 1 : 1;
      const frac = need > 1 ? Math.min(1, t.count / need) : null;
      this.hud.setQuest({ title: t.q.title, step: stepText(t.step, t.count), angle, dist, frac, main: !!t.q.main });
    }
    // Minikarte etwa 10× pro Sekunde
    this.mapT -= frameDt;
    if (this.mapT <= 0) {
      // eigenes Gesicht: bis das Bild da ist, alle 2 s neu bestellen (der jüngste Wunsch kommt zuerst dran, ein Fehlversuch bleibt nicht stehen)
      if (this.faceV !== this.world.lookVersion && this.world.playerLook && performance.now() > this.faceAsk) {
        const f = facePic(lookFace('me', this.world.playerLook));
        this.hud.setFace(f);
        if (f.img) this.faceV = this.world.lookVersion; else this.faceAsk = performance.now() + 2000;
      }
      this.mapT = 0.1;
      this.warmFaces();
      const c = this.hud.miniCanvas();
      if (c) drawMiniMap(c.ctx, c.size, this.chartIslands(), this.knownIsland, this.mapMarkers(), this.mapOpts);
    }
  }

  /** Erfahrung und Ruhm vergeben, Stufen und Ränge prüfen */
  private grantXp(xp: number, fame: number) {
    const s = this.save;
    if (!s) return;
    const p = s.player;
    const rankBefore = rankName(p.faction, p.fame);
    const famePassive = this.world.faji?.passives.fame ?? 0;
    // 4.7A: in Prolog und Einführung kommen die Stufen nur aus der Geschichte (Waffenmeister: 2, Faji-Kristall: 3)
    if (isPrivate(s.progress.instance ?? legacyInstance())) xp = 0;
    p.fame = Math.max(0, p.fame + Math.round(fame * (fame > 0 ? 1 + famePassive : 1)));
    // 4.6E: Stufen bis 100 (Stufe 101 nur über den Aufstieg); je Aufstieg ein Talentpunkt (aus der Stufe gerechnet). 4.6H: es gibt nur noch
    // diesen einen Topf (Talentbäume und Faji-Techniken, Tasten N und K)
    const lv = applyXp(p.level, p.xp, xp);
    p.level = lv.level;
    p.xp = lv.xp;
    const up = lv.ups > 0;
    const rankAfter = rankName(p.faction, p.fame);
    if (up) {
      this.applyPower();
      this.world.healPlayer();
      this.world.faji?.refresh(p.level, this.activeStyle());
      audio.play('level');
      const n = lv.ups;
      this.overlay.showBanner(`Stufe ${p.level}!`, `+${n} Talentpunkt${n > 1 ? 'e' : ''} (Taste N oder K) · mehr Leben und Angriffskraft${p.level >= TALENT.levelCap ? ' · Höchststufe erreicht!' : ''}`);
      this.checkAwakening();
      // 4.6G: Endgame-Ausrüstung ab Stufe 80 (Kriegsherren-Meilensteine, Sturmkrone-Souverän mit 100)
      this.grantEndgame(2600);
    } else if (rankAfter !== rankBefore) {
      this.overlay.showBanner(rankAfter, 'Neuer Rang!');
    }
    this.showPlayer(rankAfter);
  }

  // ---------- Faji ----------

  /** Faji-Erwachen: ab Stufe 15 erwacht der Zweig mit den meisten Punkten (ab 9) */
  checkAwakening(force?: Branch) {
    const s = this.save;
    if (!s) return;
    const sk = s.skills;
    let branch: Branch | null = force ?? null;
    if (!branch) {
      if (s.player.level < 15) return;
      const best = (Object.keys(BRANCHES) as Branch[]).filter((b) => !sk.awakened.includes(b)).sort((a, b) => branchPoints(sk.learned, b) - branchPoints(sk.learned, a))[0];
      if (!best || branchPoints(sk.learned, best) < 9) return;
      branch = best;
    }
    if (sk.awakened.includes(branch)) return;
    sk.awakened.push(branch);
    this.grantTalentBonus(2);
    const info = BRANCHES[branch];
    this.world.awaken(info.col);
    this.after(() => this.overlay.showCutin('Faji-Erwachen!', info.col), 600);
    this.after(() => this.overlay.showBanner(`${info.n} erwacht!`, '+2 Talentpunkte · neue Meisterfähigkeit freigeschaltet'), 2200);
    this.persist();
  }

  // ---------- Werft ----------

  get shipState() { return this.save?.ship ?? null; }
  get playerGold() { return this.save?.player.gold ?? 0; }
  get playerRank() { return this.save ? rankIndex(this.save.player.fame) : 0; }

  /**
   * 5.0b: Flaggschiff-Tausch am Hafenmeister – Klasse, Ausbau und Rumpf des Flottenschiffs werden das gefahrene Schiff. Die Klasse kommt in den
   * Besitz (`ship.owned`), ihre Ausbaustufen nach `ship.evo`; das alte Flaggschiff liegt als Flottenschiff im Dock (`FleetCommand.swap`).
   */
  private takeFlagship(tier: number, evo: ShipEvolution, hull: number) {
    const s = this.save;
    if (!s) return;
    this.world.clearShipPreview();
    if (!s.ship.owned.includes(tier)) s.ship.owned.push(tier);
    (s.ship.evo ??= {})[String(tier)] = { ...evo };
    s.ship.tier = tier;
    s.ship.hull = Math.max(0.05, Math.min(1, hull));
    this.qaRealTier = null;
    this.adminShipOn = false;
    this.world.setShip(tier, s.ship.look, s.ship.ammo, s.ship.hull, s.player.faction);
    this.applyPower();
    this.crewCmd.refresh();
  }

  /** Schiffsklasse kaufen oder wechseln. Liefert eine Meldung. */
  shipyardSelect(tier: number): string {
    const s = this.save;
    if (!s) return '';
    this.world.clearShipPreview();
    const cls = SHIP_CLASSES[tier];
    // Wechsel zwischen eigenen Schiffen repariert nicht umsonst: der Zustand bleibt, nur ein neu gekauftes Schiff ist heil
    let hull = Math.max(0.05, this.world.ship.hull / Math.max(1, this.world.ship.maxHull));
    let tradeMsg = '';
    if (!s.ship.owned.includes(tier)) {
      if (rankIndex(s.player.fame) < cls.rank) return `Rang „${rankName(s.player.faction, FAME_THRESHOLDS[cls.rank])}“ nötig.`;
      if (s.player.gold < cls.price) return `Dafür fehlen ${cls.price - s.player.gold} Gold.`;
      s.player.gold -= cls.price;
      // Inzahlungnahme: die Werft erstattet die Hälfte des Goldwerts der Ausbauten des bisherigen Schiffs; es wird dafür wieder auf Stufe 1 zurückgebaut
      const oldName = SHIP_CLASSES[s.ship.tier].n;
      const { refund } = applyShipPurchase(s.ship, tier);       // das neue Schiff beginnt auf Stufe 1 und muss in der Werft ausgebaut werden
      if (refund > 0) {
        s.player.gold += refund;
        tradeMsg = ` Inzahlungnahme: ${fmtInt(refund)} Gold für die Ausbauten deiner ${oldName}.`;
      }
      hull = 1;
    }
    s.ship.hull = hull;
    s.ship.tier = tier;
    this.qaRealTier = null;   // ein echter Werft-Wechsel beendet die Prüf-Klasse (`?ship=`) und die Klasse des Admin-Menüs
    this.adminShipOn = false;
    this.world.setShip(tier, s.ship.look, s.ship.ammo, s.ship.hull, s.player.faction);
    this.applyPower();
    this.syncFleet();
    this.persistNow();
    return `${cls.n} bereit zum Auslaufen!${tradeMsg}`;
  }

  shipyardLook(look: ShipLook) {
    const s = this.save;
    if (!s) return;
    this.world.clearShipPreview();
    s.ship.look = look;
    this.world.setShip(s.ship.tier, look, s.ship.ammo, this.world.ship.hull / this.world.ship.maxHull, s.player.faction);
    this.persist();
  }

  /**
   * 4.9.8c-6: Werft-Reiter „Deko & Galionsfigur“ – Besitz, Auswahl und ob das Schiff als Gold-Master steht (nur dort sichtbar). 4.9.8c-7: Besitz =
   * Verdientes ∪ Admin-Freischaltungen (`progress.adminCosmetics`); `admin` = Zahl der Stücke, die allein das Admin-Menü freigeschaltet hat.
   */
  cosmeticsView(): { own: ShipCosmeticsSave; fig: FigureheadCosmeticId | null; gold: boolean; fx: ShipEffectId | null; gm: boolean; shipName: string; admin: number } | null {
    const s = this.save;
    if (!s) return null;
    const earned = (s.ship.cosmetics ??= emptyCosmetics());
    const own = effectiveCosmetics(earned, s.progress.adminCosmetics);
    const extra = adminOnly(earned, s.progress.adminCosmetics);
    const l = s.ship.look;
    const fig = isFigureheadId(l.fig) && own.figs.includes(l.fig) ? l.fig : null;
    const fx = isShipEffectId(l.fx) && own.fx.includes(l.fx) ? l.fx : null;
    return { own, fig, gold: !!fig && l.figGold === true && own.gold.includes(fig), fx, gm: this.world.ship.goldMaster, shipName: SHIP_CLASSES[s.ship.tier]?.n ?? '', admin: extra.figs.length + extra.gold.length + extra.fx.length };
  }

  /**
   * 4.9.8c-6: Endgame-Kosmetik ausrüsten (`fig` = Galionsfigur oder null, `gold` = Gold-Fassung umschalten, `fx` = Effekt oder null). Nur Besessenes;
   * das Schiff wird neu gebaut (die alte Figur und die alten Effekt-Träger geben ihren Grafikspeicher dabei sofort frei). Rückgabe: Meldung.
   */
  equipCosmetic(kind: 'fig' | 'gold' | 'fx', id: string | null): string {
    const v = this.cosmeticsView();
    const s = this.save;
    if (!v || !s) return '';
    const look: ShipLook = { ...s.ship.look };
    if (kind === 'fig') {
      if (id === null) { delete look.fig; delete look.figGold; }
      else if (isFigureheadId(id) && v.own.figs.includes(id)) {
        look.fig = id;
        // die Gold-Fassung bleibt gewählt, wenn die neue Figur auch eine besitzt
        if (v.gold && v.own.gold.includes(id)) look.figGold = true; else delete look.figGold;
      } else return 'Diese Galionsfigur besitzt du noch nicht.';
    } else if (kind === 'gold') {
      if (!v.fig || !v.own.gold.includes(v.fig)) return 'Für diese Figur hast du keine Mythic-Gold-Fassung.';
      if (v.gold) delete look.figGold; else look.figGold = true;
    } else {
      if (id === null) delete look.fx;
      else if (isShipEffectId(id) && v.own.fx.includes(id)) look.fx = id;
      else return 'Diesen Schiffs-Effekt besitzt du noch nicht.';
    }
    if (cosmeticKey(look) === cosmeticKey(s.ship.look)) return '';
    this.shipyardLook(look);
    if (kind === 'fx') return id ? `${SHIP_EFFECTS[id as ShipEffectId].name} entzündet.` : 'Schiffs-Effekt gelöscht.';
    if (kind === 'gold') return look.figGold ? 'Mythic-Gold-Fassung angebracht.' : 'Basis-Fassung angebracht.';
    return look.fig ? `${FIGUREHEADS[look.fig as FigureheadCosmeticId].name} angebracht.` : 'Galionsfigur abgenommen.';
  }

  // ---------- Admin-Menü „Schiffe & Kosmetik (Admin)“ (4.9.8c-7) ----------

  /** Ausbaustufen des Admin-Menüs für diese Sitzung (gilt vor `?evo=`, nie gespeichert); null = die eigenen Stufen der Klasse */
  private adminEvo: ShipEvolution | null = null;
  /** Hat das Admin-Menü die Klasse gewechselt? (die echte Klasse hält `qaRealTier`, `writeSave` legt sie zurück in den Stand) */
  private adminShipOn = false;

  /** Ansicht des Admin-Menüs: gefahrene Klasse, wirksame Ausbaustufen, Kosmetik, Sperren */
  adminView() {
    const s = this.save;
    const cos = this.cosmeticsView();
    if (!s || !cos) return null;
    const earned = s.ship.cosmetics ?? emptyCosmetics();
    return {
      tier: s.ship.tier,
      realTier: this.qaRealTier ?? s.ship.tier,
      evo: this.adminEvo ?? EVO_QA.evo ?? evolutionOf(s.ship, s.ship.tier),
      evoOverride: !!this.adminEvo,
      cos,
      earned: earned.figs.length + earned.gold.length + earned.fx.length,
      shipBlock: this.adminShipBlock(),
      worldBlock: this.world.prologueRunning ? 'Im Prolog führt die Geschichte Regie über Zeit und Wetter.' : '',
      orkanLeft: this.world.env.weather.forcedSeconds,
      time: this.world.env.time,
    };
  }

  /** Warum Klasse und Ausbaustufen gerade nicht wechseln dürfen ('' = frei) */
  private adminShipBlock(): string {
    const s = this.save;
    if (!s) return 'Kein Spielstand.';
    if (this.world.prologueRunning) return 'Im Prolog fährt das Schiff der Geschichte.';
    const inst = s.progress.instance ?? legacyInstance();
    if (isPrivate(inst) && !inst.ship) return 'Dein erstes Schiff bekommst du erst in der Einführung.';
    if (this.world.raid) return 'Während einer Belagerung bleibt das Schiff, wie es ist.';
    if (this.world.isBoarding) return 'Erst das Entern beenden.';
    return '';
  }

  /**
   * Klasse sofort wechseln (Schaluppe … Leviathan) – derselbe Weg wie die Werft (`setShip`, `applyPower`, `syncFleet`), aber nur für diese Sitzung:
   * der Spielstand behält die eigene Klasse (wie der Prüf-Schalter `?ship=`). Rückgabe: Meldung.
   */
  /** 4.9.8c-13: Klassenwechsel des Admin-Menüs erst nach dem Laden des Gold-Master-Modells samt Kern-Ausstattung (kein Alt-Modell dazwischen) */
  async adminSetShipReady(tier: number): Promise<string> {
    const why = this.adminShipBlock();
    if (why || !this.save || !SHIP_CLASSES[tier]) return why;
    await this.world.readyOwnShip(tier, this.adminEvo ?? this.save.ship.evo?.[String(tier)]);
    return this.adminSetShip(tier);
  }

  adminSetShip(tier: number): string {
    const s = this.save;
    const cls = SHIP_CLASSES[tier];
    if (!s || !cls) return '';
    const why = this.adminShipBlock();
    if (why) return why;
    if (tier === s.ship.tier) return `Die ${cls.n} fährt schon.`;
    this.world.clearShipPreview();
    const hull = Math.max(0.05, this.world.ship.hull / Math.max(1, this.world.ship.maxHull));
    if (this.qaRealTier === null) this.qaRealTier = s.ship.tier;
    if (tier === this.qaRealTier) this.qaRealTier = null;
    this.adminShipOn = this.qaRealTier !== null;
    s.ship.tier = tier;
    this.world.setShip(tier, s.ship.look, this.world.ship.ammo, hull, s.player.faction);
    this.applyPower();
    this.syncFleet();
    return this.qaRealTier === null ? `Zurück auf deiner eigenen ${cls.n}.` : `${cls.n} bereit (Admin, nur diese Sitzung – gespeichert bleibt deine ${SHIP_CLASSES[this.qaRealTier].n}).`;
  }

  /** Ausbaustufen sofort setzen (`null` = wieder die eigenen); über `Ship.setEvolution` in `applyPower`, nur für diese Sitzung */
  adminSetEvo(evo: ShipEvolution | null): string {
    const why = this.adminShipBlock();
    if (why) return why;
    this.world.clearShipPreview();
    this.adminEvo = evo ? { ...evo } : null;
    this.applyPower();
    return evo ? `Ausbaustufen ${evoLabel(evo)} (Rumpf/Segel/Kanonen, Admin, nur diese Sitzung).` : 'Wieder die eigenen Ausbaustufen.';
  }

  /** „Alles freischalten“: alle 7 Galionsfiguren (Basis und Gold) und alle 5 Schiffs-Effekte – getrennt vom Verdienten gespeichert */
  adminUnlockAll(): string {
    const s = this.save;
    if (!s) return '';
    s.progress.adminCosmetics = adminGrantAll();
    this.persist();
    return 'Alles freigeschaltet: 7 Galionsfiguren mit Mythic-Gold und 5 Schiffs-Effekte (Admin-Freischaltung, getrennt vom Verdienten).';
  }

  /** Kosmetik aus dem Admin-Menü anlegen: ein noch fehlendes Stück schaltet das Admin-Menü dabei einzeln frei (ebenfalls getrennt vom Verdienten) */
  adminEquip(kind: 'fig' | 'gold' | 'fx', id: string | null): string {
    const s = this.save;
    const v = this.cosmeticsView();
    if (!s || !v) return '';
    if (kind === 'fig' && id && isFigureheadId(id) && !v.own.figs.includes(id)) { const a = (s.progress.adminCosmetics ??= emptyCosmetics()); a.figs.push(id); }
    else if (kind === 'fx' && id && isShipEffectId(id) && !v.own.fx.includes(id)) { const a = (s.progress.adminCosmetics ??= emptyCosmetics()); a.fx.push(id); }
    else if (kind === 'gold' && v.fig && !v.gold && !v.own.gold.includes(v.fig)) { const a = (s.progress.adminCosmetics ??= emptyCosmetics()); if (!a.figs.includes(v.fig)) a.figs.push(v.fig); a.gold.push(v.fig); }
    const msg = this.equipCosmetic(kind, id);
    this.persist();
    return msg;
  }

  /**
   * „Admin-Freischaltungen zurücksetzen“: entfernt genau die Admin-Gaben (alles Verdiente bleibt), legt nur so besessene Kosmetik ab und beendet
   * Klasse und Ausbaustufen des Admin-Menüs.
   */
  adminReset(): string {
    const s = this.save;
    if (!s) return '';
    const parts: string[] = [];
    if (s.progress.adminCosmetics) { delete s.progress.adminCosmetics; parts.push('Admin-Kosmetik entfernt'); }
    const look = lookAfterAdminReset(s.ship.look, s.ship.cosmetics);
    if (cosmeticKey(look) !== cosmeticKey(s.ship.look)) this.shipyardLook(look);
    if (this.adminShipOn && this.qaRealTier !== null && !this.adminShipBlock()) { this.adminSetShip(this.qaRealTier); parts.push('eigenes Schiff zurück'); }
    if (this.adminEvo && !this.adminShipBlock()) { this.adminSetEvo(null); parts.push('eigene Ausbaustufen'); }
    this.persist();
    return parts.length ? `${parts.join(' · ')}. Verdientes bleibt.` : 'Es gab keine Admin-Freischaltungen.';
  }

  /** „Tag“ / „Nacht“: Uhrzeit springen (Mittag bzw. Mitternacht) */
  adminTime(which: 'tag' | 'nacht'): string {
    if (this.world.prologueRunning) return '';
    this.world.env.time = ADMIN_TIME[which];
    return which === 'tag' ? 'Es ist Mittag.' : 'Es ist Mitternacht.';
  }

  /** 6.0: „Die Leuchtende See“ – klare Nacht am Ort des Spielers, das Meer ringsum leuchtet einige Minuten */
  adminBiolum(): string {
    // der 24-h-Orkan aus dem Werkzeug weicht der klaren Nacht
    if (this.world.env.weather.forcedSeconds > 0 && !this.world.prologueRunning && !this.world.raid) this.world.env.weather.force('klar', 0);
    return this.world.triggerBiolum() ? 'Die Leuchtende See: klare Nacht, das Meer ringsum antwortet mit Licht.' : 'Gerade nicht möglich: im Vorspiel und während einer Belagerung ruht die Leuchtende See.';
  }

  /** „24-h-Orkan“: Orkan für 24 Spielstunden (Regionen und Wetterzellen ruhen so lange), danach kehrt das gewohnte Wetter zurück; nie im Spielstand */
  adminOrkan(): string {
    if (this.world.prologueRunning) return '';
    const env = this.world.env;
    const secs = (ADMIN_ORKAN_HOURS * DAY_MINUTES * 60) / 24 / Math.max(0.05, env.timeSpeed || 1);
    env.weather.force('orkan', secs, true);
    return `Orkan für ${ADMIN_ORKAN_HOURS} Spielstunden – danach kehrt das gewohnte Wetter zurück.`;
  }

  /** „Schadens-Test (Lecks)“: zwei Lecks an der Wasserlinie des eigenen Schiffs */
  adminLeaks(): string {
    if (this.world.prologueRunning) return '';
    const r = this.world.adminLeaks(2);
    if (!r.made) return 'Kein freier Platz für ein Leck (oder das Schiff sinkt gerade).';
    return `${r.made} ${r.made === 1 ? 'Leck' : 'Lecks'} geschlagen${r.frozen ? ' – am Steg bzw. vor Anker dringt kein Wasser ein (Hafenschutz); auf offener See läuft die Bilge voll.' : ' – die Bilge läuft voll: pumpen und flicken!'}`;
  }

  /** 5.0a Admin „Crew & Gacha“: Zustand für das Fenster */
  crewAdminView() {
    const r = this.save?.roster;
    if (!r) return null;
    const v = this.crewCmd.hudView();
    return { letters: r.letters, coins: r.coins, trinkets: r.trinkets.length, officers: r.officers.length, sim: this.crewSimPlayers + 1, crew: this.crewCmd.crew, v, deck: this.world.crewDeck?.stats ?? null };
  }

  /** 5.0a Admin „Crew & Gacha“: Werkzeug ausführen (Meldung für das Fenster) */
  adminCrew(kind: 'letters' | 'elite' | 'morale' | 'wound' | 'fallen' | 'expire' | 'leak' | 'sim', arg = 0): string {
    const s = this.save, r = s?.roster;
    if (!s || !r) return 'Kein Spielstand.';
    const tier = s.ship.tier, t = s.meta.playTime;
    let m = '';
    switch (kind) {
      case 'letters': m = adminLetters(r); break;
      case 'elite': m = adminElite(r, tier); break;
      case 'morale': m = adminMorale(r); break;
      case 'wound': m = adminWound(r, tier, t); break;
      case 'fallen': m = adminFallen(r, tier); break;
      case 'expire': m = adminExpire(r); break;
      case 'leak': {
        if (this.world.prologueRunning) return '';
        const q = this.world.adminLeaks(1, 3);
        m = q.made ? `Schweres Leck (Stufe 3) geschlagen${q.zone === 3 ? ' – im Unterdeck (Zone 3): die Schadenskontrolle (F2) eilt über die Treppe hinab' : ' – diese Klasse flickt von der Reling aus'}${q.frozen ? '; am Steg/vor Anker dringt kein Wasser ein.' : '.'}` : 'Kein freier Platz für ein Leck (oder das Schiff sinkt gerade).';
        break;
      }
      case 'sim':
        this.crewSimPlayers = Math.max(0, Math.min(7, arg - 1));
        m = `${arg} ${arg === 1 ? 'Spieler' : 'Spieler'} an Bord (Simulation) – Vorrang Spieler > Offiziere > Matrosen.`;
        break;
    }
    this.crewCmd.refresh();
    this.updateCrewHud();
    this.persist();
    return m;
  }

  /** Erbeutete Fraktions-Segel und Verzierungen (Raid-Beute, dauerhaft): Segelmuster, Wappen und Flagge der Macht bzw. Galionsfigur und Zierstreifen */
  get shipUnlocks() { return this.save?.progress.unlocks ?? emptyUnlocks(); }
  applyFactionSail(fid: FactionId | null) {
    const s = this.save;
    if (!s) return;
    const F = fid ? FACTIONS[fid] : null;
    this.shipyardLook({ ...s.ship.look, power: F ? fid! : undefined, sail: F ? F.ship.sail : s.ship.look.sail });
  }
  applyFactionOrnament(fid: FactionId) {
    const s = this.save;
    if (!s) return;
    const F = FACTIONS[fid];
    this.shipyardLook({ ...s.ship.look, figurehead: F.ship.figurehead, stripe: F.ship.stripe });
  }

  /** Werft-Reparatur (100 %): wächst mit der Schiffsgröße (Länge · Breite) und dem Schadensgrad, dazu der Hafen-Tarif */
  repairCost() {
    const sh = this.world.ship, c = SHIP_CLASSES[this.save?.ship.tier ?? 0];
    return yardRepairCost({ L: c.L, W: c.W, hullMax: sh.maxHull, hullFrac: sh.hull / sh.maxHull, sailMax: sh.sim.sail.max, sailFrac: sh.sim.sail.hp / Math.max(1, sh.sim.sail.max), tariff: this.yardK() })
      + this.leakRepairCost();
  }

  /** 4.9.8c-3: Werft in Ankerglück? (nur dort verschwinden die Flickbretter und füllt sich die Plankenkiste) */
  private yardIsHome(): boolean { return this.harborDef?.id === 'ankerglueck'; }

  /** 4.9.8c-3: Werftpreis für offene Lecks, Bilge und – in Ankerglück – Flickbretter und Planken */
  leakRepairCost(): number {
    const d = this.world.ship.hullDamage, home = this.yardIsHome();
    let gold = 0;
    for (let i = 0; i < d.n; i++) {
      if (d.levels[i]) gold += HULL_DAMAGE.plankCost[d.levels[i]] * HULL_DAMAGE.yardLeak;
      else if (home && d.isPatched(i)) gold += HULL_DAMAGE.yardScar;
    }
    if (home) gold += Math.max(0, HULL_DAMAGE.planksMax - d.planks) * HULL_DAMAGE.yardPlank;
    if (d.bilge >= 0.5) gold += HULL_DAMAGE.yardPump;
    return gold > 0 ? Math.ceil(gold * this.yardK()) : 0;
  }

  /** 4.9.8c-3: Zeile der Werft zu Lecks, Flickbrettern, Bilge und Planken ('' ohne Schaden) */
  leakLine(): string {
    const d = this.world.ship.hullDamage, open = d.openCount(), scars = d.scarCount();
    if (!open && !scars && d.bilge < 0.5 && d.planks >= HULL_DAMAGE.planksMax) return '';
    const parts = [`Lecks ${open}`, `Flickbretter ${scars}`, `Bilge ${Math.round(d.bilge)} %`, `Planken ${Math.round(d.planks)}/${HULL_DAMAGE.planksMax}`];
    return parts.join(' · ') + (scars && !this.yardIsHome() ? ' (Flickbretter ersetzt nur die Werft in Ankerglück)' : '');
  }

  /**
   * Segel und Rumpf auf See flicken (Taste G / Knopf „Flicken“): nimmt Segeltuch, sonst Holzplanken, sonst ein Notsegel, wenn das Tuch fast
   * ganz fehlt; die Reparatur zählt als Absicht des Spielers an sein Schiff.
   */
  repairAtSea(matId?: RepairMaterial): boolean {
    const s = this.save;
    if (!s || !this.state.is('play')) return false;
    if (this.world.mode !== 'sail') { this.hud.toast('Flicken geht nur an Bord auf See.'); return false; }
    const sh = this.world.ship;
    if (!sh.alive) return false;
    if (sh.sim.repair) { this.hud.toast('Am Schaden wird schon gearbeitet.'); return false; }
    const order: RepairMaterial[] = matId ? [matId] : sh.sail < 0.999 ? ['segeltuch', 'planken', 'notsegel'] : ['planken'];
    const who = this.world.playerEntityId;
    for (const m of order) {
      if (!needsRepair(sh.sim, m)) continue;
      const own = m === 'notsegel' ? 1 : itemCount(s.gear, m);
      if (own <= 0) continue;
      if (!sh.requestRepair({ type: 'sailRepair', entityId: who, shipId: sh.entityId, material: m })) continue;
      if (m !== 'notsegel') takeItem(s.gear, m);
      const job = sh.sim.repair as ShipSimState['repair'];
      const t = job?.total ?? 0;
      this.hud.toast(m === 'notsegel' ? `Ein Notsegel wird genäht (${Math.round(t)} s).` : `Geflickt wird mit ${REPAIR_MATERIALS[m].label} (${Math.round(t)} s) – noch ${itemCount(s.gear, m)}.`);
      audio.play('sail');
      this.inventoryUi?.refresh();
      return true;
    }
    this.hud.toast(sh.sail >= 0.999 && sh.hull >= sh.maxHull - 0.5 ? 'Nichts zu flicken.' : 'Kein Segeltuch oder Holz an Bord – kaufe welches auf dem Markt (Hafen).');
    return false;
  }

  // ---------- 5.0b: Armada (src/fleet) ----------

  /** Die Armada im Spielstand (EINE Datenquelle; fehlt in alten Ständen: wird angelegt) */
  armada(): FleetArmada {
    const s = this.save!;
    return (s.armada ??= emptyArmada());
  }

  /** Begleiter, Formation und Haltung an die Seewelt melden; `reset` entfernt vorher alle Begleiter (anderer Spielstand geladen) */
  syncFleet(reset = false) {
    if (!this.save) return;
    this.fleetCmd.sync(reset);
  }

  /** Haltung der Flotte (Flottenrad, Schiffstafel, Kartentisch) */
  setFleetStance(st: FleetStance) {
    const t = this.fleetCmd.setStance(st);
    if (t) this.hud.toast(t, 2.2);
  }

  /** Flotten-Plakette unter der Schiffstafel (nur auf See und mit Begleitern) */
  private updateFleetHud(sailing: boolean) {
    this.hud.setFleet(sailing && this.save ? this.fleetCmd.plaque() : null);
  }

  /** Aufstellung der Begleiter für den Unterhalt: Wartung der Klasse (die Crew hat eigene Verträge) */
  private fleetUpkeepList() {
    return this.fleetCmd.atSea().map((s) => ({ tier: s.cls, seamen: 0, evoTier: shipEvolutionTier(s.evo) }));
  }

  // ---------- Ökonomie: Unterhalt, Handel, Kontor ----------

  /** Der Wirtschaftszustand im Spielstand (fehlt in alten Ständen: wird angelegt) */
  eco(): EconomyState {
    const s = this.save!;
    return (s.progress.economy ??= emptyEconomy(s.meta.playTime));
  }

  /** Wer wird bezahlt: Wartung des eigenen Schiffs (Klasse, Ausbau) und der aktiven Flotte – 4.9.8c-7: ohne Crew kein Sold für Seeleute, Truppen, Offiziere */
  upkeepInput() {
    const s = this.save!;
    return playerUpkeepInput(s.ship.tier, shipEvolutionTier(evolutionOf(s.ship, s.ship.tier)), this.fleetUpkeepList(), 1 - this.capFx().upkeep);
  }

  /** Unterhalt: Aufstellung für Kontor und HUD */
  upkeepView() {
    const eco = this.eco(), s = this.save!;
    const u = upkeepOf(this.upkeepInput());
    return { ...u, arrears: eco.arrears, morale: eco.morale, efficiency: moraleEfficiency(eco.morale), nextIn: Math.max(0, eco.nextPay - s.meta.playTime), gold: s.player.gold, heat: eco.heat };
  }

  /**
   * 5.0a: Je Bild sinkt die Fahndungs-Hitze; der alte Sold- und Unterhalts-Abzug ist entfernt (die Crew bezahlt man in der Taverne: Anheuern,
   * Verträge, Heilung, Rum). Die Crew selbst rechnet `CrewCommand.update` (Moral, Verträge, Wunden, Wirkung aufs Schiff).
   */
  private stepEconomy(dt: number) {
    const s = this.save;
    if (!s) return;
    decayHeat(this.eco(), dt);
    this.allyT -= dt;
    if (this.allyT <= 0) { this.allyT = 0.5; this.syncAllies(); }
    this.crewCmd.update(dt);
    this.fleetCmd.update(dt);
  }
  private allyT = 0;

  /**
   * 5.0a-2: Stations-Tasten F1 – F5: kurz = +1 Matrose, gehalten ≥ 0,45 s = „Alle Mann!“ genau einmal, Umschalt + Taste = −1 (`CrewKeyGate`;
   * Wiederholungen des Betriebssystems erreichen die Logik nie, `Input` filtert sie und sperrt F1 – F10 für den Browser)
   */
  private crewKeyStep() {
    const g = this.crewKeys, inp = this.input, t = this.crewKeyT;
    for (const o of CREW_ORDERS) {
      const act = CREW_ORDER_ACTIONS[o.id];
      if (inp.pressed(act)) this.crewKeyAct(g.down(o.id, inp.pressedShift(act), false, t));
    }
    const h = g.holding;
    if (h) this.crewKeyAct(inp.down(CREW_ORDER_ACTIONS[h]) ? g.tick(t) : g.up(h, t));
  }
  /** 6.0: [F1] an Land ruft das Küsten-Bombardement der ankernden Flotte (an Bord bleibt F1 der Kanonen-Posten) */
  private raidKeyStep() {
    if (this.world.mode === 'foot' && this.input.pressed(CREW_ORDER_ACTIONS.feuer)) this.callBombardment();
  }
  callBombardment() {
    const why = this.world.callBombardment();
    if (why) this.hud.toast(why, 2.2);
  }
  /** Gruppe an Land: anwesende Spieler und eigener Platz (0 = Anführer), aus den Kennungen sortiert – bei allen gleich */
  private raidParty(): { players: number; index: number } {
    const n = this.partyPresent(), m = this.mmo;
    if (!m || n < 2) return { players: 1, index: 0 };
    const pp = this.world.playerPos, ids: string[] = [m.id];
    for (const v of m.vitals.values()) if (v.id !== m.id && Math.hypot(v.x - pp.x, v.z - pp.z) <= MMO.lootSea) ids.push(v.id);
    ids.sort();
    return { players: Math.max(n, 1), index: Math.min(n - 1, ids.indexOf(m.id)) };
  }
  /** Offene Wahl nach einem Groß-Raid: das Bild geht auf, sobald das Spiel ruhig läuft (auch nach Neuladen) */
  private stepChoice(dt: number) {
    const p = this.raidCmd.pending;
    if (!p || this.world.raid || this.worldLoading || !!this.world.prologuePhase) { this.choiceT = 2.2; return; }
    this.choiceT -= dt;
    if (this.choiceT > 0 || !this.state.is('play')) return;
    this.choiceT = 6;
    const e = RAID_BY_ID[p.raidId], def = this.world.islandDefs.find((d) => d.id === e.islandId);
    if (!def || !this.save) return;
    const last = this.lastSiege?.end.defId === p.raidId ? this.lastSiege : null;
    this.state.set('pause');
    this.menus.showFortress(siegeScene(e, p, last?.end ?? null, last?.loot ?? null, e.kind === 'kaiser' ? null : raidTribute(def, this.occupation.conquests(def.id) + 1)), (c) => {
      const w = this.raidCmd.choose(c);
      if (w) this.story.verdict(c);
      this.lastSiege = null;
      if (w?.choice === 'flagge') { audio.play('fanfareEpic'); this.world.raiseOccFlag(def.id); }
      return w;
    }, () => this.resume());
  }
  /** Gültige Einladung der Gruppe zur Belagerung dieser Insel */
  private raidInvite(defId: string) { const o = this.raidOffer; return o && raidShareFits(defId, o.defHash) && performance.now() / 1000 - o.t < RAID_SHARE_TTL ? o : null; }
  /** Grundriss der nächsten Belagerung (der einer Einladung geht vor) */
  private siegePlotOf(def: IslandDef): number { const o = this.raidInvite(def.id), s = this.save; return o ? plotOf(o.seed) : siegePlot(def.id, s?.meta.created ?? 0, s?.progress.raids?.stats.big ?? 0); }
  /** Festungsinsel einer Belagerung für das Kartenwerk (Kennung `festung:<Insel>`) */
  private siegePlan(id: string) {
    if (!id.startsWith('festung:')) return null;
    const def = this.world.islandDefs.find((d) => d.id === id.slice(8));
    if (!def) return null;
    const plot = this.siegePlotOf(def);
    return { stamp: `festung:${plot}`, source: () => siegePlanSource(def, plot, toneOf(styleOfDef(def, REGIONS))) };
  }
  /** Raid-Planer und Lage-Tafel: Angriffskarte der Zielinsel (Landestrand, Batterien, Tore, Endboss, Anmarsch) auf dem gemalten Ortsblatt */
  raidChart(raidId: string, size = 300): ApproachView | null {
    const e = RAID_BY_ID[raidId], def = e && this.world.islandDefs.find((d) => d.id === e.islandId);
    if (!def) return null;
    const siege = e.kind === 'festung', isle = siege ? `festung:${def.id}` : def.id, pv = this.desk.islandPreview(isle, size);
    const c = siege ? siegeChart(def, this.siegePlotOf(def), e.captain) : e.kind === 'kaiser' ? kaiserChart(def.id, e.captain) : outpostChart(this.world.skirmish?.spots.get(raidId) ?? null, e.captain);
    return pv && c ? approachView(c, isle, size, pv.at) : null;
  }
  /** Gemalte Vorschau einer Insel (Küste, Berge, Mauern) für andere Fenster, siehe `IslandPreview` im Kartenwerk */
  islandPreview(islandId: string, w: number, h = w): IslandPreview | null { return this.desk.islandPreview(islandId, w, h); }
  /** Kurs auf ein Raid-Ziel: eigener Wegpunkt auf Karte und Kompass */
  raidCourse(raidId: string): string {
    const e = RAID_BY_ID[raidId], def = e && this.world.islandDefs.find((d) => d.id === e.islandId), s = this.save;
    if (!def || !s) return '';
    s.world.waypoint = { ...clampWaypoint(def.x, def.z), name: e.name };
    this.persist();
    return `Kurs gesetzt: ${e.name} auf ${def.name}.`;
  }
  /** Warum eine Belagerung gerade nicht vom Kartentisch aus beginnen kann (null = sie kann) */
  siegeBlock(): string | null {
    const s = this.save, w = this.world;
    if (!s || isPrivate(s.progress.instance ?? legacyInstance())) return 'Die offene See wartet noch auf dich.';
    if (w.raid) return 'Du steckst mitten in einer Belagerung.';
    if (w.skirmish?.running) return 'Bring erst den laufenden Überfall zu Ende.';
    if (!w.crewPresent()) return 'Geh zuerst an Bord deines Schiffs.';
    return w.travelState().inCombat ? 'Im Gefecht lässt sich keine Belagerung planen.' : null;
  }
  /** Vom Raid-Planer zur Lage-Tafel der Festung; liefert den Hinderungsgrund oder '' */
  planSiege(raidId: string): string {
    const def = this.world.islandDefs.find((d) => d.id === RAID_BY_ID[raidId]?.islandId), why = this.siegeBlock();
    if (!def || why) return why ?? 'Dieses Ziel ist gerade nicht erreichbar.';
    this.world.crewTableFocus(false);
    this.menus.showRaid(def);
    return '';
  }
  /** Kartentisch mit aufgeschlagenem Raid-Planer (Weltkarte) */
  openRaidPlanner(raidId: string | null = null) { this.menus.aimRaid(raidId); this.openCrewTable('flotte'); }

  private crewKeyAct(r: CrewKeyResult | null) {
    if (r) this.crewStation(r.station, r.action);
  }

  /** Station +1 / −1 / alle (Taste, Leiste mit der Maus) */
  crewStation(st: CrewOrder, action: 'add' | 'remove' | 'all') {
    if (!this.save || !this.world.crewPresent()) return;
    this.crewCmd.station(st, action);
  }

  /** Befehlsrad: Voreinstellung der Besetzung */
  crewPreset(id: CrewPreset) {
    if (!this.save || !this.world.crewPresent()) return;
    this.crewCmd.applyPreset(id);
  }

  /**
   * 5.0a: G auf See – kurz tippen = Segel flicken (beim Loslassen), gehalten (≥ 0,3 s) = Befehlsrad: Maus oder Stick wählt die Richtung, Loslassen gibt
   * den Befehl. Zu Fuß bleibt G, was es war (Flicken bzw. Geistes-Faji über die eigene Aktion).
   */
  private wheelStep(dt: number) {
    const w = this.crewWheel, input = this.input;
    const sea = !!this.save && this.world.mode === 'sail' && this.world.crewPresent() && !isPrivate(this.save.progress.instance ?? legacyInstance());
    if (!sea) {
      if (w.open) { w.close(); this.world.camFreeze = false; }
      this.wheelHold = 0;
      if (input.pressed('repair')) this.repairAtSea();
      return;
    }
    if (input.down('repair')) {
      this.wheelHold += dt;
      if (this.wheelHold >= 0.3 && !w.open) {
        w.show(this.crewCmd.preset, this.fleetCmd.atSea().length ? this.fleetCmd.orders() : null);
        this.world.camFreeze = true;
      }
      if (w.open) { const ld = input.lookDelta(), la = input.lookAxis(); w.aim(ld.x + la.x * 6, ld.y + la.y * 6); }
      return;
    }
    if (this.wheelHold <= 0) return;
    this.wheelHold = 0;
    if (w.open) {
      const o = w.close();
      this.world.camFreeze = false;
      if (o) this.wheelPick(o);
    } else this.repairAtSea();
  }

  /** 5.0b: Wahl im G-Rad – Crew-Besetzung oder (Schrägen) Flottenbefehl mit Signalhorn und Signalflagge an der Flotten-Plakette */
  private wheelPick(o: WheelPick) {
    if (!o.startsWith('f:')) { this.crewPreset(o as CrewPreset); return; }
    const id = o.slice(2) as FleetWheelOrder, f = this.fleetCmd;
    const msg = id === 'formation' ? f.setFormation(nextFormation(f.orders().formation)) : f.setStance(id);
    if (msg) this.hud.toast(msg, 2.2);
  }

  /** Crew- und Moral-Widget sowie die Befehlsleiste (nur auf See oder an Deck des eigenen Schiffs) */
  updateCrewHud() {
    const aboard = !!this.save && this.world.crewPresent() && !isPrivate(this.save.progress.instance ?? legacyInstance());
    this.hud.setCrew(this.save && !isPrivate(this.save.progress.instance ?? legacyInstance()) ? this.crewCmd.hudView() : null);
    if (!aboard) { this.hud.setCrewOrders(null); return; }
    const b = this.input.getKeyBindings();
    const pad = this.input.lastDevice === 'gamepad';
    const hd = this.world.ship.hullDamage, lock = this.world.ship.wear.locked ? this.world.ship.wear.lockLeft : 0;
    this.hud.setCrewOrders({
      views: this.crewCmd.stationViews(), free: this.crewCmd.freeHands(), hands: this.crewCmd.crew.sailors.length, preset: this.crewCmd.preset, lock,
      keys: CREW_ORDERS.map((o) => (pad ? '' : this.input.keyLabel(b[CREW_ORDER_ACTIONS[o.id]][0] ?? ''))),
      // 5.0a-4: Zahlen der Hinweis-Karten (Eimer-Liter je Bilge, offene Lecks, Feld-Reparatur)
      ctx: { lock, bucketL: HULL_DAMAGE.cycleL, volumeL: hd.volumeL, openLeaks: hd.openCount(), fieldHull: SEA_WEAR.fieldHull, fieldSail: SEA_WEAR.fieldSail },
    });
  }

  /** Schmuck aus Beute: Feindschiffe mit 12 % + Gefahr, Bosse und Legenden immer */
  private crewLoot(level: number, boss: boolean, quiet = false) {
    if (!this.save?.roster) return null;
    if (!boss && Math.random() > 0.12 + Math.min(0.1, level * 0.002)) return null;
    const tr = this.crewCmd.loot(Math.min(5, Math.floor(level / 10)), boss);
    if (tr && !quiet) this.hud.toast(`Schmuck erbeutet: ${tr.name} (Kartentisch → Offiziers-Stab)`, 4);
    return tr;
  }

  /** 5.0a-3: Prise an Bord nehmen (Gold, Planken in die Kiste, Verbände, Rum, Kaperbriefe) und den Enterkampf in den Bericht schreiben */
  private boardPrize(e: { role: 'haendler' | 'patrouille' | 'jaeger' | 'legende'; level: number; ghost?: boolean }, rep: BoardReport) {
    const s = this.save, r = s?.roster;
    if (!s) return;
    const p = rollBoardPrize(e.level, e.role, !!e.ghost, Math.random);
    rep.gold = Math.round(p.gold * this.goldMult(true));
    s.player.gold += rep.gold;
    const got = this.world.ship.hullDamage.addPlanks(p.planks);
    rep.planks = got; rep.planksLost = p.planks - got;
    if (r) { r.bandages += p.bandages; r.rum += p.rum; r.letters += p.letters; rep.bandages = p.bandages; rep.rum = p.rum; rep.letters = p.letters; }
    const L = this.crewCmd.boardLog;
    for (const [uid, hp] of L.before) rep.before[uid] = hp;
    rep.fallen.push(...L.fallen); rep.downed.push(...L.downed);
    audio.play('coin');
    this.persistNow();
  }

  /** 5.0a-3: Kaper-Übersicht öffnen (nach `delay` ms, nur aus dem Spiel heraus) */
  openBoarding(rep: BoardReport, delay = 0) {
    const go = () => {
      if (!this.save?.roster || !this.state.is('play')) return;
      this.state.set('pause');
      this.menus.showBoarding(rep, () => this.resume());
    };
    if (delay > 0) this.after(go, delay); else go();
  }

  /** 5.0a-3 Admin: Kaper-Übersicht mit Beute und verwundeter Crew */
  adminBoardingTest(back: () => void) {
    const s = this.save, r = s?.roster;
    if (!s || !r) return;
    const sc = adminBoardScene(r, s.ship.tier, s.meta.playTime);
    const rep = emptyBoardReport('Prüf-Brigg „Seeschwalbe“');
    rep.gold = 640; rep.planks = 6; rep.planksLost = 2; rep.bandages = 2; rep.rum = 1; rep.letters = 1; rep.lostUnits = 3;
    splitGoods([{ good: 'schiesspulver', name: 'Schießpulver', units: 4 }, { good: 'gewuerze', name: 'Gewürze', units: 6 }, { good: 'tuch', name: 'Tuch', units: 3 }], rep);
    const tr = this.crewCmd.loot(2, false);
    if (tr) rep.trinkets.push({ name: tr.name, rarity: tr.rarity, slot: tr.slot });
    s.player.gold += rep.gold; r.bandages += rep.bandages; r.rum += rep.rum; r.letters += rep.letters;
    Object.assign(rep.before, sc.before); rep.fallen.push(...sc.fallen); rep.downed.push(...sc.downed);
    this.crewCmd.refresh();
    this.persist();
    this.menus.showBoarding(rep, back);
  }

  /** 5.0b Admin „Flotte, Gacha & UI“: Zahlen für das Fenster */
  fleetAdminView() {
    const s = this.save, r = s?.roster;
    if (!s || !r) return null;
    const a = this.armada(), f = this.fleetCmd;
    return {
      gold: s.player.gold, wood: this.eco().cargo.hartholz?.n ?? 0, letters: r.letters, ships: a.ships.length, running: a.expeditions.length, logs: a.logs.length,
      atSea: f.atSea().length, players: f.playerShips(), cap: f.cap(), sim: f.simShips,
    };
  }

  /** 5.0b Admin „Flotte, Gacha & UI“: Werkzeug ausführen (Meldung für das Fenster) */
  adminFleet(kind: 'riches' | 'wood' | 'armada' | 'finish' | 'sim', arg = 0): string {
    const s = this.save, r = s?.roster;
    if (!s || !r) return 'Kein Spielstand.';
    const f = this.fleetCmd;
    let m = '';
    switch (kind) {
      case 'riches':
        s.player.gold += 500_000;
        r.letters += 100;
        m = '+500 000 Gold und +100 Goldene Kaperbriefe.';
        break;
      case 'wood':
        // am Frachtraum-Deckel vorbei (Admin): das Hartholz liegt für Ausbau und Klassen-Aufstieg bereit
        (this.eco().cargo.hartholz ??= { n: 0, cost: 0 }).n += 500;
        m = '+500 Hartholz im Frachtraum.';
        break;
      case 'armada': m = f.testArmada(() => adminSpareOfficer(r)) || 'Die Armada ist voll (5 Schiffe neben dem Flaggschiff).'; break;
      case 'finish': {
        const n = f.finishAll();
        f.checkNow();
        m = n ? `${n} Expedition${n === 1 ? '' : 'en'} sofort abgeschlossen – die Logbücher liegen am Kartentisch.` : 'Keine Expedition unterwegs.';
        break;
      }
      case 'sim':
        f.simShips = Math.max(0, Math.min(8, Math.round(arg)));
        f.sync();
        m = f.simShips ? `Simulation: ${f.simShips} Spielerschiff${f.simShips === 1 ? '' : 'e'} → ${f.cap()} KI-Begleiter (4 − N, nie unter 0).` : `Simulation aus: ${f.playerShips()} Spielerschiff${f.playerShips() === 1 ? '' : 'e'} → ${f.cap()} KI-Begleiter.`;
        break;
    }
    this.crewCmd.refresh();
    this.updateCrewHud();
    this.persist();
    return m;
  }

  /** 5.0b Admin: Mythische Gacha-Zeremonie sofort (Zehnerzug, erster Zug sicher Mythisch, Siegel-Durchbruch erzwungen) */
  adminMythicCeremony(back: () => void) {
    const s = this.save, r = s?.roster;
    if (!s || !r) return;
    const res = adminMythicPulls(r, s.ship.tier);
    this.crewCmd.stats.pulls += res.length;
    this.crewCmd.refresh();
    this.persist();
    this.menus.showTavern(back, '', res);
  }

  /** Kartentisch (Kajüte; im Hafen als schneller Zugriff) bzw. Taverne Ankerglück */
  openCrewTable(tab: 'stab' | 'mannschaft' | 'flotte' = 'stab', atDesk = false) {
    if (!this.save?.roster) { this.world.crewTableFocus(false); return; }
    if (isPrivate(this.save.progress.instance ?? legacyInstance())) { this.world.crewTableFocus(false); this.hud.toast('Deine Crew wartet in Ankerglück – erst nach der Einführung.', 3); return; }
    // 6.0: will ein Offizier etwas besprechen, der gerade nicht an Deck zu finden ist, kommt er an den Tisch
    { const o = this.story.waiting(OFFICER_ID); if (o && !this.world.officerSpot(o.uid)) { const go = this.state.is('play'); this.menus.hide(); this.talkStory(OFFICER_ID, () => { if (go) this.resume(); this.openCrewTable(tab); }); return; } }
    const was = this.state.is('play');
    if (was) this.pause();
    this.menus.showCrewTable(tab, () => { this.world.crewTableFocus(false); if (was) this.resume(); else this.menus.showPause(); });
    void atDesk;
  }

  /**
   * 5.0b: Hafenmeister am Hauptsteg (Flottenschiff kaufen, Werft, Ausbau, Klassen-Aufstieg, Tausch). Aus der Welt ([E] am Stand, die Kamera
   * richtet sich auf den Tresen) oder aus der Werft (Reiter „Flotte“, dann mit eigenem Zurück).
   */
  openHarborMaster(tab: 'buy' | 'werft' = 'buy', back?: () => void) {
    if (!this.save) { this.world.harborFocus(false); return; }
    if (isPrivate(this.save.progress.instance ?? legacyInstance())) { this.world.harborFocus(false); this.hud.toast('Der Hafenmeister empfängt dich nach der Einführung.', 3); return; }
    // 6.0: hat Lotblei etwas zu erzählen, spricht er zuerst (danach öffnet sich das Fenster wie gewohnt)
    if (this.story.waits(HARBOR_MASTER_ID)) { this.menus.hide(); this.talkStory(HARBOR_MASTER_ID, () => this.openHarborMaster(tab, back ?? (() => { this.world.harborFocus(false); this.resume(); }))); return; }
    const was = this.state.is('play');
    if (was) this.pause();
    this.fleetCmd.pullState();
    harborBell(0.14, 1);
    this.menus.showHarborMaster(tab, back ?? (() => { this.world.harborFocus(false); if (was) this.resume(); else this.menus.showPause(); }));
  }

  private readonly embargoScratch: GoodId[] = [];

  /**
   * Meldungen des Ökosystems der Mächte (Phase 4.5A): Kriege, Waffenstillstände, Pakte und Koalitionen immer, Armadas, Schlachten und Belagerungen in
   * Spielernähe; Märkte reagieren sofort (Belagerung und Eroberung kaufen die Kriegswaren des Hafens auf).
   */
  private warNews(n: WarNotice) {
    const s = this.save;
    if (!s) return;
    const playing = this.state.is('play');
    const pos = this.world.playerPos;
    const name = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.name ?? id : 'Niemand');
    // Namen mit Artikel im Satz: „die Marine“ (Nominativ/Akkusativ), „der Marine“ (Dativ); am Satzanfang bleibt „Die Marine“
    const mid = (id: string | null) => name(id).replace(/^Die /, 'die ');
    const dat = (id: string | null) => name(id).replace(/^Die /, 'der ');
    const where = (x: number, z: number) => `${compassWord(pos.x, pos.z, x, z)}, ${fmtDist(Math.hypot(x - pos.x, z - pos.z))}`;
    const near = (x: number, z: number, r = 3200) => Math.hypot(x - pos.x, z - pos.z) < r;
    const islandName = (id: string) => this.world.islandDefs.find((d) => d.id === id)?.name ?? this.world.war?.island(id)?.name ?? id;
    // 4.7E: die Welt rechnet auch in der Einführung und während eines Raids weiter – Meldungen erst in der geteilten Welt und außerhalb des Raids
    const quiet = isPrivate(s.progress.instance ?? legacyInstance()) || !!this.world.raid;
    const toast = (t: string, sec = 6) => { if (playing && !quiet) this.hud.toast(t, sec); };
    // „eine niederländische Armada“, „ein Transporter der Marine“: das Adjektiv der Nation statt eines Genitivs („Niederlandes“ wäre falsch)
    const of = (id: string, art: string, noun: string, end: string) => {
      const adj = WAR_REGISTRY.get(id)?.adjective ?? '';
      return adj && !adj.includes(' ') ? `${art} ${adj}${end} ${noun}` : `${art} ${noun} ${adj || `von ${name(id)}`}`;
    };
    switch (n.type) {
      case 'krieg': toast(n.ally ? `Bündnisfall: ${name(n.a)} steht ${dat(n.ally)} bei und erklärt ${dat(n.b)} den Krieg!` : `Kriegserklärung: ${name(n.a)} erklärt ${dat(n.b)} den Krieg!`, 6); return;
      case 'buendnis': toast(`Militärbündnis: ${name(n.a)} und ${mid(n.b)} stehen einander bei – wer einen angreift, bekommt es mit beiden zu tun.`, 7); return;
      case 'buendnisEnde': toast(`Das Bündnis zwischen ${dat(n.a)} und ${dat(n.b)} ist ausgelaufen; der Handelspakt bleibt.`, 5); return;
      case 'punkt': {
        const w = this.world.war?.island(n.islandId);
        if (w && near(w.x, w.z, 1400)) toast(`${n.name} auf ${islandName(n.islandId)} ist jetzt in der Hand der ${n.side === 'angreifer' ? 'Angreifer' : 'Verteidiger'}${n.nation ? ` (${name(n.nation)})` : ''}.`, 4);
        return;
      }
      case 'kriegspunkte':
        if (n.playerId !== this.world.playerEntityId) return;
        this.payMerit(n.nation, n.kp, n.reason);
        // 4.7E: Kriegspunkte für das eigene Team zählen als Beitrag zu den Live-Einsätzen dieser Insel bzw. ringsum
        if (n.nation === this.teamId()) this.warQuestDir.merit(n.nation, n.playerId, n.kp, pos.x, pos.z, n.islandId ?? null);
        // 4.8A: Kriegspunkte zählen für die Gruppe in der Nähe mit (Live-Kriegs-Einsätze)
        this.mmo?.share('merit', n.islandId ?? '', n.kp, pos.x, pos.z);
        return;
      case 'auftrag': if (n.contract.playerId === this.world.playerEntityId) this.contractEnded(n.contract); return;
      case 'waffenstillstand': toast(`Waffenstillstand zwischen ${dat(n.a)} und ${dat(n.b)}${n.gold > 0 ? ` – ${mid(n.payer)} zahlt ${fmtInt(n.gold)} Gold Reparationen` : ''}.`, 6); return;
      case 'handelspakt': toast(`Handelspakt: ${name(n.a)} und ${mid(n.b)} tauschen ihre Überschüsse und sichern gemeinsam ihre Konvois.`, 6); return;
      case 'koalition': toast(`${name(n.against)} wird übermächtig – ${n.members.map(mid).join(', ')} schließen ein Verteidigungsbündnis und greifen gemeinsam an!`, 8); return;
      case 'koalitionEnde': toast(`Die Koalition gegen ${mid(n.against)} löst sich auf: das Gleichgewicht der Mächte ist wiederhergestellt.`, 6); return;
      case 'armada': {
        const a = n.armada, w = this.world.war?.island(a.target);
        // 4.7E: Patrouillen, Konvois und Blockaden melden sich über eigene Meldungen
        if (a.purpose !== 'angriff' && a.purpose !== 'entsatz') return;
        if (!w || !(near(a.x, a.z) || near(w.x, w.z, 2600))) return;
        toast(a.purpose === 'entsatz'
          ? `${name(a.nation)} schickt eine Entsatzflotte (${a.ships.length} Schiffe) nach ${islandName(a.target)} (${where(a.x, a.z)}).`
          : `${of(a.nation, 'Eine', 'Armada', 'e')} (${a.ships.length} Schiffe) läuft gegen ${islandName(a.target)} aus (${where(a.x, a.z)})!`, 7);
        return;
      }
      case 'schlacht':
        if (near(n.battle.x, n.battle.z, 2800)) toast(`Großschlacht: ${name(n.battle.nationA)} gegen ${mid(n.battle.nationB)} (${where(n.battle.x, n.battle.z)})!`, 7);
        return;
      case 'schlachtEnde': {
        const b = n.battle;
        if (!near(b.x, b.z, 2800)) return;
        toast(b.winner ? `Die Großschlacht ist entschieden: ${name(b.winner)} behauptet das Feld (${b.sunkA + b.sunkB} Schiffe gesunken).` : `Die Großschlacht endet ohne Sieger – beide Flotten ziehen sich zurück.`, 6);
        return;
      }
      case 'belagerung': {
        const sg = n.siege;
        this.warMarket(sg.islandId);
        const w = this.world.war?.island(sg.islandId);
        if (w && near(w.x, w.z, 3000)) toast(`${name(sg.attacker)} belagert ${islandName(sg.islandId)}! Kanonenstahl, Hartholz, Medizin und Segeltuch werden dort knapp und teuer.`, 7);
        return;
      }
      case 'transport': if (near(n.armada.x, n.armada.z, 2200)) toast(`${of(n.armada.nation, 'Ein', 'Nachschub-Transporter', 'er')} ist gesunken – die Moral der Belagerer bricht ein!`, 5); return;
      case 'belagerungEnde':
        if (n.siege.outcome === 'abgebrochen') { const w = this.world.war?.island(n.siege.islandId); if (w && near(w.x, w.z, 3000)) toast(`Die Belagerung von ${islandName(n.siege.islandId)} ist abgebrochen.`, 5); }
        return;
      // ---- 4.7E: Logistik, Gegenschläge, versenkte Kommandoschiffe ----
      case 'konvoi': {
        const a = n.armada, team = this.teamId();
        if (n.event !== 'verloren') return;
        if (team && a.nation === team) toast(`Ein Nachschub-Konvoi deines Teams nach ${islandName(a.target)} ist verloren – die Front muss ohne ihn auskommen.`, 5);
        else if (near(a.x, a.z, 2400)) toast(`${of(a.nation, 'Ein', 'Nachschub-Konvoi', 'er')} ist gekapert worden (${where(a.x, a.z)}).`, 5);
        return;
      }
      case 'blockade': {
        const w = this.world.war?.island(n.islandId);
        if (!w) return;
        const own = this.world.war?.ownerOf(n.islandId) === this.teamId();
        if (n.event === 'beginn' && (own || near(w.x, w.z, 3000))) toast(`Seeblockade: ${of(n.armada.nation, 'Eine', 'Flotte', 'e')} sperrt den Hafen von ${islandName(n.islandId)} – die Insel liefert nichts mehr an ihre Kasse.`, 6);
        else if (n.event === 'ende' && (own || near(w.x, w.z, 3000))) toast(`Die Blockade vor ${islandName(n.islandId)} ist aufgehoben.`, 4);
        return;
      }
      case 'gegenschlag': {
        const w = this.world.war?.island(n.islandId);
        if (w && (near(w.x, w.z, 3200) || n.nation === this.teamId())) toast(`Gegenschlag: ${name(n.nation)} läuft aus, um ${islandName(n.islandId)} zurückzuerobern!`, 6);
        return;
      }
      case 'versenkt': {
        if (n.playerId !== this.world.playerEntityId) return;
        const team = this.teamId(), war = this.world.war;
        if (n.role === 'kommando' && team && war && n.armada.nation !== team && war.atWar(team, n.armada.nation)) {
          const al = s.progress.allegiance;
          if (al) al.stats.flagships++;
          this.questEvent({ type: 'flagship' });
          toast(`${flagshipName(n.armada.nation, n.armada.id) ?? 'Ein feindliches Kommandoschiff'} ist gesunken!`, 5);
        }
        return;
      }
      case 'gefallen': {
        this.warMarket(n.islandId);
        if (!quiet) this.overlay.showBanner(`${islandName(n.islandId)} ist gefallen`, `${name(n.to)} erobert die Insel${n.from ? ` von ${dat(n.from)}` : ''}`);
        toast(`${islandName(n.islandId)} gehört jetzt ${dat(n.to)}: neue Flaggen, neue Wachen, neue Hafenherren.`, 7);
        this.persist();
        return;
      }
    }
  }

  // ---------- Eingreifen in den Krieg der Mächte (4.5B) ----------

  /** Heraldik (Macht der Spielwelt) einer Nation der Engine */
  private nationFid(id: string | null): FactionId | null { return id ? WAR_REGISTRY.get(id)?.heraldry ?? null : null; }

  /**
   * 4.6J: verbündete Mächte für die Freund/Feind-Regeln der Ziel-Erfassung (alle 0,5 s): Mächte, bei denen der Spieler im Dienst steht
   * (Ansehen ab `REP.serviceAt`), und Auftraggeber laufender Kriegsaufträge. Ihre Schiffe tragen grüne Zielringe und nehmen keinen Schaden
   * von Breitseiten, Rammstößen und Ultimates des Spielers (bis man sie provoziert).
   */
  private syncAllies() {
    const nav = this.world.naval, s = this.save;
    if (!nav || !s) return;
    const set = nav.allyPowers;
    set.clear();
    const st = s.progress.standing ?? {};
    for (const id of FACTION_IDS) if ((st[id] ?? 0) >= REP.serviceAt) set.add(id);
    const war = this.world.war;
    // 4.7E: das eigene Team ist dauerhaft verbündet (nie provozierbar), seine Kriegsgegner sind Feinde – auch bei gutem Ansehen
    const team = this.teamId();
    if (team) set.add(team);
    nav.teamPower = team;
    nav.warFoes.clear();
    if (team && war) for (const f of war.foesOf(team, this.foeScratch)) { const fid = this.nationFid(f); if (fid && fid !== team) nav.warFoes.add(fid); }
    if (war) for (const c of war.contractsOf(this.world.playerEntityId, ALLY_CONTRACTS)) { if (c.status !== 'aktiv') continue; const f = this.nationFid(c.client); if (f) set.add(f); }
    ALLY_CONTRACTS.length = 0;
  }

  /** Kriegspunkte sofort auszahlen: Gold je Punkt, Ansehen bei der begünstigten Macht; kurze Meldung */
  private payMerit(nation: string, kp: number, reason: string) {
    const s = this.save;
    if (!s) return;
    const gold = Math.round(kp * WAR.kpGold * (1 + this.capFx().merit));
    s.player.gold += gold;
    const f = this.nationFid(nation);
    if (f) this.shiftStanding(f, Math.max(1, Math.round(kp / WAR.kpStanding)));
    const nm = WAR_REGISTRY.get(nation)?.name ?? nation;
    if (this.state.is('play')) this.hud.toast(`${reason}: +${kp} Kriegspunkte für ${nm.replace(/^Die /, 'die ')} · +${fmtInt(gold)} Gold`, 4);
    audio.play('coin', 0.6);
  }

  /** Ein Kriegsauftrag ist zu Ende: Lohn (Gold, Boss-Siegel, Ehre, Ansehen) oder ein kleiner Ansehensverlust */
  private contractEnded(c: WarContract) {
    const s = this.save;
    if (!s) return;
    const def = CONTRACT_DEFS[c.kind];
    const isl = this.world.war?.island(c.islandId)?.name ?? c.islandId;
    const f = this.nationFid(c.client), fo = this.nationFid(c.opponent);
    const nm = (id: FactionId | null) => (id ? FACTIONS[id].name : '');
    if (c.status === 'erfuellt') {
      const r = c.reward;
      s.player.gold += r.gold;
      s.progress.unlocks ??= emptyUnlocks();
      const parts = [`+${fmtInt(r.gold)} Gold`];
      if (f && r.seals > 0) { s.progress.unlocks.seals[f] = Math.min(999, (s.progress.unlocks.seals[f] ?? 0) + r.seals); parts.push(`${r.seals} Boss-Siegel (${nm(f)})`); }
      if (f) { this.addHonor(f, r.honor); this.shiftStanding(f, r.standing); parts.push(`Ehre +${r.honor}`, `${nm(f)} +${r.standing} Ansehen`); }
      if (fo && r.foeStanding) { this.shiftStanding(fo, r.foeStanding); parts.push(`${nm(fo)} ${r.foeStanding} Ansehen`); }
      this.grantXp(260, 45);
      this.overlay.showBanner('Kriegsauftrag erfüllt!', `${def.title}: ${isl}`);
      this.hud.toast(`${c.note}. ${parts.join(' · ')}`, 8);
      audio.play('win');
    } else if (c.status === 'gescheitert') {
      if (f) this.shiftStanding(f, -3);
      this.hud.toast(`Kriegsauftrag gescheitert – ${def.title}: ${isl}. ${c.note}.`, 7);
    }
    this.persist();
  }

  // ---------- 4.7E: Team-Treue, Rat der Gesandten, Live-Kriegs-Quests, Hauptkampagne ----------

  /** Gewähltes Team (Kennung der Macht) oder null, solange der Rat wartet */
  teamId(): PowerId | null { return this.save?.progress.allegiance?.team ?? null; }

  /** Team-Plakette in der Kapitänstafel (nach dem Laden und nach dem Schwur) */
  private refreshTeamBadge() { const t = this.teamId(); this.hud.setTeam(t ? FACTIONS[t].name : null, t ? FACTIONS[t].color : ''); }

  /** Treue an Engine (Spieler → Team), Seesystem (verbündet, Feinde), Kampagnen-Kriegsziel und Freund/Feind-Regeln weitergeben */
  private applyAllegiance() {
    const s = this.save;
    if (!s) return;
    const al: AllegianceSave = (s.progress.allegiance ??= newAllegiance());
    const war = this.world.war;
    if (war && al.team) {
      war.setAllegiance(this.world.playerEntityId, al.team);
      // Kriegsziel der Kampagne: das Team bevorzugt die Inseln seines Erzrivalen – bis der Horizont offen ist
      war.setFocus(al.team, al.horizon ? null : CAMPAIGNS[al.team].rival);
    }
    this.world.setTeam(al.team);
    this.syncAllies();
    this.refreshTeamBadge();
  }

  /** Wartet der Rat der Gesandten auf den Schwur? (geteilte Welt, noch kein Team, Auftrag „Der Rat der Gesandten“ läuft) */
  councilPending(): boolean {
    const s = this.save;
    if (!s || this.teamId() || isPrivate(s.progress.instance ?? legacyInstance())) return false;
    return !!this.quests?.isActive('rat');
  }

  /** Steht der Rat nach einem Gespräch an? (wird beim Abholen zurückgesetzt) */
  takeCouncilDue(): boolean {
    const d = this.councilDue;
    this.councilDue = false;
    return d && this.councilPending();
  }

  /** Rat der Gesandten öffnen (Spiel pausiert); `back` = zurück ins Hafenmenü, sonst weiter spielen */
  openCouncil(back?: () => void, msg = '') {
    const s = this.save, war = this.world.war;
    if (!s || !this.councilPending()) { if (back) back(); else this.resume(); return; }
    if (!this.state.is('pause')) this.state.set('pause');
    const name = (id: string) => WAR_REGISTRY.get(id)?.name ?? id;
    const cards = councilCards((id) => {
      if (!war) return null;
      const n = war.state.nations[id];
      return {
        islands: n?.islands ?? 0, megas: n?.megas ?? 0,
        wars: war.foesOf(id, []).map(name),
        allies: WAR_REGISTRY.list().filter((o) => o.id !== id && war.bilateral(id, o.id)).map((o) => o.name),
        fleets: war.state.armadas.filter((a) => a.nation === id && a.status !== 'aufgeloest').length,
      };
    });
    const close = back ?? (() => this.resume());
    this.menus.showCouncil(cards, (id) => {
      const c = cards.find((x) => x.id === id);
      if (!c || c.locked) { this.openCouncil(back, c?.lockText ?? ''); return; }
      audio.play('bell');
      this.menus.showPledgeConfirm(c, CAMPAIGNS[c.id as PowerId]?.title ?? '', () => this.pledgeTeam(c.id, back), () => this.openCouncil(back));
    }, close, msg);
  }

  /** Der Schwur: einmalig und dauerhaft – Treue im Spielstand und in der Engine, Ansehen beim Team, Verbündete, Hauptkampagne */
  pledgeTeam(id: string, back?: () => void): boolean {
    const s = this.save;
    if (!s) return false;
    const al = (s.progress.allegiance ??= newAllegiance());
    const r = pledge(al, id, s.meta.playTime);
    if (!r.ok) { this.hud.toast(r.reason, 5); if (back) back(); else this.resume(); return false; }
    const team = r.team;
    // Ansehen beim Team auf Dienststatus; ein Kopfgeld, das das Team ausgesetzt hatte, ist vergeben
    const st = (s.progress.standing ??= {});
    st[team] = Math.max(st[team] ?? 0, PLEDGE_STANDING);
    const rep = s.progress.reputation;
    if (rep?.bounty?.[team]) rep.bounty[team] = 0;
    this.applyAllegiance();
    this.questEvent({ type: 'pledge' });
    audio.play('horn');
    this.overlay.showBanner(`Treue geschworen: ${FACTIONS[team].name}`, `„${TEAM_PITCH[team].motto}“ · Feldzug „${CAMPAIGNS[team].title}“`);
    this.showPlayer();
    this.persist();
    if (back) back(); else this.resume();
    return true;
  }

  /**
   * Live-Kriegs-Quests (alle 0,5 s): aus der Welt nachführen, Anwesenheit im Einsatzgebiet zählen, Funksprüche und Ausgänge melden; dazu die
   * Abfrage-Schritte der Kampagne (Stufe, Entfernung vom Weltzentrum).
   */
  private stepWarQuests(dt: number) {
    this.radio.hush = this.overlay.bossUp;
    this.radio.update(dt);
    this.warQuestT -= dt;
    if (this.warQuestT > 0) return;
    const step = 0.5 - this.warQuestT;
    this.warQuestT = 0.5;
    const s = this.save, war = this.world.war;
    if (!s || !war) return;
    const shared = !isPrivate(s.progress.instance ?? legacyInstance());
    const team = shared ? this.teamId() : null;
    const ev = this.warQuestDir.update(war, team, war.state.t, this.warQuestEvents);
    const pos = this.world.playerPos;
    if (team && !this.world.raid) this.warQuestDir.presence(team, this.world.playerEntityId, pos.x, pos.z, step);
    for (let i = 0; i < ev.length; i++) this.warQuestEvent(ev[i]);
    if (this.quests && shared && !this.dialogSession && this.quests.poll(this.story.poll(s.player.level, this.world.raid ? 0 : Math.hypot(pos.x, pos.z)))) this.persist();
    this.story.tick();
    this.stepChapterCards();
    this.updateRadioTrack();
  }

  /** Neuer Einsatz (Funkspruch), Umschlag („Gegenangriff“) oder Ausgang (Lohn, Kampagnen-Fortschritt) */
  private warQuestEvent(e: WarQuestEvent) {
    const s = this.save;
    if (!s) return;
    const q = e.quest;
    const team = this.teamId();
    const color = team ? FACTIONS[team].color : '#E3B04B';
    const sender = team ? `Depesche · Admiralität ${FACTIONS[team].name}` : 'Depesche';
    const playing = this.state.is('play') && !this.world.raid;
    if (e.type !== 'ende') {
      if (playing) {
        this.radio.flash({ kicker: e.type === 'stufe' ? `${sender} · Lage geändert` : sender, title: q.title, line: `${this.warQuestLine(q)} · ${this.whereWord(q.x, q.z)}`, color, kind: q.kind }, 10);
        audio.play(e.type === 'stufe' ? 'horn' : 'bell', 0.7);
      }
      // verfolgen, solange kein anderer Einsatz verfolgt wird (Kompass und Banner zeigen hin)
      if (!this.trackedWarQuest() || (e.type === 'stufe' && s.progress.flags.trackedWar === q.id)) s.progress.flags.trackedWar = q.id;
      return;
    }
    if (s.progress.flags.trackedWar === q.id) delete s.progress.flags.trackedWar;
    const pid = this.world.playerEntityId;
    const mine = (q.contrib[pid] ?? 0) >= WAR_QUEST.minContrib;
    if (q.status === 'erfolg') {
      const rw = this.warQuestDir.rewardFor(q, pid);
      if (rw) {
        this.warQuestDir.markPaid(q, pid);
        this.payWarQuest(q, rw);
        const al = s.progress.allegiance;
        if (al) {
          al.stats.quests++;
          if (q.kind === 'verteidigung' || q.kind === 'blockade') al.stats.defended++;
          if (q.kind === 'geleit' || q.kind === 'sabotage') al.stats.convoys++;
          if (q.kind === 'invasion' || q.kind === 'gegenangriff') al.stats.liberated++;
        }
        this.questEvent({ type: 'war', kind: q.kind });
        if (q.kind === 'invasion' || q.kind === 'gegenangriff') this.questEvent({ type: 'liberate' });
      } else if (playing && !mine) this.hud.toast(`${q.title}: ${q.note}. Dein Team hat es ohne dich geschafft.`, 5);
    } else if (playing) this.hud.toast(`Einsatz gescheitert – ${q.title}: ${q.note}.`, mine ? 7 : 4);
    this.persist();
  }

  /** Lohn eines gewonnenen Einsatzes: Gold, Erfahrung, Ehre und Ansehen beim Team, ein Ausrüstungsstück */
  private payWarQuest(q: WarQuest, rw: WarQuestReward) {
    const s = this.save!;
    const team = this.teamId();
    s.player.gold += rw.gold;
    const parts = [`+${fmtInt(rw.gold)} Gold`];
    if (team) { this.addHonor(team, rw.honor); this.shiftStanding(team, rw.standing); parts.push(`Ehre +${rw.honor}`, `${FACTIONS[team].name} +${rw.standing} Ansehen`); }
    if (rw.gear) {
      ensureLoot(s.gear);
      const d = rollLootGear(rw.gear, s.player.level, s.gear.loot!);
      if (d && grantLoot(s.gear, d)) { parts.push(`Ausrüstung: ${d.n}`); this.world.updatePlayer(this.displayLook(), this.activeStyle()); this.applyPower(); }
    }
    this.grantXp(rw.xp, Math.round(rw.honor * 1.5));
    this.overlay.showBanner('Einsatz erfolgreich!', q.title);
    this.hud.toast(`${q.note}. ${parts.join(' · ')}`, 8);
    audio.play('win');
  }

  /** Ziel eines Einsatzes in Worten (aus den Zahlen des Auftrags; die Welt entscheidet, nie ein Zähler) */
  warQuestLine(q: WarQuest): string {
    const o = q.obj, pct = Math.round(o.progress * 100), left = Math.round(o.left);
    switch (q.kind) {
      case 'verteidigung': return `Angreifer: ${left} von ${o.total} Schiffen${pct > 0 ? ` · Belagerung ${pct} %` : ''}`;
      case 'gegenangriff': return `Besatzer: ${left} Mann${pct > 0 ? ` · Rückeroberung ${pct} %` : ' · die Gegenflotte sammelt sich'}`;
      case 'invasion': return `Garnison: ${left} Mann${pct > 0 ? ` · Belagerung ${pct} %` : ' · Armada auf Kurs'}`;
      case 'geleit': return `Transporter: ${left} von ${o.total} · Strecke ${pct} %`;
      case 'sabotage': return `Feindliche Transporter: ${left} von ${o.total} · Strecke ${pct} %`;
      case 'blockade': return `Blockadeschiffe: ${left} von ${o.total} · Blockade ${pct} %`;
    }
    return '';
  }

  private whereWord(x: number, z: number): string {
    const p = this.world.playerPos;
    return `${compassWord(p.x, p.z, x, z)}, ${fmtDist(Math.hypot(x - p.x, z - p.z))}`;
  }

  /** Verfolgter Live-Einsatz (läuft noch) */
  private trackedWarQuest(): WarQuest | null {
    const id = this.save?.progress.flags.trackedWar;
    const q = typeof id === 'string' ? this.warQuestDir.byId(id) : null;
    return q && q.status === 'aktiv' && q.team === this.teamId() ? q : null;
  }

  /** Nächster laufender Einsatz des Teams (optional nur bestimmter Arten) */
  private nearestWarQuest(kinds: readonly WarQuestKind[] | null): WarQuest | null {
    const pos = this.world.playerPos;
    let best: WarQuest | null = null, bd = Infinity;
    for (const q of this.warQuestDir.active(this.teamId(), this.warQuestScratch)) {
      if (kinds && !kinds.includes(q.kind)) continue;
      const d = Math.hypot(q.x - pos.x, q.z - pos.z);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  /** Nächstes Kommandoschiff eines Kriegsgegners des Teams (Kampagne „Kommandoschiff versenken“) */
  private nearestFlagship(): { x: number; z: number } | null {
    const war = this.world.war, team = this.teamId();
    if (!war || !team) return null;
    const pos = this.world.playerPos;
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (const a of war.state.armadas) {
      if (a.status === 'aufgeloest' || a.nation === team || !war.atWar(team, a.nation) || !a.ships.some((x) => x.role === 'kommando' && !x.down)) continue;
      const d = Math.hypot(a.x - pos.x, a.z - pos.z);
      if (d < bd) { bd = d; best = { x: a.x, z: a.z }; }
    }
    return best;
  }

  /** Verfolgungs-Zeile im Funkspruch-Banner (nur, solange kein Taktik-Banner einer Schlacht steht) */
  private updateRadioTrack() {
    const q = this.trackedWarQuest();
    const team = this.teamId();
    if (!q || !team || this.world.raid || !this.state.is('play') || !this.warBanner.el.hidden) { this.radio.track(null); return; }
    this.radio.track({ kicker: `Kriegseinsatz · ${WAR_QUEST_LABEL[q.kind]}`, title: q.islandName, line: `${this.warQuestLine(q)} · ${this.whereWord(q.x, q.z)}`, color: FACTIONS[team].color, kind: q.kind });
  }

  /** Kompass und Minikarte: Marker der laufenden Live-Einsätze */
  private warQuestPois(out: Poi[]) {
    const team = this.teamId();
    if (!team || this.world.raid) return;
    for (const q of this.warQuestDir.active(team, this.warQuestScratch)) out.push({ x: q.x, z: q.z, kind: 'warquest', name: q.title, color: FACTIONS[team].color });
  }

  /** Weltkarte: Marker der laufenden Live-Einsätze (der verfolgte größer) */
  private warQuestMapData(): WorldMapData['warQuests'] {
    const team = this.teamId();
    if (!team) return undefined;
    const tr = this.trackedWarQuest()?.id;
    return this.warQuestDir.active(team, []).map((q) => ({ x: q.x, z: q.z, name: q.title, color: FACTIONS[team].color, tracked: q.id === tr }));
  }

  /** Einträge für den Reiter „Krieg“ im Auftragsbuch: laufende und gerade beendete Einsätze des Teams */
  private warQuestViews() {
    const team = this.teamId();
    if (!team) return [];
    const pid = this.world.playerEntityId, tr = this.trackedWarQuest()?.id;
    return this.warQuestDir.state.quests.filter((q) => q.team === team).map((q) => ({
      id: q.id, title: q.title, kind: WAR_QUEST_LABEL[q.kind], text: q.text, line: q.status === 'aktiv' ? this.warQuestLine(q) : q.note,
      where: q.status === 'aktiv' ? this.whereWord(q.x, q.z) : '', status: q.status, tracked: q.id === tr, color: FACTIONS[team].color,
      contrib: Math.round(q.contrib[pid] ?? 0), need: WAR_QUEST.minContrib, members: q.members.length,
      reward: `${fmtInt(q.reward.gold)} Gold · ${fmtInt(q.reward.xp)} EP · Ehre +${q.reward.honor} · Ansehen +${q.reward.standing}${q.reward.gear ? ` · Ausrüstung (${RARITY[q.reward.gear].n})` : ''}`,
    }));
  }

  /** Kopf des Auftragsbuchs: Team, Kampagne, Bilanz, offener Horizont */
  private campaignView() {
    const al = this.save?.progress.allegiance;
    if (!al?.team) return null;
    const c = CAMPAIGNS[al.team], st = al.stats;
    return {
      team: FACTIONS[al.team].name, color: FACTIONS[al.team].color, title: c.title,
      stats: `${st.quests} Einsätze · ${st.defended} Verteidigungen · ${st.liberated} Inseln befreit · ${st.flagships} Kommandoschiffe · ${st.convoys} Konvoi-Einsätze`,
      horizon: al.horizon, horizonTitle: OPEN_HORIZON.title, horizonText: OPEN_HORIZON.text,
    };
  }

  /** Kapitel VII erfüllt: der offene Horizont – kein Ende, die Kriege laufen weiter, die Unbekannten Äußeren Meere sind gesichtet */
  private openHorizon() {
    const s = this.save;
    if (!s) return;
    const al = (s.progress.allegiance ??= newAllegiance());
    if (al.horizon) return;
    al.horizon = true;
    if (al.team) this.world.war?.setFocus(al.team, null);
    audio.play('victory');
    this.overlay.showBanner(OPEN_HORIZON.title, 'Die Sturmmauer reißt auf – die Geschichte geht weiter');
    if (this.state.is('play')) {
      this.state.set('pause');
      this.menus.showStory(OPEN_HORIZON.title, OPEN_HORIZON.text, () => this.resume(), '', 'armada');
    }
    this.persist();
  }

  /** Kriegsaufträge für das Fenster „Weltlage“: Angebote aus den laufenden Aktionen und die eigenen Aufträge (laufende und gerade beendete) */
  warContractsView() {
    const war = this.world.war, s = this.save;
    if (!war || !s) return null;
    const pid = this.world.playerEntityId;
    const nm = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.name ?? id : 'niemand');
    const col = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.color ?? '#ccc' : '#ccc');
    const pos = this.world.playerPos;
    const dist = (islandId: string) => { const w = war.island(islandId); return w ? Math.max(0, Math.hypot(w.x - pos.x, w.z - pos.z) - w.r) : 0; };
    const gate = (client: string) => { const f = this.nationFid(client); const st = f ? s.progress.standing?.[f] ?? 0 : 0; return st < -20 ? `${nm(client)} traut dir nicht (Ansehen ${st}).` : ''; };
    const running = war.contractsOf(pid, []).filter((c) => c.status === 'aktiv').length;
    const offers = war.contractOffers(pid, []).map((o) => ({
      ...o, clientName: nm(o.client), clientColor: col(o.client), opponentName: nm(o.opponent), dist: dist(o.islandId),
      blocked: gate(o.client) || (running >= WAR.maxContracts ? `Höchstens ${WAR.maxContracts} Kriegsaufträge gleichzeitig.` : ''),
    })).sort((a, b) => a.dist - b.dist).slice(0, 6);
    const mine = war.contractsOf(pid, []).map((c) => ({
      id: c.id, kind: c.kind, title: `${CONTRACT_DEFS[c.kind].title}: ${war.island(c.islandId)?.name ?? c.islandId}`, status: c.status, note: c.note,
      clientName: nm(c.client), clientColor: col(c.client), merit: Math.round(c.merit), need: c.need, done: c.done, goal: c.goal,
      left: Math.max(0, Math.round(c.deadline - war.state.t)), dist: dist(c.islandId), reward: c.reward, side: c.side,
    }));
    const merit = WAR_REGISTRY.list().map((d) => ({ name: d.name, color: d.color, kp: Math.round(war.meritOf(pid, d.id)) })).filter((m) => m.kp > 0);
    return { offers, mine, merit, max: WAR.maxContracts };
  }

  /** Kriegsauftrag annehmen; liefert die Meldung für das Fenster */
  acceptWarContract(offerId: string): string {
    const war = this.world.war, s = this.save;
    if (!war || !s) return '';
    const o = war.contractOffers(this.world.playerEntityId, []).find((x) => x.offerId === offerId);
    if (!o) return 'Dieser Auftrag ist nicht mehr zu haben.';
    const f = this.nationFid(o.client);
    const st = f ? s.progress.standing?.[f] ?? 0 : 0;
    if (st < -20) return `${WAR_REGISTRY.get(o.client)?.name ?? o.client} traut dir nicht (Ansehen ${st}).`;
    const c = war.acceptContract(this.world.playerEntityId, offerId);
    if (!c) return `Höchstens ${WAR.maxContracts} Kriegsaufträge gleichzeitig.`;
    this.persist();
    audio.play('bell', 0.5);
    return `Angenommen: ${o.title}. Das Ziel steht auf Kompass und Karte.`;
  }

  /** Kriegsauftrag aufgeben (kostet etwas Ansehen beim Auftraggeber) */
  abandonWarContract(id: string): string {
    const war = this.world.war;
    if (!war) return '';
    const c = war.abandonContract(this.world.playerEntityId, id);
    if (!c) return '';
    const f = this.nationFid(c.client);
    if (f) this.shiftStanding(f, -4);
    this.persist();
    return `Auftrag aufgegeben: ${CONTRACT_DEFS[c.kind].title}.`;
  }

  /** Ziel des nächsten laufenden Kriegsauftrags (Kompass und Karte, wenn kein Story-Auftrag verfolgt wird) */
  private warTarget(): { x: number; z: number } | null {
    const war = this.world.war;
    if (!war) return null;
    const pos = this.world.playerPos;
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (const c of war.state.contracts) {
      if (c.status !== 'aktiv' || c.playerId !== this.world.playerEntityId) continue;
      // Abfangen: die Armada selbst; sonst die Insel
      const a = c.kind === 'abfangen' ? war.armadaById(c.armadaId) : null;
      const w = war.island(c.islandId);
      const p = a ? { x: a.x, z: a.z } : w ? { x: w.x, z: w.z } : null;
      if (!p) continue;
      const d = Math.hypot(p.x - pos.x, p.z - pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  private blockadeHintAt = -1e9;

  /** Partei ergreifen an der Belagerung vor Ort (Knopf im Taktik-Banner) */
  private joinWarSide(side: SiegeSide) {
    const live = this.world.warLive;
    if (!live?.join(side)) return;
    const war = this.world.war, sv = live.siegeView;
    const sg = sv ? war?.siegeById(sv.siegeId) : null;
    const nation = sg ? (side === 'angreifer' ? sg.attacker : sg.defender) : null;
    const nm = nation ? WAR_REGISTRY.get(nation)?.name ?? nation : '';
    this.hud.toast(`Du kämpfst jetzt für ${nm.replace(/^Die /, 'die ')} (${side === 'angreifer' ? 'Angreifer' : 'Verteidiger'}): erobere und halte die Kontrollpunkte – die Gegenseite greift dich an!`, 6);
    this.warBanner.update(this.warHudView());
    audio.play('bell', 0.6);
  }

  /** Taktik-Banner: die Belagerung oder Großschlacht in Reichweite (1,5 km), Belagerungen haben Vorrang, wenn sie nicht deutlich weiter weg sind */
  private warHudView(): WarHudView | null {
    const war = this.world.war;
    if (!war || this.world.raid || !this.state.is('play')) return null;
    const pos = this.world.playerPos, pid = this.world.playerEntityId;
    const nm = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.name ?? id : 'Niemand');
    const col = (id: string | null) => (id ? WAR_REGISTRY.get(id)?.color ?? '#ccc' : '#ccc');
    const s = war.state;
    let sg: (typeof s.sieges)[number] | null = null, ds = 1500;
    for (const g of s.sieges) {
      if (g.ended) continue;
      const w = war.island(g.islandId);
      if (!w) continue;
      const d = Math.max(0, Math.hypot(w.x - pos.x, w.z - pos.z) - w.r);
      if (d < ds) { ds = d; sg = g; }
    }
    let bt: (typeof s.battles)[number] | null = null, db = 1500;
    for (const b of s.battles) { if (b.ended) continue; const d = Math.hypot(b.x - pos.x, b.z - pos.z); if (d < db) { db = d; bt = b; } }
    const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
    const fleetLine = (a: ArmadaState | null) => {
      if (!a) return 'zerschlagen';
      let tr = 0;
      for (const sh of a.ships) if (!sh.down && sh.role === 'transport') tr++;
      const ws = warshipsAlive(a);
      return `${ws} ${ws === 1 ? 'Kriegsschiff' : 'Kriegsschiffe'}${tr ? ` · ${tr} Transporter` : ''}`;
    };
    if (sg && (!bt || ds <= db + 300)) {
      const w = war.island(sg.islandId)!;
      const a = war.armadaById(sg.armadaId);
      const eta = war.siegeEta(sg), rate = war.siegeRate(sg);
      const side = war.helperSide(sg.id, pid);
      const sv = this.world.warLive?.siegeView;
      const nation = side === 'angreifer' ? sg.attacker : side === 'verteidiger' ? sg.defender : null;
      return {
        kind: 'belagerung', title: `Belagerung von ${w.name}`,
        // fast stehender Fortschritt (Kontrollpunkte gleichen das Kräfteverhältnis aus): keine absurde Uhr, sondern „steht“
        clock: sg.paused ? 'ruht (Seeschlacht)' : rate < 0 ? 'läuft zurück' : Number.isFinite(eta) && eta < 5400 ? `≈ ${clock(eta)}` : 'steht',
        a: { name: nm(sg.attacker), color: col(sg.attacker), role: 'Angreifer', line: fleetLine(a) },
        b: { name: nm(sg.defender), color: col(sg.defender), role: 'Verteidiger', line: `Garnison ${Math.round(sg.garrison)}` },
        progress: sg.progress,
        morale: [{ label: 'Moral', value: sg.morale, color: sg.morale < 0.4 ? '#e8624a' : '#e8cb7c' }],
        points: sg.points.map((p) => ({ name: p.name, hold: p.hold, label: p.hold >= 0.999 ? 'Angreifer' : p.hold <= -0.999 ? 'Verteidiger' : 'umkämpft' })),
        side, canJoin: !side && !!sv && sv.siegeId === sg.id && this.world.mode === 'foot',
        kp: nation ? Math.round(war.meritOf(pid, nation)) : 0,
      };
    }
    if (!bt) return null;
    const A = war.armadaById(bt.a), B = war.armadaById(bt.b);
    return {
      kind: 'schlacht', title: `Großschlacht: ${nm(bt.nationA)} gegen ${nm(bt.nationB).replace(/^Die /, 'die ')}`,
      clock: `noch ≤ ${clock(Math.max(0, WAR.battleMax - bt.t))}`,
      a: { name: nm(bt.nationA), color: col(bt.nationA), role: '', line: fleetLine(A) },
      b: { name: nm(bt.nationB), color: col(bt.nationB), role: '', line: fleetLine(B) },
      progress: null,
      morale: [
        { label: `Moral ${nm(bt.nationA)}`, value: A?.morale ?? 0, color: col(bt.nationA) },
        { label: `Moral ${nm(bt.nationB)}`, value: B?.morale ?? 0, color: col(bt.nationB) },
      ],
      points: [], side: null, canJoin: false, kp: 0,
    };
  }

  /** Blockadebrecher: liegt das Schiff mit genug Medizin oder Kanonenstahl vor der belagerten Insel, wird abgeliefert (alle 0,4 s geprüft) */
  private checkBlockadeDelivery() {
    const war = this.world.war, s = this.save;
    if (!war || !s || this.world.raid) return;
    const pid = this.world.playerEntityId;
    const sh = this.world.ship;
    for (const c of war.state.contracts) {
      if (c.status !== 'aktiv' || c.playerId !== pid || c.kind !== 'blockade') continue;
      const w = war.island(c.islandId);
      // „vor dem Hafen“: bis 400 m jenseits der Küste (lange Stege wie die Stelzen von Nebelhafen reichen gut 240 m hinaus)
      if (!w || Math.hypot(sh.x - w.x, sh.z - w.z) > w.r + 400) continue;
      const eco = this.eco();
      const load = BLOCKADE_CARGO.find((l) => (eco.cargo[l.good]?.n ?? 0) >= l.n);
      if (!load) {
        const now = s.meta.playTime;
        if (now - this.blockadeHintAt > 15) { this.blockadeHintAt = now; this.hud.toast(`Für die Lieferung fehlen ${BLOCKADE_CARGO.map((l) => `${l.n} ${GOOD_BY_ID[l.good].n}`).join(' oder ')} im Frachtraum.`, 4); }
        continue;
      }
      takeCargo(eco, load.good, load.n);
      if (war.deliverBlockade(pid, c.id)) this.hud.toast(`${load.n} × ${GOOD_BY_ID[load.good].n} in den Hafen von ${w.name} gebracht – die Garnison atmet auf, die Belagerer verlieren Moral.`, 6);
    }
  }

  /** Belagerung oder Eroberung: die Garnison kauft die Kriegswaren des Hafens auf (Vorrat halbiert, die Preise steigen sofort) */
  private warMarket(islandId: string) {
    const m = this.save?.progress.economy?.markets[islandId];
    if (!m) return;
    for (const g of WAR_DEMAND.goods) if (m.stock[g] !== undefined) m.stock[g] = (m.stock[g] ?? 0) * WAR_DEMAND.stockLeft;
  }

  /** Markt-Schlüssel und Daten der Insel, in deren Hafen man liegt (Ankerglück, wenn keiner geöffnet ist) */
  marketSite(def: IslandDef | null = this.harborDef): MarketSite | null {
    const d = def ?? this.world.islandDefs.find((i) => i.id === 'ankerglueck') ?? null;
    if (!d) return null;
    const profile = profileOf({ id: d.id, region: d.region, factionId: d.factionId });
    // Krieg der Mächte (4.5A): belagerte und frisch eroberte Inseln zahlen Kriegspreise für Stahl, Holz, Medizin und Segeltuch; der Herr des Hafens
    // verhängt ein Embargo auf die Exportwaren seiner Kriegsgegner (was die Insel selbst herstellt, bleibt frei)
    const war = this.world.war;
    const owner = war ? war.ownerOf(d.id) ?? (war.island(d.id) ? null : d.factionId ?? null) : d.factionId ?? null;
    const embargo: GoodId[] = [];
    let embargoBy = '';
    if (war && owner && !profile.blackMarket) {
      for (const g of war.embargoGoods(owner, this.embargoScratch)) if (!profile.produce.includes(g)) embargo.push(g);
      if (embargo.length) embargoBy = WAR_REGISTRY.list().filter((n) => war.atWar(owner, n.id)).map((n) => n.name).join(', ');
    }
    return {
      id: d.id, name: d.name, profile,
      war: { borderDist: borderDistance(d.x, d.z).dist, occupied: this.occupation.occupied(d.id), fort: d.kind === 'marinefort' || d.kind === 'citadel', siege: !!war?.besieged(d.id), unrest: war?.unrest(d.id) ?? 0 },
      // Hafen-Blockade (lebendiges Meer): doppelte Handelspreise, solange sie liegt
      priceK: this.world.seaEvents?.director.priceK(d.id) ?? 1,
      embargo, embargoBy,
    };
  }

  /** Beim Anlegen: Preisübersicht merken und mit Kriegsware an Bord möglicherweise kontrolliert werden */
  private afterDocking(def: IslandDef) {
    const s = this.save;
    const site = this.marketSite(def);
    if (!s || !site) return;
    const eco = this.eco();
    recordLedger(eco, site, s.meta.playTime, this.tariff().factor, this.tradeTalent());
    const fid = this.harborFid;
    const r = inspectCargo(eco, { lawful: !!fid, marine: fid === 'marine' });
    if (!r.checked || !fid) return;
    const fine = Math.min(r.fine, s.player.gold);
    s.player.gold -= fine;
    this.shiftStanding(fid, -6);
    this.overlay.showBanner('Kontrolle!', `${FACTIONS[fid].name} beschlagnahmt ${r.seized} Einheiten Kriegsware · Strafe ${fmtInt(fine)} Gold`);
    audio.play('crack');
    if (r.hunters) this.world.naval?.callHunters();
    this.persist();
  }

  /** Daten des Kontors: Waren mit Vorrat, Preisen, Trend und Fracht, dazu Frachtraum, Unterhalt, Tarif und die Preisübersicht besuchter Häfen */
  kontorView() {
    const s = this.save, site = this.marketSite();
    if (!s || !site) return null;
    const eco = this.eco(), now = s.meta.playTime, tier = s.ship.tier;
    const t = this.tariff();
    const m = marketAt(eco, site, now);
    const rows = GOODS.map((g) => {
      const stock = m.stock[g.id] ?? 0;
      const base = marketPrice(site, g.id, stock);
      const buy = Math.ceil(quoteBuy(site, stock, g.id, 1, t.factor, this.tradeTalent()).total || base * 1.05 * t.factor);
      const sell = Math.floor(quoteSell(site, stock, g.id, 1, t.factor, this.tradeTalent()).total);
      const have = eco.cargo[g.id]?.n ?? 0;
      return { def: g, stock: Math.floor(stock), buy, sell, trend: trendOf(base, g.id), role: roleOf(site.profile, g.id), eq: eqPriceOf(site.profile, g.id), have, avgCost: have ? (eco.cargo[g.id]!.cost / have) : 0, war: !!g.war, embargo: !!site.embargo?.includes(g.id) };
    });
    const ledger = Object.entries(eco.ledger).filter(([id]) => id !== site.id).map(([id, l]) => ({ id, ...l, age: Math.max(0, now - l.t) })).sort((a, b) => a.age - b.age);
    return { site, rows, tariff: t, cargo: { used: cargoUsed(eco), cap: Math.round(cargoCap(tier) * (1 + this.capFx().cargo)), war: warCargo(eco) }, upkeep: this.upkeepView(), ledger, heat: eco.heat, gold: s.player.gold, blockade: (site.priceK ?? 1) > 1 };
  }

  /** Ware im Kontor kaufen (Frachtraum, Vorrat, Gold und Tarif begrenzen die Menge) */
  tradeBuy(good: GoodId, n: number): string {
    const s = this.save, site = this.marketSite();
    if (!s || !site || !GOOD_BY_ID[good]) return '';
    const eco = this.eco();
    const r = buyGood(eco, site, s.meta.playTime, good, n, s.player.gold, s.ship.tier, this.tariff().factor, this.tradeTalent());
    if (r.ok) { s.player.gold += r.gold; audio.play('coin'); recordLedger(eco, site, s.meta.playTime, this.tariff().factor, this.tradeTalent()); this.persist(); }
    return r.message;
  }

  tradeSell(good: GoodId, n: number): string {
    const s = this.save, site = this.marketSite();
    if (!s || !site || !GOOD_BY_ID[good]) return '';
    const eco = this.eco();
    const r = sellGood(eco, site, s.meta.playTime, good, n, this.tariff().factor, this.tradeTalent());
    if (r.ok) { s.player.gold += r.gold; audio.play('coin'); recordLedger(eco, site, s.meta.playTime, this.tariff().factor, this.tradeTalent()); this.persist(); }
    return r.message;
  }

  /** Handelsgüter eines besiegten Schiffs an Bord nehmen (begrenzt durch den freien Frachtraum); Kriegsware erhöht den Fahndungsdruck */
  private salvageShip(e: { role: 'haendler' | 'patrouille' | 'jaeger' | 'legende'; power?: FactionId; level: number; ship: { x: number; z: number } }, boarded: boolean, quiet = false) {
    const s = this.save;
    if (!s) return null;
    const drops = rollSalvage({ role: e.role, power: e.power ?? null, level: e.level, borderDist: borderDistance(e.ship.x, e.ship.z).dist, boarded });
    const r = applySalvage(this.eco(), drops, s.ship.tier, this.tradeTalent());
    if (!r.taken.length && !r.lost) return r;
    if (quiet) { if (r.heat > 0.5) this.hud.toast('Kriegsware an Bord: Fahnder werden aufmerksam', 4); this.persist(); return r; }
    const txt = r.taken.map((d) => `${d.units} × ${GOOD_BY_ID[d.good].n}`).join(', ');
    this.hud.toast(`${boarded ? 'Ladung erbeutet' : 'Treibgut geborgen'}: ${txt || 'nichts'}${r.lost > 0 ? ` · ${r.lost} Einheiten ließen sich nicht mehr verstauen (Frachtraum voll)` : ''}${r.heat > 0.5 ? ' · Kriegsware: Fahnder werden aufmerksam' : ''}`, 6);
    this.persist();
    return r;
  }

  /** Höchstzahl eines Verbrauchsguts im Beutel: wächst mit der Schiffsklasse (Beutekapazität) */
  bagMax(def: { max: number }): number { return bagMax(def.max, this.save?.ship.tier ?? 0); }

  /** Spezialmunition: freigeschaltet? sonst Preis (mit Tarif) und Tor (Rang und Ansehen der Stufe) */
  ammoView(id: AmmoId) {
    const eco = this.eco();
    const u = AMMO_UNLOCK[id];
    const owned = eco.ammo.includes(id);
    return { id, owned, price: this.priceAt(u.price), tier: u.tier, gate: owned ? '' : this.gateText(u.tier) };
  }

  buyAmmo(id: AmmoId): string {
    const s = this.save;
    if (!s) return '';
    const v = this.ammoView(id);
    if (v.owned) return 'Schon freigeschaltet.';
    if (v.gate) return v.gate;
    if (s.player.gold < v.price) return `Dafür fehlen ${v.price - s.player.gold} Gold.`;
    s.player.gold -= v.price;
    this.eco().ammo.push(id);
    this.world.onAmmoUnlock?.();
    audio.play('crack');
    this.persist();
    return `${AMMO[id].n} freigeschaltet.`;
  }

  // ---------- Schiffs-Evolution (Werft): Rumpf, Segel, Kanonen je Stufe 1 … 5 ----------

  /** Ausbaustufen des Schiffs, das du gerade fährst */
  evolution(): ShipEvolution {
    const s = this.save!;
    return evolutionOf(s.ship, s.ship.tier);
  }

  /** Anzeige eines Zweigs in der Werft: Stufe, nächste Stufe mit Wirkung, Gold (mit Tarif), Tor, Material aus dem Frachtraum */
  evoView(branch: EvoBranch) {
    const s = this.save!;
    const evo = this.evolution();
    const tier = tierOf(evo, branch);
    const next = tier < EVO_MAX ? tier + 1 : 0;
    const cost = next ? Math.round(evoCost(s.ship.tier, next) * this.yardK()) : 0;
    const mat = next ? evoMaterial(branch, s.ship.tier, next) : null;
    const have = mat ? this.eco().cargo[mat.good]?.n ?? 0 : 0;
    return {
      branch, tier, next, cost,
      now: evoEffectText(branch, tier), after: next ? evoEffectText(branch, next) : '',
      material: mat ? { ...mat, have, name: GOOD_BY_ID[mat.good].n } : null,
      gate: next ? this.evoGate(branch) : '',
    };
  }

  /** Tor für den nächsten Ausbau des gefahrenen Schiffs (siehe `evoGateFor`) */
  evoGate(branch: EvoBranch, nextOverride?: number): string {
    const s = this.save;
    if (!s) return '';
    return this.evoGateFor(s.ship.tier, this.evolution(), branch, nextOverride);
  }

  /**
   * Tor für den nächsten Ausbau einer Klasse (Flaggschiff oder Begleitschiff): Stufe 2 frei, 3 braucht Rang und Ansehen, 4 Rang 7 und „Verbündet“, 5 Rang 9 und
   * Boss-Siegel; ab Stufe 3 dazu das Material im Frachtraum (leer = erlaubt)
   */
  evoGateFor(cls: number, evo: ShipEvolution, branch: EvoBranch, nextOverride?: number): string {
    const s = this.save;
    if (!s) return '';
    const next = nextOverride ?? tierOf(evo, branch) + 1;
    if (next > EVO_MAX) return 'Höchste Stufe erreicht.';
    const rank = rankIndex(s.player.fame);
    if (next === 3) { const g = this.gateText(3); if (g) return g; }
    if (next === 4) {
      if (rank < UPGRADE_RECIPE.rank4) return `Rang „${rankName(s.player.faction, FAME_THRESHOLDS[UPGRADE_RECIPE.rank4])}“ nötig.`;
      if (this.shopStanding() < UPGRADE_RECIPE.standing4) return `Ansehen „${repTier(UPGRADE_RECIPE.standing4).label}“ bei der Hafenmacht nötig.`;
    }
    if (next === 5) {
      const purse = this.sealPurse();
      if (rank < UPGRADE_RECIPE.rank) return `Rang „${rankName(s.player.faction, FAME_THRESHOLDS[UPGRADE_RECIPE.rank])}“ nötig.`;
      if (sealTotal(purse) < UPGRADE_RECIPE.seals) return `Letzte Stufe: ${UPGRADE_RECIPE.seals} Boss-Siegel nötig (du hast ${sealTotal(purse)}).`;
      if (purse.shards < UPGRADE_RECIPE.shards) return `Letzte Stufe: ${UPGRADE_RECIPE.shards} ${SHARD_NAME} nötig (du hast ${purse.shards}).`;
    }
    const mat = evoMaterial(branch, cls, next);
    if (mat) {
      const have = this.eco().cargo[mat.good]?.n ?? 0;
      if (have < mat.n) return `Material fehlt: ${mat.n} × ${GOOD_BY_ID[mat.good].n} im Frachtraum nötig (du hast ${have}). Kaufe es im Kontor.`;
    }
    return '';
  }

  /** Einen Zweig des gefahrenen Schiffs ausbauen: Gold (Tarif), Material aus dem Frachtraum, ab Stufe 5 Siegel und Splitter */
  evoUpgrade(branch: EvoBranch): string {
    const s = this.save;
    if (!s) return '';
    this.world.clearShipPreview();
    return this.evoUpgradeFor(s.ship.tier, branch);
  }

  /** Ausbau einer Klasse (gemeinsame Rechnung für Flaggschiff und Begleitschiffe); der Zustand je Klasse liegt in `ship.evo` (die Flotte spiegelt ihn) */
  private evoUpgradeFor(cls: number, branch: EvoBranch): string {
    const s = this.save;
    if (!s) return '';
    const evo = evolutionOf(s.ship, cls);
    const tier = tierOf(evo, branch);
    if (tier >= EVO_MAX) return '';
    const gate = this.evoGateFor(cls, evo, branch);
    if (gate) return gate;
    const next = tier + 1;
    const cost = Math.round(evoCost(cls, next) * this.yardK());
    if (s.player.gold < cost) return `Dafür fehlen ${cost - s.player.gold} Gold.`;
    const mat = evoMaterial(branch, cls, next);
    if (mat) takeCargo(this.eco(), mat.good, mat.n);
    s.player.gold -= cost;
    if (next >= EVO_MAX) paySeals(this.sealPurse(), UPGRADE_RECIPE.seals, UPGRADE_RECIPE.shards);
    (s.ship.evo ??= {})[String(cls)] = { ...evo, [BRANCH_FIELD[branch]]: next } as ShipEvolution;
    if (cls === s.ship.tier) this.applyPower();
    audio.play('crack');
    this.persist();
    return `${BRANCH_FIELD[branch] === 'hullTier' ? 'Rumpf' : BRANCH_FIELD[branch] === 'sailTier' ? 'Segel' : 'Kanonen'} auf Stufe ${next} ausgebaut!`;
  }

  /** Was die Werft beim Kauf einer neuen Klasse für die Ausbauten des gefahrenen Schiffs erstattet (50 % des Goldwerts) */
  tradeInPreview(): { refund: number; value: number } {
    const s = this.save;
    if (!s) return { refund: 0, value: 0 };
    const evo = this.evolution();
    return { refund: tradeInRefund(s.ship.tier, evo), value: evoValue(s.ship.tier, evo) };
  }


  // ---------- Werft-Vorschau (Phase 4.2C): das Schiff vor dem Kauf in der 3D-Szene ----------

  beginYard() { this.world.beginYard(); }
  endYard() { this.world.endYard(); }
  get yardView(): YardView { return this.world.yardView; }
  setYardView(v: YardView) { this.world.setYardView(v); }

  /**
   * Zeigt in der 3D-Szene, was die Wahl bewirkt: eine Stufe eines Zweigs des gefahrenen Schiffs oder eine andere Klasse (neu gekauft: Stufe 1 in allen Zweigen,
   * im Besitz: ihr eigener Zustand). `null` zeigt wieder das eigene Schiff. Verändert nie den Spielstand; vor jeder echten Änderung wird die Vorschau abgebaut.
   */
  previewEvo(pick: YardPick | null) {
    const s = this.save;
    if (!s) return;
    if (!pick) { this.world.clearShipPreview(); return; }
    if (pick.kind === 'cls') {
      this.world.previewShip(pick.index, s.ship.owned.includes(pick.index) ? evolutionOf(s.ship, pick.index) : newShipEvolution());
      return;
    }
    this.world.previewShip(s.ship.tier, withTier(this.evolution(), pick.branch, pick.tier));
  }

  /** Unterhalt pro Tag für diese Klasse und diese Ausbauten (Flotte wie jetzt) */
  private dailyPay(classIndex: number, evo: ShipEvolution): number {
    return upkeepOf({ ...this.upkeepInput(), tier: classIndex, evoTier: shipEvolutionTier(evo) }).daily;
  }
  private payRow(a: number, b: number): CompareRow {
    return { label: 'Täglicher Unterhalt', from: fmtInt(Math.round(a)), to: fmtInt(Math.round(b)), better: Math.round(a) === Math.round(b) ? 0 : b < a ? 1 : -1 };
  }

  /** Vorher → Nachher, Kosten und offene Voraussetzungen, um einen Zweig des gefahrenen Schiffs auf Stufe `tier` zu bringen (alle Stufen dazwischen eingerechnet) */
  evoPreviewInfo(branch: EvoBranch, tier: number): YardInfo {
    const s = this.save!, ci = s.ship.tier, now = this.evolution();
    const cur = tierOf(now, branch), to = withTier(now, branch, tier);
    const rows = [...evoCompareRows(ci, branch, now, to), this.payRow(this.dailyPay(ci, now), this.dailyPay(ci, to))];
    const plan = evoPlan(branch, ci, cur, tier), k = this.yardK();
    const gold = Math.round(plan.gold * k);
    const cargo = this.eco().cargo;
    const purse = this.sealPurse();
    const gates: string[] = [];
    for (const step of plan.steps) {
      const g = this.evoGate(branch, step);
      if (g && !g.startsWith('Material fehlt') && !gates.includes(g)) gates.push(g);
    }
    return {
      rows, gold, goldOk: s.player.gold >= gold,
      materials: plan.materials.map((m) => ({ name: GOOD_BY_ID[m.good].n, n: m.n, have: cargo[m.good]?.n ?? 0 })),
      seals: plan.seals, shards: plan.shards, sealsHave: sealTotal(purse), shardsHave: purse.shards,
      gates, refund: 0,
    };
  }

  /** Vorher → Nachher, Preis, Rang-Tor und Inzahlungnahme beim Wechsel auf eine andere Klasse */
  classPreviewInfo(index: number): YardInfo {
    const s = this.save!, ci = s.ship.tier, now = this.evolution(), c = SHIP_CLASSES[index];
    const owned = s.ship.owned.includes(index);
    const toEvo = owned ? evolutionOf(s.ship, index) : newShipEvolution();
    const rows = [...classCompareRows(ci, now, index, toEvo), this.payRow(this.dailyPay(ci, now), this.dailyPay(index, toEvo))];
    const gates: string[] = [];
    if (!owned && rankIndex(s.player.fame) < c.rank) gates.push(`Rang „${rankName(s.player.faction, FAME_THRESHOLDS[c.rank])}“ nötig.`);
    const price = owned ? 0 : c.price;
    return {
      rows, gold: price, goldOk: s.player.gold + (owned ? 0 : this.tradeInPreview().refund) >= price, materials: [],
      seals: 0, shards: 0, sealsHave: 0, shardsHave: 0, gates, refund: owned || index === ci ? 0 : this.tradeInPreview().refund,
    };
  }

  shipyardRepair(): string {
    const s = this.save;
    if (!s) return '';
    const cost = this.repairCost();
    if (cost <= 0) return 'Dein Schiff ist in bestem Zustand.';
    if (s.player.gold < cost) return `Reparatur kostet ${cost} Gold.`;
    s.player.gold -= cost;
    this.world.ship.repair(1);
    // 4.9.8c-3: Ankerglück erneuert die Planken der Bordwand (Narben weg, Kiste voll); anderswo werden nur die Lecks geflickt und gelenzt
    const home = this.yardIsHome();
    if (home) this.world.ship.resetDamage(); else this.world.ship.hullDamage.yardPatch();
    this.persist();
    return home ? 'Repariert – neue Planken statt Flickbrettern, die Plankenkiste ist voll.' : 'Repariert!';
  }

  /** Testwerkzeug: Gold geben (Welt-Werkstatt, unbegrenzt oft); liefert den neuen Stand */
  testGold(n: number) {
    const s = this.save;
    if (!s) return 0;
    s.player.gold += n;
    audio.play('coin');
    this.persist();
    return s.player.gold;
  }

  /** Testwerkzeug: Punkte und Stufen geben */
  testGrant(sp: number, levels: number) {
    const s = this.save;
    if (!s) return;
    this.grantTalentBonus(sp);
    s.player.level += levels;
    this.applyPower();
    this.world.faji?.refresh(s.player.level, this.activeStyle());
    this.showPlayer();
    this.persist();
  }

  // ---------- Waffenplätze ----------

  /** Standard der zweiten Waffe: wer mit der Faust kämpft, trägt Säbel, alle anderen die Faust */
  private weaponSlots(d: SaveData | null = this.save): [StyleId, StyleId] {
    const p = d!.player;
    const first = styleIdOf(p.style, p.blade);
    let alt = (p.alt as StyleId | undefined) ?? (first === 'faust' ? 'saebel' : 'faust');
    if (alt === first) alt = first === 'faust' ? 'saebel' : 'faust';
    return [first, alt];
  }

  /** Waffe in der Hand: die des aktuellen Action-Stils (4.6A), in alten Spielständen die des aktiven Platzes */
  private activeStyle(d: SaveData | null = this.save): StyleId {
    const a = d!.player.actionStyle;
    if (isActionStyle(a)) return ACTION_STYLES[a].visual;
    return this.weaponSlots(d)[d!.player.slot === 1 ? 1 : 0];
  }

  /** Aktueller Action-Stil (Spielstand; fehlt er, der passende zum Kampfstil des aktiven Platzes) */
  private currentAction(d: SaveData | null = this.save): ActionStyleId {
    // 4.7B: eine feste Klasse – der Stil folgt ihr (vor Bodos Ausrüstung die Fäuste)
    if (d) return this.classAction(d);
    const a = d!.player.actionStyle;
    return isActionStyle(a) ? a : 'sturmfaust';
  }

  // ---------- Klasse (4.7B) ----------

  /** Klasse des Spielstands (beim Laden gesäubert; fehlt sie, aus dem alten Stand abgeleitet) */
  classSave(d: SaveData | null = this.save): ClassSave | null {
    if (!d) return null;
    if (!d.player.cls) d.player.cls = classFromLegacy(d.player);
    return d.player.cls;
  }

  /** Verdiente Punkte des Klassenbaums und der Geistes-Faji (Stufen, Meisterschafts-Siegel, Bonus) */
  classPool(d: SaveData | null = this.save): number {
    if (!d) return 0;
    return poolTotal(this.talentSave(d), d.player.level);
  }

  /** Kampfstil der Figur: vor Bodos Klassen-Ausrüstung (Einführung) die bloßen Fäuste, sonst der Stil der Klasse */
  private classAction(d: SaveData | null = this.save): ActionStyleId {
    const c = this.classSave(d);
    if (!d || !c) return 'sturmfaust';
    const inst = d.progress.instance ?? legacyInstance();
    if (isPrivate(inst) && !d.progress.flags[TUT_FLAGS.weapon]) return 'sturmfaust';
    return classStyle(c);
  }

  /** Klasse geändert (Ausrüstung, Spezialisierung, Element): Stil der Engine, Waffe, Werte und Anzeige nachziehen */
  private syncClassStyle(d: SaveData | null = this.save) {
    if (!d) return;
    const c = this.classSave(d)!;
    const act = this.classAction(d);
    d.player.actionStyle = act;
    setOwnWeapon(act, ACTION_STYLES[act].visual);
    // Faji-Wirker: das Element ist die ausgerüstete Kunst (Meisterschaft, Element-Finisher); alle anderen tragen keine
    const fs = this.fajiSave(d);
    if (fs) fs.equipped = classElement(c);
    // die Klinge der Erschaffung folgt der Schwert-Spezialisierung (Aussehen, Editor)
    const sp = classSpec(c);
    if (sp && SPEC_BLADE[sp]) { d.player.style = 'schwert'; d.player.blade = SPEC_BLADE[sp]!; }
    if (d !== this.save) return;
    if (this.world.actionStyle !== act) { this.world.setActionStyle(act); if (this.world.actionStyle !== act) this.styleRetry = { id: act, t: 2 }; }
    this.world.updatePlayer(isPrivate(d.progress.instance ?? legacyInstance()) ? linenLook(this.displayLook()) : this.displayLook(), this.activeStyle(), act);
    this.world.faji?.refresh(d.player.level, this.activeStyle());
    this.applyTalents();
    this.applyPower();
    this.refreshWeaponHud();
  }

  /** Daten für das Klassen-Fenster (Tasten N und K) */
  classView(): ClassView | null {
    const s = this.save;
    const c = this.classSave();
    if (!s || !c) return null;
    const pool = this.classPool();
    const b = this.input.getKeyBindings();
    const dev = this.input.lastDevice;
    const key = (a: ActionId) => (dev === 'gamepad' ? (PAD_CHORD_LABEL[a] ?? '') : this.input.keyLabel(b[a][0] ?? ''));
    const inst = s.progress.instance ?? legacyInstance();
    return {
      cls: c, level: s.player.level, xp: s.player.xp, xpNeed: xpNeedAt(s.player.level), pool, free: classFree(c, pool),
      keys: { forms: ART_ACTIONS.map(key), ult: key('awaken'), geist: GEIST_ACTIONS.map(key) },
      // Faustkämpfer wählen ihren Pfad in der Einführung bei Konrad (ab dem Talent-Schritt), sonst jederzeit einmal
      canChoose: classBase(c) === 'faji' || !isPrivate(inst) || !!this.quests?.isDone('t2'),
      ...this.kosmosView(),
    };
  }

  /** 6.0: Prüfung der fünf Kaiser (nur Fortschritt, bis alle gefallen sind) und – nach dem Aufstieg – der Kosmos-Pfad für das Klassenfenster */
  private kosmosView(): Pick<ClassView, 'trial' | 'cosmos'> {
    const t = this.talentSave(), w = this.talentWorld();
    const trial = { beaten: t.kaiserDefeated, rows: !t.ascended && ascensionRevealed(t) ? ascensionRows(t, w) : null, ascended: t.ascended };
    if (!t.ascended) return { trial, cosmos: null };
    const nodes = TREE_BY_ID.kosmos.nodes;
    const block: Record<string, string | null> = {};
    for (const n of nodes) block[n.id] = learnBlock(t, w, n.id);
    return { trial, cosmos: { free: freeCosmic(t), total: cosmicTotal(t), lit: nodes.filter((n) => (t.nodes[n.id] ?? 0) > 0).map((n) => n.id), block, ult: t.ult } };
  }

  /** Stern des Kosmos-Pfads entzünden; Rückgabe: Meldung */
  cosmicLearn(id: string): string {
    const n = NODE_BY_ID[id];
    if (!this.save || !n || n.tree !== 'kosmos') return '';
    const r = learn(this.talentSave(), this.talentWorld(), id);
    if (!r.ok) return r.reason;
    this.classChanged();
    audio.play('level', 0.8);
    return `${n.name} leuchtet.`;
  }

  /** Ultimate wählen: das der Klasse oder den Himmelssturz (erst, wenn seine Krone leuchtet) */
  cosmicUltimate(ult: 'stil' | 'kosmos'): string {
    if (!this.save) return '';
    const e = chooseUltimate(this.talentSave(), ult);
    if (e) return e;
    this.classChanged();
    return ult === 'kosmos' ? 'Der Himmelssturz antwortet auf dein Erwachen.' : 'Dein Klassen-Ultimate ist wieder bereit.';
  }

  /** Nächsten Knoten des Klassenbaums lernen; Rückgabe: Meldung */
  classLearn(): string {
    const c = this.classSave();
    if (!c) return '';
    const e = learnNext(c, this.classPool());
    if (e) return e;
    this.classChanged();
    audio.play('level', 0.7);
    return this.classNodeMsg(c.nodes);
  }

  /** Alle freien Punkte in den Klassenbaum */
  classFill(): string {
    const c = this.classSave();
    if (!c) return '';
    const before = c.nodes;
    const n = autoFill(c, this.classPool());
    if (n <= 0) return 'Kein freier Talentpunkt.';
    this.classChanged();
    audio.play('level', 0.7);
    const forms = formsGained(before, c.nodes).join(', ');
    return `${n} Knoten gelernt (bis Knoten ${c.nodes})${forms ? ` · neue Formen: ${forms}` : ''}`;
  }

  private classNodeMsg(n: number): string {
    const c = this.classSave()!;
    const sp = classSpec(c);
    if (!sp) return '';
    const st = ACTION_STYLES[SPECS[sp].style];
    const fi = [1, 6, 12, 18, 24, 30, 36, 42, 48, 54].indexOf(n);
    if (fi >= 0) { this.overlay.showBanner(`Form ${fi + 1} frei!`, `${st.skills[fi].label} · ${this.classView()?.keys.forms[fi] ?? ''}`); return `Neue Form: ${st.skills[fi].label}`; }
    if (n === 60) { this.overlay.showBanner('Ultimate frei!', `${st.ultimate?.label ?? ''} · im Sturm-Erwachen`); return `Ultimate gelernt: ${st.ultimate?.label ?? ''}`; }
    return `Knoten ${n} gelernt`;
  }

  /**
   * Spezialisierung wählen (Faustkämpfer: Pfad; Faji-Wirker: Element, der erste Punkt legt es fest; `force` = Kristall der Einführung ohne
   * freien Punkt). Rückgabe: Fehler oder null.
   */
  classPick(spec: SpecId, force = false): string | null {
    const c = this.classSave();
    if (!c) return 'Kein Spielstand.';
    const e = classBase(c) === 'faji' ? lockElement(c, spec, this.classPool(), force) : chooseSpec(c, spec);
    if (e) return e;
    if (classBase(c) === 'faust' && c.nodes === 0 && classFree(c, this.classPool()) > 0) c.nodes = 1;
    this.syncClassStyle();
    this.classChanged();
    audio.play('cutin');
    this.overlay.showBanner(`${SPECS[spec].label}!`, `${SPECS[spec].role} · dein Klassenbaum ist offen (Taste N)`);
    return null;
  }

  /** 4.7C: Klassenbaum zurücksetzen (Spezialisierung und Element bleiben) */
  classReset(): string {
    const c = this.classSave();
    if (!c) return '';
    const n = resetClass(c);
    this.classChanged();
    audio.play('whoosh', 0.7);
    return n > 0 ? `Zurückgesetzt: ${n} Punkt${n === 1 ? '' : 'e'} wieder frei.` : 'Nichts zurückzusetzen.';
  }

  /** Rang einer Geistes-Kraft erhöhen */
  classGeist(i: number): string {
    const c = this.classSave();
    if (!c) return '';
    const e = learnGeist(c, i, this.classPool());
    if (e) return e;
    this.classChanged();
    audio.play('level', 0.7);
    return `${GEIST[i].label}: Rang ${c.geist[i]}`;
  }

  /** Nach jeder Änderung der Klasse: Engine, Werte, Anzeige, Spielstand */
  private classChanged() {
    this.applyTalents();
    this.applyPower();
    this.refreshWeaponHud();
    this.persist();
  }

  /** Touch/Gamepad: Seite der Form-Knöpfe (0 = Formen 1 – 5, 1 = Formen 6 – 10; 4.91: am Steuer mit Touch 2 = Geistes-Faji) */
  private formPage = 0;
  private toggleFormPage() {
    const pages = this.world.mode === 'sail' && this.input.lastDevice === 'touch' ? 3 : 2;
    this.formPage = (this.formPage + 1) % pages;
    audio.play('ui', 0.5);
  }

  // ---------- Faji-Künste, Formen und Auren (4.6B) ----------

  /** Faji-Eintrag des Spielstands (bereinigt beim Laden; fehlt er, wird er angelegt) */
  private fajiSave(d: SaveData | null = this.save): FajiSave | null {
    if (!d) return null;
    if (!d.player.faji) d.player.faji = cleanFaji(undefined);
    return d.player.faji as FajiSave;
  }

  /** Formstufe der laufenden Kunst an die Engine geben (Waffenstile: 1) */
  private syncFajiForm(d: SaveData | null = this.save) {
    const f = this.fajiSave(d), foot = this.world.playerFoot;
    if (!f || !foot) return;
    const st = foot.actionStyle;
    foot.engine.setForm(isFajiArt(st) ? this.artForm(st, f, d) : 1);
  }

  /** Formstufe einer Kunst: aus der Meisterschaft oder den Talenten (Formsiegel, 7. Meisterform), die höhere gilt */
  private artForm(art: FajiArtId, f: FajiSave, d: SaveData | null = this.save): number {
    const t = d?.talents;
    return Math.max(formOf(f.mastery[art] ?? 0), t ? formFloor(t, art) : 1);
  }

  /** Meisterschaft gewonnen: bei einer neuen Form Banner, Klang und neue Technik (bzw. das Ultimate in der Meisterform) */
  private gainMastery(style: ActionStyleId, pts: number) {
    const f = this.fajiSave();
    if (!f || !isFajiArt(style) || !(pts > 0)) return;
    const before = this.artForm(style, f);
    f.mastery[style] = Math.min(MASTERY_CAP, (f.mastery[style] ?? 0) + pts);
    const after = this.artForm(style, f);
    if (after <= before) return;
    this.world.playerFoot?.engine.setForm(after);
    const st = ACTION_STYLES[style];
    const sk = st.skills.find((k) => k.formMin === after);
    audio.play('level', 0.8);
    this.overlay.showBanner(`${st.label}: ${FORM_NAMES[after - 1]}`, after >= 7 ? `Meisterform! Ultimate frei: ${st.ultimate?.label ?? ''} (im Sturm-Erwachen)` : sk ? `Neue Technik: ${sk.label}` : 'Die Techniken werden stärker.');
  }

  /** Werkstatt: Willenskraft füllen bzw. alle Formen auf die Meisterform setzen */
  testFaji(kind: 'will' | 'forms') {
    const foot = this.world.playerFoot;
    if (kind === 'will') { if (foot) foot.engine.addWill(WILL.max); return; }
    const f = this.fajiSave();
    if (!f) return;
    for (const id of FAJI_ART_IDS) f.mastery[id] = Math.max(f.mastery[id] ?? 0, FORM_THRESHOLDS[6]);
    this.syncFajiForm();
  }

  /** 4.7B: Klasse und Rolle in der Stil-Anzeige (kein Wechsel mehr) */
  private refreshWeaponHud() {
    const s = this.save;
    const c = this.classSave();
    if (!s || !c) return;
    const role = classRole(c);
    const act = this.currentAction();
    const pre = act === 'sturmfaust' && classStyle(c) !== 'sturmfaust' ? 'Bloße Fäuste · ' : '';
    this.hud.setWeapons(`${pre}${classTitle(c)}`, role ? `Rolle: ${role}` : classBase(c) === 'faji' ? 'Element noch offen' : classBase(c) === 'faust' ? 'Pfad noch offen' : '', 0);
  }

  // ---------- Fighter-HUD (4.6A) ----------

  private fighterHud: FighterHud | null = null;
  private readonly artKeys = new Array<string>(10).fill('');
  private readonly geistKeys = ['', '', '', ''];

  /** Kombo-Zähler und Kampfkünste unten (Desktop), am Handy Zähler und Stil; Touch-Knöpfe der Kampfkünste mit Abklingzeit */
  private updateFighterHud(dt: number, b: Record<ActionId, string[]>) {
    const hud = this.fighterHud ??= new FighterHud(this.hud.regions.bc);
    const v = this.state.is('play') ? this.world.fighterView() : null;
    const dev = this.input.lastDevice;
    const pad = ['▲', '▶', '▼', '◀'];
    for (let i = 0; i < 10; i++) this.artKeys[i] = dev === 'gamepad' ? (pad[i] ?? '') : this.input.keyLabel(b[`art${i + 1}` as ActionId][0] ?? '');
    // 4.9: am Steuerrad liegen die Geistes-Faji auf Umschalt + Q/R/T/G
    const geistActs = this.world.mode === 'sail' ? HELM_GEIST_ACTIONS : GEIST_ACTIONS;
    for (let i = 0; i < 4; i++) this.geistKeys[i] = dev === 'gamepad' ? (PAD_CHORD_LABEL[GEIST_ACTIONS[i]] ?? '').replace(' ', '') : this.input.keyLabel(b[geistActs[i]][0] ?? '');
    // 4.7B: Klasse und Rolle im Stil-Feld; Klick auf eine Form bzw. Geistes-Kraft in der Leiste
    { const c = this.classSave(); this.world.classLabel = c ? classTitle(c) : ''; this.world.classRole = c ? classRole(c) : ''; }
    // 4.9: am Steuerrad wirken Klicks auf Formen und Geistes-Faji über dem Meer
    hud.onArt = (slot) => { if (this.world.mode === 'sail') { this.world.helmArt(slot); return; } const f = this.world.playerFoot; if (f) f.formQueued = slot; };
    hud.onGeist = (i) => { if (this.world.mode === 'sail') { this.world.helmGeist(i + 1); return; } const f = this.world.playerFoot; if (f) f.geistQueued = i + 1; };
    const awk = dev === 'gamepad' ? 'R3+▼' : dev === 'touch' ? '' : this.input.keyLabel(b.awaken[0] ?? '');
    this.world.awakenKeyLabel = dev === 'touch' ? 'Erwachen' : awk;
    hud.update(v, this.artKeys, dev === 'touch', this.overlay.comboHits, this.overlay.comboFrac, dt, awk, this.geistKeys);
    // Aura per Taste gewechselt: der Spielstand folgt der Engine
    if (v && this.save?.player.faji && this.save.player.faji.aura !== v.aura) this.save.player.faji.aura = v.aura;
    this.overlay.comboDocked = !!v;
    this.world.heavyKeyLabel = dev === 'gamepad' ? 'Y' : dev === 'touch' ? 'Schwer' : this.input.keyLabel(b.heavy[0] ?? '');
    // 4.91: am Steuer ohne freigeschaltete Formen ruhen die Knöpfe der Klassen-Leiste unsichtbar
    const helmTouch = dev === 'touch' && this.world.mode === 'sail';
    if (!v && helmTouch) for (const a of SEA_CLASS_TOUCH) this.touch.show(a, false);
    if (v && dev === 'touch') {
      const st = ACTION_STYLES[v.style];
      // 4.7B: fünf Form-Knöpfe, auf Seite 2 die Formen 6 – 10 (die Knöpfe der anderen Seite ruhen unsichtbar);
      // 4.91: am Steuer zeigt Seite 3 auf denselben Plätzen die Geistes-Faji (zu Fuß gibt es nur zwei Seiten)
      if (!helmTouch && this.formPage > 1) this.formPage = 0;
      const page = this.formPage;
      for (let i = 0; i < 10; i++) {
        const k = st.skills[i];
        const a = `art${i + 1}`;
        const shown = !!k && (page === 1 ? i >= 5 : page === 0 && i < 5);
        this.touch.show(a, shown);
        if (!shown) continue;
        const lock = v.locked[i];
        this.touch.setArt(a, lock ? '🔒' : k.id, lock ? `Kn. ${v.lockForm[i]}` : k.short, lock ? 0 : 1 - (v.cd[i] ?? 0), !lock && (v.cd[i] ?? 0) <= 0, st.accent);
      }
      this.touch.show('formPage', true);
      this.touch.setButton('formPage', page === 0 ? '6–10' : page === 1 && helmTouch ? 'Geist' : '1–5', 1, true, '#FFD27A');
      // Geistes-Faji: erst nach dem Erwachen am Kristall (4.91: am Steuer auf Seite 3 der Form-Plätze, Knöpfe `helmGeist1–4`)
      for (let i = 0; i < 4; i++) {
        const on = (v.geistRank[i] ?? 0) > 0 && (!helmTouch || page === 2), a = helmTouch ? HELM_GEIST_ACTIONS[i] : `geist${i + 1}`;
        this.touch.show(a, on);
        if (on) this.touch.setArt(a, GEIST[i].id, GEIST[i].short, 1 - (v.geist[i] ?? 0), (v.geist[i] ?? 0) <= 0, GEIST[i].color);
      }
      // Sturm-Erwachen: füllt sich mit der Willenskraft; im Erwachen läuft die Restzeit, mit Ultimate leuchtet der Knopf
      // (4.91: am Steuer erwacht die Figur an Deck und entfesselt das Ultimate in einem – der Knopf heißt dort immer „Ultimate“)
      const aw = v.awake > 0;
      this.touch.show('awaken', true);
      if (helmTouch) this.touch.setButton('awaken', 'Ulti-\nmate', aw ? 1 : v.will, v.ult || v.will >= 1, v.ult || v.will >= 1 ? st.accent : '#FFD27A');
      else this.touch.setButton('awaken', v.ult ? 'Ulti-\nmate' : aw ? 'Erwacht' : 'Erwa-\nchen', aw ? (v.ult ? 1 : v.awake) : v.will, v.ult || (!aw && v.will >= 1), v.ult ? st.accent : '#FFD27A');
      const au = WILL_AURAS[v.aura] ?? WILL_AURAS[0];
      this.touch.setButton('aura', v.aura ? au.short : 'Aura', 1, v.aura > 0, au.color);
    }
  }

  /**
   * 4.6H: früher eigenes Faji-Fenster (Taste K, eigene Punkte) – jetzt öffnen N und K dasselbe Talent- und Kampfkunst-Menü mit einem gemeinsamen
   * Punktetopf; K (und ein leerer F-Platz) springt zu den Faji-Künsten.
   */
  openSkills() { this.openTalents('faji'); }

  // ---------- Talente (Phase 4.6E) ----------

  /** Talent-Stand des Spielstands (fehlt er, wird er angelegt) */
  private talentSave(d: SaveData | null = this.save): TalentSave {
    if (!d) return emptyTalents();
    return (d.talents ??= emptyTalents());
  }

  /** Was die Talent-Regeln über den Spielstand wissen müssen (4.6H: mit den in Faji-Techniken gebundenen Punkten desselben Topfs) */
  talentWorld(): TalentWorld {
    const s = this.save;
    return { level: s?.player.level ?? 1, kaiserSeals: s?.progress.unlocks?.kaiserSeals ?? 0, techSpent: techSpentOf(s?.skills.learned) };
  }

  /** 4.6H: freie Punkte des gemeinsamen Topfs (Talentbäume und Faji-Techniken) */
  freeTalentPoints(): number {
    const s = this.save;
    if (!s) return 0;
    // 4.7B: freie Punkte des Klassenbaums und der Geistes-Faji
    const c = this.classSave();
    return c ? classFree(c, this.classPool()) : Math.max(0, freePoints(this.talentSave(), s.player.level, techSpentOf(s.skills.learned)));
  }

  /** 4.6H: Bonus-Talentpunkte (alles, was früher Faji-Punkte gab) */
  private grantTalentBonus(n: number) {
    if (!this.save || !(n > 0)) return;
    grantBonus(this.talentSave(), n);
  }

  /** Kapitäns- und Weltwerte der Talente (gedeckelt) */
  private capFx() { return captainFx(this.talentSave()); }

  /** Handels-Talente für Kontor, Kauf und Verkauf */
  private tradeTalent(): TradeTalent {
    const c = this.capFx();
    return { buy: c.buy, sell: c.sell, cargo: c.cargo, smuggle: c.smuggle };
  }

  /**
   * Talente an die Kampf-Engine geben: umgebaute Stile und Angriffe (nur bei einer Änderung neu gebaut), Rüstung aus den Bäumen, Formstufe der
   * Faji-Künste. Nach Laden, Lernen, Zurücksetzen, Aufstieg und Kunstwechsel.
   */
  applyTalents(d: SaveData | null = this.save) {
    const foot = this.world.playerFoot;
    if (!d || !foot) return;
    const t = this.talentSave(d);
    const c = this.classSave(d)!;
    fitClass(c, this.classPool(d));
    const art = classElement(c);
    // 4.7B: Stärkungen des Klassenbaums laufen durch dieselben Obergrenzen wie die Talente
    const cb = classBuffs(c);
    const cfx = { key: `${classSpec(c) ?? '-'}:${c.nodes}`, sums: { crit: cb.crit, critDmg: cb.critDmg, dmg: cb.atk, combo: cb.tempo, heavy: cb.tempo, cd: cb.cd }, regen: cb.regen };
    const key = `${talentKey(t, art)}|${cfx.key}`;
    if (foot.engine.talents?.key !== key) foot.engine.setTalents(buildTalentCombat(t, art, cfx));
    foot.engine.talentArmor = softCap(defenseFx(t).armor + cb.armor, TALENT_CAP.reduce);
    foot.engine.setClass(formsOpen(c), ultOpen(c));
    foot.engine.setGeist(c.awake ? c.geist : [0, 0, 0, 0]);
    foot.healK = 1 + cb.heal;
    this.syncFajiForm(d);
  }

  /** Meisterschafts-Siegel für einen Erstsieg (ein Talentpunkt) */
  private milestone(id: string) {
    const t = this.save ? this.talentSave() : null;
    if (!t || !claimMilestone(t, id)) return;
    const m = MILESTONE_BY_ID[id];
    this.after(() => this.overlay.showBanner('Meisterschafts-Siegel!', `${m?.label ?? ''} · +1 Talentpunkt (${t.seals.length}/${TALENT.sealPoints})`), 2600);
  }

  /**
   * Aufstiegs-Prüfung (Stufe 101): Baupläne und Relikte binden, Kaiser-Siegel opfern, Stufe 101, fünf kosmische Punkte; der Himmel reißt auf.
   * Rückgabe: Fehlermeldung oder null.
   */
  /**
   * 4.6G: Endgame-Stücke vergeben, die der Stand verdient hat (Kaisersiege, Stufen, Aufstieg) und noch nicht besitzt – mit Meldung nach
   * `delay` ms (0 = still, etwa beim Laden). Gibt die neuen Stück-Kennungen zurück.
   */
  grantEndgame(delay = 0): string[] {
    const s = this.save;
    if (!s) return [];
    const t = this.talentSave();
    const earned = endgameEarned({ level: s.player.level, ascended: !!t.ascended, kaiserDefeated: t.kaiserDefeated.length });
    ensureLoot(s.gear);
    const fresh = earned.filter((id) => !s.gear.loot!.includes(id) && EQUIP_BY_ID[id]);
    for (const id of fresh) s.gear.loot!.push(id);
    if (fresh.length && delay > 0) {
      const names = fresh.map((id) => EQUIP_BY_ID[id].n);
      const set = GEAR_SET_BY_ID[EQUIP_BY_ID[fresh[0]].set ?? ''];
      this.after(() => {
        audio.play('level');
        this.overlay.showBanner(set ? set.n : 'Endgame-Ausrüstung', `${names.join(' · ')} · im Beutel (Charakter-Editor: „Rüstung & Waffen-Optik“)`);
      }, delay);
      this.persist();
    }
    return fresh;
  }

  /**
   * 4.9.8c-6: Endgame-Kosmetik aus einer Beutequelle (persönlicher Wurf, höchstens ein Stück je Ereignis, nie doppelt) – Meldung nach `delay` ms.
   * Gibt den Gewinn zurück (null = nichts).
   */
  cosmeticDrop(src: CosmeticSource, delay = 3400, rnd: () => number = Math.random): CosmeticGrant | null {
    const s = this.save;
    if (!s) return null;
    const own = (s.ship.cosmetics ??= emptyCosmetics());
    const g = rollCosmetic(src, own, rnd(), rnd());
    if (!g || !grantCosmetic(own, g)) return null;
    this.announceCosmetic(g, delay);
    this.persist();
    return g;
  }

  /** 4.9.8c-6: Meilenstein-Kosmetik aus den Kaisersiegen (erster Sieg: Blitze, drei: Gekrönter Tod), auch rückwirkend beim Laden (`delay` 0 = still) */
  grantMilestoneCosmetics(delay = 0): CosmeticGrant[] {
    const s = this.save;
    if (!s) return [];
    const own = (s.ship.cosmetics ??= emptyCosmetics());
    const fresh = milestoneCosmetics(this.talentSave().kaiserDefeated.length, own);
    for (const g of fresh) grantCosmetic(own, g);
    if (fresh.length && delay > 0) {
      fresh.forEach((g, i) => this.announceCosmetic(g, delay + i * 2800));
      this.persist();
    }
    return fresh;
  }

  private announceCosmetic(g: CosmeticGrant, delay: number) {
    this.after(() => {
      audio.play('treasure');
      this.overlay.showBanner('Endgame-Kosmetik!', `${grantName(g)} · Werft → „Deko & Galionsfigur“`);
    }, delay);
  }

  performAscension(): string | null {
    const s = this.save;
    if (!s) return 'Kein Spielstand.';
    const t = this.talentSave();
    const r = ascend(t, this.talentWorld());
    if (!r.ok) return r.reason;
    const u = (s.progress.unlocks ??= emptyUnlocks());
    u.kaiserSeals = Math.max(0, (u.kaiserSeals ?? 0) - r.seals);
    s.player.level = TALENT.ascendedLevel;
    s.player.xp = 0;
    this.applyPower();
    this.world.healPlayer();
    audio.play('victory');
    this.overlay.showCutin('Aufstieg!', '#B07DFF');
    this.after(() => this.overlay.showBanner('Stufe 101 – Aufstieg', `Der Kosmos-Baum ist offen · +${r.cosmic} kosmische Punkte · das 15. Ultimate „Himmelssturz“ wartet in seiner Krone`), 900);
    // 4.6G: verborgene Belohnung des Aufstiegs (Kosmos-Umhang samt Sternenreif und Sternbild-Schultern)
    this.grantEndgame(4800);
    this.showPlayer();
    this.persist();
    return null;
  }

  /** Talent- und Kampfkunst-Fenster öffnen (Tasten N und K, 4.6H vereint): das Spiel ruht, wie im Pausenmenü; `cat` = Kategorie beim Öffnen */
  openTalents(cat?: 'faji') {
    if (!this.save || !this.state.is('play')) return;
    this.state.set('pause');
    this.persist();
    this.menus.showTalents(() => this.resume(), undefined, cat);
  }


  // ---------- Charakter-Editor ----------

  /** Editor öffnen: für ein neues Spiel (slot) oder um das Aussehen zu ändern */
  /** 6.0: Ort des Editors im Spiel (Überschrift) und wohin es danach geht; Vorgabe = Pausenmenü */
  private editorPlace: { label: string; back: () => void; mirror?: boolean } | null = null;
  /** Spiegel der Kapitänskajüte ([E]) */
  openMirror() { this.editorPlace = { label: 'Kapitänskajüte · Spiegel', back: () => this.resume(), mirror: true }; this.openEditor(null); }
  /** Schneiderei im Hafen (Hafenfenster, Gespräch mit der Händlerin) */
  openTailor(back: () => void) { this.editorPlace = { label: 'Hafen · Schneiderei', back }; this.openEditor(null); }
  private leaveEditorPlace() {
    const p = this.editorPlace;
    this.editorPlace = null;
    this.state.set('pause');
    if (p) p.back(); else this.menus.showPause();
  }

  openEditor(newSlot: number | null, resume: EditorResult | null = null) {
    if (!this.assets) { this.hud.toast('Figuren werden noch geladen …'); return; }
    const isNew = newSlot !== null;
    const p = this.save?.player;
    // 4.9.5: eine neue Figur beginnt in Unterwäsche; ältere Figuren bekommen ihre abgeleitete Kleidung als feste Wahl (Editor zeigt sie an)
    const initial: EditorResult = resume ? structuredClone(resume) : isNew || !p
      ? { name: 'Fynn', faction: 'pirat', style: 'schwert', blade: 'saebel', look: underwearLook(createSave('Fynn', 'pirat', GAME_VERSION).player.look) }
      : { name: p.name, faction: p.faction, style: p.style, blade: p.blade, look: heroFixedLook(structuredClone(p.look)) };
    if (!this.assets.loaded) this.hud.toast('Figuren werden noch geladen …', 2);
    this.menus.hide();
    this.stage ??= new EditorStage();
    // Vorschau mit der angelegten Ausrüstung: eigener Look aus dem Editor, darüber Beute, Schienen, Helm und die Anprobe
    // 6.0: eine neue Figur trägt, was sie im Kleiderschrank wählt (Aussehen, das ein Kapitän dieses Rechners schon gefunden hat)
    const fresh = isNew ? { wardrobe: this.sharedLooks(), transmog: { ...(resume?.transmog ?? {}) } } as unknown as GearState : null;
    const gearLook = (look: CharacterLook, tryOn: string[] | null): CharacterLook => {
      if (!isNew && this.save) return this.displayLook(this.save, look, tryOn);
      const extra = withTryOn(fresh ? visibleGear(fresh, []) : [], tryOn ?? []);
      return { ...look, ...clothColors(look, extra, undefined), ...(extra.length ? { extra } : {}) };
    };
    // 4.6G: Studio beginnt in der Hafen-Haltung bei Sonne; Aura und Sturm-Erwachen nutzen die (ausgeliehenen) Effekt-Pools der Welt
    this.stage.setPose('hafen');
    this.stage.setLight('sonne');
    this.stage.gearAura.level = this.settings.data.gearAura;
    this.stage.attachVfx(this.world.lendVfx(this.stage.scene, this.stage.camera));
    const baseAct = isNew ? null : this.world.actionStyle;
    this.stage.armBare = false;
    this.stage.gearBare = isNew;
    this.stage.show(this.assets, gearLook(initial.look, null), styleIdOf(initial.style, initial.blade), baseAct);
    this.stage.preset('ganz');
    this.renderer.setView(this.stage.scene, this.stage.camera);
    this.renderer.setEffectSources(null, this.stage.focus);
    this.state.set('editor');
    const close = () => {
      this.editor?.dispose();
      this.editor = null;
      this.stage?.setAura(null);
      this.stage?.attachVfx(null);
      this.stage?.releaseKit();
      undressEditorStage(this.stage);
      this.world.lendVfx(null, null);
      this.useWorldView();
      this.renderer.resize();
    };
    const s = isNew ? null : this.save;
    // Kleiderschrank: Abbrechen stellt die alte Wahl wieder her
    const wg = fresh ?? s?.gear ?? null;
    const before = { ...(wg?.transmog ?? {}) };
    if (s) for (const id of this.sharedLooks()) unlockLook(s.gear, id);
    const wardrobe: WardrobeHost | undefined = wg ? {
      looks: () => wg.wardrobe ?? [],
      chosen: () => wg.transmog ?? {},
      worn: (cat) => (wg.outfit ? shownPiece({ ...wg, transmog: {} }, cat) : null),
      pick: (cat, id) => { if (setTransmog(wg, cat, id)) audio.play('equip'); },
    } : undefined;
    const gear = !isNew && s ? ((): EditorGearHost => {
      const g = s.gear;
      ensureLoot(g);
      return {
        owned: () => [...g.loot!],
        worn: () => ({ ...g.outfit }),
        equip: (cat, id) => { wearLoot(g, id, cat); audio.play('equip'); this.applyPower(); this.persist(); },
        dyes: () => g.dyes!,
        dye: (id, c) => this.dyeLoot(id, c),
      };
    })() : undefined;
    const buildEditor = (Ctor: EditorModule['CharacterEditor']): CharacterEditor => new Ctor(this.uiRoot, {
      isNew,
      classInfo: !isNew && this.classSave() ? `${classTitle(this.classSave()!)}${classRole(this.classSave()!) ? ` · ${classRole(this.classSave()!)}` : ''}` : undefined,
      anime: true,
      initial,
      gear,
      wardrobe,
      place: this.editorPlace?.label,
      // Block C2: `weapon` = Waffe nur zur Ansicht (Reiter „Waffen“) – dann auch in Unterwäsche sichtbar; sonst die Waffe der Klasse
      onChange: (r, sid, tryOn, weapon) => {
        const st = this.stage;
        if (!st) return;
        st.armBare = !!weapon;
        st.gearBare = isNew || !!tryOn?.length || this.editor?.section === 'schrank';
        st.show(this.assets!, gearLook(r.look, tryOn), sid, weapon ? weapon.act : baseAct);
      },
      onPreview: (k) => this.stage?.preview(k),
      onRotate: (dx, dy) => this.stage?.rotate(dx, dy),
      onZoom: (d) => this.stage?.zoomBy(d),
      onPreset: (p) => this.stage?.preset(p),
      onAura: (c) => this.stage?.setAura(c),
      onSpin: (on) => { if (this.stage) this.stage.autoSpin = on; },
      onPose: (p) => this.stage?.setPose(p),
      onLight: (l) => this.stage?.setLight(l),
      onMood: (id) => this.stage?.char?.setMood(id),
      auraLevel: this.settings.data.gearAura,
      onAuraLevel: (v) => this.settings.update({ gearAura: v }),
      onDone: (r) => {
        close();
        if (fresh) r.transmog = { ...fresh.transmog };
        // 4.7D.1: im Einstieg folgt auf das Aussehen der Klassen-Showcase (Stufe C), erst „Abenteuer starten“ beginnt das Spiel
        if (isNew && this.creation) { this.stage = null; this.openShowcase(newSlot!, r); return; }
        if (isNew) void this.newGame(newSlot!, r);
        else this.applyLook(r);
      },
      onCancel: () => {
        close();
        if (isNew && this.creation) { this.creation.back(); this.stage = null; this.openSideSelect(); return; }
        if (isNew) this.backToRoster();
        else { if (wg) wg.transmog = before; this.leaveEditorPlace(); }
      },
      // Block C2: „Zurück zum Menü“ – die Erschaffung endet ganz (Hauptmenü), im Spiel geht es ins Pausenmenü (Änderungen verworfen)
      onMenu: () => {
        close();
        if (!isNew) { if (wg) wg.transmog = before; this.leaveEditorPlace(); return; }
        if (this.creation) { this.leaveCreationViews(); this.creation = null; this.stage = null; this.useWorldView(); this.renderer.resize(); }
        this.state.set('menu');
        this.menus.showMain();
      },
    });
    // Block C2: Editor-Modul erst jetzt laden (beim ersten Öffnen wenige Millisekunden, die Bühne steht schon); wurde die Ansicht
    // inzwischen verlassen, entsteht kein Editor mehr
    const stageAtOpen = this.stage;
    // 6.0: Achterdeck mit Hafen im Rücken (auf Abruf, Karten einzeln hochgeladen; die Bühne steht schon und blendet um)
    void dressEditorStage(stageAtOpen, !!this.editorPlace?.mirror, (t) => this.renderer.uploadTexture(t), () => this.stage === stageAtOpen && this.state.is('editor'), () => !this.state.is('editor'));
    const mount = (m: EditorModule) => {
      if (this.editor || this.stage !== stageAtOpen || !this.state.is('editor')) return;
      this.editor = buildEditor(m.CharacterEditor);
    };
    if (editorModule) mount(editorModule);
    else loadEditorModule().then(mount, (e: unknown) => { console.warn('Editor konnte nicht geladen werden', e); this.hud.toast('Editor konnte nicht geladen werden'); });
  }

  // ---------- 4.7D.1 / 4.9.7a: Einstieg bei „Neues Spiel“ (Seitenwahl → Aussehen → Klassen-Showcase → Prolog) ----------

  /** „Neues Spiel“: Stufe A, die Seitenwahl Marine gegen Piraten */
  openCreation(slot: number) {
    if (!this.assets) { this.hud.toast('Figuren werden noch geladen …'); return; }
    this.leaveCreationViews();
    this.closeCharacterSelect();
    this.creation = new CreationFlow();
    this.creationSlot = slot;
    // Block C2: das Editor-Modul lädt während der Seitenwahl (erst jetzt, nie vor dem Hauptmenü)
    void loadEditorModule().catch(() => {});
    this.menus.hide();
    this.openSideSelect();
  }

  /** 4.9.7a: Seitenwahl (DOM/SVG, ersetzt den VS-Face-Off); nach der Schwarzblende folgt der Aussehens-Editor */
  private openSideSelect() {
    this.sideSelect?.dispose();
    this.useWorldView();
    this.state.set('editor');
    this.sideSelect = new FactionSelect(this.uiRoot, {
      pick: (side) => {
        const r = this.creation?.pick(side) ?? { ok: false, faction: null, message: '' };
        return { ok: r.ok, message: r.message };
      },
      chosen: () => {
        this.sideSelect?.dispose(); this.sideSelect = null;
        this.openEditor(this.creationSlot, null);
      },
      back: () => {
        this.sideSelect?.dispose(); this.sideSelect = null;
        this.creation = null;
        this.backToRoster();
      },
    });
  }

  /** zurück aus dem Einstieg: in die Charakterwahl, sonst (noch kein Charakter) ins Hauptmenü */
  private backToRoster() {
    this.useWorldView();
    this.renderer.resize();
    if (this.saves.list().some((x) => x.data || x.error)) { this.openCharacterSelect(); return; }
    this.state.set('menu');
    this.menus.showMain();
  }

  // ---------- 4.9.7a: Charakterwahl in der Kathedralen-Krypta ----------

  /** vor dem Spiel (Hauptmenü, Seitenwahl, Charakterwahl, Editor eines neuen Charakters): Menükarten im AAA-Design */
  get preGame(): boolean { return !this.save; }

  /** Spielstände als Zeilen der Charakterwahl */
  private charSlotViews(): CharSlotView[] {
    const none = { name: '', level: 0, faction: '', cls: '', gear: '', rank: '', playTime: '', saved: '' };
    return this.saves.list().map((x): CharSlotView => {
      const d = x.data;
      if (!d) return x.error ? { ...none, slot: x.slot, kind: 'bad', error: x.error } : { ...none, slot: x.slot, kind: 'free' };
      const p = d.player, c = this.classSave(d);
      const base = c ? classBase(c) : 'schwert';
      const line = WEAPON_LINES[base === 'faji' ? 'effekt' : base];
      const weapon = line.names[Math.min(line.names.length - 1, weaponEq(d.gear))] ?? '';
      const armor = ARMOR[armorEq(d.gear)]?.n ?? '';
      return {
        slot: x.slot, kind: 'char', name: p.name, level: p.level, faction: FACTION_LABELS[p.faction], cls: c ? classTitle(c) : 'Ohne Klasse',
        gear: [weapon, armor].filter(Boolean).join(' · '), rank: rankName(p.faction, p.fame), playTime: formatPlayTime(d.meta.playTime),
        crest: c?.slots[0]?.spec ? SPECS[c.slots[0].spec].crest : undefined, navy: p.faction === 'marine',
        saved: formatDate(d.meta.updated), error: x.error,
      };
    });
  }

  /**
   * „Charaktere“: die Krypta mit der Liste der Spielstände. Die Figur des gewählten Platzes steht live in 3D (mit Ausrüstung und Waffe der
   * Klasse); „Welt betreten“ startet den Welt-Ladebildschirm. `sel` = anzuwählender Platz (sonst der zuletzt gespielte).
   */
  openCharacterSelect(sel?: number) {
    if (!this.assets) { this.hud.toast('Figuren werden noch geladen …'); return; }
    this.leaveCreationViews();
    this.sideSelect?.dispose(); this.sideSelect = null;
    this.creation = null;
    this.menus.hide();
    const st = this.crypt ??= new CryptStage();
    st.setPose('hafen');
    this.stage = st;
    this.renderer.setView(st.scene, st.camera);
    this.renderer.setEffectSources(null, st.focus);
    this.state.set('editor');
    const views = this.charSlotViews();
    const chars = views.filter((v) => v.kind === 'char');
    const lastSlot = this.saves.list().filter((x) => x.data).sort((p, q) => (q.data!.meta.updated ?? 0) - (p.data!.meta.updated ?? 0))[0]?.slot;
    const pick = sel ?? lastSlot ?? (views.find((v) => v.kind === 'free') ?? views[0]).slot;
    const legacy = this.saves.findLegacy();
    const free = views.some((v) => v.kind === 'free');
    const note = !free
      ? { text: 'Alle drei Plätze sind belegt. Für einen neuen Charakter zuerst einen Spielstand löschen (vorher exportieren, wenn du ihn behalten willst).' }
      : legacy ? { text: `Ein Spielstand aus Sturmkrone 1.0 wurde gefunden: ${legacy.player.name}, Stufe ${legacy.player.level}.`, action: 'In freien Platz übernehmen' } : null;
    const reopen = (slot?: number) => { this.menus.hide(); this.openCharacterSelect(slot); };
    const covered = (on: boolean) => { if (this.charSelect) this.charSelect.hidden = on; };
    this.charSelect ??= new CharacterSelect(this.uiRoot, {
      select: (slot) => this.showCryptSlot(slot),
      enter: (slot) => { if (this.saves.load(slot).data) void this.continueGame(slot); },
      create: (slot) => this.openCreation(slot),
      back: () => {
        this.closeCharacterSelect();
        this.useWorldView();
        this.renderer.resize();
        this.state.set('menu');
        this.menus.showMain();
      },
      exportSlot: (slot) => {
        const d = this.saves.load(slot).data;
        if (!d) return;
        this.exportSave(d);
      },
      deleteSlot: (slot) => {
        const info = this.saves.load(slot);
        if (!info.data && !info.error) return;
        covered(true);
        this.menus.confirm(
          `${info.data ? `„${info.data.player.name}“ in Platz ${slot}` : `Platz ${slot}`} wirklich löschen?${this.saveSystem.status().db === null ? ' Der letzte Stand bleibt noch in den Sicherungen (Einstellungen → Spielstand), bis neuere ihn ablösen.' : ' Das lässt sich nicht rückgängig machen.'} Tipp: Vorher exportieren.`,
          'Löschen',
          () => { this.saves.delete(slot); reopen(slot); },
          () => reopen(slot),
        );
      },
      importFile: async () => {
        const text = await pickFile('.json,application/json');
        if (text === null) return;
        covered(true);
        this.menus.importText(text, () => reopen());
      },
      legacy: () => {
        const lg = this.saves.findLegacy();
        const fr = this.saves.list().find((x) => !x.data && !x.error);
        if (!lg || !fr) return;
        this.saves.save(fr.slot, lg);
        this.hud.toast(`1.0-Spielstand in Platz ${fr.slot} übernommen.`);
        reopen(fr.slot);
      },
      rotate: (dx, dy) => this.crypt?.rotate(dx, dy),
      zoom: (d) => this.crypt?.zoomBy(d),
    });
    this.charSelect.hidden = false;
    this.charSelect.setSlots(views, chars.length || views.some((v) => v.slot === pick) ? pick : views[0].slot, note);
  }

  /** Figur des Platzes in der Krypta zeigen (freier/unlesbarer Platz: leere Krypta); erfüllt, wenn die Figur steht */
  private async showCryptSlot(slot: number) {
    const st = this.crypt;
    if (!st || !this.assets) return;
    const d = this.saves.load(slot).data;
    if (!d) { st.showFigure(false); return; }
    const act = this.classAction(d);
    const inst = d.progress.instance ?? legacyInstance();
    const look = isPrivate(inst) ? linenLook(this.displayLook(d)) : this.displayLook(d);
    st.armBare = false;
    st.show(this.assets, look, visualStyleOf(act), act);
    st.showFigure(true);
    st.preset('ganz');
    // Kleidung, Haar und Waffe ziehen sich im nächsten Bild an
    await new Promise((r) => setTimeout(r, 120));
  }

  /** Charakterwahl schließen: Oberfläche weg, Krypta ganz freigeben (Figur, Netze, Karten) */
  private closeCharacterSelect() {
    this.charSelect?.dispose(); this.charSelect = null;
    const st = this.crypt;
    if (!st) return;
    if (this.stage === st) this.stage = null;
    st.dispose();
    this.crypt = null;
  }

  /**
   * 4.9.7a: Welt betreten – alles vor dem Spiel abbauen, solange der Welt-Ladebildschirm deckt: Krypta (Figur, Netze, Karten, Schattenkarte),
   * Charakterwahl, Seitenwahl, Einstiegs-Bühnen und Menükarten; danach zeichnet wieder die Welt.
   */
  private leavePreGame() {
    this.sideSelect?.dispose(); this.sideSelect = null;
    // ein noch offener Aussehens-Editor (Prüfpfade, Doppelklick) – samt geliehener Effekt-Pools
    if (this.editor) { this.editor.dispose(); this.editor = null; this.stage?.setAura(null); this.stage?.attachVfx(null); this.stage?.releaseKit(); undressEditorStage(this.stage); }
    this.closeCharacterSelect();
    this.leaveCreationViews();
    this.menus.hide();
    this.stage = null;
    this.useWorldView();
    this.renderer.resize();
  }

  /**
   * Stufe C: Klassen-, Formen- & Ultimate-Showcase. 4.91: läuft in der echten Welt – die eigene Figur mit der echten Kampf-Engine, der
   * Effekt-Schmiede und der 3-Akt-Kino-Regie an Land auf dem Übungsplatz bzw. auf See am Steuer gegen ein Zielschiff mit zwei Begleitern.
   */
  private openShowcase(slot: number, r: EditorResult, preview: CreationFlow | null = null) {
    const flow = preview ?? this.creation;
    if (!flow || !this.assets) return;
    flow.toClasses();
    this.stage = null;
    const cls = (spec: SpecId) => { const e = showcaseOf(spec); return { action: e.style, style: visualStyleOf(e.style) }; };
    const c0 = cls(flow.state.spec);
    this.world.arenaInput = this.input;
    this.input.arenaLook = true;
    this.world.startArena(r.look, c0.style, c0.action, false);
    this.arenaOn = true;
    // 4.9.6c-2: während der Klassenwahl die PBR-Programme der Weltfiguren übersetzen (das Spiel startet danach ohne Wartezeit)
    if (!preview) void this.prewarmHeroPbr();
    this.useWorldView();
    this.renderer.resize();
    this.state.set('editor');
    this.world.onArenaPart = (p, act, chips) => {
      const e = showcaseOf(this.creation?.state.spec ?? flow.state.spec);
      const phase: ArenaPhase = !p ? 'idle' : p.kind === 'ult' ? 'ult' : p.kind === 'legend' ? 'legend' : p.kind === 'attack' ? 'combo' : 'form';
      const form = p && p.kind === 'form' ? e.forms.find((x) => x.nr === p.slot)?.label ?? '' : '';
      this.showcase?.part(phase, p ? arenaLabel(p, form, e.ultimate.label, this.world.arena.sea) : '', act, chips ?? undefined);
    };
    this.showcase = new ClassShowcase(this.uiRoot, {
      initial: flow.state.spec,
      name: r.name,
      onSelect: (spec) => { flow.preview(spec); const c = cls(spec); this.world.setArenaClass(r.look, c.style, c.action); },
      onPlay: (kind, n) => this.world.arenaPlay(kind, n ?? 0),
      onWindow: (rect) => this.world.arenaWindow(rect),
      // 4.93B-1-Overhaul: an Land die echte Spielkamera – Hinweis mit der eigenen Belegung der Lauf-Tasten
      landHint: `Frei laufen wie im Spiel: ${(['up', 'left', 'down', 'right'] as const).map((a) => this.input.keyLabel(this.input.getKeyBindings()[a]?.[0] ?? '')).join('')} · Kamera drehen: rechte Maustaste ziehen · Zoom: Mausrad`,
      // 4.9 / 4.91: Vorschau an Land bzw. auf See (Seegefecht am Steuer gegen ein Zielschiff)
      onSea: (sea) => this.world.setArenaSea(sea),
      // 4.92: Klassenvorschau vom Startbildschirm – kein Spielbeginn, zurück führt zum Hauptmenü
      preview: !!preview,
      onBack: () => {
        this.leaveCreationViews(true);
        if (preview) { flow.back(); this.closeClassPreview(); return; }
        flow.back();
        this.openEditor(slot, r);
      },
      onStart: (spec) => {
        flow.preview(spec);
        const res = flow.start();
        if (!res || preview) return;
        this.leaveCreationViews();
        this.creation = null;
        this.useWorldView();
        this.renderer.resize();
        const out: EditorResult = { ...r, faction: res.faction, style: res.style, blade: res.blade, look: { ...r.look, gloves: res.base === 'faust' ? true : r.look.gloves } };
        void this.newGame(slot, out);
      },
    });
  }

  /** 4.91: die Klassen-Vorschau läuft in der Welt (Game ruft dann `world.update` auch im Zustand `editor`) */
  private arenaOn = false;

  /**
   * 4.92: „Klassenvorschau“ auf dem Startbildschirm – dieselbe interaktive Bühne wie beim neuen Spiel (alle 15 Spezialisierungen, An Land / Auf
   * See, Standardangriff, Form I – X, Geistes-Faji, Level-60- und legendäres Ultimate), aber ohne Spielstand: kein Spiel beginnt, keine Klasse
   * wird festgelegt, nichts wird gespeichert; „Zurück zum Hauptmenü“ führt auf den Startbildschirm.
   */
  openClassPreview() {
    if (!this.assets) { this.hud.toast('Figuren werden noch geladen …'); return; }
    if (this.save || this.creation || this.showcase) return;
    // 6.0: erst öffnen, wenn Kino-Effekte (4.93A-Fix, AssetStreamingPool), Figur, Säbel und ihre Shader bereit sind – sonst zeigte das Fenster anfangs nur Laterne und Riemen ohne Figur
    // und das Bild stand beim allerersten Öffnen bis zu 16 s still (Bart- und Waffen-Programm am Stück übersetzt)
    const look = this.world.playerLook ?? harborStandardLook();
    if (!this.previewPass && (!this.previewReady || !vfxMeshesReady() || heroMissing(look))) {
      if (this.previewWait) return;
      this.previewWait = true;
      const still = this.menus.previewBusy();
      const open = () => {
        this.previewWait = false; this.previewReady = true;
        // nur, wenn das Hauptmenü noch offen ist (der Spieler kann inzwischen etwas anderes gewählt haben)
        if (!still() || !this.state.is('menu')) { assetPool.leaveScope('preview:saebel'); return; }
        this.previewPass = true;
        this.openClassPreview();
        this.previewPass = false;
      };
      void this.preparePreview(look).then(open, open);
      return;
    }
    this.leaveCreationViews();
    this.menus.hide();
    this.classPreviewOn = true;
    this.openShowcase(-1, { name: 'Kapitän', faction: 'pirat', style: 'schwert', blade: 'saebel', look }, new CreationFlow(previewCreation()));
  }

  /** 4.92: Klassenvorschau beenden – zurück auf den Startbildschirm (die Welt kehrt zum Titelbild zurück) */
  private closeClassPreview() {
    this.classPreviewOn = false;
    // 4.93A-Fix: was die Vorschau auf Abruf geladen hat (Bereich 'preview'), gibt der AssetStreamingPool jetzt frei
    assetPool.leaveScope('preview');
    this.useWorldView();
    this.renderer.resize();
    this.state.set('menu');
    this.menus.showMain();
  }

  /** 6.0: Klassenvorschau vorbereitet (einmal je Seite) bzw. gerade in Vorbereitung */
  private previewReady = false;
  private previewWait = false;
  /** zweiter Anlauf nach der Vorbereitung: nicht noch einmal warten (auch nicht, wenn eine Datei dauerhaft fehlt) */
  private previewPass = false;

  /**
   * 6.0: alles, was die Klassenvorschau im ersten Bild zeigt, vorher bereitlegen – dieselbe Regel wie beim Spielstart (`awaitWarm`): Vorwärm-Stufe,
   * Effekt-Netze, Körper und Kleidung, der echte Säbel und ihre Programme, alles gleichzeitig (das Menü läuft währenddessen flüssig weiter).
   */
  private async preparePreview(look: CharacterLook): Promise<void> {
    const warm = (o: Parameters<GameRenderer['warmObjectAsync']>[0]) => this.renderer.warmObjectAsync(o);
    const figure = async () => { await heroMissing(look); await this.world.warmPlayer(warm); };
    const blade = async () => { await streamHeroSabre('preview:saebel'); const b = heroWeaponFor('w_saebel', this.world.weaponLook, 'r'); if (b) await warm(b); };
    await Promise.all([this.warmExtras, this.world.streamVfx(), figure(), blade()]);
  }

  /** 4.92: läuft die Klassenvorschau vom Startbildschirm (Prüfungen) */
  classPreviewOn = false;

  /**
   * Oberflächen und Bühnen des Einstiegs abbauen (die geliehenen Effekt-Pools gehen an die Welt zurück, kein Impact-Filter bleibt stehen);
   * `title` = die Welt kehrt zum Titelbild zurück (Zurück zum Aussehen), sonst beginnt gleich das Spiel.
   */
  private leaveCreationViews(title = false) {
    this.sideSelect?.dispose(); this.sideSelect = null;
    this.showcase?.dispose(); this.showcase = null;
    if (this.arenaOn) { this.arenaOn = false; this.input.arenaLook = false; this.world.onArenaPart = null; this.world.endArena(title); }
    this.world.lendVfx(null, null);
    this.impactOverlay.apply('none', 0, 0, '#fff', 0);
  }

  /** Prüfungen: Lage des Einstiegs */
  get creationView() {
    const A = this.world.arena;
    return {
      step: this.creation?.step ?? null,
      side: !!this.sideSelect, chars: !!this.charSelect, crypt: !!this.crypt, showcase: !!this.showcase,
      preview: this.arenaOn ? { sea: A.sea, part: A.part ? { ...A.part } : null, act: A.act, targets: A.targets.filter((t) => !!t).length, stats: { ...A.stats } } : null,
    };
  }

  private applyLook(r: EditorResult) {
    // 4.7B: die Klasse steht seit Spielbeginn fest – der Editor ändert im Spiel nur das Aussehen
    if (this.save) {
      const s = this.save;
      s.player.look = r.look;
      // in der privaten Einführung trägt man weiter Leinen (bis zum Dank des Bürgermeisters)
      const look = isPrivate(s.progress.instance ?? legacyInstance()) ? linenLook(this.displayLook()) : this.displayLook();
      this.world.updatePlayer(look, this.activeStyle(), this.currentAction());
      this.applyPower();
      this.persistNow();
    }
    this.leaveEditorPlace();
    this.hud.toast('Neuer Look gespeichert.');
  }

  // ---------- Spielablauf ----------

  /** Neues Spiel (nach Seitenwahl, Aussehen und Klasse): Welt-Ladebildschirm, dann der Gewitter-Prolog */
  async newGame(slot: number, r: EditorResult) {
    await this.enterWorld('new', r.name, null, (step) => this.startNewGame(slot, r, step));
  }

  private async startNewGame(slot: number, r: EditorResult, step: (s: WorldLoadStep) => void) {
    await this.awaitWarm(step);
    step('world');
    const data = createSave(r.name, r.faction, GAME_VERSION);
    data.player.style = r.style;
    data.player.blade = r.blade;
    data.player.look = r.look;
    // 6.0: gemeinsamer Kleiderschrank aller Kapitäne dieses Rechners und die Wahl aus dem Editor
    for (const id of this.sharedLooks()) unlockLook(data.gear, id);
    for (const [cat, id] of Object.entries(r.transmog ?? {})) setTransmog(data.gear, cat as GearCat, id);
    // 4.7A: man beginnt als Schiffsjunge ohne Gold und mit bloßen Fäusten – die erste Klinge schmiedet Bodo in der Einführung
    data.player.gold = 0;
    data.player.actionStyle = 'sturmfaust';
    // die erste Faji-Kunst erwacht erst am Kristall des Bürgermeisters (Einführung, Stufe 3)
    data.player.faji = { ...cleanFaji(undefined), equipped: null };
    // 4.7B: feste Klasse aus der Erschaffung (Faustkämpfer, Schwertkämpfer mit Klinge, Faji-Wirker)
    data.player.cls = classOfCreation(r.style, r.blade);
    if (!this.saves.save(slot, data)) this.hud.toast('Speichern nicht möglich – Speicher voll?');
    // 4.9.8c-13: eigenes Schiff als Gold-Master bereitstellen (hinter dem Ladebildschirm; nie ein Alt-Modell als Platzhalter)
    await this.world.readyOwnShip(data.ship.tier, data.ship.evo?.[String(data.ship.tier)]);
    // enterPlay startet den Gewitter-Prolog (Instanz `prolog`); Kapitel 0 beginnt erst in der geteilten Welt
    this.enterPlay(slot, data);
    this.persistNow();
  }

  /** Spielstand fortsetzen („Welt betreten“ in der Charakterwahl, „Weiter“ im Hauptmenü): Welt-Ladebildschirm, dann die fertige Welt */
  async continueGame(slot: number) {
    const info = this.saves.load(slot);
    const data = info.data;
    if (!data) return;
    await this.enterWorld('continue', data.player.name, data.world.boat, async (step) => {
      await this.awaitWarm(step);
      step('world');
      // 4.9.8c-13: eigenes Schiff (bzw. die Prüf-Klasse `?ship=`) als Gold-Master bereitstellen, bevor es in die Welt kommt
      const qi = SHIP_QA.cls ? SHIP_CLASSES.findIndex((c) => c.id === SHIP_QA.cls) : -1;
      const own = qi >= 0 ? qi : data.ship.tier;
      await this.world.readyOwnShip(own, data.ship.evo?.[String(own)]);
      this.enterPlay(slot, data);
      if (info.error) this.hud.toast(info.error, 4);
    });
  }

  /** 4.9.7a: läuft gerade der Welt-Ladebildschirm (Prüfungen, doppelte Klicks) */
  get worldLoadingOn(): boolean { return !!this.worldLoading; }
  private worldLoading: WorldLoadingScreen | null = null;
  /** Prolog meldet „Ladescreen fertig“ (k < 0): der Welt-Ladebildschirm darf ausblenden */
  private prologueLoaded: (() => void) | null = null;

  /**
   * 4.9.7a – Ladebildschirm Stufe 2: deckt ab, baut die Pre-Game-Ansichten ab (Charakterwahl, Bühnen, Menüs), lädt alles für die Welt (zweite
   * Vorwärm-Stufe, Kino-Effekte, Hafen-Umbau 47 MB, Figuren, Spielstand), übersetzt die Programme am Spawn und wartet, bis Inseln, Schatten und
   * Bildzeit ruhig sind – erst dann blendet er weich auf den Steg (bzw. den Prolog) aus. Fortschritt: gewichtete echte Abschnitte.
   */
  private async enterWorld(kind: 'new' | 'continue', name: string | null, boat: { x: number; z: number } | null, body: (step: (s: WorldLoadStep) => void) => Promise<void>) {
    if (this.worldLoading) return;
    const wl = new WorldLoadingScreen(this.uiRoot, {
      kicker: kind === 'new' ? 'Ein neues Abenteuer beginnt' : `Willkommen zurück${name ? `, ${name}` : ''}`,
      destination: kind === 'new' ? 'Ankerglück' : this.placeName(boat),
    });
    this.worldLoading = wl;
    const ph = { step: 'warm' as WorldLoadStep, t: performance.now(), k: 0 };
    const step = (s: WorldLoadStep) => { ph.step = s; ph.t = performance.now(); ph.k = 0; };
    const poll = window.setInterval(() => wl.set(this.worldLoadK(ph), WORLD_LOAD_STEPS[ph.step]), 90);
    let prologue = false;
    try {
      await wl.show();
      // hinter der deckenden Blende: Charakterwahl, Einstieg und Menüs abbauen (die Welt-Ansicht übernimmt)
      this.leavePreGame();
      // 4.9.8a: ab hier Welt-Klang (Insel, Wetter, Kampf) – die häufigsten Aufnahmen laden hinter dem Welt-Ladebildschirm
      this.worldAudio();
      await body(step);
      prologue = kind === 'new' && this.world.prologueRunning;
      if (prologue) {
        step('shaders');
        // der Prolog bereitet seine Bühne selbst vor (Ladescreen der Regie): erst wenn er fertig ist, blendet der Welt-Ladebildschirm aus
        await new Promise<void>((r) => { this.prologueLoaded = r; window.setTimeout(r, 90000); });
        this.prologueLoaded = null;
      } else {
        step('shaders');
        await this.settleWorld((k) => { ph.k = k; });
      }
    } catch (e) {
      console.error(e);
    } finally {
      window.clearInterval(poll);
    }
    step('ready');
    await wl.finish(WORLD_LOAD_STEPS.ready);
    this.worldLoading = null;
  }

  /** gewichteter Fortschritt der Abschnitte (echte Arbeit; innerhalb von Abschnitten ohne eigene Messung läuft er nur asymptotisch weiter) */
  private worldLoadK(ph: { step: WorldLoadStep; t: number; k: number }): number {
    const dt = (performance.now() - ph.t) / 1000, creep = (span: number, tau: number) => span * (1 - Math.exp(-dt / tau));
    switch (ph.step) {
      case 'warm': return creep(0.12, 2.5);
      case 'deferred': return 0.12 + creep(0.08, 1.5);
      case 'harbor': return 0.2 + 0.56 * this.world.harborProgress;
      case 'world': return 0.78 + creep(0.03, 0.6);
      case 'shaders': return 0.81 + 0.18 * (this.prologueLoadK >= 0 ? this.prologueLoadK : ph.k);
      default: return 1;
    }
  }
  private prologueLoadK = -1;

  /** Ort des Spielstands für den Ladebildschirm: Ankerglück, die nächste Insel (bis 1,2 km von der Küste) oder die offene See */
  private placeName(boat: { x: number; z: number } | null): string {
    if (!boat) return 'Ankerglück';
    let best: { name: string } | null = null, bd = 1200;
    for (const d of this.world.islandDefs) {
      const dd = Math.hypot(d.x - boat.x, d.z - boat.z) - d.r;
      if (dd < bd) { bd = dd; best = d; }
    }
    return best ? best.name : 'Die offene See';
  }

  /**
   * Nach `enterPlay` hinter dem Ladebildschirm: Programme der Spawn-Szene parallel übersetzen, dann warten, bis keine Insel mehr baut, die
   * Schatten stehen und 24 Bilder in Folge ruhig waren (höchstens 9 s) – das erste sichtbare Bild ruckelt nicht und nichts ploppt auf.
   */
  private async settleWorld(report: (k: number) => void) {
    report(0.05);
    try { await this.renderer.precompile(this.world.scene, this.world.camera); } catch { /* übersetzt beim ersten Bild */ }
    report(0.4);
    const t0 = performance.now();
    let calm = 0, last = performance.now();
    await new Promise<void>((done) => {
      const step = () => {
        const now = performance.now(), dt = now - last;
        last = now;
        const building = this.world.streamer.counts().building;
        const ok = building === 0 && this.world.shadowsReady && dt < 34;
        calm = ok ? calm + 1 : 0;
        report(Math.min(0.99, 0.4 + 0.6 * Math.min(1, calm / 24) * (building === 0 ? 1 : 0.5)));
        if (calm >= 24 || now - t0 > 9000) { done(); return; }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    report(1);
  }

  private enterPlay(slot: number, data: SaveData) {
    this.stopMmo();
    this.world.abortRaid();
    this.raidPanel.update(null);
    this.raidView = null;
    this.session++;
    this.slot = slot;
    this.save = data;
    this.saves.claim(slot);
    // 4.9.8c-5: Prüf-Schalter `?ship=<klasse>` – diese Sitzung fährt die Klasse; `writeSave` legt die eigene Klasse zurück in den Stand
    this.qaRealTier = null;
    this.adminEvo = null;
    this.adminShipOn = false;
    if (SHIP_QA.cls) {
      const qi = SHIP_CLASSES.findIndex((c) => c.id === SHIP_QA.cls);
      if (qi >= 0 && qi !== data.ship.tier) { this.qaRealTier = data.ship.tier; data.ship.tier = qi; }
    }
    this.world.leaveTitle();
    this.world.setState({ boat: data.world.boat, env: { time: data.world.time, weather: data.world.weather as WeatherId, day: data.world.day ?? 0 } });
    // Lebendiges Meer (Phase 4.3C): Ereignisse, Konvois und Wetterzellen aus dem Spielstand; der Zufall hängt am Spielstand (gleiche Welt nach dem Laden)
    this.world.seedSeaEvents(data.world.seaEvents ?? null, ((data.meta.created % 4294967296) ^ 0x5eaf00d) >>> 0);
    // Mega-Inseln (4.4A): Ruhezeiten geräumter Bezirke und besiegter Kommandanten überdauern das Laden
    this.world.setMegaState(data.world.mega ?? null);
    // Kaiser-Zitadellen (4.5D): besiegte Kaiser ruhen weiter (45 Minuten Spielzeit), Siege bleiben gezählt
    this.world.setKaiserState(data.world.kaiser ?? null);
    // Ökosystem der Mächte (4.5A): Kassen, Verträge, Armadas und Inselbesitz; der Zufall hängt am Spielstand (gleiche Welt nach dem Laden)
    this.world.seedFactionWar(data.world.factionWar ?? null, ((data.meta.created % 4294967296) ^ 0x4a5e5) >>> 0);
    const p = data.player;
    this.world.playerFaction = p.faction;
    ensureGear(data.gear);
    // 4.6G: Endgame-Stücke, die der Stand schon verdient hat (Kaisersiege, Stufe 80+, Aufstieg), still in den Beutel
    this.grantEndgame(0);
    // 4.9.8c-6: Meilenstein-Kosmetik rückwirkend (Stände mit Kaisersiegen aus der Zeit vor 4.9.8c-6)
    this.grantMilestoneCosmetics(0);
    this.buffs = [];
    this.itemCd.clear();
    if (this.assets) this.world.setCharacters(this.assets, this.displayLook(data), this.activeStyle(data), this.overlay);
    data.player.faji = cleanFaji(data.player.faji);
    data.player.cls = cleanClass(data.player.cls, classFromLegacy(data.player));
    data.player.actionStyle = this.classAction(data);
    { const fs = data.player.faji; fs.equipped = classElement(data.player.cls); }
    this.world.setActionStyle(this.currentAction(data));
    data.talents ??= emptyTalents();
    this.applyTalents(data);
    this.syncFajiForm(data);
    this.world.playerFoot?.setAura(data.player.faji.aura as AuraId);
    this.world.setSkills(data.skills, p.level);
    // 4.9.8c-7: ohne Crew-System – ein alter Stand behält `crew`/`crewPools` im Spielstand, sie wirken nicht mehr
    this.world.setShip(data.ship.tier, data.ship.look, data.ship.ammo, data.ship.hull, p.faction, data.ship.sail ?? 1);
    this.quests = new QuestSystem(data.progress, p.faction, {
      completed: (q) => this.onQuestDone(q),
      // 4.7E: der Schwur-Schritt öffnet den Rat der Gesandten, sobald das Gespräch vorbei ist
      advanced: (_q, next) => { if (!this.dialogSession && !this.justDone) this.hud.toast(`Neues Ziel: ${next.text}`, 3.5); if (next.type === 'pledge') this.councilDue = true; },
    }, () => this.teamId());
    // 4.7E: Live-Kriegs-Quests und Team-Treue aus dem Spielstand (Engine, Seesystem, Kampagnen-Kriegsziel)
    this.warQuestDir.state = data.world.warQuests ? cleanWarQuests(data.world.warQuests) : newWarQuestState();
    data.progress.allegiance ??= newAllegiance();
    this.councilDue = false;
    this.applyAllegiance();
    this.refreshDigs();
    {
      // Weltkarte (4.3D): entdeckte Inseln und kartierte Zonen aus dem Spielstand; Ankerglück und Ring 1 sind immer kartiert, besuchte und eroberte Inseln ebenso
      const chart = chartOnLoad(data.world.chart, data.progress);
      this.world.setChart(chart.islands, chart.zones);
    }
    this.occupation.reset();
    this.occupation.sync();
    // 6.0: eingeordnete alte Stände bekommen einen Rückblick und die Geschenke, die ihre übersprungenen Kapitel vergeben hätten
    this.chapterCards.length = 0;
    this.quietChapter = null;
    this.after(() => {
      if (!isPrivate(data.progress.instance ?? legacyInstance())) {
        const late = this.story.loaded(), back = this.story.recap();
        if (back) this.chapterCards.unshift(back);
        if (late.length) this.after(() => this.hud.toast(`Nachgereicht aus der Geschichte: ${late.join(' · ')}`, 7), 1200);
      }
      this.startAutoChapters();
    }, 2500);
    this.applyPower();
    this.syncFleet(true);
    this.world.healPlayer();
    this.showPlayer();
    this.refreshWeaponHud();
    this.menus.hide();
    this.input.flush();
    this.autosaveTimer = 0;
    // Neues Spiel oder Spielstand laden: Figuren und Inseln werden aufgebaut, die ersten Sekunden gehören nicht zur Messung
    this.sceneChanged(10);
    this.state.set('play');
    this.loop.resetClock();
    this.touch.setLayout(SEA_TOUCH);
    // 4.7A: Instanz – Gewitter-Prolog, private Einführung „Ankerglück“ oder geteilte Welt
    this.applyInstance();
    if (!isPrivate(data.progress.instance ?? legacyInstance())) this.hud.hint(this.controlsHint(), 12);
  }

  // ---------- 4.7A: Gewitter-Prolog, private Einführung „Ankerglück“, Übergang in die geteilte Welt ----------

  /** Instanz des Spielstands anwenden (nach jedem Laden) */
  private applyInstance() {
    const s = this.save;
    if (!s) return;
    const inst = (s.progress.instance ??= legacyInstance());
    this.tutorial = null;
    this.introSkipAll = false;
    this.prologueUi.show(false);
    this.world.setGates(worldGates(inst));
    if (inst.mode === 'prolog') this.beginPrologue();
    else if (inst.mode === 'tutorial') this.beginTutorial(false);
  }

  /**
   * 4.7D: die 7-Szenen-Kino-Inszenierung – erst der Pre-Warm-Ladescreen (alles wird vorbereitet), dann Grünmarkt, die Sturmfront, die
   * Vernichtung, der Gegenangriff (spielbar), der Sieben-Farben-Strahl, Schwarzbarts Schwur und das Erwachen am Strand von Ankerglück.
   */
  private beginPrologue() {
    const s = this.save!;
    this.prologueUi.show(true);
    this.prologueUi.skip(false);
    const ui = this.prologueUi;
    // die Schaluppe des Spielstands baut der Ladescreen vor (Erwachen am Strand ohne Ruckler)
    this.world.homeShipSpec = { tier: s.ship.tier, look: s.ship.look };
    this.world.startPrologue(this.displayLook(), {
      // 4.9.7a: solange der Welt-Ladebildschirm deckt, trägt er auch die Vorbereitung des Prologs (k < 0 = fertig → er blendet aus)
      loading: (k) => { ui.loading(k); this.prologueLoadK = k; if (k < 0) this.prologueLoaded?.(); },
      line: (l) => ui.line(l),
      banner: (t, sub) => ui.banner(t, sub),
      goal: (t) => ui.goal(t),
      blackout: (k) => ui.blackout(k),
      letterbox: (k) => ui.letterbox(k),
      eyelids: (k) => ui.eyelids(k),
      blur: (px) => ui.blur(px),
      skip: (on) => ui.skip(on),
      beach: () => this.prologueBeach(),
      finished: (skipped) => this.prologueFinished(skipped),
    }, ((s.meta.created % 4294967296) ^ 0x51a7) >>> 0);
    this.sceneChanged(8);
  }

  /** Szene 7 beginnt: die private Einführung „Ankerglück“ steht schon – die Figur liegt im Sand, die Regie zeigt das Erwachen aus ihren Augen */
  private prologueBeach() {
    const s = this.save;
    if (!s) return;
    const inst = (s.progress.instance ??= legacyInstance());
    if (inst.mode === 'prolog') enterTutorial(inst);
    this.beginTutorial(true, true);
    this.persist();
  }

  /** Der Prolog ist vorbei (Erwachen am Strand) oder übersprungen: die Einführung „Ankerglück“ beginnt bzw. läuft schon */
  private prologueFinished(skipped: boolean) {
    const s = this.save;
    if (!s) return;
    this.prologueUi.show(false);
    if (this.introSkipAll) { this.introSkipAll = false; this.finishIntroSkip(); return; }
    const inst = (s.progress.instance ??= legacyInstance());
    if (inst.mode === 'prolog') {
      // übersprungen, bevor Szene 7 begann: Erwachen am Strand wie gewohnt (mit Story-Karte)
      enterTutorial(inst);
      this.beginTutorial(true);
      this.persist();
      return;
    }
    // natürliches Ende: man steht am Strand, die Steuerung beginnt; Hinnerk winkt am Pier
    this.touch.setLayout(FOOT_TOUCH);
    this.input.flush();
    this.overlay.showBanner('Ankerglück', 'Der Morgen nach dem Sturm – du lebst.');
    const t1 = QUEST_BY_ID.t1;
    if (t1) this.after(() => this.hud.toast(`Hauptauftrag: ${t1.steps[0]?.text ?? t1.title}`, 5), 1800);
    void skipped;
    this.persist();
  }

  /**
   * Private Einführung „Ankerglück“ (Stufe 1 → 3) beginnen bzw. nach dem Laden fortsetzen. `fromPrologue`: Szene 7 der Kino-Inszenierung
   * zeigt das Erwachen – keine Story-Karte, die Regie führt Figur und Kamera noch einige Sekunden.
   */
  private beginTutorial(fresh: boolean, fromPrologue = false) {
    const s = this.save!;
    const inst = (s.progress.instance ??= legacyInstance());
    this.world.setGates(worldGates(inst));
    // Ankerglück am Morgen nach dem Gewitter; die Schaluppe aus dem Spielstand – bis zur Übergabe verstaut (man hat noch kein Schiff)
    if (fresh || !inst.ship) this.world.setState({ boat: { x: HOME_SPAWN.x, z: HOME_SPAWN.z, heading: HOME_SPAWN.heading }, env: { time: fresh ? 8 : s.world.time, weather: fresh ? 'klar' : (s.world.weather as WeatherId), day: s.world.day ?? 0 } });
    this.restoreShip();
    if (!inst.ship) this.world.stowShip(true);
    // nur Leinen am Leib, bis der Bürgermeister ordentliche Seemannskleidung schenkt; was die Brandung nicht genommen hat, ist nichts (kein Gold)
    if (fresh) s.player.gold = 0;
    this.world.updatePlayer(linenLook(this.displayLook()), this.activeStyle(), this.currentAction());
    if (!inst.ship) {
      const p = this.world.shoreSpot(BEACH_START.x, BEACH_START.z);
      this.world.landPlayer(p.x, p.z, BEACH_START.yaw);
      this.touch.setLayout(FOOT_TOUCH);
    }
    const qs = this.quests;
    if (qs && !qs.isActive('t1') && !qs.isDone('t1')) qs.accept('t1');
    this.tutorial = new TutorialFlow(this.tutorialHost());
    if (fromPrologue) return;
    if (fresh) {
      const t1 = QUEST_BY_ID.t1;
      audio.play('bell');
      this.state.set('pause');
      this.menus.showStory('Gestrandet', qs && t1 ? qs.introOf(t1) : '', () => this.resume(), '', 'bucht');
    } else this.hud.toast('Einführung: Ankerglück', 3);
  }

  /** Schiff aus dem Spielstand in die Welt (nach Prolog oder Überspringen) */
  private restoreShip() {
    const data = this.save!;
    this.world.setShip(data.ship.tier, data.ship.look, data.ship.ammo, data.ship.hull, data.player.faction, data.ship.sail ?? 1);
    this.applyPower();
  }

  /** Schaltfläche „Prolog überspringen“: nur den Prolog (Erwachen am Strand) oder Prolog und Einführung (gleich in die offene Welt) */
  private skipIntroClicked(all: boolean) {
    if (!this.save) return;
    if (all) this.introSkipAll = true;
    if (this.world.prologueRunning) this.world.skipPrologue();
    else if (all) { this.introSkipAll = false; this.finishIntroSkip(); }
  }

  /** Prolog und Einführung überspringen (Schnelltest): Endstand der Einführung, dann die geteilte Welt */
  private finishIntroSkip() {
    const s = this.save;
    if (!s) return;
    const inst = (s.progress.instance ??= legacyInstance());
    skipIntro(inst, s.meta.playTime);
    this.prologueUi.show(false);
    if (s.player.level < TUTORIAL_END.level) { s.player.level = TUTORIAL_END.level; s.player.xp = 0; }
    // im Prolog aufgelesene Münzen zählen nicht (am Strand hätte man nichts): genau der Dank des Bürgermeisters
    s.player.gold = TUTORIAL_END.gold;
    // 4.7B Endstand der Einführung: Klassen-Ausrüstung, Geistes-Faji erwacht; Faust-Pfad bzw. Element wählt man im Klassenbaum (N)
    s.progress.flags[TUT_FLAGS.weapon] = true;
    { const c = this.classSave()!; awakenGeist(c); }
    s.player.actionStyle = this.classAction();
    { const fs = this.fajiSave(); if (fs) fs.equipped = classElement(this.classSave()!); }
    s.progress.quests = s.progress.quests.filter((q) => !(TUTORIAL_QUESTS as readonly string[]).includes(q.id));
    for (const q of TUTORIAL_QUESTS) if (!s.progress.done.includes(q)) s.progress.done.push(q);
    // 4.9: alle Einführungs-Momente auf Ankerglück gelten als erlebt (Hinnerk, Bodo, Konrad, Ilse, Gerstenkorn) – keine Lehrtafeln, keine Marker
    for (const f of Object.values(TUT_FLAGS)) s.progress.flags[f] = true;
    retireQuests(s.progress);
    this.tutorial = null;
    this.world.setState({ boat: { x: HOME_SPAWN.x, z: HOME_SPAWN.z, heading: HOME_SPAWN.heading }, env: { time: 9, weather: 'klar' } });
    this.restoreShip();
    this.world.setActionStyle(s.player.actionStyle as ActionStyleId);
    this.world.updatePlayer(this.displayLook(), this.activeStyle(), this.currentAction());
    this.world.setGates(worldGates(inst));
    // 4.9: direkt zum Rat der Gesandten (die alte Startquest bei Ilse gibt es nicht mehr)
    if (!this.quests?.isDone('rat') && !this.teamId()) { this.quests?.accept('rat'); this.quests?.setTracked('rat'); }
    this.world.healPlayer();
    this.refreshWeaponHud();
    this.showPlayer();
    this.touch.setLayout(SEA_TOUCH);
    this.persist();
    this.hud.toast('Prolog und Einführung übersprungen – die Bernsteinsee steht dir offen.', 4);
    this.hud.hint(this.controlsHint(), 10);
  }

  /** Was der Ablauf der Einführung vom Spiel braucht */
  private tutorialHost(): TutorialHost {
    const g = this;
    return {
      step: (id) => g.quests?.step(id) ?? null,
      isDone: (id) => !!g.quests?.isDone(id),
      act: (a) => g.questEvent({ type: 'act', act: a }),
      probe: () => g.world.tutorialProbe(),
      spent: () => { const c = g.classSave(); return c ? classSpent(c) : 0; },
      level: () => g.save?.player.level ?? 1,
      setLevel: (n) => g.tutorialLevel(n),
      giveWeapon: () => g.tutorialWeapon(),
      // 4.7D: Bodo schmiedet mit Funkenflug, Konrads Lehrtafel zur eigenen Klasse, Sternbild sofort offen, Kurogane-Kriegsschiff vor dem Hafen
      forge: (done) => g.world.forgeShow('bodo', TUTORIAL.forgeBlows, TUTORIAL.forgeTime, done),
      coachCombat: () => g.tutorialCombatCoach(),
      openTree: () => g.after(() => { if (g.state.is('play')) g.openTalents(); }, 1400),
      assault: () => g.world.tutorialAssault(TUTORIAL.raidShipLead, TUTORIAL.raidSalvos),
      grantShip: () => g.tutorialShip(),
      coachShip: () => g.prologueUi.coach([...SHIP_COACH]),
      spawnScout: () => g.world.spawnScout(TUTORIAL.scoutLevel),
      scoutLive: (h) => { const e = h as { ship: { alive: boolean; sinking: number } }; return !!g.world.naval?.enemies.includes(h as never) && e.ship.alive && e.ship.sinking <= 0; },
      offerFaji: () => g.tutorialFajiCard(),
      fajiEquipped: () => !!g.classSave()?.awake,
      needsPath: () => { const c = g.classSave(); return !!c && classBase(c) === 'faust' && !classSpec(c); },
      offerPath: () => g.tutorialPathCard(),
      geistUses: () => g.world.playerFoot?.tally.geist ?? 0,
      spawnRaid: (extra) => {
        // der Trupp kommt vom Hafen her (Hafenkapitänin Ilse) und landet ein Stück vor der Figur
        const home = g.world.homeIsland, p = g.world.playerPos;
        const lx = p.x - home.x, lz = p.z - home.z, dx = ANKER_NPC.ilse[0] - lx, dz = ANKER_NPC.ilse[1] - lz, d = Math.hypot(dx, dz) || 1, k = Math.min(14, d) / d;
        return g.world.spawnRaid([...(extra ? TUTORIAL.raidExtra : TUTORIAL.raid)], TUTORIAL.raidLevel, lx + dx * k, lz + dz * k);
      },
      raidLeft: () => g.world.raidLeft(),
      dissolve: () => g.dissolveInstance(),
      shared: () => (g.save?.progress.instance?.mode ?? 'shared') === 'shared',
      flag: (k) => !!g.save?.progress.flags[k],
      setFlag: (k) => { if (g.save) g.save.progress.flags[k] = true; },
      say: (t) => g.hud.toast(t, 4.5),
    };
  }

  /** Einführung: auf Stufe `n` heben (Waffenmeister, Faji-Kristall) – Talentpunkte kommen aus der Stufe */
  private tutorialLevel(n: number) {
    const s = this.save;
    if (!s || s.player.level >= n) return;
    s.player.level = n;
    s.player.xp = 0;
    this.applyPower();
    this.world.healPlayer();
    this.world.faji?.refresh(n, this.activeStyle());
    audio.play('level');
    this.overlay.showBanner(`Stufe ${n}!`, '+1 Talentpunkt (Taste N oder K) · mehr Leben und Angriffskraft');
    this.showPlayer(undefined, n);
    this.persist();
  }

  /** Einführung: Bodo übergibt die Klassen-Ausrüstung (Kampfhandschuhe, die gewählte Klinge bzw. einen Faji-Fokus) */
  private tutorialWeapon() {
    const s = this.save;
    const c = this.classSave();
    if (!s || !c) return;
    this.syncClassStyle();
    audio.play('bell');
    const b = CLASS_BASES[classBase(c)];
    const sp = classSpec(c);
    const what = classBase(c) === 'schwert' && sp ? `${SPECS[sp].label}` : b.gear.replace(/^einen /, '');
    this.overlay.showBanner(classBase(c) === 'faust' ? 'Kampfhandschuhe!' : classBase(c) === 'faji' ? 'Faji-Fokus!' : 'Erste Klinge!', `${what} · von Bodo Hammerschlag – ${b.label}`);
    this.persist();
  }

  /**
   * 4.7D – Lehrtafel des Waffenmeisters: die eigene Kombo der Klasse (4.7C, Namen der Leicht-Kette), Sturm-Schritt, Zielerfassung mit Tab oder
   * Klick und der erste Punkt im Sternbild-Klassenbaum.
   */
  private tutorialCombatCoach() {
    const c = this.classSave();
    const st = ACTION_STYLES[this.classAction()];
    const sp = c ? classSpec(c) : null;
    const label = c ? (sp ? SPECS[sp].label : CLASS_BASES[classBase(c)].label) : st.label;
    // 4.9: Faji-Wirker üben die Element-Salve (Name des Elements im Text)
    this.prologueUi.coach(combatCoach(label, st.light.map((m) => m.label), !st.physical, st.faji ? SALVO_ELEMENT[st.element] ?? '' : ''), 'Waffenmeister Konrad');
    // 4.93-Audio: Konrad spricht die Lehrstunde an
    audio.voiceLine('konrad_training_1');
  }

  /** Einführung (Konrad): Faustkämpfer wählen ihren Pfad – Schnell oder Kräftig, für immer; danach öffnet sich der Klassenbaum */
  private tutorialPathCard() {
    if (!this.state.is('play')) return;
    this.state.set('pause');
    // 4.93-Audio: Konrad stellt die Wahl laut
    audio.voiceLine('konrad_training_2');
    this.menus.showChoice({
      kicker: 'Waffenmeister Konrad', title: 'Dein Weg der Faust',
      text: '„Zwei Wege hat die Faust, Junge: der Blitz oder der Berg. Wähl mit Bedacht – zurück gibt es keinen.“',
      choices: SPECS_OF.faust.map((id) => ({ id, label: SPECS[id].label, sub: SPECS[id].desc, tag: SPECS[id].role, color: SPECS[id].color, button: 'Für immer wählen' })),
    }, (id) => {
      const e = this.classPick(id as SpecId);
      if (e) { this.hud.toast(e, 3); this.resume(); return; }
      this.resume();
      this.after(() => this.openTalents(), 600);
    });
  }

  /** Einführung: Ilse übergibt die ranzige Schaluppe (am Steg festgemacht) */
  private tutorialShip() {
    const s = this.save;
    if (!s) return;
    const inst = (s.progress.instance ??= legacyInstance());
    inst.ship = true;
    if (!this.world.stowShip(false)) this.hud.toast('Die Schaluppe liegt vor dem Steg – geh über die Gangway an Bord.', 4);
    this.overlay.showBanner('Die ranzige Schaluppe', 'Dein erstes Schiff liegt am Steg von Ankerglück');
    this.persist();
  }

  /**
   * Einführung (Gerstenkorn, Stufe 3): der Faji-Kristall. Faji-Wirker ohne Element wählen es hier (für immer, samt Priester); alle Klassen
   * erwecken ihre Geistes-Faji (Q/R/T/G) und setzen sie gleich gegen den Kurogane-Stoßtrupp ein.
   */
  private tutorialFajiCard() {
    const c = this.classSave();
    if (!c || !this.state.is('play')) return;
    if (classBase(c) === 'faji' && !classSpec(c)) {
      this.state.set('pause');
      this.menus.showChoice({
        kicker: 'Bürgermeister Gerstenkorn', title: 'Der Faji-Kristall erwacht',
        text: '„Nimm ihn – schnell! Der Kristall antwortet nur einmal. Wähle dein Element – es bleibt für immer deins – und wirf die Kurogane aus meinem Hafen!“',
        choices: SPECS_OF.faji.map((id) => ({ id, label: SPECS[id].label, sub: SPECS[id].desc, tag: SPECS[id].role, color: SPECS[id].color, button: 'Für immer erwecken' })),
      }, (id) => this.tutorialCrystal(id as SpecId));
      return;
    }
    this.tutorialCrystal(null);
  }

  private tutorialCrystal(spec: SpecId | null) {
    const c = this.classSave();
    if (!c) { this.resume(); return; }
    if (spec) { const e = this.classPick(spec, true); if (e) this.hud.toast(e, 3); }
    awakenGeist(c);
    this.classChanged();
    audio.play('cutin');
    const k = this.classView()?.keys.geist ?? ['Q', 'R', 'T', 'G'];
    this.overlay.showBanner('Geistes-Faji erwacht!', `${k[0]} Willens-Entfesselung · ${k[1]} Lebensstrom · ${k[2]} Erwachter Wille · ${k[3]} Königsdruck`);
    if (!this.state.is('play')) this.resume();
    this.questEvent({ type: 'act', act: 'faji' });
    this.persist();
  }

  /** Dank des Bürgermeisters: die private Instanz löst sich in die geteilte Welt auf (andere Kapitäne sichtbar, Kampagne und Gruppen offen) */
  private dissolveInstance() {
    const s = this.save;
    if (!s) return;
    const inst = (s.progress.instance ??= legacyInstance());
    if (inst.mode === 'shared') return;
    dissolve(inst, s.meta.playTime);
    this.tutorial = null;
    // das Kurogane-Kriegsschiff des Überfalls dreht ab
    this.world.endAssault();
    this.world.setGates(worldGates(inst));
    // ordentliche Seemannskleidung: das Aussehen aus dem Editor (samt angelegter Ausrüstung)
    this.world.updatePlayer(this.displayLook(), this.activeStyle(), this.currentAction());
    // 4.9: nach der Einführung steht der Rat der Gesandten an (startet sonst schon mit dem Ende von t5)
    if (!this.quests?.isDone('rat') && !this.quests?.isActive('rat') && !this.teamId()) this.quests?.accept('rat');
    audio.play('horn');
    this.overlay.showBanner('Die Welt öffnet sich', 'Andere Kapitäne sind jetzt in Ankerglück, im Hafen und auf See unterwegs');
    const rat = QUEST_BY_ID.rat;
    if (rat && this.quests?.isActive('rat')) this.after(() => this.hud.toast(`Neuer Hauptauftrag: ${rat.title}`, 4), 3400);
    this.persist();
  }

  pause() {
    if (!this.state.is('play')) return;
    // 4.9.8a: Welt-Schleifen und Raumklang klickfrei abgesenkt (Musik und Oberfläche bleiben)
    this.audioPaused = true;
    this.state.set('pause');
    this.persist();
    this.menus.showPause();
  }

  resume() {
    if (!this.state.is('pause')) return;
    this.harborFid = null;
    this.menus.hide();
    this.input.flush();
    this.sceneChanged(4);
    this.state.set('play');
    this.loop.resetClock();
  }

  // ---------- 4.8A: MMO-Schicht (Mitspieler, Gruppen, Chat, Rechtsklick-Menü) ----------

  /** Kennung dieses Tabs im Shard (bleibt beim Neuladen gleich) */
  private mmoTabId(): string { return mmoTabId(); }

  /**
   * 4.8A: Chat und Gruppenfenster nach Bedienart legen – zu Fuß am Fuß der linken Mitte (über der Kampfleiste), auf See am PC ruhig unten links
   * (seit 4.9.7b-Polish ohne Steuerkompass; die Schiffstafel nimmt die linke Spalte oben ein) und das Gruppenfenster kompakt; am Handy bleibt
   * der Chat ein Knopf in der linken Mitte.
   */
  private dockSocial(m: SeaMode) {
    const sea = m === 'sail' && !document.documentElement.classList.contains('touch');
    this.chatUi.dock(sea ? this.hud.regions.bl : this.hud.regions.ml);
    // 4.8B: Beutewürfel am PC rechts unter Karte und Auftrag, am Handy unter der oberen Mitte (rechtsbündig neben dem Gruppenfenster)
    this.lootUi.dock(document.documentElement.classList.contains('touch') ? this.hud.regions.tc : this.hud.regions.tr);
    // die Touch-Belegung wechselt mit der Bedienart: das ausgeklappte Fenster neu über die Knöpfe legen (nach dem Neuaufbau der Knöpfe)
    requestAnimationFrame(() => this.chatUi.refit());
    this.partyUi.el.classList.toggle('compact', m === 'sail');
    // 6.0: am Steuer füllt die Schiffstafel samt Flotte die linke Spalte – die Gruppe steht dann rechts unter Karte und Auftrag
    const partyZone = m === 'sail' ? this.hud.regions.tr : this.hud.regions.ml;
    if (this.partyUi.el.parentElement !== partyZone) partyZone.append(this.partyUi.el);
  }

  /** Lebt die MMO-Schicht? (Prüfungen) */
  get mmoClient(): MmoClient | null { return this.mmo; }

  /** Geteilte Welt betreten: Transport (lokaler Shard oder Server) und Client starten, Mitspieler in die Seewelt */
  private startMmo() {
    if (this.mmo || !this.save) return;
    const id = this.mmoTabId();
    const war = () => this.world.war;
    const nation = (t: string) => (t && FACTIONS[t as FactionId] ? FACTIONS[t as FactionId].name : 'Ungebunden');
    // 4.8.1: `?server=wss://…` in der Adresse (gemerkt) vor `VITE_MMO_SERVER_URL`; ohne Adresse der lokale Shard
    const url = serverChoice().url;
    this.diploT = 0; this.diploKey = ''; this.diploCheck = 0;
    this.mmoTransport = createMmoTransport(url, {
      id,
      diplomacy: { stance: (a, b) => war()?.partyStance(a || null, b || null) ?? (a && a === b ? 'gleich' : 'neutral') },
      zones: { safeAt: (x, z) => safeZoneAt(safeZones(), x, z)?.name ?? '' },
      nationName: nation,
      botWorld: this.world.mmoBotWorld(),
      seed: ((this.save.meta.created % 4294967296) ^ 0x6d6d6f) >>> 0,
    });
    const mmo = new MmoClient(this.mmoTransport, id, () => this.mmoProfile(), (out) => this.mmoState(out), {
      onChat: (l) => this.chatUi.add(l),
      onNotice: (text, tone) => { if (tone !== 'info') this.hud.toast(text, 3.5); },
      onParty: (p, prev) => this.onPartyChanged(p, prev),
      onInvite: (inv) => this.showInvite(inv),
      onWarn: (w) => this.showPartyWarn(w),
      onInspect: (info) => this.showInspect(info),
      onHeal: (name, frac) => this.partyHealed(name, frac),
      onHorn: (name, heal, will) => this.partyHorn(name, heal, will),
      onShare: (_from, name, what, ref, amount) => this.partyShare(name, what, ref, amount),
      onHit: (from, name, dmg, land) => this.pvpHit(from, name, dmg, land),
      onLootShare: (m) => this.lootShared(m.name, m.gold, m.rep, m.power, m.n),
      onLootGet: (m) => this.grantNetItem(m.item, m.how, m.name),
      onRolls: () => { this.lootUi.sync(this.mmo?.rolls ?? []); this.hud.relayout(); },
      onRide: (ok, _ship, text) => this.rideAnswer(ok, text),
      onRideRequest: () => this.requestRide(),
      onUnrideRequest: () => this.endRideNow(),
      // 4.9: geteilte Gegner und Kampf-Übertragung (die Seewelt führt sie, `world/sharedEntities.ts`)
      onEntClaimed: (key, id, owner) => this.world.sharedEnts?.claimed(key, id, owner),
      onEntDenied: (key, wait) => this.world.sharedEnts?.denied(key, wait),
      onEntHit: (id, from, dmg, ammo, zone, pen, foe) => this.world.sharedEnts?.netHit(id, from, dmg, ammo, zone, pen, foe),
      onEntKill: (k) => this.world.sharedEnts?.killed(k),
      onEntOwn: (e) => this.world.sharedEnts?.owned(e),
      onEntGone: (id) => this.world.sharedEnts?.gone(id),
      onEntHitMe: (id, name, dmg, pen) => this.world.sharedEnts?.hitMe(id, name, dmg, pen),
      onAct: (from, a) => this.world.sharedEnts?.remoteAct(from, a),
      // 4.9.8c-3: Lecks, Flickbretter und Bilge der Mitspieler-Schiffe (≤ 4 Hz)
      onShipDamage: (from, d) => this.world.applyPeerDamage(from, d),
    });
    this.mmo = mmo;
    mmo.start();
    this.world.attachMmo(mmo);
    this.world.mmoStance = (team) => war()?.partyStance(this.teamId(), team || null) ?? 'neutral';
    this.world.onPartyHeal = (x, z, r, k) => this.healPartyAround(x, z, r, k);
    this.world.onPeerHit = (pid, dmg, land) => this.mmo?.hit(pid, dmg, land);
    this.world.onRideEnd = () => this.endRideNow();
    this.world.onEntHitMe = (name, dmg, pen) => this.sharedHitMe(name, dmg, pen);
    this.world.onSharedKill = (k, owner) => this.sharedKill(k, owner);
    this.mmoKey.level = -1;
    this.dockSocial(this.world.mode);
    this.chatUi.setVisible(true);
  }

  /** Geteilte Welt verlassen (Hauptmenü, anderer Spielstand, private Instanz) */
  private stopMmo() {
    if (!this.mmo) return;
    this.world.detachMmo();
    this.mmo.stop();
    this.mmo = null;
    this.mmoTransport = null;
    this.world.mmoStance = null;
    this.world.onPartyHeal = null; this.world.onPeerHit = null; this.world.onRideEnd = null;
    this.chatUi.close();
    this.chatUi.setVisible(false);
    this.partyUi.update(0, MMO.partyMax, [], '');
    this.promptUi.showInvite(null);
    this.promptUi.showWarn(null);
    this.playerMenuUi.close();
    this.inspectUi.hide();
    this.pendingRide = null;
    this.lootUi.sync([]);
  }

  /** Je Logikschritt: MMO starten/stoppen, Client und Anzeigen führen */
  private mmoTick(dt: number) {
    const shared = !!this.save && this.world.worldGates.presence && !this.world.prologueRunning;
    const live = this.state.is('play', 'pause');
    if (!this.mmo) { if (shared && this.state.is('play')) this.startMmo(); return; }
    if (!shared) { this.stopMmo(); return; }
    if (!live) return;
    this.mmo.update(dt);
    this.lootUi.tick(this.mmo.time());
    this.reportDiplomacy(dt);
    this.mmoUiT -= dt;
    if (this.mmoUiT > 0) return;
    this.mmoUiT = 0.125;
    // Steckbrief geändert (Stufe, Team, Klasse, Schiff, Ausrüstung)? Dann neu an den Shard
    const sv = this.save!;
    const c = this.classSave();
    const k = this.mmoKey;
    const team = this.teamId() ?? '', spec = (c && classSpec(c)) ?? '', gear = WEAPONS[weaponEq(sv.gear)]?.tier ?? 1;
    // 4.8B: auch Aussehen, Ausrüstung und Klassen-Waffe (jede Änderung an der Spielfigur zählt `lookVersion` hoch)
    const lookV = this.world.lookVersion;
    // 4.9.8c-6: auch die Endgame-Kosmetik des Flaggschiffs (Galionsfigur, Gold-Fassung, Effekt)
    const cos = cosmeticKey(sv.ship.look);
    if (k.level !== sv.player.level || k.team !== team || k.spec !== spec || k.ship !== sv.ship.tier || k.gear !== gear || k.name !== sv.player.name || k.look !== lookV || k.cos !== cos) {
      const first = k.level < 0;
      k.level = sv.player.level; k.team = team; k.spec = spec; k.ship = sv.ship.tier; k.gear = gear; k.name = sv.player.name; k.look = lookV; k.cos = cos;
      if (!first) this.mmo.pushProfile();
    }
    this.refreshPartyUi();
    const inv = this.mmo.invite;
    if (inv) this.promptUi.tickInvite((inv.until - performance.now() / 1000) / Math.max(1, inv.total));
    const w = this.mmo.warn;
    if (w) this.promptUi.showWarn(this.warnText(w), w.until - performance.now() / 1000, w.fight);
  }

  /**
   * 4.8.1: Am Relay-Server gibt es keine Welt-KI – jeder Client meldet die Haltung der fünf Mächte aus seiner `FactionWarEngine`, der Server
   * nimmt die des am längsten verbundenen Kapitäns (wie der älteste Tab im lokalen Shard). Bei Änderung sofort, sonst alle 10 s.
   */
  private reportDiplomacy(dt: number) {
    if (this.mmoTransport?.kind !== 'websocket' || this.mmoTransport.status !== 'online') return;
    const war = this.world.war;
    if (!war) return;
    // nur einmal je Sekunde nachsehen (keine Listen je Logikschritt); Bericht bei Änderung oder spätestens nach 10 s
    this.diploT -= dt;
    this.diploCheck -= dt;
    if (this.diploCheck > 0) return;
    this.diploCheck = 1;
    const pairs: DiploPair[] = [];
    for (let i = 0; i < TEAM_IDS.length; i++) for (let j = i + 1; j < TEAM_IDS.length; j++) pairs.push({ a: TEAM_IDS[i], b: TEAM_IDS[j], s: war.stateOf(TEAM_IDS[i], TEAM_IDS[j]) });
    const key = pairs.map((p) => p.s[0] + p.s[1]).join('');
    if (key === this.diploKey && this.diploT > 0) return;
    this.diploKey = key; this.diploT = 10;
    this.mmoTransport.send({ k: 'diplo', pairs });
  }

  /** Steckbrief des eigenen Kapitäns für den Shard */
  private mmoProfile(): PlayerProfile {
    const s = this.save!;
    const p = s.player;
    const c = this.classSave();
    const sp = c ? classSpec(c) : null;
    const prof = newProfile();
    prof.name = p.name;
    prof.level = p.level;
    prof.base = c ? classBase(c) : '';
    prof.spec = sp ?? '';
    prof.role = c ? classRole(c) : '';
    prof.classLabel = c ? classTitle(c) : '';
    prof.team = this.teamId() ?? '';
    prof.gearTier = Math.max(1, Math.min(5, WEAPONS[weaponEq(s.gear)]?.tier ?? 1));
    prof.shipTier = s.ship.tier;
    prof.shipName = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, s.ship.tier))].n;
    // 4.9.8c-1: Ausbaustufen des Flaggschiffs, damit Mitspieler das Schiff so sehen, wie es ist (bisher KI-Stufe 1)
    const evo = s.ship.evo?.[String(s.ship.tier)];
    if (evo) { prof.hullEvo = evo.hullTier; prof.sailEvo = evo.sailTier; prof.cannonEvo = evo.cannonTier; }
    prof.gender = p.look.gender === 'female' ? 'w' : 'm';
    let h = 2166136261;
    for (let i = 0; i < p.name.length; i++) h = Math.imul(h ^ p.name.charCodeAt(i), 16777619);
    prof.look = (h >>> 0) % 100000;
    prof.app = this.mmoAppearance();
    // 4.9.8c-6: Endgame-Kosmetik des Flaggschiffs (der Spielstand führt nur Besessenes, `cleanCosmetics`)
    const cl = s.ship.look;
    prof.figureheadId = cl.fig ?? '';
    prof.figureheadGold = !!cl.fig && cl.figGold === true;
    prof.shipEffectId = cl.fx ?? '';
    return prof;
  }

  /** 4.8B: eigenes Aussehen für Mitspieler – Figur, sichtbare Ausrüstung samt Farben und Klassen-Waffe */
  private mmoAppearance(): AppearanceNet {
    const look = this.displayLook() as unknown as Record<string, unknown>;
    const rec: Record<string, string | number | boolean> = {};
    for (const key of [...APP_ENUM_KEYS, ...APP_COLOR_KEYS, ...APP_BOOL_KEYS, 'height']) {
      const v = look[key];
      if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') rec[key] = v;
    }
    const extra = Array.isArray(look.extra) ? (look.extra as string[]).slice(0, 16) : [];
    const dyeSrc = (look.dye ?? {}) as Record<string, [string, string]>;
    const dye: [string, string, string][] = Object.entries(dyeSrc).slice(0, 16).map(([id, [a, b]]) => [id, a, b]);
    const wl = this.world.weaponLook;
    return { look: rec, extra, dye, style: this.activeStyle(), blade: wl.blade, glow: !!wl.glow, act: this.world.actionStyle };
  }

  // ---------- 4.8B: Gruppen-Beute (Würfel „Bedarf / Gier / Passen“) ----------

  /** Ist eine Gruppe mit Mitstreitern da, über die Beute verteilt wird? */
  private groupLootLive(): boolean {
    return !!this.mmo && this.mmo.partySize >= 2 && this.mmoTransport?.status === 'online';
  }

  /**
   * Fund in der Gruppe: Gold geht geteilt an alle im Einsatzgebiet, Stücke werden hier schon bestimmt (Name im Würfel-Fenster und im Chat)
   * und an den Shard geschickt – gewöhnliche wandern reihum, ab Selten wird gewürfelt. false = keine Gruppe (alles bleibt beim Finder).
   */
  private partyLoot(d: LootDrop): boolean {
    const m = this.mmo;
    if (!m || !this.save || !this.groupLootLive()) return false;
    if (d.kind === 'gold') { m.loot(Math.max(1, Math.round(d.value)), 0, '', []); return true; }
    const item = this.lootItemFor(d);
    if (!item) { m.loot(Math.max(1, Math.round(d.value)), 0, '', []); return true; }
    m.loot(0, 0, '', [item]);
    if (rollsFor(item.grade)) {
      const r = RARITY[d.rarity];
      this.overlay.lootCard(`${r.mark} Gruppen-Fund: [${item.name}]`, 'Würfeln: Bedarf · Gier · Passen (30 s)', r.col, RARITIES.indexOf(d.rarity));
    }
    return true;
  }

  /** Beutestück fürs Netz bestimmen (Ausrüstung, Talisman oder Gut in der Seltenheit der Säule) */
  private lootItemFor(d: LootDrop): LootItemNet | null {
    const s = this.save!;
    const uid = `${this.mmoTabId()}-${++this.lootSeq}`.slice(0, 48);
    const tierOfR = RARITIES.indexOf(d.rarity) + 1;
    if (d.kind === 'trinket') {
      const t = rollTrinket(d.rarity, 0, [], true);
      if (!t) return null;
      const grade = gradeOf(t.rarity, 'trinket'), aff = affinityOf(t.bonus, '');
      return { uid, ref: t.id, kind: 'trinket', grade, name: t.n, cat: 'Talisman', aff, ship: aff === 'schiff' ? shipNeedOf(grade) : 0, value: Math.round(d.value), tier: tierOfR };
    }
    if (d.kind === 'gear') {
      const g = rollLootGear(d.rarity, s.player.level, [], Math.random, tierOfRank(this.playerRank));
      // 4.9: gibt es für die eigene Stufe keine Ausrüstung dieser Seltenheit, wird es ein Talisman derselben Seltenheit (der Fund bleibt
      // ein Fund – sonst wurde aus einem blauen Gruppen-Fund still Gold, und das Würfel-Fenster blieb aus)
      if (!g) return this.lootItemFor({ ...d, kind: 'trinket' });
      const cat = catOf(g), grade = gradeOf(g.rarity ?? d.rarity, 'gear'), aff = affinityOf(g.bonus ?? {}, cat);
      return { uid, ref: g.id, kind: 'gear', grade, name: g.n, cat: CAT_LABEL[cat], aff, ship: aff === 'schiff' ? shipNeedOf(grade) : 0, value: Math.round(d.value), tier: g.tier ?? tierOfR };
    }
    const pool = d.rarity !== 'gewoehnlich' ? CONSUMABLES.filter((c) => c.rarity === d.rarity) : [];
    const def = pool.length ? pool[Math.floor(Math.random() * pool.length)] : CONSUMABLE_BY_ID.proviant;
    return { uid, ref: def.id, kind: 'consumable', grade: gradeOf(def.rarity ?? d.rarity, 'consumable'), name: def.n, cat: 'Proviant', aff: 'alle', ship: 0, value: Math.round(d.value), tier: tierOfR };
  }

  /** Eigener Anteil an Gold und Ruf eines Gruppen-Funds */
  private lootShared(from: string, gold: number, rep: number, power: string, n: number) {
    const s = this.save;
    if (!s) return;
    const g = Math.round(gold * this.goldMult(true));
    if (g > 0) {
      s.player.gold += g;
      const pp = this.world.playerPos, h = this.world.ground.height(pp.x, pp.z);
      this.overlay.number(new Vector3(pp.x, (Number.isFinite(h) ? h : 0) + 2.4, pp.z), `+${g} Gold${n > 1 ? ` (÷${n})` : ''}`, 'gold');
    }
    if (rep && power && FACTIONS[power as FactionId]) this.shiftStanding(power as FactionId, rep);
    if (n > 1 && g > 0) this.hud.toast(`Gruppen-Beute von ${from}: +${g} Gold (geteilt durch ${n})`, 2.2);
  }

  /** Stück aus der Gruppen-Beute ins Inventar (wer es schon hat, bekommt den Goldwert) */
  private grantNetItem(it: LootItemNet, how: 'reihum' | 'wurf' | 'allein' | 'verzicht', from: string) {
    const s = this.save;
    if (!s) return;
    let ok = false;
    if (it.kind === 'gear') {
      const d = EQUIP_BY_ID[it.ref];
      if (d?.set) { ensureLoot(s.gear); ok = grantLoot(s.gear, d); if (ok) { this.world.updatePlayer(this.displayLook(), this.activeStyle()); this.applyPower(); } }
    } else if (it.kind === 'trinket') {
      const t = TRINKET_BY_ID[it.ref];
      ok = !!t && this.dropTrinket(t.rarity, 0, t.id, true);
    } else {
      const def = CONSUMABLE_BY_ID[it.ref];
      ok = !!def && addItem(s.gear, def.id, 1, this.bagMax(def)) > 0;
    }
    const why = how === 'wurf' ? 'gewonnen' : how === 'reihum' ? `reihum von ${from}` : how === 'verzicht' ? 'alle haben gepasst' : 'gefunden';
    if (!ok) {
      const g = Math.round(it.value * this.goldMult(true));
      s.player.gold += g;
      this.hud.toast(`[${it.name}] (${why}) – schon im Besitz: +${g} Gold`, 3);
    } else if (rollsFor(it.grade)) {
      audio.play(gradeRank(it.grade) >= gradeRank('gold') ? 'fanfareLegend' : gradeRank(it.grade) >= gradeRank('violett') ? 'fanfareEpic' : 'fanfareRare');
      this.after(() => this.overlay.showBanner(`[${it.name}]`, `${GRADE_LABEL[it.grade]} · ${it.cat} · ${why}`), 400);
    } else this.hud.toast(`Beute: [${it.name}] (${why})`, 2.2);
    this.persist();
    this.inventoryUi?.refresh();
  }

  /** Würfel-Karte: Zeichen, Platz und Werte-Vergleich zum angelegten Stück */
  private describeLoot(it: LootItemNet): RollCardInfo {
    const s = this.save;
    const col = getComputedStyle(document.documentElement).getPropertyValue(`--grade-${it.grade}`).trim() || '#3a8fe0';
    const out: RollCardInfo = { glyph: '', cat: it.cat, lines: [], owned: false };
    const LBL: Record<string, string> = { hp: 'Leben', armor: 'Rüstung', atk: 'Angriff', crit: 'Krit', faji: 'Faji', reduce: 'Minderung', gold: 'Gold', cannon: 'Kanonen', speed: 'Tempo' };
    const fmt = (v: number) => (v === 0 ? '–' : Math.abs(v) < 1 ? `${Math.round(v * 100)} %` : String(Math.round(v)));
    const compare = (next: Record<string, number | undefined>, cur: Record<string, number | undefined>) => {
      for (const key of Object.keys(LBL)) {
        const a = cur[key] ?? 0, b = next[key] ?? 0;
        if (!a && !b) continue;
        out.lines.push({ label: LBL[key], cur: fmt(a), next: fmt(b), better: b > a ? true : b < a ? false : null });
      }
    };
    if (it.kind === 'gear') {
      const d = EQUIP_BY_ID[it.ref];
      const cat = d ? catOf(d) : null;
      const GLYPH: Record<string, GlyphKind> = { head: 'helm', shoulder: 'shoulder', chest: 'chest', cloak: 'cloak', hands: 'glove', legs: 'greave', feet: 'boot', mainhand: 'sword', offhand: 'dagger' };
      out.glyph = (d && itemArt(`set:${d.id}`)) || glyphSvg(cat ? GLYPH[cat] ?? 'chest' : 'chest', col);
      if (d && s) {
        const cur = lootDef(s.gear.outfit?.[cat!]);
        compare((d.bonus ?? {}) as Record<string, number>, ((cur?.bonus) ?? {}) as Record<string, number>);
        out.owned = !!s.gear.loot?.includes(d.id);
      }
    } else if (it.kind === 'trinket') {
      out.glyph = itemArt(`trinket:${it.ref}`) || glyphSvg('amulet', col);
      const t = TRINKET_BY_ID[it.ref];
      if (t && s) {
        const cur = s.gear.trinket ? TRINKET_BY_ID[s.gear.trinket] : null;
        compare(t.bonus as Record<string, number>, (cur?.bonus ?? {}) as Record<string, number>);
        out.owned = s.gear.trinkets.includes(t.id);
      }
    } else out.glyph = itemArt(`item:${it.ref}`) || glyphSvg('flask', col);
    return out;
  }

  /**
   * 4.8B: Anwesende Gruppenmitglieder (einschließlich dir) im Einsatzgebiet – an Land 250 m, auf See 1 200 m. Grundlage der Skalierung von
   * Kaisern und Weltbossen (1 … 5).
   */
  partyPresent(): number {
    const m = this.mmo;
    if (!m || m.partySize < 2) return 1;
    const pp = this.world.playerPos, sea = this.world.mode === 'sail';
    const r = sea ? MMO.lootSea : MMO.lootLand;
    let n = 1;
    for (const v of m.vitals.values()) {
      if (v.id === m.id || (v.dom === 'sea') !== sea) continue;
      if (Math.hypot(v.x - pp.x, v.z - pp.z) <= r) n++;
    }
    return Math.min(MMO.partyMax, n);
  }

  /** 4.8B: Bonus-Beute einer Gruppe nach einem Kaiser- oder Weltboss-Sieg (Würfel-Sitzungen; Solo gibt es keine) */
  private groupBonusLoot(label: string) {
    const n = this.partyPresent();
    const list = groupBonusRarities(n, Math.random);
    if (!list.length || !this.save) return;
    const lvl = this.save.player.level;
    for (const r of list) this.onLootPickup({ rarity: r, kind: Math.random() < 0.75 ? 'gear' : 'trinket', value: 240 + lvl * 22 });
    this.after(() => this.hud.toast(`Gruppen-Bonus (${n} Kapitäne): ${list.length} zusätzliche Beute von ${label} – es wird gewürfelt!`, 3.5), 1600);
  }

  /** Eigener Zustand für den Shard (15 Hz) */
  private mmoState(out: PlayerState): PlayerState {
    this.world.mmoPose(out);
    const f = this.world.playerFoot;
    out.hp = f ? f.hp : 1; out.mhp = f ? Math.max(1, f.maxHp) : 1;
    out.will = this.world.playerFoot?.fighter.will ?? 0; out.mwill = 100;
    out.zone = this.world.mmoZone(out.x, out.z, out.dom === 'sea');
    // 4.92: Bereich der Welt – in einer gemeinsamen Belagerung die Kennung der Raid-Instanz, sonst die offene Welt
    out.sc = this.world.netScope;
    return out;
  }

  // ---------- Gruppe ----------

  private onPartyChanged(p: PartyView | null, prev: PartyView | null) {
    const mmo = this.mmo;
    if (!mmo) return;
    if (p && !prev) { this.hud.toast(`Gruppe gebildet (${p.members.length}/${MMO.partyMax}) – /p schreibt an die Gruppe.`, 3.5); audio.play('coin', 0.5); }
    if (!p && prev) { this.hud.toast('Du bist nicht mehr in einer Gruppe.', 3); if (this.world.riding) this.endRideNow(); }
    // Live-Kriegs-Einsätze: die Gruppe zählt gemeinsam (bis zu fünf Teilnehmer je Einsatz)
    const team = this.teamId();
    if (p && team) {
      const ids = p.members.map((m) => (m.id === mmo.id ? this.world.playerEntityId : m.id)).slice(0, MMO.partyMax);
      for (const q of this.warQuestDir.active(team, this.warQuestScratch)) this.warQuestDir.join(q.id, ids);
    }
    this.refreshPartyUi();
  }


  private warnText(w: PartyWarn): string {
    const n = (t: string) => (t && FACTIONS[t as FactionId] ? FACTIONS[t as FactionId].name : 'Ungebunden');
    return `${n(w.a)} und ${n(w.b)} liegen im Krieg – verfeindete Mitglieder verlassen die Gruppe.`;
  }

  private showPartyWarn(w: PartyWarn | null) {
    if (!w) { this.promptUi.showWarn(null); return; }
    this.promptUi.showWarn(this.warnText(w), w.until - performance.now() / 1000, w.fight);
    audio.play('horn', 0.6);
  }

  private showInvite(inv: PendingInvite | null) {
    if (!inv) { this.promptUi.showInvite(null); return; }
    const f = inv.team ? FACTIONS[inv.team as FactionId] : null;
    this.promptUi.showInvite({ name: inv.name, level: inv.level, team: f ? `Team ${f.name}` : 'Ungebunden', teamColor: f?.color ?? '#9AA3AE', total: inv.total });
    audio.play('cutin', 0.4);
  }

  private refreshPartyUi() {
    const mmo = this.mmo;
    const party = mmo?.party;
    if (!mmo || !party) { this.partyUi.update(0, MMO.partyMax, [], ''); return; }
    const me = this.world.playerPos;
    const rows = this.partyRows;
    let n = 0;
    const sel = this.world.targets.state.id;
    for (const m of party.members) {
      if (m.id === mmo.id) continue;
      const v = mmo.vitals.get(m.id), r = mmo.remotes.get(m.id);
      const x = v ? v.x : r ? r.view.x : me.x, z = v ? v.z : r ? r.view.z : me.z;
      const d = Math.hypot(x - me.x, z - me.z);
      const spec = SPECS[m.spec as SpecId];
      const f = m.team ? FACTIONS[m.team as FactionId] : null;
      const row = rows[n] ?? (rows[n] = { id: '', name: '', level: 0, icon: '', role: '', crest: '', leader: false, hpFrac: 1, willFrac: 0, where: '', near: false, targeted: false });
      row.id = m.id; row.name = m.name; row.level = mmo.profiles.get(m.id)?.level ?? m.level;
      row.icon = spec?.crest ?? '•'; row.look = this.world.mmoLive?.rigOf(m.id)?.look ?? null; row.role = m.role || 'Rolle offen'; row.crest = f?.color ?? '#9AA3AE'; row.leader = party.leader === m.id;
      row.hpFrac = v ? v.hp / Math.max(1, v.mhp) : r ? r.last.hp / Math.max(1, r.last.mhp) : 1;
      row.willFrac = v ? v.will / Math.max(1, v.mwill) : 0;
      row.where = v?.ride ? `an Bord bei ${mmo.nameOf(v.ride)}` : `${v?.zone || r?.last.zone || 'unterwegs'} · ${d < 15 ? 'in der Nähe' : fmtDist(d)}`;
      row.near = !!r?.live;
      const ship = this.world.mmoLive?.shipOf(m.id);
      row.targeted = sel === m.id || (!!ship && sel === ship.ship.entityId);
      n++;
    }
    rows.length = n;
    const w = mmo.warn;
    this.partyUi.update(party.members.length, MMO.partyMax, rows, w ? `Kriegsausbruch – Trennung in ${Math.max(0, Math.ceil(w.until - performance.now() / 1000))} s` : '');
  }

  /** Mitspieler anvisieren (Gruppenfenster, Menü): Figur oder Schiff */
  private targetPlayer(id: string): boolean {
    const live = this.world.mmoLive;
    if (!live) return false;
    if (live.target(id) && this.world.targets.selectId(id, 'click')) return true;
    const e = live.shipOf(id);
    if (e && this.world.targets.selectId(e.ship.entityId, 'click')) return true;
    const r = this.mmo?.remotes.get(id), v = this.mmo?.vitals.get(id);
    const x = r?.view.x ?? v?.x, z = r?.view.z ?? v?.z;
    const me = this.world.playerPos;
    this.hud.toast(x !== undefined && z !== undefined ? `${this.mmo?.nameOf(id)} ist zu weit entfernt (${fmtDist(Math.hypot(x - me.x, z - me.z))}).` : `${this.mmo?.nameOf(id)} ist außer Sicht.`, 2.5);
    return false;
  }

  private canTargetPlayer(id: string): boolean {
    const live = this.world.mmoLive;
    return !!live && (!!live.target(id) || !!live.shipOf(id));
  }

  /** Schiff des Anführers in Mitfahr-Reichweite (null = keins) */
  private rideTargetShip(id: string): EnemyShip | null {
    const mmo = this.mmo;
    if (!mmo?.party || mmo.party.leader !== id || id === mmo.id) return null;
    const e = this.world.mmoLive?.shipOf(id) ?? null;
    if (!e) return null;
    const s = this.world.ship;
    return Math.hypot(e.ship.x - s.x, e.ship.z - s.z) <= MMO.rideRange ? e : null;
  }

  /** /anbord, Menü „An Bord gehen“: beim Shard anfragen (Platz an Deck nach Platz in der Gruppe) */
  private requestRide() {
    const mmo = this.mmo;
    if (!mmo?.party) { mmo?.system('Mitfahren geht nur in einer Gruppe.'); return; }
    const leader = mmo.party.leader;
    if (leader === mmo.id) { mmo.system('Du führst die Gruppe selbst – deine Mitstreiter können bei dir an Bord kommen.'); return; }
    if (!this.world.canRide()) { mmo.system('Mitfahren geht nur von deinem Schiff aus (am Steuer oder an Deck).'); return; }
    const e = this.rideTargetShip(leader);
    if (!e) { mmo.system(`Das Schiff von ${mmo.nameOf(leader)} ist zu weit weg – höchstens ${fmtDist(MMO.rideRange)}.`); return; }
    const k = Math.max(0, mmo.party.members.findIndex((m) => m.id === mmo.id) - 1);
    const slot = rideSlot(k, e.ship.cls.L, e.ship.cls.W, { x: 0, z: 0 });
    this.pendingRide = { e, rx: slot.x, rz: slot.z };
    mmo.ride(leader, slot.x, 0, slot.z);
  }

  private rideAnswer(ok: boolean, text: string) {
    const p = this.pendingRide;
    this.pendingRide = null;
    if (ok && p && this.world.rideOn(p.e, p.rx, p.rz)) { this.mmo?.system(text); return; }
    if (ok && !p) return;
    if (!ok && this.world.riding) { this.world.endRide(true); this.hud.toast(text || 'Du gehst von Bord.', 3); return; }
    if (!ok) this.hud.toast(text, 3);
    else this.mmo?.unride();
  }

  private endRideNow() {
    if (!this.world.riding) return;
    this.mmo?.unride();
    this.world.endRide(true);
    this.hud.toast('Ein Beiboot bringt dich zurück an Bord deines Schiffs.', 3);
  }

  // ---------- Rechtsklick-Menü und Betrachten ----------

  /** Rechtsklick auf die Spielwelt: Mitspieler (Figur oder Schiff) unter dem Zeiger? */
  private rightClickWorld(x: number, y: number) {
    if (!this.mmo || !this.state.is('play')) return;
    const c = this.world.targets.peekAt(x, y, innerWidth, innerHeight, (t) => t.kind === 'player' || (t.kind === 'ship' && !!(t.ref as EnemyShip | null)?.peer?.mmo));
    if (!c) return;
    const id = c.kind === 'player' ? c.id : c.kind === 'ship' ? ((c.ref as EnemyShip | null)?.peer?.mmo ?? '') : '';
    if (id) this.openPlayerMenu(id, x, y);
  }

  /** Rechtsklick (bzw. langer Druck) auf das Zielfenster */
  private targetFrameMenu(x: number, y: number) {
    const t = this.world.targets;
    if (!this.mmo || !t.state.id || !t.sel.alive) return;
    const sel = t.sel;
    const id = sel.kind === 'player' ? sel.id : sel.kind === 'ship' ? ((sel.ref as EnemyShip | null)?.peer?.mmo ?? '') : '';
    if (id) this.openPlayerMenu(id, x, y);
  }

  private openPlayerMenu(id: string, x: number, y: number) {
    const mmo = this.mmo;
    if (!mmo) return;
    if (id === mmo.id) { this.openSelfMenu(x, y); return; }
    const prof = mmo.remotes.get(id)?.profile ?? mmo.profiles.get(id);
    if (!prof) return;
    const stance = this.world.war?.partyStance(this.teamId(), prof.team || null) ?? 'neutral';
    const items = buildPlayerMenu({
      self: false, targetName: prof.name, stance, partySize: mmo.partySize, leader: mmo.leader, member: mmo.inParty(id), canTarget: this.canTargetPlayer(id),
      rideable: !!this.rideTargetShip(id) && this.world.canRide(), riding: !!this.world.riding,
    });
    const f = prof.team ? FACTIONS[prof.team as FactionId] : null;
    this.playerMenuUi.open(prof.name, `Stufe ${prof.level} · ${f ? `Team ${f.name}` : 'Ungebunden'}`, items, x, y, (a) => this.playerMenuAction(a, id, prof.name));
  }

  private openSelfMenu(x: number, y: number) {
    const mmo = this.mmo;
    if (!mmo || !this.save) return;
    const items = buildPlayerMenu({ self: true, targetName: this.save.player.name, stance: 'gleich', partySize: mmo.partySize, leader: mmo.leader, member: false, canTarget: false, rideable: false, riding: !!this.world.riding });
    this.playerMenuUi.open(this.save.player.name, 'Du', items, x, y, (a) => this.playerMenuAction(a, mmo.id, this.save?.player.name ?? ''));
  }

  private playerMenuAction(a: PlayerMenuAction, id: string, name: string) {
    const mmo = this.mmo;
    if (!mmo) return;
    switch (a) {
      case 'invite': mmo.inviteKey(id); break;
      case 'whisper': this.chatUi.open(`/w ${name} `); break;
      case 'inspect': mmo.inspect(id); break;
      case 'target': this.targetPlayer(id); break;
      case 'ride': this.requestRide(); break;
      case 'promote': mmo.promote(id); break;
      case 'kick': mmo.kick(id); break;
      case 'leave': mmo.leave(); break;
      case 'unride': this.endRideNow(); break;
    }
  }

  private showInspect(info: InspectInfo) {
    const mmo = this.mmo;
    if (!mmo) return;
    const id = info.profile.id;
    const v = inspectView(info, (t) => { const f = FACTIONS[t as FactionId]; return f ? { name: f.name, color: f.color } : { name: 'Ungebunden', color: '#9AA3AE' }; });
    const member = mmo.inParty(id);
    const can = !member && groupAllowed(info.stance) && (mmo.partySize === 0 || (mmo.leader && mmo.partySize < MMO.partyMax));
    const invite = member ? null : { enabled: can, label: groupAllowed(info.stance) ? 'In Gruppe einladen' : 'Einladen — Gesperrt (Kriegszustand)' };
    this.inspectUi.show(v, invite, () => this.chatUi.open(`/w ${info.profile.name} `), () => mmo.inviteKey(id));
  }

  // ---------- Heilung, Sturmhorn, geteilter Fortschritt, Spieler gegen Spieler ----------

  /** Eigene Heilung mit Radius (Priester, Lebensstrom): Gruppe und Verbündete in Reichweite; ein angewählter verbündeter Mitspieler immer (gezielt) */
  private healPartyAround(x: number, z: number, r: number, k: number) {
    const mmo = this.mmo, live = this.world.mmoLive;
    if (!mmo || !live || k <= 0) return;
    const sel = this.world.targets.state.id;
    for (const rp of mmo.list) {
      if (!rp.live) continue;
      const rel = live.relationOf(rp);
      if (rel.relation !== 'friendly') continue;
      const d = Math.hypot(rp.view.x - x, rp.view.z - z);
      const aimed = sel === rp.id && d <= MMO.healRange;
      if ((r > 0 && d <= r + 1) || aimed) mmo.heal(rp.id, k);
    }
  }

  private partyHealed(name: string, frac: number) {
    const hp = this.world.playerHp;
    if (!hp) return;
    this.world.healFrac(frac);
    this.hud.toast(`${name} heilt dich (+${Math.round(frac * 100)} %).`, 2);
  }

  private partyHorn(name: string, heal: number, will: number) {
    this.world.healFrac(heal);
    this.world.playerFoot?.engine.addWill(will);
    this.hud.toast(`Sturmhorn von ${name}: Heilung und Willenskraft +${Math.round(will)}!`, 2.5);
    audio.play('horn', 0.5);
  }

  /** 4.92: letzte Einladung zur gemeinsamen Belagerung (Startwert, Prüfsumme der Insel, Name, Zeit) */
  private raidOffer: { seed: number; defHash: string; name: string; t: number } | null = null;

  private partyShare(name: string, what: ShareKind, ref: string, amount: number) {
    if (!this.save) return;
    if (what === 'raid') {
      const r = parseRaidShare(ref);
      if (!r) return;
      this.raidOffer = { seed: r.seed, defHash: r.defHash, name, t: performance.now() / 1000 };
      const def = this.world.islandDefs.find((d) => raidShareFits(d.id, r.defHash));
      this.hud.toast(`${name} belagert ${def ? def.name : 'eine Festung'} – starte dort die Belagerung, um gemeinsam zu kämpfen.`, 5);
      audio.play('horn', 0.5);
      return;
    }
    if (what === 'kill') this.questEvent({ type: 'kill', kind: ref as EnemyKind });
    else if (what === 'sink') this.questEvent({ type: 'sink' });
    else if (what === 'merit') {
      const team = this.teamId();
      const pos = this.world.playerPos;
      if (team) this.warQuestDir.merit(team, this.world.playerEntityId, amount, pos.x, pos.z, ref || null);
    }
    this.shareNoteT -= 1;
    if (this.shareNoteT <= 0) { this.shareNoteT = 6; this.hud.toast(`Gruppenfortschritt: ${name} zählt für dich mit.`, 2); }
  }

  /**
   * 4.9: Abschuss eines geteilten Gegners. Wer ihn selbst gesteuert hat (`owner`), hat Abschuss, Erfahrung und Bergung schon über
   * `onShipSunk` bekommen; alle anderen Beteiligten und Gruppenmitglieder im Einsatzgebiet bekommen hier Abschuss, Auftragsfortschritt und
   * Erfahrung. Beim Versenker (`finder`) beginnt sofort die Gruppen-Beute (in einer Gruppe: Würfel ab Selten).
   */
  private sharedKill(k: EntKillNet, owner: boolean) {
    const s = this.save;
    if (!s) return;
    const me = this.mmo?.id ?? '';
    if (k.cat === 'foe') { this.sharedFoeKill(k, owner, me); return; }
    if (k.cat === 'beast') { this.sharedBeastKill(k, owner, me); return; }
    if (!owner) {
      s.progress.stats.sunk++;
      this.questEvent({ type: 'sink' });
      const mult = k.role === 'legende' ? 6 : k.role === 'haendler' ? 1.6 : k.role === 'jaeger' ? 3.2 : 2.8;
      this.grantXp(Math.round((25 + k.level * 10) * mult), k.role === 'legende' ? 250 : 14 + k.level);
      const by = k.by === me ? '' : k.byName;
      this.overlay.showBanner('Gemeinsam versenkt!', by ? `${k.name} · den letzten Treffer setzte ${by}` : k.name);
    }
    if (k.finder === me) {
      const rarity: Rarity = k.role === 'legende' ? 'legendaer' : k.level >= 30 ? 'episch' : 'selten';
      this.onLootPickup({ rarity, kind: Math.random() < 0.7 ? 'gear' : 'trinket', value: 120 + k.level * 18 });
    }
    this.persist();
  }

  /**
   * 4.92: der geteilte Tiefsee-Leviathan ist gefallen. Wer ihn mit eigenem Ereignis gesteuert hat, bekommt den Weltboss-Lohn über das Ereignis;
   * alle anderen Beteiligten (und wer ihn ohne eigenes Ereignis übernommen hat) bekommen hier Erfahrung und das Banner, der Finder die Beute
   * (in der Gruppe das Würfel-Fenster, Seltenheit Legendär).
   */
  private sharedBeastKill(k: EntKillNet, owner: boolean, me: string) {
    const s = this.save;
    if (!s) return;
    const viaEvent = owner && !!this.world.sharedEnts?.beastLocalReward;
    if (!viaEvent) {
      this.grantXp(Math.round(900 + k.level * 40), 300);
      const by = k.by === me ? '' : k.byName;
      this.overlay.showBanner('Gemeinsam besiegt!', by ? `${k.name} · den letzten Treffer setzte ${by}` : k.name);
      audio.play('treasure');
    }
    if (k.finder === me && !viaEvent) this.onLootPickup({ rarity: 'legendaer', kind: Math.random() < 0.7 ? 'gear' : 'trinket', value: 400 + k.level * 30 });
    this.persist();
  }

  /**
   * 4.91: Abschuss eines geteilten Landgegners (Lager, Bezirk, Kommandant, Boss, Kaiser-Garde). Der Besitzer hat Erfahrung, Auftrag und
   * – bei eigenem Treffer – die Beute-Säulen schon über `onKill`; alle anderen Beteiligten und Gruppenmitglieder im Einsatzgebiet bekommen
   * hier Abschuss, Auftragsfortschritt (Art des Gegners) und Erfahrung. Hat ein Mitspieler den letzten Treffer gesetzt, würfelt seine Seite
   * die Beute (in der Gruppe das Würfel-Fenster).
   */
  private sharedFoeKill(k: EntKillNet, owner: boolean, me: string) {
    const s = this.save;
    if (!s) return;
    const def = ENEMIES[k.role as EnemyKind];
    if (!owner) {
      const xp = Math.round((def?.xp ?? 20) * (1 + 0.2 * (k.level - 1)));
      this.grantXp(xp, k.boss ? 200 : def?.elite ? 15 : 3);
      s.progress.stats.kills++;
      if (def) this.questEvent({ type: 'kill', kind: k.role as EnemyKind });
      if (k.boss) this.overlay.showBanner('Gemeinsam besiegt!', k.by && k.by !== me ? `${k.name} · den letzten Treffer setzte ${k.byName}` : k.name);
    }
    if (k.finder === me && k.owner !== me) {
      const rarity: Rarity = k.boss ? 'legendaer' : def?.elite ? 'episch' : k.level >= 30 ? 'selten' : 'gewoehnlich';
      this.onLootPickup({ rarity, kind: Math.random() < 0.7 ? 'gear' : 'trinket', value: 60 + k.level * 12 });
    }
    this.persist();
  }

  /** 4.9: ein geteilter Gegner (gesteuert von einem Mitspieler) trifft das eigene Schiff */
  private sharedHitMe(name: string, dmg: number, pen: number) {
    const s = this.world.ship;
    if (!s.alive) return;
    const d = s.damage(dmg, 'kugel', null, 'hull', pen);
    if (d <= 0) return;
    this.overlay.number(new Vector3(s.x, s.model.deckY + 3, s.z), Math.round(d), 'hurt');
    this.overlay.hurt();
    this.world.shakeCamera(0.45);
    const now = performance.now() / 1000;
    if (now - this.entHitNoteT > 4) { this.entHitNoteT = now; this.hud.toast(`${name} feuert auf dich!`, 1.6); }
  }

  /** Beschuss durch einen Mitspieler (Spieler gegen Spieler: der Shard hat Krieg, keine Gruppe und keine Schutzzone geprüft) */
  private pvpHit(from: string, name: string, dmg: number, land: boolean) {
    // 4.8B: zu Fuß trifft der Hieb die Figur (Parade, Ausweichen, Rüstung greifen); auf See den Rumpf
    if (land) {
      this.world.pvpStrike(from, dmg);
      this.hud.toast(`Angriff von ${name}!`, 1.6);
      return;
    }
    const s = this.world.ship;
    if (!s.alive) return;
    const d = s.damage(dmg, 'kugel', null);
    if (d > 0) this.hud.toast(`Beschuss durch ${name}! (−${Math.round(d)} Rumpf)`, 2);
  }

  quitToMenu() {
    // 4.9.8a: alle Schleifen, Punktquellen und Zähler der Welt beenden (Musik und Oberflächen-Klicks bleiben)
    audio.stopWorld();
    this.audioPaused = false;
    this.stopMmo();
    this.world.abortPrologue();
    this.tutorial = null;
    // 4.7D: das Kurogane-Kriegsschiff des Einführungs-Überfalls bleibt nicht im Titelbild liegen
    this.world.endAssault();
    this.introSkipAll = false;
    this.prologueUi.show(false);
    this.world.setGates(worldGates(legacyInstance()));
    this.world.abortRaid();
    this.occupation.reset();
    this.occBanner.update(null);
    this.raidPanel.update(null);
    this.raidView = null;
    this.session++;
    this.persist();
    this.save = null;
    this.slot = null;
    this.quests = null;
    this.world.titleMood();
    this.state.set('menu');
    this.menus.showMain();
  }

  /** Speichert den aktuellen Spielstand. true = erfolgreich (oder nichts zu speichern). */
  /** Echte Klasse des Spielstands, solange `?ship=` eine andere fährt (null = keine Prüf-Klasse) */
  private qaRealTier: number | null = null;

  /** Spielstand schreiben; eine Prüf-Klasse (`?ship=`) landet nie im Stand */
  private writeSave(): boolean {
    if (!this.save || this.slot === null) return true;
    const real = this.qaRealTier;
    if (real === null) return this.saves.save(this.slot, this.save);
    const t = this.save.ship.tier;
    this.save.ship.tier = real;
    try { return this.saves.save(this.slot, this.save); } finally { this.save.ship.tier = t; }
  }

  persist(): boolean {
    this.autosaveTimer = 0;
    if (!this.save || this.slot === null) return true;
    // 4.7A: während des Prologs steht die Welt auf der Bühne (Flaggschiff, offene See, Nacht) – nichts davon in den Spielstand
    if (this.world.prologueRunning) return this.writeSave();
    this.fleetCmd.pullState();
    const ws = this.world.getState();
    this.save.world = { boat: ws.boat, time: ws.env.time, weather: ws.env.weather, day: ws.env.day ?? 0, seaEvents: this.world.seaEvents?.snapshot() ?? null, chart: chartToSave(this.world.discovered, this.world.chartZones), mega: this.world.megaSnapshot(), kaiser: this.world.kaiserSnapshot(), factionWar: this.world.factionWarSnapshot(), warQuests: this.warQuestDir.state, waypoint: this.save.world.waypoint ?? null };
    const sh = this.world.ship;
    this.save.ship.hull = sh.maxHull > 0 ? Math.max(0.05, sh.hull / sh.maxHull) : 1;
    this.save.ship.sail = sh.sail;
    this.save.ship.ammo = sh.ammo;
    const ok = this.writeSave();
    if (!ok && !this.saveFailedShown) {
      this.saveFailedShown = true;
      this.hud.toast('Speichern fehlgeschlagen – exportiere deinen Spielstand im Menü.', 4);
    }
    return ok;
  }

  /** Spielstand als Datei herunterladen (Charakterwahl, Pause, Einstellungen) */
  exportSave(d: SaveData) {
    const safe = d.player.name.replace(/[^\wäöüÄÖÜß-]+/g, '_');
    downloadText(`sturmkrone-${safe}-${new Date().toISOString().slice(0, 10)}.json`, this.saves.exportJson(d));
    this.hud.toast('Spielstand exportiert.');
  }

  /**
   * 6.0: importierten Stand in einen Platz schreiben. Was dort liegt, wandert vorher in die Sicherungen; läuft gerade dieser Platz, geht es zurück
   * in die Charakterwahl (die Welt darf den neuen Stand nicht mit dem alten überschreiben).
   */
  async importInto(slot: number, data: SaveData): Promise<void> {
    const running = !!this.save && this.slot === slot;
    if (running) this.persist();
    await this.saveSystem.secure(slot, 'import');
    if (running) this.quitToMenu();
    const ok = this.saves.save(slot, data);
    await this.saveSystem.flush();
    this.hud.toast(ok ? `Spielstand in Platz ${slot} importiert.` : 'Import nicht möglich – der Speicher deines Browsers ist voll.', ok ? 3 : 6);
    if (running || !this.save) this.openCharacterSelect(slot);
  }

  /** 6.0: wie `persist`, aber die Datenbank zieht sofort nach – für Augenblicke, die niemand zweimal erleben will (Kaperbrief geöffnet, Schiff gekauft, Sieg) */
  persistNow(): boolean {
    const ok = this.persist();
    void this.saveSystem.flush();
    return ok;
  }

  /** Dauerhaft speicherbar (Browser-Speicher oder Datenbank)? */
  get persistent() { return this.saveSystem.persistent; }

  get hasSave() { return !!this.save; }

  // ---------- Einstellungen ----------

  /** Während eines Stufenwechsels wird nicht gezeichnet (siehe setQuality) */
  private qualitySwitching = false;

  /**
   * Grafikstufe wechseln (Live-Vorschau ohne Neuladen). 4.94A: alle drei Stufen teilen dieselbe Shader-Fassung – der Wechsel stellt nur
   * Uniforms, Pixelverhältnis, Schattenkarten- und Puffergrößen um. Es wird nichts neu übersetzt, darum gibt es keine Wartepause mehr und
   * die Zahl der Shader-Programme bleibt gleich, egal wie oft umgeschaltet wird (bis 4.9.3e: 165 → 859 nach zwei Runden durch alle Stufen).
   * Bleibt `async`, damit Aufrufer und Prüfskripte unverändert `await g.setQuality(…)` schreiben können.
   */
  async setQuality(tier: QualityTier | 'auto') {
    if (this.qualitySwitching) return;
    this.qualitySwitching = true;
    try {
      if (tier === 'auto') {
        this.settings.update({ qualityAuto: true, quality: this.detected.tier });
        this.renderer.applyQuality(this.detected.tier);
      } else {
        this.settings.update({ qualityAuto: false, quality: tier });
        this.renderer.applyQuality(tier);
      }
      this.watchdog.reset();
    } finally {
      this.qualitySwitching = false;
      // die ersten Bilder der neuen Stufe legen Schattenkarten und Zielpuffer in neuer Größe an: die Wächter messen erst danach wieder
      this.sceneChanged(8);
    }
  }

  private applySettings() {
    const s = this.settings.data;
    document.documentElement.style.setProperty('--text-scale', String(s.textScale));
    document.documentElement.style.setProperty('--hud-scale', String(s.hudScale));
    this.touch.setScale(s.hudScale);
    this.sectorBanner.enabled = s.sectorBanner;
    setPlaqueEnabled(s.sectorBanner);
    this.overlay.numbers = s.damageNumbers;
    this.hud.setCrewDock(s.crewDock);
    // Regler „Kamera-Erschütterung“ (0 … 100 %)
    if (this.world) this.world.hitShake.scale = s.camShake;
    // Regler „Ausrüstungs-Aura“ (4.6G): Welt und Studio-Bühne
    if (this.world) this.world.gearAura.level = s.gearAura;
    if (this.stage) this.stage.gearAura.level = s.gearAura;
    this.input.setKeyBindings(s.keyBindings);
    this.input.invertY = s.invertLookY;
    audio.setVolumes(s.volume);
    audio.muted = s.muted;
    audio.muteWhenUnfocused = s.muteWhenUnfocused;
    document.documentElement.classList.toggle('cb', s.colorblind);
    mapPalette.colorblind = s.colorblind;
    if (!s.dynamicResolution) this.renderer?.resetDynamicResolution();
    // 4.6J: Auflösung / Bildschärfe (unabhängig von der Grafikstufe)
    this.renderer?.setResolution(s.resolution);
    this.updateTouchVisibility();
  }

  private updateTouchVisibility() {
    const mode = this.settings.data.touchControls;
    const show = this.state.is('play') && (mode === 'on' || (mode === 'auto' && this.input.lastDevice === 'touch'));
    this.touch.setVisible(show);
    // die Oberfläche lässt unten Platz für die Touch-Knöpfe (css/hud.css)
    const was = document.documentElement.classList.contains('touch');
    document.documentElement.classList.toggle('touch', show);
    // 6.0: erst am Steuer auf Touch gewechselt (oder zurück): Chat, Beutewurf und Gruppe in die Zone der neuen Bedienart, sonst liegt der Chat auf „Ruder verlassen“
    if (was !== show && this.mmo) this.dockSocial(this.world.mode);
  }

  private controlsHint(): string {
    const dev = this.input.lastDevice;
    const foot = this.world.mode === 'foot';
    // 4.93B-1: Länge der Kette aus dem Kampfstil (Säbel: sechs Stufen, sonst meist fünf)
    const chain = ACTION_STYLES[this.currentAction()]?.light.length || 5;
    if (dev === 'touch') return foot
      ? `Links ziehen: Laufen · Rechts ziehen: Kamera · Angriff ×${chain} = Kombo · Schwer, Sprung, Dash · 1–5 (6–10 umschalten): Formen · Wille, Leben, Erwacht, König: Geistes-Faji · Goldener Knopf: Aktion`
      : 'Links ziehen: Steuern · Rechts ziehen: Kamera · Feuer, Breitseiten, Schub · Goldener Knopf: Aktion';
    if (dev === 'gamepad') return foot
      ? 'Linker Stick: Laufen · Rechter Stick: Kamera · A: Angriff · Y: Schwer · X: Sprung/Aktion · B: Dash · Steuerkreuz: Kampfkünste · Start: Pause'
      : 'Linker Stick: Steuern · Rechter Stick: Kamera · A: Feuer · LB/RB: Breitseiten · B: Schub · X: Aktion · Start: Pause';
    const b = this.input.getKeyBindings();
    const k = (a: keyof typeof b) => (b[a][0] ? this.input.keyLabel(b[a][0]) : '–');
    return foot
      ? `${k('up')}${k('left')}${k('down')}${k('right')}: Laufen · ${k('jump')}: Sprung · ${k('gait')}: Gehen/Joggen (halten: Sprint) · ${k('dodge')}: Dash · ${k('attack')}/Klick: Angriff (×${chain} Kombo, dann ${k('heavy')}) · ${k('heavy')}: Schwer · ${k('art1')}–${k('art5')} / ${k('art6')}–${k('art10')}: Formen · ${k('geist1')}/${k('geist2')}/${k('geist3')}/${k('geist4')}: Geistes-Faji · ${k('interact')}: Aktion · Esc: Pause`
      : `${k('up')}/${k('down')}: Fahrt · ${k('left')}/${k('right')}: Steuern · ${k('attack')}: Feuer · ${k('fireLeft')}/${k('fireRight')}: Breitseiten · ${k('dodge')}: Schub · ${k('art1')}–${k('art5')}: Formen · ${k('helmGeist1')}/${k('helmGeist2')}/${k('helmGeist3')}/${k('helmGeist4')}: Geistes-Faji · ${k('awaken')}: Ultimate · ${k('interact')}: Aktion · Esc: Pause`;
  }
}
