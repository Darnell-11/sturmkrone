// Inseln 6.0 – die vier Hafen-Häuser (Hafen-Bestand) für die Inseln aufbereiten; Ankerglück behält seine Modelle unverändert.
//  Zwischen-/Fernstufe: Netz nach Lage vereinfacht, Farbe aus fünf Ansichten (`haus_ansichten.py`) – der Vereinfacher klappte sonst Kanten über die Nähte
//             der Textur, und die Dreiecke zeigten auf fremde Stellen (schwarze Häuser mit braunen Fetzen).
//  Nahstufe:  Blockhütte hier (dunkles Glas), die drei anderen mit neuen Karten in haus_nah.mjs
// Aufruf (nach haus_ansichten.py): node tools/islands600/haus_stufen.mjs → lod/<id>.glb, haus_fern_c.webp, Dreiecke in islandModels.json
import fs from 'node:fs'; import sharp from 'sharp'; import { Document } from '@gltf-transform/core'; import { EXTMeshoptCompression } from '@gltf-transform/extensions'; import { reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import { dreieck } from './raster.mjs'; import { at, cornerNormals, dot, haus, io, norm } from './haus_netz.mjs';
await MeshoptSimplifier.ready;
const Z = 'public/assets/world/islands_600/', BILD = 'qa_tmp/600_aaa_masterwork/c/kit/ansicht/', DATA = 'src/data/islandModels.json';
const HAUS = { blockhuette: [3000, 950], kolonialhaus: [4200, 800], strohhuette: [3400, 600], toskanahaus: [3800, 740] }, IDS = Object.keys(HAUS);
const VIEWS = ['vorn', 'rechts', 'hinten', 'links', 'oben'], CELL = 1024, TW = 341, TH = 512, PAD = 5;
/** Scheiben der Blockhütte in der Ansicht „links“ (Bildpunkte, 648 × 490) */
const SCHEIBEN = [[186, 269, 218, 295], [186, 306, 217, 330], [227, 305, 255, 330], [228, 270, 254, 295]];
/** Vorderste Fläche von links (−x) an einer Stelle (z, y) */
function ebene(P, I, z, y) { let x = 1e9; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => at(P, I[t + k])), d = (b[2] - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (b[1] - a[1]); if (Math.abs(d) < 1e-9) continue; const l1 = ((z - a[2]) * (c[1] - a[1]) - (c[2] - a[2]) * (y - a[1])) / d, l2 = ((b[2] - a[2]) * (y - a[1]) - (z - a[2]) * (b[1] - a[1])) / d; if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue; x = Math.min(x, a[0] + l1 * (b[0] - a[0]) + l2 * (c[0] - a[0])); } return x; }

