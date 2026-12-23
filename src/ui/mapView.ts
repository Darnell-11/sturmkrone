// Grundregeln der Karte: Maß der Welt auf dem Blatt, Klick oder Ziehen, überlappungsfreie Beschriftung und Bündelung. Rein (ohne DOM, ohne three.js) und
// ohne neue Objekte je Aufruf. Kamera, Klemmung und Umrechnung beider Karten stehen in `map/planView.ts`.
import { WORLD_RADIUS } from '../data/world';

/** Ansicht: Mittelpunkt (Weltkoordinaten) und Bildpunkte je Meter */
export interface MapView { cx: number; cz: number; scale: number }

/** Höchster Zoom der Seekarte relativ zur Gesamtansicht (1× = die ganze Welt); darüber hinaus öffnet sich die Ortskarte */
export const MAP_ZOOM_MAX = 7;
/** Ab diesem Zoom erscheinen die kleineren Inselnamen und die Markt-Abzeichen */
export const LABEL_ZOOM = 1.15;
/** Bis zu dieser Strecke (Pixel) vom Berührungspunkt zählt eine Geste als Klick (Inselwahl), darüber als Verschieben */
export const CLICK_SLOP = 5;
/**
 * Außenabstand der Gesamtansicht: bei 1,00× bleiben auf der kürzeren Seite je 5,5 % frei (die Weltscheibe füllt 89 %, der Rest gehört Wogenkranz und
 * Gradleiste). Seit 6.0 liegt die Kopfleiste über dem Blatt statt darauf, darum füllt die Scheibe mehr als in 4.5D (7,5 %).
 */
export const MAP_MARGIN = 0.055;
/** Halbe Kantenlänge der Karte (Meter): die Welt samt Rand */
export const MAP_EXTENT = WORLD_RADIUS / (1 - 2 * MAP_MARGIN);

// ---------- Klick oder Ziehen ----------

export interface DragState { sx: number; sy: number; lx: number; ly: number; panning: boolean; active: boolean }
export const newDrag = (): DragState => ({ sx: 0, sy: 0, lx: 0, ly: 0, panning: false, active: false });

export function dragStart(d: DragState, x: number, y: number): void {
  d.sx = x; d.sy = y; d.lx = x; d.ly = y; d.panning = false; d.active = true;
}

/**
 * Zeiger bewegt: liegt er noch innerhalb von `CLICK_SLOP` Pixeln um den Berührungspunkt, bleibt es ein Klick (Karte rührt sich nicht). Sobald er die Schwelle
 * überschreitet, wird verschoben – ab dann bis zum Loslassen, auch wenn der Zeiger zurückkehrt. Die Verschiebung dieses Schritts steht in `out`.
 */
export function dragMove(d: DragState, x: number, y: number, out: { dx: number; dy: number }): boolean {
  out.dx = 0; out.dy = 0;
  if (!d.active) return false;
  if (!d.panning) {
    if (Math.hypot(x - d.sx, y - d.sy) <= CLICK_SLOP) return false;
    d.panning = true;
    // der Weg bis zur Schwelle geht nicht verloren: es wird vom Berührungspunkt an geschoben
    d.lx = d.sx; d.ly = d.sy;
  }
  out.dx = x - d.lx; out.dy = y - d.ly;
  d.lx = x; d.ly = y;
  return true;
}

/** Loslassen: war es ein Klick (nie verschoben)? */
export function dragEnd(d: DragState): boolean {
  const click = d.active && !d.panning;
  d.active = false; d.panning = false;
  return click;
}

// ---------- Beschriftung ohne Überlappung ----------

/** Wahrscheinlichkeit der Beschriftung: Rang 3 (Städte, Festungen, Hauptquartier) immer, Rang 2 (Häfen, Bosse, Leuchttürme) und 1 erst ab `LABEL_ZOOM` */
export type LabelRank = 1 | 2 | 3;

/** Werden Namen dieses Ranges bei diesem Zoom gezeigt? Kleinere Inselnamen und Markt-Abzeichen erst ab 1,15× */
export const labelShown = (rank: LabelRank, zoom: number): boolean => rank >= 3 || zoom >= LABEL_ZOOM;

/** Mitte einer Schrift der Breite `w` ganz ins Blatt der Breite `W` geschoben; NaN, wenn sie dafür zu weit von ihrem Ort rutschen müsste (dann entfällt sie, statt am Rand abgeschnitten zu stehen) */
export function slideIn(x: number, w: number, W: number): number {
  const lo = w / 2 + 6, hi = W - w / 2 - 6;
  if (lo > hi) return NaN;
  const nx = x < lo ? lo : x > hi ? hi : x;
  return Math.abs(nx - x) <= w * 0.42 ? nx : NaN;
}

