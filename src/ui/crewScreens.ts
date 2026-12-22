// Etappe 5.0a · Taverne „Ankerglück“ (Rekrutierungstisch, Matrosen-Tafel, Kaper-Münzen-Laden) und Kartentisch der Kajüte (Offiziers-Stab,
// Mannschaft & Moral, Flotte & Raids). Reine HTML-Bausteine; die Fenster öffnet `Menus` (Rückrufe, Fokus, Esc). Stil: Pergament, Mahagoni,
// Messing, Wachssiegel, Kerzenlicht (`ui/css/crew.css`) – kein Casino-Neon. Die Enthüllung der Siegel läuft als CSS + Zeitgeber, ohne WebGL.

import type { CrewCommand } from '../crew/crewCommand';
import { breakthrough, type PullResult } from '../crew/crewRules';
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
import { brassFanfare, drumRoll } from '../fleet/fleetSound';
import { medallionHtml } from './portraitMedallion';
import { shipSilhouette } from './nauticArt';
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
  /** 5.0b: fertiger Inhalt des Reiters „Flotte & Raids“ (`ui/armadaScreens.ts`) */
  armada?: string;
  /** 5.0b: gewählter Posten in der Schiffsübersicht (Klick-Zuteilung) */
  postSel?: number | null;
  /** 5.0b: Reparaturkosten der ganzen Armada (Ein-Klick-Versorgung) */
  armadaRepair?: number;
  /** 5.0b: Flottenschiffe (für „Ganze Armada versorgen“) */
  armadaShips?: number;
}

