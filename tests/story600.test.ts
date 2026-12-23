// Update 6.0 · Die drei Akte: Durchspiel vom ersten bis zum letzten Schritt über die echte Auftragslogik, die echten Szenen und die Spiel-Seite
// (`StoryCommand`), dazu alte Spielstände, Ziele, Texte und die Gesprächs-Kamera.
import { describe, expect, it } from 'vitest';
import { CHAPTER_ART, ENDING_ART, STORY_ART_IDS, STORY_QUESTS, STORY_CHAIN, actOf, ACTS, CROWN_TITLE, ENDINGS, GIFT_SLOOP, HEIRLOOM, RECAP, STORY_OUTPOSTS, chapterLabel, opensAct } from '../src/data/storyActs';
import { MEMORY_GREETINGS, STORY_SCENES, sceneOf, type StoryScene } from '../src/data/storyScenes';
import { TALKS } from '../src/data/dialogs';
import { QUEST_BY_ID, QUESTS, TOWN_NPCS, VILLAGE_NPC_BY_ID, type QuestStep } from '../src/data/quests';
import { FACTIONS } from '../src/data/factions';
import { LEGENDS, LEGEND_BERTH, legendBerth } from '../src/data/legends';
import { SHIP_CLASSES } from '../src/data/ships';
import { REGIONS } from '../src/data/regions';
import { SOCKET_BY_ID } from '../src/gear600/catalog';
import { SMALL_RAIDS } from '../src/raid/raidCatalog';
import { migrateSave } from '../src/core/save/migrations';
import { createSave, type SaveData } from '../src/core/save/types';
import { StoryCommand } from '../src/core/storyCommand';
import { DialogSession, PANEL_CHARS, PANEL_SENTENCES, sentences, type DialogView } from '../src/story/dialog';
import { QuestSystem } from '../src/story/questSystem';
import { emptyStory, placeStory, STORY_PICKS, storyFacts, type StoryKey } from '../src/story/storyState';
import { FESTUNG, PICK_EFFECTS, pickOnce, STORY_GLOW } from '../src/story/storyEffects';
import { goalOf, goalReached, headingWord, type GoalWorld } from '../src/story/storyGoals';
import { crowdsFrame, inTheWay, planTalk, talkPose, TALK_CAM, TALK_VARIANTS, type TalkPose } from '../src/graphics/talkCam';
import { vfxMaterial, vfxTexturePixels } from '../src/graphics/animeVfxForge';
import { FACE_FILL } from '../src/world/environment';
import { insideK, lampSpot, lampTone, planLamp, sunOnFace, TALK_LIGHT } from '../src/graphics/talkLight';
import { FACE_SHADOW, faceSplits } from '../src/render/csm';
import { LampPool } from '../src/render/lamps';
import { patchPortraitDof, PORTRAIT_DOF, portraitBlend, portraitU } from '../src/render/portraitDof';
import { DepthOfFieldEffect } from 'postprocessing';
import { PerspectiveCamera } from 'three';
import sharp from 'sharp';
import { beaconFade, beaconGrow, GOAL_BEACON, pillarGeometry, pillarSide, ringGeometry, veilGeometry } from '../src/world/goalBeacon';
import { emptyRoster } from '../src/crew/crewRules';
import { harborMasterLook, townLook } from '../src/life/castLook';
import { HERO_CLOTH_TINT } from '../src/data/heroClothTint';
import { HERO_SLIDERS, heroOutfit, outfitFiles } from '../src/data/heroWear';
import { hasFaceCanvas } from '../src/data/heroFaceData';
import { CAST_FACES } from '../src/life/castFaces';
import { ANKER_LIFE } from '../src/data/ankerLifeBlueprint';
import { existsSync, readFileSync, statSync } from 'node:fs';

const POWERS_5 = Object.keys(FACTIONS).filter((f) => f !== 'marine').sort();
const ISLANDS = REGIONS.flatMap((r) => r.islands);
const island = (id: string) => { const d = ISLANDS.find((i) => i.id === id); return d ? { x: d.x, z: d.z, r: d.r, name: d.name } : null; };

// ---------------------------------------------------------------- Spiel-Attrappe: Spielstand, Welt mit Inseln, Hafen, Schiff und Bühne

function fakeGame(save: SaveData, dice: () => number = () => 0) {
  const paid: string[] = [], started: string[] = [], bays: string[] = [], glow: number[][] = [];
  const pos = { x: 0, z: 0 };
  const world = {
    islandDefs: ISLANDS, playerPos: pos, mode: 'sail', raid: null, enemyShips: [] as { x: number; z: number; ally: boolean }[],
    npcPos: (id: string) => (TOWN_NPCS.some((n) => n.id === id) ? { x: 10, z: 20, name: id } : null),
    harborMaster: { cx: 4, cz: 6 }, ship: { x: 30, z: 40 }, officerSpot: () => null, nearestFloater: () => ({ x: 900, z: 900 }), tutorialTarget: () => ({ x: 1, z: 1 }),
    biolum: { event: 0, areas: () => [], trigger: (x: number, z: number) => { glow.push([x, z]); }, addBay: (b: { name: string }) => { bays.push(b.name); }, dropBay: () => { bays.length = 0; } },
    env: { time: 12, weather: { target: 'klar', forcedSeconds: 0, setWeather: () => {} } },
    naval: { enemies: [] as unknown[], raidEscorts: null as number | null, fleetStatus: () => [] },
  };
  const standing: Record<string, number> = {};
  // eslint-disable-next-line prefer-const
  let qs: QuestSystem;
  const start = (after: string) => QUESTS.filter((q) => q.auto && q.act && q.after === after && !qs.isActive(q.id) && !qs.isDone(q.id)).map((q) => { qs.accept(q.id); started.push(q.id); return q; });
  qs = new QuestSystem(save.progress, 'pirat', {
    completed: (q) => { paid.push(q.id); save.player.gold += q.reward.gold; if (q.reward.letters) save.roster!.letters += q.reward.letters; },
    advanced: () => {},
  }, () => 'england');
  const cmd = new StoryCommand({
    save: () => save, quests: () => qs, world: world as never, open: () => true, raidInfo: () => null,
    giveSocket: (id) => { (save.gear.loot ??= []).push(id); }, xp: (_n, f) => { save.player.fame += f; }, standing: (f, d) => { standing[f] = (standing[f] ?? 0) + d; },
    fleetChanged: () => {}, event: (e, only) => { qs.event(e, only); }, startNext: (q) => start(q.id), rewardText: () => 'Lohn', war: () => ({ x: 5, z: 5 }), persist: () => {},
  });
  /** Gespräch führen wie das Spiel: Szene bis zum Schluss, Antworten nach Wahl; liefert alle gezeigten Tafeln */
  const talk = (npc: string): DialogView[] => {
    const scene = cmd.sceneFor(npc);
    qs.event({ type: 'talk', npc }, scene ? (id) => id !== scene.q.id : undefined);
    const p = cmd.person(npc)?.npc ?? { id: npc, name: npc, title: '', greet: ['Ja?'] };
    const s = new DialogSession({ npc: p, scene, facts: cmd.facts(cmd.role()), offers: () => [], running: () => [], introOf: () => '', rewardText: () => '', accept: () => {}, done: [] });
    const out = [s.start()];
    for (let i = 0; i < 40; i++) {
      const v = out[out.length - 1], own = v.choices.filter((c) => c.id.startsWith('s:'));
      if (!own.length) break;
      const r = s.choose(own[Math.floor(dice() * own.length) % own.length].id);
      if (!('view' in r)) break;
      out.push(r.view);
    }
    return out;
  };
  return { save, qs, cmd, world, paid, started, standing, bays, glow, talk, start };
}
type Fake = ReturnType<typeof fakeGame>;

function freshSave(): SaveData {
  const s = createSave('Mira', 'pirat', 'test');
  s.roster ??= emptyRoster();
  s.progress.done.push('rat');
  return s;
}

/** Einen Schritt so erfüllen, wie es das Spiel meldet bzw. abfragt */
function play(g: Fake, step: QuestStep) {
  const s = g.save, poll = () => g.qs.poll(g.cmd.poll(s.player.level, 0));
  switch (step.type) {
    case 'talk': g.talk(step.npc); break;
    case 'goto': g.qs.event({ type: 'enter', island: step.island }); break;
    case 'clear': g.qs.event({ type: 'clear', island: step.island }); break;
    case 'sink': g.qs.event({ type: 'sink' }); break;
    case 'board': g.qs.event({ type: 'board' }); break;
    case 'slay': g.qs.event({ type: 'slay', target: step.target }); break;
    case 'glow': {
      // der Abend: das Leuchten wird am Platz der Geschichte geweckt, der Kapitän fährt hinein
      g.world.env.time = 21; g.world.playerPos.x = STORY_GLOW.x; g.world.playerPos.z = STORY_GLOW.z;
      g.cmd.tick(); expect(g.glow.length).toBeGreaterThan(0);
      g.world.biolum.event = 1; g.cmd.tick(); g.world.biolum.event = 0; break;
    }
    case 'ghost': expect(g.cmd.wantsGhost).toBe(true); g.qs.event({ type: 'ghost' }); break;
    case 'seal': s.roster!.pity.total++; s.roster!.officers.push({ uid: `o${s.roster!.officers.length}`, def: 'tjark', hp: 100, ship: null } as never); poll(); break;
    case 'officer': s.roster!.officers.push({ uid: `o${s.roster!.officers.length}`, def: 'tjark', hp: 100, ship: null } as never); poll(); break;
    case 'ship': s.armada!.ships.push({ uid: `x${s.armada!.ships.length}`, name: 'Zweites', cls: 0, evo: {} as never, hp: 1, status: 'dock', slot: -1 }); poll(); break;
    case 'escort': expect(s.armada!.ships.length, 'die geschenkte Schaluppe liegt im Dock').toBeGreaterThan(0); s.armada!.ships[0].status = 'escort'; poll(); break;
    case 'expedition': s.armada!.logs.push({} as never); poll(); break;
    case 'outpost': s.progress.raids!.stats.small++; poll(); break;
    case 'wear': { const id = s.gear.loot!.find((x) => ['legendaer', 'mythisch'].includes(SOCKET_BY_ID[x]?.rarity))!; expect(id, 'das Erbstück liegt im Gepäck').toBeTruthy(); ((s.gear.outfit ??= {}) as Record<string, string>)[id.split('_').pop()!] = id; poll(); break; }
    case 'fortress': s.progress.raids!.stats.big++; s.progress.raids!.pending = { raidId: 'festunglondon' } as never; poll(); break;
    case 'verdict': s.progress.raids!.pending = null; s.progress.raids!.stats.flags++; g.cmd.verdict('flagge'); poll(); break;
    default: throw new Error(`Schritt ${step.type} kennt der Durchlauf nicht`);
  }
}

