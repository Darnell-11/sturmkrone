// Patch 4.93B-1 – Schwertkämpfer-Spezialisierung 1: Säbel („Korsaren-Sturmflut“, Kombo-DPS) als reine Daten.
//   - die 6er-Speed-Kombo des Auto-Angriffs (jede Stufe ein eigenes Mikro-Setpiece: Pose, Vorstoß, Treffer-Geometrie, Schnittspur, Klang),
//   - die zehn Formen I – X (Dauer und Treffermoment aus ihrer 4-Phasen-Zeitachse in `graphics/endgameDirector.ts`),
//   - das Passiv „Gezeiten-Rhythmus“ (5 Stapel, +5 % Angriffstempo je Stapel, ab 4 Stapeln Gischt-Sicheln),
//   - Zieh- und Rücksteck-Regie, Parade, Kamera-Feinheiten und das Kit der Dateien, die NUR auf Abruf laden (Klassenwahl, Sichtkontakt).
// Zu Fuß treffen alle Angriffe nur Gegner zu Fuß (`combat/combatModes.ts`, Gesetz 3); am Steuerrad wirken dieselben Formen über
// `data/seaArts.ts` als Meeresklingen auf Schiffe bis 650 m. Rein: ohne three.js, ohne DOM.
import { ROUND, awakenWave, move, ticks, type ActionMove, type ActionSkill, type RhythmDef } from './actionKit';
import { kinoForm, span, timing } from './brawlerForms';

// ---------------------------------------------------------------------------------------------------------------
// Zahlen
// ---------------------------------------------------------------------------------------------------------------

export const SABRE_TUNING = Object.freeze({
  /** so viele Sekunden ohne Kampfaktion, dann steckt der Kapitän den Säbel mit einem Klick in die Hüftscheide */
  sheathAfter: 3.5,
  /** Rücksteck-Animation (s): Klingen-Wirbel aus dem Handgelenk, dann gleitet die Klinge in die Scheide; Ziehen (s) */
  sheathDur: 0.5, sheathSpin: 0.22, drawDur: 0.12,
  /** Gezeiten-Parade: aktives Fenster (s) und Hit-Stop des Konters (s) */
  parryWindow: 1.1, parryHitStop: 0.06,
  /** Eingabepuffer (ms) – entspricht `ACTION_TUNING.bufferS` der Engine */
  bufferMs: 160,
  /** Mikro-Hit-Stops (s): Kettenschläge bis Finisher – 4.93B-1-Overhaul: jeder Treffer 0,035 – 0,055 s (spürbare Wucht) */
  microStop: Object.freeze([0.035, 0.055]) as readonly number[],
  /** Kamera: Roll-Neigung bei Dash-Schnitten (Grad), Mikro-Ruck der Nahkampf-Stufe (Stärke) */
  rollDeg: 2.5, jolt: 0.32,
  /** Fechthaltung: Federn der Knie (Hz, m) wie auf schwankendem Deck */
  bobHz: 1.55, bobM: 0.018,
});

/** Passiv „Gezeiten-Rhythmus“: Stapel, Laufzeit (erneuert je Treffer), Tempo je Stapel, Gischt-Sicheln ab 4 Stapeln */
export const SABRE_RHYTHM: RhythmDef = Object.freeze({
  max: 5, dur: 4.5, speed: 0.05, sickleAt: 4,
  // Salzwasser-Gischt-Sichel: fliegt mit jedem Kettenschlag 7,5 m weit mit (kleiner Zusatzschaden, kein eigener Hit-Stop)
  sickle: awakenWave({ range: 7.5, width: 1.6, dmg: 0.12, poise: 4, knock: 2, fling: 2, hitstop: 0, shake: 0, fx: 'slash', vfx: 'wasser' }),
});

// ---------------------------------------------------------------------------------------------------------------
// 6er-Speed-Kombo
// ---------------------------------------------------------------------------------------------------------------

/** Schnittspur einer Kettenstufe (Darstellung: Bogenlage und Instanz-Spur) */
export type SabreTrail = 'diagUp' | 'backhand' | 'pirouette' | 'deckSweep' | 'crossTwin' | 'thrust';

