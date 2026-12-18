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
  /** organische Variation: Tonhöhe ±6 %, Pegel ±0,5 dB (≈ ±6 %) */
  pitchMin: 0.94, pitchMax: 1.06, gainVarDb: 0.5,
  /**
   * Stimmen: gleichzeitig insgesamt bzw. je Klang. 4.93B-1-Overhaul (Polyphonie-Schutz): höchstens ZWEI gleiche Einmal-Klänge zugleich – eine
   * dritte Instanz übernimmt die älteste mit einer 35-ms-Ausblendung (Voice-Stealing), damit schnelle Kombo-Serien nie zu Rauschen verschmelzen
   */
  maxVoices: 40, maxPerSound: 2, stealFadeMs: 35,
  /** 4.9.8a: höchstens 20 räumliche Quellen (PannerNode) zugleich – Vorrang über `PlayOpts.prio`, sonst weicht die älteste leisere */
  max3d: 20,
  /** unter diesem Pegel (linear) wird ein räumlicher Klang gar nicht erst gestartet */
  cull: 0.003,
  /** 4.9.8a Innenräume (Taverne, Kathedrale): Außenklang auf 800 Hz und −14 dB, Übergang ≈ 0,4 s (τ 0,13 s) */
  roomHz: 800, roomTrim: 0.2, roomTau: 0.13,
  /** 4.9.8a Pause/Tab: Welt-Schleifen und Raumklang klickfrei aus (τ) bzw. wieder an; Tab-Wechsel: Gesamtpegel in 60 ms aus, dann anhalten */
  pauseTau: 0.08, resumeTau: 0.15, hideMs: 60,
  /**
   * 4.9.8a-Fix: Summen-Begrenzer statt Kompressor (vorher −14 dB, 4 : 1 – er drückte Kanonen und Donner auf den Pegel der Flächen). Die
   * Staffelung steckt in den Dateien (Flächen ≈ −23, Oberfläche ≈ −20, Welt ≈ −17, Nahkampf ≈ −13, Kanone/Blitz/Donner ≈ −9 LUFS); der Begrenzer
   * fängt nur noch Übersteuerung ab: Schwelle −2 dBFS, hart, 20 : 1, schneller Anstieg
   */
  limiter: Object.freeze({ threshold: -2, knee: 0, ratio: 20, attack: 0.001, release: 0.12 }),
  /**
   * 4.9.8a-Polish Bass-Punch der schweren Kampfklänge (`PUNCH_SOUNDS`): Tiefen-Kuhschwanz `shelfHz`/`shelfDb` auf dem trockenen Weg, dazu
   * parallel das Band `bandHz` (55 – 110 Hz) weich gesättigt (tanh, `drive`) mit Anteil `wet` – die Obertöne tragen den Wumms auch auf
   * kleinen Lautsprechern. `trimDb` hält die Spitzen unter dem Begrenzer (gemessen im OfflineAudioContext)
   */
  punch: Object.freeze({ shelfHz: 90, shelfDb: 3.5, bandHz: Object.freeze([55, 110]) as readonly [number, number], drive: 2.4, wet: 0.3, trimDb: -1.5 }),
});

/**
 * 4.9.8a-Polish: Klänge mit Bass-Punch (nach `resolveSound`): Kanonen, schwere Treffer, Großschwert, Kampfkünste und Ultimates. Leichte Hiebe,
 * Schritte, Oberfläche, Wetter und Umgebung bleiben unberührt; `PlayOpts.punch` erzwingt oder verbietet ihn je Aufruf
 */
export const PUNCH_SOUNDS: ReadonlySet<string> = new Set([
  's.cannon', 's.landhit', 'fist.bone', 'fist.finisher', 'fist.shockwave', 'k.swing_heavy', 'magic.element',
  'ult.beat1', 'ult.beat2', 'ult.beat3', 'ult.subpunch', 'ult.erdspalter', 'ult.himmelssturz',
  'p496.sfx_hit_heavy', 'p496.sfx_sword_heavy', 'sabre_ult_slash_burst', 'sabre_tornado_spin',
]);

/** 4.9.8a-Polish: weiche Sättigungskurve des Bass-Punchs (tanh, auf ±1 normiert, punktsymmetrisch: y(0) = 0, monoton) */
export function punchCurve(drive: number, n = 1025): Float32Array<ArrayBuffer> {
  const c = new Float32Array(n), k = Math.tanh(drive);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(drive * x) / k; }
  return c;
}

/**
 * 4.9.8a: abgelöste 4.93-Kennungen → ihr Nachfolger aus `public/audio/498a/` (null = stillgelegt). Die alten Dateien bleiben auf der Platte,
 * werden aber nie mehr geladen: `has`/`load`/`ready`/`start` fragen nur noch den Nachfolger. Alle Sprachaufnahmen (`voice.*`) sind stillgelegt –
 * Dialoge laufen rein über Text.
 */
export const RETIRED_SOUNDS: Readonly<Record<string, string | null>> = Object.freeze({
  'ship.cannon': 's.cannon', 'ship.broadside': 's.cannon', 'ship.splinter': 's.woodhit', 'sea.spray': 's.splash',
  'blade.hit': 'k.hit', 'blade.parry': 'k.parry', 'blade.saber': 'k.swing_light', 'blade.dagger': 'k.swing_light', 'blade.longsword': 'k.swing_light',
  'blade.greatsword': 'k.swing_heavy',
  'ui.click': 'u.click', 'ui.back': 'u.back', 'ui.quest': 'u.quest_accept', 'ui.levelup': 'u.levelup',
  'amb.waves': 'z.surf', 'amb.gull': 'z.gull', 'amb.creak': 'z.creak',
  // die 4.93-Schritte sind seit 4.9.6b durch die eigenen Aufnahmen je Untergrund abgelöst
  'step.wood': 'p496.step_wood', 'step.sand': 'p496.step_sand', 'step.stone': 'p496.step_stone',
  // die Böe war eine Einmal-Aufnahme – nie auf eine Schleife umleiten
  'amb.gust': null,
  // 4.9.8a-Fix: das pfeifende Sturm-Bett weicht dem tiefen Wind-Grundbett; glockige Kampf-Nachhalle („Ding-Dong“) weichen Wucht und Licht-Impuls
  // (der glockige Säbel-Nachhall `sabre_ult_slash_burst` bleibt Teil des Kit-Vertrags, wird aber weder geladen noch gespielt – `classSounds`)
  'w.wind_storm': 'w.wind_deep', 'ult.ring': 'k.cutin', 'magic.lightrune': 'k.cast_light',
});

