// Update 6.0 (1.3): Biolumineszenz – reine, JSON-taugliche Regeln (ohne three.js, ohne Math.random).
//
// Zwei Quellen: (1) ein feines Grundleuchten in klaren, warmen Nächten (Bugwelle, Ruderschwall, brechende Kämme), (2) das Welt-Ereignis
// „Die Leuchtende See“: in jeder zweiten oder dritten Spielnacht leuchten weite Meeresgebiete. Welche Nacht und welche Gebiete, folgt allein aus
// Spieltag und Welt-Startwert – jede Welt mit demselben Startwert erlebt dieselben Nächte (Karte, Mitspieler, Tests).
//
// Schnittstelle für andere Systeme:
//  - `biolum.k` 0 … 1: wie stark es an der Stelle des Spielers leuchtet; `biolum.event` 0 … 1: Anteil des Ereignisses daran
//  - `biolum.areas()`: Gebiete der laufenden (oder angekündigten) Nacht für die Weltkarte
//  - `biolum.at(x, z)`: Leuchten an einem Ort (Spritzer, Delfine, Einschläge, Strände)
//  - `biolum.splash(x, z, r, k)`: ein leuchtender Spritzer (Delfin, Kugel, Sprung ins Wasser) – die Darstellung hängt sich an `onSplash`
//  - `biolum.onEvent(news)`: Beginn und Ende des Ereignisses (Namens-Einblendung „DIE LEUCHTENDE SEE“, Klang, Chronik)
//  - `biolum.trigger(x, z)`: Admin/Regie – sofort ein Gebiet um diese Stelle
//  - `biolum.hold`: Regie (Titelbild) – feste Stärke, unabhängig von Uhrzeit und Wetter; `null` = frei

import { clamp01, smoothstep } from '../core/mathUtil';
import { PLAYABLE_RADIUS } from '../data/world';

export const BIOLUM = {
  /** Beginn und Ende der Nacht für das Leuchten (Spielstunden; Ende am nächsten Morgen) und Anstieg/Abklingen (Spielstunden) */
  dusk: 19.6, dawn: 4.9, ramp: 1.0,
  /** Grundleuchten in klaren Nächten (Anteil der vollen Stärke) */
  ambient: 0.3,
  /** Gebiete je Leuchtnacht, Halbmesser in Metern, weicher Rand (Anteil des Halbmessers) */
  areas: 5, rMin: 1700, rMax: 3000, soft: 0.3,
  /** Abstand des Heimat-Gebiets von Ankerglück */
  homeMin: 900, homeMax: 2300,
  /**
   * Flüsternde Tiefsee (See-Region der Weltkarte, `SEA_REGIONS` in ui/map/mapLinks.ts – ein Test hält Lage und Größe gleich): dort leuchtet das
   * Wasser in rund drei von vier klaren Nächten, außerhalb der großen Leuchtnächte etwas stiller
   */
  deep: { deg: 31, dist: 11600, r: 2300, share: 0.74, quiet: 0.72, name: 'Flüsternde Tiefsee' },
  /** Leuchtbuchten der Ruinen- und Schatzinseln (`setBays`): Faktor in klaren Nächten, Umkreis, in dem die nächste davon mitläuft */
  bayK: 0.8, bayNear: 2600,
  /** Vom Admin oder der Regie ausgelöst: Halbmesser und Dauer (Sekunden) */
  forcedR: 1600, forcedS: 420,
  name: 'DIE LEUCHTENDE SEE',
  sub: 'In dieser Nacht antwortet das Meer auf jede Berührung.',
} as const;

export interface BiolumArea { x: number; z: number; r: number; /** Stärke jetzt 0 … 1 (0 = angekündigt) */ k: number; name: string; /** eigener Faktor (fehlt = 1) */ gain?: number }
export interface BiolumNews { kind: 'start' | 'ende'; name: string; sub: string; /** Nacht (Spieltag) */ night: number; /** vom Admin oder der Regie ausgelöst */ forced: boolean }
/** Wetterwerte, die das Leuchten dämpfen (`Weather.p`) */
export interface BiolumWeather { rain: number; cloudDark: number; fury: number; grey: number }

