// Phase 4.6F: das organische Anime-Rig einer Figur. Läuft nach jedem Animationsschritt und legt über den Clip:
// - Anatomie: Statur je Körperbau (Glieder gleichmäßig um ihr Gelenk dicker/dünner, Schulter- und Hüftbreite, Kopfgröße – ohne Scherung),
//   weiche Gelenke (Hals übernimmt einen Teil der Kopfdrehung, oberer Brustkorb einen Teil der Brustdrehung, Unterarm die halbe Handdrehung,
//   das Schlüsselbein hebt sich, wenn der Arm über die Schulter geht), Hände in Haltungen (offen, Faust, Schwertgriff, Steuerrad, Geste).
// - Leben: Atem, Gewichtsverlagerung mit Fuß-Halt, kleine Bewegungen, Blick-Nachführung (Kopf, Hals, Brust, Augen), Kurvenneigen,
//   federnde Landung, Kampf-Bereitschaft, Haltung (Wache, Fischer, Endboss), Fuß-Anpassung an Rampen und Decks, Gesten im Gespräch.
// - Gesicht: Blinzeln, Mimik, Sprechen (Morph-Ziele der Grundfigur), Augen-Leuchten im Erwachen.
// - Stoff und Haar: Feder-Ketten (clothRig.ts) gegen Beine, Rumpf, Kopf und Boden.
// Keine Speicheranforderung je Bild: alle Hilfswerte sind vorab angelegt. Der Clip-Stand wird nach dem Mischer gesichert und vor dem
// nächsten Mischer-Schritt zurückgesetzt – nichts summiert sich auf, auch wenn ein Clip einen Knochen nicht jedes Mal neu setzt.
import { Euler, Object3D, Quaternion, Vector3, type SkinnedMesh } from 'three';
import { SABRE_TUNING, strikeCurve, strikeStep, type SabreMotion } from '../../../data/sabreForms';
import { FREE_HAND, type FingerTune } from '../../../data/heroHandTuned';
import { ARM_RELAX, BUILDS, CARRY_POSE, COMBAT_STANCE, FENCE_POSE, FIGURE_POSE, FOOT_PIN, GAIT_LEAN, HOLD_POSE, RUN_POSTURE, type CombatStance, LEG_CAPS, HAND_BLEND, HAND_POSES, LIFE, RIG_BONES, ROT_BUDGET, type BuildId, type ExpressionId, type FigurePose, type HandPoseId, type RigBone, type StanceId } from '../../../data/characterRig';
import { BodyLife, type LifeInput } from './bodyLife';
import { MOCAP_TUNING } from '../../../data/mocap496b';
import { FaceMixer, morphMap, NCH } from './faceRig';
import { ClothRig, type ChainKind, type ClothLayout } from './clothRig';
import { addCapsule, addSphere, makeColliders } from './springChain';
import { CharacterSockets, type SocketMeasures } from './characterSockets';

const IDS = Object.keys(RIG_BONES) as RigBone[];
const NB = IDS.length;
const I = Object.fromEntries(IDS.map((b, i) => [b, i])) as Record<RigBone, number>;
/** Knochen der Ersatzfigur aus Bausteinen (KayKit-Namen, wie three.js sie bereinigt) */
const BLOCK: Partial<Record<RigBone, string>> = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  upperArmL: 'upperarml', lowerArmL: 'lowerarml', handL: 'wristl', upperArmR: 'upperarmr', lowerArmR: 'lowerarmr', handR: 'wristr',
  upperLegL: 'upperlegl', lowerLegL: 'lowerlegl', footL: 'footl', toesL: 'toesl', upperLegR: 'upperlegr', lowerLegR: 'lowerlegr', footR: 'footr', toesR: 'toesr',
};
/** Vom Clip bewegte Knochen: werden nach dem Mischer gesichert und vor dem nächsten Schritt zurückgesetzt */
const ANIMATED: RigBone[] = ['hips', 'spine', 'chest', 'head', 'upperArmL', 'lowerArmL', 'handL', 'upperArmR', 'lowerArmR', 'handR', 'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR'];
const ANIM_IDX = ANIMATED.map((b) => I[b]);
/** Gelenkkette für die Statur: Eltern je Knochen (Weltumfang = Produkt) */
const PARENT: Partial<Record<RigBone, RigBone>> = {
  spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck',
  shoulderL: 'upperChest', upperArmL: 'shoulderL', lowerArmL: 'upperArmL', handL: 'lowerArmL',
  shoulderR: 'upperChest', upperArmR: 'shoulderR', lowerArmR: 'upperArmR', handR: 'lowerArmR',
  upperLegL: 'hips', lowerLegL: 'upperLegL', footL: 'lowerLegL', upperLegR: 'hips', lowerLegR: 'upperLegR', footR: 'lowerLegR',
};
const FINGERS = ['Index', 'Middle', 'Ring', 'Little', 'Thumb'] as const;
/** Hände mit einem einzigen Fingergelenk: Anteil der Beugung des zweiten Glieds und Obergrenze (rad) */
const ONE_JOINT_K = 0.55, ONE_JOINT_MAX = 1.95;
/** Daumen der Meshy-Hand: ein Gelenk am Handknochen, das um eine Achse (`THUMB_SEG.ax`) vor die Finger dreht; Winkel = Summe der Daumenbeugung × K */
const THUMB_K = 0.5;
const D2R_T = Math.PI / 180;
const _eT = new Euler();
/**
 * Fit-Studio: Griff in die 16 Fingerwerte schreiben. Die Meshy-Hand liest nur die Mittelfinger-Werte (Glieder 4 … 6) und die Summe des Daumens
 * (12 … 14, × THUMB_K); `spread` neigt die eine Fingerkette seitlich (Wert 7). Alle Eingaben in Grad.
 */
function applyFingerTune(t: FingerTune, out: Float32Array) {
  out[4] = t.curl[0] * D2R_T; out[5] = t.curl[1] * D2R_T; out[6] = t.curl[2] * D2R_T; out[7] = t.spread * D2R_T;
  out[12] = (t.thumb * D2R_T) / THUMB_K; out[13] = 0; out[14] = 0;
}
/** Meshy-Hand: Fingergelenk mit Ruhe-Drehung und Beugeachse (Knochenraum), dazu die beiden ergänzten Glieder (falls vorhanden) */
interface OneJoint { rest: Quaternion; ax: Vector3; side: Vector3 | null; segs: [Object3D, Object3D] | null; thumb: { bone: Object3D; ax: Vector3 } | null }
/** Haltungen, in denen eine Hand etwas umschließt (Griff, Faust, Steuerrad) */
const HOLD_POSES: ReadonlySet<HandPoseId> = new Set<HandPoseId>(['griff', 'faust', 'steuer']);

const AX_X = 0, AX_Y = 1, AX_Z = 2;
const _q = new Quaternion(), _q2 = new Quaternion(), _q3 = new Quaternion(), _qd = new Quaternion(), _qi = new Quaternion(), _qb = new Quaternion();
const _v = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _v4 = new Vector3(), _v5 = new Vector3();
const _s = new Vector3();
const _fx = new Vector3(), _fy = new Vector3();
/** Rechenwerte der Halte-Schicht (eigene, damit `aim` sie nicht überschreibt) */
const _hA = new Vector3(), _hB = new Vector3(), _hC = new Vector3(), _hT = new Vector3(), _hP = new Vector3(), _hU = new Vector3(), _hV = new Vector3(), _hD = new Vector3();
const _hx = new Vector3(), _hy = new Vector3(), _hz = new Vector3(), _hS = new Vector3();
const _hq = new Quaternion(), _hq2 = new Quaternion(), _hsave = [new Quaternion(), new Quaternion(), new Quaternion()];
const _gM = new Vector3(), _gT = new Vector3(), _gP = new Vector3(), _gD = new Vector3(), _gU = new Vector3(), _gV = new Vector3(), _gW = new Vector3();
const _pG = new Vector3(), _pS = new Vector3(), _pT = new Vector3(), _pE = new Vector3(), _pR = new Vector3(), _pQ = new Quaternion(), _pQ2 = new Quaternion(), _pX = new Vector3(), _pSc = new Vector3(), _gO = new Vector3(), _gK = new Vector3();
const _cA = new Vector3(), _cN = new Vector3(), _cU = new Vector3(), _cV = new Vector3(), _cP = new Vector3(), _cT = new Vector3();
type GuardSet = { fight: GuardPose; rest: GuardPose };
type GuardPose = { down: number; fwd: number; side: number; blade: readonly number[] };
/** Block C2.5: Kampfpose zur gehaltenen Waffe (rechts bzw. links); Zweihänder und Säbel haben eigene Schichten */
const stanceOf = (r: Object3D | null, l: Object3D | null): CombatStance | null => {
  const o = r ?? l;
  if (!o) return null;
  const id = o.userData.heroWeapon;
  if (id === 'w_doppelklinge') return COMBAT_STANCE.doppel;
  if (id === 'w_saebel') return COMBAT_STANCE.saebel;
  if (id === 'w_cestus' || id === 'w_schlagring') return COMBAT_STANCE.faust;
  if ((r ?? l)!.userData.carryFlat || l?.userData.carryFlat) return COMBAT_STANCE.buch;
  if (typeof o.userData.carryLen === 'number') return (o.userData.carryLen as number) >= COMBAT_STANCE.longStaff ? COMBAT_STANCE.grossstab : COMBAT_STANCE.fokus;
  return null;
};
const guardOf = (id: unknown): GuardSet | null => (id === 'w_grossschwert' || id === 'w_langschwert' ? HOLD_POSE.guard[id] : null);
/** Wert auf ±m begrenzen (4.6G: Budget der Zusatz-Drehungen) */
const cap = (x: number, m: number) => (x > m ? m : x < -m ? -m : x);
const IDQ = new Quaternion();
/** 4.9.8b-Polish: Radius der Rumpf-Kapsel (m, Grundfigur) – Brustkorb der Hero-Figur ≈ 0,15 m halbe Breite, Arme laufen davor */
const TORSO_R = 0.13;
/** Halte-Art eines gehaltenen Teils: 1 Stab/Zepter (`carryLen`), 2 Buch (`carryFlat`), sonst 0 */
const kindOf = (o: Object3D | undefined, v: boolean) => (!v || !o ? 0 : typeof o.userData.carryLen === 'number' ? 1 : o.userData.carryFlat ? 2 : 0);

/** Was das Rig von der Figur braucht */
export interface RigHost { holder: Object3D; rig: Object3D }

export interface RigOptions {
  seed: number;
  cloth?: ClothLayout | null;
  measures?: SocketMeasures | null;
  /** Gesichtsnetze mit Morph-Zielen (teilen sich ein Gewichtsfeld) */
  face?: SkinnedMesh[];
}

/**
 * Detailstufen nach Abstand zum Betrachter (m): bis `full` alles (Fuß-Anpassung, Stoff in jedem Schritt), bis `mid` Stoff im halben Takt,
 * bis `life` nur Atem, Blick und Gesicht (Stoff ruht in seiner Ruhelage), darüber nur noch das Gesicht.
 */
const LOD = { full: Math.min(LIFE.foot.range, 22), mid: 48, life: 90 } as const;
/** Körperknochen in Eltern-vor-Kind-Reihenfolge: gezielt aufgefrischt statt der ganzen Figur (Finger, Ketten, Netze, Ausrüstung bleiben) */
const BODY_ORDER: RigBone[] = ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'shoulderL', 'upperArmL', 'lowerArmL', 'shoulderR', 'upperArmR', 'lowerArmR', 'upperLegL', 'lowerLegL', 'footL', 'upperLegR', 'lowerLegR', 'footR'];
const BODY_IDX = BODY_ORDER.map((b) => I[b]);

export class CharacterRig {
  /** Prüfungen: Halte-Zahlen zum Nachstellen im laufenden Spiel (dieselbe Tabelle wie `HOLD_POSE`) */
  static readonly holdPose = HOLD_POSE;
  static readonly combatStance = COMBAT_STANCE;
  static readonly figurePoses = FIGURE_POSE;
  static readonly fencePose = FENCE_POSE;
  /** Alle Figuren teilen Wind (Welt, m/s) und Betrachter (Kamera) */
  static readonly wind = new Vector3();
  static readonly viewer = new Vector3();
  static viewerOn = false;
  /** Detail-Faktor der Grafikstufe auf die Entfernungen der Detailstufen (Niedrig ≈ 0,5, Hoch 1, Max 1,3) */
  static detail = 1;

