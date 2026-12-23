// Tiere der Hafenstadt 6.0 – Packen: qa_tmp/600_aaa_masterwork/c2/stadt/stadt.glb + _c/_n/_orm.png (tools/blender/build_stadttiere600.py) →
// public/assets/world/fauna600/stadt.* (meshopt-GLB: 14 Bit Lage, 10 Bit Normale, 14 Bit Textur; Karten als WebP). Aufruf: node tools/fauna600/packstadt.mjs
import fs from 'node:fs'; import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core'; import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { prune, weld, reorder, quantize } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const Q = 'qa_tmp/600_aaa_masterwork/c2/stadt/stadt', Z = 'public/assets/world/fauna600/stadt'; await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(`${Q}.glb`);
// die Krabbe ist seit `krabbe.glb` (tools/blender/fauna600/krabbe.py) ein eigenes Modell
for (const n of doc.getRoot().listNodes()) if (n.getName() === 'krabbe') { n.getMesh()?.dispose(); n.dispose(); }
await doc.transform(prune());
await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizationVolume: 'mesh' }));
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(`${Z}.glb`, doc);
const durch = await sharp(`${Q}_a.png`).removeAlpha().extractChannel(0).toBuffer();      // Haarbüschel im obersten Streifen: ausgestanzt
// Farbe und Ausstanzung getrennt lesen: `removeAlpha` und `joinChannel` in EINER Kette werfen den angehängten Kanal wieder weg (die Büschel standen als volle Rechtecke im Spiel)
const { data: rgb, info: gi } = await sharp(`${Q}_c.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), am = await sharp(durch).extractChannel(0).raw().toBuffer(), rgba = Buffer.alloc(gi.width * gi.height * 4);
for (let i = 0; i < am.length; i++) { rgba[i * 4] = rgb[i * 3]; rgba[i * 4 + 1] = rgb[i * 3 + 1]; rgba[i * 4 + 2] = rgb[i * 3 + 2]; rgba[i * 4 + 3] = am[i]; }
await sharp(rgba, { raw: { width: gi.width, height: gi.height, channels: 4 } }).webp({ quality: 84, alphaQuality: 90, effort: 6, smartSubsample: true, exact: true }).toFile(`${Z}_c.webp`);
if (!(await sharp(`${Z}_c.webp`).metadata()).hasAlpha) throw new Error('stadt_c.webp ohne Ausstanzung');
await sharp(`${Q}_n.png`).removeAlpha().webp({ quality: 84, effort: 6, smartSubsample: true }).toFile(`${Z}_n.webp`);
await sharp(`${Q}_orm.png`).removeAlpha().resize(512).webp({ quality: 82, effort: 6 }).toFile(`${Z}_orm.webp`);
const d = await io.read(`${Z}.glb`); for (const n of d.getRoot().listNodes()) if (n.getMesh()) console.log(n.getName(), n.getMesh().listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0));
for (const f of ['.glb', '_c.webp', '_n.webp', '_orm.webp']) console.log(`stadt${f}`, (fs.statSync(Z + f).size / 1024).toFixed(1) + ' KB');
