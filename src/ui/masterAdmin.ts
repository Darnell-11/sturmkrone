// Update 6.0 · Fenster „Update 6.0 Master-Admin“ (Pausenmenü): alle Testknöpfe an einem Ort, nach Bereichen geordnet. Die drei früheren Seiten
// „Schiffe & Kosmetik“, „Crew & Gacha“ und „Flotte, Gacha & UI“ sind als Bereiche vollständig darin aufgegangen. Hier stehen nur Ansicht und
// Verdrahtung; was ein Knopf tut, steht in `Game.admin…` und core/masterAdmin.ts.
import { fmtInt } from '../core/format';
import type { Game } from '../core/game';
import { ADMIN_SKY, RAID_JUMPS, type RaidJump, type SkyPick } from '../core/masterAdmin';
import { ADMIN_EVO_PRESETS, ADMIN_SHIP_CLASSES, evoLabel, withBranch } from '../data/adminCosmetics';
import { FIGUREHEADS, FIGUREHEAD_IDS, SHIP_EFFECTS, SHIP_EFFECT_IDS } from '../data/shipCosmetics';
import { BRANCH_FIELD, BRANCH_LABEL, EVO_BRANCHES, type EvoBranch } from '../data/shipEvolution';
import { SHIP_CLASSES } from '../data/ships';
import type { ActNo } from '../data/storyActs';
import { moonName } from '../data/skyLook';
import { formatClock } from '../world/timeOfDay';
import { TITLE_SHOTS } from '../world/titleDirector';
import { esc } from './dom';
import { btn, btnRow, chip, glyph, type GlyphId } from './nautical/parts';
import { optRow, pickChip, railView, toolGrid, type ToolGroup } from './views/pauseView';

export const ADMIN_SECTIONS = [
  ['schnell', 'Schnellzugriff', 'star'], ['welt', 'Himmel und See', 'eye'], ['titel', 'Startbildschirm', 'crown'], ['schiff', 'Schiffe & Kosmetik', 'ship'],
  ['crew', 'Crew & Gacha', 'person'], ['flotte', 'Flotte, Gacha & UI', 'anchor'], ['raid', 'Groß-Raid', 'cannon'], ['story', 'Geschichte', 'book'],
] as const satisfies readonly (readonly [string, string, GlyphId])[];
export type AdminSection = (typeof ADMIN_SECTIONS)[number][0];
export const isAdminSection = (v: unknown): v is AdminSection => ADMIN_SECTIONS.some(([id]) => id === v);

type Act = (id: string, el: HTMLElement) => void;
export interface AdminPort {
  g: Game;
  /** Bereich mit Meldung neu zeichnen (Rollposition bleibt) */
  re(msg?: string): void;
  /** Rückkehr aus einem anderen Fenster in diesen Bereich */
  me(): void;
  /** Meldung einer Handlung, die erst später fertig wird: im Fenster, wenn es noch offen ist, sonst als Hinweis im Spiel */
  late(msg: string): void;
  tavern(back: () => void): void;
  table(tab: 'stab' | 'flotte', back: () => void): void;
}
interface Page { intro: string; stats?: [string, string][]; groups: ToolGroup[]; acts: Record<string, Act> }

const SKY_ORDER = Object.keys(ADMIN_SKY) as SkyPick[];
const gate = (why: string): string => (why ? `<p class="gate">${esc(why)}</p>` : '');

// ---------------------------------------------------------------- gemeinsame Gruppen

const skyGroup = (block: string, picks: readonly SkyPick[] = SKY_ORDER): string =>
  btnRow(picks.map((k) => btn(ADMIN_SKY[k].label, 'sky', { id: k, disabled: !!block })).join('') + btn('24-h-Orkan', 'orkan', { disabled: !!block, tone: 'red' }));
const raidGroup = (): string => btnRow(([1, 2, 3] as RaidJump[]).map((n) => btn(RAID_JUMPS[n].label, 'raidJump', { id: String(n), tone: n === 3 ? 'red' : 'dark', sub: RAID_JUMPS[n].sub })).join(''));
const sceneGroup = (): string => btnRow(TITLE_SHOTS.map((s, i) => btn(`${i + 1} · ${s.name}`, 'scene', { id: String(i) })).join(''));

