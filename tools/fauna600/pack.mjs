// Meerestiere 6.0 – Packen: qa_tmp/600_aaa_masterwork/b3/fauna/<tier>.glb + _c/_n/_orm.png (tools/blender/build_fauna600.py) → public/assets/world/fauna600/
// (meshopt-GLB: 14 Bit Lage, 10 Bit Normale, 14 Bit Textur; Karten als WebP; fauna.json mit Dreiecken und Bildgröße). Aufruf: node tools/fauna600/pack.mjs [tier …]
import fs from 'node:fs'; import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core'; import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, quantize } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const Q = 'qa_tmp/600_aaa_masterwork/b3/fauna/', Z = 'public/assets/world/fauna600/'; fs.mkdirSync(Z, { recursive: true }); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const nur = process.argv.slice(2), alle = fs.readdirSync(Q).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)).filter((t) => !nur.length || nur.includes(t));
const J = Z + 'fauna.json', kit = fs.existsSync(J) ? JSON.parse(fs.readFileSync(J)) : { version: 1, animals: {} };
// Wal: die gebackene Haut ist aus der Nähe zu glatt. Feine Neigungen (Runzeln, Poren, Wasserfäden) stärker, große Formen (Furchen, Knollen) bleiben; Farbe mit mehr
// örtlichem Kontrast und kühlem Schiefergrau; Rauheit mit weiterem Abstand zwischen Wasserfilm und stumpfer Haut
async function haut(k, p) {
  const { data: d, info: { width: w, height: h } } = await sharp(p).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (k === 'n') for (let i = 0; i < d.length; i += 3) {
    const x = d[i] / 127.5 - 1, y = d[i + 1] / 127.5 - 1, m = Math.hypot(x, y), g = 1 + 2.1 * Math.exp(-((m / 0.2) ** 2)), X = x * g, Y = y * g, z = Math.sqrt(Math.max(0.05, 1 - X * X - Y * Y));
    d[i] = Math.round((X + 1) * 127.5); d[i + 1] = Math.round((Y + 1) * 127.5); d[i + 2] = Math.round((z + 1) * 127.5);
  }
  if (k === 'c') {
    const b = await sharp(d, { raw: { width: w, height: h, channels: 3 } }).blur(9).raw().toBuffer(), kl = (v) => Math.max(4, Math.min(236, Math.round(v)));
    for (let i = 0; i < d.length; i += 3) {
      const l = (b[i] + b[i + 1] + b[i + 2]) / 3, dk = Math.max(0, Math.min(1, (120 - l) / 60)), gr = (d[i] + d[i + 1] + d[i + 2]) / 3;
      for (let c = 0; c < 3; c++) { const v = d[i + c] + (gr - d[i + c]) * 0.45 * dk; d[i + c] = kl((v + (v - b[i + c]) * (0.35 + 0.65 * dk)) * (1 + dk * [0.0, 0.05, 0.11][c])); }
    }
  }
  if (k === 'orm') for (let i = 1; i < d.length; i += 3) d[i] = Math.max(24, Math.min(240, Math.round(70 + (d[i] - 70) * 1.45)));
  return sharp(d, { raw: { width: w, height: h, channels: 3 } });
}
for (const t of alle) {
  const doc = await io.read(`${Q}${t}.glb`);
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizationVolume: 'scene' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(`${Z}${t}.glb`, doc);
  const d = await io.read(`${Z}${t}.glb`), tris = [0, 1, 2].map((i) => d.getRoot().listNodes().find((n) => n.getName() === `lod${i}`).getMesh().listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0));
  const g = { c: 88, n: 90, orm: 80 }; let m; for (const k of ['c', 'n', 'orm']) { const p = `${Q}${t}_${k}.png`; m = await sharp(p).metadata(); await (t === 'wal' ? await haut(k, p) : sharp(p).removeAlpha()).webp({ quality: g[k], effort: 6, smartSubsample: true }).toFile(`${Z}${t}_${k}.webp`); }
  kit.animals[t] = { file: `${t}.glb`, maps: ['c', 'n', 'orm'].map((k) => `${t}_${k}.webp`), size: [m.width, m.height], tris };
}
fs.writeFileSync(J, JSON.stringify(kit, null, 1) + '\n');
for (const f of fs.readdirSync(Z)) console.log(f, (fs.statSync(Z + f).size / 1024).toFixed(1) + ' KB'); console.log(JSON.stringify(kit));
