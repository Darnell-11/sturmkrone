// 6.0 – Zeichner der Seekarte: die ganze Welt als dunkle Portolankarte. Kartiertes Meer ist mit Wasserfarbe getuscht, Unkartiertes bleibt rohes
// Pergament mit Bleistift-Umrissen; je mehr man entdeckt, desto weiter malt sich die Karte zu. Rein (keine Welt, kein DOM), in Häppchen: läuft im
// Worker oder bildweise im Hauptfaden. Lebendiges (Schiffe, Schlachten, Namen, Wetter) zeichnet `chartLive.ts` darüber.
import { DISCOVERY } from '../../world/mapDiscovery';
import { PLAYABLE_RADIUS, WORLD_RADIUS } from '../../data/world';
import { MAP_EXTENT } from '../mapView';
import { FELL, G2, coastHatch, ctx2d, hashText, makeCanvas, noise2, offsetPoly, paperOver, paperSteps, pen, relax, rng, tracePath, waveTick } from './ink';
import { OrnInk, cartouche, compassRose, galleon, gradFrame, kraken, scaleBar, serpent, whale, windHead } from './ornaments';
import type { ArtView } from './planArt';

export type IsleTone = 'gruen' | 'sand' | 'vulkan' | 'nord' | 'kreide' | 'jade';
/** Eine Insel der Seekarte: reine Zahlen, wandert unverändert in den Worker */
export interface ChartIsle {
  id: string; x: number; z: number; r: number;
  /** voll kartiert; sonst nur Bleistift-Umriss */ known: boolean;
  tone: IsleTone;
  /** Küste relativ zur Mitte (Meter), x, z, … */ coast: Float32Array;
  /** Hügel relativ: x, z, r, Höhe, … */ hills: number[];
  /** Spalten relativ: Art, Breite, Punkte */ rifts: { kind: 'kanal' | 'sund' | 'kluft' | 'lava'; w: number; pts: number[] }[];
  /** Brücken relativ: x, z, Richtung quer (dx, dz), halbe Länge */ cross: number[];
  /** Stege in Weltmetern: ax, az, bx, bz, … */ piers: number[];
  mega?: boolean; kaiser?: boolean; skerry?: boolean;
  /** Bildzeichen auf der Insel */ mark?: 'stadt' | 'hafen' | 'dorf' | 'feste' | 'zitadelle' | 'turm' | 'ruine' | 'lager' | null;
}
export interface ChartSea { id: string; name: string; x: number; z: number; r: number; /** Lavur (RGB 0 … 255) */ tint: [number, number, number] }
export interface ChartData {
  isles: ChartIsle[];
  /** Karten aus Häfen und Leuchttürmen */ zones: { x: number; z: number; r: number }[];
  own: { x: number; z: number };
  seas: ChartSea[];
  powers: { name: string; color: string; from: number; to: number }[];
  rings: { ring: number; name: string; from: number; to: number }[];
  /** Ebene „Mächte und Ringe“ */ sectors: boolean;
  /** Ebene „Meeresnamen“ */ seaNames: boolean;
  horizon: boolean;
}
/** Blatt der Seekarte: halbe Größe in Metern, Maßstab der Gesamtansicht, `u` = Bildpunkte je Zeichenpunkt (Auflösung × Bildschirmgröße), `px` = Auflösung */
export interface ChartSheet { sx: number; sz: number; base: number; u: number; px: number }
export const chartSheetOf = (w: number, h: number, dpr: number): ChartSheet => {
  const base = Math.min(w, h) / 2 / MAP_EXTENT;
  return { sx: w / 2 / base, sz: h / 2 / base, base, u: dpr * Math.max(0.66, Math.min(1.5, Math.min(w / 1.5, h) / dpr / 1000)), px: dpr };
};

const TAU = Math.PI * 2;
export const SLATE_INK: OrnInk = { ink: '#cdb888', fine: 'rgba(205,184,136,0.55)', body: '#2a2a24', shade: '#6f5a35', gold: '#c9a052', accent: '#b8503a' };
const LAND: Record<IsleTone, { hi: string; lo: string; hill: string }> = {
  gruen: { hi: '#b9b184', lo: '#8b8a5e', hill: '#6d6b45' },
  sand: { hi: '#d0b784', lo: '#a88a58', hill: '#7f6238' },
  vulkan: { hi: '#9c8878', lo: '#6c5a50', hill: '#46382f' },
  nord: { hi: '#a9b39c', lo: '#7b8872', hill: '#55635a' },
  kreide: { hi: '#ddd8b8', lo: '#a5ad7c', hill: '#7d8462' },
  jade: { hi: '#a4b58c', lo: '#728c68', hill: '#4e6a4a' },
};
const RIFT = { kanal: '#3c6a74', sund: '#345a66', kluft: '#2e525c', lava: '#d8642c' } as const;

/** Inseln in der Gesamtansicht leicht vergrößert (Mitte bleibt exakt), damit Umrisse lesbar sind; beim Heranzoomen maßstäblich */
export function isleGrow(i: { r: number; skerry?: boolean }, s: number, u: number): number {
  const px = i.r * s, want = (i.skerry ? 2.6 : 6.2) * u;
  return px >= want ? 1 : Math.min(1.75, want / Math.max(0.01, px));
}

// ---------- Bogenschrift: Ringe, Mächte, Meere ----------
// Diese Namen stehen NICHT auf den gemalten Blättern: ihre Größe wächst langsamer als die Karte, auf Blättern verschiedener Vergrößerung lägen sie
// also an verschiedenen Stellen und würden an jeder Blattkante zerschnitten. `MapScreen` schreibt sie nach den Blättern für die Ansicht des Bildes.

export interface ChartArc { text: string; cx: number; cy: number; r: number; mid: number; size: number; sp: number; color: string; alpha: number; kind: 'ring' | 'macht' | 'meer'; half: number; /** Stärke des dunklen Saums (0 … 1) */ halo: number }

/** Buchstaben eines Namens mit ihren Breiten je Schriftgröße 1: einmal groß gemessen, damit beim Zoomen kein Buchstabe zittert und nichts je Bild gemessen wird */
interface Letters { ch: string[]; w: Float32Array; sum: number }
const METER = 64, letterSets = new Map<string, Letters>();
function letters(g: G2, text: string, italic: boolean): Letters {
  const key = italic ? `/${text}` : text, had = letterSets.get(key);
  if (had) return had;
  g.font = arcFont(METER, italic);
  const ch = Array.from(text), w = Float32Array.from(ch, (c) => g.measureText(c).width / METER), L = { ch, w, sum: w.reduce((a, b) => a + b, 0) };
  letterSets.set(key, L);
  return L;
}
const arcFont = (size: number, italic: boolean): string => `${italic ? 'italic ' : ''}400 ${size}px ${FELL}`;
/** Breite einer Zeile dieser Größe mit Zusatzabstand `sp` zwischen den Buchstaben */
const lineWidth = (g: G2, text: string, size: number, sp: number, italic = false): number => { const L = letters(g, text, italic); return L.sum * size + sp * (L.ch.length - 1); };
const ringRoman = ['', 'I', 'II', 'III', 'IV', 'V'];
/** So viel Bogen (halber Winkel) darf ein Ringname höchstens füllen; auf kleinen Blättern steht sonst nur die Ziffer */
const RING_HALF = 0.62, RING_SMALL = 0.36;
const ringHalf = (sheet: ChartSheet): number => (sheet.base * PLAYABLE_RADIUS < 210 * sheet.px ? RING_SMALL : RING_HALF);

/** Bogen eines Meeresnamens beim Maßstab `s`: Mitte (Winkel auf dem Blatt), Radius (m), halber Winkel, Schriftgröße (Bildpunkte) */
interface SeaArc { mid: number; r: number; half: number; size: number }
/** Platz eines Meeresnamens: [Winkel auf dem Blatt, Bogenradius als Anteil der Region] – der Bogen über oder unter der Mitte (notfalls seitlich gedreht), der die
 *  wenigsten Inseln und keinen Großinsel-Namen kreuzt. Einmal je Blattgröße in der Gesamtansicht gesucht und dann behalten. */
