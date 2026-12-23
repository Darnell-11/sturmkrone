// Ankerglück 4.9.6e: Küste, Laufhöhe und Flachwasser der Großinsel aus den gebackenen Tabellen (rein, ohne three.js).
//
// Vor dem Hauptmenü gibt es nur die Paket-Daten (`data/ankerBaked.ts`): Küsten-Tabelle, grobes Höhenraster (6 m) und Landmaske (4 m) – das reicht
// für Schiffe, Brandung, Karte und die Silhouette im Titelbild. Nach dem Menü kommt `terrain.bin` (1-m-Raster samt Masken) dazu
// (`setAnkerFine`); ab dann sind Gelände-Netz und Laufhöhe Zelle für Zelle dieselbe Rechnung (gleiche Dreiecks-Teilung), Treppen sind echte Stufen.
import { ANKER_BAKED } from '../../data/ankerBaked';
import { ANKER_LANES } from '../../data/ankerIsland';
import type { CoastLut } from '../islandGround';

function bytes(b64: string): Uint8Array {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------- Küste ----------

let lutR: Float32Array | null = null;
/** Küstenradius (m) je Richtung, `ANKER_BAKED.lutN` Stufen ab −π */
export function ankerCoastRadii(): Float32Array {
  if (lutR) return lutR;
  const b = bytes(ANKER_BAKED.lut), u = new Uint16Array(b.buffer, 0, ANKER_BAKED.lutN);
  lutR = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) lutR[i] = u[i] / 100;
  return lutR;
}

const coasts = new Map<number, CoastLut>();
/** Küste der Insel als Tabelle für `coastK` (Faktor = Radius ÷ Inselradius `r`) */
export function ankerCoast(r: number): CoastLut {
  let c = coasts.get(r);
  if (!c) {
    const R = ankerCoastRadii(), L = new Float32Array(R.length);
    for (let i = 0; i < R.length; i++) L[i] = R[i] / r;
    c = [] as CoastLut;
    c.lut = L;
    coasts.set(r, c);
  }
  return c;
}

// ---------- Flachwasser: Abstand zur Küste samt Riff und Felsnadeln ----------

let shoreCells: Float32Array | null = null;
let maskBits: Uint8Array | null = null;
function maskAt(i: number, j: number): boolean {
  const m = ANKER_BAKED.mask;
  if (i < 0 || j < 0 || i >= m.nx || j >= m.nz) return false;
  const k = j * m.nx + i;
  return (maskBits![k >> 3] & (1 << (k & 7))) !== 0;
}
function shoreInit() {
  const m = ANKER_BAKED.mask;
  maskBits = bytes(m.data);
  const out: number[] = [];
  for (let j = 0; j < m.nz; j++) for (let i = 0; i < m.nx; i++) {
    if (!maskAt(i, j)) continue;
    if (maskAt(i - 1, j) && maskAt(i + 1, j) && maskAt(i, j - 1) && maskAt(i, j + 1)) continue;
    out.push(m.x0 + (i + 0.5) * m.cell, m.z0 + (j + 0.5) * m.cell);
  }
  shoreCells = new Float32Array(out);
}

/**
 * Küstenabstand fürs Meer (Inselkoordinaten, m; 0 an Land). West-Lagune und Riff zählen flacher (Türkis reicht weiter hinaus), das Hafenbecken
 * fällt an der Kaimauer gleich ab (tiefes Hafenblau, keine Brandung am Kai).
 */
export function ankerShore(lx: number, lz: number): number {
  if (!shoreCells) shoreInit();
  const m = ANKER_BAKED.mask, C = shoreCells!;
  if (maskAt(Math.floor((lx - m.x0) / m.cell), Math.floor((lz - m.z0) / m.cell))) return 0;
  let best = 1e9;
  for (let k = 0; k < C.length; k += 2) { const dx = lx - C[k], dz = lz - C[k + 1], d = dx * dx + dz * dz; if (d < best) best = d; }
  const d = Math.max(0, Math.sqrt(best) - m.cell * 0.5);
  // Lagune und Riff im Westen: flacher; Hafenbecken zwischen Westmole und Kap: tiefer
  const lag = sstep(-70, -110, lx) * sstep(-10, -40, lz) * sstep(-250, -215, lz);
  const hav = sstep(-62, -44, lx) * sstep(96, 76, lx) * sstep(-84, -100, lz) * sstep(-215, -185, lz);
  return d * (1 - 0.48 * lag) * (1 + 0.6 * hav) + 20 * hav * sstep(0, 5, d);
}

// ---------- Höhen ----------

