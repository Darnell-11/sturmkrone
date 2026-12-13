/**
 * Ankerglück 4.9.6e: die Hauptstadt-Insel als Großinsel (rund 360 × 330 m) mit eigener Natur-Topografie statt Kreis-Hügeln.
 * Rein, deterministisch, ohne three.js: Küste (zerklüftete Linie mit Domain-Warp-Rauschen, Hafenbecken mit geknickter Kaimauer), Höhenfeld
 * (schräger Dschungel-Grat mit zwei Gipfeln, Sattel, Felsabbrüchen und Ausläufern, Festungs-Kap, Lagune) und der Stadtplan als Daten.
 * Inselkoordinaten: +x Osten, +z Norden, Ursprung = Inselmitte = IslandDef x/z (die Küste ist nur um diesen Punkt sternförmig).
 * Höhen in Metern über dem Meer. Das Spiel rechnet das Feld nicht selbst: `tools/world/bakeAnker.bake.ts` backt es vorab (Datei nach dem Hauptmenü).
 */

/** Radius der Insel um ihre Mitte (Raster, Streaming, Kollisions-Vorprüfung); die Küste selbst kommt aus der Tabelle */
export const ANKER_R = 200;

// ---------- Rauschen (eigener Hash, kein Math.random) ----------

function hash2(ix: number, iz: number, seed: number): number {
  let h = (Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iz | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wertrauschen −1 … 1 */
export function vnoise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}

/** Fraktales Rauschen −1 … 1 */
export function fbm(x: number, z: number, seed: number, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, n = 0;
  for (let k = 0; k < oct; k++) { s += amp * vnoise(x * f, z * f, seed + k * 31); n += amp; amp *= 0.5; f *= 2.03; }
  return s / n;
}

/** Grat-Rauschen 0 … 1 (scharfe Kämme) */
export function ridged(x: number, z: number, seed: number, oct = 4): number {
  let s = 0, amp = 0.5, f = 1, n = 0, w = 1;
  for (let k = 0; k < oct; k++) {
    let v = 1 - Math.abs(vnoise(x * f, z * f, seed + k * 17));
    v *= v; v *= w;
    w = Math.min(1, Math.max(0, v * 1.6));
    s += amp * v; n += amp; amp *= 0.5; f *= 2.1;
  }
  return s / n;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a: number, b: number, v: number) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export type P2 = readonly (readonly [number, number])[];

export function pointInPoly(P: P2, x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1;
  const t = clamp01(((x - ax) * ex + (z - az) * ez) / l2);
  return Math.hypot(x - (ax + ex * t), z - (az + ez * t));
}

export function polyDist(P: P2, x: number, z: number, closed = true): number {
  let best = 1e9;
  for (let i = closed ? 0 : 1; i < P.length; i++) {
    const [ax, az] = P[i === 0 ? P.length - 1 : i - 1], [bx, bz] = P[i];
    const d = segDist(x, z, ax, az, bx, bz);
    if (d < best) best = d;
  }
  return best;
}

// ---------- Küste ----------

/**
 * Kontrollpunkte der Wasserlinie gegen den Uhrzeigersinn (x, z, Zerklüftung in m). 0 = Kaimauer (gerade, ohne Rauschen).
 * Sternförmig um die Inselmitte (jeder Strahl kreuzt die Küste einmal) – Wasser, Brandung, Karte und Schiffe lesen sie als Radius je Richtung.
 */
export const ANKER_COAST_CTRL: readonly (readonly [number, number, number])[] = [
  // Festungs-Kap (Außenseite), Nebenbucht, Ostküste
  [117, -170, 6], [118, -150, 8], [108, -128, 7], [112, -108, 6], [122, -96, 4], [116, -84, 2], [120, -72, 2], [130, -64, 6],
  [138, -50, 9], [140, -32, 8], [130, -18, 3], [140, -2, 9], [138, 16, 10], [126, 32, 8], [110, 46, 10], [92, 58, 9],
  // Nordküste: Klippen unter dem Grat, Schmugglerbucht
  [70, 68, 10], [48, 74, 10], [26, 76, 5], [12, 70, 2], [-2, 72, 2], [-18, 78, 6], [-42, 76, 10], [-68, 72, 9],
  [-96, 66, 10], [-124, 56, 11], [-150, 44, 10], [-170, 28, 10], [-188, 10, 12], [-186, -8, 9], [-172, -16, 5],
  // Palmen-Lagune (Bucht mit geschwungenem Palmenstrand) und West-Arm
  [-156, -20, 2], [-140, -24, 1.2], [-128, -34, 1], [-121, -48, 1], [-116, -66, 1], [-108, -86, 1], [-108, -108, 1.2], [-114, -132, 1.5], [-116, -152, 2], [-108, -166, 2.5], [-96, -162, 2], [-84, -148, 1.5],
  [-70, -134, 1], [-56, -120, 0.6],
  // Hafenbecken: geknickte Kaimauer, Ost-Kai unter der Kap-Klippe
  [-48, -111, 0], [-30, -103, 0], [-6, -107, 0], [16, -100, 0], [38, -105, 0], [50, -113, 0], [56, -126, 0],
  [63, -140, 4], [74, -158, 6], [88, -178, 6], [104, -184, 6],
];

/** Kaimauer: Strecken zwischen aufeinanderfolgenden Kontrollpunkten mit Zerklüftung 0 */
export const ANKER_QUAY: P2 = ANKER_COAST_CTRL.filter((c) => c[2] === 0).map((c) => [c[0], c[1]] as const);

export interface CoastPoint { x: number; z: number; jag: number }

let coastCache: CoastPoint[] | null = null;

/** Wasserlinie als dichtes Polygon (≈ 1,5 m Schritte), Zerklüftung über Domain-Warp-Rauschen entlang der Normalen */
export function ankerCoastline(): CoastPoint[] {
  if (coastCache) return coastCache;
  const C = ANKER_COAST_CTRL, n = C.length, out: CoastPoint[] = [];
  for (let i = 0; i < n; i++) {
    const [ax, az, aj] = C[i], [bx, bz, bj] = C[(i + 1) % n];
    const L = Math.hypot(bx - ax, bz - az), steps = Math.max(1, Math.ceil(L / 1.5));
    const nx = (bz - az) / L, nz = -(bx - ax) / L;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const jag = aj + (bj - aj) * t;
      let px = x, pz = z;
      if (jag > 0) {
        const wx = x + 16 * fbm(x / 40, z / 40, 701), wz = z + 16 * fbm(x / 40, z / 40, 702);
        const d = jag * (0.9 * fbm(wx / 19, wz / 19, 703) + 0.5 * fbm(wx / 6, wz / 6, 704));
        px += nx * d; pz += nz * d;
      }
      out.push({ x: px, z: pz, jag });
    }
  }
  coastCache = out;
  return out;
}

/** Radius der Wasserlinie je Richtung (1440 Stufen, Winkel wie atan2(z, x)); größter Schnittpunkt des Strahls mit dem Polygon */
export const COAST_LUT_N = 1440;
let lutCache: Float32Array | null = null;

export function ankerCoastLut(): Float32Array {
  if (lutCache) return lutCache;
  const P = ankerCoastline(), n = P.length, lut = new Float32Array(COAST_LUT_N);
  for (let k = 0; k < COAST_LUT_N; k++) {
    const a = (k / COAST_LUT_N) * Math.PI * 2 - Math.PI, dx = Math.cos(a), dz = Math.sin(a);
    let best = 0;
    for (let i = 0; i < n; i++) {
      const p = P[i], q = P[(i + 1) % n];
      const ex = q.x - p.x, ez = q.z - p.z;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (p.x * ez - p.z * ex) / den, u = (p.x * dz - p.z * dx) / den;
      if (t > 0 && u >= 0 && u <= 1 && t > best) best = t;
    }
    lut[k] = best;
  }
  lutCache = lut;
  return lut;
}

/** Wasserlinien-Radius in Richtung a (atan2(z, x)) */
export function ankerCoastR(a: number): number {
  const lut = ankerCoastLut();
  let f = ((a + Math.PI) / (Math.PI * 2)) * COAST_LUT_N;
  f = ((f % COAST_LUT_N) + COAST_LUT_N) % COAST_LUT_N;
  const i = Math.floor(f), t = f - i;
  return lut[i] * (1 - t) + lut[(i + 1) % COAST_LUT_N] * t;
}

/** Klippen-Anteil 0 (Strand, Kai) … 1 (Steilküste) an einem Ort: gewichtetes Mittel der nahen Kontrollpunkte */
export function cliffAt(x: number, z: number): number {
  let s = 0, w = 0;
  for (const c of ANKER_COAST_CTRL) {
    const dx = x - c[0], dz = z - c[1], d2 = dx * dx + dz * dz;
    if (d2 > 9000) continue;
    const k = Math.exp(-d2 / 1300);
    s += k * c[2]; w += k;
  }
  return w > 1e-6 ? clamp01((s / w - 3) / 5) : 0.5;
}

// ---------- Gelände ----------

/** Grat-Linie: Punkte (x, z, Kammhöhe, halbe Breite) */
type Spine = readonly (readonly [number, number, number, number])[];

