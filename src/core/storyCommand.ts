// Update 6.0 · Spiel-Seite der Geschichte: Anschluss der drei Akte an Spielstand und Welt. Regeln und Texte stehen rein in src/story/* und
// src/data/story*.ts; hier werden sie ausgeführt: Folgen der Antworten, Geschenke (jedes einmal), abgefragte Schritte, Kartenziele, die Nacht des
// leuchtenden Meeres, das Geisterschiff, die Folgen der Festungs-Entscheidung im Showdown und das Nachreichen für eingeordnete alte Stände.
import { addMorale, hireSailor } from '../crew/crewRules';
import { ROLE_INFO } from '../crew/crewData';
import { officerLook } from '../crew/crewLooks';
import { OFFICER_BY_ID } from '../crew/crewOfficers';
import type { Officer } from '../crew/crewTypes';
import type { CharacterLook } from '../data/characterParts';
import { FACTION_IDS, type FactionId } from '../data/factions';
import { QUEST_BY_ID, VILLAGE_NPCS, type QuestDef } from '../data/quests';
import { actOf, CHAPTER_ART, chapterLabel, CROWN_TITLE, ENDING_ART, ENDINGS, GIFT_SLOOP, HEIRLOOM, opensAct, RECAP, RECAP_END, STORY_CHAIN, STORY_OUTPOSTS, type ActNo, type StoryArtId } from '../data/storyActs';
import { HARBOR_MASTER_ID, OFFICER_ID, sceneOf, type SceneDo } from '../data/storyScenes';
import { regionAt } from '../data/regions';
import { newShipEvolution } from '../data/shipEvolution';
import type { ArmadaShip } from '../fleet/fleetTypes';
import { SOCKET_BY_ID } from '../gear600/catalog';
import { ARMADA_MAX } from '../fleet/fleetData';
import { ABYSS_LAIR } from '../naval/seaBoss';
import { BIG_RAIDS, raidView, SMALL_RAIDS, type RaidEntry, type RaidWorldInfo } from '../raid/raidCatalog';
import type { DialogNpc, SceneCtx } from '../story/dialog';
import type { QuestEvent, QuestPoll, QuestSystem } from '../story/questSystem';
import { CROWN, FESTUNG, GIFT_FALLBACK, pickOnce, STORY_GLOW, type PickEffect } from '../story/storyEffects';
import { goalOf, goalReached, type GoalSpot, type GoalWorld, type StoryGoal } from '../story/storyGoals';
import { emptyStory, fillText, storyFacts, type StoryFacts, type StoryGift, type StoryKey, type StoryState } from '../story/storyState';
import type { SeaWorld } from '../world/seaWorld';
import type { SaveData } from './save/types';

export interface StoryCommandHost {
  save(): SaveData | null;
  quests(): QuestSystem | null;
  world: SeaWorld;
  /** geteilte Welt (nach Prolog und Einführung) und gerade kein Raid */
  open(): boolean;
  raidInfo(): RaidWorldInfo | null;
  /** Stück aus der Socket-Ausrüstung gutschreiben (angelegt, wenn es besser ist) */
  giveSocket(id: string): void;
  xp(n: number, fame: number): void;
  standing(f: FactionId, d: number): void;
  /** Armada geändert: Begleiter neu melden, Kartentisch auffrischen */
  fleetChanged(): void;
  event(e: QuestEvent, only?: (quest: string) => boolean): void;
  /** Kapitel, die direkt anschließen, sofort beginnen (liefert die neuen Aufträge) */
  startNext(after: QuestDef): QuestDef[];
  rewardText(q: QuestDef): string;
  war(kind: 'war' | 'liberate' | 'flagship'): GoalSpot | null;
  persist(): void;
}

/** Story-Tafel eines Kapitels (Kopfzeile, Titel, Absätze); `act`: mit diesem Kapitel beginnt ein Akt */
export interface ChapterCard { kicker: string; title: string; text: string; act?: ActNo; /** Bild der Tafel */ art?: StoryArtId }

/** Bis zum Abend rasten: kurz nach Einbruch der Nacht */
export const EVENING = 20.6;
const POWERS: readonly FactionId[] = FACTION_IDS.filter((f) => f !== 'marine');
const CROWN_BAY = 'Ruheplatz der Krone';
const free = (list: readonly ArmadaShip[], name: string): string => { let n = name; for (let k = 2; list.some((s) => s.name.toLowerCase() === n.toLowerCase()); k++) n = `${name} ${k}`; return n; };

