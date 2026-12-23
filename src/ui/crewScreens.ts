// Update 6.0 · Taverne „Ankerglück“ (Rekrutierungstisch, Musterung & Rum-Runde, Kaper-Münzen-Kontor) und Kartentisch der Kajüte (Offiziers-Stab,
// Mannschaft & Moral, Armada). Reine HTML-Ansichten aus den Bausteinen von `ui/nautical/` – die Fenster öffnet `Menus` (Rückrufe über data-a,
// Fokus, Esc), die Anordnung steht in `ui/css/crew.css`. Preise und Regeln kommen nur aus `CrewCommand`/`crewRules`.

import type { CrewCommand } from '../crew/crewCommand';
import type { PullResult } from '../crew/crewRules';
import {
  isVeteran, isWounded, moraleIndex, officerMaxHp, sailorMaxHp, moraleLevel, officerBonus, officerSkills, openSlots, postedOfficers, postsOf, sailorSlotsOf, sailorStateLabel,
  serving, mythicChance,
} from '../crew/crewRules';
import {
  COIN_SHOP, CREW_RARITIES, GACHA, MORALE_LEVELS, OFFICER_SKILLS, RAIL_ARCHETYPES, RARITY_INFO, ROLE_INFO, ROLE_PERK, TRINKET_SLOTS, TRINKET_SLOT_INFO,
  TRINKET_STAT_INFO, officerXpFor, rarityRank, CREW_ECON,
} from '../crew/crewData';
import { OFFICER_DEFS, officerDef } from '../crew/crewOfficers';
import type { CrewRarity, CrewRoster, Officer, Sailor, Trinket } from '../crew/crewTypes';
import { revealHtml } from './ceremony';
import { compassRose } from './nauticArt';
import { shipRiss } from './nautical/shipRiss';
import { shipArt } from './nautical/ships';
import { SHIP_CLASSES } from '../data/ships';
import { esc } from './dom';
import { fmtInt } from '../core/format';
import { bar, btn, chip, coin, cols, facts, glyph, heading, longWord, purse, seal, stars, tabs, tip, windowBody, type GlyphId } from './nautical/parts';
import { goodsArt } from './nautical/goods';
import { officerMedal, posterHtml, sailorMedal } from './nautical/people';
import { officerBio } from './nautical/officerBios';
import { socketOffersHtml } from './socketGearUi';
import type { SocketOffer } from '../gear600/drops';

export { startSealReveal, skipSealReveal } from './ceremony';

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
  /** fertiger Inhalt des Reiters „Armada & Expeditionen“ (`ui/armadaScreens.ts`) */
  armada?: string;
  /** 6.0: Auslage der Socket-Ausrüstung im Kaper-Münzen-Kontor */
  gear?: readonly SocketOffer[];
  /** gewählter Posten auf der Brücke (Klick-Zuteilung) */
  postSel?: number | null;
  /** aufgeschlagenes Dossier (uid des Offiziers); ohne Wahl der erste Offizier auf Posten */
  pick?: string | null;
  /** offener Schmuckplatz des Dossiers (0 … 2) */
  gem?: number | null;
  /** Reparaturkosten der ganzen Armada (Ein-Klick-Versorgung) */
  armadaRepair?: number;
  /** Flottenschiffe (für „Ganze Armada versorgen“) */
  armadaShips?: number;
}

const pct = (v: number, d = 0) => `${(v * 100).toFixed(d).replace('.', ',')} %`;
const minutes = (s: number) => `${Math.max(1, Math.ceil(s / 60))} min`;
const rar = (r: CrewRarity) => `<span class="cr-rar r-${r}">${RARITY_INFO[r].label}</span>`;

/** Geldbörse im Fensterkopf */
function crewPurse(c: CrewScreenCtx, r: CrewRoster): string {
  return purse(coin('gold', c.gold, 'Gold') + coin('letter', r.letters, 'Kaperbriefe', { tip: 'Goldene Kaperbriefe öffnen den Ruf nach den besten Seeleuten.' })
    + coin('coins', r.coins, 'Kaper-Münzen', { tip: 'Aus Duplikaten von Offizieren mit fünf Sternen. Einlösbar im Kontor der Taverne.' })
    + coin('bandage', r.bandages, 'Verbände', { low: r.bandages < 1 }) + coin('rum', r.rum, 'Rum', { low: r.rum < 1 }));
}

// ------------------------------------------------------------------ Taverne

export type TavernTab = 'ruf' | 'musterung' | 'kontor';

/** Quoten als geteilter Streifen mit Beschriftung */
function oddsStrip(o: Record<CrewRarity, number>): string {
  const list = CREW_RARITIES.filter((x) => o[x] > 0);
  return `<div class="tv-odds"><div class="tv-strip" aria-hidden="true">${list.map((x) => `<i class="r-${x}" style="flex:${Math.max(0.05, Math.sqrt(o[x])).toFixed(3)}"></i>`).join('')}</div>
    <ul>${list.map((x) => `<li class="r-${x}"><b>${pct(o[x], o[x] < 0.02 ? 1 : 0)}</b>${RARITY_INFO[x].label}</li>`).join('')}</ul></div>`;
}

