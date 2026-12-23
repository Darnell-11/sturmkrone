// Insel-Kit 6.0 – Kontaktbogen: node tools/islands600/sheet.mjs <ziel.jpg> <id> [id …]   (Bilder aus qa_tmp/…/c/kit/prev)
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const D = 'qa_tmp/600_aaa_masterwork/c/kit/'; const [out, ...ids] = process.argv.slice(2);
const cw = 1000, ch = 545, cols = ids.length > 1 ? 2 : 1, rows = Math.ceil(ids.length / cols), comp = [];
const lab = (t, w) => Buffer.from(`<svg width="${w}" height="24"><rect width="${w}" height="24" fill="#000a"/><text x="6" y="17" font-size="15" font-family="Segoe UI" fill="#ffe9b0">${t}</text></svg>`);
for (let i = 0; i < ids.length; i++) {
  const id = ids[i], x = (i % cols) * cw, y = Math.floor(i / cols) * ch, p = (s) => `${D}prev/${id}_${s}.jpg`;
  const m = fs.existsSync(`${D}meta/${id}.json`) ? JSON.parse(fs.readFileSync(`${D}meta/${id}.json`)) : { tris: [], size: [] };
  const put = async (f, w, h, dx, dy) => { if (fs.existsSync(f)) comp.push({ input: await sharp(f).resize(w, h, { fit: 'contain', background: '#111' }).toBuffer(), left: x + dx, top: y + dy }); };
  await put(p('a'), 660, 540, 0, 0); await put(p('b'), 335, 198, 662, 0); await put(p('l1'), 335, 170, 662, 200); await put(p('l2'), 335, 168, 662, 372);
  comp.push({ input: lab(`${id}  ${m.size.join(' × ')} m  ·  ${m.tris.join(' / ')} Dreiecke`, 560), left: x, top: y });
}
fs.mkdirSync(path.dirname(out), { recursive: true });
await sharp({ create: { width: cols * cw, height: rows * ch, channels: 3, background: '#111' } }).composite(comp).jpeg({ quality: 88 }).toFile(out);