const pct = (v: number, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')} %`;
const minutes = (s: number) => `${Math.max(1, Math.ceil(s / 60))} min`;

/** Wachssiegel mit Monogramm (Seltenheitsfarbe) */
export function waxSeal(rar: CrewRarity, letter: string, size = ''): string {
  const r = RARITY_INFO[rar];
  return `<span class="wax${size ? ` ${size}` : ''} r-${rar}" style="--wax:${r.wax};--glow:${r.glow}" aria-hidden="true"><b>${esc(letter)}</b></span>`;
}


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

export type TavernTab = 'ruf' | 'musterung' | 'kontor';
const TAVERN_TABS: { id: TavernTab; label: string; small: string }[] = [
  { id: 'ruf', label: 'Rekrutierungstisch', small: 'Silber-Ruf · Goldener Kaperbrief' },
  { id: 'musterung', label: 'Matrosen-Musterung &amp; Rum-Runde', small: 'Anheuern · Heilen · Verträge' },
  { id: 'kontor', label: 'Kaper-Münzen-Kontor', small: 'Truhen · Vorräte · Wunsch-Legendär' },
];

/** Doppelte Pity-Leiste: Legendär X/40 und Mythisch X/90 (mit Glückssträhne ab Zug 70) */
function pityBars(r: CrewRoster): string {
  const p = r.pity, P = GACHA.pity;
  const soft = p.gold + 1 >= P.softFrom;
  const bar = (label: string, n: number, max: number, cls: string) => `<div class="tv-pity ${cls}"><span>${label}</span><b>${n}<small>/${max}</small></b><i style="--k:${(n / max).toFixed(3)}"></i></div>`;
  return `<div class="tv-pities">
    ${bar('Legendär', p.legend, P.legendAt, 'leg')}
    ${bar('Mythisch', p.gold, P.mythicAt, `myth${soft ? ' soft' : ''}`)}
    <small class="tv-mute">${soft ? `Glückssträhne: nächster Brief ${pct(mythicChance(p.gold + 1), 1)} Mythisch` : `Ab Brief ${P.softFrom} steigt die Mythisch-Chance je Brief`} · zählt auch im Zehnerzug Brief für Brief · gesamt ${p.total}</small>
  </div>`;
}

/** Wunsch-Kaperbrief: einer der fünf Mythischen; 50/50 bzw. „Fokus garantiert!“ */
function wishPicker(r: CrewRoster): string {
  const p = r.pity;
  const cards = GACHA.wish.pool.map((id) => {
    const d = officerDef(id)!;
    const on = p.wish === id;
    return `<button class="tv-wish${on ? ' on' : ''}" data-a="wishM" data-id="${id}" aria-pressed="${on}" title="${esc(d.signature?.name ?? '')}">${medallionHtml(d, { size: 'sm' })}<b>${esc(d.name.split(' ')[0])}</b><small>${esc(ROLE_INFO[d.role].label)}</small></button>`;
  }).join('');
  return `<div class="tv-wishes"><header><b>Wunsch-Kaperbrief</b>${p.focus ? '<em class="tv-focus">Fokus garantiert!</em>' : `<em>50/50 · ein Mythischer ist zu ${pct(GACHA.wish.rate)} dein Wunsch</em>`}</header><div class="tv-wishrow">${cards}</div></div>`;
}

/** Taverne Ankerglück: drei Reiter (Rekrutierungstisch, Musterung, Kontor); `reveal` = Ergebnis des letzten Zugs (Zeremonie) */
export function tavernHtml(c: CrewScreenCtx, msg: string, reveal: PullResult[] | null, wish: string, tab: TavernTab = 'ruf'): string {
  const r = c.cmd.roster!, k = c.cmd.costs();
  const odds = (o: Record<CrewRarity, number>) => CREW_RARITIES.filter((x) => o[x] > 0).map((x) => `<span class="r-${x}" style="--rc:${RARITY_INFO[x].wax}"><i></i>${RARITY_INFO[x].label} <b>${pct(o[x], o[x] < 0.02 ? 1 : 0)}</b></span>`).join('');
  const goldPay = (n: number) => {
    const letters = Math.min(r.letters, n), gold = (n - letters) * GACHA.gold.gold;
    return letters >= n ? `${n} Kaperbrief${n > 1 ? 'e' : ''}` : `${letters ? `${letters} Briefe + ` : ''}${fmtInt(gold)} Gold`;
  };
  const base1 = GACHA.silver.cost, base10 = GACHA.silver.cost * 10;
  const was = (now: number, base: number) => (now < base ? `<s>${fmtInt(base)}</s> ` : '');
  const ruf = `<div class="tv-banners">
    <section class="tv-banner silver">
      <header>${waxSeal('selten', 'S', 'lg')}<div><h3 class="fell">Silber-Ruf</h3><small>Ein Ruf durch die Schankstube – bezahlt mit Gold${k.silver1 < base1 ? ' · <em>Truppenpreis</em>' : ''}</small></div></header>
      <div class="tv-odds">${odds(GACHA.silver.odds)}</div>
      <div class="tv-row">
        <button class="nx-btn" data-a="pull" data-id="silber:1">1× rufen <small>${was(k.silver1, base1)}${fmtInt(k.silver1)} Gold</small></button>
        <button class="nx-btn" data-a="pull" data-id="silber:10">10× rufen <small>${was(k.silver10, base10)}${fmtInt(k.silver10)} Gold · min. Episch</small></button>
      </div>
      <p class="tv-mute">Kein Mythischer im Silber-Ruf · zählt nicht für die Pity des Goldenen Kaperbriefs.</p>
    </section>
    <section class="tv-banner gold">
      <header>${waxSeal('legendaer', 'K', 'lg')}<div><h3 class="fell">Goldener Kaperbrief</h3><small>Versiegelte Briefe an die besten Seeleute der Welt</small></div></header>
      <div class="tv-odds">${odds(GACHA.gold.odds)}</div>
      ${pityBars(r)}
      ${wishPicker(r)}
      <div class="tv-row">
        <button class="nx-btn primary" data-a="pull" data-id="gold:1">1 Brief öffnen <small>${goldPay(1)}</small></button>
        <button class="nx-btn primary" data-a="pull" data-id="gold:10">10 Briefe öffnen <small>${goldPay(10)} · min. Episch</small></button>
      </div>
    </section>
  </div>`;
  const legendaries = OFFICER_DEFS.filter((d) => d.rarity === 'legendaer');
  const overflow = CREW_RARITIES.map((x) => `<li class="r-${x}" style="--rc:${RARITY_INFO[x].wax}"><i></i>${RARITY_INFO[x].label}<b>+${RARITY_INFO[x].coins}</b>${GACHA.masterChest.includes(x) ? '<em>+ Meister-Schmucktruhe</em>' : ''}</li>`).join('');
  const kontor = `<section class="tv-kontor">
    <div class="tv-ledger"><h3 class="fell">Überlauf ab ★5</h3><p class="tv-mute">Jedes Duplikat eines Offiziers mit fünf Sternen wird zu Kaper-Münzen.</p><ul>${overflow}</ul></div>
    <div class="tv-shop">
      ${(['chest', 'bandages', 'rum'] as const).map((id) => `<button class="tv-ware" data-a="shop" data-id="${id}" ${r.coins >= COIN_SHOP[id].coins ? '' : 'disabled'}><span class="tv-ico k-${id}" aria-hidden="true"></span><b>${esc(COIN_SHOP[id].label)}</b><small>${esc(COIN_SHOP[id].desc)}</small><em>${COIN_SHOP[id].coins} Münzen</em></button>`).join('')}
      <div class="tv-ware wish">
        <span class="tv-ico k-wish" aria-hidden="true"></span><b>${esc(COIN_SHOP.wish.label)}</b>
        <select data-input="wish" aria-label="Wunsch-Legendär wählen">${legendaries.map((d) => `<option value="${d.id}" ${d.id === wish ? 'selected' : ''}>${esc(d.name)} · ${esc(ROLE_INFO[d.role].label)}</option>`).join('')}</select>
        <button class="nx-btn sm" data-a="shop" data-id="wish" ${r.coins >= COIN_SHOP.wish.coins ? '' : 'disabled'}>Einlösen <small>${COIN_SHOP.wish.coins} Münzen</small></button>
      </div>
    </div>
  </section>`;
  const body = tab === 'musterung' ? sailorBoard(c, r, true) : tab === 'kontor' ? kontor : ruf;
  return `<div class="cw-head"><h2 class="fell">Taverne Ankerglück</h2><span class="cw-sub">Kerzenlicht, Pfeifenrauch und versiegelte Kaperbriefe</span></div>
    ${purse(c, r, msg)}
    <nav class="nx-tabs" aria-label="Taverne">${TAVERN_TABS.map((t) => `<button class="nx-tab${t.id === tab ? ' on' : ''}" data-a="tvTab" data-id="${t.id}" aria-pressed="${t.id === tab}"><b>${t.label}</b><small>${t.small}</small></button>`).join('')}</nav>
    <div class="tv-body">${body}</div>
    <div class="cw-foot">
      <button class="nx-btn ghost" data-a="table">Zum Kartentisch</button>
      <button class="nx-btn primary" data-a="back" data-focus>Zurück</button>
    </div>
    ${reveal ? revealHtml(reveal) : ''}`;
}

/** Sanduhr des Vertrags (Inline-SVG; Füllung = verbleibende Tage) */
function hourglass(days: number): string {
  const k = Math.max(0, Math.min(1, days / CREW_ECON.contractDays));
  const y = (13 - 9 * k).toFixed(1);
  return `<svg class="mr-glass${days <= 1 ? ' warn' : ''}" viewBox="0 0 16 24" aria-hidden="true"><path class="fr" d="M3 2h10M3 22h10M4 2c0 6 8 6 8 10s-8 4-8 10M12 2c0 6-8 6-8 10s8 4 8 10"/><path class="sand" d="M5 ${y} L11 ${y} L8 12Z"/><path class="sand" d="M8 13 L${(8 - 3.4 * (1 - k)).toFixed(1)} 21 L${(8 + 3.4 * (1 - k)).toFixed(1)} 21Z"/></svg>`;
}

/** Veteranen-Kranz (Lorbeer) */
const WREATH = '<svg class="mr-vet" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 20C3 16 3 9 6 5M17 20c4-4 4-11 1-15"/><path class="lf" d="M5.5 16.5l-2-.5M4.6 13l-2-1M4.8 9.5l-1.6-1.6M18.5 16.5l2-.5M19.4 13l2-1M19.2 9.5l1.6-1.6"/><path class="st" d="M12 7l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z"/></svg>';

const S_BADGE_LABEL = { fit: 'Fit', angeschlagen: 'Angeschlagen', gefallen: 'Gefallen' } as const;

/** Musterrolle: Matrosen als Karten (Abzeichen, Lebensbalken, Vertrags-Sanduhr, Veteranen-Kranz), Anheuern/Heilen/Verlängern/Rum-Runde */
function sailorBoard(c: CrewScreenCtx, r: CrewRoster, hiring: boolean): string {
  const k = c.cmd.costs(), slots = sailorSlotsOf(c.tier), open = openSlots(r, c.tier);
  const list = serving(r);
  const fallen = r.sailors.filter((s) => s.state === 'gefallen');
  // 5.0a-3: feste Lebenspunkte (100, Veteran 130), Heilen und Verlängern einzeln mit Preis; beides kostet mehr als ein neuer Matrose
  const med = r.bandages + r.rum;
  const cards = list.map((s) => {
    const max = sailorMaxHp(s), hurt = s.state !== 'gefallen' && s.hp < max, price = hurt ? k.healSailor(s.uid) : 0;
    const badge = s.state === 'gefallen' ? 'gefallen' : hurt ? 'angeschlagen' : 'fit';
    const vet = isVeteran(s);
    const heal = hurt ? `<button class="nx-btn sm" data-a="healS" data-id="${s.uid}" ${med > 0 && c.gold >= price ? '' : 'disabled'} title="Heilen: ${fmtInt(price)} Gold + 1 Verband oder Rum (Anheuern: ${fmtInt(k.hire)} Gold)">Heilen <small>${fmtInt(price)}</small></button>` : '';
    const renew = `<button class="nx-btn sm ghost" data-a="renewS" data-id="${s.uid}" ${c.gold >= k.renewOne ? '' : 'disabled'} title="Vertrag +${CREW_ECON.contractDays} Tage für ${fmtInt(k.renewOne)} Gold (Anheuern: ${fmtInt(k.hire)} Gold)${vet ? '' : ' – wird Veteran: +10 %, 130 HP'}">Verlängern <small>${fmtInt(k.renewOne)}</small></button>`;
    return `<article class="mr-card b-${badge}${vet ? ' vet' : ''}">
      <header>${vet ? WREATH : '<span class="mr-anchor" aria-hidden="true">⚓</span>'}<div><b>${esc(s.name)}</b><small>${vet ? 'Veteran · 130 HP' : 'Matrose · 100 HP'}</small></div><span class="mr-badge ${badge}">${S_BADGE_LABEL[badge]}</span></header>
      <div class="mr-life"><span class="mr-hp" style="--k:${(Math.max(0, s.hp) / max).toFixed(3)}" aria-hidden="true"><i></i></span><small>${Math.round(Math.max(0, s.hp))}/${max} · ${esc(sailorStateLabel(s, c.t))}</small></div>
      <footer>${hourglass(s.contract)}<span class="mr-days${s.contract <= 1 ? ' warn' : ''}">${s.contract} ${s.contract === 1 ? 'Tag' : 'Tage'}</span><span class="mr-acts">${heal}${renew}</span></footer>
    </article>`;
  }).join('');
  const empty = Math.max(0, slots - list.filter((s) => s.state !== 'gefallen').length);
  const ghosts = Array.from({ length: Math.min(empty, 6) }, () => `<article class="mr-card ghost"><span class="mr-anchor" aria-hidden="true">⚓</span><small>Posten frei${hiring ? '' : ' – anheuern in jeder Hafentaverne'}</small></article>`).join('');
  return `<section class="mr-board">
    <h3 class="nx-h">Musterrolle <small>${list.length}/${slots} Plätze · ${esc(c.shipName)}</small></h3>
    <div class="nx-row wrap mr-cmd">
      ${hiring ? `<button class="nx-btn" data-a="hire" ${open > 0 ? '' : 'disabled'}>Anheuern <small>${fmtInt(k.hire)} Gold</small></button>
      <button class="nx-btn" data-a="hireAll" ${open > 0 ? '' : 'disabled'}>Alle ${open} Plätze besetzen</button>` : ''}
      <button class="nx-btn" data-a="heal" ${k.heal > 0 ? '' : 'disabled'} title="Jeder Angeschlagene: ${fmtInt(Math.round(k.hire * CREW_ECON.healK[0]))} – ${fmtInt(Math.round(k.hire * CREW_ECON.healK[1]))} Gold + 1 Verband oder Rum">Angeschlagene heilen <small>${fmtInt(k.heal)} Gold</small></button>
      <button class="nx-btn" data-a="renew" ${k.renew > 0 ? '' : 'disabled'}>Alle Verträge verlängern <small>${fmtInt(k.renew)} Gold · +${CREW_ECON.contractDays} Tage</small></button>
      ${hiring ? `<button class="nx-btn" data-a="medKit" title="${CREW_ECON.medKit.n} Verbände für die Schiffsapotheke">Medizinkiste <small>${fmtInt(k.medKit)} Gold · +${CREW_ECON.medKit.n} Verbände</small></button>` : ''}
      <button class="nx-btn" data-a="rum">Rum-Runde <small>${fmtInt(k.rum)} Gold · +${CREW_ECON.rumMorale} Moral</small></button>
    </div>
    <p class="nx-mute">Anheuern ${fmtInt(k.hire)} Gold · Heilen ${fmtInt(Math.round(k.hire * CREW_ECON.healK[0]))} – ${fmtInt(Math.round(k.hire * CREW_ECON.healK[1]))} Gold + Verband · Verlängern ${fmtInt(k.renewOne)} Gold · Verbände und Rum an Bord: <b>${med}</b></p>
    <div class="mr-grid">${cards}${ghosts}</div>
    ${fallen.length ? `<p class="nx-mute">Gefallen: ${fallen.map((x) => esc(x.name)).join(', ')} – ihre Posten bleiben leer, bis du neu anheuerst.</p>` : ''}
  </section>`;
}

/** Ergebnis eines Zugs als Fächer versiegelter Briefe (die Zeremonie startet `startSealReveal`); Legendär und Mythisch mit großer Dossier-Karte */
function revealHtml(res: PullResult[]): string {
  const n = res.length;
  const items = res.map((p, i) => {
    const d = officerDef(p.def)!;
    const rank = rarityRank(p.rarity);
    const brk = p.brk ?? breakthrough(p, i);
    const big = rank >= rarityRank('legendaer');
    const ri = RARITY_INFO[p.rarity];
    const news = p.coins > 0 ? `★5 erreicht → +${p.coins} Kaper-Münzen${p.chest ? ' + Meister-Schmucktruhe' : ''}` : p.dup ? `Stern-Aufstieg → ${'★'.repeat(p.stars)}` : 'Neu an Bord';
    const wish = p.wish === 'won' ? '<em class="sr-wish">Wunsch erfüllt!</em>' : p.wish === 'focus' ? '<em class="sr-wish">Fokus garantiert – Wunsch erfüllt!</em>' : p.wish === 'lost' ? '<em class="sr-wish lost">50/50 verloren – nächster Mythischer: Fokus garantiert!</em>' : '';
    const dossier = big ? `<div class="sr-dossier" hidden>
        <div class="sr-dcard r-${p.rarity}" style="--rc:${ri.wax};--rg:${ri.glow}">
          <span class="sr-dflag">${p.dup ? (p.coins > 0 ? 'Überlauf' : 'Stern-Aufstieg!') : 'NEUER OFFIZIER!'}</span>
          ${medallionHtml(d, { size: 'xl', stars: p.stars })}
          <h3 class="fell">${esc(d.name)}</h3>
          <span class="sr-drar">${ri.label} · ${esc(ROLE_INFO[d.role].label)}</span>
          ${wish}
          <q>${esc(d.quote)}</q>
          ${d.signature ? `<p class="sr-dsig"><b>${esc(d.signature.name)}</b> ${esc(d.signature.desc)}</p>` : ''}
          <small>${news}</small>
          <button class="nx-btn primary" data-sr="dossier">Weiter</button>
        </div>
      </div>` : '';
    // Fächer: Drehung und Bogenhöhe aus dem Platz (Mitte 0)
    const u = n > 1 ? i / (n - 1) - 0.5 : 0;
    return `<div class="sr-item r-${p.rarity}" data-rank="${rank}" data-brk="${brk ? 1 : 0}" data-big="${big ? 1 : 0}" style="--wax:${ri.wax};--glow:${ri.glow};--u:${u.toFixed(3)};--i:${i}" tabindex="0" role="button" aria-label="Siegel ${i + 1} brechen">
      <span class="sr-letter" aria-hidden="true"><span class="sr-seal" style="--now:${RARITY_INFO.gewoehnlich.wax}"><b>${esc(d.name[0])}</b></span></span>
      <div class="sr-face">
        ${medallionHtml(d, { size: 'md', stars: p.stars })}
        <b>${esc(d.name)}</b>
        <span>${ri.label} · ${esc(ROLE_INFO[d.role].label)}</span>
        <small>${news}</small>
        ${p.wish ? wish : ''}
      </div>
      ${dossier}
    </div>`;
  }).join('');
  return `<div class="seal-reveal" role="dialog" aria-label="Zeremonie der Kaperbriefe"><div class="sr-fan n${n}">${items}</div>
    <p class="sr-hint">Siegel anklicken, um es zu brechen</p>
    <div class="sr-bar"><button class="nx-btn" data-sr="all">Alle öffnen</button><button class="nx-btn ghost" data-a="skip">Überspringen</button><button class="nx-btn primary" data-a="revealDone" hidden>Weiter</button></div></div>`;
}

/** Farben, die ein Siegel bis zu seiner Seltenheit durchläuft: Bronze → Saphir → Amethyst → Königsgold → Karmesin-Sturmfeuer */
const LADDER = CREW_RARITIES.map((x) => RARITY_INFO[x].wax);

type RevealBox = HTMLElement & { skip?: () => void };

/**
 * Zeremonie: ein Fächer versiegelter Briefe. Ein Klick bricht ein Siegel, „Alle öffnen“ bricht sie der Reihe nach, „Überspringen“ zeigt alles sofort.
 * Jedes Siegel steigt durch die Farben bis zu seiner Seltenheit; rund jedes fünfte ab Episch hält eine Stufe tiefer inne und bricht dann durch
 * (Trommelwirbel). Legendär und Mythisch öffnen eine große Dossier-Karte mit Messing-Fanfare. Einzelzüge öffnen sich nach einem kurzen Wirbel selbst.
 * Nur CSS und Zeitgeber, kein WebGL; endet von selbst, sobald das Fenster neu gezeichnet wurde.
 */
export function startSealReveal(root: HTMLElement) {
  const box = root.querySelector<RevealBox>('.seal-reveal');
  if (!box) return;
  const items = Array.from(box.querySelectorAll<HTMLElement>('.sr-item'));
  const done = box.querySelector<HTMLButtonElement>('[data-a="revealDone"]');
  const skipBtn = box.querySelector<HTMLButtonElement>('[data-a="skip"]');
  const allBtn = box.querySelector<HTMLButtonElement>('[data-sr="all"]');
  const hint = box.querySelector<HTMLElement>('.sr-hint');
  const queue: HTMLElement[] = [];
  let busy = false, auto = false, timer = 0, dossier: HTMLElement | null = null;
  const sealOf = (it: HTMLElement) => it.querySelector<HTMLElement>('.sr-seal')!;
  const left = () => items.filter((it) => !it.classList.contains('open'));
  const allDone = () => {
    if (left().length || dossier) return;
    if (skipBtn) skipBtn.hidden = true;
    if (allBtn) allBtn.hidden = true;
    if (hint) hint.hidden = true;
    if (done) { done.hidden = false; done.focus({ preventScroll: true }); }
  };
  const finish = () => {
    window.clearTimeout(timer);
    queue.length = 0; busy = false;
    if (dossier) { dossier.hidden = true; dossier = null; }
    for (const it of items) { it.classList.add('open'); it.classList.remove('burn', 'live', 'brk'); sealOf(it).style.setProperty('--now', it.style.getPropertyValue('--wax')); }
    allDone();
  };
  box.skip = finish;
  const next = () => {
    if (!box.isConnected) return;
    busy = false;
    if (dossier) return;
    const it = queue.shift() ?? (auto ? left()[0] : undefined);
    if (it) run(it); else allDone();
  };
  const run = (it: HTMLElement) => {
    if (it.classList.contains('open') || it.classList.contains('live')) { next(); return; }
    busy = true;
    const rank = +(it.dataset.rank ?? 0), brk = it.dataset.brk === '1', big = it.dataset.big === '1';
    const seal = sealOf(it);
    it.classList.add('live');
    const fast = auto ? 0.7 : 1;
    let step = 0;
    const climb = () => {
      if (!box.isConnected) return;
      // Durchbruch: eine Stufe tiefer innehalten, Trommelwirbel, dann bricht das Siegel durch
      if (brk && step === rank && !it.classList.contains('brk')) { it.classList.add('brk'); drumRoll(0.8, 0.16); timer = window.setTimeout(climb, 820 * fast); return; }
      if (step <= rank) { seal.style.setProperty('--now', LADDER[step]); step++; timer = window.setTimeout(climb, (step === 1 ? 150 : 170) * fast); return; }
      if (rank === 4 && !it.classList.contains('burn')) { it.classList.add('burn'); timer = window.setTimeout(climb, 760 * fast); return; }
      it.classList.remove('burn', 'brk', 'live');
      it.classList.add('open');
      sealCrack(rank, 0.24 + rank * 0.03);
      if (big) {
        brassFanfare(rank, 0.18);
        const dz = it.querySelector<HTMLElement>('.sr-dossier');
        if (dz) { dossier = dz; box.appendChild(dz); dz.hidden = false; dz.querySelector<HTMLButtonElement>('[data-sr="dossier"]')?.focus({ preventScroll: true }); return; }
      }
      timer = window.setTimeout(next, (rank >= 2 ? 420 : 200) * fast);
    };
    timer = window.setTimeout(climb, 90);
  };
  const ask = (it: HTMLElement) => { if (busy || dossier) { if (!queue.includes(it)) queue.push(it); } else run(it); };
  box.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-sr="dossier"]')) { e.stopPropagation(); if (dossier) { dossier.hidden = true; dossier = null; } timer = window.setTimeout(next, 200); return; }
    if (t.closest('[data-sr="all"]')) { e.stopPropagation(); auto = true; if (allBtn) allBtn.disabled = true; if (!busy && !dossier) next(); return; }
    const it = t.closest<HTMLElement>('.sr-item');
    if (it && !it.classList.contains('open') && !t.closest('.sr-dossier')) { e.stopPropagation(); ask(it); }
  });
  box.addEventListener('keydown', (e) => {
    const it = (e.target as HTMLElement).closest<HTMLElement>('.sr-item');
    if (it && (e.key === 'Enter' || e.key === ' ') && !it.classList.contains('open')) { e.preventDefault(); e.stopPropagation(); ask(it); }
  });
  // Einzelzug: kurzer Wirbel, dann bricht das Siegel von selbst
  if (items.length === 1) { drumRoll(0.9, 0.15); timer = window.setTimeout(() => ask(items[0]), 900); }
  else items[0]?.focus({ preventScroll: true });
}

