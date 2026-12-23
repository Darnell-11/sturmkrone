// Landungstruppe in der Welt (6.0, Phase 5.2): lässt die reinen Einheiten aus `landingAi.ts` mit den Figuren der Bord-Crew laufen, treffen, heilen
// und fallen. Die Figuren sind GELIEHEN (`CrewDeck.lend`): wer an Land ist, fehlt an Deck, es entsteht keine zweite Figur (kein Morph, kein
// Speicher). Wege über das `NavGrid` der Insel, Bewegung über `sweepMove`, Klemmen löst `unstick`; niemand blockiert die Spielfigur (die Truppe
// weicht ihr und sich nur weich aus). Schaden an der Crew läuft über die Crew-Regeln: Offiziere werden schwer verwundet, sterben nie.
// Effekte kommen nur aus der vorhandenen Effekt-Schmiede, Kontaktschatten aus dem Instanz-Netz der Crew – kein neues Shader-Programm.
import { Color, type Scene, type Vector3 } from 'three';
import { NavAgent, unstick, type NavGrid } from '../ai/navGrid';
import { audio } from '../audio/audio';
import type { AllyTarget } from '../combat/allyTarget';
import type { CombatSystem } from '../combat/combat';
import { makeSweepResult, sweepMove, type SweepGround } from '../combat/sweep';
import { zoneContains } from '../combat/zones';
import type { CrewDeck, LentFigure } from '../crew/crewDeck';
import { CrewShadows, CREW_SHADOW } from '../crew/crewShadows';
import { RAIL_ARCHETYPES } from '../crew/crewData';
import { grantXpTo, hurtOfficer, hurtSailor, officerOf } from '../crew/crewRules';
import type { CrewRoster } from '../crew/crewTypes';
import type { Enemy } from '../entities/enemy';
import type { TroopSquad } from '../entities/troops/squad';
import { enemyWeapons } from '../entities/character/weapons';
import { bd, bo, bu, type AnimeVfxForge } from '../graphics/animeVfxForge';
import { cameraNearFade } from '../graphics/cameraRig';
import type { EntityId } from '../sim/entityId';
import { basicHit, LAND, LAND_ROLES, LAND_SKILLS, LAND_XP, landHurt, landPlan, rejoinIndex, skillHit, type LandMode, type LandUnitPlan } from './landingRules';
import { healAmount, landUp, newLandUnit, PACE_SPEED, stepLanding, type LandAct, type LandActKind, type LandFoe, type LandLeader, type LandSense, type LandUnit } from './landingAi';

export interface LandingHost {
  scene: Scene;
  combat: CombatSystem;
  ground: SweepGround;
  nav(): NavGrid | null;
  deck(): CrewDeck | null;
  roster(): CrewRoster | null;
  /** Schiffsklasse (Posten der Offiziere) und Spielzeit */
  tier(): number;
  time(): number;
  /** Talent „Entern“ (0,2 = +20 % Enter- und Landkraft) */
  boarding(): number;
  /** Mitspieler an Land samt eigenem Platz (0 = Anführer) */
  party(): { players: number; index: number };
  /** Spielfigur an Land; null = nicht an Land */
  leader(): { entityId: EntityId; x: number; y: number; z: number; yaw: number; hp: number; maxHp: number; ill: boolean } | null;
  healLeader(frac: number): void;
  /** Fesseln, Gift und Brand von der Spielfigur nehmen */
  cleanseLeader(): void;
  vfx(): AnimeVfxForge;
  camera(): Vector3;
  message(text: string): void;
  /** Verwundet, geheilt, Erfahrung: der Spielstand der Crew hat sich geändert */
  changed(): void;
}

/** Anzeige einer Figur (Gruppenleiste im Raid) */
export interface LandView { name: string; role: string; hpK: number; state: LandUnit['state']; rarity: LandUnitPlan['rarity']; kind: LandUnitPlan['kind'] }

const NAV_R = 0.38;
/** Nahblende der Truppe (m): Abstand zur Linse, Breite der freien Blicklinie zum Kapitän */
const FADE = { start: 2.5, end: 1.25, line: 0.75, lineK: 0.8 } as const;
const HIT_AT: Record<LandActKind, number> = { grund: 0.24, spott: 0.2, schildstoss: 0.26, verband: 0.45, laeuterung: 0.5, salve: 0.12, sprengkugel: 0.45, lanze: 0.3, elementsturm: 0.5, panzerbrecher: 0.36, wirbel: 0.28 };
const CLIPS: Record<LandActKind, readonly string[]> = {
  grund: ['Melee_1H_Attack_Slice_Diagonal', 'Melee_1H_Attack_Slice_Horizontal', 'Melee_1H_Attack_Stab'],
  spott: ['Cheering'], schildstoss: ['Melee_Block_Attack'], verband: ['Ranged_Magic_Raise'], laeuterung: ['Ranged_Magic_Raise'],
  salve: ['Ranged_2H_Shoot'], sprengkugel: ['Throw'], lanze: ['Ranged_Magic_Shoot'], elementsturm: ['Ranged_Magic_Raise'],
  panzerbrecher: ['Melee_1H_Attack_Chop'], wirbel: ['Melee_2H_Attack_Spin'],
};
const TAUNTS = ['Zu mir, ihr Hunde!', 'Hierher! Mein Schild hält mehr aus als ihr!', 'Lasst die anderen in Ruhe und kommt her!', 'Ist das alles, was die Festung zu bieten hat?'] as const;
const GOLD = new Color('#FFD27A'), STEEL = new Color('#DCE6F0'), HEAL = new Color('#9CF0B4'), SMOKE = new Color('#8d8a86'), SAND = new Color('#b9a888');
const _c = new Color(), _d = new Color();
const _out = { x: 0, z: 0 };
const _steer = { x: 0, z: 0 };
const _sw = makeSweepResult();
/** Sprung über den Bootsrand: freier Fall aus dieser Höhe (m) in dieser Zeit (s) */
const HOP = { h: 0.9, s: 0.43 } as const;
const HIT = { poise: 10, knock: 1.4, heavy: false, ranged: false, breakGuard: false, num: false, src: '' as EntityId };

