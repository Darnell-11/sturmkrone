// Update 6.0 · Werft: das eigene Schiff steht draußen im Trockendock und bleibt im Bild, das Fenster rechts ist die Bauhütte. Aus der einen
// 4 600 Pixel langen Liste sind sechs Reiter geworden (Ausbau, Klassen, Munition, Anstrich, Zier, Flotte). Reine Ansichten: Regeln und Preise
// kommen fertig aus Game (`evoView`, `ammoView`, `classPreviewInfo` …).
import type { Game } from '../../core/game';
import type { YardView } from '../../world/seaWorld';
import { fmtDec, fmtInt } from '../../core/format';
import { ROMAN } from '../../data/classShowcase';
import { FACTIONS, type FactionId } from '../../data/factions';
import { AMMO, AMMO_IDS, SHIP_CLASSES, type AmmoId } from '../../data/ships';
import { SHARD_NAME, UPGRADE_RECIPE } from '../../data/crafting';
import { BRANCH_LABEL, EVO_MAX, evoEffectText, shipEvolutionTier, type EvoBranch } from '../../data/shipEvolution';
import { pickId, type YardInfo, type YardPick } from '../../data/yardPreview';
import { esc } from '../dom';
import { bar, btn, btnRow, chip, coin, facts, glyph, heading, panel, tip, windowBody, type GlyphId } from '../nautical/parts';
import { itemPic } from '../nautical/itemPics';
import { shipArt } from '../nautical/ships';
import { sign } from '../nautical/signs';
import { tierMark } from './shopView';
import { goldPurse } from './townView';

export type YardTab = 'yard' | 'cls' | 'ammo' | 'look' | 'deco' | 'fleet';
const RAIL: readonly (readonly [YardTab, string, GlyphId])[] = [
  ['yard', 'Ausbau', 'hammer'], ['cls', 'Klassen', 'ship'], ['ammo', 'Munition', 'cannon'], ['look', 'Anstrich', 'flag'], ['deco', 'Zier', 'crown'], ['fleet', 'Flotte', 'anchor'],
];
/** Reiter der Werft mit Sinnbildern (gleiches Fenster, das Schiff bleibt im Bild) */
export const yardRail = (cur: YardTab, fleet: number): string =>
  `<nav class="yd-rail" role="tablist" aria-label="Bereiche der Werft">${RAIL.map(([id, l, ic]) => `<button role="tab" data-a="tab" data-id="${id}" aria-selected="${id === cur}" aria-pressed="${id === cur}">${glyph(ic)}<span>${l}</span>${id === 'fleet' && fleet ? `<b class="nt-badge">${fleet}</b>` : ''}</button>`).join('')}</nav>`;
/** Kamera auf das Schiff; `reset` zeigt zusätzlich „Vorschau zurücksetzen“ */
export const yardCams = (list: readonly (readonly [YardView, string])[], cur: YardView, reset = ''): string =>
  `<div class="yd-cams"><span class="yd-eye">${glyph('eye')}</span><div class="chips" role="group" aria-label="Kamera">${list.map(([id, l]) => `<button data-a="cam" data-id="${id}" aria-pressed="${cur === id}">${esc(l)}</button>`).join('')}</div>${reset}</div>`;

export const yardFrame = (g: Game, tab: YardTab, o: { sub: string; msg: string; cams: string; body: string }): string => windowBody({
  kicker: 'Bauhütte am Trockendock', title: 'Werft', sub: o.sub, aside: goldPurse(g.playerGold), tabs: yardRail(tab, g.saveData?.armada?.ships.length ?? 0) + o.cams,
  body: o.body, msg: o.msg, foot: btn('Fertig', 'back', { tone: 'gilt' }), bodyCls: 'v-yard',
});

/** Vergleich vorher → nachher mit Kosten (Vorschau eines Ausbaus oder einer Klasse) */
export function yardCompare(info: YardInfo): string {
  const rows = info.rows.map((r) => `<li class="${r.better > 0 ? 'up' : r.better < 0 ? 'down' : ''}"><span>${esc(r.label)}</span><em>${esc(r.from)}</em>${glyph('arrow')}<b>${esc(r.to)}</b></li>`).join('');
  const cost: string[] = [];
  if (info.gold > 0) cost.push(coin('gold', info.gold, 'Gold', { low: !info.goldOk }));
  for (const m of info.materials) cost.push(coin('plank', m.n, `${m.name} (du hast ${m.have})`, { low: m.have < m.n }));
  if (info.seals) cost.push(coin('crown', info.seals, `Boss-Siegel (${info.sealsHave})`, { low: info.sealsHave < info.seals }));
  if (info.shards) cost.push(coin('gem', info.shards, `${SHARD_NAME} (${info.shardsHave})`, { low: info.shardsHave < info.shards }));
  return `<div class="yd-cmp"><ul>${rows}</ul>${cost.length ? `<div class="yd-cost">${cost.join('')}</div>` : ''}${info.gates.map((t) => `<p class="yd-gate">${glyph('lock')}${esc(t)}</p>`).join('')}`
    + `${info.refund > 0 ? `<p class="yd-note">Für deine Ausbauten gibt die Werft <b>${fmtInt(info.refund)} Gold</b> zurück (die Hälfte des Goldwerts); das alte Schiff wird dafür auf Stufe I zurückgebaut.</p>` : ''}</div>`;
}

