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

function healBtn(a: string, uid: string, price: number, ok: boolean, why: string, hire: number, name: string): string {
  if (price <= 0) return '<span class="bd-ok" aria-hidden="true">✓</span>';
  const tip = `${name} heilen: ${fmtInt(price)} Gold + 1 Verband oder Rum (Anheuern: ${fmtInt(hire)} Gold)${why ? ` – ${why}` : ''}`;
  return `<button class="secondary bd-heal" data-a="${a}" data-id="${uid}" title="${esc(tip)}" aria-label="${esc(tip)}"${ok ? '' : ' disabled'}>Heilen · ${fmtInt(price)}</button>`;
}

function officerRow(c: BoardingCtx, o: Officer, post: number): string {
  const d = officerDef(o.def);
  if (!d) return '';
  const ri = RARITY_INFO[d.rarity], b = officerBadge(o, c.t), k = c.cmd.costs();
  const price = b === 'fit' ? 0 : k.healOfficer(o.uid);
  const med = medicine(c.cmd.roster!);
  const why = med <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  return `<li class="bd-row r-${d.rarity}" style="--wax:${ri.wax};--glow:${ri.glow}">
    ${waxSeal(d.rarity, d.name[0], 'sm')}
    <div class="bd-who"><b style="color:${ri.wax}">${esc(d.name)}</b><small>${esc(ROLE_INFO[d.role].label)}${post >= 0 ? ` · Posten ${post + 1}` : ' · ohne Posten'} · ${ri.label}</small></div>
    <div class="bd-life">${hpBar(o.hp, officerMaxHp(o), c.report.before[o.uid])}</div>
    <span class="bd-badge ${b}">${O_BADGE[b]}</span>
    ${healBtn('healO', o.uid, price, !why, why, k.hire, d.name)}
  </li>`;
}

function sailorRow(c: BoardingCtx, s: Sailor): string {
  const b = sailorBadge(s), k = c.cmd.costs();
  const price = b === 'angeschlagen' ? k.healSailor(s.uid) : 0;
  const med = medicine(c.cmd.roster!);
  const why = med <= 0 ? 'kein Verband und kein Rum an Bord' : c.gold < price ? `${fmtInt(price - c.gold)} Gold fehlen` : '';
  const vet = isVeteran(s);
  return `<li class="bd-row sailor${b === 'gefallen' ? ' fallen' : ''}">
    <span class="bd-mark" aria-hidden="true">${b === 'gefallen' ? '✝' : vet ? '★' : '⚓'}</span>
    <div class="bd-who"><b>${esc(s.name)}</b><small>${vet ? 'Veteran' : 'Matrose'}</small></div>
    <div class="bd-life">${hpBar(b === 'gefallen' ? 0 : s.hp, sailorMaxHp(s), c.report.before[s.uid])}</div>
    <span class="bd-badge ${b}">${S_BADGE[b]}</span>
    ${b === 'gefallen' ? '<span class="bd-ok" aria-hidden="true">–</span>' : healBtn('healS', s.uid, price, !why, why, k.hire, s.name)}
  </li>`;
}

function lootChip(icon: string, label: string, value: string): string {
  return `<li><span class="bd-ic" aria-hidden="true">${icon}</span><b>${value}</b><small>${esc(label)}</small></li>`;
}

function groupBtn(a: string, label: string, q: HealQuote, primary = false): string {
  const tip = q.n ? `${label}: ${q.n} ${q.n === 1 ? 'Person' : 'Personen'} · ${fmtInt(q.gold)} Gold + ${q.med} Verband/Rum${q.why ? ` – ${q.why}` : ''}` : `${label}: ${q.why}`;
  return `<button class="${primary ? 'primary' : 'secondary'} bd-group" data-a="${a}" title="${esc(tip)}" aria-label="${esc(tip)}"${q.ok ? '' : ' disabled'}>`
    + `${esc(label)}<small>${q.n ? `${fmtInt(q.gold)} Gold · ${q.med} Verband/Rum` : 'alle bei vollen Kräften'}</small></button>`;
}