/** Eine Figur der Truppe: Einheit (Regeln), geliehene Figur (Bild) und Ziel für Gegner */
class LandFigure implements AllyTarget {
  readonly entityId: EntityId;
  readonly radius = 0.42;
  readonly taunt: boolean;
  readonly agent = new NavAgent();
  fig: LentFigure | null = null;
  clip = '';
  /** laufender Einmal-Clip (s) */
  onceT = 0;
  vel = 0; vx = 0; vz = 0;
  acc = 0;
  /** ausstehender Treffer einer Handlung */
  hitT = -1; hitAct: LandActKind = 'grund'; hitTarget: string | null = null; hitX = 0; hitZ = 0; shots = 0;
  /** Sprung aus dem Beiboot */
  hopT = 0;
  /** weit abgehängt (s), Zeit ohne Fortschritt */
  farT = 0;
  hurtT = 0;
  /** Nahblende: Leute dicht vor der Kamera oder genau in der Blicklinie zum Kapitän verdecken nie das Bild */
  fade = 0;
  gone = false;
  constructor(readonly u: LandUnit, private readonly party: LandingParty) {
    this.entityId = u.entityId as EntityId;
    this.taunt = u.role === 'tank';
  }
  get x() { return this.u.x; } get y() { return this.u.y; } get z() { return this.u.z; }
  get alive() { return !!this.fig && this.hopT <= 0 && landUp(this.u); }
  get label() { return this.u.name; }
  receive(dmg: number, dx: number, dz: number) { this.party.hurt(this, dmg, dx, dz); }
  heal(frac: number) { if (landUp(this.u)) this.party.heal(this, this.u.maxHp * frac); }
}

export class LandingParty {
  readonly units: LandUnit[] = [];
  private readonly figs: LandFigure[] = [];
  private readonly foes: LandFoe[] = [];
  private readonly refs: (Enemy | TroopSquad)[] = [];
  private foeN = 0;
  private senseT = 0;
  /** Kampfruf des Spotts: höchstens alle 40 s eine Zeile, reihum */
  private tauntT = 0; private taunts = 0;
  private spawnT = 0;
  private xpT = 0; private xp = 0;
  private readonly lead: LandLeader = { entityId: '', x: 0, z: 0, yaw: 0, alive: false, hpK: 1, ill: false, moving: false };
  private leadY = 0; private leadHp = 1;
  /** Fußspur des Kapitäns (alle 1,6 m): Nachzügler treten außerhalb des Bilds wieder in sie ein */
  private readonly trail = new Float32Array(36);
  private readonly rejoin: { x: number; z: number }[] = [];
  private readonly rejoinP = Array.from({ length: 17 }, () => ({ x: 0, z: 0 }));
  private trailN = 0; private trailI = 0; private trX = NaN; private trZ = NaN;
  private shadows: CrewShadows | null = null;
  private land = { x: 0, y: 0, z: 0 };
  private readonly sense: LandSense;
  /** Zähler (Prüfungen, Beutebild): Hiebe, Fähigkeiten, Heilungen, Verwundete, Nachrücken, Klemmen */
  readonly stats = { hits: 0, skills: 0, heals: 0, healed: 0, downs: 0, kills: 0, dmg: 0, caughtUp: 0, unstuck: 0, wedged: 0, interrupts: 0, guards: 0, dodged: 0, steps: 0 };
  /** Namen der schwer Verwundeten und Gefallenen dieses Einsatzes */
  readonly downed: string[] = [];

  constructor(private readonly h: LandingHost) {
    const self = this;
    this.sense = {
      leader: this.lead, foes: this.foes, get foeN() { return self.foeN; },
      danger: (x, z, r, out) => self.danger(x, z, r, out), rnd: Math.random,
    };
  }

  get active(): boolean { return this.figs.length > 0; }
  get standing(): number { let n = 0; for (const u of this.units) if (landUp(u)) n++; return n; }

  /** Die Truppe tritt an (nach dem Landgang der Spielfigur); eine laufende Truppe bleibt. Liefert, wer mitkommt. */
  muster(mode: LandMode | undefined, at: { x: number; y: number; z: number }): readonly LandUnitPlan[] {
    if (this.figs.length) return this.units;
    const r = this.h.roster();
    if (!r) return [];
    const p = this.h.party();
    const plan = landPlan(r, this.h.tier(), this.h.time(), { players: p.players, index: p.index, mode, boarding: this.h.boarding() });
    this.land.x = at.x; this.land.y = at.y; this.land.z = at.z;
    this.trailN = 0; this.trX = NaN;
    plan.forEach((u, i) => {
      const lu = newLandUnit(u, i, at.x, at.y, at.z, 0);
      this.units.push(lu);
      this.figs.push(new LandFigure(lu, this));
    });
    this.spawnT = 0.35;
    return plan;
  }

  /** Zurück an Bord (Rückzug, K.O. des Kapitäns, Ende des Raids): alle Figuren gehen an das Deck zurück */
  recall() {
    for (const f of this.figs) this.drop(f);
    this.figs.length = 0; this.units.length = 0; this.foeN = 0;
    this.refs.length = 0;
    this.shadows?.hide();
    this.flushXp();
  }

  dispose() { this.recall(); this.shadows?.dispose(); this.shadows = null; }

  private drop(f: LandFigure) {
    const al = this.h.combat.allies, i = al.indexOf(f);
    if (i >= 0) al.splice(i, 1);
    if (f.fig) {
      const c = f.fig.char;
      c.setTrail(false);
      c.hold('r', null); c.hold('l', null);
      c.setMood('hafen', 0);
      c.setReady(0);
      c.setNearFade(0); f.fade = 0;
      this.h.deck()?.giveBack(f.u.uid);
      f.fig = null;
    }
    f.gone = true;
  }

  view(): LandView[] {
    return this.figs.map((f) => ({ name: f.u.name, role: f.u.kind === 'matrose' ? 'Enter-Matrose' : LAND_ROLES[f.u.role].label, hpK: Math.max(0, f.u.hp / f.u.maxHp), state: f.u.state, rarity: f.u.rarity, kind: f.u.kind }));
  }

  // ------------------------------------------------------------------ Schaden, Heilung, Erfahrung

