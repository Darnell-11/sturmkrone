// Aufträge für fit_view.py + Bilderbogen: node tools/gear600/fit_job.mjs <name> '<js-Ausdruck: Liste von Ansichten>'
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
const root = process.cwd().replace(/\\/g, '/'), out = `${root}/qa_tmp/600_aaa_masterwork/e/fit`;
mkdirSync(out, { recursive: true });
const [name, file, resArg] = process.argv.slice(2), res = +(resArg || 400);
const { views } = await import(`file:///${root}/${file}`);
writeFileSync(`${out}/${name}.json`, JSON.stringify({ root, out, res, views }));
const r = spawnSync('C:/Program Files/Blender Foundation/Blender 5.3/blender.exe', ['--background', '--python', 'tools/gear600/fit_view.py', '--', `${out}/${name}.json`], { encoding: 'utf8', maxBuffer: 1 << 28 });
if (!/##fertig/.test(r.stdout)) { console.log(r.stdout.slice(-3000), r.stderr.slice(-3000)); process.exit(1); }
const cols = Math.max(...views.map((v) => v.cams.length));
const tiles = [];
for (const [y, v] of views.entries()) for (let x = 0; x < v.cams.length; x++) tiles.push({ input: `${out}/${v.name}_${x}.jpg`, left: x * res, top: y * res });
await sharp({ create: { width: cols * res, height: views.length * res, channels: 3, background: '#555' } }).composite(tiles).jpeg({ quality: 86 }).toFile(`${out}/${name}.jpg`);
console.log(`${out}/${name}.jpg`);