export class StoryCommand {
  private glowT = 0;
  private listT = 0;
  private outpostAt: GoalSpot | null = null;
  private fortressAt: GoalSpot | null = null;
  private allies = false;
  private memoAt = -1;
  private memo: StoryGoal | null = null;
  private memoKey = '';
  readonly stats = { gifts: 0, picks: 0, scenes: 0, ghosts: 0, glows: 0 };

  private readonly goals: GoalWorld;

  constructor(private readonly h: StoryCommandHost, private readonly powers: readonly FactionId[] = POWERS) { this.goals = this.goalWorld(); }

  state(): StoryState | null { const s = this.h.save(); return s ? (s.progress.story ??= emptyStory()) : null; }
  facts(role?: string): StoryFacts { const s = this.h.save(), f = storyFacts(s?.progress ?? { done: [] }); return role ? { ...f, role } : f; }
  pick(k: StoryKey): string | undefined { return this.h.save()?.progress.story?.picks[k]; }
  /** läuft gerade ein Schritt dieser Art? */
  running(type: string): boolean {
    for (const p of this.h.save()?.progress.quests ?? []) if (QUEST_BY_ID[p.id]?.steps[p.step]?.type === type) return true;
    return false;
  }
  /** Zusatz hinter dem Namen („Träger der Sturmkrone“) */
  title(): string { return CROWN_TITLE[this.pick('krone') ?? ''] ?? ''; }

  // ------------------------------------------------------------------ Gespräche

  /** Offizier, der für die Mannschaft spricht: der zuletzt gekommene auf dem Flaggschiff (Posten vor Reserve) */
  speaker(): Officer | null {
    const r = this.h.save()?.roster;
    if (!r) return null;
    const home = r.officers.filter((o) => !o.ship && o.hp > 0);
    const post = home.filter((o) => r.posts.includes(o.uid));
    return post[post.length - 1] ?? home[home.length - 1] ?? r.officers[0] ?? null;
  }

  /** Rolle dieses Offiziers (Zeilen mit `when: { role }`) */
  role(): string | undefined { const o = this.speaker(); return o ? OFFICER_BY_ID[o.def]?.role : undefined; }

  vars(): Record<string, string> {
    const s = this.h.save(), o = this.speaker();
    const fort = s?.progress.raids?.fallen.at(-1) ?? Object.keys(s?.progress.conquest ?? {}).at(-1);
    const def = fort ? this.h.world.islandDefs.find((d) => d.id === fort) : null;
    return {
      name: s?.player.name ?? 'Kapitän',
      offizier: (o && OFFICER_BY_ID[o.def]?.name.split(' ')[0]) || 'dein Offizier',
      schiff: GIFT_SLOOP[this.pick('schiff') ?? ''] ?? s?.armada?.ships[0]?.name ?? 'deine Schaluppe',
      festung: def?.name ?? 'der Festung',
    };
  }

  /** Steht mit dieser Person eine Szene der Geschichte an? */
  waits(npc: string): boolean { return !!this.h.quests()?.sceneStep(npc, (q, n) => !!sceneOf(q, n)); }

  sceneFor(npc: string): SceneCtx | null {
    const at = this.h.quests()?.sceneStep(npc, (q, n) => !!sceneOf(q, n));
    const scene = at && sceneOf(at.q.id, at.step);
    if (!at || !scene) return null;
    const notes: string[] = [];
    return {
      q: at.q, scene, vars: this.vars(),
      pick: (k, v) => { const e = this.choose(k, v); if (e?.note) notes.push(e.note); },
      act: (what) => this.act(what),
      gift: (what) => this.gift(what),
      finish: () => {
        this.stats.scenes++;
        const done = this.h.quests()!.isDone(at.q.id);
        this.h.event({ type: 'talk', npc }, (id) => id === at.q.id);
        const qs = this.h.quests()!;
        // die Geschichte führt weiter: der eben bewegte Auftrag ist wieder der verfolgte
        qs.setTracked(at.q.main ? null : at.q.id);
        const out = [...notes];
        if (!done && qs.isDone(at.q.id)) {
          out.push(`Abgeschlossen: ${at.q.title} (${this.h.rewardText(at.q)})`);
          for (const n of this.h.startNext(at.q)) { const st = qs.step(n.id); if (st) out.push(`Neues Ziel: ${st.text}`); }
        } else { const st = qs.step(at.q.id); if (st) out.push(`Neues Ziel: ${st.text}`); }
        this.memoAt = -1;
        return out.join(' · ');
      },
    };
  }