const seaSpots = new Map<string, readonly [number, number]>(), SEA_TURN = [0, 0.3, -0.3, 0.6, -0.6];
function seaSpot(d: ChartData, q: ChartSea, u: number, base: number): readonly [number, number] {
  const key = `${q.name}|${d.isles.length}|${base.toFixed(5)}|${u.toFixed(3)}`, had = seaSpots.get(key);
  if (had) return had;
  // liegt eine Großinsel in der Mitte, steht der Name lieber unter ihr (ihr eigener Name steht darüber)
  const big = d.isles.filter((i) => i.mega || i.kaiser), mega = big.some((i) => Math.hypot(i.x - q.x, i.z - q.z) < q.r * 0.6), want = mega ? 0.8 : 0.62;
  let best: readonly [number, number] = [mega ? Math.PI / 2 : -Math.PI / 2, want], bestN = Infinity;
  for (const low of [mega, !mega]) for (const turn of SEA_TURN) for (const f of [0.62, 0.7, 0.54, 0.78, 0.86, 0.46, 0.95, 1.05]) {
    const mid = (low ? Math.PI / 2 : -Math.PI / 2) + turn, a = seaArcAt(q, u, base, 1, mid, f), at = (k: number, v: 0 | 1) => (v ? q.z - Math.sin(mid + k * a.half) * a.r : q.x - Math.cos(mid + k * a.half) * a.r);
    let n = Math.abs(f - want) * 0.9 + (low === mega ? 0 : 0.25) + Math.abs(turn) * 0.8;
    for (const i of d.isles) {
      const dx = q.x - i.x, dz = q.z - i.z, r = Math.hypot(dx, dz), off = Math.atan2(dz, dx) - mid;
      if (Math.abs(r - a.r) < (a.size * 0.55) / base + i.r * 0.9 && Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < a.half + i.r / a.r) n += i.skerry ? 0.3 : 1;
    }
    // rund um die Heimatstadt drängen sich Schiff, Aufträge und Banner: dort bliebe vom Namen nur die Hälfte lesbar
    for (const i of d.isles) if (i.mark === 'stadt' && !i.mega) for (let k = -1; k <= 1; k += 0.125) if (Math.hypot(at(k, 0) - i.x, at(k, 1) - i.z) * base < a.size * 0.6 + 27 * u) { n += 3; break; }
    // die waagrechten Namen der Großinseln: unter der Insel stehen sie am häufigsten, darüber stört oft ihr Banner
    for (const i of big) for (const v of [1, -1]) {
      const y = i.z + v * (i.r * 1.25 + (13 * u) / base);
      for (let k = -1; k <= 1; k += 0.25) if (Math.abs(at(k, 1) - y) * base < a.size * 0.5 + 9 * u && Math.abs(at(k, 0) - i.x) * base < 80 * u) { n += v > 0 ? 1.1 : 2.4; break; }
    }
    if (n < bestN - 1e-9) { bestN = n; best = [mid, f]; }
  }
  if (seaSpots.size > 90) seaSpots.clear();
  seaSpots.set(key, best);
  return best;
}
function seaArcAt(q: ChartSea, u: number, s: number, z: number, mid: number, f: number): SeaArc {
  const size = Math.max(11.5 * u, Math.min(26 * u, q.r * s * 0.13)) * (z > 1 ? Math.pow(z, 0.12) : 1), r = Math.max(q.r * f, (size * 3) / s);
  return { mid, r, half: Math.min(1.4, (q.name.length * size * 0.36) / (r * s)), size };
}
function seaArc(d: ChartData, q: ChartSea, sheet: ChartSheet, s: number): SeaArc { const [mid, f] = seaSpot(d, q, sheet.u, sheet.base); return seaArcAt(q, sheet.u, s, s / sheet.base, mid, f); }
/** Platz eines Ringnamens: Drehung aus dem Süden dorthin, wo sein Bogen möglichst keine Insel und keinen Meeresnamen kreuzt; wie bei den Machtnamen einmal
 *  je Blattgröße in der Gesamtansicht gesucht und dann behalten */
const ringSpots = new Map<string, number>();
function ringSpot(g: G2, d: ChartData, sheet: ChartSheet, r: { ring: number; to: number; name: string }): number {
  const u = sheet.u, s = sheet.base, key = `${r.ring}|${s.toFixed(5)}|${u.toFixed(3)}|${d.isles.length}|${d.seas.length}`, had = ringSpots.get(key);
  if (had !== undefined) return had;
  const size = Math.max(11.5 * u, 9.2 * sheet.px), R = r.to * s - size * 0.95, full = lineWidth(g, `${ringRoman[r.ring]} · ${r.name}`, size, size * 0.09) / 2 / R;
  const half = full > ringHalf(sheet) ? lineWidth(g, ringRoman[r.ring], size, 0) / 2 / R : full, off = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
  let best = 0, bestN = Infinity;
  for (let q = 0; q < 37; q++) {
    const turn = (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.05, mid = Math.PI / 2 + turn;
    let n = Math.abs(turn) * 1.1;
    // `rad` = Weite des Zeichens samt Banner, Burg und Totenkopf; `w` = wie sehr es stört
    const hit = (x: number, z: number, rad: number, w: number) => { if (Math.abs(Math.hypot(x, z) * s - R) < size * 0.6 + rad && off(Math.atan2(-z, -x) - mid) < half + rad / R) n += w; };
    for (const i of d.isles) {
      const seat = i.mark === 'zitadelle', big = i.mega || i.kaiser;
      hit(i.x, i.z, Math.max(i.r * 1.15 * s, 3 * u) + (seat ? 20 : big ? 12 : i.skerry ? 0 : 5) * u, seat ? 6 : big ? 5 : i.skerry ? 0.4 : 1.4);
      if (big) for (const v of [1, -1]) for (let k = -2; k <= 2; k++) hit(i.x + (k * 34 * u) / s, i.z + v * (i.r * 1.2 + (13 * u) / s), 8 * u, 0.8);
    }
    for (const o of d.seas) if (o.name) {
      const a = seaArc(d, o, sheet, s);
      for (let k = -3; k <= 3; k++) { const t = a.mid + (k / 3) * a.half; hit(o.x - Math.cos(t) * a.r, o.z - Math.sin(t) * a.r, 8 * u, 1); }
    }
    if (n < bestN - 1e-9) { bestN = n; best = turn; }
  }
  if (ringSpots.size > 60) ringSpots.clear();
  ringSpots.set(key, best);
  return best;
}
/** Platz eines Machtnamens: Anteil am Radius, Drehung aus der Mitte des Kuchenstücks, Sperrung. Einmal je Blattgröße in der Gesamtansicht gesucht und
 *  dann behalten – beim Zoomen springt kein Name, und je Bild wird nichts gerechnet. */
const spots = new Map<string, readonly [number, number, number]>();
function powerSpot(g: G2, d: ChartData, sheet: ChartSheet, name: string, a: number): readonly [number, number, number] {
  const u = sheet.u, s = sheet.base, key = `${name}|${s.toFixed(5)}|${u.toFixed(3)}|${d.isles.length}|${d.rings.length}|${d.seaNames ? d.seas.length : 0}`, had = spots.get(key);
  if (had) return had;
  const size = 24 * u, sign = 26 * Math.max(u, 0.8 * sheet.px), rs = Math.max(11.5 * u, 9.2 * sheet.px), isles = d.isles.map((i) => ({ i, id: Math.hypot(i.x, i.z), az: Math.atan2(i.x, i.z), seat: i.mark === 'zitadelle' }));
  const rings = d.rings.map((r) => { const R = r.to * s - rs * 0.95; return { R, turn: ringSpot(g, d, sheet, r), half: Math.min(ringHalf(sheet), lineWidth(g, `${ringRoman[r.ring]} · ${r.name}`, rs, rs * 0.09) / 2 / R) }; });
  // Stützpunkte der Meeresnamen (Bogen über oder unter der Mitte ihrer Region): ein Machtname läuft nicht quer hindurch
  const texts: { w: number; at: { id: number; az: number }[] }[] = [];
  const text = (w: number) => { const q = { w, at: [] as { id: number; az: number }[] }; texts.push(q); return (x: number, z: number) => { q.at.push({ id: Math.hypot(x, z), az: Math.atan2(x, z) }); }; };
  if (d.seaNames) for (const q of d.seas) if (q.name) {
    const o = seaArc(d, q, sheet, s), put = text(2.6);
    for (let k = -3; k <= 3; k++) { const t = o.mid + (k / 3) * o.half; put(q.x - Math.cos(t) * o.r, q.z - Math.sin(t) * o.r); }
  }
  // ebenso die Namen der Großinseln und Zitadellen: sie stehen waagrecht über oder unter ihrer Insel
  for (const i of d.isles) if (i.mega || i.kaiser) for (const v of [1, -1]) { const put = text(v > 0 ? 2.6 : 1.7); for (let k = -3; k <= 3; k++) put(i.x + (k * 25 * u) / s, i.z + v * (i.r * 1.2 + (13 * u) / s)); }
  const turnTo = (x: number) => Math.abs(Math.atan2(Math.sin(x), Math.cos(x)));
  let bestN = Infinity, best: readonly [number, number, number] = [0.8, 0, 0.42];
  for (const k of [0.42, 0.28, 0.16]) {
    const w = lineWidth(g, name, size, size * k) / 2;
    for (let f = 0.56; f < 0.96; f += 0.02) for (let q = 0; q < 11; q++) {
      const da0 = (q % 2 ? 1 : -1) * Math.ceil(q / 2) * 0.045, R = PLAYABLE_RADIUS * f, half = w / (R * s) + 0.02;
      if (half + Math.abs(da0) > 0.58) continue; // bleibt im eigenen Kuchenstück; da0 dreht auf dem Blatt, im Azimut also andersherum
      let n = Math.abs(f - 0.78) * 1.4 + Math.abs(da0) * 2 + (0.42 - k) * 1.8;
      // nicht auf die Ringnamen schreiben und ihnen nicht zu nahe kommen
      for (const o of rings) if (Math.abs(R * s - o.R) < (size + rs) * 0.62 && turnTo(Math.PI - o.turn - a + da0) < half + o.half + 0.05) n += 9;
      for (const o of texts) if (o.at.some((p) => Math.abs(p.id - R) * s < size * 0.6 + 8 * u && turnTo(p.az - a + da0) < half + (14 * u) / (R * s))) n += o.w;
      for (const o of isles) {
        if (n >= bestN) break;
        // Zitadellen tragen Burg- und Raid-Zeichen: dort bleibt mehr Platz frei
        const gap = Math.abs(o.id - R) * s - size * 0.55 - Math.max(o.i.r * 1.2 * s, 3 * u) - (o.seat ? sign : 0);
        if (gap > 0) continue;
        if (turnTo(o.az - a + da0) < half + ((o.seat ? sign * 0.62 : 0) + o.i.r * 1.1 * s) / (R * s)) n += o.seat ? 6 : o.i.mega || o.i.kaiser ? 5 : o.i.skerry ? 0.4 : 1;
      }
      if (n < bestN) { bestN = n; best = [f, da0, k]; }
    }
  }
  if (spots.size > 60) spots.clear();
  spots.set(key, best);
  return best;
}

/** Die Plätze aller Bogennamen vorab suchen, ein Name je Schritt: die Ergebnisse bleiben liegen, das erste Bild der Seekarte muss sie nur noch lesen */
export function* warmArcs(g: G2, d: ChartData, sheet: ChartSheet): Generator<void> {
  for (const q of d.seas) if (q.name) { seaSpot(d, q, sheet.u, sheet.base); yield; }
  if (!d.sectors) return;
  for (const r of d.rings) { ringSpot(g, d, sheet, r); yield; }
  for (const p of d.powers) { powerSpot(g, d, sheet, p.name, ((p.from + p.to) / 2) * Math.PI / 180); yield; }
}

/** Bogenschriften dieser Ansicht, Größen in Bildpunkten; `g` nur zum Messen */
export function chartArcs(g: G2, d: ChartData, v: ArtView, sheet: ChartSheet): ChartArc[] {
  const out: ChartArc[] = [], u = sheet.u, z = v.s / sheet.base, s = v.s, X = v.w / 2 + v.cx * s, Y = v.h / 2 + v.cz * s;
  const grow = Math.pow(z, 0.36), near = Math.max(0, Math.min(1, z - 1.6)), pale = near * near * (3 - 2 * near);
  const add = (a: Omit<ChartArc, 'half'>) => { out.push({ ...a, half: lineWidth(g, a.text, a.size, a.sp, a.kind === 'meer') / 2 / a.r }); };
  if (d.sectors) {
    for (const r of d.rings) {
      const size = Math.max(11.5 * u, 9.2 * sheet.px) * grow, rad = r.to * s - size * 0.95, full = `${ringRoman[r.ring]} · ${r.name}`;
      const text = lineWidth(g, full, size, size * 0.09) / 2 / rad > ringHalf(sheet) ? ringRoman[r.ring] : full;
      add({ text, cx: X, cy: Y, r: rad, mid: Math.PI / 2 + ringSpot(g, d, sheet, r), size, sp: size * 0.09, color: '#d8c08a', alpha: 0.82, kind: 'ring', halo: 1 });
    }
    for (const p of d.powers) {
      const a = ((p.from + p.to) / 2) * Math.PI / 180, size = 24 * u * grow, mid = Math.atan2(-Math.cos(a), -Math.sin(a)), [f, turn, k] = powerSpot(g, d, sheet, p.name, a);
      add({ text: p.name, cx: X, cy: Y, r: PLAYABLE_RADIUS * f * s, mid: mid + turn, size, sp: size * k, color: tint(p.color, 0.42), alpha: 0.86 - 0.52 * pale, kind: 'macht', halo: 1 - pale });
    }
  }
  if (d.horizon) add({ text: 'Unbekannte Äußere Meere · der Horizont steht offen', cx: X, cy: Y, r: WORLD_RADIUS * 1.078 * s, mid: Math.PI / 2, size: 13 * u, sp: 2 * u, color: '#bee2f0', alpha: 0.9, kind: 'meer', halo: 0.6 });
  if (d.seaNames) for (const q of d.seas) {
    if (!q.name) continue;
    // Meeresname im Bogen um die Mitte der Region, kursiv wie auf alten Seekarten
    const { mid, r, size } = seaArc(d, q, sheet, s), px = v.w / 2 - (q.x - v.cx) * s, py = v.h / 2 - (q.z - v.cz) * s;
    add({ text: q.name, cx: px, cy: py, r: r * s, mid, size, sp: size * 0.2, color: '#a9d0cc', alpha: 0.8, kind: 'meer', halo: 1 });
  }
  return out;
}
/** Setzkasten eines Namens: seine Buchstaben einmal gezeichnet, oben ihr dunkler Saum, darunter die Lettern. Beim Zoomen ändert sich Größe und Drehung
 *  jedes Buchstabens in jedem Bild; als Schrift gesetzt müsste der Browser jeden davon jedes Mal neu rastern. */
interface Case { img: OffscreenCanvas | HTMLCanvasElement; size: number; pad: number; x: Float32Array; row: number }
const cases = new Map<string, Case>(), CASES = 72;
function caseOf(text: string, L: Letters, size: number, italic: boolean, color: string): Case | null {
  const key = `${size}${italic ? '/' : '|'}${color}${text}`, had = cases.get(key);
  if (had) { cases.delete(key); cases.set(key, had); return had; }
  const pad = Math.ceil(size * 0.42), row = Math.ceil(size * 1.9), x = new Float32Array(L.ch.length + 1);
  for (let q = 0; q < L.ch.length; q++) x[q + 1] = x[q] + (L.ch[q] === ' ' ? 0 : Math.ceil(L.w[q] * size) + pad * 2);
  const w = Math.max(1, x[L.ch.length]), h = row * 2;
  let img: Case['img'];
  if (typeof OffscreenCanvas !== 'undefined') img = new OffscreenCanvas(w, h);
  else if (typeof document !== 'undefined') { img = document.createElement('canvas'); img.width = w; img.height = h; } else return null;
  const g = img.getContext('2d') as G2 | null;
  if (!g) return null;
  g.font = arcFont(size, italic); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.2); g.strokeStyle = 'rgb(16,14,12)'; g.fillStyle = color;
  for (let q = 0; q < L.ch.length; q++) {
    if (L.ch[q] === ' ') continue;
    const mx = (x[q] + x[q + 1]) / 2;
    g.strokeText(L.ch[q], mx, row / 2); g.fillText(L.ch[q], mx, row * 1.5);
  }
  const c: Case = { img, size, pad, x, row };
  cases.set(key, c);
  if (cases.size > CASES) { const [k, o] = cases.entries().next().value as [string, Case]; o.img.width = o.img.height = 1; cases.delete(k); }
  return c;
}
/** Größenstufe des Setzkastens (Bildpunkte): in Schritten von √2, immer mindestens so groß wie gebraucht */
const caseSize = (px: number): number => Math.round(Math.pow(2, Math.ceil(Math.log2(Math.max(6, px)) * 2 - 0.02) / 2) * 10) / 10;

