// 4.9.7b: EINE Zeichenlogik der Seekarte für Minikarte (HUD) und Weltkarte (Taste M) – dunkle Nachtsee, feine Küstenlinien,
// Altgold für Orte und Marken. Beide Karten holen Farben, Inselbild, Spielerpfeil und den Stadtplan von Ankerglück nur von hier.
import type { IslandDef } from '../data/regions';
import { FACTIONS } from '../data/factions';
import { ANKER_LANES, ANKER_PIERS, ANKER_QUAY, ANKER_REEF, ANKER_TERRACES, ANKER_WALL, ANKER_WALL_REAR, ankerLots, lotPoly, type P2 } from '../data/ankerIsland';
import type { ShapeLike } from './minimap';

/** Farben der Seekarte (Obsidian & Altgold; Werte wie `tokens.css`) */
export const CHART = {
  /** Tiefe Nachtsee: Mitte und Rand des Verlaufs */
  seaMid: '#0d1c2a',
  seaEdge: '#050b12',
  /** Flachwasser-Saum vor der Küste */
  shelf: 'rgba(78,128,158,0.2)',
  /** Land: dunkles Schiefergrau, Küstenlinie fein und hell */
  land: '#1a2126',
  landIn: '#20292e',
  coast: 'rgba(226,214,184,0.82)',
  /** Altgold */
  gold: '#C29B57',
  goldHi: '#E2C48A',
  goldFaint: 'rgba(194,155,87,0.22)',
  /** Kartengitter, Weltrand, Unbekanntes */
  grid: 'rgba(194,155,87,0.06)',
  edge: 'rgba(194,155,87,0.5)',
  unknown: 'rgba(234,227,210,0.3)',
  /** Beschriftung (Elfenbein auf Tusche) */
  label: '#EAE3D2',
  labelDim: 'rgba(234,227,210,0.62)',
  ink: 'rgba(5,7,10,0.88)',
  /** Entdeckungs-Nebel */
  fog: 'rgba(4,8,13,0.62)',
} as const;

/** Innenfarbe je Inselart: gedeckt, nur Akzente (Städte und Häfen in Altgold, Lager und Bosse in Rost) */
const KIND_INNER: Record<string, string> = {
  town: 'rgba(194,155,87,0.34)', harbor: 'rgba(194,155,87,0.28)', camp: 'rgba(150,64,50,0.42)', boss: 'rgba(120,40,52,0.5)',
  quiet: 'rgba(96,124,92,0.32)', treasure: 'rgba(96,124,92,0.32)', lighthouse: 'rgba(226,214,184,0.22)', ruin: 'rgba(120,124,136,0.3)',
  marinefort: 'rgba(178,196,220,0.3)', citadel: 'rgba(120,40,52,0.5)',
};
const INNER_DEFAULT = 'rgba(96,124,92,0.3)';

/** Kennung der Heimatinsel, deren Stadtplan die Karte zeigt */
export const ANKER_ID = 'ankerglueck';

export function coastK(c: NonNullable<ShapeLike['coast']>, a: number): number {
  // 4.9.6e: Küste als Tabelle (Ankerglück)
  const L = (c as { lut?: Float32Array }).lut;
  if (L) { const n = L.length; let f = ((a + Math.PI) / (Math.PI * 2)) * n; f -= Math.floor(f / n) * n; const i = Math.floor(f); return L[i] + (L[i + 1 < n ? i + 1 : 0] - L[i]) * (f - i); }
  let k = 1;
  for (const w of c) k += w.a * Math.sin(w.f * a + w.p);
  return k;
}

