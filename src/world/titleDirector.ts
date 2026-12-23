// Startbildschirm als Kino (6.0): sieben live gerenderte Szenen – Abendgold, Leuchtnacht, Orkan-Gefecht, Morgenrot an der Bastion, Ankerglück in
// der Dämmerung, Achterdeck und Kajüte, Aufbruch der Armada. Die Regie ist reine Daten und Rechnung (nur Vektoren von three.js): Reihenfolge,
// Dauer, Wechsel und Kamerafahrten; die Kamera ist eine Funktion von Zeit und Schiffslage. SeaWorld stellt Schiff, Himmel und Kamera (`TitleHost`),
// `world/titleStage.ts` die übrigen Darsteller (`TitleScenery`: Begleitschiffe, Gegner, Delfine, Crew, Insel, Hafen).
//
// Wechsel ohne Schwarz und ohne zweites Rendern der Welt: ist eine Szene zu Ende, meldet `cutDue` den Schnitt; das Spiel hält das letzte Bild als
// eingefrorene Ebene fest (`ui/titleGhost.ts`), ruft `cut()` und blendet diese Ebene in 1,8 s über der neuen, schon laufenden Szene aus.
import { Vector3, type Color, type Object3D, type PerspectiveCamera } from 'three';
import { clamp01, lerp, smooth01, wrapAngle } from '../core/mathUtil';
import type { WeatherDef } from '../data/world';
import type { SeaEnv } from '../entities/ship/ship';
import { baseFov } from '../render/lens';
import { createPalette, samplePalette } from './timeOfDay';
import type { WeatherMood, WeatherStateId } from './weatherDirector';
import { glowCam, type GlowCam } from './titleStagePlan';

export type WeatherValues = Partial<Omit<WeatherDef, 'label' | 'weight'>>;

/** Was die Regie vom Schiff braucht (das echte `Ship` erfüllt es; Tests nehmen eine Attrappe) */
export interface TitleShip {
  x: number; z: number; heading: number; speed: number;
  speedCap: number | null; throttle: number | null;
  prev: { x: number; z: number; heading: number };
  sim: { sailSet: number };
  cls: { L: number; W: number; mh: number };
  model: { group: Object3D; helm: Vector3 };
  place(x: number, z: number, heading: number): void;
  steer(dt: number, turn: number, env: SeaEnv, speedMult?: number): void;
}

/** Was die Regie von Himmel und Wetter braucht */
export interface TitleEnv {
  windDir: number;
  timeSpeed: number;
  /** feste Mondphase (0 = Vollmond), `null` = nach dem Kalender */
  moonHold: number | null;
  biolum: { hold: number | null; boost: number };
  /** Regie-Licht: zieht Himmel, Sonnen- und Himmelslicht und Meer zur Stimmung der Szene (nur Farben, `k` 0 = aus) */
  grade: { k: number; horizon: Color; zenith: Color; fog: Color; light: Color; lightK: number; amb: Color; ambK: number; sea: Color; seaK: number; exposure: number; glint?: number };
  setState(s: { time: number }): void;
  /** Wolkenfeld: sein Ursprung wird für die Szene an einen Weltpunkt gelegt (sonst hinge ihr Himmel davon ab, wie lange die Seite schon offen ist) */
  sky?: { clouds: { anchor(x: number, z: number): void } };
  weather: {
    auto: boolean;
    /** Helligkeit der letzten Entladung */
    flash: number;
    setState(id: WeatherStateId, blend?: number): void;
    hold(values: WeatherValues | null, instant?: boolean): void;
    /** Stimmung des Himmels festhalten (Sturmdecke, Wolkenwand, Lichtfächer), `null` = freigeben */
    holdMood(values: Partial<WeatherMood> | null, instant?: boolean): void;
    /** Wetterleuchten: eine Entladung tief in den Wolken, ohne sichtbaren Kanal */
    glowAt(x: number, z: number, k?: number): void;
    strikeAt(focus: Vector3, x: number, z: number): void;
  };
}

/** Was eine Szene außer Schiff, Meer und Himmel braucht (lädt im Hintergrund des Menüs) */
export type TitleNeed = 'hafen' | 'insel' | 'fregatte' | 'flotte' | 'gegner' | 'delfine' | 'crew';
export const TITLE_NEEDS: readonly TitleNeed[] = ['delfine', 'gegner', 'hafen', 'crew', 'fregatte', 'insel', 'flotte'];

/** Bühne: alles, was neben dem Titelschiff auftritt */
export interface TitleScenery {
  ready(need: TitleNeed): boolean;
  /** Diese Szene bald zeigen: ihre Kulissen zuerst laden */
  want(shot: TitleShot): void;
  /** Schnitt: Darsteller dieser Szene aufstellen, die der vorigen abräumen */
  enter(shot: TitleShot, lead: TitleShip): void;
  /** je Bild: Darsteller bewegen */
  step(dt: number, t: number, shot: TitleShot, lead: TitleShip, eye: Vector3): void;
  /** Ein Blitz ist eben bei (x, z) eingeschlagen: dem Band seine feine, verästelte Form geben (`far` = weit draußen unter der Gewitterfront) */
  bolt?(eye: Vector3, x: number, z: number, far: boolean): void;
  /** Startbildschirm zu Ende: alles abbauen */
  stop(): void;
}

export interface TitleHost {
  readonly env: TitleEnv;
  readonly ship: TitleShip;
  readonly scenery?: TitleScenery;
  /** Meereswerte für die Fahrphysik (ohne Sturmschäden an den Segeln: im Titelbild reißt nichts) */
  seaEnv(): SeaEnv;
  /** Wasserhöhe an einem Punkt */
  sea(x: number, z: number): number;
  /** Ist der Platz im Umkreis von `radius` Metern frei von Inseln und Stegen? */
  free(x: number, z: number, radius: number): boolean;
  /** Die Regie hat das Schiff bewegt (`cut`: an einen ganz neuen Ort gesetzt, Kielwasser verwerfen) */
  moved(cut: boolean): void;
}

