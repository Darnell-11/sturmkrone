// Karte ↔ Stoff: Lage, Achsen (u, v, Fläche) und Teil-Nummer je Bildpunkt einer Kleiderkarte; gemeinsam für die Karten-Werkzeuge (robe_cloth.mjs, rock_maps.mjs)
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), sm = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Teile des Netzes, größtes zuerst (verschweißt über die Lage) → Nummer je Eckpunkt */
export function pieces(g) {
  const n = g.pos.length / 3, id = new Map(), par = [], w = new Int32Array(n), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((e) => Math.round(g.pos[i * 3 + e] * 2e4)).join(); if (!id.has(k)) { id.set(k, par.length); par.push(par.length); } w[i] = id.get(k); }
  for (let t = 0; t < g.idx.length; t += 3) for (const e of [1, 2]) par[find(w[g.idx[t + e]])] = find(w[g.idx[t]]);
  const cnt = new Map(), r = [...w].map((v) => find(v)); for (const v of r) cnt.set(v, (cnt.get(v) ?? 0) + 1); const big = [...cnt].sort((a, b) => b[1] - a[1]).map((q) => q[0]), at = new Map(big.map((q, i) => [q, i])); return r.map((v) => at.get(v));
}
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
/** P = Lage (m), F = Achsen u, v, Fläche (je 3), N = weiche Normale, K = Teil + 1 (0 = frei), G = Dreieck; `grow` Bildpunkte Rand laufen mit */
export function chart(g, T, part = null, grow = 5) {
  const N = T * T, P = new Float32Array(N * 3).fill(NaN), F = new Float32Array(N * 9), S = new Float32Array(N * 3), K = new Uint8Array(N), G = new Int32Array(N).fill(-1);
  for (const gr of grow ? [0, grow] : [0]) for (let t = 0; t < g.idx.length; t += 3) {
    const I = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], X = I.map((i) => g.uv[i * 2] * T), Y = I.map((i) => g.uv[i * 2 + 1] * T), d = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(d) < 1e-6) continue;
    const V = I.map((i) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]), a1 = V[1].map((v, e) => v - V[0][e]), a2 = V[2].map((v, e) => v - V[0][e]), U = a1.map((v, e) => (v * (Y[2] - Y[0]) - a2[e] * (Y[1] - Y[0])) / d), W = a1.map((v, e) => (a2[e] * (X[1] - X[0]) - v * (X[2] - X[0])) / d), fr = [...unit(U), ...unit(W), ...unit([a1[1] * a2[2] - a1[2] * a2[1], a1[2] * a2[0] - a1[0] * a2[2], a1[0] * a2[1] - a1[1] * a2[0]])];
    for (let y = Math.max(0, Math.floor(Math.min(...Y)) - gr); y <= Math.min(T - 1, Math.max(...Y) + gr); y++) for (let x = Math.max(0, Math.floor(Math.min(...X)) - gr); x <= Math.min(T - 1, Math.max(...X) + gr); x++) {
      const o = y * T + x; let a = ((x + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (y + 0.5 - Y[0])) / d, b = ((X[1] - X[0]) * (y + 0.5 - Y[0]) - (x + 0.5 - X[0]) * (Y[1] - Y[0])) / d;
      if (gr) { if (K[o]) continue; a = clamp(a); b = clamp(b, 0, 1 - a); if (Math.hypot(X[0] + (X[1] - X[0]) * a + (X[2] - X[0]) * b - x - 0.5, Y[0] + (Y[1] - Y[0]) * a + (Y[2] - Y[0]) * b - y - 0.5) > gr) continue; } else if (a < -0.001 || b < -0.001 || a + b > 1.001) continue;
      const c = 1 - a - b; for (let e = 0; e < 3; e++) { P[o * 3 + e] = V[0][e] * c + V[1][e] * a + V[2][e] * b; S[o * 3 + e] = g.nor[I[0] * 3 + e] * c + g.nor[I[1] * 3 + e] * a + g.nor[I[2] * 3 + e] * b; } F.set(fr, o * 9); K[o] = (part ? part[I[0]] : 0) + 1; G[o] = t / 3; } }
  return { P, F, N: S, K, G };
}
/** Höhenfeld (m) am Ort p → Neigung für die Normalenkarte (grün läuft gegen die v-Achse des Bildes, wie im Spiel) */
export function tilt(h, p, F, o, E = 0.0008) { const h0 = h(p), g = [0, 1, 2].map((e) => { const q = [...p]; q[e] += E; const r = [...p]; r[e] -= E; return (h(q) - h(r)) / (2 * E); }); return { h: h0, u: -(g[0] * F[o * 9] + g[1] * F[o * 9 + 1] + g[2] * F[o * 9 + 2]), v: g[0] * F[o * 9 + 3] + g[1] * F[o * 9 + 4] + g[2] * F[o * 9 + 5] }; }
