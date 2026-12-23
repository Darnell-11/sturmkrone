// Update 6.0 (1.3): Wetter als weiche Zustandsmaschine. Rein, deterministisch und JSON-tauglich (ohne three.js, Zufall steckt im Zustand):
// Zustände mit Zielwerten, sinnvolle Abfolgen (Böe → Schauer → Aufklaren …) und Übergänge von 30 bis 60 Sekunden mit weicher Kurve. Eine Quelle für
// alles, was am Wetter hängt: Himmel, Licht, Wolken, Wind, Wellen, Gischt, Regen, Klang und Segel lesen dieselben überblendeten Werte
// (`Weather.p` und `Weather.mood`, world/weather.ts). Die alten Wetterarten (`WeatherId`, Spielstände, Admin, Raids) bleiben gültig: jeder Zustand
// gehört zu genau einer Wetterart, jede Wetterart hat einen Zustand (`stateOf`).
import { WEATHER, type WeatherDef, type WeatherId } from '../data/world';

export type WeatherParams = Omit<WeatherDef, 'label' | 'weight'>;
export const PARAM_KEYS: readonly (keyof WeatherParams)[] = ['clouds', 'cloudDark', 'visibility', 'grey', 'rain', 'waves', 'wind', 'lightning', 'light', 'fury'];

/** Stimmung über den Grundwerten: nur für Himmel und Meer */
export interface WeatherMood {
  /** Dunkle Wolkenwand am Horizont in Luv 0 … 1 */
  bank: number;
  /** Regenbogen 0 … 1 (Sonnenstand und Zeitfenster rechnet die Umgebung dazu) */
  bow: number;
  /** Lichtfächer durch Wolkenlücken 0 … 1 */
  rays: number;
  /** Zirren 0 … 1 */
  cirrus: number;
  /** Spiegelglätte des Meers 0 … 1 (Flaute) */
  glass: number;
  /** Türmende Haufenwolken: Höhe über der Basis (km) */
  tower: number;
  /** Tiefe, geschichtete Sturmdecke 0 … 1: Wolkenrollen mit dunklen Bäuchen und helleren Rissen über dem ganzen Himmel */
  deck: number;
}
export const MOOD_KEYS: readonly (keyof WeatherMood)[] = ['bank', 'bow', 'rays', 'cirrus', 'glass', 'tower', 'deck'];

export type WeatherStateId = 'klarheit' | 'passat' | 'flaute' | 'boe' | 'schauer' | 'orkan' | 'aufklaren' | 'wolken' | 'nebel' | 'sturm';

export interface WeatherStateDef {
  label: string;
  /** Wetterart, unter der dieser Zustand gespeichert und abgefragt wird */
  id: WeatherId;
  params: Partial<WeatherParams>;
  mood: WeatherMood;
  /** Dauer des Übergangs hinein und Dauer danach (s) */
  blend: number;
  hold: readonly [number, number];
  /** Mögliche Nachfolger mit Gewicht; `when` = nur zu dieser Tageszeit */
  next: readonly { to: WeatherStateId; w: number; when?: 'abend' | 'morgen' | 'daemmerung' }[];
}

const mood = (m: Partial<WeatherMood>): WeatherMood => ({ bank: 0, bow: 0, rays: 0.5, cirrus: 0.4, glass: 0, tower: 1.1, deck: 0, ...m });

