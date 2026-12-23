import { BUOY, bowPlunge, bowWaterline } from '../../naval/buoyancy';
import { lerpSeaPose, newSeaBody, newSeaPose, resetSeaBody, SEA, seaBuoyancy, seaPoints, stepSeaBody, type Buoy9 } from '../../naval/seaState';
import { ORKAN, ORKAN_HELM, ORKAN_SKY } from '../../data/world';
import { updateClothFlag } from '../../render/flagCloth';
import { Color, Euler, MathUtils, Matrix4, Quaternion, Vector3, type Group, type Material, type Mesh, type Object3D, type Points, type Scene, type Sprite } from 'three';
import { cloneToon } from '../../render/toon';
import { RAM, hullArmorOf, mitigation, penTierOf } from '../../data/balanceConfig';
import { RAM_AMMO } from '../../naval/ramming';
import { visualKey } from '../../data/shipVisuals';
import { activePorts, evoStats, neutralEvolution, type EvoStats, type ShipEvolution } from '../../data/shipEvolution';
import { AMMO, SEA_SPEED, SHIP_CLASSES, type AmmoId, type ShipClass, type ShipLook } from '../../data/ships';
import { buildShip, buildShipSteps, CABIN_WINDOW, GLOW_LAMP, type ShipModel } from './shipBuilder';
import { ensureGmProps, goldMasterFailed, goldMasterHold, goldMasterRelease, gmPropsReady, gmReady, peekGoldMaster, requestGoldMaster } from './goldMasterModel';
import { divePose, hauntLights, hauntMaterials, SPECTRE } from './spectre';
import { cosmeticKeys, gmCoreNeeds, shipCosmeticPlan } from './cosmeticFit';
import { fremdKey } from './shipProps';
import { hasGoldMaster } from '../../data/shipGoldMaster';
import { glowHub, makeEmitter } from '../../render/glow';
import { ShipFxRig, type ShipFxState } from './shipEffects';
import { disposeObject } from '../../render/dispose';
import { wetShared } from '../../render/wetness';
import { sailGoldGlow, type SailUniforms } from '../../render/flags';
import { mintEntityId, type EntityId } from '../../sim/entityId';
import type { SailRepairIntent } from '../../sim/intents';
import type { DockingState } from '../../world/docking';
import {
  applyDamage, applyStorm, boardingStrength, SAIL_HP_PER_HULL, createShipSim, crewEffects, crewFrac, enterPhaseCheck, finishingBlow, sailFrac, sailPerformance,
  setCrewFrac, type BoardingStrength, startRepair, stepPassiveRepair, stepRepair, stepSailSet, type CrewEffects, type SailPerformance, type ShipSimState,
} from '../../naval/shipSim';
import { emptyWearOut, stepSeaWear, type SeaWearInput, type SeaWearOut } from '../../naval/seaWear';
import { clamp01 } from '../../core/mathUtil';
import { audio } from '../../audio/audio';
import { maxYawRate, stepMotion, windSpeedK, type Motion, type MotionParams } from '../../naval/shipMotion';
import { beginShipSplit, cancelShipSplit, updateShipSplit, type ShipCut, type ShipSplit } from './shipSplit';
import { HullDamage, socketForHit, type BilgeEnv, type BreachHit } from '../../naval/hullDamage';
import { damagePointsOf, type DamagePoints } from '../../naval/damageControl';
import { damageSocketsOf, gmCeilingX } from '../../data/shipGoldMaster';
import { HULL_DAMAGE, floodDraftOf, floodSpeedK, floodTurnK, hullDamageResistance } from '../../data/hullDamage';
import type { HoleSocket } from '../../data/shipSockets';
import { BreachView, gmTrimUv, proceduralHullUv } from './breachView';
import { hullFnsOf, hullSideX } from './hullMath';
import { deckHeightOf } from './bowRig';
import { sailReefK } from './rigClearance';
import { attachLate, gunRecoilAt, stepHangSwing, GUN_RECOIL } from './gmFitout';

/** Arbeitsobjekte für `stepMotion` (nichts je Bild neu anlegen) */
const _motion: Motion = { x: 0, z: 0, heading: 0, speed: 0, course: 0, turnInput: 0, yawRate: 0, courseOk: true };
const _motionP: MotionParams = { L: 0, turnMult: 1, turnK: 1, perfTurn: 1, perfAccel: 1, accelK: 1 };

/** 4.9.8c-6: Zustand für den Effekt-Rig (ein Objekt für alle Schiffe, je Bild neu gefüllt) */
const _fxSt: ShipFxState = { heading: 0, speed: 0, sinkT: 0, storm: 0, dt: 0, visible: true, camX: NaN, camZ: NaN, sail: 0 };
/** 4.9.8c-8: Effektfarbe für das Tuch-Leuchten (wiederverwendet) */
const _fxTint = new Color();
const _dive = { y: 0, p: 0 };
const _hemTint = new Color();

export interface SeaEnv {
  heightAt(x: number, z: number): number;
  windDir: number;
  windStrength: number;
  /** Sturmstärke 0 … 1 (Wellenhöhe über dem Regenwetter): reißt gesetztes Tuch ein */
  storm?: number;
  /** 4.9.8a-Hotfix: Orkan-Stärke 0 … 1 – Stampfen und Rollen schwerer (`ORKAN.heave`) */
  fury?: number;
  time: number;
  /** Sonnenrichtung (zeigt zur Sonne) und Sichtbarkeit 0 … 1: Licht scheint durch die Segel */
  sunDir?: { x: number; y: number; z: number };
  sunVis?: number;
}

const _sc = new Color();
const _eu = new Euler();
const _pv = new Vector3();

/** Ein Schiff mit Fahrphysik, Schadenszonen und sichtbaren Schäden. */
/** Treffpunkt im Schiffsraum (Ultimates ohne Lage), wiederverwendet */
const _hole = new Vector3();
/** Umweltwerte der Bilge (wiederverwendet; `dip` je Schiff) */
const _bilgeEnv: BilgeEnv = { sea: 0, dip: null, frozen: false, pump: 0, cap: 100 };
/** Wasserhöhe an einem Sockel (Weltlage über `logicM`) */
const _sw = new Vector3();
/** 4.9.8c-1: Auftriebspunkte (x, z je Punkt) und Wasserhöhen des Seegang-Schritts, geteilt von allen Schiffen */
const _seaPts = new Float64Array(18);
const _seaH = new Float64Array(9);
const _seaPose = newSeaPose();
const _seaEu = new Euler();
const _seaPos = new Vector3();
const _seaOne = new Vector3(1, 1, 1);
const _seaQuat = new Quaternion();

/** 4.9.8c-6: so lange (ms) wartet der Umbau auf das Gold-Master-Modell höchstens auf Kanonen und Möbel, danach kommen sie nach */
const GM_CORE_WAIT = 3000;

/** 4.9.8c-8: höchste Beleuchtungsstärke eines Schiffslichts an der Spielfigur (Stärke ÷ Abstand^decay) und kleinster Rechenabstand (m) */
export const SHIP_LIGHT_NEAR = { cap: 3.2, minD: 0.6 } as const;
const _lightW = new Vector3();

export class Ship {
  /** Kennung dieses Schiffs (Schadens-, Reparatur- und Crew-Absichten sprechen es darüber an) */
  readonly entityId: EntityId;
  /** Serialisierbarer Zustand: Rumpf, Segel-HP, Crew je Schiff, gesetztes Tuch, Reparatur-Auftrag. Das Schiff stellt ihn nur dar. */
  readonly sim: ShipSimState;
  /** Wirkung der Crew und des Segelzustands (je Bild neu berechnet, ohne Zuweisungen) */
  readonly crewFx: CrewEffects = { reloadMult: 1, sailSetRate: 0, repairPerSec: 0, repairTime: 1 };
  readonly perf: SailPerformance = { speed: 1, accel: 1, turn: 1, drift: 0 };
  model: ShipModel;
  cls: ShipClass;
  x = 0;
  z = 0;
  heading = 0;
  speed = 0;
  /** Fahrstufe 0 = Anker, 1 = halbe, 2 = volle Fahrt */
  sailLevel = 1;
  /** Stufenloser Gashebel 0 … 1 (Spielerschiff); null = Fahrstufen der KI */
  throttle: number | null = null;
  /**
   * Stufenloses Segel der KI 0 … 1 (setzt `AiNavState.desiredSailFrac` um); null = Fahrstufen `sailLevel`. Anders als `throttle` wirkt der Wind
   * weiter auf das Tempo, wie bei den Fahrstufen.
   */
  aiSail: number | null = null;
  /** Wendigkeit (Steuermann, Ausbauten) */
  turnMult = 1;
  /** Höchsttempo der KI-Schiffe (wie in 1.0 langsamer als der Spieler); null = frei */
  speedCap: number | null = null;
  /**
   * Anti-One-Shot (Weltbosse, Phase 4.3C): kein einzelner Treffer (Kugel, Rammstoß, Faji) richtet mehr als so viel Rumpfschaden an; 0 = kein Deckel.
   * Setzt das Seesystem aus `WORLD_BOSS_HIT_CAP` (data/balanceConfig.ts).
   */
  hitCap = 0;
  /** 6.0: Ladung im Bauch: so viel tiefer (m) liegt das Schiff im Wasser, und so weit (rad) hängt es zu einer Seite (Kauffahrer, Havarist) */
  laden = 0;
  listing = 0;
  /** 6.0: Geisterschiff (`spectre.ts`): bleiches Holz, schimmerndes Tuch, Geisterfeuer; `dive` 0 … 1 = es taucht mit dem Bug voran ab */
  private spectral = false;
  dive = 0;
  haunt() { this.spectral = true; hauntMaterials(this.model); hauntLights(this, this.model, this.cls.L); this.updateSailDamage(); }
  fire = 0;
  reloadL = 0;
  reloadR = 0;
  ammo: AmmoId = 'kugel';
  sinking = 0;
  /** Faji-Effekte: eingefroren, Feuerpause */
  frozen = 0;
  ceasefire = 0;
  boost = 0;
  /** Faji-Schild (Stahlleib, Titanform, Unbeugsam auf See): Restdauer und Schadensminderung 0 … 1 */
  shield = 0;
  shieldK = 0;
  prev = { x: 0, z: 0, heading: 0 };
  /** Liegeplatz am Steg (nur Daten, siehe `world/docking.ts`); null = frei. Solange gesetzt, fährt das Schiff nicht. */
  moored: DockingState | null = null;
  /**
   * Enterphase: Gegner gehen durch Schaden nie unter, sondern bleiben mit 1 Rumpfpunkt liegen (Segel zerfetzt, Masten geknickt, Brand) und
   * sind besiegt, bis sie geentert oder durch einen weiteren Treffer des Spielers versenkt werden (Gnadenstoß).
   */
  canDisable = false;
  /** Auch der Gnadenstoß versenkt es nicht (Legenden, Marine-Kommandoschiffe, die zwei größten Klassen): nur Entern beendet den Kampf */
  noKill = false;
  /** Zerteilt (Kataklysmus-Ultimate, 4.6B): zwei Hälften kippen und versinken (entities/ship/shipSplit.ts); null = ganz */
  split: ShipSplit | null = null;
  /** Abprall nach einem Rammstoß (m/s, Weltachsen): schiebt das Schiff weg und klingt ab (`RAM.shoveDecay`) */
  shoveX = 0;
  shoveZ = 0;
  /** Durchschlag der eigenen Kanonen (Stufe 1 … 5): Klasse und Kanonen-Ausbau (`penTierOf`); Game setzt ihn für das Spielerschiff neu */
  penTier = 1;
  /** Rumpf-Panzerung der Klasse (data/balanceConfig.ts `HULL_ARMOR`) */
  get hullArmor() { return hullArmorOf(SHIP_CLASSES.indexOf(this.cls), this.evo.hullTier); }

