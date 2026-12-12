import { drawPoi, type PoiKind } from './minimap';
import { fmtDist } from '../core/format';
import { wrapAngle } from '../core/mathUtil';

/** Ein Punkt für die Kompassleiste: Richtung als Winkel wie in der Welt (atan2(dx, dz)) und Entfernung in Metern */
export interface CompassPoi { bearing: number; dist: number; kind: PoiKind; name?: string; /** Farbe der Macht (Grenzfestung, Endgame-Festung) */ color?: string }
/** Sektor, in dem man gerade segelt: Name und Farbe der Macht (Anzeige links oben in der Leiste) */
export interface CompassSector { name: string; color: string }

const W = 560;
const H = 48;
/** Sichtfeld der Leiste: ± so viele Radiant um die Blickrichtung */
const HALF = (100 * Math.PI) / 180;

/**
 * Kompassleiste am oberen Bildschirmrand (4.9.7b: filmische Horizont-Leiste): Himmelsrichtungen, Gradskala und Orientierungspunkte
 * (rote Punkte = Feinde, Totenkopf = Boss, ! = Auftragsperson, ? = Abgabe, Stern = Ziel).
 * Osten liegt in dieser Welt bei −x: schaut man nach Norden (+z), liegt rechts Osten.
 */
export class Compass {
  readonly el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private last = '';

  constructor(parent: HTMLElement) {
    this.el = document.createElement('canvas');
    this.el.className = 'compass';
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.el.width = W * dpr;
    this.el.height = H * dpr;
    this.el.style.setProperty('--cw', `${W}px`);
    this.el.hidden = true;
    parent.appendChild(this.el);
    this.ctx = this.el.getContext('2d')!;
    this.ctx.scale(dpr, dpr);
  }

  setVisible(v: boolean) { this.el.hidden = !v; }