function runAll(g: Fake, from?: string) {
  if (!from) g.start('rat');
  for (let guard = 0; guard < 400; guard++) {
    const t = g.qs.tracked();
    if (!t?.q.act) break;
    // jedes Ziel hat einen Ort auf der Karte
    const at = goalOf(t.step, GOALS);
    expect(at, `${t.q.id}: ${t.step.text}`).not.toBeNull();
    const key = `${t.q.id}:${t.step.text}:${t.count}`;
    play(g, t.step);
    const n = g.qs.tracked();
    expect(n ? `${n.q.id}:${n.step.text}:${n.count}` : '', `steckt fest: ${key}`).not.toBe(key);
    if (!g.qs.isActive(t.q.id)) g.start(t.q.id);
  }
}

const spot = (x: number, z: number, name = 'Ort') => ({ x, z, name });
const GOALS: GoalWorld = {
  pos: { x: 0, z: 0 }, island, npc: (id) => (TOWN_NPCS.some((n) => n.id === id) || VILLAGE_NPC_BY_ID[id] ? spot(3, 4, id) : null), harborMaster: () => spot(4, 6), ownShip: () => spot(30, 40), officer: () => null,
  nearestFoe: () => spot(500, 0), nearestCamp: () => spot(700, 0), castaway: () => spot(900, 0), glow: () => STORY_GLOW, ghost: () => null,
  outpost: () => island(STORY_OUTPOSTS[0]), fortress: () => island('festunglondon') ?? spot(4000, 0), verdict: () => null, lair: () => spot(-9000, 0), tutorial: () => spot(1, 1), war: () => spot(5, 5),
};

// ---------------------------------------------------------------- Durchspiel

describe('Drei Akte: Durchspiel', () => {
  it('führen vom ersten bis zum letzten Schritt, jedes Ziel hat einen Ort, jeder Lohn kommt genau einmal', () => {
    for (const dice of [() => 0, () => 0.5, () => 0.99]) {
      const g = fakeGame(freshSave(), dice);
      runAll(g);
      expect(g.paid).toEqual([...STORY_CHAIN]);
      expect(new Set(g.paid).size).toBe(g.paid.length);
      expect(g.save.progress.story!.gifts.sort()).toEqual(['erbstueck', 'krone', 'schaluppe']);
      expect(g.cmd.title()).toBe(CROWN_TITLE[g.cmd.pick('krone')!]);
      expect(g.save.progress.flags.krone).toBe(true);
      expect(ENDINGS[g.cmd.pick('krone')!]).toBeTruthy();
      expect(g.save.progress.quests.length).toBe(0);
    }
  });

  it('die Kette ist lückenlos, jeder Akt führt sein neues System ein', () => {
    expect(STORY_QUESTS.map((q) => q.id)).toEqual([...STORY_CHAIN]);
    STORY_CHAIN.forEach((id, i) => { expect(QUEST_BY_ID[id].after, id).toBe(i ? STORY_CHAIN[i - 1] : 'rat'); expect(QUEST_BY_ID[id].auto, id).toBe(true); });
    const kinds = (a: number) => new Set(STORY_QUESTS.filter((q) => q.act === a).flatMap((q) => q.steps.map((s) => s.type)));
    for (const k of ['board', 'seal', 'escort']) expect(kinds(1).has(k as never), k).toBe(true);
    for (const k of ['glow', 'ghost', 'outpost', 'wear']) expect(kinds(2).has(k as never), k).toBe(true);
    for (const k of ['officer', 'ship', 'expedition', 'fortress', 'verdict', 'slay']) expect(kinds(3).has(k as never), k).toBe(true);
    expect(chapterLabel('k3')).toBe('Akt II · Kapitel 2');
    expect(STORY_CHAIN.filter((id) => opensAct(id))).toEqual(['a1_karte', 'a2_leuchten', 'a3_flotte']);
    for (const id of STORY_OUTPOSTS) expect(SMALL_RAIDS.some((r) => r.id === id || r.islandId === id), id).toBe(true);
  });

  it('ein abgebrochenes Gespräch schließt nichts ab, ein zweites zahlt keine Folge doppelt', () => {
    const g = fakeGame(freshSave());
    g.start('rat');
    const scene = g.cmd.sceneFor('gerstenkorn')!;
    const s = new DialogSession({ npc: { id: 'gerstenkorn', name: 'G', title: '', greet: ['Ja?'] }, scene, facts: g.cmd.facts(), offers: () => [], running: () => [], introOf: () => '', rewardText: () => '', accept: () => {}, done: [] });
    s.choose(s.start().choices[0].id);
    expect(s.choose('bye')).toEqual({ end: true });
    expect(g.qs.tracked()?.q.id).toBe('a1_karte');
    expect(g.qs.tracked()?.step).toBe(QUEST_BY_ID.a1_karte.steps[0]);
    const fame = g.save.player.fame, rum = g.save.roster!.rum, moral = g.save.roster!.morale;
    const first = g.cmd.choose('motiv', 'ruhm'), again = g.cmd.choose('motiv', 'freiheit');
    expect([first, again].filter(Boolean).length).toBeLessThanOrEqual(1);
    expect([g.save.player.fame - fame, g.save.roster!.rum - rum, g.save.roster!.morale - moral].filter((x) => x !== 0).length).toBeLessThanOrEqual(1);
    expect(g.cmd.pick('motiv')).toBe('freiheit');
  });

  it('nur die Szene des laufenden Schritts schließt ihn ab, andere Aufträge zählen das Ansprechen sofort', () => {
    const g = fakeGame(freshSave());
    g.save.progress.done.push(...STORY_CHAIN.slice(0, STORY_CHAIN.indexOf('a1_prise')));
    g.qs.accept('a1_prise'); g.qs.event({ type: 'board' });
    g.save.progress.quests.push({ id: 'muschelgold', step: 1, count: 0 });
    g.talk('wirt');
    expect(g.paid).toEqual(['muschelgold', 'a1_prise']);
  });
});

describe('Folgen der Antworten', () => {
  it('jeder Merker hat Antworten, jede Antwort mit Merker eine Folge oder ein Geschenk', () => {
    const used = new Set<string>();
    for (const sc of Object.values(STORY_SCENES)) for (const n of Object.values(sc.nodes)) for (const c of n.choices ?? []) if (c.set) {
      expect(STORY_PICKS[c.set[0]], c.set[0]).toContain(c.set[1]);
      used.add(`${c.set[0]}:${c.set[1]}`);
      if (c.set[0] !== 'krone') expect(PICK_EFFECTS[`${c.set[0]}:${c.set[1]}`], c.set.join(':')).toBeTruthy();
    }
    for (const [k, vals] of Object.entries(STORY_PICKS)) if (k !== 'festung') for (const v of vals) expect(used.has(`${k}:${v}`), `${k}:${v} kommt in keiner Szene vor`).toBe(true);
    for (const v of STORY_PICKS.schiff) expect(GIFT_SLOOP[v]).toBeTruthy();
    for (const v of STORY_PICKS.erbstueck) expect(SOCKET_BY_ID[HEIRLOOM[v]]?.rarity).toMatch(/legendaer|mythisch/);
    for (const v of STORY_PICKS.krone) { expect(CROWN_TITLE[v]).toBeTruthy(); expect(ENDINGS[v].title).toBeTruthy(); }
  });

  it('jede Wahl kehrt später wieder (Zeile, Antwort, Begrüßung oder Regel)', () => {
    const conds: string[] = [];
    const add = (w?: { pick?: readonly [StoryKey, string]; unset?: string }) => { if (w?.pick) conds.push(w.pick[0]); };
    for (const sc of Object.values(STORY_SCENES)) for (const n of Object.values(sc.nodes)) { n.lines.forEach((l) => add(l.when)); n.choices?.forEach((c) => add(c.when)); }
    for (const list of Object.values(MEMORY_GREETINGS)) for (const m of list) add(m.when);
    for (const k of ['motiv', 'gefangene', 'fuehrung', 'baldo', 'furcht', 'abschied', 'festung', 'krone'] as StoryKey[]) expect(conds, k).toContain(k);
  });

  it('Festung und Krone wirken: Verbündete, härtere Geschütze, Titel, Bucht, Ansehen', () => {
    const at = (pick: string) => { const g = fakeGame(freshSave()); g.save.progress.done.push(...STORY_CHAIN.slice(0, STORY_CHAIN.indexOf('k7'))); g.qs.accept('k7'); g.cmd.verdict(pick as never); const p = ISLANDS.find((i) => i.id === 'letzterhafen')!; g.world.playerPos.x = p.x; g.world.playerPos.z = p.z; return g; };
    const flag = at('flagge'); flag.cmd.tick(); expect(flag.world.naval.raidEscorts).toBe(FESTUNG.allies); expect(flag.cmd.cannonK).toBe(1);
    const loot = at('pluendern'); loot.cmd.tick(); expect(loot.world.naval.raidEscorts).toBeNull(); expect(loot.cmd.cannonK).toBe(FESTUNG.cannonK);
    const crown = (v: string) => { const g = fakeGame(freshSave()); g.cmd.choose('krone', v); const before = [g.save.roster!.letters, g.save.roster!.coins]; expect(g.cmd.gift('krone')).toBeTruthy(); expect(g.cmd.gift('krone'), 'kein zweites Mal').toBeNull(); return { g, d: [g.save.roster!.letters - before[0], g.save.roster!.coins - before[1]] }; };
    expect(crown('tragen').d[0]).toBeGreaterThan(0);
    const sink = crown('versenken'); expect(sink.d[1]).toBeGreaterThan(0); expect(sink.g.bays.length).toBe(1);
    const share = crown('teilen'); expect(Object.keys(share.g.standing).sort()).toEqual([...POWERS_5]); expect(Object.values(share.g.standing).every((x) => x > 0)).toBe(true);
  });

  it('pickOnce merkt jede Wahl und zahlt nur die erste', () => {
    const st = emptyStory();
    expect(pickOnce(st, 'gefangene', 'geld')?.gold).toBeGreaterThan(0);
    expect(pickOnce(st, 'gefangene', 'frei')).toBeNull();
    expect(st.picks.gefangene).toBe('frei');
    expect(pickOnce(st, 'gefangene', 'unfug')).toBeNull();
    expect(st.picks.gefangene).toBe('frei');
  });

  it('volle Docks und vollständige Erbstücke: Ersatz statt Sackgasse', () => {
    const g = fakeGame(freshSave());
    for (let i = 0; i < 5; i++) g.save.armada!.ships.push({ uid: `v${i}`, name: `S${i}`, cls: 0, evo: {} as never, hp: 1, status: 'dock', slot: -1 });
    const gold = g.save.player.gold;
    expect(g.cmd.gift('schaluppe')).toContain('Gold'); expect(g.save.player.gold).toBeGreaterThan(gold); expect(g.save.armada!.ships.length).toBe(5);
    g.save.gear.loot = Object.values(HEIRLOOM); const l = g.save.roster!.letters;
    expect(g.cmd.gift('erbstueck')).toContain('Kaperbriefe'); expect(g.save.roster!.letters).toBeGreaterThan(l);
  });
});

