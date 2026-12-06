// Patch 4.9.5b – UV-Nähte der Grundkörper schließen (public/assets/characters/hero495/body_<sex>.glb).
// Die Meshy-Karten haben zwischen den UV-Inseln eine graue Hintergrundfarbe; beim Filtern (Mip-Stufen, Anisotropie) blutete sie an den Nähten
// als helle Linie durch (z. B. unter dem Kiefer vom Ohr bis zum Kinn). Hier: Abdeckung aller Dreiecke je Karte rastern, den Inselrand um einen
// Pixel einziehen (dort mischen sich Inhalt und Hintergrund), dann jede Insel nach außen mit ihrer eigenen Randfarbe auffüllen (Dilatation).
// Inhalt der Inseln bleibt unverändert; Geometrie, Gewichte und Morphs auch.
// Aufruf: node scripts/hero495-dilate.mjs [--write] [male|female …]   (ohne --write nur Bericht)
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const HERO = join(root, 'public', 'assets', 'characters', 'hero495');
const args = process.argv.slice(2);
const write = args.includes('--write');
const sexes = args.filter((a) => a === 'male' || a === 'female');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const PASSES = 24;

/** Dreiecke im UV-Raum auf eine Maske rastern (Pixelmitten) */
function raster(mask, W, H, uv, idx) {
  const n = idx ? idx.length / 3 : uv.length / 6;
  for (let t = 0; t < n; t++) {
    const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
    const x0 = uv[a * 2] * W, y0 = uv[a * 2 + 1] * H, x1 = uv[b * 2] * W, y1 = uv[b * 2 + 1] * H, x2 = uv[c * 2] * W, y2 = uv[c * 2 + 1] * H;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
        const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -1e-6 && w1 >= -1e-6 && w2 >= -1e-6) mask[y * W + x] = 1;
      }
    }
  }
}

/** Rand einziehen (1 px) und nach außen auffüllen: je Durchgang übernimmt jeder freie Pixel das Mittel seiner belegten Nachbarn */
function dilate(px, mask, W, H, ch) {
  const m = new Uint8Array(mask);
  // einziehen: belegte Pixel mit freiem 4er-Nachbarn werden frei (Mischpixel aus Inhalt und Hintergrund)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!mask[i]) continue;
    if ((x > 0 && !mask[i - 1]) || (x < W - 1 && !mask[i + 1]) || (y > 0 && !mask[i - W]) || (y < H - 1 && !mask[i + W])) m[i] = 0;
  }
  let filled = 0;
  const next = new Uint8Array(m);
  const acc = new Float32Array(ch);
  for (let p = 0; p < PASSES; p++) {
    next.set(m);
    let any = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (m[i]) continue;
      let k = 0;
      acc.fill(0);
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= W || (!dx && !dy)) continue;
          const j = yy * W + xx;
          if (!m[j]) continue;
          for (let c = 0; c < ch; c++) acc[c] += px[j * ch + c];
          k++;
        }
      }
      if (!k) continue;
      for (let c = 0; c < ch; c++) px[i * ch + c] = Math.round(acc[c] / k);
      next[i] = 1; any++;
    }
    m.set(next);
    filled += any;
    if (!any) break;
  }
  return filled;
}

for (const sex of sexes.length ? sexes : ['male', 'female']) {
  const path = join(HERO, `body_${sex}.glb`);
  const doc = await io.read(path);
  const texUse = new Map(); // Textur → Liste [uv, idx]
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial();
      const uvA = prim.getAttribute('TEXCOORD_0');
      if (!mat || !uvA) continue;
      const uv = uvA.getArray();
      const idx = prim.getIndices()?.getArray() ?? null;
      for (const t of [mat.getBaseColorTexture(), mat.getNormalTexture(), mat.getMetallicRoughnessTexture(), mat.getOcclusionTexture()]) {
        if (!t) continue;
        if (!texUse.has(t)) texUse.set(t, []);
        texUse.get(t).push([uv, idx]);
      }
    }
  }
  for (const [tex, uses] of texUse) {
    const img = tex.getImage();
    const meta = await sharp(Buffer.from(img)).metadata();
    const W = meta.width, H = meta.height;
    const { data, info } = await sharp(Buffer.from(img)).raw().toBuffer({ resolveWithObject: true });
    const ch = info.channels;
    const mask = new Uint8Array(W * H);
    for (const [uv, idx] of uses) raster(mask, W, H, uv, idx);
    let cov = 0;
    for (let i = 0; i < mask.length; i++) cov += mask[i];
    const px = new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    const filled = dilate(px, mask, W, H, ch);
    console.log(sex, tex.getName() || tex.getURI() || '(ohne Namen)', tex.getMimeType(), `${W}×${H}×${ch}`, 'Abdeckung', (cov / mask.length * 100).toFixed(1) + ' %', 'aufgefüllt', filled);
    if (!write) continue;
    const s = sharp(Buffer.from(px.buffer, px.byteOffset, px.length), { raw: { width: W, height: H, channels: ch } });
    const mime = tex.getMimeType();
    const out = mime === 'image/webp' ? await s.webp({ quality: 94, effort: 5 }).toBuffer()
      : mime === 'image/jpeg' ? await s.jpeg({ quality: 94 }).toBuffer()
      : await s.png({ compressionLevel: 9 }).toBuffer();
    tex.setImage(new Uint8Array(out));
  }
  if (write) {
    await io.write(path, doc);
    console.log('geschrieben', path);
  }
}