export interface SabreStage {
  stage: number;
  label: string;
  /** Oberkörper-/Arm-Pose der Stufe (Kauern m, Vorlage rad, Brustdrehung rad) */
  crouch: number; lean: number; twist: number;
  /** Vorstoß (m, `ActionMove.push`) und Bogen (Grad) */
  lunge: number; arcDeg: number;
  /** Schnittspur: Lage des Bogens (Neigung um die Blickachse, rad), Höhe über den Füßen (m), Radius (m) */
  trail: SabreTrail; roll: number; height: number; radius: number;
  /** Klang (Kennung der Audio-Bank) */
  sfx: string;
  /** leichte Roll-Neigung der Schulterkamera (Vorzeichen) und Mikro-Hit-Stop (s) */
  camRoll: number; hitStop: number;
}

const st = (stage: number, label: string, crouch: number, lean: number, twist: number, lunge: number, arcDeg: number, trail: SabreTrail, roll: number, height: number, radius: number, camRoll: number, hitStop: number): SabreStage =>
  Object.freeze({ stage, label, crouch, lean, twist, lunge, arcDeg, trail, roll, height, radius, sfx: `sabre_combo_${stage}`, camRoll, hitStop });

/** Die sechs Stufen (Daten der Darstellung; die Treffer stehen in `SAEBEL_LIGHT`) */
export const SABRE_COMBO: readonly SabreStage[] = Object.freeze([
  st(1, 'Aufwärts-Enterhieb', 0.06, 0.12, -0.28, 0.8, 110, 'diagUp', 0.72, 1.15, 1.55, 1, 0.035),
  st(2, 'Rippen-Finte', 0.04, 0.1, 0.42, 0.9, 130, 'backhand', -0.08, 1.25, 1.65, -1, 0.04),
  st(3, 'Korsaren-Pirouette', 0.08, 0.06, 0.62, 1.1, 200, 'pirouette', 0.04, 1.05, 2.1, 0, 0.04),
  st(4, 'Deck-Feger', 0.26, 0.3, -0.36, 1.0, 150, 'deckSweep', 0.02, 0.32, 1.9, 1, 0.045),
  st(5, 'Zwillings-Kreuzschnitt', 0.1, 0.2, 0.18, 1.3, 100, 'crossTwin', 0.82, 1.2, 1.6, -1, 0.045),
  st(6, 'Sturm-Ausfallstoß', 0.18, 0.42, 0.1, 1.6, 30, 'thrust', 0, 1.25, 2.4, 0, 0.055),
]);

const rad = (deg: number) => (deg * Math.PI) / 180;
const L6 = timing('saebel.l6');

/**
 * Auto-Angriff zu Fuß: 1 Aufwärts-Enterhieb → 2 Rippen-Finte → 3 Korsaren-Pirouette (trifft den vorderen 200°-Fächer) → 4 Deck-Feger →
 * 5 Zwillings-Kreuzschnitt (zwei Schadens-Ticks) → 6 Sturm-Ausfallstoß (Finisher: azurblaue Durchstoß-Schockwelle, 0,05 s Hit-Stop).
 * Vorstoß je Stufe über `push` (sanfter Soft-Lock auf nahe Ziele über den Magnet-Schritt der Engine).
 */