/** Handlungen, die in mehreren Bereichen stehen */
const shared = (p: AdminPort): Record<string, Act> => {
  const { g, re } = p;
  return {
    sky: (id) => re(g.master.sky(id as SkyPick)),
    orkan: () => re(g.adminOrkan()),
    biolum: () => re(g.adminBiolum()),
    sockets: () => { const n = g.adminAllSockets(); re(n ? `${n} neue Socket-Teile freigeschaltet – ansehen im Kleiderschrank (Aussehen ändern).` : 'Alle Socket-Teile sind schon freigeschaltet.'); },
    riches: () => re(g.adminFleet('riches')),
    mythic: () => g.adminMythicCeremony(p.me),
    armada: () => re(g.adminFleet('armada')),
    finish: () => re(g.adminFleet('finish')),
    scene: (id) => g.master.title(+id),
    raidJump: (id) => { const why = g.master.raid(+id as RaidJump); if (why) re(why); },
  };
};

// ---------------------------------------------------------------- Bereiche

const PAGES: Record<AdminSection, (p: AdminPort) => Page | null> = {
  schnell(p) {
    const { g } = p, v = g.adminView(), f = g.fleetAdminView(), wb = v?.worldBlock ?? '';
    if (!v || !f) return null;
    return {
      intro: 'Die wichtigsten Prüfungen mit einem Klick. Alles Weitere steht links in den Bereichen.',
      stats: [['Uhrzeit', formatClock(v.time)], ['Kaperbriefe', fmtInt(f.letters)], ['Schiffe der Armada', String(f.ships)], ['Expeditionen', String(f.running)]],
      groups: [
        { title: 'Himmel und See', html: gate(wb) + btnRow(btn('Biolumineszenz sofort starten', 'biolum', { tone: 'gilt', disabled: !!wb })) + skyGroup(wb, ['sonnenaufgang', 'golden']) },
        { title: 'Vorräte und Ausrüstung', html: btnRow(btn('+500 000 Gold & +100 Kaperbriefe', 'riches', { tone: 'gilt' }) + btn('Alle Meisterstücke freischalten', 'sockets', { sub: 'Alle neuen Socket-Teile & Sets' }) + btn('Mythischer Siegel-Durchbruch', 'mythic', { tone: 'red', sub: 'Zeremonie sofort auslösen' })) },
        { title: 'Armada', html: btnRow(btn('Test-Armada spawnen', 'armada', { sub: 'Vier Schiffe mit Kapitänen und Matrosen' }) + btn('Alle Expeditionen sofort fertig', 'finish')) },
        { title: 'Direkt vor die Groß-Raid-Bastion', html: raidGroup() },
        { title: 'Startbildschirm', sub: 'Speichert und zeigt die Szene im Hauptmenü', wide: true, html: sceneGroup() },
      ],
      acts: shared(p),
    };
  },

  welt(p) {
    const { g, re } = p, v = g.adminView();
    if (!v) return null;
    const wb = v.worldBlock, w = g.world.env.weather;
    return {
      intro: 'Zeit und Wetter gelten sofort. Der Orkan und das leuchtende Meer landen nie im Spielstand.',
      stats: [['Uhrzeit', formatClock(v.time)], ['Mond', moonName(g.world.env.moon)], ...(w.forcedSeconds > 0 ? [['Orkan noch', `${Math.ceil(w.forcedSeconds / 60)} Min`] as [string, string]] : [])],
      groups: [
        { title: 'Tageszeit bei klarem Himmel', wide: true, html: gate(wb) + skyGroup(wb) },
        { title: 'Die Leuchtende See', html: btnRow(btn('Biolumineszenz sofort starten', 'biolum', { tone: 'gilt', disabled: !!wb, sub: 'Klare Nacht, das Meer ringsum antwortet mit Licht' })) },
        { title: 'Nur die Uhr stellen', sub: 'Das Wetter bleibt, wie es ist', html: btnRow([['day', 'Tag'], ['night', 'Nacht']].map(([a, l]) => btn(l, a, { disabled: !!wb })).join('')) },
      ],
      acts: { ...shared(p), day: () => re(g.adminTime('tag')), night: () => re(g.adminTime('nacht')) },
    };
  },

  titel: (p) => ({
    intro: 'Das Spiel speichert, kehrt ins Hauptmenü zurück und zeigt die gewählte Szene. „Fortsetzen“ bringt dich zurück.',
    groups: [{ title: 'Die sieben Szenen', wide: true, html: sceneGroup() }, { title: 'Selbstlauf', html: btnRow(btn('Alle sieben nacheinander', 'scenes', { sub: 'Beginnt mit der ersten Szene' })) }],
    acts: { ...shared(p), scenes: () => { p.g.master.title(0); p.g.resumeTitleScenes(); } },
  }),

  schiff(p) {
    const { g, re } = p, v = g.adminView();
    if (!v) return null;
    const sb = v.shipBlock, wb = v.worldBlock, c = v.cos, evoNow = evoLabel(v.evo), total = FIGUREHEAD_IDS.length * 2 + SHIP_EFFECT_IDS.length;
    return {
      intro: 'Klasse und Ausbaustufen gelten nur für diese Sitzung, gespeichert bleibt dein eigenes Schiff.',
      stats: [['Stücke verdient', `${v.earned} von ${total}`], ['nur über das Werkzeug', String(c.admin)], ['Rumpf, Segel, Kanonen', evoNow]],
      groups: [
        { title: 'Schiffsklasse', sub: v.realTier !== v.tier ? `Gespeichert bleibt deine ${SHIP_CLASSES[v.realTier]?.n ?? ''}` : undefined, html: `${gate(sb)}<div class="chips" role="group" aria-label="Schiffsklasse">${ADMIN_SHIP_CLASSES.map((k) => pickChip('cls', k.tier, `${k.tier + 1} · ${k.name}`, v.tier === k.tier, { dis: sb })).join('')}</div>` },
        { title: 'Ausbaustufen', html: optRow('Schnellwahl', ADMIN_EVO_PRESETS.map((x) => pickChip('evo', x.label, x.label, evoNow === x.label, { dis: sb })).join('') + (v.evoOverride ? pickChip('evoOwn', 'own', 'Eigene', false, { dis: sb }) : ''))
          + EVO_BRANCHES.map((b) => optRow(BRANCH_LABEL[b].n, [1, 2, 3, 4, 5].map((t) => pickChip('branch', `${b}:${t}`, String(t), v.evo[BRANCH_FIELD[b]] === t, { dis: sb })).join(''))).join('') },
        { title: 'Galionsfigur', wide: true, html: optRow('Figur', pickChip('fig', 'keine', 'Keine', !c.fig) + FIGUREHEAD_IDS.map((id) => pickChip('fig', id, FIGUREHEADS[id].name, c.fig === id, { lock: !c.own.figs.includes(id) })).join(''))
          + optRow('Fassung', pickChip('gold', '0', 'Basis', !c.gold, { dis: c.fig ? '' : 'Erst eine Galionsfigur wählen.' }) + pickChip('gold', '1', 'Mythic-Gold', c.gold, { dis: c.fig ? '' : 'Erst eine Galionsfigur wählen.' })) },
        { title: 'Schiffs-Effekt', html: `<div class="chips" role="group" aria-label="Schiffs-Effekt">${pickChip('fx', 'aus', 'Aus', !c.fx) + SHIP_EFFECT_IDS.map((id) => pickChip('fx', id, SHIP_EFFECTS[id].name, c.fx === id, { lock: !c.own.fx.includes(id) })).join('')}</div>${c.gm ? '' : '<p class="gate">Figuren und Effekte zeigt nur das fertig gebaute Schiff. Das Modell lädt noch.</p>'}` },
        { title: 'Freischaltungen', sub: 'Getrennt vom Verdienten gespeichert', html: btnRow(btn('Alles freischalten', 'unlock', { tone: 'gilt', sub: 'Galionsfiguren, Gold-Fassungen, Effekte' }) + btn('Alle neuen Socket-Teile & Sets freischalten', 'sockets') + btn('Admin-Freischaltungen zurücksetzen', 'reset')) },
        { title: 'Schaden', wide: true, html: btnRow(btn('Schadens-Test (Lecks)', 'leaks', { disabled: !!wb, sub: 'Zwei Lecks an der Wasserlinie' })) },
      ],
      acts: {
        ...shared(p),
        unlock: () => re(g.adminUnlockAll()),
        reset: () => re(g.adminReset()),
        // 4.9.8c-13: erst das Gold-Master-Modell der Klasse laden, dann wechseln (nie ein Alt-Modell als Platzhalter)
        cls: (id) => { re('Schiff wird geladen …'); void g.adminSetShipReady(+id).then((m) => p.late(m)); },
        evo: (id) => { const x = ADMIN_EVO_PRESETS.find((y) => y.label === id); if (x) re(g.adminSetEvo(x.evo)); },
        evoOwn: () => re(g.adminSetEvo(null)),
        branch: (id) => { const [b, t] = id.split(':'); if ((EVO_BRANCHES as readonly string[]).includes(b)) re(g.adminSetEvo(withBranch(v.evo, b as EvoBranch, +t))); },
        fig: (id) => re(g.adminEquip('fig', id === 'keine' ? null : id) || (id === 'keine' ? 'Am Bug sitzt keine Galionsfigur.' : 'Diese Galionsfigur ist schon angebracht.')),
        gold: (id) => { if ((id === '1') !== c.gold) re(g.adminEquip('gold', null)); },
        fx: (id) => re(g.adminEquip('fx', id === 'aus' ? null : id) || (id === 'aus' ? 'Es brennt kein Schiffs-Effekt.' : 'Dieser Effekt brennt schon.')),
        leaks: () => re(g.adminLeaks()),
      },
    };
  },

  crew(p) {
    const { g, re } = p, v = g.crewAdminView();
    if (!v) return null;
    const c = v.crew;
    return {
      intro: 'Alles wirkt sofort auf deinen Spielstand. Der Spieler-Simulator gilt nur für diese Sitzung.',
      stats: [['Kaperbriefe', fmtInt(v.letters)], ['Kaper-Münzen', fmtInt(v.coins)], ['Schmuck', String(v.trinkets)], ['Offiziere', String(v.officers)], ['Moral', v.v?.moraleLabel ?? 'keine']],
      groups: [
        { title: 'Taverne', html: btnRow(btn('+100 Briefe & Schmuck-Set', 'letters', { tone: 'gilt' }) + btn('Volle Mythische/Elite-Crew + volle Matrosen', 'elite') + btn('Mythischer Siegel-Durchbruch', 'mythic', { tone: 'red' })) },
        { title: 'Mannschaft', html: btnRow(btn('Moral auf Legendär', 'morale') + btn('Test: Verwundung', 'wound') + btn('Test: Gefallen', 'fallen') + btn('Test: Vertrag ablaufend', 'expire')) },
        { title: 'Schiff und Entern', html: btnRow(btn('Sofort-Leck Zone 3', 'leak') + btn('Test: Enter-Übersicht öffnen (mit Loot & verwundeter Crew)', 'boardTest')) },
        { title: '8-Spieler-Verdrängung', sub: `${c.size} Plätze: ${c.players} Spieler, ${c.officers.length} Offiziere, ${c.sailors.length} Matrosen`, html: optRow('Spieler an Bord', [1, 2, 3, 4, 5, 6, 7, 8].map((n) => pickChip('sim', n, String(n), v.sim === n)).join('')) },
        { title: 'Fenster', wide: true, html: btnRow(btn('Taverne öffnen', 'tavern', { icon: 'rum' }) + btn('Kartentisch öffnen', 'table', { icon: 'map' })) },
      ],
      acts: {
        ...shared(p),
        letters: () => re(g.adminCrew('letters')),
        elite: () => re(g.adminCrew('elite')),
        morale: () => re(g.adminCrew('morale')),
        wound: () => re(g.adminCrew('wound')),
        fallen: () => re(g.adminCrew('fallen')),
        expire: () => re(g.adminCrew('expire')),
        leak: () => re(g.adminCrew('leak')),
        boardTest: () => g.adminBoardingTest(p.me),
        sim: (id) => re(g.adminCrew('sim', +id)),
        tavern: () => p.tavern(p.me),
        table: () => p.table('stab', p.me),
      },
    };
  },

  flotte(p) {
    const { g, re } = p, v = g.fleetAdminView();
    if (!v) return null;
    return {
      intro: 'Alles wirkt sofort auf deinen Spielstand. Der Mehrspieler-Simulator gilt nur für diese Sitzung.',
      stats: [['Hartholz', fmtInt(v.wood)], ['Kaperbriefe', fmtInt(v.letters)], ['Schiffe der Armada', String(v.ships)], ['davon auf See', String(v.atSea)], ['Expeditionen', String(v.running)], ['Logbücher', String(v.logs)]],
      groups: [
        { title: 'Vorräte und Taverne', html: btnRow(btn('+500 000 Gold & +100 Kaperbriefe', 'riches', { tone: 'gilt' }) + btn('+500 Hartholz', 'wood', { sub: 'Direkt in den Frachtraum' }) + btn('Test: Mythische Gacha-Zeremonie sofort auslösen (inkl. Siegel-Durchbruch)', 'mythic', { tone: 'red' })) },
        { title: 'Armada', html: btnRow(btn('Test-Armada spawnen', 'armada', { sub: 'Schaluppe 1/1/1, Fregatte 3/3/3, Leviathan 5/5/5 mit Kapitänen und Matrosen, dazu eine Brigg 2/2/2 im Hafen' }) + btn('Alle laufenden Expeditionen sofort abschließen', 'finish')) },
        { title: 'Multiplayer-Schiffs-Simulator', sub: `Jetzt ${v.players} Spielerschiff${v.players === 1 ? '' : 'e'} und ${v.cap} KI-Begleiter (Regel 4−N)`, html: optRow('Spielerschiffe', [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => pickChip('sim', n, n ? String(n) : 'echt', v.sim === n)).join('')) },
        { title: 'Entern', html: btnRow(btn('Test: Enter-Übersicht öffnen (mit Loot & verwundeter Crew)', 'boardTest')) },
        { title: 'Fenster', wide: true, html: btnRow(btn('Taverne öffnen', 'tavern', { icon: 'rum' }) + btn('Kartentisch öffnen', 'table', { icon: 'map' }) + btn('Hafenmeister öffnen', 'harbor', { icon: 'anchor' })) },
      ],
      acts: {
        ...shared(p),
        wood: () => re(g.adminFleet('wood')),
        sim: (id) => re(g.adminFleet('sim', +id)),
        boardTest: () => g.adminBoardingTest(p.me),
        tavern: () => p.tavern(p.me),
        table: () => p.table('flotte', p.me),
        harbor: () => g.openHarborMaster('buy', p.me),
      },
    };
  },

  raid(p) {
    const { g, re } = p, id = g.master.fortId, forts = g.master.forts(), cur = forts.find((f) => f.def.id === id), run = g.world.raid;
    return {
      intro: 'Beginnt eine echte Belagerung an der gewählten Stelle. Ein Sieg zählt wie jeder andere, ein Rückzug bringt dich an den Ausgangsort zurück.',
      stats: cur ? [['Ziel', cur.def.name], ['Macht', cur.power], ['Stufe der Festung', String(cur.def.level ?? 15)], ['Deine Stufe', String(g.saveData?.player.level ?? 1)]] : undefined,
      groups: [
        { title: 'Festung', wide: true, sub: run ? 'Eine Belagerung läuft, das Ziel steht fest' : undefined, html: `<div class="chips" role="group" aria-label="Festung">${forts.map((f) => pickChip('fort', f.def.id, f.def.name, f.def.id === id, { dis: run && f.def.id !== id ? 'Erst die laufende Belagerung beenden.' : '' })).join('')}</div>` },
        { title: 'Direkt vor die Bastion', wide: true, html: raidGroup() },
        { title: 'Vorher stark machen', wide: true, html: btnRow(btn('Volle Mythische/Elite-Crew + volle Matrosen', 'elite') + btn('Test-Armada spawnen', 'armada') + btn('Alle Meisterstücke freischalten', 'sockets')) },
        ...(run ? [{ title: 'Laufende Belagerung', html: btnRow(btn('Belagerung abbrechen', 'raidOff', { tone: 'red' })) }] : []),
      ],
      acts: {
        ...shared(p),
        fort: (x) => { g.master.pickFort(x); re(`Ziel gewählt: ${forts.find((f) => f.def.id === x)?.def.name ?? 'Festung'}.`); },
        elite: () => re(g.adminCrew('elite')),
        raidOff: () => { g.resume(); g.world.retreatRaid(); },
      },
    };
  },

  story(p) {
    const { g, re } = p, block = g.master.storyBlock(), list = g.master.chapters(), now = list.find((c) => c.state === 'laeuft'), step = now && g.questSys?.step(now.id);
    const past = (id: string) => list.find((c) => c.id === id)?.state !== 'offen';
    const acts = [1, 2, 3] as ActNo[];
    return {
      intro: 'Vorspulen wirkt dauerhaft auf diesen Spielstand: übersprungene Kapitel gelten als erledigt und bleiben ohne Lohn. Zurück geht es nicht.',
      stats: now ? [['Laufendes Kapitel', now.title], ['Stelle', now.label]] : [['Hauptgeschichte', list.every((c) => c.state === 'erledigt') ? 'abgeschlossen' : 'noch nicht begonnen']],
      groups: [
        { title: 'Zum Ziel', sub: step?.text, wide: true, html: gate(block) + btnRow(btn('Schiff zum Ziel bringen', 'goal', { tone: 'gilt', icon: 'map', disabled: !!block || !now })) },
        { title: 'Akt beginnen', wide: true, html: btnRow(acts.map((a) => btn(g.master.actName(a), 'chapter', { id: g.master.actStart(a), disabled: !!block || past(g.master.actStart(a)) })).join('')) },
        ...acts.map((a): ToolGroup => ({
          title: g.master.actName(a), wide: true,
          html: `<div class="chips" role="group" aria-label="${esc(g.master.actName(a))}">${list.filter((c) => c.act === a).map((c) => (c.state === 'offen' ? pickChip('chapter', c.id, c.title, false, { dis: block }) : chip(c.title, { tone: c.state === 'laeuft' ? 'warn' : 'ok', dot: true, tip: c.state === 'laeuft' ? 'Läuft gerade' : 'Erledigt' }))).join('')}</div>`,
        })),
      ],
      acts: { ...shared(p), chapter: (id) => re(g.master.storyTo(id)), goal: () => re(g.master.goalTravel()) },
    };
  },
};

/** Fenster eines Bereichs samt Handlungen (null: kein Spielstand) */
export function masterAdmin(sec: AdminSection, p: AdminPort, msg: string): { html: string; acts: Record<string, Act> } | null {
  const page = PAGES[sec](p);
  if (!page) return null;
  return {
    html: railView({
      kicker: 'Werkzeug zum Ausprobieren', title: 'Update 6.0 Master-Admin', sub: page.intro, gold: p.g.playerGold, msg,
      nav: ADMIN_SECTIONS.map(([id, l, icon]) => `<button role="tab" data-a="sec" data-id="${id}" aria-selected="${id === sec}"${id === sec ? ' data-focus' : ''}>${glyph(icon)}<span>${esc(l)}</span></button>`).join(''),
      body: toolGrid(page.groups, page.stats),
    }),
    acts: page.acts,
  };
}
