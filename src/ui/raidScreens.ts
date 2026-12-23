// Raids im Nautik-Design (6.0, Phase 5.2): Raid-Planer am Kartentisch (Zielliste, Angriffskarte, Landungstruppe, Kajüten-Kasse, Trophäen-Offiziere),
// „Festung erobert!“ mit der Wahl zwischen Plündern und Flagge und das Siegesbild eines gestürmten Außenpostens. Reine HTML-Bausteine; Daten aus
// `core/raidCommand.ts`, Aktionen verdrahtet `Menus`.
import { fmtDist, fmtInt } from '../core/format';
import type { FortressWin, OutpostWin, PlannerView } from '../core/raidCommand';
import { RARITY_INFO, ROLE_INFO, TRINKET_SLOT_INFO } from '../crew/crewData';
import { officerDef } from '../crew/crewOfficers';
import type { Trinket } from '../crew/crewTypes';
import { LAND_ROLES } from '../raid/landingRules';
import { KIND_LABEL, SKULL_WORD, holderName, raidOpen, type LootLine, type Skulls } from '../raid/raidCatalog';
import type { ApproachView, MarkKind } from '../raid/raidChart';
import type { RaidTally } from '../raid/raidDirector';
import { KASSE_CAP } from '../raid/raidSave';
import type { Spoils, SpoilsResult } from '../raid/raidSpoils';
import { esc } from './dom';
import { bar, btn, btnRow, chip, coin, facts, glyph, heading, medal, panel, seal, sheet, stars, tip, windowBody, type GlyphId } from './nautical/parts';
import { officerMedal } from './nautical/people';

const SCENES = `${import.meta.env.BASE_URL}ui/scenes/`;
const LOOT_ICON: Record<LootLine['icon'], GlyphId> = { gold: 'gold', xp: 'star', holz: 'plank', nachschub: 'rum', brief: 'letter', schmuck: 'gem', ausruestung: 'shield', siegel: 'crown', tribut: 'coins', offizier: 'person' };
const KIND_ICON: Record<string, GlyphId> = { schmuggler: 'lock', wachposten: 'cannon', handel: 'scales', festung: 'shield', kaiser: 'crown' };
const skulls = (n: Skulls): string => `<span class="rd-skulls" aria-label="${n} von 5 Totenköpfen">${Array.from({ length: 5 }, (_, i) => glyph('skull', i < n ? 'on' : '')).join('')}</span>`;
const mins = (s: number): string => `${Math.max(1, Math.ceil(s / 60))} Minuten`;

const MARK: Record<MarkKind, readonly [GlyphId, string]> = {
  landung: ['anchor', 'Landung'], batterie: ['cannon', 'Batterie'], moerser: ['flame', 'Mörser'], lager: ['skull', 'Lager'], boss: ['skull', 'Endboss'],
};
const at = (u: number, v: number): string => `style="left:${u}%;top:${v}%"`;
/** Tor in der Legende: dasselbe goldene Zeichen wie in der Mauer */
const GATE_KEY = '<svg class="nt-g" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 12h5M18 12h5" stroke="#b7a383" stroke-width="5"/><path d="M6 12h12" stroke="#ffcf6a" stroke-width="3.4"/><path d="M6 5.500v13M18 5.500v13" stroke="#ffcf6a" stroke-width="3.6" stroke-linecap="round"/></svg>';
/** Windrose der Karte: Norden oben, Strahlen in heller und dunkler Hälfte, Gradring */
const ROSE = ((): string => {
  const p = (r: number, a: number): string => `${(50 + Math.sin(a) * r).toFixed(1)} ${(50 - Math.cos(a) * r).toFixed(1)}`, T = Math.PI * 2;
  const rays = (n: number, off: number, len: number, waist: number, side: 1 | -1): string => Array.from({ length: n }, (_, i) => { const a = off + (i / n) * T; return `M50 50L${p(waist, a + (side * Math.PI) / n)}L${p(len, a)}Z`; }).join('');
  const ticks = Array.from({ length: 32 }, (_, i) => `M${p(31, (i / 32) * T)}L${p(i % 4 ? 33.5 : 35, (i / 32) * T)}`).join('');
  return `<svg class="rd-rose" viewBox="0 0 100 100" aria-hidden="true"><circle class="g" cx="50" cy="50" r="31"/><path class="g" d="${ticks}"/><path class="l" d="${rays(4, T / 8, 27, 8, -1)}"/><path class="d" d="${rays(4, T / 8, 27, 8, 1)}"/>`
    + `<path class="l" d="${rays(4, 0, 38, 8.5, -1)}"/><path class="d" d="${rays(4, 0, 38, 8.5, 1)}"/><circle class="m" cx="50" cy="50" r="3.4"/><text x="50" y="10.500">N</text></svg>`;
})();

