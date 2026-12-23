// Update 6.0 · Hafen, Gespräch, Schrein, Rat der Gesandten, Begegnungen, Erzähltafeln und Rückfragen: reine Ansichten (Zeichenketten).
// Die Handlungen (data-a) verdrahtet `menus.ts`; Regeln und Preise kommen fertig aus `Game`.
import type { Game } from '../../core/game';
import { fmtInt } from '../../core/format';
import { PLEDGE_TEXT, type CouncilCard } from '../../data/allegiance';
import type { FactionId } from '../../data/factions';
import { SHRINE_PRICE } from '../../data/items';
import { TOWN_NPCS, type QuestDef, type ShopKind, type TownNpcDef } from '../../data/quests';
import type { IslandDef } from '../../data/regions';
import { esc } from '../dom';
import type { EncounterView } from '../menus';
import { btn, btnRow, chip, coin, cols, glyph, heading, kicker, purse, seal, sheet, stack, windowBody, type GlyphId } from '../nautical/parts';
import { castMedal, castPoster } from '../nautical/cast';
import { flag } from '../nautical/flags';
import { scene, storyScene, type SceneId } from '../nautical/scenes';

export const goldPurse = (gold: number, extra = ''): string => purse(coin('gold', gold, 'Gold') + extra);

/** Bildkachel: Szene mit Beschriftung, als Knopf */
export function tile(o: { a: string; id?: string; img: SceneId; title: string; sub?: string; icon: GlyphId; alert?: boolean; cls?: string }): string {
  return `<button class="v-tile${o.cls ? ` ${o.cls}` : ''}" data-a="${o.a}"${o.id ? ` data-id="${o.id}"` : ''}><img src="${scene(o.img)}" alt="" decoding="async" draggable="false">`
    + `<span class="ic">${glyph(o.icon)}</span><span class="cap"><b>${esc(o.title)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>${o.alert ? `<span class="al">${seal('!', { size: 'sm' })}</span>` : ''}</button>`;
}

// ---------------------------------------------------------------- Hafen

