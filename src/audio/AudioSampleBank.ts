// Patch 4.93-Audio – AudioSampleBank: die EINE zentrale Klangschicht des Spiels (Web Audio API).
//
// Sie besitzt den AudioContext, den Mischpult-Graphen (Busse Musik, Umgebung, Effekte, Stimmen, Oberfläche), den Speicher der Klangdateien und die
// Raumklang-Physik. Die Klang-Engine (`audio.ts`: Ereignis-Schnittstelle `audio.play(...)`, prozedurale Synthese als Rückfall), der
// MusicDirector (Orchester-Stems und Themen), die Kino-DSP und die Prolog-Partitur hängen an ihren Bussen – es gibt keinen zweiten Kontext,
// keinen zweiten Lader und keinen zweiten Mischer.
//
//  - Laden: das Manifest `public/audio/audio-manifest.json` (gebaut von `scripts/audio/build_audio_bank.py`) und jede Datei erst NACH dem
//    Hauptmenü (`arm()`): vorher kein einziger Audio-Download, der Kaltstart bleibt frei. Entschlüsselt wird auf Abruf in `AudioBuffer` über den
//    `AssetStreamingPool` (Bereiche 'audio', 'audio:class:<stil>', 'audio:scene:<szene>', 'music', LRU); `releaseScope` gibt beim Klassen- und
//    Szenenwechsel frei. Ist ein Klang noch nicht entschlüsselt, spielt der Aufrufer seinen prozeduralen Rückfall und der Klang lädt nach.
//  - Oberdeck / Unterdeck: ein sanfter Tiefpass (`BiquadFilterNode`, ~950 Hz) dämpft Außenwind, Kanonen und Kampf, sobald die Spielfigur im
//    Schiffsinneren steht; das Rumpf-Grollen und knarrende Planken treten dann nach vorn (`setInterior`).
//  - Entfernungs-Physik (MMO-Raumklang, auch für `CombatActionBroadcast`): `StereoPannerNode` aus der Richtung zur Kamera, quadratische
//    Entfernungsdämpfung (1 − d/R)² bis zum Rand der Reichweite R (Fußkampf 90 m, Breitseiten und Ultimates 650 m), Luftdämpfung als Tiefpass,
//    der mit dem Abstand sinkt (ferne Schockwellen grollen wie tiefer Donner), auf See dazu die Laufzeit des Schalls (343 m/s).
//  - Sidechain: `sidechain(when, ms)` drückt Musik- und Umgebungs-Bus in 15 ms auf −22 dB (Takt 3 der Ultimates mit 55 ms Totenstille,
//    Manga-Tusche-Frames 200 – 250 ms), danach schlägt der Sub-Bass-Punch ein; `deadSilence` ist die Totenstille der ganzen Mischung.
//  - Organische Variation: ±6 % Tonhöhe (0,94 – 1,06) und Mikro-Pegel (±0,8 dB) auf allen wiederholten Klängen; Varianten nie zweimal hintereinander.
//  - Silent-Mock: ohne Web Audio, ohne Ausgabegerät (Headless-Browser) oder mit `?audio=stumm` läuft die Bank stumm weiter und zählt nur
//    (`stats`) – Prüfungen sehen die Verdrahtung, nichts wirft.

import { assetPool } from '../core/assetStreamingPool';
import voiceData from '../data/voiceLines.json';

export type BusId = 'music' | 'ambience' | 'sfx' | 'voice' | 'ui';
export type RangeProfile = 'foot' | 'naval';
export interface SoundPos { x: number; y?: number; z: number }

/** Reichweite der Entfernungs-Physik (m): Fußkampf 90 m, Breitseiten und Ultimates 650 m */
export const RANGE_M: Readonly<Record<RangeProfile, number>> = Object.freeze({ foot: 90, naval: 650 });

export const BANK = Object.freeze({
  manifest: 'audio/audio-manifest.json',
  /** volle Lautstärke bis zu diesem Abstand (m) */
  nearRef: Object.freeze({ foot: 2.5, naval: 18 }) as Readonly<Record<RangeProfile, number>>,
  /** Luftdämpfung: Grenzfrequenz am Rand der Reichweite (Hz) bzw. ganz nah */
  airMinHz: Object.freeze({ foot: 900, naval: 320 }) as Readonly<Record<RangeProfile, number>>,
  airMaxHz: 18000,
  /** Schallgeschwindigkeit (m/s); Laufzeit erst ab `delayFrom` m und höchstens `delayMax` s (nur Profil 'naval') */
  soundSpeed: 343, delayFrom: 60, delayMax: 1.9,
  /** Unterdeck: Tiefpass auf Außenklang (Hz), offen (Hz), Güte (sanft), Übergangszeit (s), Pegel des Außenklangs drinnen */
  deckHz: 950, openHz: 20000, deckQ: 0.6, deckTau: 0.22, deckOutdoorTrim: 0.72,
  /** Sidechain: Tiefe (dB), Anstieg (ms), Rückkehr (ms); Totenstille am Apex (ms) */
  duckDb: -22, duckAttackMs: 15, duckReleaseMs: 320, apexSilenceMs: 55,
  /** organische Variation */
  pitchMin: 0.94, pitchMax: 1.06, gainVarDb: 0.8,
  /**
   * Stimmen: gleichzeitig insgesamt bzw. je Klang. 4.93B-1-Overhaul (Polyphonie-Schutz): höchstens ZWEI gleiche Einmal-Klänge zugleich – eine
   * dritte Instanz übernimmt die älteste mit einer 35-ms-Ausblendung (Voice-Stealing), damit schnelle Kombo-Serien nie zu Rauschen verschmelzen
   */
  maxVoices: 40, maxPerSound: 2, stealFadeMs: 35,
  /** unter diesem Pegel (linear) wird ein räumlicher Klang gar nicht erst gestartet */
  cull: 0.003,
});

/** Effekte, die nach dem Hauptmenü sofort (in Leerlaufzeit) entschlüsselt werden: die häufigsten Klänge jeder Szene */
export const BANK_PRELOAD: readonly string[] = Object.freeze([
  'ui.click', 'ui.back', 'step.wood', 'step.sand', 'step.stone', 'blade.saber', 'blade.hit', 'blade.parry', 'fist.impact', 'fist.bone',
  'ship.cannon', 'ship.broadside', 'ship.splinter', 'sea.spray', 'amb.gust', 'amb.waves', 'amb.gull',
]);

// ------------------------------------------------------------------------------------------------ Manifest
export interface BankSound {
  bus: BusId; gainDb: number; profile: RangeProfile; loop: boolean; files: string[]; dur: number[];
  desc?: string; variantKey?: string[]; text?: string; speaker?: string;
  /** 4.9.6b: Schleifen-Grenzen (s) – MP3-Schleifen tragen einen Wickelrand, Codec-Vorlauf und -Polster liegen außerhalb */
  loopStart?: number; loopEnd?: number;
}
export interface BankMusic {
  file: string; gainDb: number; title: string; group: string; layer: string; category: string; faction: string | null;
  bpm: number; loopStart: number; loopEnd: number; duration: number; loop: boolean; stage?: string;
}
export interface AudioManifest {
  version: number; sampleRate: number; targetLufs: number; truePeakDb: number; codec: string;
  pipeline: Record<string, unknown>; sounds: Record<string, BankSound>; music: Record<string, BankMusic>;
}

/** Sprachaufnahmen (eine Quelle mit dem Erzeugungs-Skript: src/data/voiceLines.json) */
export interface VoiceLine { id: string; speaker: string; text: string }
export const VOICE_LINES: readonly VoiceLine[] = Object.freeze((voiceData as { lines: VoiceLine[] }).lines.map((l) => Object.freeze({ ...l })));
export const voiceText = (id: string): string => VOICE_LINES.find((l) => l.id === id)?.text ?? '';

// ------------------------------------------------------------------------------------------------ reine Rechnungen (getestet)
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** quadratische Entfernungsdämpfung: 1 bis `nearRef`, danach (1 − (d − ref)/(R − ref))², 0 ab dem Rand der Reichweite R */
export function distanceGain(d: number, profile: RangeProfile, rangeScale = 1): number {
  const R = RANGE_M[profile] * rangeScale, ref = Math.min(BANK.nearRef[profile] * rangeScale, R * 0.5);
  if (!(d > ref)) return 1;
  if (d >= R) return 0;
  const u = (R - d) / (R - ref);
  return u * u;
}

/** Luftdämpfung: Grenzfrequenz des Tiefpasses nach dem Abstand (exponentiell von 18 kHz bis zur Grenze am Rand der Reichweite) */
export function airCutoffHz(d: number, profile: RangeProfile, rangeScale = 1): number {
  const u = clamp01(d / (RANGE_M[profile] * rangeScale));
  return BANK.airMaxHz * Math.pow(BANK.airMinHz[profile] / BANK.airMaxHz, Math.pow(u, 0.7));
}