/** Angriffskarte: das gemalte Ortsblatt der Zielinsel (`Menus` hängt es in `data-isle` ein), darüber Mauerringe, Anmarsch, Landung, Batterien und Endboss */
export function raidChart(c: ApproachView | null): string {
  if (!c) return `<div class="rd-map"><div class="rd-chart fog">${ROSE}<p>Auf keiner Karte verzeichnet</p></div></div>`;
  const kinds = (Object.keys(MARK) as MarkKind[]).filter((k) => c.marks.some((m) => m.kind === k)), two = c.ways.length > 1;
  const way = (w: ApproachView['ways'][number]): string => `<path class="rd-halo" d="${w.d}"/><path class="rd-route t-${w.tone}" d="${w.d}" marker-end="url(#rd-tip-${w.tone})"/>`;
  const tip2 = (t: string, col: string): string => `<marker id="rd-tip-${t}" viewBox="0 0 10 10" refX="6.5" refY="5" markerWidth="5.4" markerHeight="5.4" orient="auto"><path d="M0.6 0.8 9.6 5 0.6 9.2 2.9 5Z" fill="${col}" stroke="#1c0d08" stroke-width="0.8"/></marker>`;
  const dot = (t: { u: number; v: number }, r: number): string => `<circle cx="${t.u}" cy="${t.v}" r="${r}"/>`, lead = c.marks.filter((m) => m.lead).map((m) => `M${m.u} ${m.v}L${m.lead!.u} ${m.lead!.v}`).join('');
  // Festungswerk: dunkle Fassung, heller Stein, Türme; Tore golden in der Mauer
  const fort = c.walls || c.towers.length ? `<g class="rd-fort">${c.court ? `<path class="co" d="${c.court}"/>` : ''}<path class="w0" d="${c.walls}"/><g class="t0">${c.towers.map((t) => dot(t, 1.7)).join('')}</g><path class="w1" d="${c.walls}"/><g class="t1">${c.towers.map((t) => dot(t, 1.05)).join('')}</g></g>` : '';
  const gates = c.gates.length ? `<g class="rd-gates"><path class="w0" d="${c.gates.map((g) => g.d).join('')}"/><path class="w1" d="${c.gates.map((g) => g.d).join('')}"/></g>` : '';
  return `<div class="rd-map"><div class="rd-chart" data-isle="${esc(c.isle)}" data-size="${c.size}">${ROSE}
    <svg class="rd-ways" viewBox="0 0 100 100" aria-hidden="true"><defs>${tip2('rot', '#ff6a50')}${tip2('gold', '#ffd078')}</defs>${fort}${c.ways.map(way).join('')}${gates}${lead ? `<path class="rd-lead0" d="${lead}"/><path class="rd-lead" d="${lead}"/><g class="rd-spot">${c.marks.filter((m) => m.lead).map((m) => dot(m.lead!, 0.9)).join('')}</g>` : ''}</svg>
    ${c.gates.map((g) => `<span class="rd-gate" ${at(g.u, g.v)}${tip(g.label, 'Tor')}></span>`).join('')}
    ${c.marks.map((m) => `<span class="rd-mk k-${m.kind}" ${at(m.u, m.v)}${tip(m.label, MARK[m.kind][1])}>${glyph(MARK[m.kind][0])}</span>`).join('')}
    ${two ? c.ways.map((w) => `<span class="rd-tag t-${w.tone}" ${at(w.u, w.v)}${tip(w.tag === 'A' ? 'Durchs Seetor in den Burghafen' : 'Vom Strand durch die Viertel', `Weg ${w.tag}`)}>${w.tag}</span>`).join('') : ''}</div>
    ${kinds.length ? `<ul class="rd-key">${kinds.map((k) => `<li class="k-${k}">${glyph(MARK[k][0])}${MARK[k][1]}</li>`).join('')}${c.gates.length ? `<li class="k-tor">${GATE_KEY}Tor</li>` : ''}</ul>` : '<p class="rd-key none">Lager und Türme sind noch nicht ausgekundschaftet: Segle einmal dicht heran.</p>'}</div>`;
}