export const SAEBEL_LIGHT: ActionMove[] = [
  move({ id: 'saebel.l1', label: 'Aufwärts-Enterhieb', clip: 'Melee_1H_Attack_Slice_Diagonal', dur: 0.36, push: 0.8,
    hits: [{ range: 2.7, arc: rad(110), up: 2.8, dmg: 0.42, poise: 9, knock: 2.5, hitstop: 0.035, shake: 0.12 }] }),
  move({ id: 'saebel.l2', label: 'Rippen-Finte', clip: 'Melee_1H_Attack_Slice_Horizontal', dur: 0.38, push: 0.9,
    hits: [{ range: 2.8, arc: rad(130), dmg: 0.44, poise: 10, knock: 3, hitstop: 0.04, shake: 0.14 }] }),
  move({ id: 'saebel.l3', label: 'Korsaren-Pirouette', clip: 'Melee_2H_Attack_Spinning', dur: 0.5, push: 1.1,
    hits: [{ shape: 'arc', range: 3.1, arc: rad(200), dmg: 0.47, poise: 12, knock: 4, fx: 'spin', hitstop: 0.04, shake: 0.16 }] }),
  move({ id: 'saebel.l4', label: 'Deck-Feger', clip: 'Melee_2H_Attack_Slice', dur: 0.44, push: 1.0,
    hits: [{ range: 3.0, arc: rad(150), up: 1.2, down: 1.1, dmg: 0.5, poise: 14, knock: 3, launch: 1.5, hitstop: 0.045, shake: 0.2 }] }),
  move({ id: 'saebel.l5', label: 'Zwillings-Kreuzschnitt', clip: 'Melee_1H_Attack_Chop', dur: 0.5, push: 1.3,
    hits: ticks(2, 0.24, 0.56, { range: 2.9, arc: 1.75, dmg: 0.3, poise: 9, knock: 2, hitstop: 0.045, shake: 0.16 }, { knock: 4 }) }),
  move({
    id: 'saebel.l6', label: 'Sturm-Ausfallstoß', clip: 'Melee_1H_Attack_Stab', dur: L6.dur, ...span('Melee_1H_Attack_Stab', L6.f), push: 1.6, finisher: true, afterimage: true, vfx: 'wasser', color: '#00E5FF',
    hits: [
      { shape: 'line', range: 3.4, width: 1.5, dmg: 0.62, poise: 24, knock: 7, fx: 'stab', hitstop: 0.055, shake: 0.28, at: L6.win },
      // azurblaue Durchstoß-Schockwelle: wandernde Front 6,5 m, leichter Rückstoß
      { shape: 'line', range: 6.5, width: 2.2, grow: true, dmg: 0.3, poise: 10, knock: 5, fling: 6, fx: 'stab', vfx: 'wasser', hitstop: 0.035, shake: 0.12, at: [L6.f + 0.02, Math.min(0.96, L6.f + 0.3)] },
    ],
  }),
];

// ---------------------------------------------------------------------------------------------------------------
// 4.93B-1-Overhaul – Körper-Biomechanik (Rig-Schicht `strikeLayer` über dem Clip)
// ---------------------------------------------------------------------------------------------------------------

/**
 * Ganzkörper-Bewegung eines Säbel-Hiebs: Ausholen (Antizipation) → Schlag (beschleunigt bis zum Treffer) → Nachschwung und Rückkehr. Je Größe
 * ein Paar [Ausholen, Schlag]. Vorzeichen wie die Kino-Posen: Drehung + = nach links, Neigung + = nach vorn; Hüfte und Brust drehen getrennt –
 * im Ausholen gegeneinander (Torsion, die Schulter holt aus), im Schlag führt die Hüfte, die Brust peitscht hinterher.
 */
export interface SabreMotion {
  /** Anteil der Bewegung bis zum Ende des Ausholens bzw. bis zum Treffer */
  wind: number; hit: number;
  /** Hüft-Eindrehung (rad) */
  hip: readonly [number, number];
  /** Schulter-/Brust-Drehung (rad, relativ zur Hüfte) */
  chest: readonly [number, number];
  /** Oberkörper-Neigung (rad, + vorn) */
  lean: readonly [number, number];
  /** Knie-Federung: Absenken der Hüfte (m) */
  sink: readonly [number, number];
  /** Seitenneigung der Wirbelsäule (rad, + links) für Diagonalen */
  roll: readonly [number, number];
  /** rechter Oberarm: Ausholen nach hinten (+) bzw. vorn (−) in rad */
  arm: readonly [number, number];
  /** Schritt-Vorstoß: die Hüfte schiebt im Schlag so weit nach vorn (m), das vordere Knie fängt ab */
  step: number;
  /** Zahl schneller Pendel im Schlag (Zehnfach-Tanz, Tornado: Hüfte und Brust schwingen mit jedem Schnitt) */
  osc?: number;
}
const mo = (wind: number, hit: number, hip: [number, number], chest: [number, number], lean: [number, number], sink: [number, number], roll: [number, number], arm: [number, number], step: number, osc = 0): SabreMotion =>
  Object.freeze({ wind, hit, hip: Object.freeze(hip), chest: Object.freeze(chest), lean: Object.freeze(lean), sink: Object.freeze(sink), roll: Object.freeze(roll), arm: Object.freeze(arm), step, osc });

