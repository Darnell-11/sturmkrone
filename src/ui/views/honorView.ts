// Update 6.0 · Ruf & Ehre, Kriegsaufträge, Weltlage, Rangliste, Talismane & Erfolge, Raid-Beute: reine Ansichten.
import type { Game } from '../../core/game';
import { fmtDist, fmtInt } from '../../core/format';
import type { SaveData } from '../../core/save/types';
import { ACHIEVEMENTS } from '../../data/achievements';
import { FACTIONS, type FactionId } from '../../data/factions';
import { hostileLegends } from '../../data/legends';
import { RARITY } from '../../data/rarity';
import { TRINKETS, TRINKET_BY_ID } from '../../data/trinkets';
import { esc } from '../dom';
import { bar, btn, chip, coin, facts, glyph, heading, kicker, purse, seal, sheet, tabs, tip, windowBody, type GlyphId } from '../nautical/parts';
import { castMedal, castPoster } from '../nautical/cast';
import { flag } from '../nautical/flags';
import { lookMedal } from '../nautical/people';
import { itemArt } from './shopView';
import { goldPurse } from './townView';

// ---------------------------------------------------------------- Ruf & Ehre

export type HonorTab = 'maechte' | 'auftraege' | 'weltlage' | 'taten';
export const HONOR_TABS: HonorTab[] = ['maechte', 'auftraege', 'weltlage', 'taten'];
/** Ansehen −100 … +100 als Messing-Skala mit Zeiger */
const standing = (st: number): string => `<span class="v-stand" role="meter" aria-label="Ansehen" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="${st}"><i style="left:${((st + 100) / 2).toFixed(1)}%"></i></span>`;

