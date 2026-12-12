// Patch 4.9.7a – Vollbild-Hülle des CGI-Trailers: ein Klick startet (Autoplay mit Ton verlangt eine Geste), `preload="none"`, ESC oder Leertaste
// überspringen, dezenter Knopf „Überspringen“ unten rechts, Bild immer im Seitenverhältnis (`object-fit: contain` = Letterbox auf 16:9 und
// Ultra-Wide, nie gestreckt). Ohne freigeschaltete Datei entsteht kein <video> mit Quelle; `?testIntro=1` spielt ein synthetisches Testbild
// (Zeichenfläche → `captureStream`), damit die Hülle ohne Datei und ohne Netzwerk prüfbar ist.

import { INTRO_SEEN_KEY, INTRO_TEST_PARAM, INTRO_TRAILER_CONFIG } from '../data/introTrailer';
import { browserStore } from '../core/storage';
import { aaaCrown } from './aaaCrown';

const store = browserStore().store;

const PLAY_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
const TEST_SECONDS = 12;

/** `?testIntro=1` in der Adresse */
export function introTestMode(): boolean {
  try { return new URLSearchParams(location.search).get(INTRO_TEST_PARAM) === '1'; } catch { return false; }
}

export function introSeen(): boolean {
  try { return store.getItem(INTRO_SEEN_KEY) === '1'; } catch { return false; }
}

/** Trailer verfügbar (Datei freigeschaltet oder Prüfmodus) */
export function trailerAvailable(): boolean {
  return (INTRO_TRAILER_CONFIG.enabled && !!INTRO_TRAILER_CONFIG.src) || introTestMode();
}

export class IntroTrailer {
  readonly el: HTMLElement;
  private video: HTMLVideoElement | null = null;
  private test: { canvas: HTMLCanvasElement; raf: number; t0: number; stream: MediaStream | null } | null = null;
  private raf = 0;
  private closed = false;
  private readonly bar: HTMLElement;
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' && e.key !== ' ' && e.code !== 'Space') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.close();
  };

  constructor(parent: HTMLElement, private readonly onClose: () => void = () => {}) {
    const test = introTestMode();
    const el = document.createElement('div');
    el.className = 'aaa-trailer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Cinematic-Trailer');
    el.innerHTML = `<div class="tr-start">
        ${aaaCrown('tr-crown', 'Sturmkrone')}
        <h2 class="aaa-h">Cinematic-Trailer</h2>
        <button class="tr-play" type="button" data-tr="play" aria-label="Trailer abspielen">${PLAY_SVG}</button>
        <p class="tr-cta" data-tr="play" aria-hidden="true">Klicken zum Starten</p>
        <p class="aaa-sub">Mit Ton · ESC oder Leertaste überspringt</p>
      </div>
      ${test ? '<p class="tr-test">Prüfmodus · Testbild</p>' : ''}
      <button class="aaa-btn ghost tr-skip" type="button" data-tr="skip">Überspringen <kbd>ESC</kbd></button>
      <div class="tr-bar"><i></i></div>`;
    parent.appendChild(el);
    this.el = el;
    this.bar = el.querySelector('.tr-bar i')!;
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tr]');
      if (!b) return;
      if (b.dataset.tr === 'play') this.play();
      else this.close();
    });
    addEventListener('keydown', this.onKey, true);
    requestAnimationFrame(() => el.querySelector<HTMLElement>('[data-tr="play"]')?.focus({ preventScroll: true }));
  }

  /** Klick auf „Abspielen“: Video anlegen (erst jetzt, `preload="none"`) und mit Ton starten */
  private play() {
    if (this.closed || this.video) return;
    const v = document.createElement('video');
    v.preload = 'none';
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.controls = false;
    v.disablePictureInPicture = true;
    v.addEventListener('ended', () => this.close());
    v.addEventListener('error', () => this.close());
    this.el.querySelector('.tr-start')?.remove();
    this.el.prepend(v);
    this.video = v;
    if (introTestMode()) this.playTest(v);
    else {
      v.src = import.meta.env.BASE_URL + INTRO_TRAILER_CONFIG.src;
      void v.play().catch(() => { v.muted = true; void v.play().catch(() => this.close()); });
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Prüfmodus: 16:9-Testbild aus einer Zeichenfläche (dunkle See, Mond, Laufbalken) als Videoquelle */
  private playTest(v: HTMLVideoElement) {
    const canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    const c = canvas.getContext('2d');
    const t0 = performance.now();
    const draw = () => {
      if (!this.test || !c) return;
      const t = (performance.now() - t0) / 1000;
      const g = c.createLinearGradient(0, 0, 0, 720);
      g.addColorStop(0, '#05080c'); g.addColorStop(0.6, '#0c1822'); g.addColorStop(0.61, '#060b10'); g.addColorStop(1, '#020406');
      c.fillStyle = g; c.fillRect(0, 0, 1280, 720);
      c.fillStyle = 'rgba(214, 222, 236, 0.85)'; c.beginPath(); c.arc(1010, 150, 44, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(194, 155, 87, 0.8)'; c.lineWidth = 2; c.strokeRect(24, 24, 1232, 672);
      c.fillStyle = '#eae3d2'; c.font = '48px "IM Fell English SC", Georgia, serif'; c.textAlign = 'center';
      c.fillText('Sturmkrone · Trailer-Testbild 16:9', 640, 340);
      c.font = '24px "Barlow Semi Condensed", sans-serif'; c.fillStyle = '#98a0aa';
      c.fillText(`${t.toFixed(1)} s / ${TEST_SECONDS} s · ESC oder Leertaste überspringt`, 640, 392);
      c.fillStyle = '#c29b57'; c.fillRect(140, 620, 1000 * Math.min(1, t / TEST_SECONDS), 4);
      this.test.raf = requestAnimationFrame(draw);
    };
    const stream = typeof canvas.captureStream === 'function' ? canvas.captureStream(30) : null;
    this.test = { canvas, raf: 0, t0, stream };
    draw();
    if (stream) { v.muted = true; v.srcObject = stream; void v.play().catch(() => {}); }
  }

  private readonly tick = () => {
    if (this.closed) return;
    const v = this.video;
    let k = 0;
    if (this.test) {
      k = (performance.now() - this.test.t0) / 1000 / TEST_SECONDS;
      if (k >= 1) { this.close(); return; }
    } else if (v && v.duration > 0) k = v.currentTime / v.duration;
    this.bar.style.transform = `scaleX(${Math.min(1, k).toFixed(4)})`;
    this.raf = requestAnimationFrame(this.tick);
  };

  /** Überspringen / Ende: Video anhalten, Quelle lösen (gibt Puffer frei), Hülle entfernen; im echten Modus „gesehen“ merken */
  close() {
    if (this.closed) return;
    this.closed = true;
    removeEventListener('keydown', this.onKey, true);
    cancelAnimationFrame(this.raf);
    if (this.test) {
      cancelAnimationFrame(this.test.raf);
      for (const tr of this.test.stream?.getTracks() ?? []) tr.stop();
      this.test = null;
    }
    const v = this.video;
    if (v) {
      v.pause();
      v.srcObject = null;
      if (v.getAttribute('src')) { v.removeAttribute('src'); v.load(); }
      this.video = null;
    }
    if (!introTestMode()) { try { store.setItem(INTRO_SEEN_KEY, '1'); } catch { /* privater Modus */ } }
    this.el.remove();
    this.onClose();
  }

  get open(): boolean { return !this.closed; }
}
