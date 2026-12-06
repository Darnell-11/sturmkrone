// Patch 4.9.5 – Nachbearbeitung der Figuren-Dateien aus Blender (tools/blender/hero495/):
//  1. entfernt Fremdobjekte aus der Blender-Startszene (Würfel, Kugel …) aus allen GLBs in public/assets/characters/hero495/ und wear/,
//  2. wandelt die Karten aus qa_tmp/c495/wear/<teil>/<teil>_{col,nrm,orm}.png in WebP neben die Kleidungs-GLBs (wear/<teil>_col.webp …).
// Aufruf: node scripts/hero495-pack.mjs [teil …]   (ohne Angabe: alle)
import { readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const HERO = join(root, 'public', 'assets', 'characters', 'hero495');
// Fit-Studio: HERO495_WEAR_DIR = Zwischenordner (nur Fremdobjekte entfernen, keine Karten, Körper-Ordner unberührt)
const STAGE = process.env.HERO495_WEAR_DIR || '';
const WEAR = STAGE || join(HERO, 'wear');
const TMP = join(root, 'qa_tmp', 'c495', 'wear');
const only = new Set(process.argv.slice(2));
const STRAY = /^(Cube|Icosphere|Sphere|Plane|Camera|Light|Suzanne)(\.\d+)?$/;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function clean(path) {
  const doc = await io.read(path);
  let n = 0;
  for (const node of doc.getRoot().listNodes()) {
    if (STRAY.test(node.getName()) && !node.getSkin()) {
      node.dispose();
      n++;
    }
  }
  if (n) {
    await doc.transform(prune());
    await io.write(path, doc);
  }
  return n;
}

const stem = (f) => f.replace(/_(male|female)\.glb$/, '').replace(/_hat$/, '');
for (const dir of STAGE ? [WEAR] : [HERO, WEAR]) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.glb'))) {
    if (only.size && !only.has(stem(f)) && dir === WEAR) continue;
    if (only.size && dir === HERO) continue;
    const n = await clean(join(dir, f));
    if (n) console.log('bereinigt', f, n);
  }
}
// Bart: Daten-Textur (R Helligkeit, G Länge, B Auflösen, A Stoppeln) verlustfrei MIT Alpha – die Kanäle sind Schwellwerte, keine Farbe
const beardSrc = join(TMP, 'beard', 'beard_tex.png');
if (!STAGE && existsSync(beardSrc) && (!only.size || only.has('beard'))) {
  const dst = join(WEAR, 'beard_tex.webp');
  // exact: die Kanäle unter Alpha 0 sind Daten (Länge, Auflösen) – ohne `exact` überschreibt der Kodierer sie (847 000 von 858 000 Pixeln)
  await sharp(beardSrc).webp({ lossless: true, effort: 6, exact: true }).toFile(dst);
  console.log('karte', 'beard_tex.webp', (statSync(dst).size / 1024).toFixed(0), 'KB');
}
// Karten: Farbe sRGB-WebP q88, Relief und ORM verlustarm (q95), 2048 bzw. 1024 wie aus Blender
if (!STAGE && existsSync(TMP)) {
  for (const t of readdirSync(TMP)) {
    if (only.size && !only.has(t)) continue;
    // Bart: nur die Daten-Textur oben (die Farbe rechnet der Shader aus Haarfarbe und Helligkeitskanal)
    if (t === 'beard') continue;
    for (const k of ['col', 'nrm', 'orm']) {
      const src = join(TMP, t, `${t}_${k}.png`);
      if (!existsSync(src)) continue;
      const dst = join(WEAR, `${t}_${k}.webp`);
      await sharp(src).removeAlpha().webp({ quality: k === 'col' ? 88 : 95, effort: 5 }).toFile(dst);
      console.log('karte', `${t}_${k}.webp`, (statSync(dst).size / 1024).toFixed(0), 'KB');
    }
  }
}