/** Schmaler, steiler Karibik-Felsgrat direkt im Rücken der Oberstadt (+24 … +32 m), Nordseite als Klippe zum Meer */
export const ANKER_SPINES: readonly Spine[] = [
  [[-186, 10, 10, 16], [-162, 30, 17, 20], [-134, 44, 22, 22], [-104, 52, 27, 22], [-78, 56, 22, 20], [-52, 58, 25, 22], [-26, 60, 21, 20], [-4, 60, 13, 16],
    [18, 60, 20, 20], [44, 56, 29, 22], [70, 48, 24, 22], [96, 34, 19, 22], [120, 18, 14, 20], [140, 2, 8, 16]],
  // Ausläufer zum Festungs-Kap (östlich der Stadtmauer)
  [[96, 34, 19, 22], [106, 6, 15, 20], [110, -26, 13, 20], [110, -58, 11, 18], [102, -88, 10, 16]],
  // kleiner Felsrücken am Westkap
  [[-134, 44, 22, 20], [-160, 12, 12, 18], [-170, -10, 7, 14]],
];

/** Festungs-Kap: Tafelfels über der Hafeneinfahrt (+11 am Ansatz, +14 an der Spitze) */
export const ANKER_CAPE: P2 = [
  [64, -98], [90, -92], [104, -110], [110, -136], [114, -162], [106, -176], [92, -180], [80, -168], [70, -150], [64, -128],
];

/** Höhe eines Grats an (x, z): nächster Punkt der Linie, Kammhöhe und Breite dort, Südhang steiler */
function spineHeight(S: Spine, x: number, z: number): number {
  let best = 0;
  for (let i = 1; i < S.length; i++) {
    const [ax, az, ah, aw] = S[i - 1], [bx, bz, bh, bw] = S[i];
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / l2);
    const px = ax + ex * t, pz = az + ez * t;
    const d = Math.hypot(x - px, z - pz);
    const side = (x - px) * ez - (z - pz) * ex < 0 ? 0.8 : 1.15;
    const w = (aw + (bw - aw) * t) * side;
    if (d >= w) continue;
    const h = ah + (bh - ah) * t;
    const u = d / w;
    const y = h * Math.pow(1 - u * u, 1.25);
    if (y > best) best = y;
  }
  return best;
}

/** Felsabbrüche: unregelmäßige Bänder (4,5 … 8 m), deren obere 40 % als Steilwand stehen; Stärke und Versatz wechseln über die Fläche */
function cliffBands(y: number, x: number, z: number): number {
  const b = 4.5 + 3.5 * (0.5 + 0.5 * fbm(x / 70, z / 70, 41));
  const off = 3 * fbm(x / 38, z / 38, 42);
  const f = (y + off) / b, i = Math.floor(f), r = f - i;
  const t = i * b + b * sstep(0.55, 0.95, r) - off;
  const k = 0.25 + 0.5 * (0.5 + 0.5 * fbm(x / 45, z / 45, 43));
  return y + (t - y) * k;
}

/** Natürliches Gelände (ohne Stadt): Wasserlinie bei 0, Strand, Grat, Kap, Seegrund. sd = Abstand zur Wasserlinie (an Land positiv) */
export function ankerNatural(x: number, z: number, sd: number): number {
  const J = cliffAt(x, z);
  if (sd < 0) {
    // Schelf: Strand flach, Steilküste schnell tief
    const k = 0.15 + 0.3 * J;
    let y = sd > -14 ? -0.25 + sd * k : -0.25 - 14 * k + (sd + 14) * 0.09;
    // Becken vor der Kaimauer sofort tief (nur wo die Kaimauer das nächste Land ist)
    const dq = polyDist(ANKER_QUAY, x, z, false);
    if (dq < 90) {
      const wq = 1 - sstep(2, 12, dq + sd);
      y = y + (Math.min(y, -3.6 - 0.12 * dq) - y) * wq;
    }
    y = Math.max(y, -9);
    // West-Riff mit Lücken: flache Bänke vor der Lagune
    const reef = reefDist(x, z);
    if (reef < 10) y = Math.max(y, -0.45 + 0.25 * fbm(x / 6, z / 6, 77) - (reef / 10) * 1.5);
    return y;
  }
  // Strand: 0 an der Wasserlinie → 1,3 nach 7 m, dahinter flache Dünen (Lagune bis 2,5 m)
  let y = 1.3 * sstep(0, 7, sd) + 1.0 * sstep(8, 34, sd) * (0.55 + 0.45 * fbm(x / 22, z / 22, 91));
  // Grat und Ausläufer mit verzogenem Eingang (keine geraden Kanten) und Grat-Rauschen
  const wx = x + 11 * fbm(x / 44, z / 44, 11), wz = z + 11 * fbm(x / 44, z / 44, 12);
  let g = 0;
  for (const S of ANKER_SPINES) g = Math.max(g, spineHeight(S, wx, wz));
  if (g > 0) {
    g *= 0.84 + 0.3 * ridged(wx / 24, wz / 24, 13);
    g = cliffBands(g, x, z);
  }
  // Kap: Tafelfels mit Steilrand
  const inCape = pointInPoly(ANKER_CAPE, wx, wz);
  const cd = polyDist(ANKER_CAPE, wx, wz);
  const capeTop = 11 + 3 * clamp01((-wz - 100) / 75);
  const cape = inCape ? capeTop + 0.6 * fbm(x / 9, z / 9, 21) : capeTop * (1 - sstep(0, 6 + 3 * fbm(x / 7, z / 7, 22), cd));
  g = Math.max(g, cape);
  // Steilküsten: das Gelände steht bis an die Wasserlinie; Strandküsten blenden den Grat über 26 m aus
  const fade = sstep(4, 26, sd) + (sstep(0, 2.5, sd) - sstep(4, 26, sd)) * sstep(0.35, 0.65, J);
  y = Math.max(y, g * fade);
  return y;
}

/** West-Riff: Linie vor der Lagune, auf der das Wrack liegt */
export const ANKER_REEF: P2 = [[-128, -190], [-146, -170], [-162, -140], [-176, -110], [-190, -80], [-200, -52]];
function reefDist(x: number, z: number): number {
  return polyDist(ANKER_REEF, x, z, false) + 5 * Math.max(0, fbm(x / 16, z / 16, 79)) * 2 + 3 * fbm(x / 7, z / 7, 78);
}

// ---------- Stadt (Terrassen, Gassen, Treppen, Straßenblöcke) ----------

/** Ebene Fläche (Polygon) auf fester Höhe oder mit Neigung (y + gx·x + gz·z); Stützmauern an Kanten mit tieferem Nachbarn */
export interface Terrace { id: string; poly: P2; y: number; gx?: number; gz?: number }
/** Gasse, Treppe oder Pfad: Linie mit Höhen je Punkt und halber Breite; Treppen bekommen Stufen, Pfade blenden weich ins Gelände */
export interface Lane { id: string; pts: readonly (readonly [number, number, number])[]; hw: number; stairs?: boolean; trail?: boolean }

/** Plätze und Terrassen (exakte Laufhöhen) – versetzt und abgewinkelt, keine Kreisbögen */
export const ANKER_TERRACES: readonly Terrace[] = [
  // Hafen-Promenade auf der Kaimauer (≈ 10 m breit), Ost-Kai unter der Kap-Klippe
  { id: 'kai', y: 1.3, poly: [[-58, -104], [-48, -111], [-30, -103], [-6, -107], [16, -100], [38, -105], [50, -113], [56, -126], [62, -138], [70, -136], [64, -116], [54, -100], [38, -94], [16, -89], [-6, -96], [-30, -92], [-52, -97]] },
  { id: 'markt', y: 1.8, poly: [[-36, -81], [-3, -85], [7, -62], [-6, -52], [-26, -50], [-40, -66]] },
  { id: 'piratenplatz', y: 2.4, poly: [[-76, -64], [-58, -64], [-48, -57], [-51, -47], [-62, -44], [-77, -52]] },
  { id: 'ostplatz', y: 4.4, poly: [[50, -59], [72, -62], [80, -46], [68, -34], [52, -40]] },
  { id: 'sonnenplatz', y: 10, poly: [[10, 4], [30, 0], [38, 12], [24, 22], [8, 16]] },
  // Oberstadt: drei versetzte Terrassen (Domplatz, Kathedrale, West- und Ostviertel)
  { id: 'domplatz', y: 11.6, poly: [[-66, -18], [-52, -16], [-44, -12], [-40, -4], [-46, 0], [-64, -2], [-70, -10]] },
  { id: 'oberstadt_w', y: 13.3, poly: [[-106, -12], [-78, -18], [-70, -10], [-72, 4], [-76, 16], [-72, 34], [-96, 30], [-110, 8]] },
  { id: 'kathedrale', y: 12.4, poly: [[-70, -2], [-38, -2], [-34, 12], [-40, 38], [-72, 34], [-76, 16], [-72, 4]] },
  { id: 'oberstadt_o', y: 12.9, poly: [[-38, -2], [-18, -6], [-8, 10], [-14, 30], [-40, 38], [-34, 12]] },
];

