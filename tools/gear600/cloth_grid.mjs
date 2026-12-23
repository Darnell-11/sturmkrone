// Stoffgitter langer Kleider (src/gear600/clothSolve.ts): misst Bahnen, Reihen, Ruhelage und Auswärtsrichtungen am Kleid und die Glieder an Hosen, Stiefeln und Haut
// und schreibt sie als `parts[0].grid` in die Flicken-Datei. Die geschützten Dateien werden nur gelesen.
// Aufruf: node tools/gear600/cloth_grid.mjs <stück …> [schreiben]
import { existsSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { HERO, loadFigure } from './figure.mjs'; import { applyPatch, wearMesh } from './patch_wear.mjs';
import { ClothSolver } from '../../src/gear600/clothSolve.ts';
const OUT = 'public/assets/gear600/wear/', r4 = (v) => Math.round(v * 1e4);
/** Je Kleid: Bahnen (Grad ab vorn), oberste Reihe und Übergang über dem Hüftgelenk (m, je Körper), Reihen, Schlitz-Oberkante, Glieder, Freiraum-Zuschlag */
export const GARMENTS = {
  top_robe: { loose: 0.004, extra: { all: 0.016, LowerLeg: 0.03, Foot: 0.024 }, phi: [11, 34, 58, 82, 106, 130, 155, 180, 205, 230, 254, 278, 302, 326, 349], top: 0.105, band: 0.15, rows: 9, slit: { male: 0.56, female: 0.5 }, anchor: () => ({ J_Bip_C_Hips: 1 }), limbs: ['UpperLeg', 'LowerLeg', 'Foot'], stiff: [1, 0.85, 0.7, 0.5, 0.35, 0.25, 0.2, 0.2, 0.2], rate: [0, 30, 26, 22, 19, 17, 15, 14, 13] },
  // offene Mäntel: Bahnen von Vorderkante zu Vorderkante
  top_gehrock: { loose: 0.004, extra: 0.016, phi: [51, 66, 82, 98, 114, 131, 148, 164, 180, 196, 212, 229, 246, 262, 278, 294, 309], top: 0.06, band: 0.14, rows: 7, limbs: ['UpperLeg', 'LowerLeg', 'Foot'], stiff: [1, 0.85, 0.65, 0.45, 0.35, 0.25, 0.25], rate: [0, 30, 25, 21, 18, 16, 15] },
  top_waffenrock: { loose: 0.004, extra: 0.016, phi: [9, 30, 50, 70, 90, 111, 133, 156, 180, 204, 227, 249, 270, 290, 310, 330, 351], top: 0.06, band: 0.14, rows: 7, slit: { male: 0.83, female: 0.77 }, limbs: ['UpperLeg', 'LowerLeg', 'Foot'], stiff: [1, 0.85, 0.65, 0.5, 0.4, 0.35, 0.35], rate: [0, 30, 25, 21, 18, 16, 15] },
  // Umhang: hängt an den Schultern, weicht Armen, Rumpf und Beinen aus
  cape_kapitaen: { loose: 0.02, give: 0.08, sewn: [0, 990 / 2048], extra: { all: 0.03, UpperArm: 0.045, Hand: 0.025, UpperLeg: 0.05, LowerLeg: 0.05 }, phi: [96, 109, 122, 134, 145, 156, 168, 180, 192, 204, 215, 226, 238, 251, 264], at: { male: 1.31, female: 1.2 }, axis: { male: 0.12, female: 0.1 }, band: 0.1, rows: 12, frame: 'J_Bip_C_UpperChest', limbs: ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot', 'Hips', 'Spine', 'Chest'], stiff: [1, 0.75, 0.55, 0.4, 0.3, 0.22, 0.18, 0.15, 0.15, 0.15, 0.15, 0.15], rate: [0, 28, 24, 21, 18, 17, 16, 15, 14, 13, 12, 12] },
};
/** größtes zusammenhängendes Stück (Eckpunkte gleicher Lage zählen als einer) */
export function mainShell(pos, idx) {
  const n = pos.length / 3, at = new Map(), rep = new Int32Array(n), up = new Int32Array(n), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < n; i++) { const k = `${r4(pos[i * 3])},${r4(pos[i * 3 + 1])},${r4(pos[i * 3 + 2])}`; if (!at.has(k)) at.set(k, i); rep[i] = at.get(k); up[i] = i; }
  for (let t = 0; t < idx.length; t += 3) { const a = find(rep[idx[t]]); up[find(rep[idx[t + 1]])] = a; up[find(rep[idx[t + 2]])] = find(a); }
  const c = new Map(); for (let i = 0; i < n; i++) { const g = find(rep[i]); c.set(g, (c.get(g) ?? 0) + 1); }
  const best = [...c].sort((a, b) => b[1] - a[1])[0][0]; return (i) => find(rep[i]) === best;
}
/** äußerster Treffer eines waagrechten Strahls von (ax, y, az) in Richtung (dx, dz) */
export function hit(pos, tris, ax, y, az, dx, dz) {
  let best = -1; for (const [a, b, c] of tris) { const Y = [pos[a * 3 + 1], pos[b * 3 + 1], pos[c * 3 + 1]]; if (Math.min(...Y) > y || Math.max(...Y) < y) continue;
    const cut = []; for (const [p, q] of [[a, b], [b, c], [c, a]]) { const y0 = pos[p * 3 + 1], y1 = pos[q * 3 + 1]; if ((y0 - y) * (y1 - y) > 0 || Math.abs(y1 - y0) < 1e-9) continue; const s = (y - y0) / (y1 - y0); cut.push([pos[p * 3] + (pos[q * 3] - pos[p * 3]) * s - ax, pos[p * 3 + 2] + (pos[q * 3 + 2] - pos[p * 3 + 2]) * s - az]); }
    if (cut.length < 2) continue; const [P, Q] = cut, ex = Q[0] - P[0], ez = Q[1] - P[1], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-9) continue; const t = (P[0] * ez - P[1] * ex) / D, s = (P[0] * dz - P[1] * dx) / D; if (s >= -1e-6 && s <= 1 + 1e-6 && t > best) best = t; }
  return best;
}
/** Glieder als Kugeln: Mitte und 88-%-Halbmesser der Hosen (ohne Pluderhose), Stiefel, Ärmel und Handschuhe je Abschnitt des Knochens, Rumpf als zwei Kugeln
 * nebeneinander; `extra` (m, je Glied oder für alle) deckt den Durchhang zwischen zwei Bahnen */
