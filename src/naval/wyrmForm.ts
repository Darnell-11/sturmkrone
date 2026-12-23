// Form des Tiefenschlunds (Update 6.0): Leibringe mit überlappenden Schuppen, Rückenkamm, Schädel mit Lidern und Seepocken, Kragenflossen, Unterkiefer,
// Augen und Leuchtorgane – einmal gerechnet und geteilt. Reine Geometrie mit Eckpunktfarben; gezeichnet mit dem gemeinsamen Welt-Material, also ohne
// eigenes Shader-Programm. `fine` = volles Netz (PC-Stufen), sonst rund ein Viertel der Dreiecke.
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sharedGeo } from '../render/geoCache';

const C = (hex: string) => new Color(hex);
const BACK = C('#26383A'), FLANK = C('#4D6660'), BELLY = C('#9C9078'), PALE = C('#7F9284'), ALGE = C('#3F4A26'), MAW = C('#482125'), GUM = C('#74434A'), SCAR = C('#94706A');
const HORN = C('#2C2823'), TIP = C('#A8987A'), IVORY = C('#D8CAA4'), STAIN = C('#6A4E2C'), WEB = C('#2F4344'), CORAL = C('#6E3A2E'), SHELL = C('#A09A88');
const TAU = Math.PI * 2;
const bell = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (a: number, b: number, v: number) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const _c = new Color(), _d = new Color(), _p = new Vector3(), _q = new Vector3(), _r = new Vector3();

/** fester Zufall 0 … 1 aus drei ganzen Zahlen */
function hash(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** weiches Rauschen im Raum 0 … 1 */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const a = mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), b = mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v);
  return mix(a, b, w);
}
const cloud = (x: number, y: number, z: number) => noise(x, y, z) * 0.6 + noise(x * 2.3 + 7.1, y * 2.3 + 3.7, z * 2.3 + 1.9) * 0.4;

type P3 = (u: number, v: number, out: Vector3) => void;
type C3 = (u: number, v: number, out: Color) => void;

/** Zeigen die Dreiecke nach innen? `face` 0 = geschlossener Körper (Rauminhalt), ±1 = offene Haut mit Blick nach ±z */
function inward(pos: Float32Array, idx: number[], face: number): boolean {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(); let v = 0;
  for (let k = 0; k < idx.length; k += 3) {
    a.fromArray(pos, idx[k] * 3); b.fromArray(pos, idx[k + 1] * 3); c.fromArray(pos, idx[k + 2] * 3);
    v += face ? b.sub(a).cross(c.sub(a)).z * face : a.dot(b.cross(c));
  }
  return v < 0;
}

/** Gitterfläche: u = Reihen (0 … 1), v = Spalten (0 … 1); `face` 0 = geschlossene Naht (gleiche Normalen am Rand), sonst siehe `inward`; `mid` = Mitte des Körpers für die Richtung */
function sheet(nu: number, nv: number, at: P3, col: C3, face = 0, mid?: Vector3): BufferGeometry { const g = sheetSteps(nu, nv, at, col, face, mid); for (;;) { const r = g.next(); if (r.done) return r.value; } }
/** dieselbe Fläche in Teilschritten von rund 900 Eckpunkten (große Netze rechnen auf der Anfahrt, ohne ein Bild anzuhalten) */
function* sheetSteps(nu: number, nv: number, at: P3, col: C3, face = 0, mid?: Vector3): Generator<void, BufferGeometry> {
  const w = nv + 1, pos = new Float32Array((nu + 1) * w * 3), rgb = new Float32Array(pos.length), idx: number[] = [], p = new Vector3(), c = new Color();
  const every = Math.max(1, Math.round(900 / w));
  for (let i = 0; i <= nu; i++) { if (i && i % every === 0) yield; for (let j = 0; j <= nv; j++) {
    const k = (i * w + j) * 3; at(i / nu, j / nv, p); col(i / nu, j / nv, c);
    pos[k] = p.x; pos[k + 1] = p.y; pos[k + 2] = p.z; rgb[k] = c.r; rgb[k + 1] = c.g; rgb[k + 2] = c.b;
    if (i < nu && j < nv) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  } }
  yield;
  const test = mid ? pos.map((q, k) => q - mid.getComponent(k % 3)) : pos;
  if (inward(test, idx, face)) for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('color', new BufferAttribute(rgb, 3)); g.setIndex(idx); g.computeVertexNormals();
  if (!face) {
    const n = g.getAttribute('normal') as BufferAttribute;
    for (let i = 0; i <= nu; i++) { const a = i * w, b = a + nv; p.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, p.x, p.y, p.z); n.setXYZ(b, p.x, p.y, p.z); }
  }
  return g;
}

/**
 * Schuppe an der Stelle a (Spalte) / b (Reihe, wächst nach hinten): jede Reihe überdeckt mit gerundeten Spitzen den Anfang der nächsten.
 * `S.h` Höhe 0 … 1 (zur Spitze ansteigend, Kiel in der Mitte), `S.rim` heller Rand der Spitze, `S.sh` Schatten in der Fuge, `S.id` Zufall je Schuppe.
 */
const S = { h: 0, rim: 0, sh: 1, id: 0 };
function scaleAt(a: number, b: number, cols: number) {
  let row = Math.floor(b) - 1, q = a + (row & 1) * 0.5, col = Math.floor(q), f = (q - col - 0.5) * 2, t = b - row, end = 1.42 - 0.5 * f * f, sh = 1;
  if (t >= end) {
    sh = 0.42 + 0.58 * smooth(0, 0.34, t - end);
    row++; q = a + (row & 1) * 0.5; col = Math.floor(q); f = (q - col - 0.5) * 2; t = b - row; end = 1.42 - 0.5 * f * f;
  }
  const k = t / 1.42;
  S.h = (k * (1 - 0.3 * f * f) + 0.12 * bell(f, 0.17) * k) * (1 - 0.4 * smooth(end - 0.16, end, t)); S.rim = smooth(end - 0.24, end - 0.05, t); S.sh = sh * (1 - 0.4 * smooth(0.76, 1, Math.abs(f))); S.id = hash(((col % cols) + cols) % cols, row, cols);
}