/** Gassen (3,5 – 5 m), Treppen und der Schmugglerpfad */
export const ANKER_LANES: readonly Lane[] = [
  { id: 'hafengasse', hw: 2.5, pts: [[-8.5, -100, 1.3], [-10, -90, 1.5], [-11.5, -83, 1.8]] },
  // Ankergasse: Markt → Taverne/Schmiede → Freitreppe
  { id: 'gasse', hw: 2.4, pts: [[-27, -50, 1.8], [-33, -42, 2.8], [-37.5, -35, 3.8], [-40, -30, 4.5]] },
  { id: 'treppe1', hw: 2.6, stairs: true, pts: [[-40, -30, 4.5], [-43, -21, 8.0]] },
  { id: 'podest1', hw: 2.6, pts: [[-43, -21, 8.0], [-45, -19, 8.0]] },
  { id: 'treppe2', hw: 2.6, stairs: true, pts: [[-45, -19, 8.0], [-50, -11, 11.6]] },
  { id: 'treppe3', hw: 1.8, stairs: true, pts: [[-2, -42, 3.2], [-9, -27, 7.4]] },
  { id: 'podest3', hw: 1.8, pts: [[-9, -27, 7.4], [-13, -23, 7.4]] },
  { id: 'treppe4', hw: 1.8, stairs: true, pts: [[-13, -23, 7.4], [-20, -4, 12.9]] },
  // Oststadt (Kolonial-Havanna)
  { id: 'oststrasse', hw: 2.4, pts: [[8, -61, 1.8], [26, -58.5, 3.0], [49, -55, 4.4]] },
  { id: 'hangstrasse', hw: 2.2, pts: [[-6, -51, 1.9], [6, -45, 3.0], [20, -40, 4.0], [36, -36, 4.9], [51, -42, 4.4]] },
  { id: 'kontorgasse', hw: 2, pts: [[19, -90, 1.3], [22, -75, 2.3], [24.5, -60, 3.0]] },
  { id: 'kaigasse', hw: 2, pts: [[59, -102, 1.3], [61.5, -82, 2.6], [63, -63, 4.2]] },
  { id: 'bergstrasse', hw: 2, pts: [[32, -37, 4.9], [30, -24, 6.6], [22, -12, 8.6], [16, -2, 9.6], [16, 4, 10]] },
  { id: 'ostgasse', hw: 2, pts: [[66, -35, 4.4], [69, -18, 7.8], [60, -4, 10], [46, 2, 10.4], [36, 6, 10]] },
  { id: 'domgasse', hw: 2, pts: [[9, 10, 10], [-11, 10, 12.9]] },
  { id: 'kaprampe', hw: 3, pts: [[72, -60, 4.4], [82, -72, 6.4], [90, -86, 9.8], [96, -104, 11.4]] },
  // Weststadt bis Lagune (Piraten- und Korsarenviertel)
  { id: 'lagunenweg', hw: 2, pts: [[-40, -79, 1.8], [-58, -84.5, 1.6], [-80, -93, 1.4], [-100, -99, 1.3]] },
  { id: 'westgasse', hw: 2, pts: [[-39, -70, 1.8], [-50, -66, 2.1], [-60, -62, 2.4]] },
  { id: 'quergasse', hw: 1.8, pts: [[-73, -92, 1.5], [-74, -77, 2.0], [-73, -64, 2.4]] },
  { id: 'schmugglergasse', hw: 1.8, pts: [[-77, -55, 2.4], [-90, -60, 2.0], [-104, -65, 1.5], [-112, -67, 1.2]] },
  { id: 'korsarenstiege', hw: 1.8, stairs: true, pts: [[-70, -47.5, 2.4], [-76, -34, 6.0], [-82, -21, 10.0], [-87, -13, 13.3]] },
  // Dschungel-Schmugglerpfad: Lagune → Westkap → Klippenkante im Norden → Schmugglerbucht → Schlupfpforte an der Stadtmauer
  { id: 'schmugglerpfad', hw: 1.3, trail: true, pts: [[-112, -67, 1.2], [-116, -50, 1.4], [-121, -34, 1.6], [-136, -18, 2.4], [-156, -10, 5], [-172, 6, 9.5], [-166, 26, 12], [-146, 42, 15],
    [-120, 54, 17], [-94, 60, 18], [-66, 64, 15], [-40, 66, 11], [-20, 68, 6], [-4, 68, 2.2], [14, 66, 4], [32, 67, 10], [54, 64, 15], [78, 56, 17], [100, 44, 15], [114, 30, 12], [104, 24, 12], [90, 25, 12]] },
];

export type LotKind = 'haus' | 'kontor' | 'palast' | 'kaserne' | 'kloster' | 'huette' | 'lager' | 'taverne' | 'schmiede' | 'kathedrale' | 'hafenamt' | 'turm' | 'bastion';
/** Bauplatz: Mitte, Breite (lokal x, Fassade), Tiefe (lokal z, +z = Hofseite), Drehung (Grad), Geschosse, Art, Haus-Typ 0 … 4, Block; Blockrand-Häuser mit Grundriss `poly` (Fassade = Ecke 0 → 1) */
export interface Lot { id: string; x: number; z: number; w: number; d: number; yaw: number; floors: number; kind: LotKind; type: number; block?: string; poly?: [number, number][]; /** Zahl der Punkte der Fassadenkette in `poly` (Rest = Hofkette, rückwärts) */ ns?: number }

/**
 * Straßenblock: Umriss entlang der Gassenkanten; bebaute Seiten (`sides`, Index der Kante i → i+1) bekommen Häuser Wand an Wand mit Tiefe `d`.
 * Ecken gehören der Seite, die dort beginnt. Geschlossene Blöcke umschließen einen Patio. `open` = Linie statt Fläche (Häuser auf Seite `inward`).
 * `rough`: Piratenviertel – Hütten mit Lücken und schiefen Kanten.
 */
export interface Block {
  id: string; poly: P2; sides: readonly number[]; d: number; w?: number; kind?: LotKind;
  floors?: readonly [number, number]; patio?: string; rough?: boolean; open?: 'L' | 'R'; kinds?: Readonly<Record<number, LotKind>>;
}

