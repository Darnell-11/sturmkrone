/**
 * Gebrochener Fels als Dreiecksnetz (rein, ohne three.js): ein Vieleck aus Schnittebenen mit geraden, scharfen Graten. Jede Bruchfläche trägt eine
 * abgestoßene helle Kante, Mulden und Körnung. `shade` ist die Helligkeit je Eckpunkt (ohne Licht: nur Material, Kante und Fuge).
 */
export interface BrokenRock { pos: number[]; normal: number[]; shade: number[]; }

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** ruhiges Rauschen −1 … 1, nur vom Ort abhängig: benachbarte Flächen bleiben geschlossen */
const wob = (p: V3, f: number, o: number) => (Math.sin(p[0] * f * 1.7 + p[1] * f * 2.3 + o) + Math.sin(p[1] * f * 1.9 - p[2] * f * 2.1 + o * 1.7) + Math.sin(p[2] * f * 1.6 + p[0] * f * 2.7 + o * 2.3)) / 3;

/** `planes` Bruchflächen, `seg` größte Kantenlänge der Unterteilung (Halbmesser ≈ 1), `rings` Ringe je Fläche (1 oder 2) */
export function brokenRock(seed: number, planes: number, seg: number, rings: 1 | 2): BrokenRock {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const N: V3[] = [], D: number[] = [], tone: number[] = [];
  for (let k = 0; k < planes; k++) {
    // gleichmäßig verteilt, dann kräftig verrückt: große Bruchflächen neben schmalen Absplitterungen
    const y = Math.max(-0.98, Math.min(0.98, 1 - (2 * (k + 0.5)) / planes + (rnd() - 0.5) * 0.3)), a = k * 2.39996 + rnd() * 1.1, r = Math.sqrt(1 - y * y);
    N.push([Math.cos(a) * r, y, Math.sin(a) * r]); D.push(0.5 + 0.5 * rnd() ** 0.8); tone.push(0.86 + rnd() * 0.26);
  }
  const out: BrokenRock = { pos: [], normal: [], shade: [] };
  for (let i = 0; i < planes; i++) {
    const n = N[i], u0 = cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), ul = Math.hypot(...u0), u: V3 = [u0[0] / ul, u0[1] / ul, u0[2] / ul], w = cross(n, u);
    let poly: V3[] = ([[-3, -3], [3, -3], [3, 3], [-3, 3]] as const).map(([a, b]) => [n[0] * D[i] + u[0] * a + w[0] * b, n[1] * D[i] + u[1] * a + w[1] * b, n[2] * D[i] + u[2] * a + w[2] * b]);
    for (let j = 0; j < planes && poly.length; j++) {
      if (j === i) continue;
      const next: V3[] = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], da = dot(N[j], a) - D[j], db = dot(N[j], b) - D[j];
        if (da <= 0) next.push(a);
        if (da * db < 0) next.push(mix(a, b, da / (da - db)));
      }
      poly = next;
    }
    if (poly.length < 3) continue;
    // Rand gleichmäßig unterteilen
    const rim: V3[] = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      if (l < 1e-4) continue;
      const m = Math.max(1, Math.ceil(l / seg - 1e-4));
      for (let q = 0; q < m; q++) rim.push(mix(a, b, q / m));
    }
    const c: V3 = [0, 0, 0];
    for (const p of rim) { c[0] += p[0] / rim.length; c[1] += p[1] / rim.length; c[2] += p[2] / rim.length; }
    // Kante abgestoßen (nur nach dem Ort verschoben), Fläche leicht gewölbt und gemuldet
    const edge = (p: V3): V3 => { const k = 0.982 + 0.026 * wob(p, 6, 1.3); return [p[0] * k, p[1] * k, p[2] * k]; };
    const dent = (p: V3, d: number): V3 => { const h = d * wob(p, 5, 4.1); return [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]; };
    const T = tone[i], grain = (p: V3) => 1 + 0.16 * wob(p, 8, 0.4) + 0.12 * wob(p, 21, 2.2) + 0.09 * Math.sin((p[0] * 0.35 + p[1] * 0.9 + p[2] * 0.25) * 13 + 2 * wob(p, 3, 0.9));
    const lay: { p: V3[]; l: number[] }[] = [{ p: rim.map(edge), l: rim.map((p) => T * grain(p) * (1.08 + 0.42 * Math.max(0, wob(p, 5, 5.2)))) }];
    for (const [k, d] of rings === 2 ? [[0.9, 0.012], [0.5, 0.06]] as const : [[0.8, 0.03]] as const) {
      const q = rim.map((p, j) => dent(mix(c, p, k * (1 + 0.07 * wob(p, 4, 2.6 + (j & 1) * 1.9))), d));
      lay.push({ p: q, l: q.map((p) => T * grain(p) * (k > 0.7 ? 0.97 : 0.9)) });
    }
    const mid = dent(c, 0.07), ml = T * grain(c) * 0.92, L = rim.length;
    const tri = (a: V3, la: number, b: V3, lb: number, d: V3, ld: number) => {
      const e = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]), q = Math.hypot(...e);
      if (q < 1e-9) return;
      const f = dot(e, n) < 0 ? -1 : 1;
      if (f < 0) { const t = b; b = d; d = t; const tl = lb; lb = ld; ld = tl; }
      out.pos.push(...a, ...b, ...d); out.shade.push(la, lb, ld);
      for (let k = 0; k < 3; k++) out.normal.push((e[0] * f) / q, (e[1] * f) / q, (e[2] * f) / q);
    };
    for (let r = 0; r + 1 < lay.length; r++) for (let k = 0; k < L; k++) {
      const A = lay[r], B = lay[r + 1], k1 = (k + 1) % L;
      tri(A.p[k], A.l[k], A.p[k1], A.l[k1], B.p[k1], B.l[k1]); tri(A.p[k], A.l[k], B.p[k1], B.l[k1], B.p[k], B.l[k]);
    }
    const I = lay[lay.length - 1];
    for (let k = 0; k < L; k++) tri(I.p[k], I.l[k], I.p[(k + 1) % L], I.l[(k + 1) % L], mid, ml);
  }
  return out;
}

