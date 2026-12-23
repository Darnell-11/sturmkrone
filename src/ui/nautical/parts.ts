// Update 6.0 · HTML-Bausteine des Nautik-Designs (rein, ohne DOM; Stile in ui/css/nauticalTheme.css, Werkstoffe in ./art).
// Alle Funktionen liefern fertiges HTML. `text` wird immer entschärft (`esc`), Parameter mit dem Namen `html` nicht – dort nur eigene Bausteine
// übergeben. Klicks laufen über `data-a`/`data-id` (Menus.open verdrahtet sie), Tooltips über `data-tip` (./tooltip.ts), nie über `title`.

import { esc } from '../dom';
import { fmtInt } from '../../core/format';
import { compassRose, crestSvg, CREST_PATHS } from '../nauticArt';
import type { OfficerRole } from '../../crew/crewTypes';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
const st = (o: Record<string, string | number | null | undefined>) => {
  const s = Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}:${v}`).join(';');
  return s ? ` style="${s}"` : '';
};
const k01 = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));

/** Tooltip-Attribute: Überschrift + Text (Zeilenumbruch mit \n) */
export const tip = (text: string, head = ''): string => (text || head ? ` data-tip="${esc(text)}"${head ? ` data-tip-h="${esc(head)}"` : ''}` : '');

// ---------------------------------------------------------------- Zeichen (24 × 24, einfarbig über currentColor)

/** Sinnbilder der Oberfläche – eigene Zeichnungen, ersetzen Emoji im ganzen Spiel */
export const GLYPHS = {
  gold: '<circle cx="12" cy="12" r="9.2" fill-opacity=".28"/><path d="M12 2.8a9.2 9.2 0 1 0 0 18.4 9.2 9.2 0 0 0 0-18.4Zm0 1.9a7.3 7.3 0 1 1 0 14.6 7.3 7.3 0 0 1 0-14.6Z"/><path d="m7.4 15.6-.6-6 2.9 2.3L12 7.6l2.3 4.3 2.9-2.3-.6 6Z"/>',
  letter: '<path d="M3 5.5h18v13H3zm1.8 2.1v9.1h14.4V7.6L12 13.2Zm1.9-.3L12 11.3l5.3-4Z"/><circle cx="12" cy="13.6" r="2.6"/>',
  coins: '<path d="M9 4c3.3 0 6 1.1 6 2.5S12.3 9 9 9 3 7.9 3 6.5 5.7 4 9 4Zm-6 4.6c1.3 1 3.5 1.6 6 1.6s4.7-.6 6-1.6v2.3c0 1.4-2.7 2.5-6 2.5s-6-1.1-6-2.5Zm0 4.4c1.3 1 3.5 1.6 6 1.6v3.8c-3.3 0-6-1.1-6-2.5Zm13-1.4c2.9.2 5 1.2 5 2.4 0 1.4-2.7 2.5-6 2.5l-3.6-.4v-2.3c2.4-.3 4.3-1.1 4.6-2.2Zm-4.6 6.4c1 .3 2.3.5 3.6.5 2.5 0 4.7-.6 6-1.6V19c0 1.4-2.7 2.5-6 2.5-1.3 0-2.6-.2-3.6-.5Z"/>',
  bandage: '<path d="M9.5 3h5v6.5H21v5h-6.5V21h-5v-6.5H3v-5h6.5Z"/>',
  rum: '<path d="M10 2h4v4.2c2.3 1 3.5 2.7 3.5 5V20a1.8 1.8 0 0 1-1.8 1.8H8.3A1.8 1.8 0 0 1 6.5 20v-8.8c0-2.3 1.2-4 3.5-5Zm-1.6 9.8v5.4h7.2v-5.4Z"/>',
  plank: '<path d="m3 15.5 14.6-8.4 2.3 4L5.3 19.5Zm1.5-5.3L15.6 3.8l1.3 2.2L5.8 12.4Z"/><circle cx="6" cy="16.5" r=".8" fill="#000" fill-opacity=".5"/><circle cx="17.2" cy="10" r=".8" fill="#000" fill-opacity=".5"/>',
  ship: '<path d="M11.3 2v11.5H5.2C6 8.5 8.3 4.5 11.3 2Zm1.6 1.8c3.4 2.2 5.4 5.5 6 9.7h-6ZM2.5 15h19l-2.6 5.2H5.3Z"/>',
  anchor: '<path d="M12 1.8a2.8 2.8 0 0 1 1.3 5.3v1.7h3v2.1h-3v8.3c2.9-.5 4.8-2.2 5.3-4.7l-2 .6 2.4-4.3 2.9 3.7-1.8-.2c-.4 4.4-3.5 7.4-8.1 7.9-4.6-.5-7.7-3.5-8.1-7.9l-1.8.2L5 10.8l2.4 4.3-2-.6c.5 2.5 2.4 4.2 5.3 4.7v-8.3h-3V8.8h3V7.1A2.8 2.8 0 0 1 12 1.8Zm0 1.8a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z"/>',
  swords: '<path d="m3 2.5 1-.2 9.3 8.3-1.7 1.9L3.2 3.5Zm18 0-1-.2-9.3 8.3 1.7 1.9 8.4-9ZM6 14.3l3.6 3.3-1.2 1.3-1.2-1-2.6 3-1.7-1.5 2.6-3-1-1Zm12 0-3.6 3.3 1.2 1.3 1.2-1 2.6 3 1.7-1.5-2.6-3 1-1Zm-7.7-2 5 4.5 1.4-1.5-5-4.5Z"/>',
  shield: '<path d="M12 2c2.7 1.8 5.5 2.7 8.5 2.8-.1 8-2.6 13.7-8.5 17.2C6.1 18.5 3.6 12.8 3.5 4.8 6.5 4.7 9.3 3.8 12 2Zm0 2.5c-2 1.2-4.2 1.9-6.4 2.2.4 5.9 2.4 10 6.4 12.8Z"/>',
  crown: '<path d="m3 18.5-1.2-10 5.3 4L12 4l4.9 8.5 5.3-4-1.2 10Zm.3 1.5h17.4v2H3.3Z"/>',
  helm: '<path d="M11 1.5h2v2.6a8 8 0 0 1 3.9 1.6l1.9-1.9 1.4 1.4-1.9 1.9a8 8 0 0 1 1.6 3.9h2.6v2h-2.6a8 8 0 0 1-1.6 3.9l1.9 1.9-1.4 1.4-1.9-1.9a8 8 0 0 1-3.9 1.6v2.6h-2v-2.6a8 8 0 0 1-3.9-1.6l-1.9 1.9-1.4-1.4 1.9-1.9A8 8 0 0 1 4.1 13H1.5v-2h2.6a8 8 0 0 1 1.6-3.9L3.8 5.2l1.4-1.4 1.9 1.9A8 8 0 0 1 11 4.1Zm1 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm0 3.6a2.4 2.4 0 1 1 0 4.8 2.4 2.4 0 0 1 0-4.8Z"/>',
  map: '<path d="m2 5.5 6.5-2.7 7 2.5L22 2.8v15.7l-6.5 2.7-7-2.5L2 21.2Zm7.5-.7v12.3l5 1.8V6.6ZM4 7v11.2l3.5-1.5V5.5Zm12.5-.3v11.9l3.5-1.5V5.3Z"/>',
  book: '<path d="M3 4.5C6.5 3.3 9.5 3.6 12 5.3c2.5-1.7 5.5-2 9-.8v14.7c-3.4-1-6.4-.8-9 .9-2.6-1.7-5.6-1.9-9-.9Zm2 1.6v10.7c2.2-.4 4.2-.2 6 .6V7c-1.8-1-3.8-1.3-6-.9Zm14 0c-2.2-.4-4.2-.1-6 .9v10.4c1.8-.8 3.8-1 6-.6Z"/>',
  chest: '<path d="M5.5 4h13A3.5 3.5 0 0 1 22 7.5V11h-7.5v-1.5h-5V11H2V7.5A3.5 3.5 0 0 1 5.5 4ZM2 12.5h7.5V15h5v-2.5H22V20H2Zm9-1.5h2v2.5h-2Z"/>',
  hammer: '<path d="M13.5 2.5 20 6l1.5 3-2.3 1.2-1.8-1-1.4 1.2-3.2-2.8L4.5 18.3 2 21.5l3.5-1.7L14.3 9.6 11 6.7l1.4-1.5Z"/><path d="m3 19 9-10.5 2.2 2L5.2 21Z"/>',
  scales: '<path d="M11 2h2v2.3l6.5 1.5 2.7 7.7c0 2-1.5 3.2-3.7 3.2s-3.7-1.2-3.7-3.2l2.3-6.2-4.1-1V19h4v2H7v-2h4V6.3l-4.1 1 2.3 6.2c0 2-1.5 3.2-3.7 3.2s-3.7-1.2-3.7-3.2l2.7-7.7L11 4.3Zm-5.5 6.5L3.7 13h3.6Zm13 0L16.7 13h3.6Z"/>',
  flame: '<path d="M12.5 1.5c.8 3.5 5.8 6 5.8 12a6.3 6.3 0 0 1-12.6 0c0-2.8 1.3-4.5 2.5-6 .2 1.7.8 2.7 1.7 3.2-.3-3.6.6-6.8 2.6-9.2Zm-.4 11c-1.4 1.6-2.1 2.7-2.1 4a2.2 2.2 0 0 0 4.4 0c0-1.5-1.5-2.3-2.3-4Z"/>',
  flag: '<path d="M4 2h1.8v1.3c4.5-1.8 7 1.9 14.2-.3-1.5 3-1.5 5.5 0 8.5-7.2 2.2-9.7-1.5-14.2.3V22H4Z"/>',
  star: '<path d="m12 1.5 2.7 7.1 7.6.4-5.9 4.8 2 7.3L12 17l-6.4 4.1 2-7.3L1.7 9l7.6-.4Z"/>',
  lock: '<path d="M12 2a5 5 0 0 1 5 5v3h2v11.5H5V10h2V7a5 5 0 0 1 5-5Zm0 2a3 3 0 0 0-3 3v3h6V7a3 3 0 0 0-3-3Zm0 9a1.8 1.8 0 0 0-.9 3.3V19h1.8v-2.7A1.8 1.8 0 0 0 12 13Z"/>',
  check: '<path d="m9.3 19.5-6.5-6.3 2.3-2.5 4 3.8L18.8 4l2.4 2.3Z"/>',
  cross: '<path d="m5 2.8 7 7 7-7L21.2 5l-7 7 7 7-2.2 2.2-7-7-7 7L2.8 19l7-7-7-7Z"/>',
  hourglass: '<path d="M5 2h14v2.5h-1.5c0 3.7-1.3 5.5-3.8 7.5 2.5 2 3.8 3.8 3.8 7.5H19V22H5v-2.5h1.5c0-3.7 1.3-5.5 3.8-7.5-2.5-2-3.8-3.8-3.8-7.5H5Zm3.7 2.5c.2 2.2 1.2 3.7 3.3 5.2 2.1-1.5 3.1-3 3.3-5.2ZM12 14.3c-1.7 1.2-2.7 2.5-3.1 4.2L12 16.8l3.1 1.7c-.4-1.7-1.4-3-3.1-4.2Z"/>',
  dice: '<path d="M4 4h16v16H4Zm2 2v12h12V6Z"/><circle cx="8.7" cy="8.7" r="1.4"/><circle cx="15.3" cy="8.7" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="8.7" cy="15.3" r="1.4"/><circle cx="15.3" cy="15.3" r="1.4"/>',
  gear: '<path d="m10.3 2-.5 2.7-1.7.7-2.3-1.5-2.3 2.3 1.5 2.3-.7 1.7-2.7.5v3.3l2.7.5.7 1.7-1.5 2.3 2.3 2.3 2.3-1.5 1.7.7.5 2.7h3.3l.5-2.7 1.7-.7 2.3 1.5 2.3-2.3-1.5-2.3.7-1.7 2.7-.5v-3.3l-2.7-.5-.7-1.7 1.5-2.3-2.3-2.3-2.3 1.5-1.7-.7-.5-2.7Zm1.7 6.3a3.7 3.7 0 1 1 0 7.4 3.7 3.7 0 0 1 0-7.4Z"/>',
  sound: '<path d="M3 9h4l5.5-5v16L7 15H3Zm12.2-1.7 1.4-1.5a8.5 8.5 0 0 1 0 12.4l-1.4-1.5a6.5 6.5 0 0 0 0-9.4Zm-1.5 2.2 1.3-1.4a5.4 5.4 0 0 1 0 7.8l-1.3-1.4a3.5 3.5 0 0 0 0-5Z"/>',
  eye: '<path d="M12 5c4.7 0 8.3 2.6 10.5 7-2.2 4.4-5.8 7-10.5 7S3.7 16.4 1.5 12C3.7 7.6 7.3 5 12 5Zm0 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Zm0 2.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z"/>',
  person: '<path d="M12 2a4.5 4.5 0 0 1 4.5 4.5c0 2.7-2 5.2-4.5 5.2s-4.5-2.5-4.5-5.2A4.5 4.5 0 0 1 12 2ZM3.5 21.5c.3-5 2.8-7.8 6-8.4L12 16l2.5-2.9c3.2.6 5.7 3.4 6 8.4Z"/>',
  undo: '<path d="M12.5 5.2V1.6L6 6.6l6.5 5V7.9a5.6 5.6 0 1 1-5.6 5.9H4.2A8.3 8.3 0 1 0 12.5 5.2Z"/>',
  arrow: '<path d="M3 10.5h12.3l-4-4L13.2 4.5l7.3 7.5-7.3 7.5-1.9-2 4-4H3Z"/>',
  skull: '<path d="M12 2c5 0 8.5 3.3 8.5 7.8 0 2.9-1.3 4.8-3.5 6V20h-2.3v-2h-1.6v2h-2.2v-2H9.3v2H7v-4.2c-2.2-1.2-3.5-3.1-3.5-6C3.5 5.3 7 2 12 2ZM8.5 8.5a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4Zm7 0a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4ZM12 12.8l-1.2 2.4h2.4Z"/>',
  cannon: '<path d="M2 8.5 17 5l1 4.6L4.5 13.7Zm16-4.3 2.5-.5 1.3 6-2.5.6Z"/><path d="M7.5 12.5a4.7 4.7 0 1 1 0 9.4 4.7 4.7 0 0 1 0-9.4Zm0 2.7a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm5.3-1 5.7 5.3v2.3h-6.7c1.3-2 1.7-5 1-7.6Z"/>',
  gem: '<path d="M6.5 3h11L22 9 12 21.5 2 9Zm.7 2L5 8h4l1.5-3Zm5.5 0L11 8h2Zm.8 0L15 8h4l-2.2-3ZM5.2 10l4.6 6-1.5-6Zm5.2 0L12 16.5 13.6 10Zm5.3 0-1.5 6 4.6-6Z"/>',
} as const;
export type GlyphId = keyof typeof GLYPHS;

/** Sinnbild als SVG (färbt sich über `currentColor`) */
export const glyph = (id: GlyphId, cls = ''): string => `<svg class="${cx('nt-g', cls)}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${GLYPHS[id]}</svg>`;