/** Doppelter Zähler: Legendär X/40 und Mythisch X/90 (Markierung: Glückssträhne ab Brief 70) */
function pityBars(r: CrewRoster): string {
  const p = r.pity, P = GACHA.pity, soft = p.gold + 1 >= P.softFrom;
  const row = (label: string, n: number, max: number, tone: 'gilt' | 'myth', mark = 0) => `<div class="tv-pity ${tone}${soft && tone === 'myth' ? ' soft' : ''}"><span>${label}</span>
    <div>${bar(n / max, { tone, label })}${mark ? `<i class="tv-mark" style="--x:${(mark * 100).toFixed(1)}%"></i>` : ''}</div><b>${n}<small>/${max}</small></b></div>`;
  return `<div class="tv-pities">${row('Legendär', p.legend, P.legendAt, 'gilt')}${row('Mythisch', p.gold, P.mythicAt, 'myth', (P.softFrom - 1) / P.mythicAt)}
    <p>${soft ? `Glückssträhne! Der nächste Brief ist zu ${pct(mythicChance(p.gold + 1), 1)} Mythisch.` : `Ab Brief ${P.softFrom} steigt die Mythisch-Chance mit jedem Brief.`} Im Zehnerzug zählt jeder Brief einzeln.</p></div>`;
}

/** Drei Gäste als aufgefächerte Bildnisse (Silber-Ruf): welche Sorte Leute hier sitzt */
function guests(): string {
  const pick = (rr: CrewRarity, k: number) => { const l = OFFICER_DEFS.filter((d) => d.rarity === rr); return l[k % l.length]; };
  const list = [pick('selten', 1), pick('legendaer', 2), pick('episch', 6)];
  return `<div class="tv-guests">${list.map((d) => `<figure style="--wl:${longWord(d.name)}">${posterHtml(d)}<figcaption>${esc(d.name)}</figcaption></figure>`).join('')}</div>`;
}

function callTab(c: CrewScreenCtx, r: CrewRoster): string {
  const k = c.cmd.costs(), p = r.pity;
  const base1 = GACHA.silver.cost, was = (now: number, base: number) => (now < base ? `<s>${fmtInt(base)}</s> ` : '');
  const pay = (n: number) => {
    const letters = Math.min(r.letters, n), gold = (n - letters) * GACHA.gold.gold;
    return letters >= n ? `${n} Kaperbrief${n > 1 ? 'e' : ''}` : `${letters ? `${letters} Briefe + ` : ''}${fmtInt(gold)} Gold`;
  };
  const pull = (id: string, label: string, sub: string, gilt: boolean) => `<button class="nt-btn${gilt ? ' gilt' : ''} tv-pull" data-a="pull" data-id="${id}">${label}<small>${sub}</small></button>`;
  const wish = officerDef(p.wish ?? '') ?? officerDef(GACHA.wish.pool[0])!;
  const silver = `<section class="tv-offer silver nt-panel slate">
    <header>${seal('anchor', { wax: '#7f8a98', size: 'lg' })}<div><h3 class="tv-name">Silber-Ruf</h3><p>Ein Ruf durch die Schankstube, bezahlt mit Gold.</p></div></header>
    ${guests()}
    ${oddsStrip(GACHA.silver.odds)}
    ${k.silver1 < base1 ? `<p class="tv-deal">${chip('Truppenpreis – hohe Moral spricht sich herum', { tone: 'ok', dot: true })}</p>` : ''}
    <div class="tv-pulls">${pull('silber:1', '1 Runde rufen', `${was(k.silver1, base1)}${fmtInt(k.silver1)} Gold`, false)}${pull('silber:10', '10 Runden rufen', `${was(k.silver10, base1 * 10)}${fmtInt(k.silver10)} Gold · mind. Episch`, false)}</div>
    <p class="tv-fine">Mythische hören nur auf den Goldenen Kaperbrief. Der Silber-Ruf zählt nicht für dessen Garantie.</p>
  </section>`;
  const pool = GACHA.wish.pool.map((id) => {
    const d = officerDef(id)!, on = d.id === wish.id;
    return `<button class="tv-wish${on ? ' on' : ''}" data-a="wishM" data-id="${id}" aria-pressed="${on}"${tip(`${ROLE_INFO[d.role].label}\n${d.signature ? `${d.signature.name}: ${d.signature.desc}` : ''}`, d.name)}>${officerMedal(d, { size: 'sm' })}</button>`;
  }).join('');
  const gold = `<section class="tv-offer gold nt-panel rose">
    <div class="tv-poster r-mythisch">${posterHtml(wish, '', true)}
      <div class="tv-pcap"><span>Dein Wunsch-Kaperbrief</span><b>${esc(wish.name)}</b><small>${esc(ROLE_INFO[wish.role].label)}</small></div>
      <div class="tv-stamp${p.focus ? ' sure' : ''}">${seal(p.focus ? 'crown' : 'star', { wax: '#a3162a', size: 'lg' })}</div>
    </div>
    <div class="tv-goldside">
      <header><div><h3 class="tv-name">Goldener Kaperbrief</h3><p>Versiegelte Akten der besten Seeleute dieser Welt.</p></div></header>
      ${oddsStrip(GACHA.gold.odds)}
      ${pityBars(r)}
      <div class="tv-wishes"><div class="tv-wishrow" role="group" aria-label="Wunsch wählen">${pool}</div>
        <p class="tv-focus${p.focus ? ' sure' : ''}">${p.focus ? 'Nächster Mythischer: 100 % Wunsch garantiert!' : `Ein Mythischer ist zu ${pct(GACHA.wish.rate)} dein Wunsch. Sonst ist es der nächste ganz sicher.`}</p></div>
      ${wish.signature ? `<div class="tv-sig"><span class="nt-kicker">Einzigartige Fähigkeit</span><b>${esc(wish.signature.name)}</b><p>${esc(wish.signature.desc).replace(/ %/g, '\u00a0%')}</p><q>${esc(wish.quote)}</q></div>` : ''}
      <div class="tv-pulls">${pull('gold:1', '1 Akte öffnen', pay(1), true)}${pull('gold:10', '10 Akten öffnen', `${pay(10)} · mind. Episch`, true)}</div>
    </div>
  </section>`;
  return `<div class="tv-offers">${silver}${gold}</div>`;
}

