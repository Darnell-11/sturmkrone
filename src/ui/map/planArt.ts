// 6.0 – Zeichner der Ortskarte: aus dem vermessenen Plan (`islandPlan.ts`) wird ein von Hand gestochenes und mit Wasserfarbe getuschtes Blatt.
// Reine Zeichnung ohne Weltzugriff, in Häppchen (Generator): läuft im Worker oder bildweise im Hauptfaden. Gezeichnet wird immer ein Ausschnitt
// (`ArtView`), Strichstärken wachsen beim Heranzoomen nur sacht mit – so bleibt jede Vergrößerung scharf gestochen.
import type { BuildKind, IslandPlan, PlanBuilding, PlanRift } from './islandPlan';
import { FELL, G2, Flat, addPath, areaOf, bankAt, ctx2d, hashText, hatchIn, makeCanvas, noise1, noise2, offsetPoly, paperOver, paperSteps, pen, relax, rng, tracePath, waveTick } from './ink';
import { OrnInk, cartouche, compassRose, galleon, gradFrame, kraken, scaleBar, serpent, whale } from './ornaments';

/** Kartenausschnitt: Mitte (Insel- bzw. Weltkoordinaten), Bildpunkte je Meter, Größe der Zeichenfläche */
export interface ArtView { cx: number; cz: number; s: number; w: number; h: number }
export interface PlanSheet {
  /** Blattmitte in Inselkoordinaten */ cx: number; cz: number;
  /** halbe Blattgröße in Metern */ sx: number; sz: number;
  /** Maßstab der Gesamtansicht (Bildpunkte je Meter): Bezug für Ornamente und Strichstärken */ base: number;
}
export const sheetOf = (box: IslandPlan['box'], w: number, h: number): PlanSheet => {
  const base = Math.max(0.05, Math.min((h / 2 - Math.min(84, h * 0.1)) / Math.max(24, box.hz * 1.04), (w / 2) / Math.max(34, box.hx * 1.55)));
  return { cx: box.x, cz: box.z, sx: w / 2 / base, sz: h / 2 / base, base };
};

const VELLUM = {
  table: '#0a0b0d', paper: '#cdb98f', paperHi: '#dccaa2', edge: '#6b4f28', ink: '#33200f', fine: 'rgba(58,36,18,0.62)', faint: 'rgba(58,36,18,0.3)',
  sea: '110,138,138', beach: '226,206,160', gold: '#a5782c', accent: '#8a2f22', road: '#dcc79a', plaza: '#d8c397', water: '#7d9a98', waterInk: '#2f4744', lava: '#b5482a', wood: '#a98553',
};
const TONE: Record<IslandPlan['tone'], { low: [number, number, number]; high: [number, number, number]; tree: string; treeInk: string; /** Strand, wenn er nicht aus hellem Sand ist */ beach?: string }> = {
  gruen: { low: [172, 172, 112], high: [186, 164, 120], tree: '#7f8a4c', treeInk: 'rgba(48,46,20,0.85)' },
  sand: { low: [205, 180, 122], high: [184, 150, 104], tree: '#8d9152', treeInk: 'rgba(58,46,20,0.85)' },
  vulkan: { low: [150, 134, 112], high: [112, 96, 88], tree: '#77744a', treeInk: 'rgba(38,28,18,0.85)', beach: '172,146,112' },
  nord: { low: [154, 168, 132], high: [176, 176, 158], tree: '#5f7a5e', treeInk: 'rgba(26,42,32,0.85)' },
  kreide: { low: [178, 186, 126], high: [214, 208, 178], tree: '#7d9356', treeInk: 'rgba(42,50,22,0.85)' },
  jade: { low: [150, 176, 126], high: [178, 172, 128], tree: '#66875a', treeInk: 'rgba(28,48,28,0.85)' },
};
const ROOF: Record<BuildKind, [string, string]> = {
  haus: ['#a9553a', '#8a4029'], huette: ['#b8955a', '#94733f'], taverne: ['#b4632f', '#8e4a1f'], schmiede: ['#6c6660', '#4f4a45'], kirche: ['#66727a', '#4b565e'], lager: ['#94704a', '#735534'], amt: ['#8b616c', '#6a4752'], palast: ['#a5782c', '#7f5a1c'],
  turm: ['#8f8577', '#6f6659'], leuchtturm: ['#b9432f', '#8a2f22'], festung: ['#8b8172', '#6b6254'], tor: ['#7c7264', '#5c5447'], markt: ['#b98a34', '#93402c'], kran: ['#8a6a3e', '#6b4f2a'], halle: ['#3f7566', '#2f5a4e'], ruine: ['#a89a80', '#857860'],
  statue: ['#b0a488', '#8a7f66'], brunnen: ['#8fb0ae', '#7a746a'], boot: ['#8a6a3e', '#6b4f2a'], bau: ['#a4805c', '#80603f'],
};
export const VELLUM_ORN: OrnInk = { ink: VELLUM.ink, fine: VELLUM.fine, body: '#d9c69c', shade: '#7a5a34', gold: '#b08334', accent: VELLUM.accent };

/** Geländetönung (Höhenfarben + Schummerung mit Licht aus Nord-West) als kleines Bild im Raster des Plans */
function reliefTile(plan: IslandPlan, low: readonly number[], high: readonly number[], beach: readonly number[], shadeK: number): HTMLCanvasElement | OffscreenCanvas {
  const n = plan.n, h = plan.h, c = makeCanvas(n, n), g = ctx2d(c, true), I = g.createImageData(n, n), d = I.data, cell = (plan.R * 2) / (n - 1);
  const at = (i: number, j: number) => { const v = h[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]; return v < 0.3 ? 0.3 : v; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4, y = h[j * n + i];
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), gy = (at(i, j + 1) - at(i, j - 1)) / (2 * cell);
    // Licht aus Nord-West (oben links): Hänge, die nach unten rechts abfallen, liegen im Schatten
    // Rinnen und Grate laufen in Fallrichtung: aus glatten Kuppen werden gestochene Berge
    const sl = Math.hypot(gx, gy), rib = sl > 0.12 ? (noise2((gx / sl) * 4.6 + 9 + i * 0.02, (gy / sl) * 4.6 + 9 + j * 0.02, 13) - 0.5) * Math.min(1, (sl - 0.12) * 1.7) * 0.75 : 0;
    const nl = 1 / Math.sqrt(1 + gx * gx * 2.2 + gy * gy * 2.2), sh = (gx * 0.62 + gy * 0.72) * nl * 1.05 + (nl - 1) * 0.35 + rib;
    const t = Math.max(0, Math.min(1, (y - 2) / Math.max(6, plan.maxH * 0.8))), b = plan.cover[j * n + i] / 255;
    const nz = (noise2(i * 0.23, j * 0.23, 5) - 0.5) * 16 + (noise2(i * 0.07, j * 0.07, 9) - 0.5) * 20;
    for (let k = 0; k < 3; k++) {
      let v = low[k] + (high[k] - low[k]) * t;
      v = beach[k] + (v - beach[k]) * b + nz * b;
      v *= 1 + Math.max(-0.5, Math.min(0.24, sh * shadeK));
      d[o + k] = Math.max(0, Math.min(255, v));
    }
    d[o + 3] = 255;
  }
  g.putImageData(I, 0, 0);
  return c;
}

/** Vieleck eines Plans in Bildpunkte umrechnen */
function toPx(p: Flat, v: ArtView): Float32Array {
  const o = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 2) { o[i] = v.w / 2 - (p[i] - v.cx) * v.s; o[i + 1] = v.h / 2 - (p[i + 1] - v.cz) * v.s; }
  return o;
}
/** Höhenlinien laufen mit der Feder, nicht mit dem Zirkel: ein ruhiger Versatz bis gut zwei Meter, fest im Gelände (nur Linien – Bauten und Zeichen bleiben auf dem Zentimeter) */
const driftX = (x: number, z: number): number => (noise2(x / 17 + 60, z / 17 + 60, 31) - 0.5) * 4.6 + (noise2(x / 5.5 + 90, z / 5.5 + 90, 33) - 0.5) * 1.3;
const driftZ = (x: number, z: number): number => (noise2(x / 17 + 60, z / 17 + 60, 37) - 0.5) * 4.6 + (noise2(x / 5.5 + 90, z / 5.5 + 90, 39) - 0.5) * 1.3;
function contourPx(p: Flat, v: ArtView): Float32Array {
  const o = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 2) { const x = p[i], z = p[i + 1]; o[i] = v.w / 2 - (x + driftX(x, z) - v.cx) * v.s; o[i + 1] = v.h / 2 - (z + driftZ(x, z) - v.cz) * v.s; }
  return o;
}
const boundsOut = (p: Flat, v: ArtView, m: number): boolean => {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < p.length; i += 2) { const x = p[i], y = p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < -m || x0 > v.w + m || y1 < -m || y0 > v.h + m;
};

