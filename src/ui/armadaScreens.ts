// Etappe 5.0b, neu komponiert in 6.0 · Kartentisch, Reiter „Armada & Expeditionen“: A Armada (Formations-Karte, Haltung, Schiffskarten mit
// Kapitän, Mannschaft, Kraft und Platz), B See-Expeditionen (Wanduhr `Date.now()`, läuft auch offline; Logbuch der Heimkehr auf Pergament),
// C Insel-Raids. Reine HTML-Bausteine (`ui/nautical/*`, `ui/css/crew.css`); Daten aus `FleetCommand`, die Fenster öffnet
// `Menus.showCrewTable`. Countdown über `startArmadaClock` (ein Zeitgeber, nur Text, endet mit dem Fenster).

import type { FleetCommand, ShipCard } from '../fleet/fleetCommand';
import { ESCORT_SLOTS, FORMATIONS, OUTCOME_LABEL, ROUTES, ROUTE_BY_ID, STANCES } from '../fleet/fleetData';
import type { FleetFormation, Logbook, LogLoot, RouteId } from '../fleet/fleetTypes';
import { RARITY_INFO } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import { GOODS } from '../data/economy';
import { fmtInt } from '../core/format';
import { esc } from './dom';
import { compassRose } from './nauticArt';
import { itemPic } from './nautical/itemPics';
import { bar, btn, chip, glyph, heading, longWord, seal, tip, type GlyphId } from './nautical/parts';
import { officerMedal } from './nautical/people';
import { mmss, notches, shipArt, statusChip } from './nautical/ships';

export type ArmadaSub = 'armada' | 'exp' | 'raids';

export interface ArmadaCtx {
  fleet: FleetCommand;
  /** gewähltes Schiff für eine Expedition (uid) */
  sel: string | null;
  /** Wanduhr (ms) */
  now: number;
  /** fertiger Raid-Planer (`ui/raidScreens.ts`) */
  raids?: string;
}

const pct = (v: number) => `${Math.round(v * 100)} %`;
const goodName = (id: string) => GOODS.find((g) => g.id === id)?.n ?? id;

function subNav(sub: ArmadaSub, logs: number): string {
  const t = (id: ArmadaSub, icon: GlyphId, label: string, small: string, badge = 0) => `<button class="ar-sub${sub === id ? ' on' : ''}" data-a="fxSub" data-id="${id}" aria-pressed="${sub === id}">${glyph(icon)}<b>${label}${badge ? ` <i class="nt-badge">${badge}</i>` : ''}</b><small>${small}</small></button>`;
  return `<nav class="ar-subs" aria-label="Armada und Expeditionen">${t('armada', 'ship', 'Armada', 'Kapitäne, Formation, Begleiter')}${t('exp', 'map', 'See-Expeditionen', 'Konvoi, Kaperfahrt, Tiefsee', logs)}${t('raids', 'cannon', 'Insel-Raids', 'Belagerung planen')}</nav>`;
}

// ------------------------------------------------------------------ Armada

/** Plätze der Formation von oben gesehen (Bug nach rechts, % der Karte): Flaggschiff, Begleiter 1 … 3 */
const PLACES: Record<FleetFormation, readonly (readonly [number, number])[]> = {
  keil: [[64, 50], [40, 24], [40, 76], [17, 50]],
  flanke: [[54, 38], [50, 14], [50, 62], [50, 86]],
  nachhut: [[82, 50], [60, 50], [38, 50], [16, 50]],
};
/** Schiffsrumpf von oben, Bug nach rechts */
const HULL_TOP = '<svg viewBox="0 0 60 24" aria-hidden="true"><path class="w" d="M4 12C-6 4-14 2-22 0M4 12c-10 8-18 10-26 12"/><path class="h" d="M4 5.5C16 2.5 36 2.5 46 6.5L58 12 46 17.5c-10 4-30 4-42 1Q1 12 4 5.5Z"/><path class="d" d="M9 8.5c10-2 24-2 33 1l7 2.5-7 2.5c-9 3-23 3-33 1Z"/><path class="s" d="M17 1.5v21M29 .5v23M40 3v18"/></svg>';

