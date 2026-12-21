// Etappe 5.0a · Deckleben der Crew: Figuren aus einem vorab angelegten Pool (Hero-Figuren, volle Seemannskleidung), Wege über das
// `ShipNavGraph` im Schiffsraum, Arbeitsplätze (Ausguck, Belegnägel, Barkasse, Kajütenwache, Kanonen-Drill nur an offenen Pforten),
// Schadenskontrolle über die `ShipDamageControlAPI` (Treppe ins Unterdeck, Planken holen, hämmern mit Funken und Klopfen, pumpen) und
// Reling-Effekte der Offiziere aus den vorhandenen Effekt-Pools (`AnimeVfxForge`).
//
// Die Lage jeder Figur lebt im Schiffsraum (x, z, Zone, y über dem Hauptdeck); gezeichnet wird je Bild über die GEZEICHNETE Rumpfmatrix
// (`DeckGround.drawnMatrix`/`pointWith`): bei 42 kn rutscht und schwebt niemand. Höhe auf Treppen linear zwischen den Kantenknoten (die
// Rampenknoten liegen exakt auf der Treppe). Figuren gehen nur auf Kanten des Netzes – nie durch Wände, Reling oder über Bord.
// Die Figuren werden NICHT über `Character.place` gesetzt: dessen Lauf-Takt käme aus der Weltbewegung (das fahrende Schiff wäre ein Sprint).

import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, type Material, type Object3D, type Scene, type Vector3 } from 'three';
import { Character } from '../entities/character/character';
import type { CharacterAssets } from '../entities/character/assets';
import type { Ship } from '../entities/ship/ship';
import type { DeckGround } from '../world/islandGround';
import { goldMasterLayout, gmOpenOf } from '../data/shipGoldMaster';
import { hullFnsOf } from '../entities/ship/hullMath';
import { NPC_LIFE } from '../data/characterRig';
import { npcClipAllowed, type NpcClip } from '../life/lifeRules';
import { markShared } from '../render/dispose';
import { bu, bd, bo, type AnimeVfxForge } from '../graphics/animeVfxForge';
import { bank } from '../audio/AudioSampleBank';
import { ShipDamageControlAPI } from '../naval/damageControl';
import type { EnemyShip } from '../naval/naval';
import { ShipNavGraph, navPlanOf, type NavTag } from './shipNavGraph';
import { officerLook, sailorLook } from './crewLooks';
import { officerDef } from './crewOfficers';
import { OFFICER_SKILLS, RAIL_ARCHETYPES, RAIL_RANGE, MAX_CREW_FIGURES, type CrewOrder } from './crewData';
import { officerSkills, trinketSum } from './crewRules';
import type { CrewCommand, CrewEvent } from './crewCommand';
import type { Officer, Sailor } from './crewTypes';
import { crewHorn, crewKnock, crewShout, crewWhistle } from './crewSound';

export interface CrewDeckHost {
  scene: Scene;
  outline: boolean;
  assets(): CharacterAssets | null;
  ship(): Ship;
  /** Deck des eigenen Schiffs (null: noch keins) */
  deck(): DeckGround | null;
  /** Crew an Deck zeigen: geteilte Welt, kein Prolog/Raid-Ersatz, Schiff schwimmt */
  show(): boolean;
  /** Spielfigur zu Fuß an Deck des eigenen Schiffs: Schiffsraum in `out`; false = nicht an Deck */
  player(out: { lx: number; lz: number; zone: number }): boolean;
  /** Spielfigur am Steuer */
  atHelm(): boolean;
  camera(): Vector3;
  /** Figuren-Sichtweite der Grafikstufe (m) */
  figureDist(): number;
  ground(x: number, z: number, y: number): number;
  warm(o: Object3D): void;
  vfx(): AnimeVfxForge;
  /** Feindschiffe im Umkreis, die die Crew treffen darf (gleiche Regel wie die Spielfigur) */
  foes(x: number, z: number, r: number, out: EnemyShip[]): number;
  /** Treffer eines Reling-Effekts (läuft über die Schadensregel des Spielers) */
  railHit(e: EnemyShip, dmg: number): void;
  /** Kaelis/Königslicht: Heilung des eigenen Rumpfs (Anteil) */
  heal(k: number): void;
  /** Klasse/Spezialisierung der Spielfigur (Reling-Archetyp beim Feuer frei) */
  captainArchetype(): keyof typeof RAIL_ARCHETYPES;
  /** Stufe der Spielfigur (Stärke der Reling-Effekte) */
  level(): number;
}

type Task = 'post' | 'repair' | 'pump' | 'rail' | 'below';
type Mode = 'walk' | 'work' | 'wait' | 'gone';
type ToolId = 'hammer' | 'planke' | 'wischer' | 'fernrohr' | 'entermesser';

interface Slot {
  char: Character;
  female: boolean;
  /** uid des Mitglieds, das die Figur trägt ('' = frei) */
  member: string;
  acc: number;
  clip: string;
  tool: ToolId | null;
  tools: Partial<Record<ToolId, Group>>;
  hammerPrev: number;
  braceK: number;
  /** uid, dessen Aussehen die Figur gerade trägt */
  dressedFor: string;
}

interface Agent {
  uid: string;
  officer: Officer | null;
  sailor: Sailor | null;
  role: string;
  slot: Slot | null;
  task: Task;
  tag: NavTag;
  target: number;
  path: number[];
  pi: number;
  /** zuletzt erreichter Knoten und Ziel des laufenden Schritts */
  node: number;
  next: number;
  x: number; z: number; y: number; zone: number;
  px: number; pz: number; py: number;
  sx: number; sz: number; sy: number; legLen: number;
  yaw: number; pyaw: number;
  vel: number;
  mode: Mode;
  waitT: number;
  /** Schadenskontrolle: Leck, Planken in der Hand, Kosten des Lecks */
  breach: number;
  cost: number;
  hand: { planks: number };
  pickT: number;
  fireT: number;
  cheerT: number;
  /** im Netz nicht mehr gebraucht (verdrängt, abgemustert): zur Luke und verschwinden */
  leaving: boolean;
  seen: boolean;
  tempo: number;
}

/** Arbeits-Clip je Platz */
const WORK: Partial<Record<NavTag, NpcClip>> = {
  helm: 'Holding_A', helmMate: 'Idle_B', lookout: 'Holding_C', gun: 'Working_B', pump: 'Working_A', crate: 'PickUp', breach: 'Hammering',
  pins: 'Working_C', launch: 'Working_A', cabinGuard: 'Idle_A', rail: 'Idle_A', capstan: 'Working_B', idle: 'Idle_B',
};
const TOOL_OF: Partial<Record<NavTag, ToolId>> = { lookout: 'fernrohr', gun: 'wischer', breach: 'hammer' };
/** Verteilung der Matrosen ohne Befehl */
const DEFAULT_POSTS: readonly NavTag[] = ['lookout', 'pins', 'gun', 'launch', 'pins', 'capstan', 'cabinGuard', 'gun', 'idle', 'pins', 'idle', 'rail'];
/** Hammer-Schlag im Clip `Hammering` (Anteil der Cliplänge) – wie in der Stadt */
const HAMMER_HIT = 0.46;
const THINK = 0.5;
const ARRIVE = 0.04;

