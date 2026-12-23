// Inseln 6.0 – Nahstufe der Hafen-Häuser. Das Hafen-Paket verpackt jede Splitterfläche als eigene kleine Insel mit breitem Rand: nur 8 – 10 % der 2k-Karte sind belegt, also
// 25 – 36 Bildpunkte je Meter, und die Relief-Karte besteht aus lauter Einzelwerten (Flecken und Klötzchen auf Stroh und Putz). Hier bekommen drei Häuser neue, dicht gepackte
// Karten vom Original (tools/blender/islands600/haus_backen.py); Lage der Punkte und Dreiecke bleiben, Ankerglück behält seine Modelle.
// Aufruf: node tools/islands600/haus_nah.mjs netz → haus_backen.py → node tools/islands600/haus_nah.mjs karten → haus_nah.glb, haus_{c,n,orm}_<id>.webp
// Nahkacheln der Wände (B-Platz in `NEAR_GLSL`, Mittelwert 0,5): node tools/islands600/haus_nah.mjs kacheln <Ordner mit {riet_01,grey_plaster_02}_diff.jpg und riet_01_{disp,ao}.jpg>
// (das Spiel lädt ohne Umdrehen: Zeile 0 liegt unten, darum gespiegelt, damit die Halmspitzen nach unten zeigen)
// Vorlagen: https://polyhaven.com/a/riet_01 (Halme), https://polyhaven.com/a/grey_plaster_02 (Putz), beide CC0
import fs from 'node:fs'; import sharp from 'sharp'; import { Document } from '@gltf-transform/core'; import { EXTMeshoptCompression } from '@gltf-transform/extensions'; import { reorder, quantize } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';
import { at, cornerNormals, haus, io } from './haus_netz.mjs';
const Z = 'public/assets/world/islands_600/', T = 'qa_tmp/600_aaa_masterwork/c/kit/nah/', IDS = ['kolonialhaus', 'strohhuette', 'toskanahaus'];
fs.mkdirSync(T, { recursive: true });
if (process.argv[2] === 'netz') for (const id of IDS) { const { Q, WI } = await haus(id), { out } = cornerNormals(Q, WI); fs.writeFileSync(`${T}${id}.q`, Float32Array.from(Q)); fs.writeFileSync(`${T}${id}.i`, WI); fs.writeFileSync(`${T}${id}.n`, Float32Array.from(out.flat())); console.log(id, Q.length / 3, 'Punkte', WI.length / 3, 'Dreiecke'); }
else if (process.argv[2] === 'kacheln') {
  const N = 1024, src = process.argv[3], load = async (f, w = N) => Float32Array.from(await sharp(`${src}/${f}.jpg`).resize(w, w, { kernel: 'lanczos3' }).flip().greyscale().raw().toBuffer(), (v) => v / 255);
  const box = (a, r, dx) => { const o = new Float32Array(N * N), w = 2 * r + 1; for (let l = 0; l < N; l++) { const g = (i) => { const q = ((i % N) + N) % N; return dx ? a[l * N + q] : a[q * N + l]; }; let s = 0; for (let i = -r; i <= r; i++) s += g(i); for (let i = 0; i < N; i++) { o[dx ? l * N + i : i * N + l] = s / w; s += g(i + r + 1) - g(i - r); } } return o; };
  const norm = (a, r) => { const b = box(box(box(box(a, r, true), r, false), r, true), r, false), o = a.map((v, i) => v - b[i]); let m = 0, s = 0; for (const v of o) m += v; m /= o.length; for (const v of o) s += (v - m) ** 2; s = Math.sqrt(s / o.length); return o.map((v) => (v - m) / s); };
  const save = async (id, t) => { let m = 0; for (const v of t) m += v; m /= t.length; const px = Buffer.from(Uint8Array.from(t, (v) => Math.round(255 * Math.min(1, Math.max(0, 0.5 + (v - m) * 0.5))))), r = await sharp(px, { raw: { width: N, height: N, channels: 1 } }).avif({ quality: 66, effort: 6 }).toFile(`${Z}nah_${id}.avif`); console.log(id, Math.round(r.size / 1024), 'KB'); };
  const [l, h, ao] = [norm(await load('riet_01_diff'), 40), norm(await load('riet_01_disp'), 14), norm(await load('riet_01_ao'), 30)];
  await save('stroh', l.map((v, i) => Math.tanh((v * 0.75 + h[i] * 0.35 + ao[i] * 0.35) * 0.62)));
  // Putz: vier Kopien je Kachel (die Aufnahme zeigt nur einen Meter)
  const p = await load('grey_plaster_02_diff', N / 2), q = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) q[y * N + x] = p[(y % (N / 2)) * (N / 2) + (x % (N / 2))];
  await save('putz', norm(q, 22).map((v) => Math.tanh(v * 0.55)));
} else {
  const doc = new Document(), buf = doc.createBuffer(), sc = doc.createScene(), acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf), f32 = (f) => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  for (const id of IDS) {
    const { Q, WI } = await haus(id), { out: CN } = cornerNormals(Q, WI), uv = f32(`${T}${id}.uv`), m = new Map(), V = [], ix = [];
    for (let c = 0; c < WI.length; c++) { const u = [uv[c * 2], 1 - uv[c * 2 + 1]], n = CN[c], k = `${WI[c]}|${u.map((v) => v.toFixed(5))}|${n.map((v) => v.toFixed(2))}`; let q = m.get(k); if (q === undefined) { m.set(k, q = V.length); V.push([at(Q, WI[c]), n, u]); } ix.push(q); }
    sc.addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc(new Float32Array(V.flatMap((v) => v[0])), 'VEC3')).setAttribute('NORMAL', acc(new Float32Array(V.flatMap((v) => v[1])), 'VEC3')).setAttribute('TEXCOORD_0', acc(new Float32Array(V.flatMap((v) => v[2])), 'VEC2')).setIndices(acc(V.length > 65535 ? new Uint32Array(ix) : new Uint16Array(ix), 'SCALAR')))));
    // Karten: Fehlstellen (Strahl ohne Treffer, Deckkraft 0) mit den Nachbarn füllen
    const roh = async (k) => { const { data, info } = await sharp(`${T}${id}_${k}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, W: info.width }; };
    const [c, n, r] = [await roh('c'), await roh('n'), await roh('r')], W = c.W; let leer = 0;
    for (const o of [c, n, r]) { let fr = []; const ok = new Uint8Array(W * W); for (let i = 0; i < W * W; i++) if (c.d[i * 4 + 3] > 127) { ok[i] = 1; fr.push(i); } leer = W * W - fr.length; while (fr.length) { const nx = []; for (const i of fr) for (const j of [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * W && !ok[j]) { ok[j] = 1; o.d.copyWithin(j * 4, i * 4, i * 4 + 3); nx.push(j); } fr = nx; } }
    for (let i = 0; i < W * W; i++) { const g = r.d[i * 4 + 1]; r.d[i * 4] = 255; r.d[i * 4 + 1] = g; r.d[i * 4 + 2] = 0; }
    const save = async (o, k, w, q) => { const f = `${Z}haus_${k}_${id}.webp`; await sharp(o.d, { raw: { width: W, height: W, channels: 4 } }).removeAlpha().resize(w, w).webp({ quality: q, smartSubsample: true, effort: 6 }).toFile(f); return Math.round(fs.statSync(f).size / 1024); };
    console.log(id, V.length, 'Ecken', 'leer', (leer / W / W * 100).toFixed(0) + ' %', 'KB', await save(c, 'c', W, 85), await save(n, 'n', W, 82), await save(r, 'orm', W / 2, 76));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(`${Z}haus_nah.glb`, doc); console.log('haus_nah.glb', (fs.statSync(`${Z}haus_nah.glb`).size / 1024).toFixed(0), 'KB');
}
