// Etappe 5.0b · Der Hafenmeister im Holzstand am Hauptsteg: „Flottenschiff kaufen“ (sechs Liegeplätze, Taufe beim Kauf, immer Schaluppe
// 1/1/1) und „Werft, Ausbau & Klassen-Aufstieg“ (Bergen, Reparieren, Ausbau 1/1/1 → 5/5/5, Aufstieg bis Leviathan, verlustfreier Tausch des
// Flaggschiffs, Verkauf). Reine HTML-Bausteine im Nautik-Design (`ui/css/crew.css`); die Daten liefert `FleetCommand`, die Fenster öffnet
// `Menus.showHarborMaster`. Schiffe auf Expedition sind für Werft, Tausch und Verkauf gesperrt.

import type { FleetCommand, ShipCard } from '../fleet/fleetCommand';
import { ARMADA_MAX, BUY_PRICES, CLASS_LABEL, NAME_MAX } from '../fleet/fleetData';
import { BRANCH_LABEL, type EvoBranch } from '../data/shipEvolution';
import { GOODS } from '../data/economy';
import { fmtInt } from '../core/format';
import { esc } from './dom';
import { compassRose, hullBar, shipSilhouette, statusSeal, tierPips } from './nauticArt';
import { medallionHtml } from './portraitMedallion';
import { officerDef } from '../crew/crewOfficers';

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
export const mmss = (ms: number): string => { const s = Math.max(0, Math.ceil(ms / 1000)); const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m}:${String(s % 60).padStart(2, '0')} min`; };

/** Kopf: Emblem, Titel, Vorräte als Messing-Plaketten */
function head(gold: number, wood: number, owned: number): string {
  return `<header class="nx-head">
    <div class="nx-title"><span class="nx-emblem" aria-hidden="true">${compassRose('nx-rose sm')}</span>
      <div><h2 class="fell">Hafenmeister</h2><p class="cw-sub">Kontor am Hauptsteg · Flotte &amp; Werft</p></div></div>
    <div class="nx-purse">
      <span class="nx-plaque"><small>Gold</small><b>${fmtInt(gold)}</b></span>
      <span class="nx-plaque"><small>Hartholz</small><b>${fmtInt(wood)}</b></span>
      <span class="nx-plaque"><small>Armada</small><b>${owned}/${ARMADA_MAX}</b></span>
    </div>
  </header>`;
}

function tabs(tab: HarborTab): string {
  const t = (id: HarborTab, label: string, sub: string) => `<button class="nx-tab${tab === id ? ' on' : ''}" data-a="hmTab" data-id="${id}" aria-pressed="${tab === id}"><b>${label}</b><small>${sub}</small></button>`;
  return `<nav class="nx-tabs" aria-label="Hafenmeister">${t('buy', 'Flottenschiff kaufen', 'Sechs Liegeplätze')}${t('werft', 'Werft, Ausbau &amp; Klassen-Aufstieg', 'Bergen · Ausbau · Aufstieg · Tausch')}</nav>`;
}

/** Kurze Schiffskarte (Liegeplatz, Werft-Liste) */
export function shipMini(s: ShipCard, opts: { act?: string; on?: boolean } = {}): string {
  const capD = s.captain ? officerDef(s.captain.def) : null;
  const tag = opts.act ? 'button' : 'div';
  const act = opts.act ? ` data-a="${opts.act}" data-id="${esc(s.uid)}" aria-pressed="${!!opts.on}"` : '';
  return `<${tag} class="nx-shipcard st-${s.status}${opts.on ? ' on' : ''}"${act}>
    <span class="sil">${shipSilhouette(s.cls, { ports: Math.round(s.evo.cannonTier * 1.6) })}</span>
    <span class="nm"><b>${esc(s.name)}</b><small>${esc(s.clsName)} · ${s.evoText}</small></span>
    ${statusSeal(s.status, s.statusLabel)}
    <span class="hp">${hullBar(s.hp)}<small>${Math.round(s.hp * 100)} %</small></span>
    ${capD ? `<span class="cap">${medallionHtml(capD, { size: 'sm', stars: 0, wounded: s.captain?.wounded })}</span>` : ''}
  </${tag}>`;
}

// ------------------------------------------------------------------ Kaufen

function buyTab(c: HarborCtx): string {
  const h = c.fleet.harbor();
  const berths: string[] = [];
  if (h.flag) berths.push(`<div class="nx-berth flag"><span class="nx-berth-no">Liegeplatz 0</span>${shipMini(h.flag)}</div>`);
  for (let i = 0; i < ARMADA_MAX; i++) {
    const s = h.cards[i];
    if (s) { berths.push(`<div class="nx-berth"><span class="nx-berth-no">Liegeplatz ${i + 1}</span>${shipMini(s)}</div>`); continue; }
    const price = BUY_PRICES[i];
    if (i === h.cards.length) {
      const can = h.gold >= price;
      berths.push(`<div class="nx-berth open">
        <span class="nx-berth-no">Liegeplatz ${i + 1}</span>
        <div class="nx-buy">
          <span class="sil ghost">${shipSilhouette(0, { ports: 1 })}</span>
          <div class="nx-buy-body">
            <b class="nx-buy-cls">Schaluppe · 1/1/1</b>
            <label class="nx-field"><small>Taufname</small>
              <span class="nx-input-row"><input class="nx-input" type="text" maxlength="${NAME_MAX}" value="${esc(c.name)}" data-input="hmName" placeholder="Name des Schiffs" aria-label="Taufname des neuen Schiffs" spellcheck="false" autocomplete="off">
              <button class="nx-btn icon" data-a="hmDice" title="Namensvorschlag" aria-label="Namensvorschlag">⚄</button></span></label>
            <button class="nx-btn primary" data-a="hmBuy" ${can ? '' : 'disabled'}>Kaufen &amp; taufen<small>${fmtInt(price)} Gold</small></button>
            ${can ? '' : `<small class="nx-warn">Es fehlen ${fmtInt(price - h.gold)} Gold.</small>`}
          </div>
        </div>
      </div>`);
    } else {
      berths.push(`<div class="nx-berth locked"><span class="nx-berth-no">Liegeplatz ${i + 1}</span><div class="nx-lock"><i aria-hidden="true">⚓</i><span>Erst Liegeplatz ${i} belegen</span><b>${fmtInt(price)} Gold</b></div></div>`);
    }
  }
  return `<p class="nx-letter">Neue Flottenschiffe laufen immer als <b>Schaluppe 1/1/1</b> vom Stapel. Ausbau und Klassen-Aufstieg übernimmt die Werft nebenan; Kapitän und Matrosen teilst du am Kartentisch zu.</p>
    <div class="nx-berths">${berths.join('')}</div>`;
}

// ------------------------------------------------------------------ Werft

function evoRows(c: HarborCtx, s: ShipCard): string {
  const rows = c.fleet.upgradeInfo(s.uid).map((u) => {
    const lab = BRANCH_LABEL[u.branch as EvoBranch];
    const max = !u.next;
    const matOk = !u.mat || u.mat.have >= u.mat.n;
    const dis = s.locked || max || !!u.gate || !matOk;
    const cost = max ? 'Höchste Stufe' : `${fmtInt(u.gold)} Gold${u.mat ? ` · ${u.mat.n} ${esc(goodName(u.mat.good))} <i class="${matOk ? '' : 'nx-short'}">(${u.mat.have})</i>` : ''}`;
    return `<div class="nx-evo">
      <span class="lab"><i aria-hidden="true">${lab.icon}</i>${esc(lab.n)}</span>${tierPips(u.tier)}
      <span class="cost">${cost}${u.gate && !max ? `<small class="nx-warn">${esc(u.gate)}</small>` : ''}</span>
      <button class="nx-btn" data-a="hmUp" data-id="${esc(s.uid)}:${u.branch}" ${dis ? 'disabled' : ''}>${max ? 'Voll' : `Stufe ${u.next}`}</button>
    </div>`;
  });
  return `<section class="nx-panel"><h3>Ausbau <small>Rumpf · Segel · Kanonen bis 5/5/5</small></h3>${rows.join('')}</section>`;
}

function detail(c: HarborCtx, s: ShipCard): string {
  const flag = s.uid === 'flag';
  const lock = s.locked && s.exp ? `<p class="nx-banner t-teal">Auf Expedition (${esc(s.exp.name)}) – Werft, Tausch und Verkauf sind gesperrt. Rückkehr in ${mmss(s.exp.left)}.</p>` : '';
  const top = `<div class="nx-hero">
    <span class="sil big">${shipSilhouette(s.cls, { ports: Math.round(s.evo.cannonTier * 1.6), title: `${s.clsName} ${s.name}` })}</span>
    <div class="nx-hero-txt"><h3>${esc(s.name)}</h3><p>${esc(s.clsName)} · Ausbau ${s.evoText}</p>${statusSeal(s.status, s.statusLabel)}
      <div class="nx-hull">${hullBar(s.hp)}<b>${Math.round(s.hp * 100)} %</b></div></div>
  </div>`;
  if (flag) {
    return `${top}<p class="nx-letter">Das Flaggschiff baust du in der <b>Werft</b> aus (Klassen, Stufen, Zier). Hier kannst du ein Flottenschiff zum Flaggschiff machen – überzählige Crew wartet dann verlustfrei in der Reserve der Kajüte.</p>
      <div class="nx-row"><button class="nx-btn primary" data-a="hmYard">Werft öffnen<small>Flaggschiff ausbauen</small></button></div>`;
  }
  const wrecked = s.status === 'wrecked';
  const rep = s.repair > 0
    ? `<button class="nx-btn ${wrecked ? 'primary' : ''}" data-a="hmRepair" data-id="${esc(s.uid)}" ${s.locked || c.fleet.harbor().gold < s.repair ? 'disabled' : ''}>${wrecked ? 'Bergen &amp; instandsetzen' : 'Instandsetzen'}<small>${fmtInt(s.repair)} Gold</small></button>`
    : `<span class="nx-ok">Rumpf in bestem Zustand</span>`;
  const p = c.fleet.promoteInfo(s.uid);
  const promo = p
    ? `<section class="nx-panel"><h3>Klassen-Aufstieg <small>${esc(s.clsName)} → ${esc(p.to)}</small></h3>
        <div class="nx-promo"><span class="sil">${shipSilhouette(s.cls)}</span><i class="arrow" aria-hidden="true">➜</i><span class="sil next">${shipSilhouette(s.cls + 1)}</span>
        <div class="cost"><b>${fmtInt(p.gold)} Gold</b><span>${p.wood} Hartholz <i class="${p.have >= p.wood ? '' : 'nx-short'}">(${p.have})</i></span><small>Die Ausbaustufen bleiben erhalten.</small></div>
        <button class="nx-btn primary" data-a="hmPromote" data-id="${esc(s.uid)}" ${s.locked || p.have < p.wood || c.fleet.harbor().gold < p.gold ? 'disabled' : ''}>Aufsteigen</button></div></section>`
    : `<section class="nx-panel"><h3>Klassen-Aufstieg</h3><p class="nx-ok">Ein Leviathan ist die höchste Klasse.</p></section>`;
  const ask = c.sellAsk === s.uid;
  return `${top}${lock}
    <section class="nx-panel"><h3>Instandsetzung <small>${wrecked ? 'Bergung aus dem Dock' : 'Rumpf flicken'}</small></h3><div class="nx-row">${rep}</div></section>
    ${evoRows(c, s)}${promo}
    <section class="nx-panel"><h3>Liegeplatz</h3><div class="nx-row">
      <button class="nx-btn" data-a="hmSwap" data-id="${esc(s.uid)}" ${s.locked ? 'disabled' : ''}>Zum Flaggschiff machen<small>verlustfrei · Crew in die Reserve</small></button>
      ${ask
        ? `<button class="nx-btn danger" data-a="hmSellYes" data-id="${esc(s.uid)}">Wirklich verkaufen<small>${fmtInt(s.sell)} Gold</small></button><button class="nx-btn" data-a="hmSellNo">Behalten</button>`
        : `<button class="nx-btn" data-a="hmSell" data-id="${esc(s.uid)}" ${s.locked ? 'disabled' : ''}>Verkaufen<small>${fmtInt(s.sell)} Gold</small></button>`}
    </div></section>`;
}

function yardTab(c: HarborCtx): string {
  const h = c.fleet.harbor();
  const all = [...(h.flag ? [h.flag] : []), ...h.cards];
  const sel = all.find((s) => s.uid === c.sel) ?? h.cards[0] ?? h.flag ?? null;
  const list = all.map((s) => shipMini(s, { act: 'hmSel', on: s === sel })).join('');
  const due = h.cards.filter((s) => s.repair > 0 && !s.locked).reduce((n, s) => n + s.repair, 0);
  return `<div class="nx-split">
      <div class="nx-list">${list || '<p class="cw-mute">Noch keine Flottenschiffe.</p>'}
        <button class="nx-btn wide" data-a="hmRepairAll" ${due > 0 ? '' : 'disabled'}>Alle Schiffe reparieren<small>${due > 0 ? `${fmtInt(due)} Gold` : 'nichts zu tun'}</small></button></div>
      <div class="nx-detail">${sel ? detail(c, sel) : '<p class="cw-mute">Kaufe zuerst ein Flottenschiff.</p>'}</div>
    </div>`;
}

/** Ganzes Fenster des Hafenmeisters */
export function harborHtml(c: HarborCtx, tab: HarborTab): string {
  const h = c.fleet.harbor();
  return `${head(h.gold, h.wood, h.owned)}${tabs(tab)}${c.msg ? `<p class="cw-note">${esc(c.msg)}</p>` : ''}
    <div class="nx-body">${tab === 'buy' ? buyTab(c) : yardTab(c)}</div>
    <div class="cw-foot"><button class="nx-btn" data-a="hmTable">Armada am Kartentisch</button><button class="nx-btn" data-a="back">Schließen</button></div>`;
}

/** Klassennamen für Meldungen */
export const harborClassName = (cls: number) => CLASS_LABEL[Math.max(0, Math.min(6, cls))];
