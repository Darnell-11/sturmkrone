// Update 6.0 · Oberer Kompass: Himmelsrichtungen und Gradskala, darunter eine Reihe scharf gestochener Zeichen (Inseln, Schlachten, Konvois, Aufträge,
// eigener Wegpunkt), darunter ihre Entfernungen in Metern bzw. Seemeilen. Welche Zeichen Platz bekommen und welche ihre Entfernung tragen, rechnet
// `map/compassLayout.ts` (rein, getestet): kein Text berührt einen anderen. Osten liegt in dieser Welt bei −x: nach Norden (+z) geblickt rechts.
import { wrapAngle } from '../core/mathUtil';
import { CompassLayout, COMPASS, type CompassPoi } from './map/compassLayout';
import { drawPoi } from './map/glyphs';
import { fmtDist } from '../core/format';

export type { CompassPoi } from './map/compassLayout';
/** Sektor, in dem man gerade segelt: Name und Farbe der Macht (Anzeige links oben in der Leiste) */
export interface CompassSector { name: string; color: string }

/** Höhe der Leiste in eigenen Einheiten; die Breite folgt dem Bildschirm, damit die Schrift auch am Handy lesbar bleibt */
const H = 68;
const HALF = COMPASS.half;
const Y_BASE = 28, Y_MARK = 43.5, Y_TEXT = 62;
const NUM = "600 11.5px 'Barlow Semi Condensed', sans-serif", FELL = "'IM Fell English SC', Georgia, serif";
const LABEL: Readonly<Record<number, string>> = { 0: 'N', 45: 'NO', 90: 'O', 135: 'SO', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

export class Compass {
  readonly el: HTMLCanvasElement;
  readonly layout = new CompassLayout();
  private readonly ctx: CanvasRenderingContext2D;
  private last = -1;
  private W = 560;
  private k = 1;
  private readonly widths = new Map<string, number>();
  private bg: CanvasGradient | null = null;
  private edge: CanvasGradient | null = null;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('canvas');
    this.el.className = 'compass';
    this.el.hidden = true;
    parent.appendChild(this.el);
    this.ctx = this.el.getContext('2d')!;
    this.fit(560, H);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (this.el.clientWidth > 40) this.fit(this.el.clientWidth, this.el.clientHeight); }).observe(this.el);
  }

  /** Zeichenfläche auf echte Bildpunkte bringen: die Zeichen werden nie hochgerechnet */
  private fit(cw: number, ch: number): void {
    const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(cw * dpr), h = Math.round(ch * dpr);
    if (this.el.width === w && this.el.height === h && this.bg) return;
    this.el.width = w; this.el.height = h;
    this.k = h / H; this.W = w / this.k; this.last = -1;
    const g = this.ctx, W = this.W;
    this.bg = g.createLinearGradient(0, 0, W, 0);
    this.bg.addColorStop(0, 'rgba(10,7,4,0)'); this.bg.addColorStop(0.2, 'rgba(10,7,4,0.52)'); this.bg.addColorStop(0.8, 'rgba(10,7,4,0.52)'); this.bg.addColorStop(1, 'rgba(10,7,4,0)');
    this.edge = g.createLinearGradient(0, 0, W, 0);
    this.edge.addColorStop(0, 'rgba(201,160,82,0)'); this.edge.addColorStop(0.2, 'rgba(201,160,82,0.75)'); this.edge.addColorStop(0.5, 'rgba(241,213,144,0.95)'); this.edge.addColorStop(0.8, 'rgba(201,160,82,0.75)'); this.edge.addColorStop(1, 'rgba(201,160,82,0)');
  }

  setVisible(v: boolean): void { if (this.el.hidden === v) this.el.hidden = !v; }

  private widthOf(t: string): number {
    let w = this.widths.get(t);
    if (w === undefined) { if (this.widths.size > 600) this.widths.clear(); this.ctx.font = NUM; w = this.ctx.measureText(t).width; this.widths.set(t, w); }
    return w;
  }
  private readonly measure = (p: CompassPoi): number => this.widthOf(fmtDist(p.dist));
  private readonly measureName = (p: CompassPoi): number => this.widthOf(`${p.name} · ${fmtDist(p.dist)}`);

  /** yaw: Blickrichtung der Kamera (Welt, wie cameraYaw). Zeichnet nur bei sichtbarer Änderung. */
  update(yaw: number, pois: readonly CompassPoi[], sector: CompassSector | null = null): void {
    if (this.el.hidden) return;
    // Prüfzahl statt Text: Blick auf 0,1°, Peilungen auf 0,3°, Entfernungen in Anzeige-Schritten
    let key = Math.round(yaw * 600) * 31 + pois.length + (sector ? sector.name.length * 911 : 0);
    for (let i = 0; i < pois.length; i++) { const p = pois[i]; key = (Math.imul(key, 33) ^ (Math.round(p.bearing * 200) * 8191 + Math.round(p.dist / (p.dist < 100 ? 1 : 10)) * 131 + p.kind.charCodeAt(0) * 7 + p.kind.charCodeAt(1))) | 0; }
    if (key === this.last) return;
    this.last = key;
    const g = this.ctx, W = this.W, dpr = this.k;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const x = (rel: number) => W / 2 + (rel / HALF) * (W / 2);
    g.fillStyle = this.bg!; g.fillRect(0, 3, W, Y_BASE - 3);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    // der Sektor-Name links hat Vorrang: Beschriftungen, die ihn berühren würden, entfallen (die Striche bleiben)
    let sectorEnd = 0;
    if (sector) { g.font = "600 10.5px 'Barlow Semi Condensed', sans-serif"; sectorEnd = 22 + g.measureText(sector.name.toUpperCase()).width + 8; }
    // Skala: Striche alle 5°, längere alle 15°, Beschriftung alle 45° (Kompasswinkel im Uhrzeigersinn von Norden: r = deg + yaw)
    for (let deg = 0; deg < 360; deg += 5) {
      const r = wrapAngle((deg * Math.PI) / 180 + yaw);
      if (Math.abs(r) > HALF) continue;
      const px = (Math.round(x(r) * dpr) + 0.5) / dpr, k = Math.abs(r) / HALF, alpha = 1 - k * k;
      const card = deg % 90 === 0, mid = deg % 45 === 0, major = deg % 15 === 0, top = card ? 20.5 : mid ? 22 : major ? 23.6 : 25.4;
      g.strokeStyle = `rgba(10,7,4,${0.55 * alpha})`; g.lineWidth = 3; // dunkler Saum: der Strich hebt sich auch vom hellen Himmel ab
      g.beginPath(); g.moveTo(px, top); g.lineTo(px, Y_BASE); g.stroke();
      g.strokeStyle = card ? `rgba(241,213,144,${0.95 * alpha})` : `rgba(239,226,196,${(mid ? 0.75 : major ? 0.48 : 0.25) * alpha})`;
      g.lineWidth = card ? 1.5 : 1;
      g.beginPath(); g.moveTo(px, top); g.lineTo(px, Y_BASE); g.stroke();
      if (mid && px - (card ? 9 : 11) > sectorEnd) {
        const t = LABEL[deg];
        g.font = card ? `400 17px ${FELL}` : `400 12.5px ${FELL}`;
        g.lineWidth = 3; g.strokeStyle = `rgba(10,7,4,${0.7 * alpha})`; g.strokeText(t, px, card ? 10.5 : 13);
        g.fillStyle = deg === 0 ? `rgba(247,221,152,${alpha})` : card ? `rgba(239,226,196,${alpha})` : `rgba(201,181,144,${alpha})`;
        g.fillText(t, px, card ? 10.5 : 13);
      }
    }
    // Messingkante mit gezogener Unterkante
    g.fillStyle = this.edge!; g.fillRect(0, Y_BASE, W, 1.2);
    g.globalAlpha = 0.6; g.fillStyle = '#0a0704'; g.fillRect(W * 0.12, Y_BASE + 1.2, W * 0.76, 0.9); g.globalAlpha = 1;

    // ---------- Zeichen und Entfernungen ----------
    const L = this.layout, n = L.build(yaw, pois, W, this.measure, 0, this.measureName);
    for (let i = n - 1; i >= 0; i--) {
      const s = L.slots[i], p = s.poi!, far = p.kind === 'enemy' ? Math.max(0.5, 1 - p.dist / 320) : 1, rim = 1 - Math.pow(Math.min(1, Math.abs(s.x - W / 2) / (W / 2)), 6) * 0.45;
      g.globalAlpha = s.clamped ? 0.72 : far * rim;
      drawPoi(g, s.x, Y_MARK, p.kind, p.kind === 'enemy' ? 0.7 : p.kind === 'isle' ? 0.8 : 0.86, p.color, dpr);
      // zusammengelegte Zeichen: kleine Zahl am Rand
      if (s.more > 0 && !s.clamped) {
        g.fillStyle = 'rgba(16,11,7,0.94)'; g.beginPath(); g.arc(s.x + 9.5, Y_MARK - 7.5, 5.4, 0, 6.2832); g.fill();
        g.lineWidth = 0.8; g.strokeStyle = '#c9a052'; g.stroke();
        g.font = "700 8.5px 'Barlow Semi Condensed', sans-serif"; g.fillStyle = '#f1e0b8'; g.fillText(s.more > 8 ? '9' : String(s.more + 1), s.x + 9.5, Y_MARK - 7.2);
      }
      // haftet am Rand: kleiner Pfeil in die Richtung, in die man sich drehen muss
      if (s.clamped) { const d = s.x < W / 2 ? -1 : 1; g.fillStyle = '#f1d590'; g.beginPath(); g.moveTo(s.x + d * 15.5, Y_MARK); g.lineTo(s.x + d * 11.5, Y_MARK - 3.6); g.lineTo(s.x + d * 11.5, Y_MARK + 3.6); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    }
    g.font = NUM; g.lineWidth = 3; g.strokeStyle = 'rgba(10,7,4,0.85)';
    for (let i = 0; i < n; i++) {
      const s = L.slots[i], p = s.poi!, named = i === L.focus;
      if (!s.text && !named) continue;
      const t = named ? `${p.name} · ${fmtDist(p.dist)}` : fmtDist(p.dist), tx = named ? s.x : s.tx;
      g.fillStyle = p.kind === 'waypoint' ? '#a9dcf5' : p.kind === 'target' || named ? '#f7dd98' : '#efe2c4';
      g.strokeText(t, tx, Y_TEXT); g.fillText(t, tx, Y_TEXT);
    }

    // Mittenmarke (Blickrichtung): spitzer Messingkeil auf der Kante
    g.beginPath(); g.moveTo(W / 2 - 5.2, 0); g.lineTo(W / 2 + 5.2, 0); g.lineTo(W / 2, 6.4); g.closePath(); g.fillStyle = 'rgba(10,7,4,0.9)'; g.fill();
    g.beginPath(); g.moveTo(W / 2 - 3.4, 0); g.lineTo(W / 2 + 3.4, 0); g.lineTo(W / 2, 4.4); g.closePath(); g.fillStyle = '#f1d590'; g.fill();
    g.beginPath(); g.moveTo(W / 2, Y_BASE - 5); g.lineTo(W / 2 + 4.4, Y_BASE + 0.6); g.lineTo(W / 2, Y_BASE + 4.6); g.lineTo(W / 2 - 4.4, Y_BASE + 0.6); g.closePath();
    g.fillStyle = 'rgba(16,11,7,0.95)'; g.fill(); g.strokeStyle = '#f1d590'; g.lineWidth = 1.2; g.stroke();

    // Sektor: Fahne und Name der Macht, in deren Kuchenstück man segelt
    if (sector) {
      g.textAlign = 'left';
      g.font = "600 10.5px 'Barlow Semi Condensed', sans-serif";
      g.lineWidth = 3; g.strokeStyle = 'rgba(10,7,4,0.8)';
      g.fillStyle = sector.color; g.fillRect(14, 6, 3, 12);
      const t = sector.name.toUpperCase();
      g.strokeText(t, 22, 12.4); g.fillStyle = 'rgba(239,226,196,0.92)'; g.fillText(t, 22, 12.4);
    }
    g.textBaseline = 'alphabetic';
  }
}
