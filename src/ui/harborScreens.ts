// Etappe 5.0b, neu komponiert in 6.0 · Der Hafenmeister im Holzstand am Hauptsteg. „Flottenschiff kaufen“: links der Kaufbrief mit Taufe
// (immer Schaluppe 1/1/1), rechts die Reede mit sieben Liegeplätzen. „Werft“: links die Reede als Liste, rechts das gewählte Schiff auf dem Reißbrett
// (Bergen, Reparieren, Ausbau 1/1/1 → 5/5/5, Aufstieg bis Leviathan, verlustfreier Tausch des Flaggschiffs, Verkauf). Reine HTML-Bausteine
// (`ui/nautical/*`, `ui/css/crew.css`); die Daten liefert `FleetCommand`, die Fenster öffnet `Menus.showHarborMaster`.

import type { FleetCommand, ShipCard } from '../fleet/fleetCommand';
import { ARMADA_MAX, BUY_PRICES, CLASS_LABEL, NAME_MAX } from '../fleet/fleetData';
import { BRANCH_LABEL, type EvoBranch } from '../data/shipEvolution';
import { GOODS } from '../data/economy';
import { fmtInt } from '../core/format';
import { esc } from './dom';
import { officerDef } from '../crew/crewOfficers';
import { bar, btn, coin, glyph, heading, purse, seal, tabs, windowBody, type GlyphId } from './nautical/parts';
import { castMedal } from './nautical/cast';
import { officerMedal } from './nautical/people';
import { mmss, notches, shipArt, statusChip } from './nautical/ships';

export { mmss };
export type HarborTab = 'buy' | 'werft';

export interface HarborCtx {
  fleet: FleetCommand;
  /** gewählte Karte in der Werft (uid oder 'flag') */
  sel: string | null;
  /** Taufname im Eingabefeld */
  name: string;
  /** Verkauf wartet auf Bestätigung (uid) */
  sellAsk: string | null;
  msg: string;
}

const goodName = (id: string) => GOODS.find((g) => g.id === id)?.n ?? id;
const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Schiff an seinem Liegeplatz: Silhouette auf dem Wasser, Name, Klasse, Rumpf, Kapitän */
export function shipMini(s: ShipCard, opts: { act?: string; on?: boolean; berth?: string } = {}): string {
  const capD = s.captain ? officerDef(s.captain.def) : null, tag = opts.act ? 'button' : 'div';
  const act = opts.act ? ` data-a="${opts.act}" data-id="${esc(s.uid)}" aria-pressed="${!!opts.on}"` : '';
  return `<${tag} class="nt-card hb-berth st-${s.status}${opts.on ? ' on' : ''}"${act}>
    ${shipArt(s)}${opts.berth ? `<span class="hb-no">${opts.berth}</span>` : ''}
    ${capD ? officerMedal(capD, { size: 'sm', wounded: s.captain?.wounded, cls: 'hb-cap' }) : ''}
    <span class="hb-nm"><b>${esc(s.name)}</b><small>${esc(s.clsName)} · ${s.evoText}</small></span>
    ${bar(s.hp, { tone: 'auto', sm: true, label: `Rumpf ${pct(s.hp)}` })}${statusChip(s)}</${tag}>`;
}

// ------------------------------------------------------------------ Kaufen

function deed(c: HarborCtx): string {
  const h = c.fleet.harbor(), n = h.cards.length;
  if (n >= ARMADA_MAX) return `<article class="nt-sheet hb-deed done"><p class="nt-kicker">Hafenkontor Ankerglück</p><h3 class="nt-title">Alle Liegeplätze belegt</h3><p>Sechs Flottenschiffe und dein Flaggschiff: Mehr Platz hat der Hafen nicht. Baue deine Schiffe in der Werft aus.</p>${seal('crown', { size: 'xl' })}</article>`;
  const price = BUY_PRICES[n], can = h.gold >= price;
  return `<article class="nt-sheet hb-deed"><p class="nt-kicker">Kaufbrief · Liegeplatz ${n + 1}</p><h3 class="nt-title">Eine neue Schaluppe</h3>
    ${shipArt({ cls: 0, evo: { cannonTier: 1 } }, { cls: 'ink' })}
    <p>Sie läuft mit Ausbau 1/1/1 vom Stapel. Ausbau und Aufstieg übernimmt die Werft nebenan, Kapitän und Matrosen bekommt sie am Kartentisch.</p>
    <label class="hb-name"><span>Ich taufe dich auf den Namen</span><input class="hb-quill" type="text" maxlength="${NAME_MAX}" value="${esc(c.name)}" data-input="hmName" placeholder="Name des Schiffs" aria-label="Taufname des neuen Schiffs" spellcheck="false" autocomplete="off"></label>
    <div class="hb-sign">${btn('Name vorschlagen', 'hmDice', { icon: 'dice' })}<button class="nt-btn gilt" data-a="hmBuy"${can ? '' : ' disabled'}>Kaufen &amp; taufen<small>${can ? `${fmtInt(price)} Gold` : `Es fehlen ${fmtInt(price - h.gold)} Gold`}</small></button></div>
    ${seal('anchor', { size: 'xl' })}</article>`;
}

