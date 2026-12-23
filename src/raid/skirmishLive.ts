// Kleine Überfälle in der offenen Welt (6.0, Phase 5.2): setzt die reinen Regeln aus `skirmish.ts` um. Nähert man sich einem der 24 Außenposten,
// entsteht er in Teilschritten (Lager, Küstentürme, schlafendes Wachschiff); wer auf ihn schießt oder das Lager betritt, weckt ihn. An Land laufen
// die Offiziere und Enter-Matrosen mit (`Assault`), die Flotte schießt auf [F1] mit – Beutekiste, Ruhezeit und Lohn vergibt das Spiel über `won`.
// Je Bild nichts Neues; alles Gebaute hängt an EINER Gruppe und verschwindet beim Fortsegeln vollständig (Hindernisse, Lichter, Bewuchs zurück).
import { Color, Matrix4, Vector3, type InstancedMesh, type Mesh, type Scene } from 'three';
import { releaseNavForIsland } from '../ai/navGrid';
import { battleFx } from '../vfx/battleFx';
import { audio } from '../audio/audio';
import type { CombatSystem } from '../combat/combat';
import type { Faction } from '../core/save/types';
import { FACTIONS, type FactionId } from '../data/factions';
import type { IslandDef } from '../data/regions';
import { DEFAULT_SHIP_LOOK, factionShipLook, type AmmoId, type ShipLook } from '../data/ships';
import type { Enemy } from '../entities/enemy';
import { Ship } from '../entities/ship/ship';
import type { TroopFoe } from '../entities/troops/squad';
import type { TroopPalette } from '../entities/troops/troopRender';
import type { BallTarget, EnemyShip, NavalSystem } from '../naval/naval';
import { aimSpot, type AimSpot } from '../naval/aimSpot';
import { bu } from '../graphics/animeVfxForge';
import { disposeObject } from '../render/dispose';
import { updateClothFlag, type ClothFlag } from '../render/flagCloth';
import { glowHub, makeEmitter } from '../render/glow';
import type { DebrisSystem } from '../world/debris';
import type { HarborAsset, ModelPart } from '../world/harbor496d';
import type { Blocker, IslandGround, WalkIsland } from '../world/islandGround';
import type { Prop600 } from '../world/islands600/props600';
import type { ParticleSystem } from '../world/particles';
import type { SmokeSystem } from '../world/smoke';
import { scaleDef } from '../world/kaiserLive';
import { Assault, type AssaultHost } from './assault';
import { Horde, HORDE_DMG, hordePalette } from './horde';
import { buildOutpostSteps, outpostFlag, releaseInstances, type OutpostBuild } from './outpostBuild';
import { captainDef } from './raidBosses';
import { holderOf, KIND_LABEL, outpostWord, SKULL_WORD, SMALL_RAIDS, raidEntry, type RaidEntry } from './raidCatalog';
import type { RaidView } from './raidDirector';
import { clearFor } from './outpostClearing';
import { nearestPoint, type GoalPoint, type RaidGoal } from './raidGoal';
import { smallRecord, type RaidSave } from './raidSave';
import { findOutpostSpotSteps, OUTPOST, type OutpostSpot } from './raidSites';
import {
  SKIRMISH, abortSkirmish, alarm, enterYard, hitTower, leaveYard, newSkirmish, openChest, skirmishActive, skirmishFoeDown, skirmishGoal, skirmishGuardDown, skirmishPlan, stepSkirmish,
  seaGradeOf, stepYard, towersFire, waveSpawned, type SkirmishEvent, type SkirmishState,
} from './skirmish';

export interface SkirmishIsland {
  walk: WalkIsland;
  /** Orte, die frei bleiben (Stege, Dorfmitte), in Inselkoordinaten */
  keepOut: readonly { x: number; z: number; r: number }[];
  /** Bewuchs-Kacheln der Insel: im Lager wächst nichts */
  /** Alle Instanz-Netze der Insel (Bäume, Felsen, Büsche, Gras) */
  veg: readonly InstancedMesh[];
  /** Requisiten der Insel im gemeinsamen Instanz-Feld (Lage-Daten); `hide` blendet eine Auswahl aus (null = alles wieder da) und hält das Lager frei von Gras */
  props: readonly Prop600[];
  hide(gone: ReadonlySet<Prop600> | null, x: number, z: number, r: number): void;
}

export interface SkirmishHost {
  scene: Scene;
  ground: IslandGround;
  naval: NavalSystem;
  combat: CombatSystem;
  smoke: SmokeSystem;
  sparks: ParticleSystem;
  debris: DebrisSystem;
  ship(): Ship;
  defs(): readonly IslandDef[];
  /** Fertig gebaute Insel (Netze und Hindernisse stehen); null = noch nicht oder schon wieder abgebaut */
  island(id: string): SkirmishIsland | null;
  /** Spielfigur zu Fuß an Land (nicht an Deck) */
  foot(): { x: number; y: number; z: number } | null;
  /** Gelten Überfälle hier gerade? (geteilte Welt, kein Prolog, keine Belagerung dieser Insel, Schiff bemannt) */
  enabled(id: string): boolean;
  owner(id: string): FactionId | null;
  friendly(f: FactionId): boolean;
  raids(): RaidSave | null;
  /** Spielzeit in Sekunden (`meta.playTime`) */
  time(): number;
  align(): Faction;
  models(): ReadonlyMap<HarborAsset, ModelPart[]> | null;
  assault(): AssaultHost;
  /** Feuerträger für echte Punktlichter an- und abmelden */
  light(x: number, y: number, z: number, seed: number, fire: boolean): () => void;
  wind(): { dir: number; strength: number };
  /** Anwesende Gruppenmitglieder samt Spieler */
  groupSize(): number;
  playerId(): string;
  /** Talent „Belagerung“: Faktor auf Schaden gegen Bauwerke */
  siegeK(): number;
  look(): ShipLook;
  message(text: string): void;
  banner(title: string, sub: string): void;
  view(v: RaidView | null): void;
  /** Beutekiste geöffnet: Lohn, Zähler und Speichern übernimmt das Spiel */
  won(e: RaidEntry, s: SkirmishState, downed: readonly string[]): void;
}

