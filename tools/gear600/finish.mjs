// Schritt 3: Netz mit Draco, Karten als 512er WebP (Farbe mit eingerechneter Verdeckung, Relief, ORM), Sinnbild 192 px → public/assets/gear600/
// Vorher: prepare.mjs, bake.py (ao, icon). Aufruf: node tools/gear600/finish.mjs [teil …]
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { draco } from '@gltf-transform/functions';
import { io } from './figure.mjs';
import { PIECES } from './pieces.mjs';

const MID = 'qa_tmp/600_aaa_masterwork/e/zwischen/', BACK = 'qa_tmp/600_aaa_masterwork/e/back/', OUT = 'public/assets/gear600/';
const N = 512, AO_ALBEDO = 0.55;
/** Oberflächen-Feinheiten je Teil: Rauheit (Faktor, Untergrenze) – matte Stoffe und altes Metall statt Plastik-Glanz */
const ROUGH = { default: [1.04, 0.24], gear_hat_sturmkrone_captain: [1.15, 0.46], gear_hat_admiral_bicorne: [1.1, 0.5], gear_bandana_storm_brass: [1.12, 0.34], gear_mask_ghost_corsair: [1.15, 0.45], gear_back_navigator_pack: [1.12, 0.36], gear_pauldron_kraken_bone: [1.1, 0.42] };

mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const raw = async (img, ch) => (await sharp(img).resize(N, N, { kernel: 'lanczos3' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })).data;
let sum = 0;
for (const id of Object.keys(PIECES)) {
  if (only.length && !only.some((o) => id.includes(o))) continue;
  const doc = await (await io()).read(`${MID}${id}.glb`), root = doc.getRoot(), m = root.listMaterials()[0];
  const col = await raw(m.getBaseColorTexture().getImage()), nrm = await raw(m.getNormalTexture().getImage()), mr = await raw(m.getMetallicRoughnessTexture().getImage()), ao = await raw(`${BACK}${id}_ao.png`);
  const [rk, rmin] = ROUGH[id] ?? ROUGH.default;
  const orm = Buffer.alloc(N * N * 3);
  for (let i = 0; i < N * N; i++) {
    const a = Math.min(1, (ao[i * 3] / 255) * 1.12), k = 1 - AO_ALBEDO * (1 - a);
    for (let c = 0; c < 3; c++) col[i * 3 + c] = Math.round(col[i * 3 + c] * k ** 0.6);
    orm[i * 3] = Math.round(a * 255); orm[i * 3 + 1] = Math.round(255 * Math.min(1, Math.max(rmin, (mr[i * 3 + 1] / 255) * rk))); orm[i * 3 + 2] = mr[i * 3 + 2];
    // Relief nach dem Verkleinern wieder auf Länge 1
    const v = [0, 1, 2].map((c) => nrm[i * 3 + c] / 127.5 - 1), l = Math.hypot(...v) || 1; for (let c = 0; c < 3; c++) nrm[i * 3 + c] = Math.round((v[c] / l + 1) * 127.5);
  }
  const save = (buf, name, q) => sharp(buf, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: q, smartSubsample: true, effort: 6 }).toFile(`${OUT}${id}_${name}.webp`);
  await save(col, 'col', 86); await save(nrm, 'nrm', 90); await save(orm, 'orm', 84);
  await sharp(`${BACK}${id}_icon.png`).resize(192, 192).webp({ quality: 84, alphaQuality: 90 }).toFile(`${OUT}${id}_icon.webp`);
  for (const t of root.listTextures()) t.dispose();
  m.dispose();
  await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  writeFileSync(`${OUT}${id}.glb`, await (await io()).writeBinary(doc));
  const kb = ['.glb', '_col.webp', '_nrm.webp', '_orm.webp', '_icon.webp'].map((e) => statSync(`${OUT}${id}${e}`).size / 1024);
  sum += kb.reduce((a, b) => a + b, 0);
  console.log(id.padEnd(34), kb.map((v) => v.toFixed(0).padStart(4)).join(' '), 'KB');
}
console.log('zusammen', (sum / 1024).toFixed(2), 'MB');