/** Haut in den Farben Rücken → Flanke mit Flecken, Algen, hellen Schuppenrändern; liest die zuletzt berechnete Schuppe `S` */
function skin(c: Color, up: number, x: number, y: number, z: number, k = 1) {
  const m = cloud(x, y, z), g = cloud(x * 0.55 + 31, y * 0.55 + 5, z * 0.55 + 17);
  c.copy(FLANK).lerp(BACK, clamp(up * 1.15 + (m - 0.5) * 1.3));
  c.lerp(ALGE, 0.5 * smooth(0.56, 0.74, g) * clamp(up + 0.4)).lerp(PALE, (0.2 * S.rim + 0.26 * smooth(0.6, 0.72, m * 0.62 + S.id * 0.38)) * k);
  c.multiplyScalar(S.sh * (0.74 + 0.42 * S.id) * (0.84 + 0.3 * noise(x * 6.1, y * 6.1, z * 6.1)));
}

/** So viele verschieden gemusterte Leibringe wechseln sich ab (ein einziger wiederholte seine Flecken wie eine Tapete) */
export const RING_KINDS = 3;
/** Leibring (Einheitsmaß): Achse z (vorn = +0,5), Halbmesser 1; Schuppen am Rücken, breite Bauchschilde unten, hinten ein gerundeter Schuppenrand über dem nächsten Ring */
export const wyrmRing = (fine = true, kind = 0) => sharedGeo(`wyrm:ring:${+fine}:${kind}`, () => {
  const COLS = 20, ROWS = 3, tip = (v: number) => { const f = (((v - 0.5) * COLS + 0.5) % 1 + 1) % 1; return 1 - (2 * f - 1) ** 2; };
  return sheet(fine ? 15 : 9, fine ? COLS * 6 : COLS * 2, (u, v, p) => {
    const t = (v - 0.5) * TAU, up = Math.cos(t), back = clamp((up + 0.42) * 2.6), f = (u * ROWS) % 1; scaleAt((v - 0.5) * COLS, u * ROWS, COLS);
    const r = mix(0.955, 1.02, u) - 0.1 * bell(u - 1, 0.045) + back * 0.062 * S.h + 0.13 * bell(t, 0.17) + (1 - back) * 0.03 * (smooth(0, 0.8, f) - smooth(0.88, 1, f)) + 0.03 * (cloud(Math.sin(t) * 1.7, up * 1.7, u * 1.4) - 0.5);
    p.set(Math.sin(t) * r, up * r * (up < 0 ? 0.86 : 1.02), 0.5 - u - 0.06 * smooth(0.8, 1, u) * tip(v) * back);
  }, (u, v, c) => {
    const t = (v - 0.5) * TAU, up = Math.cos(t), back = clamp((up + 0.42) * 2.6), x = Math.sin(t) * 2.4, y = up * 2.4, z = u * 3 + kind * 3, f = (u * ROWS) % 1;
    // die Flecken laufen über alle Ringe weiter: am Ende eines Rings steht schon das Muster des nächsten
    scaleAt((v - 0.5) * COLS, u * ROWS, COLS); skin(c, up, x, y, z); if (kind === RING_KINDS - 1) { skin(_d, up, x, y, z - RING_KINDS * 3); c.lerp(_d, smooth(0, 1, u)); }
    _c.copy(BELLY).multiplyScalar((0.5 + 0.5 * smooth(0, 0.35, f)) * (1 - 0.45 * smooth(0.88, 1, f)) * (0.72 + 0.4 * cloud(x * 1.4, y * 1.4, z * 1.4))).lerp(ALGE, 0.25 * smooth(0.55, 0.75, cloud(x + 9, y, z)));
    // im Schatten unter dem Schuppenrand des Vorderrings
    c.lerp(_c, 1 - back).multiplyScalar(0.7 + 0.3 * smooth(0.02, 0.2, u));
  });
});

/** Rückenkamm (Einheitsmaß): Fuß bei y = 0, Spitze bei y = 1 nach hinten geneigt; drei Strahlen, dazwischen Haut mit eingerissenem Hinterrand */
export const wyrmFin = (fine = true) => sharedGeo(`wyrm:fin:${+fine}`, () => sheet(fine ? 14 : 8, fine ? 28 : 16, (u, v, p) => {
  const t = v * TAU, rear = Math.max(0, -Math.cos(t)), w = 0.6 * (1 - u) ** 0.72 + 0.02, rip = rear * (0.14 * noise(u * 9, 3.3, 0) + 0.12 * Math.abs(Math.sin(u * 13)) * (1 - u));
  p.set(Math.sin(t) * 0.075 * (1 - u) ** 0.7 * (0.75 + 0.25 * Math.cos(t * 6)) + 0.02 * Math.sin(u * 7) * u, u, Math.cos(t) * w - u * u * 0.82 + 0.04 * Math.sin(u * 9) + rip);
}, (u, v, c) => {
  const t = v * TAU, rear = Math.max(0, -Math.cos(t)), vein = Math.abs(Math.cos(t * 3 + u * 2)) ** 6;
  c.copy(WEB).lerp(CORAL, clamp(0.25 * u + 0.75 * rear ** 2 * u)).lerp(HORN, 0.55 * vein).lerp(TIP, 0.5 * Math.max(0, Math.cos(t)) ** 8 * u).multiplyScalar((0.5 + 0.5 * smooth(0, 0.25, u)) * (0.75 + 0.45 * noise(u * 12, v * 14, 2)));
}));

