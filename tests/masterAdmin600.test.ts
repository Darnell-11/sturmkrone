// Update 6.0 · Master-Admin: jeder Knopf jedes Bereichs hat eine Handlung und wird hier einmal gedrückt; dazu die reinen Regeln hinter Himmel, Groß-Raid
// und Kapitel-Sprung. Die drei früheren Admin-Seiten müssen vollständig darin aufgegangen sein.
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { emptyCosmetics } from '../src/data/shipCosmetics';
import { STORY_CHAIN } from '../src/data/storyActs';
import { createPalette, samplePalette } from '../src/world/timeOfDay';
import { TITLE_SHOTS } from '../src/world/titleDirector';
import { createSave } from '../src/core/save/types';
import { ADMIN_SKY, MasterAdmin, skipToChapter, type MasterAdminHost, type RaidJump, type SkyPick } from '../src/core/masterAdmin';
import { emptyStory } from '../src/story/storyState';
import { ADMIN_SECTIONS, masterAdmin, type AdminPort, type AdminSection } from '../src/ui/masterAdmin';

const read = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
const SECTIONS = ADMIN_SECTIONS.map(([id]) => id);

// ---------------------------------------------------------------- Attrappen

const RAID_ISLES = [
  { id: 'albion_f', name: 'Kanalfeste', x: 4000, z: 0, r: 260, factionId: 'england', level: 14 },
  { id: 'marine_f', name: 'Weißhafen', x: -3000, z: 500, r: 280, factionId: 'marine', level: 16 },
];
const ISLES = [...RAID_ISLES, { id: 'ankerglueck', name: 'Ankerglück', x: 0, z: 0, r: 120 }];

function fakeWorld() {
  const log: string[] = [];
  const weather = { forcedSeconds: 0, force: (id: string, s: number) => { log.push(`force ${id} ${s}`); weather.forcedSeconds = s; }, setState: (id: string) => { log.push(`wetter ${id}`); } };
  const w = {
    log, islandDefs: ISLES, playerPos: { x: 100, z: 40 }, prologueRunning: false,
    raid: null as null | { def: { id: string }; over: boolean; progressStage: number; originPos: { x: number; z: number; heading: number }; skipTo(p: number): unknown },
    env: { time: 3, moon: 0, weather }, isRaidIsland: (d: { id: string }) => d.id.endsWith('_f'),
    faceYaw: (y: number) => { log.push(`blick ${y.toFixed(2)}`); }, teleport: (x: number, z: number) => { log.push(`schiff ${Math.round(x)}/${Math.round(z)}`); },
    abortRaid: () => { log.push('abbruch'); w.raid = null; }, retreatRaid: () => { log.push('rückzug'); }, adminLand: (x: number, z: number) => { log.push(`landgang ${x}/${z}`); return true; }, adminBay: (x: number, z: number) => { log.push(`bucht ${Math.round(x)}/${Math.round(z)}`); },
    docking: { dropLadder: () => { log.push('leiter'); return true; } }, travelToPort: (id: string) => { log.push(`hafen ${id}`); return id !== 'marine_f'; },
    ship: { cls: { W: 8 }, resetDamage: () => { log.push('dicht'); } }, naval: { freeWater: (x: number) => x > 0 },
  };
  return w;
}
const raidOf = (w: ReturnType<typeof fakeWorld>, id: string, stage = 1) => ({
  def: { id }, over: false, progressStage: stage, originPos: { x: 7, z: 9, heading: 0 },
  skipTo: (p: number) => { w.log.push(`vorspulen ${p}`); return { ship: { x: 50, z: 60, heading: 0 }, foot: p === 3 ? { x: 1, z: 2, yaw: 0 } : null }; },
});

