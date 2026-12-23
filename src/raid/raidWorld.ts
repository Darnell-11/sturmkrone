// Die Raid-Insel als Szene: Gelände (Bucht, Strand, Burghügel), Viertel, Burg, Wege, Stege und die zerstörbaren Bauwerke. Netze (Gelände, Bewuchs, Fahnen)
// hängen an EINER Wurzelgruppe, alle Bauten und Requisiten im gemeinsamen Instanz-Feld der Inseln (`propField`, je Besitzer an- und abgemeldet); mit
// `dispose()` bleibt nichts zurück. Den Bauplan liefert `raidIsland600.ts`, die Lebenspunkte und Zustände führt die Sitzung (raidSession.ts); dieses Modul
// zeigt sie nur an und meldet Treffer der Schiffskanonen.
import { Group, Mesh, type Object3D, type Scene, Vector3 } from 'three';
import { FACTIONS, type FactionId } from '../data/factions';
import type { AmmoId } from '../data/ships';
import { battleFx } from '../vfx/battleFx';
import { audio } from '../audio/audio';
import { disposeObject } from '../render/dispose';
import { addOutlines } from '../render/outline';
import { texDetail } from '../render/texDetail';
import type { BallTarget } from '../naval/naval';
import { aimSpot, type AimSpot } from '../naval/aimSpot';
import type { SmokeSystem } from '../world/smoke';
import type { DebrisSystem } from '../world/debris';
import type { ParticleSystem } from '../world/particles';
import type { IslandShape } from '../world/ocean';
import { boxBlocker, coastMax, IslandGround, WATERLINE, type Blocker, type WalkIsland } from '../world/islandGround';
import { grassCarpet } from '../world/grassCarpet';
import { propField, type Prop600 } from '../world/islands600/props600';
import { Scatter, type VegChunk } from '../world/vegetation';
import { hashId } from '../world/waves';
import { raidDef, raidIslandSteps, raidStone, raidWalk, structureProps, type RaidIsland } from './raidIsland600';
import type { RaidLayout, RaidStructureDef, StructureState } from './raidTypes';

export interface RaidWorldHost {
  /** Schaden an einem Bauwerk melden (die Sitzung rechnet); null = ignorieren (eingerissen, Briefing) */
  damage(structureId: string, dmg: number, ammo: AmmoId): { state: StructureState; hp: number; changed: boolean } | null;
}

export interface RaidWorldDeps {
  scene: Scene;
  layout: RaidLayout;
  /** Mitte der Insel in Weltkoordinaten */
  center: { x: number; z: number };
  factionId: FactionId;
  smoke: SmokeSystem;
  sparks: ParticleSystem;
  debris: DebrisSystem;
  host: RaidWorldHost;
}

/** Laufzeitdaten eines zerstörbaren Bauwerks (zugleich Besitzer seiner Requisiten im Instanz-Feld) */
interface StructureRt {
  def: RaidStructureDef;
  state: StructureState;
  rubble: Prop600[];
  foot: Blocker;
  ship: Blocker | null;
  /** Mitte in Weltkoordinaten und Grundhöhe */
  wx: number; wz: number; y: number;
  smokeT: number;
}

export class RaidWorld implements BallTarget {
  /** Wurzel: Gelände, Bewuchs, Fahnen */
  readonly root = new Group();
  readonly walk: WalkIsland;
  readonly shape: IslandShape;
  readonly solo = new IslandGround();
  /** Kacheln des Bewuchses (Sichtweite je Kachel); die Welt zeichnet sie nur in der Nähe */
  chunks: VegChunk[] = [];
  readonly structures = new Map<string, StructureRt>();
  /** Schiffs-Kollider der Bauwerke (an `IslandGround.shipBlockers` anmelden) */
  readonly shipBlockers: Blocker[] = [];
  /** Stege des Burghafens (Weltkoordinaten): erscheinen sofort, sind aber erst nach der Freigabe zum Anlegen benutzbar */
  readonly piers: { ax: number; az: number; bx: number; bz: number; hw: number; y: number }[] = [];
  /** Lichter, Fahnen, Feuer und Rauch der Insel: meldet die Seewelt an und wieder ab (`suspendMain`/`resumeMain`) */
  readonly isle: RaidIsland;
  /** Bauzeit in ms (Messhilfe) */
  readonly buildMs: number;
  private disposed = false;
  private theme: FactionId;