const NO_AIMS: readonly AimSpot[] = [];
const BUILD_IN = 820, BUILD_OUT = 1150, GUARD_LEVEL = 0;
const GOLD = new Color('#FFD070'), HOT = new Color('#FFB45A');
const _from = new Vector3(), _v = new Vector3(), _mat = new Matrix4(), _w = new Matrix4();
const FREE_PALETTE: TroopPalette = { id: 'freibeuter', cloth: '#5A3A34', pants: '#3A342E', hat: '#2A2422', trim: '#B08A4A' };
const FREE_LOOK = (): ShipLook => ({ ...DEFAULT_SHIP_LOOK('pirat'), hull: '#4A3A30', stripe: '#6E1E1C', sail: '#B8A88C', flagColor: '#1A1416' });
const hashOf = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

interface Guard { id: string; e: EnemyShip | null; gen: Generator<unknown, EnemyShip> | null; done: boolean; seen: boolean }
interface Active {
  e: RaidEntry; def: IslandDef; isl: SkirmishIsland; spot: OutpostSpot; s: SkirmishState; b: OutpostBuild;
  holder: FactionId | null;
  /** Lagermitte (Welt) */
  cx: number; cz: number;
  guards: Guard[];
  aims: AimSpot[];
  reload: number[];
  offLights: (() => void)[];
  /** Bewuchs und Hindernisse, die dem Lager gewichen sind */
  veg: { m: InstancedMesh; i: number; mat: Matrix4 }[];
  cut: Blocker[];
  added: Blocker[];
  /** Ruhender Posten (geplündert): Ende der Ruhezeit */
  rest: number;
  noticed: boolean; hinted: boolean;
  smokeT: number; glintT: number;
  captain: Enemy | null;
  spawnQ: { kind: string; at: { x: number; z: number }; captain?: boolean }[];
  spawnT: number;
  foes: Enemy[];
  heads: number;
  engaged: boolean;
}

export class SkirmishLive implements BallTarget {
  private active: Active | null = null;
  private building: { e: RaidEntry; gen: Generator<void, Active | null> } | null = null;
  private scanT = 0;
  private assault: Assault | null = null;
  private horde: Horde | null = null;
  private readonly foes: TroopFoe[] = [];
  private readonly shipT: Ship[] = [];
  private readonly playerFoe: TroopFoe;
  private viewT = 0;
  private shown = false;
  private failed = new Set<string>();
  readonly stats = { built: 0, torn: 0, wins: 0, maxStep: 0, maxAt: 0, steps: 0 };

  constructor(private readonly h: SkirmishHost) {
    const cb = h.combat;
    this.playerFoe = { get x() { return cb.player?.x ?? 0; }, get z() { return cb.player?.z ?? 0; }, radius: 0.55, get alive() { return !!cb.player?.active; } };
  }

  // ------------------------------------------------------------------ Auskunft

  /** Laufender Überfall (Kennung) – für Karte und Planer */
  get running(): string | null { const a = this.active; return a && skirmishActive(a.s) ? a.e.id : null; }
  get current(): { e: RaidEntry; s: SkirmishState; x: number; z: number; yaw: number; build: OutpostBuild; captain: Enemy | null } | null {
    const a = this.active;
    return a ? { e: a.e, s: a.s, x: a.cx, z: a.cz, yaw: a.spot.yaw, build: a.b, captain: a.captain } : null;
  }
  get party(): Assault | null { return this.assault; }
  /** Schon erkundete Lager (Angriffskarte des Raid-Planers): Platz in Inselkoordinaten */
  readonly spots = new Map<string, OutpostSpot>();
  /** Insel des Außenpostens in der Nähe (Landgang: gehört diese Insel zu einem Überfall, der gerade läuft?) */
  covers(id: string): boolean { return this.active?.e.islandId === id; }

  // ------------------------------------------------------------------ Schleife

  update(dt: number) {
    const h = this.h, a = this.active;
    this.scanT -= dt;
    if (this.scanT <= 0) { this.scanT = 0.5; this.scan(); }
    if (this.building) this.stepBuild();
    if (!a || a !== this.active) return;
    const f = h.foot(), ship = h.ship();
    const ashore = !!f && Math.hypot(f.x - a.def.x, f.z - a.def.z) < a.def.r * 1.7;
    const px = f && ashore ? f.x : ship.x, pz = f && ashore ? f.z : ship.z, d = Math.hypot(px - a.cx, pz - a.cz);
    this.dress(a, dt, d);
    if (a.rest > 0) { if (h.time() >= a.rest && d > 380) this.teardown(); return; }
    this.stepGuards(a);
    this.approach(a, d, ashore);
    if (towersFire(a.s, ashore)) this.fireTowers(a, dt);
    stepSkirmish(a.s, d, dt, this.emit);
    this.stepLand(a, dt, f, ashore);
    if (this.assault) this.assault.update(dt);
    this.viewT -= dt;
    if (this.viewT <= 0) { this.viewT = 0.2; this.show(a, ashore); }
  }

  render() { this.assault?.render(); }

  private scan() {
    const h = this.h, f = h.foot(), s = h.ship(), px = f?.x ?? s.x, pz = f?.z ?? s.z, a = this.active;
    if (a) {
      const dd = Math.hypot(px - a.def.x, pz - a.def.z) - a.def.r;
      if (dd > BUILD_OUT || !h.enabled(a.e.id) || h.island(a.e.id)?.walk !== a.isl.walk) this.teardown();
      return;
    }
    let best: IslandDef | null = null, bd2 = BUILD_IN;
    for (const e of SMALL_RAIDS) {
      if (this.failed.has(e.id)) continue;
      const d = h.defs().find((q) => q.id === e.islandId);
      if (!d) continue;
      const dd = Math.hypot(px - d.x, pz - d.z) - d.r;
      if (dd < bd2) { bd2 = dd; best = d; }
    }
    if (this.building) { if (!best || best.id !== this.building.e.islandId || !h.enabled(best.id)) this.dropBuild(); return; }
    if (!best || !h.enabled(best.id) || !h.models() || !h.raids()) return;
    const isl = h.island(best.id), e = raidEntry(best.id);
    if (!isl || !e) return;
    this.stats.steps = 0;
    this.building = { e, gen: this.buildSteps(e, best, isl) };
  }

