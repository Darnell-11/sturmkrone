// Patch 5.0a-2 · Tasten-Logik der Stationen F1 – F5 (rein, ohne DOM): kurz drücken = +1 Matrose, halten ≥ 0,45 s = „Alle Mann!“ genau einmal
// (beim Loslassen danach nichts mehr), Umschalt + Taste = −1 zurück in die Freiwache. Tasten-Wiederholungen des Betriebssystems zählen nie;
// der Halte-Zeitgeber beginnt mit dem ersten Druck. Die Maus auf der Leiste geht direkt (Links +1, Rechts −1, Doppelklick alle).
import type { CrewOrder } from './crewData';

export const CREW_KEYS = {
  /** ab dieser Haltezeit (s) gilt „Alle Mann!“ */
  holdS: 0.45,
} as const;

export type CrewKeyAction = 'add' | 'remove' | 'all';

export interface CrewKeyResult { station: CrewOrder; action: CrewKeyAction }

export class CrewKeyGate {
  /** gehaltene Station (null = keine) und Zeit des ersten Drucks */
  private held: CrewOrder | null = null;
  private t0 = 0;
  private fired = false;
  private readonly res: CrewKeyResult = { station: 'feuer', action: 'add' };
  /** Zähler für Tests */
  readonly stats = { downs: 0, repeats: 0, adds: 0, removes: 0, alls: 0 };

  /** Taste gedrückt (`repeat` = Wiederholung des Betriebssystems); liefert sofort eine Aktion nur mit Umschalt (−1) */
  down(station: CrewOrder, shift: boolean, repeat: boolean, t: number): CrewKeyResult | null {
    if (repeat) { this.stats.repeats++; return null; }
    this.stats.downs++;
    if (shift) { this.stats.removes++; return this.out(station, 'remove'); }
    // eine zweite Taste, während die erste gehalten wird, ersetzt sie (die erste zählt dann als kurzer Druck)
    const prev = this.held && !this.fired ? this.held : null;
    this.held = station; this.t0 = t; this.fired = false;
    if (prev && prev !== station) { this.stats.adds++; return this.out(prev, 'add'); }
    return null;
  }

  /** Je Logikschritt, solange gehalten: nach `holdS` genau einmal „Alle Mann!“ */
  tick(t: number): CrewKeyResult | null {
    if (!this.held || this.fired) return null;
    if (t - this.t0 + 1e-9 < CREW_KEYS.holdS) return null;
    this.fired = true;
    this.stats.alls++;
    return this.out(this.held, 'all');
  }

  /** Taste losgelassen: war es kurz (kein „Alle Mann!“), gilt +1 */
  up(station: CrewOrder, t: number): CrewKeyResult | null {
    if (this.held !== station) return null;
    const fired = this.fired, short = t - this.t0 + 1e-9 < CREW_KEYS.holdS;
    this.held = null; this.fired = false;
    if (fired) return null;
    if (!short) { this.stats.alls++; return this.out(station, 'all'); }
    this.stats.adds++;
    return this.out(station, 'add');
  }

  /** Fokus weg, Menü, Ruder verlassen: gehaltene Taste vergessen */
  reset() { this.held = null; this.fired = false; }

  get holding(): CrewOrder | null { return this.held; }

  private out(station: CrewOrder, action: CrewKeyAction): CrewKeyResult {
    this.res.station = station; this.res.action = action;
    return this.res;
  }
}
