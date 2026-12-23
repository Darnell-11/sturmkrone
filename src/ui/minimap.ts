// Update 6.0 · Minikarte: ein runder Ausschnitt aus demselben Kartenwerk wie Orts- und Seekarte (Taste M). Die Insel ringsum liegt als vorgemalte
// Schieferkachel darunter (`map/planArt.ts` `paintSlate`: Häuser, Wege, Mauern, Stege), alle übrigen Inseln als gestochene Küste. Zeichen aus
// `map/glyphs.ts`, eigener Pfeil aus `map/chartLive.ts`. Je Bild nichts Neues: Küsten, Gradring und Wellengrund entstehen einmal.
import type { IslandDef } from '../data/regions';
import { FACTIONS } from '../data/factions';
import { WORLD_RADIUS } from '../data/world';
import { goldArrow } from './map/chartLive';
import { coastFlat } from './map/chartData';
import { drawPoi } from './map/glyphs';
import { mapPalette, type MapMarkers, type PoiKind, type ShapeLike } from './map/mapMarks';
import type { SlateRaster } from './map/planArt';

export interface MapOpts {
  shape?: (id: string) => ShapeLike | undefined;
  /** vorgemalte Kachel einer Insel; null = noch nicht fertig, dann steht dort ihre Küste */
  slate?: (id: string) => SlateRaster | null;
}

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const NUM = "600 9.5px 'Barlow Semi Condensed', sans-serif", FELL = "'IM Fell English SC', Georgia, serif";

/** Küsten als fertige Pfade in Metern um die Inselmitte (x schon gespiegelt: Osten liegt rechts) */
const coasts = new WeakMap<ShapeLike, Path2D>();
function coastPath(i: IslandDef, shape: ShapeLike | undefined): Path2D {
  let p = shape && coasts.get(shape);
  if (!p) {
    p = new Path2D();
    const c = coastFlat(shape, i.r, i.r > 200 ? 150 : 72);
    for (let k = 0; k < c.length; k += 2) if (k === 0) p.moveTo(-c[0], -c[1]); else p.lineTo(-c[k], -c[k + 1]);
    p.closePath();
    if (shape) coasts.set(shape, p);
  }
  return p;
}

/** Wellengrund: ein kleines Stück gravierter See, liegt fest auf der Welt und dreht mit */
const TILE = 96;
let waves: CanvasPattern | null = null;
function seaPattern(ctx: Ctx): CanvasPattern | null {
  if (waves || typeof document === 'undefined') return waves;
  const c = document.createElement('canvas'); c.width = c.height = TILE * 2;
  const g = c.getContext('2d'); if (!g) return null;
  g.scale(2, 2); g.lineCap = 'round'; g.strokeStyle = 'rgba(176,204,200,0.17)'; g.lineWidth = 0.9;
  for (const [x, y, w] of [[12, 16, 15], [56, 9, 11], [34, 38, 13], [76, 33, 14], [8, 62, 12], [50, 65, 16], [82, 71, 9], [26, 86, 14], [66, 90, 11]] as const) {
    g.beginPath(); g.moveTo(x - w / 2, y); g.quadraticCurveTo(x - w / 4, y - 3.4, x, y); g.quadraticCurveTo(x + w / 4, y + 3, x + w / 2, y - 0.6); g.stroke();
  }
  waves = ctx.createPattern(c, 'repeat');
  return waves;
}

/** Gradring: Striche alle 5/10/30°, einmal je Größe gezeichnet und danach nur gedreht */
let rim: HTMLCanvasElement | null = null;
let rimKey = '';
function rimImage(size: number, px: number): HTMLCanvasElement | null {
  const key = `${size}|${px}`;
  if (rim && rimKey === key) return rim;
  if (typeof document === 'undefined') return null;
  const c = rim ?? document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = px;
  if (!g) return null;
  const R = size / 2;
  g.scale(px / size, px / size);
  g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.arc(R, R, R - 9, 0, TAU, true); g.fillStyle = 'rgba(16,11,7,0.8)'; g.fill('evenodd');
  g.beginPath(); g.arc(R, R, R - 9, 0, TAU); g.lineWidth = 1; g.strokeStyle = 'rgba(201,160,82,0.75)'; g.stroke();
  for (let d = 0; d < 360; d += 5) {
    const big = d % 30 === 0, mid = d % 10 === 0, a = (d * Math.PI) / 180, sa = Math.sin(a), ca = Math.cos(a), len = big ? 5.6 : mid ? 3.8 : 2.2;
    g.beginPath(); g.moveTo(R + sa * (R - 2), R - ca * (R - 2)); g.lineTo(R + sa * (R - 2 - len), R - ca * (R - 2 - len));
    g.lineWidth = big ? 1.2 : 0.8; g.strokeStyle = big ? 'rgba(241,213,144,0.95)' : mid ? 'rgba(221,190,124,0.68)' : 'rgba(221,190,124,0.38)'; g.stroke();
  }
  // Nordnadel: spitze Raute am Rand, links die dunklere Facette
  g.translate(R, R);
  g.beginPath(); g.moveTo(0, -(R - 1)); g.lineTo(4.6, -(R - 10)); g.lineTo(0, -(R - 14.5)); g.lineTo(-4.6, -(R - 10)); g.closePath(); g.lineWidth = 2; g.strokeStyle = 'rgba(16,11,7,0.95)'; g.stroke();
  g.beginPath(); g.moveTo(0, -(R - 1)); g.lineTo(4.6, -(R - 10)); g.lineTo(0, -(R - 14.5)); g.closePath(); g.fillStyle = '#f6dfa6'; g.fill();
  g.beginPath(); g.moveTo(0, -(R - 1)); g.lineTo(-4.6, -(R - 10)); g.lineTo(0, -(R - 14.5)); g.closePath(); g.fillStyle = '#a57a35'; g.fill();
  rim = c; rimKey = key;
  return c;
}