  private stepBuild() {
    const B = this.building!, t0 = performance.now();
    while (performance.now() - t0 < 2.2) {
      const t1 = performance.now(), r = B.gen.next();
      const ms = performance.now() - t1;
      this.stats.steps++;
      if (ms > this.stats.maxStep) { this.stats.maxStep = ms; this.stats.maxAt = this.stats.steps; }
      if (r.done) { this.building = null; if (r.value) { this.active = r.value; this.stats.built++; } else this.failed.add(B.e.id); return; }
    }
  }
  private dropBuild() { this.building?.gen.return(null); this.building = null; }

  // ------------------------------------------------------------------ Aufbau und Abbau

  private *buildSteps(e: RaidEntry, def: IslandDef, isl: SkirmishIsland): Generator<void, Active | null> {
    const h = this.h, G = h.ground, W = isl.walk, seed = hashOf(e.id);
    const small = (b: Blocker) => b.hw === undefined && b.r < 1.3;
    const clear = (x: number, z: number, max: number): number => {
      let m = max;
      for (const b of W.blockers) if (!small(b)) m = Math.min(m, Math.hypot(b.x - def.x - x, b.z - def.z - z) - b.r);
      return m;
    };
    const spot = yield* findOutpostSpotSteps(def, W.coast, { height: (x, z) => G.islandHeight(W, def.x + x, def.z + z), clear, keepOut: isl.keepOut }, seed);
    yield;
    if (!spot) return null;
    this.spots.set(e.id, spot);
    const holder = holderOf(e, { owner: (id) => h.owner(id), friendly: (q) => h.friendly(q) });
    const gen = buildOutpostSteps({ spot, ox: def.x, oz: def.z, kind: e.kind as 'schmuggler' | 'wachposten' | 'handel', holder, seed, height: (x, z) => G.islandHeight(W, x, z), models: h.models() });
    let b: OutpostBuild | null = null, committed: Active | null = null;
    try {
      for (;;) { const r = gen.next(); if (r.done) { b = r.value; break; } yield; }
      const raids = h.raids(), rest = raids ? smallRecord(raids, e.id).readyAt : 0, resting = rest > h.time();
      const cx = def.x + spot.x, cz = def.z + spot.z;
      const a: Active = {
        e, def, isl, spot, b, holder, cx, cz, s: newSkirmish(e.id, skirmishPlan(e, 1), b.towers.length), guards: [], aims: b.towers.map((t, i) => aimSpot(`${e.id}:turm${i}`, t.x, t.z, t.y + t.h * 0.6, t.r * 2.4)), reload: b.towers.map((_, i) => 2 + i * 1.7), offLights: [], veg: [], cut: [], added: [],
        rest: resting ? rest : 0, noticed: false, hinted: false, smokeT: 0, glintT: 0, captain: null, spawnQ: [], spawnT: 0, foes: [], heads: 0, engaged: false,
      };
      // Bewuchs und Felsen im Lager, an den Türmen und auf der Gasse zum Strand weichen (beim Abbau kommen sie zurück). `q` = Halbmesser des Stücks
      const R = OUTPOST.r + 1.4, ux = Math.sin(spot.yaw), uz = Math.cos(spot.yaw), laneL = Math.hypot(spot.beach.x - spot.x, spot.beach.z - spot.z) + 2;
      const near = (x: number, z: number, q: number): boolean => {
        const dx = x - cx, dz = z - cz, al = dx * ux + dz * uz;
        return Math.hypot(dx, dz) < R + q || (al > 0 && al < laneL && Math.abs(dx * uz - dz * ux) < OUTPOST.lane + q) || b!.towers.some((t) => Math.hypot(x - t.x, z - t.z) < t.r + 1.6 + q);
      };
      const gone: { x: number; z: number }[] = [], seen = new Set<unknown>();
      let n = 0;
      for (const m of isl.veg) {
        // Laternenglas o. Ä. teilt sich die Lagen mit seinem Netz: jede Lage nur einmal
        if (seen.has(m.instanceMatrix)) continue;
        seen.add(m.instanceMatrix);
        m.updateWorldMatrix(true, false);
        if (!m.boundingSphere) m.computeBoundingSphere();
        const S = m.boundingSphere!;
        _v.copy(S.center).applyMatrix4(m.matrixWorld);
        if (Math.hypot(_v.x - cx, _v.z - cz) > S.radius + OUTPOST.towerSide + 14) continue;
        const rock = /:(fels|klippe|basalt|basaltblock|koralle|findling)[:_]/.test(m.name);
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const gr = m.geometry.boundingSphere!.radius;
        let hit = false;
        // `count` schwankt mit Entfernung und Grafikstufe: gezählt wird immer über den ganzen Bestand
        for (let i = 0; i < m.instanceMatrix.count; i++) {
          m.getMatrixAt(i, _mat);
          _w.multiplyMatrices(m.matrixWorld, _mat);
          _v.setFromMatrixPosition(_w);
          if (near(_v.x, _v.z, rock ? Math.min(4, gr * _w.getMaxScaleOnAxis() * 0.7) : 0.4)) { gone.push({ x: _v.x, z: _v.z }); a.veg.push({ m, i, mat: _mat.clone() }); _mat.elements.fill(0, 0, 11); m.setMatrixAt(i, _mat); hit = true; }
          if (++n % 1500 === 0) { if (hit) m.instanceMatrix.needsUpdate = true; yield; }
        }
        if (hit) m.instanceMatrix.needsUpdate = true;
      }
      // Requisiten aus dem gemeinsamen Instanz-Feld (alle neuen Inseln): Bäume, Büsche, Brocken und lose Kleinteile weichen samt ihren Hindernissen
      const way = clearFor(isl.props, W.blockers, def.x, def.z, (x, z, q) => near(def.x + x, def.z + z, q)), kit = isl.props.length > 0;
      yield;
      isl.hide(way.gone, cx, cz, OUTPOST.r * 0.92);
      yield;
      // Hindernisse: was eben gewichen ist, und Kleinkram (Stämme, Büsche) im Lager; die des Postens kommen dazu
      for (let i = W.blockers.length - 1; i >= 0; i--) { const q = W.blockers[i]; if (way.cut.has(q) || (!kit && small(q) && near(q.x, q.z, 0.4)) || (q.hw === undefined && gone.some((p) => Math.abs(p.x - q.x) < 0.3 && Math.abs(p.z - q.z) < 0.3))) { a.cut.push(q); W.blockers.splice(i, 1); } }
      a.added = [...b.blockers, ...b.towers.map((t) => t.foot)];
      W.blockers.push(...a.added);
      for (const t of b.towers) G.shipBlockers.push(t.ship);
      releaseNavForIsland(W);
      for (const g of b.lights) {
        glowHub.add(makeEmitter(g.kind, g.wx, g.wy, g.wz, { ground: g.gyw, size: g.size, pool: g.pool, owner: a }));
        a.offLights.push(h.light(g.wx, g.wy + (g.kind === 'lamp' ? -0.1 : Math.max(0.6, (g.size ?? 1) * 0.5)), g.wz, seed + a.offLights.length * 37, g.kind !== 'lamp'));
      }
      h.scene.add(b.group);
      b.group.updateMatrixWorld(true);
      committed = a;
      if (resting) this.showSacked(a); else { this.queueGuards(a); if (!h.naval.raidTargets) h.naval.raidTargets = this; }
      return a;
    } finally {
      // abgebrochener Bau: nichts Halbes liegen lassen
      if (!committed) { gen.return(undefined as never); if (b) { releaseInstances(b.group); disposeObject(b.group); } }
    }
  }