  hurt(f: LandFigure, dmg: number, dx: number, dz: number) {
    const u = f.u, r = this.h.roster();
    if (!landUp(u) || !r) return;
    const cost = landHurt(dmg, this.leadHp, u, { boarding: this.h.boarding(), wall: u.wallT > 0 });
    if (cost <= 0) return;
    const c = f.fig?.char;
    if (u.wallT > 0) this.stats.guards++;
    const before = u.hp;
    if (u.kind === 'offizier') {
      const o = officerOf(r, u.uid);
      if (o) { hurtOfficer(r, this.h.tier(), o, cost, this.h.time()); u.hp = o.hp; } else u.hp = Math.max(0, u.hp - cost);
    } else {
      const s = r.sailors.find((q) => q.uid === u.uid);
      if (s) { hurtSailor(r, s, cost); u.hp = s.state === 'gefallen' ? 0 : s.hp; } else u.hp = Math.max(0, u.hp - cost);
    }
    f.vx += dx * 1.6; f.vz += dz * 1.6;
    c?.hitFlash('#FFB0A0', 0.9);
    if (f.hurtT <= 0 && c && f.onceT <= 0) { f.hurtT = 0.9; this.once(f, u.wallT > 0 ? 'Melee_Block_Hit' : 'Hit_A', 1.25); }
    if (before > 0 && u.hp <= 0) this.down(f);
    this.h.changed();
  }

  private down(f: LandFigure) {
    const u = f.u;
    this.stats.downs++;
    this.downed.push(u.name);
    f.hitT = -1;
    u.state = 'kniet'; u.downT = LAND.kneel; u.target = null; u.pace = 0; u.wallT = 0;
    if (f.fig) { f.fig.char.setTrail(false); f.clip = ''; this.once(f, 'Sit_Floor_Down', 1.3); }
    this.h.vfx().burst('dust', u.x, u.y + 0.2, u.z, 6, 1.6, SAND, bu(0.6, 0.6, 0.7, 0.4, 0.4));
    this.h.message(u.kind === 'offizier' ? `${u.name} ist schwer verwundet – das Beiboot bringt die Verletzten an Bord.` : `${u.name} ist gefallen.`);
  }

  heal(f: LandFigure, hp: number) {
    const u = f.u, r = this.h.roster();
    if (!landUp(u) || hp <= 0) return;
    const to = Math.min(u.maxHp, Math.round(u.hp + hp));
    this.stats.healed += to - u.hp;
    u.hp = to;
    if (u.kind === 'offizier') { const o = r && officerOf(r, u.uid); if (o) o.hp = to; }
    else { const s = r?.sailors.find((q) => q.uid === u.uid); if (s) s.hp = to; }
    this.h.changed();
  }

  /** Erfahrung sammeln (gutgeschrieben alle 2 s und am Ende) */
  gainXp(n: number) { this.xp += n; }
  private flushXp() {
    if (this.xp <= 0) return;
    const r = this.h.roster();
    if (r) for (const u of this.units) { if (u.kind !== 'offizier') continue; const o = officerOf(r, u.uid); if (o) grantXpTo(o, this.xp); }
    this.xp = 0;
    this.h.changed();
  }

  // ------------------------------------------------------------------ Schritt (60 Hz)

  update(dt: number) {
    if (!this.figs.length) return;
    const h = this.h, L = h.leader();
    this.stats.steps++;
    if (L) {
      const l = this.lead;
      l.moving = Math.hypot(L.x - l.x, L.z - l.z) > 1.2 * dt;
      l.entityId = L.entityId; l.x = L.x; l.z = L.z; l.yaw = L.yaw; l.alive = L.hp > 0; l.hpK = L.maxHp > 0 ? L.hp / L.maxHp : 0; l.ill = L.ill;
      this.leadY = L.y; this.leadHp = Math.max(1, L.maxHp);
      this.noteTrail(L.x, L.z);
    } else this.lead.alive = false;
    this.arrive(dt);
    this.senseT -= dt; this.tauntT -= dt;
    if (this.senseT <= 0) { this.senseT = 0.1; this.look(); } else this.refresh();
    stepLanding(this.units, this.sense, dt, this.emit);
    const allies = h.combat.allies;
    for (const f of this.figs) {
      if (f.gone) continue;
      if (f.fig && !allies.includes(f)) allies.push(f);
      this.move(f, dt);
      this.act(f, dt);
      this.animate(f, dt);
    }
    // Verwundete sind im Beiboot: Figur zurück an Deck, Platz frei
    for (const f of this.figs) if (f.u.state === 'fort' && !f.gone) this.drop(f);
    this.xpT -= dt;
    if (this.xpT <= 0) { this.xpT = 2; this.flushXp(); }
  }

  private noteTrail(x: number, z: number) {
    const step = Math.hypot(x - this.trX, z - this.trZ);
    if (step < 1.6) return;
    // Sprung an einen anderen Ort (Rettung nach dem K.O.): die alte Spur führt nicht mehr zu ihm
    if (step > 12) this.trailN = 0;
    this.trX = x; this.trZ = z;
    this.trail[this.trailI * 2] = x; this.trail[this.trailI * 2 + 1] = z;
    this.trailI = (this.trailI + 1) % 18;
    this.trailN = Math.min(18, this.trailN + 1);
  }

  /** Einer nach dem anderen springt aus dem Beiboot an Land (alle 0,4 s) */
  private arrive(dt: number) {
    this.spawnT -= dt;
    if (this.spawnT > 0) return;
    const f = this.figs.find((q) => !q.fig && !q.gone);
    if (!f) return;
    const deck = this.h.deck();
    const fig = deck?.lend(f.u.uid) ?? null;
    if (!fig) { this.spawnT = 0.25; return; }
    this.spawnT = 0.4;
    f.fig = fig;
    const u = f.u, nav = this.h.nav();
    // zu beiden Seiten des Kapitäns und leicht voraus: hinter ihm steht die Kamera
    const a = this.lead.yaw + (u.slot % 2 ? 1 : -1) * (1.75 - (u.slot % 3) * 0.32), d = 1.9 + (u.slot % 3) * 0.8;
    let x = this.land.x + Math.sin(a) * d, z = this.land.z + Math.cos(a) * d;
    if (nav) { nav.snap(x, z, NAV_R, _out); if (Math.hypot(_out.x - x, _out.z - z) < 6) { x = _out.x; z = _out.z; } }
    u.x = x; u.z = z; u.yaw = this.lead.yaw;
    const gy = this.h.ground.height(x, z, this.land.y);
    u.y = Number.isFinite(gy) ? gy : this.land.y;
    f.hopT = HOP.s;
    const c = fig.char;
    c.unplace();
    c.stepVol = 0.24;
    c.enableFx();
    c.setDissolve(0);
    this.arm(f);
    c.setGround((gx, gz, y) => this.h.ground.height(gx, gz, y));
    c.holder.visible = true;
    // schon im Flug (der volle Sprung-Clip holt erst am Boden aus: die Figur stand dabei sichtbar in der Luft)
    c.playClip('Jump_Idle', { loop: true, fade: 0, restart: true });
    f.clip = 'once'; f.onceT = HOP.s + 0.05;
    c.place(u.x, u.y + HOP.h, u.z, u.yaw);
  }

