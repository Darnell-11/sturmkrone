// RaidDirector: führt eine Belagerung durch. Er verbindet die reine Sitzung (raidSession.ts) mit der Welt: baut die Insel, tauscht die Hauptkarte gegen
// die Instanz (alles andere wird ausgeblendet und angehalten), stellt Wachflotte, Eskorten und Küstenbatterien, lässt an Land Gegnerwellen,
// dichte Verbände (Horde), Hauptmänner mit Aura und den Endboss erscheinen und räumt am Ende alles vollständig weg. Die Welt (SeaWorld) reicht ihm
// über `RaidHostWorld` nur, was er braucht.
import { Color, Vector3, type Scene } from 'three';
import type { Enemy } from '../entities/enemy';
import type { NavalSystem } from '../naval/naval';
import type { CombatSystem } from '../combat/combat';
import type { IslandDef } from '../data/regions';
import type { Faction } from '../core/save/types';
import { FACTIONS, type FactionId } from '../data/factions';
import type { BossMech, EnemyDef } from '../data/combat';
import { factionShipLook } from '../data/ships';
import type { AmmoId } from '../data/ships';
import type { Ship } from '../entities/ship/ship';
import type { TroopFoe } from '../entities/troops/squad';
import type { DebrisSystem } from '../world/debris';
import type { ParticleSystem } from '../world/particles';
import type { SmokeSystem } from '../world/smoke';
import type { Blocker, IslandGround, Pier } from '../world/islandGround';
import { audio } from '../audio/audio';
import { Horde, hordePalette, HORDE_DMG, type HordeOrigin } from './horde';
import { captainDef, RAID_BOSSES } from './raidBosses';
import { buildRaidLayout } from './raidLayout';
import { rollRaidLoot, type LootOwned, type PersonalLoot } from './raidLoot';
import { raidReward, type RaidReward } from './raidRules';
import { RaidInstanceSession } from './raidSession';
import { RaidWorld } from './raidWorld';
import type {
  CaptainPost, DistrictId, EnemyKindId, RaidEvent, RaidLayout, RaidOutcome, RaidPartyContext, RaidRoute, RaidSlotState, RaidSquadDef, RaidWaveDef, StructureState,
} from './raidTypes';
import { SIEGE_DAMAGE_MULT, STRUCTURE_AMMO_MULT } from './raidTypes';
import { plotOf, raidEntityKey, raidScope } from './raidShare';
import { clamp01 } from '../core/mathUtil';
import { Assault, type AssaultHost } from './assault';
import { landModeOf, partyLeaves, type LandMode } from './landingRules';
import type { LandView } from './landingParty';
import { nearestPoint, type GoalPoint, type RaidGoal } from './raidGoal';
import { siteFromLayout } from './raidSites';

/** Was die Welt dem Raid zur Verfügung stellt (SeaWorld baut diese Schnittstelle aus ihren privaten Teilen) */
export interface RaidHostWorld {
  scene: Scene;
  ground: IslandGround;
  naval: NavalSystem;
  combat: CombatSystem;
  smoke: SmokeSystem;
  sparks: ParticleSystem;
  debris: DebrisSystem;
  playerShip: Ship;
  /** Lage des eigenen Schiffs */
  shipPos(): { x: number; z: number; heading: number };
  /** Spielfigur zu Fuß auf der Raid-Insel (nicht an Deck): Position, sonst null */
  footOnIsland(): { x: number; y: number; z: number } | null;
  message(text: string): void;
  banner(title: string, sub: string): void;
  cutin(text: string): void;
  /** Schiff versetzen (setzt Zustände zurück und räumt Seegefecht und Landgang auf) */
  teleportShip(x: number, z: number, heading: number): void;
  /** Hauptkarte pausieren (Inseln, Figuren, Bewuchs, Fauna, Leben ausblenden und anhalten) und die Raid-Insel einsetzen */
  suspendMain(world: RaidWorld, def: IslandDef): void;
  /** Raid-Insel entfernen und die Hauptkarte wieder einsetzen */
  resumeMain(): void;
  /** Stege des Burghafens bei der Freigabe anmelden (Anlege-System) bzw. abmelden */
  setRaidPiers(piers: Pier[]): void;
  /** Wetter für die Belagerung festlegen (klare Sicht: Nebel würde Wachflotte und Batterien verbergen); das Spiel stellt es danach wieder her */
  setWeather(id: 'klar' | 'bewoelkt'): void;
  /** 6.0: Zugriff der Sturm-Ausrüstung auf Crew, Flotte und Effekte (Landungstruppe, Bombardement, Mörser); fehlt sie, läuft der Raid ohne */
  assault?(): AssaultHost;
  /** Dem Spiel die Oberfläche melden (Ziele, Hinweise) */
  view(v: RaidView | null): void;
  /** Der Raid ist zu Ende: Welt ist wiederhergestellt, Lohn und Folgen setzt das Spiel */
  ended(info: RaidEnd): void;
}

export interface RaidEnd {
  outcome: RaidOutcome; route: RaidRoute | null; reward: RaidReward | null; factionId: IslandDef['factionId']; defId: string; seconds: number;
  /** Persönliche Beute je Teilnehmer (nur beim Sieg) */
  loot: PersonalLoot[];
  bossId: string;
  level: number;
  /** Teilnehmer am Raid (für Mehrspieler: wer Beute bekommt) */
  participants: string[];
  /** 6.0: eingerissene Haupt-Seebatterien, schwer verwundete Crew und die Bilanz der Truppe an Land (Beutebild) */
  batteries: number;
  downed: string[];
  tally: RaidTally;
}

/** Bilanz eines Raids für das Bild „Festung erobert!“ */
export interface RaidTally { ships: number; batteries: number; kills: number; crewDmg: number; crewHeals: number; salvos: number; mortarDodged: number }

/** Anzeige-Daten der Oberfläche (reine Daten) */
export interface RaidView {
  title: string;
  phase: RaidInstanceSession['phase'];
  /** 6.0: eigene Phasenzeile (kleine Überfälle) */
  phaseLabel?: string;
  route: RaidRoute | null;
  hint: string;
  objectives: { label: string; progress: number; required: number; done: boolean }[];
  structures: { label: string; frac: number; state: StructureState; required: boolean }[];
  districts: { label: string; state: 'offen' | 'aktiv' | 'erobert'; fallen: number; total: number }[];
  participants: number;
  /** Markierungen für Karte und Kompass: Landungsplätze, Bauwerke */
  marks: { x: number; z: number; kind: 'slot' | 'gate' | 'battery' | 'castle'; name: string }[];
  /** Endboss: Name und Phase (null, solange er nicht erschienen ist), dazu die Bedrohungsliste für die Anzeige */
  boss: { name: string; phase: number; threat: string[] } | null;
  /** Hauptmänner im Kampf: Name, Aura und Lebensanteil */
  captains: { name: string; aura: string; frac: number }[];
  /** 6.0: die Truppe an Land (leer, solange sie an Bord ist) */
  party: LandView[];
  /** Küsten-Bombardement der Flotte ([F1] an Land): Rest der Abklingzeit in Sekunden; null = nicht an Land */
  bombard: { cd: number; busy: boolean } | null;
  /** 6.0: Ziel für Auftragszeile, Kompass und Karte (der verfolgte Auftrag ruht solange) */
  goal?: RaidGoal | null;
}

