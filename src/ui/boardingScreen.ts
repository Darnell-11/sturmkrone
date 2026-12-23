// Patch 5.0a-3, neu komponiert in 6.0 · Siegesbild „Schiff geentert!“: Kaperurkunde mit gebrochenem Feindwappen und Wachssiegel, Beute als
// Trophäen, Offiziere und Matrosen als Bildniskarten mit Lebensbalken, Heilen einzeln oder gesammelt mit genauen Preisen. Reine HTML-Bausteine;
// das Fenster öffnet `Menus.showBoarding`, jeder Knopf baut es mit den neuen Zahlen neu auf (das Spiel steht dabei).

import type { CrewCommand, HealQuote } from '../crew/crewCommand';
import type { BoardReport } from '../crew/boardPrize';
import {
  isVeteran, medicine, officerBadge, officerMaxHp, sailorBadge, sailorMaxHp,
} from '../crew/crewRules';
import { CREW_ECON, RARITY_INFO, ROLE_INFO } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import type { Officer, Sailor } from '../crew/crewTypes';
import { esc } from './dom';
import { fmtInt } from '../core/format';
import { btn, coin, glyph, heading, purse, seal, tip, windowBody, type GlyphId } from './nautical/parts';
import { goodsArt } from './nautical/goods';
import { officerMedal, sailorMedal } from './nautical/people';

export interface BoardingCtx {
  cmd: CrewCommand;
  report: BoardReport;
  gold: number;
  /** Spielzeit (s) */
  t: number;
  /** Anzahl der Posten des Schiffs */
  posts: number;
  msg: string;
}

const O_BADGE = { fit: 'Fit', verwundet: 'Verwundet', schwer: 'Schwer verwundet' } as const;
const S_BADGE = { fit: 'Fit', angeschlagen: 'Angeschlagen', gefallen: 'Gefallen' } as const;

function hpBar(hp: number, max: number, before: number | undefined): string {
  const k = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0, k0 = before !== undefined && max > 0 ? Math.max(k, Math.min(1, before / max)) : k;
  const lost = before !== undefined && before > hp ? Math.round(before - hp) : 0;
  const tone = k >= 0.999 ? 'full' : k > 0.5 ? 'mid' : k > 0 ? 'low' : 'out';
  return `<span class="bd-hp ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.round(hp)}" aria-label="Lebenspunkte">`
    + `<u style="width:${(k0 * 100).toFixed(1)}%"></u><i style="width:${(k * 100).toFixed(1)}%"></i></span><span class="bd-hpn">${Math.round(hp)}/${max}${lost ? ` <em>−${lost}</em>` : ''}</span>`;
}

/** Heil-Knopf mit Preis; gesperrt nennt der Tooltip den Grund */
function healBtn(a: string, uid: string, price: number, ok: boolean, why: string, hire: number, name: string): string {
  if (price <= 0) return `<span class="bd-ok" aria-hidden="true">${glyph('check')}</span>`;
  const text = `${fmtInt(price)} Gold und 1 Verband oder Rum. Anheuern kostet ${fmtInt(hire)} Gold.${why ? ` Es geht nicht: ${why}.` : ''}`;
  return `<button class="nt-btn sm red bd-heal" data-a="${a}" data-id="${uid}"${tip(text, `${name} heilen`)}${ok ? '' : ' disabled'}><span>Heilen · ${fmtInt(price)}</span></button>`;
}

/** Offizier: Bildnis, Name, Posten, Lebensbalken mit dem Verlust des Gefechts, Zustand */
function officerRow(c: BoardingCtx, o: Officer, post: number): string {
  const d = officerDef(o.def);
  if (!d) return '';
  const b = officerBadge(o, c.t), k = c.cmd.costs();
  const price = b === 'fit' ? 0 : k.healOfficer(o.uid);
  const why = medicine(c.cmd.roster!) <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  return `<li class="nt-card bd-card officer r-${d.rarity} b-${b}">${officerMedal(d, { size: 'lg', stars: o.stars, wounded: b === 'schwer', role: d.role })}
    <div class="bd-who"><b>${esc(d.name)}</b><small>${esc(ROLE_INFO[d.role].label)} · ${post >= 0 ? `Posten ${post + 1}` : 'Reserve'}</small>${hpBar(o.hp, officerMaxHp(o), c.report.before[o.uid])}</div>
    <div class="bd-end"><span class="bd-badge ${b}">${O_BADGE[b]}</span>${healBtn('healO', o.uid, price, !why, why, k.hire, d.name)}</div></li>`;
}