const WARE: Record<'chest' | 'bandages' | 'rum', GlyphId> = { chest: 'chest', bandages: 'bandage', rum: 'rum' };
const WARE_PIC: Record<'chest' | 'bandages' | 'rum', string> = { chest: 'schmucktruhe', bandages: 'verband', rum: 'rum' };

function kontorTab(r: CrewRoster, wish: string, gear: readonly SocketOffer[] = []): string {
  const legends = OFFICER_DEFS.filter((d) => d.rarity === 'legendaer');
  const overflow = CREW_RARITIES.map((x) => `<li class="r-${x}">${seal('star', { wax: RARITY_INFO[x].wax, size: 'sm' })}<span>${RARITY_INFO[x].label}${GACHA.masterChest.includes(x) ? '<small>und eine Meister-Schmucktruhe</small>' : ''}</span><b>+${RARITY_INFO[x].coins}</b></li>`).join('');
  const wares = (['chest', 'bandages', 'rum'] as const).map((id) => {
    const w = COIN_SHOP[id], ok = r.coins >= w.coins;
    return `<button class="nt-card tv-ware" data-a="shop" data-id="${id}"${ok ? '' : ' disabled'}><span class="tv-ico">${goodsArt(WARE_PIC[id]) || glyph(WARE[id])}</span><b>${esc(w.label)}</b><small>${esc(w.desc)}</small><em>${glyph('coins')}${w.coins}</em></button>`;
  }).join('');
  const okW = r.coins >= COIN_SHOP.wish.coins;
  return cols('minmax(0, 0.8fr) minmax(0, 1.5fr)',
    `<article class="nt-sheet tv-ledger"><p class="nt-kicker">Aus dem Rechnungsbuch</p><h3 class="nt-title">Überlauf ab fünf Sternen</h3><p>Kommt ein Offizier mit ★5 noch einmal, zahlt das Kontor in Kaper-Münzen.</p><ul>${overflow}</ul>${seal('coins', { wax: '#8a5a22', size: 'lg' })}</article>`,
    `<div class="nt-stack"><div class="tv-wares">${wares}</div>${socketOffersHtml(gear, r.coins)}
      <section class="nt-panel tv-legend">${heading('Wunsch-Legendär', 'Ein Legendärer nach Wahl, als Duplikat ein Stern')}
        <div class="tv-lrow">${legends.map((d) => `<label class="tv-lpick"${tip(ROLE_INFO[d.role].label, d.name)}><input type="radio" name="wishL" value="${d.id}" data-input="wish"${d.id === wish ? ' checked' : ''}>${officerMedal(d, { size: 'md', role: d.role })}<span>${esc(d.name)}</span></label>`).join('')}</div>
        <button class="nt-btn gilt" data-a="shop" data-id="wish"${okW ? '' : ' disabled'}>Kaperbrief ausstellen<small>${COIN_SHOP.wish.coins} Kaper-Münzen${okW ? '' : ` · dir fehlen ${COIN_SHOP.wish.coins - r.coins}`}</small></button>
      </section></div>`);
}

/** Taverne Ankerglück; `reveal` = Ergebnis des letzten Zugs (Zeremonie über dem Fenster) */
export function tavernHtml(c: CrewScreenCtx, msg: string, reveal: PullResult[] | null, wish: string, tab: TavernTab = 'ruf'): string {
  const r = c.cmd.roster!, open = openSlots(r, c.tier);
  return windowBody({
    kicker: 'Kerzenlicht und Pfeifenrauch', title: 'Taverne Ankerglück', aside: crewPurse(c, r), msg,
    tabs: tabs([
      { id: 'ruf', label: 'Rekrutierungstisch', sub: 'Silber-Ruf und Goldener Kaperbrief' },
      { id: 'musterung', label: 'Matrosen-Musterung & Rum-Runde', sub: 'Anheuern, heilen, verlängern', badge: open > 0 ? open : undefined },
      { id: 'kontor', label: 'Kaper-Münzen-Kontor', sub: 'Truhen, Ausrüstung, Wunsch-Legendär' },
    ], tab, 'tvTab'),
    body: tab === 'musterung' ? sailorBoard(c, r, true) : tab === 'kontor' ? kontorTab(r, wish, c.gear) : callTab(c, r), bodyCls: `tv-${tab}`,
    foot: btn('Zum Kartentisch', 'table', { icon: 'map' }) + btn('Taverne verlassen', 'back', { tone: 'gilt', focus: true }),
  }) + (reveal ? revealHtml(reveal) : '');
}

// ------------------------------------------------------------------ Musterrolle

/** Veteranen-Kranz (Lorbeer) */
const WREATH = '<svg class="mr-vet" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 20C3 16 3 9 6 5M17 20c4-4 4-11 1-15"/><path class="lf" d="M5.5 16.5l-2-.5M4.6 13l-2-1M4.8 9.5l-1.6-1.6M18.5 16.5l2-.5M19.4 13l2-1M19.2 9.5l1.6-1.6"/></svg>';