/** Bogenschriften schreiben, Buchstabe für Buchstabe auf ihrem Kreis (unten läuft die Schrift gegen den Bogen und steht nie auf dem Kopf).
 *  `k` = Bildpunkte der Zeichenfläche je Bildpunkt der Ansicht; was außerhalb liegt, kostet nichts. Liefert die Zahl der gesetzten Buchstaben. */
export function drawArcs(g: G2, arcs: readonly ChartArc[], w: number, h: number, k: number, alpha: number): number {
  let n = 0;
  for (const a of arcs) {
    const it = a.kind === 'meer', L = letters(g, a.text, it), m = Math.atan2(Math.sin(a.mid), Math.cos(a.mid)), dir = m > 0 ? -1 : 1, turn = m > 0 ? -Math.PI / 2 : Math.PI / 2, pad = a.size;
    let c: Case | null = null;
    // erst alle Säume, dann alle Lettern: so schneidet kein Saum den Buchstaben daneben an
    for (let row = a.halo > 0.01 ? 0 : 1; row < 2; row++) {
      let s = -a.half * a.r;
      for (let q = 0; q < L.ch.length; q++) {
        const lw = L.w[q] * a.size, t = m + (dir * (s + lw / 2)) / a.r, x = a.cx + Math.cos(t) * a.r, y = a.cy + Math.sin(t) * a.r;
        s += lw + a.sp;
        if (x < -pad || y < -pad || x > w + pad || y > h + pad || L.ch[q] === ' ') continue;
        c ??= caseOf(a.text, L, caseSize(a.size * k), it, a.color);
        if (!c) return n;
        const f = (a.size * k) / c.size, cw = c.x[q + 1] - c.x[q], co = Math.cos(t + turn) * f, si = Math.sin(t + turn) * f;
        g.setTransform(co, si, -si, co, x * k, y * k);
        g.globalAlpha = alpha * a.alpha * (row ? 1 : a.halo * 0.72);
        g.drawImage(c.img, c.x[q], row * c.row, cw, c.row, -cw / 2, -c.row / 2, cw, c.row);
        n += row;
      }
    }
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  return n;
}
/** Rechtecke unter einer Bogenschrift (für den Platzhalter der Namen): `out` = x0, y0, x1, y1, … */
export function arcBoxes(a: ChartArc, out: number[]): number[] {
  const n = Math.max(1, Math.ceil((a.half * 2 * a.r) / (a.size * 2.2))), m = a.size * 0.62;
  for (let k = 0; k < n; k++) {
    const t0 = a.mid - a.half + (k / n) * a.half * 2, t1 = t0 + (a.half * 2) / n;
    const x0 = a.cx + Math.cos(t0) * a.r, y0 = a.cy + Math.sin(t0) * a.r, x1 = a.cx + Math.cos(t1) * a.r, y1 = a.cy + Math.sin(t1) * a.r;
    out.push(Math.min(x0, x1) - m * 0.5, Math.min(y0, y1) - m, Math.max(x0, x1) + m * 0.5, Math.max(y0, y1) + m);
  }
  return out;
}

/** Freie Wasserstellen für Seeungeheuer: feste Kandidaten, die am weitesten von jeder Insel entfernt liegen (gleich bei jedem Öffnen) */
export function monsterSpots(isles: readonly ChartIsle[]): { x: number; z: number; free: number }[] {
  const r = rng(6021), c: { x: number; z: number; free: number }[] = [];
  for (let k = 0; k < 260; k++) {
    const a = r() * TAU, R = 5200 + Math.sqrt(r()) * 9400, x = Math.sin(a) * R, z = Math.cos(a) * R;
    let free = PLAYABLE_RADIUS - R + 500;
    for (const i of isles) { const q = Math.hypot(i.x - x, i.z - z) - i.r * 1.5; if (q < free) free = q; }
    // nie auf einer Grenzlinie der Mächte (alle 72°, beginnend bei 36°)
    let da = 9; for (let q = 0; q < 5; q++) { const w = Math.abs(Math.atan2(Math.sin(a - (36 + q * 72) * Math.PI / 180), Math.cos(a - (36 + q * 72) * Math.PI / 180))); if (w < da) da = w; }
    free = Math.min(free, Math.sin(Math.min(1.5, da)) * R - 120);
    if (free > 520) c.push({ x, z, free });
  }
  c.sort((a, b) => b.free - a.free);
  const out: typeof c = [];
  for (const p of c) { if (out.length >= 9) break; if (out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 4600)) out.push(p); }
  return out;
}