export const WEATHER_STATES: Record<WeatherStateId, WeatherStateDef> = {
  // (1) kristallklarer Himmel, feine Zirren, weite Sicht, sanfter Seegang
  klarheit: {
    label: 'Tropische Klarheit', id: 'klar', params: {}, mood: mood({ rays: 0.45, cirrus: 0.7 }), blend: 45, hold: [170, 300],
    next: [{ to: 'passat', w: 5 }, { to: 'flaute', w: 5, when: 'abend' }, { to: 'boe', w: 1.2 }, { to: 'nebel', w: 1.1, when: 'morgen' }],
  },
  // (2) schnelle Haufenwolken, ihre Schatten jagen über die Wellen, Lichtfächer
  passat: {
    label: 'Passat-Wolkenspiel', id: 'klar', params: { clouds: 0.8, cloudDark: 0.06, visibility: 0.97, grey: 0.05, waves: 1.2, wind: 0.62, light: 0.97 },
    mood: mood({ rays: 1, cirrus: 0.35, tower: 1.35 }), blend: 40, hold: [160, 280],
    next: [{ to: 'klarheit', w: 4 }, { to: 'boe', w: 3.4 }, { to: 'flaute', w: 3, when: 'abend' }, { to: 'wolken', w: 1 }],
  },
  // (3) spiegelglatte Dünung, größte Spiegelung des Abendhimmels
  flaute: {
    label: 'Goldene Flaute', id: 'klar', params: { clouds: 0.46, waves: 0.42, wind: 0.06, light: 1.03 },
    mood: mood({ rays: 0.7, cirrus: 1, glass: 1, tower: 0.8 }), blend: 50, hold: [150, 260],
    next: [{ to: 'klarheit', w: 6 }, { to: 'passat', w: 3 }, { to: 'nebel', w: 1.4, when: 'morgen' }],
  },
  // (4) dunkle Wolkenwand am Horizont, auffrischender Wind, erste Schaumkronen
  boe: {
    label: 'Aufziehende Böe', id: 'bewoelkt', params: { clouds: 0.72, cloudDark: 0.22, visibility: 0.9, grey: 0.16, waves: 1.62, wind: 0.86, light: 0.84 },
    mood: mood({ bank: 1, rays: 0.8, cirrus: 0.1, tower: 1.7 }), blend: 45, hold: [90, 150],
    next: [{ to: 'schauer', w: 7 }, { to: 'passat', w: 1.6 }, { to: 'sturm', w: 1 }],
  },
  // (5) warmer, dichter Tropenregen, nasse Planken
  schauer: {
    label: 'Tropischer Regenschauer', id: 'regen', params: { clouds: 0.98, cloudDark: 0.6, visibility: 0.56, grey: 0.6, rain: 0.85, waves: 1.55, wind: 0.68, lightning: 0.4, light: 0.58 },
    mood: mood({ bank: 0.35, rays: 0.1, cirrus: 0, tower: 1.9, deck: 0.45 }), blend: 38, hold: [80, 150],
    next: [{ to: 'aufklaren', w: 9 }, { to: 'sturm', w: 1 }],
  },
  // (6) haushohe Wellen, Wetterleuchten, Gischt – selten, immer über Sturm
  orkan: {
    label: 'Wilder Orkan', id: 'orkan', params: {}, mood: mood({ rays: 0, cirrus: 0, tower: 2.4, deck: 1 }), blend: 50, hold: [150, 230],
    next: [{ to: 'aufklaren', w: 1 }],
  },
  // (7) die Wolkendecke reißt auf: Sonnenstrahlen, Regenbogen, tropfnasse Welt
  aufklaren: {
    label: 'Aufklaren', id: 'klar', params: { clouds: 0.8, cloudDark: 0.24, visibility: 0.95, grey: 0.08, waves: 1.15, wind: 0.42, light: 0.96 },
    mood: mood({ bank: 0.75, bow: 1, rays: 1, cirrus: 0.5, tower: 1.7 }), blend: 40, hold: [110, 170],
    next: [{ to: 'klarheit', w: 6 }, { to: 'passat', w: 3 }, { to: 'flaute', w: 5, when: 'abend' }],
  },
  wolken: { label: 'Bewölkt', id: 'bewoelkt', params: {}, mood: mood({ rays: 0.6, cirrus: 0, tower: 1.2 }), blend: 40, hold: [120, 200], next: [{ to: 'boe', w: 4 }, { to: 'passat', w: 5 }, { to: 'schauer', w: 2 }] },
  nebel: { label: 'Nebel', id: 'nebel', params: {}, mood: mood({ rays: 0.2, cirrus: 0.2, glass: 0.5, tower: 0.7 }), blend: 55, hold: [90, 150], next: [{ to: 'klarheit', w: 6 }, { to: 'passat', w: 2 }] },
  sturm: { label: 'Sturm', id: 'sturm', params: {}, mood: mood({ bank: 0.5, rays: 0, cirrus: 0, tower: 2.2, deck: 0.8 }), blend: 45, hold: [100, 170], next: [{ to: 'aufklaren', w: 8.4 }, { to: 'orkan', w: 1.6 }] },
};
export const WEATHER_STATE_IDS = Object.keys(WEATHER_STATES) as WeatherStateId[];

