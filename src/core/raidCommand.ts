// Spiel-Seite der Raids und Überfälle (6.0, Phase 5.2): Anschluss der Seewelt an den Spielstand (`RaidHooks`), Beute und Trophäen-Offiziere, die Wahl
// „Komplett plündern“ oder „Sturmkrone-Flagge hissen“, die Kajüten-Kasse und die Daten des Raid-Planers. Regeln stehen rein in `src/raid/*`.
import type { FactionId } from '../data/factions';
import type { IslandDef } from '../data/regions';
import type { SocketDropSource } from '../gear600/catalog';
import type { CrewRarity } from '../crew/crewTypes';
import { landModeOf, landPlan, type LandMode, type LandUnitPlan } from '../raid/landingRules';
import type { ConquestRecord } from '../raid/occupation';
import { RAID_BY_ID, RAID_CATALOG, lootPreview, raidOrder, raidView, type LootLine, type RaidEntry, type RaidView, type RaidWorldInfo } from '../raid/raidCatalog';
import type { RaidHooks } from '../raid/raidHooks';
import { emptyKasse, smallRecord, trophyProgress, type RaidSave, type TributeChest, type TrophyProgress } from '../raid/raidSave';
import { applySpoils, countWin, rollBig, rollSmall, type Spoils, type SpoilsChoice, type SpoilsHost, type SpoilsResult } from '../raid/raidSpoils';
import type { SkirmishState } from '../raid/skirmish';
import type { SeaWorld } from '../world/seaWorld';
import { addItem, itemCount } from './inventory';
import type { OccupationSystem } from './occupationSystem';
import type { SaveData } from './save/types';

export interface RaidCommandHost {
  save(): SaveData | null;
  world: SeaWorld;
  occupation: OccupationSystem;
  /** Talent „Entern“ (0,2 = +20 %) */
  boarding(): number;
  party(): { players: number; index: number };
  friendly(f: FactionId): boolean;
  xp(n: number): void;
  /** Hartholz in den Frachtraum; liefert, was nicht hineinpasste */
  wood(n: number): number;
  /** Ausrüstung mit Sockeln aus der gemeinsamen Drop-Tabelle: Namen der Stücke (schon Vollständiges wird zu Gold) */
  gear(rarities: readonly CrewRarity[], src: SocketDropSource): string[];
  toast(t: string, secs?: number): void;
  persistNow(): void;
  /** Bild „Außenposten gefallen“ */
  showOutpost(p: OutpostWin): void;
}

/** Was das Siegesbild eines kleinen Überfalls zeigt */
export interface OutpostWin { entry: RaidEntry; spoils: Spoils; result: SpoilsResult; downed: string[]; readyIn: number }
/** Was das Bild „Festung erobert!“ nach der Wahl zeigt */
export interface FortressWin { entry: RaidEntry; choice: SpoilsChoice; spoils: Spoils; result: SpoilsResult; record: ConquestRecord | null }

export interface PlannerView {
  level: number;
  list: (RaidView & { dist: number; loot: LootLine[]; def: IslandDef })[];
  mode: LandMode;
  /** Wer beim nächsten Landgang mitkommt */
  party: LandUnitPlan[];
  kasse: TributeChest;
  trophies: TrophyProgress[];
}

const GOLD_PER_WOOD = 45, GOLD_PER_SUPPLY = 60;

export class RaidCommand {
  constructor(private readonly h: RaidCommandHost) {}

  raids(): RaidSave | null { return this.h.occupation.raids(); }

  /** Anschluss der Seewelt */
  hooks(): RaidHooks {
    const h = this.h;
    return {
      roster: () => h.save()?.roster ?? null,
      raids: () => this.raids(),
      time: () => h.save()?.meta.playTime ?? 0,
      boarding: () => h.boarding(),
      party: () => h.party(),
      friendly: (f) => h.friendly(f),
      changed: () => { this.dirty = true; },
      won: (e, s, downed) => this.outpostWon(e, s, downed),
    };
  }
  /** Verwundete oder geheilte Offiziere seit dem letzten Speichern */
  dirty = false;

  // ------------------------------------------------------------------ Beute

  private spoilsHost(src: SocketDropSource): SpoilsHost {
    const h = this.h, s = h.save()!;
    return {
      gold: (n) => { s.player.gold += n; },
      xp: (n) => h.xp(n),
      wood: (n) => { const over = h.wood(n); if (over > 0) s.player.gold += over * GOLD_PER_WOOD; },
      supplies: (n) => { const got = addItem(s.gear, 'proviant', n); if (got < n) s.player.gold += (n - got) * GOLD_PER_SUPPLY; },
      gear: (r) => h.gear(r, src),
    };
  }

  private outpostWon(e: RaidEntry, _s: SkirmishState, downed: readonly string[]) {
    const s = this.h.save(), rs = this.raids();
    if (!s || !rs) return;
    const now = s.meta.playTime, spoils = rollSmall(rs, e);
    countWin(rs, e, { now });
    const result = applySpoils(spoils, rs, s.roster ?? null, s.ship.tier, this.spoilsHost('raid'));
    this.h.persistNow();
    this.h.showOutpost({ entry: e, spoils, result, downed: [...downed], readyIn: smallRecord(rs, e.id).readyAt - now });
  }

