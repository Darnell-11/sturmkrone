// Update 6.0 · Film-Titel-Plakette: Gebiets- und Ereignisnamen groß in der Bildmitte oben („ANKERGLÜCK · Freihafen“), dünne Goldlinie mit
// Kompassraute, tiefer Klang, nach 3,5 s wieder fort. Eine Warteschlange zeigt Plaketten nacheinander (höchstens 2 wartend); derselbe Titel
// erscheint frühestens nach 40 s erneut. Fängt nie Klicks und ruht, solange ein Menü offen ist. Wo sie steht, entscheidet das HUD
// (`plaqueHost.place`): in der freien Fläche unter der oberen Mitte; ist keine frei, wartet sie und verfällt nach `PLAQUE.stale` Sekunden.

import { esc } from '../dom';
import { nauticalSound } from './sounds';

export interface PlaqueOpts { /** Sekunden (Standard 3,5) */ dur?: number; tone?: 'gilt' | 'red'; /** auch zeigen, wenn derselbe Titel gerade erst zu sehen war */ force?: boolean; silent?: boolean }
interface Item { title: string; sub: string; o: PlaqueOpts; at?: number }

export const PLAQUE = { dur: 3.5, repeat: 40, queue: 2, stale: 14, /** so lange muss sie gestanden haben, um als gelesen zu gelten (s) */ read: 1.4 } as const;

/** Platzsuche (setzt das HUD): legt die Plakette in eine freie Fläche; `false` = gerade nirgends Platz */
export const plaqueHost: { place: ((el: HTMLElement) => boolean) | null; /** die Plakette ist fort: zurückgetretene Tafeln kommen wieder */ done: (() => void) | null; /** ein großes Kampf-Banner steht gerade an derselben Stelle: die Plakette wartet */ hold: (() => boolean) | null } = { place: null, done: null, hold: null };
const drop = (el: HTMLElement) => { if (!el.isConnected) return; el.remove(); plaqueHost.done?.(); };

/** Reine Warteschlange (getestet): nimmt an, verwirft Wiederholungen, gibt das nächste Stück frei */
export class PlaqueQueue {
  readonly wait: Item[] = [];
  private seen = new Map<string, number>();
  private until = -1;
  push(title: string, sub: string, o: PlaqueOpts, now: number): boolean {
    const t = title.trim();
    if (!t || (!o.force && now - (this.seen.get(t) ?? -1e9) < PLAQUE.repeat)) return false;
    if (this.wait.some((x) => x.title === t)) return false;
    this.seen.set(t, now);
    if (this.wait.length >= PLAQUE.queue) this.wait.shift();
    this.wait.push({ title: t, sub, o, at: now });
    return true;
  }
  next(now: number): Item | null {
    if (now < this.until || !this.wait.length) return null;
    const it = this.wait.shift()!;
    this.until = now + (it.o.dur ?? PLAQUE.dur) + 0.25;
    return it;
  }
  /** Kein Platz im Bild: zurück an den Anfang; zu alt = verfällt */
  back(it: Item, now: number) { this.until = -1; if (now - (it.at ?? now) < PLAQUE.stale) this.wait.unshift(it); }
  clear() { this.wait.length = 0; this.until = -1; }
}

const queue = new PlaqueQueue();
let layer: HTMLElement | null = null;
let ticking = 0;
let enabled = true;
/** die Plakette im Bild und seit wann: wird sie gleich wieder verdrängt, kommt sie noch einmal */
let shown: { it: Item; t: number } | null = null;
const now = () => performance.now() / 1000;

function pump() {
  ticking = 0;
  if (!layer) return;
  const busy = document.documentElement.classList.contains('menu-open') || !!plaqueHost.hold?.();
  const it = busy ? null : queue.next(now());
  if (it) {
    const el = document.createElement('div'), dur = it.o.dur ?? PLAQUE.dur;
    el.className = `nt-plaque${it.o.tone === 'red' ? ' red' : ''}`;
    el.style.setProperty('--t', `${dur}s`);
    el.setAttribute('role', 'status');
    el.innerHTML = `<b>${esc(it.title)}</b><i></i>${it.sub ? `<span>${esc(it.sub)}</span>` : ''}`;
    layer.replaceChildren(el);
    if (plaqueHost.place && !plaqueHost.place(el)) { drop(el); queue.back(it, now()); }
    else {
      shown = { it, t: now() };
      if (!it.o.silent) nauticalSound('plaque');
      window.setTimeout(() => drop(el), dur * 1000 + 60);
      // klappt unterdessen etwas auf (Chat, Würfelfenster), weicht sie aus
      const watch = window.setInterval(() => { if (el.isConnected) refitPlaque(); else window.clearInterval(watch); }, 400);
    }
  }
  if (queue.wait.length) ticking = window.setTimeout(pump, 250);
}

/** Das HUD hat sich verändert (Bossbalken, Banner): laufende Plakette neu legen; ohne Platz räumt sie das Feld und kommt wieder, wenn sie noch keiner lesen konnte */
export function refitPlaque(): void {
  const el = layer?.firstElementChild as HTMLElement | null | undefined;
  if (!el || !plaqueHost.place || (!plaqueHost.hold?.() && plaqueHost.place(el))) return;
  drop(el);
  if (!shown || now() - shown.t > PLAQUE.read) return;
  queue.back({ ...shown.it, o: { ...shown.it.o, silent: true } }, now()); shown = null;
  if (!ticking) ticking = window.setTimeout(pump, 250);
}

/** Steht gerade eine Plakette im Bild? (Kampf-Banner warten dann, sonst lägen zwei große Titel übereinander) */
export function plaqueShown(): boolean { return !!layer?.firstElementChild; }

/** Schicht anlegen (Elternteil: `#ui`) */
export function installPlaque(parent: HTMLElement): void {
  if (layer) return;
  layer = document.createElement('div');
  layer.className = 'nt-plaque-layer';
  parent.appendChild(layer);
}
/** Zeigt eine Titel-Plakette, z. B. `showPlaque('Ankerglück', 'Freihafen')`; false = war gerade erst zu sehen oder ausgeschaltet */
export function showPlaque(title: string, sub = '', o: PlaqueOpts = {}): boolean {
  if (!enabled || !layer || !queue.push(title, sub, o, now())) return false;
  if (!ticking) pump();
  return true;
}
/** Einstellung „Sektor- und Titel-Einblendung“ */
export function setPlaqueEnabled(on: boolean): void { enabled = on; if (!on) clearPlaque(); }
export function clearPlaque(): void { queue.clear(); layer?.replaceChildren(); plaqueHost.done?.(); }
