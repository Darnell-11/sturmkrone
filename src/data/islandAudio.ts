/**
 * Patch 4.9.8a – datengesteuerte Insel-Klangbilder (rein, ohne three.js und ohne Web Audio).
 *
 * Eine Insel beschreibt ihr Klangbild als Daten: Küste (für die Brandungs-Blende landeinwärts), Punktquellen (Brunnen, Amboss, Kaminfeuer,
 * Glocke, Möwen und Holzknarren an Stegen), Innenräume (Taverne, Kathedrale) mit eigenem Raumbett und Tag-/Nacht-Betten im Inselinneren.
 * `audio/islandSoundscape.ts` spielt sie ab; neue Insel = neuer Eintrag in `ISLAND_AUDIO` (Küste als Polygon in Inselkoordinaten).
 * Alle Klänge kommen aus `public/audio/498a/` (ElevenLabs) bzw. den geschützten 4.9.6b-Aufnahmen – nie aus Web-Audio-Synthese.
 */
import { ANKER_PIERS, ANKER_SINGLE_LOTS, ANKER_SPOTS, SMITHY_ANVIL, ankerCoastline, pointInPoly, type P2 } from './ankerIsland';

/** Brandungs-Blende landeinwärts (m ab der Wasserlinie): bis `full` voll, bis `zero` auf 0, Tiefpass 18 kHz → 1,2 kHz */
export const COAST_FADE = Object.freeze({ full: 18, zero: 65, hzNear: 18000, hzFar: 1200 });

/** Pegel 0 … 1 der Brandung an Land im Abstand d (m) zur Wasserlinie (weich, ohne Knick) */
export function coastGain(d: number): number {
  if (d <= COAST_FADE.full) return 1;
  if (d >= COAST_FADE.zero) return 0;
  const t = (d - COAST_FADE.full) / (COAST_FADE.zero - COAST_FADE.full);
  // steiler als linear (der Pegel soll hörbar fallen, bevor die Höhen ganz weg sind), am Ende weich auf 0
  const s = 1 - t;
  return s * s * (1 + 0.6 * t);
}

/** Grenzfrequenz (Hz) des Brandungs-Tiefpasses im Abstand d: exponentiell 18 kHz → 1,2 kHz zwischen `full` und `zero` */
export function coastCutoff(d: number): number {
  const t = Math.min(1, Math.max(0, (d - COAST_FADE.full) / (COAST_FADE.zero - COAST_FADE.full)));
  return COAST_FADE.hzNear * Math.pow(COAST_FADE.hzFar / COAST_FADE.hzNear, t);
}

/** Tageszeit der Punktquelle: immer, nur am Tag (6 – 20 Uhr) oder nur nachts */
export type EmitterTime = 'immer' | 'tag' | 'nacht';

/**
 * Punktquelle: Schleife (`every` fehlt) oder Einzelklänge in zufälligem Abstand (`every` = [min, max] s). Ort in Inselkoordinaten, `dy` = Höhe
 * über dem Boden der Spielfigur (Raumrichtung), Hörweite `r` (m; dahinter still, die Schleife wird erst ab `r` + 8 m angehalten).
 */
export interface IslandEmitter {
  id: string;
  sound: string;
  x: number; z: number; dy: number;
  r: number;
  gain: number;
  every?: readonly [number, number];
  time?: EmitterTime;
  /** steht im Innenraum `room`: drinnen klar, draußen gedämpft (`outside` = Pegel-Anteil, Tiefpass 700 Hz) */
  room?: string;
  outside?: number;
  /** kleiner Streukreis (m) für Einzelklänge (Möwen über dem Steg, Knarren an verschiedenen Pfählen) */
  spread?: number;
  /** Vorrang unter den 20 Raumklängen (0 Umgebung … 3) */
  prio?: number;
  /** 4.9.8b: Pegel folgt dem Inselleben (`lifeAudioLevels`: Markt, Hammer, Möwen, Taverne; weich überblendet) */
  life?: 'market' | 'hammer' | 'gulls' | 'tavern';
  /** 4.9.8b: Einzelklang nur auf Zuruf (`IslandSoundscape.syncHit`) – der Amboss schlägt im Takt der Animation des Schmieds */
  sync?: boolean;
}

/** Innenraum: Mitte (Inselkoordinaten) und Radius zum Erkennen, welcher Raum der `town.room`-Treffer ist; Raumbett als Schleife */
export interface IslandRoom { id: string; x: number; z: number; r: number; bed: string; gain: number }