  /** Geplünderter Posten: Türme in Trümmern, Flagge des Siegers, keine Wache */
  private showSacked(a: Active) {
    a.b.towers.forEach((t) => { for (const o of t.intact) o.visible = false; t.ruin.visible = true; });
    this.raiseOwnFlag(a);
  }

  private raiseOwnFlag(a: Active) {
    const old = a.b.flag, look = this.h.look();
    if (!old) return;
    const f: ClothFlag = outpostFlag({ flag: look.flag, color: look.flagColor, power: look.power ?? null }), p = old.mesh.parent;
    f.mesh.position.copy(old.mesh.position);
    p?.add(f.mesh);
    old.mesh.removeFromParent();
    old.mesh.geometry.dispose(); (old.mat as { dispose(): void }).dispose();
    a.b.flag = f; a.b.flagMesh = f.mesh as Mesh;
  }

  private queueGuards(a: Active) {
    const plan = skirmishPlan(a.e, 1);
    a.guards = Array.from({ length: plan.guards }, (_, i) => ({ id: `ueberfall:${a.e.id}:${i}`, e: null, gen: null, done: false, seen: false }));
  }

  /** Ankerplatz eines Wachschiffs: vor dem Strand, frei von Land, Riffen und Stegen */
  private guardSpot(a: Active, i: number): { x: number; z: number; heading: number } {
    const G = this.h.ground, yaw = a.spot.yaw;
    let best = { x: a.cx + Math.sin(yaw) * 170, z: a.cz + Math.cos(yaw) * 170, heading: yaw + Math.PI / 2 }, bs = -Infinity;
    for (const r of [120, 150, 180, 220]) for (let k = -3; k <= 3; k++) {
      const q = yaw + k * 0.2 + (i ? 0.42 : -0.12), x = a.cx + Math.sin(q) * r, z = a.cz + Math.cos(q) * r;
      const c = G.shipClearance(x, z, 9, 90), sc = Math.min(45, c) - Math.abs(r - 150) * 0.05 - Math.abs(k) * 1.2;
      if (c > 12 && sc > bs) { bs = sc; best = { x, z, heading: q + Math.PI / 2 }; }
    }
    return best;
  }

  private stepGuards(a: Active) {
    const h = this.h;
    for (let i = 0; i < a.guards.length; i++) {
      const g = a.guards[i];
      if (g.done) continue;
      if (!g.e) {
        if (!g.gen) {
          const tier = skirmishPlan(a.e, 1).guardTier;
          if (!Ship.spawnReady(tier)) return;
          const p = this.guardSpot(a, i), look = a.holder ? factionShipLook(a.holder) : FREE_LOOK();
          g.gen = h.naval.spawnSentrySteps({ guardId: g.id, tier, x: p.x, z: p.z, heading: p.heading, hull: 1 + 0.12 * a.e.skulls, name: a.e.kind === 'schmuggler' ? 'Schmuggler-Wache' : a.e.kind === 'handel' ? 'Kontor-Wache' : 'Wachschiff' }, look, a.e.level + GUARD_LEVEL, a.holder);
        }
        const t0 = performance.now();
        while (performance.now() - t0 < 2.5) {
          const r = g.gen.next();
          if (r.done) { g.e = r.value; g.gen = null; g.e.dormant = a.s.phase === 'ruhe'; break; }
          if (r.value === 'gpu' || r.value === 'wait') break;
        }
        // je Bild höchstens ein Schiff im Bau
        return;
      }
      const e = g.e;
      if (!h.naval.enemies.includes(e)) {
        // abgeräumt, ohne dass es sinkend gesehen wurde: zählt nicht als gefallen, das Wachschiff kehrt zurück
        if (!g.seen) { g.e = null; continue; }
        g.done = true;
        continue;
      }
      if (a.s.phase === 'ruhe' && (e.provoked || e.ship.hull < e.ship.maxHull)) alarm(a.s, this.emit);
      if (!e.ship.alive || e.captured || e.ship.sinking > 0) { g.seen = true; g.done = true; skirmishGuardDown(a.s, this.emit); h.message(`Das Wachschiff von ${a.e.name} ist ausgeschaltet.`); }
    }
  }

