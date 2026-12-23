// Update 6.0 · Vorstufe zu build_item_art.py: zerlegt die Bildzeichen aus src/ui/itemArt.ts in ihre Teile und rechnet jede Fläche und jede Linie
// einzeln in eine Maske um (768 × 768). Aufruf: node tools/ui/rasterize_glyphs.mjs <Zielordner> [zeichen …]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { GLYPHS as BASE } from '../../src/ui/itemArt.ts';
import { EXTRA } from './item_glyphs.mjs';
const GLYPHS = { ...BASE, ...EXTRA };

const [out, ...only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const C1 = '#010203', C2 = '#030201', INK = '#120a05';
const attr = (t, n) => new RegExp(`\\s${n}="([^"]*)"`).exec(t)?.[1];
const mask = async (inner) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 64 64">${inner}</svg>`)).ensureAlpha().extractChannel(3).raw().toBuffer();
const kinds = only.length ? only : Object.keys(GLYPHS), index = {};
for (const kind of kinds) {
  const svg = GLYPHS[kind](C1, C2), parts = [];
  // Gruppen (transform) bleiben um ihre Kinder erhalten
  const stack = [];
  for (const m of svg.matchAll(/<(\/?)(g|path|rect|circle|ellipse|polygon|line)\b([^>]*?)(\/?)>/g)) {
    const [, end, tag, raw, self] = m, a = ` ${raw}`;
    if (tag === 'g') { if (end) stack.pop(); else if (!self) stack.push(a); continue; }
    if (end) continue;
    const inh = (n) => attr(a, n) ?? [...stack].reverse().map((s) => attr(s, n)).find((v) => v !== undefined);
    const wrap = (el) => stack.reduceRight((x, s) => { const t = attr(s, 'transform'); return t ? `<g transform="${t}">${x}</g>` : x; }, el);
    const geo = a.replace(/\s(fill|stroke|fill-opacity|stroke-opacity|opacity|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|class|data-m|data-r)="[^"]*"/g, '');
    const fill = inh('fill') ?? '#000', stroke = inh('stroke'), sw = +(inh('stroke-width') ?? 1), fo = +(inh('fill-opacity') ?? 1), so = +(inh('stroke-opacity') ?? 1);
    const push = async (type, color, inner, extra = {}) => {
      const file = `${kind}_${parts.length}.bin`;
      writeFileSync(join(out, file), await mask(wrap(inner)));
      parts.push({ type, color: color === C1 ? 'c1' : color === C2 ? 'c2' : color, file, ...(attr(a, 'data-m') ? { m: attr(a, 'data-m') } : {}), ...(attr(a, 'data-r') ? { r: +attr(a, 'data-r') } : {}), ...extra });
    };
    if (fill !== 'none') {
      if (fill === '#fff' && fo < 0.75) await push('glanz', fill, `<${tag}${geo} fill="#fff"/>`, { k: fo });
      else await push('flaeche', fill, `<${tag}${geo} fill="#fff"/>`, { k: fo });
    }
    if (stroke && stroke !== 'none') {
      const line = `<${tag}${geo} fill="none" stroke="#fff" stroke-width="${sw}"${inh('stroke-linecap') ? ` stroke-linecap="${inh('stroke-linecap')}"` : ''}${inh('stroke-linejoin') ? ` stroke-linejoin="${inh('stroke-linejoin')}"` : ''}${inh('stroke-dasharray') ? ` stroke-dasharray="${inh('stroke-dasharray')}"` : ''}/>`;
      if (stroke === INK) { if (so < 1 || (fill === 'none' && sw < 2)) await push('kerbe', stroke, line, { w: sw, k: so }); } // deckende Umrisse übernimmt das Licht
      else if (stroke === '#fff' && so < 0.75) await push('glanz', stroke, line, { k: so });
      else await push('linie', stroke, line, { w: sw });
    }
  }
  index[kind] = parts;
}
// Teilläufe ergänzen das Verzeichnis, sie ersetzen es nicht
const idx = join(out, 'index.json'); writeFileSync(idx, JSON.stringify({ ...(only.length && existsSync(idx) ? JSON.parse(readFileSync(idx, 'utf8')) : {}), ...index }));
console.log(Object.entries(index).map(([k, p]) => `${k}:${p.length}`).join(' '));
