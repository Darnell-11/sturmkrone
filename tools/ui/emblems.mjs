// Update 6.0 · Wappenzeichen der gerenderten Ausrüstung (Brustpanzer, Umhänge, Flaggen, Fraktions-Zier) als Masken 256 × 256 für render_wear_art.py.
// Aufruf: node tools/ui/emblems.mjs <Arbeitsordner>  →  <Arbeitsordner>/emblem_<name>.bin
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';

const mirror = (d) => `<g>${d}</g><g transform="translate(100 0) scale(-1 1)">${d}</g>`;
const feather = (n, x0, y0, len, lift) => Array.from({ length: n }, (_, i) => { const a = (-0.12 + i * 0.16) * lift, l = len * (1 - i * 0.09), y = y0 + i * 7; return `<path d="M${x0} ${y}C${x0 - l * 0.4} ${y - 14 * lift + i * 3} ${x0 - l * 0.8} ${y - 18 * lift + i * 6} ${x0 - l} ${y - 22 * lift + i * 9}C${x0 - l * 0.85} ${y + 1 + i * 4} ${x0 - l * 0.4} ${y + 9} ${x0} ${y + 8}Z"/>`; }).join('');
export const EMBLEMS = {
  krone: '<path d="M14 74L8 32L31 52L50 16L69 52L92 32L86 74ZM16 80H84V90H16Z"/><circle cx="8" cy="28" r="6"/><circle cx="92" cy="28" r="6"/><circle cx="50" cy="12" r="7"/>',
  kreuz: '<path d="M42 6H58L55 45L94 42V58L55 55L58 94H42L45 55L6 58V42L45 45Z"/>',
  georg: '<path d="M41 4H59V41H96V59H59V96H41V59H4V41H41Z"/>',
  lilie: '<path d="M50 4C62 20 66 32 60 46C57 53 56 58 56 64H44C44 58 43 53 40 46C34 32 38 20 50 4ZM28 66H72V74H28ZM45 76H55L58 90L50 97L42 90Z"/>' + mirror('<path d="M39 64C38 50 33 40 24 36C13 32 5 41 9 51C12 58 20 58 22 52C16 50 19 43 25 46C31 49 32 57 31 64Z"/>'),
  adler: '<path d="M50 6C57 6 60 12 58 18L66 21L58 24C57 30 62 36 60 48L56 70L64 90L52 82L50 97L48 82L36 90L44 70L40 48C38 36 43 30 42 24L42 14C42 9 45 6 50 6Z"/>' + mirror(feather(6, 42, 30, 40, 1.1)),
  anker: '<circle cx="50" cy="14" r="8" fill="none" stroke="#fff" stroke-width="6"/><path d="M46 22H54V80H46ZM30 30H70V38H30Z"/><path d="M12 58C14 80 30 92 50 94C70 92 86 80 88 58L76 66L80 68C76 78 66 84 50 84C34 84 24 78 20 68L24 66Z"/>',
  welle: '<path d="M4 78C10 44 30 14 62 12C84 11 98 26 96 44C94 58 80 64 70 56C62 49 68 38 77 42C76 32 64 28 54 34C42 41 40 58 52 68C62 76 80 78 96 72V90H4Z"/>',
  stern: '<path d="M50 4L61 38L96 38L68 59L79 94L50 73L21 94L32 59L4 38L39 38Z"/>',
  mond: '<path d="M8 34C8 74 30 94 50 94C70 94 92 74 92 34C84 58 70 68 50 68C30 68 16 58 8 34Z"/><circle cx="50" cy="40" r="12"/>',
  sonne: '<circle cx="50" cy="50" r="20"/>' + Array.from({ length: 12 }, (_, i) => `<path transform="rotate(${i * 30} 50 50)" d="M44 26L50 ${i % 2 ? 8 : 0}L56 26Z"/>`).join(''),
  fluegel: '<circle cx="50" cy="44" r="8"/><path d="M50 56L56 78L50 96L44 78Z"/>' + mirror(feather(6, 42, 38, 44, 0.72)),
  schaedel: '<path fill-rule="evenodd" d="M50 6C28 6 16 20 16 40C16 52 20 58 28 62V74H72V62C80 58 84 52 84 40C84 20 72 6 50 6ZM36 34A9 9 0 1 1 36 52A9 9 0 1 1 36 34ZM64 34A9 9 0 1 1 64 52A9 9 0 1 1 64 34ZM50 54L55 63H45Z"/><path d="M8 76L88 96L92 88L12 68ZM92 76L12 96L8 88L88 68Z"/>',
  maske: '<path fill-rule="evenodd" d="M10 6L30 26C42 20 58 20 70 26L90 6L82 46C82 70 68 90 50 96C32 90 18 70 18 46ZM28 44L44 50L30 56ZM72 44L56 50L70 56ZM34 68L42 72L50 69L58 72L66 68L60 80L50 77L40 80Z"/>',
  rad: '<path fill-rule="evenodd" d="M50 16A34 34 0 1 0 50 84A34 34 0 1 0 50 16ZM50 26A24 24 0 1 1 50 74A24 24 0 1 1 50 26Z"/><circle cx="50" cy="50" r="9"/>' + Array.from({ length: 8 }, (_, i) => `<rect x="46.5" y="2" width="7" height="42" rx="3" transform="rotate(${i * 45} 50 50)"/>`).join(''),
  rune: '<path d="M46 4H54V96H46ZM50 20L84 44L78 52L50 32ZM50 50L16 74L22 82L50 62Z"/><path d="M50 44L80 66L75 73L50 56ZM50 26L20 48L25 55L50 38Z"/>',
  wolf: '<path fill-rule="evenodd" d="M16 6L38 30H62L84 6L88 44L74 62L60 90L50 96L40 90L26 62L12 44ZM30 44L44 54L32 56ZM70 44L56 54L68 56ZM44 78H56L50 86Z"/>',
  drache: '<path fill-rule="evenodd" d="M6 40L22 32C30 22 42 18 54 18L70 2L68 18L92 8L80 26L98 30L82 38L94 52L78 50L86 68L72 62L76 96H34C32 78 42 70 52 62C42 66 32 64 26 58L14 62L18 54L8 52L24 48L40 50L30 42L12 46ZM46 30L58 28L56 36Z"/>',
  schild: '<path fill-rule="evenodd" d="M50 4L92 18V48C92 72 74 90 50 98C26 90 8 72 8 48V18ZM50 14L18 25V48C18 66 32 80 50 87C68 80 82 66 82 48V25Z"/><path d="M45 26H55V42H70V52H55V76H45V52H30V42H45Z"/>',
};
if (process.argv[2]) {
  const W = resolve(process.argv[2]); mkdirSync(W, { recursive: true });
  for (const [k, d] of Object.entries(EMBLEMS)) writeFileSync(`${W}/emblem_${k}.bin`, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="-4 -4 108 108" fill="#fff">${d}</svg>`)).ensureAlpha().extractChannel(3).raw().toBuffer());
  console.log(Object.keys(EMBLEMS).length, 'Zeichen');
}
