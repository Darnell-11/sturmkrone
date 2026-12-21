// 4.9.8c-4: Meshy-Hero-Props packen (nach tools/blender/build_meshy_props.py):
//   node tools/ships/build_props.mjs [quelle=qa_tmp/498c4_meshy_sheet/norm]
// je Asset zwei Stufen in public/assets/ships/props/: <name>_ultra.glb (Albedo + Normalkarte 2K, ORM 1K) und <name>_high.glb (1K / 512),
// Draco-Geometrie, WebP-Texturen, Rollen-Materialien bleiben getrennt (--keep-materials). Schreibt props.json (Größen, Dreiecke, Texturen).
import { mkdirSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { optimizeGlb } from './optimize_glb.mjs';

/** Der Blender-Exporter schreibt je Rolle eine eigene Metall/Rauheits-Karte (Holz mit Faktor 0 neu gebacken): alle Rollen auf die erste legen */
async function unifyOrm(input, output) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(input);
  const mats = doc.getRoot().listMaterials().filter((m) => m.getName().startsWith('pm_'));
  const iron = mats.find((m) => m.getName() === 'pm_iron' || m.getName() === 'pm_gold') ?? mats[0];
  const orm = iron?.getMetallicRoughnessTexture();
  if (orm) for (const m of mats) m.setMetallicRoughnessTexture(orm);
  await doc.transform(prune());
  await io.write(output, doc);
}

const src = process.argv[2] ?? 'qa_tmp/498c4_meshy_sheet/norm';
// 4.9.8c-8: dritter Parameter `module` = Architektur-Bausteine (Albedo/Normal 1K Ultra, 512 Hoch; ORM halb), Bericht neben die Quelle
// 4.9.8c-13: `deck512` = kompakte Deck-Ausstattung (beide Stufen Albedo 512, Normalkarte 256, ORM 128: drei Props zusammen ≈ 5,5 MB VRAM)
const modules = process.argv[3] === 'module' || process.argv[3] === 'deck512';
const TIERS = process.argv[3] === 'deck512' ? [['ultra', 512, 128, 256], ['high', 512, 128, 256]] : modules ? [['ultra', 1024, 512], ['high', 512, 256]] : [['ultra', 2048, 1024], ['high', 1024, 512]];
const out = 'public/assets/ships/props';
mkdirSync(out, { recursive: true });
const rows = [];
for (const f of readdirSync(src).filter((n) => n.endsWith('.glb') && !n.includes('.tmp.')).sort()) {
  const name = basename(f, '.glb');
  const tmp = join(src, `${name}.unified.tmp.glb`);
  await unifyOrm(join(src, f), tmp);
  for (const [tier, res, orm, aux] of TIERS) {
    const r = await optimizeGlb({
      input: tmp, output: join(out, `${name}_${tier}.glb`), res, auxRes: aux ?? res, ormRes: orm, quality: 88, normalQuality: 94,
      keepAttributes: false, keepMaterials: true, draco: true, weld: true,
    });
    rows.push({ name, tier, bytes: r.bytesAfter, tris: r.after.tris, materials: r.after.materials, textures: r.after.textures.map((t) => `${t.w}x${t.h}:${t.bytes}`) });
    console.log(`${name}_${tier}: ${(r.bytesAfter / 1024).toFixed(0)} KB · ${r.after.tris} Dreiecke · ${r.after.textures.map((t) => t.w).join('/')}`);
  }
  rmSync(tmp);
}
writeFileSync(modules ? join(src, '..', 'modules.json') : 'qa_tmp/498c4_meshy_sheet/props.json', JSON.stringify(rows, null, 1));
