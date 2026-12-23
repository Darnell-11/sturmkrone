// 6.0 – Lebendige Schicht der Ortskarte über dem gemalten Blatt (`planArt.ts`): eigener Standort mit goldenem Blickkegel, Orte und Personen, Schiff,
// Raid-Ziele, Truhen, Aufträge, Gruppe und Wegpunkt. Ziele außerhalb des Ausschnitts stehen als Zeiger am Kartenrand. Alle Beschriftungen laufen
// durch einen `LabelPlacer`; je Bild nichts Neues.
import { fmtDist } from '../../core/format';
import { PARTY_COLORS } from '../../data/partyMarks';
import { LabelPlacer, TextWidths, slideIn } from '../mapView';
import { drawPoi, glyphName } from './glyphs';
import { FELL, TEXT } from './ink';
import type { IslandPlan } from './islandPlan';
import type { Poi, PoiKind } from './mapMarks';
import { goldArrow } from './chartLive';
import { titleBox } from './planArt';

type Ctx = CanvasRenderingContext2D;

/** Alles Lebendige der Ortskarte; Lagen in Weltkoordinaten, `ox`/`oz` = Inselmitte */
export interface PlanLive {
  ox: number; oz: number;
  player: { x: number; z: number; heading: number } | null;
  /** Blickrichtung der Kamera */
  view?: number;
  foot: boolean;
  pois: readonly Poi[];
  target?: { x: number; z: number } | null;
  targetName?: string;
  waypoint?: { x: number; z: number; name?: string } | null;
  party?: readonly { x: number; z: number; heading?: number; name: string }[];
}
export interface PlanView { cx: number; cz: number; s: number; w: number; h: number; /** Maßstab der Gesamtansicht */ base: number }
export interface PlanDrawState { t: number; alpha?: number; chrome?: readonly number[]; hover?: Poi | null; /** ausgeblendete Zeichen-Gruppen */ off?: ReadonlySet<PlanGroup> }

/** Gruppen der Legende */
export type PlanGroup = 'orte' | 'dienste' | 'auftraege' | 'schiffe' | 'kampf' | 'schaetze' | 'leute';
export const PLAN_GROUPS: readonly { id: PlanGroup; label: string; hint: string; marks: readonly PoiKind[] }[] = [
  { id: 'dienste', label: 'Hafen & Dienste', hint: 'Hafenmeister, Taverne, Händler, Schmied, Werft und Faji-Schrein', marks: ['harbormaster', 'tavern', 'trader', 'smith', 'yard', 'shrine'] },
  { id: 'auftraege', label: 'Aufträge', hint: 'Wer Arbeit hat und wer auf Antwort wartet', marks: ['quest', 'turnin', 'target'] },
  { id: 'schiffe', label: 'Schiff & Anleger', hint: 'Dein Schiff und die Stege, an denen du anlegen und reisen kannst', marks: ['ship', 'pier'] },
  { id: 'kampf', label: 'Kampf & Raids', hint: 'Feinde, Festungstore, Küstenbatterien und Endbosse', marks: ['enemy', 'gate', 'battery', 'boss'] },
  { id: 'schaetze', label: 'Schätze', hint: 'Entdeckte Truhen und Grabungsstellen', marks: ['chest', 'hunt'] },
  { id: 'leute', label: 'Bewohner', hint: 'Leute, mit denen du sprechen kannst', marks: ['npc'] },
  { id: 'orte', label: 'Ortsnamen', hint: 'Viertel, Plätze und Wahrzeichen', marks: [] },
];
const GROUP_OF = new Map<PoiKind, PlanGroup>(PLAN_GROUPS.flatMap((g) => g.marks.map((m) => [m, g.id] as const)));
export const groupOf = (k: PoiKind): PlanGroup => GROUP_OF.get(k) ?? 'kampf';