const STEPS: Record<'ueberfall' | 'festung' | 'kaiser', readonly (readonly [GlyphId, string, string])[]> = {
  ueberfall: [
    ['cannon', 'Küstentürme', 'Zwei Geschütztürme und die Wache vor dem Strand ausschalten'],
    ['anchor', 'Landung', 'Mit Offizieren und Enter-Matrosen an den Strand'],
    ['swords', 'Lager stürmen', 'Die Garnison in Wellen, dann ihr Hauptmann'],
    ['chest', 'Beutekiste', 'Gold, Vorräte, Kaperbrief und Schmuck'],
  ],
  festung: [
    ['ship', 'Seeblockade', 'Haupt-Seebatterien und Wachflotte brechen; Mörser zielen auf glühende Kreise im Wasser'],
    ['swords', 'Sturm durchs Tor', 'Vom Strand durch Bastionen und Viertel; [F1] ruft das Bombardement der Flotte'],
    ['skull', 'Endboss', 'Kegel- und Ringschläge mit Vorwarnung, Phasen bei 60\u00a0% und 25\u00a0%'],
  ],
  kaiser: [
    ['ship', 'Seesperre', 'Wachgeschwader und Ketten-Bastionen vor der Bucht'],
    ['shield', 'Festungsringe', 'Ring um Ring bis zum Thron, deine Offiziere an der Seite'],
    ['crown', 'Kaiser', 'Drei Phasen, angekündigte Schläge, ein Thronschatz'],
  ],
};

const lootRow = (l: readonly LootLine[]): string => `<ul class="rd-loot">${l.map((x) => `<li${x.rarity ? ` style="--rc:var(--nt-r-${x.rarity})"` : ''}>${glyph(LOOT_ICON[x.icon])}<span>${esc(x.text)}</span></li>`).join('')}</ul>`;

/** Landungstruppe: Schalter „begleiten / Schiff bewachen“ und wer mitkommt */
function troopHtml(v: Pick<PlannerView, 'mode' | 'party'>, sub: string): string {
  const mode = (id: 'begleiten' | 'wache', icon: GlyphId, t: string, s: string) => `<button class="rd-mode${v.mode === id ? ' on' : ''}" data-a="rdMode" data-id="${id}" aria-pressed="${v.mode === id}">${glyph(icon)}<span><b>${t}</b><small>${s}</small></span></button>`;
  const crew = v.party.filter((u) => u.kind === 'offizier'), sailors = v.party.length - crew.length;
  const troop = v.mode === 'begleiten'
    ? v.party.length
      ? `<div class="rd-troop">${crew.map((u) => { const d = officerDef(u.def ?? '') ?? null; return `<div class="rd-man" style="--rc:var(--nt-r-${u.rarity})">${d ? officerMedal(d, { size: 'sm' }) : medal({ name: u.name, rarity: u.rarity, size: 'sm' })}<b>${esc(u.name)}</b><small>${esc(LAND_ROLES[u.role].label)}</small></div>`; }).join('')}
        ${sailors ? `<div class="rd-man sea"><span class="rd-hands">${glyph('person')}<b>${sailors}</b></span><b>Enter-Matrosen</b><small>Klinge</small></div>` : ''}</div>`
      : '<p class="rd-none">Niemand ist einsatzbereit: Besetze Posten oder versorge deine Verwundeten.</p>'
    : '<p class="rd-none">Alle bleiben an Bord: Die Crew hält Kanonen, Eimer und Segel besetzt, du kämpfst allein an Land.</p>';
  return `${heading('Landungstruppe', sub)}<div class="rd-modes">${mode('begleiten', 'swords', 'An Land begleiten', 'Offiziere und Enter-Trupp kämpfen mit')}${mode('wache', 'anchor', 'Schiff bewachen', 'Die Crew bleibt auf ihren Posten')}</div>${troop}`;
}
const stepList = (steps: readonly (readonly [GlyphId, string, string])[]): string => `<ol class="rd-steps">${steps.map(([g, t, d], i) => `<li><span class="rd-num">${'ⅠⅡⅢⅣ'[i]}</span>${glyph(g)}<b>${t}</b><small>${d}</small></li>`).join('')}</ol>`;