/** Lage von Schiff und See in einem Bild: daraus rechnet jede Kamerafahrt ihren Standort */
export interface RigCtx {
  /** Sekunden seit dem Schnitt und Anteil 0 … 1 der Einstellung */
  t: number; u: number;
  /** Schiffsmitte, Kurs, Richtung nach vorn und zur +x-Seite des Schiffs (im Bild links, wenn man nach vorn schaut) */
  x: number; z: number; h: number; fx: number; fz: number; lx: number; lz: number;
  /** Länge, Breite, Masthöhe; Abstandsfaktor für das Bildformat (Hochformat steht weiter weg) und Hochformat ja/nein */
  L: number; W: number; mh: number; fit: number; tall: boolean;
  /** Lage des Schiffs beim Schnitt (Ort, Kurs) und geplante Fahrstrecke in Metern: feste Kameras planen damit ihren Standort */
  x0: number; z0: number; h0: number; run: number;
  /** Stand die Stadt Ankerglück beim Schnitt schon? (sonst zeigt die erste Szene nur ihre Sonnenseite) */
  town: boolean;
  sea(x: number, z: number): number;
  /** Schiffsgruppe und Ruderplatz in Schiffskoordinaten (für Kameras, die an Bord mitfahren) */
  group: Object3D;
  helm: Vector3;
}

export interface RigOut { eye: Vector3; look: Vector3; roll: number }
export type Rig = (c: RigCtx, o: RigOut) => void;

export type TitleSceneId = 'abendgold' | 'leuchtnacht' | 'orkan' | 'morgenrot' | 'ankerglueck' | 'kajuete' | 'armada';

/** Farben als 0xrrggbb, Stärken 0 … 1 (fehlende Werte bleiben neutral) */
export interface TitleGrade { k: number; horizon: number; zenith: number; light?: number; lightK?: number; amb?: number; ambK?: number; sea?: number; seaK?: number; exposure?: number; /** Glanz von Sonne oder Mond auf dem Meer (Faktor) */ glint?: number }

export interface TitleShot {
  id: TitleSceneId;
  /** Name im Szenen-Wechsler */
  name: string;
  /** Lichtstrahlen im Bildraum bei tiefer Sonne 0 … 2 (fehlt = wie im Spiel) */
  shafts?: number;
  /** Dauer in Sekunden (die Überblendung läuft über dem Anfang der nächsten Szene) */
  length: number;
  /**
   * Uhrzeit 0 … 24, Himmelszustand und feste Wetterwerte; `mood` = Stimmung des Himmels über dem Zustand. Blitze und Wetterleuchten setzt die Regie:
   * `bolts` = Pause zwischen zwei sichtbaren Blitzen, `sheet` = Pause des Wetterleuchtens in den Wolken (s)
   */
  hour: number;
  sky: WeatherStateId;
  weather: WeatherValues;
  mood?: Partial<WeatherMood>;
  /** Fester Wolkenhimmel: Lage der Bühne im Bedeckungsfeld (m, Kachel 16 384); fehlt sie, ziehen die Wolken, wie sie gerade stehen */
  clouds?: readonly [number, number];
  bolts?: [number, number];
  sheet?: [number, number];
  /** Regie-Licht der Szene */
  grade?: TitleGrade;
  /** Mondphase (0 = Vollmond), Meeresleuchten (1 = Leuchtnacht des Spiels) und seine Verstärkung an Kämmen, Strömungen und Kielspur (0 … 2) */
  moon?: number;
  glow?: number;
  boost?: number;
  /** Windrichtung relativ zum Kurs (rad) oder Peilung der Gewitterwand relativ zum Kurs: sie steht in Luv */
  wind?: number;
  front?: number;
  /** Bühne: Ort und Kurs des Schiffs beim Schnitt (Kurs fest oder relativ zur Richtung von Sonne bzw. Mond); `fixed` = nie ausweichen */
  stage: { x: number; z: number; heading: number | { toward: 'sun' | 'moon'; by: number }; fixed?: boolean };
  /** Reisetempo (m/s, mit vollem Segel nur gedeckelt; 0 = liegt still), gesetztes Tuch 0 … 1, Ruderausschlag −1 … 1 */
  speed: number;
  sails: number;
  helm: number;
  /** Öffnungswinkel im Querformat (Grad), Stärke der Handkamera-Bewegung, Anteil der Verschiebung in den freien Bildteil (Standard 1) */
  fov: number;
  sway: number;
  shift?: number;
  /** kleinste Höhe der Kamera über dem Wasser (m) */
  floor?: number;
  needs: readonly TitleNeed[];
  rig: Rig;
}

const _pal = createPalette();
const _tgt = new Vector3();
const _a = new Vector3();

/** Fahrtkurve: läuft an beiden Enden weiter (halbes Tempo), damit unter der Überblendung nichts stillsteht */
export const glide = (u: number): number => lerp(u, smooth01(u), 0.55);

// ---------- Kamerafahrten ----------

/** Abendgold: Schwenk auf einer weiten Bahn um das auslaufende Schiff, vom Gegenlicht der tiefen Sonne bis vor die Stadt im warmen Streiflicht */
const goldenOrbit: Rig = (c, o) => {
  const e = glide(c.u);
  const yaw = c.town ? lerp(-1.5, 0.16, e) : lerp(-1.86, -1.2, e);
  const d = (c.town ? lerp(72, 88, e) : lerp(80, 64, e)) * (c.L / 46) * c.fit * (c.tall ? 1.18 : 1);
  const px = c.x - Math.sin(yaw) * d, pz = c.z - Math.cos(yaw) * d;
  o.eye.set(px, lerp(4.2, 12.5, e) * (0.6 + 0.4 * c.fit), pz);
  o.look.set(c.x, c.mh * 0.43, c.z);
};

