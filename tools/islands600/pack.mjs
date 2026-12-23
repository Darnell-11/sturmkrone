// Insel-Kit 6.0 – Packen: raw/<id>.glb → public/assets/world/islands_600/<id>.glb (meshopt, 14 Bit Lage, 8 Bit Farbe), Atlanten → WebP, kit.json
// Aufruf: node tools/islands600/pack.mjs [--atlas] [id …]   (ohne Kennung alle; Atlanten nur, wenn sie fehlen, älter sind oder --atlas gesetzt ist)
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core'; import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { weld, reorder, quantize } from '@gltf-transform/functions'; import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const Q = 'qa_tmp/600_aaa_masterwork/c/kit/', Z = 'public/assets/world/islands_600/', LIMIT = 1.18e6;
const arg = process.argv.slice(2), nur = arg.filter((a) => !a.startsWith('--')); fs.mkdirSync(Z, { recursive: true }); await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
// feste Reihenfolge (Auftrag), damit kit.json bei gleichem Stand gleich bleibt
export const FOLGE = 'klippe_a klippe_b klippe_c felsbogen felsnadel_a felsnadel_b brocken_a brocken_b hoehle basalt_a basalt_b basalt_c basalt_klippe lava_rand seemauer seemauer_treppe bastion seetor leuchtturm leuchtturm_ruine ruine_bogenreihe ruine_tempel krypta muehle muehle_fluegel palast zollturm eisenfort leuchtfeuer hafenkran kontor haus_a haus_b haus_c haus_nord_a haus_nord_b wachturm_holz palisade palisadentor zelt fahnenmast kapelle bruecke_seil bruecke_mast tanne_a tanne_b kiefer zypresse laubbaum_a laubbaum_b totbaum busch_a busch_b grasbueschel mauerturm trockenmauer holzzaun saeulen steg_modul600 steg_kopf600 laternenmast netzgestell pagode600 denkmal600 brueckenbogen brueckenbogen_breit holzbruecke brueckenkopf brueckenkopf_holz haus_ost_a haus_ost_b speicher_ost tor_ost zitadelle600 domfeste tenshu600 mauer_ost turm_ost torburg_ost rueck_kolonial rueck_toskana'.split(' ');
const QUELLEN = { kalk: ['rock_boulder_dry', 'marble_cliff_03', 'mossy_rock'], basalt: ['dark_rock_02', 'tiger_rock', 'mossy_rock'], laub: ['pine_bark', 'jolcham_oak_bark_01', 'bark_willow'] };
const r2 = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 + 0 : Array.isArray(v) ? v.map(r2) : v);
const r3 = (v) => v.map((x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 + 0 : r3(x)));

async function webp(at) {
  const paare = ['c', 'n', 'orm'].map((s) => [`${Q}natur/${at}_${s}.png`, `${Z}${at}_${s}.webp`]); if (!paare.every(([a]) => fs.existsSync(a))) return null;
  if (arg.includes('--atlas') || !paare.every(([a, b]) => fs.existsSync(b) && fs.statSync(b).mtimeMs >= fs.statSync(a).mtimeMs)) {
    const opt = { c: { smartSubsample: true, effort: 6 }, n: { smartSubsample: true, effort: 6 }, orm: { smartSubsample: true, effort: 6 } }; const alpha = at === 'laub', enc = (i, q) => (alpha && i === 0 ? sharp(paare[i][0]).webp({ ...opt.c, quality: q, alphaQuality: 88 }) : sharp(paare[i][0]).removeAlpha().webp({ ...opt[['c', 'n', 'orm'][i]], quality: q })).toBuffer(); // „laub“: Alpha bleibt (alphaTest 0,5)
    let lo = 40, hi = 95, best = null;                       // gemeinsame Güte so hoch wie das Budget erlaubt (Farbe +4, Rauheit/AO −14)
    while (lo <= hi) { const q = (lo + hi) >> 1, b = await Promise.all([enc(0, Math.min(98, q + 4)), enc(1, q), enc(2, Math.max(30, q - 14))]), s = b.reduce((n, x) => n + x.length, 0); if (s <= (alpha ? 1.46e6 : LIMIT)) { best = { q, b, s }; lo = q + 1; } else hi = q - 1; }
    if (!best) throw new Error('Atlas passt nicht ins Budget: ' + at); best.b.forEach((x, i) => fs.writeFileSync(paare[i][1], x)); console.log('Atlas', at, 'Güte', best.q, (best.s / 1e6).toFixed(2), 'MB', best.b.map((x) => (x.length / 1024).toFixed(0) + ' KB').join(' / '));
  }
  return { c: `${at}_c.webp`, n: `${at}_n.webp`, orm: `${at}_orm.webp`, size: 2048 };
}

const kit = { version: 1, atlases: {}, models: {} };
for (const at of ['kalk', 'basalt', 'laub']) { const a = await webp(at); if (a) kit.atlases[at] = a; }
for (const id of FOLGE) {
  const mf = `${Q}meta/${id}.json`, rf = `${Q}raw/${id}.glb`, zf = `${Z}${id}.glb`; if (!fs.existsSync(mf) || !fs.existsSync(rf)) continue;
  const m = JSON.parse(fs.readFileSync(mf));
  if ((!nur.length || nur.includes(id)) || !fs.existsSync(zf)) {
    const doc = await io.read(rf);
    await doc.transform(weld(), reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8, quantizationVolume: 'scene' }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE }); await io.write(zf, doc);
  }
  const d = await io.read(zf); const tris = [0, 1, 2].map((i) => d.getRoot().listNodes().find((n) => n.getName() === `lod${i}`)?.getMesh().listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0) ?? 0);
  const e = { file: `${id}.glb`, family: m.family }; if (m.atlas) e.atlas = m.atlas;
  Object.assign(e, { size: r2(m.size), min: r2(m.min), max: r2(m.max), tris, boxes: r2(m.boxes), circles: r2(m.circles), floors: r3(m.floors), anchors: Object.fromEntries(Object.entries(m.anchors).map(([k, v]) => [k, r3(v)])), lamps: r2(m.lamps) }); kit.models[id] = e;
}
kit.sources = Object.fromEntries(Object.entries(QUELLEN).filter(([a]) => kit.atlases[a]).map(([a, l]) => [a, l.map((n) => ({ name: n, url: `https://polyhaven.com/a/${n}`, license: 'CC0 1.0' }))]));
if (kit.sources.laub) kit.sources.laub.push({ name: 'Zweige, Nadeln, Blätter, Gras: eigene Modelle, gerastert mit tools/islands600/laub_atlas.mjs', license: 'eigene Arbeit' });
// lesbar, aber kompakt: ein Modell je Zeile; erst fertig schreiben, dann tauschen (das Spiel liest parallel)
const j = (v) => JSON.stringify(v); const txt = `{\n"version": 1,\n"atlases": ${j(kit.atlases)},\n"models": {\n${Object.entries(kit.models).map(([k, v]) => `${j(k)}: ${j(v)}`).join(',\n')}\n},\n"sources": ${j(kit.sources)}\n}\n`; JSON.parse(txt);
fs.writeFileSync(Z + 'kit.json.tmp', txt); fs.renameSync(Z + 'kit.json.tmp', Z + 'kit.json');
const ges = fs.readdirSync(Z).reduce((s, f) => s + fs.statSync(path.join(Z, f)).size, 0); console.log(Object.keys(kit.models).length, 'Modelle, gesamt', (ges / 1e6).toFixed(2), 'MB, kit.json', (txt.length / 1024).toFixed(1), 'KB');
