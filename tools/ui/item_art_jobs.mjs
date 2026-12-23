// Update 6.0 · Schritt 1 der Gegenstandsbilder: liest Kompendium, Rüstungssets und Schiffs-Kosmetik direkt aus den Spieldaten und schreibt die Aufträge
//   <Arbeitsordner>/modelle.json (für render_item_models.py: echte Modelle) und <Arbeitsordner>/bilder.json (für build_item_art.py; `kleid` und `klinge` rechnet render_wear_art.py)
// Aufruf: node tools/ui/item_art_jobs.mjs <Arbeitsordner>
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const R = resolve(import.meta.dirname, '../..').replace(/\\/g, '/') + '/', W = resolve(process.argv[2]); mkdirSync(W, { recursive: true });
writeFileSync(`${W}/daten.ts`, `export { catalog } from '${R}src/data/catalog';export { SETS } from '${R}src/data/gear';export { FIGUREHEADS, SHIP_EFFECTS } from '${R}src/data/shipCosmetics';export { FIGUREHEAD_DEFS } from '${R}src/data/figureheads';export { socketIcon } from '${R}src/gear600/catalog';`);
await build({ root: R, configFile: false, publicDir: false, logLevel: 'error', build: { ssr: `${W}/daten.ts`, outDir: `${W}/dist`, emptyOutDir: true, minify: false } });
const { catalog, SETS, FIGUREHEADS, SHIP_EFFECTS, FIGUREHEAD_DEFS, socketIcon } = await import(pathToFileURL(`${W}/dist/daten.js`).href);
const models = [], pics = [], done = new Set();
const pic = (id, o) => { pics.push({ file: id.replace(/:/g, '_'), ...o }); done.add(id); };

// Ausrüstung: Modell mit den Farben des Sets, sonst Werkstoff aus der äußersten Hülle
const shell = {};
for (const s of SETS) for (const [slot, p] of Object.entries(s.pieces ?? {})) {
  const id = `set:${s.id}_${slot}`, e600 = socketIcon(`${s.id}_${slot}`);
  if (e600 && existsSync(`${R}public/${e600}`)) { pic(id, { from: `${R}public/${e600}`, how: 'icon' }); continue; }
  const col = (t) => t === 'item' ? s.palette[0] : t === 'item2' ? s.palette[1] ?? '#c9a35c' : t === 'skin' ? '#c99a78' : t;
  const g = p.parts?.find((q) => (q.type === 'glb' || q.type === 'held') && q.model), f = g && `${R}public/models/${g.model.includes('/') ? g.model : 'gear/' + g.model}.glb`;
  if (g && slot !== 'chest' && existsSync(f)) { // der Gehrock liegt im Modell mit ausgestreckten Ärmeln: dafür das gemalte Bild
    const long = ['weapon', 'mainhand', 'offhand'].includes(slot), name = `set_${s.id}_${slot}`;
    models.push({ name, glb: f, roles: Object.fromEntries(Object.entries(g.roles ?? {}).map(([k, v]) => [k, { finish: v.finish, c: col(v.tint) }])), zoom: 1.06, ...(long ? { mode: 'laengs', breit: true, az: 0, el: 0, roll: 45 } : slot === 'shoulder' ? { az: 205, el: 14, half: true } : { az: 208, el: /engel/.test(g.model) ? 26 : slot === 'head' ? 10 : 6, trim: slot === 'head' }) });
    pic(id, { raw: name, how: 'modell' }); continue;
  }
  const sh = p.parts?.filter((q) => q.type === 'shell' && q.look?.finish), own = sh?.filter((q) => q.tint === 'item') ?? [], q = own.at(-1) ?? sh?.at(-1);
  if (q) shell[id] = { fin: q.look.finish, trim: typeof q.look.trim === 'string' ? col(q.look.trim) : null };
}
// Galionsfiguren der Werft: die geschnitzten Modelle (Holz und Gold), Ausschnitt Kopf und Schultern
const FIG = { storm_lion: [42, 6, [275, 170, 350]], bone_kraken: [42, 6, [285, 200, 330]], iron_valkyrie: [42, 4, [262, 185, 300]], ghost_siren: [42, 4, [266, 132, 170]], leviathan_skull: [42, 6, [245, 235, 400]], obsidian_phoenix: [42, 6, [267, 215, 400]], crowned_reaper: [16, 2, [262, 147, 250]] };
for (const id in FIGUREHEADS) for (const gold of ['', '_gold']) {
  const [az, el, win] = FIG[id]; models.push({ name: `fig_${id}${gold}`, glb: `${R}public/assets/ships/cosmetics/figurehead_${id}${gold}_ultra.glb`, az, el, win }); pics.push({ file: `fig_${id}${gold}`, raw: `fig_${id}${gold}`, how: 'figur', eye: FIGUREHEADS[id].eye, id, win });
}
const OLD = { ebony: ['dunkelstahl', '#15131a'], iron: ['stahl', '#8b8f98'], wood: ['holz', '#7a4a22'], gold: ['gold', '#d7ae52'], bronze: ['gold', '#a8743a'], bone: ['knochen', '#b8a57e'], dark: ['dunkelstahl', '#2a2622'], gem: ['glut', '#ff5a2a'] };
for (const id in FIGUREHEAD_DEFS) { const f = `${R}public/models/figureheads/${id}.glb`; if (!existsSync(f)) continue; models.push({ name: `alt_${id}`, glb: f, roles: Object.fromEntries(Object.entries(OLD).map(([k, [finish, c]]) => [k, { finish, c: k === 'gem' && id === 'crowned_kraken' ? '#b45cff' : c }])), az: 48, el: 8, zoom: 1.04, trim: true }); pic(`figurehead:${id}`, { raw: `alt_${id}`, how: 'modell' }); }
// Waffen: neun Klassen-Stäbe, vier Klingen und zwei Faustwaffen in sechs Güten (je Güte ein eigenes Stück, render_wear_art.py)
const LONG = ['w_saebel', 'w_langschwert', 'w_grossschwert', 'w_doppelklinge'], STAFF = { w_feuer: '#ff6a24', w_eis: '#8fe0ff', w_wasser: '#3f9dff', w_wind: '#9dffc8', w_blitz: '#ffd84a', w_sonne: '#ffb42e', w_mond: '#b9c8ff', w_schwarzloch: '#a05cff', w_himmelslicht: '#fff0b0' };
for (const w of [...LONG, ...Object.keys(STAFF), 'w_cestus', 'w_schlagring']) {
  for (let t = 0; t < 6; t++) pics.push({ file: `${w}_${t}`, raw: w, how: 'klinge', tier: t, gem: STAFF[w] ?? null });
}
for (const k of ['bow', 'stern']) models.push({ name: `braz_${k}`, glb: `${R}public/assets/ships/props/prop_${k === 'bow' ? 'bow_brazier' : 'stern_brazier_ornate'}_ultra.glb`, az: 20, el: 14, zoom: 1.02 });
for (const id of [...Object.keys(SHIP_EFFECTS), 'aus']) pics.push({ file: `fx_${id}`, how: 'becken', id });
pics.push({ file: 'fig_keine', how: 'kleid', glyph: 'figurehead', c1: '#7a5a3a', c2: '#c9a35c' });
for (const [f, g, c] of [['konvoi', 'scales', '#2f7a4c'], ['kaperfahrt', 'swords', '#c0601c'], ['tiefsee', 'skull', '#a3201c']]) pics.push({ file: `siegel_${f}`, how: 'siegel', sign: g, c1: c });