function chart(f: FleetCommand, a: ShipCard[], form: FleetFormation, cap: number): string {
  const flag = f.harbor().flag, at = PLACES[form];
  const token = (x: number, y: number, cls: string, name: string, small: string) => `<div class="fm-ship ${cls}" style="--x:${x}%;--y:${y}%">${HULL_TOP}<span><b>${esc(name)}</b>${small ? `<small>${small}</small>` : ''}</span></div>`;
  const esc3 = Array.from({ length: ESCORT_SLOTS }, (_, i) => {
    const s = a.find((x) => x.status === 'escort' && x.slot === i), [x, y] = at[i + 1];
    return i >= cap ? token(x, y, 'off', s ? s.name : `Platz ${i + 1}`, 'ruht: ein Mitspieler hält den Platz') : s ? token(x, y, 'full', s.name, esc(s.clsName)) : token(x, y, 'free', `Platz ${i + 1}`, 'frei');
  }).join('');
  return `<div class="fm-chart">${compassRose('fm-rose')}${token(at[0][0], at[0][1], 'flag', flag?.name ?? 'Flaggschiff', 'Flaggschiff')}${esc3}</div>`;
}

/** Kraft eines Schiffs: drei schlanke Messingbalken */
function powers(c: ShipCard): string {
  const p = c.power;
  if (!p) return '';
  const row = (icon: GlyphId, label: string, k: number, color: string) => `<div${tip(`${label}: ${pct(k)} dessen, was die stärkste Klasse voll ausgebaut leistet.`)}>${glyph(icon)}<span>${label}</span>${bar(k, { color, sm: true, label })}</div>`;
  return `<div class="ar-pow">${row('cannon', 'Feuer', p.fire, '#d0562c')}${row('flag', 'Tempo', p.speed, '#4f9cc4')}${row('shield', 'Zähigkeit', p.survive, '#7ba648')}</div>`;
}

/** Kapitänswahl: aufklappbare Bildnisreihe */
function captainBox(f: FleetCommand, c: ShipCard): string {
  const d = c.captain ? officerDef(c.captain.def) : null, list = f.captainChoices(c.uid), uid = esc(c.uid);
  const opt = (v: string, html: string) => `<label class="ar-pick"><input type="radio" name="cap-${uid}" value="${esc(v)}" data-input="fxCap" data-id="${uid}">${html}</label>`;
  const picks = list.map((o) => { const od = officerDef(o.def); return od ? opt(o.uid, `${officerMedal(od, { size: 'sm', level: o.level })}<span>${esc(o.name)}<small>${esc(o.where)}</small></span>`) : ''; }).join('') + (c.captain ? opt('', '<span>Ohne Kapitän<small>zurück in die Reserve</small></span>') : '');
  return `<div class="ar-cap">${d ? officerMedal(d, { size: 'lg', stars: c.captain!.stars, level: c.captain!.level, wounded: c.captain!.wounded }) : '<span class="nt-medal lg empty"><span class="mp"><span class="init">?</span></span></span>'}
    <div><small>Kapitän</small><b>${d ? esc(d.name) : 'Niemand am Ruder'}</b>${c.captain?.wounded ? chip('Schwer verwundet', { tone: 'bad', dot: true }) : ''}
    ${c.locked ? '' : `<details class="ar-choose"><summary>${d ? 'Kapitän wechseln' : 'Kapitän ernennen'}</summary><div class="ar-picks">${picks || '<p class="nt-mute">Niemand ist frei. Neue Offiziere warten in der Taverne.</p>'}</div></details>`}</div></div>`;
}