/** Abstand (m), ab dem ein Spieler zu weit vom Raid wegsegelt: Rückzug */
const LEAVE_RADIUS = 1400;

type Origin = DistrictId | 'gate' | 'castle' | 'keep';

/** 4.92: `key` = Platz in der Festung (gleich für alle Teilnehmer einer gemeinsamen Belagerung: Welle, Dach, Hauptmann, Endboss) */
interface SpawnItem { kind: EnemyKindId; level: number; district: Origin; x: number; z: number; perchY?: number; name?: string; def?: EnemyDef; key?: string }



export class RaidDirector {
  readonly session: RaidInstanceSession;
  readonly layout: RaidLayout;
  world: RaidWorld | null = null;
  /** 4.9.6d: Schiffs-Hindernisse der Hauptkarte während des Raids (danach zurück) */
  private mainShipBlockers: Blocker[] | null = null;
  /** Die Verbände der Verteidiger (dichte Formationen, instanziert gezeichnet) */
  horde: Horde | null = null;
  private tracked: { e: Enemy; district: Origin; counted: boolean; key?: string }[] = [];
  private queue: { wave: RaidWaveDef; level: number; district: DistrictId | 'gate' | 'castle'; idx: number }[] = [];
  /** Einzelne Gegner warten auf ihr Erscheinen: höchstens einer je 0,14 s (jede Figur kostet beim Erzeugen; so gibt es keine Ruckler bei großen Wellen) */
  private spawnQ: SpawnItem[] = [];
  private spawnT = 0;
  private battery = new Map<string, number>();
  private countedGuards = new Set<string>();
  private spawnedGate = false;
  private spawnedCastle = false;
  private spawnedDistricts = false;
  private boss: Enemy | null = null;
  private origin: { x: number; z: number; heading: number };
  private endT = -1;
  private began = false;
  private disposed = false;
  private time = 0;
  private hintT = 0;
  private viewT = 0;
  private reward: RaidReward | null = null;
  private loot: PersonalLoot[] = [];
  private foeBuf: TroopFoe[] = [];
  /** Die Spielfigur als Ziel der Verbände (Werte werden jedes Mal frisch gelesen) */
  private readonly playerFoe: TroopFoe;
  /** 6.0: Landungstruppe, Bombardement und Mörser */
  assault: Assault | null = null;
  /** Sekunden, seit denen die Spielfigur nicht mehr an Land ist (K.O.-Rettung, zurück an Bord): die Truppe geht mit */
  private awayT = 0;
  /** Truppe ist zurück an Bord, während der Kapitän fort war: sie kommt wieder, sobald er an Land steht */
  private recalled = false;

  constructor(private host: RaidHostWorld, readonly def: IslandDef, ctx: RaidPartyContext, private opts: { level: number; align: Faction; playerId: string; firstClear: boolean; conquestsBefore?: number; owned?: () => LootOwned }) {
    const seaAngle = Math.atan2(-def.z, -def.x);
    this.layout = buildRaidLayout(def.factionId ?? 'marine', plotOf(ctx.seed), seaAngle);
    this.session = new RaidInstanceSession(ctx, this.layout);
    this.origin = host.shipPos();
    this.session.on((e) => this.onEvent(e));
    const cb = host.combat;
    this.playerFoe = { get x() { return cb.player?.x ?? 0; }, get z() { return cb.player?.z ?? 0; }, radius: 0.55, get alive() { return !!cb.player?.active; } };
  }

  get playerId() { return this.opts.playerId; }
  /**
   * 4.92: Bereich der geteilten Gegner – in einer gemeinsamen Belagerung die Instanz der Gruppe (Spieler außerhalb sehen ihre Gegner nicht),
   * sonst '' (die Belagerung läuft dann nur hier)
   */
  get netScope(): string { const c = this.session.state.ctx; return c.shared ? raidScope(c.raidInstanceId) : ''; }
  /** 4.92: Bauwerk beschädigt oder eingestürzt (Lebensanteil) – an die Mitspieler der Instanz */
  onStructure: ((id: string, frac: number) => void) | null = null;
  /** Ort des Flaggschiffs vor dem Raid (dorthin kehrt es zurück; beim Speichern gilt er als Lage des Schiffs) */
  get originPos() { return this.origin; }
  get center() { return { x: this.def.x, z: this.def.z }; }
  get over() { return this.session.over; }
  get fid() { return this.def.factionId ?? 'marine'; }

  // ---------- Beginn ----------

  /** Instanz anlegen: Insel bauen, Hauptkarte pausieren, Flotte aufstellen, Wachflotte erscheinen lassen */
  begin() {
    if (this.began) return;
    this.began = true;
    const h = this.host, L = this.layout, fid = this.fid;
    this.origin = h.shipPos();
    h.teleportShip(this.def.x + L.staging.x, this.def.z + L.staging.z, L.staging.heading);
    this.world = new RaidWorld({
      scene: h.scene, layout: L, center: this.center, factionId: fid, smoke: h.smoke, sparks: h.sparks, debris: h.debris,
      host: { damage: (id, dmg, ammo) => this.damage(id, dmg, ammo) },
    });
    h.suspendMain(this.world, this.def);
    // 4.9.6d: Schiffs-Hindernisse der Hauptkarte (Wrack vor Ankerglück) nach dem Raid zurück
    this.mainShipBlockers = h.ground.shipBlockers;
    h.ground.shipBlockers = this.world.shipBlockers;
    h.combat.leaveIsland();
    // Verbände der Verteidiger: dieselbe Liste liest das Kampfsystem (Treffer, Fähigkeiten) und die eigenen Trupps (Gegner)
    this.horde = new Horde(h.scene, hordePalette(fid), {
      ground: h.ground,
      nav: () => h.combat.nav,
      targets: () => this.targets(),
      hit: (t, dmg, dx, dz, heavy) => this.hordeHit(t, dmg, dx, dz, heavy),
      shot: (x, y, z, tx, tz) => {
        const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
        h.sparks.emit(7, x + (dx / d) * 0.9, y, z + (dz / d) * 0.9, { speed: 3, up: 0.6, life: 0.35, color: _shotColor.set(1.0, 0.82, 0.5).multiplyScalar(3), gravity: -0.5, spread: 0.5 });
        audio.play('swing', 0.3, { x, y, z });
      },
      text: () => {},
    }, this.opts.level - 1, 'horde-' + this.session.state.ctx.raidInstanceId);
    h.combat.mass = this.horde.squads;
    h.combat.onSummon = (e, mech) => this.summon(e, mech);
    h.combat.onBossPhase = (e, phase) => this.bossPhase(e, phase);
    const n = h.naval;
    n.clear();
    n.raidMode = true;
    n.raidEscorts = Math.min(3, this.session.participant(this.opts.playerId)?.escorts ?? 0) + (this.session.participant(this.opts.playerId)?.mercenaries ?? 0);
    n.raidTargets = this.world;
    h.setWeather('bewoelkt');
    const look = factionShipLook(fid);
    for (const g of L.guard) n.spawnGuard({ ...g, x: this.def.x + g.x, z: this.def.z + g.z }, { ...look }, this.opts.level, fid, this.session.partyScale);
    this.session.start(this.time);
    // 6.0: Mörser im Burghof werfen Zielkreise ins Wasser, bis die Landungszonen offen sind; Begleitschiffe kennen die Batterien als Ziele
    const as = h.assault?.();
    if (as) {
      this.assault = new Assault(as);
      const scale = 1 + Math.max(0, this.opts.level - 10) * 0.04;
      this.assault.setMortars(siteFromLayout(this.def.id, L).mortars.map((m) => {
        const x = this.def.x + m.x, z = this.def.z + m.z, g = this.world!.solo.height(x, z);
        return { id: m.id, x, z, y: (Number.isFinite(g) ? g : 6) + m.h, min: m.min, range: m.range, dmg: m.dmg * scale, reload: m.reload, radius: m.radius };
      }));
    }
    h.banner(`Belagerung von ${this.def.name}`, `${FACTIONS[fid].name} · Stufe ${this.opts.level}`);
    h.message(`Phase 1 · Seeblockade: Versenke ${this.session.objective('fleet').required} der ${L.guard.length} Wachschiffe und reiße die ${this.session.state.batteryTotal ?? 0} Haupt-Seebatterien ein. Glühende Kreise im Wasser sind Mörserziele – fahr heraus!`);
    this.pushView(true);
  }