function fakeAdmin(over: Partial<MasterAdminHost> = {}) {
  const w = fakeWorld(), save = createSave('Mira', 'pirat', 'test'), story = emptyStory(), titles: number[] = [];
  save.progress.done.push('rat');
  const isDone = (id: string) => save.progress.done.includes(id), isActive = (id: string) => save.progress.quests.some((q) => q.id === id);
  const h: MasterAdminHost = {
    save: () => save, world: w as never, quests: () => ({ isDone, isActive, step: () => ({ text: 'Sprich mit Gerstenkorn' }) }) as never, busy: () => '',
    beginRaid: (def) => { w.log.push(`raid ${def.id}`); w.raid = raidOf(w, def.id); return null; }, play: () => { w.log.push('weiter'); },
    goal: () => ({ x: 10, z: 10, r: 4, reach: 6, name: 'Gerstenkorn' }), storyState: () => story, storyMoved: () => { save.progress.quests.push({ id: STORY_CHAIN.find((c) => !isDone(c))!, step: 0, count: 0 }); return []; },
    title: (i) => { titles.push(i); }, persist: () => { w.log.push('gespeichert'); }, ...over,
  };
  return { admin: new MasterAdmin(h), w, save, story, titles };
}

/** Spiel-Attrappe: merkt sich jeden Aufruf der Admin-Wege */
function fakeGame() {
  const calls: string[] = [], m = fakeAdmin();
  const rec = (name: string, out: unknown = 'erledigt') => (...a: unknown[]) => { calls.push([name, ...a.filter((x) => typeof x !== 'function' && typeof x !== 'object')].join(' ')); return out; };
  const crew = { size: 20, players: 1, officers: [], sailors: [] };
  const g = {
    playerGold: 1000, world: m.w, master: m.admin, saveData: m.save, questSys: { step: () => ({ text: 'Sprich mit Gerstenkorn' }) }, hud: { toast: rec('hinweis') },
    adminView: () => ({ tier: 1, realTier: 0, evo: { hullTier: 2, sailTier: 2, cannonTier: 2 }, evoOverride: true, cos: { ...emptyCosmetics(), fig: 'kraken', gold: false, fx: null, own: { figs: [], gold: [], fx: [] }, admin: 0, gm: false }, earned: 3, shipBlock: '', worldBlock: '', orkanLeft: 0, time: 12 }),
    crewAdminView: () => ({ letters: 5, coins: 1, trinkets: 2, officers: 3, sim: 1, crew, v: { moraleLabel: 'gut' }, deck: null }),
    fleetAdminView: () => ({ gold: 1, wood: 2, letters: 3, ships: 1, running: 0, logs: 0, atSea: 0, players: 1, cap: 3, sim: 0 }),
    adminCrew: rec('crew'), adminFleet: rec('flotte'), adminTime: rec('zeit'), adminOrkan: rec('orkan'), adminBiolum: rec('leuchten'), adminLeaks: rec('lecks'), adminEquip: rec('ausrüsten'),
    adminSetEvo: rec('ausbau'), adminSetShipReady: rec('klasse', Promise.resolve('da')), adminUnlockAll: rec('alles'), adminReset: rec('zurück'), adminAllSockets: rec('sockel', 4),
    adminMythicCeremony: rec('zeremonie', undefined), adminBoardingTest: rec('enter-übersicht', undefined), openHarborMaster: rec('hafenmeister', undefined), resumeTitleScenes: rec('selbstlauf', undefined), resume: rec('weiter', undefined),
  };
  return { g, calls, m };
}

/** Knöpfe eines Fensters: Handlung, Kennung, gesperrt */
const buttons = (html: string) => [...html.matchAll(/<button\b([^>]*)>/g)].map((x) => ({
  a: /data-a="([^"]*)"/.exec(x[1])?.[1] ?? '', id: /data-id="([^"]*)"/.exec(x[1])?.[1] ?? '', off: / disabled/.test(x[1]),
}));
function open(sec: AdminSection) {
  const f = fakeGame(), said: string[] = [], opened: string[] = [];
  const port: AdminPort = { g: f.g as never, re: (m = '') => { said.push(m); }, me: () => {}, late: (m) => { said.push(m); }, tavern: () => { opened.push('taverne'); }, table: (t) => { opened.push(`tisch ${t}`); } };
  return { ...f, said, opened, page: masterAdmin(sec, port, 'Meldung')! };
}

