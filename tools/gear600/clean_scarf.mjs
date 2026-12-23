// Schal (`cape_schal`): die Bild-Erzeugung ließ grüne und olivgraue Inseln mit harten Kanten in der weißen Farbkarte stehen (am Körper eckige Fetzen am Kragen
// und auf den Enden), die roten Zierstreifen brechen an den Kanten der Inseln ab. Eigene Karte: Fremdfarben werden Stoff (feine Zeichnung bleibt), die zwei
// Streifen je Ende laufen als Bänder über die Lage am Körper. Die geschützte Karte bleibt unverändert. Aufruf: node tools/gear600/clean_scarf.mjs
import sharp from 'sharp';
import { wearMesh } from './patch_wear.mjs';
const HERO = 'public/assets/characters/hero495/wear/', OUT = 'public/assets/gear600/wear/', stem = 'cape_schal';
const { data: c, info } = await sharp(`${HERO}${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), T = info.width, N = T * T;
const [g] = await wearMesh(stem, 'male'), P = new Float32Array(N * 3).fill(NaN);
for (const grow of [0.6, 0]) for (let t = 0; t < g.idx.length; t += 3) { // erst mit Rand (Bildpunkte neben der Insel), dann genau
  const I = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], X = I.map((i) => g.uv[i * 2] * T), Y = I.map((i) => g.uv[i * 2 + 1] * T), d = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(d) < 1e-6) continue; const m = grow ? 5 : 0;
  for (let y = Math.max(0, Math.floor(Math.min(...Y)) - m); y <= Math.min(T - 1, Math.max(...Y) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - m); x <= Math.min(T - 1, Math.max(...X) + m); x++) {
    let a = ((x + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y + 0.5 - Y[0])) / d, b = ((X[1] - X[0]) * (y + 0.5 - Y[0]) - (x + 0.5 - X[0]) * (Y[1] - Y[0])) / d; const o = (y * T + x) * 3;
    if (grow) { if (!Number.isNaN(P[o])) continue; a = Math.max(0, Math.min(1, a)); b = Math.max(0, Math.min(1 - a, b)); const px = X[0] + (X[1] - X[0]) * a + (X[2] - X[0]) * b, py = Y[0] + (Y[1] - Y[0]) * a + (Y[2] - Y[0]) * b; if (Math.hypot(px - x - 0.5, py - y - 0.5) > m) continue; } else if (a < 0 || b < 0 || a + b > 1) continue;
    for (let e = 0; e < 3; e++) P[o + e] = g.pos[I[0] * 3 + e] * (1 - a - b) + g.pos[I[1] * 3 + e] * a + g.pos[I[2] * 3 + e] * b; } }
const red = (o) => c[o * 3] - c[o * 3 + 1] > 50, lum = (o) => c[o * 3] * 0.3 + c[o * 3 + 1] * 0.59 + c[o * 3 + 2] * 0.11, green = (o) => c[o * 3 + 1] - c[o * 3] > 4, dark = (o) => lum(o) < 178;
// Streifen je Ende (vorn/hinten): Neigung suchen, bei der die roten Punkte zwei scharfe Bänder bilden
const bands = [1, -1].map((s) => {
  const R = []; for (let o = 0; o < N; o += 3) { const y = P[o * 3 + 1]; if (red(o) && y > 0.8 && y < 1 && P[o * 3 + 2] * s > 0) R.push([P[o * 3], y, P[o * 3 + 2]]); }
  let best = null; for (let b = -0.6; b <= 0.6; b += 0.04) for (let d = -0.6; d <= 0.6; d += 0.1) { const v = R.map((p) => p[1] - b * p[0] - d * p[2]).sort((p, q) => p - q), q = (f) => v[Math.floor(f * (v.length - 1))]; let lo = q(0.25), hi = q(0.75); for (let k = 0; k < 8; k++) { const A = v.filter((x) => Math.abs(x - lo) < Math.abs(x - hi)), B = v.filter((x) => Math.abs(x - lo) >= Math.abs(x - hi)); lo = A.reduce((m, x) => m + x, 0) / A.length; hi = B.reduce((m, x) => m + x, 0) / B.length; } const e = v.reduce((m, x) => m + Math.min(Math.abs(x - lo), Math.abs(x - hi)), 0) / v.length; if (!best || e < best.e) best = { e, b, d, lo, hi }; }
  const half = best.e * 1.95; console.log(s > 0 ? 'vorn' : 'hinten', 'Punkte', R.length, 'Neigung', best.b.toFixed(2), best.d.toFixed(2), 'Bänder', best.lo.toFixed(3), best.hi.toFixed(3), 'halbe Breite', (half * 1000).toFixed(1), 'mm'); return { ...best, s, half: Math.min(0.012, half) };
});
let m = [0, 0, 0], rm = [0, 0, 0], n = 0, rn = 0; for (let o = 0; o < N; o++) if (!Number.isNaN(P[o * 3])) { if (red(o)) { if (c[o * 3] - c[o * 3 + 1] > 150) { rn++; for (let e = 0; e < 3; e++) rm[e] += c[o * 3 + e]; } } else if (!green(o) && !dark(o)) { n++; for (let e = 0; e < 3; e++) m[e] += c[o * 3 + e]; } } m = m.map((v) => v / n); rm = rm.map((v) => v / rn);
console.log('Stoff', m.map(Math.round), 'Streifen', rm.map(Math.round));
// feine Zeichnung (Bild minus Weichbild) bleibt, die großflächige Farbe wird Stoff bzw. Streifen
const L = Float32Array.from({ length: N }, (_, o) => lum(o)), blur = (A, r) => { const B = new Float32Array(N), D = new Float32Array(N); for (let y = 0; y < T; y++) { let s = 0; for (let x = -r; x < T; x++) { if (x + r < T) s += A[y * T + x + r]; if (x - r - 1 >= 0) s -= A[y * T + x - r - 1]; if (x >= 0) B[y * T + x] = s / (Math.min(T - 1, x + r) - Math.max(0, x - r) + 1); } } for (let x = 0; x < T; x++) { let s = 0; for (let y = -r; y < T; y++) { if (y + r < T) s += B[(y + r) * T + x]; if (y - r - 1 >= 0) s -= B[(y - r - 1) * T + x]; if (y >= 0) D[y * T + x] = s / (Math.min(T - 1, y + r) - Math.max(0, y - r) + 1); } } return D; }, S = blur(L, 6);
let fixed = 0, painted = 0; const orm = await sharp(`${HERO}${stem}_orm.webp`).removeAlpha().raw().toBuffer(); let gr = 0, gn = 0; for (let o = 0; o < N; o += 5) if (!Number.isNaN(P[o * 3]) && !green(o) && !dark(o)) { gr += orm[o * 3 + 1]; gn++; } gr = Math.round(gr / gn);
for (let o = 0; o < N; o++) {
  const y = P[o * 3 + 1], z = P[o * 3 + 2]; let k = 0; if (y > 0.78 && y < 1.02) for (const b of bands) { if (z * b.s <= 0) continue; const v = y - b.b * P[o * 3] - b.d * z, d = Math.min(Math.abs(v - b.lo), Math.abs(v - b.hi)); k = Math.max(k, Math.min(1, Math.max(0, (b.half - d) / 0.0012 + 0.5))); }
  const bad = red(o) || green(o) || dark(o), w = ((o * 7919) % 11) - 5, fine = bad ? w * 0.6 : Math.max(-14, Math.min(14, L[o] - S[o]));
  for (let e = 0; e < 3; e++) { const cloth = bad ? m[e] + fine : c[o * 3 + e] + (m[e] - S[o]) * 0.5; c[o * 3 + e] = Math.max(0, Math.min(255, Math.round(cloth * (1 - k) + (rm[e] + fine * (e ? 0.4 : 1)) * k))); }
  if (bad) { fixed++; orm[o * 3 + 1] = gr; } orm[o * 3 + 2] = 0; if (k > 0.5) painted++; }
console.log('auf Stoff gesetzt', fixed, 'Streifen', painted, 'Rauheit', gr);
await sharp(c, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_col.webp`); await sharp(orm, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}${stem}_orm.webp`);
