// Patch 4.9.6c Teil 2 – drei Gangarten über eine Taste (Standard Umschalt). Rein (ohne DOM, ohne three.js), damit Tests die Zustände prüfen.
//  • kurz tippen (< GAIT_TAP_MS, im Laufen wie im Stand): Grundgangart Gehen ↔ Joggen; sie bleibt nach dem Anhalten erhalten
//  • gedrückt halten (≥ GAIT_TAP_MS): Sprint, solange gehalten; Loslassen kehrt zur Grundgangart zurück (kein Wechsel)
//  • im Stand gedrückt und dann losgelaufen: der Sprint beginnt sofort (Umschalt vor WASD)
//  • Umschalt als Vorsatz einer Kombination (Umschalt + 1 … 5 = Formen 6 – 10, Umschalt + Tab = voriges Ziel): weder Wechsel noch Sprint
// Dash, Sprung und Kampftasten liegen auf eigenen Tasten und laufen an dieser Zustandsmaschine vorbei.

/** Grenze zwischen Tippen und Halten (ms) */
export const GAIT_TAP_MS = 180;

/** Gangart bei voller Auslenkung: 0 Gehen, 1 Joggen, 2 Sprint */
export type GaitLevel = 0 | 1 | 2;
export const GAIT_WALK: GaitLevel = 0;
export const GAIT_JOG: GaitLevel = 1;
export const GAIT_SPRINT: GaitLevel = 2;

/** Zustand (JSON-tauglich) */
export interface GaitControlState {
  /** Grundgangart: 0 Gehen, 1 Joggen (4.9.6e-Fix: Standard der Spielfigur, `newGaitControl(1)`) */
  base: 0 | 1;
  /** Gangart-Taste gerade gedrückt, seit `downAt` (ms) */
  held: boolean;
  downAt: number;
  /** beim Drücken stand die Figur still (dann sprintet sie sofort los, sobald eine Laufrichtung dazukommt) */
  still: boolean;
  /** Zählerstand der Umschalt-Kombinationen beim Drücken (ändert er sich, war Umschalt nur Vorsatz) */
  combo: number;
  /** diese Betätigung ist schon ein Sprint geworden (kein Wechsel beim Loslassen) */
  sprinted: boolean;
}

export function newGaitControl(base: 0 | 1 = 0): GaitControlState {
  return { base, held: false, downAt: 0, still: true, combo: 0, sprinted: false };
}

/** Taste gedrückt (Zeit ms, Kombinations-Zähler, steht die Figur?) */
export function gaitDown(s: GaitControlState, t: number, combo: number, moving: boolean): void {
  if (s.held) return;
  s.held = true; s.downAt = t; s.combo = combo; s.still = !moving; s.sprinted = false;
}

/** Taste losgelassen: kurzes Tippen ohne Kombination wechselt die Grundgangart */
export function gaitUp(s: GaitControlState, t: number, combo: number): void {
  if (!s.held) return;
  const tap = t - s.downAt < GAIT_TAP_MS && combo === s.combo && !s.sprinted;
  if (tap) s.base = s.base ? 0 : 1;
  s.held = false; s.sprinted = false;
}

/**
 * Gangart in diesem Logikschritt (`t` ms, `moving` = Laufrichtung gehalten). Nach Kombinationen bleibt die Grundgangart; im Stand gedrückt
 * und losgelaufen sprintet die Figur ohne die Wartezeit.
 */
export function gaitLevel(s: GaitControlState, t: number, combo: number, moving: boolean): GaitLevel {
  if (!s.held || combo !== s.combo) return s.base;
  const long = t - s.downAt >= GAIT_TAP_MS;
  if (moving && (long || s.still)) s.sprinted = true;
  return s.sprinted || long ? GAIT_SPRINT : s.base;
}

/** Name der Gangart für Anzeige und Prüfung */
export const GAIT_LABEL: Readonly<Record<GaitLevel, string>> = { 0: 'Gehen', 1: 'Joggen', 2: 'Sprint' };