function building(g: G2, b: PlanBuilding, v: ArtView, lw: number, seed: number): void {
  const p = toPx(b.poly, v), grow = houseGrow(v.s);
  if (boundsOut(p, v, 20)) return;
  const [hi, lo] = ROOF[b.kind], n = p.length / 2;
  let cx = 0, cy = 0; for (let i = 0; i < n; i++) { cx += p[i * 2] / n; cy += p[i * 2 + 1] / n; }
  const sh = Math.max(1, Math.min(7, v.s * 0.9));
  if (grow > 1 && !b.big) for (let i = 0; i < n; i++) { p[i * 2] = cx + (p[i * 2] - cx) * grow; p[i * 2 + 1] = cy + (p[i * 2 + 1] - cy) * grow; }
  g.save();
  // Schlagschatten nach Süd-Ost
  g.beginPath(); for (let i = 0; i < n; i++) { const x = p[i * 2] + sh, y = p[i * 2 + 1] + sh * 1.1; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.fillStyle = 'rgba(40,24,10,0.42)'; g.fill();
  if (b.round) {
    const r = Math.max(1.6, b.round * v.s * grow);
    g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.fillStyle = lo; g.fill(); g.strokeStyle = VELLUM.ink; g.lineWidth = lw * 1.1; g.stroke();
    if (b.kind === 'brunnen') { g.beginPath(); g.arc(cx, cy, r * 0.7, 0, 6.2832); g.fillStyle = hi; g.fill(); g.lineWidth = lw * 0.6; g.stroke(); g.beginPath(); g.arc(cx, cy, Math.max(0.8, r * 0.2), 0, 6.2832); g.fillStyle = VELLUM.gold; g.fill(); g.stroke(); } else {
      g.beginPath(); g.arc(cx, cy, r * 0.66, 0, 6.2832); g.fillStyle = hi; g.fill(); g.lineWidth = lw * 0.6; g.stroke();
      if (r > 4 && (b.kind === 'turm' || b.kind === 'festung')) { g.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.2832; g.moveTo(cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.stroke(); }
      if (b.kind === 'leuchtturm') { g.beginPath(); g.arc(cx, cy, r * 0.28, 0, 6.2832); g.fillStyle = '#e8c468'; g.fill(); g.stroke(); }
    }
    g.restore(); return;
  }
  tracePath(g, p, true); g.fillStyle = hi; g.fill();
  if (n === 4 && b.kind !== 'ruine' && b.kind !== 'markt' && b.kind !== 'kran' && b.kind !== 'boot') {
    // Satteldach: First längs, dunkle Südseite, feine Ziegelreihen
    const l0 = Math.hypot(p[2] - p[0], p[3] - p[1]), l1 = Math.hypot(p[4] - p[2], p[5] - p[3]), q = l0 >= l1 ? 0 : 1;
    const P = (i: number): [number, number] => { const k = ((i + q) % 4) * 2; return [p[k], p[k + 1]]; };
    const A = P(0), B = P(1), C = P(2), D = P(3);
    // Mitte der kurzen Seiten = Giebel
    const G0: [number, number] = [(A[0] + D[0]) / 2, (A[1] + D[1]) / 2], G1: [number, number] = [(B[0] + C[0]) / 2, (B[1] + C[1]) / 2];
    const hip = b.kind === 'haus' || b.kind === 'huette' || b.kind === 'lager' ? 0.0 : 0.22;
    const r0: [number, number] = [G0[0] + (G1[0] - G0[0]) * hip, G0[1] + (G1[1] - G0[1]) * hip], r1: [number, number] = [G1[0] + (G0[0] - G1[0]) * hip, G1[1] + (G0[1] - G1[1]) * hip];
    const abSouth = (A[1] + B[1]) + (A[0] + B[0]) * 0.8 > (C[1] + D[1]) + (C[0] + D[0]) * 0.8;
    const S0 = abSouth ? A : D, S1 = abSouth ? B : C;
    g.beginPath(); g.moveTo(S0[0], S0[1]); g.lineTo(S1[0], S1[1]); g.lineTo(r1[0], r1[1]); g.lineTo(r0[0], r0[1]); g.closePath(); g.fillStyle = lo; g.fill();
    if (Math.min(l0, l1) > 9) {
      g.save(); tracePath(g, p, true); g.clip();
      g.strokeStyle = 'rgba(40,20,8,0.3)'; g.lineWidth = 0.55; g.beginPath();
      const L = Math.max(l0, l1), m = Math.max(3, Math.round(L / 3.4));
      for (let k = 1; k < m; k++) { const t = k / m; g.moveTo(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t); g.lineTo(D[0] + (C[0] - D[0]) * t, D[1] + (C[1] - D[1]) * t); }
      g.stroke(); g.restore();
    }
    g.strokeStyle = VELLUM.ink; g.lineWidth = lw * 0.62; g.beginPath(); g.moveTo(r0[0], r0[1]); g.lineTo(r1[0], r1[1]);
    if (hip) { for (const [R0, E0, E1] of [[r0, A, D], [r1, B, C]] as const) { g.moveTo(E0[0], E0[1]); g.lineTo(R0[0], R0[1]); g.lineTo(E1[0], E1[1]); } }
    g.stroke();
  } else if (b.kind === 'boot' && n === 11) {
    // Dollbord, Kiel und Spanten
    const w = Math.hypot(p[4] - p[16], p[5] - p[17]); g.save(); g.lineCap = 'butt';
    if (w > 5) { g.beginPath(); for (let i = 0; i < n; i++) { const x = cx + (p[i * 2] - cx) * 0.8, y = cy + (p[i * 2 + 1] - cy) * 0.86; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); g.fillStyle = lo; g.fill(); g.strokeStyle = 'rgba(40,20,8,0.7)'; g.lineWidth = lw * 0.5; g.stroke(); }
    const sx = (p[0] + p[20]) / 2, sy = (p[1] + p[21]) / 2; g.beginPath(); g.moveTo(sx + (p[10] - sx) * 0.08, sy + (p[11] - sy) * 0.08); g.lineTo(sx + (p[10] - sx) * 0.92, sy + (p[11] - sy) * 0.92);
    if (w > 5) for (let k = 1; k < 8; k++) { const t = 0.08 + k * 0.1, h = 0.4 * (t > 0.6 ? 1 - (t - 0.6) * 1.5 : 1), x = sx + (p[10] - sx) * t, y = sy + (p[11] - sy) * t, dx = p[4] - p[16], dy = p[5] - p[17]; g.moveTo(x - dx * h, y - dy * h); g.lineTo(x + dx * h, y + dy * h); }
    g.strokeStyle = 'rgba(226,200,150,0.55)'; g.lineWidth = Math.max(0.6, lw * 0.6); g.stroke(); g.restore();
  } else if (b.kind === 'markt') {
    // gestreifte Marktplane
    g.save(); tracePath(g, p, true); g.clip(); g.strokeStyle = lo; hatchIn(g, () => tracePath(g, p, true), cx - 12, cy - 12, 24, 24, Math.max(2, v.s * 0.9), 0.5, Math.max(0.8, v.s * 0.4)); g.restore();
  } else if (b.kind === 'ruine') { g.strokeStyle = 'rgba(40,24,10,0.5)'; hatchIn(g, () => tracePath(g, p, true), cx - 20, cy - 20, 40, 40, 2, 0.8, 0.5); }
  g.fillStyle = VELLUM.ink;
  pen(g, densify(p, 7), true, lw * (b.kind === 'ruine' ? 0.8 : 1.1), { seed, wob: 0.25, shade: 0.7, len: 9 });
  if (b.kind === 'kirche' && v.s * 4 > 5) { g.strokeStyle = VELLUM.gold; g.lineWidth = Math.max(1, lw * 1.2); const k = Math.min(9, v.s * 2.2); g.beginPath(); g.moveTo(cx, cy - k); g.lineTo(cx, cy + k * 0.9); g.moveTo(cx - k * 0.62, cy - k * 0.3); g.lineTo(cx + k * 0.62, cy - k * 0.3); g.stroke(); }
  g.restore();
}
/** Auf Übersichten großer Inseln zeichnet man Häuser etwas größer als maßstäblich (Mitte bleibt); ab 1,6 Bildpunkten je Meter gilt das genaue Maß */
const houseGrow = (s: number): number => Math.max(1, Math.min(1.75, 1.6 / s));
/** Kanten unterteilen, damit der Federstrich lebendig läuft */
function densify(p: Flat, step: number): number[] {
  const o: number[] = [], n = p.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], ay = p[i * 2 + 1], bx = p[j * 2], by = p[j * 2 + 1], m = Math.max(1, Math.min(12, Math.round(Math.hypot(bx - ax, by - ay) / step)));
    for (let k = 0; k < m; k++) o.push(ax + ((bx - ax) * k) / m, ay + ((by - ay) * k) / m);
  }
  return o;
}

/** Freie Fläche auf dem Blatt (Meer): Abstand eines Punkts zur Küste in Metern (grob über die Umrisspunkte) */
function seaDist(plan: IslandPlan, x: number, z: number): number {
  const c = plan.coast;
  let m = 1e18, inside = false;
  const n = c.length >> 1;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const dx = c[i * 2] - x, dz = c[i * 2 + 1] - z, d = dx * dx + dz * dz;
    if (d < m) m = d;
    const zi = c[i * 2 + 1], zj = c[j * 2 + 1];
    if ((zi > z) !== (zj > z) && x < ((c[j * 2] - c[i * 2]) * (z - zi)) / (zj - zi) + c[i * 2]) inside = !inside;
  }
  let d = Math.sqrt(m) * (inside ? -1 : 1);
  for (const p of plan.piers) {
    const ex = p[2] - p[0], ez = p[3] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(x - p[0] - ex * t, z - p[1] - ez * t));
  }
  return d;
}

/** Büschel im Wiesenland; Abstände in Bildpunkten, Lage fest im Gelände verankert */
function* meadow(g: G2, plan: IslandPlan, v: ArtView, ink: string, seed: number): Generator<void, void> {
  const oct = Math.pow(2, Math.round(Math.log2(24 / v.s) * 1) ), st = Math.max(4, oct), n = plan.n, cell = (plan.R * 2) / (n - 1);
  const busy = (x: number, z: number) => {
    for (const b of plan.buildings) if (Math.abs(b.poly[0] - x) < 11 && Math.abs(b.poly[1] - z) < 11) return true;
    for (const q of plan.paths) for (let i = 0; i + 3 < q.pts.length; i += 2) { const ex = q.pts[i + 2] - q.pts[i], ez = q.pts[i + 3] - q.pts[i + 1], t = Math.max(0, Math.min(1, ((x - q.pts[i]) * ex + (z - q.pts[i + 1]) * ez) / (ex * ex + ez * ez || 1))); if (Math.hypot(x - q.pts[i] - ex * t, z - q.pts[i + 1] - ez * t) < q.hw + st * 0.3) return true; }
    for (const p of plan.plazas) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; if (c) return true; }
    return false;
  };
  g.strokeStyle = ink; g.globalAlpha = 0.62; g.lineWidth = 0.8; g.beginPath();
  let row = 0;
  for (let a = Math.floor((v.cz - v.h / 2 / v.s) / st) * st; a < v.cz + v.h / 2 / v.s; a += st, row++) for (let b = Math.floor((v.cx - v.w / 2 / v.s) / st) * st; b < v.cx + v.w / 2 / v.s; b += st) {
    if (Math.abs(a) > plan.R || Math.abs(b) > plan.R) continue;
    const k = Math.round(a / st) * 131 + Math.round(b / st), x = b + noise1(k * 1.7, seed) * st * 0.45, z = a + noise1(k * 2.3 + 9, seed) * st * 0.45, i = Math.round((plan.R - x) / cell), j = Math.round((plan.R - z) / cell);
    if (noise1(k * 0.61, seed + 2) < -0.25 || i < 1 || j < 1 || i > n - 2 || j > n - 2 || plan.cover[j * n + i] < 200) continue;
    const o = j * n + i; if (Math.hypot(plan.h[o + 1] - plan.h[o - 1], plan.h[o + n] - plan.h[o - n]) / (2 * cell) > 0.3 || busy(x, z)) continue;
    const px = v.w / 2 - (x - v.cx) * v.s, py = v.h / 2 - (z - v.cz) * v.s, q = 3.2 + noise1(k, 3) * 0.7;
    g.moveTo(px - q, py); g.quadraticCurveTo(px - q * 0.7, py - q * 0.6, px - q * 1.05, py - q * 1.05); g.moveTo(px, py + 0.6); g.lineTo(px + q * 0.1, py - q * 1.5); g.moveTo(px + q, py); g.quadraticCurveTo(px + q * 0.75, py - q * 0.6, px + q * 1.15, py - q * 0.95);
    if (row % 9 === 8) { g.stroke(); g.beginPath(); }
  }
  g.stroke(); g.globalAlpha = 1;
  yield;
}