/** Matrose: Bildnis, Lebensbalken, Fit/Angeschlagen/Gefallen */
function sailorRow(c: BoardingCtx, s: Sailor): string {
  const b = sailorBadge(s), k = c.cmd.costs(), dead = b === 'gefallen', vet = isVeteran(s);
  const price = b === 'angeschlagen' ? k.healSailor(s.uid) : 0;
  const why = medicine(c.cmd.roster!) <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  return `<li class="nt-card bd-card sailor b-${b}${vet ? ' vet' : ''}">${sailorMedal(s, { size: 'md', hurt: dead })}
    <div class="bd-who"><b>${esc(s.name)}</b><small>${vet ? 'Veteran' : 'Matrose'}</small>${hpBar(dead ? 0 : s.hp, sailorMaxHp(s), c.report.before[s.uid])}</div>
    <div class="bd-end"><span class="bd-badge ${b}">${S_BADGE[b]}</span>${dead ? `<span class="bd-ok lost" aria-hidden="true">${glyph('anchor')}</span>` : healBtn('healS', s.uid, price, !why, why, k.hire, s.name)}</div></li>`;
}

/** Beute-Trophäe auf Samt: Bild der Ware (Zeichen nur, wenn es kein Bild gibt), hochzählende Zahl, Name; Seltenheit glüht */
function trophy(pic: string, icon: GlyphId, label: string, n: number, i: number, prefix = '', suffix = '', rarity = ''): string {
  const rar = rarity && rarity in RARITY_INFO ? ` r-${rarity}` : '';
  return `<li class="bd-trophy${rar}" style="--i:${i}"><span class="bd-ic" aria-hidden="true">${goodsArt(pic) || glyph(icon)}</span><b>${prefix}<span data-count="${n}">${fmtInt(n)}</span>${suffix}</b><small>${esc(label)}</small></li>`;
}

/** Gesprengtes Wappen des Gegners: zwei Schildhälften auf gekreuzten Klingen, dazwischen klafft der Riss */
const BROKEN_CREST = `<svg class="bd-crest" viewBox="0 0 96 104" aria-hidden="true"><g class="blades"><path d="M8 96 70 14l8-6-3 10L14 100Z"/><path d="M88 96 26 14l-8-6 3 10 61 82Z"/></g>
  <g class="l"><path class="f" d="M45 12 14 22v26c0 26 15 38 31 46l-6-22 8-16-8-17 7-15Z"/><path class="m" d="M22 34h15M22 46h12M24 58h13"/></g>
  <g class="r"><path class="f" d="M51 12l31 10v26c0 26-15 38-31 46l-6-22 8-16-8-17 7-15Z"/><path class="m" d="m60 34 14 14M74 34 60 48"/></g></svg>`;

function groupBtn(a: string, label: string, q: HealQuote, red = false): string {
  const text = q.n ? `${q.n} ${q.n === 1 ? 'Person' : 'Personen'}: ${fmtInt(q.gold)} Gold und ${q.med} Verband/Rum.${q.why ? ` Es geht nicht: ${q.why}.` : ''}` : q.why;
  return `<button class="nt-btn${red ? ' red' : ''} bd-group" data-a="${a}"${tip(text, label)}${q.ok ? '' : ' disabled'}>${esc(label)}<small>${q.n ? `${fmtInt(q.gold)} Gold · ${q.med} Verband/Rum` : 'alle bei vollen Kräften'}</small></button>`;
}