function buyTab(c: HarborCtx): string {
  const h = c.fleet.harbor();
  const spots = Array.from({ length: ARMADA_MAX }, (_, i) => {
    const s = h.cards[i];
    if (s) return shipMini(s, { berth: String(i + 1) });
    const next = i === h.cards.length;
    return `<div class="hb-berth free${next ? ' next' : ''}"><span class="hb-no">${i + 1}</span>${glyph(next ? 'anchor' : 'lock')}<b>${next ? 'Hier legt sie an' : 'Noch gesperrt'}</b><small>${next ? 'Unterschreibe den Kaufbrief' : `${fmtInt(BUY_PRICES[i])} Gold, sobald Platz ${i} belegt ist`}</small></div>`;
  }).join('');
  return `<div class="hb-buy">${deed(c)}<section class="nt-panel slate hb-roads">${heading('Die Reede', `${h.cards.length} von ${ARMADA_MAX} Liegeplätzen belegt`)}
    ${h.flag ? `<div class="hb-flag">${shipMini(h.flag, { berth: glyph('flag') })}</div>` : ''}<div class="hb-pier" aria-hidden="true"></div><div class="hb-berths">${spots}</div></section></div>`;
}

// ------------------------------------------------------------------ Werft

const EVO_GLYPH: Record<EvoBranch, GlyphId> = { hull: 'shield', sail: 'flag', cannon: 'cannon' };

function evoCards(c: HarborCtx, s: ShipCard): string {
  const cards = c.fleet.upgradeInfo(s.uid).map((u) => {
    const lab = BRANCH_LABEL[u.branch as EvoBranch], max = !u.next, matOk = !u.mat || u.mat.have >= u.mat.n;
    const dis = s.locked || max || !!u.gate || !matOk;
    return `<div class="nt-card hb-evo${max ? ' max' : ''}"><span class="ic">${glyph(EVO_GLYPH[u.branch as EvoBranch])}</span><b>${esc(lab.n)}</b>${notches(u.tier, lab.n)}
      ${max ? '<p class="ok">Höchste Stufe</p>' : `<p><span>${fmtInt(u.gold)} Gold</span>${u.mat ? `<span class="${matOk ? '' : 'short'}">${u.mat.n} ${esc(goodName(u.mat.good))} <small>(${u.mat.have} an Bord)</small></span>` : ''}${u.gate ? `<span class="short">${esc(u.gate)}</span>` : ''}</p>
      <button class="nt-btn sm" data-a="hmUp" data-id="${esc(s.uid)}:${u.branch}"${dis ? ' disabled' : ''}>Auf Stufe ${u.next}</button>`}</div>`;
  }).join('');
  return `${heading('Ausbau', 'Rumpf, Segel und Kanonen, jeder Zweig bis Stufe 5')}<div class="hb-evos">${cards}</div>`;
}