/** Horn, Zahn oder Bartfaden entlang einer Bahn: läuft spitz zu, dunkel am Fuß, hell an der Spitze */
function spike(pts: readonly (readonly [number, number, number])[], r0: number, base: Color, tip: Color, nu = 10, nv = 8, ridge = 0, blend = 1.4): BufferGeometry {
  const curve = new CatmullRomCurve3(pts.map((q) => new Vector3(...q))), t = new Vector3(), a = new Vector3(), b = new Vector3(), o = new Vector3(), m = curve.getPoint(0.5), seed = pts[0][0] * 3.1 + pts[0][2];
  // eine feste Bezugsachse je Dorn (quer zur Gesamtrichtung), sonst verdreht sich der Querschnitt unterwegs
  curve.getPoint(1, t).sub(curve.getPoint(0, o)); const ref = Math.abs(t.y) > 0.7 * t.length() ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0);
  // Wachstumsringe: ungleichmäßig dicht, zur Spitze hin glatt
  const ring = (u: number) => (1 - 2 * Math.abs(Math.sin(u * 46 + 2.4 * Math.sin(u * 9 + seed)))) * (1 - u);
  const g = sheet(nu, nv, (u, v, p) => {
    curve.getPoint(u, o); curve.getTangent(u, t); a.crossVectors(ref, t).normalize(); b.crossVectors(t, a);
    const q = v * TAU, r = r0 * (1 - u) ** 0.75 * (1 + ridge * (ring(u) + 0.7 * Math.sin(q * 5 + u * 4))) + 0.004;
    p.copy(o).addScaledVector(a, Math.sin(q) * -r).addScaledVector(b, Math.cos(q) * r);
  }, (u, v, c) => { c.copy(base).lerp(tip, u ** blend).multiplyScalar((0.8 + (ridge ? 0.2 * ring(u) : 0)) * (0.8 + 0.4 * noise(u * 14 + seed, v * 5, 1)) * (0.55 + 0.45 * smooth(0, 0.12, u))); }, 0, m);
  // Horn und Zahnbein liegen in einem eigenen Netz: glatt poliert statt mit Hautnarben
  g.userData.bone = tip === TIP || tip === IVORY; return g;
}

/** Profil des Kopfes: Stützstellen [z, halbe Breite, oben, unten], weich verbunden */
type Row = readonly [number, number, number, number];
const SKULL: readonly Row[] = [[-3.6, 1.95, 1.9, -1.9], [-1.8, 2.9, 2.75, -2.0], [0.6, 3.35, 3.1, -1.05], [3, 2.7, 2.7, -0.4], [5.4, 1.95, 1.75, -0.3], [7.5, 1.72, 1.4, -0.42], [8.65, 1.32, 1.02, -0.5], [9.12, 0.88, 0.7, -0.44], [9.36, 0.1, 0.16, -0.22]];
const JAW: readonly Row[] = [[-1.5, 2.3, 0.4, -1.0], [0.8, 2.85, 0.12, -1.7], [3.6, 2.15, 0.05, -1.4], [6.2, 1.62, 0.1, -1.15], [7.7, 1.12, 0.14, -0.8], [8.3, 0.1, 0.05, -0.3]];
/** Lage des Kiefergelenks im Kopfraum */
export const JAW_HINGE = new Vector3(0, -1, 0.4);
/** Auge im Kopfraum (rechte Seite +x), Halbmesser und Blickachse */
export const WYRM_EYE = { x: 1.96, y: 1.12, z: 3.72, r: 0.6, ax: 0.88, ay: 0.12, az: 0.46 } as const;
function row(rows: readonly Row[], z: number): [number, number, number] {
  let i = 0; while (i < rows.length - 2 && z > rows[i + 1][0]) i++;
  const a = rows[i], b = rows[i + 1], k0 = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  // Hermite mit mittleren Steigungen: keine Knicke zwischen den Stützstellen
  const pa = rows[Math.max(0, i - 1)], pb = rows[Math.min(rows.length - 1, i + 2)], h = b[0] - a[0], k2 = k0 * k0, k3 = k2 * k0;
  const f = (n: 1 | 2 | 3) => (2 * k3 - 3 * k2 + 1) * a[n] + (k3 - 2 * k2 + k0) * h * ((b[n] - pa[n]) / (b[0] - pa[0])) + (3 * k2 - 2 * k3) * b[n] + (k3 - k2) * h * ((pb[n] - a[n]) / (pb[0] - a[0]));
  return [Math.max(0.05, f(1)), f(2), f(3)];
}

/** Punkt auf dem Schädel (t = Winkel von oben, z = Länge): Augenbrauen-Wulst mit Höckern, Augenhöhle, Nüstern, Jochbogen, Scheitelkamm */
export function skullPoint(z: number, t: number, out: Vector3): Vector3 {
  const [w, top, bot] = row(SKULL, z), s = Math.sin(t), c = Math.cos(t), side = Math.abs(t);
  const lift = 0.8 * bell(z - 3.3, 1.5) * bell(side - 0.74, 0.24) - 0.5 * bell(z - 3.7, 0.8) * bell(side - 1.2, 0.28) + 0.34 * bell(z - 7.9, 0.55) * bell(side - 0.55, 0.26) - 0.5 * bell(z - 8.12, 0.2) * bell(side - 0.66, 0.11)
    + 0.44 * bell(z - 0.4, 1.8) * bell(side - 1.5, 0.35) + (0.2 + 0.14 * Math.abs(Math.sin(z * 2.6))) * bell(t, 0.14) * bell(z - 1.5, 5)
    + 0.2 * Math.sin(z * 3.7) ** 2 * bell(side - 0.62, 0.1) * bell(z - 4.2, 3) - 0.16 * bell(z - 5.7, 1.1) * bell(side - 0.95, 0.3)
    - 0.13 * bell(t, 0.12) * bell(z - 8.9, 0.45) + 0.05 * Math.sin(z * 17 + side * 3) * bell(z - 8.75, 0.5) * bell(side - 1.05, 0.5);
  const k = 1 + lift / Math.max(1, w);
  return out.set(Math.sign(s) * Math.abs(s) ** 0.9 * w * k, c >= 0 ? c ** 0.88 * top * k : (-c) ** 0.55 * bot, z);
}
/** alte Hiebnarben auf der rechten Wange (0 … 1) */
const scar = (z: number, t: number) => { let m = 0; if (t > 0.5 && t < 1.5) for (let i = 0; i < 3; i++) m = Math.max(m, bell(t - 0.82 - (z - 1.4) * 0.17 - i * 0.13, 0.026) * smooth(-0.9 + i * 0.35, -0.1 + i * 0.35, z) * (1 - smooth(1.9 + i * 0.2, 2.6 + i * 0.2, z))); return m; };

