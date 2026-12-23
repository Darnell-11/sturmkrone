// 6.0 – Lebendige Schicht der Seekarte über dem gemalten Blatt (`chartArt.ts`): Banner und Namen der Inseln, Schiffe, Schlachten mit Pulverrauch,
// Konvois, Wetter, Strömungen, Kriegsfronten, Expeditionen, Überfälle, Aufträge, Gruppe, Wegpunkt und der eigene Pfeil. Je Bild ohne neue Objekte:
// die Umrechnung liest Modulvariablen, alle Beschriftungen laufen durch EINEN `LabelPlacer` (nichts überlappt), Zeichen sind fertige Stempel.
import type { IslandDef } from '../../data/regions';
import { FACTIONS } from '../../data/factions';
import { PLAYABLE_RADIUS } from '../../data/world';
import { profileOf, type GoodId } from '../../data/economy';
import { PARTY_COLORS } from '../../data/partyMarks';
import { isTravelPort } from '../../world/fastTravel';
import { LABEL_ZOOM, LabelPlacer, MarkClusters, TextWidths, WAR_CLUSTER_PX, WAR_LABEL_ZOOM, labelShown, slideIn, type LabelRank, type MapView } from '../mapView';
import { drawPoi } from './glyphs';
import { FELL, TEXT } from './ink';
import { makeCanvas, ctx2d, type Surface } from './ink';
import type { PoiKind, WorldMapData } from './mapMarks';

type Ctx = CanvasRenderingContext2D;

/** Ebenen der Seekarte, einzeln ein- und ausblendbar */
export interface MapLayers { sectors: boolean; seas: boolean; war: boolean; events: boolean; weather: boolean; currents: boolean; raids: boolean; routes: boolean; trade: boolean }
export const MAP_LAYERS: readonly { id: keyof MapLayers; label: string; hint: string; mark: PoiKind | null }[] = [
  { id: 'sectors', label: 'Mächte & Ringe', hint: 'Die Reiche der fünf Mächte und die fünf Gefahrenringe', mark: 'fort' },
  { id: 'seas', label: 'Meere & Meeresleuchten', hint: 'Namen und Farben der See-Regionen, dazu die Gebiete, in denen das Wasser nachts leuchtet', mark: null },
  { id: 'war', label: 'Krieg & Frontlinien', hint: 'Armadas mit Zielen, Belagerungen, Großschlachten, Bündnisse und eroberte Inseln', mark: 'warquest' },
  { id: 'events', label: 'Ereignisse & Konvois', hint: 'Schatz-Galeonen, Wrackfelder, Schiffbrüchige, Seeungeheuer, Handelskonvois und Seeschlachten', mark: 'galeone' },
  { id: 'raids', label: 'Überfälle & Raids', hint: 'Lohnende Ziele mit Totenkopf-Stufe; mit dem Zeiger darüber erscheint die Beute', mark: 'raid' },
  { id: 'routes', label: 'Expeditionen', hint: 'Unterwegs befindliche Schiffe deiner Flotte mit Restzeit', mark: 'ship' },
  { id: 'weather', label: 'Wetterfronten', hint: 'Gewitter und Orkane, Nebelbänke, Flauten', mark: null },
  { id: 'currents', label: 'Strömungen', hint: 'Elf Windstraßen: mit dem Strom segelst du schneller', mark: null },
  { id: 'trade', label: 'Kontor-Handel', hint: 'Überschuss ▲ und Bedarf ▼ entdeckter Häfen', mark: 'trader' },
];
export const defaultLayers = (): MapLayers => ({ sectors: true, seas: true, war: true, events: true, weather: true, currents: true, raids: true, routes: true, trade: true });

export interface ChartDrawState {
  selected: string | null;
  /** Insel unter dem Zeiger */
  hover?: string | null;
  layers: MapLayers;
  /** Aktueller Zoom relativ zur Gesamtansicht (1× = ganze Welt) */
  zoom: number;
  /** Bedienelemente über der Karte als flache Liste (x0, y0, x1, y1, …): dort setzt die Karte keine Namen */
  chrome?: readonly number[];
  /** Flächen der gemalten Bogenschriften (Ringe, Mächte, Meere): Namen weichen ihnen aus */
  arcs?: readonly number[];
  /** Davon nur die Namen der Mächte: auf ihnen steht in der Gesamtansicht kein Zeichen, es rückt daneben (`aside`) */
  names?: readonly number[];
  /** Uhr in Sekunden für Pulse und Rauch */
  t: number;
  /** Deckkraft der Schicht (Übergang zur Ortskarte) */
  alpha?: number;
}

/** Tusche und Pergamenttöne der Beschriftung */
export const PEN = { ink: 'rgba(16,11,7,0.92)', name: '#efe3c4', dim: 'rgba(222,206,170,0.72)', gold: '#eac983', war: '#ffbf8f', sea: '#bfe2dd', red: '#ff8a6a', green: '#6fd8a0' } as const;

// ---------- Arbeitsvariablen (kein Abschluss je Bild) ----------

let W = 0, H = 0, CX = 0, CZ = 0, S = 1, T = 0, DPR = 1;
const mx = (x: number): number => W / 2 - (x - CX) * S;
const my = (z: number): number => H / 2 - (z - CZ) * S;
const seen = (x: number, y: number, m: number): boolean => x > -m && x < W + m && y > -m && y < H + m;
/** Zeichengröße: auf kleinen Karten (Handy, ganze Welt) schrumpfen die Zeichen mit, sonst deckten sie die halbe See zu; am PC immer 1 */
let IK = 1;
const poi = (ctx: Ctx, x: number, y: number, kind: PoiKind | GoodId, k: number, col: string | undefined, dpr: number): void => drawPoi(ctx, x, y, kind, k * IK, col, dpr);

// ---------- Ausweichen: kein Zeichen auf dem Namen einer Macht ----------

/** Kästen der Machtnamen und wie weit ihnen ausgewichen wird (1 in der Gesamtansicht, 0 ab 1,6×) */
let NB: readonly number[] = [], NW = 0;
/** Ergebnis von `aside` */
let AX = 0, AY = 0;
const near4: number[] = [];
const AWAY = 40;
/**
 * Nächster Platz für ein Zeichen (`hw` halbe Breite, `up`/`dn` Höhe über und unter seiner Mitte), an dem es keinen Machtnamen berührt. Hängt nur vom Ort ab:
 * Zeichnung und Zeiger (`chartHit`) finden dieselbe Stelle.
 */
function aside(x: number, y: number, hw: number, up = hw, dn = hw): void {
  AX = x; AY = y;
  if (NW <= 0) return;
  near4.length = 0;
  const m = AWAY + 2;
  let on = false;
  for (let k = 0; k + 3 < NB.length; k += 4) {
    if (x + hw + m < NB[k] || x - hw - m > NB[k + 2] || y + dn + m < NB[k + 1] || y - up - m > NB[k + 3]) continue;
    near4.push(NB[k], NB[k + 1], NB[k + 2], NB[k + 3]);
    if (x + hw > NB[k] && x - hw < NB[k + 2] && y + dn > NB[k + 1] && y - up < NB[k + 3]) on = true;
  }
  if (!on) return;
  for (let r = 1.5; r <= AWAY; r += 1.5) for (let a = 0; a < 24; a++) {
    const t = (a / 24) * Math.PI * 2, qx = x + Math.cos(t) * r, qy = y + Math.sin(t) * r;
    let free = true;
    for (let k = 0; k < near4.length && free; k += 4) free = !(qx + hw > near4[k] && qx - hw < near4[k + 2] && qy + dn > near4[k + 1] && qy - up < near4[k + 3]);
    if (free) { AX = x + (qx - x) * NW; AY = y + (qy - y) * NW; return; }
  }
}
/** So weit läuft der Zeiger von (ax, ay) nach (x, y), ohne einen Buchstaben zu berühren (Kästen x0, y0, x1, y1 …): die ganze Strecke oder bis kurz davor */
export function leaderReach(ax: number, ay: number, x: number, y: number, boxes: readonly number[]): number {
  const l = Math.hypot(x - ax, y - ay), ux = (x - ax) / (l || 1), uy = (y - ay) / (l || 1);
  for (let s = 0; s <= l; s++) for (let k = 0; k + 3 < boxes.length; k += 4) {
    const px = ax + ux * s, py = ay + uy * s;
    if (px > boxes[k] - 3 && px < boxes[k + 2] + 3 && py > boxes[k + 1] - 3 && py < boxes[k + 3] + 3) return Math.max(0, s - 1);
  }
  return l;
}
/** Feiner Zeiger vom versetzten Zeichen zu seinem Ort; liegt der Ort unter einem Machtnamen, endet er davor (die Kästen stammen vom letzten `aside`) */
function leader(ctx: Ctx, x: number, y: number, r: number): void {
  const dx = x - AX, dy = y - AY, l = Math.hypot(dx, dy);
  if (l < 6) return;
  const e = leaderReach(AX, AY, x, y, near4), a = Math.min(l, r);
  if (e < l && e - a < 4) return;
  ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(AX + (dx / l) * a, AY + (dy / l) * a); ctx.lineTo(AX + (dx / l) * e, AY + (dy / l) * e);
  ctx.strokeStyle = PEN.ink; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = PEN.gold; ctx.lineWidth = 1.1; ctx.stroke(); ctx.lineCap = 'butt';
  if (e >= l) { ctx.fillStyle = PEN.gold; ctx.beginPath(); ctx.arc(x, y, 1.7, 0, Math.PI * 2); ctx.fill(); }
}
/** Linien (Strömungen) laufen nicht durch die Buchstaben der Machtnamen: jeder Kasten wird aus der Zeichenfläche genommen */
function spareNames(ctx: Ctx): void {
  if (NW < 0.5) return;
  for (let k = 0; k + 3 < NB.length; k += 4) { if (NB[k + 2] < 0 || NB[k] > W) continue; ctx.beginPath(); ctx.rect(-9, -9, W + 18, H + 18); ctx.rect(NB[k] - 1, NB[k + 1] - 1, NB[k + 2] - NB[k] + 2, NB[k + 3] - NB[k + 1] + 2); ctx.clip('evenodd'); }
}
/** Zeichen setzen: weicht den Machtnamen aus und hält seinen Platz frei (`keep`) */
function mark(ctx: Ctx, x: number, y: number, kind: PoiKind | GoodId, k: number, col?: string, keep = true, dn = 12): void {
  const q = 12 * k * IK;
  aside(x, y, q, q, Math.max(q, dn * k * IK));
  leader(ctx, x, y, q);
  poi(ctx, AX, AY, kind, k, col, DPR);
  if (keep) placer.reserve(AX - q, AY - q, AX + q, AY + q);
}
const TAU = Math.PI * 2;