  constructor(private deps: RaidWorldDeps) {
    const { layout, center, factionId } = deps, t0 = performance.now();
    this.theme = factionId;
    const cx = center.x, cz = center.z, r = layout.r;
    this.root.position.set(cx, 0, cz);
    const walk = raidWalk(layout, cx, cz), wl = 1 + walk.shelf * WATERLINE;
    this.shape = { x: cx, z: cz, r: r * coastMax(layout.coast) * wl, coast: layout.coast, base: r * wl };
    this.solo.add(walk);
    this.walk = walk;
    // der ganze Aufbau am Stück: der Raid beginnt hinter der Einblendung, danach darf nichts mehr nachwachsen
    const keep = new Set<Mesh>(), veg = new Scatter(), it = raidIslandSteps({ layout, def: raidDef(layout, cx, cz), walk, solo: this.solo, group: this.root, keep, veg, density: Math.max(0.5, Math.min(1.4, texDetail.density)) });
    let s = it.next();
    while (!s.done) s = it.next();
    this.isle = s.value;
    this.chunks = veg.build(this.root);
    this.root.traverse((o) => { if ((o as Mesh).isMesh && !o.userData.noOutline) { o.castShadow = true; o.receiveShadow = true; } });
    addOutlines(this.root);
    for (const p of layout.piers) this.piers.push({ ax: cx + p.ax, az: cz + p.az, bx: cx + p.bx, bz: cz + p.bz, hw: 1.6, y: 1.45 });
    propField.register(this, this.isle.props, cx, cz, r * coastMax(layout.coast));
    grassCarpet.register(this, this.root, cx, cz, r, walk);
    for (const def of layout.structures) this.buildStructure(def);
    deps.scene.add(this.root);
    this.buildMs = performance.now() - t0;
  }

  // ---------- Zerstörbare Bauwerke ----------

  private buildStructure(def: RaidStructureDef) {
    const { center, layout } = this.deps, y = this.isle.footY.get(def.structureId) ?? 0.2, wx = center.x + def.x, wz = center.z + def.z;
    const { intact, rubble } = structureProps(def, y, raidStone(this.theme), hashId(def.structureId) ^ layout.seed);
    // Kollider: für Figuren (Land) und – bis auf Batterien – für Schiffe (Seetor und Mauern sperren die Bucht)
    const foot = boxBlocker(wx, wz, def.w, def.d, def.yaw);
    this.walk.blockers.push(foot);
    let ship: Blocker | null = null;
    if (def.kind !== 'battery') { ship = boxBlocker(wx, wz, def.w, def.d, def.yaw); this.shipBlockers.push(ship); }
    const rt: StructureRt = { def, state: 'INTACT', rubble, foot, ship, wx, wz, y, smokeT: 0 };
    this.structures.set(def.structureId, rt);
    propField.register(rt, intact, center.x, center.z, Math.hypot(def.x, def.z) + 40);
  }

  // ---------- Treffer und Zustand ----------

  /** Schiffskugeln gegen die Bauwerke (BallTarget): Quader mit Höhe, Zustand und Lebenspunkte kommen aus der Sitzung */
  private spots: { s: StructureRt; t: AimSpot }[] | null = null;
  private spotList: AimSpot[] = [];
  /** Batterien und Seetor als Ziele des Feuerfächers */
  aims(): readonly AimSpot[] {
    if (!this.spots) {
      this.spots = [...this.structures.values()].filter((s) => s.def.kind === 'battery' || s.def.kind === 'seagate').map((s) => ({ s, t: aimSpot(s.def.structureId, s.wx, s.wz, Math.max(2, s.y + s.def.h * 0.55), s.def.w * 0.8, s.def.kind === 'battery') }));
      this.spotList = this.spots.map((q) => q.t);
    }
    for (const q of this.spots) q.t.alive = q.s.state !== 'BREACHED';
    return this.spotList;
  }

  hitBall(p: Vector3, dmg: number, ammo: AmmoId): boolean {
    for (const s of this.structures.values()) {
      if (s.state === 'BREACHED') continue;
      const d = s.def;
      const dx = p.x - s.wx, dz = p.z - s.wz;
      if (dx * dx + dz * dz > (d.w + d.d) ** 2) continue;
      const c = Math.cos(d.yaw), sn = Math.sin(d.yaw);
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      if (Math.abs(lx) > d.w / 2 + 0.8 || Math.abs(lz) > d.d / 2 + 0.8 || p.y < -1 || p.y > s.y + d.h + 3) continue;
      const res = this.deps.host.damage(d.structureId, dmg, ammo);
      if (!res) return false;
      this.hitFx(p, res.state === 'BREACHED');
      if (res.changed) this.setState(d.structureId, res.state);
      return true;
    }
    return false;
  }