// ---------------------------------------------------------------- Alte Spielstände

/** Kapitel der alten Reihenfolge (bis 5.0b): k0 … k7 */
function oldSave(done: string[], active: { id: string; step: number; count?: number }[]) {
  const s = JSON.parse(JSON.stringify(createSave('Alt', 'pirat', 'test'))) as Record<string, any>;
  s.version = 30;
  delete s.progress.story;
  s.progress.done = ['rat', ...done];
  s.progress.quests = active.map((q) => ({ count: 0, ...q }));
  s.player.gold = 1000;
  return load(s);
}
function load(raw: unknown): SaveData { const r = migrateSave(raw, 'test'); if (!r.ok) throw new Error(r.error); return r.data; }

describe('Alte Spielstände', () => {
  const cases: [string, string[], { id: string; step: number; count?: number }[], string][] = [
    ['Anfang (k1 frisch)', [], [{ id: 'k1', step: 0 }], 'k1'],
    ['mitten in k1', [], [{ id: 'k1', step: 2, count: 1 }], 'k1'],
    ['k2 vor dem Entern', ['k1'], [{ id: 'k2', step: 0 }], 'a1_prise'],
    ['k2 vor Sturmzahn', ['k1'], [{ id: 'k2', step: 1 }], 'k2'],
    ['k2 vor der Rückkehr', ['k1'], [{ id: 'k2', step: 2 }], 'k2'],
    ['mitten in k3', ['k1', 'k2'], [{ id: 'k3', step: 1 }], 'k3'],
    ['zwischen k4 und k5', ['k1', 'k2', 'k3', 'k4'], [], 'a3_flotte'],
    ['mitten in k5', ['k1', 'k2', 'k3', 'k4'], [{ id: 'k5', step: 2 }], 'k5'],
    ['alles erledigt', ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7'], [], 'a3_epilog'],
  ];
  it.each(cases)('%s: läuft an derselben Stelle weiter und bis zum Ende durch', (_n, done, active, now) => {
    const s = oldSave(done, active);
    expect(s.player.gold, 'die Einordnung zahlt nichts aus').toBe(1000);
    for (const id of done) expect(s.progress.done, id).toContain(id);
    const g = fakeGame(s);
    const late = g.cmd.loaded();
    // was das Spiel nach dem Laden von selbst beginnt
    for (const id of ['rat', ...STORY_CHAIN]) if (g.qs.isDone(id)) g.start(id);
    expect(g.qs.tracked()?.q.id).toBe(now);
    const skipped = [...s.progress.story!.skipped];
    expect(late.length).toBe((skipped.includes('a1_schaluppe') ? 1 : 0) + (skipped.includes('a2_erbe') ? 1 : 0));
    expect(g.cmd.loaded(), 'nichts zweimal nachgereicht').toEqual([]);
    runAll(g, now);
    // jedes Kapitel endet erledigt; Lohn gab es nur für das, was jetzt erst gespielt wurde
    for (const id of STORY_CHAIN) expect(g.qs.isDone(id), id).toBe(true);
    expect(new Set(g.paid).size).toBe(g.paid.length);
    for (const id of [...done, ...skipped]) expect(g.paid, id).not.toContain(id);
    expect(new Set(s.progress.done).size).toBe(s.progress.done.length);
  });

  // Schritte der sieben Kapitel, wie sie bis 5.0b im Spiel standen (Commit dbb7c54): Art, Ziel, Anzahl
  const OLD_CHAPTERS: Record<string, [string, string, number][]> = {
    k1: [['goto', 'leuchtfeuer', 1], ['clear', 'kraehenfels', 1], ['sink', '', 2], ['talk', 'ilse', 1]],
    k2: [['board', '', 1], ['clear', 'sturmzahn', 1], ['talk', 'ilse', 1]],
    k3: [['goto', 'nebelhafen', 1], ['clear', 'versunkenertempel', 1], ['clear', 'geisterriff', 1]],
    k4: [['goto', 'kiefernhafen', 1], ['sink', '', 4], ['clear', 'festungnordwacht', 1]],
    k5: [['goto', 'glutheim', 1], ['clear', 'ascheinsel', 1], ['clear', 'glutberg', 1]],
    k6: [['goto', 'donnerbucht', 1], ['clear', 'seemannsgrab', 1], ['clear', 'blitzspitze', 1]],
    k7: [['goto', 'letzterhafen', 1], ['clear', 'tiefentor', 1], ['slay', 'tiefenschlund', 1], ['clear', 'schlundkrone', 1]],
  };
  const OLD_IDS = Object.keys(OLD_CHAPTERS);
  const stepKey = (s: QuestStep) => [s.type, 'island' in s ? s.island : 'npc' in s ? s.npc : 'target' in s ? s.target : ''].join(':');
  const everyOldPlace = OLD_IDS.flatMap((id) => OLD_CHAPTERS[id].flatMap(([type, at, need], step) => [...new Set([0, need - 1])].map((count): [string, number, number, string, string] => [id, step, count, type, at])));

  it.each(everyOldPlace)('5.0b, Kapitel %s, Schritt %i, Stand %i (%s %s): nichts geht verloren, und es geht dort weiter', (id, step, count, type, at) => {
    const done = OLD_IDS.slice(0, OLD_IDS.indexOf(id));
    // ein gewachsener Stand: Gold, Stufe, Ruf, Schiffe, Offiziere, Marken, Ausrüstung, Kosmetik, ein Nebenauftrag
    const raw = JSON.parse(JSON.stringify(createSave('Alt', 'pirat', 'test'))) as Record<string, any>;
    raw.version = 30;
    delete raw.progress.story;
    Object.assign(raw.player, { gold: 73210, level: 44, xp: 512, fame: 2600 });
    raw.armada.docks = 4;
    raw.armada.ships.push({ uid: 'alt1', name: 'Nordwind', cls: 3, evo: { hull: 4, sail: 3, cannon: 5 }, hp: 0.6, status: 'dock', slot: -1 });
    raw.roster = { ...emptyRoster(), officers: [{ uid: 'off1', def: 'tjark', hp: 80, ship: null }], letters: 17 };
    raw.gear.loot = ['ritter_head', 'ritter_chest'];
    raw.progress.standing = { england: 42, spanien: -12 };
    raw.progress.flags = { council: true };
    raw.progress.done = ['rat', ...done, 'n1'];
    raw.progress.quests = [{ id, step, count }, { id: 'n2', step: 0, count: 1 }];
    const before = JSON.parse(JSON.stringify(load({ ...JSON.parse(JSON.stringify(raw)), progress: { ...JSON.parse(JSON.stringify(raw.progress)), quests: [] } }))) as SaveData;
    const s = load(raw);
    // alles außer der Geschichte ist Wort für Wort dasselbe wie ohne laufendes Kapitel
    const bare = (x: SaveData) => { const c = JSON.parse(JSON.stringify(x)); delete c.progress.story; delete c.progress.quests; delete c.progress.done; delete c.meta; return c; };
    expect(bare(s)).toEqual(bare(before));
    expect(s.player.gold).toBe(73210); expect(s.player.level).toBe(44); expect(s.player.fame).toBe(2600);
    expect(s.armada!.ships.find((x) => x.uid === 'alt1')?.name).toBe('Nordwind');
    expect(s.roster!.officers.map((o) => o.uid)).toContain('off1'); expect(s.roster!.letters).toBe(17);
    expect(s.gear.loot).toEqual(expect.arrayContaining(['ritter_head', 'ritter_chest']));
    for (const d of ['rat', ...done]) expect(s.progress.done, d).toContain(d);
    // derselbe Schritt mit demselben Zählstand; Ausnahme Kapitel 2: das Entern ist jetzt ein eigenes Kapitel, der Bericht geht an Gerstenkorn
    const g = fakeGame(s);
    g.cmd.loaded();
    const t = g.qs.tracked()!;
    const want = id === 'k2' && step === 2 ? 'talk:gerstenkorn' : `${type}:${at}`;
    expect(t.q.id).toBe(id === 'k2' && step === 0 ? 'a1_prise' : id);
    expect(stepKey(t.step)).toBe(want);
    expect(t.count).toBe(id === 'k2' && step === 0 ? 0 : count);
    expect(goalOf(t.step, GOALS), 'das nächste Ziel steht auf der Karte').not.toBeNull();
    // und von dort bis zum Ende: jedes Kapitel genau einmal bezahlt, Erledigtes nie
    runAll(g);
    for (const c of STORY_CHAIN) expect(g.qs.isDone(c), c).toBe(true);
    expect(new Set(g.paid).size).toBe(g.paid.length);
    for (const d of [...done, ...s.progress.story!.skipped]) expect(g.paid, d).not.toContain(d);
    expect(g.paid).toContain(id);
  });

  it('Rückblick genau einmal, nur für eingeordnete Stände', () => {
    const g = fakeGame(oldSave(['k1', 'k2', 'k3'], [{ id: 'k4', step: 1, count: 2 }]));
    const c = g.cmd.recap();
    expect(c?.text).toContain(RECAP[2]);
    expect(c?.text).toContain('Als Nächstes');
    expect(g.cmd.recap()).toBeNull();
    expect(fakeGame(freshSave()).cmd.recap()).toBeNull();
  });

  it('die Einordnung ist einmalig und verträgt Leeres', () => {
    const p = { quests: [], done: [] as string[] };
    placeStory(p);
    expect(p.done).toEqual([]);
    const s = oldSave(['k1'], [{ id: 'k2', step: 1 }]), again = load(JSON.parse(JSON.stringify(s)));
    expect(again.progress.quests).toEqual(s.progress.quests);
    expect(again.progress.done).toEqual(s.progress.done);
    expect(again.progress.story).toEqual(s.progress.story);
  });
});

// ---------------------------------------------------------------- Texte

const nodeLines = (sc: StoryScene) => Object.values(sc.nodes).flatMap((n) => [...n.lines.map((l) => l.t), ...(n.choices ?? []).map((c) => c.t)]);
const TEXTS: [string, string][] = [
  ...Object.entries(STORY_SCENES).flatMap(([k, sc]) => nodeLines(sc).map((t): [string, string] => [k, t])),
  ...Object.entries(MEMORY_GREETINGS).flatMap(([k, l]) => l.map((m): [string, string] => [`Gruß ${k}`, m.t])),
  ...QUESTS.flatMap((q) => [q.title, q.outro, ...(typeof q.intro === 'string' ? [q.intro] : Object.values(q.intro)), ...q.steps.map((s) => s.text)].map((t): [string, string] => [q.id, t])),
  ...Object.values(PICK_EFFECTS).map((e): [string, string] => ['Folge', e.note]),
  ...Object.values(ENDINGS).flatMap((e): [string, string][] => [['Abspann', e.title], ['Abspann', e.text]]),
  ...Object.values(RECAP).map((t): [string, string] => ['Rückblick', t]),
  ...Object.values(ACTS).flatMap((a): [string, string][] => [['Akt', a.title], ['Akt', a.line]]),
  ...Object.entries(TALKS).flatMap(([k, t]) => [...t.topics.map((o) => o.t), ...Object.values(t.nodes).flatMap((n) => [...n.text, ...(n.choices ?? []).map((c) => c.t)])].map((x): [string, string] => [`Thema ${k}`, x])),
];

describe('Texte', () => {
  it('je Tafel höchstens drei kurze Sätze', () => {
    for (const [k, sc] of Object.entries(STORY_SCENES)) for (const n of Object.values(sc.nodes)) {
      for (const l of n.lines) { expect(sentences(l.t).length, `${k}: ${l.t}`).toBeLessThanOrEqual(PANEL_SENTENCES); expect(l.t.length, `${k}: ${l.t}`).toBeLessThanOrEqual(PANEL_CHARS); }
      for (const c of n.choices ?? []) expect(c.t.length, `${k}: ${c.t}`).toBeLessThanOrEqual(110);
    }
  });

  it('keine Emojis, keine fremden Marken, keine offenen Platzhalter, kein Wort über das Geheimnis hinter Stufe 100', () => {
    for (const [k, t] of TEXTS) {
      expect(/\p{Extended_Pictographic}/u.test(t), `${k}: ${t}`).toBe(false);
      expect(/black\s*flag|assassin|creed|one\s*piece|straw\s*hat|jackdaw|kenway/i.test(t), `${k}: ${t}`).toBe(false);
      expect(/\b101\b|Aufstieg über|geheime Stufe/i.test(t), `${k}: ${t}`).toBe(false);
      expect(/\b(okay|ok|cool|sorry|Team|Level|Quest|Boss|NPC|Dude)\b/i.test(t) && /^(a[123]_|k\d|Gruß|Abspann|Rückblick)/.test(k), `${k}: ${t}`).toBe(false);
      for (const m of t.matchAll(/\{([a-z]+)\}/g)) expect(['name', 'offizier', 'schiff', 'festung'], `${k}: ${t}`).toContain(m[1]);
      expect(/\s{2,}|\s[,.!?]|\.\.\./.test(t.replace(/ …/g, '…')), `${k}: ${t}`).toBe(false);
    }
  });

  it('kein Hinweis auf das Geheimnis hinter Stufe 100 in Geschichte, Auftragsbuch und Master-Admin (vor dem Sieg über alle fünf Kaiser)', () => {
    const secret = /\b101\b|Himmelssturz|Kosmos|kosmisch|Sternenaltar|Aufstiegs-Prüfung|fünfzehnte[ns]? Ultimate/i;
    for (const [k, t] of TEXTS) expect(secret.test(t), `${k}: ${t}`).toBe(false);
    // auch die Dateien selbst: Tafeln, Ziele, Admin-Knöpfe, Auftragsbuch (Kommentare zählen mit)
    for (const f of ['data/storyActs', 'data/storyScenes', 'data/sideQuests', 'data/dialogs', 'story/storyEffects', 'story/storyGoals', 'story/storyState', 'core/storyCommand', 'core/masterAdmin', 'ui/masterAdmin', 'ui/dialogOverlay', 'ui/questLog', 'ui/views/pauseView'])
      expect(secret.exec(readFileSync(`src/${f}.ts`, 'utf8'))?.[0], f).toBeUndefined();
  });

  it('jede Szene endet, jede Antwort führt irgendwohin, jeder Gesprächs-Schritt der Akte hat eine Szene', () => {
    for (const q of STORY_QUESTS) q.steps.forEach((s, i) => { if (s.type === 'talk') expect(sceneOf(q.id, i), `${q.id}:${i}`).toBeTruthy(); });
    for (const [k, sc] of Object.entries(STORY_SCENES)) {
      const [id, n] = k.split(':');
      expect(QUEST_BY_ID[id]?.steps[+n]?.type, k).toBe('talk');
      const seen = new Set<string>(), open = [sc.start];
      while (open.length) {
        const at = open.pop()!;
        if (seen.has(at)) continue;
        seen.add(at);
        const node = sc.nodes[at];
        expect(node, `${k}: Knoten ${at}`).toBeTruthy();
        const next = [...(node.next ? [node.next] : []), ...(node.choices ?? []).map((c) => c.to)];
        expect(next.length > 0 || node.end === true, `${k}: ${at} führt nirgendwohin`).toBe(true);
        open.push(...next);
      }
      expect(Object.keys(sc.nodes).filter((x) => !seen.has(x)), `${k}: unerreichbar`).toEqual([]);
      // eine Tafel ohne sichtbare Zeile gäbe es nur, wenn alle Zeilen Bedingungen tragen
      for (const x of seen) expect(sc.nodes[x].lines.some((l) => !l.when), `${k}:${x}`).toBe(true);
      expect([...seen].some((x) => sc.nodes[x].end), k).toBe(true);
      // Antworten nur mit Bedingung: es bleibt immer mindestens eine frei
      for (const node of Object.values(sc.nodes)) if (node.choices) expect(node.choices.some((c) => !c.when) || node.choices.length > 1, k).toBe(true);
    }
  });

  it('jede Hauptfigur trägt mehrere Szenen', () => {
    const count: Record<string, number> = {};
    for (const q of STORY_QUESTS) for (const s of q.steps) if (s.type === 'talk') count[s.npc] = (count[s.npc] ?? 0) + 1;
    for (const id of ['gerstenkorn', 'ilse', 'wirt', 'grete', 'hafenmeister', 'offizier']) expect(count[id] ?? 0, id).toBeGreaterThanOrEqual(2);
    expect(actOf('k7')).toBe(3);
  });
});

// ---------------------------------------------------------------- Ziele

describe('Ziele auf Karte und Kompass', () => {
  it('der Offizier ist das Ziel, solange er an Deck steht; unter Deck führt die Marke zum Kartentisch', () => {
    const step = STORY_QUESTS.flatMap((q) => q.steps).find((s) => s.type === 'talk' && s.npc === 'offizier')!;
    const deck = goalOf(step, { ...GOALS, officer: () => spot(31, 47, 'Tjark') })!, below = goalOf(step, GOALS)!;
    expect(deck.name).toBe('Tjark'); expect([deck.x, deck.z]).toEqual([31, 47]);
    expect(below.name).toBe('Kartentisch in deiner Kajüte');
    // das eigene Schiff ist groß: „angekommen“ heißt trotzdem am Tisch, nicht irgendwo an Bord
    expect(goalReached(below, { x: below.x, z: below.z + 9 })).toBe(false);
  });
  it('ein alter Stand ganz ohne Offiziere sitzt nicht fest: die Marke führt zu Baldo, danach zum neuen Offizier', () => {
    const s = oldSave(['k1'], [{ id: 'k2', step: 1 }]);
    s.roster = emptyRoster();
    s.progress.done.push('k2'); s.progress.quests = [{ id: 'a2_leuchten', step: 2, count: 0 }];
    const g = fakeGame(s);
    expect(g.cmd.goal()?.name).toContain('Baldos Taverne');
    s.roster.officers.push({ uid: 'neu', def: 'tjark', hp: 100, ship: null } as never);
    expect(fakeGame(s).cmd.goal()?.name).toBe('Kartentisch in deiner Kajüte');
  });
  it('jeder Auftrag des Spiels (auch Nebenaufträge und Feldzug) hat für jeden Schritt einen Ort', () => {
    for (const q of QUESTS) for (const s of q.steps) if (s.type !== 'level' && !(s.type === 'kaiser' && !s.kaiser)) expect(goalOf(s, GOALS), `${q.id}: ${s.text}`).not.toBeNull();
  });
  it('die Marke verschwindet am Ziel und wandert mit beweglichen Zielen', () => {
    const g = goalOf({ type: 'talk', npc: 'ilse', text: '' }, GOALS)!;
    expect(goalReached(g, { x: g.x + 1, z: g.z })).toBe(true);
    expect(goalReached(g, { x: g.x + 9, z: g.z })).toBe(false);
    const ship = { x: 100, z: 0 }, w = { ...GOALS, ghost: () => ship };
    const a = goalOf({ type: 'ghost', count: 1, text: '' }, w)!; ship.x = 300;
    expect(goalOf({ type: 'ghost', count: 1, text: '' }, w)!.x - a.x).toBe(200);
    expect(goalOf({ type: 'ghost', count: 1, text: '' }, GOALS)!.name).toBe('Nebelarchipel');
  });
  it('Himmelsrichtungen wie auf den Karten (+z = Norden, −x = Osten)', () => {
    expect(headingWord(0, 1)).toBe('Norden'); expect(headingWord(-1, 0)).toBe('Osten'); expect(headingWord(1, 0)).toBe('Westen'); expect(headingWord(0, -1)).toBe('Süden');
  });
  it('das leuchtende Wasser der Geschichte liegt auf offener See, eine kurze Fahrt vor Ankerglück', () => {
    for (const i of ISLANDS) expect(Math.hypot(i.x - STORY_GLOW.x, i.z - STORY_GLOW.z), i.id).toBeGreaterThan(i.r + STORY_GLOW.r * 0.5);
    const home = ISLANDS.find((i) => i.kind === 'town')!, d = Math.hypot(home.x - STORY_GLOW.x, home.z - STORY_GLOW.z);
    expect(d).toBeGreaterThan(home.r + 200); expect(d).toBeLessThan(1600);
  });
});

describe('Zielmarke in der Welt', () => {
  it('Säule und Lichtkreis folgen dem Vertrag der Effekt-Materialien (UV, dreikanalige Farbe, keine Normalen) und klingen an jedem Rand aus', () => {
    // Lichtkreis: außen ganz schwarz, die hellste Stelle ist der Kreis
    { const g = ringGeometry(), p = g.getAttribute('position'), c = g.getAttribute('color'), R = Math.max(...GOAL_BEACON.ring.map((x) => x[0]));
      expect(g.getAttribute('normal')).toBeUndefined();
      expect(g.getAttribute('uv').itemSize).toBe(2);
      expect(c.itemSize).toBe(3);
      for (let i = 0; i < p.count; i++) { if (Math.hypot(p.getX(i), p.getZ(i)) > R - 1e-4) expect(c.getX(i)).toBe(0); expect(c.getX(i)).toBeLessThan(1); } }
    expect(pillarSide(-1)).toBe(0); expect(pillarSide(1)).toBe(0); expect(pillarSide(0)).toBe(1);
    // nur ein voller Bildpunkt der Textur: keine Pinselfetzen im Licht
    for (const g of [pillarGeometry(), ringGeometry()]) { const uv = g.getAttribute('uv'); for (let i = 1; i < uv.count; i++) { expect(uv.getX(i)).toBe(uv.getX(0)); expect(uv.getY(i)).toBe(uv.getY(0)); } }
    { const px = vfxTexturePixels('emberSpark', 64), at = (Math.floor(0.75 * 64) * 64 + Math.floor(0.75 * 64)) * 4; for (let i = 0; i < 4; i++) expect(px[at + i], `Bildpunkt ${i}`).toBeGreaterThan(235); }
    { const g = pillarGeometry();
      expect(g.getAttribute('normal')).toBeUndefined();
      expect(g.getAttribute('uv').itemSize).toBe(2);
      const p = g.getAttribute('position'), c = g.getAttribute('color');
      expect(c.itemSize).toBe(3);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < p.count; i++) { lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i)); }
      // die Farbe trägt das Ausblenden: am unteren und oberen Rand ganz schwarz, dazwischen nie über 1
      for (let i = 0; i < p.count; i++) { if (p.getY(i) < lo + 1e-4 || p.getY(i) > hi - 1e-4) expect(c.getX(i)).toBeCloseTo(0, 5); expect(c.getX(i)).toBeLessThan(1); } }
    // Schleier (normal gemischt, darum auch vor hellem Himmel zu sehen): Deckkraft am Umriss null, sonst nur aus dem Viertel der weichen Glut
    { const g = veilGeometry(), p = g.getAttribute('position'), uv = g.getAttribute('uv'), n = 256, px = vfxTexturePixels('emberSpark', n);
      const alpha = (u: number, v: number) => px[(Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))) * 4 + 3];
      expect(g.getAttribute('normal')).toBeUndefined();
      expect(g.getAttribute('color').itemSize).toBe(3);
      let mid = 0;
      for (let i = 0; i < p.count; i++) {
        const u = uv.getX(i), v = uv.getY(i), y = p.getY(i) / GOAL_BEACON.height, x = Math.abs(p.getX(i)) / GOAL_BEACON.veil;
        expect(u).toBeGreaterThanOrEqual(0.5); expect(v).toBeGreaterThanOrEqual(0.5);
        if (x > 0.999 || y < 1e-6 || y > 0.999) expect(alpha(u, v), `Rand ${x}/${y}`).toBeLessThan(4); else mid = Math.max(mid, alpha(u, v));
      }
      expect(mid).toBeGreaterThan(200); }
    // zwei Mischarten desselben Materials: kein eigenes Programm (Merkmale gleich, nur Mischung und Deckkraft verschieden)
    { const add = vfxMaterial('emberSpark', 'add'), ink = vfxMaterial('emberSpark', 'ink', 0, 2); for (const k of ['type', 'vertexColors', 'side', 'fog', 'transparent', 'forceSinglePass', 'alphaTest'] as const) expect(ink[k], k).toBe(add[k]); }
  });
  it('steht auf Entfernung immer gleich groß im Bild und wächst ohne Sprung; an Inseln ragt sie über Hügel und Türme', () => {
    expect(beaconGrow(12, 20)).toBe(1);
    for (const r of [12, 44]) {
      let last = beaconGrow(r, 0);
      for (let d = 5; d < 6000; d += 5) { const v = beaconGrow(r, d); expect(v).toBeGreaterThanOrEqual(last); expect(v - last).toBeLessThan(0.08); last = v; }
      expect(last).toBe(GOAL_BEACON.grow.max);
    }
    for (const d of [300, 600, 1200, 2000]) { const H = beaconGrow(44, d) * GOAL_BEACON.height, deg = (Math.atan(H / d) * 180) / Math.PI; expect(H).toBeGreaterThan(55); expect(deg).toBeGreaterThan(9); expect(deg).toBeLessThan(18); }
  });
  it('ist in der Stadt bis kurz vor der Person zu sehen und blendet dort weich aus, an Inseln schon vor der Küste', () => {
    expect(beaconFade(12, 30)).toBe(1);
    expect(beaconFade(12, 6)).toBe(0);
    expect(beaconFade(44, 580)).toBe(1);
    expect(beaconFade(44, 80)).toBe(0);
    for (const r of [2, 12, 44, 300]) { let v = beaconFade(r, 0); for (let d = 0; d < 1200; d += 0.5) { const n = beaconFade(r, d); expect(n).toBeGreaterThanOrEqual(v); expect(n - v).toBeLessThan(0.08); v = n; } }
  });
});