const placer = new LabelPlacer(900);
/** Plätze der Banner (x, y, Größe); sie werden erst nach den Kriegszeichen reserviert, damit kein Inselname eine Flagge zudeckt */
const flags = new Float32Array(3 * 260);
let flagN = 0;
const widths = new TextWidths();
const WAR_MAX = 48;
const warX = new Float32Array(WAR_MAX), warY = new Float32Array(WAR_MAX), warKind = new Uint8Array(WAR_MAX);
const clusters = new MarkClusters(WAR_MAX);
const COUNT_TEXT: string[] = [];
const countText = (n: number): string => (COUNT_TEXT[n] ??= `×${n}`);
const F_NAME = `400 13px ${FELL}`, F_BIG = `400 15px ${FELL}`, F_MEGA = `400 18px ${FELL}`, F_BADGE = `600 11px ${TEXT}`, F_EVENT = `700 12px ${TEXT}`, F_SEA = `italic 400 12px ${FELL}`;
/** Zweiter und dritter Fels einer Riff-Passage */
const REEF_TAIL = / I{2,3}$/;
const DASH_NONE: number[] = [], D34 = [3, 4], D35 = [3, 5], D54 = [5, 4], D64 = [6, 4], D25 = [2, 5], D106 = [10, 6], D45 = [4, 5], D147 = [14, 7];

/** Rang der Beschriftung: Städte, Festungen und das Hauptquartier immer, Häfen, Bosse und Leuchttürme ab 1,15×, der Rest ebenso */
export function labelRank(i: Pick<IslandDef, 'kind' | 'marine' | 'mega' | 'skerry'>): LabelRank {
  if (i.mega || i.kind === 'town' || i.kind === 'citadel' || i.kind === 'marinefort' || i.marine === 'hq') return 3;
  if (i.skerry) return 1;
  if (i.kind === 'harbor' || i.kind === 'boss' || i.kind === 'lighthouse') return 2;
  return 1;
}
let sortedFor: readonly IslandDef[] | null = null;
let sorted: IslandDef[] = [];
/** Inseln nach Rang (hoch zuerst, die Heimatstadt vor allen, Grenzfesten zuletzt), neu nur, wenn sich die Liste ändert */
function byRank(list: readonly IslandDef[]): IslandDef[] {
  if (sortedFor === list) return sorted;
  sortedFor = list;
  sorted = list.slice().sort((a, b) => labelRank(b) - labelRank(a) || +(b.kind === 'town') - +(a.kind === 'town') || +(a.marine === 'border') - +(b.marine === 'border') || b.r - a.r);
  return sorted;
}

/** Abzeichen eines Hafens: grünes ▲ mit Überschuss, goldenes ▼ mit Bedarf (je höchstens zwei Waren als Stiche); violett unterlegt = Schwarzmarkt */
const TRADE_K = 0.56, TRADE_W = 15;
function tradeBadge(ctx: Ctx, i: IslandDef, x: number, y: number): boolean {
  const p = profileOf(i), a = Math.min(2, p.produce.length), b = Math.min(2, p.demand.length), w = (a ? 10 + a * TRADE_W : 0) + (b ? 10 + b * TRADE_W : 0) + (a && b ? 5 : 0);
  if (!w) return true;
  if (!placer.tryPlace(x - w / 2 - 4, y - 9, x + w / 2 + 4, y + 9)) return false;
  ctx.beginPath(); ctx.roundRect(x - w / 2 - 4, y - 8.5, w + 8, 17, 8.5); ctx.fillStyle = p.blackMarket ? 'rgba(48,26,66,0.82)' : 'rgba(18,14,10,0.72)'; ctx.fill(); ctx.strokeStyle = p.blackMarket ? 'rgba(190,150,230,0.6)' : 'rgba(205,184,136,0.4)'; ctx.lineWidth = 0.8; ctx.stroke();
  let q = x - w / 2;
  for (let s = 0; s < 2; s++) {
    const list = s ? p.demand : p.produce, n = s ? b : a;
    if (!n) continue;
    if (s && a) q += 5;
    ctx.beginPath(); if (s) { ctx.moveTo(q, y - 2.6); ctx.lineTo(q + 7, y - 2.6); ctx.lineTo(q + 3.5, y + 3.2); } else { ctx.moveTo(q, y + 2.6); ctx.lineTo(q + 7, y + 2.6); ctx.lineTo(q + 3.5, y - 3.2); } ctx.closePath(); ctx.fillStyle = s ? '#e9c069' : '#8fd08a'; ctx.fill();
    q += 10;
    for (let k = 0; k < n; k++, q += TRADE_W) drawPoi(ctx, q + 6.5, y, list[k], TRADE_K, undefined, DPR);
  }
  return true;
}

