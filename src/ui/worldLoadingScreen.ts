// Patch 4.9.7a – Ladebildschirm Stufe 2 („Welt betreten“ / „Segel setzen“): dunkle karibische Nacht mit Mond, Inselsilhouette, Galeone am
// Horizont, Nebel und Gischt; feiner Gold-Fortschritt mit echtem Fortschritt (gewichtet aus den Ladeabschnitten, siehe `Game.enterWorld`) und
// wechselnden Lore-Zeilen. Deckt das Bild ab, solange Hafen, Figuren und Shader entstehen; blendet erst aus, wenn die Welt fertig gezeichnet ist.
// Bewusst ohne WebGL (CSS, SVG und eine 2D-Staubfläche): kein Shader-Programm, kein Eingriff in die Szene darunter.

import { AaaMotes } from './aaaAtmos';
import { aaaEmblemSvg } from './aaaEmblem';
import { LORE_LINES } from '../data/worldLore';

const SCENE_SVG = `<svg viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><g fill="#05080b">
<path d="M0 300V262c70-6 120-22 190-24 60-2 90 12 150 10 40-1 60-8 90-8c34 2 70 30 120 60Z" opacity=".9"/>
<path d="M800 300c30-8 56-26 80-40c40-10 70-34 120-44 30-6 50-22 82-24 36-2 52 18 86 22 44 5 70-14 112-6 46 9 80 40 140 52 60 12 110 4 180 10v30Z"/>
<path d="M1062 222c-6-36 2-62 14-84M1076 138c-14-6-30-4-44 4M1076 138c-4-14-14-24-28-28M1076 138c10-12 24-18 40-16M1076 138c14 0 26 8 34 20M1076 138c2 14-2 28-12 38" stroke="#05080b" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M1180 230c4-40 14-66 30-88M1210 142c-16-4-32 0-46 10M1210 142c-2-16-10-28-24-34M1210 142c12-10 28-14 42-10M1210 142c14 2 24 12 30 26" stroke="#05080b" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M1318 246c-2-30 4-52 18-70M1336 176c-12-4-26-2-36 6M1336 176c0-12-6-22-16-28M1336 176c10-8 22-10 34-6" stroke="#05080b" stroke-width="4" fill="none" stroke-linecap="round"/>
<path d="M1440 252v-62h10v62Z M1436 190h18l-9-14Z"/>
<g transform="translate(600 250)"><path d="M0 34h150l-14 16H16Z"/><path d="M28 34V-26M74 34V-46M118 34V-22" stroke="#05080b" stroke-width="3"/>
<path d="M30-22c14 6 16 26 0 38M76-42c18 8 20 34 0 50M120-18c12 6 14 22 0 32" fill="#06090c"/><path d="M74-46l14 5-14 4Z"/></g>
</g><circle cx="1445" cy="186" r="2.6" fill="#f2b46a" opacity=".9"/><circle cx="1445" cy="186" r="9" fill="#f2b46a" opacity=".12"/></svg>`;

export class WorldLoadingScreen {
  readonly el: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly pct: HTMLElement;
  private readonly status: HTMLElement;
  private readonly lore: HTMLElement;
  private readonly motes: AaaMotes;
  private target = 0;
  private shown = 0;
  private raf = 0;
  private last = performance.now();
  private loreT = 0;
  private loreI = Math.floor(Math.random() * LORE_LINES.length);
  private ending = false;
  private gone = false;

  constructor(parent: HTMLElement, opts: { kicker: string; destination: string }) {
    const el = document.createElement('div');
    el.className = 'aaa-wload';
    el.setAttribute('role', 'progressbar');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.setAttribute('aria-label', `${opts.destination} wird geladen`);
    el.innerHTML = `<div class="wl-sky"></div><div class="wl-moon"></div><div class="wl-sea"></div><div class="wl-scene">${SCENE_SVG}</div>
      <div class="wl-fog"></div><div class="wl-fog2"></div><div class="wl-vig"></div><div class="wl-bars"></div>
      <div class="wl-ui">
        <div class="wl-emblem">${aaaEmblemSvg('wl')}</div>
        <p class="aaa-kicker"></p>
        <h2 class="wl-dest"></h2>
        <p class="wl-lore"></p>
        <div class="aaa-progress"><i></i></div>
        <div class="wl-row"><span class="wl-status"></span><b class="wl-pct">0 %</b></div>
      </div>`;
    el.querySelector('.aaa-kicker')!.textContent = opts.kicker;
    el.querySelector('.wl-dest')!.textContent = opts.destination;
    parent.appendChild(el);
    this.el = el;
    this.bar = el.querySelector('.aaa-progress i')!;
    this.pct = el.querySelector('.wl-pct')!;
    this.status = el.querySelector('.wl-status')!;
    this.lore = el.querySelector('.wl-lore')!;
    this.lore.textContent = LORE_LINES[this.loreI];
    this.motes = new AaaMotes(el, { count: 46, rgb: [196, 210, 228], rise: -4, size: 1.4 });
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Einblenden; erfüllt, sobald der Bildschirm ganz deckt (darunter darf die Ansicht wechseln) */
  show(): Promise<void> {
    void this.el.offsetWidth;
    this.el.classList.add('in');
    return new Promise((r) => setTimeout(r, 720));
  }

  /** echter Fortschritt 0 … 1 (nie rückwärts) und Statuszeile */
  set(p: number, status?: string) {
    this.target = Math.max(this.target, Math.min(1, Number.isFinite(p) ? p : 0));
    if (status && this.status.textContent !== status) this.status.textContent = status;
  }

  get progress(): number { return this.target; }

  private readonly tick = (now: number) => {
    if (this.gone) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.shown += (this.target - this.shown) * Math.min(1, dt * (this.ending ? 14 : 4));
    if (this.target - this.shown < 0.002) this.shown = this.target;
    this.bar.style.transform = `scaleX(${this.shown.toFixed(4)})`;
    const v = Math.floor(this.shown * 100), t = `${v} %`;
    if (this.pct.textContent !== t) { this.pct.textContent = t; this.el.setAttribute('aria-valuenow', String(v)); }
    this.loreT += dt;
    if (this.loreT > 6.5) {
      this.loreT = 0;
      this.lore.classList.add('swap');
      setTimeout(() => {
        this.loreI = (this.loreI + 1) % LORE_LINES.length;
        this.lore.textContent = LORE_LINES[this.loreI];
        this.lore.classList.remove('swap');
      }, 820);
    }
    this.raf = requestAnimationFrame(this.tick);
  };

  /** auf 100 % laufen lassen, dann weich auf die fertige Welt ausblenden und entfernen */
  async finish(status = 'Leinen los'): Promise<void> {
    this.set(1, status);
    this.ending = true;
    const t0 = performance.now();
    while (this.shown < 0.999 && performance.now() - t0 < 600) await new Promise((r) => setTimeout(r, 16));
    this.shown = 1;
    await new Promise((r) => setTimeout(r, 260));
    this.el.classList.add('out');
    await new Promise((r) => setTimeout(r, 1150));
    this.dispose();
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.motes.dispose();
    this.el.remove();
  }
}