/** Sanduhr des Vertrags: Füllung = verbleibende Tage */
function hourglass(days: number): string {
  const k = Math.max(0, Math.min(1, days / CREW_ECON.contractDays)), y = (13 - 9 * k).toFixed(1), b = 3.4 * (1 - k);
  return `<svg class="mr-glass${days <= 1 ? ' warn' : ''}" viewBox="0 0 16 24" aria-hidden="true"><path class="fr" d="M3 2h10M3 22h10M4 2c0 6 8 6 8 10s-8 4-8 10M12 2c0 6-8 6-8 10s8 4 8 10"/><path class="sand" d="M5 ${y} L11 ${y} L8 12Z"/><path class="sand" d="M8 ${(21 - 7 * (1 - k)).toFixed(1)} L${(8 - b).toFixed(1)} 21 L${(8 + b).toFixed(1)} 21Z"/></svg>`;
}

function sailorCard(c: CrewScreenCtx, s: Sailor, med: number): string {
  const k = c.cmd.costs(), max = sailorMaxHp(s), dead = s.state === 'gefallen', hurt = !dead && s.hp < max, vet = isVeteran(s), hp = Math.max(0, s.hp);
  const price = hurt ? k.healSailor(s.uid) : 0;
  return `<article class="mr-card${vet ? ' vet' : ''}${hurt ? ' hurt' : ''}${dead ? ' dead' : ''}">
    <span class="mr-face">${sailorMedal(s, { size: 'md', hurt: hurt && hp / max < 0.5 })}${vet ? WREATH : ''}</span>
    <div class="mr-who"><b>${esc(s.name)}</b><small>${vet ? 'Veteran' : 'Matrose'} · ${esc(sailorStateLabel(s, c.t))}</small>${bar(hp / max, { tone: 'auto', sm: true, label: 'Leben' })}<small class="nt-num">${Math.round(hp)} / ${max}</small></div>
    <div class="mr-time${s.contract <= 1 ? ' warn' : ''}"${tip(`Der Vertrag läuft noch ${s.contract} See-${s.contract === 1 ? 'Tag' : 'Tage'}.${vet ? '' : ' Die erste Verlängerung macht aus Matrosen Veteranen: +10 % und 130 Leben.'}`, 'Vertrag')}>${hourglass(s.contract)}<b>${s.contract}</b><small>${s.contract === 1 ? 'Tag' : 'Tage'}</small></div>
    <footer>${hurt ? `<button class="nt-btn sm red" data-a="healS" data-id="${s.uid}"${med > 0 && c.gold >= price ? '' : ' disabled'}${tip(`${fmtInt(price)} Gold und 1 Verband oder Rum. Ein neuer Matrose kostet ${fmtInt(k.hire)} Gold.`, 'Heilen')}><span class="nt-bi">${glyph('bandage')}${fmtInt(price)}</span></button>` : ''}
      <button class="nt-btn sm" data-a="renewS" data-id="${s.uid}"${c.gold >= k.renewOne ? '' : ' disabled'}${tip(`+${CREW_ECON.contractDays} See-Tage für ${fmtInt(k.renewOne)} Gold.`, 'Vertrag verlängern')}><span>Verlängern · ${fmtInt(k.renewOne)}</span></button></footer>
  </article>`;
}

/** Mannschaft je Schiffsklasse: sieben Risse mit Offiziers- und Matrosenplätzen, die eigene Klasse leuchtet (nur auf großen Bildschirmen, siehe crew.css) */
/** Plätze als Zeichenreihe: jeder Platz ein Zeichen, darunter die Zahl in Worten */
const seats = (g: GlyphId, n: number, one: string, many: string): string => `<span class="mr-seats ${g}"><i aria-hidden="true">${glyph(g).repeat(n)}</i>${n} ${n === 1 ? one : many}</span>`;

/** Tafel „Plätze je Schiffsklasse“ (nur in hohen Fenstern sichtbar) */
export function berthLadder(tier: number): string {
  return `<section class="mr-classes">${heading('Plätze je Schiffsklasse', 'Größere Schiffe tragen mehr Mannschaft')}<ol>${SHIP_CLASSES.map((x, i) => `<li class="${i === tier ? 'on' : i < tier ? 'past' : ''}"><b>${esc(x.n)}</b>${seats('person', sailorSlotsOf(i), 'Matrose', 'Matrosen')}${seats('star', postsOf(i), 'Offizier', 'Offiziere')}${shipArt({ cls: i })}</li>`).join('')}</ol></section>`;
}