  /** Ziele der Verbände: die Spielfigur und alles in der Crew (Offiziere und Trupps) */
  private targets(): readonly TroopFoe[] {
    const b = this.foeBuf;
    b.length = 0;
    if (this.playerFoe.alive) b.push(this.playerFoe);
    for (const a of this.host.combat.allies) if (a.alive) b.push(a);
    return b;
  }

  /** Treffer eines Verbands: auf die Spielfigur (abgeschwächt, mit Block und Ausweichen) oder auf die Crew */
  private hordeHit(t: TroopFoe, dmg: number, dx: number, dz: number, heavy: boolean) {
    if (t === this.playerFoe) this.host.combat.strikePlayer(dmg * HORDE_DMG.player, dx, dz, heavy);
    else (t as unknown as { receive(d: number, x: number, z: number): void }).receive(dmg * HORDE_DMG.crew, dx, dz);
  }

  /** 6.0 Master-Admin: wie weit ist die Belagerung? 1 Seeblockade, 2 Landung offen, 3 vor dem Burgtor oder am Endboss */
  get progressStage(): 1 | 2 | 3 { return this.spawnedGate || this.spawnedCastle ? 3 : this.session.state.landingOpen ? 2 : 1; }

  /**
   * 6.0 Master-Admin: bis zur Landung (2) oder bis vor das Burgtor (3) vorspulen – über dieselben Wege wie im Gefecht (Zählung, Trümmer, Meldungen).
   * Liefert den Platz des Schiffs an der Landungsbucht und (3) der Spielfigur vor dem Tor, in Weltkoordinaten.
   */
  skipTo(phase: 2 | 3): { ship: { x: number; z: number; heading: number }; foot: { x: number; z: number; yaw: number } | null } {
    const s = this.session, L = this.layout, c = this.center;
    while (!s.blockadeBroken) s.guardDown(null);
    for (const d of L.structures) if (d.kind === 'battery' || (phase === 3 && d.required)) this.applyRemoteStructure(d.structureId, 0);
    const b = L.slots.find((q) => q.zone === 'beach')!;
    const ship = { x: c.x + b.x, z: c.z + b.z, heading: Math.atan2(-Math.sin(b.approach), Math.cos(b.approach)) };
    if (phase === 2) return { ship, foot: null };
    this.spawnedGate = true;
    const g = L.castle.gateN, dx = g.x - L.castle.x, dz = g.z - L.castle.z, k = 1 + 16 / (Math.hypot(dx, dz) || 1);
    return { ship, foot: { x: c.x + L.castle.x + dx * k, z: c.z + L.castle.z + dz * k, yaw: Math.atan2(-dx, -dz) } };
  }

  // ---------- Schaden an Bauwerken ----------

  private damage(id: string, dmg: number, ammo: AmmoId) {
    const r = this.session.damageStructure(id, dmg, ammo, this.opts.playerId);
    if (r && this.netScope) this.onStructure?.(id, this.structureFrac(id));
    if (r?.changed) {
      const label = this.layout.structures.find((s) => s.structureId === id)?.label ?? id;
      if (r.state === 'DAMAGED') this.host.message(`${label} ist schwer getroffen!`);
      else if (r.state === 'BREACHED') this.host.message(`${label} ist eingestürzt!`);
    }
    return r;
  }

  private onEvent(e: RaidEvent) {
    const h = this.host;
    switch (e.type) {
      case 'structure':
        this.world?.setState(e.structureId, e.state);
        if (e.state === 'BREACHED') {
          const left = this.session.batteriesLeft;
          if (this.session.state.batteryIds?.includes(e.structureId) && left > 0) h.message(`Noch ${left} ${left === 1 ? 'Seebatterie' : 'Seebatterien'} bis zur Landung.`);
        }
        this.pushView(true);
        break;
      case 'slots':
        if (e.zone === 'harbor') {
          // Burghafen frei: Stege anmelden, damit man anlegen kann
          if (this.world) h.setRaidPiers(this.world.piers.map((p, i) => ({ ...p, id: `raid-pier-${i + 1}` })));
          h.banner('Der Burghafen ist offen!', 'Lege an einem der Burgstege an – direkt vor dem Burgtor');
        } else h.message('Blockade gebrochen, die Batterien liegen in Trümmern: Die Landungsbuchten am Strand sind frei!');
        this.pushView(true);
        break;
      case 'phase':
        if (e.phase === 'assault') {
          h.banner('Phase 2 · Landungszonen frei', 'Route A: Seetor einreißen · Route B: am Strand landen');
          if (this.assault) this.assault.mortarsOn = false;
          if (h.naval.routGuards(this.def.x, this.def.z) > 0) h.message('Der Rest der Wachflotte streicht das Gefecht und läuft ab – deine Schiffe ankern sicher vor der Küste.');
        }
        break;
      case 'route': h.message(e.route === 'A' ? 'Route A: der Weg zum Burgtor ist kurz, aber die Burg ist stark besetzt.' : 'Route B: durch vier Stadtviertel hinauf zur Burg – ein langer Marsch.'); break;
      case 'district':
        if (e.what === 'entered') this.enterDistrict(e.districtId);
        else h.banner(`${this.layout.districts.find((d) => d.districtId === e.districtId)?.label ?? 'Viertel'} erobert`, `${Object.values(this.session.state.districts).filter((d) => d.cleared).length} von 4 Vierteln`);
        this.pushView(true);
        break;
      case 'boss':
        if (e.what === 'phase') { const B = RAID_BOSSES[this.fid]; h.banner(B.name, e.phase >= 3 ? B.phase3 : B.phase2); }
        this.pushView(true);
        break;
      case 'end': this.onEnd(e.outcome); break;
      default: break;
    }
  }