/** Deterministischer Zufall 0 … 1 aus Startwert und zwei Zahlen */
export function glowHash(seed: number, a: number, b = 0): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a | 0, 0xc2b2ae35) ^ Math.imul((b | 0) + 0x27d4eb2f, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Ist die Nacht nach dem Spieltag `night` eine Leuchtnacht? Je fünf Nächte zwei Ereignisse mit zwei oder drei Nächten Abstand – die erste am
 * zweiten Abend einer neuen Welt.
 */
export function isGlowNight(night: number, seed: number): boolean {
  if (night < 0) return false;
  const g = Math.floor(night / 5), r = night - g * 5;
  return r === 1 || r === (glowHash(seed, g, 7) < 0.5 ? 3 : 4);
}
/** Nächste Leuchtnacht ab `night` (einschließlich) */
export function nextGlowNight(night: number, seed: number): number {
  let n = Math.max(0, Math.floor(night));
  while (!isGlowNight(n, seed)) n++;
  return n;
}

const NAMES = ['Sternenflut', 'Saphirgrund', 'Lichterdrift', 'Mondalgen-Bank', 'Glimmende Weite', 'Stille Glut', 'Funkengrund', 'Silbertiefe'];

/** Leuchtende Gebiete einer Nacht (weite Kreise; das erste liegt im Heimatgewässer rund um `home`, die übrigen verteilen sich über die Welt) */
export function glowAreas(night: number, seed: number, home: { x: number; z: number } = { x: 0, z: 0 }): BiolumArea[] {
  const out: BiolumArea[] = [];
  for (let i = 0; i < BIOLUM.areas; i++) {
    const h = (k: number) => glowHash(seed, night * 31 + i, k);
    const r = BIOLUM.rMin + (BIOLUM.rMax - BIOLUM.rMin) * h(1);
    let x: number, z: number;
    if (i === 0) {
      const a = h(2) * Math.PI * 2, d = BIOLUM.homeMin + (BIOLUM.homeMax - BIOLUM.homeMin) * h(3);
      x = home.x + Math.sin(a) * d; z = home.z + Math.cos(a) * d;
    } else {
      // vier Viertel der Welt, damit die Gebiete nie alle auf einer Seite liegen
      const a = ((i - 1 + h(2) * 0.8 + 0.1) / (BIOLUM.areas - 1)) * Math.PI * 2 + night * 0.7, d = Math.sqrt(0.12 + 0.72 * h(3)) * PLAYABLE_RADIUS;
      x = Math.sin(a) * d; z = Math.cos(a) * d;
    }
    out.push({ x, z, r, k: 0, name: NAMES[Math.floor(glowHash(seed, night, 40 + i * 3) * NAMES.length) % NAMES.length] });
  }
  return out;
}

/** Das Gebiet der Flüsternden Tiefsee in dieser Nacht, oder `null`, wenn sie einmal schweigt */
export function deepArea(night: number, seed: number): BiolumArea | null {
  const D = BIOLUM.deep, big = isGlowNight(night, seed);
  if (night < 0 || (!big && glowHash(seed, night, 90) >= D.share)) return null;
  const a = (D.deg * Math.PI) / 180;
  return { x: Math.round(Math.sin(a) * D.dist), z: Math.round(Math.cos(a) * D.dist), r: D.r, k: 0, name: D.name, gain: big ? 1 : D.quiet };
}

/** Nachtanteil 0 … 1 für das Leuchten (weich an Dämmerung und Morgengrauen) */
export function glowNightK(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 12) return smoothstep(BIOLUM.dusk, BIOLUM.dusk + BIOLUM.ramp, h);
  return 1 - smoothstep(BIOLUM.dawn - BIOLUM.ramp, BIOLUM.dawn, h);
}
/** Zu welcher Nacht gehört diese Stunde? (nach Mitternacht noch zur Nacht des Vortags) */
export function nightOf(day: number, hour: number): number { return hour < 12 ? day - 1 : day; }