const NEXT = { UpperLeg: 'LowerLeg', LowerLeg: 'Foot', Foot: 'ToeBase', UpperArm: 'LowerArm', LowerArm: 'Hand', Hand: 'Middle1', Hips: 'Spine', Spine: 'Chest', Chest: 'UpperChest', UpperChest: 'Neck' }, cache = new Map();
async function clothes(sex) {
  if (cache.has(sex)) return cache.get(sex);
  const all = [], J = {}; for (const f of readdirSync(`${HERO}wear`).filter((f) => /^(legs|feet|hands|top)_/.test(f) && f.endsWith(`_${sex}.glb`) && !/schaerpe|robe/.test(f))) { const g = await loadFigure(`${HERO}wear/${f}`); Object.assign(J, { ...g.joints, ...J }); for (const p of g.parts) all.push([f.split('_')[0], p]); }
  cache.set(sex, { all, J }); return cache.get(sex);
}
export async function limbBalls(sex, limbs, extra) {
  const { all, J } = await clothes(sex), names = [], balls = [], cut = (a, f) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };
  for (const S of ['L', 'R', 'C']) for (const b of limbs) {
    const mid = /Hips|Spine|Chest/.test(b); if (mid !== (S === 'C')) continue;
    const A = J[`J_Bip_${S}_${b}`], B = J[`J_Bip_${S}_${NEXT[b]}`] ?? (b === 'Hand' ? [0, 1, 2].map((e) => A[e] + (A[e] - J[`J_Bip_${S}_LowerArm`][e]) * 0.4) : null), k = names.push(`J_Bip_${S}_${b}`) - 1, L = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), steps = b === 'Foot' ? 3 : b === 'Hand' ? 2 : Math.max(1, Math.round(L / 0.055)), dir = [0, 1, 2].map((e) => (B[e] - A[e]) / L), add = typeof extra === 'number' ? extra : extra[b] ?? extra.all, kind = mid ? (b === 'Hips' ? /top|legs/ : /top/) : /Leg|Foot/.test(b) ? /legs|feet/ : /Hand/.test(b) ? /hands/ : /top|hands/;
    // Rumpf: am Gesäß eine Kugel tiefer, und je Kleid gemessen (der abstehende Saum der Lederweste ginge im Mittel aller Oberteile unter)
    for (let s = b === 'UpperLeg' ? 1 : b === 'UpperArm' ? 2 : b === 'Hips' ? -1 : 0; s < steps; s++) { const f = (s + 0.5) / steps, C = [0, 1, 2].map((e) => A[e] + (B[e] - A[e]) * f), pts = [];
      const own = []; for (const [name, p] of all) if (kind.test(name)) { const from = pts.length; for (let i = 0; i < p.pos.length; i += 3) { if (!mid && (Math.sign(p.pos[i]) !== Math.sign(A[0]) || Math.abs(p.pos[i]) < 0.004)) continue; const v = [p.pos[i] - A[0], p.pos[i + 1] - A[1], p.pos[i + 2] - A[2]], t = v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]; if (Math.abs(t - f * L) > (0.6 * L) / steps) continue; const q = v.map((x, e) => x - dir[e] * t); if (Math.hypot(...q) < (mid ? 0.24 : /Arm|Hand/.test(b) ? 0.11 : 0.2)) pts.push(q); } if (mid && pts.length - from > 30) own.push(pts.slice(from)); }
      if (mid) { const X = pts.map((p) => Math.abs(p[0])), Z = pts.map((p) => p[2]), w = cut(X, 0.88), z0 = Math.min(cut(Z, 0.06), ...own.map((o) => cut(o.map((p) => p[2]), 0.04))), z1 = cut(Z, 0.9), r = (z1 - z0) / 2; for (const m of [-1, 1]) balls.push(k, r4(m * Math.max(0, w - r)), r4(C[1]), r4(-(C[2] + (z0 + z1) / 2)), r4(r + add)); continue; }
      const arm = /Arm|Hand/.test(b); let r = b === 'Foot' ? 0.055 : b === 'Hand' ? 0.05 : arm ? 0.06 : 0.07, c = [0, 0, 0]; if (pts.length > 20 && b !== 'Foot') { const lo = [0, 1, 2].map((e) => cut(pts.map((p) => p[e]), 0.06)), hi = [0, 1, 2].map((e) => cut(pts.map((p) => p[e]), 0.94)); c = [0, 1, 2].map((e) => (lo[e] + hi[e]) / 2); r = arm ? Math.max(hi[1] - lo[1], hi[2] - lo[2]) / 2 : Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 2; }
      balls.push(k, r4(-(C[0] + c[0])), r4(C[1] + c[1]), r4(-(C[2] + c[2])), r4(r + add)); } }
  return { names, balls };
}
/** Anker je Bahn aus den Gewichten des Kleids rund um die oberste Reihe (so gibt es keinen Knick zum festen Teil darüber) */
function autoAnchor(P, own, at, C) {
  const per = Array.from({ length: C }, () => new Map()), n = P.pos.length / 3;
  for (let c = 0; c < C; c++) { const p = at(0, c), near = []; for (let i = 0; i < n; i++) if (own(i)) { const d = Math.hypot(P.pos[i * 3] - p[0], (P.pos[i * 3 + 1] - p[1]) * 1.5, P.pos[i * 3 + 2] - p[2]); near.push([d, i]); } near.sort((a, b) => a[0] - b[0]);
    for (const [d, i] of near.slice(0, 40)) for (let e = 0; e < 4; e++) { const w = P.jw[i][e] / (0.02 + d); if (w) per[c].set(P.jn[P.ji[i][e]], (per[c].get(P.jn[P.ji[i][e]]) ?? 0) + w); } }
  const all = new Map(); for (const m of per) { const s = [...m.values()].reduce((a, b) => a + b, 0); for (const [k, v] of m) { m.set(k, v / s); all.set(k, Math.max(all.get(k) ?? 0, v / s)); } }
  const names = [...all].filter(([, v]) => v > 0.08).map(([k]) => k), aw = per.flatMap((m) => { const s = names.reduce((a, k) => a + (m.get(k) ?? 0), 0); return names.map((k) => Math.round(((m.get(k) ?? 0) / s) * 255)); });
  return { names, aw };
}
/** Neu gebautes Kleid (`add`): Netz mit Gewichten aus den Quellpunkten; die Außenlage erkennt man an ihrem Feld der Karte (`sewn`: Höhe von … bis) */
export async function sewnPart(stem, sex, P) {
  const g = applyPatch(await wearMesh(stem, sex), JSON.parse(readFileSync(`${OUT}${stem}_${sex}.json`)))[0], n0 = P.pos.length / 3, n = g.pos.length / 3, base = n - g.src.s.length / 4, ji = [...P.ji], jw = [...P.jw];
  if (base !== n0) throw new Error(`${stem}: nur für Netze ohne Zwischenpunkte`);
  for (let i = base; i < n; i++) { const m = new Map(), o = (i - base) * 4; for (let k = 0; k < 4; k++) { const w = g.src.w[o + k] / 255, q = g.src.s[o + k]; if (w) for (let c = 0; c < 4; c++) if (P.jw[q][c]) m.set(P.ji[q][c], (m.get(P.ji[q][c]) ?? 0) + P.jw[q][c] * w); } const e = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4), t = e.reduce((s, v) => s + v[1], 0) || 1; while (e.length < 4) e.push([0, 0]); ji.push(e.map(([b]) => b)); jw.push(e.map(([, w]) => w / t)); }
  return { ...P, pos: g.pos, idx: g.idx, uv: g.uv, ji, jw, base };
}
export async function gridOf(stem, sex, cfg = GARMENTS[stem]) {
  const g = await loadFigure(`${HERO}wear/${stem}_${sex}.glb`), P = cfg.sewn ? await sewnPart(stem, sex, g.parts[0]) : g.parts[0], own = cfg.sewn ? (i) => i >= P.base && P.uv[i * 2 + 1] > cfg.sewn[0] && P.uv[i * 2 + 1] < cfg.sewn[1] : mainShell(P.pos, P.idx), J = g.joints, hipY = J.J_Bip_L_UpperLeg[1], C = cfg.phi.length, R = cfg.rows;
  const tris = []; for (let t = 0; t < P.idx.length; t += 3) if (own(P.idx[t])) tris.push([P.idx[t], P.idx[t + 1], P.idx[t + 2]]);
  let low = 9; for (let i = 0; i < P.pos.length; i += 3) if (own(i / 3)) low = Math.min(low, P.pos[i + 1]);
  const top = cfg.at?.[sex] ?? hipY + cfg.top, ys = Array.from({ length: R }, (_, r) => top + ((low - top) * r) / (R - 1)), mid = []; for (let i = 0; i < P.pos.length; i += 3) if (own(i / 3) && Math.abs(P.pos[i + 1] - (top + low) / 2) < 0.12) mid.push(P.pos[i + 2]);
  mid.sort((a, b) => a - b); const axis = [0, cfg.axis?.[sex] ?? (mid[Math.floor(mid.length * 0.03)] + mid[Math.floor(mid.length * 0.97)]) / 2], rad = Array.from({ length: R }, () => new Array(C));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const a = (cfg.phi[c] * Math.PI) / 180; rad[r][c] = -1; for (const o of r === R - 1 ? [0.012, 0.02, 0.03, 0.045, 0.06] : [0, 0.012, -0.012]) { rad[r][c] = hit(P.pos, tris, axis[0], ys[r] + o, axis[1], Math.sin(a), Math.cos(a)); if (rad[r][c] > 0.02) break; } }
  // Bahnen am Schlitz: wo unten kein Stoff mehr ist, läuft die Bahn der Nachbarbahn nach (nur gedachte Knoten)
  const gone = []; for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) if (rad[r][c] < 0.02) gone.push([r, c]);
  for (let again = true, k = 0; again && k < C; k++) { again = false; const next = []; for (const [r, c] of gone) { if (rad[r][c] > 0.02) continue; const up = r ? rad[r - 1][c] : -1, n = c < C / 2 ? c + 1 : c - 1; if (rad[r][n] > 0.02) next.push([r, c, rad[r][n] * 1.02]); else if (up > 0.02) next.push([r, c, up * 1.03]); else again = true; } for (const [r, c, v] of next) rad[r][c] = v; }
  if (gone.length) console.log(`${stem} ${sex} ohne Stoff (Reihe.Bahn): ${gone.map((q) => q.join('.')).join(' ')}`);
  // ruhige Ruhelage: halbe Glättung rundum (Falten bleiben Sache des Netzes)
  const soft = rad.map((q, r) => q.map((v, c) => { const l = c ? c - 1 : C - 1, n = c < C - 1 ? c + 1 : 0; return (c === 0 || c === C - 1) && ys[r] < (cfg.slit?.[sex] ?? 9) ? v : v * 0.5 + (q[l] + q[n]) * 0.25; }));
  const at = (r, c) => { const a = (cfg.phi[c] * Math.PI) / 180; return [axis[0] + Math.sin(a) * soft[r][c], ys[r], axis[1] + Math.cos(a) * soft[r][c]]; };
  const rest = [], out = [], closed = ys.filter((y) => y >= (cfg.slit?.[sex] ?? 9)).length;
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const p = at(r, c); rest.push(r4(-p[0]), r4(p[1]), r4(-p[2]));
    // auswärts: quer zur Bahn am Umriss, in der unteren Hälfte vor allem vor und zurück (dorthin schwingen die Beine)
    const ring = cfg.slit, l = at(r, c ? c - 1 : ring ? C - 1 : 0), n = at(r, c < C - 1 ? c + 1 : ring ? 0 : C - 1); let nx = n[2] - l[2], nz = -(n[0] - l[0]); const a = (cfg.phi[c] * Math.PI) / 180; if (nx * Math.sin(a) + nz * Math.cos(a) < 0) { nx = -nx; nz = -nz; } const m = Math.hypot(nx, nz); nx /= m; nz /= m; out.push(Math.round(-nx * 1e3), Math.round(-nz * 1e3)); }
  const own2 = cfg.anchor ? Object.entries(cfg.anchor(sex)) : null, A = own2 ? { names: own2.map(([n]) => n), aw: Array.from({ length: C }, () => own2.map(([, w]) => Math.round(w * 255))).flat() } : autoAnchor(P, own, at, C), { names, balls } = await limbBalls(sex, cfg.limbs, cfg.extra ?? 0.012);
  const d = { axis: [r4(-axis[0]), r4(-axis[1])], phi: cfg.phi, ys: ys.map(r4), closed, band: r4(cfg.at ? cfg.at[sex] + cfg.band : hipY + cfg.band), rest, out, free: new Array(R * C).fill(0), anchor: A.names, aw: A.aw, frame: cfg.frame ?? 'J_Bip_C_Hips', limbs: names, balls, stiff: cfg.stiff, rate: cfg.rate, ...(cfg.give ? { give: r4(cfg.give) } : {}) };
  // Freiraum: in der Ruhelage verlangt kein Glied etwas
  const s = new ClothSolver(d), one = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; for (let k = 0; k < names.length; k++) s.limbM.set(one, k * 12); for (let k = 0; k < A.names.length; k++) s.anchorM.set(one, k * 12); s.frameM.set(one); d.free.fill(9e4); const q = new ClothSolver(d); q.limbM.set(s.limbM); q.anchorM.set(s.anchorM); q.frameM.set(one); q.step(0);
  d.free = Array.from({ length: R * C }, (_, i) => Math.min(r4(cfg.loose ?? 9), r4(q.slack(i))));
  return d;
}
if (process.argv[1]?.endsWith('cloth_grid.mjs')) for (const stem of process.argv.slice(2).filter((a) => a !== 'schreiben')) for (const sex of ['male', 'female']) {
  const d = await gridOf(stem, sex), C = d.phi.length, file = `${OUT}${stem}_${sex}.json`;
  console.log(stem, sex, 'Reihen', d.ys.map((y) => (y / 1e4).toFixed(2)).join(' '), 'geschlossen', d.closed, 'Kugeln', d.balls.length / 5, 'Achse', d.axis.join());
  for (let r = 0; r < d.ys.length; r++) console.log('  Halbmesser', d.phi.map((_, c) => (Math.hypot(d.rest[(r * C + c) * 3] - d.axis[0], d.rest[(r * C + c) * 3 + 2] - d.axis[1]) / 100).toFixed(0).padStart(3)).join(''), ' frei (cm)', d.phi.map((_, c) => (d.free[r * C + c] / 100).toFixed(0).padStart(3)).join(''));
  if (process.argv.includes('schreiben')) { const j = JSON.parse(readFileSync(file)); j.parts[0].grid = d; if (stem === 'top_robe') delete j.parts[0].hem; writeFileSync(file, JSON.stringify(j)); console.log('  geschrieben', file); }
}
