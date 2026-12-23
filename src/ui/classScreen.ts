// Klassenfenster (Tasten N und K): NUR der eigene 60-Knoten-Klassenbaum, der Reiter „Geistes-Faji“ und – erst nach dem Aufstieg – der Reiter
// „Kosmos“. Fremde Klassen, Klingen, Faust-Pfade und Elemente sind verborgen; einzige Ausnahme: Faji-Wirker ohne Element (und Faustkämpfer ohne
// Pfad) sehen die Wahlkarten ihrer eigenen Klasse – der erste Punkt (bzw. die Wahl) legt sie für immer fest.
// 6.0: im Nautik-Design. Links die zehn Formen als Leiste, in der Mitte das Sternbild auf Schiefer (`ui/classTreeGraph.ts`), rechts das Blatt des
// gewählten Knotens und die Prüfung der fünf Kaiser (Fortschritt sichtbar; was danach kommt, bleibt bis zum fünften Sieg ein Geheimnis: Stufe 101
// und der Kosmos-Pfad werden vorher nirgends genannt). Reines HTML/SVG aus Daten; Tooltips über `data-tip`, Sinnbilder über `sign()`.
import { esc } from './dom';
import { ACTION_STYLES } from '../data/actionStyles';
import {
  BUFF_INFO, BUFF_KINDS, CLASS_BASES, FORM_NODES, GEIST, GEIST_MAX, SPECS, SPECS_OF, TREE_SIZE, ULT_NODE, buffText, classBase, classBuffs, classSpec, classTree,
  type ClassNode, type ClassSave, type SpecId,
} from '../data/classes';
import { KAISER_IDS, KAISER_SPEC_BY_ID } from '../data/kaiserIslands';
import { CONSTELLATIONS, NODE_BY_ID, TREE_BY_ID, rankCost, type TalentNodeDef } from '../data/talentTrees';
import type { AscensionRow } from '../core/talentRules';
import {
  NODE_SIZE, TREE_H, TREE_CROP, buffRanks, emblemSvg, hexPoints, patternOf, roman, statSvg, treeLayout, watermarkSvg,
} from './classTreeGraph';
import { bar, btn, chip, coin, glyph, heading, hero, kicker, panel, purse, seal, soft, tabs, tip } from './nautical/parts';
import { scene } from './nautical/scenes';
import { sign } from './nautical/signs';
import { artSign } from './nautical/artSigns';

export interface ClassView {
  cls: ClassSave;
  level: number;
  xp: number;
  xpNeed: number;
  /** verdiente Punkte (Stufen, Siegel, Bonus) und freie */
  pool: number;
  free: number;
  /** Tasten der zehn Formen, des Ultimates und der Geistes-Kräfte (Anzeige) */
  keys: { forms: string[]; ult: string; geist: string[] };
  /** Wahl erlaubt (Faustkämpfer ohne Pfad: nur bei Konrad bzw. außerhalb der Einführung) */
  canChoose: boolean;
  /** Prüfung der fünf Kaiser: besiegte Kaiser; `rows` = Bedingungen, erst sichtbar, wenn alle fünf gefallen sind */
  trial?: { beaten: readonly string[]; rows: readonly AscensionRow[] | null; ascended: boolean };
  /** Kosmos-Pfad, nur nach dem Aufstieg: Punkte, leuchtende Sterne, Sperrgrund je Stern, gewähltes Ultimate */
  cosmos?: { free: number; total: number; lit: readonly string[]; block: Readonly<Record<string, string | null>>; ult: 'stil' | 'kosmos' } | null;
}

export type ClassTab = 'baum' | 'geist' | 'kosmos';
export interface ClassUiState { tab: ClassTab; sel: number; pick: SpecId | null; note: string; confirm?: boolean; star?: string; rise?: boolean }
export const newClassUi = (): ClassUiState => ({ tab: 'baum', sel: 1, pick: null, note: '', confirm: false });

const ROLE_ICON: Record<string, string> = { 'DPS': '⚔', 'Tank-DPS': '⛨', 'Assassinen-DPS': '✝', 'Kombo-DPS': '🌀', 'Midrange-DPS': '➹', 'Elementar-DPS': '✦', 'DPS/Heal': '✚' };

/** Rollen-Plakette mit gezeichnetem Sinnbild (Erschaffung, Klassenfenster) */
export const roleBadge = (role: string): string => (role ? `<span class="cls-role">${sign(ROLE_ICON[role] ?? '◆')}${esc(role)}</span>` : '');

function fmtS(v: number): string { return `${v.toFixed(v < 10 && v % 1 ? 1 : 0).replace('.', ',')} s`; }

