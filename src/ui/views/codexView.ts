// Update 6.0 · Kompendium: alle Gegenstände des Spiels als Schaukasten. Links die Abteilungen, in der Mitte die Fächer (Gruppen mit Bild, Name und
// Besitz-Siegel), rechts das Blatt des gewählten Stücks. Reine Ansicht: Daten kommen aus `data/catalog.ts`, die Handlungen verdrahtet `menus.ts`.
import type { SaveData } from '../../core/save/types';
import { CATALOG_CATS, type CatalogCat, type CatalogEntry, type GlyphKind } from '../../data/catalog';
import type { FactionId } from '../../data/factions';
import { RARITIES, RARITY, type Rarity } from '../../data/rarity';
import { SHIP_CLASSES } from '../../data/ships';
import { esc } from '../dom';
import { glyphSvg } from '../itemArt';
import { flag } from '../nautical/flags';
import { goodsArt } from '../nautical/goods';
import { itemPic, picFile } from '../nautical/itemPics';
import { btn, chip, coin, glyph, kicker, longWord, purse, tip, windowBody } from '../nautical/parts';
import { shipArt } from '../nautical/ships';

export type CodexCat = CatalogCat | 'all' | 'raid';
export interface CodexState { cat: CodexCat; rarity: Rarity | 'all'; q: string; sel: string | null }

/** Sinnbild einer Abteilung: dieselben gezeichneten Zeichen wie die Gegenstände selbst */
const CAT_ART: Record<CodexCat, [GlyphKind, string, string]> = {
  all: ['amulet', '#c9a35c', '#8a5a2a'], waffen: ['sword', '#c9d2d8', '#b98a44'], ruestung: ['chest', '#7d5a3a', '#c9a35c'], talismane: ['amulet', '#58a6b8', '#d7ae52'],
  verbrauch: ['flask', '#b8452e', '#d7ae52'], schiff: ['ship', '#7a5230', '#e4d8bd'], galion: ['fig_griffin', '#c9a35c', '#7a5230'], flaggen: ['flag_krone', '#7d2a22', '#e2c48a'],
  munition: ['cannonball', '#4b5358', '#c9a35c'], raid: ['fig_skull', '#d8cdb4', '#8c2a20'],
};

/** Bild eines Eintrags: Vorräte als Stillleben, alles andere aus public/ui/items */
const art = (e: CatalogEntry): string => {
  const [kind, id] = e.id.split(':');
  if (kind === 'item') return goodsArt(id);
  if (kind === 'ship') return shipArt({ cls: SHIP_CLASSES.findIndex((c) => c.id === id) });
  if (kind === 'sail') return flag(id as FactionId, 'cx-sail');
  return itemPic(picFile(e.id));
};
const ownOf = (e: CatalogEntry, save: SaveData | null) => (save && e.own ? e.own(save) : null);

/** Fächer: Überschrift je Gruppe, darunter die Stücke mit Bild; Besitz als Siegel, Gesperrtes im Schatten */
export function codexTiles(list: readonly CatalogEntry[], sel: string | null, save: SaveData | null): string {
  if (!list.length) return `<div class="cx-empty">${glyph('book')}<b>Kein Eintrag gefunden</b><p>Versuche einen anderen Suchbegriff oder eine andere Seltenheit.</p></div>`;
  const groups = new Map<string, CatalogEntry[]>();
  for (const e of list) { const g = groups.get(e.group); if (g) g.push(e); else groups.set(e.group, [e]); }
  return [...groups].map(([name, items]) => {
    const own = save ? items.filter((e) => ownOf(e, save)?.state === 'owned').length : 0;
    return `<section class="cx-group"><h3><span>${esc(name)}</span><i></i><small>${save ? `${own} / ${items.length}` : items.length}</small></h3><div class="cx-tiles">${items.map((e) => {
      const o = ownOf(e, save)?.state;
      return `<button class="cx-tile r-${e.rarity}${e.id === sel ? ' sel' : ''}${o === 'owned' ? ' own' : ''}" data-a="pick" data-id="${esc(e.id)}" aria-pressed="${e.id === sel}" style="--wl:${longWord(e.name)}"${tip(RARITY[e.rarity].n, e.name)}>`
        + `<span class="cx-art">${art(e)}</span><b>${esc(e.name)}</b>${o === 'owned' ? `<em>${glyph('check')}</em>` : ''}</button>`;
    }).join('')}</div></section>`;
  }).join('');
}

