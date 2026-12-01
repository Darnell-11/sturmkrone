// Phase 4.6I – Kino-Regie der Ultimates: für JEDES der 15 Ultimates eine maßgeschneiderte, hochdramatische 3-Akt-Choreografie (~1 s) statt
// der früheren Einheits-Nahaufnahme.
//   Akt 1 – Vorbereitung & Aufladung (0,30 – 0,35 s): Kampf-Pose der Figur (Griff an die Klinge, zweihändiges Ausholen, Faust-Spannung, Hand
//           zum Himmel …), Fokus-Kamera mit leuchtenden Augen, aufwirbelnder Mantel, lokale Aura; die Spielzeit läuft in Zeitlupe (≈ 0,32).
//   Akt 2 – Bedrohlicher Aufbau & Perspektiv-Schwenk (0,35 – 0,42 s): die Kamera schwenkt auf die ENTSTEHENDE Gefahr (Meteoriten mit
//           Mach-Kegeln, Klingenwelle, Geister-Armada, Gewitterwolke, Raumrisse …); die Spielzeit läuft fast in Echtzeit bis zum Treffer.
//   Akt 3 – Einschlag, Doppel-Impact-Frame & Zerstörungs-Follow (0,32 – 0,38 s): exakt im Treffermoment invertiert → Schwarz-Weiß-Tusche mit
//           radialen Speedlines (Standbild/Hit-Stop, `AnimeImpactRig`), dann Kamera-Stoß und weiter Blick auf die Zerstörung.
// Danach gleitet die Kamera weich (Kugelbahn, `orbitBlend`) in die freie 3D-Steuerung zurück; die Eingabe ist da schon frei.
//
// Rein: keine three.js-Szene, keine Speicheranforderung je Bild (vorab angelegte Ergebnis-Objekte, modulweite Hilfsvektoren). Die Welt
// (`SeaWorld`) füllt je Bild die Bezugspunkte (`CineAnchors`: Füße, Kopf, Hand, Hüfte, entstehende Gefahr, Einschlag …), liest Zeitmaß,
// Kamera-Lage, Pose und Einblendungen, und prüft beim Wechsel jedes Akts EINMAL die Sichtlinien (`CineSight`: Masten, Takelage, Mauern,
// Gelände) – die Regie wählt daraus eine freie Variante (gespiegelt, gedreht, angehoben, herangerückt). Je Bild hält zusätzlich ein
// Spring-Arm (`CINE_ARM` in cameraRig.ts) die Kamera aus Fels, Mauern und Rümpfen.
// Zeiten: die Regie läuft in ECHTZEIT und setzt das Zeitmaß der Spielzeit so, dass das Aufladen der Engine (`charge`) genau Akt 1 füllt und
// der entscheidende Treffer (`strikeAt + lag`) genau ans Ende von Akt 2 fällt. Akt 3 beginnt beim Treffer der Welt (`impact()`, ausgelöst von
// der Kataklysmus-Regie) – kommt er früher, schneidet die Regie früher; bleibt er aus, setzt sie ihn nach `CINE.overrun` selbst.
//
// 4.93A – Kino-Endgame-Regie: die Ultimates der ausgebauten Klassen (Faustkämpfer: `fistStorm`, `oceanSplit`; Stufe 101: `skyfall`) tragen
// `kino` und laufen 3,4 – 4,2 s in vier Phasen (`graphics/endgameDirector.ts`): Akt 1 = Aufbau, Akt 2 = Entladung (beim Himmelssturz mit
// einem harten Schnitt auf den Sturzflug des Kolosses), der Anfang von Akt 3 = Impact-Frame nach Millisekunden mit Hit-Stop (Zeitmaß 0,04
// statt Standbild), der Rest von Akt 3 = Nachbeben mit Weitwinkel-Rückzug. Ihre frühere Kurzfassung (≈ 1 s) gibt es nicht mehr.
import { Vector3 } from 'three';
import type { CataclysmKind, UltimateSpec } from '../data/actionKit';
import type { HandPoseId } from '../data/characterRig';
import { orbitBlend } from './cameraRig';
import { CHARGE_BEATS, DIRECTOR_TIMELINES, SABRE_CHARGE_BEATS, SABRE_SHOTS, SABRE_ULT, chargeBeatAt, chargeEndOf, type ChargeBeat, type DirectorActionId } from './endgameDirector';

// ---------------------------------------------------------------------------------------------------------------
// Typen
// ---------------------------------------------------------------------------------------------------------------

export type CineActId = 'prep' | 'build' | 'impact';
export type CinePhase = 'idle' | CineActId | 'return';
export const CINE_ACTS: readonly CineActId[] = ['prep', 'build', 'impact'];
export const ACT_LABEL: Readonly<Record<CineActId, string>> = {
  prep: 'Vorbereitung & Aufladung',
  build: 'Bedrohlicher Aufbau & Perspektiv-Schwenk',
  impact: 'Einschlag, Doppel-Impact-Frame & Zerstörungs-Follow',
};

/** Grenzen und Zeiten der Regie (echte Sekunden) */
export const CINE = {
  prep: [0.3, 0.35], build: [0.35, 0.42], impact: [0.32, 0.38],
  /** die drei Akte zusammen höchstens */
  maxTotal: 1.2,
  /** weiche Rückkehr in die freie Kamera nach Akt 3 (die Steuerung liegt dann schon beim Spieler) */
  returnDur: 0.45,
  /** Überblendung am Beginn von Akt 2 (nahtlose Verzahnung); Akt 3 beginnt mit einem harten Schnitt unter dem invertierten Impact-Bild */
  seam: 0.1,
  /** Kamera übernimmt am Anfang von Akt 1 so schnell (Schnitt in die Fokus-Kamera) */
  cutIn: 0.11,
  /** so lange wartet Akt 2 über seine Dauer hinaus auf den Treffer der Welt, danach setzt die Regie ihn selbst */
  overrun: 0.14,
  /** Kinobalken und HUD-Ausblendung */
  barsIn: 0.12, barsOut: 0.3,
  /** nie schneller als Echtzeit (Akt 2) */
  maxBuildScale: 1,
  /** Kamera nie näher als so an ihren Drehpunkt (m) */
  minDist: 0.38,
  /** Sichtfeld (Grad) */
  fovMin: 24, fovMax: 74,
  /** Sichtprüfung: so frei gilt eine Einstellung als frei */
  freeOk: 0.98,
  /** 4.93A: Akt-Dauern und Gesamtdauer der Kino-Endgame-Ultimates (echte s); 4.93B-1-Overhaul: die Sturmflut 1,65 + 1,8 + 1,75 = 5,2 s */
  kinoPrep: [1.05, 1.65], kinoBuild: [0.5, 1.8], kinoImpact: [1.45, 2.1], kinoTotal: [3.4, 5.2],
} as const;

/** Bezugspunkte der Einstellungen */
export type CineAnchorId = 'origin' | 'feet' | 'chest' | 'head' | 'hand' | 'hip' | 'threat' | 'impact' | 'path' | 'sky';
export interface CinePoint { x: number; y: number; z: number }
/** Bezugspunkte in der Welt (je Bild von der Welt gefüllt; einmal anlegen mit `makeAnchors`) */
export interface CineAnchors {
  /** Blickrichtung der Figur (rad; vorn = (sin, cos)) */
  yaw: number;
  /** Ort der Figur beim Start (Boden), Füße, Brust, Kopf, Haupthand, Hüfte (Schwertscheide) */
  origin: CinePoint; feet: CinePoint; chest: CinePoint; head: CinePoint; hand: CinePoint; hip: CinePoint;
  /** die entstehende Gefahr (Meteor, Wellenfront, Säge, Wirbel, Blitzspitze …), der Treffer-/Zerstörungspunkt, Mitte des Wegs, Himmel */
  threat: CinePoint; impact: CinePoint; path: CinePoint; sky: CinePoint;
  /**
   * 4.93B-1-Overhaul: Teleobjektiv (Steuerrad bis 650 m): die Einstellungen von Akt 2 rücken im Maßstab `scale` (Zielzone ÷ 7 m) an das
   * getroffene Schiff heran und schließen das Sichtfeld – der Einschlag am Gegnerschiff wirkt so nah und gewaltig wie im Nahkampf
   */
  tele: boolean; scale: number;
}
const pt = (): CinePoint => ({ x: 0, y: 0, z: 0 });
export const makeAnchors = (): CineAnchors => ({ yaw: 0, origin: pt(), feet: pt(), chest: pt(), head: pt(), hand: pt(), hip: pt(), threat: pt(), impact: pt(), path: pt(), sky: pt(), tele: false, scale: 1 });

/**
 * Schlüssel-Einstellung: Drehpunkt `at`, Abstand, Winkel um den Drehpunkt relativ zur Blickrichtung der Figur (0 = vor ihr, π = hinter ihr,
 * + = links von ihr), Höhe über dem Drehpunkt; Blickpunkt `look` + Höhe `ly` + `ahead` m in Blickrichtung; Sichtfeld; Neigung (Dutch Angle)
 */
export interface CineKey {
  at: CineAnchorId; dist: number; az: number; dy: number;
  look: CineAnchorId; ly: number; ahead?: number;
  fov: number; roll?: number;
}
export type CineEase = 'linear' | 'inOut' | 'out' | 'in' | 'snap' | 'hold';
/** Kamerafahrt eines Akts: von → bis mit Verlauf */
export interface CineShot { from: CineKey; to: CineKey; ease: CineEase }

export type CinePoseId =
  | 'skyHand' | 'twoHandDraw' | 'thumbHilt' | 'crossJump' | 'sabreLeap' | 'fistLunge' | 'crouchWindup' | 'palmSphere'
  | 'flameArms' | 'palmSlam' | 'flowHands' | 'windGather' | 'rocketRise' | 'sunCrown' | 'crimsonArc'
  /** 4.93A: Sturmkrone der Fäuste, Weltenbrecher-Stand, Hand zum aufreißenden Himmel (Schwerkraft-Umkehr) */
  | 'stormCrown' | 'worldBreaker' | 'gravityCall'
  /** 4.93B-1: Säbel diagonal vor dem Gesicht (Sturmflut der Hundert Schnitte) */
  | 'tideCrown';
/** Hand-Ziel im Figurenraum (x links, y oben ab den Füßen, z vorn; m): Anfang (x, y, z) → Ende (x, y, z) von Akt 1 */
export type CineReach = readonly [number, number, number, number, number, number];
/** Kampf-Pose der Figur in Akt 1 */
export interface CinePose {
  id: CinePoseId;
  label: string;
  /** Stand des Ultimate-Clips in Akt 1 (Anteil des ganzen Clips): Anfang → Ende (= Anfang des Angriffs-Abschnitts, nahtlos); null = Engine */
  clip: readonly [number, number] | null;
  /** Kauern (m), Vorlage (rad, + vorn), Blick nach oben (rad), Drehung der Brust (rad, + links) */
  crouch: number; lean: number; look: number; twist: number;
  /** sichtbares Abheben in Akt 1 (m: Sprung, Aufstieg) – klingt in Akt 2 aus, die Engine übernimmt den echten Flug */
  lift: number;
  handR: HandPoseId; handL: HandPoseId;
  reachR: CineReach | null; reachL: CineReach | null;
  /** die Pose hält bis in Akt 2 (Arm zum Himmel, Sphäre in der Hand) */
  hold: boolean;
  /** Wirbelwind an Mantel und Haar (m/s) */
  whirl: number;
}