/** Panorama (−1 links … 1 rechts) aus der Richtung zur Schallquelle, von der Kamera aus gesehen (Blickrichtung fx/fz) */
export function panFor(dx: number, dz: number, fx: number, fz: number): number {
  const dl = Math.hypot(dx, dz);
  if (dl < 0.5) return 0;
  const p = ((dx * -fz + dz * fx) / dl) * 0.85;
  return p < -1 ? -1 : p > 1 ? 1 : p;
}

/** Laufzeit des Schalls über das Meer (s): ab 60 m, höchstens 1,9 s, nur im Profil 'naval' */
export function travelDelay(d: number, profile: RangeProfile): number {
  if (profile !== 'naval' || d <= BANK.delayFrom) return 0;
  return Math.min(BANK.delayMax, d / BANK.soundSpeed);
}

/** Grenzfrequenz des Unterdeck-Tiefpasses für den Innenanteil k (0 = Oberdeck, 1 = ganz drinnen) */
export function deckCutoffHz(k: number): number {
  return BANK.openHz * Math.pow(BANK.deckHz / BANK.openHz, clamp01(k));
}

/** organische Variation: Tonhöhe 0,94 – 1,06 und Mikro-Pegel ±0,8 dB aus zwei Zufallszahlen (0 … 1); schreibt in `out` (keine Speicheranforderung) */
export function organicVariation(r1: number, r2: number, out: { rate: number; gain: number }): { rate: number; gain: number } {
  out.rate = BANK.pitchMin + (BANK.pitchMax - BANK.pitchMin) * clamp01(r1);
  out.gain = dbToGain((clamp01(r2) * 2 - 1) * BANK.gainVarDb);
  return out;
}

/** Variante 0 … n−1, nie zweimal dieselbe hintereinander (r = Zufallszahl 0 … 1) */
export function pickVariant(n: number, last: number, r: number): number {
  if (n <= 1) return 0;
  if (last < 0 || last >= n) return Math.min(n - 1, Math.floor(r * n));
  let i = Math.min(n - 2, Math.floor(r * (n - 1)));
  if (i >= last) i++;
  return i;
}

/**
 * Zeitpunkte der Sidechain-Automation (s): Abfall in `attackMs` auf `depthDb`, Halten für `holdMs`, Rückkehr in `releaseMs`.
 * Rückgabe [t0, tLow, tHoldEnd, tBack] – getrennt rechenbar, damit Prüfungen die 15-ms-Flanke und die Tiefe nachmessen.
 */
export function sidechainTimes(when: number, holdMs: number, attackMs: number = BANK.duckAttackMs, releaseMs: number = BANK.duckReleaseMs): [number, number, number, number] {
  const a = Math.max(0.001, attackMs / 1000), h = Math.max(0, holdMs / 1000), r = Math.max(0.01, releaseMs / 1000);
  return [when, when + a, when + a + h, when + a + h + r];
}

// ------------------------------------------------------------------------------------------------ Abspiel-Optionen
export interface PlayOpts {
  /** Lautstärke (linear, 1 = Mix-Pegel des Klangs) */
  vol?: number;
  /** Weltposition: Entfernung, Richtung, Luftdämpfung, Laufzeit (null/fehlt = ohne Raum, z. B. Oberfläche, eigene Stimme) */
  at?: SoundPos | null;
  /** Reichweiten-Profil (Standard aus dem Manifest) und Faktor der Reichweite (leise Klänge wie Schritte: < 1) */
  profile?: RangeProfile;
  range?: number;
  /** feste Variante bzw. Variante nach Schlüssel (Stimmen: 'm' / 'w') */
  variant?: number;
  variantKey?: string;
  /** organische Variation (Standard: an für Effekte, aus für Stimmen, Oberfläche und Schleifen) */
  organic?: boolean;
  /** zusätzlicher Tonhöhen-Faktor */
  rate?: number;
  /** Startzeit im Klang-Takt (Standard: sofort) */
  when?: number;
  /** im Schiffsinneren (kein Unterdeck-Tiefpass) */
  inside?: boolean;
  /** Ziel-Bus (Standard aus dem Manifest) */
  bus?: BusId;
  /** Panorama ohne Raum (−1 … 1) */
  pan?: number;
  /** Speicher-Bereich beim Nachladen (Standard 'lru') */
  scope?: string;
}

/** laufende Stimme (Schleifen: Pegel nachführen, stoppen) */
export interface BankVoice { id: string; src: AudioBufferSourceNode; gain: GainNode; end: number; stop(at?: number): void; setGain(v: number, tau?: number): void }

/**
 * laufende (oder geplante) Stimme: Beginn und Ende im Klang-Takt, Pegel-Knoten für die Ausblendung beim Voice-Stealing, alle Quellen (Samples:
 * eine, Synthese: mehrere Oszillatoren)
 */
interface LiveVoice { id: string; src: AudioScheduledSourceNode; srcs: AudioScheduledSourceNode[]; amp: GainNode; nodes: AudioNode[]; start: number; end: number; level: number; loop: boolean; fading?: boolean }

export interface BankStats {
  plays: number; played: number; fallback: number; culled: number; stolen: number; loads: number; decoded: number; failed: number;
  /** 4.93B-1: gespielte synthetische Rückfälle (`SYNTH_FALLBACKS`) */
  synth: number;
  /** 4.93B-1-Overhaul: Übernahmen gleicher Klänge mit 35-ms-Ausblendung, höchste Zahl gleicher Klänge zugleich, nachgeholte Klänge (Vorschau) */
  stealFades: number; peakSame: number; deferred: number;
  voices: number; peakVoices: number; ducks: number; silences: number; interiorChanges: number; mode: 'aus' | 'live' | 'stumm';
  lastId: string; byId: Record<string, number>;
}

type BufEntry = AudioBuffer;


// ------------------------------------------------------------------------------------------------ 4.93B-1 synthetische Rückfälle
/**
 * 4.93B-1-Overhaul – Klingen-Klang ohne Rauschen: die Eckwerte der kristallklaren Stahl- und Luftschneiden-Transienten (Samples UND Web-Audio-
 * Rückfälle). Der alte Rückfall war gefiltertes Rauschen mit Frequenzfahrt – in schnellen Kombo-Serien klang das wie ein Staubsauger.
 *  - Klingen-Sing-Impuls: inharmonische FM-Teiltöne 2 450 / 4 200 / 6 900 Hz, 14 ms Anstieg, sauber exponentieller Ausklang
 *  - Peitschen-Luftschneide: Tonhöhen-Fahrt 3 400 → 360 Hz in 85 ms, Hochpass ab 340 Hz, 0 % Rauschen
 *  - trockener Treffer: 85-Hz-Sub-Bass-Punch plus kurzes Stahl-Klirren
 *  - Körper jedes Klangs 65 – 150 ms
 */
export const BLADE_TONE = Object.freeze({
  sing: Object.freeze([2450, 4200, 6900]) as readonly number[],
  singAttackMs: 14,
  /** Modulator-Verhältnis der FM (inharmonisch) und Abfall des FM-Index (s): heller Anschlag, danach reiner Klang */
  fmRatio: 1.414, fmTau: 0.022,
  whipFrom: 3400, whipTo: 360, whipMs: 85, whipHp: 340,
  punchHz: 85,
  clink: Object.freeze([3100, 5200, 7400]) as readonly number[],
  bodyMs: Object.freeze([65, 150]) as readonly number[],
});

/** Baustein eines rauschfreien Klingen-Klangs (nur Oszillatoren) */
export type SynthLayerKind = 'whip' | 'sing' | 'punch' | 'clink';
export interface SynthLayer {
  k: SynthLayerKind;
  /** Beginn (s ab Klangbeginn), Pegel (linear) */
  at: number; gain: number;
  /** whip: Tonhöhe von → bis (Hz) in `dur` s; punch: von → bis (Hz) mit Abklingen `dur`; sing/clink: Ausklingzeit `dur` (s) */
  f0: number; f1: number; dur: number;
  /** sing/clink: Teiltöne (Hz); sing: FM-Index am Anschlag */
  parts?: readonly number[]; fm?: number;
}
/** Rezept einer Web-Audio-Synthese – Rückfall eines Klingen-Klangs, solange sein Sample nicht entschlüsselt ist (Safari ohne Ogg, Headless) */
export interface SynthRecipe { dur: number; gain: number; layers: readonly SynthLayer[] }