  /** Antwort merken und ihre Folge ausführen (nur beim ersten Mal) */
  choose(key: StoryKey, value: string): PickEffect | null {
    const st = this.state(), s = this.h.save();
    if (!st || !s) return null;
    const e = pickOnce(st, key, value);
    if (!e) return null;
    this.stats.picks++;
    if (e.gold) s.player.gold += e.gold;
    if (e.fame) this.h.xp(0, e.fame);
    const r = s.roster;
    if (r) {
      if (e.morale) addMorale(r, e.morale);
      if (e.letters) r.letters += e.letters;
      if (e.rum) r.rum += e.rum;
      if (e.crew) for (let k = 0; k < 12 && hireSailor(r, s.ship.tier); k++);
    }
    this.h.persist();
    return e;
  }

  act(what: SceneDo) {
    if (what !== 'abend') return;
    const e = this.h.world.env;
    if (e.time >= 6 && e.time < EVENING) e.time = EVENING;
    if (e.weather.target !== 'klar' && e.weather.forcedSeconds <= 0) e.weather.setWeather('klar', true);
  }

  /** Geschenk der Geschichte übergeben: genau einmal; liefert die Hinweiszeile */
  gift(what: StoryGift, quiet = false): string | null {
    const st = this.state(), s = this.h.save();
    if (!st || !s || st.gifts.includes(what)) return null;
    st.gifts.push(what);
    this.stats.gifts++;
    let note = '';
    if (what === 'schaluppe') note = this.giveSloop(s, GIFT_SLOOP[st.picks.schiff ?? ''] ?? GIFT_SLOOP.gruenmarkt);
    else if (what === 'erbstueck') note = this.giveHeirloom(s, HEIRLOOM[st.picks.erbstueck ?? '']);
    else note = this.crown(s, st.picks.krone ?? 'tragen');
    if (!quiet) this.h.persist();
    return note;
  }

  private giveSloop(s: SaveData, name: string): string {
    const a = s.armada;
    if (!a) return '';
    if (a.ships.length >= ARMADA_MAX) { s.player.gold += GIFT_FALLBACK.sloopGold; return `Deine Docks sind voll: Lotblei zahlt dir ${GIFT_FALLBACK.sloopGold.toLocaleString('de-DE')} Gold für die Schaluppe`; }
    const nm = free([...a.ships, { name: a.flagName } as ArmadaShip], name);
    a.ships.push({ uid: `f${(a.seq++).toString(36)}`, name: nm, cls: 0, evo: newShipEvolution(), hp: 1, status: 'dock', slot: -1 });
    this.h.fleetChanged();
    return `Die Schaluppe „${nm}“ liegt in deinem Dock`;
  }

  private giveHeirloom(s: SaveData, want: string | undefined): string {
    const own = new Set(s.gear.loot ?? []);
    const id = [want, ...Object.values(HEIRLOOM)].find((x): x is string => !!x && !own.has(x) && !!SOCKET_BY_ID[x]);
    if (id) { this.h.giveSocket(id); return `Neu im Gepäck: ${SOCKET_BY_ID[id].n}`; }
    if (s.roster) s.roster.letters += GIFT_FALLBACK.heirloomLetters;
    return `Alle drei Erbstücke trägst du schon: +${GIFT_FALLBACK.heirloomLetters} Kaperbriefe`;
  }

  private crown(s: SaveData, how: string): string {
    s.progress.flags.krone = true;
    if (how === 'tragen') { if (s.roster) s.roster.letters += CROWN.letters; return `Titel „${CROWN_TITLE.tragen}“ · +${CROWN.letters} Kaperbriefe`; }
    if (how === 'versenken') {
      if (s.roster) s.roster.coins += CROWN.coins;
      this.homeGlow();
      return `Titel „${CROWN_TITLE.versenken}“ · +${CROWN.coins} Kaper-Münzen · vor Ankerglück leuchtet das Meer nun in jeder klaren Nacht`;
    }
    for (const f of this.powers) this.h.standing(f, CROWN.standing);
    return `Titel „${CROWN_TITLE.teilen}“ · Ansehen bei allen fünf Mächten +${CROWN.standing}`;
  }

