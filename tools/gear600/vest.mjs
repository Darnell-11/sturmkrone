// Leibchen unter offenen Hemden: die Abdeckliste des Grundkleids schneidet Haut und Leibwäsche unter dem ganzen Hemd weg – durch das tief offene
// Leinenhemd der Frau sah man in das hohle Innere (bis 71 cm²: gezackte Hautkante, darunter die Innenseite des Rückens). Das Körpermodell trägt dort
// schon ein sauber geschnittenes Leibchen: sein Ausschnitt wird mit dem Stoff des Hemds gezeichnet, die Haut darüber bleibt stehen.
// Schreibt `vest` in public/assets/gear600/wear/<stück>_<geschlecht>.json: b = Punkte der Leibwäsche, g = Hemdpunkt mit ruhigem Stoff, bare = Hautpunkte,
// die sichtbar bleiben (Nummern der geschützten Körperdatei).
// Aufruf: node tools/gear600/vest.mjs top_leinenhemd female   (im Spiel: heroKit.ts, `vestGeometry`)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { io, HERO } from './figure.mjs';
import { applyPatch, wearMesh } from './patch_wear.mjs';

const OUT = 'public/assets/gear600/wear/';
/** Dreiecks-Ringe, die das Leibchen unter das Hemd und die Haut unter den Kragen weiterlaufen */
const RINGS = { vest: 3, bare: 1 };