// ---------------------------------------------------------------- Fenster

describe('Master-Admin: Fenster', () => {
  it('ein Knopf im Pausenmenü führt hinein, die drei alten Seiten gibt es nicht mehr daneben', () => {
    const menus = read('src/ui/menus.ts');
    expect(menus).toContain("btn('Update 6.0 Master-Admin', 'admin'");
    expect(menus).not.toMatch(/showCrewAdmin|showFleetAdmin|\bshowAdmin\(/);
    expect(new Set(SECTIONS).size).toBe(SECTIONS.length);
  });

  it('jeder Knopf in jedem Bereich hat eine Handlung, und jeder lässt sich drücken', () => {
    for (const sec of SECTIONS) {
      const list = buttons(open(sec).page.html).filter((b) => b.a !== 'sec' && b.a !== 'back');
      expect(list.length, sec).toBeGreaterThan(2);
      for (const b of list) {
        const o = open(sec);
        expect(o.page.acts[b.a], `${sec}: ${b.a}`).toBeTypeOf('function');
        o.page.acts[b.a](b.id, null as never);
        // etwas ist geschehen: Meldung, Fenster, Spiel-Weg, Welt oder Titelszene (Ausnahme: die schon gewählte Fassung)
        const seen = o.said.length + o.opened.length + o.calls.length + o.m.w.log.length + o.m.titles.length;
        if (!(b.a === 'gold' && b.id === '0')) expect(seen, `${sec}: ${b.a} ${b.id}`).toBeGreaterThan(0);
      }
    }
  });

  it('der Schnellzugriff trägt alle Pflichtknöpfe', () => {
    const o = open('schnell'), html = o.page.html, press = (a: string, id = '') => o.page.acts[a](id, null as never);
    for (const l of ['Biolumineszenz sofort starten', 'Sonnenaufgang', 'Golden Hour', '24-h-Orkan', 'Alle Meisterstücke freischalten', '+500 000 Gold &amp; +100 Kaperbriefe', 'Mythischer Siegel-Durchbruch',
      'Test-Armada spawnen', 'Alle Expeditionen sofort fertig', 'Phase 1', 'Phase 2', 'Phase 3']) expect(html, l).toContain(l);
    expect(buttons(html).filter((b) => b.a === 'scene').map((b) => b.id)).toEqual(['0', '1', '2', '3', '4', '5', '6']);
    expect(TITLE_SHOTS).toHaveLength(7);
    for (const a of ['biolum', 'orkan', 'sockets', 'riches', 'mythic', 'armada', 'finish']) press(a);
    expect(o.calls).toEqual(['leuchten', 'orkan', 'sockel', 'flotte riches', 'zeremonie', 'flotte armada', 'flotte finish']);
    for (let i = 0; i < 7; i++) press('scene', String(i));
    expect(o.m.titles).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('nichts aus den drei alten Seiten ging verloren', () => {
    const acts = (s: AdminSection) => new Set(buttons(open(s).page.html).map((b) => b.a));
    const has = (s: AdminSection, list: string[]) => { const a = acts(s); for (const x of list) expect(a.has(x), `${s}: ${x}`).toBe(true); };
    has('schiff', ['cls', 'evo', 'evoOwn', 'branch', 'fig', 'gold', 'fx', 'unlock', 'sockets', 'reset', 'leaks']);
    has('welt', ['day', 'night', 'orkan', 'biolum', 'sky']);
    has('crew', ['letters', 'elite', 'morale', 'wound', 'fallen', 'expire', 'leak', 'boardTest', 'sim', 'tavern', 'table']);
    has('flotte', ['riches', 'wood', 'mythic', 'armada', 'finish', 'sim', 'boardTest', 'tavern', 'table', 'harbor']);
  });

  it('die Seitenleiste zeigt den offenen Bereich, die Meldung steht im Fenster', () => {
    for (const sec of SECTIONS) {
      const html = open(sec).page.html;
      expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
      expect(html).toMatch(new RegExp(`data-id="${sec}" aria-selected="true"`));
      expect(html).toContain('Meldung');
    }
  });

  it('die geheime Stufe wird nirgends verraten', () => {
    for (const sec of SECTIONS) expect(open(sec).page.html).not.toMatch(/\b101\b|Kosmos/);
  });
});

// ---------------------------------------------------------------- Regeln dahinter

describe('Master-Admin: Himmel', () => {
  it('stellt Uhr, Wetter und Blick; ein erzwungener Orkan endet vorher', () => {
    for (const k of Object.keys(ADMIN_SKY) as SkyPick[]) {
      const { admin, w } = fakeAdmin();
      w.env.weather.forcedSeconds = 600;
      expect(admin.sky(k)).toBe(ADMIN_SKY[k].say);
      expect(w.log[0]).toBe('force klar 0');
      expect(w.log).toContain(`wetter ${ADMIN_SKY[k].weather}`);
      expect(w.env.time).toBe(ADMIN_SKY[k].hour ?? 3);
      expect(w.log.some((l) => l.startsWith('blick'))).toBe(!!ADMIN_SKY[k].look);
    }
  });
  it('die Kamera schaut wirklich zu Sonne und Mond, die dabei über dem Horizont stehen', () => {
    for (const k of Object.keys(ADMIN_SKY) as SkyPick[]) {
      const s = ADMIN_SKY[k];
      if (!s.look) continue;
      const { admin, w } = fakeAdmin();
      admin.sky(k);
      const yaw = +w.log.find((l) => l.startsWith('blick'))!.slice(6), p = samplePalette(s.hour!, createPalette()), d = s.look === 'sonne' ? p.sunDir : p.moonDir;
      expect((Math.sin(yaw) * d.x + Math.cos(yaw) * d.z) / Math.hypot(d.x, d.z), k).toBeGreaterThan(0.999);
      expect(d.y, k).toBeGreaterThan(0);
    }
  });
  it('im Vorspiel bleibt der Himmel der Geschichte', () => {
    const { admin, w } = fakeAdmin();
    w.prologueRunning = true;
    expect(admin.sky('golden')).toMatch(/Vorspiel/);
    expect(w.log).toEqual([]);
  });
});

describe('Master-Admin: Groß-Raid', () => {
  const jump = (p: RaidJump, prep?: (w: ReturnType<typeof fakeWorld>) => void, over?: Partial<MasterAdminHost>) => {
    const f = fakeAdmin(over);
    prep?.(f.w);
    f.admin.pickFort('albion_f');
    return { ...f, why: f.admin.raid(p) };
  };
  it('wählt ohne Vorgabe die nächste Festung und kennt nur echte Raid-Inseln', () => {
    const { admin } = fakeAdmin();
    expect(admin.forts().map((f) => f.def.id)).toEqual(['albion_f', 'marine_f']);
    expect(admin.fortId).toBe('marine_f');
  });
  it('Phase 1 beginnt die Belagerung, Phase 2 legt ohne Fahrt vor die Landung, Phase 3 stellt die Figur vor das Tor', () => {
    expect(jump(1).w.log).toEqual(['raid albion_f']);
    expect(jump(2).w.log).toEqual(['raid albion_f', 'vorspulen 2', 'schiff 50/60', 'dicht', 'bucht 50/60']);
    expect(jump(3).w.log).toEqual(['raid albion_f', 'vorspulen 3', 'schiff 50/60', 'dicht', 'leiter', 'landgang 1/2']);
  });
  it('eine laufende Belagerung wird weitergespult, eine weiter vorgerückte oder fremde neu begonnen – vom alten Ausgangsort aus', () => {
    expect(jump(3, (w) => { w.raid = raidOf(w, 'albion_f', 2); }).w.log).toEqual(['weiter', 'vorspulen 3', 'schiff 50/60', 'dicht', 'leiter', 'landgang 1/2']);
    expect(jump(1, (w) => { w.raid = raidOf(w, 'albion_f', 3); }).w.log).toEqual(['abbruch', 'schiff 7/9', 'raid albion_f']);
  });
  it('sagt, warum es nicht geht, und fasst dann nichts an', () => {
    const a = jump(2, undefined, { busy: () => 'Erst nach der Einführung in Ankerglück.' });
    expect(a.why).toMatch(/Einführung/);
    expect(a.w.log).toEqual([]);
    const b = jump(3, undefined, { beginRaid: () => 'Diese Insel gehört dir schon.' });
    expect(b.why).toBe('Diese Insel gehört dir schon.');
    expect(b.w.log).toEqual([]);
  });
});

describe('Master-Admin: Geschichte', () => {
  it('spult nur vorwärts, trägt Übersprungenes ohne Lohn ein und lässt Nebenaufträge in Ruhe', () => {
    const p = { quests: [{ id: 'k1', step: 1, count: 0 }, { id: 'n_irgendwas', step: 0, count: 0 }], done: ['rat', 'a1_karte'], flags: { tracked: 'k1' } as Record<string, unknown> }, st = emptyStory();
    expect(skipToChapter(p, st, 'a2_leuchten')).toBe(true);
    const at = STORY_CHAIN.indexOf('a2_leuchten');
    expect(STORY_CHAIN.slice(0, at).every((id) => p.done.filter((d) => d === id).length === 1)).toBe(true);
    expect(st.skipped).toEqual(STORY_CHAIN.slice(1, at));
    expect(p.quests.map((q) => q.id)).toEqual(['n_irgendwas']);
    expect(p.done).not.toContain('a2_leuchten');
    expect(p.flags.tracked).toBeUndefined();
    // zurück oder auf der Stelle: nichts ändert sich
    const before = JSON.stringify([p, st]);
    for (const id of ['k1', 'a1_karte', 'gibtsnicht']) expect(skipToChapter(p, st, id)).toBe(false);
    expect(JSON.stringify([p, st])).toBe(before);
  });
  it('Akt beginnen: Gold bleibt gleich, das Kapitel läuft, der Stand wird gesichert', () => {
    const { admin, save, w } = fakeAdmin(), gold = save.player.gold;
    expect(admin.storyTo(admin.actStart(3))).toMatch(/„.+“ beginnt/);
    expect(save.player.gold).toBe(gold);
    expect(admin.chapters().find((c) => c.state === 'laeuft')?.id).toBe(admin.actStart(3));
    expect(w.log).toContain('gespeichert');
    expect(admin.storyTo(admin.actStart(2))).toMatch(/liegt schon hinter dir/);
  });
  it('vor dem Rat der Gesandten bleibt die Geschichte zu', () => {
    const { admin, save } = fakeAdmin();
    save.progress.done = [];
    expect(admin.storyTo('a2_leuchten')).toMatch(/Rat der Gesandten/);
    expect(save.progress.done).toEqual([]);
  });
  it('bringt das Schiff in den Hafen des Ziels oder in freies Wasser daneben, nie in eine Belagerung hinein', () => {
    const a = fakeAdmin();
    expect(a.admin.goalTravel()).toMatch(/Vor Anker bei Ankerglück: Gerstenkorn/);
    const b = fakeAdmin({ goal: () => ({ x: 900, z: 900, r: 0, reach: 0 }) });
    expect(b.admin.goalTravel()).toMatch(/ (m|sm) vor dem Ziel/);
    expect(b.w.log.some((l) => l.startsWith('schiff'))).toBe(true);
    const c = fakeAdmin();
    c.w.raid = raidOf(c.w, 'albion_f');
    expect(c.admin.goalTravel()).toMatch(/Belagerung/);
    expect(fakeAdmin({ goal: () => null }).admin.goalTravel()).toMatch(/keinen Ort/);
  });
});

vi.setConfig({ testTimeout: 20_000 });
