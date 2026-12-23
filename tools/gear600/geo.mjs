// Netz-Werkzeuge der Socket-Ausrüstung (6.0): arbeiten auf einem einfachen Netz { pos, nrm, uv, idx } (Float32Array/Uint32Array)
export function fromPrimitive(p) {
  const P = p.getAttribute('POSITION').getArray(), N = p.getAttribute('NORMAL').getArray(), T = p.getAttribute('TEXCOORD_0').getArray();
  return { pos: Float32Array.from(P), nrm: Float32Array.from(N), uv: Float32Array.from(T), idx: Uint32Array.from(p.getIndices().getArray()) };
}
export const triCount = (g) => g.idx.length / 3;

/** verbundene Teile (gleiche Lage = verbunden): je Dreieck die Nummer des Teils, Teile nach Größe sortiert mit Hüllkasten */
export function components(g) {
  const N = g.pos.length / 3, key = new Map(), rep = new Int32Array(N);
  for (let i = 0; i < N; i++) {
    const k = `${Math.round(g.pos[i * 3] * 1e4)},${Math.round(g.pos[i * 3 + 1] * 1e4)},${Math.round(g.pos[i * 3 + 2] * 1e4)}`;
    if (!key.has(k)) key.set(k, i);
    rep[i] = key.get(k);
  }
  const par = Int32Array.from({ length: N }, (_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < g.idx.length; t += 3) { const a = find(rep[g.idx[t]]); par[find(rep[g.idx[t + 1]])] = a; par[find(rep[g.idx[t + 2]])] = find(a); }
  const list = new Map(), of = new Int32Array(g.idx.length / 3);
  for (let t = 0; t < of.length; t++) {
    const r = find(rep[g.idx[t * 3]]);
    let e = list.get(r);
    if (!e) list.set(r, (e = { root: r, n: 0, lo: [9e9, 9e9, 9e9], hi: [-9e9, -9e9, -9e9], tris: [] }));
    e.n++; e.tris.push(t);
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) { const v = g.pos[g.idx[t * 3 + k] * 3 + c]; if (v < e.lo[c]) e.lo[c] = v; if (v > e.hi[c]) e.hi[c] = v; }
  }
  const out = [...list.values()].sort((a, b) => b.n - a.n);
  out.forEach((e, i) => { e.id = i; for (const t of e.tris) of[t] = i; });
  return { list: out, of };
}

/** nur Dreiecke behalten, für die `keep(t)` gilt; ungenutzte Punkte fallen */
export function filterTris(g, keep) {
  const idx = [];
  for (let t = 0; t < g.idx.length / 3; t++) if (keep(t)) idx.push(g.idx[t * 3], g.idx[t * 3 + 1], g.idx[t * 3 + 2]);
  return compact({ ...g, idx: Uint32Array.from(idx) });
}
export function compact(g) {
  const map = new Int32Array(g.pos.length / 3).fill(-1), pos = [], nrm = [], uv = [], idx = new Uint32Array(g.idx.length);
  let n = 0;
  for (let k = 0; k < g.idx.length; k++) {
    const i = g.idx[k];
    if (map[i] < 0) { map[i] = n++; pos.push(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); nrm.push(g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2]); uv.push(g.uv[i * 2], g.uv[i * 2 + 1]); }
    idx[k] = map[i];
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), idx };
}
export function merge(...gs) {
  const pos = [], nrm = [], uv = [], idx = [];
  for (const g of gs) { const o = pos.length / 3; for (const v of g.pos) pos.push(v); for (const v of g.nrm) nrm.push(v); for (const v of g.uv) uv.push(v); for (const i of g.idx) idx.push(i + o); }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) };
}

/** Punktabbildung mit Normalen über die Ableitung (für Drehungen, Maße und Biegungen gleichermaßen) */
export function warp(g, f) {
  const pos = new Float32Array(g.pos.length), nrm = new Float32Array(g.nrm.length), h = 1e-4;
  for (let i = 0; i < pos.length; i += 3) {
    const x = g.pos[i], y = g.pos[i + 1], z = g.pos[i + 2], p = f(x, y, z);
    pos.set(p, i);
    const dx = f(x + h, y, z), dy = f(x, y + h, z), dz = f(x, y, z + h);
    const J = [0, 1, 2].map((r) => [(dx[r] - p[r]) / h, (dy[r] - p[r]) / h, (dz[r] - p[r]) / h]);
    // Normale × Kofaktormatrix (= Umkehr-Transponierte mal Determinante, Vorzeichen folgt der Spiegelung)
    const n = [g.nrm[i], g.nrm[i + 1], g.nrm[i + 2]];
    const c = (a, b, d, e) => J[a][b] * J[d][e] - J[a][e] * J[d][b];
    const C = [[c(1, 1, 2, 2), -c(1, 0, 2, 2), c(1, 0, 2, 1)], [-c(0, 1, 2, 2), c(0, 0, 2, 2), -c(0, 0, 2, 1)], [c(0, 1, 1, 2), -c(0, 0, 1, 2), c(0, 0, 1, 1)]];
    const q = [0, 1, 2].map((r) => C[r][0] * n[0] + C[r][1] * n[1] + C[r][2] * n[2]);
    const l = Math.hypot(...q) || 1;
    nrm.set(q.map((v) => v / l), i);
  }
  return { ...g, pos, nrm };
}
/** Spiegelung in der Abbildung? Dann muss die Umlaufrichtung mitdrehen */
export function flipWinding(g) { const idx = g.idx.slice(); for (let t = 0; t < idx.length; t += 3) { const a = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = a; } return { ...g, idx, nrm: g.nrm }; }