/** Leuchtnacht: Tiefflug dicht über der glühenden Kielspur auf das Schiff und den Mondpfad zu (die Bahn steht in `titleStagePlan`, das Rudel folgt ihr) */
const _glow: GlowCam = { a: 0, l: 0, y: 0 };
const glowFlight: Rig = (c, o) => {
  const e = glide(c.u), g = glowCam(e, _glow), a = g.a * c.fit;
  const px = c.x + c.fx * a + c.lx * g.l, pz = c.z + c.fz * a + c.lz * g.l;
  o.eye.set(px, c.sea(px, pz) * 0.6 + g.y, pz);
  o.look.set(c.x, c.mh * lerp(0.27, 0.36, e), c.z);
  o.roll = Math.sin(c.t * 0.8 + 0.4) * 0.014;
};

/** Orkan: Kamera tief über den Wellen in der Gasse zwischen den kämpfenden Schiffen: rechts nah die eigene feuernde Seite, links voraus der Gegner mit seiner */
const stormGap: Rig = (c, o) => {
  const e = glide(c.u);
  const side = lerp(46, 48, e) * (0.5 + 0.5 * c.fit), back = lerp(-80, -68, e) * c.fit * (c.tall ? 1.24 : 1), v = c.h - (c.tall ? lerp(0.195, 0.215, e) : lerp(0.27, 0.34, e));
  const px = c.x + c.fx * back + c.lx * side, pz = c.z + c.fz * back + c.lz * side;
  o.eye.set(px, c.sea(px, pz) * 0.72 + lerp(5.2, 6.4, e), pz);
  o.look.set(px + Math.sin(v) * 100, 18.5, pz + Math.cos(v) * 100);
  o.roll = Math.sin(c.t * 0.9) * 0.028 + Math.sin(c.t * 1.7 + 1) * 0.012;
};

/** Festung Sturmzahn im Morgenrot: Kran über die Lagune, vom Palmenstrand auf die ankernde Fregatte und die Sonne zu */
const DAWN = { x: -1898, z: 1162 };
const dawnCrane: Rig = (c, o) => {
  const e = glide(c.u);
  o.eye.set(DAWN.x - lerp(268, 206, e) * c.fit, lerp(4.5, 20, e), DAWN.z + lerp(126, 58, e));
  o.look.set(DAWN.x - lerp(52, 36, e), lerp(17, 15.5, e), DAWN.z + lerp(22, 6, e));
};

/** Ankerglück: Kranfahrt vom Hafenbecken auf den Hauptsteg hinunter, zwischen Tavernen-Laternen und dem Schiff am Steg auf die Stadt zu */
const pierCrane: Rig = (c, o) => {
  const e = glide(c.u);
  o.eye.set(lerp(10, -3.6, e), lerp(14.5, 4.6, smooth01(c.u)), lerp(-46, 14, e));
  o.look.set(lerp(-7, -4.4, e), lerp(7, 5.2, e), lerp(40, 62, e));
};

/** Achterdeck: ganz nah an Rad und Kompass, dann rückwärts über die Heckreling hinaus und hinab vor die leuchtenden Kajütenfenster */
const CABIN: readonly (readonly [number, number, number, number, number, number, number])[] = [
  // Anteil, Auge x y z, Blick x y z (Schiffskoordinaten des Titelschiffs, relativ zum Ruderplatz)
  [0, 1.55, 1.75, -2.7, -0.2, 0.98, 0.9],
  [0.28, 1.9, 2.0, -4.6, -0.5, 1.05, 1.2],
  [0.48, 2.4, 3.0, -9.0, -0.2, 0.5, 0.2],
  [0.72, 6.2, 0.2, -17.6, 0.2, -1.4, -4.6],
  [1, 6.0, -2.3, -15.2, 0.4, -2.0, -6.5],
];
const cabinRide: Rig = (c, o) => {
  const e = c.u;
  let k = 0;
  while (k < CABIN.length - 2 && e > CABIN[k + 1][0]) k++;
  const a = CABIN[k], b = CABIN[k + 1], p = CABIN[Math.max(0, k - 1)], q = CABIN[Math.min(CABIN.length - 1, k + 2)];
  const w = clamp01((e - a[0]) / (b[0] - a[0]));
  const at = (i: number) => hermite(p, a, b, q, i, w);
  o.eye.set(at(1), at(2), at(3) * (c.tall ? 1.12 : 1)).add(c.helm).applyMatrix4(c.group.matrixWorld);
  o.look.set(at(4), at(5), at(6)).add(c.helm).applyMatrix4(c.group.matrixWorld);
};
/** Hermite-Spline mit Steigungen aus den Nachbarn (ungleich verteilte Zeiten): weiche Fahrt ohne Halt an den Stützpunkten */
function hermite(p: readonly number[], a: readonly number[], b: readonly number[], q: readonly number[], i: number, w: number): number {
  const h = b[0] - a[0];
  const ma = p === a ? (b[i] - a[i]) / h : (b[i] - p[i]) / (b[0] - p[0]);
  const mb = q === b ? (b[i] - a[i]) / h : (q[i] - a[i]) / (q[0] - a[0]);
  const w2 = w * w, w3 = w2 * w;
  return (2 * w3 - 3 * w2 + 1) * a[i] + (w3 - 2 * w2 + w) * h * ma + (3 * w2 - 2 * w3) * b[i] + (w3 - w2) * h * mb;
}

