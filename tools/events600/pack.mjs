// Ereignis-Modelle 6.0 – Packen: qa_tmp/600_aaa_masterwork/c2/raft/<name>.glb + _c/_n/_orm.png (tools/blender/build_raft600.py) → public/assets/world/events600/
// (meshopt-GLB: 14 Bit Lage, 10 Bit Normale, 14 Bit Textur; Karten als WebP). Aufruf: node tools/events600/pack.mjs
import fs from 'node:fs'; import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core'; import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, quantize } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const Q = 'qa_tmp/600_aaa_masterwork/c2/raft/', Z = 'public/assets/world/events600/'; fs.mkdirSync(Z, { recursive: true }); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const t of ['floss']) {
  const doc = await io.read(`${Q}${t}.glb`);
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizationVolume: 'scene' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(`${Z}${t}.glb`, doc);
  await sharp(`${Q}${t}_c.png`).removeAlpha().webp({ quality: 88, effort: 6 }).toFile(`${Z}${t}_c.webp`);
  await sharp(`${Q}${t}_n.png`).removeAlpha().webp({ quality: 90, effort: 6 }).toFile(`${Z}${t}_n.webp`);
  await sharp(`${Q}${t}_orm.png`).removeAlpha().resize(512).webp({ quality: 82, effort: 6 }).toFile(`${Z}${t}_orm.webp`);
}
for (const f of fs.readdirSync(Z)) console.log(f, (fs.statSync(Z + f).size / 1024).toFixed(1) + ' KB');