  /** Waffen nach Rolle (vorhandene Modelle der Gegner-Rüstkammer) */
  private arm(f: LandFigure) {
    const c = f.fig!.char, role = f.u.role;
    if (role === 'tank') { const w = enemyWeapons('schild'); c.hold('r', w.right); c.hold('l', w.left); }
    else if (role === 'klinge') { const w = enemyWeapons('saebel'); c.hold('r', w.right); c.hold('l', null); }
    else if (role === 'schuetze') { const w = enemyWeapons('muskete'); c.hold('r', w.right); c.hold('l', null); }
    else { c.hold('r', null); c.hold('l', null); }
  }

  // ------------------------------------------------------------------ Wahrnehmung

  private readonly byId = new Map<string, number>();
  private look() {
    const cb = this.h.combat, L = this.lead;
    let n = 0;
    const put = (o: Enemy | TroopSquad, id: string, rank: 1 | 2 | 3, hpK: number, r: number) => {
      const f = this.foes[n] ??= { id: '', x: 0, z: 0, r: 0, rank: 1, hpK: 1, casting: false, shield: false, on: null, ranged: false, high: false };
      f.id = id; f.x = o.x; f.z = o.z; f.r = r; f.rank = rank; f.hpK = hpK;
      this.refs[n] = o;
      this.byId.set(id, n);
      n++;
      return f;
    };
    this.byId.clear();
    for (const e of cb.enemies) {
      if (!e.alive || n >= 40 || Math.hypot(e.x - L.x, e.z - L.z) > LAND.leash + 8) continue;
      const d = e.def, f = put(e, e.entityId, d.boss || d.raid === 'boss' ? 3 : d.raid === 'captain' || d.elite ? 2 : 1, e.hp / e.maxHp, e.radius);
      f.casting = e.state === 'windup' || e.swinging;
      f.shield = e.guardT > 0 || !!d.frontBlock;
      f.on = cb.targetIdOf(e);
      f.high = !!e.perch;
      f.ranged = f.high || d.attacks.some((a) => !!a.projectile);
    }
    for (const q of cb.mass) {
      if (!q.alive || n >= 40 || Math.hypot(q.x - L.x, q.z - L.z) > LAND.leash + 8) continue;
      const f = put(q, q.squadId, 1, q.heads / q.maxHeads, q.radius);
      f.casting = false; f.shield = false; f.on = null; f.high = false; f.ranged = q.typ === 'musketier';
    }
    this.foeN = n;
    this.refs.length = n;
  }
  /** Zwischen zwei Blicken: Lage und Zustand der bekannten Gegner nachführen (Gefallene fallen heraus) */
  private refresh() {
    let bad = false;
    for (let i = 0; i < this.foeN; i++) {
      const o = this.refs[i], f = this.foes[i];
      if (!o.alive) { bad = true; continue; }
      f.x = o.x; f.z = o.z;
      if (!('squadId' in o)) f.casting = o.state === 'windup' || o.swinging;
    }
    if (bad) this.look();
  }
  private foeRef(id: string | null): Enemy | TroopSquad | null {
    const i = id ? this.byId.get(id) : undefined;
    return i !== undefined && i < this.foeN && this.refs[i].alive ? this.refs[i] : null;
  }

  /** Warnflächen der Gegner: Restzeit der nächsten Fläche über dem Punkt und der nächste freie, begehbare Punkt daneben */
  private danger(x: number, z: number, r: number, out: { x: number; z: number }): number {
    const zs = this.h.combat.zones.zones;
    let hit: (typeof zs)[number] | null = null;
    for (const q of zs) if (q.dmg > 0 && zoneContains(q, x, z, r) && (!hit || q.t < hit.t)) hit = q;
    if (!hit) return -1;
    const nav = this.h.nav();
    const base = Math.atan2(x - hit.x, z - hit.z);
    for (const d of DODGE_D) for (const da of DODGE_A) {
      const a = base + da, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      let ok = true;
      for (const q of zs) if (q.dmg > 0 && zoneContains(q, px, pz, r + 0.3)) { ok = false; break; }
      if (!ok || (nav && !nav.lineClear(x, z, px, pz, NAV_R))) continue;
      out.x = px; out.z = pz;
      return hit.t;
    }
    out.x = x + Math.sin(base) * 6; out.z = z + Math.cos(base) * 6;
    return hit.t;
  }

  // ------------------------------------------------------------------ Bewegung

