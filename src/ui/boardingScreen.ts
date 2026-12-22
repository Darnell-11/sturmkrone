// Patch 5.0a-3 · Kaper-Übersicht „Schiff geentert!“: Beute der Prise, Zustand von Offizieren und Matrosen nach dem Enterkampf, Heilen
// einzeln oder gesammelt mit genauen Preisen. Reine HTML-Bausteine (Pergament, Messing, Wachssiegel wie die Crew-Fenster in `crew.css`);
// das Fenster öffnet `Menus.showBoarding`, jeder Knopf baut es mit den neuen Zahlen neu auf (das Spiel steht dabei).

import type { CrewCommand, HealQuote } from '../crew/crewCommand';
import type { BoardReport } from '../crew/boardPrize';
import {
  isVeteran, medicine, officerBadge, officerMaxHp, sailorBadge, sailorMaxHp,
} from '../crew/crewRules';
import { CREW_ECON, RARITY_INFO, ROLE_INFO } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import type { Officer, Sailor } from '../crew/crewTypes';
import { waxSeal } from './crewScreens';
import { medallionHtml } from './portraitMedallion';
import { esc } from './dom';
import { fmtInt } from '../core/format';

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
  const k = max > 0 ? Math.max(0, Math.min(1, hp / max)) : 0;
  const lost = before !== undefined && before > hp ? Math.round(before - hp) : 0;
  const tone = k >= 0.999 ? 'full' : k > 0.5 ? 'mid' : k > 0 ? 'low' : 'out';
  return `<span class="bd-hp ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.round(hp)}" aria-label="Lebenspunkte">`
    + `<i style="width:${(k * 100).toFixed(1)}%"></i></span><span class="bd-hpn">${Math.round(hp)}/${max}${lost ? ` <em>−${lost}</em>` : ''}</span>`;
}

/** Heil-Siegel (rundes Wachssiegel mit Kreuz und Preis) */
function healBtn(a: string, uid: string, price: number, ok: boolean, why: string, hire: number, name: string): string {
  if (price <= 0) return '<span class="bd-ok" aria-hidden="true">✓</span>';
  const tip = `${name} heilen: ${fmtInt(price)} Gold + 1 Verband oder Rum (Anheuern: ${fmtInt(hire)} Gold)${why ? ` – ${why}` : ''}`;
  return `<button class="bd-heal" data-a="${a}" data-id="${uid}" title="${esc(tip)}" aria-label="${esc(tip)}"${ok ? '' : ' disabled'}><i aria-hidden="true">✚</i><span>Heilen · ${fmtInt(price)}</span></button>`;
}

/** Offiziers-Karte: Medaillon, Name, Posten, Lebensbalken, Zustand, Heil-Siegel */
function officerRow(c: BoardingCtx, o: Officer, post: number): string {
  const d = officerDef(o.def);
  if (!d) return '';
  const ri = RARITY_INFO[d.rarity], b = officerBadge(o, c.t), k = c.cmd.costs();
  const price = b === 'fit' ? 0 : k.healOfficer(o.uid);
  const med = medicine(c.cmd.roster!);
  const why = med <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  return `<li class="bd-card officer r-${d.rarity} b-${b}" style="--rc:${ri.wax};--rg:${ri.glow}">
    ${medallionHtml(d, { size: 'md', stars: o.stars, wounded: b === 'schwer' })}
    <div class="bd-who"><b>${esc(d.name)}</b><small>${esc(ROLE_INFO[d.role].label)}${post >= 0 ? ` · Posten ${post + 1}` : ' · Reserve'}</small>
      <div class="bd-life">${hpBar(o.hp, officerMaxHp(o), c.report.before[o.uid])}</div></div>
    <span class="bd-badge ${b}">${O_BADGE[b]}</span>
    ${healBtn('healO', o.uid, price, !why, why, k.hire, d.name)}
  </li>`;
}

