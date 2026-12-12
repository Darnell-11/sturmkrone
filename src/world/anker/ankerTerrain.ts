// Ankerglück 4.9.6e: Gelände-Netze der Großinsel aus dem gebackenen Höhenfeld.
//
// Grund (Sand mit Hangfels ab ~36°, Eckpunktfarben für nassen Ufersaum und festgetretene Erde), darüber als eigene Schichten Bewuchs (Wiese/Dschungelboden
// mit demselben Hangfels) und Pflaster (Poly-Haven-Satz aus 4.9.6d, Kanten per Marching Squares aus dem Abstandsfeld – glatte Ränder statt Sägezähne).
// Alle Netze liegen auf denselben Rasterpunkten und derselben Dreiecks-Teilung wie die Laufhöhe (`ankerField.fineGround`): null Fuß-Einsinken.
// Vor dem Menü steht nur die grobe Silhouette aus dem Paket (`ankerCoarseTerrain`).
import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from 'three';
import { ANKER_BAKED } from '../../data/ankerBaked';
import { ANKER_PIRATE_ZONE, ANKER_SPOTS, fbm, pointInPoly } from '../../data/ankerIsland';
import { ANKER_STAIRS, COB_LIFT, STAIR_LANDING, type AnkerFine } from './ankerField';

const TILE = 64;
/** Wasserlinie: tiefer als das zeichnet der Grund nicht (cm) */
const SEA_CUT = -260;
/** 4.9.6e-Fix: Unterkante des Felsrumpfs (m) */
const HULL_FLOOR = -24;
/** Ecken einer Feldzelle in der Reihenfolge a (i, j), b (i+1, j), c (i, j+1), d (i+1, j+1) */
const CELL_CORNERS: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [0, 1], [1, 1]];

function finish(pos: number[], nor: number[] | null, idx: number[], extra?: { col?: number[]; uv?: number[] }): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  if (nor) g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  if (extra?.col) g.setAttribute('color', new BufferAttribute(new Float32Array(extra.col), 3));
  if (extra?.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(extra.uv), 2));
  g.setIndex(pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(idx), 1) : new BufferAttribute(new Uint16Array(idx), 1));
  if (!nor) g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

function terrainMesh(geo: BufferGeometry, mat: Material, name: string, cast = true): Mesh {
  const m = new Mesh(geo, mat);
  m.name = name;
  m.receiveShadow = true;
  m.castShadow = cast;
  m.userData.noOutline = true;
  m.matrixAutoUpdate = false;
  return m;
}

/** Grobe Insel aus dem Paket (6-m-Raster): Silhouette, Fels und Grün für Titelbild und Ferne, bis die Hafen-Dateien da sind */
export function ankerCoarseTerrain(sand: Material, grass: Material): Group {
  const c = ANKER_BAKED.coarse, bin = atob(c.data), n = c.nx * c.nz, h = new Float32Array(n);
  for (let i = 0; i < n; i++) h[i] = c.min + (bin.charCodeAt(i) / 255) * c.span;
  const pos: number[] = [], col: number[] = [], idx: number[] = [], gIdx: number[] = [], gPos: number[] = [];
  for (let j = 0; j < c.nz; j++) for (let i = 0; i < c.nx; i++) {
    const y = h[j * c.nx + i];
    pos.push(c.x0 + i * c.cell, Math.max(-3, y), c.z0 + j * c.cell);
    gPos.push(c.x0 + i * c.cell, y + 0.14, c.z0 + j * c.cell);
    const wet = y < 0.5 ? 0.74 : 1;
    col.push(wet, wet, wet);
  }
  for (let j = 0; j < c.nz - 1; j++) for (let i = 0; i < c.nx - 1; i++) {
    const a = j * c.nx + i, b = a + 1, d = a + c.nx, e = d + 1;
    const hi = Math.max(h[a], h[b], h[d], h[e]), lo = Math.min(h[a], h[b], h[d], h[e]);
    if (hi > -2.4) idx.push(a, d, b, b, d, e);
    if (lo > 2.6 && hi - lo < c.cell * 0.62) gIdx.push(a, d, b, b, d, e);
  }
  const g = new Group();
  g.name = 'anker:grob';
  g.add(terrainMesh(finish(pos, null, idx, { col }), sand, 'anker:grob:grund', false), terrainMesh(finish(gPos, null, gIdx), grass, 'anker:grob:gruen', false));
  return g;
}