/** Vorrang beim Zeichnen und Beschriften */
const RANK: Partial<Record<PoiKind, number>> = { ship: 9, harbormaster: 8, turnin: 8, quest: 7, boss: 7, gate: 6, tavern: 6, smith: 6, trader: 6, yard: 6, shrine: 6, battery: 5, chest: 5, hunt: 5, pier: 4, citadel: 6, fort: 6, alarm: 9, npc: 2, enemy: 1 };
/** Diese Zeichen tragen ihren Namen schon in der Gesamtansicht */
const NAMED: ReadonlySet<PoiKind> = new Set<PoiKind>(['ship', 'harbormaster', 'tavern', 'smith', 'trader', 'yard', 'shrine', 'boss', 'gate', 'quest', 'turnin', 'fort']);

const placer = new LabelPlacer(420), widths = new TextWidths(), TAU = Math.PI * 2;
const F_NAME = `700 13px ${TEXT}`, F_SMALL = `700 12px ${TEXT}`, F_PLACE = `italic 400 15px ${FELL}`, F_HOOD = `400 17px ${FELL}`;
const INK = '#2b1a0c', HALO = 'rgba(232,214,174,0.92)';

let W = 0, H = 0, CX = 0, CZ = 0, S = 1, OX = 0, OZ = 0, DPR = 1;
const X = (x: number): number => W / 2 - (x - OX - CX) * S;
const Y = (z: number): number => H / 2 - (z - OZ - CZ) * S;

function text(ctx: Ctx, font: string, t: string, x: number, y: number, fill: string, halo = HALO, sp = 0): void {
  ctx.font = font; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  const c = ctx as Ctx & { letterSpacing?: string };
  if (sp) c.letterSpacing = `${sp}px`;
  ctx.lineWidth = 3.6; ctx.strokeStyle = halo; ctx.strokeText(t, x, y); ctx.fillStyle = fill; ctx.fillText(t, x, y);
  if (sp) c.letterSpacing = '0px';
}
function put(ctx: Ctx, font: string, t: string, x: number, y: number, fill: string, halo?: string, sp = 0): boolean {
  ctx.font = font;
  const w = widths.get(ctx, font, t) + sp * t.length;
  x = slideIn(x, w, W);
  if (!(x > 0) || y < 16 || y > H - 8 || !placer.tryPlace(x - w / 2 - 2, y - 12, x + w / 2 + 2, y + 4)) return false;
  text(ctx, font, t, x, y, fill, halo, sp);
  return true;
}
/** Name unter dem Zeichen, sonst darüber, rechts, links */
function tag(ctx: Ctx, t: string, x: number, y: number, r: number, fill: string, font = F_NAME): boolean {
  ctx.font = font;
  const hw = widths.get(ctx, font, t) / 2;
  return put(ctx, font, t, x, y + r + 13, fill) || put(ctx, font, t, x, y - r - 5, fill) || put(ctx, font, t, x + r + 6 + hw, y + 4, fill) || put(ctx, font, t, x - r - 6 - hw, y + 4, fill);
}

let coneR = -1;
let cone: CanvasGradient | null = null;
/** Blickkegel: goldenes Licht, das nach außen verläuft */
function viewCone(ctx: Ctx, r: number): void {
  const key = Math.round(r);
  if (key !== coneR || !cone) { cone = ctx.createRadialGradient(0, 0, 4, 0, 0, r); cone.addColorStop(0, 'rgba(255,196,70,0.78)'); cone.addColorStop(0.5, 'rgba(240,170,48,0.36)'); cone.addColorStop(1, 'rgba(240,170,48,0)'); coneR = key; }
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.closePath(); ctx.fillStyle = cone; ctx.fill();
  ctx.strokeStyle = 'rgba(150,92,16,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(Math.sin(-0.5) * 14, -Math.cos(0.5) * 14); ctx.lineTo(Math.sin(-0.5) * r * 0.72, -Math.cos(0.5) * r * 0.72); ctx.moveTo(Math.sin(0.5) * 14, -Math.cos(0.5) * 14); ctx.lineTo(Math.sin(0.5) * r * 0.72, -Math.cos(0.5) * r * 0.72); ctx.stroke();
}

