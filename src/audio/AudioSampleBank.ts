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
  /** Stimmen: gleichzeitig insgesamt bzw. je Klang */
  maxVoices: 40, maxPerSound: 5,
  /** unter diesem Pegel (linear) wird ein räumlicher Klang gar nicht erst gestartet */
  cull: 0.003,
});

/** Effekte, die nach dem Hauptmenü sofort (in Leerlaufzeit) entschlüsselt werden: die häufigsten Klänge jeder Szene */
export const BANK_PRELOAD: readonly string[] = Object.freeze([
  'ui.click', 'ui.back', 'step.wood', 'step.sand', 'step.stone', 'blade.saber', 'blade.hit', 'blade.parry', 'fist.impact', 'fist.bone',
  'ship.cannon', 'ship.broadside', 'ship.splinter', 'sea.spray', 'amb.wind', 'amb.waves', 'amb.gull',
]);

// ------------------------------------------------------------------------------------------------ Manifest
export interface BankSound {
  bus: BusId; gainDb: number; profile: RangeProfile; loop: boolean; files: string[]; dur: number[];
  desc?: string; variantKey?: string[]; text?: string; speaker?: string;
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

interface LiveVoice { id: string; src: AudioBufferSourceNode; nodes: AudioNode[]; end: number; level: number; loop: boolean }

export interface BankStats {
  plays: number; played: number; fallback: number; culled: number; stolen: number; loads: number; decoded: number; failed: number;
  /** 4.93B-1: gespielte synthetische Rückfälle (`SYNTH_FALLBACKS`) */
  synth: number;
  voices: number; peakVoices: number; ducks: number; silences: number; interiorChanges: number; mode: 'aus' | 'live' | 'stumm';
  lastId: string; byId: Record<string, number>;
}

type BufEntry = AudioBuffer;


// ------------------------------------------------------------------------------------------------ 4.93B-1 synthetische Rückfälle
/**
 * Rezept einer Web-Audio-Synthese – der Rückfall eines Säbel-Klangs, solange sein Sample nicht entschlüsselt ist, im Browser ohne Ogg-Vorbis
 * (Safari) und in Headless-Umgebungen. Bausteine: gefiltertes Rauschen mit Frequenzfahrt (`whoosh`), Teiltöne mit Abklingen (`metal`),
 * Anschlag + Teiltöne (`click`), Stakkato-Risse + Sub-Fall (`burst`), pulsierender Wirbel (`spin`). Alle Knoten je Aufruf, keine je Bild.
 */
export interface SynthRecipe {
  kind: 'whoosh' | 'metal' | 'click' | 'burst' | 'spin';
  /** Dauer (s), Frequenz von → bis (Hz), Güte des Filters, Pegel (linear) */
  dur: number; f0: number; f1: number; q: number; gain: number;
  /** Teiltöne (Vielfache von f0) für Metall und Klick */
  ring?: readonly number[];
  /** Zahl der Risse (burst) bzw. Pulse je s (spin) */
  n?: number;
}
const SR = (kind: SynthRecipe['kind'], dur: number, f0: number, f1: number, q: number, gain: number, ring?: readonly number[], n?: number): SynthRecipe =>
  Object.freeze({ kind, dur, f0, f1, q, gain, ring, n });
/** Rückfälle aller Säbel-Kennungen (Vertrag: `SABRE_SFX` in data/sabreForms.ts, Rezepte der Samples in scripts/audio/sfx_recipes.py) */
export const SYNTH_FALLBACKS: Readonly<Record<string, SynthRecipe>> = Object.freeze({
  sabre_combo_1: SR('whoosh', 0.3, 1500, 6800, 2.2, 0.42),
  sabre_combo_2: SR('whoosh', 0.32, 6200, 1900, 1.8, 0.42),
  sabre_combo_3: SR('spin', 0.5, 1300, 5200, 1.6, 0.4, undefined, 3.2),
  sabre_combo_4: SR('whoosh', 0.38, 700, 3400, 1.4, 0.45),
  sabre_combo_5: SR('burst', 0.34, 2200, 7400, 2.0, 0.42, undefined, 2),
  sabre_combo_6: SR('burst', 0.7, 900, 4800, 1.5, 0.55, undefined, 1),
  sabre_draw: SR('metal', 0.5, 3200, 6800, 4.0, 0.3, [1, 1.38, 2.71]),
  sabre_sheath_click: SR('click', 0.32, 2650, 5200, 3.2, 0.5, [1, 2.3, 3.7]),
  sabre_parry_clang: SR('metal', 1.4, 960, 2400, 2.5, 0.5, [1, 1.41, 2.76, 3.18, 5.4]),
  sabre_dash_whoosh: SR('whoosh', 0.5, 600, 6800, 1.3, 0.5),
  sabre_tornado_spin: SR('spin', 1.2, 500, 4200, 1.2, 0.45, undefined, 9),
  sabre_ult_slash_burst: SR('burst', 1.6, 2600, 5200, 1.8, 0.62, [1, 1.47, 2.09], 7),
});

// ------------------------------------------------------------------------------------------------ die Bank
export class AudioSampleBank {
  ctx: AudioContext | null = null;
  /** Silent-Mock: Bank läuft stumm (Headless ohne Audio, kein Web Audio, `?audio=stumm`) – Aufrufe werden nur gezählt */
  silent = false;
  readonly stats: BankStats = {
    plays: 0, played: 0, fallback: 0, culled: 0, stolen: 0, loads: 0, decoded: 0, failed: 0, synth: 0, voices: 0, peakVoices: 0, ducks: 0, silences: 0,
    interiorChanges: 0, mode: 'aus', lastId: '', byId: {},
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

  private pending: { ids: readonly string[]; scope: string }[] = [];
  private flushPending() {
    if (!this.armed || !this.pending.length) return;
    const list = this.pending;
    this.pending = [];
    for (const x of list) void this.prefetch(x.ids, x.scope);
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
    this.stats.plays++;
    this.stats.lastId = id;
    this.stats.byId[id] = (this.stats.byId[id] ?? 0) + 1;
    if (this.silent) return true;
    return this.start(id, o) !== null || this.handled;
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
    // Stimmen begrenzen: je Klang höchstens `maxPerSound` (leise Neue fallen weg), insgesamt `maxVoices` (die älteste Einmal-Stimme weicht)
    const t = c.currentTime;
    this.reap(t);
    let same = 0;
    for (const lv of this.live) if (lv.id === id) same++;
    if (same >= BANK.maxPerSound && !snd.loop) {
      if (level < 0.5) { this.stats.culled++; this.handled = true; return null; }
      this.steal(id);
    }
    if (this.live.length >= BANK.maxVoices) this.steal(null);
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = o.bus === 'music' ? false : snd.loop;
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
    const when = Math.max(t, o.when ?? t);
    src.start(when);
    const end = snd.loop ? Infinity : when + delay + buf.duration / rate + 0.05;
    const lv: LiveVoice = { id, src, nodes, end, level, loop: snd.loop };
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

  /** die älteste Einmal-Stimme (eines Klangs bzw. irgendeine) beenden */
  private steal(id: string | null) {
    for (const lv of this.live) {
      if (lv.loop || (id && lv.id !== id)) continue;
      try { lv.src.stop(); } catch { /* weg */ }
      this.drop(lv);
      this.stats.stolen++;
      return;
    }
  }

  /** alle Einmal-Klänge sofort beenden (Szenenwechsel); Schleifen laufen weiter */
  stopOneShots() { for (const lv of [...this.live]) if (!lv.loop) { try { lv.src.stop(); } catch { /* weg */ } this.drop(lv); } }

  /** laufende Stimmen (Prüfungen) */
  get liveVoices(): number { return this.live.length; }

  // ---------------------------------------------------------------------------------- 4.93B-1 Synthese-Rückfall
  /** Rauschpuffer der Synthese (einmal angelegt, 1 s) */
  private noiseBuf: AudioBuffer | null = null;

  /**
   * Klang mit synthetischem Rückfall: zuerst das Sample der Bank; ist es noch nicht entschlüsselt (oder spielt der Browser kein Ogg), die
   * Web-Audio-Synthese seines Rezepts (`SYNTH_FALLBACKS`) mit derselben Raumklang-Physik. Rückgabe: true = erklungen bzw. bewusst weggelassen.
   */
  playOrSynth(id: string, o?: PlayOpts): boolean {
    if (this.play(id, o)) return true;
    return this.synth(id, o);
  }

  /** Nur die Synthese eines Rezepts (Prüfungen, Safari) */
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
    const t = Math.max(c.currentTime, o.when ?? c.currentTime) + delay, rate = o.rate ?? 1, dur = r.dur / Math.max(0.3, rate);
    if (!this.noiseBuf) {
      const n = Math.round(c.sampleRate), b = c.createBuffer(1, n, c.sampleRate), ch = b.getChannelData(0);
      let s = 0x2468ace;
      for (let i = 0; i < n; i++) { s = (s * 1664525 + 1013904223) >>> 0; ch[i] = s / 2147483648 - 1; }
      this.noiseBuf = b;
    }
    const out = c.createGain(); out.gain.value = 0;
    const nodes: AudioNode[] = [out];
    let tail: AudioNode = out;
    if (cutoff > 0 && cutoff < 17000) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cutoff; tail.connect(lp); tail = lp; nodes.push(lp); }
    if (pan !== 0) { const p = c.createStereoPanner(); p.pan.value = pan; tail.connect(p); tail = p; nodes.push(p); }
    tail.connect(this.busIn(o.bus ?? 'sfx', !!o.inside));
    const srcs: AudioScheduledSourceNode[] = [];
    const noise = (from: number, to: number, f0: number, f1: number, q: number, g: number, attack = 0.012) => {
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(f0 * rate, from); bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1 * rate), to);
      const e = c.createGain(); e.gain.setValueAtTime(0.0001, from); e.gain.exponentialRampToValueAtTime(g, from + attack); e.gain.exponentialRampToValueAtTime(0.0001, to);
      src.connect(bp); bp.connect(e); e.connect(out); src.start(from); src.stop(to + 0.02);
      srcs.push(src); nodes.push(src, bp, e);
    };
    const tone = (from: number, f: number, tau: number, g: number, type: OscillatorType = 'sine') => {
      const osc = c.createOscillator(); osc.type = type; osc.frequency.value = f * rate;
      const e = c.createGain(); e.gain.setValueAtTime(g, from); e.gain.exponentialRampToValueAtTime(0.0001, from + tau);
      osc.connect(e); e.connect(out); osc.start(from); osc.stop(from + tau + 0.02);
      srcs.push(osc); nodes.push(osc, e);
    };
    out.gain.setValueAtTime(level, t);
    switch (r.kind) {
      case 'whoosh': noise(t, t + dur, r.f0, r.f1, r.q, 1, dur * 0.35); break;
      case 'spin': {
        const k = Math.max(1, Math.round((r.n ?? 4) * dur));
        for (let i = 0; i < k; i++) { const a = t + (dur * i) / k; noise(a, a + dur / k * 1.2, r.f0 * (1 + i * 0.08), r.f1, r.q, 0.85, 0.02); }
        break;
      }
      case 'metal': for (const [i, m] of (r.ring ?? [1]).entries()) tone(t, r.f0 * m, dur * (1 - i * 0.12), 0.35 / (1 + i * 0.6)); noise(t, t + 0.06, r.f1, r.f1 * 0.6, 2, 0.8, 0.002); break;
      case 'click': noise(t, t + 0.18, r.f1, r.f0, r.q, 0.35, 0.03); for (const [i, m] of (r.ring ?? [1]).entries()) tone(t + 0.15, r.f0 * m, 0.08 / (1 + i * 0.4), 0.5 / (1 + i)); noise(t + 0.15, t + 0.17, 6000, 4000, 1, 1.2, 0.001); break;
      case 'burst': {
        const k = r.n ?? 3;
        for (let i = 0; i < k; i++) noise(t + i * 0.012, t + i * 0.012 + 0.09, r.f0 + i * 180, r.f0 * 0.7, r.q, 0.9 - i * 0.05, 0.002);
        tone(t, 82, Math.min(dur, 0.45), 0.6);
        for (const [i, m] of (r.ring ?? []).entries()) tone(t, 610 * m, dur * 0.6, 0.18 / (1 + i));
        if (dur > 0.5) noise(t + 0.05, t + dur, 4200, 900, 0.8, 0.45, 0.05);
        break;
      }
      default: break;
    }
    const end = t + dur + 0.25;
    const lv: LiveVoice = { id, src: srcs[0] as AudioBufferSourceNode, nodes, end, level, loop: false };
    this.live.push(lv);
    srcs[srcs.length - 1].onended = () => this.drop(lv);
    this.stats.voices = this.live.length;
    return true;
  }
}

/** die eine Audio-Bank des Spiels */
export const bank = new AudioSampleBank();
