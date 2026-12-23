// Update 6.0 · Schmiede, Markt und Kontor: reine Ansichten. Preise, Sperren und Vorräte kommen fertig aus `Game` (gateText, priceAt, kontorView …);
// die Handlungen (data-a) verdrahtet `menus.ts` mit denselben Namen wie zuvor.
import type { Game } from '../../core/game';
import { fmtDec, fmtInt } from '../../core/format';
import { itemCount } from '../../core/inventory';
import { SHARD_NAME, WEAPON_RECIPE, sealsOf } from '../../data/crafting';
import { TIER_DEFS } from '../../data/balanceConfig';
import { catalog, type CatalogEntry } from '../../data/catalog';
import { GOODS, type GoodId } from '../../data/economy';
import { CAT_LABEL, EQUIP_BY_ID, catOf, type GearCat } from '../../data/equipment';
import { FACTIONS, type FactionId } from '../../data/factions';
import { bonusRows, SETS, setSteps, tierOfSet } from '../../data/gear';
import { ARMOR, CONSUMABLES, GEAR, HEADS, PROVIANT, SLOT_LABEL, WEAPONS, WEAPON_LINES } from '../../data/items';
import { TOWN_NPCS } from '../../data/quests';
import { RANKS } from '../../data/ranks';
import type { Rarity } from '../../data/rarity';
import { BOSS_PIECES, bossSetId } from '../../raid/raidLoot';
import { esc } from '../dom';
import { bar, btn, chip, coin, cols, facts, glyph, heading, hero, kicker, longWord, panel, seal, stack, tabs, tip, windowBody } from '../nautical/parts';
import { castMedal } from '../nautical/cast';
import { goodsArt } from '../nautical/goods';
import { sign, soft } from '../nautical/signs';
import { flag } from '../nautical/flags';
import { itemPic, picFile } from '../nautical/itemPics';
import { scene, type SceneId } from '../nautical/scenes';
import { goldPurse } from './townView';

type T = 1 | 2 | 3 | 4 | 5;
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
let byId: Map<string, CatalogEntry> | null = null;
/** Bild eines Gegenstands aus dem Kompendium (eine Quelle für Zeichen und Farben) */
export function itemArt(id: string): string {
  if (id.startsWith('item:')) { const g = goodsArt(id.slice(5)); if (g) return g; }
  byId ??= new Map(catalog().map((e) => [e.id, e]));
  const e = byId.get(id);
  return e ? itemPic(picFile(id)) : '';
}
/** Stufen-Marke I … V mit Fundort als Hinweis */
export const tierMark = (t: number, rank = ''): string => { const d = TIER_DEFS[Math.max(1, Math.min(5, t)) as T]; return `<span class="v-tier" data-t="${d.tier}"${tip([rank && `Rang: ${rank}`, d.sourceText].filter(Boolean).join('\n'), `Stufe ${d.tier} · ${d.name}`)}>${ROMAN[d.tier]}</span>`; };

export interface ItemCard { art: string; name: string; rarity?: Rarity | string; tier?: number; rank?: string; text?: string; gate?: string; state?: 'on' | 'own' | 'far'; stateText?: string; price?: number; a?: string; id?: string; label?: string; disabled?: boolean; count?: string; extra?: string; cls?: string }
/** Gegenstandskarte: Bild im Lichthof der Seltenheit, Stufe, Name, Wirkung, darunter Preis-Knopf oder Zustand */
export const itemCard = (o: ItemCard): string => `<article class="v-item r-${o.rarity ?? 'gewoehnlich'}${o.state ? ` is-${o.state}` : ''}${o.gate ? ' gated' : ''}${o.cls ? ` ${o.cls}` : ''}" style="--wl:${longWord(o.name)}">
  <div class="pic">${o.art}${o.tier ? tierMark(o.tier, o.rank) : ''}${o.count ? `<span class="cnt">${esc(o.count)}</span>` : ''}${o.state === 'on' ? seal('check', { size: 'sm', wax: '#2f6b4a' }) : ''}</div>
  <h4>${soft(o.name)}</h4>${o.text ? `<p>${esc(o.text)}</p>` : ''}${o.extra ?? ''}${o.gate ? `<small class="why">${glyph('lock')}${esc(o.gate)}</small>` : ''}
  ${o.a && !o.state ? btn(o.price !== undefined ? `${fmtInt(o.price)} Gold` : o.label ?? 'Kaufen', o.a, { id: o.id, tone: 'gilt', size: 'sm', wide: true, disabled: o.disabled || !!o.gate, sub: o.price !== undefined ? o.label : undefined }) : `<span class="st">${esc(o.stateText ?? '')}</span>`}</article>`;