let coarse: Float32Array | null = null;
function coarseAt(lx: number, lz: number): number {
  const c = ANKER_BAKED.coarse;
  if (!coarse) { const b = bytes(c.data); coarse = new Float32Array(b.length); for (let i = 0; i < b.length; i++) coarse[i] = c.min + (b[i] / 255) * c.span; }
  const fx = (lx - c.x0) / c.cell, fz = (lz - c.z0) / c.cell;
  if (fx < 0 || fz < 0 || fx > c.nx - 1 || fz > c.nz - 1) return -Infinity;
  const i = Math.min(c.nx - 2, Math.floor(fx)), j = Math.min(c.nz - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, k = j * c.nx + i;
  return (coarse[k] * (1 - tx) + coarse[k + 1] * tx) * (1 - tz) + (coarse[k + c.nx] * (1 - tx) + coarse[k + c.nx + 1] * tx) * tz;
}

/** Feines Feld aus `terrain.bin` */
export interface AnkerFine {
  nx: number; nz: number; x0: number; z0: number;
  /** Höhe in cm */
  h: Int16Array;
  /** Pflaster: Abstand zur Kante × 10 (innen positiv) */
  cob: Int8Array;
  /** Bewuchs 0 … 255 */
  veg: Uint8Array;
  /** festgetretene Erde 0 … 255 */
  dirt: Uint8Array;
  /** Abstand zur Küste × 4 (Land positiv) */
  sd: Int8Array;
  /**
   * 4.9.6e-Fix: Zellen (Index der Ecke links unten) quer über einer Stützmauer-Linie – das Geländenetz lässt sie aus, Fundamentstreifen und
   * Decksteine der Mauer decken sie (ein 1-m-Feld kann keine senkrechte Stufe tragen: das schräge Dreieck lag sonst vor der Mauer)
   */
  skip: Uint8Array;
}

let fine: AnkerFine | null = null;
export function ankerFine(): AnkerFine | null { return fine; }

/** `terrain.bin` lesen (Kopf 8 × int32, Höhen int16, vier Masken); ab jetzt gilt das feine Feld */
export function setAnkerFine(buf: ArrayBuffer): AnkerFine {
  const head = new Int32Array(buf, 0, 8);
  if (head[0] !== 0x314b4e41) throw new Error('terrain.bin: unbekanntes Format');
  const nx = head[1], nz = head[2], n = nx * nz;
  let o = 32;
  const h = new Int16Array(buf, o, n); o += n * 2;
  const cob = new Int8Array(buf, o, n); o += n;
  const veg = new Uint8Array(buf, o, n); o += n;
  const dirt = new Uint8Array(buf, o, n); o += n;
  const sd = new Int8Array(buf, o, n);
  fine = { nx, nz, x0: head[3], z0: head[4], h, cob, veg, dirt, sd, skip: new Uint8Array(n) };
  settled = false;
  return fine;
}

/** Pflaster liegt als eigene Schicht über dem Grund (Meter) */
export const COB_LIFT = 0.04;
/** Tiefer als das ist offene See (wie die Strandböschung der übrigen Inseln) */
const SEA_FLOOR = -2;

/** Treppenläufe: Anfang, Ende, halbe Breite, Stufenzahl (Steigung ≈ 17 cm) */
export interface StairRun { ax: number; az: number; ay: number; bx: number; bz: number; by: number; hw: number; n: number; len: number; id: string }
export const ANKER_STAIRS: StairRun[] = [];
for (const L of ANKER_LANES) {
  if (!L.stairs) continue;
  for (let i = 1; i < L.pts.length; i++) {
    const [ax, az, ay] = L.pts[i - 1], [bx, bz, by] = L.pts[i];
    ANKER_STAIRS.push({ ax, az, ay, bx, bz, by, hw: L.hw, n: Math.max(1, Math.round(Math.abs(by - ay) / 0.17)), len: Math.hypot(bx - ax, bz - az), id: L.id });
  }
}

/** Höhe der Stufe, auf der (lx, lz) liegt; NaN abseits der Treppen */
export function stairHeight(lx: number, lz: number): number {
  for (let k = 0; k < ANKER_STAIRS.length; k++) {
    const s = ANKER_STAIRS[k];
    const ex = s.bx - s.ax, ez = s.bz - s.az, px = lx - s.ax, pz = lz - s.az;
    const t = (px * ex + pz * ez) / (s.len * s.len);
    if (t < 0 || t >= 1) continue;
    // Netz der Stufen ist 5 cm breiter als der Lauf (Wangen): dort gilt die Stufe ebenfalls
    if (Math.abs(px * -ez + pz * ex) / s.len > s.hw + 0.06) continue;
    return s.ay + ((s.by - s.ay) * (Math.floor(t * s.n) + 1)) / s.n;
  }
  return NaN;
}

/** Geländehöhe des feinen Felds (Dreiecke wie im Netz: Diagonale von (i+1, j) nach (i, j+1)), ohne Treppen und Pflaster */
export function fineGround(f: AnkerFine, lx: number, lz: number): number {
  const fx = lx - f.x0, fz = lz - f.z0;
  if (fx < 0 || fz < 0 || fx >= f.nx - 1 || fz >= f.nz - 1) return -Infinity;
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * f.nx + i, h = f.h;
  const y = tx + tz <= 1
    ? h[k] + (h[k + 1] - h[k]) * tx + (h[k + f.nx] - h[k]) * tz
    : h[k + f.nx + 1] + (h[k + f.nx] - h[k + f.nx + 1]) * (1 - tx) + (h[k + 1] - h[k + f.nx + 1]) * (1 - tz);
  return y * 0.01;
}

/** Maske (bilinear) an einer Stelle */
export function fineMask(f: AnkerFine, m: ArrayLike<number>, lx: number, lz: number): number {
  const fx = clamp(lx - f.x0, 0, f.nx - 1.001), fz = clamp(lz - f.z0, 0, f.nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * f.nx + i;
  return (m[k] * (1 - tx) + m[k + 1] * tx) * (1 - tz) + (m[k + f.nx] * (1 - tx) + m[k + f.nx + 1] * tx) * tz;
}

/** Zusätzliche ebene Böden (Innenräume, Podeste): Vieleck in Inselkoordinaten auf fester Höhe; gewinnen über das Feld */
export interface AnkerFloor {
  poly: readonly (readonly [number, number])[]; y: number; x0: number; x1: number; z0: number; z1: number;
  /** 4.9.6e-Fix: senkt das Gelände ringsum (Standard); Fundamentstreifen und Decksteine der Stützmauern nicht (sie decken das Feld selbst) */
  sink: boolean;
  /** Teil einer Stützmauer (Fundamentstreifen, Decksteine): die Prüfung zählt ihre Außenkanten wie Gelände */
  wall: boolean;
  /** 4.9.8a-Polish: geneigter Boden – Höhe = y + gx · x + gz · z (Mauerbänder folgen dem Hang ohne Stufen); 0 = eben */
  gx: number; gz: number;
  /**
   * 4.9.8a-Rescue: Reichweite (m), in der das Absenken das Gelände außerhalb des Vielecks mitnimmt (Standard `SINK_REACH`). Die Steintreppe der
   * Schmiede nutzt 0,35 m (nur unter den Wangen): mit voller Reichweite senkte jede tiefere Stufe das Gelände neben der Treppe um weitere
   * 0,18 m (Kaskade von Stufe zu Stufe), die Hangmauer daneben verlor ihre Stufe und endete 39 cm vor der Wange
   */
  reach?: number;
}
/** Höhe eines Bodens an einer Stelle (eben oder geneigt) */
export function floorY(F: AnkerFloor, lx: number, lz: number): number { return F.y + F.gx * lx + F.gz * lz; }
const floors: AnkerFloor[] = [];
/** 4.9.6e-Fix: Raster der Böden (8 m) – mit den Stützmauern sind es über tausend, jede Laufhöhe prüfte sonst alle */
const FLOOR_CELL = 8;
const floorGrid = new Map<number, AnkerFloor[]>();
let floorGridN = -1;
const fkey = (i: number, j: number) => (i + 512) * 1024 + (j + 512);
function floorsNear(lx: number, lz: number): AnkerFloor[] | undefined {
  if (floorGridN !== floors.length) {
    floorGrid.clear();
    for (const F of floors) {
      for (let j = Math.floor(F.z0 / FLOOR_CELL); j <= Math.floor(F.z1 / FLOOR_CELL); j++) for (let i = Math.floor(F.x0 / FLOOR_CELL); i <= Math.floor(F.x1 / FLOOR_CELL); i++) {
        const k = fkey(i, j);
        let a = floorGrid.get(k);
        if (!a) floorGrid.set(k, (a = []));
        a.push(F);
      }
    }
    floorGridN = floors.length;
  }
  return floorGrid.get(fkey(Math.floor(lx / FLOOR_CELL), Math.floor(lz / FLOOR_CELL)));
}
export function addAnkerFloor(poly: readonly (readonly [number, number])[], y: number, opt?: { sink?: boolean; wall?: boolean; gx?: number; gz?: number; reach?: number }) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const F: AnkerFloor = { poly, y, x0, x1, z0, z1, sink: opt?.sink ?? true, wall: opt?.wall ?? false, gx: opt?.gx ?? 0, gz: opt?.gz ?? 0 };
  if (opt?.reach !== undefined) F.reach = opt.reach;
  floors.push(F);
  return F;
}
/** 4.9.8a-Rescue: Böden wieder austragen (schwebende Fundamentstreifen, `dropFloatingAprons`) */
export function dropAnkerFloors(drop: ReadonlySet<AnkerFloor>): void {
  if (!drop.size) return;
  let w = 0;
  for (let r = 0; r < floors.length; r++) if (!drop.has(floors[r])) floors[w++] = floors[r];
  floors.length = w;
  floorGridN = -1;
}
/** 4.9.8a-Rescue: höchster begehbare Boden (kein Mauerband) an einer Stelle, der tiefer als `below` liegt; NaN = keiner */
export function ankerFloorBelow(lx: number, lz: number, below: number): number {
  const near = floorsNear(lx, lz);
  let by = NaN;
  if (!near) return by;
  for (let k = 0; k < near.length; k++) {
    const F = near[k];
    if (F.wall || !(lx >= F.x0 && lx <= F.x1 && lz >= F.z0 && lz <= F.z1)) continue;
    const y = floorY(F, lx, lz);
    if (y < below && !(y <= by) && inPoly(F.poly, lx, lz)) by = y;
  }
  return by;
}
/** 4.9.6e-Fix: Böden, unter denen das Gelände abgesenkt wird (ohne Mauerstreifen) – für die Grubenmauern */
export function ankerSinkFloors(): readonly AnkerFloor[] { return floors.filter((F) => F.sink && !F.wall); }
export function clearAnkerFloors() { floors.length = 0; floorGridN = -1; settled = false; }
/**
 * 4.9.6e-Fix: ab hier (nach dem letzten Absenken, vor Bewuchs und Geländenetz) folgt die Laufhöhe auf Böden und Treppen auch dem sichtbaren
 * Gelände, wo es höher liegt – am Rand eines Bodens ohne Stützmauer (Gassen-Durchgang, Podest am Hang) steigt das 1-m-Feld schräg über den
 * Belag, die Figur sank dort bis 0,45 m ein. Vorher bleibt es aus: während des Baus liegt das Gelände unter den Böden noch nicht abgesenkt
 */
let settled = false;
export function settleAnkerGround() { settled = true; }
/** Boden an einer Stelle (höchster), null = Gelände oder Treppe */
export function ankerFloorAt(lx: number, lz: number): AnkerFloor | null {
  const near = floorsNear(lx, lz);
  if (!near) return null;
  let best: AnkerFloor | null = null, by = -Infinity;
  for (let k = 0; k < near.length; k++) {
    const F = near[k];
    if (!(lx >= F.x0 && lx <= F.x1 && lz >= F.z0 && lz <= F.z1)) continue;
    const y = floorY(F, lx, lz);
    if ((!best || y > by) && inPoly(F.poly, lx, lz)) { best = F; by = y; }
  }
  return best;
}
/** Eine Zelle des Felds für das Geländenetz auslassen (Stützmauer-Linie) */
export function skipAnkerCell(i: number, j: number) { const f = fine; if (f && i >= 0 && j >= 0 && i < f.nx - 1 && j < f.nz - 1) f.skip[j * f.nx + i] = 1; }

function inPoly(P: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const zi = P[i][1], zj = P[j][1];
    if (zi > z !== zj > z && x < ((P[j][0] - P[i][0]) * (z - zi)) / (zj - zi) + P[i][0]) c = !c;
  }
  return c;
}