const T = BLADE_TONE;
const L = (k: SynthLayerKind, at: number, gain: number, f0: number, f1: number, dur: number, parts?: readonly number[], fm?: number): SynthLayer =>
  Object.freeze({ k, at, gain, f0, f1, dur, parts, fm });
/** Peitschen-Luftschneide (Standard 3 400 → 360 Hz in 85 ms) */
const whip = (at = 0, g = 1, f0: number = T.whipFrom, f1: number = T.whipTo, ms: number = T.whipMs) => L('whip', at, g, f0, f1, ms / 1000);
/** Klingen-Sing-Impuls (Standard 2 450 / 4 200 / 6 900 Hz), Ausklingzeit `tau` s */
const sing = (at = 0, g = 0.7, tau = 0.09, parts: readonly number[] = T.sing, fm = 1.8) => L('sing', at, g, parts[0], parts[parts.length - 1], tau, parts, fm);
/** Sub-Bass-Punch (85 Hz → f1) */
const punch = (at = 0, g = 0.9, f1 = 48, tau = 0.08) => L('punch', at, g, T.punchHz, f1, tau);
/** kurzes Stahl-Klirren */
const clink = (at = 0, g = 0.5, tau = 0.018, parts: readonly number[] = T.clink) => L('clink', at, g, parts[0], parts[parts.length - 1], tau, parts);
const SR = (dur: number, gain: number, ...layers: SynthLayer[]): SynthRecipe => Object.freeze({ dur, gain, layers: Object.freeze(layers) });
const PARRY_RING: readonly number[] = Object.freeze([960, 1354, 2650, 3053, 5184]);
const WOUND_RING: readonly number[] = Object.freeze([610, 897, 1275, 1562, 2068]);
/** Rückfälle aller Säbel-Kennungen (Vertrag: `SABRE_SFX` in data/sabreForms.ts, Rezepte der Samples in scripts/audio/sfx_recipes.py) */
export const SYNTH_FALLBACKS: Readonly<Record<string, SynthRecipe>> = Object.freeze({
  // Stufe 1 – Aufwärts-Enterhieb: Luftschneide, dann der singende Stahl
  sabre_combo_1: SR(0.32, 0.5, whip(0, 1), sing(0.03, 0.62, 0.08)),
  // Stufe 2 – Rippen-Finte: höher und kürzer, Klirren beim Aufprall
  sabre_combo_2: SR(0.3, 0.5, whip(0, 1, 3600, 420, 78), clink(0.05, 0.5), sing(0.05, 0.5, 0.07, [2600, 4450, 7200])),
  // Stufe 3 – Korsaren-Pirouette: zwei Schneiden im Kreis
  sabre_combo_3: SR(0.42, 0.48, whip(0, 0.9, 3200, 340, 95), whip(0.13, 1, 3500, 380, 85), sing(0.17, 0.55, 0.09)),
  // Stufe 4 – Deck-Feger: tiefer, mit Sub-Punch
  sabre_combo_4: SR(0.36, 0.5, whip(0, 1, 2800, 300, 100), punch(0.06, 0.7, 50, 0.07), sing(0.07, 0.4, 0.07, [2200, 3800, 6200])),
  // Stufe 5 – Zwillings-Kreuzschnitt: zwei Schnitte in 100 ms
  sabre_combo_5: SR(0.36, 0.5, whip(0, 1, 3400, 360, 75), sing(0.03, 0.5, 0.06), whip(0.1, 1, 3700, 400, 75), sing(0.13, 0.55, 0.08, [2650, 4500, 7300])),
  // Stufe 6 – Sturm-Ausfallstoß: Schneide, satter 85-Hz-Punch, Klirren, langer Stahl-Gesang
  sabre_combo_6: SR(0.5, 0.58, whip(0, 1), punch(0.085, 1, 45, 0.11), clink(0.085, 0.6), sing(0.09, 0.7, 0.16)),
  // Ziehen: die Klinge gleitet hörbar aufwärts aus der Scheide, dann singt sie
  sabre_draw: SR(0.4, 0.42, whip(0, 0.7, 900, 3200, 110), sing(0.1, 0.65, 0.18)),
  // Klick der Scheide: zwei glasklare Stahl-Klicks und ein kurzer Holz-Anschlag
  sabre_sheath_click: SR(0.2, 0.55, clink(0, 0.9, 0.012), clink(0.018, 0.6, 0.01, [2650, 4300, 6100]), punch(0, 0.35, 300, 0.02)),
  // Parade: Stahl auf Stahl – Klirren, lange inharmonische Resonanz, Sub-Stoß
  sabre_parry_clang: SR(0.9, 0.55, clink(0, 0.9, 0.02), sing(0, 0.8, 0.32, PARRY_RING, 2.6), punch(0, 0.6, 55, 0.06)),
  // Sturmschritt / Finte: lange Schneide mit Doppler-Nachzug
  sabre_dash_whoosh: SR(0.32, 0.5, whip(0, 1, 3400, 360, 140), whip(0.05, 0.6, 2600, 300, 120)),
  // Klingen-Tornado: acht Schneiden, immer schneller und einen Hauch höher
  sabre_tornado_spin: SR(0.95, 0.45, ...[0, 0.13, 0.25, 0.36, 0.46, 0.55, 0.63, 0.7].map((at, i) => whip(at, 0.85, 3000 * (1 + i * 0.03), 340, 60))),
  // die sieben Wunden: sieben Sing-Impulse in 84 ms, Sub-Punch, langer Stahl-Nachklang
  sabre_ult_slash_burst: SR(1.3, 0.62, ...[0, 1, 2, 3, 4, 5, 6].map((i) => sing(i * 0.012, 0.55 - i * 0.03, 0.06, [2450 + i * 90, 4200 + i * 120, 6900])), punch(0, 1, 40, 0.24), sing(0.02, 0.5, 0.55, WOUND_RING, 1.2)),
});

/** Stimmen-Begrenzung (rein, getestet): Startzeiten der gleichen Klänge, die zur Zeit `when` noch klingen – welche weicht (Index, −1 = keine)? */
export function stealIndex(starts: readonly number[], ends: readonly number[], when: number, max: number = BANK.maxPerSound): number {
  let n = 0, oldest = -1;
  for (let i = 0; i < starts.length; i++) {
    if (!(starts[i] <= when + 1e-4 && ends[i] > when)) continue;
    n++;
    if (oldest < 0 || starts[i] < starts[oldest]) oldest = i;
  }
  return n >= max ? oldest : -1;
}

// ------------------------------------------------------------------------------------------------ die Bank
export class AudioSampleBank {
  ctx: AudioContext | null = null;
  /** Silent-Mock: Bank läuft stumm (Headless ohne Audio, kein Web Audio, `?audio=stumm`) – Aufrufe werden nur gezählt */
  silent = false;
  readonly stats: BankStats = {
    plays: 0, played: 0, fallback: 0, culled: 0, stolen: 0, loads: 0, decoded: 0, failed: 0, synth: 0, stealFades: 0, peakSame: 0, deferred: 0,
    voices: 0, peakVoices: 0, ducks: 0, silences: 0, interiorChanges: 0, mode: 'aus', lastId: '', byId: {},
  };
  /**
   * 4.93B-1-Overhaul: Durchstich am Totenstille-Senker vorbei (direkt in den Kompressor) – der einzelne hohe Stahl-/Herzschlag-Ton, der in den
   * 140 ms Totenstille des Ultimates als einziger Klang bleibt
   */
  pierce: GainNode | null = null;
  /** Busse (nach `ensureContext`): Eingänge der Gruppen */
  bus: Record<BusId, GainNode> | null = null;
  /** Effekte im Schiffsinneren (am Unterdeck-Filter vorbei) */
  sfxInside: GainNode | null = null;
  /** Summe aller Busse → Totenstille-Senke → Kompressor → Ausgang */
  master: GainNode | null = null;
  dip: GainNode | null = null;
  /** Sidechain-Gain auf Musik + Umgebung */
  side: GainNode | null = null;
  private comp: DynamicsCompressorNode | null = null;
  private deckAmb: BiquadFilterNode | null = null;
  private deckSfx: BiquadFilterNode | null = null;
  private outdoorAmb: GainNode | null = null;
  private outdoorSfx: GainNode | null = null;
  /** Bett des Schiffsinneren (Rumpf-Grollen, Planken): Pegel = Innenanteil */
  interiorBed: GainNode | null = null;
  manifest: AudioManifest | null = null;
  private manifestP: Promise<AudioManifest | null> | null = null;
  private armed = false;
  private mix = { master: 0.8, music: 0.7, sfx: 0.8, ambient: 0.6, voice: 0.8 };
  muted = false;
  /** Ohren (Spielfigur) und Kamera (Richtung) */
  private ex = 0; private ey = 0; private ez = 0;
  private cx = 0; private cz = 0; private fx = 0; private fz = 1;
  private interiorK = 0;
  private lastVariant: Record<string, number> = {};
  private live: LiveVoice[] = [];
  private failedAt = new Map<string, number>();
  private readonly ov = { rate: 1, gain: 1 };
  /** Stimme der Spielfigur für Kampfrufe ('m' / 'w') */
  heroVoice: 'm' | 'w' = 'm';
  /** Bereich der Klassen-Klänge (beim Klassenwechsel freigegeben) bzw. der Szene */
  private classScope = '';
  private sceneScope = '';
  private unlockHooked = false;