const DECK = {
  /** Anteil des natürlichen Gehtempos (frei / mit Befehl) */
  tempo: [0.82, 1.0] as const,
  orderTempo: 1.18,
  stairK: 0.72,
  turnWalk: 7,
  turnWork: 3.5,
  /** Spielfigur: so nah bleibt eine Figur stehen (m), so lange höchstens (s), dann geht sie vorbei */
  playerBubble: 0.78,
  playerWait: 1.4,
  /** Spieler an einem Arbeitsplatz: Figur weicht (m) */
  displace: 1.2,
  /** Animation jedes Bild bis hier (m zur Kamera), dann 30 Hz, ab `far` 15 Hz */
  near: 14,
  far: 40,
  /** Reling-Effekte: Abstand zwischen zwei Schüssen (s) je Seltenheit gewöhnlich … mythisch */
  fireEvery: [4.2, 3.8, 3.3, 2.9, 2.5] as const,
  railDmg: 14,
  /** seltene Rufe (s) */
  shoutEvery: [22, 48] as const,
} as const;

const _w = { x: 0, y: 0, z: 0 };
const _pl = { lx: 0, lz: 0, zone: 0 };
const _foes: EnemyShip[] = [];
const _col = new Color(), _col2 = new Color();
const RARITY_I: Record<string, number> = { gewoehnlich: 0, selten: 1, episch: 2, legendaer: 3, mythisch: 4 };

// ---------- Werkzeuge: geteilte Netze, Materialien aus den Gold-Master-Werkzeugen (kein neues Programm) ----------

let toolGeo: Record<ToolId, BoxGeometry | CylinderGeometry>[] | null = null;
function geos() {
  if (toolGeo) return toolGeo[0];
  const g: Record<ToolId, BoxGeometry | CylinderGeometry> = {
    hammer: new BoxGeometry(1, 1, 1),
    planke: new BoxGeometry(0.2, 0.9, 0.028).translate(0, 0.32, 0.06),
    wischer: new CylinderGeometry(0.022, 0.022, 1.7, 8).translate(0, 0.35, 0),
    fernrohr: new CylinderGeometry(0.022, 0.032, 0.46, 10).rotateX(Math.PI / 2).translate(0, 0.05, 0.12),
    entermesser: new BoxGeometry(0.035, 0.62, 0.008).translate(0.012, 0.42, 0),
  };
  for (const k of Object.keys(g) as ToolId[]) markShared(g[k]);
  toolGeo = [g];
  return g;
}
const _grip = new CylinderGeometry(0.018, 0.018, 0.13, 8).translate(0, 0.04, 0);
const _ramHead = new CylinderGeometry(0.06, 0.06, 0.16, 10).translate(0, 1.2, 0);
const _guard = new BoxGeometry(0.11, 0.022, 0.04).translate(0, 0.11, 0);
markShared(_grip); markShared(_ramHead); markShared(_guard);

export class CrewDeck {
  readonly slots: Slot[] = [];
  readonly agents: Agent[] = [];
  /** Zähler für Tests und die Prüfrunde */
  readonly stats = {
    pool: 0, built: 0, dressed: 0, shown: 0, walking: 0, working: 0, below: 0, displaced: 0, repairs: 0, pumps: 0, sparks: 0, knocks: 0, rail: 0,
    railHits: 0, cheers: 0, shouts: 0, stairLegs: 0, maxStep: 0, graphMs: 0, nodes: 0, offGraph: 0, animFull: 0, animThrottled: 0, captainRail: 0, skills: 0,
  };
  private graph: ShipNavGraph | null = null;
  private graphKey = '';
  private shipRef: Ship | null = null;
  private claims = new Map<number, string>();
  private thinkT = 0;
  private fillT = 0;
  private dressT = 0;
  private shoutT = 30;
  private captainFireT = 2;
  private order: CrewOrder | null = null;
  private wood: Material | null = null;
  private iron: Material | null = null;
  private seq = 0;
  private visible = false;
  /** Lecks im Netz (Kennung → Knoten), wie sie der Rumpf meldet */
  private readonly breachQ: { id: number; node: number; cost: number; n: number }[] = [];
  private readonly tmpPath: number[] = [];
  /** Abklingzeiten der Offiziers-Fähigkeiten (uid:skill → s) */
  private readonly skillCd = new Map<string, number>();
  private skillT = 0;
  lastSkill = '';

  constructor(private readonly host: CrewDeckHost, private readonly cmd: CrewCommand) {}

  get nav(): ShipNavGraph | null { return this.graph; }

  /** Befehl wurde gegeben: Pfiff, sofort neu verteilen, beim Entern das Horn */
  orderCall(o: CrewOrder | null) {
    this.order = o;
    crewWhistle(o);
    if (o === 'entern') crewHorn();
    this.thinkT = 0;
  }

  // ------------------------------------------------------------------ Logik (60 Hz)