/** Matrosen-Karte: Veteranen-Kranz oder Anker, Lebensbalken, Fit/Angeschlagen/Gefallen, Heil-Siegel */
function sailorRow(c: BoardingCtx, s: Sailor): string {
  const b = sailorBadge(s), k = c.cmd.costs();
  const price = b === 'angeschlagen' ? k.healSailor(s.uid) : 0;
  const med = medicine(c.cmd.roster!);
  const why = med <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  const vet = isVeteran(s);
  return `<li class="bd-card sailor b-${b}${vet ? ' vet' : ''}">
    <span class="bd-mark" aria-hidden="true">${b === 'gefallen' ? '✝' : vet ? '❦' : '⚓'}</span>
    <div class="bd-who"><b>${esc(s.name)}</b><small>${vet ? 'Veteran' : 'Matrose'}</small>
      <div class="bd-life">${hpBar(b === 'gefallen' ? 0 : s.hp, sailorMaxHp(s), c.report.before[s.uid])}</div></div>
    <span class="bd-badge ${b}">${S_BADGE[b]}</span>
    ${b === 'gefallen' ? '<span class="bd-ok" aria-hidden="true">–</span>' : healBtn('healS', s.uid, price, !why, why, k.hire, s.name)}
  </li>`;
}

/** Beute-Trophäe: Zeichen, hochzählende Zahl, Name; Seltenheit glänzt */
function lootChip(icon: string, label: string, n: number, prefix = '', suffix = '', rarity = ''): string {
  const ri = rarity && rarity in RARITY_INFO ? RARITY_INFO[rarity as keyof typeof RARITY_INFO] : null;
  return `<li class="bd-trophy${ri ? ` r-${rarity}` : ''}"${ri ? ` style="--rc:${ri.wax};--rg:${ri.glow}"` : ''}><span class="bd-ic" aria-hidden="true">${icon}</span>`
    + `<b>${prefix}<span data-count="${n}">${fmtInt(n)}</span>${suffix}</b><small>${esc(label)}</small></li>`;
}

/** Gesprengtes Wappen des Gegners (zwei Hälften mit Riss) */
const BROKEN_CREST = `<svg class="bd-crest" viewBox="0 0 64 72" aria-hidden="true">
  <g class="l"><path d="M31 4 L6 12 L6 34 Q6 56 31 68 L27 50 L33 38 L26 26 L32 14Z"/></g>
  <g class="r"><path d="M33 4 L58 12 L58 34 Q58 56 33 68 L29 50 L35 38 L28 26 L34 14Z"/></g>
  <path class="mark" d="M20 24 L44 48 M44 24 L20 48"/></svg>`;

function groupBtn(a: string, label: string, q: HealQuote, primary = false): string {
  const tip = q.n ? `${label}: ${q.n} ${q.n === 1 ? 'Person' : 'Personen'} · ${fmtInt(q.gold)} Gold + ${q.med} Verband/Rum${q.why ? ` – ${q.why}` : ''}` : `${label}: ${q.why}`;
  return `<button class="nx-btn ${primary ? 'primary' : ''} bd-group" data-a="${a}" title="${esc(tip)}" aria-label="${esc(tip)}"${q.ok ? '' : ' disabled'}>`
    + `${esc(label)}<small>${q.n ? `${fmtInt(q.gold)} Gold · ${q.med} Verband/Rum` : 'alle bei vollen Kräften'}</small></button>`;
}

