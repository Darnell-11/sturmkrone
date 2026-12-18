// Optimiert ein GLB aus Blender oder Meshy in einem Schritt (4.9.8c-1, Schiffs-Toolchain):
//   dedup → weld → prune → Draco-Geometrie → verlustarme WebP-Texturen (Zielauflösung 4K / 2K / 1K, nur verkleinern).
// Aufruf:
//   node tools/ships/optimize_glb.mjs <eingabe.glb> <ausgabe.glb> [--res 4k|2k|1k|<px>] [--quality 90] [--normal-quality 96]
//        [--aux-res 1k] [--keep-attributes] [--keep-materials] [--no-draco] [--no-weld] [--json] [--strip-textures]
// --strip-textures: alle Texturen entfernen, Materialien (Rollen) bleiben (4.9.8c-5: die Klassen-Modelle teilen den Trim-Satz `ships/kit/`).
// --keep-materials: gleiche Materialien NICHT zusammenlegen (die Namen tragen Rollen, z. B. gm_wood / gm_deck / gm_gold)
// --aux-res: eigene Zielauflösung für Normal-, ORM- und Verdeckungskarten (Standard = --res); die Farbkarte folgt --res.
// --orm-res: eigene Zielauflösung nur für ORM-/Verdeckungskarten (Standard = --aux-res; 4.9.8c-4: Meshy-Props tragen Rauheit/Metall halb so fein).
// Nur Werkzeug (devDependencies: @gltf-transform/*, draco3dgltf, sharp) – nichts davon landet im Spiel-Bündel.
// Normalkarten bekommen eine höhere Qualität (Feinstruktur), alle anderen Karten --quality. Gibt eine Bilanz aus
// (Bytes, Dreiecke, Texturen vorher/nachher); mit --json als eine JSON-Zeile (für Prüfskripte).
import { statSync } from 'node:fs';
import { NodeIO, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, draco, prune, textureCompress, weld } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';

const RES = { '4k': 4096, '2k': 2048, '1k': 1024, '512': 512 };

export function parseArgs(argv) {
  const o = { input: '', output: '', res: 2048, auxRes: 0, ormRes: 0, quality: 90, normalQuality: 96, keepAttributes: false, keepMaterials: false, draco: true, weld: true, json: false, stripTextures: false };
  const pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--res') { const v = String(argv[++i] ?? '').toLowerCase(); o.res = RES[v] ?? Number(v); }
    else if (a === '--aux-res') { const v = String(argv[++i] ?? '').toLowerCase(); o.auxRes = RES[v] ?? Number(v); }
    else if (a === '--orm-res') { const v = String(argv[++i] ?? '').toLowerCase(); o.ormRes = RES[v] ?? Number(v); }
    else if (a === '--quality') o.quality = Number(argv[++i]);
    else if (a === '--normal-quality') o.normalQuality = Number(argv[++i]);
    else if (a === '--keep-attributes') o.keepAttributes = true;
    else if (a === '--keep-materials') o.keepMaterials = true;
    else if (a === '--no-draco') o.draco = false;
    else if (a === '--no-weld') o.weld = false;
    else if (a === '--json') o.json = true;
    else if (a === '--strip-textures') o.stripTextures = true;
    else pos.push(a);
  }
  [o.input, o.output] = pos;
  if (!o.input || !o.output) throw new Error('Aufruf: node tools/ships/optimize_glb.mjs <eingabe.glb> <ausgabe.glb> [--res 4k|2k|1k]');
  if (!(o.res >= 64 && o.res <= 8192)) throw new Error('--res muss 4k, 2k, 1k oder eine Pixelzahl 64 … 8192 sein');
  if (!o.auxRes) o.auxRes = o.res;
  if (!o.ormRes) o.ormRes = o.auxRes;
  if (!(o.auxRes >= 4 && o.auxRes <= 8192)) throw new Error('--aux-res muss 4k, 2k, 1k oder eine Pixelzahl sein');
  if (!(o.quality > 0 && o.quality <= 100) || !(o.normalQuality > 0 && o.normalQuality <= 100)) throw new Error('--quality 1 … 100');
  return o;
}