  readonly life: BodyLife;
  readonly face: FaceMixer;
  readonly sockets: CharacterSockets;
  readonly cloth: ClothRig | null;
  readonly colliders = makeColliders(12, 2);
  private readonly b: (Object3D | null)[] = new Array(NB).fill(null);
  private readonly restQ: Quaternion[] = [];
  private readonly restP: Vector3[] = [];
  private readonly baseP: Vector3[] = [];
  /** Achsen der Figur (X links, Y oben, Z vorn) im Ruheraum jedes Knochens */
  private readonly ax = new Float32Array(NB * 9);
  private readonly snapQ: Quaternion[] = [];
  private readonly snapHips = new Vector3();
  private snapped = false;
  /** Zuletzt gesetzte Bank-Drehung der Skelett-Wurzel */
  private readonly host: RigHost;
  private readonly fingerB: { l: (Object3D | null)[]; r: (Object3D | null)[] } = { l: [], r: [] };
  private readonly oneJoint: { l: OneJoint | null; r: OneJoint | null } = { l: null, r: null };
  /** Fit-Studio: Griff je Hand, solange eine nachgestellte Waffe sichtbar darin liegt (null = Haltung aus `HAND_POSES`) */
  private readonly tuneF: { l: FingerTune | null; r: FingerTune | null } = { l: null, r: null };
  /** Fit-Studio: Handgelenk-Drehung in den Achsen der Halterung (im Knochenraum der Hand), aktiv je Seite */
  private readonly wristQ = { l: new Quaternion(), r: new Quaternion() };
  private readonly wristOn = { l: false, r: false };
  private readonly hand = {
    l: { from: new Float32Array(16), to: new Float32Array(16), cur: new Float32Array(16), t: 1, id: 'offen' as HandPoseId, dirty: true },
    r: { from: new Float32Array(16), to: new Float32Array(16), cur: new Float32Array(16), t: 1, id: 'offen' as HandPoseId, dirty: true },
  };
  /** Unterarm-Achse im Handraum und Armachse im Oberarmraum (für Drehungs-Verteilung und Schlüsselbein) */
  private readonly forearmAx = [new Vector3(1, 0, 0), new Vector3(-1, 0, 0)];
  /** 3B-Abschluss: Waffenhalterungen der Hände (Halte-Schicht) und Einblendung je Seite (l, r) */
  private slots: { l: Object3D | null; r: Object3D | null } = { l: null, r: null };
  private readonly holdW = [0, 0];
  /** Block C2.5: Einblendung der Zweihand-Wachhaltung (rechte Hand vor der Körpermitte) */
  /**
   * 6.0: Last in den Händen (Kistenträger): `k` Anteil der Arme, `u` 0 = steht am Ablageplatz (`s…`, Welt, Mitte der Last), 1 = vor der Brust;
   * `half`/`hh` halbe Breite und Höhe. Ergebnis `x…yaw` = Mitte und Drehung der Last im Raum des Halters (die Darstellung hängt sie dort ein).
   */
  readonly carry = { k: 0, u: 0, half: 0.24, hh: 0.22, sx: 0, sy: 0, sz: 0, syaw: 0, x: 0, y: 1.1, z: 0.42, yaw: 0 };
  private carryDrop = 0;
  private guardW = 0;
  /** Block C2.5: Einblendung der Kampfpose je Waffenart, Kauern daraus (m), Wirkhand (Seite und vorige Handhaltung) */
  private stanceW = 0;
  private stanceDrop = 0;
  private stancePh = 0;
  private stanceHand: 'l' | 'r' | null = null;
  private stanceHandPrev: HandPoseId = 'offen';
  /** Art der Haltung je Seite (Prüfungen): 0 keine, 1 Stab, 2 Buch, 3 Zweihand-Griff (linke Hand am Griff der rechten Waffe) */
  readonly holdKind = [0, 0];
  /** 6.0: die linke Hand hält gerade den Griff eines Zweihänders */
  private twoGrip = false;
  private faceInf: number[] | null = null;
  private morph: Int16Array | null = null;
  private readonly lifeIn: LifeInput = { speed: 0, turn: 0, accel: 0, grounded: true, busy: false, hasLook: false, lookYaw: 0, lookPitch: 0, ready: 0 };
  private readonly look = new Vector3();
  private lookOn = false;
  /** 4.9.8b: eigenes Blick-Profil (Stadtbewohner: Kopf und Hals tragen fast alles, Seitenwinkel hart begrenzt); null = Spielfigur-Standard */
  private gaze: { share: { spine: number; chest: number; upperChest: number; neck: number; head: number }; yawMax: number } | null = null;
  setGaze(p: { share: { spine: number; chest: number; upperChest: number; neck: number; head: number }; yawMax: number } | null) { this.gaze = p; }
  private readyK = 0;
  /** Bodenabtastung für die Füße (Welt): Höhe unter (x, z) bei einer Läuferhöhe y; null = flacher Boden */
  ground: ((x: number, z: number, y: number) => number) | null = null;
  private readonly footOff = new Float32Array(2);
  private readonly footPitch = new Float32Array(2);
  private readonly ankle = [new Vector3(), new Vector3()];
  private readonly knee = [new Vector3(), new Vector3()];
  private readonly footQ = [new Quaternion(), new Quaternion()];
  private readonly legLen0: number;
  private build: BuildId = 'athletisch';
  private chestOut = 0;
  private chin = 0;
  private gestureT = 0;
  private gestureU = -1;
  private gestureDur = 1;
  private gestureSide = 0;
  private gestureK = 0.6;
  private gestureN = 0;
  /** Figur ist in der Luft (Sprung, Fall) */
  grounded = true;
  /** Ein Clip mit eigener Ganzkörperbewegung läuft (setzt die Figur) */
  busy = false;
  /** 4.6G: ein ruhiger Stand-Clip läuft (Arme dürfen natürlich hängen; setzt die Figur) */
  relaxClip = false;
  /** 4.9.6b: ein echter Mocap-Clip läuft (0/1, Ziel); `mocapK` blendet weich – konkurrierende Stand-/Lauf-/Arm-Haltungen weichen bis auf `rigKeep` */
  mocapWant = 0;
  private mocapK = 0;
  /**
   * 4.9.6c-3: ein Stand-/Lauf-Clip aus `MOCAP_CLIP_TRUE` läuft (0/1, Ziel; setzt die Figur). Dann behalten oberer Brustkorb, Hals und Schlüsselbeine
   * die Drehungen des Clips (vorher überschrieb das Rig sie mit der Ruhelage: Arme 15° abgespreizt, Haltungs-Korrekturen des Rumpfs verloren) und
   * die Sprint-Vorlage der ganzen Figur weicht bis auf `rigKeep` (der Clip trägt seine Vorlage selbst). Bei 0 rechnet das Rig exakt wie vorher.
   */
  clipTrueWant = 0;
  private ctK = 0;
  /** Anteil der konkurrierenden prozeduralen Haltungen (1 = KayKit, `rigKeep` = voller Mocap) */
  private mk = 1;
  get mocapShare() { return this.mocapK; }
  /** 4.9.5b Abschluss-Lauf: Körperumfang der Hero-Formschlüssel (Gewicht + ½ Hüfte + 0,4 Statur, ≥ 0) – die Arme hängen weiter außen */
  bulk = 0;
  /** Mantel oder Jacke: die Arme brauchen etwas Luft (setzt die Figur) */
  coatOn = false;
  /** Einblendung der entspannten Arme (0 … 1) */
  private relaxK = 0;
  /** Zähler für Prüfungen: wie oft ein Drehbudget gegriffen hat */
  budgetHits = 0;
  /** Zusätzliche Vorlage des Oberkörpers (rad, + = nach vorn), z. B. aufrechter Gang */
  extraPitch = 0;
  /** 5.0a-2: seitliches Gegenlehnen (Rollen des Schiffs, Sturm), Bogenmaß um die Blickachse der Wirbelsäule (Richtung siehe `crewDeck.ts`) */
  extraRoll = 0;
  /** 4.9.6e-Fix: Lauf-Vorlage – Ziel (rad, + vorn) und Gewicht 0 … 1, setzt die Figur je Bild (`gaitLeanTarget`) */
  leanTarget = 0;
  leanW = 0;
  /** gemittelte Neigung Hüfte → Hals des Clips (rad; NaN = neu messen) und die laufende Korrektur über Wirbelsäule und Brust (rad) */
  private leanClip = NaN;
  leanCorr = 0;
  /** Clip-Vorlage (rad, nur Prüfungen) */
  get leanOfClip() { return this.leanClip; }
  /** 4.9.8b-Polish: gemittelte Lende (Hüfte → Brust) und oberer Rumpf (Brust → Hals) des Clips (rad) und die Begradigung oben (rad) */
  private lumbarClip = NaN;
  private upperClip = NaN;
  upperCorr = 0;
  /** 4.9.8b-Polish: Blick-Ausgleich des Kopfs im Laufen (rad, + = nach unten) */
  headCorr = 0;
  /**
   * 4.9.8b-Polish: Schrittweite der Lauf-Clips (1 = Clip). Die Figur läuft schneller, als der Clip bei natürlichem Takt schreitet – statt den
   * ganzen Clip zu beschleunigen (Arme und Beine im Zeitraffer, 233 Schritte/min im Joggen), streckt das Rig den Oberschenkel-Schwung um seine
   * Mitte im Schrittzyklus (`strideMean`, je Clip gemessen). Setzt die Figur je Bild (`strideWant`), weich nachgeführt.
   */
  strideWant = 1;
  private strideK = 1;
  readonly strideMean: [Quaternion, Quaternion] = [new Quaternion(), new Quaternion()];
  strideOn = false;
  /** 4.9.8b-Polish: Füße im ruhigen Stand fest (0/1, setzt die Figur: ruhiger Stand-Clip); Anker im Halter-Raum */
  pinWant = 0;
  private pinW = 0;
  private pinOn = false;
  private readonly pinA = [new Vector3(), new Vector3()];
  private readonly pinQ = [new Quaternion(), new Quaternion()];
  private readonly pinHip = new Vector3();
  /** Fußdrift im festen Stand (nur Prüfungen): Weite des Ausgleichs der Hüfte (m) */
  get pinShare() { return this.pinW; }
  /** 4.9.8b-Polish: Zweihand-Wache auch unter Mocap (eigene Ruhe-/Kampf-Mischung: 1 = tiefe Wache) */
  private guardRest = 1;
  /**
   * 4.6I: Kino-Pose der Ultimate-Regie (`graphics/ultimateCinematics.ts`, Akt 1): Einblendung k (0 … 1), Kauern (m), Vorlage (rad, + vorn),
   * Blick nach oben (rad), Drehung der Brust (rad, + links). Liegt über Clip und Leben, eigene Grenzen (nicht im Budget des Alltags).
   */
  readonly cine = { k: 0, crouch: 0, lean: 0, look: 0, twist: 0 };
  /**
   * 4.93B-1: asymmetrische Korsaren-Fechthaltung des Säbels (0 … 1): seitlich gedreht, federnde Knie wie auf schwankendem Deck, die rechte
   * Hand hält den Säbel tief nach hinten unten, die linke balanciert aus; `sprint` (0 … 1): Oberkörper nach vorn, die Klinge tief nachgezogen
   */
  readonly fence = { k: 0, sprint: 0 };
  private fencePh = 0;
  private fenceDrop = 0;
  /**
   * 4.93B-1-Overhaul: Ganzkörper-Bewegung des laufenden Säbel-Hiebs (`SABRE_MOTION`; u = Anteil der Angriffsdauer): Hüft-Eindrehung,
   * Schulter-Ausholen (Torsion), Oberkörper-Neigung, Seitenneigung, Arm, Knie-Federung und Schritt-Vorstoß – über Clip und Fechthaltung
   */
  readonly strike = { m: null as SabreMotion | null, u: 0 };
  private strikeDrop = 0;
  private strikeFwd = 0;
  /** Zahl der Bilder mit aktiver Schlag-Schicht (Prüfungen) */
  strikeFrames = 0;
  /** 4.6G.2: Haltung des Geschlechts (FIGURE_POSE) */
  private figure: FigurePose = FIGURE_POSE.male;
  /** Einblendung des Kontraposts (0 … 1), Seite des Standbeins (±1), Gang-Anteil (0 … 1) und Schrittphase (−1 … 1) */
  private contraK = 0;
  private contraSide = 1;
  private walkK = 0;
  private swing = 0;
  /** Zähler für die Prüfungen: ungültige Werte, die das Rig abgefangen hat */
  nanGuards = 0;
  /** Augen-Leuchten (0 … 1) für die Figur (Iris-Material) */
  get glow() { return this.face.glow; }

  constructor(host: RigHost, opts: RigOptions) {
    this.host = host;
    this.life = new BodyLife(opts.seed);
    this.face = new FaceMixer(Math.floor(opts.seed * 1000) + 17);
    const root = host.rig;
    for (let i = 0; i < NB; i++) this.b[i] = root.getObjectByName(RIG_BONES[IDS[i]]) ?? (BLOCK[IDS[i]] ? root.getObjectByName(BLOCK[IDS[i]]!) ?? null : null);
    host.holder.updateWorldMatrix(true, true);
    host.holder.getWorldQuaternion(_q2).invert();
    for (let i = 0; i < NB; i++) {
      const bn = this.b[i];
      this.restQ.push(bn ? bn.quaternion.clone() : new Quaternion());
      this.restP.push(bn ? bn.position.clone() : new Vector3());
      this.baseP.push(bn ? bn.position.clone() : new Vector3());
      this.snapQ.push(new Quaternion());
      if (!bn) continue;
      // Ruhe-Drehung relativ zur Figur → Achsen der Figur im Knochenraum
      bn.getWorldQuaternion(_q).premultiply(_q2).invert();
      _v.set(1, 0, 0).applyQuaternion(_q).toArray(this.ax, i * 9);
      _v.set(0, 1, 0).applyQuaternion(_q).toArray(this.ax, i * 9 + 3);
      _v.set(0, 0, 1).applyQuaternion(_q).toArray(this.ax, i * 9 + 6);
    }
    for (const s of ['l', 'r'] as const) {
      const S = s === 'l' ? 'L' : 'R';
      for (const f of FINGERS) for (let j = 1; j <= 3; j++) this.fingerB[s].push(root.getObjectByName(`J_Bip_${S}_${f}${j}`) ?? null);
      const mid = root.getObjectByName(`J_Bip_${S}_Middle1`);
      if (mid && mid.position.lengthSq() > 1e-10) this.forearmAx[s === 'l' ? 0 : 1].copy(mid.position).normalize();
      // Hand mit einem einzigen Fingergelenk (Meshy-Körper): Ruhe-Drehung behalten; Beugeachse quer über die Handfläche = −Z der Figur im
      // Knochenraum (die Figur schaut nach +Z, die Handfläche in Ruhelage nach unten: so schließen sich die Finger zur Handfläche)
      if (mid && !root.getObjectByName(`J_Bip_${S}_Middle2`)) {
        mid.getWorldQuaternion(_q).premultiply(_q2).invert();
        // 4.9.5b 3B: zwei Fingerglieder, die das Laden der Meshy-Haut zur Laufzeit ergänzt (`J_Bip_*_Middle1_2/_3`): echte Faust statt starrem Brett
        const segs = [root.getObjectByName(`J_Bip_${S}_Middle1_2`) ?? null, root.getObjectByName(`J_Bip_${S}_Middle1_3`) ?? null] as const;
        const th = root.getObjectByName(`J_Bip_${S}_ThumbM`), ta = th?.userData.thumbAx as number[] | undefined;
        this.oneJoint[s] = {
          // Fit-Studio: Neige-Achse = Handflächen-Normale (oben der Figur in Ruhelage)
          rest: mid.quaternion.clone(), ax: new Vector3(0, 0, -1).applyQuaternion(_q), side: new Vector3(0, 1, 0).applyQuaternion(_q), segs: segs[0] && segs[1] ? [segs[0], segs[1]] : null,
          thumb: th && ta ? { bone: th, ax: new Vector3().fromArray(ta).normalize() } : null,
        };
      }
      for (const k of ['from', 'to', 'cur'] as const) {
        if (this.oneJoint[s] && !this.oneJoint[s]!.segs) this.hand[s][k].fill(0);
        else this.poseInto('offen', this.hand[s][k]);
      }
    }
    this.slots = { l: root.getObjectByName('handslotl') ?? null, r: root.getObjectByName('handslotr') ?? null };
    const hp = this.b[I.hips]?.parent;
    if (hp) {
      hp.getWorldQuaternion(_q).premultiply(_q2).invert();
      _v.set(1, 0, 0).applyQuaternion(_q).toArray(this.hipAx, 0);
      _v.set(0, 1, 0).applyQuaternion(_q).toArray(this.hipAx, 3);
      _v.set(0, 0, 1).applyQuaternion(_q).toArray(this.hipAx, 6);
    }
    const ul = this.b[I.upperLegL], ll = this.b[I.lowerLegL];
    this.legLen0 = ul && ll ? ul.getWorldPosition(_v).distanceTo(ll.getWorldPosition(_v2)) / Math.max(1e-6, host.holder.getWorldScale(_v3).x) : 0.4;
    this.cloth = opts.cloth ? new ClothRig(root, opts.cloth, this.colliders) : null;
    this.headBall = opts.cloth?.headBall ?? null;
    this.sockets = new CharacterSockets(host.holder, root, opts.measures ?? null);
    if (opts.face?.length) this.attachFace(opts.face);
  }
  private readonly headBall: [number, number, number, number] | null;
  /** Achsen der Figur (X, Y) im Raum des Hüft-Elternknotens */
  private readonly hipAx = new Float32Array(9);

  // ---------- Einstellungen ----------

  /** Gesichtsnetze verbinden: alle teilen ein Gewichtsfeld; Kanäle über die Namen der Morph-Ziele */
  attachFace(meshes: SkinnedMesh[]) {
    const first = meshes.find((m) => m.morphTargetInfluences?.length);
    if (!first) return;
    const inf = first.morphTargetInfluences!;
    for (const m of meshes) if (m.morphTargetInfluences && m.morphTargetInfluences.length === inf.length) m.morphTargetInfluences = inf;
    this.faceInf = inf;
    this.morph = morphMap(first.morphTargetDictionary);
  }

  /** Anzahl der gefundenen Mimik-Kanäle (Prüfung) */
  get faceChannels() { let n = 0; if (this.morph) for (let i = 0; i < NCH; i++) if (this.morph[i] >= 0) n++; return n; }

  /** Statur anwenden: Umfang je Glied, Schulter- und Hüftbreite, Kopfgröße, Haltung */
  setBuild(id: BuildId) {
    const B = BUILDS[id] ?? BUILDS.athletisch;
    this.build = id;
    this.chestOut = B.chestOut;
    this.chin = B.chin;
    const G = new Float32Array(NB).fill(1);
    const set = (k: RigBone, v: number) => { G[I[k]] = v; };
    set('hips', B.girth.hips); set('spine', B.girth.spine); set('chest', B.girth.chest); set('upperChest', B.girth.chest * B.girth.upperChest);
    set('neck', B.girth.neck); set('head', B.head);
    for (const s of ['L', 'R'] as const) {
      set(`shoulder${s}`, B.girth.chest * B.girth.upperChest);
      set(`upperArm${s}`, B.girth.upperArm); set(`lowerArm${s}`, B.girth.lowerArm); set(`hand${s}`, 1);
      set(`upperLeg${s}`, B.girth.upperLeg); set(`lowerLeg${s}`, B.girth.lowerLeg); set(`foot${s}`, 1);
    }
    for (let i = 0; i < NB; i++) {
      const bn = this.b[i];
      if (!bn) continue;
      const id2 = IDS[i];
      const p = PARENT[id2];
      if (id2 === 'eyeL' || id2 === 'eyeR' || id2 === 'toesL' || id2 === 'toesR') continue;
      const gp = p ? G[I[p]] : 1;
      bn.scale.setScalar(G[i] / gp);
      // Gelenk bleibt am Platz (Weg zum Elternknochen gegen dessen Umfang ausgleichen); Schultern und Hüftgelenke rücken mit der Breite
      const P0 = this.restP[i];
      const out = this.baseP[i].copy(P0).multiplyScalar(1 / gp);
      // Schulterbreite: Schlüsselbein-Ansatz und Schlüsselbein-Länge (Weg zum Oberarm) wachsen seitlich mit
      const wide = id2 === 'shoulderL' || id2 === 'shoulderR' || id2 === 'upperArmL' || id2 === 'upperArmR' ? B.shoulders : id2 === 'upperLegL' || id2 === 'upperLegR' ? B.hips : 1;
      if (p && wide !== 1) {
        const pi = I[p], ax = this.ax;
        _v.set(ax[pi * 9], ax[pi * 9 + 1], ax[pi * 9 + 2]);
        out.addScaledVector(_v, (_v.dot(P0) * (wide - 1)) / gp);
      }
      if (id2 !== 'hips') bn.position.copy(out);
    }
  }

  get buildId() { return this.build; }

  setStance(id: StanceId) { this.life.stance = id; }
  /** 4.6G.2: Haltung je Geschlecht (Kontrapost, Hüftschwung, Arme, Schultern) */
  setFigure(g: 'male' | 'female') { this.figure = FIGURE_POSE[g] ?? FIGURE_POSE.male; }
  get figurePose() { return this.figure; }
  setBreath(k: number) { this.life.breathK = Math.max(0.3, Math.min(2, k)); }
  setMood(id: ExpressionId, k = 1) { this.face.setMood(id, k); }
  setTraits(eyes?: string, brows?: string, mouth?: string) { this.face.setTraits(eyes, brows, mouth); }