/** Schiffskarte: Schiff auf dem Wasser, Kapitän, Kraft, Mannschaft, Platz in der Formation */
function shipCard(f: FleetCommand, c: ShipCard): string {
  const uid = esc(c.uid), ok = c.crew >= c.minCrew, dead = c.locked || c.status === 'wrecked';
  const seat = (v: number, label: string) => `<label><input type="radio" name="slot-${uid}" value="${v}" data-input="fxSlot" data-id="${uid}"${(v < 0 ? c.slot < 0 || c.status !== 'escort' : c.slot === v && c.status === 'escort') ? ' checked' : ''}${dead ? ' disabled' : ''}><span>${label}</span></label>`;
  return `<article class="nt-panel ar-ship st-${c.status}">
    <div class="ar-view">${shipArt(c, { title: `${c.clsName} ${c.evoText}` })}<div class="ar-name"><h4>${esc(c.name)}</h4><small>${esc(c.clsName)}</small></div>${statusChip(c)}
      <div class="ar-hull">${bar(c.hp, { tone: 'auto', label: 'Rumpf', text: `Rumpf ${pct(c.hp)}` })}</div></div>
    ${captainBox(f, c)}${powers(c)}
    <div class="ar-evo"><span>Rumpf${notches(c.evo.hullTier, 'Rumpf')}</span><span>Segel${notches(c.evo.sailTier, 'Segel')}</span><span>Kanonen${notches(c.evo.cannonTier, 'Kanonen')}</span></div>
    <div class="ar-crew${ok ? '' : ' low'}">${glyph('person')}<span>Mannschaft <b>${c.crew} von ${c.minCrew}</b></span>${ok ? '' : btn('Auffüllen', 'fxCrew', { id: c.uid, size: 'sm', disabled: c.locked })}</div>
    ${c.exp ? `<p class="ar-note sea">${glyph('hourglass')} ${esc(c.exp.name)}, Rückkehr in ${mmss(c.exp.left)}</p>` : `<fieldset class="ar-seat"><legend>Platz in der Formation</legend>${seat(-1, 'Dock')}${Array.from({ length: ESCORT_SLOTS }, (_, i) => seat(i, String(i + 1))).join('')}</fieldset>`}
    ${c.why && c.status !== 'expedition' ? `<p class="ar-note">${esc(c.why)}</p>` : ''}</article>`;
}

/** Signalflaggen der Haltung: Fokus rot/weiß, Eskorte weiß/blau, Aggressiv rot, Rückzug gelb/schwarz */
const flagOf = (id: string) => `<i class="sg sg-${id}" aria-hidden="true"></i>`;