// ---------------------------------------------------------------- Schrift, Knöpfe, Marken

export const kicker = (text: string): string => `<p class="nt-kicker">${esc(text)}</p>`;
export const rule = (): string => '<div class="nt-rule" role="presentation"></div>';
/** Zwischenüberschrift mit Goldlinie */
export const heading = (text: string, small = ''): string => `<h3 class="nt-h">${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</h3>`;

export interface BtnOpts { id?: string; tone?: 'dark' | 'gilt' | 'red' | 'ghost'; size?: 'sm'; wide?: boolean; sub?: string; icon?: GlyphId; disabled?: boolean; pressed?: boolean; focus?: boolean; tip?: string; cls?: string }
/** Messingplatten-Knopf: `a` = Aktion (data-a) */
export function btn(label: string, a: string, o: BtnOpts = {}): string {
  return `<button class="${cx('nt-btn', o.tone && o.tone !== 'dark' && o.tone, o.size, o.wide && 'wide', o.cls)}" data-a="${esc(a)}"${o.id !== undefined ? ` data-id="${esc(o.id)}"` : ''}${o.disabled ? ' disabled' : ''}`
    + `${o.pressed !== undefined ? ` aria-pressed="${o.pressed}"` : ''}${o.focus ? ' data-focus' : ''}${o.tip ? tip(o.tip) : ''}>${o.icon ? `<span class="nt-bi">${glyph(o.icon)}${esc(label)}</span>` : esc(label)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</button>`;
}
export const btnRow = (html: string, cls = ''): string => `<div class="${cx('nt-rowx', cls)}">${html}</div>`;

