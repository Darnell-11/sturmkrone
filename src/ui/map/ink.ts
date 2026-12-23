// 6.0 – Werkzeugkiste des Kartenzeichners: Feder, Schraffur, Papier, Kurvenschrift. Läuft im Hauptfaden und im Worker (kein DOM-Zugriff außer
// `makeCanvas`), alles deterministisch aus einem Startwert (dieselbe Karte sieht bei jedem Öffnen gleich aus). Koordinaten: Bildpunkte der Zeichenfläche.
export type G2 = CanvasRenderingContext2D;
export type Surface = HTMLCanvasElement | OffscreenCanvas;

/** Zeichenfläche: im Worker und in neueren Browsern `OffscreenCanvas`, sonst ein loses Canvas-Element */
export function makeCanvas(w: number, h: number): Surface {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(W, H);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  return c;
}
/** Zeichenkontext einer Karten-Leinwand; `cpu` rechnet ohne Grafikkarte (der Worker stört so nie das Spielbild) */
export const ctx2d = (c: Surface, cpu = false): G2 => (c as HTMLCanvasElement).getContext('2d', cpu ? { willReadFrequently: true } : undefined) as G2;

// ---------- Zufall und Rauschen ----------

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashText(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const h1 = (i: number, s: number): number => { let t = Math.imul(i ^ (s * 374761393), 668265263); t = Math.imul(t ^ (t >>> 13), 1274126177); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
/** weiches 1D-Rauschen −1 … 1 */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (h1(i, seed) * (1 - u) + h1(i + 1, seed) * u) * 2 - 1;
}
/** weiches 2D-Rauschen 0 … 1 */
export function noise2(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = h1(i + j * 7919, seed), b = h1(i + 1 + j * 7919, seed), c = h1(i + (j + 1) * 7919, seed), d = h1(i + 1 + (j + 1) * 7919, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// ---------- Papier ----------

/** Kachelbares Büttenpapier (Körnung als Deckkraft: Schwarz dunkelt, Weiß hellt auf), einmal je Faden */
export const PAPER_N = 512;
let paper: { dark: Surface; light: Surface } | null = null;
export const paperReady = (): { dark: Surface; light: Surface } | null => paper;
export function* paperSteps(): Generator<void, { dark: Surface; light: Surface }> {
  if (paper) return paper;
  const N = PAPER_N;
  const dark = makeCanvas(N, N), light = makeCanvas(N, N);
  const gd = ctx2d(dark, true), gl = ctx2d(light, true);
  const D = gd.createImageData(N, N), L = gl.createImageData(N, N);
  // kachelbar: Rauschen mit Periode je Oktave
  const oct = [[8, 0.17], [23, 0.2], [70, 0.29], [180, 0.34]] as const;
  const tile = (x: number, y: number, p: number, s: number): number => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const i0 = i % p, i1 = (i + 1) % p, j0 = (j % p) * 7919, j1 = ((j + 1) % p) * 7919;
    const a = h1(i0 + j0, s), b = h1(i1 + j0, s), c = h1(i0 + j1, s), d = h1(i1 + j1, s);
    return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
  };
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let n = 0;
      for (let k = 0; k < 4; k++) n += tile((x / N) * oct[k][0], (y / N) * oct[k][0], oct[k][0], 11 + k * 7) * oct[k][1];
      n = (n - 0.5) * 2.6;
      const o = (y * N + x) * 4;
      if (n > 0) { L.data[o] = L.data[o + 1] = L.data[o + 2] = 255; L.data[o + 3] = Math.min(255, n * 150); } else { D.data[o] = 52; D.data[o + 1] = 32; D.data[o + 2] = 12; D.data[o + 3] = Math.min(255, -n * 170); }
    }
    if (y % 24 === 23) yield;
  }
  gd.putImageData(D, 0, 0); gl.putImageData(L, 0, 0);
  yield;
  // Papierfasern: kurze, kaum sichtbare Bögen
  const r = rng(77);
  for (const [g, col] of [[gd, 'rgba(44,26,8,0.2)'], [gl, 'rgba(255,255,255,0.2)']] as const) {
    g.strokeStyle = col; g.lineWidth = 0.6;
    for (let k = 0; k < 130; k++) {
      const x = r() * N, y = r() * N, a = r() * 6.283, l = 6 + r() * 20, b = (r() - 0.5) * 10;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 - Math.sin(a) * b, y + Math.sin(a) * l * 0.5 + Math.cos(a) * b, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }
  paper = { dark, light };
  return paper;
}
/** Körnung über eine Fläche legen, in der Karte verankert (`ox`, `oy` = Lage des Kachel-Ursprungs, `k` = Maßstab) */
export function paperOver(g: G2, x: number, y: number, w: number, h: number, dark: number, light: number, ox = 0, oy = 0, k = 1): void {
  if (!paper) return;
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  const s = PAPER_N * k, x0 = x - (((x - ox) % s) + s) % s, y0 = y - (((y - oy) % s) + s) % s;
  for (const [c, a] of [[paper.dark, dark], [paper.light, light]] as const) {
    if (a <= 0) continue;
    g.globalAlpha = a;
    for (let py = y0; py < y + h; py += s) for (let px = x0; px < x + w; px += s) g.drawImage(c as CanvasImageSource, px, py, s + 0.5, s + 0.5);
  }
  g.restore();
}

// ---------- Feder ----------

/** Vieleck oder Linienzug als flache Liste x, y, … */
export type Flat = Float32Array | Float64Array | readonly number[];

export function tracePath(g: G2, p: Flat, closed: boolean): void {
  g.beginPath();
  addPath(g, p, closed);
}
export function addPath(g: G2, p: Flat, closed: boolean): void {
  for (let i = 0; i + 1 < p.length; i += 2) { if (i === 0) g.moveTo(p[i], p[i + 1]); else g.lineTo(p[i], p[i + 1]); }
  if (closed) g.closePath();
}
/** Fläche mit Vorzeichen (> 0: im Bild im Uhrzeigersinn) */
export function areaOf(p: Flat): number {
  let a = 0;
  const n = p.length / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  return a / 2;
}

export interface PenOpts {
  /** Startwert des Wackelns */ seed?: number;
  /** seitliches Wackeln in Bildpunkten (die Lage bleibt auf unter einen Bildpunkt genau) */ wob?: number;
  /** Schattenseite: Süd-Ost-Kanten so viel dicker (Licht von Nord-West, wie im Kupferstich) */ shade?: number;
  /** offene Striche an den Enden zuspitzen (0 … 1) */ taper?: number;
  /** Wellenlänge des Wackelns in Bildpunkten */ len?: number;
}
const bufL: number[] = [], bufR: number[] = [];
/**
 * Federstrich mit lebendiger Breite: der Strich ist ein gefülltes Band, dessen Breite leicht schwankt und (bei geschlossenen Umrissen) auf der
 * Schattenseite anschwillt – so wirkt jede Küste gestochen statt geplottet. Füllt mit der aktuellen `fillStyle`.
 */
export function pen(g: G2, p: Flat, closed: boolean, w: number, o: PenOpts = {}): void {
  const n = p.length >> 1;
  if (n < 2) return;
  const seed = o.seed ?? 1, wob = o.wob ?? 0.4, shade = o.shade ?? 0, taper = o.taper ?? 0, L = 1 / (o.len ?? 14);
  const out = closed ? (areaOf(p) > 0 ? 1 : -1) : 1;
  bufL.length = 0; bufR.length = 0;
  let total = 0;
  if (taper > 0) for (let i = 1; i < n; i++) total += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
  let s = 0;
  const m = closed ? n + 1 : n;
  for (let q = 0; q < m; q++) {
    const i = q % n;
    const a = closed ? (i + n - 1) % n : Math.max(0, i - 1), b = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
    let dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    // Außennormale (im Uhrzeigersinn: rechts der Laufrichtung liegt innen)
    const nx = dy * out, ny = -dx * out;
    if (q > 0) { const k = (q - 1) % n; s += Math.hypot(p[i * 2] - p[k * 2], p[i * 2 + 1] - p[k * 2 + 1]); }
    // geschlossene Striche: das Rauschen am Ende wieder auf den Anfang führen
    const ph = closed && q === n ? 0 : s;
    let half = (w / 2) * (0.86 + 0.34 * noise1(ph * L * 1.7 + 31, seed));
    if (shade) half *= 1 + shade * Math.max(-0.55, (nx * 0.64 + ny * 0.77));
    if (taper > 0 && total > 0) { const t = Math.min(s, total - s) / (total * 0.5 * taper + 1e-6); half *= Math.min(1, 0.12 + 0.88 * Math.sqrt(Math.max(0, Math.min(1, t)))); }
    const off = wob * noise1(ph * L, seed + 5);
    const cx = p[i * 2] + nx * off, cy = p[i * 2 + 1] + ny * off;
    bufL.push(cx + nx * half, cy + ny * half); bufR.push(cx - nx * half, cy - ny * half);
  }
  g.beginPath();
  g.moveTo(bufL[0], bufL[1]);
  for (let i = 2; i < bufL.length; i += 2) g.lineTo(bufL[i], bufL[i + 1]);
  for (let i = bufR.length - 2; i >= 0; i -= 2) g.lineTo(bufR[i], bufR[i + 1]);
  g.closePath();
  g.fill();
}
const two = [0, 0, 0, 0];
/** Gerader Federstrich */
export function stroke2(g: G2, x0: number, y0: number, x1: number, y1: number, w: number, seed = 1, taper = 0.5): void {
  two[0] = x0; two[1] = y0; two[2] = x1; two[3] = y1;
  pen(g, two, false, w, { seed, wob: 0, taper });
}

/** Umriss um `d` Bildpunkte nach außen versetzt (Ecken geglättet), für Wasserlinien rund um die Küste */
export function offsetPoly(p: Flat, d: number, smooth = 1): Float32Array {
  const n = p.length >> 1, out = new Float32Array(n * 2), sgn = areaOf(p) > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = (i + n - smooth) % n, b = (i + smooth) % n;
    const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1], l = Math.hypot(dx, dy) || 1;
    out[i * 2] = p[i * 2] + (dy / l) * d * sgn; out[i * 2 + 1] = p[i * 2 + 1] - (dx / l) * d * sgn;
  }
  return out;
}
/** Umriss glätten (gleitendes Mittel), damit weit versetzte Wasserlinien ruhig laufen */
export function relax(p: Float32Array, rounds: number): Float32Array {
  const n = p.length >> 1;
  let a: Float32Array = p, b: Float32Array = new Float32Array(p.length);
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n; i++) { const u = ((i + n - 1) % n) * 2, v = ((i + 1) % n) * 2; b[i * 2] = a[i * 2] * 0.5 + (a[u] + a[v]) * 0.25; b[i * 2 + 1] = a[i * 2 + 1] * 0.5 + (a[u + 1] + a[v + 1]) * 0.25; }
    const t = a; a = b; b = t === p ? new Float32Array(p.length) : t;
  }
  return a;
}

