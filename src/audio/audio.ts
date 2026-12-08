// Klang-Engine: die Ereignis-Schnittstelle des Spiels (`audio.play('swing')`, `audio.kinoBegin(…)`, `audio.voiceLine(…)` …).
// Patch 4.93-Audio: Kontext, Busse, Mischpult, Raumklang, Unterdeck-Filter, Sidechain und alle Klangdateien gehören der EINEN zentralen
// `AudioSampleBank` (`AudioSampleBank.ts`). Jeder Effekt spielt zuerst sein Sample aus der Bank (gerendert von scripts/audio/build_audio_bank.py,
// Tabelle `SFX_CUES`); solange es noch nicht entschlüsselt ist (oder im Browser ohne Ogg), klingt die prozedurale Synthese unten als Rückfall.
// Musik in Schichten (ruhig, Spannung, Kampf), Umgebungsklang und Soundeffekte.
// 4.93A: die Kino-Endgame-Regie (Formen und Ultimates der ausgebauten Klassen) klingt über die mehrschichtige Kino-DSP (`kinoDsp.ts`,
// Rezepte in `kinoCues.ts`): feste Routing-Knoten, vier Schichten und die Stille-Senke vor dem Einschlag. Für diese Aktionen spielen die
// alten Einzelton-Auslöser nicht mehr (`kinoBegin`/`kinoImpact` statt `play('cineDrop' | 'impactCrack' | 'fistBarrage' | …)`).
// 4.93-Audio: dazu Sample-Schichten je Takt (Himmelsbruch, Spiral-Sog, Apex-Überladung), 55 ms Totenstille mit Sidechain (−22 dB in 15 ms),
// Sidechain über die Manga-Tusche-Frames und beim Einschlag Sub-Bass-Punch plus metallisches Klingen-Nachhallen.

import type { MusicSector } from '../data/musicTracks';
import { SONGS, type SongId } from './songs';
import { MusicDirector, type MusicContext, type NowPlaying } from './musicDirector';
import { smoothstep } from '../core/mathUtil';
import { clamp01 } from '../core/mathUtil';
import { KINO, KinoDsp, type KinoTimes } from './kinoDsp';
import { KINO_CUES } from './kinoCues';
import { CHARGE_BEATS, DIRECTOR_TIMELINES, SABRE_ULT, type DirectorActionId } from '../graphics/endgameDirector';
import { SABRE_MUSIC, SABRE_SOUNDS, SABRE_VOICES, sabreFormCry } from '../data/sabreForms';
import { MOCAP_SFX } from '../data/mocap496b';
import { BANK, bank, distanceGain, airCutoffHz, panFor, travelDelay, voiceText, VOICE_LINES, type BankVoice, type PlayOpts, type RangeProfile } from './AudioSampleBank';

export type Mood = 'menu' | 'sea' | 'harbor' | 'night' | 'battle' | 'boss' | 'victory';
export type Sfx =
  | 'punch' | 'boom' | 'broadside' | 'splash' | 'hit' | 'heavy' | 'swing' | 'clang' | 'parry' | 'hurt' | 'roll'
  | 'coin' | 'treasure' | 'ui' | 'uiBack' | 'dig' | 'roar' | 'sink' | 'crack' | 'level' | 'win' | 'quest' | 'eat'
  | 'fanfareRare' | 'fanfareEpic' | 'fanfareLegend' | 'victory' | 'switch'
  | 'bell' | 'horn' | 'foghorn' | 'thunder' | 'shard' | 'ko' | 'board' | 'sail' | 'whoosh' | 'crit' | 'cutin' | 'step'
  // 4.6C: prozeduraler Anime-Kampfklang (Zwischensequenz, Impact-Frame, Stil-Signaturen, Elemente, Klingen-Clash)
  | 'cineDrop' | 'impactCrack' | 'sheathClick' | 'cycloneWhine' | 'quakeRumble' | 'voidRumble' | 'fireRoar' | 'iceShatter' | 'thunderClap'
  | 'clash' | 'chase' | 'tidalRoar' | 'windHowl' | 'sunChoir' | 'moonChime' | 'ghostVolley' | 'bladeWave' | 'eruption'
  // 4.9: eigene Signaturen je Klasse und Element (Faust-Druckwelle, Klingen-Zischen, Feuer-Zischen, Blitz-Peitsche, Priester-Chor mit Glocken),
  // pfeifende Kanonenkugel und krachendes Holz beim Einschlag
  | 'fistQuake' | 'bladeHiss' | 'fireHiss' | 'whipCrack' | 'choirBell' | 'ballWhistle' | 'woodImpact';

/** Die Klänge des Anime-Kampfes (4.6C) – Prüfungen spielen jeden einmal ab */
export const ANIME_SFX: readonly Sfx[] = [
  'cineDrop', 'impactCrack', 'sheathClick', 'cycloneWhine', 'quakeRumble', 'voidRumble', 'fireRoar', 'iceShatter', 'thunderClap',
  'clash', 'chase', 'tidalRoar', 'windHowl', 'sunChoir', 'moonChime', 'ghostVolley', 'bladeWave', 'eruption',
  'fistQuake', 'bladeHiss', 'fireHiss', 'whipCrack', 'choirBell', 'ballWhistle', 'woodImpact',
];

/** Weltposition eines Klangs (y optional: sonst etwa Bodenhöhe beim Hörer) */
export interface SoundPos { x: number; y?: number; z: number }
export type Element = string;

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/** Umgebungsschichten (je 0 … 1): Meer, Wind, Regen, Stadt, Möwen, Tiefe; auf See dazu Wind in den Segeln, Bugwelle und knarzendes Schiffsholz */
interface Ambience { waves: number; wind: number; rain: number; town: number; gulls: number; deep: number; sailwind: number; bow: number; creak: number; harbor?: number }

/**
 * 4.93B-1-Overhaul: Windböen statt Wind-Schleife – Böen erst ab dieser Windstärke (0 … 1), Abstand (s) und Pegel; zwischen zwei Böen ist Ruhe
 */
export const GUST = Object.freeze({ from: 0.3, gap: 2.4, spread: 5.5, vol: 0.85 });

/** Effekte, die die Musik kurz absenken (Pegel, Haltezeit in s) */
const DUCK: Partial<Record<Sfx, [number, number]>> = {
  fanfareRare: [0.55, 1.2], fanfareEpic: [0.45, 1.8], fanfareLegend: [0.4, 2.4], victory: [0.4, 2.2], level: [0.6, 1.2], quest: [0.65, 0.9], win: [0.6, 1.0],
  ko: [0.45, 1.5], sink: [0.6, 1.2], thunder: [0.65, 0.8], horn: [0.6, 1.0], foghorn: [0.7, 2.6], bell: [0.7, 0.8], cutin: [0.55, 1.2], roar: [0.6, 1.0], shard: [0.75, 0.5],
  cineDrop: [0.3, 1.1], impactCrack: [0.4, 1.0], thunderClap: [0.5, 1.0], voidRumble: [0.55, 1.6], quakeRumble: [0.55, 1.6], tidalRoar: [0.6, 1.4],
  fireRoar: [0.65, 1.2], windHowl: [0.65, 1.2], sunChoir: [0.6, 1.4], moonChime: [0.6, 1.4], ghostVolley: [0.65, 0.8],
  fistQuake: [0.6, 1.2], whipCrack: [0.6, 0.9], choirBell: [0.65, 1.4],
};

/** Reglerstand für Einstellungsmenü und HUD */
export interface AudioPrefs { masterVolume: number; musicVolume: number; sfxVolume: number; ambienceVolume: number; voiceVolume: number; muted: boolean; muteWhenUnfocused: boolean }

/** laufende Schleife der Bank (null = noch nicht gestartet) */
type BankVoiceRef = import('./AudioSampleBank').BankVoice | null;

/**
 * Pegelausgleich je Stück (offline gemessen): ruhige Stücke etwas leiser als Kampf, aber alle gut hörbar.
 * Ziel-Effektivpegel etwa: Nacht 0,035 · See/Hafen 0,05 · Kampf/Boss 0,075–0,08 · Menü 0,05
 */
const SONG_TRIM: Partial<Record<SongId, number>> = { sea: 1.3, north: 1.35, ember: 1.3, harbor: 1.08, night: 0.97, abyss: 1.35, battle: 1.04, storm: 1.03, boss: 1.12, menu: 1.3, victory: 1.0 };

/**
 * Schichten (Stems) eines Stücks – laufen taktgenau nebeneinander und werden über GainNodes nach der
 * Bedrohung überblendet: Grund (Streicher, Bass) immer, Erkundung (Fidel, Flöte, Laute), Spannung
 * (Celli-Ostinato, Pauke) und Kampf (Taiko-Ensemble, Spiccato-Streicher, Blech, Chor, Becken).
 */
export type Stem = 'base' | 'explore' | 'tension' | 'combat';
const STEMS: Stem[] = ['base', 'explore', 'tension', 'combat'];
/** Pegelausgleich je Schicht (offline gemessen: Kampf etwa 5–6 dB über der Erkundung) */
const STEM_TRIM: Record<Stem, number> = { base: 1, explore: 1, tension: 0.9, combat: 0.66 };

/** Eine laufende Musikspur (zum Überblenden laufen zeitweise zwei) */
interface MusicPlayer {
  id: SongId; gain: GainNode; wet: GainNode; step: number; next: number; fading: boolean; endAt: number;
  /** je Schicht: Lautstärke (trocken + Hall) und drei Stereo-Plätze (links, Mitte, rechts) */
  stem: Record<Stem, GainNode>;
  stemWet: Record<Stem, GainNode>;
  bus: Record<Stem, [AudioNode, AudioNode, AudioNode]>;
  /** Kampfbeginn-Schlag am nächsten Taktanfang */
  sting: boolean;
  /** Zeitpunkt, bis zu dem eine Schicht noch hörbar ausklingt (danach wird sie nicht mehr geplant) */
  hot: Record<Stem, number>;
}

/**
 * Hörbarkeit je Klangart (4.93-Audio): zwei Reichweiten-Profile der Bank – Fußkampf 90 m, Kanonen/Explosionen/Ultimates 650 m – mit
 * quadratischer Entfernungsdämpfung und Luft-Tiefpass (`AudioSampleBank.distanceGain`/`airCutoffHz`); `range` verkürzt leise Klänge,
 * `cap` begrenzt gleichzeitige prozedurale Stimmen je Art.
 */
interface SpatialCat { profile: RangeProfile; range: number; cap: number }
const SPATIAL_CAT: Record<'near' | 'combat' | 'loud' | 'mid', SpatialCat> = {
  /** Schritte: halbe Fußkampf-Reichweite, höchstens 8 gleichzeitig */
  near: { profile: 'foot', range: 0.5, cap: 8 },
  /** Hiebe, Treffer, Paraden: 90 m */
  combat: { profile: 'foot', range: 1, cap: 10 },
  /** Kanonen, Explosionen, Einschläge, Untergang: 650 m */
  loud: { profile: 'naval', range: 1, cap: 14 },
  /** Element-Klänge, Feuer: 260 m */
  mid: { profile: 'naval', range: 0.4, cap: 10 },
};

/** Waffe der Spielfigur für den Hieb-Klang (Basis-Slots Phase 1) */
export type WeaponSound = 'saebel' | 'langschwert' | 'grossschwert' | 'dolch' | 'faust' | 'faji' | 'licht';

/**
 * Sample-Zuordnung eines Effekts der Engine (Kennung im Manifest der Audio-Bank, Pegel-/Tonhöhen-Faktor, zweite Schicht); `layer` = die
 * prozedurale Element-Farbe klingt leiser über dem Sample weiter (Elemente der Faji-Formen: ein Körper, viele Farben)
 */
interface SfxCue { id: string; gain?: number; rate?: number; also?: string; alsoGain?: number; layer?: boolean }

/**
 * Welche Samples der Audio-Bank die Effekte der Engine spielen (Patch 4.93-Audio). Fehlt ein Eintrag oder ist das Sample noch nicht da,
 * klingt die prozedurale Synthese. Schritte und Hiebe hängen zusätzlich an Untergrund bzw. Waffe (`cueFor`).
 */
export const SFX_CUES: Partial<Record<Sfx, SfxCue>> = {
  punch: { id: 'fist.impact' },
  heavy: { id: 'fist.bone' },
  hit: { id: 'blade.hit' },
  crit: { id: 'fist.finisher', gain: 0.8 },
  clang: { id: 'blade.parry', gain: 0.8 },
  parry: { id: 'blade.parry' },
  clash: { id: 'blade.parry', rate: 0.9 },
  bladeHiss: { id: 'blade.saber' },
  bladeWave: { id: 'blade.longsword' },
  fistQuake: { id: 'fist.shockwave' },
  impactCrack: { id: 'ult.subpunch', also: 'ult.ring', alsoGain: 0.7 },
  quakeRumble: { id: 'fist.shockwave', gain: 0.75 },
  // Formen I – X der Faji-Wirker und Priester (classVoices.ts): Elementar-Entladung bzw. Lichtrunen-Impuls, je Element gestimmt
  fireHiss: { id: 'magic.element', rate: 0.88, layer: true },
  iceShatter: { id: 'magic.element', rate: 1.18, layer: true },
  tidalRoar: { id: 'magic.element', rate: 0.94, layer: true },
  windHowl: { id: 'magic.element', rate: 1.04, layer: true },
  whipCrack: { id: 'magic.element', rate: 1.08, layer: true },
  voidRumble: { id: 'magic.element', rate: 0.8, layer: true },
  sunChoir: { id: 'magic.lightrune', layer: true },
  moonChime: { id: 'magic.lightrune', rate: 0.84, layer: true },
  choirBell: { id: 'magic.lightrune', layer: true },
  cineDrop: { id: 'ult.beat1' },
  boom: { id: 'ship.cannon' },
  broadside: { id: 'ship.broadside' },
  woodImpact: { id: 'ship.splinter' },
  splash: { id: 'sea.spray' },
  board: { id: 'ship.grapple', also: 'ship.rope', alsoGain: 0.8 },
  ui: { id: 'ui.click' },
  uiBack: { id: 'ui.back' },
  quest: { id: 'ui.quest' },
  level: { id: 'ui.levelup' },
};

/** Hieb-Klang je Waffe (Säbel-Zischen, Langschwert-Luftklinge, Großschwert-Koloss-Hieb, Dolch-Schnitt, Faust, Elementar-Entladung, Lichtrunen-Impuls) */
export const SWING_CUES: Readonly<Record<WeaponSound, SfxCue>> = Object.freeze({
  saebel: { id: 'blade.saber' },
  langschwert: { id: 'blade.longsword' },
  grossschwert: { id: 'blade.greatsword' },
  dolch: { id: 'blade.dagger' },
  faust: { id: 'blade.saber', rate: 0.74, gain: 0.8 },
  faji: { id: 'magic.element', gain: 0.55 },
  licht: { id: 'magic.lightrune', gain: 0.6 },
});

/** Waffen-Klang je Action-Stil der Klassen (Säbel, Doppelklingen = Dolch-Schnitte, Langklinge, Zweihänder, Fäuste, Faji, Priester) */
export function weaponForStyle(style: string): WeaponSound {
  switch (style) {
    case 'saebel': return 'saebel';
    case 'doppel': return 'dolch';
    case 'langklinge': return 'langschwert';
    case 'zweihaender': return 'grossschwert';
    case 'sturmfaust': case 'erdspalter': return 'faust';
    case 'priester': return 'licht';
    default: return 'faji';
  }
}

/** Klänge einer Klasse (werden beim Klassenwechsel im eigenen Speicher-Bereich vorgeladen, die der alten Klasse freigegeben) */
export function classSounds(style: string): string[] {
  const w = weaponForStyle(style);
  const ult = ['ult.beat1', 'ult.beat2', 'ult.beat3', 'ult.subpunch', 'ult.ring'];
  if (w === 'faust') return ['fist.impact', 'fist.bone', 'fist.finisher', 'fist.shockwave', 'blade.saber', ...ult, style === 'erdspalter' ? 'ult.erdspalter' : 'ult.himmelssturz'];
  if (w === 'faji' || w === 'licht') return [SWING_CUES[w].id, 'magic.element', ...ult];
  // 4.93B-1: das Säbel-Kit (zwölf Klänge und die Sprachzeile des Ultimates) lädt nur, wenn die Klasse Säbel ist
  if (style === 'saebel') return [SWING_CUES[w].id, 'blade.hit', 'blade.parry', 'ult.subpunch', 'ult.ring', ...SABRE_SOUNDS, SABRE_MUSIC, ...SABRE_VOICES.map((v) => `voice.${v}`)];
  return [SWING_CUES[w].id, 'blade.hit', 'blade.parry', ...ult];
}

/**
 * 4.93B-1: Säbel-Formen – Klang beim Start (Bewegung) und im Treffermoment (Kennungen des Säbel-Kits; die Kino-DSP legt ihre vier Schichten
 * darunter). Die Gezeiten-Parade klirrt erst beim Konter (`sabre_parry_clang` aus der Welt).
 */