export function harborView(g: Game, def: IslandDef | null, msg: string, o: { council: boolean; mark: (id: string) => '' | '!' | '?' }): string {
  const town = !def || def.kind === 'town', h = g.harborStanding(), name = def?.name ?? 'Ankerglück', occ = def ? g.islandOccupation(def.id) : null;
  const alert = !!g.crewCmd.hudView()?.alert;
  const terms: string[] = [];
  if (h) {
    if (h.surcharge > 0) terms.push(chip(`Schwarzmarkt: ${Math.round(h.surcharge * 100)} % Aufschlag`, { tone: 'bad' }));
    else if (h.discount > 0) terms.push(chip(`${Math.round(h.discount * 100)} % Hafenrabatt`, { tone: 'ok', tip: 'Gilt für Werft, Munition, Bett und Waren.' }));
    else terms.push(chip('Grundpreise', { tip: 'Mit mehr Ansehen und Ehre gibt es Hafenrabatt bis 25 %.' }));
    if (h.blueprints > 0) terms.push(chip(`Baupläne: Werft −${Math.round(h.blueprints * 100)} %`, { tone: 'ok' }));
  }
  const left = `<div class="v-harbor"><img src="${scene(town ? 'stadt' : 'pier')}" alt="" draggable="false" decoding="async"><div class="in">
    ${h ? `<div class="v-power">${flag(h.id as FactionId)}<div><small>Hafenmacht</small><b>${esc(h.name)}</b><span>${esc(h.tier)}</span></div></div><div class="nt-rowx">${terms.join('')}</div>` : ''}
    ${occ ? `<p class="v-occ">${glyph('flag')}<span><b>In deiner Hand</b>noch ${esc(occ.text)}</span></p>` : ''}
    ${!town && def?.info ? `<p class="v-lore">${esc(def.info)}</p>` : ''}
    <div class="v-harbor-foot">${btn('Rasten bis zum Morgen', 'rest', { icon: 'hourglass', sub: `${fmtInt(g.restPrice())} Gold`, wide: true })}${btn('Schneiderei & Spiegel', 'look', { icon: 'eye', sub: 'Aussehen, Farben, Kleiderschrank', wide: true })}${btn('Ruf & Ehre', 'rep', { icon: 'crown', wide: true })}</div></div></div>`;
  const places = `<div class="v-tiles">
    ${tile({ a: 'yard', img: 'werft', title: 'Werft', sub: 'Schiff, Ausbau, Munition', icon: 'hammer' })}
    ${tile({ a: 'tavern', img: 'taverne', title: 'Taverne', sub: 'Kaperbriefe, Matrosen', icon: 'rum', alert })}
    ${tile({ a: 'crew', img: 'see', title: 'Kartentisch', sub: 'Offiziere, Moral, Armada', icon: 'map' })}
    ${tile({ a: 'smith', img: 'schmiede', title: 'Schmiede', sub: 'Klingen, Rüstung, Relikte', icon: 'swords' })}
    ${tile({ a: 'market', img: 'markt', title: 'Markt', sub: 'Proviant, Sets, Hüte', icon: 'chest' })}
    ${tile({ a: 'kontor', img: 'kontor', title: 'Kontor', sub: 'Handel und Frachtraum', icon: 'scales' })}
    ${tile({ a: 'shrine', img: 'schrein', title: 'Faji-Schrein', sub: 'Talentpunkte', icon: 'flame' })}
    ${tile({ a: 'ashore', img: 'pier', title: 'An Land gehen', sub: 'Durch die Stadt laufen', icon: 'person' })}</div>`;
  const people = town ? heading('Bewohner', 'Wer ein Siegel trägt, hat etwas für dich') + `<div class="v-faces">${TOWN_NPCS.map((n) => {
    const m = o.mark(n.id);
    return `<button class="v-face${m ? ' has' : ''}" data-a="talk" data-id="${n.id}">${castMedal(n.id, 'sm')}<span><b>${esc(n.name)}</b><small>${esc(n.title)}</small></span>${m ? seal(m, { size: 'sm', wax: m === '?' ? '#2f6b4a' : undefined }) : ''}</button>`;
  }).join('')}</div>` : '';
  const council = o.council ? `<div class="v-call">${seal('flag', { size: 'lg' })}<div><b>Der Rat der Gesandten erwartet dich</b><p>Fünf Mächte bieten dir ihr Banner. Diese Wahl triffst du nur einmal.</p></div>${btn('Zum Rat', 'council', { tone: 'gilt' })}</div>` : '';
  return windowBody({
    kicker: 'Vor Anker', title: `Hafen von ${name}`, aside: goldPurse(g.playerGold), msg, bodyCls: 'v-harborwin',
    body: cols('minmax(0, 20rem) minmax(0, 1fr)', left, stack(council + places + people)),
    foot: btn('Ablegen', 'leave', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Gespräch

const rewards = (q: QuestDef): string => `<div class="v-rew">${coin('gold', q.reward.gold, 'Gold')}${coin('star', q.reward.xp, 'Erfahrung')}${coin('crown', q.reward.fame, 'Ruhm')}${q.reward.sp ? coin('gem', q.reward.sp, q.reward.sp > 1 ? 'Talentpunkte' : 'Talentpunkt') : ''}</div>`;

/** Wer gerade nichts zu vergeben hat, erzählt, was am Kai umgeht: wer Arbeit hat, wie es um die Mächte steht. Alles echte Lage, nichts Erfundenes */
export function quayTalk(npc: string, world: { id: string; name: string; war: string[]; islands: number }[], mark: (id: string) => '' | '!' | '?'): string {
  const rows = TOWN_NPCS.filter((n) => n.id !== npc && mark(n.id)).slice(0, 2).map((n) => `<li>${castMedal(n.id, 'sm')}<span><b>${esc(n.name)}</b><small>${mark(n.id) === '?' ? 'wartet auf deinen Bericht.' : 'sucht eine helfende Hand.'}</small></span></li>`);
  const at = world.find((r) => r.war.length), big = [...world].sort((a, b) => b.islands - a.islands)[0];
  if (at) rows.push(`<li>${flag(at.id as FactionId)}<span><b>Krieg auf See</b><small>${esc(at.name)} kämpft gegen ${esc(at.war.join(' und '))}.</small></span></li>`);
  else if (big) rows.push(`<li>${flag(big.id as FactionId)}<span><b>Ruhige Meere</b><small>Keine Macht führt Krieg. Die meisten Inseln unter einer Flagge: ${esc(big.name)} (${big.islands}).</small></span></li>`);
  return rows.length ? `<div class="v-quay">${heading('Was man am Kai erzählt')}<ul>${rows.join('')}</ul></div>` : '';
}

export function dialogView(g: Game, npc: TownNpcDef, o: { line: string; done: QuestDef[]; offers: QuestDef[]; running: { q: QuestDef; step: string }[]; msg: string; mark?: (id: string) => '' | '!' | '?' }): string {
  const shop: Record<ShopKind, [string, GlyphId]> = {
    smith: ['Waffen und Rüstung ansehen', 'swords'], market: ['Waren ansehen', 'chest'], shrine: ['Zum Faji-Schrein', 'flame'], shipyard: ['Zur Werft', 'hammer'],
    tavern: ['Rasten bis zum Morgen', 'hourglass'], harbor: ['Seekarte aufschlagen', 'map'],
  };
  const done = o.done.map((q) => sheet(`${seal('check', { size: 'lg', wax: '#2f6b4a' })}${kicker('Auftrag erfüllt')}<h3 class="v-qt">${esc(q.title)}</h3><p>„${esc(q.outro)}“</p>${rewards(q)}`, 'v-quest done')).join('');
  const offers = o.offers.map((q) => sheet(`${seal(q.main ? 'crown' : 'letter', { size: 'lg' })}${kicker(q.main ? 'Hauptgeschichte' : 'Auftrag')}<h3 class="v-qt">${esc(q.title)}</h3><p>„${esc(q.intro)}“</p>${rewards(q)}${btn('Auftrag annehmen', 'accept', { id: q.id, tone: 'red' })}`, 'v-quest')).join('');
  const running = o.running.map(({ q, step }) => `<div class="v-run">${glyph('hourglass')}<span><b>${esc(q.title)}</b><small>${esc(step)}</small></span></div>`).join('');
  const acts = [
    npc.shop ? btn(shop[npc.shop][0], 'shop', { icon: shop[npc.shop][1], wide: true, sub: npc.shop === 'tavern' ? `${fmtInt(g.restPrice())} Gold` : undefined }) : '',
    npc.shop === 'tavern' ? btn('Rekrutierungstisch', 'recruit', { icon: 'letter', wide: true, sub: 'Kaperbriefe und Matrosen' }) : '',
  ].join('');
  const dice = npc.shop === 'tavern' ? `<div class="v-dice">${glyph('dice')}<span><b>Würfeln mit Baldo</b><small>Höherer Wurf gewinnt den doppelten Einsatz.</small></span>${btnRow([20, 50, 200].map((b) => btn(`${b} Gold`, 'dice', { id: String(b), size: 'sm', disabled: g.playerGold < b })).join(''))}</div>` : '';
  return windowBody({
    kicker: npc.title, title: npc.name, aside: goldPurse(g.playerGold), msg: o.msg, bodyCls: 'v-talk',
    body: `<div class="v-talkpic">${castPoster(npc.id, '', true)}</div><div class="v-talktxt">${o.done.length ? '' : `<p class="v-say">„${esc(o.line)}“</p>`}${done}${offers}${running ? heading('Offene Aufträge') + running : ''}${acts ? `<div class="v-acts">${acts}</div>` : ''}${dice}${done || offers || running ? '' : quayTalk(npc.id, g.worldPowerView()?.rows ?? [], o.mark ?? (() => ''))}</div>`,
    foot: btn('Auf Wiedersehen', 'bye', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Schrein

export function shrineView(g: Game, msg: string): string {
  const s = g.saveData!, price = SHRINE_PRICE(s.gear.shrine);
  return windowBody({
    kicker: 'Über den Dächern der Stadt', title: 'Faji-Schrein', aside: goldPurse(g.playerGold, coin('gem', g.freeTalentPoints(), 'Freie Punkte')), msg, bodyCls: 'v-shrine',
    body: `<img class="bg" src="${scene('schrein')}" alt="" draggable="false" decoding="async"><div class="in"><p class="v-say">„Gib dem Schrein Gold, und er gibt dir einen Funken Faji zurück. Je öfter du kommst, desto mehr verlangt er.“</p>
      <button class="v-offer" data-a="buy"${g.playerGold < price ? ' disabled' : ''}>${seal('flame', { size: 'xl', wax: '#2b6f8f' })}<span><b>Einen Talentpunkt erbitten</b><small>${s.gear.shrine ? `${s.gear.shrine}-mal hast du schon geopfert` : 'Deine erste Opfergabe'}</small></span><strong>${glyph('gold')}${fmtInt(price)}</strong></button></div>`,
    foot: btn('Talente und Kampfkünste', 'tree', { icon: 'book' }) + btn('Zurück', 'back', { tone: 'gilt', focus: true }),
  });
}

// ---------------------------------------------------------------- Rat der Gesandten

export function councilView(cards: CouncilCard[], msg: string): string {
  const open = cards.filter((c) => !c.locked), shut = cards.filter((c) => c.locked);
  const col = (c: CouncilCard) => `<article class="v-envoy" style="--c:${c.color}">${flag(c.id, 'big')}${castMedal(`gesandt:${c.id}`, 'lg')}
    <h3>${esc(c.name)}</h3><small class="ep">${esc(c.epithet)}</small><p class="mo">„${esc(c.motto)}“</p><p class="en">${esc(c.envoy)}</p>
    <p class="pi">${esc(c.pitch)}</p><ul>${c.strengths.split(' · ').map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${c.situation ? `<p class="si">${esc(c.situation)}</p>` : ''}
    ${btn('Die Treue schwören', 'pick', { id: c.id, tone: 'gilt', wide: true })}</article>`;
  return windowBody({
    kicker: 'Ratssaal von Ankerglück', title: 'Der Rat der Gesandten', sub: 'Fünf Gesandte, fünf Banner, ein Schwur. Die Wahl gilt für immer.', msg, bodyCls: 'v-council',
    body: `<div class="v-envoys">${open.map(col).join('')}</div>${shut.map((c) => `<div class="v-sealed">${flag(c.id)}<b>${esc(c.name)}</b><span>${esc(c.lockText)}</span>${seal('lock', { wax: '#4a5a72' })}</div>`).join('')}`,
    foot: btn('Bedenkzeit erbitten', 'later', { focus: true }),
  });
}

export function pledgeView(c: CouncilCard, campaign: string): string {
  const [head, rest] = PLEDGE_TEXT.split(' — ');
  return windowBody({
    kicker: 'Rat der Gesandten · Schwur', title: `Treue zu ${c.name}?`, bodyCls: 'v-pledge',
    body: sheet(`<div class="fl">${flag(c.id, 'big')}</div><p class="oath"><b>${esc(head)}</b> ${esc(rest ?? '')}</p><ul>
      <li>${glyph('shield')}Kriegsschiffe, Hafenwachen, Trupps und Inseln von ${esc(c.name)} sind deine Verbündeten. Deine Angriffe schaden ihnen nicht.</li>
      <li>${glyph('swords')}Wer mit ${esc(c.name)} im Krieg liegt, ist dein Feind.</li>
      <li>${glyph('letter')}Depeschen rufen dich zu Kriegseinsätzen: Verteidigung, Invasion, Geleitschutz und Sabotage.</li>
      <li>${glyph('book')}Der Feldzug „${esc(campaign)}“ öffnet sich, sobald Grimmbart geschlagen ist.</li>
      <li>${glyph('lock')}Ein Teamwechsel ist danach nicht mehr möglich.</li></ul>${seal('crown', { size: 'xl', wax: c.color })}`),
    foot: btn('Zurück zum Rat', 'no', { focus: true }) + btn(`Ich schwöre ${c.name} die Treue`, 'yes', { tone: 'red' }),
  });
}

// ---------------------------------------------------------------- Begegnungen, Wahl, Erzähltafel, Rückfrage

/** passendes Stimmungsbild aus Anlass und Text */
const encounterScene = (t: string): SceneId => (/schmuggl|nacht|mond/i.test(t) ? 'nacht' : /sturm(?!krone|zahn)|notruf|schiffbr|orkan/i.test(t) ? 'orkan' : /insel|schatz|ufer/i.test(t) ? 'pier' : 'see');
interface Choice { id: string; label: string; sub?: string; tag?: string; price?: number; button?: string; disabled?: string; danger?: boolean; color?: string }
const choiceCards = (list: Choice[]): string => `<div class="v-choices">${list.map((c, i) => `<article class="v-choice${c.disabled ? ' off' : ''}${c.danger ? ' danger' : ''}"${c.color ? ` style="--c:${c.color}"` : ''}>${seal(c.danger ? 'skull' : String(i + 1), { wax: c.danger ? undefined : c.color })}
  <h3>${esc(c.label)}</h3>${c.sub ? `<p>${esc(c.sub)}</p>` : ''}${c.price !== undefined ? `<strong>${glyph('gold')}${fmtInt(c.price)} Gold</strong>` : c.tag ? `<strong>${esc(c.tag)}</strong>` : ''}${c.disabled ? `<small class="why">${glyph('lock')}${esc(c.disabled)}</small>` : ''}
  ${btn(c.button ?? 'Wählen', 'pick', { id: c.id, tone: c.danger ? 'red' : 'gilt', wide: true, disabled: !!c.disabled })}</article>`).join('')}</div>`;

export function encounterView(e: EncounterView): string {
  return windowBody({
    kicker: e.kicker, title: e.title, msg: e.msg, bodyCls: 'v-enc',
    body: `<div class="v-encpic"><img src="${scene(encounterScene(`${e.kicker} ${e.title} ${e.text}`))}" alt="" draggable="false"><p class="v-say">${esc(e.text)}</p>${e.info ? `<small>${esc(e.info)}</small>` : ''}</div>${choiceCards(e.choices.map((c) => ({ ...c, danger: c.kind === 'danger', color: e.color })))}`,
    foot: btn(e.closeLabel ?? 'Später', 'close', { focus: true }),
  });
}

export const choiceView = (v: { kicker: string; title: string; text: string; choices: { id: string; label: string; sub: string; tag?: string; color: string; button: string }[] }): string => windowBody({
  kicker: v.kicker, title: v.title, sub: v.text, bodyCls: 'v-enc', body: choiceCards(v.choices),
});

export const storyView = (title: string, text: string, over = '', art = ''): string => {
  const [head, name] = over ? [over, title] : title.includes(' · ') ? title.split(/ · (.*)/) : ['Sturmkrone', title];
  return `<div class="v-story"><img src="${art ? storyScene(art) : scene(encounterScene(`${title} ${text}`))}" alt="" draggable="false"><div class="tx">${kicker(head)}<h2 class="nt-title">${esc(name)}</h2><div class="nt-rule"></div>${text.split('\n').map((p) => `<p>${esc(p)}</p>`).join('')}${btn('Weiter', 'go', { tone: 'gilt', focus: true })}</div></div>`;
};

/** Rückfrage bzw. Meldung: kleine Urkunde mit Siegel */
export const askView = (title: string, text: string, foot: string, mark: GlyphId = 'anchor'): string => `<div class="v-ask">${seal(mark, { size: 'lg' })}${title ? `<h2 class="nt-title">${esc(title)}</h2>` : ''}<p>${esc(text)}</p><div class="nt-rowx">${foot}</div></div>`;