/** Abstand eines Punkts zu einem Vieleck (0 = innen) */
function polyDist(P: readonly (readonly [number, number])[], x: number, z: number): number {
  if (inPoly(P, x, z)) return 0;
  let d = Infinity;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ax = P[j][0], az = P[j][1], ex = P[i][0] - ax, ez = P[i][1] - az, l2 = ex * ex + ez * ez;
    const t = l2 > 1e-9 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return d;
}

/** So weit um Böden und Treppen wird abgesenkt: jeder Eckpunkt eines Gelände-Dreiecks, das die Fläche berührt (Raster 1 m, Diagonale √2) */
const SINK_REACH = 1.42;
/** Gelände liegt mindestens so tief unter einem Boden (Pflaster-Schicht `COB_LIFT` eingerechnet) */
const SINK_DEPTH = 0.1;
/**
 * 4.9.6e-Fix: außerhalb eines Bodens oder einer Treppe wird höchstens so viel abgesenkt (m). Vorher kappte das Absenken jeden Eckpunkt bis
 * 1,42 m um die Fläche auf Bodenhöhe – am Hang entstanden Gruben bis 3,9 m Tiefe mit senkrechten Pflasterwänden (die „Mulden“ neben der
 * Domtreppe und an den Türpodesten). Größere Stufen nehmen jetzt Stützmauern auf (`floorWallSteps`), deren Decksteine die Zellen decken.
 */
