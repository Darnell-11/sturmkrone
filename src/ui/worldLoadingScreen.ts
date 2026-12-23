// Patch 4.9.7a – Ladebildschirm Stufe 2 („Welt betreten“ / „Segel setzen“): echter Fortschritt (gewichtet aus den Ladeabschnitten, siehe
// `Game.enterWorld`) und wechselnde Lore-Zeilen. Deckt das Bild ab, solange Hafen, Figuren und Shader entstehen; blendet erst aus, wenn die Welt
// fertig gezeichnet ist. Bewusst ohne WebGL (CSS, SVG und 2D-Staubflächen): kein Shader-Programm, kein Eingriff in die Szene darunter.
// 4.9.7a-Polish: vollflächiges Panorama in vier Tiefen-Ebenen (`worldLoaderArt.ts`: Sturmhimmel mit Mond, Ankerglück mit Kathedrale und
// Bastion, spiegelndes Meer, Galeone im Gegenlicht), treibende Nebel, Staub und warme Funken; unten ein Obsidian-Schleier mit Titel, Lore und
// Altgold-Leiste. Bewegt wird nur über `transform`/`opacity` (läuft auf dem Compositor, auch während die Grafikkarte Shader übersetzt).

import { AaaMotes } from './aaaAtmos';
import { worldLoaderStage } from './worldLoaderArt';
import { LORE_LINES } from '../data/worldLore';
import { LOADING_TIPS } from '../data/loadingTips';
import { esc } from './dom';
import { seal, sheet } from './nautical/parts';

export class WorldLoadingScreen {
  readonly el: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly pct: HTMLElement;
  private readonly status: HTMLElement;
  private readonly lore: HTMLElement;
  private readonly motes: AaaMotes;
  private readonly sparks: AaaMotes;
  private target = 0;
  private shown = 0;
  private raf = 0;
  private last = performance.now();
  private loreT = 0;
  private loreI = Math.floor(Math.random() * LORE_LINES.length);
  private readonly note: HTMLElement;
  private tipI = Math.floor(Math.random() * LOADING_TIPS.length);
  private ending = false;
  private gone = false;

  constructor(parent: HTMLElement, opts: { kicker: string; destination: string }) {
    const el = document.createElement('div');
    el.className = 'aaa-wload';
    el.setAttribute('role', 'progressbar');
    el.setAttribute('aria-valuemin', '0');
    el.setAttribute('aria-valuemax', '100');
    el.setAttribute('aria-label', `${opts.destination} wird geladen`);
    el.innerHTML = `${worldLoaderStage()}<div class="wl-fx"></div><div class="wl-vig"></div><div class="wl-veil"></div><div class="wl-bars"></div>
      <aside class="wl-note"></aside>
      <div class="wl-ui">
        <p class="aaa-kicker"></p>
        <h2 class="wl-dest"></h2>
        <div class="wl-orn"><i></i></div>
        <p class="wl-lore"></p>
        <div class="aaa-meter wl-meter"><div class="aaa-progress"><i></i></div></div>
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
    this.note = el.querySelector('.wl-note')!;
    this.showTip();
    const fx = el.querySelector<HTMLElement>('.wl-fx')!;
    this.motes = new AaaMotes(fx, { count: 34, rgb: [196, 210, 228], rise: -4, size: 1.3 });
    this.sparks = new AaaMotes(fx, { count: 20, rgb: [242, 182, 110], rise: 12, size: 1.6, band: [0.56, 0.98] });
    this.raf = requestAnimationFrame(this.tick);
  }

  /** 6.0: Ratschlag auf einem angehefteten Pergament (wechselt mit der Lore-Zeile) */
  private showTip() {
    const t = LOADING_TIPS[this.tipI];
    this.note.innerHTML = sheet(`<h3>${esc(t.head)}</h3><p>${esc(t.text)}</p>${seal('anchor')}`);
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
      this.note.classList.add('swap');
      setTimeout(() => {
        this.loreI = (this.loreI + 1) % LORE_LINES.length;
        this.lore.textContent = LORE_LINES[this.loreI];
        this.lore.classList.remove('swap');
        this.tipI = (this.tipI + 1) % LOADING_TIPS.length;
        this.showTip();
        this.note.classList.remove('swap');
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
    this.sparks.dispose();
    this.el.remove();
  }
}