  /**
   * Ausbaustufen (Rumpf, Segel, Kanonen; data/shipEvolution.ts): Panzerung, Segel-HP, Tempo, Wendigkeit, Gegenwind, Stückpforten, Nachladen,
   * Durchschlag, Rammsporn und Drehbassen. Rumpfpunkte setzt der Aufrufer über `hullBonus` (Game.applyPower). Neutral (Stufe 3) = alte Grundwerte.
   */
  evo: ShipEvolution = neutralEvolution();
  evoS: EvoStats = evoStats(this.evo);
  setEvolution(evo: ShipEvolution) {
    this.evo = { ...evo };
    this.evoS = evoStats(this.evo);
    this.penTier = penTierOf(this.cls.rank, this.evo.cannonTier);
    this.applyEvoSail();
    this.hullDamage.resist = hullDamageResistance(this.evo.hullTier);
  }
  /** Segel-HP-Höchstwert aus Klasse und Segel-Stufe; der Anteil bleibt erhalten */
  private applyEvoSail() {
    const base = Math.round(this.cls.hp * SAIL_HP_PER_HULL);
    const max = Math.max(1, Math.round(base * this.evoS.sailHpK));
    if (max === this.sim.sail.max) return;
    const f = sailFrac(this.sim);
    this.sim.sail.max = max;
    this.sim.sail.hp = f * max;
  }
  /** Bestückte Stückpforten einer Seite (Kanonen-Stufe 1 = 50 %, 2 = 75 %, ab 3 alle) */
  portsOf(total: number) { return activePorts(total, this.evo.cannonTier); }
  /** Moral der Mannschaft als Wirksamkeit 0,55 … 1 (Sold nicht gezahlt = Crew arbeitet langsamer; core/economyEngine.ts `moraleEfficiency`) */
  moraleK = 1;
  /**
   * 5.0a: Wirkung der Crew-Revolution (Offiziere, Matrosen, Moral, Befehle F1 – F4) auf das eigene Schiff, gesetzt von `CrewCommand` (alle 0,5 s):
   * Faktor auf die Nachladezeit, Faktor auf die Höchstfahrt, Anteil des Gegenwind-Verlusts, der wegfällt, und Faktor auf den Orkanschaden am Tuch.
   */
  crewReloadK = 1;
  crewSpeedK = 1;
  crewUpwind = 0;
  stormSailK = 1;
  /**
   * 5.0a-2: Mann-für-Mann-Stationen (F1 – F5, `crew/crewStations.ts`): Faktor auf das Setzen und Reffen des Tuchs (F4), auf das Drehtempo (F4),
   * auf die Streuung der Breitseite (F1, < 1 = genauer); Besatzungs-Anteil 0 … 1 an F2/F4 für die Feld-Reparatur (`naval/seaWear.ts`).
   */
  crewSailSetK = 1;
  crewTurnK = 1;
  crewSpreadK = 1;
  crewHullShare = 0;
  crewSailShare = 0;
  /** 5.0a-2: Verschleiß und Feld-Reparatur statt der alten passiven Reparatur (nur das eigene Schiff; setzt `CrewCommand`) */
  crewWear = false;
  /** 5.0a-2: was das Deckleben liest – Sturmstärke des letzten Schritts, gewünschte Segelfläche, Drehtempo, Schüsse je Seite (+x, −x) */
  stormNow = 0;
  sailWant = 0.55;
  get turnRate(): number { return this.yawRate; }
  readonly fireSeq = [0, 0];
  readonly wear: SeaWearOut = emptyWearOut();
  private readonly wearIn: SeaWearInput = { storm: 0, stormSailK: 1, moored: false, hullShare: 0, sailShare: 0, openLeaks: 0 };
  /** Vorläufig: das eigene Schiff nimmt keinen Schaden, solange die Spielfigur nicht am Steuer steht (Landgang, Raids, Entern) */
  unsinkable = false;
  /**
   * 4.9.8c-3: auch unverwundbar (`unsinkable`, z. B. eigenes Schiff, solange die Spielfigur zu Fuß ist) schlagen Treffer Lecks: der Rumpf verliert
   * nichts, aber Wasser dringt ein – die Bilge ist dann die Gefahr (die Seewelt setzt es für das eigene Schiff).
   */
  leakWhileSafe = false;
  disabled = false;
  /** Sekunden in der Enterphase (für das Ausbrennen nach langer Zeit ohne Spieler) */
  disabledFor = 0;
  /** Setzt auf wahr, wenn ein Mast aufschlägt (Wrackteile und Gischt, einmal abzuholen) */
  crashed = false;
  private fall = 0;
  private fallPlan: { up: Object3D; py: number; pz: number; roll: number; pitch: number }[] = [];
  /** Masten abgesprengt (4.6D, Sturz ohne Enterphase) */
  private blown = false;
  /** Verkohlung 0 … 1 (Deck und Rumpf dunkler, 4.6D) und die eigene Rumpf-Materialkopie dafür */
  charK = 0;
  private charMat: (Material & { color: Color }) | null = null;
  /** Wellenberuhigung 0 … 1 (Anlegen, Heranziehen beim Entern): Nicken, Rollen und Auf und Ab klingen ab; `calmTo` ist das Ziel */
  calm = 0;
  calmTo = 0;
  /**
   * 4.9.8c-3: Schadensmodell (Lecks je Sockel, Stufen, Flickbretter, Bilge, Planken; naval/hullDamage.ts), feste Sockel und Arbeitspunkte der Klasse,
   * Ansicht der Lecks. Umwelt der Bilge setzt die Welt: `damageEnv` (Hafenschutz, Pumpe, Obergrenze; KI-Schiffe 90 %).
   */
  readonly hullDamage = new HullDamage(24);
  damageSockets: readonly HoleSocket[] = [];
  damagePoints!: DamagePoints;
  readonly damageEnv = { frozen: false, pump: 0, cap: HULL_DAMAGE.enemyBilgeCap as number, sea: 0 };
  breachView: BreachView | null = null;
  /** Eintauchen je Sockel 0 … 1 (Welle über dem Leck), gerechnet im Seegang-Schritt für nahe Schiffe */
  private dip = new Float32Array(24);
  /** Krängung durch einseitige Lecks (−1 … 1, Vorzeichen = Seite) */
  private floodSide = 0;
  private floodSeen = -1;
  /** Treffer an einem Sockel (Welt: Splitter, Staub, Stoß, Knacken) */
  onBreach: ((socket: number, hit: BreachHit, power: number) => void) | null = null;
  private turnInput = 0;
  /** Drehgeschwindigkeit (rad/s) mit Trägheit und Fahrtrichtung, die dem Bug hinterherhinkt (Abdrift in Kurven) */
  private yawRate = 0;
  /** Drehwinkel des Steuerrads (folgt dem Ruderausschlag mit Verzögerung) */
  private wheelA = 0;
  course = 0;
  private courseOk = false;
  /** Rückstoß der Breitseite: Stärke und Zeit seit dem Schuss */
  private recoilA = 0;
  private recoilT = 9;
  /** 4.9.8c-4: mindestens ein Geschütz der Ausstattung läuft noch zurück / wieder aus */
  private gunsMoving = false;
  /** 4.9.8c-4: Index des Lichtpunkts, an dem das zweite Schiffslicht steht (nächste Deck-/Mast-Laterne zur Kamera) */
  private deckLampIdx = -1;
  /** 4.9.8c-5: Laternen-Liste, zu der `deckLampIdx` gehört (ein Klassenwechsel bringt eine kürzere Liste: Index sonst außerhalb) */
  private deckLampSpots: Vector3[] | null = null;
  /** Wie das Schiff untergeht: Bug oder Heck voran, zur Seite kippend */
  private sinkPitch = 0;
  private sinkRoll = 0;
  /** 4.9.8c-3: Seite, die beim Untergang oben bleibt (+1 = links/+x, −1 = rechts); 0 = noch nicht festgelegt */
  get sinkHighSide(): number { return Math.sign(this.sinkRoll); }

  /** Gischt auf dem Deck 0 … 1 (steigt bei schneller Fahrt in rauer See) */
  private spray = 0;
  /** Letzte dargestellte Lage und Tempo 0 … 1 (das Wasser zeichnet daraus Rumpfschaum und Bugwelle) */
  hullFx = { x: 0, z: 0, h: 0, speed: 0 };
  private ripple = 0;
  /** Gedämpfte Lage auf dem Wasser (Höhe, Neigung, Rollen) mit Geschwindigkeit: das Schiff folgt den Wellen mit Masse, statt jeder Welle sofort */
  /**
   * 4.9.8c-1: Seegang im festen 60-Hz-Takt (`naval/seaState.ts`): Hub, Stampfen, Rollen und Kurvenneigung der letzten beiden Logikschritte.
   * Die Welt ruft `seaStep` je Logikschritt für jedes aktive Schiff; Schiffe ohne Logik (Titelbild, Werft-Vorschau, Bühnen) treiben sich in
   * `render` selbst im selben festen Takt an.
   */
  readonly sea = newSeaBody();
  private buoy: Buoy9 = { heave: 0, pitch: 0, roll: 0 };
  /** Lage des Rumpfs zum aktuellen Logikschritt (Seegang + zuletzt gezeichnete Untergangs-/Rückstoß-Zugaben): Grundlage der Decks in der Logik */
  readonly logicM = new Matrix4();
  /** Zugaben der Darstellung (Untergang, Rückstoß) des zuletzt gezeichneten Bilds: Höhe, Stampfen, Rollen */
  private vis = { dy: 0, dp: 0, dr: 0 };
  /** Restzeit (s), in der die Logik den Seegang führt; darunter treibt `render` ihn selbst */
  private seaLoop = 0;
  private seaAcc = 0;
  /** 4.94A: Eintauchen des Bugs 0 … 1 (hohe Fahrt gegen die Welle) – die Welt schleudert daraus Gischt über das Vorschiff */
  bowPlunge = 0;
  /** 4.9.8c-1: offene Lecks (Bit i = Sockel i, 24 Bit) und Wasserstand der Bilge 0 … 100 % – seit 4.9.8c-3 aus `hullDamage` */
  get breachMask(): number { return this.hullDamage.breachMask; }
  get bilgeLevel(): number { return this.hullDamage.bilge; }
  set bilgeLevel(v: number) { this.hullDamage.bilge = Math.max(0, Math.min(100, v)); this.hullDamage.version++; }

