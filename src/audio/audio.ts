// Klang-Engine: die Ereignis-Schnittstelle des Spiels (`audio.play('swing')`, `audio.kinoBegin(…)`, `audio.voiceLine(…)` …).
// Patch 4.93-Audio: Kontext, Busse, Mischpult, Raumklang, Unterdeck-Filter, Sidechain und alle Klangdateien gehören der EINEN zentralen
// `AudioSampleBank` (`AudioSampleBank.ts`).
// Patch 4.9.8a: jeder Effekt ist eine echte Aufnahme aus der Bank (ElevenLabs-Klänge in public/audio/498a, die geschützten 4.9.6b-Aufnahmen,
// die 4.93-Schichten der Ultimates und des Säbel-Kits) – es gibt KEINE Web-Audio-Synthese für Effekte, Umgebung oder Kino-Klang mehr (die
// Kino-DSP und alle prozeduralen Effekt-Stimmen sind entfernt). Fehlt ein Sample noch, schweigt der Klang dieses eine Mal und lädt nach.
// Sprachaufnahmen sind stillgelegt: Dialoge und Kampfrufe laufen nur als Text (`voiceLine`/`heroCry` geben den Text zurück).
// Die Umgebung spielt das Insel-Klangbild (`islandSoundscape.ts`, Daten in `data/islandAudio.ts`) – erst nach „Welt betreten“ (`enterWorld`),
// die Rückkehr ins Hauptmenü beendet alles (`stopWorld`). Die Musik (Dateimusik des MusicDirectors und die prozedurale Orchester-Musik als
// Rückfall) ist unverändert.

import type { MusicSector } from '../data/musicTracks';
import { SONGS, type SongId } from './songs';
import { MusicDirector, type MusicContext, type NowPlaying } from './musicDirector';
import { smoothstep } from '../core/mathUtil';
import { clamp01 } from '../core/mathUtil';
import { KINO_CUES } from './kinoCues';
import { CHARGE_BEATS, DIRECTOR_TIMELINES, SABRE_ULT, type DirectorActionId } from '../graphics/endgameDirector';
import { SABRE_MUSIC, SABRE_SOUNDS } from '../data/sabreForms';
import { MOCAP_SFX } from '../data/mocap496b';
import { BANK, bank, distanceGain, voiceText, VOICE_LINES, type BankVoice, type PlayOpts, type RangeProfile } from './AudioSampleBank';
import { IslandSoundscape, NO_PLACE, type SoundPlace } from './islandSoundscape';

export type Mood = 'menu' | 'sea' | 'harbor' | 'night' | 'battle' | 'boss' | 'victory';
export type Sfx =
  | 'punch' | 'boom' | 'broadside' | 'splash' | 'hit' | 'heavy' | 'swing' | 'clang' | 'parry' | 'hurt' | 'roll'
  | 'coin' | 'treasure' | 'ui' | 'uiBack' | 'dig' | 'roar' | 'sink' | 'crack' | 'level' | 'win' | 'quest' | 'eat'
  | 'fanfareRare' | 'fanfareEpic' | 'fanfareLegend' | 'victory' | 'switch'
  | 'bell' | 'horn' | 'foghorn' | 'thunder' | 'shard' | 'ko' | 'board' | 'sail' | 'whoosh' | 'crit' | 'cutin' | 'step'
  // 4.6C: Anime-Kampfklang (Zwischensequenz, Impact-Frame, Stil-Signaturen, Elemente, Klingen-Clash)
  | 'cineDrop' | 'impactCrack' | 'sheathClick' | 'cycloneWhine' | 'quakeRumble' | 'voidRumble' | 'fireRoar' | 'iceShatter' | 'thunderClap'
  | 'clash' | 'chase' | 'tidalRoar' | 'windHowl' | 'sunChoir' | 'moonChime' | 'ghostVolley' | 'bladeWave' | 'eruption'
  // 4.9: eigene Signaturen je Klasse und Element, pfeifende Kanonenkugel und krachendes Holz beim Einschlag
  | 'fistQuake' | 'bladeHiss' | 'fireHiss' | 'whipCrack' | 'choirBell' | 'ballWhistle' | 'woodImpact'
  // 4.9.8a: neue Auslöser (Muskete, Nachladen, Anker, Karte, Ausrüsten, Auftrag erfüllt, Zeiger über Knöpfen)
  | 'musket' | 'reload' | 'anchor' | 'map' | 'equip' | 'equipMetal' | 'questDone' | 'hover'
  // 4.9.8a-Fix: Kanonenkugel schlägt an Land, in Fels oder Mauer ein (Erde, Stein, Splitter – kein Wasser)
  | 'landhit';

/** Die Klänge des Anime-Kampfes (4.6C) – Prüfungen spielen jeden einmal ab */
export const ANIME_SFX: readonly Sfx[] = [
  'cineDrop', 'impactCrack', 'sheathClick', 'cycloneWhine', 'quakeRumble', 'voidRumble', 'fireRoar', 'iceShatter', 'thunderClap',
  'clash', 'chase', 'tidalRoar', 'windHowl', 'sunChoir', 'moonChime', 'ghostVolley', 'bladeWave', 'eruption',
  'fistQuake', 'bladeHiss', 'fireHiss', 'whipCrack', 'choirBell', 'ballWhistle', 'woodImpact',
];

/** Weltposition eines Klangs (y optional: sonst etwa Bodenhöhe beim Hörer) */
export interface SoundPos { x: number; y?: number; z: number }
export type Element = string;

/** Zeiten einer Regie-Aktion (Seewelt: `kinoTm`): Ende Akt 1, Treffer, Dauer, Stille vor dem Einschlag, Apex-Stille */
export interface KinoTimes { t1: number; t2: number; total: number; silenceMs: number; apexMs?: number }
/** Vorlauf der Kino-Klänge (s): geplante Starts liegen sicher in der Zukunft des Klang-Takts */
const KINO_LEAD = 0.012;
/** ein Start ohne Staffelung */
const NOW: readonly number[] = [0];

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Umgebungsschichten (je 0 … 1): Meer, Wind, Regen, Stadt, Möwen, Tiefe; auf See dazu Wind in den Segeln, Bugwelle und knarzendes Schiffsholz.
 * 4.9.8a: gespielt vom Insel-Klangbild (Aufnahmen), `town` übernehmen die Punktquellen der Insel.
 */
interface Ambience { waves: number; wind: number; rain: number; town: number; gulls: number; deep: number; sailwind: number; bow: number; creak: number; harbor?: number;
  /** 4.9.8a-Polish: Orkan-Stärke 0 … 1 (lautere, hellere Wind-, Meer-, Regen- und Bugwellen-Schichten, häufigere Böen) */
  storm?: number }

