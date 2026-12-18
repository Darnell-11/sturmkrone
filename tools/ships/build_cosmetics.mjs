// 4.9.8c-6: Endgame-Kosmetik packen (nach tools/blender/build_meshy_cosmetics.py und resolve_cosmetic_sockets.py):
//   node tools/ships/build_cosmetics.mjs [quelle=qa_tmp/498c6_meshy_sheet/norm] [name …]   (ohne Namen: alle)
// Galionsfiguren (Basis + Gold) → public/assets/ships/cosmetics/<name>_{ultra,high}.glb (Albedo 2K / Normal 1K / ORM 512 bzw. 1K / 512 / 256),
// Palast-Möbel und Effekt-Träger → public/assets/ships/props/<name>_{ultra,high}.glb (1K / 512 / 256 bzw. 512 / 256 / 256).
// Draco-Geometrie, WebP-Texturen, Rollen-Materialien getrennt (`--keep-materials`), eine ORM-Karte je Modell. Die Effekt-Sockets der Figuren
// (Augen, Rachen/Schwinge aus tools/ships/cosmetic_sockets.json, Spielraum der normierten Figur) landen als Extras `sockets` am Haupt-Knoten.
// Bericht: qa_tmp/498c6_meshy_sheet/cosmetics.json (Größen, Dreiecke, Texturen).
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, basename } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import sharp from 'sharp';
import { optimizeGlb } from './optimize_glb.mjs';

const SOCKETS = JSON.parse(readFileSync('tools/ships/cosmetic_sockets.json', 'utf-8'));

/**
 * Zweiton-Mythic-Gold (4.9.8c-6b, strahlender als 4.9.8c-6): die Meshy-Gold-Fassung ist überwiegend geschwärztes Metall mit goldenen Graten
 * (mittlere Albedo ≈ 21 %) – als Metall wirkt sie fast schwarz, die erste Fassung (zwei Töne, Mittel ≈ 28 %) noch dunkelbraun. Die Farbkarte
 * wird nach Helligkeit auf drei Goldtöne gelegt: Tiefen = dunkles Altgold (Kontrast bleibt), Flächen = sattes warmes Gold, Grate = helles
 * Gelbgold; die Rampe ist zu den Flächen hin gestaucht (`GOLD_BIAS`), damit die erhabenen Teile golden strahlen. Nur Textur, gleiche Auflösung.
 * Die Töne liegen bewusst rötlicher als „Gold auf Papier“: Metall spiegelt den blauen Himmel mit seiner Albedo, eine gelbe Albedo wirkt im
 * Spiel darum oliv (gemessen Farbton 53 – 60°); mit diesen Tönen landet das Bild bei Tag bei einem warmen Gold.
 */