function armadaTab(f: FleetCommand): string {
  const a = f.cards(), o = f.orders(), cap = f.cap(), sea = f.atSea().length, n = f.playerShips();
  const form = FORMATIONS.find((x) => x.id === o.formation) ?? FORMATIONS[0], stance = STANCES.find((x) => x.id === o.stance) ?? STANCES[1];
  const due = a.filter((c) => !c.locked).reduce((s, c) => s + c.repair, 0);
  return `<div class="ar-top"><section class="nt-panel slate ar-form">${heading('Formation', `${sea} von ${cap} Begleitern auf See`)}${chart(f, a, o.formation, cap)}</section>
      <section class="nt-panel ar-orders">${heading('Flottenbefehl')}
        <div class="ar-seg" role="group" aria-label="Formation">${FORMATIONS.map((x) => `<button class="nt-btn${x.id === o.formation ? ' gilt' : ''}" data-a="fxForm" data-id="${x.id}" aria-pressed="${x.id === o.formation}">${esc(x.label)}</button>`).join('')}</div><p>${esc(form.desc)}</p>
        <div class="ar-stance" role="group" aria-label="Haltung">${STANCES.map((x) => `<button class="ar-flag${x.id === o.stance ? ' on' : ''}" data-a="fxStance" data-id="${x.id}" aria-pressed="${x.id === o.stance}"${tip(x.desc, x.label)}>${flagOf(x.id)}<b>${esc(x.short)}</b></button>`).join('')}</div><p>${esc(stance.desc)}</p>
        <p class="nt-mute">${n > 1 ? `Mit ${n} Spielerschiffen in deiner Gruppe segeln noch ${cap} Begleiter mit.` : 'Allein segelst du mit bis zu drei Begleitern. Jeder Mitspieler deiner Gruppe übernimmt einen Platz.'}</p>
        <div class="ar-all">${btn('Alle Schiffe reparieren', 'fxRepairAll', { icon: 'hammer', sub: due > 0 ? `${fmtInt(due)} Gold` : 'Alles heil', disabled: due <= 0 })}${btn('Verträge verlängern', 'fxRenew', { icon: 'hourglass', sub: 'Alle, die bald ablaufen' })}</div></section></div>
    ${a.length ? `${heading('Deine Schiffe', `${a.length} von 6`)}<div class="ar-ships">${a.map((c) => shipCard(f, c)).join('')}</div>`
    : `<article class="nt-sheet ar-none">${compassRose('ar-rose')}<h3 class="nt-title">Noch segelst du allein</h3><p>Der Hafenmeister im Stand am Hauptsteg von Ankerglück verkauft Schaluppen. In der Werft wachsen sie Klasse um Klasse, bis zum Leviathan.</p></article>`}`;
}

// ------------------------------------------------------------------ Expeditionen

const LOOT: Record<string, [GlyphId, string]> = { gold: ['gold', 'Gold'], good: ['chest', 'Ladung'], letters: ['letter', 'Kaperbriefe'], bandages: ['bandage', 'Verbände'], rum: ['rum', 'Rum'], gear: ['shield', 'Ausrüstungsstück'], trinket: ['gem', 'Schmuckstück'] };
function lootCard(l: LogLoot): string {
  const r = l.rarity && l.rarity in RARITY_INFO ? RARITY_INFO[l.rarity as keyof typeof RARITY_INFO] : null;
  const [icon, base] = LOOT[l.kind] ?? LOOT.trinket, label = l.kind === 'good' ? goodName(l.good ?? '') : r ? `${r.label}es ${base}` : base;
  return `<li class="${r ? `r-${l.rarity}` : ''}"><span>${glyph(icon)}</span><b data-count="${l.n}">${fmtInt(l.n)}</b><small>${esc(label)}</small></li>`;
}

/** Logbuch der Heimkehr: Pergament mit gebrochenem Wachssiegel, Ausgang, Beute, Erfahrung, Schaden */
export function logbookHtml(l: Logbook): string {
  const wax = l.outcome === 'triumph' ? '#c08a1e' : l.outcome === 'erfolg' ? '#2f5d9a' : '#8a1f22';
  return `<article class="nt-sheet lg-book o-${l.outcome}">${seal(l.outcome === 'triumph' ? 'crown' : l.outcome === 'erfolg' ? 'anchor' : 'cross', { wax, size: 'lg', broken: true })}
    <p class="nt-kicker">Logbuch der ${esc(l.shipName)}</p><h3 class="nt-title">${esc(OUTCOME_LABEL[l.outcome])}</h3><p>${esc(ROUTE_BY_ID[l.route].name)}. Der Kapitän sammelt ${fmtInt(l.xp)} Erfahrung, der Rumpf hat ${pct(l.damage)} eingebüßt.</p>
    <ul class="lg-loot">${l.loot.map(lootCard).join('')}</ul>${btn('Beute einsammeln & instandsetzen', 'fxCollect', { id: l.uid, tone: 'gilt', wide: true })}</article>`;
}