/** Marching-Squares-Sammler einer Kachel: Eckpunkte des Rasters und Schnittpunkte auf Rasterkanten je einmal */
/** 4.9.6e-Fix: so viele Feld-Einheiten innen ist die Wiesendecke „voll“ (aSkHv = 1); darunter läuft der Tropenboden in Sand aus */
const EDGE_SPAN = 60;

/**
 * 4.9.6e-Fix – Bewuchs-Wert eines Rasterpunkts mit ausgefranstem Rand (Rauschen ≈ 3,4 m und 1,2 m); über 0 liegt die Wiesendecke.
 * Eine Quelle für das Geländenetz (Kontur und `aSkHv`) und die Bepflanzung (`ankerGreenAt`)
 */
export function vegEdge(v: number, gx: number, gz: number, cob = -128): number {
  const base = v < 60 ? v - 127.5 : v - 127.5 + 40 * (fbm(gx / 3.4, gz / 3.4, 71) - 0.5) + 18 * (fbm(gx / 1.2, gz / 1.2, 72) - 0.5);
  const w = groveK(gx, gz);
  if (w <= 0 || v < 18) return base;
  // 4.9.6e-Fix2: im Palmenhain zerfasert der Wiesenrand kräftig (≈ ± 1 – 1,7 m in 1 – 6 m großen Zungen, Sandlöcher in der Wiese, Grasinseln im
  // Sand) – vorher war das Rauschen nur ± 0,2 m und der Rand lag als gerade Kante im Sand; nie auf Pflaster
  if (cob > 0) return Math.min(base, -30);
  const taper = Math.min(1, (v - 18) / 52);
  // `fbm` liefert −1 … 1; +48 lässt die Wiese im Hain in Zungen und Inseln in den Sand wachsen
  return base + w * taper * (48 + 115 * fbm(gx / 5.5, gz / 5.5, 73) + 62 * fbm(gx / 2.1, gz / 2.1, 74));
}

/** 4.9.6e-Fix2: Gewicht des Palmenhains (1 im Kern, weich auslaufend bis zum Rand; Inselkoordinaten) */
export const GROVE = { x: -84, z: -122, r0: 30, r1: 44 } as const;
export function groveK(x: number, z: number): number {
  const d = Math.hypot(x - GROVE.x, z - GROVE.z);
  return d >= GROVE.r1 ? 0 : d <= GROVE.r0 ? 1 : (GROVE.r1 - d) / (GROVE.r1 - GROVE.r0);
}

/** Wiesen-Wert (bilinear über `vegEdge`) an einer Stelle in Inselkoordinaten: > 0 auf der Wiese, Werte ≈ Abstand × 60 je Meter */
export function ankerGreenAt(f: AnkerFine, lx: number, lz: number): number {
  const fx = Math.min(Math.max(lx - f.x0, 0), f.nx - 1.001), fz = Math.min(Math.max(lz - f.z0, 0), f.nz - 1.001);
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * f.nx + i, gx = f.x0 + i, gz = f.z0 + j;
  const a = vegEdge(f.veg[k], gx, gz, f.cob[k]), b = vegEdge(f.veg[k + 1], gx + 1, gz, f.cob[k + 1]), c = vegEdge(f.veg[k + f.nx], gx, gz + 1, f.cob[k + f.nx]), d = vegEdge(f.veg[k + f.nx + 1], gx + 1, gz + 1, f.cob[k + f.nx + 1]);
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
}

const GT: [number, number, number] = [0, 0, 0];
/**
 * 4.9.6e-Fix – Eckpunktfarbe des Grundnetzes an Rasterpunkt (i, j): nasser Ufersaum, Trampelerde, Schutt an Böschungen, oliv begrünter Saum vor
 * der Wiese. Eine Quelle für das Netz und für Auflagen aus demselben Material (Sand-Rand der Bohlen); das Ergebnis ist ein geteiltes Feld
 */