export interface TabDef { id: string; label: string; sub?: string; badge?: number | string }
/** Reiter-Leiste; `a` = gemeinsame Aktion, `data-id` = Reiter */
export function tabs(list: readonly TabDef[], cur: string, a: string): string {
  return `<div class="nt-tabs" role="tablist">${list.map((t) => `<button class="nt-tab${t.id === cur ? ' on' : ''}" role="tab" aria-selected="${t.id === cur}" data-a="${a}" data-id="${esc(t.id)}"><b>${esc(t.label)}${t.badge ? ` <i class="nt-badge">${esc(String(t.badge))}</i>` : ''}</b>${t.sub ? `<small>${esc(t.sub)}</small>` : ''}</button>`).join('')}</div>`;
}

export const chip = (text: string, o: { tone?: 'ok' | 'bad' | 'warn'; color?: string; dot?: boolean; tip?: string } = {}): string =>
  `<span class="${cx('nt-chip', o.tone && `t-${o.tone}`)}"${st({ '--cc': o.color })}${o.tip ? tip(o.tip) : ''}>${o.dot ? '<i></i>' : ''}${esc(text)}</span>`;

/** Geldstück/Vorrat: Sinnbild, Zahl, Beschriftung */
export const coin = (icon: GlyphId, value: number | string, label: string, o: { low?: boolean; tip?: string } = {}): string =>
  `<span class="nt-coin${o.low ? ' low' : ''}"${o.tip ? tip(o.tip, label) : ''}><i>${glyph(icon)}</i><b>${typeof value === 'number' ? fmtInt(value) : esc(value)}</b><small>${esc(label)}</small></span>`;