/** Musterrolle: Befehle des Quartiermeisters als Tafeln, darunter jeder Matrose als Karte mit Bildnis, Leben und Vertrags-Sanduhr */
function sailorBoard(c: CrewScreenCtx, r: CrewRoster, hiring: boolean): string {
  const k = c.cmd.costs(), slots = sailorSlotsOf(c.tier), open = openSlots(r, c.tier), list = serving(r), med = r.bandages + r.rum;
  const fallen = r.sailors.filter((s) => s.state === 'gefallen');
  const act = (a: string, icon: GlyphId, label: string, sub: string, on: boolean, text: string, tone = '') =>
    `<button class="nt-card mr-act ${tone}" data-a="${a}"${on ? '' : ' disabled'}${tip(text, label)}><span>${glyph(icon)}</span><b>${label}</b><small>${sub}</small></button>`;
  const heal = [Math.round(k.hire * CREW_ECON.healK[0]), Math.round(k.hire * CREW_ECON.healK[1])];
  const acts = [
    hiring && act('hire', 'person', 'Anheuern', `${fmtInt(k.hire)} Gold`, open > 0, `Ein Matrose unterschreibt für ${CREW_ECON.contractDays} See-Tage.`),
    hiring && act('hireAll', 'flag', 'Alle Plätze besetzen', open > 0 ? `${open} frei · ${fmtInt(open * k.hire)} Gold` : 'voll besetzt', open > 0, 'Heuert an, bis jeder Platz besetzt oder das Gold aufgebraucht ist.'),
    act('heal', 'bandage', 'Angeschlagene heilen', k.heal > 0 ? `${fmtInt(k.heal)} Gold` : 'alle wohlauf', k.heal > 0, `Je Matrose ${fmtInt(heal[0])} bis ${fmtInt(heal[1])} Gold und 1 Verband oder Rum. Verbände und Rum an Bord: ${med}.`, 'red'),
    act('renew', 'hourglass', 'Verträge verlängern', k.renew > 0 ? `${fmtInt(k.renew)} Gold` : 'alle verlängert', k.renew > 0, `Jeder Vertrag +${CREW_ECON.contractDays} See-Tage. Einzeln ${fmtInt(k.renewOne)} Gold.`),
    hiring && act('medKit', 'chest', 'Medizinkiste', `${fmtInt(k.medKit)} Gold · +${CREW_ECON.medKit.n}`, c.gold >= k.medKit, `${CREW_ECON.medKit.n} Verbände für die Schiffsapotheke.`),
    act('rum', 'rum', 'Rum-Runde', `${fmtInt(k.rum)} Gold · +${CREW_ECON.rumMorale} Moral`, c.gold >= k.rum, 'Eine Runde für alle an Bord. Die Moral steigt sofort.', 'gilt'),
  ].filter(Boolean).join('');
  const free = Math.max(0, slots - list.filter((s) => s.state !== 'gefallen').length);
  const ghosts = Array.from({ length: Math.min(free, 4) }, () => `<article class="mr-card ghost"><span class="mr-face">${seal('anchor', { wax: '#3a2f25' })}</span><div class="mr-who"><b>Freier Platz</b><small>${hiring ? 'Hier fehlt noch jemand.' : 'Anheuern in jeder Hafentaverne'}</small></div></article>`).join('');
  return `<section class="mr-board"><div class="mr-acts">${acts}</div>
    ${heading('Musterrolle', `${list.length} von ${slots} Plätzen · ${c.shipName}`)}
    <div class="mr-grid">${list.map((s) => sailorCard(c, s, med)).join('')}${ghosts}</div>
    ${fallen.length ? `<p class="mr-lost">${glyph('anchor')} Auf See geblieben: ${fallen.map((x) => esc(x.name)).join(', ')}. Ihre Plätze bleiben leer, bis du neu anheuerst.</p>` : ''}
    ${berthLadder(c.tier)}
  </section>`;
}

// ------------------------------------------------------------------ Kartentisch

/** Kartentisch der Kajüte: drei Reiter */
export function crewTableHtml(c: CrewScreenCtx, tab: CrewTab, msg: string): string {
  const r = c.cmd.roster!;
  const hurt = r.officers.filter((o) => o.hp < officerMaxHp(o)).length + serving(r).filter((s) => s.state !== 'gefallen' && s.hp < sailorMaxHp(s)).length;
  return windowBody({
    kicker: `Kajüte der „${c.shipName}“`, title: 'Kartentisch', aside: crewPurse(c, r), msg,
    tabs: tabs([
      { id: 'stab', label: 'Offiziers-Stab', sub: 'Brücke, Dossiers, Schmuck' },
      { id: 'mannschaft', label: 'Mannschaft & Moral', sub: 'Barometer, Musterrolle, Versorgung', badge: hurt || undefined },
      { id: 'flotte', label: 'Armada & Expeditionen', sub: 'Schiffe, Fernfahrten, Belagerungen' },
    ], tab, 'tab'),
    body: tab === 'stab' ? staffHtml(c, r) : tab === 'mannschaft' ? moraleHtml(c, r) : c.armada ?? '', bodyCls: `ct-${tab}`,
    foot: (c.harbor ? btn('Zur Taverne', 'tavern', { icon: 'rum' }) : '') + btn('Zurück', 'back', { tone: 'gilt' }),
  });
}

/** Schriftfeld des Werft-Risses: Name, Klasse und Maße des eigenen Schiffs */
function rissPlate(tier: number, name: string): string {
  const s = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))], n = s.masts.length;
  return `<span class="st-plate"><b>${esc(name)}</b>${name === s.n ? '' : `<i>${esc(s.n)}</i>`}<small>${s.L} m · ${n === 1 ? 'ein Mast' : `${n} Masten`} · ${s.can} Kanonen je Seite</small></span>`;
}