/** Farbverläufe der Embleme und Edelsteine (je SVG eigene Kennungen) */
export function defs(p: string, c: string, a: string): string {
  return `<defs>
    <linearGradient id="${p}-em" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFF6DA"/><stop offset="0.45" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></linearGradient>
    <radialGradient id="${p}-gem" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#FFF8E6" stop-opacity="0.95"/><stop offset="0.35" stop-color="${c}"/><stop offset="1" stop-color="${a}"/></radialGradient>
    <radialGradient id="${p}-off" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stop-color="#4A4036"/><stop offset="1" stop-color="#14100C"/></radialGradient>
    <linearGradient id="${p}-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FCE9B0"/><stop offset="0.5" stop-color="#D7AE52"/><stop offset="1" stop-color="#7A5518"/></linearGradient>
  </defs>`;
}

/** Ein Knoten des Sternbilds */
function nodeSvg(v: ClassView, sp: SpecId, n: ClassNode, x: number, y: number, rank: { k: number; n: number }, sel: boolean): string {
  const learned = v.cls.nodes >= n.n;
  const st = learned ? 'on' : n.n === v.cls.nodes + 1 ? 'next' : 'off';
  const cls = `cn ${n.kind} ${st}${sel ? ' sel' : ''}`;
  const tr = `transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"`;
  const fill = learned ? 'url(#ctA-gem)' : 'url(#ctA-off)';
  if (n.kind === 'buff') {
    const r = NODE_SIZE.buff / 2;
    return `<g class="${cls}" ${tr} data-a="sel" data-id="${n.n}" tabindex="-1"${tip(`${BUFF_INFO[n.buff!].label} · Rang ${rank.k} von ${rank.n}`, `Knoten ${n.n}: ${n.label}`)}>
      <polygon class="cn-sock" points="${hexPoints(r)}"/><polygon class="cn-gem" points="${hexPoints(r - 3.5)}" fill="${fill}"/>
      <g class="cn-ic" transform="scale(0.6)">${statSvg(n.buff!)}</g><text class="cn-rank" y="${r + 11}">${rank.k}/${rank.n}</text></g>`;
  }
  if (n.kind === 'form') {
    const sk = ACTION_STYLES[SPECS[sp].style].skills[n.form - 1];
    const h = NODE_SIZE.form / 2 / Math.SQRT2;
    return `<g class="${cls}" ${tr} data-a="sel" data-id="${n.n}" tabindex="-1"${tip(sk.desc, `Form ${roman(n.form)}: ${sk.label}`)}>
      <rect class="cn-glow" x="${-h - 5}" y="${-h - 5}" width="${(h + 5) * 2}" height="${(h + 5) * 2}" rx="5" transform="rotate(45)"/>
      <rect class="cn-frame" x="${-h}" y="${-h}" width="${h * 2}" height="${h * 2}" rx="4" transform="rotate(45)" fill="url(#ctA-gold)"/>
      <rect class="cn-inner" x="${-h + 4}" y="${-h + 4}" width="${(h - 4) * 2}" height="${(h - 4) * 2}" rx="3" transform="rotate(45)" fill="${learned ? '#1A110A' : '#100C09'}"/>
      <g class="cn-em" transform="scale(0.92)">${emblemSvg(sp, patternOf(sk), learned ? 'ctA-em' : 'ctA-off')}</g>
      <text class="cn-num" y="${-NODE_SIZE.form / 2 - 7}">${roman(n.form)}</text></g>`;
  }
  // Knoten 60: gekröntes Apex-Wappen mit Aura-Ring
  const R = NODE_SIZE.ult / 2;
  return `<g class="${cls}" ${tr} data-a="sel" data-id="${n.n}" tabindex="-1"${tip('Das Ultimate deiner Klasse', n.label)}>
    <circle class="cn-aura" r="${R + 6}"/><circle class="cn-aura2" r="${R + 12}"/>
    <path class="cn-crest" d="M0 ${-R + 8} L${R - 8} ${-R + 20} V${R * 0.1} C${R - 8} ${R * 0.62} ${R * 0.3} ${R - 6} 0 ${R + 2} C${-R * 0.3} ${R - 6} ${-R + 8} ${R * 0.62} ${-R + 8} ${R * 0.1} V${-R + 20}Z" fill="url(#ctA-gold)"/>
    <path class="cn-crest-in" d="M0 ${-R + 15} L${R - 15} ${-R + 25} V${R * 0.08} C${R - 15} ${R * 0.5} ${R * 0.24} ${R - 13} 0 ${R - 6} C${-R * 0.24} ${R - 13} ${-R + 15} ${R * 0.5} ${-R + 15} ${R * 0.08} V${-R + 25}Z" fill="${learned ? '#1A110A' : '#100C09'}"/>
    <path class="cn-crown" d="M-16 ${-R + 4} L-16 ${-R - 10} L-8 ${-R - 3} L0 ${-R - 15} L8 ${-R - 3} L16 ${-R - 10} L16 ${-R + 4}Z" fill="url(#ctA-gold)"/>
    <g class="cn-em" transform="translate(0 2) scale(1.3)">${emblemSvg(sp, 'impact', learned ? 'ctA-em' : 'ctA-off')}</g>
    <text class="cn-num" y="${R + 22}">ULTIMATE</text></g>`;
}