/** Armada: weiter Kran hinter dem Keil, von der Wasserlinie hinauf über die Mastspitzen, voraus die Gewitterfront */
const fleetCrane: Rig = (c, o) => {
  const e = glide(c.u);
  const back = c.tall ? lerp(326, 300, e) : lerp(206, 182, e) * c.fit, side = c.tall ? -56 : lerp(-36, -24, e) * c.fit;
  const px = c.x - c.fx * back + c.lx * side, pz = c.z - c.fz * back + c.lz * side;
  o.eye.set(px, lerp(7, 46, smooth01(c.u)), pz);
  o.look.set(c.x - c.fx * 46, lerp(16, 12, e), c.z - c.fz * 46);
};

/**
 * Die Szenen. Peilungen: Sonnenuntergang −107 … −111° (17 – 18 Uhr), Sonnenaufgang 107 – 109° (6 – 7 Uhr, um 7 Uhr 11° hoch), Mond um 20,5 Uhr 135°
 * (15° hoch), um 21,5 Uhr 142° (24°).
 */
export const TITLE_SHOTS: readonly TitleShot[] = [
  {
    id: 'abendgold', name: 'Abendgold vor Ankerglück', length: 15, hour: 17.72, sky: 'passat',
    weather: { clouds: 0.62, cloudDark: 0.05, visibility: 1, grey: 0, rain: 0, waves: 1.0, wind: 0.45, lightning: 0, light: 1 },
    stage: { x: 12, z: -150, heading: -2.42, fixed: true }, wind: 0.35,
    speed: 4.6, sails: 1, helm: -0.02, fov: 46, sway: 0.8, needs: [], rig: goldenOrbit,
  },
  {
    id: 'leuchtnacht', name: 'Die leuchtende Nachtsee', length: 14, hour: 3.9, sky: 'klarheit', moon: 0, glow: 1, boost: 1.5, clouds: [8300, -3700],
    // samtschwarzes Wasser unter tiefblauem Himmel (abends lag noch Dämmerungsrosa im Mondpfad); der Mond bricht tief rechts aus einer Wolkenbank,
    // sein Pfad bleibt schmal und silbern: das Meer leuchtet, nicht der Mond
    grade: { k: 0.8, horizon: 0x16304a, zenith: 0x050b1c, light: 0xc8d8ff, lightK: 0.8, amb: 0x4a6ea8, ambK: 0.8, sea: 0x01060d, seaK: 0.85, exposure: 0.95, glint: 0.06 },
    weather: { clouds: 0.36, cloudDark: 0, visibility: 1, grey: 0, rain: 0, waves: 1.3, wind: 0.6, lightning: 0, light: 1 },
    stage: { x: -260, z: -360, heading: { toward: 'moon', by: 0.24 } }, wind: 0.5,
    speed: 5.6, sails: 1, helm: 0.07, fov: 46, sway: 0.9, floor: 1.15, needs: ['delfine'], rig: glowFlight,
  },
  {
    id: 'orkan', name: 'Breitseiten im Orkan', length: 13, hour: 13.4, sky: 'orkan', bolts: [2.2, 3.6], sheet: [0.6, 1.5],
    mood: { deck: 1, tower: 2.8, bank: 0, rays: 0, cirrus: 0 },
    // Risse in der Decke zeigen Schiefergrau, kein Himmelblau
    grade: { k: 0.92, horizon: 0x474d54, zenith: 0x23262a },
    weather: { clouds: 1, cloudDark: 1, visibility: 0.7, grey: 0.6, rain: 1, waves: 3.1, wind: 1, lightning: 0, light: 0.62, fury: 0.72 },
    stage: { x: -330, z: -430, heading: -2.2 }, wind: 0.7,
    speed: 6.2, sails: 0.72, helm: 0, fov: 54, sway: 2, shift: 0.85, floor: 2.2, needs: ['gegner'], rig: stormGap,
  },
  {
    id: 'morgenrot', name: 'Morgenrot an der Bastion', length: 15, hour: 6.7, sky: 'passat',
    mood: { rays: 3.2, tower: 1.8, deck: 0, bank: 0, cirrus: 0.5 }, clouds: [8300, -4400],
    // Goldener Dunst, darüber Blau, im Wasser Türkis (Grünanteil in Kimm und Zenit, sonst mischt sich Rosa); knapp belichtet, damit die Sonne die Wolken zeichnet
    // statt sie auszubrennen. Das Wolkenfeld lässt die Sonnenscheibe die ganze Fahrt über frei
    grade: { k: 0.8, horizon: 0xe8a24a, zenith: 0x14607e, light: 0xffb458, lightK: 2.2, amb: 0x78a4d0, ambK: 1, exposure: 0.6 },
    shafts: 0.9,
    weather: { clouds: 0.5, cloudDark: 0.35, visibility: 1, grey: 0, rain: 0, waves: 0.55, wind: 0.28, lightning: 0, light: 1 },
    // das Titelschiff wartet weit hinter der Kamera; vor Anker liegt die Fregatte der Bühne
    stage: { x: -2420, z: 1330, heading: 0.4, fixed: true }, wind: 0.9,
    speed: 0, sails: 0, helm: 0, fov: 42, sway: 0.7, shift: 0.95, needs: ['insel', 'fregatte'], rig: dawnCrane,
  },
  {
    id: 'ankerglueck', name: 'Ankerglück in der Dämmerung', length: 15, hour: 18.55, sky: 'passat',
    weather: { clouds: 0.5, cloudDark: 0.05, visibility: 1, grey: 0, rain: 0, waves: 0.42, wind: 0.25, lightning: 0, light: 1 },
    stage: { x: -15.5, z: 12, heading: 0.055, fixed: true }, wind: 0.6,
    speed: 0, sails: 0, helm: 0, fov: 50, sway: 0.7, shift: 0.62, needs: ['hafen', 'crew', 'fregatte'], rig: pierCrane,
  },
  {
    id: 'kajuete', name: 'Achterdeck und Prunkkajüte', length: 16, hour: 18.72, sky: 'klarheit',
    // Goldene Kimm unter tiefem Blau. Beide Farben tragen Grün: reines Orange und Blau mischen sich dazwischen zu Rosa (der Himmel war violett)
    grade: { k: 0.8, horizon: 0xd09a50, zenith: 0x0e3f56, light: 0xffa860, lightK: 1, amb: 0x7fa8cc, ambK: 1.05, exposure: 1 }, clouds: [4100, 900],
    weather: { clouds: 0.42, cloudDark: 0, visibility: 1, grey: 0, rain: 0, waves: 0.75, wind: 0.32, lightning: 0, light: 1 },
    stage: { x: 180, z: -330, heading: 2.6 }, wind: 0.4,
    speed: 3.4, sails: 1, helm: 0, fov: 46, sway: 0.5, shift: 0.75, floor: 1.6, needs: ['crew'], rig: cabinRide,
  },
  {
    id: 'armada', name: 'Aufbruch der Armada', length: 15, hour: 17.2, sky: 'boe', bolts: [2.6, 4.4], sheet: [0.5, 1.2],
    mood: { bank: 1, deck: 0, tower: 3.4, rays: 2.4, cirrus: 0 }, clouds: [-9400, -2600],
    // die Front steht schieferblau voraus; die tiefe Sonne fällt fast quer von rechts ein (kein Frontallicht) und modelliert Segel und Rümpfe
    grade: { k: 0.75, horizon: 0x3c5a64, zenith: 0x20343c, light: 0xff943e, lightK: 3, amb: 0x86aab8, ambK: 1, exposure: 1 },
    weather: { clouds: 0.36, cloudDark: 0.75, visibility: 1, grey: 0.02, rain: 0, waves: 1.35, wind: 0.75, lightning: 0, light: 1 },
    stage: { x: 1450, z: 1850, heading: -0.12 }, front: -0.12,
    speed: 7.2, sails: 1, helm: 0, fov: 54, sway: 0.8, shift: 0.8, needs: ['flotte'], rig: fleetCrane,
  },
];