/** Brücke des Schiffs: links der Werft-Riss mit nummerierten Posten an Deck, daneben die Posten als Medaillons, Messinglinien zwischen Nachbarn mit gemeinsamer Synergie */
function bridgeHtml(c: CrewScreenCtx, r: CrewRoster, n: number, cur: string | null): string {
  const posted = postedOfficers(r, c.tier), sel = c.postSel ?? null;
  const xs = Array.from({ length: n }, (_, i) => (n === 1 ? 0.5 : i / (n - 1)));
  const slots = xs.map((x, i) => {
    const p = posted.find((q) => q.post === i);
    return `<button class="st-slot${sel === i ? ' sel' : ''}${p ? ' full' : ''}${p && p.o.uid === cur ? ' cur' : ''}" data-a="stSlot" data-id="${i}" data-drop="${i}" style="--x:${x.toFixed(3)}" aria-pressed="${sel === i}" aria-label="Posten ${i + 1}${p ? `: ${esc(p.d.name)}` : ' frei'}">
      ${p ? officerMedal(p.d, { size: 'lg', stars: p.o.stars, level: p.o.level, role: p.d.role, wounded: isWounded(p.o, c.t) }) : '<span class="nt-medal lg empty"><span class="mp"><span class="init">+</span></span></span>'}
      <span class="st-cap"><small>Posten ${i + 1}</small><b>${p ? esc(p.d.name) : 'unbesetzt'}</b></span></button>`;
  }).join('');
  let lines = '';
  for (let i = 0; i + 1 < n; i++) {
    const a = posted.find((q) => q.post === i), b = posted.find((q) => q.post === i + 1);
    const k = a && b ? Math.min(RARITY_INFO[a.d.rarity].synergy, RARITY_INFO[b.d.rarity].synergy) : 0;
    lines += `<i class="st-link k${k}" style="--a:${xs[i].toFixed(3)};--b:${xs[i + 1].toFixed(3)}"${k ? tip(k > 1 ? 'Doppelte Synergie: beide Posten verstärken sich deutlich.' : 'Synergie: beide Posten verstärken sich.', 'Eingespielt') : ''}></i>`;
  }
  return `<section class="st-ship nt-panel slate${n > 3 ? ' many' : ''}" aria-label="Posten an Bord"><span class="st-rose" aria-hidden="true">${compassRose()}</span><span class="st-sil" aria-hidden="true">${shipRiss(c.tier, { plan: true, posts: n })}</span>${rissPlate(c.tier, c.shipName)}${lines}${slots}
    <p class="st-hint">${sel !== null ? `Posten ${sel + 1} gewählt: Wähle unten einen Offizier und setze ihn ein.` : 'Posten antippen und besetzen, oder ein Bildnis darauf ziehen.'}</p></section>`;
}

/** Offiziers-Stab: Brücke, Galerie aller Offiziere, rechts das aufgeschlagene Dossier */
function staffHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const n = postsOf(c.tier), at = (o: Officer) => { const p = r.posts.indexOf(o.uid); return p >= 0 && p < n ? p : -1; };
  const sorted = r.officers.slice().sort((a, b) => {
    const pa = at(a), pb = at(b);
    if ((pa >= 0) !== (pb >= 0)) return pa >= 0 ? -1 : 1;
    return rarityRank(officerDef(b.def)!.rarity) - rarityRank(officerDef(a.def)!.rarity) || b.level - a.level;
  });
  const pick = sorted.find((o) => o.uid === c.pick) ?? sorted[0] ?? null;
  const list = sorted.map((o) => {
    const d = officerDef(o.def)!, p = at(o), w = isWounded(o, c.t);
    return `<button class="st-off r-${d.rarity}${o === pick ? ' on' : ''}" data-a="stPick" data-id="${o.uid}" draggable="true" data-drag="${o.uid}" aria-pressed="${o === pick}">
      ${officerMedal(d, { size: 'md', stars: o.stars, level: o.level, wounded: w })}<b>${esc(d.name)}</b><small>${esc(ROLE_INFO[d.role].short)} · ${p >= 0 ? `Posten ${p + 1}` : o.ship ? 'Kapitän' : 'Reserve'}</small></button>`;
  }).join('');
  return `<div class="st-desk"><div class="st-left">${bridgeHtml(c, r, n, pick?.uid ?? null)}
      ${heading('Offiziere an Bord', `${r.officers.length} im Dienst · ${n} Posten auf diesem Schiff`)}
      <div class="st-gal">${list || '<p class="nt-mute">Noch kein Offizier. In der Taverne warten versiegelte Kaperbriefe.</p>'}</div>
      <p class="nt-mute">Offiziere sind unsterblich. Werden sie schwer verwundet, ruht ihr Bonus ${minutes(CREW_ECON.officerWound[0])} bis ${minutes(CREW_ECON.officerWound[1])}.${r.trinkets.length ? '' : ' Schmuck fällt bei Feindschiffen und Bossen, Truhen gibt es im Kaper-Münzen-Kontor.'}</p></div>
    ${pick ? dossierHtml(c, r, pick, n) : ''}</div>`;
}