  /** Krone versenkt: die Bucht vor Ankerglück leuchtet in jeder klaren Nacht (auch nach dem Laden) */
  private homeGlow() {
    const b = this.h.world.biolum;
    if (this.pick('krone') === 'versenken') b.addBay({ x: STORY_GLOW.x, z: STORY_GLOW.z, r: 520, name: CROWN_BAY }); else b.dropBay(CROWN_BAY);
  }

  /** Festung: plündern oder Flagge – die Wahl aus dem Raid merkt sich die Geschichte (die letzte vor dem Showdown gilt) */
  verdict(choice: 'flagge' | 'pluendern') {
    const st = this.state();
    if (!st || this.h.quests()?.isDone('k7')) return;
    st.picks.festung = choice === 'flagge' ? 'flagge' : 'beute';
  }

  // ------------------------------------------------------------------ Abgefragte Schritte

  poll(level: number, dist: number): QuestPoll {
    const s = this.h.save(), r = s?.roster, a = s?.armada, rs = s?.progress.raids;
    const held = Object.values(s?.progress.conquest ?? {}).filter((c) => c.conquestCount > 0).length;
    let escorts = 0;
    for (const x of a?.ships ?? []) if (x.status === 'escort' || x.status === 'expedition') escorts++;
    const forts = Math.max(rs ? rs.stats.big + rs.stats.kaiser : 0, rs?.fallen.length ?? 0, held);
    return {
      level, dist,
      seals: r?.pity.total ?? 0, officers: r?.officers.length ?? 0,
      ships: a?.ships.length ?? 0, escorts, expeditions: (a?.expeditions.length ?? 0) + (a?.logs.length ?? 0),
      outposts: rs?.stats.small ?? 0, fortresses: forts, verdicts: rs?.pending ? 0 : Math.max(rs ? rs.stats.flags + rs.stats.plundered : 0, held),
      worn: Object.values(s?.gear.outfit ?? {}).filter((id) => { const p = id ? SOCKET_BY_ID[id] : null; return !!p && (p.rarity === 'legendaer' || p.rarity === 'mythisch'); }).length,
    };
  }

  // ------------------------------------------------------------------ Kartenziele

  private goalWorld(): GoalWorld {
    const w = this.h.world, self = this;
    const isl = (id: string): GoalSpot | null => { const d = w.islandDefs.find((i) => i.id === id); return d ? { x: d.x, z: d.z, r: d.r, name: d.name } : null; };
    const near = <T extends { x: number; z: number }>(list: Iterable<T>): T | null => {
      const p = w.playerPos;
      let best: T | null = null, bd = Infinity;
      for (const q of list) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
      return best;
    };
    return {
      get pos() { return w.playerPos; },
      island: isl,
      npc: (id) => w.npcPos(id) ?? isl(Object.keys(VILLAGE_NPCS).find((k) => VILLAGE_NPCS[k].some((n) => n.id === id)) ?? ''),
      harborMaster: () => { const m = w.harborMaster; return m ? { x: m.cx, z: m.cz, name: 'Hafenmeister Lotblei', r: 3 } : null; },
      ownShip: () => (w.ship ? { x: w.ship.x, z: w.ship.z, r: 14 } : null),
      officer: () => {
        const me = self.speaker(), b = me ? null : w.npcPos('wirt');
        // eingeordneter Stand ganz ohne Offiziere: erst zu Baldo, dort liegen die Dienstakten
        if (b) return { x: b.x, z: b.z, name: 'Baldos Taverne (heuere zuerst einen Offizier an)', r: 3 };
        const o = w.officerSpot(me?.uid ?? null); return o ? { x: o.x, z: o.z, name: `${self.vars().offizier} an Deck`, r: 3 } : null;
      },
      nearestFoe: () => near(w.enemyShips.filter((e) => !e.ally)),
      nearestCamp: () => { const d = near(w.islandDefs.filter((i) => i.kind === 'camp' && (i.ring ?? 9) <= 1)); return d ? { x: d.x, z: d.z, r: d.r, name: d.name } : null; },
      castaway: () => w.nearestFloater('raft'),
      glow: () => near([STORY_GLOW, ...w.biolum.areas()]),
      ghost: () => { const g = w.naval?.enemies.find((e) => e.ghost && e.ship.alive); return g ? { x: g.ship.x, z: g.ship.z, r: 20 } : null; },
      outpost: () => { self.refreshRaids(); return self.outpostAt; },
      fortress: () => { self.refreshRaids(); return self.fortressAt; },
      verdict: () => { const p = self.h.save()?.progress.raids?.pending; return p ? isl(p.raidId) : null; },
      lair: () => ({ x: ABYSS_LAIR.x, z: ABYSS_LAIR.z, r: 60 }),
      tutorial: (act) => w.tutorialTarget(act as never),
      war: (kind) => self.h.war(kind),
    };
  }