/** Peilung (Bogenmaß, Vorwärts = (sin, cos)) der Sonne bzw. des Mondes zu einer Uhrzeit */
export function bearingOf(hour: number, body: 'sun' | 'moon'): number {
  samplePalette(hour, _pal);
  const d = body === 'sun' ? _pal.sunDir : _pal.moonDir;
  return Math.atan2(d.x, d.z);
}

/** Kurs des Schiffs bei einem Schnitt */
export function headingOf(shot: TitleShot): number {
  const h = shot.stage.heading;
  return typeof h === 'number' ? wrapAngle(h) : wrapAngle(bearingOf(shot.hour, h.toward) + h.by);
}

/** Windrichtung der Szene: relativ zum Kurs, oder so, dass die Gewitterwand (sie steht in Luv) in der gewünschten Peilung liegt */
export function windOf(shot: TitleShot, heading: number): number {
  return wrapAngle(shot.front !== undefined ? heading + shot.front + Math.PI : heading + (shot.wind ?? 0.35));
}

/**
 * Blickrichtung so drehen, dass das anvisierte Ziel bei (ndcX, ndcY) im Bild steht statt in der Mitte (−1 … 1, rechts und oben positiv).
 * Reine Drehung der Kamera, der Horizont bleibt waagerecht (kein Neigen wie bei einem schief gesetzten Schwenk).
 */
export function lensShift(yaw: number, pitch: number, ndcX: number, ndcY: number, tanH: number, tanV: number): { yaw: number; pitch: number } {
  return { yaw: yaw + Math.atan(ndcX * tanH), pitch: pitch - Math.atan(ndcY * tanV) };
}

/** Fensterhöhe, unter der die Anordnung für quer gehaltene Handys gilt (px) */
const SHORT = 520;
/** Wohin im Bild das Motiv gehört: im Querformat in den freien Teil rechts der linken Navigation, im Hochformat in die obere Hälfte über dem Menü */
export function layoutShift(w: number, h: number): { ndcX: number; ndcY: number; wide: boolean } {
  const wide = w > h * 1.15 && w >= 640;
  if (!wide) return { ndcX: 0, ndcY: 0.2, wide };
  // Navigationsspalte (höchstens 27 rem, 40 % der Breite) plus Rand links; das Schiff steht in der Mitte des Restes, etwas näher zur Bildmitte
  const menu = Math.min(432, w * 0.4) + Math.max(w * 0.03, 24);
  // Handy quer: die Spalte nimmt fast die halbe Breite, das Motiv rückt ganz in den Rest (und `fit` etwas weiter weg)
  return { ndcX: (menu / w) * (h < SHORT ? 0.95 : 0.85), ndcY: -0.04, wide };
}

/** Abstandsfaktor für das Bildformat: Hochformat (schmal) steht weiter weg, damit das Schiff hineinpasst */
export function fitFor(aspect: number): number {
  return aspect >= 1.3 ? 1 : lerp(1.75, 1, clamp01((aspect - 0.45) / 0.85));
}

/** Nächste bereite Szene nach `i` (reihum); ist keine andere bereit, bleibt es bei `i` */
export function pickNext(i: number, n: number, ready: (k: number) => boolean): number {
  for (let k = 1; k < n; k++) { const j = (i + k) % n; if (ready(j)) return j; }
  return i;
}