function teeth(rows: readonly Row[], dir: 1 | -1, from: number, to: number, n: number, fine: boolean): BufferGeometry[] {
  const out: BufferGeometry[] = [], root = _d.copy(STAIN).lerp(GUM, 0.35).clone();
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    // jeder Zahn anders: Länge, Neigung, hier und da ein abgebrochener
    const e = hash(i, s, dir), j = hash(i + 40, s, dir) - 0.5, k = i / (n - 1), z = mix(from, to, k) + j * 0.12, [w, top, bot] = row(rows, z), fang = Math.max(bell(k - 0.92, 0.07), bell(k - 0.5, 0.07) * 0.8);
    const h = (0.42 + 0.42 * e + 1.2 * fang) * (e < 0.1 && fang < 0.2 ? 0.45 : 1), x = s * (w - 0.16), y = dir > 0 ? top - 0.1 : bot + 0.16;
    out.push(spike([[x, y - dir * 0.06, z], [x + s * (0.1 + 0.08 * j), y + dir * h * 0.55, z + 0.06], [x + s * (0.02 + 0.1 * j), y + dir * h, z - 0.24 * h]], 0.13 + 0.12 * fang + 0.03 * e, root, IVORY, fine ? 10 : 6, fine ? 10 : 7, 0, 0.5));
  }
  return out;
}

/** Seepocke: gerippter Kegel mit dunkler Öffnung, sitzt auf `at` in Richtung `n` */
function barnacle(at: Vector3, n: Vector3, r: number, fine: boolean): BufferGeometry {
  const a = new Vector3().crossVectors(n, Math.abs(n.y) > 0.8 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize(), b = new Vector3().crossVectors(n, a), o = at.clone();
  return sheet(fine ? 6 : 4, fine ? 12 : 7, (u, v, p) => {
    const t = v * TAU, out = Math.min(1, u * 1.6), q = u < 0.625 ? mix(1.15, 0.52, out ** 0.8) : mix(0.52, 0.3, (u - 0.625) / 0.375), h = u < 0.625 ? 0.85 * out ** 0.9 : mix(0.85, 0.3, (u - 0.625) / 0.375), g = r * q * (1 + 0.1 * Math.cos(t * 6));
    p.copy(o).addScaledVector(a, Math.sin(t) * g).addScaledVector(b, Math.cos(t) * g).addScaledVector(n, r * (h - 0.12));
  }, (u, v, c) => { c.copy(SHELL).multiplyScalar((u > 0.7 ? 0.16 : 0.62 + 0.4 * u) * (0.86 + 0.14 * Math.cos(v * TAU * 6))); }, 0, o);
}
/** Seepocken in Nestern auf Schädel oder Kiefer: `spots` = [z, Winkel, Streuung, Anzahl] */
function crust(spots: readonly (readonly [number, number, number, number])[], at: (z: number, t: number, out: Vector3) => Vector3, fine: boolean): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  spots.forEach(([z, t, d, n], g) => {
    for (let i = 0; i < n; i++) {
      const zz = z + (hash(i, g, 1) - 0.5) * d * 2, tt = t + (hash(i, g, 2) - 0.5) * d * 0.7, p = at(zz, tt, new Vector3()); at(zz + 0.05, tt, _q).sub(p); at(zz, tt + 0.03, _r).sub(p);
      const nn = _q.clone().cross(_r).normalize(); if (nn.dot(_p.set(p.x, p.y, 0)) < 0) nn.negate();
      out.push(barnacle(p, nn, 0.06 + 0.15 * hash(i, g, 3) ** 2, fine));
    }
  });
  return out;
}