/** Kluft oder Lavaspalte: gebrochene Kanten (fest im Gelände verankert), Wände in Felsschraffen, dunkler Grund bzw. Glut mit Krusten */
interface Band { L: number[]; R: number[]; M: number[]; n: number; st: number; trace: (q: number) => void }
/** Ufer einer Spalte in Bildpunkten: alle zwei Meter ein Querschnitt mit den Breiten des Inselbaus; Klüfte und Lava ohne gewachsenes Ufer bekommen Zacken.
 *  Die Zacken hängen an der Länge in Metern, nicht am Ausschnitt. `trace(q)` legt das Band mit dem Anteil q seiner Breite als Pfad an. */
function riftBand(g: G2, f: PlanRift, v: ArtView, raw: boolean, seed: number): Band {
  const L: number[] = [], R: number[] = [], M: number[] = [], st = Math.max(2, 3.2 / v.s), pts = f.pts, jag = raw && !f.bank;
  let run = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ex = pts[i + 2] - pts[i], ez = pts[i + 3] - pts[i + 1], l = Math.hypot(ex, ez) || 1, n = Math.max(1, Math.round(l / st)), nx = ez / l, nz = -ex / l, last = i + 5 >= pts.length;
    for (let k = 0; k < n + (last ? 1 : 0); k++) {
      const t = k / n, m = run + l * t, x = pts[i] + ex * t, z = pts[i + 1] + ez * t, X = v.w / 2 - (x - v.cx) * v.s, Y = v.h / 2 - (z - v.cz) * v.s;
      const a = (bankAt(f, m, -1) + (jag ? f.w * (0.1 * noise1(m * 0.14, seed) + 0.055 * noise1(m * 0.47, seed + 3)) : 0)) * v.s, b = (bankAt(f, m, 1) + (jag ? f.w * (0.1 * noise1(m * 0.14 + 40, seed + 1) + 0.055 * noise1(m * 0.47, seed + 7)) : 0)) * v.s;
      // Norden oben, Osten rechts: beide Achsen sind im Bild gespiegelt
      L.push(X - nx * a, Y - nz * a); R.push(X + nx * b, Y + nz * b); M.push(X, Y);
    }
    run += l;
  }
  const n = M.length >> 1, trace = (q: number) => { g.beginPath(); for (let k = 0; k < n; k++) { const x = M[k * 2] + (L[k * 2] - M[k * 2]) * q, y = M[k * 2 + 1] + (L[k * 2 + 1] - M[k * 2 + 1]) * q; if (k) g.lineTo(x, y); else g.moveTo(x, y); } for (let k = n - 1; k >= 0; k--) g.lineTo(M[k * 2] + (R[k * 2] - M[k * 2]) * q, M[k * 2 + 1] + (R[k * 2 + 1] - M[k * 2 + 1]) * q); g.closePath(); };
  return { L, R, M, n, st, trace };
}
function riftArt(g: G2, f: PlanRift, v: ArtView, lw: number, seed: number): void {
  const lava = f.kind === 'lava', { L, R: Rr, M, n, st, trace } = riftBand(g, f, v, true, seed);
  // Wände: helle Felslavur, zum Grund hin dunkler
  trace(1); g.fillStyle = lava ? '#6b4a38' : '#8d7c60'; g.fill();
  trace(0.72); g.fillStyle = lava ? '#4a2a1e' : '#5d4c38'; g.fill();
  // die Sohle der Klüfte liegt unter dem Meeresspiegel (RIFT_LOOK in world/megaRifts.ts): unten steht die See, mit dunkler Wasserkante am Fels
  if (!lava) { trace(0.62); g.fillStyle = '#33474a'; g.fill(); }
  trace(lava ? 0.46 : 0.56); g.fillStyle = lava ? VELLUM.lava : '#7f9e9b'; g.fill();
  trace(lava ? 0.2 : 0.3); g.fillStyle = lava ? '#e59a45' : '#648684'; g.fill();
  // Schraffen fallen von beiden Kanten in die Tiefe
  g.strokeStyle = lava ? 'rgba(30,12,6,0.7)' : 'rgba(34,22,12,0.68)'; g.lineWidth = Math.max(0.6, lw * 0.62); g.beginPath();
  const gap = Math.max(1, Math.round(2.6 / (st * v.s)));
  for (let k = 0; k < n; k += gap) for (const E of [L, Rr]) { const d = 0.26 + 0.2 * (0.5 + 0.5 * noise1(k * 1.9 + (E === L ? 0 : 50), seed + 5)), sk = noise1(k * 0.9, seed + 6) * 1.6, x = E[k * 2], y = E[k * 2 + 1]; g.moveTo(x, y); g.lineTo(x + (M[k * 2] - x) * d * 1.25 + sk, y + (M[k * 2 + 1] - y) * d * 1.25); }
  g.stroke();
  if (lava) { g.strokeStyle = 'rgba(70,24,10,0.75)'; g.lineWidth = lw * 0.8; g.beginPath(); for (let k = 2; k < n - 2; k += 3) { const dx = L[k * 2] - Rr[k * 2], dy = L[k * 2 + 1] - Rr[k * 2 + 1], o = noise1(k * 1.3, seed + 8) * 0.2, l = (0.5 + 0.5 * noise1(k * 2.1, seed + 9)) * Math.hypot(dx, dy) * 0.16 + 1, x = M[k * 2] + dx * o, y = M[k * 2 + 1] + dy * o; g.moveTo(x - l, y); g.lineTo(x + l, y + 1); } g.stroke(); }
  // Kanten: kräftiger Strich auf der Schattenseite, feiner auf der Lichtseite
  g.fillStyle = VELLUM.ink; pen(g, L, false, lw * 1.35, { seed, wob: 0.25, shade: 0.9 }); pen(g, Rr, false, lw * 1.35, { seed: seed + 1, wob: 0.25, shade: 0.9 });
}