  // ---------- Landung ----------

  /** Wo darf man landen? Strand: Landungsbuchten (nach dem Fall der Wachflotte); Burghafen: nur an den Stegen nach dem Durchbruch (Anlegen) */
  landing(x: number, z: number): { ok: boolean; reason: string; slot: RaidSlotState | null } {
    const s = this.session;
    if (s.over) return { ok: false, reason: 'Der Raid ist beendet.', slot: null };
    if (!s.state.landingOpen) {
      const left = s.batteriesLeft, ships = Math.max(0, s.objective('fleet').required - s.state.fleetDown);
      const need = [ships > 0 ? `${ships} ${ships === 1 ? 'Wachschiff' : 'Wachschiffe'}` : '', left > 0 ? `${left} ${left === 1 ? 'Seebatterie' : 'Seebatterien'}` : ''].filter(Boolean).join(' und ');
      return { ok: false, reason: `Die Seeblockade steht noch: Schalte zuerst ${need || 'die Verteidiger'} aus.`, slot: null };
    }
    // Landungsplätze liegen in Inselkoordinaten, Orte der Welt in Weltkoordinaten
    const slot = s.slotNear(x - this.def.x, z - this.def.z, 150, 'beach');
    if (!slot) return { ok: false, reason: 'Hier ist keine Landungsbucht frei: segle zu einer markierten Bucht am Strand – oder reiße das Seetor ein und lege im Burghafen an.', slot: null };
    return { ok: true, reason: slot.label, slot };
  }

  /** Spielfigur ist an Land gegangen (Gangway oder Strickleiter): Anlege-Platz festhalten, Kampfgebiet vorbereiten */
  onAshore(shipX: number, shipZ: number) {
    const s = this.session;
    const slot = s.slotNear(shipX - this.def.x, shipZ - this.def.z, 170, undefined, false);
    if (slot) s.claimSlot(slot.slotId, this.opts.playerId);
    this.reviveOrphans();
    if (this.world) this.host.combat.beginEvent(this.world.walk);
    this.musterParty();
    // Route B: die Verbände der vier Viertel stehen schon auf ihren Posten (instanziert, kaum Kosten) – sie rücken erst vor, wenn jemand näher kommt
    if (s.route === 'B' && !this.spawnedDistricts) {
      this.spawnedDistricts = true;
      for (const d of this.layout.districts) this.spawnSquads(d.squads, d.districtId);
    }
    this.pushView(true);
  }

  /** Offiziere und Enter-Matrosen springen aus dem Beiboot und folgen dem Kapitän (Schalter „An Land begleiten“ am Kajüten-Tisch) */
  private musterParty() {
    const a = this.assault, at = this.host.footOnIsland();
    if (!a || !at || a.party.active) return;
    const r = a.h.roster(), mode: LandMode = r ? landModeOf(r) : 'begleiten';
    const list = a.party.muster(mode, at), again = this.recalled;
    this.awayT = 0; this.recalled = false;
    if (list.length && again) this.host.message('Deine Landungstruppe ist wieder bei dir.');
    else if (list.length) {
      const off = list.filter((u) => u.kind === 'offizier').length, sail = list.length - off;
      this.host.message(`${off ? `${off} ${off === 1 ? 'Offizier' : 'Offiziere'}` : ''}${off && sail ? ' und ' : ''}${sail ? `${sail} Enter-Matrosen` : ''} stürmen mit dir. [F1] ruft das Bombardement der Flotte.`);
    }
  }

  /** [F1] an Land: Küsten-Bombardement. '' = unterwegs, sonst der Grund, warum es nicht geht; null = hier nicht zuständig */
  callBombardment(): string | null {
    if (!this.assault || this.over || !this.host.footOnIsland()) return null;
    return this.assault.call();
  }

  /** Kontaktschatten der Truppe (je gezeichnetem Bild) */
  render() { this.assault?.render(); }

  /** Truppe, Mörser und Bombardement. Steht der Kapitän an Deck (oder ist er am Boden), kehren seine Leute nach 2 s an Bord zurück; ist er nur draußen auf
   *  dem Wasser (Wasserlauf, Rückstoß), warten sie am Ufer. Zurück an Land sind sie in jedem Fall wieder bei ihm */
  private updateAssault(dt: number) {
    const a = this.assault;
    if (!a) return;
    if (this.host.footOnIsland()) { this.awayT = 0; if (this.recalled && !this.over) this.musterParty(); }
    else if (partyLeaves((this.awayT += dt), !!a.h.leader()) && a.party.active) { a.party.recall(); this.recalled = true; }
    a.update(dt);
  }

  // ---------- Schleife ----------

  update(dt: number) {
    if (this.disposed || !this.began) return;
    this.time += dt;
    this.updateAssault(dt);
    if (this.endT >= 0) { this.endT -= dt; if (this.endT <= 0) this.finish(); return; }
    const s = this.session;
    if (s.over) return;
    this.world?.update(dt);
    this.trackGuards();
    this.fireBatteries(dt);
    this.landUpdate(dt);
    this.updateHorde(dt);
    // Flaggschiff weit vom Raid weg: Rückzug
    const sp = this.host.shipPos();
    if (Math.hypot(sp.x - this.def.x, sp.z - this.def.z) > LEAVE_RADIUS && !this.host.footOnIsland()) { this.retreat('Du hast den Kampfplatz verlassen.'); return; }
    this.hintT -= dt;
    this.viewT -= dt;
    if (this.viewT <= 0) { this.viewT = 0.5; this.pushView(false); }
  }

  /** Verbände vorrücken lassen und ihre Verluste als Zählung der Viertel gutschreiben */
  private updateHorde(dt: number) {
    const hd = this.horde;
    if (!hd || !hd.members.length) return;
    const fp = this.host.footOnIsland();
    const sp = this.host.shipPos();
    hd.update(dt, this.time, { x: fp?.x ?? sp.x, z: fp?.z ?? sp.z, yaw: 0 }, fp?.x ?? sp.x, fp?.z ?? sp.z);
    for (const c of hd.collectCredit()) {
      const o = c.origin as HordeOrigin;
      if (o === 'gate' || o === 'castle') { const p = this.session.participant(this.opts.playerId); if (p) p.kills += c.n; continue; }
      for (let i = 0; i < c.n; i++) this.session.districtFoe(o as DistrictId, this.opts.playerId);
    }
  }

  /** Wachschiffe, die gesunken oder erobert sind, der Sitzung melden (einmal je Schiff) */
  private trackGuards() {
    if (this.countedGuards.size >= this.layout.guard.length) return;
    const list = this.host.naval.enemies;
    // Nach den Kennungen der Wachflotte suchen (nicht nur nach dem, was noch in der Liste steht): ein gesunkenes Schiff, das die Seeschlacht
    // schon abgeräumt hat, zählt trotzdem als gefallen
    for (const g of this.layout.guard) {
      if (this.countedGuards.has(g.guardId)) continue;
      let e: (typeof list)[number] | undefined;
      for (const x of list) if (x.guardId === g.guardId) { e = x; break; }
      if (e && e.ship.alive && !e.captured) continue;
      this.countedGuards.add(g.guardId);
      // 6.0: abgezogene Wachschiffe (Blockade gebrochen) sind entkommen, nicht gefallen
      if (!e && this.session.state.landingOpen) continue;
      this.session.guardDown(this.opts.playerId);
      this.host.message(`${e?.name ?? g.name ?? 'Wachschiff'} ist gefallen (${this.session.state.fleetDown}/${this.session.state.fleetTotal}).`);
    }
  }