/** Effekte, die die Musik kurz absenken (Pegel, Haltezeit in s) */
const DUCK: Partial<Record<Sfx, [number, number]>> = {
  fanfareRare: [0.55, 1.2], fanfareEpic: [0.45, 1.8], fanfareLegend: [0.4, 2.4], victory: [0.4, 2.2], level: [0.6, 1.2], quest: [0.65, 0.9], win: [0.6, 1.0],
  ko: [0.45, 1.5], sink: [0.6, 1.2], thunder: [0.65, 0.8], horn: [0.6, 1.0], foghorn: [0.7, 2.6], bell: [0.7, 0.8], cutin: [0.55, 1.2], roar: [0.6, 1.0], shard: [0.75, 0.5],
  cineDrop: [0.3, 1.1], impactCrack: [0.4, 1.0], thunderClap: [0.5, 1.0], voidRumble: [0.55, 1.6], quakeRumble: [0.55, 1.6], tidalRoar: [0.6, 1.4],
  fireRoar: [0.65, 1.2], windHowl: [0.65, 1.2], sunChoir: [0.6, 1.4], moonChime: [0.6, 1.4], ghostVolley: [0.65, 0.8],
  fistQuake: [0.6, 1.2], whipCrack: [0.6, 0.9], choirBell: [0.65, 1.4], questDone: [0.65, 1.0],
};

/** Reglerstand für Einstellungsmenü und HUD */
export interface AudioPrefs { masterVolume: number; musicVolume: number; sfxVolume: number; ambienceVolume: number; voiceVolume: number; muted: boolean; muteWhenUnfocused: boolean }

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
 * quadratischer Entfernungsdämpfung und Luft-Tiefpass (`AudioSampleBank.distanceGain`/`airCutoffHz`); `range` verkürzt leise Klänge.
 * 4.9.8a: `prio` = Vorrang unter den höchstens 20 Raumklängen (Schritte anderer 0, Kampf 1, Kanonen/Explosionen 2)
 */
interface SpatialCat { profile: RangeProfile; range: number; prio: number }
const SPATIAL_CAT: Record<'near' | 'combat' | 'loud' | 'mid', SpatialCat> = {
  /** Schritte: halbe Fußkampf-Reichweite */
  near: { profile: 'foot', range: 0.5, prio: 0 },
  /** Hiebe, Treffer, Paraden: 90 m */
  combat: { profile: 'foot', range: 1, prio: 1 },
  /** Kanonen, Explosionen, Einschläge, Untergang: 650 m */
  loud: { profile: 'naval', range: 1, prio: 2 },
  /** Element-Klänge, Feuer: 260 m */
  mid: { profile: 'naval', range: 0.4, prio: 1 },
};

/** Waffe der Spielfigur für den Hieb-Klang (Basis-Slots Phase 1) */
export type WeaponSound = 'saebel' | 'langschwert' | 'grossschwert' | 'dolch' | 'faust' | 'faji' | 'licht';

/**
 * Sample-Zuordnung eines Effekts der Engine: Kennung im Manifest der Audio-Bank, Pegel-/Tonhöhen-Faktor, zweite Schicht (`also`) und
 * gestaffelte Wiederholungen (`times`, s – die Breitseite feuert drei Kanonen nacheinander)
 */
interface SfxCue { id: string; gain?: number; rate?: number; also?: string; alsoGain?: number; times?: readonly number[] }

/**
 * Welche Samples der Audio-Bank die Effekte der Engine spielen. 4.9.8a: JEDER Effekt hat eine Aufnahme (Test); Schritte und Hiebe hängen
 * zusätzlich an Untergrund bzw. Waffe (`cueFor`).
 */
export const SFX_CUES: Readonly<Record<Exclude<Sfx, 'step' | 'swing'>, SfxCue>> = Object.freeze({
  // Faustkampf (4.93-Schichten, geschützt)
  punch: { id: 'fist.impact' },
  heavy: { id: 'fist.bone' },
  crit: { id: 'fist.finisher', gain: 0.8 },
  crack: { id: 'fist.bone', gain: 0.7, rate: 1.1 },
  fistQuake: { id: 'fist.shockwave' },
  quakeRumble: { id: 'fist.shockwave', gain: 0.75 },
  eruption: { id: 'fist.shockwave', rate: 0.9 },
  // Klingen (4.9.8a)
  hit: { id: 'k.hit' },
  clang: { id: 'k.parry', gain: 0.8 },
  parry: { id: 'k.parry' },
  clash: { id: 'k.parry', rate: 0.9 },
  bladeHiss: { id: 'k.swing_light' },
  bladeWave: { id: 'k.swing_heavy' },
  sheathClick: { id: 'sabre_sheath_click', gain: 0.8 },
  hurt: { id: 'k.hurt' },
  ko: { id: 'k.hurt', rate: 0.86, gain: 1.1 },
  roll: { id: 'k.roll' },
  musket: { id: 'k.musket' },
  reload: { id: 'k.reload' },
  // Bewegung (4.9.6b-Aufnahme, geschützt)
  whoosh: { id: 'p496.sfx_dash' },
  chase: { id: 'p496.sfx_dash', rate: 1.08 },
  cycloneWhine: { id: 'p496.sfx_dash', rate: 0.8 },
  // Faji-Formen der Wirker und Priester: Elementar-Entladung bzw. Lichtrunen-Impuls, je Element gestimmt
  fireHiss: { id: 'magic.element', rate: 0.88 },
  fireRoar: { id: 'magic.element', rate: 0.84 },
  iceShatter: { id: 'magic.element', rate: 1.18 },
  tidalRoar: { id: 'magic.element', rate: 0.94 },
  windHowl: { id: 'magic.element', rate: 1.04 },
  whipCrack: { id: 'magic.element', rate: 1.08 },
  voidRumble: { id: 'magic.element', rate: 0.8 },
  ghostVolley: { id: 'magic.element', rate: 0.78 },
  // 4.9.8a-Fix: Lichtkunst ohne Glocke (vorher der Lichtrunen-Glockenschlag – „Ding-Dong“ bei jedem Heilen und Segnen)
  sunChoir: { id: 'k.cast_light' },
  moonChime: { id: 'k.cast_light', rate: 0.86 },
  choirBell: { id: 'k.cast_light', rate: 0.93 },
  // Ultimates (4.93-Schichten, geschützt)
  cineDrop: { id: 'ult.beat1' },
  // 4.9.8a-Fix: Wucht statt Glocke – der Klingen-Nachhall (`ult.ring`, zwei Tonhöhen = „Ding-Dong“) klang bei jeder Einblendung und jedem Einschlag
  impactCrack: { id: 'ult.subpunch', also: 'k.cutin', alsoGain: 0.6 },
  cutin: { id: 'k.cutin' },
  // Seekampf und Schiff (4.9.8a; Enterhaken und Taue aus 4.93)
  boom: { id: 's.cannon' },
  broadside: { id: 's.cannon', times: [0, 0.12, 0.27] },
  woodImpact: { id: 's.woodhit' },
  splash: { id: 's.splash' },
  landhit: { id: 's.landhit' },
  sink: { id: 's.sink' },
  ballWhistle: { id: 's.whistle' },
  foghorn: { id: 's.foghorn' },
  horn: { id: 's.foghorn', rate: 1.2, gain: 0.8 },
  roar: { id: 's.roar' },
  sail: { id: 's.sail' },
  anchor: { id: 's.anchor' },
  board: { id: 'ship.grapple', also: 'ship.rope', alsoGain: 0.8 },
  // Wetter
  thunder: { id: 'w.thunder' },
  thunderClap: { id: 'w.strike' },
  bell: { id: 'z.bell' },
  // Beute, Oberfläche, Fortschritt
  coin: { id: 'u.coins' },
  shard: { id: 'u.coins', rate: 1.25, gain: 0.8 },
  treasure: { id: 'u.chest' },
  dig: { id: 'u.dig' },
  eat: { id: 'u.drink' },
  ui: { id: 'u.click' },
  uiBack: { id: 'u.back' },
  switch: { id: 'u.click', gain: 0.8, rate: 1.06 },
  hover: { id: 'u.hover' },
  map: { id: 'u.map' },
  equip: { id: 'u.equip_leather' },
  equipMetal: { id: 'u.equip_metal' },
  quest: { id: 'u.quest_accept' },
  questDone: { id: 'u.quest_done' },
  win: { id: 'u.quest_done' },
  fanfareRare: { id: 'u.quest_done' },
  level: { id: 'u.levelup' },
  fanfareEpic: { id: 'u.levelup', gain: 0.9 },
  fanfareLegend: { id: 'u.levelup' },
  victory: { id: 'u.levelup' },
});