/** Lava der Vulkaninseln: Ströme mit dunkler Kruste, heller Ader und treibenden Schollen, Teiche am Fuß, Glutseen im Krater, haarfeine Glutspalten */
function lavaArt(g: G2, plan: IslandPlan, v: ArtView, lw: number, seed: number): void {
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  for (let q = 0; q < plan.lava.length; q++) {
    const L = plan.lava[q], p = toPx(L.pts, v), n = p.length >> 1, w = Math.max(L.w < 0.8 ? 0.9 : 2.2, L.w * 2 * v.s);
    if (boundsOut(p, v, w * 2 + 6)) continue;
    if (L.w < 0.8) { tracePath(g, p, false); g.strokeStyle = 'rgba(48,24,14,0.85)'; g.lineWidth = w + lw * 1.3; g.stroke(); g.strokeStyle = '#d4622a'; g.lineWidth = w; g.stroke(); continue; }
    // je Lage ein Zug: Kruste, Glut, helle Ader; am Fuß läuft der Strom zum Teich auseinander
    const ex = p[n * 2 - 4], ey = p[n * 2 - 3], lay = (k: number, col: string, add = 0): void => {
      tracePath(g, p, L.lake); g.strokeStyle = col; g.lineWidth = w * k + add; g.stroke();
      if (L.lake) { g.fillStyle = col; g.fill(); }
      if (L.pool) { g.beginPath(); g.ellipse(ex, ey, w * (0.42 + 0.6 * k) + add / 2, w * (0.34 + 0.5 * k) + add / 2, seed + q, 0, 6.2832); g.fillStyle = col; g.fill(); }
    };
    lay(1, '#33180e', lw * 2.6); lay(1, '#7a2f18'); lay(0.66, '#c9512a'); lay(0.26, '#f0a24c');
    if (w > 5) {
      // erkaltete Schollen quer zur Fließrichtung
      g.strokeStyle = 'rgba(58,22,12,0.8)'; g.lineWidth = lw * 0.75; g.beginPath();
      for (let k = 2; k < n - 1; k += 2) { const dx = p[k * 2 + 2] - p[k * 2 - 2], dy = p[k * 2 + 3] - p[k * 2 - 1], l = Math.hypot(dx, dy) || 1, o = noise1(k * 1.7 + q * 9, seed) * 0.32, a = w * (0.12 + 0.1 * noise1(k * 2.3, seed + q)), x = p[k * 2] - (dy / l) * w * o, y = p[k * 2 + 1] + (dx / l) * w * o; g.moveTo(x + (dy / l) * a, y - (dx / l) * a); g.lineTo(x - (dy / l) * a, y + (dx / l) * a); }
      g.stroke();
    }
  }
  g.restore();
}
/** Ein Fels: zackiger, gerundeter Umriss mit Licht- und Schattenseite, Gratlinie und (im Meer) feinen Brandungslinien */
function rockMark(g: G2, plan: IslandPlan, wx: number, wz: number, x: number, y: number, s: number, lw: number, seed: number): void {
  const n = 11, raw = new Float32Array(n * 2), k0 = noise1(seed, 11) * 0.22, tilt = noise1(seed, 5) * 3.1;
  for (let k = 0; k < n; k++) { const a = (k / n) * 6.2832, q = s * (0.92 + 0.3 * noise1(k * 2.3 + seed, 4)), ex = Math.cos(a) * q * (1.08 + k0), ey = Math.sin(a) * q * (0.86 - k0); raw[k * 2] = x + ex * Math.cos(tilt) - ey * Math.sin(tilt); raw[k * 2 + 1] = y + ex * Math.sin(tilt) + ey * Math.cos(tilt); }
  const p = relax(Float32Array.from(densify(raw, Math.max(3, s * 0.35))), 1), sea = s > 5 && seaDist(plan, wx, wz) > 1.5;
  if (sea) { g.strokeStyle = 'rgba(47,71,68,0.42)'; g.lineWidth = lw * 0.55; for (const [d, a0, a1] of [[1.34, 0.2, 2.7], [1.34, 3.5, 5.7], [1.66, 0.7, 2.2]] as const) { g.beginPath(); g.ellipse(x, y + s * 0.08, s * d * 1.06, s * d * 0.92, tilt, a0, a1); g.stroke(); } }
  else { g.beginPath(); g.ellipse(x + s * 0.3, y + s * 0.34, s * 1.02, s * 0.8, tilt, 0, 6.2832); g.fillStyle = 'rgba(44,28,10,0.24)'; g.fill(); }
  tracePath(g, p, true); g.fillStyle = '#b9a985'; g.fill();
  if (s < 5.5) { g.strokeStyle = 'rgba(58,38,20,0.78)'; g.lineWidth = lw * 0.62; g.stroke(); g.beginPath(); g.moveTo(x + s * 0.35, y - s * 0.4); g.lineTo(x + s * 0.02, y + s * 0.12); g.lineTo(x - s * 0.3, y + s * 0.42); g.lineWidth = lw * 0.45; g.stroke(); return; }
  // Schattenseite unten rechts: Lavur und Schraffur bleiben im Stein
  g.save(); g.clip();
  g.beginPath(); g.moveTo(x - s * 0.62, y + s * 1.5); g.lineTo(x - s * 0.16, y + s * 0.18); g.lineTo(x + s * 0.2, y - s * 0.12); g.lineTo(x + s * 0.5, y - s * 1.5); g.lineTo(x + s * 1.7, y - s * 1.5); g.lineTo(x + s * 1.7, y + s * 1.5); g.closePath(); g.fillStyle = 'rgba(86,64,36,0.42)'; g.fill();
  if (s > 4) { g.strokeStyle = 'rgba(48,30,14,0.55)'; g.lineWidth = 0.55; g.beginPath(); const st = Math.max(1.9, s * 0.17); for (let t = -s * 0.2; t < s * 2.4; t += st) { g.moveTo(x + t - s * 0.1, y - s * 0.55 + t * 0.12); g.lineTo(x + t - s * 0.85, y + s * 1.15); } g.stroke(); }
  g.restore();
  g.fillStyle = VELLUM.ink; pen(g, p, true, lw, { seed, wob: 0.18, shade: 0.9 });
  if (s > 4) { g.strokeStyle = 'rgba(48,30,14,0.8)'; g.lineWidth = lw * 0.6; g.beginPath(); g.moveTo(x + s * 0.42, y - s * 0.62); g.lineTo(x + s * 0.17, y - s * 0.1); g.lineTo(x - s * 0.14, y + s * 0.16); g.lineTo(x - s * 0.4, y + s * 0.66); g.moveTo(x - s * 0.14, y + s * 0.16); g.lineTo(x - s * 0.52, y - s * 0.06); g.stroke(); }
}
/** Klippen und Felswände: erst alle Umrisse, dann alle Flächen – angrenzende Stücke wachsen so zu einer Felskante zusammen; zuletzt Schattenseite und Risse */
function* crags(g: G2, plan: IslandPlan, v: ArtView, lw: number): Generator<void, void> {
  const seen: Float32Array[] = [];
  for (const q of plan.crags) { const p = toPx(q, v); if (!boundsOut(p, v, 12)) seen.push(p); }
  if (!seen.length) return;
  yield;
  const vul = plan.tone === 'vulkan', big = v.s > 2.2;
  const batch = function* (dx: number, dy: number, put: () => void): Generator<void, void> {
    for (let q = 0; q < seen.length; q++) {
      if (q % 160 === 0) g.beginPath();
      addPath(g, dx || dy ? seen[q].map((w, n) => w + (n & 1 ? dy : dx)) : seen[q], true);
      if (q % 160 === 159 || q === seen.length - 1) { put(); yield; }
    }
  };
  const d = Math.max(0.8, Math.min(6, 0.8 * v.s));
  yield* batch(d, d * 1.15, () => { g.fillStyle = 'rgba(44,28,10,0.3)'; g.fill('nonzero'); });
  yield* batch(0, 0, () => { g.strokeStyle = 'rgba(48,30,14,0.9)'; g.lineWidth = lw * (big ? 1.9 : 1.5); g.stroke(); });
  yield* batch(0, 0, () => { g.fillStyle = vul ? '#85776a' : plan.tone === 'kreide' ? '#ddd4b6' : plan.tone === 'nord' ? '#a9a596' : '#c0b08b'; g.fill('nonzero'); });
  // Wandfläche auf der Schattenseite (unten rechts), Grat dazwischen, Risse in Fallrichtung
  const lit = (p: Float32Array): boolean => { const n = p.length / 2, h = n >> 1, q = n - 1 - (h >> 1), k = h >> 1; return (p[q * 2] - p[k * 2]) * 0.62 + (p[q * 2 + 1] - p[k * 2 + 1]) * 0.78 > 0; };
  /** Punkt zwischen Lichtkante (t = 0) und Schattenkante (t = 1) an Stelle u der Länge */
  const at = (p: Float32Array, up: boolean, u: number, t: number, o: [number, number]): void => {
    const n = p.length / 2, h = n >> 1, f = Math.max(0, Math.min(h - 1.001, u * (h - 1))), k = Math.floor(f), e = f - k, m = n - 1 - k, w = up ? t : 1 - t;
    const ax = p[k * 2] + (p[k * 2 + 2] - p[k * 2]) * e, ay = p[k * 2 + 1] + (p[k * 2 + 3] - p[k * 2 + 1]) * e, bx = p[m * 2] + (p[m * 2 - 2] - p[m * 2]) * e, by = p[m * 2 + 1] + (p[m * 2 - 1] - p[m * 2 + 1]) * e;
    o[0] = ax + (bx - ax) * w; o[1] = ay + (by - ay) * w;
  };
  const o: [number, number] = [0, 0];
  for (const pass of [0, 1, 2] as const) for (let q = 0; q < seen.length; q++) {
    const p = seen[q], up = lit(p), h = p.length >> 2, len = Math.hypot(p[h * 2 - 2] - p[0], p[h * 2 - 1] - p[1]);
    if (q % 120 === 0) g.beginPath();
    const ridge = (k: number) => 0.4 + 0.2 * noise2(q * 1.7 + k * 0.9, k, 5);
    if (pass === 0) { for (let k = 0; k < h; k++) { at(p, up, k / (h - 1), ridge(k), o); if (k) g.lineTo(o[0], o[1]); else g.moveTo(o[0], o[1]); } for (let k = h - 1; k >= 0; k--) { at(p, up, k / (h - 1), 1, o); g.lineTo(o[0], o[1]); } g.closePath(); }
    else if (pass === 1) { if (len > 5) for (let k = 0; k < h; k++) { at(p, up, k / (h - 1), ridge(k), o); if (k) g.lineTo(o[0], o[1]); else g.moveTo(o[0], o[1]); } }
    else { const m = Math.max(1, Math.min(26, Math.round(len / 4.2))); for (let k = 0; k < m; k++) { const u = (k + 0.5) / m, j = noise2(q + k * 3.1, k, 8); at(p, up, u, 0.56 + 0.1 * j, o); g.moveTo(o[0], o[1]); at(p, up, u + (j - 0.5) * 0.05, 0.74 + 0.24 * noise2(k * 2.7, q, 9), o); g.lineTo(o[0], o[1]); } }
    if (q % 120 === 119 || q === seen.length - 1) {
      if (pass === 0) { g.fillStyle = vul ? 'rgba(46,32,26,0.42)' : 'rgba(104,78,44,0.4)'; g.fill(); }
      else { g.strokeStyle = pass === 1 ? 'rgba(48,30,14,0.7)' : 'rgba(48,30,14,0.55)'; g.lineWidth = lw * (pass === 1 ? 0.7 : 0.5); g.stroke(); }
      yield;
    }
  }
}
/** Platz der Titelkartusche in Blatt-Bildpunkten: Mitte und Größe */
export function titleBox(bw: number, bh: number): [number, number, number, number] {
  const k0 = bw < 900 || bh < 520 ? 0.62 : 1, cw = Math.min(330 * k0, bw * 0.3), ch = 84 * k0;
  return [84 * k0 + cw / 2, 68 * k0 + ch / 2, cw, ch];
}

/** Rauchfahne über dem höchsten Gipfel eines Feuerbergs, wie auf alten Karten: nur Federzeichnung, keine Aussage über den Boden */
function summitSmoke(g: G2, plan: IslandPlan, v: ArtView, u: number, seed: number): void {
  const top = plan.contours[plan.contours.length - 1], lake = plan.lava.find((q) => q.lake);
  let sx = 0, sz = 0, n = 1;
  // wo wirklich Glut steht: im Krater, sonst an der Quelle des längsten Stroms; nur ohne Vermessung auf dem Gipfel
  if (lake) { n = lake.pts.length / 2; for (let i = 0; i < lake.pts.length; i += 2) { sx += lake.pts[i]; sz += lake.pts[i + 1]; } }
  else if (plan.lava.length) { const q = plan.lava.reduce((a, b) => (b.pts.length > a.pts.length ? b : a)); sx = q.pts[0]; sz = q.pts[1]; }
  else {
    if (!top || plan.maxH < 18 || !top.lines.length) return;
    let L = top.lines[0]; for (const q of top.lines) if (q.length > L.length) L = q;
    n = L.length / 2; for (let i = 0; i < L.length; i += 2) { sx += L[i]; sz += L[i + 1]; }
  }
  const x = v.w / 2 - (sx / n - v.cx) * v.s, y = v.h / 2 - (sz / n - v.cz) * v.s, r = rng(seed + 77), k = Math.max(0.7, Math.min(2.2, u));
  g.save(); g.lineCap = 'round';
  // Ballen im Zickzack: erst alle Ränder in Tinte, darüber alle Flächen – so bleibt nur der Umriss der ganzen Wolke stehen
  const puff: [number, number, number][] = [];
  for (let i = 0; i < 17; i++) { const t = i / 16, side = (i % 3) - 1; puff.push([x + (Math.pow(t, 1.5) * 66 + side * (2 + t * 13) + (r() - 0.5) * 4) * k, y - (5 + t * 78 + (r() - 0.5) * 5) * k, (3.4 + t * 12 + r() * 3) * k]); }
  const rim = 1.05 * Math.sqrt(k);
  g.fillStyle = 'rgba(58,36,20,0.9)'; for (const [px, py, R] of puff) { g.beginPath(); g.arc(px, py, R + rim, 0, 6.2832); g.fill(); }
  g.fillStyle = '#d9caa9'; for (const [px, py, R] of puff) { g.beginPath(); g.arc(px, py, R, 0, 6.2832); g.fill(); }
  // Schattenseite: kurze Bögen rechts unten in jedem Ballen, dazu ein Hauch Asche
  g.strokeStyle = 'rgba(58,36,20,0.5)'; g.lineWidth = 0.75 * Math.sqrt(k); g.beginPath();
  for (const [px, py, R] of puff) for (const q of [0.74, 0.5]) { const a = 0.15 + r() * 0.3, b = a + 0.7 + r() * 0.6; g.moveTo(px + Math.cos(a) * R * q, py + Math.sin(a) * R * q); g.arc(px, py, R * q, a, b); }
  g.stroke();
  g.fillStyle = 'rgba(96,74,54,0.16)'; for (const [px, py, R] of puff) { g.beginPath(); g.arc(px + R * 0.32, py + R * 0.34, R * 0.7, 0, 6.2832); g.fill(); }
  // Glutrand und Funken am Schlot
  g.beginPath(); g.ellipse(x, y, 8 * k, 3.6 * k, 0, 0, 6.2832); g.fillStyle = '#8f3218'; g.fill(); g.strokeStyle = 'rgba(40,20,10,0.95)'; g.lineWidth = 1.1 * Math.sqrt(k); g.stroke();
  g.beginPath(); g.ellipse(x, y + 0.5 * k, 5 * k, 1.9 * k, 0, 0, 6.2832); g.fillStyle = '#e28a3a'; g.fill();
  g.strokeStyle = 'rgba(176,66,28,0.9)'; g.lineWidth = 1 * Math.sqrt(k); g.beginPath();
  for (let i = 0; i < 7; i++) { const a = -2.7 + i * 0.36 + r() * 0.16, q = (10 + r() * 9) * k; g.moveTo(x + Math.cos(a) * q * 0.6, y + Math.sin(a) * q * 0.55); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.95); }
  g.stroke(); g.restore();
}