// ---------------------------------------------------------------- Gesprächs-Kamera

describe('Gesprächs-Kamera', () => {
  const npc = { x: 0, y: 1.7, z: 2 }, me = { x: 0, y: 1.65, z: 0 };
  const pose = (): TalkPose => ({ px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 40 });
  /** Lage eines Punkts im Bild (−1 … 1) */
  const project = (p: TalkPose, q: { x: number; y: number; z: number }, aspect: number) => {
    const f = [p.lx - p.px, p.ly - p.py, p.lz - p.pz], l = Math.hypot(...f); f.forEach((v, i) => { f[i] = v / l; });
    const r = [-f[2], 0, f[0]], rl = Math.hypot(r[0], r[2]); r[0] /= rl; r[2] /= rl;
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const d = [q.x - p.px, q.y - p.py, q.z - p.pz], dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const z = dot(d, f), t = Math.tan((p.fov * Math.PI) / 360);
    return { x: dot(d, r) / (z * t * aspect), y: dot(d, u) / (z * t), z };
  };
  it('das Gesicht steht in jeder Einstellung an seiner Stelle, im Quer- und im Hochformat', () => {
    for (const aspect of [16 / 9, 390 / 844]) for (const side of [1, -1]) for (const shot of ['npc', 'self'] as const) for (const v of TALK_VARIANTS) {
      const sp = shot === 'npc' ? npc : me, li = shot === 'npc' ? me : npc, at = aspect < 0.8 ? TALK_CAM.at.hoch : TALK_CAM.at.quer;
      const q = project(talkPose(sp, li, shot, side, v, aspect, 2, pose()), sp, aspect);
      expect(q.z).toBeGreaterThan(0);
      expect(Math.abs(Math.abs(q.x) - (v.kind === 'blick' ? 0 : at.x)), `${shot} ${v.kind}`).toBeLessThan(0.06);
      expect(Math.abs(q.y - at.y)).toBeLessThan(0.06);
    }
  });
  it('Schuss und Gegenschuss bleiben auf derselben Seite der Blickachse', () => {
    for (const side of [1, -1]) for (const v of TALK_VARIANTS.filter((x) => x.kind !== 'blick')) {
      const a = talkPose(npc, me, 'npc', side, v, 16 / 9, 0, pose()), b = talkPose(me, npc, 'self', side, v, 16 / 9, 0, pose());
      expect(Math.sign(a.px)).toBe(Math.sign(b.px));
    }
  });
  it('weicht Wänden aus: andere Seite, näher heran, zuletzt der Blick der zuhörenden Figur', () => {
    const free = { free: () => 1, room: () => true };
    expect(planTalk(npc, me, 16 / 9, free, 1)).toMatchObject({ side: 1, npc: TALK_VARIANTS[0], self: TALK_VARIANTS[0] });
    const wall = { free: () => 1, room: (x: number) => x < 0.2 };
    const p = planTalk(npc, me, 16 / 9, wall, talkPose(npc, me, 'npc', 1, TALK_VARIANTS[0], 16 / 9, 0, pose()).px > 0 ? 1 : -1);
    expect(p.npc.kind).toBe('schulter');
    expect(talkPose(npc, me, 'npc', p.side, p.npc, 16 / 9, 0, pose()).px).toBeLessThan(0.2);
    expect(planTalk(npc, me, 16 / 9, { free: () => 0, room: () => false }, 1).npc.kind).toBe('blick');
  });
  it('Bildtiefe: bei gleicher Sicht gewinnt die Seite mit offenem Hintergrund, eine Wand allein erzwingt keine schlechtere Einstellung', () => {
    // hinter beiden Figuren steht auf der Seite, auf die Einstellung 1 blickt, eine Wand
    const cam = talkPose(npc, me, 'npc', 1, TALK_VARIANTS[0], 16 / 9, 0, pose()), far = -Math.sign(cam.px);
    const wall = { free: (ax: number, _ay: number, az: number, bx: number, _by: number, bz: number) => (Math.hypot(ax - bx, az - bz) > 12 && Math.sign(ax) === far ? 0.1 : 1), room: () => true };
    expect(planTalk(npc, me, 16 / 9, wall, 1)).toMatchObject({ side: -1, npc: TALK_VARIANTS[0], self: TALK_VARIANTS[0] });
    const closed = { free: (ax: number, _ay: number, az: number, bx: number, _by: number, bz: number) => (Math.hypot(ax - bx, az - bz) > 12 ? 0.1 : 1), room: () => true };
    expect(planTalk(npc, me, 16 / 9, closed, 1)).toMatchObject({ side: 1, npc: TALK_VARIANTS[0], self: TALK_VARIANTS[0] });
  });
  it('eine Stange quer durchs Gesicht zählt: lieber die andere Seite als ein halb verdecktes Gesicht', () => {
    // senkrechte Stange 5 cm breit, knapp neben der Gesichtsmitte auf dem Weg zur ersten Einstellung
    const q = talkPose(npc, me, 'npc', 1, TALK_VARIANTS[0], 16 / 9, 0, pose()), t = 0.4;
    const dx = npc.x - q.px, dz = npc.z - q.pz, d = Math.hypot(dx, dz), ox = q.px + dx * (1 - t) + (dz / d) * 0.05, oz = q.pz + dz * (1 - t) - (dx / d) * 0.05;
    const cut = (ax: number, az: number, bx: number, bz: number) => { const ex = bx - ax, ez = bz - az, l = ex * ex + ez * ez, u = Math.max(0, Math.min(1, ((ox - ax) * ex + (oz - az) * ez) / l)); return Math.hypot(ax + ex * u - ox, az + ez * u - oz) < 0.025; };
    const sight = { free: (ax: number, _ay: number, az: number, bx: number, _by: number, bz: number) => (cut(ax, az, bx, bz) ? 0.5 : 1), room: () => true };
    expect(sight.free(npc.x, 0, npc.z, q.px, 0, q.pz), 'die Mitte allein ist frei').toBe(1);
    const p = planTalk(npc, me, 16 / 9, sight, 1);
    expect(p.side === -1 || p.npc !== TALK_VARIANTS[0]).toBe(true);
    // sind alle Einstellungen leicht verdeckt, bleibt es bei der Schulter statt beim starren Blick
    const rays = { free: (ax: number, _ay: number, az: number) => (Math.hypot(ax - npc.x, az - npc.z) > 0.12 ? 0.5 : 1), room: () => true };
    expect(planTalk(npc, me, 16 / 9, rays, 1).npc.kind).toBe('schulter');
  });
  it('erkennt Umstehende im Bild', () => {
    const q = talkPose(npc, me, 'npc', 1, TALK_VARIANTS[0], 16 / 9, 0, pose());
    expect(inTheWay(q, npc, (q.px + npc.x) / 2, (q.pz + npc.z) / 2)).toBe(true);
    expect(inTheWay(q, npc, 8, 1)).toBe(false);
    // neben der sprechenden Figur angeschnitten = stört; weit dahinter = Leben im Hintergrund; außerhalb des Bildes = gleichgültig
    const vx = q.lx - q.px, vz = q.lz - q.pz, l = Math.hypot(vx, vz), fx = vx / l, fz = vz / l, ds = (npc.x - q.px) * fx + (npc.z - q.pz) * fz;
    const at = (d: number, side: number): [number, number] => [q.px + fx * d + fz * side, q.pz + fz * d - fx * side];
    const half = Math.tan((q.fov * Math.PI) / 360) * (16 / 9);
    for (const s of [-1, 1]) {
      expect(crowdsFrame(q, npc, 16 / 9, ...at(ds, s * half * ds * 0.9))).toBe(true);
      expect(crowdsFrame(q, npc, 16 / 9, ...at(ds * 0.6, s * half * ds * 0.6))).toBe(true);
      expect(crowdsFrame(q, npc, 16 / 9, ...at(ds + 2, s * 0.8))).toBe(false);
      expect(crowdsFrame(q, npc, 16 / 9, ...at(ds, s * (half * ds + 1.2)))).toBe(false);
    }
  });
});