  private wakeGuards(a: Active, on: boolean) {
    for (const g of a.guards) if (g.e && !g.done) {
      if (!on) { g.e.provoked = false; g.e.state = 'patrol'; }
      g.e.dormant = !on;
    }
  }

  /** Posten abbauen: Netze, Lichter, Hindernisse, Wachschiffe; Bewuchs steht wieder */
  private teardown() {
    const a = this.active;
    if (!a) return;
    const h = this.h, W = a.isl.walk;
    this.active = null;
    this.endLand(a);
    for (const g of a.guards) g.gen?.return(undefined as never);
    h.naval.clearGuards(`ueberfall:${a.e.id}:`);
    if (h.naval.raidTargets === this) h.naval.raidTargets = null;
    const gone = new Set<Blocker>(a.added);
    let n = 0;
    for (const b of W.blockers) if (!gone.has(b)) W.blockers[n++] = b;
    W.blockers.length = n;
    W.blockers.push(...a.cut);
    const sb = h.ground.shipBlockers;
    for (const t of a.b.towers) { const i = sb.indexOf(t.ship); if (i >= 0) sb.splice(i, 1); }
    releaseNavForIsland(W);
    for (const v of a.veg) { v.m.setMatrixAt(v.i, v.mat); v.m.instanceMatrix.needsUpdate = true; }
    a.isl.hide(null, a.cx, a.cz, 0);
    glowHub.removeOwner(a);
    for (const off of a.offLights) off();
    releaseInstances(a.b.group);
    disposeObject(a.b.group);
    if (this.shown) { this.shown = false; h.view(null); }
    this.stats.torn++;
  }

  // ------------------------------------------------------------------ Annäherung, See

  private approach(a: Active, d: number, ashore: boolean) {
    const h = this.h, e = a.e;
    if (!a.noticed && d < SKIRMISH.noticeAt && a.s.phase === 'ruhe') {
      a.noticed = true;
      h.message(`Voraus: ${e.name} – ${outpostWord(e.kind, a.holder)} (${'☠'.repeat(e.skulls)} ${SKULL_WORD[e.skulls]}). Beschieße die Küstentürme oder schleich dich an Land.`);
    }
    if (ashore && a.s.phase === 'ruhe' && !a.hinted && d < SKIRMISH.wakeAt) { a.hinted = true; h.message(`${e.name}: Betritt das Lager, um den Posten zu stürmen. Bis dahin lässt dich die Wache in Ruhe.`); }
  }

  /** Küstentürme als Ziele des Feuerfächers: vor dem Alarm nur, wenn dort kein Feindschiff liegt */
  aims(): readonly AimSpot[] {
    const a = this.active, L = a?.aims;
    if (!a || !L || a.rest > 0) return NO_AIMS;
    for (let i = 0; i < L.length; i++) { L[i].alive = a.s.towers[i] > 0; L[i].hot = a.s.phase === 'see'; }
    return L;
  }

  /** Kanonenkugel des Spielers oder seiner Flotte gegen einen Küstenturm */
  hitBall(p: Vector3, dmg: number, ammo: AmmoId): boolean {
    void ammo;
    const a = this.active;
    if (!a || a.rest > 0 || a.s.phase === 'sieg') return false;
    for (let i = 0; i < a.b.towers.length; i++) {
      const t = a.b.towers[i];
      if (!(a.s.towers[i] > 0) || p.y > t.y + t.h + 1.5 || p.y < t.y - 4) continue;
      if ((p.x - t.x) ** 2 + (p.z - t.z) ** 2 > (t.r + 1.1) ** 2) continue;
      hitTower(a.s, i, dmg * this.h.siegeK(), this.h.playerId(), this.emit);
      { const l = Math.hypot(p.x - t.x, p.z - t.z) || 1; battleFx().wallHit(p.x, p.y, p.z, (t.x - p.x) / l, (t.z - p.z) / l, a.holder ? FACTIONS[a.holder].fort.stone : '#8C8478'); }
      audio.play('landhit', 0.8, { x: p.x, y: p.y, z: p.z });
      return true;
    }
    return false;
  }

  private towerFalls(a: Active, i: number, left: number) {
    const t = a.b.towers[i], h = this.h;
    for (const o of t.intact) o.visible = false;
    t.ruin.visible = true;
    battleFx().collapse(t.x, t.y, t.z, t.r * 2, t.h, a.holder ? FACTIONS[a.holder].fort.stone : '#8C8478');
    audio.play('crack', 1, { x: t.x, y: t.y + 4, z: t.z });
    audio.play('boom', 1, { x: t.x, y: t.y + 4, z: t.z });
    const s = h.ship();
    h.assault().shake(Math.max(0.12, 0.7 - Math.hypot(s.x - t.x, s.z - t.z) / 420));
    h.message(left ? 'Ein Küstenturm stürzt ein! Der zweite feuert noch.' : 'Beide Küstentürme liegen in Trümmern!');
  }

  private fireTowers(a: Active, dt: number) {
    const h = this.h, T = this.shipT, ps = h.ship();
    T.length = 0;
    if (ps.alive && !ps.sinking) T.push(ps);
    for (const e of h.naval.enemies) if (e.companion && e.ship.alive && !e.ship.sinking) T.push(e.ship);
    if (!T.length) return;
    for (let i = 0; i < a.b.towers.length; i++) {
      if (!(a.s.towers[i] > 0)) continue;
      a.reload[i] -= dt;
      const t = a.b.towers[i];
      if (a.reload[i] > 0) continue;
      let best: Ship | null = null, bd2: number = SKIRMISH.towerRange;
      for (const s of T) { const d = Math.hypot(s.x - t.x, s.z - t.z); if (d < bd2) { bd2 = d; best = s; } }
      if (!best) { a.reload[i] = 0.6; continue; }
      a.reload[i] = SKIRMISH.towerReload * (0.9 + Math.random() * 0.2);
      const m = t.muzzle, d = Math.hypot(best.x - m.x, best.z - m.z) || 1, ux = (best.x - m.x) / d, uz = (best.z - m.z) / d;
      h.naval.fireBattery(_from.set(m.x + ux * 1.4, m.y, m.z + uz * 1.4), best, seaGradeOf(a.e.level).towerDmg);
    }
  }