/** Reiter „Insel-Raids“ des Kartentischs */
export function plannerHtml(v: PlannerView, sel: string | null, filter: 'alle' | 'klein' | 'gross', chart: ApproachView | null, startBlock: string | null): string {
  const list = v.list.filter((x) => filter === 'alle' || (filter === 'gross') === (x.entry.size === 'gross'));
  const cur = v.list.find((x) => x.entry.id === sel) ?? list[0] ?? v.list[0], e = cur.entry, open = raidOpen(cur);
  const known = cur.status !== 'unentdeckt';
  const row = (x: PlannerView['list'][number]): string => {
    const hid = x.status === 'unentdeckt', q = x.entry;
    return `<button class="rd-row${q.id === e.id ? ' on' : ''} s-${x.status}${q.size === 'gross' ? ' big' : ''}" data-a="rdSel" data-id="${esc(q.id)}" aria-pressed="${q.id === e.id}">
      <span class="rd-ico">${glyph(hid ? 'eye' : KIND_ICON[q.kind])}</span>
      <span class="rd-nm"><span class="rd-ln"><b>${hid ? 'Unbekannte Küste' : esc(q.name)}</b><small class="rd-st">${hid ? '' : x.status === 'bereit' ? (x.risky ? 'gewagt' : 'bereit') : esc({ laeuft: 'läuft', ruhe: mins(x.rest), besetzt: 'deine Flagge', gesperrt: 'gesperrt' }[x.status as 'ruhe'] ?? '')}</small></span><span class="rd-ln"><small>${hid ? 'Noch nicht entdeckt' : `${q.name === x.def.name ? '' : `${esc(x.def.name)} · `}${esc(fmtDist(x.dist))}`}</small>${skulls(q.skulls)}</span></span></button>`;
  };
  const f = (id: string, label: string) => `<button class="nt-chip rd-f${filter === id ? ' on' : ''}" data-a="rdFilter" data-id="${id}" aria-pressed="${filter === id}">${label}</button>`;
  const steps = STEPS[e.size === 'ueberfall' ? 'ueberfall' : e.kind === 'kaiser' ? 'kaiser' : 'festung'];
  const go = !known ? '' : e.kind === 'festung' && open
    ? btn('Belagerung vorbereiten', 'rdSiege', { id: e.id, tone: 'gilt', icon: 'swords', disabled: !!startBlock, tip: startBlock ?? undefined }) + btn('Kurs setzen', 'rdCourse', { id: e.id, icon: 'map' })
    : btn('Kurs setzen', 'rdCourse', { id: e.id, tone: open ? 'gilt' : 'dark', icon: 'map' });
  const k = v.kasse, full = k.gold + k.holz + k.nachschub > 0;
  return `<div class="rd-plan">
    <aside class="rd-list"><div class="rd-filter">${f('alle', 'Alle')}${f('klein', 'Überfälle')}${f('gross', 'Groß-Raids')}</div><div class="rd-rows nt-noscroll">${list.map(row).join('')}</div></aside>
    <section class="rd-dossier nt-panel slate">
      <div class="rd-top">${known ? raidChart(chart) : raidChart(null)}
        <div class="rd-head"><p class="nt-kicker">${known ? `${KIND_LABEL[e.kind]} · ${e.kind === 'schmuggler' || !cur.holder ? 'Freibeuter' : esc(holderName(cur.holder))}` : 'Unentdeckt'}</p>
          <h3 class="nt-title">${known ? esc(e.name) : 'Unbekannte Küste'}</h3>
          <div class="rd-tags">${skulls(e.skulls)}<b>${SKULL_WORD[e.skulls]}</b>${chip(cur.text, { tone: open ? 'ok' : cur.status === 'gesperrt' ? 'bad' : 'warn', dot: true })}</div>
          <p class="rd-info">${known ? esc(e.info) : 'Segle näher heran oder kaufe Seekarten, dann erscheint der Ort hier mit Wache und Beute.'}</p>
          ${known ? facts([['Gegenstufe', `${e.level}${v.level + 3 < e.level ? ' · über deiner Stufe' : ''}`], ['Dauer', `${e.minutes[0]} bis ${e.minutes[1]} Minuten`], [e.size === 'gross' ? 'Endboss' : 'Hauptmann', esc(e.captain)], ['Deine Siege', String(cur.wins)]]) : ''}
        </div></div>
      ${btnRow(go, 'rd-go')}
      ${known ? `${stepList(steps)}
      ${heading('Beute', cur.wins ? 'Ort schon einmal genommen' : 'Erster Sieg mit voller Kiste')}${lootRow(cur.loot)}` : ''}
    </section>
    <section class="rd-side">
      ${panel(troopHtml(v, 'an Land'))}
      ${panel(`${heading('Kajüten-Kasse', 'Tribut')}<div class="rd-kasse">${coin('gold', fmtInt(k.gold), 'Gold')}${coin('plank', k.holz, 'Hartholz')}${coin('rum', k.nachschub, 'Nachschub')}</div>${bar(k.gold / KASSE_CAP.gold, { tone: 'gilt', sm: true, label: 'Füllstand' })}${btn('Tribut abholen', 'rdKasse', { icon: 'coins', wide: true, disabled: !full, tip: full ? undefined : 'Hisse deine Flagge auf einer eroberten Festung, dann sammelt sich hier Tribut.' })}`)}
    </section>
    <section class="rd-trophies">${heading('Trophäen-Offiziere', 'Fünf Legenden folgen nur, wer Festungen nimmt')}<div class="rd-tros">${v.trophies.map((t) => {
      const d = officerDef(t.officer), have = t.stars > 0, frac = t.next ? t.have / t.next : 1;
      return `<article class="nt-card rd-tro${have ? ' have' : ''}"${tip(t.story, t.name)}>${d ? officerMedal(d, { size: 'md' }) : ''}<div><b>${esc(t.name)}</b><small>${esc(d ? ROLE_INFO[d.role].label : '')}</small>${stars(t.stars)}<p>${t.next ? `${esc(t.text)} <em>${t.have}/${t.next}</em>` : 'Alle Sterne verliehen'}</p>${bar(frac, { tone: 'gilt', sm: true })}</div></article>`;
    }).join('')}</div></section></div>`;
}