const SINK_SOFT = 0.4;
/** 4.9.8a-Rescue: Tiefe der Außenkanten von Fundamentstreifen und Decksteinen der Stützmauern (m; vorher 1,1) */
export const BAND_SKIRT = 1.25;
/** 4.9.8a-Rescue: so tief darf das Gelände unter Mauer-Decksteinen neben einer Treppe sinken (5 cm über der Unterkante ihrer Außenkante) */
const WALL_SKIRT = BAND_SKIRT - 0.05;

/**
 * Gelände unter Böden (Arkaden, Patios, Innenräume, Podeste) und Treppen absenken – nach dem Bau der Stadt, VOR dem Geländenetz. Ein Höhenfeld
 * kennt keine Bauten: auf dem Hang ragte das Pflaster sonst durch die Platten einer Arkade oder über die oberen Stufen einer Treppe, und die Figur
 * lief „im“ Boden. Geändert wird das Feld selbst – Laufhöhe und Netz bleiben eins. Mehrfach aufrufbar (senkt nur, was noch zu hoch liegt).
 */
export function sinkAnkerGround(covered: (lx: number, lz: number) => boolean = () => false): number {
  const f = fine;
  if (!f) return 0;
  let n = 0;
  const cap = (i: number, j: number, y: number) => { const k = j * f.nx + i, c = Math.floor(y * 100); if (f.h[k] > c) { f.h[k] = c; n++; } };
  // außen nur kleine Anpassungen – oder wo ein Bau den Punkt ohnehin verdeckt
  const capOut = (i: number, j: number, y: number) => { const k = j * f.nx + i; if (f.h[k] * 0.01 - y <= SINK_SOFT || covered(f.x0 + i, f.z0 + j)) cap(i, j, y); };
  const R = SINK_REACH;
  for (const F of floors) {
    if (!F.sink) continue;
    const r = F.reach ?? R;
    const i0 = Math.max(0, Math.ceil(F.x0 - r - f.x0)), i1 = Math.min(f.nx - 1, Math.floor(F.x1 + r - f.x0));
    const j0 = Math.max(0, Math.ceil(F.z0 - r - f.z0)), j1 = Math.min(f.nz - 1, Math.floor(F.z1 + r - f.z0));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // nur wo das Gelände (samt Pflaster-Schicht) den Boden wirklich überragt – Terrassenränder und ebene Höfe bleiben unberührt
      if (f.h[j * f.nx + i] * 0.01 + COB_LIFT <= F.y + 0.005) continue;
      const d = polyDist(F.poly, f.x0 + i, f.z0 + j);
      if (d <= 0) cap(i, j, F.y - SINK_DEPTH); else if (d <= r) capOut(i, j, F.y - SINK_DEPTH);
    }
  }
  for (const s of ANKER_STAIRS) {
    const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, w = s.hw + R;
    const i0 = Math.max(0, Math.ceil(Math.min(s.ax, s.bx) - w - f.x0)), i1 = Math.min(f.nx - 1, Math.floor(Math.max(s.ax, s.bx) + w - f.x0));
    const j0 = Math.max(0, Math.ceil(Math.min(s.az, s.bz) - w - f.z0)), j1 = Math.min(f.nz - 1, Math.floor(Math.max(s.az, s.bz) + w - f.z0));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = f.x0 + i - s.ax, pz = f.z0 + j - s.az, l = px * ux + pz * uz, o = Math.abs(pz * ux - px * uz);
      if (l < -R || l > s.len + R || o > w) continue;
      // unter den Stufen knapp unter der Rampe, daneben und an den Enden höchstens auf Rampenhöhe (die Tritte liegen nie darunter)
      const inside = l > 0 && l < s.len && o <= s.hw + 0.05;
      const yr = s.ay + (s.by - s.ay) * clamp(l / s.len, 0, 1);
      if (inside) { cap(i, j, yr - SINK_DEPTH); continue; }
      // 4.9.8a-Rescue: der erste Punkt neben der Wange liegt unter den Decksteinen einer Mauer, die an der Treppe endet (Terrassenmauer quer
      // zum Lauf): die Decksteine decken ihn, die Stirn der Mauer schließt zur Treppe – sein Dreieck kippte sonst bis 0,8 m über die Stufenkante
      // (Pflaster-Buckel an der Gassentreppe beim grünen Haus). Höchstens `WALL_SKIRT` unter die Decksteine: so tief reicht ihre Außenkante.
      if (l > 0 && l < s.len && o <= s.hw + 1.05) {
        const W = ankerFloorAt(f.x0 + i, f.z0 + j);
        if (W && W.wall && floorY(W, f.x0 + i, f.z0 + j) - yr > SINK_SOFT) { cap(i, j, Math.max(yr, floorY(W, f.x0 + i, f.z0 + j) - WALL_SKIRT)); continue; }
      }
      capOut(i, j, yr);
    }
  }
  return n;
}