  // ------------------------------------------------------------------ Ereignisse der Regeln

  private readonly emit = (ev: SkirmishEvent) => {
    const a = this.active;
    if (!a) return;
    const h = this.h, e = a.e;
    if (ev.type === 'turm') { this.towerFalls(a, ev.index, ev.left); return; }
    if (ev.type === 'welle') { this.queueWave(a, ev.index); return; }
    if (ev.type === 'abbruch') { h.message(ev.why === 'fern' ? `Du lässt ${e.name} hinter dir – die Wache richtet den Posten wieder her.` : `Der Überfall auf ${e.name} ist abgebrochen.`); return; }
    switch (ev.phase) {
      case 'see':
        if (ev.from === 'ruhe') {
          this.wakeGuards(a, true);
          audio.play('bell', 0.9, { x: a.cx, y: 6, z: a.cz }); audio.play('horn', 0.7);
          h.banner(e.name, `${KIND_LABEL[e.kind]} · ${SKULL_WORD[e.skulls]} · Alarm! Schalte die Küstentürme und die Wache aus`);
        }
        break;
      case 'landung':
        if (ev.from === 'see' || ev.from === 'ruhe') { h.banner('Der Strand ist frei!', `Geh bei ${e.name} an Land – deine Offiziere stehen bereit`); audio.play('horn', 0.8); }
        break;
      case 'sturm':
        this.wakeGuards(a, true);
        h.banner(`Sturm auf ${e.name}`, 'Die Garnison greift zu den Waffen – [F1] ruft das Feuer der Flotte');
        audio.play('bell', 1, { x: a.cx, y: 6, z: a.cz });
        break;
      case 'hauptmann':
        a.spawnQ.push({ kind: 'hauptmann', at: a.b.posts[0], captain: true });
        h.banner(e.captain, `Der Hauptmann von ${e.name} stellt sich`);
        audio.play('horn', 0.9);
        break;
      case 'beute':
        h.banner(`${e.captain} ist besiegt!`, 'Öffne die Beutekiste unter dem Sonnensegel');
        break;
      case 'ruhe':
        this.resetPost(a);
        break;
      default:
    }
  };

  private resetPost(a: Active) {
    this.endLand(a);
    a.b.towers.forEach((t) => { for (const o of t.intact) o.visible = true; t.ruin.visible = false; });
    this.h.naval.clearGuards(`ueberfall:${a.e.id}:`);
    this.queueGuards(a);
    a.noticed = true; a.hinted = false;
    if (this.shown) { this.shown = false; this.h.view(null); }
  }

  // ------------------------------------------------------------------ Land

  /** Landgang auf der Insel (die Spielfigur steht an Land): läuft der Überfall schon, tritt die Landungstruppe an */
  onAshore(id: string) {
    const a = this.active;
    if (!a || a.e.islandId !== id || !skirmishActive(a.s)) return;
    this.engage(a);
  }

  /** Zurück an Bord oder K.O.: die Truppe geht mit, die Garnison sammelt sich */
  leaveIsland(ko = false) {
    const a = this.active;
    if (!a) return;
    const back = leaveYard(a.s, this.emit);
    this.endLand(a);
    if (back) this.h.message(ko ? `Deine Leute bringen dich an Bord. Die Garnison von ${a.e.name} sammelt sich – die Türme bleiben Trümmer.` : `Die Garnison von ${a.e.name} sammelt sich im Lager.`);
  }

  private engage(a: Active, behind = 0) {
    const h = this.h, f = h.foot();
    if (!f) return;
    h.combat.beginEvent(a.isl.walk);
    a.engaged = true;
    this.assault ??= new Assault(h.assault());
    if (!this.assault.party.active) {
      const dx = a.cx - f.x, dz = a.cz - f.z, d = Math.hypot(dx, dz) || 1, at = { x: f.x - (dx / d) * behind, y: f.y, z: f.z - (dz / d) * behind };
      const nav = h.combat.nav;
      if (behind && nav) nav.snap(at.x, at.z, 0.4, at);
      const y = h.ground.height(at.x, at.z);
      if (Number.isFinite(y)) at.y = y;
      const p = this.assault.party.muster(h.assault().roster()?.land, at), n = p.filter((u) => u.kind === 'offizier').length;
      if (p.length) h.message(`${n ? `${n} Offizier${n === 1 ? '' : 'e'}` : 'Keine Offiziere'}${p.length > n ? ` und ${p.length - n} Enter-Matrosen` : ''} folgen dir an Land.`);
    }
  }

  private queueWave(a: Active, i: number) {
    const plan = skirmishPlan(a.e, this.h.groupSize()), w = plan.waves[i], P = a.b.posts;
    w.kinds.forEach((k, j) => a.spawnQ.push({ kind: k, at: P[(i * 2 + j) % P.length] }));
    waveSpawned(a.s, w.kinds.length + w.squads.length);
    if (w.squads.length) {
      const H = this.hordeOf(a);
      w.squads.forEach((q, j) => {
        const at = P[(j + 1 + i) % P.length], m = H.spawn({ squadId: `${a.e.id}-${i}-${j}`, typ: q.typ, heads: q.heads, x: 0, z: 0, yaw: a.spot.yaw }, at.x, at.z, 'strand', 1, 40);
        m.q.alertT = 10;
      });
    }
    if (i > 0) { this.h.message(`Welle ${i + 1} von ${a.s.waves}: Verstärkung stürmt aus dem Lager!`); audio.play('horn', 0.5, { x: a.cx, y: 3, z: a.cz }); }
    a.heads = 0;
  }