/** Inselumriss: Küstenlinie als Vieleck, sonst Kreis */
export function outline(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (z: number) => number, s: number, i: IslandDef, shape: ShapeLike | undefined, grow: number) {
  ctx.beginPath();
  if (shape?.coast) {
    const base = (shape.base ?? shape.r) * grow;
    const n = (shape.coast as { lut?: Float32Array }).lut ? 144 : 28;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const r = base * coastK(shape.coast, a);
      // Küste liegt in Weltkoordinaten x/z der Insel (Winkel wie in islandGround: atan2(z, x))
      const px = X(i.x + Math.cos(a) * r), py = Y(i.z + Math.sin(a) * r);
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else ctx.arc(X(i.x), Y(i.z), Math.max(2, i.r * s * grow), 0, Math.PI * 2);
}

/** Feiner Ring in der Farbe der Besitzmacht (gestrichelt bei Kolonien in fremdem Kuchenstück) */
export function ownerRing(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (z: number) => number, s: number, i: IslandDef) {
  const f = i.factionId ? FACTIONS[i.factionId] : null;
  if (!f) return;
  ctx.strokeStyle = f.color;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = i.kind === 'citadel' || i.marine ? 2 : 1.3;
  if (i.exclave) ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.arc(X(i.x), Y(i.z), Math.max(6, i.r * s * 1.55), 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** Bekannte Insel: Flachwasser-Saum, dunkles Land, gedämpfte Innenfläche, feine Küstenlinie, Besitzring; Ankerglück mit Stadtplan */
export function chartIsland(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (z: number) => number, s: number, i: IslandDef, shape: ShapeLike | undefined) {
  ctx.fillStyle = CHART.shelf;
  outline(ctx, X, Y, s, i, shape, 1.22); ctx.fill();
  ctx.fillStyle = CHART.land;
  outline(ctx, X, Y, s, i, shape, 1); ctx.fill();
  ctx.strokeStyle = CHART.coast; ctx.lineWidth = s * i.r > 40 ? 1.2 : 0.9;
  ctx.stroke();
  if (i.id === ANKER_ID && s > 0.06) drawAnkerPlan(ctx, X, Y, s, i);
  else {
    ctx.fillStyle = KIND_INNER[i.kind] ?? INNER_DEFAULT;
    outline(ctx, X, Y, s, i, shape, 0.66); ctx.fill();
  }
  ownerRing(ctx, X, Y, s, i);
}

/** Bekannter Umriss einer noch nicht besuchten Insel: nur gestrichelte Küste */
export function chartUnknown(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (z: number) => number, s: number, i: IslandDef, shape: ShapeLike | undefined) {
  ctx.fillStyle = 'rgba(26,33,38,0.55)';
  outline(ctx, X, Y, s, i, shape, 1); ctx.fill();
  ctx.strokeStyle = CHART.unknown; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
  ctx.stroke(); ctx.setLineDash([]);
}

/** Spielerpfeil (am Ursprung, zeigt nach oben): Elfenbein mit Altgold-Kante */
export function chartPlayer(ctx: CanvasRenderingContext2D, k = 1) {
  ctx.scale(k, k);
  ctx.fillStyle = '#F4EEDC'; ctx.strokeStyle = CHART.ink; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -7.5); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.stroke(); ctx.fill();
  ctx.strokeStyle = CHART.gold; ctx.lineWidth = 0.8; ctx.stroke();
}

// ---------- Stadtplan Ankerglück (aus denselben Daten, aus denen die Insel gebaut wird) ----------

/** Halbe Kantenlänge des Plans in Metern und Pixel je Meter der vorgezeichneten Fläche */
const PLAN_R = 210;
const PLAN_K = 2;
let plan: HTMLCanvasElement | null = null;

function polyPath(g: CanvasRenderingContext2D, P: P2 | readonly (readonly [number, number])[], closed: boolean) {
  g.beginPath();
  for (let k = 0; k < P.length; k++) {
    const u = (PLAN_R - P[k][0]) * PLAN_K, v = (PLAN_R - P[k][1]) * PLAN_K;
    if (k === 0) g.moveTo(u, v); else g.lineTo(u, v);
  }
  if (closed) g.closePath();
}

/** Vorgezeichneter Plan (einmal, 840 × 840 px): Plätze, Gassen und Treppen, jedes Haus als Grundriss, Stadtmauer, Kai, Stege, Riff */
function ankerPlan(): HTMLCanvasElement | null {
  if (plan) return plan;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = PLAN_R * 2 * PLAN_K;
  const g = c.getContext('2d');
  if (!g) return null;
  g.lineJoin = 'round'; g.lineCap = 'round';
  // Plätze und Terrassen
  g.fillStyle = 'rgba(194,155,87,0.13)';
  for (const t of ANKER_TERRACES) { polyPath(g, t.poly, true); g.fill(); }
  // Gassen, Treppen (gestrichelt), Pfade (fein)
  for (const L of ANKER_LANES) {
    g.beginPath();
    for (let k = 0; k < L.pts.length; k++) { const u = (PLAN_R - L.pts[k][0]) * PLAN_K, v = (PLAN_R - L.pts[k][1]) * PLAN_K; if (k === 0) g.moveTo(u, v); else g.lineTo(u, v); }
    g.strokeStyle = L.trail ? 'rgba(226,214,184,0.22)' : 'rgba(226,214,184,0.3)';
    g.lineWidth = Math.max(1.5, L.hw * 2 * PLAN_K * (L.trail ? 0.5 : 1));
    if (L.stairs) g.setLineDash([2, 2]);
    g.stroke(); g.setLineDash([]);
  }
  // Häuser: dunkler Grundriss mit feiner Altgold-Kante
  g.fillStyle = '#2a3237'; g.strokeStyle = 'rgba(194,155,87,0.55)'; g.lineWidth = 1;
  for (const l of ankerLots()) { polyPath(g, lotPoly(l), true); g.fill(); g.stroke(); }
  // Kaimauer
  g.strokeStyle = CHART.gold; g.lineWidth = 2;
  polyPath(g, ANKER_QUAY, false); g.stroke();
  // Stadt- und Bastionsmauer
  for (const w of [...ANKER_WALL, ANKER_WALL_REAR]) {
    polyPath(g, w, false);
    g.strokeStyle = '#07090c'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = 'rgba(194,155,87,0.8)'; g.lineWidth = 1.4; g.stroke();
  }
  // Stege
  g.strokeStyle = 'rgba(226,214,184,0.78)'; g.lineCap = 'butt';
  for (const p of ANKER_PIERS) {
    g.lineWidth = Math.max(2, p.hw * 2 * PLAN_K);
    g.beginPath(); g.moveTo((PLAN_R - p.ax) * PLAN_K, (PLAN_R - p.az) * PLAN_K); g.lineTo((PLAN_R - p.bx) * PLAN_K, (PLAN_R - p.bz) * PLAN_K); g.stroke();
  }
  // Riff vor der Lagune
  g.strokeStyle = 'rgba(226,214,184,0.4)'; g.lineWidth = 2; g.setLineDash([1, 5]); g.lineCap = 'round';
  polyPath(g, ANKER_REEF, false); g.stroke(); g.setLineDash([]);
  plan = c;
  return c;
}

/** Stadtplan auf die Karte legen (Inselkoordinaten → Karte; x ist auf beiden Karten gespiegelt) */
export function drawAnkerPlan(ctx: CanvasRenderingContext2D, X: (x: number) => number, Y: (z: number) => number, s: number, i: IslandDef) {
  const c = ankerPlan();
  if (!c) return;
  const size = PLAN_R * 2 * s;
  ctx.drawImage(c, X(i.x + PLAN_R), Y(i.z + PLAN_R), size, size);
}