/** Ziel außerhalb des Ausschnitts: Zeichen am Blattrand mit Zeiger und Entfernung */
function edge(ctx: Ctx, x: number, y: number, kind: PoiKind, name: string, dist: number): void {
  const m = 44, cx = W / 2, cy = H / 2, dx = x - cx, dy = y - cy, k = Math.min((W / 2 - m) / Math.max(1, Math.abs(dx)), (H / 2 - m) / Math.max(1, Math.abs(dy)));
  const ex = cx + dx * k, ey = cy + dy * k, a = Math.atan2(dy, dx);
  ctx.save(); ctx.translate(ex + Math.cos(a) * 19, ey + Math.sin(a) * 19); ctx.rotate(a);
  ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-4, -6); ctx.lineTo(-1.5, 0); ctx.lineTo(-4, 6); ctx.closePath(); ctx.strokeStyle = HALO; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = '#9c6a18'; ctx.fill(); ctx.restore();
  drawPoi(ctx, ex, ey, kind, 1, undefined, DPR);
  placer.tryPlace(ex - 14, ey - 14, ex + 14, ey + 14, 0);
  const t = `${name} · ${fmtDist(dist)}`;
  ctx.font = F_SMALL;
  const hw = widths.get(ctx, F_SMALL, t) / 2 + 4, tx = Math.max(m * 0.6 + hw, Math.min(W - m * 0.6 - hw, ex)), below = ey > H - 80 ? -20 : 29;
  if (!put(ctx, F_SMALL, t, tx, ey + below, INK)) put(ctx, F_SMALL, t, tx, ey + 9 - below, INK);
}
const inside = (x: number, y: number, m = 16): boolean => x > m && x < W - m && y > m && y < H - m;