// ---------- Meer ----------

/** Lavur des kartierten Meeres als kleines Bild (weiche, fransige Ränder; Farbränder wie getrocknete Wasserfarbe) */
function washTile(d: ChartData, v: ArtView, q: number): HTMLCanvasElement | OffscreenCanvas {
  const w = Math.ceil(v.w / q) + 2, h = Math.ceil(v.h / q) + 2, c = makeCanvas(w, h), g = ctx2d(c, true), I = g.createImageData(w, h), D = I.data;
  const f = new Float32Array(w * h).fill(-9e9), m = q / v.s, ox = v.cx + v.w / 2 / v.s, oz = v.cz + v.h / 2 / v.s;
  // Welt je Zelle: x = ox − i·m, z = oz − j·m
  const disc = (x: number, z: number, r: number) => {
    const R = r + 700, i0 = Math.max(0, Math.floor((ox - x - R) / m)), i1 = Math.min(w - 1, Math.ceil((ox - x + R) / m)), j0 = Math.max(0, Math.floor((oz - z - R) / m)), j1 = Math.min(h - 1, Math.ceil((oz - z + R) / m));
    for (let j = j0; j <= j1; j++) { const dz = oz - j * m - z; for (let i = i0; i <= i1; i++) { const dx = ox - i * m - x, e = r - Math.sqrt(dx * dx + dz * dz), o = j * w + i; if (e > f[o]) f[o] = e; } }
  };
  disc(0, 0, DISCOVERY.startRadius);
  for (const z of d.zones) disc(z.x, z.z, z.r);
  for (const i of d.isles) if (i.known) disc(i.x, i.z, i.r * 1.3 + 560);
  disc(d.own.x, d.own.z, 900);
  const full = PLAYABLE_RADIUS * PLAYABLE_RADIUS;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = j * w + i, e0 = f[o];
    if (e0 < -700) continue;
    const x = ox - i * m, z = oz - j * m;
    const n = (noise2(x * 0.0021, z * 0.0021, 41) - 0.5) * 420 + (noise2(x * 0.0085, z * 0.0085, 43) - 0.5) * 170;
    const e = e0 + n;
    if (e <= 0) continue;
    let a = Math.min(1, e / 70), rim = Math.max(0, 1 - Math.abs(e - 90) / 150);
    const R2 = x * x + z * z; if (R2 > full) a *= Math.max(0, 1 - (Math.sqrt(R2) - PLAYABLE_RADIUS) / 260);
    let cr = 34, cg = 60, cb = 70;
    for (const s of d.seas) { const q2 = Math.hypot(s.x - x, s.z - z) / (s.r * 1.12), k = q2 < 1 ? Math.min(1, (1 - q2) * 2.4) * 0.72 : 0; if (k > 0) { cr += (s.tint[0] - cr) * k; cg += (s.tint[1] - cg) * k; cb += (s.tint[2] - cb) * k; } }
    const blot = 0.86 + noise2(x * 0.0011, z * 0.0011, 47) * 0.34 - rim * 0.3;
    const p = o * 4;
    D[p] = cr * blot; D[p + 1] = cg * blot; D[p + 2] = cb * blot; D[p + 3] = 255 * a * 0.94;
  }
  g.putImageData(I, 0, 0);
  return c;
}

/** Rumbenlinien einer Portolankarte: 16 Knotenpunkte auf einem Ring, jeder mit jedem verbunden, dazu die 32 Strahlen der Mittelrose */
function drawRhumbs(g: G2, X: (x: number) => number, Y: (z: number) => number, sheet: ChartSheet, lw: number): void {
  const R = WORLD_RADIUS * 1.02, L = Math.hypot(sheet.sx, sheet.sz);
  const wind = (from: number, step: number, style: string, w: number) => {
    g.beginPath();
    for (let k = from; k < 32; k += step) { const a = (k / 32) * TAU; g.moveTo(X(0), Y(0)); g.lineTo(X(Math.sin(a) * L), Y(Math.cos(a) * L)); }
    g.strokeStyle = style; g.lineWidth = w; g.stroke();
  };
  g.beginPath();
  for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) {
    if (b - a === 8) continue;
    const p = (a / 16) * TAU, q = (b / 16) * TAU, ax = Math.sin(p) * R, az = Math.cos(p) * R, dx = Math.sin(q) * R - ax, dz = Math.cos(q) * R - az;
    // über den Ring hinaus bis an den Blattrand
    g.moveTo(X(ax - dx * 0.4), Y(az - dz * 0.4)); g.lineTo(X(ax + dx * 1.4), Y(az + dz * 1.4));
  }
  g.strokeStyle = 'rgba(214,190,134,0.085)'; g.lineWidth = lw * 0.7; g.stroke();
  wind(0, 4, 'rgba(224,196,132,0.24)', lw); wind(2, 4, 'rgba(122,170,150,0.24)', lw * 0.85); wind(1, 2, 'rgba(188,96,72,0.17)', lw * 0.7);
}

const tint = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.round(c + (k > 0 ? (232 - c) * k : c * k));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
};

/** Kringelwelle der Sturmmauer: läuft im Uhrzeigersinn am Rand entlang */
function curl(g: G2, x: number, y: number, a: number, k: number): void {
  const c = Math.cos(a), s = Math.sin(a), P = (px: number, py: number): [number, number] => [x + (px * c - py * s) * k, y + (px * s + py * c) * k];
  const m = P(-9, 4), a1 = P(-4, 4), a2 = P(-3, -8), e = P(5, -7), b1 = P(10, -6), b2 = P(10, 1), f = P(5, 0.5), c1 = P(2.5, 0.2), c2 = P(2.6, -3.6), h = P(5.2, -3.4);
  g.moveTo(m[0], m[1]); g.bezierCurveTo(a1[0], a1[1], a2[0], a2[1], e[0], e[1]); g.bezierCurveTo(b1[0], b1[1], b2[0], b2[1], f[0], f[1]); g.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], h[0], h[1]);
}

// ---------- Inseln ----------

const isleCoast = (i: ChartIsle, v: ArtView, grow: number): Float32Array => {
  const o = new Float32Array(i.coast.length), x = v.w / 2 - (i.x - v.cx) * v.s, y = v.h / 2 - (i.z - v.cz) * v.s, k = v.s * grow;
  for (let q = 0; q < o.length; q += 2) { o[q] = x - i.coast[q] * k; o[q + 1] = y - i.coast[q + 1] * k; }
  return o;
};