export const purse = (html: string): string => `<div class="nt-purse">${html}</div>`;

/** Wertzeilen mit Punktlinie (statt Tabelle): [Beschriftung, Wert-HTML] */
export const facts = (rows: readonly (readonly [string, string])[]): string => `<ul class="nt-facts">${rows.map(([k, v]) => `<li>${esc(k)}<b>${v}</b></li>`).join('')}</ul>`;

/** Balken in Messingfassung, `v` 0 … 1 */
export function bar(v: number, o: { tone?: 'ok' | 'mid' | 'low' | 'sea' | 'gilt' | 'myth' | 'auto'; color?: string; text?: string; sm?: boolean; label?: string; cls?: string } = {}): string {
  const k = k01(v), tone = o.tone === 'auto' ? (k < 0.3 ? 'low' : k < 0.65 ? 'mid' : 'ok') : o.tone;
  return `<span class="${cx('nt-bar', tone, o.sm && 'sm', o.cls)}"${st({ '--v': k.toFixed(3), '--c': o.color })} role="meter" aria-label="${esc(o.label ?? 'Balken')}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(k * 100)}"><i></i>${o.text ? `<b>${esc(o.text)}</b>` : ''}</span>`;
}
export const stars = (n: number, max = 5): string => { const k = Math.max(0, Math.min(max, Math.round(n))); return `<span class="nt-stars" aria-label="${k} von ${max} Sternen">${'★'.repeat(k)}<i>${'★'.repeat(max - k)}</i></span>`; };