  private move(f: LandFigure, dt: number) {
    const u = f.u, h = this.h;
    if (!f.fig) return;
    if (f.hopT > 0) { f.hopT -= dt; if (f.hopT <= 0) { f.fig.char.land(3); f.fig.char.playClip('Jump_Land', { loop: false, fade: 0.06, speed: 1.3, restart: true }); f.clip = 'once'; f.onceT = 0.26; f.vel = 0; } return; }
    const nav = h.nav();
    let mx = 0, mz = 0;
    const want = f.onceT > 0 && u.state !== 'weichen' && f.hitT >= 0 ? 0 : PACE_SPEED[u.pace];
    if (want > 0) {
      const rest = f.agent.steer(nav, u.x, u.z, u.wantX, u.wantZ, NAV_R, dt, _steer);
      const k = Math.min(1, rest / 0.8);
      f.vel += (want * k - f.vel) * Math.min(1, dt * 9);
      if (rest > 0.12) { mx = _steer.x * f.vel; mz = _steer.z * f.vel; }
      if (f.agent.wedged) {
        this.stats.wedged++;
        const q = unstick(h.ground, u.x, u.z, u.wantX, u.wantZ, NAV_R, u.y, _out);
        if (q) { u.x = q.x; u.z = q.z; this.stats.unstuck++; }
        f.agent.clearWedge();
      }
    } else f.vel += (0 - f.vel) * Math.min(1, dt * 12);
    // weiche Trennung: untereinander und vom Kapitän (die Spielfigur wird nie geschoben oder aufgehalten)
    if (landUp(u)) {
      for (const o of this.figs) {
        if (o === f || !o.fig || !landUp(o.u)) continue;
        const dx = u.x - o.u.x, dz = u.z - o.u.z, d = Math.hypot(dx, dz);
        if (d < 0.95) { const q = d > 0.01 ? (0.95 - d) * 3.2 / d : 1; mx += (d > 0.01 ? dx : (u.slot % 2 ? 1 : -1)) * q; mz += dz * q; }
      }
      const dx = u.x - this.lead.x, dz = u.z - this.lead.z, d = Math.hypot(dx, dz);
      if (d < 0.9 && Math.abs(u.y - this.leadY) < 2) { const q = d > 0.01 ? (0.9 - d) * 5 / d : 1; mx += (d > 0.01 ? dx : 1) * q; mz += dz * q; }
    }
    mx += f.vx; mz += f.vz;
    f.vx *= Math.pow(0.02, dt); f.vz *= Math.pow(0.02, dt);
    const px = u.x, pz = u.z;
    BODY.x = u.x; BODY.y = u.y; BODY.z = u.z;
    sweepMove(BODY, mx * dt, mz * dt, h.ground, false, _sw);
    u.x = BODY.x; u.z = BODY.z;
    const gy = h.ground.height(u.x, u.z, u.y);
    if (Number.isFinite(gy)) u.y += (gy - u.y) * Math.min(1, dt * 14);
    // Blick: im Lauf voraus, sonst zum Ziel
    const run = Math.hypot(u.x - px, u.z - pz) / Math.max(dt, 1e-4);
    const wantYaw = run > 1.4 && f.onceT <= 0 ? Math.atan2(u.x - px, u.z - pz) : Math.atan2(u.lookX - u.x, u.lookZ - u.z);
    if (u.state !== 'kniet') u.yaw += Math.atan2(Math.sin(wantYaw - u.yaw), Math.cos(wantYaw - u.yaw)) * Math.min(1, dt * 9);
    this.catchUp(f, dt);
  }

  /** Abgehängt (Klippe, verschlossener Weg): nach 4 s tritt die Figur außerhalb des Bilds in die Fußspur des Kapitäns ein */
  private catchUp(f: LandFigure, dt: number) {
    const u = f.u, L = this.lead;
    if (!L.alive || !landUp(u)) { f.farT = 0; return; }
    const d = Math.hypot(u.x - L.x, u.z - L.z);
    f.farT = d > 24 ? f.farT + dt : 0;
    if (f.farT < 4 && d < 60) return;
    const T = this.rejoin;
    T.length = 0;
    for (let i = 4; i <= Math.min(this.trailN, 16); i++) { const k = ((this.trailI - i) % 18 + 18) % 18, p = this.rejoinP[i]; p.x = this.trail[k * 2]; p.z = this.trail[k * 2 + 1]; T.push(p); }
    // hinter der Kamera (aus Sicht des Kapitäns): niemand erscheint im Bild
    const at = rejoinIndex(T, L, this.h.camera(), d >= 60);
    if (at < 0 && d < 60) { f.farT = 3; return; }
    let x: number, z: number;
    if (at >= 0) { x = T[at].x; z = T[at].z; } else {
      // keine Spur in seiner Nähe (Rettung an anderer Stelle): hinter seinem Rücken, außerhalb des Bilds
      const a = L.yaw + Math.PI + (u.slot % 2 ? 1 : -1) * (0.15 + (u.slot >> 1) * 0.22);
      x = L.x + Math.sin(a) * 6.5; z = L.z + Math.cos(a) * 6.5;
      const nav = this.h.nav();
      if (nav) { nav.snap(x, z, NAV_R, _out); if (Math.hypot(_out.x - x, _out.z - z) < 6) { x = _out.x; z = _out.z; } else { x = L.x; z = L.z; } }
    }
    u.x = x; u.z = z;
    const gy = this.h.ground.height(x, z, this.leadY);
    u.y = Number.isFinite(gy) ? gy : this.leadY;
    f.agent.reset(); f.agent.clearWedge();
    f.farT = 0;
    this.stats.caughtUp++;
  }

  // ------------------------------------------------------------------ Handlungen

  private readonly emit = (a: LandAct) => {
    const f = this.figs.find((q) => q.u === a.unit);
    if (!f?.fig || f.hopT > 0) return;
    const c = CLIPS[a.act];
    let clip = c[(this.stats.hits + a.unit.slot) % c.length];
    if (a.act === 'grund') {
      if (a.unit.role === 'schuetze') clip = 'Ranged_2H_Shoot';
      else if (a.unit.role === 'element' || a.unit.role === 'heiler') clip = 'Ranged_Magic_Shoot';
      this.stats.hits++;
    } else this.stats.skills++;
    f.clip = 'once';
    this.once(f, clip, a.act === 'grund' ? 1.3 : 1.15);
    f.hitT = HIT_AT[a.act]; f.hitAct = a.act; f.hitTarget = a.target; f.hitX = a.x; f.hitZ = a.z;
    f.shots = a.act === 'salve' ? 3 : 1;
    if (LAND_ROLES[a.unit.role].reach < 5) f.fig.char.setTrail(true, a.act === 'grund' ? '#DCE6F0' : '#FFD27A');
  };

  private once(f: LandFigure, clip: string, speed: number) {
    const c = f.fig?.char;
    if (!c) return;
    const a = c.playClip(clip, { loop: false, fade: 0.1, speed, restart: true });
    f.clip = 'once';
    f.onceT = a ? Math.min(1.5, (a.getClip().duration / speed) * 0.88) : 0.4;
  }

  private act(f: LandFigure, dt: number) {
    f.hurtT -= dt;
    if (f.hitT < 0) return;
    f.hitT -= dt;
    if (f.hitT > 0) return;
    this.strike(f);
    if (--f.shots > 0) f.hitT = 0.16; else f.hitT = -1;
  }