  /** 4.7D: vorab gebautes Schiffsmodell (Schlüssel aus Klasse, Aussehen, Spielerschiff, Ausbaustufen) – der nächste passende Umbau nimmt es */
  private static spare: { key: string; model: ShipModel; held: string | null } | null = null;
  /** 4.9.8c-2: Kamera-Lage für die Fern-Stufe der Gold-Master-Schiffe (setzt `SeaWorld.render` je Bild; NaN = immer nah) */
  static viewX = NaN;
  static viewZ = NaN;
  /** 4.9.8c-8: Lage der Spielfigur (Brusthöhe; NaN = keine) für `SHIP_LIGHT_NEAR` */
  static figX = NaN;
  static figY = 0;
  static figZ = 0;
  static modelKey(clsId: string, look: ShipLook, hero: boolean, evo: ShipEvolution): string { return `${clsId}|${peekGoldMaster(clsId) ? "gm" : ""}|${hero ? 1 : 0}|${JSON.stringify(look)}|${JSON.stringify(evo)}`; }
  /** Modell für einen späteren Umbau bereitlegen (ein älteres wird freigegeben) */
  static keepSpare(key: string, model: ShipModel) {
    if (Ship.spare && Ship.spare.model !== model) Ship.dropSpare();
    // 4.9.8c-13: ein bereitgelegtes Gold-Master-Modell hält seine Klasse im Pool (sonst könnte eine andere Klasse sie verdrängen)
    const held = model.gm ? key.split('|')[0] : null;
    if (held) goldMasterHold(held);
    Ship.spare = { key, model, held };
  }
  /** Bereitgelegtes Modell verwerfen */
  static dropSpare() { if (Ship.spare) { disposeObject(Ship.spare.model.group); if (Ship.spare.held) goldMasterRelease(Ship.spare.held); Ship.spare = null; } }
  /** Liegt ein Modell bereit? (Prüfungen) */
  static get spareKey(): string { return Ship.spare?.key ?? ''; }
  /** Ausbaustufen und Spielerschiff-Merker (für vorab gebaute Modelle) */
  get heroModel(): boolean { return this.hero; }

  /** hero: Spielerschiff – bekommt Laternenlichter und rechnet die Segel-Normalen jedes Bild neu */
  /**
   * Schiff in Teilschritten bauen (Phase 4.3C): das Modell entsteht über mehrere Bilder (`buildShipSteps`), das Schiff samt Szene erst im letzten Schritt.
   * So kosten Ereignis-Schiffe auf See keinen Ruckler von 50 bis 100 ms.
   */
  static *buildSteps(scene: Scene, tier: number, look: ShipLook, faction: 'pirat' | 'marine', hullBonus = 0, hero = false, evo?: ShipEvolution, own = hero, peer = false): Generator<void | 'wait', Ship> {
    const cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
    // 4.9.8c-13: erst bauen, wenn Gold-Master und Kern-Ausstattung da sind (`'wait'` beendet den Bauschritt dieses Bildes) – nie ein Alt-Modell
    const t0 = performance.now();
    while (Ship.syncSpawn === 0 && !Ship.spawnReady(tier, evo, own) && performance.now() - t0 < 20000) yield 'wait';
    const model = yield* buildShipSteps(cls, look, hero, evo ? { ...evo } : neutralEvolution(), own, peer);
    return new Ship(scene, tier, look, faction, hullBonus, hero, evo, model, own, peer);
  }

  /**
   * 4.9.8c-6: Schiff des Spielers (eigenes Schiff, Werft-Vorschau): nur diese zeigen Endgame-Kosmetik und holen unter Kino Ultra die volle
   * Fassung ihrer Props; fremde Schiffe (KI, Mitspieler, Begleiter) bekommen die Hoch-Fassung unter eigenem Schlüssel (`fremdKey`).
   */
  private readonly own: boolean;
  /**
   * 4.9.8c-6b: Schiff eines anderen Spielers (geteilte Welt): zeigt die Kosmetik, die ihm das Mitspieler-Budget zugeteilt hat (`look.fig/fx`
   * setzt `MmoLive` aus der Zuteilung), immer in der Hoch-Fassung unter eigenem Schlüssel – nie KI-Schiffe
   */
  readonly peerCos: boolean;

  constructor(private scene: Scene, tier: number, public look: ShipLook, readonly faction: 'pirat' | 'marine', hullBonus = 0, private hero = false, evo?: ShipEvolution, model?: ShipModel, own?: boolean, peer = false) {
    this.own = own ?? hero;
    this.peerCos = peer && !this.own;
    this.cls = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
    if (evo) { this.evo = { ...evo }; this.evoS = evoStats(this.evo); }
    this.penTier = penTierOf(this.cls.rank, this.evo.cannonTier);
    this.entityId = mintEntityId('ship');
    this.sim = createShipSim(this.entityId, this.cls.hp + hullBonus, this.cls.hp, this.cls.crew);
    this.applyEvoSail();
    this.model = model ?? buildShip(this.cls, look, hero, this.evo, this.own, this.peerCos);
    scene.add(this.model.group);
    this.armFx();
    this.glowLights();
    this.holdGm();
    this.initDamage();
    this.guardLegacy();
  }

