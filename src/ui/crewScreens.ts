// Etappe 5.0a · Taverne „Ankerglück“ (Rekrutierungstisch, Matrosen-Tafel, Kaper-Münzen-Laden) und Kartentisch der Kajüte (Offiziers-Stab,
// Mannschaft & Moral, Flotte & Raids). Reine HTML-Bausteine; die Fenster öffnet `Menus` (Rückrufe, Fokus, Esc). Stil: Pergament, Mahagoni,
// Messing, Wachssiegel, Kerzenlicht (`ui/css/crew.css`) – kein Casino-Neon. Die Enthüllung der Siegel läuft als CSS + Zeitgeber, ohne WebGL.

import type { CrewCommand } from '../crew/crewCommand';
import type { PullResult } from '../crew/crewRules';
import {
  isVeteran, isWounded, moraleIndex, officerMaxHp, sailorMaxHp, moraleLevel, officerBonus, officerSkills, openSlots, postedOfficers, postsOf, sailorSlotsOf, sailorStateLabel,
  serving, mythicChance,
} from '../crew/crewRules';
import {
  COIN_SHOP, CREW_RARITIES, GACHA, MORALE_LEVELS, OFFICER_SKILLS, RAIL_ARCHETYPES, RARITY_INFO, ROLE_INFO, ROLE_PERK, TRINKET_SLOTS, TRINKET_SLOT_INFO,
  TRINKET_STAT_INFO, rarityRank, CREW_ECON,
} from '../crew/crewData';
import { OFFICER_DEFS, officerDef } from '../crew/crewOfficers';
import type { CrewRarity, CrewRoster, Officer, Trinket } from '../crew/crewTypes';
import { sealCrack } from '../crew/crewSound';
import { esc } from './dom';
import { fmtInt } from '../core/format';

export type CrewTab = 'stab' | 'mannschaft' | 'flotte';

export interface CrewScreenCtx {
  cmd: CrewCommand;
  gold: number;
  tier: number;
  /** Spielzeit (s) */
  t: number;
  /** im Hafen: Anheuern und Tavernen-Zugang */
  harbor: boolean;
  shipName: string;
}