const D = Math.PI / 180;
/** Drehung in Grad (Reihenfolge X, dann Y, dann Z um feste Achsen), Maß, Versatz */
export function place(g, { rx = 0, ry = 0, rz = 0, s = 1, sx = 1, sy = 1, sz = 1, p = [0, 0, 0], from = [0, 0, 0] }) {
  const cx = Math.cos(rx * D), sX = Math.sin(rx * D), cy = Math.cos(ry * D), sY = Math.sin(ry * D), cz = Math.cos(rz * D), sZ = Math.sin(rz * D);
  return warp(g, (x, y, z) => {
    x = (x - from[0]); y = (y - from[1]); z = (z - from[2]);
    let a = y * cx - z * sX, b = y * sX + z * cx; y = a; z = b;
    a = x * cy + z * sY; b = -x * sY + z * cy; x = a; z = b;
    a = x * cz - y * sZ; b = x * sZ + y * cz; x = a; y = b;
    return [x * s * sx + p[0], y * s * sy + p[1], z * s * sz + p[2]];
  });
}

/** Rohr entlang einer Punktfolge: Querschnitt (ru quer, rv dick) je Stützpunkt, UV-Feld je Abschnitt; geschlossen an beiden Enden */
export function tube(path, { sides = 8, up = [0, 0, 1] }) {
  const pos = [], nrm = [], uv = [], idx = [];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const rings = path.map((q, k) => {
    const d = norm(sub(path[Math.min(path.length - 1, k + 1)].p, path[Math.max(0, k - 1)].p));
    const u = norm(cross(up, d)), v = norm(cross(d, u));
    return { ...q, u, v };
  });
  const quadRing = (a, b, box) => {
    const o = pos.length / 3;
    for (const [r, vv] of [[a, 0], [b, 1]]) for (let s = 0; s <= sides; s++) {
      const w = (s / sides) * Math.PI * 2, c = Math.cos(w), q = Math.sin(w);
      pos.push(r.p[0] + r.u[0] * c * r.ru + r.v[0] * q * r.rv, r.p[1] + r.u[1] * c * r.ru + r.v[1] * q * r.rv, r.p[2] + r.u[2] * c * r.ru + r.v[2] * q * r.rv);
      const n = norm([0, 1, 2].map((i) => r.u[i] * c * r.rv + r.v[i] * q * r.ru)); nrm.push(...n);
      uv.push(box[0] + (box[2] - box[0]) * (s / sides), box[1] + (box[3] - box[1]) * vv);
    }
    const w = sides + 1;
    for (let s = 0; s < sides; s++) idx.push(o + s, o + s + 1, o + w + s, o + s + 1, o + w + s + 1, o + w + s);
  };
  for (let k = 0; k + 1 < rings.length; k++) quadRing(rings[k], rings[k + 1], rings[k].box);
  for (const [r, sg] of [[rings[0], -1], [rings.at(-1), 1]]) {
    const o = pos.length / 3, d = norm(cross(r.u, r.v)).map((v) => v * sg), b = r.box ?? rings[rings.length - 2].box;
    pos.push(...r.p); nrm.push(...d); uv.push((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    for (let s = 0; s <= sides; s++) { const w = (s / sides) * Math.PI * 2, c = Math.cos(w), q = Math.sin(w); pos.push(...[0, 1, 2].map((i) => r.p[i] + r.u[i] * c * r.ru + r.v[i] * q * r.rv)); nrm.push(...d); uv.push((b[0] + b[2]) / 2 + (b[2] - b[0]) * 0.4 * c, (b[1] + b[3]) / 2 + (b[3] - b[1]) * 0.4 * q); }
    for (let s = 0; s < sides; s++) sg > 0 ? idx.push(o, o + 1 + s, o + 2 + s) : idx.push(o, o + 2 + s, o + 1 + s);
  }
  return { pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), uv: Float32Array.from(uv), idx: Uint32Array.from(idx) };
}

/** Umlaufrichtung an die Normalen angleichen (Zeichnen ist doppelseitig, die Verdeckungs-Aufnahme braucht sie) */
export function windByNormals(g) {
  const idx = g.idx.slice();
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], P = g.pos;
    const e = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], f = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const d = [0, 1, 2].reduce((s, k) => s + n[k] * (g.nrm[a + k] + g.nrm[b + k] + g.nrm[c + k]), 0);
    if (d < 0) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  }
  return { ...g, idx };
}
export function boundsOf(g) {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9];
  for (let i = 0; i < g.pos.length; i += 3) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], g.pos[i + c]); hi[c] = Math.max(hi[c], g.pos[i + c]); }
  return { lo, hi };
}