/** Himmelsreaktion: spiralförmig aufreißend (Sterne / Sturm), Gewitterwolke, Finsternis, Sonnenglut, Sturmböen, Riss */
export type CineSky = 'starSpiral' | 'stormSpiral' | 'thunderhead' | 'eclipse' | 'sunburst' | 'gale' | 'rift';
/** was in Akt 2 entsteht */
export type CineThreat =
  | 'meteors' | 'bladeWave' | 'dash' | 'saw' | 'armada' | 'fistFlood' | 'trench' | 'vortex' | 'dragons' | 'glacier' | 'tsunami'
  | 'tornado' | 'bolt' | 'sunRing' | 'sickleRain'
  /** 4.93A: 24 Blitzeinschläge um das Ziel, der Zentralschlag der Welten-Teilung, Vorhut und Koloss-Meteorit */
  | 'boltOrbit' | 'worldSplit' | 'colossus'
  /** 4.93B-1: Teleport-Schnitt-Kaskade (sieben Blitz-Schnitte durch die Zielzone) */
  | 'flurry';

/** 4.93A: Zusatz der Kino-Endgame-Ultimates */
export interface CineKino {
  /** Kennung der Regie-Aktion (Zeitachse in `endgameDirector.ts`) */
  action: DirectorActionId;
  /** Manga-Impact-Frame: Dauer (ms) und Stil; Zeitmaß des Hit-Stops währenddessen */
  impactMs: number; impactStyle: 'ink' | 'inkInv' | 'inkBlue'; hitStop: number;
  /** zweite Einstellung in Akt 2 ab diesem Anteil (harter Schnitt) – Himmelssturz: die Kamera begleitet den Sturzflug des Kolosses */
  cut?: { at: number; shot: CineShot };
  /**
   * 4.93A-Fix: Akt 1 in drei Takten (`CHARGE_BEATS`): Helden-Nahaufnahme mit −11°, Spiral-Orbit über 120°, Apex-Überladung mit −14°.
   * Die Einstellungen schließen nahtlos aneinander an (Ende eines Takts = Anfang des nächsten).
   */
  charge?: readonly [CineShot, CineShot, CineShot];
  /** 4.93B-1-Overhaul: eigene Takt-Fenster von Akt 1 (Sturmflut: 0,55 / 1,10 / 1,65 s); fehlt es, die gemeinsamen `CHARGE_BEATS` */
  beats?: readonly ChargeBeat[];
  /** 4.93B-1-Overhaul: Pose je Takt (Kauern m, Vorlage, Blick, Drehung – rad): Kopf gesenkt → tiefe Iai-Haltung → gespannt */
  beatPose?: readonly { crouch: number; lean: number; look: number; twist: number }[];
  /**
   * 4.93B-1-Overhaul: mehrere harte Schnitte in Akt 2 (Anteil des Akts, ab dem die Einstellung gilt; der erste bei 0) – mit eigener Fassung
   * für das Teleobjektiv am Steuerrad (`tele`; fehlt sie, rückt die Regie die Einstellung im Maßstab der Zone heran)
   */
  cuts?: readonly { at: number; shot: CineShot; tele?: CineShot }[];
  /** 4.93B-1-Overhaul: Mikro-Hit-Stops in Akt 2 (Beginn in echten s ab Akt-2-Beginn), Dauer (s) und Zeitmaß */
  stops?: readonly number[]; stopDur?: number; stopScale?: number;
  /** 4.93B-1-Overhaul: harter Schnitt in Akt 3 nach der Manga-Tusche (Anteil von Akt 3) auf die Landung */
  cut3?: { at: number; shot: CineShot };
  /** 4.93B-1-Overhaul: die Zeitlupe von Akt 3 bleibt bis zu diesem Anteil auf `slow3[0]` (Klick der Scheide), dann zurück in Echtzeit */
  slowHold?: number;
}

export interface UltimateCinematic {
  kind: CataclysmKind;
  /** Titel der Choreografie (wie das Ultimate) */
  title: string;
  /** die drei Akte in Worten (Kompendium, Prüfungen) */
  beats: readonly [string, string, string];
  /** Echtzeit-Dauer der Akte (s) */
  dur: readonly [number, number, number];
  pose: CinePose;
  sky: CineSky;
  threat: CineThreat;
  shots: readonly [CineShot, CineShot, CineShot];
  /** Impact-Bilder im Treffermoment (2 = Doppel: invertiert → Tusche; 3 – 4 mit länger stehender Tusche) */
  frames: number;
  /** Kamera-Stoß im Treffermoment: Stärke (0 … 1,5) und Richtung */
  kick: number; kickDir: 'fwd' | 'down' | 'up' | 'side';
  /** Zeitlupe in Akt 3 nach dem Standbild: Anfang → Ende */
  slow3: readonly [number, number];
  /** Aura der Vorbereitung, wenn sie von den Farben des Ultimates abweicht (Zweihänder: schwarz-smaragdgrün) */
  aura?: string; auraInk?: string;
  /**
   * 4.6J: Bildregelung in Akt 2 – Belichtung und Bloom als Faktoren (1 = unverändert). Große leuchtende Wände (Klingenwelle, Drachenwelle)
   * überstrahlten sonst das Bild; gedämpft bleiben Klingenwelle, Wasserdrache und Tusche-Konturen gestochen scharf.
   */
  grade2?: { exposure: number; bloom: number };
  /** 4.93A: Kino-Endgame-Ultimate (vier Phasen, Impact-Frame nach Millisekunden, Hit-Stop 0,04) */
  kino?: CineKino;
  /**
   * 4.93B-1: Akt 3 richtet sich nach der Zone statt nach der Blickrichtung der Figur – „vorn“ heißt dann: von der Zone weg (der Treffer liegt
   * hinter der Figur). Zu Fuß landet der Säbel-Kapitän mit dem Rücken zur Zone, am Steuerrad steht er ihr zugewandt; in beiden Fällen steht
   * die Kamera auf der Gegenseite und blickt durch den Kapitän auf die aufbrechende Zone.
   */
  awayFromImpact3?: boolean;
}

/** 4.6J: Akt-2-Bildregelung blendet so schnell ein und am Beginn von Akt 3 aus (echte s) */
export const GRADE_BLEND = 0.08;

// ---------------------------------------------------------------------------------------------------------------
// Die 15 Choreografien
// ---------------------------------------------------------------------------------------------------------------

/** 4.93A: Kino-Zusatz eines Ultimates aus seiner Zeitachse (Impact-Frame und Hit-Stop stehen nur dort) */
function kinoOf(action: DirectorActionId, charge: CineKino['charge'], cut?: CineKino['cut']): CineKino {
  const tl = DIRECTOR_TIMELINES[action];
  return { action, impactMs: tl.impactMs, impactStyle: tl.impactStyle, hitStop: tl.hitStop, cut, charge };
}

const K = (at: CineAnchorId, dist: number, az: number, dy: number, look: CineAnchorId, ly: number, fov: number, ahead = 0, roll = 0): CineKey => ({ at, dist, az, dy, look, ly, fov, ahead, roll });
const S = (from: CineKey, to: CineKey, ease: CineEase): CineShot => ({ from, to, ease });
const P = (id: CinePoseId, label: string, o: Partial<CinePose>): CinePose => ({
  id, label, clip: null, crouch: 0, lean: 0, look: 0, twist: 0, lift: 0, handR: 'offen', handL: 'offen', reachR: null, reachL: null, hold: false, whirl: 3, ...o,
});

/** 4.93B-1-Overhaul: Anteil eines Echtzeit-Punkts der Sturmflut an seinem Akt */
const sabreAct1 = chargeEndOf(SABRE_CHARGE_BEATS), sabreAct2 = SABRE_ULT.strike - sabreAct1, sabreAct3 = SABRE_ULT.total - SABRE_ULT.strike;
const inAct2 = (t: number) => Math.round(((t - sabreAct1) / sabreAct2) * 10000) / 10000;
const inAct3 = (t: number) => Math.round(((t - SABRE_ULT.strike) / sabreAct3) * 10000) / 10000;
/**
 * Kamera des Vorbeiflugs an der Klinge: knapp außerhalb der Schnitt-Sichel (Halbmesser 0,95 R vor der Zonenmitte in Schnitt-Richtung `i`),
 * leicht seitlich und in Fahrt um sie herum – die Sichel zieht quer durchs Bild (quer zur Linie stand die Kamera an der Sichel-Spitze und
 * sah sie nur von der Kante)
 */