const pct = (v: number, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')} %`;
const minutes = (s: number) => `${Math.max(1, Math.ceil(s / 60))} min`;

/** Wachssiegel mit Monogramm (Seltenheitsfarbe) */
export function waxSeal(rar: CrewRarity, letter: string, size = ''): string {
  const r = RARITY_INFO[rar];
  return `<span class="wax${size ? ` ${size}` : ''} r-${rar}" style="--wax:${r.wax};--glow:${r.glow}" aria-hidden="true"><b>${esc(letter)}</b></span>`;
}

const stars = (n: number) => `<span class="cw-stars" aria-label="${n} Sterne">${'★'.repeat(n)}<i>${'★'.repeat(Math.max(0, 5 - n))}</i></span>`;

/** Kopfzeile mit Vorräten (Gold, Kaperbriefe, Münzen, Verbände, Rum) */
function purse(c: CrewScreenCtx, r: CrewRoster, msg: string): string {
  return `<div class="cw-purse">
    <span title="Gold"><b>${fmtInt(c.gold)}</b> Gold</span>
    <span title="Goldene Kaperbriefe"><b>${r.letters}</b> Kaperbriefe</span>
    <span title="Kaper-Münzen (aus Duplikaten)"><b>${r.coins}</b> Kaper-Münzen</span>
    <span><b>${r.bandages}</b> Verbände</span>
    <span><b>${r.rum}</b> Rum</span>
  </div>${msg ? `<p class="cw-note">${esc(msg)}</p>` : ''}`;
}

// ------------------------------------------------------------------ Taverne

/** Taverne Ankerglück: zwei Rufe, sichtbare Pity, Matrosen-Tafel, Münz-Laden; `reveal` = Ergebnis des letzten Zugs (Siegel-Enthüllung) */
export function tavernHtml(c: CrewScreenCtx, msg: string, reveal: PullResult[] | null, wish: string): string {
  const r = c.cmd.roster!, k = c.cmd.costs();
  const odds = (o: Record<CrewRarity, number>) => CREW_RARITIES.filter((x) => o[x] > 0).map((x) => `<span class="r-${x}">${RARITY_INFO[x].label} ${pct(o[x], o[x] < 0.02 ? 1 : 0)}</span>`).join('');
  const p = r.pity;
  const legLeft = GACHA.pity.legendAt - p.legend, mythLeft = GACHA.pity.mythicAt - p.gold;
  const soft = p.gold + 1 >= GACHA.pity.softFrom;
  const goldPay = (n: number) => {
    const letters = Math.min(r.letters, n), gold = (n - letters) * GACHA.gold.gold;
    return letters >= n ? `${n} Kaperbrief${n > 1 ? 'e' : ''}` : `${letters ? `${letters} Briefe + ` : ''}${fmtInt(gold)} Gold`;
  };
  const legendaries = OFFICER_DEFS.filter((d) => d.rarity === 'legendaer');
  const banners = `<div class="cw-banners">
    <section class="cw-banner silver">
      <header>${waxSeal('selten', 'S')}<div><h3>Silber-Ruf</h3><small>Ein Ruf durch die Schankstube – bezahlt mit Gold</small></div></header>
      <div class="cw-odds">${odds(GACHA.silver.odds)}</div>
      <div class="cw-row">
        <button class="secondary" data-a="pull" data-id="silber:1">1× rufen <small>${fmtInt(k.silver1)} Gold</small></button>
        <button class="secondary" data-a="pull" data-id="silber:10">10× rufen <small>${fmtInt(k.silver10)} Gold · min. Episch</small></button>
      </div>
    </section>
    <section class="cw-banner gold">
      <header>${waxSeal('legendaer', 'K')}<div><h3>Goldener Kaperbrief</h3><small>Versiegelte Briefe an die besten Seeleute der Welt</small></div></header>
      <div class="cw-odds">${odds(GACHA.gold.odds)}</div>
      <div class="cw-pity">
        <div><span>Legendär spätestens in</span><b>${legLeft}</b><i style="--k:${(p.legend / GACHA.pity.legendAt).toFixed(3)}"></i></div>
        <div class="${soft ? 'soft' : ''}"><span>Mythisch sicher in</span><b>${mythLeft}</b><i style="--k:${(p.gold / GACHA.pity.mythicAt).toFixed(3)}"></i></div>
        <small>${soft ? `Glückssträhne: nächster Brief ${pct(mythicChance(p.gold + 1), 1)} Mythisch` : `Ab Zug ${GACHA.pity.softFrom} steigt die Mythisch-Chance je Brief.`} · Briefe gesamt ${p.total}</small>
      </div>
      <div class="cw-row">
        <button class="primary" data-a="pull" data-id="gold:1">1 Brief öffnen <small>${goldPay(1)}</small></button>
        <button class="primary" data-a="pull" data-id="gold:10">10 Briefe öffnen <small>${goldPay(10)} · min. Episch</small></button>
      </div>
    </section>
  </div>`;
  const shop = `<section class="cw-shop">
    <h3>Kaper-Münzen-Laden <small>Überzählige Duplikate (ab ★5) werden zu Münzen</small></h3>
    <div class="cw-shop-grid">
      ${(['chest', 'bandages', 'rum'] as const).map((id) => `<button class="secondary" data-a="shop" data-id="${id}" ${r.coins >= COIN_SHOP[id].coins ? '' : 'disabled'}>${esc(COIN_SHOP[id].label)}<small>${COIN_SHOP[id].coins} Münzen · ${esc(COIN_SHOP[id].desc)}</small></button>`).join('')}
      <div class="cw-wish">
        <select data-input="wish" aria-label="Wunsch-Legendär wählen">${legendaries.map((d) => `<option value="${d.id}" ${d.id === wish ? 'selected' : ''}>${esc(d.name)} · ${esc(ROLE_INFO[d.role].label)}</option>`).join('')}</select>
        <button class="secondary" data-a="shop" data-id="wish" ${r.coins >= COIN_SHOP.wish.coins ? '' : 'disabled'}>${esc(COIN_SHOP.wish.label)}<small>${COIN_SHOP.wish.coins} Münzen</small></button>
      </div>
    </div>
  </section>`;
  return `<div class="cw-head"><h2 class="fell">Taverne Ankerglück</h2><span class="cw-sub">Rekrutierungstisch · Kerzenlicht und Pfeifenrauch</span></div>
    ${purse(c, r, msg)}
    ${banners}
    ${sailorBoard(c, r, true)}
    ${shop}
    <div class="cw-foot">
      <button class="secondary" data-a="table">Zum Kartentisch</button>
      <button class="primary" data-a="back" data-focus>Zurück</button>
    </div>
    ${reveal ? revealHtml(reveal) : ''}`;
}

/** Matrosen-Tafel: anheuern, heilen, alle Verträge verlängern, Rum-Runde, Liste */
function sailorBoard(c: CrewScreenCtx, r: CrewRoster, hiring: boolean): string {
  const k = c.cmd.costs(), slots = sailorSlotsOf(c.tier), open = openSlots(r, c.tier);
  const list = serving(r);
  const fallen = r.sailors.filter((s) => s.state === 'gefallen');
  // 5.0a-3: feste Lebenspunkte (100, Veteran 130), Heilen und Verlängern einzeln mit Preis; beides kostet mehr als ein neuer Matrose
  const med = r.bandages + r.rum;
  const rows = list.map((s) => {
    const max = sailorMaxHp(s), hurt = s.state !== 'gefallen' && s.hp < max, price = hurt ? k.healSailor(s.uid) : 0;
    const heal = hurt ? `<button class="mini" data-a="healS" data-id="${s.uid}" ${med > 0 && c.gold >= price ? '' : 'disabled'} title="Heilen: ${fmtInt(price)} Gold + 1 Verband oder Rum (Anheuern: ${fmtInt(k.hire)} Gold)">Heilen <small>${fmtInt(price)}</small></button>` : '';
    const renew = `<button class="mini" data-a="renewS" data-id="${s.uid}" ${c.gold >= k.renewOne ? '' : 'disabled'} title="Vertrag +${CREW_ECON.contractDays} Tage für ${fmtInt(k.renewOne)} Gold (Anheuern: ${fmtInt(k.hire)} Gold)${isVeteran(s) ? '' : ' – wird Veteran: +10 %, 130 HP'}">Verlängern <small>${fmtInt(k.renewOne)}</small></button>`;
    return `<tr class="${s.state}${hurt ? ' hurt' : ''}"><td>${esc(s.name)}${isVeteran(s) ? ' <em class="vet" title="Veteran: +10 % Nachlade- und Flicktempo, 130 HP">Veteran</em>' : ''}</td>
    <td><span class="cw-hp" style="--k:${(Math.max(0, s.hp) / max).toFixed(3)}" aria-hidden="true"><i></i></span> ${esc(sailorStateLabel(s, c.t))}</td><td class="${s.contract <= 1 ? 'warn' : ''}">${s.contract} ${s.contract === 1 ? 'Tag' : 'Tage'}</td><td class="cw-acts">${heal}${renew}</td></tr>`;
  }).join('');
  const empty = Math.max(0, slots - list.filter((s) => s.state !== 'gefallen').length);
  return `<section class="cw-board">
    <h3>Matrosen-Tafel <small>${list.length}/${slots} Plätze · ${c.shipName}</small></h3>
    <div class="cw-row wrap">
      ${hiring ? `<button class="secondary" data-a="hire" ${open > 0 ? '' : 'disabled'}>Anheuern <small>${fmtInt(k.hire)} Gold</small></button>
      <button class="secondary" data-a="hireAll" ${open > 0 ? '' : 'disabled'}>Alle ${open} Plätze besetzen</button>` : ''}
      <button class="secondary" data-a="heal" ${k.heal > 0 ? '' : 'disabled'} title="Jeder Angeschlagene: ${fmtInt(Math.round(k.hire * CREW_ECON.healK[0]))} – ${fmtInt(Math.round(k.hire * CREW_ECON.healK[1]))} Gold + 1 Verband oder Rum">Angeschlagene heilen <small>${fmtInt(k.heal)} Gold</small></button>
      <button class="secondary" data-a="renew" ${k.renew > 0 ? '' : 'disabled'}>Alle Verträge verlängern <small>${fmtInt(k.renew)} Gold · +${CREW_ECON.contractDays} Tage</small></button>
      ${hiring ? `<button class="secondary" data-a="medKit" title="${CREW_ECON.medKit.n} Verbände für die Schiffsapotheke">Medizinkiste <small>${fmtInt(k.medKit)} Gold · +${CREW_ECON.medKit.n} Verbände</small></button>` : ''}
      <button class="secondary" data-a="rum">Rum-Runde <small>${fmtInt(k.rum)} Gold · +${CREW_ECON.rumMorale} Moral</small></button>
    </div>
    <p class="cw-mute">Matrose 100 HP · Veteran 130 HP · Anheuern ${fmtInt(k.hire)} Gold · Heilen ${fmtInt(Math.round(k.hire * CREW_ECON.healK[0]))} – ${fmtInt(Math.round(k.hire * CREW_ECON.healK[1]))} Gold + Verband · Verlängern ${fmtInt(k.renewOne)} Gold · Verbände und Rum an Bord: <b>${med}</b></p>
    <table class="cw-sailors"><thead><tr><th>Name</th><th>Zustand</th><th>Vertrag</th><th></th></tr></thead><tbody>${rows}
      ${empty ? `<tr class="leer"><td colspan="4">${empty} Posten leer${hiring ? '' : ' – anheuern in jeder Hafentaverne'}</td></tr>` : ''}</tbody></table>
    ${fallen.length ? `<p class="cw-mute">Gefallen: ${fallen.map((s) => esc(s.name)).join(', ')} – ihre Posten bleiben leer, bis du neu anheuerst.</p>` : ''}
  </section>`;
}

/** Ergebnis eines Zugs als Siegel-Reihe (die Enthüllung startet `startSealReveal`) */
function revealHtml(res: PullResult[]): string {
  const items = res.map((p) => {
    const d = officerDef(p.def)!;
    const rank = rarityRank(p.rarity);
    return `<div class="sr-item r-${p.rarity}" data-rank="${rank}" style="--wax:${RARITY_INFO[p.rarity].wax};--glow:${RARITY_INFO[p.rarity].glow}">
      <span class="sr-seal" style="--c0:${RARITY_INFO.gewoehnlich.wax}"><b>${esc(d.name[0])}</b></span>
      <div class="sr-face">
        <b>${esc(d.name)}</b>
        <span>${RARITY_INFO[p.rarity].label} · ${esc(ROLE_INFO[d.role].label)}</span>
        <small>${p.coins > 0 ? `★5 erreicht → +${p.coins} Kaper-Münzen` : p.dup ? `Duplikat → ${'★'.repeat(p.stars)}` : 'Neu an Bord'}</small>
      </div>
    </div>`;
  }).join('');
  return `<div class="seal-reveal" role="dialog" aria-label="Enthüllung der Kaperbriefe"><div class="sr-grid n${res.length}">${items}</div>
    <div class="sr-bar"><button class="secondary" data-a="skip">Überspringen</button><button class="primary" data-a="revealDone" hidden>Weiter</button></div></div>`;
}

/** Farben, die ein Siegel bis zu seiner Seltenheit durchläuft: Bronze → Saphir → Amethyst → Gold → brennendes Karmesin */
const LADDER = CREW_RARITIES.map((x) => RARITY_INFO[x].wax);

/**
 * Siegel nacheinander enthüllen: jedes Siegel steigt durch die Farben bis zu seiner Seltenheit, ein Mythischer brennt kurz in Karmesin, dann bricht es
 * (prozeduraler Bruch-Klang). „Überspringen“ öffnet alle sofort. Endet von selbst, sobald das Fenster neu gezeichnet wurde.
 */
export function startSealReveal(root: HTMLElement) {
  const box = root.querySelector<HTMLElement>('.seal-reveal');
  if (!box) return;
  const items = Array.from(box.querySelectorAll<HTMLElement>('.sr-item'));
  const done = box.querySelector<HTMLButtonElement>('[data-a="revealDone"]');
  const skipBtn = box.querySelector<HTMLButtonElement>('[data-a="skip"]');
  let i = 0, step = 0, timer = 0;
  const finish = () => {
    window.clearTimeout(timer);
    for (const it of items) { it.classList.add('open'); it.classList.remove('burn'); (it.querySelector('.sr-seal') as HTMLElement).style.setProperty('--now', it.style.getPropertyValue('--wax')); }
    if (skipBtn) skipBtn.hidden = true;
    if (done) { done.hidden = false; done.focus({ preventScroll: true }); }
  };
  (box as HTMLElement & { skip?: () => void }).skip = finish;
  const tick = () => {
    if (!box.isConnected) return;
    const it = items[i];
    if (!it) { finish(); return; }
    const rank = +(it.dataset.rank ?? 0);
    const seal = it.querySelector<HTMLElement>('.sr-seal')!;
    it.classList.add('live');
    if (step <= rank) {
      seal.style.setProperty('--now', LADDER[step]);
      step++;
      timer = window.setTimeout(tick, step === 1 ? 140 : 150);
      return;
    }
    if (rank === 4 && !it.classList.contains('burn')) { it.classList.add('burn'); timer = window.setTimeout(tick, 820); return; }
    it.classList.remove('burn');
    it.classList.add('open');
    sealCrack(rank, 0.24 + rank * 0.03);
    i++; step = 0;
    timer = window.setTimeout(tick, rank >= 3 ? 620 : 230);
  };
  timer = window.setTimeout(tick, 260);
}

/** „Überspringen“ (Knopf in der Enthüllung) */
export function skipSealReveal(root: HTMLElement) {
  (root.querySelector('.seal-reveal') as (HTMLElement & { skip?: () => void }) | null)?.skip?.();
}

// ------------------------------------------------------------------ Kartentisch

const TABS: { id: CrewTab; label: string }[] = [
  { id: 'stab', label: 'Offiziers-Stab' },
  { id: 'mannschaft', label: 'Mannschaft & Moral' },
  { id: 'flotte', label: 'Flotte & Raids' },
];

/** Kartentisch der Kajüte: drei Reiter */
export function crewTableHtml(c: CrewScreenCtx, tab: CrewTab, msg: string): string {
  const r = c.cmd.roster!;
  const tabs = `<nav class="cw-tabs" role="tablist">${TABS.map((x) => `<button role="tab" class="${x.id === tab ? 'on' : ''}" aria-selected="${x.id === tab}" data-a="tab" data-id="${x.id}" ${x.id === tab ? 'data-focus' : ''}>${x.label}</button>`).join('')}</nav>`;
  const body = tab === 'stab' ? staffHtml(c, r) : tab === 'mannschaft' ? moraleHtml(c, r) : fleetHtml();
  return `<div class="cw-head"><h2 class="fell">Kartentisch</h2><span class="cw-sub">${esc(c.shipName)} · Seekarten, Messingzirkel, Kerzenlicht</span></div>
    ${purse(c, r, msg)}
    ${tabs}
    <div class="cw-body">${body}</div>
    <div class="cw-foot">
      ${c.harbor ? '<button class="secondary" data-a="tavern">Zur Taverne</button>' : ''}
      <button class="primary" data-a="back">Zurück</button>
    </div>`;
}

/** Offiziers-Stab: Posten der Klasse, dann alle Offiziere mit Werten, Fähigkeiten, Schmuck, Verwundung */
function staffHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const n = postsOf(c.tier);
  const posted = postedOfficers(r, c.tier);
  const postsRow = Array.from({ length: n }, (_, i) => {
    const cur = r.posts[i] ?? '';
    const opts = [`<option value="">– frei –</option>`, ...r.officers
      .slice().sort((a, b) => rarityRank(officerDef(b.def)!.rarity) - rarityRank(officerDef(a.def)!.rarity))
      .map((o) => { const d = officerDef(o.def)!; return `<option value="${o.uid}" ${o.uid === cur ? 'selected' : ''}>${esc(d.name)} · ${esc(ROLE_INFO[d.role].short)} · St. ${o.level}${isWounded(o, c.t) ? ' (verwundet)' : ''}</option>`; })];
    const o = posted.find((p) => p.post === i);
    return `<label class="cw-post">${o ? waxSeal(o.d.rarity, o.d.name[0], 'sm') : '<span class="wax sm leer" aria-hidden="true"><b>?</b></span>'}
      <span>Posten ${i + 1}</span><select data-input="post" data-id="${i}" aria-label="Offizier für Posten ${i + 1}">${opts.join('')}</select></label>`;
  }).join('');
  const sorted = r.officers.slice().sort((a, b) => {
    const pa = r.posts.indexOf(a.uid), pb = r.posts.indexOf(b.uid);
    if ((pa >= 0 && pa < n) !== (pb >= 0 && pb < n)) return pa >= 0 && pa < n ? -1 : 1;
    return rarityRank(officerDef(b.def)!.rarity) - rarityRank(officerDef(a.def)!.rarity) || b.level - a.level;
  });
  return `<p class="cw-mute">Ein ${esc(c.shipName)} hat <b>${n}</b> Offiziers-Posten. Offiziere sind unsterblich: im Gefecht werden sie höchstens schwer verwundet – ihr Bonus ruht dann ${minutes(CREW_ECON.officerWound[0])} bis ${minutes(CREW_ECON.officerWound[1])}.</p>
    <div class="cw-posts">${postsRow}</div>
    <div class="cw-officers">${sorted.map((o) => officerCard(c, r, o, n)).join('')}</div>
    ${r.trinkets.length ? '' : '<p class="cw-mute">Noch kein Schmuck: Feindschiffe und Bosse lassen Amulette, Siegelringe und Talismane fallen; Truhen gibt es im Kaper-Münzen-Laden.</p>'}`;
}