/** Blatt des gewählten Stücks: Bild im Lichthof, Name, Seltenheit und Besitz, Geschichte, Werte, Herkunft */
export function codexCard(e: CatalogEntry | null, save: SaveData | null): string {
  if (!e) return '';
  const r = RARITY[e.rarity];
  const o = ownOf(e, save);
  const own = !o ? '' : o.state === 'owned' ? chip(o.note || 'Im Besitz', { tone: 'ok', dot: true }) : o.state === 'free' ? chip('Frei wählbar', { tone: 'ok', dot: true }) : chip(o.note || 'Noch nicht errungen', { tone: 'warn', dot: true });
  // Rang und Ansehen stehen in den Werten; was nichts bedeutet („keins“, „+0“), steht gar nicht da
  const stats = e.stats.filter((st) => st.value !== 'keins' && st.value !== '+0' && st.value !== '0');
  return `<div class="cx-stage"><span class="cx-halo"></span>${art(e)}</div>
    <div class="cx-head">${kicker(`${e.group}${e.raid ? ' · Raid-Beute' : ''}`)}<h3 class="cx-name">${esc(e.name)}</h3><div class="cx-chips">${chip(r.n, { color: `var(--nt-r-${e.rarity})`, dot: true })}${own}</div></div>
    <p class="cx-lore">${esc(e.desc)}</p>
    ${stats.length ? `<dl class="cx-stats">${stats.map((st) => `<div><dt>${esc(st.label)}</dt><dd${st.good ? ' class="up"' : ''}>${esc(st.value)}</dd></div>`).join('')}</dl>` : ''}
    <div class="cx-origin">${glyph('map')}<p><b>Herkunft</b>${esc(e.origin)}</p></div>`;
}

export const codexCount = (shown: number, total: number): string => (shown === total ? `${total} Stücke` : `${shown} von ${total} Stücken`);

export interface CodexView { state: CodexState; list: readonly CatalogEntry[]; all: readonly CatalogEntry[]; sel: CatalogEntry | null; save: SaveData | null }

export function codexView(v: CodexView): string {
  const { state: c, all, save } = v;
  const cats: [CodexCat, string][] = [['all', 'Die ganze Sammlung'], ...CATALOG_CATS.map((k): [CodexCat, string] => [k.id, k.label]), ['raid', 'Raid-Beute']];
  const owned = save ? all.filter((e) => ownOf(e, save)?.state === 'owned').length : 0;
  const count = (id: CodexCat) => (id === 'all' ? all : all.filter((e) => (id === 'raid' ? e.raid : e.cat === id))).length;
  const rail = `<nav class="cx-rail" aria-label="Abteilungen">${cats.map(([id, l]) => `<button class="cx-cat" data-a="cat" data-id="${id}" aria-pressed="${c.cat === id}"><span>${glyphSvg(...CAT_ART[id])}</span><b>${esc(l)}</b><small>${count(id)}</small></button>`).join('')}</nav>`;
  const tools = `<div class="cx-tools"><label class="cx-find">${glyph('eye')}<input type="search" placeholder="Name, Set, Herkunft …" value="${esc(c.q)}" data-input="q" aria-label="Suche im Kompendium" autocomplete="off" spellcheck="false"></label>
    <div class="cx-gems" role="group" aria-label="Seltenheit"><button data-a="rar" data-id="all" aria-pressed="${c.rarity === 'all'}">Alle</button>${RARITIES.map((r) => `<button class="r-${r}" data-a="rar" data-id="${r}" aria-pressed="${c.rarity === r}" aria-label="${esc(RARITY[r].n)}"${tip('', RARITY[r].n)}><i></i></button>`).join('')}</div>
    <span class="cx-count">${codexCount(v.list.length, all.length)}</span></div>`;
  return windowBody({
    kicker: 'Was die Meere bergen', title: 'Kompendium',
    aside: purse((save ? coin('check', `${owned}`, 'im Besitz') : '') + coin('book', `${all.length}`, 'Einträge')),
    bodyCls: 'v-cx',
    body: `<div class="cx">${rail}<div class="cx-mid">${tools}<div class="cx-list">${codexTiles(v.list, v.sel?.id ?? null, save)}</div></div><aside class="cx-card r-${v.sel?.rarity ?? 'gewoehnlich'}">${codexCard(v.sel, save)}</aside></div>`,
    foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}
