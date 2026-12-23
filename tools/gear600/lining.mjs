// Futter unter den Rissen der Pluderhose: Hautpunkte neben den Schärpen-Zipfeln hatten als nächsten Stoffpunkt die rote Schärpe und blitzten im Gang
// als rote Kleckse durch das weiße Bein; Dreiecke zwischen zwei Inseln der Karte liefen quer über fremde Farben. Unter der Schärpe bekommt das ganze
// Futter darum einen einzigen ruhigen Punkt im Hosenstoff (Feld `lining` = Eintrag im Futter, Stoffpunkt).
//   node tools/gear600/lining.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import sharp from 'sharp';
import { HERO } from './figure.mjs'; import { wearMesh } from './patch_wear.mjs'; import { bodyMesh } from './vest.mjs';
const OUT = fileURLToPath(new URL('../../public/assets/gear600/wear/', import.meta.url));
/** Stück → Unterkante der Schärpe (m) je Geschlecht: darüber darf das Futter rot sein */
const BELOW = { legs_schaerpe: { male: 0.95, female: 0.875 } };
for (const [stem, by] of Object.entries(BELOW)) for (const [sex, top] of Object.entries(by)) {
  const file = `${OUT}${stem}_${sex}.json`, j = JSON.parse(readFileSync(file, 'utf8')), L = JSON.parse(readFileSync(`${HERO}wear/${stem}_${sex}.json`, 'utf8')).lining.flat(), g = (await wearMesh(stem, sex))[0], skin = (await bodyMesh(sex))[0];
  const own = `${OUT}${stem}_col.webp`, { data, info } = await sharp(existsSync(own) ? own : `${HERO}wear/${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), T = info.width, px = (v) => Math.min(T - 1, Math.max(0, Math.floor(v * T)));
  const col = (v) => { const o = (px(g.uv[v * 2 + 1]) * T + px(g.uv[v * 2])) * 3; return [data[o], data[o + 1], data[o + 2]]; }, pts = []; for (let i = 0; i < L.length; i += 5) if (skin.pos[L[i] * 3 + 1] < top) pts.push(i / 5);
  const med = [0, 1, 2].map((e) => pts.map((k) => col(L[k * 5 + 1])[e]).sort((a, b) => a - b)[pts.length >> 1]), off = (o) => Math.hypot(data[o] - med[0], data[o + 1] - med[1], data[o + 2] - med[2]);
  // ruhigster Stoffpunkt: im Umkreis von 12 Bildpunkten kaum Abstand zum Hauptton
  let calm = -1, best = Infinity; for (let v = 0; v < g.pos.length / 3; v += 7) { const x = px(g.uv[v * 2]), y = px(g.uv[v * 2 + 1]); let s = 0; for (let a = -12; a <= 12; a += 3) for (let b = -12; b <= 12; b += 3) s = Math.max(s, off((Math.min(T - 1, Math.max(0, y + a)) * T + Math.min(T - 1, Math.max(0, x + b))) * 3)); if (s < best) { best = s; calm = v; } }
  const out = pts.flatMap((k) => [k, calm]);
  if (out.length) j.lining = out; else delete j.lining; writeFileSync(file, JSON.stringify(j)); console.log(stem, sex, `Hauptton ${med}`, `${pts.length} Futterpunkte auf Stoffpunkt ${calm} (größter Abstand im Umkreis ${best.toFixed(0)})`);
}