  private strike(f: LandFigure) {
    const u = f.u, h = this.h, cb = h.combat, v = h.vfx(), A = RAIL_ARCHETYPES[u.archetype];
    if (!landUp(u) || !f.fig) return;
    const id = f.hitAct, ref = this.foeRef(f.hitTarget);
    const at = { x: u.x, y: u.y + 1.2, z: u.z };
    const def = id === 'grund' ? null : LAND_SKILLS[id];
    const dmg = id === 'grund' ? basicHit(u, cb.atk, cb.critChance) : skillHit(u, id, cb.atk, cb.critChance);
    HIT.src = f.entityId; HIT.ranged = LAND_ROLES[u.role].reach > 5; HIT.num = !!def;
    HIT.poise = def ? def.poise : 8; HIT.heavy = !!def && def.poise >= 20; HIT.knock = HIT.heavy ? 3.4 : 1.2; HIT.breakGuard = id === 'schildstoss' || id === 'panzerbrecher';
    const tx = ref ? ref.x : f.hitX, tz = ref ? ref.z : f.hitZ, ty = ref ? ref.y + 1.1 : h.ground.height(tx, tz, u.y) + 1;
    const dx = tx - u.x, dz = tz - u.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
    const mx = u.x + ux * 0.8, mz = u.z + uz * 0.8, my = u.y + 1.35;
    switch (id) {
      case 'grund':
        if (!ref) return;
        if (u.role === 'schuetze') { this.muzzle(v, mx, my, mz, ux, uz); v.bolt(mx, my, mz, tx, ty, tz, GOLD, 0.03, 0.1, bo(1, 0, 0)); audio.play('musket', 0.32, at); this.impact(v, tx, ty, tz, ux, uz, GOLD, false); }
        else if (u.role === 'element' || u.role === 'heiler') { const c = u.role === 'heiler' ? HEAL : _c.set(A.core); v.bolt(mx, my, mz, tx, ty, tz, c, 0.06, 0.2, bo(2, 0, 0.1)); audio.play('whoosh', 0.3, at); this.impact(v, tx, ty, tz, ux, uz, _d.set(A.spark), false); }
        else { if (dl > LAND_ROLES[u.role].reach + 1.6) return; audio.play('swing', 0.28, at); this.impact(v, tx - ux * 0.35, ty, tz - uz * 0.35, ux, uz, STEEL, false); }
        this.deal(ref, dmg, ux, uz);
        break;
      case 'spott': {
        v.pressureRing(u.x, u.y + 0.08, u.z, 0, false, def!.r, GOLD, 0.6);
        v.auraSwirl(u.x, u.y + 0.1, u.z, GOLD, GOLD, 1, 0.6);
        audio.play('horn', 0.16, at); audio.play('heavy', 0.3, at);
        for (let i = 0; i < this.foeN; i++) {
          const o = this.refs[i];
          if (!('squadId' in o) && o.alive && Math.hypot(o.x - u.x, o.z - u.z) < def!.r) cb.tauntTo(o, f, 4);
        }
        if (this.tauntT <= 0) { this.tauntT = 40; h.message(`${u.name}: „${TAUNTS[this.taunts++ % TAUNTS.length]}“`); }
        break;
      }
      case 'schildstoss': case 'panzerbrecher': {
        if (!ref || dl > def!.reach + 2) return;
        const col = id === 'schildstoss' ? STEEL : GOLD;
        const busy = !('squadId' in ref) && (ref.state === 'windup' || ref.swinging || ref.guardT > 0);
        v.pressureRing(tx - ux * 0.3, ty, tz - uz * 0.3, Math.atan2(ux, uz), true, 1.5, col, 0.32);
        this.impact(v, tx - ux * 0.3, ty, tz - uz * 0.3, ux, uz, col, true);
        audio.play(id === 'schildstoss' ? 'clang' : 'heavy', 0.55, at);
        const res = this.deal(ref, dmg, ux, uz);
        // Unterbrechen: gewöhnliche Gegner und Hauptmänner brechen ihren Angriff ab; Endbosse nur über ihre Haltungsleiste
        if (busy && res !== 'kill' && !('squadId' in ref) && !ref.def.boss) { ref.clashed(cb, ux, uz); this.stats.interrupts++; }
        break;
      }
      case 'wirbel': {
        v.slash(u.x, u.y + 1.05, u.z, u.yaw, -0.15, 0.1, def!.r, STEEL, _d.set('#1a1410'), {});
        v.burst('dust', u.x, u.y + 0.15, u.z, 10, 4.5, SAND, bu(0.8, 0.7, 0.6, 0.6, 1));
        audio.play('swing', 0.5, at); audio.play('heavy', 0.3, at);
        this.area(u.x, u.z, def!.r, dmg);
        break;
      }
      case 'salve':
        if (!ref) return;
        this.muzzle(v, mx, my, mz, ux, uz);
        v.bolt(mx, my, mz, tx, ty, tz, GOLD, 0.045, 0.14, bo(1, 0, 0));
        audio.play('musket', 0.45, at);
        this.impact(v, tx, ty, tz, ux, uz, GOLD, false);
        HIT.num = f.shots === 1;
        this.deal(ref, dmg / 3, ux, uz);
        break;
      case 'sprengkugel': {
        const g = h.ground.height(tx, tz, u.y);
        const y = Number.isFinite(g) ? g : u.y;
        v.surfaceHit(tx, y, tz, def!.r, _c.set('#FF9A4A'), 1);
        v.burst('ember', tx, y + 0.5, tz, 18, 7, _c.set('#FFB25A'), bu(4, 0.5, 0.9, 0.5, 5));
        v.burst('smoke', tx, y + 0.6, tz, 6, 2, SMOKE, bu(1.6, 1.9, 1.5, 0.8, -0.4));
        audio.play('boom', 0.5, { x: tx, y, z: tz });
        this.area(tx, tz, def!.r, dmg);
        break;
      }
      case 'lanze': {
        const core = _c.set(A.core), len = def!.reach;
        v.bolt(mx, my, mz, u.x + ux * len, my - 0.2, u.z + uz * len, core, 0.12, 0.32, bo(3, 1, 0.08));
        v.burst('spark', mx, my, mz, 8, 9, _d.set(A.spark), bd(ux, 0.02, uz, 0.9, 0.2, 0.5, 0.4));
        audio.play('whipCrack', 0.3, at);
        for (let i = 0; i < this.foeN; i++) {
          const o = this.refs[i];
          if (!o.alive) continue;
          const rx = o.x - u.x, rz = o.z - u.z, along = rx * ux + rz * uz, side = Math.abs(rx * uz - rz * ux);
          if (along > 0 && along < len + 1 && side < def!.r * 0.5 + this.foes[i].r) { this.impact(v, o.x, o.y + 1.1, o.z, ux, uz, _d.set(A.spark), false); this.deal(o, dmg, ux, uz); }
        }
        break;
      }
      case 'elementsturm': this.storm(u, tx, tz, def!.r, dmg); break;
      case 'verband': {
        const t = this.figs.find((q) => q.entityId === f.hitTarget) ?? null;
        const hx = t ? t.u.x : this.lead.x, hz = t ? t.u.z : this.lead.z, hy = t ? t.u.y : this.leadY;
        const k = u.share / Math.max(0.01, 0.22 * LAND_ROLES.heiler.dps);
        if (t) this.heal(t, healAmount('verband', t.u, k)); else if (this.lead.alive) h.healLeader(healAmount('verband', null, k));
        v.bolt(mx, my, mz, hx, hy + 1.2, hz, HEAL, 0.05, 0.3, bo(3, 0, 0.12));
        this.healFx(v, hx, hy, hz, 1.3);
        audio.play('choirBell', 0.22, { x: hx, y: hy + 1, z: hz });
        this.stats.heals++;
        break;
      }
      case 'laeuterung': {
        const k = u.share / Math.max(0.01, 0.22 * LAND_ROLES.heiler.dps);
        v.pressureRing(this.lead.x, this.leadY + 0.08, this.lead.z, 0, false, def!.r, HEAL, 0.9);
        v.spiral(this.lead.x, this.leadY + 0.1, this.lead.z, 1.2, 2.6, HEAL, 0.9, 3, 5);
        if (this.lead.alive && Math.hypot(u.x - this.lead.x, u.z - this.lead.z) < def!.reach + 4) { h.healLeader(healAmount('laeuterung', null, k)); h.cleanseLeader(); }
        for (const q of this.figs) if (q.fig && landUp(q.u) && Math.hypot(q.u.x - this.lead.x, q.u.z - this.lead.z) < def!.r) { this.heal(q, healAmount('laeuterung', q.u, k)); this.healFx(v, q.u.x, q.u.y, q.u.z, 0.8); }
        audio.play('choirBell', 0.4, at);
        this.stats.heals++;
        break;
      }
    }
  }

