// Patch 4.9.7a-Boot – aufsteigende Glut und Goldfunken über dem Key Art des Boot-Ladebildschirms. Bewusst eine 2D-Zeichenfläche (kein WebGL,
// also kein Shader-Programm): alle Teilchen vorab angelegt, je Bild nur Lage, Deckkraft und ein vorab gezeichnetes Sprite (`drawImage`,
// additiv). 4.9.7a-Boot-Finish: zwei Ebenen für Tiefe –
//   Mittelgrund: feine, hell glühende Funken steigen aus dem Lichtdurchbruch und rund um die Krone in geschwungenen Bahnen auf und kühlen
//   von Altgold über Bernstein zu tiefem Glut-Orange ab;
//   Vordergrund: wenige große, weiche Bokeh-Glutflecken mit warmem Hof driften schneller schräg durchs Bild.
// `dispose()` beendet die Bildschleife.

/** Lage des Key Arts auf dem Bildschirm (CSS-Pixel) – die Teilchen-Herkunft ist in Anteilen des Bildes angegeben */
export interface ArtRect { readonly left: number; readonly top: number; readonly width: number; readonly height: number }

/** Herkunftszonen der Funken in Anteilen des Key Arts (x0, x1, y0, y1, Gewicht): Lichtdurchbruch, Kronenkörper, Wasser am Fuß */
export const EMBER_ZONES: readonly (readonly [number, number, number, number, number])[] = [
  [0.42, 0.58, 0.05, 0.3, 0.4],
  [0.31, 0.69, 0.3, 0.74, 0.45],
  [0.36, 0.64, 0.74, 0.82, 0.15],
];
/** Farben: Altgold, Bernstein, tiefes Glut-Orange (Abkühlen im Lauf des Lebens) */
export const EMBER_TINTS: readonly (readonly [number, number, number])[] = [[255, 214, 140], [255, 168, 80], [232, 104, 36]];
/** Funken (Mittelgrund) und Bokeh-Glut (Vordergrund) bei einem 1920 × 1080 großen Key Art; kleinere Bühnen bekommen anteilig weniger
 *  (mindestens 40 %), größere nie mehr */
export const EMBER_COUNT = 112;
export const BOKEH_COUNT = 18;
/** Anteil der Teilchen an der Bühnengröße (Fläche gegen 1920 × 1080) */
export const emberScale = (artW: number, artH: number) => Math.min(1, Math.max(0.4, (artW * artH) / (1920 * 1080)));
const SPRITE = 48;
const BOKEH = 96;

interface Ember { x: number; y: number; vx: number; vy: number; r: number; a: number; life: number; age: number; ph: number; fq: number; sw: number; amp: number; tint: number }

