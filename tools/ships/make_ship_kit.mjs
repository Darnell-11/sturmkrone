// 4.9.8c-5: gemeinsamer Textur-Satz aller Gold-Master-Klassen (`public/assets/ships/kit/kit_{ultra,high}.glb`).
//
// Die sieben Klassen tragen denselben Trim-Atlas (Holz, Deck, Eisen, Gold) und dieselben Pool-Props (Anker, Truhe); bisher brachte jede
// Klassen-Datei ihre eigene Kopie mit (Kino Ultra rund 270 MB je Klasse). Der Kit hält die Texturen einmal: je Rolle ein Material mit einem
// Platzhalter-Dreieck, sonst nichts. Die Klassen-Dateien entstehen mit `optimize_glb --strip-textures` (nur Geometrie und Rollen-Namen).
//
//   node tools/ships/make_ship_kit.mjs <klasse_raw.glb> [ausgabe-ordner]
//
// Ultra: Farbe und Normalen 4K, ORM 2K (Rauheit/Metall/Verdeckung tragen keine Feinstruktur; spart 67 MB im Pool);
// Hoch: Farbe 2K, Normalen und ORM 1K (wie bisher die Fregatte).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { optimizeGlb } from './optimize_glb.mjs';

export const KIT_ROLES = ['gm_wood', 'pa_anker', 'pa_truhe'];

export async function makeKit(input, outDir) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });
  const doc = await io.read(input);
  const root = doc.getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  for (const n of [...scene.listChildren()]) { scene.removeChild(n); n.dispose(); }
  for (const m of root.listMeshes()) m.dispose();
  const buf = root.listBuffers()[0] ?? doc.createBuffer();
  const found = [];
  for (const role of KIT_ROLES) {
    const mat = root.listMaterials().find((m) => m.getName() === role);
    if (!mat || !mat.getBaseColorTexture()) continue;
    const pos = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0.01, 0])).setBuffer(buf);
    const nrm = doc.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1])).setBuffer(buf);
    const uv = doc.createAccessor().setType('VEC2').setArray(new Float32Array([0, 0, 1, 0, 0, 1])).setBuffer(buf);
    const prim = doc.createPrimitive().setAttribute('POSITION', pos).setAttribute('NORMAL', nrm).setAttribute('TEXCOORD_0', uv).setMaterial(mat);
    const mesh = doc.createMesh(`kit_${role}`).addPrimitive(prim);
    scene.addChild(doc.createNode(`kit_${role}`).setMesh(mesh));
    found.push(role);
  }
  for (const m of root.listMaterials()) if (!found.includes(m.getName())) m.dispose();
  await doc.transform(prune());
  mkdirSync(outDir, { recursive: true });
  const raw = join(outDir, 'kit_raw.glb');
  await io.write(raw, doc);
  const ultra = await optimizeGlb({ input: raw, output: join(outDir, 'kit_ultra.glb'), res: 4096, auxRes: 4096, ormRes: 2048, quality: 90, normalQuality: 96, keepAttributes: false, keepMaterials: true, draco: false, weld: false, json: true });
  const high = await optimizeGlb({ input: raw, output: join(outDir, 'kit_high.glb'), res: 2048, auxRes: 1024, ormRes: 1024, quality: 90, normalQuality: 96, keepAttributes: false, keepMaterials: true, draco: false, weld: false, json: true });
  rmSync(raw);
  return { roles: found, ultra, high };
}

const isMain = process.argv[1]?.endsWith('make_ship_kit.mjs');
if (isMain) {
  const input = process.argv[2];
  const out = process.argv[3] ?? 'public/assets/ships/kit';
  if (!input) { console.error('Aufruf: node tools/ships/make_ship_kit.mjs <klasse_raw.glb> [ausgabe-ordner]'); process.exit(1); }
  const r = await makeKit(input, out);
  const kb = (b) => (b / 1024).toFixed(0) + ' KB';
  console.log(`Kit-Rollen: ${r.roles.join(', ')}`);
  for (const [t, x] of [['ultra', r.ultra], ['high', r.high]]) {
    console.log(`  ${t}: ${kb(x.bytesAfter)} · ` + x.after.textures.map((q) => `${q.name} ${q.w}×${q.h}`).join(', '));
  }
}
