import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Vector4 } from 'three';
import { fogUniforms } from '../render/atmosphere';
import { lampLight } from '../render/lamps';

/**
 * Update 6.0 – Mantelmöwe (vorher zwölf flache Dreiecke, die nachts weiß leuchteten). Ein glattes Netz mit ZWEI Haltungen je Eckpunkt: Flug
 * (`position`) und Sitzen (`aFold`: Rumpf aufgerichtet, Hals gehoben, Flügel an die Flanke gelegt, Beine unten). Die Grafikkarte rechnet den
 * Flügelschlag mit zwei Gelenken (Schulter, Handgelenk), das Gefieder je Bildpunkt (Schwungfedern, weißer Saum, schwarze Spitzen mit weißen Spiegeln)
 * und das Licht aus Sonne/Mond und Himmel. Ein Programm für alle Schwärme.
 * `aFlap` je Möwe: x = Phase des Schlags, y = Stärke 0 … 1 (0 gleitet); negativ = Flügel angelegt (−1 sitzt). Der Ursprung liegt im Flug in der
 * Körpermitte, im Sitzen zwischen den Füßen. Vorn = +z, Maße in Metern (Spannweite 1,72, Länge 0,86).
 */
type V3 = readonly [number, number, number];
const WHITE: V3 = [0.84, 0.85, 0.84], MANTLE: V3 = [0.222, 0.24, 0.262], BILL: V3 = [0.86, 0.5, 0.05], RED: V3 = [0.62, 0.05, 0.02], LEG: V3 = [0.72, 0.42, 0.33];
const BODY = 0, WING = 1, TAIL = 2, HORN = 3;

/** Stützen des Körpers: Lage im Flug (z, y), halbe Breite, halbe Höhe, Lage im Sitzen (z, y) */
const KEYS: readonly (readonly [number, number, number, number, number, number])[] = [
  [-0.3, 0.012, 0.02, 0.012, -0.272, 0.112], [-0.262, 0.009, 0.036, 0.024, -0.238, 0.12], [-0.22, 0.004, 0.05, 0.037, -0.203, 0.128], [-0.17, 0, 0.063, 0.049, -0.16, 0.137],
  [-0.12, -0.004, 0.073, 0.059, -0.115, 0.146], [-0.06, -0.009, 0.082, 0.068, -0.058, 0.156], [0, -0.012, 0.087, 0.074, 0, 0.168], [0.055, -0.012, 0.087, 0.0755, 0.048, 0.181],
  [0.105, -0.009, 0.082, 0.073, 0.088, 0.196], [0.15, -0.002, 0.073, 0.066, 0.118, 0.215], [0.19, 0.006, 0.062, 0.058, 0.139, 0.237], [0.23, 0.015, 0.051, 0.05, 0.153, 0.262],
  [0.262, 0.023, 0.0445, 0.0445, 0.163, 0.286], [0.29, 0.029, 0.0435, 0.043, 0.174, 0.306], [0.315, 0.033, 0.0435, 0.043, 0.19, 0.32], [0.336, 0.0345, 0.0405, 0.0395, 0.209, 0.327],
  [0.353, 0.034, 0.0335, 0.0335, 0.2255, 0.328], [0.365, 0.032, 0.0245, 0.0255, 0.2375, 0.326], [0.372, 0.0297, 0.0135, 0.0165, 0.2445, 0.3237], [0.3765, 0.0285, 0.005, 0.007, 0.249, 0.3225],
];
/** Schnabel: z, y, halbe Breite, halbe Höhe (Versatz zum Kopfende, in beiden Haltungen gleich) */
const BEAK: readonly (readonly [number, number, number, number])[] = [[0.357, 0.0295, 0.013, 0.0165], [0.37, 0.0285, 0.0115, 0.0148], [0.384, 0.0272, 0.0092, 0.0124], [0.4, 0.0262, 0.0074, 0.0108], [0.417, 0.0246, 0.0062, 0.0108], [0.431, 0.0216, 0.005, 0.0088], [0.4405, 0.0174, 0.0034, 0.0056], [0.445, 0.0135, 0.0012, 0.0018]];
/** Umriss des Flügels: Abstand von der Mitte, Vorderkante z, Hinterkante z */
const PLAN: readonly V3[] = [[0.03, 0.112, -0.096], [0.15, 0.147, -0.086], [0.27, 0.176, -0.07], [0.37, 0.186, -0.06], [0.47, 0.17, -0.06], [0.58, 0.124, -0.078], [0.69, 0.058, -0.106], [0.77, -0.006, -0.128], [0.83, -0.068, -0.142], [0.86, -0.112, -0.136]];
export const GULL = { span: 0.86, root: 0.03, wrist: 0.37, feet: 0 } as const;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const sst = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** glatte Kurve (Catmull-Rom) durch Stützen, Schlüssel in Spalte 0 */
function curve(tab: readonly (readonly number[])[], col: number, x: number): number {
  let i = 0;
  while (i < tab.length - 2 && x > tab[i + 1][0]) i++;
  const a = tab[Math.max(0, i - 1)], b = tab[i], c = tab[i + 1], d = tab[Math.min(tab.length - 1, i + 2)], t = Math.min(1, Math.max(0, (x - b[0]) / (c[0] - b[0]))), h = c[0] - b[0];
  const m0 = ((c[col] - a[col]) / Math.max(1e-6, c[0] - a[0])) * h, m1 = ((d[col] - b[col]) / Math.max(1e-6, d[0] - b[0])) * h, t2 = t * t, t3 = t2 * t;
  return b[col] * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + c[col] * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
}