export function groundTintAt(f: AnkerFine, i: number, j: number): [number, number, number] {
  const k = j * f.nx + i, gx = f.x0 + i, gz = f.z0 + j, y = f.h[k] * 0.01;
  const wet = 1 - 0.3 * Math.max(0, 1 - Math.abs(y - 0.12) / 0.55) - (y < -0.4 ? 0.16 : 0);
  let dk = f.dirt[k] / 255;
  // 4.9.6e-1c: Piratenviertel – fleckige, dunkle Trampelerde statt glattem Sand
  if (y > 1.25 && pointInPoly(ANKER_PIRATE_ZONE, gx, gz)) dk = Math.max(dk, Math.min(1, 0.45 + 0.75 * fbm(gx / 4.8, gz / 4.8, 98) * (0.7 + 0.3 * fbm(gx / 1.3, gz / 1.3, 99))));
  // Böschungen in der Stadt (zu steil für Pflaster): dunkler Schutt statt hellem Sand
  const tk = f.cob[k] > -45 ? 0.56 : 1;
  // 4.9.6e-1b: weicher Übergang Gras → Sand – vor dem Rand der Wiese (Feld 80 … 128) wird der Sand erdig-oliv und dunkler, mit Rauschen
  // ausgefranst; die harte Kante der Wiesendecke liegt so auf einem schon begrünten Saum statt auf hellem Sand
  const gk = Math.max(0, Math.min(1, (f.veg[k] - 80 + 26 * (fbm(gx / 4.3, gz / 4.3, 97) - 0.5)) / 48)) * (y > 0.6 ? 1 : 0);
  const sr = wet * (1 - 0.3 * dk) * tk, sg = wet * (1 - 0.42 * dk) * tk * 0.97, sb = wet * (1 - 0.56 * dk) * tk * 0.9;
  // 4.9.6e-Fix: nur noch ein Hauch (0,2 statt 0,62) – die Wiesendecke läuft selbst weich in Sand aus; das Feld ist an der Kante steil, der
  // volle Oliv-Saum lag darum als schmale dunkle Linie direkt am Rand
  const gm = gk * gk * (3 - 2 * gk) * 0.2;
  GT[0] = sr + (0.5 - sr) * gm; GT[1] = sg + (0.53 - sg) * gm; GT[2] = sb + (0.3 - sb) * gm;
  // 4.9.6e-Fix2: Palmenhain – Sand, Erde und Gras gemischt: fleckige Humus-Erde (≈ 2,5 m und 0,9 m große Flecken) im Saum der Wiese, nach außen
  // ausdünnend; ein Hauch Oliv auf der Erde, wo Gras durchkommt. Nur Eckpunktfarben des Grundnetzes (kein neues Programm), nie auf Pflaster
  const w = y > 0.9 && f.cob[k] <= 0 ? groveK(gx, gz) : 0;
  if (w > 0) {
    const near = Math.max(0, Math.min(1, (f.veg[k] - 10) / 110));
    const spot = fbm(gx / 2.6, gz / 2.6, 75) * 0.65 + fbm(gx / 0.9, gz / 0.9, 76) * 0.35;
    // `fbm` liefert −1 … 1: etwa die Hälfte der Fläche nahe der Wiese wird Erde, weit draußen nur noch einzelne Flecken
    const e = w * Math.max(0, Math.min(1, (spot - 0.12 + near * 0.22) / 0.2)) * (0.3 + 0.45 * near);
    const ol = e * Math.max(0, Math.min(1, (fbm(gx / 1.4, gz / 1.4, 77) + 0.05) / 0.3)) * 0.5;
    GT[0] += (0.56 - GT[0]) * e - 0.05 * ol; GT[1] += (0.46 - GT[1]) * e + 0.04 * ol; GT[2] += (0.32 - GT[2]) * e - 0.03 * ol;
  }
  return GT;
}

