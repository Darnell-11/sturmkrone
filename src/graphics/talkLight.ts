// Update 6.0 · Filmlicht der Gespräche (rein, ohne three.js): ein Führungslicht modelliert das Gesicht der sprechenden Figur von der Seite, die der
// Kamera abgewandt ist (die Schattenseite zeigt zur Kamera – so entsteht Tiefe statt einer flachen Aufhellung), ein kühler Gegenschein von hinten löst
// Haar und Schultern vom Hintergrund. Beide Lichter sind geliehene Lampen des `LampPool` (Lichtzahl und Shader-Programme bleiben gleich) und reichen
// nur wenige Meter weit: der Hintergrund bleibt in seiner eigenen Stimmung. Die Lage folgt je Bild den beiden Köpfen (auch auf fahrenden Schiffen).
import type { HeadPos, TalkSight } from './talkCam';

export type Rgb = readonly [number, number, number];
export interface TalkLamp {
  /** Abstand zum Gesicht, Winkel gegen die Blickachse und Höhe über den Augen (m, rad, m) */
  dist: number; az: number; up: number;
  /** Reichweite (m): danach ist das Licht ganz aus */
  reach: number;
  day: Rgb; gold: Rgb; night: Rgb;
  /** Stärke am hellen Tag im Schatten, in der goldenen Stunde, nachts, dazu der Faktor in voller Sonne */
  k: Rgb; sun: number;
}
export const TALK_LIGHT: { key: TalkLamp; back: TalkLamp; inside: { key: number; back: number; fill: number; lit: number; dark: number; warm: number }; fade: number; tries: readonly number[] } = {
  key: { dist: 1.55, az: 1.02, up: 0.66, reach: 3.2, day: [1, 0.87, 0.72], gold: [1, 0.74, 0.48], night: [1, 0.7, 0.42], k: [2.6, 2.4, 4.4], sun: 0.8 },
  back: { dist: 0.95, az: 0.7, up: 0.5, reach: 1.9, day: [0.68, 0.84, 1], gold: [1, 0.66, 0.4], night: [0.46, 0.68, 1], k: [3.2, 3, 3], sun: 0.6 },
  /**
   * unter einem Dach (Taverne, Kajüte): ein Raum voller Lampen ist schon hell, das Führungslicht zeichnet nur noch; `fill` = Anteil der
   * Grundaufhellung. `lit` = Lampenlicht am Gesicht, ab dem der Raum als hell gilt; im dunklen Raum (Schmiede am Tag) bleibt das Führungslicht
   * voll, die Grundaufhellung bei `dark`, und beide Fälle ziehen die Lichtfarbe um `warm` zum Lampenlicht
   */
  inside: { key: 0.4, back: 0.6, fill: 0.2, lit: 1.1, dark: 0.55, warm: 0.6 },
  /** Auf- und Abblenden (s) */
  fade: 0.7,
  /** ist der Platz verstellt (Wand, Tresen), rückt das Licht in diesen Anteilen an die Figur heran; bleibt keiner frei, fällt es weg */
  tries: [1, 0.8, 0.62, 0.45],
};

export interface LampSpot { x: number; y: number; z: number }

/** Lage eines Lichts: `cam` = Seite der Kamera (±1, rechts der Achse Zuhörer → Sprecher), `k` = Anteil des Abstands */
export function lampSpot(which: 'key' | 'back', speaker: HeadPos, listener: HeadPos, cam: number, k: number, out: LampSpot, L: TalkLamp = TALK_LIGHT[which]): LampSpot {
  let ux = speaker.x - listener.x, uz = speaker.z - listener.z;
  const gap = Math.hypot(ux, uz) || 1;
  ux /= gap; uz /= gap;
  const rx = -uz * cam, rz = ux * cam, c = Math.cos(L.az) * L.dist * k, s = Math.sin(L.az) * L.dist * k;
  // Führungslicht: vor dem Gesicht, der Kamera abgewandt; Gegenschein: hinter dem Kopf auf der Kameraseite
  const f = which === 'key' ? -1 : 1;
  out.x = speaker.x + f * (ux * c + rx * s); out.z = speaker.z + f * (uz * c + rz * s); out.y = speaker.y + L.up * (0.4 + 0.6 * k);
  return out;
}

const spot: LampSpot = { x: 0, y: 0, z: 0 };
/** Einmal je Einstellung: größter freier Abstandsanteil eines Lichts, 0 = kein Platz */
export function planLamp(which: 'key' | 'back', speaker: HeadPos, listener: HeadPos, cam: number, sight: TalkSight, L: TalkLamp = TALK_LIGHT[which]): number {
  for (const k of TALK_LIGHT.tries) {
    lampSpot(which, speaker, listener, cam, k, spot, L);
    if (sight.free(speaker.x, speaker.y, speaker.z, spot.x, spot.y, spot.z) >= 0.999) return k;
  }
  return 0;
}

/** Sonne im Gesicht 0 … 1 (−1 … 0 = Gegenlicht: sie steht hinter dem Kopf); `free` = Sichtlinie zur Sonne, Blickrichtung = zur zuhörenden Figur */
export function sunOnFace(speaker: HeadPos, listener: HeadPos, dir: { x: number; y: number; z: number }, free: boolean): number {
  const x = listener.x - speaker.x, z = listener.z - speaker.z, l = Math.hypot(x, z) || 1, f = Math.hypot(dir.x, dir.z) || 1;
  const d = (x * dir.x + z * dir.z) / (l * f);
  return !free ? 0 : d > 0 ? Math.min(1, d * 1.6) : d;
}

/** Faktoren unter einem Dach: `dach` 0 … 1, `lamps` = Lampenlicht am Gesicht (`LampPool.lightAt`) */
export function insideK(dach: number, lamps: number, out: { key: number; back: number; fill: number }) {
  const I = TALK_LIGHT.inside, h = Math.max(0, Math.min(1, lamps / I.lit));
  out.key = 1 + (I.key - 1) * dach * h;
  out.back = 1 + (I.back - 1) * dach * h;
  out.fill = 1 + (I.dark + (I.fill - I.dark) * h - 1) * dach;
  return out;
}

/** Stärke und Farbe nach Tageszeit: `sun` = Sonne über dem Horizont 0 … 1, `gold` = goldene Stunde 0 … 1, `lit` = Sonne im Gesicht (`sunOnFace`); im Gegenlicht wird das Licht kräftiger */
export function lampTone(L: TalkLamp, sun: number, gold: number, lit: number, out: { r: number; g: number; b: number; k: number }) {
  const n = 1 - sun, d = sun * (1 - gold), g = sun * gold;
  out.r = L.day[0] * d + L.gold[0] * g + L.night[0] * n;
  out.g = L.day[1] * d + L.gold[1] * g + L.night[1] * n;
  out.b = L.day[2] * d + L.gold[2] * g + L.night[2] * n;
  out.k = (L.k[0] * d + L.k[1] * g + L.k[2] * n) * (lit > 0 ? 1 - (1 - L.sun) * lit * sun : 1 - 0.35 * lit * sun);
  return out;
}