it('Szenen kennen den Stand: storyFacts liest erledigte Kapitel und Merker', () => {
  const p = { done: ['k1'], story: { ...emptyStory(), picks: { baldo: 'spott' } } };
  expect(storyFacts(p).done('k1')).toBe(true); expect(storyFacts(p).pick('baldo')).toBe('spott'); expect(storyFacts(p).pick('krone')).toBeUndefined();
});

describe('Himmelsrichtungen in den Texten', () => {
  it('stimmen mit Karte und Kompass überein (Osten = −x): Schlund im Osten, Nebel und Laterne im Norden', () => {
    const word = (id: string) => { const d = island(id)!; return headingWord(d.x, d.z); };
    expect(word('schlundkrone')).toBe('Osten');
    expect(QUEST_BY_ID.a3_festung.outro).toContain('nach Osten');
    expect(JSON.stringify(sceneOf('a3_festung', 3) ?? STORY_SCENES)).toContain('nach Osten, zum Schlund');
    expect(word('nebelhafen')).toBe('Norden');
    expect(QUEST_BY_ID.a2_leuchten.outro).toContain('nach Norden');
  });
});

describe('Legenden an den Zielen der Geschichte', () => {
  it('tauchen nie auf dem Schiff des Spielers auf, auch wenn er dicht vor der Küste liegt', () => {
    for (const l of LEGENDS) {
      const d = island(l.home)!, L = SHIP_CLASSES[Math.min(l.tier, SHIP_CLASSES.length - 1)].L;
      for (let k = 0; k < 24; k++) for (const off of [20, 70, 110, 240]) for (const u of [0.1, 0.9]) {
        const a = (k / 24) * Math.PI * 2, pos = { x: d.x + Math.cos(a) * (d.r + off), z: d.z + Math.sin(a) * (d.r + off) }, at = legendBerth(d, pos, L, () => true, () => u)!;
        expect(at, l.id).not.toBeNull();
        expect(Math.hypot(at.x - pos.x, at.z - pos.z)).toBeGreaterThanOrEqual(LEGEND_BERTH.clear + L / 2);
      }
    }
  });
  it('warten, wenn ringsum kein Fahrwasser frei ist', () => { expect(legendBerth({ x: 0, z: 0, r: 80 }, { x: 150, z: 0 }, 60, () => false, () => 0.5)).toBeNull(); });
});