/** Lage der Insel-Vorschau: Küste und Stege füllen drei Viertel des Halbmessers (auch in einem runden Rahmen), ringsum bleibt Wasser für eigene Zeichen */
export function previewSheet(o: Pick<IslandPlan, 'coast' | 'piers' | 'box'>, w: number, h: number): PlanSheet {
  let far = 20;
  const grow = (x: number, z: number) => { far = Math.max(far, Math.hypot(x - o.box.x, z - o.box.z)); };
  for (let i = 0; i < o.coast.length; i += 2) grow(o.coast[i], o.coast[i + 1]);
  for (const p of o.piers) grow(p[2], p[3]);
  const base = (Math.min(w, h) * 0.5 * 0.76) / far;
  return { cx: o.box.x, cz: o.box.z, sx: w / 2 / base, sz: h / 2 / base, base };
}

/** Das ganze Blatt zeichnen (Ausschnitt `v`). `bare` = nur Flachwasser und Land auf durchsichtigem Grund: kein Papier, keine Schrift, keine Zier, kein Rahmen */
export function* paintPlan(g: G2, plan: IslandPlan, v: ArtView, sheet: PlanSheet, bare = false): Generator<void, void> {
  yield* paperSteps();
  const P = VELLUM, z = v.s / sheet.base, lw = Math.max(0.75, Math.min(1.9, 0.85 * Math.pow(z, 0.42))), T = TONE[plan.tone];
  const X = (x: number) => v.w / 2 - (x - v.cx) * v.s, Y = (q: number) => v.h / 2 - (q - v.cz) * v.s;
  const x0 = X(sheet.cx + sheet.sx), y0 = Y(sheet.cz + sheet.sz), x1 = X(sheet.cx - sheet.sx), y1 = Y(sheet.cz - sheet.sz), W = x1 - x0, H = y1 - y0, u = z;
  const seed = hashText(plan.id);
  g.save();
  g.lineJoin = 'round'; g.lineCap = 'round';
  // ---- Tisch und Papier ----
  const grid = gridStep(sheet.sz);
  if (!bare) { g.fillStyle = P.table; g.fillRect(0, 0, v.w, v.h); g.fillStyle = P.paper; g.fillRect(x0, y0, W, H); }
  g.save(); g.beginPath(); g.rect(x0, y0, W, H); g.clip();
  if (!bare) {
    const lg = g.createRadialGradient(x0 + W * 0.42, y0 + H * 0.4, 0, x0 + W * 0.5, y0 + H * 0.5, Math.hypot(W, H) * 0.56);
    lg.addColorStop(0, 'rgba(236,220,182,0.75)'); lg.addColorStop(0.55, 'rgba(214,194,150,0.2)'); lg.addColorStop(1, 'rgba(110,78,38,0.5)');
    g.fillStyle = lg; g.fillRect(x0, y0, W, H);
    // Wasserflecken und Alterung
    const r = rng(seed);
    for (let k = 0; k < 9; k++) {
      const fx = x0 + r() * W, fy = y0 + r() * H, fr = (0.05 + r() * 0.16) * H;
      const q = g.createRadialGradient(fx, fy, fr * 0.55, fx, fy, fr); q.addColorStop(0, 'rgba(120,84,38,0.05)'); q.addColorStop(0.9, 'rgba(110,74,32,0.12)'); q.addColorStop(1, 'rgba(110,74,32,0)');
      g.fillStyle = q; g.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
    }
    paperOver(g, Math.max(0, x0), Math.max(0, y0), Math.min(v.w, x1) - Math.max(0, x0), Math.min(v.h, y1) - Math.max(0, y0), 0.42, 0.36, x0, y0, Math.max(1, Math.min(1.3, u * 0.7)));
    yield;
    // ---- Planquadrate ----
    g.strokeStyle = 'rgba(58,36,18,0.16)'; g.lineWidth = 0.7; g.beginPath();
    for (let q = Math.ceil((sheet.cx - sheet.sx) / grid) * grid; q < sheet.cx + sheet.sx; q += grid) { g.moveTo(X(q), y0); g.lineTo(X(q), y1); }
    for (let q = Math.ceil((sheet.cz - sheet.sz) / grid) * grid; q < sheet.cz + sheet.sz; q += grid) { g.moveTo(x0, Y(q)); g.lineTo(x1, Y(q)); }
    g.stroke();
  }
  // ---- Meer: Lavur in Stufen, Wasserlinien ----
  const C = toPx(plan.coast, v), sm = relax(Float32Array.from(C), 6);
  {
    // auf einem Sechstel der Auflösung getuscht und weich vergrößert: eine Lavur ohne Stufen, und breite Striche kosten fast nichts
    const q = 1 / 6, wash = makeCanvas(Math.max(2, Math.ceil(v.w * q)), Math.max(2, Math.ceil(v.h * q))), wg = ctx2d(wash, true);
    wg.scale(q, q); wg.lineJoin = 'round'; wg.strokeStyle = `rgba(${bare ? '150,214,208' : P.sea},0.055)`;
    for (const m of [4, 7, 10, 14, 18, 23, 28, 34, 40, 47, 55, 64]) { wg.lineWidth = m * 2 * Math.max(v.s, 0.6) * (plan.R > 260 ? 1.5 : 1); tracePath(wg, sm, true); wg.stroke(); }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(wash as CanvasImageSource, 0, 0, wash.width / q, wash.height / q);
  }
  yield;
  g.fillStyle = bare ? '#bfe6e0' : P.waterInk;
  const near = Math.max(2.2, Math.min(9, 3.1 * Math.pow(z, 0.75)));
  let off = near * 0.95;
  for (let k = 0; k < 6; k++) {
    g.globalAlpha = [0.72, 0.56, 0.42, 0.3, 0.2, 0.13][k];
    const o = relax(offsetPoly(k ? relax(Float32Array.from(C), 3 + k * 5) : C, off, 2), 1 + k * 2);
    pen(g, o, true, lw * (0.78 - k * 0.07), { seed: seed + k * 3, wob: 0.6 + k * 0.25, len: 22 });
    off += near * (1.1 + k * 0.34);
    yield;
  }
  g.globalAlpha = 1;
  g.restore();
  // ---- Land ----
  g.save();
  tracePath(g, C, true); const beach = T.beach ?? P.beach; g.fillStyle = `rgb(${beach})`; g.fill(); g.clip();
  const tile = reliefTile(plan, T.low, T.high, beach.split(',').map(Number), 0.85);
  yield;
  const cell = (plan.R * 2) / (plan.n - 1);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.globalAlpha = 0.9;
  g.drawImage(tile as CanvasImageSource, X(plan.R) - (cell * v.s) / 2, Y(plan.R) - (cell * v.s) / 2, plan.n * cell * v.s, plan.n * cell * v.s);
  g.globalAlpha = 1;
  paperOver(g, 0, 0, v.w, v.h, 0.34, 0.3, x0, y0, Math.max(1, Math.min(1.3, u * 0.7)));
  // Strand: Punktierung entlang des Ufers
  const nC = C.length >> 1, sg = areaOf(C) > 0 ? -1 : 1, bw = Math.max(5, 7 * v.s);
  g.fillStyle = 'rgba(92,60,26,0.62)';
  const rr = rng(seed + 9), perim = Math.max(1, Math.round((Math.hypot(C[2] - C[0], C[3] - C[1]) / 5.5)));
  for (let i = 0; i < nC; i++) {
    const j = (i + 1) % nC, ax = C[i * 2], ay = C[i * 2 + 1], bx = C[j * 2], by = C[j * 2 + 1], l = Math.hypot(bx - ax, by - ay) || 1;
    if (Math.max(ax, bx) < -bw || Math.min(ax, bx) > v.w + bw || Math.max(ay, by) < -bw || Math.min(ay, by) > v.h + bw) continue;
    const nx = ((by - ay) / l) * sg, ny = (-(bx - ax) / l) * sg;
    for (let k = 0; k < perim * 3; k++) { const t = rr(), d = 1.5 + Math.pow(rr(), 1.7) * bw, s = 0.45 + rr() * 0.5; g.fillRect(ax + (bx - ax) * t + nx * d, ay + (by - ay) * t + ny * d, s, s); }
    if (i % 60 === 59) yield;
  }
  yield;
  // ---- Spalten: Kanal, Lava, Kluft ----
  // Wasserläufe gemeinsam: erst alle Ufer, dann das Wasser – so steht an Einmündungen kein Strich quer im Kanal
  const wet = plan.rifts.filter((f) => f.kind === 'kanal' || f.kind === 'sund').map((f) => riftBand(g, f, v, false, seed));
  if (wet.length) {
    for (const b of wet) { b.trace(1); g.strokeStyle = P.ink; g.lineWidth = lw * 2.4; g.stroke(); }
    for (const b of wet) { b.trace(1); g.fillStyle = '#8fa9a4'; g.fill(); }
    g.fillStyle = 'rgba(47,71,68,0.24)';
    for (const k of [0.62, 0.3]) for (const b of wet) { b.trace(k); g.fill(); }
    yield;
  }
  for (const f of plan.rifts) if (f.kind === 'kluft' || f.kind === 'lava') { riftArt(g, f, v, lw, seed + f.pts.length); yield; }
  // ---- Höhenlinien, Schraffen ----
  g.fillStyle = 'rgba(96,58,24,0.72)';
  for (const c of plan.contours) {
    for (const L of c.lines) {
      const p = contourPx(L, v);
      if (boundsOut(p, v, 4)) continue;
      pen(g, p, false, c.major ? lw * 0.95 : lw * 0.55, { seed: seed + Math.round(c.y), wob: 0.25, len: 18 });
    }
    yield;
  }
  g.strokeStyle = 'rgba(70,42,18,0.62)';
  const Hc = plan.hach;
  for (const pass of [0, 1]) {
    g.lineWidth = lw * (pass ? 0.95 : 0.55); g.beginPath();
    for (let i = 0; i < Hc.length; i += 5) { if ((Hc[i + 4] > 0.5 ? 1 : 0) !== pass) continue; const ax = X(Hc[i]), ay = Y(Hc[i + 1]); if (ax < -20 || ay < -20 || ax > v.w + 20 || ay > v.h + 20) continue; g.moveTo(ax, ay); g.lineTo(X(Hc[i + 2]), Y(Hc[i + 3])); }
    g.stroke();
    yield;
  }
  g.restore();
  // ---- Grasbüschel: das alte Kartenzeichen für Wiese, abseits von Wegen und Bauten ----
  yield* meadow(g, plan, v, T.treeInk, seed);
  // ---- Plätze und Wege ----
  for (const q of plan.plazas) { const p = toPx(q, v); tracePath(g, p, true); g.fillStyle = P.plaza; g.globalAlpha = 0.82; g.fill(); g.globalAlpha = 1; }
  if (v.s > 1.6) {
    // Pflaster: kurze versetzte Fugen
    g.strokeStyle = 'rgba(88,58,28,0.26)'; g.lineWidth = 0.6;
    for (const q of plan.plazas) {
      const p = toPx(q, v); if (boundsOut(p, v, 0)) continue;
      g.save(); tracePath(g, p, true); g.clip();
      let ax = 1e9, ay = 1e9, bx = -1e9, by = -1e9; for (let i = 0; i < p.length; i += 2) { ax = Math.min(ax, p[i]); bx = Math.max(bx, p[i]); ay = Math.min(ay, p[i + 1]); by = Math.max(by, p[i + 1]); }
      ax = Math.max(ax, -20); ay = Math.max(ay, -20); bx = Math.min(bx, v.w + 20); by = Math.min(by, v.h + 20);
      const s = Math.max(6, 3.2 * v.s); g.beginPath();
      for (let y = Math.floor(ay / s) * s, k = 0; y < by; y += s, k++) for (let x = Math.floor(ax / s) * s + (k % 2) * s * 0.5; x < bx; x += s) { if (noise1(x * 0.37 + k * 5.1, 8) < -0.05) continue; g.moveTo(x, y); g.lineTo(x + s * 0.55, y + noise1(x, k) * 0.8); g.moveTo(x + s * 0.55, y); g.lineTo(x + s * 0.55, y + s * 0.6); }
      g.stroke(); g.restore();
    }
  }
  g.strokeStyle = P.fine;
  for (const q of plan.plazas) { const p = toPx(q, v); tracePath(g, p, true); g.lineWidth = lw * 0.7; g.stroke(); }
  yield;
  const ways = plan.paths.map((q) => ({ q, p: toPx(q.pts, v) })).filter((o) => !boundsOut(o.p, v, 30));
  const minW = (hw: number) => Math.max(2.4, hw * 2 * v.s);
  g.lineCap = 'butt';
  for (const { q, p } of ways) if (q.kind === 'strasse') { tracePath(g, p, false); g.strokeStyle = 'rgba(58,34,14,0.8)'; g.lineWidth = minW(q.hw) + lw * 1.5; g.stroke(); }
  for (const { q, p } of ways) if (q.kind === 'strasse') { tracePath(g, p, false); g.strokeStyle = P.road; g.lineWidth = minW(q.hw); g.stroke(); }
  for (const { q, p } of ways) if (q.kind === 'pfad') { g.setLineDash([Math.max(3, 2.2 * v.s), Math.max(2.6, 1.7 * v.s)]); tracePath(g, p, false); g.strokeStyle = 'rgba(74,42,16,0.88)'; g.lineWidth = Math.max(1.1, lw * 1.35); g.stroke(); g.setLineDash([]); }
  for (const { q, p } of ways) if (q.kind === 'treppe') {
    const w = minW(q.hw); tracePath(g, p, false); g.strokeStyle = P.ink; g.lineWidth = w + lw * 1.6; g.stroke(); tracePath(g, p, false); g.strokeStyle = '#e4d2a8'; g.lineWidth = w; g.stroke();
    // Stufen quer
    g.strokeStyle = 'rgba(52,30,12,0.85)'; g.lineWidth = lw * 0.7; g.beginPath();
    const st = Math.max(2.4, 1.1 * v.s);
    for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy) || 1; for (let t = st * 0.5; t < l; t += st) { const x = p[i] + (dx * t) / l, y = p[i + 1] + (dy * t) / l; g.moveTo(x - (dy / l) * w * 0.5, y + (dx / l) * w * 0.5); g.lineTo(x + (dy / l) * w * 0.5, y - (dx / l) * w * 0.5); } }
    g.stroke();
  }
  g.lineCap = 'round';
  yield;
  // ---- Brücken über Spalten ----
  for (const f of plan.rifts) {
    const p = toPx(f.pts, v), q = toPx(f.cross, v), w = (f.neck ?? f.w) * v.s;
    for (let i = 0; i < q.length; i += 2) {
      // Richtung der Spalte an der Kreuzung
      let best = 1e18, dx = 1, dy = 0; for (let k = 0; k + 3 < p.length; k += 2) { const mx = (p[k] + p[k + 2]) / 2, my = (p[k + 1] + p[k + 3]) / 2, d = (mx - q[i]) ** 2 + (my - q[i + 1]) ** 2; if (d < best) { best = d; dx = p[k + 2] - p[k]; dy = p[k + 3] - p[k + 1]; } }
      const l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, h = w * 0.5 + 3 * v.s, bw2 = Math.max(3, (f.wide ? 9.2 : 4.6) * v.s); // Fahrbahn wie BRIDGE_DECK_HW im Inselbau
      g.lineCap = 'butt'; g.beginPath(); g.moveTo(q[i] - nx * h, q[i + 1] - ny * h); g.lineTo(q[i] + nx * h, q[i + 1] + ny * h); g.strokeStyle = P.ink; g.lineWidth = bw2 + lw * 2.4; g.stroke(); g.strokeStyle = '#d6c096'; g.lineWidth = bw2; g.stroke(); g.lineCap = 'round';
    }
  }
  // ---- Bäume, Felsen ----
  const TR = plan.trees; g.strokeStyle = T.treeInk;
  const tk = Math.max(2.1, Math.min(9, 1.9 * v.s + 0.8));
  const order: number[] = []; for (let i = 0; i < TR.length; i += 3) order.push(i); order.sort((a, b) => TR[b + 1] - TR[a + 1]);
  for (let k = 0; k < order.length; k++) {
    const i = order[k], x = X(TR[i]), y = Y(TR[i + 1]); if (x < -12 || y < -12 || x > v.w + 12 || y > v.h + 12) continue;
    const s = tk * (0.82 + 0.4 * noise2(i, 3, 7));
    g.beginPath(); g.ellipse(x + s * 0.5, y + s * 0.5, s * 0.95, s * 0.6, 0, 0, 6.2832); g.fillStyle = 'rgba(44,28,10,0.3)'; g.fill();
    g.beginPath(); for (let q = 0; q < 5; q++) { const a = (q / 5) * 6.2832 + i; g.moveTo(x + Math.cos(a) * s * 0.42 + s * 0.52, y - s * 0.3 + Math.sin(a) * s * 0.36); g.arc(x + Math.cos(a) * s * 0.42, y - s * 0.3 + Math.sin(a) * s * 0.36, s * 0.52, 0, 6.2832); }
    g.lineWidth = lw * 0.9; g.stroke(); g.fillStyle = T.tree; g.fill();
    g.beginPath(); g.arc(x - s * 0.1, y - s * 0.45, s * 0.34, 3.4, 5.4); g.moveTo(x + s * 0.5, y - s * 0.1); g.arc(x + s * 0.2, y - s * 0.1, s * 0.3, 0, 1.7); g.lineWidth = lw * 0.5; g.stroke();
    if (k % 90 === 89) yield;
  }
  yield* crags(g, plan, v, lw);
  if (plan.lava.length) { lavaArt(g, plan, v, lw, seed); yield; }
  const [tx, ty, tw, th] = titleBox(W / u, H / u);
  for (let i = 0; i < plan.rocks.length; i += 3) {
    const x = X(plan.rocks[i]), y = Y(plan.rocks[i + 1]), s = Math.max(1.5, plan.rocks[i + 2] * v.s); if (x < -s || y < -s || x > v.w + s || y > v.h + s) continue;
    const bx = (x - x0) / u, by = (y - y0) / u, bs = s / u;
    if (!bare && (Math.abs(bx - tx) < tw * 0.62 + bs && Math.abs(by - ty) < th * 0.72 + bs) || (bx < 100 + barLength(sheet.sz) * sheet.base + bs && by > H / u - 100 - bs)) continue; // Titel und Maßstab bleiben frei
    if (s < 2.6) { g.beginPath(); g.arc(x, y, s, 0, 6.2832); g.fillStyle = '#9b8a6c'; g.fill(); g.strokeStyle = 'rgba(48,30,14,0.75)'; g.lineWidth = 0.7; g.stroke(); continue; }
    rockMark(g, plan, plan.rocks[i], plan.rocks[i + 1], x, y, s, lw, i);
  }
  yield;
  // ---- Ufermauer und Riff ----
  if (plan.quay) { const p = toPx(plan.quay, v); tracePath(g, p, false); g.strokeStyle = P.ink; g.lineWidth = Math.max(2.4, 1.7 * v.s); g.stroke(); tracePath(g, p, false); g.strokeStyle = '#bfa980'; g.lineWidth = Math.max(1, 0.95 * v.s); g.stroke(); }
  if (plan.reef) {
    const p = toPx(plan.reef, v); g.strokeStyle = P.waterInk; g.lineWidth = lw * 0.9; g.beginPath(); const q = rng(seed + 4);
    for (let i = 0; i + 3 < p.length; i += 2) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), m = Math.max(1, Math.round(l / 9)); for (let k = 0; k < m; k++) { const x = p[i] + ((p[i + 2] - p[i]) * k) / m + (q() - 0.5) * 5, y = p[i + 1] + ((p[i + 3] - p[i + 1]) * k) / m + (q() - 0.5) * 5, s = 1.6 + q() * 1.8; g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); } }
    g.stroke();
  }
  // ---- Küste ----
  g.fillStyle = P.ink;
  pen(g, C, true, lw * 1.9, { seed, wob: 0.45, shade: 0.85, len: 16 });
  yield;
  // ---- Stege ----
  for (const q of plan.piers) {
    const ax = X(q[0]), ay = Y(q[1]), bx = X(q[2]), by = Y(q[3]), l = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / l, dy = (by - ay) / l, w = Math.max(1.7, q[4] * v.s);
    g.lineCap = 'butt'; g.beginPath(); g.moveTo(ax + 1.5, ay + 2); g.lineTo(bx + 1.5, by + 2); g.strokeStyle = 'rgba(34,40,36,0.35)'; g.lineWidth = w * 2 + lw * 2; g.stroke();
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.strokeStyle = P.ink; g.lineWidth = w * 2 + lw * 1.8; g.stroke(); g.strokeStyle = P.wood; g.lineWidth = w * 2; g.stroke();
    g.beginPath(); const st = Math.max(2.2, 0.9 * v.s); for (let t = st; t < l; t += st) { g.moveTo(ax + dx * t - dy * w, ay + dy * t + dx * w); g.lineTo(ax + dx * t + dy * w, ay + dy * t - dx * w); } g.strokeStyle = 'rgba(52,30,12,0.6)'; g.lineWidth = 0.6; g.stroke();
    g.fillStyle = P.ink; for (let t = 0; t <= l; t += Math.max(9, 7 * v.s)) for (const s of [-1, 1]) { g.beginPath(); g.arc(ax + dx * t - dy * (w + lw) * s, ay + dy * t + dx * (w + lw) * s, Math.max(0.9, 0.42 * v.s), 0, 6.2832); g.fill(); }
    g.lineCap = 'round';
  }
  // ---- Mauern ----
  for (const q of plan.walls) {
    const p = toPx(q.pts, v); if (boundsOut(p, v, 10)) continue;
    if (q.low) { tracePath(g, p, false); g.strokeStyle = 'rgba(52,30,12,0.85)'; g.lineWidth = Math.max(0.9, Math.min(2.4, q.hw * 2 * v.s)); g.stroke(); continue; }
    const w = Math.max(2.4, q.hw * 2 * v.s); g.lineCap = 'butt'; g.lineJoin = 'miter';
    g.save(); g.translate(1.6, 1.9); tracePath(g, p, false); g.strokeStyle = 'rgba(40,24,10,0.35)'; g.lineWidth = w; g.stroke(); g.restore();
    tracePath(g, p, false); g.strokeStyle = P.ink; g.lineWidth = w + lw * 1.7; g.stroke(); tracePath(g, p, false); g.strokeStyle = '#b7a684'; g.lineWidth = w; g.stroke();
    // Zinnen: Kerben auf beiden Rändern
    g.strokeStyle = P.ink; g.lineWidth = Math.max(0.8, w * 0.28); g.beginPath(); const st = Math.max(3.6, 1.7 * v.s);
    for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = Math.hypot(dx, dy) || 1; for (let t = st * 0.5; t < l; t += st) { const x = p[i] + (dx * t) / l, y = p[i + 1] + (dy * t) / l, e = w * 0.5 + lw * 1.1; for (const s of [-1, 1]) { g.moveTo(x - (dy / l) * e * s - (dx / l) * st * 0.22, y + (dx / l) * e * s - (dy / l) * st * 0.22); g.lineTo(x - (dy / l) * e * s + (dx / l) * st * 0.22, y + (dx / l) * e * s + (dy / l) * st * 0.22); } } }
    g.stroke(); g.lineCap = 'round'; g.lineJoin = 'round';
  }
  yield;
  // ---- Bauten (von Norden nach Süden, damit Schatten richtig fallen) ----
  const B = plan.buildings.map((b, i) => ({ b, i, y: b.poly[1] })).sort((a, b) => b.y - a.y);
  for (let k = 0; k < B.length; k++) { building(g, B[k].b, v, lw, seed + B[k].i); if (k % 24 === 23) yield; }
  if (bare) { g.restore(); return; }
  // ---- Höhenzahlen ----
  g.font = `700 ${Math.min(14, (W / u < 900 || H / u < 520 ? 7.6 : 9.6) + z * 1.4)}px "Alegreya Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  const nums: number[] = [];
  for (let ci = plan.contours.length - 1; ci >= 0; ci--) {
    const c = plan.contours[ci];
    if (!c.major && plan.contours.length > 5) continue;
    let L: Float32Array | null = null; for (const q of c.lines) if (!L || q.length > L.length) L = q;
    if (!L || L.length < 40) continue;
    // flachste Stelle in der unteren Hälfte der Linie: dort liest man die Zahl
    let i = 4, bs = 1e9; for (let k = 4; k + 5 < L.length; k += 2) { const ax = L[k + 4] - L[k - 4], az = L[k + 5] - L[k - 3], q = Math.abs(az) / (Math.hypot(ax, az) || 1) + (L[k + 1] - plan.box.z) / (plan.box.hz * 4); if (q < bs) { bs = q; i = k; } }
    const x = X(L[i] + driftX(L[i], L[i + 1])), y = Y(L[i + 1] + driftZ(L[i], L[i + 1])); let a = Math.atan2(Y(L[i + 5]) - Y(L[i - 3]), X(L[i + 4]) - X(L[i - 4])); if (a > 1.57) a -= Math.PI; if (a < -1.57) a += Math.PI;
    let tight = false; for (let q = 0; q < nums.length; q += 2) if (Math.hypot(nums[q] - x, nums[q + 1] - y) < 22) tight = true; if (tight) continue; nums.push(x, y);
    g.save(); g.translate(x, y); g.rotate(a); g.lineWidth = 3.4; g.strokeStyle = plan.tone === 'vulkan' ? 'rgba(206,190,164,0.72)' : 'rgba(222,208,164,0.78)'; g.strokeText(String(Math.round(c.y)), 0, 0); g.fillStyle = 'rgba(74,40,14,0.98)'; g.fillText(String(Math.round(c.y)), 0, 0); g.restore();
  }
  if (plan.tone === 'vulkan') summitSmoke(g, plan, v, u, seed);
  yield;
  // ---- Zier: nur auf freiem Meer ----
  yield* planOrnaments(g, plan, sheet, x0, y0, W, H, u, seed);
  // ---- Rahmen ----
  // auf kleinen Blättern (Handy) ein schmalerer Rahmen mit kleineren Buchstaben
  const f0 = W / u < 900 || H / u < 520 ? 0.64 : 1, fi = 9 * f0 * u, fm = 40 * f0 * u;
  const O = VELLUM_ORN, bd = 13 * f0 * u, letters = 'ABCDEFGHIKLMNOPQRSTUVWXYZ';
  const nx = Math.ceil((-sheet.cx - sheet.sx) / grid), nz = Math.ceil((sheet.cz + sheet.sz) / grid);
  gradFrame(g, x0 + fi, y0 + fi, x1 - fi, y1 - fi, bd, (grid / 2) * v.s, (grid / 2) * v.s, X(0), Y(0), O);
  g.font = `400 ${11.5 * Math.max(0.78, f0) * u}px ${FELL}`; g.fillStyle = P.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let q = nx, k = 0; q * grid < sheet.sx - sheet.cx - grid * 0.4; q++, k++) { const x = X((-(q + 0.5)) * grid); if (x < x0 + fm || x > x1 - fm) continue; const t = letters[k % letters.length]; g.fillText(t, x, y0 + fi + bd * 1.95); g.fillText(t, x, y1 - fi - bd * 1.95); }
  for (let q = nz, k = 0; q * grid > sheet.cz - sheet.sz + grid * 0.4; q--, k++) { const y = Y((q - 0.5) * grid); if (y < y0 + fm || y > y1 - fm) continue; const t = String(k + 1); g.fillText(t, x0 + fi + bd * 1.95, y); g.fillText(t, x1 - fi - bd * 1.95, y); }
  yield;
  // ---- Falze, Blattrand ----
  for (const f of [0.25, 0.5, 0.75]) { const x = x0 + W * f, q = g.createLinearGradient(x - 9 * u, 0, x + 9 * u, 0); q.addColorStop(0, 'rgba(60,38,14,0)'); q.addColorStop(0.45, 'rgba(60,38,14,0.13)'); q.addColorStop(0.5, 'rgba(255,240,205,0.2)'); q.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = q; g.fillRect(x - 9 * u, y0, 18 * u, H); }
  { const y = y0 + H * 0.5, q = g.createLinearGradient(0, y - 9 * u, 0, y + 9 * u); q.addColorStop(0, 'rgba(60,38,14,0)'); q.addColorStop(0.45, 'rgba(60,38,14,0.12)'); q.addColorStop(0.5, 'rgba(255,240,205,0.18)'); q.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = q; g.fillRect(x0, y - 9 * u, W, 18 * u); }
  const e = 46 * u;
  for (const [ax, ay, bx, by, rx, ry, rw, rh] of [[x0, 0, x0 + e, 0, x0, y0, e, H], [x1, 0, x1 - e, 0, x1 - e, y0, e, H], [0, y0, 0, y0 + e, x0, y0, W, e], [0, y1, 0, y1 - e, x0, y1 - e, W, e]] as const) { const q = g.createLinearGradient(ax, ay, bx, by); q.addColorStop(0, 'rgba(58,34,10,0.62)'); q.addColorStop(0.35, 'rgba(74,46,16,0.22)'); q.addColorStop(1, 'rgba(74,46,16,0)'); g.fillStyle = q; g.fillRect(rx, ry, rw, rh); }
  g.restore();
}

/** Seitenlänge der Planquadrate in Metern */
export const gridStep = (R: number): number => (R < 90 ? 20 : R < 170 ? 40 : R < 320 ? 60 : R < 560 ? 100 : 200);
/** Runde Länge des Maßstabs in Metern */
export const barLength = (R: number): number => (R < 90 ? 40 : R < 170 ? 80 : R < 320 ? 120 : R < 560 ? 200 : 400);

function* planOrnaments(g: G2, plan: IslandPlan, sheet: PlanSheet, x0: number, y0: number, W: number, H: number, u: number, seed: number): Generator<void, void> {
  const O = VELLUM_ORN, bw = W / u, bh = H / u;
  const mAt = (px: number, py: number): number => seaDist(plan, sheet.cx + sheet.sx - px / sheet.base, sheet.cz + sheet.sz - py / sheet.base) * sheet.base;
  const at = (px: number, py: number): [number, number] => [x0 + px * u, y0 + py * u];
  /** Platz in Blatt-Bildpunkten frei von Land? */
  const free = (px: number, py: number, rad: number) => mAt(px, py) > rad;
  const compact = bw < 900 || bh < 520, k0 = compact ? 0.62 : 1;
  const used: [number, number, number][] = [];
  /** keine Klippe unter der Zeichnung */
  const clear = (px: number, py: number, rad: number) => { for (let i = 0; i < plan.rocks.length; i += 3) if (Math.hypot((sheet.cx + sheet.sx - plan.rocks[i]) * sheet.base - px, (sheet.cz + sheet.sz - plan.rocks[i + 1]) * sheet.base - py) < rad * 0.86 + plan.rocks[i + 2] * sheet.base) return false; const rf = plan.reef; if (rf) for (let i = 0; i + 3 < rf.length; i += 2) for (let t = 0; t <= 1; t += 0.125) if (Math.hypot((sheet.cx + sheet.sx - rf[i] - (rf[i + 2] - rf[i]) * t) * sheet.base - px, (sheet.cz + sheet.sz - rf[i + 1] - (rf[i + 3] - rf[i + 1]) * t) * sheet.base - py) < rad * 0.8) return false; return true; };
  const SHIFT = [[0, 0], [0, 46], [0, -46], [-46, 0], [46, 0], [-40, 80], [40, -80], [0, 120], [0, -120], [60, 60], [-60, -60], [60, -30], [70, 100], [70, -110]] as const;
  const take = (cands: [number, number][], rad: number): [number, number] | null => {
    for (const [ax, ay] of cands) for (const [mx, my] of SHIFT) { const px = ax + mx, py = ay + my; if (clear(px, py, rad) && px > rad + 34 && py > rad + 34 && px < bw - rad - 34 && py < bh - rad - 34 && free(px, py, rad) && used.every(([a, b, c]) => Math.hypot(a - px, b - py) > c + rad)) { used.push([px, py, rad]); return [px, py]; } }
    return null;
  };
  // Titelkartusche oben links
  const [cx, cy, cw, ch] = titleBox(bw, bh);
  used.push([cx, cy, cw * 0.56]);
  { const [x, y] = at(cx, cy); cartouche(g, x, y, cw * u, ch * u, O, plan.name, plan.sub, 27 * k0 * u);
    // Randnotiz des Zeichners, solange die Bauten noch nicht aufgenommen sind
    if (!plan.surveyed) { g.font = `italic 400 ${13.5 * Math.max(0.8, k0) * u}px ${FELL}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(112,44,24,0.92)'; g.fillText('nach Lotsen-Angaben gezeichnet,', x, y + (ch * 0.5 + 27 * k0) * u); g.fillText('Bauten noch nicht vermessen', x, y + (ch * 0.5 + 27 * k0 + 16 * Math.max(0.8, k0)) * u); used.push([cx, cy + ch * 0.5 + 30, 70]); } }
  yield;
  // Maßstab unten links
  const L = barLength(sheet.sz), px = L * sheet.base;
  // hochkant am Handy liegt unten das Inselblatt: der Maßstab rückt darüber
  { const by = bh - 78 * k0 - (bw < 560 && bh > bw ? 60 : 0), [x, y] = at(74 * k0, by); scaleBar(g, x, y, px * u, 4, ['0', String(L / 2), `${L} m`], O, 12.5 * k0 * u); used.push([74 * k0 + px / 2, by - 12 * k0, px * 0.62 + 20]); }
  // Windrose
  // jede Karte braucht ihre Rose: findet sich für die große kein freies Wasser (Felsen, breite Küste), rückt eine kleinere nach
  for (const k of [1, 0.84, 0.7, 0.58]) {
    const rr = Math.min(86 * k0, bh * 0.13) * k, e = rr * 1.75 + 40;
    const rose = take([[bw - e, e + 6], [bw - e, bh - e], [e, bh * 0.45], [bw * 0.86, bh * 0.5], [bw - e, bh * 0.3], [bw * 0.8, e + 6], [bw - e, bh * 0.62], [e, bh * 0.62], [bw * 0.62, bh - e]], rr * 1.5);
    if (!rose) continue;
    const [x, y] = at(rose[0], rose[1]); compassRose(g, x, y, rr * u, O); break;
  }
  yield;
  // Schiff, Ungeheuer: Wahl aus der Kennung, je nur auf freiem Wasser
  const beasts = [serpent, kraken, whale];
  const ks = (compact ? 0.62 : 1.02);
  const s1 = take([...(compact ? [[bw * 0.76, bh * 0.7], [bw * 0.7, bh * 0.66], [bw * 0.24, bh * 0.58]] as [number, number][] : []), [bw * 0.15, bh * 0.66], [bw * 0.86, bh * 0.76], [bw * 0.14, bh * 0.45], [bw * 0.87, bh * 0.55]], 92 * ks);
  if (s1) { const [x, y] = at(s1[0], s1[1] + 34 * ks); g.save(); g.globalAlpha = 0.92; galleon(g, x, y, ks * u, O, s1[0] > bw / 2); g.restore(); }
  yield;
  const s2 = take([[bw * 0.85, bh * 0.74], [bw * 0.17, bh * 0.4], [bw * 0.86, bh * 0.5], [bw * 0.88, bh * 0.32], [bw * 0.15, bh * 0.3], [bw * 0.13, bh * 0.78]], 96 * ks);
  if (s2) { const [x, y] = at(s2[0], s2[1] + 30 * ks); g.save(); g.globalAlpha = 0.9; beasts[seed % 3](g, x, y, ks * 0.92 * u, O, s2[0] > bw / 2 === (seed % 3 === 2)); g.restore(); }
  yield;
  // Wellenzeichen im freien Wasser
  const q = rng(seed + 21);
  g.strokeStyle = 'rgba(47,71,68,0.55)'; g.lineWidth = 0.95 * Math.sqrt(u); g.lineCap = 'round'; g.beginPath();
  for (let k = 0; k < (compact ? 36 : 80); k++) {
    const wx = 50 + q() * (bw - 100), wy = 50 + q() * (bh - 100);
    if (!free(wx, wy, 58 * k0) || !used.every(([a, b, c]) => Math.hypot(a - wx, b - wy) > c + 16)) continue;
    used.push([wx, wy, 24]);
    const [x, y] = at(wx, wy); waveTick(g, x, y, (1.5 + q() * 0.7) * k0 * u);
  }
  g.stroke();
  yield;
}