/** Inhalt des Fensters */
export function boardingHtml(c: BoardingCtx): string {
  const R = c.report, r = c.cmd.roster;
  if (!r) return '<h2>Schiff geentert!</h2><button class="primary" data-a="ok" data-focus>Weiter</button>';
  const offs = [...r.officers].sort((a, b) => {
    const pa = r.posts.indexOf(a.uid), pb = r.posts.indexOf(b.uid);
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
  });
  const sails = [...r.sailors].sort((a, b) => (a.state === 'gefallen' ? 1 : 0) - (b.state === 'gefallen' ? 1 : 0) || a.hp / sailorMaxHp(a) - b.hp / sailorMaxHp(b));
  const loot: string[] = [];
  if (R.gold) loot.push(lootChip('🪙', 'Gold', fmtInt(R.gold)));
  if (R.planks) loot.push(lootChip('🪵', 'Planken in die Kiste', `+${R.planks}`));
  for (const a of R.ammo) loot.push(lootChip('💥', a.name, `${a.units}×`));
  if (R.bandages) loot.push(lootChip('🩹', R.bandages === 1 ? 'Verband' : 'Verbände', `+${R.bandages}`));
  if (R.rum) loot.push(lootChip('🍶', 'Rum', `+${R.rum}`));
  if (R.letters) loot.push(lootChip('📜', R.letters === 1 ? 'Kaperbrief' : 'Kaperbriefe', `+${R.letters}`));
  for (const tr of R.trinkets) loot.push(`<li class="r-${tr.rarity}"><span class="bd-ic" aria-hidden="true">✦</span><b style="color:${RARITY_INFO[tr.rarity as keyof typeof RARITY_INFO]?.wax ?? 'inherit'}">${esc(tr.name)}</b><small>Offiziers-Schmuck</small></li>`);
  for (const g of R.goods) loot.push(lootChip('📦', g.name, `${g.units}×`));
  const full = R.lostUnits > 0 || R.planksLost > 0;
  const k = c.cmd.costs();
  const qO = c.cmd.healQuote('officers'), qS = c.cmd.healQuote('sailors'), qA = c.cmd.healQuote('all');
  const sLo = Math.round(k.hire * CREW_ECON.healK[0]), sHi = Math.round(k.hire * CREW_ECON.healK[1]);
  return `<div class="bd-sheet">
    <header class="bd-head">${waxSeal('legendaer', '⚓', 'lg')}
      <div><h2 class="fell">Schiff geentert!</h2><p class="soft">${esc(R.ship || 'Die Prise')} gehört dir.${R.fallen.length ? ` Gefallen: ${R.fallen.length}.` : ''}${R.downed.length ? ` Schwer verwundet: ${R.downed.length}.` : ''}</p></div>
      <div class="bd-purse"><span>Gold <b>${fmtInt(c.gold)}</b></span><span>Verband/Rum <b>${medicine(r)}</b></span></div>
    </header>
    ${c.msg ? `<p class="bd-msg" role="status">${esc(c.msg)}</p>` : ''}
    <section class="bd-loot" aria-label="Beute">
      <h3>Beute</h3>
      <ul>${loot.length ? loot.join('') : '<li class="soft">Der Frachtraum der Prise war leer.</li>'}</ul>
      ${full ? `<p class="bd-full">⚠ Frachtraum voll: ${R.lostUnits > 0 ? `${R.lostUnits} Einheiten Ladung` : ''}${R.lostUnits > 0 && R.planksLost > 0 ? ' und ' : ''}${R.planksLost > 0 ? `${R.planksLost} Planken` : ''} blieben auf der Prise.</p>` : ''}
    </section>
    <div class="bd-crew">
      <section aria-label="Offiziere"><h3>Offiziere <small>${r.officers.length}</small></h3>
        <ul class="bd-list">${offs.map((o) => officerRow(c, o, r.posts.indexOf(o.uid) < c.posts ? r.posts.indexOf(o.uid) : -1)).join('') || '<li class="soft">Keine Offiziere an Bord.</li>'}</ul></section>
      <section aria-label="Matrosen"><h3>Matrosen <small>${r.sailors.filter((s) => s.state !== 'gefallen').length}</small></h3>
        <ul class="bd-list">${sails.map((s) => sailorRow(c, s)).join('') || '<li class="soft">Keine Matrosen an Bord.</li>'}</ul></section>
    </div>
    <footer class="bd-foot">
      <p class="bd-rule">Heilen ist teurer als Anheuern: ein Matrose kostet <b>${fmtInt(k.hire)}</b> Gold Handgeld, heilen <b>${fmtInt(sLo)} – ${fmtInt(sHi)}</b> Gold plus Verband – dafür bleiben Veteranen und Erfahrung an Bord.</p>
      <div class="bd-actions">
        ${groupBtn('healOff', 'Alle Offiziere heilen', qO)}
        ${groupBtn('healSail', 'Alle Matrosen heilen', qS)}
        ${groupBtn('healAll', 'Alle heilen', qA)}
        <button class="primary bd-next" data-a="ok" data-focus>Weiter</button>
      </div>
    </footer>
  </div>`;
}