/** „Überspringen“ (Knopf in der Zeremonie) */
export function skipSealReveal(root: HTMLElement) {
  root.querySelector<RevealBox>('.seal-reveal')?.skip?.();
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
  const tabs = `<nav class="nx-tabs" role="tablist">${TABS.map((x) => `<button role="tab" class="nx-tab${x.id === tab ? ' on' : ''}" aria-selected="${x.id === tab}" data-a="tab" data-id="${x.id}" ${x.id === tab ? 'data-focus' : ''}><b>${x.label}</b><small>${TAB_SMALL[x.id]}</small></button>`).join('')}</nav>`;
  const body = tab === 'stab' ? staffHtml(c, r) : tab === 'mannschaft' ? moraleHtml(c, r) : c.armada ?? '';
  return `<div class="cw-head"><h2 class="fell">Kartentisch</h2><span class="cw-sub">${esc(c.shipName)} · Seekarten, Messingzirkel, Kerzenlicht</span></div>
    ${purse(c, r, msg)}
    ${tabs}
    <div class="cw-body">${body}</div>
    <div class="cw-foot">
      ${c.harbor ? '<button class="nx-btn ghost" data-a="tavern">Zur Taverne</button>' : ''}
      <button class="nx-btn primary" data-a="back">Zurück</button>
    </div>`;
}

