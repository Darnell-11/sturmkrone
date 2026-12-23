// Die Seewelt-Seite des lebendigen Meeres (Phase 4.3C). Der reine `WorldEventDirector` (world/worldEventDirector.ts) führt Ereignisse, Konvois und
// Wetterzellen als Daten; diese Klasse macht in Spielernähe echte Schiffe daraus (`NavalSystem.spawnEventShip`, höchstens eines je Bild), schreibt
// Lage, Rumpf und Ausgang der Schiffe in die Daten zurück, baut sie in der Ferne wieder zu Daten ab, lässt den Tiefsee-Leviathan erscheinen, birgt
// Treibgut, mischt die Wetterzelle am Spieler in das Wetter, liefert Strömung und Flaute als Fahrtfaktor und meldet Ausgänge an das Spiel (Belohnungen).
import type { DriftRaft } from './life';
import { Color, type Camera, type Object3D, type Scene, type Vector3 } from 'three';
import { battleFx } from '../vfx/battleFx';
import { audio } from '../audio/audio';
import type { IslandDef } from '../data/regions';
import { profileOf, type GoodId } from '../data/economy';
import { factionShipLook, SHIP_CLASSES, type NavalRole, type ShipLook } from '../data/ships';
import { CONVOY, DIRECTOR, FLOTSAM, GHOST, RESCUE, SMUGGLER, STORM_RESCUE, WRECK, WORLD_BOSSES, WORLD_EVENT_DEFS, blockadeHulk, HULK_R, type WorldBossId } from '../data/seaEvents';
import { aiEvolution, type ShipEvolution } from '../data/shipEvolution';
import { capVolley, dangerOfLevel, groupScale, mitigation, worldBossHull, type VolleyWindow } from '../data/balanceConfig';
import { worldBossStats } from '../naval/worldBosses';
import { FACTIONS, type FactionId } from '../data/factions';
import type { NavalSystem, EnemyShip, EventShipLink, SpawnYield } from '../naval/naval';
import type { Ship } from '../entities/ship/ship';
import { LeviathanBoss, type LeviathanHooks } from '../naval/leviathanBoss';
import { CurrentField, buildCurrentLanes, currentBoost, newCurrentSample, type CurrentLane, type CurrentSample } from './oceanCurrents';
import { cellSightK, cellSpeedK, newCellSample, type CellSample } from './weatherCells';
import { WorldEventDirector, emptyWorldEvents, type DirectorIsland, type DirectorNotice, type FlotsamCrate, type Interest, type RescueChoice, type SupplyFront, type WorldEvent, type WorldEventState } from './worldEventDirector';
import type { ConvoySite, ConvoyState, DefenseReward, SeaShipRec } from './tradeConvoys';
import { WorldEventView, type OceanUniformRefs } from './worldEventView';
import type { FarSite } from './farBattle';
import { FAR_FLEET, type FarFleet } from './farFleet';
import type { HarborAssets } from './harbor496d';
import type { SmokeSystem } from './smoke';
import type { ParticleSystem } from './particles';
import type { Weather } from './weather';
import { WEATHER_CELL_DEFS } from '../data/seaEvents';

/** Meldungen an das Spiel (Belohnungen, Markt, Hinweise) */
export type SeaEventNews =
  | { type: 'spawn'; event: WorldEvent; dist: number }
  | { type: 'convoyArrived'; convoy: ConvoyState }
  | { type: 'convoyThreat'; convoy: ConvoyState; dist: number }
  | { type: 'convoyDefended'; convoy: ConvoyState; reward: DefenseReward }
  /** `units` = Ladung dieses Kauffahrers, `last` = der Konvoi ist damit am Ende (6.0) */
  | { type: 'convoyPlundered'; convoy: ConvoyState; byPlayer: boolean; boarded: boolean; units: number; last: boolean }
  | { type: 'eventEnd'; event: WorldEvent; firstKill: boolean; dist: number }
  | { type: 'crate'; event: WorldEvent; crate: FlotsamCrate }
  /** Begegnung (4.5C): der Spieler ist langsam an Schiffbrüchige oder einen Schmuggler herangefahren – das Spiel fragt, was er tun will */
  | { type: 'encounter'; event: WorldEvent }
  /** Kriegs-Nachschub (4.5C): Kaperschiffe der Gegenseite greifen den Transport an */
  | { type: 'supplyRaid'; event: WorldEvent; dist: number }
  /** 6.0: die Truhe eines Schatzwracks ist an Bord */
  | { type: 'salvaged'; event: WorldEvent };

/** 6.0: Arbeit längsseits (Schatzwrack, Havarist): Beschriftung und Fortschritt 0 … 1 für die Plakette; `busy` = es geht gerade voran */
export interface SeaWork { evId: string; kind: 'wrack' | 'havarist'; label: string; p: number; busy: boolean }

/** Was die Schicht von der Seewelt braucht */
export interface LiveHost {
  /** 4.8B: anwesende Gruppenmitglieder samt Spieler (1 … 5): der Rumpf eines Weltbosses wächst mit (fehlt es, gilt 1) */
  groupSize?: () => number;
  scene: Scene;
  naval: NavalSystem;
  weather: Weather;
  ocean: OceanUniformRefs;
  smoke: SmokeSystem | null;
  spray: ParticleSystem;
  heightAt(x: number, z: number): number;
  /** 6.0: Schaumspur in die Spurkarte der See */
  foam?(ax: number, az: number, bx: number, bz: number, r: number, foam: number): void;
  /** Spielerschiff und Lage der Spielfigur (Interessenpunkt) */
  ship: Ship;
  focus(): { x: number; z: number };
  /** Der Spieler segelt (nur dann Bergen, Zonen, Leviathan-Angriffe) */
  sailing(): boolean;
  /** Shader eines neuen Schiffs parallel vorübersetzen */
  warm(o: Object3D): void;
  shake(a: number): void;
  hurt(dmg: number, x: number, z: number): void;
  /** Dunst der Szene (Farbe, Sichtweite) */
  fog(): { color: Color; far: number };
  /** Laufende Belagerungen für den Kriegs-Nachschub (4.5C, aus dem Krieg der Mächte); ohne Krieg leer */
  fronts?(): readonly SupplyFront[];
  /** 6.0: Leucht-Nacht (dann zieht das Geisterschiff) */
  glowNight?(): boolean;
  /** 6.0: Schlachten im Krieg der Mächte ohne echte Schiffe (nur Daten) */
  warSites?(out: FarSite[]): void;
  /** 6.0: Schiffe der Armadas ohne echtes Modell (Silhouetten am Horizont) */
  warShips?(add: FarFleet['add']): void;
}

const SYNC_EVERY = 0.25;
const TICK = 1;

/** Aussehen eines Ereignis-Schiffs */
function lookOf(role: SeaShipRec['role'], power: FactionId | null, bossId: WorldBossId | null): { look: ShipLook; ghost: boolean } {
  if (bossId) {
    const L = WORLD_BOSSES[bossId].look!;
    const base = L.power ? factionShipLook(L.power) : factionShipLook('kurogane');
    return { look: { ...base, hull: L.hull, stripe: L.stripe, sail: L.sail, flagColor: L.flagColor, power: L.power, figurehead: bossId === 'ryujin' ? 'storm_dragon' : 'leviathan_skull', lanterns: true }, ghost: !!L.ghost };
  }
  if (role === 'korsar') return { look: power ? factionShipLook(power) : { hull: '#2A1E1A', stripe: '#7A1F1A', sail: '#3A3230', flag: 'totenkopf', flagColor: '#1E1A20', figurehead: 'leviathan_skull', lanterns: true }, ghost: false };
  // Schmuggler (4.5C): dunkler Rumpf, violette Zierstreifen, rauchgraue Segel, keine Flagge einer Macht
  if (role === 'schmuggler') return { look: { hull: '#231C28', stripe: '#8E5BD6', sail: '#4A4250', flag: 'totenkopf', flagColor: '#2A1E34', figurehead: 'keine', lanterns: true }, ghost: false };
  // 6.0: das Geisterschiff – morsches, blasses Holz mit grünem Schimmer, zerfetztes Tuch
  if (role === 'geist') return { look: { hull: '#33443F', stripe: '#7FE8D0', sail: '#9FC4BA', flag: 'totenkopf', flagColor: '#1D3A35', figurehead: 'leviathan_skull', lanterns: true }, ghost: true };
  if (role === 'galeone') return { look: { hull: '#5C3A1F', stripe: '#D9A441', sail: '#F4E6C6', flag: 'krone', flagColor: '#C89B2E', figurehead: 'royal_griffin', lanterns: true, power: power ?? undefined }, ghost: false };
  return { look: power ? factionShipLook(power) : { hull: '#8A5A2B', stripe: '#2F6E4F', sail: '#F6EAD0', flag: 'anker', flagColor: '#2F6E4F', figurehead: 'keine', lanterns: true }, ghost: false };
}