const BRANCH_GLYPH: Record<EvoBranch, GlyphId> = { hull: 'shield', sail: 'ship', cannon: 'cannon' } as Record<EvoBranch, GlyphId>;

/** Reiter „Ausbau“: Zustand mit Reparatur, darunter die drei Zweige als Rüststrecke mit fünf Stufen */
export function yardUpgrades(g: Game, branches: readonly EvoBranch[], sel: YardPick | null, upkeepPct: number): string {
  const sh = g.world.ship, hull = sh.hull / sh.maxHull, sail = sh.sail, cost = g.repairCost(), leaks = g.leakLine();
  const state = panel(
    `<div class="yd-state"><div class="yd-bars"><span>Rumpf</span>${bar(hull, { tone: 'auto', label: 'Rumpf', text: `${Math.round(hull * 100)} %` })}<span>Segel</span>${bar(sail, { tone: 'auto', label: 'Segel', text: `${Math.round(sail * 100)} %` })}</div>`
    + `${btn(cost > 0 ? 'Überholen lassen' : 'Alles in Ordnung', 'repair', { tone: cost > 0 ? 'gilt' : 'dark', disabled: cost <= 0, sub: cost > 0 ? `${fmtInt(cost)} Gold` : 'Rumpf und Segel sind heil', tip: 'Auf See flickst du Rumpf und Segel höchstens bis 75 %. Ganz heil wird dein Schiff nur hier; große Schiffe und schwere Schäden kosten mehr.' })}</div>`
    + (leaks ? `<p class="yd-note">${esc(leaks)}</p>` : ''), { tone: 'slate' });
  const lanes = branches.map((br) => {
    const v = g.evoView(br), L = BRANCH_LABEL[br], picked = sel?.kind === 'evo' && sel.branch === br ? sel.tier : 0;
    const steps = [1, 2, 3, 4, 5].map((t) => { const id = pickId({ kind: 'evo', branch: br, tier: t });
      return `<button class="yd-step" data-a="pv" data-id="${id}" data-pv="${id}" data-state="${t <= v.tier ? 'own' : t === v.next ? 'next' : 'far'}" aria-pressed="${picked === t}" aria-label="${L.n}: Stufe ${ROMAN[t - 1]} ansehen"${tip(evoEffectText(br, t), `${L.n} · Stufe ${ROMAN[t - 1]}`)}><span>${ROMAN[t - 1]}</span></button>`; }).join('');
    const up = v.next ? btn(`Auf Stufe ${ROMAN[v.next - 1]} ausbauen`, 'up', { id: br, tone: 'gilt', wide: true, disabled: !!v.gate, sub: `${fmtInt(v.cost)} Gold${v.next >= EVO_MAX ? ` · ${UPGRADE_RECIPE.seals} Siegel · ${UPGRADE_RECIPE.shards} ${SHARD_NAME}` : ''}` }) : '';
    const foot = picked
      ? yardCompare(g.evoPreviewInfo(br, picked)) + (picked > v.next && v.next ? '<p class="yd-note">Zuerst die Stufen davor ausbauen – die Gesamtkosten stehen oben.</p>' : picked < v.tier ? '<p class="yd-note">Diese Stufe liegt hinter dir; zurückgebaut wird nicht.</p>' : up)
      : v.next ? `${v.material ? `<p class="yd-note${v.material.have < v.material.n ? ' bad' : ''}">Dazu ${v.material.n} × ${esc(v.material.name)} aus dem Frachtraum (du hast ${v.material.have}).</p>` : ''}${v.gate ? `<p class="yd-gate">${glyph('lock')}${esc(v.gate)}</p>` : ''}${up}` : '<p class="yd-note">Meisterhaft ausgebaut – mehr gibt dieses Holz nicht her.</p>';
    return `<section class="yd-lane${picked ? ' open' : ''}"><header><span class="yd-ico">${BRANCH_GLYPH[br] ? glyph(BRANCH_GLYPH[br]) : sign(L.icon)}</span><div><b>${L.n}</b><small>${esc(evoEffectText(br, picked || v.tier))}</small></div></header>`
      + `<div class="yd-steps" role="group" aria-label="${L.n}: Stufe ansehen" style="--on:${(v.tier - 1) / 4}">${steps}</div>${!picked && v.next ? `<p class="yd-next"><em>Stufe ${ROMAN[v.next - 1]}</em>${esc(v.after)}</p>` : ''}${foot}</section>`;
  }).join('');
  const total = shipEvolutionTier(g.evolution());
  return state + heading('Ausbauten', `Gesamtstufe ${total} · Unterhalt +${upkeepPct} %`) + lanes;
}

