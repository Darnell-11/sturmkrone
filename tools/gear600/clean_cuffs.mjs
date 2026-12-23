// Stulpenstiefel: rote Ränder an den geschlossenen Löchern der Stulpe (Innenseite) in der eigenen Farbkarte auf den Lederton ringsum setzen.
// Nach clean_coat.mjs und patch_wear.mjs ausführen: node tools/gear600/clean_cuffs.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { wearMesh } from './patch_wear.mjs';
const FILE = 'public/assets/gear600/wear/feet_stulpen_col.webp', { data: col, info } = await sharp(readFileSync(FILE)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), T = info.width, hit = new Uint8Array(T * T);
/** Mitte des Lochs (Geschlecht, Lage), Reichweite, Höhe unter dem oberen Saum */
const AT = [['male', 0.06, 0.375, 0.055], ['male', -0.06, 0.375, 0.055], ['female', 0.05, 0.335, 0.05], ['female', -0.05, 0.335, 0.05]];
for (const [sex, x, y, r] of AT) for (const g of await wearMesh('feet_stulpen', sex)) for (let t = 0; t < g.idx.length; t += 3) {
  const v = [0, 1, 2].map((c) => g.idx[t + c]), P = v.map((i) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]), m = [0, 1, 2].map((c) => (P[0][c] + P[1][c] + P[2][c]) / 3);
  if (Math.hypot(m[0] - x, m[1] - y) > r || Math.sign(m[0]) !== Math.sign(x)) continue;
  // nur die äußere Lage an der Innenseite: Fläche zeigt zur Körpermitte
  const u = P[1].map((q, c) => q - P[0][c]), w = P[2].map((q, c) => q - P[0][c]), nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0]; if ((nx / (Math.hypot(nx, ny, nz) || 1)) * Math.sign(x) > -0.35) continue;
  const U = v.map((i) => [g.uv[i * 2] * T, g.uv[i * 2 + 1] * T]), det = (U[1][0] - U[0][0]) * (U[2][1] - U[0][1]) - (U[2][0] - U[0][0]) * (U[1][1] - U[0][1]); if (Math.abs(det) < 1e-6) continue;
  for (let py = Math.floor(Math.min(...U.map((q) => q[1]))) - 1; py <= Math.max(...U.map((q) => q[1])) + 1; py++) for (let px = Math.floor(Math.min(...U.map((q) => q[0]))) - 1; px <= Math.max(...U.map((q) => q[0])) + 1; px++) {
    const s = ((px + 0.5 - U[0][0]) * (U[2][1] - U[0][1]) - (U[2][0] - U[0][0]) * (py + 0.5 - U[0][1])) / det, q = ((U[1][0] - U[0][0]) * (py + 0.5 - U[0][1]) - (px + 0.5 - U[0][0]) * (U[1][1] - U[0][1])) / det, e = 0.12; if (s < -e || q < -e || s + q > 1 + e) continue;
    const o = (((py % T) + T) % T) * T + (((px % T) + T) % T); if (col[o * 3] > col[o * 3 + 1] * 1.18) hit[o] = 1; } }
// auffüllen vom Rand her mit dem Mittel der hellen Nachbarn
let left = hit.reduce((s, v) => s + v, 0); console.log('rote Texel', left);
for (let pass = 0; pass < 400 && left; pass++) { const put = []; for (let o = 0; o < T * T; o++) { if (!hit[o]) continue; let n = 0; const s = [0, 0, 0]; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = o + dy * T + dx; if (q < 0 || q >= T * T || hit[q] || col[q * 3] > col[q * 3 + 1] * 1.18 || col[q * 3] < 120) continue; n++; for (let c = 0; c < 3; c++) s[c] += col[q * 3 + c]; } if (n) put.push([o, s.map((c) => Math.round(c / n))]); }
  if (!put.length) { for (let o = 0; o < T * T; o++) if (hit[o]) { col.set([168, 163, 151], o * 3); hit[o] = 0; } break; } for (const [o, c] of put) { col.set(c, o * 3); hit[o] = 0; } left -= put.length; }
writeFileSync(FILE, await sharp(col, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: 90 }).toBuffer());
