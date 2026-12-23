// Update 6.0 · Pause als Kapitänstafel, Einstellungen mit Seitenleiste, Werkzeug-Fenster (Admin, Werkstatt): reine Ansichten.
import type { Game } from '../../core/game';
import { fmtInt } from '../../core/format';
import { classTitle } from '../../data/classes';
import { FACTION_LABELS, rankName } from '../../data/ranks';
import { sectorLabel } from '../../data/regions';
import { SHIP_CLASSES } from '../../data/ships';
import { esc, formatPlayTime } from '../dom';
import { btn, facts, glyph, heading, kicker, panel, rule, tip, windowBody, type GlyphId } from '../nautical/parts';
import { lookPoster } from '../nautical/people';
import { scene } from '../nautical/scenes';
import { goldPurse, tile } from './townView';

/** Pause: links der Kapitän mit Bildnis und Lage, rechts die großen Bildkacheln und das kleine Register; Werkzeuge zuletzt */
export function pauseView(g: Game, brand: string, o: { workshop: boolean; raid: boolean; tools: string }): string {
  const s = g.saveData!, p = s.player, pos = g.world.playerPos, where = sectorLabel(pos.x, pos.z);
  const entry = (a: string, icon: GlyphId, label: string) => `<button class="v-entry" data-a="${a}">${glyph(icon)}<span>${esc(label)}</span></button>`;
  return `<div class="nt-win-body v-pause">
    <aside class="v-cap">${lookPoster('me', g.world.playerLook ?? p.look, '', true)}<div class="tx">${kicker(`${FACTION_LABELS[p.faction]} · Stufe ${p.level}`)}<h3>${esc(p.name)}</h3><p>${esc(rankName(p.faction, p.fame))}, ${p.cls ? esc(classTitle(p.cls)) : ''}</p>${rule()}
      ${facts([['Schiff', esc(SHIP_CLASSES[s.ship.tier].n)], ['Gewässer', esc(where.name)], ['Ruhm', fmtInt(p.fame)], ['Auf See seit', formatPlayTime(s.meta.playTime)]])}${goldPurse(p.gold)}</div></aside>
    <div class="v-pmain">${brand}${btn('Weiterspielen', 'resume', { tone: 'gilt', wide: true, focus: true, cls: 'v-resume' })}
      <div class="v-tiles">${tile({ a: 'map', img: 'see', title: 'Seekarte', sub: 'Kurse, Inseln, Fronten', icon: 'map' })}${tile({ a: 'quests', img: 'rathaus', title: 'Auftragsbuch', sub: 'Geschichte und Aufträge', icon: 'book' })}${tile({ a: 'inv', img: 'schmiede', title: 'Inventar', sub: 'Ausrüstung und Taschen', icon: 'chest' })}${tile({ a: 'talents', img: 'fechtplatz', title: 'Kampfkunst', sub: 'Klassenbaum und Faji', icon: 'star' })}</div>
      <nav class="v-register">${entry('rep', 'flag', 'Ruf und Ehre')}${entry('rank', 'crown', 'Rangliste der Legenden')}${entry('loot', 'gem', 'Talismane und Erfolge')}${entry('compendium', 'chest', 'Item-Kompendium')}${entry('look', 'person', 'Aussehen ändern')}${entry('settings', 'gear', 'Einstellungen')}</nav>
      ${o.raid ? btn('Belagerung abbrechen', 'retreat', { tone: 'red', wide: true, sub: 'Rückzug auf dein Schiff' }) : ''}
      <div class="v-tools">${kicker('Werkzeuge zum Ausprobieren')}<div class="nt-rowx">${o.tools}${o.workshop ? '<button class="secondary" data-a="workshop">Welt-Werkstatt (Test)</button>' : ''}</div></div></div></div>
    <footer class="nt-win-foot">${btn('Spielstand exportieren', 'export', { size: 'sm' })}${btn('Spielstand importieren', 'import', { size: 'sm' })}<span class="grow"></span>${btn('Speichern', 'save', { icon: 'anchor' })}${btn('Speichern und zum Hauptmenü', 'quit', {})}</footer>`;
}

// ---------------------------------------------------------------- Einstellungen