  /** Küstenbatterien beschießen die eigenen Schiffe in Reichweite (bis sie eingerissen sind) */
  private fireBatteries(dt: number) {
    const w = this.world;
    if (!w) return;
    const targets: Ship[] = [];
    const ps = this.host.playerShip;
    if (ps.alive && !ps.sinking) targets.push(ps);
    for (const e of this.host.naval.enemies) if (e.companion && e.ship.alive && !e.ship.sinking) targets.push(e.ship);
    if (!targets.length) return;
    const scale = 1 + Math.max(0, this.opts.level - 10) * 0.04;
    for (const st of w.structures.values()) {
      const f = st.def.fire;
      if (!f || st.state === 'BREACHED') continue;
      const t = (this.battery.get(st.def.structureId) ?? f.reload * Math.random()) - dt;
      if (t > 0) { this.battery.set(st.def.structureId, t); continue; }
      let best: Ship | null = null, bd = f.range;
      for (const s of targets) { const d = Math.hypot(s.x - st.wx, s.z - st.wz); if (d < bd) { bd = d; best = s; } }
      if (!best) { this.battery.set(st.def.structureId, 0.6); continue; }
      this.battery.set(st.def.structureId, f.reload * (st.state === 'DAMAGED' ? 1.5 : 1) * (0.9 + Math.random() * 0.2));
      this.host.naval.fireBattery(_from.set(st.wx, st.y + st.def.h, st.wz), best, f.dmg * scale);
    }
  }

  // ---------- Gegner an Land ----------

  private landUpdate(dt: number) {
    const s = this.session;
    const fp = this.host.footOnIsland();
    if (!fp || s.state.phase !== 'assault') { this.countFallen(); return; }
    this.pump(dt);
    const L = this.layout, c = this.center;
    // Viertel betreten
    for (const d of L.districts) {
      if (s.district(d.districtId)?.entered) continue;
      if (Math.hypot(fp.x - (c.x + d.x), fp.z - (c.z + d.z)) < d.radius * 0.85) s.enterDistrict(d.districtId);
    }
    // Burgtor (Route A): Torwache aus zwei Verbänden und einem Hauptmann, sobald man den Burgsteg verlässt
    if (!this.spawnedGate && Math.hypot(fp.x - (c.x + L.castle.gateN.x), fp.z - (c.z + L.castle.gateN.z)) < 58) {
      this.spawnedGate = true;
      this.spawnSquads(L.gateSquads, 'gate');
      this.queueCaptain('tor');
    }
    // Burg: Besatzung, Hauptmänner und Endboss
    if (!this.spawnedCastle && Math.hypot(fp.x - (c.x + L.castle.x), fp.z - (c.z + L.castle.z)) < L.castle.ringR + 4) {
      this.spawnedCastle = true;
      this.spawnSquads(L.castle.squads, 'castle');
      this.spawnBoss();
      L.castle.waves.forEach((w, wi) => this.enqueue(w, 'castle', 1, wi));
      this.queueCaptain('burg1');
      if (s.route !== 'B') this.queueCaptain('burg2');
    }
    this.stream();
    this.countFallen();
  }

  private enqueue(wave: RaidWaveDef, district: DistrictId | 'gate' | 'castle', levelOffset: number, idx = 0) {
    this.queue.push({ wave, district, level: this.opts.level + levelOffset, idx });
  }

  /** 4.92: Lebensanteil eines Bauwerks (1 = heil, 0 = eingestürzt) */
  structureFrac(id: string): number {
    const st = this.session.state.structures[id];
    return st && st.maxHp > 0 ? Math.max(0, Math.min(1, st.hp / st.maxHp)) : 1;
  }

  /**
   * 4.92: Bauwerk aus einer gemeinsamen Belagerung übernehmen – ein Mitspieler hat es weiter beschädigt; der Schaden wird nachgezogen (nie
   * geheilt), Einsturz und Folgen (Burghafen frei, Seetor offen) laufen wie bei eigenen Treffern
   */
  applyRemoteStructure(id: string, frac: number) {
    const st = this.session.state.structures[id];
    if (!st || !(st.maxHp > 0)) return;
    const want = Math.max(0, Math.min(1, frac)) * st.maxHp;
    if (st.hp <= want + 0.5) return;
    // Rohschaden so, dass nach den Faktoren der Sitzung genau der gemeldete Stand bleibt (ohne Gutschrift: den Schaden setzte der Mitspieler)
    this.session.damageStructure(id, (st.hp - want) / ((STRUCTURE_AMMO_MULT.kugel ?? 1) * SIEGE_DAMAGE_MULT), 'kugel', null);
  }

  /**
   * 4.92: ein eigener Gegner ist beim Shard gesperrt (in der gemeinsamen Belagerung hat ein Mitspieler ihn schon besiegt): er zählt als gefallen
   * und tritt nicht wieder an
   */
  foeTakenElsewhere(e: Enemy) {
    for (const t of this.tracked) if (t.e === e && !t.counted) { e.mirrorDie(); return; }
  }

  /** Verbände aufstellen: instanziert (kein Einzelobjekt je Soldat), Größe wächst mit den Mitspielern */
  private spawnSquads(defs: RaidSquadDef[], origin: HordeOrigin) {
    const hd = this.horde;
    if (!hd) return;
    const c = this.center, k = this.session.partyScale;
    for (const d of defs) hd.spawn(d, c.x + d.x, c.z + d.z, origin, k);
  }

  /** Hauptmann auf seinem Posten: stark gepanzert, mit Aura und Bedrohungstabelle; erscheint wie die anderen Einzelfiguren gestaffelt */
  private queueCaptain(post: CaptainPost) {
    const cap = this.layout.captains.find((x) => x.post === post);
    if (!cap) return;
    const fid = this.fid;
    const district: Origin = post === 'tor' ? 'gate' : post === 'burg1' || post === 'burg2' ? 'castle' : post;
    const def = captainDef(fid, cap.index);
    const c = this.center;
    this.spawnQ.push({ kind: 'hauptmann', level: this.opts.level + 1, district, x: c.x + cap.x, z: c.z + cap.z, name: def.label, def, key: `hm.${post}` });
  }

  /** Viertel betreten: Dachschützen sofort, Wellen der Reihe nach, der Hauptmann des Viertels tritt vor */
  private enterDistrict(id: DistrictId) {
    const d = this.layout.districts.find((x) => x.districtId === id);
    const w = this.world;
    if (!d || !w) return;
    const lvl = this.opts.level - 2 + d.order;
    this.host.banner(d.label, `Viertel ${d.order} von 4`);
    d.waves.forEach((wave, wi) => this.enqueue(wave, id, lvl - this.opts.level, wi));
    // Schützen: Musketiere stehen fest auf den Kronen der Wehrgänge (Treppe an der Rückseite)
    const c = this.center;
    d.perches.forEach((p, pi) => {
      this.spawnQ.push({ kind: 'musketier', level: lvl, district: id, x: c.x + p.x, z: c.z + p.z, perchY: w.isle.perchY.get(p.perchId) ?? 6, key: `dach.${id}.${pi}` });
    });
    if (id === 'hafen' || id === 'markt' || id === 'aufstieg') this.queueCaptain(id);
  }

