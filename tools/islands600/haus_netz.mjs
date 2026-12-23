// Inseln 6.0 – Netz-Hilfen für die Hafen-Häuser (haus_stufen.mjs, haus_nah.mjs): Modell lesen, Lagen zusammenlegen, Normalen je Dreiecksecke
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'; import draco3d from 'draco3dgltf';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const CREASE = Math.cos(38 * Math.PI / 180);
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const at = (A, i, n = 3) => Array.from({ length: n }, (_, c) => A[i * n + c]);

/** Ebene Wand (q = Kreuzprodukt, n = Normale): Normale der Wandfläche oder null. Schräge Splitter, die der Wand bis 25° folgen (sie laufen von der Traufe auf den vorstehenden
 *  Fensterrahmen zu), bekommen genau die Richtung der Hausachse, sonst stehen sie als Keil im Putz */
export function eben([q, n]) {
  const A = Math.hypot(...q), ax = Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2, k = Math.abs(n[ax]);
  if (A > 0.008 && k > 0.905) return [0, 1, 2].map((c) => (c === ax ? Math.sign(n[ax]) : 0));
  return A > 0.2 ? n : null;
}
/** Lagen zusammenlegen und je Dreiecksecke die Normale: Mittel der Nachbarflächen bis 38°; große Dreiecke (über 0,1 m²) sind ebene Wände und behalten ihre eigene */
export function weld(P) { const m = new Map(), w = new Uint32Array(P.length / 3), Q = []; for (let i = 0; i < w.length; i++) { const k = at(P, i).map((v) => v.toFixed(4)).join(); let q = m.get(k); if (q === undefined) { m.set(k, q = Q.length / 3); Q.push(...at(P, i)); } w[i] = q; } return { w, Q: new Float32Array(Q) }; }
export function cornerNormals(Q, I) {
  const nT = I.length / 3, fn = [], by = new Map();
  for (let t = 0; t < nT; t++) { const [a, b, c] = [0, 1, 2].map((k) => at(Q, I[t * 3 + k])), n = cross(sub(b, a), sub(c, a)); fn.push([n, norm(n)]); for (let k = 0; k < 3; k++) { const i = I[t * 3 + k]; (by.get(i) ?? by.set(i, []).get(i)).push(t); } }
  const out = []; for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) { const e = eben(fn[t]); if (e) { out.push(e); continue; } const s = [0, 0, 0]; for (const o of by.get(I[t * 3 + k])) if (dot(fn[o][1], fn[t][1]) > CREASE) for (let c = 0; c < 3; c++) s[c] += fn[o][0][c]; out.push(norm(Math.hypot(...s) > 1e-12 ? s : fn[t][1])); }
  return { out, fn };
}
/** Hafen-Modell in Weltlage: Punkte, Normalen, UV, Dreiecke, Material */
export async function haus(id) {
  const src = await io.read(`public/assets/world/harbor_496d/${id}.glb`), P = [], N = [], U = [], I = []; let mat = null;
  for (const n of src.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue; const w = n.getWorldMatrix(); if (Math.abs(w[0] - 1) + Math.abs(w[5] - 1) + Math.abs(w[10] - 1) + Math.abs(w[1]) + Math.abs(w[2]) + Math.abs(w[4]) > 1e-3) throw new Error(id + ': Knoten gedreht');
    for (const p of m.listPrimitives()) { mat ??= p.getMaterial(); const b = P.length / 3, a = p.getAttribute('POSITION'), v = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); P.push(v[0] + w[12], v[1] + w[13], v[2] + w[14]); p.getAttribute('NORMAL').getElement(i, v); N.push(...norm(v)); p.getAttribute('TEXCOORD_0').getElement(i, v); U.push(v[0], v[1]); } for (const i of p.getIndices().getArray()) I.push(b + i); } }
  const { w, Q } = weld(P), WI = Uint32Array.from(I, (i) => w[i]);
  return { P, N, U, I, mat, w, Q, WI };
}