describe('Abspann', () => {
  it('wartet, bis das Gespräch mit Gerstenkorn vorbei ist, und übersteht ein Beenden davor', () => {
    const src = readFileSync('src/core/game.ts', 'utf8').replace(/\r\n/g, '\n'), body = (name: string) => src.slice(src.indexOf(`  private ${name}(`), src.indexOf('\n  }\n', src.indexOf(`  private ${name}(`)));
    // am Auftragsende nur ein Merker im Spielstand, nie ein fester Zeitpunkt (die Tafel legte sich über das laufende Gespräch und ließ das Spiel danach weiterlaufen)
    expect(body('onQuestDone')).toContain("if (q.id === 'a3_epilog') s.progress.flags.abspann = true;");
    expect(body('onQuestDone')).not.toContain('this.ending()');
    const step = body('stepChapterCards');
    expect(step.indexOf("this.state.is('play')")).toBeGreaterThan(0);
    expect(step.indexOf("this.state.is('play')")).toBeLessThan(step.indexOf('this.ending()'));
    expect(body('ending')).toContain('delete s.progress.flags.abspann;');
    expect(src.match(/this\.ending\(\)/g)).toHaveLength(1);
  });
});
describe('Besetzung und Bühne', () => {
  const look = (id: string) => townLook(ANKER_LIFE.seed, id, TOWN_NPCS.find((n) => n.id === id)!.role);
  it('Bürgermeister und Fischer sind an ihrer Kleidung zu erkennen', () => {
    const g = heroOutfit(look('gerstenkorn'));
    expect(g).toMatchObject({ top: 'gehrock', feet: 'lederschuh', hat: null, hair: 'm_noble_slickback', acc: ['brille'] });
    expect(look('gerstenkorn').scar).toBe(false);
    for (const id of ['hinnerk', 'ole']) expect(heroOutfit(look(id)).top, id).toBe('leinenhemd');
  });
  it('wer dasselbe Kleidungsstück trägt, trägt es in eigener Farbe (nur Uniform-Werte, keine neue Datei)', () => {
    const cast = TOWN_NPCS.filter((n) => n.id !== 'konrad').map((n) => ({ id: n.id, look: look(n.id) })).concat([{ id: 'hafenmeister', look: harborMasterLook() }]);
    const seen = new Map<string, string>();
    for (const { id, look: l } of cast) {
      const top = heroOutfit(l).top!, key = `${top}|${l.clothA}`;
      expect(l.clothA, id).toMatch(/^#[0-9A-F]{6}$/);
      expect(HERO_CLOTH_TINT[`top_${top}`], `${id}: ${top} ist färbbar`).toBeTruthy();
      expect(seen.get(key), `${id} sieht aus wie ${seen.get(key)}`).toBeUndefined();
      seen.set(key, id);
    }
  });
  it('jede Hauptfigur hat eigene Züge und natürliche Augen; Schnurr- und Kinnbart zeichnet die Gesichts-Leinwand (keine Bart-Datei)', () => {
    const cast = TOWN_NPCS.map((n) => ({ id: n.id, l: look(n.id) })).concat([{ id: 'hafenmeister', l: harborMasterLook() }]);
    expect(new Set(cast.map((c) => c.l.shape)).size).toBe(cast.length);
    for (const { id, l } of cast) {
      expect(CAST_FACES[id], id).toBeTruthy();
      expect(hasFaceCanvas(l), id).toBe(true);
      expect(l.gender === 'female' ? l.beard : 'keiner', id).toBe('keiner');
      for (const k of Object.keys(CAST_FACES[id].shape)) expect(HERO_SLIDERS.some((s) => s.id === k), `${id}: Regler ${k}`).toBe(true);
      // natürliche Augen: kein Violett, kein Rot, kein leuchtendes Türkis
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(l.eyeColor.slice(i, i + 2), 16)), mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      expect((mx - mn) / mx, `${id} ${l.eyeColor}`).toBeLessThan(0.72);
    }
    for (const id of ['wirt', 'ilyas']) { const o = heroOutfit(look(id)); expect(o.beard, id).toBeTruthy(); expect(outfitFiles(o).some((f) => f.file.startsWith('beard_')), id).toBe(false); }
    // der Startwert bleibt: gleiche Figur, gleiches Gesicht
    expect(look('wirt')).toEqual(look('wirt'));
  });
  it('kein festes Gewand bringt eine Datei in den Hafen, die sonst niemand dort trägt', () => {
    const files = (id: string) => outfitFiles(heroOutfit(look(id))).map((f) => f.file);
    const fixed = ['gerstenkorn', 'hinnerk', 'ole'], rest = new Set(TOWN_NPCS.filter((n) => !fixed.includes(n.id)).flatMap((n) => files(n.id)).concat(outfitFiles(heroOutfit(harborMasterLook())).map((f) => f.file)));
    // Haare unter dem Dreispitz: trug Ole schon vorher; den Vollbart trägt der Hafenmeister am selben Kai
    for (const id of fixed) for (const f of files(id)) expect(rest.has(f) || f === 'hair_m_curly_medium_hat', `${id}: ${f}`).toBe(true);
  });
  it('Fenster und Welt: Sinnbilder nur, wo es eines gibt; Hinweise schweigen; Waffe ruht; dieselbe Taste an Figur und Plakette', () => {
    const src = (f: string) => readFileSync(f, 'utf8'), dlg = src('src/ui/dialogOverlay.ts'), sea = src('src/world/seaWorld.ts');
    expect(dlg).toContain("CHOICE_ICON[c.kind] ? glyph(CHOICE_ICON[c.kind]!) : ''");
    expect(dlg.match(/in-dialog/g)).toHaveLength(2);
    expect(src('src/ui/css/logbook.css')).toMatch(/html\.in-dialog \.hud-notice \{ opacity: 0; \}/);
    expect(src('src/ui/css/logbook.css')).toMatch(/html\.in-dialog \.cbt-banner, html\.in-dialog \.nt-plaque-layer \{ visibility: hidden; \}/);
    // der Navigator steht am Rad: wartet er auf ein Gespräch und ist näher als das Steuer, gilt ihm die Taste
    expect(sea).toMatch(/helm\.z\) < 1\.5 && !this\.officerBefore\(/);
    // Gesichter im Hausschatten: das Aufhelllicht läuft in jedem Schritt des Gesprächs und klingt in der laufenden Welt wieder aus
    { const env = src('src/world/environment.ts'), tick = sea.slice(sea.indexOf('  dialogTick('), sea.indexOf('  endTalk('));
      expect(tick).toContain('this.env.talkLight(dt)');
      expect(env.slice(env.indexOf('  update(dt: number, focus'), env.indexOf('  render(camera'))).toContain('this.faceFill - dt / FACE_FILL.sec');
      for (let k = 0; k < 3; k++) expect(FACE_FILL.day[k]).toBeGreaterThan(FACE_FILL.night[k]); }
    // „Legende gesichtet!“ und „Neue Insel entdeckt“ standen übereinander: Banner und Plakette warten aufeinander, in beide Richtungen
    const ov = src('src/ui/combatOverlay.ts');
    expect(ov).toMatch(/plaqueHost\.hold = \(\) => performance\.now\(\) < this\.bannerUntil/);
    expect(ov.match(/plaqueShown\(\)/g)).toHaveLength(2);
    expect(src('src/ui/nautical/plaque.ts')).toMatch(/const busy = .*plaqueHost\.hold\?\.\(\)/);
    expect(sea).toContain('f?.restWeapon();');
    for (const l of sea.split('\n')) if (l.includes('contextLabel = `Sprechen:')) expect(l).toContain("contextKey = 'talk'");
  });
});