export interface IslandSoundManifest {
  islandId: string;
  /** Wasserlinie (geschlossenes Polygon, Inselkoordinaten) */
  coast: () => P2;
  emitters: readonly IslandEmitter[];
  rooms: readonly IslandRoom[];
  /** Betten im Inselinneren (ab `inlandFrom` m von der Küste voll): Tag (Vögel, Insekten, fernes Leben ohne Stimmen) und Nacht (Grillen) */
  day: { sound: string; gain: number };
  night: { sound: string; gain: number };
  inlandFrom: number;
}

let ankerCoastP2: P2 | null = null;
/** Wasserlinie von Ankerglück als Polygon (einmal aus `ankerCoastline()`, ≈ 1,5-m-Schritte) */
function ankerCoast(): P2 {
  if (!ankerCoastP2) ankerCoastP2 = ankerCoastline().map((p) => [p.x, p.z] as const);
  return ankerCoastP2;
}

const lot = (id: string) => ANKER_SINGLE_LOTS.find((l) => l.id === id)!;
/** Lage im Rahmen eines Lots (lokal x entlang der Breite, z entlang der Tiefe; Drehung wie `Loc.P` in `ankerHeroes.ts`) */
function lotPoint(id: string, lx: number, lz: number): [number, number] {
  const l = lot(id), a = (l.yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [l.x + lx * c + lz * s, l.z - lx * s + lz * c];
}
const TAV = lot('taverne'), KATH = lot('kathedrale'), SCHMIEDE = lot('schmiede');
/** 4.9.8a-Rescue: der Amboss der neuen Schmiede (dieselbe Quelle wie der Bau) */
const ANVIL = lotPoint('schmiede', SMITHY_ANVIL.lx, SMITHY_ANVIL.lz);
/** Kaminfeuer der Taverne: Steinkamin an der rechten Wand (lokal x ≈ 7,2, z = 2,2 – wie `tavern()` in ankerHeroes.ts) */
const KAMIN = lotPoint('taverne', 7.2, 2.2);
/** Glockenturm über dem Westportal der Kathedrale (vordere Schmalseite) */
const GLOCKE = lotPoint('kathedrale', 0, -KATH.d / 2 + 2);
const pier = (id: string) => ANKER_PIERS.find((p) => p.id === id)!;
const HAUPT = pier('haupt'), FISCHER = pier('fischer'), KAP = pier('kap');
const mid = (p: { ax: number; az: number; bx: number; bz: number }, t: number): [number, number] => [p.ax + (p.bx - p.ax) * t, p.az + (p.bz - p.az) * t];

/** Ankerglück: Steg/Hafen (Holzknarren, Möwen, Taue), Markt (Löwenbrunnen, Schmiede), Taverne (Kaminfeuer, Schankraum), Kathedrale (Steinraum, kühler Wind, Glocke) */
export const ANKERGLUECK_AUDIO: IslandSoundManifest = {
  islandId: 'ankerglueck',
  coast: ankerCoast,
  emitters: [
    // Markt: Löwenbrunnen (Schleife) – plätschert hörbar bis gut 30 m
    { id: 'brunnen', sound: 'z.fountain', x: ANKER_SPOTS.brunnen[0], z: ANKER_SPOTS.brunnen[1], dy: 0.8, r: 32, gain: 0.9, prio: 1 },
    // Schmiede: Bodos Amboss-Schläge (am Tag); 4.9.8a-Rescue: genau am Amboss (`SMITHY_ANVIL`, Bahn 1 m über dem Boden = Amboss-Bahn)
    // 4.9.8b: kein Zufallstakt mehr – jeder Schlag kommt aus der Hammer-Animation des Schmieds (`sync`), nur solange die Schmiede arbeitet
    { id: 'amboss', sound: 'z.anvil', x: ANVIL[0], z: ANVIL[1], dy: 1, r: 48, gain: 0.75, every: [1.2, 3.4], sync: true, life: 'hammer', prio: 1 },
    // Taverne: Kaminfeuer im Raum (3D) und der Schankraum, draußen gedämpft durch die Wände
    { id: 'kamin', sound: 'z.fire', x: KAMIN[0], z: KAMIN[1], dy: 0.6, r: 14, gain: 1, room: 'taverne', outside: 0.15, prio: 1 },
    { id: 'schankraum', sound: 'z.tavern', x: TAV.x, z: TAV.z, dy: 1.5, r: 26, gain: 0.85, room: 'taverne', outside: 0.32, prio: 1 },
    // 4.9.8b: Gemurmel der Gäste (abends, nachts und im Unwetter voll) und Marktgeschehen am Löwenbrunnen (Tag, im Orkan 0)
    { id: 'gaeste', sound: 'z.tavern_voices', x: TAV.x, z: TAV.z, dy: 1.4, r: 24, gain: 0.8, room: 'taverne', outside: 0.25, life: 'tavern', prio: 1 },
    { id: 'markt', sound: 'z.market', x: ANKER_SPOTS.brunnen[0], z: ANKER_SPOTS.brunnen[1], dy: 1.4, r: 44, gain: 0.85, life: 'market', prio: 1 },
    // Kathedrale: Glocke vom Turm (selten, weit hörbar)
    { id: 'glocke', sound: 'z.bell', x: GLOCKE[0], z: GLOCKE[1], dy: 22, r: 420, gain: 0.7, every: [70, 140], time: 'tag', prio: 2 },
    // Steg und Hafen: Holzknarren der Stege, Möwen über Kai und Stegen, Taue am Fischersteg
    { id: 'steg_knarren', sound: 'z.creak', x: mid(HAUPT, 0.45)[0], z: mid(HAUPT, 0.45)[1], dy: 0, r: 40, gain: 0.7, every: [2.5, 6], spread: 22, prio: 0 },
    { id: 'fischer_knarren', sound: 'z.creak', x: mid(FISCHER, 0.6)[0], z: mid(FISCHER, 0.6)[1], dy: 0, r: 30, gain: 0.6, every: [4, 9], spread: 8, prio: 0 },
    { id: 'kap_taue', sound: 'ship.rope', x: mid(KAP, 0.5)[0], z: mid(KAP, 0.5)[1], dy: 0.5, r: 28, gain: 0.55, every: [6, 13], spread: 6, prio: 0 },
    { id: 'kai_moewen', sound: 'z.gull', x: 0, z: -112, dy: 14, r: 120, gain: 0.75, every: [4, 10], spread: 50, time: 'tag', life: 'gulls', prio: 0 },
    { id: 'steg_moewen', sound: 'z.gull', x: mid(HAUPT, 0.8)[0], z: mid(HAUPT, 0.8)[1], dy: 10, r: 110, gain: 0.7, every: [5, 12], spread: 30, time: 'tag', life: 'gulls', prio: 0 },
  ],
  rooms: [
    // der Schankraum der Taverne ist die Punktquelle `schankraum` (drinnen klar, draußen gedämpft) – darum hier kein eigenes Bett
    { id: 'taverne', x: TAV.x, z: TAV.z, r: 13, bed: '', gain: 0 },
    { id: 'kathedrale', x: KATH.x, z: KATH.z, r: 24, bed: 'z.cathedral', gain: 0.9 },
    // Schmiede und Schmugglerhöhle haben Decken (Innenraum-Dämpfung), aber kein eigenes Raumbett
    { id: 'schmiede', x: SCHMIEDE.x, z: SCHMIEDE.z, r: 10, bed: '', gain: 0 },
    { id: 'hoehle', x: ANKER_SPOTS.hoehle[0], z: ANKER_SPOTS.hoehle[1], r: 18, bed: '', gain: 0 },
  ],
  day: { sound: 'z.day', gain: 0.7 },
  night: { sound: 'z.night', gain: 0.75 },
  inlandFrom: 45,
};

/** alle Insel-Klangbilder nach Inselkennung */
export const ISLAND_AUDIO: Readonly<Record<string, IslandSoundManifest>> = Object.freeze({ ankerglueck: ANKERGLUECK_AUDIO });

/** Raum eines Innenraum-Treffers (`town.room`) an einem Ort (Inselkoordinaten): der nächste eingetragene Raum, null = keiner in Reichweite */
export function roomAt(m: IslandSoundManifest, lx: number, lz: number): IslandRoom | null {
  let best: IslandRoom | null = null, bd = Infinity;
  for (const r of m.rooms) {
    const d = Math.hypot(lx - r.x, lz - r.z);
    if (d < r.r + 6 && d < bd) { bd = d; best = r; }
  }
  return best;
}

/** Ergebnis der Küstensuche (vorab angelegt, keine Speicheranforderung je Aufruf) */
export interface CoastHit { inland: boolean; d: number; x: number; z: number }

/** liegt der Ort (Inselkoordinaten) an Land, wie weit ist die Wasserlinie, und wo ist ihr nächster Punkt? */
export function coastNearest(P: P2, lx: number, lz: number, out: CoastHit): CoastHit {
  let bd = Infinity, bx = lx, bz = lz;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ax = P[j][0], az = P[j][1], ex = P[i][0] - ax, ez = P[i][1] - az;
    const l2 = ex * ex + ez * ez || 1;
    let t = ((lx - ax) * ex + (lz - az) * ez) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(lx - qx, lz - qz);
    if (d < bd) { bd = d; bx = qx; bz = qz; }
  }
  out.inland = pointInPoly(P, lx, lz);
  out.d = bd; out.x = bx; out.z = bz;
  return out;
}