  /** Die nächste Welle erscheint, wenn von den bisherigen höchstens drei stehen und nicht zu viele Gegner gleichzeitig auf der Insel sind (Leistung) */
  private stream() {
    if (!this.queue.length) return;
    const alive = this.tracked.reduce((n, t) => n + (!t.counted && t.e.alive && !t.e.perch ? 1 : 0), 0) + this.spawnQ.filter((q) => q.perchY === undefined).length;
    if (alive > 4) return;
    const next = this.queue.shift()!;
    const c = this.center;
    const kinds = next.wave.kinds.slice(0, 12);
    // Ring um die Mitte der Welle: erst kommen die Frontkämpfer, dann die Schützen (Reihenfolge der Daten)
    kinds.forEach((kind, i) => {
      const a = (i / kinds.length) * Math.PI * 2, rr = next.wave.spread * (0.4 + (i % 2) * 0.5);
      this.spawnQ.push({ kind, level: Math.max(1, next.level), district: next.district, x: c.x + next.wave.x + Math.cos(a) * rr, z: c.z + next.wave.z + Math.sin(a) * rr, key: `w.${next.district}.${next.idx}.${i}` });
    });
  }

  /** Einen Gegner aus der Warteschlange erscheinen lassen (höchstens alle 0,14 s) */
  private pump(dt: number) {
    this.spawnT -= dt;
    if (this.spawnT > 0 || !this.spawnQ.length) return;
    this.spawnT = 0.14;
    const r = this.spawnQ.shift()!;
    // 4.92: in einer gemeinsamen Belagerung trägt jeder Gegner seinen Platz als festen Schlüssel – der Shard führt die Gegner aller Teilnehmer zusammen
    const sc = this.netScope;
    const netKey = sc && r.key ? raidEntityKey(sc, r.key) : undefined;
    const list = this.host.combat.spawnWave([r.kind], r.level, this.opts.align, `raid:${r.district}`, { x: r.x, z: r.z }, 0, { power: this.def.factionId ?? undefined, name: r.name, def: r.def, netKey });
    for (const e of list) {
      if (r.perchY !== undefined) { e.x = r.x; e.z = r.z; e.homeX = e.x; e.homeZ = e.z; e.y = r.perchY; e.perch = { y: r.perchY }; }
      this.tracked.push({ e, district: r.district, counted: false, key: r.key });
    }
  }

  // ---------- Endboss ----------

  private spawnBoss() {
    const c = this.center, a = this.layout.castle.arena;
    const B = RAID_BOSSES[this.fid];
    const sc = this.netScope;
    const list = this.host.combat.spawnWave(['legende'], this.opts.level + 3, this.opts.align, 'raid:keep', { x: c.x + a.x, z: c.z + a.z }, 0, { power: this.def.factionId ?? undefined, name: B.name, def: B.def, netKey: sc ? raidEntityKey(sc, 'boss') : undefined });
    for (const e of list) { this.tracked.push({ e, district: 'keep', counted: false, key: 'boss' }); this.boss = e; }
    this.session.bossAppeared(B.id);
    this.host.cutin(B.name);
    this.host.banner(B.name, `${B.title} – ${B.intro}`);
  }

  /** Phasenwechsel des Endbosses (von der Kampfwelt gemeldet) */
  private bossPhase(e: Enemy, phase: number) {
    if (e !== this.boss) return;
    this.session.bossPhaseChanged(phase);
    // 6.0: die dritte Phase beginnt mit einer kurzen Verstärkungswelle an beiden Flanken, danach steht der Boss allein
    if (phase >= 3) this.summon(e, { kind: 'summon', what: 'squad', typ: 'schwert', heads: 6, shape: 'flank', n: 2, label: 'Letztes Aufgebot' });
  }

  /** Verstärkung des Bosses: Verbände erscheinen als Schildwall vor ihm, als Flanke neben ihm oder als Ring (gerufen mit `summon`) */
  private summon(boss: Enemy, mech: Extract<BossMech, { kind: 'summon' }>) {
    const hd = this.horde, h = this.host;
    if (!hd || boss !== this.boss || this.over) return;
    if (hd.addHeads > 70) return;
    const fp = h.footOnIsland();
    const tx = fp?.x ?? boss.x, tz = fp?.z ?? boss.z + 1;
    const toT = Math.atan2(tx - boss.x, tz - boss.z);
    const n = Math.max(1, mech.n ?? 2), typ = mech.typ ?? 'schwert', heads = mech.heads ?? 8;
    const sx = Math.sin(toT), sz = Math.cos(toT), lx = Math.cos(toT), lz = -Math.sin(toT);
    for (let i = 0; i < n; i++) {
      let x = boss.x, z = boss.z, yaw = toT;
      if (mech.shape === 'wall') {
        const off = (i - (n - 1) / 2) * 6.2;
        x = boss.x + sx * 7.5 + lx * off; z = boss.z + sz * 7.5 + lz * off;
      } else if (mech.shape === 'flank') {
        const side = i % 2 === 0 ? -1 : 1, row = Math.floor(i / 2);
        x = boss.x + lx * side * (8 + row * 5) + sx * 2; z = boss.z + lz * side * (8 + row * 5) + sz * 2;
      } else {
        const a = (i / n) * Math.PI * 2;
        x = boss.x + Math.cos(a) * 10; z = boss.z + Math.sin(a) * 10; yaw = Math.atan2(boss.x - x, boss.z - z) + Math.PI;
      }
      const g = h.ground.constrain(x, z, 1.4);
      const m = hd.spawn({ squadId: `ruf-${Math.round(this.time * 10)}-${i}`, typ, heads, x: 0, z: 0, yaw }, g.x, g.z, 'add', this.session.partyScale, 45);
      m.q.alertT = 10;
    }
    h.message(`${mech.label ?? 'Verstärkung'}: ${boss.name ?? 'Der Boss'} ruft ${n} Verbände herbei!`);
  }

  /**
   * Nach K.O. und Rettung räumt der Kampf alle Gegner ab (`leaveIsland`), die Viertel bleiben aber unerobert: wer noch stand, tritt beim nächsten
   * Landgang an seinem Platz wieder an (sonst bliebe ein Viertel für immer bei „15 von 16“ stehen). Verbände bleiben stehen (sie sind keine Figuren).
   */
  private reviveOrphans() {
    if (!this.tracked.length) return;
    const present = this.host.combat.enemies;
    let n = 0;
    for (const t of this.tracked) {
      const e = t.e;
      if (t.counted || !e.alive || present.includes(e)) { this.tracked[n++] = t; continue; }
      if (e === this.boss) this.boss = null;
      this.spawnQ.push({ kind: e.kind, level: e.level, district: t.district, x: e.homeX, z: e.homeZ, perchY: e.perch?.y, name: e.name, def: e.def.raid ? e.def : undefined, key: t.key });
    }
    this.tracked.length = n;
    // der Boss erscheint nach dem Wiederaufstellen neu (er setzt seine Phase zurück)
    if (!this.boss && this.spawnQ.some((q) => q.district === 'keep')) this.session.bossPhase = 1;
  }

