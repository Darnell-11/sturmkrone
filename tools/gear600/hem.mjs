// Hosensäume: an der Lederhose (männlich) endet die Röhre des linken Beins hinten 9 cm zu früh (darunter nackte Wade), einzelne Eckpunkte stehen als Zacken ab;
// an der Stoffhose hängen Zipfel des Saums bis unter die Sohle. Die geschützten GLB bleiben unverändert: `parts[k].hem` = Eckpunkt, neue Lage (0,1 mm, Achsen der
// Datei), dazu bei verlängertem Stoff Knochen und Gewichte des Gegenstücks am anderen Bein. Aufruf: node tools/gear600/hem.mjs   (nach patch_wear.mjs)
import { readFileSync, writeFileSync } from 'node:fs';
import { applyPatch, skinOf, wearMesh } from './patch_wear.mjs';
const OUT = 'public/assets/gear600/wear/', ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, A = 48, TAU = Math.PI * 2;
const at = (P, a) => { const f = (((a / TAU) % 1) + 1) % 1 * A - 0.5, i = Math.floor(f), t = f - i; return P[(i + A) % A] * (1 - t) + P[(i + 1) % A] * t; };
/** Außenradius je Winkel und Höhe (cm-Schritte) eines Beins; `s` = Seite (Vorzeichen von x), Achse c = [|x|, z] */
function profile(g, s, c) {
  const H = 50, R = Array.from({ length: H }, () => new Float32Array(A)), low = new Float32Array(A).fill(9);
  for (let t = 0; t < g.idx.length; t += 3) { const v = [g.idx[t], g.idx[t + 1], g.idx[t + 2]]; if (v.some((i) => g.pos[i * 3] * s < 0.02)) continue;
    for (let q = 0; q <= 5; q++) for (let r = 0; r <= 5 - q; r++) { const w = [q / 5, r / 5, 1 - (q + r) / 5], p = [0, 1, 2].map((e) => v.reduce((m, i, k) => m + g.pos[i * 3 + e] * w[k], 0)), x = p[0] * s - c[0], z = p[2] - c[1], h = Math.round(p[1] * 100), a = Math.floor(((Math.atan2(x, z) / TAU + 1) % 1) * A); if (h < 0 || h >= H) continue; const d = Math.hypot(x, z); if (d > R[h][a]) R[h][a] = d; if (d > 0.03 && p[1] < low[a]) low[a] = p[1]; } }
  // Median über ±2 Winkel und ±2 cm: einzelne abstehende Eckpunkte zählen nicht
  const M = R.map((_, h) => Float32Array.from({ length: A }, (_, a) => { const l = []; for (let y = Math.max(0, h - 2); y <= Math.min(H - 1, h + 2); y++) for (let k = -3; k <= 3; k++) { const v = R[y][(a + k + A) % A]; if (v > 0) l.push(v); } l.sort((p, q) => p - q); return l.length ? l[l.length >> 1] : 0; }));
  const rad = (y, a) => { const f = Math.min(H - 1.001, Math.max(0, y * 100)), h = Math.floor(f), t = f - h, p = at(M[h], a), q = at(M[h + 1], a); return p && q ? p * (1 - t) + q * t : p || q; };
  return { low, rad };
}
const JOBS = [['legs_leder', 'male', { long: 1, from: 0.44, to: 0.098, spikes: true }], ['legs_leder', 'female', { spikes: true }], ['legs_stoffhose', 'male', { floor: 0.05 }], ['legs_stoffhose', 'female', { floor: 0.045 }]];
for (const [stem, sex, o] of JOBS) {
  const file = `${OUT}${stem}_${sex}.json`, j = JSON.parse(readFileSync(file, 'utf8')); for (const p of j.parts) if (p) delete p.hem;
  const raw = await wearMesh(stem, sex), full = applyPatch(raw, j), sk = await skinOf(stem, sex);
  raw.forEach((g0, k) => {
    const p = j.parts[k]; if (!p) return; const g = full[k], n = p.n, hem = { i: [], p: [] }, bone = { j: [], w: [] }, C = [0.124, -0.028]; let nl = 0, nz = 0, far = 0;
    const put = (i, x, y, z) => { hem.i.push(i); hem.p.push(Math.round(-x * 1e4), Math.round(y * 1e4), Math.round(-z * 1e4)); };
    if (o.floor) { for (let i = 0; i < n; i++) { const y = g.pos[i * 3 + 1]; if (y >= o.floor) continue; put(i, g.pos[i * 3], o.floor - (o.floor - y) * 0.12, g.pos[i * 3 + 2]); nz++; } p.hem = hem; console.log(stem, sex, 'Zipfel', nz); return; }
    const side = { 1: profile(g, 1, C), [-1]: profile(g, -1, C) };
    // Streckung je Winkel, damit der Saum überall `to` erreicht, weich über den Umfang
    let S = new Float32Array(A).fill(1); if (o.long) { const L = side[o.long].low; for (let a = 0; a < A; a++) S[a] = L[a] < 1 ? Math.max(1, (o.from - o.to) / (o.from - Math.max(o.to, L[a]))) : 1; for (let q = 0; q < 3; q++) S = S.map((v, a) => (S[(a + A - 1) % A] + 2 * v + S[(a + 1) % A]) / 4); }
    const J = sk.parts[k], swapSide = new Map(sk.l.map((b, q) => [b, sk.r[q]]).concat(sk.r.map((b, q) => [b, sk.l[q]])));
    for (let i = 0; i < n; i++) {
      const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], s = Math.sign(x); if (Math.abs(x) < 0.02 || y > (o.from ?? 0.32)) continue;
      const dx = Math.abs(x) - C[0], dz = z - C[1], a = Math.atan2(dx, dz); let r = Math.hypot(dx, dz), Y = y, hit = false; const ro = side[s].rad(y, a);
      const f = o.long === s ? at(S, a) : 1;
      if (f > 1.01) { Y = o.from - (o.from - y) * f; if (Y < o.to + 0.004) Y = o.to + 0.004 - (o.to + 0.004 - Y) * 0.15; const t = side[-s].rad(Math.max(Y, 0.12), a), b = ease((0.36 - Y) / 0.12) * ease((f - 1) / 0.2); if (t && ro) r += (Math.min(t, 0.082) - ro) * b; hit = true; nl++; }
      const lim = (f > 1.01 ? Math.min(0.084, (side[-s].rad(Math.max(Y, 0.12), a) || 0.08)) : ro) + 0.004; if (o.spikes && Y < 0.3 && y > 0.12 && ro && r > lim) { far = Math.max(far, r - lim); r = lim + (r - lim) * 0.12; hit = true; nz++; }
      if (!hit) continue; put(i, s * (C[0] + Math.sin(a) * r), Y, C[1] + Math.cos(a) * r);
      // Gewichte: das nächste Gegenstück am anderen Bein
      let best = -1, bd = 9; if (y - Y > 0.02) for (let q = 0; q < n; q++) { if (g0.pos[q * 3] * s > -0.02) continue; const d = Math.hypot(-g0.pos[q * 3] - s * (C[0] + Math.sin(a) * r), g0.pos[q * 3 + 1] - Y, g0.pos[q * 3 + 2] - (C[1] + Math.cos(a) * r)); if (d < bd) { bd = d; best = q; } }
      const q = best < 0 ? i : best, W = [0, 1, 2, 3].map((c) => [best < 0 ? J.j[q * 4 + c] : swapSide.get(J.j[q * 4 + c]) ?? J.j[q * 4 + c], Math.round(J.w[q * 4 + c] * 255)]); W[0][1] += 255 - W.reduce((m, [, w]) => m + w, 0); bone.j.push(...W.map(([b]) => b)); bone.w.push(...W.map(([, w]) => w));
    }
    if (hem.i.length) p.hem = { ...hem, ...bone }; console.log(stem, sex, 'verlängert', nl, 'Zacken', nz, 'weiteste', (far * 1000).toFixed(0), 'mm');
  });
  writeFileSync(file, JSON.stringify(j));
}