/** Inhalt des Fensters */
export function boardingHtml(c: BoardingCtx): string {
  const R = c.report, r = c.cmd.roster;
  if (!r) return windowBody({ title: 'Schiff geentert!', body: '<p>Die Prise gehört dir.</p>', foot: btn('Weiter', 'ok', { tone: 'gilt', focus: true }) });
  const at = (uid: string) => { const p = r.posts.indexOf(uid); return p < 0 ? 99 : p; };
  const offs = [...r.officers].sort((a, b) => at(a.uid) - at(b.uid));
  const sails = [...r.sailors].sort((a, b) => (a.state === 'gefallen' ? 1 : 0) - (b.state === 'gefallen' ? 1 : 0) || a.hp / sailorMaxHp(a) - b.hp / sailorMaxHp(b));
  const loot: string[] = [];
  const add = (pic: string, icon: GlyphId, label: string, n: number, pre = '', suf = '', rar = '') => { loot.push(trophy(pic, icon, label, n, loot.length, pre, suf, rar)); };
  if (R.gold) add('gold', 'gold', 'Gold', R.gold);
  if (R.planks) add('planken', 'plank', 'Planken in die Kiste', R.planks, '+');
  for (const a of R.ammo) add(a.id ?? 'schiesspulver', 'cannon', a.name, a.units, '', '×');
  if (R.bandages) add('verband', 'bandage', R.bandages === 1 ? 'Verband' : 'Verbände', R.bandages, '+');
  if (R.rum) add('rum', 'rum', 'Rum', R.rum, '+');
  if (R.letters) add('kaperbrief', 'letter', R.letters === 1 ? 'Kaperbrief' : 'Kaperbriefe', R.letters, '+', '', 'legendaer');
  for (const tr of R.trinkets) add(tr.slot ?? 'talisman', 'gem', tr.name, 1, '', '×', tr.rarity);
  for (const g of R.goods) add(g.id ?? '', 'chest', g.name, g.units, '', '×');
  const full = R.lostUnits > 0 || R.planksLost > 0, k = c.cmd.costs();
  const qO = c.cmd.healQuote('officers'), qS = c.cmd.healQuote('sailors'), qA = c.cmd.healQuote('all');
  const lo = Math.round(k.hire * CREW_ECON.healK[0]), hi = Math.round(k.hire * CREW_ECON.healK[1]);
  const toll = [R.fallen.length ? `${R.fallen.length} ${R.fallen.length === 1 ? 'Matrose blieb' : 'Matrosen blieben'} auf See` : '', R.downed.length ? `${R.downed.length} ${R.downed.length === 1 ? 'Offizier ist' : 'Offiziere sind'} schwer verwundet` : ''].filter(Boolean).join(', ');
  const alive = r.sailors.filter((s) => s.state !== 'gefallen').length;
  return windowBody({
    kicker: 'Die Flagge ist gestrichen', title: 'Schiff geentert!', msg: c.msg, bodyCls: 'bd-body',
    aside: purse(coin('gold', fmtInt(c.gold), 'Gold') + coin('bandage', medicine(r), 'Verband/Rum', { low: medicine(r) < 1 })),
    body: `<div class="bd-top"><article class="nt-sheet bd-deed">${BROKEN_CREST}<p class="nt-kicker">Kaperurkunde</p><h3 class="nt-title">${esc(R.ship || 'Die Prise')}</h3>
        <p>Schiff, Ladung und Kasse sind nach Kaperrecht dein.${toll ? ` Der Preis dafür: ${toll}.` : ' Niemand aus deiner Mannschaft ist gefallen.'}</p>${seal('anchor', { wax: '#a3162a', size: 'xl' })}</article>
      <section class="nt-panel bd-loot" aria-label="Beute">${heading('Beute')}<ul>${loot.length ? loot.join('') : '<li class="bd-empty">Der Frachtraum der Prise war leer.</li>'}</ul>
        ${full ? `<p class="bd-full">${glyph('chest')} Frachtraum voll: ${R.lostUnits > 0 ? `${R.lostUnits} Einheiten Ladung` : ''}${R.lostUnits > 0 && R.planksLost > 0 ? ' und ' : ''}${R.planksLost > 0 ? `${R.planksLost} Planken` : ''} blieben auf der Prise.</p>` : ''}</section></div>
      <div class="bd-crew"><section aria-label="Offiziere">${heading('Offiziere', `${r.officers.length} an Bord`)}<ul class="bd-list">${offs.map((o) => officerRow(c, o, at(o.uid) < c.posts ? at(o.uid) : -1)).join('') || '<li class="bd-empty">Keine Offiziere an Bord.</li>'}</ul></section>
      <section aria-label="Matrosen">${heading('Matrosen', `${alive} an Bord`)}<ul class="bd-list">${sails.map((s) => sailorRow(c, s)).join('') || '<li class="bd-empty">Keine Matrosen an Bord.</li>'}</ul></section></div>
      <p class="bd-rule">Heilen ist teurer als Anheuern: Ein neuer Matrose kostet <b>${fmtInt(k.hire)}</b> Gold Handgeld, heilen <b>${fmtInt(lo)} bis ${fmtInt(hi)}</b> Gold und einen Verband. Dafür bleiben Veteranen und Erfahrung an Bord.</p>`,
    foot: `${groupBtn('healOff', 'Alle Offiziere heilen', qO)}${groupBtn('healSail', 'Alle Matrosen heilen', qS)}${groupBtn('healAll', 'Komplette Crew heilen', qA, true)}${btn('Weiter', 'ok', { tone: 'gilt', focus: true })}`,
  });
}

/** Zahlen mit `data-count` hochzählen (0,7 s, einmal je Fenster; nur Text) */
export function startCountUp(root: HTMLElement, ms = 700) {
  const els = Array.from(root.querySelectorAll<HTMLElement>('[data-count]'));
  if (!els.length) return;
  const goal = els.map((e) => +(e.dataset.count ?? 0));
  const t0 = performance.now();
  const step = (t: number) => {
    if (!els[0].isConnected) return;
    const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
    els.forEach((el, i) => { el.textContent = fmtInt(Math.round(goal[i] * e)); });
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