const SET_ICON: Record<string, GlyphId> = { grafik: 'eye', steuerung: 'helm', ton: 'sound', anzeige: 'map', daten: 'shield' };
/** Rahmen der Einstellungen: Seitenleiste mit Sinnbildern, rechts die Gruppen als Schiefertafeln (`.set-group`) */
export const settingsView = (tabs: readonly (readonly [string, string])[], cur: string, body: string): string => windowBody({
  kicker: 'Kapitänskajüte', title: 'Einstellungen', aside: cur === 'daten' ? '' : btn('Zurücksetzen', 'reset', { size: 'sm', tip: 'Diesen Bereich auf die Standardwerte zurücksetzen' }), bodyCls: 'v-set',
  body: `<nav class="v-rail" role="tablist">${tabs.map(([id, l]) => `<button role="tab" data-a="tab" data-id="${id}" aria-selected="${id === cur}" aria-pressed="${id === cur}"${id === cur ? ' data-focus' : ''}>${glyph(SET_ICON[id] ?? 'gear')}<span>${esc(l)}</span></button>`).join('')}<button data-a="compendium">${glyph('chest')}<span>Item-Kompendium</span></button></nav><div class="v-setbody s-${cur}">${body}</div>`,
  foot: btn('Fertig', 'back', { tone: 'gilt' }),
});
/** Große Wahlkarte (Grafikstufe): Bild der Welt, Name, Beschreibung */
export const pickCard = (o: { a: string; id: string; on: boolean; img: Parameters<typeof scene>[0]; title: string; text: string }): string =>
  `<button class="v-pick" data-a="${o.a}" data-id="${o.id}" aria-pressed="${o.on}"><img src="${scene(o.img)}" alt="" loading="lazy" decoding="async" draggable="false"><span><b>${esc(o.title)}</b><small>${esc(o.text)}</small></span>${o.on ? glyph('check') : ''}</button>`;

// ---------------------------------------------------------------- Werkzeuge (Admin, Werkstatt)

export interface ToolGroup { title: string; sub?: string; html: string; wide?: boolean }
/** Werkzeug-Fenster: eine Tafel je Gruppe, Kennzahlen oben, alles mit denselben Knöpfen */
export const toolView = (o: { title: string; intro: string; gold: number; msg?: string; stats?: [string, string][]; groups: ToolGroup[] }): string => windowBody({
  kicker: 'Werkzeug zum Ausprobieren', title: o.title, sub: o.intro, aside: goldPurse(o.gold), msg: o.msg, body: toolGrid(o.groups, o.stats),
  foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }), bodyCls: 'v-toolwin',
});
/** Kennzahlen und Tafeln eines Werkzeug-Bereichs */
export const toolGrid = (groups: readonly ToolGroup[], stats?: readonly [string, string][]): string =>
  `${stats?.length ? `<div class="v-stats">${stats.map(([k, v]) => `<span><b>${esc(v)}</b><small>${esc(k)}</small></span>`).join('')}</div>` : ''}<div class="v-toolgrid">${groups.map((x) => panel(heading(x.title, x.sub) + x.html, { tone: 'slate', cls: x.wide ? 'wide' : '' })).join('')}</div>`;
/** 6.0: Werkzeug-Fenster mit Seitenleiste (Master-Admin): gleicher Aufbau wie die Einstellungen */
export const railView = (o: { kicker: string; title: string; sub: string; gold: number; msg?: string; nav: string; body: string }): string => windowBody({
  kicker: o.kicker, title: o.title, sub: o.sub, aside: goldPurse(o.gold), msg: o.msg, bodyCls: 'v-set v-master',
  body: `<nav class="v-rail" role="tablist" aria-label="Bereiche">${o.nav}</nav><div class="v-setbody">${o.body}</div>`,
  foot: btn('Zurück', 'back', { tone: 'gilt' }),
});
/** Auswahl-Marken in einer beschrifteten Zeile */
export const optRow = (label: string, chips: string): string => `<div class="opt"><span class="label">${esc(label)}</span><div class="chips" role="group" aria-label="${esc(label)}">${chips}</div></div>`;
export const pickChip = (a: string, id: string | number, label: string, on: boolean, o: { dis?: string; lock?: boolean } = {}): string =>
  `<button data-a="${a}" data-id="${esc(String(id))}" aria-pressed="${on}"${o.dis ? ` disabled${tip(o.dis)}` : o.lock ? tip('Noch nicht freigeschaltet') : ''}>${o.lock ? glyph('lock') : ''}${esc(label)}</button>`;
