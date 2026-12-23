// Update 6.0 · Master-Admin: Testknöpfe der drei Akte und Systeme, die mehr tun als einen Wert setzen – Himmel, Startbildschirm, Groß-Raid,
// Geschichte. Schiffe, Kosmetik, Crew und Flotte bleiben bei ihren Wegen in `Game.admin…`. Die Oberfläche steht in ui/masterAdmin.ts.
import { FACTIONS } from '../data/factions';
import type { IslandDef } from '../data/regions';
import { ACTS, chapterLabel, STORY_CHAIN, type ActNo } from '../data/storyActs';
import { QUEST_BY_ID } from '../data/quests';
import type { QuestSystem } from '../story/questSystem';
import type { StoryGoal } from '../story/storyGoals';
import type { StoryState } from '../story/storyState';
import type { WeatherStateId } from '../world/weatherDirector';
import { createPalette, samplePalette } from '../world/timeOfDay';
import type { SeaWorld } from '../world/seaWorld';
import { fmtDist } from './format';
import type { SaveData } from './save/types';

const _pal = createPalette();

export type RaidJump = 1 | 2 | 3;
export type SkyPick = 'sonnenaufgang' | 'mittag' | 'golden' | 'abendrot' | 'mitternacht' | 'klar';

/** Himmel auf Knopfdruck: Uhrzeit, Wetter und wohin die Kamera schaut */
export const ADMIN_SKY: Readonly<Record<SkyPick, { label: string; hour: number | null; weather: WeatherStateId; look: 'sonne' | 'mond' | null; say: string }>> = {
  sonnenaufgang: { label: 'Sonnenaufgang', hour: 6.15, weather: 'passat', look: 'sonne', say: 'Sonnenaufgang bei klarem Passat. Die Kamera schaut in die Morgensonne.' },
  mittag: { label: 'Mittag', hour: 12, weather: 'passat', look: null, say: 'Es ist Mittag.' },
  golden: { label: 'Golden Hour', hour: 17.3, weather: 'passat', look: 'sonne', say: 'Goldene Stunde. Die Kamera schaut in die Abendsonne.' },
  abendrot: { label: 'Abendrot', hour: 17.85, weather: 'passat', look: 'sonne', say: 'Abendrot. Die Kamera schaut in die sinkende Sonne.' },
  mitternacht: { label: 'Mitternacht', hour: 0, weather: 'klarheit', look: 'mond', say: 'Es ist Mitternacht. Die Kamera schaut zum Mond.' },
  klar: { label: 'Klarer Himmel', hour: null, weather: 'passat', look: null, say: 'Der Himmel klart auf.' },
};

export const RAID_JUMPS: Readonly<Record<RaidJump, { label: string; sub: string }>> = {
  1: { label: 'Phase 1 · Seeblockade', sub: 'Vor der Küste, Wachflotte und Batterien stehen' },
  2: { label: 'Phase 2 · Sturm auf die Festung', sub: 'Vor der Landungsbucht, Blockade gebrochen' },
  3: { label: 'Phase 3 · Endboss', sub: 'Mit der Truppe vor dem Burgtor' },
};

export interface MasterAdminHost {
  save(): SaveData | null;
  world: SeaWorld;
  quests(): QuestSystem | null;
  /** Vorspiel, Einführung, Entern …: warum gerade nichts geht ('' = frei) */
  busy(): string;
  beginRaid(def: IslandDef): string | null;
  /** Spiel fortsetzen (Pausenmenü zu) */
  play(): void;
  goal(): StoryGoal | null;
  storyState(): StoryState | null;
  /** nach einem Sprung: Kapitel beginnen, Geschenke nachreichen, HUD und Karte auffrischen */
  storyMoved(): string[];
  /** speichern, ins Hauptmenü und dort die Szene zeigen */
  title(index: number): void;
  persist(): void;
}

/**
 * Rein: Kapitel bis vor `id` als erledigt eintragen, ohne Lohn (wie beim Einordnen alter Stände); `id` selbst beginnt danach wie jedes Kapitel von
 * allein. Liefert false, wenn `id` nicht vor einem liegt.
 */
export function skipToChapter(p: { quests: { id: string; step: number; count: number }[]; done: string[]; flags: Record<string, unknown> }, st: StoryState, id: string): boolean {
  const at = STORY_CHAIN.indexOf(id);
  if (at < 0 || p.done.includes(id) || p.quests.some((q) => q.id === id)) return false;
  for (const old of STORY_CHAIN.slice(0, at)) {
    p.quests = p.quests.filter((q) => q.id !== old);
    if (p.done.includes(old)) continue;
    p.done.push(old);
    if (!st.skipped.includes(old)) st.skipped.push(old);
  }
  delete p.flags.tracked;
  return true;
}

export class MasterAdmin {
  /** Ziel der Raid-Knöpfe (nur diese Sitzung) */
  private fort = '';
  private home: { def: IslandDef; power: string }[] | null = null;

  constructor(private readonly h: MasterAdminHost) {}

  // ------------------------------------------------------------------ Himmel

  sky(pick: SkyPick): string {
    const w = this.h.world, s = ADMIN_SKY[pick], e = w.env;
    if (w.prologueRunning) return 'Im Vorspiel führt die Geschichte Regie über Zeit und Wetter.';
    if (e.weather.forcedSeconds > 0) e.weather.force('klar', 0);
    e.weather.setState(s.weather, 3);
    if (s.hour !== null) e.time = s.hour;
    if (s.look) { const p = samplePalette(e.time, _pal), d = s.look === 'sonne' ? p.sunDir : p.moonDir; w.faceYaw(Math.atan2(d.x, d.z)); }
    return s.say;
  }