/** Schädel mit Oberkiefer, Gaumen, Lidern, Zähnen, Hornkranz, Bartfäden und Seepocken (in Teilschritten: jeder Schritt liefert fertige Teile) */
/** Augenhöhle: ein weicher Wulst trägt das Lid, über dem Auge als schwere Braue – sonst säße das Auge wie eine Kugel auf der Haut */
const socket = (p: Vector3) => { const d = Math.hypot(Math.abs(p.x) - WYRM_EYE.x, p.y - WYRM_EYE.y, p.z - WYRM_EYE.z); return (0.2 + 0.26 * smooth(0, 0.7, p.y - WYRM_EYE.y)) * bell(d - 0.82, 0.34); };
/** Maulschleimhaut vom Rest einer Haut trennen (`inside` nach der Spalte des Gitters): eigenes Netz mit glattem, nassem Material, Normalen und Naht bleiben */
function* cutMaw(g: BufferGeometry, nv: number, inside: (v: number) => boolean): Generator<void, BufferGeometry[]> {
  const w = nv + 1, idx = g.index!.array, sets: [number[], number[]] = [[], []], col = Array.from({ length: w }, (_, j) => inside(j / nv));
  for (let k = 0; k < idx.length; k += 3) { const maw = col[idx[k] % w] && col[idx[k + 1] % w] && col[idx[k + 2] % w]; sets[+maw].push(idx[k], idx[k + 1], idx[k + 2]); }
  const out: BufferGeometry[] = [];
  for (const m of [0, 1]) {
    yield; const at = new Int32Array(g.getAttribute('position').count).fill(-1), from: number[] = [], ix = sets[m].map((i) => (at[i] < 0 ? (at[i] = from.push(i) - 1) : at[i])), o = new BufferGeometry();
    for (const name of ['position', 'color', 'normal']) { const src = g.getAttribute(name).array, a = new Float32Array(from.length * 3); from.forEach((i, q) => { for (let c = 0; c < 3; c++) a[q * 3 + c] = src[i * 3 + c]; }); o.setAttribute(name, new BufferAttribute(a, 3)); }
    o.setIndex(ix); o.userData.maw = !!m; out.push(o);
  }
  g.dispose(); return out;
}
function* skullParts(fine: boolean): Generator<BufferGeometry[] | void> {
  const z0 = SKULL[0][0], z1 = SKULL[SKULL.length - 1][0], COLS = 30, ROWS = 18;
  // zur Schnauze hin werden die Schuppenreihen enger (kleine Schuppen vorn, große im Nacken)
  const at = (u: number) => z1 - (z1 - z0) * u ** 1.3;
  /** wie stark die Schuppen hier auftragen: glatt an Lippen, Lidern und Nasenspitze */
  const amp = (z: number, t: number) => clamp((Math.cos(t) + 0.16) * 5) * clamp((z1 - z - 0.12) / 1.1) * (1 - 0.75 * bell(z - 3.72, 0.8) * bell(Math.abs(t) - 1.16, 0.3));
  // Gitter auf die Schuppen abgestimmt (ganze Punkte je Schuppe): jede bekommt dieselbe saubere Form
  const hide = yield* sheetSteps(ROWS * (fine ? 9 : 4), COLS * (fine ? 8 : 4), (u, v, p) => {
    const z = at(u), t = (v - 0.5) * TAU, side = Math.abs(t); skullPoint(z, t, p); if (u === 0) { p.set(0, -0.02, z1 + 0.03); return; }
    scaleAt((v - 0.5) * COLS, u * ROWS, COLS);
    const low = Math.cos(t) < -0.12, l = Math.hypot(p.x, p.y) || 1;
    const s = low ? 0.05 * Math.sin(z * 8.5 + 1.6 * Math.cos(t * 2)) * clamp((z1 - z) / 2) * clamp(z - 0.2)
      : 0.13 * S.h * amp(z, t) + 0.035 * Math.sin(z * 11 + side * 7) * bell(z - 0.9, 1) * bell(side - 1.42, 0.26) - 0.06 * scar(z, t) + 0.1 * (cloud(p.x * 0.9, p.y * 0.9, z * 0.9) - 0.5) + socket(p);
    p.x += (p.x / l) * s; p.y += (p.y / l) * s;
  }, (u, v, c) => {
    const z = at(u), t = (v - 0.5) * TAU, up = Math.cos(t), side = Math.abs(t); skullPoint(z, t, _p);
    if (up < -0.12) {
      const rug = 0.5 + 0.5 * Math.sin(z * 8.5 + 1.6 * Math.cos(t * 2)), deep = smooth(-0.5, 5, z);
      c.copy(z > 0.4 ? MAW : BELLY).lerp(GUM, z > 0.4 ? 0.55 * rug + 0.35 * bell(up + 0.2, 0.12) : 0).multiplyScalar(z > 0.4 ? (0.22 + 0.6 * deep) * (0.75 + 0.35 * cloud(_p.x * 2, 0, z * 2)) : 0.5);
      return;
    }
    scaleAt((v - 0.5) * COLS, u * ROWS, COLS); const k = amp(z, t); S.sh = mix(1, S.sh, k); S.rim *= k; S.id = mix(0.55, S.id, 0.35 + 0.65 * k);
    skin(c, up * 0.9 + 0.12 * bell(z - 7, 2), _p.x, _p.y, z);
    // Lippe und Wange heller, Augenhöhle und Nüstern dunkel, Narben fleischfarben
    c.lerp(_c.copy(BELLY).multiplyScalar(0.62 + 0.3 * cloud(_p.x * 2, _p.y * 2, z * 2)), 0.62 * bell(up + 0.02, 0.2)).lerp(GUM, 0.7 * smooth(-0.02, -0.1, up) * clamp(z));
    c.multiplyScalar((1 - 0.6 * bell(z - 3.7, 0.62) * bell(side - 1.2, 0.24)) * (1 - 0.88 * bell(z - 8.12, 0.19) * bell(side - 0.66, 0.12))).lerp(SCAR, 0.75 * scar(z, t));
    c.lerp(_c.copy(BACK).lerp(BELLY, 0.45 * smooth(0.3, -0.3, _p.y)).multiplyScalar(0.7 + 0.5 * cloud(_p.x * 3, _p.y * 3, z * 3)), smooth(8.9, 9.3, z));
  });
  yield; yield yield* cutMaw(hide, COLS * (fine ? 8 : 4), (v) => Math.cos((v - 0.5) * TAU) < -0.12);
  const P = fine ? 1 : 0.6, n = (k: number) => Math.round(k * P), parts: BufferGeometry[] = [];
  parts.push(...teeth(SKULL, -1, 1.9, 8.75, 14, fine));
  yield parts.splice(0);
  for (const s of [-1, 1]) {
    parts.push(spike([[s * 1.3, 1.5, 0], [s * 2.9, 3.9, -3.4], [s * 3.7, 4.9, -7], [s * 3.1, 6.4, -10.4]], 0.72, HORN, TIP, n(90), n(20), 0.05));
    parts.push(spike([[s * 1.9, 0.9, -0.2], [s * 4.4, 1.5, -3], [s * 5.6, 1.1, -5.8], [s * 5.7, 1.9, -8]], 0.48, HORN, TIP, n(70), n(16), 0.05));
    parts.push(spike([[s * 1.35, 1.9, 3.1], [s * 2.3, 3.7, 1.9], [s * 2.8, 5.3, -0.2]], 0.36, HORN, TIP, n(48), n(14), 0.04));
    parts.push(spike([[s * 0.75, 0.8, 7], [s * 1.2, 2.1, 6.2], [s * 1.35, 2.9, 5.0]], 0.2, HORN, TIP, n(24), n(12), 0.04));
    // Hautfransen entlang der Wange
    for (let i = 0; i < 7; i++) { const z = 2.4 - i * 0.62, q = skullPoint(z, s * (1.44 + 0.05 * (i % 2)), new Vector3()), L = 0.5 + 0.5 * hash(i, s, 5); parts.push(spike([[q.x * 0.97, q.y, z], [q.x + s * 0.34 * L, q.y - 0.12, z - 0.5 * L], [q.x + s * 0.42 * L, q.y - 0.36 * L, z - 1.15 * L]], 0.13, FLANK, CORAL, n(12), n(8))); }
    // Bartfäden: lang, geschwungen, dünn auslaufend
    parts.push(spike([[s * 0.8, 0.1, 7.8], [s * 2.2, -0.2, 8.5], [s * 3.6, -1.2, 8.1], [s * 4.5, -2.6, 6.4], [s * 4.8, -3.4, 3.6], [s * 5.3, -3.3, 1.2], [s * 6.0, -2.7, -1]], 0.12, FLANK, CORAL, n(90), n(10)));
    for (let r = 0; r < 5; r++) { const a = mix(1.25, -0.85, r / 4), L = (r === 0 || r === 4 ? 4.4 : 5.9), q = (k: number): [number, number, number] => [s * (2.0 + Math.cos(a) * L * k), Math.sin(a) * (1.4 + L * k), -1.9 - 1.9 * k - 1.1 * k * k]; parts.push(spike([q(0), q(0.35), q(0.7), q(1.05)], 0.2, HORN, TIP, n(30), n(10), 0.04)); }
    // Lider: ein Hautwulst um das Auge mit mandelförmiger Öffnung, oben schwer überhängend
    const E = WYRM_EYE, axis = new Vector3(s * E.ax, E.ay, E.az).normalize(), side = new Vector3().crossVectors(new Vector3(0, 1, 0), axis).normalize(), upv = new Vector3().crossVectors(axis, side), o = new Vector3(s * E.x, E.y, E.z);
    parts.push(sheet(n(16), n(56), (u, v, p) => {
      const f = v * TAU, th = mix(lidRim(f), 1.95, u), r = E.r * (1.03 + 0.1 * smooth(0, 0.16, u) - 0.022 * Math.sin(u * 34 + Math.sin(f * 3)) * (1 - u) - 0.3 * smooth(0.4, 1, u) + 0.2 * Math.max(0, Math.sin(f)) * bell(u - 0.3, 0.22));
      p.copy(o).addScaledVector(axis, Math.cos(th) * r).addScaledVector(side, Math.sin(th) * Math.cos(f) * r).addScaledVector(upv, Math.sin(th) * Math.sin(f) * r);
    }, (u, v, c) => { S.sh = 1; S.rim = 0; S.id = 0.4; skin(c, 0.35 + 0.4 * Math.sin(v * TAU), Math.cos(v * TAU) * 3, Math.sin(v * TAU) * 3, u * 4); c.multiplyScalar(0.82 + 0.2 * Math.sin(u * 30)).lerp(_c.copy(GUM).multiplyScalar(0.35), 1 - smooth(0.02, 0.14, u)); }, 0, o));
  }
  yield parts.splice(0);
  yield crust([[-1.6, 0.35, 0.8, 16], [1.2, -0.75, 0.7, 14], [6.6, 0.3, 0.6, 10], [-0.4, 1.25, 0.6, 12], [7.3, -0.9, 0.35, 7]], skullPoint, fine);
}
const join = (parts: BufferGeometry[]) => { const g = mergeGeometries(parts, false)!; for (const q of parts) q.dispose(); return g; };
/** Haut (bone = false) oder Horn und Zähne (bone = true) aus den Einzelteilen; `maw` = Gaumen, Zungenbett und Zunge */
const pick = (parts: BufferGeometry[], bone: boolean) => join(parts.filter((p) => !!p.userData.bone === bone && !p.userData.maw));
const maws = (parts: BufferGeometry[]) => join(parts.filter((p) => p.userData.maw));
export const wyrmPalate = (fine = true) => sharedGeo(`wyrm:palate:${+fine}`, () => maws([...skullParts(fine)].flatMap((p) => p ?? [])));
export const wyrmTongue = (fine = true) => sharedGeo(`wyrm:tongue:${+fine}`, () => { const g = jawSteps(fine); for (;;) { const r = g.next(); if (r.done) return maws(r.value); } });
export const wyrmSkull = (fine = true, bone = false) => sharedGeo(`wyrm:skull:${+fine}:${+bone}`, () => pick([...skullParts(fine)].flatMap((p) => p ?? []), bone));