/** Rechteckspeicher für bereits gesetzte Beschriftungen eines Bildes (feste Größe, kein Wachstum) */
export class LabelPlacer {
  private readonly r: Float32Array;
  /** 1 = nur freigehaltene Fläche (`reserve`), keine gesetzte Beschriftung */
  private readonly kept: Uint8Array;
  n = 0;
  constructor(readonly cap = 256) { this.r = new Float32Array(cap * 4); this.kept = new Uint8Array(cap); }
  clear(): void { this.n = 0; }
  /** Rechteck setzen, wenn es kein gesetztes berührt (`pad` Pixel Luft); false = überlappt oder Speicher voll */
  tryPlace(x0: number, y0: number, x1: number, y1: number, pad = 2): boolean {
    if (this.n >= this.cap) return false;
    const r = this.r;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      if (x0 < r[o + 2] + pad && x1 > r[o] - pad && y0 < r[o + 3] + pad && y1 > r[o + 1] - pad) return false;
    }
    const o = this.n * 4;
    r[o] = x0; r[o + 1] = y0; r[o + 2] = x1; r[o + 3] = y1;
    this.kept[this.n++] = 0;
    return true;
  }
  /** Platz belegen, auch wenn das Rechteck schon Gesetztes berührt (Bogenschriften bestehen aus sich überlappenden Kästen) */
  reserve(x0: number, y0: number, x1: number, y1: number): void {
    if (this.n >= this.cap) return;
    const r = this.r, o = this.n * 4;
    this.kept[this.n++] = 1;
    r[o] = x0; r[o + 1] = y0; r[o + 2] = x1; r[o + 3] = y1;
  }
  /** Ist das Rechteck frei (ohne es zu setzen)? */
  free(x0: number, y0: number, x1: number, y1: number, pad = 2): boolean {
    const r = this.r;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      if (x0 < r[o + 2] + pad && x1 > r[o] - pad && y0 < r[o + 3] + pad && y1 > r[o + 1] - pad) return false;
    }
    return true;
  }
  /** Ist das i-te Rechteck nur eine freigehaltene Fläche? */
  reserved(i: number): boolean { return this.kept[i] === 1; }
  /** Rechteck für Tests: i-tes gesetztes (x0, y0, x1, y1) */
  at(i: number, out: number[]): number[] { const o = i * 4; out[0] = this.r[o]; out[1] = this.r[o + 1]; out[2] = this.r[o + 2]; out[3] = this.r[o + 3]; return out; }
}

// ---------- Kampf-Symbole bündeln (4.5B) ----------

/** Unter diesem Zoom zeigt die Weltkarte Belagerungen und Schlachten als gebündelte Kampf-Symbole, darüber mit vollem Text */
export const WAR_LABEL_ZOOM = 1.25;
/** Mindestabstand (Pixel) zweier Kampf-Symbole */
export const WAR_CLUSTER_PX = 46;

/**
 * Bündelt Punkte auf dem Bildschirm, damit ihre Symbole sich nie überdecken: gierig dem nächsten Bündel zuordnen (Zentrum = Mittel der Mitglieder),
 * danach Bündel verschmelzen, deren Zentren sich näher als `radius` kommen. Feste Felder (kein Wachstum, keine Objekte je Bild).
 */
export class MarkClusters {
  readonly cx: Float32Array;
  readonly cy: Float32Array;
  readonly count: Int32Array;
  /** Bündel je Eingabepunkt */
  readonly of: Int32Array;
  n = 0;
  constructor(readonly cap = 64) {
    this.cx = new Float32Array(cap); this.cy = new Float32Array(cap); this.count = new Int32Array(cap); this.of = new Int32Array(cap);
  }

  /** `n` Punkte (`xs`, `ys`) bündeln; liefert die Zahl der Bündel. Wichtige Punkte zuerst übergeben (sie setzen die ersten Zentren). */
  build(xs: ArrayLike<number>, ys: ArrayLike<number>, n: number, radius: number): number {
    const m = Math.min(n, this.cap), r2 = radius * radius;
    this.n = 0;
    for (let i = 0; i < m; i++) {
      let best = -1, bd = r2;
      for (let k = 0; k < this.n; k++) { const dx = this.cx[k] - xs[i], dy = this.cy[k] - ys[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
      if (best < 0) { best = this.n++; this.cx[best] = xs[i]; this.cy[best] = ys[i]; this.count[best] = 1; }
      else { const c = ++this.count[best]; this.cx[best] += (xs[i] - this.cx[best]) / c; this.cy[best] += (ys[i] - this.cy[best]) / c; }
      this.of[i] = best;
    }
    // verschmelzen, bis alle Zentren weit genug auseinander liegen (wenige Bündel: einfache Schleife)
    for (let guard = 0; guard < this.cap; guard++) {
      let a = -1, b = -1;
      for (let i = 0; i < this.n && a < 0; i++) for (let j = i + 1; j < this.n; j++) { const dx = this.cx[i] - this.cx[j], dy = this.cy[i] - this.cy[j]; if (dx * dx + dy * dy < r2) { a = i; b = j; break; } }
      if (a < 0) break;
      const ca = this.count[a], cb = this.count[b], c = ca + cb;
      this.cx[a] = (this.cx[a] * ca + this.cx[b] * cb) / c; this.cy[a] = (this.cy[a] * ca + this.cy[b] * cb) / c; this.count[a] = c;
      const last = --this.n;
      for (let i = 0; i < m; i++) { if (this.of[i] === b) this.of[i] = a; else if (this.of[i] === last) this.of[i] = b; }
      if (b !== last) { this.cx[b] = this.cx[last]; this.cy[b] = this.cy[last]; this.count[b] = this.count[last]; }
    }
    return this.n;
  }
}

/** Breite eines Textes, einmal gemessen und gemerkt (kein Messobjekt und kein neuer Text je Bild): Schrift → Text → Breite */
export class TextWidths {
  private readonly m = new Map<string, Map<string, number>>();
  /** `ctx.font` muss schon auf `font` stehen; gemessen wird nur beim ersten Mal */
  get(ctx: { measureText(t: string): { width: number } }, font: string, text: string): number {
    let by = this.m.get(font);
    if (!by) { by = new Map(); this.m.set(font, by); }
    let w = by.get(text);
    if (w === undefined) { w = ctx.measureText(text).width; by.set(text, w); }
    return w;
  }
}