const STATE_OF: Record<WeatherId, WeatherStateId> = { klar: 'klarheit', bewoelkt: 'wolken', nebel: 'nebel', regen: 'schauer', sturm: 'sturm', orkan: 'orkan' };
/** Zustand einer Wetterart (Spielstand, Admin, Raids) */
export const stateOf = (id: WeatherId): WeatherStateId => STATE_OF[id];

/** Zielwerte eines Zustands (Grundwerte seiner Wetterart, darüber seine eigenen); schreibt in `out` */
export function stateParams(id: WeatherStateId, out: WeatherParams): WeatherParams {
  const s = WEATHER_STATES[id], base = WEATHER[s.id];
  for (const k of PARAM_KEYS) out[k] = s.params[k] ?? base[k];
  return out;
}

/** Laufender Zustand der Maschine – reine Daten */
export interface WeatherRun {
  state: WeatherStateId;
  /** Alter des Zustands und Dauer des Übergangs hinein (s) */
  t: number;
  blend: number;
  /** Zeitpunkt des nächsten Wechsels (Alter in s) */
  until: number;
  seed: number;
  /** Zahl der Wechsel */
  n: number;
}
export function newWeatherRun(seed = 1, state: WeatherStateId = 'klarheit'): WeatherRun {
  return { state, t: 1e3, blend: 0, until: 1e3 + 120, seed: seed >>> 0 || 1, n: 0 };
}

/** Nächste Zufallszahl 0 … 1 aus dem Zustand (Mulberry) */
export function roll(run: { seed: number }): number {
  run.seed = (run.seed + 0x6d2b79f5) >>> 0;
  let t = run.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const inWindow = (hour: number, when?: 'abend' | 'morgen' | 'daemmerung'): boolean => {
  if (!when) return true;
  const eve = hour >= 16.2 && hour <= 20, dawn = hour >= 4 && hour <= 8;
  return when === 'abend' ? eve : when === 'morgen' ? dawn : eve || dawn;
};

/** Nachfolger auswürfeln (nur Zustände, die zur Tageszeit passen) */
export function nextState(run: WeatherRun, hour: number): WeatherStateId {
  const opts = WEATHER_STATES[run.state].next;
  let total = 0;
  for (const o of opts) if (inWindow(hour, o.when)) total += o.w;
  let r = roll(run) * total;
  for (const o of opts) { if (!inWindow(hour, o.when)) continue; r -= o.w; if (r <= 0) return o.to; }
  return 'klarheit';
}

/** In einen Zustand wechseln; `blend` überschreibt die Dauer des Übergangs (0 = sofort) */
export function enterState(run: WeatherRun, to: WeatherStateId, blend = WEATHER_STATES[to].blend) {
  const d = WEATHER_STATES[to];
  run.state = to; run.t = 0; run.blend = blend;
  run.until = blend + d.hold[0] + (d.hold[1] - d.hold[0]) * roll(run);
  run.n++;
}

/** Einen Zeitschritt weiter; true, wenn der Zustand gewechselt hat (`auto` = Abfolge läuft von selbst) */
export function stepRun(run: WeatherRun, dt: number, hour: number, auto: boolean): boolean {
  run.t += dt;
  if (!auto || run.t < run.until) return false;
  enterState(run, nextState(run, hour));
  return true;
}

/** Fortschritt des Übergangs 0 … 1 mit weicher Kurve (Anfang und Ende ohne Ruck) */
export function blendK(run: WeatherRun): number {
  if (run.blend <= 0) return 1;
  const x = Math.min(1, Math.max(0, run.t / run.blend));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** Regenbogen-Fenster: erscheint, wenn der Regen fast vorbei ist, steht gut eine Minute und verblasst (Alter des Zustands in s) */
export function bowWindow(run: WeatherRun): number {
  if (run.state !== 'aufklaren') return 0;
  const a = run.t - run.blend * 0.45;
  const up = Math.min(1, Math.max(0, a / 14)), down = 1 - Math.min(1, Math.max(0, (a - 85) / 30));
  return up * up * (3 - 2 * up) * down;
}