/** Die sechs Kombo-Stufen und die zehn Formen (Kennung des Angriffs → Bewegung) */
export const SABRE_MOTION: Readonly<Record<string, SabreMotion>> = Object.freeze({
  // 1 Aufwärts-Enterhieb: tief links ausholen, mit dem Aufrichten diagonal nach oben rechts reißen
  'saebel.l1': mo(0.28, 0.5, [0.14, -0.2], [0.28, -0.34], [0.14, -0.04], [0.08, 0.02], [0.08, -0.14], [-0.2, -0.55], 0.16),
  // 2 Rippen-Finte: Klinge quer vor dem Körper links, Rückhand nach rechts, die Hüfte führt
  'saebel.l2': mo(0.26, 0.48, [0.16, -0.3], [0.36, -0.46], [0.06, 0.16], [0.05, 0.08], [0, -0.06], [0.1, -0.4], 0.15),
  // 3 Korsaren-Pirouette: tief rechts aufgezogen, der ganze Körper dreht durch (200°-Fächer)
  'saebel.l3': mo(0.24, 0.55, [-0.2, 0.46], [-0.32, 0.52], [0.04, 0.12], [0.1, 0.13], [0, 0.08], [0.3, -0.3], 0.2),
  // 4 Deck-Feger: tiefe Knie, weit vorgelehnt knapp über den Planken
  'saebel.l4': mo(0.3, 0.52, [-0.16, 0.24], [-0.3, 0.36], [0.16, 0.44], [0.12, 0.28], [0, 0.12], [0.35, -0.3], 0.24),
  // 5 Zwillings-Kreuzschnitt: Klinge hoch, zurückgelehnt – zwei Schnitte mit Vorstoß
  'saebel.l5': mo(0.22, 0.5, [-0.1, 0.22], [-0.22, 0.3], [-0.1, 0.3], [0.04, 0.12], [0.12, -0.16], [-0.6, -0.2], 0.28, 2),
  // 6 Sturm-Ausfallstoß: tiefe Spannung, rechte Schulter zurück – dann der gestreckte Ausfallschritt
  'saebel.l6': mo(0.34, 0.5, [-0.18, 0.16], [-0.26, 0.32], [0.06, 0.5], [0.18, 0.22], [0, 0], [0.5, -0.62], 0.34),
  // Formen I – X
  'saebel.k1': mo(0.3, 0.5, [0.1, -0.22], [0.2, -0.36], [-0.08, 0.26], [0.05, 0.1], [0.1, -0.1], [-0.5, -0.3], 0.24),
  'saebel.k2': mo(0.2, 0.5, [-0.2, 0.2], [-0.2, 0.36], [-0.26, 0.46], [0.16, 0.2], [0, 0], [0.4, -0.6], 0.3),
  'saebel.k3': mo(0.24, 0.62, [-0.3, 0.6], [-0.42, 0.72], [0.04, 0.1], [0.12, 0.16], [0, 0.06], [0.2, -0.2], 0.08, 3),
  'saebel.k4': mo(0.2, 0.45, [-0.14, 0.18], [-0.3, 0.26], [0.3, 0.5], [0.25, 0.2], [0, 0], [0.45, -0.66], 0.3),
  'saebel.k5': mo(0.22, 0.5, [-0.18, 0.3], [-0.36, 0.46], [-0.1, 0.3], [0.08, 0.12], [0.14, -0.14], [0.2, -0.4], 0.24, 3),
  'saebel.k6': mo(0.26, 0.6, [-0.3, 0.7], [-0.5, 0.8], [0.12, -0.2], [0.2, 0.02], [0, 0], [0.2, -0.5], 0.06, 4),
  'saebel.k7': mo(0.12, 0.82, [0.12, -0.2], [0.26, -0.32], [-0.05, 0.3], [0.12, 0.15], [0, -0.08], [-0.2, -0.45], 0.24),
  'saebel.k8': mo(0.24, 0.5, [-0.2, 0.32], [-0.3, 0.42], [0.3, 0.42], [0.24, 0.18], [0, 0.1], [0.4, -0.5], 0.3),
  'saebel.k9': mo(0.3, 0.52, [-0.2, 0.26], [-0.3, 0.36], [0.45, -0.26], [0.32, 0.0], [0.04, -0.2], [0.55, -0.85], 0.24),
  'saebel.k10': mo(0.1, 0.84, [-0.2, 0.3], [-0.3, 0.5], [0.1, 0.26], [0.15, 0.12], [0, 0.08], [0.2, -0.4], 0.18, 10),
});