describe('Filmlicht der Gespräche', () => {
  const npc = { x: 0, y: 1.7, z: 0 }, me = { x: 0, y: 1.65, z: -1.7 }, open = { free: () => 1, room: () => true };
  it('Führungslicht steht vor dem Gesicht auf der Seite, die der Kamera abgewandt ist, der Gegenschein hinter dem Kopf', () => {
    for (const side of [1, -1]) for (const shot of ['npc', 'self'] as const) {
      const sp = shot === 'npc' ? npc : me, li = shot === 'npc' ? me : npc, cam = shot === 'npc' ? side : -side;
      const p = talkPose(sp, li, shot, side, TALK_VARIANTS[0], 16 / 9, 0, { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 40 });
      const k = lampSpot('key', sp, li, cam, 1, { x: 0, y: 0, z: 0 }), b = lampSpot('back', sp, li, cam, 1, { x: 0, y: 0, z: 0 });
      const ux = li.x - sp.x, uz = li.z - sp.z;
      // vor bzw. hinter dem Gesicht (Blickrichtung = zur zuhörenden Figur)
      expect((k.x - sp.x) * ux + (k.z - sp.z) * uz).toBeGreaterThan(0.5);
      expect((b.x - sp.x) * ux + (b.z - sp.z) * uz).toBeLessThan(-0.5);
      // Kamera und Führungslicht auf verschiedenen Seiten der Blickachse, Gegenschein auf der Kameraseite
      const sideOf = (x: number, z: number) => Math.sign((x - sp.x) * uz - (z - sp.z) * ux);
      expect(sideOf(k.x, k.z)).toBe(-sideOf(p.px, p.pz));
      expect(sideOf(b.x, b.z)).toBe(sideOf(p.px, p.pz));
      expect(k.y).toBeGreaterThan(sp.y + 0.3);
    }
  });
  it('rückt vor Wänden heran und fällt weg, wenn kein Platz ist', () => {
    expect(planLamp('key', npc, me, 1, open)).toBe(1);
    const near = { free: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => (Math.hypot(bx - ax, by - ay, bz - az) > 1.1 ? 0.5 : 1), room: () => true };
    const k = planLamp('key', npc, me, 1, near);
    expect(k).toBeGreaterThan(0); expect(k).toBeLessThan(1);
    expect(planLamp('key', npc, me, 1, { free: () => 0, room: () => false })).toBe(0);
  });
  it('Farbe und Stärke folgen der Tageszeit, in voller Sonne schwächer', () => {
    const o = { r: 0, g: 0, b: 0, k: 0 }, K = TALK_LIGHT.key;
    const day = { ...lampTone(K, 1, 0, 0, o) }, sun = { ...lampTone(K, 1, 0, 1, o) }, night = { ...lampTone(K, 0, 0, 0, o) };
    // nachts fehlt das Himmelslicht: dort trägt das Führungslicht das Gesicht, am Tag zeichnet es nur; in voller Sonne noch schwächer
    expect(night.k).toBeGreaterThan(day.k); expect(sun.k).toBeLessThan(day.k);
    expect(night.b / night.r).toBeLessThan(day.b / day.r);
    expect(TALK_LIGHT.back.night[2]).toBeGreaterThan(TALK_LIGHT.back.night[0]);
    // Gegenlicht: die Sonne steht hinter dem Kopf – das Führungslicht wird kräftiger statt schwächer
    const back = sunOnFace(npc, me, { x: 0, y: 0.4, z: 1 }, true);
    expect(back).toBeLessThan(0); expect(lampTone(K, 1, 0, back, o).k).toBeGreaterThan(day.k);
    expect(sunOnFace(npc, me, { x: 0, y: 0.4, z: -1 }, true)).toBe(1); expect(sunOnFace(npc, me, { x: 0, y: 0.4, z: -1 }, false)).toBe(0);
  });
  it('unter Dach: volle Schankstube zeichnet nur noch, die dunkle Schmiede behält ihr Führungslicht; draußen ändert sich nichts', () => {
    const o = { key: 0, back: 0, fill: 0 }, I = TALK_LIGHT.inside;
    expect(insideK(0, 0, o)).toEqual({ key: 1, back: 1, fill: 1 });
    expect(insideK(1, 9, o).key).toBeCloseTo(I.key); expect(o.fill).toBeCloseTo(I.fill);
    expect(insideK(1, 0, o).key).toBe(1); expect(o.fill).toBeCloseTo(I.dark);
    let last = 2; for (let l = 0; l <= 1.4; l += 0.1) { const k = insideK(1, l, o).key; expect(k).toBeLessThanOrEqual(last); last = k; }
  });
  it('Schatten im Gespräch: die nächste Kaskade endet kurz hinter den Köpfen, alle Grenzen steigen bis 1', () => {
    for (const far of [110, 220, 380]) {
      const b: number[] = []; faceSplits(3, 0.1, far, b);
      expect(b).toHaveLength(3); expect(b[2]).toBe(1); expect(b[0] * far).toBeCloseTo(FACE_SHADOW.near); expect(b[1]).toBeGreaterThan(b[0]); expect(b[1]).toBeLessThan(0.7);
    }
    expect(readFileSync('src/world/environment.ts', 'utf8')).toContain("csm.mode = face ? 'custom' : 'practical'");
  });
  it('eine scharfe Hausecke am Bildrand kostet: die Kamera nimmt die andere Seite', () => {
    const npc = { x: 0, y: 1.7, z: 0 }, self = { x: 0, y: 1.7, z: 1.7 };
    // Hausecke seitlich vor der Kamera, nur auf einer Seite der beiden: Kopf und Schultern bleiben frei, der Bildrand nicht
    const corner = (sx: number) => ({
      room: () => true,
      free: (ax: number, _ay: number, az: number, bx: number, _by: number, bz: number) => {
        for (let k = 0; k <= 1; k += 0.01) { const x = (ax + (bx - ax) * k) * sx, z = az + (bz - az) * k; if (x > 0.86 && z > 2.2 && z < 3.2) return k; }
        return 1;
      },
    });
    const a = planTalk(npc, self, 16 / 9, corner(1)), b = planTalk(npc, self, 16 / 9, corner(-1));
    expect(a.side).toBe(-b.side);
    // Mauer genau neben dem Gesicht (Schärfeebene): im breiten Bildteil sichtbar, auf der anderen Seite außerhalb des Bildes
    const wall = { room: () => true, free: (ax: number, _ay: number, az: number, bx: number, _by: number, bz: number) => { for (let k = 0; k <= 1; k += 0.01) { const x = ax + (bx - ax) * k, z = az + (bz - az) * k; if (x > 0.95 && z > -0.3 && z < 0.2) return k; } return 1; } };
    expect(planTalk(npc, self, 16 / 9, wall, -1).side).toBe(1);
  });
  it('leiht Lampen aus dem Vorrat: gleiche Lichtzahl, erst ausblenden, danach zurück', () => {
    const added: unknown[] = [];
    const pool = new LampPool({ add: (l: unknown) => { added.push(l); } } as never, 6);
    pool.setCount(6);
    expect(pool.lent(0)).toBeNull();
    pool.lend(2);
    expect(pool.lent(0)).toBe(pool.lights[5]); expect(pool.lent(1)).toBe(pool.lights[4]); expect(pool.lent(2)).toBeNull();
    pool.lend(0);
    expect(pool.lent(0)).toBeNull(); expect(added.length).toBe(6);
    const src = readFileSync('src/world/talkLights.ts', 'utf8');
    expect(src).not.toMatch(/new (Point|Spot|Directional)Light|castShadow/);
  });
  it('Dachzeile und Titel heben sich auf jeder Tafel mindestens 4,5 : 1 von der hellsten Stelle dahinter ab', async () => {
    const css = readFileSync('src/ui/css/views.css', 'utf8'), tok = readFileSync('src/ui/css/tokens.css', 'utf8');
    const tx = /\.v-story \.tx \{[^}]*linear-gradient\(180deg, transparent, ([^;]*)\);/.exec(css)![1];
    // Deckkraft des Verlaufs genau dort, wo der Text beginnt (Dachzeile), und am Titel (etwas darunter, nie schwächer)
    const veil = [...tx.matchAll(/rgba\((\d+), (\d+), (\d+), ([\d.]+)\)/g)].map((m) => m.slice(1).map(Number)), at = veil[1];
    expect(veil.map((v) => v[3]), 'Verlauf wird nach unten nur dichter').toEqual(veil.map((v) => v[3]).sort((p, q) => p - q));
    const lin = (v: number) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const hex = parseInt(/--nt-gilt-hi: #([0-9a-f]{6})/i.exec(tok)![1], 16), ink = lum(hex >> 16, (hex >> 8) & 255, hex & 255);
    expect(css).toContain('.v-story .tx .nt-kicker { color: var(--nt-gilt-hi); }');
    // Titel: dunkelste Stufe seines Verlaufs; ein Textschatten schiene durch die durchsichtig gefüllten Buchstaben
    const titel = /\.v-story \.tx \.nt-title\.nt-title \{([^}]*)\}/.exec(css)![1], stufen = [...titel.matchAll(/#([0-9a-f]{6})/gi)].map((m) => parseInt(m[1], 16)).map((h) => lum(h >> 16, (h >> 8) & 255, h & 255));
    expect(stufen.length).toBeGreaterThanOrEqual(2);
    for (const m of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) if (/\.v-story[^,]*\.nt-title/.test(m[1])) expect(m[2], m[1]).not.toContain('text-shadow');
    const at2 = veil[2], tinte = Math.min(...stufen);
    for (const id of STORY_ART_IDS) {
      const { data, info } = await sharp(`public/ui/scenes/story_${id}.webp`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let hell = 0, hell2 = 0;
      // Mitte der Tafel (Breite des Titels), jede Höhe, in der der Textblock je nach Länge beginnen kann
      for (let y = Math.floor(info.height * 0.5); y < info.height; y++) for (let x = Math.floor(info.width * 0.25); x < info.width * 0.75; x++) {
        const i = (y * info.width + x) * 3, c = (v: number[], k: number) => data[i + k] * (1 - v[3]) + v[k] * v[3]; hell = Math.max(hell, lum(c(at, 0), c(at, 1), c(at, 2)));
        const zw = at.map((v, k) => (v + at2[k]) / 2); hell2 = Math.max(hell2, lum(c(zw, 0), c(zw, 1), c(zw, 2)));
      }
      expect((ink + 0.05) / (hell + 0.05), id).toBeGreaterThanOrEqual(4.5);
      expect((tinte + 0.05) / (hell2 + 0.05), `${id}: Titel`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('jedes Kapitel und jedes Ende hat ein Tafelbild, jede Bilddatei liegt bereit und bleibt klein', () => {
    for (const id of STORY_ART_IDS) { const f = `public/ui/scenes/story_${id}.webp`; expect(existsSync(f), f).toBe(true); expect(statSync(f).size, f).toBeLessThanOrEqual(112 * 1024); }
    for (const id of STORY_CHAIN) if (/^(a\d_|k\d)/.test(id)) expect(STORY_ART_IDS, id).toContain(CHAPTER_ART[id]);
    for (const k of ['tragen', 'versenken', 'teilen']) expect(STORY_ART_IDS).toContain(ENDING_ART[k]);
  });
  it('misst die Helligkeit am Ort mit der Abnahme der Grafik und zählt verliehene Lampen nicht mit', () => {
    const pool = new LampPool({ add: () => {} } as never, 6); pool.setCount(6);
    expect(pool.lightAt({ x: 0, y: 0, z: 0 })).toBe(0);
    const l = pool.lights[0], g = pool.lights[5]; l.position.set(2, 0, 0); l.intensity = 10; l.distance = 16; g.position.set(1, 0, 0); g.intensity = 50; g.distance = 16;
    pool.lend(1); const nah = pool.lightAt({ x: 0, y: 0, z: 0 }); l.position.x = 6; const fern = pool.lightAt({ x: 0, y: 0, z: 0 }); l.position.x = 17;
    expect(nah).toBeCloseTo((10 * (1 - 0.125 ** 4) ** 2) / 2 ** l.decay, 4); expect(fern).toBeLessThan(nah); expect(pool.lightAt({ x: 0, y: 0, z: 0 })).toBe(0);
  });
  it('Schulter im Vordergrund und Hintergrund sind nur im Gespräch weich', () => {
    const dof = new DepthOfFieldEffect(new PerspectiveCamera(), { focusDistance: 25, focusRange: 120, bokehScale: 1.3, resolutionScale: 0.5 });
    patchPortraitDof(dof);
    portraitBlend(dof, 0, 1.3);
    expect([portraitU.skP.value, portraitU.skNear.value, portraitU.skZone.value]).toEqual([0, 0, 0]);
    expect(portraitBlend(dof, 0, 1.3)).toBe(1.3);
    expect(portraitBlend(dof, 1, 1.3)).toBeCloseTo(PORTRAIT_DOF.blur * dof.resolution.height, 5);
    expect(portraitU.skNear.value).toBe(PORTRAIT_DOF.near);
    expect(dof.cocMaterial.fragmentShader).toContain('skNear*magnitude*step(signedDistance,0.0)');
    // neben dem Gesicht: gleich weit weg und trotzdem weich, die Schultern der Figur selbst bleiben scharf
    portraitBlend(dof, 1, 1.3, -0.2); expect(portraitU.skSide.value.toArray()).toEqual([-0.2, ...PORTRAIT_DOF.side, 1]);
    expect(PORTRAIT_DOF.side[0]).toBeGreaterThan(0.6); expect(PORTRAIT_DOF.side[1]).toBeLessThan(1.1); expect(dof.cocMaterial.uniforms.skSide).toBe(portraitU.skSide);
    portraitBlend(dof, 0, 1.3); expect(portraitU.skSide.value.w).toBe(0);
  });
});