// ------------------------------------------------------------------ Lage-Tafel vor der Belagerung

export interface SiegeBrief {
  name: string; power: string; epithet: string; reason: string; allowed: boolean; level: number; playerLevel: number; first: boolean;
  own: number; max: number; mercs: number; mercRoom: number; price: number; gold: number; msg: string;
}
/** Lage-Tafel: Festung, drei Phasen, zwei Wege an Land, Flotte und Landungstruppe; „Belagerung beginnen“ startet die Seeblockade */
export function siegeHtml(b: SiegeBrief, v: Pick<PlannerView, 'mode' | 'party'>, chart: ApproachView | null): string {
  const cost = b.mercs * b.price;
  const way = (icon: GlyphId, t: string, tag: string, d: string) => `<article class="nt-card rd-way">${glyph(icon)}<div><b>${t}</b><small>${tag}</small><p>${d}</p></div></article>`;
  return windowBody({
    kicker: `${b.power} · ${b.epithet}`, title: `Belagerung von ${b.name}`, sub: b.reason, mark: seal('swords', { size: 'lg' }),
    aside: coin('gold', fmtInt(b.gold), 'Gold'), msg: b.msg,
    body: `<div class="rd-siege">
      <section class="nt-panel slate rd-lage"><div class="rd-top">${raidChart(chart)}<div class="rd-head">${facts([['Gegenstufe', `${b.level}${b.playerLevel + 3 < b.level ? ' · weit über deiner Stufe' : ''}`], ['Deine Stufe', String(b.playerLevel)], ['Dauer', '15 bis 25 Minuten'], ['Beute', b.first ? 'Erster Sieg, volle Kiste' : 'Wiederholung, vier Fünftel']])}
        <p class="rd-info">Wer fällt oder sein Schiff verliert, zieht sich zurück: Das Flaggschiff kehrt um, die Festung bleibt stehen und du kannst es erneut versuchen.</p></div></div>
        ${stepList(STEPS.festung)}
        <div class="rd-routes">${way('cannon', 'Weg A · Durchs Seetor', 'kurz und wuchtig', 'Seetor und Mauerflügel mit den Schiffskanonen einreißen und an den Burgstegen anlegen. Wenige, dafür starke Verteidiger.')}${way('anchor', 'Weg B · Über den Strand', 'lang, voller Gegner', 'Landen, durch das zerbrochene Bastions-Tor und vier Viertel hinauf zur Burg. Hauptmänner führen die Verbände.')}</div></section>
      <section class="rd-side">${panel(troopHtml(v, 'wer mit dir an Land geht'))}
        ${panel(`${heading('Flotte', `höchstens ${b.max} Begleiter`)}${facts([['Eigene Begleitschiffe', String(b.own)], ['Söldner-Eskorten', b.mercs ? `${b.mercs} · ${fmtInt(cost)} Gold` : '0']])}<p class="rd-info">Begleiter greifen aus der Flanke an und folgen deinen Signalen im Befehlsrad [G]. Vor Anker feuern sie auf [F1] das Bombardement.</p>
          ${btnRow(btn('Eskorte anheuern', 'merc', { size: 'sm', sub: `${fmtInt(b.price)} Gold`, disabled: b.mercRoom - b.mercs <= 0 || b.gold < cost + b.price }) + btn('Abbestellen', 'unmerc', { size: 'sm', tone: 'ghost', disabled: b.mercs <= 0 }))}`)}</section></div>`,
    foot: btn('Zurück', 'back', { tone: 'ghost' }) + btn('Belagerung beginnen', 'go', { tone: 'gilt', icon: 'swords', disabled: !b.allowed }),
  });
}