const TAB_SMALL: Record<CrewTab, string> = { stab: 'Posten · Dossiers · Schmuck', mannschaft: 'Moral · Musterrolle · Versorgung', flotte: 'Armada · Expeditionen · Raids' };

/** Offiziers-Stab: Schiffsübersicht mit Medaillon-Posten (Klick oder Ziehen), Synergie-Linien, darunter die Dossiers aller Offiziere */
function staffHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const n = postsOf(c.tier);
  const posted = postedOfficers(r, c.tier);
  const sel = c.postSel ?? null;
  const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 50 : 16 + (i * 68) / (n - 1)));
  const slots = xs.map((x, i) => {
    const p = posted.find((q) => q.post === i);
    const wounded = p ? isWounded(p.o, c.t) : false;
    return `<button class="st-slot${sel === i ? ' sel' : ''}${p ? ' full' : ''}" data-a="stSlot" data-id="${i}" data-drop="${i}" style="--x:${x.toFixed(1)}%" aria-pressed="${sel === i}" aria-label="Posten ${i + 1}${p ? `: ${esc(p.d.name)}` : ' frei'}">
      ${medallionHtml(p?.d ?? null, { size: 'md', stars: p?.o.stars, level: p?.o.level, wounded })}
      <small>Posten ${i + 1}</small><b>${p ? esc(ROLE_INFO[p.d.role].short) : 'frei'}</b></button>`;
  }).join('');
  // Synergie: Nachbar-Posten, deren Offiziere beide Synergie tragen, verbindet eine Messinglinie (doppelt = breiter, glühend)
  let lines = '';
  for (let i = 0; i + 1 < n; i++) {
    const a = posted.find((q) => q.post === i), b = posted.find((q) => q.post === i + 1);
    if (!a || !b) continue;
    const k = Math.min(RARITY_INFO[a.d.rarity].synergy, RARITY_INFO[b.d.rarity].synergy);
    if (k > 0) lines += `<line class="syn k${k}" x1="${xs[i].toFixed(1)}" y1="50" x2="${xs[i + 1].toFixed(1)}" y2="50"/>`;
  }
  const sorted = r.officers.slice().sort((a, b) => {
    const pa = r.posts.indexOf(a.uid), pb = r.posts.indexOf(b.uid);
    if ((pa >= 0 && pa < n) !== (pb >= 0 && pb < n)) return pa >= 0 && pa < n ? -1 : 1;
    return rarityRank(officerDef(b.def)!.rarity) - rarityRank(officerDef(a.def)!.rarity) || b.level - a.level;
  });
  return `<section class="st-ship" aria-label="Posten an Bord">
      <span class="st-sil" aria-hidden="true">${shipSilhouette(c.tier)}</span>
      <svg class="st-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
      ${slots}
      <p class="st-hint">${sel !== null ? `Posten ${sel + 1} gewählt – jetzt einen Offizier „Auf Posten ${sel + 1}“ setzen oder hierher ziehen.` : 'Posten anklicken und Offizier wählen – oder ein Dossier auf einen Posten ziehen.'}</p>
    </section>
    <p class="nx-mute">${esc(c.shipName)}: <b>${n}</b> Offiziers-Posten. Offiziere sind unsterblich: im Gefecht werden sie höchstens schwer verwundet – ihr Bonus ruht dann ${minutes(CREW_ECON.officerWound[0])} bis ${minutes(CREW_ECON.officerWound[1])}.</p>
    <div class="cw-officers">${sorted.map((o) => officerCard(c, r, o, n, sel)).join('')}</div>
    ${r.trinkets.length ? '' : '<p class="nx-mute">Noch kein Schmuck: Feindschiffe und Bosse lassen Amulette, Siegelringe und Talismane fallen; Truhen gibt es im Kaper-Münzen-Kontor.</p>'}`;
}