  /** Überfälle und Festungen alle zwei Sekunden neu bewerten (die Rechnung geht über alle Inseln) */
  private refreshRaids() {
    const now = this.h.save()?.meta.playTime ?? 0;
    if (Math.abs(now - this.listT) < 2 && (this.outpostAt || this.fortressAt)) return;
    this.listT = now;
    const info = this.h.raidInfo(), w = this.h.world, p = w.playerPos;
    if (!info) return;
    const spot = (e: RaidEntry | undefined): GoalSpot | null => { const d = e && w.islandDefs.find((i) => i.id === e.islandId); return d ? { x: d.x, z: d.z, r: d.r, name: e!.name } : null; };
    const ready = SMALL_RAIDS.filter((e) => raidView(e, info).status === 'bereit');
    const first = STORY_OUTPOSTS.map((id) => ready.find((e) => e.id === id)).find((e) => !!e);
    const dist = (e: RaidEntry) => { const d = w.islandDefs.find((i) => i.id === e.islandId); return d ? Math.hypot(d.x - p.x, d.z - p.z) : Infinity; };
    this.outpostAt = spot(first ?? [...ready].sort((a, b) => dist(a) - dist(b))[0] ?? SMALL_RAIDS.find((e) => e.id === STORY_OUTPOSTS[0]));
    const forts = BIG_RAIDS.filter((e) => e.kind === 'festung');
    this.fortressAt = spot(forts.filter((e) => raidView(e, info).status === 'bereit').sort((a, b) => a.level - b.level || dist(a) - dist(b))[0] ?? forts[0]);
  }

  /** Ziel des verfolgten Auftrags (null: angekommen oder kein Ort bekannt); höchstens 20-mal je Sekunde neu gerechnet */
  goal(): StoryGoal | null {
    const t = this.h.quests()?.tracked();
    if (!t) return null;
    const now = performance.now(), key = `${t.q.id}:${t.step.type}:${t.step.text}`;
    if (key === this.memoKey && this.memoAt >= 0 && now - this.memoAt < 50) return this.memo;
    this.memoAt = now;
    this.memoKey = key;
    const g = goalOf(t.step, this.goals);
    return (this.memo = g && !goalReached(g, this.h.world.playerPos) ? g : null);
  }
  goalName(): string | undefined { return this.goal()?.name; }

  // ------------------------------------------------------------------ Laufzeit

  /** Beim Laden: Bucht der versenkten Krone, fehlende Geschenke eingeordneter Stände; liefert, was nachgereicht wurde */
  loaded(): string[] {
    const st = this.state(), s = this.h.save(), out: string[] = [];
    if (!st || !s) return out;
    this.allies = false;
    this.memoAt = -1;
    this.homeGlow();
    if (!this.h.open()) return out;
    if (st.skipped.includes('a1_schaluppe') && !st.gifts.includes('schaluppe')) {
      if (s.armada && !s.armada.ships.length) { const n = this.gift('schaluppe', true); if (n) out.push(n); } else st.gifts.push('schaluppe');
    }
    if (st.skipped.includes('a2_erbe') && !st.gifts.includes('erbstueck')) { const n = this.gift('erbstueck', true); if (n) out.push(n); }
    return out;
  }

  /** Zweimal je Sekunde: leuchtendes Meer, Geisterschiff und Verbündete im Showdown */
  tick() {
    const w = this.h.world, nav = w.naval;
    if (!nav || !this.h.open()) return;
    const sail = w.mode === 'sail', p = w.playerPos;
    // Leuchten: in jeder Nacht am Platz der Geschichte, bis der Kapitän mitten hineingefahren ist
    if (this.running('glow')) {
      const home = w.islandDefs.find((d) => d.kind === 'town');
      const near = Math.hypot(p.x - STORY_GLOW.x, p.z - STORY_GLOW.z);
      if (near < 2600 && (w.env.time >= 19.6 || w.env.time < 4.6) && w.env.weather.forcedSeconds <= 0) {
        this.glowT -= 0.5;
        if (this.glowT <= 0) { this.glowT = 240; w.biolum.trigger(STORY_GLOW.x, STORY_GLOW.z); this.stats.glows++; }
      }
      const out = !home || Math.hypot(p.x - home.x, p.z - home.z) > home.r + 260;
      if (sail && out && w.biolum.event > 0.45) { this.glowT = 0; this.h.event({ type: 'glow' }); }
    }
    // Showdown: die Garnison der eroberten Festung schickt zwei Schiffe mit
    const k7 = this.h.quests()?.isActive('k7') && this.pick('festung') === 'flagge' && sail && regionAt(p.x, p.z).id === 'schlund';
    if (k7 && !this.allies) { this.allies = true; nav.raidEscorts = nav.fleetStatus().length + FESTUNG.allies; }
    else if (!k7 && this.allies) { this.allies = false; if (!w.raid) nav.raidEscorts = null; }
  }