/** Kragenflossen (eigenes Netz: die Haut leuchtet im Gegenlicht durch): Haut zwischen fünf Strahlen, geäderte Falten, Rand gefranst und an drei Stellen eingerissen */
export const wyrmFrill = (fine = true) => sharedGeo(`wyrm:frill:${+fine}`, () => { const g = frillSteps(fine); for (;;) { const r = g.next(); if (r.done) return r.value; } });
function* frillSteps(fine: boolean): Generator<void, BufferGeometry> {
  const parts: BufferGeometry[] = [];
  for (const s of [-1, 1]) for (const face of [1, -1]) parts.push(yield* sheetSteps(fine ? 24 : 10, fine ? 112 : 40, (u, v, p) => {
    const a = mix(1.25, -0.85, v), ray = Math.abs(Math.cos(v * Math.PI * 4)), rip = (s > 0 ? [0.17, 0.62, 0.86] : [0.33, 0.41, 0.72]).reduce((m, q, i) => m + [1.7, 0.9, 1.3][i] * bell(v - q, 0.011), 0);
    const len = 5.4 * (0.7 + 0.3 * ray ** 0.8) * (0.72 + 0.28 * Math.sin(v * Math.PI)) - 0.5 * noise(v * 46, s * 3, 1) - 0.25 * noise(v * 110, s * 5, 2) - rip, k = u * u * 0.25 + u * 0.75;
    p.set(s * (2.0 + Math.cos(a) * len * k), Math.sin(a) * (1.4 + len * k), -1.9 - 1.9 * k - 1.1 * k * k + (0.2 * Math.sin(v * 46) + 0.12 * Math.sin(v * 83 + 1)) * k * (1 - ray ** 4) + face * (0.02 + 0.1 * ray ** 10) * (1 - u * 0.9));
  }, (u, v, c) => {
    const ray = Math.abs(Math.cos(v * Math.PI * 4)) ** 14, vein = Math.max(bell(Math.sin(v * 88 + u * 5), 0.14), 0.7 * bell(Math.sin(v * 170 - u * 9), 0.12)) * smooth(0.05, 0.3, u);
    c.copy(WEB).lerp(CORAL, smooth(0.25, 1, u) * (0.65 + 0.35 * cloud(v * 9, u * 5, s))).lerp(MAW, 0.65 * vein).lerp(HORN, ray * 0.7).multiplyScalar(1.3 * (0.5 + 0.5 * smooth(0, 0.3, u)) * (0.72 + 0.5 * cloud(v * 24, u * 12, s + 4)));
  }, face));
  return join(parts);
}