/** Nachfolger einer Klang-Kennung (sie selbst, wenn sie nicht abgelöst ist; null = stillgelegt, z. B. jede Sprachaufnahme) */
export function resolveSound(id: string): string | null {
  if (id.startsWith('voice.')) return null;
  const r = RETIRED_SOUNDS[id];
  return r === undefined ? id : r;
}

/** 4.9.8a: Mindestabstand (ms) zwischen zwei Starts desselben Klangs (Treffer-Salven, Möwen, Glocke) */
export const SOUND_COOLDOWN_MS: Readonly<Record<string, number>> = Object.freeze({
  'k.hit': 35, 'k.parry': 60, 's.woodhit': 45, 's.splash': 60, 's.cannon': 40, 'z.gull': 700, 'z.creak': 400, 'z.bell': 2500, 'z.anvil': 180,
  'w.strike': 250, 'w.thunder': 400, 'u.hover': 70, 'u.coins': 60, 's.landhit': 45, 'w.gust': 4000, 'k.cutin': 120,
});

/**
 * Stilles Vorwärmen direkt nach „Welt betreten“ (nacheinander im Hintergrund, keine Stimme): 4.9.8a-Fix – JEDER Welt-Klang, den Insel-Klangbild,
 * Wetter, Kampf (ohne Klassen-Kits: die lädt `enterClass`), See und Oberfläche im Spiel auslösen, damit kein erster Auslöser stumm bleibt
 * (vorher fehlten Donner, Kanonen-Einschläge und Hiebe beim ersten Mal). Reihenfolge = Dringlichkeit (Schritte und Betten zuerst).
 * Im Hauptmenü lädt nur `MENU_PRELOAD` (Oberflächen-Klicks) – kein Insel-, Wetter- oder Kampfklang vor dem Spielstart (0 Bytes).
 */
export const BANK_PRELOAD: readonly string[] = Object.freeze([
  'u.click', 'u.back', 'p496.step_wood', 'p496.step_sand', 'p496.step_stone',
  // Betten des Insel-Klangbilds und des Schiffs
  'z.surf', 's.sea', 'w.wind_deep', 's.creak', 's.bow', 's.sailwind', 'w.rain_soft', 'w.rain_heavy', 'z.day', 'z.night', 'amb.hull',
  // Wetter und Punktquellen der Insel
  'w.thunder', 'w.strike', 'w.gust', 'z.gull', 'z.creak', 'z.fountain', 'z.anvil', 'z.fire', 'z.tavern', 'z.cathedral', 'z.bell', 'ship.rope',
  // 4.9.8b: Leben der Stadt (Markt, Gäste der Taverne)
  'z.market', 'z.tavern_voices',
  // Nahkampf, Faji und Kino-Schichten (alle Klassen)
  'k.swing_light', 'k.swing_heavy', 'k.hit', 'k.parry', 'k.hurt', 'k.roll', 'k.musket', 'k.reload', 'k.cast_light', 'k.cutin',
  'fist.impact', 'fist.bone', 'fist.finisher', 'fist.shockwave', 'ult.subpunch', 'ult.beat1', 'ult.beat2', 'ult.beat3', 'magic.element',
  // See: Kanonen, Einschläge auf Holz, Wasser und Land, Schiff
  's.cannon', 's.woodhit', 's.splash', 's.landhit', 's.whistle', 's.sink', 's.sail', 's.anchor', 's.foghorn', 's.roar', 'ship.grapple',
  // Oberfläche im Spiel
  'u.hover', 'u.coins', 'u.chest', 'u.dig', 'u.drink', 'u.map', 'u.equip_leather', 'u.equip_metal', 'u.quest_accept', 'u.quest_done', 'u.levelup',
]);

/** 4.9.8a: das Einzige, was das Hauptmenü lädt – kleine Oberflächen-Klicks (die Menümusik lädt der MusicDirector) */
export const MENU_PRELOAD: readonly string[] = Object.freeze(['u.click', 'u.hover', 'u.back']);

/**
 * 4.9.8a: Speicher-Bereiche der Klänge im AssetStreamingPool. Oberfläche (`ui`, bleibt) und Welt (`world`, fällt bei der Rückkehr ins
 * Hauptmenü über `stopWorld`) – beide verdrängt der Pool nie: liegt der Pool über seinem Budget (Hafen-Texturen, Musik), warf er vorher jeden
 * frisch entschlüsselten Klang im Bereich 'lru' sofort wieder hinaus, und jeder Schritt, jede Brandung lud ihre Datei neu.
 */
export const AUDIO_SCOPE = Object.freeze({ ui: 'audio:ui', world: 'audio:world' });

/** Bereich eines Klangs, wenn der Aufrufer keinen nennt: Oberflächen-Klicks (`u.*`) bleiben, alles andere gehört der Welt */
export function scopeOfSound(id: string): string { return id.startsWith('u.') ? AUDIO_SCOPE.ui : AUDIO_SCOPE.world; }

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

