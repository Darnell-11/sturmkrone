// 4.9.8c-6: Speicherbedarf jedes Schiffs-Props je Fassung (Grafik- plus Arbeitsspeicher, genau wie `resBytes` in shipProps.ts zählt) und flache Normal-Maps.
// Texturen RGBA8 mit Mip-Kette (× 1,34), Geometrie nach dem Draco-Entpacken (Index Uint32, Farbe als Float32 × 3, ohne Tangenten/uv1–3).
// Flach: die Normal-Map eines Props neigt 95 % ihrer Texel um höchstens FLAT_P95 Grad (gemessen 4.9.8c-6: Median 0,3°, die Form steckt in der Geometrie);
// der Lader ersetzt sie dann durch EINE gemeinsame flache Textur (gleiches Programm, eingefroren verglichen: ≤ 0,3 % der Pixel ändern sich um mehr als 8 Stufen).
// Galionsfiguren behalten ihre Normal-Map (Glanzkanten der Schnitzerei sind sichtbar).
// Ergebnis `src/data/gm/prop_bytes.json` – Grundlage des Budget-Wächters der Kosmetik (`planCosmetics`) und des Laders (`flat`).
//   node tools/ships/prop_bytes.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const DIRS = ['public/assets/ships/props', 'public/assets/ships/cosmetics'];
const FLAT_P95 = 5.5;
const COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

async function tilt95(buf) {
  const { data, info } = await sharp(buf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height, dev = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = data[i * 3] / 127.5 - 1, y = data[i * 3 + 1] / 127.5 - 1, z = data[i * 3 + 2] / 127.5 - 1;
    dev[i] = Math.acos(Math.max(-1, Math.min(1, z / Math.max(1e-6, Math.hypot(x, y, z))))) * 180 / Math.PI;
  }
  dev.sort();
  return dev[Math.floor(n * 0.95)];
}

async function measure(file, isFig) {
  const b = readFileSync(file);
  const len = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + len).toString()), bin = 20 + len + 8;
  const src = (ti) => { const t = j.textures[ti]; return t.source ?? t.extensions?.EXT_texture_webp?.source; };
  const img = (i) => { const bv = j.bufferViews[j.images[i].bufferView]; return b.slice(bin + (bv.byteOffset ?? 0), bin + (bv.byteOffset ?? 0) + bv.byteLength); };
  const used = new Set(), normals = new Set();
  for (const m of j.materials ?? []) {
    if (m.name === 'pm_glass') continue;
    const pbr = m.pbrMetallicRoughness ?? {};
    for (const t of [pbr.baseColorTexture, pbr.metallicRoughnessTexture, m.occlusionTexture, m.emissiveTexture]) if (t) used.add(src(t.index));
    if (m.normalTexture) normals.add(src(m.normalTexture.index));
  }
  let tilt = 0;
  for (const i of normals) tilt = Math.max(tilt, await tilt95(img(i)));
  const flat = !isFig && normals.size > 0 && tilt <= FLAT_P95;
  if (!flat) for (const i of normals) used.add(i);
  let tex = 0;
  for (const i of used) { const { width, height } = await sharp(img(i)).metadata(); tex += width * height * 4 * 1.34; }
  let geo = 0; const seen = new Set();
  for (const mesh of j.meshes) for (const p of mesh.primitives) {
    const key = JSON.stringify([p.attributes, p.indices]);
    if (seen.has(key)) continue; seen.add(key);
    const glass = j.materials?.[p.material]?.name === 'pm_glass';
    const dr = !!p.extensions?.KHR_draco_mesh_compression;
    for (const [name, ai] of Object.entries(p.attributes)) {
      const a = j.accessors[ai];
      if (/^(TANGENT|TEXCOORD_[123])$/.test(name)) continue;
      if (name.startsWith('COLOR')) { if (!glass) geo += a.count * 12; continue; }
      geo += a.count * COMP[a.type] * (dr ? 4 : BYTES[a.componentType]);
    }
    if (!Object.keys(p.attributes).some((k) => k.startsWith('COLOR')) && !glass) geo += j.accessors[p.attributes.POSITION].count * 12;
    if (p.indices !== undefined) geo += j.accessors[p.indices].count * (dr ? 4 : BYTES[j.accessors[p.indices].componentType]);
  }
  return { bytes: Math.round(tex + geo), tilt: Math.round(tilt * 10) / 10, flat };
}

const out = { _doc: 'node tools/ships/prop_bytes.mjs – Bytes je Prop und Fassung (wie resBytes in shipProps.ts, flache Normal-Maps nicht mitgezählt), flat = gemeinsame flache Normal-Map' };
for (const dir of DIRS) for (const f of readdirSync(dir).sort()) {
  const m = /^(.+)_(ultra|high)\.glb$/.exec(f);
  if (!m) continue;
  const r = await measure(`${dir}/${f}`, m[1].startsWith('figurehead_'));
  const e = (out[m[1]] ??= { high: 0, ultra: 0, flat: true, tilt: 0 });
  e[m[2]] = r.bytes;
  e.flat = e.flat && r.flat;
  e.tilt = Math.max(e.tilt, r.tilt);
}
writeFileSync('src/data/gm/prop_bytes.json', JSON.stringify(out));
for (const [k, v] of Object.entries(out)) if (k !== '_doc') console.log(k.padEnd(36), 'hoch', (v.high / 1048576).toFixed(2), 'ultra', (v.ultra / 1048576).toFixed(2), 'p95', v.tilt, v.flat ? 'flach' : '');