function officerCard(c: CrewScreenCtx, r: CrewRoster, o: Officer, posts: number): string {
  const d = officerDef(o.def)!;
  const ri = RARITY_INFO[d.rarity];
  const p = r.posts.indexOf(o.uid);
  const onPost = p >= 0 && p < posts;
  const wounded = isWounded(o, c.t);
  const bonus = officerBonus(r, o);
  const skills = officerSkills(d).map((id) => OFFICER_SKILLS[id]).filter(Boolean);
  const k = c.cmd.costs();
  const tr = (u: string | null) => (u ? r.trinkets.find((x) => x.uid === u) ?? null : null);
  const trinketSel = TRINKET_SLOTS.map((slot, i) => {
    const cur = o.trinkets[i];
    const own = r.trinkets.filter((t) => t.slot === slot && (t.uid === cur || !r.officers.some((x) => x.trinkets.includes(t.uid))));
    const curT = tr(cur);
    return `<label class="cw-trinket"><span>${TRINKET_SLOT_INFO[slot].label}</span>
      <select data-input="equip" data-id="${o.uid}:${i}" aria-label="${TRINKET_SLOT_INFO[slot].label} für ${esc(d.name)}">
        <option value="">– leer –</option>${own.map((t) => `<option value="${t.uid}" ${t.uid === cur ? 'selected' : ''}>${esc(trinketLabel(t))}</option>`).join('')}
      </select>${curT ? `<small class="r-${curT.rarity}">${esc(trinketLabel(curT))}</small>` : ''}</label>`;
  }).join('');
  const arch = RAIL_ARCHETYPES[d.archetype];
  return `<article class="cw-officer r-${d.rarity}${onPost ? ' posted' : ''}${wounded ? ' wounded' : ''}" style="--wax:${ri.wax};--glow:${ri.glow}">
    <header>${waxSeal(d.rarity, d.name[0])}
      <div><b>${esc(d.name)}</b><span>${ri.label} · ${esc(ROLE_INFO[d.role].label)}${onPost ? ` · Posten ${p + 1}` : ''}</span>${stars(o.stars)}</div>
      <div class="cw-lv"><b>${o.level}</b><small>/ ${ri.cap}</small></div>
    </header>
    <p class="cw-quote">„${esc(d.quote)}“</p>
    <ul class="cw-stats">
      <li><span>${esc(ROLE_INFO[d.role].stat)}</span><b>+${pct(bonus, 1)}</b></li>
      ${ri.synergy ? `<li><span>Posten-Synergie</span><b>${ri.synergy === 2 ? 'doppelt' : 'einfach'}</b></li>` : ''}
      ${ri.aura ? `<li><span>Schiffs-Aura</span><b>${esc(arch.label)}</b></li>` : ''}
    </ul>
    ${d.rarity === 'gewoehnlich' ? `<p class="cw-skill passive"><b>Passiv</b> ${esc(ROLE_PERK[d.role])}</p>` : ''}
    ${skills.map((s) => `<p class="cw-skill"><b>${esc(s.name)}</b> ${esc(s.desc)} <small>alle ${s.cd} s</small></p>`).join('')}
    ${d.signature ? `<p class="cw-skill sig"><b>${esc(d.signature.name)}</b> ${esc(d.signature.desc)}</p>` : ''}
    <div class="cw-trinkets">${trinketSel}</div>
    <div class="cw-life"><span class="cw-hp" style="--k:${(Math.max(0, o.hp) / officerMaxHp(o)).toFixed(3)}" aria-hidden="true"><i></i></span><small>${Math.round(o.hp)}/${officerMaxHp(o)} HP</small></div>
    ${!wounded && o.hp < officerMaxHp(o) ? `<div class="cw-wound light"><span>Verwundet · ${Math.round(o.hp)}/${officerMaxHp(o)} HP</span>
      <button class="mini" data-a="healO" data-id="${o.uid}" ${r.bandages + r.rum > 0 ? '' : 'disabled'}>Heilen <small>${fmtInt(k.healOfficer(o.uid))} Gold + ${r.bandages > 0 ? 'Verband' : 'Rum'}</small></button></div>` : ''}
    ${wounded ? `<div class="cw-wound"><span>Schwer verwundet · noch ${minutes(o.woundedUntil - c.t)}</span>
      <button class="mini" data-a="healO" data-id="${o.uid}" ${r.bandages + r.rum > 0 ? '' : 'disabled'}>Sofort heilen <small>${fmtInt(k.healOfficer(o.uid))} Gold + ${r.bandages > 0 ? 'Verband' : 'Rum'}${k.doctor < 1 ? ' · Arzt halbiert' : ''}</small></button></div>` : ''}
  </article>`;
}

