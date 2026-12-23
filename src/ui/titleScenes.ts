// Szenen-Wechsler des Startbildschirms (6.0): unten rechts Name und Nummer der laufenden Kinoszene, vor und zurück, sieben Marken mit dem Fortschritt
// der Fahrt und ein Schalter für den Selbstlauf. Maus und Touch über die Knöpfe und Marken, Tastatur mit Tab bzw. Bild auf / Bild ab, Gamepad mit
// LB / RB. Wer gezielt wählt, hält den Selbstlauf an; Szenen, deren Kulissen noch entstehen, sind blass und beginnen, sobald sie stehen.
import type { TitleDirector } from '../world/titleDirector';
import { esc } from './dom';

const ICON = {
  prev: '<path d="M15.5 4.5 8 12l7.5 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  next: '<path d="M8.5 4.5 16 12l-7.5 7.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  pause: '<path d="M7.5 5h3v14h-3zM13.5 5h3v14h-3z"/>',
  play: '<path d="M8 4.8 18.5 12 8 19.2Z"/>',
} as const;
const svg = (id: keyof typeof ICON) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICON[id]}</svg>`;

/** Nachbarszene im Reigen */
export const stepIndex = (from: number, dir: number, n: number): number => (((from + dir) % n) + n) % n;

export function sceneBarHtml(d: TitleDirector): string {
  return `<div class="ttl-scenes" role="group" aria-label="Szenen des Startbildschirms">
    <button class="ts-btn" data-a="sc-prev" aria-label="Vorige Szene" data-tip="Vorige Szene">${svg('prev')}</button>
    <p class="ts-name" aria-live="polite"><small></small><b></b></p>
    <button class="ts-btn" data-a="sc-next" aria-label="Nächste Szene" data-tip="Nächste Szene">${svg('next')}</button>
    <button class="ts-btn ts-auto" data-a="sc-auto"></button>
    <div class="ts-marks" aria-hidden="true">${d.shots.map((s, i) => `<span class="ts-mark" data-a="scene" data-id="${i}" data-tip="${esc(s.name)}"><i></i></span>`).join('')}</div>
  </div>`;
}

export class TitleScenes {
  private readonly name: HTMLElement;
  private readonly no: HTMLElement;
  private readonly auto: HTMLElement;
  private readonly marks: HTMLElement[];
  private run: Animation | null = null;
  private timer = 0;
  private shown = -1;

  constructor(private readonly root: HTMLElement, private readonly show: TitleDirector) {
    this.name = root.querySelector('.ts-name b')!;
    this.no = root.querySelector('.ts-name small')!;
    this.auto = root.querySelector('.ts-auto')!;
    this.marks = Array.from(root.querySelectorAll<HTMLElement>('.ts-mark'));
    show.onChange = () => this.paint();
    // die Kulissen der übrigen Szenen entstehen im Hintergrund: Bereitschaft in Ruhe nachführen
    this.timer = window.setInterval(() => this.ready(), 500);
    addEventListener('pointermove', this.move, { passive: true });
    this.paint();
  }

  /** Szene vor (+1) oder zurück (−1); zählt ab der zuletzt gewählten, damit schnelles Blättern weiterspringt */
  step(dir: number) { this.pick(stepIndex(this.show.waiting >= 0 ? this.show.waiting : this.show.index, dir, this.show.shots.length)); }
  pick(i: number) { this.show.choose(i); }
  toggle() { if (this.show.auto) this.show.choose(this.show.index); else this.show.resume(); }

  /** sanfte Parallaxe: die Kamera lehnt sich ein Stück zur Maus (nicht bei Touch) */
  private readonly move = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') this.show.parallax((e.clientX / Math.max(1, innerWidth)) * 2 - 1, (e.clientY / Math.max(1, innerHeight)) * 2 - 1);
  };

  dispose() {
    removeEventListener('pointermove', this.move);
    this.show.parallax(0, 0);
    window.clearInterval(this.timer);
    this.run?.cancel();
    this.show.onChange = null;
  }

  private ready() {
    this.marks.forEach((m, i) => m.classList.toggle('wait', !this.show.ready(i)));
  }

  private paint() {
    const d = this.show, w = d.waiting, i = w >= 0 ? w : d.index, menu = this.root.closest<HTMLElement>('.aaa-main');
    // Kennung der sichtbaren Szene: das Menü stimmt seinen dunklen Verlauf darauf ab (`title.css`)
    if (menu) menu.dataset.scene = d.shot.id;
    this.no.textContent = w >= 0 ? 'Vorhang hebt sich gleich' : `Szene ${i + 1} von ${d.shots.length}`;
    this.name.textContent = d.shots[i].name;
    this.auto.innerHTML = svg(d.auto ? 'pause' : 'play');
    const tip = d.auto ? 'Szenenwechsel anhalten' : 'Szenen von selbst wechseln lassen';
    this.auto.setAttribute('aria-label', tip);
    this.auto.dataset.tip = tip;
    this.auto.setAttribute('aria-pressed', String(!d.auto));
    this.marks.forEach((m, k) => { m.classList.toggle('on', k === d.index); m.classList.toggle('due', k === w); });
    this.ready();
    // Fortschritt der Fahrt als Animation des Browsers (kein Zeichnen je Bild)
    if (this.shown === d.index && this.run && this.run.playState === 'running' && d.time > 0.2) return;
    this.shown = d.index;
    this.run?.cancel();
    const bar = this.marks[d.index]?.firstElementChild;
    if (!bar) return;
    this.run = bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: d.shot.length * 1000, fill: 'forwards' });
    this.run.currentTime = d.time * 1000;
  }
}