  /** yaw: Blickrichtung der Kamera (Welt, wie cameraYaw). Zeichnet nur bei Änderung. */
  update(yaw: number, pois: CompassPoi[], sector: CompassSector | null = null) {
    if (this.el.hidden) return;
    const key = yaw.toFixed(3) + (sector?.name ?? '') + pois.map((p) => `${p.kind}${p.bearing.toFixed(2)}${Math.round(p.dist / 5)}`).join() + (pois.some((p) => p.kind === 'alarm' || p.kind === 'battle') ? Math.floor(performance.now() / 160) : '');
    if (key === this.last) return;
    this.last = key;
    const g = this.ctx;
    g.clearRect(0, 0, W, H);
    // Winkel relativ zur Blickrichtung, rechts positiv
    const x = (rel: number) => W / 2 + (rel / HALF) * (W / 2);
    // 4.9.7b: filmische Horizont-Leiste (Obsidian & Altgold) – kein Kasten, nur ein Hauch Dunkel hinter der Skala, alles läuft zu den Seiten weich aus
    const bg = g.createLinearGradient(0, 0, W, 0);
    bg.addColorStop(0, 'rgba(5,7,10,0)'); bg.addColorStop(0.2, 'rgba(5,7,10,0.5)'); bg.addColorStop(0.8, 'rgba(5,7,10,0.5)'); bg.addColorStop(1, 'rgba(5,7,10,0)');
    g.fillStyle = bg;
    g.fillRect(0, 4, W, 25);
    const edge = g.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0, 'rgba(194,155,87,0)'); edge.addColorStop(0.22, 'rgba(194,155,87,0.6)'); edge.addColorStop(0.78, 'rgba(194,155,87,0.6)'); edge.addColorStop(1, 'rgba(194,155,87,0)');
    g.fillStyle = edge;
    g.fillRect(0, 28, W, 1);
    g.globalAlpha = 0.5; g.fillStyle = '#05070a'; g.fillRect(0, 29, W, 1); g.globalAlpha = 1; // feine dunkle Kante darunter: die Linie wirkt geprägt
    // Skala: Striche alle 5°, längere alle 15°, Beschriftung alle 45° (Kompasswinkel = −Weltwinkel); Himmelsrichtungen mit Rautenkopf, Zwischenrichtungen mit Punkt
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // der Sektor-Name links (unten gezeichnet) hat Vorrang: Beschriftungen, die ihn berühren würden, entfallen (die Striche bleiben)
    let sectorEnd = 0;
    if (sector) { g.font = "600 10px 'Barlow Semi Condensed', sans-serif"; sectorEnd = 22 + g.measureText(sector.name.toUpperCase()).width + 8; }
    for (let deg = 0; deg < 360; deg += 5) {
      // Kompasswinkel deg (im Uhrzeigersinn von Norden) entspricht Weltwinkel −deg; rechts positiv: r = deg + yaw
      const r = wrapAngle((deg * Math.PI) / 180 + yaw);
      if (Math.abs(r) > HALF) continue;
      const px = Math.round(x(r)) + 0.5;
      const k = Math.abs(r) / HALF;
      const alpha = 1 - k * k;
      const card = deg % 90 === 0;
      const mid = deg % 45 === 0;
      const major = deg % 15 === 0;
      const top = card ? 21 : mid ? 22.5 : major ? 24 : 25.6;
      g.strokeStyle = `rgba(5,7,10,${0.5 * alpha})`; g.lineWidth = 3; // dunkler Saum: der Strich hebt sich auch vom hellen Himmel ab
      g.beginPath(); g.moveTo(px, top); g.lineTo(px, 28); g.stroke();
      g.strokeStyle = card ? `rgba(226,196,138,${0.95 * alpha})` : `rgba(234,227,210,${(mid ? 0.72 : major ? 0.44 : 0.22) * alpha})`;
      g.lineWidth = card ? 1.4 : 1;
      g.beginPath(); g.moveTo(px, top); g.lineTo(px, 28); g.stroke();
      if (card) {
        g.fillStyle = `rgba(226,196,138,${alpha})`;
        g.beginPath(); g.moveTo(px, top - 3.6); g.lineTo(px + 2.6, top - 0.6); g.lineTo(px, top + 2.4); g.lineTo(px - 2.6, top - 0.6); g.closePath(); g.fill();
      } else if (mid) {
        g.fillStyle = `rgba(234,227,210,${0.8 * alpha})`;
        g.beginPath(); g.arc(px, top - 0.2, 1.3, 0, 6.2832); g.fill();
      }
      if (mid && px - (card ? 9 : 11) > sectorEnd) {
        const label = deg === 0 ? 'N' : deg === 90 ? 'O' : deg === 180 ? 'S' : deg === 270 ? 'W' : deg === 45 ? 'NO' : deg === 135 ? 'SO' : deg === 225 ? 'SW' : 'NW';
        g.font = card ? "400 15px 'IM Fell English SC', Georgia, serif" : "400 11px 'IM Fell English SC', Georgia, serif";
        g.fillStyle = deg === 0 ? `rgba(226,196,138,${alpha})` : card ? `rgba(234,227,210,${alpha})` : `rgba(163,169,177,${alpha})`;
        const ly = card ? 9.5 : 14.5;
        g.lineWidth = 2.6; g.strokeStyle = `rgba(5,7,10,${0.55 * alpha})`; g.strokeText(label, px, ly);
        g.fillText(label, px, ly);
      }
    }
    // Mittenmarke (Blickrichtung): umrandete Raute auf der Grundlinie mit hellem Kern und feiner Spitze darüber
    g.fillStyle = '#e2c48a';
    g.beginPath(); g.moveTo(W / 2 - 3, 0); g.lineTo(W / 2 + 3, 0); g.lineTo(W / 2, 3.8); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(W / 2, 22.5); g.lineTo(W / 2 + 4.6, 28.5); g.lineTo(W / 2, 34.5); g.lineTo(W / 2 - 4.6, 28.5); g.closePath();
    g.fillStyle = 'rgba(8,10,14,0.92)'; g.fill();
    g.strokeStyle = '#e2c48a'; g.lineWidth = 1.1; g.stroke();
    g.fillStyle = '#f2e3bb';
    g.beginPath(); g.moveTo(W / 2, 25.9); g.lineTo(W / 2 + 1.9, 28.5); g.lineTo(W / 2, 31.1); g.lineTo(W / 2 - 1.9, 28.5); g.closePath(); g.fill();
    // Orientierungspunkte; weit entfernte Feinde blenden aus, außerhalb des Sichtfelds klemmt Ziel/Boss/Auftrag am Rand
    for (const p of pois) {
      const rel = wrapAngle(yaw - p.bearing);
      const inside = Math.abs(rel) <= HALF;
      if (!inside && p.kind !== 'target' && p.kind !== 'boss' && p.kind !== 'quest' && p.kind !== 'turnin' && p.kind !== 'citadel' && p.kind !== 'alarm' && p.kind !== 'battle') continue;
      const px = inside ? x(rel) : (rel > 0 ? W - 14 : 14);
      const fade = p.kind === 'enemy' ? Math.max(0.35, 1 - p.dist / 260) : 1;
      g.globalAlpha = inside ? fade : 0.55;
      drawPoi(g, px, 37, p.kind, p.kind === 'enemy' ? 0.8 : p.kind === 'fort' ? 0.85 : p.kind === 'battle' ? 0.95 : 1, p.color);
      g.globalAlpha = 1;
      // liegt eine Seeschlacht an derselben Stelle (an der Grenze, nahe der Festung), gehört ihr die Beschriftung
      if ((p.kind === 'fort' || p.kind === 'citadel') && pois.some((o) => o.kind === 'battle' && Math.abs(wrapAngle(yaw - o.bearing) - rel) < 0.12)) continue;
      if (inside && (p.kind === 'target' || p.kind === 'boss' || p.kind === 'quest' || p.kind === 'turnin' || p.kind === 'fort' || p.kind === 'citadel' || p.kind === 'alarm' || p.kind === 'battle') && p.dist > 25) {
        g.font = "600 9px 'Barlow Semi Condensed', sans-serif"; g.fillStyle = '#eae3d2'; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 2.5;
        const t = fmtDist(p.dist);
        g.strokeText(t, px, 46); g.fillText(t, px, 46);
      }
    }
    // Sektor: Fahne und Name der Macht, in deren Kuchenstück man segelt
    if (sector) {
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = "600 10px 'Barlow Semi Condensed', sans-serif";
      g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.75)';
      g.fillStyle = sector.color; g.fillRect(14, 6, 3, 12);
      g.strokeText(sector.name.toUpperCase(), 22, 12); g.fillStyle = 'rgba(234,227,210,0.85)'; g.fillText(sector.name.toUpperCase(), 22, 12);
    }
    g.textBaseline = 'alphabetic';
  }
}
