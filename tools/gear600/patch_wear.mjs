// Grundkleider flicken: Löcher in der äußeren Stofflage, durch die man auf die dunkle Rückseite der Innenlage oder ins Leere sieht (gezackte schwarze
// Flächen am Gehrock, graue Flecken im Schritt der Stoffhose). Die geschützten GLB bleiben unverändert; je Stück entsteht eine kleine Liste zusätzlicher
// Dreiecke aus vorhandenen Eckpunkten (`public/assets/gear600/wear/<stück>_<geschlecht>.json`), die heroKit beim Laden anhängt (`patchWear`).
//   art 1 (Rückseiten): umgedrehte Kopie der sichtbaren Innenlage, `lift` m nach außen (Eckpunkte des Randrings `ring` gar nicht), Farbe des Stoffs daneben
//   art 2 (Löcher):     Fläche über eine offene Randschleife (kleinste Fläche), Farbe des Stoffs daneben
//   `nor`:              geglättete Eckpunkt-Normalen (int8, Achsen der Datei) für Stücke, deren unruhiges Netz graue Kleckse auf hellen Stoff schattiert
//   art 3 (`swap`):     verirrte Dreiecke, deren UV quer über eine dunkle Insel der Karte läuft (schwarze Striche an Knie und Saum), zeigen auf den Stoff daneben
//   `move`:             Pluderhose: der Stoff zwischen den Waden rückt zum Schritt hinauf und folgt sauber dem Bein seiner Seite – sonst spannt er sich im
//                       Gang als weiße Plane von Wade zu Wade (Eckpunkt, neue Höhe in 0,1 mm, vier Knochen, vier Gewichte in 1/255)
// Aufruf: node tools/gear600/patch_wear.mjs [stück,…] [--view=ordner]
import { LIFT_UNIT, liftDir, liftOf } from '../../src/gear600/capeLift.ts';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import sharp from 'sharp';
import { HERO, io } from './figure.mjs';

const OUT = 'public/assets/gear600/wear/', view = process.argv.find((a) => a.startsWith('--view='))?.slice(7);
/** Randschleifen, die echte Löcher sind (Schritt): Mitte höchstens so weit von x = 0, Höhenband in m */
const HOLES = { feet_stulpen: { x: 0.12, y: [0.27, 0.4], per: 0.22, near: 0.07, pale: true }, legs_stoffhose: [{ x: 0.05, y: [0.55, 0.75], per: 0.7 }, { x: 0.12, y: [0.1, 0.2], per: 0.6, near: 0.12 }], legs_schaerpe: { x: 0.05, y: [0.5, 0.74], per: 0.7 } };
/** Metall unter einer Höhe: Flicken im Blech der Beinschienen nehmen nie das Weiß der Hose oder das Braun der Riemen an */
const METAL = { legs_beinschienen: { male: 0.41, female: 0.385 } };
/** Höhe je Stück und Geschlecht, unter der es nur hellen Stoff gibt */
const PALE = { legs_stoffhose: { male: 0.98, female: 0.885 } };
const SMALL = { per: 0.14, near: 0.035 };
/** heller Stoff bleibt heller Stoff: die Rückseite eines weißen Dreiecks nimmt nie das Braun oder Rot von Tasche, Riemen und Schärpe daneben an */
const SELF = new Set(['legs_beinschienen', 'legs_schaerpe']);
const TWO_TONE = new Set(['top_waffenrock', 'top_marine', 'legs_schaerpe', 'feet_stulpen', 'hands_stulpen', 'hands_bandagen', 'legs_beinschienen']);
const LIFT = 0.001, PX = 700, GAP = 0.07, REACH = 90, MIN_AREA = 0.6e-4;