class Layer {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; hv: number[] = []; idx: number[] = [];
  private ids = new Map<number, number>();
  /** 4.9.6e-Fix: `edge` = Feld der Schicht je Rasterpunkt (0 an der Kante): ergibt `aSkHv` = Abstand zur Kante (0 … 1 ab `EDGE_SPAN` Einheiten innen) */
  constructor(private f: AnkerFine, private nrm: Float32Array, private lift: number, private uvK: number, private edge: Float32Array | null = null) {}
  /** Rasterpunkt */
  corner(i: number, j: number): number {
    const key = (j * this.f.nx + i) * 4;
    let v = this.ids.get(key);
    if (v === undefined) { v = this.put(i, j, i, j, 0); this.ids.set(key, v); }
    return v;
  }
  /** Schnittpunkt beim Anteil t auf der Kante von (i, j) nach rechts (dir 1) oder nach oben (dir 2), oder auf der Diagonale der Zelle von (i + 1, j) nach (i, j + 1) (dir 3) */
  cut(i: number, j: number, dir: 1 | 2 | 3, t: number): number {
    const key = (j * this.f.nx + i) * 4 + dir;
    let v = this.ids.get(key);
    if (v === undefined) { v = dir === 3 ? this.put(i + 1, j, i, j + 1, t) : this.put(i, j, dir === 1 ? i + 1 : i, dir === 1 ? j : j + 1, t); this.ids.set(key, v); }
    return v;
  }
  private put(i0: number, j0: number, i1: number, j1: number, t: number): number {
    const f = this.f, a = j0 * f.nx + i0, b = j1 * f.nx + i1, n = this.nrm;
    const x = f.x0 + i0 + (i1 - i0) * t, z = f.z0 + j0 + (j1 - j0) * t;
    // 4.9.6e-Fix: die Wiesendecke läuft zum Rand hin auf 1,5 mm über dem Grund aus – jede Stufe zeichnet die Umgebungsverdeckung als dunkle Linie
    let lift = this.lift;
    if (this.edge) { const e = Math.max(0, Math.min(1, (this.edge[a] + (this.edge[b] - this.edge[a]) * t) / (EDGE_SPAN * 0.5))); lift *= 0.05 + 0.95 * e * e * (3 - 2 * e); }
    this.pos.push(x, (f.h[a] + (f.h[b] - f.h[a]) * t) * 0.01 + lift, z);
    let nx = n[a * 3] + (n[b * 3] - n[a * 3]) * t, ny = n[a * 3 + 1] + (n[b * 3 + 1] - n[a * 3 + 1]) * t, nz = n[a * 3 + 2] + (n[b * 3 + 2] - n[a * 3 + 2]) * t;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.nor.push(nx, ny, nz);
    if (this.edge) { const e = this.edge[a] + (this.edge[b] - this.edge[a]) * t; this.hv.push(Math.max(0, Math.min(1, e / EDGE_SPAN))); }
    if (this.uvK) {
      this.uv.push(x * this.uvK, z * this.uvK);
      // Pflaster: großflächige Helligkeits- und Farbschwankung (alte, geflickte, ausgetretene Flächen) – bricht die Kachel-Wiederholung
      const k = 0.86 + 0.2 * fbm(x / 11, z / 11, 91) + 0.1 * fbm(x / 3.1, z / 3.1, 92), w = 0.04 * fbm(x / 23, z / 23, 93);
      // 4.9.6e-1c: sandig-staubiger Saum an Bordsteinen und Hauswänden (Feld `cob` = Abstand zum Pflasterrand in dm)
      const cv = f.cob[a] + (f.cob[b] - f.cob[a]) * t, du = Math.max(0, Math.min(1, 1 - cv / 9)) * (0.55 + 0.45 * fbm(x / 1.7, z / 1.7, 94));
      const ds = du * du * (3 - 2 * du);
      this.col.push((k + w) * (1 + 0.3 * ds), k * (1 + 0.22 * ds), (k - w) * (1 + 0.06 * ds));
      // nasse, glänzende Stellen: Kai (tief), Rinnsteine (Saum), Brunnenplatz – fleckig über Rauschen (aSkHv → Rauheit ≈ 0,2)
      const yy = (f.h[a] + (f.h[b] - f.h[a]) * t) * 0.01, dF = Math.hypot(x - ANKER_SPOTS.brunnen[0], z - ANKER_SPOTS.brunnen[1]);
      const n = fbm(x / 2.6, z / 2.6, 95), patch = Math.max(0, Math.min(1, (n - 0.56) * 4.5));
      const wet = Math.max(patch * (yy < 2.1 ? 0.95 : cv < 7 ? 0.75 : 0.28), dF < 13 ? Math.max(0, Math.min(1, (13 - dF) / 5)) * (0.55 + 0.45 * patch) : 0);
      this.hv.push(wet);
    }
    return this.pos.length / 3 - 1;
  }
  get empty() { return this.idx.length === 0; }
  geo(): BufferGeometry {
    const g = finish(this.pos, this.nor, this.idx, this.uvK ? { uv: this.uv, col: this.col } : undefined);
    if (this.uvK || this.edge) g.setAttribute('aSkHv', new BufferAttribute(new Float32Array(this.hv), 1));
    return g;
  }
}