const LINE = { schwert: 'w_saebel', faust: 'w_schlagring', effekt: 'w_feuer' };
for (const e of catalog()) {
  if (done.has(e.id)) continue; const [k, a, b] = e.id.split(':');
  if (k === 'weapon') { done.add(e.id); continue; } if (['item', 'ship', 'sail'].includes(k)) continue; // Waffen: Bild der Klasse; Vorräte: public/ui/goods; Schiffe und Fraktions-Segel zeichnet das Spiel (Riss, Flagge)
  const s = shell[e.id]; pic(e.id, { how: 'kleid', glyph: k === 'trinket' ? `tr_${a}` : k === 'ammo' ? `am_${a}` : k === 'piece' && /schiene/.test(a) ? (/^bein/.test(a) ? 'beinschiene' : 'armschiene') : e.glyph, c1: e.color, c2: e.color2 ?? s?.trim ?? '#d7ae52', ...(s ? { fin: s.fin } : k === 'piece' && /leder$/.test(a) ? { fin: 'leder', c1: '#7a4a26' } : a === 'eisenschild' ? { fin: 'stahl' } : {}), rar: e.rarity });
}
writeFileSync(`${W}/modelle.json`, JSON.stringify(models)); writeFileSync(`${W}/bilder.json`, JSON.stringify(pics));
console.log(models.length, 'Modelle', pics.length, 'Bilder', JSON.stringify(pics.reduce((o, p) => (o[p.how] = (o[p.how] ?? 0) + 1, o), {})), [...new Set(pics.map((p) => p.fin).filter(Boolean))].join(','));

// Zeichen der Siegel als Masken (768 × 768) aus den Sinnbildern der Oberfläche
const parts = (await import('node:fs')).readFileSync(`${R}src/ui/nautical/parts.ts`, 'utf8'), { default: sharp } = await import('sharp');
for (const g of ['scales', 'swords', 'skull']) {
  const inner = new RegExp(`^  ${g}: '([^']+)'`, 'm').exec(parts)[1].replace(/currentColor/g, '#fff');
  writeFileSync(`${W}/sign_${g}.bin`, await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="768" height="768" viewBox="0 0 24 24" fill="#fff">${inner}</svg>`)).ensureAlpha().extractChannel(3).raw().toBuffer());
}
