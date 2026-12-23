// Hals einer Figur messen (Halbmesser je Winkel und Höhe, Ansatz an Schulter und Brust) und daran einen Stehkragen bauen; gemeinsam für Waffenrock (uniform.mjs) und Marinerock (marine.mjs)
import { clamp, sm } from './chart.mjs'; import { TAU, add, grid, hits, mix, sub, unit } from './build_parts.mjs';
/** B = Körpernetz, K = { cz, top, h } (Halsmitte, Kinnhöhe, Kragenhöhe) */
export function neckOf(B, K) {
  const bt = []; for (let i = 0; i < B.idx.length; i += 3) { const v = B.idx[i] * 3; if (B.pos[v + 1] > K.top - 0.42 && B.pos[v + 1] < K.top + 0.05 && Math.abs(B.pos[v]) < 0.3) bt.push(B.idx[i], B.idx[i + 1], B.idx[i + 2]); }
  // --- Hals messen: Halbmesser je Winkel und Höhe, Ansatz dort, wo Schulter und Brust beginnen
  const C = 72, HY = 48, y0 = K.top - 0.15, dy = 0.17 / (HY - 1), rad = grid(C, HY, (c, k) => { const a = (c / C) * TAU, h = hits(B.pos, bt, [0, y0 + k * dy, K.cz], [Math.sin(a), 0, Math.cos(a)], 0.3); return h.length ? h[0] : NaN; });
  const ringSmooth = (v, n, s = 1) => { for (let q = 0; q < n; q++) v = v.map((x, i) => x * 0.5 + (v[(i + s) % C] + v[(i - s + C) % C]) * 0.25); return v; };
  let seam = rad.map((r) => { let m = 9, k = HY - 1, at = 0; const upTo = Math.round(((K.top - 0.03) - y0) / dy); let kMin = 0; for (let q = 0; q <= upTo; q++) if (r[q] < m) { m = r[q]; kMin = q; } for (k = kMin; k >= 0; k--) if (!(r[k] < m + 0.016)) { at = k + 1; break; } return y0 + at * dy; }); seam = ringSmooth(seam, 26);
  const peak = [...seam], half = C / 2; for (const d of [1, -1]) { let m = 0; for (let k = 0; k <= half; k++) { const c = (d * k + C) % C; m = Math.max(m, seam[c]); if (k > C / 5) peak[c] = seam[c] + (m - seam[c]) * 0.72; } } const top = ringSmooth(peak, 10).map((v) => v + K.h);
  const bodyR = (c, y) => { const r = rad[((c % C) + C) % C], k = clamp((y - y0) / dy, 0, HY - 1.001), i = Math.floor(k), a = r[i], b = r[i + 1]; return Number.isNaN(a) ? b : Number.isNaN(b) ? a : a + (b - a) * (k - i); };
  // größter Halbmesser im Höhenband, rundum geglättet, nie unter dem Maß
  const band = (f, t, gap) => { const m = Array.from({ length: C }, (_, c) => { let v = 0; for (let y = f(c); y <= t(c); y += 0.004) v = Math.max(v, bodyR(c, y)); return v + gap; }); let v = ringSmooth(m, 10); for (let q = 0; q < 6; q++) v = ringSmooth(v.map((x, i) => Math.max(x, m[i])), 2); return v; };
  const lerpC = (v, a) => { const c = (((a / TAU) * C) % C + C) % C, i = Math.floor(c); return v[i] + (v[(i + 1) % C] - v[i]) * (c - i); };
  const rBase = band((c) => seam[c] + 0.002, (c) => seam[c] + 0.012, 0.0125), rTop = band((c) => top[c] - K.h * 0.4, (c) => top[c], 0.0115);
  const LV = 6, rv = Array.from({ length: LV + 1 }, (_, k) => band((c) => seam[c] + 0.002 + ((top[c] - seam[c]) * Math.max(0, k - 0.6)) / LV, (c) => seam[c] + 0.004 + ((top[c] - seam[c]) * Math.min(LV, k + 0.6)) / LV, 0.0118)); for (let q = 0; q < 2; q++) for (let k = 1; k < LV; k++) rv[k] = rv[k].map((x, c) => Math.max(x, (rv[k - 1][c] + rv[k + 1][c]) / 2)); const wallR = (a, v) => { const k = clamp(v) * (LV - 1e-6), i = Math.floor(k), A = lerpC(rv[i], a); return A + (lerpC(rv[i + 1], a) - A) * (k - i); };
  const polar = (a, r, y) => [Math.sin(a) * r, y, K.cz + Math.cos(a) * r];
  // Schulterfläche: Strahlen aus der Brustmitte nach außen (von dort ist sie überall frei zu sehen, auch der steile Nacken)
  const Oc = [0, (lerpC(seam, 0) + lerpC(seam, Math.PI / 2) + lerpC(seam, Math.PI) + lerpC(seam, -Math.PI / 2)) / 4 - 0.13, K.cz], ray = (a, f) => [Math.sin(a) * Math.cos(f), Math.sin(f), Math.cos(a) * Math.cos(f)], phi0 = (a) => Math.atan2(lerpC(seam, a) + 0.002 - Oc[1], lerpC(rBase, a)), reach = (a) => Math.hypot(lerpC(seam, a) + 0.002 - Oc[1], lerpC(rBase, a));
  const skinD = (a, f) => hits(B.pos, bt, Oc, ray(a, f), 0.4)[0] ?? NaN, layD = (pos, tris, a, f, one = false) => { const d = ray(a, f), b = skinD(a, f), h = hits(pos, tris, Oc, d, 0.45, one).filter((x) => Number.isNaN(b) || (x > b - 0.001 && x < b + 0.045)); return h.length ? h.at(-1) : NaN; };
  /** Winkel unter dem Kragenansatz (rad, positiv = weiter unten auf der Schulter) */
  const below = (p) => { const a = Math.atan2(p[0], p[2] - Oc[2]); return phi0(a) - Math.atan2(p[1] - Oc[1], Math.hypot(p[0], p[2] - Oc[2])); }, side = (p) => Math.abs(Math.atan2(p[0], p[2] - Oc[2]));
  return { bt, C, seam, top, bodyR, lerpC, rBase, rTop, wallR, polar, Oc, ray, phi0, reach, skinD, layD, below, side };
}
/** Gewichte für Kragen und Halsband: weiche Mischung aus 16 Stützstellen des Rocks rundum, unten und oben je eine (`rawN` = Eckpunkte vor dem Flicken) */
export function neckWeights(N, K, g, part, rawN) { const { polar, lerpC, rBase, rTop, seam } = N;
  const KN = 16, verts = []; part.forEach((k, i) => { if (k === 0 && i < rawN) verts.push(i); }); const knots = [0, 1].map((top) => Array.from({ length: KN }, (_, k) => { const a = (k / KN) * TAU, q = polar(a, lerpC(top ? rTop : rBase, a), lerpC(seam, a) + (top ? K.h * 0.8 : 0)); let b = 9, o = 0; for (const i of verts) { const d = Math.hypot(g.pos[i * 3] - q[0], g.pos[i * 3 + 1] - q[1], g.pos[i * 3 + 2] - q[2]); if (d < b) { b = d; o = i; } } return o; }));
  return (q) => { const a = Math.atan2(q[0], q[2] - K.cz), k = (((a / TAU) * KN) % KN + KN) % KN, i = Math.floor(k), f = k - i, v = clamp((q[1] - lerpC(seam, a)) / (K.h * 0.8)); return { s: [knots[0][i], knots[0][(i + 1) % KN], knots[1][i], knots[1][(i + 1) % KN]], w: [(1 - f) * (1 - v), f * (1 - v), (1 - f) * v, f * v] }; };
}
/** Stehkragen: Fuß auf dem Stoff, außen, Kante, innen und zwei Stirnseiten; vorn offen ab `A0` (rad), Enden um `slant` schräg; `pos`/`lay` = Stofflage, auf der er steht */
export function standCollar(G, N, K, pos, lay, uvOf, onNeck, A0 = 0.3, slant = 0.17) { const { lerpC, seam, top, wallR, polar, Oc, ray, phi0, reach, layD } = N, posAll = pos, outN = (q) => [q[0], 0.15, q[2] - K.cz];
  const ang = (u, v) => { const o = A0 + slant * v; return o + u * (TAU - 2 * o); }, foot = (a, w) => { const f = phi0(a) - 0.004 - (0.021 * w) / reach(a); let m = -1; for (const da of [-0.035, 0, 0.035]) for (const df of [-0.02, 0, 0.02]) { const d = layD(posAll, lay, a + da, f + df); if (d > m) m = d; } return add(Oc, ray(a, f), (m > 0 ? m : reach(a)) + 0.0014); };
  const NA = 91, NF = 4, feet = grid(NA, NF, (i, j, u, v) => foot(ang(u, 0), 1 - v * 0.9)); for (let j = 0; j < NF; j++) for (let q = 0; q < 6; q++) { const o = feet.map((f) => [...f[j]]); for (let i = 1; i < NA - 1; i++) { const D = (k) => Math.hypot(...sub(o[k], Oc)), d = D(i), m = (D(i - 1) + D(i + 1)) / 2; feet[i][j] = add(Oc, unit(sub(o[i], Oc)), Math.max(d, d * 0.5 + m * 0.5)); } }
  const wall = (a, v, o) => { const s = lerpC(seam, a), r = wallR(a, v); return polar(a, r + o, s + 0.004 + v * (lerpC(top, a) - s - 0.004)); }, TH = 0.0032, NV = 11;
  const outer = grid(NA, NV + 1 + NF, (i, j, u) => { if (j < NF) { const w = wall(ang(u, 0), 0, TH), f = feet[i][j]; return j < NF - 1 ? f : mix(f, w, 0.5); } const v = (j - NF) / NV, a = ang(u, v); return wall(a, v, TH + 0.0008 * Math.sin(9 * a) * v * (1 - v)); });
  G.grid(outer, grid(NA, NV + 1 + NF, (i, j, u, v) => uvOf('kragen', u, 0.92 - 0.8 * v)), onNeck, outN);
  const lip = grid(NA, 4, (i, j, u, v) => { const a = ang(u, 1), w = wall(a, 1, TH * (1 - v)); w[1] += 0.0014 * Math.sin(Math.PI * v); return w; }); G.grid(lip, grid(NA, 4, (i, j, u, v) => uvOf('kragen', u, 0.075 * (1 - v) + 0.01)), onNeck, (q) => [q[0], 1.5, q[2] - K.cz]);
  const inner = grid(NA, 5, (i, j, u, v) => wall(ang(u, v), v, 0)); G.grid(inner, grid(NA, 5, (i, j, u, v) => uvOf('futter', u, 1 - v)), onNeck, (q) => [-q[0], 0, K.cz - q[2]]);
  for (const e of [0, 1]) { const cap = grid(NV + 1, 4, (i, j, u, v) => { const w = wall(ang(e, u), u, TH * v), t = [Math.cos(ang(e, u)), 0, -Math.sin(ang(e, u))]; return add(w, t, (e ? 1 : -1) * 0.0012 * Math.sin(Math.PI * v)); }); G.grid(cap, grid(NV + 1, 4, (i, j, u, v) => uvOf('kragen', 0.1 + u * 0.12, 0.02 + v * 0.05)), onNeck, (q) => { const a = Math.atan2(q[0], q[2] - K.cz); return [Math.cos(a) * (e ? 1 : -1), 0, -Math.sin(a) * (e ? 1 : -1)]; }); }
  return { wall, ang };
}