  // ------------------------------------------------------------------ Groß-Raid

  /** Festungen der fünf Mächte und das Hauptquartier der Marine */
  forts(): { def: IslandDef; power: string }[] {
    const w = this.h.world;
    return (this.home ??= w.islandDefs.filter((d) => w.isRaidIsland(d)).map((def) => ({ def, power: FACTIONS[def.factionId ?? 'marine'].name })));
  }
  get fortId(): string {
    const list = this.forts(), p = this.h.world.playerPos;
    if (this.h.world.raid) return this.h.world.raid.def.id;
    if (list.some((f) => f.def.id === this.fort)) return this.fort;
    return [...list].sort((a, b) => Math.hypot(a.def.x - p.x, a.def.z - p.z) - Math.hypot(b.def.x - p.x, b.def.z - p.z))[0]?.def.id ?? '';
  }
  pickFort(id: string) { this.fort = id; }

  /** Direkt vor die Bastion: 1 = Seeblockade, 2 = Landung, 3 = Endboss. '' = unterwegs, sonst der Grund */
  raid(phase: RaidJump): string {
    const w = this.h.world, why = this.h.busy();
    if (why) return why;
    const id = this.fortId, def = w.islandDefs.find((d) => d.id === id);
    if (!def) return 'Keine Festung gefunden.';
    const run = w.raid && !w.raid.over && w.raid.def.id === id ? w.raid : null;
    // eine andere oder schon weiter vorgerückte Belagerung verfällt, das Schiff kehrt vorher an seinen Ausgangsort zurück
    if (w.raid && (!run || run.progressStage >= phase)) { const o = w.raid.originPos; w.abortRaid(); w.teleport(o.x, o.z, o.heading); }
    if (!w.raid) { const err = this.h.beginRaid(def); if (err) return err; } else this.h.play();
    const r = w.raid;
    if (phase === 1 || !r) return '';
    const at = r.skipTo(phase);
    w.teleport(at.ship.x, at.ship.z, at.ship.heading);
    w.ship.resetDamage(); // dicht und leergepumpt: der Test beginnt nicht mit einem Leck aus der Fahrt davor
    if (at.foot) { w.docking.dropLadder(); w.adminLand(at.foot.x, at.foot.z, at.foot.yaw); } else w.adminBay(at.ship.x, at.ship.z);
    return '';
  }

  // ------------------------------------------------------------------ Geschichte

  chapters(): { id: string; act: ActNo; label: string; title: string; state: 'erledigt' | 'laeuft' | 'offen' }[] {
    const q = this.h.quests();
    return STORY_CHAIN.map((id) => ({
      id, act: QUEST_BY_ID[id].act as ActNo, label: chapterLabel(id), title: QUEST_BY_ID[id].title,
      state: q?.isDone(id) ? 'erledigt' : q?.isActive(id) ? 'laeuft' : 'offen',
    }));
  }
  storyBlock(): string {
    const why = this.h.busy();
    if (why) return why;
    return this.h.quests()?.isDone('rat') ? '' : 'Erst nach dem Rat der Gesandten (Wahl deines Teams).';
  }
  /** Vorspulen bis zum Beginn eines Kapitels: nur vorwärts, übersprungene Kapitel ohne Lohn */
  storyTo(id: string): string {
    const s = this.h.save(), st = this.h.storyState(), why = this.storyBlock();
    if (why || !s || !st) return why || 'Kein Spielstand.';
    if (!skipToChapter(s.progress, st, id)) return 'Dieses Kapitel liegt schon hinter dir oder läuft gerade.';
    const more = this.h.storyMoved();
    this.h.persist();
    return [`${chapterLabel(id)} „${QUEST_BY_ID[id].title}“ beginnt. Übersprungenes bleibt ohne Lohn.`, ...more].join(' · ');
  }
  actStart(act: ActNo): string { return STORY_CHAIN.find((id) => QUEST_BY_ID[id].act === act) ?? ''; }
  actName(act: ActNo): string { return `Akt ${ACTS[act].roman} · ${ACTS[act].title}`; }

  /** Schiff zum Ziel des laufenden Kapitels bringen: an den Steg der Insel, sonst in freies Wasser daneben */
  goalTravel(): string {
    const w = this.h.world, g = this.h.goal(), why = this.h.busy();
    if (why) return why;
    if (w.raid) return 'Erst die Belagerung beenden.';
    if (!g) return 'Das laufende Ziel hat gerade keinen Ort (oder du stehst schon davor).';
    const isl = w.islandDefs.find((d) => Math.hypot(d.x - g.x, d.z - g.z) < d.r + 40);
    if (isl && w.travelToPort(isl.id)) { this.h.persist(); return `Vor Anker bei ${isl.name}: ${g.name ?? 'das Ziel'}.`; }
    const W = w.ship.cls.W, r0 = isl ? isl.r + 40 : Math.max(60, (g.r ?? 0) + 40);
    for (let ring = 0; ring < 6; ring++) for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, r = r0 + ring * 40, x = (isl?.x ?? g.x) + Math.sin(a) * r, z = (isl?.z ?? g.z) + Math.cos(a) * r;
      if (!w.naval?.freeWater(x, z, W, 30)) continue;
      w.teleport(x, z, a + Math.PI);
      this.h.persist();
      return `Du segelst ${fmtDist(Math.hypot(x - g.x, z - g.z))} vor dem Ziel: ${g.name ?? 'offene See'}.`;
    }
    return 'Neben dem Ziel ist kein freies Wasser.';
  }

  title(index: number) { this.h.title(index); }
}