/** Reiter „Klassen“: je Klasse der Umriss auf See, Werte als Balken im Vergleich zur größten Klasse */
export function yardClasses(g: Game, sel: YardPick | null, rankName: (i: number) => string): string {
  const st = g.shipState!, trade = g.tradeInPreview(), top = { hp: Math.max(...SHIP_CLASSES.map((c) => c.hp)), can: Math.max(...SHIP_CLASSES.map((c) => c.can)), spd: Math.max(...SHIP_CLASSES.map((c) => c.spd)) };
  return `<p class="yd-lead">Ein neues Schiff läuft auf Stufe I vom Stapel. Fahre mit dem Zeiger über eine Klasse, dann steht sie zur Probe im Dock.</p>` + SHIP_CLASSES.map((c, i) => {
    const owned = st.owned.includes(i), cur = st.tier === i, locked = !owned && g.playerRank < c.rank, pid = pickId({ kind: 'cls', index: i }), picked = sel?.kind === 'cls' && sel.index === i;
    const stat = (l: string, v: number, max: number) => `<span>${l}</span>${bar(v / max, { tone: 'gilt', sm: true, label: l })}<b>${fmtDec(v)}</b>`;
    return `<section class="yd-ship${picked ? ' open' : ''}${cur ? ' cur' : ''}${locked ? ' locked' : ''}" data-a="pv" data-id="${pid}" data-pv="${pid}">${shipArt({ cls: i }, { title: c.n })}<div class="tx"><b>${esc(c.n)}</b>`
      + `${cur ? chip('Dein Flaggschiff', { tone: 'ok', dot: true }) : owned ? chip('Im Besitz', { color: '#7fb6e8', dot: true }) : locked ? chip(`Ab Rang „${rankName(c.rank)}“`, { tone: 'warn' }) : `<span class="yd-price">${glyph('gold')}${fmtInt(c.price)}</span>`}`
      + `<div class="yd-stats">${stat('Rumpf', c.hp, top.hp)}${stat('Kanonen', c.can, top.can)}${stat('Tempo', c.spd, top.spd)}</div></div>`
      + (picked ? `<div class="yd-open">${yardCompare(g.classPreviewInfo(i))}</div>` : !owned && trade.refund > 0 ? `<p class="yd-note">Inzahlungnahme deiner ${esc(SHIP_CLASSES[st.tier].n)}: +${fmtInt(trade.refund)} Gold</p>` : '')
      + (cur ? '' : btnRow(btn(picked ? 'Vorschau aus' : 'Zur Probe ansehen', 'pv', { id: pid, size: 'sm', pressed: picked, icon: 'eye' }) + btn(owned ? 'An Bord gehen' : 'Kaufen', 'cls', { id: String(i), size: 'sm', tone: 'gilt', disabled: locked }))) + '</section>';
  }).join('');
}

/** Reiter „Munition“: Kugelkasten des Munitionsmeisters */
export function yardAmmo(g: Game): string {
  return `<p class="yd-lead">Der Munitionsmeister füllt dir die Kästen. Einmal freigeschaltet, liegt die Sorte für immer an Bord; Kugeln hat jedes Schiff.</p><div class="yd-ammo">${AMMO_IDS.filter((id) => id !== 'kugel').map((id: AmmoId) => {
    const v = g.ammoView(id), a = AMMO[id];
    return `<section class="yd-shot${v.owned ? ' own' : ''}" style="--rc:${a.color}"><span class="yd-ball">${itemPic(`ammo_${id}`)}</span><div class="tx"><b>${esc(a.n)}</b><p>${esc(a.d)}</p>${tierMark(v.tier)}</div>`
      + `${v.owned ? chip('An Bord', { tone: 'ok', dot: true }) : btn('Freischalten', 'ammo', { id, size: 'sm', tone: 'gilt', disabled: !!v.gate, sub: `${fmtInt(v.price)} Gold` })}${v.gate && !v.owned ? `<p class="yd-gate">${glyph('lock')}${esc(v.gate)}</p>` : ''}</section>`;
  }).join('')}</div>`;
}

