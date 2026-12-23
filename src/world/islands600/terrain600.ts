// Inseln 6.0 – Geländenetz aus dem Höhenfeld (`form600.ts`): Grund (nasser Strandsaum → Korallensand → festgetretene Erde → Hangfels), darüber die
// Wiesendecke mit ausgefranstem, weich in Sand laufendem Rand. Beide Schichten liegen auf denselben Rasterpunkten und derselben Dreiecks-Teilung wie die
// Laufhöhe; Ränder werden je Dreieck geschnitten (keine Sägezähne, keine harten Polygonkanten). Spalten der Großinseln schneiden den Grund metergenau
// aus und bekommen ihre eigene Sohle.
import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import type { IslandStyle } from '../../data/regions';
import { fbm3, vn, type Form600 } from './form600';
import { terrainMats } from './mats600';
import { clamp01 } from '../../core/mathUtil';

const TILE = 64;
/** Dicke der Wiesendecke (m): unter der Schwelle von 2 cm, Füße und Standflächen liegen auf dem Grund */
const GRASS_LIFT = 0.016;
/** Tiefer als das zeichnet der Grund nicht (m) */
const SEA_CUT = -4.6;

/** Wachsende Eckpunkt-Puffer einer Kachel (gemeinsam für alle, beim Abschluss auf Maß kopiert) */
class Buf {
  pos = new Float32Array(3 * 12000); nor = new Int8Array(3 * 12000); col = new Uint8Array(3 * 12000); hv = new Float32Array(12000); idx = new Uint32Array(6 * 12000);
  n = 0; m = 0;
  node = new Int32Array((TILE + 1) * (TILE + 1));
  cut = new Map<number, number>();
  reset() { this.n = 0; this.m = 0; this.node.fill(-1); this.cut.clear(); }
  room() {
    if (this.n + 8 > this.hv.length) {
      const c = this.hv.length * 2, g = <T extends Float32Array | Int8Array | Uint8Array>(a: T, k: number, C: { new (n: number): T }) => { const b = new C(k * c); b.set(a as never); return b; };
      this.pos = g(this.pos, 3, Float32Array as never); this.nor = g(this.nor, 3, Int8Array as never); this.col = g(this.col, 3, Uint8Array as never); this.hv = g(this.hv, 1, Float32Array as never);
    }
    if (this.m + 24 > this.idx.length) { const b = new Uint32Array(this.idx.length * 2); b.set(this.idx); this.idx = b; }
  }
}
const B = new Buf();