/** Das Sternbild: Verbindungen (gesperrt dunkel, frei pulsierend in Klassenfarbe), Knoten, Wasserzeichen dahinter */
function treeSvg(v: ClassView, ui: ClassUiState, sp: SpecId): string {
  const tree = classTree(sp);
  const { nodes, edges } = treeLayout();
  const ranks = buffRanks(tree);
  const lines = edges.map((e) => {
    const a = nodes[e.a - 1], b = nodes[e.b - 1];
    const on = v.cls.nodes >= e.b ? 'on' : v.cls.nodes >= e.a ? 'next' : 'off';
    return `<line class="ce ${on}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>`;
  }).join('');
  const glow = edges.filter((e) => v.cls.nodes >= e.b).map((e) => {
    const a = nodes[e.a - 1], b = nodes[e.b - 1];
    return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>`;
  }).join('');
  // Buffs zuerst, Formen und Apex obenauf
  const order = [...tree].sort((p, q) => (p.kind === 'buff' ? 0 : 1) - (q.kind === 'buff' ? 0 : 1));
  const ns = order.map((n) => { const g = nodes[n.n - 1]; return nodeSvg(v, sp, n, g.x, g.y, ranks[n.n - 1], ui.sel === n.n); }).join('');
  return `<svg class="ct-svg" viewBox="${TREE_CROP.x} 0 ${TREE_CROP.w} ${TREE_H}" width="${TREE_CROP.w}" height="${TREE_H}" role="img" aria-label="Klassenbaum mit 60 Knoten" shape-rendering="geometricPrecision">
    ${defs('ctA', SPECS[sp].color, SPECS[sp].accent)}
    <g class="ce-glow">${glow}</g><g class="ce-all">${lines}</g><g class="cn-all">${ns}</g></svg>`;
}

/** Emblem der Klasse in einer Schieferkugel; `id` hält die Farbverläufe mehrerer Embleme auseinander */
const orb = (id: string, sp: SpecId, pat: string, cls = '', kind = pat): string => `<div class="cls-emblem${cls ? ` ${cls}` : ''}" data-kind="${kind}"><s></s><s></s><s></s>
    <svg viewBox="-24 -24 48 48" class="em-big" aria-hidden="true">${defs(id, SPECS[sp].color, SPECS[sp].accent)}${emblemSvg(sp, pat, `${id}-em`)}</svg></div>`;

/** Blatt einer Form bzw. des Ultimates: großes Emblem mit bewegter Vorschau, Rolle, Wirkung, Abklingzeit/Kosten */
function formDetail(v: ClassView, sp: SpecId, n: ClassNode, learned: boolean): string {
  const s = SPECS[sp];
  const st = ACTION_STYLES[s.style];
  const state = learned ? chip('Gelernt', { tone: 'ok', dot: true }) : chip(n.n === v.cls.nodes + 1 ? 'Als Nächstes' : `Knoten ${n.n}`, { tone: 'warn', dot: true });
  if (n.kind === 'ult') {
    const u = st.ultimate;
    return `${orb('ctD', sp, 'impact', 'ult')}<div class="cl-tx">${kicker(`Ultimate · Knoten ${ULT_NODE}`)}<h3 class="cl-name">${esc(u?.label ?? 'Klassen-Ultimate')}</h3>
      <div class="cl-chips">${state}${roleBadge(s.role)}<kbd>${esc(v.keys.ult)}</kbd></div>
      <p>Einmal je Sturm-Erwachen: Aufladen in Zeitlupe, Einschlag, Donnerbild.${u?.heal ? ` Heilt dich und Verbündete in ${u.healR ?? 0} m um ${Math.round(u.heal * 100)} %.` : ''}</p>
      <p class="cl-meta">Kosten: 1 Punkt</p></div>`;
  }
  const sk = st.skills[n.form - 1];
  return `${orb('ctD', sp, patternOf(sk))}<div class="cl-tx">${kicker(`Form ${roman(n.form)} · Knoten ${n.n}`)}<h3 class="cl-name">${esc(sk.label)}</h3>
    <div class="cl-chips">${state}${roleBadge(s.role)}<span class="cl-key">${artSign(sk.id, sk.icon)}<kbd>${esc(v.keys.forms[n.form - 1] ?? '')}</kbd></span></div>
    <p>${esc(sk.desc)}</p>
    <p class="cl-meta">Abklingzeit ${fmtS(sk.cd)} · Kosten: 1 Punkt${sk.hyper ? ' · Hyper-Armor' : ''}${sk.airOk ? ' · auch in der Luft' : ''}</p></div>`;
}

function nodeDetail(v: ClassView, sp: SpecId, n: ClassNode, rank: { k: number; n: number }): string {
  const learned = v.cls.nodes >= n.n;
  if (n.kind !== 'buff') return formDetail(v, sp, n, learned);
  const s = SPECS[sp];
  const got = rank.k - (learned ? 0 : 1);
  return `<div class="cls-emblem buff" data-kind="buff"><s></s><svg viewBox="-24 -24 48 48" class="em-big" aria-hidden="true">${defs('ctD', s.color, s.accent)}
      <polygon points="${hexPoints(20)}" fill="url(#ctD-gem)" stroke="#D7AE52" stroke-width="2"/><g class="st-big" transform="scale(1.05)">${statSvg(n.buff!)}</g></svg></div>
    <div class="cl-tx">${kicker(`Stärkung · Knoten ${n.n}`)}<h3 class="cl-name">${esc(n.label)}</h3>
    <div class="cl-chips">${learned ? chip('Gelernt', { tone: 'ok', dot: true }) : chip(n.n === v.cls.nodes + 1 ? 'Als Nächstes' : 'Noch verschlossen', { tone: 'warn', dot: true })}</div>
    <p>${esc(BUFF_INFO[n.buff!].label)} · Rang ${rank.k} von ${rank.n} in diesem Baum</p>
    <div class="cl-pips" style="--n:${rank.n}">${Array.from({ length: rank.n }, (_, k) => `<i class="${k < got ? 'on' : ''}"></i>`).join('')}</div>
    <p class="cl-meta">Kosten: 1 Punkt</p></div>`;
}

/** Leiste der zehn Formen und des Ultimates: Sprungziel im Sternbild und Überblick, was schon gelernt ist */
function formRail(v: ClassView, ui: ClassUiState, sp: SpecId): string {
  const st = ACTION_STYLES[SPECS[sp].style];
  const row = (n: number, no: string, name: string, key: string, art = '') => {
    const on = v.cls.nodes >= n;
    return `<button class="cl-form${on ? ' on' : ''}${ui.sel === n ? ' sel' : ''}" data-a="sel" data-id="${n}" aria-pressed="${ui.sel === n}"><span class="cl-dia">${art || `<svg viewBox="-24 -24 48 48" aria-hidden="true">${emblemSvg(sp, 'impact', on ? 'ctA-em' : 'ctA-off')}</svg>`}</span>`
      + `<span class="t"><small>${no}</small><b>${esc(name)}</b></span>${on ? `<kbd>${esc(key)}</kbd>` : `<em>${n}</em>`}</button>`;
  };
  return `<nav class="cl-rail" aria-label="Formen">${FORM_NODES.map((n, i) => row(n, `Form ${roman(i + 1)}`, st.skills[i].label, v.keys.forms[i] ?? '', artSign(st.skills[i].id, st.skills[i].icon))).join('')}`
    + `${row(ULT_NODE, 'Ultimate', st.ultimate?.label ?? 'Klassen-Ultimate', v.keys.ult)}</nav>`;
}

/** Die Prüfung der fünf Kaiser: fünf Siegel; Bedingungen und Knopf erst, wenn alle gefallen sind */
/** Was der Baum bisher bringt: Summe je Stärkung (nur auf großen Schirmen, `.cl-gains` in classes.css) */
function gainsHtml(v: ClassView, sp: SpecId): string {
  const sum = classBuffs(v.cls), kinds = BUFF_KINDS.filter((k) => classTree(sp).some((n) => n.buff === k));
  return panel(`<h4 class="cl-kh">Deine Stärkungen<small>aus diesem Baum</small></h4><ul class="cl-gain">${kinds.map((k) => { const [val, ...name] = buffText(k, sum[k]).split(' %'); return `<li class="${sum[k] ? 'on' : ''}"><svg viewBox="-14 -14 28 28" aria-hidden="true">${statSvg(k)}</svg><b>${sum[k] ? `${val} %` : '–'}</b><span>${soft(name.join(' %').trim())}</span></li>`; }).join('')}</ul>`, { tone: 'slate', cls: 'cl-gains' });
}

function trialHtml(v: ClassView, ui: ClassUiState): string {
  const t = v.trial;
  if (!t) return '';
  if (t.ascended) return panel(`<div class="cl-trial done">${seal('star', { wax: '#5b3aa8' })}<div><b>Aufgestiegen</b><p>Der Kosmos-Pfad ist offen. Jede Sternenprüfung und jede Kaiser-Revanche schenkt einen kosmischen Punkt.</p></div></div>`, { tone: 'slate', cls: 'cl-kaiser' });
  const n = KAISER_IDS.filter((id) => t.beaten.includes(id)).length;
  const seals = `<div class="cl-seals">${KAISER_IDS.map((id) => {
    const k = KAISER_SPEC_BY_ID[id], won = t.beaten.includes(id);
    return `<span class="${won ? 'won' : ''}"${tip(`${k.name}\n${won ? 'Bezwungen' : 'Noch unbesiegt'}`, k.boss.name)}>${seal('crown', { wax: won ? '#9a2a22' : '#2b2521' })}</span>`;
  }).join('')}</div>`;
  if (!t.rows) return panel(`<h4 class="cl-kh">Prüfung der fünf Kaiser<b>${n}/${KAISER_IDS.length}</b></h4>${seals}<p>Fünf Kronen herrschen am Rand der Karte. Was geschieht, wenn alle fallen, weiß niemand.</p>`, { tone: 'slate', cls: 'cl-kaiser' });
  const ready = t.rows.every((r) => r.ok);
  return panel(`<h4 class="cl-kh">Der Himmel antwortet<b>${n}/${KAISER_IDS.length}</b></h4>${seals}
    <ul class="cl-need">${t.rows.map((r) => `<li class="${r.ok ? 'done' : ''}">${glyph(r.ok ? 'check' : 'lock')}<span>${esc(r.label)}</span><b>${esc(r.have)}</b></li>`).join('')}</ul>
    ${ui.rise ? '<p>Die Opfergaben sind danach fort, der Aufstieg bleibt für immer.</p>' : ''}
    ${btn(ui.rise ? 'Jetzt aufsteigen' : 'Aufstieg wagen', 'ascend', { tone: ui.rise ? 'red' : 'gilt', wide: true, icon: 'star', disabled: !ready })}`, { tone: 'slate', cls: 'cl-kaiser open' });
}

/** Wahlkarten der eigenen Klasse (Element bzw. Faust-Pfad) */
function choiceHtml(v: ClassView, ui: ClassUiState): string {
  const base = classBase(v.cls);
  const ids = SPECS_OF[base];
  const faji = base === 'faji';
  const head = faji
    ? `<p class="cl-lead">Wähle dein Element. <b>Der erste Punkt legt es für immer fest</b> – die anderen Elemente verschwinden danach aus diesem Fenster.${v.free > 0 ? '' : ' Du brauchst dafür einen freien Talentpunkt.'}</p>`
    : `<p class="cl-lead">Wähle deinen Faust-Pfad. <b>Die Wahl gilt für immer fest.</b>${v.canChoose ? '' : ' In der Einführung triffst du sie bei Konrad.'}</p>`;
  const cards = ids.map((id) => {
    const s = SPECS[id];
    const st = ACTION_STYLES[s.style];
    const on = ui.pick === id;
    return `<article class="cl-choice${on ? ' on' : ''}" style="--cc:${s.color};--ca:${s.accent}">
      ${orb(`cw-${id}`, id, 'impact')}
      <h3 class="cl-name">${esc(s.label)}</h3>${roleBadge(s.role)}
      <p>${esc(s.desc)}</p>
      <p class="cl-meta">Form I: ${esc(st.skills[0].label)}<br>Ultimate: ${esc(st.ultimate?.label ?? '')}</p>
      ${v.canChoose ? btn(on ? 'Für immer festlegen' : 'Wählen', 'pick', { id, tone: on ? 'gilt' : 'dark', wide: true }) : ''}</article>`;
  }).join('');
  return `${head}<div class="cl-choices${ids.length < 4 ? ' few' : ''}">${cards}</div>`;
}

function geistHtml(v: ClassView): string {
  const c = v.cls;
  if (!c.awake) {
    return hero(scene('stadt'), `${kicker('Vier Kräfte für jede Klasse')}<h3 class="nt-title">Sie schläft noch</h3><p>Deine Geistes-Faji schläft noch. Sie erwacht am Faji-Kristall bei Meister Gerstenkorn (Stufe 3) – für alle Klassen.</p>`, 'cl-sleep');
  }
  return `<p class="cl-lead">Vier Kräfte für jede Klasse. Rang 1 kam mit dem Erwachen, jeder weitere Rang kostet einen Punkt aus demselben Topf.</p>
    <div class="cl-geist">${GEIST.map((g, i) => {
      const r = c.geist[i], full = r >= GEIST_MAX;
      return `<article class="cl-spirit" style="--gc:${g.color};--ga:${g.accent}">
        <div class="cl-orb" data-g="${g.id}"><s></s>${artSign(g.id, g.icon)}</div>
        <h3 class="cl-name">${esc(g.label)}</h3>
        <div class="cl-chips"><kbd>${esc(v.keys.geist[i] ?? g.key)}</kbd>${chip(full ? 'Höchster Rang' : `Rang ${r} von ${GEIST_MAX}`, { color: g.color, dot: true })}</div>
        <div class="cl-pips" style="--n:${GEIST_MAX}">${Array.from({ length: GEIST_MAX }, (_, k) => `<i class="${k < r ? 'on' : ''}"></i>`).join('')}</div>
        <p>${esc(g.desc(Math.max(1, r))).replace(/(\d) (?=[%ms]\b|%)/g, '$1\u00a0')}</p>
        <p class="cl-meta">Abklingzeit ${g.cd(Math.max(1, r))} s${full ? '' : ` → ${g.cd(r + 1)} s`}</p>
        ${full ? '' : btn(`Rang ${r + 1} lernen`, 'geist', { id: String(i), tone: 'gilt', wide: true, sub: '1 Punkt', disabled: v.free <= 0, tip: `Rang ${r + 1}: ${g.desc(r + 1)}` })}
      </article>`;
    }).join('')}</div>`;
}

const SKYFALL = 'kosmos.himmelssturz';
const COSMOS: readonly TalentNodeDef[] = TREE_BY_ID.kosmos.nodes;
/** Lage eines Sterns auf der Himmelskarte: fünf Arme um die Krone, je drei Sterne nach außen */
export function starSpot(id: string): { x: number; y: number } {
  if (id === SKYFALL) return { x: 0, y: 0 };
  const n = NODE_BY_ID[id];
  const arm = CONSTELLATIONS.findIndex((c) => c.id === n?.constellation);
  const a = ((-90 + arm * 72 + (n.tier - 2) * 13) * Math.PI) / 180, r = 62 + n.tier * 56;
  return { x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r) };
}

/** Himmelskarte: feststehende Sterne, Messing-Kreise mit Gradteilung */
const SKY = ((): string => {
  let h = 7, s = '';
  const rnd = () => (h = (h * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 130; i++) s += `<circle cx="${Math.round(rnd() * 900 - 450)}" cy="${Math.round(rnd() * 630 - 315)}" r="${(0.4 + rnd() ** 3 * 1.9).toFixed(2)}" opacity="${(0.25 + rnd() * 0.7).toFixed(2)}"/>`;
  const ticks = Array.from({ length: 72 }, (_, i) => { const a = (i * Math.PI) / 36, r = i % 6 ? 262 : 254; return `M${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}L${(Math.cos(a) * 268).toFixed(1)} ${(Math.sin(a) * 268).toFixed(1)}`; }).join('');
  return `<g class="ks-stars">${s}</g><g class="ks-rings"><circle r="118"/><circle r="174"/><circle r="230"/><circle r="268"/><path d="${ticks}"/></g>`;
})();

/** Kosmos-Pfad (nur nach dem Aufstieg): Himmelskarte mit fünf Sternbildern um den Himmelssturz, rechts der gewählte Stern */
function cosmosHtml(v: ClassView, ui: ClassUiState): string {
  const k = v.cosmos!;
  const lit = new Set(k.lit);
  const sel = COSMOS.find((n) => n.id === ui.star) ?? COSMOS.find((n) => !lit.has(n.id) && k.block[n.id] === null) ?? COSMOS[0];
  const lines = CONSTELLATIONS.map((c) => {
    const st = COSMOS.filter((n) => n.constellation === c.id);
    return [[SKYFALL, st[0].id], ...st.slice(1).map((n, i) => [st[i].id, n.id])].map(([a, b]) => {
      const p = starSpot(a), q = starSpot(b);
      return `<line class="ks-l${lit.has(b) ? ' on' : ''}" x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" style="--c:${c.color}"/>`;
    }).join('');
  }).join('');
  const names = CONSTELLATIONS.map((c, i) => {
    const a = ((-90 + i * 72 + 13) * Math.PI) / 180, w = c.name.split(/[- ]/);
    return `<text class="ks-n ${Math.abs(Math.cos(a)) < 0.35 ? 'm' : Math.cos(a) > 0 ? 'r' : 'l'}${Math.sin(a) > 0.6 ? ' u' : ''}" x="${Math.round(Math.cos(a) * 282)}" y="${Math.round(Math.sin(a) * 286)}" text-anchor="${Math.abs(Math.cos(a)) < 0.35 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end'}" style="--c:${c.color}">${esc(w[w.length - 1])}</text>`;
  }).join('');
  const nodes = COSMOS.map((n) => {
    const p = starSpot(n.id), crown = n.id === SKYFALL;
    const c = CONSTELLATIONS.find((x) => x.id === n.constellation)?.color ?? '#FFD27A';
    const state = lit.has(n.id) ? 'on' : k.block[n.id] === null ? 'next' : 'off';
    const R = crown ? 34 : 17;
    return `<g class="ks ${state}${crown ? ' crown' : ''}${sel.id === n.id ? ' sel' : ''}" transform="translate(${p.x} ${p.y})" data-a="star" data-id="${n.id}" style="--c:${c}"${tip(n.desc, n.name)}>`
      + `<circle class="h" r="${R + 7}"/>${crown ? `<circle class="r" r="${R + 14}"/>` : ''}<circle class="b" r="${R}"/>${sign(n.icon).replace('<svg ', `<svg x="${-R * 0.62}" y="${-R * 0.62}" width="${R * 1.24}" height="${R * 1.24}" `)}</g>`;
  }).join('');
  const why = k.block[sel.id], have = lit.has(sel.id), cost = rankCost(sel);
  const c = CONSTELLATIONS.find((x) => x.id === sel.constellation);
  const crown = lit.has(SKYFALL);
  return `<div class="cls-grid cosmos">
    <div class="ct-panel ks-sky"><svg viewBox="-350 -315 700 630" role="img" aria-label="Kosmos-Pfad mit fünf Sternbildern">${SKY}${lines}${names}${nodes}</svg></div>
    <div class="cls-side">${panel(`<div class="cls-detail"><div class="cl-orb" style="--gc:${c?.color ?? '#FFD27A'};--ga:#140c26"><s></s>${sign(sel.icon)}</div><div class="cl-tx">${kicker(c ? c.name : 'Krone des Kosmos')}<h3 class="cl-name">${esc(sel.name)}</h3>
        <div class="cl-chips">${have ? chip('Leuchtet', { tone: 'ok', dot: true }) : chip(cost > 1 ? `${cost} kosmische Punkte` : '1 kosmischer Punkt', { tone: 'warn', dot: true })}</div><p>${esc(sel.desc)}</p></div></div>
        ${have ? '' : `${why ? `<p class="cl-why">${glyph('lock')}${esc(why)}</p>` : ''}${btn('Stern entzünden', 'light', { id: sel.id, tone: 'gilt', wide: true, icon: 'star', disabled: !!why })}`}`, { tone: 'slate' })}
      ${panel(`${heading('Dein Ultimate')}<div class="cl-ultpick">${btn('Klassen-Ultimate', 'ult', { id: 'stil', pressed: k.ult !== 'kosmos', tone: k.ult !== 'kosmos' ? 'gilt' : 'dark' })}${btn('Himmelssturz', 'ult', { id: 'kosmos', pressed: k.ult === 'kosmos', tone: k.ult === 'kosmos' ? 'gilt' : 'dark', disabled: !crown })}</div>${crown ? '' : '<p class="cl-meta">Der Himmelssturz wartet in der Mitte der Karte.</p>'}`, { tone: 'slate' })}</div></div>`;
}