/** kleine Häusergruppe, Türme und Ruinen in Aufriss (wie Städte auf Portolankarten) */
function pictogram(g: G2, kind: NonNullable<ChartIsle['mark']>, x: number, y: number, k: number, u: number): void {
  g.save(); g.translate(x, y); g.scale(k, k);
  g.lineJoin = 'round'; g.lineWidth = Math.max(0.55, 0.9 * u / k); g.strokeStyle = '#23170c';
  const wall = '#dcc89a', roof = '#9c4630', stone = '#a59a84';
  const house = (hx: number, w: number, h: number, r: string) => {
    g.fillStyle = wall; g.fillRect(hx - w / 2, -h, w, h); g.strokeRect(hx - w / 2, -h, w, h);
    g.beginPath(); g.moveTo(hx - w / 2 - 0.8, -h); g.lineTo(hx, -h - w * 0.62); g.lineTo(hx + w / 2 + 0.8, -h); g.closePath(); g.fillStyle = r; g.fill(); g.stroke();
  };
  const tower = (hx: number, w: number, h: number, spire: boolean) => {
    g.fillStyle = stone; g.fillRect(hx - w / 2, -h, w, h); g.strokeRect(hx - w / 2, -h, w, h);
    if (spire) { g.beginPath(); g.moveTo(hx - w / 2 - 0.6, -h); g.lineTo(hx, -h - w * 1.7); g.lineTo(hx + w / 2 + 0.6, -h); g.closePath(); g.fillStyle = roof; g.fill(); g.stroke(); } else { g.beginPath(); for (let q = 0; q < 3; q++) { const bx = hx - w / 2 + (q * w) / 2.5; g.rect(bx - 0.2, -h - 1.6, w / 5, 1.6); } g.fillStyle = stone; g.fill(); g.stroke(); }
  };
  if (kind === 'stadt') { house(-8, 6, 5, roof); tower(-2.6, 4, 11, true); house(3.4, 6.4, 5.6, roof); house(9.6, 5, 4.4, '#8a6a3e'); }
  else if (kind === 'hafen') { house(-5, 6.4, 5, roof); house(2.6, 5.6, 5.8, '#8a6a3e'); g.beginPath(); g.moveTo(8, 0); g.lineTo(8, -10); g.lineTo(3.4, -8); g.moveTo(8, -9.4); g.lineTo(11.6, -7.6); g.stroke(); }
  else if (kind === 'dorf') { house(-3.6, 5.6, 4.4, '#8a6a3e'); house(3.2, 5, 3.8, roof); }
  else if (kind === 'feste') { tower(-6, 4, 8, false); tower(6, 4, 8, false); g.fillStyle = stone; g.fillRect(-4, -5, 8, 5); g.strokeRect(-4, -5, 8, 5); g.beginPath(); g.arc(0, 0, 1.9, Math.PI, 0); g.fillStyle = '#23170c'; g.fill(); }
  else if (kind === 'zitadelle') { tower(-9, 4, 8, false); tower(9, 4, 8, false); tower(-4, 4.4, 12, true); tower(4, 4.4, 12, true); tower(0, 5.4, 16, true); }
  else if (kind === 'turm') { g.beginPath(); g.moveTo(-2.4, 0); g.lineTo(-1.6, -11); g.lineTo(1.6, -11); g.lineTo(2.4, 0); g.closePath(); g.fillStyle = wall; g.fill(); g.stroke(); g.fillStyle = roof; g.fillRect(-2.1, -7.6, 4.2, 2.6); g.beginPath(); g.arc(0, -12.4, 1.7, 0, TAU); g.fillStyle = '#ecc765'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(3.4, -13.4); g.lineTo(8, -15); g.moveTo(3.4, -11.8); g.lineTo(8, -10.8); g.moveTo(-3.4, -13.4); g.lineTo(-8, -15); g.moveTo(-3.4, -11.8); g.lineTo(-8, -10.8); g.stroke(); }
  else if (kind === 'ruine') { g.fillStyle = stone; for (const [hx, h] of [[-5, 7], [-1.4, 4], [2.4, 8.4], [6, 3]] as const) { g.fillRect(hx - 1.1, -h, 2.2, h); g.strokeRect(hx - 1.1, -h, 2.2, h); } g.beginPath(); g.moveTo(-6.4, -7.6); g.lineTo(-0.4, -8.6); g.stroke(); }
  else { for (const hx of [-4.4, 3.4]) { g.beginPath(); g.moveTo(hx - 4, 0); g.lineTo(hx, -7); g.lineTo(hx + 4, 0); g.closePath(); g.fillStyle = '#b79a66'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(hx, -7); g.lineTo(hx - 0.8, 0); g.moveTo(hx, -7); g.lineTo(hx + 1.6, 0); g.stroke(); } }
  g.restore();
}