function detail(c: HarborCtx, s: ShipCard): string {
  const flag = s.uid === 'flag', wrecked = s.status === 'wrecked', gold = c.fleet.harbor().gold, uid = esc(s.uid);
  const capD = s.captain ? officerDef(s.captain.def) : null;
  const repair = s.repair > 0
    ? `<button class="nt-btn${wrecked ? ' gilt' : ''}" data-a="hmRepair" data-id="${uid}"${s.locked || gold < s.repair ? ' disabled' : ''}>${wrecked ? 'Bergen &amp; instandsetzen' : 'Rumpf flicken'}<small>${fmtInt(s.repair)} Gold</small></button>`
    : flag ? '' : `<span class="hb-fit">${glyph('check')} Rumpf in bestem Zustand</span>`;
  const board = `<section class="nt-panel slate hb-board">${shipArt(s, { cls: 'big', title: `${s.clsName} ${s.name}` })}
    <div class="hb-plate"><h3>${esc(s.name)}</h3><p>${esc(s.clsName)} · Ausbau ${s.evoText}</p><div class="hb-hull">${bar(s.hp, { tone: 'auto', label: 'Rumpf', text: `Rumpf ${pct(s.hp)}` })}</div>${statusChip(s)}</div>
    ${capD ? `<div class="hb-master">${officerMedal(capD, { size: 'lg', stars: s.captain!.stars, level: s.captain!.level, wounded: s.captain!.wounded })}<small>Kapitän</small></div>` : ''}
    ${repair ? `<div class="hb-fix">${repair}</div>` : ''}</section>`;
  const lock = s.locked && s.exp ? `<p class="hb-away">${glyph('hourglass')} Auf Expedition (${esc(s.exp.name)}). Werft, Tausch und Verkauf ruhen, Rückkehr in ${mmss(s.exp.left)}.</p>` : '';
  if (flag) {
    return `${board}<section class="nt-panel hb-flagnote">${heading('Dein Flaggschiff')}<p>Klassen, Stufen und Zier deines Flaggschiffs baut Meister Jasper in der großen Werft. Hier kannst du ein Flottenschiff zum Flaggschiff machen; überzählige Crew wartet dann ohne Verlust in der Kajüte.</p>${btn('Zur großen Werft', 'hmYard', { tone: 'gilt', icon: 'hammer' })}</section>`;
  }
  const p = c.fleet.promoteInfo(s.uid);
  const promo = p
    ? `<section class="nt-panel hb-promo">${heading('Klassen-Aufstieg', 'Die Ausbaustufen bleiben erhalten')}<div class="hb-step">${shipArt(s, { cls: 'now' })}${glyph('arrow', 'to')}${shipArt({ cls: s.cls + 1, evo: s.evo }, { cls: 'next' })}
        <div><b>${esc(s.clsName)} wird ${esc(p.to)}</b><p><span class="${gold >= p.gold ? '' : 'short'}">${fmtInt(p.gold)} Gold</span><span class="${p.have >= p.wood ? '' : 'short'}">${p.wood} Hartholz <small>(${p.have} an Bord)</small></span></p>
        <button class="nt-btn gilt" data-a="hmPromote" data-id="${uid}"${s.locked || p.have < p.wood || gold < p.gold ? ' disabled' : ''}>Aufsteigen lassen</button></div></div></section>`
    : `<section class="nt-panel hb-promo">${heading('Klassen-Aufstieg')}<p>Größer als ein Leviathan baut niemand auf diesen Meeren.</p></section>`;
  const ask = c.sellAsk === s.uid;
  return `${board}${lock}${evoCards(c, s)}${promo}<div class="hb-last">
      ${btn('Zum Flaggschiff machen', 'hmSwap', { id: s.uid, icon: 'crown', disabled: s.locked, sub: 'Crew zieht verlustfrei in die Reserve' })}
      ${ask ? `${btn('Wirklich verkaufen', 'hmSellYes', { id: s.uid, tone: 'red', sub: `${fmtInt(s.sell)} Gold` })}${btn('Behalten', 'hmSellNo')}` : btn('Verkaufen', 'hmSell', { id: s.uid, disabled: s.locked, sub: `${fmtInt(s.sell)} Gold` })}</div>`;
}

function yardTab(c: HarborCtx): string {
  const h = c.fleet.harbor(), all = [...(h.flag ? [h.flag] : []), ...h.cards];
  const sel = all.find((s) => s.uid === c.sel) ?? h.cards[0] ?? h.flag ?? null;
  const due = h.cards.filter((s) => s.repair > 0 && !s.locked).reduce((n, s) => n + s.repair, 0);
  return `<div class="hb-yard"><nav class="hb-list" aria-label="Schiffe">${all.map((s) => shipMini(s, { act: 'hmSel', on: s === sel, berth: s.status === 'flag' ? glyph('flag') : String(h.cards.indexOf(s) + 1) })).join('')}
      ${btn('Alle Schiffe reparieren', 'hmRepairAll', { wide: true, icon: 'hammer', disabled: due <= 0, sub: due > 0 ? `${fmtInt(due)} Gold` : 'Nichts zu flicken' })}</nav>
    <div class="hb-detail">${sel ? detail(c, sel) : `<p class="nt-mute">Kaufe zuerst ein Flottenschiff.</p>`}</div></div>`;
}

/** Ganzes Fenster des Hafenmeisters */
export function harborHtml(c: HarborCtx, tab: HarborTab): string {
  const h = c.fleet.harbor(), wrecks = h.cards.filter((s) => s.status === 'wrecked').length;
  return windowBody({
    mark: castMedal('hafenmeister', 'lg'), kicker: 'Kontor am Hauptsteg', title: 'Hafenmeister', msg: c.msg,
    aside: purse(coin('gold', fmtInt(h.gold), 'Gold') + coin('plank', fmtInt(h.wood), 'Hartholz', { low: h.wood < 1 }) + coin('ship', `${h.owned}/${ARMADA_MAX}`, 'Armada')),
    tabs: tabs([
      { id: 'buy', label: 'Flottenschiff kaufen', sub: 'Kaufbrief, Taufe, Liegeplätze' },
      { id: 'werft', label: 'Werft & Klassen-Aufstieg', sub: 'Bergen, ausbauen, tauschen', badge: wrecks || undefined },
    ], tab, 'hmTab'),
    body: tab === 'buy' ? buyTab(c) : yardTab(c), bodyCls: `hb-${tab}-tab`,
    foot: btn('Armada am Kartentisch', 'hmTable', { icon: 'map' }) + btn('Ablegen', 'back', { tone: 'gilt' }),
  });
}

/** Klassennamen für Meldungen */
export const harborClassName = (cls: number) => CLASS_LABEL[Math.max(0, Math.min(6, cls))];