  private hordeOf(a: Active): Horde {
    if (this.horde) return this.horde;
    const h = this.h, cb = h.combat;
    this.horde = new Horde(h.scene, a.holder ? hordePalette(a.holder) : FREE_PALETTE, {
      ground: h.ground, nav: () => cb.nav, targets: () => this.targets(),
      hit: (t, dmg, dx, dz, heavy) => {
        if (t === this.playerFoe) cb.strikePlayer(dmg * HORDE_DMG.player, dx, dz, heavy);
        else (t as unknown as { receive(d: number, x: number, z: number): void }).receive(dmg * HORDE_DMG.crew, dx, dz);
      },
      shot: (x, y, z, tx, tz) => {
        const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1;
        h.sparks.emit(7, x + (dx / d) * 0.9, y, z + (dz / d) * 0.9, { speed: 3, up: 0.6, life: 0.35, color: HOT, gravity: -0.5, spread: 0.5 });
        audio.play('swing', 0.3, { x, y, z });
      },
      text: () => {},
    }, a.e.level, `ueberfall-${a.e.id}`);
    return this.horde;
  }

  private targets(): readonly TroopFoe[] {
    const b = this.foes;
    b.length = 0;
    if (this.playerFoe.alive) b.push(this.playerFoe);
    for (const q of this.h.combat.allies) if (q.alive) b.push(q);
    return b;
  }

  private stepLand(a: Active, dt: number, f: { x: number; y: number; z: number } | null, ashore: boolean) {
    const s = a.s, h = this.h, cb = h.combat;
    if (ashore && f) {
      const d = Math.hypot(f.x - a.cx, f.z - a.cz);
      // schlafender Posten: erst das Betreten des Lagers weckt ihn; nach der Seeschlacht wartet die Wache schon am Rand
      const wake = s.phase === 'ruhe' ? OUTPOST.r + 1.5 : SKIRMISH.wakeAt;
      if ((s.phase === 'ruhe' || s.phase === 'see' || s.phase === 'landung') && d < wake) {
        const quiet = s.phase === 'ruhe';
        this.engage(a, quiet ? 9 : 0);
        enterYard(s, this.emit);
      }
    }
    if (!a.engaged) return;
    // Gegner erscheinen gestaffelt (jede Figur kostet beim Entstehen)
    a.spawnT -= dt;
    if (a.spawnQ.length && a.spawnT <= 0) {
      a.spawnT = 0.16;
      const q = a.spawnQ.shift()!, tag = `ueberfall:${a.e.id}`, align = h.align(), power = a.holder ?? undefined;
      if (q.captain) {
        const base = captainDef(a.holder ?? 'frankreich', hashOf(a.e.id) % 4), k = 0.8 + 0.12 * a.e.skulls;
        const def = scaleDef({ ...base, label: a.e.captain, dmg: base.dmg * 0.9 }, k * (1 + 0.55 * (h.groupSize() - 1)));
        a.captain = cb.spawnWave(['hauptmann'], a.e.level + 1, align, tag, q.at, 0, { power, name: a.e.captain, def })[0] ?? null;
      } else a.foes.push(...cb.spawnWave([q.kind as Parameters<typeof cb.spawnWave>[0][number]], a.e.level, align, tag, q.at, 0.8, { power }));
    }
    if (this.horde) {
      if (cb.mass !== this.horde.squads) cb.mass = this.horde.squads;
      const px = f?.x ?? a.cx, pz = f?.z ?? a.cz;
      this.horde.update(dt, s.t, { x: px, z: pz, yaw: 0 }, px, pz);
    }
    if (s.phase === 'sturm') {
      let alive = 0;
      for (const e of a.foes) if (e.alive) alive++;
      alive += this.horde?.alive ?? 0;
      const down = s.foesTotal - alive - a.spawnQ.length;
      while (s.foesDown < down) { const n = s.foesDown; skirmishFoeDown(s, h.playerId(), this.emit); if (s.foesDown === n) break; }
      stepYard(s, alive, a.spawnQ.length, this.emit);
    } else if (s.phase === 'hauptmann' && a.captain && !a.captain.alive) skirmishFoeDown(s, h.playerId(), this.emit, true);
  }

  private endLand(a: Active) {
    a.engaged = false;
    a.spawnQ.length = 0; a.foes.length = 0; a.captain = null;
    const cb = this.h.combat;
    if (this.horde) { if (cb.mass === this.horde.squads) cb.mass = []; this.horde.dispose(); this.horde = null; }
    this.assault?.dispose();
    this.assault = null;
  }

  /** [F1] an Land: Küsten-Bombardement der Flotte. null = hier nicht zuständig, sonst '' oder der Grund */
  callBombardment(): string | null {
    const a = this.active;
    if (!a || !this.assault || !a.engaged || !this.h.foot()) return null;
    return this.assault.call();
  }

  // ------------------------------------------------------------------ Beutekiste

  /** Kontext-Taste an der Beutekiste: Beschriftung oder null */
  chestLabel(x: number, z: number): string | null {
    const a = this.active;
    if (!a || a.rest > 0) return null;
    if (Math.hypot(a.b.chest.x - x, a.b.chest.z - z) > 2.7) return null;
    if (a.s.phase === 'beute') return 'Beutekiste öffnen';
    return a.s.phase === 'sturm' || a.s.phase === 'hauptmann' ? 'Erst die Wache besiegen!' : null;
  }

  openChest(): boolean {
    const a = this.active, h = this.h;
    if (!a || !openChest(a.s, this.emit)) return false;
    const c = a.b.chest, v = h.assault().vfx();
    v.burst('spark', c.x, c.y + 0.7, c.z, 26, 6.5, GOLD, bu(6, 0.45, 1.3, 0.5, 5));
    v.pressureRing(c.x, c.y + 0.1, c.z, 0, false, 5, GOLD, 0.7);
    audio.play('treasure', 1); audio.play('fanfareRare', 0.9);
    const downed = this.assault ? [...this.assault.party.downed] : [];
    this.stats.wins++;
    this.raiseOwnFlag(a);
    const raids = h.raids();
    h.won(a.e, a.s, downed);
    a.rest = raids ? Math.max(smallRecord(raids, a.e.id).readyAt, h.time() + 60) : h.time() + 600;
    for (const g of a.guards) if (g.e && !g.done) g.e.dormant = true;
    if (h.naval.raidTargets === this) h.naval.raidTargets = null;
    if (this.shown) { this.shown = false; h.view(null); }
    return true;
  }

  // ------------------------------------------------------------------ Anzeige und Leben