  step(dt: number) {
    const h = this.host;
    this.fill(dt);
    const show = h.show() && !!h.deck();
    if (!show) { if (this.visible) this.hideAll(); return; }
    if (!this.ensureGraph()) return;
    this.order = this.cmd.order;
    this.syncAgents();
    this.dressT -= dt;
    for (const a of this.agents) if (!a.slot && !a.leaving && this.dress(a)) this.thinkT = 0;
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = THINK; this.think(); }
    this.events();
    const hasP = h.player(_pl);
    let walking = 0, working = 0;
    for (const a of this.agents) {
      a.px = a.x; a.pz = a.z; a.py = a.y; a.pyaw = a.yaw;
      if (!a.slot || a.mode === 'gone') continue;
      if (a.mode === 'walk' || a.mode === 'wait') { this.walk(a, dt, hasP); walking++; }
      else { this.work(a, dt, hasP); working++; }
      const st = Math.hypot(a.x - a.px, a.z - a.pz);
      if (st > this.stats.maxStep) this.stats.maxStep = st;
    }
    this.stats.walking = walking; this.stats.working = working;
    this.railFire(dt);
    this.skillRunner(dt);
    this.lifeCalls(dt);
  }

  /**
   * Aktive Fähigkeiten der Offiziere an Deck: im Gefecht (Feind unter 160 m) lösen sie von selbst aus, sobald ihre Abklingzeit um ist und sie
   * etwas bewirken (kein Leck = kein Notflicken); der Schmuck „Abklingzeit“ kürzt sie. Je Takt höchstens eine Fähigkeit (ruhiges Bild).
   */
  private skillRunner(dt: number) {
    this.skillT -= dt;
    if (this.skillT > 0) return;
    this.skillT = 0.5;
    const h = this.host, s = h.ship(), r = this.cmd.roster;
    if (!r || !s.alive || s.sinking > 0) return;
    const fight = h.foes(s.x, s.z, 160, _foes) > 0;
    for (const [k, v] of this.skillCd) if (v > 0) this.skillCd.set(k, v - 0.5);
    if (!fight) return;
    const dg = h.deck();
    if (!dg) return;
    const m = dg.drawnMatrix();
    for (const a of this.agents) {
      if (!a.officer || !a.slot || a.mode === 'gone' || a.leaving) continue;
      const def = officerDef(a.officer.def);
      if (!def) continue;
      for (const id of officerSkills(def)) {
        const key = `${a.uid}:${id}`;
        if ((this.skillCd.get(key) ?? 0) > 0) continue;
        dg.pointWith(m, a.x, a.y + 1.35, a.z, _w);
        if (!this.castSkill(id, a, def.archetype)) { this.skillCd.set(key, 2); continue; }
        const cd = OFFICER_SKILLS[id].cd * Math.max(0.5, 1 - trinketSum(r, a.officer, 'skillCd'));
        this.skillCd.set(key, cd);
        this.playOnce(a, 'Interact');
        a.slot.char.talk(0.9, 0.4);
        crewShout(def.female ? 1.4 : 0.95, 0.16);
        this.stats.skills++;
        this.lastSkill = id;
        return;
      }
    }
  }

  /** Eine Fähigkeit wirken (Ort der Figur in `_w`); false = nichts zu tun */
  private castSkill(id: string, a: Agent, arch: keyof typeof RAIL_ARCHETYPES): boolean {
    const h = this.host, s = h.ship(), v = h.vfx(), A = RAIL_ARCHETYPES[arch];
    const k = 1.6 * (1 + (a.officer?.level ?? 1) / 50);
    const ring = (hex: string) => v.pressureRing(_w.x, _w.y - 1.25, _w.z, 0, false, 2.6, _col.set(hex), 0.45);
    switch (id) {
      case 'kartaetschen_ruf': case 'enterhieb':
        return this.shoot(_w.x, _w.y, _w.z, id === 'enterhieb' ? 'blut' : arch, k);
      case 'pulverdampf':
        if (s.reloadL < 1 && s.reloadR < 1) return false;
        s.reloadL *= 0.75; s.reloadR *= 0.75;
        v.burst('smoke', _w.x, _w.y, _w.z, 8, 1.6, _col.set('#8a8478'), bu(1.4, 1.2, 1, 0.3, -0.4));
        return true;
      case 'boe_fangen':
        this.cmd.buff('speed', 6);
        ring('#cfe8ff');
        return true;
      case 'kreuzschlag':
        this.cmd.buff('upwind', 5);
        ring('#9fd0ff');
        return true;
      case 'notflicken': {
        const b = ShipDamageControlAPI.getOpenBreachesSortedBySeverity(s as never)[0];
        if (!b) return false;
        ShipDamageControlAPI.applyRepairTick(s as never, b.socketId, b.repairSeconds * 0.5, null);
        v.burst('spark', _w.x, _w.y, _w.z, 10, 2.2, _col.set(A.spark), bu(1, 0.6, 0.6, 0.6, -1));
        return true;
      }
      case 'lenzkette':
        if (ShipDamageControlAPI.getBilgeStatus(s as never).level < 4) return false;
        ShipDamageControlAPI.applyBailAmount(s as never, 15);
        v.burst('ice', _w.x, _w.y - 0.8, _w.z, 10, 2, _col.set('#bfe6ff'), bu(1, 0.8, 0.8, 0.8, -2));
        return true;
      case 'schildwall':
        if (this.order !== 'entern') return false;
        this.cmd.buff('guard', 10);
        ring('#e0b84a');
        return true;
      case 'feldscher':
        if (!this.cmd.fieldHeal()) return false;
        ring('#9be3a8');
        return true;
      case 'stille_wasser':
        if (s.hull > s.maxHull * 0.97) return false;
        this.cmd.calm(8);
        h.heal(0.03);
        ring('#e9f3ff');
        return true;
    }
    return false;
  }

  /** Netz des aktuellen Schiffs (je Klasse und Kanonenstufe einmal) */
  private ensureGraph(): boolean {
    const s = this.host.ship();
    const key = `${s.cls.id}:${s.evo.cannonTier}`;
    if (this.graph && key === this.graphKey && this.shipRef === s) return true;
    const gm = goldMasterLayout(s.cls);
    if (!gm) { this.graph = null; return false; }
    const t0 = performance.now();
    const fn = hullFnsOf(s.cls.id), c = s.cls;
    const hw = (z: number) => Math.max(0.05, fn.widthAt(z / (c.L / 2))) * c.W / 2;
    this.graph = new ShipNavGraph(navPlanOf(gm as never, hw, gmOpenOf(c.id, s.evo.cannonTier)));
    this.stats.graphMs = performance.now() - t0;
    this.stats.nodes = this.graph.nodes.length;
    this.graphKey = key;
    this.shipRef = s;
    this.toolMats(s);
    // neues Schiff oder neue Pforten: alle sofort an ihre Plätze (die Szene wechselt ohnehin – Werft, Klassenwechsel, Laden)
    this.claims.clear();
    this.visible = false;
    for (const a of this.agents) { a.mode = 'gone'; a.target = -1; a.node = -1; a.seen = false; a.path.length = 0; if (a.slot) a.slot.char.holder.visible = false; }
    this.thinkT = 0;
    return true;
  }

  private toolMats(s: Ship) {
    const parts = s.model.gm?.tools.get('hammer');
    this.wood = null; this.iron = null;
    if (!parts) return;
    for (const m of parts) {
      const mat = m.material as Material;
      if (/iron|eisen|metal|steel/i.test(mat.name) || /iron/i.test(m.name)) this.iron ??= mat; else this.wood ??= mat;
    }
    this.wood ??= parts[0]?.material as Material ?? null;
    this.iron ??= this.wood;
  }

  /** Agenten aus der Besetzung (`CrewCommand.crew`): neue kommen aus der Luke, nicht mehr gebrauchte gehen hinunter */
  private syncAgents() {
    const c = this.cmd.crew;
    const want = new Map<string, { o: Officer | null; s: Sailor | null; role: string }>();
    for (const p of c.officers) want.set(p.o.uid, { o: p.o, s: null, role: officerDef(p.o.def)?.role ?? 'kanonier' });
    for (const s of c.sailors) want.set(s.uid, { o: null, s, role: 'matrose' });
    for (const a of this.agents) {
      const w = want.get(a.uid);
      if (w) { want.delete(a.uid); a.officer = w.o; a.sailor = w.s; if (a.leaving) { a.leaving = false; a.target = -1; } }
      else if (!a.leaving && a.mode !== 'gone') { a.leaving = true; a.target = -1; this.stats.displaced++; }
      else if (a.mode === 'gone' && !a.leaving) a.leaving = true;
    }
    // ganz verschwundene, nicht mehr gebrauchte Agenten freigeben
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (a.leaving && a.mode === 'gone') { this.release(a); this.agents.splice(i, 1); }
    }
    for (const [uid, w] of want) {
      if (this.agents.length >= MAX_CREW_FIGURES) break;
      this.agents.push(this.makeAgent(uid, w.o, w.s, w.role));
    }
  }

  private makeAgent(uid: string, o: Officer | null, s: Sailor | null, role: string): Agent {
    const k = (this.seq++ * 0.618034) % 1;
    return {
      uid, officer: o, sailor: s, role, slot: null, task: 'post', tag: 'idle', target: -1, path: [], pi: 0, node: -1, next: -1,
      x: 0, z: 0, y: 0, zone: 0, px: 0, pz: 0, py: 0, sx: 0, sz: 0, sy: 0, legLen: 1, yaw: 0, pyaw: 0, vel: 0, mode: 'gone', waitT: 0,
      breach: -1, cost: 0, hand: { planks: 0 }, pickT: 0, fireT: 1 + k * 2, cheerT: 0, leaving: false, seen: false,
      tempo: DECK.tempo[0] + (DECK.tempo[1] - DECK.tempo[0]) * k,
    };
  }

  private release(a: Agent) {
    if (a.target >= 0 && this.claims.get(a.target) === a.uid) this.claims.delete(a.target);
    if (a.slot) { this.stow(a.slot); a.slot.member = ''; a.slot.char.holder.visible = false; a.slot = null; }
  }

  /** Wer tut was: Rolle, Befehl, Lecks, Bilge; Plätze bleiben, solange sie passen (kein Tauschen hin und her) */
  private think() {
    const g = this.graph!, h = this.host, s = h.ship();
    const order = this.order;
    // Lecks im Unterdeck, nach Schwere
    this.breachQ.length = 0;
    for (const b of ShipDamageControlAPI.getOpenBreachesSortedBySeverity(s)) {
      const node = g.breachNode.get(b.socketId);
      if (node !== undefined) this.breachQ.push({ id: b.socketId, node, cost: b.plankCost, n: 0 });
    }
    const bilge = ShipDamageControlAPI.getBilgeStatus(s).level;
    const hasP = h.player(_pl);
    const helmTaken = h.atHelm();
    // Arbeitsplätze, an denen die Spielfigur steht, sind belegt (Steuer, Kanone, Pumpe)
    const playerNode = hasP ? g.nearest(_pl.lx, _pl.lz, _pl.zone) : -1;
    const pn = playerNode >= 0 ? g.nodes[playerNode] : null;
    const blocked = (k: number) => {
      const n = g.nodes[k];
      if (helmTaken && n.tag === 'helm') return true;
      if (!pn || n.zone !== _pl.zone) return false;
      return (n.tag === 'helm' || n.tag === 'gun' || n.tag === 'pump' || n.tag === 'breach' || n.tag === 'crate') && Math.hypot(n.x - _pl.lx, n.z - _pl.lz) < DECK.displace;
    };
    // Feindseite (Reling): Richtung des nächsten Feindes im Schiffsraum
    let foeSide = 0;
    const dg = h.deck();
    if (dg && h.foes(s.x, s.z, RAIL_RANGE + 60, _foes) > 0) {
      const e = _foes[0];
      const m = dg.drawnMatrix();
      const dx = e.ship.x - m[12], dz = e.ship.z - m[14];
      foeSide = Math.sign(m[0] * dx + m[2] * dz) || 1;
    }
    // 1) gültige Plätze behalten, freigewordene lösen
    let sailorI = 0, repairers = 0, pumpers = 0;
    for (const a of this.agents) {
      if (!a.slot) continue;
      const want = this.desire(a, order, sailorI, helmTaken, bilge);
      if (!a.officer) sailorI++;
      if (want.task === 'repair') repairers++;
      if (want.task === 'pump') pumpers++;
      const keep = a.target >= 0 && a.task === want.task && a.tag === want.tag && !blocked(a.target)
        && (want.task !== 'rail' || !foeSide || g.nodes[a.target].side === foeSide)
        && (want.task !== 'repair' || this.breachQ.some((b) => b.id === a.breach));
      if (keep) { if (a.task === 'repair') { const b = this.breachQ.find((q) => q.id === a.breach); if (b) b.n++; } continue; }
      if (a.target >= 0 && this.claims.get(a.target) === a.uid) this.claims.delete(a.target);
      if (a.target >= 0 && blocked(a.target)) this.stats.displaced++;
      a.task = want.task; a.tag = want.tag; a.target = -1; a.breach = -1;
    }
    // 2) neue Plätze vergeben (Offiziere zuerst – sie stehen vorn in der Liste)
    for (const a of this.agents) {
      if (a.target >= 0 || !a.slot) continue;
      let goal = -1;
      if (a.leaving || a.task === 'below') goal = this.freeNode(a, 'below', blocked, 0, true);
      else if (a.task === 'repair') {
        // Leck mit den wenigsten Helfern (höchstens zwei je Leck); ohne Planken zuerst zur Kiste
        let best: (typeof this.breachQ)[number] | null = null;
        for (const b of this.breachQ) if (b.n < 2 && (!best || b.n < best.n)) best = b;
        if (best) {
          best.n++; a.breach = best.id; a.cost = best.cost;
          goal = a.hand.planks >= best.cost ? best.node : this.freeNode(a, 'crate', blocked, 0, true);
        } else { a.task = 'post'; a.tag = 'idle'; }
      } else goal = this.freeNode(a, a.tag, blocked, a.task === 'rail' ? foeSide : 0, false);
      if (goal < 0) goal = this.freeNode(a, 'idle', blocked, 0, false);
      if (goal < 0) goal = this.freeNode(a, 'rail', blocked, 0, false);
      if (goal < 0) continue;
      this.assign(a, goal);
    }
    void repairers; void pumpers;
  }

  /** Gewünschte Tätigkeit nach Rolle und Befehl */
  private desire(a: Agent, order: CrewOrder | null, sailorI: number, helmTaken: boolean, bilge: number): { task: Task; tag: NavTag } {
    if (a.leaving) return { task: 'below', tag: 'below' };
    const breaches = this.breachQ.length > 0;
    if (a.officer) {
      switch (a.role) {
        case 'navigator': return { task: 'post', tag: helmTaken ? 'helmMate' : 'helm' };
        case 'zimmermann':
          if (breaches) return { task: 'repair', tag: 'breach' };
          if (bilge > 8) return { task: 'pump', tag: 'pump' };
          return { task: 'post', tag: 'crate' };
        case 'kanonier': return order === 'feuer' ? { task: 'rail', tag: 'rail' } : { task: 'post', tag: 'gun' };
        case 'enterer': return { task: 'rail', tag: 'rail' };
        default: return { task: 'post', tag: order === 'feuer' ? 'rail' : 'cabinGuard' };
      }
    }
    if (order === 'schaden') {
      if (breaches && sailorI < this.breachQ.length * 2) return { task: 'repair', tag: 'breach' };
      if (bilge > 0.5) return { task: 'pump', tag: 'pump' };
    }
    if (order === 'feuer') return { task: 'post', tag: 'gun' };
    if (order === 'segel') return { task: 'post', tag: sailorI % 3 === 2 ? 'capstan' : 'pins' };
    if (order === 'entern') return { task: 'rail', tag: 'rail' };
    return { task: 'post', tag: DEFAULT_POSTS[sailorI % DEFAULT_POSTS.length] };
  }

  /** Nächster freier Knoten eines Platzes (Abstand im Schiffsraum; andere Zonen kosten die Treppe) */
  private freeNode(a: Agent, tag: NavTag, blocked: (k: number) => boolean, side: number, shared: boolean): number {
    const g = this.graph!;
    let best = -1, bd = Infinity;
    for (const n of g.nodes) {
      if (n.tag !== tag || g.adj[n.key].length === 0) continue;
      if (!shared && this.claims.has(n.key)) continue;
      if (blocked(n.key)) continue;
      if (side && tag === 'rail' && n.side !== side) continue;
      const d = (n.x - a.x) ** 2 + (n.z - a.z) ** 2 + (n.zone === a.zone ? 0 : 30);
      if (d < bd) { bd = d; best = n.key; }
    }
    return best;
  }

  private assign(a: Agent, goal: number) {
    const g = this.graph!;
    const n = g.nodes[goal];
    if (n.tag !== 'below' && n.tag !== 'crate' && n.tag !== 'breach') this.claims.set(goal, a.uid);
    a.target = goal;
    // noch nicht an Deck (neu, Schiffswechsel): an der Luke auftauchen bzw. – solange niemand hinsieht – gleich am Platz stehen
    if (a.mode === 'gone' || a.node < 0) {
      const below = g.tagged('below');
      const start = !a.seen && !this.visible ? goal : below.length ? below[(this.seq++) % below.length] : goal;
      this.put(a, start);
      if (start === goal) { this.arrive(a); return; }
    }
    this.route(a);
  }

  /** Figur auf einen Knoten stellen (nur unsichtbar oder an der Luke) */
  private put(a: Agent, k: number) {
    const n = this.graph!.nodes[k];
    a.node = k; a.next = k; a.x = n.x; a.z = n.z; a.y = n.y; a.zone = n.zone;
    a.px = a.x; a.pz = a.z; a.py = a.y;
    a.yaw = n.tag ? n.face : a.yaw; a.pyaw = a.yaw;
    a.path.length = 0; a.pi = 0;
    a.mode = 'work';
    if (a.slot) a.slot.char.holder.visible = this.visible;
  }

  /** Weg vom nächsten Knoten (der laufende Schritt wird zu Ende gegangen) zum Ziel */
  private route(a: Agent) {
    const g = this.graph!;
    const from = a.mode === 'walk' && a.next >= 0 ? a.next : a.node;
    if (!g.path(from, a.target, this.tmpPath)) { this.stats.offGraph++; a.target = -1; return; }
    a.path.length = 0;
    for (const k of this.tmpPath) a.path.push(k);
    a.pi = 0;
    if (a.mode !== 'walk') this.startLeg(a);
    a.mode = 'walk';
    this.playWalk(a);
  }

  private startLeg(a: Agent) {
    const g = this.graph!;
    if (a.pi >= a.path.length) return;
    const k = a.path[a.pi];
    a.next = k;
    a.sx = a.x; a.sz = a.z; a.sy = a.y;
    const n = g.nodes[k];
    a.legLen = Math.max(1e-4, Math.hypot(n.x - a.x, n.z - a.z));
    if (n.zone !== a.zone || Math.abs(n.y - a.y) > 1e-3) this.stats.stairLegs++;
  }

  private walk(a: Agent, dt: number, hasP: boolean) {
    const g = this.graph!;
    if (a.pi >= a.path.length) { this.arrive(a); return; }
    const n = g.nodes[a.next];
    const dx = n.x - a.x, dz = n.z - a.z, d = Math.hypot(dx, dz);
    // Spielfigur im Weg (gleiche Zone, vorn, nah): kurz stehen bleiben, dann vorbei
    let stop = false;
    if (hasP && _pl.zone === a.zone) {
      const rx = _pl.lx - a.x, rz = _pl.lz - a.z, rd = Math.hypot(rx, rz);
      if (rd < DECK.playerBubble && (rx * dx + rz * dz) > 0) stop = a.waitT < DECK.playerWait;
    }
    if (stop) { a.waitT += dt; a.vel = 0; if (a.mode !== 'wait') { a.mode = 'wait'; this.playIdle(a); } }
    else {
      if (a.mode === 'wait') { a.mode = 'walk'; this.playWalk(a); }
      if (a.waitT > 0) a.waitT = Math.max(0, a.waitT - dt * 0.5);
      const stair = Math.abs(n.y - a.sy) > 1e-3;
      const nat = a.slot ? a.slot.char.naturalSpeed('02_walk') : 1.3;
      const goal = nat * a.tempo * (this.order ? DECK.orderTempo : 1) * (stair ? DECK.stairK : 1);
      a.vel += Math.sign(goal - a.vel) * Math.min(Math.abs(goal - a.vel), 3 * dt);
      const step = a.vel * dt;
      if (d <= Math.max(step, ARRIVE)) {
        a.x = n.x; a.z = n.z; a.y = n.y; a.zone = n.zone; a.node = a.next;
        a.pi++;
        if (a.pi >= a.path.length) { this.arrive(a); return; }
        this.startLeg(a);
      } else {
        a.x += (dx / d) * step; a.z += (dz / d) * step;
        // Höhe exakt auf der Kante (Treppe = Rampe zwischen den Knoten); Zone wechselt am Knoten
        const u = Math.min(1, Math.hypot(a.x - a.sx, a.z - a.sz) / a.legLen);
        a.y = a.sy + (n.y - a.sy) * u;
      }
      const want = Math.atan2(dx, dz);
      a.yaw = turn(a.yaw, want, DECK.turnWalk * dt);
    }
  }

  /** Am Ziel: Tätigkeit beginnen */
  private arrive(a: Agent) {
    const g = this.graph!;
    a.path.length = 0; a.pi = 0; a.vel = 0; a.waitT = 0;
    const n = a.node >= 0 ? g.nodes[a.node] : null;
    a.mode = 'work';
    if (!n) return;
    if (n.tag === 'below' && (a.leaving || a.task === 'below')) {
      a.mode = 'gone';
      if (a.slot) a.slot.char.holder.visible = false;
      this.stats.below++;
      return;
    }
    if (a.task === 'repair' && n.tag === 'crate') { a.pickT = 1.1; this.playOnce(a, 'PickUp'); return; }
    const clip = WORK[n.tag ?? 'idle'] ?? 'Idle_A';
    this.play(a, clip);
    this.hold(a, TOOL_OF[n.tag ?? 'idle'] ?? (this.order === 'entern' && n.tag === 'rail' ? 'entermesser' : null));
  }

  /** Arbeit am Platz: Lecks flicken, pumpen, ausrichten */
  private work(a: Agent, dt: number, _hasP: boolean) {
    const g = this.graph!, s = this.host.ship();
    if (a.target >= 0 && a.node !== a.target) { this.route(a); return; }
    const n = a.node >= 0 ? g.nodes[a.node] : null;
    if (!n) return;
    const want = n.tag === 'lookout' || n.tag === 'rail' || n.tag === 'gun' ? n.face : n.tag ? n.face : a.yaw;
    a.yaw = turn(a.yaw, want, DECK.turnWork * dt);
    if (a.task === 'repair') {
      if (n.tag === 'crate') {
        a.pickT -= dt;
        if (a.pickT <= 0) {
          ShipDamageControlAPI.takePlanks(s, a.hand);
          const b = this.breachQ.find((q) => q.id === a.breach);
          if (b && a.hand.planks > 0) { a.target = b.node; this.hold(a, 'planke'); this.route(a); }
          else { a.target = -1; a.task = 'post'; a.tag = 'crate'; this.play(a, 'Idle_A'); }
        }
        return;
      }
      if (n.tag === 'breach' && a.breach >= 0) {
        const fx = this.cmd.fx;
        const r = ShipDamageControlAPI.applyRepairTick(s, a.breach, dt * fx.repairK, a.hand);
        this.stats.repairs++;
        if (r.state === 'noPlanks') { const c = this.freeNode(a, 'crate', () => false, 0, true); if (c >= 0) { a.target = c; this.hold(a, null); this.route(a); } }
        else if (r.state === 'done' || r.state === 'closed') {
          // Meister Torben: ein Teil der Planken kommt zurück in die Kiste
          if (r.state === 'done' && fx.plankK > 0) s.hullDamage.addPlanks(Math.round(a.cost * fx.plankK));
          a.breach = -1; a.target = -1; this.thinkT = 0;
        }
        this.hammerBeat(a);
        return;
      }
    }
    if (a.task === 'pump' && n.tag === 'pump') {
      ShipDamageControlAPI.applyPumpTick(s, dt * 0.8);
      this.stats.pumps++;
    }
    if (a.cheerT > 0) a.cheerT -= dt;
  }

  /** Hammer trifft (Takt des Clips): Funken an der Bordwand, Klopfen */
  private hammerBeat(a: Agent) {
    const sl = a.slot;
    if (!sl) return;
    const act = sl.char.currentAction;
    if (!act || sl.clip !== 'Hammering') return;
    const u = (act.time / Math.max(1e-3, act.getClip().duration)) % 1;
    if (sl.hammerPrev < HAMMER_HIT && u >= HAMMER_HIT && this.visible) {
      const dg = this.host.deck();
      if (dg) {
        const fx = Math.sin(a.yaw) * 0.55, fz = Math.cos(a.yaw) * 0.55;
        dg.pointWith(dg.drawnMatrix(), a.x + fx, a.y + 0.75, a.z + fz, _w);
        const v = this.host.vfx();
        v.burst('spark', _w.x, _w.y, _w.z, 7, 2.4, _col.set('#FFC36A'), bu(0.6, 0.6, 0.32, 0.05, 6));
        this.stats.sparks++;
        if (!bank.play('ship.nail', { at: _w, vol: 0.6, rate: 0.92 + Math.random() * 0.16, prio: 1, inside: true, cooldownMs: 90 })) crewKnock(0.12);
        this.stats.knocks++;
      }
    }
    sl.hammerPrev = u;
  }

  /** Reling-Effekte: Offiziere an der Reling (Feuer frei, Entern) schießen in ihrem Archetyp auf Feinde unter 88 m; der Kapitän bei Feuer frei auch */
  private railFire(dt: number) {
    const h = this.host, dg = h.deck();
    if (!dg || (this.order !== 'feuer' && this.order !== 'entern')) return;
    const m = dg.drawnMatrix();
    for (const a of this.agents) {
      if (!a.officer || a.mode !== 'work' || a.task !== 'rail' || !a.slot) continue;
      a.fireT -= dt;
      if (a.fireT > 0) continue;
      const def = officerDef(a.officer.def);
      const ri = RARITY_I[def?.rarity ?? 'gewoehnlich'] ?? 0;
      a.fireT = DECK.fireEvery[ri] * (0.9 + Math.random() * 0.2);
      dg.pointWith(m, a.x, a.y + 1.35, a.z, _w);
      if (this.shoot(_w.x, _w.y, _w.z, def?.archetype ?? 'inferno', (1 + ri * 0.25) * (1 + a.officer.level / 50))) {
        this.playOnce(a, 'Interact');
        this.stats.rail++;
      }
    }
    // der Kapitän an der Reling (zu Fuß an Deck, nicht am Steuer): sein Klassen-Archetyp
    if (this.order === 'feuer' && h.player(_pl)) {
      this.captainFireT -= dt;
      if (this.captainFireT <= 0) {
        this.captainFireT = 3.2;
        dg.pointWith(m, _pl.lx, (this.graph?.level(_pl.lx, _pl.lz, _pl.zone) ?? 0) + 1.4, _pl.lz, _w);
        if (this.shoot(_w.x, _w.y, _w.z, h.captainArchetype(), 1 + h.level() / 60)) this.stats.captainRail++;
      }
    }
  }

  /** Ein Reling-Schuss von (x, y, z) auf den nächsten Feind unter 88 m; Königslicht heilt stattdessen den eigenen Rumpf */
  private shoot(x: number, y: number, z: number, arch: keyof typeof RAIL_ARCHETYPES, k: number): boolean {
    const h = this.host, v = h.vfx(), A = RAIL_ARCHETYPES[arch];
    const core = _col.set(A.core), spark = _col2.set(A.spark);
    if (arch === 'koenigslicht') {
      v.pressureRing(x, y - 1.2, z, 0, false, 2.2, core, 0.5);
      v.burst('spark', x, y, z, 10, 1.6, spark, bu(1.6, 0.7, 0.7, 0.4, -1));
      h.heal(0.004 * k);
      return true;
    }
    if (h.foes(x, z, RAIL_RANGE, _foes) <= 0) return false;
    let e = _foes[0], best = Infinity;
    for (const f of _foes) { const d = Math.hypot(f.ship.x - x, f.ship.z - z); if (d < best) { best = d; e = f; } }
    if (best > RAIL_RANGE) return false;
    const tx = e.ship.x, tz = e.ship.z, ty = 3.5;
    switch (arch) {
      case 'inferno':
        v.bolt(x, y, z, tx, ty, tz, core, 0.09, 0.28, bo(2, 0, 0.06));
        v.burst('ember', tx, ty, tz, 14, 4, spark, bu(2, 0.9, 0.8, 1.2, 4));
        v.burst('smoke', x, y, z, 4, 1.2, _col2.set(A.ink), bu(1, 1.4, 1, 0.2, -0.5));
        break;
      case 'sturm':
        v.bolt(x, y + 0.4, z, tx, ty, tz, core, 0.07, 0.22, bo(4, 2, 0.22));
        v.burst('spark', tx, ty, tz, 12, 5, spark, bu(1.2, 0.7, 0.5, 1, 2));
        break;
      case 'geister':
        v.bolt(x, y, z, tx, ty, tz, core, 0.08, 0.34, bo(3, 1, 0.12));
        v.burst('ice', tx, ty, tz, 10, 3.5, spark, bu(1, 0.9, 0.9, 1.4, 5));
        break;
      case 'blut': {
        const dx = tx - x, dz = tz - z, dl = Math.hypot(dx, dz) || 1;
        v.burst('spark', x, y, z, 8, 9, core, bd(dx / dl, 0.02, dz / dl, 0.92, 0.2, 0.6, 0.4));
        v.slash(tx, ty, tz, Math.atan2(dx, dz), -0.3, 0.4, 2.4, core, _col2.set(A.ink), {});
        break;
      }
    }
    h.railHit(e, DECK.railDmg * k);
    this.stats.railHits++;
    return true;
  }

  /** Ereignisse der Crew: Jubel nach Versenkungen, Befehl, Verwundung */
  private events() {
    const ev = this.cmd.events;
    if (!ev.length) return;
    for (const e of ev) this.onEvent(e);
    ev.length = 0;
  }

  private onEvent(e: CrewEvent) {
    if (e === 'cheer') {
      let n = 0;
      for (const a of this.agents) {
        if (!a.slot || a.mode !== 'work' || a.task === 'repair') continue;
        this.playOnce(a, 'Interact');
        a.cheerT = 1.6;
        n++;
      }
      if (n && this.visible) { crewShout(1.05, 0.2, true); setTimeout(() => crewShout(0.9, 0.16, true), 180); }
      this.stats.cheers++;
    } else if (e === 'order') this.thinkT = 0;
  }

  /** seltene Rufe und Gespräche an Deck */
  private lifeCalls(dt: number) {
    this.shoutT -= dt;
    if (this.shoutT > 0 || !this.visible) return;
    this.shoutT = DECK.shoutEvery[0] + Math.random() * (DECK.shoutEvery[1] - DECK.shoutEvery[0]);
    const list = this.agents.filter((a) => a.slot && a.mode === 'work' && a.task !== 'repair');
    if (!list.length) return;
    const a = list[Math.floor(Math.random() * list.length)];
    a.slot!.char.talk(1.2 + Math.random(), 0.3);
    crewShout(a.sailor?.female || (a.officer && officerDef(a.officer.def)?.female) ? 1.45 : 1, 0.12);
    this.stats.shouts++;
  }

  // ------------------------------------------------------------------ Figuren

  /** Pool füllen: eine Figur je 0,3 s, sobald die Figuren-Bausteine da sind (danach nie wieder `new Character`) */
  private fill(dt: number) {
    if (this.slots.length >= MAX_CREW_FIGURES) return;
    const assets = this.host.assets();
    if (!assets) return;
    this.fillT -= dt;
    if (this.fillT > 0) return;
    this.fillT = 0.3;
    // das Aussehen der aktuellen Besetzung zuerst (dann stimmt das Geschlecht und es braucht kein Umkleiden)
    const crew = this.cmd.crew;
    const i = this.slots.length;
    const o = crew.officers[i]?.o, s = o ? null : crew.sailors[i - crew.officers.length];
    const look = o ? officerLook(officerDef(o.def)!) : s ? sailorLook(s) : sailorLook({ uid: `p${i}`, name: '', female: i % 3 === 2, seed: 0x5a17 + i * 7919, outfit: i % 4, hat: i % 4, state: 'fit', woundedUntil: 0, contract: 5, renewals: 0 } as Sailor);
    const c = new Character(assets, look, this.host.outline);
    c.walkVariant = 'mc:02_walk';
    c.locoExact = true;
    const life = NPC_LIFE.pirat;
    c.presence({ stance: life.stance, face: life.face, breath: life.breath });
    c.setGround((x, z, y) => this.host.ground(x, z, y));
    c.stepVol = 0.16;
    c.showLamp(false);
    c.holder.visible = false;
    this.host.scene.add(c.holder);
    this.host.warm(c.holder);
    this.slots.push({ char: c, female: look.gender === 'female', member: '', acc: -Math.random() * 0.05, clip: '', tool: null, tools: {}, hammerPrev: 0, braceK: 0, dressedFor: o?.uid ?? s?.uid ?? '' });
    this.stats.pool = this.slots.length;
    this.stats.built++;
  }

  /** Figur für einen Agenten: passende freie Figur, umkleiden höchstens alle 0,2 s */
  private dress(a: Agent): boolean {
    if (a.slot) return true;
    const female = a.officer ? !!officerDef(a.officer.def)?.female : !!a.sailor?.female;
    // zuerst die Figur, die dieses Mitglied schon trägt, dann eine freie gleichen Geschlechts (kein Skelett-Umbau), sonst irgendeine
    let pick: Slot | null = null, same: Slot | null = null, any: Slot | null = null;
    for (const s of this.slots) {
      if (s.member) continue;
      if (s.dressedFor === a.uid) { pick = s; break; }
      if (!same && s.female === female) same = s;
      any ??= s;
    }
    pick ??= same ?? any;
    if (!pick) return false;
    if (pick.dressedFor !== a.uid) {
      if (this.dressT > 0) return false;
      this.dressT = 0.2;
      const look = a.officer ? officerLook(officerDef(a.officer.def)!) : sailorLook(a.sailor!);
      pick.char.setLook(look);
      pick.dressedFor = a.uid;
      pick.female = look.gender === 'female';
      this.stats.dressed++;
      this.host.warm(pick.char.holder);
    }
    pick.member = a.uid;
    pick.clip = '';
    a.slot = pick;
    // Seltenheit am Rand: Gold für Legendär, Karmesin für Mythisch (Kantenlicht, kein neues Programm)
    const r = a.officer ? officerDef(a.officer.def)?.rarity : null;
    if (r === 'mythisch') pick.char.setTint('#C8202E', 0.22);
    else if (r === 'legendaer') pick.char.setTint('#E0B84A', 0.16);
    else pick.char.setTint('#000000', 0);
    return true;
  }

  private play(a: Agent, clip: NpcClip) {
    const sl = a.slot;
    if (!sl || !npcClipAllowed(clip) || sl.clip === clip) return;
    sl.clip = clip;
    sl.char.playClip(clip, { loop: true, fade: 0.4 });
  }
  private playOnce(a: Agent, clip: NpcClip) {
    const sl = a.slot;
    if (!sl || !npcClipAllowed(clip)) return;
    sl.clip = clip;
    sl.char.playClip(clip, { loop: false, fade: 0.25, onDone: () => { if (a.slot === sl && sl.clip === clip) { sl.clip = ''; if (a.mode === 'work') this.resume(a); } } });
  }
  private resume(a: Agent) {
    const n = a.node >= 0 ? this.graph?.nodes[a.node] : null;
    this.play(a, WORK[n?.tag ?? 'idle'] ?? 'Idle_A');
  }
  private playWalk(a: Agent) {
    const sl = a.slot;
    if (!sl || sl.clip === 'walk') return;
    sl.clip = 'walk';
    sl.char.play('walk', { fade: 0.35 });
    if (a.task !== 'repair' || a.hand.planks <= 0) this.hold(a, this.order === 'entern' ? 'entermesser' : null);
  }
  private playIdle(a: Agent) { this.play(a, 'Idle_A'); }

  /** Werkzeug in die rechte Hand (eigene Kopien je Figur, geteilte Netze und Materialien) */
  private hold(a: Agent, id: ToolId | null) {
    const sl = a.slot;
    if (!sl || sl.tool === id) return;
    const hand = sl.char.sockets.node('mainHand');
    if (!hand) return;
    if (sl.tool) { const old = sl.tools[sl.tool]; old?.removeFromParent(); }
    sl.tool = id;
    if (!id) { sl.char.rigX?.setHand('r', 'offen'); return; }
    let t = sl.tools[id];
    if (!t) { const mk = this.makeTool(id); if (!mk) return; t = sl.tools[id] = mk; }
    hand.add(t);
    sl.char.rigX?.setHand('r', 'griff');
  }

  private makeTool(id: ToolId): Group | null {
    const g = new Group();
    g.name = `crew_${id}`;
    const s = this.host.ship();
    if (id === 'hammer') {
      const parts = s.model.gm?.tools.get('hammer');
      if (!parts) return null;
      for (const m of parts) { const c = new Mesh(m.geometry, m.material); c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); c.castShadow = true; c.userData.noOutline = true; g.add(c); }
      return g;
    }
    const wood = this.wood, iron = this.iron;
    if (!wood || !iron) return null;
    const G = geos();
    const add = (geo: BoxGeometry | CylinderGeometry, mat: Material) => { const m = new Mesh(geo, mat); m.castShadow = true; m.userData.noOutline = true; g.add(m); };
    if (id === 'planke') add(G.planke, wood);
    else if (id === 'wischer') { add(G.wischer, wood); add(_ramHead, wood); }
    else if (id === 'fernrohr') add(G.fernrohr, iron);
    else if (id === 'entermesser') { add(G.entermesser, iron); add(_grip, wood); add(_guard, iron); }
    return g;
  }

  private stow(sl: Slot) {
    if (sl.tool) sl.tools[sl.tool]?.removeFromParent();
    sl.tool = null;
  }

  private hideAll() {
    this.visible = false;
    for (const s of this.slots) s.char.holder.visible = false;
  }

  // ------------------------------------------------------------------ Darstellung (je Bild)

  /**
   * Figuren auf die gezeichneten Planken setzen (Rumpfmatrix des Bildes), Blick, Haltung gegen die Krängung, Animation nach Abstand gestaffelt
   * (unter 14 m jedes Bild, bis 40 m 30 Hz, dahinter 15 Hz). `alpha` = Anteil zwischen den letzten beiden Logikschritten.
   */
  render(frameDt: number, alpha: number) {
    const h = this.host, dg = h.deck();
    if (!dg || !h.show() || !this.graph) { if (this.visible) this.hideAll(); return; }
    const m = dg.drawnMatrix();
    const cam = h.camera();
    const dShip = Math.hypot(m[12] - cam.x, m[14] - cam.z);
    const show = dShip < Math.max(60, h.figureDist() * 1.4);
    if (!show) { if (this.visible) this.hideAll(); return; }
    this.visible = true;
    // Krängung: Seitenneigung des Rumpfs (y-Anteil der Querachse)
    const heel = m[1];
    let shown = 0;
    for (const a of this.agents) {
      const sl = a.slot;
      if (!sl) continue;
      const ch = sl.char;
      if (a.mode === 'gone' || a.node < 0) { ch.holder.visible = false; continue; }
      a.seen = true;
      const x = a.px + (a.x - a.px) * alpha, z = a.pz + (a.z - a.pz) * alpha, y = a.py + (a.y - a.py) * alpha;
      dg.pointWith(m, x, y, z, _w);
      const yl = a.pyaw + wrap(a.yaw - a.pyaw) * alpha;
      const sx = Math.sin(yl), cz = Math.cos(yl);
      const yaw = Math.atan2(m[0] * sx + m[8] * cz, m[2] * sx + m[10] * cz);
      ch.holder.position.set(_w.x, _w.y, _w.z);
      ch.holder.rotation.y = yaw;
      if (!ch.holder.visible) ch.holder.visible = true;
      if (a.mode === 'walk') ch.setLocoSpeed(Math.max(0.5, a.vel));
      // gegen die Krängung stemmen (leicht vorgebeugt, je stärker das Schiff liegt)
      const brace = Math.min(0.22, Math.abs(heel) * 0.9);
      sl.braceK += (brace - sl.braceK) * Math.min(1, frameDt * 2);
      if (ch.rigX) ch.rigX.extraPitch = sl.braceK;
      // Ausguck sieht voraus, Reling-Leute zum Feind, sonst frei
      const n = a.node >= 0 ? this.graph.nodes[a.node] : null;
      if (a.mode === 'work' && n?.tag === 'lookout') { dg.pointWith(m, x + Math.sin(n.face) * 60, y + 6, z + Math.cos(n.face) * 60, _w); ch.lookAt(_w.x, _w.y, _w.z); }
      else ch.lookAt(null);
      // Animation nach Abstand zur Kamera
      const dc = Math.hypot(ch.holder.position.x - cam.x, ch.holder.position.y - cam.y, ch.holder.position.z - cam.z);
      sl.acc += frameDt;
      const every = dc < DECK.near ? 0 : dc < DECK.far ? 1 / 30 : 1 / 15;
      if (sl.acc >= every) { ch.update(sl.acc); sl.acc = 0; if (every) this.stats.animThrottled++; else this.stats.animFull++; }
      shown++;
      // Mythische Offiziere: dezente Aura aus den vorhandenen Effekten
      if (a.officer && dc < 45 && Math.random() < frameDt * 2) {
        const def = officerDef(a.officer.def);
        if (def?.rarity === 'mythisch') { const A = RAIL_ARCHETYPES[def.archetype]; h.vfx().auraSwirl(ch.holder.position.x, ch.holder.position.y + 0.9, ch.holder.position.z, _col.set(A.core), _col2.set(A.spark), 0.35, 0.5); }
      }
    }
    this.stats.shown = shown;
  }

  /** Wie viele Figuren der Pool belegt (Prüfungen) */
  counts() {
    let busy = 0;
    for (const s of this.slots) if (s.member) busy++;
    return { pool: this.slots.length, busy, agents: this.agents.length, shown: this.stats.shown };
  }

  /** Alles abbauen (Spielstand gewechselt) */
  dispose() {
    for (const s of this.slots) { this.stow(s); s.char.holder.removeFromParent(); s.char.dispose(); }
    this.slots.length = 0;
    this.agents.length = 0;
    this.claims.clear();
    this.graph = null; this.graphKey = '';
  }
}

function wrap(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
function turn(from: number, to: number, max: number) { const d = wrap(to - from); return from + Math.max(-max, Math.min(max, d)); }