/** Dauer der Überblendung in Sekunden (die eingefrorene Ebene blendet über der neuen Szene aus) */
export const TITLE_BLEND = 1.8;
/** Sicherung: führt niemand den fälligen Schnitt aus (Bild wird nicht gezeichnet), macht ihn die Regie nach dieser Zeit selbst (s) */
const CUT_LATEST = 0.5;
/** Helligkeit ferner Entladungen auf der See; Wetterleuchten: Streuung um die Blickrichtung (rad), Abstand (m) */
const FAR_FLASH = 0.32, SHEET = { spread: 0.62, near: 1500, far: 4300 };
/** Freier Raum um die Bühne (m): das Schiff fährt ein Stück, die Kamera steht bis etwa 60 m daneben */
const CLEAR = 110;
/** Maus-Parallaxe: größte Drehung (rad) und seitlicher Weg je Meter Abstand zum Motiv; Nachlauf (1/s) */
const PARALLAX = { yaw: 0.02, pitch: 0.012, shift: 0.01, follow: 2.6 };

export class TitleDirector {
  /** Läuft die Regie (zwischen Titelbild und Spielstart)? */
  active = false;
  /** Zeit steht still (Prüfbilder) */
  paused = false;
  /** Szenen wechseln von selbst; `choose` hält die gewählte Szene, `resume` lässt sie weiterlaufen */
  auto = true;
  /** Hauptmotiv des Bildes in Weltkoordinaten (Schatten, Tiefenunschärfe) */
  readonly focus = new Vector3();
  /** Neue Szene hat begonnen, bzw. Wahl oder Selbstlauf haben sich geändert (Szenen-Wechsler, Szenenklang) */
  onChange: ((d: TitleDirector) => void) | null = null;
  /** Blitz in dieser Entfernung (m): der Donner gehört dem Szenenklang */
  onStrike: ((dist: number) => void) | null = null;
  private camYaw = 0;
  private i = 0;
  private next = -1;
  private due = -1;
  /** Wartezeit des fälligen Schnitts (Sicherung `CUT_LATEST`) */
  private dueT = 0;
  private t = 0;
  private bolt = 0;
  private turn = 0;
  private px = 0; private py = 0; private sx = 0; private sy = 0;
  private readonly ctx: RigCtx;
  private readonly out: RigOut = { eye: new Vector3(), look: new Vector3(), roll: 0 };

  constructor(private readonly host: TitleHost, readonly shots: readonly TitleShot[] = TITLE_SHOTS) {
    const s = host.ship;
    this.ctx = { t: 0, u: 0, x: 0, z: 0, h: 0, fx: 0, fz: 1, lx: 1, lz: 0, L: s.cls.L, W: s.cls.W, mh: s.cls.mh, fit: 1, tall: false, x0: 0, z0: 0, h0: 0, run: 0, town: false, sea: (x, z) => host.sea(x, z), group: s.model.group, helm: s.model.helm };
  }

  get shot(): TitleShot { return this.shots[this.i]; }
  get index() { return this.i; }
  /** Gewählte Szene, die noch auf ihre Kulissen wartet (−1 = keine) */
  get waiting() { return this.next; }
  /** Sekunden seit dem letzten Schnitt */
  get time() { return this.t; }
  /** Schnitt fällig: letztes Bild festhalten, dann `cut()` */
  get cutDue() { return this.active && this.due >= 0; }
  /** Sind alle Kulissen einer Szene da? */
  ready(k: number): boolean {
    const sc = this.host.scenery, s = this.shots[k];
    return !!s && s.needs.every((n) => !!sc && sc.ready(n));
  }

  /** Startbildschirm beginnt */
  start() {
    this.active = true;
    this.auto = true;
    this.next = this.due = -1;
    this.i = 0;
    this.enter();
  }

  /** Spiel beginnt: Wetter, Mond, Meeresleuchten und Tempo zurückgeben, Bühne abbauen */
  stop() {
    if (!this.active) return;
    this.active = false;
    this.next = this.due = -1;
    const h = this.host, e = h.env;
    e.weather.hold(null);
    e.weather.holdMood(null, true);
    e.moonHold = null;
    e.biolum.hold = null;
    e.biolum.boost = 0;
    e.grade.k = 0;
    h.ship.speedCap = null;
    h.scenery?.stop();
  }

  /** Öffnungswinkel zurückstellen, wenn das Spiel die Kamera übernimmt */
  releaseCamera(cam: PerspectiveCamera) {
    cam.fov = baseFov(innerWidth, innerHeight);
    cam.updateProjectionMatrix();
  }

  /**
   * Szene gezielt wählen (Szenen-Wechsler, `Game.playTitleScene`): sie beginnt, sobald ihre Kulissen stehen, und bleibt dann im Bild (Schleife);
   * der Selbstlauf ruht bis `resume()`. false = es gibt sie nicht oder der Startbildschirm läuft nicht.
   */
  choose(index: number): boolean {
    if (!this.active || !Number.isInteger(index) || !this.shots[index]) return false;
    this.auto = false;
    this.next = index === this.i ? -1 : index;
    if (this.next >= 0) this.host.scenery?.want(this.shots[index]);
    this.onChange?.(this);
    return true;
  }
  /** Szenen wieder von selbst wechseln lassen */
  resume() {
    this.auto = true;
    this.next = -1;
    this.onChange?.(this);
  }

  /** Mauslage im Fenster (−1 … 1, rechts und unten positiv) für die sanfte Parallaxe */
  parallax(nx: number, ny: number) { this.px = Math.max(-1, Math.min(1, nx)); this.py = Math.max(-1, Math.min(1, ny)); }