const TRINKET_GLYPH: Record<string, string> = { amulett: '◈', siegelring: '◎', talisman: '✧' };

/** Dossier-Karte eines Offiziers: Medaillon, Seltenheit, Stufe, Zitat, Werte, Fähigkeiten, Schmuck-Dreieck, Lebensbalken, Heilen */
function officerCard(c: CrewScreenCtx, r: CrewRoster, o: Officer, posts: number, sel: number | null): string {
  const d = officerDef(o.def)!;
  const ri = RARITY_INFO[d.rarity];
  const p = r.posts.indexOf(o.uid);
  const onPost = p >= 0 && p < posts;
  const wounded = isWounded(o, c.t);
  const bonus = officerBonus(r, o);
  const skills = officerSkills(d).map((id) => OFFICER_SKILLS[id]).filter(Boolean);
  const k = c.cmd.costs();
  const tr = (u: string | null) => (u ? r.trinkets.find((x) => x.uid === u) ?? null : null);
  const tri = TRINKET_SLOTS.map((slot, i) => {
    const cur = o.trinkets[i];
    const own = r.trinkets.filter((t) => t.slot === slot && (t.uid === cur || !r.officers.some((x) => x.trinkets.includes(t.uid))));
    const curT = tr(cur);
    const rc = curT ? RARITY_INFO[curT.rarity].wax : '';
    return `<label class="tri-node n${i}${curT ? ' set' : ''}"${curT ? ` style="--rc:${rc}"` : ''} title="${curT ? esc(trinketLabel(curT)) : TRINKET_SLOT_INFO[slot].label}">
      <span class="tri-gem" aria-hidden="true">${TRINKET_GLYPH[slot] ?? '◇'}</span><small>${TRINKET_SLOT_INFO[slot].label}</small>
      <select data-input="equip" data-id="${o.uid}:${i}" aria-label="${TRINKET_SLOT_INFO[slot].label} für ${esc(d.name)}">
        <option value="">– leer –</option>${own.map((t) => `<option value="${t.uid}" ${t.uid === cur ? 'selected' : ''}>${esc(trinketLabel(t))}</option>`).join('')}
      </select></label>`;
  }).join('');
  const arch = RAIL_ARCHETYPES[d.archetype];
  const max = officerMaxHp(o);
  const postBtn = sel !== null && r.posts[sel] !== o.uid
    ? `<button class="nx-btn sm primary" data-a="stAssign" data-id="${o.uid}">Auf Posten ${sel + 1}</button>`
    : onPost ? `<button class="nx-btn sm ghost" data-a="stClear" data-id="${p}">Vom Posten nehmen</button>` : '';
  return `<article class="cw-officer dossier r-${d.rarity}${onPost ? ' posted' : ''}${wounded ? ' wounded' : ''}" style="--rc:${ri.wax};--rg:${ri.glow}" draggable="true" data-drag="${o.uid}">
    <header>${medallionHtml(d, { size: 'lg', stars: o.stars, level: o.level, wounded })}
      <div><b class="fell">${esc(d.name)}</b><span class="ds-rar">${ri.label} · ${esc(ROLE_INFO[d.role].label)}</span>${onPost ? `<em class="ds-post">Posten ${p + 1}</em>` : '<em class="ds-post off">Reserve</em>'}</div>
      <div class="cw-lv"><b>${o.level}</b><small>/ ${ri.cap}</small></div>
    </header>
    <p class="cw-quote">„${esc(d.quote)}“</p>
    <ul class="cw-stats">
      <li><span>${esc(ROLE_INFO[d.role].stat)}</span><b>+${pct(bonus, 1)}</b></li>
      ${ri.synergy ? `<li><span>Posten-Synergie</span><b>${ri.synergy === 2 ? 'doppelt' : 'einfach'}</b></li>` : ''}
      ${ri.aura ? `<li><span>Schiffs-Aura</span><b>${esc(arch.label)}</b></li>` : ''}
    </ul>
    ${d.rarity === 'gewoehnlich' ? `<p class="cw-skill passive"><b>Passiv</b> ${esc(ROLE_PERK[d.role])}</p>` : ''}
    ${skills.map((x) => `<p class="cw-skill"><b>${esc(x.name)}</b> ${esc(x.desc)} <small>alle ${x.cd} s</small></p>`).join('')}
    ${d.signature ? `<p class="cw-skill sig"><b>${esc(d.signature.name)}</b> ${esc(d.signature.desc)}</p>` : ''}
    <div class="tri" aria-label="Schmuck: Amulett, Siegelring, Talisman"><svg class="tri-lines" viewBox="0 0 100 60" aria-hidden="true"><path d="M50 10 L18 50 L82 50Z"/></svg>${tri}</div>
    <div class="cw-life"><span class="mr-hp" style="--k:${(Math.max(0, o.hp) / max).toFixed(3)}" aria-hidden="true"><i></i></span><small>${Math.round(o.hp)}/${max} HP</small>${postBtn}</div>
    ${!wounded && o.hp < max ? `<div class="cw-wound light"><span>Verwundet · ${Math.round(o.hp)}/${max} HP</span>
      <button class="nx-btn sm seal" data-a="healO" data-id="${o.uid}" ${r.bandages + r.rum > 0 ? '' : 'disabled'}>Heilen <small>${fmtInt(k.healOfficer(o.uid))} Gold + ${r.bandages > 0 ? 'Verband' : 'Rum'}</small></button></div>` : ''}
    ${wounded ? `<div class="cw-wound"><span>Schwer verwundet · noch ${minutes(o.woundedUntil - c.t)}</span>
      <button class="nx-btn sm seal" data-a="healO" data-id="${o.uid}" ${r.bandages + r.rum > 0 ? '' : 'disabled'}>Sofort heilen <small>${fmtInt(k.healOfficer(o.uid))} Gold + ${r.bandages > 0 ? 'Verband' : 'Rum'}${k.doctor < 1 ? ' · Arzt halbiert' : ''}</small></button></div>` : ''}
  </article>`;
}

