// Robe: der Stoff war eine glatte helle Fläche ohne Falten und Faden (wirkte wie Papier), am Gesäß lag eine dunkle Querfalte aus dem Netz. Hier bekommt sie Leinen mit
// gelegten Falten: unter dem Gürtel gerafft, zum Saum hin weite Bahnen, an den Ärmeln Querfalten, dazu Faden, Saumnaht und weiche Eckpunkt-Normalen im Rock.
// Die geschützten Karten und Netze bleiben unverändert (eigener Kartensatz + `turn` in der Flicken-Datei). Aufruf: node tools/gear600/robe_cloth.mjs [--out=<ordner>]
import { readFileSync, writeFileSync } from 'node:fs'; import sharp from 'sharp';
import { wearMesh } from './patch_wear.mjs'; import { chart, clamp, pieces, sm, tilt } from './chart.mjs';
const H = 'public/assets/characters/hero495/wear/', OWN = 'public/assets/gear600/wear/', O = process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? OWN, stem = 'top_robe';
const raw = async (k) => sharp(`${H}${stem}_${k}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), { data: col, info } = await raw('col'), { data: nrm } = await raw('nrm'), { data: orm } = await raw('orm'), T = info.width, N = T * T;
const rnd = (i) => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }, val = (x) => { const i = Math.floor(x), f = x - i, t = f * f * (3 - 2 * f); return rnd(i) * (1 - t) + rnd(i + 1) * t; };
/** weiche Falte: runder Rücken, engeres Tal (0 … 1) */
const ridge = (t) => { const s = 0.5 + 0.5 * Math.cos(t); return s * s * (3 - 2 * s) * 0.45 + s * 0.55; };
const BODY = { male: { belt: 1.075, hem: 0.2, neck: 1.5, arm: 0.2 }, female: { belt: 1.0, hem: 0.17, neck: 1.38, arm: 0.17 } };
const linen = (o) => { const r = col[o * 3], g = col[o * 3 + 1], b = col[o * 3 + 2]; return Math.min(r, g, b) > 140 && Math.max(r, g, b) - Math.min(r, g, b) < 42; };
const field = (b) => (p) => {
  const [x, y, z] = p, ax = Math.abs(x); let h = 0;
  const arm = y > b.neck - 0.24; if (!arm || ax < b.arm + 0.06) { const a = Math.atan2(x, z), far = arm ? 1 - sm(b.arm, b.arm + 0.05, ax) : 1, d = b.belt - y;
    // Bahnen: unregelmäßig gelegt, wandern nach unten leicht
    const q = a + 0.05 * Math.sin(5.1 * y + 2 * a), wide = ridge(15 * q + 1.1 * Math.sin(2 * a + 0.7) + 0.7 * Math.sin(5 * a - 1.3)) + 0.45 * ridge(26 * q + 1.7 * Math.sin(3 * a + 2.1)), k = sm(0.05, 0.5, d);
    h += far * wide * 0.0052 * k;
    // Raffung am Gürtel, nach oben und unten auslaufend
    const g = Math.exp(-((Math.max(0, d - 0.012) / 0.13) ** 2)) * (d > 0 ? 1 : 0) + Math.exp(-((Math.max(0, -d - 0.03) / 0.09) ** 2)) * (d <= 0 ? 0.8 : 0); h += far * g * 0.0021 * ridge(44 * a + 2.2 * Math.sin(3 * a) + 1.1 * Math.sin(7 * a + 0.4)); }
  if (arm && ax > b.arm - 0.02) { const k = sm(b.arm - 0.02, b.arm + 0.05, ax), a = Math.atan2(z, y - b.neck + 0.1), s = ax / 0.036 + 0.55 * Math.sin(a + 0.4) + 0.35 * Math.sin(2 * a - ax * 20); h += k * 0.0021 * ridge(2 * Math.PI * s) * (0.35 + 0.65 * val(ax * 13 + 0.5 * Math.sin(a))); }
  return h;
};
const done = new Uint8Array(N); let on = 0;
// Mittelton des Leinens
const M = [0, 0, 0]; let mn = 0; const meshes = {}; for (const sex of ['male', 'female']) { const [g] = await wearMesh(stem, sex); meshes[sex] = { g, part: pieces(g) }; meshes[sex].map = chart(g, T, meshes[sex].part, 6); }
for (let o = 0; o < N; o++) if (meshes.male.map.K[o] && linen(o)) { mn++; for (let e = 0; e < 3; e++) M[e] += col[o * 3 + e]; } M.forEach((v, e) => { M[e] = v / mn; });
for (const sex of ['male', 'female']) { const { map } = meshes[sex], f = field(BODY[sex]);
  for (let o = 0; o < N; o++) { if (!map.K[o] || done[o] || !linen(o)) continue; done[o] = 1; on++;
    const x = o % T, y = (o / T) | 0, p = [map.P[o * 3], map.P[o * 3 + 1], map.P[o * 3 + 2]], t = tilt(f, p, map.F, o, 0.0012), low = BODY[sex].hem;
    // Leinenfaden: Kette und Schuss mit Verdickungen
    const warp = Math.sin((x * 2 * Math.PI) / 3.1) * (0.6 + 0.8 * rnd(x * 3.7 + Math.floor(y / 34) * 91)), weft = Math.sin((y * 2 * Math.PI) / 3.1) * (0.6 + 0.8 * rnd(y * 5.3 + Math.floor(x / 34) * 57)), slub = (rnd(x * 1.7 + Math.floor((y + rnd(x) * 90) / 90) * 13.1) + rnd(y * 2.3 + Math.floor((x + rnd(y + 7) * 90) / 90) * 17.9) - 1) * 0.5;
    const cloud = val(p[0] * 23 + p[1] * 9 + 40) * val(p[1] * 17 - p[2] * 21 + 80) - 0.25, dip = clamp(t.h / 0.0062), hem = sm(low + 0.035, low - 0.02, p[1]), stain = hem * (0.4 + 0.6 * val(p[0] * 60 + p[2] * 47 + 9));
    const lum = (0.86 + 0.15 * dip) * (1 + 0.03 * slub + 0.012 * (warp + weft) + 0.035 * cloud) * (1 - 0.1 * stain); for (let e = 0; e < 3; e++) { const c = M[e] * 0.72 + col[o * 3 + e] * 0.28; col[o * 3 + e] = Math.round(clamp(c * lum * [1.005, 1, 0.985][e] - stain * [2, 5, 11][e], 0, 255)); }
    const nx = nrm[o * 3] / 127.5 - 1, ny = nrm[o * 3 + 1] / 127.5 - 1, nz = Math.max(0.3, nrm[o * 3 + 2] / 127.5 - 1), u = (nx / nz) * 0.5 + clamp(t.u, -0.9, 0.9) + 0.05 * Math.cos((x * 2 * Math.PI) / 3.1), v = (ny / nz) * 0.5 + clamp(t.v, -0.9, 0.9) + 0.05 * Math.cos((y * 2 * Math.PI) / 3.1), l = Math.hypot(u, v, 1);
    nrm[o * 3] = Math.round((u / l) * 127.5 + 127.5); nrm[o * 3 + 1] = Math.round((v / l) * 127.5 + 127.5); nrm[o * 3 + 2] = Math.round((1 / l) * 127.5 + 127.5);
    orm[o * 3] = Math.round(clamp(orm[o * 3] * 0.35 + 255 * 0.65 * (0.72 + 0.28 * dip), 0, 255)); orm[o * 3 + 1] = Math.round(clamp(226 + 10 * slub - 6 * dip, 0, 255)); orm[o * 3 + 2] = 0; } }
console.log('Leinen', on, 'Bildpunkte, Ton', M.map(Math.round).join(' '));
const save = (d, k, q) => sharp(d, { raw: { width: T, height: T, channels: 3 } }).webp({ quality: q, effort: 6 }).toFile(`${O}${stem}_${k}.webp`); await save(col, 'col', 88); await save(nrm, 'nrm', 90); await save(orm, 'orm', 86);
if (O !== OWN) { for (const [d, k] of [[col, 'col'], [nrm, 'nrm'], [orm, 'orm']]) await sharp(d, { raw: { width: T, height: T, channels: 3 } }).png().toFile(`${O}${stem}_${k}.png`); }
// weiche Normalen im Rock: Mittel der Außenflächen im Umkreis (die Delle unter dem Gesäß und eckige Bahnen verschwinden, die Falten macht das Relief)
if (O === OWN) for (const sex of ['male', 'female']) { const { g, part } = meshes[sex], file = `${OWN}${stem}_${sex}.json`, j = JSON.parse(readFileSync(file)), b = BODY[sex], R = 0.075, faces = [];
  for (let t = 0; t < g.idx.length; t += 3) { const I = [0, 1, 2].map((e) => g.idx[t + e]); if (part[I[0]]) continue; const V = I.map((i) => [0, 1, 2].map((e) => g.pos[i * 3 + e])); if (V[0][1] > b.belt + 0.05) continue; const a = V[1].map((v, e) => v - V[0][e]), c = V[2].map((v, e) => v - V[0][e]); faces.push({ m: [0, 1, 2].map((e) => (V[0][e] + V[1][e] + V[2][e]) / 3), n: [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]] }); }
  const turn = j.parts[0].turn ?? { i: [], n: [] }, slot = new Map(turn.i.map((i, k) => [i, k])); let cnt = 0;
  for (let i = 0; i < g.pos.length / 3; i++) { const y = g.pos[i * 3 + 1]; if (part[i] || y > b.belt - 0.05) continue; const k = slot.get(i), n0 = k === undefined ? [0, 1, 2].map((e) => g.nor[i * 3 + e]) : [-turn.n[k * 3] / 127, turn.n[k * 3 + 1] / 127, -turn.n[k * 3 + 2] / 127], s = [0, 0, 0];
    for (const q of faces) { const d = Math.hypot(q.m[0] - g.pos[i * 3], (q.m[1] - y) * 0.7, q.m[2] - g.pos[i * 3 + 2]); if (d > R || (q.n[0] * n0[0] + q.n[1] * n0[1] + q.n[2] * n0[2]) / (Math.hypot(...q.n) || 1) < 0.25) continue; const w = (1 - d / R) ** 2; for (let e = 0; e < 3; e++) s[e] += q.n[e] * w; }
    const l = Math.hypot(...s); if (l < 1e-9) continue; const w = sm(b.belt - 0.05, b.belt - 0.13, y), m = s.map((v, e) => (v / l) * w + n0[e] * (1 - w)), ml = Math.hypot(...m) || 1, q = [-m[0], m[1], -m[2]].map((v) => Math.round((v / ml) * 127)); if (k === undefined) { slot.set(i, turn.i.length); turn.i.push(i); turn.n.push(...q); } else for (let e = 0; e < 3; e++) turn.n[k * 3 + e] = q[e]; cnt++; }
  j.parts[0].turn = turn; writeFileSync(file, JSON.stringify(j)); console.log(sex, 'weiche Normalen', cnt); }