/** Hieb-Klang je Waffe (Säbel, Langschwert, Großschwert, Dolch, Faust, Elementar-Entladung, Lichtrunen-Impuls) */
export const SWING_CUES: Readonly<Record<WeaponSound, SfxCue>> = Object.freeze({
  saebel: { id: 'k.swing_light' },
  langschwert: { id: 'k.swing_light', rate: 0.92 },
  grossschwert: { id: 'k.swing_heavy' },
  dolch: { id: 'k.swing_light', rate: 1.12, gain: 0.85 },
  faust: { id: 'k.swing_light', rate: 0.74, gain: 0.8 },
  faji: { id: 'magic.element', gain: 0.55 },
  licht: { id: 'k.cast_light', gain: 0.5, rate: 1.08 },
});

/**
 * 4.9.8a-Fix: glockenartige Aufnahmen (gemessen: Tonanteil ≥ 0,9 und Nachklingen ≥ 1 s) – keine Fähigkeit, keine Ultimate-Einblendung und kein
 * Einschlag spielt sie (Test). Die Hafenglocke (`z.bell`) läutet nur bei Ereignissen der Welt (Alarm, Rat, Aufträge), nie im Kampf.
 */
export const BELL_SOUNDS: readonly string[] = Object.freeze(['ult.ring', 'magic.lightrune', 'sabre_ult_slash_burst', 'z.bell']);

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
  const ult = ['ult.beat1', 'ult.beat2', 'ult.beat3', 'ult.subpunch', 'k.cutin'];
  if (w === 'faust') return ['fist.impact', 'fist.bone', 'fist.finisher', 'fist.shockwave', 'k.swing_light', ...ult, style === 'erdspalter' ? 'ult.erdspalter' : 'ult.himmelssturz'];
  if (w === 'faji' || w === 'licht') return [SWING_CUES[w].id, 'magic.element', ...ult];
  // 4.93B-1: das Säbel-Kit (zwölf Klänge und die Musik-Untermalung des Ultimates) lädt nur, wenn die Klasse Säbel ist; 4.9.8a: ohne Sprachzeilen
  if (style === 'saebel') return [SWING_CUES[w].id, 'k.hit', 'k.parry', 'ult.subpunch', 'k.cutin', ...SABRE_SOUNDS.filter((id) => !BELL_SOUNDS.includes(id)), SABRE_MUSIC];
  return [SWING_CUES[w].id, 'k.hit', 'k.parry', ...ult];
}

/**
 * 4.93B-1: Säbel-Formen – Klang beim Start (Bewegung) und im Treffermoment (Kennungen des Säbel-Kits). Die Gezeiten-Parade klirrt erst beim
 * Konter (`sabre_parry_clang` aus der Welt).
 */