/** Stützen des Körpers mit einer glatten Zwischenreihe, am Kopf mit dreien (keine Kanten im Umriss) */
const SPINE: readonly (readonly number[])[] = KEYS.flatMap((k, i): number[][] => {
  if (i === KEYS.length - 1) return [[...k]];
  const m = k[0] > 0.18 ? 3 : 2;
  return Array.from({ length: m }, (_, j) => { const z = mix(k[0], KEYS[i + 1][0], j / m); return [z, ...[1, 2, 3, 4, 5].map((c) => (j ? curve(KEYS, c, z) : k[c]))]; });
});

let base: BufferGeometry | null = null;
function build(): BufferGeometry {
  const P: number[] = [], F: number[] = [], C: number[] = [], G: number[] = [], I: number[] = [];
  const put = (p: V3, f: V3, c: V3, part: number, s: number, t: number, side: number) => { P.push(...p); F.push(...f); C.push(...c); G.push(part, s, t, side); return P.length / 3 - 1; };
  /** Gitter aus Reihen gleicher Länge verbinden; `ring` schließt jede Reihe */
  const grid = (at: number, rows: number, cols: number, ring: boolean, flip: boolean) => {
    for (let r = 0; r < rows - 1; r++) for (let q = 0; q < (ring ? cols : cols - 1); q++) {
      const a = at + r * cols + q, b = at + r * cols + ((q + 1) % cols), c = a + cols, d = b + cols;
      if (flip) I.push(a, c, b, b, c, d); else I.push(a, b, c, b, d, c);
    }
  };
  // ---- Rumpf, Hals und Kopf
  const SEG = 26, n = SPINE.length;
  for (let i = 0; i < n; i++) {
    const [z, y, rx, ry, sz, sy] = SPINE[i], a = SPINE[Math.max(0, i - 1)], b = SPINE[Math.min(n - 1, i + 1)], dz = b[4] - a[4], dy = b[5] - a[5], l = Math.hypot(dz, dy), tz = dz / l, ty = dy / l;
    for (let q = 0; q < SEG; q++) {
      const w = (q / SEG) * Math.PI * 2, x = Math.sin(w) * rx, h = Math.cos(w) * ry * (Math.cos(w) < 0 ? 1.06 : 1);
      // Mantel: grauer Rücken zwischen den Flügeln, sonst weiß; Kopf reinweiß
      const back = sst(0.35, 0.72, Math.cos(w)) * sst(-0.21, -0.15, z) * sst(0.185, 0.13, z);
      // Winkel gespiegelt (0 oben … 1 unten): das Gefieder läuft ohne Naht herum
      put([x, y + h, z], [x, sy + h * tz, sz - h * ty], [mix(WHITE[0], MANTLE[0], back), mix(WHITE[1], MANTLE[1], back), mix(WHITE[2], MANTLE[2], back)], BODY, 1 - Math.abs(1 - (2 * q) / SEG), z, back);
    }
  }
  grid(0, n, SEG, true, true);
  { const o = put([0, 0.012, -0.306], [0, 0.111, -0.278], WHITE, BODY, 0, -0.3, 0); for (let q = 0; q < SEG; q++) I.push(o, q, (q + 1) % SEG); }
  // ---- Schnabel (Haken, roter Fleck am Unterschnabel)
  const HY = SPINE[n - 1][5] - SPINE[n - 1][1], HZ = SPINE[n - 1][4] - SPINE[n - 1][0], BS = 10, bAt = P.length / 3;
  for (const [z, y, rx, ry] of BEAK) for (let q = 0; q < BS; q++) {
    const w = (q / BS) * Math.PI * 2, x = Math.sin(w) * rx, h = Math.cos(w) * ry, r = sst(0.0125, 0.004, Math.abs(z - 0.42)) * sst(-0.05, -0.75, Math.cos(w));
    put([x, y + h, z], [x, y + h + HY, z + HZ], [mix(BILL[0], RED[0], r), mix(BILL[1], RED[1], r), mix(BILL[2], RED[2], r)], HORN, q / BS, z, 0);
  }
  grid(bAt, BEAK.length, BS, true, true);
  // ---- Augen: gewölbt, heller Ring, dunkle Pupille, schmaler roter Lidrand
  for (const sg of [1, -1]) {
    const c: V3 = [sg * 0.0388, 0.0432, 0.334], at = P.length / 3, E = 10;
    const RINGS: readonly (readonly [number, number, V3])[] = [[0.0074, 0, [0.3, 0.08, 0.05]], [0.0063, 0.0014, [0.6, 0.5, 0.22]], [0.0044, 0.0026, [0.6, 0.5, 0.22]], [0.0041, 0.0027, [0.008, 0.008, 0.008]], [0.0001, 0.0034, [0.008, 0.008, 0.008]]];
    for (const [r, out, col] of RINGS) for (let q = 0; q < E; q++) {
      const w = (q / E) * Math.PI * 2, x = c[0] + sg * out, y = c[1] + Math.cos(w) * r, z = c[2] + Math.sin(w) * r;
      put([x, y, z], [x, y + HY, z + HZ], col, HORN, 0.5, 0, 1);
    }
    grid(at, RINGS.length, E, true, sg < 0);
  }
  // ---- Stoß (Schwanz): Fächer aus einer Lage, im Sitzen schmal und gerade
  const TC = 15, TR = 5, tAt = P.length / 3;
  for (let r = 0; r < TR; r++) for (let q = 0; q < TC; q++) {
    const v = r / (TR - 1), u = (q / (TC - 1)) * 2 - 1, x = u * mix(0.032, 0.098, v ** 0.8), z = -0.235 - 0.175 * v * (1 - 0.07 * u * u), y = 0.014 - 0.012 * u * u * (0.4 + v);
    put([x, y, z], [x * mix(1, 0.52, v), 0.122 - 0.04 * v - 0.012 * u * u, z + 0.026], WHITE, TAIL, (u + 1) / 2, v, 0);
  }
  grid(tAt, TR, TC, false, false);
  // ---- Beine mit Schwimmhäuten: im Flug nach hinten unter den Stoß gelegt
  for (const sg of [1, -1]) {
    const at = P.length / 3, K = 6, X = sg * 0.036, st: readonly (readonly [number, number, number, number, number])[] = [[-0.045, -0.062, 0.0085, 0.118, -0.012], [-0.105, -0.055, 0.0062, 0.074, -0.018], [-0.12, -0.054, 0.0066, 0.066, -0.016], [-0.2, -0.032, 0.0046, 0.012, 0.0], [-0.21, -0.03, 0.005, 0.004, 0.002]];
    for (const [z, y, r, fy, fz] of st) for (let q = 0; q < K; q++) { const w = (q / K) * Math.PI * 2, a = Math.cos(w) * r, b = Math.sin(w) * r; put([X + a, y + b, z], [X + a, fy, fz - b], LEG, HORN, 0.5, 0, 0); }
    grid(at, st.length, K, true, true);
    // Fuß: drei Zehen, dazwischen die Haut
    const f0 = put([X, -0.03, -0.206], [X, 0.0075, 0], LEG, HORN, 0.5, 1, 0), toes: number[] = [];
    for (let k = 0; k < 5; k++) { const w = (k - 2) * 0.29, l = k % 2 ? 0.05 : 0.066; toes.push(put([X + Math.sin(w) * l * 0.35, -0.027, -0.206 - Math.cos(w) * l], [X + Math.sin(w) * l, 0.0022, Math.cos(w) * l], LEG, HORN, 0.5, 1, 0)); }
    for (let k = 0; k < 4; k++) I.push(f0, toes[k], toes[k + 1]);
  }
  // ---- Flügel: Ober- und Unterseite mit Wölbung; s = Spanne, c = Tiefe (0 Vorderkante … 1 Federspitzen)
  const SC = 27, CC = 9;
  const bodyAt = (z: number): readonly [number, number, number] => {
    // Rumpfquerschnitt im Sitzen an der Stelle z (Mitte y, halbe Breite, halbe Höhe)
    let i = 0; while (i < 22 && z > SPINE[i + 1][4]) i++;
    const a = SPINE[i], b = SPINE[i + 1], t = Math.min(1, Math.max(0, (z - a[4]) / (b[4] - a[4])));
    return [mix(a[5], b[5], t) - Math.max(0, a[4] - z) * 0.18, Math.max(0.03, mix(a[2], b[2], t)), Math.max(0.026, mix(a[3], b[3], t))];
  };
  for (const sg of [1, -1]) for (const top of [1, 0]) {
    const at = P.length / 3;
    for (let i = 0; i < SC; i++) for (let k = 0; k < CC; k++) {
      const s = i / (SC - 1), c = k / (CC - 1), x = GULL.root + (GULL.span - GULL.root) * s, le = curve(PLAN, 1, x), te = curve(PLAN, 2, x), z = mix(le, te, c);
      const camber = 0.032 * (1 - 0.6 * s) * Math.sin(Math.PI * Math.min(1, c * 1.15) ** 0.62), thick = 0.021 * (1 - s) ** 0.55 * Math.sqrt(c) * (1 - c) * 2.2 + 0.0008, y = 0.026 + camber - 0.012 * c + (top ? thick : -thick * 0.75) - 0.05 * (1 - sst(0, 0.13, s));
      // angelegt: vorn am Bug, die Handschwingen laufen als Spitze über den Stoß hinaus; c = 1 liegt oben am Rücken
      const zf = mix(0.122, -0.352, s ** 0.92), B = bodyAt(zf), up = mix(0.02, 0.09, s), low = mix(1.02, 1.86, sst(0, 0.3, s)) * (1 - 0.52 * sst(0.45, 1, s)) , th = mix(low, up, c), sink = sst(0.0, 0.16, s), off = (top ? 0.0025 + 0.0085 * Math.min(1, c * 3.2) * (1 - 0.35 * s) : 0.0012) * sink - 0.007 * (1 - sink);
      put([sg * x, y, z], [sg * Math.sin(th) * (B[1] + off), B[0] + Math.cos(th) * (B[2] + off) + 0.004 * s, zf - 0.03 * (1 - c) * (1 - s)], top ? MANTLE : WHITE, WING, s, c, top);
    }
    grid(at, SC, CC, false, (sg > 0) === (top > 0));
  }
  const g = new BufferGeometry();
  g.setIndex(I);
  // Normalen je Haltung aus derselben Vernetzung
  g.setAttribute('position', new Float32BufferAttribute(F, 3)); g.computeVertexNormals();
  g.setAttribute('aFold', new Float32BufferAttribute(F, 3)); g.setAttribute('aFoldN', g.getAttribute('normal').clone());
  g.deleteAttribute('normal');
  g.setAttribute('position', new Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  g.setAttribute('color', new Float32BufferAttribute(C, 3)); g.setAttribute('aG', new Float32BufferAttribute(G, 4));
  return g;
}
/** Netz einer Möwe (je Aufruf eine Kopie: jeder Schwarm hängt seinen eigenen `aFlap` daran) */
export function gullGeometry(): BufferGeometry { return (base ??= build()).clone(); }

export interface GullSwarm { mesh: InstancedMesh; flap: InstancedBufferAttribute }

/** Landvögel aus demselben Netz (nur im Flug): Papagei mit Hakenschnabel und langem Stoß, Krähe mit kräftigem Schnabel und gefächertem Stoß */
export type LandBird = 'papagei' | 'kraehe';
export const LAND_BIRD: Record<LandBird, { scale: number; body: number; band: readonly [number, number, number, number] }> = {
  papagei: { scale: 0.62, body: 1.34, band: [0.78, 0.46, 0.03, 1] },
  kraehe: { scale: 0.6, body: 1.26, band: [0, 0, 0, 0] },
};
export function landBirdGeometry(kind: LandBird): BufferGeometry {
  const g = gullGeometry(), P = g.getAttribute('position') as Float32BufferAttribute, G = g.getAttribute('aG') as Float32BufferAttribute, C = g.getAttribute('color') as Float32BufferAttribute, pa = kind === 'papagei', B = LAND_BIRD[kind].body, HY = 0.0345;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const part = G.getX(i);
    if (part === WING) { const c = z - 0.05; z = 0.05 + c * B * (pa ? 1.0 : 1.12); y *= 1.1; }
    else if (part === TAIL) {
      const v = G.getZ(i), u = G.getY(i) * 2 - 1;
      if (pa) { x = u * mix(0.04, 0.012, v) * (1 + 0.8 * Math.sin(Math.PI * Math.min(1, v * 1.2)) * 0.6); z = -0.235 - 0.62 * v * (1 - 0.34 * Math.abs(u)); y = 0.014 - 0.02 * u * u - 0.05 * v * v; }
      else { z = -0.235 + (z + 0.235) * 1.25; x *= 1.08; }
      x *= B; y *= B; z *= B;
    } else {
      const beak = part === HORN && z > 0.3565 && Math.abs(x) < 0.02, eye = part === HORN && !beak && z > 0.3;
      if (beak) {
        // Papagei: kurz, hoch und nach unten gebogen; Krähe: gerade, schwarz, etwas kürzer
        const t = Math.min(1, (z - 0.357) / 0.085), dy = y - 0.0285;
        if (pa) { z = 0.35 + 0.05 * Math.sin(t * 1.5); y = 0.0315 + dy * (1.9 - 0.9 * t) - 0.036 * t * t; x *= 1.7 - 0.8 * t; C.setXYZ(i, ...(dy > -0.002 ? [0.62, 0.55, 0.44] : [0.03, 0.028, 0.026]) as [number, number, number]); }
        else { z = 0.355 + (z - 0.357) * 0.72; y = 0.0295 + dy * 1.25; x *= 1.25; C.setXYZ(i, 0.022, 0.022, 0.025); }
      } else if (part === HORN && !eye) C.setXYZ(i, 0.05, 0.045, 0.045);
      // Kopf runder, Hals kürzer
      const h = sst(0.2, 0.31, z) * (pa ? 0.16 : 0.08); x *= 1 + h; y = HY + (y - HY) * (1 + h * sst(0.24, 0.32, z)); if (z > 0.12) z = 0.12 + (z - 0.12) * (pa ? 0.84 : 0.9);
      if (eye) x *= 1.02;
      x *= B; y *= B; z *= B;
    }
    P.setXYZ(i, x, y, z);
  }
  P.needsUpdate = true; g.computeVertexNormals();
  return g;
}
/** Schwarm von Landvögeln; `dress` setzt Gefieder (Körper) und Schwungfedern eines Platzes */
export function createLandBirds(kind: LandBird, count: number): GullSwarm & { dress: (i: number, body: Color, quill: Color) => void } {
  const s = createGulls(count, true, landBirdGeometry(kind)), a = new InstancedBufferAttribute(new Float32Array(count * 3), 3), b = new InstancedBufferAttribute(new Float32Array(count * 3), 3), U = (s.mesh.material as MeshBasicMaterial).userData as { band: Vector4 };
  s.mesh.geometry.setAttribute('aHue', a); s.mesh.geometry.setAttribute('aHue2', b); U.band.set(...LAND_BIRD[kind].band);
  return { ...s, dress: (i, body, quill) => { a.setXYZ(i, body.r, body.g, body.b); b.setXYZ(i, quill.r, quill.g, quill.b); a.needsUpdate = b.needsUpdate = true; } };
}