  /** Elementarsturm: Bild und Klang nach dem Element des Meisters */
  private storm(u: LandUnit, x: number, z: number, r: number, dmg: number) {
    const h = this.h, v = h.vfx(), A = RAIL_ARCHETYPES[u.archetype], core = _c.set(A.core).clone(), spark = _d.set(A.spark).clone();
    const g = h.ground.height(x, z, u.y), y = Number.isFinite(g) ? g : u.y, at = { x, y: y + 1, z };
    v.pressureRing(x, y + 0.1, z, 0, false, r, core, 0.55);
    switch (u.archetype) {
      case 'inferno': v.funnel(x, y, z, 6.5, r * 0.5, core, v.inkOf(core).clone(), 0.9); v.burst('ember', x, y + 0.6, z, 26, 6, spark, bu(5, 0.55, 1.1, r * 0.5, 2)); v.burst('smoke', x, y + 2, z, 6, 1.6, SMOKE, bu(2.2, 2.2, 1.6, r * 0.4, -0.6)); audio.play('fireRoar', 0.5, at); break;
      case 'sturm': for (let i = 0; i < 4; i++) { const a = i * 1.7 + u.slot, q = r * 0.6 * ((i % 2) * 0.6 + 0.3); v.bolt(x + Math.sin(a) * q, y + 14, z + Math.cos(a) * q, x + Math.sin(a) * q, y, z + Math.cos(a) * q, core, 0.14, 0.34, bo(4, 2, 0.16)); } v.burst('spark', x, y + 0.4, z, 24, 9, spark, bu(3, 0.6, 0.6, r * 0.5, 4)); audio.play('thunderClap', 0.45, at); break;
      case 'geister': v.surfaceHit(x, y, z, r * 0.7, core, 0.9); v.burst('ice', x, y + 0.5, z, 30, 6, spark, bu(4, 0.9, 1.1, r * 0.5, 8)); v.burst('mist', x, y + 0.4, z, 8, 2, core, bu(0.6, 2, 1.4, r * 0.5, -0.1)); audio.play('iceShatter', 0.5, at); break;
      case 'blut': for (let i = 0; i < 5; i++) v.slash(x, y + 0.9 + i * 0.12, z, i * 1.25, -0.5 + (i % 3) * 0.4, 0.3, r * 0.75, core, v.inkOf(core), {}); v.burst('spark', x, y + 1, z, 20, 7, core, bu(1.5, 0.8, 0.6, 0.6, 2)); audio.play('bladeWave', 0.5, at); break;
      default: v.spiral(x, y, z, r * 0.5, 5, core, 0.9, 4, 6); v.burst('spark', x, y + 1, z, 24, 5, spark, bu(3.5, 0.7, 0.9, r * 0.4, -1)); audio.play('sunChoir', 0.4, at);
    }
    this.area(x, z, r, dmg);
  }

  private area(x: number, z: number, r: number, dmg: number) {
    for (let i = 0; i < this.foeN; i++) {
      const o = this.refs[i];
      if (!o.alive) continue;
      const dx = o.x - x, dz = o.z - z, d = Math.hypot(dx, dz);
      if (d < r + this.foes[i].r) this.deal(o, dmg, dx / (d || 1), dz / (d || 1));
    }
  }

  private deal(o: Enemy | TroopSquad, dmg: number, dx: number, dz: number) {
    const res = this.h.combat.landHit(o, dmg, dx, dz, HIT);
    if (res !== 'blocked') this.stats.dmg += dmg;
    if (res === 'kill') { this.stats.kills++; this.gainXp('squadId' in o ? LAND_XP.foe * 3 : o.def.raid ? LAND_XP.captain : LAND_XP.foe); }
    return res;
  }