export async function bodyMesh(sex) {
  const doc = await (await io()).read(`${HERO}body_${sex}.glb`), out = []; let off = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const A = p.getAttribute('POSITION'), n = A.getCount(), pos = new Float32Array(n * 3), e = [];
    for (let i = 0; i < n; i++) { A.getElement(i, e); pos.set([-e[0], e[1], -e[2]], i * 3); }
    out.push({ pos, idx: Uint32Array.from(p.getIndices().getArray()), off, name: p.getMaterial().getName() }); off += n;
  }
  return out;
}
/** oberstes Dreieck je Bildpunkt (Nummer + 1e7 × Satz) */
export function top(sets, yaw, pitch, y0, h, S) {
  const zb = new Float32Array(S * S).fill(-9), id = new Int32Array(S * S).fill(-1), K = S / (2 * h), cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  sets.forEach(({ g, tri }, s) => {
    const P = (i) => { const x = g.pos[i * 3], y = g.pos[i * 3 + 1] - y0, z = g.pos[i * 3 + 2], X = x * cs - z * sn, Z = x * sn + z * cs; return [S / 2 + X * K, S / 2 - (y * cp - Z * sp) * K, Z * cp + y * sp]; };
    for (const t of tri) {
      const a = P(g.idx[t * 3]), b = P(g.idx[t * 3 + 1]), d = P(g.idx[t * 3 + 2]), det = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1]); if (Math.abs(det) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))); y <= Math.min(S - 1, Math.ceil(Math.max(a[1], b[1], d[1]))); y++) for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))); x <= Math.min(S - 1, Math.ceil(Math.max(a[0], b[0], d[0]))); x++) {
        const p = ((x + 0.5 - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (y + 0.5 - a[1])) / det, q = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (x + 0.5 - a[0]) * (b[1] - a[1])) / det; if (p < 0 || q < 0 || p + q > 1) continue;
        const z = a[2] + (b[2] - a[2]) * p + (d[2] - a[2]) * q; if (z > zb[y * S + x]) { zb[y * S + x] = z; id[y * S + x] = s * 1e7 + t; }
      }
    }
  });
  return id;
}
const VIEWS = [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].flatMap((y) => [-0.25, 0.1, 0.45].map((p) => [y, p])), every = (g) => Array.from({ length: g.idx.length / 3 }, (_, i) => i);
/** Dreiecke eines Netzes, deren Ecken alle in der Menge liegen */
const inside = (g, set) => every(g).filter((t) => set.has(g.idx[t * 3]) && set.has(g.idx[t * 3 + 1]) && set.has(g.idx[t * 3 + 2]));
/** Netz-Ringe um eine Punktmenge (Nahtzwillinge zählen als ein Punkt) */
function widen(g, seed, rings) {
  const key = new Map(), w = Array.from({ length: g.pos.length / 3 }, (_, i) => { const k = `${Math.round(g.pos[i * 3] * 1e5)},${Math.round(g.pos[i * 3 + 1] * 1e5)},${Math.round(g.pos[i * 3 + 2] * 1e5)}`; if (!key.has(k)) key.set(k, i); return key.get(k); });
  let on = new Set([...seed].map((i) => w[i])); for (let r = 0; r < rings; r++) { const next = new Set(on); for (let t = 0; t < g.idx.length; t += 3) { const v = [0, 1, 2].map((k) => w[g.idx[t + k]]); if (v.some((i) => on.has(i))) for (const i of v) next.add(i); } on = next; }
  return new Set(w.map((k, i) => (on.has(k) ? i : -1)).filter((i) => i >= 0));
}
/** sichtbare Bildfläche je Satz (cm², größte Ansicht) und die getroffenen Dreiecke */
function look(sets, y0 = 1.28, h = 0.2, S = 500) {
  const hit = sets.map(() => new Set()), cm2 = sets.map(() => 0);
  for (const [yaw, pitch] of VIEWS) { const px = sets.map(() => 0); for (const v of top(sets, yaw, pitch, y0, h, S)) if (v >= 0) { const s = Math.floor(v / 1e7); px[s]++; hit[s].add(v % 1e7); } px.forEach((n, s) => { cm2[s] = Math.max(cm2[s], n * (2 * h / S) ** 2 * 1e4); }); }
  return { hit, cm2 };
}
export async function vest(stem, sex) {
  const file = `${OUT}${stem}_${sex}.json`, j = JSON.parse(readFileSync(file, 'utf8')), body = await bodyMesh(sex), skin = body[0], tops = body.find((g) => /Tops/i.test(g.name)), shirt = applyPatch(await wearMesh(stem, sex), j).map((g) => ({ g, tri: every(g) }));
  const flag = new Set(JSON.parse(readFileSync(`${HERO}wear/${stem}_${sex}.json`, 'utf8')).cover ?? []), cutOf = (f) => every(skin).filter((t) => [0, 1, 2].every((k) => f.has(skin.off + skin.idx[t * 3 + k]))), stayOf = (f) => every(skin).filter((t) => ![0, 1, 2].every((k) => f.has(skin.off + skin.idx[t * 3 + k])));
  const wide = [{ g: skin, tri: cutOf(flag) }, { g: tops, tri: every(tops) }, { g: skin, tri: stayOf(flag) }, ...shirt], a = look(wide), front = (g, t) => [0, 1, 2].every((k) => g.pos[g.idx[t * 3 + k] * 3 + 2] > -0.03 && Math.abs(g.pos[g.idx[t * 3 + k] * 3]) < 0.13), seed = (g, set) => new Set([...set].filter((t) => front(g, t)).flatMap((t) => [g.idx[t * 3], g.idx[t * 3 + 1], g.idx[t * 3 + 2]]));
  const b = [...widen(tops, seed(tops, a.hit[1]), RINGS.vest)], bare = [...widen(skin, seed(skin, a.hit[0]), RINGS.bare)].filter((i) => flag.has(skin.off + i));
  // Farbe: ruhige, etwas dunklere Stelle des Hemdstoffs
  const own = `${OUT}${stem}_col.webp`, { data: col, info: im } = await sharp(existsSync(own) ? own : `${HERO}wear/${stem}_col.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true }), T = im.width, g0 = shirt[0].g, cand = [];
  for (let i = 0; i < (j.parts[0]?.n ?? g0.pos.length / 3); i++) { const x = Math.round(g0.uv[i * 2] * T), y = Math.round(g0.uv[i * 2 + 1] * T); if (x < 9 || y < 9 || x > T - 10 || y > T - 10) continue; let s = 0, s2 = 0, sat = 0; for (let v = -8; v <= 8; v += 4) for (let u = -8; u <= 8; u += 4) { const o = ((y + v) * T + x + u) * 3, l = col[o] * 0.3 + col[o + 1] * 0.59 + col[o + 2] * 0.11; s += l; s2 += l * l; sat = Math.max(sat, Math.abs(col[o] - col[o + 2])); } s /= 25; if (sat < 26 && Math.sqrt(Math.max(0, s2 / 25 - s * s)) < 7) cand.push([s, i]); }
  cand.sort((x, y) => x[0] - y[0]); const [lum, g] = cand[Math.floor(cand.length * 0.12)];
  j.vest = { b, g, bare }; writeFileSync(file, JSON.stringify(j));
  const left = new Set([...flag].filter((c) => !bare.includes(c - skin.off))), set = new Set(b), c = look([{ g: skin, tri: cutOf(left) }, { g: tops, tri: every(tops).filter((t) => !(set.has(tops.idx[t * 3]) && set.has(tops.idx[t * 3 + 1]) && set.has(tops.idx[t * 3 + 2]))) }, { g: skin, tri: stayOf(left) }, { g: tops, tri: inside(tops, set) }, ...shirt]);
  console.log(`${stem} ${sex}: hohl sichtbar vorher ${(a.cm2[0] + a.cm2[1]).toFixed(1)} cm², nachher ${(c.cm2[0] + c.cm2[1]).toFixed(1)} cm² | Leibchen ${b.length} Punkte, ${inside(tops, set).length} Dreiecke | Haut bleibt ${bare.length} Punkte | Stoffhelligkeit ${lum.toFixed(0)} von ${cand.at(-1)[0].toFixed(0)}`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await vest(process.argv[2], process.argv[3]);