const bladePass = (i: number): CineShot => {
  const a = SABRE_ULT.angles[i];
  return S(K('impact', 9.5, a + 0.3, 1.5, 'impact', 1.2, 50), K('impact', 8.6, a + 0.72, 1.35, 'impact', 1.15, 56), 'linear');
};
const SABRE_ACT2: Readonly<Record<string, CineShot>> = {
  // 4 Blitz-Antritt: Gischt-Explosion am Kapitän, die Kamera jagt ihm im Whip-Pan zur Zone hinterher
  blitzStart: S(K('origin', 3.6, 2.6, 1.3, 'origin', 1.0, 50), K('origin', 3.2, 2.85, 1.5, 'impact', 1.2, 58, 0, 0.14), 'snap'),
  // 6 steile Vogelperspektive auf das ganze Schnitt-Netz
  cutBird: S(K('impact', 5.5, 0.35, 15, 'impact', 0, 56), K('impact', 4.5, 0.95, 16.5, 'impact', 0, 52), 'inOut'),
  // 7 tiefe Untersicht gegen den verdunkelten Sturmhimmel
  cutLow: S(K('impact', 11.5, 2.2, 1.3, 'impact', 4.6, 58), K('impact', 10.5, 2.5, 1.35, 'impact', 5.6, 62), 'out'),
  // 8 diagonales Hochgeschwindigkeits-Tracking
  cutTrack: S(K('impact', 11, -0.8, 3.6, 'impact', 1.0, 58), K('impact', 6.5, -2.1, 1.5, 'impact', 1.2, 63), 'linear'),
  // 10 das Azur-Gitter verharrt, der Kapitän stößt von oben herab (Kamera tief jenseits der Zone, Blick zurück und nach oben)
  gridHold: S(K('impact', 13.5, 0.12, 1.9, 'impact', 4.4, 58), K('impact', 12, 0.18, 1.7, 'impact', 2.8, 54), 'out'),
};
const SEVEN_SEAS: UltimateCinematic = {
  kind: 'sevenSeas', title: 'Sturmflut der Hundert Schnitte',
  beats: [
    'Der Schwur des Korsaren: extremes Hero-Close-Up von schräg unten (42°, 15° Dutch-Tilt), Schatten über den Augen, Azur-Randlicht auf Blick und Klinge, der Himmel kippt in Sturmgrau-Blau; 180°-Iai-Orbit, Salzwasser und Azur-Fäden spiralen in die Scheide; Tsuba-Zoom (36°), Daumen-Klick, weißer Blitz – 140 ms Totenstille',
    'Blitz-Antritt in einer Gischt- und Luftdruck-Explosion (Azur-Abdruck, Whip-Pan); sieben Teleport-Schnitte aus vier Kino-Winkeln (Vorbeiflug an der Klinge, Vogelperspektive, Untersicht, diagonales Tracking), je 0,045 s Mikro-Hit-Stop; das Azur-Gitter verharrt, der Kapitän stößt von oben herab',
    '4-Beat-Manga-Tusche (4 × 90 ms bei 0,02×); Slow-Motion-Landung 8,5 m hinter dem Ziel im Halb-Profil (46°), 0,65 s Rückstecken – beim Einrast-Klick zerreißt das Gitter in Funken, Schockwelle und Fontänen',
  ],
  dur: [sabreAct1, sabreAct2, sabreAct3],
  // tiefe Iai-Haltung: rechte Hand am Griff des Säbels in der linken Hüftscheide, linke Hand am Scheidenmund
  pose: P('tideCrown', 'Iai-Haltung: Hand am Säbelgriff, Hand am Scheidenmund', { clip: [0.0, 0.1], crouch: 0.28, lean: 0.4, look: 0.04, twist: 0.32, lift: 0, handR: 'griff', handL: 'griff', reachR: [-0.04, 1.04, 0.3, 0.13, 0.98, 0.21], reachL: [0.26, 1.0, 0.16, 0.2, 0.94, 0.12], hold: false, whirl: 8 }),
  sky: 'stormSpiral', threat: 'flurry',
  shots: [
    S(K('chest', 2.2, 0.5, -0.32, 'head', 0.02, 46, 0, 0.262), K('chest', 1.75, 0.4, -0.3, 'head', 0.03, 42, 0, 0.262), 'out'),
    SABRE_ACT2.blitzStart,
    // 11 Manga-Tusche: die Einstellung steht (Zeitlupe 0,02×) auf dem pulsierenden Gitter und dem X-Kreuzschnitt
    S(K('impact', 10.5, 0.2, 2.6, 'impact', 1.6, 52), K('impact', 10.3, 0.21, 2.55, 'impact', 1.55, 51), 'linear'),
  ],
  frames: 4, kick: 1.35, kickDir: 'side', slow3: [SABRE_ULT.slow, 1], awayFromImpact3: true,
  kino: {
    ...kinoOf('saebel.u', [
      // 1 Hero-Untersicht-Cut: schräg von unten, 42°, 15° Dutch-Tilt – der Kapitän senkt den Kopf
      S(K('chest', 2.2, 0.5, -0.32, 'head', 0.02, 46, 0, 0.262), K('chest', 1.75, 0.4, -0.3, 'head', 0.03, 42, 0, 0.262), 'out'),
      // 2 180°-Iai-Sog-Orbit: tiefe Halbkreis-Fahrt um den geduckten Kapitän
      S(K('chest', 1.8, 0.4, -0.3, 'head', 0.0, 42, 0, 0.2), K('chest', 2.4, 0.4 + Math.PI, -0.12, 'hand', 0.05, 44, 0, 0.06), 'inOut'),
      // 3 Tsuba-Spannungs-Zoom: harter Schnitt, rascher Zoom auf die Hand am Schwertgriff (36°)
      S(K('hand', 1.4, 1.25, 0.2, 'hand', 0.02, 44, 0, 0.04), K('hand', 0.8, 1.15, 0.1, 'hand', 0, 36, 0, 0.02), 'snap'),
    ]),
    beats: SABRE_CHARGE_BEATS,
    beatPose: [
      { crouch: 0.1, lean: 0.06, look: -0.32, twist: 0.22 },
      { crouch: 0.3, lean: 0.44, look: 0.04, twist: 0.34 },
      { crouch: 0.32, lean: 0.46, look: 0.1, twist: 0.3 },
    ],
    cuts: SABRE_SHOTS.filter((sh) => sh.act === 1).map((sh) => ({
      at: inAct2(sh.from),
      shot: sh.angle === 'bladePass' ? bladePass(sh.cuts?.[0] ?? 0) : SABRE_ACT2[sh.id],
    })),
    stops: SABRE_ULT.cuts.map((c) => Math.round((c - sabreAct1) * 10000) / 10000), stopDur: SABRE_ULT.microStop, stopScale: SABRE_ULT.microScale,
    // 12 Slow-Motion-Landung: heroisches Halb-Profil (46°) von der Gegenseite der Zone, langsamer Push-in
    cut3: { at: inAct3(SABRE_ULT.manga[1]), shot: S(K('chest', 3.8, 0.85, 0.12, 'chest', 0.08, 46), K('chest', 3.3, 0.72, 0.18, 'chest', 0.12, 46), 'out') },
    slowHold: inAct3(SABRE_ULT.click),
  },
};