/**
 * Küstenschraffur alter Seekarten: kurze waagerechte Striche, die von der Küste ins Meer laufen. `gap` = Zeilenabstand, `len` = Länge in Bildpunkten.
 * Zeichnet als EIN Pfad mit der aktuellen `strokeStyle`.
 */
export function coastHatch(g: G2, p: Flat, gap: number, len: number, seed: number, width = 0.7): void {
  const n = p.length >> 1;
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { const y = p[i * 2 + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const xs: number[] = [];
  g.lineWidth = width; g.lineCap = 'round';
  g.beginPath();
  for (let y = Math.ceil(y0 / gap) * gap, row = 0; y < y1; y += gap, row++) {
    xs.length = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ya = p[i * 2 + 1], yb = p[j * 2 + 1];
      if ((ya <= y) !== (yb <= y)) xs.push(p[i * 2] + ((y - ya) / (yb - ya)) * (p[j * 2] - p[i * 2]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k < xs.length; k++) {
      const dir = k % 2 === 0 ? -1 : 1;
      let l = len * (0.62 + 0.5 * (noise1(row * 0.9 + k * 17, seed) + 1) * 0.5) * (row % 2 ? 0.72 : 1);
      // in engen Buchten nie bis zur Gegenküste
      const other = dir < 0 ? (k > 0 ? xs[k] - xs[k - 1] : Infinity) : (k + 1 < xs.length ? xs[k + 1] - xs[k] : Infinity);
      l = Math.min(l, other * 0.42);
      if (l < 0.8) continue;
      g.moveTo(xs[k] + dir * 0.6, y); g.lineTo(xs[k] + dir * (0.6 + l), y + noise1(row + k, seed + 3) * 0.35);
    }
  }
  g.stroke();
}

/** Schraffur in einem Vieleck (Schattenfläche): parallele Striche im Winkel `ang`, am Rand sauber beschnitten */
export function hatchIn(g: G2, trace: () => void, x: number, y: number, w: number, h: number, gap: number, ang: number, width: number): void {
  g.save();
  trace(); g.clip();
  const cx = x + w / 2, cy = y + h / 2, R = Math.hypot(w, h) / 2 + gap, c = Math.cos(ang), s = Math.sin(ang);
  g.lineWidth = width; g.beginPath();
  for (let t = -R; t <= R; t += gap) { g.moveTo(cx - s * t - c * R, cy + c * t - s * R); g.lineTo(cx - s * t + c * R, cy + c * t + s * R); }
  g.stroke();
  g.restore();
}

/** Kleine gestochene Welle (drei Bögen mit Schaumhaken) */
export function waveTick(g: G2, x: number, y: number, k: number): void {
  g.moveTo(x - 7 * k, y); g.quadraticCurveTo(x - 4.6 * k, y - 3 * k, x - 2.2 * k, y);
  g.quadraticCurveTo(x, y - 3.2 * k, x + 2.4 * k, y);
  g.quadraticCurveTo(x + 4.6 * k, y - 2.8 * k, x + 7 * k, y - 0.4 * k);
}

// ---------- Schrift ----------

export const FELL = '"IM Fell English SC", Georgia, serif';
export const TEXT = '"Alegreya Sans", "Segoe UI", sans-serif';

/** Gesperrte Schrift: Breite einer Zeile mit Zusatzabstand `sp` */
export function spacedWidth(g: G2, t: string, sp: number): number {
  let w = 0;
  for (const c of t) w += g.measureText(c).width + sp;
  return w - sp;
}
export function spacedText(g: G2, t: string, x: number, y: number, sp: number, strokeIt = false): void {
  let px = x - spacedWidth(g, t, sp) / 2;
  const al = g.textAlign; g.textAlign = 'left';
  for (const c of t) { if (strokeIt) g.strokeText(c, px, y); g.fillText(c, px, y); px += g.measureText(c).width + sp; }
  g.textAlign = al;
}
/**
 * Schrift auf einem Kreisbogen, wie Meeresnamen alter Karten: Mitte des Bogens (cx, cy), Radius `r`, Mittelwinkel `mid` (Bildschirmwinkel, 0 = rechts,
 * im Uhrzeigersinn). In der unteren Hälfte läuft die Schrift gegen den Bogen, damit sie nie auf dem Kopf steht. Liefert den halben Öffnungswinkel.
 */
export function arcText(g: G2, t: string, cx: number, cy: number, r: number, mid: number, sp: number, draw = true, strokeIt = false): number {
  const total = spacedWidth(g, t, sp), half = total / 2 / r;
  if (!draw) return half;
  const m = Math.atan2(Math.sin(mid), Math.cos(mid)), low = m > 0;
  const al = g.textAlign, bl = g.textBaseline;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let s = -total / 2;
  for (const c of t) {
    const w = g.measureText(c).width, a = m + (low ? -1 : 1) * ((s + w / 2) / r);
    g.save();
    g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.rotate(a + (low ? -Math.PI / 2 : Math.PI / 2));
    if (strokeIt) g.strokeText(c, 0, 0);
    g.fillText(c, 0, 0);
    g.restore();
    s += w + sp;
  }
  g.textAlign = al; g.textBaseline = bl;
  return half;
}

/** Schrittweite der Uferlinien einer Spalte (`PlanRift.bank`), Meter */
export const BANK_STEP = 2;
/** Halbe Breite einer Spalte bei Bogenlänge `m`; Seite +1 = links der Laufrichtung */
export function bankAt(f: { w: number; bank?: number[] }, m: number, side: 1 | -1): number {
  const b = f.bank; if (!b) return f.w / 2;
  const u = Math.max(0, Math.min((b.length >> 1) - 1, m / BANK_STEP)), i = Math.min((b.length >> 1) - 2, Math.floor(u)), o = side > 0 ? 1 : 0;
  return b[i * 2 + o] + (b[i * 2 + 2 + o] - b[i * 2 + o]) * (u - i);
}
