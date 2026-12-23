// Insel-Kit 6.0 – kleiner Software-Rasterer für den Laub-Atlas und die Baum-Vorschau (keine Grafikkarte, deterministisch)
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  dreh: (v, ax, w) => { const c = Math.cos(w), s = Math.sin(w), d = V.dot(ax, v) * (1 - c), k = V.cross(ax, v); return [v[0] * c + k[0] * s + ax[0] * d, v[1] * c + k[1] * s + ax[1] * d, v[2] * c + k[2] * s + ax[2] * d]; },
};
/** fester Zufall aus einer Zeichenkette (FNV + Mulberry) */
export function zufall(key) { let a = 2166136261; for (const c of String(key)) { a ^= c.charCodeAt(0); a = Math.imul(a, 16777619); } a >>>= 0; const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; r.s = (w = 1) => (r() * 2 - 1) * w; r.z = (a, b) => a + (b - a) * r(); return r; }

/** Dreieck mit z-Puffer. P = [x, y, z] in Bildpunkten (z größer = näher), px(i, b0, b1, b2, z) liefert false = Bildpunkt verwerfen (Alpha-Test) */
export function dreieck(Z, W, H, a, b, c, px) {
  const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(det) < 1e-9 || x1 < x0 || y1 < y0) return; const f = 1 / det;
  const dx1 = (c[1] - a[1]) * f, dy1 = -(c[0] - a[0]) * f, dx2 = -(b[1] - a[1]) * f, dy2 = (b[0] - a[0]) * f;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - a[1]; let b1 = (x0 + 0.5 - a[0]) * dx1 + py * dy1, b2 = (x0 + 0.5 - a[0]) * dx2 + py * dy2, i = y * W + x0;
    for (let x = x0; x <= x1; x++, i++, b1 += dx1, b2 += dx2) { const b0 = 1 - b1 - b2; if (b0 < -1e-7 || b1 < -1e-7 || b2 < -1e-7) continue; const z = a[2] * b0 + b[2] * b1 + c[2] * b2; if (z <= Z[i]) continue; if (px(i, b0, b1, b2, z) !== false) Z[i] = z; }
  }
}
/** Bildpyramide (Mittelwert 2 × 2) für die Vorschau */
export function pyramide(d, W, H, C) { const L = [{ d, W, H }]; while (W > 1 && H > 1) { const w = W >> 1, h = H >> 1, o = new Float32Array(w * h * C), s = L[L.length - 1].d; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < C; c++) { const q = ((y * 2) * W + x * 2) * C + c; o[(y * w + x) * C + c] = (s[q] + s[q + C] + s[q + W * C] + s[q + W * C + C]) / 4; } L.push({ d: o, W: w, H: h }); W = w; H = h; } return L; }