function trinketLabel(t: Trinket): string {
  const s = TRINKET_STAT_INFO[t.stat];
  return `${t.name} · ${s.sign < 0 ? '−' : '+'}${Math.round(t.value * 100)} % ${s.label}`;
}

/** Kompassnadel-Barometer der Moral (Halbkreis, fünf Felder, Nadel nach Moral 0 … 100) */
function barometer(morale: number, idx: number): string {
  const ang = -90 + (Math.max(0, Math.min(100, morale)) / 100) * 180;
  let seg = '';
  for (let i = 0; i < 5; i++) {
    const a0 = Math.PI * (1 + i / 5) + 0.02, a1 = Math.PI * (1 + (i + 1) / 5) - 0.02;
    const p = (a: number, rr: number) => `${(60 + Math.cos(a) * rr).toFixed(1)} ${(60 + Math.sin(a) * rr).toFixed(1)}`;
    seg += `<path class="seg s${i}${i === idx ? ' on' : ''}" d="M${p(a0, 52)} A52 52 0 0 1 ${p(a1, 52)} L${p(a1, 38)} A38 38 0 0 0 ${p(a0, 38)}Z"/>`;
  }
  return `<svg class="mo-baro" viewBox="0 0 120 70" role="img" aria-label="Moral ${Math.round(morale)} von 100">${seg}
    <g class="needle" style="transform:rotate(${ang.toFixed(1)}deg)"><path d="M60 14 L63 60 L57 60Z"/></g><circle cx="60" cy="60" r="5" class="hub"/></svg>`;
}