  /** Blickziel in Welt (null = geradeaus) */
  lookAt(x: number | null, y = 0, z = 0) {
    if (x === null || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) { this.lookOn = false; return; }
    this.look.set(x, y, z);
    this.lookOn = true;
  }

  setReady(k: number) { this.readyK = k; }

  /** Bewegung aus dem Logikschritt: Drehtempo (rad/s), Tempo (m/s), Beschleunigung (m/s²) */
  motion(turn: number, speed: number, accel: number) {
    const i = this.lifeIn;
    i.turn = Number.isFinite(turn) ? turn : 0;
    i.speed = Number.isFinite(speed) ? speed : 0;
    i.accel = Number.isFinite(accel) ? accel : 0;
  }

  /** Landung nach Sprung oder Sturz (Aufprall m/s): Knie federn ein, Stoff schwingt nach */
  land(impact: number) {
    this.life.land(impact);
    if (impact > 3) this.cloth?.kick(0, -Math.min(6, impact * 0.6), 0);
  }

  /** Stoß auf Stoff und Haar (Welt, m/s) */
  kick(vx: number, vy: number, vz: number) { this.cloth?.kick(vx, vy, vz); }
  /** Druckwelle (Welt) auf Stoff und Haar */
  blast(x: number, y: number, z: number, radius: number, strength: number) { this.cloth?.blast(x, y, z, radius, strength); }

  /** Sprechen (Mund und Gesten) für sec Sekunden; gesture = Neigung zu gestikulieren (0 … 1) */
  talk(sec: number, gesture = 0.6) { this.face.talk(sec); this.gestureK = gesture; if (sec <= 0) this.gestureU = -1; }

  /** Handhaltung einer Seite weich wechseln */
  setHand(side: 'l' | 'r', id: HandPoseId, instant = false) {
    const h = this.hand[side];
    if (h.id === id && !instant) return;
    h.id = id;
    h.from.set(h.cur);
    // 4.9.5b 3B-Abschluss: auch die Meshy-Hand (drei Glieder + Daumen) liegt frei in der entspannten C-Form der Haltung (vorher gestreckt)
    // – eine Hand mit nur einem Fingergelenk ohne ergänzte Glieder bleibt gestreckt (ein starres Brett würde sonst abknicken)
    if (this.oneJoint[side] && !this.oneJoint[side]!.segs && !HOLD_POSES.has(id)) h.to.fill(0);
    // 4.9.5b Abschluss-Lauf: die freie Meshy-Hand (drei Glieder) liegt in der deutlicheren C-Form `locker` (die VRoid-Haltung `offen` war fast gestreckt)
    else {
      const pose = id === 'offen' && this.oneJoint[side]?.segs ? 'locker' : id;
      this.poseInto(pose, h.to);
      // Fit-Studio: nachgestellter Waffengriff bzw. freie Hand (nur die Meshy-Hand mit drei Gliedern)
      const t = this.oneJoint[side]?.segs ? this.tuneF[side] ?? (pose === 'locker' ? FREE_HAND : null) : null;
      if (t) applyFingerTune(t, h.to);
    }
    h.t = instant ? 1 : 0;
    if (instant) h.cur.set(h.to);
    h.dirty = true;
  }
  handPose(side: 'l' | 'r') { return this.hand[side].id; }

  /**
   * Fit-Studio: Griff einer nachgestellten Waffe (null = keiner) – die Figur ruft es bei jedem Halten, Wegstecken und Ziehen vor `setHand`.
   * Wirkt nur an der Meshy-Hand; das Handgelenk dreht nach der Halte-Schicht (Achsen der Halterung `handslotr/l`).
   */
  setHandTune(side: 'l' | 'r', t: FingerTune | null) {
    if (this.tuneF[side] === t) return;
    this.tuneF[side] = t;
    const w = t?.wrist, slot = this.slots[side];
    this.wristOn[side] = !!(w && slot && this.oneJoint[side] && (w[0] || w[1] || w[2]));
    if (this.wristOn[side]) {
      // Drehung in den Achsen der Halterung, ausgedrückt im Raum des Handknochens (Halterung = Kind der Hand): q_s · R · q_s⁻¹
      _q.setFromEuler(_eT.set(w![0] * D2R_T, w![1] * D2R_T, w![2] * D2R_T));
      this.wristQ[side].copy(slot!.quaternion).multiply(_q).multiply(_q2.copy(slot!.quaternion).invert());
    }
    // Ziel neu rechnen (gleiche Haltung, neuer Griff)
    const h = this.hand[side], id = h.id;
    h.id = '' as HandPoseId;
    this.setHand(side, id);
  }