function drawIsle(g: G2, i: ChartIsle, v: ArtView, sheet: ChartSheet, lw: number): void {
  const u = sheet.u, grow = isleGrow(i, v.s, u), P = isleCoast(i, v, grow), rp = i.r * v.s * grow, seed = hashText(i.id), k = v.s * grow;
  const cx = v.w / 2 - (i.x - v.cx) * v.s, cy = v.h / 2 - (i.z - v.cz) * v.s;
  if (!i.known) {
    // Hörensagen: zwei flüchtige Bleistiftzüge, nichts im Inneren
    g.fillStyle = 'rgba(224,204,160,0.56)'; pen(g, P, true, 0.95 * lw, { seed, wob: Math.min(2.4 * u, rp * 0.14), shade: 0.3, len: 26 * u });
    g.fillStyle = 'rgba(224,204,160,0.3)'; pen(g, P, true, 0.75 * lw, { seed: seed + 9, wob: Math.min(3 * u, rp * 0.2), len: 20 * u });
    if (rp > 15 * u) { g.strokeStyle = 'rgba(214,194,150,0.2)'; coastHatch(g, P, 3.4 * u, 5 * u, seed, 0.6 * lw); }
    for (const f of i.rifts) if (f.kind === 'sund' && rp > 5 * u) { g.beginPath(); for (let q = 0; q < f.pts.length; q += 2) g.lineTo(cx - f.pts[q] * k, cy - f.pts[q + 1] * k); g.strokeStyle = 'rgba(214,194,150,0.3)'; g.lineWidth = 0.8 * lw; g.setLineDash([3 * u, 2.4 * u]); g.stroke(); g.setLineDash([]); }
    return;
  }
  const T = LAND[i.tone], big = rp > 16 * u;
  // Flachwasser: helle Lavur, Wasserlinien, waagerechte Küstenschraffur
  const sm = relax(Float32Array.from(P), big ? 3 : 1);
  tracePath(g, sm, true); g.lineJoin = 'round';
  g.strokeStyle = 'rgba(134,184,176,0.13)'; g.lineWidth = Math.min(26 * u, Math.max(7 * u, rp * 0.7)); g.stroke(); g.lineWidth *= 0.5; g.stroke();
  if (rp > 4 * u) { g.strokeStyle = 'rgba(214,214,186,0.5)'; coastHatch(g, P, Math.max(1.8 * u, Math.min(3.1 * u, rp * 0.16)), Math.min(8.5 * u, rp * 0.42), seed, 0.55 * lw); }
  if (big) for (const [q, a] of [[5, 0.3], [9.5, 0.2], [15, 0.12]] as const) { const o = offsetPoly(sm, q * u, 3); tracePath(g, o, true); g.strokeStyle = `rgba(200,216,200,${a})`; g.lineWidth = 0.55 * lw; g.stroke(); }
  // Land: Schatten, Farbe, heller Strandsaum
  g.save(); g.translate(0.9 * lw, 1.4 * lw); tracePath(g, P, true); g.fillStyle = 'rgba(8,10,10,0.5)'; g.fill(); g.restore();
  tracePath(g, P, true);
  const lg = g.createLinearGradient(cx - rp * 0.7, cy - rp * 0.8, cx + rp * 0.7, cy + rp * 0.8); lg.addColorStop(0, T.hi); lg.addColorStop(1, T.lo);
  g.fillStyle = lg; g.fill();
  if (rp > 6 * u) {
    g.save(); tracePath(g, P, true); g.clip();
    g.strokeStyle = 'rgba(232,212,164,0.62)'; g.lineWidth = Math.min(9 * u, rp * 0.22); tracePath(g, P, true); g.stroke();
    // Spalten und Kanäle, darüber Brücken
    for (const f of i.rifts) {
      const w = Math.max(1.6 * u, f.w * k);
      g.beginPath(); for (let q = 0; q < f.pts.length; q += 2) g.lineTo(cx - f.pts[q] * k, cy - f.pts[q + 1] * k);
      g.lineCap = 'round'; g.strokeStyle = 'rgba(28,18,8,0.75)'; g.lineWidth = w + 1.5 * lw; g.stroke(); g.strokeStyle = RIFT[f.kind]; g.lineWidth = w; g.stroke();
      if (f.kind === 'lava') { g.strokeStyle = '#f3b45a'; g.lineWidth = w * 0.34; g.stroke(); }
    }
    g.restore();
    if (rp > 14 * u) { g.lineCap = 'butt'; for (let q = 0; q + 4 < i.cross.length; q += 5) { const bx = cx - i.cross[q] * k, by = cy - i.cross[q + 1] * k, h = Math.max(3 * u, i.cross[q + 4] * k), dx = i.cross[q + 2], dy = i.cross[q + 3]; g.strokeStyle = '#23170c'; g.lineWidth = Math.max(2.6 * u, 6 * k); g.beginPath(); g.moveTo(bx + dx * h, by + dy * h); g.lineTo(bx - dx * h, by - dy * h); g.stroke(); g.strokeStyle = '#d8b878'; g.lineWidth = Math.max(1.5 * u, 4 * k); g.stroke(); } }
  }
  // Berge als Maulwurfshügel mit Schattenschraffur, von Nord nach Süd
  if (rp > 9 * u) {
    const H: number[][] = []; for (let q = 0; q + 3 < i.hills.length; q += 4) H.push([cx - i.hills[q] * k, cy - i.hills[q + 1] * k, i.hills[q + 2] * k, i.hills[q + 3]]);
    H.sort((a, b) => a[1] - b[1]);
    const tall = Math.max(6, ...H.map((q) => q[3]));
    for (const [hx, hy, hr, hh] of H) {
      if (hr < 1.8 * u) continue;
      const w = Math.min(hr * 0.72, rp * 0.34), h = w * (0.7 + 0.75 * Math.min(1, hh / tall)), y = hy + h * 0.35;
      const body = () => { g.beginPath(); g.moveTo(hx - w, y); g.bezierCurveTo(hx - w * 0.6, y - h * 0.35, hx - w * 0.45, y - h, hx - w * 0.04, y - h); g.bezierCurveTo(hx + w * 0.3, y - h * 0.98, hx + w * 0.5, y - h * 0.4, hx + w, y); };
      body(); g.closePath(); g.fillStyle = T.hi; g.fill();
      g.save(); body(); g.closePath(); g.clip(); g.beginPath(); g.moveTo(hx - w * 0.04, y - h); g.quadraticCurveTo(hx + w * 0.12, y - h * 0.5, hx - w * 0.06, y); g.lineTo(hx + w, y); g.lineTo(hx + w * 0.5, y - h); g.closePath(); g.fillStyle = T.hill; g.globalAlpha = 0.62; g.fill(); g.globalAlpha = 1; g.restore();
      g.lineCap = 'round'; g.strokeStyle = '#23170c'; g.lineWidth = 0.85 * lw; body(); g.stroke();
      if (w > 5 * u) { g.lineWidth = 0.5 * lw; g.beginPath(); const n = Math.max(3, Math.round(w / (2.2 * u))); for (let q = 1; q < n; q++) { const t = q / n; g.moveTo(hx + w * 0.06 + w * 0.62 * t, y - h * (0.92 - 0.72 * t)); g.lineTo(hx + w * 0.02 + w * 0.76 * t, y - h * 0.06); } g.stroke(); }
      if (i.tone === 'vulkan' && hh >= tall * 0.95 && w > 4 * u) { g.fillStyle = '#d8642c'; g.beginPath(); g.ellipse(hx - w * 0.02, y - h, w * 0.2, w * 0.09, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(226,214,186,0.6)'; g.lineWidth = 0.8 * lw; g.beginPath(); g.moveTo(hx, y - h * 1.12); g.bezierCurveTo(hx - w * 0.5, y - h * 1.4, hx + w * 0.4, y - h * 1.6, hx - w * 0.1, y - h * 1.95); g.stroke(); }
    }
  }
  // Bewuchs: einzelne Baumkronen zwischen den Bergen
  if (rp > 19 * u && i.tone !== 'vulkan') {
    const tr = rng(seed + 77), n = Math.min(26, Math.round(rp / (2.3 * u))), a = Math.max(1.5 * u, Math.min(3.4 * u, rp * 0.045));
    const pts: [number, number][] = [];
    for (let q = 0; q < n * 3 && pts.length < n; q++) {
      const t = Math.floor(tr() * (P.length / 2)) * 2, f = 0.3 + tr() * 0.48, tx = cx + (P[t] - cx) * f, ty = cy + (P[t + 1] - cy) * f;
      if (i.mark && Math.abs(tx - cx) < 16 * a * 0.6 && ty > cy - rp * 0.32 && ty < cy + rp * 0.32) continue;
      let hit = false; for (let m = 0; m + 3 < i.hills.length; m += 4) if (Math.hypot(cx - i.hills[m] * k - tx, cy - i.hills[m + 1] * k - ty) < i.hills[m + 2] * k * 0.62) { hit = true; break; }
      for (const f2 of i.rifts) for (let m = 0; m + 3 < f2.pts.length && !hit; m += 2) { const ax = cx - f2.pts[m] * k, ay = cy - f2.pts[m + 1] * k, bx = cx - f2.pts[m + 2] * k, by = cy - f2.pts[m + 3] * k, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, w = Math.max(0, Math.min(1, ((tx - ax) * (bx - ax) + (ty - ay) * (by - ay)) / l2)); if (Math.hypot(ax + (bx - ax) * w - tx, ay + (by - ay) * w - ty) < f2.w * k * 0.6 + a) hit = true; }
      if (!hit) pts.push([tx, ty]);
    }
    pts.sort((q, w) => q[1] - w[1]);
    g.lineWidth = 0.55 * lw; g.strokeStyle = '#23170c';
    for (const [tx, ty] of pts) { g.fillStyle = 'rgba(20,16,8,0.35)'; g.beginPath(); g.ellipse(tx + a * 0.4, ty + a * 0.75, a, a * 0.42, 0, 0, TAU); g.fill(); g.fillStyle = i.tone === 'nord' ? '#5f7a64' : i.tone === 'sand' ? '#8f9150' : '#72814a'; g.beginPath(); g.arc(tx, ty, a, 0, TAU); g.fill(); g.stroke(); }
  }
  // Küste: Tusche mit Schattenseite, außen ein feiner Lichtsaum
  g.fillStyle = '#1b120a'; pen(g, P, true, (big ? 1.5 : 1.15) * lw, { seed, wob: 0.25 * u, shade: 0.75 });
  if (i.mega || i.kaiser) { const o = offsetPoly(sm, (big ? 4 : 2.6) * u, 2); g.fillStyle = i.kaiser ? 'rgba(206,176,240,0.85)' : 'rgba(226,190,112,0.85)'; pen(g, o, true, 0.95 * lw, { seed: seed + 3, wob: 0.2 * u }); }
  // Stege
  if (rp > 10 * u) { g.lineCap = 'butt'; for (let q = 0; q + 3 < i.piers.length; q += 4) { const ax = v.w / 2 - (i.piers[q] - v.cx) * v.s, ay = v.h / 2 - (i.piers[q + 1] - v.cz) * v.s, bx = v.w / 2 - (i.piers[q + 2] - v.cx) * v.s, by = v.h / 2 - (i.piers[q + 3] - v.cz) * v.s; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.strokeStyle = '#1b120a'; g.lineWidth = Math.max(2.4 * u, 7 * v.s); g.stroke(); g.strokeStyle = '#c99c5c'; g.lineWidth = Math.max(1.2 * u, 5 * v.s); g.stroke(); } }
  if (i.mark && rp > 17 * u) pictogram(g, i.mark, cx, cy + rp * 0.24, Math.min(2.6 * u, rp / 24), u);
}

// ---------- Blatt ----------

/** Seekarte zeichnen (Ausschnitt `v` auf dem Blatt `sheet`) */
export function* paintChart(g: G2, d: ChartData, v: ArtView, sheet: ChartSheet): Generator<void, void> {
  yield* paperSteps();
  const u = sheet.u, z = v.s / sheet.base, lw = u * Math.max(0.8, Math.min(1.7, 0.95 * Math.pow(z, 0.3))), W = v.w, H = v.h;
  const X = (x: number) => W / 2 - (x - v.cx) * v.s, Y = (q: number) => H / 2 - (q - v.cz) * v.s, X0 = X(0), Y0 = Y(0), s = v.s;
  const x0 = X(sheet.sx), y0 = Y(sheet.sz), x1 = X(-sheet.sx), y1 = Y(-sheet.sz), SW = x1 - x0, SH = y1 - y0;
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  // ---- Rohes Pergament, nachgedunkelt ----
  g.fillStyle = '#322a20'; g.fillRect(0, 0, W, H);
  const lg = g.createRadialGradient(X0 - SW * 0.04, Y0 - SH * 0.08, 0, X0, Y0, Math.hypot(SW, SH) * 0.54);
  lg.addColorStop(0, 'rgba(112,94,66,0.55)'); lg.addColorStop(0.5, 'rgba(74,62,46,0.4)'); lg.addColorStop(0.8, 'rgba(30,24,19,0.4)'); lg.addColorStop(1, 'rgba(8,7,7,0.86)');
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  yield;
  // ---- Kartiertes Meer ----
  const q = Math.max(3, Math.round(Math.max(W, H) / 560)), tile = washTile(d, v, q);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(tile as CanvasImageSource, 0, 0, tile.width * q, tile.height * q);
  yield;
  paperOver(g, 0, 0, W, H, 0.46, 0.17, x0, y0, Math.max(0.9, Math.min(1.5, z * 0.7)) * Math.max(1, u * 0.8));
  yield;
  // ---- Gradnetz und Rumbenlinien ----
  const NM = 1852, step = z > 3.2 ? NM / 2 : NM;
  g.beginPath();
  for (let k = Math.ceil((v.cx - W / 2 / s) / step); k * step < v.cx + W / 2 / s; k++) { g.moveTo(X(k * step), Math.max(0, y0)); g.lineTo(X(k * step), Math.min(H, y1)); }
  for (let k = Math.ceil((v.cz - H / 2 / s) / step); k * step < v.cz + H / 2 / s; k++) { g.moveTo(Math.max(0, x0), Y(k * step)); g.lineTo(Math.min(W, x1), Y(k * step)); }
  g.strokeStyle = 'rgba(222,204,160,0.07)'; g.lineWidth = 0.7 * lw; g.stroke();
  drawRhumbs(g, X, Y, sheet, lw);
  yield;
  // ---- Mächte und Ringe ----
  const rim = WORLD_RADIUS * s, arcs = d.sectors ? chartArcs(g, { ...d, powers: [], seaNames: false }, v, sheet) : []; // nur für die Lücken der Ringlinien
  if (d.sectors) {
    for (const p of d.powers) {
      // Farbsaum entlang der Grenze, nach innen auslaufend – wie handkolorierte Landesgrenzen
      const a0 = p.from * Math.PI / 180, a1 = p.to * Math.PI / 180, P2 = (a: number, R: number): [number, number] => [X(Math.sin(a) * R), Y(Math.cos(a) * R)];
      g.save();
      g.beginPath(); g.moveTo(X0, Y0); for (let n = 0; n <= 40; n++) { const e = P2(a0 + ((a1 - a0) * n) / 40, PLAYABLE_RADIUS); g.lineTo(e[0], e[1]); } g.closePath(); g.clip();
      const n = parseInt(p.color.slice(1), 16), rgb = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
      const wash = g.createRadialGradient(X0, Y0, PLAYABLE_RADIUS * s * 0.55, X0, Y0, PLAYABLE_RADIUS * s); wash.addColorStop(0, `rgba(${rgb},0)`); wash.addColorStop(0.8, `rgba(${rgb},0.05)`); wash.addColorStop(1, `rgba(${rgb},0.13)`);
      g.fillStyle = wash; g.fillRect(0, 0, W, H);
      for (const a of [a0, a1]) for (const [b, al] of [[17, 0.04], [10, 0.06], [4.6, 0.1]] as const) { const e = P2(a, PLAYABLE_RADIUS); g.strokeStyle = `rgba(${rgb},${al})`; g.lineWidth = b * 2 * u * Math.pow(z, 0.3); g.beginPath(); g.moveTo(X0, Y0); g.lineTo(e[0], e[1]); g.stroke(); }
      g.restore();
    }
    // Grenzlinien: Strich-Punkt in Elfenbein
    g.strokeStyle = 'rgba(238,228,200,0.42)'; g.lineWidth = 1.1 * lw; g.setLineDash([9 * u, 4 * u, 1.6 * u, 4 * u]); g.beginPath();
    for (const p of d.powers) { const a = p.from * Math.PI / 180, R0 = d.rings[0]?.to ?? 0; g.moveTo(X(Math.sin(a) * R0), Y(Math.cos(a) * R0)); g.lineTo(X(Math.sin(a) * PLAYABLE_RADIUS), Y(Math.cos(a) * PLAYABLE_RADIUS)); }
    g.stroke(); g.setLineDash([]);
    // Ringe: Doppellinie mit Lücke für den Namen
    for (const r of d.rings) {
      const arc = arcs.find((a) => a.kind === 'ring' && a.text.startsWith(ringRoman[r.ring] + ' ')), R = r.to * s; if (r.to >= PLAYABLE_RADIUS) continue;
      const gap = arc ? arc.half + (6 * u) / R : 0;
      g.strokeStyle = 'rgba(222,196,136,0.4)'; g.lineWidth = 0.95 * lw; g.beginPath(); g.arc(X0, Y0, R, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(222,196,136,0.22)'; g.lineWidth = 0.7 * lw; g.beginPath(); g.arc(X0, Y0, R - 2.6 * u, Math.PI / 2 + gap, Math.PI / 2 - gap + TAU); g.stroke();
      g.beginPath(); for (let k = 0; k < 120; k++) { const a = (k / 120) * TAU, l = k % 10 === 0 ? 5 : 2.6; g.moveTo(X0 + Math.cos(a) * R, Y0 + Math.sin(a) * R); g.lineTo(X0 + Math.cos(a) * (R + l * u), Y0 + Math.sin(a) * (R + l * u)); }
      g.strokeStyle = 'rgba(222,196,136,0.3)'; g.lineWidth = 0.6 * lw; g.stroke();
    }
  }
  yield;
  // ---- Sturmmauer: gestochene Wogen am Rand der befahrbaren Welt, dahinter Wirbel bis zum Blattrand ----
  const far = Math.hypot(Math.max(X0, W - X0), Math.max(Y0, H - Y0));
  if (far > rim * 0.94) {
    g.save();
    g.beginPath(); g.rect(0, 0, W, H); g.arc(X0, Y0, rim * 1.012, 0, TAU, true); g.clip();
    const st = g.createRadialGradient(X0, Y0, rim, X0, Y0, rim * 1.34); st.addColorStop(0, 'rgba(8,10,16,0.66)'); st.addColorStop(0.5, 'rgba(12,12,16,0.3)'); st.addColorStop(1, 'rgba(12,12,16,0)');
    g.fillStyle = st; g.fillRect(0, 0, W, H);
    const rr = rng(88);
    g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      const R = rim * (1.045 + k * 0.0128 + k * k * 0.00012), al = 0.34 * Math.pow(1 - k / 26, 1.35);
      if (R > far + 4) break;
      g.strokeStyle = `rgba(206,196,170,${al.toFixed(3)})`; g.lineWidth = (0.95 - k * 0.018) * lw; g.beginPath();
      let a = rr() * TAU; const end = a + TAU;
      while (a < end) { const l = 0.05 + rr() * 0.2; const xx = X0 + Math.cos(a + l / 2) * R, yy = Y0 + Math.sin(a + l / 2) * R; if (xx > -R * l && xx < W + R * l && yy > -R * l && yy < H + R * l) { g.moveTo(X0 + Math.cos(a) * R, Y0 + Math.sin(a) * R); const m = R + (rr() - 0.5) * rim * 0.012; g.quadraticCurveTo(X0 + Math.cos(a + l / 2) * (m / Math.cos(l / 2)), Y0 + Math.sin(a + l / 2) * (m / Math.cos(l / 2)), X0 + Math.cos(a + l) * R, Y0 + Math.sin(a + l) * R); } else { rr(); } a += l + 0.02 + rr() * 0.09; }
      g.stroke();
    }
    g.restore();
    // Wogenkranz: feste Größe in Metern (rund 460 m je Woge), zwei Reihen
    const N = 212, ck = (WORLD_RADIUS * TAU / N) * s / 17.5;
    for (const [off, R, al, kk] of [[0.5, WORLD_RADIUS * 1.026, 0.42, 0.92], [0, WORLD_RADIUS * 1.004, 0.9, 1.06]] as const) {
      g.beginPath();
      for (let k = 0; k < N; k++) { const a = ((k + off) / N) * TAU, x = X0 + Math.cos(a) * R * s, y = Y0 + Math.sin(a) * R * s; if (x < -40 * ck || x > W + 40 * ck || y < -40 * ck || y > H + 40 * ck) continue; curl(g, x, y, a + Math.PI / 2, ck * kk); }
      g.strokeStyle = `rgba(222,210,178,${al})`; g.lineWidth = Math.max(0.8 * lw, ck * 0.62); g.stroke();
    }
    g.strokeStyle = 'rgba(222,196,136,0.5)'; g.lineWidth = 0.9 * lw; g.beginPath(); g.arc(X0, Y0, PLAYABLE_RADIUS * s, 0, TAU); g.stroke();
    if (d.horizon) { g.strokeStyle = 'rgba(176,222,240,0.6)'; g.lineWidth = 1.2 * lw; g.setLineDash([2 * u, 7 * u]); g.beginPath(); g.arc(X0, Y0, rim * 1.06, 0, TAU); g.stroke(); g.setLineDash([]); }
  }
  yield;
  // ---- Wellenzeichen im offenen Wasser, Seeungeheuer an den freiesten Stellen ----
  g.save(); g.beginPath(); g.arc(X0, Y0, PLAYABLE_RADIUS * s * 0.985, 0, TAU); g.clip();
  const wr = rng(311), cell = 1500, wk = Math.max(0.62 * u, Math.min(1.5 * u, 0.55 * u * Math.pow(z, 0.5)));
  g.beginPath();
  for (let a = -11; a <= 11; a++) for (let b = -11; b <= 11; b++) {
    const wx = (a + 0.15 + wr() * 0.7) * cell, wz = (b + 0.15 + wr() * 0.7) * cell, px = X(wx), py = Y(wz);
    if (px < -20 || px > W + 20 || py < -20 || py > H + 20 || wx * wx + wz * wz > 15000 * 15000) continue;
    let near = false; for (const i of d.isles) if (Math.abs(i.x - wx) < i.r * 1.5 + 420 && Math.abs(i.z - wz) < i.r * 1.5 + 260) { near = true; break; }
    if (near) continue;
    waveTick(g, px, py, wk); if (z > 2) waveTick(g, px + 9 * wk, py + 5 * wk, wk * 0.8);
  }
  g.strokeStyle = 'rgba(214,206,178,0.3)'; g.lineWidth = 0.75 * lw; g.stroke();
  const mon = monsterSpots(d.isles), art = [serpent, whale, kraken, galleon, whale, serpent, galleon, kraken, whale], sizeM = [150, 128, 116, 128, 128, 150, 128, 116, 128];
  mon.forEach((m, k) => {
    const wM = Math.min(1500, m.free * 1.25), kk = (wM * s) / sizeM[k], px = X(m.x), py = Y(m.z);
    if (px < -200 * kk || px > W + 200 * kk || py < -200 * kk || py > H + 200 * kk) return;
    g.save(); g.globalAlpha = Math.min(0.92, 0.6 + z * 0.12); art[k](g, px, py, kk, SLATE_INK, (k & 1) === 1); g.restore();
  });
  g.restore();
  yield;
  // ---- Inseln: Schären und Umrisse zuerst, große oben ----
  const vis = d.isles.filter((i) => { const m = i.r * s * 2.4 + 40 * u, x = X(i.x), y = Y(i.z); return x > -m && x < W + m && y > -m && y < H + m; }).sort((a, b) => (a.known === b.known ? a.r - b.r : a.known ? 1 : -1));
  let c = 0;
  for (const i of vis) { drawIsle(g, i, v, sheet, lw); if (++c % 6 === 0) yield; }
  yield;
  // ---- Lotungen (erst nah): Faden, je weiter von der Küste, desto tiefer ----
  if (z > 1.7) {
    g.font = `italic 400 ${9.5 * u}px ${FELL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = `rgba(214,214,190,${Math.min(0.5, (z - 1.7) * 0.6).toFixed(2)})`;
    const gr = z > 4 ? 420 : 760, i0 = Math.floor((v.cx - W / 2 / s) / gr), i1 = Math.ceil((v.cx + W / 2 / s) / gr), j0 = Math.floor((v.cz - H / 2 / s) / gr), j1 = Math.ceil((v.cz + H / 2 / s) / gr);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
      const wx = (a + 0.5 + (noise2(a * 3.1, b * 2.7, 5) - 0.5) * 0.8) * gr, wz = (b + 0.5 + (noise2(a * 1.7, b * 4.3, 6) - 0.5) * 0.8) * gr;
      let sea = 1e9, chart = Math.max(DISCOVERY.startRadius - Math.hypot(wx, wz), 900 - Math.hypot(d.own.x - wx, d.own.z - wz));
      for (const i of d.isles) { const e = Math.hypot(i.x - wx, i.z - wz); if (e - i.r * 1.15 < sea) sea = e - i.r * 1.15; if (i.known) chart = Math.max(chart, i.r * 1.3 + 560 - e); }
      for (const q2 of d.zones) chart = Math.max(chart, q2.r - Math.hypot(q2.x - wx, q2.z - wz));
      if (sea < 70 || chart < 160) continue;
      g.fillText(String(Math.max(2, Math.round(3 + Math.sqrt(sea) * 1.5 + (noise2(wx * 0.004, wz * 0.004, 8) - 0.5) * 14))), X(wx), Y(wz));
    }
  }
  yield;
  yield* chartOrnaments(g, d, v, sheet, X, Y, lw);
  // ---- Knicke, Rand, Vignette ----
  for (const f of [0.25, 0.5, 0.75]) { const x = x0 + SW * f, lg2 = g.createLinearGradient(x - 9 * u, 0, x + 9 * u, 0); lg2.addColorStop(0, 'rgba(0,0,0,0)'); lg2.addColorStop(0.47, 'rgba(0,0,0,0.2)'); lg2.addColorStop(0.53, 'rgba(255,236,196,0.075)'); lg2.addColorStop(1, 'rgba(255,236,196,0)'); g.fillStyle = lg2; g.fillRect(x - 9 * u, y0, 18 * u, SH); }
  { const y = y0 + SH * 0.5, lg2 = g.createLinearGradient(0, y - 9 * u, 0, y + 9 * u); lg2.addColorStop(0, 'rgba(0,0,0,0)'); lg2.addColorStop(0.47, 'rgba(0,0,0,0.18)'); lg2.addColorStop(0.53, 'rgba(255,236,196,0.07)'); lg2.addColorStop(1, 'rgba(255,236,196,0)'); g.fillStyle = lg2; g.fillRect(x0, y - 9 * u, SW, 18 * u); }
  g.restore();
}

/** Blattschmuck außerhalb der Weltscheibe: Gradrahmen, Windrose, Titelkartusche, Maßstab, Windköpfe, Kraken */
function* chartOrnaments(g: G2, d: ChartData, v: ArtView, sheet: ChartSheet, X: (x: number) => number, Y: (z: number) => number, lw: number): Generator<void, void> {
  const z = v.s / sheet.base, u = sheet.u * z, C = SLATE_INK, NM = 1852;
  const x0 = X(sheet.sx), y0 = Y(sheet.sz), x1 = X(-sheet.sx), y1 = Y(-sheet.sz), SW = x1 - x0, SH = y1 - y0, inX = X(WORLD_RADIUS * 1.05), wide = inX - x0;
  const seen = (x: number, y: number, r: number) => x > -r && x < v.w + r && y > -r && y < v.h + r;
  g.save();
  // Gradrahmen: jedes Feld eine Seemeile
  const band = 10 * u, dir = (n: number, a: string, b: string) => (n === 0 ? '0′' : `${Math.abs(n)}′ ${n > 0 ? a : b}`);
  g.fillStyle = 'rgba(24,20,16,0.86)'; g.beginPath(); g.rect(x0, y0, SW, SH); g.rect(x0 + band * 1.35, y0 + band * 1.35, SW - band * 2.7, SH - band * 2.7); g.fill('evenodd');
  gradFrame(g, x0 + 2 * u, y0 + 2 * u, x1 - 2 * u, y1 - 2 * u, band, NM * v.s, NM * v.s, X(0), Y(0), C, { x: (px) => dir(Math.round((X(0) - px) / v.s / NM), 'W', 'O'), y: (py) => dir(Math.round((Y(0) - py) / v.s / NM), 'N', 'S'), size: 10.5 * u });
  yield;
  const side = wide > 210 * u, tall = !side && SH > SW * 1.2, flat = SH < 700 * u; // flach = Handy quer: weniger Zierden, kleinere Rose
  if (side) {
    // Hochkant bleibt der Platz links und rechts der Welt für Titel, Rose, Maßstab und Ungeheuer
    const cx = x0 + band * 2 + wide * 0.43, cw = Math.min(330 * u, wide * 1.25), tx = Math.max(cx, x0 + band * 2.6 + cw / 2 + 28 * u);
    if (seen(cx, y0 + 100 * u, 240 * u)) cartouche(g, tx, y0 + 88 * u, cw, 74 * u, { ...C, body: '#3a3125', accent: '#d9b66c' }, 'Die Sturmsee', 'Seekarte der fünf Ringe', Math.min(27 * u, cw * 0.095));
    const rr = Math.min(118 * u, wide * 0.3, flat ? SH * 0.165 : Infinity), ry = Y(0) + SH * (flat ? 0.085 : 0.012);
    if (seen(cx, ry, rr * 1.4)) { g.save(); g.globalAlpha = 0.95; compassRose(g, cx, ry, rr, { ...C, body: '#4a3f2e' }, { letters: true, rings: true }); g.restore(); }
    yield;
    const nm = flat ? 6 : 2, bar = NM * nm * v.s, by = y1 - (flat ? 52 : 74) * u;
    if (seen(cx, by, bar)) scaleBar(g, cx - bar / 2, by, bar, 4, flat ? ['0', '3', '6 sm'] : ['0', '½', '1', '1½', '2 sm'], C, 12 * u, !flat);
    const kx = x1 - band * 2 - wide * 0.47;
    if (seen(kx, y1 - 110 * u, 200 * u)) kraken(g, kx, y1 - 92 * u, Math.min(1.5 * u, wide / 225), C, true);
    if (!flat && seen(cx, Y(-sheet.sz * 0.56), 200 * u)) serpent(g, cx, Y(-sheet.sz * 0.6), Math.min(1.05 * u, wide / 305), C);
  } else if (tall) {
    const cy = (y0 + Y(WORLD_RADIUS * 1.06)) / 2 + band, hgt = Y(WORLD_RADIUS * 1.06) - y0;
    // Hochformat: Titel und Windkopf über der Welt, Rose, Kraken und Maßstab darunter – alles nach der Blattbreite bemessen
    const cw = Math.min(SW * 0.62, hgt * 2.1, 620 * u), ch = cw * 0.215;
    if (hgt > 90 * u) cartouche(g, X(0), hgt > 210 * u ? cy + hgt * 0.14 : cy, cw, ch, { ...C, body: '#3a3125', accent: '#d9b66c' }, 'Die Sturmsee', 'Seekarte der fünf Ringe', cw * 0.082);
    if (hgt > 210 * u) { const k = Math.min(SW / 520, hgt / 230) * 0.9, px = x1 - 62 * k, py = y0 + 54 * k; windHead(g, px, py, k * 0.9, C, Math.atan2(Y(0) - py, X(0) - px)); serpent(g, x0 + SW * 0.24, y0 + hgt * 0.4, Math.min(SW * 0.3 / 260, hgt * 0.3 / 120) * 1.15, C); }
    if (hgt > 150 * u) {
      compassRose(g, X(0) - SW * 0.25, y1 - hgt * 0.56, Math.min(SW * 0.13, hgt * 0.27), { ...C, body: '#4a3f2e' }, { letters: true, rings: true });
      kraken(g, X(0) + SW * 0.23, y1 - hgt * 0.38, Math.min(SW * 0.4 / 190, hgt * 0.56 / 140), C, true);
      const bar = NM * 4 * v.s; scaleBar(g, X(0) - bar / 2, y1 - band * 2 - 40 * u - (v.w < 560 * sheet.px ? 62 * sheet.px * z : 0), bar, 4, ['0', '2', '4 sm'], C, Math.max(12 * u, 10 * sheet.px * z));
    }
  }
  yield;
  // Der Windkopf pustet aus der Ecke auf die Welt
  if (side) { const px = x1 - 62 * u, py = y0 + 56 * u; if (seen(px, py, 90 * u)) windHead(g, px, py, 0.95 * u, C, Math.atan2(Y(0) - py, X(0) - px)); }
  const vg = g.createRadialGradient(X(0), Y(0), Math.min(SW, SH) * 0.42, X(0), Y(0), Math.hypot(SW, SH) * 0.52); vg.addColorStop(0, 'rgba(4,4,5,0)'); vg.addColorStop(1, 'rgba(4,4,5,0.5)');
  g.fillStyle = vg; g.fillRect(0, 0, v.w, v.h);
  void lw; void d;
  g.restore();
}