/** Wie gut das Wetter das Leuchten durchlässt: klare Nacht 1, Regen dämpft, im Orkan aus */
export function glowWeatherK(w: BiolumWeather): number {
  return (1 - clamp01(w.fury)) * (1 - 0.75 * clamp01(w.rain)) * (1 - 0.45 * clamp01(w.cloudDark)) * (1 - 0.3 * clamp01(w.grey));
}

/** Stärke eines Gebiets an einem Ort (weicher Rand) */
export function areaK(a: { x: number; z: number; r: number }, x: number, z: number): number {
  return 1 - smoothstep(a.r * (1 - BIOLUM.soft), a.r, Math.hypot(x - a.x, z - a.z));
}

export class Biolum {
  /** Leuchten am Ort des Spielers 0 … 1 (Ereignis oder Grundleuchten) */
  k = 0;
  /** Anteil des Ereignisses am Ort des Spielers 0 … 1 */
  event = 0;
  /** Grundleuchten klarer Nächte 0 … 1 (überall) */
  ambient = 0;
  /** Regie: feste Stärke am ganzen Bildausschnitt (Titelbild), `null` = Regeln */
  hold: number | null = null;
  /** Regie: Verstärkung von Strömungen, Kämmen, Kielspur und Strandsaum über die volle Stärke hinaus (0 = keine, 1 = deutlich, höchstens 2) */
  boost = 0;
  onEvent: ((n: BiolumNews) => void) | null = null;
  /** Darstellung: leuchtender Spritzer an einer Stelle (Radius in m, Stärke 0 … 1) */
  onSplash: ((x: number, z: number, r: number, k: number) => void) | null = null;

  private list: BiolumArea[] = [];
  private bays: BiolumArea[] = [];
  /** nächste Leuchtbucht: steht als erstes in der Liste (der Meeres-Shader kennt nur wenige Gebiete) */
  private bay: BiolumArea | null = null;
  private night = -99;
  private forced: { x: number; z: number; t: number } | null = null;
  private running = false;
  private runForced = false;

  constructor(readonly seed = 6007, readonly home: { x: number; z: number } = { x: 0, z: 0 }) {}

  /** Ist heute (oder in der laufenden Nacht) Leuchtnacht? Für Karte, Bordbuch und Kalender */
  tonight(day: number, hour: number): boolean { return isGlowNight(nightOf(day, hour), this.seed); }
  /** Spielnächte bis zur nächsten Leuchtnacht (0 = heute) */
  nightsUntil(day: number, hour: number): number { const n = nightOf(day, hour) + (hour >= BIOLUM.dawn && hour < 12 ? 1 : 0); return nextGlowNight(n, this.seed) - n; }

  /** Gebiete für die Weltkarte: ab Mittag einer Leuchtnacht angekündigt (k = 0), nachts mit ihrer Stärke; sonst leer. Liste nicht festhalten. */
  areas(): readonly BiolumArea[] { return this.list; }

  /** Buchten, die in jeder klaren Nacht leuchten (Ruinen- und Schatzinseln; einmal beim Anlegen der Welt). Sie melden kein Ereignis. */
  setBays(list: readonly { x: number; z: number; r: number; name: string }[]): void { this.bays = list.map((b) => ({ ...b, k: 0, gain: BIOLUM.bayK })); this.bay = null; this.night = -99; }

  /** 6.0 (Geschichte): eine zusätzliche Bucht (jeder Name einmal) bzw. wieder austragen */
  addBay(b: { x: number; z: number; r: number; name: string }): void { if (this.bays.some((q) => q.name === b.name)) return; this.bays.push({ ...b, k: 0, gain: BIOLUM.bayK }); }
  dropBay(name: string): void {
    this.bays = this.bays.filter((q) => q.name !== name);
    if (this.bay?.name === name) { this.list = this.list.filter((q) => q !== this.bay); this.bay = null; }
  }