function stats(doc) {
  let tris = 0, prims = 0, noUv = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      prims++;
      if (!p.getAttribute('TEXCOORD_0')) noUv++;
      const idx = p.getIndices();
      const pos = p.getAttribute('POSITION');
      if (p.getMode() === 4) tris += (idx ? idx.getCount() : pos ? pos.getCount() : 0) / 3;
    }
  }
  const textures = doc.getRoot().listTextures().map((t) => {
    const s = t.getSize();
    return { name: t.getName() || t.getURI(), mime: t.getMimeType(), w: s?.[0] ?? 0, h: s?.[1] ?? 0, bytes: t.getImage()?.byteLength ?? 0 };
  });
  return { tris: Math.round(tris), prims, noUv, meshes: doc.getRoot().listMeshes().length, materials: doc.getRoot().listMaterials().length, textures };
}

export async function optimizeGlb(opts) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });
  const before = statSync(opts.input).size;
  const doc = await io.read(opts.input);
  const s0 = stats(doc);
  if (opts.stripTextures) {
    for (const m of doc.getRoot().listMaterials()) {
      m.setBaseColorTexture(null); m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setEmissiveTexture(null);
    }
    // Die Klassen-Modelle zeichnen mit dem Trim-Satz des Kits: TEXCOORD_0 MUSS bleiben. prune() entfernt sonst jede Spur, die kein Material
    // mehr liest (4.9.8c-5: ohne UV stand der ganze Rumpf auf einem Texel des Atlas – schwarz, ohne Maserung und Zierbänder). Nur die vom Spiel
    // ohnehin verworfenen Spuren (Tangenten, weitere UV-Sätze) gehen hier; danach prune mit keepAttributes.
    for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
      for (const sem of prim.listSemantics()) if (sem === 'TANGENT' || /^TEXCOORD_[1-9]$/.test(sem)) prim.setAttribute(sem, null);
    }
  }
  const steps = [opts.keepMaterials ? dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH, PropertyType.TEXTURE] }) : dedup()];
  if (opts.weld) steps.push(weld());
  steps.push(prune({ keepAttributes: opts.keepAttributes || opts.stripTextures }));
  await doc.transform(...steps);
  const resize = [opts.res, opts.res];
  const aux = [opts.auxRes ?? opts.res, opts.auxRes ?? opts.res];
  const orm = [opts.ormRes ?? aux[0], opts.ormRes ?? aux[1]];
  // Normalkarten getrennt und feiner (Fugen und Maserung sollen nicht verwaschen); ORM/Verdeckung mit der Hilfs-Auflösung
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: aux, quality: opts.normalQuality, slots: /^normalTexture$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: orm, quality: opts.quality, slots: /^(metallicRoughnessTexture|occlusionTexture)$/ }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize, quality: opts.quality, slots: /^(?!normalTexture$|metallicRoughnessTexture$|occlusionTexture$).*$/ }),
  );
  if (opts.draco) await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8 }));
  await io.write(opts.output, doc);
  const after = statSync(opts.output).size;
  const s1 = stats(await io.read(opts.output));
  return { input: opts.input, output: opts.output, res: opts.res, bytesBefore: before, bytesAfter: after, before: s0, after: s1 };
}

const isMain = import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/').replace(/^\//, '')}` || process.argv[1]?.endsWith('optimize_glb.mjs');
if (isMain) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const r = await optimizeGlb(opts);
    if (opts.json) console.log(JSON.stringify(r));
    else {
      const kb = (b) => (b / 1024).toFixed(0) + ' KB';
      console.log(`${r.input} → ${r.output}`);
      console.log(`  Größe ${kb(r.bytesBefore)} → ${kb(r.bytesAfter)} · Dreiecke ${r.before.tris} → ${r.after.tris} · Netze ${r.after.meshes} · Materialien ${r.after.materials}`);
      for (const t of r.after.textures) console.log(`  Textur ${t.name || '(ohne Name)'} ${t.w}×${t.h} ${t.mime} ${kb(t.bytes)}`);
    }
  } catch (e) {
    console.error(String(e?.message ?? e));
    process.exit(1);
  }
}