export const ANKER_BLOCKS: readonly Block[] = [
  // Hafen-Promenade: Arkaden-Kontore Wand an Wand (Rückseite zu Markt und Lagunenweg)
  { id: 'kw', poly: [[-58, -99], [-30, -92.4], [-14, -94.3], [-14.5, -85.5], [-36, -83.2], [-60, -90]], sides: [0, 1], d: 9, w: 11, kind: 'kontor', floors: [2, 3] },
  // Markt-Ost mit Hafenamt am Kai
  { id: 'o1', poly: [[-5, -95.6], [16, -89.4], [20.5, -62.5], [8, -64]], sides: [0, 1, 2, 3], d: 9.5, w: 13, kinds: { 0: 'hafenamt' }, floors: [2, 3] },
  // Kontor-Block Ost um den Patio der Kontore
  { id: 'o2', poly: [[23.5, -89.2], [53, -98.6], [57.5, -66], [27, -61.2]], sides: [0, 1, 2, 3], d: 10, w: 13, kinds: { 0: 'kontor', 1: 'kontor', 2: 'kontor' }, floors: [2, 3], patio: 'Patio der Kontore' },
  // Zeile zwischen Oststraße und Hangstraße
  { id: 'o4', poly: [[9.5, -58], [48, -52.2], [49, -45.5], [36, -40.2], [20, -44], [9.5, -47.5]], sides: [0, 1, 2, 3, 4], d: 5.8, w: 12.5, floors: [2, 3] },
  // Gouverneurspalast (vier Flügel um den Patio) zwischen Nebentreppe, Hangstraße und Bergstraße
  { id: 'palast', poly: [[2, -43.5], [28.5, -35], [26.5, -23], [16, -13.5], [-11.5, -13], [-6.2, -28.5]], sides: [0, 1, 2, 3, 4, 5], d: 9, w: 15, kind: 'palast', floors: [2, 2], patio: 'Patio des Gouverneurspalasts' },
  // Zeile an Bergstraße und Domgasse
  { id: 'o5n', poly: [[-11.5, -9], [15, -9.8], [13.2, -2], [9.5, 5.5], [-8.5, 6]], sides: [0, 1, 2, 3, 4], d: 7.5, w: 15, floors: [2, 3] },
  // Ost-Hangblock zwischen Bergstraße, Ostplatz und Ostgasse
  { id: 'o6', poly: [[35, -33.8], [53, -37.5], [63.5, -33.3], [65.8, -20], [57.6, -7], [37, 2.3], [21.5, -4.5], [33, -24]], sides: [0, 1, 2, 3, 4, 5, 6, 7], d: 9.5, w: 13.5, floors: [2, 3], patio: 'Patio Ostgasse' },
  // Kaserne an der Stadtmauer beim Stadttor
  { id: 'o8', poly: [[82, -45.5], [86, -40], [86, -20], [73.8, -19.5], [70.8, -31.5]], sides: [2, 3, 4], d: 9, w: 16, kind: 'kaserne', floors: [2, 2] },
  // Oberes Ostviertel bis zum Grat-Fuß
  { id: 'o7', poly: [[47, 4.8], [61, -0.6], [72.8, -15.5], [85, -15.5], [83.5, 10], [64, 18], [40, 18]], sides: [0, 1, 2, 4, 5, 6], d: 9.5, w: 13.5, floors: [2, 3] },
  // Markt-West zwischen Lagunenweg, Markt und Westgasse (Übergang Stein → Holz)
  { id: 'bw1', poly: [[-68.5, -85.6], [-58.6, -81.8], [-39.5, -75.5], [-40.5, -73], [-54.2, -68.5], [-61, -66.2], [-70.5, -67.5]], sides: [0, 1, 2, 3, 4, 6], d: 6.5, w: 13, floors: [2, 2] },
  // Korsarenviertel über der Taverne (rauer, gröber)
  { id: 'kv', poly: [[-63, -42], [-50.5, -41], [-46.5, -33], [-47, -24], [-58, -21], [-68, -24], [-70.5, -34]], sides: [0, 1, 2, 3, 4, 5, 6], d: 7, w: 9, kind: 'huette', floors: [1, 2], patio: 'Schmugglerhof' },
  // Schmiedgasse: kleiner Block zwischen Schmiede, Markt und Nebentreppe
  { id: 'sw', poly: [[-20, -46.5], [-5.5, -47], [-11.2, -30.5], [-19.5, -29.5]], sides: [0, 1, 2], d: 7, w: 14, floors: [2, 3] },
  // Oberstadt: Häuser am Rand der Akropolis (West) und neben der Kathedrale (Ost)
  { id: 'ow', open: 'R', poly: [[-101, -8], [-104, 8], [-96, 25], [-80, 29]], sides: [0, 1, 2], d: 9.5, w: 13.5, floors: [2, 3] },
  // Kloster neben der Kathedrale (Kreuzgang als Patio)
  { id: 'ob', poly: [[-32.5, 3.5], [-19.5, 1], [-13, 11], [-18, 25.5], [-35, 31], [-30.5, 13]], sides: [0, 1, 2, 3, 4, 5], d: 7, w: 15, kind: 'kloster', floors: [2, 2], patio: 'Kreuzgang' },
  // Häuser an der Freitreppe zur Akropolis (Hang zwischen Ankergasse, Treppe und Nebentreppe)
  { id: 'sm', poly: [[-36.5, -26], [-24, -25], [-15.6, -21.5], [-21.6, -6.5], [-38, -6], [-44.5, -12], [-41, -19.5]], sides: [1, 2, 4, 5, 6], d: 8.5, w: 12.5, floors: [2, 3], patio: 'Hof an der Freitreppe' },
  // Oberhalb der Sonnenterrasse
  { id: 'o9', poly: [[-6.5, 12.2], [8, 12.2], [9.5, 17.5], [21.5, 24.5], [19, 31], [2, 33], [-10, 29]], sides: [0, 1, 2, 6], d: 8.5, w: 16, floors: [2, 3] },
  // Ost-Kai: Kaigasse (Ostseite) und Kaprampe (Westseite)
  { id: 'okg', open: 'R', poly: [[61.4, -100], [63.9, -81.8], [64.4, -76]], sides: [0, 1], d: 8.5, w: 12, kind: 'kontor', floors: [2, 3] },
  { id: 'okr', open: 'R', poly: [[79.4, -74], [87.1, -87.3], [92.6, -103]], sides: [0, 1], d: 8, w: 15, kind: 'lager', floors: [2, 2] },
  // Piratenhütten: Schmugglergasse (Nord/Süd), Lagunenweg (Nord/Süd)
  { id: 'ph1', open: 'R', poly: [[-79.5, -52.2], [-104, -62.2]], sides: [0], d: 6.5, w: 7, kind: 'huette', floors: [1, 2], rough: true },
  { id: 'ph2', open: 'L', poly: [[-80, -59.8], [-103, -68.8]], sides: [0], d: 6.5, w: 7, kind: 'huette', floors: [1, 1], rough: true },
  { id: 'ph3', open: 'R', poly: [[-76.5, -88.2], [-98, -94.6]], sides: [0], d: 6.5, w: 7.5, kind: 'huette', floors: [1, 2], rough: true },
  { id: 'ph4', open: 'L', poly: [[-80, -97.6], [-101, -103.2]], sides: [0], d: 6.5, w: 7.5, kind: 'huette', floors: [1, 1], rough: true },
];

/** Einzelbauten: Taverne und Schmiede an der Ankergasse, Lager, Oberstadt, Kathedrale, Kap */
export const ANKER_SINGLE_LOTS: readonly Lot[] = [
  { id: 'taverne', x: -39.8, z: -47.1, w: 15, d: 11, yaw: -126.9, floors: 2, kind: 'taverne', type: 0 },
  { id: 'schmiede', x: -28.3, z: -34.2, w: 13, d: 10, yaw: 57.3, floors: 1, kind: 'schmiede', type: 0 },
  { id: 'lager_w', x: -66, z: -106, w: 14, d: 9, yaw: 22, floors: 2, kind: 'lager', type: 0 },
  { id: 'lager_kap', x: 68, z: -124, w: 8, d: 15, yaw: 20, floors: 2, kind: 'lager', type: 0 },
  { id: 'kathedrale', x: -54, z: 14, w: 18, d: 34, yaw: -10, floors: 1, kind: 'kathedrale', type: 0 },
  { id: 'bastion', x: 98, z: -168, w: 26, d: 22, yaw: -24, floors: 1, kind: 'bastion', type: 0 },
  { id: 'wachturm', x: 108, z: -124, w: 7, d: 7, yaw: -24, floors: 4, kind: 'turm', type: 0 },
];

/** Stadt- und Bastionsmauer mit Wehrgang: Oststadt (Grat-Fuß) → Stadttor an der Kaprampe → Ostrand des Kaps → Bastion */
export const ANKER_WALL: readonly P2[] = [
  [[84, 26], [88.5, 4], [89.5, -24], [88, -48], [84.5, -66]],
  [[85.5, -74.5], [96, -82], [104, -100], [108, -124], [112, -148], [104, -160]],
];
/**
 * 4.9.8a-Wall-2: Nordmauer – der hohe Mauerzug hinten um Ankerglück (Wehrgang 5,4 m über dem Grund, Brüstung mit Zinnen wie die Ostmauer).
 * Beginnt an der Schlupfpforte (Nordende der Ostmauer), quert die Senke hinter der Oststadt, steigt an der Ecke der Oberstadt-Ost auf die
 * Terrassenkante und läuft 1,15 m vor den Kanten von Oberstadt-Ost, Kathedrale und Westviertel bis zur Südwest-Ecke über dem
 * Piratenviertel. Auf den Kanten steht sie auf der Terrasse (Grundhöhe = Terrasse), ihre Außenseite reicht bis auf den Grund davor.
 */
export const ANKER_WALL_REAR: P2 = [
  [82.9, 31.3], [70, 29.5], [56, 28.5], [42, 28.5], [22, 36.5], [4, 40.5], [-13.7, 31.1], [-39.9, 39.2], [-72.2, 35.1], [-96.7, 31.1], [-111.2, 8.2], [-107.1, -12.2],
];
/** Abstand eines Punkts zur Außenkante der Nordmauer (negativ = im Mauerkörper; halbe Mauerstärke 1,3 m) */
export function rearWallGap(x: number, z: number): number {
  let d = Infinity;
  for (let i = 1; i < ANKER_WALL_REAR.length; i++) d = Math.min(d, segDist(x, z, ANKER_WALL_REAR[i - 1][0], ANKER_WALL_REAR[i - 1][1], ANKER_WALL_REAR[i][0], ANKER_WALL_REAR[i][1]));
  return d - 1.3;
}
/** Stadttor über der Kaprampe (Mitte, Drehung in Grad) */
export const ANKER_GATE = { x: 82.5, z: -71, yaw: -40 } as const;

/**
 * Stege: Haupt-Steg (letzte 14 m frei für das Spielerschiff), Fischer- und Kap-Steg, zwei Pfahlstege in der Lagune.
 * 4.9.6e-1e: der Hauptsteg ist 6 m breit (vorher 4,8 m) – 4 m Laufbahn in der Mitte bleiben frei, je 1 m am Rand trägt Fracht und Poller
 */
export const ANKER_PIERS = [
  { id: 'haupt', ax: -6, az: -106, bx: -2, bz: -178, hw: 3.0, y: 1.65 },
  { id: 'fischer', ax: -52, az: -114, bx: -68, bz: -140, hw: 1.3, y: 1.45 },
  { id: 'kap', ax: 58, az: -132, bx: 38, bz: -140, hw: 1.3, y: 1.45 },
  { id: 'pfahl1', ax: -108, az: -72, bx: -126, bz: -70, hw: 1.1, y: 1.2 },
  { id: 'pfahl2', ax: -109, az: -95, bx: -126, bz: -99, hw: 1.1, y: 1.2 },
] as const;

/**
 * 4.9.6e-1e – Ausbau des Hauptstegs zum Black-Flag-Anleger, im Rahmen des Stegs: u = Meter ab der Stegwurzel, o = seitlich (+ = Ost).
 * Zwei versetzte Plattformen (Hafenmeister- und Zollhaus im Osten, Rum-Stegbar im Westen) auf Pfählen, alle landwärts von u = 28 –
 * ein großes Schiff am Liegeplatz (Gangway bei u ≈ 68) reicht mit Rumpf und Bugspriet bis etwa u = 30. Laufbahn |o| < `lane` bleibt frei,
 * ab `tipFree` vor der Spitze nur Niedriges. Ruderboot und Dalben liegen ebenfalls landwärts vom Rumpf.
 */