/** Das ganze Fenster: fester Kopf und Fuß, dazwischen rollt nur der Inhalt */
export function classScreenHtml(v: ClassView, ui: ClassUiState): string {
  const c = v.cls;
  const base = CLASS_BASES[classBase(c)];
  const spId = classSpec(c);
  const sp = spId ? SPECS[spId] : null;
  const color = sp?.color ?? '#E8CB7C', accent = sp?.accent ?? '#93691F';
  const forms = FORM_NODES.filter((k) => c.nodes >= k).length;
  const tab: ClassTab = ui.tab === 'kosmos' && !v.cosmos ? 'baum' : ui.tab;
  const mark = sp ? `<span class="cl-mark"><svg viewBox="-24 -24 48 48" aria-hidden="true">${defs('ctM', sp.color, sp.accent)}${emblemSvg(sp.id, 'impact', 'ctM-em')}</svg></span>` : `<span class="cl-mark">${sign(base.icon)}</span>`;
  const head = `<header class="nt-win-head">${mark}<div class="txt-col">${kicker(`Klassenbaum · ${base.label}`)}<h2 class="nt-title">${esc(sp?.label ?? base.label)}</h2>
      <div class="cl-lv">${sp ? roleBadge(sp.role) : ''}<span>Stufe ${v.level}</span>${bar(v.xpNeed > 0 ? v.xp / v.xpNeed : 1, { tone: 'gilt', sm: true, label: 'Erfahrung' })}<small>${v.xpNeed > 0 ? `${v.xp} / ${v.xpNeed}` : 'Höchststufe'}</small></div></div>
      ${purse(coin('star', v.free, v.free === 1 ? 'freier Punkt' : 'freie Punkte', { low: v.free <= 0 }) + coin('book', `${c.nodes}/${TREE_SIZE}`, 'Knoten') + (v.cosmos ? coin('gem', `${v.cosmos.free}/${v.cosmos.total}`, 'Kosmos') : ''))}</header>`;
  const bar2 = tabs([
    { id: 'baum', label: 'Klassenbaum', sub: `${forms} von 10 Formen${c.nodes >= ULT_NODE ? ', Ultimate frei' : ''}` },
    { id: 'geist', label: 'Geistes-Faji', sub: c.awake ? 'Vier Kräfte für jede Klasse' : 'Schläft noch' },
    ...(v.cosmos ? [{ id: 'kosmos', label: 'Kosmos', sub: `${v.cosmos.lit.length} Sterne leuchten` }] : []),
  ], tab, 'tab');
  let body: string;
  if (tab === 'kosmos') body = cosmosHtml(v, ui);
  else if (tab === 'geist') body = `<div class="ct-scroll-y">${geistHtml(v)}</div>`;
  else if (!sp) body = `<div class="ct-scroll-y">${choiceHtml(v, ui)}</div>`;
  else {
    const tree = classTree(sp.id);
    const ranks = buffRanks(tree);
    const sel = tree[Math.max(0, Math.min(TREE_SIZE - 1, ui.sel - 1))];
    const next = c.nodes < TREE_SIZE ? tree[c.nodes] : null;
    body = `<div class="cls-grid">${formRail(v, ui, sp.id)}
      <div class="ct-panel"><svg class="ct-wm" viewBox="-220 -220 440 440" aria-hidden="true">${watermarkSvg(sp.id)}</svg>
        <div class="ct-scroll">${treeSvg(v, ui, sp.id)}</div></div>
      <div class="cls-side">${panel(`<div class="cls-detail">${nodeDetail(v, sp.id, sel, ranks[sel.n - 1])}</div>
        <div class="cls-actions">${next ? `${btn(next.kind === 'buff' ? next.label : next.label.replace(/^Form \d+: /, ''), 'learn', { tone: 'gilt', wide: true, sub: `Knoten ${next.n} lernen`, disabled: v.free <= 0 })}
          ${btn('Alle freien Punkte verteilen', 'fill', { tone: 'ghost', size: 'sm', wide: true, disabled: v.free <= 0 })}` : `<p class="cl-full">${glyph('check')}Dein Klassenbaum ist vollständig.</p>`}</div>`, { tone: 'slate', cls: 'cl-sheet' })}${trialHtml(v, ui)}${gainsHtml(v, sp.id)}</div></div>`;
  }
  const canReset = c.nodes > 0 || c.geist.some((r) => r > 1);
  const foot = `<footer class="nt-win-foot">${ui.note ? `<p class="nt-msg" role="status">${esc(ui.note)}</p>` : '<span class="grow"></span>'}<div class="ct-foot">
      ${btn(ui.confirm ? 'Wirklich zurücksetzen?' : 'Zurücksetzen', 'reset', { tone: ui.confirm ? 'red' : 'ghost', icon: 'undo', disabled: !canReset })}
      ${btn('Zurück', 'back', { tone: 'gilt', focus: true })}</div></footer>`;
  return `<div class="cls-screen nt-win" data-base="${base.id}" data-spec="${sp?.id ?? ''}" style="--cc:${color};--ca:${accent};--rune:'${esc(sp?.rune ?? '✦')}'">
    ${head}${bar2}<div class="nt-win-body v-cls"><div class="ct-body">${body}</div></div>${foot}</div>`;
}