// ------------------------------------------------------------------ Siegesbilder

const trinketCard = (t: Trinket): string => `<article class="nt-card rd-prize r-${t.rarity}" style="--rc:var(--nt-r-${t.rarity})">${glyph('gem')}<b>${esc(t.name)}</b><small>${RARITY_INFO[t.rarity].label} · ${esc(TRINKET_SLOT_INFO[t.slot].label)}</small></article>`;
function prizes(s: Spoils, r: SpoilsResult): string {
  const big = (g: GlyphId, n: string, l: string, cls = '') => `<article class="nt-card rd-prize ${cls}">${glyph(g)}<b>${n}</b><small>${l}</small></article>`;
  return `<div class="rd-prizes">${s.gold ? big('gold', fmtInt(s.gold), 'Gold', 'gold') : ''}${s.letters ? big('letter', `${s.letters}`, s.letters === 1 ? 'Goldener Kaperbrief' : 'Goldene Kaperbriefe', 'gold') : ''}
    ${s.holz ? big('plank', `${s.holz}`, 'Hartholz', 'gold') : ''}${s.nachschub ? big('rum', `${s.nachschub}`, 'Nachschub', 'gold') : ''}
    ${r.trinkets.map(trinketCard).join('')}${r.gear.map((n) => `<article class="nt-card rd-prize gear">${glyph('shield')}<b>${esc(n)}</b><small>Ausrüstung</small></article>`).join('')}</div>`;
}
function newOfficers(r: SpoilsResult): string {
  return r.trophies.map((t) => {
    const d = officerDef(t.officer);
    return d ? `<div class="rd-newoff">${officerMedal(d, { size: 'lg' })}<div><p class="nt-kicker">${t.fresh ? 'Trophäen-Offizier' : 'Neuer Stern'}</p><b>${esc(t.name)}</b><small>${esc(ROLE_INFO[d.role].label)}</small>${stars(t.stars)}</div></div>` : '';
  }).join('');
}