export const ANKER_PIER_1E = {
  lane: 2.0, tipFree: 14, arch: 1.4,
  zoll: { u0: 5, u1: 19.5, o0: 3.0, o1: 8.6 },
  bar: { u0: 15.5, u1: 27.6, o0: -3.0, o1: -8.4 },
  ladder: 30.2,
  /** Ruderboot (u, o) und Dalben (u, o) */
  boat: [31.8, -4.25] as const,
  dolphins: [[28.4, -4.7], [23.4, 4.9]] as readonly (readonly [number, number])[],
} as const;

/** Lage im Rahmen des Hauptstegs → Inselkoordinaten (x, z) und Richtung der Stegachse */
export function hauptFrame(): { at: (u: number, o: number) => [number, number]; ux: number; uz: number; len: number; hw: number; y: number } {
  const p = ANKER_PIERS[0], dx = p.bx - p.ax, dz = p.bz - p.az, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  return { at: (u, o) => [p.ax + ux * u - uz * o, p.az + uz * u + ux * o], ux, uz, len, hw: p.hw, y: p.y };
}

/** Orte ohne Bau: Brunnen, Kran, Bootsflick-Ecke, Wrack, Höhle, Felsnadeln (x, z, Höhe), Torbögen, Sonnensegel, Fässer, Karren */
export const ANKER_SPOTS = {
  brunnen: [-16, -68], kran: [56, -116], ruderboot: [-104, -81], wrack: [-170, -122], hoehle: [-13, 71],
  /** Faji-Kristall auf dem Domplatz */
  kristall: [-59, -10],
  stacks: [[138, -194, 18], [152, -172, 11], [-208, -40, 15], [-206, 34, 10], [40, 96, 12], [-80, 94, 9], [128, 64, 14]] as readonly (readonly [number, number, number])[],
  /** Torbögen: x, z, Drehung (Grad, Durchgang entlang lokal z) */
  // 4.9.6e-1d: der Bogen vor der Domtreppe (−49,5 | −12,5) ist entfallen – freie Sichtachse vom Domplatz auf die Kathedrale
  arches: [[-10, -91.5, -8], [-28.5, -48.5, -37], [-51, -66.5, 70], [24.2, -62.5, -10], [-71.5, -44, 25]] as readonly (readonly [number, number, number])[],
  /** Sonnensegel über Gassen: x, z */
  sails: [[-31, -44.5], [-36, -37.5], [16, -59.5], [36, -57], [12, -43], [30.6, -28], [25, -16], [52, 0], [64, -12], [0, 10], [-44, -83]] as readonly (readonly [number, number])[],
  barrels: [[-58, -58], [-66, -70], [-98, -76], [-62, -104], [50, -104], [30, -95], [-108, -78], [-84, -72], [-40, -40]] as readonly (readonly [number, number])[],
  carts: [[-55, -60], [-86, -66], [-34, -88], [42, -97], [-100, -86], [66, -110]] as readonly (readonly [number, number])[],
} as const;

/** 4.9.6e-1b: weitere Marktstände (Keramik, Fleischer) und das Anschlagbrett um den Löwenbrunnen, Galgen und Feuerstelle am Piratenplatz: x, z */
export const ANKER_MARKET_1B = {
  keramikstand: [-31, -66], fleischerstand: [0.5, -70], anschlagbrett: [-17, -54.2],
  galgen: [-53.6, -55.2], feuer: [-73, -57.5],
} as const satisfies Record<string, readonly [number, number]>;
/** Gewürzstände am Markt: x, z, Drehung (Vorderseite zum Löwenbrunnen) */
export const ANKER_STALLS: readonly (readonly [number, number, number])[] = [[-24, -60, 2.356], [-9, -59.5, -2.453], [-26, -75, 0.96], [-6.5, -75.5, -0.903]];
/** Wimpelketten zwischen je zwei Masten: ax, az, bx, bz */
export const ANKER_PENNANTS: readonly (readonly [number, number, number, number])[] = [
  [-30, -74, 1, -63], [-2, -78, -24, -55], [-73, -58, -55, -55], [-60, -46, -56, -62], [56, -55, 74, -48],
];
/**
 * 4.9.8a-Rescue: Amboss der Schmiede im Lot-Rahmen (lokal x/z wie `Loc` in `ankerHeroes.ts`: x entlang der Breite, vorn = −z zur Gasse).
 * Der Bau (`smithy`), Bodo, Grete und der 3D-Amboss-Klang (`islandAudio.ts`) lesen ihn hier – nie wieder getrennte Zahlen.
 */
export const SMITHY_ANVIL = { lx: 1.9, lz: 1.15 } as const;
/** Punkt und Blickrichtung (Welt, wie `rotation.y`) im Rahmen eines Einzel-Lots; (dx, dz) = lokale Blickrichtung */
export function lotFrame(id: string, lx: number, lz: number, dx = 0, dz = -1): [number, number, number] {
  const l = ANKER_SINGLE_LOTS.find((q) => q.id === id)!, a = (l.yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [r(l.x + lx * c + lz * s), r(l.z - lx * s + lz * c), r(Math.atan2(dx * c + dz * s, -dx * s + dz * c))];
}
/**
 * Standorte der Bewohner (Inselkoordinaten x, z, Blickrichtung): Wirt zwischen Regal und Schanktisch der Taverne; Bodo hinter dem Amboss
 * (Esse im Rücken, Blick auf das Werkstück), Grete vorn in der Halle mit Blick zur Steintreppe und zur Gasse
 */
export const ANKER_NPC = {
  ilse: [-1, -101, -2.85], wirt: [-40.68, -51.51, 0.927], grete: lotFrame('schmiede', -1.0, -2.4, 0.45, -1), bodo: lotFrame('schmiede', SMITHY_ANVIL.lx, SMITHY_ANVIL.lz + 0.85, 0, -1), mara: [-21.8, -59.9, 2.52],
  ilyas: [-56.4, -11.2, 2.85], jasper: [47, -106, 3.1416], hinnerk: [-49, -106, -2.59], konrad: [-70, -52, 2.1], gerstenkorn: [11.2, -43.2, 2.83], ole: [-40, -100, 3.1416],
} as const satisfies Record<string, readonly [number, number, number]>;
/** Übungspuppen auf dem Piratenplatz */
export const ANKER_DUMMIES: readonly (readonly [number, number])[] = [[-66, -58], [-62, -53.5]];
/** Ambient-Fischerboote: Mitte und Halbachsen der Bahnen um die Insel, dazu zwei vor Anker (x, z, Kurs) */
export const ANKER_BOATS = {
  cx: -30, cz: -46, rings: [[262, 232], [296, 262], [334, 296]] as readonly (readonly [number, number])[],
  anchored: [[-52, -153, 0.55], [26, -133, -1.2]] as readonly (readonly [number, number, number])[],
} as const;

/** Stadtfläche (durchgehend gepflastert, kein Rasen) und das Piratenviertel (festgetretener Sand, Bohlen) */
export const ANKER_TOWN_BASE: P2 = [
  [-114, -104], [-60, -100], [56, -98], [66, -92], [80, -70], [90, -48], [91, -20], [90, 6], [86, 22], [64, 22], [40, 22], [20, 30], [0, 36], [-12, 40],
  [-42, 42], [-74, 38], [-100, 32], [-110, 8], [-106, -12], [-88, -15], [-80, -34], [-78, -48], [-100, -54], [-114, -60],
]
/** Festungs-Kap: verwitterte Steinplatten statt Rasen zwischen Kaprampe, Wachturm und Bastion (4.9.6e-1b) */
export const ANKER_CAPE_PAVE: P2 = [[86, -104], [100, -102], [104, -120], [108, -130], [113, -140], [114, -158], [110, -172], [96, -179], [82, -172], [81, -150], [82, -128]];
/** Piratenviertel (4.9.6e-1c erweitert bis an den Galgenplatz und die Quergasse): Trampelerde, Bohlen, Unkraut */
export const ANKER_PIRATE_ZONE: P2 = [[-118, -106], [-58, -104], [-54, -92], [-60, -78], [-56, -66], [-60, -44], [-84, -40], [-104, -48], [-118, -58]];

/** Hangneigung der Grundfläche: vom Kai nach Norden und Osten ansteigend, ab der Hangstraße steiler zur Oberstadt (ohne Rauschen: das alte
 * fbm-Rauschen von ±0,25 m machte Plätze und Gassen wellig – 4.9.6e-Fix) */
function townSlope(x: number, z: number): number {
  return 1.8 + 0.04 * Math.max(0, z + 88) + 0.02 * Math.max(0, x + 10) + 0.1 * Math.max(0, z + 40);
}

/** Nächster Punkt auf dem Rand eines Vielecks (x, z) und sein Abstand */
function polyNearest(P: P2, x: number, z: number, out: [number, number, number]): [number, number, number] {
  out[2] = Infinity;
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i === 0 ? P.length - 1 : i - 1], [bx, bz] = P[i];
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, t = clamp01(((x - ax) * ex + (z - az) * ez) / l2);
    const px = ax + ex * t, pz = az + ez * t, d = Math.hypot(x - px, z - pz);
    if (d < out[2]) { out[0] = px; out[1] = pz; out[2] = d; }
  }
  return out;
}
const NEAR: [number, number, number] = [0, 0, 0];