/** Bewegung eines Säbel-Angriffs (Kennung der Engine) bzw. null */
export const sabreMotionOf = (moveId: string | null | undefined): SabreMotion | null => (moveId ? SABRE_MOTION[moveId] ?? null : null);

const sm = (x: number) => { const k = x < 0 ? 0 : x > 1 ? 1 : x; return k * k * (3 - 2 * k); };

/**
 * Hüllkurve einer Größe über die Bewegung (u = 0 … 1 der Angriffsdauer, rein, getestet): bis `wind` weich ins Ausholen (a), dann beschleunigt
 * (kubisch) bis zum Treffer in den Schlag (b), danach ein kurzes Überschwingen (Nachschwung, +12 %) und die Rückkehr in die Fechthaltung (0)
 */
export function strikeCurve(u: number, wind: number, hit: number, a: number, b: number): number {
  const x = u < 0 ? 0 : u > 1 ? 1 : u;
  if (x <= wind) return a * sm(x / Math.max(1e-4, wind));
  if (x <= hit) { const q = (x - wind) / Math.max(1e-4, hit - wind); return a + (b - a) * q * q * q; }
  const r = (x - hit) / Math.max(1e-4, 1 - hit);
  // Nachschwung (das erste Fünftel überschwingt um bis zu 12 %), erst danach die Rückkehr
  return b * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, r / 0.3))) * (1 - sm((r - 0.2) / 0.8));
}

/** Schritt-Vorstoß über die Bewegung: Null im Ausholen, voll im Treffer, dann zurück (die Engine trägt die Figur selbst weiter) */
export function strikeStep(u: number, m: SabreMotion): number {
  return strikeCurve(u, m.wind, m.hit, 0, m.step);
}

// ---------------------------------------------------------------------------------------------------------------
// Zehn Formen
// ---------------------------------------------------------------------------------------------------------------

/** Abklingzeiten der zehn Formen (s) */
export const SABRE_FORM_CD: readonly number[] = Object.freeze([7, 9, 10, 8, 10, 13, 14, 16, 18, 26]);

/** Korsaren-Finte: rückwärts 4 m (0,14 s), kurz verharren, Konter-Ausfallschritt 8 m (0,16 s) */
export const SABRE_FEINT = Object.freeze({ back: 4, backTime: 0.14, pause: 0.06, lunge: 8, lungeTime: 0.16 });
/** Sturmschritt-Stich: Blitz-Dash (m, s) und Verzögerung des synchronen Funken-Schnitts (s) */
export const SABRE_DASH = Object.freeze({ dist: 12, time: 0.2, delay: 0.18 });