/** Unterkiefer mit Zunge, Zähnen, Kinnstacheln und Seepocken (Ursprung = Kiefergelenk) */
export const wyrmJaw = (fine = true, bone = false) => sharedGeo(`wyrm:jaw:${+fine}:${+bone}`, () => { const g = jawSteps(fine); for (;;) { const r = g.next(); if (r.done) return pick(r.value, bone); } });
function* jawSteps(fine: boolean): Generator<void, BufferGeometry[]> {
  const z0 = JAW[0][0], z1 = JAW[JAW.length - 1][0], parts: BufferGeometry[] = [], P = fine ? 1 : 0.6, n = (k: number) => Math.round(k * P), COLS = 24, ROWS = 13, ROW = ROWS / (z1 - z0);
  const shape = (z: number, t: number, p: Vector3) => {
    const [w, top, bot] = row(JAW, z), c = Math.cos(t), s = Math.sin(t);
    // oben eine Mulde (Zungenbett) mit hochstehenden Kieferrändern
    return p.set(Math.sign(s) * Math.abs(s) ** 0.8 * w, c >= 0 ? top + 0.28 * bell(Math.abs(t) - 1.25, 0.3) - 0.35 * bell(t, 0.7) * Math.min(1, (z1 - z) / 2) : (-c) ** 0.8 * bot, z);
  };
  const hide = yield* sheetSteps(ROWS * (fine ? 8 : 4), COLS * (fine ? 6 : 4), (u, v, p) => {
    const z = mix(z1, z0, u), t = (v - 0.5) * TAU, c = Math.cos(t); if (u === 0) { p.set(0, -0.15, z1 + 0.04); return; }
    shape(z, t, p); if (c > 0.12) return;
    scaleAt((v - 0.5) * COLS, (z1 - z) * ROW, COLS); const l = Math.hypot(p.x, p.y) || 1, s = 0.095 * S.h * clamp((0.12 - c) * 4) * clamp((z1 - z) / 1.4) + 0.08 * (cloud(p.x, p.y, z) - 0.5); p.x += (p.x / l) * s; p.y += (p.y / l) * s;
  }, (u, v, c) => {
    const z = mix(z1, z0, u), t = (v - 0.5) * TAU, up = Math.cos(t); shape(z, t, _p);
    if (up > 0.2) { c.copy(MAW).lerp(GUM, bell(up - 0.3, 0.2) + 0.3 * cloud(_p.x * 3, 0, z * 3)).multiplyScalar(0.35 + 0.65 * smooth(-1, 4, z)); return; }
    scaleAt((v - 0.5) * COLS, (z1 - z) * ROW, COLS); skin(c, 0.25 - 0.6 * Math.max(0, -up), _p.x, _p.y, z);
    c.lerp(_c.copy(BELLY).multiplyScalar(S.sh * (0.6 + 0.45 * cloud(_p.x * 1.6, _p.y * 1.6, z * 1.6))), clamp(-up * 1.5 - 0.15)).lerp(GUM, 0.7 * smooth(0.06, 0.18, up));
  });
  yield; parts.push(...(yield* cutMaw(hide, COLS * (fine ? 6 : 4), (v) => Math.cos((v - 0.5) * TAU) > 0.2)));
  const tongue = sheet(n(30), n(22), (u, v, p) => { const t = v * TAU, z = mix(6.5, 0, u), w = 0.72 * Math.sin(Math.min(1, u * 3 + 0.05) * Math.PI / 2); p.set(Math.sin(t) * w, 0.12 + Math.cos(t) * 0.24 * (w / 0.72) + 0.32 * bell(z - 5.4, 1.2) - 0.09 * bell(Math.sin(t), 0.3) * Math.max(0, Math.cos(t)), z); },
    (u, v, c) => { c.copy(GUM).multiplyScalar((0.45 + 0.6 * (1 - u)) * (0.75 + 0.5 * noise(u * 40, v * 24, 3)) * (1 - 0.35 * bell(Math.sin(v * TAU), 0.2))); });
  tongue.userData.maw = true; parts.push(tongue);
  parts.push(...teeth(JAW, 1, 1.4, 7.7, 13, fine));
  for (const s of [-1, 1]) {
    parts.push(spike([[s * 1.7, -0.6, 0.9], [s * 2.9, -1.35, -0.7], [s * 3.9, -2.0, -2.1], [s * 4.4, -2.3, -4]], 0.4, HORN, TIP, n(40), n(14), 0.05));
    parts.push(spike([[s * 1.5, -1.1, 4.4], [s * 1.9, -2.1, 3.6], [s * 2, -2.8, 2.3]], 0.22, HORN, TIP, n(28), n(12), 0.04));
    parts.push(spike([[s * 0.8, -0.85, 6.8], [s * 0.95, -1.7, 6.3], [s * 0.95, -2.3, 5.4]], 0.17, HORN, TIP, n(24), n(12), 0.04));
    // kurze Hautfransen am Kinn
    for (let i = 0; i < 5; i++) { const z = 6.2 - i * 1.15, [w, , bot] = row(JAW, z), L = 0.35 + 0.5 * hash(i, s, 8); parts.push(spike([[s * w * 0.55, bot * 0.82, z], [s * w * 0.6, bot * 0.9 - 0.3 * L, z - 0.2 * L], [s * w * 0.58, bot * 0.9 - 0.75 * L, z - 0.75 * L]], 0.1, FLANK, CORAL, n(12), n(8))); }
  }
  yield;
  parts.push(...crust([[1.6, 1.95, 0.7, 12], [4.6, -2.0, 0.6, 10]], shape, fine));
  yield; return parts;
}