let sea: CanvasGradient | null = null, cone: CanvasGradient | null = null, gradSize = 0;

/** Zeichen aufrecht auf die gedrehte Karte setzen */
function mark(ctx: Ctx, x: number, y: number, turn: number, kind: PoiKind, k: number, col: string | undefined, dpr: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); drawPoi(ctx, 0, 0, kind, k, col, dpr); ctx.restore();
}

export function drawMiniMap(ctx: Ctx, size: number, islands: readonly IslandDef[], known: (id: string) => boolean, m: MapMarkers, opts: MapOpts = {}): void {
  const dpr = ctx.canvas.width / size, R = size / 2, range = m.range ?? 420, s = R / range, cx = m.player.x, cz = m.player.z, rot = m.view ?? 0;
  // x gespiegelt, damit die Karte zur Kamera passt (Blick nach Norden = +z, rechts = −x)
  const X = (x: number): number => R - (x - cx) * s, Y = (z: number): number => R - (z - cz) * s;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  if (!sea || !cone || gradSize !== size) {
    gradSize = size;
    sea = ctx.createRadialGradient(R, R, R * 0.1, R, R, R); sea.addColorStop(0, '#24383e'); sea.addColorStop(0.7, '#192a30'); sea.addColorStop(1, '#0d171b');
    cone = ctx.createRadialGradient(0, 0, 3, 0, 0, size * 0.36); cone.addColorStop(0, 'rgba(255,205,110,0.55)'); cone.addColorStop(0.55, 'rgba(240,180,80,0.2)'); cone.addColorStop(1, 'rgba(240,180,80,0)');
  }
  ctx.save();
  ctx.beginPath(); ctx.arc(R, R, R - 1, 0, TAU); ctx.clip();
  ctx.fillStyle = sea; ctx.fillRect(0, 0, size, size);
  // so drehen, dass oben = Blickrichtung der Kamera
  ctx.translate(R, R); ctx.rotate(rot); ctx.translate(-R, -R);
  const pat = seaPattern(ctx);
  if (pat) {
    const ox = (((cx * s) % TILE) + TILE) % TILE, oy = (((cz * s) % TILE) + TILE) % TILE;
    ctx.save(); ctx.translate(ox, oy); ctx.scale(0.5, 0.5); ctx.fillStyle = pat; ctx.fillRect(-size * 2.4, -size * 2.4, size * 6.4, size * 6.4); ctx.restore();
  }
  // Weltrand
  if (Math.hypot(cx, cz) + range * 1.5 > WORLD_RADIUS) { ctx.strokeStyle = 'rgba(217,160,90,0.7)'; ctx.setLineDash([4, 4]); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(X(0), Y(0), WORLD_RADIUS * s, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }

  for (let k = 0; k < islands.length; k++) {
    const i = islands[k];
    if (Math.hypot(i.x - cx, i.z - cz) - i.r * 1.6 > range * 1.5) continue;
    const on = known(i.id), tile = on ? opts.slate?.(i.id) ?? null : null;
    if (tile) { const w = tile.R * 2 * s; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(tile.c as CanvasImageSource, X(i.x) - w / 2, Y(i.z) - w / 2, w, w); }
    else if (typeof Path2D !== 'undefined') {
      const p = coastPath(i, opts.shape?.(i.id));
      ctx.save(); ctx.translate(X(i.x), Y(i.z)); ctx.scale(s, s); ctx.lineJoin = 'round';
      if (on) { ctx.strokeStyle = 'rgba(120,164,170,0.2)'; ctx.lineWidth = Math.min(i.r * 0.5, 11 / s); ctx.stroke(p); ctx.fillStyle = '#4a4636'; ctx.fill(p); ctx.strokeStyle = '#e6d9b8'; ctx.lineWidth = 1.5 / s; ctx.stroke(p); }
      else { ctx.fillStyle = 'rgba(44,46,42,0.6)'; ctx.fill(p); ctx.strokeStyle = 'rgba(230,217,184,0.45)'; ctx.lineWidth = 1.1 / s; ctx.setLineDash([4 / s, 4 / s]); ctx.stroke(p); ctx.setLineDash([]); }
      ctx.restore();
    }
    // Farbe des Inselherrn als feiner Ring (gestrichelt bei Kolonien in fremdem Kuchenstück); an Land stünde er nur im Weg
    const f = on && i.factionId && range > 200 ? FACTIONS[i.factionId] : null;
    if (f) { ctx.globalAlpha = 0.75; ctx.strokeStyle = f.color; ctx.lineWidth = i.kind === 'citadel' || i.marine ? 2 : 1.3; if (i.exclave) ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(X(i.x), Y(i.z), Math.max(6, i.r * s * 1.34), 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1; }
  }

  ctx.lineCap = 'round';
  for (const d of m.digs) mark(ctx, X(d.x), Y(d.z), -rot, 'chest', 0.62, undefined, dpr);
  const wp = m.waypoint;
  if (wp) { ctx.setLineDash([1.5, 5]); ctx.strokeStyle = 'rgba(143,208,240,0.85)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(R, R); ctx.lineTo(X(wp.x), Y(wp.z)); ctx.stroke(); ctx.setLineDash([]); }
  for (const e of m.enemies) {
    const x = X(e.x), y = Y(e.z);
    if (Math.hypot(x - R, y - R) > R + 6) continue;
    if (e.legend) mark(ctx, x, y, -rot, 'boss', 0.7, undefined, dpr);
    else if (e.ally) { ctx.beginPath(); ctx.arc(x, y, 3.2, 0, TAU); ctx.fillStyle = mapPalette.colorblind ? '#3aa0ff' : '#86c98d'; ctx.fill(); ctx.strokeStyle = 'rgba(16,11,7,0.95)'; ctx.lineWidth = 1.2; ctx.stroke(); }
    else mark(ctx, x, y, -rot, 'enemy', 0.62, undefined, dpr);
  }
  // Orte und Leute (Zeichen bleiben aufrecht; Gruppenmitglieder drehen in Fahrtrichtung)
  if (m.pois) for (const p of m.pois) {
    const x = X(p.x), y = Y(p.z);
    if (Math.hypot(x - R, y - R) > R + 6) continue;
    mark(ctx, x, y, p.heading !== undefined ? -p.heading : -rot, p.kind, p.kind === 'npc' ? 0.5 : p.kind === 'enemy' ? 0.62 : 0.72, p.color, dpr);
  }
  // Ziel und eigener Wegpunkt haften am Rand, wenn sie außerhalb liegen
  for (let q = 0; q < 2; q++) {
    const t = q ? wp : m.target;
    if (!t) continue;
    let x = X(t.x) - R, y = Y(t.z) - R; const d = Math.hypot(x, y), max = R - 19, out = d > max;
    if (out) { x *= max / d; y *= max / d; }
    mark(ctx, R + x, R + y, -rot, q ? 'waypoint' : 'target', out ? 0.66 : 0.86, undefined, dpr);
  }
  ctx.restore();

  // Eigener Standort: Blickkegel nach oben, goldener Pfeil in Lauf- bzw. Fahrtrichtung
  ctx.save(); ctx.translate(R, R);
  ctx.fillStyle = cone; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, size * 0.36, -Math.PI / 2 - 0.48, -Math.PI / 2 + 0.48); ctx.closePath(); ctx.fill();
  ctx.rotate(-(m.player.heading - rot)); goldArrow(ctx, 0.8);
  ctx.restore();

  // Gradring dreht mit der Karte (Osten liegt bei −x), die Himmelsrichtungen bleiben aufrecht; der geschmiedete Messingring liegt als SVG darum (`Hud`)
  const ring = rimImage(size, ctx.canvas.width);
  if (ring) { ctx.save(); ctx.translate(R, R); ctx.rotate(rot); ctx.drawImage(ring, -R, -R, size, size); ctx.restore(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(16,11,7,0.88)'; ctx.lineWidth = 2.8;
  for (let q = 0; q < 4; q++) {
    const a = rot + (q * Math.PI) / 2, r = q === 0 ? R - 21 : R - 16.5, lx = R + Math.sin(a) * r, ly = R - Math.cos(a) * r, t = 'NOSW'[q];
    ctx.font = q === 0 ? `400 13px ${FELL}` : NUM; ctx.fillStyle = q === 0 ? '#f6dfa6' : 'rgba(239,226,196,0.78)';
    ctx.strokeText(t, lx, ly); ctx.fillText(t, lx, ly);
  }
  ctx.textBaseline = 'alphabetic';
}