export const SAEBEL_FORMS: ActionSkill[] = [
  kinoForm('saebel', 1, SABRE_FORM_CD[0], { short: 'Kreuz', icon: '✕', clip: 'Melee_1H_Attack_Slice_Horizontal',
    desc: 'Zwei gekreuzte Azur-Luftklingen schnellen 16 m nach vorn – am Steuerrad ein X-Wasserbogen bis 650 m.',
    hits: (t) => [
      { shape: 'line', range: 16, width: 2.4, grow: true, at: t.long, dmg: 1.25, poise: 14, knock: 5, fx: 'slash', vfx: 'wasser', hitstop: 0.04, shake: 0.25 },
      { shape: 'line', range: 16, width: 2.4, grow: true, at: [t.f + 0.01, Math.min(0.97, t.f + 0.15)], dmg: 1.25, poise: 14, knock: 5, fx: 'slash', vfx: 'wasser', hitstop: 0.03, shake: 0.2 },
    ],
    extra: { lunge: 0, magnet: false } }),
  kinoForm('saebel', 2, SABRE_FORM_CD[1], { short: 'Finte', icon: '⇄', clip: 'Melee_1H_Attack_Stab',
    desc: 'Blitzschneller Rückwärts-Ausweichschritt (4 m, 0,35 s unverwundbar) mit Salzwasser-Rauchspur, sofort ein durchbohrender Konter-Ausfallschritt (8 m) zurück ins Ziel.',
    hits: (t) => [{ shape: 'line', range: 3.4, width: 1.7, dmg: 2.6, poise: 32, knock: 7, pen: 1, fx: 'stab', vfx: 'wasser', at: t.win }],
    extra: { lunge: 0, magnet: false, iframes: 0.35, afterimage: true, feint: SABRE_FEINT } }),
  kinoForm('saebel', 3, SABRE_FORM_CD[2], { short: 'Wirbel', icon: '◎', clip: 'Melee_2H_Attack_Spinning',
    desc: '360°-Klingenwirbel mit dichtem Azur-Gischt-Ring: stößt umzingelnde Gegner zurück und lenkt feindliche Geschosse ab.',
    hits: (t) => [
      ...ticks(3, Math.max(0.02, t.t1 * 0.5), t.f - 0.02, { shape: 'circle', range: 3.6, dmg: 0.32, poise: 8, knock: 3, fx: 'spin', vfx: 'wasser', hitstop: 0.02, shake: 0.08 }),
      { shape: 'circle', range: 4.6, dmg: 1.05, poise: 24, knock: 10, fling: 9, fx: 'spin', vfx: 'wasser', at: t.win },
    ],
    extra: { from: 0, to: 1, hyper: true, iframes: 0.55, lunge: 0, magnet: false } }),
  kinoForm('saebel', 4, SABRE_FORM_CD[3], { short: 'Sturmschritt', icon: '≫', clip: 'Melee_1H_Attack_Stab',
    desc: 'Geradliniger Blitz-Dash über 12 m mit Geister-Nachbildern – 0,18 s später erleiden alle auf der Linie zugleich einen Funken-Schnitt.',
    // markiert während des Dashs, trifft alle Markierten zugleich zur Zeit delayTo (Klinge rastet ein)
    hits: (t) => [{ shape: 'line', range: 3.0, width: 2.6, at: [0, Math.min(0.9, SABRE_DASH.time / t.dur)], delayTo: SABRE_DASH.time + SABRE_DASH.delay, dmg: 3.1, poise: 44, knock: 6, pen: 1, fx: 'slash', vfx: 'blitz' }],
    extra: { from: 0, to: 1, dashTo: SABRE_DASH.dist, dashTime: SABRE_DASH.time, through: true, iframes: 0.34, afterimage: true, lunge: 0, magnet: false } }),
  kinoForm('saebel', 5, SABRE_FORM_CD[4], { short: 'Halbmond', icon: '☽', clip: 'Melee_1H_Attack_Slice_Diagonal',
    desc: 'Drei rasch folgende Luft-Sicheln – links diagonal, rechts diagonal, vertikal –, deren Breite und Durchschlagskraft mit jedem Schnitt wachsen.',
    hits: (t) => {
      const a = t.t1, b = t.f, m = (a + b) / 2;
      return [
        { shape: 'line', range: 11, width: 1.8, grow: true, at: [a, Math.min(0.97, a + 0.12)], dmg: 0.7, poise: 10, knock: 3, fx: 'slash', vfx: 'wasser', hitstop: 0.025, shake: 0.12 },
        { shape: 'line', range: 12.5, width: 2.5, grow: true, at: [m, Math.min(0.97, m + 0.12)], dmg: 0.95, poise: 14, knock: 4, fx: 'slash', vfx: 'wasser', hitstop: 0.03, shake: 0.16 },
        { shape: 'line', range: 14, width: 3.3, grow: true, at: t.long, dmg: 1.45, poise: 28, knock: 8, pen: 1, fx: 'slash', vfx: 'wasser' },
      ];
    },
    extra: { lunge: 0, magnet: false } }),
  kinoForm('saebel', 6, SABRE_FORM_CD[5], { short: 'Tornado', icon: '🌀', clip: 'Melee_2H_Attack_Spinning',
    desc: 'Aufsteigender Wirbelwind aus acht rotierenden Klingenbögen: hebt getroffene Fuß-Gegner kurz in die Luft – am Steuerrad zerfetzt er die feindlichen Segel.',
    hits: (t) => [
      ...ticks(4, Math.max(0.03, t.t1 * 0.6), t.f - 0.02, { shape: 'circle', range: 3.9, dmg: 0.26, poise: 8, knock: 1, launch: 3, juggle: 3.6, vortex: 4, fx: 'spin', vfx: 'wind', hitstop: 0.02, shake: 0.08 }),
      { shape: 'circle', range: 4.6, dmg: 1.15, poise: 30, knock: 2, launch: 7.5, fling: 6, fx: 'spin', vfx: 'wind', at: t.win },
    ],
    extra: { from: 0, to: 1, hyper: true, lunge: 0, magnet: false } }),
  kinoForm('saebel', 7, SABRE_FORM_CD[6], { short: 'Parade', icon: '⛉', clip: 'Melee_Blocking',
    desc: '1,1 s Fecht-Parade: trifft dich ein Gegner, wird sein Schaden zu 0 und du konterst sofort mit einem garantierten kritischen Blitz-Hieb (0,06 s Hit-Stop). Ohne Angriff endet sie mit einem Abschluss-Schnitt.',
    hits: (t) => [{ range: 3.1, arc: 2.4, dmg: 0.85, poise: 16, knock: 5, fx: 'slash', vfx: 'blitz', at: t.win }],
    extra: { from: 0, to: 1, counter: SABRE_TUNING.parryWindow, parry: true, lunge: 0, magnet: false } }),
  kinoForm('saebel', 8, SABRE_FORM_CD[7], { short: 'Schatten', icon: '✶', clip: 'Melee_1H_Attack_Slice_Horizontal',
    desc: 'Fünf Korsaren-Nachbilder erscheinen sternförmig um das Ziel und schlagen zeitgleich ein (am Steuerrad rund um das feindliche Schiff).',
    hits: (t) => [{ shape: 'circle', offset: 4.5, range: 4.4, dmg: 3.5, poise: 72, knock: 6, launch: 2, fx: 'slash', vfx: 'blitz', at: t.win }],
    extra: { lunge: 0, magnet: false, afterimage: true } }),
  kinoForm('saebel', 9, SABRE_FORM_CD[8], { short: 'Reißer', icon: '⤒', clip: 'Melee_1H_Attack_Jump_Chop',
    desc: 'Ein schwerer Aufwärtshieb reißt eine meterhohe Gischt-Fontäne aus Meer bzw. Boden und schickt eine hohe vertikale Klingenwelle 18 m nach vorn.',
    hits: (t) => [
      { shape: 'circle', offset: 1.6, range: 3.2, at: [Math.max(0.02, t.t1), Math.max(t.t1 + 0.04, t.f - 0.03)], dmg: 1.1, poise: 36, knock: 2, launch: 6, fx: 'heavy', vfx: 'wasser', hitstop: 0.03, shake: 0.2 },
      { shape: 'line', range: 18, width: 3.0, grow: true, at: t.long, dmg: 2.6, poise: 52, knock: 10, fling: 10, pen: 1, fx: 'heavy', vfx: 'wasser' },
    ],
    extra: { hyper: true, lunge: 0, magnet: false } }),
  kinoForm('saebel', 10, SABRE_FORM_CD[9], { short: 'Tanz', icon: '❖', clip: 'Melee_1H_Attack_Slice_Horizontal',
    desc: 'Hochgeschwindigkeits-Stakkato aus zehn präzisen Schnitten in 1,3 s – jeder einen Ton höher –, beendet durch einen dramatischen Klingen-Schwung zur Seite.',
    hits: (t) => [
      ...ticks(10, 0.07, t.f - 0.015, { range: 3.1, arc: 2.6, dmg: 0.24, poise: 5, knock: 1, hitstop: 0, shake: 0, fx: 'slash' }),
      { shape: 'arc', range: 3.9, arc: ROUND * 0.55, dmg: 2.4, poise: 60, knock: 10, fling: 10, breakGuard: true, fx: 'heavy', vfx: 'blitz', at: t.win },
    ],
    extra: { from: 0.05, to: 0.95, hyper: true, afterimage: true, cutin: 'Zehnfach-Korsaren-Tanz!' } }),
];