/** Lidöffnung (Mandelform): Winkel vom Blick aus je Richtung */
function lidRim(f: number): number { const sn = Math.sin(f); return sn > 0 ? mix(1.08, 0.36, sn ** 0.7) : mix(1.08, 0.5, (-sn) ** 0.7); }
/** Augapfel (Einheitsmaß, Blick nach +z): Faserkranz der Iris, dunkler Rand */
export const wyrmEye = () => sharedGeo('wyrm:eye', () => sheet(26, 72, (u, v, p) => { const th = u ** 1.2 * Math.PI, f = v * TAU; p.set(Math.sin(th) * Math.cos(f), Math.sin(th) * Math.sin(f), Math.cos(th)); }, (u, v, c) => {
  const th = u ** 1.2 * Math.PI, fib = 0.55 + 0.45 * noise(v * 58, th * 2.2, 0) * (0.6 + 0.8 * noise(v * 23, th * 7, 4));
  c.setRGB(1, 0.62, 0.16).lerp(_c.setRGB(0.7, 0.2, 0.03), smooth(0.35, 0.72, th)).multiplyScalar(fib * (1.25 - 0.5 * th)).lerp(_c.setRGB(0.03, 0.012, 0.006), smooth(0.74, 0.86, th));
}));
/** Dunkles auf der Augenoberfläche: Schlitzpupille, Rand der Iris mit nach innen laufenden Fasern, Schatten unter dem Oberlid */
export const wyrmSlit = () => sharedGeo('wyrm:slit', () => join([wyrmPupil(), sheet(3, 336, (u, v, p) => {
  const f = v * TAU, i = Math.floor(v * 84), tri = 1 - Math.abs((v * 84) % 1 - 0.5) * 2, ray = tri * (0.06 + 0.3 * hash(i % 84, 3, 1) ** 2), th = mix(Math.min(0.84 - ray, lidRim(f) - 0.05 - 0.5 * ray * Math.max(0, Math.sin(f))), 1.5, u ** 1.5);
  p.set(Math.sin(th) * Math.cos(f), Math.sin(th) * Math.sin(f), Math.cos(th)).multiplyScalar(1.004);
}, (_u, _v, c) => { c.setRGB(1, 1, 1); }, 1)]));
/** Lichtpunkt der nassen Hornhaut */
export const wyrmGlint = () => sharedGeo('wyrm:glint', () => sheet(3, 18, (u, v, p) => { const f = v * TAU, x = 0.17 + Math.cos(f) * 0.055 * u, y = 0.2 + Math.sin(f) * 0.075 * u; p.set(x, y, Math.sqrt(1 - x * x - y * y)).multiplyScalar(1.012); }, (_u, _v, c) => { c.setRGB(1, 1, 1); }, 1));
const wyrmPupil = () => (sheet(16, 6, (u, v, p) => { const b = mix(-0.62, 0.62, u), a = (v - 0.5) * 2 * (0.012 + 0.1 * Math.max(0, 1 - (b / 0.62) ** 2) ** 0.8); p.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(1.006); }, (_u, _v, c) => { c.setRGB(1, 1, 1); }, 1));

/** Leuchtorgane eines Rings: eine Reihe von fünf Perlen entlang der Flanke, nach hinten kleiner (Einheitsmaß, Achse z) */
export const wyrmPearls = () => sharedGeo('wyrm:pearls', () => join([0, 1, 2, 3, 4].map((i) => { const r = 0.42 - i * 0.065, o = new Vector3(0, 0.25 * Math.sin(i * 1.4), 0.95 - i * 0.62); return sheet(7, 10, (u, v, p) => { const th = u * Math.PI, f = v * TAU; p.set(Math.sin(th) * Math.cos(f) * r, Math.sin(th) * Math.sin(f) * r, Math.cos(th) * r).add(o); }, (_u, _v, c) => { c.setRGB(1, 1, 1); }, 0, o); })));

/** Alle Formen in Teilschritten rechnen (das Auftauchen soll kein Bild anhalten); danach liegen sie im gemeinsamen Speicher */
export function* wyrmSteps(fine: boolean): Generator<void> {
  for (let k = 0; k < RING_KINDS; k++) { wyrmRing(fine, k); yield; }
  wyrmFin(fine); wyrmSlit(); wyrmGlint(); yield; wyrmEye(); wyrmPearls(); yield;
  const frill = yield* frillSteps(fine); sharedGeo(`wyrm:frill:${+fine}`, () => frill); yield;
  const jaw = yield* jawSteps(fine); sharedGeo(`wyrm:tongue:${+fine}`, () => maws(jaw)); yield; for (const b of [true, false]) sharedGeo(`wyrm:jaw:${+fine}:${+b}`, () => pick(jaw, b)); yield;
  const parts: BufferGeometry[] = []; for (const p of skullParts(fine)) { if (p) parts.push(...p); yield; }
  sharedGeo(`wyrm:palate:${+fine}`, () => maws(parts)); yield; sharedGeo(`wyrm:skull:${+fine}:1`, () => pick(parts, true)); yield;
  sharedGeo(`wyrm:skull:${+fine}:0`, () => pick(parts, false));
}