// ---------------------------------------------------------------- Medaillon und Siegel

export interface MedalOpts {
  /** Bildadresse (z. B. `portraitUrl(…)` aus ui/portraitRenderer.ts) oder leer: dann Anfangsbuchstabe bzw. Sinnbild */
  img?: string; name?: string; icon?: GlyphId; rarity?: string; color?: string; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'xxl';
  role?: OfficerRole | null; level?: number; stars?: number; hurt?: boolean; empty?: boolean; key?: string; cls?: string; tip?: string;
}
/** Scherenschnitt, solange ein Porträt noch gezeichnet wird: Kopf mit Dreispitz im Gegenlicht */
export const SILHOUETTE = '<svg class="cut" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 30c9 0 14 7 14 16 0 8-3 15-7 19v6c6 3 21 6 27 14 2 3 3 9 3 15H13c0-6 1-12 3-15 6-8 21-11 27-14v-6c-4-4-7-11-7-19 0-9 5-16 14-16z"/><path d="M16 36c8-3 12-20 34-20s26 17 34 20c-10 5-21 2-34 2s-24 3-34-2z"/></svg>';
/** Porträt-Medaillon im Messingreif. `key` = Kennung des Porträts: ein später fertig gezeichnetes Bild setzt sich über `[data-portrait]` von selbst ein */
export function medal(o: MedalOpts): string {
  const inner = o.img ? `<img src="${esc(o.img)}" alt="" draggable="false">` : o.key ? SILHOUETTE : o.icon ? glyph(o.icon) : `<span class="init">${o.empty ? '+' : esc((o.name ?? '?').charAt(0))}</span>`;
  return `<span class="${cx('nt-medal', o.size && o.size !== 'md' && o.size, o.rarity && `r-${o.rarity}`, o.hurt && 'hurt', o.empty && 'empty', o.cls)}"${st({ '--rc': o.color })}${o.key ? ` data-portrait="${esc(o.key)}"` : ''}${o.tip ? tip(o.tip, o.name) : ''}>`
    + `<span class="mp">${inner}</span>${o.role && CREST_PATHS[o.role] ? `<span class="mc">${crestSvg(o.role, '')}</span>` : ''}${o.level ? `<span class="ml">${o.level}</span>` : ''}${o.stars ? stars(o.stars) : ''}</span>`;
}
/** Weiche Trennstellen in langen Zusammensetzungen („Arbeits·handschuhe“): schmale Karten trennen am Wortteil statt mitten im Wort. Maskiert den Text */
export const soft = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/[A-Za-zÄÖÜäöüß]{13,}/g, (w) =>
  w.replace(/(?<=[a-zäöüß]{3})(?=(?:handschuh|mantel|panzer|schurz|stiefel|wächter|schulter|epaulette|mütze|pranken|schuppen|schwinge|brille|uniform|arbeiter|könig|dreispitz|hose|helm|harnisch|beinplatte|platte|kapuze|läufer|umhang|klappe|lamelle|pistole|ritter|beinzeug|fürst|kapitän|gouverneur|geboren|schienen|kopftuch))/g, '&shy;'));