/**
 * Ausgleich der Grundfläche (4.9.6e-Fix): Plätze und Gassen lagen bis zu 1,5 m unter dem ansteigenden Hang ringsum (Markt, Piraten-, Ost- und
 * Sonnenplatz als „Krater“ ohne Mauer). Die Grundfläche folgt jetzt der Hangneigung plus einem weichen Ausgleich (inverse Abstandsgewichtung) zu
 * den Höhen der nahen Plätze, Gassen und Treppen: am Rand eines Platzes liegt sie auf seiner Höhe, weit weg auf der alten Neigung. Große
 * Unterschiede (ab gut 2 m, etwa der Domplatz über der Unterstadt) bleiben Stützmauern.
 */
const BASE_FAR = 14;
const BASE_W0 = 1 / Math.pow(BASE_FAR + 1, 3);
const BASE_CAP: readonly [number, number] = [1.6, 2.4];
function townBase(x: number, z: number): number {
  const b = townSlope(x, z);
  let sw = BASE_W0, sr = 0;
  for (const t of ANKER_TERRACES) {
    const n = polyNearest(t.poly, x, z, NEAR);
    if (n[2] > 40) continue;
    const r = t.y + (t.gx ?? 0) * n[0] + (t.gz ?? 0) * n[1] - townSlope(n[0], n[1]);
    const w = (1 - sstep(BASE_CAP[0], BASE_CAP[1], Math.abs(r))) / Math.pow(n[2] + 1, 3);
    sw += w; sr += w * r;
  }
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    let bd = Infinity, br = 0;
    for (let i = 1; i < L.pts.length; i++) {
      const [ax, az, ay] = L.pts[i - 1], [bx, bz, by] = L.pts[i];
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, t = clamp01(((x - ax) * ex + (z - az) * ez) / l2);
      const px = ax + ex * t, pz = az + ez * t, d = Math.max(0, Math.hypot(x - px, z - pz) - L.hw);
      if (d < bd) { bd = d; br = ay + (by - ay) * t - townSlope(px, pz); }
    }
    if (bd > 40) continue;
    const w = (1 - sstep(BASE_CAP[0], BASE_CAP[1], Math.abs(br))) / Math.pow(bd + 1, 3);
    sw += w; sr += w * br;
  }
  return b + sr / sw;
}

/** Ebene Schulter neben der Fahrbahn einer Gasse bis an die Fassaden (m) und Breite des steilen Übergangs dahinter (m) */
export const LANE_SHOULDER = 2.4;
export const LANE_EDGE = 0.8;
/** 4.9.6e-Fix: begehbares Stadtland (Stadtfläche, Piratenviertel) liegt mindestens so hoch über dem Meer; nur Strand und Lagune laufen ins Wasser */
export const TOWN_MIN_Y = 1.22;

/** Stadt über das natürliche Gelände legen: Grundfläche, Terrassen setzen ihre Höhe, Gassen und Treppen folgen ihrer Linie, Pfade blenden weich */
export function ankerTown(x: number, z: number, y: number, sd = 99): number {
  const inTown = pointInPoly(ANKER_TOWN_BASE, x, z);
  if (inTown) {
    const w = sstep(0, 12, polyDist(ANKER_TOWN_BASE, x, z));
    y += (Math.max(y, townBase(x, z)) - y) * w;
  }
  // 4.9.6e-Fix: Stadtland und Piratenviertel nie unter `TOWN_MIN_Y` (die Sandstraße lag am Lagunenrand unter dem Wellenkamm); zur Küste hin eine
  // kurze Sandböschung (Küstenabstand 1 – 4 m)
  if (inTown || pointInPoly(ANKER_PIRATE_ZONE, x, z)) { const k = sstep(1, 4, sd); y = Math.max(y, TOWN_MIN_Y * k + y * (1 - k)); }
  let onTerrace = false;
  for (const t of ANKER_TERRACES) if (pointInPoly(t.poly, x, z)) { y = t.y + (t.gx ?? 0) * x + (t.gz ?? 0) * z; onTerrace = true; }
  // Gassen: der Querschnitt ist eben bis an die Fassaden (Schulter `LANE_SHOULDER` neben der Fahrbahn), dahinter ein kurzer, steiler Übergang –
  // Höhenunterschiede nehmen Sockel, Bordsteine und Stufen auf, nie eine Halfpipe, die an den Hauswänden hochläuft (4.9.6e-1b).
  // 4.9.6e-Fix: an Kreuzungen gewinnt nicht mehr die erste Gasse der Liste (harte Kante quer über die Kreuzung), sondern alle Gassen mit Einfluss
  // mischen sich nach ihrer Nähe zur Mittellinie
  let K = 0, sw = 0, sy = 0;
  for (const L of ANKER_LANES) {
    const flat = L.trail || L.stairs || onTerrace ? L.hw : L.hw + LANE_SHOULDER;
    const soft = L.trail ? 3 : L.stairs || onTerrace ? 0 : LANE_EDGE;
    let bk = 0, bd = Infinity, by0 = 0;
    for (let i = 1; i < L.pts.length; i++) {
      const [ax, az, ay] = L.pts[i - 1], [bx, bz, by] = L.pts[i];
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez;
      const t = clamp01(((x - ax) * ex + (z - az) * ez) / l2);
      const d = Math.hypot(x - (ax + ex * t), z - (az + ez * t));
      if (d <= flat + soft && d < bd) { bd = d; bk = d <= flat ? 1 : 1 - sstep(flat, flat + soft, d); by0 = ay + (by - ay) * t; }
    }
    if (bk <= 0) continue;
    const w = bk / ((bd + 0.5) * (bd + 0.5));
    sw += w; sy += w * by0; if (bk > K) K = bk;
  }
  if (K > 0) y += (sy / sw - y) * K;
  return y;
}

// ---------- Bauplätze aus den Blöcken ----------

const MIN_LOT = 5.5;

/** Grundriss eines Bauplatzes (4 Ecken, Fassade = Ecke 0 → 1); Rechteck-Plätze aus Mitte, Maßen und Drehung */
export function lotPoly(l: Lot): [number, number][] {
  if (l.poly) return l.poly;
  const r = (l.yaw * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), hw = l.w / 2, hd = l.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [l.x + lx * c + lz * s, l.z - lx * s + lz * c] as [number, number]);
}

function lotSamples(l: Lot, k: number): [number, number][] {
  const P = lotPoly(l), out: [number, number][] = [[l.x, l.z]];
  for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    out.push([l.x + (ax - l.x) * k, l.z + (az - l.z) * k], [l.x + ((ax + bx) / 2 - l.x) * k, l.z + ((az + bz) / 2 - l.z) * k]);
  }
  return out;
}

/** Punkt im (um den Faktor k um die Mitte skalierten) Grundriss */
export function inLot(l: Lot, x: number, z: number, k = 1): boolean {
  return pointInPoly(lotPoly(l), l.x + (x - l.x) / k, l.z + (z - l.z) / k);
}

/** Überlappung zweier konvexer Grundrisse (Trennachsen-Test): kleinste Eindringtiefe in Metern, 0 = getrennt oder nur berührend */
export function lotPenetration(a: Lot, b: Lot): number {
  const A = lotPoly(a), B = lotPoly(b);
  let pen = Infinity;
  for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % P.length];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-6) continue;
    const nx = -(bz - az) / L, nz = (bx - ax) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of A) { const p = x * nx + z * nz; a0 = Math.min(a0, p); a1 = Math.max(a1, p); }
    for (const [x, z] of B) { const p = x * nx + z * nz; b0 = Math.min(b0, p); b1 = Math.max(b1, p); }
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0.02) return 0;
    pen = Math.min(pen, o);
  }
  return pen;
}

/** Zulässige Überlappung: im selben Block nur Rundung an den Brandwänden, sonst Wandstärke */
export function lotTolerance(a: Lot, b: Lot): number {
  return a.block && a.block === b.block ? 0.6 : 0.25;
}

function lotHitsLane(l: Lot): boolean {
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    for (let i = 1; i < L.pts.length; i++) {
      const [ax, az] = L.pts[i - 1], [bx, bz] = L.pts[i];
      const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let s = 0; s <= len; s += 1) {
        const cx = ax + ((bx - ax) * s) / len, cz = az + ((bz - az) * s) / len;
        for (const o of [-(L.hw - 0.3), 0, L.hw - 0.3]) if (inLot(l, cx + nx * o, cz + nz * o)) return true;
      }
    }
  }
  return false;
}

function lotOnPlaza(l: Lot): boolean {
  return lotSamples(l, 0.8).some(([x, z]) => ANKER_TERRACES.some((t) => t.id !== 'oberstadt_w' && t.id !== 'oberstadt_o' && t.id !== 'kathedrale' && pointInPoly(t.poly, x, z)));
}

function lotInWater(l: Lot): boolean {
  return lotSamples(l, 0.95).some(([x, z]) => Math.hypot(x, z) > ankerCoastR(Math.atan2(z, x)) - 3);
}