  /** Prüfhilfe: zur Einstellung `index` springen und `seconds` Fahrt überspringen (ohne Überblendung) */
  jump(index: number, seconds = 0) {
    this.active = true;
    this.i = ((index % this.shots.length) + this.shots.length) % this.shots.length;
    this.next = this.due = -1;
    this.enter();
    const was = this.paused, auto = this.auto;
    this.paused = false; this.auto = false;
    for (let t = 0; t < seconds; t += 1 / 30) { this.update(1 / 30); this.due = -1; }
    this.paused = was; this.auto = auto;
  }

  /** Fälligen Schnitt ausführen (das Spiel hält vorher das letzte Bild fest) */
  cut() {
    if (this.due < 0) return;
    this.i = this.due;
    if (this.next === this.i) this.next = -1;
    this.due = -1;
    this.enter();
  }

  private enter() {
    const s = this.shot, h = this.host, env = h.env;
    env.setState({ time: s.hour });
    env.timeSpeed = 0;
    env.moonHold = s.moon ?? null;
    env.biolum.hold = s.glow ?? 0;
    env.biolum.boost = s.boost ?? 0;
    this.grade(s.grade);
    env.weather.auto = false;
    env.weather.setState(s.sky, 0);
    env.weather.hold(s.weather, true);
    env.weather.holdMood(s.mood ?? null, true);
    const heading = headingOf(s);
    env.windDir = windOf(s, heading);
    // Bühne: der angegebene Ort, wenn er frei ist; sonst auf Ringen darum herum der nächste freie
    const { x, z } = s.stage.fixed ? s.stage : this.freeStage(s, heading);
    if (s.clouds) env.sky?.clouds.anchor(x - s.clouds[0], z - s.clouds[1]);
    const ship = h.ship;
    ship.place(x, z, heading);
    const c = this.ctx;
    c.x0 = x; c.z0 = z; c.h0 = heading; c.run = s.speed * s.length;
    c.town = !!h.scenery?.ready('hafen');
    ship.speedCap = s.speed;
    ship.throttle = s.sails;
    ship.sim.sailSet = s.sails;
    ship.speed = s.speed;
    this.turn = 0;
    this.t = 0;
    this.bolt = s.bolts ? 1.1 : 1e9;
    this.sheet = 0.5;
    h.scenery?.enter(s, ship);
    h.moved(true);
    // die Kulissen der folgenden Szene zuerst vorbereiten
    h.scenery?.want(this.shots[(this.i + 1) % this.shots.length]);
    this.onChange?.(this);
  }