export const SABRE_FORM_SFX: readonly { start: string; hit: string }[] = Object.freeze([
  { start: 'sabre_combo_2', hit: 'sabre_combo_5' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_combo_6' },
  { start: 'sabre_tornado_spin', hit: 'sabre_combo_3' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_combo_5' },
  { start: 'sabre_combo_1', hit: 'sabre_combo_6' },
  { start: 'sabre_tornado_spin', hit: 'sabre_combo_6' },
  { start: 'sabre_draw', hit: 'sabre_combo_2' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_ult_slash_burst' },
  { start: 'sabre_combo_4', hit: 'sabre_combo_6' },
  { start: 'sabre_combo_3', hit: 'sabre_ult_slash_burst' },
]);

/** Schritt-Klang je Untergrund (nasses Holzdeck, Inselsand, Pflaster) */
export const STEP_CUES: Readonly<Record<'holz' | 'sand' | 'stein', string>> = Object.freeze({ holz: 'step.wood', sand: 'step.sand', stein: 'step.stone' });

/** Tonhöhe der Elementar-Entladung je Element (eine Aufnahme, je Element anders gestimmt) */
const ELEMENT_RATE: Partial<Record<string, number>> = { blitz: 1.08, feuer: 0.88, flamme: 0.88, eis: 1.18, frost: 1.18, erde: 0.76, schatten: 0.82, wasser: 0.94, flut: 0.94, sturm: 1.04, wind: 1.04, gift: 0.9, geist: 0.8 };

/** Kino-Signatur des Ultimate-Einschlags (zusätzlich zu Sub-Bass-Punch und Klingen-Nachhall) und der Kampfruf der Spielfigur */
const ULT_SIGNATURE: Partial<Record<string, { impact: string; cry: string }>> = {
  // 4.93B-1: im siebten Schnitt der Sturm-Ausfallstoß-Klang; die aufbrechenden Wunden klingen beim Klick der Scheide (`kinoBegin`)
  'saebel.u': { impact: 'sabre_combo_6', cry: 'cry_sturmflut' },
  'erdspalter.u': { impact: 'ult.erdspalter', cry: 'cry_weltenbrecher' },
  'kosmos.u': { impact: 'ult.himmelssturz', cry: 'cry_himmelssturz' },
  'sturmfaust.u': { impact: 'fist.shockwave', cry: 'cry_sturmfaust' },
};

const CAT_OF: Partial<Record<Sfx, keyof typeof SPATIAL_CAT>> = {
  step: 'near', swing: 'combat', hit: 'combat', punch: 'combat', heavy: 'combat', clang: 'combat', parry: 'combat', crit: 'combat',
  roll: 'combat', whoosh: 'combat', crack: 'combat', hurt: 'combat', clash: 'combat', chase: 'combat', bladeWave: 'combat', sheathClick: 'combat',
  eruption: 'mid', impactCrack: 'loud', thunderClap: 'loud', quakeRumble: 'loud', voidRumble: 'loud', tidalRoar: 'loud', ghostVolley: 'loud', iceShatter: 'loud',
  boom: 'loud', broadside: 'loud', sink: 'loud', splash: 'loud', roar: 'loud', thunder: 'loud', horn: 'loud', foghorn: 'loud', bell: 'loud',
  fistQuake: 'loud', whipCrack: 'loud', woodImpact: 'loud', bladeHiss: 'combat', fireHiss: 'mid', choirBell: 'mid', ballWhistle: 'mid',
};

/** Untergrund für Schritte (setzt das Spiel je nach Ort) */
export type Surface = 'sand' | 'holz' | 'stein';

/** Lautstärken aus den Einstellungen (0 … 1) */
export interface Volumes { master: number; music: number; sfx: number; ambient: number; voice: number }

class AudioEngine {
  /** Patch 4.93-Audio: Kontext und Busse gehören der zentralen Audio-Bank (kein zweiter Kontext, kein zweiter Mischer) */
  readonly bank = bank;
  get ctx(): AudioContext | null { return bank.ctx; }
  private get musicBus(): GainNode { return bank.bus!.music; }
  private get sfxBus(): GainNode { return bank.bus!.sfx; }
  private get ambBus(): GainNode { return bank.bus!.ambience; }
  /** 4.93A: Kino-DSP (vier Schichten je Regie-Aktion auf festen Knoten) */
  readonly kino = new KinoDsp();
  private send!: GainNode;
  private noiseBuf!: AudioBuffer;
  /** Klang-Graph der Engine (Hall, Musik-Hall, Umgebung, MusicDirector) steht */
  private built = false;
  private vols: Volumes = { master: 0.8, music: 0.7, sfx: 0.8, ambient: 0.6, voice: 0.8 };
  private throttle: Record<string, number> = {};
  // Umgebung
  private amb: Record<Exclude<keyof Ambience, 'wind' | 'sailwind' | 'harbor'>, { g: GainNode; f?: BiquadFilterNode }> | null = null;
  private ambTarget: Ambience = { waves: 0.6, wind: 0.2, rain: 0, town: 0, gulls: 0.3, deep: 0, sailwind: 0, bow: 0, creak: 0 };
  private gullT = 2;
  private creakT = 3;
  /**
   * 4.93-Audio: Schleifen der Bank (Wellen, Rumpf-Grollen im Unterdeck). 4.93B-1-Overhaul: der Meereswind ist KEINE Schleife mehr – er lief
   * selbst im Menü und in der Klassenvorschau mit mindestens 35 % Pegel als Dauer-Rauschen („Staubsauger“); jetzt einzelne Böen (`amb.gust`),
   * nur bei echtem Wind und nie im Menü
   */
  private beds: { waves: BankVoiceRef; hull: BankVoiceRef; harbor: BankVoiceRef } = { waves: null, hull: null, harbor: null };
  private gustT = 1.5;
  /** gespielte Böen (Prüfungen) */
  gusts = 0;
  // Musik: mehrere Spuren gleichzeitig, damit Stücke weich ineinander überblenden
  private mood: Mood = 'menu';
  private players: MusicPlayer[] = [];
  /** 4.7D: der Prolog-Soundtrack (audio/prologueScore.ts) läuft: Datei- und Stimmungsmusik schweigen, solange er spielt */
  private pro = { on: false };
  /** 4.7D: Umgebungsklang der Prolog-Regie (über dem des Spiels); `fast` = schnelle Übergänge (absolute Stille) */
  private ambLock: Ambience | null = null;
  private ambFast = false;
  private wantSong: SongId = 'menu';
  private songSince = 0;
  private layerTension = 0;
  private verb!: GainNode;
  private musicMix!: GainNode;
  /** Ende-Zeiten laufender räumlicher Klänge je Art (Stimmenbegrenzung) */
  private voices: Record<string, number[]> = {};
  // Varianz: Tonhöhe und Pegel des gerade gespielten Effekts, zuletzt gewählte Variante je Effekt
  private pitch = 1;
  private gainVar = 1;
  private lastPick: Record<string, number> = {};
  /** Untergrund für Schritte */
  surface: Surface = 'sand';
  /** 4.93-Audio: Waffe der Spielfigur (Hieb-Klang der eigenen Auto-Angriffe) */
  weapon: WeaponSound = 'saebel';
  // Adaptive Musik: geglättete Bedrohung (schnell rein, langsam raus), Seeschlacht-Klangfarbe, sparsamer Modus
  private threatRaw = 0;
  private threatS = 0;
  private threatHold = 0;
  private naval = false;
  private lite = false;
  private stingT = 0;
  /** Räumlicher Eingang des gerade gespielten prozeduralen Effekts – tone()/noise() hängen sich daran */
  private spatialOut: AudioNode | null = null;

  /** Beim ersten Tippen/Tastendruck starten (Browser verlangen eine Nutzeraktion) – die Bank gibt den Kontext frei */
  attachUnlock() {
    bank.attachUnlock(() => this.unlock());
    // Fenster ohne Fokus (anderes Fenster im Vordergrund) zählt wie ein versteckter Tab
    addEventListener('blur', () => this.setFocused(false));
    addEventListener('focus', () => this.setFocused(!document.hidden));
  }

  unlock() {
    const c = bank.ensureContext();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (this.built) return;
    this.built = true;
    // Dateimusik (Orchester-Stems und Themen, `musicDirector.ts`, Puffer aus der Bank); bleibt sie aus, spielt die prozedurale Musik unten
    this.director = new MusicDirector(c, this.musicBus, {
      onTrack: (n) => { this.nowPlaying = n; for (const f of this.trackListeners) f(n); },
      onSector: (s, p) => { for (const f of this.sectorListeners) f(s, p); },
    });
    this.director.setLite(this.lite);
    // 4.93A: Kino-DSP am Effekt-Bus (alle Knoten einmal, danach nur noch Automationen) – einen Moment nach dem ersten Klick, damit dessen
    // Bild nicht stockt; ein Fehler dort (alter Browser ohne Sättigungs- oder Panorama-Knoten) nimmt nur den Kino-Klang weg
    setTimeout(() => {
      try { this.kino.init(c, this.sfxBus, this.lite ? KINO.voicesLite : KINO.voices); } catch (e) { console.warn('Kino-DSP nicht verfügbar', e); }
    }, 250);
    // Hall: Echo mit Tiefpass (klingt wie ein Holzschiff unter freiem Himmel)
    const dl = c.createDelay(1); dl.delayTime.value = 0.13;
    const fb = c.createGain(); fb.gain.value = 0.32;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900;
    dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.sfxBus);
    const dl2 = c.createDelay(1); dl2.delayTime.value = 0.29;
    const fb2 = c.createGain(); fb2.gain.value = 0.22;
    dl2.connect(fb2); fb2.connect(dl2); fb2.connect(lp);
    this.send = c.createGain(); this.send.gain.value = 0.5; this.send.connect(dl); this.send.connect(dl2);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    setTimeout(() => this.prewarm(), 800);
    // Großer Hall für die Musik (erzeugte Raumantwort: wie ein Orchester in einer weiten Halle)
    const conv = c.createConvolver();
    conv.buffer = this.impulse(3.2, 2.6);
    // Pegel des Orchesters: die gefilterten Stimmen sind leise, hier werden sie auf Spielniveau angehoben
    this.musicMix = c.createGain(); this.musicMix.gain.value = 1.4; this.musicMix.connect(this.musicBus);
    const wet = c.createGain(); wet.gain.value = 0.55;
    this.verb = c.createGain();
    this.verb.connect(conv); conv.connect(wet); wet.connect(this.musicMix);
    this.buildAmbience();
    this.applyVolumes();
  }

  /** Stereo-Raumantwort aus abklingendem Rauschen */
  private impulse(sec: number, decay: number): AudioBuffer {
    const c = this.ctx!;
    const n = Math.round(c.sampleRate * sec);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) {
        const t = i / n;
        // frühe Reflexionen etwas dichter, dann weicher Nachhall
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < c.sampleRate * 0.02 ? 0.5 : 1);
      }
    }
    return b;
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  setVolumes(v: Volumes) { this.vols = { ...v }; this.applyVolumes(); }

  // ---------- Regler und Hooks (Einstellungsmenü, HUD) ----------

  /** Dateimusik (Orchester-Stems) und ihr Zustand */
  director: MusicDirector | null = null;
  private nowPlaying: NowPlaying | null = null;
  private trackListeners: ((n: NowPlaying | null) => void)[] = [];
  private sectorListeners: ((s: MusicSector, prev: MusicSector) => void)[] = [];
  private prefListeners: ((p: AudioPrefs) => void)[] = [];
  private focused = true;
  private mute = true;

  get masterVolume() { return this.vols.master; }
  set masterVolume(v: number) { this.setVolume('master', v); }
  get musicVolume() { return this.vols.music; }
  set musicVolume(v: number) { this.setVolume('music', v); }
  get sfxVolume() { return this.vols.sfx; }
  set sfxVolume(v: number) { this.setVolume('sfx', v); }
  get ambienceVolume() { return this.vols.ambient; }
  set ambienceVolume(v: number) { this.setVolume('ambient', v); }
  /** 4.93-Audio: Stimmen (Kampfrufe, Crew-Rufe, Waffenmeister Konrad) */
  get voiceVolume() { return this.vols.voice; }
  set voiceVolume(v: number) { this.setVolume('voice', v); }
  /** 4.93-Audio: Stumm-Schalter des Mischpults (alle Klänge aus, Regler bleiben stehen) */
  get muted() { return this.muteAll; }
  set muted(v: boolean) { if (v === this.muteAll) return; this.muteAll = v; this.applyVolumes(); this.emitPrefs(); }
  private muteAll = false;
  /** Beim Verlassen des Fensters oder Tabs den Klang anhalten (Standard: an) */
  get muteWhenUnfocused() { return this.mute; }
  set muteWhenUnfocused(v: boolean) { if (v === this.mute) return; this.mute = v; this.applyFocus(); this.emitPrefs(); }
  /** Titel des laufenden Musikstücks (leer, solange nur die prozedurale Musik oder keine spielt) */
  get currentTrackTitle(): string { return this.nowPlaying?.title ?? ''; }
  get currentTrack(): NowPlaying | null { return this.nowPlaying; }
  get prefs(): AudioPrefs {
    return { masterVolume: this.vols.master, musicVolume: this.vols.music, sfxVolume: this.vols.sfx, ambienceVolume: this.vols.ambient, voiceVolume: this.vols.voice, muted: this.muteAll, muteWhenUnfocused: this.mute };
  }
  /** Wechsel des Musikstücks (null: keine Dateimusik) */
  onTrackChange(f: (n: NowPlaying | null) => void) { this.trackListeners.push(f); }
  /** Wechsel der Sektor-Färbung der Musik (Überqueren einer Grenze) */
  onSectorChange(f: (s: MusicSector, prev: MusicSector) => void) { this.sectorListeners.push(f); }
  /** Ein Regler wurde über die Schnittstelle verstellt (das Spiel speichert ihn in den Einstellungen) */
  onPrefsChange(f: (p: AudioPrefs) => void) { this.prefListeners.push(f); }
  /** Gerade gewählte Musik-Lage vom Spiel (jedes Bild) */
  setMusicContext(c: MusicContext) { this.musicCtx = c; }
  private musicCtx: MusicContext | null = null;
  private fileSince = 0;

  private setVolume(k: keyof Volumes, v: number) {
    const x = clamp01(Number.isFinite(v) ? v : 0);
    if (x === this.vols[k]) return;
    this.vols[k] = x;
    this.applyVolumes();
    this.emitPrefs();
  }
  private emitPrefs() { const p = this.prefs; for (const f of this.prefListeners) f(p); }

  /** Tab oder Fenster hat den Fokus verloren oder wieder (mit „Stumm bei Fokusverlust“ wird der Klang angehalten) */
  setFocused(f: boolean) { this.focused = f; this.applyFocus(); }
  private applyFocus() { bank.suspend(!this.focused && this.mute); }

  /** Mischpult der Bank: Gesamt, Musik, Effekte, Umgebung, Stimmen und Stumm-Schalter */
  private applyVolumes() { bank.setMix(this.vols, this.muteAll); }

  /** Bei verstecktem Tab alles leise (Browser können das Fortsetzen ablehnen – dann beim nächsten Tippen erneut) */
  suspend(s: boolean) { bank.suspend(s); }

  /** 2D-Hörer (ohne Kamera): bleibt für ältere Aufrufer; Abstände kommen über `setEars`, Richtung über `setListener3D` */
  setListener(_x: number, _z: number, _yaw: number) { /* Bank: setEars + setListener3D */ }

  /** „Ohren“: Punkt, ab dem die Entfernung zählt (die Spielfigur – sonst wären eigene Schritte zu leise) */
  setEars(x: number, y: number, z: number) { this.ears.x = x; this.ears.y = y; this.ears.z = z; this.pushListener(); }
  private readonly ears = { x: 0, y: 0, z: 0 };
  private readonly cam = { x: 0, z: 0, fx: 0, fz: 1 };
  private pushListener() { bank.setListener(this.ears.x, this.ears.y, this.ears.z, this.cam.x, this.cam.z, this.cam.fx, this.cam.fz); }

  /** Sparsamer Modus (Handy, niedrige Grafikstufen): weniger Stimmen im Orchester */
  setLite(v: boolean) { this.lite = v; this.director?.setLite(v); }

  /**
   * Hörer-Richtung: Kamera-Position und Blickrichtung (links/rechts passt zum Bild); die Entfernung zählt ab den Ohren (`setEars`).
   * 4.93-Audio: Stereo über `StereoPannerNode` der Bank statt HRTF-Panner (gleich für Samples und prozedurale Klänge).
   */
  setListener3D(x: number, _y: number, z: number, fx: number, _fy: number, fz: number) {
    this.cam.x = x; this.cam.z = z; this.cam.fx = fx; this.cam.fz = fz;
    this.pushListener();
  }

  /**
   * Räumlichen Eingang für einen prozeduralen Klang an Weltposition at anlegen; null = zu leise/zu weit weg oder zu viele Stimmen.
   * Gleiche Physik wie die Samples der Bank: quadratische Entfernungsdämpfung bis zum Rand der Reichweite (Fußkampf 90 m, See 650 m),
   * Luft-Tiefpass nach Abstand, Panorama aus der Kamera-Richtung, auf See die Laufzeit des Schalls.
   */
  private spatial(at: SoundPos, vol: number, cat: SpatialCat, catKey: string, dur = 0.5): AudioNode | null {
    const c = this.ctx!;
    const d = bank.distanceTo(at);
    const g = distanceGain(d, cat.profile, cat.range);
    if (vol * g < 0.012) return null;
    // Stimmen begrenzen: laufende zählen, bei vollem Kontingent fällt der neue (leise) Klang weg
    const t = c.currentTime;
    const list = (this.voices[catKey] ??= []);
    let n = 0;
    for (let i = 0; i < list.length; i++) if (list[i] > t) list[n++] = list[i];
    list.length = n;
    if (n >= cat.cap && vol * g < 0.5) return null;
    list.push(t + dur);
    const gain = c.createGain(); gain.gain.value = g;
    let tail: AudioNode = gain;
    let head: AudioNode = gain;
    if (d > BANK.nearRef[cat.profile] * 2) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
      lp.frequency.value = airCutoffHz(d, cat.profile, cat.range);
      lp.connect(gain); head = lp;
    }
    const pan = panFor(at.x - this.cam.x, at.z - this.cam.z, this.cam.fx, this.cam.fz);
    if (pan !== 0) { const p = c.createStereoPanner(); p.pan.value = pan; tail.connect(p); tail = p; }
    const delay = travelDelay(d, cat.profile);
    if (delay > 0.001) { const dl = c.createDelay(BANK.delayMax + 0.1); dl.delayTime.value = delay; tail.connect(dl); tail = dl; }
    tail.connect(this.sfxBus);
    return head;
  }

  // ---------- Umgebung ----------

  private loopNoise(type: BiquadFilterType, freq: number, q = 1) {
    const c = this.ctx!;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(this.ambBus);
    s.start(0, Math.random() * 1.5);
    return { g, f };
  }

  private buildAmbience() {
    const c = this.ctx!;
    const waves = this.loopNoise('lowpass', 420);
    // Wellen rollen langsam an und ab
    const lfo = c.createOscillator(); lfo.frequency.value = 0.11;
    const lg = c.createGain(); lg.gain.value = 0.35;
    const wg = c.createGain(); wg.gain.value = 1;
    waves.g.disconnect(); waves.g.connect(wg); wg.connect(this.ambBus);
    lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    // 4.93B-1-Overhaul: kein Wind-Rauschband mehr (Böen über `gust`)
    const rain = this.loopNoise('highpass', 2600, 0.3);
    const town = this.loopNoise('bandpass', 380, 1.4);
    const deep = this.loopNoise('lowpass', 90);
    const gulls = { g: c.createGain() };
    gulls.g.gain.value = 0; gulls.g.connect(this.ambBus);
    // Bugwelle: Rauschen der Gischt am Steven, wächst mit der Fahrt
    const bow = this.loopNoise('bandpass', 1500, 0.55);
    const creak = { g: c.createGain() };
    creak.g.gain.value = 0; creak.g.connect(this.ambBus);
    this.amb = { waves, rain, town, gulls, deep, bow, creak };
  }

  setAmbience(a: Partial<Ambience>) { Object.assign(this.ambTarget, a); }

  private updateAmbience(dt: number) {
    if (!this.amb || !this.ctx) return;
    const t = this.ctx.currentTime;
    // 4.7D: die Prolog-Regie gibt den Umgebungsklang vor (absolute Stille: in 50 ms auf null)
    const a = this.ambLock ?? this.ambTarget;
    const q = this.ambFast ? 0.05 : 1;
    // 4.93-Audio: Wellen und Meereswind als Schleifen der Bank (gerendert), sobald entschlüsselt; bis dahin die Rauschbänder
    this.bedT -= dt;
    if (this.bedT <= 0) {
      // 4.9.6c: solange ein Bett fehlt (Kontext erst nach dem ersten Klick, Puffer noch nicht entschlüsselt), alle 0,4 s erneut versuchen
      this.bedT = this.beds.waves && this.beds.hull && (this.beds.harbor || !((a.harbor ?? 0) > 0.01)) ? 1.5 : 0.4;
      if (!this.beds.waves) this.beds.waves = bank.start('amb.waves', { vol: 0, organic: false });
      if (!this.beds.hull) this.beds.hull = bank.start('amb.hull', { vol: 1, organic: false, inside: true });
      // 4.9.6b: Hafen-Atmosphäre als nahtlose Schleife unter Musik und Effekten (Pegel folgt der Nähe zum Hafen, im Menü und Editor gedämpft)
      if (!this.beds.harbor && (a.harbor ?? 0) > 0.01) this.beds.harbor = bank.start(MOCAP_SFX.ambience, { vol: 0, organic: false });
    }
    this.beds.harbor?.setGain(a.harbor ?? 0, 0.8 * q);
    const sw = !!this.beds.waves;
    this.beds.waves?.setGain(a.waves, 0.5 * q);
    this.amb.waves.g.gain.setTargetAtTime(sw ? 0 : 0.09 * a.waves, t, 0.4 * q);
    // 4.93B-1-Overhaul: Wind nur als einzelne Böen (Stärke = Wetter-Wind, auf Fahrt dazu der Wind in den Segeln); unter `GUST.from` still
    this.gustT -= dt;
    if (this.gustT <= 0) {
      const w = Math.max(a.wind, a.sailwind * 0.9);
      this.gustT = GUST.gap + Math.random() * GUST.spread / (0.3 + w);
      if (w > GUST.from && !this.ambFast) this.gust(GUST.vol * (w - GUST.from) / (1 - GUST.from));
    }
    this.amb.rain.g.gain.setTargetAtTime(0.05 * a.rain, t, 0.8 * q);
    this.amb.town.g.gain.setTargetAtTime(0.035 * a.town, t, 0.8 * q);
    this.amb.deep.g.gain.setTargetAtTime(0.25 * a.deep, t, 1 * q);
    this.amb.bow.g.gain.setTargetAtTime(0.1 * a.bow * a.bow, t, 0.5 * q);
    // knarzendes Schiffsholz bei Seegang und Krängung: je stärker, desto öfter – im Unterdeck öfter und nah (Rumpf trägt den Klang)
    const inside = bank.interior > 0.5;
    const creak = inside ? Math.max(a.creak, 0.55) : a.creak;
    this.creakT -= dt;
    if (this.creakT <= 0) {
      this.creakT = 1.2 + Math.random() * 3.5 / (0.25 + creak);
      if (Math.random() < creak && !bank.play('amb.creak', { vol: inside ? 1.2 : 0.8, inside, pan: Math.random() * 1.4 - 0.7 })) this.creakWood();
    }
    // Möwen und Stadtrufe
    this.gullT -= dt;
    if (this.gullT <= 0) {
      this.gullT = 3 + Math.random() * 7;
      if (Math.random() < a.gulls && !bank.play('amb.gull', { vol: 0.6 + 0.4 * Math.random(), pan: Math.random() * 1.6 - 0.8 })) this.gull();
      if (Math.random() < a.town * 0.6) this.townCall();
    }
  }
  private bedT = 0;

  /** eine Windböe (2,5 – 4 s, Pfeifen in den Wanten): Sample der Bank, sonst ein weich an- und abschwellender Luftstoß – nie eine Schleife */
  private gust(v: number) {
    this.gusts++;
    if (bank.play('amb.gust', { vol: v, pan: Math.random() * 1.4 - 0.7 }) || !this.running) return;
    const c = this.ctx!, t = c.currentTime, d = 1.8;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(620, t + d * 0.5); f.frequency.linearRampToValueAtTime(420, t + d);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.035 * v, t + d * 0.45); g.gain.linearRampToValueAtTime(0, t + d);
    const p = c.createStereoPanner(); p.pan.value = Math.random() * 1.2 - 0.6;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.ambBus);
    s.start(t, Math.random() * 0.1); s.stop(t + d + 0.02);
    s.onended = () => { for (const n of [s, f, g, p]) { try { n.disconnect(); } catch { /* weg */ } } };
  }

  private gull() {
    const c = this.ctx!;
    const t = c.currentTime;
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), g = c.createGain();
      const t0 = t + i * (0.18 + Math.random() * 0.1);
      const f = 1400 + Math.random() * 500;
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t0);
      o.frequency.exponentialRampToValueAtTime(f * 1.5, t0 + 0.06);
      o.frequency.exponentialRampToValueAtTime(f * 0.7, t0 + 0.22);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.03, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
      const p = c.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8;
      o.connect(g); g.connect(p); p.connect(this.ambBus);
      const s = c.createGain(); s.gain.value = 0.3; g.connect(s); s.connect(this.send);
      o.start(t0); o.stop(t0 + 0.3);
    }
  }

  /** Knarzen von Schiffsholz: tiefes, gedehntes Reiben mit schwankender Tonhöhe, links oder rechts im Rumpf */
  private creakWood() {
    const c = this.ctx!;
    const t = c.currentTime;
    const dur = 0.5 + Math.random() * 0.9;
    const f0 = 62 + Math.random() * 70;
    const o = c.createOscillator(), f = c.createBiquadFilter(), v = c.createGain(), p = c.createStereoPanner();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.8 + Math.random() * 0.5), t + dur);
    // Reibung: schnelle, unregelmäßige Schwankung
    const w = c.createOscillator(), wg = c.createGain();
    w.frequency.value = 17 + Math.random() * 13; wg.gain.value = f0 * 0.08;
    w.connect(wg); wg.connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = 260 + Math.random() * 380; f.Q.value = 7;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(0.09, t + dur * 0.35);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    p.pan.value = Math.random() * 1.4 - 0.7;
    o.connect(f); f.connect(v); v.connect(p); p.connect(this.amb!.creak.g);
    this.amb!.creak.g.gain.setTargetAtTime(1, t, 0.05);
    o.start(t); w.start(t); o.stop(t + dur + 0.05); w.stop(t + dur + 0.05);
  }

  private townCall() {
    // Ferne Glocke oder Hammerschlag aus der Stadt
    const c = this.ctx!;
    const t = c.currentTime;
    if (Math.random() < 0.5) this.tone(mtof(76 + Math.floor(Math.random() * 3) * 2), t, 1.2, 'sine', 0.015, 0.6, 0, 0.005, this.ambBus);
    else for (let i = 0; i < 3; i++) this.tone(1800, t + i * 0.32, 0.08, 'square', 0.008, 0.4, 900, 0.002, this.ambBus);
  }

  // ---------- Bausteine ----------

  private tone(f: number, t: number, dur: number, type: OscillatorType, g: number, send = 0.25, f2 = 0, atk = 0.008, bus?: AudioNode, pan = 0) {
    const c = this.ctx!;
    const o = c.createOscillator(), v = c.createGain();
    // Varianz: höher = kürzer (wie ein schneller abgespieltes Sample), Pegel leicht gestreut
    const pk = this.pitch;
    f *= pk; if (f2) f2 *= pk; dur /= pk; g *= this.gainVar;
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(Math.max(0.0002, g), t + atk);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v);
    let out: AudioNode = v;
    if (pan && !this.spatialOut) { const p = c.createStereoPanner(); p.pan.value = pan; v.connect(p); out = p; }
    out.connect(bus ?? this.spatialOut ?? this.sfxBus);
    if (send) { const s = c.createGain(); s.gain.value = send; v.connect(s); s.connect(this.send); }
    o.start(t); o.stop(t + dur + 0.05);
  }

  private noise(t: number, dur: number, g: number, freq: number, type: BiquadFilterType, bus?: AudioNode, pan = 0, sweep = 0) {
    const c = this.ctx!;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain();
    const pk = this.pitch;
    freq *= pk; if (sweep) sweep *= pk; dur /= pk; g *= this.gainVar;
    s.buffer = this.noiseBuf;
    f.type = type; f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    v.gain.setValueAtTime(g, t);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(v);
    let out: AudioNode = v;
    if (pan && !this.spatialOut) { const p = c.createStereoPanner(); p.pan.value = pan; v.connect(p); out = p; }
    out.connect(bus ?? this.spatialOut ?? this.sfxBus);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  /** Akkordeon-Ton (zwei verstimmte Sägezähne) */
  private squeeze(m: number, t: number, d: number, g: number, bus: AudioNode, bright = 1500) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.frequency.value = bright;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.03);
    v.gain.setValueAtTime(g, t + d * 0.7);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    for (const det of [-7, 7]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.05);
    }
    f.connect(v); v.connect(bus);
    const s = c.createGain(); s.gain.value = 0.25; v.connect(s); s.connect(this.send);
  }

  /** Flöte mit leichtem Vibrato */
  private flute(m: number, t: number, d: number, g: number, bus: AudioNode) {
    const c = this.ctx!;
    const o = c.createOscillator(), v = c.createGain(), vib = c.createOscillator(), vg = c.createGain();
    o.type = 'sine'; o.frequency.value = mtof(m);
    vib.frequency.value = 5.5; vg.gain.value = mtof(m) * 0.012;
    vib.connect(vg); vg.connect(o.frequency);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.08);
    v.gain.setValueAtTime(g, t + d * 0.6);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(v); v.connect(bus);
    const s = c.createGain(); s.gain.value = 0.45; v.connect(s); s.connect(this.send);
    o.start(t); vib.start(t); o.stop(t + d + 0.05); vib.stop(t + d + 0.05);
  }

  /** Blechbläser-Stoß mit Filterhüllkurve */
  private brass(m: number, t: number, d: number, g: number, bus: AudioNode) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(400, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.06);
    f.frequency.exponentialRampToValueAtTime(700, t + d);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.03);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    for (const det of [-5, 4]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.05);
    }
    f.connect(v); v.connect(bus);
    const s = c.createGain(); s.gain.value = 0.3; v.connect(s); s.connect(this.send);
  }

  private ok(k: string, gap: number) {
    if (!this.running) return false;
    const t = this.ctx!.currentTime;
    if (t - (this.throttle[k] ?? -9) < gap) return false;
    this.throttle[k] = t;
    return true;
  }

  // ---------- Soundeffekte ----------

  /**
   * Klänge vorwärmen: jeden wichtigen Effekt einmal fast lautlos abspielen, damit Filter, Hüllkurven und Rauschpuffer
   * schon im Speicher sind (verhindert das Stocken beim ersten Treffer, Schuss oder Fanfarenklang). Verteilt über
   * viele Bilder, damit es selbst nichts verursacht. Läuft einmal, sobald der Browser Klang erlaubt.
   */
  prewarm() {
    if (this.warmed) return;
    // der Browser startet den Klang manchmal erst einen Moment nach dem ersten Tippen
    if (!this.running) { if (this.warmTries++ < 10) setTimeout(() => this.prewarm(), 500); return; }
    this.warmed = true;
    const list: Sfx[] = ['punch', 'hit', 'heavy', 'swing', 'clang', 'parry', 'hurt', 'roll', 'step', 'whoosh', 'crit', 'boom', 'broadside', 'splash', 'crack', 'coin', 'shard', 'ui', 'uiBack',
      'level', 'win', 'quest', 'cutin', 'bell', 'horn', 'foghorn', 'board', 'sail', 'sink', 'roar', 'thunder', 'eat', 'switch', 'fanfareRare', 'fanfareEpic', 'fanfareLegend', 'victory',
      ...ANIME_SFX];
    let i = 0;
    const next = () => {
      if (i >= list.length) return;
      try { this.play(list[i++], 0.0001); } catch { /* ein Klang darf das Vorwärmen nicht stoppen */ }
      setTimeout(next, 35);
    };
    setTimeout(next, 400);
  }

  private warmed = false;
  private warmTries = 0;

  /**
   * Effekt abspielen; at = Weltposition für Lautstärke nach Entfernung und Stereo. 4.93-Audio: zuerst das Sample der Audio-Bank
   * (`SFX_CUES`, Schritte nach Untergrund, Hiebe nach Waffe – `weapon` setzt die Waffe eines bestimmten Hiebs, sonst die der Spielfigur),
   * sonst die prozedurale Synthese.
   */
  /**
   * 4.9.6b: eigene Aufnahme der Spielfigur (Dash, Hieb am Schwung-Scheitel, schwerer Treffer, Magie) – räumlich wie Kampfklänge, leichte
   * Tonhöhen-Variation; false = (noch) nicht geladen, dann spielt der Aufrufer seinen bisherigen Klang.
   */
  sample(id: string, vol = 1, at?: SoundPos): boolean {
    if (!bank.has(id)) return false;
    const sc = SPATIAL_CAT.combat;
    return bank.play(id, { vol, at: at ?? null, profile: at ? sc.profile : undefined, range: at ? sc.range : undefined, rate: 0.97 + Math.random() * 0.06 });
  }

  play(name: Sfx, vol = 1, at?: SoundPos, weapon?: WeaponSound) {
    if (bank.silent) { const cue = this.cueFor(name, weapon); if (cue) bank.play(cue.id); return; }
    if (!this.running) return;
    // große Effekte senken die Musik kurz ab (nur hörbare, nicht das lautlose Vorwärmen)
    const dk = DUCK[name];
    if (dk && vol > 0.05) this.director?.duck(dk[0], dk[1]);
    // Sieg-Fanfare (Legende, Kaiser, Aufstieg, offener Horizont) = Sieg-Thema; Beute-Fanfaren nicht
    if (name === 'victory') this.celebrate();
    let v = vol;
    if (vol > 0.001 && this.playSample(name, vol, at, weapon)) {
      if (!this.cueFor(name, weapon)?.layer) return;
      v = vol * 0.55;
    }
    const pan = 0;
    // Räumlicher Klang: quadratische Entfernungsdämpfung, Luft-Tiefpass, Stereo aus der Kamera-Richtung (wie die Samples der Bank)
    if (at) {
      const key = CAT_OF[name] ?? 'mid';
      this.spatialOut = this.spatial(at, v, SPATIAL_CAT[key], key, name === 'broadside' || name === 'sink' ? 1.6 : 0.5);
      if (!this.spatialOut) return;
    }
    // Varianz: Schritte und Hiebe ±5 % Tonhöhe und ±15 % Pegel, Treffer etwas weniger, alles andere kaum
    const strong = name === 'step' || name === 'swing' || name === 'whoosh';
    const mid = name === 'hit' || name === 'punch' || name === 'clang' || name === 'parry' || name === 'heavy';
    const pr = strong ? 0.05 : mid ? 0.035 : 0.012;
    this.pitch = 1 + (Math.random() * 2 - 1) * pr;
    this.gainVar = 1 + (Math.random() * 2 - 1) * (strong ? 0.15 : mid ? 0.1 : 0.03);
    try { this.playVoice(name, v, pan); } finally { this.spatialOut = null; this.pitch = 1; this.gainVar = 1; }
  }

  /** Sample-Zuordnung eines Effekts (Schritte nach Untergrund, Hiebe nach Waffe) */
  private cueFor(name: Sfx, weapon?: WeaponSound): SfxCue | null {
    if (name === 'step') {
      // 4.9.6b: eigene Schritt-Aufnahmen je Untergrund (Holzsteg, Pflaster, Sand), sobald ihr Manifest da ist
      const own = MOCAP_SFX.step[this.surface];
      return { id: bank.has(own) ? own : STEP_CUES[this.surface] };
    }
    if (name === 'swing') return SWING_CUES[weapon ?? this.weapon];
    return SFX_CUES[name] ?? null;
  }

  /** Sample spielen (true = erledigt, false = noch nicht entschlüsselt → prozedural) */
  private playSample(name: Sfx, vol: number, at: SoundPos | undefined, weapon?: WeaponSound): boolean {
    const cue = this.cueFor(name, weapon);
    if (!cue) return false;
    const key = CAT_OF[name] ?? 'mid';
    const sc = SPATIAL_CAT[key];
    const ok = bank.play(cue.id, { vol: vol * (cue.gain ?? 1), at: at ?? null, profile: at ? sc.profile : undefined, range: at ? sc.range : undefined, rate: cue.rate, inside: name === 'step' && bank.interior > 0.5 && !at });
    if (ok && cue.also) bank.play(cue.also, { vol: vol * (cue.alsoGain ?? 1), at: at ?? null, profile: at ? sc.profile : undefined, range: at ? sc.range : undefined });
    return ok;
  }

  // ---------- 4.93-Audio: Stimmen, Crew, Schiffsarbeit, Ober-/Unterdeck ----------

  /** Stimme der Spielfigur für Kampfrufe ('m' / 'w') */
  set heroVoice(v: 'm' | 'w') { bank.heroVoice = v; }
  get heroVoice(): 'm' | 'w' { return bank.heroVoice; }

  /**
   * Sprachaufnahme abspielen (`src/data/voiceLines.json`): Held (Stimme der Spielfigur), Crew (wechselnd) oder Waffenmeister Konrad.
   * `at` = Sprecher in der Welt (Raumklang, 90 m), sonst nah. Gibt den Text zurück (Untertitel) bzw. '' ohne Aufnahme.
   */
  voiceLine(id: string, at?: SoundPos | null, vol = 1): string {
    const line = VOICE_LINES.find((l) => l.id === id);
    if (!line) return '';
    if (!this.ok('vo:' + id, 0.6)) return line.text;
    const key = line.speaker === 'held' ? bank.heroVoice : line.speaker === 'crew' ? (Math.random() < 0.5 ? 'm' : 'w') : undefined;
    bank.play(`voice.${id}`, { vol, at: at ?? null, profile: 'foot', variantKey: key, organic: false });
    return voiceText(id);
  }

  /** laufender Kampfruf der Spielfigur (ein neuer löst ihn ab) und die Musik-Untermalung der Sturmflut */
  private cryVoice: BankVoice | null = null;
  private ultSwell: BankVoice | null = null;
  /** Klang-Zeit des Einrast-Klicks der laufenden Sturmflut (Prüfungen) */
  ultClickAt = -1;

  /**
   * 4.93B-1-Overhaul: deutscher Kampfruf der Spielfigur (Säbel-Formen, Kombo-Finisher „Durchbruch!“, Konter „Zu langsam!“, Ultimate) – in der
   * Stimme der Figur ('m'/'w'); ein neuer Ruf löst den laufenden mit kurzer Ausblendung ab. Ist die Aufnahme noch nicht entschlüsselt (erste
   * Sekunde der Klassenvorschau), erklingt sie nachgeholt, sobald sie da ist (höchstens 0,65 s später) – nie ein stummer oder rauschiger Ersatz.
   */
  heroCry(id: string, vol = 1): string {
    const line = VOICE_LINES.find((l) => l.id === id);
    if (!line) return '';
    if (!bank.silent && !this.ok('cry:' + id, 0.5)) return line.text;
    const sid = `voice.${id}`, o: PlayOpts = { vol, organic: false, variantKey: bank.heroVoice };
    if (bank.silent || !bank.ready(sid)) { bank.playWhenReady(sid, o, 650); return voiceText(id); }
    const c = this.ctx;
    if (this.cryVoice && c) { this.cryVoice.setGain(0, 0.012); this.cryVoice.stop(c.currentTime + 0.05); }
    this.cryVoice = bank.startCounted(sid, o);
    return voiceText(id);
  }

  /** abgebrochenes Ultimate: Musik-Untermalung der Sturmflut sofort ausblenden */
  stopUltSwell() {
    const v = this.ultSwell, c = this.ctx;
    this.ultSwell = null;
    this.ultClickAt = -1;
    if (v && c) { v.setGain(0, 0.05); v.stop(c.currentTime + 0.3); }
  }

  /**
   * 4.93B-1: Säbel-Klang (Kennung des Säbel-Kits: `sabre_combo_1 … 6`, `sabre_draw`, `sabre_sheath_click`, `sabre_parry_clang` …) mit dem
   * synthetischen Rückfall der Bank (Safari ohne Ogg, Headless, vor dem Laden); `rate` = Tonhöhe (der Zehnfach-Tanz steigt Schnitt für Schnitt)
   */
  sabre(id: string, vol = 1, at?: SoundPos | null, rate = 1) {
    const o = this.sabreO;
    o.vol = vol; o.at = at ?? null; o.rate = rate; o.profile = 'foot'; o.inside = bank.interior > 0.5 && !at;
    bank.playOrSynth(id, o);
  }
  private readonly sabreO: PlayOpts = {};

  /** Crew-Ruf (Breitseite bereit, Wasser im Unterdeck, Enterhaken los) – höchstens alle `gap` Sekunden je Ruf */
  crewCall(id: 'crew_breitseite' | 'crew_wasser' | 'crew_enterhaken', gap = 12, at?: SoundPos | null) {
    if (!this.ok('crew:' + id, gap)) return;
    this.voiceLine(id, at ?? null, 0.9);
  }

  /** Kampfruf der Spielfigur bei Kombos (selten, nie zweimal hintereinander derselbe) bzw. beim Treffer */
  heroShout(kind: 'combo' | 'hit', chance = 0.22) {
    if (Math.random() > chance || !this.ok('shout', kind === 'hit' ? 4 : 2.2)) return;
    const n = kind === 'combo' ? 4 : 3;
    this.voiceLine(`${kind}_${this.pick('shout:' + kind, n) + 1}`, null, kind === 'hit' ? 0.75 : 0.85);
  }

  /** Schiffsreparatur: Planken vernageln und Wasser schöpfen im Wechsel (organisch variiert); prozedural ein Hammerklopfen */
  repair(at?: SoundPos | null) {
    if (!this.ok('repair', 0.55)) return;
    const id = this.pick('repair', 3) === 2 ? 'ship.bucket' : 'ship.nail';
    if (!bank.play(id, { vol: 0.9, at: at ?? null, profile: 'foot', range: 0.6, inside: bank.interior > 0.5 && !at }) && this.running) {
      const t = this.ctx!.currentTime;
      this.tone(2300 * (0.95 + Math.random() * 0.1), t, 0.06, 'triangle', 0.035, 0.1, 0, 0.001);
      this.noise(t, 0.05, 0.08, 420, 'lowpass');
    }
  }

  /** Mastbruch (Enterphase, schwere Treffer): Bruch, Ächzen, Einschlag aufs Deck */
  mastBreak(at?: SoundPos | null) {
    if (!this.ok('mast', 1.2)) return;
    if (!bank.play('ship.mastbreak', { at: at ?? null, profile: 'naval' })) this.play('woodImpact', 1, at ?? undefined);
  }

  /** Enterhaken fliegen (Entern beginnt): Wurf, Haken schlägt ein, Seilzug, Ruf der Crew */
  grapple(at?: SoundPos | null) {
    this.play('board', 1, at ?? undefined);
    this.crewCall('crew_enterhaken', 8);
  }

  /**
   * Begrüßung bzw. Satz einer Figur mit Sprachaufnahme (Sprecher = NPC-Kennung, Text gleich der Anzeige): spielt die Aufnahme am Ort der Figur
   * (90 m) bzw. nah. Gibt true zurück, wenn es eine Aufnahme gibt.
   */
  npcLine(npcId: string, text: string, at?: SoundPos | null): boolean {
    const norm = (t: string) => t.replace(/[„“"«»–—-]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const n = norm(text);
    const line = VOICE_LINES.find((l) => l.speaker === npcId && norm(l.text) === n);
    if (!line) return false;
    this.voiceLine(line.id, at ?? null, 1);
    return true;
  }

  /** Ober- (0) bzw. Unterdeck/Schiffsinneres (1): Tiefpass ~950 Hz auf den Außenklang, Rumpf-Grollen und Planken nach vorn */
  setInterior(k: number) { bank.setInterior(k); }

  /** Sieg: das Sieg-Thema („Runde für die ganze Crew“) für `sec` Sekunden (MusicDirector) */
  celebrate(sec = 16) { this.victoryUntil = Math.max(this.victoryUntil, this.clock + sec); }
  /** läuft gerade die Sieg-Musik? (Lage für den MusicDirector) */
  get victoryActive(): boolean { return this.clock < this.victoryUntil; }
  private victoryUntil = -1;
  private clock = 0;

  // ---------- 4.93A: Kino-Klang der Endgame-Regie (4.93-Audio: mit Sample-Schichten der Bank) ----------

  private kinoPan = 0;
  private kinoGain = 1;
  private kinoDist = 0;

  /**
   * Ort eines Kino-Klangs: Panorama aus der Richtung zur Schallquelle (von der Kamera aus), Pegel aus dem Abstand zu den Ohren mit der
   * quadratischen Dämpfung der Bank (Ultimates und Kanonen 650 m, Formen zu Fuß 90 m). false = unhörbar weit weg.
   */
  private kinoPlace(at: SoundPos | undefined, vol: number, profile: RangeProfile): boolean {
    this.kinoPan = 0; this.kinoGain = vol; this.kinoDist = 0;
    if (!at) return vol > 0.004;
    const d = bank.distanceTo(at);
    this.kinoDist = d;
    this.kinoGain = vol * distanceGain(d, profile);
    this.kinoPan = panFor(at.x - this.cam.x, at.z - this.cam.z, this.cam.fx, this.cam.fz);
    return this.kinoGain > 0.004;
  }

  /** eigene Aktion (Sprecher bei den Ohren) – nur dann Kampfruf und Vollbild-Stille */
  private kinoOwn(at: SoundPos | undefined): boolean { return !at || this.kinoDist < 4; }

  /**
   * Kino-Klang einer Regie-Aktion beginnen: Schicht 1 (Auflade-Sog) und 2 (Bewegungs-Transient, Doppler) samt der Stille-Senke vor dem
   * Einschlag. `whole` = auch Schicht 3 + 4 gleich mitplanen (Formen: ihr Treffermoment liegt fest); sonst meldet die Welt den Einschlag
   * über `kinoImpact`. `sea` = über dem Meer (Wasserfontäne statt Steinbruch, Ozean-Hall). Gibt die Stimme zurück (−1 = nichts gespielt).
   * 4.93-Audio: Ultimates bekommen ihre drei Takte als Samples (Himmelsbruch, Spiral-Sog, Apex-Überladung), am Apex 55 ms Totenstille mit
   * Sidechain (Musik und Umgebung in 15 ms auf −22 dB) und den Kampfruf; Formen ihren Einschlag als Sample im Treffermoment.
   */
  kinoBegin(id: DirectorActionId, tm: KinoTimes, at: SoundPos | undefined, sea: boolean, vol = 1, whole = false): number {
    const tl = DIRECTOR_TIMELINES[id];
    const ult = tl?.kind === 'ultimate';
    if (bank.silent) {
      bank.play(ult ? 'ult.beat1' : 'fist.impact');
      if (ult) { bank.sidechain(0, BANK.apexSilenceMs); bank.deadSilence(0, BANK.apexSilenceMs); }
      return -1;
    }
    if (!this.running) return -1;
    const cue = KINO_CUES[id];
    if (!cue || !this.kinoPlace(at, vol, ult ? 'naval' : 'foot')) return -1;
    const c = this.ctx!;
    const t0 = c.currentTime + KINO.lead;
    const own = this.kinoOwn(at);
    if (vol > 0.05 && cue.duck < 1) this.director?.duck(cue.duck, tm.total);
    const sil = tm.silenceMs > 0 ? tm.silenceMs : cue.silenceMs;
    // die Stille gilt der ganzen Mischung – aber nur für nahe, laute Aktionen (eine ferne Form eines Mitspielers lässt die Welt nicht verstummen)
    if (sil > 0 && this.kinoGain > 0.45) bank.deadSilence(t0 + tm.t2 - sil / 1000, sil);
    const pos = at ?? null, profile: RangeProfile = ult ? 'naval' : 'foot';
    if (ult) {
      // Ende von Akt 1 (Takt-Folge der Zeitachse: 1,05 s, die Sturmflut 1,65 s)
      const B = tl.charge.length ? tl.charge : CHARGE_BEATS, end = tl.t1;
      if (id === 'saebel.u') {
        // 4.93B-1-Overhaul: eigene Musik-Untermalung (Taiko + Staccato-Streicher über 1,6 s, 140 ms bei −30 dB, Brass + Sub-Bass beim Klick)
        // statt der drei Takt-Samples (der Spiral-Sog war ein Rausch-Sog) – nur für die eigene Aktion
        if (own) {
          const mo: PlayOpts = { when: t0, bus: 'music', organic: false, scope: 'audio:class:saebel' };
          this.ultSwell = bank.ready(SABRE_MUSIC) ? bank.startCounted(SABRE_MUSIC, mo) : null;
          if (!this.ultSwell) bank.playWhenReady(SABRE_MUSIC, mo, 300);
        }
      } else {
        // drei Takte als Samples: Takt 1 Himmelsbruch (sofort), Takt 2 Spiral-Sog, Takt 3 Apex-Überladung bis zur Totenstille
        bank.play('ult.beat1', { at: pos, profile, when: t0 + B[0].from, vol: 0.95 });
        bank.play('ult.beat2', { at: pos, profile, when: t0 + B[1].from, vol: 0.9 });
        bank.play('ult.beat3', { at: pos, profile, when: t0 + B[2].from, vol: 0.9 });
      }
      if (own) {
        // Takt 3: Totenstille unmittelbar vor der Entladung (55 ms; die Sturmflut 140 ms bei −30 dB) – Sidechain drückt Musik und Umgebung in
        // 15 ms auf −22 dB, die ganze Mischung schweigt; bei der Sturmflut bleibt ein einzelner hoher Stahl-/Herzschlag-Ton (am Senker vorbei)
        const apexMs = tm.apexMs && tm.apexMs > 0 ? tm.apexMs : BANK.apexSilenceMs;
        const at3 = t0 + end - apexMs / 1000;
        bank.sidechain(at3 - BANK.duckAttackMs / 1000, apexMs);
        bank.deadSilence(at3, apexMs);
        if (id === 'saebel.u') bank.pierceTone(at3 + 0.004);
        const sig = ULT_SIGNATURE[id];
        if (sig) this.heroCry(sig.cry, 1);
      }
      if (id === 'saebel.u') {
        // 4.93B-1-Overhaul Sturmflut: Daumen-Klick am Schwertgriff, Blitz-Antritt, sieben Teleport-Schnitte (jeder einen Hauch höher), der
        // X-Kreuzschnitt kommt mit dem Treffermoment (`kinoImpact`), beim Einrast-Klick der Scheide die sieben aufbrechenden Wunden
        bank.playOrSynth('sabre_draw', { at: pos, profile, when: t0 + SABRE_ULT.drawClick, vol: 0.95 });
        bank.playOrSynth('sabre_dash_whoosh', { at: pos, profile, when: t0 + SABRE_ULT.vanish, vol: 1 });
        for (let i = 0; i < SABRE_ULT.cuts.length; i++) bank.playOrSynth(i % 2 ? 'sabre_combo_5' : 'sabre_combo_1', { at: pos, profile, when: t0 + SABRE_ULT.cuts[i], vol: 0.85, rate: 1 + i * 0.04 });
        bank.playOrSynth('sabre_sheath_click', { at: pos, profile, when: t0 + SABRE_ULT.click, vol: 1 });
        bank.playOrSynth('sabre_ult_slash_burst', { at: pos, profile, when: t0 + SABRE_ULT.click + 0.01, vol: 1 });
        this.ultClickAt = t0 + SABRE_ULT.click;
      }
    } else if (whole && tl && tl.style === 'saebel') {
      // 4.93B-1 Säbel-Form: eigener Klang beim Start und im Treffermoment (Kennungen des Säbel-Kits, Synthese als Rückfall);
      // 4.93B-1-Overhaul: dazu der deutsche Kampfruf der Form („Erste Form — Kreuzschnitt-Welle!“ …)
      const sx = SABRE_FORM_SFX[Math.max(0, Math.min(9, tl.slot - 1))];
      bank.playOrSynth(sx.start, { at: pos, profile, when: t0, vol: 0.85 });
      if (tl.slot !== 7) bank.playOrSynth(sx.hit, { at: pos, profile, when: t0 + tm.t2, vol: 0.9 });
      if (own) this.heroCry(sabreFormCry(tl.slot), 1);
    } else if (whole && tl) {
      // Form zu Fuß: Einschlag im Treffermoment (Schlag, Finisher ab Form V, Schockwelle ab Form IX)
      const slot = tl.slot;
      const hit = slot >= 9 ? 'fist.shockwave' : slot >= 5 ? 'fist.finisher' : id.startsWith('erdspalter') ? 'fist.bone' : 'fist.impact';
      bank.play(hit, { at: pos, profile, when: t0 + tm.t2, vol: 0.9 });
      if (own) this.heroShout('combo', 0.35);
    }
    const s = sea ? 1 : 0;
    return whole ? this.kino.play(cue, tm, this.kinoPan, s, this.kinoGain) : this.kino.charge(cue, tm, this.kinoPan, s, this.kinoGain);
  }

  /**
   * Einschlag einer Regie-Aktion: Schicht 3 (Sub-Bass-Fall, Mitten-Punch, Krachen) und 4 (Nachbeben) – sofort, auf der Stimme aus `kinoBegin`.
   * 4.93-Audio: Ultimates – Sidechain über die Manga-Tusche-Frames (200 – 250 ms, Musik und Umgebung −22 dB in 15 ms), dann gewichteter
   * Sub-Bass-Punch, metallisches Klingen-Nachhallen und die Signatur (Tektonik-Riss, Meteor-Einschlag, Schockwelle); entfernte Einschläge
   * kommen mit der Laufzeit des Schalls und grollen dumpf (Luft-Tiefpass, 650 m).
   */
  kinoImpact(id: DirectorActionId, voice: number, at: SoundPos | undefined, sea: boolean, vol = 1): number {
    const tl = DIRECTOR_TIMELINES[id];
    const ult = tl?.kind === 'ultimate';
    if (bank.silent) {
      if (ult) { bank.sidechain(0, tl.impactMs); bank.play('ult.subpunch'); bank.play('ult.ring'); } else bank.play('fist.impact');
      return -1;
    }
    if (!this.running) return -1;
    const cue = KINO_CUES[id];
    if (!cue || !this.kinoPlace(at, vol, ult ? 'naval' : 'foot')) return -1;
    const pos = at ?? null;
    if (ult) {
      if (this.kinoOwn(at) || this.kinoGain > 0.3) bank.sidechain(this.ctx!.currentTime, Math.max(200, Math.min(360, tl.impactMs || 220)));
      bank.play('ult.subpunch', { at: pos, profile: 'naval', vol: 1 });
      bank.play('ult.ring', { at: pos, profile: 'naval', vol: 0.85 });
      const sig = ULT_SIGNATURE[id];
      if (sig) bank.play(sig.impact, { at: pos, profile: 'naval', vol: 0.95 });
    } else if (tl?.kind === 'auto') {
      if (id === 'saebel.l6') bank.playOrSynth('sabre_combo_6', { at: pos, profile: 'foot', vol: 0.9 });
      else bank.play(id.startsWith('erdspalter') ? 'fist.bone' : 'fist.impact', { at: pos, profile: 'foot', vol: 0.85 });
    }
    return this.kino.impact(cue, voice, this.kinoPan, sea ? 1 : 0, this.kinoGain, 0);
  }

  /** Stille-Senke der ganzen Mischung: ab `when` (Zeit der Klangkarte) für `ms` Millisekunden fast stumm, danach schlagartig wieder da */
  silenceDip(when: number, ms: number) { bank.deadSilence(when, ms); }

  /** Kino-Klang abbrechen (Szenenwechsel) */
  kinoSilence() { this.kino.silence(); bank.clearDucks(); this.stopUltSwell(); }

  /** Variante 0 … n−1 wählen, nie zweimal dieselbe hintereinander */
  private pick(key: string, n: number) {
    const last = this.lastPick[key] ?? -1;
    let i = Math.floor(Math.random() * (n - 1));
    if (i >= last && last >= 0) i++;
    if (last < 0) i = Math.floor(Math.random() * n);
    this.lastPick[key] = i;
    return i;
  }

  private playVoice(name: Sfx, vol: number, pan: number) {
    const c = this.ctx!;
    const t = c.currentTime;
    const v = vol;
    switch (name) {
      case 'step': {
        // Schritt je Untergrund in drei Varianten (Ferse und Ballen), dazu ±5 % Tonhöhe und Pegel
        if (!this.ok('st' + Math.floor(Math.random() * 3), 0.05)) return;
        const i = this.pick('step', 3);
        const toe = 0.018 + i * 0.012;
        if (this.surface === 'holz') {
          // Holzplanken: hohler Klopfer mit kurzem Nachschwingen, ab und zu ein Knarren
          this.tone([196, 233, 175][i], t, 0.09, 'triangle', 0.07 * v, 0.1, [150, 180, 140][i], 0.002, undefined, pan);
          this.noise(t, 0.06, 0.12 * v, [380, 320, 440][i], 'lowpass', undefined, pan);
          this.noise(t + toe, 0.04, 0.05 * v, 1500, 'bandpass', undefined, pan);
          if (Math.random() < 0.08) this.tone(420 + Math.random() * 120, t + 0.03, 0.22, 'sawtooth', 0.008 * v, 0.2, 360, 0.04, undefined, pan);
        } else if (this.surface === 'stein') {
          // Pflaster: harter, kurzer Aufsetzer mit hellem Klick
          this.noise(t, 0.05, 0.13 * v, [300, 340, 280][i], 'lowpass', undefined, pan);
          this.noise(t + 0.002, 0.03, 0.07 * v, [3200, 2700, 3600][i], 'highpass', undefined, pan);
          this.noise(t + toe, 0.03, 0.05 * v, 2200, 'bandpass', undefined, pan);
        } else {
          // Sand und Gras: weicher Aufsetzer, rieselndes Knirschen
          this.noise(t, 0.08, 0.15 * v, [250, 220, 280][i], 'lowpass', undefined, pan);
          this.noise(t + 0.008, 0.07, 0.05 * v, [2400, 2900, 2100][i], 'bandpass', undefined, pan);
          this.noise(t + toe + 0.02, 0.06, 0.03 * v, 3800, 'bandpass', undefined, pan);
        }
        break;
      }
      case 'punch': if (!this.ok('pu', 0.04)) return; this.noise(t, 0.12, 0.3 * v, 500, 'lowpass', undefined, pan); this.tone(160, t, 0.1, 'sine', 0.25 * v, 0, 70, 0.004, undefined, pan); break;
      case 'hit': if (!this.ok('hit', 0.04)) return; this.noise(t, 0.16, 0.28 * v, 1100, 'bandpass', undefined, pan); this.tone(240, t, 0.12, 'square', 0.05 * v, 0, 80, 0.004, undefined, pan); break;
      case 'heavy': if (!this.ok('hv', 0.06)) return; this.noise(t, 0.35, 0.42 * v, 600, 'lowpass', undefined, pan); this.tone(110, t, 0.3, 'sine', 0.4 * v, 0.1, 40, 0.004, undefined, pan); this.noise(t, 0.1, 0.2 * v, 3000, 'highpass', undefined, pan); break;
      case 'crit': if (!this.ok('cr', 0.08)) return; this.tone(1400, t, 0.25, 'triangle', 0.08 * v, 0.5, 2400); this.noise(t, 0.2, 0.25 * v, 2500, 'bandpass'); break;
      case 'swing': {
        // Hieb: vier Luftzug-Varianten (nie zweimal dieselbe), dazu ±5 % Tonhöhe und Pegel
        if (!this.ok('sw', 0.05)) return;
        const i = this.pick('swing', 4);
        if (i === 0) this.noise(t, 0.16, 0.12 * v, 1700, 'bandpass', undefined, pan, 4200);
        else if (i === 1) this.noise(t, 0.21, 0.11 * v, 1300, 'bandpass', undefined, pan, 3500);
        else if (i === 2) { this.noise(t, 0.13, 0.1 * v, 2100, 'bandpass', undefined, pan, 5200); this.noise(t + 0.03, 0.1, 0.05 * v, 3200, 'bandpass', undefined, pan, 6000); }
        else { this.noise(t, 0.18, 0.1 * v, 1500, 'bandpass', undefined, pan, 3000); this.noise(t, 0.22, 0.06 * v, 380, 'bandpass', undefined, pan, 900); }
        break;
      }
      case 'whoosh': if (!this.ok('wh', 0.08)) return; this.noise(t, 0.4, 0.16 * v, 500, 'bandpass', undefined, pan, 2400); break;
      case 'roll': if (!this.ok('ro', 0.15)) return; this.noise(t, 0.28, 0.12 * v, 900, 'bandpass', undefined, pan, 300); break;
      case 'clang': case 'parry': if (!this.ok('cl', 0.04)) return; this.tone(1850, t, 0.22, 'square', 0.05 * v, 0.35, 1500, 0.002, undefined, pan); this.tone(2600, t, 0.15, 'triangle', 0.06 * v, 0.35, 0, 0.002, undefined, pan); this.noise(t, 0.08, 0.15 * v, 4000, 'highpass', undefined, pan); if (name === 'parry') this.tone(mtof(88), t + 0.04, 0.5, 'sine', 0.06 * v, 0.7); break;
      case 'hurt': if (!this.ok('hu', 0.1)) return; this.noise(t, 0.3, 0.32 * v, 600, 'lowpass'); this.tone(160, t, 0.25, 'square', 0.06 * v, 0, 60); break;
      case 'ko': this.tone(220, t, 0.8, 'sawtooth', 0.08 * v, 0.4, 55); this.noise(t, 0.6, 0.3 * v, 400, 'lowpass'); break;
      // 4.9: Kanone – Pulverdruck (harter Knall, Sub-Stoß 70 → 34 Hz), Holz-Resonanz des Rumpfs (180 – 260 Hz, langsam ausklingend)
      case 'boom': if (!this.ok('boom', 0.035)) return; this.cannon(t, v, pan, 1); break;
      // Breitseite: Salve einzelner Kanonen mit Resonanz, danach ein rollendes Echo über dem Wasser
      case 'broadside': {
        for (let i = 0; i < 5; i++) this.cannon(t + i * 0.065 + Math.random() * 0.03, v * 0.75, pan, 0.92 - i * 0.03);
        this.noise(t + 0.35, 2.2, 0.16 * v, 320, 'lowpass', undefined, pan, 70);
        this.tone(44, t + 0.3, 1.6, 'sine', 0.12 * v, 0.5, 30, 0.08, undefined, pan);
        break;
      }
      case 'splash': if (!this.ok('spl', 0.05)) return; this.noise(t, 0.35, 0.12 * v, 1700, 'bandpass', undefined, pan, 600); break;
      case 'crack': if (!this.ok('ck', 0.06)) return; this.noise(t, 0.25, 0.3 * v, 1200, 'bandpass', undefined, pan); this.tone(90, t, 0.2, 'square', 0.06 * v, 0, 50, 0.002, undefined, pan); break;
      // 4.9: Kugel schlägt in Holz: krachender Bruch, Splitter-Knistern, dumpfer Stoß, kurzes Ächzen der Planken
      case 'woodImpact': {
        if (!this.ok('wimp', 0.05)) return;
        this.noise(t, 0.32, 0.42 * v, 900, 'bandpass', undefined, pan, 320);
        this.tone(88, t, 0.3, 'sine', 0.35 * v, 0.12, 42, 0.002, undefined, pan);
        for (let i = 0; i < 9; i++) this.noise(t + 0.02 + Math.random() * 0.28, 0.025, 0.2 * v, 2200 + Math.random() * 2600, 'bandpass', undefined, pan);
        this.tone(210, t + 0.08, 0.5, 'sawtooth', 0.025 * v, 0.2, 150, 0.03, undefined, pan);
        break;
      }
      // 4.9: pfeifende Kugel im Vorbeiflug (absinkender Ton mit leichtem Flattern)
      case 'ballWhistle': {
        if (!this.ok('whis', 0.12)) return;
        this.tone(1900, t, 0.62, 'sine', 0.05 * v, 0.2, 640, 0.02, undefined, pan);
        this.tone(1940, t, 0.6, 'triangle', 0.025 * v, 0.2, 660, 0.02, undefined, pan);
        this.noise(t, 0.6, 0.06 * v, 2400, 'bandpass', undefined, pan, 900);
        break;
      }
      case 'sink': this.noise(t, 1.6, 0.25 * v, 420, 'lowpass', undefined, pan, 120); this.tone(200, t, 1.2, 'sine', 0.08 * v, 0.2, 50, 0.01, undefined, pan); for (let i = 0; i < 5; i++) this.tone(300 + Math.random() * 500, t + 0.3 + i * 0.18, 0.12, 'sine', 0.03 * v, 0.3, 900); break;
      case 'coin': if (!this.ok('coin', 0.045)) return; this.tone(1320, t, 0.09, 'sine', 0.06 * v, 0.2); this.tone(1760, t + 0.05, 0.14, 'sine', 0.06 * v, 0.3); break;
      case 'shard': [81, 85, 88, 93].forEach((m, i) => this.tone(mtof(m), t + i * 0.06, 0.6, 'sine', 0.06 * v, 0.6)); break;
      case 'treasure': [62, 66, 69, 74, 78].forEach((m, i) => this.tone(mtof(m), t + i * 0.07, 0.45, 'triangle', 0.12 * v, 0.4)); break;
      case 'ui': if (this.ok('ui', 0.05)) this.tone(660, t, 0.06, 'triangle', 0.06 * v, 0); break;
      case 'uiBack': if (this.ok('ui', 0.05)) this.tone(440, t, 0.07, 'triangle', 0.05 * v, 0, 330); break;
      case 'dig': if (this.ok('dig', 0.25)) { this.noise(t, 0.14, 0.14 * v, 550, 'bandpass'); this.noise(t + 0.25, 0.14, 0.12 * v, 500, 'bandpass'); } break;
      case 'eat': for (let i = 0; i < 3; i++) this.noise(t + i * 0.12, 0.07, 0.12 * v, 1200, 'bandpass'); this.tone(mtof(79), t + 0.4, 0.3, 'sine', 0.05 * v, 0.4, mtof(84)); break;
      case 'roar': if (!this.ok('roar', 0.5)) return; this.tone(72, t, 1.6, 'sawtooth', 0.22 * v, 0.3, 44, 0.15); this.noise(t, 1.4, 0.25 * v, 320, 'lowpass'); break;
      // 4.9: Donner – Sub-Bass (65 → 28 Hz), scharfes Hochspannungs-Knistern im Einschlag, dreistufiger Sturmhall (immer tiefer, immer leiser)
      case 'thunder': this.thunderVoice(t, v, this.ambBus, 1); break;
      case 'bell': [0, 0.5].forEach((o) => { this.tone(mtof(81), t + o, 1.6, 'sine', 0.07 * v, 0.6); this.tone(mtof(81) * 2.4, t + o, 0.9, 'sine', 0.02 * v, 0.6); }); break;
      case 'horn': this.brass(50, t, 1.4, 0.12 * v, this.sfxBus); this.brass(57, t + 0.05, 1.3, 0.08 * v, this.sfxBus); break;
      // Tiefes Nebelhorn eines Weltbosses (Phase 4.3C): zwei sehr tiefe Blechtöne, lang gehalten, mit dumpfem Rauschen darunter
      case 'foghorn': if (!this.ok('foghorn', 3)) return; this.brass(31, t, 3.2, 0.16 * v, this.sfxBus); this.brass(38, t + 0.08, 3.0, 0.1 * v, this.sfxBus); this.noise(t, 3.1, 0.08 * v, 140, 'lowpass', this.ambBus); break;
      case 'board': this.noise(t, 0.5, 0.3 * v, 600, 'bandpass', undefined, 0, 2500); [57, 62, 66].forEach((m, i) => this.brass(m, t + 0.2 + i * 0.09, 0.4, 0.06 * v, this.sfxBus)); break;
      case 'sail': if (this.ok('sail', 0.4)) this.noise(t, 0.5, 0.14 * v, 300, 'lowpass', undefined, 0, 900); break;
      case 'cutin': this.noise(t, 0.6, 0.3 * v, 300, 'bandpass', undefined, 0, 5000); this.tone(mtof(57), t + 0.1, 0.9, 'sawtooth', 0.06 * v, 0.6, mtof(69)); break;
      case 'level': [62, 66, 69, 74, 78, 81].forEach((m, i) => this.squeeze(m, t + i * 0.1, 0.35, 0.05 * v, this.sfxBus)); this.tone(mtof(86), t + 0.6, 0.8, 'triangle', 0.08 * v, 0.6); break;
      case 'win': [62, 66, 69, 74, 69, 74, 78, 81].forEach((m, i) => this.squeeze(m, t + i * 0.14, 0.28, 0.05 * v, this.sfxBus)); break;
      // Fanfaren: Beute ab selten, und der Sieg über eine Legende (Blech, Pauken, Glitzern)
      case 'fanfareRare': [67, 71, 74].forEach((m, i) => this.brass(m, t + i * 0.1, i === 2 ? 0.7 : 0.22, 0.07 * v, this.sfxBus)); this.tone(mtof(91), t + 0.3, 0.9, 'sine', 0.05 * v, 0.7); break;
      case 'fanfareEpic':
        [62, 66, 69, 74, 78].forEach((m, i) => this.brass(m, t + i * 0.09, i === 4 ? 1.1 : 0.25, 0.08 * v, this.sfxBus));
        this.tone(80, t, 0.5, 'sine', 0.3 * v, 0.2, 40); [93, 98, 102].forEach((m, i) => this.tone(mtof(m), t + 0.45 + i * 0.07, 0.9, 'sine', 0.04 * v, 0.8)); break;
      case 'fanfareLegend':
        this.tone(70, t, 0.8, 'sine', 0.4 * v, 0.2, 36); this.noise(t, 1.4, 0.18 * v, 5000, 'highpass');
        [57, 62, 66, 69, 74, 78, 81].forEach((m, i) => this.brass(m, t + 0.1 + i * 0.1, i === 6 ? 1.6 : 0.3, 0.09 * v, this.sfxBus));
        [98, 102, 105, 110].forEach((m, i) => this.tone(mtof(m), t + 0.8 + i * 0.08, 1.2, 'sine', 0.045 * v, 0.9)); break;
      case 'victory':
        // Sieg über eine Legende: Paukenwirbel, dann Hauptmotiv und langer Schlussakkord
        for (let i = 0; i < 6; i++) this.tone(75 - i * 3, t + i * 0.07, 0.3, 'sine', 0.3 * v, 0.1, 40);
        [57, 61, 64].forEach((m) => this.brass(m, t + 0.5, 0.5, 0.07 * v, this.sfxBus));
        [64, 66, 69, 73, 76].forEach((m, i) => this.brass(m, t + 1.0 + i * 0.16, i === 4 ? 1.8 : 0.3, 0.09 * v, this.sfxBus));
        [69, 73, 76, 81].forEach((m) => this.brass(m - 12, t + 1.8, 1.6, 0.06 * v, this.sfxBus));
        this.noise(t + 1.8, 1.8, 0.14 * v, 6000, 'highpass'); [100, 105, 109].forEach((m, i) => this.tone(mtof(m), t + 2 + i * 0.1, 1.4, 'sine', 0.04 * v, 1)); break;
      case 'switch': if (!this.ok('sw', 0.1)) return; this.noise(t, 0.12, 0.2 * v, 3500, 'bandpass', undefined, pan, 1200); this.tone(mtof(86), t + 0.03, 0.14, 'triangle', 0.05 * v, 0.2); break;
      case 'quest': [67, 71, 74, 79].forEach((m, i) => this.brass(m, t + i * 0.11, i === 3 ? 0.9 : 0.25, 0.07 * v, this.sfxBus)); this.tone(mtof(91), t + 0.45, 1, 'sine', 0.05 * v, 0.7); break;
      default: this.animeVoice(name, t, v);
    }
  }

  /**
   * Anime-Kampfklang (4.6C), komplett live erzeugt: Sub-Bass-Fall mit Herzschlag in der Zeitlupe, Riss-Donner im Impact-Frame,
   * Signaturen der Stile (Schwertscheide, Zyklon, Grollen) und Elemente (Knistern, Eis-Splittern, Donner), Klingen-Clash.
   */
  private animeVoice(name: Sfx, t: number, v: number) {
    switch (name) {
      case 'cineDrop': {
        // Zwischensequenz (0,75 s Zeitdehnung): tiefer Sub-Bass-Fall, zwei Doppel-Herzschläge, ein rückwärts anschwellendes Rauschen
        if (!this.ok('cine', 0.4)) return;
        this.tone(92, t, 0.95, 'sine', 0.55 * v, 0.15, 26, 0.02);
        this.tone(46, t, 1.1, 'triangle', 0.25 * v, 0.1, 22, 0.05);
        for (const hb of [0.08, 0.26, 0.5, 0.68]) this.tone(58, t + hb, 0.14, 'sine', (hb < 0.4 ? 0.5 : 0.38) * v, 0.05, 34, 0.004);
        this.noise(t + 0.1, 0.65, 0.12 * v, 300, 'bandpass', undefined, 0, 3200);
        break;
      }
      case 'impactCrack':
        // Impact-Frame: scharfer Riss und Donnerknall im Moment des Tusche-Bildes
        if (!this.ok('icrack', 0.12)) return;
        this.noise(t, 0.09, 0.55 * v, 2600, 'highpass');
        this.noise(t, 0.22, 0.6 * v, 900, 'bandpass', undefined, 0, 220);
        this.tone(64, t, 0.55, 'sine', 0.65 * v, 0.2, 28, 0.003);
        this.noise(t + 0.05, 1.6, 0.32 * v, 240, 'lowpass', undefined, 0, 60);
        break;
      case 'sheathClick':
        // Iaijutsu: scharfes metallisches Einrasten der Schwertscheide, lange nachklingend
        this.tone(3600, t, 0.035, 'square', 0.09 * v, 0.3, 2400, 0.001);
        this.tone(5200, t + 0.012, 0.03, 'triangle', 0.08 * v, 0.3, 0, 0.001);
        this.noise(t, 0.02, 0.35 * v, 6000, 'highpass');
        this.tone(2480, t + 0.02, 0.55, 'sine', 0.06 * v, 0.6, 2440, 0.002);
        break;
      case 'cycloneWhine':
        // Doppelklinge: Hochfrequenz-Surren des Klingen-Zyklons
        for (let i = 0; i < 24; i++) this.noise(t + i * 0.08, 0.12, 0.09 * v, 2400 + (i % 3) * 600, 'bandpass', undefined, 0, 4800);
        this.tone(880, t, 1.9, 'sawtooth', 0.035 * v, 0.2, 1640, 0.1);
        this.tone(1320, t + 0.05, 1.8, 'square', 0.015 * v, 0.2, 2200, 0.1);
        break;
      case 'quakeRumble':
        // Erdspalter: dumpfes Grollen aus der Tiefe
        this.noise(t, 2.6, 0.5 * v, 130, 'lowpass', undefined, 0, 60);
        this.tone(38, t, 2.2, 'sine', 0.5 * v, 0.1, 30, 0.08);
        this.tone(52, t + 0.1, 1.6, 'triangle', 0.2 * v, 0.1, 40, 0.1);
        break;
      case 'voidRumble':
        // Schwarzes Loch: schwebendes Untergrollen (zwei eng verstimmte Bässe) und ein Sog, der nach unten wegzieht
        this.tone(31, t, 2.6, 'sine', 0.5 * v, 0.2, 24, 0.2);
        this.tone(33.5, t, 2.6, 'sine', 0.4 * v, 0.2, 26, 0.2);
        this.noise(t, 2.2, 0.3 * v, 2400, 'bandpass', undefined, 0, 80);
        break;
      case 'fireRoar':
        // Feuer: tiefes Fauchen und Knistern
        this.noise(t, 2.2, 0.42 * v, 380, 'lowpass', undefined, 0, 1400);
        for (let i = 0; i < 18; i++) this.noise(t + Math.random() * 2, 0.03, 0.18 * v, 3200 + Math.random() * 2000, 'bandpass');
        this.tone(96, t, 1.8, 'sawtooth', 0.1 * v, 0.3, 60, 0.2);
        break;
      case 'iceShatter':
        // Eis: helles Splittern, absinkende Kristalltöne
        [96, 100, 103, 108, 91].forEach((m, i) => this.tone(mtof(m), t + i * 0.035, 0.7, 'sine', 0.07 * v, 0.7, mtof(m - 5)));
        this.noise(t, 0.5, 0.45 * v, 5200, 'highpass');
        this.noise(t, 0.3, 0.3 * v, 1400, 'bandpass');
        break;
      case 'thunderClap':
        // Blitz ganz nah: harter Knall, Knistern, Sub-Bass und mehrstufiges Rollen (4.9)
        this.noise(t, 0.06, 0.6 * v, 3500, 'highpass');
        this.thunderVoice(t, v, undefined, 1.25);
        break;
      case 'fistQuake':
        // 4.9 Faust: erdbebende Druckwelle – trockener Aufschlag, Sub-Fall 46 → 24 Hz, Grollen, rieselnde Steine
        if (!this.ok('fquake', 0.08)) return;
        this.noise(t, 0.05, 0.5 * v, 1800, 'bandpass');
        this.tone(46, t, 1.1, 'sine', 0.6 * v, 0.15, 24, 0.003);
        this.tone(92, t, 0.25, 'triangle', 0.25 * v, 0.1, 46, 0.002);
        this.noise(t, 1.4, 0.36 * v, 150, 'lowpass', undefined, 0, 55);
        for (let i = 0; i < 7; i++) this.noise(t + 0.15 + Math.random() * 0.8, 0.04, 0.08 * v, 900 + Math.random() * 900, 'bandpass');
        break;
      case 'bladeHiss':
        // 4.9 Klinge: rasiermesserscharfes Zischen und ein heller Stahl-Nachklang
        if (!this.ok('bhiss', 0.05)) return;
        this.noise(t, 0.22, 0.26 * v, 4800, 'highpass', undefined, 0, 9000);
        this.noise(t, 0.14, 0.16 * v, 2600, 'bandpass', undefined, 0, 6800);
        this.tone(3120, t + 0.02, 0.45, 'sine', 0.035 * v, 0.5, 3060, 0.001);
        break;
      case 'fireHiss':
        // 4.9 Feuer: zischende Flamme mit Knistern und tiefem Fauchen
        if (!this.ok('fhiss', 0.06)) return;
        this.noise(t, 0.7, 0.3 * v, 2600, 'bandpass', undefined, 0, 1200);
        this.noise(t, 0.9, 0.26 * v, 300, 'lowpass', undefined, 0, 900);
        for (let i = 0; i < 10; i++) this.noise(t + Math.random() * 0.8, 0.02, 0.14 * v, 3500 + Math.random() * 2500, 'bandpass');
        break;
      case 'whipCrack':
        // 4.9 Blitz-Peitsche: scharfer Hochspannungs-Schlag, abwärts zuckender Funke, kurzes Rollen
        if (!this.ok('whip', 0.06)) return;
        this.noise(t, 0.035, 0.6 * v, 5200, 'highpass');
        this.tone(3200, t, 0.18, 'sawtooth', 0.07 * v, 0.3, 180, 0.001);
        for (let i = 0; i < 6; i++) this.noise(t + 0.01 + Math.random() * 0.12, 0.012, 0.25 * v, 6000 + Math.random() * 3000, 'highpass');
        this.noise(t + 0.05, 0.9, 0.22 * v, 280, 'lowpass', undefined, 0, 60);
        break;
      case 'choirBell':
        // 4.9 Priester: getragener Chor-Akkord (langsamer Einsatz) mit zwei Glockenschlägen (Teiltöne 1 : 2,4 : 3,9)
        if (!this.ok('cbell', 0.15)) return;
        [64, 68, 71, 76].forEach((m, i) => { this.tone(mtof(m), t + i * 0.04, 2.2, 'triangle', 0.035 * v, 0.9, 0, 0.18); this.tone(mtof(m) * 1.005, t + i * 0.04, 2.2, 'sine', 0.025 * v, 0.9, 0, 0.2); });
        for (const o of [0, 0.42]) { const f0 = mtof(84); this.tone(f0, t + o, 2, 'sine', 0.06 * v, 0.8); this.tone(f0 * 2.4, t + o, 1.2, 'sine', 0.025 * v, 0.8); this.tone(f0 * 3.9, t + o, 0.8, 'sine', 0.012 * v, 0.8); }
        break;
      case 'clash':
        // Klingen-Clash: hell klirrender Schlag mit unharmonischem Nachklang, Funkenzischen und dumpfem Stoß
        if (!this.ok('clash', 0.08)) return;
        for (const [f0, g0] of [[820, 0.12], [2263, 0.08], [4428, 0.05], [1217, 0.07]] as const) this.tone(f0, t, 0.9, 'sine', g0 * v, 0.5, f0 * 0.985, 0.001);
        this.tone(1640, t, 0.18, 'square', 0.06 * v, 0.3, 1200, 0.001);
        this.noise(t, 0.12, 0.45 * v, 4500, 'highpass');
        this.noise(t + 0.02, 0.5, 0.15 * v, 7000, 'highpass', undefined, 0, 3000);
        this.tone(90, t, 0.25, 'sine', 0.35 * v, 0.1, 50, 0.002);
        break;
      case 'chase':
        // Sturm-Verfolgung: Blitz-Teleport (steigender Zisch, heller Nachton)
        if (!this.ok('chase', 0.1)) return;
        this.tone(320, t, 0.22, 'sawtooth', 0.06 * v, 0.3, 2600, 0.004);
        this.noise(t, 0.25, 0.2 * v, 900, 'bandpass', undefined, 0, 5200);
        this.tone(mtof(91), t + 0.12, 0.3, 'sine', 0.05 * v, 0.5);
        break;
      case 'tidalRoar':
        // Wasser: anrollende Flutwelle
        this.noise(t, 2.4, 0.5 * v, 500, 'lowpass', undefined, 0, 2200);
        this.noise(t + 0.4, 1.8, 0.25 * v, 2500, 'bandpass', undefined, 0, 800);
        this.tone(58, t, 2, 'sine', 0.3 * v, 0.2, 42, 0.3);
        break;
      case 'windHowl':
        // Wind: heulender Tornado
        for (let i = 0; i < 3; i++) this.noise(t + i * 0.5, 1.4, 0.3 * v, 400 + i * 250, 'bandpass', undefined, 0, 2600 - i * 300);
        this.tone(220, t, 2.2, 'sine', 0.05 * v, 0.6, 330, 0.4);
        break;
      case 'sunChoir':
        // Sonne: strahlender Akkord, fast wie ein Chor
        [69, 73, 76, 81, 85].forEach((m, i) => { this.tone(mtof(m), t + i * 0.06, 2, 'triangle', 0.045 * v, 0.8); this.tone(mtof(m) * 1.004, t + i * 0.06, 2, 'sine', 0.03 * v, 0.8); });
        this.noise(t, 1.6, 0.12 * v, 6000, 'highpass');
        break;
      case 'moonChime':
        // Mond: unheimliches, absinkendes Glockenspiel über tiefem Brummen
        [74, 77, 81, 86, 89].forEach((m, i) => this.tone(mtof(m), t + i * 0.18, 1.6, 'sine', 0.05 * v, 0.9, mtof(m) * 0.97));
        this.tone(55, t, 2.4, 'sawtooth', 0.06 * v, 0.6, 46, 0.4);
        break;
      case 'ghostVolley':
        // Säbel: Salve der Geister-Armada mit gläsernem Nachhall
        for (let i = 0; i < 5; i++) {
          const tt = t + i * 0.045 + Math.random() * 0.02;
          this.noise(tt, 0.6, 0.3 * v, 900, 'lowpass', undefined, 0, 120);
          this.tone(120 - i * 5, tt, 0.35, 'sine', 0.3 * v, 0.15, 36, 0.004);
        }
        this.tone(mtof(86), t, 0.8, 'sine', 0.04 * v, 0.8, mtof(79));
        break;
      case 'bladeWave':
        // Klingenwelle einer Technik
        if (!this.ok('bwave', 0.06)) return;
        this.noise(t, 0.7, 0.35 * v, 600, 'bandpass', undefined, 0, 4200);
        this.tone(180, t, 0.6, 'sawtooth', 0.08 * v, 0.3, 60, 0.004);
        break;
      case 'eruption':
        // Elementar-Eruption einer Technik
        if (!this.ok('erupt', 0.06)) return;
        this.noise(t, 0.6, 0.35 * v, 260, 'lowpass', undefined, 0, 90);
        this.tone(70, t, 0.4, 'sine', 0.3 * v, 0.1, 40, 0.004);
        this.noise(t, 0.12, 0.2 * v, 2200, 'bandpass');
        break;
      default: break;
    }
  }

  /**
   * 4.9: eine Kanone – Pulverdruck (harter Knall mit schnellem Anstieg, Sub-Stoß), Mündungsknall im Mittelton, Holz-Resonanz des Rumpfs
   * (bandbegrenztes Rauschen um 220 Hz und ein tiefer Dreieckston, ausklingend). `k` = Tonhöhe (jede Kanone der Salve etwas anders)
   */
  private cannon(t: number, v: number, pan: number, k: number) {
    this.noise(t, 0.5, 0.5 * v, 900 * k, 'lowpass', undefined, pan, 110);
    this.tone(70 * k, t, 0.42, 'sine', 0.55 * v, 0.12, 34, 0.002, undefined, pan);
    this.noise(t, 0.04, 0.32 * v, 1500, 'bandpass', undefined, pan);
    this.noise(t + 0.02, 0.55, 0.14 * v, 220 * k, 'bandpass', undefined, pan, 160);
    this.tone(160 * k, t + 0.01, 0.5, 'triangle', 0.06 * v, 0.3, 118 * k, 0.01, undefined, pan);
  }

  /**
   * 4.9: Donner – Sub-Bass-Fall 65 → 28 Hz, scharfes Hochspannungs-Knistern im ersten Augenblick, dann drei Hallstufen des Sturms
   * (0,35 / 0,9 / 1,7 s später, jede tiefer gefiltert und leiser, mit viel Hallanteil). `k` = Nähe (1 = fern, 1,25 = ganz nah)
   */
  private thunderVoice(t: number, v: number, bus: AudioNode | undefined, k: number) {
    this.tone(65, t, 2.8, 'sine', 0.42 * v * k, 0.35, 28, 0.01, bus);
    this.tone(48, t + 0.05, 2.4, 'triangle', 0.18 * v * k, 0.35, 30, 0.04, bus);
    for (let i = 0; i < 12; i++) this.noise(t + Math.random() * 0.35, 0.015 + Math.random() * 0.02, (0.18 + Math.random() * 0.2) * v * k, 4500 + Math.random() * 3500, 'highpass', bus);
    this.noise(t, 0.4, 0.32 * v * k, 2000, 'highpass', bus, 0, 900);
    const stages: [number, number, number, number][] = [[0, 2.6, 0.48, 280], [0.35, 2.2, 0.3, 200], [0.9, 2.0, 0.2, 140], [1.7, 1.8, 0.12, 100]];
    for (const [o, d, g, f] of stages) this.noise(t + o, d, g * v * k, f, 'lowpass', bus, 0, 45);
  }

  /** Faji-Klang je Element */
  power(el: Element, vol = 1, at?: SoundPos) {
    if (bank.silent) { bank.play(el === 'licht' ? 'magic.lightrune' : 'magic.element'); return; }
    if (!this.ok('pow', 0.08)) return;
    // 4.93-Audio: Elementar-Entladung bzw. Lichtrunen-Impuls aus der Bank als Körper, darüber die Element-Farbe der Synthese (leiser)
    const sample = bank.play(el === 'licht' ? 'magic.lightrune' : 'magic.element', { vol: vol * 0.85, at: at ?? null, profile: 'naval', range: 0.4, rate: ELEMENT_RATE[el] ?? 1 });
    const v = sample ? vol * 0.55 : vol;
    if (at) { this.spatialOut = this.spatial(at, v, SPATIAL_CAT.mid, 'pow', 1); if (!this.spatialOut) return; }
    try { this.powerVoice(el, v); } finally { this.spatialOut = null; }
  }

  private powerVoice(el: Element, vol: number) {
    const t = this.ctx!.currentTime;
    const v = vol;
    switch (el) {
      case 'blitz': this.noise(t, 0.5, 0.5 * v, 3000, 'highpass'); this.tone(90, t, 0.6, 'sawtooth', 0.2 * v, 0.3, 40); break;
      case 'feuer': case 'flamme': this.noise(t, 0.9, 0.45 * v, 500, 'lowpass', undefined, 0, 1600); this.tone(140, t, 0.7, 'sawtooth', 0.12 * v, 0.3, 60); break;
      case 'eis': case 'frost': [88, 93, 96, 100].forEach((m, i) => this.tone(mtof(m), t + i * 0.04, 0.6, 'sine', 0.06 * v, 0.6)); this.noise(t, 0.4, 0.2 * v, 5000, 'highpass'); break;
      case 'erde': this.noise(t, 0.7, 0.5 * v, 200, 'lowpass'); this.tone(60, t, 0.6, 'sine', 0.4 * v, 0.1, 35); break;
      case 'schatten': this.tone(110, t, 0.9, 'sawtooth', 0.08 * v, 0.6, 70); this.noise(t, 0.8, 0.2 * v, 400, 'bandpass', undefined, 0, 150); break;
      case 'licht': [76, 81, 85, 88].forEach((m, i) => this.tone(mtof(m), t + i * 0.05, 0.9, 'triangle', 0.06 * v, 0.8)); break;
      case 'wasser': case 'flut': this.noise(t, 1, 0.3 * v, 600, 'lowpass', undefined, 0, 2000); break;
      case 'sturm': case 'wind': this.noise(t, 0.9, 0.35 * v, 500, 'bandpass', undefined, 0, 3000); break;
      case 'gift': this.noise(t, 0.6, 0.18 * v, 1400, 'bandpass'); for (let i = 0; i < 4; i++) this.tone(400 + Math.random() * 300, t + i * 0.1, 0.1, 'sine', 0.04 * v, 0.3, 200); break;
      case 'geist': this.tone(55, t, 1.2, 'sawtooth', 0.12 * v, 0.6, 50, 0.1); this.tone(mtof(62), t, 1, 'sine', 0.05 * v, 0.6); break;
      default: this.noise(t, 0.8, 0.35 * v, 900, 'bandpass'); this.tone(300, t, 0.6, 'sine', 0.08 * v, 0.4, 900);
    }
  }

  // ---------- Musik ----------

  // ---------- Orchester-Bausteine (alles live erzeugt) ----------

  /** Hall-Send der Spur, die gerade geplant wird (blendet mit der Spur ein und aus) */
  private curWet: AudioNode | null = null;

  /** Hall-Anteil einer Stimme */
  private toVerb(node: AudioNode, amount: number) {
    const s = this.ctx!.createGain(); s.gain.value = amount; node.connect(s); s.connect(this.curWet ?? this.verb);
  }

  /** Streicherfläche: verstimmte Sägezähne, weicher Einsatz, langes Ausklingen */
  private pad(notes: number[], t: number, d: number, g: number, out: AudioNode, bright = 1300) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.frequency.value = bright; f.Q.value = 0.4;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + Math.min(0.9, d * 0.4));
    v.gain.setValueAtTime(g, t + d * 0.8);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 1.4);
    for (const m of notes) for (const det of [-9, 0, 8]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 1.5);
    }
    f.connect(v); v.connect(out); this.toVerb(v, 0.7);
  }

  /** Tiefe Streicher (Celli/Kontrabass): gestrichen oder kurz gestoßen */
  private cello(m: number, t: number, d: number, g: number, out: AudioNode, short = false) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.frequency.value = short ? 900 : 650; f.Q.value = 0.8;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + (short ? 0.012 : 0.12));
    v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.05);
    }
    f.connect(v); v.connect(out); this.toVerb(v, short ? 0.25 : 0.4);
  }

  /** Kriegstrommel (Taiko): tiefer Schlag mit Fell-Rauschen */
  private taiko(t: number, g: number, out: AudioNode, pitch = 1) {
    const c = this.ctx!;
    const o = c.createOscillator(), v = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(40 * pitch, t + 0.4);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.006);
    v.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.connect(v); v.connect(out); this.toVerb(v, 0.45);
    o.start(t); o.stop(t + 0.75);
    const s = c.createBufferSource(), nf = c.createBiquadFilter(), nv = c.createGain();
    s.buffer = this.noiseBuf; nf.type = 'lowpass'; nf.frequency.value = 320 * pitch;
    nv.gain.setValueAtTime(g * 0.7, t); nv.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    s.connect(nf); nf.connect(nv); nv.connect(out); this.toVerb(nv, 0.3);
    s.start(t, Math.random()); s.stop(t + 0.2);
  }

  /** Rahmentrommel / kleine Trommel */
  private frame(t: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain();
    s.buffer = this.noiseBuf; f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.9;
    v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    s.connect(f); f.connect(v); v.connect(out); this.toVerb(v, 0.35);
    s.start(t, Math.random()); s.stop(t + 0.15);
  }

  /** Waldhorn: weicher als Trompete, warmer Filter-Einsatz */
  private horn(m: number, t: number, d: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(380, t);
    f.frequency.exponentialRampToValueAtTime(1500, t + 0.12);
    f.frequency.exponentialRampToValueAtTime(850, t + d);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.08);
    v.gain.setValueAtTime(g * 0.85, t + d * 0.7);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.25);
    for (const det of [-6, 5, 0]) {
      const o = c.createOscillator(); o.type = det === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.3);
    }
    f.connect(v); v.connect(out); this.toVerb(v, 0.6);
  }

  /** Chor („Aah“): Sägezahn durch zwei Vokal-Filter, langsames Vibrato */
  private choir(notes: number[], t: number, d: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const v = c.createGain();
    // je Ton zwei Stimmen: auf die Stimmenzahl normieren, sonst übersteuert ein voller Akkord
    g /= notes.length * 2;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + Math.min(1.1, d * 0.45));
    v.gain.setValueAtTime(g, t + d * 0.8);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 1.6);
    const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 5;
    const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1180; f2.Q.value = 7;
    f1.connect(v); f2.connect(v);
    const vib = c.createOscillator(); vib.frequency.value = 4.6;
    for (const m of notes) for (const det of [-11, 10]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      const vg = c.createGain(); vg.gain.value = mtof(m) * 0.006; vib.connect(vg); vg.connect(o.frequency);
      o.connect(f1); o.connect(f2); o.start(t); o.stop(t + d + 1.7);
    }
    vib.start(t); vib.stop(t + d + 1.7);
    v.connect(out); this.toVerb(v, 0.9);
  }

  /** Fidel: gestrichene Melodie mit Vibrato (ernster als das Akkordeon) */
  private fiddle(m: number, t: number, d: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const o = c.createOscillator(), f = c.createBiquadFilter(), lp = c.createBiquadFilter(), v = c.createGain();
    const vib = c.createOscillator(), vg = c.createGain();
    o.type = 'sawtooth'; o.frequency.value = mtof(m);
    vib.frequency.value = 5.8; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(mtof(m) * 0.009, t + 0.25);
    vib.connect(vg); vg.connect(o.frequency);
    f.type = 'peaking'; f.frequency.value = 1600; f.gain.value = 5;
    lp.type = 'lowpass'; lp.frequency.value = 2800;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.09);
    v.gain.setValueAtTime(g * 0.9, t + d * 0.75);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
    o.connect(f); f.connect(lp); lp.connect(v); v.connect(out); this.toVerb(v, 0.55);
    o.start(t); vib.start(t); o.stop(t + d + 0.25); vib.stop(t + d + 0.25);
  }

  /** Harfe/Laute: gezupfter Ton */
  private pluck(m: number, t: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const o = c.createOscillator(), f = c.createBiquadFilter(), v = c.createGain();
    o.type = 'triangle'; o.frequency.value = mtof(m);
    f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(600, t + 0.5);
    v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(f); f.connect(v); v.connect(out); this.toVerb(v, 0.5);
    o.start(t); o.stop(t + 1.15);
  }

  /** Spiccato-Streicher: kurz gestoßene Achtel/Sechzehntel, treiben das Seeschlacht-Ostinato */
  private spiccato(m: number, t: number, g: number, out: AudioNode, d = 0.12) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'bandpass'; f.frequency.value = Math.min(3200, mtof(m) * 3.2); f.Q.value = 0.7;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.006);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d);
    for (const det of [0]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.03);
    }
    f.connect(v); v.connect(out); this.toVerb(v, 0.3);
  }

  /** Tiefes Blech (Posaunen, Tuba): knurrender Einsatz, schwer und breit */
  private lowBrass(m: number, t: number, d: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.Q.value = 3;
    f.frequency.setValueAtTime(260, t);
    f.frequency.exponentialRampToValueAtTime(1300, t + 0.07);
    f.frequency.exponentialRampToValueAtTime(520, t + Math.max(0.12, d));
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.025);
    v.gain.setValueAtTime(g * 0.8, t + d * 0.6);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.12);
    for (const [det, oct] of (d > 0.4 && !this.lite ? [[-7, 0], [6, 0], [0, -12]] : [[-6, 0], [0, -12]]) as [number, number][]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m + oct); o.detune.value = det;
      // leichtes Anblasen von unten
      o.frequency.setValueAtTime(mtof(m + oct) * 0.97, t); o.frequency.exponentialRampToValueAtTime(mtof(m + oct), t + 0.05);
      o.connect(f); o.start(t); o.stop(t + d + 0.15);
    }
    f.connect(v); v.connect(out); this.toVerb(v, 0.45);
  }

  /** Trompete: hell und strahlend, verdoppelt die Heldenmelodie eine Oktave höher */
  private trumpet(m: number, t: number, d: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const f = c.createBiquadFilter(), v = c.createGain();
    f.type = 'lowpass'; f.Q.value = 1.5;
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(4200, t + 0.05);
    f.frequency.exponentialRampToValueAtTime(2200, t + d);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.03);
    v.gain.setValueAtTime(g * 0.85, t + d * 0.7);
    v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.15);
    for (const det of [-4, 5]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(f); o.start(t); o.stop(t + d + 0.2);
    }
    f.connect(v); v.connect(out); this.toVerb(v, 0.55);
  }

  /** Pauke: auf den Grundton gestimmt, mit Fell-Anschlag */
  private timpani(m: number, t: number, g: number, out: AudioNode) {
    const c = this.ctx!;
    const o = c.createOscillator(), v = c.createGain();
    const f0 = mtof(m);
    o.type = 'sine';
    o.frequency.setValueAtTime(f0 * 1.04, t); o.frequency.exponentialRampToValueAtTime(f0, t + 0.08);
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + 0.005);
    v.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(v); v.connect(out); this.toVerb(v, 0.5);
    o.start(t); o.stop(t + 1.15);
    const s = c.createBufferSource(), nf = c.createBiquadFilter(), nv = c.createGain();
    s.buffer = this.noiseBuf; nf.type = 'bandpass'; nf.frequency.value = f0 * 3; nf.Q.value = 1.2;
    nv.gain.setValueAtTime(g * 0.5, t); nv.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    s.connect(nf); nf.connect(nv); nv.connect(out);
    s.start(t, Math.random()); s.stop(t + 0.14);
  }

  /** Becken: anschwellend (in die nächste Phrase hinein) oder als Schlag mit langem Ausklang */
  private cymbal(t: number, d: number, g: number, out: AudioNode, swell: boolean) {
    const c = this.ctx!;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain();
    s.buffer = this.noiseBuf; s.loop = true;
    f.type = 'highpass'; f.frequency.value = 5200;
    if (swell) { v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + d); v.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.08); }
    else { v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + d); }
    s.connect(f); f.connect(v); v.connect(out); this.toVerb(v, 0.6);
    s.start(t, Math.random()); s.stop(t + d + 0.1);
  }

  // ---------- Musik ----------

  /**
   * Stimmung und Bedrohung (0 … 1) setzen. Erkundung ↔ Kampf blendet innerhalb des Stücks über die Schichten
   * (taktgenau, ohne Stückwechsel); nur Boss, Hafen, Nacht, Menü und Sieg wechseln das Stück.
   * naval = Seeschlacht (volles Blech, Taiko-Ensemble, Chor).
   */
  setMood(mood: Mood, intensity = 0, seaSong: SongId = 'sea', naval = false) {
    this.mood = mood;
    this.threatRaw = mood === 'battle' ? Math.max(1, intensity) : intensity;
    this.naval = naval;
    // ruhige Sonderstücke (Hafen, Nacht) nur ohne Gefahr – bei Gefahr übernimmt das Regionsstück mit Kampfschicht
    const calm = intensity < 0.35;
    this.wantSong = mood === 'menu' ? 'menu' : mood === 'boss' ? 'boss' : mood === 'victory' ? 'victory'
      : mood === 'harbor' && calm ? 'harbor' : mood === 'night' && calm ? 'night' : seaSong;
  }

  /** Geglättete Bedrohung, wie die Musik sie hört (für Anzeige und Tests) */
  get musicThreat() { return this.threatS; }

  /** Neues Stück einblenden, laufende ausblenden (weicher Übergang statt hartem Schnitt) */
  private switchTo(id: SongId) {
    const c = this.ctx!;
    const t = c.currentTime;
    const urgent = id === 'battle' || id === 'boss';
    const cur = this.players.find((p) => !p.fading);
    const fadeOut = urgent ? 1.6 : 3.8;
    for (const p of this.players) if (!p.fading) {
      p.fading = true;
      for (const node of [p.gain, p.wet]) {
        node.gain.cancelScheduledValues(t);
        node.gain.setValueAtTime(node.gain.value, t);
        node.gain.linearRampToValueAtTime(0.0001, t + fadeOut);
      }
      // Hall noch ausklingen lassen, bevor die Spur abgebaut wird
      p.endAt = t + fadeOut + 0.2;
    }
    const trim = SONG_TRIM[id] ?? 1;
    const gain = c.createGain(), wet = c.createGain();
    for (const node of [gain, wet]) {
      node.gain.setValueAtTime(0.0001, t);
      node.gain.linearRampToValueAtTime(trim, t + (urgent ? 0.8 : 3.2));
    }
    gain.connect(this.musicMix);
    wet.connect(this.verb);
    // Schichten: je Schicht trockene und Hall-Lautstärke, dazu drei Stereo-Plätze (Orchesteraufstellung)
    const stem = {} as Record<Stem, GainNode>, stemWet = {} as Record<Stem, GainNode>, bus = {} as Record<Stem, [AudioNode, AudioNode, AudioNode]>;
    const lv = this.stemLevels(id);
    for (const k of STEMS) {
      stem[k] = c.createGain(); stem[k].gain.value = lv[k] * STEM_TRIM[k]; stem[k].connect(gain);
      stemWet[k] = c.createGain(); stemWet[k].gain.value = lv[k] * STEM_TRIM[k]; stemWet[k].connect(wet);
      if (this.lite) bus[k] = [stem[k], stem[k], stem[k]];
      else {
        // seitliche Plätze: Panner verteilen die Leistung auf zwei Kanäle (−3 dB gegenüber der Mitte) – ausgleichen
        const l = c.createStereoPanner(), r = c.createStereoPanner(), lg = c.createGain(), rg = c.createGain();
        l.pan.value = -0.45; r.pan.value = 0.45; lg.gain.value = rg.gain.value = 1.35;
        lg.connect(l); rg.connect(r); l.connect(stem[k]); r.connect(stem[k]);
        bus[k] = [lg, stem[k], rg];
      }
    }
    // am nächsten Schlag des alten Stücks einsetzen, damit es nicht holpert
    const start = cur ? Math.max(t + 0.05, cur.next) : t + 0.1;
    const pl: MusicPlayer = { id, gain, wet, step: 0, next: start, fading: false, endAt: Infinity, stem, stemWet, bus, sting: false, hot: { base: Infinity, explore: 0, tension: 0, combat: 0 } };
    this.players.push(pl);
    this.songSince = t;
    // Kampfbeginn mit eigenem Stück (Boss): großer Trommel- und Hornschlag
    if (urgent && cur && cur.id !== 'battle' && cur.id !== 'boss') {
      this.curWet = wet;
      this.taiko(start, 0.5, gain, 0.8); this.taiko(start + 0.02, 0.4, gain, 1.15);
      const ch = SONGS[id].bars[0].chord;
      if (ch) for (const n of ch) this.horn(n - 12 + (SONGS[id].transpose ?? 0), start, 1.4, 0.05, gain);
      this.curWet = null;
    }
  }

  /** Reine Kampfstücke (Boss, Sturm, Schlacht) spielen alle Schichten voll */
  private isFight(id: SongId) { return id === 'battle' || id === 'boss' || id === 'storm'; }

  /**
   * Lautstärke je Schicht aus der Bedrohung (gleichmäßige Leistung beim Überblenden: cos/sin):
   * Erkundung verschwindet, Spannung kommt früh und tritt zurück, wenn der volle Kampf einsetzt.
   */
  private stemLevels(id: SongId): Record<Stem, number> {
    if (this.isFight(id)) return { base: 1, explore: 1, tension: 1, combat: 1 };
    const th = this.threatS;
    const combat = Math.sin(smoothstep(0.3, 0.85, th) * Math.PI / 2);
    return {
      base: 1,
      explore: Math.cos(smoothstep(0.15, 0.8, th) * Math.PI / 2),
      tension: smoothstep(0.08, 0.4, th) * (1 - 0.45 * smoothstep(0.6, 1, th)),
      combat,
    };
  }

  private scheduleMusic(dt: number) {
    const c = this.ctx!;
    const t = c.currentTime;
    // Bedrohung glätten: schnell rein (≈ 1 s), nach 4 s Ruhe langsam wieder raus (≈ 6 s)
    if (this.threatRaw >= this.threatS - 0.02) { this.threatS += (this.threatRaw - this.threatS) * Math.min(1, dt / 0.9); this.threatHold = 4; }
    else if ((this.threatHold -= dt) <= 0) this.threatS += (this.threatRaw - this.threatS) * Math.min(1, dt / 6);
    // Kampfbeginn: Schlag am nächsten Taktanfang, wenn die Bedrohung die Kampfschwelle überschreitet
    this.stingT -= dt;
    const fightNow = this.threatS > 0.55;
    const active = this.players.find((p) => !p.fading);
    if (fightNow && this.stingT <= 0 && active && !this.isFight(active.id) && this.threatRaw > 0.6) { active.sting = true; this.stingT = 25; }
    if (!fightNow && this.threatS < 0.2) this.stingT = Math.min(this.stingT, 0);
    // Stück wechseln (nicht für Kampf: der läuft über die Schichten)
    if (!active) this.switchTo(this.wantSong);
    else if (active.id !== this.wantSong) {
      const leavingFight = this.isFight(active.id) && !this.isFight(this.wantSong);
      const hold = leavingFight ? 7 : this.isFight(this.wantSong) ? 0 : 3;
      if (t - this.songSince > hold) this.switchTo(this.wantSong);
    }
    // Schichten nachführen (weich, damit das Überblenden nie springt)
    for (const p of this.players) {
      if (p.fading) continue;
      const lv = this.stemLevels(p.id);
      for (const k of STEMS) { p.stem[k].gain.setTargetAtTime(lv[k] * STEM_TRIM[k], t, 0.3); p.stemWet[k].gain.setTargetAtTime(lv[k] * STEM_TRIM[k], t, 0.3); }
    }
    const tens = this.threatS;
    this.layerTension += (tens - this.layerTension) * 0.06;
    for (const p of this.players) this.schedulePlayer(p);
    this.curWet = null;
    this.players = this.players.filter((p) => {
      // Spur erst abbauen, wenn auch der Hall verklungen ist
      if (p.endAt + 3.5 < t) { p.gain.disconnect(); p.wet.disconnect(); return false; }
      return true;
    });
  }

  private schedulePlayer(p: MusicPlayer) {
    const c = this.ctx!;
    if (p.fading && p.next > p.endAt) return;
    if (p.next < c.currentTime) p.next = c.currentTime + 0.05;
    const song = SONGS[p.id];
    const st = song.tempo;
    const tr = song.transpose ?? 0;
    const fight = this.isFight(p.id);
    const boss = p.id === 'boss';
    const mystic = p.id === 'night' || p.id === 'abyss';
    const naval = this.naval || p.id === 'storm';
    const lite = this.lite;
    // Ausgang einer Schicht an einem Stereoplatz (0 links, 1 Mitte, 2 rechts); der Hall folgt der Schicht
    const S = (k: Stem, side: 0 | 1 | 2 = 1) => { this.curWet = p.stemWet[k]; return p.bus[k][side]; };
    // nur Schichten planen, die man hört (spart Rechenzeit; geplant wird 0,2 s im Voraus, das Einblenden dauert länger)
    const lvNow = this.stemLevels(p.id);
    const now = c.currentTime;
    for (const k of STEMS) if (lvNow[k] > 0.015) p.hot[k] = now + 1.5;
    const on = (k: Stem) => fight || p.hot[k] > now;
    while (p.next < c.currentTime + 0.2) {
      const spb = song.steps;
      const s = p.step % spb;
      const barNo = Math.floor(p.step / spb);
      const barIdx = barNo % song.bars.length;
      const verse = Math.floor(barNo / song.bars.length);
      const bar = song.bars[barIdx];
      const t = p.next;
      const half = spb === 6 ? 3 : 4;
      const barLen = st * spb;
      // Die Melodie atmet: in ruhigen Stücken pausiert sie jede dritte Strophe – dann tragen Streicher, Hörner und Chor
      const rest = !fight && p.id !== 'menu' && verse % 3 === 2;
      const root = bar.bass[0] + tr;

      // ---------- Grund: Streicherfläche, Hörner, Bass ----------
      if (s === 0 && bar.chord) {
        const ch = bar.chord.map((n) => n + tr - 12);
        this.pad(ch, t, barLen, fight ? 0.018 : mystic ? 0.024 : rest ? 0.036 : 0.028, S('base'), fight ? 1600 : 1150);
        const choirOn = boss || p.id === 'abyss' || (p.id === 'menu' && verse % 2 === 1) || (fight && barIdx % 2 === 0) || (!mystic && rest) || (p.id === 'sea' && verse % 2 === 1);
        if (choirOn) this.choir(bar.chord.map((n) => n + tr), t, barLen, boss ? 0.16 : fight ? 0.07 : 0.1, S(fight ? 'combat' : 'explore'));
        // weiche, tiefe Horn-Schwellung alle zwei Takte: Weite statt Lautstärke
        if (!fight && barIdx % 2 === 0) for (const nn of bar.chord.slice(0, 2)) this.horn(nn + tr - 12, t + st * 0.5, barLen * 1.6, rest ? 0.026 : 0.016, S('explore', 2));
        // leiser Paukenwirbel am Ende jeder Phrase
        if (barIdx % 4 === 3 && on('tension')) for (let r = 0; r < 6; r++) this.taiko(t + barLen * 0.6 + r * st * 0.25, (fight ? 0.12 : 0.06) * (0.4 + r * 0.12), S('tension'), 0.75);
      }
      if (s === 0 || s === half) {
        this.cello(bar.bass[s ? 1 : 0] + tr, t, st * (half - 0.2), 0.06, S('base', 0));
        if (s === 0) this.cello(root - 12, t, st * (spb - 0.3), fight ? 0.06 : 0.045, S('base'));
      }

      // ---------- Erkundung: Melodie auf Fidel/Flöte, Gegenstimme, Laute ----------
      const m = bar.mel[s];
      if (m && !rest) {
        const n = m + tr;
        if (fight || p.id === 'menu' || p.id === 'victory') this.horn(n - (boss ? 12 : 0), t, st * 2, boss ? 0.055 : 0.045, S('base'));
        else if (on('explore')) {
          if (mystic) this.flute(n, t, st * 2.8, 0.065, S('explore'));
          else this.fiddle(n, t, st * 2.2, p.id === 'harbor' ? 0.055 : 0.05, S('explore', 0));
          // in der zweiten Strophe verdoppeln Hörner die Fidel (größer, epischer)
          if (!mystic && verse % 2 === 1 && s % 2 === 0) this.horn(n - 12, t, st * 1.8, 0.026, S('explore', 2));
        }
      }
      if (bar.alt?.[s] && verse % 2 === 1 && !rest && on('explore')) this.flute(bar.alt[s]! + tr, t, st * 2.4, 0.038, S('explore', 2));
      if (p.id === 'harbor' && bar.chord && s % 2 === 1 && on('explore')) for (const nn of bar.chord) this.pluck(nn + tr, t, 0.028, S('explore', 0));

      // ---------- Spannung: treibendes Celli-Ostinato, Pauke auf dem Grundton ----------
      if (on('tension')) {
        this.cello(root + (s % 2 ? 12 : 0), t, st * 0.8, fight ? 0.022 : 0.028, S('tension', 0), true);
        if (s === 0) this.timpani(root - 12, t, 0.16, S('tension'));
        if (s === half) this.timpani(root - 5, t, 0.1, S('tension'));
      }

      // ---------- Kampf (Seeschlacht): Taiko-Ensemble, Spiccato, Blech, Chor, Becken ----------
      if (!fight && on('combat') && bar.chord) {
        const chord = bar.chord.map((n) => n + tr);
        // Heldenmelodie: Hörner tragen das Thema (auch in der Atempause), Trompeten strahlen darüber, auf See Posaunen darunter
        const mel = bar.mel[s] || (rest && s === 0 ? chord[2] : 0);
        if (mel) {
          const n = mel + tr * (bar.mel[s] ? 1 : 0);
          this.horn(n, t, st * 2.1, 0.05, S('combat', 2));
          if (s % 2 === 0) this.trumpet(n + (n < 72 ? 12 : 0), t, st * 1.6, naval ? 0.03 : 0.018, S('combat', 2));
          if (naval && s % half === 0) this.lowBrass(n - 24, t, st * 1.8, 0.04, S('combat', 2));
        }
        // Spiccato-Streicher in Sechzehnteln: Grundton – Quinte – Oktave, Akzent auf den Schlägen
        const fig = [root + 12, root + 19, root + 24, root + 19];
        for (let h = 0; h < 2; h++) {
          if (lite && h === 1) break;
          const acc = h === 0 && (s === 0 || s === half) ? 1.35 : 1;
          this.spiccato(fig[(s * 2 + h) % 4], t + h * st * 0.5, 0.042 * acc, S('combat', 0), st * 0.45);
        }
        // tiefes Blech-Ostinato („DAM – da DAM da“) auf dem Grundton
        if (naval && (s === 0 || s === half)) this.lowBrass(root, t, st * 0.9, 0.05, S('combat', 2));
        if (naval && (s === half - 1 || s === spb - 1)) this.lowBrass(root, t, st * 0.45, 0.03, S('combat', 2));
        // Taiko-Ensemble: große Trommeln auf den Schlägen, Vorschlag vor dem Takt, kleine Trommeln dazwischen
        if (s === 0 || s === half) {
          this.taiko(t, 0.46, S('combat'), s ? 1.05 : 0.8);
          if (naval && !lite) this.taiko(t + 0.012, 0.32, S('combat', 0), s ? 0.7 : 0.6);
        }
        if (s === spb - 1) { this.taiko(t, 0.18, S('combat', 2), 1.3); this.taiko(t + st * 0.5, 0.24, S('combat', 2), 1.2); }
        if (s % 2 === 1) this.frame(t, 0.04, S('combat', 0));
        // Blechakkord und großer Chor („Oh“) auf jedem zweiten Takt
        if (s === 0 && barIdx % 2 === 0) {
          for (const nn of chord) this.horn(nn - 12, t, st * 3, 0.026, S('combat', 2));
          if (!lite) this.choir(chord, t, barLen * 2, naval ? 0.12 : 0.08, S('combat'));
        }
        // Becken: Schwellung in jede neue Phrase, Schlag auf ihren ersten Schlag
        if (barIdx % 4 === 3 && s === half) this.cymbal(t, st * half, 0.05, S('combat', 2), true);
        if (barIdx % 4 === 0 && s === 0) this.cymbal(t, 2.2, 0.045, S('combat', 2), false);
      }

      // ---------- Kampfbeginn: großer Schlag am Taktanfang (unabhängig von den Schichten) ----------
      if (p.sting && s === 0) {
        p.sting = false;
        this.curWet = p.wet;
        this.taiko(t, 0.55, p.gain, 0.7); this.taiko(t + 0.015, 0.45, p.gain, 1.1);
        this.cymbal(t, 2.6, 0.06, p.gain, false);
        if (bar.chord) for (const nn of bar.chord) this.lowBrass(nn + tr - 12, t, barLen * 0.9, 0.035, p.gain);
      }

      // ---------- Reine Kampfstücke (Boss, Sturm): Kriegstrommeln und Bläserstöße wie bisher ----------
      if (fight) {
        const out = S('combat');
        this.cello(root + (s % 2 ? 12 : 0), t, st * 0.8, 0.022, out, true);
        if (s === 0) this.taiko(t, 0.14, out, 0.9);
        if (s === 0 || s === half) this.taiko(t, 0.42, out, s ? 1.1 : 0.85);
        if (spb === 8 && s === 7) this.taiko(t, 0.18, out, 1.35);
        if (spb === 6 && s === 5) this.taiko(t, 0.16, out, 1.3);
        if (s === half - 1 || s === spb - 1) this.frame(t, 0.035, out);
        if (s === 0 && barIdx % 2 === 0 && bar.chord) for (const nn of bar.chord) this.horn(nn + tr - 12, t, st * 3, 0.022, S('combat', 2));
        if (boss && s === 0) this.cello(root - 24, t, barLen, 0.07, out);
        if (naval && (s === 0 || s === half)) this.lowBrass(root, t, st * 0.9, 0.04, S('combat', 2));
        if (barIdx % 4 === 3 && s === half) this.cymbal(t, st * half, 0.045, S('combat', 2), true);
      }
      p.next += st;
      p.step++;
    }
  }

  update(dt: number) {
    this.clock += dt;
    if (!this.running) return;
    this.updateAmbience(dt);
    // 4.7D: der Prolog-Soundtrack verdrängt Datei- und Stimmungsmusik, solange er läuft (er spielt seine Puffer selbst ab)
    if (this.pro.on) {
      if (this.director) this.director.enabled = false;
      this.musicMix.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.2);
      return;
    }
    const d = this.director;
    if (d && this.musicCtx) d.update(this.musicCtx, dt);
    const files = !!d && d.active;
    this.fileSince = files ? this.fileSince + dt : 0;
    this.musicMix.gain.setTargetAtTime(files ? 0 : 1.4, this.ctx!.currentTime, files ? 1.2 : 0.4);
    if (files && this.fileSince > 4) {
      for (const p of this.players) { p.gain.disconnect(); p.wet.disconnect(); }
      this.players = [];
    } else this.scheduleMusic(dt);
  }

  get currentMood() { return this.mood; }

  // ---------- 4.7D: Prolog-Soundtrack (vorab gerenderte Sätze) und Umgebungsklang der Regie ----------

  /**
   * Der Prolog-Soundtrack läuft (`true`) bzw. ist vorbei: solange er spielt, schweigen Datei- und Stimmungsmusik. Die Sätze selbst spielt
   * der `PrologueScorePlayer` (audio/prologueScore.ts) über `scoreOut()` in den Musik-Bus.
   */
  scoreActive(on: boolean) {
    if (on === this.pro.on) return;
    this.pro.on = on;
    if (!on && this.director) this.director.enabled = true;
  }

  /** Läuft gerade der Prolog-Soundtrack? (Prüfungen) */
  get prologueOn(): boolean { return this.pro.on; }

  /** Ziel für den Prolog-Soundtrack: Audio-Kontext, Musik-Bus und eine Raumantwort für den Orchester-Hall (null ohne Audio) */
  scoreOut(): { ctx: AudioContext; out: AudioNode; impulse: AudioBuffer } | null {
    if (!this.ctx || !this.musicBus) return null;
    return { ctx: this.ctx, out: this.musicBus, impulse: this.impulse(2.8, 2.4) };
  }

  /**
   * Umgebungsklang der Prolog-Regie (null = wieder das Spiel). `fast` = harte Übergänge (absolute Stille nach dem Musik-Stopp in Szene 1).
   */
  prologueAmbience(a: Partial<Ambience> | null, fast = false) {
    this.ambFast = fast;
    this.ambLock = a ? { waves: 0, wind: 0, rain: 0, town: 0, gulls: 0, deep: 0, sailwind: 0, bow: 0, creak: 0, ...a } : null;
  }

  /** Herzschlag (Schwarzblende, Sturz ins Wasser): dumpfes „Lub-Dub“ */
  heartbeat(vol = 1) {
    if (!this.running) return;
    const c = this.ctx!, t = c.currentTime + 0.02;
    for (const [dt, g, f0] of [[0, 0.55, 62], [0.26, 0.38, 54]] as [number, number, number][]) {
      const o = c.createOscillator(), v = c.createGain(), lp = c.createBiquadFilter();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0, t + dt); o.frequency.exponentialRampToValueAtTime(34, t + dt + 0.22);
      lp.type = 'lowpass'; lp.frequency.value = 180;
      v.gain.setValueAtTime(0.0001, t + dt); v.gain.exponentialRampToValueAtTime(g * vol * this.vols.sfx, t + dt + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.3);
      o.connect(lp); lp.connect(v); v.connect(this.sfxBus);
      o.start(t + dt); o.stop(t + dt + 0.34);
    }
  }
}

export const audio = new AudioEngine();