function lotOnWall(l: Lot): boolean {
  for (const W of ANKER_WALL) for (let i = 1; i < W.length; i++) {
    const [ax, az] = W[i - 1], [bx, bz] = W[i], len = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s <= len; s += 1) if (inLot(l, ax + ((bx - ax) * s) / len, az + ((bz - az) * s) / len, 1.15)) return true;
  }
  return false;
}

/** Bauplatz aus Fassadenkette (an der Gasse, Fassade = erstes → letztes Stück) und Hofkette (gleich viele Punkte) */
function polyLot(id: string, street: [number, number][], back: [number, number][], extra: Omit<Lot, 'id' | 'x' | 'z' | 'w' | 'd' | 'yaw' | 'poly'>): Lot {
  const poly: [number, number][] = [...street];
  for (let k = back.length - 1; k >= 0; k--) {
    const q = back[k], last = poly[poly.length - 1];
    if (Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-3) poly.push(q);
  }
  let w = 0, dep = 0, cx = 0, cz = 0;
  for (let k = 1; k < street.length; k++) w += Math.hypot(street[k][0] - street[k - 1][0], street[k][1] - street[k - 1][1]);
  for (let k = 0; k < street.length; k++) dep += Math.hypot(back[k][0] - street[k][0], back[k][1] - street[k][1]) / street.length;
  for (const [x, z] of poly) { cx += x / poly.length; cz += z / poly.length; }
  const a = street[0], b = street[street.length - 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  let mx = 0, mz = 0;
  for (let k = 0; k < street.length; k++) { mx += back[k][0] - street[k][0]; mz += back[k][1] - street[k][1]; }
  const side = -uz * mx + ux * mz > 0 ? 1 : -1, nx = -uz * side, nz = ux * side;
  return { id, x: cx, z: cz, w, d: dep, yaw: (Math.atan2(nx, nz) * 180) / Math.PI, poly, ns: street.length, ...extra };
}

function quadLot(id: string, a: [number, number], b: [number, number], c: [number, number], d: [number, number], extra: Omit<Lot, 'id' | 'x' | 'z' | 'w' | 'd' | 'yaw' | 'poly'>): Lot {
  return polyLot(id, [a, b], [d, c], extra);
}

/** Schnittpunkt zweier Geraden p + t·u */
function meet(px: number, pz: number, ux: number, uz: number, qx: number, qz: number, vx: number, vz: number): [number, number] | null {
  const den = ux * vz - uz * vx;
  if (Math.abs(den) < 1e-6) return null;
  const t = ((qx - px) * vz - (qz - pz) * vx) / den;
  return [px + ux * t, pz + uz * t];
}

interface StripGeo { P: P2; m: number; ux: number[]; uz: number[]; nx: number[]; nz: number[]; len: number[]; closed: boolean; d: number; inner: [number, number][] }

/** Randstreifen eines Blocks: Innen-Normalen, Hofseiten-Ecken (Gehrung), Tiefe so weit verringert, bis der Hof nicht umklappt */
function stripGeo(b: Block): StripGeo {
  const P = b.poly, n = P.length, closed = !b.open, m = closed ? n : n - 1;
  let area = 0;
  for (let i = 0; i < n; i++) { const [ax, az] = P[i], [bx, bz] = P[(i + 1) % n]; area += ax * bz - bx * az; }
  const sgn = (b.open ? b.open === 'L' : area > 0) ? 1 : -1;
  const ux: number[] = [], uz: number[] = [], nx: number[] = [], nz: number[] = [], len: number[] = [];
  for (let i = 0; i < m; i++) {
    const [ax, az] = P[i], [bx, bz] = P[(i + 1) % n], L = Math.hypot(bx - ax, bz - az);
    len.push(L); ux.push((bx - ax) / L); uz.push((bz - az) / L); nx.push(-uz[i] * sgn); nz.push(ux[i] * sgn);
  }
  const innerAt = (d: number): [number, number][] => {
    const out: [number, number][] = [];
    const verts = closed ? n : n;
    for (let k = 0; k < verts; k++) {
      const p = closed ? (k - 1 + m) % m : k - 1, q = closed ? k % m : Math.min(k, m - 1);
      const [x, z] = P[k];
      if (!closed && (k === 0 || k === n - 1)) { const i = k === 0 ? 0 : m - 1; out.push([x + nx[i] * d, z + nz[i] * d]); continue; }
      const hit = meet(x + nx[p] * d, z + nz[p] * d, ux[p], uz[p], x + nx[q] * d, z + nz[q] * d, ux[q], uz[q]);
      out.push(hit && Math.hypot(hit[0] - x, hit[1] - z) < 2.6 * d ? hit : [x + (nx[p] + nx[q]) * d * 0.5, z + (nz[p] + nz[q]) * d * 0.5]);
    }
    return out;
  };
  let d = b.d, inner = innerAt(d);
  for (let it = 0; it < 8; it++) {
    let ok = true;
    for (let i = 0; i < m && ok; i++) {
      const A = inner[i], B = inner[(i + 1) % n];
      const pr = (B[0] - A[0]) * ux[i] + (B[1] - A[1]) * uz[i];
      if (pr < 0.5 && sideBuilt(b, { m, len, closed }, i)) ok = false;
    }
    if (ok) break;
    d *= 0.88; inner = innerAt(d);
  }
  return { P, m, ux, uz, nx, nz, len, closed, d, inner };
}

/** Bebaute Kante: in `sides` und lang genug für ein Haus (kurze Kanten bleiben Stirnseiten) */
function sideBuilt(b: Block, g: { m: number; len: number[]; closed: boolean }, i: number): boolean {
  if (!g.closed && (i < 0 || i >= g.m)) return false;
  const k = ((i % g.m) + g.m) % g.m;
  return b.sides.includes(k) && g.len[k] >= Math.max(MIN_LOT * 1.4, 0.8 * b.d);
}

/**
 * Geschlossene Blockrand-Bebauung: jede bebaute Kante wird zum Streifen zwischen Gasse und Hof, Häuser Wand an Wand mit
 * Brandwänden senkrecht zur Gasse; an Ecken teilen sich die Eckhäuser die Gehrung (schräge Brandwand). Freie Enden enden senkrecht.
 */
function stripCandidates(b: Block, bi: number): Lot[] {
  const g = stripGeo(b), { P, m, ux, uz, nx, nz, len, closed, d, inner } = g, n = P.length, out: Lot[] = [];
  const built = (i: number) => sideBuilt(b, g, i);
  const W = b.w ?? 11;
  type Piece = { side: number; street: [number, number][]; back: [number, number][] };
  const perSide: Piece[][] = [];
  for (let i = 0; i < m; i++) {
    perSide.push([]);
    if (!built(i)) continue;
    const a = P[i], e = P[(i + 1) % n];
    const qa: [number, number] = closed || i > 0 ? (built(i - 1) ? inner[i] : [a[0] + nx[i] * d, a[1] + nz[i] * d]) : inner[i];
    const qe: [number, number] = closed || i < m - 1 ? (built(i + 1) ? inner[(i + 1) % n] : [e[0] + nx[i] * d, e[1] + nz[i] * d]) : inner[(i + 1) % n];
    const L = len[i];
    const cnt = Math.max(1, Math.round(L / W));
    const raw = Array.from({ length: cnt }, (_, j) => 1 + 0.3 * (hash2(j, bi * 31 + i, 913) - 0.5));
    const sum = raw.reduce((s, v) => s + v, 0);
    // Teilungen: Brandwand senkrecht zur Gasse, solange sie die Hofkante trifft; sonst entfällt sie (Häuser verschmelzen)
    const qdx = qe[0] - qa[0], qdz = qe[1] - qa[1], qlen = qdx * ux[i] + qdz * uz[i];
    const cuts: { s: number; q: [number, number] }[] = [{ s: 0, q: qa }];
    let acc = 0;
    for (let j = 0; j < cnt - 1; j++) {
      acc += (raw[j] / sum) * L;
      const px = a[0] + ux[i] * acc, pz = a[1] + uz[i] * acc;
      const tq = qlen > 0.5 ? ((px - qa[0]) * ux[i] + (pz - qa[1]) * uz[i]) / qlen : -1;
      if (tq < 0.12 || tq > 0.88) continue;
      cuts.push({ s: acc, q: [qa[0] + qdx * tq, qa[1] + qdz * tq] });
    }
    cuts.push({ s: L, q: qe });
    for (let j = 1; j < cuts.length; j++) {
      const s0 = cuts[j - 1].s, s1 = cuts[j].s;
      perSide[i].push({ side: i, street: [[a[0] + ux[i] * s0, a[1] + uz[i] * s0], [a[0] + ux[i] * s1, a[1] + uz[i] * s1]], back: [cuts[j - 1].q, cuts[j].q] });
    }
  }
  // Häuser über sanfte Knicke zusammenfassen (Fassade mit Knick), solange die Fassade nicht zu lang wird
  const turn = (k: number) => { const p = (k - 1 + m) % m, q = k % m; return Math.abs(Math.atan2(ux[p] * uz[q] - uz[p] * ux[q], ux[p] * ux[q] + uz[p] * uz[q])); };
  const gentle = (k: number) => (closed || (k > 0 && k < m)) && built(k - 1) && built(k) && turn(k) < 0.66;
  let s0 = 0;
  if (closed) { for (let k = 0; k < m; k++) if (!gentle(k)) { s0 = k; break; } }
  const order: Piece[] = [];
  for (let t = 0; t < m; t++) order.push(...perSide[closed ? (s0 + t) % m : t]);
  const flen = (p: Piece) => Math.hypot(p.street[1][0] - p.street[0][0], p.street[1][1] - p.street[0][1]);
  const groups: Piece[][] = [];
  for (const p of order) {
    const G = groups[groups.length - 1], last = G?.[G.length - 1];
    const joins = last && last.side !== p.side && perSide[last.side][perSide[last.side].length - 1] === last && perSide[p.side][0] === p
      && (last.side + 1) % m === p.side && gentle(p.side) && G.reduce((s, q) => s + flen(q), 0) + flen(p) <= 1.9 * W;
    if (joins) G.push(p); else groups.push([p]);
  }
  groups.forEach((G, gi) => {
    const street: [number, number][] = [G[0].street[0]], back: [number, number][] = [G[0].back[0]];
    for (const p of G) { street.push(p.street[1]); back.push(p.back[1]); }
    const [f0, f1] = b.floors ?? [2, 3];
    out.push(polyLot(`${b.id}_${gi + 1}`, street, back, {
      floors: f0 + Math.floor(hash2(gi, bi, 923) * (f1 - f0 + 1)), kind: b.kinds?.[gi] ?? b.kind ?? 'haus', type: Math.floor(hash2(gi, bi, 919) * 5), block: b.id,
    }));
  });
  return out;
}

/** Piratenviertel: einzelne Hütten mit Lücken, schiefen Kanten und Versatz entlang der Kanten */
function roughCandidates(b: Block, bi: number): Lot[] {
  const g = stripGeo(b), { P, m, ux, uz, nx, nz, len } = g, out: Lot[] = [];
  const W = b.w ?? 7.5;
  let lotIndex = 0;
  for (let i = 0; i < m; i++) {
    if (!b.sides.includes(i)) continue;
    const cnt = Math.max(1, Math.round(len[i] / W)), slot = len[i] / cnt;
    for (let j = 0; j < cnt; j++) {
      const hj = hash2(j, bi * 31 + i, 917), hk = hash2(j, bi * 31 + i, 921);
      const w = slot * (0.76 + 0.12 * hk), d = b.d + (hj - 0.5) * 1.6, off = 0.5 + 1.4 * hk;
      const t = slot * (j + 0.5);
      const cx = P[i][0] + ux[i] * t + nx[i] * (d / 2 + off), cz = P[i][1] + uz[i] * t + nz[i] * (d / 2 + off);
      const [f0, f1] = b.floors ?? [1, 2];
      out.push({
        id: `${b.id}_${lotIndex + 1}`, x: cx, z: cz, w, d, yaw: (Math.atan2(nx[i], nz[i]) * 180) / Math.PI + (hk - 0.5) * 18,
        floors: f0 + Math.floor(hash2(j, bi * 31 + i, 923) * (f1 - f0 + 1)), kind: b.kind ?? 'huette', type: Math.floor(hash2(j, bi * 31 + i, 919) * 5), block: b.id,
      });
      lotIndex++;
    }
  }
  return out;
}

/** Haus mit geringerer Tiefe (Fassade bleibt an der Gasse) */
function shallower(l: Lot, k: number): Lot {
  if (l.poly && l.poly.length !== 4) return l;
  if (l.poly) {
    const [a, b, c, d] = l.poly;
    return quadLot(l.id, a, b, [b[0] + (c[0] - b[0]) * k, b[1] + (c[1] - b[1]) * k], [a[0] + (d[0] - a[0]) * k, a[1] + (d[1] - a[1]) * k],
      { floors: l.floors, kind: l.kind, type: l.type, block: l.block });
  }
  const r = (l.yaw * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r), d = l.d * k, sh = (l.d - d) / 2;
  return { ...l, d, x: l.x - sh * s, z: l.z - sh * c };
}

function lotReject(l: Lot, out: readonly Lot[]): string {
  if (lotHitsLane(l)) return 'gasse';
  if (lotOnPlaza(l)) return 'platz';
  if (lotInWater(l)) return 'wasser';
  if (lotOnWall(l)) return 'mauer';
  if (out.some((o) => lotPenetration(o, l) > lotTolerance(o, l))) return 'nachbar';
  return '';
}

let lotsCache: Lot[] | null = null;
let debugCache: { lot: Lot; why: string }[] = [];

/** Alle Bauplätze (deterministisch): Einzelbauten zuerst, dann die Blöcke; zu tiefe Häuser werden flacher, was dann noch schneidet, entfällt */
export function ankerLots(): Lot[] {
  if (lotsCache) return lotsCache;
  const out: Lot[] = [...ANKER_SINGLE_LOTS];
  debugCache = [];
  ANKER_BLOCKS.forEach((b, bi) => {
    for (const l0 of b.rough ? roughCandidates(b, bi) : stripCandidates(b, bi)) {
      let why = '';
      for (const k of [1, 0.8, 0.62]) {
        const l = k === 1 ? l0 : shallower(l0, k);
        why = l.d < 4.8 && !b.rough ? 'flach' : lotReject(l, out);
        if (!why) { out.push(l); break; }
        if (why !== 'nachbar' && why !== 'gasse') break;
      }
      debugCache.push({ lot: l0, why });
    }
  });
  lotsCache = out;
  return out;
}

/** Prüfhilfe: alle Kandidaten der Blöcke mit dem Grund, warum sie entfallen ('' = gebaut) */
export function ankerLotDebug(): { lot: Lot; why: string }[] {
  ankerLots();
  return debugCache;
}

/** Patios: Hofseite geschlossener Blöcke (Gehrungs-Ecken der Randbebauung) */
export function ankerPatios(): { id: string; name: string; poly: [number, number][] }[] {
  return ANKER_BLOCKS.filter((b) => b.patio).map((b) => ({ id: b.id, name: b.patio as string, poly: stripGeo(b).inner }));
}

// ---------- Höhenfeld ----------

export interface AnkerField { x0: number; z0: number; cell: number; nx: number; nz: number; h: Float32Array; sd: Float32Array }

let fieldCache: AnkerField | null = null;

/** Euklidische Distanz-Transformation (Felzenszwalb) einer Zeile/Spalte */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, zz: Float64Array) {
  let k = 0; v[0] = 0; zz[0] = -1e30; zz[1] = 1e30;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= zz[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; zz[k] = s; zz[k + 1] = 1e30;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}

function edt2(mask: Uint8Array, nx: number, nz: number, want: number): Float32Array {
  const INF = 1e12, N = Math.max(nx, nz);
  const g = new Float64Array(nx * nz);
  for (let i = 0; i < g.length; i++) g[i] = mask[i] === want ? 0 : INF;
  const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), zz = new Float64Array(N + 1);
  for (let x = 0; x < nx; x++) {
    for (let z = 0; z < nz; z++) f[z] = g[z * nx + x];
    edt1(f, nz, d, v, zz);
    for (let z = 0; z < nz; z++) g[z * nx + x] = d[z];
  }
  const out = new Float32Array(nx * nz);
  for (let z = 0; z < nz; z++) {
    for (let x = 0; x < nx; x++) f[x] = g[z * nx + x];
    edt1(f, nx, d, v, zz);
    for (let x = 0; x < nx; x++) out[z * nx + x] = Math.sqrt(d[x]);
  }
  return out;
}