  private dress(a: Active, dt: number, d: number) {
    const h = this.h;
    if (a.b.flag) { const w = h.wind(); updateClothFlag(a.b.flag, dt, 0, w.dir, w.strength, 0); }
    if (d > 520) return;
    a.smokeT -= dt;
    if (a.smokeT <= 0) {
      a.smokeT = 0.38;
      const c = a.b.fire;
      h.smoke.puff(c.x, c.y + 0.6, c.z, { size: 0.4, grow: 3, life: 5, tone: 0.34, vy: 1.8, spread: 0.12, rise: 0.7, alpha: 0.3, glow: 0.4, wind: 0.6 });
      a.b.towers.forEach((t, i) => {
        const k = a.rest > 0 ? 0 : a.s.towers[i] / a.s.towerMax;
        if (k > 0.55) return;
        // angeschlagen: dünner Rauch aus den Scharten; gefallen: schwelende Trümmer
        h.smoke.puff(t.x + (Math.random() - 0.5) * 3, t.y + (k > 0 ? 7 : 1.6), t.z + (Math.random() - 0.5) * 3, { size: 1.2, grow: 8, life: 7, tone: 0.26, vy: 2.4, spread: 0.6, rise: 0.8, alpha: a.rest > 0 ? 0.22 : 0.42, glow: k > 0 ? 0.2 : 0.35, wind: 0.8 });
      });
    }
    if (a.s.phase === 'beute') {
      a.glintT -= dt;
      if (a.glintT <= 0) { a.glintT = 0.3; const c = a.b.chest; h.assault().vfx().burst('spark', c.x, c.y + 0.9, c.z, 4, 1.6, GOLD, bu(4, 0.5, 1.6, 0.35, -0.6)); }
    }
  }

  /** Tafel links: dieselbe Anzeige wie bei der Belagerung */
  private show(a: Active, ashore: boolean) {
    const h = this.h, s = a.s;
    if (!skirmishActive(s)) { if (this.shown) { this.shown = false; h.view(null); } return; }
    this.shown = true;
    const max = s.towerMax, up = s.towers.filter((q) => q > 0).length;
    const cap = a.captain && a.captain.alive ? [{ name: a.e.captain, aura: '', frac: Math.max(0, a.captain.hp / a.captain.maxHp) }] : [];
    h.view({
      title: a.e.name, phase: s.phase === 'see' ? 'sea' : 'assault', phaseLabel: PHASE_TEXT[s.phase], route: null, hint: skirmishGoal(s),
      objectives: [
        { label: 'Küstentürme', progress: s.towers.length - up, required: s.towers.length, done: up === 0 },
        { label: s.guardsTotal > 1 ? 'Wachschiffe' : 'Wachschiff', progress: s.guardsDown, required: s.guardsTotal, done: s.guardsDown >= s.guardsTotal },
        { label: 'Garnison', progress: Math.max(0, s.phase === 'hauptmann' || s.phase === 'beute' ? s.waves : s.wave), required: s.waves, done: s.phase === 'hauptmann' || s.phase === 'beute' },
        { label: 'Wach-Hauptmann', progress: s.captain === 'tot' ? 1 : 0, required: 1, done: s.captain === 'tot' },
      ],
      structures: s.phase === 'see' ? s.towers.map((q, i) => ({ label: i ? 'Turm Steuerbord' : 'Turm Backbord', frac: q / max, state: (q <= 0 ? 'BREACHED' : q < max ? 'DAMAGED' : 'INTACT') as RaidView['structures'][number]['state'], required: true })) : [],
      districts: [], participants: h.groupSize(), marks: [{ x: a.cx, z: a.cz, kind: 'castle', name: a.e.name }], boss: null, captains: cap,
      party: this.assault?.party.view() ?? [], bombard: this.assault && ashore ? { cd: Math.ceil(this.assault.cooldown), busy: this.assault.bombard.t >= 0 } : null,
      goal: this.goal(a),
    });
  }

  /** Ziel mit Ort: nächster stehender Turm oder Wachschiff, Strand, Lager, Hauptmann, Beutekiste */
  private goal(a: Active): RaidGoal {
    const h = this.h, s = a.s, from = h.foot() ?? h.ship(), list: GoalPoint[] = [];
    let p: GoalPoint = { x: a.cx, z: a.cz };
    if (s.phase === 'see') {
      a.b.towers.forEach((t, i) => { if (s.towers[i] > 0) list.push(t); });
      for (const g of a.guards) if (g.e && !g.done && g.e.ship.sinking <= 0 && !g.e.ship.disabled) list.push(g.e.ship);
      p = nearestPoint(list, from.x, from.z) ?? p;
    } else if (s.phase === 'landung') p = { x: a.def.x + a.spot.beach.x, z: a.def.z + a.spot.beach.z };
    else if (s.phase === 'hauptmann' && a.captain?.alive) p = a.captain;
    else if (s.phase === 'beute') p = a.b.chest;
    const up = s.towers.filter((q) => q > 0).length, total = s.towers.length + s.guardsTotal;
    return { title: a.e.name, step: skirmishGoal(s), x: p.x, z: p.z, frac: s.phase === 'see' ? (s.towers.length - up + s.guardsDown) / Math.max(1, total) : s.phase === 'sturm' ? s.wave / Math.max(1, s.waves) : null };
  }

  // ------------------------------------------------------------------ Grenzen

  /** Raid-Start, Laden, Spielende: alles abbauen; der Fortschritt des laufenden Überfalls verfällt (der Posten ist sofort wieder angreifbar) */
  clear() { this.dropBuild(); this.teardown(); this.failed.clear(); this.scanT = 0.5; }

  /** Eigenes Schiff gesunken */
  shipLost() { const a = this.active; if (a) abortSkirmish(a.s, 'schiff', this.emit); }
}

const PHASE_TEXT: Record<SkirmishState['phase'], string> = { ruhe: '', see: 'Überfall · Seegefecht', landung: 'Überfall · Landung', sturm: 'Überfall · Sturm auf das Lager', hauptmann: 'Überfall · Wach-Hauptmann', beute: 'Überfall · Beute', sieg: 'Sieg!' };
