// Überblendung des Startbildschirms (6.0): das letzte Bild der alten Szene bleibt als eingefrorene Ebene über dem Spielbild stehen, gleitet noch ein
// Stück weiter und blendet über der schon laufenden neuen Szene aus. Die Welt wird dabei nie doppelt gezeichnet. Deckkraft und Zoom laufen als
// Animation des Browsers (Compositor). Sie beginnt erst, wenn die neue Szene `GHOST.frames` Bilder gezeichnet hat: stockt das erste
// Bild einer Szene doch einmal, steht das alte Bild so lange, statt halb durchsichtig zu springen.

/** Zeiten der Überblendung (ms): so lange deckt die Ebene ganz (Himmel und Schatten der neuen Szene stellen sich darunter ein), danach blendet sie */
export const GHOST = { hold: 260, fade: 1800, zoom: 1.035, frames: 3 } as const;

export class TitleGhost {
  private readonly cv = document.createElement('canvas');
  private run: Animation | null = null;
  private left = 0;
  readonly stats = { shots: 0, grabMs: 0 };

  constructor(parent: HTMLElement) {
    this.cv.className = 'title-ghost';
    this.cv.hidden = true;
    this.cv.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.cv);
  }

  get busy(): boolean { return !this.cv.hidden; }

  /** Direkt nach dem Zeichnen des Bildes rufen (im selben Aufruf: der Bildpuffer ist danach leer). false = kein Bild festgehalten */
  grab(src: HTMLCanvasElement): boolean {
    const w = src.width, h = src.height, c = this.cv.getContext('2d', { alpha: false });
    if (!c || !w || !h) return false;
    const t0 = performance.now();
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    c.drawImage(src, 0, 0);
    this.stats.shots++; this.stats.grabMs = performance.now() - t0;
    this.run?.cancel();
    this.cv.hidden = false;
    const all = GHOST.hold + GHOST.fade, still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const z = (k: number) => (still ? 'none' : `scale(${(1 + (GHOST.zoom - 1) * k).toFixed(4)})`);
    const a = this.cv.animate(
      [{ opacity: 1, transform: z(0), easing: 'linear' }, { opacity: 1, transform: z(GHOST.hold / all), offset: GHOST.hold / all, easing: 'cubic-bezier(0.4, 0, 0.5, 1)' }, { opacity: 0, transform: z(1) }],
      { duration: all, fill: 'forwards' },
    );
    a.pause();
    this.left = GHOST.frames;
    this.run = a;
    a.onfinish = () => { if (this.run === a) this.clear(); };
    return true;
  }

  /** Nach jedem gezeichneten Bild der neuen Szene rufen: das letzte gewartete gibt die Überblendung frei */
  drawn() { if (this.left > 0 && --this.left === 0) this.run?.play(); }

  /** Ebene sofort wegnehmen und ihren Bildspeicher freigeben */
  clear() {
    this.run?.cancel();
    this.run = null; this.left = 0;
    if (this.cv.hidden) return;
    this.cv.hidden = true;
    this.cv.width = this.cv.height = 1;
  }
}