/** 4.9.8a: Grenzfrequenz des Innenraum-Tiefpasses für den Anteil k (0 = draußen, 1 = ganz drinnen: 800 Hz) */
export function roomCutoffHz(k: number): number {
  return BANK.openHz * Math.pow(BANK.roomHz / BANK.openHz, clamp01(k));
}

/** organische Variation: Tonhöhe 0,94 – 1,06 und Mikro-Pegel ±0,5 dB aus zwei Zufallszahlen (0 … 1); schreibt in `out` (keine Speicheranforderung) */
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
  /** Speicher-Bereich beim Nachladen (Standard `scopeOfSound`: Oberfläche bzw. Welt) */
  scope?: string;
  /** 4.9.8a: Vorrang unter den höchstens 20 Raumklängen (0 Umgebung … 3 eigene/entscheidende Klänge; Standard 1) */
  prio?: number;
  /** 4.9.8a: eigener Mindestabstand (ms) zum letzten Start desselben Klangs (sonst `SOUND_COOLDOWN_MS`) */
  cooldownMs?: number;
  /**
   * 4.9.8a: Ort einer selbst geführten Quelle (Insel-Klangbild): nur Richtung über den PannerNode, Pegel und Filter führt der Aufrufer
   * (`BankVoice.setPos`/`setGain`/`setCutoff`) – ohne die Entfernungs-Physik von `at`
   */
  pos?: SoundPos | null;
  /** 4.9.8a: eigener Tiefpass, den der Aufrufer nachführt (`BankVoice.setCutoff`; Innenräume, Küste) */
  filter?: boolean;
  /** 4.9.8a: Quelle steht in einem Innenraum (Taverne, Kathedrale): am Außen-Filter vorbei, gedämpft wird über den eigenen Tiefpass */
  room?: boolean;
  /** 4.9.8a-Polish: Bass-Punch erzwingen (true, z. B. Treffer des Großschwerts) oder verbieten (false); Standard `PUNCH_SOUNDS` */
  punch?: boolean;
}

/** laufende Stimme (Schleifen: Pegel nachführen, stoppen) */
export interface BankVoice {
  id: string; src: AudioBufferSourceNode; gain: GainNode; end: number; stop(at?: number): void; setGain(v: number, tau?: number): void;
  /** 4.9.8a: Ort einer Panner-Quelle nachführen (glatt) und Grenzfrequenz des eigenen Tiefpasses (`PlayOpts.filter`) */
  setPos(x: number, y: number, z: number, tau?: number): void;
  setCutoff(hz: number, tau?: number): void;
  /** 4.9.8a: in `fade` s klickfrei ausblenden und dann stoppen */
  fadeStop(fade?: number): void;
}

/**
 * laufende (oder geplante) Stimme: Beginn und Ende im Klang-Takt, Pegel-Knoten für die Ausblendung beim Voice-Stealing, alle Quellen (Samples:
 * eine, Synthese: mehrere Oszillatoren)
 */
interface LiveVoice {
  id: string; src: AudioScheduledSourceNode; srcs: AudioScheduledSourceNode[]; amp: GainNode; nodes: AudioNode[]; start: number; end: number; level: number; loop: boolean;
  fading?: boolean;
  /** 4.9.8a: Raumklang über PannerNode (zählt gegen `BANK.max3d`) und sein Vorrang */
  d3?: boolean; prio?: number;
  /** 4.9.8a: Ziel-Bus (die Rückkehr ins Hauptmenü beendet nur Welt-Busse) */
  bus?: BusId;
}

export interface BankStats {
  plays: number; played: number; fallback: number; culled: number; stolen: number; loads: number; decoded: number; failed: number;
  /** 4.93B-1: gespielte synthetische Rückfälle – 4.9.8a: es gibt keine mehr, der Zähler muss 0 bleiben */
  synth: number;
  /**
   * 4.9.8a: abgewiesene Sprachaufnahmen (VO ist stillgelegt), umgeleitete alte Kennungen, wegen Mindestabstand ausgelassene Klänge, wegen der
   * 20-Raumklang-Grenze ausgelassene Klänge, höchste Zahl gleichzeitiger Raumklänge
   */
  voBlocked: number; redirected: number; cooled: number; capped3d: number; peak3d: number;
  /** 4.93B-1-Overhaul: Übernahmen gleicher Klänge mit 35-ms-Ausblendung, höchste Zahl gleicher Klänge zugleich, nachgeholte Klänge (Vorschau) */
  stealFades: number; peakSame: number; deferred: number;
  voices: number; peakVoices: number; ducks: number; silences: number; interiorChanges: number; mode: 'aus' | 'live' | 'stumm';
  lastId: string; byId: Record<string, number>;
}

type BufEntry = AudioBuffer;


// ------------------------------------------------------------------------------------------------ 4.9.8a Raumklang
/**
 * 4.9.8a: es gibt keine synthetischen Rückfälle mehr (die Web-Audio-Synthese der Klingen-Klänge ist mit 4.9.8a entfernt). Fehlt ein Sample
 * noch (lädt nach), fällt der Klang dieses eine Mal aus – nie wird ein Klang aus Oszillatoren oder Rauschen nachgebaut.
 */