// ---------- Schiefer-Fassung für die Minikarte ----------

export interface SlateRaster { c: HTMLCanvasElement | OffscreenCanvas; /** Bildpunkte je Meter */ s: number; /** halbe Kantenlänge in Metern */ R: number }
/** Dunkle Fassung desselben Plans als quadratische Kachel (Norden oben), das Meer bleibt durchsichtig */
export function* paintSlate(plan: IslandPlan, cpu: boolean, maxPx = 1400): Generator<void, SlateRaster> {
  const R = plan.R, s = Math.min(2.1, maxPx / (R * 2)), N = Math.round(R * 2 * s), c = makeCanvas(N, N), g = ctx2d(c, cpu);
  const v: ArtView = { cx: 0, cz: 0, s, w: N, h: N }, X = (x: number) => N / 2 - x * s, Y = (z: number) => N / 2 - z * s, seed = hashText(plan.id);
  const lw = 1.25, ink = '#e6d9b8', C = toPx(plan.coast, v);
  g.lineJoin = 'round'; g.lineCap = 'round';
  // Flachwasser
  g.strokeStyle = 'rgba(96,140,150,0.13)'; for (const m of [5, 11, 19]) { tracePath(g, C, true); g.lineWidth = m * 2 * s; g.stroke(); }
  g.save(); tracePath(g, C, true); g.fillStyle = '#4a4636'; g.fill(); g.clip();
  const dark: Record<IslandPlan['tone'], [number[], number[]]> = { gruen: [[50, 60, 48], [76, 74, 62]], sand: [[74, 66, 48], [90, 80, 62]], vulkan: [[46, 42, 42], [70, 58, 54]], nord: [[46, 60, 52], [82, 86, 80]], kreide: [[60, 68, 46], [106, 102, 84]], jade: [[42, 64, 54], [74, 80, 62]] };
  const tile = reliefTile(plan, dark[plan.tone][0], dark[plan.tone][1], [92, 82, 58], 1.1), cell = (R * 2) / (plan.n - 1);
  yield;
  g.imageSmoothingQuality = 'high'; g.drawImage(tile as CanvasImageSource, X(R) - (cell * s) / 2, Y(R) - (cell * s) / 2, plan.n * cell * s, plan.n * cell * s);
  for (const pass of [0, 1]) for (const f of plan.rifts) { riftBand(g, f, v, false, 0).trace(1); if (pass) { g.fillStyle = f.kind === 'lava' ? '#b5482a' : f.kind === 'kluft' ? '#1c3843' : '#22414c'; g.fill(); } else { g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3; g.stroke(); } }
  g.strokeStyle = 'rgba(226,212,178,0.2)';
  for (const k of plan.contours) { g.lineWidth = k.major ? 1 : 0.6; g.beginPath(); for (const L of k.lines) addPath(g, contourPx(L, v), false); g.stroke(); }
  yield;
  g.fillStyle = 'rgba(196,178,134,0.34)'; for (const q of plan.plazas) { tracePath(g, toPx(q, v), true); g.fill(); }
  for (const q of plan.paths) { const p = toPx(q.pts, v); if (q.kind === 'pfad') { g.setLineDash([4, 3.4]); g.strokeStyle = 'rgba(216,198,150,0.75)'; g.lineWidth = 1.2; } else { g.strokeStyle = 'rgba(206,188,142,0.55)'; g.lineWidth = Math.max(2, q.hw * 2 * s); } tracePath(g, p, false); g.stroke(); g.setLineDash([]); if (q.kind === 'treppe') { g.setLineDash([1, 2.2]); g.strokeStyle = 'rgba(16,14,10,0.7)'; g.lineCap = 'butt'; tracePath(g, p, false); g.stroke(); g.setLineDash([]); g.lineCap = 'round'; } }
  g.fillStyle = 'rgba(92,112,74,0.85)'; for (let i = 0; i < plan.trees.length; i += 3) { g.beginPath(); g.arc(X(plan.trees[i]), Y(plan.trees[i + 1]), 1.9, 0, 6.2832); g.fill(); }
  g.fillStyle = 'rgba(134,126,110,0.95)'; g.beginPath(); for (const q of plan.crags) addPath(g, toPx(q, v), true); g.fill();
  for (const q of plan.lava) if (q.w >= 0.8) { tracePath(g, toPx(q.pts, v), q.lake); g.strokeStyle = '#2a120a'; g.lineWidth = q.w * 2 * s + 2; g.stroke(); g.strokeStyle = '#d4622a'; g.lineWidth = Math.max(1.6, q.w * 1.5 * s); g.stroke(); if (q.lake) { g.fillStyle = '#d4622a'; g.fill(); } }
  for (let i = 0; i < plan.rocks.length; i += 3) { g.beginPath(); g.arc(X(plan.rocks[i]), Y(plan.rocks[i + 1]), Math.max(2, plan.rocks[i + 2] * s), 0, 6.2832); g.fill(); }
  g.restore();
  yield;
  g.fillStyle = ink; pen(g, C, true, lw * 1.5, { seed, wob: 0.3, shade: 0.5 });
  g.lineCap = 'butt';
  for (const q of plan.piers) { g.beginPath(); g.moveTo(X(q[0]), Y(q[1])); g.lineTo(X(q[2]), Y(q[3])); g.strokeStyle = '#1a140c'; g.lineWidth = q[4] * 2 * s + 2; g.stroke(); g.strokeStyle = '#b3935c'; g.lineWidth = Math.max(2, q[4] * 2 * s); g.stroke(); }
  for (const q of plan.walls) { tracePath(g, toPx(q.pts, v), false); g.strokeStyle = q.low ? 'rgba(190,176,140,0.6)' : '#cfc09a'; g.lineWidth = q.low ? 1 : Math.max(2, q.hw * 2 * s); g.stroke(); }
  g.lineCap = 'round';
  for (let k = 0; k < plan.buildings.length; k++) {
    const b = plan.buildings[k], p = toPx(b.poly, v); g.save(); g.translate(1, 1.2); tracePath(g, p, true); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fill(); g.restore();
    tracePath(g, p, true); g.fillStyle = b.kind === 'taverne' || b.kind === 'palast' ? '#a5782c' : b.kind === 'kirche' || b.kind === 'halle' ? '#76848a' : b.kind === 'turm' || b.kind === 'festung' || b.kind === 'tor' ? '#9a907c' : '#8a5a42'; g.fill(); g.strokeStyle = 'rgba(18,12,6,0.85)'; g.lineWidth = 0.9; g.stroke();
    if (k % 60 === 59) yield;
  }
  return { c, s, R };
}