/**
 * 4.9.8a-Wall-Fix: schmale Geländegrate in der gepflasterten Stadt. Das gebackene Feld trägt an einigen Bauplätzen einen 1 – 2 m breiten Grat
 * (Taverne: 3,4 m zwischen Hausboden 3,0 m und Platz 1,9 m). Schräg zum Raster riss `fieldStepSteps` daraus eine Säge kurzer Hangmauern
 * mit Lücken, und in den Lücken standen steile Pflaster-Pyramiden. Ein Punkt, dessen beide Gegenüber (Abstand 1 oder 2 m, gerade oder
 * diagonal) um mehr als `rise` tiefer liegen, ist Grat: er sinkt auf die tiefere Seite – liegt eine Seite im Bauplatz, auf die andere
 * (der Hausboden deckt die Stufe selbst). Nur senken, nie heben; Treppen und Türtreppen (`keep`) bleiben unberührt.
 */
/** Treppen-Umfeld für `flattenAnkerRidges`: Gassentreppen samt `KEEP_STAIR` Rand (dort stehen ihre Wangen- und Hangmauern), Haus- und Hallentreppen (`feet`) samt `KEEP_FOOT` */
const KEEP_STAIR = 3.5, KEEP_FOOT = 2;
export function stairKeep(feet: readonly { poly: readonly (readonly [number, number])[] }[]): (x: number, z: number) => boolean {
  const F = feet.map((s) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, z] of s.poly) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); } return { poly: s.poly, a: a - KEEP_FOOT, b: b + KEEP_FOOT, c: c - KEEP_FOOT, d: d + KEEP_FOOT }; });
  return (x, z) => {
    for (const s of ANKER_STAIRS) {
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, px = x - s.ax, pz = z - s.az, l = px * ux + pz * uz;
      if (l > -KEEP_STAIR && l < s.len + KEEP_STAIR && Math.abs(pz * ux - px * uz) < s.hw + KEEP_STAIR) return true;
    }
    for (const q of F) if (x >= q.a && x <= q.b && z >= q.c && z <= q.d && polyDist(q.poly, x, z) <= KEEP_FOOT) return true;
    return false;
  };
}
export const RIDGE = { rise: 0.3, reach: 2, floor: 1.0, maxDrop: 1.6, passes: 2 } as const;
export function flattenAnkerRidges(inTown: (x: number, z: number) => boolean, inLot: (x: number, z: number) => boolean, keep: (x: number, z: number) => boolean, log?: number[]): number {
  const it = flattenAnkerRidgeSteps(inTown, inLot, keep, log);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
/** 6.0: dieselbe Rechnung zeilenweise (die Stadt entsteht auch hinter dem Startbildschirm, dort darf kein Bild auf sie warten) */
export function* flattenAnkerRidgeSteps(inTown: (x: number, z: number) => boolean, inLot: (x: number, z: number) => boolean, keep: (x: number, z: number) => boolean, log?: number[]): Generator<void, number> {
  const f = fine;
  if (!f) return 0;
  const { nx, nz, x0, z0, h, cob } = f, lim = RIDGE.rise * 100;
  // Nachbarn je Lauf aus dem Stand VOR dem Lauf (kein Abrutschen innerhalb eines Laufs). Zwei Läufe: erst sinkt ein Grat vor einem Haus,
  // im zweiten der Bauplatz-Rand dahinter auf die nun ebene Gasse. `maxDrop` gilt gegen den Ausgangsstand.
  const orig = h.slice();
  const dirs = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const nearLot = (x: number, z: number) => { for (let d = -2; d <= 2; d++) if (inLot(x + d, z) || inLot(x, z + d)) return true; return false; };
  let n = 0;
  for (let pass = 0; pass < RIDGE.passes; pass++) {
    const h0 = pass ? h.slice() : orig;
    for (let j = RIDGE.reach; j < nz - RIDGE.reach; j++, yield) for (let i = RIDGE.reach; i < nx - RIDGE.reach; i++) {
      const k = j * nx + i, x = x0 + i, z = z0 + j, y0 = h0[k];
      // 6.0: billige Vorprüfung, gleiches Ergebnis – liegt ringsum nichts tiefer, ist der Punkt weder Grat noch Sockelrand
      let low = false;
      for (let q = 0; q < nb.length && !low; q++) { const s = nb[q][1] * nx + nb[q][0]; low = y0 - h0[k + s] > LOT_EDGE_CM || y0 - h0[k + 2 * s] > lim; }
      if (!low || !inTown(x, z) || keep(x, z)) continue;
      const lot = inLot(x, z);
      let best = Infinity;
      if (lot) {
        // Randpunkt unter einem Haussockel: liegt ein Nachbar außerhalb des Bauplatzes mehr als `LOT_EDGE_CM` tiefer, kippte die Zelle
        // als Pflaster-Pyramide aus der Sockelwand (Taverne: 1,4 m; kleine Zelte bis 0,4 m am Sockelfuß). Der Punkt sinkt auf den höchsten
        // tieferen Nachbarn draußen – der Bruchsteinsockel reicht 1,8 m unter das tiefste Gelände ringsum (Hallen 2,4 m) und deckt die Stufe.
        let steep = false, y = -Infinity;
        for (const [di, dj] of nb) {
          if (inLot(x + di, z + dj)) continue;
          const q = h0[k + dj * nx + di];
          if (y0 - q > LOT_EDGE_CM) steep = true;
          if (q < y0) y = Math.max(y, q);
        }
        if (steep) best = y;
      } else if (cob[k] > 0 || nearLot(x, z)) {
        for (const [di, dj] of dirs) for (let d = 1; d <= RIDGE.reach; d++) {
          const a = k - (dj * nx + di) * d, b = k + (dj * nx + di) * d;
          if (!(y0 - h0[a] > lim && y0 - h0[b] > lim)) continue;
          const la = inLot(x - di * d, z - dj * d), lb = inLot(x + di * d, z + dj * d);
          // liegt eine Seite im Bauplatz, zählt nur die Gassenseite (der Bauplatz-Rand sinkt auf sie)
          const y = la && !lb ? h0[b] : lb && !la ? h0[a] : Math.max(h0[a], h0[b]);
          if (y < best) best = y;
        }
      }
      // nie ans Wasser (Küstengrate bleiben) und nie tiefer als `maxDrop` unter den Ausgangsstand (echte Stufen behalten ihre Mauer)
      if (best >= RIDGE.floor * 100 && best < h[k] && orig[k] - best <= RIDGE.maxDrop * 100) { log?.push(x, z, orig[k], best); h[k] = best; n++; }
    }
  }
  return n;
}
/**
 * 4.9.8a-Wall-Fix: Rand eines Patios zum Haus. Die Platte liegt auf der Höhe ihrer Mitte; zur Hauswand stieg das Gelände unter dem Bauplatz
 * (Hof o6: 1,2 m) und kippte die Zellen zwischen Platte und Sockel als Pflasterblock über die Platte. Feldpunkte im Bauplatz bis `PATIO_RIM.lot`
 * vor der Platte sinken auf die Plattenhöhe – der Bruchsteinsockel reicht 1,8 m unter das tiefste Gelände ringsum und deckt sie. Steht auf dem
 * Bauplatz ein Modell-Haus (`open`: sein Sockelkasten füllt den Platz nicht), lag der freie Rest als Pflasterblock zwischen Hof und Fassade
 * (Welt x 39 / z 150,6, Haus o6_6): dort bis `PATIO_RIM.open`. Treppen-Umfeld (`keep`) bleibt unberührt.
 */
export const PATIO_RIM = { lot: 1.5, open: 7 } as const;
export function sinkPatioRim(poly: readonly (readonly [number, number])[], y: number, inLot: (x: number, z: number) => boolean,
  open: (x: number, z: number) => boolean = () => false, keep: (x: number, z: number) => boolean = () => false): number {
  const f = fine;
  if (!f) return 0;
  const reach = PATIO_RIM.open;
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (const [x, z] of poly) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); }
  const i0 = Math.max(0, Math.ceil(a - reach - f.x0)), i1 = Math.min(f.nx - 1, Math.floor(b + reach - f.x0));
  const j0 = Math.max(0, Math.ceil(c - reach - f.z0)), j1 = Math.min(f.nz - 1, Math.floor(d + reach - f.z0));
  const lim = Math.floor((y - 0.05) * 100);
  let n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = f.x0 + i, z = f.z0 + j, k = j * f.nx + i;
    if (f.h[k] <= lim || !inLot(x, z) || keep(x, z)) continue;
    const dd = polyDist(poly, x, z);
    if (dd > 0 && dd <= (open(x, z) ? PATIO_RIM.open : PATIO_RIM.lot)) { f.h[k] = lim; n++; }
  }
  return n;
}
/** Höhe (cm), ab der ein Bauplatz-Randpunkt über dem Gelände draußen als Zelt aus dem Sockel kippt */
const LOT_EDGE_CM = 12;

