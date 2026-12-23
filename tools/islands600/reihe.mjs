// Insel-Kit 6.0 – einfache Bilderreihe: node tools/islands600/reihe.mjs <ziel.jpg> <endung> <breite> <id> [id …]
import sharp from 'sharp'; import fs from 'node:fs';
const D = 'qa_tmp/600_aaa_masterwork/c/kit/prev/'; const [out, sfx, w0, ...ids] = process.argv.slice(2); const w = +w0, h = Math.round(w * 9 / 11), cols = Math.min(3, ids.length), comp = [];
for (let i = 0; i < ids.length; i++) if (fs.existsSync(`${D}${ids[i]}_${sfx}.jpg`)) comp.push({ input: await sharp(`${D}${ids[i]}_${sfx}.jpg`).resize(w, h, { fit: 'contain', background: '#111' }).toBuffer(), left: (i % cols) * w, top: Math.floor(i / cols) * h });
await sharp({ create: { width: cols * w, height: Math.ceil(ids.length / cols) * h, channels: 3, background: '#111' } }).composite(comp).jpeg({ quality: 88 }).toFile(out);