const order: Poi[] = [];
/** Lebendige Schicht der Ortskarte */
export function drawPlanLive(ctx: Ctx, dpr: number, v: PlanView, plan: IslandPlan, d: PlanLive, st: PlanDrawState): void {
  W = v.w; H = v.h; CX = v.cx; CZ = v.cz; S = v.s; OX = d.ox; OZ = d.oz; DPR = dpr;
  const zoom = v.s / v.base, off = st.off, T = st.t, A = st.alpha ?? 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = A; ctx.textBaseline = 'alphabetic'; ctx.setLineDash([]);
  placer.clear();
  const ch = st.chrome;
  if (ch) for (let k = 0; k + 3 < ch.length; k += 4) placer.tryPlace(ch[k], ch[k + 1], ch[k + 2], ch[k + 3], 0);
  const p = d.player, px = p ? X(p.x) : 0, py = p ? Y(p.z) : 0, pin = !!p && inside(px, py, -10);
  if (pin) placer.tryPlace(px - 13, py - 13, px + 13, py + 13, 0);
  // Titelkartusche bleibt frei von Namen
  { const bw = W, bh = H, [tx, ty, tw, th] = titleBox(bw, bh), b = plan.box, x0 = X(OX + b.x) - (bw / 2) * zoom, y0 = Y(OZ + b.z) - (bh / 2) * zoom; placer.tryPlace(x0 + (tx - tw * 0.56) * zoom, y0 + (ty - th * 0.6) * zoom, x0 + (tx + tw * 0.56) * zoom, y0 + (ty + th * 0.6) * zoom, 0); }

  // ----- Kurs zum Wegpunkt -----
  const wp = d.waypoint;
  if (wp) {
    const x = X(wp.x), y = Y(wp.z);
    if (pin) { ctx.setLineDash([2, 7]); ctx.lineDashOffset = -T * 12; ctx.lineCap = 'round'; ctx.strokeStyle = '#2c6f9e'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.lineCap = 'butt'; }
    if (inside(x, y)) placer.tryPlace(x - 8, y - 22, x + 14, y + 6, 0);
  }

  // ----- Zeichen: nach Vorrang, alle reservieren ihren Platz vor den Texten -----
  order.length = 0;
  for (let k = 0; k < d.pois.length; k++) { const q = d.pois[k]; if (off?.has(groupOf(q.kind))) continue; let n = order.length; order.push(q); const r = RANK[q.kind] ?? 3; while (n > 0 && (RANK[order[n - 1].kind] ?? 3) < r) { order[n] = order[n - 1]; n--; } order[n] = q; }
  const kk = Math.min(1.15, 0.88 + zoom * 0.07);
  for (let k = order.length - 1; k >= 0; k--) {
    const q = order[k], x = X(q.x), y = Y(q.z);
    if (!inside(x, y, 6)) continue;
    const hot = st.hover === q, z = (q.kind === 'npc' ? 0.7 : q.kind === 'enemy' ? 0.8 : q.kind === 'pier' ? 0.82 : 1) * kk * (hot ? 1.18 : 1);
    if (q.kind === 'quest' || q.kind === 'turnin') { const f = (T * 0.7) % 1; ctx.globalAlpha = A * (1 - f) * 0.7; ctx.strokeStyle = '#9c6a18'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 11 + f * 12, 0, TAU); ctx.stroke(); ctx.globalAlpha = A; }
    drawPoi(ctx, x, y, q.kind, z, q.color, dpr);
    if (q.badge) drawPoi(ctx, x + 9.5 * z, y - 9.5 * z, q.badge, 0.62 * z, undefined, dpr);
  }
  for (let k = 0; k < order.length; k++) { const q = order[k], x = X(q.x), y = Y(q.z); if (inside(x, y, 6) && q.kind !== 'npc' && q.kind !== 'enemy') placer.tryPlace(x - 10, y - 10, x + 10, y + 10, 0); }

  // ----- Ziel, Wegpunkt, Gruppe -----
  const t = d.target;
  if (t) {
    const x = X(t.x), y = Y(t.z);
    if (inside(x, y)) {
      const f = (T * 0.9) % 1; ctx.globalAlpha = A * (1 - f) * 0.8; ctx.strokeStyle = '#8a4a10'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(x, y, 10 + f * 16, 0, TAU); ctx.stroke(); ctx.globalAlpha = A;
      drawPoi(ctx, x, y, 'target', 1.1, undefined, dpr); placer.tryPlace(x - 12, y - 12, x + 12, y + 12, 0);
      if (d.targetName) tag(ctx, d.targetName, x, y, 11, '#6a2c10');
    } else if (p) edge(ctx, x, y, 'target', d.targetName ?? 'Auftragsziel', Math.hypot(t.x - p.x, t.z - p.z));
  }
  if (wp) {
    const x = X(wp.x), y = Y(wp.z), dist = p ? Math.hypot(wp.x - p.x, wp.z - p.z) : 0;
    if (inside(x, y)) { drawPoi(ctx, x + 2, y - 9, 'waypoint', 1.15, undefined, dpr); const s = p ? `${wp.name ?? 'Wegpunkt'} · ${fmtDist(dist)}` : wp.name ?? 'Wegpunkt'; if (!put(ctx, F_NAME, s, x, y + 17, '#17445f')) put(ctx, F_NAME, s, x, y - 26, '#17445f'); }
    else edge(ctx, x, y, 'waypoint', wp.name ?? 'Wegpunkt', dist);
  }
  if (d.party) for (let k = 0; k < d.party.length; k++) {
    const q = d.party[k], x = X(q.x), y = Y(q.z);
    if (!inside(x, y, 0)) continue;
    ctx.save(); ctx.translate(x, y); if (q.heading !== undefined) ctx.rotate(-q.heading); drawPoi(ctx, 0, 0, 'party', 1, PARTY_COLORS.turquoise, dpr); ctx.restore();
    placer.tryPlace(x - 11, y - 11, x + 11, y + 11, 0); tag(ctx, q.name, x, y, 11, '#0d5a50');
  }

  // ----- Namen: Bezirke, Zeichen, Viertel, Wahrzeichen -----
  if (!off?.has('orte')) for (let k = 0; k < plan.places.length; k++) { const q = plan.places[k]; if (q.kind !== 'bezirk') continue; const x = X(q.x + OX), y = Y(q.z + OZ); if (inside(x, y, 0)) put(ctx, F_HOOD, q.label, x, y, '#4a2c12', HALO, 1.6); }
  for (let k = 0; k < order.length; k++) {
    const q = order[k], hot = st.hover === q;
    if (!hot && !(NAMED.has(q.kind) && (zoom >= 1.35 || q.kind !== 'quest')) && zoom < 2.2) continue;
    if (!hot && (q.kind === 'enemy' || (q.kind === 'npc' && zoom < 3))) continue;
    const x = X(q.x), y = Y(q.z);
    if (inside(x, y, 6)) tag(ctx, q.name || glyphName(q.kind), x, y, (q.kind === 'npc' ? 8 : 11) * kk, q.kind === 'boss' || q.kind === 'gate' || q.kind === 'battery' ? '#7d1f12' : INK);
  }
  if (!off?.has('orte')) for (let k = 0; k < plan.places.length; k++) {
    const q = plan.places[k];
    if (q.kind === 'bezirk' || (q.rank === 1 && zoom < 1.7)) continue;
    const x = X(q.x + OX), y = Y(q.z + OZ);
    if (!inside(x, y, 0)) continue;
    if (q.kind === 'viertel') put(ctx, F_HOOD, q.label, x, y, 'rgba(74,44,18,0.92)', HALO, 1.6) || put(ctx, F_HOOD, q.label, x, y - 20, 'rgba(74,44,18,0.92)', HALO, 1.6);
    else put(ctx, F_PLACE, q.label, x, y + 16, 'rgba(74,44,18,0.95)') || put(ctx, F_PLACE, q.label, x, y - 12, 'rgba(74,44,18,0.95)');
  }

  // ----- Eigener Standort: Kegel, Pfeil -----
  if (p && pin) {
    const v0 = d.view ?? p.heading;
    ctx.save(); ctx.translate(px, py);
    ctx.save(); ctx.rotate(-v0); viewCone(ctx, Math.max(58, Math.min(150, 34 * S))); ctx.restore();
    const f = (T * 0.5) % 1; ctx.globalAlpha = A * (1 - f) * 0.6; ctx.strokeStyle = '#b3781a'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, 12 + f * 14, 0, TAU); ctx.stroke(); ctx.globalAlpha = A;
    ctx.rotate(-p.heading); goldArrow(ctx, 1.15); ctx.restore();
  } else if (p) edge(ctx, px, py, d.foot ? 'npc' : 'ship', 'Dein Standort', Math.hypot(p.x - OX, p.z - OZ));
  ctx.globalAlpha = 1;
}

/** Zeichen unter dem Zeiger (Bildschirmpunkte) */
export function planHit(d: PlanLive, v: PlanView, sx: number, sy: number, off?: ReadonlySet<PlanGroup>): Poi | null {
  let best: Poi | null = null, bd = 16;
  for (const q of d.pois) { if (off?.has(groupOf(q.kind))) continue; const r = Math.hypot(v.w / 2 - (q.x - d.ox - v.cx) * v.s - sx, v.h / 2 - (q.z - d.oz - v.cz) * v.s - sy) - (RANK[q.kind] ?? 3) * 0.2; if (r < bd) { bd = r; best = q; } }
  return best;
}
export const lastPlanLabels = (): { count: number; at: (i: number, out: number[]) => number[] } => ({ count: placer.n, at: (i, out) => placer.at(i, out) });