export interface PaintRow { label: string; key: string; colors: readonly string[]; cur: string }
const swatches = (r: PaintRow): string => `<div class="yd-paint"><span>${esc(r.label)}</span><div class="swatches">${r.colors.map((c) => `<button class="sw" style="background:${c}" data-a="lk" data-id="${r.key}|${c}" aria-label="${esc(r.label)} ${c}" aria-pressed="${r.cur.toUpperCase() === c.toUpperCase()}"></button>`).join('')}</div></div>`;
export interface PickItem { a: string; id: string; name: string; art: string; color: string; tag?: string; on: boolean; tip?: string; lockedBy?: string }
/** Auswahlkarten mit Zeichnung; gesperrte nennen ihre Beutequelle */
export const pickCards = (items: readonly PickItem[]): string => `<div class="yd-picks">${items.map((i) => `<button class="yd-pick${i.lockedBy ? ' locked' : ''}" data-a="${i.a}" data-id="${esc(i.id)}" aria-pressed="${i.on}"${i.lockedBy ? ' aria-disabled="true"' : ''} style="--rc:${i.color}"${tip(i.tip ?? '', i.name)}><i>${i.art}</i><b>${esc(i.name)}</b>${i.lockedBy ? `<small>${glyph('lock')}${esc(i.lockedBy)}</small>` : i.tag ? `<small>${esc(i.tag)}</small>` : ''}</button>`).join('')}</div>`;

/** Reiter „Anstrich“: Farbtöpfe, Flaggen, Galionsfiguren, Beute aus Belagerungen */
export function yardPaint(o: { paints: PaintRow[]; flagColors: PaintRow; flags: PickItem[]; heads: PickItem[]; lanterns: boolean; power: string | null; sails: FactionId[]; ornaments: { id: FactionId; on: boolean }[] }): string {
  const chips = (html: string) => `<div class="chips">${html}</div>`;
  return panel(heading('Farbtöpfe') + o.paints.map(swatches).join('') + chips(`<button data-a="lanterns" aria-pressed="${o.lanterns}">Laternen am Heck</button>`), { tone: 'slate' })
    + heading('Flagge') + pickCards(o.flags) + swatches(o.flagColors) + heading('Galionsfigur') + pickCards(o.heads)
    + (o.sails.length || o.ornaments.length ? heading('Erbeutet in Belagerungen') : '')
    + (o.sails.length ? chips(`<button data-a="fown" aria-pressed="${!o.power}">Eigene Flagge</button>${o.sails.map((f) => `<button data-a="fsail" data-id="${f}" aria-pressed="${o.power === f}">Segel: ${esc(FACTIONS[f].name)}</button>`).join('')}`) : '')
    + (o.ornaments.length ? chips(o.ornaments.map((f) => `<button data-a="forn" data-id="${f.id}" aria-pressed="${f.on}">Zier: ${esc(FACTIONS[f.id].name)}</button>`).join('')) : '');
}

/** Reiter „Zier“: Beute-Galionsfiguren (Basis und Mythic-Gold) und Schiffs-Effekte */
export function yardDeco(o: { ship: string; count: number; total: number; admin: number; ready: boolean; figs: PickItem[]; finish: { gold: boolean; owned: boolean } | null; fx: PickItem[] }): string {
  return panel(`<div class="yd-trove"><span class="yd-ico">${glyph('crown')}</span><div><b>${o.count} von ${o.total} Prunkstücken erbeutet</b>${bar(o.count / o.total, { tone: 'gilt', sm: true, label: 'Sammlung' })}</div></div>${facts([['Trägt sie zur Schau', esc(o.ship)], ...(o.admin ? [['Zum Ausprobieren freigeschaltet', String(o.admin)] as [string, string]] : [])])}`, { tone: 'slate' })
    + (o.ready ? '' : `<p class="yd-gate">${glyph('hourglass')}Dein Schiff wird noch aufgetakelt – die Zier erscheint, sobald es fertig im Dock liegt.</p>`)
    + heading('Galionsfigur', 'sitzt tief am Vorsteven') + pickCards(o.figs)
    + (o.finish ? `<div class="yd-finish"><span>Fassung</span><div class="chips" role="group" aria-label="Fassung"><button data-a="gold" data-id="0" aria-pressed="${!o.finish.gold}">Geschnitzt</button><button data-a="gold" data-id="1" aria-pressed="${o.finish.gold}"${o.finish.owned ? '' : ` disabled${tip('Die Gold-Fassung lassen nur die härtesten Bosse zurück.')}`}>Zweiton-Mythic-Gold</button></div></div>` : '')
    + heading('Schiffs-Effekt', 'brennt in den Kohlenbecken an Bug und Heck') + pickCards(o.fx);
}