export const ULTIMATE_CINEMATICS: Readonly<Record<CataclysmKind, UltimateCinematic>> = {
  // 4.93A – Stufe 101: Himmelssturz in vier Stufen (4,2 s). Akt 1 = Stufe 1 (Schwerkraft-Umkehr), Akt 2 = Stufe 2 (Vorhut-Bombardement) und
  // nach dem Schnitt Stufe 3 (die Kamera begleitet den Sturzflug des Kolosses), Akt 3 = Stufe 4 (Impact-Frame, Kataklysmus, Weitwinkel)
  skyfall: {
    kind: 'skyfall', title: 'Himmelssturz',
    beats: [
      'Schwerkraft-Umkehr: lila Gravitations-Ringe, Kiesel und Tropfen schweben nach oben, die Kamera sinkt tief hinter den Kapitän und blickt steil in den aufreißenden Himmel',
      'Vorhut-Bombardement: fünf brennende Meteoriten durchschlagen die glutrot-violette Wolkendecke; dann rast der 45 m große Koloss mit Plasma-Bugwelle herab, die Kamera begleitet den Sturzflug',
      'Stille, invertierter Schwarz-Weiß-Impact-Frame, 120 m hohe Wasser- bzw. Lava-Fontäne, aufgerissener Krater, zerbrechende Kriegsschiffe',
    ],
    dur: [1.05, 1.7, 1.45],
    pose: P('gravityCall', 'Hand zum aufreißenden Himmel', { clip: [0.0, 0.2], look: 0.55, lean: -0.14, lift: 0.5, handR: 'offen', handL: 'offen', reachR: [-0.3, 1.5, 0.3, -0.14, 2.1, 0.14], hold: true, whirl: 6 }),
    sky: 'starSpiral', threat: 'colossus',
    shots: [
      // Die Kamera sinkt tief und dicht hinter den Kapitän (1,9 m, 0,5 m über dem Boden) und blickt an ihm entlang steil in den aufreißenden
      // Himmel; Sichtfeld −11°. Der Blickpunkt bleibt am Kopf: mit dem Himmels-Anker als Ziel verließ die Figur das Bild schon nach einem
      // Zehntel der Fahrt (und die Kamera schnitt 3 m hinter ihr in Bodenwellen) – so bleiben Pose und erhobene Hand bis zum Schluss im Bild
      S(K('origin', 5.0, 2.65, 1.1, 'head', 0.7, 54), K('origin', 1.9, 3.0, 0.5, 'head', 0.55, 43), 'inOut'),
      // Stufe 2: weite Totale auf das Bombardement (der Blick folgt dem jeweils stürzenden Vorhut-Meteoriten)
      S(K('origin', 9, 2.4, 2.2, 'threat', 0, 60), K('origin', 12, 2.2, 3.4, 'impact', 8, 64), 'inOut'),
      // Stufe 4: Weitwinkel-Rückzug vor der Fontäne
      S(K('impact', 62, 2.6, 18, 'impact', 10, 56), K('impact', 96, 2.9, 34, 'impact', 24, 63), 'out'),
    ],
    frames: 4, kick: 1.5, kickDir: 'down', slow3: [0.3, 1],
    // Stufe 3: Verfolgungskamera seitlich vor dem Koloss (der Anker `threat` wandert mit ihm herab) – aus 215 → 150 m, erst von unten gegen
    // den glutroten Himmel, am Ende knapp über ihm. Näher als 120 m steht die Kamera in der Plasma-Bugwelle (36 m Radius, 130 m Schweif):
    // dann füllt die leuchtende Hülle das ganze Bild und der gefurchte Brocken ist nicht mehr zu erkennen
    kino: kinoOf('kosmos.u', [
      // Takt 1: Helden-Nahaufnahme von vorn links, der Himmel bricht auf (54° → 43°)
      S(K('origin', 4.6, 0.62, 1.0, 'head', 0.35, 54), K('origin', 2.5, 0.9, 0.75, 'head', 0.4, 43), 'out'),
      // Takt 2: Spiral-Orbit um 120° hinter den Kapitän, die Kamera sinkt, Kiesel und Tropfen werden nach oben gesogen
      S(K('origin', 2.5, 0.9, 0.75, 'head', 0.4, 43), K('origin', 2.1, 3.0, 0.5, 'head', 0.55, 44), 'inOut'),
      // Takt 3: Apex-Überladung – dicht hinter ihm, steil in den aufreißenden Himmel (40° = −14°)
      S(K('origin', 2.1, 3.0, 0.5, 'head', 0.55, 44), K('origin', 1.9, 3.05, 0.45, 'head', 0.62, 40), 'snap'),
    ], { at: 0.9 / 1.7, shot: S(K('threat', 215, 1.95, -34, 'threat', -10, 46), K('threat', 150, 2.25, 12, 'threat', -8, 56), 'linear') }),
  },
  horizonCut: {
    kind: 'horizonCut', title: 'Himmelsspalter: Horizont-Zäsur',
    beats: [
      'Tiefes, zweihändiges Anziehen der schwarz-smaragdgrün umhüllten Klinge',
      'Seitliche Verfolgungskamera: die 180 m breite Klingenwelle rast über das Wasser',
      'Tusche-Impact-Frame exakt beim Auseinanderkippen von Bug- und Heckhälfte des Kriegsschiffs',
    ],
    dur: [0.32, 0.38, 0.36],
    pose: P('twoHandDraw', 'Zweihändiges Anziehen', { clip: [0.16, 0.38], crouch: 0.14, lean: 0.2, twist: 0.3, handR: 'griff', handL: 'griff', whirl: 4 }),
    sky: 'rift', threat: 'bladeWave',
    shots: [
      S(K('hand', 1.6, 1.15, -0.15, 'hand', 0.15, 38, 0, 0.1), K('chest', 2.1, 1.5, -0.55, 'head', 0.1, 40, 0, 0.04), 'out'),
      // jenseits des Kriegsschiffs knapp über dem Wasser, Blick zurück: die Klingenwelle rast als leuchtende Linie heran (die Energiesichel liegt
      // flach in Deckshöhe – von oben oder dicht dahinter deckte ihr Leuchten das ganze Bild zu)
      S(K('impact', 28, 0.75, 1.0, 'threat', 0.5, 50), K('impact', 21, 0.45, 1.6, 'threat', 1.5, 58), 'inOut'),
      S(K('impact', 18, 1.9, 5, 'impact', 2, 50), K('impact', 26, 2.2, 8, 'impact', 1, 56), 'out'),
    ],
    frames: 3, kick: 1.1, kickDir: 'side', slow3: [0.3, 1],
    aura: '#2AE0A0', auraInk: '#03140C',
    grade2: { exposure: 0.8, bloom: 0.35 },
  },
  iaiWorldBreak: {
    kind: 'iaiWorldBreak', title: 'Lautloser Blitz: Iaijutsu-Weltenbruch',
    beats: [
      'Extrem tiefe Nahaufnahme auf Daumen und Schwertgriff',
      'Überschall-Dash-Schnitt durch alle Gegner hindurch bis in die tiefe Landepose',
      'Nahaufnahme auf die Schwertscheide beim metallischen Einrast-Klick, Schwarz-Weiß-Impact-Frame, alle durchquerten Schiffe zerbrechen entlang leuchtender Raumrisse',
    ],
    dur: [0.32, 0.38, 0.38],
    pose: P('thumbHilt', 'Daumen am Schwertgriff', { clip: [0.02, 0.1], crouch: 0.16, lean: 0.28, handR: 'griff', whirl: 2 }),
    sky: 'rift', threat: 'dash',
    shots: [
      S(K('hand', 1.15, 0.55, -0.35, 'hand', 0.1, 34, 0, 0.1), K('hand', 0.95, 0.7, -0.3, 'hand', 0.12, 30, 0, 0.05), 'inOut'),
      S(K('chest', 6, 1.45, 0.4, 'chest', 0, 58), K('chest', 4.2, 1.9, -0.3, 'chest', 0, 46), 'out'),
      S(K('hip', 0.75, 1.3, 0.05, 'hip', 0, 32), K('path', 22, 2.2, 7, 'path', 1, 58), 'hold'),
    ],
    frames: 4, kick: 0.9, kickDir: 'side', slow3: [0.22, 1],
  },
  sawCyclone: {
    kind: 'sawCyclone', title: 'Klingen-Zyklon: Tausend-Schnitt-Wirbel',
    beats: [
      'Akrobatischer Hochsprung mit gekreuzten Klingen',
      'Action-Verfolgungskamera direkt hinter der rotierenden 360°-Klingen-Kreissäge beim Durchfräsen von Bug bis Heck',
      'Impact-Frame: die Schiffe brechen in vier Sektionen auseinander',
    ],
    dur: [0.32, 0.38, 0.36],
    pose: P('crossJump', 'Gekreuzte Klingen im Sprung', { lift: 1.5, handR: 'griff', handL: 'griff', reachR: [-0.3, 1.3, 0.25, 0.12, 1.4, 0.34], reachL: [0.3, 1.3, 0.25, -0.12, 1.42, 0.34], whirl: 6 }),
    sky: 'gale', threat: 'saw',
    shots: [
      S(K('origin', 3.2, 0.6, 0.7, 'head', 0, 44), K('origin', 3.6, 0.9, 0.5, 'head', 0.3, 50), 'out'),
      S(K('threat', 5, 3.14, 1.6, 'threat', 0.6, 62, 4), K('threat', 6.5, 2.9, 2.2, 'threat', 0.5, 64, 8), 'linear'),
      S(K('impact', 16, 2.4, 6, 'impact', 1.5, 52), K('impact', 22, 2.6, 9, 'impact', 0.5, 56), 'out'),
    ],
    frames: 2, kick: 1.0, kickDir: 'fwd', slow3: [0.3, 1],
  },
  // 4.93B-1-Overhaul – Stufe 60, Säbel: „Sturmflut der Hundert Schnitte“ als 5,2-s-Storyboard aus 12 Einstellungen (`SABRE_SHOTS`):
  // Akt I 1,65 s (Hero-Untersicht 42° mit 15° Dutch-Tilt → 180°-Iai-Orbit → Tsuba-Zoom 36° mit 140 ms Totenstille), Akt II 1,8 s (Blitz-Antritt
  // mit Whip-Pan, sieben Teleport-Schnitte aus vier Winkeln mit Mikro-Hit-Stops, das Azur-Gitter), Akt III 1,75 s (4-Beat-Manga-Tusche,
  // Slow-Motion-Landung im Halb-Profil 46°, 0,65 s Rückstecken, Klick → Detonation; die Zeitlupe hält bis zum Klick)
  sevenSeas: SEVEN_SEAS,
  // 4.93A – Stufe 60, Schneller Faustkämpfer: „Sturmfaust der Tausend Blitze“ (3,55 s = 1,05 in drei Takten + 0,6 + 1,9)
  fistStorm: {
    kind: 'fistStorm', title: 'Sturmfaust der Tausend Blitze',
    beats: [
      'Der Himmel verdunkelt sich, blaue Blitze tanzen um Fäuste bzw. Masten – tiefe Untersicht, die Kamera zieht heran',
      '24 Hochgeschwindigkeits-Blitzeinschläge umkreisen das Ziel bzw. Gegnerschiff, die Kamera peitscht der Bahn hinterher',
      'Stille, blau-weißer Manga-Impact-Frame, der Zentralschlag sprengt eine riesige Kugelblitz-Kuppel auf und zerbricht das Zielschiff',
    ],
    dur: [1.05, 0.6, 1.9],
    pose: P('stormCrown', 'Sturmkrone der Fäuste', { clip: [0.0, 0.05], crouch: 0.24, lean: 0.3, look: 0.1, twist: 0.25, lift: 0.2, handR: 'faust', handL: 'faust', reachR: [-0.24, 1.1, -0.1, -0.1, 1.42, 0.5], reachL: [0.2, 1.3, 0.25, 0.18, 1.5, 0.3], whirl: 8 }),
    sky: 'stormSpiral', threat: 'boltOrbit',
    shots: [
      // Low-Angle-Zoom: Sichtfeld −9°
      S(K('feet', 3.4, 0.5, 0.25, 'head', 0.1, 52), K('feet', 2.4, 0.72, 0.12, 'head', 0.25, 43), 'out'),
      // Peitschen-Schnitt von der Figur auf das umkreiste Ziel
      S(K('chest', 5.5, 2.6, 1.6, 'impact', 2, 58, 0, 0.08), K('impact', 24, 2.2, 7, 'impact', 3, 62), 'snap'),
      // Weitwinkel-Rückzug (+7°) vor der Kugelblitz-Kuppel
      S(K('impact', 20, 2.5, 6, 'impact', 3, 55), K('impact', 38, 2.8, 14, 'impact', 1, 62), 'out'),
    ],
    frames: 4, kick: 1.4, kickDir: 'fwd', slow3: [0.3, 1],
    kino: kinoOf('sturmfaust.u', [
      // Takt 1: Helden-Nahaufnahme von vorn links, Untersicht, blaue Blitze reißen den Himmel auf (54° → 43°)
      S(K('feet', 3.4, 0.5, 0.25, 'head', 0.1, 54), K('chest', 1.9, 0.62, 0.3, 'head', 0.12, 43), 'out'),
      // Takt 2: Spiral-Orbit um 120°, steigend – die Blitze werden zu den Fäusten gesogen
      S(K('chest', 1.9, 0.62, 0.3, 'head', 0.12, 43), K('chest', 2.3, 2.71, 0.85, 'head', 0.2, 45), 'inOut'),
      // Takt 3: Apex-Überladung – hinter ihm in Brusthöhe auf die glühenden Fäuste (40° = −14°), dann 55 ms Totenstille. (Tief von unten
      // stand nur noch heller Himmel bzw. die Hutkrempe als schwarze Fläche im Bild.)
      S(K('chest', 2.3, 2.71, 0.85, 'head', 0.2, 45), K('chest', 2.1, 2.78, 0.5, 'chest', 0.15, 40), 'snap'),
    ]),
  },
  // 4.93A – Stufe 60, Kräftiger Faustkämpfer: „Weltenbrecher-Erdspalter“ (3,65 s = 1,05 in drei Takten + 0,5 + 2,1)
  oceanSplit: {
    kind: 'oceanSplit', title: 'Weltenbrecher-Erdspalter',
    beats: [
      'Beide Fäuste glühen tektonisch-golden, die Kamera fährt knapp über Boden bzw. Deck, die Erde grollt',
      'Der Zentralschlag fährt nieder – tiefe Blickachse entlang der Schlagrichtung',
      'Stille, invertierter Manga-Impact-Frame: an Land reißt ein glühender Magma-Graben auf, auf See teilt die Schockwelle das Meer bis zum Grund und zerbricht das Zielschiff in zwei Hälften',
    ],
    dur: [1.05, 0.5, 2.1],
    pose: P('worldBreaker', 'Weltenbrecher-Stand', { clip: [0.1, 0.215], crouch: 0.3, lean: 0.34, look: -0.1, twist: 0.2, handR: 'faust', handL: 'faust', reachR: [-0.3, 1.5, 0.2, -0.2, 1.95, 0.25], reachL: [0.3, 1.5, 0.2, 0.2, 1.95, 0.25], whirl: 5 }),
    sky: 'rift', threat: 'worldSplit',
    shots: [
      // knapp über dem Boden, Sichtfeld −8°
      S(K('feet', 4.2, 0.9, 0.18, 'chest', 0, 50), K('feet', 2.6, 1.15, 0.1, 'chest', 0.15, 42), 'inOut'),
      S(K('feet', 3.4, 3.14, 1.2, 'feet', 0.6, 54, 12), K('feet', 4.2, 3.0, 0.7, 'feet', -0.5, 60, 30), 'snap'),
      S(K('impact', 22, 2.0, 7, 'impact', -2, 55), K('impact', 34, 2.35, 13, 'impact', -3, 62), 'out'),
    ],
    frames: 4, kick: 1.5, kickDir: 'down', slow3: [0.3, 1],
    kino: kinoOf('erdspalter.u', [
      // Takt 1: Helden-Nahaufnahme knapp über dem Boden, der Himmel bricht golden auf (52° → 41°)
      S(K('feet', 4.2, 0.9, 0.18, 'chest', 0, 52), K('chest', 2.0, 0.75, 0.2, 'head', 0.05, 41), 'out'),
      // Takt 2: Spiral-Orbit um 120° – Gestein und Staub werden spiralförmig zu den Fäusten gesogen
      S(K('chest', 2.0, 0.75, 0.2, 'head', 0.05, 41), K('chest', 2.6, 2.84, 0.6, 'head', 0.1, 43), 'inOut'),
      // Takt 3: Apex-Überladung – hinter ihm in Brusthöhe, der bebende Boden im Bild (38° = −14°), dann 55 ms Totenstille
      S(K('chest', 2.6, 2.84, 0.6, 'head', 0.1, 43), K('chest', 2.3, 2.95, 0.45, 'chest', 0.1, 38), 'snap'),
    ]),
  },
  blackHole: {
    kind: 'blackHole', title: '7. Form: Ereignishorizont – Schwarzer Abgrund',
    beats: [
      'Finstere Sphäre in der Handfläche, das Licht verzerrt sich um sie',
      'Weitwinkel-Sog-Kamera: Schiffe und Trümmer werden spiralförmig ins Zentrum gezogen',
      'Impact-Frame bei der Implosion, dann Explosion nach außen',
    ],
    dur: [0.33, 0.4, 0.38],
    pose: P('palmSphere', 'Sphäre in der Handfläche', { clip: [0.08, 0.2], look: -0.18, handR: 'offen', reachR: [-0.14, 1.28, 0.42, -0.1, 1.34, 0.5], hold: true, whirl: 4 }),
    sky: 'eclipse', threat: 'vortex',
    shots: [
      S(K('hand', 1.1, 0.6, 0.1, 'hand', 0, 36), K('hand', 0.85, 0.75, 0.15, 'hand', 0.05, 34), 'inOut'),
      S(K('threat', 26, 2.6, 11, 'threat', 0, 68), K('threat', 22, 3.3, 9, 'threat', 0, 70), 'linear'),
      S(K('threat', 18, 3.2, 7, 'threat', 0, 60), K('threat', 32, 3.4, 12, 'threat', 0, 64), 'snap'),
    ],
    frames: 4, kick: 1.2, kickDir: 'fwd', slow3: [0.25, 1],
  },
  fireDragons: {
    kind: 'fireDragons', title: '7. Form: Purpur-Sonneninferno',
    beats: [
      'Wirbelnde Flammen-Spiralen um beide Arme',
      'Dynamischer Schwenk entlang des sich windenden 3D-Feuerdrachen-Wirbelsturms',
      'Impact-Frame mit verkohlten Schiffsrümpfen und Lavarissen',
    ],
    dur: [0.32, 0.4, 0.36],
    pose: P('flameArms', 'Flammen um beide Arme', { clip: [0.08, 0.2], handR: 'faust', handL: 'faust', reachR: [-0.45, 1.2, 0.25, -0.38, 1.55, 0.35], reachL: [0.45, 1.2, 0.25, 0.38, 1.55, 0.35], whirl: 5 }),
    sky: 'sunburst', threat: 'dragons',
    shots: [
      S(K('chest', 2.0, 0.5, 0.1, 'chest', 0.2, 42), K('chest', 1.6, 0.8, 0.2, 'chest', 0.25, 40), 'out'),
      S(K('threat', 20, 1.9, 10, 'threat', 0, 58), K('threat', 18, 1.2, 12, 'threat', 2, 60), 'inOut'),
      S(K('impact', 18, 2.2, 6, 'impact', 1, 54), K('impact', 24, 2.45, 9, 'impact', 1, 58), 'out'),
    ],
    frames: 3, kick: 1.0, kickDir: 'fwd', slow3: [0.3, 1],
  },
  glacier: {
    kind: 'glacier', title: '7. Form: Ewiger Gletscher-Kataklysmus',
    beats: [
      'Handflächen-Aufschlag, eine Eiswelle friert blitzschnell über das Meer',
      'Tiefe Untersicht: Gletschersäulen schießen aus dem Wasser und heben das Schiff an',
      'Impact-Frame beim Zersplittern des Eises',
    ],
    dur: [0.33, 0.4, 0.36],
    pose: P('palmSlam', 'Handflächen-Aufschlag', { clip: [0.25, 0.55], crouch: 0.3, lean: 0.45, handR: 'offen', handL: 'offen', whirl: 3 }),
    sky: 'rift', threat: 'glacier',
    shots: [
      S(K('feet', 2.6, 1.0, 0.6, 'chest', -0.2, 44), K('feet', 3.2, 1.3, 1.1, 'chest', -0.45, 48), 'out'),
      S(K('impact', 14, 2.4, -0.5, 'impact', 3.5, 58), K('impact', 12, 2.6, 0.2, 'impact', 5.5, 60), 'inOut'),
      S(K('impact', 16, 2.6, 4, 'impact', 6, 56), K('impact', 24, 2.8, 8, 'impact', 3, 60), 'out'),
    ],
    frames: 3, kick: 1.0, kickDir: 'up', slow3: [0.3, 1],
  },
  floodDragon: {
    kind: 'floodDragon', title: '7. Form: Tiefsee-Sintflutdrache',
    beats: [
      'Fließende Doppelhand-Bewegung, ein Wasserstrudel steigt auf',
      'Dramatische Untersicht vor der türmenden Tsunami-Drachenwelle',
      'Impact-Frame beim Kentern der Schiffe',
    ],
    dur: [0.33, 0.4, 0.36],
    pose: P('flowHands', 'Fließende Doppelhand', { clip: [0.1, 0.24], handR: 'offen', handL: 'offen', reachR: [-0.4, 1.0, 0.3, -0.2, 1.55, 0.5], reachL: [0.4, 1.0, 0.3, 0.2, 1.55, 0.5], whirl: 4 }),
    sky: 'stormSpiral', threat: 'tsunami',
    shots: [
      S(K('chest', 3.2, 0.7, 0.1, 'chest', 0.2, 44), K('chest', 2.8, 1.0, -0.1, 'head', 0.2, 44), 'inOut'),
      // Untersicht von hinter der Figur, Blick über den Bug nach vorn: die Drachenwelle bäumt sich vor den Schiffen auf, dahinter das dunkle Meer
      // (vor dem hellen Taghimmel ging die durchscheinende Wasserwand unter; die Regie dunkelt den Himmel beim Flutdrachen zusätzlich ab)
      S(K('threat', 11, 3.0, -4.5, 'threat', -4, 60, 14), K('threat', 9, 2.75, -5, 'threat', -2.5, 64, 18), 'inOut'),
      S(K('impact', 18, 1.8, 6, 'impact', 1, 54), K('impact', 24, 2.1, 9, 'impact', 1, 58), 'out'),
    ],
    frames: 3, kick: 1.1, kickDir: 'fwd', slow3: [0.3, 1],
    grade2: { exposure: 0.78, bloom: 0.3 },
  },
  vacuumStorm: {
    kind: 'vacuumStorm', title: '7. Form: Vakuum-Himmelssturm',
    beats: [
      'Klingenartige Windböen sammeln sich um die Figur',
      'Kreisende Kamera um den gewaltigen Vakuum-Tornado voller Windsicheln',
      'Impact-Frame beim Wegschleudern der Ziele',
    ],
    dur: [0.32, 0.4, 0.34],
    pose: P('windGather', 'Böen sammeln', { clip: [0.1, 0.24], handR: 'offen', handL: 'offen', reachR: [-0.55, 1.35, 0.1, -0.35, 1.45, 0.4], reachL: [0.55, 1.35, 0.1, 0.35, 1.45, 0.4], whirl: 8 }),
    sky: 'gale', threat: 'tornado',
    shots: [
      S(K('chest', 2.4, 0.4, 0.3, 'chest', 0.1, 46), K('chest', 2.0, 1.4, 0.2, 'head', 0, 44), 'inOut'),
      S(K('threat', 40, 2.4, 24, 'threat', 4, 58), K('threat', 36, 3.8, 28, 'threat', 6, 60), 'linear'),
      S(K('impact', 20, 2.6, 8, 'impact', 3, 56), K('impact', 28, 2.9, 12, 'impact', 2, 60), 'out'),
    ],
    frames: 2, kick: 1.0, kickDir: 'side', slow3: [0.3, 1],
  },
  thunderJudgment: {
    kind: 'thunderJudgment', title: '7. Form: Donnergott-Urteil',
    beats: [
      'Raketenartiger Aufstieg in eine schwarze Gewitterwolke',
      'Blick von oben schräg hinab auf den herabstürzenden zwölfästigen Fraktal-Hauptblitz',
      'Greller Tusche-Impact-Frame: gesprengte Masten, Plasma-Gischtringe',
    ],
    dur: [0.33, 0.42, 0.36],
    pose: P('rocketRise', 'Raketenaufstieg', { clip: [0.12, 0.24], crouch: 0.1, look: 0.45, lift: 3.4, handR: 'faust', reachR: [-0.14, 1.9, 0.14, -0.1, 2.12, 0.06], whirl: 7 }),
    sky: 'thunderhead', threat: 'bolt',
    shots: [
      S(K('origin', 4.5, 0.5, 0.4, 'head', 0.4, 50), K('origin', 5, 0.65, 0.2, 'head', 1.5, 58), 'out'),
      S(K('head', 4, 2.9, 2.5, 'threat', 0, 60, 0, 0.1), K('head', 5, 3.3, 3.5, 'impact', 0, 62, 0, -0.05), 'inOut'),
      S(K('impact', 22, 2.5, 9, 'impact', 2, 58), K('impact', 30, 2.7, 13, 'impact', 1, 60), 'out'),
    ],
    frames: 4, kick: 1.3, kickDir: 'down', slow3: [0.26, 1],
  },
  sunDance: {
    kind: 'sunDance', title: '7. Form: Zenit-Sonnentanz',
    beats: [
      'Ein blendender Sonnen-Kranz entzündet sich hinter den Schultern',
      'Dynamische Spiral-Kamera um den rotierenden Sonnen-Feuerring',
      'Impact-Frame mit glühenden Wracks',
    ],
    dur: [0.33, 0.4, 0.36],
    pose: P('sunCrown', 'Sonnen-Kranz', { clip: [0.1, 0.24], lean: -0.15, look: 0.2, handR: 'offen', handL: 'offen', reachR: [-0.62, 1.45, 0.05, -0.66, 1.62, 0.0], reachL: [0.62, 1.45, 0.05, 0.66, 1.62, 0.0], whirl: 3 }),
    sky: 'sunburst', threat: 'sunRing',
    shots: [
      S(K('chest', 2.6, 0.25, -0.3, 'head', 0.1, 42), K('chest', 2.2, 0.15, -0.45, 'head', 0.3, 40), 'inOut'),
      S(K('feet', 9, 0.8, 1.2, 'chest', 0, 56), K('feet', 12, 2.9, 6, 'chest', 0, 58), 'inOut'),
      S(K('impact', 18, 2.3, 6, 'impact', 1, 54), K('impact', 25, 2.5, 9, 'impact', 1, 58), 'out'),
    ],
    frames: 3, kick: 1.0, kickDir: 'fwd', slow3: [0.3, 1],
  },
  // 4.7B Priester: Erzengel-Himmelsgericht – Akt 1 Lichtschwingen hinter den Schultern (Untersicht), Akt 2 die Kamera steigt mit den
  // Lichtsäulen in den aufreißenden Himmel, Akt 3 Gericht von oben: weiter Blick auf den Kreis der Säulen und das smaragdene Lebenslicht
  himmelsgericht: {
    kind: 'himmelsgericht', title: 'Erzengel-Himmelsgericht',
    beats: [
      'Lichtschwingen entfalten sich hinter den Schultern, die Hände öffnen sich zum Himmel',
      'Die Kamera steigt mit den Lichtsäulen auf, die Wolkendecke reißt golden auf',
      'Gericht von oben: der Säulenkreis schlägt ein, smaragdenes Lebenslicht steigt auf',
    ],
    dur: [0.34, 0.4, 0.38],
    pose: P('sunCrown', 'Erzengel-Schwingen', { clip: [0.1, 0.24], lean: -0.2, look: 0.35, handR: 'offen', handL: 'offen', reachR: [-0.5, 1.5, 0.1, -0.75, 1.95, 0.05], reachL: [0.5, 1.5, 0.1, 0.75, 1.95, 0.05], whirl: 2 }),
    sky: 'sunburst', threat: 'sunRing',
    shots: [
      S(K('chest', 2.4, -0.4, -0.2, 'head', 0.5, 44), K('chest', 2.0, -0.55, -0.35, 'head', 0.8, 42), 'inOut'),
      S(K('feet', 8, 1.2, 2, 'chest', 2, 56), K('feet', 10, 6.5, 4, 'head', 6, 60), 'inOut'),
      S(K('impact', 20, 9, 5, 'impact', 0, 56), K('impact', 26, 12, 8, 'impact', 0, 60), 'out'),
    ],
    frames: 3, kick: 1.0, kickDir: 'down', slow3: [0.3, 1],
  },
  bloodMoon: {
    kind: 'bloodMoon', title: '7. Form: Blutmond-Finsternis',
    beats: [
      'Die Hand zieht einen karmesinroten Halbkreis vor dem sich verdunkelnden Blutmond-Halo',
      'Weite Perspektive auf den herabregnenden Sichel-Sturm mit dunklen Tusche-Schweifen',
      'Impact-Frame beim Vierteilen der Schiffe',
    ],
    dur: [0.33, 0.4, 0.36],
    pose: P('crimsonArc', 'Karmesin-Halbkreis', { clip: [0.1, 0.24], look: 0.12, handR: 'offen', reachR: [0.35, 1.0, 0.45, -0.55, 1.75, 0.3], whirl: 4 }),
    sky: 'eclipse', threat: 'sickleRain',
    shots: [
      S(K('chest', 3.2, 0.25, -0.55, 'head', 0.35, 50, 0, -0.05), K('chest', 2.8, 0.1, -0.7, 'head', 0.55, 52, 0, 0.05), 'inOut'),
      S(K('chest', 18, 2.5, 9, 'chest', 0, 62, 14), K('chest', 22, 2.8, 12, 'chest', 0, 64, 18), 'linear'),
      S(K('impact', 18, 2.4, 6, 'impact', 1, 54), K('impact', 24, 2.6, 9, 'impact', 1, 58), 'out'),
    ],
    frames: 3, kick: 1.0, kickDir: 'side', slow3: [0.3, 1],
  },
};