  private hitFx(p: Vector3, big: boolean) {
    const c = this.deps.center, l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
    audio.play('crack', 1, p);
    // der Treffer schlägt von See her ein: Staub und Brocken fliegen nach außen
    battleFx().wallHit(p.x, p.y, p.z, (c.x - p.x) / l, (c.z - p.z) / l, FACTIONS[this.theme].fort.stone, big ? 1.6 : 1);
    if (big) audio.play('heavy', 1, p);
  }

  /** Zustand eines Bauwerks anzeigen (Sitzung → Welt): INTACT, DAMAGED (raucht), BREACHED (Trümmer, Kollider fallen weg, Einsturzwolke) */
  setState(structureId: string, state: StructureState) {
    const s = this.structures.get(structureId);
    if (!s || s.state === state) return;
    s.state = state;
    if (state !== 'BREACHED') return;
    // unversehrte Bausteine gegen abgesackte Trümmer tauschen (gleiche Modelle, gleiche Materialien)
    propField.register(s, s.rubble, this.deps.center.x, this.deps.center.z, Math.hypot(s.def.x, s.def.z) + 40);
    const fi = this.walk.blockers.indexOf(s.foot);
    if (fi >= 0) this.walk.blockers.splice(fi, 1);
    if (s.ship) { const si = this.shipBlockers.indexOf(s.ship); if (si >= 0) this.shipBlockers.splice(si, 1); }
    // Einsturz: Glutball, Staub quillt am Fuß heraus, Trümmerflug
    battleFx().collapse(s.wx, s.y, s.wz, s.def.w, s.def.h, FACTIONS[this.theme].fort.stone);
    audio.play('sink', 0.9, { x: s.wx, z: s.wz });
  }

  /** Rauch über beschädigten Bauwerken; `dt` in Sekunden */
  update(dt: number) {
    for (const s of this.structures.values()) {
      if (s.state !== 'DAMAGED') continue;
      s.smokeT -= dt;
      if (s.smokeT > 0) continue;
      s.smokeT = 0.45 + Math.random() * 0.4;
      const ox = (Math.random() - 0.5) * s.def.w * 0.8;
      this.deps.smoke.puff(s.wx + ox, s.y + s.def.h * (0.5 + Math.random() * 0.5), s.wz, { n: 1, size: 1.2, grow: 5, life: 5, tone: 0.3, vy: 2.2, spread: 0.7, rise: 1, alpha: 0.65, glow: 0.6, wind: 0.9 });
    }
  }

  /** Bewuchs-Kacheln nach Sichtweite ein- und ausblenden (wie die Hauptkarte) */
  cull(camX: number, camZ: number, lod: number) {
    for (const c of this.chunks) {
      const dx = c.x - camX, dz = c.z - camZ, lim = c.max * lod + c.r;
      c.mesh.visible = dx * dx + dz * dz < lim * lim;
    }
  }

  /** Objekt unter einem Punkt (Kontrolle): zählt die Bauwerke, die noch stehen */
  standing(): number { let n = 0; for (const s of this.structures.values()) if (s.state !== 'BREACHED') n++; return n; }

  // ---------- Aufräumen ----------

  /**
   * Alles freigeben: Geometrien, Materialien, Texturen und Instanzen der Wurzelgruppe, Requisiten im Instanz-Feld, Kollider, Stege. Geteilte Ressourcen (Toon-Cache,
   * Bausteine, Banner-Texturen) bleiben erhalten, weil sie mit `markShared` gekennzeichnet sind.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    // Die Bewuchs-Kacheln hängen unter `root`: `disposeObject` besucht sie samt ihren Konturen (Kontur-Liste, Instanzpuffer). Sie vorher
    // abzuhängen ließ ihre Konturen in der globalen Liste und den ganzen Inselbaum im Speicher zurück (je Raid rund 1 000 Objekte).
    propField.unregister(this); grassCarpet.unregister(this);
    for (const s of this.structures.values()) propField.unregister(s);
    disposeObject(this.root as Object3D);
    this.chunks = [];
    this.structures.clear();
    this.shipBlockers.length = 0;
    this.piers.length = 0;
    this.walk.blockers.length = 0;
    if (this.walk.pads) this.walk.pads.length = 0;
    this.walk.roofs = undefined;
  }
}