/** Texte mit Prozentzahl nur neu bauen, wenn sie sich ändern */
const siegeText = new Map<string, { p: number; t: string }>();
function siegeLabel(name: string, progress: number): string {
  const p = Math.round(progress * 100), c = siegeText.get(name);
  if (c && c.p === p) return c.t;
  const t = `${name} · ${p} %`;
  if (siegeText.size > 60) siegeText.clear();
  siegeText.set(name, { p, t });
  return t;
}
const pairText = new Map<string, string>();
function battleLabel(a: keyof typeof FACTIONS, b: keyof typeof FACTIONS): string {
  const k = a + b; let t = pairText.get(k);
  if (!t) pairText.set(k, (t = `Seeschlacht ${FACTIONS[a].name} gegen ${FACTIONS[b].name}`));
  return t;
}
const fleetText = new Map<string, string>();
function armadaLabel(name: string, ships: number): string {
  const k = name + ships; let t = fleetText.get(k);
  if (!t) { if (fleetText.size > 120) fleetText.clear(); fleetText.set(k, (t = `${name} (${ships})`)); }
  return t;
}
let timeText = new Map<number, string>();
/** Restzeit als „1 h 05 min“ bzw. „12 min“ */
export function leftText(sec: number): string {
  const m = Math.max(1, Math.ceil(sec / 60));
  let t = timeText.get(m);
  if (!t) { if (timeText.size > 300) timeText = new Map(); timeText.set(m, (t = m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`)); }
  return t;
}

// ---------- Beschriftung ----------

/** Beschriftung setzen, wenn kein anderes Rechteck im Weg liegt; liefert true, wenn gezeichnet */
function label(ctx: Ctx, font: string, text: string, x: number, y: number, fill: string): boolean {
  ctx.font = font;
  const w = widths.get(ctx, font, text);
  x = slideIn(x, w, W);
  if (!(x > 0) || y < 16 || y > H - 8 || !placer.tryPlace(x - w / 2 - 1, y - 12, x + w / 2 + 1, y + 4)) return false;
  write(ctx, font, text, x, y, fill);
  return true;
}
function write(ctx: Ctx, font: string, text: string, x: number, y: number, fill: string): void {
  ctx.font = font; ctx.textAlign = 'center';
  ctx.lineWidth = 3.4; ctx.strokeStyle = PEN.ink; ctx.strokeText(text, x, y);
  ctx.fillStyle = fill; ctx.fillText(text, x, y);
}
const label2 = (ctx: Ctx, text: string, x: number, yBelow: number, yAbove: number, fill: string): boolean => label(ctx, F_EVENT, text, x, yBelow, fill) || label(ctx, F_EVENT, text, x, yAbove, fill);

/** So weit darf ein Ortsname höchstens von seinem Zeichen abrücken (8 Bildpunkte Grundabstand + dies); sonst liest man ihn beim Nachbarn, dann entfällt er lieber */
const REACH = 12;
const MEGA_FONTS = [F_MEGA, F_BIG, F_NAME], MEGA_SIDE = [0, 0.45, -0.45, 0.85, -0.85];
/** Umkreissuche im Gedränge: in kleinen Schritten von der Insel weg, zuerst seitlich daneben und darunter, erst danach darüber (dort liest man den Namen eher zur Nachbarinsel) */
function nearby(ctx: Ctx, font: string, name: string, x: number, y: number, rr: number, fill: string, reach = REACH): boolean {
  const hw = megaHalf(ctx, font, name);
  for (let far = 0; far <= reach; far += 6) {
    for (let s = -1; s <= 1; s += 2) {
      const lx = x - s * (rr + 8 + hw);
      if (lx - hw > 8 && lx + hw < W - 8 && (label(ctx, font, name, lx, y + 5 + far, fill) || label(ctx, font, name, lx, y + 5 - far, fill))) return true;
    }
    for (let k = 0; k < MEGA_SIDE.length; k++) if (label(ctx, font, name, clampX(x + MEGA_SIDE[k] * hw, hw), y + rr + 17 + far, fill)) return true;
  }
  for (let far = 0; far <= reach; far += 6) for (let k = 0; k < MEGA_SIDE.length; k++) if (label(ctx, font, name, clampX(x + MEGA_SIDE[k] * hw, hw), y - rr - 7 - far, fill)) return true;
  return false;
}
function townLabel(ctx: Ctx, i: IslandDef): void {
  const x = mx(i.x), y = my(i.z), r = i.r * S * 1.3, rr = Math.max(12 * IK, r); // gemessen vom sichtbaren Zeichen: am Handy ist es kleiner
  if (!label(ctx, F_BIG, i.name, x, y - r - 7, PEN.name) && !label(ctx, F_BIG, i.name, x, y + r + 17, PEN.name) && !nearby(ctx, F_BIG, i.name, x, y, rr, PEN.name)) nearby(ctx, F_NAME, i.name, x, y, rr, PEN.name);
}
/** Name einer Mega-Insel oder Zitadelle: über der Insel, sonst darunter, rechts oder links; am Bildrand nach innen geschoben */
function megaLabel(ctx: Ctx, i: IslandDef, known: boolean): void {
  const sx = mx(i.x), sy = my(i.z);
  if (!seen(sx, sy, 40)) return;
  // ganze Welt auf dem Handy: dort ist nur Platz für die Namen der Mächte und der schon besuchten Großinseln
  if (!known && PLAYABLE_RADIUS * S < 230) return;
  const rr = Math.max(11, i.r * S * (known ? 1.3 : 1.15)), fill = known ? PEN.gold : PEN.dim;
  // dicht an der Insel, notfalls eine Nummer kleiner; steht überall schon etwas, versetzt oder eine Zeile weiter weg
  for (let q = 0; q < 3; q++) {
    const f = MEGA_FONTS[q], hw = megaHalf(ctx, f, i.name), lx = clampX(sx, hw);
    if (label(ctx, f, i.name, lx, sy - rr - 7, fill) || label(ctx, f, i.name, lx, sy + rr + 17, fill)) return;
    if (sx + rr + 8 + hw * 2 < W - 8 && label(ctx, f, i.name, sx + rr + 8 + hw, sy + 5, fill)) return;
    if (sx - rr - 8 - hw * 2 > 8 && label(ctx, f, i.name, sx - rr - 8 - hw, sy + 5, fill)) return;
  }
  for (let q = 1; q < 3; q++) if (nearby(ctx, MEGA_FONTS[q], i.name, sx, sy, rr, fill)) return;
  // kein Platz frei: die großen Namen stehen trotzdem (über dem Bogen eines Meeres- oder Ringnamens), nur nie über dem Namen einer Macht
  const hw = megaHalf(ctx, F_MEGA, i.name), lx = clampX(sx, hw), ly = sy + rr + 17;
  if (NW > 0) for (let k = 0; k + 3 < NB.length; k += 4) if (lx + hw > NB[k] && lx - hw < NB[k + 2] && ly + 4 > NB[k + 1] && ly - 13 < NB[k + 3]) return;
  write(ctx, F_MEGA, i.name, lx, ly, fill);
}
const megaHalf = (ctx: Ctx, font: string, name: string): number => { ctx.font = font; return widths.get(ctx, font, name) / 2; };
/** Mitte einer Zeile so, dass sie ganz auf dem Blatt steht */
const clampX = (x: number, hw: number): number => Math.min(W - hw - 8, Math.max(hw + 8, x));

// ---------- Stempel: Rauch, Wirbel, Banner ----------

let puff: Surface | null = null;
/** Weiche Pulverwolke, einmal gezeichnet */
function puffSprite(): Surface | null {
  if (puff) return puff;
  if (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined') return null;
  const c = makeCanvas(96, 96), g = ctx2d(c);
  for (const [x, y, r, a] of [[48, 50, 40, 0.5], [34, 42, 24, 0.42], [62, 40, 26, 0.42], [50, 32, 22, 0.36]] as const) {
    const q = g.createRadialGradient(x, y, 1, x, y, r); q.addColorStop(0, `rgba(226,214,192,${a})`); q.addColorStop(0.55, `rgba(196,180,154,${a * 0.5})`); q.addColorStop(1, 'rgba(170,152,126,0)');
    g.fillStyle = q; g.fillRect(0, 0, 96, 96);
  }
  return (puff = c);
}
/** Schlacht: aufquellender Pulverrauch, Mündungsblitz, gekreuzte Klingen */
function battleMark(ctx: Ctx, x: number, y: number, k: number, seed: number): void {
  if (!seen(x, y, 60)) return;
  aside(x, y, 12 * k * IK); leader(ctx, x, y, 12 * k * IK); x = AX; y = AY; k *= IK;
  placer.reserve(x - 11, y - 11, x + 11, y + 11);
  const p = puffSprite(), a0 = ctx.globalAlpha;
  if (p) for (let n = 0; n < 4; n++) {
    const ph = (T * 0.42 + n * 0.25 + seed * 0.37) % 1, a = n * 1.57 + seed, r = (9 + ph * 24) * k;
    ctx.globalAlpha = a0 * Math.sin(ph * Math.PI) * 0.85;
    ctx.drawImage(p as CanvasImageSource, x + Math.cos(a) * ph * 13 * k - r, y - ph * 12 * k + Math.sin(a) * 6 * k - r, r * 2, r * 2);
  }
  const fl = (T * 1.7 + seed) % 1;
  if (fl < 0.16) { ctx.globalAlpha = a0 * (1 - fl / 0.16) * 0.9; ctx.fillStyle = '#ffd08a'; ctx.beginPath(); ctx.arc(x + Math.cos(seed * 9 + Math.floor(T * 1.7)) * 11 * k, y + Math.sin(seed * 7 + Math.floor(T * 1.7)) * 8 * k, 3.4 * k, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = a0;
  drawPoi(ctx, x, y, 'battle', k, undefined, DPR);
}

/** Wehendes Banner: Stab und zweizipfliges Tuch in den Farben der Macht */
function banner(ctx: Ctx, x: number, y: number, k: number, col: string, seed: number, gold = false): void {
  ctx.lineCap = 'round';
  ctx.strokeStyle = PEN.ink; ctx.lineWidth = 3 * k; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 17 * k); ctx.stroke();
  ctx.strokeStyle = gold ? '#f0d08a' : '#cdb888'; ctx.lineWidth = 1.3 * k; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 17 * k); ctx.stroke();
  const w = Math.sin(T * 2.4 + seed) * 1.2 * k, l = (gold ? 14 : 11) * k, h = (gold ? 8.5 : 7) * k, y0 = y - 16.5 * k;
  ctx.beginPath(); ctx.moveTo(x, y0);
  ctx.quadraticCurveTo(x + l * 0.45, y0 - w, x + l, y0 + w * 0.6); ctx.lineTo(x + l * 0.72, y0 + h * 0.5 + w * 0.3); ctx.lineTo(x + l, y0 + h + w * 0.6);
  ctx.quadraticCurveTo(x + l * 0.45, y0 + h - w, x, y0 + h); ctx.closePath();
  ctx.strokeStyle = PEN.ink; ctx.lineWidth = 2.2 * k; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = col; ctx.fill();
  if (gold) { ctx.strokeStyle = '#1a120a'; ctx.lineWidth = 1.4 * k; ctx.beginPath(); ctx.moveTo(x + l * 0.2, y0 + h * 0.3); ctx.lineTo(x + l * 0.6, y0 + h * 0.75); ctx.moveTo(x + l * 0.6, y0 + h * 0.3); ctx.lineTo(x + l * 0.2, y0 + h * 0.75); ctx.stroke(); }
  ctx.lineCap = 'butt';
}

/** Orkan- und Gewitterzelle: langsam drehender Wolkenwirbel in Tusche mit Wetterleuchten */
function stormCell(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  const a0 = ctx.globalAlpha, g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(14,18,26,0.62)'); g.addColorStop(0.7, 'rgba(24,30,42,0.42)'); g.addColorStop(1, 'rgba(24,30,42,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(196,206,226,0.72)';
  const rot = T * 0.16 + seed;
  for (let arm = 0; arm < 5; arm++) {
    const b = rot + (arm / 5) * TAU;
    ctx.beginPath();
    for (let n = 0; n <= 12; n++) { const f = n / 12, a = b + f * 2.5, q = r * (0.16 + 0.74 * f), px = x + Math.cos(a) * q, py = y + Math.sin(a) * q; if (n) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.lineWidth = Math.max(0.8, Math.min(2.2, r * 0.05)); ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(x, y, r * 0.13, 0, TAU); ctx.lineWidth = 1.2; ctx.stroke();
  const fl = (T * 0.31 + seed * 0.7) % 1;
  if (fl < 0.09 && r > 9) {
    const q = Math.floor(T * 0.31 + seed * 0.7) * 2.4 + seed, bx = x + Math.cos(q) * r * 0.45, by = y + Math.sin(q) * r * 0.4, u = Math.min(9, r * 0.28);
    ctx.globalAlpha = a0 * (1 - fl / 0.09); ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(bx + u * 0.3, by - u); ctx.lineTo(bx - u * 0.35, by + u * 0.1); ctx.lineTo(bx + u * 0.25, by); ctx.lineTo(bx - u * 0.25, by + u); ctx.stroke(); ctx.globalAlpha = a0;
  }
  ctx.lineCap = 'butt';
}
/** Nebelbank: treibende Schwaden */
function fogCell(ctx: Ctx, x: number, y: number, r: number, seed: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(222,224,216,0.36)'); g.addColorStop(0.7, 'rgba(214,216,208,0.2)'); g.addColorStop(1, 'rgba(214,216,208,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(236,238,230,0.6)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.beginPath();
  for (let n = -2; n <= 2; n++) {
    const yy = y + n * r * 0.3, half = Math.sqrt(Math.max(0, 1 - (n * 0.3) ** 2)) * r * 0.72, dr = Math.sin(T * 0.4 + n + seed) * r * 0.08;
    ctx.moveTo(x - half + dr, yy); ctx.quadraticCurveTo(x - half * 0.5 + dr, yy - r * 0.09, x + dr, yy); ctx.quadraticCurveTo(x + half * 0.5 + dr, yy + r * 0.09, x + half + dr, yy);
  }
  ctx.stroke(); ctx.lineCap = 'butt';
}
/** Flaute: glatte See als ruhige Doppellinien im Punktkreis */
function calmCell(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.fillStyle = 'rgba(240,220,160,0.1)'; ctx.strokeStyle = 'rgba(240,222,170,0.55)'; ctx.lineWidth = 1.1; ctx.setLineDash(D34);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.stroke(); ctx.setLineDash(DASH_NONE);
  ctx.beginPath(); for (let n = -1; n <= 1; n++) { const half = r * (0.5 - Math.abs(n) * 0.16), yy = y + n * r * 0.26; ctx.moveTo(x - half, yy); ctx.lineTo(x + half, yy); } ctx.stroke();
}
/** Meeresleuchten: sanft schimmernder türkisfarbener Hof mit treibenden Funken */
function glowField(ctx: Ctx, x: number, y: number, r: number, k: number, seed: number): void {
  const p = 0.72 + 0.28 * Math.sin(T * 0.9 + seed), g = ctx.createRadialGradient(x, y, 0, x, y, r), a0 = ctx.globalAlpha;
  g.addColorStop(0, `rgba(40,190,196,${0.6 * k * p})`); g.addColorStop(0.55, `rgba(24,120,140,${0.42 * k * p})`); g.addColorStop(1, 'rgba(10,60,80,0)');
  ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#b8fff2';
  for (let n = 0; n < 9; n++) {
    const a = n * 2.4 + seed + T * 0.05, q = r * (0.18 + 0.66 * ((n * 0.381 + seed * 0.13) % 1)), tw = Math.sin(T * 1.6 + n * 2.1 + seed);
    if (tw < 0) continue;
    ctx.globalAlpha = a0 * tw * 0.85 * k; ctx.beginPath(); ctx.arc(x + Math.cos(a) * q, y + Math.sin(a) * q, 0.8 + tw * 0.8, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = a0;
}

/** Spielerpfeil der Karten (am Ursprung, zeigt nach oben): Altgold mit dunkler Kante, linke Hälfte im Licht */
export function goldArrow(ctx: Ctx, k: number): void {
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0, -11 * k); ctx.lineTo(7.4 * k, 8 * k); ctx.lineTo(0, 4 * k); ctx.lineTo(-7.4 * k, 8 * k); ctx.closePath();
  ctx.strokeStyle = 'rgba(16,10,5,0.95)'; ctx.lineWidth = 3.6 * k; ctx.stroke(); ctx.fillStyle = '#d99f3c'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -11 * k); ctx.lineTo(0, 4 * k); ctx.lineTo(-7.4 * k, 8 * k); ctx.closePath(); ctx.fillStyle = '#ffe3a0'; ctx.fill();
}

/** Punkt auf einem flachen Linienzug bei Anteil `k` (0 … 1) der Länge; schreibt x, z und die Richtung */
export function alongInto(pts: readonly number[], k: number, out: { x: number; z: number; dx: number; dz: number }): void {
  let L = 0;
  for (let n = 2; n < pts.length; n += 2) L += Math.hypot(pts[n] - pts[n - 2], pts[n + 1] - pts[n - 1]);
  let rest = Math.max(0, Math.min(1, k)) * L;
  for (let n = 2; n < pts.length; n += 2) {
    const dx = pts[n] - pts[n - 2], dz = pts[n + 1] - pts[n - 1], l = Math.hypot(dx, dz) || 1;
    if (rest <= l || n + 2 >= pts.length) { const f = Math.min(1, rest / l); out.x = pts[n - 2] + dx * f; out.z = pts[n - 1] + dz * f; out.dx = dx / l; out.dz = dz / l; return; }
    rest -= l;
  }
  out.x = pts[0]; out.z = pts[1]; out.dx = 0; out.dz = 1;
}
const AL = { x: 0, z: 0, dx: 0, dz: 0 };
function trace(ctx: Ctx, pts: readonly number[]): void {
  ctx.beginPath();
  for (let k = 0; k + 1 < pts.length; k += 2) { const x = mx(pts[k]), y = my(pts[k + 1]); if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
}

/** Kleine Totenköpfe der Gefahrenstufe unter einem Raid-Zeichen */
function skullPips(ctx: Ctx, x: number, y: number, n: number, col: string): void {
  const w = 5.6, x0 = x - ((n - 1) * w) / 2;
  for (let k = 0; k < n; k++) {
    const px = x0 + k * w;
    ctx.fillStyle = PEN.ink; ctx.beginPath(); ctx.arc(px, y, 3.3, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(px, y - 0.3, 2.1, 0, TAU); ctx.fill(); ctx.fillRect(px - 1, y + 1, 2, 1.7);
    ctx.fillStyle = '#200c08'; ctx.fillRect(px - 1.2, y - 0.7, 0.9, 0.9); ctx.fillRect(px + 0.3, y - 0.7, 0.9, 0.9);
  }
}

/** Lebendige Schicht der Seekarte */
export function drawChartLive(ctx: Ctx, w: number, h: number, dpr: number, v: MapView, d: WorldMapData, st: ChartDrawState): void {
  W = w; H = h; CX = v.cx; CZ = v.cz; S = v.scale; T = st.t; DPR = dpr;
  const L = st.layers, zoom = st.zoom, tiny = PLAYABLE_RADIUS * S < 230;
  IK = Math.round(Math.max(0.72, Math.min(1, (PLAYABLE_RADIUS * S) / 300)) * 25) / 25;
  NB = st.names ?? []; { const f = Math.max(0, Math.min(1, (zoom - 1.35) / 0.25)); NW = NB.length ? 1 - f * f * (3 - 2 * f) : 0; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.setLineDash(DASH_NONE);
  ctx.globalAlpha = st.alpha ?? 1;
  ctx.textBaseline = 'alphabetic';
  placer.clear();
  const ch = st.chrome;
  if (ch) for (let k = 0; k + 3 < ch.length; k += 4) placer.reserve(ch[k], ch[k + 1], ch[k + 2], ch[k + 3]);
  const A = st.alpha ?? 1, isl = byRank(d.islands), sel = st.selected, p = d.markers.player, px = mx(p.x), py = my(p.z);

  // ----- Meer: Leuchten, Strömungen, Wetter -----
  if (L.seas && d.glow) for (let k = 0; k < d.glow.length; k++) { const q = d.glow[k], x = mx(q.x), y = my(q.z), r = Math.max(9, q.r * S); if (seen(x, y, r)) glowField(ctx, x, y, r, q.k, k * 1.7); }
  const cur = d.currents;
  if (L.currents && cur) {
    ctx.save(); spareNames(ctx);
    ctx.lineCap = 'round';
    for (let c = 0; c < cur.length; c++) {
      const pts = cur[c].pts;
      if (pts.length < 4) continue;
      // Stromband: heller Grund, darauf eine fließende Strichlinie (läuft in Stromrichtung)
      trace(ctx, pts); ctx.strokeStyle = 'rgba(130,206,214,0.13)'; ctx.lineWidth = Math.max(5, 150 * S); ctx.stroke();
      ctx.setLineDash(D147); ctx.lineDashOffset = -T * 14; ctx.strokeStyle = 'rgba(170,226,226,0.62)'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.lineDashOffset = 0;
      const n = pts.length / 2;
      ctx.strokeStyle = 'rgba(196,240,238,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let k = Math.floor(n / 6); k < n - 1; k += Math.max(4, Math.floor(n / 4))) {
        const ax = mx(pts[k * 2]), ay = my(pts[k * 2 + 1]), a = Math.atan2(my(pts[k * 2 + 3]) - ay, mx(pts[k * 2 + 2]) - ax);
        ctx.moveTo(ax + Math.cos(a + 2.5) * 7, ay + Math.sin(a + 2.5) * 7); ctx.lineTo(ax, ay); ctx.lineTo(ax + Math.cos(a - 2.5) * 7, ay + Math.sin(a - 2.5) * 7);
      }
      ctx.stroke();
    }
    ctx.restore(); ctx.lineCap = 'butt';
  }
  const cells = d.cells;
  if (L.weather && cells) for (let k = 0; k < cells.length; k++) {
    const c = cells[k], x = mx(c.x), y = my(c.z), r = Math.max(8, c.r * S);
    if (!seen(x, y, r)) continue;
    if (c.kind === 'gewitter') stormCell(ctx, x, y, r, k * 1.9); else if (c.kind === 'nebelbank') fogCell(ctx, x, y, r, k); else calmCell(ctx, x, y, r);
  }

  // ----- Inseln: Auswahl, Banner, Bündnis, Besatzung -----
  for (let k = isl.length - 1; k >= 0; k--) {
    const i = isl[k], on = sel === i.id, hov = st.hover === i.id;
    if (!on && !hov) continue;
    const x = mx(i.x), y = my(i.z), r = Math.max(13, i.r * S * 1.42);
    ctx.strokeStyle = PEN.ink; ctx.lineWidth = 3.6; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = PEN.gold; ctx.lineWidth = on ? 1.8 : 1.2; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    // vier Spitzen wie an einer Windrose, langsam drehend
    ctx.fillStyle = PEN.gold; const a0 = T * 0.25;
    for (let q = 0; q < 4; q++) { const a = a0 + (q * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a); ctx.beginPath(); ctx.moveTo(x + ca * (r + 7), y + sa * (r + 7)); ctx.lineTo(x + ca * r - sa * 3, y + sa * r + ca * 3); ctx.lineTo(x + ca * r + sa * 3, y + sa * r - ca * 3); ctx.closePath(); ctx.fill(); }
  }
  if (d.team) {
    ctx.strokeStyle = 'rgba(111,216,160,0.85)'; ctx.lineWidth = 1.6; ctx.setLineDash(D34);
    for (let k = 0; k < isl.length; k++) {
      const i = isl[k];
      if ((d.owner ? d.owner(i) : i.factionId) !== d.team || !d.known(i.id)) continue;
      const x = mx(i.x), y = my(i.z);
      if (!seen(x, y, 60)) continue;
      ctx.beginPath(); ctx.arc(x, y, Math.max(9, i.r * S * 1.25), 0, TAU); ctx.stroke();
    }
    ctx.setLineDash(DASH_NONE);
  }
  const occ = d.occupations;
  flagN = 0;
  // Banner der Herren: bei Städten, Festungen und Mega-Inseln immer, sonst ab der Namens-Schwelle; besetzte Inseln tragen die eigene Tributflagge
  for (let k = isl.length - 1; k >= 0; k--) {
    const i = isl[k];
    if (i.skerry || !d.known(i.id)) continue;
    const own = d.owner ? d.owner(i) : i.factionId ?? null;
    if (!own || !(labelRank(i) >= 3 || zoom >= LABEL_ZOOM)) continue;
    let mine = false;
    if (occ) for (let q = 0; q < occ.length; q++) if (occ[q].id === i.id) mine = true;
    if (mine) continue;
    const x = mx(i.x), y = my(i.z);
    if (!seen(x, y, 40)) continue;
    const bx = x + Math.max(6, i.r * S * 0.78), by = y - Math.max(3, i.r * S * 0.4), bk = zoom >= 2 ? 1.05 : 0.82;
    banner(ctx, bx, by, bk, FACTIONS[own].color, k);
    if (flagN * 3 + 2 < flags.length) { const o = flagN++ * 3; flags[o] = bx; flags[o + 1] = by; flags[o + 2] = bk; }
  }
  for (let k = 0; k < isl.length; k++) {
    const i = isl[k];
    if (!i.kaiser) continue;
    const kk = zoom >= LABEL_ZOOM ? 1.4 : 1.15, x = mx(i.x) + (Math.max(12, i.r * S * 1.2) + 13 * kk) * IK, y = my(i.z) + 6 * kk * IK;
    if (!seen(x, y, 40)) continue;
    mark(ctx, x, y, 'kaiser', kk, i.factionId ? FACTIONS[i.factionId].color : undefined);
  }
  for (let k = 0; k < isl.length; k++) {
    const i = isl[k];
    if (i.kind !== 'marinefort' && i.kind !== 'citadel') continue;
    // ganze Welt auf dem Handy: die Grenzfesten stehen im Ring um die Heimatstadt, dort bliebe sonst kein Platz für ihren Namen
    if (tiny && i.marine === 'border') continue;
    const f = i.factionId ? FACTIONS[i.factionId] : null, big = i.kind === 'citadel' || i.marine === 'hq', x = mx(i.x), y = my(i.z) - Math.max(15 * IK, i.r * S * 1.9), kk = big ? 1.1 : 0.9;
    if (!seen(x, y, 40)) continue;
    mark(ctx, x, y, big ? 'citadel' : 'fort', kk, i.marine === 'hq' ? '#F4F7FC' : f?.color);
  }
  for (let k = 0; k < isl.length; k++) {
    const i = isl[k];
    if (!d.known(i.id)) continue;
    const x = mx(i.x), y = my(i.z);
    if (!seen(x, y, 60)) continue;
    if (i.kind === 'boss') { const bx = x + Math.max(9, i.r * S * 0.9), by = y - Math.max(8, i.r * S * 0.9); mark(ctx, bx, by, 'boss', 0.85); }
    const mk = d.islandMarks.get(i.id);
    if (mk) { const qx = x - Math.max(13, i.r * S * 1.3), kk = 0.88 + 0.06 * Math.sin(T * 3); mark(ctx, qx, y, mk, kk); }
    if (L.events && d.blockaded?.(i.id)) { const r = Math.max(14, i.r * S * 1.9); ctx.strokeStyle = 'rgba(255,96,64,0.9)'; ctx.lineWidth = 2.2; ctx.setLineDash(D54); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.setLineDash(DASH_NONE); mark(ctx, x + r * 0.7, y + r * 0.7, 'blockade', 0.8, undefined, false); }
  }
  if (occ) for (let k = 0; k < occ.length; k++) {
    const o = occ[k], x = mx(o.x), y = my(o.z), r = Math.max(13, o.r * S * 1.5);
    ctx.lineWidth = 2.6; ctx.strokeStyle = o.endgame ? '#ff5a38' : PEN.gold;
    if (o.endgame) { ctx.globalAlpha = A * (0.62 + 0.38 * Math.sin(T * 6)); ctx.setLineDash(D54); }
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.globalAlpha = A;
    banner(ctx, x, y - r + 4, 1.35, '#e2b24a', k, true);
    placer.reserve(x - 4, y - r - 22, x + 20, y - r + 2);
    if (o.fleet) { ctx.setLineDash(D45); ctx.strokeStyle = 'rgba(255,96,64,0.75)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(mx(o.fleet.x), my(o.fleet.z)); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash(DASH_NONE); mark(ctx, mx(o.fleet.x), my(o.fleet.z), 'alarm', 1.15, undefined, false); }
  }

  // ----- Krieg & Frontlinien -----
  const war = d.wars, bts = d.battles;
  if (L.war && war) {
    const al = war.alliances;
    if (al) for (let k = 0; k < al.length; k++) {
      const a = al[k];
      ctx.strokeStyle = a.color; ctx.globalAlpha = A * 0.7; ctx.lineWidth = a.coalition ? 1.4 : 2; ctx.setLineDash(a.coalition ? D25 : D106);
      ctx.beginPath(); ctx.moveTo(mx(a.ax), my(a.az)); ctx.lineTo(mx(a.bx), my(a.bz)); ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.globalAlpha = A;
    }
    const cq = war.conquered;
    // eroberte Inseln: vier Eckwinkel in der Farbe des neuen Herrn, wie von einem Feldherrn auf die Karte gezeichnet
    if (cq) for (let k = 0; k < cq.length; k++) {
      const c = cq[k], x = mx(c.x), y = my(c.z), r = Math.max(9, c.r * S * 1.42), e = Math.max(4, r * 0.45);
      if (!seen(x, y, r)) continue;
      ctx.beginPath();
      for (let q = 0; q < 4; q++) { const sx = q & 1 ? 1 : -1, sy = q & 2 ? 1 : -1; ctx.moveTo(x + sx * (r - e), y + sy * r); ctx.lineTo(x + sx * r, y + sy * r); ctx.lineTo(x + sx * r, y + sy * (r - e)); }
      ctx.strokeStyle = PEN.ink; ctx.lineWidth = 4.4; ctx.stroke(); ctx.strokeStyle = c.color; ctx.lineWidth = 2.2; ctx.stroke();
    }
    for (let k = 0; k < war.armadas.length; k++) {
      const a = war.armadas[k];
      if (a.tx === undefined || a.tz === undefined) continue;
      ctx.strokeStyle = a.color; ctx.globalAlpha = A * 0.6; ctx.lineWidth = 1.5; ctx.setLineDash(D35); ctx.lineDashOffset = -T * 9;
      ctx.beginPath(); ctx.moveTo(mx(a.x), my(a.z)); ctx.lineTo(mx(a.tx), my(a.tz)); ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.lineDashOffset = 0; ctx.globalAlpha = A;
    }
    for (let k = 0; k < war.sieges.length; k++) {
      const s = war.sieges[k], x = mx(s.x), y = my(s.z), r = Math.max(12, s.r * S * 1.6);
      ctx.strokeStyle = PEN.ink; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = s.color; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.02, Math.min(1, s.progress))); ctx.stroke();
    }
    const bl = war.blockades;
    if (bl) for (let k = 0; k < bl.length; k++) {
      const b = bl[k], x = mx(b.x), y = my(b.z);
      ctx.strokeStyle = b.color; ctx.lineWidth = 2.2; ctx.setLineDash(D64); ctx.beginPath(); ctx.arc(x, y, Math.max(14, b.r * S * 2.1), 0, TAU); ctx.stroke(); ctx.setLineDash(DASH_NONE);
    }
    for (let k = 0; k < war.battles.length; k++) battleMark(ctx, mx(war.battles[k].x), my(war.battles[k].z), 0.95, k + 3);
    for (let k = 0; k < war.armadas.length; k++) {
      const a = war.armadas[k], x0 = mx(a.x), y0 = my(a.z);
      if (!seen(x0, y0, 20)) continue;
      if (a.kind === 'konvoi') { mark(ctx, x0, y0, 'supply', 0.8, a.color, false); continue; }
      const s = (7 + Math.min(4, a.ships * 0.4)) * (a.kind === 'patrouille' ? 0.72 : 1);
      aside(x0, y0, s + 1); leader(ctx, x0, y0, s);
      const x = AX, y = AY, fx = -Math.sin(a.heading), fy = -Math.cos(a.heading);
      ctx.beginPath(); ctx.moveTo(x + fx * s, y + fy * s); ctx.lineTo(x - fx * s * 0.7 - fy * s * 0.6, y - fy * s * 0.7 + fx * s * 0.6); ctx.lineTo(x - fx * s * 0.35, y - fy * s * 0.35); ctx.lineTo(x - fx * s * 0.7 + fy * s * 0.6, y - fy * s * 0.7 - fx * s * 0.6); ctx.closePath();
      ctx.strokeStyle = PEN.ink; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke(); ctx.fillStyle = a.color; ctx.fill();
      if (a.relief) { ctx.strokeStyle = a.color; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, s + 4, 0, TAU); ctx.stroke(); }
    }
  }

  // ----- Expeditionen, Konvois, Ereignisse, Schlachten, Überfälle -----
  const exps = d.expeditions;
  if (L.routes && exps) for (let k = 0; k < exps.length; k++) {
    const e = exps[k];
    if (e.pts.length < 4) continue;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    trace(ctx, e.pts); ctx.strokeStyle = 'rgba(16,11,7,0.6)'; ctx.lineWidth = 3.4; ctx.setLineDash(D64); ctx.stroke(); ctx.strokeStyle = e.color; ctx.lineWidth = 1.7; ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.lineCap = 'butt';
    alongInto(e.pts, e.k, AL);
    const x = mx(AL.x), y = my(AL.z) + Math.sin(T * 2 + k) * 0.8;
    mark(ctx, x, y - 3, 'convoy', 1.1, '#f4e6c2');
  }
  const cvs = d.convoys;
  if (L.events && cvs) for (let k = 0; k < cvs.length; k++) { const c = cvs[k], x = mx(c.x), y = my(c.z) + Math.sin(T * 1.8 + k) * 0.7; if (seen(x, y, 20)) mark(ctx, x, y, 'convoy', 0.9, c.threatened ? '#ff7a5a' : undefined, false); }
  const evs = d.seaEvents;
  if (L.events && evs) for (let k = 0; k < evs.length; k++) { const e = evs[k], x = mx(e.x), y = my(e.z); if (!seen(x, y, 24)) continue; const q = 13 * IK; aside(x, y, q); leader(ctx, x, y, q); poi(ctx, AX, AY, e.kind, 1.05 + 0.05 * Math.sin(T * 2.4 + k), e.color, dpr); }
  if (L.events && bts) for (let k = 0; k < bts.length; k++) battleMark(ctx, mx(bts[k].x), my(bts[k].z), 1.1, bts[k].id % 7);
  const rds = d.raids;
  if (L.raids && rds) for (let k = 0; k < rds.length; k++) {
    const r = rds[k], x0 = mx(r.x) - Math.max(9, r.r * S * 0.9), y0 = my(r.z) + Math.max(9, r.r * S * 0.9);
    if (!seen(x0, y0, 20) || (!r.big && zoom < LABEL_ZOOM)) continue;
    ctx.globalAlpha = A * (r.open ? 1 : 0.5);
    raidAside(r, x0, y0); leader(ctx, x0, y0, 11 * IK);
    const x = AX, y = AY;
    poi(ctx, x, y, 'raid', r.big ? 0.95 : 0.78, r.open ? undefined : '#8a7a62', dpr);
    skullPips(ctx, x, y + (r.big ? 2 : 1) + (r.big ? 13 : 12) * IK, r.skulls, r.open ? '#f1e6cb' : '#a99a80');
    ctx.globalAlpha = A;
    placer.reserve(x - 14, y - 11, x + 14, y + 6 + 13 * IK);
  }
  const wq = d.warQuests;
  if (wq) for (let k = 0; k < wq.length; k++) {
    const q = wq[k], x = mx(q.x), y = my(q.z);
    if (!seen(x, y, 30)) continue;
    mark(ctx, x, y - 14 * IK, 'warquest', q.tracked ? 1.15 : 0.95, q.color);
  }
  const m = d.markers;
  for (let k = 0; k < m.digs.length; k++) mark(ctx, mx(m.digs[k].x), my(m.digs[k].z), 'hunt', 0.9, undefined, false);
  for (let k = 0; k < m.enemies.length; k++) { const e = m.enemies[k]; mark(ctx, mx(e.x), my(e.z), e.legend ? 'boss' : e.ally ? 'npc' : 'enemy', e.legend ? 0.9 : 0.75, undefined, false); }
  if (m.target) {
    const x = mx(m.target.x), y = my(m.target.z), r = 12 + ((T * 9) % 9);
    ctx.globalAlpha = A * (1 - ((T * 9) % 9) / 9); ctx.strokeStyle = PEN.gold; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = A;
    mark(ctx, x, y, 'target', 1.05);
  }

  // ----- Beschriftung nach Rang: Spieler, Wegpunkt, Gruppe, Krieg, Ereignisse, Wahrzeichen, Bogenschriften, Orte, Handel -----
  placer.reserve(px - 14, py - 14, px + 14, py + 14);
  // die Namen der Mächte bleiben ganz frei: kein Text setzt sich darauf
  if (NW > 0) for (let k = 0; k + 3 < NB.length; k += 4) placer.reserve(NB[k], NB[k + 1], NB[k + 2], NB[k + 3]);
  const wp = m.waypoint;
  if (wp) {
    const x = mx(wp.x), y = my(wp.z);
    // Kurs vom Schiff zum Wegpunkt
    ctx.setLineDash(D35); ctx.lineDashOffset = -T * 10; ctx.strokeStyle = 'rgba(111,198,245,0.75)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash(DASH_NONE); ctx.lineDashOffset = 0;
    drawPoi(ctx, x + 2, y - 9, 'waypoint', 1.05, undefined, dpr);
    placer.reserve(x - 8, y - 22, x + 14, y + 4);
  }
  const pty = d.party;
  if (pty) for (let k = 0; k < pty.length; k++) {
    const q = pty[k], x = mx(q.x), y = my(q.z);
    if (!seen(x, y, 30)) continue;
    ctx.save(); ctx.translate(x, y); if (q.heading !== undefined) ctx.rotate(-q.heading); drawPoi(ctx, 0, 0, 'party', 1, undefined, dpr); ctx.restore();
    placer.reserve(x - 12, y - 12, x + 12, y + 12);
    label(ctx, F_EVENT, q.name, x, y + 25, PARTY_COLORS.turquoise);
  }
  const warOn = L.war && !!war, full = zoom >= WAR_LABEL_ZOOM;
  if (warOn && war) {
    if (full) {
      for (let k = 0; k < war.sieges.length; k++) { const s = war.sieges[k], r = Math.max(12, s.r * S * 1.6); label2(ctx, siegeLabel(s.name, s.progress), mx(s.x), my(s.z) + r + 16, my(s.z) - r - 8, PEN.war); }
      for (let k = 0; k < war.battles.length; k++) { const b = war.battles[k]; label2(ctx, b.name, mx(b.x), my(b.z) + 32, my(b.z) - 22, PEN.war); }
      if (bts && L.events) for (let k = 0; k < bts.length; k++) { const b = bts[k]; label2(ctx, battleLabel(b.a, b.b), mx(b.x), my(b.z) + 34, my(b.z) - 28, PEN.war); }
      for (let k = 0; k < war.armadas.length; k++) { const a = war.armadas[k]; label(ctx, F_BADGE, armadaLabel(a.name, a.ships), mx(a.x), my(a.z) + 20, a.color); }
    } else {
      // unter 1,25×: gebündelte Feldzeichen statt vieler Texte; die Zahl nennt, wie viele Kämpfe das Bündel enthält
      let n = 0;
      for (let k = 0; k < war.sieges.length && n < WAR_MAX; k++, n++) { warX[n] = mx(war.sieges[k].x); warY[n] = my(war.sieges[k].z); warKind[n] = 0; }
      for (let k = 0; k < war.battles.length && n < WAR_MAX; k++, n++) { warX[n] = mx(war.battles[k].x); warY[n] = my(war.battles[k].z); warKind[n] = 1; }
      if (bts && L.events) for (let k = 0; k < bts.length && n < WAR_MAX; k++, n++) { warX[n] = mx(bts[k].x); warY[n] = my(bts[k].z); warKind[n] = 2; }
      const nc = clusters.build(warX, warY, n, WAR_CLUSTER_PX);
      for (let c = 0; c < nc; c++) {
        const x0 = clusters.cx[c], y0 = clusters.cy[c], cnt = clusters.count[c];
        if (!seen(x0, y0, 20)) continue;
        aside(x0, y0, 13 * IK, 15 * IK, 13 * IK); leader(ctx, x0, y0, 12 * IK);
        const x = AX, y = AY;
        let siege = false;
        for (let i = 0; i < n; i++) if (clusters.of[i] === c && warKind[i] === 0) { siege = true; break; }
        if (siege) {
          // Belagerung: Feldlager-Scheibe mit Sturmfahne
          ctx.fillStyle = PEN.ink; ctx.beginPath(); ctx.arc(x, y, 12.5 * IK, 0, TAU); ctx.fill();
          ctx.strokeStyle = PEN.war; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.arc(x, y, 11 * IK, 0, TAU); ctx.stroke();
          banner(ctx, x - 4 * IK, y + 8 * IK, 0.92 * IK, '#d9503c', c);
        } else poi(ctx, x, y, 'battle', 1, undefined, dpr);
        let x1 = x + 13;
        if (cnt > 1) {
          const t = countText(cnt);
          ctx.font = F_BADGE; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = PEN.ink; ctx.strokeText(t, x + 11, y + 15); ctx.fillStyle = PEN.gold; ctx.fillText(t, x + 11, y + 15);
          x1 = x + 13 + widths.get(ctx, F_BADGE, t);
        }
        placer.reserve(x - 13, y - 13, x1, y + 17);
      }
      if (sel) for (let k = 0; k < war.sieges.length; k++) {
        const s = war.sieges[k];
        if (s.id !== sel) continue;
        const t = siegeLabel(s.name, s.progress), x = mx(s.x), y = my(s.z), r = Math.max(12, s.r * S * 1.6);
        ctx.font = F_EVENT;
        const hw = widths.get(ctx, F_EVENT, t) / 2;
        if (!label(ctx, F_EVENT, t, x, y + r + 30, PEN.war) && !label(ctx, F_EVENT, t, x, y - r - 22, PEN.war) && !label(ctx, F_EVENT, t, x + r + hw + 18, y + 4, PEN.war) && !label(ctx, F_EVENT, t, x - r - hw - 18, y + 4, PEN.war)) nearby(ctx, F_EVENT, t, x, y, r + 8, PEN.war, 72);
      }
    }
  }
  if (L.events && evs) for (let k = 0; k < evs.length; k++) { const x = mx(evs[k].x), y = my(evs[k].z), q = 13 * IK; if (!seen(x, y, 20)) continue; aside(x, y, q); placer.reserve(AX - q, AY - q, AX + q, AY + q); }
  // die Heimatstadt vor den Namen der Ereignisse: ihr Name steht dicht an ihrem Zeichen oder gar nicht
  let home: string | null = null;
  for (let k = 0; k < isl.length; k++) { const i = isl[k]; if (i.kind !== 'town' || !d.known(i.id)) continue; if (seen(mx(i.x), my(i.z), 40)) townLabel(ctx, i); home = i.id; break; }
  if (L.events) {
    if (evs) for (let k = 0; k < evs.length; k++) { const e = evs[k]; aside(mx(e.x), my(e.z), 13 * IK); label(ctx, F_EVENT, e.name, AX, AY + 13 + 13 * IK, e.kind === 'worldboss' ? '#ff9a8a' : e.kind === 'galeone' ? '#ffe07a' : e.kind === 'castaway' ? '#ffb0a0' : e.kind === 'smuggler' ? '#d6b4ff' : e.kind === 'hunt' || e.kind === 'wreck' ? '#f4d58a' : e.kind === 'ghost' ? '#a8f0d2' : e.kind === 'distress' ? '#ffb48a' : e.kind === 'hunters' ? '#b8ccf4' : '#f4eedc'); }
    if (bts && !warOn && full) for (let k = 0; k < bts.length; k++) { const b = bts[k]; label(ctx, F_EVENT, battleLabel(b.a, b.b), mx(b.x), my(b.z) + 34, PEN.war); }
  }
  if (L.routes && exps) for (let k = 0; k < exps.length; k++) { const e = exps[k]; if (e.pts.length < 4) continue; alongInto(e.pts, e.k, AL); label2(ctx, e.left > 0 ? leftText(e.left) : 'zurück', mx(AL.x), my(AL.z) + 21, my(AL.z) - 19, '#ffe6b0'); }
  if (wp) label2(ctx, 'Wegpunkt', mx(wp.x), my(wp.z) + 17, my(wp.z) - 26, '#9fdcff');
  if (m.target && d.targetName) label2(ctx, d.targetName, mx(m.target.x), my(m.target.z) + 26, my(m.target.z) - 18, PEN.gold);
  // die gemalten Bogenschriften (Ringe, Mächte, Meere) halten ihren Platz gegen kleinere Namen
  const ar = st.arcs;
  if (ar) for (let k = 0; k + 3 < ar.length; k += 4) placer.reserve(ar[k], ar[k + 1], ar[k + 2], ar[k + 3]);
  for (let k = 0; k < flagN; k++) { const o = k * 3, bk = flags[o + 2]; placer.reserve(flags[o] - 2, flags[o + 1] - 18 * bk, flags[o] + 12 * bk, flags[o + 1] - 6 * bk); }
  // auf dem Bild einer Großinsel steht kein Name
  for (let k = 0; k < isl.length; k++) { const i = isl[k], q = i.r * S; if (i.mega && q > 7) { const x = mx(i.x), y = my(i.z); placer.reserve(x - q * 0.8, y - q * 0.8, x + q * 0.8, y + q * 0.8); } }
  // Mega-Inseln vor allen anderen Namen: sie sind die Orientierungspunkte der Karte
  for (let k = 0; k < isl.length; k++) { const i = isl[k]; if (i.mega) megaLabel(ctx, i, d.known(i.id)); }
  if (occ) for (let k = 0; k < occ.length; k++) { const o = occ[k]; label(ctx, F_EVENT, o.text, mx(o.x), my(o.z) + Math.max(13, o.r * S * 1.5) + 16, o.endgame ? PEN.red : PEN.gold); }
  if (L.currents && cur && zoom >= LABEL_ZOOM) for (let c = 0; c < cur.length; c++) { const pts = cur[c].pts; if (pts.length >= 4) { const mid = Math.floor(pts.length / 4); label(ctx, F_SEA, cur[c].name, mx(pts[mid * 2]), my(pts[mid * 2 + 1]) - 9, PEN.sea); } }
  if (L.weather && cells && zoom >= LABEL_ZOOM) for (let k = 0; k < cells.length; k++) { const c = cells[k]; if (c.r * S > 14) label(ctx, F_SEA, c.label, mx(c.x), my(c.z) + c.r * S + 12, '#dfe3e0'); }
  for (let k = 0; k < isl.length; k++) {
    const i = isl[k];
    if (i.mega || i.id === home) continue;
    const x = mx(i.x), y = my(i.z);
    if (!seen(x, y, 80)) continue;
    const fort = i.kind === 'marinefort' || i.kind === 'citadel', rank = labelRank(i);
    if (!d.known(i.id)) {
      // Festungen tragen ihren Namen auch ungekartet; sonst bleibt der Umriss stumm
      if (fort && labelShown(rank, zoom)) label(ctx, F_BIG, i.name, x, y - Math.max(15, i.r * S * 1.9) - 14, PEN.name) || label(ctx, F_BIG, i.name, x, y + i.r * S * 1.3 + 17, PEN.name);
      continue;
    }
    if (sel !== i.id && st.hover !== i.id && !labelShown(rank, zoom)) continue;
    if (i.skerry && REEF_TAIL.test(i.name)) continue;
    const font = rank === 3 ? F_BIG : F_NAME;
    const up = y - i.r * S * 1.3 - 7 - (fort ? 26 : 0), down = y + i.r * S * 1.3 + 17;
    if (label(ctx, font, i.name, x, up, PEN.name) || label(ctx, font, i.name, x, down, PEN.name)) continue;
    // Städte und angewählte Inseln weichen weiter aus: ihr Name steht auch dann, wenn Schiff, Auftrag und Schlacht im Hafen liegen
    if (rank < 3 && sel !== i.id) continue;
    const rr = Math.max(12, i.r * S * 1.3), reach = i.marine === 'border' && sel !== i.id ? 6 : REACH; // Grenzfesten nur dicht am Zeichen: ihre Namen gleichen sich, weiter weg wüsste niemand, wem sie gehören
    if (!nearby(ctx, font, i.name, x, y, rr, PEN.name, reach)) nearby(ctx, F_NAME, i.name, x, y, rr, PEN.name, reach);
  }
  if (L.raids && rds && zoom >= 2) for (let k = 0; k < rds.length; k++) { const r = rds[k]; if (r.open && !r.big) label(ctx, F_BADGE, r.line, mx(r.x) - Math.max(9, r.r * S * 0.9), my(r.z) + Math.max(9, r.r * S * 0.9) + 31, '#ffb7a4'); }
  if (L.trade && zoom >= LABEL_ZOOM) for (let k = 0; k < isl.length; k++) {
    const i = isl[k];
    if (!isTravelPort(i.kind) || !d.known(i.id)) continue;
    const x = mx(i.x), y = my(i.z);
    if (seen(x, y, 80) && !tradeBadge(ctx, i, x, y + i.r * S * 1.3 + 13)) tradeBadge(ctx, i, x, y + i.r * S * 1.3 + 32);
  }

  // Eigenes Schiff: goldener Pfeil mit feinem Reif
  ctx.save(); ctx.translate(px, py);
  ctx.strokeStyle = PEN.ink; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.stroke();
  ctx.strokeStyle = PEN.gold; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.stroke();
  ctx.rotate(-p.heading); goldArrow(ctx, 0.95);
  ctx.restore();
  ctx.globalAlpha = 1;
}

/** Für Tests und Prüfskripte: die gesetzten Beschriftungsrechtecke des letzten Bildes */
export const lastLabels = (): { count: number; at: (i: number, out: number[]) => number[]; reserved: (i: number) => boolean } => ({ count: placer.n, reserved: (i) => placer.reserved(i), at: (i, out) => placer.at(i, out) });

// ---------- Zeiger: was liegt unter der Maus? ----------

/** Platz eines Raid-Zeichens samt Totenköpfen darunter */
function raidAside(r: { big: boolean }, x: number, y: number): void { const q = (r.big ? 12 : 10) * IK; aside(x, y, Math.max(q, 13), q, 6 + 13 * IK); }

export interface ChartHover { kind: PoiKind | 'zelle'; head: string; text: string; x: number; z: number }
/** Nächstes lebendiges Zeichen unter dem Zeiger (Bildschirmpunkte); null = keines */
export function chartHit(d: WorldMapData, v: MapView, w: number, h: number, sx: number, sy: number, L: MapLayers, zoom: number): ChartHover | null {
  let best: ChartHover | null = null, bd = 17;
  const X = (x: number) => w / 2 - (x - v.cx) * v.scale, Y = (z: number) => h / 2 - (z - v.cz) * v.scale;
  const at = (x: number, y: number, wx: number, wz: number, kind: ChartHover['kind'], head: string, text: string, moved = true) => { if (moved) { aside(x, y, 12 * IK); x = AX; y = AY; } const q = Math.hypot(x - sx, y - sy); if (q < bd) { bd = q; best = { kind, head, text, x: wx, z: wz }; } };
  const m = d.markers;
  if (L.raids) for (const r of d.raids ?? []) if (r.big || zoom >= LABEL_ZOOM) { raidAside(r, X(r.x) - Math.max(9, r.r * v.scale * 0.9), Y(r.z) + Math.max(9, r.r * v.scale * 0.9)); at(AX, AY, r.x, r.z, 'raid', r.name, [`${r.big ? 'Groß-Raid' : 'Überfall'} · ${r.skulls} von 5 Totenköpfen · Stufe ${r.level}`, r.line, r.loot.length ? `Beute: ${r.loot.join(', ')}` : ''].filter(Boolean).join('\n'), false); }
  if (L.events) {
    for (const e of d.seaEvents ?? []) at(X(e.x), Y(e.z), e.x, e.z, e.kind, e.name, '');
    for (const c of d.convoys ?? []) at(X(c.x), Y(c.z), c.x, c.z, 'convoy', c.name, c.threatened ? 'Wird angegriffen!' : 'Handelskonvoi auf Fahrt');
    for (const b of d.battles ?? []) at(X(b.x), Y(b.z), b.x, b.z, 'battle', battleLabel(b.a, b.b), `Noch im Gefecht: ${b.left[0]} gegen ${b.left[1]} Schiffe`);
  }
  if (L.routes) for (const e of d.expeditions ?? []) { if (e.pts.length < 4) continue; alongInto(e.pts, e.k, AL); at(X(AL.x), Y(AL.z), AL.x, AL.z, 'ship', e.ship, `${e.name}\n${e.left > 0 ? `${e.back ? 'Auf der Heimfahrt' : 'Auf der Ausfahrt'}, noch ${leftText(e.left)}` : 'Zurück im Hafen'}`); }
  for (const q of d.warQuests ?? []) at(X(q.x), Y(q.z) - 14, q.x, q.z, 'warquest', q.name, 'Kriegs-Einsatz deines Teams');
  if (L.war && d.wars) {
    for (const a of d.wars.armadas) at(X(a.x), Y(a.z), a.x, a.z, a.kind === 'konvoi' ? 'supply' : 'convoy', a.name, `${a.ships} ${a.ships === 1 ? 'Schiff' : 'Schiffe'}`);
    for (const b of d.wars.battles) at(X(b.x), Y(b.z), b.x, b.z, 'battle', b.name, 'Großschlacht im Krieg der Mächte');
  }
  for (const q of d.party ?? []) at(X(q.x), Y(q.z), q.x, q.z, 'party', q.name, q.sea ? 'Gruppenmitglied, auf See' : 'Gruppenmitglied, an Land');
  if (m.target) at(X(m.target.x), Y(m.target.z), m.target.x, m.target.z, 'target', d.targetName ?? 'Auftragsziel', '');
  if (m.waypoint) at(X(m.waypoint.x), Y(m.waypoint.z) - 9, m.waypoint.x, m.waypoint.z, 'waypoint', 'Eigener Wegpunkt', 'Anklicken: entfernen', false);
  if (best) return best;
  if (L.weather) for (const c of d.cells ?? []) if (Math.hypot(X(c.x) - sx, Y(c.z) - sy) < Math.max(8, c.r * v.scale)) return { kind: 'zelle', head: c.label, text: c.kind === 'gewitter' ? 'Hohe Wellen, Blitze, schlechte Sicht' : c.kind === 'nebelbank' ? 'Kaum Sicht: langsam fahren' : 'Kein Wind: die Segel hängen', x: c.x, z: c.z };
  return null;
}