/** `lit` = false: ohne Szenenlicht, Helligkeit allein über `material.color` (Titelbild: abgestimmte Silhouetten) */
export function createGulls(count: number, lit = true, shape?: BufferGeometry): GullSwarm {
  const flap = new InstancedBufferAttribute(new Float32Array(count * 2), 2);
  flap.setUsage(35048);
  const geo = shape ?? gullGeometry();
  geo.setAttribute('aFlap', flap);
  const mat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }), band = new Vector4();
  mat.userData.band = band;
  mat.onBeforeCompile = (shader) => {
    fogUniforms(shader);
    Object.assign(shader.uniforms, { uSunDir: lampLight.sunDir, uSunCol: lampLight.sunCol, uAmb: lampLight.amb, uLit: { value: lit ? 1 : 0 }, uBand: { value: band } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aFlap;\nattribute vec3 aFold;\nattribute vec3 aFoldN;\nattribute vec4 aG;\nattribute vec3 aHue;\nattribute vec3 aHue2;\nvarying vec3 vH1;\nvarying vec3 vH2;\nvarying vec4 vG;\nvarying vec3 vGn;\nvarying vec3 vGw;\nvarying float vFo;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vG = aG; vH1 = aHue; vH2 = aHue2;
        vec3 gN = normal;
        {
          float ph = aFlap.x, fl = max(aFlap.y, 0.0), fold = smoothstep(0.0, 1.0, clamp(-aFlap.y, 0.0, 1.0));
          vFo = fold;
          if (aG.x > 0.5 && aG.x < 1.5) {
            // zwei Gelenke: Schulter und Handgelenk; die Hand folgt versetzt, im Gleitflug hängt sie leicht (flaches M)
            float sg = sign(position.x), d = max(abs(position.x) - ${GULL.root.toFixed(3)}, 0.0), a = min(d, ${(GULL.wrist - GULL.root).toFixed(3)}), b = d - a;
            float A1 = mix(0.15, 0.13 + 0.62 * sin(ph), fl), A2 = A1 + mix(-0.23, 0.58 * sin(ph - 1.15) - 0.06, fl), ang = mix(A1, A2, smoothstep(0.0, 0.05, b));
            float tw = fl * 0.42 * cos(ph) * d;
            transformed.x = sg * (min(abs(position.x), ${GULL.root.toFixed(3)}) + a * cos(A1) + b * cos(A2));
            transformed.y += a * sin(A1) + b * sin(A2) + (position.z - 0.05) * tw;
            transformed.z -= fl * 0.2 * b * (1.0 + sin(ph - 0.4));
            float ca = cos(ang), sa = sin(ang) * sg;
            gN = vec3(gN.x * ca - gN.y * sa, gN.x * sa + gN.y * ca, gN.z - gN.y * tw);
          }
          // der Rumpf hebt sich gegen den Schlag
          transformed.y -= fl * 0.028 * sin(ph);
          transformed = mix(transformed, aFold, fold);
          gN = normalize(mix(gN, aFoldN, fold));
        }
        #ifdef USE_INSTANCING
          vGn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * gN);
          vGw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vGn = normalize(mat3(modelMatrix) * gN);
          vGw = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform vec3 uSunCol;\nuniform vec3 uAmb;\nuniform float uLit;\nuniform vec4 uBand;\nvarying vec3 vH1;\nvarying vec3 vH2;\nvarying vec4 vG;\nvarying vec3 vGn;\nvarying vec3 vGw;\nvarying float vFo;\nfloat gH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }\nfloat gN2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gH(i), gH(i + vec2(1, 0)), f.x), mix(gH(i + vec2(0, 1)), gH(i + vec2(1, 1)), f.x), f.y); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 gc = diffuseColor.rgb;
          // Landvögel tragen ihr Gefieder je Platz (ohne die Attribute liest der Shader 0: Möwe)
          float land = step(0.001, vH1.x + vH1.y + vH1.z), gull = 1.0 - land;
          float wing = step(0.5, vG.x) * step(vG.x, 1.5), tail = step(1.5, vG.x) * step(vG.x, 2.5), thin = max(max(wing * smoothstep(0.25, 0.6, vG.z), tail), step(2.5, vG.x) * step(0.9, vG.z));
          if (land > 0.5 && vG.x < 2.5) {
            float rag = 0.05 * sin(vG.y * 75.0) + 0.03 * sin(vG.y * 31.0);
            if (wing > 0.5) {
              float q1 = vG.z + rag + 0.45 * smoothstep(0.5, 0.78, vG.y);
              gc = mix(vH1, uBand.rgb, smoothstep(0.32, 0.38, q1) * uBand.w);
              gc = mix(gc, vH2, smoothstep(0.5, 0.57, q1)) * mix(0.72, 1.0, vG.w);
            } else if (tail > 0.5) gc = mix(vH1, vH2, smoothstep(0.35, 0.75, vG.z + rag + 0.25 * abs(vG.y - 0.5)));
            else {
              gc = mix(vH1, vH2, 0.75 * smoothstep(-0.12, -0.2, vG.z) * (1.0 - vG.y));
              // nackte helle Wange um das Auge
              gc = mix(gc, vec3(0.74, 0.68, 0.62), uBand.w * smoothstep(1.0, 0.7, length(vec2((vG.z - 0.338) / 0.026, (vG.y - 0.5) / 0.2))));
            }
          }
          if (wing > 0.5) {
            float s = vG.y, c = vG.z, top = vG.w;
            // Schwungfedern: am Arm längs der Tiefe, an der Hand nach hinten gefächert
            float q = s * 24.0 + smoothstep(0.42, 0.8, s) * (1.0 - c) * 7.0, w = max(fwidth(q), 1e-4), e = abs(fract(q) - 0.5) * 2.0;
            // gezackter Saum aus einzelnen Federspitzen
            float edge = 1.0 - (0.012 + 0.036 * smoothstep(0.5, 0.8, s)) * e * e * (1.0 - smoothstep(0.25, 0.8, w)) * (1.0 - vFo * (1.0 - smoothstep(0.6, 0.8, s)));
            if (c > edge) discard;
            float line = smoothstep(1.0 - min(0.6, 0.14 + w * 1.6), 1.0, e) * smoothstep(0.34, 0.5, c) * (1.0 - smoothstep(0.35, 0.9, w)) * (1.0 - 0.72 * vFo * (1.0 - smoothstep(0.62, 0.76, s)));
            // Deckfedern: versetzte Reihen, jede Feder etwas anders groß und getönt
            float cr = c * 9.0 + 0.5 * gN2(vec2(s * 17.0, 3.0)), cq = s * 30.0 + 0.5 * mod(floor(cr), 2.0) + 0.6 * gN2(vec2(s * 21.0, cr * 0.5)), cw = max(fwidth(s) * 32.0, fwidth(c) * 9.0), sc = length(vec2(fract(cq) - 0.5, fract(cr) * 0.8));
            float cov = smoothstep(0.42, 0.66, sc) * (1.0 - smoothstep(mix(0.34, 0.74, vFo), mix(0.48, 0.95, vFo), c)) * (1.0 - smoothstep(0.25, 0.7, cw)) * (0.5 + 0.7 * gH(floor(vec2(cq, cr)) + 7.0));
            vec3 white = vec3(0.84, 0.85, 0.84);
            // die Unterseite der angelegten Flügel sieht man nie: grau wie der Mantel, damit am Rand kein weißer Strich steht
            gc = mix(gc, vec3(${MANTLE.map((v) => v.toFixed(3)).join(', ')}), vFo * (1.0 - top));
            // weicher heller Saum der Armschwingen; angelegt liegt er unter den Schulterfedern, nur hinten bleibt ein heller Winkel
            gc = mix(gc, white, gull * top * smoothstep(0.78, 0.97, c) * (1.0 - smoothstep(0.55, 0.7, s)) * mix(0.55, 0.5 * smoothstep(0.36, 0.5, s), vFo));
            // schwarze Handspitze mit weißen Spiegeln und Tropfen an den Federenden
            float tip = smoothstep(0.71, 0.75, s + (c - 0.5) * 0.12);
            gc = mix(gc, mix(vec3(0.2), vec3(0.022, 0.022, 0.026), top), gull * tip * mix(0.85, 1.0, top));
            float mir = smoothstep(1.0, 0.45, length(vec2((s - 0.925) / 0.024, (c - 0.66) / 0.25))) * (1.0 - 0.5 * vFo);
            float drop = smoothstep(0.9, 0.93, c) * smoothstep(0.75, 0.35, e) * smoothstep(0.7, 0.74, s) * (1.0 - smoothstep(0.35, 0.8, w));
            gc = mix(gc, white, gull * max(mir * 0.85, drop * 0.6 * (1.0 - vFo * 0.6)));
            gc *= 1.0 - line * mix(0.14, 0.24, top) - cov * mix(0.04, 0.11, top);
            gc *= 1.0 + 0.07 * (gH(vec2(floor(q), 5.0)) - 0.5) + 0.09 * (gN2(vec2(s * 60.0, c * 14.0)) - 0.5) * (1.0 - smoothstep(0.3, 1.2, cw * 2.0));
          } else if (tail > 0.5) {
            float q = vG.y * 11.0, w = max(fwidth(q), 1e-4), e = abs(fract(q) - 0.5) * 2.0;
            if (vG.z > 1.0 - 0.07 * e * e && w < 0.9) discard;
            gc *= 1.0 - 0.2 * smoothstep(1.0 - min(0.6, 0.16 + w * 1.6), 1.0, e) * smoothstep(0.1, 0.4, vG.z) * (1.0 - smoothstep(0.35, 0.9, w));
          } else if (vG.x < 0.5) {
            // Kleingefieder: am weißen Rumpf nur feiner, unregelmäßiger Flaum längs des Körpers (Reihen aus Schuppen wirkten wie Drahtringe); auf dem
            // grauen Mantel einzelne weiche Federn, verzerrt und verschieden getönt
            vec2 b = vec2(vG.y * 13.0, vG.z * 24.0);
            float cw = max(fwidth(vG.y) * 13.0, fwidth(vG.z) * 24.0), fine = 1.0 - smoothstep(0.08, 0.4, cw);
            vec2 wa = vec2(gN2(b * 0.7 + 3.1), gN2(b * 0.7 + 11.7)) - 0.5;
            float fl = gN2(vec2(b.x * 3.4, b.y * 1.1) + wa * 2.2) * 0.6 + gN2(vec2(b.x * 7.5, b.y * 2.3) - wa * 3.0) * 0.4;
            gc *= 1.0 + (fl - 0.5) * 0.13 * fine + (gN2(b * 0.45 + 5.0) - 0.5) * 0.06;
            vec2 mb = b * vec2(1.7, 1.5) + wa * 1.3; float mr = floor(mb.y); mb.x += 0.5 * mod(mr, 2.0) + 0.4 * gH(vec2(mr, 2.0));
            float sc = length(vec2(fract(mb.x) - 0.5, (1.0 - fract(mb.y)) * 0.8));
            gc *= 1.0 - smoothstep(0.38, 0.68, sc) * 0.12 * vG.w * fine * (0.5 + 0.8 * gH(floor(mb)));
          }
          vec3 n = normalize(vGn), v = normalize(cameraPosition - vGw), l = normalize(uSunDir);
          if (dot(n, v) < 0.0 && thin > 0.5) n = -n;
          float nl = dot(n, l), dif = max(0.0, (nl + 0.22) / 1.22);
          // Himmel von oben, Widerschein der See von unten; dünne Federn leuchten gegen die Sonne durch
          // das Gefieder nimmt den blauen Himmel nur zu einem Drittel an; unten der Widerschein: über See grünlich, sitzend warm vom Boden
          vec3 am = mix(vec3(dot(uAmb, vec3(0.2126, 0.7152, 0.0722))), uAmb, 0.3);
          vec3 light = am * (0.8 + 0.26 * n.y) + am * mix(vec3(0.55, 0.85, 0.9), vec3(1.1, 0.95, 0.76), vFo) * mix(0.22, 0.38, vFo) * max(-n.y, 0.0) + uSunCol * (dif + thin * 0.34 * max(-nl, 0.0) * vec3(1.0, 0.92, 0.78));
          if (vG.x > 2.5) light += uSunCol * (0.5 + vG.w * 2.0) * pow(max(dot(n, normalize(l + v)), 0.0), 60.0);
          // Schimmer auf dunklem Gefieder: blau gegen das Licht
          else if (land > 0.5) gc += (vec3(0.02, 0.032, 0.07) + vH1 * 0.25) * pow(max(dot(n, normalize(l + v)), 0.0), 9.0);
          diffuseColor.rgb = gc * mix(vec3(0.78 + 0.22 * n.y), light, uLit) * diffuse;
        }`);
    // die Vorgabe rechnet `diffuse` schon in `diffuseColor` ein; hier zählt es einmal am Ende
    shader.fragmentShader = shader.fragmentShader.replace('vec3 gc = diffuseColor.rgb;', 'vec3 gc = vColor.rgb;');
  };
  mat.customProgramCacheKey = () => 'sk-gull5';
  const mesh = new InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  return { mesh, flap };
}