/** Raid-Bilanz für das Siegesbild */
export interface FortressScene { name: string; boss: string; seconds: number; tally: RaidTally | null; loot: readonly { label: string; color: string; note: string; icon: GlyphId }[]; tribute: { gold: number; holz: number; nachschub: number; minutes: number } | null; plunder: { gold: number; letters: string } }

/** „Festung erobert!“: Bild, Bilanz, persönliche Beute und die Wahl */
export function fortressHtml(s: FortressScene): string {
  const t = s.tally;
  const mm = `${Math.floor(s.seconds / 60)}:${String(Math.floor(s.seconds % 60)).padStart(2, '0')}`;
  const line = t ? facts([['Dauer', mm], ['Schiffe versenkt', String(t.ships)], ['Batterien eingerissen', String(t.batteries)], ['Verteidiger besiegt', String(t.kills)], ['Schaden deiner Crew', fmtInt(t.crewDmg)], ['Salven der Flotte', String(t.salvos)]]) : '';
  return `<div class="nt-win-body rd-body"><div class="rd-win"><div class="nt-hero rd-hero${line || s.loot.length ? ' low' : ''}"><img src="${SCENES}orkan.webp" alt="" draggable="false">${seal('crown', { size: 'xl' })}<p class="nt-kicker">${esc(s.boss)} ist gefallen</p><h2 class="nt-title">Festung erobert!</h2><p class="nt-sub">${esc(s.name)} liegt dir zu Füßen. Was geschieht mit ihr?</p></div>
    ${line || s.loot.length ? `<div class="rd-sum">${line ? panel(heading('Bilanz') + line, { tone: 'slate' }) : ''}${s.loot.length ? panel(`${heading('Aus der Burg', 'nur für dich gewürfelt')}<ul class="rd-loot">${s.loot.map((l) => `<li style="--rc:${l.color}">${glyph(l.icon)}<span>${esc(l.label)}${l.note ? ` <small>${esc(l.note)}</small>` : ''}</span></li>`).join('')}</ul>`, { tone: 'slate' }) : ''}</div>` : ''}
    <div class="rd-choice${s.tribute ? '' : ' one'}">
      <button class="nt-card rd-pick plunder" data-a="plunder" data-focus>${seal('swords', { size: 'lg' })}<b>${s.tribute ? 'Komplett plündern' : 'Den Thronschatz bergen'}</b><span class="rd-big">${glyph('gold')} rund ${fmtInt(s.plunder.gold)}</span>
        <ul class="rd-loot"><li style="--rc:var(--nt-gilt-hi)">${glyph('letter')}<span>${s.plunder.letters} Goldene Kaperbriefe</span></li><li style="--rc:var(--nt-r-episch)">${glyph('gem')}<span>Offiziers-Schmuck, Episch oder besser</span></li><li style="--rc:var(--nt-r-episch)">${glyph('shield')}<span>Ausrüstung mit Sockeln, Episch oder besser</span></li><li>${glyph('plank')}<span>Hartholz und Nachschub</span></li></ul><small>${s.tribute ? 'Alles auf einmal. Die Mauern bleiben leer zurück, bis die Besatzung heimkehrt.' : 'Der Kaiser kehrt zurück, sein Schatz nicht.'}</small></button>
      ${s.tribute ? `<button class="nt-card rd-pick flag" data-a="flag">${seal('flag', { size: 'lg', wax: 'var(--nt-wax-gilt)' })}<b>Sturmkrone-Flagge hissen</b><span class="rd-big">${glyph('coins')} ${fmtInt(s.tribute.gold)} je Tribut</span>
        <ul class="rd-loot"><li>${glyph('plank')}<span>dazu ${s.tribute.holz} Hartholz und ${s.tribute.nachschub} Nachschub, immer wieder</span></li><li>${glyph('coins')}<span>sammelt sich in der Kajüten-Kasse, abzuholen am Kartentisch</span></li><li>${glyph('anchor')}<span>sicherer Hafen mit Werft für ${s.tribute.minutes} Minuten Spielzeit</span></li><li style="--rc:var(--nt-wax)">${glyph('swords')}<span>die alte Macht versucht die Rückeroberung</span></li></ul><small>Deine Flagge weht auf dem höchsten Turm und auf der Seekarte.</small></button>` : ''}
    </div></div></div>`;
}