export const SABRE_FORM_SFX: readonly { start: string; hit: string }[] = Object.freeze([
  { start: 'sabre_combo_2', hit: 'sabre_combo_5' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_combo_6' },
  { start: 'sabre_tornado_spin', hit: 'sabre_combo_3' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_combo_5' },
  { start: 'sabre_combo_1', hit: 'sabre_combo_6' },
  { start: 'sabre_tornado_spin', hit: 'sabre_combo_6' },
  { start: 'sabre_draw', hit: 'sabre_combo_2' },
  { start: 'sabre_dash_whoosh', hit: 'sabre_combo_6' },
  { start: 'sabre_combo_4', hit: 'sabre_combo_6' },
  { start: 'sabre_combo_3', hit: 'sabre_combo_6' },
]);

/** Schritt-Klang je Untergrund: die eigenen 4.9.6b-Aufnahmen (Holzsteg, Inselsand, Pflaster) */
export const STEP_CUES: Readonly<Record<'holz' | 'sand' | 'stein', string>> = Object.freeze({ holz: MOCAP_SFX.step.holz, sand: MOCAP_SFX.step.sand, stein: MOCAP_SFX.step.stein });

/** Tonhöhe der Elementar-Entladung je Element (eine Aufnahme, je Element anders gestimmt) */
const ELEMENT_RATE: Partial<Record<string, number>> = { blitz: 1.08, feuer: 0.88, flamme: 0.88, eis: 1.18, frost: 1.18, erde: 0.76, schatten: 0.82, wasser: 0.94, flut: 0.94, sturm: 1.04, wind: 1.04, gift: 0.9, geist: 0.8 };

/** Kino-Signatur des Ultimate-Einschlags (zusätzlich zu Sub-Bass-Punch und Klingen-Nachhall) */
const ULT_SIGNATURE: Partial<Record<string, string>> = {
  // 4.93B-1: im siebten Schnitt der Sturm-Ausfallstoß-Klang; die aufbrechenden Wunden klingen beim Klick der Scheide (`kinoBegin`)
  'saebel.u': 'sabre_combo_6',
  'erdspalter.u': 'ult.erdspalter',
  'kosmos.u': 'ult.himmelssturz',
  'sturmfaust.u': 'fist.shockwave',
};

const CAT_OF: Partial<Record<Sfx, keyof typeof SPATIAL_CAT>> = {
  step: 'near', swing: 'combat', hit: 'combat', punch: 'combat', heavy: 'combat', clang: 'combat', parry: 'combat', crit: 'combat',
  roll: 'combat', whoosh: 'combat', crack: 'combat', hurt: 'combat', clash: 'combat', chase: 'combat', bladeWave: 'combat', sheathClick: 'combat',
  eruption: 'mid', impactCrack: 'loud', thunderClap: 'loud', quakeRumble: 'loud', voidRumble: 'loud', tidalRoar: 'loud', ghostVolley: 'loud', iceShatter: 'loud',
  boom: 'loud', broadside: 'loud', sink: 'loud', splash: 'loud', landhit: 'loud', roar: 'loud', thunder: 'loud', horn: 'loud', foghorn: 'loud', bell: 'loud',
  fistQuake: 'loud', whipCrack: 'loud', woodImpact: 'loud', bladeHiss: 'combat', fireHiss: 'mid', choirBell: 'mid', ballWhistle: 'mid',
  musket: 'loud', reload: 'combat', anchor: 'loud', sail: 'combat',
};

/** Untergrund für Schritte (setzt das Spiel je nach Ort) */
export type Surface = 'sand' | 'holz' | 'stein';

/** Lautstärken aus den Einstellungen (0 … 1) */
export interface Volumes { master: number; music: number; sfx: number; ambient: number; voice: number }

/** Blitz und Donner: Schallgeschwindigkeit (m/s), längste Verzögerung (s), Krachen des Einschlags bis (m), Donner hörbar bis (m) */
export const THUNDER = Object.freeze({ sound: 343, maxDelay: 6, strikeNear: 300, hearFar: 3200, orkanVol: 0.32, orkanPitch: 0.1 });

class AudioEngine {
  /** Patch 4.93-Audio: Kontext und Busse gehören der zentralen Audio-Bank (kein zweiter Kontext, kein zweiter Mischer) */
  readonly bank = bank;
  get ctx(): AudioContext | null { return bank.ctx; }
  private get musicBus(): GainNode { return bank.bus!.music; }
  private send!: GainNode;
  private noiseBuf!: AudioBuffer;
  /** Klang-Graph der Engine (Musik-Hall, MusicDirector) steht */
  private built = false;
  private vols: Volumes = { master: 0.8, music: 0.7, sfx: 0.8, ambient: 0.6, voice: 0.8 };
  private throttle: Record<string, number> = {};
  /** 4.9.8a: Umgebung = Insel-Klangbild aus Aufnahmen; Stärken vom Spiel (`setAmbience`), Ort der Figur (`setPlace`) */
  readonly scape = new IslandSoundscape();
  /** 4.9.8b: Amboss-Schlag im Takt der Animation des Schmieds (Ort = Amboss, Welt) */
  anvilStrike(x: number, y: number, z: number): boolean { return this.scape.syncHit(x, y, z); }
  /** 4.9.8b: Pegel des Insellebens (Markt, Hammer, Möwen, Taverne; 0 … 1) – das Klangbild blendet weich über */
  setLife(l: { market: number; hammer: number; gulls: number; tavern: number }) { const o = this.scape.life; o.market = l.market; o.hammer = l.hammer; o.gulls = l.gulls; o.tavern = l.tavern; }
  private ambTarget: Ambience = { waves: 0.6, wind: 0.2, rain: 0, town: 0, gulls: 0.3, deep: 0, sailwind: 0, bow: 0, creak: 0 };
  private place: SoundPlace = { ...NO_PLACE };
  /** 4.9.8a: Welt betreten (Insel-, Wetter- und Kampfklang erlaubt); im Hauptmenü und davor nur Oberfläche und Menümusik */
  private worldOn = false;
  /** Rumpf-Grollen im Schiffsinneren (4.93-Aufnahme `amb.hull`, Pegel = Innenanteil der Bank) */
  private hull: BankVoice | null = null;
  private hullT = 0;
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
  // zuletzt gewählte Variante je Auswahl (`pick`)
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
    // Hall der Orchester-Flöte (Rückfall-Musik): Echo mit Tiefpass
    const dl = c.createDelay(1); dl.delayTime.value = 0.13;
    const fb = c.createGain(); fb.gain.value = 0.32;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900;
    dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.musicBus);
    const dl2 = c.createDelay(1); dl2.delayTime.value = 0.29;
    const fb2 = c.createGain(); fb2.gain.value = 0.22;
    dl2.connect(fb2); fb2.connect(dl2); fb2.connect(lp);
    this.send = c.createGain(); this.send.gain.value = 0.5; this.send.connect(dl); this.send.connect(dl2);
    // Rauschpuffer der Orchester-Becken und -Trommeln (Rückfall-Musik)
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    // Großer Hall für die Musik (erzeugte Raumantwort: wie ein Orchester in einer weiten Halle)
    const conv = c.createConvolver();
    conv.buffer = this.impulse(3.2, 2.6);
    // Pegel des Orchesters: die gefilterten Stimmen sind leise, hier werden sie auf Spielniveau angehoben
    this.musicMix = c.createGain(); this.musicMix.gain.value = 1.4; this.musicMix.connect(this.musicBus);
    const wet = c.createGain(); wet.gain.value = 0.55;
    this.verb = c.createGain();
    this.verb.connect(conv); conv.connect(wet); wet.connect(this.musicMix);
    this.applyVolumes();
  }

  /** Stereo-Raumantwort aus abklingendem Rauschen (Musik-Hall) */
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
  /** 4.93-Audio: Stimmen (4.9.8a: Sprachaufnahmen stillgelegt; der Regler bleibt für spätere Aufnahmen) */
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

  /** Tab oder Fenster hat den Fokus verloren oder wieder (mit „Stumm bei Fokusverlust“ wird der Klang klickfrei angehalten) */
  setFocused(f: boolean) { this.focused = f; this.applyFocus(); }
  private applyFocus() { bank.suspend(!this.focused && this.mute); }

  /** Mischpult der Bank: Gesamt, Musik, Effekte, Umgebung, Stimmen und Stumm-Schalter */
  private applyVolumes() { bank.setMix(this.vols, this.muteAll); }

  /** Bei verstecktem Tab alles leise (klickfrei; Browser können das Fortsetzen ablehnen – dann beim nächsten Tippen erneut) */
  suspend(s: boolean) { bank.suspend(s); }

  /** 2D-Hörer (ohne Kamera): bleibt für ältere Aufrufer; Abstände kommen über `setEars`, Richtung über `setListener3D` */
  setListener(_x: number, _z: number, _yaw: number) { /* Bank: setEars + setListener3D */ }

  /** „Ohren“: Punkt, ab dem die Entfernung zählt (die Spielfigur – sonst wären eigene Schritte zu leise) */
  setEars(x: number, y: number, z: number) { this.ears.x = x; this.ears.y = y; this.ears.z = z; this.pushListener(); }
  private readonly ears = { x: 0, y: 0, z: 0 };
  private readonly cam = { x: 0, y: 0, z: 0, fx: 0, fz: 1 };
  private pushListener() { bank.setListener(this.ears.x, this.ears.y, this.ears.z, this.cam.x, this.cam.z, this.cam.fx, this.cam.fz, this.cam.y); }

  /** Sparsamer Modus (Handy, niedrige Grafikstufen): weniger Stimmen im Orchester */
  setLite(v: boolean) { this.lite = v; this.director?.setLite(v); }

  /**
   * Hörer-Richtung: Kamera-Position und Blickrichtung (links/rechts passt zum Bild); die Entfernung zählt ab den Ohren (`setEars`).
   * 4.9.8a: der AudioListener der Bank folgt der Kamera (Höhe inklusive), Raumklänge laufen über PannerNodes.
   */
  setListener3D(x: number, y: number, z: number, fx: number, _fy: number, fz: number) {
    this.cam.x = x; this.cam.y = y; this.cam.z = z; this.cam.fx = fx; this.cam.fz = fz;
    this.pushListener();
  }

  // ---------- Umgebung (4.9.8a: Insel-Klangbild) ----------

  /** Stärken der Umgebung (Meer, Wind, Regen, Möwen, Holz, Hafen …) – das Insel-Klangbild spielt sie */
  setAmbience(a: Partial<Ambience>) { Object.assign(this.ambTarget, a); }

  /** Ort der Spielfigur für das Insel-Klangbild (Küste, Punktquellen, Innenräume) */
  setPlace(p: SoundPlace) {
    const q = this.place;
    q.x = p.x; q.y = p.y; q.z = p.z; q.onLand = p.onLand; q.island = p.island; q.inRoom = p.inRoom; q.hour = p.hour;
  }

  /** 6.0: Pegel der Raumklänge auf der Bühne des Startbildschirms (1 = normal) */
  stageK = 1;
  /** Welt betreten: ab jetzt Insel-, Wetter- und Kampfklang (vorher nur Oberfläche und Menümusik) */
  enterWorld() { this.worldOn = true; }

  /** läuft die Welt-Klangschicht? (Prüfungen) */
  get inWorld(): boolean { return this.worldOn; }

  /**
   * 4.9.8a: Rückkehr ins Hauptmenü – alle Schleifen, Punktquellen, Zähler und Welt-Klänge klickfrei beenden (Musik und Oberfläche bleiben).
   * Rückgabe: Zahl der beendeten Stimmen.
   */
  stopWorld(): number {
    this.worldOn = false;
    this.scape.stop();
    this.hull = null;
    this.hullT = 0;
    this.setPlace(NO_PLACE);
    bank.clearDucks();
    this.stopUltSwell();
    return bank.stopWorld();
  }

  /** Pause-Menü: Welt-Schleifen und Raumklänge klickfrei abgesenkt (Musik und Oberfläche bleiben) */
  setWorldPaused(on: boolean) { bank.setWorldPaused(on); }

  /**
   * Blitz bei (x, z): 4.9.8a-Fix – Donner auf dem Effekt-Bus (vorher Umgebungs-Bus: im Bett versunken und mitgeduckt) aus der Richtung des
   * Einschlags mit der Laufzeit des Schalls (343 m/s, höchstens 6 s): nah als Krachen des Einschlags (bis 300 m, eigene Laufzeit über `at`)
   * plus Donnerschlag, fern als dumpfes, tiefer gestimmtes Grollen (Tiefpass 12 kHz → 900 Hz bis 3,2 km). Ist der Donner noch nicht
   * entschlüsselt, erklingt er nachgeholt statt gar nicht.
   */
  lightning(x: number, z: number, heavy = 0) {
    if (!this.worldOn) return;
    const d = bank.distanceTo({ x, z });
    if (bank.silent) { bank.play('w.thunder'); if (d < THUNDER.strikeNear) bank.play('w.strike'); return; }
    if (!this.running || d > THUNDER.hearFar) return;
    const c = this.ctx!, t = c.currentTime;
    const k = 1 - d / THUNDER.hearFar;
    const delay = Math.min(THUNDER.maxDelay, d / THUNDER.sound);
    const near = d < THUNDER.strikeNear;
    // 4.9.8a-Polish: Orkan (`heavy` 0 … 1) – schwererer Donner: lauter, tiefer gestimmt, im Fernen weniger gedämpft (dieselbe Aufnahme)
    const h = Math.min(1, Math.max(0, heavy));
    const o: PlayOpts = {
      vol: (0.4 + 0.6 * k * k) * (1 + THUNDER.orkanVol * h), pos: { x, y: near ? 60 : 150, z }, when: t + delay, filter: true, prio: near ? 3 : 2, organic: true,
      rate: (near ? 1 : 0.86 + 0.14 * k) * (1 - THUNDER.orkanPitch * h),
    };
    if (bank.ready('w.thunder')) bank.startCounted('w.thunder', o)?.setCutoff(900 + 1400 * h + 11000 * k * k, 0.01);
    else bank.playWhenReady('w.thunder', o, 1500);
    if (near) {
      const so: PlayOpts = { at: { x, y: 20, z }, profile: 'naval', prio: 3 };
      if (!bank.ready('w.strike') || !bank.play('w.strike', so)) bank.playWhenReady('w.strike', so, 600);
    }
    this.director?.duck(0.7, 0.8 + delay);
  }

  /** Rumpf-Grollen im Schiffsinneren (`amb.hull`, unverändert aus 4.93): läuft in der Welt, Pegel = Innenanteil der Bank */
  private hullTick(dt: number) {
    if (this.hull) return;
    this.hullT -= dt;
    if (this.hullT > 0) return;
    this.hullT = 0.5;
    // 4.9.8a-Fix: erst mit entschlüsseltem Puffer starten (sonst zählte der Versuch während des Weltladens als stummer Erst-Auslöser)
    if (!bank.ready('amb.hull')) { void bank.load('amb.hull'); return; }
    this.hull = bank.start('amb.hull', { vol: 1, organic: false, inside: true });
  }

  private ok(k: string, gap: number) {
    if (!this.running) return false;
    const t = this.ctx!.currentTime;
    if (t - (this.throttle[k] ?? -9) < gap) return false;
    this.throttle[k] = t;
    return true;
  }

  // ---------- Soundeffekte (4.9.8a: nur Aufnahmen) ----------

  /**
   * 4.9.6b: eigene Aufnahme der Spielfigur (Dash, Hieb am Schwung-Scheitel, schwerer Treffer, Magie) – räumlich wie Kampfklänge, leichte
   * Tonhöhen-Variation; false = (noch) nicht geladen.
   */
  sample(id: string, vol = 1, at?: SoundPos): boolean {
    if (!bank.has(id)) return false;
    const sc = SPATIAL_CAT.combat;
    return bank.play(id, { vol, at: at ?? null, profile: at ? sc.profile : undefined, range: at ? sc.range : undefined, rate: 0.97 + Math.random() * 0.06, prio: sc.prio });
  }

  /**
   * Effekt abspielen; at = Weltposition (Entfernung, Richtung über den PannerNode, Luft-Tiefpass, Laufzeit). Schritte nach Untergrund, Hiebe
   * nach Waffe (`weapon` setzt die Waffe eines bestimmten Hiebs, sonst die der Spielfigur). 4.9.8a: ausschließlich Aufnahmen – fehlt ein
   * Sample noch, schweigt der Klang dieses eine Mal.
   */
  play(name: Sfx, vol = 1, at?: SoundPos, weapon?: WeaponSound) {
    // 6.0: Kampfklänge der Kinoszenen im Startbildschirm bleiben leise im Hintergrund
    if (at) vol *= this.stageK;
    // 4.9.8a: Schritte gibt es erst nach „Welt betreten“ (die Figuren der Titelbühne, Krypta und Vorschau laufen stumm – nichts der Welt lädt vorher)
    if (name === 'step' && !this.worldOn) return;
    const cue = this.cueFor(name, weapon);
    if (!cue) return;
    if (bank.silent) { bank.play(cue.id); return; }
    if (!this.running) return;
    // große Effekte senken die Musik kurz ab
    const dk = DUCK[name];
    if (dk && vol > 0.05) this.director?.duck(dk[0], dk[1]);
    // Sieg-Fanfare (Legende, Kaiser, Aufstieg, offener Horizont) = Sieg-Thema; Beute-Fanfaren nicht
    if (name === 'victory') this.celebrate();
    // 4.9.8a-Polish: Treffer des Großschwerts bekommen den Bass-Punch (die übrigen Klingen-Treffer nicht)
    this.po.punch = name === 'hit' && (weapon ?? this.weapon) === 'grossschwert' ? true : undefined;
    if (vol > 0.001) this.playSample(name, cue, vol, at);
    this.po.punch = undefined;
  }

  /** Sample-Zuordnung eines Effekts (Schritte nach Untergrund, Hiebe nach Waffe) */
  private cueFor(name: Sfx, weapon?: WeaponSound): SfxCue | null {
    if (name === 'step') { this.stepCue.id = STEP_CUES[this.surface]; return this.stepCue; }
    if (name === 'swing') return SWING_CUES[weapon ?? this.weapon];
    return SFX_CUES[name] ?? null;
  }
  private readonly stepCue: SfxCue = { id: '' };
  private readonly po: PlayOpts = {};

  /** Sample spielen (mit zweiter Schicht und gestaffelten Wiederholungen) */
  private playSample(name: Sfx, cue: SfxCue, vol: number, at: SoundPos | undefined) {
    const sc = SPATIAL_CAT[CAT_OF[name] ?? 'mid'];
    const o = this.po, t = this.ctx!.currentTime;
    o.at = at ?? null; o.profile = at ? sc.profile : undefined; o.range = at ? sc.range : undefined; o.prio = sc.prio;
    o.inside = name === 'step' && bank.interior > 0.5 && !at;
    const times = cue.times ?? NOW;
    for (let i = 0; i < times.length; i++) {
      o.vol = vol * (cue.gain ?? 1); o.rate = cue.rate; o.when = t + times[i];
      // gestaffelte Kanonen der Breitseite: jede eine Spur anders gestimmt
      if (i > 0 && o.rate === undefined) o.rate = 1 + (i % 2 ? -0.04 : 0.03);
      bank.play(cue.id, o);
      if (cue.also) { o.vol = vol * (cue.alsoGain ?? 1); o.rate = undefined; bank.play(cue.also, o); }
    }
    o.when = undefined;
  }

  // ---------- Stimmen (4.9.8a: stillgelegt, nur Text), Crew, Schiffsarbeit, Ober-/Unterdeck ----------

  /** Stimme der Spielfigur für Kampfrufe ('m' / 'w') */
  set heroVoice(v: 'm' | 'w') { bank.heroVoice = v; }
  get heroVoice(): 'm' | 'w' { return bank.heroVoice; }

  /**
   * Sprachzeile (`src/data/voiceLines.json`): 4.9.8a – keine Sprachaufnahme mehr, nur der Text (Untertitel, Dialog) wird zurückgegeben.
   */
  voiceLine(id: string, _at?: SoundPos | null, _vol = 1): string {
    return VOICE_LINES.some((l) => l.id === id) ? voiceText(id) : '';
  }

  /** laufende Musik-Untermalung der Sturmflut */
  private ultSwell: BankVoice | null = null;
  /** Klang-Zeit des Einrast-Klicks der laufenden Sturmflut (Prüfungen) */
  ultClickAt = -1;

  /** Kampfruf der Spielfigur: 4.9.8a – nur der Text (keine Sprachaufnahme) */
  heroCry(id: string, _vol = 1): string {
    return VOICE_LINES.some((l) => l.id === id) ? voiceText(id) : '';
  }

  /** abgebrochenes Ultimate: Musik-Untermalung der Sturmflut sofort ausblenden */
  stopUltSwell() {
    const v = this.ultSwell, c = this.ctx;
    this.ultSwell = null;
    this.ultClickAt = -1;
    if (v && c) { v.setGain(0, 0.05); v.stop(c.currentTime + 0.3); }
  }

  /** 4.93B-1: Säbel-Klang (Kennung des Säbel-Kits); `rate` = Tonhöhe (der Zehnfach-Tanz steigt Schnitt für Schnitt) */
  sabre(id: string, vol = 1, at?: SoundPos | null, rate = 1) {
    const o = this.sabreO;
    o.vol = vol; o.at = at ?? null; o.rate = rate; o.profile = 'foot'; o.inside = bank.interior > 0.5 && !at; o.prio = 1;
    bank.play(id, o);
  }
  private readonly sabreO: PlayOpts = {};

  /** Crew-Ruf: 4.9.8a stillgelegt (keine Sprachaufnahmen) */
  crewCall(_id: 'crew_breitseite' | 'crew_wasser' | 'crew_enterhaken', _gap = 12, _at?: SoundPos | null) { /* nur Text-Dialoge */ }

  /** Kampfruf der Spielfigur bei Kombos bzw. beim Treffer: 4.9.8a stillgelegt */
  heroShout(_kind: 'combo' | 'hit', _chance = 0.22) { /* nur Text-Dialoge */ }

  /** Schiffsreparatur: Planken vernageln und Wasser schöpfen im Wechsel (organisch variiert) */
  repair(at?: SoundPos | null) {
    if (!this.ok('repair', 0.55)) return;
    const id = this.pick('repair', 3) === 2 ? 'ship.bucket' : 'ship.nail';
    bank.play(id, { vol: 0.9, at: at ?? null, profile: 'foot', range: 0.6, inside: bank.interior > 0.5 && !at });
  }

  /** Mastbruch (Enterphase, schwere Treffer): Bruch, Ächzen, Einschlag aufs Deck */
  mastBreak(at?: SoundPos | null) {
    if (!this.ok('mast', 1.2)) return;
    if (!bank.play('ship.mastbreak', { at: at ?? null, profile: 'naval', prio: 2 })) this.play('woodImpact', 1, at ?? undefined);
  }

  /** Enterhaken fliegen (Entern beginnt): Wurf, Haken schlägt ein, Seilzug */
  grapple(at?: SoundPos | null) { this.play('board', 1, at ?? undefined); }

  /** Satz einer Figur: 4.9.8a – keine Sprachaufnahmen mehr (der Text steht im Dialog); false = nichts gespielt */
  npcLine(_npcId: string, _text: string, _at?: SoundPos | null): boolean { return false; }

  /** Ober- (0) bzw. Unterdeck/Schiffsinneres (1): Tiefpass ~950 Hz auf den Außenklang, Rumpf-Grollen und Planken nach vorn */
  setInterior(k: number) { bank.setInterior(k); }

  /** Sieg: das Sieg-Thema („Runde für die ganze Crew“) für `sec` Sekunden (MusicDirector) */
  celebrate(sec = 16) { this.victoryUntil = Math.max(this.victoryUntil, this.clock + sec); }
  /** läuft gerade die Sieg-Musik? (Lage für den MusicDirector) */
  get victoryActive(): boolean { return this.clock < this.victoryUntil; }
  private victoryUntil = -1;
  private clock = 0;

  // ---------- 4.93A: Kino-Klang der Endgame-Regie (4.9.8a: nur noch die Sample-Schichten der Bank) ----------

  private kinoGain = 1;
  private kinoDist = 0;

  /** Hörbarkeit eines Kino-Klangs: Pegel aus dem Abstand zu den Ohren (Ultimates und Kanonen 650 m, Formen zu Fuß 90 m). false = zu weit weg. */
  private kinoPlace(at: SoundPos | undefined, vol: number, profile: RangeProfile): boolean {
    this.kinoGain = vol; this.kinoDist = 0;
    if (!at) return vol > 0.004;
    const d = bank.distanceTo(at);
    this.kinoDist = d;
    this.kinoGain = vol * distanceGain(d, profile);
    return this.kinoGain > 0.004;
  }

  /** eigene Aktion (Sprecher bei den Ohren) – nur dann Vollbild-Stille und Musik-Untermalung */
  private kinoOwn(at: SoundPos | undefined): boolean { return !at || this.kinoDist < 4; }

  /**
   * Kino-Klang einer Regie-Aktion beginnen. `whole` = auch den Treffermoment gleich mitplanen (Formen: ihr Treffermoment liegt fest); sonst
   * meldet die Welt den Einschlag über `kinoImpact`. Ultimates bekommen ihre drei Takte als Samples (Himmelsbruch, Spiral-Sog,
   * Apex-Überladung), am Apex Totenstille mit Sidechain; Formen ihren Einschlag als Sample im Treffermoment. 4.9.8a: ohne Kino-DSP –
   * Rückgabe immer −1 (keine DSP-Stimme).
   */
  kinoBegin(id: DirectorActionId, tm: KinoTimes, at: SoundPos | undefined, _sea: boolean, vol = 1, whole = false): number {
    const tl = DIRECTOR_TIMELINES[id];
    const ult = tl?.kind === 'ultimate';
    if (bank.silent) {
      bank.play(ult ? 'ult.beat1' : 'fist.impact');
      if (ult) { bank.sidechain(0, BANK.apexSilenceMs); bank.deadSilence(0, BANK.apexSilenceMs); }
      return -1;
    }
    if (!this.running || !tl) return -1;
    const cue = KINO_CUES[id];
    if (!this.kinoPlace(at, vol, ult ? 'naval' : 'foot')) return -1;
    const c = this.ctx!;
    const t0 = c.currentTime + KINO_LEAD;
    const own = this.kinoOwn(at);
    const duck = cue?.duck ?? 1;
    if (vol > 0.05 && duck < 1) this.director?.duck(duck, tm.total);
    const sil = tm.silenceMs > 0 ? tm.silenceMs : cue?.silenceMs ?? 0;
    // die Stille gilt der ganzen Mischung – aber nur für nahe, laute Aktionen (eine ferne Form eines Mitspielers lässt die Welt nicht verstummen)
    if (sil > 0 && this.kinoGain > 0.45) bank.deadSilence(t0 + tm.t2 - sil / 1000, sil);
    const pos = at ?? null, profile: RangeProfile = ult ? 'naval' : 'foot';
    const o = this.ko;
    o.at = pos; o.profile = profile; o.prio = 3; o.rate = undefined;
    const put = (sid: string, when: number, v: number, rate?: number) => { o.when = when; o.vol = v; o.rate = rate; bank.play(sid, o); };
    if (ult) {
      // Ende von Akt 1 (Takt-Folge der Zeitachse: 1,05 s, die Sturmflut 1,65 s)
      const B = tl.charge.length ? tl.charge : CHARGE_BEATS, end = tl.t1;
      if (id === 'saebel.u') {
        // 4.93B-1-Overhaul: eigene Musik-Untermalung (Taiko + Staccato-Streicher, Brass + Sub-Bass beim Klick) – nur für die eigene Aktion
        if (own) {
          const mo: PlayOpts = { when: t0, bus: 'music', organic: false, scope: 'audio:class:saebel' };
          this.ultSwell = bank.ready(SABRE_MUSIC) ? bank.startCounted(SABRE_MUSIC, mo) : null;
          if (!this.ultSwell) bank.playWhenReady(SABRE_MUSIC, mo, 300);
        }
      } else {
        // drei Takte als Samples: Takt 1 Himmelsbruch (sofort), Takt 2 Spiral-Sog, Takt 3 Apex-Überladung bis zur Totenstille
        put('ult.beat1', t0 + B[0].from, 0.95);
        put('ult.beat2', t0 + B[1].from, 0.9);
        put('ult.beat3', t0 + B[2].from, 0.9);
      }
      if (own) {
        // Takt 3: Totenstille unmittelbar vor der Entladung – Sidechain drückt Musik und Umgebung in 15 ms auf −22 dB, die Mischung schweigt
        const apexMs = tm.apexMs && tm.apexMs > 0 ? tm.apexMs : BANK.apexSilenceMs;
        const at3 = t0 + end - apexMs / 1000;
        bank.sidechain(at3 - BANK.duckAttackMs / 1000, apexMs);
        bank.deadSilence(at3, apexMs);
      }
      if (id === 'saebel.u') {
        // 4.93B-1-Overhaul Sturmflut: Daumen-Klick am Schwertgriff, Blitz-Antritt, sieben Teleport-Schnitte (jeder einen Hauch höher), der
        // X-Kreuzschnitt kommt mit dem Treffermoment (`kinoImpact`), beim Einrast-Klick der Scheide die sieben aufbrechenden Wunden
        put('sabre_draw', t0 + SABRE_ULT.drawClick, 0.95);
        put('sabre_dash_whoosh', t0 + SABRE_ULT.vanish, 1);
        for (let i = 0; i < SABRE_ULT.cuts.length; i++) put(i % 2 ? 'sabre_combo_5' : 'sabre_combo_1', t0 + SABRE_ULT.cuts[i], 0.85, 1 + i * 0.04);
        put('sabre_sheath_click', t0 + SABRE_ULT.click, 1);
        // 4.9.8a-Fix: die aufbrechenden Wunden als Wucht ohne Klingeln (vorher `sabre_ult_slash_burst`, ein glockiger 1,4-s-Nachhall)
        put('k.cutin', t0 + SABRE_ULT.click + 0.01, 1);
        put('sabre_combo_6', t0 + SABRE_ULT.click + 0.04, 0.8);
        this.ultClickAt = t0 + SABRE_ULT.click;
      }
    } else if (whole && tl.style === 'saebel') {
      // 4.93B-1 Säbel-Form: eigener Klang beim Start und im Treffermoment (Kennungen des Säbel-Kits)
      const sx = SABRE_FORM_SFX[Math.max(0, Math.min(9, tl.slot - 1))];
      put(sx.start, t0, 0.85);
      if (tl.slot !== 7) put(sx.hit, t0 + tm.t2, 0.9);
    } else if (whole) {
      // Form zu Fuß: Einschlag im Treffermoment (Schlag, Finisher ab Form V, Schockwelle ab Form IX)
      const slot = tl.slot;
      put(slot >= 9 ? 'fist.shockwave' : slot >= 5 ? 'fist.finisher' : id.startsWith('erdspalter') ? 'fist.bone' : 'fist.impact', t0 + tm.t2, 0.9);
    }
    o.when = undefined;
    return -1;
  }
  private readonly ko: PlayOpts = {};

  /**
   * Einschlag einer Regie-Aktion. Ultimates – Sidechain über die Manga-Tusche-Frames (200 – 250 ms, Musik und Umgebung −22 dB in 15 ms), dann
   * Sub-Bass-Punch, Wucht-Schicht (4.9.8a-Fix: ohne Glocke) und die Signatur (Tektonik-Riss, Meteor-Einschlag, Schockwelle); entfernte Einschläge
   * kommen mit der Laufzeit des Schalls und grollen dumpf (Luft-Tiefpass, 650 m). Rückgabe −1 (4.9.8a: keine DSP-Stimme mehr).
   */
  kinoImpact(id: DirectorActionId, _voice: number, at: SoundPos | undefined, _sea: boolean, vol = 1): number {
    const tl = DIRECTOR_TIMELINES[id];
    const ult = tl?.kind === 'ultimate';
    if (bank.silent) {
      if (ult) { bank.sidechain(0, tl.impactMs); bank.play('ult.subpunch'); bank.play('k.cutin'); } else bank.play('fist.impact');
      return -1;
    }
    if (!this.running || !tl || !this.kinoPlace(at, vol, ult ? 'naval' : 'foot')) return -1;
    const pos = at ?? null;
    if (ult) {
      if (this.kinoOwn(at) || this.kinoGain > 0.3) bank.sidechain(this.ctx!.currentTime, Math.max(200, Math.min(360, tl.impactMs || 220)));
      bank.play('ult.subpunch', { at: pos, profile: 'naval', vol: 1, prio: 3 });
      // 4.9.8a-Fix: Wucht-Schicht statt Klingen-Nachhall (die Glocke `ult.ring` war das „Ding-Dong“ jedes Ultimates)
      bank.play('k.cutin', { at: pos, profile: 'naval', vol: 0.85, prio: 3 });
      const sig = ULT_SIGNATURE[id];
      if (sig) bank.play(sig, { at: pos, profile: 'naval', vol: 0.95, prio: 3 });
    } else if (tl.kind === 'auto') {
      if (id === 'saebel.l6') bank.play('sabre_combo_6', { at: pos, profile: 'foot', vol: 0.9, prio: 2 });
      else bank.play(id.startsWith('erdspalter') ? 'fist.bone' : 'fist.impact', { at: pos, profile: 'foot', vol: 0.85, prio: 2 });
    }
    return -1;
  }

  /** Stille-Senke der ganzen Mischung: ab `when` (Zeit der Klangkarte) für `ms` Millisekunden fast stumm, danach schlagartig wieder da */
  silenceDip(when: number, ms: number) { bank.deadSilence(when, ms); }

  /** Kino-Klang abbrechen (Szenenwechsel) */
  kinoSilence() { bank.clearDucks(); this.stopUltSwell(); }

  /** Variante 0 … n−1 wählen, nie zweimal dieselbe hintereinander */
  private pick(key: string, n: number) {
    const last = this.lastPick[key] ?? -1;
    let i = Math.floor(Math.random() * (n - 1));
    if (i >= last && last >= 0) i++;
    if (last < 0) i = Math.floor(Math.random() * n);
    this.lastPick[key] = i;
    return i;
  }

  /** Faji-Klang je Element: Elementar-Entladung bzw. Lichtrunen-Impuls aus der Bank, je Element gestimmt */
  power(el: Element, vol = 1, at?: SoundPos) {
    const id = el === 'licht' ? 'k.cast_light' : 'magic.element';
    if (bank.silent) { bank.play(id); return; }
    if (!this.ok('pow', 0.08)) return;
    bank.play(id, { vol: vol * 0.95, at: at ?? null, profile: 'naval', range: 0.4, rate: ELEMENT_RATE[el] ?? 1, prio: 1 });
  }

  // ---------- Musik ----------

  /** Flöte mit leichtem Vibrato (Orchester der Rückfall-Musik) */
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
    // 4.9.8a: Insel-Klangbild und Rumpf-Grollen nur in der Welt (Hauptmenü, Editor, Vorschau: nur Oberfläche und Musik)
    if (this.worldOn) {
      this.scape.update(dt, this.ambLock ?? this.ambTarget, this.place, bank.pausedWorld, this.ambFast);
      this.hullTick(dt);
    }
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

  /**
   * Herzschlag (Schwarzblende, Sturz ins Wasser): dumpfes „Lub-Dub“ – 4.9.8a aus der Aufnahme des Sub-Bass-Punches (tief gestimmt, zweimal),
   * nicht mehr aus Oszillatoren
   */
  heartbeat(vol = 1) {
    if (bank.silent) { bank.play('ult.subpunch'); return; }
    if (!this.running) return;
    const t = this.ctx!.currentTime + 0.02;
    bank.play('ult.subpunch', { vol: 0.42 * vol, rate: 0.62, when: t, organic: false, cooldownMs: 0 });
    bank.play('ult.subpunch', { vol: 0.3 * vol, rate: 0.56, when: t + 0.26, organic: false, cooldownMs: 0 });
  }
}

export const audio = new AudioEngine();
