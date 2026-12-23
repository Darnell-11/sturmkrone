// Rückenfurche der langen Mäntel: das Netz folgte dem Rücken bis 5 cm tief zwischen die Schulterblätter; in seitlichem Licht warf der Mantel in diese
// Mulde einen harten, eckigen Schatten auf sich selbst (die schwarze Raute). Schwerer Stoff spannt sich dort: die Mulde wird bis auf einen flachen
// Rest gefüllt (Feld `fill` je Teil: Eckpunkt, neue Tiefe in 0,1 mm, neue Normale).
//   node tools/gear600/hollow.mjs [--messen]
import { readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { applyPatch, wearMesh } from './patch_wear.mjs';
const OUT = fileURLToPath(new URL('../../public/assets/gear600/wear/', import.meta.url));
/** Bereich (m): Höhe mit weichem Auslauf, halbe Breite; `keep` bleibt frei, darüber nur `rest` der Tiefe; `skin` = Dicke der mitgenommenen Lagen */
const A = { y: [0.86, 0.98, 1.3, 1.42], x: 0.11, step: 0.004, keep: 0.008, rest: 0.15, skin: 0.03 };
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Tiefe der Außenlage von hinten gesehen (Raster x × y) */
function depth(g, k) {
  const nx = Math.round(2 * A.x / A.step) + 1, y0 = A.y[0] * k - 0.02, ny = Math.round(((A.y[3] - A.y[0]) * k + 0.04) / A.step) + 1, z = new Float32Array(nx * ny).fill(NaN);
  for (let t = 0; t < g.idx.length; t += 3) {
    const P = [0, 1, 2].map((c) => [(g.pos[g.idx[t + c] * 3] + A.x) / A.step, (g.pos[g.idx[t + c] * 3 + 1] - y0) / A.step, g.pos[g.idx[t + c] * 3 + 2]]), [a, b, c] = P, det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9 || Math.min(a[2], b[2], c[2]) > 0) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))); y <= Math.min(ny - 1, Math.floor(Math.max(a[1], b[1], c[1]))); y++) for (let x = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))); x <= Math.min(nx - 1, Math.floor(Math.max(a[0], b[0], c[0]))); x++) {
      const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det, w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det; if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue; const d = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * w, o = y * nx + x; if (!(z[o] <= d)) z[o] = d; }
  }
  // Hülle je Zeile: tiefster Bogen über die Mulde (nur nach hinten gewölbt)
  const hull = new Float32Array(nx * ny).fill(NaN); for (let y = 0; y < ny; y++) { const L = []; for (let x = 0; x < nx; x++) { const v = z[y * nx + x]; if (Number.isNaN(v)) continue; while (L.length > 1) { const [p, q] = L.slice(-2); if ((q[1] - p[1]) * (x - p[0]) >= (v - p[1]) * (q[0] - p[0])) L.pop(); else break; } L.push([x, v]); } for (let i = 0; i + 1 < L.length; i++) for (let x = L[i][0]; x <= L[i + 1][0]; x++) hull[y * nx + x] = L[i][1] + (L[i + 1][1] - L[i][1]) * (x - L[i][0]) / (L[i + 1][0] - L[i][0]); }
  return { nx, ny, y0, z, hull };
}
const at = (m, a, x, y) => { const fx = Math.min(m.nx - 1.001, Math.max(0, (x + A.x) / A.step)), fy = Math.min(m.ny - 1.001, Math.max(0, (y - m.y0) / A.step)), i = Math.floor(fx), j = Math.floor(fy), u = fx - i, w = fy - j, q = [a[j * m.nx + i], a[j * m.nx + i + 1], a[(j + 1) * m.nx + i], a[(j + 1) * m.nx + i + 1]]; return q[0] * (1 - u) * (1 - w) + q[1] * u * (1 - w) + q[2] * (1 - u) * w + q[3] * u * w; };
/** Verschiebung nach hinten (m) an einer Stelle */
const lift = (m, x, y, k) => { const d = at(m, m.z, x, y) - at(m, m.hull, x, y); if (!(d > A.keep)) return 0; return (d - A.keep) * (1 - A.rest) * smooth(A.y[0] * k, A.y[1] * k, y) * (1 - smooth(A.y[2] * k, A.y[3] * k, y)) * (1 - smooth(A.x - 0.03, A.x, Math.abs(x))); };
const only = process.argv.includes('--messen'), LIST = only ? ['top_gehrock', 'top_waffenrock', 'top_marine', 'top_leinenhemd', 'top_leder', 'top_robe', 'top_kette'] : ['top_gehrock'];
for (const stem of LIST) for (const sex of only ? ['male', 'female'] : ['male']) {
  const file = `${OUT}${stem}_${sex}.json`, k = sex === 'male' ? 1 : 0.92; let j; try { j = JSON.parse(readFileSync(file, 'utf8')); } catch { console.log(stem, sex, 'ohne Flicken'); continue; }
  const raw = await wearMesh(stem, sex); j.parts.forEach((p) => { if (p) delete p.fill; }); let deep = 0, where = '', n = 0, most = 0;
  raw.forEach((g0, gi) => { const p = j.parts[gi]; if (!p) return; const g = applyPatch(raw, { ...j, parts: j.parts.map((q, i) => (i === gi ? { ...q, v: [], c: [], t: [], ring: [], swap: undefined } : null)) })[gi], m = depth(g, k), N = g.pos.length / 3, pos = g.pos.slice(), I = [];
    for (let y = 0; y < m.ny; y++) for (let x = 0; x < m.nx; x++) { const o = y * m.nx + x, d = m.z[o] - m.hull[o], yy = m.y0 + y * A.step; if (d > deep && yy > A.y[1] * k && yy < A.y[2] * k) { deep = d; where = `x ${(x * A.step - A.x).toFixed(2)} y ${yy.toFixed(2)}`; } }
    for (let i = 0; i < N; i++) { const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2]; if (Math.abs(x) > A.x || y < A.y[0] * k || y > A.y[3] * k || z > 0) continue; const s = at(m, m.z, x, y); if (!(Math.abs(z - s) < A.skin)) continue; const d = lift(m, x, y, k); if (d < 0.0005) continue; pos[i * 3 + 2] = z - d; most = Math.max(most, d); I.push(i); }
    if (!I.length) return;
    // neue Normalen der verschobenen Punkte: Flächenmittel ihrer gleich gewandten Dreiecke (Zwillinge an UV-Nähten eingeschlossen)
    const key = (i) => `${Math.round(g.pos[i * 3] * 2e4)},${Math.round(g.pos[i * 3 + 1] * 2e4)},${Math.round(g.pos[i * 3 + 2] * 2e4)}`, near = new Map(); for (let t = 0; t < g.idx.length; t += 3) { const v = [0, 1, 2].map((c) => g.idx[t + c]), P = v.map((i) => pos.subarray(i * 3, i * 3 + 3)), a = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], b = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]], f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; for (const i of v) { const q = key(i); if (!near.has(q)) near.set(q, []); near.get(q).push(f); } }
    const nn = []; for (const i of I) { const o = [g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]], s = [0, 0, 0]; for (const f of near.get(key(i)) ?? []) if (f[0] * o[0] + f[1] * o[1] + f[2] * o[2] > 0) for (let e = 0; e < 3; e++) s[e] += f[e]; const l = Math.hypot(...s); const q = l > 1e-9 ? s.map((v) => v / l) : o; nn.push(Math.round(-q[0] * 127), Math.round(q[1] * 127), Math.round(-q[2] * 127)); }
    p.fill = { i: I, z: I.map((i) => Math.round(-pos[i * 3 + 2] * 1e4)), n: nn }; n += I.length; });
  console.log(stem, sex, `Mulde ${(deep * 100).toFixed(1)} cm bei ${where}`, only ? '' : `${n} Punkte, höchstens ${(most * 100).toFixed(1)} cm`); if (!only) writeFileSync(file, JSON.stringify(j));
}