/** `path` = Fahrtlinie im Band unterwegs (220 × 76); Seekarte der Route (160 × 80): Kurs vom Hafen zum Siegel, Küsten, Lotungen in Faden */
const ROUTE_ART: Record<RouteId, { icon: GlyphId; color: string; path: string; way: string; land: string; deep: [number, number, number][] }> = {
  konvoi: { icon: 'scales', color: '#8fbf57', path: 'M12 62C52 40 74 66 112 46S178 22 208 38', way: 'M34 62C54 42 74 50 88 42S108 30 129 28', land: 'M33.5 16.4Q33.2 18 35.2 20Q37.1 22.1 34.3 23.4Q31.4 24.8 27.5 24.3Q23.5 23.8 21 24.7Q18.5 25.6 15.3 25.5Q12.1 25.3 9.8 24.1Q7.5 22.8 6.3 21.3Q5 19.7 5.4 18.1Q5.9 16.4 8.2 15.3Q10.4 14.3 11.7 12.9Q13 11.5 15.8 11.3Q18.6 11 21 11.7Q23.4 12.5 24.8 13.4Q26.2 14.3 30 14.5Q33.8 14.7 33.5 16.4ZM81.9 20.8Q83.5 22 83.3 23.6Q83.1 25.1 80.1 25.7Q77.2 26.3 74.9 26.4Q72.7 26.5 70.6 28.3Q68.4 30.1 66.2 28.8Q64.1 27.5 60.1 27.5Q56.1 27.5 58.2 25.3Q60.4 23.1 58.2 21.7Q56 20.4 57.9 19.2Q59.8 18 61.7 17Q63.5 15.9 65.9 14.8Q68.4 13.6 71.6 13.8Q74.8 14 75.2 16.3Q75.6 18.7 77.9 19.1Q80.3 19.5 81.9 20.8ZM108.8 60.2Q106.3 62 104.5 63Q102.6 63.9 103.5 65.8Q104.4 67.7 101 68.4Q97.7 69.2 94 69Q90.3 68.8 87.3 68.1Q84.3 67.5 82.6 66.4Q80.9 65.3 76 64.6Q71.1 63.8 71.1 62Q71.1 60.2 74 58.8Q76.9 57.5 81.4 57.6Q85.9 57.6 88.1 56.7Q90.4 55.9 94.5 54.7Q98.6 53.6 102.8 54.4Q106.9 55.2 109.2 56.8Q111.4 58.5 108.8 60.2ZM159.7 68.8Q158.4 70 159.5 71.2Q160.6 72.4 160.2 73.9Q159.8 75.4 157.2 76.2Q154.6 77 151.7 76.3Q148.8 75.7 147.1 74.8Q145.4 74 141.7 74.2Q138 74.4 136.1 73Q134.3 71.7 134.8 70Q135.2 68.4 138.6 67.7Q141.9 67.1 142.8 65.8Q143.6 64.5 146.3 64.6Q148.9 64.8 151.1 64.8Q153.4 64.8 155.5 65.3Q157.7 65.7 159.3 66.6Q161 67.5 159.7 68.8Z', deep: [[45,36,9],[60,56,14],[118,66,18]] },
  kaperfahrt: { icon: 'swords', color: '#e0a238', path: 'M12 62C38 20 92 12 112 46s58 28 96-22', way: 'M34 62C36 30 70 28 78 44s28 16 51-16', land: 'M73.3 15Q73.5 16 75.4 17.4Q77.4 18.7 76.6 20.4Q75.8 22.1 71 21.6Q66.2 21.2 63.4 21.4Q60.5 21.6 58.2 20.9Q55.9 20.2 51.9 20.2Q47.8 20.1 46.1 18.8Q44.3 17.5 45.7 16.1Q47 14.7 50.3 14.1Q53.5 13.5 54.4 12.4Q55.2 11.3 57.9 11Q60.6 10.8 63.4 10.8Q66.2 10.8 69.3 11.1Q72.3 11.4 72.7 12.7Q73.1 14 73.3 15ZM64.1 58.5Q63.1 60 62 60.9Q60.9 61.9 60.7 63.1Q60.5 64.3 58.7 64.8Q56.9 65.3 54.9 65.6Q53 66 51.8 64.8Q50.6 63.5 48.5 63.4Q46.5 63.3 45.5 62.3Q44.5 61.2 42.6 59.8Q40.7 58.3 43.6 57.5Q46.5 56.7 48.3 56.3Q50 55.8 51.6 55.6Q53.2 55.3 54.8 55.5Q56.4 55.6 59.8 54.8Q63.2 53.9 64.2 55.4Q65.2 57 64.1 58.5ZM112.3 65.1Q112.7 66 112.2 66.9Q111.7 67.7 110 68Q108.3 68.4 107.8 69.7Q107.2 71 105.2 70.3Q103.2 69.7 101.7 69.5Q100.1 69.4 98.5 69Q97 68.6 96.9 67.7Q96.9 66.8 95.5 65.9Q94.1 64.9 96.2 64.4Q98.3 63.9 99.1 63.2Q100 62.6 101.6 62.5Q103.3 62.4 104.7 62.6Q106.2 62.7 107.6 62.9Q109.1 63.2 110.5 63.7Q112 64.2 112.3 65.1ZM24.5 13.2Q24.5 14 24.3 14.8Q24 15.5 24.2 16.8Q24.4 18.1 22.3 18Q20.2 17.9 18.8 17.7Q17.4 17.4 15.9 17.4Q14.5 17.5 13 17.1Q11.5 16.7 11.5 15.7Q11.6 14.8 10.7 13.9Q9.8 13 12 12.7Q14.1 12.4 14.6 11.7Q15 11 16.1 10.3Q17.2 9.5 18.6 9.9Q20.1 10.3 21.7 10.4Q23.4 10.6 23.9 11.5Q24.5 12.3 24.5 13.2Z', deep: [[36,30,22],[82,40,27],[128,62,31]] },
  tiefsee: { icon: 'skull', color: '#d0452c', path: 'M12 62c20-54 62 26 88-22s50 44 74 18 22-34 34-38', way: 'M34 62c10-34 24-4 34-22s18 28 32 12 16-20 29-24', land: 'M27.9 17.3Q28.4 18 28.2 18.8Q28 19.5 26.4 19.7Q24.9 19.8 24.2 20.3Q23.6 20.7 22.4 21.5Q21.2 22.3 20 21.7Q18.9 21.1 18.7 20.2Q18.5 19.4 16.9 19.1Q15.3 18.8 15.8 18.1Q16.4 17.3 16.8 16.7Q17.2 16 17.9 15.4Q18.7 14.7 20 14.6Q21.3 14.4 22.5 14.8Q23.6 15.3 25.2 15.1Q26.9 14.9 27.1 15.8Q27.4 16.6 27.9 17.3ZM88.2 59.5Q88.4 60 88.1 60.5Q87.9 61 87.1 61.2Q86.3 61.4 85.6 61.6Q85 61.8 84.2 62.4Q83.5 62.9 82.7 62.5Q82 62 81.1 61.8Q80.2 61.6 80.6 61Q81 60.4 80.6 59.9Q80.2 59.5 80 58.9Q79.9 58.3 80.5 57.7Q81.1 57.1 82.4 57.6Q83.6 58.1 84.4 58Q85.1 58 85.9 58.2Q86.6 58.3 87.3 58.6Q87.9 59 88.2 59.5ZM103.1 13.3Q102.5 14 102.6 14.6Q102.8 15.2 102.2 15.7Q101.6 16.2 100.8 16.8Q100 17.4 98.7 17Q97.5 16.7 96.8 16.3Q96 15.9 95.1 15.7Q94.1 15.6 93.2 15.1Q92.2 14.7 92.9 14.1Q93.6 13.5 93.8 12.9Q94 12.4 95.1 12.3Q96.1 12.1 96.8 11.6Q97.5 11.1 98.4 11.4Q99.4 11.6 100.9 11.4Q102.4 11.2 103.1 11.9Q103.7 12.6 103.1 13.3ZM143.6 69.6Q143.8 70 143.7 70.4Q143.5 70.9 142.6 71Q141.8 71.1 141.5 71.5Q141.1 71.9 140.3 72.3Q139.5 72.8 138.4 72.6Q137.4 72.5 136.9 71.9Q136.4 71.4 136.3 70.9Q136.2 70.4 136.2 70Q136.1 69.5 136.7 69.2Q137.3 68.9 137.4 68.3Q137.6 67.7 138.6 67.8Q139.6 68 140.5 67.8Q141.3 67.7 142 68Q142.7 68.3 143 68.8Q143.4 69.2 143.6 69.6ZM63 65.5Q62.3 66 62.1 66.2Q61.8 66.5 61.9 66.9Q61.9 67.3 61.3 67.4Q60.8 67.5 60.2 67.9Q59.6 68.3 59.2 67.8Q58.8 67.3 58.2 67.2Q57.7 67 57.5 66.7Q57.4 66.3 57.2 66Q57.1 65.6 56.9 65.1Q56.7 64.6 57.6 64.5Q58.4 64.4 59.1 64.3Q59.7 64.3 60.3 64.4Q60.8 64.4 61.6 64.4Q62.4 64.4 63 64.7Q63.6 65 63 65.5Z', deep: [[52,20,88],[58,40,120],[114,64,210]] },
};