const atlas = Buffer.alloc(CELL * 2 * CELL * 2 * 3, 110), data = JSON.parse(fs.readFileSync(DATA));
const only = process.argv.slice(2);
for (const [hi, id] of IDS.entries()) {
  const { P, N, U, I, mat, Q, WI } = await haus(id), nT = I.length / 3;
  // --- Netze
  const lo = [1e9, 1e9, 1e9], top = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); top[i % 3] = Math.max(top[i % 3], P[i]); }
  const doc = new Document(), buf = doc.createBuffer(), sc = doc.createScene(), acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), tris = [nT];
  const emit = (l, V, ix) => sc.addChild(doc.createNode(`lod${l}`).setMesh(doc.createMesh(`lod${l}`).addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc(new Float32Array(V.flatMap((v) => v[0])), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(V.flatMap((v) => v[1])), 'VEC3')).setAttribute('TEXCOORD_0', acc(new Float32Array(V.flatMap((v) => v[2])), 'VEC2')).setIndices(acc(V.length > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 'SCALAR')))));
  const pack = () => { const m = new Map(), V = [], ix = []; return { V, ix, add: (k, p, n, u) => { const s = `${k}|${n.map((v) => v.toFixed(2)).join()}`; let q = m.get(s); if (q === undefined) { m.set(s, q = V.length); V.push([p, n, u]); } ix.push(q); } }; };
  // Blockhütte: die Meshy-Textur trägt hell leuchtende gelbe Scheiben (auch mittags). Vor jede Scheibe kommt eine dunkle Glasfläche; die Texturstelle dafür ist ein ruhiger dunkler Fleck
  if (id === 'blockhuette') {
    const g0 = pack(), S0 = [0, 1, 2].map((c) => top[c] - lo[c]); for (let c = 0; c < I.length; c++) g0.add(I[c], at(P, I[c]), at(N, I[c]), at(U, I[c], 2));
    const T0 = await sharp(Buffer.from(mat.getBaseColorTexture().getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true }), w0 = T0.info.width, h0 = T0.info.height; let best = null;
    for (let y = 8; y < h0 - 8; y += 6) for (let x = 8; x < w0 - 8; x += 6) { const m = [0, 0, 0], q = [0, 0, 0]; for (let b = -5; b <= 5; b += 2) for (let a = -5; a <= 5; a += 2) for (let c = 0; c < 3; c++) { const v = T0.data[((y + b) * w0 + x + a) * 3 + c]; m[c] += v / 36; q[c] += (v * v) / 36; }
      const va = q.reduce((z, v, c) => z + v - m[c] * m[c], 0), l = (m[0] + m[1] + m[2]) / 3; if (l < 14 || l > 46) continue; const k = va + Math.max(0, m[0] - m[2]) * 6 + Math.abs(l - 30) * 0.6; if (!best || k < best.k) best = { k, u: (x + 0.5) / w0, v: (y + 0.5) / h0, m }; }
    for (const [u0, v0, u1, v1] of SCHEIBEN.map((r) => [(r[0] - 1.5) / 648, (r[1] - 1.5) / 490, (r[2] + 2.5) / 648, (r[3] + 2.5) / 490])) {
      const z0 = lo[2] + u0 * S0[2], z1 = lo[2] + u1 * S0[2], y1 = top[1] - v0 * S0[1], y0 = top[1] - v1 * S0[1], x = Math.min(...[0.08, 0.3, 0.5, 0.7, 0.92].flatMap((a) => [0.08, 0.3, 0.5, 0.7, 0.92].map((b) => ebene(P, I, z0 + (z1 - z0) * a, y0 + (y1 - y0) * b))));
      const e = [[x - 0.012, y0, z0], [x - 0.012, y0, z1], [x - 0.012, y1, z1], [x - 0.012, y1, z0]], b = g0.V.length; e.forEach((p) => g0.V.push([p, [-1, 0, 0], [best.u, best.v]])); g0.ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
      console.log('   Scheibe', [x, y0, y1, z0, z1].map((v) => v.toFixed(2)).join(' '), 'Glas', best.m.map((v) => v.toFixed(0)).join('/'));
    }
    emit(0, g0.V, g0.ix);
  }
  // Fernstufe: Ranken, Blumentöpfe und Geländerstäbe (einzelne Teile unter 1,1 m) fallen weg, sonst bliebe für die Hausform nichts übrig
  const par = Int32Array.from({ length: Q.length / 3 }, (_, i) => i), find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }; for (let t = 0; t < WI.length; t += 3) { par[find(WI[t + 1])] = find(WI[t]); par[find(WI[t + 2])] = find(WI[t]); }
  const box = new Map(); for (let i = 0; i < Q.length / 3; i++) { const k = find(i), b = box.get(k) ?? [9e9, 9e9, 9e9, -9e9, -9e9, -9e9]; for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], Q[i * 3 + c]); b[c + 3] = Math.max(b[c + 3], Q[i * 3 + c]); } box.set(k, b); }
  const FI = WI.filter((_, i) => { const b = box.get(find(WI[i - (i % 3)])); return Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > 1.1; }); console.log('   Teile', box.size, 'Dreiecke in großen Teilen', FI.length / 3);
  const cx = (hi % 2) * CELL, cy = (hi >> 1) * CELL, S = [0, 1, 2].map((c) => top[c] - lo[c]);
  /** Lage im Atlas je Ansicht: Bildkoordinaten 0…1 (rechts, unten) */
  const spot = { vorn: (p) => [(p[0] - lo[0]) / S[0], (top[1] - p[1]) / S[1]], hinten: (p) => [(top[0] - p[0]) / S[0], (top[1] - p[1]) / S[1]], rechts: (p) => [(top[2] - p[2]) / S[2], (top[1] - p[1]) / S[1]], links: (p) => [(p[2] - lo[2]) / S[2], (top[1] - p[1]) / S[1]], oben: (p) => [(p[0] - lo[0]) / S[0], (p[2] - lo[2]) / S[2]] };
  // Tiefenbild je Ansicht: eine Fläche nimmt die Ansicht, in der sie wirklich zu sehen ist. Nach der Normale allein zeigten Fensterlaibungen auf die Seitenwand
  // und Türschwellen auf das Dach (helle Splitter in den Fenstern, orange Striche unter den Türen)
  const AX = { vorn: [0, 0, 1], rechts: [1, 0, 0], hinten: [0, 0, -1], links: [-1, 0, 0], oben: [0, 1, 0] }, DIM = { vorn: [0, 1], hinten: [0, 1], rechts: [2, 1], links: [2, 1], oben: [0, 2] }, tief = {};
  for (const v of VIEWS) { const gw = Math.ceil(S[DIM[v][0]] / 0.04), gh = Math.ceil(S[DIM[v][1]] / 0.04), Zb = new Float32Array(gw * gh).fill(-1e9); for (let t = 0; t < I.length; t += 3) dreieck(Zb, gw, gh, ...[0, 1, 2].map((k) => { const p = at(P, I[t + k]), q = spot[v](p); return [q[0] * gw, q[1] * gh, dot(p, AX[v])]; }), () => true); tief[v] = { gw, gh, Zb }; }
  const sicht = (v, p) => { const q = spot[v](p), T = tief[v], x = Math.min(T.gw - 1, Math.max(0, Math.floor(q[0] * T.gw))), y = Math.min(T.gh - 1, Math.max(0, Math.floor(q[1] * T.gh))); return T.Zb[y * T.gw + x] - dot(p, AX[v]) < 0.32 ? 1 : 0; };
  for (const [l, ziel] of [[1, HAUS[id][0]], [2, HAUS[id][1]]]) {
    const all = l === 2 ? FI : WI; let ix = all, err = 0; for (const [e, f] of [[0.03, []], [0.02, ['Prune']], [0.05, ['Prune']], [0.075, ['Prune']], [0.11, ['Prune']]]) { const [a, b] = MeshoptSimplifier.simplify(all, Q, 3, ziel * 3, e, f); if (a.length > 300 && a.length < ix.length) { ix = a; err = b; } if (ix.length / 3 <= ziel * 1.15) break; }
    if (l === 2 && ix.length / 3 > ziel * 1.6) [ix, err] = MeshoptSimplifier.simplifySloppy(all, Q, 3, null, ziel * 3, 0.05);
    const { out: cn, fn: f2 } = cornerNormals(Q, ix), g = pack();
    for (let t = 0; t < ix.length / 3; t++) {
      const n = f2[t][1]; if (Math.hypot(...f2[t][0]) < 1e-9) continue;
      const c3 = [0, 1, 2].map((k) => at(Q, ix[t * 3 + k])), pt = [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]].map((g2) => [0, 1, 2].map((c) => (g2[0] * c3[0][c] + g2[1] * c3[1][c] + g2[2] * c3[2][c]) / (g2[0] + g2[1] + g2[2])));
      let view = 'vorn', best = -9; for (const v of VIEWS) { const d = dot(n, AX[v]); if (d < -0.3) continue; const s = pt.reduce((z, p) => z + sicht(v, p), 0) / 4 + d * 0.8 + (v === 'oben' ? 0.15 : 0); if (s > best) { best = s; view = v; } }
      const ax = AX[view], flach = view === 'oben' ? 0 : l === 2 ? 0.88 : 0.6, vi = VIEWS.indexOf(view), tx = cx + (vi % 3) * TW, ty = cy + Math.floor(vi / 3) * TH;
      // Wände der Fernstufen: Normale der Ansicht, sonst fing jede schräg vereinfachte Laibung ihr eigenes Licht
      for (let k = 0; k < 3; k++) { const p = at(Q, ix[t * 3 + k]), q = spot[view](p); g.add(`${ix[t * 3 + k]}|${vi}`, p, norm([0, 1, 2].map((c) => cn[t * 3 + k][c] * (1 - flach) + ax[c] * flach)), [(tx + PAD + q[0] * (TW - 2 * PAD)) / (CELL * 2), (ty + PAD + q[1] * (TH - 2 * PAD)) / (CELL * 2)]); }
    }
    emit(l, g.V, g.ix); tris.push(g.ix.length / 3); if (l === 2) console.log(id.padEnd(14), tris.join(' / '), 'Abweichung', (err * Math.max(...S)).toFixed(2), 'm');
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizationVolume: 'scene' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(`${Z}lod/${id}.glb`, doc); data[id].tris = tris;
  console.log('   ', (fs.statSync(`${Z}lod/${id}.glb`).size / 1024).toFixed(0), 'KB');
  // --- Ansichten in den Atlas, leere Stellen mit der nächsten Farbe füllen
  for (const [vi, v] of VIEWS.entries()) {
    let bild = sharp(`${BILD}${id}_${v}.png`).ensureAlpha();
    if (id === 'blockhuette' && v === 'links') bild = sharp(await bild.composite([{ input: Buffer.from(`<svg width="648" height="490">${SCHEIBEN.map((r) => `<rect x="${r[0] - 1}" y="${r[1] - 1}" width="${r[2] - r[0] + 3}" height="${r[3] - r[1] + 3}" fill="#1d2327"/>`).join('')}</svg>`) }]).png().toBuffer());
    const iw = TW - 2 * PAD, ih = TH - 2 * PAD, R = await bild.resize(iw, ih, { fit: 'fill' }).raw().toBuffer(), tx = cx + (vi % 3) * TW, ty = cy + Math.floor(vi / 3) * TH, T = new Uint8Array(TW * TH * 3), ok = new Uint8Array(TW * TH); let fr = [];
    for (let y = 0; y < ih; y++) for (let x = 0; x < iw; x++) { const i = (y * iw + x) * 4, j = (y + PAD) * TW + x + PAD; if (R[i + 3] > 200) { T.set([R[i], R[i + 1], R[i + 2]], j * 3); ok[j] = 1; fr.push(j); } }
    while (fr.length) { const nx = []; for (const i of fr) for (const j of [i % TW ? i - 1 : -1, i % TW < TW - 1 ? i + 1 : -1, i - TW, i + TW]) if (j >= 0 && j < TW * TH && !ok[j]) { ok[j] = 1; T.copyWithin(j * 3, i * 3, i * 3 + 3); nx.push(j); } fr = nx; }
    for (let y = 0; y < TH; y++) Buffer.from(T.buffer, y * TW * 3, TW * 3).copy(atlas, ((ty + y) * CELL * 2 + tx) * 3);
  }
}
await sharp(atlas, { raw: { width: CELL * 2, height: CELL * 2, channels: 3 } }).webp({ quality: 84, effort: 6 }).toFile(`${Z}haus_fern_c.webp`);
console.log('Fern-Atlas', (fs.statSync(`${Z}haus_fern_c.webp`).size / 1024).toFixed(0), 'KB');
fs.writeFileSync(DATA, '{\n' + Object.entries(data).map(([i, v]) => `${JSON.stringify(i)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