/** Reihenfolge der 15 Choreografien (14 Stil-Ultimates wie in der Vorgabe + Himmelssturz zuerst) */
export const CINEMATIC_ORDER: readonly CataclysmKind[] = [
  'skyfall', 'horizonCut', 'iaiWorldBreak', 'sawCyclone', 'sevenSeas', 'fistStorm', 'oceanSplit', 'blackHole',
  'fireDragons', 'glacier', 'floodDragon', 'vacuumStorm', 'thunderJudgment', 'sunDance', 'bloodMoon',
  // 4.7B: Ultimate des Priesters
  'himmelsgericht',
];

// ---------------------------------------------------------------------------------------------------------------
// Zeit: Zeitmaß je Akt aus den Zeiten der Engine
// ---------------------------------------------------------------------------------------------------------------

export interface CineTiming {
  /** Zeitmaß in Akt 1 (Aufladen der Engine füllt den Akt) und Akt 2 (entscheidender Treffer fällt ans Ende) */
  s1: number; s2: number;
  /** Spielzeit von Akt 2 bis zum entscheidenden Treffer */
  g2: number;
  /** Einschlag der Engine am Anfang von Akt 2 (die Gefahr entsteht sichtbar) oder am Ende (der Einschlag selbst trifft) */
  strike: 'launch' | 'impact';
}