/** Mannschaft & Moral: Barometer, Stufen, Wirkung, Ein-Klick-Versorgung (Flaggschiff oder ganze Armada), Musterrolle */
function moraleHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const lv = moraleLevel(r.morale), idx = moraleIndex(r.morale);
  const fx = c.cmd.fx;
  const ladder = MORALE_LEVELS.map((m, i) => `<li class="${i === idx ? 'on' : i < idx ? 'past' : ''}"><b>${m.label}</b><small>ab ${m.min}</small><span>${m.k >= 1 ? '+' : '−'}${Math.round(Math.abs(m.k - 1) * 100)} %</span></li>`).join('');
  const offs = postedOfficers(r, c.tier);
  const k = c.cmd.costs(), q = c.cmd.healQuote('all');
  const flagCost = q.gold + k.renew, armadaCost = flagCost + (c.armadaRepair ?? 0);
  return `<section class="mo-top">
      <div class="mo-dial">${barometer(r.morale, idx)}<b class="fell">${lv.label}</b><small>${Math.round(r.morale)} / 100</small></div>
      <div class="mo-info">
        <ol class="cw-ladder">${ladder}</ol>
        <ul class="cw-stats wide">
          <li><span>Nachladen</span><b>${pct(1 / Math.max(0.01, fx.reloadK) - 1, 0)}</b></li>
          <li><span>Höchstfahrt</span><b>+${pct(fx.speedK - 1, 0)}</b></li>
          <li><span>Flicktempo</span><b>×${fx.repairK.toFixed(2).replace('.', ',')}</b></li>
          <li><span>Offiziere auf Posten</span><b>${offs.length} / ${postsOf(c.tier)}</b></li>
          <li><span>Besetzt an Bord</span><b>${c.cmd.crew.players} Spieler · ${c.cmd.crew.officers.length} Offiziere · ${c.cmd.crew.sailors.length} Matrosen</b></li>
        </ul>
        <p class="nx-mute">Moral steigt mit Siegen, Rum-Runden und dem Talent „Truppenpreis“ und sinkt mit Verlusten, offenen Posten und abgelaufenen Verträgen. Sie wirkt auf Nachladen und Flicken.</p>
      </div>
    </section>
    <section class="mo-supply">
      <h3 class="nx-h">Versorgung mit einem Klick <small>Heilen + alle Verträge verlängern</small></h3>
      <div class="nx-row wrap">
        <button class="nx-btn primary" data-a="supplyFlag" ${flagCost > 0 ? '' : 'disabled'}>Flaggschiff versorgen <small>${flagCost > 0 ? `${fmtInt(flagCost)} Gold${q.med ? ` · ${q.med} Verband/Rum` : ''}` : 'alles bestens'}</small></button>
        ${c.armadaShips ? `<button class="nx-btn" data-a="supplyArmada" ${armadaCost > 0 ? '' : 'disabled'}>Ganze Armada versorgen <small>${armadaCost > 0 ? `${fmtInt(armadaCost)} Gold · + ${c.armadaShips} Schiff${c.armadaShips === 1 ? '' : 'e'} reparieren` : 'alles bestens'}</small></button>` : ''}
      </div>
    </section>
    ${sailorBoard(c, r, c.harbor)}`;
}