/**
 * Eine Zelle der Schicht: Feld v > 0 ist innen. Die zwei Dreiecke des Grunds – (a, c, b) und (b, c, d) – werden EINZELN beschnitten, damit die
 * Schicht überall genau auf dem Grund liegt (ein Fächer über die ganze Randzelle wich auf geknickten Zellen bis 0,45 m vom Grund ab: Pflaster
 * schwebte dort über der Laufhöhe).
 */
function cell(L: Layer, i: number, j: number, v00: number, v10: number, v01: number, v11: number) {
  const code = (v00 > 0 ? 1 : 0) | (v10 > 0 ? 2 : 0) | (v11 > 0 ? 4 : 0) | (v01 > 0 ? 8 : 0);
  if (code === 0) return;
  if (code === 15) {
    const a = L.corner(i, j), b = L.corner(i + 1, j), c = L.corner(i, j + 1), d = L.corner(i + 1, j + 1);
    L.idx.push(a, c, b, b, c, d);
    return;
  }
  const P = CLIP;
  const fan = () => { for (let k = 1; k + 1 < P.length; k++) L.idx.push(P[0], P[k], P[k + 1]); P.length = 0; };
  const edge = (va: number, vb: number, mk: (t: number) => number) => { if (va > 0 !== vb > 0) P.push(mk(va / (va - vb))); };
  // Dreieck a → c → b (Diagonale von c nach b)
  if (v00 > 0) P.push(L.corner(i, j));
  edge(v00, v01, (t) => L.cut(i, j, 2, t));
  if (v01 > 0) P.push(L.corner(i, j + 1));
  edge(v01, v10, (t) => L.cut(i, j, 3, 1 - t));
  if (v10 > 0) P.push(L.corner(i + 1, j));
  edge(v10, v00, (t) => L.cut(i, j, 1, 1 - t));
  fan();
  // Dreieck b → c → d
  if (v10 > 0) P.push(L.corner(i + 1, j));
  edge(v10, v01, (t) => L.cut(i, j, 3, t));
  if (v01 > 0) P.push(L.corner(i, j + 1));
  edge(v01, v11, (t) => L.cut(i, j + 1, 1, t));
  if (v11 > 0) P.push(L.corner(i + 1, j + 1));
  edge(v11, v10, (t) => L.cut(i + 1, j, 2, 1 - t));
  fan();
}
const CLIP: number[] = [];

export interface AnkerTerrainMats {
  /** Grund: Sand mit Hangfels, Eckpunktfarben */
  sand: Material;
  /** Bewuchs: Wiese/Dschungelboden mit Hangfels */
  grass: Material;
  /** Pflaster (UV, 1 Kachel = `cobSize` m) */
  cobble: Material;
  cobSize: number;
  /** Treppenstufen und Wangen (Bruchstein) */
  stone: Material;
}