const ROLE_NAME: Record<SeaShipRec['role'], string> = {
  frachter: 'Konvoi-Frachter', eskorte: 'Konvoi-Eskorte', korsar: 'Korsar', galeone: 'Schatz-Galeone', wache: 'Blockadeschiff', boss: 'Weltboss', schmuggler: 'Schmuggler',
  geist: 'Geisterschiff', havarist: 'Havarist', jaeger: 'Piratenjäger',
};
/** 6.0: höchstens so viele ehemalige Ereignis-Schiffe fahren als gewöhnlicher Verkehr weiter, und ab dieser Entfernung (m) verschwinden sie */
const LOOSE_MAX = 6, LOOSE_FAR = 1900;
/** 6.0: Dauer (s), in der ein Geisterschiff im Morgengrauen abtaucht */
const FADE = GHOST.dive;

interface SpawnJob { owner: string; rec: SeaShipRec }
interface BuildJob { owner: string; rec: SeaShipRec; it: Generator<SpawnYield, EnemyShip> }

export class WorldEventsLive {
  readonly director: WorldEventDirector;
  readonly lanes: CurrentLane[];
  readonly currents: CurrentField;
  readonly view: WorldEventView;
  readonly leviathan: LeviathanBoss;
  /** Meldungen an das Spiel */
  onNews: (n: SeaEventNews) => void = () => {};
  /** Ruht (Raid, Titelbild): kein Takt, keine Schiffe */
  paused = false;