/** 4.9.6e-Fix: Oberkante des sichtbaren Geländenetzes (Grund, darüber die Pflaster-Schicht); −∞, wo das Netz die Zelle auslässt (Stützmauer) */
function terrainTop(f: AnkerFine, lx: number, lz: number): number {
  const fx = lx - f.x0, fz = lz - f.z0;
  if (fx < 0 || fz < 0 || fx >= f.nx - 1 || fz >= f.nz - 1 || f.skip[Math.floor(fz) * f.nx + Math.floor(fx)]) return -Infinity;
  const y = fineGround(f, lx, lz);
  return fineMask(f, f.cob, lx, lz) > 0 ? y + COB_LIFT : y;
}

/** Laufhöhe und Geländehöhe der Insel (Inselkoordinaten; −∞ = offene See) – `WalkIsland.field` */
export function ankerHeight(lx: number, lz: number): number {
  const f = fine;
  if (!f) { const y = coarseAt(lx, lz); return y < SEA_FLOOR ? -Infinity : y; }
  // der höchste Boden gewinnt (Altarstufen über dem Kirchenboden, Stöße der Wehrgang-Platten)
  const F = ankerFloorAt(lx, lz);
  const st = stairHeight(lx, lz);
  // 4.9.6e-Fix: liegt eine Treppe über einem Boden (Fußstufen auf einem Fundamentstreifen oder Podest), gilt der höhere Tritt
  if (F) { const fy = floorY(F, lx, lz); return settled ? Math.max(fy, st === st ? st : -Infinity, terrainTop(f, lx, lz)) : fy; }
  if (st === st) return settled ? Math.max(st, terrainTop(f, lx, lz)) : st;
  const y = fineGround(f, lx, lz);
  if (y < SEA_FLOOR) return -Infinity;
  return fineMask(f, f.cob, lx, lz) > 0 ? y + COB_LIFT : y;
}