/** Glüh-Sprite je Farbe: heißer, fast weißer Kern, farbiger Hof, weicher Rand */
function sprite(rgb: readonly [number, number, number]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE;
  const g = c.getContext('2d');
  if (!g) return c;
  const h = SPRITE / 2, [r, gr, b] = rgb;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, 'rgba(255,248,232,1)');
  grad.addColorStop(0.15, `rgba(${r},${gr},${b},0.96)`);
  grad.addColorStop(0.34, `rgba(${r},${gr},${b},0.42)`);
  grad.addColorStop(0.64, `rgba(${r},${gr},${b},0.1)`);
  grad.addColorStop(1, `rgba(${r},${gr},${b},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, SPRITE, SPRITE);
  return c;
}

/** Bokeh-Sprite: weiche, warme Scheibe mit leicht hellerem Rand (wie ein unscharfes Licht vor der Linse) und sanftem Hof */
function bokehSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = BOKEH;
  const g = c.getContext('2d');
  if (!g) return c;
  const h = BOKEH / 2;
  const grad = g.createRadialGradient(h, h, 0, h, h, h);
  grad.addColorStop(0, 'rgba(255,214,150,0.5)');
  grad.addColorStop(0.5, 'rgba(255,190,110,0.5)');
  grad.addColorStop(0.66, 'rgba(255,206,132,0.68)');
  grad.addColorStop(0.74, 'rgba(255,170,90,0.32)');
  grad.addColorStop(0.86, 'rgba(240,130,60,0.1)');
  grad.addColorStop(1, 'rgba(240,130,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, BOKEH, BOKEH);
  return c;
}

export class BootEmbers {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly sprites: HTMLCanvasElement[] = [];
  private bokehImg: HTMLCanvasElement | null = null;
  private readonly embers: Ember[] = [];
  private readonly bokeh: Ember[] = [];
  private raf = 0;
  private last = 0;
  private t = 0;
  private frame = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private art: ArtRect = { left: 0, top: 0, width: 1, height: 1 };
  private alive = true;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly artRect: () => ArtRect | null) {
    this.ctx = canvas.getContext('2d');
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!this.ctx || reduce) { this.alive = false; return; }
    for (const t of EMBER_TINTS) this.sprites.push(sprite(t));
    this.bokehImg = bokehSprite();
    this.resize();
    const k = emberScale(this.art.width, this.art.height);
    const blank = (): Ember => ({ x: 0, y: 0, vx: 0, vy: 0, r: 0, a: 0, life: 1, age: 0, ph: 0, fq: 0, sw: 0, amp: 0, tint: 0 });
    for (let i = 0, n = Math.round(EMBER_COUNT * k); i < n; i++) {
      const e = blank();
      this.seed(e);
      e.age = Math.random() * e.life * 0.9; // schon unterwegs, damit der Start nicht wie ein Ausstoß aussieht
      this.embers.push(e);
    }
    for (let i = 0, n = Math.max(6, Math.round(BOKEH_COUNT * k)); i < n; i++) {
      const e = blank();
      this.seedBokeh(e, true);
      this.bokeh.push(e);
    }
    this.raf = requestAnimationFrame(this.tick);
  }

  /** läuft die Bildschleife noch? (Prüfung: nach dem Ausblenden muss sie stehen) */
  get running(): boolean { return this.alive; }
  get count(): number { return this.embers.length + this.bokeh.length; }
  get bokehCount(): number { return this.bokeh.length; }

  private seed(e: Ember) {
    let k = Math.random(), z = EMBER_ZONES[0];
    for (const q of EMBER_ZONES) { if (k < q[4]) { z = q; break; } k -= q[4]; }
    const A = this.art, s = A.height / 1080, sm = Math.max(0.75, s);
    const fx = z[0] + Math.random() * (z[1] - z[0]);
    e.x = A.left + fx * A.width;
    e.y = A.top + (z[2] + Math.random() * (z[3] - z[2])) * A.height;
    const big = Math.random() < 0.1;
    e.r = (big ? 2.6 + Math.random() * 1.4 : 0.8 + Math.random() * 1.9) * sm;
    // kleine Funken steigen schneller, schwere Glut langsamer
    e.vy = (24 + Math.random() * 38) * s * (big ? 0.62 : 1.2 - e.r / (4 * sm));
    // aus der Mitte heraus fächern die Funken leicht nach außen (geschwungene Bahnen statt senkrechter Fäden)
    e.vx = (fx - 0.5) * (40 + Math.random() * 50) * s;
    e.amp = (10 + Math.random() * 16) * s;
    e.a = 0.55 + Math.random() * 0.45;
    e.life = 3.6 + Math.random() * 4.4;
    e.age = 0;
    e.ph = Math.random() * Math.PI * 2;
    e.fq = 5 + Math.random() * 9;
    e.sw = 0.8 + Math.random() * 1.1;
    e.tint = Math.random() < 0.45 ? 0 : Math.random() < 0.65 ? 0.6 : 1.2;
  }

  /** Bokeh-Glut: irgendwo im Bild (beim Start) oder am linken bzw. unteren Rand, treibt schräg nach rechts oben */
  private seedBokeh(e: Ember, anywhere: boolean) {
    const A = this.art, s = A.height / 1080, sm = Math.max(0.75, s);
    if (anywhere) {
      e.x = A.left + Math.random() * A.width;
      e.y = A.top + (0.1 + Math.random() * 0.85) * A.height;
    } else if (Math.random() < 0.55) {
      e.x = A.left - 40 * sm;
      e.y = A.top + (0.25 + Math.random() * 0.7) * A.height;
    } else {
      e.x = A.left + Math.random() * A.width * 0.8;
      e.y = A.top + A.height * 0.96;
    }
    e.r = (14 + Math.random() * 22) * sm;
    e.vx = (30 + Math.random() * 36) * s;
    e.vy = (16 + Math.random() * 26) * s;
    e.amp = (8 + Math.random() * 12) * s;
    e.a = 0.12 + Math.random() * 0.16;
    e.life = 7 + Math.random() * 6;
    e.age = anywhere ? Math.random() * e.life * 0.8 : 0;
    e.ph = Math.random() * Math.PI * 2;
    e.fq = 0.8 + Math.random() * 1.4;
    e.sw = 0.3 + Math.random() * 0.4;
    e.tint = 0;
  }

  private resize() {
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(innerWidth * this.dpr)), h = Math.max(1, Math.round(innerHeight * this.dpr));
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h; }
    const r = this.artRect();
    if (r && r.width > 0) this.art = r;
  }

  private readonly tick = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    this.t += dt;
    const c = this.ctx!;
    if (++this.frame % 30 === 0) this.resize();
    const A = this.art, s = A.height / 1080, d = this.dpr;
    // Wind: Brise nach rechts, die an- und abschwillt
    const wind = (8 + 7 * Math.sin(this.t * 0.31)) * s;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, this.w, this.h);
    c.globalCompositeOperation = 'lighter';
    const top = A.top - 24;
    // Mittelgrund: Funken
    for (const e of this.embers) {
      e.age += dt;
      e.y -= e.vy * dt;
      // geschwungen: Grundrichtung, Wind und eine Schlinge, deren Ausschlag mit dem Aufstieg wächst
      e.x += (e.vx + wind + Math.cos(e.age * e.sw + e.ph) * e.amp * Math.min(1.6, 0.5 + e.age * 0.35)) * dt;
      if (e.age >= e.life || e.y < top || e.y < -24) { this.seed(e); continue; }
      const k = e.age / e.life;
      const env = Math.min(1, e.age / 0.6) * Math.min(1, (1 - k) / 0.4);
      const fl = 0.72 + 0.28 * Math.sin(e.age * e.fq + e.ph) * Math.sin(e.age * e.fq * 0.53 + e.ph * 1.7);
      const al = e.a * env * fl;
      if (al < 0.01) continue;
      c.globalAlpha = al;
      const size = e.r * 11 * d;
      c.drawImage(this.sprites[Math.min(2, Math.floor(e.tint + k * 1.6))], e.x * d - size / 2, e.y * d - size / 2, size, size);
    }
    // Vordergrund: große, weiche Bokeh-Glut, schneller und schräg
    const bk = this.bokehImg;
    if (bk) {
      const right = A.left + A.width + 60 * s;
      for (const e of this.bokeh) {
        e.age += dt;
        e.x += (e.vx + wind * 1.6 + Math.sin(e.age * e.sw + e.ph) * e.amp) * dt;
        e.y -= e.vy * dt;
        if (e.age >= e.life || e.x > right || e.y < top - e.r) { this.seedBokeh(e, false); continue; }
        const k = e.age / e.life;
        const env = Math.min(1, e.age / 1.4) * Math.min(1, (1 - k) / 0.35);
        const al = e.a * env * (0.82 + 0.18 * Math.sin(e.age * e.fq + e.ph));
        if (al < 0.01) continue;
        c.globalAlpha = al;
        const size = e.r * 2 * d;
        c.drawImage(bk, e.x * d - size / 2, e.y * d - size / 2, size, size);
      }
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  };

  /** Bildschleife beenden (die Zeichenfläche selbst geht mit dem Ladebildschirm) */
  dispose() {
    this.alive = false;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