  // ---------------------------------------------------------------------------------- Kontext und Autoplay
  /** AudioContext und Mischpult anlegen (einmal, bei der ersten Nutzeraktion); null = stumm (Silent-Mock) */
  ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (this.silent) return null;
    type Host = { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext; window?: Host };
    const g = globalThis as unknown as Host;
    const w = g.window ?? g;
    const AC = w.AudioContext ?? w.webkitAudioContext ?? g.AudioContext ?? g.webkitAudioContext;
    const forced = typeof location !== 'undefined' && /[?&]audio=(stumm|aus|mock)/.test(location.search);
    if (!AC || forced) { this.goSilent(forced ? 'Klang per ?audio=stumm aus' : 'kein Web Audio'); return null; }
    let c: AudioContext;
    try {
      // 44,1 kHz wie die Dateien: sonst rechnen manche Geräte mit 96 kHz und die entschlüsselten Puffer wären doppelt so groß
      try { c = new AC({ sampleRate: 44100, latencyHint: 'interactive' }); } catch { c = new AC(); }
    } catch (e) { this.goSilent(`AudioContext nicht verfügbar (${(e as Error)?.message ?? e})`); return null; }
    // Headless-Browser ohne Ausgabegerät: Ziel ohne Kanäle → stumm weiterlaufen (der Kontext würde nie hörbar)
    if (!c.destination || c.destination.maxChannelCount === 0) { void c.close().catch(() => {}); this.goSilent('kein Ausgabegerät'); return null; }
    this.ctx = c;
    this.stats.mode = 'live';
    this.buildGraph(c);
    // Vorladen, das vor der ersten Nutzeraktion angefragt wurde (ohne Kontext lässt sich nichts entschlüsseln), jetzt nachholen
    this.flushPending();
    return c;
  }

  private goSilent(why: string) {
    this.silent = true;
    this.stats.mode = 'stumm';
    if (typeof console !== 'undefined') console.info(`Klang: ${why} – die Audio-Bank läuft stumm weiter`);
  }

  private buildGraph(c: AudioContext) {
    const G = () => c.createGain();
    this.master = G();
    this.dip = G();
    this.comp = c.createDynamicsCompressor();
    this.comp.threshold.value = -14; this.comp.ratio.value = 4; this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
    this.master.connect(this.dip); this.dip.connect(this.comp); this.comp.connect(c.destination);
    // Musik + Umgebung laufen durch die Sidechain; Umgebung und Außen-Effekte durch den Unterdeck-Tiefpass
    this.side = G(); this.side.connect(this.master);
    const music = G(), ambience = G(), sfx = G(), voice = G(), ui = G();
    music.connect(this.side);
    const lp = () => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = BANK.openHz; f.Q.value = BANK.deckQ; return f; };
    this.deckAmb = lp(); this.deckSfx = lp();
    this.outdoorAmb = G(); this.outdoorSfx = G();
    ambience.connect(this.deckAmb); this.deckAmb.connect(this.outdoorAmb); this.outdoorAmb.connect(this.side);
    sfx.connect(this.deckSfx); this.deckSfx.connect(this.outdoorSfx); this.outdoorSfx.connect(this.master);
    this.sfxInside = G(); this.sfxInside.connect(this.master);
    this.interiorBed = G(); this.interiorBed.gain.value = 0; this.interiorBed.connect(this.master);
    voice.connect(this.master);
    ui.connect(this.master);
    this.pierce = G(); this.pierce.connect(this.comp);
    this.bus = { music, ambience, sfx, voice, ui };
    this.applyMix();
  }

  get running(): boolean { return !!this.ctx && this.ctx.state === 'running'; }

  /**
   * Autoplay-Freigabe: bei jedem Tippen, Klicken oder Tastendruck den Kontext anlegen bzw. fortsetzen, solange er nicht läuft (Browser
   * verlangen eine Nutzeraktion; nach dem Zurückkehren in den Tab und nach einer Unterbrechung – iOS: 'interrupted' – beim nächsten Tippen erneut).
   * `onGesture` baut beim ersten Mal die Klang-Engine auf ihren Bussen auf.
   */
  attachUnlock(onGesture?: () => void) {
    if (this.unlockHooked || typeof addEventListener !== 'function') return;
    this.unlockHooked = true;
    const go = () => {
      const c = this.ensureContext();
      if (c && c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {});
      onGesture?.();
    };
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, go, { capture: true, passive: true });
  }

  /** Klang anhalten bzw. fortsetzen (versteckter Tab, Fokus) */
  suspend(on: boolean) {
    const c = this.ctx;
    if (!c || c.state === 'closed') return;
    (on ? c.suspend() : c.resume()).catch(() => {});
  }

  // ---------------------------------------------------------------------------------- Mischpult
  /** Regler aus den Einstellungen (0 … 1) und Stumm-Schalter */
  setMix(v: { master: number; music: number; sfx: number; ambient: number; voice: number }, muted = this.muted) {
    this.mix = { ...v };
    this.muted = muted;
    this.applyMix();
  }

  private applyMix() {
    const c = this.ctx, b = this.bus;
    if (!c || !b || !this.master) return;
    const t = c.currentTime, m = this.mix;
    this.master.gain.setTargetAtTime(this.muted ? 0 : m.master, t, 0.03);
    b.music.gain.setTargetAtTime(m.music * 0.85, t, 0.05);
    b.ambience.gain.setTargetAtTime(m.ambient, t, 0.05);
    b.sfx.gain.setTargetAtTime(m.sfx, t, 0.05);
    this.sfxInside!.gain.setTargetAtTime(m.sfx, t, 0.05);
    this.interiorBed!.gain.setTargetAtTime(this.interiorK * m.ambient, t, BANK.deckTau);
    b.voice.gain.setTargetAtTime(m.voice, t, 0.05);
    b.ui.gain.setTargetAtTime(m.sfx, t, 0.05);
    this.pierce?.gain.setTargetAtTime(this.muted ? 0 : m.master * m.sfx, t, 0.03);
  }

  /** Lautstärke eines Busses (0 … 1) für Prüfungen und Anzeigen */
  level(k: keyof AudioSampleBank['mix']): number { return this.mix[k]; }

  // ---------------------------------------------------------------------------------- Hörer
  /** Ohren (Spielfigur: Abstände) und Kamera (Richtung) – je Bild */
  setListener(earX: number, earY: number, earZ: number, camX: number, camZ: number, fwdX: number, fwdZ: number) {
    this.ex = earX; this.ey = earY; this.ez = earZ;
    this.cx = camX; this.cz = camZ;
    const l = Math.hypot(fwdX, fwdZ);
    if (l > 1e-4) { this.fx = fwdX / l; this.fz = fwdZ / l; }
  }

  /** Abstand eines Punkts zu den Ohren (m) */
  distanceTo(at: SoundPos): number { return Math.hypot(at.x - this.ex, (at.y ?? this.ey - 1.2) - this.ey, at.z - this.ez); }

  // ---------------------------------------------------------------------------------- Ober-/Unterdeck
  /** Innenanteil 0 (Oberdeck, draußen) … 1 (Schiffsinneres): Tiefpass ~950 Hz auf Außenklang, Rumpf-Bett nach vorn */
  setInterior(k: number) {
    const v = clamp01(k);
    if (Math.abs(v - this.interiorK) < 0.005) return;
    if ((v > 0.5) !== (this.interiorK > 0.5)) this.stats.interiorChanges++;
    this.interiorK = v;
    const c = this.ctx;
    if (!c || !this.deckAmb) return;
    const t = c.currentTime, f = deckCutoffHz(v);
    this.deckAmb.frequency.setTargetAtTime(f, t, BANK.deckTau);
    this.deckSfx!.frequency.setTargetAtTime(f, t, BANK.deckTau);
    const trim = 1 - (1 - BANK.deckOutdoorTrim) * v;
    this.outdoorAmb!.gain.setTargetAtTime(trim, t, BANK.deckTau);
    this.outdoorSfx!.gain.setTargetAtTime(trim, t, BANK.deckTau);
    this.interiorBed!.gain.setTargetAtTime(v * this.mix.ambient, t, BANK.deckTau);
  }

  get interior(): number { return this.interiorK; }
  /** aktuelle Grenzfrequenz des Unterdeck-Filters (Prüfungen) */
  get deckCutoff(): number { return this.deckAmb ? this.deckAmb.frequency.value : deckCutoffHz(this.interiorK); }

  // ---------------------------------------------------------------------------------- Sidechain und Totenstille
  /** geplante Fenster (Beginn, Ende des Haltens; Klang-Takt) – mehrere Senken eines Ultimates (Apex, Manga-Tusche) überschreiben sich nie */
  private sideWins: [number, number][] = [];
  private dipWins: [number, number][] = [];

  /**
   * Fenster einer Senke auf einem Pegel-Parameter neu planen: ab jetzt alles verwerfen, den aktuellen Wert als Anker setzen, dann je Fenster
   * (überlappende verschmolzen) Abfall in `att` auf `low`, Halten bis zum Ende, Rückkehr in `rel` auf 1. Ohne Anker würde eine Rampe schon ab
   * dem Aufruf laufen statt erst ab dem Fenster.
   */
  private reschedule(g: AudioParam, wins: [number, number][], low: number, att: number, rel: number, now: number) {
    const merged: [number, number][] = [];
    for (const [s0, e0] of wins) {
      const m = merged[merged.length - 1];
      if (m && s0 <= m[1] + rel) m[1] = Math.max(m[1], e0); else merged.push([s0, e0]);
    }
    const v0 = g.value;
    g.cancelScheduledValues(now);
    g.setValueAtTime(v0, now);
    let t = now, v = v0;
    for (const [s0, e0] of merged) {
      const reach = Math.max(t + 0.002, s0 + att), hold = Math.max(e0, reach);
      if (s0 > t + 0.001) {
        // Rest einer Rückkehr zuerst zu Ende führen, bis zum Fenster auf 1 halten
        if (v < 1) g.linearRampToValueAtTime(1, Math.min(s0, t + rel * (1 - v)));
        g.setValueAtTime(1, s0);
      }
      g.linearRampToValueAtTime(low, reach);
      g.setValueAtTime(low, hold);
      g.linearRampToValueAtTime(1, hold + rel);
      t = hold + rel; v = 1;
    }
  }

  /**
   * Sidechain: Musik und Umgebung ab `when` (Klang-Takt) in `attackMs` (15 ms) auf `depthDb` (−22 dB), `holdMs` halten, dann zurück.
   * Mehrere Anforderungen (Apex-Totenstille, Manga-Tusche) bleiben alle erhalten; überlappende verschmelzen.
   */
  sidechain(when: number, holdMs: number, depthDb: number = BANK.duckDb, attackMs: number = BANK.duckAttackMs, releaseMs: number = BANK.duckReleaseMs) {
    this.stats.ducks++;
    const c = this.ctx;
    if (!c || !this.side) return;
    const now = c.currentTime;
    const [t0, , tHold] = sidechainTimes(Math.max(now + 0.001, when), holdMs, attackMs, releaseMs);
    const rel = Math.max(0.01, releaseMs / 1000);
    this.sideWins = this.sideWins.filter(([, e]) => e + rel > now);
    this.sideWins.push([t0, tHold]);
    this.sideWins.sort((a, b) => a[0] - b[0]);
    this.reschedule(this.side.gain, this.sideWins, dbToGain(depthDb), Math.max(0.001, attackMs / 1000), rel, now);
  }

  /** Totenstille der ganzen Mischung: ab `when` für `ms` fast stumm (−30 dB, 4 ms Flanke), danach schlagartig wieder da; Fenster bleiben alle erhalten */
  deadSilence(when: number, ms: number) {
    this.stats.silences++;
    const c = this.ctx;
    if (!c || !this.dip) return;
    const now = c.currentTime;
    const t = Math.max(now + 0.006, when), d = Math.max(0.01, ms / 1000);
    this.dipWins = this.dipWins.filter(([, e]) => e + 0.01 > now);
    this.dipWins.push([t - 0.004, t + d - 0.002]);
    this.dipWins.sort((a, b) => a[0] - b[0]);
    this.reschedule(this.dip.gain, this.dipWins, 0.0316, 0.004, 0.005, now);
  }

  /** Sidechain und Totenstille sofort aufheben (Szenenwechsel, abgebrochenes Ultimate) */
  clearDucks() {
    const c = this.ctx;
    this.sideWins = [];
    this.dipWins = [];
    if (!c) return;
    for (const n of [this.side, this.dip]) { if (!n) continue; n.gain.cancelScheduledValues(c.currentTime); n.gain.setValueAtTime(1, c.currentTime); }
  }

  // ---------------------------------------------------------------------------------- Laden (erst nach dem Hauptmenü)
  /** Das Hauptmenü steht: ab jetzt dürfen Klangdateien geladen werden. Holt das Manifest in Leerlaufzeit. */
  arm() {
    if (this.armed) return;
    this.armed = true;
    this.flushPending();
    const idle = (globalThis as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
    const go = () => { void this.ensureManifest(); };
    if (idle) idle(go, { timeout: 1500 }); else setTimeout(go, 200);
  }

  get isArmed(): boolean { return this.armed; }

  private url(file: string): string {
    const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
    return `${base}audio/${file}`;
  }

  /** Manifest laden (nur nach `arm()`; vorher null ohne Netzzugriff) */
  ensureManifest(): Promise<AudioManifest | null> {
    if (this.manifest) return Promise.resolve(this.manifest);
    if (!this.armed || typeof fetch !== 'function') return Promise.resolve(null);
    if (!this.manifestP) {
      this.manifestP = fetch(this.url('audio-manifest.json'))
        .then((r) => (r.ok ? r.json() as Promise<AudioManifest> : null))
        // 4.9.6b: Ergänzungs-Manifest der eigenen Aufnahmen (public/audio/496b/manifest.json, MP3) dazunehmen – fehlt es, bleibt alles wie bisher
        .then((m) => (m && m.sounds ? fetch(this.url('496b/manifest.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((x: { sounds?: Record<string, BankSound> } | null) => {
          if (x?.sounds) for (const [k, v] of Object.entries(x.sounds)) if (!m.sounds[k]) m.sounds[k] = v;
          return m;
        }) : null))
        .then((m) => { this.manifest = m && m.sounds ? m : null; return this.manifest; })
        .catch(() => { this.manifestP = null; return null; });
    }
    return this.manifestP;
  }

  /** Manifest direkt setzen (Prüfungen, Tests) */
  useManifest(m: AudioManifest) { this.manifest = m; this.armed = true; }

  has(id: string): boolean { return !!this.manifest?.sounds[id]; }

  private key(file: string) { return `audio:${file}`; }

  /** Datei laden und entschlüsseln (über den AssetStreamingPool; gleichzeitige Anfragen teilen sich ein Laden) */
  loadFile(file: string, scope = 'lru'): Promise<AudioBuffer | null> {
    const c = this.ctx;
    if (!c || !this.armed || this.silent) return Promise.resolve(null);
    const k = this.key(file);
    const failed = this.failedAt.get(k);
    if (failed !== undefined && performance.now() - failed < 30000) return Promise.resolve(null);
    return assetPool.get<BufEntry>(k, async () => {
      this.stats.loads++;
      const r = await fetch(this.url(file));
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      const ab = await r.arrayBuffer();
      const buf = await new Promise<AudioBuffer>((ok, bad) => { c.decodeAudioData(ab, ok, bad); });
      this.stats.decoded++;
      return buf;
    }, { scope, bytes: (b) => b.length * b.numberOfChannels * 4 }).catch(() => { this.stats.failed++; this.failedAt.set(k, performance.now()); return null; });
  }

  /** entschlüsselter Puffer einer Datei (null = noch nicht da) */
  peekFile(file: string): AudioBuffer | null { return assetPool.peek<BufEntry>(this.key(file)); }

  /** alle Varianten eines Klangs laden */
  load(id: string, scope = 'lru'): Promise<boolean> {
    return this.ensureManifest().then((m) => {
      const s = m?.sounds[id];
      if (!s) return false;
      return Promise.all(s.files.map((f) => this.loadFile(f, scope))).then((all) => all.every((b) => !!b));
    });
  }

  /**
   * mehrere Klänge in Leerlaufzeit vorladen (nacheinander, damit das Entschlüsseln das Bild nicht stört); vor der ersten Nutzeraktion vorgemerkt.
   * Standard-Bereich 'lru': unter Speicherdruck darf der Pool sie verdrängen (sie laden beim nächsten Abspielen nach).
   */
  prefetch(ids: readonly string[], scope = 'lru'): Promise<void> {
    if (!this.armed || this.silent) return Promise.resolve();
    if (!this.ctx) { this.pending.push({ ids, scope }); return this.ensureManifest().then(() => undefined); }
    let p: Promise<unknown> = this.ensureManifest();
    for (const id of ids) p = p.then(() => this.load(id, scope));
    return p.then(() => undefined);
  }

  private pending: { ids: readonly string[]; scope: string; now?: boolean }[] = [];
  private flushPending() {
    if (!this.armed || !this.pending.length) return;
    const list = this.pending;
    this.pending = [];
    for (const x of list) void (x.now ? this.prefetchNow(x.ids, x.scope) : this.prefetch(x.ids, x.scope));
  }

  /**
   * 4.93B-1-Overhaul (Klassenvorschau-Synchro): Klänge SOFORT und parallel laden (bis zu 6 zugleich) statt nacheinander in Leerlaufzeit – die
   * Vorschau spielt Stimmen und Klingen-Klänge vom ersten Knopfdruck an. Vor der ersten Nutzeraktion vorgemerkt.
   */
  prefetchNow(ids: readonly string[], scope = 'lru'): Promise<void> {
    if (!this.armed || this.silent) return Promise.resolve();
    if (!this.ctx) { this.pending.push({ ids, scope, now: true }); return this.ensureManifest().then(() => undefined); }
    return this.ensureManifest().then(() => {
      let i = 0;
      const lane = (): Promise<void> => (i < ids.length ? this.load(ids[i++], scope).then(lane, lane) : Promise.resolve());
      return Promise.all([lane(), lane(), lane(), lane(), lane(), lane()]).then(() => undefined);
    });
  }

  /** Sind alle Varianten eines Klangs entschlüsselt? */
  ready(id: string): boolean {
    const s = this.manifest?.sounds[id];
    return !!s && s.files.every((f) => !!this.peekFile(f));
  }

  /**
   * Klang spielen, sobald er entschlüsselt ist (Stimmen, Vorschau): ist er schon da, sofort; sonst lädt er und erklingt nachgeholt, wenn das
   * höchstens `maxWaitMs` dauert (ein später Ruf ist besser als keiner – aber nie Sekunden zu spät). Rückgabe: true = gespielt oder geplant.
   */
  playWhenReady(id: string, o: PlayOpts = {}, maxWaitMs = 650): boolean {
    this.stats.plays++;
    this.stats.lastId = id;
    this.stats.byId[id] = (this.stats.byId[id] ?? 0) + 1;
    if (this.silent) return true;
    if (this.start(id, o)) return true;
    if (this.handled || !this.ctx) return this.handled;
    const c = this.ctx, asked = c.currentTime, copy: PlayOpts = { ...o, at: o.at ? { x: o.at.x, y: o.at.y, z: o.at.z } : o.at };
    void this.load(id, o.scope ?? 'lru').then((ok) => {
      const late = c.currentTime - asked;
      if (!ok || late * 1000 > maxWaitMs) return;
      if (copy.when !== undefined) copy.when = Math.max(c.currentTime, copy.when);
      if (this.start(id, copy)) this.stats.deferred++;
    });
    return true;
  }

  /** Bereich freigeben (Klassen-/Szenenwechsel): Puffer, die keinem anderen Bereich gehören, fallen sofort aus dem Speicher */
  releaseScope(scope: string): number { return assetPool.leaveScope(scope); }

  /** Klassenwechsel: Klänge der alten Klasse freigeben, die der neuen vorladen */
  enterClass(classId: string, ids: readonly string[]) {
    const s = `audio:class:${classId}`;
    if (s === this.classScope) return;
    if (this.classScope) this.releaseScope(this.classScope);
    this.classScope = s;
    void this.prefetch(ids, s);
  }

  /** Szenenwechsel (Prolog, Raid, Kino): Klänge der alten Szene freigeben */
  enterScene(scene: string, ids: readonly string[] = []) {
    const s = scene ? `audio:scene:${scene}` : '';
    if (s === this.sceneScope) return;
    if (this.sceneScope) this.releaseScope(this.sceneScope);
    this.sceneScope = s;
    if (s && ids.length) void this.prefetch(ids, s);
  }

  /** Bytes der entschlüsselten Klänge (Speicheranzeige, Leck-Prüfung) */
  get decodedBytes(): number {
    let b = 0;
    for (const [k, v] of Object.entries(assetPool.bytesByScope())) if (k === 'audio' || k === 'music' || k.startsWith('audio:') || k === 'lru') b += v;
    return b;
  }

  // ---------------------------------------------------------------------------------- Musik (MusicDirector)
  /** Eintrag eines Musikstücks im Manifest (Pegel, Schleife) */
  musicInfo(trackId: string): BankMusic | null { return this.manifest?.music[trackId] ?? null; }
  /** Mix-Pegel eines Musikstücks (linear; Orchester-Stems bekommen ihren alten Pegel zurück, Themen sitzen bei −20 LUFS) */
  musicGain(trackId: string): number { const m = this.manifest?.music[trackId]; return m ? dbToGain(m.gainDb) : 1; }
  /** Musikdatei laden (Bereich 'music'); der MusicDirector verdrängt Stücke selbst über `releaseMusic` */
  loadMusic(file: string): Promise<AudioBuffer | null> { return this.ensureManifest().then(() => this.loadFile(file, 'music')); }
  releaseMusic(file: string) { assetPool.evict(this.key(file)); }

  // ---------------------------------------------------------------------------------- Abspielen
  /** Ziel eines Klangs: drinnen (Schiffsinneres) laufen Effekte am Unterdeck-Filter vorbei, Umgebung ins Innen-Bett (Pegel = Innenanteil) */
  private busIn(id: BusId, inside: boolean): AudioNode {
    if (inside && id === 'sfx' && this.sfxInside) return this.sfxInside;
    if (inside && id === 'ambience' && this.interiorBed) return this.interiorBed;
    return this.bus![id];
  }

  /**
   * Klang abspielen. Rückgabe: true = erledigt (gespielt oder bewusst weggelassen: zu weit, zu viele Stimmen), false = noch nicht da – der Aufrufer
   * spielt seinen prozeduralen Rückfall (der Klang lädt im Hintergrund nach).
   */
  play(id: string, o?: PlayOpts): boolean {
    return this.startCounted(id, o) !== null || this.silent || this.handled;
  }

  /**
   * 4.93B-1-Overhaul: wie `start` (Rückgabe = laufende Stimme mit Stopp: Rufe, Musik-Untermalung), zählt aber wie `play` – eine Stelle für
   * die Zähler (`stats.plays`, `byId`), die Prüfungen und Tests lesen
   */
  startCounted(id: string, o: PlayOpts = {}): BankVoice | null {
    this.stats.plays++;
    this.stats.lastId = id;
    this.stats.byId[id] = (this.stats.byId[id] ?? 0) + 1;
    return this.silent ? null : this.start(id, o);
  }

  /** zuletzt bewusst weggelassen (zu weit/zu viele Stimmen) statt „noch nicht geladen“ */
  private handled = false;

  /** wie `play`, gibt aber die laufende Stimme zurück (Schleifen, Stimmen mit Stopp) */
  start(id: string, o: PlayOpts = {}): BankVoice | null {
    this.handled = false;
    const c = this.ctx;
    const snd = this.manifest?.sounds[id];
    if (!c || !this.bus || !snd || c.state === 'closed') return null;
    const n = snd.files.length;
    let v = o.variant ?? -1;
    if (o.variantKey && snd.variantKey) v = Math.max(0, snd.variantKey.indexOf(o.variantKey));
    if (v < 0) v = pickVariant(n, this.lastVariant[id] ?? -1, Math.random());
    const buf = this.peekFile(snd.files[v]);
    if (!buf) {
      // noch nicht entschlüsselt: im Hintergrund laden, jetzt der Rückfall des Aufrufers
      void this.load(id, o.scope ?? 'lru');
      this.stats.fallback++;
      return null;
    }
    this.lastVariant[id] = v;
    const profile = o.profile ?? snd.profile ?? 'foot';
    let level = dbToGain(snd.gainDb) * (o.vol ?? 1);
    let pan = o.pan ?? 0, cutoff = 0, delay = 0;
    if (o.at) {
      const d = this.distanceTo(o.at);
      const g = distanceGain(d, profile, o.range ?? 1);
      level *= g;
      if (level < BANK.cull) { this.stats.culled++; this.handled = true; return null; }
      pan = panFor(o.at.x - this.cx, o.at.z - this.cz, this.fx, this.fz);
      if (d > BANK.nearRef[profile] * 2) cutoff = airCutoffHz(d, profile, o.range ?? 1);
      delay = travelDelay(d, profile);
    }
    const organic = o.organic ?? (snd.bus === 'sfx' && !snd.loop);
    let rate = o.rate ?? 1;
    if (organic) { organicVariation(Math.random(), Math.random(), this.ov); rate *= this.ov.rate; level *= this.ov.gain; }
    // Stimmen begrenzen (4.93B-1-Overhaul): je Einmal-Klang höchstens ZWEI zugleich – die älteste weicht zum Startzeitpunkt der neuen mit einer
    // 35-ms-Ausblendung (auch für geplante Klänge: es zählt, was zu diesem Zeitpunkt klingt); insgesamt `maxVoices`
    const t = c.currentTime;
    this.reap(t);
    const when = Math.max(t, o.when ?? t);
    if (!snd.loop) this.admit(id, when);
    if (this.live.length >= BANK.maxVoices) this.steal(null, when);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = o.bus === 'music' ? false : snd.loop;
    const loopAt = src.loop && snd.loopEnd ? (snd.loopStart ?? 0) : 0;
    if (src.loop && snd.loopEnd) { src.loopStart = loopAt; src.loopEnd = Math.min(buf.duration, snd.loopEnd); }
    if (rate !== 1) src.playbackRate.value = rate;
    const gain = c.createGain();
    gain.gain.value = level;
    src.connect(gain);
    const nodes: AudioNode[] = [src, gain];
    let tail: AudioNode = gain;
    if (cutoff > 0 && cutoff < 17000) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; lp.Q.value = 0.5;
      tail.connect(lp); tail = lp; nodes.push(lp);
    }
    if (pan !== 0) {
      const p = c.createStereoPanner(); p.pan.value = pan;
      tail.connect(p); tail = p; nodes.push(p);
    }
    if (delay > 0.001) {
      const dl = c.createDelay(BANK.delayMax + 0.1); dl.delayTime.value = delay;
      tail.connect(dl); tail = dl; nodes.push(dl);
    }
    tail.connect(this.busIn(o.bus ?? snd.bus, !!o.inside));
    src.start(when, loopAt);
    const end = snd.loop ? Infinity : when + delay + buf.duration / rate + 0.05;
    const lv: LiveVoice = { id, src, srcs: [src], amp: gain, nodes, start: when + delay, end, level, loop: snd.loop };
    this.live.push(lv);
    src.onended = () => this.drop(lv);
    this.stats.played++;
    this.stats.voices = this.live.length;
    if (this.live.length > this.stats.peakVoices) this.stats.peakVoices = this.live.length;
    const self = this;
    return {
      id, src, gain, end,
      stop(at?: number) { try { src.stop(at ?? c.currentTime); } catch { /* schon gestoppt */ } if (at === undefined) self.drop(lv); },
      setGain(val: number, tau = 0.3) { gain.gain.setTargetAtTime(Math.max(0, val) * dbToGain(snd.gainDb), c.currentTime, tau); },
    };
  }

  private drop(lv: LiveVoice) {
    const i = this.live.indexOf(lv);
    if (i < 0) return;
    this.live.splice(i, 1);
    for (const n of lv.nodes) { try { n.disconnect(); } catch { /* weg */ } }
    this.stats.voices = this.live.length;
  }

  /** abgelaufene Stimmen abbauen (falls `onended` ausblieb, z. B. im angehaltenen Kontext) */
  private reap(t: number) {
    for (let i = this.live.length - 1; i >= 0; i--) if (this.live[i].end + 0.5 < t) this.drop(this.live[i]);
  }

  /** Arbeitsfelder der Stimmen-Begrenzung (keine Speicheranforderung je Aufruf) */
  private readonly sameIdx: number[] = [];
  private readonly sameS: number[] = [];
  private readonly sameE: number[] = [];

  /**
   * Polyphonie-Schutz: klingen zur Zeit `when` schon `maxPerSound` (2) gleiche Einmal-Klänge, weicht der älteste – er blendet ab `when` in
   * 35 ms aus (kein Knacken, kein Rauschteppich aus übereinander liegenden Hieben).
   */
  private admit(id: string, when: number) {
    const ix = this.sameIdx, s = this.sameS, e = this.sameE;
    ix.length = 0; s.length = 0; e.length = 0;
    for (let i = 0; i < this.live.length; i++) {
      const lv = this.live[i];
      // eine schon ausblendende (gestohlene) Stimme zählt nicht mehr – sonst bliebe die zweitälteste stehen und es klängen drei
      if (lv.id !== id || lv.loop || lv.fading) continue;
      ix.push(i); s.push(lv.start); e.push(lv.end);
    }
    let sounding = 0;
    for (let i = 0; i < s.length; i++) if (s[i] <= when + 1e-4 && e[i] > when) sounding++;
    if (sounding + 1 > this.stats.peakSame) this.stats.peakSame = Math.min(BANK.maxPerSound, sounding + 1);
    const k = stealIndex(s, e, when);
    if (k >= 0) this.fadeOut(this.live[ix[k]], when);
  }

  /** Stimme ab `at` in 35 ms ausblenden und dann stoppen (Voice-Stealing) */
  private fadeOut(lv: LiveVoice, at: number) {
    const c = this.ctx;
    if (!c) return;
    const t = Math.max(c.currentTime, at), f = BANK.stealFadeMs / 1000;
    try {
      lv.amp.gain.cancelScheduledValues(t);
      lv.amp.gain.setValueAtTime(lv.level, t);
      lv.amp.gain.linearRampToValueAtTime(0, t + f);
    } catch { /* Knoten schon getrennt */ }
    for (const s of lv.srcs) { try { s.stop(t + f + 0.002); } catch { /* weg */ } }
    lv.end = t + f;
    lv.fading = true;
    this.stats.stolen++;
    this.stats.stealFades++;
  }

  /** die älteste Einmal-Stimme (eines Klangs bzw. irgendeine) mit 35-ms-Ausblendung beenden */
  private steal(id: string | null, at = this.ctx?.currentTime ?? 0) {
    for (const lv of this.live) {
      if (lv.loop || lv.fading || (id && lv.id !== id) || lv.end <= at) continue;
      this.fadeOut(lv, at);
      return;
    }
  }

  /** alle Einmal-Klänge sofort beenden (Szenenwechsel); Schleifen laufen weiter */
  stopOneShots() { for (const lv of [...this.live]) if (!lv.loop) { for (const s of lv.srcs) { try { s.stop(); } catch { /* weg */ } } this.drop(lv); } }

  /** gleiche Einmal-Klänge, die zur Zeit `at` klingen (Prüfungen) */
  sounding(id: string, at = this.ctx?.currentTime ?? 0): number {
    let n = 0;
    for (const lv of this.live) if (lv.id === id && !lv.loop && !lv.fading && lv.start <= at + 1e-4 && lv.end > at) n++;
    return n;
  }

  /** laufende Stimmen (Prüfungen) */
  get liveVoices(): number { return this.live.length; }

  // ---------------------------------------------------------------------------------- 4.93B-1 Synthese-Rückfall (rauschfrei)
  /**
   * Klang mit synthetischem Rückfall: zuerst das Sample der Bank; ist es noch nicht entschlüsselt (oder spielt der Browser kein Ogg), die
   * Web-Audio-Synthese seines Rezepts (`SYNTH_FALLBACKS`) mit derselben Raumklang-Physik. Rückgabe: true = erklungen bzw. bewusst weggelassen.
   */
  playOrSynth(id: string, o?: PlayOpts): boolean {
    if (this.play(id, o)) return true;
    return this.synth(id, o);
  }

  /**
   * Nur die Synthese eines Rezepts (Prüfungen, Safari). 4.93B-1-Overhaul: ausschließlich Oszillatoren – Peitschen-Luftschneide (Tonhöhen-Fahrt
   * durch einen Hochpass), FM-Klingen-Sing-Impuls, 85-Hz-Sub-Punch und Stahl-Klirren; kein Rauschpuffer, keine Schleife. Alle Knoten je Aufruf
   * (nie je Bild), nach dem Ausklingen getrennt; dieselbe Stimmen-Begrenzung wie die Samples (höchstens zwei gleiche, 35-ms-Übernahme).
   */
  synth(id: string, o: PlayOpts = {}): boolean {
    const r = SYNTH_FALLBACKS[id];
    if (!r) return false;
    this.stats.synth++;
    if (this.silent) return true;
    const c = this.ctx;
    if (!c || !this.bus || c.state === 'closed') return false;
    let level = r.gain * (o.vol ?? 1), pan = o.pan ?? 0, cutoff = 0, delay = 0;
    const profile = o.profile ?? 'foot';
    if (o.at) {
      const d = this.distanceTo(o.at);
      level *= distanceGain(d, profile, o.range ?? 1);
      if (level < BANK.cull) { this.stats.culled++; return true; }
      pan = panFor(o.at.x - this.cx, o.at.z - this.cz, this.fx, this.fz);
      if (d > BANK.nearRef[profile] * 2) cutoff = airCutoffHz(d, profile, o.range ?? 1);
      delay = travelDelay(d, profile);
    }
    const now = c.currentTime;
    this.reap(now);
    const t = Math.max(now, o.when ?? now) + delay, rate = o.rate ?? 1, dur = r.dur / Math.max(0.3, rate);
    this.admit(id, t);
    if (this.live.length >= BANK.maxVoices) this.steal(null, t);
    const out = c.createGain(); out.gain.value = 0;
    const nodes: AudioNode[] = [out];
    let tail: AudioNode = out;
    if (cutoff > 0 && cutoff < 17000) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; tail.connect(lp); tail = lp; nodes.push(lp); }
    if (pan !== 0) { const p = c.createStereoPanner(); p.pan.value = pan; tail.connect(p); tail = p; nodes.push(p); }
    tail.connect(this.busIn(o.bus ?? 'sfx', !!o.inside));
    const srcs: AudioScheduledSourceNode[] = [];
    let lastSrc: AudioScheduledSourceNode | null = null, lastStop = 0;
    const osc = (type: OscillatorType, f: number): OscillatorNode => { const n = c.createOscillator(); n.type = type; n.frequency.value = f; srcs.push(n); nodes.push(n); return n; };
    const run = (n: AudioScheduledSourceNode, from: number, to: number) => { n.start(from); n.stop(to); if (to > lastStop) { lastStop = to; lastSrc = n; } };
    const amp = (): GainNode => { const g = c.createGain(); g.gain.value = 0; nodes.push(g); return g; };
    for (const ly of r.layers) {
      const t0 = t + ly.at / Math.max(0.3, rate), g = ly.gain;
      switch (ly.k) {
        case 'whip': {
          // Peitschen-Luftschneide: Dreieck mit exponentieller Tonhöhen-Fahrt, 2 ms Anschlag, Ausklang bis zum Ende der Fahrt, Hochpass 340 Hz
          const len = ly.dur / Math.max(0.3, rate);
          const o1 = osc('triangle', ly.f0 * rate), o2 = osc('sine', ly.f0 * rate * 2), e = amp(), e2 = amp();
          const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = BLADE_TONE.whipHp; hp.Q.value = 0.7; nodes.push(hp);
          for (const o of [o1, o2]) { const m = o === o1 ? 1 : 2; o.frequency.setValueAtTime(ly.f0 * rate * m, t0); o.frequency.exponentialRampToValueAtTime(Math.max(40, ly.f1 * rate * m), t0 + len); }
          e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g, t0 + 0.002); e.gain.setTargetAtTime(0, t0 + len * 0.45, len * 0.22);
          e2.gain.setValueAtTime(0, t0); e2.gain.linearRampToValueAtTime(g * 0.28, t0 + 0.002); e2.gain.setTargetAtTime(0, t0 + len * 0.2, len * 0.15);
          o1.connect(e); o2.connect(e2); e.connect(hp); e2.connect(hp); hp.connect(out);
          run(o1, t0, t0 + len * 1.6 + 0.02); run(o2, t0, t0 + len * 1.6 + 0.02);
          break;
        }
        case 'sing': {
          // Klingen-Sing-Impuls: inharmonische FM-Teiltöne, 14 ms Anstieg, heller Anschlag (FM-Index fällt in 22 ms), sauber exponentieller Ausklang
          const parts = ly.parts ?? BLADE_TONE.sing, att = BLADE_TONE.singAttackMs / 1000;
          for (let i = 0; i < parts.length; i++) {
            const f = parts[i] * rate, tau = ly.dur * (1 - i * 0.22);
            const car = osc('sine', f), mod = osc('sine', f * BLADE_TONE.fmRatio), dev = amp(), e = amp();
            dev.gain.setValueAtTime(f * (ly.fm ?? 1.8), t0); dev.gain.setTargetAtTime(0, t0 + 0.002, BLADE_TONE.fmTau);
            mod.connect(dev); dev.connect(car.frequency);
            const gi = g / (1 + i * 0.7);
            e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(gi, t0 + att); e.gain.setTargetAtTime(0, t0 + att, Math.max(0.004, tau));
            car.connect(e); e.connect(out);
            const stop = t0 + att + tau * 7 + 0.02;
            run(car, t0, stop); run(mod, t0, stop);
          }
          break;
        }
        case 'punch': {
          // trockener Treffer: Sinus 85 Hz → f1, 2 ms Anschlag
          const o1 = osc('sine', ly.f0 * rate), e = amp(), len = ly.dur;
          o1.frequency.setValueAtTime(ly.f0 * rate, t0); o1.frequency.exponentialRampToValueAtTime(Math.max(25, ly.f1 * rate), t0 + len);
          e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g, t0 + 0.002); e.gain.setTargetAtTime(0, t0 + 0.004, len * 0.5);
          o1.connect(e); e.connect(out); run(o1, t0, t0 + len * 3.5 + 0.02);
          break;
        }
        case 'clink': {
          // kurzes Stahl-Klirren: hohe Teiltöne, 1 ms Anschlag, rasch verklungen
          const parts = ly.parts ?? BLADE_TONE.clink;
          for (let i = 0; i < parts.length; i++) {
            const o1 = osc('sine', parts[i] * rate), e = amp(), tau = ly.dur * (1 - i * 0.2);
            e.gain.setValueAtTime(0, t0); e.gain.linearRampToValueAtTime(g / (1 + i * 0.5), t0 + 0.001); e.gain.setTargetAtTime(0, t0 + 0.0015, Math.max(0.003, tau));
            o1.connect(e); e.connect(out); run(o1, t0, t0 + tau * 7 + 0.02);
          }
          break;
        }
        default: break;
      }
    }
    out.gain.setValueAtTime(level, t);
    if (!srcs.length) return false;
    const end = t + dur + 0.05;
    const lv: LiveVoice = { id, src: srcs[0], srcs, amp: out, nodes, start: t, end, level, loop: false };
    this.live.push(lv);
    // abbauen, sobald der am längsten klingende Oszillator endet
    (lastSrc ?? srcs[srcs.length - 1]).onended = () => this.drop(lv);
    this.stats.voices = this.live.length;
    if (this.live.length > this.stats.peakVoices) this.stats.peakVoices = this.live.length;
    return true;
  }

  /**
   * 4.93B-1-Overhaul: der einzelne hohe Stahl-Ton (mit leisem Herzschlag darunter) in der 140-ms-Totenstille des Ultimates – am Senker vorbei
   * (`pierce`), damit er als einziger Klang hörbar bleibt. Nur Oszillatoren.
   */
  pierceTone(when: number, vol = 1): boolean {
    this.stats.byId['pierce.steel'] = (this.stats.byId['pierce.steel'] ?? 0) + 1;
    const c = this.ctx;
    if (this.silent || !c || !this.pierce) return this.silent;
    const t = Math.max(c.currentTime, when);
    const out = c.createGain(); out.gain.value = 0.32 * vol; out.connect(this.pierce);
    const nodes: AudioNode[] = [out];
    const tone = (f: number, g: number, tau: number, at: number) => {
      const o = c.createOscillator(), e = c.createGain(); o.type = 'sine'; o.frequency.value = f;
      e.gain.setValueAtTime(0, t + at); e.gain.linearRampToValueAtTime(g, t + at + 0.004); e.gain.setTargetAtTime(0, t + at + 0.006, tau);
      o.connect(e); e.connect(out); o.start(t + at); o.stop(t + at + tau * 7 + 0.02); nodes.push(o, e);
    };
    tone(4200, 0.55, 0.11, 0); tone(6900, 0.22, 0.06, 0); tone(2450, 0.3, 0.14, 0);
    // Herzschlag: tiefer, weicher Doppelschlag
    const hb = c.createOscillator(), he = c.createGain(); hb.type = 'sine';
    hb.frequency.setValueAtTime(62, t); hb.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    he.gain.setValueAtTime(0, t); he.gain.linearRampToValueAtTime(0.5, t + 0.008); he.gain.setTargetAtTime(0, t + 0.01, 0.035);
    hb.connect(he); he.connect(out); hb.start(t); hb.stop(t + 0.3); nodes.push(hb, he);
    setTimeout(() => { for (const n of nodes) { try { n.disconnect(); } catch { /* weg */ } } }, Math.max(50, (t - c.currentTime + 1.2) * 1000));
    return true;
  }
}

/** die eine Audio-Bank des Spiels */
export const bank = new AudioSampleBank();