  private muzzle(v: AnimeVfxForge, x: number, y: number, z: number, ux: number, uz: number) {
    v.burst('spark', x, y, z, 7, 11, GOLD, bd(ux, 0.03, uz, 0.92, 0.2, 0.5, 0.16));
    v.burst('smoke', x + ux * 0.4, y + 0.05, z + uz * 0.4, 2, 1.3, SMOKE, bd(ux, 0.25, uz, 0.6, 0.5, 0.9, 1.1));
  }
  private impact(v: AnimeVfxForge, x: number, y: number, z: number, ux: number, uz: number, col: Color, heavy: boolean) {
    v.burst('spark', x, y, z, heavy ? 16 : 6, heavy ? 8 : 5, col, bd(-ux, 0.25, -uz, 0.35, 0.8, heavy ? 0.6 : 0.4, 0.28));
  }
  private healFx(v: AnimeVfxForge, x: number, y: number, z: number, k: number) {
    v.pressureRing(x, y + 0.06, z, 0, false, 1.5 * k, HEAL, 0.6);
    v.spiral(x, y + 0.05, z, 0.7 * k, 1.9, HEAL, 0.75, 2, 5);
    v.burst('spark', x, y + 0.4, z, 8, 1.2, HEAL, bu(2.2, 0.4, 0.9, 0.5, -1.2));
  }

  // ------------------------------------------------------------------ Bild

  private animate(f: LandFigure, dt: number) {
    const u = f.u, c = f.fig?.char;
    if (!c) return;
    if (f.onceT > 0) {
      f.onceT -= dt;
      if (f.onceT <= 0) { f.clip = ''; c.setTrail(false); }
    }
    // Ausweichen bricht die Handlung ab (sichtbarer Sprint aus der Fläche)
    if (u.state === 'weichen' && f.onceT > 0 && f.hitT < 0) { f.onceT = 0; f.clip = ''; this.stats.dodged++; }
    if (f.onceT <= 0) {
      const moving = f.vel > 0.35 && u.pace > 0;
      const want = u.state === 'kniet' ? 'Sit_Floor_Idle' : moving ? 'run' : u.state === 'kampf' ? (u.role === 'tank' ? 'Melee_Blocking' : u.role === 'schuetze' ? 'Ranged_2H_Aiming' : 'Idle_B') : 'Idle_A';
      if (want !== f.clip) {
        f.clip = want;
        if (want === 'run') c.play('walk', { fade: 0.16 });
        else if (!c.playClip(want, { loop: true, fade: 0.22 })) c.playClip('Idle_B', { loop: true, fade: 0.22 });
      }
    }
    const fall = 1 - f.hopT / HOP.s, hop = f.hopT > 0 ? HOP.h * (1 - fall * fall) : 0;
    c.place(u.x, u.y + hop, u.z, u.yaw);
    if (u.state === 'kampf') c.lookAt(u.lookX, u.y + 1.5, u.lookZ); else if (u.state === 'folgen' && u.pace === 0) c.lookAt(null); else c.lookAt(u.x + Math.sin(u.yaw) * 3, u.y + 1.5, u.z + Math.cos(u.yaw) * 3);
    c.setReady(u.state === 'kampf' ? 1 : 0);
    // Animation nach Abstand zur Kamera (nah jedes Bild, dann 30 bzw. 15 Hz)
    const cam = this.h.camera(), d = Math.hypot(u.x - cam.x, u.z - cam.z);
    f.acc += dt;
    if (f.acc >= (d < 22 ? 0 : d < 45 ? 1 / 30 : 1 / 15)) { c.update(f.acc); f.acc = 0; }
    const want = d < 9 ? this.hides(u.x, u.y, u.z, cam) : 0;
    f.fade += (want - f.fade) * Math.min(1, dt * (want > f.fade ? 14 : 7));
    if (f.fade < 0.01) f.fade = 0;
    c.setNearFade(f.fade);
  }

  /** Wie stark eine Figur weichen muss (0 … 1): dicht vor der Linse ganz, in der Blicklinie zum Kapitän so weit, dass er zu sehen bleibt */
  private hides(x: number, y: number, z: number, cam: Vector3): number {
    const dy = cam.y - Math.min(Math.max(cam.y, y), y + 1.85);
    const near = cameraNearFade(Math.hypot(x - cam.x, dy, z - cam.z), FADE.start, FADE.end);
    const L = this.lead, lx = L.x - cam.x, lz = L.z - cam.z, len = Math.hypot(lx, lz);
    if (!L.alive || len < 1 || len > 9) return near;
    const t = ((x - cam.x) * lx + (z - cam.z) * lz) / len;
    if (t <= 0 || t >= len - 0.7) return near;
    const off = Math.abs((x - cam.x) * lz - (z - cam.z) * lx) / len;
    // Blickhöhe an dieser Stelle: über dem Kopf der Figur verdeckt sie nichts
    const sight = cam.y + (this.leadY + 1.2 - cam.y) * (t / len);
    if (sight > y + 1.95) return near;
    return Math.max(near, cameraNearFade(off, FADE.line, FADE.line * 0.45) * FADE.lineK);
  }

  /** Je Bild: Kontaktschatten unter den Füßen (Lage zwischen den Logikschritten) */
  render() {
    if (!this.figs.length) return;
    const cam = this.h.camera(), S = this.shadows ??= new CrewShadows(this.h.scene);
    S.begin();
    for (const f of this.figs) {
      if (!f.fig || f.gone) continue;
      const p = f.fig.char.holder.position, d = p.distanceTo(cam);
      if (d > CREW_SHADOW.fadeTo) continue;
      const y = this.h.ground.height(p.x, p.z, p.y), k = d <= CREW_SHADOW.fadeFrom ? 1 : 1 - (d - CREW_SHADOW.fadeFrom) / (CREW_SHADOW.fadeTo - CREW_SHADOW.fadeFrom);
      S.put(p.x, (Number.isFinite(y) ? y : p.y) + 0.02, p.z, 1, 0, 0, 0, 1, 0, 0, 0, 1, k);
    }
    S.end();
  }
}

const DODGE_D = [1.6, 3, 4.6, 6.4, 8.6] as const;
const DODGE_A = [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.2, -2.2, 3.14] as const;
const BODY = { x: 0, y: 0, z: 0, radius: NAV_R };
