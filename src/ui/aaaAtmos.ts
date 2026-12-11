// Patch 4.9.7a – gemeinsame Atmosphäre des AAA-Designsystems: langsam schwebender Staub bzw. Glut auf einer 2D-Zeichenfläche (Hauptmenü,
// Seitenwahl, Ladebildschirme). Bewusst kein WebGL (kein Shader-Programm, kein Eingriff in die Spielszene): höchstens 90 Teilchen, alle vorab
// angelegt, je Bild nur Lage und Deckkraft; hält an, sobald die Fläche unsichtbar oder abgebaut ist.

export interface MotesOpts {
  /** Zahl der Teilchen (bei 1920 px Breite; schmalere Fenster bekommen anteilig weniger) */
  count?: number;
  /** Farbe (r, g, b) – Altgold-Staub oder warme Glut */
  rgb?: readonly [number, number, number];
  /** Aufwärtsdrift in px/s (Glut steigt, Staub sinkt leicht: negativ) */
  rise?: number;
  /** größter Radius (px) */
  size?: number;
  /** nur in einem Teil der Fläche (Anteile 0 … 1: links, rechts) */
  band?: readonly [number, number];
}

interface Mote { x: number; y: number; r: number; a: number; ph: number; sp: number; vx: number }

export class AaaMotes {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly motes: Mote[] = [];
  private raf = 0;
  private last = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private alive = true;
  private frame = 0;
  private readonly fill: string;
  private readonly o: Required<MotesOpts>;

  constructor(parent: HTMLElement, opts: MotesOpts = {}) {
    this.o = { count: 60, rgb: [194, 155, 87], rise: 6, size: 1.8, band: [0, 1], ...opts };
    this.fill = `rgb(${this.o.rgb[0]},${this.o.rgb[1]},${this.o.rgb[2]})`;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'aaa-motes';
    this.canvas.setAttribute('aria-hidden', 'true');
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = reduce ? 0 : this.o.count;
    for (let i = 0; i < n; i++) this.motes.push({ x: 0, y: 0, r: 0, a: 0, ph: 0, sp: 0, vx: 0 });
    this.resize();
    for (const m of this.motes) this.seed(m, true);
    this.raf = requestAnimationFrame(this.tick);
  }

  private seed(m: Mote, anywhere: boolean) {
    const [b0, b1] = this.o.band;
    m.x = (b0 + Math.random() * (b1 - b0)) * this.w;
    m.y = anywhere ? Math.random() * this.h : this.o.rise >= 0 ? this.h + 8 : -8;
    m.r = (0.35 + Math.random() * 0.65) * this.o.size * this.dpr;
    m.a = 0.18 + Math.random() * 0.5;
    m.ph = Math.random() * Math.PI * 2;
    m.sp = (0.5 + Math.random()) * this.o.rise * this.dpr;
    m.vx = (Math.random() - 0.5) * 4 * this.dpr;
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round((r.width || innerWidth) * this.dpr)), h = Math.max(1, Math.round((r.height || innerHeight) * this.dpr));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
  }

  private readonly tick = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    // unsichtbar (Ansicht verborgen): nichts zeichnen – `getClientRects` statt `offsetParent` (der ist bei fester Lage immer null)
    if (!this.ctx || this.canvas.getClientRects().length === 0) return;
    if (++this.frame % 30 === 0) this.resize();
    const c = this.ctx;
    c.clearRect(0, 0, this.w, this.h);
    c.fillStyle = this.fill;
    for (const m of this.motes) {
      m.ph += dt * 0.7;
      m.y -= m.sp * dt;
      m.x += (m.vx + Math.sin(m.ph) * 6 * this.dpr) * dt;
      if (m.y < -10 || m.y > this.h + 10 || m.x < -10 || m.x > this.w + 10) this.seed(m, false);
      const tw = 0.55 + 0.45 * Math.sin(m.ph * 1.7);
      c.globalAlpha = m.a * tw;
      c.beginPath();
      c.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  };

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
  }
}