// ---------------------------------------------------------------------------------------------------------------
// Klang und Dateien des Kits (laden NUR auf Abruf: Klassenwahl oder Sichtkontakt zu einem Säbel-Mitspieler)
// ---------------------------------------------------------------------------------------------------------------

/** Klang-Kennungen (Vertrag mit `scripts/audio/sfx_recipes.py` und dem Manifest) */
export const SABRE_SFX = Object.freeze({
  combo: Object.freeze(['sabre_combo_1', 'sabre_combo_2', 'sabre_combo_3', 'sabre_combo_4', 'sabre_combo_5', 'sabre_combo_6']) as readonly string[],
  draw: 'sabre_draw', sheath: 'sabre_sheath_click', parry: 'sabre_parry_clang', dash: 'sabre_dash_whoosh', tornado: 'sabre_tornado_spin', ultBurst: 'sabre_ult_slash_burst',
});
/** Sprachzeile des Ultimates („Sturmflut der Hundert Schnitte!“) in `src/data/voiceLines.json` */
export const SABRE_VOICE = 'cry_sturmflut';
/**
 * 4.93B-1-Overhaul – deutsche Anime-Synchro (Kokoro „Martin“ / „Victoria“, `src/data/voiceLines.json`): Kombo-Finisher (Stufe 6), die zehn Formen,
 * der Konter der Gezeiten-Parade und das Ultimate. Spielt in Spiel UND Klassenvorschau (`audio.heroCry`).
 */