/** Zeitmaße für eine Choreografie und die Zeiten des Ultimates (schreibt in `out`) */
export function cineTiming(def: UltimateCinematic, spec: Pick<UltimateSpec, 'strikeAt' | 'lag' | 'charge'>, out: CineTiming = { s1: 0, s2: 0, g2: 0, strike: 'impact' }): CineTiming {
  const lag = Math.max(0, spec.lag || 0);
  out.strike = lag > 0 ? 'launch' : 'impact';
  out.g2 = Math.max(0, spec.strikeAt) + lag;
  out.s1 = Math.max(0.05, spec.charge / def.dur[0]);
  // 4.93B-1-Overhaul: Mikro-Hit-Stops in Akt 2 kosten Spielzeit – der Rest des Akts läuft entsprechend schneller (Sturmflut: genau Echtzeit)
  const k = def.kino, loss = k?.stops ? k.stops.length * (k.stopDur ?? 0) * (1 - (k.stopScale ?? 0)) : 0;
  out.s2 = Math.min(CINE.maxBuildScale, Math.max(0.05, out.g2 / Math.max(0.05, def.dur[1] - loss)));
  return out;
}

/** Gesamtdauer der drei Akte (s) */
export const cineTotal = (def: UltimateCinematic) => def.dur[0] + def.dur[1] + def.dur[2];
/** 4.93A: Läuft in Akt 2 gerade die zweite Einstellung (nach dem Schnitt)? */
export const cineAfterCut = (def: UltimateCinematic | null, act: number, u: number): boolean => !!def?.kino?.cut && act === 1 && u >= def.kino.cut.at;
/** 4.93B-1-Overhaul: läuft in Akt 2 gerade ein Mikro-Hit-Stop (t = echte s seit Beginn von Akt 2)? */
export function cineInStop(def: UltimateCinematic | null, t: number): boolean {
  const k = def?.kino;
  if (!k?.stops) return false;
  const d = k.stopDur ?? 0;
  for (const s of k.stops) if (t >= s && t < s + d) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------------------------
// Verläufe
// ---------------------------------------------------------------------------------------------------------------

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };
const smoother = (x: number) => { const k = clamp01(x); return k * k * k * (k * (k * 6 - 15) + 10); };