  private freeStage(s: TitleShot, heading: number): { x: number; z: number } {
    const run = s.speed * s.length * 0.5;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const ok = (x: number, z: number) => this.host.free(x, z, CLEAR) && this.host.free(x + fx * run, z + fz * run, CLEAR) && this.host.free(x + fx * run * 2, z + fz * run * 2, CLEAR);
    if (ok(s.stage.x, s.stage.z)) return { x: s.stage.x, z: s.stage.z };
    for (const r of [160, 320, 480, 640]) {
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const x = s.stage.x + Math.cos(a) * r, z = s.stage.z + Math.sin(a) * r;
        if (ok(x, z)) return { x, z };
      }
    }
    return { x: s.stage.x, z: s.stage.z };
  }

  /** Ein Schritt in Echtzeit (je Bild): Fahrt des Schiffs, Darsteller, Blitze, Wechsel */
  update(dt: number) {
    if (!this.active || this.paused) return;
    dt = Math.min(dt, 0.05);
    const s = this.shot, ship = this.host.ship;
    this.t += dt;
    const k = 1 - Math.exp(-PARALLAX.follow * dt);
    this.sx += (this.px - this.sx) * k; this.sy += (this.py - this.sy) * k;
    if (this.due >= 0) { if ((this.dueT += dt) > CUT_LATEST) this.cut(); }
    else if (this.next >= 0 && this.ready(this.next)) this.askCut(this.next);
    else if (this.t >= s.length) this.askCut(this.auto ? pickNext(this.i, this.shots.length, (j) => this.ready(j)) : this.i);
    // Das Schiff segelt: sanft pendelndes Ruder (Schräglage und Heckwelle wie im Spiel); vor Anker und am Steg liegt es still
    if (s.speed > 0) {
      this.turn = s.helm * (0.6 + 0.4 * Math.sin(this.t * 0.45));
      ship.steer(dt, this.turn, this.host.seaEnv(), 1);
    }
    // die Regie rechnet je Bild: nie zwischen zwei Logikschritten interpolieren (sonst zittert das Schiff im Bild)
    ship.prev.x = ship.x; ship.prev.z = ship.z; ship.prev.heading = ship.heading;
    this.host.scenery?.step(dt, this.t, s, ship, this.out.eye);
    this.host.moved(false);
    if (s.sheet && this.due < 0 && (this.sheet -= dt) <= 0) { this.sheet = lerp(s.sheet[0], s.sheet[1], Math.random()); this.glimmer(s); }
    if (s.bolts && this.due < 0) {
      this.bolt -= dt;
      if (this.bolt <= 0) { this.bolt = lerp(s.bolts[0], s.bolts[1], Math.random()); this.strike(s); }
    }
  }
  private askCut(to: number) { this.due = to; this.dueT = 0; }

  /** Regie-Licht der Szene setzen (fehlt es, gilt das Licht der Uhrzeit) */
  private grade(g: TitleGrade | undefined) {
    const e = this.host.env.grade;
    e.k = g?.k ?? 0;
    if (!g) return;
    e.horizon.setHex(g.horizon); e.zenith.setHex(g.zenith); e.fog.setHex(g.horizon);
    e.light.setHex(g.light ?? 0xffffff); e.lightK = g.lightK ?? 1;
    e.amb.setHex(g.amb ?? 0xffffff); e.ambK = g.ambK ?? 1;
    e.sea.setHex(g.sea ?? 0x0a2a3a); e.seaK = g.sea === undefined ? 0 : g.seaK ?? 0;
    e.exposure = g.exposure ?? 1;
    e.glint = g.glint ?? 1;
  }

  /** Wetterleuchten: tief in der Decke bzw. in der Gewitterwand voraus reißt eine Entladung die Wolken von innen auf (kein Kanal, kein Donner) */
  private sheet = 0;
  private glimmer(s: TitleShot) {
    const cam = this.out.eye, yaw = (s.front !== undefined ? this.ctx.h0 + s.front : this.camYaw) + (Math.random() - 0.5) * 2 * SHEET.spread;
    const d = lerp(SHEET.near, SHEET.far, Math.random());
    this.host.env.weather.glowAt(cam.x + Math.sin(yaw) * d, cam.z + Math.cos(yaw) * d, (s.front !== undefined ? 1.7 : 1) * (0.6 + 0.55 * Math.random()));
  }

  /** Blitz vor der Kamera im Blickfeld (der Himmel flackert, der Donner folgt); vor einer Gewitterwand weit draußen am Horizont */
  private strike(s: TitleShot) {
    const cam = this.out.eye, far = s.front !== undefined;
    const yaw = far ? this.ctx.h0 + s.front! + (Math.random() - 0.5) * 0.8 : this.camYaw + (Math.random() - 0.5) * 0.9;
    // Nah so dicht, dass der Kanal über den Bildrand hinausreicht, sonst so fern, dass er im Regenvorhang der Front steht
    const d = far ? 2100 + Math.random() * 700 : 165 + Math.random() * 105, w = this.host.env.weather, x = cam.x + Math.sin(yaw) * d, z = cam.z + Math.cos(yaw) * d;
    w.strikeAt(cam, x, z);
    this.host.scenery?.bolt?.(cam, x, z, far);
    // der Kanal wurzelt in einer Wolke, die er von innen aufreißt; Entladungen am Horizont hellen die Wolken auf, nicht das Deck
    w.glowAt(x, z, far ? 2.2 : 1);
    if (far) w.flash = FAR_FLASH;
    this.onStrike?.(d);
  }

  /** Kamera für dieses Bild setzen (das Schiff ist schon dargestellt) */
  frame(cam: PerspectiveCamera, aspect: number) {
    const s = this.shot, ship = this.host.ship, g = ship.model.group, c = this.ctx;
    const lay = layoutShift(innerWidth, innerHeight);
    // das Schiff kann neu gebaut worden sein (Klassenwechsel): Maße und Gruppe jedes Bild frisch lesen
    c.group = g; c.helm = ship.model.helm; c.L = ship.cls.L; c.W = ship.cls.W; c.mh = ship.cls.mh;
    c.t = this.t;
    c.u = Math.min(1.05, this.t / s.length);
    c.x = g.position.x; c.z = g.position.z; c.h = g.rotation.y;
    c.fx = Math.sin(c.h); c.fz = Math.cos(c.h);
    c.lx = c.fz; c.lz = -c.fx;
    c.fit = fitFor(aspect) * (lay.wide && innerHeight < SHORT ? 1.1 : 1); c.tall = !lay.wide;
    const o = this.out;
    o.roll = 0;
    s.rig(c, o);
    // nie unter die Wellen
    const floor = this.host.sea(o.eye.x, o.eye.z) + (s.floor ?? 1.2);
    if (o.eye.y < floor) o.eye.y = floor;
    this.focus.copy(o.look);

    // Öffnungswinkel: Querformat wie angegeben, Hochformat weiter (wie der Grundwinkel der Kamera); nach Fenstergrößen-Änderung nachziehen
    const fov = s.fov * (baseFov(innerWidth, innerHeight) / 55);
    if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }

    const tanV = Math.tan((fov * Math.PI) / 360), k = s.shift ?? 1;
    const d = _a.subVectors(o.look, o.eye), flat = Math.hypot(d.x, d.z);
    const yaw0 = Math.atan2(d.x, d.z);
    const a = lensShift(yaw0, Math.atan2(d.y, flat), lay.ndcX * k, lay.ndcY * (lay.wide ? k : 1), tanV * aspect, tanV);
    // Parallaxe: der Standort gleitet ein Stück zur Seite, die Blickrichtung dreht mit der Maus mit
    const side = this.sx * Math.min(1.6, flat * PARALLAX.shift);
    o.eye.x -= Math.cos(yaw0) * side; o.eye.z += Math.sin(yaw0) * side;
    // Handkamera: kleine, langsame Schwankungen in Blickrichtung und Neigung
    const t = this.t;
    const sw = s.sway;
    const yaw = a.yaw + (Math.sin(t * 0.71) * 0.0035 + Math.sin(t * 1.37 + 2.1) * 0.002) * sw - this.sx * PARALLAX.yaw;
    const pitch = a.pitch + (Math.sin(t * 0.93 + 1.3) * 0.0028 + Math.sin(t * 1.9) * 0.0012) * sw - this.sy * PARALLAX.pitch;
    const roll = o.roll + Math.sin(t * 0.5 + 0.7) * 0.007 * sw;
    this.camYaw = yaw;
    const cp = Math.cos(pitch);
    cam.position.copy(o.eye);
    cam.up.set(0, 1, 0);
    cam.lookAt(_tgt.set(o.eye.x + Math.sin(yaw) * cp, o.eye.y + Math.sin(pitch), o.eye.z + Math.cos(yaw) * cp));
    if (roll) cam.rotateZ(roll);
  }
}
