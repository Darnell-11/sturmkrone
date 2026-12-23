// Inseln 6.0 – Maße, Kollision und Laufflächen des Insel-Kits als Daten in den Quellcode übernehmen (Bau-Daten hängen nie davon ab, ob die Modelle
// schon geladen sind). Aufruf: node tools/islands600/sync.mjs
import fs from 'node:fs';
const k = JSON.parse(fs.readFileSync('public/assets/world/islands_600/kit.json')), out = {};
for (const [id, m] of Object.entries(k.models)) out[id] = { family: m.family, ...(m.atlas ? { atlas: m.atlas } : {}), min: m.min, max: m.max, tris: m.tris, boxes: m.boxes.map((b) => b.map((v) => (v === true ? 1 : v === false ? 0 : v))), circles: m.circles, floors: m.floors, anchors: m.anchors, lamps: m.lamps };
fs.writeFileSync('src/data/islandKit.json', '{\n' + Object.entries(out).map(([i, v]) => `${JSON.stringify(i)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
console.log(Object.keys(out).length, 'Modelle,', (fs.statSync('src/data/islandKit.json').size / 1024).toFixed(1), 'KB');