const GEM: Record<string, string> = {
  amulett: '<path d="M6 3c0 6 2 9 6 10 4-1 6-4 6-10" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m12 11 4 4-4 7-4-7Z"/>',
  siegelring: '<path d="M12 9a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm0 2.4a4.1 4.1 0 1 0 0 8.2 4.1 4.1 0 0 0 0-8.2Z" fill-rule="evenodd"/><path d="M8 2h8l2 3.5-6 5-6-5Z"/>',
  talisman: '<path d="M12 2 14.2 8.5 21 9l-5.3 4.2L17.5 20 12 16.2 6.5 20l1.8-6.8L3 9l6.8-.5Z"/><circle cx="12" cy="11.6" r="2.2" fill="#120c08"/>',
};
const gemIcon = (slot: string) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${GEM[slot] ?? ''}</svg>`;

/** Schmuck-Dreieck; ein Klick auf einen Platz öffnet darunter die passenden Stücke */
function gemsHtml(c: CrewScreenCtx, r: CrewRoster, o: Officer): string {
  const node = TRINKET_SLOTS.map((slot, i) => {
    const t = r.trinkets.find((x) => x.uid === o.trinkets[i]) ?? null;
    return `<button class="tri-node n${i}${t ? ` set r-${t.rarity}` : ''}${c.gem === i ? ' on' : ''}" data-a="stGem" data-id="${i}" aria-expanded="${c.gem === i}"${tip(t ? trinketLabel(t) : 'Leerer Platz: antippen und ein Stück wählen.', TRINKET_SLOT_INFO[slot].label)}>${gemIcon(slot)}<small>${t ? `${TRINKET_STAT_INFO[t.stat].sign < 0 ? '−' : '+'}${Math.round(t.value * 100)} %` : TRINKET_SLOT_INFO[slot].label}</small></button>`;
  }).join('');
  let box = '';
  if (c.gem !== null && c.gem !== undefined && TRINKET_SLOTS[c.gem]) {
    const i = c.gem, slot = TRINKET_SLOTS[i], cur = o.trinkets[i];
    const own = r.trinkets.filter((t) => t.slot === slot && (t.uid === cur || !r.officers.some((x) => x.trinkets.includes(t.uid))));
    const opt = (v: string, html: string, on: boolean, cls = '') => `<label class="tri-opt ${cls}"><input type="radio" name="gem" value="${v}" data-input="equip" data-id="${o.uid}:${i}"${on ? ' checked' : ''}>${html}</label>`;
    box = `<div class="tri-box">${own.length ? own.map((t) => opt(t.uid, `${gemIcon(slot)}<span>${esc(t.name)}<small>${esc(trinketLabel(t).split(' · ')[1])}</small></span>`, t.uid === cur, `r-${t.rarity}`)).join('') + (cur ? opt('', '<span>Ablegen</span>', false) : '') : `<p class="nt-mute">Kein freies Stück dieser Art. ${TRINKET_SLOT_INFO[slot].label} fallen bei Feindschiffen und Bossen.</p>`}</div>`;
  }
  return `<div class="tri" aria-label="Schmuck: Amulett, Siegelring, Talisman"><svg class="tri-lines" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true"><path d="M50 14 16 47h68Z"/></svg>${node}</div>${box}`;
}

/** Aufgeschlagenes Dossier: Bildnis, Lebenslauf, Werte, Fähigkeiten, Schmuck, Erfahrung, Heilung, Posten */
function dossierHtml(c: CrewScreenCtx, r: CrewRoster, o: Officer, posts: number): string {
  const d = officerDef(o.def)!, ri = RARITY_INFO[d.rarity], p = r.posts.indexOf(o.uid), onPost = p >= 0 && p < posts;
  const sel = c.postSel ?? null, k = c.cmd.costs(), wounded = isWounded(o, c.t), max = officerMaxHp(o), need = officerXpFor(o.level), top = o.level >= ri.cap;
  const skills = officerSkills(d).map((id) => OFFICER_SKILLS[id]).filter(Boolean);
  const cure = `${fmtInt(k.healOfficer(o.uid))} Gold und 1 ${r.bandages > 0 ? 'Verband' : 'Rum'}${k.doctor < 1 ? ' · Arzt halbiert' : ''}`;
  const skill = (name: string, desc: string, cls = '', cd = 0) => `<li class="${cls}"><b>${esc(name)}</b>${cd ? `<small>alle ${cd} s</small>` : ''}<span>${esc(desc)}</span></li>`;
  const act = o.ship ? '' : sel !== null && r.posts[sel] !== o.uid ? btn(`Auf Posten ${sel + 1} setzen`, 'stAssign', { id: o.uid, tone: 'gilt', wide: true })
    : onPost ? btn('Vom Posten nehmen', 'stClear', { id: String(p), wide: true }) : '<p class="nt-mute">Wähle oben einen Posten, um diesen Offizier einzusetzen.</p>';
  return `<aside class="ds nt-panel r-${d.rarity}" aria-label="Dossier ${esc(d.name)}">
    <div class="ds-top">${posterHtml(d, '', true)}<div class="ds-cap">${rar(d.rarity)}<h3>${esc(d.name)}</h3><p>${esc(ROLE_INFO[d.role].label)}</p>${stars(o.stars)}</div>${onPost ? `<span class="ds-post">Posten ${p + 1}</span>` : ''}</div>
    <q>${esc(d.quote)}</q>
    <p class="ds-bio">${esc(officerBio(d))}</p>
    <div class="ds-bars"><div><span>Stufe ${o.level}<small> von ${ri.cap}</small></span>${bar(top ? 1 : o.xp / need, { tone: 'gilt', label: 'Erfahrung', text: top ? 'Meister' : `${fmtInt(Math.round(o.xp))} / ${fmtInt(need)}` })}</div>
      <div><span>Leben</span>${bar(o.hp / max, { tone: 'auto', label: 'Leben', text: `${Math.round(o.hp)} / ${max}` })}</div></div>
    ${wounded ? `<p class="ds-wound">Schwer verwundet, noch ${minutes(o.woundedUntil - c.t)}</p>` : ''}
    ${wounded || o.hp < max ? btn(wounded ? 'Sofort heilen' : 'Wunden verbinden', 'healO', { id: o.uid, tone: 'red', wide: true, sub: cure, icon: 'bandage', disabled: r.bandages + r.rum < 1 }) : ''}
    ${facts([[esc(ROLE_INFO[d.role].stat), `+${pct(officerBonus(r, o), 1)}`], ...(ri.synergy ? [['Posten-Synergie', ri.synergy === 2 ? 'doppelt' : 'einfach'] as const] : []), ...(ri.aura ? [['Schiffs-Aura', esc(RAIL_ARCHETYPES[d.archetype].label)] as const] : [])])}
    <ul class="ds-skills">${d.signature ? skill(d.signature.name, d.signature.desc, 'sig') : ''}${skills.map((x) => skill(x.name, x.desc, '', x.cd)).join('')}${d.rarity === 'gewoehnlich' ? skill('Handwerk', ROLE_PERK[d.role]) : ''}</ul>
    ${heading('Schmuck')}${gemsHtml(c, r, o)}
    <div class="ds-act">${act}</div>
  </aside>`;
}