/** Länge des längsten Worts: Kacheln verkleinern ihre Schrift danach (`--wl` in codex.css), statt einen Namen mitten im Wort zu brechen */
export const longWord = (s: string): number => Math.max(6, ...soft(s).split(/&shy;|[\s-]+/).map((w) => w.length));
/** Wachssiegel: `mark` = Sinnbild oder Buchstabe, `wax` = Farbe */
export const seal = (mark: GlyphId | string, o: { wax?: string; size?: 'sm' | 'lg' | 'xl'; broken?: boolean; tip?: string } = {}): string =>
  `<span class="${cx('nt-seal', o.size, o.broken && 'broken')}"${st({ '--wax': o.wax })}${o.tip ? tip(o.tip) : ''}>${mark in GLYPHS ? glyph(mark as GlyphId) : `<b>${esc(mark)}</b>`}</span>`;

// ---------------------------------------------------------------- Flächen

export const panel = (html: string, o: { cls?: string; tone?: 'leather' | 'slate' | 'bare'; rose?: boolean } = {}): string => `<section class="${cx('nt-panel', o.tone && o.tone !== 'leather' && o.tone, o.rose && 'rose', o.cls)}">${html}</section>`;
/** Urkunde auf Pergament */
export const sheet = (html: string, cls = ''): string => `<article class="${cx('nt-sheet', cls)}">${html}</article>`;
/** Karte; mit `a` ein Knopf */
export function card(html: string, o: { a?: string; id?: string; on?: boolean; rarity?: string; color?: string; disabled?: boolean; cls?: string; tip?: string } = {}): string {
  const at = `class="${cx('nt-card', o.rarity && `r-${o.rarity}`, o.on && 'on', o.cls)}"${st({ '--rc': o.color })}${o.tip ? tip(o.tip) : ''}`;
  return o.a ? `<button ${at} data-a="${esc(o.a)}"${o.id !== undefined ? ` data-id="${esc(o.id)}"` : ''} aria-pressed="${!!o.on}"${o.disabled ? ' disabled' : ''}>${html}</button>` : `<div ${at}>${html}</div>`;
}
export const grid = (html: string, col = '15rem', cls = ''): string => `<div class="${cx('nt-grid', cls)}" style="--col:${col}">${html}</div>`;
/** Spalten nebeneinander, z. B. `cols('minmax(0,1fr) 22rem', links, rechts)` */
export const cols = (template: string, ...html: string[]): string => `<div class="nt-cols" style="--cols:${template}">${html.join('')}</div>`;
export const stack = (html: string, cls = ''): string => `<div class="${cx('nt-stack', cls)}">${html}</div>`;