/** Ort eines PannerNode setzen (geglättet; alte Browser über `setPosition`) */
function setPannerPos(p: PannerNode, x: number, y: number, z: number, t: number, tau: number) {
  if (p.positionX) {
    if (tau > 0) { p.positionX.setTargetAtTime(x, t, tau); p.positionY.setTargetAtTime(y, t, tau); p.positionZ.setTargetAtTime(z, t, tau); }
    else { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
  } else if (typeof p.setPosition === 'function') p.setPosition(x, y, z);
}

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
    voBlocked: 0, redirected: 0, cooled: 0, capped3d: 0, peak3d: 0,
    voices: 0, peakVoices: 0, ducks: 0, silences: 0, interiorChanges: 0, mode: 'aus', lastId: '', byId: {},
  };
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
  /** 4.9.8a: Quellen in Innenräumen (Kaminfeuer, Schankraum, Kathedrale) – am Außen-Filter vorbei, gedämpft über ihren eigenen Tiefpass */
  roomAmb: GainNode | null = null;
  /** 4.9.8a-Polish: Eingang der Bass-Punch-Kette (endet im Effekt-Bus, vor dem Unterdeck-Filter) */
  punchIn: GainNode | null = null;
  /** 4.9.8a: Welt-Schleifen bzw. Welt-Effekte (Pause und Tab: klickfrei aus; Musik und Oberfläche bleiben) */
  private wAmb: GainNode | null = null;
  private wSfx: GainNode | null = null;
  private worldPaused = false;
  private roomK = 0;
  /** laufende Tab-Pause (neuere Wechsel machen ältere ungültig) */
  private hideSeq = 0;
  /** Startzeit je Klang (Mindestabstand `SOUND_COOLDOWN_MS`) */
  private lastStart: Record<string, number> = {};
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
    const L = BANK.limiter;
    this.comp.threshold.value = L.threshold; this.comp.knee.value = L.knee; this.comp.ratio.value = L.ratio;
    this.comp.attack.value = L.attack; this.comp.release.value = L.release;
    this.master.connect(this.dip); this.dip.connect(this.comp); this.comp.connect(c.destination);
    // Musik + Umgebung laufen durch die Sidechain; Umgebung und Außen-Effekte durch den Unterdeck-Tiefpass
    this.side = G(); this.side.connect(this.master);
    const music = G(), ambience = G(), sfx = G(), voice = G(), ui = G();
    music.connect(this.side);
    const lp = () => { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = BANK.openHz; f.Q.value = BANK.deckQ; return f; };
    this.deckAmb = lp(); this.deckSfx = lp();
    this.outdoorAmb = G(); this.outdoorSfx = G();
    // 4.9.8a: Welt-Schleifen (Umgebung, Innenräume, Schiffsinneres) und Welt-Effekte hängen an je einem Pausen-Knoten
    this.wAmb = G(); this.wAmb.connect(this.side);
    this.wSfx = G(); this.wSfx.connect(this.master);
    ambience.connect(this.deckAmb); this.deckAmb.connect(this.outdoorAmb); this.outdoorAmb.connect(this.wAmb);
    sfx.connect(this.deckSfx); this.deckSfx.connect(this.outdoorSfx); this.outdoorSfx.connect(this.wSfx);
    this.sfxInside = G(); this.sfxInside.connect(this.wSfx);
    this.interiorBed = G(); this.interiorBed.gain.value = 0; this.interiorBed.connect(this.wAmb);
    this.roomAmb = G(); this.roomAmb.connect(this.wAmb);
    voice.connect(this.master);
    ui.connect(this.master);
    this.bus = { music, ambience, sfx, voice, ui };
    this.punchIn = this.buildPunch(c, sfx);
    // Hörer des PannerNode-Raumklangs: ohne Entfernungs-Physik (die rechnet die Bank), nur die Richtung
    const ls = c.listener as AudioListener | undefined;
    if (ls?.upX) { ls.upX.value = 0; ls.upY.value = 1; ls.upZ.value = 0; }
    this.applyMix();
  }

  /**
   * 4.9.8a-Polish: gemeinsame Bass-Punch-Kette (ein Satz Knoten für alle schweren Klänge, nichts je Stimme): trocken über den Tiefen-
   * Kuhschwanz, parallel das Band 55 – 110 Hz weich gesättigt, beides mit `trimDb` in den Effekt-Bus. Ohne Filter/Waveshaper (Attrappen) null
   */
  private buildPunch(c: AudioContext, out: AudioNode): GainNode | null {
    if (typeof c.createBiquadFilter !== 'function' || typeof c.createWaveShaper !== 'function') return null;
    const P = BANK.punch;
    const inp = c.createGain(), trim = c.createGain();
    trim.gain.value = dbToGain(P.trimDb);
    const shelf = c.createBiquadFilter(); shelf.type = 'lowshelf'; shelf.frequency.value = P.shelfHz; shelf.gain.value = P.shelfDb;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = P.bandHz[0]; hp.Q.value = 0.7;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = P.bandHz[1]; lp.Q.value = 0.7;
    const sat = c.createWaveShaper(); sat.curve = punchCurve(P.drive); sat.oversample = '2x';
    const wet = c.createGain(); wet.gain.value = P.wet;
    inp.connect(shelf); shelf.connect(trim);
    inp.connect(hp); hp.connect(lp); lp.connect(sat); sat.connect(wet); wet.connect(trim);
    trim.connect(out);
    return inp;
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

  /**
   * Klang anhalten bzw. fortsetzen (versteckter Tab, Fokus). 4.9.8a: klickfrei – erst den Gesamtpegel in 60 ms ausblenden, dann anhalten;
   * beim Zurückkehren fortsetzen und weich einblenden.
   */
  suspend(on: boolean) {
    const c = this.ctx;
    if (!c || c.state === 'closed' || !this.master) return;
    const seq = ++this.hideSeq, t = c.currentTime;
    if (on) {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(0, t, BANK.hideMs / 3000);
      setTimeout(() => { if (seq === this.hideSeq && c.state === 'running') c.suspend().catch(() => {}); }, BANK.hideMs + 20);
    } else {
      c.resume().then(() => { if (seq === this.hideSeq) this.applyMix(); }).catch(() => {});
    }
  }

  /**
   * 4.9.8a: Pause (ESC, Menüs über dem Spiel): Welt-Schleifen und Raumklang klickfrei ausblenden (τ 80 ms), danach wieder einblenden – Musik und
   * Oberflächen-Klicks bleiben.
   */
  setWorldPaused(on: boolean) {
    if (on === this.worldPaused) return;
    this.worldPaused = on;
    const c = this.ctx;
    if (!c || !this.wAmb || !this.wSfx) return;
    const t = c.currentTime, v = on ? 0 : 1, tau = on ? BANK.pauseTau : BANK.resumeTau;
    for (const n of [this.wAmb, this.wSfx]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(v, t, tau); }
  }

  get pausedWorld(): boolean { return this.worldPaused; }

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
    this.roomAmb?.gain.setTargetAtTime(m.ambient, t, 0.05);
    b.voice.gain.setTargetAtTime(m.voice, t, 0.05);
    b.ui.gain.setTargetAtTime(m.sfx, t, 0.05);
  }

  /** Lautstärke eines Busses (0 … 1) für Prüfungen und Anzeigen */
  level(k: keyof AudioSampleBank['mix']): number { return this.mix[k]; }

  // ---------------------------------------------------------------------------------- Hörer
  /**
   * Ohren (Spielfigur: Abstände) und Kamera (Richtung) – je Bild. 4.9.8a: der Hörer des PannerNode-Raumklangs folgt der Kamera (Ort und
   * waagrechte Blickrichtung, geglättet über `setTargetAtTime`; alte Browser über `setPosition`/`setOrientation`).
   */
  setListener(earX: number, earY: number, earZ: number, camX: number, camZ: number, fwdX: number, fwdZ: number, camY = earY) {
    this.ex = earX; this.ey = earY; this.ez = earZ;
    this.cx = camX; this.cz = camZ; this.cy = camY;
    const l = Math.hypot(fwdX, fwdZ);
    if (l > 1e-4) { this.fx = fwdX / l; this.fz = fwdZ / l; }
    const c = this.ctx, ls = c?.listener as AudioListener | undefined;
    if (!c || !ls || this.silent) return;
    const t = c.currentTime, tau = 0.03;
    if (ls.positionX) {
      ls.positionX.setTargetAtTime(camX, t, tau); ls.positionY.setTargetAtTime(camY, t, tau); ls.positionZ.setTargetAtTime(camZ, t, tau);
      ls.forwardX.setTargetAtTime(this.fx, t, tau); ls.forwardY.setTargetAtTime(0, t, tau); ls.forwardZ.setTargetAtTime(this.fz, t, tau);
    } else if (typeof ls.setPosition === 'function') {
      ls.setPosition(camX, camY, camZ);
      ls.setOrientation(this.fx, 0, this.fz, 0, 1, 0);
    }
  }
  private cy = 0;

  /** Abstand eines Punkts zu den Ohren (m) */
  distanceTo(at: SoundPos): number { return Math.hypot(at.x - this.ex, (at.y ?? this.ey - 1.2) - this.ey, at.z - this.ez); }

  // ---------------------------------------------------------------------------------- Ober-/Unterdeck
  /** Innenanteil 0 (Oberdeck, draußen) … 1 (Schiffsinneres): Tiefpass ~950 Hz auf Außenklang, Rumpf-Bett nach vorn */
  setInterior(k: number) {
    const v = clamp01(k);
    if (Math.abs(v - this.interiorK) < 0.005) return;
    if ((v > 0.5) !== (this.interiorK > 0.5)) this.stats.interiorChanges++;
    this.interiorK = v;
    this.applyOutdoor(BANK.deckTau);
    const c = this.ctx;
    if (c && this.interiorBed) this.interiorBed.gain.setTargetAtTime(v * this.mix.ambient, c.currentTime, BANK.deckTau);
  }

  /**
   * 4.9.8a: Innenraum an Land (0 = draußen … 1 = in Taverne/Kathedrale): der Außenklang (Brandung, Wind, Möwen, ferne Effekte) fällt auf
   * 800 Hz und −14 dB in ≈ 0,4 s (τ 0,13 s), beim Hinausgehen genauso zurück. Mit dem Unterdeck-Filter verrechnet (der stärkere gilt).
   */
  setRoom(k: number) {
    const v = clamp01(k);
    if (Math.abs(v - this.roomK) < 0.005) return;
    this.roomK = v;
    this.applyOutdoor(BANK.roomTau);
  }

  get room(): number { return this.roomK; }

  /** Außen-Filter und -Pegel aus Unterdeck und Innenraum (der dumpfere Wert gilt) */
  private applyOutdoor(tau: number) {
    const c = this.ctx;
    if (!c || !this.deckAmb) return;
    const t = c.currentTime;
    const f = Math.min(deckCutoffHz(this.interiorK), roomCutoffHz(this.roomK));
    const trim = Math.min(1 - (1 - BANK.deckOutdoorTrim) * this.interiorK, 1 - (1 - BANK.roomTrim) * this.roomK);
    this.deckAmb.frequency.setTargetAtTime(f, t, tau);
    this.deckSfx!.frequency.setTargetAtTime(f, t, tau);
    this.outdoorAmb!.gain.setTargetAtTime(trim, t, tau);
    this.outdoorSfx!.gain.setTargetAtTime(trim, t, tau);
  }

  get interior(): number { return this.interiorK; }
  /** aktuelle Grenzfrequenz des Unterdeck-/Innenraum-Filters (Prüfungen) */
  get deckCutoff(): number { return this.deckAmb ? this.deckAmb.frequency.value : Math.min(deckCutoffHz(this.interiorK), roomCutoffHz(this.roomK)); }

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
      // 4.9.6b/4.9.8a: Ergänzungs-Manifeste der eigenen Aufnahmen (MP3) dazunehmen – fehlt eins, bleibt alles wie bisher
      const extra = (m: AudioManifest, file: string) => fetch(this.url(file)).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((x: { sounds?: Record<string, BankSound> } | null) => {
          if (x?.sounds) for (const [k, v] of Object.entries(x.sounds)) if (!m.sounds[k]) m.sounds[k] = v;
          return m;
        });
      this.manifestP = fetch(this.url('audio-manifest.json'))
        .then((r) => (r.ok ? r.json() as Promise<AudioManifest> : null))
        .then((m) => (m && m.sounds ? Promise.all([extra(m, '496b/manifest.json'), extra(m, '498a/manifest.json'), extra(m, '498b/manifest.json')]).then(() => m) : null))
        .then((m) => { this.manifest = m && m.sounds ? m : null; return this.manifest; })
        .catch(() => { this.manifestP = null; return null; });
    }
    return this.manifestP;
  }

  /** Manifest direkt setzen (Prüfungen, Tests) */
  useManifest(m: AudioManifest) { this.manifest = m; this.armed = true; }

  /** gibt es den Klang (bzw. seinen 4.9.8a-Nachfolger)? Stillgelegte Kennungen (Sprachaufnahmen, Böe) nie */
  has(id: string): boolean { const r = resolveSound(id); return !!r && !!this.manifest?.sounds[r]; }

  private key(file: string) { return `audio:${file}`; }

  /** Datei laden und entschlüsseln (über den AssetStreamingPool; gleichzeitige Anfragen teilen sich ein Laden) */
  loadFile(file: string, scope: string = AUDIO_SCOPE.world): Promise<AudioBuffer | null> {
    const c = this.ctx;
    if (!c || !this.armed || this.silent) return Promise.resolve(null);
    const k = this.key(file);
    // 4.9.8c-6: prozedurale Klänge haben keine Datei – nie laden (sonst ein 404 je Versuch), nur angelegte Puffer gelten
    if (file.startsWith('proc:')) return Promise.resolve(this.peekFile(file));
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

  /** alle Varianten eines Klangs laden (ohne Bereich: `scopeOfSound`) */
  load(id: string, scope?: string): Promise<boolean> {
    const rid = resolveSound(id);
    if (!rid) return Promise.resolve(false);
    const sc = scope ?? scopeOfSound(rid);
    return this.ensureManifest().then((m) => {
      const s = m?.sounds[rid];
      if (!s) return false;
      return Promise.all(s.files.map((f) => this.loadFile(f, sc))).then((all) => all.every((b) => !!b));
    });
  }

  /**
   * mehrere Klänge in Leerlaufzeit vorladen (nacheinander, damit das Entschlüsseln das Bild nicht stört); vor der ersten Nutzeraktion vorgemerkt.
   * Ohne Bereich je Klang `scopeOfSound` (Oberfläche bzw. Welt).
   */
  prefetch(ids: readonly string[], scope?: string): Promise<void> {
    if (!this.armed || this.silent) return Promise.resolve();
    if (!this.ctx) { this.pending.push({ ids, scope }); return this.ensureManifest().then(() => undefined); }
    let p: Promise<unknown> = this.ensureManifest();
    for (const id of ids) p = p.then(() => this.load(id, scope));
    return p.then(() => undefined);
  }

  private pending: { ids: readonly string[]; scope?: string; now?: boolean }[] = [];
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
  prefetchNow(ids: readonly string[], scope?: string): Promise<void> {
    if (!this.armed || this.silent) return Promise.resolve();
    if (!this.ctx) { this.pending.push({ ids, scope, now: true }); return this.ensureManifest().then(() => undefined); }
    return this.ensureManifest().then(() => {
      let i = 0;
      const lane = (): Promise<void> => (i < ids.length ? this.load(ids[i++], scope).then(lane, lane) : Promise.resolve());
      return Promise.all([lane(), lane(), lane(), lane(), lane(), lane()]).then(() => undefined);
    });
  }

  /**
   * 4.9.8c-6: prozeduraler Klang (im Spiel aus Rauschen und Schwingungen berechnet: keine Datei, kein Laden, kein ElevenLabs). Legt einen
   * Manifest-Eintrag mit der „Datei“ `proc:<id>` an und den Puffer angeheftet in den Pool (Bereich `audio:proc`); danach läuft er wie jeder
   * andere Klang über `start`/`play` (Raum, Pause, Stimmen-Grenzen, Rückkehr ins Menü). Ohne Klang-Takt (vor der ersten Nutzeraktion,
   * stumm) false – der Aufrufer versucht es später wieder.
   */
  registerProcedural(id: string, meta: { bus: BusId; gainDb: number; profile: RangeProfile; loop: boolean }, make: (ctx: BaseAudioContext) => AudioBuffer): Promise<boolean> {
    if (!this.ctx || this.silent || !this.armed) return Promise.resolve(false);
    return this.ensureManifest().then((m) => {
      const c = this.ctx;
      if (!m || !c) return false;
      const file = `proc:${id}`;
      const snd: BankSound = m.sounds[id] ?? (m.sounds[id] = { bus: meta.bus, gainDb: meta.gainDb, profile: meta.profile, loop: meta.loop, files: [file], dur: [0] });
      if (this.peekFile(file)) return true;
      return assetPool.get<BufEntry>(this.key(file), () => Promise.resolve(make(c)), { scope: 'audio:proc', pin: true, bytes: (b) => b.length * b.numberOfChannels * 4 })
        .then((b) => { snd.dur = [b.duration]; return true; }, () => false);
    });
  }

  /** Sind alle Varianten eines Klangs entschlüsselt? */
  ready(id: string): boolean {
    const rid = resolveSound(id);
    const s = rid ? this.manifest?.sounds[rid] : undefined;
    return !!s && s.files.every((f) => !!this.peekFile(f));
  }

  /**
   * Klang spielen, sobald er entschlüsselt ist (Stimmen, Vorschau): ist er schon da, sofort; sonst lädt er und erklingt nachgeholt, wenn das
   * höchstens `maxWaitMs` dauert (ein später Ruf ist besser als keiner – aber nie Sekunden zu spät). Rückgabe: true = gespielt oder geplant.
   */
  playWhenReady(id0: string, o: PlayOpts = {}, maxWaitMs = 650): boolean {
    const id = this.count(id0);
    if (!id) return true;
    if (this.silent) return true;
    if (this.start(id, o)) return true;
    if (this.handled || !this.ctx) return this.handled;
    const c = this.ctx, asked = c.currentTime, copy: PlayOpts = { ...o, at: o.at ? { x: o.at.x, y: o.at.y, z: o.at.z } : o.at };
    void this.load(id, o.scope).then((ok) => {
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

  /** Lage des gemeinsamen Pools (Prüfungen): Budget, belegte Bytes, Bytes je Bereich, Verdrängungen */
  poolReport(): { budget: number; bytes: number; byScope: Record<string, number>; evictions: number } {
    return { budget: assetPool.budgetBytes, bytes: assetPool.stats.bytes, byScope: assetPool.bytesByScope(), evictions: assetPool.stats.evictions };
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
  startCounted(id0: string, o: PlayOpts = {}): BankVoice | null {
    const id = this.count(id0);
    if (!id) { this.handled = true; return null; }
    return this.silent ? null : this.start(id, o);
  }

  /**
   * Zähler eines Abspiel-Wunsches (eine Stelle für `stats.plays`/`byId`, die Prüfungen und Tests lesen). 4.9.8a: gezählt wird unter dem
   * Nachfolger; stillgelegte Kennungen (jede Sprachaufnahme) zählen nur als abgewiesen. Rückgabe: Kennung zum Spielen bzw. null.
   */
  private count(id0: string): string | null {
    const id = resolveSound(id0);
    if (!id) { if (id0.startsWith('voice.')) this.stats.voBlocked++; return null; }
    if (id !== id0) this.stats.redirected++;
    this.stats.plays++;
    this.stats.lastId = id;
    this.stats.byId[id] = (this.stats.byId[id] ?? 0) + 1;
    return id;
  }

  /** zuletzt bewusst weggelassen (zu weit/zu viele Stimmen) statt „noch nicht geladen“ */
  private handled = false;

  /** wie `play`, gibt aber die laufende Stimme zurück (Schleifen, Stimmen mit Stopp) */
  start(id0: string, o: PlayOpts = {}): BankVoice | null {
    this.handled = false;
    const id = resolveSound(id0);
    if (!id) { this.handled = true; return null; }
    const c = this.ctx;
    const snd = this.manifest?.sounds[id];
    if (!c || !this.bus || !snd || c.state === 'closed') return null;
    const n = snd.files.length;
    let v = o.variant ?? -1;
    if (o.variantKey && snd.variantKey) v = Math.max(0, snd.variantKey.indexOf(o.variantKey));
    if (v < 0) v = pickVariant(n, this.lastVariant[id] ?? -1, Math.random());
    const buf = this.peekFile(snd.files[v]);
    if (!buf) {
      // noch nicht entschlüsselt: im Hintergrund laden; 4.9.8a: es gibt keinen synthetischen Rückfall mehr – der Klang fällt dieses Mal aus
      void this.load(id, o.scope);
      this.stats.fallback++;
      return null;
    }
    const t = c.currentTime;
    // 4.9.8a Mindestabstand je Klang (Treffer-Salven, Möwen, Glocke): zu dicht hintereinander = bewusst weggelassen
    const cool = (o.cooldownMs ?? SOUND_COOLDOWN_MS[id] ?? 0) / 1000;
    const when0 = Math.max(t, o.when ?? t);
    if (cool > 0 && !snd.loop && when0 - (this.lastStart[id] ?? -1e9) < cool) { this.stats.cooled++; this.handled = true; return null; }
    const profile = o.profile ?? snd.profile ?? 'foot';
    let level = dbToGain(snd.gainDb) * (o.vol ?? 1);
    let pan = o.pan ?? 0, cutoff = 0, delay = 0;
    const where = o.at ?? o.pos ?? null;
    if (o.at) {
      const d = this.distanceTo(o.at);
      const g = distanceGain(d, profile, o.range ?? 1);
      level *= g;
      if (level < BANK.cull) { this.stats.culled++; this.handled = true; return null; }
      pan = panFor(o.at.x - this.cx, o.at.z - this.cz, this.fx, this.fz);
      if (d > BANK.nearRef[profile] * 2) cutoff = airCutoffHz(d, profile, o.range ?? 1);
      delay = travelDelay(d, profile);
    }
    // 4.9.8a: echte Raumrichtung über einen PannerNode (Mono-Quelle, Hörer = Kamera); ohne Panner (alte Browser, Prüf-Attrappen) wie bisher
    // über den StereoPanner. Höchstens `max3d` Raumklänge zugleich: es weicht die älteste Einmal-Stimme mit gleichem oder kleinerem Vorrang
    const d3 = !!where && typeof c.createPanner === 'function';
    const prio = o.prio ?? 1;
    this.reap(t);
    const when = when0;
    if (d3 && !this.admit3d(prio, when)) { this.stats.capped3d++; this.handled = true; return null; }
    this.lastVariant[id] = v;
    if (!snd.loop) this.lastStart[id] = when;
    const organic = o.organic ?? (snd.bus === 'sfx' && !snd.loop);
    let rate = o.rate ?? 1;
    if (organic) { organicVariation(Math.random(), Math.random(), this.ov); rate *= this.ov.rate; level *= this.ov.gain; }
    // Stimmen begrenzen (4.93B-1-Overhaul): je Einmal-Klang höchstens ZWEI zugleich – die älteste weicht zum Startzeitpunkt der neuen mit einer
    // 35-ms-Ausblendung (auch für geplante Klänge: es zählt, was zu diesem Zeitpunkt klingt); insgesamt `maxVoices`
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
    let lp: BiquadFilterNode | null = null;
    if ((cutoff > 0 && cutoff < 17000) || o.filter) {
      lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff > 0 ? cutoff : BANK.openHz; lp.Q.value = 0.5;
      tail.connect(lp); tail = lp; nodes.push(lp);
    }
    let panner: PannerNode | null = null;
    if (d3 && where) {
      // Richtung ohne Entfernungs-Physik des Browsers (die rechnet die Bank selbst: Pegel, Luft-Tiefpass, Laufzeit)
      panner = c.createPanner();
      panner.panningModel = 'equalpower'; panner.distanceModel = 'linear'; panner.rolloffFactor = 0; panner.refDistance = 1; panner.maxDistance = 10000;
      setPannerPos(panner, where.x, where.y ?? this.cy, where.z, 0, 0);
      tail.connect(panner); tail = panner; nodes.push(panner);
    } else if (pan !== 0) {
      const p = c.createStereoPanner(); p.pan.value = pan;
      tail.connect(p); tail = p; nodes.push(p);
    }
    if (delay > 0.001) {
      const dl = c.createDelay(BANK.delayMax + 0.1); dl.delayTime.value = delay;
      tail.connect(dl); tail = dl; nodes.push(dl);
    }
    // 4.9.8a-Polish: schwere Kampfklänge über die Bass-Punch-Kette (nicht im Schiffsinneren und nicht in Innenräumen)
    const bus = o.bus ?? snd.bus;
    const punch = bus === 'sfx' && !o.inside && !o.room && this.punchIn && (o.punch ?? PUNCH_SOUNDS.has(id));
    tail.connect(o.room && this.roomAmb ? this.roomAmb : punch ? this.punchIn! : this.busIn(bus, !!o.inside));
    src.start(when, loopAt);
    const end = snd.loop ? Infinity : when + delay + buf.duration / rate + 0.05;
    const lv: LiveVoice = { id, src, srcs: [src], amp: gain, nodes, start: when + delay, end, level, loop: snd.loop, d3, prio, bus: o.bus ?? snd.bus };
    this.live.push(lv);
    src.onended = () => this.drop(lv);
    this.stats.played++;
    this.stats.voices = this.live.length;
    if (this.live.length > this.stats.peakVoices) this.stats.peakVoices = this.live.length;
    if (d3) { const k = this.count3d(); if (k > this.stats.peak3d) this.stats.peak3d = k; }
    const self = this, base = dbToGain(snd.gainDb);
    return {
      id, src, gain, end,
      stop(at?: number) { try { src.stop(at ?? c.currentTime); } catch { /* schon gestoppt */ } if (at === undefined) self.drop(lv); },
      setGain(val: number, tau = 0.3) { gain.gain.setTargetAtTime(Math.max(0, val) * base, c.currentTime, tau); },
      setPos(x: number, y: number, z: number, tau = 0.08) { if (panner) setPannerPos(panner, x, y, z, c.currentTime, tau); },
      setCutoff(hz: number, tau = 0.1) { if (lp) lp.frequency.setTargetAtTime(Math.max(60, Math.min(BANK.openHz, hz)), c.currentTime, tau); },
      fadeStop(fade = 0.25) {
        const t1 = c.currentTime;
        try { gain.gain.cancelScheduledValues(t1); gain.gain.setTargetAtTime(0, t1, fade / 4); src.stop(t1 + fade + 0.02); } catch { /* weg */ }
        lv.end = t1 + fade; lv.loop = false; lv.fading = true;
      },
    };
  }

  /** laufende Raumklänge (PannerNode) */
  private count3d(): number { let k = 0; for (const lv of this.live) if (lv.d3 && !lv.fading) k++; return k; }

  /**
   * 4.9.8a: Platz unter den höchstens `max3d` Raumklängen. Voll: die älteste Einmal-Stimme mit gleichem oder kleinerem Vorrang blendet in
   * 35 ms aus (Schleifen weichen nie); gibt es keine, fällt der neue Klang weg.
   */
  private admit3d(prio: number, when: number): boolean {
    if (this.count3d() < BANK.max3d) return true;
    let pick: LiveVoice | null = null;
    for (const lv of this.live) {
      if (!lv.d3 || lv.loop || lv.fading || (lv.prio ?? 1) > prio) continue;
      if (!pick || (lv.prio ?? 1) < (pick.prio ?? 1) || ((lv.prio ?? 1) === (pick.prio ?? 1) && lv.start < pick.start)) pick = lv;
    }
    if (!pick) return false;
    this.fadeOut(pick, when);
    return true;
  }

  /**
   * 4.9.8a: alle Welt-Klänge sofort klickfrei beenden (Rückkehr ins Hauptmenü): Schleifen und Einmal-Klänge der Busse Umgebung und Effekte,
   * Musik und Oberfläche bleiben. Rückgabe: Zahl der beendeten Stimmen.
   */
  stopWorld(): number {
    const c = this.ctx;
    let n = 0;
    for (const lv of [...this.live]) {
      if (lv.bus === 'music' || lv.bus === 'ui') continue;
      n++;
      if (c) { try { lv.amp.gain.cancelScheduledValues(c.currentTime); lv.amp.gain.setTargetAtTime(0, c.currentTime, 0.02); } catch { /* weg */ } }
      for (const s of lv.srcs) { try { s.stop(c ? c.currentTime + 0.1 : 0); } catch { /* weg */ } }
      this.drop(lv);
    }
    this.lastStart = {};
    this.setRoom(0);
    this.setWorldPaused(false);
    // die entschlüsselten Welt-Klänge freigeben (gehören sie zugleich einer Klasse oder der Musik, bleiben sie)
    this.releaseScope(AUDIO_SCOPE.world);
    return n;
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
}

/** die eine Audio-Bank des Spiels */
export const bank = new AudioSampleBank();