  /** Gefallene Gegner den Vierteln und Zielen gutschreiben */
  private countFallen() {
    if (!this.tracked.length) return;
    for (const t of this.tracked) {
      if (t.counted || t.e.alive) continue;
      t.counted = true;
      if (t.district === 'keep') this.session.keepFallen(this.opts.playerId);
      else if (t.district !== 'gate' && t.district !== 'castle') this.session.districtFoe(t.district, this.opts.playerId);
      else { const p = this.session.participant(this.opts.playerId); if (p) p.kills++; }
    }
    // Verweise auf Gefallene lösen (der Kampf entfernt die Figuren selbst)
    let n = 0;
    for (const t of this.tracked) if (!t.counted) this.tracked[n++] = t;
    this.tracked.length = n;
  }

  // ---------- Ende ----------

  /** Lage für die Musik: Route, Phase, Ende und Endboss (Macht, Lebensanteil, Kampfphase), solange er lebt */
  musicState(): { route: RaidRoute | null; phase: string; over: boolean; boss: { faction: FactionId; hp: number; phase: number } | null } {
    const s = this.session, b = this.boss;
    return { route: s.route, phase: s.state.phase, over: s.over, boss: b && b.alive && b.maxHp > 0 ? { faction: this.fid, hp: clamp01(b.hp / b.maxHp), phase: s.bossPhase } : null };
  }

  /** Rückzug (Menü, Flaggschiff gesunken, zu weit weg): Instanz wird sauber abgebaut */
  retreat(why: string) {
    if (this.session.over || this.disposed) return;
    this.host.message(why);
    this.session.end('retreat', this.time);
  }

  private onEnd(outcome: RaidOutcome) {
    if (outcome === 'victory') {
      this.reward = raidReward(this.opts.level, this.session.route, this.opts.firstClear);
      // persönliche Beute: jeder Teilnehmer bekommt seinen eigenen Wurf (nichts wird geteilt)
      const owned = this.opts.owned?.() ?? { gear: [], sails: [], ornaments: [] };
      this.loot = rollRaidLoot(this.session.state.ctx, { level: this.opts.level, conquestsBefore: this.opts.conquestsBefore ?? 0, owned, firstClear: this.opts.firstClear });
      this.session.state.ctx.personalLoot = Object.fromEntries(this.loot.map((l) => [l.participantId, l]));
      this.host.banner(`${this.def.name} ist gefallen!`, `${FACTIONS[this.fid].name} streicht die Flagge`);
      this.endT = 5;
    } else this.endT = 1.2;
    this.pushView(true);
  }

  /** Nach kurzer Pause: Welt wiederherstellen, Raid-Meshes freigeben, zurück auf die Hauptkarte */
  private finish() {
    if (this.disposed) return;
    const B = RAID_BOSSES[this.fid];
    const info: RaidEnd = {
      outcome: this.session.state.outcome ?? 'retreat', route: this.session.route, reward: this.reward, factionId: this.def.factionId, defId: this.def.id,
      seconds: Math.round(this.time), loot: this.loot, bossId: B.id, level: this.opts.level, participants: this.session.participants.map((p) => p.playerId),
      batteries: this.session.state.batteryDown ?? 0, downed: this.assault ? [...this.assault.party.downed] : [], tally: this.tally(),
    };
    this.dispose();
    this.host.teleportShip(this.origin.x, this.origin.z, this.origin.heading);
    this.host.ended(info);
  }

  private tally(): RaidTally {
    const s = this.session, a = this.assault;
    return {
      ships: s.state.fleetDown, batteries: s.state.batteryDown ?? 0, kills: s.participant(this.opts.playerId)?.kills ?? 0,
      crewDmg: Math.round(a?.party.stats.dmg ?? 0), crewHeals: a?.party.stats.heals ?? 0, salvos: a?.stats.bombards ?? 0, mortarDodged: a?.stats.mortarMisses ?? 0,
    };
  }