  private readonly ships = new Map<string, EnemyShip>();
  private readonly owners = new Map<string, string>();
  private queue: SpawnJob[] = [];
  /** Schiff, das gerade in Teilschritten entsteht */
  private job: BuildJob | null = null;
  private acc = 0;
  private syncT = 0;
  private hornT = 10;
  private boltT = 6;
  private readonly interest: Interest[] = [{ x: 0, z: 0 }];
  private readonly cur: CurrentSample = newCurrentSample();
  private readonly cell: CellSample = newCellSample();
  private readonly tmpCell: CellSample = newCellSample();
  private readonly tmpCur: CurrentSample = newCurrentSample();
  private leviEngaged = false;
  private readonly leviVolley: VolleyWindow = { t: -99, sum: 0 };
  // ---------- 4.92: geteilter Leviathan (Besitzer simuliert, alle anderen zeigen eine Kopie) ----------
  /**
   * Kopie: Lage, Leben, Auftauchen und Tod aus dem Netz (setzt `SharedEntities` je Schritt; null = selbst gesteuert bzw. keiner). Solange eine
   * Kopie läuft, rechnet diese Welt den Leviathan nicht selbst: keine Bahn, keine Angriffe, Treffer gehen roh an den Besitzer (`onLevHitOut`).
   */
  levMirror: { x: number; z: number; hp: number; mhp: number; up: number; dead: boolean } | null = null;
  /** Besitzer: Ziel der Aggro-Tabelle, wenn es ein Mitspieler ist (sein Schiff; null = das eigene) */
  levAggro: Ship | null = null;
  /** Besitzer ohne eigenes Ereignis (übernommen): der Leviathan kämpft weiter, wo er ist */
  levAdopted = false;
  /** Treffer auf die Kopie (roher Schaden, Durchschlag) – liefert die angezeigte Schätzung */
  onLevHitOut: ((dmg: number, pen: number) => number) | null = null;
  /** Besitzer: ein Schlag trifft das Schiff eines Mitspielers (Aggro-Ziel) bzw. ein Tentakel-Schlag beginnt (Warnring für alle) */
  onLevPeerHit: ((dmg: number) => void) | null = null;
  onLevSlam: ((x: number, z: number) => void) | null = null;
  /** läuft gerade ein Leviathan aus dem eigenen Ereignis (oder übernommen) – dann meldet diese Welt ihn an */
  get levOwnActive(): boolean { return this.leviathan.active && !this.levMirror && (this.levEventId !== '' || this.levAdopted); }
  /** hat diese Welt ein eigenes Leviathan-Ereignis (Belohnung über den Director) */
  get levOwnEvent(): boolean { return this.levEventId !== ''; }
  private levEventId = '';
  /** Treffer eines Mitspielers auf den eigenen geteilten Leviathan (Rüstung wie bei eigenen Kugeln) */
  levApplyHit(dmg: number, pen: number): number {
    const L = this.leviathan;
    if (!L.active || !L.alive) return 0;
    const dealt = L.damage(dmg * (1 - mitigation(worldBossStats('leviathan').armor, pen)));
    this.leviEngaged = true;
    if (this.levEventId) { this.director.engage(this.levEventId); this.director.setBossHp(this.levEventId, L.frac); }
    return dealt;
  }
  private clock = 0;
  private readonly islandById = new Map<string, IslandDef>();
  /** Begegnungen (4.5C): wann zuletzt gefragt (Uhr der Schicht), damit ein „Später“ nicht sofort wieder fragt */
  private readonly askedAt = new Map<string, number>();
  /** 6.0: Schiffe beendeter Ereignisse, die in Sicht weiterfahren (statt vor den Augen zu verschwinden) */
  private readonly loose: EnemyShip[] = [];
  /** 6.0: Geisterschiffe, die sich gerade auflösen (Restzeit in s) */
  private readonly fading: { e: EnemyShip; t: number }[] = [];
  /** 6.0: laufende Arbeit längsseits (oder null) */
  work: SeaWork | null = null;
  private readonly hulkAt = { x: 0, z: 0 };
  private readonly workView: SeaWork = { evId: '', kind: 'wrack', label: '', p: 0, busy: false };
  private reefHitT = 0;
  /** 6.0: Kampfplätze am Horizont und Schiffe echter Schlachten (für die Leuchtsignale), einmal je Sekunde neu gelesen */
  private readonly farSites: FarSite[] = [];
  /** 6.0: einzelne Flöße abseits der Ereignisse (dieselbe Liste wie `SeaLife.rafts`) */
  drift: readonly DriftRaft[] = [];
  private readonly signals: { x: number; z: number; power: FactionId | null; seed: number }[] = [];
  /** Hafen-Modelle geladen: Kisten, Wracks und Riffe können gezeichnet werden */
  setKit(models: HarborAssets['models']) { this.view.setKit(models); }
  /** Silhouetten am Horizont: jedes Schiff eines Konvois oder Ereignisses, das gerade nur als Daten fährt */
  private readonly farAdd: FarFleet['add'] = (key, x, z, heading, tier, sails) => {
    const f = this.interest[0];
    if (Math.hypot(x - f.x, z - f.z) < FAR_FLEET.range) this.view.fleet.add(key, x, z, heading, tier, sails);
  };
  private farShips() {
    const S = this.director.state, add = this.farAdd, F = this.view.fleet;
    F.begin();
    for (const c of S.convoys) for (const l of [c.ships, c.corsairs]) for (const r of l) if (!r.down && !this.ships.has(r.id)) add(r.id, r.x, r.z, r.heading, r.classTier, r.sail > 0.3);
    for (const e of S.events) if (e.phase !== 'beendet') for (const r of e.ships) if (!r.down && r.role !== 'geist' && !this.ships.has(r.id)) add(r.id, r.x, r.z, r.heading, r.classTier, r.sail > 0.3);
    this.host.warShips?.(add);
    F.end();
  }
  private readBattles() {
    const p = this.host.ship, S = this.signals;
    this.farSites.length = 0;
    this.host.warSites?.(this.farSites);
    S.length = 0;
    for (const e of this.host.naval.enemies) if (e.battle && e.ship.alive && S.length < 8 && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) < DIRECTOR.beaconRange) S.push({ x: e.ship.x, z: e.ship.z, power: e.power ?? null, seed: S.length });
  }
  /** Gerade offene Frage (das Spiel zeigt das Fenster; bis zur Antwort keine zweite) */
  asking: string | null = null;

  constructor(private readonly host: LiveHost, islands: readonly IslandDef[], state: WorldEventState | null, seed: number) {
    const dIslands: DirectorIsland[] = islands.map((i) => ({
      id: i.id, name: i.name, x: i.x, z: i.z, r: i.r, ring: i.ring ?? 1, kind: i.kind, factionId: i.factionId ?? null, uncharted: !!i.uncharted,
      harbor: i.kind === 'harbor' || i.kind === 'town', blackMarket: !!profileOf(i).blackMarket, mega: !!i.mega, skerry: !!i.skerry,
    }));
    for (const i of islands) this.islandById.set(i.id, i);
    const sites: ConvoySite[] = islands.filter((i) => (i.kind === 'harbor' || i.kind === 'town') && !i.uncharted && (i.ring ?? 1) <= 3).map((i) => ({
      id: i.id, name: i.name, x: i.x, z: i.z, r: i.r, ring: i.ring ?? 1, dangerTier: i.dangerTier ?? 1, factionId: i.factionId ?? null, profile: profileOf(i),
    }));
    this.director = new WorldEventDirector({ islands: dIslands, sites, fronts: () => this.host.fronts?.() ?? [], glowNight: () => this.host.glowNight?.() ?? false }, state, seed);
    this.lanes = buildCurrentLanes(islands);
    this.currents = new CurrentField(this.lanes);
    this.view = new WorldEventView(host.scene, this.lanes, host.ocean, host.smoke);
    this.leviathan = new LeviathanBoss(host.scene);
    this.leviathan.group.visible = false;
    const nav = host.naval;
    nav.flowK = (s) => this.flowK(s.x, s.z, s.heading);
    nav.sightK = (x, z) => cellSightK(this.director.cellAt(x, z, this.tmpCell));
    nav.onEventHit = (e) => this.onHit(e);
  }

  /** Zustand neu setzen (Spielstand geladen): alle echten Schiffe abbauen, dann die Daten übernehmen */
  load(state: WorldEventState | null, seed: number) {
    this.releaseAll();
    this.director.state = state ?? emptyWorldEvents(seed);
  }

  /** Der ganze Zustand für den Spielstand (vorher Lage und Rumpf der echten Schiffe zurückschreiben) */
  snapshot(): WorldEventState {
    this.sync();
    const s = this.director.snapshot();
    // echte Schiffe sind im Spielstand nie „live“: nach dem Laden entstehen sie neu
    for (const e of s.events) e.live = false;
    for (const c of s.convoys) c.live = false;
    return s;
  }

  // ---------- Fahrt, Wetter ----------

  /** Fahrtfaktor an (x, z) mit Kurs `heading`: Strömung (bis +35 %) mal Flaute */
  flowK(x: number, z: number, heading: number): number {
    const k = currentBoost(heading, this.currents.sample(x, z, this.tmpCur));
    return k * cellSpeedK(this.director.cellAt(x, z, this.tmpCell));
  }

  /** Strömung und Wetterzelle am Spielerschiff (für Anzeige und Bugwelle) */
  get playerCurrent(): CurrentSample { return this.cur; }
  get playerCell(): CellSample { return this.cell; }
  /** Name der Strömung am Spieler (oder null) */
  get currentName(): string | null { return this.cur.lane >= 0 && this.cur.strength > 0.15 ? this.lanes[this.cur.lane].name : null; }

  // ---------- Takt ----------

  /** Ein Logikschritt (60 Hz) */
  update(dt: number) {
    if (this.paused) return;
    this.clock += dt;
    const h = this.host, p = h.ship, f = h.focus();
    this.interest[0].x = f.x; this.interest[0].z = f.z;
    // Strömung und Zelle am Spieler; die Zelle mischt das Wetter (lokal statt global)
    this.currents.sample(p.x, p.z, this.cur);
    this.director.cellAt(f.x, f.z, this.cell);
    h.weather.cell = this.cell.cell && this.cell.k > 0.001 ? { k: this.cell.k, params: WEATHER_CELL_DEFS[this.cell.cell.kind].params } : null;
    // Planung im Sekundentakt
    this.acc += dt;
    if (this.acc >= TICK) {
      const step = this.acc;
      this.acc = 0;
      this.director.update(step, this.interest);
      for (const n of this.director.drain()) this.news(n);
      this.zones();
      this.readBattles();
      this.farShips();
    }
    this.syncT -= dt;
    if (this.syncT <= 0) { this.syncT = SYNC_EVERY; this.sync(); this.stream(); this.encounters(); }
    this.pumpSpawn();
    this.updateLeviathan(dt);
    this.stepWork(dt);
    this.stepFading(dt);
    this.flotsam();
    this.bossAtmosphere(dt);
  }

  /** Ein Bild zeichnen */
  render(frameDt: number, camera: Camera, light: number, show: boolean) {
    this.view.root.visible = show;
    if (!show) return;
    const fog = this.host.fog();
    this.view.update(frameDt, this.director.state, camera, { heightAt: (x, z) => this.host.heightAt(x, z), light, flash: this.host.weather.flash, fogColor: fog.color, fogFar: fog.far, farSites: this.farSites, signals: this.signals, drift: this.drift, foam: this.host.foam }, true);
  }

  /** Beim Laden: alle Darstellungen einmal zeigen (Shader vorübersetzen) */
  prewarm(on: boolean, at: Vector3) {
    this.view.prewarm(on, at);
    if (on) this.leviathan.prewarm(at); else if (!this.leviathan.active) this.leviathan.group.visible = false;
  }

  // ---------- Echte Schiffe ----------

  private recOf(owner: string, recId: string): { rec: SeaShipRec | null; ev: WorldEvent | null; cv: ConvoyState | null } {
    const ev = this.director.eventById(owner) ?? null;
    if (ev) return { rec: ev.ships.find((s) => s.id === recId) ?? null, ev, cv: null };
    const cv = this.director.convoyById(owner) ?? null;
    if (cv) return { rec: cv.ships.find((s) => s.id === recId) ?? cv.corsairs.find((s) => s.id === recId) ?? null, ev: null, cv };
    return { rec: null, ev: null, cv: null };
  }

  /** Lage, Rumpf und Ausgang der echten Schiffe in die Daten zurückschreiben */
  private sync() {
    const nav = this.host.naval;
    for (const [recId, e] of this.ships) {
      const owner = this.owners.get(recId)!;
      const { rec } = this.recOf(owner, recId);
      const gone = !nav.enemies.includes(e);
      if (!rec) { if (!gone) nav.removeEventShip(e); this.ships.delete(recId); this.owners.delete(recId); continue; }
      if (gone) {
        // abgebaut von außen (Raid-Start, eigener Untergang): wieder Daten, kein Ausgang
        this.ships.delete(recId); this.owners.delete(recId);
        this.setLive(owner, false);
        continue;
      }
      const s = e.ship;
      rec.x = s.x; rec.z = s.z; rec.heading = s.heading;
      rec.hull = s.maxHull > 0 ? Math.max(0, s.hull / s.maxHull) : 0;
      rec.sail = s.sail;
      if (nav.hitByPlayer(e, 10)) rec.byPlayer = true;
      if (e.captured) rec.boarded = true;
      const dead = !s.alive || s.sinking > 0 || !!e.captured;
      // Kampfunfähig zählt als erledigt – außer Frachter und Galeone, die der Spieler noch entern kann (dann zählt die volle Ladung)
      const disabledDown = s.disabled && (rec.role !== 'frachter' && rec.role !== 'galeone' && rec.role !== 'havarist' || !rec.byPlayer);
      if (!rec.down && (dead || disabledDown)) rec.down = true;
    }
    // 6.0: Schiffe ohne Ereignis räumt die Ferne ab
    const p = this.host.ship;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const e = this.loose[i], gone = !nav.enemies.includes(e);
      if (gone || Math.hypot(e.ship.x - p.x, e.ship.z - p.z) > LOOSE_FAR) { if (!gone) nav.removeEventShip(e); this.loose.splice(i, 1); }
    }
  }

  private setLive(owner: string, on: boolean) {
    const ev = this.director.eventById(owner);
    if (ev) { ev.live = on; return; }
    const cv = this.director.convoyById(owner);
    if (cv) cv.live = on;
  }

  /** Nähe prüfen: in Reichweite echte Schiffe anlegen, in der Ferne wieder zu Daten machen */
  private stream() {
    const p = this.host.ship;
    const st = this.director.state;
    const near = (x: number, z: number) => Math.hypot(x - p.x, z - p.z);
    for (const c of st.convoys) {
      const d = near(c.x, c.z);
      const done = c.endedAt >= 0;
      if (!c.live && !done && d < DIRECTOR.materialize) {
        c.live = true;
        for (const r of c.ships) if (!r.down) this.queue.push({ owner: c.id, rec: r });
      }
      // Korsaren eines Überfalls, die noch nicht auf See sind
      if (c.live && !done) for (const r of c.corsairs) if (!r.down && !this.ships.has(r.id) && this.job?.rec !== r && !this.queue.some((q) => q.rec === r)) this.queue.push({ owner: c.id, rec: r });
      if (c.live && (d > DIRECTOR.dematerialize || done) && !this.anyEngaged(c.id)) this.release(c.id, done);
    }
    for (const ev of st.events) {
      if (ev.kind === 'treibgut' || !ev.ships.length) continue;
      const b = ev.ships[0];
      const d = near(b ? b.x : ev.x, b ? b.z : ev.z);
      const done = ev.phase === 'beendet';
      if (ev.bossId === 'leviathan') continue;
      if (!ev.live && !done && d < DIRECTOR.materialize) {
        ev.live = true;
        for (const r of ev.ships) if (!r.down) this.queue.push({ owner: ev.id, rec: r });
      }
      // später hinzugekommene Schiffe (Kaperschiffe gegen den Kriegs-Nachschub, 4.5C) laufen ebenfalls vom Stapel
      else if (ev.live && !done) for (const r of ev.ships) if (!r.down && !this.ships.has(r.id) && this.job?.rec !== r && !this.queue.some((q) => q.rec === r)) this.queue.push({ owner: ev.id, rec: r });
      if (ev.live && (d > DIRECTOR.dematerialize || done) && !this.anyEngaged(ev.id)) this.release(ev.id, done);
    }
  }

  /** Kämpft gerade ein Schiff dieses Besitzers mit dem Spieler (dann wird nichts abgebaut, auch nicht in der Ferne)? */
  private anyEngaged(owner: string): boolean {
    const p = this.host.ship;
    for (const [recId, e] of this.ships) {
      if (this.owners.get(recId) !== owner) continue;
      if (e.state === 'engage' && e.provoked && Math.hypot(e.ship.x - p.x, e.ship.z - p.z) < 1200) return true;
    }
    return false;
  }

  /** Echte Schiffe eines Besitzers abbauen (ihre Daten bleiben); `ended` = das Ereignis ist vorbei: auch erledigte Wracks fort */
  private release(owner: string, ended: boolean) {
    const nav = this.host.naval;
    this.sync();
    for (const [recId, e] of [...this.ships]) {
      if (this.owners.get(recId) !== owner) continue;
      // ein kampfunfähiges Schiff, das man zurücklässt, ist erledigt (sonst käme es beim nächsten Mal mit 1 Rumpfpunkt wieder)
      const { rec } = this.recOf(owner, recId);
      if (rec && e.ship.disabled) rec.down = true;
      // brennende oder sinkende Wracks bleiben stehen, bis sie das Seesystem selbst abräumt (kein Verschwinden vor den Augen); sie gehören dann
      // keinem Ereignis mehr (Kennung leer), Beute und Lohn hat das Ereignis schon vergeben
      const p = this.host.ship, d = Math.hypot(e.ship.x - p.x, e.ship.z - p.z);
      if (ended && (e.ship.disabled || e.ship.sinking > 0)) { if (e.ev) e.ev.owner = ''; }
      // 6.0: ein Geisterschiff taucht ab, alle anderen fahren in Sicht einfach weiter (als gewöhnlicher Verkehr ohne Zone)
      else if (ended && e.ghost && e.ev && d < LOOSE_FAR) { e.ev.owner = ''; e.ev.zone = null; this.fading.push({ e, t: FADE }); }
      else if (ended && e.ev && d < LOOSE_FAR - 200) { e.ev.owner = ''; e.ev.zone = null; this.setLoose(e); }
      else nav.removeEventShip(e);
      this.ships.delete(recId); this.owners.delete(recId);
    }
    this.queue = this.queue.filter((q) => q.owner !== owner);
    if (this.job?.owner === owner) { this.job.it.return(undefined as unknown as EnemyShip); this.job = null; }
    this.setLive(owner, false);
  }

  /** 6.0: ein Schiff ohne Ereignis weiterfahren lassen; sind es zu viele, geht das entfernteste außer Sicht */
  private setLoose(e: EnemyShip) {
    const p = this.host.ship, nav = this.host.naval;
    this.loose.push(e);
    if (this.loose.length <= LOOSE_MAX) return;
    let far = 0, fd = -1;
    for (let i = 0; i < this.loose.length; i++) { const s = this.loose[i].ship, d = Math.hypot(s.x - p.x, s.z - p.z); if (d > fd) { fd = d; far = i; } }
    if (fd > 700) { nav.removeEventShip(this.loose[far]); this.loose.splice(far, 1); }
  }

  /** 6.0: Ende der Geisterschiffe: der Bug senkt sich, das Schiff fährt unter die See, Nebel und Gischt quellen auf, dann ist es fort */
  private stepFading(dt: number) {
    if (!this.fading.length) return;
    const h = this.host, nav = h.naval;
    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i], s = f.e.ship;
      f.t -= dt;
      if (f.t <= 0 || !nav.enemies.includes(f.e)) { if (nav.enemies.includes(f.e)) nav.removeEventShip(f.e); this.fading.splice(i, 1); continue; }
      nav.diveGhost(f.e, 1 - Math.max(0, f.t / FADE));
      if (h.smoke && Math.random() < dt * 9) {
        const a = (Math.random() - 0.5) * s.cls.L, b = (Math.random() - 0.5) * s.cls.W;
        const x = s.x + Math.sin(s.heading) * a + Math.cos(s.heading) * b, z = s.z + Math.cos(s.heading) * a - Math.sin(s.heading) * b;
        h.smoke.puff(x, h.heightAt(x, z) + 1 + Math.random() * 6, z, { size: 5, grow: 14, life: 4.5, tone: GHOST_MIST, alpha: 0.42, spread: 2, rise: 0.8, drag: 0.8, wind: 0.6, jitter: 2 });
      }
    }
  }

  /** 6.0: ein Schiff einer Macht ist in einer Schlacht gesunken: Trümmer und Überlebende (Regeln im Director) */
  battleLoss(e: EnemyShip) {
    if (this.paused) return;
    this.director.aftermath(e.ship.x, e.ship.z, e.power ?? null);
  }

  /** Alle echten Schiffe abbauen (Laden, Raid) */
  releaseAll() {
    const nav = this.host.naval;
    this.sync();
    for (const e of this.loose) if (nav.enemies.includes(e)) nav.removeEventShip(e);
    for (const f of this.fading) if (nav.enemies.includes(f.e)) nav.removeEventShip(f.e);
    this.loose.length = 0; this.fading.length = 0; this.work = null; nav.reefs.length = 0;
    for (const e of this.ships.values()) if (nav.enemies.includes(e)) nav.removeEventShip(e);
    this.ships.clear(); this.owners.clear(); this.queue = [];
    if (this.job) { this.job.it.return(undefined as unknown as EnemyShip); this.job = null; }
    for (const e of this.director.state.events) e.live = false;
    for (const c of this.director.state.convoys) c.live = false;
    if (this.leviathan.active) this.leviathan.deactivate();
    nav.bossTarget = null;
  }

  /**
   * Neue Ereignis-Schiffe entstehen in Teilschritten (`NavalSystem.spawnEventShipSteps` → `buildShipSteps`): je Logikschritt höchstens `BUILD_MS`
   * Millisekunden Schiffsbau, immer nur ein Schiff zugleich. Ein Schiffsmodell kostet am Stück 50 bis 100 ms; verteilt bleibt jedes Bild flüssig.
   * Ist das Schiff inzwischen erledigt oder sein Ereignis abgebaut, wird der halbe Bau verworfen (er hing noch nicht in der Szene).
   */
  private pumpSpawn() {
    if (!this.job) {
      const next = this.queue.shift();
      if (!next) return;
      this.job = this.startJob(next);
      if (!this.job) return;
    }
    const job = this.job;
    if (job.rec.down || !this.recOf(job.owner, job.rec.id).rec) { job.it.return(undefined as unknown as EnemyShip); this.job = null; return; }
    const t0 = performance.now();
    for (;;) {
      const r = job.it.next();
      if (r.done) { this.adopt(r.value, job); this.job = null; return; }
      // nach einem Textur-Upload oder beim Warten auf den Browser ist dieses Bild fertig (NavalSystem.uploadSteps)
      if (r.value === 'gpu' || r.value === 'wait' || performance.now() - t0 >= WorldEventsLive.BUILD_MS) return;
    }
  }

  /** Zeitbudget je Logikschritt für den Bau neuer Ereignis-Schiffe (ms) */
  static readonly BUILD_MS = 3;

  /** Bau eines Ereignis-Schiffs vorbereiten: Aussehen, Ausbau, Rolle, Verbindung zum Ereignis (Formation, Route, Zone, Beute des Korsaren) */
  private startJob(job: SpawnJob): BuildJob | null {
    const { rec, ev, cv } = this.recOf(job.owner, job.rec.id);
    if (!rec || rec.down || this.ships.has(rec.id)) return null;
    const nav = this.host.naval;
    const power = ev ? ev.power : cv ? cv.power : null;
    const level = ev ? ev.level : cv!.level;
    const bossId = ev?.bossId ?? null;
    // Kaperschiffe gegen den Kriegs-Nachschub tragen die Farben der Gegenseite, sonst sind Korsaren Piraten ohne Macht
    const raider = rec.role === 'korsar' && ev?.kind === 'nachschub';
    const { look, ghost } = lookOf(rec.role, rec.role === 'korsar' ? (raider ? (ev!.foe as FactionId | null) ?? null : null) : bossId ? WORLD_BOSSES[bossId].look?.power ?? null : power, bossId);
    const danger = dangerOfLevel(level);
    const evo: ShipEvolution = bossId ? { ...WORLD_BOSSES[bossId].evo }
      : rec.role === 'galeone' ? { hullTier: danger >= 3 ? 5 : 4, sailTier: 4, cannonTier: danger >= 3 ? 4 : 3 }
      : rec.role === 'frachter' ? aiEvolution('haendler', danger)
      : rec.role === 'korsar' ? aiEvolution('jaeger', danger)
      : rec.role === 'wache' ? aiEvolution('grenze', danger)
      : rec.role === 'geist' ? { hullTier: 4, sailTier: 2, cannonTier: danger >= 3 ? 4 : 3 }
      : rec.role === 'havarist' ? aiEvolution('haendler', danger)
      : rec.role === 'jaeger' ? aiEvolution('jaeger', danger)
      : aiEvolution('eskorte', danger);
    const role: NavalRole = rec.role === 'frachter' || rec.role === 'galeone' || rec.role === 'schmuggler' || rec.role === 'havarist' ? 'haendler' : rec.role === 'korsar' ? 'jaeger' : bossId ? 'legende' : 'patrouille';
    const lead = ev ? ev.ships.find((s) => s.slot === 0) : cv ? cv.ships.find((s) => s.role === 'frachter') : undefined;
    const leadShip = lead && lead !== rec ? this.ships.get(lead.id) : undefined;
    const fr = cv?.ships.find((s) => s.role === 'frachter' && !s.down) ?? (ev?.kind === 'nachschub' ? ev.ships.find((s) => s.role === 'frachter') : undefined);
    const zoneR = ev && (ev.kind === 'blockade' || ev.kind === 'weltboss' || ev.kind === 'geisterschiff' || ev.kind === 'piratenjaeger') ? WORLD_EVENT_DEFS[ev.kind].zone : 0;
    const link: EventShipLink = {
      owner: job.owner, recId: rec.id, role: rec.role,
      leadId: leadShip ? leadShip.ship.entityId : null,
      route: ev?.route ?? cv?.route ?? null, leg: ev?.leg ?? cv?.leg ?? 1,
      zone: zoneR > 0 ? { x: ev!.kind === 'blockade' ? ev!.x : rec.x, z: ev!.kind === 'blockade' ? ev!.z : rec.z, r: zoneR } : null,
      preyId: rec.role === 'korsar' && fr ? this.ships.get(fr.id)?.ship.entityId ?? null : null,
      bossId, slot: rec.slot,
    };
    const bd = bossId ? WORLD_BOSSES[bossId] : null;
    const supplyName = ev?.kind === 'nachschub' ? (rec.role === 'frachter' ? 'Nachschub-Transporter' : rec.role === 'korsar' ? 'Kaperschiff' : 'Nachschub-Eskorte') : null;
    const shipPower = raider ? (ev!.foe as FactionId | null) : ev ? ev.power : cv ? cv.power : null;
    const name = bd ? bd.name : supplyName ? `${supplyName}${shipPower && FACTIONS[shipPower] ? ` (${FACTIONS[shipPower].name})` : ''}`
      : rec.role === 'galeone' ? 'Schatz-Galeone' : rec.role === 'schmuggler' ? 'Schmuggler' : ev?.kind === 'schmuggler' ? 'Schmuggler-Logger'
      : rec.role === 'geist' ? ev!.name
      : rec.role === 'jaeger' || rec.role === 'havarist' ? `${ROLE_NAME[rec.role]}${power && FACTIONS[power] ? ` (${FACTIONS[power].name})` : ''}`
      : cv && rec.role !== 'korsar' ? `${ROLE_NAME[rec.role]}${cv.power ? ` (${FACTIONS[cv.power].name})` : ''}` : ROLE_NAME[rec.role];
    const it = nav.spawnEventShipSteps({
      x: rec.x, z: rec.z, heading: rec.heading, classTier: rec.classTier, level, look, role, power: raider ? (ev!.foe as FactionId | null) ?? undefined : rec.role === 'korsar' || rec.role === 'schmuggler' || (ev?.kind === 'schmuggler') ? undefined : (bd?.look?.power ?? power ?? undefined),
      name, evo, hullFrac: rec.hull, sailFrac: rec.sail, link, ghost,
      // 6.0: beladene Rümpfe liegen tief, der Havarist treibt mit Schlagseite und gebrochenen Masten
      laden: rec.role === 'frachter' ? CONVOY.laden : rec.role === 'galeone' ? CONVOY.laden * 1.1 : rec.role === 'havarist' ? STORM_RESCUE.laden : 0,
      listing: rec.role === 'havarist' ? STORM_RESCUE.listing * (rec.id.charCodeAt(rec.id.length - 3) % 2 ? 1 : -1) : 0,
      masts: rec.role === 'havarist' ? 1 : 0,
      maxHull: bd ? Math.round(worldBossHull(SHIP_CLASSES[bd.classTier].hp, bd.level, bd.hullK) * groupScale(this.host.groupSize?.() ?? 1)) : undefined,
    });
    return { owner: job.owner, rec, it };
  }

  /** Fertig gebautes Ereignis-Schiff übernehmen: Lage aus den Daten (es kann sich während des Baus bewegt haben), Feindschaft, Formation */
  private adopt(e: EnemyShip, job: BuildJob) {
    const { rec, ev, cv } = this.recOf(job.owner, job.rec.id);
    const r = rec ?? job.rec;
    e.ship.x = r.x; e.ship.z = r.z; e.ship.heading = r.heading;
    e.ship.prev = { x: r.x, z: r.z, heading: r.heading };
    // Konvoi- und Ereignis-Schiffe, die schon einmal vom Spieler angegriffen wurden, bleiben feindlich
    // ein hochgenommenes Schmuggler-Treffen bleibt feindlich, auch wenn seine Schiffe neu entstehen (Teleport, Abbau in der Ferne)
    if ((cv?.playerHitConvoy && r.role !== 'korsar') || (ev && ev.engagedUntil > this.director.state.t && r.byPlayer) || (ev?.kind === 'schmuggler' && ev.busted)) e.provoked = true;
    this.ships.set(r.id, e);
    this.owners.set(r.id, job.owner);
    this.host.warm(e.ship.model.group);
    // Formationsführer nachtragen (er kann nach seinen Begleitern entstanden sein)
    if (r.slot === 0) for (const [rid, o] of this.ships) if (this.owners.get(rid) === job.owner && o.ev && o !== e && o.ev.role !== 'korsar') o.ev.leadId = e.ship.entityId;
    if (r.role === 'frachter') for (const [rid, o] of this.ships) if (this.owners.get(rid) === job.owner && o.ev?.role === 'korsar') o.ev.preyId = e.ship.entityId;
  }

  /** Der Spieler hat ein Ereignis-Schiff getroffen: die ganze Gruppe wehrt sich (Opt-In), das Ereignis läuft nicht ab */
  private onHit(e: EnemyShip) {
    const L = e.ev;
    if (!L) return;
    // 6.0: Schiffe ohne Ereignis wehren sich gemeinsam
    if (!L.owner) { for (const o of this.loose) if (o.power === e.power && Math.hypot(o.ship.x - e.ship.x, o.ship.z - e.ship.z) < 500) o.provoked = true; return; }
    const cv = this.director.convoyById(L.owner);
    if (cv && L.role !== 'korsar') cv.playerHitConvoy = true;
    this.director.engage(L.owner);
    for (const [rid, o] of this.ships) {
      if (this.owners.get(rid) !== L.owner || !o.ev) continue;
      if (L.role === 'korsar' ? o.ev.role === 'korsar' : o.ev.role !== 'korsar') o.provoked = true;
    }
  }

  /** Zonen: wer in eine Blockade oder in die Reichweite eines Weltbosses fährt, hält das Ereignis im Gefecht (es läuft nicht ab) */
  private zones() {
    const p = this.host.ship;
    for (const ev of this.director.state.events) {
      if (ev.phase === 'beendet' || !ev.zone) continue;
      // 6.0: Piratenjäger zählen erst, wenn sie wirklich angreifen
      if (ev.kind === 'piratenjaeger' && !this.anyEngaged(ev.id)) continue;
      const b = ev.kind === 'weltboss' || ev.kind === 'geisterschiff' || ev.kind === 'piratenjaeger' ? ev.ships[0] : null;
      if (Math.hypot(p.x - (b ? b.x : ev.x), p.z - (b ? b.z : ev.z)) < ev.zone) this.director.engage(ev.id, 30);
    }
  }

  // ---------- Tiefsee-Leviathan ----------

  private updateLeviathan(dt: number) {
    const ev = this.director.state.events.find((e) => e.bossId === 'leviathan' && e.phase !== 'beendet') ?? null;
    const L = this.leviathan, h = this.host, p = h.ship;
    const nav = h.naval;
    this.levEventId = ev ? ev.id : '';
    // 4.92: Kopie eines geteilten Leviathans (ein Mitspieler steuert ihn) – auch ohne eigenes Ereignis
    if (this.levMirror) { this.mirrorLeviathan(dt, ev); return; }
    if (this.levAdopted && !ev) { this.freeLeviathan(dt); return; }
    if (!ev) {
      if (L.active) { L.deactivate(); nav.bossTarget = null; }
      return;
    }
    const d = Math.hypot(ev.x - p.x, ev.z - p.z);
    if (!L.active && d < DIRECTOR.materialize) {
      const bd = WORLD_BOSSES.leviathan;
      L.activate(ev.x, ev.z, Math.round(worldBossHull(SHIP_CLASSES[bd.classTier].hp, bd.level, bd.hullK) * groupScale(this.host.groupSize?.() ?? 1)), ev.bossHp ?? 1, bd.level);
      const levArmor = worldBossStats('leviathan').armor;
      this.leviEngaged = false;
      ev.live = true;
      nav.bossTarget = {
        hitTest: (q) => L.hitTest(q),
        damage: (n, pen) => { const dealt = L.damage(n * (1 - mitigation(levArmor, pen))); this.leviEngaged = true; this.director.engage(ev.id); this.director.setBossHp(ev.id, L.frac); return dealt; },
      };
    }
    if (!L.active) return;
    if (d > DIRECTOR.dematerialize && !this.leviEngaged) { L.deactivate(); nav.bossTarget = null; ev.live = false; return; }
    const r = ev.route!, k = Math.min(ev.leg ?? 1, r.length / 2 - 1);
    const goal = { x: r[k * 2], z: r[k * 2 + 1] };
    if (Math.hypot(goal.x - L.x, goal.z - L.z) < 60 && (ev.leg ?? 1) < r.length / 2 - 1) ev.leg = (ev.leg ?? 1) + 1;
    const engage = h.sailing() && (this.leviEngaged || Math.hypot(p.x - L.x, p.z - L.z) < ev.zone);
    // 4.92: die Aggro-Tabelle des Shards kann einen Mitspieler zum Ziel machen – dann schlägt der Leviathan dessen Schiff
    const tgt = this.levAggro && this.levAggro.alive ? this.levAggro : p.alive ? p : null;
    L.update(dt, (x, z) => h.heightAt(x, z), tgt, goal, engage || (!!tgt && tgt !== p), this.levHooks(tgt));
    ev.x = L.x; ev.z = L.z;
    const b = ev.ships[0];
    if (b) { b.x = L.x; b.z = L.z; b.byPlayer = true; }
    this.director.setBossHp(ev.id, L.frac);
    if (!L.alive && this.leviEngaged) this.leviEngaged = false;
  }

  /** 4.92: Rückrufe des Leviathans – Schläge treffen das eigene Schiff oder (Aggro-Ziel) das Schiff eines Mitspielers über den Shard */
  private levHooks(tgt: Ship | null): LeviathanHooks {
    const hk = this.levHookObj;
    hk.tgt = tgt;
    if (hk.api) return hk.api;
    const h = this.host, p = h.ship, L = this.leviathan;
    hk.api = {
      shake: (a) => h.shake(a),
      splash: (x, z, big) => splash(x, z, big),
      hitShip: (dmg, px, pz) => {
        const t = hk.tgt;
        if (t && t !== p) { this.onLevPeerHit?.(dmg); return; }
        if (!p.alive) return;
        const capped = capVolley(this.leviVolley, this.clock, dmg, p.maxHull);
        const dealt = p.damage(capped, 'kugel', null);
        p.shoveX += px; p.shoveZ += pz;
        h.hurt(dealt, p.x, p.z);
      },
      roar: () => audio.play('roar', 1, { x: L.x, z: L.z }),
      slam: (x, z) => this.onLevSlam?.(x, z),
    };
    return hk.api;
  }
  private readonly levHookObj: { tgt: Ship | null; api: LeviathanHooks | null } = { tgt: null, api: null };

  /**
   * 4.92: Kopie eines geteilten Leviathans – die Lage, das Leben und das Auftauchen kommen vom Besitzer; diese Welt zeichnet ihn nur, zeigt die
   * Warnringe seiner Schläge (`remoteSlam`) und schickt eigene Treffer roh an den Besitzer. Fällt er, endet ein eigenes Ereignis ohne eigene
   * Belohnung (den Abschuss schreibt der Shard allen Beteiligten gut).
   */
  private mirrorLeviathan(dt: number, ev: WorldEvent | null) {
    const m = this.levMirror!, L = this.leviathan, h = this.host, nav = h.naval;
    if (!L.active) {
      L.activate(m.x, m.z, m.mhp, m.mhp > 0 ? m.hp / m.mhp : 1, WORLD_BOSSES.leviathan.level);
      if (ev) ev.live = true;
    }
    L.follow(m.x, m.z, m.dead ? 0 : Math.max(1, m.hp), m.mhp, m.dead ? 0 : m.up);
    nav.bossTarget = this.mirrorTarget;
    L.update(dt, (x, z) => h.heightAt(x, z), null, null, false, this.levHooks(null));
    if (ev) { ev.x = L.x; ev.z = L.z; const b = ev.ships[0]; if (b) { b.x = L.x; b.z = L.z; } }
    if (m.dead && ev && ev.phase !== 'beendet') this.director.end(ev, 'gesiegt', false);
  }
  private readonly mirrorTarget = {
    hitTest: (q: Vector3) => this.leviathan.hitTest(q),
    damage: (n: number, pen: number) => this.onLevHitOut?.(n, pen) ?? 0,
  };

  /** 4.92: übernommener Leviathan ohne eigenes Ereignis (der bisherige Besitzer ist fort): er kämpft weiter, wo er ist */
  private freeLeviathan(dt: number) {
    const L = this.leviathan, h = this.host, p = h.ship, nav = h.naval;
    if (!L.active) { this.levAdopted = false; return; }
    nav.bossTarget = this.ownTarget;
    const tgt = this.levAggro && this.levAggro.alive ? this.levAggro : p.alive ? p : null;
    L.update(dt, (x, z) => h.heightAt(x, z), tgt, null, h.sailing() || (!!tgt && tgt !== p), this.levHooks(tgt));
    if (!L.alive && L.up < 0.05) { L.deactivate(); nav.bossTarget = null; this.levAdopted = false; }
  }
  private readonly ownTarget = {
    hitTest: (q: Vector3) => this.leviathan.hitTest(q),
    damage: (n: number, pen: number) => this.levApplyHit(n, pen),
  };

  // ---------- Treibgut ----------

  private flotsam() {
    const h = this.host, p = h.ship;
    if (!h.sailing() || !p.alive) return;
    for (const ev of this.director.state.events) {
      if (!ev.crates || ev.phase === 'beendet' || Math.hypot(ev.x - p.x, ev.z - p.z) > FLOTSAM.spread + 80) continue;
      for (const c of ev.crates) {
        if (c.taken || Math.hypot(c.x - p.x, c.z - p.z) > p.cls.W * 0.5 + FLOTSAM.pickup) continue;
        const got = this.director.collectCrate(ev.id, c.id);
        if (got) { this.onNews({ type: 'crate', event: ev, crate: got }); audio.play('coin', 0.8, { x: c.x, z: c.z }); }
      }
    }
    // die Kisten treiben leicht zum Schiff, wenn es nah ist (wie Beutekisten)
    for (const ev of this.director.state.events) {
      if (!ev.crates || ev.phase === 'beendet') continue;
      for (const c of ev.crates) {
        if (c.taken) continue;
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz);
        if (d > 1 && d < p.cls.L * 1.4) { const k = Math.min(d, 0.25) / d; c.x += dx * k; c.z += dz * k; }
      }
    }
  }

  // ---------- 6.0: Schatzwrack und Havarist ----------

  /** Abstand (m) eines Punktes zur Bordwand des Spielerschiffs (Kapsel aus Länge und Breite) */
  private hullDist(x: number, z: number): number {
    const p = this.host.ship, fx = Math.sin(p.heading), fz = Math.cos(p.heading), hl = Math.max(0, p.cls.L * 0.5 - p.cls.W * 0.5);
    const dx = x - p.x, dz = z - p.z, a = Math.max(-hl, Math.min(hl, dx * fx + dz * fz));
    return Math.hypot(dx - fx * a, dz - fz * a) - p.cls.W * 0.5;
  }

  /**
   * Je Logikschritt: am Riff eines Schatzwracks aufhalten (das Schiff gleitet daran entlang), und wer langsam längsseits liegt, arbeitet: das Beiboot
   * holt die Truhe, die Pumpen des Havaristen gewinnen. Der Stand steht in `work` (Plakette).
   */
  private stepWork(dt: number) {
    const h = this.host, p = h.ship, nav = h.naval;
    this.work = null;
    this.reefHitT -= dt;
    let reefs = 0;
    for (const ev of this.director.state.events) {
      if (ev.phase === 'beendet') continue;
      if (ev.kind === 'schatzwrack' || ev.kind === 'blockade') {
        // 6.0: der brennende Rumpf vor einem blockierten Hafen ist ein Hindernis wie das Riff eines Schatzwracks
        const hulk = ev.kind === 'blockade', at = hulk ? blockadeHulk(ev, this.hulkAt) : ev, R = hulk ? HULK_R : WRECK.reefR;
        const d0 = Math.hypot(at.x - p.x, at.z - p.z);
        if (d0 > 2400) continue;
        const r = nav.reefs[reefs] ?? (nav.reefs[reefs] = { id: '', x: 0, z: 0, r: 0 });
        r.id = `riff:${ev.id}`; r.x = at.x; r.z = at.z; r.r = R + 4; reefs++;
        if (d0 > 220 || !p.alive) continue;
        const d = this.hullDist(at.x, at.z);
        if (d < R) {
          const pen = R - d, k = pen / (d0 || 1);
          p.x += (p.x - at.x) * k; p.z += (p.z - at.z) * k;
          if (this.reefHitT <= 0 && Math.abs(p.speed) > 3) { this.reefHitT = 1.2; h.shake(0.45); audio.play('crack', 0.8, { x: p.x, z: p.z }); }
          p.speed *= Math.max(0, 1 - 3 * dt);
        }
        if (!hulk && !ev.claimed) this.workAt(ev, 'wrack', d - WRECK.reefR, WRECK.reach, WRECK.slow, dt);
      } else if (ev.kind === 'sturmbergung' && ev.live) {
        const s = ev.ships[0], e = s && this.ships.get(s.id);
        if (!e || s.byPlayer || s.down) continue;
        const d = this.hullDist(e.ship.x, e.ship.z) - e.ship.cls.W * 0.5;
        this.workAt(ev, 'havarist', d, STORM_RESCUE.reach, STORM_RESCUE.slow, dt);
        // je weiter die Pumpen sind, desto höher und gerader liegt er
        const k = 1 - (ev.work ?? 0) * 0.7;
        e.ship.laden = STORM_RESCUE.laden * k;
        e.ship.listing = Math.sign(e.ship.listing || 1) * STORM_RESCUE.listing * k;
      }
    }
    nav.reefs.length = reefs;
  }

  /** Arbeit an einem Ereignis: Reichweite `reach` (m bis zur Bordwand), Höchstfahrt `slow` (m/s) */
  private workAt(ev: WorldEvent, kind: SeaWork['kind'], d: number, reach: number, slow: number, dt: number) {
    const h = this.host, p = h.ship;
    if (!h.sailing() || !p.alive || d > reach * 2.2) return;
    const w = this.workView, near = d <= reach, calm = Math.abs(p.speed) <= slow;
    w.evId = ev.id; w.kind = kind; w.busy = near && calm;
    if (w.busy) {
      const before = ev.work ?? 0;
      w.p = this.director.workOn(ev.id, dt);
      // Fortschritt hörbar: Ruderschläge bzw. Pumpen
      if (Math.floor(w.p * 6) !== Math.floor(before * 6)) audio.play(kind === 'wrack' ? 'splash' : 'sail', 0.5, { x: ev.x, z: ev.z });
      w.label = kind === 'wrack' ? 'Beiboot holt die Truhe' : 'Pumpen und Leinen halten den Havaristen';
      if (w.p >= 1) { for (const n of this.director.drain()) this.news(n); return; }
    } else {
      w.p = ev.work ?? 0;
      w.label = near ? (kind === 'wrack' ? 'Fahrt wegnehmen – das Beiboot kann nicht übersetzen' : 'Fahrt wegnehmen – die Leine reißt') : kind === 'wrack' ? 'Näher ans Wrack – längsseits gehen' : 'Näher an den Havaristen – längsseits gehen';
    }
    this.work = w;
  }

  // ---------- Weltbosse: Blitze und Nebelhorn ----------

  private bossAtmosphere(dt: number) {
    const p = this.host.ship;
    this.hornT -= dt; this.boltT -= dt;
    let nearest: WorldEvent | null = null, nd = Infinity;
    for (const ev of this.director.state.events) {
      if (ev.kind !== 'weltboss' || ev.phase === 'beendet') continue;
      const b = ev.ships[0];
      const d = Math.hypot((b?.x ?? ev.x) - p.x, (b?.z ?? ev.z) - p.z);
      if (d < nd) { nd = d; nearest = ev; }
    }
    if (!nearest) return;
    const b = nearest.ships[0];
    const bx = b?.x ?? nearest.x, bz = b?.z ?? nearest.z;
    if (this.boltT <= 0 && nd < 3800) {
      this.boltT = 5 + Math.random() * 5;
      const f = this.host.focus();
      this.host.weather.strikeAt({ x: f.x, y: 0, z: f.z } as Vector3, bx + (Math.random() - 0.5) * 220, bz + (Math.random() - 0.5) * 220);
    }
    if (this.hornT <= 0 && nd < 3400) {
      this.hornT = 26 + Math.random() * 8;
      audio.play('foghorn', Math.max(0.25, 1 - nd / 3400), { x: bx, z: bz });
    }
  }

  // ---------- Begegnungen (4.5C) ----------

  /**
   * Viermal je Sekunde: wer langsam an Schiffbrüchige oder einen Schmuggler heranfährt, wird gefragt (Meldung `encounter`, das Spiel zeigt die Wahl);
   * Schiffbrüchige an Bord ziehen mit dem Schiff, bis es vor ihrem Zielhafen liegt.
   */
  private encounters() {
    const h = this.host, p = h.ship;
    const t = this.clock;
    for (const ev of this.director.state.events) {
      if (ev.phase === 'beendet') continue;
      if (ev.kind === 'schiffbruch' && ev.rescue?.choice === 'eskorte') {
        this.director.follow(ev.id, p.x, p.z);
        const port = ev.rescue.portId ? this.islandById.get(ev.rescue.portId) : undefined;
        if (port && Math.hypot(port.x - p.x, port.z - p.z) - port.r < RESCUE.escortArrive) this.director.rescueArrived(ev.id);
        continue;
      }
      if (!h.sailing() || !p.alive || this.asking) continue;
      if (ev.kind === 'schiffbruch' && !ev.rescue) {
        if (Math.hypot(ev.x - p.x, ev.z - p.z) > RESCUE.reach + p.cls.L * 0.5 || Math.abs(p.speed) > RESCUE.slow) continue;
        if (t - (this.askedAt.get(ev.id) ?? -1e9) < RESCUE.askAgain) continue;
        this.ask(ev);
      } else if (ev.kind === 'schmuggler' && !ev.busted) {
        const s = ev.ships.find((x) => x.role === 'schmuggler' && !x.down);
        if (!s || Math.hypot(s.x - p.x, s.z - p.z) > SMUGGLER.reach + p.cls.L * 0.5 || Math.abs(p.speed) > SMUGGLER.slow) continue;
        // wer die Schmuggler schon beschossen hat, wird nicht mehr bedient
        if (ev.ships.some((x) => x.byPlayer)) continue;
        if (t - (this.askedAt.get(ev.id) ?? -1e9) < SMUGGLER.askAgain) continue;
        this.ask(ev);
      }
    }
  }

  private ask(ev: WorldEvent) {
    this.asking = ev.id;
    this.askedAt.set(ev.id, this.clock);
    this.onNews({ type: 'encounter', event: ev });
  }

  /** Das Fenster der Begegnung ist zu (mit oder ohne Antwort): nach `askAgain` Sekunden darf wieder gefragt werden */
  answered(evId: string) {
    if (this.asking === evId) this.asking = null;
    this.askedAt.set(evId, this.clock);
  }

  /** Schiffbrüchige: Antwort des Spielers weitergeben (Regeln im Director) */
  rescue(evId: string, choice: RescueChoice): WorldEvent | null {
    const ev = this.director.rescue(evId, choice);
    this.answered(evId);
    for (const n of this.director.drain()) this.news(n);
    return ev;
  }

  /** Schmuggler hochnehmen: die Schiffe des Treffens werden feindlich (und wehren sich), das Ereignis läuft nicht ab */
  bust(evId: string): WorldEvent | null {
    const ev = this.director.bust(evId);
    this.answered(evId);
    if (!ev) return null;
    for (const [rid, o] of this.ships) if (this.owners.get(rid) === evId) o.provoked = true;
    return ev;
  }

  /** Laufende Schatzsuche auf einer Insel (oder null) */
  huntOn(islandId: string): WorldEvent | null {
    for (const ev of this.director.state.events) if (ev.kind === 'schatzjagd' && ev.phase !== 'beendet' && ev.islandId === islandId) return ev;
    return null;
  }

  /** Schatzsuchen in der Nähe (für die Pfähle des Suchbereichs; schreibt in `out`) */
  huntsNear(x: number, z: number, r: number, out: WorldEvent[]): WorldEvent[] {
    out.length = 0;
    for (const ev of this.director.state.events) if (ev.kind === 'schatzjagd' && ev.phase !== 'beendet' && ev.site && Math.hypot(ev.site.x - x, ev.site.z - z) < r) out.push(ev);
    return out;
  }

  /** Hinterhalt und Bergen der Truhe weitergeben (Ausgang meldet der Director über `eventEnd`) */
  huntAmbush(evId: string): WorldEvent | null { return this.director.ambush(evId); }
  huntClaim(evId: string): WorldEvent | null {
    const ev = this.director.claimTreasure(evId);
    for (const n of this.director.drain()) this.news(n);
    return ev;
  }

  /** Schatzkarte gefunden: Schatzsuche auf ihrer Insel (Meldung `spawn` wie bei jedem neuen Ereignis) */
  treasureMap(islandId: string): WorldEvent | null {
    const ev = this.director.startTreasureHunt(islandId);
    for (const n of this.director.drain()) this.news(n);
    return ev;
  }

  // ---------- Meldungen ----------

  private news(n: DirectorNotice) {
    const p = this.host.ship;
    switch (n.type) {
      case 'eventStart': this.onNews({ type: 'spawn', event: n.event, dist: Math.hypot(n.event.x - p.x, n.event.z - p.z) }); break;
      case 'eventEnd': {
        const ev = n.event;
        // 6.0: der gerettete Havarist richtet sich auf und bleibt unter Notsegeln liegen
        if (ev.kind === 'sturmbergung' && ev.outcome === 'gerettet') { const e = ev.ships[0] && this.ships.get(ev.ships[0].id); if (e) { e.ship.laden = CONVOY.laden * 0.7; e.ship.listing = 0; e.ship.hull = Math.max(e.ship.hull, e.ship.maxHull * 0.7); } }
        if (ev.kind === 'sturmbergung' && ev.outcome === 'verloren') { const e = ev.ships[0] && this.ships.get(ev.ships[0].id); if (e && e.ship.alive && e.ship.sinking <= 0) this.host.naval.founder(e); }
        const first = !!ev.bossId && (this.director.state.bossKills[ev.bossId] ?? 0) === 1 && ev.outcome === 'gesiegt' && ev.byPlayer;
        this.onNews({ type: 'eventEnd', event: ev, firstKill: first, dist: Math.hypot(ev.x - p.x, ev.z - p.z) });
        break;
      }
      case 'convoyArrived': this.onNews({ type: 'convoyArrived', convoy: n.convoy }); break;
      case 'convoyThreat': this.onNews({ type: 'convoyThreat', convoy: n.convoy, dist: Math.hypot(n.convoy.x - p.x, n.convoy.z - p.z) }); break;
      case 'convoyDefended': this.onNews({ type: 'convoyDefended', convoy: n.convoy, reward: n.reward }); break;
      case 'convoyPlundered': this.onNews({ type: 'convoyPlundered', convoy: n.convoy, byPlayer: n.byPlayer, boarded: n.boarded, units: n.units, last: n.last }); break;
      case 'salvaged': this.onNews({ type: 'salvaged', event: n.event }); break;
      case 'supplyRaid': this.onNews({ type: 'supplyRaid', event: n.event, dist: Math.hypot(n.event.x - p.x, n.event.z - p.z) }); break;
    }
  }

  // ---------- Abfragen für Karte, Kompass, Hafen ----------

  /** Laufende Ereignisse für Kompass und Karten */
  marks(): { id: string; kind: WorldEvent['kind']; x: number; z: number; name: string; bossId?: WorldBossId; islandName?: string; power?: FactionId | null; escort?: boolean }[] {
    const out = [];
    for (const ev of this.director.state.events) {
      if (ev.phase === 'beendet') continue;
      const b = ev.kind === 'weltboss' || ev.kind === 'schatzgaleone' || ev.kind === 'nachschub' || ev.kind === 'schmuggler' || ev.kind === 'geisterschiff' || ev.kind === 'sturmbergung' || ev.kind === 'piratenjaeger' ? ev.ships.find((s) => s.slot === 0 && !s.down) ?? ev.ships.find((s) => !s.down) : null;
      let x = b ? b.x : ev.x, z = b ? b.z : ev.z, name = ev.name;
      if (ev.kind === 'blockade') name = `Blockade vor ${ev.islandName}`;
      else if (ev.kind === 'schatzjagd') name = `Schatzsuche auf ${ev.islandName}`;
      else if (ev.kind === 'schmuggler') name = ev.islandName ? `Schmuggler-Rendezvous vor ${ev.islandName}` : 'Schmuggler-Rendezvous';
      else if (ev.kind === 'nachschub') name = `Kriegs-Nachschub${ev.power ? ` (${FACTIONS[ev.power].name})` : ''} → ${ev.destName}`;
      else if (ev.kind === 'piratenjaeger') name = `Piratenjäger${ev.power ? ` (${FACTIONS[ev.power].name})` : ''} → ${ev.destName}`;
      else if (ev.kind === 'sturmbergung') name = `Havarist im Sturm${ev.power ? ` (${FACTIONS[ev.power].name})` : ''}`;
      else if (ev.kind === 'schiffbruch' && ev.rescue?.choice === 'eskorte') {
        // Schiffbrüchige an Bord: das Zeichen steht am Zielhafen
        const port = ev.rescue.portId ? this.islandById.get(ev.rescue.portId) : undefined;
        if (port) { x = port.x; z = port.z; }
        name = `Schiffbrüchige an Bord → ${ev.rescue.portName}`;
      }
      out.push({ id: ev.id, kind: ev.kind, x, z, name, bossId: ev.bossId, islandName: ev.islandName, power: ev.power, escort: ev.rescue?.choice === 'eskorte' });
    }
    return out;
  }

  /** Laufende Konvois für Kompass und Karten (Frachter) */
  convoyMarks(): { id: string; x: number; z: number; name: string; threatened: boolean }[] {
    const out = [];
    for (const c of this.director.state.convoys) {
      if (c.endedAt >= 0) continue;
      out.push({ id: c.id, x: c.x, z: c.z, name: `Konvoi ${c.fromName} → ${c.toName}`, threatened: c.status === 'bedroht' });
    }
    return out;
  }

  /** Ware eines Konvois, der gerade den Spieler-Hafen beliefert (für den Kontor-Hinweis) */
  deliveriesTo(islandId: string): { good: GoodId; units: number; from: string }[] {
    return this.director.state.convoys.filter((c) => c.to === islandId && c.endedAt < 0).map((c) => ({ good: c.good, units: c.units, from: c.fromName }));
  }

  /** Belastete Gesamtzahl je Zustand (Prüfungen) */
  counts() { return { events: this.director.active().length, convoys: this.director.state.convoys.filter((c) => c.endedAt < 0).length, ships: this.ships.size, queue: this.queue.length + (this.job ? 1 : 0), cells: this.director.state.cells.length }; }

  /** Stufe 0 … 1 der Strömung, wenn das Spielerschiff mitfährt (für die Bugwelle) */
  playerBoost(): number { return currentBoost(this.host.ship.heading, this.cur) - 1; }

  /** Konstanten für die Anzeige */
  static readonly arrive = CONVOY.arrive;
}

/** Ungetüm bricht durch die Oberfläche bzw. schlägt auf: eine große Säule und ein Kranz kleiner */
function splash(x: number, z: number, big: boolean) {
  const fx = battleFx();
  fx.waterColumn(x, z, big ? 1.7 : 0.9);
  if (!big) return;
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + Math.random() * 0.6, r = 7 + Math.random() * 6; fx.waterColumn(x + Math.sin(a) * r, z + Math.cos(a) * r, 0.5 + Math.random() * 0.45); }
}
const GHOST_MIST = new Color(0.62, 0.95, 0.86);