  /** Groß-Raid gewonnen: die Wahl steht aus (überlebt Neuladen) */
  fortressTaken(raidId: string, o: { first: boolean; batteries: number; down: number }): boolean {
    const rs = this.raids();
    if (!rs || RAID_BY_ID[raidId]?.size !== 'gross') return false;
    rs.pending = { raidId, first: o.first, batteries: o.batteries, down: o.down };
    this.h.persistNow();
    return true;
  }
  get pending() { return this.raids()?.pending ?? null; }

  /** Wahl nach dem Sieg: Lohn, Besatzung oder leere Mauern, Zähler, Trophäen-Offiziere */
  choose(choice: SpoilsChoice): FortressWin | null {
    const s = this.h.save(), rs = this.raids(), p = rs?.pending;
    const e = p ? RAID_BY_ID[p.raidId] : null;
    if (!s || !rs || !p || !e) return null;
    const c: SpoilsChoice = e.kind === 'kaiser' ? 'pluendern' : choice;
    rs.pending = null;
    const spoils = rollBig(rs, e, c, p.first);
    countWin(rs, e, { now: s.meta.playTime, batteries: p.batteries, officersDown: p.down, choice: c });
    const def = this.h.world.islandDefs.find((d) => d.id === e.islandId);
    let record: ConquestRecord | null = null;
    if (e.kind !== 'kaiser' && def) record = c === 'flagge' ? this.h.occupation.conquer(def, e.factionId ?? 'marine') : this.h.occupation.plunder(def, e.factionId ?? 'marine');
    const result = applySpoils(spoils, rs, s.roster ?? null, s.ship.tier, this.spoilsHost('raidboss'));
    this.h.persistNow();
    return { entry: e, choice: c, spoils, result, record };
  }

  // ------------------------------------------------------------------ Raid-Planer am Kartentisch

  info(): RaidWorldInfo | null {
    const s = this.h.save(), rs = this.raids(), w = this.h.world;
    if (!s || !rs) return null;
    const by = new Map(w.islandDefs.map((d) => [d.id, d] as const));
    return {
      now: s.meta.playTime, level: s.player.level,
      discovered: (id) => { const d = by.get(id); return !!d && (!d.uncharted || w.discovered.has(id)) && (w.discovered.has(id) || d.kind === 'citadel'); },
      owner: (id) => { const d = by.get(id); return d ? w.ownerFaction(d) : null; },
      friendly: (f) => this.h.friendly(f),
      marineStanding: s.progress.standing?.marine ?? 0,
      conquest: (id) => this.h.occupation.record(id) ?? null,
      kaiserRest: (id) => w.kaiserInfo(id as never)?.cooldown ?? 0,
      small: (id) => smallRecord(rs, id),
      active: w.skirmish?.running ?? (w.raid ? w.raid.def.id : null),
    };
  }

  view(): PlannerView | null {
    const s = this.h.save(), rs = this.raids(), i = this.info();
    if (!s || !rs || !i) return null;
    const w = this.h.world, p = w.playerPos;
    const list: PlannerView['list'] = [];
    for (const e of RAID_CATALOG) {
      const def = w.islandDefs.find((d) => d.id === e.islandId);
      if (!def) continue;
      const v = raidView(e, i);
      list.push({ ...v, def, dist: Math.hypot(def.x - p.x, def.z - p.z), loot: lootPreview(e, v.wins) });
    }
    list.sort((a, b) => raidOrder(a, b, s.player.level) || a.dist - b.dist);
    const pt = this.h.party(), mode = landModeOf(s.roster);
    return {
      level: s.player.level, list, mode, kasse: { ...rs.kasse }, trophies: trophyProgress(rs),
      party: s.roster ? landPlan(s.roster, s.ship.tier, s.meta.playTime, { players: pt.players, index: pt.index, mode: 'begleiten', boarding: this.h.boarding() }) : [],
    };
  }

  /** Schalter „An Land begleiten / Schiff bewachen“ */
  setMode(m: LandMode) {
    const r = this.h.save()?.roster;
    if (!r) return;
    r.land = m;
    this.h.persistNow();
  }

  /** Kajüten-Kasse leeren */
  collect(): string {
    const s = this.h.save(), rs = this.raids();
    if (!s || !rs) return '';
    const k = emptyKasse(rs), h = this.spoilsHost('raid');
    if (k.gold + k.holz + k.nachschub <= 0) return 'Die Kajüten-Kasse ist leer.';
    if (k.gold) h.gold(k.gold);
    if (k.holz) h.wood(k.holz);
    if (k.nachschub) h.supplies(k.nachschub);
    this.h.persistNow();
    const parts = [`${k.gold.toLocaleString('de-DE')} Gold`];
    if (k.holz) parts.push(`${k.holz} Hartholz`);
    if (k.nachschub) parts.push(`${k.nachschub} Nachschub`);
    return `Tribut abgeholt: ${parts.join(', ')}.`;
  }

  /** Proviant an Bord (Anzeige) */
  get provisions(): number { const s = this.h.save(); return s ? itemCount(s.gear, 'proviant') : 0; }
}