  /** Alles abbauen: Gegner, Verbände, Wachschiffe, Batterien, Stege, Kollider, Welt – danach ist die Hauptkarte wie vorher */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const h = this.host;
    this.assault?.dispose();
    this.assault = null;
    h.combat.leaveIsland();
    h.combat.mass = [];
    h.combat.onSummon = null;
    h.combat.onBossPhase = null;
    this.horde?.dispose();
    this.horde = null;
    const n = h.naval;
    n.raidTargets = null;
    n.raidMode = false;
    n.raidEscorts = null;
    n.clear();
    h.setRaidPiers([]);
    h.ground.shipBlockers = this.mainShipBlockers ?? [];
    this.mainShipBlockers = null;
    h.resumeMain();
    this.world?.dispose();
    this.world = null;
    this.tracked.length = 0;
    this.queue.length = 0;
    this.spawnQ.length = 0;
    this.battery.clear();
    this.boss = null;
    h.view(null);
  }

  // ---------- Anzeige ----------

  /** Aktueller Hinweis: was ist jetzt zu tun? */
  private hint(): string {
    const s = this.session;
    if (s.over) return s.state.outcome === 'victory' ? 'Sieg! Die Burg ist erobert.' : 'Rückzug: die Flotte kehrt zurück.';
    if (!s.state.landingOpen) {
      const need = s.objective('fleet').required, left = s.batteriesLeft;
      if (!s.blockadeBroken) return `Blockade brechen: ${s.state.fleetDown}/${need} Wachschiffe versenkt${left > 0 ? `, ${left} Seebatterien feuern noch` : ''}. Weiche den glühenden Mörserkreisen aus!`;
      return `Die Blockade wankt: noch ${left} ${left === 1 ? 'Seebatterie' : 'Seebatterien'} mit Breitseiten einreißen. Haltung „Aggressiv“ (G) schickt deine Flotte mit.`;
    }
    if (!s.route) return 'Route A: Seetor und beide Mauerflügel von See einreißen, dann im Burghafen anlegen. Route B: an einer Landungsbucht am Strand an Land gehen.';
    if (s.bossPhase > 0) return `Besiege ${RAID_BOSSES[this.fid].name}${s.bossPhase > 1 ? ` – Phase ${s.bossPhase} von 3` : ''}. Weiche den roten Flächen aus!`;
    if (s.route === 'A') {
      if (!s.breached) return `Seetor und Mauerflügel zusammenschießen (${s.objective('breach').progress}/${s.objective('breach').required}).`;
      return this.host.footOnIsland() ? 'Hinauf zum Burgtor und die Burg stürmen!' : 'Der Burghafen ist offen: lege an einem Burgsteg an.';
    }
    const next = Object.values(s.state.districts).sort((a, b) => a.order - b.order).find((d) => !d.cleared);
    if (next?.entered) {
      const roofs = this.roofShooters(next.districtId);
      if (roofs) return `Nur noch ${roofs === 1 ? 'ein Schütze' : `${roofs} Schützen`} auf dem Wehrgang (${next.label}): Hinten führt eine Treppe hinauf, deine Schützen treffen sie auch von unten.`;
    }
    return next ? `Weiter durch die Viertel: ${next.label}.` : 'Alle Viertel erobert: hinauf zur Burg!';
  }

  /** Halten in diesem Viertel nur noch Dachschützen stand? Dann ihre Zahl, sonst 0 */
  private roofShooters(id: DistrictId): number {
    const d = this.session.state.districts[id];
    if (!d || d.cleared || this.spawnQ.length) return 0;
    let n = 0;
    for (const t of this.tracked) if (t.district === id && !t.counted && t.e.alive && t.e.perch) n++;
    return n > 0 && d.fallen + n >= d.total ? n : 0;
  }

  /** Nächstes Ziel mit Ort: Wachschiff, Batterie, Landungsbucht, Seetor, Viertel, Burgtor, Endboss */
  private goal(): RaidGoal | null {
    const s = this.session, L = this.layout, c = this.center, h = this.host;
    if (s.state.phase === 'retreat') return null;
    const fp = h.footOnIsland(), from = fp ?? h.playerShip, title = this.def.name;
    const go = (step: string, p: GoalPoint | null, frac: number | null = null, world = false): RaidGoal | null => (p ? { title, step, x: (world ? 0 : c.x) + p.x, z: (world ? 0 : c.z) + p.z, frac } : null);
    const near = <T extends GoalPoint>(list: T[]) => nearestPoint(list, from.x - c.x, from.z - c.z), standing = (kind: string) => L.structures.filter((b) => b.kind === kind && s.structure(b.structureId)?.state !== 'BREACHED');
    // gesiegt: bis zur Wahl zwischen Beute und Flagge bleibt die Burg das Ziel, der fremde Auftrag ruht noch
    if (s.over) return go('Die Burg ist dein. Gleich entscheidest du über sie', L.castle.arena);
    if (!s.state.landingOpen) {
      const need = s.objective('fleet').required;
      if (!s.blockadeBroken) {
        const foes = h.naval.enemies.filter((e) => e.raid === 'guard' && e.ship.sinking <= 0 && !e.ship.disabled).map((e) => e.ship);
        return go(`Brich die Seeblockade: ${s.state.fleetDown}/${need} Wachschiffe`, nearestPoint(foes, from.x, from.z), s.state.fleetDown / Math.max(1, need), true) ?? go('Brich die Seeblockade', L.castle);
      }
      return go(`Reiße die Seebatterien ein (noch ${s.batteriesLeft})`, near(standing('battery')) ?? L.castle);
    }
    if (s.bossPhase > 0) return this.boss?.alive ? go(`Besiege ${RAID_BOSSES[this.fid].name}`, this.boss, null, true) : go('Der Burgherr erwartet dich im Hof', L.castle.arena);
    if (!s.route) return go('Geh in einer Landungsbucht an Land', near(s.unlockedSlots()) ?? L.castle);
    if (s.route === 'A') {
      const o = s.objective('breach');
      if (!s.breached) return go(`Seetor und Mauerflügel einreißen (${o.progress}/${o.required})`, near([...standing('seagate'), ...standing('wall')]), o.progress / Math.max(1, o.required));
      return fp ? go('Stürme das Burgtor', L.castle.gateN) : go('Lege im Burghafen an', near(s.unlockedSlots()) ?? L.castle);
    }
    const all = Object.values(s.state.districts).sort((a, b) => a.order - b.order), next = all.find((d) => !d.cleared), done = all.filter((d) => d.cleared).length;
    if (!next) return go('Alle Viertel erobert: Stürme die Burg', L.castle.gateE);
    const q = L.districts.find((d) => d.districtId === next.districtId) ?? null;
    return go(next.entered ? `${next.label} erobern: ${next.fallen}/${next.total} gefallen` : `Vorrücken: ${next.label}`, q, next.entered ? next.fallen / Math.max(1, next.total) : done / Math.max(1, all.length));
  }

  private pushView(_force = false) {
    const s = this.session, L = this.layout;
    const hint = this.hint();
    const c = this.center;
    const marks: RaidView['marks'] = [];
    for (const sl of s.unlockedSlots()) marks.push({ x: c.x + sl.x, z: c.z + sl.z, kind: 'slot', name: sl.label });
    for (const st of L.structures) {
      const r = s.structure(st.structureId);
      if (!r || r.state === 'BREACHED') continue;
      if (st.kind === 'seagate') marks.push({ x: c.x + st.x, z: c.z + st.z, kind: 'gate', name: st.label });
      else if (st.kind === 'battery') marks.push({ x: c.x + st.x, z: c.z + st.z, kind: 'battery', name: st.label });
    }
    if (s.state.phase === 'assault') marks.push({ x: c.x + L.castle.x, z: c.z + L.castle.z, kind: 'castle', name: 'Burg' });
    const showA = !s.route || s.route === 'A';
    const B = RAID_BOSSES[this.fid];
    const be = this.boss && this.boss.alive ? this.boss : null;
    const names = new Map<string, string>();
    names.set(this.host.combat.player?.entityId ?? '', 'Du');
    for (const a of this.host.combat.allies) if (a.entityId) names.set(a.entityId, a.label ?? 'Trupp');
    const captains: RaidView['captains'] = [];
    for (const t of this.tracked) if (!t.counted && t.e.alive && t.e.def.raid === 'captain') captains.push({ name: t.e.name ?? t.e.def.label, aura: t.e.def.aura?.label ?? '', frac: t.e.hp / t.e.maxHp });
    const view: RaidView = {
      title: `Belagerung von ${this.def.name}`,
      phase: s.phase,
      route: s.route,
      hint,
      objectives: s.activeObjectives().map((o) => ({ label: o.label, progress: o.progress, required: o.required, done: o.done })),
      structures: showA ? L.structures.filter((x) => x.required || x.kind === 'battery').map((x) => { const r = s.structure(x.structureId)!; return { label: x.label, frac: r.maxHp > 0 ? r.hp / r.maxHp : 0, state: r.state, required: r.required }; }) : [],
      districts: !s.route || s.route === 'B' ? Object.values(s.state.districts).sort((a, b) => a.order - b.order).map((d) => ({ label: d.label, state: d.cleared ? 'erobert' as const : d.entered ? 'aktiv' as const : 'offen' as const, fallen: d.fallen, total: d.total })) : [],
      participants: s.participants.length,
      marks,
      boss: be ? { name: B.name, phase: s.bossPhase || 1, threat: be.threat ? be.threat.ranked().slice(0, 3).map((r) => `${names.get(r.id) ?? 'Mitstreiter'} ${Math.round(r.value)}`) : [] } : null,
      captains: captains.slice(0, 4),
      party: this.assault?.party.view() ?? [],
      bombard: this.assault && this.host.footOnIsland() ? { cd: Math.ceil(this.assault.cooldown), busy: this.assault.bombard.t >= 0 } : null,
      goal: this.goal(),
    };
    this.host.view(view);
  }
}

const _from = new Vector3();
const _shotColor = new Color();