/** Nach der Wahl: was in die Kajüte wandert */
export function fortressDoneHtml(w: FortressWin): string {
  const flag = w.choice === 'flagge';
  return `<div class="nt-win-body rd-body"><div class="rd-win"><div class="nt-hero rd-hero small"><img src="${SCENES}${flag ? 'pier' : 'kontor'}.webp" alt="" draggable="false">${seal(flag ? 'flag' : 'chest', { size: 'lg', wax: flag ? 'var(--nt-wax-gilt)' : undefined })}<h2 class="nt-title">${flag ? `${esc(w.entry.name)} trägt deine Flagge` : `${esc(w.entry.name)} ist geplündert`}</h2>
    <p class="nt-sub">${flag ? 'Der Tribut sammelt sich in der Kajüten-Kasse. Halte die Augen offen: Die alte Macht rüstet zur Rückeroberung.' : 'Kisten, Truhen und Siegel stapeln sich an Deck. Zurück bleiben leere Mauern.'}</p></div>${prizes(w.spoils, w.result)}${newOfficers(w.result)}
    ${btnRow(btn('Weiter', 'ok', { tone: 'gilt' }), 'rd-go')}</div></div>`;
}

/** Siegesbild eines gestürmten Außenpostens (Urkunde) */
export function outpostHtml(p: OutpostWin): string {
  return windowBody({
    kicker: `${KIND_LABEL[p.entry.kind]} · ${SKULL_WORD[p.entry.skulls]}`, title: `${p.entry.name} ist genommen!`, sub: `${p.entry.captain} streckt die Waffen. Deine Flagge weht über dem Lager.`, mark: seal('swords', { size: 'lg' }),
    body: `<div class="rd-win">${prizes(p.spoils, p.result)}${newOfficers(p.result)}${sheet(`<p>${p.spoils.first ? 'Erster Sieg an diesem Ort: Der Goldene Kaperbrief lag obenauf.' : 'Die Garnison hatte seit dem letzten Mal wieder Vorräte angelegt.'} In ${mins(p.readyIn)} Spielzeit steht hier eine neue Wache.${p.downed.length ? ` ${p.downed.length === 1 ? 'Ein Mitglied deiner Truppe wurde' : `${p.downed.length} aus deiner Truppe wurden`} verwundet und erholt sich an Bord.` : ' Niemand aus deiner Truppe ging zu Boden.'}</p>`)}</div>`,
    foot: btn('Weiter', 'ok', { tone: 'gilt' }),
  });
}