function geometry(col: boolean, hv: boolean): BufferGeometry {
  const g = new BufferGeometry(), n = B.n;
  g.setAttribute('position', new BufferAttribute(B.pos.slice(0, n * 3), 3));
  g.setAttribute('normal', new BufferAttribute(B.nor.slice(0, n * 3), 3, true));
  if (col) g.setAttribute('color', new BufferAttribute(B.col.slice(0, n * 3), 3, true));
  if (hv) g.setAttribute('aSkHv', new BufferAttribute(B.hv.slice(0, n), 1));
  g.setIndex(new BufferAttribute(n > 65535 ? B.idx.slice(0, B.m) : Uint16Array.from(B.idx.subarray(0, B.m)), 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** `turf` = Wiesen-Anteil je Rasterpunkt (−128 … 127, über 0 Wiese) für die Ortskarte; `lawn` = Abstand zum Wiesenrand (0 … 255 = `RIM_M` und mehr) und `wild` =
 *  Dichte einzelner Büschel auf offener Erde (0 … 255), beide für den Grasteppich (`world/grassCarpet.ts`) */
export interface TerrainOut { meshes: Mesh[]; tris: number; turf: Int8Array; lawn: Uint8Array; wild: Uint8Array; /** Binnenland 0 … 255 (0 am Ufer): niedriger Boden ist dort trocken, kein Strand */ dry: Uint8Array; /** Farbe je Rasterpunkt (3 × 0 … 255) */ col: Uint8Array }
/** Breite des Auslaufs am Wiesenrand (m) */
const RIM_M = 2.6;

/** Gelände-Netze der Insel in Teilschritten */
export function* terrainSteps(F: Form600, style: IslandStyle): Generator<void, TerrainOut> {
  const { n, x0, cell, h, dirt, rift, sink } = F, mats = terrainMats(style), sd = F.plan.seed & 0xffff, N2 = n * n;
  const out: TerrainOut = { meshes: [], tris: 0, turf: new Int8Array(N2), lawn: new Uint8Array(N2), wild: new Uint8Array(N2), dry: new Uint8Array(N2), col: new Uint8Array(N2 * 3) };
  // ---------- je Rasterpunkt: Normale, Farbe, Bewuchs ----------
  const nor = new Int8Array(N2 * 3), col = out.col, veg = new Float32Array(N2).fill(-90);
  let work = 0;
  const heath = style === 'glut' || style === 'schlund' ? 0 : 0.75;
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, y = h[k];
    if (y < SEA_CUT - 1.5) continue;
    if (++work > 1500) { work = 0; yield; }
    const gx = (h[k + 1] - h[k - 1]) / (2 * cell), gz = (h[k + n] - h[k - n]) / (2 * cell);
    // Licht und Felsanteil lesen die Normale über alle acht Nachbarn: mit nur zwei je Achse sprang sie an schräg laufenden Böschungen von Punkt zu Punkt
    // (Fels und Wiese griffen wie Sägezähne ineinander)
    const nx = gx * 0.5 + (h[k + 1 - n] - h[k - 1 - n] + h[k + 1 + n] - h[k - 1 + n]) / (8 * cell), nz = gz * 0.5 + (h[k + n - 1] - h[k - n - 1] + h[k + n + 1] - h[k - n + 1]) / (8 * cell), l = 127 / Math.sqrt(nx * nx + nz * nz + 1);
    nor[k * 3] = -nx * l; nor[k * 3 + 1] = l; nor[k * 3 + 2] = -nz * l;
    veg[k] = F.green(k, x0 + i * cell, x0 + j * cell, Math.hypot(nx, nz));
  }
  yield;
  // Rand der Wiese beruhigen: an schrägen Böschungen kippt die Steilheit von Punkt zu Punkt über die Grenze, die Wiese bekäme W-förmige Löcher.
  // Gemittelt wird über die acht Nachbarn (gekappt, damit der Strandrand liegen bleibt). An Wegen genauso, mit mehr Gewicht für den Weg: schmale Pfade bleiben
  // offen, ihre Kante läuft aber als Bogen statt in Zacken von Rasterpunkt zu Rasterpunkt
  const low = new Float32Array(N2).fill(-45), calm = Float32Array.from(veg);
  const cap = (k: number) => { const v = veg[k]; return v > 45 ? 45 : v < low[k] ? low[k] : v; };
  for (let k = 0; k < N2; k++) if (dirt[k] > 0) low[k] = -45 - 45 * clamp01(dirt[k] * 6);
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i;
    if (h[k] < SEA_CUT - 1.5) continue;
    if (++work > 3000) { work = 0; yield; }
    const path = low[k] < -45 || low[k + 1] < -45 || low[k - 1] < -45 || low[k + n] < -45 || low[k - n] < -45;
    if (!path && Math.abs(veg[k]) > 60) continue;
    calm[k] = (cap(k) * 4 + 2 * (cap(k + 1) + cap(k - 1) + cap(k + n) + cap(k - n)) + cap(k + n + 1) + cap(k + n - 1) + cap(k - n + 1) + cap(k - n - 1)) / 16;
  }
  veg.set(calm);
  yield;
  // Abstand zum Wiesenrand (m): der Auslauf ist überall gleich breit. Aus dem Bewuchswert selbst lief er an Wegen in einer einzigen Rasterweite von 0 auf 1,
  // und die Wiese endete an den Dreiecken
  const rim = new Float32Array(N2).fill(99), DG = cell * Math.SQRT2;
  for (let j = 1; j < n - 1; j++) { for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, v = veg[k];
    if (v <= 0) { rim[k] = 0; continue; }
    let d = 99;
    for (const o of [1, -1, n, -n]) { const w = veg[k + o]; if (w <= 0) d = Math.min(d, (cell * v) / (v - w)); }
    for (const o of [n - 1, 1 - n]) { const w = veg[k + o]; if (w <= 0) d = Math.min(d, (DG * v) / (v - w)); }
    rim[k] = d;
  } if ((work += n) > 9000) { work = 0; yield; } }
  for (const s of [1, -1]) { for (let j = 1; j < n - 1; j++) { for (let i = 1; i < n - 1; i++) {
    const k = s > 0 ? j * n + i : (n - 1 - j) * n + n - 1 - i;
    if (rim[k] > cell) rim[k] = Math.min(rim[k], rim[k - s] + cell, rim[k - s * n] + cell, rim[k - s * (n + 1)] + DG, rim[k - s * (n - 1)] + DG);
  } if ((work += n) > 12000) { work = 0; yield; } } }
  const hvOf = (k: number): number => Math.min(clamp01(veg[k] / 46), clamp01(rim[k] / RIM_M));
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, y = h[k];
    if (y < SEA_CUT - 1.5) continue;
    if (++work > 1500) { work = 0; yield; }
    const gx = (h[k + 1] - h[k - 1]) / (2 * cell), gz = (h[k + n] - h[k - n]) / (2 * cell), x = x0 + i * cell, z = x0 + j * cell, s = Math.hypot(gx, gz);
    if (rift) veg[k] = Math.min(veg[k], (rift.sd[k] - 1.15) * 30);
    out.turf[k] = Math.max(-128, Math.min(127, veg[k]));
    out.lawn[k] = Math.round(hvOf(k) * 255);
    const dry = clamp01((F.q[k] - 9) / 14); out.dry[k] = Math.round(dry * 255);
    // einzelne Büschel auf offener Erde: am Wiesenrand dicht, weiter draußen verstreut, keine auf Wegen, am Strand oder an Wänden
    out.wild[k] = Math.round(255 * Math.max(clamp01((y - 1.7) / 1.6), dry) * clamp01(1 - dirt[k] * 2.4) * clamp01((0.95 - s) / 0.35) * (0.16 + 0.84 * clamp01(1 + veg[k] / 30)));
    // Farbe: nasser Saum am Wasser, Dünen-Flecken, festgetretene Erde, dunkle Mulden und Felsfüße
    const wet = 1 - 0.3 * (1 - dry) * Math.max(0, 1 - Math.abs(y - 0.12) / 0.6) - (y < -0.3 ? 0.17 : 0);
    const lap = (h[k + 1] + h[k - 1] + h[k + n] + h[k - n] - 4 * y) / cell;
    const ao = 1 - clamp01(lap * 0.42) * 0.42 + clamp01(-lap * 0.3) * 0.08;
    const patch = 0.9 + 0.17 * fbm3(x / 17, z / 17, sd + 61) + (y > 2 ? (vn(y / 1.7, x / 40, sd + 62) - 0.5) * 0.14 * clamp01(s - 0.5) : 0);
    // Unter dem Bewuchs dunkler Mutterboden, sonst würde heller Sand durch die Kanten blitzen
    const soil = clamp01((veg[k] + 24) / 50) * 0.75, dk = Math.max(dirt[k], soil), b = Math.min(1, wet * ao * patch) * 255, u = F.hue ? F.hue[k] : 0;
    // im Landesinneren liegt zwischen den Wiesen magere braune Erde statt Strandsand
    const inl = heath * clamp01((F.q[k] - 30) / 45) * (1 - dirt[k]);
    col[k * 3] = b * (1 - 0.36 * dk) * (1 - 0.36 * inl); col[k * 3 + 1] = b * (1 - 0.47 * dk) * (1 - 0.4 * inl); col[k * 3 + 2] = b * (1 - 0.6 * dk) * (1 - 0.5 * inl);
    if (u && veg[k] < 40) { const e = clamp01(dirt[k] * 1.6); for (let q = 0; q < 3; q++) { const w = b * (((u >> (16 - q * 8)) & 255) / 255); col[k * 3 + q] += (w - col[k * 3 + q]) * e; } }
  }
  yield;
  // ---------- Kacheln ----------
  type V = (k: number) => number;
  /** Rand der Wiesendecke: am Schnitt der Dreiecke steht der Wert 0, die Wiese endet also schon davor in ausgefransten Grasnarben (toon.ts); mit einem höheren
   *  Sockel an Wegen lag die Kante auf den Dreiecken selbst und zackte */
  const RIM = 0.02, lawnHv: V = (k) => Math.max(RIM, hvOf(k)), dryHv: V = (k) => out.dry[k] / 255;
  let hvAt: V = lawnHv;
  /** Eckpunkt am Rasterpunkt */
  const node = (i0: number, j0: number, i: number, j: number, lift: V, yOf: V | null): number => {
    const t = (j - j0) * (TILE + 1) + i - i0;
    let v = B.node[t];
    if (v >= 0) return v;
    const k = j * n + i;
    v = B.node[t] = B.n++;
    B.pos[v * 3] = x0 + i * cell; B.pos[v * 3 + 1] = (yOf ? yOf(k) : sink ? h[k] - sink[k] : h[k]) + lift(k); B.pos[v * 3 + 2] = x0 + j * cell;
    if (yOf) { B.nor[v * 3] = 0; B.nor[v * 3 + 1] = 127; B.nor[v * 3 + 2] = 0; } else { B.nor[v * 3] = nor[k * 3]; B.nor[v * 3 + 1] = nor[k * 3 + 1]; B.nor[v * 3 + 2] = nor[k * 3 + 2]; }
    B.col[v * 3] = col[k * 3]; B.col[v * 3 + 1] = col[k * 3 + 1]; B.col[v * 3 + 2] = col[k * 3 + 2];
    B.hv[v] = hvAt(k);
    return v;
  };
  /** Schnittpunkt auf der Kante zweier Rasterpunkte, wo das Feld null ist */
  const cutV = (ka: number, kb: number, va: number, vb: number, a: number, b: number): number => {
    const key = ka < kb ? ka * 4 + (kb - ka === 1 ? 0 : kb - ka === n ? 1 : kb - ka === n - 1 ? 2 : 3) : kb * 4 + (ka - kb === 1 ? 0 : ka - kb === n ? 1 : ka - kb === n - 1 ? 2 : 3);
    const hit = B.cut.get(key);
    if (hit !== undefined) return hit;
    const t = va / (va - vb), v = B.n++;
    for (let c = 0; c < 3; c++) { B.pos[v * 3 + c] = B.pos[a * 3 + c] + (B.pos[b * 3 + c] - B.pos[a * 3 + c]) * t; B.nor[v * 3 + c] = B.nor[a * 3 + c] + (B.nor[b * 3 + c] - B.nor[a * 3 + c]) * t; B.col[v * 3 + c] = B.col[a * 3 + c] + (B.col[b * 3 + c] - B.col[a * 3 + c]) * t; }
    B.hv[v] = hvAt === lawnHv ? RIM : B.hv[a] + (B.hv[b] - B.hv[a]) * t;
    B.cut.set(key, v);
    return v;
  };
  const layer = function* (field: V, skip: ((k: number) => boolean) | null, lift: V, yOf: V | null, mat: Material, name: string, isCol: boolean, isHv: boolean, cast: boolean): Generator<void> {
    for (let j0 = 0; j0 < n - 1; j0 += TILE) for (let i0 = 0; i0 < n - 1; i0 += TILE) {
      B.reset();
      const j1 = Math.min(n - 1, j0 + TILE), i1 = Math.min(n - 1, i0 + TILE);
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
        const ka = j * n + i;
        const fa = field(ka), fb = field(ka + 1), fc = field(ka + n), fd = field(ka + n + 1);
        if (fa <= 0 && fb <= 0 && fc <= 0 && fd <= 0) continue;
        if (skip && skip(ka) && skip(ka + 1) && skip(ka + n) && skip(ka + n + 1)) continue;
        B.room();
        const A = node(i0, j0, i, j, lift, yOf), Bb = node(i0, j0, i + 1, j, lift, yOf), C = node(i0, j0, i, j + 1, lift, yOf), D = node(i0, j0, i + 1, j + 1, lift, yOf);
        for (let t = 0; t < 2; t++) {
          const p0 = t ? Bb : A, p1 = C, p2 = t ? D : Bb, k0 = t ? ka + 1 : ka, k1 = ka + n, k2 = t ? ka + n + 1 : ka + 1, v0 = t ? fb : fa, v1 = fc, v2 = t ? fd : fb;
          const s0 = v0 > 0, s1 = v1 > 0, s2 = v2 > 0;
          if (s0 && s1 && s2) { B.idx[B.m++] = p0; B.idx[B.m++] = p1; B.idx[B.m++] = p2; continue; }
          if (!s0 && !s1 && !s2) continue;
          const poly: number[] = [];
          if (s0) poly.push(p0);
          if (s0 !== s1) poly.push(cutV(k0, k1, v0, v1, p0, p1));
          if (s1) poly.push(p1);
          if (s1 !== s2) poly.push(cutV(k1, k2, v1, v2, p1, p2));
          if (s2) poly.push(p2);
          if (s2 !== s0) poly.push(cutV(k2, k0, v2, v0, p2, p0));
          for (let c = 2; c < poly.length; c++) { B.idx[B.m++] = poly[0]; B.idx[B.m++] = poly[c - 1]; B.idx[B.m++] = poly[c]; }
        }
      }
      if (B.m) {
        const m = new Mesh(geometry(isCol, isHv), mat);
        m.name = name; m.receiveShadow = true; m.castShadow = cast; m.userData.noOutline = true; m.userData.terrain600 = true;
        out.meshes.push(m); out.tris += B.m / 3;
      }
      yield;
    }
  };
  const zero: V = () => 0;
  // Grund: überall, wo keine geschlossene Wiese darüberliegt; an Spalten metergenau ausgeschnitten
  // (`aSkHv` trägt hier das Binnenland: ohne es galt jede Senke unter 1,4 m als nasser Ufersand und spiegelte mitten in der Insel den Himmel)
  hvAt = dryHv;
  yield* layer(rift ? (k) => (h[k] > SEA_CUT ? rift.sd[k] : -1) : (k) => (h[k] > SEA_CUT ? 1 : -1), (k) => hvOf(k) > 0.8, zero, null, mats.ground, 'insel:grund', true, true, true);
  hvAt = lawnHv;
  yield* layer((k) => veg[k], null, (k) => GRASS_LIFT * (0.1 + 0.9 * clamp01(veg[k] / 30)), null, mats.grass, 'insel:wiese', false, true, true);
  if (rift) yield* layer((k) => 0.6 - rift.sd[k], null, zero, (k) => rift.floor[k], mats.ground, 'insel:sohle', true, false, false);
  return out;
}