const GOLD_DARK = [0.40, 0.22, 0.05], GOLD_MID = [0.92, 0.60, 0.16], GOLD_BRIGHT = [1.0, 0.80, 0.36];
const GOLD_LO = 0.07, GOLD_SPAN = 0.3, GOLD_BIAS = 0.6;
export async function gradeGold(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const L = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    const t = Math.min(1, Math.max(0, (L - GOLD_LO) / GOLD_SPAN)), s = Math.pow(t * t * (3 - 2 * t), GOLD_BIAS);
    for (let c = 0; c < 3; c++) {
      const v = s < 0.5 ? GOLD_DARK[c] + (GOLD_MID[c] - GOLD_DARK[c]) * (s / 0.5) : GOLD_MID[c] + (GOLD_BRIGHT[c] - GOLD_MID[c]) * ((s - 0.5) / 0.5);
      out[i + c] = Math.round(Math.min(1, v) * 255);
    }
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** Gold-Rauheit 0,24 – 0,32 (Grün der ORM-Karte, glatt auf den Graten, rauer in den Tiefen), Metall voll (Blau; im Spiel fest 0,92) */
const GOLD_ROUGH = [0.24, 0.32], GOLD_ROUGH_SRC = [0.26, 0.48];
export async function goldOrm(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.from(data);
  for (let i = 0; i < data.length; i += 3) {
    const g = Math.min(1, Math.max(0, (data[i + 1] / 255 - GOLD_ROUGH_SRC[0]) / (GOLD_ROUGH_SRC[1] - GOLD_ROUGH_SRC[0])));
    out[i + 1] = Math.round((GOLD_ROUGH[0] + (GOLD_ROUGH[1] - GOLD_ROUGH[0]) * g) * 255);
    out[i + 2] = 255;
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/**
 * Basis-Figuren (4.9.8c-6b): Kanten-Lesbarkeit gegen den dunklen Stufe-5-Rumpf – Flächen und Grate werden um bis zu 22 % aufgehellt, die tiefsten
 * Vertiefungen bleiben (lokaler Kontrast steigt, die Silhouette löst sich vom schwarzen Knie). Farbton bleibt.
 */
const BASE_LIFT = 0.22, BASE_KEEP = [0.04, 0.14];
export async function gradeBase(png) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 3) {
    const L = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    const t = Math.min(1, Math.max(0, (L - BASE_KEEP[0]) / (BASE_KEEP[1] - BASE_KEEP[0]))), m = 1 + BASE_LIFT * t * t * (3 - 2 * t);
    for (let c = 0; c < 3; c++) out[i + c] = Math.min(255, Math.round(data[i + c] * m));
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer();
}

/** Eine ORM-Karte für alle Rollen (der Blender-Exporter schreibt sie je Rolle) und die Sockets der Figur als Extras */
async function prepare(input, output, name) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(input);
  const mats = doc.getRoot().listMaterials().filter((m) => m.getName().startsWith('pm_'));
  const first = mats.find((m) => m.getName() === 'pm_iron' || m.getName() === 'pm_gold') ?? mats[0];
  const orm = first?.getMetallicRoughnessTexture();
  if (orm) for (const m of mats) m.setMetallicRoughnessTexture(orm);
  const fig = /^figurehead_(.+?)(_gold)?$/.exec(name);
  if (fig) {
    const s = SOCKETS[fig[1]];
    if (!s) throw new Error(`Sockets fehlen: ${fig[1]}`);
    const n0 = doc.getRoot().listScenes()[0].listChildren()[0];
    n0.setExtras({ ...n0.getExtras(), sockets: s });
    if (fig[2]) {
      const gm = mats.find((m) => m.getName() === 'pm_gold');
      const gold = gm?.getBaseColorTexture();
      const img = gold?.getImage();
      if (gold && img) { gold.setImage(await gradeGold(Buffer.from(img))); gold.setMimeType('image/png'); }
      const o = gm?.getMetallicRoughnessTexture(), oi = o?.getImage();
      if (o && oi) { o.setImage(await goldOrm(Buffer.from(oi))); o.setMimeType('image/png'); }
      gm?.setRoughnessFactor(1).setMetallicFactor(0.92);
    } else {
      const seen = new Set();
      for (const m of mats) {
        const tx = m.getBaseColorTexture(), img = tx?.getImage();
        if (!tx || !img || seen.has(tx)) continue;
        seen.add(tx);
        tx.setImage(await gradeBase(Buffer.from(img))); tx.setMimeType('image/png');
      }
    }
  }
  await doc.transform(prune());
  await io.write(output, doc);
}

const src = process.argv[2] ?? 'qa_tmp/498c6_meshy_sheet/norm';
const only = process.argv.slice(3);
const REPORT = 'qa_tmp/498c6_meshy_sheet/cosmetics.json';
let rows = [];
try { if (only.length) rows = JSON.parse(readFileSync(REPORT, 'utf-8')).filter((r) => !only.includes(r.name)); } catch { rows = []; }
for (const f of readdirSync(src).filter((n) => n.endsWith('.glb') && !n.includes('.tmp.')).sort()) {
  const name = basename(f, '.glb');
  if (only.length && !only.includes(name)) continue;
  const fig = name.startsWith('figurehead_');
  const out = fig ? 'public/assets/ships/cosmetics' : 'public/assets/ships/props';
  mkdirSync(out, { recursive: true });
  const tmp = join(src, `${name}.prep.tmp.glb`);
  await prepare(join(src, f), tmp, name);
  const tiers = fig ? [['ultra', 2048, 1024, 512], ['high', 1024, 512, 256]] : [['ultra', 1024, 512, 256], ['high', 512, 256, 256]];
  for (const [tier, res, aux, orm] of tiers) {
    const r = await optimizeGlb({
      input: tmp, output: join(out, `${name}_${tier}.glb`), res, auxRes: aux, ormRes: orm, quality: 88, normalQuality: 94,
      keepAttributes: false, keepMaterials: true, draco: true, weld: true,
    });
    const tex = r.after.textures.reduce((b, t) => b + t.w * t.h * 4 * 1.34, 0);
    rows.push({ name, tier, bytes: r.bytesAfter, gpuTexMb: +(tex / 1048576).toFixed(2), tris: r.after.tris, materials: r.after.materials, textures: r.after.textures.map((t) => `${t.w}x${t.h}:${t.bytes}`) });
    console.log(`${name}_${tier}: ${(r.bytesAfter / 1024).toFixed(0)} KB · ${r.after.tris} Dreiecke · ${r.after.textures.map((t) => t.w).join('/')} · GPU ${(tex / 1048576).toFixed(1)} MB`);
  }
  rmSync(tmp);
}
writeFileSync(REPORT, JSON.stringify(rows, null, 1));