export const SABRE_CRY = Object.freeze({
  finisher: 'cry_saebel_durchbruch',
  forms: Object.freeze(['cry_saebel_k1', 'cry_saebel_k2', 'cry_saebel_k3', 'cry_saebel_k4', 'cry_saebel_k5', 'cry_saebel_k6', 'cry_saebel_k7', 'cry_saebel_k8', 'cry_saebel_k9', 'cry_saebel_k10']) as readonly string[],
  counter: 'cry_saebel_konter',
  ult: SABRE_VOICE,
});
/** Kampfruf der Form 1 … 10 */
export const sabreFormCry = (slot: number): string => SABRE_CRY.forms[Math.max(0, Math.min(9, Math.round(slot) - 1))];
/** alle Sprachzeilen des Säbels (13) */
export const SABRE_VOICES: readonly string[] = Object.freeze([SABRE_CRY.finisher, ...SABRE_CRY.forms, SABRE_CRY.counter, SABRE_CRY.ult]);
/**
 * 4.93B-1-Overhaul: Musik-Untermalung des Ultimates – treibende Anime-Taiko- und Staccato-Streicher-Steigerung über 1,6 s, in Takt 3 für 140 ms
 * auf −30 dB (Totenstille), beim Einrast-Klick ein tiefer Orchester-Brass- und Sub-Bass-Schlag (`scripts/audio/sfx_recipes.py`, Bus Musik)
 */
export const SABRE_MUSIC = 'sabre_ult_music_swell';
/** Alle Klänge des Kits */
export const SABRE_SOUNDS: readonly string[] = Object.freeze([...SABRE_SFX.combo, SABRE_SFX.draw, SABRE_SFX.sheath, SABRE_SFX.parry, SABRE_SFX.dash, SABRE_SFX.tornado, SABRE_SFX.ultBurst]);

/**
 * Dateien des Säbel-Kits (0 Bytes vor dem Hauptmenü): Hüftscheide, Effekt-Netz der Schnittbögen, Klänge und Sprachzeile. Der Säbel selbst
 * (w_saebel) gehört zur allgemeinen Ausrüstung – Gegner, Offiziere und die Vorwärm-Stufe der Shader tragen ihn.
 */
export const SABRE_KIT = Object.freeze({
  gear: Object.freeze(['w_saebel_scheide']) as readonly string[],
  vfx: Object.freeze(['vfx_sabre_flurry_arcs']) as readonly string[],
  sounds: SABRE_SOUNDS,
  voice: SABRE_VOICE,
  /** 4.93B-1-Overhaul: alle 13 Sprachzeilen und die Musik-Untermalung des Ultimates */
  voices: SABRE_VOICES,
  music: SABRE_MUSIC,
});

/** Form X: Tonhöhe des Schnitts i (0 … 9) – stufenweise ansteigend */
export const danceRate = (i: number): number => 1 + Math.max(0, Math.min(9, i)) * 0.05;