function voyage(c: ArmadaCtx, x: ShipCard): string {
  const e = x.exp!, k = 1 - e.left / Math.max(1, e.total), art = ROUTE_ART[e.route];
  return `<section class="nt-panel slate vy" style="--k:${k.toFixed(3)};--rc:${art.color}"><svg class="vy-line" viewBox="0 0 220 76" preserveAspectRatio="none" aria-hidden="true"><path d="${art.path}"/><path class="done" pathLength="100" d="${art.path}"/></svg>
    <div class="vy-ship">${shipArt(x)}</div><div class="vy-txt"><b>${esc(x.name)}</b><small>${esc(e.name)} · Aussicht ${pct(e.chance)}</small>${bar(k, { tone: 'sea', label: 'Fahrt' })}</div>
    <div class="vy-end"><small>Heimkehr in</small><b class="ar-clock nt-num" data-end="${c.now + e.left}">${mmss(e.left)}</b>${btn('Zurückrufen', 'fxCancel', { id: x.uid, tone: 'ghost', tip: 'Das Schiff kehrt sofort und unbeschadet zurück, aber ohne Beute.' })}</div></section>`;
}

function expTab(c: ArmadaCtx): string {
  const f = c.fleet, cards = f.cards(), logs = f.logs(), running = cards.filter((x) => x.exp), ready = cards.filter((x) => x.status === 'dock' && !x.why);
  const sel = ready.find((x) => x.uid === c.sel) ?? ready[0] ?? null;
  const info = sel ? f.routeInfo(sel.uid) : ROUTES.map((r) => ({ ...r, chance: 0, ms: 0 }));
  const routes = info.map((r) => {
    const art = ROUTE_ART[r.id];
    return `<article class="nt-card rt" style="--rc:${art.color}"><div class="rt-map">${compassRose('rt-rose')}<svg viewBox="0 0 160 80" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path class="shoal" d="${art.land}"/><path class="land" d="${art.land}"/><path class="way" d="${art.way}"/><circle cx="34" cy="62" r="1.9"/>${art.deep.map(([x, y, n]) => `<text x="${x}" y="${y}">${n}</text>`).join('')}</svg><span class="rt-goal">${itemPic(`siegel_${r.id}`)}</span></div>
      <h4>${esc(r.name)}</h4><p>${esc(r.desc)}</p>
      <div class="rt-odds"><span class="rt-dial" style="--k:${(r.chance * 100).toFixed(0)}"><b>${sel ? pct(r.chance) : '?'}</b></span><ul><li>${glyph('hourglass')} ${sel ? Math.round(r.ms / 60000) : `${ROUTE_BY_ID[r.id].min} bis ${ROUTE_BY_ID[r.id].max}`} Minuten</li><li>${glyph('shield')} Risiko ${esc(r.risk)}</li><li>${glyph('star')} ${fmtInt(r.xp)} Erfahrung</li></ul></div>
      ${btn('Leinen los', 'fxSend', { id: `${sel?.uid ?? ''}:${r.id}`, tone: 'gilt', wide: true, disabled: !sel, tip: sel ? undefined : 'Es liegt kein Schiff bereit.' })}</article>`;
  }).join('');
  return `${logs.length ? `${heading('Heimgekehrt', 'Brich das Siegel und lade die Beute aus')}<div class="lg-row">${logs.map(logbookHtml).join('')}</div>` : ''}
    ${running.length ? `${heading('Auf großer Fahrt', 'Die Reise geht weiter, auch wenn das Spiel geschlossen ist')}<div class="vy-list">${running.map((x) => voyage(c, x)).join('')}</div>` : ''}
    ${heading('Auslaufen lassen', ready.length ? 'Wähle ein Schiff, dann seine Route' : 'Kein Schiff liegt bereit')}
    ${ready.length ? `<div class="ex-pick">${ready.map((x) => { const d = x.captain ? officerDef(x.captain.def) : null; return `<button class="nt-card ex-ship${sel && x.uid === sel.uid ? ' on' : ''}" style="--wl:${longWord(x.name)}" data-a="fxSel" data-id="${esc(x.uid)}" aria-pressed="${!!sel && x.uid === sel.uid}">${shipArt(x)}${d ? officerMedal(d, { size: 'sm' }) : ''}<span><b>${esc(x.name)}</b><small>${esc(x.clsName)} · ${x.evoText}</small></span></button>`; }).join('')}</div>`
    : `<p class="ex-none">${glyph('anchor')} ${cards.length ? 'Eine Expedition braucht ein Schiff im Dock mit Kapitän, voller Mannschaft und heilem Rumpf. Begleiter der Formation nimmst du auf der Seite „Armada“ ins Dock.' : 'Kaufe zuerst ein Flottenschiff beim Hafenmeister am Hauptsteg.'}</p>`}<div class="rt-row">${routes}</div>`;
}