export function honorView(g: Game, tab: HonorTab, msg: string): string {
  const v = g.reputationView(), war = g.warContractsView(), world = g.worldPowerView();
  let body = '';
  if (tab === 'maechte') {
    body = `<div class="v-powercards">${v.rows.map((r) => `<article class="v-power6" style="--c:${r.color}"><div class="cloth">${flag(r.id, 'big')}${r.bounty > 0 ? seal('skull', { tip: 'Auf dich ist ein Kopfgeld ausgesetzt.' }) : r.discount > 0 ? seal('crown', { wax: '#2f6b4a' }) : ''}</div>
      <h3>${esc(r.name)}</h3><p class="ti"><b>${esc(r.tier)}</b><span>${r.standing > 0 ? '+' : ''}${r.standing}</span></p>${standing(r.standing)}
      <p class="ho">${glyph('star')}${esc(r.title)}<small>Ehre ${fmtInt(r.honor)}</small></p>
      <div class="nt-rowx">${r.discount > 0 ? chip(`Hafenrabatt ${Math.round(r.discount * 100)} %`, { tone: 'ok' }) : ''}${r.id === 'marine' && v.service ? chip('Dienststatus', { tone: 'ok', tip: 'Marine-Schiffe helfen dir, Weißwacht ist dein Stützpunkt.' }) : ''}</div>
      ${r.bounty > 0 ? btn(`Kopfgeld begleichen`, 'pay', { id: r.id, tone: 'red', wide: true, size: 'sm', sub: g.inHarbor ? `${fmtInt(r.bounty)} Gold` : `${fmtInt(r.bounty)} Gold, nur im Hafen`, disabled: !(g.inHarbor && v.gold >= r.bounty) }) : ''}</article>`).join('')}</div>
      <p class="v-lead">Wer in einer Seeschlacht nur <b>eine</b> Seite beschießt, gewinnt Ehre und Ansehen. Wer <b>beide</b> angreift, erntet die größte Beute und wird überall gejagt. Ab „Freundlich“ lassen dich die Schiffe einer Macht ziehen.</p>`;
  } else if (tab === 'auftraege' && war) {
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const pay = (r: { gold: number; seals: number; honor: number; standing: number }) => `<div class="v-rew">${coin('gold', r.gold, 'Gold')}${r.seals ? coin('crown', r.seals, 'Boss-Siegel') : ''}${coin('star', `+${r.honor}`, 'Ehre')}${coin('flag', `+${r.standing}`, 'Ansehen')}</div>`;
    const STATUS = { aktiv: ['Läuft', 'hourglass'], erfuellt: ['Erfüllt', 'check'], gescheitert: ['Gescheitert', 'cross'], aufgegeben: ['Aufgegeben', 'cross'] } as const;
    type Mine = (typeof war.mine)[number];
    const prog = (c: Mine): [string, number] => (c.kind === 'abfangen' ? [`${c.done} von ${c.goal} Transportern versenkt`, c.done / Math.max(1, c.goal)] : c.kind === 'blockade' ? [c.done >= c.goal ? 'Geliefert' : 'Bring 6 Medizin oder 8 Kanonenstahl vor den Hafen', c.done / Math.max(1, c.goal)] : [`${c.merit} von ${c.need} Kriegspunkten`, c.merit / Math.max(1, c.need)]);
    const mine = war.mine.map((c) => sheet(`${seal(STATUS[c.status][1] as GlyphId, { size: 'lg', wax: c.status === 'erfuellt' ? '#2f6b4a' : c.clientColor, broken: c.status === 'gescheitert' || c.status === 'aufgegeben' })}${kicker(`${STATUS[c.status][0]}${c.status === 'aktiv' ? ` · noch ${clock(c.left)} · ${fmtDist(c.dist)}` : ''}`)}<h3 class="v-qt">${esc(c.title)}</h3>
      <p>Für ${esc(c.clientName)}${c.side ? ` als ${c.side === 'angreifer' ? 'Angreifer' : 'Verteidiger'}` : ''}.${c.note ? ` ${esc(c.note)}` : ''}</p>${bar(prog(c)[1], { tone: 'gilt', text: prog(c)[0] })}${pay(c.reward)}${c.status === 'aktiv' ? btn('Auftrag aufgeben', 'wdrop', { id: c.id, size: 'sm' }) : ''}`, 'v-quest')).join('');
    const offers = war.offers.map((o) => sheet(`${seal('swords', { size: 'lg', wax: o.clientColor })}${kicker(`${o.clientName}${o.opponent ? ` gegen ${o.opponentName}` : ''} · ${fmtDist(o.dist)}`)}<h3 class="v-qt">${esc(o.title)}</h3><p>${esc(o.text)}</p>${pay(o.reward)}${btn('Kaperbrief annehmen', 'wacc', { id: o.offerId, tone: 'red', disabled: !!o.blocked, sub: o.blocked || undefined })}`, 'v-quest')).join('');
    body = `${war.merit.length ? purse(war.merit.map((m) => `<span class="nt-coin"><i style="color:${m.color}">${glyph('flag')}</i><b>${fmtInt(m.kp)}</b><small>Kriegspunkte ${esc(m.name)}</small></span>`).join('')) : ''}
      ${mine ? heading('Deine Aufträge', `Höchstens ${war.max} zugleich`) + `<div class="v-letters">${mine}</div>` : ''}
      ${offers ? heading('Angebote der Mächte', 'Nach Entfernung') + `<div class="v-letters">${offers}</div>` : mine ? '' : `<div class="v-empty">${seal('letter', { size: 'xl' })}<h3>Keine Macht ruft um Hilfe</h3><p>Sobald eine Armada ausläuft oder eine Insel belagert wird, liegen hier versiegelte Aufträge.</p></div>`}`;
  } else if (tab === 'weltlage' && world) {
    const names = (a: string[]) => a.map(esc).join(', ');
    body = `<div class="v-worldrow">${world.rows.map((r) => {
      const ties = [r.allies.length ? ['handshake', `Bündnis mit ${names(r.allies)}`] : 0, r.coalition.length ? ['handshake', `Koalition mit ${names(r.coalition)}`] : 0, r.pacts.length ? ['scales', `Handelspakt mit ${names(r.pacts)}`] : 0, r.rivals.length ? ['eye', `Rivalität mit ${names(r.rivals)}`] : 0].filter(Boolean) as [string, string][];
      return `<article class="v-nation${r.war.length ? ' atwar' : ''}" style="--c:${r.color}">${flag(FACTION_BY_NAME(r.name) ?? 'marine', 'big')}<div class="hd"><h3>${esc(r.name)}</h3>${r.hegemon ? chip('Hegemon', { tone: 'warn' }) : ''}</div>
        <div class="v-share"><b>${r.islands}</b><small>${r.islands === 1 ? 'Insel' : 'Inseln'}${r.megas ? `, ${r.megas} davon Mega` : ''}</small>${bar(r.share, { color: r.color, sm: true, label: 'Anteil an den Rohstoffen der Welt' })}<small>${Math.round(r.share * 100)} % aller Rohstoffe</small></div>
        ${r.war.length ? `<p class="wr">${glyph('swords')}Krieg gegen ${names(r.war)}</p>` : `<p class="pc">${glyph('anchor')}Im Frieden</p>`}${ties.map(([i, x]) => `<p class="tie">${glyph((i === 'handshake' ? 'flag' : i) as GlyphId)}${x}</p>`).join('')}
        ${facts([['Kriegskasse', `${fmtInt(r.gold)} Gold`], ['Kanonenstahl', fmtInt(r.steel)], ['Hartholz', fmtInt(r.wood)], ['Armadas auf See', fmtInt(r.armadas)]])}</article>`;
    }).join('')}</div>${world.coalitions.length ? `<div class="nt-rowx">${world.coalitions.map((c) => chip(`Koalition gegen ${c.against.replace(/^Die /, 'die ')}: ${c.members.join(', ')}`, { tone: 'warn' })).join('')}</div>` : ''}
      ${heading('Chronik des Krieges')}<div class="v-chron">${([['swords', world.stats.wars, 'Kriege'], ['cannon', world.stats.battles, 'Großschlachten'], ['flag', world.stats.conquests, 'Eroberungen'], ['scales', world.stats.pacts, 'Handelspakte'], ['shield', world.stats.alliances ?? 0, 'Bündnisse'], ['anchor', world.stats.ceasefires, 'Waffenruhen']] as [GlyphId, number, string][]).map(([i, n, l]) => `<span>${glyph(i)}<b>${fmtInt(n)}</b><small>${l}</small></span>`).join('')}</div>`;
  } else {
    body = `<div class="v-chron big">${([['cannon', v.battles.joined, 'Seeschlachten erlebt'], ['flag', v.battles.sided, 'Partei ergriffen'], ['skull', v.battles.both, 'Doppelspiel']] as [GlyphId, number, string][]).map(([i, n, l]) => `<span>${glyph(i)}<b>${fmtInt(n)}</b><small>${l}</small></span>`).join('')}</div>
      ${heading('Erbeutete Baupläne', v.blueprints.length ? `Die Werft rechnet ${Math.round(v.blueprintDiscount * 100)} % weniger` : 'Ein Doppelspiel in einer Seeschlacht bringt sie')}
      <div class="v-plans">${(Object.keys(FACTIONS) as FactionId[]).filter((f) => f !== 'marine').map((f) => { const has = v.blueprints.includes(`bauplan_${f}`); return `<figure class="${has ? 'has' : ''}">${flag(f)}<figcaption>${esc(FACTIONS[f].name)}<small>${has ? 'Bauplan im Besitz' : 'Noch nicht erbeutet'}</small></figcaption></figure>`; }).join('')}</div>
      ${heading('Logbuch der Taten')}${v.log.length ? sheet(`<ol class="v-log">${v.log.map((l) => `<li>${esc(l.text)}</li>`).join('')}</ol>`, 'v-logsheet') : `<div class="v-empty">${seal('book', { size: 'xl' })}<h3>Noch ein leeres Blatt</h3><p>Jede Schlacht, in der du Partei ergreifst, steht bald hier.</p></div>`}`;
  }
  return windowBody({
    kicker: 'Was die Meere über dich erzählen', title: 'Ruf & Ehre', aside: goldPurse(v.gold), msg,
    tabs: tabs([{ id: 'maechte', label: 'Die Mächte' }, ...(war ? [{ id: 'auftraege', label: 'Kriegsaufträge', badge: war.offers.length || undefined }] : []), ...(world ? [{ id: 'weltlage', label: 'Weltlage' }] : []), { id: 'taten', label: 'Deine Taten' }], tab, 'tab'),
    body, foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}
const FACTION_BY_NAME = (n: string): FactionId | undefined => (Object.keys(FACTIONS) as FactionId[]).find((f) => FACTIONS[f].name === n);

// ---------------------------------------------------------------- Rangliste: Steckbriefe

export type RankTab = 'tafel' | 'gesucht';
export function rankingView(g: Game, tab: RankTab): string {
  const s = g.saveData!, rows = g.rankList(), place = rows.findIndex((r) => r.me) + 1, pirate = s.player.faction === 'pirat', hostile = hostileLegends(s.player.faction), max = Math.max(1, rows[0]?.ruhm ?? 1);
  const me = g.world.playerLook ?? s.player.look;
  const face = (id: string) => (id === 'me' ? '' : castMedal(`legende:${id}`, 'sm'));
  const poster = (l: (typeof hostile)[number]) => {
    const beaten = s.legends.includes(l.id), home = g.world.islandDefs.find((i) => i.id === l.home)?.name;
    return `<article class="v-wanted${beaten ? ' beaten' : ''}"><small class="top">${l.faction === 'pirat' ? 'Gesucht' : 'Marine'}</small><div class="ph">${castPoster(`legende:${l.id}`)}</div><h3>${esc(l.n)}</h3><i>${esc(l.t)}</i><p class="bio">${esc(l.bio)}</p><strong>${glyph('crown')}${fmtInt(l.ruhm)} Ruhm</strong><small>Stufe ${l.lvl}${home ? ` · kreuzt bei ${esc(home)}` : ''}</small>${beaten ? '<span class="stamp">Besiegt</span>' : ''}</article>`;
  };
  const body = tab === 'gesucht' ? `${s.progress.done.includes('k1') ? '' : '<p class="v-lead">Die Legenden nehmen dich erst ernst, wenn das Kapitel „Salz im Blut“ hinter dir liegt.</p>'}<div class="v-board">${hostile.map(poster).join('')}</div>`
    : `<div class="v-podium">${[1, 0, 2].map((i) => { const r = rows[i]; return r ? `<figure class="p${i + 1}${r.me ? ' me' : ''}"><span class="no">${i + 1}</span>${r.me ? lookMedal('me', r.n, me, { size: i ? 'lg' : 'xl' }) : castMedal(`legende:${r.id}`, i ? 'lg' : 'xl')}<figcaption><b>${esc(r.n)}</b><small>${esc(r.t)}</small><em>${fmtInt(r.ruhm)} Ruhm</em></figcaption></figure>` : ''; }).join('')}</div>
      <ol class="v-rank" start="4">${rows.slice(3).map((r, i) => `<li class="${r.me ? 'me' : ''}"><span class="no">${i + 4}</span>${r.me ? lookMedal('me', r.n, me, { size: 'sm' }) : face(r.id)}<span class="nm"><b>${esc(r.n)}</b><small>${esc(r.t)} · Stufe ${r.lvl}</small></span>${bar(r.ruhm / max, { tone: 'gilt', sm: true, label: 'Ruhm' })}<em>${fmtInt(r.ruhm)}</em></li>`).join('')}</ol>`;
  return windowBody({
    kicker: pirate ? 'Die Bruderschaft der Meere' : 'Die Offiziere der Marine', title: 'Rangliste der Legenden', sub: `Du stehst auf Platz ${place} von ${rows.length}. Besiege Legenden, um aufzusteigen.`, mark: seal(String(place), { size: 'lg' }),
    tabs: tabs([{ id: 'tafel', label: 'Rangtafel' }, { id: 'gesucht', label: 'Steckbriefe', badge: hostile.filter((l) => !s.legends.includes(l.id)).length }], tab, 'tab'), body,
    foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Talismane & Erfolge

export type TrophyTab = 'talismane' | 'erfolge';
export function trophyView(s: SaveData, tab: TrophyTab): string {
  const got = ACHIEVEMENTS.filter((a) => s.progress.flags[`ach_${a.id}`]).length, worn = s.gear.trinket ? TRINKET_BY_ID[s.gear.trinket] : null;
  const body = tab === 'talismane'
    ? `<div class="v-neck r-${worn?.rarity ?? 'gewoehnlich'}"><div class="case">${worn ? itemArt(`trinket:${worn.id}`) : glyph('gem')}</div><div>${kicker(worn ? 'Um deinen Hals' : 'Leere Kette')}<h3>${esc(worn?.n ?? 'Kein Talisman angelegt')}</h3><p>${esc(worn?.d ?? 'Legenden, Bosse, Ruinen, Geisterschiffe und Schätze lassen Talismane fallen. Einer kann dich begleiten.')}</p></div></div>
      <div class="v-vitrine">${TRINKETS.map((t) => { const has = s.gear.trinkets.includes(t.id), on = s.gear.trinket === t.id; return `<button class="v-trinket r-${t.rarity}${has ? '' : ' dark'}${on ? ' on' : ''}" ${has && !on ? `data-a="eq" data-id="${t.id}"` : 'disabled'}${tip(has ? t.d : 'Noch nicht gefunden.', has ? t.n : 'Unbekannter Talisman')}><span class="pic">${itemArt(`trinket:${t.id}`)}</span><b>${has ? esc(t.n) : '?'}</b><small>${on ? 'Angelegt' : has ? RARITY[t.rarity].n : 'Verschollen'}</small></button>`; }).join('')}</div>`
    : `<div class="v-trophies">${ACHIEVEMENTS.map((a) => { const ok = !!s.progress.flags[`ach_${a.id}`], p = a.prog ? a.prog(s) : ok ? 1 : 0; return `<article class="${ok ? 'ok' : ''}">${seal(ok ? 'star' : 'lock', { wax: ok ? '#b3862f' : '#3a332b' })}<div><b>${esc(a.n)}</b><p>${esc(a.d)}</p>${ok ? '' : bar(p, { tone: 'gilt', sm: true, label: 'Fortschritt' })}</div></article>`; }).join('')}</div>`;
  return windowBody({
    kicker: 'Kapitänskajüte · Vitrine', title: 'Talismane und Erfolge', tabs: tabs([{ id: 'talismane', label: 'Talismane', sub: `${s.gear.trinkets.length} von ${TRINKETS.length} gefunden` }, { id: 'erfolge', label: 'Erfolge', sub: `${got} von ${ACHIEVEMENTS.length} errungen` }], tab, 'tab'),
    body, foot: btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}