function trinketLabel(t: Trinket): string {
  const s = TRINKET_STAT_INFO[t.stat];
  return `${t.name} · ${s.sign < 0 ? '−' : '+'}${Math.round(t.value * 100)} % ${s.label}`;
}

/** Mannschaft & Moral: Moral-Leiter, Wirkung, Matrosen-Tafel ohne Anheuern auf See */
function moraleHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const lv = moraleLevel(r.morale), idx = moraleIndex(r.morale);
  const fx = c.cmd.fx;
  const ladder = MORALE_LEVELS.map((m, i) => `<li class="${i === idx ? 'on' : i < idx ? 'past' : ''}"><b>${m.label}</b><small>ab ${m.min}</small><span>${m.k >= 1 ? '+' : '−'}${Math.round(Math.abs(m.k - 1) * 100)} %</span></li>`).join('');
  const offs = postedOfficers(r, c.tier);
  return `<section class="cw-morale">
      <h3>Moral: ${lv.label} <small>${Math.round(r.morale)} / 100</small></h3>
      <div class="cw-meter"><i style="--k:${(r.morale / 100).toFixed(3)}"></i></div>
      <ol class="cw-ladder">${ladder}</ol>
      <p class="cw-mute">Moral steigt mit Siegen, Rum-Runden und dem Talent „Truppenpreis“ und sinkt mit Verlusten, offenen Posten und abgelaufenen Verträgen. Sie wirkt auf Nachladen und Flicken.</p>
      <ul class="cw-stats wide">
        <li><span>Nachladen</span><b>${pct(1 / Math.max(0.01, fx.reloadK) - 1, 0)}</b></li>
        <li><span>Höchstfahrt</span><b>+${pct(fx.speedK - 1, 0)}</b></li>
        <li><span>Flicktempo</span><b>×${fx.repairK.toFixed(2).replace('.', ',')}</b></li>
        <li><span>Offiziere auf Posten</span><b>${offs.length} / ${postsOf(c.tier)}</b></li>
        <li><span>Besetzt an Bord</span><b>${c.cmd.crew.players} Spieler · ${c.cmd.crew.officers.length} Offiziere · ${c.cmd.crew.sailors.length} Matrosen</b></li>
      </ul>
    </section>
    ${sailorBoard(c, r, c.harbor)}`;
}

function fleetHtml(): string {
  return `<section class="cw-later">
    ${waxSeal('legendaer', '⚓', 'lg')}
    <h3>Flotte &amp; Raids</h3>
    <p>Folgt in Etappe 5.0b &amp; 5.0c: eine eigene Flotte ab der Schaluppe, Expeditionen, Insel-Überfälle und Groß-Raids in drei Phasen.</p>
  </section>`;
}