  private poseInto(id: HandPoseId, out: Float32Array) {
    const p = HAND_POSES[id] ?? HAND_POSES.offen;
    for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) out[f * 4 + k] = p.fingers[f][k];
    for (let k = 0; k < 4; k++) out[16 - 4 + k] = p.thumb[k];
  }

  /** Welche Ketten schwingen (Kleidung, die die Figur trägt) */
  setWorn(kind: ChainKind, on: boolean) { this.cloth?.setWorn(kind, on); }

  // ---------- je Schritt ----------

  /** Vor dem Mischer: Clip-Stand des letzten Schritts wiederherstellen (alles vom Rig Gesetzte fällt weg) */
  restore() {
    if (!this.snapped) return;
    for (let k = 0; k < ANIM_IDX.length; k++) { const i = ANIM_IDX[k], bn = this.b[i]; if (bn) bn.quaternion.copy(this.snapQ[i]); }
    const hips = this.b[I.hips];
    if (hips) hips.position.copy(this.snapHips);
  }

  /** Nach dem Mischer: Clip-Stand sichern */
  snapshot() {
    for (let k = 0; k < ANIM_IDX.length; k++) { const i = ANIM_IDX[k], bn = this.b[i]; if (bn) this.snapQ[i].copy(bn.quaternion); }
    const hips = this.b[I.hips];
    if (hips) this.snapHips.copy(hips.position);
    this.snapped = true;
  }

  /** Zusatz-Drehung auf ihr Budget begrenzen (zählt Treffer für die Prüfungen) */
  private budget(x: number, m: number) {
    if (x > m || x < -m) this.budgetHits++;
    return cap(x, m);
  }

  /** Einblendung der entspannten Arme (Prüfungen) */
  get armRelax() { return this.relaxK; }

  /** Drehung um eine Achse der Figur im Ruheraum des Knochens (hinten anmultipliziert) */
  private rot(i: number, axis: number, angle: number) {
    const bn = this.b[i];
    if (!bn || angle === 0 || !Number.isFinite(angle)) return;
    const o = i * 9 + axis * 3;
    _v.set(this.ax[o], this.ax[o + 1], this.ax[o + 2]);
    bn.quaternion.multiply(_q.setFromAxisAngle(_v, angle));
  }

  /** Drehung um eine Achse der Figur als eigene Quaternion (Knochenraum) */
  private axisQ(i: number, axis: number, angle: number, out: Quaternion) {
    const o = i * 9 + axis * 3;
    _v.set(this.ax[o], this.ax[o + 1], this.ax[o + 2]);
    return out.setFromAxisAngle(_v, angle);
  }

  /**
   * Alle Schichten anwenden (nach Mischer und Gang-Dämpfung). dt in Sekunden.
   * Gibt das Augen-Leuchten zurück (die Figur färbt die Iris).
   */
  /** Weltmatrizen der Körperknochen auffrischen (Eltern zuerst); die Kette über der Hüfte (Halter, Wurzel) einmal von oben */
  private refreshBody() {
    const hips = this.b[I.hips];
    if (!hips?.parent) { this.host.rig.updateMatrixWorld(true); return; }
    hips.parent.updateWorldMatrix(true, false);
    for (let k = 0; k < BODY_IDX.length; k++) {
      const bn = this.b[BODY_IDX[k]];
      if (!bn || !bn.parent) continue;
      bn.updateMatrix();
      bn.matrixWorld.multiplyMatrices(bn.parent.matrixWorld, bn.matrix);
    }
  }

  private clothSkip = 0;

  apply(dt: number) {
    if (!(dt > 0)) return;
    const holder = this.host.holder, rig = this.host.rig;
    holder.updateWorldMatrix(true, false);
    // Entfernung zum Betrachter: ferne Figuren rechnen weniger (siehe LOD)
    let dist = 0;
    if (CharacterRig.viewerOn) dist = _v4.setFromMatrixPosition(holder.matrixWorld).distanceTo(CharacterRig.viewer);
    const dk = CharacterRig.detail;
    const near = dist < LOD.life * dk, mid = dist < LOD.mid * dk, full = dist < LOD.full * dk;
    // 4.9.8b-Polish: Schrittweite der Lauf-Clips zuerst – alle folgenden Schichten (Füße, Vorlage) sehen den gestreckten Schritt
    this.strideK += (this.strideWant - this.strideK) * Math.min(1, dt * 6);
    if (this.strideOn && mid && (this.strideK > 1.002 || this.strideK < 0.998)) this.strideLayer(this.strideK);
    // Clip-Stand der Körperknochen frisch (nur in der Nähe: Fuß-Anpassung, Schlüsselbein, Blick vom Kopf aus); weiter weg genügt das letzte Bild
    if (mid) this.refreshBody();
    const inp = this.lifeIn;
    inp.grounded = this.grounded;
    inp.busy = this.busy;
    inp.ready = this.readyK;
    // Blickziel relativ zur Figur (vom Kopf aus)
    inp.hasLook = false;
    const head = this.b[I.head];
    holder.matrixWorld.decompose(_v5, _q2, _s);
    const hs = _s.x;
    // 4.9.6e-Fix: Lauf-Vorlage gemessen statt geschätzt – Neigung Hüfte → Hals im frischen Clip-Stand (Figurenraum, + vorn), über den
    // Schrittzyklus gemittelt (das Wippen des Clips bleibt); Wirbelsäule und Brust tragen nur die Differenz zum Ziel, die Beine bleiben senkrecht
    let leanWant = 0, upperWant = 0;
    const lh = this.b[I.hips], ln = this.b[I.neck];
    if (near && mid && this.grounded && this.leanW > 0 && lh && ln) {
      _v3.setFromMatrixPosition(ln.matrixWorld).sub(_v2.setFromMatrixPosition(lh.matrixWorld)).applyQuaternion(_qi.copy(_q2).invert());
      const L = Math.atan2(_v3.z, _v3.y);
      this.leanClip = Number.isFinite(this.leanClip) ? this.leanClip + (L - this.leanClip) * Math.min(1, dt * GAIT_LEAN.follow) : L;
      const d = (this.leanTarget - this.leanClip) * GAIT_LEAN.gain;
      leanWant = (d > GAIT_LEAN.maxUp ? GAIT_LEAN.maxUp : d < -GAIT_LEAN.maxBack ? -GAIT_LEAN.maxBack : d) * this.leanW;
      // 4.9.8b-Polish: Hohlkreuz – Lende (Hüfte → Brust) und oberer Rumpf (Brust → Hals) getrennt gemittelt; der obere folgt der Lende
      const lc = this.b[I.chest];
      if (lc) {
        _v4.setFromMatrixPosition(lc.matrixWorld);
        _v.copy(_v4).sub(_v2).applyQuaternion(_qi);
        _v4.sub(_v2.setFromMatrixPosition(ln.matrixWorld)).negate().applyQuaternion(_qi);
        const lo = Math.atan2(_v.z, _v.y), hi = Math.atan2(_v4.z, _v4.y), kf = Math.min(1, dt * RUN_POSTURE.follow);
        this.lumbarClip = Number.isFinite(this.lumbarClip) ? this.lumbarClip + (lo - this.lumbarClip) * kf : lo;
        this.upperClip = Number.isFinite(this.upperClip) ? this.upperClip + (hi - this.upperClip) * kf : hi;
        const u = this.lumbarClip - this.upperClip;
        upperWant = (u > RUN_POSTURE.maxUpper ? RUN_POSTURE.maxUpper : u < -RUN_POSTURE.maxUpper ? -RUN_POSTURE.maxUpper : u) * this.leanW;
      }
    } else { this.leanClip = NaN; this.lumbarClip = NaN; this.upperClip = NaN; }
    this.leanCorr += (leanWant - this.leanCorr) * Math.min(1, dt * GAIT_LEAN.rate);
    this.upperCorr += (upperWant - this.upperCorr) * Math.min(1, dt * GAIT_LEAN.rate);
    if (this.lookOn && head && near) {
      _v3.copy(this.look).sub(_v2.setFromMatrixPosition(head.matrixWorld));
      _v3.applyQuaternion(_qi.copy(_q2).invert());
      const h = Math.hypot(_v3.x, _v3.z);
      if (h > 0.05) {
        inp.hasLook = true;
        inp.lookYaw = Math.atan2(_v3.x, _v3.z);
        inp.lookPitch = Math.atan2(_v3.y, h);
        const gz = this.gaze;
        if (gz) inp.lookYaw = inp.lookYaw > gz.yawMax ? gz.yawMax : inp.lookYaw < -gz.yawMax ? -gz.yawMax : inp.lookYaw;
      }
    }
    const o = this.life.update(dt, inp);
    // 4.9.6b: unter Mocap tragen Atem, Gewicht, Kauern und Vorlage nur noch einen Rest; Blick, Kurvenneigung und Landung bleiben
    this.mocapK += (this.mocapWant - this.mocapK) * Math.min(1, dt * MOCAP_TUNING.rigBlend);
    const mk = (this.mk = 1 - this.mocapK * (1 - MOCAP_TUNING.rigKeep));
    const ctW = this.clipTrueWant < this.mocapWant ? this.clipTrueWant : this.mocapWant;
    this.ctK += (ctW - this.ctK) * Math.min(1, dt * MOCAP_TUNING.rigBlend);
    if (this.ctK < 1e-4) this.ctK = 0; else if (this.ctK > 1 - 1e-4) this.ctK = 1;
    if (mk < 0.999) {
      o.hipX *= mk; o.hipRoll *= mk; o.counterRoll *= mk; o.crouch *= mk; o.chestFwd *= mk; o.chestPitch *= mk;
      o.armL *= mk; o.armR *= mk; o.shoulders *= mk; o.guard *= mk; o.chin *= mk;
    }
    if (o.saccade && Math.random() < 0.6) this.face.blink.trigger();
    // Kurvenneigen: die ganze Figur kippt um die Füße (wirkt ab dem nächsten Durchlauf); 4.6G: begrenzt (bis 17° wirkte sie wie umgeweht).
    // 4.9.6e-Fix: keine Vorlage mehr über das Kippen der ganzen Figur (Beine schräg, Ruck beim Anlaufen) – die Lauf-Vorlage sitzt in
    // Wirbelsäule und Brust (`leanCorr`)
    if (near) rig.rotation.set(0, 0, -cap(o.bankRoll, ROT_BUDGET.bankRoll));
    else rig.rotation.set(0, 0, 0);
    // Füße für die Beinführung merken (Clip-Stand nach der Gang-Dämpfung)
    const feetOn = full && this.grounded && inp.speed < 4.5;
    if (feetOn) for (let s = 0; s < 2; s++) {
      const ft = this.b[s ? I.footR : I.footL], kn = this.b[s ? I.lowerLegR : I.lowerLegL];
      if (!ft || !kn) continue;
      ft.matrixWorld.decompose(this.ankle[s], this.footQ[s], _s);
      this.knee[s].setFromMatrixPosition(kn.matrixWorld);
    }
    // 4.9.8b-Polish: Füße im ruhigen Stand fest – Anker im Halter-Raum (beim Einblenden aus dem Clip-Stand), die Hüfte trägt die Verlagerung
    const pinOk = feetOn && this.pinWant > 0.5 && inp.speed < FOOT_PIN.maxSpeed;
    if (pinOk && !this.pinOn && this.pinW < 0.02) {
      _qi.copy(_q2).invert();
      for (let s = 0; s < 2; s++) { holder.worldToLocal(this.pinA[s].copy(this.ankle[s])); this.pinQ[s].copy(_qi).multiply(this.footQ[s]); }
      this.pinOn = true;
    }
    this.pinW += ((pinOk && this.pinOn ? 1 : 0) - this.pinW) * Math.min(1, dt * (pinOk ? FOOT_PIN.in : FOOT_PIN.out));
    if (!pinOk && this.pinW < 0.02) { this.pinOn = false; this.pinW = 0; }
    this.pinHip.set(0, 0, 0);
    if (feetOn && this.pinOn && this.pinW > 0.001) {
      const w = this.pinW;
      for (let s = 0; s < 2; s++) {
        _v.copy(this.pinA[s]).applyMatrix4(holder.matrixWorld);
        this.pinHip.x += (_v.x - this.ankle[s].x) * 0.5; this.pinHip.z += (_v.z - this.ankle[s].z) * 0.5;
        this.ankle[s].lerp(_v, w);
        _q.copy(_q2).multiply(this.pinQ[s]);
        this.footQ[s].slerp(_q, w);
      }
      this.pinHip.multiplyScalar(w);
    }
    let fresh = false;
    if (near) {
      this.figureStep(dt, inp.speed, holder);
      this.bodyLayers(dt, o);
      this.cineLayer();
      this.fenceLayer(dt);
      this.strikeLayer();
      this.holdLayer(dt);
      this.stanceLayer(dt);
      this.carryBody();
      // Fit-Studio: Handgelenk der nachgestellten Waffe (nach der Halte-Schicht, die Hand ist ein Clip-Knochen und wird je Schritt zurückgesetzt)
      if (this.wristOn.l) this.b[I.handL]?.quaternion.multiply(this.wristQ.l);
      if (this.wristOn.r) this.b[I.handR]?.quaternion.multiply(this.wristQ.r);
      // Hüfte: Pendeln, Kauern, Landung, Bodenausgleich – danach die Beine zu den gemerkten Füßen führen
      const hips = this.b[I.hips];
      let drop = 0;
      if (feetOn && this.ground) drop = this.sampleFeet(dt);
      else { this.footOff[0] *= 0.8; this.footOff[1] *= 0.8; this.footPitch[0] *= 0.8; this.footPitch[1] *= 0.8; }
      const dy = -o.crouch - this.cine.k * this.cine.crouch - this.fenceDrop - this.strikeDrop - this.stanceDrop - this.carryDrop + o.landDip + drop;
      const fw = this.strikeFwd;
      if (hips && hips.parent && (Math.abs(o.hipX) > 1e-4 || Math.abs(dy) > 1e-4 || Math.abs(fw) > 1e-4)) {
        // im Raum des Hüft-Elternknotens (Achsen der Figur aus der Ruhelage): ohne Weltmatrizen, nichts summiert sich auf
        // 4.93B-1-Overhaul: dazu der Schritt-Vorstoß nach vorn – die Füße bleiben stehen (Beinführung), das vordere Knie fängt den Ausfall ab
        const a = this.hipAx, u = this.posUnit(hips);
        hips.position.x += (a[0] * o.hipX + a[3] * dy + a[6] * fw) * u;
        hips.position.y += (a[1] * o.hipX + a[4] * dy + a[7] * fw) * u;
        hips.position.z += (a[2] * o.hipX + a[5] * dy + a[8] * fw) * u;
      }
      // 4.9.8b-Polish: Gegenbewegung der Hüfte zu den festen Füßen (Welt → Raum des Hüft-Elternknotens, affin über zwei Punkte)
      if (hips && hips.parent && this.pinHip.lengthSq() > 1e-10) {
        hips.parent.worldToLocal(_v4.set(0, 0, 0));
        hips.parent.worldToLocal(_v5.copy(this.pinHip));
        hips.position.add(_v5.sub(_v4));
      }
      // 4.6G.2: Kontrapost und Hüftschwung (weiblich) über das Pendeln der Hüfte; die Fußführung danach hält die Füße am Boden
      const fp = this.figure;
      const hipRoll = o.hipRoll * fp.sway + this.contraK * fp.contra * this.contraSide + this.walkK * fp.walkRoll * this.swing;
      this.rot(I.hips, AX_Z, this.budget(hipRoll, ROT_BUDGET.spineRoll * 1.6));
      if (this.walkK > 0.01 && fp.walkYaw) this.rot(I.hips, AX_Y, this.walkK * fp.walkYaw * this.swing);
      if (mid) { this.refreshBody(); fresh = true; }
      if (feetOn) this.legs(_q2, hs);
    }
    if (this.carry.k > 0.001) this.carryArms(near, mid);
    this.hands(dt);
    this.faceStep(dt);
    // Stoff und Haar: nah in jedem Schritt, mittlere Entfernung im halben Takt, weiter weg in Ruhelage
    const cl = this.cloth;
    if (cl) {
      if (mid) {
        this.clothSkip = full ? 0 : this.clothSkip + 1;
        if (full || (this.clothSkip & 1) === 0) {
          if (!fresh) this.refreshBody();
          this.fillColliders(holder);
          cl.update(full ? dt : dt * 2, CharacterRig.wind.x, CharacterRig.wind.z);
        }
      } else cl.snap();
    }
    void rig;
  }

  /**
   * 4.6G.2: Schrittphase aus den Knien (vorderes gegen hinteres Knie entlang der Blickrichtung, −1 … 1) und Gang-Anteil aus dem Tempo; im ruhigen
   * Stand blendet der Kontrapost ein (Standbein wechselt mit dem Pendeln der Hüfte). Ohne Speicheranforderung, nur nah an der Kamera.
   */
  private figureStep(dt: number, speed: number, holder: Object3D) {
    const fp = this.figure;
    if (!fp.contra && !fp.walkYaw) { this.contraK = 0; this.walkK = 0; return; }
    const kl = this.b[I.lowerLegL], kr = this.b[I.lowerLegR];
    const k = Math.min(1, dt * 6);
    const walking = (this.grounded && !this.busy ? Math.min(1, Math.max(0, (speed - 0.4) / 1.4)) * (speed < 6 ? 1 : 0.5) : 0) * this.mk;
    this.walkK += (walking - this.walkK) * k;
    if (kl && kr && this.walkK > 0.01) {
      const e = holder.matrixWorld.elements;
      const fl = Math.hypot(e[8], e[9], e[10]) || 1;
      _v.setFromMatrixPosition(kl.matrixWorld).sub(_v2.setFromMatrixPosition(kr.matrixWorld));
      const d = (_v.x * e[8] + _v.y * e[9] + _v.z * e[10]) / fl;
      const sw = d / Math.max(1e-4, this.legLen0 * (Math.hypot(e[0], e[1], e[2]) || 1) * 0.9);
      this.swing += ((sw > 1 ? 1 : sw < -1 ? -1 : sw) - this.swing) * Math.min(1, dt * 18);
    } else this.swing *= 0.9;
    const calm = this.relaxClip && !this.busy && this.readyK < 0.5 && this.walkK < 0.2 ? this.mk : 0;
    this.contraK += (calm - this.contraK) * Math.min(1, dt * 1.6);
    // Standbein wechselt selten (mit dem langsamen Pendeln), nie mitten im Schritt
    if (this.contraK < 0.05) this.contraSide = this.swing >= 0 ? 1 : -1;
  }

  /** Oberkörper, Kopf, Arme: Gelenk-Verteilung, Atem, Blick, Haltung, kleine Bewegungen, Gesten */
  private bodyLayers(dt: number, o: ReturnType<BodyLife['update']>) {
    const S = LIFE.spread, sh = this.gaze ? this.gaze.share : LIFE.look.share;
    const b = this.b;
    // Brust → oberer Brustkorb: ein Teil der Clip-Biegung wandert eine Etage höher (keine Knickstelle unter den Schultern)
    const ch = b[I.chest], uc = b[I.upperChest];
    if (ch && uc) {
      // 4.9.6c-3: unter einem Stand-/Lauf-Clip (`ctK`) keine Umverteilung – der Clip dreht den oberen Brustkorb selbst
      const ct = this.ctK, su = S.upperChest * (1 - ct);
      _qd.copy(this.restQ[I.chest]).invert().multiply(ch.quaternion); // D
      _q3.copy(IDQ).slerp(_qd, su); // D^s
      ch.quaternion.copy(this.restQ[I.chest]).multiply(_q.copy(IDQ).slerp(_qd, 1 - su));
      _qb.copy(this.restQ[I.upperChest]);
      if (ct > 0) _qb.slerp(uc.quaternion, ct);
      uc.quaternion.copy(_q3).multiply(_qb);
      uc.position.copy(this.baseP[I.upperChest]);
      // Atem: Brustkorb hebt sich und kippt leicht zurück
      const ui = I.upperChest, ax = this.ax;
      _v.set(ax[ui * 9 + 3], ax[ui * 9 + 4], ax[ui * 9 + 5]);
      const unit = this.posUnit(uc);
      uc.position.addScaledVector(_v, o.chestLift * unit);
      // 4.6G: jede Summe aus Atem, Blick, Haltung und Vorlage hat ihr Budget (ROT_BUDGET) – sonst verdrehte Korkenzieher-Posen
      this.rot(ui, AX_X, this.budget(o.chestPitch + (o.chestFwd - this.chestOut) * 0.4 + o.lookPitch * -sh.upperChest, ROT_BUDGET.upperChestPitch));
      // Fix 2: Lauf-Vorlage außerhalb des Alltags-Budgets (eigene Grenze `GAIT_LEAN.maxBack/maxUp`)
      if (this.leanCorr !== 0) this.rot(ui, AX_X, this.leanCorr * GAIT_LEAN.split[2]);
      this.rot(ui, AX_Y, this.budget(o.lookYaw * sh.upperChest, ROT_BUDGET.upperChestYaw));
    }
    // Wirbelsäule und Brust: Blickanteil, Gegenbewegung zur Hüfte, Vorlage (Bereitschaft, Landung)
    const fp = this.figure;
    const contra = this.contraK * fp.contra * this.contraSide * fp.contraCounter;
    this.rot(I.spine, AX_Z, this.budget(o.counterRoll * 0.6 * fp.sway - contra * 0.6, ROT_BUDGET.spineRoll));
    // 5.0a-2: Gegenlehnen an Deck außerhalb des Alltags-Budgets (die Crew begrenzt es selbst)
    if (this.extraRoll !== 0) this.rot(I.spine, AX_Z, this.extraRoll * 0.6);
    this.rot(I.spine, AX_X, this.budget((o.chestFwd - this.chestOut) * 0.35 + o.landLean * 0.6 - o.lookPitch * sh.spine + this.extraPitch * 0.55, ROT_BUDGET.spinePitch));
    if (this.leanCorr !== 0) this.rot(I.spine, AX_X, this.leanCorr * GAIT_LEAN.split[0]);
    // 4.9.8b-Polish: Hohlkreuz begradigen – die Lende gibt die Hälfte zurück, die Brust kippt um den ganzen Betrag vor (Summe der Vorlage bleibt)
    if (this.upperCorr !== 0) this.rot(I.spine, AX_X, -this.upperCorr * 0.5);
    this.rot(I.spine, AX_Y, this.budget(o.lookYaw * sh.spine, ROT_BUDGET.spineYaw));
    this.rot(I.chest, AX_Z, this.budget(o.counterRoll * 0.4 * fp.sway - contra * 0.4, ROT_BUDGET.chestRoll));
    if (this.extraRoll !== 0) this.rot(I.chest, AX_Z, this.extraRoll * 0.4);
    if (this.walkK > 0.01 && fp.walkCounter) this.rot(I.chest, AX_Y, -this.walkK * fp.walkCounter * this.swing);
    this.rot(I.chest, AX_X, this.budget((o.chestFwd - this.chestOut) * 0.25 + o.landLean * 0.4 - o.lookPitch * sh.chest + this.extraPitch * 0.45, ROT_BUDGET.chestPitch));
    if (this.leanCorr !== 0) this.rot(I.chest, AX_X, this.leanCorr * GAIT_LEAN.split[1]);
    if (this.upperCorr !== 0) this.rot(I.chest, AX_X, this.upperCorr);
    this.rot(I.chest, AX_Y, this.budget(o.lookYaw * sh.chest, ROT_BUDGET.chestYaw));
    // Block C2.5: Kontrapost – offener Brustkorb und kleine Drehung zum Standbein (der Hals dreht zur Hälfte zurück, der Blick bleibt vorn)
    const cK = this.contraK;
    if (cK > 0.01) {
      this.rot(I.upperChest, AX_X, -cK * fp.chestOpen);
      this.rot(I.chest, AX_Y, cK * fp.torsoYaw * this.contraSide);
      this.rot(I.neck, AX_Y, -cK * fp.torsoYaw * this.contraSide * 0.5);
    }
    // Kopf → Hals: Teil der Kopfdrehung im Hals (weicher Nacken statt Knick am Schädelansatz)
    const nk = b[I.neck], hd = b[I.head];
    if (nk && hd) {
      const Hr = this.restQ[I.head], ct = this.ctK, sn = S.neck * (1 - ct);
      _qd.copy(Hr).invert().multiply(hd.quaternion); // D
      _q3.copy(IDQ).slerp(_qd, sn); // D^s
      // Hals = N_ruhe · (H_ruhe · D^s · H_ruhe⁻¹), Kopf = H_ruhe · D^(1−s); 4.9.6c-3: unter Stand-/Lauf-Clips Hals und Kopf aus dem Clip
      _qb.copy(this.restQ[I.neck]);
      if (ct > 0) _qb.slerp(nk.quaternion, ct);
      nk.quaternion.copy(_qb).multiply(_q.copy(Hr).multiply(_q3).multiply(_qi.copy(Hr).invert()));
      // Fix 2: eigener Hilfswert – `_q2` trägt die Drehung des Halters bis zur Beinführung (`legs`), hier überschrieben verdrehte sie die Füße
      hd.quaternion.copy(Hr).multiply(_q.copy(IDQ).slerp(_qd, 1 - sn));
      this.rot(I.neck, AX_Y, this.budget(o.lookYaw * sh.neck, ROT_BUDGET.neckYaw));
      this.rot(I.neck, AX_X, this.budget(-o.lookPitch * sh.neck, ROT_BUDGET.neckPitch));
      // Fix 2: beim Laufen Kinn hoch – der Blick geht nach vorn statt zu Boden
      if (this.leanW > 0) this.rot(I.neck, AX_X, -this.leanW * GAIT_LEAN.neckBack);
    }
    // Gesten im Gespräch: Nicken
    const g = this.gesture(dt, o.idleK);
    this.rot(I.head, AX_Y, this.budget(o.lookYaw * sh.head + o.headYaw, ROT_BUDGET.headYaw));
    this.rot(I.head, AX_X, this.budget(-o.lookPitch * sh.head + o.headPitch + (this.chin + o.chin + fp.chin) + g.nod, ROT_BUDGET.headPitch));
    // 4.9.8b-Polish: im Laufen schaut der Kopf geradeaus (gemessen: Neigung der Kopf-Z-Achse nach allen Rumpf-Schichten), Hals und Kopf teilen
    if (this.leanW > 0.01 && nk && hd) {
      this.refreshBody();
      const R = RUN_POSTURE;
      _v.set(0, 0, 1).transformDirection(hd.matrixWorld);
      const pitch = Math.asin(_v.y > 1 ? 1 : _v.y < -1 ? -1 : _v.y) * 57.29578;
      const err = ((pitch - (R.headDeg - R.headDown)) * Math.PI) / 180;
      const want = (err > R.maxHead ? R.maxHead : err < -R.maxHead ? -R.maxHead : err) * this.leanW;
      this.headCorr += (want - this.headCorr) * Math.min(1, dt * R.headRate);
      this.rot(I.neck, AX_X, this.headCorr * R.headSplit[0]);
      this.rot(I.head, AX_X, this.headCorr * R.headSplit[1]);
    } else this.headCorr *= 0.85;
    // 4.6G: entspannte Arme im Stand – Frontalebene der Figur (Weltachsen des Halters)
    const relaxOn = this.relaxClip && !this.busy && this.readyK < 0.5;
    this.relaxK += ((relaxOn ? this.mk : 0) - this.relaxK) * Math.min(1, dt * ARM_RELAX.speed);
    if (this.relaxK > 0.01) {
      const e = this.host.holder.matrixWorld.elements;
      _fx.set(e[0], e[1], e[2]).normalize();
      _fy.set(e[4], e[5], e[6]).normalize();
    }
    // Schlüsselbeine: heben sich mit dem Atem und wenn der Arm über die Schulter geht; der Oberarm behält seine Richtung
    for (let s = 0; s < 2; s++) {
      const si = s ? I.shoulderR : I.shoulderL, ui = s ? I.upperArmR : I.upperArmL, li = s ? I.lowerArmR : I.lowerArmL;
      const cl = b[si], ua = b[ui], la = b[li];
      if (!ua) continue;
      let lift = o.shoulderLift + o.shoulders + fp.shoulders;
      if (la) {
        _v2.setFromMatrixPosition(ua.matrixWorld);
        _v3.setFromMatrixPosition(la.matrixWorld).sub(_v2);
        const len = _v3.length();
        if (len > 1e-5) {
          const elev = Math.acos(Math.max(-1, Math.min(1, -_v3.y / len)));
          lift += Math.min(0.42, Math.max(0, elev - S.clavicleFrom) * S.clavicle);
        }
      }
      if (cl) {
        this.axisQ(si, AX_Z, s ? -lift : lift, _qd);
        // Block C2.5: Schultern im Kontrapost zurück (Schlüsselbein nach hinten)
        const back = this.contraK * fp.shoulderBack;
        if (back > 1e-4) _qd.multiply(this.axisQ(si, AX_Y, s ? -back : back, _q3));
        // 4.9.6c-3: unter Stand-/Lauf-Clips bleibt die Schlüsselbein-Drehung des Clips die Grundlage (sonst spreizen die Arme ab)
        _qb.copy(this.restQ[si]);
        if (this.ctK > 0) _qb.slerp(cl.quaternion, this.ctK);
        cl.quaternion.copy(_qb).multiply(_qd);
        // Oberarm = C⁻¹ · U (gleiche Weltrichtung, nur das Gelenk wandert mit)
        ua.quaternion.premultiply(_qi.copy(_qd).invert());
      }
      // kleine Armbewegung, Deckung in Bereitschaft, Gesten
      const ga = g.side === s ? g.arm : g.side === 2 ? g.arm * 0.7 : 0;
      // 4.6G: Arm aus der steifen A-Haltung des Clips natürlich herabhängen lassen (Abspreizung auf das Ziel der Statur), Ellbogen leicht
      // gebeugt; mit einer Waffe in der Hand nur teilweise, während einer Geste gar nicht
      let relax = 0;
      if (this.relaxK > 0.01 && la && ga <= 0) {
        _v2.setFromMatrixPosition(ua.matrixWorld);
        _v3.setFromMatrixPosition(la.matrixWorld).sub(_v2);
        const out = (s ? -1 : 1) * _v3.dot(_fx), down = -_v3.dot(_fy);
        const abd = Math.atan2(out, Math.max(1e-4, down));
        const open = this.oneJoint.l ? ARM_RELAX.hero : 0;
        const target = Math.max(0.06, (ARM_RELAX.target[this.build] ?? 0.16) + (this.coatOn ? ARM_RELAX.coat : 0) - fp.armIn + open);
        const k = this.relaxK * (this.hand[s ? 'r' : 'l'].id === 'griff' ? ARM_RELAX.armed : 1);
        relax = Math.min(ARM_RELAX.max, Math.max(-open, abd - target)) * k;
        if (relax > 0) this.rot(li, AX_X, -ARM_RELAX.elbow * k);
      }
      this.rot(ui, AX_X, (s ? o.armR : o.armL) - o.guard - ga * 0.55);
      this.rot(ui, AX_Z, (s ? 1 : -1) * (o.guard * 0.4 + ga * 0.25 + relax));
      if (ga > 0 && la) this.rot(li, AX_X, -ga * 0.95);
    }
    // Unterarm übernimmt die halbe Drehung der Hand um die Armachse (kein verdrehtes „Bonbonpapier“ am Handgelenk)
    for (let s = 0; s < 2; s++) this.shareTwist(s);
    // Augen eilen dem Kopf voraus
    for (const ei of [I.eyeL, I.eyeR]) {
      const e = b[ei];
      if (!e) continue;
      e.quaternion.copy(this.restQ[ei]).multiply(this.axisQ(ei, AX_Y, o.eyeYaw, _q)).multiply(this.axisQ(ei, AX_X, -o.eyePitch, _q2));
    }
  }

  /** Unterarm übernimmt die halbe Drehung der Hand um die Armachse (kein verdrehtes „Bonbonpapier“ am Handgelenk) */
  private shareTwist(s: number) {
    const hi = s ? I.handR : I.handL, li = s ? I.lowerArmR : I.lowerArmL;
    const hn = this.b[hi], ln = this.b[li];
    if (!hn || !ln) return;
    const Hr = this.restQ[hi];
    _qd.copy(Hr).invert().multiply(hn.quaternion); // D
    const a = this.forearmAx[s];
    const d = _qd.x * a.x + _qd.y * a.y + _qd.z * a.z;
    _q.set(a.x * d, a.y * d, a.z * d, _qd.w);
    const l = Math.hypot(_q.x, _q.y, _q.z, _q.w);
    if (l < 1e-6) return;
    _q.x /= l; _q.y /= l; _q.z /= l; _q.w /= l; // Drehanteil T
    _q2.copy(IDQ).slerp(_q, LIFE.spread.forearmTwist); // T^h
    // Unterarm' = L · (H_ruhe · T^h · H_ruhe⁻¹), Hand' = H_ruhe · T^−h · D
    ln.quaternion.multiply(_q3.copy(Hr).multiply(_q2).multiply(_qi.copy(Hr).invert()));
    hn.quaternion.copy(Hr).multiply(_q2.invert()).multiply(_qd);
  }

  /**
   * 4.9.5b 3B-Abschluss: Halte-Schicht für Meshy-Waffen (über Clip, Leben und Fechthaltung; Zahlen in `HOLD_POSE`). Stäbe stehen im ruhigen
   * Stand aufrecht vor der Hüfte (Arm-IK mit gebeugtem Ellbogen, das Handgelenk richtet den Stab auf; in Angriffs-Clips nur das Handgelenk,
   * anteilig), das Buch liegt vor der Brust auf der Handfläche, Großschwert und Langschwert führt die linke Hand am Griff unter der rechten
   * (Zweihand-IK, auch in Angriffs-Clips). Nur Weltrechnung über vorhandene Knochen – keine Speicheranforderung, keine Wirkung ohne Meshy-Waffe.
   */
  private holdLayer(dt: number) {
    const sl = this.slots;
    const or = sl.r?.children[0], ol = sl.l?.children[0];
    const vr = !!or && or.visible, vl = !!ol && ol.visible;
    const kr = kindOf(or, vr);
    const kl = kindOf(ol, vl) || (vr && !vl && typeof or!.userData.twoHand === 'number' ? 3 : 0);
    this.holdKind[0] = kl; this.holdKind[1] = kr;
    // 6.0: die zweite Hand am Zweihänder schließt sich um den Griff (sie blieb in der offenen Haltung der freien Hand: Finger gestreckt neben dem Griff)
    const two = kl === 3 && vr;
    if (two && this.hand.l.id !== 'griff' && this.stanceHand !== 'l' && this.gestureU < 0) this.setHand('l', 'griff');
    else if (!two && this.twoGrip && this.hand.l.id === 'griff' && !vl) this.setHand('l', 'offen');
    this.twoGrip = two;
    const calm = !this.busy && this.grounded;
    const sp = Math.min(1, dt * HOLD_POSE.speed);
    // Hero-Figur im ruhigen Stand: Arme hängen weiter vorn neben den Oberschenkeln (Weltachse quer zur Figur; im Knochenraum wäre es Verdrillung)
    const standK = this.oneJoint.l ? this.relaxK : 0;
    let fresh = false;
    // Block C2.5: Zweihänder – erst die rechte Hand in die Wache vor die Körpermitte, dann greift die linke darunter (beide Arme vor dem Torso)
    const gs = kl === 3 && vr ? guardOf(or!.userData.heroWeapon) : null;
    // 4.9.8b-Polish: die Wache gilt auch unter Mocap ganz (vorher × `mk` = 0,15: die rechte Hand hing mit dem Griff an der rechten Hüfte, die linke
    // griff quer durch den Bauch dorthin); Ruhe- oder Kampf-Wache nach der Bereitschaft
    this.guardW += ((gs && !this.busy && this.grounded ? 1 : 0) - this.guardW) * Math.min(1, dt * HOLD_POSE.guard.speed);
    this.guardRest += ((this.readyK > 0.5 ? 0 : 1) - this.guardRest) * Math.min(1, dt * 3);
    if (!gs) this.guardW = 0;
    if (gs && this.guardW > 0.01) {
      this.refreshBody();
      const e = this.host.holder.matrixWorld.elements;
      _hx.set(e[0], e[1], e[2]).normalize(); _hy.set(e[4], e[5], e[6]).normalize(); _hz.set(e[8], e[9], e[10]).normalize();
      fresh = true;
      this.guardTwo(gs, or!, this.guardW);
    }
    for (let s = 0; s < 2; s++) {
      const kind = s ? kr : kl;
      if (!kind) this.holdW[s] = 0;
      if (!kind && !(standK > 0.01)) continue;
      if (!fresh) {
        this.refreshBody();
        const e = this.host.holder.matrixWorld.elements;
        _hx.set(e[0], e[1], e[2]).normalize(); _hy.set(e[4], e[5], e[6]).normalize(); _hz.set(e[8], e[9], e[10]).normalize();
        fresh = true;
      }
      if (!kind) {
        if (s === 1 && this.guardW > 0.01) continue;
        const ua0 = this.b[s ? I.upperArmR : I.upperArmL], la0 = this.b[s ? I.lowerArmR : I.lowerArmL], hn0 = this.b[s ? I.handR : I.handL];
        if (!ua0 || !la0 || !hn0) continue;
        ua0.updateMatrixWorld(true);
        // im Stehen Ziel-Lage per IK, im Gehen nur die additive Vorschwing-Drehung (der Armschwung des Clips bleibt)
        const idleK = standK * Math.max(0, 1 - this.walkK * 2.5), walkPart = standK - idleK;
        if (walkPart > 0.01) {
          this.turnWorld(ua0, _hx, -ARM_RELAX.fwd * walkPart);
          this.turnWorld(la0, _hx, -ARM_RELAX.fwdElbow * walkPart);
        }
        if (idleK > 0.01) {
          const St = HOLD_POSE.stand, out = s ? -1 : 1;
          _hsave[0].copy(ua0.quaternion); _hsave[1].copy(la0.quaternion);
          _hA.setFromMatrixPosition(ua0.matrixWorld);
          const L = _hA.distanceTo(_hB.setFromMatrixPosition(la0.matrixWorld)) + _hB.distanceTo(_hC.setFromMatrixPosition(hn0.matrixWorld));
          const o = St.out + (this.coatOn ? St.coat : 0) + Math.max(0, (ARM_RELAX.target[this.build] ?? 0.155) - ARM_RELAX.target.athletisch) * St.build + this.bulk * St.bulk - this.figure.armIn * St.figure;
          _hT.copy(_hA).addScaledVector(_hy, -St.down * L).addScaledVector(_hz, St.fwd * L).addScaledVector(_hx, out * o * L);
          _hP.copy(_hA).addScaledVector(_hx, out * St.pole[0] * L).addScaledVector(_hy, St.pole[1] * L).addScaledVector(_hz, St.pole[2] * L);
          _hsave[2].copy(hn0.quaternion);
          this.reach(ua0, la0, hn0, _hT, _hP);
          // Hand hängt gerade: Daumen-Achse nach vorn, Handfläche zum Oberschenkel (nur Drehung um die Daumen-Achse im zweiten Schritt)
          const slot0 = s ? sl.r : sl.l;
          if (slot0) {
            _hD.set(0, 0, 0).addScaledVector(_hx, out * St.thumb[0]).addScaledVector(_hy, St.thumb[1]).addScaledVector(_hz, St.thumb[2]).normalize();
            this.turnHand(hn0, slot0, 0, 1, 0, _hD);
            _hU.copy(_hx).multiplyScalar(-out).addScaledVector(_hD, out * _hx.dot(_hD)).normalize();
            this.turnHand(hn0, slot0, 0, 0, -1, _hU);
          }
          if (idleK < 0.999) {
            _hq.copy(ua0.quaternion); ua0.quaternion.copy(_hsave[0]).slerp(_hq, idleK);
            _hq.copy(la0.quaternion); la0.quaternion.copy(_hsave[1]).slerp(_hq, idleK);
            _hq.copy(hn0.quaternion); hn0.quaternion.copy(_hsave[2]).slerp(_hq, idleK);
          }
          ua0.updateMatrixWorld(true);
        }
        continue;
      }
      const want = kind === 3 ? 1 : calm ? 1 : 0;
      if (kind === 3) this.holdW[s] = 1;
      else this.holdW[s] += (want - this.holdW[s]) * sp;
      const w = this.holdW[s];
      const aimW = kind === 1 ? Math.max(w, HOLD_POSE.staff.busyAim) : w;
      if (aimW < 0.01) continue;
      const ua = this.b[s ? I.upperArmR : I.upperArmL], la = this.b[s ? I.lowerArmR : I.lowerArmL], hn = this.b[s ? I.handR : I.handL];
      const slot = s ? sl.r : sl.l;
      if (!ua || !la || !hn || !slot) continue;
      ua.updateMatrixWorld(true);
      _hsave[0].copy(ua.quaternion); _hsave[1].copy(la.quaternion); _hsave[2].copy(hn.quaternion);
      const out = s ? -1 : 1; // Körperseite hinaus (+X der Figur = links)
      _hA.setFromMatrixPosition(ua.matrixWorld);
      const L = _hA.distanceTo(_hB.setFromMatrixPosition(la.matrixWorld)) + _hB.distanceTo(_hC.setFromMatrixPosition(hn.matrixWorld));
      if (kind === 1 || kind === 2) {
        const P = kind === 1 ? HOLD_POSE.staff : HOLD_POSE.book;
        // 4.9.6c: Kampfbereitschaft im Spiel (Mocap aktiv, nie im Editor): Stab schräg seitlich statt aufrecht vor dem Körper
        const gw = kind === 1 ? this.mocapK * (this.readyK > 1 ? 1 : this.readyK) : 0, Q = HOLD_POSE.staffWar;
        if (w > 0.01) {
          const dn = P.down + (Q.down - P.down) * gw, fw = P.fwd + (Q.fwd - P.fwd) * gw, ou = P.out + (Q.out - P.out) * gw;
          _hT.copy(_hA).addScaledVector(_hy, -dn * L).addScaledVector(_hz, fw * L).addScaledVector(_hx, out * ou * L);
          _hP.copy(_hA).addScaledVector(_hx, out * (P.pole[0] + (Q.pole[0] - P.pole[0]) * gw) * L).addScaledVector(_hy, (P.pole[1] + (Q.pole[1] - P.pole[1]) * gw) * L)
            .addScaledVector(_hz, (P.pole[2] + (Q.pole[2] - P.pole[2]) * gw) * L);
          this.reach(ua, la, hn, _hT, _hP);
        }
        if (kind === 1) {
          const d = HOLD_POSE.staff.dir, q = Q.dir;
          _hD.set(0, 0, 0).addScaledVector(_hx, out * (d[0] + (q[0] - d[0]) * gw)).addScaledVector(_hy, d[1] + (q[1] - d[1]) * gw).addScaledVector(_hz, d[2] + (q[2] - d[2]) * gw).normalize();
          this.turnHand(hn, slot, 0, 1, 0, _hD);
        } else {
          const d = HOLD_POSE.book.palm;
          _hD.set(0, 0, 0).addScaledVector(_hx, out * d[0]).addScaledVector(_hy, d[1]).addScaledVector(_hz, d[2]).normalize();
          this.turnHand(hn, slot, 0, 0, -1, _hD);
        }
        // in Angriffs-Clips nur das Handgelenk: Arm zurück auf den Clip-Stand, die Hand behält die neue Richtung anteilig
        const kArm = w, kHand = kind === 1 ? aimW : w;
        if (kArm < 0.999) { _hq.copy(ua.quaternion); ua.quaternion.copy(_hsave[0]).slerp(_hq, kArm); _hq.copy(la.quaternion); la.quaternion.copy(_hsave[1]).slerp(_hq, kArm); }
        if (kHand < 0.999) { _hq.copy(hn.quaternion); hn.quaternion.copy(_hsave[2]).slerp(_hq, kHand); }
      } else {
        // Zweihand: Griffpunkt unter der rechten Hand; die linke Waffenhalterung (nicht das Handgelenk) soll dort sitzen, entlang der Klinge
        const sw = or!;
        // 4.9.8b-Polish: Griff außer Reichweite der linken Hand (Schwung-Clips) → die rechte Hand führt die Waffe heran; ohne Zug die rechte
        // Armkette trotzdem frisch rechnen (der Griffpunkt kam sonst aus dem vorigen Bild)
        if (this.pullGrip(sw, ua, L, w)) _hA.setFromMatrixPosition(ua.matrixWorld);
        else this.b[I.upperArmR]?.updateMatrixWorld(true);
        sw.updateMatrixWorld(true);
        _hT.set(0, sw.userData.twoHand as number, 0).applyMatrix4(sw.matrixWorld);
        _hD.set(0, 1, 0).transformDirection(sw.matrixWorld);
        _hP.setFromMatrixPosition(la.matrixWorld).addScaledVector(_hy, -0.2 * L).addScaledVector(_hx, out * 0.15 * L);
        // in der Wache: Ellbogen nach außen unten (der Arm läuft vor der Brust zum Griff, nie hindurch)
        const gw = this.guardW;
        if (gw > 0.01) {
          const pl = HOLD_POSE.guard.poleL;
          _gP.copy(_hA).addScaledVector(_hx, out * pl[0] * L).addScaledVector(_hy, pl[1] * L).addScaledVector(_hz, pl[2] * L);
          _hP.lerp(_gP, gw);
        }
        // 4.9.8b-Polish: Griffpunkt nie im Rumpf (Kapsel Hüfte → Hals) – liegt er darin (Klinge quer vor dem Bauch im Schwung), rückt das Ziel
        // nach außen auf die Kapsel-Oberfläche; danach wandert der Ellbogen-Pol hinaus, bis Ellbogen und Unterarm außerhalb liegen
        this.torsoAxis();
        this.torsoOut(_hT, TORSO_R * this.torsoS);
        let dep = 1;
        for (let it = 0; it < 7; it++) {
          slot.updateMatrixWorld(true);
          _hS.setFromMatrixPosition(slot.matrixWorld).sub(_hC.setFromMatrixPosition(hn.matrixWorld));
          _hU.copy(_hT).sub(_hS);
          _cT.copy(_hU);
          this.reach(ua, la, hn, _hU, _hP);
          this.turnHand(hn, slot, 0, 1, 0, _hD);
          if (this.guardW > 0.01) { _gU.copy(_hx).multiplyScalar(-1); this.rollPalm(hn, slot, _hD, _gU, this.guardW); }
          if (it < 1) continue;
          // Ober- und Unterarm in Achteln prüfen (Ellbogen, Mitte und Viertel reichten nicht: im Einhand-Hieb mit dem Langschwert lag das
          // Viertel hinter dem Ellbogen 8 cm im Bauch, während Ellbogen und Mitte draußen waren); im Rumpf: Pol weiter hinaus, noch einmal lösen
          la.updateMatrixWorld(true);
          dep = this.armDepth(ua, la, hn);
          if (dep <= 0) break;
          // Pol radial von der Rumpfachse weg, in Richtung des tiefsten Armpunkts (der Ellbogen zieht den Arm dorthin hinaus; vorher +X der
          // Figur – im Langschwert-Hieb dreht der Oberkörper so weit, dass +X quer durch den Rumpf zeigte: Ellbogen 10 cm tief im Bauch)
          _gO.copy(_gK); this.torsoOut(_gO, 1e3);
          _gO.sub(_gK);
          if (_gO.lengthSq() > 1e-8) _gO.normalize(); else _gO.copy(_hx).multiplyScalar(out);
          _hP.addScaledVector(_gO, 0.6 * L).addScaledVector(_hy, -0.25 * L);
        }
        // noch im Rumpf (Oberkörper im Einhand-Hieb weit verdreht): den Ellbogen auf seinem Kreis um die Linie Schulter → Griff absuchen
        if (dep > 0) this.elbowSweep(ua, la, hn, slot, L, dep);
        if (w < 0.999) {
          _hq.copy(ua.quaternion); ua.quaternion.copy(_hsave[0]).slerp(_hq, w);
          _hq.copy(la.quaternion); la.quaternion.copy(_hsave[1]).slerp(_hq, w);
          _hq.copy(hn.quaternion); hn.quaternion.copy(_hsave[2]).slerp(_hq, w);
        }
      }
      this.shareTwist(s);
      ua.updateMatrixWorld(true);
    }
  }

  /**
   * Block C2.5: Kampfpose je Waffenart (`COMBAT_STANCE`) über Clip, Leben und Halte-Schicht – nur in Kampfbereitschaft im ruhigen Stand.
   * Erst der Körper (Vorlage, Drehung, Kinn; das Kauern wirkt über die Hüfte im nächsten Schritt), dann beide Hände per Arm-IK zu ihren Zielen
   * vor dem Körper, Waffen- bzw. Daumen-Achse und Handfläche ausgerichtet; die Wirkhand öffnet sich. Ohne Speicheranforderung.
   */
  private stanceLayer(dt: number) {
    const sl = this.slots, or = sl.r?.children[0], ol = sl.l?.children[0];
    const wr = or && or.visible ? or : null, wl = ol && ol.visible ? ol : null;
    const st = stanceOf(wr, wl);
    // der Säbel steht nur mit der Fechthaltung (Kampfbereitschaft im Spiel bzw. Editor „Kampf“)
    const fenceOk = st !== COMBAT_STANCE.saebel || this.fence.k > 0.5;
    const want = st && fenceOk && this.readyK > 0.5 && !this.busy && this.grounded && this.lifeIn.speed < 1.2 ? this.mk : 0;
    this.stanceW += (want - this.stanceW) * Math.min(1, dt * COMBAT_STANCE.speed);
    if (!st) this.stanceW = 0;
    const w = this.stanceW;
    // Mikro-Bewegung der Kampfpose (nur vorhandene Knochen): Federn in den Knien und leichtes Atmen des Oberkörpers
    this.stancePh += dt * COMBAT_STANCE.bobHz * Math.PI * 2;
    if (this.stancePh > 1e4) this.stancePh -= 1e4;
    const bob = Math.sin(this.stancePh);
    this.stanceDrop = st ? (st.crouch + bob * COMBAT_STANCE.bobM) * w : 0;
    // Wirkhand: offen und gespannt, solange die Pose steht; danach die vorige Haltung
    const fs = st && w > 0.5 ? st.free ?? null : null;
    if (fs !== this.stanceHand) {
      if (this.stanceHand) this.setHand(this.stanceHand, this.stanceHandPrev);
      if (fs) { this.stanceHandPrev = this.hand[fs].id; this.setHand(fs, 'geste'); }
      this.stanceHand = fs;
    }
    if (!st || w < 0.01) return;
    this.rot(I.spine, AX_X, cap(w * (st.lean * 0.55 + bob * COMBAT_STANCE.bobLean), 0.4));
    this.rot(I.chest, AX_X, cap(w * st.lean * 0.45, 0.4));
    this.rot(I.chest, AX_Y, cap(w * st.twist, 0.5));
    this.rot(I.neck, AX_Y, cap(-w * st.twist * 0.5, 0.3));
    this.rot(I.head, AX_X, cap(w * st.chin, 0.2));
    this.refreshBody();
    const e = this.host.holder.matrixWorld.elements;
    _hx.set(e[0], e[1], e[2]).normalize(); _hy.set(e[4], e[5], e[6]).normalize(); _hz.set(e[8], e[9], e[10]).normalize();
    const uaL = this.b[I.upperArmL], uaR = this.b[I.upperArmR];
    if (!uaL || !uaR) return;
    uaL.updateMatrixWorld(true); uaR.updateMatrixWorld(true);
    _gM.setFromMatrixPosition(uaL.matrixWorld).add(_hA.setFromMatrixPosition(uaR.matrixWorld)).multiplyScalar(0.5);
    // 4.9.6c: im Spiel (Mocap) führt die Halte-Schicht den Stab seitlich-schräg (`HOLD_POSE.staffWar`) – die Editor-Kampfpose des Stabarms
    // (schräg zur Körpermitte) weicht dort ganz; im Editor (ohne Mocap) bleibt sie unverändert
    const staffSt = st === COMBAT_STANCE.grossstab || st === COMBAT_STANCE.fokus;
    for (let s = 0; s < 2; s++) {
      const A = s ? st.r : st.l;
      const ua = this.b[s ? I.upperArmR : I.upperArmL], la = this.b[s ? I.lowerArmR : I.lowerArmL], hn = this.b[s ? I.handR : I.handL];
      const slot = s ? sl.r : sl.l, wpn = s ? wr : wl;
      if (!A || !ua || !la || !hn || !slot) continue;
      const aw = staffSt && s === 1 ? w * (1 - this.mocapK) : w;
      if (aw < 0.01) continue;
      const out = s ? -1 : 1;
      ua.updateMatrixWorld(true);
      _hsave[0].copy(ua.quaternion); _hsave[1].copy(la.quaternion); _hsave[2].copy(hn.quaternion);
      _hA.setFromMatrixPosition(ua.matrixWorld);
      const L = _hA.distanceTo(_hB.setFromMatrixPosition(la.matrixWorld)) + _hB.distanceTo(_hC.setFromMatrixPosition(hn.matrixWorld));
      const fwd = A.fwd + this.bulk * HOLD_POSE.guard.bulkFwd + Math.max(0, -this.figure.armIn) * HOLD_POSE.guard.figureFwd;
      _gT.copy(_gM).addScaledVector(_hy, -A.down * L).addScaledVector(_hz, fwd * L).addScaledVector(_hx, out * A.out * L);
      _gP.copy(_hA).addScaledVector(_hx, out * A.pole[0] * L).addScaledVector(_hy, A.pole[1] * L).addScaledVector(_hz, A.pole[2] * L);
      if (A.dir) _gD.set(0, 0, 0).addScaledVector(_hx, out * A.dir[0]).addScaledVector(_hy, A.dir[1]).addScaledVector(_hz, A.dir[2]).normalize();
      if (A.palm) _gW.set(0, 0, 0).addScaledVector(_hx, out * A.palm[0]).addScaledVector(_hy, A.palm[1]).addScaledVector(_hz, A.palm[2]).normalize();
      const grip = wpn ?? slot;
      for (let it = 0; it < 2; it++) {
        grip.updateMatrixWorld(true);
        _hS.setFromMatrixPosition(grip.matrixWorld).sub(_hC.setFromMatrixPosition(hn.matrixWorld));
        _hU.copy(_gT).sub(_hS);
        this.reach(ua, la, hn, _hU, _gP);
        if (A.dir) {
          this.turnHand(hn, wpn && typeof wpn.userData.carryLen !== 'number' && !wpn.userData.handPose ? wpn : slot, 0, 1, 0, _gD);
          if (A.palm) { _gU.copy(_gW); this.rollPalm(hn, slot, _gD, _gU, 1); }
        } else if (A.palm) { _gU.copy(_gW); this.turnHand(hn, slot, 0, 0, -1, _gU); }
      }
      if (aw < 0.999) {
        _hq.copy(ua.quaternion); ua.quaternion.copy(_hsave[0]).slerp(_hq, aw);
        _hq.copy(la.quaternion); la.quaternion.copy(_hsave[1]).slerp(_hq, aw);
        _hq.copy(hn.quaternion); hn.quaternion.copy(_hsave[2]).slerp(_hq, aw);
      }
      this.shareTwist(s);
      ua.updateMatrixWorld(true);
    }
  }

  /**
   * Block C2.5: Wachhaltung der Zweihänder – rechte Hand (Griff = Ursprung der Waffe) vor die Körpermitte, Klinge in die Wach-Richtung,
   * Handfläche zur Körpermitte, Ellbogen außen unten; das linke Schlüsselbein schiebt die Schulter vor. Hafen-Stand (`relaxK`) = tiefe Wache.
   */
  private guardTwo(gs: GuardSet, wpn: Object3D, w: number) {
    const G = HOLD_POSE.guard, b = this.b;
    const ua = b[I.upperArmR], la = b[I.lowerArmR], hn = b[I.handR], uaL = b[I.upperArmL], clL = b[I.shoulderL], slot = this.slots.r;
    if (!ua || !la || !hn || !uaL || !slot) return;
    if (clL) this.turnWorld(clL, _hy, -G.protract * w);
    ua.updateMatrixWorld(true); uaL.updateMatrixWorld(true);
    _hsave[0].copy(ua.quaternion); _hsave[1].copy(la.quaternion); _hsave[2].copy(hn.quaternion);
    _hA.setFromMatrixPosition(ua.matrixWorld);
    _gM.setFromMatrixPosition(uaL.matrixWorld).add(_hA).multiplyScalar(0.5);
    const L = _hA.distanceTo(_hB.setFromMatrixPosition(la.matrixWorld)) + _hB.distanceTo(_hC.setFromMatrixPosition(hn.matrixWorld));
    const r = this.mocapK > 0.5 ? this.guardRest : Math.min(1, Math.max(0, this.relaxK)), f = gs.fight, q = gs.rest;
    const mix = (a: number, c: number) => a + (c - a) * r;
    const fwd = mix(f.fwd, q.fwd) + this.bulk * G.bulkFwd + Math.max(0, -this.figure.armIn) * G.figureFwd;
    _gT.copy(_gM).addScaledVector(_hy, -mix(f.down, q.down) * L).addScaledVector(_hz, fwd * L).addScaledVector(_hx, mix(f.side, q.side) * L);
    _gD.set(0, 0, 0).addScaledVector(_hx, mix(f.blade[0], q.blade[0])).addScaledVector(_hy, mix(f.blade[1], q.blade[1])).addScaledVector(_hz, mix(f.blade[2], q.blade[2])).normalize();
    const pr = G.poleR;
    _gP.copy(_hA).addScaledVector(_hx, -pr[0] * L).addScaledVector(_hy, pr[1] * L).addScaledVector(_hz, pr[2] * L);
    for (let it = 0; it < 2; it++) {
      wpn.updateMatrixWorld(true);
      _hS.setFromMatrixPosition(wpn.matrixWorld).sub(_hC.setFromMatrixPosition(hn.matrixWorld));
      _hU.copy(_gT).sub(_hS);
      this.reach(ua, la, hn, _hU, _gP);
      this.turnHand(hn, wpn, 0, 1, 0, _gD);
      this.rollPalm(hn, slot, _gD, _hx, 1);
    }
    if (w < 0.999) {
      _hq.copy(ua.quaternion); ua.quaternion.copy(_hsave[0]).slerp(_hq, w);
      _hq.copy(la.quaternion); la.quaternion.copy(_hsave[1]).slerp(_hq, w);
      _hq.copy(hn.quaternion); hn.quaternion.copy(_hsave[2]).slerp(_hq, w);
    }
    this.shareTwist(1);
    ua.updateMatrixWorld(true);
  }

  /** Hand um die Achse ax (Welt, Einheit) drehen, bis die Handfläche (−Z der Halterung) zur Richtung palm zeigt (Anteil k) */
  private rollPalm(hn: Object3D, slot: Object3D, ax: Vector3, palm: Vector3, k: number) {
    slot.updateMatrixWorld(true);
    _gV.set(0, 0, -1).transformDirection(slot.matrixWorld).addScaledVector(ax, -_gV.dot(ax));
    _gW.copy(palm).addScaledVector(ax, -palm.dot(ax));
    if (_gV.lengthSq() < 1e-8 || _gW.lengthSq() < 1e-8) return;
    _gV.normalize(); _gW.normalize();
    const ang = Math.atan2(ax.dot(_gU.crossVectors(_gV, _gW)), _gV.dot(_gW));
    this.turnWorld(hn, ax, ang * k);
  }

  /** Zwei-Knochen-IK (Welt): Oberarm und Unterarm so drehen, dass das Handgelenk auf T liegt; der Ellbogen zeigt zur Seite des Punkts P */
  /**
   * 4.9.8b-Polish – Zweihand in jedem Zustand: liegt der zweite Griffpunkt weiter als `HOLD_POSE.two.reach` × linke Armlänge von der linken
   * Schulter, rückt die rechte Hand (mit unveränderter Weltlage der Hand, also auch der Klinge) um den Überstand zur linken Schulter hin; der
   * Ellbogen bleibt in seiner Ebene (Pol = alter Ellbogen). `w` = Gewicht der Halte-Schicht. true = Arm bewegt.
   */
  private pullGrip(wpn: Object3D, uaL: Object3D, lenL: number, w: number): boolean {
    const ua = this.b[I.upperArmR], la = this.b[I.lowerArmR], hn = this.b[I.handR];
    if (!ua || !la || !hn || !(w > 0.01)) return false;
    // ganze rechte Armkette frisch (Arm-Knochen sind nach dem Mischer nicht unter den 18 aufgefrischten Körperknochen – sonst rechnet der Zug mit
    // dem Griff des vorigen Bilds und schwingt bildweise hin und her)
    ua.updateMatrixWorld(true);
    _pG.set(0, wpn.userData.twoHand as number, 0).applyMatrix4(wpn.matrixWorld);
    _pS.setFromMatrixPosition(uaL.matrixWorld);
    const d = _pG.distanceTo(_pS), lim = HOLD_POSE.two.reach * lenL;
    if (d > lim) _pX.copy(_pS).sub(_pG).multiplyScalar((d - lim) / d); else _pX.set(0, 0, 0);
    // Griff mit einer Handbreite Abstand vor dem Rumpf (das linke Handgelenk liegt innen am Griff); außerhalb der Wache, die ihn selbst legt
    const gk = 1 - this.guardW;
    if (gk > 0.01) {
      _pT.copy(_pG).add(_pX);
      _pE.copy(_pT);
      this.torsoAxis();
      this.torsoOut(_pE, (TORSO_R + HOLD_POSE.two.clear) * this.torsoS);
      _pX.addScaledVector(_pE.sub(_pT), gk);
      // gestreckter linker Arm: die Linie Schulter → Griff streift den Bauch (vorderes Unterarm-Viertel) – Griff so weit hinaus, dass sie frei ist
      // (an mehreren Stellen der Linie geprüft verschob es den Griff im Einhand-Hieb bis 13 cm aus der Reichweite: nur bei 80 %)
      _pT.copy(_pG).add(_pX);
      _pE.copy(_pS).lerp(_pT, 0.8);
      _pR.copy(_pE);
      this.torsoOut(_pE, TORSO_R * this.torsoS);
      _pX.addScaledVector(_pE.sub(_pR), gk / 0.8);
    }
    if (!(_pX.lengthSq() > 1e-8)) return false;
    _pX.multiplyScalar(w);
    hn.matrixWorld.decompose(_pT, _pQ, _pSc);
    _pT.add(_pX);
    _pE.setFromMatrixPosition(la.matrixWorld).add(_pX);
    this.reach(ua, la, hn, _pT, _pE);
    hn.updateMatrixWorld(true);
    if (hn.parent) { hn.parent.matrixWorld.decompose(_pSc, _pQ2, _pX); hn.quaternion.copy(_pQ2.invert().multiply(_pQ)); } else hn.quaternion.copy(_pQ);
    hn.updateMatrixWorld(true);
    uaL.updateMatrixWorld(true);
    return true;
  }

  private reach(ua: Object3D, la: Object3D, hn: Object3D, T: Vector3, P: Vector3) {
    _hA.setFromMatrixPosition(ua.matrixWorld);
    _hB.setFromMatrixPosition(la.matrixWorld);
    _hC.setFromMatrixPosition(hn.matrixWorld);
    const l1 = _hA.distanceTo(_hB), l2 = _hB.distanceTo(_hC);
    _hU.copy(T).sub(_hA);
    let d = _hU.length();
    if (!(d > 1e-5) || !(l1 > 1e-5) || !(l2 > 1e-5)) return;
    _hU.multiplyScalar(1 / d);
    d = Math.min((l1 + l2) * 0.995, Math.max(Math.abs(l1 - l2) + 1e-3, d));
    const ca = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    _hV.copy(P).sub(_hA);
    _hV.addScaledVector(_hU, -_hV.dot(_hU));
    if (_hV.lengthSq() < 1e-10) _hV.copy(_hy).multiplyScalar(-1).addScaledVector(_hU, _hU.y);
    _hV.normalize();
    _hB.copy(_hA).addScaledVector(_hU, l1 * ca).addScaledVector(_hV, l1 * sa);
    this.aim(ua, la, _hB.x, _hB.y, _hB.z);
    _hC.copy(_hA).addScaledVector(_hU, d);
    this.aim(la, hn, _hC.x, _hC.y, _hC.z);
  }

  /** Knochen um eine Weltachse drehen (Weltlage des Knochens frisch; frischt Kinder auf) */
  private turnWorld(bone: Object3D, axis: Vector3, angle: number) {
    if (!angle || !bone.parent) return;
    bone.matrixWorld.decompose(_hS, _hq2, _s);
    _hq.setFromAxisAngle(axis, angle).multiply(_hq2);
    bone.parent.matrixWorld.decompose(_hS, _hq2, _s);
    bone.quaternion.copy(_hq2.invert().multiply(_hq));
    bone.updateMatrixWorld(true);
  }

  /** Handgelenk so drehen, dass die Achse (lx, ly, lz) der Waffenhalterung in die Weltrichtung dir zeigt (kleinste Drehung) */
  private turnHand(hn: Object3D, slot: Object3D, lx: number, ly: number, lz: number, dir: Vector3) {
    slot.updateMatrixWorld(true);
    _hV.set(lx, ly, lz).transformDirection(slot.matrixWorld);
    _hq.setFromUnitVectors(_hV, dir);
    hn.matrixWorld.decompose(_hS, _hq2, _s);
    _hq.multiply(_hq2);
    if (hn.parent) { hn.parent.matrixWorld.decompose(_hS, _hq2, _s); hn.quaternion.copy(_hq2.invert().multiply(_hq)); } else hn.quaternion.copy(_hq);
    hn.updateMatrixWorld(true);
  }

  /** 6.0: Rumpf des Trägers: mit Last leicht zurückgelehnt, beim Aufnehmen und Absetzen tief gebeugt und in den Knien */
  private carryBody() {
    const c = this.carry;
    if (!(c.k > 0.001)) { this.carryDrop = 0; return; }
    const low = c.k * (1 - c.u), up = c.k * c.u, P = CARRY_POSE;
    this.carryDrop = low * P.drop;
    this.rot(I.spine, AX_X, cap(low * P.bend[0] - up * P.lean, 0.5));
    this.rot(I.chest, AX_X, cap(low * P.bend[1], 0.5));
  }

  /** 6.0: Lage der Last (Halter-Raum) und beide Arme an ihre Seiten – nach der Hüfte, damit die Hände auch gebeugt am Holz bleiben */
  private carryArms(near: boolean, mid: boolean) {
    const c = this.carry, P = CARRY_POSE, holder = this.host.holder, ch = this.b[I.chest];
    const e = holder.matrixWorld.elements, sc = Math.hypot(e[0], e[1], e[2]) || 1, half = c.half / sc; // Lasten sind nicht größer, weil der Mann es ist
    let hy = 1.09, hz = 0.18 + half;
    if (near && ch) {
      if (!mid) this.refreshBody();
      holder.worldToLocal(_v.setFromMatrixPosition(ch.matrixWorld));
      hy = _v.y + P.up; hz = _v.z + P.fwd + half;
    }
    const u = c.u;
    if (u < 0.999) {
      holder.worldToLocal(_v2.set(c.sx, c.sy, c.sz));
      const dy = c.syaw - Math.atan2(e[8], e[10]);
      c.x = _v2.x * (1 - u); c.y = _v2.y + (hy - _v2.y) * u; c.z = _v2.z + (hz - _v2.z) * u;
      // ein Viertel Drehung sieht an Kiste und Fass gleich aus: der kürzeste Weg
      c.yaw = (dy - Math.PI * 0.5 * Math.round(dy / (Math.PI * 0.5))) * (1 - u);
    } else { c.x = 0; c.y = hy; c.z = hz; c.yaw = 0; }
    if (!near) return;
    _hx.set(e[0], e[1], e[2]).normalize(); _hy.set(e[4], e[5], e[6]).normalize(); _hz.set(e[8], e[9], e[10]).normalize();
    _v3.set(c.x, c.y, c.z); holder.localToWorld(_v3);
    const sl = this.slots;
    for (let s = 0; s < 2; s++) {
      const ua = this.b[s ? I.upperArmR : I.upperArmL], la = this.b[s ? I.lowerArmR : I.lowerArmL], hn = this.b[s ? I.handR : I.handL], slot = s ? sl.r : sl.l;
      if (!ua || !la || !hn) continue;
      const out = s ? -1 : 1, k = c.k;
      ua.updateMatrixWorld(true);
      _hsave[0].copy(ua.quaternion); _hsave[1].copy(la.quaternion); _hsave[2].copy(hn.quaternion);
      _hT.copy(_v3).addScaledVector(_hx, out * (half + P.side) * sc).addScaledVector(_hy, -P.low * sc).addScaledVector(_hz, -half * P.back * sc);
      _hP.setFromMatrixPosition(ua.matrixWorld).addScaledVector(_hx, out * P.pole[0]).addScaledVector(_hy, P.pole[1]).addScaledVector(_hz, P.pole[2]);
      this.reach(ua, la, hn, _hT, _hP);
      if (slot) {
        // Finger nach vorn an der Seite der Last, Daumen oben, Handfläche nach innen
        _hD.copy(_hy).addScaledVector(_hz, -0.25).normalize();
        this.turnHand(hn, slot, 0, 1, 0, _hD);
        _hU.copy(_hx).multiplyScalar(-out).addScaledVector(_hD, out * _hx.dot(_hD)).normalize();
        this.turnHand(hn, slot, 0, 0, -1, _hU);
      }
      if (k < 0.999) {
        _hq.copy(ua.quaternion); ua.quaternion.copy(_hsave[0]).slerp(_hq, k);
        _hq.copy(la.quaternion); la.quaternion.copy(_hsave[1]).slerp(_hq, k);
        _hq.copy(hn.quaternion); hn.quaternion.copy(_hsave[2]).slerp(_hq, k);
      }
      ua.updateMatrixWorld(true);
    }
  }

  /**
   * 4.6I: Kino-Pose (Akt 1 der Ultimate-Regie) über Clip und Leben: Vorlage verteilt auf Wirbelsäule und Brust, Drehung der Brust, Blick zum
   * Himmel über den Kopf. Eigene Grenzen (0,6 / 0,7 / 0,8 rad) – die Pose ist kurz und bewusst ausdrucksstärker als der Alltag.
   */
  private cineLayer() {
    const c = this.cine;
    if (!(c.k > 0.001)) return;
    const k = Math.min(1, c.k);
    if (c.lean) { this.rot(I.spine, AX_X, cap(k * c.lean * 0.5, 0.6)); this.rot(I.chest, AX_X, cap(k * c.lean * 0.45, 0.6)); }
    if (c.twist) this.rot(I.chest, AX_Y, cap(k * c.twist, 0.7));
    if (c.look) this.rot(I.head, AX_X, cap(-k * c.look, 0.8));
  }

  /**
   * 4.93B-1: Korsaren-Fechthaltung über Clip und Leben (Achsen wie in den Arm-Schichten: Oberarm +X = nach hinten, −X = nach vorn; Abspreizen
   * rechts −Z, links +Z; Unterarm −X = Ellbogen beugen). Federn der Knie über die Hüfte (`fenceDrop`), eigene Grenzen je Drehung.
   */
  private fenceLayer(dt: number) {
    const f = this.fence, k = Math.min(1, Math.max(0, f.k)) * this.mk, sp = Math.min(1, Math.max(0, f.sprint)) * this.mk;
    if (!(k > 0.001) && !(sp > 0.001)) { this.fenceDrop = 0; return; }
    this.fencePh += dt * SABRE_TUNING.bobHz * Math.PI * 2;
    if (this.fencePh > 1e4) this.fencePh -= 1e4;
    const bob = Math.sin(this.fencePh) * SABRE_TUNING.bobM;
    const F = FENCE_POSE;
    this.fenceDrop = k * (F.drop + bob) * (1 - sp * 0.6);
    // seitlich gedreht (rechte Schulter vorn), Oberkörper leicht bzw. im Sprint deutlich nach vorn
    this.rot(I.chest, AX_Y, cap(k * F.twist * (1 - sp * 0.5), 0.5));
    this.rot(I.neck, AX_Y, cap(-k * F.twist * 0.45 * (1 - sp), 0.3));
    this.rot(I.spine, AX_X, cap(k * F.lean + sp * 0.3, 0.5));
    this.rot(I.chest, AX_X, cap(sp * 0.16, 0.4));
    // Block C2.5 (Black-Flag-Duellant): Schwertarm angewinkelt vor dem Körper, Klinge zum Gegner; im Sprint weit nachgezogen wie bisher
    const kf = k * (1 - sp) * (1 - this.stanceW);
    this.rot(I.upperArmR, AX_X, cap(kf * F.armR[0] + sp * 0.62, 1.1));
    this.rot(I.upperArmR, AX_Z, cap(kf * F.armR[1] - sp * 0.14, 0.6));
    this.rot(I.lowerArmR, AX_X, cap(kf * F.armR[2] - sp * 0.18, 1.3));
    // freie Hand als Gegengewicht erhoben (hinten oben, Hand locker), wippt mit dem Federn
    this.rot(I.upperArmL, AX_Z, cap(kf * (F.armL[0] + bob * 3) + sp * 0.58, 1.4));
    this.rot(I.upperArmL, AX_X, cap(kf * F.armL[1] - sp * 0.3, 0.8));
    this.rot(I.lowerArmL, AX_X, cap(kf * F.armL[2] - sp * 0.5, 1.5));
  }

  /**
   * 4.93B-1-Overhaul: Säbel-Hieb als Ganzkörper-Bewegung (statt steifer Arm-Bewegung über dem Clip): Ausholen – die Hüfte dreht gegen die
   * Schulter (Torsion), die Knie federn ein, der Arm holt aus –, dann beschleunigt in den Schlag (die Hüfte führt, die Brust peitscht nach,
   * Oberkörper-Neigung und Schritt-Vorstoß), danach Nachschwung und Rückkehr. Eigene Grenzen je Drehung; ohne Speicheranforderung.
   */
  private strikeLayer() {
    const s = this.strike, m = s.m;
    if (!m) { this.strikeDrop = 0; this.strikeFwd = 0; return; }
    const u = s.u < 0 ? 0 : s.u > 1 ? 1 : s.u, w = m.wind, h = m.hit;
    let hip = strikeCurve(u, w, h, m.hip[0], m.hip[1]), chest = strikeCurve(u, w, h, m.chest[0], m.chest[1]);
    if (m.osc) {
      // Stakkato (Zehnfach-Tanz, Tornado, Wirbel): Hüfte und Brust pendeln mit jedem Schnitt
      const ph = u <= w ? 0 : Math.min(1, (u - w) / Math.max(1e-3, 1 - w)), o = Math.sin(ph * Math.PI * 2 * m.osc) * (1 - ph * 0.6) * 0.3;
      hip += o * 0.5; chest += o;
    }
    const lean = strikeCurve(u, w, h, m.lean[0], m.lean[1]), roll = strikeCurve(u, w, h, m.roll[0], m.roll[1]), arm = strikeCurve(u, w, h, m.arm[0], m.arm[1]);
    this.rot(I.hips, AX_Y, cap(hip, 0.75));
    this.rot(I.spine, AX_Y, cap(chest * 0.45, 0.5));
    this.rot(I.chest, AX_Y, cap(chest * 0.55, 0.55));
    this.rot(I.spine, AX_X, cap(lean * 0.55, 0.5));
    this.rot(I.chest, AX_X, cap(lean * 0.4, 0.45));
    this.rot(I.spine, AX_Z, cap(roll, 0.35));
    this.rot(I.upperArmR, AX_X, cap(arm, 1.1));
    this.strikeDrop = cap(strikeCurve(u, w, h, m.sink[0], m.sink[1]), 0.35);
    this.strikeFwd = cap(strikeStep(u, m), 0.36);
    this.strikeFrames++;
  }

  /** Knocheneinheiten je Meter der Figur am Ort eines Knochens (Weltmaß des Elternknochens gegen die Figur) */
  private posUnit(bn: Object3D) {
    const p = bn.parent;
    if (!p) return 1;
    const e = p.matrixWorld.elements, h = this.host.holder.matrixWorld.elements;
    const ps = Math.hypot(e[0], e[1], e[2]), hs = Math.hypot(h[0], h[1], h[2]);
    return hs / Math.max(1e-6, ps);
  }

  /** Gesten-Hüllkurve: Arm heben, Hand öffnen, Nicken (nur im Gespräch und im Stand) */
  private gesture(dt: number, idle: number): { arm: number; nod: number; side: number } {
    const G = this.gestureOut;
    G.arm = 0; G.nod = 0; G.side = this.gestureSide;
    if (!this.face.talking || idle < 0.3) { this.gestureU = -1; return G; }
    this.gestureT -= dt;
    if (this.gestureU < 0 && this.gestureT <= 0) {
      // nächste Geste: Hand, beide Hände oder nur Nicken
      this.gestureN++;
      const r = (Math.sin(this.gestureN * 91.7 + this.life.exert) * 0.5 + 0.5);
      if (r < this.gestureK) {
        this.gestureU = 0;
        this.gestureDur = 0.9 + r * 0.9;
        this.gestureSide = r < this.gestureK * 0.45 ? 1 : r < this.gestureK * 0.8 ? 0 : 2;
        this.setHand(this.gestureSide === 0 ? 'l' : 'r', r < 0.15 ? 'zeigen' : 'geste');
        if (this.gestureSide === 2) this.setHand('l', 'geste');
      }
      this.gestureT = 0.6 + r * 1.4;
    }
    if (this.gestureU >= 0) {
      this.gestureU += dt / this.gestureDur;
      if (this.gestureU >= 1) { this.gestureU = -1; this.setHand('l', 'offen'); this.setHand('r', 'offen'); }
      else G.arm = Math.sin(this.gestureU * Math.PI) * idle;
    }
    G.side = this.gestureSide;
    G.nod = Math.sin(this.gestureN * 2.1 + this.gestureT * 6) * 0.035 * idle;
    return G;
  }
  private readonly gestureOut = { arm: 0, nod: 0, side: 0 };

  /** Boden unter beiden Füßen: Ausgleich je Fuß (geglättet); Rückgabe = wie weit die Hüfte sinken muss (m der Figur) */
  private sampleFeet(dt: number): number {
    const g = this.ground!;
    const e = this.host.holder.matrixWorld.elements;
    const baseY = e[13];
    const k = 1 - Math.exp(-LIFE.foot.smooth * dt);
    const max = LIFE.foot.maxStep;
    const fl = Math.hypot(e[8], e[9], e[10]) || 1;
    const fx = e[8] / fl, fz = e[10] / fl;
    for (let s = 0; s < 2; s++) {
      const a = this.ankle[s];
      let h = g(a.x, a.z, baseY + 0.3);
      let off = Number.isFinite(h) ? h - baseY : 0;
      off = off > max ? max : off < -max ? -max : off;
      this.footOff[s] += (off - this.footOff[s]) * k;
      // Neigung des Bodens unter dem Fuß (vorn gegen hinten)
      const hf = g(a.x + fx * 0.12, a.z + fz * 0.12, baseY + 0.3);
      h = Number.isFinite(h) ? h : baseY;
      const pitch = Number.isFinite(hf) ? Math.atan2(hf - h, 0.12) : 0;
      this.footPitch[s] += ((pitch > 0.5 ? 0.5 : pitch < -0.5 ? -0.5 : pitch) - this.footPitch[s]) * k;
    }
    return Math.min(0, this.footOff[0], this.footOff[1]);
  }

  /** Zwei-Knochen-Führung beider Beine zu den gemerkten Füßen (plus Bodenausgleich), Fußdrehung wie im Clip (plus Bodenneigung) */
  private legs(holderQ: Quaternion, hs: number) {
    for (let s = 0; s < 2; s++) {
      const up = this.b[s ? I.upperLegR : I.upperLegL], lo = this.b[s ? I.lowerLegR : I.lowerLegL], ft = this.b[s ? I.footR : I.footL];
      if (!up || !lo || !ft) continue;
      const S0 = _v.setFromMatrixPosition(up.matrixWorld);
      const K0 = _v2.setFromMatrixPosition(lo.matrixWorld);
      const A0 = _v3.setFromMatrixPosition(ft.matrixWorld);
      const a = S0.distanceTo(K0), bl = K0.distanceTo(A0);
      // Ziel: gemerkter Knöchel, um den Bodenausgleich angehoben
      const T = _v4.copy(this.ankle[s]);
      T.y += this.footOff[s] * hs;
      const dir = T.sub(S0);
      const dist = Math.min(Math.max(dir.length(), 0.05), (a + bl) * 0.999);
      if (!Number.isFinite(dist) || !(a > 1e-5) || !(bl > 1e-5)) { this.nanGuards++; continue; }
      dir.normalize();
      // Knie zeigt dorthin, wohin es im Clip zeigte
      const hint = _v2.copy(this.knee[s]).sub(S0);
      hint.addScaledVector(dir, -hint.dot(dir));
      if (hint.lengthSq() < 1e-8) hint.set(0, 0, 1).applyQuaternion(holderQ);
      hint.normalize();
      const x = (a * a - bl * bl + dist * dist) / (2 * dist);
      const h = Math.sqrt(Math.max(0, a * a - x * x));
      // Kniepunkt = S + dir·x + hint·h; Ziel des Knöchels = S + dir·dist
      const kx = S0.x + dir.x * x + hint.x * h, ky = S0.y + dir.y * x + hint.y * h, kz = S0.z + dir.z * x + hint.z * h;
      const tx = S0.x + dir.x * dist, ty = S0.y + dir.y * dist, tz = S0.z + dir.z * dist;
      this.aim(up, lo, kx, ky, kz);
      this.aim(lo, ft, tx, ty, tz);
      // Fuß: Weltdrehung wie im Clip, dazu die Neigung des Bodens (um die Querachse der Figur)
      _q.copy(this.footQ[s]);
      if (this.footPitch[s] !== 0) { _v5.set(1, 0, 0).applyQuaternion(holderQ); _q.premultiply(_q3.setFromAxisAngle(_v5, -this.footPitch[s])); }
      if (ft.parent) { ft.parent.matrixWorld.decompose(_v5, _qi, _s); ft.quaternion.copy(_qi.invert().multiply(_q)); ft.updateMatrixWorld(true); }
    }
  }

  /** 4.9.8b-Polish: Rumpf-Kapsel (Hüfte → Hals, Weltlage) für die Zweihand-Prüfung; `torsoS` = Maßstab der Figur */
  private readonly tA = new Vector3();
  private readonly tB = new Vector3();
  private torsoS = 1;
  private torsoAxis() {
    const h = this.b[I.hips], n = this.b[I.neck];
    if (!h || !n) return;
    this.tA.setFromMatrixPosition(h.matrixWorld);
    this.tB.setFromMatrixPosition(n.matrixWorld);
    // Maßstab aus der Rumpflänge selbst (Grundfigur Hüfte → Hals ≈ 0,5 m): gilt für jede Statur, Größe und Boss-Skalierung
    this.torsoS = this.tA.distanceTo(this.tB) / 0.5;
  }
  /** 4.9.8b-Polish: größte Eindringtiefe des Arms (Schulter → Ellbogen → Handgelenk, in Achteln) in die Rumpf-Kapsel; der tiefste Punkt steht in `_gK` */
  private armDepth(ua: Object3D, la: Object3D, hn: Object3D): number {
    _gO.setFromMatrixPosition(ua.matrixWorld); _gV.setFromMatrixPosition(la.matrixWorld); _gW.setFromMatrixPosition(hn.matrixWorld);
    let worst = -1;
    for (let k = 2; k <= 16; k++) {
      if (k <= 8) _gT.copy(_gO).lerp(_gV, k / 8); else _gT.copy(_gV).lerp(_gW, (k - 8) / 8);
      const d = this.torsoDepth(_gT);
      if (d > worst) { worst = d; _gK.copy(_gT); }
    }
    return worst;
  }
  /**
   * 4.9.8b-Polish: Ellbogen auf seinem Kreis um die Linie Schulter → Griffziel (`_cT`) in zwölf Stellungen lösen und die mit dem geringsten
   * Eindringen nehmen (Hand und Griff bleiben, wo sie sind); ohne Besserung zurück auf den Pol `_hP`.
   */
  private elbowSweep(ua: Object3D, la: Object3D, hn: Object3D, slot: Object3D, L: number, dep: number) {
    _cA.setFromMatrixPosition(ua.matrixWorld);
    _cN.copy(_cT).sub(_cA);
    const dl = _cN.length();
    if (!(dl > 1e-5)) return;
    _cN.multiplyScalar(1 / dl);
    _cU.crossVectors(_cN, _hy);
    if (_cU.lengthSq() < 1e-6) _cU.crossVectors(_cN, _hz);
    _cU.normalize(); _cV.crossVectors(_cN, _cU);
    let best = dep, bj = -1;
    for (let j = 0; j < 12; j++) {
      const a = (j / 12) * Math.PI * 2;
      _cP.copy(_cA).addScaledVector(_cN, dl * 0.5).addScaledVector(_cU, Math.cos(a) * L).addScaledVector(_cV, Math.sin(a) * L);
      this.reach(ua, la, hn, _cT, _cP);
      ua.updateMatrixWorld(true);
      const d = this.armDepth(ua, la, hn);
      if (d < best - 1e-4) { best = d; bj = j; }
    }
    if (bj >= 0) { const a = (bj / 12) * Math.PI * 2; _cP.copy(_cA).addScaledVector(_cN, dl * 0.5).addScaledVector(_cU, Math.cos(a) * L).addScaledVector(_cV, Math.sin(a) * L); }
    else _cP.copy(_hP);
    // mit dem gewählten Pol wie in der Haupt-Schleife lösen: die Halterung (nicht das Handgelenk) auf den Griff, Hand ausrichten
    for (let it = 0; it < 3; it++) {
      slot.updateMatrixWorld(true);
      _hS.setFromMatrixPosition(slot.matrixWorld).sub(_hC.setFromMatrixPosition(hn.matrixWorld));
      _cT.copy(_hT).sub(_hS);
      this.reach(ua, la, hn, _cT, _cP);
      this.turnHand(hn, slot, 0, 1, 0, _hD);
      if (this.guardW > 0.01) { _gU.copy(_hx).multiplyScalar(-1); this.rollPalm(hn, slot, _hD, _gU, this.guardW); }
    }
  }
  /** Eindringtiefe eines Punkts in die Rumpf-Kapsel (m, ≤ 0 = draußen) */
  private torsoDepth(p: Vector3): number {
    _gM.copy(this.tB).sub(this.tA);
    const l2 = _gM.lengthSq();
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, _gM.dot(_gU.copy(p).sub(this.tA)) / l2)) : 0;
    _gU.copy(this.tA).addScaledVector(_gM, t);
    return TORSO_R * this.torsoS - p.distanceTo(_gU);
  }
  /** Punkt radial auf die Oberfläche der Rumpf-Kapsel schieben (r), wenn er darin liegt */
  private torsoOut(p: Vector3, r: number) {
    _gM.copy(this.tB).sub(this.tA);
    const l2 = _gM.lengthSq();
    const t = l2 > 1e-9 ? Math.max(0, Math.min(1, _gM.dot(_gU.copy(p).sub(this.tA)) / l2)) : 0;
    _gU.copy(this.tA).addScaledVector(_gM, t);
    _gV.copy(p).sub(_gU);
    const d = _gV.length();
    if (d >= r) return;
    if (d < 1e-5) _gV.copy(_hz); else _gV.multiplyScalar(1 / d);
    p.copy(_gU).addScaledVector(_gV, r);
  }

  /**
   * 4.9.8b-Polish: Schritt strecken – Oberschenkel um seine Mitte im Schrittzyklus (`strideMean`) mit dem Faktor k weiter schwingen
   * (Achse und Winkel der Abweichung, Winkel × k). Nur die Oberschenkel; die Beinführung danach hält die Füße am gestreckten Platz.
   */
  private strideLayer(k: number) {
    for (let s = 0; s < 2; s++) {
      const up = this.b[s ? I.upperLegR : I.upperLegL];
      if (!up) continue;
      const M = this.strideMean[s];
      _qd.copy(M).invert().multiply(up.quaternion);
      if (_qd.w < 0) { _qd.x = -_qd.x; _qd.y = -_qd.y; _qd.z = -_qd.z; _qd.w = -_qd.w; }
      const w = _qd.w > 1 ? 1 : _qd.w, sh = Math.sqrt(1 - w * w);
      if (sh < 1e-6) continue;
      const half = Math.acos(w) * k, f = Math.sin(half) / sh;
      _qd.set(_qd.x * f, _qd.y * f, _qd.z * f, Math.cos(half));
      up.quaternion.copy(M).multiply(_qd);
    }
  }

  /** Knochen so drehen, dass sein Kind auf den Punkt zeigt (Welt) */
  private aim(bone: Object3D, child: Object3D, x: number, y: number, z: number) {
    // Weltlagen sind frisch (Durchlauf vor der Beinführung; jeder Schritt hier frischt seine Kinder auf)
    _v5.setFromMatrixPosition(bone.matrixWorld);
    _v4.setFromMatrixPosition(child.matrixWorld).sub(_v5);
    const l1 = _v4.length();
    _v5.set(x - _v5.x, y - _v5.y, z - _v5.z);
    const l2 = _v5.length();
    if (l1 < 1e-6 || l2 < 1e-6) return;
    _v4.multiplyScalar(1 / l1); _v5.multiplyScalar(1 / l2);
    _qd.setFromUnitVectors(_v4, _v5);
    bone.matrixWorld.decompose(_v4, _qi, _s);
    _qd.multiply(_qi);
    if (bone.parent) { bone.parent.matrixWorld.decompose(_v4, _qi, _s); bone.quaternion.copy(_qi.invert().multiply(_qd)); } else bone.quaternion.copy(_qd);
    bone.updateMatrixWorld(true);
  }

  /** Finger: weich zwischen Haltungen überblenden (nur während eines Wechsels geschrieben) */
  private hands(dt: number) {
    for (const side of ['l', 'r'] as const) {
      const h = this.hand[side];
      if (!h.dirty) continue;
      h.t = Math.min(1, h.t + dt / HAND_BLEND);
      const u = h.t * h.t * (3 - 2 * h.t);
      for (let k = 0; k < 16; k++) h.cur[k] = h.from[k] + (h.to[k] - h.from[k]) * u;
      this.writeFingers(side, h.cur);
      if (h.t >= 1) h.dirty = false;
    }
  }

  /**
   * Fingerknochen setzen. Ruhelage der Grundfigur: Finger links entlang −X, rechts entlang +X, Handfläche unten; Beugen um die lokale Z-Achse
   * (Vorzeichen je Seite), Spreizen um Y, Daumen beugt um X und stellt sich um Y der Handfläche gegenüber.
   */
  private writeFingers(side: 'l' | 'r', p: Float32Array) {
    const B = this.fingerB[side];
    const sg = side === 'l' ? 1 : -1;
    for (let f = 0; f < 4; f++) for (let j = 0; j < 3; j++) {
      const bn = B[f * 3 + j];
      if (!bn) continue;
      // Hand mit nur einem Fingergelenk (Meshy-Körper): das eine Gelenk trägt auch einen Teil der Beugung des fehlenden zweiten
      const one = j === 0 ? this.oneJoint[side] : null;
      if (one) {
        if (one.segs) {
          // drei Glieder (Grund-, Mittel-, Endglied): jedes beugt um dieselbe Achse quer über die Handfläche
          bn.quaternion.copy(one.rest).multiply(_q.setFromAxisAngle(one.ax, sg * p[f * 4]));
          // Fit-Studio: seitliche Neigung der Fingerkette um die Handflächen-Normale (Achse quer zur Beugeachse)
          if (p[f * 4 + 3] !== 0 && one.side) bn.quaternion.multiply(_q.setFromAxisAngle(one.side, sg * p[f * 4 + 3]));
          one.segs[0].quaternion.setFromAxisAngle(one.ax, sg * p[f * 4 + 1]);
          one.segs[1].quaternion.setFromAxisAngle(one.ax, sg * p[f * 4 + 2]);
        } else bn.quaternion.copy(one.rest).multiply(_q.setFromAxisAngle(one.ax, sg * Math.min(ONE_JOINT_MAX, p[f * 4] + ONE_JOINT_K * p[f * 4 + 1])));
        continue;
      }
      bn.quaternion.setFromAxisAngle(_v.set(0, 0, 1), sg * p[f * 4 + j]);
      if (j === 0 && p[f * 4 + 3] !== 0) bn.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), sg * p[f * 4 + 3]));
    }
    const th = this.oneJoint[side]?.thumb;
    if (th) th.bone.quaternion.setFromAxisAngle(th.ax, THUMB_K * (p[12] + p[13] + p[14]));
    for (let j = 0; j < 3; j++) {
      const bn = B[12 + j];
      if (!bn) continue;
      bn.quaternion.setFromAxisAngle(_v.set(1, 0, 0), -p[12 + j]);
      if (j === 0) bn.quaternion.multiply(_q.setFromAxisAngle(_v.set(0, 1, 0), -sg * p[15] * 0.45));
    }
  }

  private faceStep(dt: number) {
    const w = this.face.update(dt);
    const inf = this.faceInf, mp = this.morph;
    if (!inf || !mp) return;
    for (let i = 0; i < NCH; i++) { const k = mp[i]; if (k >= 0) inf[k] = w[i]; }
  }

  /** Kollisionskörper aus dem Skelett: Beine, Rumpf, Hals, Kopf, Boden */
  private fillColliders(holder: Object3D) {
    const c = this.colliders, b = this.b;
    c.nCaps = 0; c.nSph = 0;
    const ul = b[I.upperLegL], ll = b[I.lowerLegL];
    // Maßstab der Figur gegenüber der Vorlage (Größe, Endboss): aus der Oberschenkellänge
    const k = ul && ll ? _v.setFromMatrixPosition(ul.matrixWorld).distanceTo(_v2.setFromMatrixPosition(ll.matrixWorld)) / Math.max(1e-6, this.legLen0) : 1;
    const G = BUILDS[this.build]?.girth;
    const cap = (a: number, bI: number, r: number) => {
      const A = b[a], B2 = b[bI];
      if (!A || !B2) return;
      _v.setFromMatrixPosition(A.matrixWorld); _v2.setFromMatrixPosition(B2.matrixWorld);
      addCapsule(c, _v.x, _v.y, _v.z, _v2.x, _v2.y, _v2.z, r * k);
    };
    // 4.6G.2: Beine samt Hose und Stiefelschaft (vorher nur die Haut: Stulpen und Knie stachen durch Mantel und Umhang)
    cap(I.upperLegL, I.lowerLegL, LEG_CAPS.upper * (G?.upperLeg ?? 1)); cap(I.lowerLegL, I.footL, LEG_CAPS.lower * (G?.lowerLeg ?? 1));
    cap(I.upperLegR, I.lowerLegR, LEG_CAPS.upper * (G?.upperLeg ?? 1)); cap(I.lowerLegR, I.footR, LEG_CAPS.lower * (G?.lowerLeg ?? 1));
    cap(I.hips, b[I.upperChest] ? I.upperChest : I.chest, 0.1 * (G?.chest ?? 1));
    cap(I.neck, I.head, 0.045);
    // 4.6G: leere Mantelärmel liegen an den Armen an (nur dann: vier Kapseln mehr kosten jede Kette Rechenzeit)
    if (this.cloth?.isOn('sleeves')) {
      cap(I.upperArmL, I.lowerArmL, 0.045 * (G?.upperArm ?? 1)); cap(I.lowerArmL, I.handL, 0.036 * (G?.lowerArm ?? 1));
      cap(I.upperArmR, I.lowerArmR, 0.045 * (G?.upperArm ?? 1)); cap(I.lowerArmR, I.handR, 0.036 * (G?.lowerArm ?? 1));
    }
    const hd = b[I.head];
    if (hd && this.headBall) {
      const hb = this.headBall;
      _v.set(hb[0], hb[1], hb[2]).applyMatrix4(hd.matrixWorld);
      const e = hd.matrixWorld.elements;
      addSphere(c, _v.x, _v.y, _v.z, hb[3] * Math.hypot(e[0], e[1], e[2]));
    }
    c.floorY = holder.matrixWorld.elements[13] + 0.012;
  }
}