export async function wearMesh(stem, sex, dir = `${HERO}wear/`) {
  const doc = await (await io()).read(`${dir}${stem}_${sex}.glb`), out = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const P = p.getAttribute('POSITION'), U = p.getAttribute('TEXCOORD_0'), N = p.getAttribute('NORMAL'), n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), e = [0, 0, 0], u = [0, 0];
    for (let i = 0; i < n; i++) { P.getElement(i, e); pos.set([-e[0], e[1], -e[2]], i * 3); N.getElement(i, e); nor.set([-e[0], e[1], -e[2]], i * 3); U.getElement(i, u); uv.set(u, i * 2); }
    out.push({ pos, nor, uv, idx: Uint32Array.from(p.getIndices().getArray()) });
  }
  return out;
}
/** gleiche Regel wie src/gear600/wearPatch.ts: verkehrte Eckpunkt-Normalen durch die Fläche des Flickens ersetzen */
function sideOf(g, p) {
  const o = new Float32Array(p.v.length * 3), P = (k, c) => g.pos[p.v[k] * 3 + c];
  for (let k = 0; k < p.t.length; k += 3) { const [a, b, c] = [p.t[k], p.t[k + 1], p.t[k + 2]], u = [0, 1, 2].map((e) => P(b, e) - P(a, e)), w = [0, 1, 2].map((e) => P(c, e) - P(a, e)), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const i of [a, b, c]) for (let e = 0; e < 3; e++) o[i * 3 + e] += f[e]; }
  for (let i = 0; i < o.length; i += 3) { const l = Math.hypot(o[i], o[i + 1], o[i + 2]) || 1; for (let e = 0; e < 3; e++) o[i + e] /= l; } return o;
}
/** Normalen über das geflickte Netz glätten: nur entlang von Kanten und nur zwischen Flächen ähnlicher Richtung (Säume und Lagen bleiben getrennt) */
export function smoothNormals(g, runs, keep = () => false) {
  const n = g.pos.length / 3, id = new Map(), w = new Int32Array(n), same = []; for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(g.pos[i * 3 + c] * 2e3)).join(); let v = id.get(k); if (v === undefined) { id.set(k, v = id.size); same.push([]); } w[i] = v; same[v].push(i); }
  const own = new Float32Array(n * 3), link = Array.from({ length: id.size }, () => new Set());
  for (let t = 0; t < g.idx.length; t += 3) { const v = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], e = (a, b) => [0, 1, 2].map((k) => g.pos[v[b] * 3 + k] - g.pos[v[a] * 3 + k]), a = e(0, 1), b = e(0, 2), f = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; for (let c = 0; c < 3; c++) { for (let k = 0; k < 3; k++) own[v[c] * 3 + k] += f[k]; link[w[v[c]]].add(w[v[(c + 1) % 3]]).add(w[v[(c + 2) % 3]]); } }
  const unit = (o) => { for (let i = 0; i < o.length; i += 3) { const l = Math.hypot(o[i], o[i + 1], o[i + 2]); if (l > 1e-12) for (let k = 0; k < 3; k++) o[i + k] /= l; else for (let k = 0; k < 3; k++) o[i + k] = g.nor[i + k]; } return o; };
  let N = unit(own); for (let r = 0; r < runs; r++) { const M = new Float32Array(N.length); for (let i = 0; i < n; i++) { const a = i * 3, add = (q, k) => { const b = q * 3, d = N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2]; if (d > 0.1) for (let c = 0; c < 3; c++) M[a + c] += N[b + c] * k; }; for (const q of same[w[i]]) add(q, 2 / same[w[i]].length); for (const u of link[w[i]]) for (const q of same[u]) add(q, 1 / same[u].length); } N = unit(M); }
  for (let i = 0; i < n; i++) if (keep(i)) for (let k = 0; k < 3; k++) N[i * 3 + k] = g.nor[i * 3 + k]; return N;
}
/** Schritt der Pluderhose: Scheitel des Bogens (m), halbe Breite des Stoffs dazwischen, Anteil des Hochrückens in der Mitte, halbe Breite des Übergangs von Bein zu Bein */
const RISE = { legs_schaerpe: { male: { top: 0.7, half: 0.09, up: 0.92, ease: 0.05 }, female: { top: 0.65, half: 0.09, up: 0.92, ease: 0.05 } } };
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/** Knochen-Nummern und Gewichte der Datei, dazu die Plätze der Beinknochen (`l`/`r`: Oberschenkel, Unterschenkel, Fuß, Zehen) */
export async function skinOf(stem, sex) {
  const doc = await (await io()).read(`${HERO}wear/${stem}_${sex}.glb`), names = doc.getRoot().listSkins()[0].listJoints().map((b) => b.getName()), leg = (s) => ['UpperLeg', 'LowerLeg', 'Foot', 'ToeBase'].map((b) => names.indexOf(`J_Bip_${s}_${b}`)), out = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'), n = J.getCount(), j = new Uint16Array(n * 4), w = new Float32Array(n * 4), e = []; for (let i = 0; i < n; i++) { J.getElement(i, e); j.set(e, i * 4); W.getElement(i, e); w.set(e, i * 4); } out.push({ j, w }); }
  return { l: leg('L'), r: leg('R'), parts: out };
}
/** Kanten, die ohne Zwischenpunkt von Bein zu Bein laufen, in der Mitte teilen: `e` = Ecke a, Ecke b, Lage in Promille; `t` = Dreieck (−1 = neu) und seine Ecken */
function splitWeb(g, R) {
  const n = g.pos.length / 3, e = [], t = [], at = new Map(), cut = (a, b) => { const x = g.pos[a * 3], y = g.pos[b * 3]; return Math.min(x, y) < -0.03 && Math.max(x, y) > 0.03 && Math.max(g.pos[a * 3 + 1], g.pos[b * 3 + 1]) < R.top - 0.04; };
  const mid = (a, b) => { if (a > b) [a, b] = [b, a]; const k = a * 1e6 + b; let v = at.get(k); if (v === undefined) { at.set(k, v = n + e.length / 3); const x = g.pos[a * 3], y = g.pos[b * 3]; e.push(a, b, Math.round((x / (x - y)) * 1000)); } return v; };
  for (let q = 0; q < g.idx.length; q += 3) {
    const v = [g.idx[q], g.idx[q + 1], g.idx[q + 2]], c = [0, 1, 2].map((k) => cut(v[k], v[(k + 1) % 3])), m = c.filter(Boolean).length; if (!m) continue;
    if (m === 1) { const k = c.indexOf(true), a = v[k], b = v[(k + 1) % 3], d = v[(k + 2) % 3], o = mid(a, b); t.push(q / 3, a, o, d, -1, o, b, d); }
    else { const k = c.indexOf(false), a = v[k], b = v[(k + 1) % 3], d = v[(k + 2) % 3], o = mid(b, d), s = mid(d, a); t.push(q / 3, a, b, o, -1, a, o, s, -1, s, o, d); }
  }
  return e.length ? { e, t } : null;
}
const divided = (g, s) => {
  if (!s) return g; const n = g.pos.length / 3, m = s.e.length / 3, big = (A, w) => { const o = new Float32Array((n + m) * w); o.set(A); for (let k = 0; k < m; k++) for (let c = 0; c < w; c++) { const [a, b, f] = [s.e[k * 3], s.e[k * 3 + 1], s.e[k * 3 + 2] / 1000]; o[(n + k) * w + c] = A[a * w + c] * (1 - f) + A[b * w + c] * f; } return o; };
  const idx = [...g.idx]; for (let k = 0; k < s.t.length; k += 4) if (s.t[k] < 0) idx.push(s.t[k + 1], s.t[k + 2], s.t[k + 3]); else for (let c = 0; c < 3; c++) idx[s.t[k] * 3 + c] = s.t[k + 1 + c];
  return { ...g, pos: big(g.pos, 3), nor: big(g.nor, 3), uv: big(g.uv, 2), idx: Uint32Array.from(idx) };
};
/** Haut-Gewichte der neuen Punkte: die der nächsten Ecke (`rise` setzt sie danach ohnehin neu) */
const dividedSkin = (s, sp) => { if (!sp) return s; const pick = (A) => { const o = new A.constructor(A.length + (sp.e.length / 3) * 4); o.set(A); for (let k = 0; k < sp.e.length; k += 3) for (let c = 0; c < 4; c++) o[A.length + (k / 3) * 4 + c] = A[sp.e[k] * 4 + c]; return o; }; return { j: pick(s.j), w: pick(s.w) }; };
/** Stoff zwischen den Beinen hochrücken; `cloth(u, v)` = heller Hosenstoff (die Schärpe bleibt, wo sie hängt) */
function rise(g, s, bones, R, cloth) {
  const n = g.pos.length / 3, move = { i: [], y: [], j: [], w: [] }; let sx = 0; for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) if (bones.l.includes(s.j[i * 4 + c])) sx += g.pos[i * 3] * s.w[i * 4 + c]; const L = Math.sign(sx);
  for (let i = 0; i < n; i++) {
    const x = g.pos[i * 3] * L, y = g.pos[i * 3 + 1], ax = Math.abs(x); if (y > R.top || ax > R.half + 0.04 || (ax > 0.06 && !cloth(g.uv[i * 2], g.uv[i * 2 + 1]))) continue;
    const k = 1 - ease(ax / R.half), Y = R.top - (R.top - y) * (1 - R.up * k), t = (1 - ease((ax - R.half) / 0.04)) * ease((R.top - y) / 0.1); let up = 0, low = 0, l = 0; const rest = new Map();
    for (let c = 0; c < 4; c++) { const b = s.j[i * 4 + c], w = s.w[i * 4 + c]; if (w <= 0) continue; const li = bones.l.indexOf(b), ri = bones.r.indexOf(b); if (li < 0 && ri < 0) { rest.set(b, (rest.get(b) ?? 0) + w); continue; } if (li >= 0) l += w; if (Math.max(li, ri) === 0) up += w; else low += w; }
    const T = up + low; if (T < 0.05) continue; const share = (l / T) * (1 - t) + Math.min(1, Math.max(0, 0.5 + x / (2 * R.ease))) * t, lo = low * (1 - k * t), hi = T - lo;
    const W = [...rest, [bones.l[0], hi * share], [bones.r[0], hi * (1 - share)], [bones.l[1], lo * share], [bones.r[1], lo * (1 - share)]].filter(([, w]) => w > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = W.reduce((a, [, w]) => a + w, 0); while (W.length < 4) W.push([0, 0]);
    const q = W.map(([, w]) => Math.round((w / sum) * 255)); q[0] += 255 - q.reduce((a, b) => a + b, 0);
    move.i.push(i); move.y.push(Math.round(Y * 1e4)); move.j.push(...W.map(([b]) => b)); move.w.push(...q);
  }
  return move;
}
const moved = (g, move) => { if (!move) return g; const pos = g.pos.slice(); move.i.forEach((i, k) => { pos[i * 3 + 1] = move.y[k] / 1e4; }); return { ...g, pos }; };
/** Glättungsläufe je Stück; Pluderhose: nur, wo der Stoff hochgerückt ist */
const SMOOTH = { legs_stoffhose: 3, legs_schaerpe: 2 };
const packNor = (N, n) => { const b = Buffer.alloc(n * 3); for (let i = 0; i < n; i++) { b.writeInt8(Math.round(-N[i * 3] * 127), i * 3); b.writeInt8(Math.round(N[i * 3 + 1] * 127), i * 3 + 1); b.writeInt8(Math.round(-N[i * 3 + 2] * 127), i * 3 + 2); } return b.toString('base64'); };
/** Eckpunkte, deren Normale der eigenen Fläche widerspricht (schwarze Rauten im Rücken des Gehrocks): Nummer und neue Normale aus den umliegenden Flächen gleicher Seite (int8, Dateiachsen) */
export function turned(g) {
  const n = g.pos.length / 3, key = new Map(), w = new Int32Array(n), F = new Float64Array(n * 3), A = new Float64Array(n), twins = new Map(), out = { i: [], n: [] };
  for (let i = 0; i < n; i++) { const k = `${Math.round(g.pos[i * 3] * 5e4)},${Math.round(g.pos[i * 3 + 1] * 5e4)},${Math.round(g.pos[i * 3 + 2] * 5e4)}`; if (!key.has(k)) { key.set(k, i); twins.set(i, []); } w[i] = key.get(k); twins.get(w[i]).push(i); }
  for (let t = 0; t < g.idx.length; t += 3) { const v = [g.idx[t], g.idx[t + 1], g.idx[t + 2]], P = (i, e) => g.pos[v[i] * 3 + e], u = [0, 1, 2].map((e) => P(1, e) - P(0, e)), q = [0, 1, 2].map((e) => P(2, e) - P(0, e)), m = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]]; for (const i of v) { A[i] += Math.hypot(...m) / 6; for (let e = 0; e < 3; e++) F[i * 3 + e] += m[e]; } }
  const unit = (B, i) => { const l = Math.hypot(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]) || 1; return [B[i * 3] / l, B[i * 3 + 1] / l, B[i * 3 + 2] / l]; }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < n; i++) { const f = unit(F, i); if (A[i] < 2e-5 || dot(f, unit(g.nor, i)) > 0.35) continue; const s = [0, 0, 0]; for (const o of twins.get(w[i])) if (dot(f, unit(F, o)) > 0.35) for (let e = 0; e < 3; e++) s[e] += F[o * 3 + e]; const l = Math.hypot(...s) || 1; out.i.push(i); out.n.push(Math.round((-s[0] / l) * 127), Math.round((s[1] / l) * 127), Math.round((-s[2] / l) * 127)); }
  return out.i.length ? out : null;
}
/** Säume gerichtet (hem.mjs) */
const hemmed = (g, h) => { if (!h) return g; const pos = g.pos.slice(); h.i.forEach((i, k) => { pos[i * 3] = -h.p[k * 3] / 1e4; pos[i * 3 + 1] = h.p[k * 3 + 1] / 1e4; pos[i * 3 + 2] = -h.p[k * 3 + 2] / 1e4; }); return { ...g, pos }; };
/** Rückenfurche gefüllt (hollow.mjs) */
const filled = (g, f) => { if (!f) return g; const pos = g.pos.slice(), nor = g.nor.slice(); f.i.forEach((i, k) => { pos[i * 3 + 2] = -f.z[k] / 1e4; nor[i * 3] = -f.n[k * 3] / 127; nor[i * 3 + 1] = f.n[k * 3 + 1] / 127; nor[i * 3 + 2] = -f.n[k * 3 + 2] / 127; }); return { ...g, pos, nor }; };
const withTurn = (g, t) => { if (!t) return g; const nor = g.nor.slice(); t.i.forEach((i, k) => { nor[i * 3] = -t.n[k * 3] / 127; nor[i * 3 + 1] = t.n[k * 3 + 1] / 127; nor[i * 3 + 2] = -t.n[k * 3 + 2] / 127; }); return { ...g, nor }; };
const readNor = (s) => { const b = Buffer.from(s, 'base64'), o = new Float32Array(b.length); for (let i = 0; i < b.length; i++) o[i] = ((i % 3 === 1 ? 1 : -1) * b.readInt8(i)) / 127; return o; };
/** Neu gebauter Umhang über einem Oberteil: hebt die neuen Punkte wie `capeOver` im Spiel (Werkzeug-Achsen: x und z gedreht) */
export function liftCape(g, patch, top) { const o = patch?.over, own = o ? liftOf(o, top) : null; if (!own) return g; const pos = Float32Array.from(g.pos), from = pos.length / 3 - own.length, d = [0, 0, 0]; for (let i = 0; i < own.length; i++) { const k = (from + i) * 3, l = own[i] * LIFT_UNIT; if (!l) continue; liftDir(-pos[k], pos[k + 1], -pos[k + 2], o.y * 1e-4, o.z * 1e-4, o.h * 1e-4, d); pos[k] -= d[0] * l; pos[k + 1] += d[1] * l; pos[k + 2] -= d[2] * l; } return { ...g, pos }; }
export function applyPatch(parts, j) {
  return parts.map((g0, k) => { const p = j?.parts?.[k]; if (!p) return g0; const g1 = divided(g0, p.split), g = filled(hemmed(moved(withTurn(p.nor ? { ...g1, nor: readNor(p.nor) } : g1, p.turn), p.move), p.hem), p.fill), ring = new Set(p.ring), n = g.pos.length / 3, m = p.v.length, pos = new Float32Array((n + m) * 3), nor = new Float32Array((n + m) * 3), uv = new Float32Array((n + m) * 2); pos.set(g.pos); nor.set(g.nor); uv.set(g.uv);
    const side = sideOf(g, p); for (let i = 0; i < m; i++) { const s = p.v[i], f = i < p.flip ? 1 : 0, turn = f && g.nor[s * 3] * side[i * 3] + g.nor[s * 3 + 1] * side[i * 3 + 1] + g.nor[s * 3 + 2] * side[i * 3 + 2] > -0.3, back = !f && g.nor[s * 3] * side[i * 3] + g.nor[s * 3 + 1] * side[i * 3 + 1] + g.nor[s * 3 + 2] * side[i * 3 + 2] < 0.3; for (let c = 0; c < 3; c++) { const q = turn ? -side[i * 3 + c] : back ? side[i * 3 + c] : g.nor[s * 3 + c]; nor[(n + i) * 3 + c] = f ? -q : q; pos[(n + i) * 3 + c] = g.pos[s * 3 + c] - (f ? q * j.lift * (ring.has(i) ? 0.3 : 1) : 0); } const c = p.c[i] * 2; uv[(n + i) * 2] = j.uv[c]; uv[(n + i) * 2 + 1] = j.uv[c + 1]; }
    const add = p.t.length - (p.swap?.length ?? 0) * 3, idx = Uint32Array.from([...g.idx, ...p.t.slice(0, add).map((x) => x + n)]); (p.swap ?? []).forEach((t, k) => { for (let e = 0; e < 3; e++) idx[t * 3 + e] = p.t[add + k * 3 + e] + n; });
    return added(p.drop ? { pos, nor, uv, idx: dropped(idx, p.drop) } : { pos, nor, uv, idx }, p.add); });
}
/** Dreiecke weglassen (Anfang, Anzahl …) und neue Teile anhängen (uniform.mjs); gleiche Rechnung wie `patchWear` im Spiel */
const dropped = (idx, d) => { const off = new Uint8Array(idx.length / 3); for (let k = 0; k < d.length; k += 2) off.fill(1, d[k], d[k] + d[k + 1]); return idx.filter((_, i) => !off[(i / 3) | 0]); };
const typed = (T, b) => { const u = Uint8Array.from(Buffer.from(b, 'base64')); return new T(u.buffer); }, join = (T, a, b) => { const o = new T(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const added = (g, a) => { if (!a) return g; const p = typed(Int16Array, a.p), n = typed(Int8Array, a.n), u = typed(Uint16Array, a.uv), t = typed(Uint16Array, a.t), m = g.pos.length / 3; return { ...g, pos: join(Float32Array, g.pos, Float32Array.from(p, (v, i) => ((i % 3 === 1 ? 1 : -1) * v) / 1e4)), nor: join(Float32Array, g.nor, Float32Array.from(n, (v, i) => ((i % 3 === 1 ? 1 : -1) * v) / 127)), uv: join(Float32Array, g.uv, Float32Array.from(u, (v) => v / 65535)), idx: join(Uint32Array, g.idx, Uint32Array.from(t, (v) => v + m)), src: { s: typed(Uint16Array, a.s), w: typed(Uint8Array, a.w), n: m } }; };
const maps = async (stem, k) => { const own = `${OUT}${stem}_${k}.webp`; return sharp(existsSync(own) ? own : `${HERO}wear/${stem}_${k}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }); };

/** Ansicht (Drehung, Neigung): je Bildpunkt Dreieck, Seite, Tiefe */
export function raster(g, yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), n = g.pos.length / 3, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (let i = 0; i < n; i++) { const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], a = x * cy - z * sy, d = x * sy + z * cy; X[i] = a; Y[i] = y * cp - d * sp; Z[i] = y * sp + d * cp; x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]); }
  const W = Math.ceil((x1 - x0) * PX) + 4, H = Math.ceil((y1 - y0) * PX) + 4, id = new Int32Array(W * H).fill(-1), zb = new Float32Array(W * H).fill(-99), bk = new Uint8Array(W * H);
  for (let i = 0; i < n; i++) { X[i] = (X[i] - x0) * PX + 2; Y[i] = (y1 - Y[i]) * PX + 2; }
  for (let t = 0; t < g.idx.length; t += 3) {
    const a = g.idx[t], b = g.idx[t + 1], c = g.idx[t + 2], det = (X[b] - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (Y[b] - Y[a]); if (Math.abs(det) < 1e-9) continue;
    for (let y = Math.floor(Math.min(Y[a], Y[b], Y[c])); y <= Math.max(Y[a], Y[b], Y[c]); y++) for (let x = Math.floor(Math.min(X[a], X[b], X[c])); x <= Math.max(X[a], X[b], X[c]); x++) {
      const s = ((x + 0.5 - X[a]) * (Y[c] - Y[a]) - (X[c] - X[a]) * (y + 0.5 - Y[a])) / det, r = ((X[b] - X[a]) * (y + 0.5 - Y[a]) - (x + 0.5 - X[a]) * (Y[b] - Y[a])) / det; if (s < 0 || r < 0 || s + r > 1) continue;
      const z = Z[a] + (Z[b] - Z[a]) * s + (Z[c] - Z[a]) * r, o = y * W + x; if (z <= zb[o]) continue; zb[o] = z; id[o] = t / 3; bk[o] = det > 0 ? 1 : 0;
    }
  }
  return { W, H, id, zb, bk };
}
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

/** kleinste Fläche über eine Randschleife (dynamisch, n ≤ 60) */
export function minArea(P) {
  const n = P.length, W = Array.from({ length: n }, () => new Float64Array(n)), O = Array.from({ length: n }, () => new Int32Array(n)), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const area = (a, b, c) => { const u = sub(P[b], P[a]), v = sub(P[c], P[a]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2 + 1e-5 * (Math.hypot(...u) + Math.hypot(...v) + Math.hypot(...sub(P[c], P[b]))); };
  for (let d = 2; d < n; d++) for (let i = 0; i + d < n; i++) { const k = i + d; let best = Infinity; for (let m = i + 1; m < k; m++) { const w = W[i][m] + W[m][k] + area(i, m, k); if (w < best) { best = w; O[i][k] = m; } } W[i][k] = best; }
  const out = [], st = [[0, n - 1]]; while (st.length) { const [i, k] = st.pop(); if (k - i < 2) continue; const m = O[i][k]; out.push(i, m, k); st.push([i, m], [m, k]); } return out;
}

async function patch(stem, sex) {
  const raw = await wearMesh(stem, sex), { data: col, info } = await maps(stem, 'col'), { data: orm } = await maps(stem, 'orm'), T = info.width, uvs = [], res = [];
  const R = RISE[stem]?.[sex], skin = R ? await skinOf(stem, sex) : null, splits = raw.map((g) => (R ? splitWeb(g, R) : null)), web = raw.map((g, k) => divided(g, splits[k])), moves = web.map((g, k) => (R ? rise(g, dividedSkin(skin.parts[k], splits[k]), skin, R, (u, v) => { const o = (Math.min(T - 1, Math.floor(v * T)) * T + Math.min(T - 1, Math.floor(u * T))) * 3; return col[o] < col[o + 1] * 1.6; }) : null)), parts = web.map((g, k) => moved(g, moves[k]));
  // Farbe: Mitte der Umgebung (Medoid) mit ruhiger Nachbarschaft und wenig Verdeckung
  const texel = (u, v) => Math.min(T - 1, Math.floor((((v % 1) + 1) % 1) * T)) * T + Math.min(T - 1, Math.floor((((u % 1) + 1) % 1) * T));
  const pickUv = (samples) => {
    const s = samples.length > 260 ? samples.filter((_, i) => i % Math.ceil(samples.length / 260) === 0) : samples, C = s.map(([u, v]) => { const o = texel(u, v) * 3; return [col[o], col[o + 1], col[o + 2], orm[o]]; });
    let best = -1, bw = Infinity;
    s.forEach(([u, v], i) => { let w = 0; for (const c of C) w += Math.min(40, Math.hypot(c[0] - C[i][0], c[1] - C[i][1], c[2] - C[i][2])); w /= C.length; const o = texel(u, v); let rough = 0; for (const d of [-3, 3, -3 * T, 3 * T]) { const q = (o + d) * 3; if (q >= 0 && q < col.length) rough += Math.hypot(col[q] - C[i][0], col[q + 1] - C[i][1], col[q + 2] - C[i][2]) / 4; else rough += 40; } w += rough * 0.8 + Math.max(0, 235 - C[i][3]) * 0.35; if (w < bw) { bw = w; best = i; } });
    uvs.push(+s[best][0].toFixed(5), +s[best][1].toFixed(5)); return { k: uvs.length / 2 - 1, c: C[best] };
  };
  const metal = METAL[stem]?.[sex] ?? -1, fits = (y, [u, v]) => { if (y > metal) return true; const o = texel(u, v) * 3; return col[o] < 172 && col[o] - col[o + 2] < 18 && col[o] > 70; };
  const log = [];
  parts.forEach((g, gk) => {
    const nt = g.idx.length / 3, hits = new Float32Array(nt), seen = new Float32Array(nt), front = new Float32Array(nt), near = new Map();
    // Hosen und Stiefel zusätzlich je Bein allein: das andere Bein verdeckt sonst die Innenseite (offene Wade der Stoffhose), im Schritt sieht man sie doch
    const legs = /^(legs|feet)_/.test(stem) && stem !== 'legs_schaerpe', half = (s) => { const at = []; for (let t = 0; t < nt; t++) { const [a, b, c] = [0, 1, 2].map((k) => g.idx[t * 3 + k] * 3); if ((g.pos[a] + g.pos[b] + g.pos[c]) * s > 0.03 && Math.max(g.pos[a + 1], g.pos[b + 1], g.pos[c + 1]) < 0.6) at.push(t); } return { m: { ...g, idx: Uint32Array.from(at.flatMap((t) => [g.idx[t * 3], g.idx[t * 3 + 1], g.idx[t * 3 + 2]])) }, at }; };
    for (const { m, at } of [{ m: g, at: null }, ...(legs ? [half(1), half(-1)] : [])]) for (const pitch of at ? [0, 0.35] : [-0.3, 0, 0.35]) for (let k = 0; k < 16; k++) {
      const { W, H, id, zb, bk } = raster(m, (k / 16) * Math.PI * 2, pitch); if (at) for (let o = 0; o < id.length; o++) if (id[o] >= 0) id[o] = at[id[o]];
      for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) {
        const o = y * W + x; if (id[o] < 0) continue; if (!bk[o]) { front[id[o]]++; continue; } seen[id[o]]++;
        let n = 0, dz = 0; const f = [];
        for (const [dx, dy] of DIRS) for (let s = 2; s < REACH; s += 2) { const xx = Math.round(x + dx * s), yy = Math.round(y + dy * s); if (xx < 0 || yy < 0 || xx >= W || yy >= H) break; const q = yy * W + xx; if (id[q] < 0) break; if (!bk[q]) { const d = zb[q] - zb[o]; if (Math.abs(d) < 0.09) { n++; dz += d; f.push(id[q]); } else n -= 0.5; break; } }
        if (n < 3 || Math.abs(dz / n) > GAP || dz / n < -0.012) continue;
        hits[id[o]]++; let l = near.get(id[o]); if (!l) near.set(id[o], l = []); if (l.length < 60) l.push(...f);
      }
    }
    // Dreiecke, die irgendwo durch ein Loch zu sehen sind (von innen bleibt die alte Vorderseite 1 mm davor: dort ändert der Flicken nichts)
    const sel = new Uint8Array(nt); for (let t = 0; t < nt; t++) if (hits[t] >= 3) sel[t] = 1;
    const wid = new Map(), w = new Int32Array(g.pos.length / 3); for (let i = 0; i < w.length; i++) { const k = [0, 1, 2].map((c) => Math.round(g.pos[i * 3 + c] * 5e4)).join(); let v = wid.get(k); if (v === undefined) wid.set(k, v = wid.size); w[i] = v; }
    const at = new Map(); for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const v = w[g.idx[t * 3 + c]]; let l = at.get(v); if (!l) at.set(v, l = []); l.push(t); }
    const area = (t) => { const [a, b, c] = [0, 1, 2].map((k) => g.idx[t * 3 + k] * 3), u = [0, 1, 2].map((k) => g.pos[b + k] - g.pos[a + k]), v = [0, 1, 2].map((k) => g.pos[c + k] - g.pos[a + k]); return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
    const fn = (t) => { const [a, b, c] = [0, 1, 2].map((k) => g.idx[t * 3 + k] * 3), u = [0, 1, 2].map((k) => g.pos[b + k] - g.pos[a + k]), v = [0, 1, 2].map((k) => g.pos[c + k] - g.pos[a + k]), q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...q) || 1; return q.map((x) => x / l); };
    const V = [], C = [], F = [], ring = []; let flip = 0; const mark = new Uint8Array(nt), vmap = new Map();
    for (let t0 = 0; t0 < nt; t0++) {
      if (!sel[t0] || mark[t0]) continue;
      const list = [t0]; mark[t0] = 1; for (let i = 0; i < list.length; i++) for (let c = 0; c < 3; c++) for (const q of at.get(w[g.idx[list[i] * 3 + c]])) if (sel[q] && !mark[q]) { mark[q] = 1; list.push(q); }
      const A = list.reduce((s, t) => s + area(t), 0); if (A < MIN_AREA) continue;
      // ein Ring mehr (liegt unter der äußeren Lage, schließt die Kante), nur ohne Knick
      const grow = new Set(list); for (const t of list) { const n0 = fn(t); for (let c = 0; c < 3; c++) for (const q of at.get(w[g.idx[t * 3 + c]])) if (!grow.has(q)) { const n1 = fn(q); if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] > 0.6) grow.add(q); } }
      // Farbe örtlich wählen: ein Fleck kann an zwei Stoffe grenzen (roter Umschlag neben weißem Rock) – je Dreieck die Farbe seiner Nachbarschaft
      const mid = (t) => [0, 1, 2].map((k) => (g.pos[g.idx[t * 3] * 3 + k] + g.pos[g.idx[t * 3 + 1] * 3 + k] + g.pos[g.idx[t * 3 + 2] * 3 + k]) / 3), uvOf = (f) => { const [a, b, c] = [0, 1, 2].map((k) => g.idx[f * 3 + k] * 2); return [(g.uv[a] + g.uv[b] + g.uv[c]) / 3, (g.uv[a + 1] + g.uv[b + 1] + g.uv[c + 1]) / 3]; };
      const inTri = (f, k) => { let a = (k * 0.7549) % 1, b = (k * 0.5698) % 1; if (a + b > 1) { a = 1 - a; b = 1 - b; } const [i, j, l] = [0, 1, 2].map((c) => g.idx[f * 3 + c] * 2); return [0, 1].map((c) => g.uv[i + c] + (g.uv[j + c] - g.uv[i + c]) * a + (g.uv[l + c] - g.uv[i + c]) * b); };
      // Goldborten, Knöpfe und (bei rot-weißen Stücken) verwischtes Rosa geben ihre Farbe nie an eine Fläche weiter
      const gold = (f) => goldAt(uvOf(f)), goldAt = ([u, v]) => { const o = texel(u, v) * 3; return (stem === 'top_leinenhemd' && col[o] - col[o + 2] > 24) || (col[o] > 85 && col[o + 1] > col[o] * 0.68 && col[o + 2] < col[o] * 0.74) || (TWO_TONE.has(stem) && col[o] > 105 && col[o] > col[o + 1] * 1.09 && col[o] < col[o + 1] * 2.4 && Math.abs(col[o + 1] - col[o + 2]) < 26); };
      const M = new Map(); for (const t of grow) M.set(t, mid(t)); const tones = [], have = list.filter((t) => near.has(t)); if (!have.length) continue;
      const isPale = ([u, v]) => { const o = texel(u, v) * 3; return col[o] * 0.3 + col[o + 1] * 0.59 + col[o + 2] * 0.11 > 172 && col[o] - col[o + 2] < 40; }, paleTri = (t) => { let n = 0; for (let k = 1; k <= 9; k++) if (isPale(inTri(t, k))) n++; return n > 4; };
      const toneOf = (t) => {
        const self = SELF.has(stem) && paleTri(t);
        // Umgebung = von außen sichtbare Vorderseiten im Umkreis, gleiche Blickrichtung wie der Flicken, nach sichtbarer Fläche gewichtet
        const m = M.get(t), n0 = fn(t); let smp = [];
        for (const r of [0.05, 0.09, 0.15]) { smp = []; for (let q = 0; q < nt; q++) { if (!front[q] || gold(q)) continue; const p = mid(q); if (Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) > r) continue; const n1 = fn(q); if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] > -0.25) continue; for (let k = Math.min(12, Math.ceil(front[q] / 40)); k > 0; k--) { const u = k === 1 ? uvOf(q) : inTri(q, k); if (!goldAt(u) && fits(m[1], u) && (!self || isPale(u))) smp.push(u); } } if (smp.length > 40) break; }
        if (!smp.length && self) for (let k = 1; k <= 9; k++) { const u = inTri(t, k); if (isPale(u)) smp.push(u); }
        if (!smp.length) smp = have.slice(0, 20).flatMap((q) => near.get(q).map(uvOf));
        const C = smp.map(([u, v]) => { const o = texel(u, v) * 3; return [col[o], col[o + 1], col[o + 2]]; }); let b = 0, bw = Infinity; C.forEach((c, i) => { let w = 0; for (const q of C) w += Math.min(40, Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2])); if (w < bw) { bw = w; b = i; } });
        for (const q of tones) if (Math.hypot(q.c[0] - C[b][0], q.c[1] - C[b][1], q.c[2] - C[b][2]) < 48) return q;
        const q = pickUv(smp); tones.push(q); return q;
      };
      // Ausreißer glätten: je Dreieck die nach Fläche überwiegende Farbe seiner Nachbarn im Flicken
      let tn = new Map(); for (const t of grow) tn.set(t, toneOf(t));
      for (let it = 0; it < 4; it++) { const nx = new Map(); for (const t of grow) { const w8 = new Map([[tn.get(t), area(t)]]); for (let c = 0; c < 3; c++) for (const q of at.get(w[g.idx[t * 3 + c]])) if (q !== t && tn.has(q)) w8.set(tn.get(q), (w8.get(tn.get(q)) ?? 0) + area(q)); let b = tn.get(t), bw = 0; for (const [k, v] of w8) if (v > bw) { bw = v; b = k; } nx.set(t, b); } tn = nx; }
      const cnt = new Map(); for (const t of grow) { const uv = tn.get(t); cnt.set(uv, (cnt.get(uv) ?? 0) + 1); for (const c of [0, 2, 1]) { const i = g.idx[t * 3 + c], k = `${uv.k}:${i}`; let v = vmap.get(k); if (v === undefined) { vmap.set(k, v = V.length); V.push(i); C.push(uv.k); if (!sel[t]) ring.push(v); } F.push(v); } }
      if (A > 15e-4) log.push(`${(A * 1e4).toFixed(0)}cm²@${(list.reduce((s, t) => s + M.get(t)[1], 0) / list.length).toFixed(2)}${[...cnt].map(([q, n]) => `#${q.c.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('')}×${n}`).join('')}`);
    }
    flip = V.length;
    {
      const E = new Map(), rep = new Map(); for (let i = 0; i < w.length; i++) if (!rep.has(w[i])) rep.set(w[i], i);
      for (let t = 0; t < nt; t++) for (let c = 0; c < 3; c++) { const a = w[g.idx[t * 3 + c]], b = w[g.idx[t * 3 + (c + 1) % 3]]; E.set(`${a},${b}`, 1); }
      const nx = new Map(); for (const k of E.keys()) { const [a, b] = k.split(','); if (a !== b && !E.has(`${b},${a}`)) { const l = nx.get(+b); if (l) l.push(+a); else nx.set(+b, [+a]); } }
      // einfache Schleifen: an Eckpunkten, in denen sich zwei Ränder berühren, wird die geschlossene Teilschleife herausgelöst
      const loops = []; for (const s of nx.keys()) { const path = [s], pos = new Map([[s, 0]]); while (path.length) { const c = path[path.length - 1], l = nx.get(c), d = l?.pop(); if (d === undefined) { pos.delete(c); path.pop(); continue; } const k = pos.get(d); if (k === undefined) { pos.set(d, path.length); path.push(d); continue; } const loop = path.splice(k + 1); for (const v of loop) pos.delete(v); loops.push([d, ...loop]); } }
      for (const loop of loops) {
        if (loop.length < 3 || loop.length > 70) continue;
        const vi = loop.map((v) => rep.get(v)), P = vi.map((i) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]), m = [0, 1, 2].map((k) => (Math.min(...P.map((p) => p[k])) + Math.max(...P.map((p) => p[k]))) / 2); let per = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; per += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); });
        // benannte Löcher je Stück, sonst jeder kleine Randring (nie eine Öffnung: Ärmel, Bund und Saum sind länger)
        const R = [HOLES[stem] ?? []].flat().find((S) => Math.abs(m[0]) <= S.x && m[1] >= S.y[0] && m[1] <= S.y[1] && per <= S.per) ?? (per <= SMALL.per ? SMALL : null); if (!R) continue;
        const smp = []; for (let t = 0; t < nt; t++) { const i = g.idx[t * 3]; if (Math.hypot(g.pos[i * 3] - m[0], g.pos[i * 3 + 1] - m[1], g.pos[i * 3 + 2] - m[2]) >= (R.near ?? 0.14)) continue; const o = texel(g.uv[i * 2], g.uv[i * 2 + 1]) * 3; if (R.pale && (col[o] > col[o + 1] * 1.25 || col[o] < 130)) continue; if (!fits(m[1], [g.uv[i * 2], g.uv[i * 2 + 1]])) continue; smp.push([g.uv[i * 2], g.uv[i * 2 + 1]]); }
        if (!smp.length) continue; const uv = pickUv(smp), base = V.length; for (const i of vi) { V.push(i); C.push(uv.k); } for (const q of minArea(P)) F.push(base + q);
        log.push(`Loch ${(per * 100).toFixed(0)}cm@${m[1].toFixed(2)} ${loop.length} Ecken`);
      }
    }
    const swap = [], pale = PALE[stem]?.[sex] ?? R?.top;
    if (pale) {
      const lumAt = (u, v) => { const o = texel(u, v) * 3; return col[o] * 0.3 + col[o + 1] * 0.59 + col[o + 2] * 0.11; }, dark = new Uint8Array(nt), mid = (t) => [0, 1, 2].map((k) => (g.pos[g.idx[t * 3] * 3 + k] + g.pos[g.idx[t * 3 + 1] * 3 + k] + g.pos[g.idx[t * 3 + 2] * 3 + k]) / 3);
      for (let t = 0; t < nt; t++) { const v = [0, 1, 2].map((c) => g.idx[t * 3 + c]); if (Math.max(...v.map((i) => g.pos[i * 3 + 1])) > pale || (R && Math.max(...v.map((i) => Math.abs(g.pos[i * 3]))) > 0.09)) { dark[t] = 2; continue; } let n = 0; for (let k = 1; k <= 160; k++) { let a = (k * 0.7549) % 1, b = (k * 0.5698) % 1; if (a + b > 1) { a = 1 - a; b = 1 - b; } if (lumAt(...[0, 1].map((c) => g.uv[v[0] * 2 + c] * (1 - a - b) + g.uv[v[1] * 2 + c] * a + g.uv[v[2] * 2 + c] * b)) < 172) n++; } if (n > 5) dark[t] = 1; }
      for (let t = 0; t < nt; t++) { if (dark[t] !== 1) continue; const m = mid(t); let smp = []; for (const r of [0.06, 0.12, 0.3]) { smp = []; for (let q = 0; q < nt; q++) { if (dark[q]) continue; const p = mid(q); if (Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]) > r) continue; for (let c = 0; c < 3; c++) { const i = g.idx[q * 3 + c] * 2; if (lumAt(g.uv[i], g.uv[i + 1]) > 190) smp.push([g.uv[i], g.uv[i + 1]]); } } if (smp.length > 12) break; }
        if (!smp.length) continue; const uv = pickUv(smp); swap.push(t); for (let c = 0; c < 3; c++) { F.push(V.length); V.push(g.idx[t * 3 + c]); C.push(uv.k); } }
      if (swap.length) log.push(`${swap.length} verirrte Dreiecke`);
    }
    res.push(V.length ? { n: raw[gk].pos.length / 3, flip, v: V, c: C, t: F, ring, ...(swap.length ? { swap } : {}), ...(splits[gk] ? { split: splits[gk] } : {}), ...(moves[gk]?.i.length ? { move: moves[gk] } : {}) } : null);
  });
  const file = `${OUT}${stem}_${sex}.json`; if (!res.some(Boolean)) { rmSync(file, { force: true }); console.log(stem, sex, '–'); return false; }
  const j = { lift: LIFT, uv: uvs, parts: res };
  if (SMOOTH[stem]) { const full = applyPatch(raw, j), top = PALE[stem]?.[sex] ?? 9; parts.forEach((g, k) => { if (res[k]) res[k].nor = packNor(smoothNormals(full[k], SMOOTH[stem], (i) => (moves[k] ? i < g.pos.length / 3 && Math.abs(g.pos[i * 3 + 1] - web[k].pos[i * 3 + 1]) < 0.004 : full[k].pos[i * 3 + 1] > top)), g.pos.length / 3); }); }
  raw.forEach((g, k) => { const t = res[k] && !res[k].nor ? turned(g) : null; if (t) res[k].turn = t; });
  mkdirSync(OUT, { recursive: true }); if (existsSync(file)) { const { vest, lining } = JSON.parse(readFileSync(file, 'utf8')); if (vest) j.vest = vest; if (lining) j.lining = lining; } /* Leibchen (vest.mjs) bleibt */ writeFileSync(file, JSON.stringify(j));
  console.log(stem, sex, res.map((r) => (r ? `${r.v.length} Punkte ${r.t.length / 3} Dreiecke` : '–')).join(' '), `${(JSON.stringify(j).length / 1024).toFixed(1)} KB`, log.join(' '));
  if (view) { const { sheet } = await import('./clean_coat.mjs'); await sheet(applyPatch(raw, j), col, T, `${view}/${stem}_${sex}_flick.jpg`, undefined, 1.0); }
  return true;
}
if (process.argv[1]?.endsWith('patch_wear.mjs')) {
  const all = [...new Set(readdirSync(`${HERO}wear`).filter((f) => /^(top|legs|feet|hands)_.*_(male|female)\.glb$/.test(f)).map((f) => f.replace(/_(male|female)\.glb$/, '')))], pick = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : all;
  // Umhänge, Schals und Hüte: keine Löcher, aber verkehrte Normalen (eckige graue Fetzen im hellen Schal) – die Datei trägt nur `turn`
  if (process.argv.includes('--umhaenge')) for (const f of readdirSync(`${HERO}wear`).filter((x) => /^(cape|hat)_.*\.glb$/.test(x)).map((x) => x.slice(0, -4))) {
    const [, s, x] = /^(.*)_(male|female)$/.exec(f); let n = 0; const res = (await wearMesh(s, x)).map((g) => { const t = turned(g); n += t?.i.length ?? 0; return t ? { n: g.pos.length / 3, flip: 0, v: [], c: [], t: [], ring: [], turn: t } : null; });
    writeFileSync(`${OUT}${f}.json`, JSON.stringify({ lift: LIFT, uv: [], parts: res })); console.log(f, 'Normalen', n);
  } else if (process.argv.includes('--normalen')) for (const s of pick) for (const x of ['male', 'female']) { // nur die verkehrten Normalen nachtragen
    const file = `${OUT}${s}_${x}.json`; if (!existsSync(file)) continue; const j = JSON.parse(readFileSync(file, 'utf8')); let n = 0; (await wearMesh(s, x)).forEach((g, k) => { const p = j.parts[k]; if (!p) return; delete p.turn; const t = p.nor ? null : turned(g); if (t) { p.turn = t; n += t.i.length; } }); writeFileSync(file, JSON.stringify(j)); console.log(s, x, n, 'Normalen');
  } else for (const s of pick) for (const x of ['male', 'female']) await patch(s, x);
}