function trinketLabel(t: Trinket): string {
  const s = TRINKET_STAT_INFO[t.stat];
  return `${t.name} · ${s.sign < 0 ? '−' : '+'}${Math.round(t.value * 100)} % ${s.label}`;
}

/** Moral als Schiffsbarometer: Halbkreis mit fünf Feldern, Messingnadel 0 … 100 */
export function barometer(morale: number, idx: number): string {
  const ang = -90 + (Math.max(0, Math.min(100, morale)) / 100) * 180;
  const pt = (a: number, rr: number) => `${(60 + Math.cos(a) * rr).toFixed(1)} ${(60 + Math.sin(a) * rr).toFixed(1)}`;
  let seg = '', tick = '';
  for (let i = 0; i < 5; i++) {
    const a0 = Math.PI * (1 + i / 5) + 0.02, a1 = Math.PI * (1 + (i + 1) / 5) - 0.02;
    seg += `<path class="seg s${i}${i === idx ? ' on' : ''}" d="M${pt(a0, 51)} A51 51 0 0 1 ${pt(a1, 51)} L${pt(a1, 38)} A38 38 0 0 0 ${pt(a0, 38)}Z"/>`;
  }
  for (let i = 0; i <= 20; i++) { const a = Math.PI * (1 + i / 20); tick += `M${pt(a, 36)} L${pt(a, i % 4 ? 34 : 31)}`; }
  return `<svg class="mo-baro" viewBox="0 0 120 70" role="img" aria-label="Moral ${Math.round(morale)} von 100"><path class="ring" d="M5 60a55 55 0 0 1 110 0"/>${seg}<path class="tick" d="${tick}"/>
    <g class="needle" style="transform:rotate(${ang.toFixed(1)}deg)"><path d="M60 12 62.6 58h-5.2Z"/><path d="M60 20 57.5 26 60 32 62.5 26Z"/></g><circle cx="60" cy="60" r="5.5" class="hub"/></svg>`;
}

/** Mannschaft & Moral: Barometer, Stufen und Wirkung, Ein-Klick-Versorgung für Flaggschiff oder Armada, Musterrolle */
function moraleHtml(c: CrewScreenCtx, r: CrewRoster): string {
  const lv = moraleLevel(r.morale), idx = moraleIndex(r.morale), fx = c.cmd.fx, k = c.cmd.costs(), q = c.cmd.healQuote('all');
  const flag = q.gold + k.renew, armada = flag + (c.armadaRepair ?? 0);
  const ladder = MORALE_LEVELS.map((m, i) => `<li class="${i === idx ? 'on' : i < idx ? 'past' : ''}"><i></i><b>${m.label}</b><small>${m.k >= 1 ? '+' : '−'}${Math.round(Math.abs(m.k - 1) * 100)} %</small></li>`).join('');
  const supply = (a: string, icon: GlyphId, label: string, sub: string, on: boolean) => `<button class="nt-card mo-sup" data-a="${a}"${on ? '' : ' disabled'}>${seal(icon, { wax: on ? '#a3162a' : '#4a3a2c' })}<span><b>${label}</b><small>${sub}</small></span></button>`;
  return `<div class="mo-top"><section class="mo-dial nt-panel">${barometer(r.morale, idx)}<b>${lv.label}</b><small>${Math.round(r.morale)} von 100</small></section>
    <section class="mo-info nt-panel slate"><ol class="mo-ladder">${ladder}</ol>${facts([
    ['Nachladen', `+${pct(1 / Math.max(0.01, fx.reloadK) - 1)}`], ['Höchstfahrt', `+${pct(fx.speedK - 1)}`], ['Flicktempo', `×${fx.repairK.toFixed(2).replace('.', ',')}`],
    ['Offiziere auf Posten', `${postedOfficers(r, c.tier).length} / ${postsOf(c.tier)}`], ['An Bord', `${c.cmd.crew.officers.length} ${c.cmd.crew.officers.length === 1 ? 'Offizier' : 'Offiziere'} · ${c.cmd.crew.sailors.length} ${c.cmd.crew.sailors.length === 1 ? 'Matrose' : 'Matrosen'}`]])}
      <p class="nt-mute">Siege, Rum-Runden und besetzte Posten heben die Moral. Verluste, leere Posten und abgelaufene Verträge drücken sie.</p></section>
    <section class="mo-supply nt-panel">${heading('Versorgung mit einem Klick')}
      ${supply('supplyFlag', 'anchor', 'Flaggschiff versorgen', flag > 0 ? `Heilen und verlängern · ${fmtInt(flag)} Gold${q.med ? ` · ${q.med} Verband/Rum` : ''}` : 'Alle wohlauf, alle unter Vertrag', flag > 0)}
      ${c.armadaShips ? supply('supplyArmada', 'ship', 'Ganze Armada versorgen', armada > 0 ? `${fmtInt(armada)} Gold · dazu ${c.armadaShips} Schiff${c.armadaShips === 1 ? '' : 'e'} reparieren` : 'Jedes Schiff ist seeklar', armada > 0) : ''}</section></div>
    ${sailorBoard(c, r, c.harbor)}`;
}

/** Wachssiegel mit Monogramm in Seltenheitsfarbe (Enter-Übersicht) */
export const waxSeal = (rr: CrewRarity, letter: string, size: '' | 'sm' | 'lg' = ''): string => seal(letter, { wax: RARITY_INFO[rr].wax, size: size || undefined });