/** Inhalt des Fensters: Kaperbrief mit gesprengtem Wappen und Siegel, Beute-Trophäen, Offiziers- und Matrosen-Karten, Messing-Befehlsleiste */
export function boardingHtml(c: BoardingCtx): string {
  const R = c.report, r = c.cmd.roster;
  if (!r) return '<h2>Schiff geentert!</h2><button class="nx-btn primary" data-a="ok" data-focus>Weiter</button>';
  const offs = [...r.officers].sort((a, b) => {
    const pa = r.posts.indexOf(a.uid), pb = r.posts.indexOf(b.uid);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
  });
  const sails = [...r.sailors].sort((a, b) => (a.state === 'gefallen' ? 1 : 0) - (b.state === 'gefallen' ? 1 : 0) || a.hp / sailorMaxHp(a) - b.hp / sailorMaxHp(b));
  const loot: string[] = [];
  if (R.gold) loot.push(lootChip('◉', 'Gold', R.gold));
  if (R.planks) loot.push(lootChip('▤', 'Planken in die Kiste', R.planks, '+'));
  for (const a of R.ammo) loot.push(lootChip('✹', a.name, a.units, '', '×'));
  if (R.bandages) loot.push(lootChip('✚', R.bandages === 1 ? 'Verband' : 'Verbände', R.bandages, '+'));
  if (R.rum) loot.push(lootChip('⚱', 'Rum', R.rum, '+'));
  if (R.letters) loot.push(lootChip('✉', R.letters === 1 ? 'Kaperbrief' : 'Kaperbriefe', R.letters, '+', '', 'legendaer'));
  for (const tr of R.trinkets) loot.push(lootChip('✦', tr.name, 1, '', '×', tr.rarity));
  for (const g of R.goods) loot.push(lootChip('▣', g.name, g.units, '', '×'));
  const full = R.lostUnits > 0 || R.planksLost > 0;
  const k = c.cmd.costs();
  const qO = c.cmd.healQuote('officers'), qS = c.cmd.healQuote('sailors'), qA = c.cmd.healQuote('all');
  const sLo = Math.round(k.hire * CREW_ECON.healK[0]), sHi = Math.round(k.hire * CREW_ECON.healK[1]);
  return `<div class="bd-sheet">
    <header class="bd-letter">${BROKEN_CREST}
      <div class="bd-ltxt"><small>Kaperbrief · Prise genommen</small><h2 class="fell">Schiff geentert!</h2>
        <p><b>${esc(R.ship || 'Die Prise')}</b> gehört dir.${R.fallen.length ? ` Gefallen: ${R.fallen.length}.` : ''}${R.downed.length ? ` Schwer verwundet: ${R.downed.length}.` : ''}</p></div>
      ${waxSeal('mythisch', '⚓', 'lg')}
    </header>
    ${c.msg ? `<p class="bd-msg" role="status">${esc(c.msg)}</p>` : ''}
    <section class="bd-loot" aria-label="Beute">
      <h3 class="nx-h">Beute</h3>
      <ul>${loot.length ? loot.join('') : '<li class="bd-empty">Der Frachtraum der Prise war leer.</li>'}</ul>
      ${full ? `<p class="bd-full">⚠ Frachtraum voll: ${R.lostUnits > 0 ? `${R.lostUnits} Einheiten Ladung` : ''}${R.lostUnits > 0 && R.planksLost > 0 ? ' und ' : ''}${R.planksLost > 0 ? `${R.planksLost} Planken` : ''} blieben auf der Prise.</p>` : ''}
    </section>
    <div class="bd-crew">
      <section aria-label="Offiziere"><h3 class="nx-h">Offiziere <small>${r.officers.length}</small></h3>
        <ul class="bd-list">${offs.map((o) => officerRow(c, o, r.posts.indexOf(o.uid) < c.posts ? r.posts.indexOf(o.uid) : -1)).join('') || '<li class="bd-empty">Keine Offiziere an Bord.</li>'}</ul></section>
      <section aria-label="Matrosen"><h3 class="nx-h">Matrosen <small>${r.sailors.filter((s) => s.state !== 'gefallen').length}</small></h3>
        <ul class="bd-list">${sails.map((s) => sailorRow(c, s)).join('') || '<li class="bd-empty">Keine Matrosen an Bord.</li>'}</ul></section>
    </div>
    <footer class="bd-foot">
      <p class="bd-rule">Heilen ist teurer als Anheuern: ein Matrose kostet <b>${fmtInt(k.hire)}</b> Gold Handgeld, heilen <b>${fmtInt(sLo)} – ${fmtInt(sHi)}</b> Gold plus Verband – dafür bleiben Veteranen und Erfahrung an Bord.</p>
      <div class="bd-actions">
        <div class="bd-purse"><span class="nx-plaque"><small>Gold</small><b>${fmtInt(c.gold)}</b></span><span class="nx-plaque"><small>Verband/Rum</small><b>${medicine(r)}</b></span></div>
        ${groupBtn('healOff', 'Alle Offiziere heilen', qO)}
        ${groupBtn('healSail', 'Alle Matrosen heilen', qS)}
        ${groupBtn('healAll', 'Komplette Crew heilen', qA)}
        <button class="nx-btn primary bd-next" data-a="ok" data-focus>Weiter</button>
      </div>
    </footer>
  </div>`;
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