/** Kasten-Abwicklung nach der Fläche (Dreiecke ohne Index): `sx/sy/sz` Maße des Netzes in Metern je Einheit, `k` Wiederholungen je Meter */
export function boxUv(pos: ArrayLike<number>, normal: ArrayLike<number>, sx: number, sy: number, sz: number, k: number): Float32Array {
  const n = pos.length / 3, uv = new Float32Array(n * 2);
  for (let t = 0; t < n; t += 3) {
    // eine Richtung je Dreieck, sonst reißt die Textur an den Kanten
    const nx = Math.abs(normal[t * 3]) / sx, ny = Math.abs(normal[t * 3 + 1]) / sy, nz = Math.abs(normal[t * 3 + 2]) / sz, ax = nx > ny && nx > nz ? 0 : ny > nz ? 1 : 2;
    for (let i = t; i < t + 3; i++) {
      const x = pos[i * 3] * sx, y = pos[i * 3 + 1] * sy, z = pos[i * 3 + 2] * sz;
      uv[i * 2] = (ax === 0 ? z : x) * k + ax * 0.37; uv[i * 2 + 1] = (ax === 1 ? z : y) * k + ax * 0.21;
    }
  }
  return uv;
}

/** Maße, für die die Schollenreihe gebaut ist (m): Breite, Höhe und Länge einer Einheit */
export const SLAB_ROW = { x: 5.5, y: 6, z: 14 } as const;
/**
 * Aufgebrochener Boden beidseits einer Spalte (Einheitsmaß wie das Netz der Spalte: +Z = Laufrichtung, 0 … 1): Schollen aus Bruchstein, zur
 * Spalte hin hochgedrückt, oben die Erdkruste, an den Bruchkanten dunkles Gestein, von unten von der Glut beschienen; davor loser Schutt.
 */