/** Stimmungsbild (Szene aus dem Spiel) mit Text darüber; `src` aus `scene(…)` (./scenes.ts) */
export const hero = (src: string, html: string, cls = ''): string => `<div class="${cx('nt-hero', cls)}">${src ? `<img src="${esc(src)}" alt="" draggable="false" decoding="async">` : ''}${html}</div>`;

/** Gespräch: Porträt, Name, Beiname, Zeile */
export const dialogBox = (o: { medal: string; name: string; role: string; line: string; html?: string }): string =>
  `<div class="nt-dialog">${o.medal}<div class="who"><b>${esc(o.name)}</b><span>${esc(o.role)}</span></div><p class="line">${esc(o.line)}</p>${o.html ? `<div>${o.html}</div>` : ''}</div>`;

export interface WindowOpts {
  title: string; sub?: string; kicker?: string;
  /** links neben dem Titel: Medaillon oder Siegel */
  mark?: string;
  /** rechts im Kopf: Geldbörse */
  aside?: string;
  tabs?: string; body: string;
  /** Meldung links im Fuß */
  msg?: string;
  foot?: string;
  bodyCls?: string;
}
/**
 * Fenster-Aufbau: Kopf, Reiter, Inhalt (rollt für sich), Fuß bleiben immer im Bild. In `Menus.open(…, { win: true })` bekommt die Karte
 * `.nt-win`; außerhalb der Menüs `windowHtml` benutzen (setzt Rahmen und Werkstoff selbst).
 */
export function windowBody(o: WindowOpts): string {
  return `<header class="nt-win-head">${o.mark ?? ''}<div class="txt-col">${o.kicker ? kicker(o.kicker) : ''}<h2 class="nt-title">${esc(o.title)}</h2>${o.sub ? `<p class="nt-sub">${esc(o.sub)}</p>` : ''}</div>${o.aside ?? ''}</header>`
    + `${o.tabs ?? ''}<div class="${cx('nt-win-body', o.bodyCls)}">${o.body}</div>`
    + (o.foot || o.msg ? `<footer class="nt-win-foot">${o.msg ? `<p class="nt-msg" role="status">${esc(o.msg)}</p>` : '<span class="grow"></span>'}${o.foot ?? ''}</footer>` : '');
}
export const windowHtml = (o: WindowOpts, cls = ''): string => `<div class="${cx('nt-window nt-win', cls)}">${windowBody(o)}</div>`;

export { compassRose, crestSvg };
