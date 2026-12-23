// 6.0 · Ein Gegner will entern: wann ein KI-Schiff es wagt und wie der Versuch abläuft. Rein, JSON-tauglich, ohne three.js und ohne `Math.random`.
// Ablauf: `anlauf` (längsseits gehen, die Absicht wird sofort angekündigt) → `haken` (Taue liegen, das Zeitfenster der Gegenwehr läuft) → Ausgang.
// Die Gegenwehr ist immer möglich: Abstand halten, die Taue kappen (Taste und Enter-Posten), sich mit Fahrt losreißen oder mit Treffern zerschießen.
// Erst wenn das Fenster ungenutzt verstreicht, liegt Bord an Bord – und dann kämpft die Besatzung des Angreifers um ihr eigenes Schiff.
import { clamp01 } from '../core/mathUtil';

export const AI_BOARD = {
  /** Der Angreifer ist selbst gesund, das Ziel angeschlagen (Rumpf-Anteile) */
  selfHull: 0.55,
  foeHull: 0.42,
  /** Überlegenheit: eigene Rest-Rumpfpunkte ÷ die des Ziels */
  power: 1.6,
  /** Einleiten nur in dieser Entfernung (m, Rumpf an Rumpf) und nie gegen schnellere Ziele */
  range: 190,
  foeSpeed: 12,
  /** Vorwarnung: frühestens so lange nach der Ankündigung fliegen Haken (s); danach gibt der Angreifer auf */
  warn: 5,
  runMax: 26,
  /** Haken fliegen, wenn der Spalt so klein ist und so lange klein bleibt (m, s) */
  gap: 8,
  hold: 0.8,
  /** Fenster der Gegenwehr (s) */
  window: 8,
  /** Anteil der Taue, den ein Tastendruck, jede Hand am Enter-Posten (je s) und ein Treffer (je Anteil am Rumpf) kappt */
  press: 0.17,
  hand: 0.03,
  handsMax: 6,
  officer: 0.035,
  hit: 5,
  /** Losreißen: Unterschied der Fahrt (m/s) und Dauer (s) */
  tearSpeed: 5,
  tearHold: 1.4,
  /** Pause nach einem Versuch (s): für alle Gegner gemeinsam, nach einem abgewehrten länger */
  rest: 75,
  restBeaten: 140,
} as const;

export type AiBoardPhase = 'anlauf' | 'haken' | 'ende';
export type AiBoardEnd = '' | 'gekappt' | 'losgerissen' | 'zerschossen' | 'aufgegeben' | 'bord';

/** Ein laufender Enter-Versuch gegen ein Schiff: nur Zahlen und Kennungen */
export interface AiBoardState {
  attackerId: string;
  targetId: string;
  phase: AiBoardPhase;
  /** Zeit im Abschnitt (s) */
  t: number;
  /** Seite des Ziels, an der der Angreifer längsseits geht (+1 = Backbord) */
  side: 1 | -1;
  near: number;
  tear: number;
  /** Gekappte Taue 0 … 1 */
  cut: number;
  hullAt: number;
  end: AiBoardEnd;
}

export interface AiBoardWish {
  /** Rumpf-Anteil und -Höchstwert beider Schiffe */
  selfFrac: number; selfMax: number;
  foeFrac: number; foeMax: number;
  /** Spalt zwischen den Rümpfen (m) und Fahrt des Ziels (m/s) */
  gap: number; foeSpeed: number;
  /** Pause seit dem letzten Versuch (s, > 0 = noch gesperrt) */
  rest: number;
}

/** Lohnt sich ein Enter-Versuch? Nur bei deutlicher Überlegenheit gegen ein angeschlagenes, langsames Schiff in der Nähe. */
export function wantsBoard(w: AiBoardWish): boolean {
  if (w.rest > 0 || w.gap > AI_BOARD.range || w.foeSpeed > AI_BOARD.foeSpeed) return false;
  if (w.selfFrac < AI_BOARD.selfHull || w.foeFrac > AI_BOARD.foeHull || w.foeFrac <= 0) return false;
  return w.selfFrac * w.selfMax >= AI_BOARD.power * w.foeFrac * w.foeMax;
}

export const startAiBoard = (attackerId: string, targetId: string, side: 1 | -1): AiBoardState => ({ attackerId, targetId, phase: 'anlauf', t: 0, side, near: 0, tear: 0, cut: 0, hullAt: 0, end: '' });

export interface AiBoardInput {
  gap: number;
  /** Fahrt-Unterschied der Schiffe längs des Kurses (m/s) */
  slip: number;
  /** Rumpf-Anteil des Angreifers */
  hull: number;
  /** Tastendrücke in diesem Schritt */
  presses: number;
  /** Hände am Enter-Posten und Enter-Hauptmann an Bord */
  hands: number;
  officer: boolean;
  /** Ziel oder Angreifer kann nicht mehr (versenkt, kampfunfähig, festgemacht, Landgang …) */
  off: boolean;
}

function finish(s: AiBoardState, end: AiBoardEnd): AiBoardEnd { s.phase = 'ende'; s.end = end; s.t = 0; return end; }

/** Ein Schritt des Versuchs; liefert den Ausgang, sobald er feststeht, sonst '' */
export function stepAiBoard(s: AiBoardState, i: AiBoardInput, dt: number): AiBoardEnd {
  if (s.phase === 'ende') return '';
  s.t += dt;
  if (i.off) return finish(s, 'aufgegeben');
  if (s.phase === 'anlauf') {
    if (i.hull < AI_BOARD.selfHull * 0.75) return finish(s, 'zerschossen');
    s.near = i.gap <= AI_BOARD.gap ? s.near + dt : 0;
    if (s.near >= AI_BOARD.hold && s.t >= AI_BOARD.warn) { s.phase = 'haken'; s.t = 0; s.hullAt = i.hull; return ''; }
    return s.t > AI_BOARD.runMax ? finish(s, 'aufgegeben') : '';
  }
  // Haken: Taste, Enter-Posten und Treffer kappen, Fahrt reißt los
  const crew = Math.min(AI_BOARD.handsMax, Math.max(0, i.hands)) * AI_BOARD.hand + (i.officer ? AI_BOARD.officer : 0);
  const shot = Math.max(0, s.hullAt - i.hull) * AI_BOARD.hit;
  s.hullAt = Math.min(s.hullAt, i.hull);
  s.cut = clamp01(s.cut + i.presses * AI_BOARD.press + crew * dt + shot);
  s.tear = Math.abs(i.slip) > AI_BOARD.tearSpeed ? s.tear + dt : Math.max(0, s.tear - dt);
  if (s.cut >= 1) return finish(s, shot > 0 && i.presses === 0 ? 'zerschossen' : 'gekappt');
  if (s.tear >= AI_BOARD.tearHold || i.gap > AI_BOARD.gap * 3.5) return finish(s, 'losgerissen');
  return s.t >= AI_BOARD.window ? finish(s, 'bord') : '';
}

/** Restliche Tastendrücke bis zum Kappen (Anzeige) */
export const cutsLeft = (s: AiBoardState): number => Math.max(1, Math.ceil((1 - s.cut) / AI_BOARD.press - 1e-6));