/**
 * 4.9.8a-Final: Wellen-Dämpfung für das Meer um Ankerglück (Kanal G der Landmaske): 255 über jedem Feldpunkt über `LAND_SEAL.land`
 * (Straßen, Plätze, Kaimauern, Strand über der Ruhelinie), davor fällt sie über `LAND_SEAL.ramp` m linear auf 0 (volle See). Abstände per
 * Chamfer-Transformation (zwei Durchläufe, 1 m / 1,41 m).
 */
export const LAND_SEAL = { land: 0.3, ramp: 5 } as const;
export function landCalmMask(fine: { nx: number; nz: number; h: ArrayLike<number> }): Uint8Array {
  const { nx, nz, h } = fine, n = nx * nz, D = new Float32Array(n), BIG = 1e6, lim = LAND_SEAL.land * 100;
  for (let i = 0; i < n; i++) D[i] = h[i] > lim ? 0 : BIG;
  const S = Math.SQRT2;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    let d = D[k];
    if (i > 0) d = Math.min(d, D[k - 1] + 1);
    if (j > 0) { d = Math.min(d, D[k - nx] + 1); if (i > 0) d = Math.min(d, D[k - nx - 1] + S); if (i < nx - 1) d = Math.min(d, D[k - nx + 1] + S); }
    D[k] = d;
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i;
    let d = D[k];
    if (i < nx - 1) d = Math.min(d, D[k + 1] + 1);
    if (j < nz - 1) { d = Math.min(d, D[k + nx] + 1); if (i < nx - 1) d = Math.min(d, D[k + nx + 1] + S); if (i > 0) d = Math.min(d, D[k + nx - 1] + S); }
    D[k] = d;
  }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.round(255 * Math.max(0, 1 - D[i] / LAND_SEAL.ramp));
  return out;
}