/** Gelände in Teilschritten (jeder ≈ eine Kachel): Gruppe mit Grund, Bewuchs, Pflaster und Treppen */
export function* ankerTerrainSteps(f: AnkerFine, m: AnkerTerrainMats): Generator<void, Group> {
  const g = new Group();
  g.name = 'anker:gelaende';
  const { nx, nz, x0, z0, h } = f, n = nx * nz;
  // Normalen des Rasters (mittlere Differenzen, cm → m)
  const nrm = new Float32Array(n * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, i0 = i > 0 ? i - 1 : i, i1 = i < nx - 1 ? i + 1 : i, j0 = j > 0 ? j - 1 : j, j1 = j < nz - 1 ? j + 1 : j;
      const dx = ((h[j * nx + i1] - h[j * nx + i0]) * 0.01) / (i1 - i0), dz = ((h[j1 * nx + i] - h[j0 * nx + i]) * 0.01) / (j1 - j0);
      const l = Math.hypot(dx, 1, dz);
      nrm[k * 3] = -dx / l; nrm[k * 3 + 1] = 1 / l; nrm[k * 3 + 2] = -dz / l;
    }
    if ((j & 63) === 63) yield;
  }
  // 4.9.6e-Fix: Rand der Wiesendecke unregelmäßig ausgefranst – das Bewuchs-Feld bekommt Rauschen in zwei Größen (≈ 3,4 m und 1,2 m), bevor die
  // Kontur geschnitten wird; dieselben Werte tragen als `aSkHv` den Abstand zur Kante in den Tropenboden-Shader (weicher Übergang in Sand)
  const vegN = new Float32Array(n);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      vegN[k] = vegEdge(f.veg[k], x0 + i, z0 + j, f.cob[k]);
    }
    if ((j & 63) === 63) yield;
  }
  const vid = new Int32Array((TILE + 1) * (TILE + 1));
  for (let tj = 0; tj < nz - 1; tj += TILE) for (let ti = 0; ti < nx - 1; ti += TILE) {
    const i1 = Math.min(nx - 1, ti + TILE), j1 = Math.min(nz - 1, tj + TILE);
    // ---- Grund ----
    vid.fill(-1);
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    const v = (i: number, j: number): number => {
      const q = (j - tj) * (TILE + 1) + (i - ti);
      if (vid[q] >= 0) return vid[q];
      const k = j * nx + i, y = h[k] * 0.01;
      pos.push(x0 + i, y, z0 + j);
      nor.push(nrm[k * 3], nrm[k * 3 + 1], nrm[k * 3 + 2]);
      // nasser Ufersaum, festgetretene Erde, Schutt, begrünter Saum (`groundTintAt`)
      const t = groundTintAt(f, i, j);
      col.push(t[0], t[1], t[2]);
      return (vid[q] = pos.length / 3 - 1);
    };
    const grass = new Layer(f, nrm, 0.03, 0, vegN), cob = new Layer(f, nrm, COB_LIFT, 1 / m.cobSize);
    for (let j = tj; j < j1; j++) for (let i = ti; i < i1; i++) {
      const k = j * nx + i;
      if (Math.max(h[k], h[k + 1], h[k + nx], h[k + nx + 1]) <= SEA_CUT) continue;
      // 4.9.6e-Fix: Zellen quer über einer Stützmauer decken Fundamentstreifen und Decksteine (`edgeWallSteps`)
      if (f.skip[k]) {
        // 4.9.8a-Polish: Sicherheitsnetz – die Zelle bleibt als ebene Platte 3 cm unter ihrem tiefsten Eckpunkt liegen. Sie ragt nie vor eine
        // Mauer (tiefer als beide Seiten), schließt aber jeden Rest, den Streifen, Decksteine oder Treppen nicht decken: vorher sah man dort
        // durch das Gelände bis auf den türkisen Meeresgrund (Treppenenden, Knick der Korsarenstiege, Kaikanten)
        const y = Math.min(h[k], h[k + 1], h[k + nx], h[k + nx + 1]) * 0.01 - 0.03, b = pos.length / 3, t = groundTintAt(f, i, j);
        for (const [di, dj] of CELL_CORNERS) { pos.push(x0 + i + di, y, z0 + j + dj); nor.push(0, 1, 0); col.push(t[0], t[1], t[2]); }
        idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        continue;
      }
      const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
      cell(grass, i, j, vegN[k], vegN[k + 1], vegN[k + nx], vegN[k + nx + 1]);
      cell(cob, i, j, f.cob[k] + 0.5, f.cob[k + 1] + 0.5, f.cob[k + nx] + 0.5, f.cob[k + nx + 1] + 0.5);
    }
    const tag = `${ti / TILE}:${tj / TILE}`;
    if (idx.length) g.add(terrainMesh(finish(pos, nor, idx, { col }), m.sand, `anker:grund:${tag}`));
    if (!grass.empty) g.add(terrainMesh(grass.geo(), m.grass, `anker:gruen:${tag}`, false));
    if (!cob.empty) g.add(terrainMesh(cob.geo(), m.cobble, `anker:pflaster:${tag}`, false));
    yield;
  }
  // ---- 4.9.6e-Fix: geschlossener Felsrumpf unter Wasser – am Rand des Netzes (Zellen unter SEA_CUT und Rand des Felds) fällt eine dunkle
  // Felswand bis HULL_FLOOR; vorher endete das Gelände offen in 2,6 m Tiefe, und schräg durchs Wasser sah man unter die Insel ----
  {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    const used = (i: number, j: number): boolean => {
      if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return false;
      const k = j * nx + i;
      return Math.max(h[k], h[k + 1], h[k + nx], h[k + nx + 1]) > SEA_CUT;
    };
    const wall = (ia: number, ja: number, ib: number, jb: number, ox: number, oz: number) => {
      const ya = h[ja * nx + ia] * 0.01, yb = h[jb * nx + ib] * 0.01, b = pos.length / 3;
      pos.push(x0 + ia, ya, z0 + ja, x0 + ib, yb, z0 + jb, x0 + ib, HULL_FLOOR, z0 + jb, x0 + ia, HULL_FLOOR, z0 + ja);
      for (let q = 0; q < 4; q++) { nor.push(ox, 0, oz); col.push(0.34, 0.31, 0.27); }
      // Außenseite zeigt in (ox, oz): Umlaufsinn so wählen, dass die Vorderseite nach außen zeigt
      const ex = ib - ia, ez = jb - ja, cr = ez * ox - ex * oz;
      if (cr > 0) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (!used(i, j)) continue;
        if (!used(i, j - 1)) wall(i, j, i + 1, j, 0, -1);
        if (!used(i, j + 1)) wall(i, j + 1, i + 1, j + 1, 0, 1);
        if (!used(i - 1, j)) wall(i, j, i, j + 1, -1, 0);
        if (!used(i + 1, j)) wall(i + 1, j, i + 1, j + 1, 1, 0);
      }
      if ((j & 63) === 63) yield;
    }
    if (idx.length) g.add(terrainMesh(finish(pos, nor, idx, { col }), m.sand, 'anker:rumpf', false));
  }
  // ---- Treppen: echte Stufen (Tritt und Stirn) über der Rampe des Felds, dieselben Höhen wie `stairHeight` ----
  {
    const pos: number[] = [], idx: number[] = [];
    const quad = (p: number[][]) => { const b = pos.length / 3; for (const q of p) pos.push(q[0], q[1], q[2]); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (const s of ANKER_STAIRS) {
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, px = -uz, pz = ux, w = s.hw + 0.05, dl = s.len / s.n, dy = (s.by - s.ay) / s.n;
      // 4.9.8a-Polish: Tritte 16 cm über die Wangen hinaus – sie greifen über die Stützmauer an der Treppe (Mauerlinie hw + 6 cm); vorher blieb
      // zwischen Trittkante und Mauer ein 1-cm-Spalt, durch den man bis auf den Meeresgrund sah. Kante und Unterseite des Überstands sind zu.
      const wt = s.hw + STAIR_LANDING.side, lip = 0.07;
      const A = (l: number, o: number, yy: number) => [s.ax + ux * l + px * o, yy, s.az + uz * l + pz * o];
      for (let k = 0; k < s.n; k++) {
        const y = s.ay + dy * (k + 1), l0 = k * dl, l1 = l0 + dl + (k === s.n - 1 ? 0 : 0.02);
        // Tritt (oben) und Stirn (zum Tal)
        quad([A(l0, wt, y), A(l1, wt, y), A(l1, -wt, y), A(l0, -wt, y)]);
        quad([A(l0, w, y - dy - 0.25), A(l0, w, y), A(l0, -w, y), A(l0, -w, y - dy - 0.25)]);
        // Wangen: seitlich bis unter die Rampe geschlossen
        quad([A(l0, w, y - dy - 1.6), A(l1, w, y - dy - 1.6), A(l1, w, y), A(l0, w, y)]);
        quad([A(l1, -w, y - dy - 1.6), A(l0, -w, y - dy - 1.6), A(l0, -w, y), A(l1, -w, y)]);
        // Überstand: Außenkante, Unterseite und Stirn je Seite
        for (const sd of [1, -1]) {
          const o0 = sd * w, o1 = sd * wt;
          if (sd > 0) quad([A(l0, o1, y - lip), A(l1, o1, y - lip), A(l1, o1, y), A(l0, o1, y)]);
          else quad([A(l1, o1, y - lip), A(l0, o1, y - lip), A(l0, o1, y), A(l1, o1, y)]);
          if (sd > 0) quad([A(l0, o0, y - lip), A(l1, o0, y - lip), A(l1, o1, y - lip), A(l0, o1, y - lip)]);
          else quad([A(l1, o0, y - lip), A(l0, o0, y - lip), A(l0, o1, y - lip), A(l1, o1, y - lip)]);
          if (sd > 0) quad([A(l0, o0, y - lip), A(l0, o1, y - lip), A(l0, o1, y), A(l0, o0, y)]);
          else quad([A(l0, o1, y - lip), A(l0, o0, y - lip), A(l0, o0, y), A(l0, o1, y)]);
        }
      }
      // Antrittsplatten vor dem Fuß und hinter dem Kopf (3 cm unter der Gasse, die das Pflaster sonst überdeckt; am Knick zweier Läufe
      // schließen sie den Keil an der Außenseite), mit Stirnkante zur Treppe hin geschlossen
      const LL = STAIR_LANDING.len;
      for (const [la, lb, yy] of [[-LL, 0, s.ay - 0.03], [s.len, s.len + LL, s.by - 0.03]] as const) {
        quad([A(la, wt, yy), A(lb, wt, yy), A(lb, -wt, yy), A(la, -wt, yy)]);
        for (const sd of [1, -1]) {
          if (sd > 0) quad([A(la, wt, yy - 0.6), A(lb, wt, yy - 0.6), A(lb, wt, yy), A(la, wt, yy)]);
          else quad([A(lb, -wt, yy - 0.6), A(la, -wt, yy - 0.6), A(la, -wt, yy), A(lb, -wt, yy)]);
        }
        // Stirn zur Gasse (vor dem Fuß talwärts, hinter dem Kopf bergwärts)
        if (la < 0) quad([A(la, wt, yy - 0.6), A(la, wt, yy), A(la, -wt, yy), A(la, -wt, yy - 0.6)]);
        else quad([A(lb, -wt, yy - 0.6), A(lb, -wt, yy), A(lb, wt, yy), A(lb, wt, yy - 0.6)]);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    geo.setIndex(idx);
    const flat = geo.toNonIndexed();
    geo.dispose();
    flat.computeVertexNormals();
    flat.computeBoundingSphere();
    g.add(terrainMesh(flat, m.stone, 'anker:treppen'));
  }
  // Probe: die Laufhöhe muss auf dem Netz liegen (Entwicklung)
  void x0; void z0;
  return g;
}