const keeper = (id: string, img: SceneId, line: string): string => { const n = TOWN_NPCS.find((x) => x.id === id)!; return hero(scene(img), `<div class="v-keeper">${castMedal(id, 'lg')}<div>${kicker(n.title)}<b>${esc(n.name)}</b><p>„${esc(line)}“</p></div></div>`, 'v-shophero'); };

// ---------------------------------------------------------------- Schmiede

export type SmithTab = 'waffen' | 'ruestung' | 'relikte';
export const SMITH_TABS: SmithTab[] = ['waffen', 'ruestung', 'relikte'];
export function smithView(g: Game, tab: SmithTab, power: FactionId, msg: string): string {
  const s = g.saveData!, wl = WEAPON_LINES[s.player.style], fac = s.player.faction, wIdx = WEAPONS.length - 1, purse = g.sealPurse();
  const rankName = (tier: number, need: number) => RANKS[fac][Math.max(need, TIER_DEFS[tier as T].rankMin)];
  const step = (kind: 'weapon' | 'armor', i: number, name: string, text: string, price: number, tier: number, rank: number, a: string, art: string) => {
    const cur = s.gear[kind], own = i <= cur;
    return itemCard({
      art, name, tier, rank: rankName(tier, rank), rarity: ['gewoehnlich', 'gewoehnlich', 'selten', 'episch', 'legendaer', 'legendaer'][i], text,
      state: i === cur ? 'on' : own ? 'own' : tier >= 4 ? 'far' : undefined, stateText: i === cur ? 'Angelegt' : own ? 'Überholt' : 'Nur als Beute',
      gate: own ? '' : g.gateText(tier as T, rank), price, a, id: String(i), label: 'Kaufen und anlegen',
    });
  };
  let body = '';
  if (tab === 'waffen') {
    const wv = g.craftWeaponView(), art = (i: number) => itemArt(`weapon:${s.player.style}:${i}`);
    const r = WEAPON_RECIPE;
    body = heading(wl.title, wl.flavor) + `<div class="v-ladder">${WEAPONS.slice(0, -1).map((w, i) => step('weapon', i, wl.names[i] ?? w.n, wl.stat(w, i), w.price, w.tier, w.rank, 'wpn', art(i))).join('')}</div>`
      + (wv ? `<div class="v-relic">${`<div class="pic">${art(wIdx)}</div>`}<div class="tx">${kicker('Relikt der Stufe V')}<h3>${esc(wl.names[wIdx] ?? WEAPONS[wIdx].n)}</h3><p>${esc(wl.stat(WEAPONS[wIdx], wIdx))}</p><div class="nt-rowx">${coin('crown', r.seals, 'Boss-Siegel')}${coin('gem', r.shards, SHARD_NAME)}${coin('gold', r.gold, 'Gold')}</div>
        <small class="why">${s.gear.weapon >= wIdx ? '' : esc(wv.reason || `Rang „${RANKS[fac][r.rank]}“ erreicht – die Esse glüht.`)}</small></div>${s.gear.weapon >= wIdx ? seal('check', { size: 'lg', wax: '#2f6b4a' }) : btn('Schmieden', 'forgew', { tone: 'red', disabled: !!wv.reason })}</div>` : '');
  } else if (tab === 'ruestung') {
    body = heading('Rüstung', 'Dein altes Stück nimmt Grete für den halben Preis in Zahlung')
      + `<div class="v-ladder">${ARMOR.map((a, i) => step('armor', i, a.n, [a.hp ? `+${a.hp} Leben` : '', a.armor ? `Rüstung ${fmtDec(a.armor)}` : ''].filter(Boolean).join(' · ') || 'Grundkleidung', a.price, a.tier, a.rank, 'arm', itemArt(`armor:${i}`))).join('')}</div>`;
  } else {
    const powers = (Object.keys(FACTIONS) as FactionId[]).filter((f) => SETS.some((x) => x.id === bossSetId(f)));
    const cur = powers.includes(power) ? power : powers[0], set = SETS.find((x) => x.id === bossSetId(cur))!;
    const pieces = BOSS_PIECES.filter((c) => (set.pieces as Record<string, unknown>)[c]).map((c) => {
      const id = `${set.id}_${c}`, v = g.craftView(id), d = EQUIP_BY_ID[id];
      if (!v || !d) return '';
      const r = v.recipe;
      return itemCard({ art: itemArt(`set:${id}`), name: d.n, rarity: set.rarity, tier: 5, text: CAT_LABEL[c], extra: `<div class="v-cost"><span>${glyph('crown')}${r.seals}</span><span>${glyph('gem')}${r.shards}</span><span>${glyph('gold')}${fmtInt(r.gold)}</span><span>${glyph('flag')}Ehre ${r.honor}</span></div>`,
        state: v.owned ? 'own' : undefined, stateText: 'In deinem Besitz', gate: v.owned ? '' : v.reason, a: 'forge', id, label: 'Schmieden' });
    }).join('');
    body = `<p class="v-lead">Jeder Endboss hinterlässt Siegel seiner Macht und ${esc(SHARD_NAME)}. Damit schmiedet Grete gezielt das Stück, das der Zufall dir verweigert.</p>
      <div class="v-powers" role="tablist">${powers.map((f) => `<button class="v-powerbtn${f === cur ? ' on' : ''}" data-a="power" data-id="${f}" aria-pressed="${f === cur}">${flag(f)}<b>${esc(FACTIONS[f].name)}</b><small>${sealsOf(purse, f)} Siegel</small></button>`).join('')}</div>
      ${heading(set.n, set.d)}<div class="v-goods">${pieces}</div>`;
  }
  return windowBody({
    kicker: 'Hammer, Esse, Amboss', title: 'Schmiede', aside: goldPurse(g.playerGold, coin('gem', purse.shards, SHARD_NAME)), msg,
    tabs: tabs([{ id: 'waffen', label: wl.title }, { id: 'ruestung', label: 'Rüstung' }, { id: 'relikte', label: 'Relikt-Schmiede' }], tab, 'tab'),
    body: (tab === 'relikte' ? '' : keeper('grete', 'schmiede', 'Gutes Eisen lügt nicht. Zeig mir, was du trägst, und ich sage dir, wie lange du lebst.')) + body,
    foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Markt

export type MarketTab = 'proviant' | 'sets' | 'hut' | 'schienen';
export const MARKET_TABS: MarketTab[] = ['proviant', 'sets', 'hut', 'schienen'];
export function marketView(g: Game, tab: MarketTab, setId: string, msg: string): string {
  const s = g.saveData!, key = (a: 'potion' | 'inventory', d: string) => g.input.keyLabel(g.input.getKeyBindings()[a]?.[0] ?? d);
  let body = '';
  if (tab === 'proviant') {
    const full = s.gear.potions >= PROVIANT.max;
    body = `<div class="v-ration">${`<div class="pic">${itemArt('item:proviant')}</div>`}<div class="tx">${kicker('Für den Gürtel')}<h3>${esc(PROVIANT.n)}</h3><p>Heilt ${Math.round(PROVIANT.heal * 100)} % deiner Lebenspunkte. Essen: Taste <kbd>${esc(key('potion', 'KeyH'))}</kbd></p><span class="pips">${Array.from({ length: PROVIANT.max }, (_, i) => `<i class="${i < s.gear.potions ? 'on' : ''}"></i>`).join('')}</span></div>
      <div class="nt-stack">${btn('Eine Ration', 'buy', { id: '1', sub: `${PROVIANT.price} Gold`, disabled: full })}${btn('Gürtel füllen', 'buy', { id: String(PROVIANT.max), tone: 'gilt', sub: full ? 'Alles voll' : `${fmtInt((PROVIANT.max - s.gear.potions) * PROVIANT.price)} Gold`, disabled: full })}</div></div>
      ${heading('Tränke, Stärkungen und Schiffsbedarf', `Alles landet in deinen Taschen (Taste ${key('inventory', 'KeyI')})`)}
      <div class="v-goods">${CONSUMABLES.filter((c) => c.id !== 'proviant').map((c) => { const n = itemCount(s.gear, c.id), cap = g.bagMax(c), gate = g.gateText(c.tier); return itemCard({ art: itemArt(`item:${c.id}`), name: c.n, rarity: c.rarity, tier: c.tier, text: c.d, count: `${n}/${cap}`, gate, price: g.priceAt(c.price), a: 'item', id: c.id, disabled: n >= cap }); }).join('')}</div>`;
  } else if (tab === 'sets') {
    const list = SETS.filter((x) => !x.raid && !x.endgame && tierOfSet(x) <= 3), cur = list.find((x) => x.id === setId) ?? list[0], gate = g.gateText(tierOfSet(cur));
    const own = (x: typeof cur) => (Object.keys(x.pieces) as GearCat[]).filter((c) => s.gear.loot?.includes(`${x.id}_${c}`)).length;
    body = cols('minmax(0, 17rem) minmax(0, 1fr)', `<div class="v-setlist">${list.map((x) => `<button class="v-setrow r-${x.rarity}${x === cur ? ' on' : ''}" data-a="set" data-id="${x.id}" aria-pressed="${x === cur}"><span class="sw" style="--a:${x.palette[0]};--b:${x.palette[1]}"></span><span><b>${esc(x.n)}</b><small>Stufe ${x.level} · ${own(x)} von ${Object.keys(x.pieces).length}</small></span>${tierMark(tierOfSet(x))}</button>`).join('')}</div>`,
      stack(`<div class="v-sethead r-${cur.rarity}">${kicker(`Rüstungsset ab Stufe ${cur.level}`)}<h3>${esc(cur.n)}</h3><p>${esc(cur.d)}</p>${gate ? `<small class="why">${glyph('lock')}${esc(gate)}</small>` : ''}</div>
        <div class="v-goods">${(Object.keys(cur.pieces) as GearCat[]).map((c) => { const d = EQUIP_BY_ID[`${cur.id}_${c}`]; const has = s.gear.loot?.includes(d.id); return itemCard({ art: itemArt(`set:${d.id}`), name: d.n, rarity: d.rarity ?? cur.rarity, text: `${CAT_LABEL[catOf(d)]}${d.d ? ` · ${d.d}` : ''}`, state: has ? 'own' : undefined, stateText: 'Gekauft', price: d.price, a: 'loot', id: d.id, disabled: s.player.level < (d.level ?? 1) || !!g.gateText((d.tier ?? 1) as T) }); }).join('')}</div>
        <section class="v-setbonus">${heading('Setbonus', `${own(cur)} von ${Object.keys(cur.pieces).length} Stücken in deiner Truhe`)}<ol>${setSteps(cur).map((st) => `<li class="${own(cur) >= st.n ? 'on' : ''}"><i>${st.n}</i><div><b>${st.n === Object.keys(cur.pieces).length ? 'Ganzes Set' : `Ab ${st.n} Stücken`}</b>${bonusRows(st.bonus).map((r) => `<span><strong>${esc(r.value)}</strong> ${esc(r.label)}</span>`).join('')}</div></li>`).join('')}</ol></section>`));
  } else if (tab === 'hut') {
    body = heading('Kopfbedeckungen', 'Vom Seidenkopftuch bis zum Admiralshut') + `<div class="v-goods wide">${HEADS.map((h) => itemCard({ art: `<span class="v-sg" style="--c:${h.color}">${itemArt(`head:${h.id}`)}</span>`, name: h.n, rarity: h.rarity, tier: h.tier, text: h.d, state: s.gear.heads?.includes(h.id) ? 'own' : undefined, stateText: 'Gekauft', gate: s.gear.heads?.includes(h.id) ? '' : g.gateText(h.tier, h.rank), price: h.price, a: 'head', id: h.id, label: 'Kaufen und aufsetzen' })).join('')}</div>`;
  } else {
    body = heading('Schienen, Stiefel und Schilde') + `<div class="v-goods wide">${GEAR.map((d) => { const has = s.gear.owned?.includes(d.id); return itemCard({ art: itemArt(`piece:${d.id}`), name: d.n, rarity: d.rarity, tier: d.tier, text: `${SLOT_LABEL[d.slot]} · ${d.d}`, state: has ? 'own' : undefined, stateText: 'Gekauft', gate: has ? '' : g.gateText(d.tier, d.rank), price: d.price, a: 'piece', id: d.id, label: 'Kaufen und anlegen' }); }).join('')}</div>`;
  }
  return windowBody({
    kicker: 'Stände am Hafenplatz', title: 'Markt', aside: goldPurse(g.playerGold), msg,
    tabs: tabs([{ id: 'proviant', label: 'Proviant und Tränke' }, { id: 'sets', label: 'Rüstungssets' }, { id: 'hut', label: 'Hüte' }, { id: 'schienen', label: 'Schienen und Schilde' }], tab, 'tab'),
    body, foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Kontor

type Kontor = NonNullable<ReturnType<Game['kontorView']>>;
export function kontorView(v: Kontor, sel: GoodId, msg: string): string {
  const full = v.cargo.used >= v.cargo.cap - 0.01, t = v.tariff, cur = v.rows.find((r) => r.def.id === sel) ?? v.rows[0], d = cur.def;
  const TREND = { billig: ['down', 'günstig'], normal: ['', ''], teuer: ['up', 'teuer'] } as const;
  const ware = (r: Kontor['rows'][number]) => `<button class="v-ware${r === cur ? ' on' : ''}${r.war ? ' war' : ''}" data-a="ware" data-id="${r.def.id}" aria-pressed="${r === cur}"><span class="ic">${goodsArt(r.def.id) || sign(r.def.icon)}</span><b>${esc(r.def.n)}</b><span class="pr">${fmtInt(r.buy)}</span>${TREND[r.trend][0] ? `<i class="tr ${TREND[r.trend][0]}">${TREND[r.trend][1]}</i>` : ''}${r.have ? `<em>${r.have} an Bord</em>` : ''}</button>`;
  const profit = cur.have ? Math.round((cur.sell - cur.avgCost) * cur.have) : 0;
  const marks = [cur.role === 'produce' ? chip('Überschuss: hier kaufen', { tone: 'ok' }) : cur.role === 'demand' ? chip('Gefragt: hier verkaufen', { tone: 'warn' }) : '', cur.war ? chip('Kriegsware', { tone: 'bad' }) : '', cur.embargo ? chip('Embargo', { tone: 'bad' }) : ''].join('');
  const noBuy = cur.embargo || full || cur.stock < 1, noSell = cur.embargo || cur.have < 1;
  const ago = (sec: number) => (sec < 90 ? 'eben' : sec < 3600 ? `vor ${Math.round(sec / 60)} Min` : `vor ${Math.round(sec / 3600)} Std`);
  const ports = [{ name: v.site.name, sell: cur.sell, buy: cur.buy, note: 'dieser Hafen', here: true }, ...v.ledger.slice(0, 5).filter((p) => p.buy[d.id] != null).map((p) => ({ name: p.name, sell: p.sell[d.id] ?? 0, buy: p.buy[d.id] ?? 0, note: ago(p.age), here: false }))].sort((a, b) => b.sell - a.sell);
  const top = Math.max(1, ...ports.map((p) => p.sell));
  const detail = panel(`<div class="v-warehead"><span class="big">${goodsArt(d.id) || sign(d.icon)}</span><div>${kicker(d.cat === 'rohstoff' ? 'Rohstoff' : d.cat === 'luxus' ? 'Luxusgut' : d.war ? 'Kriegsware' : 'Handelsware')}<h3>${esc(d.n)}</h3><p>${esc(d.d)}</p><div class="nt-rowx">${marks}</div></div></div>
    <div class="v-trade"><div><small>Kaufpreis</small><strong>${glyph('gold')}${fmtInt(cur.buy)}</strong><span>Vorrat ${fmtInt(cur.stock)}</span><div class="nt-rowx">${btn('1', 'buy', { id: `${d.id}|1`, disabled: noBuy, size: 'sm' })}${btn('10', 'buy', { id: `${d.id}|10`, disabled: noBuy, size: 'sm' })}${btn('Laderaum füllen', 'buy', { id: `${d.id}|9999`, disabled: noBuy, size: 'sm', tone: 'gilt' })}</div></div>
      <div><small>Verkaufserlös</small><strong>${glyph('gold')}${fmtInt(cur.sell)}</strong><span>${cur.have ? `${cur.have} an Bord` : 'Nichts an Bord'}</span><div class="nt-rowx">${btn('1', 'sell', { id: `${d.id}|1`, disabled: noSell, size: 'sm' })}${btn('10', 'sell', { id: `${d.id}|10`, disabled: noSell, size: 'sm' })}${btn('Alles verkaufen', 'sell', { id: `${d.id}|9999`, disabled: noSell, size: 'sm', tone: 'gilt' })}</div></div></div>
    ${cur.have ? facts([['Einkauf im Schnitt', `${fmtInt(Math.round(cur.avgCost))} Gold`], [profit >= 0 ? 'Gewinn beim Verkauf' : 'Verlust beim Verkauf', `<span class="${profit >= 0 ? 'good' : 'bad'}">${fmtInt(Math.abs(profit))} Gold</span>`]]) : ''}
    ${heading('Andere Häfen', ports.length > 1 ? 'Erlös beim letzten Besuch' : '')}${ports.length > 1 ? '' : '<p class="v-hint">Lege in anderen Häfen an, dann stehen ihre Preise hier.</p>'}
    <ol class="v-ports">${ports.map((p, i) => `<li class="${p.here ? 'here' : ''}${i === 0 && ports.length > 1 ? ' best' : ''}"><span><b>${esc(p.name)}</b><small>${esc(p.note)}</small></span>${bar(p.sell / top, { tone: i === 0 && ports.length > 1 ? 'ok' : 'gilt', sm: true, label: `Erlös in ${p.name}` })}<strong>${fmtInt(p.sell)}</strong></li>`).join('')}</ol>`, { tone: 'slate' });
  const tariff = t.kind === 'schwarzmarkt' ? chip(`Schwarzmarkt: ${Math.round(-t.discount * 100)} % Aufschlag`, { tone: 'bad' }) : t.discount > 0 ? chip(`Hafentarif: ${Math.round(t.discount * 100)} % Rabatt`, { tone: 'ok' }) : chip('Hafentarif: Grundpreise');
  const notes = [v.blockade ? chip('Blockade: Preise verdoppelt, Schnellreise gesperrt', { tone: 'bad' }) : '', v.cargo.war.units > 0 ? chip(`Kriegsware an Bord: ${v.cargo.war.units}`, { tone: 'warn', tip: 'In Häfen der Mächte drohen Kontrollen: Beschlagnahme und Strafe.' }) : '', v.heat > 5 ? chip(`Fahndungsdruck ${Math.round(v.heat)} von 100`, { tone: v.heat > 50 ? 'bad' : 'warn', tip: 'Sinkt mit der Zeit. Bei hohem Druck rücken Kopfgeldjäger aus.' }) : ''].join('');
  return windowBody({
    kicker: 'Handelskontor', title: v.site.name, aside: goldPurse(v.gold), msg, bodyCls: 'v-kontor',
    body: hero(scene('kontor'), `<div class="v-hold"><span>${glyph('chest')}</span><div><small>Frachtraum</small>${bar(v.cargo.used / Math.max(1, v.cargo.cap), { tone: full ? 'low' : 'gilt', text: `${fmtInt(Math.round(v.cargo.used * 10) / 10)} von ${fmtInt(v.cargo.cap)}`, label: 'Frachtraum' })}</div><div class="nt-rowx">${tariff}${notes}</div></div>`, 'v-holdhero')
      + cols('minmax(0, 1fr) minmax(0, 27rem)', `<div class="v-wares">${v.rows.map(ware).join('')}</div>`, detail),
    foot: btn('Mannschaft anheuern', 'crewTavern', { icon: 'rum' }) + btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}
export const FIRST_GOOD: GoodId = GOODS[0].id;