  /** Admin/Regie: sofort ein leuchtendes Gebiet um diese Stelle (die Uhr stellt der Aufrufer auf Nacht) */
  trigger(x: number, z: number, seconds: number = BIOLUM.forcedS): void { this.forced = { x, z, t: seconds }; this.night = -99; }
  stop(): void { this.forced = null; this.night = -99; }
  /** Neuer Spielstand: nichts läuft, nichts ist gemeldet */
  reset(): void { this.stop(); this.running = false; this.event = this.ambient = this.k = 0; }

  /** Leuchten 0 … 1 an einem Ort (Spritzer, Delfine, Einschläge) */
  at(x: number, z: number): number {
    if (this.hold !== null) return this.hold;
    let e = 0;
    for (const a of this.list) if (a.k > 0) e = Math.max(e, a.k * areaK(a, x, z));
    return Math.max(e, this.ambient);
  }

  /** Etwas durchbricht die Oberfläche: leuchtet nur, wo das Meer leuchtet. Liefert die Stärke (0 = dunkel). */
  splash(x: number, z: number, r: number, power = 1): number {
    const k = this.at(x, z) * clamp01(power);
    if (k > 0.03) this.onSplash?.(x, z, r, k);
    return k;
  }

  /** Je Logikschritt: Nacht, Wetter und Ort des Spielers */
  update(dt: number, day: number, hour: number, x: number, z: number, w: BiolumWeather): void {
    const n = nightOf(day, hour), nk = glowNightK(hour), wk = glowWeatherK(w);
    if (this.forced) { this.forced.t -= dt; if (this.forced.t <= 0) { this.forced = null; this.night = -99; } }
    // Leuchtnacht: ab Mittag stehen die Gebiete fest (Ankündigung auf der Karte), am Morgen verschwinden sie
    const on = this.forced !== null || hour >= 12 || nk > 0;
    const key = on ? n : -98;
    if (key !== this.night) {
      this.night = key;
      const deep = on && !this.forced ? deepArea(n, this.seed) : null;
      this.list = !on ? [] : this.forced ? [{ x: this.forced.x, z: this.forced.z, r: BIOLUM.forcedR, k: 0, name: NAMES[0] }] : isGlowNight(n, this.seed) ? glowAreas(n, this.seed, this.home) : [];
      if (deep) this.list.push(deep);
      this.bay = null;
    }
    if (this.bays.length) {
      let b: BiolumArea | null = null, near: number = BIOLUM.bayNear;
      if (nk > 0 && !this.forced) for (const q of this.bays) { const d = Math.hypot(q.x - x, q.z - z); if (d < near) { near = d; b = q; } }
      if (b !== this.bay) { if (this.bay) this.list.shift(); if (b) this.list.unshift(b); this.bay = b; }
    }
    // ein ausgelöstes Leuchten hängt nicht am Wetter (nur der Orkan löscht es)
    const ek = nk * (this.forced ? Math.max(wk, 0.85 * (1 - clamp01(w.fury))) : wk);
    let e = 0;
    let bk = 0;
    for (const a of this.list) { a.k = ek * (a.gain ?? 1); const here = a.k * areaK(a, x, z); if (a === this.bay) bk = here; else e = Math.max(e, here); }
    this.ambient = this.hold !== null ? this.hold * BIOLUM.ambient : BIOLUM.ambient * nk * wk * wk;
    this.event = this.hold !== null ? this.hold : e;
    this.k = Math.max(this.event, this.ambient, this.hold !== null ? 0 : bk);
    // Beginn und Ende dort melden, wo der Spieler ist: erst wenn es wirklich um ihn leuchtet
    if (this.hold === null) {
      if (!this.running && this.event > 0.35) { this.running = true; this.runForced = this.forced !== null; this.onEvent?.({ kind: 'start', name: BIOLUM.name, sub: BIOLUM.sub, night: n, forced: this.runForced }); }
      else if (this.running && this.event < 0.04) { this.running = false; this.onEvent?.({ kind: 'ende', name: BIOLUM.name, sub: '', night: n, forced: this.runForced }); }
    }
  }
}