export function cineEase(e: CineEase, u: number): number {
  const x = clamp01(u);
  switch (e) {
    case 'linear': return x;
    case 'inOut': return smoother(x);
    case 'out': return 1 - (1 - x) * (1 - x) * (1 - x);
    case 'in': return x * x * x;
    // schneller Zoom-Stoß: fast alles im ersten Drittel
    case 'snap': return 1 - Math.pow(1 - x, 5);
    // Nahaufnahme hält ein Drittel des Akts, dann reißt die Kamera weit auf
    case 'hold': return smoother((x - 0.34) / 0.66);
    default: return x;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Kamera-Lage und Sichtlinien
// ---------------------------------------------------------------------------------------------------------------

/** Kamera einer Einstellung: Position, Blickpunkt, Sichtfeld (Grad), Neigung um die Blickachse (rad) */
export interface CineCam { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number; roll: number }
export const makeCam = (): CineCam => ({ px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 1, fov: 50, roll: 0 });

/**
 * Sichtprüfung der Welt: Anteil der Strecke A → B ohne Hindernis (1 = frei) – Rümpfe, Masten, Takelage, Mauern, Gelände. `margin` (m): so weit
 * vor dem Motiv endet die Prüfung (Standard 0,25: der Blickpunkt liegt oft auf Deck, im Rauch oder im eigenen Rumpf); die Prüfung auf den
 * Körper der Figur nimmt einen kleinen Rand – eine Reling direkt vor der Brust verdeckt sonst unbemerkt den ganzen Körper.
 */
export interface CineSight { free(ax: number, ay: number, az: number, bx: number, by: number, bz: number, margin?: number): number }
/** Rand der Körper-Prüfung (m): die Brust liegt im Körper, Figuren zählen nicht als Hindernis */
export const BODY_MARGIN = 0.06;

/**
 * Ausweich-Variante einer Einstellung nach der Sichtprüfung: Drehung um den Drehpunkt (rad), gespiegelt, Anheben (Anteil 0 … 1 einer
 * Höhe, die mit dem Abstand wächst: Nahaufnahmen nur ein Stück, weite Einstellungen bis 2,4 m), Heranrücken (Anteil des Abstands)
 */
export interface CineFix { yaw: number; mirror: boolean; lift: number; pull: number; free: number }
const makeFix = (): CineFix => ({ yaw: 0, mirror: false, lift: 0, pull: 1, free: 1 });
/**
 * Varianten in Prüfreihenfolge: wie geplant, gespiegelt, sanft bis deutlich gedreht (auch gespiegelt), von schräg hinten über die Schulter
 * (die Figur steht dicht an einer Reling oder Brüstung: dann ist vorn und seitlich alles zu, hinter ihr aber frei), angehoben, herangerückt
 */
const VARIANTS: readonly (readonly [yaw: number, mirror: boolean, lift: number, pull: number])[] = [
  [0, false, 0, 1], [0, true, 0, 1], [0.45, false, 0, 1], [-0.45, false, 0, 1], [0.45, true, 0, 1], [-0.45, true, 0, 1],
  [0.95, false, 0, 1], [-0.95, false, 0, 1], [1.5, false, 0, 1], [-1.5, false, 0, 1], [2.3, false, 0, 1], [-2.3, false, 0, 1],
  [Math.PI, false, 0, 1], [0, false, 1, 1], [0, false, 0, 0.62],
];
/** Höhe des Anhebens für einen Abstand (m) */
const liftFor = (dist: number) => Math.min(2.4, 0.4 + dist * 0.22);
/** Zeitpunkte je Akt, an denen die Sichtlinie geprüft wird */
const SIGHT_U = [0, 0.5, 1] as const;
/** Bezugspunkte an der Figur (Einstellungen darauf prüfen auch den Körper) */
const FIGURE_ANCHORS: readonly CineAnchorId[] = ['head', 'chest', 'hand', 'hip', 'feet', 'origin'];

const _from = new Vector3();
const _to = new Vector3();
const _focus = new Vector3();
const PA = pt(), PB = pt(), LA = pt(), LB = pt();

function anchorOf(a: CineAnchors, id: CineAnchorId): CinePoint { return a[id]; }

// ---------------------------------------------------------------------------------------------------------------
// Die Regie
// ---------------------------------------------------------------------------------------------------------------

export class UltimateCinematics {
  phase: CinePhase = 'idle';
  def: UltimateCinematic | null = null;
  /** Zeit in der laufenden Phase und seit dem Start (echte s) */
  t = 0;
  clock = 0;
  readonly timing: CineTiming = { s1: 0.32, s2: 1, g2: 0.38, strike: 'impact' };
  /** Zeitmaß der Spielzeit (Zeitlupe, Standbild im Treffermoment) – die Welt übernimmt es, solange die Regie läuft */
  timeScale = 1;
  /** Übernahme der Kamera, Kinobalken/HUD-Ausblendung, Augen-Leuchten, Einblendung der Pose (0 … 1) */
  camK = 0;
  barsK = 0;
  glow = 0;
  poseK = 0;
  /** 4.6J: Faktoren für Belichtung und Bloom (Akt-2-Bildregelung `grade2`; 1 = unverändert) */
  exposureK = 1;
  bloomK = 1;
  /** Clip-Stand der Pose (Anteil des Clips; −1 = Engine) und sichtbares Abheben (m) */
  clipU = -1;
  lift = 0;
  /** Treffermoment erreicht; `forced`: die Regie setzte ihn selbst (die Welt meldete ihn nicht rechtzeitig) – die Welt löst dann die Bilder aus */
  impacted = false;
  forced = false;
  /** Echtzeit, bis zu der im Treffermoment das Standbild stand (danach Zeitlupe von Akt 3) */
  private holdEnd = -1;
  /** Sichtprüfung für den laufenden Akt steht aus (die Welt ruft `resolve`) */
  resolvePending = false;
  /** Ausweich-Varianten je Akt */
  readonly fix: [CineFix, CineFix, CineFix] = [makeFix(), makeFix(), makeFix()];
  /** zuletzt berechnete Kamera (Ausgang der Überblendung beim nächsten Akt) */
  readonly cam: CineCam = makeCam();
  private readonly seamFrom: CineCam = makeCam();
  private seamOn = false;
  /** Zähler für Prüfungen */
  readonly stats = { starts: 0, acts: 0, impacts: 0, forced: 0, resolves: 0, blocked: 0, returns: 0, sightRays: 0 };

  get active(): boolean { return this.phase !== 'idle'; }
  /** Läuft einer der drei Akte (nicht die Rückkehr)? */
  get inActs(): boolean { return this.phase === 'prep' || this.phase === 'build' || this.phase === 'impact'; }
  /** Nummer des laufenden Akts (0 … 2; in der Rückkehr 2, sonst −1) */
  get actIndex(): number { return this.phase === 'prep' ? 0 : this.phase === 'build' ? 1 : this.phase === 'impact' || this.phase === 'return' ? 2 : -1; }
  /** Anteil des laufenden Akts (0 … 1) */
  get u(): number {
    const d = this.def;
    if (!d) return 0;
    const i = this.actIndex;
    if (i < 0) return 0;
    if (this.phase === 'return') return 1;
    return clamp01(this.t / d.dur[i]);
  }

  /** Sequenz beginnen (Ultimate ausgelöst): Akt 1 */
  start(kind: CataclysmKind, spec: Pick<UltimateSpec, 'strikeAt' | 'lag' | 'charge'>): UltimateCinematic {
    const def = ULTIMATE_CINEMATICS[kind];
    this.def = def;
    cineTiming(def, spec, this.timing);
    this.phase = 'prep';
    this.t = 0;
    this.clock = 0;
    this.impacted = false;
    this.forced = false;
    this.holdEnd = -1;
    this.seamOn = false;
    this.resolvePending = true;
    for (const f of this.fix) { f.yaw = 0; f.mirror = false; f.lift = 0; f.pull = 1; f.free = 1; }
    this.stats.starts++;
    this.stats.acts++;
    this.apply();
    return def;
  }

  /**
   * Der entscheidende Treffer (die Welt meldet ihn: Klinge rastet ein, Welle erreicht das Schiff, Meteor schlägt ein …): Akt 3 beginnt.
   * Gibt true zurück, wenn er die Sequenz weiterschaltet (dann zeigt die Welt die Impact-Bilder); doppelte Meldungen zählen nicht.
   */
  impact(): boolean {
    if (this.impacted || (this.phase !== 'prep' && this.phase !== 'build')) return false;
    this.impacted = true;
    this.stats.impacts++;
    this.enter('impact');
    return true;
  }

  private enter(p: CineActId) {
    // Ausgang der Überblendung: die zuletzt gezeigte Kamera
    const c = this.cam, s = this.seamFrom;
    s.px = c.px; s.py = c.py; s.pz = c.pz; s.lx = c.lx; s.ly = c.ly; s.lz = c.lz; s.fov = c.fov; s.roll = c.roll;
    // Akt 3 schneidet hart: das invertierte Bild verdeckt den Schnitt, und beide Impact-Bilder zeigen schon die Einstellung des Einschlags
    // (eine Überblendung zeigte darin halb den Himmel oder die Welle von Akt 2)
    this.seamOn = this.camK > 0.5 && p !== 'impact';
    this.phase = p;
    this.t = 0;
    this.holdEnd = -1;
    this.resolvePending = true;
    this.stats.acts++;
  }

  /**
   * Je Bild in ECHTZEIT. `framesLeft` = noch zu zeichnende Impact-Bilder (`AnimeImpactRig.framesLeft`): solange welche ausstehen, steht die
   * Spielzeit (Hit-Stop).
   */
  update(realDt: number, framesLeft = 0) {
    const d = this.def;
    if (this.phase === 'idle' || !d) { this.timeScale = 1; this.camK = 0; this.barsK = 0; this.glow = 0; this.poseK = 0; this.clipU = -1; this.lift = 0; this.exposureK = 1; this.bloomK = 1; return; }
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(realDt) ? realDt : 0));
    this.t += dt;
    this.clock += dt;
    switch (this.phase) {
      case 'prep':
        if (this.t >= d.dur[0]) this.enter('build');
        break;
      case 'build':
        // bleibt der Treffer der Welt aus (Szenenwechsel, Engine blockiert), setzt die Regie ihn selbst
        if (this.t >= d.dur[1] + CINE.overrun && !this.impacted) { this.forced = true; this.stats.forced++; this.impact(); }
        break;
      case 'impact':
        // 4.93A: der Impact-Frame der Kino-Endgame-Ultimates steht nach Zeit (35 – 95 ms), nicht nach gezeichneten Bildern
        if (d.kino) { if (this.holdEnd < 0 && this.t >= d.kino.impactMs / 1000) this.holdEnd = this.t; }
        else if (framesLeft <= 0 && this.holdEnd < 0) this.holdEnd = this.t;
        if (this.t >= d.dur[2] && (d.kino || framesLeft <= 0)) { this.phase = 'return'; this.t = 0; this.stats.returns++; }
        break;
      case 'return':
        if (this.t >= CINE.returnDur) { this.reset(); return; }
        break;
      default: break;
    }
    this.apply(framesLeft);
  }

  /** Zeitmaß und Einblendungen für den aktuellen Zeitpunkt */
  private apply(framesLeft = 0) {
    const d = this.def!;
    const u = this.u;
    const pose = d.pose;
    switch (this.phase) {
      case 'prep':
        this.timeScale = this.timing.s1;
        this.camK = smooth(this.t / CINE.cutIn);
        this.glow = smooth(u / 0.6);
        this.poseK = smooth(u / 0.45);
        this.clipU = pose.clip ? pose.clip[0] + (pose.clip[1] - pose.clip[0]) * smoother(u) : -1;
        this.lift = pose.lift * cineEase('out', u);
        break;
      case 'build':
        // 4.93B-1-Overhaul: die Mikro-Hit-Stops der Teleport-Schnitte (0,045 s bei 0,02×)
        this.timeScale = cineInStop(d, this.t) ? d.kino!.stopScale ?? 0.02 : this.timing.s2;
        this.camK = 1;
        this.glow = 0.75 + 0.25 * (1 - u);
        this.poseK = pose.hold ? 1 : 1 - smooth(u / 0.4);
        this.clipU = -1;
        this.lift = pose.lift * (1 - smooth(u / 0.55));
        break;
      case 'impact': {
        // Standbild, solange Impact-Bilder ausstehen; danach Zeitlupe, die in Echtzeit ausläuft
        // 4.93A: Kino-Endgame-Ultimates halten nicht ganz an – Hit-Stop mit Zeitmaß 0,04 für die Dauer des Impact-Frames
        if (d.kino && this.holdEnd < 0) this.timeScale = d.kino.hitStop;
        else if (!d.kino && (framesLeft > 0 || this.holdEnd < 0)) this.timeScale = 0;
        else {
          // 4.93B-1-Overhaul: die Zeitlupe hält bis `slowHold` (Klick der Scheide), danach läuft die Detonation zurück in Echtzeit
          const h0 = Math.max(this.holdEnd, (d.kino?.slowHold ?? 0) * d.dur[2]);
          const k = this.t < h0 ? 0 : smooth((this.t - h0) / Math.max(0.05, (d.dur[2] - h0) * (d.kino?.slowHold ? 0.3 : 1)));
          this.timeScale = d.slow3[0] + (d.slow3[1] - d.slow3[0]) * k;
        }
        this.camK = 1;
        this.glow = 0.5 * (1 - u);
        this.poseK = pose.hold ? 1 - smooth(u / 0.5) : 0;
        this.clipU = -1;
        this.lift = 0;
        break;
      }
      case 'return':
        this.timeScale = 1;
        this.camK = 1 - smoother(this.t / CINE.returnDur);
        this.glow = 0;
        this.poseK = 0;
        this.clipU = -1;
        this.lift = 0;
        break;
      default: break;
    }
    // Kinobalken und HUD: rasch hinein, in der Rückkehr heraus
    this.barsK = this.phase === 'return' ? 1 - smooth(this.t / CINE.barsOut) : smooth(this.clock / CINE.barsIn);
    // 4.6J: Akt-2-Bildregelung – blendet mit Akt 2 ein und im Treffermoment (unter dem invertierten Bild) wieder aus
    const g2 = d.grade2;
    let gk = 0;
    if (g2) {
      if (this.phase === 'build') gk = smooth(this.t / GRADE_BLEND);
      else if (this.phase === 'impact') gk = 1 - smooth(this.t / GRADE_BLEND);
    }
    this.exposureK = g2 ? 1 + (g2.exposure - 1) * gk : 1;
    this.bloomK = g2 ? 1 + (g2.bloom - 1) * gk : 1;
  }

  /**
   * Kamera eines Akts zum Anteil u (0 … 1) mit seiner Ausweich-Variante – rein, schreibt in `out`. Grundlage für `pose` und die Sichtprüfung.
   * `fix` = Variante (Standard: die gewählte des Akts).
   */
  keyPose(act: number, u: number, a: CineAnchors, out: CineCam, fix: CineFix = this.fix[act]): CineCam {
    const d = this.def;
    if (!d) return out;
    // 4.93A: harter Schnitt innerhalb von Akt 2 auf die zweite Einstellung (Himmelssturz: Sturzflug des Kolosses)
    const cut = act === 1 ? d.kino?.cut : undefined;
    const second = !!cut && u >= cut.at;
    // 4.93A-Fix: Akt 1 der Kino-Ultimates in drei Takten (Nahaufnahme, Spiral-Orbit, Apex-Überladung) – Fenster aus `CHARGE_BEATS`
    const charge = act === 0 ? d.kino?.charge : undefined;
    let shot = second ? cut!.shot : d.shots[act];
    let e: number;
    // 4.93B-1-Overhaul: Teleobjektiv-Maßstab (nur Akt 2 am Steuerrad)
    let T = 1;
    const cuts = act === 1 ? d.kino?.cuts : undefined, cut3 = act === 2 ? d.kino?.cut3 : undefined;
    if (charge) {
      const B0 = d.kino?.beats ?? CHARGE_BEATS, end = chargeEndOf(B0);
      const tAct = u * d.dur[0];
      const bi = Math.max(0, Math.min(2, chargeBeatAt(Math.min(tAct, end - 1e-4), B0)));
      const bt = B0[bi];
      shot = charge[bi];
      e = cineEase(shot.ease, (tAct - bt.from) / Math.max(1e-4, bt.to - bt.from));
    } else if (cuts && cuts.length) {
      // mehrere harte Schnitte (Sturmflut: Blitz-Antritt, fünf Schnitt-Einstellungen aus vier Winkeln, das Azur-Gitter)
      let ci = 0;
      for (let i = 1; i < cuts.length; i++) if (u >= cuts[i].at) ci = i;
      const c0 = cuts[ci], c1 = ci + 1 < cuts.length ? cuts[ci + 1].at : 1;
      if (a.tele) { shot = c0.tele ?? c0.shot; if (!c0.tele) T = Math.max(1, a.scale) * 2.2; } else shot = c0.shot;
      e = cineEase(shot.ease, (u - c0.at) / Math.max(1e-4, c1 - c0.at));
    } else if (cut3 && u >= cut3.at) {
      shot = cut3.shot;
      e = cineEase(shot.ease, (u - cut3.at) / Math.max(1e-4, 1 - cut3.at));
    } else if (cut3 && a.tele) {
      // Teleobjektiv auch auf dem Manga-Bild am Zielschiff
      T = Math.max(1, a.scale) * 2.2;
      e = cineEase(shot.ease, u / Math.max(1e-4, cut3.at));
    } else e =cineEase(shot.ease, cut ? (second ? (u - cut.at) / Math.max(1e-4, 1 - cut.at) : cut3 ? u / Math.max(1e-4, cut3.at) : u / Math.max(1e-4, cut.at)) : cut3 ? u / Math.max(1e-4, cut3.at) : u);
    const A = shot.from, B = shot.to;
    const yaw = act === 2 && d.awayFromImpact3 ? awayYaw(a) : a.yaw;
    const fwx = Math.sin(yaw), fwz = Math.cos(yaw);
    const pa = anchorOf(a, A.at), pb = anchorOf(a, B.at);
    PA.x = pa.x; PA.y = pa.y; PA.z = pa.z;
    PB.x = pb.x; PB.y = pb.y; PB.z = pb.z;
    const px = PA.x + (PB.x - PA.x) * e, py = PA.y + (PB.y - PA.y) * e, pz = PA.z + (PB.z - PA.z) * e;
    const sign = fix.mirror ? -1 : 1;
    const az = (A.az + (B.az - A.az) * e) * sign + fix.yaw;
    const plan = Math.exp(Math.log(Math.max(0.05, A.dist)) + (Math.log(Math.max(0.05, B.dist)) - Math.log(Math.max(0.05, A.dist))) * e) * T;
    const dist = Math.max(CINE.minDist, plan * fix.pull);
    const dy = (A.dy + (B.dy - A.dy) * e) * T * Math.min(1, fix.pull + 0.25) + fix.lift * liftFor(plan);
    const ang = yaw + az;
    out.px = px + Math.sin(ang) * dist;
    out.pz = pz + Math.cos(ang) * dist;
    out.py = py + dy;
    const la = anchorOf(a, A.look), lb = anchorOf(a, B.look);
    const lk = T > 1 ? Math.max(1, a.scale) : 1;
    LA.x = la.x + fwx * (A.ahead ?? 0); LA.y = la.y + A.ly * lk; LA.z = la.z + fwz * (A.ahead ?? 0);
    LB.x = lb.x + fwx * (B.ahead ?? 0); LB.y = lb.y + B.ly * lk; LB.z = lb.z + fwz * (B.ahead ?? 0);
    out.lx = LA.x + (LB.x - LA.x) * e;
    out.ly = LA.y + (LB.y - LA.y) * e;
    out.lz = LA.z + (LB.z - LA.z) * e;
    // Teleobjektiv: das Sichtfeld schließt sich auf gut die Hälfte (nie unter 24°)
    out.fov = Math.min(CINE.fovMax, Math.max(CINE.fovMin, (A.fov + (B.fov - A.fov) * e) * (T > 1 ? 0.52 : 1)));
    out.roll = ((A.roll ?? 0) + ((B.roll ?? 0) - (A.roll ?? 0)) * e) * sign;
    if (!Number.isFinite(out.px + out.py + out.pz + out.lx + out.ly + out.lz)) { out.px = a.head.x - fwx * 3; out.py = a.head.y + 1; out.pz = a.head.z - fwz * 3; out.lx = a.head.x; out.ly = a.head.y; out.lz = a.head.z; }
    return out;
  }

  /**
   * Kamera des aktuellen Zeitpunkts (schreibt in `out` und merkt sie als Ausgang der nächsten Überblendung). Zu Beginn von Akt 2 und 3 gleitet
   * sie auf einer Kugelbahn um den neuen Blickpunkt aus der letzten Einstellung in die neue (nie gerade durch die Figur).
   */
  pose(a: CineAnchors, out: CineCam): CineCam {
    const i = this.actIndex;
    if (!this.def || i < 0) return out;
    this.keyPose(i, this.u, a, out);
    if (this.seamOn && this.phase !== 'return') {
      const k = smoother(this.t / CINE.seam);
      if (k >= 1) this.seamOn = false;
      else {
        const s = this.seamFrom;
        _focus.set(out.lx, out.ly, out.lz);
        _from.set(s.px, s.py, s.pz);
        _to.set(out.px, out.py, out.pz);
        orbitBlend(_from, false, _to, _focus, k, _to);
        out.px = _to.x; out.py = _to.y; out.pz = _to.z;
        out.lx = s.lx + (out.lx - s.lx) * k; out.ly = s.ly + (out.ly - s.ly) * k; out.lz = s.lz + (out.lz - s.lz) * k;
        out.fov = s.fov + (out.fov - s.fov) * k;
        out.roll = s.roll + (out.roll - s.roll) * k;
      }
    }
    const c = this.cam;
    c.px = out.px; c.py = out.py; c.pz = out.pz; c.lx = out.lx; c.ly = out.ly; c.lz = out.lz; c.fov = out.fov; c.roll = out.roll;
    return out;
  }

  /**
   * Sichtlinien-Schutz (einmal je Akt, beim Wechsel): die Strecke Blickpunkt → Kamera wird am Anfang, in der Mitte und am Ende des Akts gegen
   * Masten, Takelage, Rümpfe, Mauern und Gelände geprüft (vom Objektiv aus: was nah vor der Linse liegt, zählt). Die erste freie Variante
   * gewinnt (wie geplant, gespiegelt, um ±0,45/±0,95/±1,5 rad gedreht, angehoben, auf 62 % herangerückt); ist keine frei, die freieste –
   * und die Kamera rückt bis vor das Hindernis.
   */
  resolve(act: number, a: CineAnchors, sight: CineSight) {
    if (!this.def || act < 0 || act > 2) return;
    const fix = this.fix[act];
    const tryFix = TRY_FIX;
    const shot = this.def.shots[act];
    const body = FIGURE_ANCHORS.includes(shot.from.look) || FIGURE_ANCHORS.includes(shot.to.look);
    let best = -1, bi = 0;
    for (let v = 0; v < VARIANTS.length; v++) {
      const V = VARIANTS[v];
      tryFix.yaw = V[0]; tryFix.mirror = V[1]; tryFix.lift = V[2]; tryFix.pull = V[3];
      let free = 1;
      for (const u of SIGHT_U) {
        const c = this.keyPose(act, u, a, TRY_CAM, tryFix);
        this.stats.sightRays++;
        free = Math.min(free, sight.free(c.lx, c.ly, c.lz, c.px, c.py, c.pz));
        // Einstellung auf die Figur: auch ihr Körper muss frei sein (der Blickpunkt liegt oft über dem Kopf oder an der Hand)
        if (body && free > best) { this.stats.sightRays++; free = Math.min(free, sight.free(a.chest.x, a.chest.y, a.chest.z, c.px, c.py, c.pz, BODY_MARGIN)); }
        if (free <= best) break;
      }
      if (free > best) { best = free; bi = v; }
      if (free >= CINE.freeOk) break;
    }
    const V = VARIANTS[bi];
    fix.yaw = V[0]; fix.mirror = V[1]; fix.lift = V[2]; fix.pull = V[3]; fix.free = Math.max(0, best);
    if (best < CINE.freeOk) {
      // nichts ganz frei: bis vor das Hindernis heran (Nahblende der Figur beachten: nie unter 35 %)
      fix.pull = Math.min(fix.pull, Math.max(0.35, best - 0.08));
      this.stats.blocked++;
    }
    this.stats.resolves++;
    if (act === this.actIndex) this.resolvePending = false;
  }

  /** Abbrechen (Szenenwechsel, K.O., Menü) */
  reset() {
    this.phase = 'idle';
    this.def = null;
    this.t = 0;
    this.clock = 0;
    this.timeScale = 1;
    this.camK = 0; this.barsK = 0; this.glow = 0; this.poseK = 0; this.clipU = -1; this.lift = 0; this.exposureK = 1; this.bloomK = 1;
    this.impacted = false; this.forced = false; this.holdEnd = -1; this.seamOn = false; this.resolvePending = false;
  }
}