// ------------------------------------------------------------------ Insel-Raids (Vorschau)

/** Inhalt des Reiters „Armada & Expeditionen“ */
export function armadaHtml(c: ArmadaCtx, sub: ArmadaSub): string {
  const body = sub === 'exp' ? expTab(c) : sub === 'raids' ? c.raids ?? '' : armadaTab(c.fleet);
  return `${subNav(sub, c.fleet.logs().length)}<div class="ar-body ar-${sub}">${body}</div>`;
}

/** Countdown der Expeditionen (nur Text, ein Zeitgeber); `onDue` meldet eine fällige Heimkehr. Endet, sobald das Fenster neu gezeichnet ist. */
export function startArmadaClock(root: HTMLElement, onDue: () => void) {
  const els = Array.from(root.querySelectorAll<HTMLElement>('.ar-clock[data-end]'));
  if (!els.length) return;
  let fired = false;
  const tick = () => {
    if (!root.isConnected || !els[0].isConnected) { window.clearInterval(id); return; }
    const now = Date.now();
    for (const el of els) {
      const left = Math.max(0, +(el.dataset.end ?? 0) - now);
      el.textContent = mmss(left);
      if (left <= 0 && !fired) { fired = true; window.clearInterval(id); onDue(); return; }
    }
  };
  const id = window.setInterval(tick, 1000);
}

