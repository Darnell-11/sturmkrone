// 4.9.8c-8: Kit-Entschlackung ohne Neubau. Die Anker- und Truhen-Albedo (`pa_*_albedo`) kommt in der Stufe Hoch auf 512 px (Kino Ultra bleibt 1K);
// unter Kino Ultra geht die Trim-Normalenkarte von 4096 auf 2048 px (−64 MB; die 4K-Albedo bleibt) – Platz für die fünf Meshy-Bausteine. Aufruf: node tools/ships/slim_kit.mjs [ordner]  (idempotent: schon kleine Bilder bleiben, wie sie sind)
// Nur Werkzeug (devDependencies), nichts davon landet im Spiel-Bündel.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
import draco3d from 'draco3dgltf';
import { join } from 'node:path';

// Stufe Hoch zusätzlich: Trim-Albedo 2048 → 1536 px (−9,4 MB) und die Normalkarten der fünf Meshy-Bausteine 512 → 256 px (−5 MB):
// so bleibt der Leviathan 5/5/5 unter 115 MB.
export const KIT_SLIM = {
  high: [{ pattern: /^pa_.*_albedo$/, size: 512 }, { pattern: /^gm_trim_albedo$/, size: 1536 }],
  ultra: [{ pattern: /^gm_trim_normal$/, size: 2048 }],
};
// Kino Ultra: die Normalkarten der Bausteine 1024 → 512 px (−20 MB; Albedo bleibt 1K) – so bleibt der Leviathan 5/5/5 unter 335 MB.
export const MODULE_SLIM = { high: [{ pattern: /normal/i, size: 256 }], ultra: [{ pattern: /normal/i, size: 512 }] };
const MODULES = ['kit_balustrade_ornate', 'kit_bulwark_knee_carved', 'kit_gold_filigree_trim_t5', 'kit_rope_coil_rigging', 'kit_deck_grating_ornate'];

const dir = process.argv[2] ?? 'public/assets/ships/kit';
const propDir = process.argv[3] ?? 'public/assets/ships/props';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});
const jobs = [
  ...Object.entries(KIT_SLIM).map(([tier, rules]) => [join(dir, `kit_${tier}.glb`), tier, rules]),
  ...MODULES.flatMap((m) => Object.entries(MODULE_SLIM).map(([tier, rules]) => [join(propDir, `${m}_${tier}.glb`), tier, rules])),
];
for (const [file, tier, rules] of jobs) {
  const doc = await io.read(file);
  let n = 0;
  for (const t of doc.getRoot().listTextures()) {
    const rule = rules.find((r) => r.pattern.test(t.getName()));
    if (!rule) continue;
    const img = t.getImage(), size = t.getSize();
    if (!img || !size || Math.max(size[0], size[1]) <= rule.size) continue;
    const mime = t.getMimeType();
    let s = sharp(Buffer.from(img)).resize(rule.size, rule.size, { kernel: 'lanczos3' });
    s = mime === 'image/webp' ? s.webp({ quality: /normal/.test(t.getName()) ? 95 : 90 }) : mime === 'image/jpeg' ? s.jpeg({ quality: 92 }) : s.png();
    t.setImage(new Uint8Array(await s.toBuffer()));
    console.log(`${tier}: ${t.getName()} ${size[0]}×${size[1]} → ${rule.size}×${rule.size} (${mime})`);
    n++;
  }
  if (n) await io.write(file, doc);
}