const TRY_FIX: CineFix = makeFix();
const TRY_CAM: CineCam = makeCam();

// ---------------------------------------------------------------------------------------------------------------
// Pose: Hand-Ziele im Figurenraum → Welt
// ---------------------------------------------------------------------------------------------------------------

/**
 * Hand-Ziel einer Pose in der Welt zum Anteil k (0 Anfang, 1 Ende von Akt 1): Figurenraum (x links, y oben ab den Füßen, z vorn) um die
 * Blickrichtung gedreht und an die Füße gesetzt. Schreibt in `out`.
 */
/** 4.93B-1: Richtung von der Zone (Treffer) zur Figur (rad, wie `yaw`); liegt der Treffer unter der Figur, ihre Blickrichtung */
export function awayYaw(a: CineAnchors): number {
  const dx = a.feet.x - a.impact.x, dz = a.feet.z - a.impact.z;
  return dx * dx + dz * dz > 1 ? Math.atan2(dx, dz) : a.yaw;
}

export function reachTarget(r: CineReach, k: number, feetX: number, feetY: number, feetZ: number, yaw: number, out: CinePoint): CinePoint {
  const e = smoother(k);
  const x = r[0] + (r[3] - r[0]) * e, y = r[1] + (r[4] - r[1]) * e, z = r[2] + (r[5] - r[2]) * e;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  out.x = feetX + c * x + s * z;
  out.y = feetY + y;
  out.z = feetZ - s * x + c * z;
  return out;
}

/** Richtung des Kamera-Stoßes im Treffermoment (Welt; schreibt in `out`, Länge 1) */
export function kickDirection(def: UltimateCinematic, yaw: number, out: CinePoint): CinePoint {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  switch (def.kickDir) {
    case 'down': out.x = fx * 0.3; out.y = -1; out.z = fz * 0.3; break;
    case 'up': out.x = 0; out.y = 1; out.z = 0; break;
    case 'side': out.x = Math.cos(yaw); out.y = -0.2; out.z = -Math.sin(yaw); break;
    default: out.x = fx; out.y = -0.25; out.z = fz; break;
  }
  const l = Math.hypot(out.x, out.y, out.z) || 1;
  out.x /= l; out.y /= l; out.z /= l;
  return out;
}