  /**
   * 4.9.8c-13: Zähler der Alt-Modelle (prozeduraler Rumpf einer Gold-Master-Klasse, deren Modell noch nicht geladen war). Seit 4.9.8c-13 warten
   * alle Spawn-Stellen auf `Ship.spawnReady`; entsteht trotzdem eines, bleibt es unsichtbar, bis `SeaWorld.stepGoldMaster` es tauscht.
   * Die Prüfung verlangt `legacy.spawns === 0` vom Start bis Hafen und See.
   */
  static readonly legacy = { spawns: 0, hidden: 0, last: '' };
  /** Ist dieses Schiff gerade ein verborgenes Alt-Modell? */
  legacyHidden = false;
  private guardLegacy() {
    this.legacyHidden = false;
    if (this.model.gm || !hasGoldMaster(this.cls.id) || goldMasterFailed(this.cls.id)) return;
    Ship.legacy.spawns++;
    Ship.legacy.hidden++;
    Ship.legacy.last = this.cls.id;
    this.legacyHidden = true;
    this.model.group.visible = false;
    requestGoldMaster(this.cls.id);
  }
  /**
   * 4.9.8c-13: Modell parken (unsichtbar, Gold-Master freigegeben) – nur hinter einem Ladebildschirm, bevor `SeaWorld.setShip` neu baut: so kann
   * der Pool das Titelschiff der Hoch-Fassung gegen die Fassung der Sitzung tauschen.
   */
  park() {
    this.model.group.visible = false;
    this.releaseGm();
  }
  /** Verborgenes Alt-Modell trotzdem zeigen (Modell endgültig gescheitert, oder ein Tausch ist gerade unmöglich: Entern, Sinken) */
  revealLegacy() {
    if (!this.legacyHidden) return;
    this.legacyHidden = false;
    Ship.legacy.hidden = Math.max(0, Ship.legacy.hidden - 1);
    this.model.group.visible = true;
  }
  /**
   * 4.9.8c-13: Kann ein Schiff dieser Klasse (Index in `SHIP_CLASSES`) jetzt mit Gold-Master-Modell und Kern-Ausstattung entstehen? Fordert beides
   * an; Spawn-Stellen warten sonst einen Takt (nie ein Alt-Modell bauen).
   */
  /** 4.9.8c-13: Modell dieser Klasse liegt schon (fordert nichts an; Klassen ohne Gold-Master oder mit endgültigem Fehlschlag zählen als bereit) */
  static readyNow(tier: number): boolean {
    const c = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
    return !hasGoldMaster(c.id) || goldMasterFailed(c.id) || peekGoldMaster(c.id) !== null;
  }
  /** 4.9.8c-13: synchrone Bau-Schleifen (`NavalSystem.spawnEventShip`) warten nie auf das Modell (sonst stünde die Seite) */
  static syncSpawn = 0;
  static spawnReady(tier: number, evo?: Pick<ShipEvolution, 'hullTier' | 'cannonTier'>, own = false): boolean {
    const c = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))];
    if (!hasGoldMaster(c.id)) return true;
    const ptier = peekGoldMaster(c.id)?.props?.tier ?? 'high';
    const core = evo ? gmCoreNeeds(c.id, evo).map((id) => fremdKey(id, own, ptier)) : [];
    return gmReady(c.id, core);
  }

  /** 4.9.8c-3: Sockel, Arbeitspunkte und Lecks der Klasse (nach jedem Klassen- oder Modellwechsel; der Schaden bleibt, solange die Klasse bleibt) */
  private initDamage() {
    const sockets = damageSocketsOf(this.cls);
    if (sockets.length !== this.damageSockets.length || this.hullDamage.n !== sockets.length) {
      this.hullDamage.setSlots(sockets.length);
    }
    this.damageSockets = sockets;
    this.damagePoints = damagePointsOf(this.cls);
    // 5.0a-2: Bilge in Litern je Klasse (Schaluppe 1 000 … Leviathan 9 000 L)
    this.hullDamage.setVolume(Math.max(0, SHIP_CLASSES.indexOf(this.cls)));
    this.hullDamage.resist = hullDamageResistance(this.evo.hullTier);
    this.breachView?.dispose();
    const c = this.cls, D = deckHeightOf(c), fn = hullFnsOf(c.id), gm = this.model.gm;
    const outer = (z: number, y: number) => hullSideX(c, D, fn, z, y);
    const wood = gm ? gm.wood : (this.model.hull?.material as Material | undefined);
    if (!wood) { this.breachView = null; return; }
    this.breachView = new BreachView(sockets, { wood, iron: gm ? gm.iron : wood, gm: !!gm, uv: gm ? gmTrimUv : proceduralHullUv }, outer, gm ? (z, y) => gmCeilingX(c, z, y) : null);
    this.model.group.add(this.breachView.group);
    this.floodSeen = -1;
  }

  /** 4.9.8c-2: Klasse, deren Gold-Master-Modell dieses Schiff im Pool festhält (nie verdrängen, solange es in der Szene steht) */
  private gmHeld: string | null = null;
  /** Fern-Stufe des Gold-Master-Modells gerade aktiv? */
  private gmFar = false;
  private holdGm() {
    if (!this.model.gm || this.gmHeld) return;
    this.gmHeld = this.cls.id;
    this.gmFar = false;
    goldMasterHold(this.gmHeld);
  }
  private releaseGm() {
    if (!this.gmHeld) return;
    goldMasterRelease(this.gmHeld);
    this.gmHeld = null;
  }
  /**
   * Prozeduraler Rumpf einer Gold-Master-Klasse, deren Modell inzwischen geladen ist (dann baut `SeaWorld` das Schiff neu). 4.9.8c-6: erst, wenn
   * auch die Kern-Ausstattung (Kanonen der Stufe, Wappen, Kajütenmöbel) da ist – höchstens `GM_CORE_WAIT` ms lang, danach hängt das Schiff die
   * fehlenden Teile nach (`pumpLateProps`).
   */
  get gmStale(): boolean {
    if (this.legacyHidden && goldMasterFailed(this.cls.id)) this.revealLegacy();
    if (this.disposed || this.model.gm || !hasGoldMaster(this.cls.id) || peekGoldMaster(this.cls.id) === null) return false;
    if (gmPropsReady(this.cls.id, this.coreKeys())) return true;
    const now = performance.now();
    if (this.gmSeenAt < 0) { this.gmSeenAt = now; this.wantGmProps(); }
    return now - this.gmSeenAt > GM_CORE_WAIT;
  }
  /** erster Blick auf das geladene Modell (ms), solange die Kern-Ausstattung noch lädt */
  private gmSeenAt = -1;
  /**
   * 4.9.8c-6: Ausstattung dieses Schiffs vorab anfordern (Kern, ausgerüstete Galionsfigur, Effekt-Träger, Palast-Möbel), damit der Umbau auf das
   * Gold-Master-Modell bzw. ein Wechsel in der Werft mit allem auf einmal erscheint. Nur, wenn das Modell der Klasse geladen ist.
   */
  wantGmProps(look: ShipLook = this.look) {
    const a = peekGoldMaster(this.cls.id);
    if (!a?.props) return;
    const core = this.coreKeys();
    const plan = shipCosmeticPlan(this.cls.id, look, this.hero, this.own, this.peerCos, core, a.props);
    void ensureGmProps(this.cls.id, [...core, ...cosmeticKeys(plan, this.peerCos)], plan.forceHigh);
  }
  /** Sind Kern-Ausstattung und Kosmetik dieses Aussehens geladen? (Werft: Umbau erst dann, sonst stünde das Schiff kurz ohne Figur da) */
  gmPropsReadyFor(look: ShipLook = this.look): boolean {
    const a = peekGoldMaster(this.cls.id);
    if (!a?.props) return true;
    const core = this.coreKeys();
    const plan = shipCosmeticPlan(this.cls.id, look, this.hero, this.own, this.peerCos, core, a.props);
    return gmPropsReady(this.cls.id, [...core, ...cosmeticKeys(plan, this.peerCos)]);
  }
  /** Teile, deren Modell nach dem Bau eintraf, aufstellen (je gezeichnetem Bild; ohne Wartende kostet es nichts) */
  private lateOut: Group[] = [];
  private pumpLateProps() {
    const F = this.model.gmFit;
    if (!F || !F.pending.length) return;
    this.lateOut.length = 0;
    attachLate(F, this.lateOut);
    if (!this.lateOut.length) return;
    const gm = this.model.gm;
    for (const o of this.lateOut) {
      // Deck-Ausstattung folgt der Nah-/Fern-Stufe, die Galionsfigur (`F.free`) bleibt immer stehen
      if (gm && F.roots.includes(o)) { gm.near.push(o); o.visible = !this.gmFar; }
      if (this.previewHidden) o.traverse((c) => { const m = c as Mesh; if (m.isMesh) { this.hiddenParts.push([c, c.visible]); c.visible = false; } });
    }
  }
  /** Trägt das Schiff das Gold-Master-Modell? */
  get goldMaster(): boolean { return !!this.model.gm; }
  /** 4.9.8c-5: zeigt das Gold-Master-Modell gerade seine Fern-Stufe (ab `GM_LOD.far` von der Kamera; ohne Innenraum) */
  get farModel(): boolean { return this.gmFar; }

  /** Nah-/Fern-Stufe nach dem Abstand zur Kamera (mit Rückfall-Spanne; nie während die Werft-Vorschau das Modell verbirgt) */
  private stepGmLod(x: number, z: number) {
    const gm = this.model.gm;
    if (!gm || this.previewHidden || Number.isNaN(Ship.viewX)) return;
    const dx = x - Ship.viewX, dz = z - Ship.viewZ, d2 = dx * dx + dz * dz;
    const far = this.gmFar ? d2 > gm.lodNear * gm.lodNear : d2 > gm.lodFar * gm.lodFar;
    if (far === this.gmFar) return;
    this.gmFar = far;
    // 4.9.8c-6: von der Galionsfigur verdeckte Teile (Bug-Volute) bleiben aus
    for (const o of gm.near) o.visible = !far && !o.userData.cosHidden;
    for (const m of gm.far) m.visible = far;
  }

  /** 4.9.8c-6: Schiffs-Effekt des Aussehens (Flammen, Augen, Lichtbögen, Klang); lebt mit dem Modell */
  fxRig: ShipFxRig | null = null;
  private armFx() {
    this.fxRig?.dispose();
    this.fxRig = null;
    const cos = this.model.cosmetic, id = cos?.plan.fx;
    if (cos && id) { this.fxRig = new ShipFxRig(this, cos, this.model.lights, id); this.fxRig.arm(); }
  }

  /** Laternen des Schiffs als Lichtquellen anmelden (bewegen sich mit dem Schiff) */
  private glowLights() {
    for (const l of this.model.lanterns) glowHub.add(makeEmitter('lamp', 0, 0, 0, { obj: l, size: (l.userData.glowSize as number | undefined) ?? 0.62 * Math.min(1.5, this.cls.L / 28 + 0.55), owner: this, glint: !l.userData.glowSize }));
    // Fenster (Heckgalerie, Stückpforten) leuchten nachts: Hof an der Fläche, sichtbar nur, wenn das Schiff sie anzeigt
    for (const w of this.model.windows) if (!w.userData.noHalo) glowHub.add(makeEmitter('window', 0, 0, 0, { obj: w, size: 0.5, owner: this }));
    this.fxRig?.tintLamps();
    if (this.spectral) this.haunt();
  }

  get hull() { return this.sim.hull; }
  set hull(v: number) { this.sim.hull = v; }
  get maxHull() { return this.sim.maxHull; }
  set maxHull(v: number) { this.sim.maxHull = v; }
  /** Segelzustand 0 … 1 (Anteil der Segel-HP) */
  get sail() { return sailFrac(this.sim); }
  set sail(v: number) { this.sim.sail.hp = clamp01(v) * this.sim.sail.max; }
  /** Besatzung 0 … 1 (Anteil der Seeleute; KI-Schiffe verlieren Leute durch Beschuss, Kartätschen erleichtern das Entern) */
  get crew() { return crewFrac(this.sim.crew); }
  set crew(v: number) { setCrewFrac(this.sim.crew, clamp01(v)); }
  /**
   * 4.9.8c-7: Arbeitskraft der Besatzung für Nachladen, Segel setzen und Reparatur. Das Spielerschiff (`hero`) segelt seit dem Entfernen der Crew immer
   * mit voller Grundbesatzung (1 = Solo-Grundwert), nur die Moral (`moraleK`) wirkt; KI-Schiffe hängen weiter an ihrer Besatzung.
   */
  get crewWork() { return this.hero ? 1 : this.crew; }
  /** Faktor auf die Nachladezeit der Geschütze nach Besatzung und Moral */
  get reloadScale() { return crewEffects(this.crewWork * this.moraleK, this.crewFx).reloadMult * this.evoS.reloadK * this.crewReloadK; }

  /** Ruderausschlag −1 … 1 (für Steuerrad und Haltung des Steuermanns) */
  get steerAmount() { return this.turnInput; }
  get alive() { return this.hull > 0; }
  /** Kern-Ausstattung dieses Schiffs als Schlüssel im Prop-Satz (fremde Schiffe unter Kino Ultra: Hoch-Fassung) */
  private coreKeys(): string[] {
    const tier = peekGoldMaster(this.cls.id)?.props?.tier ?? 'high';
    return gmCoreNeeds(this.cls.id, this.evo).map((id) => fremdKey(id, this.own, tier));
  }
  get length() { return this.cls.L; }
  get pos() { return new Vector3(this.x, 0, this.z); }

  /** Klasse oder Aussehen ändern (Werft) */
  rebuild(tier: number, look: ShipLook, hullBonus = 0) {
    const frac = this.hull / this.maxHull;
    const sailF = this.sail, crewF = this.crew;
    this.cls = SHIP_CLASSES[tier];
    this.penTier = penTierOf(this.cls.rank, this.evo.cannonTier);
    this.look = look;
    // Segel-HP und Besatzungs-Höchstwerte folgen der neuen Klasse, die Anteile bleiben erhalten
    const fresh = createShipSim(this.entityId, this.cls.hp + hullBonus, this.cls.hp, this.cls.crew);
    this.sim.maxHull = fresh.maxHull;
    this.sim.hull = Math.max(1, this.sim.maxHull * frac);
    this.sim.sail = fresh.sail;
    this.applyEvoSail();
    this.sim.crew = fresh.crew;
    this.sim.repair = null;
    this.sail = sailF;
    this.crew = crewF;
    this.rebuildShipMesh();
  }

  /**
   * Schiffsmodell neu bauen (Klasse, Aussehen oder sichtbare Ausbaustufe geändert): das alte Modell wird samt Geometrien, Materialien, Leuchtstellen
   * und Drehbassen-Haltern freigegeben, das neue entsteht rein aus (Klasse, Aussehen, `evo`); Fahne, Galionsfigur, Segel und Laternen kommen mit dem Bau neu.
   * Lage, Tempo und Zustand des Schiffs bleiben; das Spiel (`SeaWorld.setShip`) bindet Deck, Steuerrad und Gangway danach ohne Sprung neu.
   */
  rebuildShipMesh() {
    glowHub.removeOwner(this);
    this.fxRig?.dispose();
    this.fxRig = null;
    disposeObject(this.model.group);
    this.releaseGm();
    // 4.7D: ein vorab gebautes Modell (Prolog-Ladescreen: die Schaluppe für den Strand von Ankerglück) ersetzt den Bau – kein Ruckler
    const key = Ship.modelKey(this.cls.id, this.look, this.hero, this.evo);
    const spare = Ship.spare;
    if (spare && spare.key === key) { this.model = spare.model; if (spare.held) goldMasterRelease(spare.held); Ship.spare = null; }
    else this.model = buildShip(this.cls, this.look, this.hero, this.evo, this.own, this.peerCos);
    this.scene.add(this.model.group);
    if (this.legacyHidden) { this.legacyHidden = false; Ship.legacy.hidden = Math.max(0, Ship.legacy.hidden - 1); }
    this.armFx();
    this.glowLights();
    this.holdGm();
    this.initDamage();
    this.guardLegacy();
    this.updateSailDamage();
  }

  /** Stimmt das Modell nicht mehr mit den Ausbaustufen überein? (dann muss `SeaWorld.setShip` es neu bauen) */
  get visualStale() { return this.model.evoKey !== visualKey(this.evo); }

  /**
   * 4.7D: Wrack-Zustand löschen (nach dem Prolog: die geteilte Schwarze Krone wird wieder zum Schiff des Spielstands) – kein Sinken, keine
   * Zerteilung, kein Feuer; das Modell baut `rebuild` danach neu.
   */
  clearWreck() {
    if (this.split && !this.split.ready) cancelShipSplit(this.split);
    this.split = null;
    this.sinking = 0;
    this.sinkPitch = 0;
    this.sinkRoll = 0;
    this.fire = 0;
    this.hull = this.maxHull;
    this.resetDamage();
  }

  /** Steuerung: throttle −1 … 1 ändert Fahrstufe nicht, turn −1 … 1 */
  steer(dt: number, turn: number, env: SeaEnv, speedMult = 1) {
    const pv = this.prev;
    pv.x = this.x; pv.z = this.z; pv.heading = this.heading;
    if (!this.alive) return;
    this.frozen -= dt;
    this.ceasefire -= dt;
    this.boost -= dt;
    this.shield -= dt;
    this.reloadL = Math.max(0, this.reloadL - dt);
    this.reloadR = Math.max(0, this.reloadR - dt);
    // Besatzung (Spielerschiff: volle Grundbesatzung) und Segelzustand bestimmen Setzen, Fahrt, Wendigkeit, Treiben und die passive Reparatur
    const sim = this.sim;
    const fx = crewEffects(this.crewWork * this.moraleK, this.crewFx);
    const perf = sailPerformance(this.sail, this.perf);
    const level = this.throttle ?? this.aiSail ?? [0, 0.55, 1][this.sailLevel];
    if (this.throttle !== null || this.aiSail !== null) this.sailLevel = level < 0.05 ? 0 : level < 0.75 ? 1 : 2;
    fx.sailSetRate *= this.crewSailSetK;
    stepSailSet(sim, level, dt, fx);
    this.sailWant = level; this.stormNow = env.storm ?? 0;
    if (this.crewWear) {
      // 5.0a-2: Verschleiß auf See, Feld-Reparatur nach Besatzung an F2/F4; 5.0a-3: 10 s Gefechtssperre nach jedem Feindtreffer und eigenen Schuss
      const w = this.wearIn;
      w.storm = env.storm ?? 0; w.stormSailK = Math.sqrt(Math.max(0, this.stormSailK)); w.moored = !!this.moored;
      w.hullShare = this.crewHullShare; w.sailShare = this.crewSailShare; w.openLeaks = this.hullDamage.openCount();
      stepSeaWear(sim, dt, w, this.wear);
    } else {
      stepPassiveRepair(sim, dt, fx);
      if (env.storm) applyStorm(sim, dt, env.storm * Math.sqrt(Math.max(0, this.stormSailK)));
    }
    this.tickRepair(dt);
    if (this.frozen > 0) { this.speed *= Math.pow(0.05, dt); return; }
    // Wind: Rückenwind schneller, Gegenwind etwas langsamer (Tempo wie in 1.0)
    // wie in 1.0: das Tempo hängt nur vom Gashebel ab (der Wind wechselte sonst in jeder Kurve das Tempo); bessere Segel verlieren am Wind weniger
    const windK = windSpeedK(this.heading, env.windDir, env.windStrength, this.evoS.upwindK * (1 - this.crewUpwind), this.throttle !== null);
    // Fläche des gesetzten Tuchs mal Leistung des Segelzustands (100 % = volle Fahrt, unter 30 % stark verlangsamt, 0 % treibt)
    const sailK = sim.sailSet * perf.speed;
    // 4.9.8c-3: volllaufendes Schiff wird träge (Fahrt und Ruder, `floodSpeedK`/`floodTurnK`)
    const flood = this.hullDamage.bilge;
    let target = this.cls.spd * SEA_SPEED * this.evoS.speedK * this.crewSpeedK * sailK * windK * speedMult * floodSpeedK(flood) * (this.boost > 0 ? 1.7 : 1);
    if (this.speedCap !== null) target = Math.min(target, this.speedCap);
    // Bewegung (naval/shipMotion.ts, eine Quelle für Spieler, KI und Tests): schwere Schiffe sind träger beim Beschleunigen, Bremsen und Wenden;
    // das Ruder baut Drehgeschwindigkeit nur langsam auf, Kurven kosten Fahrt, die Fahrtrichtung folgt dem Bug mit Verzögerung
    const mo = _motion, mp = _motionP;
    mo.x = this.x; mo.z = this.z; mo.heading = this.heading; mo.speed = this.speed; mo.course = this.course;
    mo.turnInput = this.turnInput; mo.yawRate = this.yawRate; mo.courseOk = this.courseOk;
    // 4.9.8a-Final: im Orkan ist das Ruder schwerer (nur das eigene Schiff, `orkanHelm` setzt die Seewelt)
    const ok = this.orkanHelm;
    mp.L = this.cls.L; mp.turnMult = this.turnMult * this.crewTurnK * (1 - ORKAN_HELM.rudder * ok) * floodTurnK(flood); mp.turnK = this.evoS.turnK; mp.perfTurn = perf.turn; mp.perfAccel = perf.accel; mp.accelK = this.evoS.accelK;
    stepMotion(mo, turn, target, mp, dt);
    this.x = mo.x; this.z = mo.z; this.heading = mo.heading; this.speed = mo.speed; this.course = mo.course;
    this.turnInput = mo.turnInput; this.yawRate = mo.yawRate; this.courseOk = mo.courseOk;
    if (ok > 0) this.orkanPush(dt, ok, env);
    if (this.shoveX || this.shoveZ) {
      this.x += this.shoveX * dt; this.z += this.shoveZ * dt;
      const k = Math.exp(-RAM.shoveDecay * dt);
      this.shoveX *= k; this.shoveZ *= k;
      if (Math.abs(this.shoveX) + Math.abs(this.shoveZ) < 0.02) this.shoveX = this.shoveZ = 0;
    }
    // Ohne Segel treibt das Schiff mit dem Wind (im Sturm schneller); Bug und Ruder bleiben, wie sie sind
    if (perf.drift > 0) {
      const d = (0.35 + 1.7 * env.windStrength) * perf.drift * dt;
      this.x += Math.sin(env.windDir) * d;
      this.z += Math.cos(env.windDir) * d;
    }
    // Feuer frisst den Rumpf
    if (this.disabled) this.disabledFor += dt;
    else if (this.fire > 0) {
      this.fire -= dt; if (!this.unsinkable) this.hull -= dt * this.maxHull * 0.012;
      if (enterPhaseCheck(this.sim, this.canDisable, this.disabled)) this.enterPhase();
    }
  }

  /** 4.9.8a-Final: Orkan-Stärke 0 … 1 am Steuer des eigenen Schiffs (0 = keine Orkan-Kräfte; KI-Schiffe bleiben bei 0) */
  orkanHelm = 0;

  /**
   * 4.9.8a-Final: Böen und Wellenkämme drücken das Schiff vom Kurs – Gier-Stoß (zwei langsame Sinus-Züge, gemittelt 0), seitlicher Böendruck
   * und der Hang der Welle (bergab, gedeckelt). Alles stetig und ohne Zufall, damit die Gegenbewegung am Ruder lesbar bleibt.
   */
  private orkanPush(dt: number, k: number, env: SeaEnv) {
    const t = env.time, H = ORKAN_HELM;
    const g = 0.6 * Math.sin(t * 0.17 + 0.7) + 0.4 * Math.sin(t * 0.53 + 2.1);
    const yawMax = maxYawRate(this.cls.L, this.turnMult * (1 - H.rudder * k), this.evoS.turnK, 1, Math.abs(this.speed));
    this.heading += H.yawK * yawMax * k * g * dt;
    const lg = 0.55 * Math.sin(t * 0.29 + 1.9) + 0.45 * Math.sin(t * 0.83);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.x += fz * H.lat * k * lg * dt; this.z -= fx * H.lat * k * lg * dt;
    const e = 2, sx = (env.heightAt(this.x + e, this.z) - env.heightAt(this.x - e, this.z)) / (2 * e);
    const sz = (env.heightAt(this.x, this.z + e) - env.heightAt(this.x, this.z - e)) / (2 * e);
    let px = -sx * H.crest * k, pz = -sz * H.crest * k;
    const m = Math.hypot(px, pz);
    if (m > H.crestMax) { px *= H.crestMax / m; pz *= H.crestMax / m; }
    this.x += px * dt; this.z += pz * dt;
  }

  /**
   * Schiff liegt still (Spieler verlässt das Ruder oder geht an Land): Fahrt auf null und die Interpolationslage auf die
   * aktuelle setzen. Ohne das blieb `prev` eine Logikstufe hinter `x/z/heading` zurück, und die Darstellung sprang mit jedem
   * Bild zwischen alter und neuer Lage hin und her – das Schiff zitterte, solange es nicht gesteuert wurde.
   */
  settle() {
    this.speed = 0;
    this.yawRate = 0;
    this.turnInput = 0;
    this.course = this.heading;
    const pv = this.prev;
    pv.x = this.x; pv.z = this.z; pv.heading = this.heading;
  }

  /**
   * An einen neuen Ort setzen (Titelbild-Schnitt): Lage, Fahrtrichtung und die Federung auf den Wellen beginnen neu, damit nichts
   * nachfedert oder als Schlieren über das Wasser zieht. Die Fahrt bleibt, wie sie ist.
   */
  place(x: number, z: number, heading: number) {
    this.x = x; this.z = z; this.heading = heading;
    this.course = heading; this.courseOk = true;
    this.yawRate = 0; this.turnInput = 0;
    this.prev.x = x; this.prev.z = z; this.prev.heading = heading;
    resetSeaBody(this.sea);
  }

  /** Segel einholen (Festmachen): das gesetzte Tuch fährt auf null, auch wenn das Schiff nicht gesteuert wird */
  furl(dt: number) { stepSailSet(this.sim, 0, dt, crewEffects(this.crewWork * this.moraleK, this.crewFx)); }

  /**
   * Schaden mit Munitionsart; liefert den Rumpfschaden. `zone` 'sail' = die Kugel traf das Tuch (Segel-HP sinken, Rumpf kaum),
   * 'hull' = Rumpf. Kettenkugeln zerfetzen Segel in beiden Zonen am stärksten.
   */
  /**
   * 4.9: Kopie eines geteilten Gegners (MMO): jeder Treffer geht roh (vor Panzerung) an den Shard, der Besitzer verrechnet ihn – hier ändert
   * sich nichts am Leben (das kommt mit dem Schnappschuss). Gesetzt von `world/sharedEntities.ts`.
   */
  netHit: ((base: number, ammo: AmmoId, zone: 'hull' | 'sail', pen: number) => void) | null = null;

  /** 5.0a-3: eigener Schuss oder Angriff – setzt die 10-s-Sperre der Feld-Reparatur zurück (`naval/seaWear.ts`) */
  noteAttack() { this.sim.sinceAct = 0; }

  damage(base: number, ammo: AmmoId, hitLocal: Vector3 | null, zone: 'hull' | 'sail' = 'hull', pen = 1): number {
    if (!this.alive) return 0;
    if (this.unsinkable) {
      if (this.leakWhileSafe && hitLocal && zone === 'hull' && base > 0 && AMMO[ammo].hull >= 0.5 && this.sinking <= 0) this.breach(hitLocal, HULL_DAMAGE.power.kugel);
      return 0;
    }
    if (this.netHit) {
      if (base <= 0 || this.sinking > 0) return 0;
      this.netHit(base, ammo, zone, pen);
      // Rückmeldung (Zahl, Treffer-Effekt): geschätzter Rumpfschaden nach Panzerung und Munition
      return zone === 'hull' ? Math.round(base * (1 - mitigation(this.hullArmor, pen)) * AMMO[ammo].hull) : 0;
    }
    // Enterphase: ein weiterer Treffer ist der Gnadenstoß (bei Schiffen, die nie untergehen, wirkungslos: nur Entern)
    // (die ersten 2 s zählen nicht: Kugeln derselben Breitseite, die noch fliegen, sind kein neuer Treffer)
    // 4.9.8c-3: Kugeln reißen auch am Wrack noch sichtbare Lecks (die Bilge ruht in der Enterphase, das Wrack bleibt enterbar)
    if (this.disabled) {
      if (hitLocal && zone === 'hull' && base > 0 && AMMO[ammo].hull >= 0.5 && this.sinking <= 0) this.breach(hitLocal, HULL_DAMAGE.power.kugel);
      return this.disabledFor < 2 ? 0 : finishingBlow(this.sim, this.noKill) ? base : 0;
    }
    if (this.shield > 0) base *= 1 - this.shieldK;
    if (this.hitCap > 0 && base > this.hitCap) base = this.hitCap;
    // Rumpf-Panzerung: der Durchschlag des Angreifers (Klasse, Kanonen-Ausbau) entscheidet; das Tuch hat keine Panzerung (Segel zerschießen lohnt)
    if (zone === 'hull') base *= 1 - mitigation(this.hullArmor, pen);
    const a = AMMO[ammo];
    const r = applyDamage(this.sim, base, a, zone);
    const hullDmg = r.hull;
    if (a.fire > 0 && Math.random() < 0.6) this.fire = Math.max(this.fire, 8);
    if (hitLocal && a.hull >= 0.5 && zone === 'hull') this.breach(hitLocal, base > 60 ? HULL_DAMAGE.power.schwer : HULL_DAMAGE.power.kugel);
    this.updateSailDamage();
    if (enterPhaseCheck(this.sim, this.canDisable, this.disabled)) this.enterPhase();
    return hullDmg;
  }

  /**
   * Rammstoß oder Eigenschaden bei einer Kollision: `base` Rumpfschaden samt Crew-Schock (`RAM_AMMO`). `armorPen`: Durchschlag gegen die Rumpf-Panzerung
   * (`Infinity` = panzerbrechend, `null` = ohne Panzerung, für den Eigenschaden). Kampfunfähige und unverwundbare Schiffe nehmen keinen Rammschaden.
   */
  ramHit(base: number, armorPen: number | null, hitLocal: Vector3 | null): number {
    if (!this.alive || this.disabled) return 0;
    if (this.unsinkable) {
      if (this.leakWhileSafe && hitLocal && base > 0 && this.sinking <= 0) this.breach(hitLocal, armorPen === null ? HULL_DAMAGE.power.grund : HULL_DAMAGE.power.ramm);
      return 0;
    }
    if (this.netHit) { if (base > 0 && this.sinking <= 0) this.netHit(base, 'kugel', 'hull', armorPen === null ? 0 : Number.isFinite(armorPen) ? armorPen : 12); return Math.round(base * 0.8); }
    if (this.shield > 0) base *= 1 - this.shieldK;
    if (this.hitCap > 0 && base > this.hitCap) base = this.hitCap;
    if (armorPen !== null) base *= 1 - mitigation(this.hullArmor, armorPen);
    const r = applyDamage(this.sim, base, RAM_AMMO, 'hull');
    if (hitLocal) this.breach(hitLocal, armorPen === null ? HULL_DAMAGE.power.grund : HULL_DAMAGE.power.ramm);
    this.updateSailDamage();
    if (enterPhaseCheck(this.sim, this.canDisable, this.disabled)) this.enterPhase();
    return r.hull;
  }

  /**
   * In zwei Hälften zerteilen (nur über `NavalSystem.cataclysmSplit`, das Regeln, Beute und Untergang übernimmt): baut die Hälften aus dem
   * Modell (gleiche Materialien), setzt das Schiff in Brand und blendet die Takelage aus. Liefert false, wenn es schon zerteilt ist.
   */
  splitApart(cut: Exclude<ShipCut, ''>, seed = 1, lift = 0, sections = 2): boolean {
    if (this.split || this.disposed) return false;
    if (cut !== 'sink' && cut !== 'capsize') this.model.rigging.visible = false;
    if (!this.blown) this.fallPlan = [];
    // 4.6J: als Auftrag über 2 – 3 Bilder (pumpShipSplits in SeaWorld.render); bis dahin sinkt das Schiff ganz
    this.split = beginShipSplit(this.model.group, cut, this.cls.L, this.cls.W, this.model.deckY, seed, lift, sections);
    this.fire = 1e9;
    return true;
  }

  /** Masten abgesprengt (Säbel-Sperrfeuer, Blitzsäule, Klingen-Zyklon; 4.6D): bis zu `n` Masten stürzen, die Takelage fällt weg */
  blowMasts(n = 2) {
    if (this.blown || this.disposed) return;
    const masts = this.model.masts;
    if (!masts.length) return;
    this.blown = true;
    audio.mastBreak({ x: this.x, z: this.z });
    const idx = masts.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, Math.min(masts.length, n));
    this.fallPlan = idx.map((i, k) => ({ up: masts[i].up, py: masts[i].pivotY, pz: masts[i].pivotZ ?? masts[i].z, roll: (k % 2 ? -1 : 1) * (Math.random() < 0.5 ? -1 : 1) * (1.1 + Math.random() * 0.5), pitch: (Math.random() - 0.5) * 0.9 }));
    this.model.rigging.visible = false;
    this.fall = 0;
    this.sim.sail.hp = 0;
    this.updateSailDamage();
  }

  /**
   * Verkohlen (Feuerdrache, Blitzsäule; 4.6D): Deck und Rumpf dunkeln ab, `glow` lässt die Wrackteile rot glühen (Sonnen-Schneise).
   * Der Rumpf bekommt dafür einmalig eine eigene Kopie seines Materials (gleiches Programm), sonst färbten sich alle Schiffe mit.
   */
  char(k: number, glow = 0) {
    this.charK = Math.max(this.charK, Math.min(1, k));
    const hull = this.model.hull;
    if (!hull || this.disposed) return;
    if (!this.charMat) {
      const src = hull.material as unknown as Material;
      this.charMat = cloneToon(src) as unknown as Material & { color: Color; emissive?: Color };
      hull.material = this.charMat as unknown as Mesh['material'];
    }
    const m = this.charMat as unknown as { color: Color; emissive?: Color };
    m.color.setRGB(1, 1, 1).multiplyScalar(1 - 0.78 * this.charK);
    if (glow > 0 && m.emissive) m.emissive.setRGB(0.9 * glow, 0.28 * glow, 0.05 * glow);
  }

  /** Löcher in den Rumpf schlagen (Sturmfaust, Blutmond: durchlöchert, 4.6C) – seit 4.9.8c-3 auf den festen Sockeln mit Kataklysmus-Wucht */
  punchHoles(n: number) {
    for (let i = 0; i < n; i++) {
      _hole.set((Math.random() < 0.5 ? -1 : 1) * this.cls.W * 0.5, this.model.deckY * (0.3 + Math.random() * 0.4), (Math.random() - 0.5) * this.cls.L * 0.8);
      this.breach(_hole, HULL_DAMAGE.power.kataklysmus);
    }
  }

  /**
   * 4.9.8c-3: Treffer am Rumpf (Schiffsraum) → nächster Sockel der Seite; ein Folgetreffer steigert die Stufe, ein Treffer auf ein Flickbrett reißt
   * es ab. Liefert den Sockel (−1 = keiner in Reichweite). Kopien geteilter Gegner (MMO) nehmen keine Lecks an (der Besitzer meldet sie).
   */
  breach(local: Vector3, power: number): number {
    if (this.disposed || this.netHit) return -1;
    const i = socketForHit(this.damageSockets, local.x, local.y, local.z);
    if (i < 0) return -1;
    const r = this.hullDamage.hit(i, power);
    if (r !== 'max') this.onBreach?.(i, r, power);
    return i;
  }

  /** 4.9.8c-3: Werft in Ankerglück oder Rettung nach dem Untergang: alle Lecks, Flickbretter, Wasser; Planken wieder voll */
  resetDamage() { this.hullDamage.reset(); this.dip.fill(0); }

  /** Bilge je Logikschritt: Zufluss aus den offenen Lecks (Seegang, Eintauchen, Tiefgang), Pumpe, Obergrenze, Hafenschutz */
  private stepDamage(dt: number, fury: number) {
    const d = this.hullDamage, e = _bilgeEnv, de = this.damageEnv;
    if (!d.levels.some((v) => v > 0) && d.bilge <= 0 && de.pump <= 0) return;
    e.sea = Math.max(fury, de.sea); e.dip = this.dip; e.frozen = de.frozen || this.disabled; e.pump = de.pump; e.cap = de.cap;
    d.step(dt, e);
  }

  /** Der Rumpf hat nichts mehr: Segel in Fetzen, ein bis zwei Masten knicken um, das Schiff brennt (Rauch und Flammen zeichnet die Seewelt) */
  enterPhase() {
    if (this.disabled) return;
    this.disabled = true;
    this.disabledFor = 0;
    this.sim.hull = 1;
    this.sim.sail.hp = 0;
    this.sim.sailSet = 0;
    this.fire = 1e9;
    this.speed *= 0.5;
    this.updateSailDamage();
    const masts = this.model.masts;
    // 1 bis 2 Masten knicken um (ein einziger Mast immer); die Takelage fällt mit weg
    const idx = masts.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, masts.length > 1 && (this.cls.L >= 30 || Math.random() < 0.5) ? 2 : 1);
    this.fallPlan = idx.map((i, k) => {
      const m = masts[i];
      return { up: m.up, py: m.pivotY, pz: m.pivotZ ?? m.z, roll: (k % 2 ? -1 : 1) * (Math.random() < 0.5 ? -1 : 1) * (1.0 + Math.random() * 0.45), pitch: (Math.random() - 0.5) * 0.6 };
    });
    if (this.fallPlan.length) { this.model.rigging.visible = false; audio.mastBreak({ x: this.x, z: this.z }); }
    this.fall = 0;
  }

  /** Maststurz je Bild: die oberen Teile kippen beschleunigt um (Drehpunkt an der Bruchstelle) und schlagen auf */
  private stepFall(frameDt: number) {
    if ((!this.disabled && !this.blown) || this.fall >= 1 || !this.fallPlan.length) return;
    this.fall = Math.min(1, this.fall + frameDt / 1.5);
    const e = this.fall * this.fall;
    for (const f of this.fallPlan) {
      const up = f.up;
      _eu.set(f.pitch * e, 0, f.roll * e);
      up.rotation.copy(_eu);
      _pv.set(0, f.py, f.pz);
      up.position.copy(_pv).sub(_pv.clone().applyEuler(_eu));
    }
    if (this.fall >= 1) this.crashed = true;
  }

  /** Segelschäden an die Darstellung geben: Risse und Ruß im Tuch (Shader `uDmg`) und dunkleres Tuch */
  private updateSailDamage() {
    const dmg = 1 - this.sail;
    for (const s of this.model.sails) {
      const su = s.userData.sailU as SailUniforms | undefined;
      if (su) su.uDmg.value = this.spectral ? Math.max(SPECTRE.tatter, dmg) : dmg;
      const m = s.material as unknown as { color: Color };
      m.color.set(this.look.sail).lerp(_sc.set('#5A4A3A'), dmg * 0.45);
    }
  }

  /**
   * 4.9.8c-4: Rückstoß des `i`-ten offenen Geschützes einer Seite (1 = Backbord +x, −1 = Steuerbord, 0 = Bug), von achtern gezählt –
   * dieselbe Reihenfolge wie die Mündungslisten. Ohne Ausstattung (prozedurale Schiffe) geschieht nichts.
   */
  gunFired(side: number, i: number, at?: Vector3 | null, vel?: Vector3 | null) {
    if (side) this.fireSeq[side > 0 ? 0 : 1]++;
    // 4.9.8c-9: Feuerball aus der Mündung (Schiffs-Effekt), auch ohne Ausstattung
    this.fxRig?.fired(side, i, at, vel);
    const f = this.model.gmFit;
    if (!f) return;
    let k = 0;
    for (const g of f.guns) {
      if (side === 0 ? g.ax !== 'z' : g.ax !== 'x' || g.dir !== side) continue;
      if (k++ === i) { g.t = 1e-4; this.gunsMoving = true; return; }
    }
  }

  /** Rückstoß einer Breitseite (Vorzeichen = feuernde Seite) */
  kick(a: number) {
    this.recoilA = a;
    this.recoilT = 0;
  }

  /** Werft oder Notreparatur: Rumpf und Segel-HP um einen Anteil auffüllen, Feuer löschen */
  repair(frac: number) {
    this.sinkPitch = 0;
    this.sinkRoll = 0;
    this.sim.hull = Math.min(this.maxHull, this.hull + this.maxHull * frac);
    this.sim.sail.hp = Math.min(this.sim.sail.max, this.sim.sail.hp + this.sim.sail.max * frac);
    this.sim.repair = null;
    this.fire = 0;
    this.updateSailDamage();
  }

  /** Reparatur-Absicht (Segeltuch, Holz, Notsegel, Werft). Auf See dauert sie je nach Crew; liefert, ob sie begonnen wurde. */
  requestRepair(intent: SailRepairIntent): boolean {
    const ok = startRepair(this.sim, intent, crewEffects(this.crewWork * this.moraleK, this.crewFx));
    if (ok && intent.material === 'hafen') { this.fire = 0; this.updateSailDamage(); }
    return ok;
  }

  /** Laufende Reparatur auf See vorrücken; liefert das Ergebnis, sobald sie fertig ist (für Meldung und Effekte) */
  tickRepair(dt: number) {
    // 4.93-Audio: Planken vernageln und Wasser schöpfen, solange die Crew repariert (am Schiff, organisch variiert)
    if (this.sim.repair && dt > 0) audio.repair({ x: this.x, z: this.z });
    const r = stepRepair(this.sim, dt);
    if (r) { this.updateSailDamage(); this.onRepaired?.(r); }
    return r;
  }
  /** Wird aufgerufen, wenn eine Reparatur fertig ist (setzt die Welt für Meldung, Ton, Funken) */
  onRepaired: ((r: { sail: number; hull: number }) => void) | null = null;

  /** Enterkraft der Truppen an Bord (ohne Truppen-Pool 1; KI-Schiffe) */
  get boarding(): BoardingStrength { return boardingStrength(this.sim.crew, this.boardingTmp); }
  private boardingTmp: BoardingStrength = { heads: 0, frac: 0, damage: 1, hp: 1 };

  /**
   * 4.9.8c-1: ein fester Logikschritt des Seegangs – die Welt ruft ihn je Logikschritt für jedes aktive Schiff (eigenes, Mitfahrt, Gegner,
   * Flotte). `near` = höchstens `SEA.farDist` vom Spieler: neun Auftriebspunkte, sonst fünf.
   */
  seaStep(dt: number, env: SeaEnv, near = true) {
    this.seaLoop = 0.25;
    this.seaAcc = 0;
    this.stepSea(dt, env, near);
    this.stepDamage(dt, env.fury ?? 0);
  }

  /** Wurde der Seegang schon einmal gerechnet (Logik oder Darstellung)? */
  get seaReady(): boolean { return this.sea.init; }

  /**
   * Lage des Rumpfs zum Logikschritt (Seegang + Zugaben) für Deck, Brücken und Läufer an Bord. Setzt die Matrix neu zusammen, wenn sich das
   * Schiff seit dem Seegang-Schritt bewegt oder gedreht hat (die KI fährt nach dem Seegang): Ort und Kurs sind immer die aktuellen.
   */
  deckMat(): Matrix4 {
    if (this.x !== this.lmX || this.z !== this.lmZ || this.heading !== this.lmH) this.composeLogic();
    return this.logicM;
  }
  private lmX = Number.NaN;
  private lmZ = Number.NaN;
  private lmH = Number.NaN;

  private composeLogic() {
    const c = this.sea.cur, v = this.vis;
    _seaEu.set(c.p + v.dp, this.heading, c.r + c.lean + v.dr, 'YXZ');
    _seaQuat.setFromEuler(_seaEu);
    _seaPos.set(this.x, c.y + v.dy, this.z);
    this.logicM.compose(_seaPos, _seaQuat, _seaOne);
    this.lmX = this.x; this.lmZ = this.z; this.lmH = this.heading;
  }

  private stepSea(dt: number, env: SeaEnv, near: boolean) {
    const L = this.cls.L, W = this.cls.W, n = near ? 9 : 5;
    const x = this.x, z = this.z, h = this.heading;
    seaPoints(x, z, h, L, W, n, _seaPts);
    for (let i = 0; i < n; i++) _seaH[i] = env.heightAt(_seaPts[i * 2], _seaPts[i * 2 + 1]);
    const buoy = seaBuoyancy(_seaH, n, L, W, this.buoy);
    const b = this.sea;
    // Festgemacht oder herangezogen: Seegang klingt ab (Höhe zur ruhigen Wasserlinie, Neigung und Rollen gegen null)
    this.calm += (this.calmTo - this.calm) * Math.min(1, dt * 1.4);
    const calmK = 1 - 0.88 * this.calm;
    // 4.9.8c-3: Wasser im Schiff – tieferer Tiefgang (bis +1,1 m bei 90 %) und Krängung zur Seite der offenen Lecks
    const bilge = this.hullDamage.bilge;
    if (this.floodSeen !== this.hullDamage.version) this.floodLean();
    const tgtY = -BUOY.draft - this.laden - floodDraftOf(bilge) + buoy.heave * (1 - 0.85 * this.calm);
    // Bug hebt sich mit Fahrt (Gleiten), das Heck sackt leicht ein
    const lift = Math.min(1, this.speed / 14);
    // Eintauchen bei hoher Fahrt: steht die anlaufende Welle über der Bug-Wasserlinie, sticht der Bug hinein und nickt tiefer (Punkt 1 = Bug)
    this.bowPlunge = this.sinking > 0 || !b.init ? 0 : bowPlunge(_seaH[1], bowWaterline(b.cur.y, b.cur.p, L), this.speed) * calmK;
    // 4.9.8a-Hotfix: im Orkan legt sich das Schiff tiefer in die Hänge (zusätzlich zu den höheren Wellen)
    const heavy = 1 + ORKAN.heave * (env.fury ?? 0);
    const tgtP = (buoy.pitch * heavy - lift * 0.02 + this.bowPlunge * BUOY.plungePitch) * calmK;
    const tgtR = buoy.roll * heavy * calmK - this.floodSide * HULL_DAMAGE.floodList * Math.min(1, bilge / 90) + this.listing;
    // Kurvenneigung: das Schiff legt sich beim Drehen nach außen
    const lean = -(this.yawRate * 0.22 + this.turnInput * 0.05) * Math.min(1, this.speed / 10);
    stepSeaBody(b, tgtY, tgtP, tgtR, lean, L, dt);
    // Lage zum Logikschritt (Grundlage der Decks): Seegang plus die zuletzt gezeichneten Zugaben (Untergang, Rückstoß)
    this.composeLogic();
    // Eintauchen der offenen Lecks (nur nahe Schiffe): Welle über dem Sockel → mehr Zufluss, kräftigerer Strahl
    if (near && this.hullDamage.openCount() > 0) {
      const d = this.hullDamage, socks = this.damageSockets;
      for (let i = 0; i < d.n; i++) {
        if (!d.levels[i]) { this.dip[i] = 0; continue; }
        const k = socks[i];
        _sw.set(k.x, k.y, k.z).applyMatrix4(this.logicM);
        const over = env.heightAt(_sw.x, _sw.z) - _sw.y;
        this.dip[i] = clamp01((over + 0.25) / 0.6);
      }
    }
  }

  /** Eintauchen des Lecks am Sockel i (0 … 1: Welle über der Bordwand), für Strahlen und Klang */
  dipOf(i: number): number { return this.dip[i] ?? 0; }

  /** Krängung zur Seite mit mehr offenen Lecks (Summe der Stufen je Seite) */
  private floodLean() {
    const d = this.hullDamage;
    let l = 0, all = 0;
    for (let i = 0; i < d.n; i++) { const v = d.levels[i]; if (!v) continue; all += v; l += v * Math.sign(this.damageSockets[i].x); }
    this.floodSide = all ? l / all : 0;
    this.floodSeen = d.version;
  }

  /** Darstellung: auf Wellen setzen, Segel blähen, Flagge flattern, sinken */
  render(alpha: number, env: SeaEnv, night: number, frameDt: number) {
    const x = MathUtils.lerp(this.prev.x, this.x, alpha);
    const z = MathUtils.lerp(this.prev.z, this.z, alpha);
    const h = this.prev.heading + (this.heading - this.prev.heading) * alpha;
    this.pumpLateProps();
    this.stepGmLod(x, z);
    this.stepFall(frameDt);
    this.breachView?.sync(this.hullDamage);
    const fx = Math.sin(h), fz = Math.cos(h);
    this.hullFx.x = x; this.hullFx.z = z; this.hullFx.h = h;
    this.hullFx.speed = this.sinking > 0 ? 0 : clamp01((this.speed - 0.5) / 9);
    // 4.9.8c-1: Seegang aus dem festen 60-Hz-Takt (`seaStep`); ohne Logik (Titelbild, Werft-Vorschau, Bühnen) im selben Takt selbst antreiben
    let sa = alpha;
    this.seaLoop -= frameDt;
    if (this.seaLoop <= 0) {
      this.seaAcc = Math.min(this.seaAcc + frameDt, SEA.step * 8);
      let n = 0;
      while (this.seaAcc >= SEA.step && n < 8) { this.stepSea(SEA.step, env, true); this.seaAcc -= SEA.step; n++; }
      if (!this.sea.init) this.stepSea(SEA.step, env, true);
      sa = this.seaAcc / SEA.step;
    }
    const pose = lerpSeaPose(this.sea, sa, _seaPose);
    const g = this.model.group;
    if (this.sinking > 0) {
      if (this.sinking <= 0.02 && this.sinkPitch === 0) {
        // jedes Wrack geht anders unter: mal sticht der Bug in die Tiefe, mal ragt er in den Himmel
        this.sinkPitch = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.4);
        this.sinkRoll = (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.35);
        // 4.9.8c-3: vollgelaufen legt es sich schwer auf die Seite der Lecks (gleiche Richtung wie die Krängung im Seegang)
        if (this.hullDamage.bilge > 40 && Math.abs(this.floodSide) > 0.05) this.sinkRoll = -Math.sign(this.floodSide) * (0.5 + Math.random() * 0.3);
      }
      this.sinking += frameDt;
      // zerteilte Schiffe kippen über ihre Hälften, nicht als Ganzes
      if (this.split) { this.sinkPitch = 0; this.sinkRoll = 0; }
    }
    const sink = this.sinking > 0 ? this.sinking : 0;
    // erst langsam vollaufen, dann immer schneller wegsacken
    const depth = sink * 0.35 + sink * sink * 0.16;
    const tilt = Math.min(1, sink / 5.5);
    this.recoilT += frameDt;
    const recoil = this.recoilA * Math.exp(-2.4 * this.recoilT) * Math.cos(this.recoilT * 6.5);
    const vis = this.vis;
    vis.dy = -depth; vis.dp = this.sinkPitch * tilt * tilt; vis.dr = this.sinkRoll * tilt - recoil;
    if (this.dive > 0) { divePose(this.dive, this.cls.L, _dive); vis.dy += _dive.y; vis.dp += _dive.p; }
    g.position.set(x, pose.y + vis.dy, z);
    const pitch = pose.p + vis.dp;
    const roll = pose.r + pose.lean + vis.dr;
    g.rotation.set(pitch, h, roll, 'YXZ');
    if (this.split) updateShipSplit(this.split, frameDt);
    // Steuerrad dreht mit dem Ruder: voller Ausschlag etwa 140°, mit leichtem Nachlauf wie beim echten Rad
    this.wheelA += (this.turnInput * 2.4 - this.wheelA) * Math.min(1, frameDt * 7);
    this.model.wheel.rotation.z = this.wheelA;
    // 4.9.8c-4 Ausstattung: Geschütze laufen nach dem Schuss zurück und wieder aus, Hänge-Laternen pendeln gegen Stampfen und Krängen
    const fit = this.model.gmFit;
    if (fit) {
      if (this.gunsMoving) {
        let any = false;
        const end = GUN_RECOIL.back + GUN_RECOIL.home;
        for (const gn of fit.guns) {
          if (gn.t <= 0) continue;
          gn.t += frameDt;
          if (gn.t >= end) gn.t = 0; else any = true;
          const v = gn.base - gn.dir * gunRecoilAt(gn.t);
          if (gn.ax === 'x') gn.obj.position.x = v; else gn.obj.position.z = v;
        }
        this.gunsMoving = any;
      }
      if (fit.swing.length && !this.gmFar) stepHangSwing(fit, frameDt, pitch, roll);
    }
    // Segel: Fahrstufe und Wind
    // Segel wachsen stufenlos mit dem Gashebel (springen nicht mehr zwischen drei Größen)
    // (gesetztes Tuch folgt dem Gashebel so schnell, wie die Crew arbeitet; zerfetztes Tuch hängt kürzer)
    const k = (0.15 + this.sim.sailSet * 0.85) * (0.35 + 0.65 * this.sail), set = this.sim.sailSet, hp = this.sail;
    const wind = env.windStrength;
    const gust = 0.5 + 0.5 * Math.sin(env.time * 0.9 + this.x * 0.01);
    this.ripple += frameDt * (2.2 + wind * 3.5);
    // 4.9.8c-8: Schiffs-Effekt im Tuch (Emissive-Zusatz, kein neues Programm): gerafft leise, gesetzt kräftiger
    const fxGlow = this.spectral ? (_fxTint.setRGB(...SPECTRE.sail), SPECTRE.sailK * (0.8 + 0.2 * Math.sin(env.time * 1.7 + this.x * 0.02))) : this.fxRig ? this.fxRig.sailTint(_fxTint) : 0;
    // 4.9.8c-12: die Unterkante glüht von unten (Uniform `uHem` im Segel-Shader, gleiches Programm)
    const hem = this.spectral ? (_hemTint.setRGB(...SPECTRE.hem), 0.85 + 0.15 * Math.sin(env.time * 2.3 + this.z * 0.02)) : this.fxRig ? this.fxRig.hemTint(_hemTint) : 0;
    for (const s of this.model.sails) {
      // 4.9.8c-11: gestuft reffen – obere Segel zuerst, jedes rollt zur Rah hinauf (Oberkante bleibt, der Fuß steigt)
      const lvl = s.userData.lvl as number | undefined;
      const kk = lvl === undefined ? Math.max(0.15, k) : sailReefK(lvl, set, hp);
      s.scale.set(1, kk, 0.6 + kk * 0.5 + Math.sin(env.time * 2 + ((s.userData.base as number | undefined) ?? 0)) * 0.05);
      if (lvl !== undefined && typeof s.userData.base === 'number') s.position.y = s.userData.base + ((s.userData.sh as number) / 2) * (1 - kk);
      // Windbiegung: Bauch, Wellen und Kantenflattern laufen im Vertex-Shader (render/flags.ts, sailMaterial); hier nur die Uniforms
      const su = s.userData.sailU as SailUniforms | undefined;
      if (!su) continue;
      su.uRip.value = this.ripple;
      if (su.uGoldDay.value > 0) su.uGlow.value = sailGoldGlow(su.uGoldDay.value, night);
      if (su.uHem) su.uHem.value.copy(_hemTint).multiplyScalar(hem);
      su.uGust.value = gust;
      su.uAmp.value = (0.05 + wind * 0.16) * (this.cls.L / 15) * (1.1 - k * 0.5);
      // Stoff-Durchleuchtung: Steht die Sonne hinter dem Tuch, glüht es warm (tiefe Sonne mehr als hohe)
      const m = s.material as unknown as { emissive?: Color; color: Color };
      if (m.emissive && env.sunDir) {
        const sd = env.sunDir;
        const hl = Math.hypot(sd.x, sd.z) || 1;
        const facing = Math.abs((sd.x * fx + sd.z * fz) / hl);
        const sss = (env.sunVis ?? 0) * (0.1 + 0.42 * facing) * (1.15 - Math.min(1, Math.abs(sd.y)) * 0.6) * ((s.userData.sssK as number | undefined) ?? 1);
        m.emissive.copy(m.color).multiplyScalar(sss).lerp(_sc.setRGB(1, 0.62, 0.3), 0.18 * sss);
        // Ebenholz-Tuch: Effektfarbe nur als Schimmer, das Tuch bleibt dunkel (die Goldstickerei leuchtet im Shader)
        const fg = fxGlow * ((s.userData.sssK as number | undefined) === undefined ? 1 : Math.min(1, 0.35 + (s.userData.sssK as number)));
        if (fg > 0) { m.emissive.r += _fxTint.r * fg; m.emissive.g += _fxTint.g * fg; m.emissive.b += _fxTint.b * fg; }
      }
    }
    // Flaggen: scheinbarer Wind (Wetter-Wind minus Fahrtwind) streckt das Tuch und schwenkt es um den Mast; im Gegenlicht glüht das Tuch warm
    for (const f of this.model.flags) {
      updateClothFlag(f, frameDt, h, env.windDir, wind, this.sinking > 0 ? 0 : this.speed);
      if (env.sunDir) {
        const sd = env.sunDir;
        const hl = Math.hypot(sd.x, sd.z) || 1;
        const side = Math.abs((sd.x * fz - sd.z * fx) / hl);
        f.mat.emissive.setScalar((env.sunVis ?? 0) * (0.05 + 0.4 * side) * (1.15 - Math.min(1, Math.abs(sd.y)) * 0.6) * 0.55);
      }
    }
    // Deck: Gischt bei Fahrt in rauer See und Regen machen die Planken dunkel und nass
    this.spray = clamp01(this.spray + frameDt * (Math.min(1, this.speed / 12) * (0.1 + env.windStrength * 0.7) - 0.06));
    const wet = Math.max(this.spray, wetShared.uWet.value * 0.9);
    const dm = this.model.deckMat as unknown as { color: Color };
    dm.color.copy(this.model.deckBase).multiplyScalar((1 - 0.4 * wet) * (1 - 0.75 * this.charK));
    // Laternen: warmes Punktlicht bei Dämmerung und Nacht, leicht flackernd
    const fury = env.fury ?? 0;
    for (let i = 0; i < this.model.lights.length; i++) {
      const l = this.model.lights[i];
      // 4.9.8b-Polish: im Orkan brennen die Laternen zu jeder Uhrzeit; die zweite (Mastkorb) hängt dann als Buglaterne vorn
      const nightK = Math.max(clamp01((night - 0.15) / 0.6), ORKAN_SKY.lampOn * fury);
      l.intensity = nightK * (28 + 7 * Math.sin(env.time * 7.3 + i * 2.1) * Math.sin(env.time * 3.1 + i)) * (this.cls.L / 20) * (1 - ORKAN_SKY.shipLamp * fury);
      // 4.9.8c-8: Nah-Deckelung – die Beleuchtungsstärke an der Spielfigur bleibt unter `SHIP_LIGHT_NEAR.cap` (warm statt weiß ausgebrannt);
      // die Reichweite übers Deck und auf das Wasser bleibt (nur der Nahbereich um die Laterne wird gedämpft)
      if (!Number.isNaN(Ship.figX)) {
        l.getWorldPosition(_lightW);
        const d = Math.max(SHIP_LIGHT_NEAR.minD, Math.hypot(_lightW.x - Ship.figX, _lightW.y - Ship.figY, _lightW.z - Ship.figZ));
        const cap = SHIP_LIGHT_NEAR.cap * Math.pow(d, (l as unknown as { decay: number }).decay ?? 1.4);
        if (l.intensity > cap) l.intensity = cap;
      }
      const spots = i === 1 ? (l.userData.spots as Vector3[] | undefined) : undefined;
      if (spots?.length && !Number.isNaN(Ship.viewX)) {
        // 4.9.8c-4: das zweite Licht steht in der Deck- oder Mast-Laterne, die der Kamera am nächsten ist (Wechsel erst 2 m näher, weich gleitend)
        const dx = Ship.viewX - this.x, dz = Ship.viewZ - this.z, ch = Math.cos(h), sh = Math.sin(h);
        const lx = dx * ch - dz * sh, lz = dx * sh + dz * ch;
        if (spots !== this.deckLampSpots || this.deckLampIdx >= spots.length) { this.deckLampSpots = spots; this.deckLampIdx = -1; }
        let best = this.deckLampIdx < 0 ? 0 : this.deckLampIdx;
        let bd = Math.hypot(spots[best].x - lx, spots[best].z - lz) - 2;
        for (let j = 0; j < spots.length; j++) { const d = Math.hypot(spots[j].x - lx, spots[j].z - lz); if (d < bd) { bd = d; best = j; } }
        const first = this.deckLampIdx < 0;
        this.deckLampIdx = best;
        const base = (l.userData.base ??= spots[best].clone()) as Vector3;
        if (first) base.copy(spots[best]); else base.lerp(spots[best], Math.min(1, frameDt * 3));
      }
      if (i === 1) {
        const base = (l.userData.base ??= l.position.clone()) as Vector3;
        const bk = clamp01(fury);
        l.intensity *= 1 + (ORKAN_SKY.bowK - 1) * bk;
        l.position.set(base.x, base.y + (this.model.deckY + ORKAN_SKY.bowY - base.y) * bk, base.z + (this.cls.L * 0.5 * ORKAN_SKY.bowZ - base.z) * bk);
      }
    }
    // 4.9.8c-6: Schiffs-Effekt – Fahrtwind, Verlöschen beim Untergang, Lichtbögen, Klang
    if (this.fxRig) {
      const st = _fxSt;
      st.heading = h; st.speed = this.speed; st.sinkT = this.sinking; st.storm = Math.max(fury, (env.storm ?? 0) * 0.6); st.dt = frameDt;
      st.visible = !this.previewHidden && g.visible; st.camX = Ship.viewX; st.camZ = Ship.viewZ; st.sail = this.sinking > 0 ? 0 : this.sim.sailSet; st.len = this.cls.L;
      this.fxRig.update(st);
    }
    // Flagge: weht im Vertex-Shader (render/flags.ts), hier nichts zu tun
    for (const l of this.model.lanterns) l.scale.setScalar(((l.userData.flameR as number | undefined) ?? 1) * (0.7 + night * 0.8));
    // Flamme tagsüber gedämpft (sonst brennt sie in der Mittagssonne weiß aus und blüht im Bloom), nachts voll
    CABIN_WINDOW.color.setRGB(0.8, 0.95, 1.2).multiplyScalar(1 - 0.94 * Math.min(1, night * 1.5));
    GLOW_LAMP.color.setRGB(4, 2.4, 0.9).multiplyScalar(0.28 + 0.72 * Math.min(1, night * 1.6));
    for (const w of this.model.windows) w.visible = night > 0.25;
    if (this.previewHidden) for (const [o] of this.hiddenParts) o.visible = false;
  }

  // ---------- Werft-Vorschau (Phase 4.2C) ----------

  private previewHidden = false;
  private disposed = false;
  private hiddenParts: [Object3D, boolean][] = [];

  /**
   * Werft-Vorschau: ein anderes Modell steht an der Stelle dieses Schiffs, darum werden alle Netze des echten Modells unsichtbar und seine Flammen abgemeldet.
   * Die Gruppe selbst und ihre Lichter bleiben unberührt (Lichter nie ausblenden: jede Änderung der Lichtzahl übersetzt alle Materialien neu), die Matrizen
   * laufen weiter (Gangway und Taue am Steg halten ihren Anschluss). `false` stellt alles wieder her.
   */
  setPreviewHidden(hide: boolean) {
    if (this.disposed || hide === this.previewHidden) return;
    this.previewHidden = hide;
    if (hide) {
      this.hiddenParts = [];
      this.model.group.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh || (o as Points).isPoints || (o as Sprite).isSprite) { this.hiddenParts.push([o, o.visible]); o.visible = false; }
      });
      glowHub.removeOwner(this);
      this.fxRig?.disarm();
    } else {
      for (const [o, v] of this.hiddenParts) o.visible = v && !o.userData.cosHidden;
      this.hiddenParts = [];
      this.fxRig?.arm();
      this.glowLights();
    }
  }

  /** Schiff aus der Szene nehmen und seinen Grafikspeicher freigeben */
  dispose() { this.disposed = true; if (this.split && !this.split.ready) cancelShipSplit(this.split); this.fxRig?.dispose(); this.fxRig = null; glowHub.removeOwner(this); disposeObject(this.model.group); this.releaseGm(); }
}