export function slabRow(seed: number): { pos: Float32Array; color: Float32Array; uv: Float32Array } {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const kinds = [11, 29, 53, 71, 97].map((q) => brokenRock(4711 + q * 131, 12, 1.4, 1)), chips = [7, 19, 41].map((q) => brokenRock(977 + q * 131, 8, 3, 1)), P: number[] = [], N: number[] = [], C: number[] = [];
  const a: V3 = [0, 0, 0], b: V3 = [0, 0, 0], c: V3 = [0, 0, 0], tri = [a, b, c];
  const put = (side: number, x: number, y: number, z: number, w: number, h: number, d: number, tilt: number, yaw: number, crust: boolean) => {
    const set = crust ? kinds : chips, g = set[(rnd() * set.length) | 0], co = Math.cos(-side * tilt), si = Math.sin(-side * tilt), cy = Math.cos(yaw), sy = Math.sin(yaw), turn = rnd() < 0.5 ? -1 : 1;
    for (let t = 0; t < g.shade.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = (t + (turn < 0 ? 2 - k : k)) * 3, lx = g.pos[i] * w * 0.6 * turn, ly = g.pos[i + 1] * h * 0.6, lz = g.pos[i + 2] * d * 0.6, rx = lx * cy + lz * sy, rz = lz * cy - lx * sy;
        tri[k][0] = x + rx * co - ly * si; tri[k][1] = y + rx * si + ly * co; tri[k][2] = z + rz;
      }
      const e = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]), q = Math.hypot(...e);
      if (q < 1e-9) continue;
      const nx = e[0] / q, ny = e[1] / q, nz = e[2] / q, top = crust && g.normal[t * 3 + 1] > 0.45 ? 1 : 0;
      const light = 0.34 + 0.2 * ny + 0.86 * Math.max(0, nx * 0.42 + ny * 0.72 + nz * 0.55), tone = (top ? 0.84 : 0.58) * light;
      for (let k = 0; k < 3; k++) {
        const p = tri[k], i = t + (turn < 0 ? 2 - k : k), l = g.shade[i] * tone, glow = Math.max(0, -side * nx) * Math.max(0, 1 - Math.max(0, p[1]) / 0.55) ** 2 * (crust ? 1 : 0.4);
        P.push(p[0], p[1], p[2]); N.push(nx, ny, nz);
        C.push(l + 1.15 * glow, l * (top ? 0.99 : 0.98) + 0.5 * glow, l * (top ? 0.95 : 0.94) + 0.1 * glow);
      }
    }
  };
  for (const side of [-1, 1]) {
    for (let z = 0.35; z < SLAB_ROW.z - 0.4;) {
      const t = z / SLAB_ROW.z, e = 0.45 + 0.75 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)), w = (0.55 + 0.6 * rnd()) * e, d = (0.6 + 0.85 * rnd()) * e, h = (0.22 + 0.2 * rnd()) * e, tilt = 0.35 + 0.75 * rnd();
      put(side, side * (0.62 + 0.2 * rnd() + w * 0.42 * Math.cos(tilt)), w * 0.34 * Math.sin(tilt) - 0.04, z, w, h, d, tilt, (rnd() - 0.5) * 0.9, true);
      // Bruchstück darunter bzw. davor
      if (rnd() < 0.75) { const r = (0.1 + 0.17 * rnd()) * e; put(side, side * (1.25 + 0.5 * rnd()), r * 0.2, z + (rnd() - 0.5) * 0.6, r * 1.5, r * 1.1, r * 1.3, rnd() - 0.5, rnd() * 6, false); }
      z += d * (0.62 + 0.3 * rnd());
    }
  }
  const pos = new Float32Array(P), uv = boxUv(pos, N, 1, 1, 1, 0.8);
  for (let i = 0; i < pos.length; i += 3) { pos[i] /= SLAB_ROW.x; pos[i + 1] /= SLAB_ROW.y; pos[i + 2] /= SLAB_ROW.z; }
  return { pos, color: new Float32Array(C), uv };
}