  /** Geisterschiff der Geschichte: zu jeder Tageszeit, sobald der Kapitän im Nebelarchipel segelt */
  get wantsGhost(): boolean { return this.running('ghost'); }

  /** Faktor auf den Kanonenschaden: im Showdown schießen die mit Festungsbeute gefütterten Geschütze härter */
  get cannonK(): number { return this.pick('festung') === 'beute' && this.h.quests()?.isActive('k7') ? FESTUNG.cannonK : 1; }

  // ------------------------------------------------------------------ Gesprächspartner und Tafeln

  /** Gesprächspartner ohne Platz in den Bewohner-Tabellen (Hafenmeister, Offizier an Deck) samt Aussehen für das Bildnis */
  person(id: string): { npc: DialogNpc; look: CharacterLook | null; face: string } | null {
    if (id === HARBOR_MASTER_ID) return { npc: { id, name: 'Henning Lotblei', title: 'Hafenmeister von Ankerglück', greet: ['Das Buch liegt offen.'] }, look: null, face: id };
    if (id !== OFFICER_ID) return null;
    const o = this.speaker(), d = o && OFFICER_BY_ID[o.def];
    if (!d) return { npc: { id, name: 'Deine Mannschaft', title: 'An Deck', greet: ['Kapitän.'] }, look: null, face: id };
    return { npc: { id, name: d.name, title: ROLE_INFO[d.role].label, greet: ['Kapitän.'] }, look: officerLook(d), face: `${id}:${d.id}` };
  }

  /** Was in der Welt mit [E] zu besprechen ist (`SeaWorld.storyWaits`) */
  waiting(who: 'hafenmeister' | 'offizier'): { name: string; uid: string } | null {
    if (!this.waits(who)) return null;
    if (who === 'hafenmeister') return { name: 'Henning Lotblei', uid: '' };
    const o = this.speaker();
    return o ? { name: OFFICER_BY_ID[o.def]?.name ?? 'Offizier', uid: o.uid } : null;
  }

  /** Story-Tafel eines neuen Kapitels; `from`: das eben erfüllte (sein Schluss steht davor) */
  card(q: QuestDef, intro: string, from?: QuestDef): ChapterCard {
    const act = opensAct(q.id) ?? undefined;
    return { kicker: chapterLabel(q.id) || 'Sturmkrone', title: q.title, text: [from?.outro, intro].filter(Boolean).join('\n'), act, art: CHAPTER_ART[q.id] };
  }

  /** Rückblick für einen eingeordneten alten Stand (einmal), sonst null */
  recap(): ChapterCard | null {
    const st = this.state(), s = this.h.save(), qs = this.h.quests();
    if (!st?.recap || !s || !qs) return null;
    st.recap = false;
    const now = STORY_CHAIN.find((id) => qs.isActive(id)) ?? [...STORY_CHAIN].reverse().find((id) => qs.isDone(id));
    if (!now) return null;
    const end = qs.isDone('k7'), step = qs.step(now);
    return { kicker: 'Was bisher geschah', title: 'Die Suche nach der Sturmkrone', text: [end ? RECAP_END : RECAP[actOf(now) ?? 1], step ? `Als Nächstes: ${step.text}.` : ''].filter(Boolean).join('\n'), art: CHAPTER_ART[now] };
  }

  /** Abspann nach der Entscheidung über die Krone */
  ending(): ChapterCard {
    const k = this.pick('krone') ?? '', e = ENDINGS[k] ?? ENDINGS.tragen;
    return { kicker: 'Ende der Hauptgeschichte', title: e.title, text: fillText(e.text, this.vars()), art: ENDING_ART[k] ?? ENDING_ART.tragen };
  }
}