/** Höhenfeld der Insel (1-m-Raster, einmal gerechnet): natürliches Gelände plus Stadt-Terrassen und Gassen */
export function ankerField(): AnkerField {
  if (fieldCache) return fieldCache;
  const cell = 1, x0 = -235, z0 = -235, nx = 471, nz = 441;
  const land = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cell, z = z0 + j * cell;
    land[j * nx + i] = Math.hypot(x, z) <= ankerCoastR(Math.atan2(z, x)) ? 1 : 0;
  }
  const dIn = edt2(land, nx, nz, 0), dOut = edt2(land, nx, nz, 1);
  const h = new Float32Array(nx * nz), sd = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * cell, z = z0 + j * cell;
    const s = land[k] ? dIn[k] - 0.5 : -(dOut[k] - 0.5);
    sd[k] = s;
    h[k] = ankerTown(x, z, ankerNatural(x, z, s), s);
  }
  fieldCache = { x0, z0, cell, nx, nz, h, sd };
  return fieldCache;
}

/** Höhe aus dem Feld (bilinear); −∞ außerhalb */
export function ankerHeight(x: number, z: number): number {
  const F = ankerField();
  const fx = (x - F.x0) / F.cell, fz = (z - F.z0) / F.cell;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= F.nx - 1 || j >= F.nz - 1) return -Infinity;
  const tx = fx - i, tz = fz - j, k = j * F.nx + i, H = F.h;
  return (H[k] * (1 - tx) + H[k + 1] * tx) * (1 - tz) + (H[k + F.nx] * (1 - tx) + H[k + F.nx + 1] * tx) * tz;
}
