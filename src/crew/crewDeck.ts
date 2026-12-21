// Etappe 5.0a · Deckleben der Crew: Figuren aus einem vorab angelegten Pool (Hero-Figuren, volle Seemannskleidung), Wege über das
// `ShipNavGraph` im Schiffsraum, Arbeitsplätze und Reling-Effekte der Offiziere aus den vorhandenen Effekt-Pools (`AnimeVfxForge`).
//
// Patch 5.0a-2 · Stationen Mann für Mann (F1 – F5, `CrewCommand.plan`) und Kontext (`crewContext.ts`: Hafen, Gefecht, Leck, Wasser, Sturm,
// ruhige See): jede Figur tut nur, wofür es einen Anlass gibt.
//   F1 Kanonen  neben/hinter der Lafette, Blick nach außenbords; Drill nur nach einem echten Schuss DIESER Seite (`Ship.fireSeq`): Zündung mit
//               Funken am Zündloch, kleiner Rückstoß-Schritt, auswischen/ansetzen, laden – sonst Bereitschaft oder Pflege, im Hafen entspannt
//   F2 Lecks    Planke und Hammer aus der Kiste, ins Unterdeck, quer zum Leck mit Blick zur Bordwand, Klopf-Takt mit Spänen und Funken; ohne
//               Leck und mit Schaden Rundgang mit gelegentlichem Klopfen, sonst Warten mit dem Werkzeug an der Kiste
//   F3 Eimer    Kette in sechs Schritten (rechte Gasse hinunter, am Wasser knien und schöpfen, hinauf, freie Reling, strikt außenbords werfen,
//               zurück); jeder Wurf nimmt genau 100 L; ohne Wasser warten mit leerem Eimer – nie in die Luft schöpfen
//   F4 Segel    an Belegnägeln: Hand über Hand holen (Knochen-Zielführung, keine Morph-Ziele), sonst Tauwerk aufschießen, Tuch flicken
//   F5 Entern   Entermesser, Blick und Klinge folgen dem nächsten Feindschiff; ohne Feind wachsamer Gang an der Reling
// Bewegung: Geh-Takt exakt aus dem Tempo (kein Gleiten), gedämpfte Drehung, Blick 2,6 m voraus, Überblenden 0,22 – 0,30 s, Gassen ±0,25 – 0,28 m
// auf Treppen und in Gängen („rauf rechts, runter rechts“), ±8 % Tempo und Phase je Figur, Atmen/Umschauen/Gewicht verlagern, Gegenlehnen bei
// Seegang. Kontaktschatten: EIN Instanz-Netz (`crewShadows.ts`) ohne neues Programm.
//
// Die Lage jeder Figur lebt im Schiffsraum (x, z, Zone, y über dem Hauptdeck); gezeichnet wird je Bild über die GEZEICHNETE Rumpfmatrix
// (`DeckGround.drawnMatrix`/`pointWith`): bei 42 kn rutscht und schwebt niemand. Höhe auf Treppen linear zwischen den Kantenknoten (die
// Rampenknoten liegen exakt auf der Treppe). Figuren gehen nur auf Kanten des Netzes – nie durch Wände, Reling oder über Bord.
// Die Figuren werden NICHT über `Character.place` gesetzt: dessen Lauf-Takt käme aus der Weltbewegung (das fahrende Schiff wäre ein Sprint).

import { BoxGeometry, CircleGeometry, Color, CylinderGeometry, Group, Mesh, Quaternion, Vector3, type Material, type Object3D, type Scene } from 'three';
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
import { HULL_DAMAGE } from '../data/hullDamage';
import { bilgeMaterial } from '../world/fountain';
import type { EnemyShip } from '../naval/naval';
import { ShipNavGraph, navPlanOf, type NavTag } from './shipNavGraph';
import { officerLook, sailorLook } from './crewLooks';
import { officerDef } from './crewOfficers';
import { OFFICER_SKILLS, RAIL_ARCHETYPES, RAIL_RANGE, MAX_CREW_FIGURES, type CrewOrder } from './crewData';
import { officerSkills, trinketSum } from './crewRules';
import { STATIONS, emptyPlan, type StationPlan } from './crewStations';
import { deckContext, emptySense, laneOffset, stationActivity, type DeckContext, type DeckSense, type StationActivity } from './crewContext';
import { CrewShadows, CREW_SHADOW } from './crewShadows';
import type { CrewCommand, CrewEvent } from './crewCommand';
import type { Officer, Sailor } from './crewTypes';
import { crewFuse, crewHorn, crewKnock, crewRam, crewRope, crewShout, crewSplash, crewWhistle } from './crewSound';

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

type Task = 'post' | 'repair' | 'bucket' | 'patrol' | 'rail' | 'below';
type Mode = 'walk' | 'work' | 'wait' | 'gone';
type ToolId = 'hammer' | 'planke' | 'wischer' | 'fernrohr' | 'entermesser' | 'eimer';
/** Kanonen-Drill nach einem echten Schuss: Zündung → auswischen/ansetzen → laden */
type Drill = 'idle' | 'fire' | 'swab' | 'load';
/** Eimerkette: 0 keine, 1 hinunter, 2 schöpfen, 3 hinauf, 4 außenbords drehen, 5 werfen */
const BP = { none: 0, down: 1, scoop: 2, up: 3, turn: 4, throw: 5 } as const;

interface Slot {
  char: Character;
  female: boolean;
  /** uid des Mitglieds, das die Figur trägt ('' = frei) */
  member: string;
  acc: number;
  clip: string;
  /** Einmal-Clip zu Ende (die Arbeit entscheidet, wie es weitergeht) */
  onceDone: boolean;
  tool: ToolId | null;
  tools: Partial<Record<ToolId, Group>>;
  hammerPrev: number;
  /** uid, dessen Aussehen die Figur gerade trägt */
  dressedFor: string;
  /** Animation wurde in diesem Bild weitergerechnet (dann gilt die Zielführung der Arme) */
  ticked: boolean;
  near: boolean;
}

interface Agent {
  uid: string;
  officer: Officer | null;
  sailor: Sailor | null;
  role: string;
  slot: Slot | null;
  /** 5.0a-2: Station (nur Matrosen; null = Freiwache) und was sie dort gerade tut */
  station: CrewOrder | null;
  act: StationActivity;
  task: Task;
  tag: NavTag;
  /** Ziel ist ein Warteplatz neben dem Platz `tag` (Kiste, Pumpe, Luke), kein Arbeitsknoten */
  near: boolean;
  target: number;
  path: number[];
  pi: number;
  /** zuletzt erreichter Knoten und Ziel des laufenden Schritts */
  node: number;
  next: number;
  x: number; z: number; y: number; zone: number;
  px: number; pz: number; py: number;
  sx: number; sz: number; sy: number; legLen: number;
  /** Gasse der laufenden Kante (m rechts der Laufrichtung) und geglätteter Versatz im Schiffsraum */
  lane: number; stair: boolean;
  ox: number; oz: number; pox: number; poz: number;
  yaw: number; pyaw: number;
  vel: number;
  mode: Mode;
  waitT: number;
  /** ±8 %: Tempo beim Gehen, Abspieltempo und Phase der Arbeits-Clips */
  tempo: number; rate: number; phase: number;
  /** Schadenskontrolle: Leck, Planken in der Hand, Kosten des Lecks */
  breach: number;
  cost: number;
  hand: { planks: number };
  pickT: number;
  fireT: number;
  cheerT: number;
  /** Eimerkette */
  bp: number; full: boolean; dipDue: boolean; splashDue: boolean; throwSide: number;
  /** Kanonen-Drill */
  drill: Drill; drillT: number; reloadMax: number; rk: number; ramT: number; gunSide: number; fuseDue: boolean;
  /** Segel: Takt Hand über Hand, Seil-Knarren */
  haulT: number; ropeT: number;
  /** Rundgang (Lecks, Reling): Pause am Platz, Klopfen */
  stopT: number; knock: boolean;
  /** Leben am Platz: Blick (0 keiner, 1 Punkt im Schiffsraum, 2 Feind, 3 voraus), Wechsel Idle_A/Idle_B */
  lookT: number; look: number; lkx: number; lky: number; lkz: number;
  swapT: number;
  /** Gegenlehnen (geglättet) */
  leanR: number; leanP: number;
  /** im Netz nicht mehr gebraucht (verdrängt, abgemustert): zur Luke und verschwinden */
  leaving: boolean;
  seen: boolean;
}

/** Arbeits-Clip je Platz (Offiziere und Freiwache) */
const WORK: Partial<Record<NavTag, NpcClip>> = {
  helm: 'Holding_A', helmMate: 'Idle_B', lookout: 'Holding_C', gun: 'Idle_B', pump: 'Idle_A', crate: 'Idle_A', breach: 'Hammering',
  pins: 'Working_C', launch: 'Working_A', cabinGuard: 'Idle_A', rail: 'Idle_A', capstan: 'Working_B', idle: 'Idle_B', below: 'Idle_A',
};
/** Verteilung der Freiwache (keine Kanonen, Pumpen oder Belegnägel: die gehören den Stationen) */
const FREE_POSTS: readonly NavTag[] = ['lookout', 'launch', 'cabinGuard', 'idle', 'capstan', 'idle', 'rail', 'launch', 'rail'];
/** Hammer-Schlag im Clip `Hammering` (Anteil der Cliplänge) – wie in der Stadt */
const HAMMER_HIT = 0.46;
const THINK = 0.5;
const ARRIVE = 0.04;

export const DECK = {
  /** natürliches Gehtempo × (Grundwert ± 8 %) je Figur; Treppe, Rundgang, Eile */
  tempo: 0.9,
  vary: 0.08,
  stairK: 0.78,
  patrolK: 0.68,
  busyK: 1.1,
  accel: 3.2,
  /** gedämpfte Drehung (1/s) und Höchsttempo (rad/s) beim Gehen und am Platz */
  yawK: 9, yawMax: 5.2, yawWorkK: 5, yawWorkMax: 2.6,
  /** Gasse: Glättung (1/s) und Auslauf vor dem Ziel (m) */
  laneK: 6, laneEnd: 1.2,
  /** Überblenden (s): Schleife, Einmal-Clip, Gehen */
  fade: [0.3, 0.25, 0.28] as const,
  lookAhead: 2.6,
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
  /** Gegenlehnen: Glättung, Anteil der Decksneigung, Sturm-Verstärkung, Grenzen (rad) */
  lean: { k: 3, gain: 0.85, storm: 1.7, max: 0.16, pitch: 0.2, brace: 0.06 },
  /** Kanonen: Verzögerung der Zündung je Kanonier (s), Rückstoß-Schritt (m, s), Wechsel zum Laden (Rest der Nachladezeit), Ansetzer-Stoß (s) */
  gunDelay: [0.04, 0.3] as const,
  /** eine Breitseite feuert gestaffelt (je Rohr 40 ms, Leviathan ≈ 1,2 s): Schüsse einer Seite innerhalb dieser Zeit gehören zur selben Salve */
  volleyGap: 1.6,
  recoil: { dist: 0.13, out: 0.22, back: 0.65 },
  loadAt: 0.42,
  ramEvery: 0.95,
  /** Hand über Hand: Takt (s), Griffhöhen (m über Deck), Abstand vor der Brust, Hände auseinander, Zuganteil am Takt */
  haul: { cycle: 1.25, lo: 1.02, hi: 1.74, ahead: 0.42, apart: 0.11, pull: 0.62 },
  ropeEvery: 0.62,
  /** Eimer: Wasser im Eimer ab diesem Anteil des Bück-Clips, Wurf bei diesem Anteil des Wurf-Clips */
  scoopAt: 0.42,
  throwAt: 0.4,
  /** Leben am Platz: Gewicht verlagern (s), Umschauen (s), Rundgang-Pause (s) */
  swap: [7, 13] as const,
  lookEvery: [2.8, 6.5] as const,
  stop: [2.2, 4.2] as const,
} as const;

const _w = { x: 0, y: 0, z: 0 };
const _w2 = { x: 0, y: 0, z: 0 };
const _off = { x: 0, z: 0 };
const _pl = { lx: 0, lz: 0, zone: 0 };
const _foes: EnemyShip[] = [];
const _col = new Color(), _col2 = new Color();
const WATER = new Color('#8fb9c9'), MIST = new Color('#cfe2ea'), CHIPS = new Color('#c8a06a');
const RARITY_I: Record<string, number> = { gewoehnlich: 0, selten: 1, episch: 2, legendaer: 3, mythisch: 4 };
const _p = new Vector3(), _s = new Vector3(), _t = new Vector3(), _v = new Vector3(), _ik = new Vector3();
const _q = new Quaternion(), _qInv = new Quaternion(), _q2 = new Quaternion(), _qTip = new Quaternion();
const _axisX = new Vector3(1, 0, 0), _axisY = new Vector3(0, 1, 0);
/** Mitte des Eimers unter dem Bügel (m, Modellraum des Gold-Master-Eimers) – wie beim Eimer der Spielfigur */
const BUCKET_MID = -0.37;

// ---------- Werkzeuge: geteilte Netze, Materialien aus den Gold-Master-Werkzeugen (kein neues Programm) ----------

let toolGeo: Record<'planke' | 'wischer' | 'fernrohr' | 'entermesser', BoxGeometry | CylinderGeometry> | null = null;
function geos() {
  if (toolGeo) return toolGeo;
  const g = {
    planke: new BoxGeometry(0.2, 0.9, 0.028).translate(0, 0.32, 0.06),
    wischer: new CylinderGeometry(0.022, 0.022, 1.7, 8).translate(0, 0.35, 0),
    fernrohr: new CylinderGeometry(0.022, 0.032, 0.46, 10).rotateX(Math.PI / 2).translate(0, 0.05, 0.12),
    entermesser: new BoxGeometry(0.035, 0.62, 0.008).translate(0.012, 0.42, 0),
  };
  for (const k of Object.keys(g) as (keyof typeof g)[]) markShared(g[k]);
  toolGeo = g;
  return g;
}
const _grip = new CylinderGeometry(0.018, 0.018, 0.13, 8).translate(0, 0.04, 0);
const _ramHead = new CylinderGeometry(0.06, 0.06, 0.16, 10).translate(0, 1.2, 0);
const _guard = new BoxGeometry(0.11, 0.022, 0.04).translate(0, 0.11, 0);
/** Wasserspiegel im Crew-Eimer (wie beim Eimer der Spielfigur; Bilge-Material = Programm der Bilge im Unterdeck) */
const _waterGeo = new CircleGeometry(0.136, 20).rotateX(-Math.PI / 2);
markShared(_grip); markShared(_ramHead); markShared(_guard); markShared(_waterGeo);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const rnd = (a: readonly [number, number] | readonly number[]) => a[0] + Math.random() * (a[1] - a[0]);

export class CrewDeck {
  readonly slots: Slot[] = [];
  readonly agents: Agent[] = [];
  /** Zähler für Tests und die Prüfrunde */
  readonly stats = {
    pool: 0, built: 0, dressed: 0, shown: 0, walking: 0, working: 0, below: 0, displaced: 0, repairs: 0, sparks: 0, knocks: 0, rail: 0,
    railHits: 0, cheers: 0, shouts: 0, stairLegs: 0, maxStep: 0, graphMs: 0, nodes: 0, offGraph: 0, animFull: 0, animThrottled: 0, captainRail: 0, skills: 0,
    // 5.0a-2
    scoops: 0, throws: 0, bailedL: 0, airScoops: 0, volleys: 0, fuses: 0, recoils: 0, reloads: 0, phantomFire: 0, hauls: 0, ropes: 0,
    patrolKnocks: 0, aims: 0, laneLegs: 0, laneMax: 0, stairLaneMax: 0, haulIk: 0, aimIk: 0, shadows: 0, renderMs: 0, leanMax: 0,
    whistles: 0, context: 'ruhig' as DeckContext,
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
  private wood: Material | null = null;
  private iron: Material | null = null;
  private waterMat: Material | null = null;
  private seq = 0;
  private visible = false;
  /** Lecks im Netz (Kennung → Knoten), wie sie der Rumpf meldet */
  private readonly breachQ: { id: number; node: number; cost: number; n: number }[] = [];
  private readonly tmpPath: number[] = [];
  /** Abklingzeiten der Offiziers-Fähigkeiten (uid:skill → s) */
  private readonly skillCd = new Map<string, number>();
  private skillT = 0;
  lastSkill = '';
  /** 5.0a-2: Lage an Bord (je Takt) und Kontext */
  readonly sense: DeckSense = emptySense();
  context: DeckContext = 'ruhig';
  private foe: EnemyShip | null = null;
  private foeSide = 0;
  private readonly quota: StationPlan = emptyPlan();
  private readonly planSeen: StationPlan = emptyPlan();
  private planSeq = -1;
  private readonly fireSeen = [0, 0];
  /** Uhrzeit der letzten Salve je Seite (die übrigen Rohre derselben Breitseite starten den Drill nicht neu) */
  private readonly volleyAt = [-99, -99];
  private fuseT = 0;
  private clock = 0;
  private shadows: CrewShadows | null = null;

  constructor(private readonly host: CrewDeckHost, private readonly cmd: CrewCommand) {}

  get nav(): ShipNavGraph | null { return this.graph; }

  // ------------------------------------------------------------------ Logik (60 Hz)

  step(dt: number) {
    const h = this.host;
    this.clock += dt;
    this.fill(dt);
    const show = h.show() && !!h.deck();
    if (!show) { if (this.visible) this.hideAll(); return; }
    if (!this.ensureGraph()) return;
    this.syncAgents();
    this.planCall();
    this.dressT -= dt;
    for (const a of this.agents) if (!a.slot && !a.leaving && this.dress(a)) this.thinkT = 0;
    this.senseFast();
    this.thinkT -= dt;
    if (this.thinkT <= 0) { this.thinkT = THINK; this.think(); }
    this.events();
    this.volleys();
    if (this.fuseT > 0) this.fuseT -= dt;
    const hasP = h.player(_pl);
    let walking = 0, working = 0;
    for (const a of this.agents) {
      a.px = a.x; a.pz = a.z; a.py = a.y; a.pyaw = a.yaw; a.pox = a.ox; a.poz = a.oz;
      if (!a.slot || a.mode === 'gone') continue;
      if (a.mode === 'walk' || a.mode === 'wait') { this.walk(a, dt, hasP); walking++; }
      else { this.work(a, dt); working++; }
      this.laneStep(a, dt);
      const st = Math.hypot(a.x - a.px, a.z - a.pz);
      if (st > this.stats.maxStep) this.stats.maxStep = st;
    }
    this.stats.walking = walking; this.stats.working = working;
    this.railFire(dt);
    this.skillRunner(dt);
    this.lifeCalls(dt);
  }

  /** Besetzung geändert (Taste, Leiste, Rad, neue Matrosen): Pfiff der Station, die gewachsen ist; beim Entern das Horn; sofort neu verteilen */
  private planCall() {
    const c = this.cmd;
    if (c.planSeq === this.planSeq) return;
    const first = this.planSeq < 0;
    this.planSeq = c.planSeq;
    let grew: CrewOrder | null = null;
    for (const st of STATIONS) { if (c.plan[st] > this.planSeen[st] && !grew) grew = st; this.planSeen[st] = c.plan[st]; }
    this.thinkT = 0;
    if (first || !this.visible) return;
    crewWhistle(grew);
    if (grew === 'entern') crewHorn();
    this.stats.whistles++;
  }

  /** Was sich je Takt ändert: Nachladezeiten je Seite, Sturm, Segel (Feinde, Lecks und Wasser im langsamen Takt `think`) */
  private senseFast() {
    const s = this.host.ship(), x = this.sense;
    x.moored = !!s.moored;
    x.reload[0] = Math.max(0, s.reloadL); x.reload[1] = Math.max(0, s.reloadR);
    x.storm = s.stormNow;
    x.sailSet = s.sim.sailSet; x.sailWant = s.sailWant;
    x.turn = Math.abs(s.turnRate);
    x.waterL = s.hullDamage.waterL;
    x.locked = s.wear.locked;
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
    if (!r || !s.alive || s.sinking <= 0 === false) return;
    for (const [k, v] of this.skillCd) if (v > 0) this.skillCd.set(k, v - 0.5);
    if (!this.sense.foeNear) return;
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
        if (this.cmd.plan.entern <= 0) return false;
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
    this.fireSeen[0] = s.fireSeq[0]; this.fireSeen[1] = s.fireSeq[1];
    // neues Schiff oder neue Pforten: alle sofort an ihre Plätze (die Szene wechselt ohnehin – Werft, Klassenwechsel, Laden)
    this.claims.clear();
    this.visible = false;
    for (const a of this.agents) {
      a.mode = 'gone'; a.target = -1; a.node = -1; a.seen = false; a.path.length = 0; a.bp = BP.none; a.full = false; a.drill = 'idle';
      a.ox = a.oz = a.pox = a.poz = 0;
      if (a.slot) { a.slot.char.holder.visible = false; for (const k of Object.keys(a.slot.tools) as ToolId[]) a.slot.tools[k]?.removeFromParent(); a.slot.tools = {}; a.slot.tool = null; }
    }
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
    const k = (this.seq++ * 0.618034) % 1, k2 = (this.seq * 0.381966 + 0.21) % 1;
    return {
      uid, officer: o, sailor: s, role, slot: null, station: null, act: 'free', task: 'post', tag: 'idle', near: false, target: -1, path: [], pi: 0, node: -1, next: -1,
      x: 0, z: 0, y: 0, zone: 0, px: 0, pz: 0, py: 0, sx: 0, sz: 0, sy: 0, legLen: 1, lane: 0, stair: false, ox: 0, oz: 0, pox: 0, poz: 0,
      yaw: 0, pyaw: 0, vel: 0, mode: 'gone', waitT: 0,
      tempo: DECK.tempo * (1 + (k - 0.5) * 2 * DECK.vary), rate: 1 + (k2 - 0.5) * 2 * DECK.vary, phase: (k * 7.31) % 1,
      breach: -1, cost: 0, hand: { planks: 0 }, pickT: 0, fireT: 1 + k * 2, cheerT: 0,
      bp: BP.none, full: false, dipDue: false, splashDue: false, throwSide: 1,
      drill: 'idle', drillT: 0, reloadMax: 0, rk: 0, ramT: 0, gunSide: 1, fuseDue: false,
      haulT: k * DECK.haul.cycle, ropeT: k, stopT: 0, knock: false,
      lookT: 1 + k * 3, look: 0, lkx: 0, lky: 0, lkz: 0, swapT: rnd(DECK.swap) * (0.4 + k), leanR: 0, leanP: 0,
      leaving: false, seen: false,
    };
  }

  private release(a: Agent) {
    this.unclaim(a);
    if (a.slot) { this.stow(a.slot); a.slot.member = ''; a.slot.char.holder.visible = false; a.slot = null; }
  }

  private unclaim(a: Agent) {
    if (a.target >= 0 && this.claims.get(a.target) === a.uid) this.claims.delete(a.target);
  }

  /** Langsame Lage (Feinde, Lecks) und Kontext; Stationen aus dem Plan Mann für Mann besetzen; Plätze bleiben, solange sie passen */
  private think() {
    const g = this.graph!, h = this.host, s = h.ship(), x = this.sense;
    // Lecks im Unterdeck, nach Schwere
    this.breachQ.length = 0;
    for (const b of ShipDamageControlAPI.getOpenBreachesSortedBySeverity(s)) {
      const node = g.breachNode.get(b.socketId);
      if (node !== undefined) this.breachQ.push({ id: b.socketId, node, cost: b.plankCost, n: 0 });
    }
    x.leaks = this.breachQ.length;
    x.hull = s.maxHull > 0 ? s.hull / s.maxHull : 1;
    x.sail = s.sim.sail.max > 0 ? s.sim.sail.hp / s.sim.sail.max : 1;
    // Feind: der nächste in Gefechtsnähe, seine Seite im Schiffsraum
    this.foe = null; this.foeSide = 0;
    const dg = h.deck();
    if (dg && h.foes(s.x, s.z, 160, _foes) > 0) {
      let best = Infinity;
      for (const f of _foes) { const d = Math.hypot(f.ship.x - s.x, f.ship.z - s.z); if (d < best) { best = d; this.foe = f; } }
      const m = dg.drawnMatrix(), e = this.foe!;
      const dx = e.ship.x - m[12], dz = e.ship.z - m[14];
      this.foeSide = Math.sign(m[0] * dx + m[2] * dz) || 1;
    }
    x.foeNear = !!this.foe;
    this.senseFast();
    this.context = this.stats.context = deckContext(x);
    // Stationen: wer seine Station behalten kann, behält sie (kein Tauschen hin und her); freie Plätze in der Reihenfolge F1 – F5
    const plan = this.cmd.plan, q = this.quota;
    for (const st of STATIONS) q[st] = plan[st];
    for (const a of this.agents) {
      if (a.officer || a.leaving) { a.station = null; continue; }
      if (a.station && q[a.station] > 0) q[a.station]--; else a.station = null;
    }
    for (const a of this.agents) {
      if (a.officer || a.leaving || a.station) continue;
      for (const st of STATIONS) if (q[st] > 0) { q[st]--; a.station = st; break; }
    }
    const hasP = h.player(_pl);
    const helmTaken = h.atHelm();
    // Arbeitsplätze, an denen die Spielfigur steht, sind belegt (Steuer, Kanone, Pumpe)
    const pn = hasP ? g.nearest(_pl.lx, _pl.lz, _pl.zone) : -1;
    const blocked = (k: number) => {
      const n = g.nodes[k];
      if (helmTaken && n.tag === 'helm') return true;
      if (pn < 0 || n.zone !== _pl.zone) return false;
      return (n.tag === 'helm' || n.tag === 'gun' || n.tag === 'pump' || n.tag === 'breach' || n.tag === 'crate') && Math.hypot(n.x - _pl.lx, n.z - _pl.lz) < DECK.displace;
    };
    // 1) gültige Plätze behalten, freigewordene lösen
    let freeI = 0;
    for (const a of this.agents) {
      if (!a.slot) continue;
      const want = this.desire(a, freeI, helmTaken);
      if (!a.officer && !a.station) freeI++;
      // laufende Eimerkette und Drill werden nicht unterbrochen, solange es noch Wasser bzw. die Station gibt
      if (a.task === 'bucket' && want.task === 'bucket' && a.bp !== BP.none) continue;
      const keep = a.target >= 0 && a.task === want.task && a.tag === want.tag && !blocked(a.target)
        // Reling der Feindseite; wer dort keinen Platz fand und daneben wartet (kein Relingsplatz), bleibt stehen – sonst lief er bei jeder Neuvergabe zu einem anderen Warteplatz
        && (want.task !== 'rail' || !this.foeSide || g.nodes[a.target].tag !== 'rail' || g.nodes[a.target].side === this.foeSide)
        && (want.task !== 'repair' || this.breachQ.some((b) => b.id === a.breach));
      if (keep) { if (a.task === 'repair') { const b = this.breachQ.find((qq) => qq.id === a.breach); if (b) b.n++; } continue; }
      this.unclaim(a);
      if (a.target >= 0 && blocked(a.target)) this.stats.displaced++;
      a.task = want.task; a.tag = want.tag; a.target = -1; a.breach = -1; a.near = false;
      if (a.task !== 'bucket') { a.bp = BP.none; a.full = false; }
      if (a.task !== 'post' || a.tag !== 'gun') a.drill = 'idle';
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
        } else { a.task = 'patrol'; a.tag = 'breach'; goal = this.patrolNode(a, 'breach', -1); }
      } else if (a.task === 'bucket') { a.bp = BP.down; goal = this.scoopNode(a); }
      else if (a.task === 'patrol') goal = this.patrolNode(a, a.tag, -1);
      else if (a.near) goal = this.nearSpot(a, a.tag);
      else {
        const side = a.task === 'rail' ? this.foeSide : a.tag === 'gun' && this.foeSide ? this.foeSide : 0;
        goal = this.freeNode(a, a.tag, blocked, side, false);
        if (goal < 0 && side && a.task !== 'rail') goal = this.freeNode(a, a.tag, blocked, 0, false);
        // mehr Leute als Plätze dieser Art: daneben warten (Kanonen, Belegnägel, Spill)
        if (goal < 0 && (a.tag === 'gun' || a.tag === 'pins' || a.tag === 'capstan')) { a.near = true; goal = this.nearSpot(a, a.tag); }
      }
      if (goal < 0) { a.near = false; goal = this.freeNode(a, 'idle', blocked, 0, false); }
      if (goal < 0) goal = this.freeNode(a, 'rail', blocked, 0, false);
      if (goal < 0) continue;
      this.assign(a, goal);
    }
  }

  /** Gewünschte Tätigkeit nach Rolle, Station und Kontext */
  private desire(a: Agent, freeI: number, helmTaken: boolean): { task: Task; tag: NavTag; near?: boolean } {
    const out = this.want;
    out.near = false;
    if (a.leaving) return this.set('below', 'below');
    const x = this.sense, fight = x.foeNear && !x.moored;
    if (a.officer) {
      a.act = 'free';
      switch (a.role) {
        case 'navigator': return this.set('post', helmTaken ? 'helmMate' : 'helm');
        case 'zimmermann':
          if (this.breachQ.length) { a.act = 'patch'; return this.set('repair', 'breach'); }
          if (x.waterL >= HULL_DAMAGE.cycleL * 0.2) { a.act = 'chain'; return this.set('bucket', 'below'); }
          a.act = 'toolWait';
          return this.set('post', 'crate', true);
        case 'kanonier': if (fight) { a.act = 'aim'; return this.set('rail', 'rail'); } a.act = 'gunReady'; return this.set('post', 'gun');
        case 'enterer': a.act = fight ? 'aim' : 'watch'; return fight ? this.set('rail', 'rail') : this.set('patrol', 'rail');
        default: return this.set('post', fight ? 'rail' : 'cabinGuard');
      }
    }
    const act = a.act = stationActivity(a.station, x, a.gunSide);
    switch (act) {
      case 'gunReady': case 'gunTend': case 'gunReload': return this.set('post', 'gun');
      case 'patch': return this.set('repair', 'breach');
      case 'patrol': return this.set('patrol', 'breach');
      case 'toolWait': return this.set('post', 'crate', true);
      case 'chain': return this.set('bucket', 'below');
      case 'bucketWait': return this.set('post', this.graph!.tagged('pump').length ? 'pump' : 'below', true);
      case 'haul': case 'mend': case 'coil': return this.set('post', 'pins');
      case 'aim': return this.set('rail', 'rail');
      case 'watch': return this.set('patrol', 'rail');
      default: return this.set('post', FREE_POSTS[freeI % FREE_POSTS.length]);
    }
  }
  private readonly want: { task: Task; tag: NavTag; near: boolean } = { task: 'post', tag: 'idle', near: false };
  private set(task: Task, tag: NavTag, near = false) { const w = this.want; w.task = task; w.tag = tag; w.near = near; return w; }

  /** Nächster freier Knoten eines Platzes (Abstand im Schiffsraum; andere Zonen kosten die Treppe) */
  private freeNode(a: Agent, tag: NavTag, blocked: (k: number) => boolean, side: number, shared: boolean): number {
    const g = this.graph!;
    let best = -1, bd2 = Infinity;
    for (const n of g.nodes) {
      if (n.tag !== tag || g.adj[n.key].length === 0) continue;
      if (!shared && this.claims.has(n.key)) continue;
      if (blocked(n.key)) continue;
      if (side && (tag === 'rail' || tag === 'gun') && n.side !== side) continue;
      const d = (n.x - a.x) ** 2 + (n.z - a.z) ** 2 + (n.zone === a.zone ? 0 : 30);
      if (d < bd2) { bd2 = d; best = n.key; }
    }
    return best;
  }

  /** Warteplatz neben einem Platz (Kiste, Pumpe, Luke, Kanone): nächster freie Rasterknoten ohne Aufgabe, nicht auf dem Platz selbst */
  private nearSpot(a: Agent, tag: NavTag): number {
    const g = this.graph!;
    const anchors = g.tagged(tag);
    if (!anchors.length) return -1;
    // der Anker, der dem Agenten am nächsten liegt
    let an = anchors[0], ad = Infinity;
    for (const k of anchors) { const n = g.nodes[k]; const d = (n.x - a.x) ** 2 + (n.z - a.z) ** 2 + (n.zone === a.zone ? 0 : 30); if (d < ad) { ad = d; an = k; } }
    const A = g.nodes[an];
    let best = -1, bd2 = Infinity;
    for (const n of g.nodes) {
      if (n.tag || n.zone !== A.zone || g.adj[n.key].length === 0 || this.claims.has(n.key)) continue;
      if (Math.abs(n.y - A.y) > 1e-3) continue;
      const d = (n.x - A.x) ** 2 + (n.z - A.z) ** 2;
      if (d < 0.36) continue;
      if (d < bd2) { bd2 = d; best = n.key; }
    }
    if (best >= 0) a.near = true;
    return best;
  }

  /** Schöpfplatz im Unterdeck: freier Rasterknoten nahe der Luke, aber nicht am Treppenfuß (die Kette darf die Treppe nicht verstopfen) */
  private scoopNode(a: Agent): number {
    const g = this.graph!;
    const foot = g.tagged('below')[0];
    const F = foot !== undefined ? g.nodes[foot] : null;
    let best = -1, bd2 = Infinity;
    for (const n of g.nodes) {
      if (n.zone !== 3 || n.tag || g.adj[n.key].length === 0 || this.claims.has(n.key)) continue;
      const d = F ? (n.x - F.x) ** 2 + (n.z - F.z) ** 2 : (n.x - a.x) ** 2 + (n.z - a.z) ** 2;
      if (F && d < 1.4) continue;
      if (d < bd2) { bd2 = d; best = n.key; }
    }
    return best;
  }

  /** Nächster Halt eines Rundgangs (Lecks im Unterdeck, Reling): zufällig, nicht der jetzige, nicht das Ziel eines anderen */
  private patrolNode(a: Agent, tag: NavTag, cur: number): number {
    const g = this.graph!;
    const list = g.tagged(tag);
    let pick = -1, tries = 0;
    while (tries++ < 8 && list.length) {
      const k = list[Math.floor(Math.random() * list.length)];
      if (k === cur || g.adj[k].length === 0) continue;
      if (this.claims.has(k)) continue;
      if (this.agents.some((o) => o !== a && o.target === k)) continue;
      pick = k; break;
    }
    return pick;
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
    a.px = a.x; a.pz = a.z; a.py = a.y; a.ox = a.oz = a.pox = a.poz = 0;
    a.yaw = n.tag ? n.face : a.yaw; a.pyaw = a.yaw;
    a.path.length = 0; a.pi = 0;
    a.mode = 'work';
    if (a.slot) a.slot.char.holder.visible = this.visible;
  }

  /** Weg vom nächsten Knoten (der laufende Schritt wird zu Ende gegangen) zum Ziel */
  private route(a: Agent) {
    const g = this.graph!;
    const from = a.mode === 'walk' && a.next >= 0 ? a.next : a.node;
    if (!g.path(from, a.target, this.tmpPath)) { this.stats.offGraph++; this.unclaim(a); a.target = -1; return; }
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
    a.stair = n.zone !== a.zone || Math.abs(n.y - a.y) > 1e-3;
    if (a.stair) this.stats.stairLegs++;
    // Gasse der Kante (rechts der Laufrichtung)
    a.lane = 0;
    if (a.node >= 0) for (const e of g.adj[a.node]) if (e.to === k) { a.lane = Math.max(0, e.lane); break; }
    if (a.lane > 0) this.stats.laneLegs++;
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
    if (stop) { a.waitT += dt; a.vel = 0; if (a.mode !== 'wait') { a.mode = 'wait'; this.playIdle(a); } return; }
    if (a.mode === 'wait') { a.mode = 'walk'; this.playWalk(a); }
    if (a.waitT > 0) a.waitT = Math.max(0, a.waitT - dt * 0.5);
    const nat = a.slot ? a.slot.char.naturalSpeed('02_walk') : 1.3;
    const busy = a.task === 'bucket' || a.task === 'repair' || this.context === 'gefecht';
    const goal = nat * a.tempo * (a.stair ? DECK.stairK : 1) * (a.task === 'patrol' ? DECK.patrolK : busy ? DECK.busyK : 1);
    a.vel += Math.sign(goal - a.vel) * Math.min(Math.abs(goal - a.vel), DECK.accel * dt);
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
    // gedämpfte Drehung in Laufrichtung (kein Einrasten)
    if (d > 1e-3) a.yaw = damp(a.yaw, Math.atan2(dx, dz), DECK.yawK, DECK.yawMax, dt);
  }

  /** Gasse: Versatz nach rechts entlang der Kante, vor dem Ziel weich auslaufend; am Platz zurück zur Mitte (nur solange noch gegangen wird) */
  private laneStep(a: Agent, dt: number) {
    let tx = 0, tz = 0;
    if (a.mode === 'walk' && a.lane > 0 && a.pi < a.path.length) {
      const n = this.graph!.nodes[a.next];
      const dx = n.x - a.sx, dz = n.z - a.sz;
      laneOffset(dx, dz, a.lane, _off);
      // letzte Kante: vor dem Ziel zur Mitte (die Figur kommt genau auf ihrem Platz an)
      const last = a.pi >= a.path.length - 1;
      const k = last ? clamp01(Math.hypot(n.x - a.x, n.z - a.z) / DECK.laneEnd) : 1;
      tx = _off.x * k; tz = _off.z * k;
    }
    // nur beim Gehen verschieben (am Platz kein Gleiten)
    const moving = a.mode === 'walk' && a.vel > 0.05;
    if (!moving && a.mode === 'walk') return;
    const kk = 1 - Math.exp(-dt * DECK.laneK * (moving ? 1 : 0.5));
    a.ox += (tx - a.ox) * kk; a.oz += (tz - a.oz) * kk;
    const off = Math.hypot(a.ox, a.oz);
    if (off > this.stats.laneMax) this.stats.laneMax = off;
    if (a.stair && off > this.stats.stairLaneMax) this.stats.stairLaneMax = off;
  }

  /** Am Ziel: Tätigkeit beginnen */
  private arrive(a: Agent) {
    const g = this.graph!;
    a.path.length = 0; a.pi = 0; a.vel = 0; a.waitT = 0; a.stair = false; a.lane = 0;
    const n = a.node >= 0 ? g.nodes[a.node] : null;
    a.mode = 'work';
    if (!n) return;
    if (n.tag === 'below' && (a.leaving || a.task === 'below')) {
      a.mode = 'gone';
      if (a.slot) a.slot.char.holder.visible = false;
      this.stats.below++;
      return;
    }
    if (n.tag === 'gun') a.gunSide = n.side || 1;
    if (a.task === 'repair' && n.tag === 'crate') { a.pickT = 1.1; this.hold(a, null); this.playOnce(a, 'PickUp'); return; }
    if (a.task === 'bucket') { this.bucketArrive(a, n.side); return; }
    if (a.task === 'patrol') { a.stopT = rnd(DECK.stop); a.knock = a.tag === 'breach' && Math.random() < 0.55; }
    this.resume(a);
  }

  /** Arbeit am Platz je Takt */
  private work(a: Agent, dt: number) {
    const g = this.graph!, s = this.host.ship();
    if (a.target >= 0 && a.node !== a.target) { this.route(a); return; }
    const n = a.node >= 0 ? g.nodes[a.node] : null;
    if (!n) return;
    const sl = a.slot!;
    // Blickrichtung am Platz: Arbeitsplätze nach ihrer Richtung; Entern: der ganze Körper zum Feind (an der Reling seiner Seite höchstens 63° neben
    // außenbords, sonst – andere Seite, Warteplatz – frei über das Deck hinweg)
    let want = n.tag && !a.near ? n.face : a.yaw;
    if (a.act === 'aim' && this.foe) want = this.foeYaw(a, n.tag === 'rail' && n.side === this.foeSide ? n.face : null);
    a.yaw = damp(a.yaw, want, DECK.yawWorkK, DECK.yawWorkMax, dt);
    if (a.cheerT > 0) a.cheerT -= dt;
    // Einmal-Clip zu Ende: weiter nach Tätigkeit
    const done = sl.onceDone;
    sl.onceDone = false;
    if (a.task === 'repair') { this.workRepair(a, n, dt, s); return; }
    if (a.task === 'bucket') { this.workBucket(a, n, dt, done); return; }
    if (a.task === 'patrol') { this.workPatrol(a, n, dt, done); return; }
    if (n.tag === 'gun' && !a.near) { this.workGun(a, n, dt, done); return; }
    if (n.tag === 'pins' && !a.near && a.station === 'segel') { this.workSails(a, dt); return; }
    if (done) this.resume(a);
    this.idleLife(a, n, dt);
  }

  private workRepair(a: Agent, n: { tag: NavTag | null }, dt: number, s: Ship) {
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
      if (a.slot?.tool !== 'hammer') this.hold(a, 'hammer');
      if (a.slot?.clip !== 'Hammering') this.play(a, 'Hammering');
      const fx = this.cmd.fx;
      const r = ShipDamageControlAPI.applyRepairTick(s, a.breach, dt * fx.repairK, a.hand);
      this.stats.repairs++;
      if (r.state === 'noPlanks') { const c = this.freeNode(a, 'crate', () => false, 0, true); if (c >= 0) { a.target = c; this.hold(a, null); this.route(a); } }
      else if (r.state === 'done' || r.state === 'closed') {
        // Meister Torben: ein Teil der Planken kommt zurück in die Kiste
        if (r.state === 'done' && fx.plankK > 0) s.hullDamage.addPlanks(Math.round(a.cost * fx.plankK));
        a.breach = -1; a.target = -1; this.thinkT = 0;
      }
      this.hammerBeat(a, true);
    }
  }

  /**
   * Kanonen-Drill: Zündung (Funke am Zündloch, Rückstoß-Schritt) → auswischen/ansetzen mit dem Wischer → laden (Kugel aufnehmen) → bereit.
   * Ohne Schuss: im Hafen entspannt, im Gefecht bereit, sonst Pflege.
   */
  private workGun(a: Agent, n: { side: number }, dt: number, done: boolean) {
    const x = this.sense, side = n.side || a.gunSide, rel = x.reload[side > 0 ? 0 : 1];
    // Rückstoß-Schritt (nur Darstellung): schnell hinaus, langsam zurück
    if (a.drill === 'fire' && a.drillT >= 0) a.rk = Math.min(1, a.rk + dt / DECK.recoil.out);
    else if (a.rk > 0) a.rk = Math.max(0, a.rk - dt / DECK.recoil.back);
    switch (a.drill) {
      case 'fire':
        a.drillT += dt;
        if (a.drillT >= 0 && !a.fuseDue && a.drillT - dt < 0) { a.fuseDue = true; this.stats.recoils++; }
        if (a.drillT > 0.55) { a.drill = 'swab'; a.ramT = 0.25; this.hold(a, 'wischer'); this.play(a, 'Working_B', 1.15); this.stats.reloads++; }
        return;
      case 'swab':
        a.ramT -= dt;
        if (a.ramT <= 0) { a.ramT = DECK.ramEvery * (0.9 + Math.random() * 0.2); if (this.visible) crewRam(this.soundVol(a, 0.18, 30)); }
        if (a.reloadMax <= 0 || rel <= a.reloadMax * DECK.loadAt) { a.drill = 'load'; this.hold(a, null); this.playOnce(a, 'PickUp'); }
        return;
      case 'load':
        if (done || rel <= 0) { a.drill = 'idle'; this.resume(a); }
        return;
    }
    if (done) this.resume(a);
    // ohne Schuss: Bereitschaft (Gefecht), Pflege (See), entspannt (Hafen) – die Tätigkeit folgt dem Kontext
    const want: NpcClip = x.moored ? 'Idle_A' : x.foeNear ? 'Idle_B' : 'Working_B';
    if (a.slot && a.slot.clip !== want && a.slot.clip !== 'Interact') {
      this.hold(a, x.moored ? null : 'wischer');
      this.play(a, want, want === 'Working_B' ? 0.7 : 1);
    }
    if (want !== 'Working_B') this.idleLook(a, dt);
  }

  /** Schuss einer Seite (Zähler `Ship.fireSeq`): nur die Kanoniere dieser Seite zünden, leicht versetzt */
  private volleys() {
    const s = this.host.ship();
    for (let i = 0; i < 2; i++) {
      if (s.fireSeq[i] === this.fireSeen[i]) continue;
      this.fireSeen[i] = s.fireSeq[i];
      // 5.0a-2: jedes Rohr zählt einzeln hoch – nur der erste Schuss einer Breitseite startet den Drill (sonst begann er bei jedem Rohr neu)
      if (this.clock - this.volleyAt[i] < DECK.volleyGap) continue;
      this.volleyAt[i] = this.clock;
      const side = i === 0 ? 1 : -1;
      this.stats.volleys++;
      const rel = this.sense.reload[i];
      const g = this.graph;
      if (!g) continue;
      for (const a of this.agents) {
        if (!a.slot || a.mode !== 'work' || a.near || a.node < 0) continue;
        const n = g.nodes[a.node];
        if (n.tag !== 'gun' || n.side !== side) continue;
        a.drill = 'fire';
        a.drillT = -rnd(DECK.gunDelay);
        a.reloadMax = Math.max(rel, s.reloadL, s.reloadR, 0.5);
        a.fuseDue = false;
        this.hold(a, null);
        this.play(a, 'Idle_B', 1.2);
      }
    }
  }

  /**
   * Segel: Kurs ändern, Tuch setzen/reffen, Wenden, Sturm = Hand über Hand an den Belegnägeln (Arme über die Zielführung in `render`);
   * sonst Tauwerk aufschießen oder Tuch flicken
   */
  private workSails(a: Agent, dt: number) {
    const act = a.act;
    if (act === 'haul') {
      if (a.slot && a.slot.clip !== 'Idle_B') { this.hold(a, null); this.play(a, 'Idle_B'); }
      a.haulT += dt;
      a.ropeT -= dt;
      if (a.ropeT <= 0) { a.ropeT = DECK.ropeEvery * (0.85 + Math.random() * 0.3); this.stats.ropes++; if (this.visible) crewRope(this.soundVol(a, 0.14, 26)); }
      this.stats.hauls++;
      a.look = 1; a.lkx = a.x + Math.sin(a.yaw) * 0.6; a.lky = a.y + 2.2; a.lkz = a.z + Math.cos(a.yaw) * 0.6;
      return;
    }
    const want: NpcClip = act === 'mend' ? 'Working_A' : 'Working_C';
    if (a.slot && a.slot.clip !== want) { this.hold(a, null); this.play(a, want, act === 'mend' ? 0.6 : 0.7); }
    this.idleLook(a, dt);
  }

  /** Rundgang: Lecks im Unterdeck (mit dem Hammer, gelegentlich klopfen) oder an der Reling (wachsam); Pause, dann weiter */
  private workPatrol(a: Agent, n: { tag: NavTag | null; key: number }, dt: number, done: boolean) {
    if (a.tag === 'breach') {
      if (a.knock) {
        if (a.slot && a.slot.clip !== 'Hammering') { this.hold(a, 'hammer'); this.play(a, 'Hammering', 0.9); }
        if (this.hammerBeat(a, false)) this.stats.patrolKnocks++;
      } else if (done || (a.slot && a.slot.clip !== 'Idle_A' && a.slot.clip !== 'Idle_B')) { this.hold(a, 'hammer'); this.play(a, 'Idle_A'); }
    } else {
      if (done || (a.slot && a.slot.clip !== 'Idle_A' && a.slot.clip !== 'Idle_B')) { this.hold(a, null); this.play(a, 'Idle_B'); }
      this.idleLook(a, dt);
    }
    a.stopT -= dt;
    if (a.stopT > 0) return;
    const next = this.patrolNode(a, a.tag, n.key);
    if (next < 0) { a.stopT = 1; return; }
    this.unclaim(a);
    if (a.tag === 'rail') this.claims.set(next, a.uid);
    a.target = next;
    this.route(a);
  }

  /** Eimerkette: Ankunft am Schöpfplatz (bücken, schöpfen) bzw. an der Reling (außenbords drehen) */
  private bucketArrive(a: Agent, side: number) {
    this.hold(a, 'eimer');
    if (a.bp === BP.down) {
      // kein Schöpfen in die Luft: ohne Wasser zurück auf den Warteplatz
      if (this.sense.waterL < HULL_DAMAGE.cycleL * 0.01) { this.endChain(a); return; }
      a.bp = BP.scoop;
      this.playOnce(a, 'PickUp');
      return;
    }
    if (a.bp === BP.up) { a.bp = BP.turn; a.throwSide = side || (a.x >= 0 ? 1 : -1); this.play(a, 'Idle_B'); }
  }

  private workBucket(a: Agent, n: { tag: NavTag | null; face: number; side: number }, _dt: number, done: boolean) {
    const sl = a.slot!;
    if (sl.tool !== 'eimer') this.hold(a, 'eimer');
    switch (a.bp) {
      case BP.scoop: {
        const p = sl.clip === 'PickUp' ? sl.char.progress : 1;
        if (!a.full && p >= DECK.scoopAt) {
          if (this.sense.waterL < 1) { this.stats.airScoops++; this.endChain(a); return; }
          a.full = true; a.dipDue = true; this.stats.scoops++;
        }
        if (done || sl.clip !== 'PickUp') {
          if (!a.full) { this.endChain(a); return; }
          // hinauf zur nächsten freien Reling
          this.unclaim(a);
          const r = this.freeNode(a, 'rail', () => false, 0, false);
          if (r < 0) { this.play(a, 'Idle_A'); return; }
          a.bp = BP.up; a.target = r;
          this.claims.set(r, a.uid);
          this.route(a);
        }
        return;
      }
      case BP.turn: {
        a.look = 1; a.lkx = a.x + (n.side || a.throwSide) * 6; a.lky = a.y - 1.5; a.lkz = a.z;
        const err = Math.abs(wrap(n.face - a.yaw));
        if (err < 0.12) { a.bp = BP.throw; this.playOnce(a, 'Interact'); }
        return;
      }
      case BP.throw: {
        const p = sl.clip === 'Interact' ? sl.char.progress : 1;
        if (a.full && p >= DECK.throwAt) {
          a.full = false; a.splashDue = true;
          const got = ShipDamageControlAPI.applyBailLiters(this.host.ship() as never, HULL_DAMAGE.cycleL);
          this.stats.throws++; this.stats.bailedL += got;
        }
        if (done || sl.clip !== 'Interact') {
          a.look = 0;
          if (this.sense.waterL < 1) { this.endChain(a); return; }
          this.unclaim(a);
          const k = this.scoopNode(a);
          if (k < 0) { this.endChain(a); return; }
          a.bp = BP.down; a.target = k;
          this.claims.set(k, a.uid);
          this.route(a);
        }
        return;
      }
      default:
        if (done) this.play(a, 'Idle_A');
    }
  }

  /** Kette beenden: zurück auf den Warteplatz (die Planung vergibt ihn im nächsten Takt) */
  private endChain(a: Agent) {
    a.bp = BP.none; a.full = false; a.look = 0;
    this.unclaim(a);
    a.target = -1; a.task = 'post'; a.tag = 'pump'; a.near = true;
    this.thinkT = 0;
    this.play(a, 'Idle_A');
  }

  /** Blickrichtung zum Feind im Schiffsraum, höchstens 63° neben der Richtung des Platzes */
  private foeYaw(a: Agent, face: number | null): number {
    const dg = this.host.deck(), e = this.foe;
    if (!dg || !e) return face ?? a.yaw;
    const m = dg.drawnMatrix(), dx = e.ship.x - m[12], dz = e.ship.z - m[14];
    // Peilung vom Platz der Figur aus (nicht von der Schiffsmitte: am Bug oder Heck wich sie sonst um bis zu 35° ab)
    const lx = m[0] * dx + m[2] * dz - a.x, lz = m[8] * dx + m[10] * dz - a.z;
    const b = Math.atan2(lx, lz);
    if (face === null) return b;
    const d = wrap(b - face);
    return face + Math.max(-1.1, Math.min(1.1, d));
  }

  /** Leben am Platz: Gewicht verlagern (Idle_A ↔ Idle_B), umschauen (See, Takelage, Kameraden), sonst geradeaus */
  private idleLife(a: Agent, n: { tag: NavTag | null; face: number }, dt: number) {
    const sl = a.slot;
    if (!sl) return;
    if (sl.clip === 'Idle_A' || sl.clip === 'Idle_B') {
      a.swapT -= dt;
      if (a.swapT <= 0) { a.swapT = rnd(DECK.swap); this.play(a, sl.clip === 'Idle_A' ? 'Idle_B' : 'Idle_A'); }
    }
    if (n.tag === 'lookout') { a.look = 1; a.lkx = a.x + Math.sin(n.face) * 60; a.lky = a.y + 6; a.lkz = a.z + Math.cos(n.face) * 60; return; }
    if (a.act === 'aim') { a.look = 2; return; }
    this.idleLook(a, dt);
  }

  private idleLook(a: Agent, dt: number) {
    a.lookT -= dt;
    if (a.lookT > 0) return;
    a.lookT = rnd(DECK.lookEvery);
    const r = Math.random();
    if (r < 0.3) { a.look = 0; return; }
    if (r < 0.55) {
      // hinaus aufs Meer (zur nahen Seite)
      const sd = a.x >= 0 ? 1 : -1, ang = (Math.random() - 0.5) * 1.4;
      a.look = 1; a.lkx = a.x + sd * Math.cos(ang) * 40; a.lky = a.y + 1.5; a.lkz = a.z + Math.sin(ang) * 40;
      return;
    }
    if (r < 0.75) { a.look = 1; a.lkx = a.x * 0.3; a.lky = a.y + 9; a.lkz = a.z + (Math.random() - 0.5) * 6; return; }
    // ein Kamerad in der Nähe
    let best: Agent | null = null, bd2 = 64;
    for (const o of this.agents) {
      if (o === a || !o.slot || o.mode === 'gone' || o.zone !== a.zone) continue;
      const d = (o.x - a.x) ** 2 + (o.z - a.z) ** 2;
      if (d < bd2 && d > 0.5) { bd2 = d; best = o; }
    }
    if (best) { a.look = 1; a.lkx = best.x; a.lky = best.y + 1.55; a.lkz = best.z; } else a.look = 0;
  }

  /** Lautstärke eines Crew-Klangs nach Abstand zur Kamera (die prozeduralen Klänge sind nicht räumlich) */
  private soundVol(a: Agent, vol: number, range: number): number {
    const dg = this.host.deck(), cam = this.host.camera();
    if (!dg) return 0;
    dg.pointWith(dg.drawnMatrix(), a.x, a.y + 1, a.z, _w2);
    const d = Math.hypot(_w2.x - cam.x, _w2.y - cam.y, _w2.z - cam.z);
    return vol * clamp01(1 - d / range);
  }

  /** Hammer trifft (Takt des Clips): Funken und Späne an der Bordwand, Klopfen; true = Schlag in diesem Takt */
  private hammerBeat(a: Agent, chips: boolean): boolean {
    const sl = a.slot;
    if (!sl) return false;
    const act = sl.char.currentAction;
    if (!act || sl.clip !== 'Hammering') return false;
    const u = (act.time / Math.max(1e-3, act.getClip().duration)) % 1;
    let hit = false;
    if (sl.hammerPrev < HAMMER_HIT && u >= HAMMER_HIT && this.visible) {
      const dg = this.host.deck();
      if (dg) {
        const fx = Math.sin(a.yaw) * 0.55, fz = Math.cos(a.yaw) * 0.55;
        dg.pointWith(dg.drawnMatrix(), a.x + fx, a.y + 0.75, a.z + fz, _w);
        const v = this.host.vfx();
        v.burst('spark', _w.x, _w.y, _w.z, chips ? 7 : 3, 2.4, _col.set('#FFC36A'), bu(0.6, 0.6, 0.32, 0.05, 6));
        if (chips) v.burst('splinter', _w.x, _w.y, _w.z, 3, 1.6, CHIPS, bu(0.8, 0.05, 0.7, 0.08, 14));
        this.stats.sparks++;
        if (!bank.play('ship.nail', { at: _w, vol: chips ? 0.6 : 0.4, rate: 0.92 + Math.random() * 0.16, prio: 1, inside: true, cooldownMs: 90 })) crewKnock(chips ? 0.12 : 0.08);
        this.stats.knocks++;
        hit = true;
      }
    }
    sl.hammerPrev = u;
    return hit;
  }

  /** Reling-Effekte: Offiziere an der Reling schießen im Gefecht in ihrem Archetyp auf Feinde unter 88 m; der Kapitän, wenn Kanoniere besetzt sind */
  private railFire(dt: number) {
    const h = this.host, dg = h.deck();
    if (!dg || this.context !== 'gefecht') return;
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
    // der Kapitän an der Reling (zu Fuß an Deck, nicht am Steuer): sein Klassen-Archetyp, solange die Kanonen besetzt sind
    if (this.cmd.plan.feuer > 0 && h.player(_pl)) {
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
        if (!a.slot || a.mode !== 'work' || this.busy(a)) continue;
        this.playOnce(a, 'Interact');
        a.cheerT = 1.6;
        n++;
      }
      if (n && this.visible) { crewShout(1.05, 0.2, true); setTimeout(() => crewShout(0.9, 0.16, true), 180); }
      this.stats.cheers++;
    } else if (e === 'order') this.thinkT = 0;
  }

  /** Mitten in einer Arbeit, die nicht für Jubel oder Rufe unterbrochen wird */
  private busy(a: Agent): boolean {
    return a.task === 'repair' || a.task === 'bucket' || a.drill !== 'idle' || a.act === 'haul';
  }

  /** seltene Rufe und Gespräche an Deck */
  private lifeCalls(dt: number) {
    this.shoutT -= dt;
    if (this.shoutT > 0 || !this.visible) return;
    this.shoutT = DECK.shoutEvery[0] + Math.random() * (DECK.shoutEvery[1] - DECK.shoutEvery[0]);
    const list = this.agents.filter((a) => a.slot && a.mode === 'work' && !this.busy(a));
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
    this.slots.push({ char: c, female: look.gender === 'female', member: '', acc: -Math.random() * 0.05, clip: '', onceDone: false, tool: null, tools: {}, hammerPrev: 0, dressedFor: o?.uid ?? s?.uid ?? '', ticked: false, near: true });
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

  /** Schleifen-Clip mit Überblenden 0,3 s, Abspieltempo ± 8 % und eigener Phase je Figur */
  private play(a: Agent, clip: NpcClip, speed = 1) {
    const sl = a.slot;
    if (!sl || !npcClipAllowed(clip)) return;
    const rate = speed * a.rate;
    if (sl.clip === clip) { const act = sl.char.currentAction; if (act) act.timeScale = rate; return; }
    sl.clip = clip;
    const act = sl.char.playClip(clip, { loop: true, fade: DECK.fade[0], speed: rate });
    if (act) act.time = a.phase * act.getClip().duration;
  }
  private playOnce(a: Agent, clip: NpcClip) {
    const sl = a.slot;
    if (!sl || !npcClipAllowed(clip)) return;
    sl.clip = clip;
    sl.onceDone = false;
    sl.char.playClip(clip, { loop: false, fade: DECK.fade[1], speed: a.rate, restart: true, onDone: () => { if (a.slot === sl && sl.clip === clip) { sl.clip = ''; sl.onceDone = true; } } });
  }
  /** Clip und Werkzeug nach Platz und Tätigkeit (nach Einmal-Clips, Ankunft) */
  private resume(a: Agent) {
    const n = a.node >= 0 ? this.graph?.nodes[a.node] : null;
    const tag = n?.tag ?? 'idle';
    const x = this.sense;
    let clip: NpcClip = a.near ? 'Idle_A' : WORK[tag] ?? 'Idle_A', speed = 1;
    let tool: ToolId | null = null;
    switch (a.act) {
      case 'toolWait': case 'patrol': case 'patch': tool = 'hammer'; clip = a.act === 'patch' ? 'Hammering' : 'Idle_A'; break;
      case 'bucketWait': case 'chain': tool = 'eimer'; clip = 'Idle_A'; break;
      case 'aim': tool = 'entermesser'; clip = 'Idle_B'; break;
      case 'gunReady': case 'gunTend': case 'gunReload':
        if (tag === 'gun' && !a.near) { clip = x.moored ? 'Idle_A' : x.foeNear ? 'Idle_B' : 'Working_B'; speed = clip === 'Working_B' ? 0.7 : 1; tool = x.moored ? null : 'wischer'; }
        break;
      case 'haul': clip = tag === 'pins' && !a.near ? 'Idle_B' : 'Idle_A'; break;
      case 'mend': clip = tag === 'pins' && !a.near ? 'Working_A' : 'Idle_A'; speed = 0.6; break;
      case 'coil': clip = tag === 'pins' && !a.near ? 'Working_C' : 'Idle_A'; speed = 0.7; break;
      default:
        if (tag === 'lookout') tool = 'fernrohr';
    }
    this.hold(a, tool);
    this.play(a, clip, speed);
  }
  private playWalk(a: Agent) {
    const sl = a.slot;
    if (!sl || sl.clip === 'walk') return;
    sl.clip = 'walk';
    sl.char.play('walk', { fade: DECK.fade[2] });
    // Werkzeug, das zur Tätigkeit gehört, bleibt in der Hand (Eimer, Planke, Hammer); sonst die freie Hand
    const keep = a.task === 'bucket' ? 'eimer' : a.task === 'repair' && a.hand.planks > 0 ? 'planke' : a.task === 'repair' || (a.task === 'patrol' && a.tag === 'breach') ? 'hammer' : a.act === 'aim' ? 'entermesser' : null;
    this.hold(a, keep);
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
    if (!t) { const mk = this.makeTool(id); if (!mk) { sl.tool = null; return; } t = sl.tools[id] = mk; }
    t.position.set(0, 0, 0); t.quaternion.identity();
    hand.add(t);
    sl.char.rigX?.setHand('r', 'griff');
  }

  private makeTool(id: ToolId): Group | null {
    const g = new Group();
    g.name = `crew_${id}`;
    const s = this.host.ship();
    if (id === 'hammer' || id === 'eimer') {
      const parts = s.model.gm?.tools.get(id);
      if (!parts || !parts.length) return null;
      for (const m of parts) { const c = new Mesh(m.geometry, m.material); c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); c.castShadow = true; c.userData.noOutline = true; g.add(c); }
      if (id === 'eimer') {
        this.waterMat ??= bilgeMaterial();
        const w = new Mesh(_waterGeo, this.waterMat);
        w.position.set(0, -0.53 + 0.255, 0);
        w.userData.noOutline = true;
        w.castShadow = false;
        w.renderOrder = 5;
        w.visible = false;
        g.userData.water = w;
        g.add(w);
      }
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
    this.shadows?.hide();
  }

  // ------------------------------------------------------------------ Darstellung (je Bild)

  /**
   * Figuren auf die gezeichneten Planken setzen (Rumpfmatrix des Bildes), Gasse und Rückstoß als Versatz, Blick voraus bzw. auf das Ziel der
   * Tätigkeit, Gegenlehnen gegen die Decksneigung, Arme über die Zielführung (Segel holen, Entermesser), Eimer hängt lotrecht, Kontaktschatten.
   * Animation nach Abstand gestaffelt (unter 14 m jedes Bild, bis 40 m 30 Hz, dahinter 15 Hz). `alpha` = Anteil zwischen den Logikschritten.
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
    this.shadows ??= new CrewShadows(h.scene);
    const t0 = performance.now();
    this.shadows.begin();
    const storm = this.sense.storm, L = DECK.lean;
    let shown = 0;
    for (const a of this.agents) {
      const sl = a.slot;
      if (!sl) continue;
      const ch = sl.char;
      if (a.mode === 'gone' || a.node < 0) { ch.holder.visible = false; continue; }
      a.seen = true;
      const n = this.graph.nodes[a.node];
      // Rückstoß-Schritt: von der Kanone weg nach innen
      const rec = a.rk > 0 && n.tag === 'gun' ? -(n.side || 1) * DECK.recoil.dist * easeOut(a.rk) : 0;
      const x = a.px + (a.x - a.px) * alpha + a.pox + (a.ox - a.pox) * alpha + rec;
      const z = a.pz + (a.z - a.pz) * alpha + a.poz + (a.oz - a.poz) * alpha;
      const y = a.py + (a.y - a.py) * alpha;
      dg.pointWith(m, x, y, z, _w);
      const yl = a.pyaw + wrap(a.yaw - a.pyaw) * alpha;
      const sx = Math.sin(yl), cz = Math.cos(yl);
      const yaw = Math.atan2(m[0] * sx + m[8] * cz, m[2] * sx + m[10] * cz);
      ch.holder.position.set(_w.x, _w.y, _w.z);
      ch.holder.rotation.y = yaw;
      if (!ch.holder.visible) ch.holder.visible = true;
      // Geh-Takt exakt aus dem Tempo (kein Gleiten beim Anlaufen und Bremsen)
      if (a.mode === 'walk') ch.setLocoSpeed(a.vel);
      // Gegenlehnen: Decksneigung quer und längs zur Figur (y-Anteile der Rumpfachsen), im Sturm stärker
      const rX = -cz, rZ = sx;
      const slopeR = rX * m[1] + rZ * m[9], slopeF = sx * m[1] + cz * m[9];
      const gain = L.gain * (1 + (L.storm - 1) * clamp01(storm));
      const wantR = Math.max(-L.max, Math.min(L.max, slopeR * gain));
      const wantP = Math.max(-L.pitch, Math.min(L.pitch, slopeF * gain + L.brace * clamp01(storm) + Math.abs(slopeR) * 0.35));
      const lk = 1 - Math.exp(-frameDt * L.k);
      a.leanR += (wantR - a.leanR) * lk; a.leanP += (wantP - a.leanP) * lk;
      if (Math.abs(a.leanR) > this.stats.leanMax) this.stats.leanMax = Math.abs(a.leanR);
      if (ch.rigX) { ch.rigX.extraRoll = LEAN_SIGN * a.leanR; ch.rigX.extraPitch = a.leanP; }
      // Blick: beim Gehen 2,6 m voraus (auf Treppen mit der Neigung), sonst Ziel der Tätigkeit
      if (a.mode === 'walk') {
        const nn = this.graph.nodes[a.next];
        const slope = a.stair ? (nn.y - a.sy) / Math.max(0.3, a.legLen) : 0;
        dg.pointWith(m, x + sx * DECK.lookAhead, y + 1.5 + slope * DECK.lookAhead, z + cz * DECK.lookAhead, _w2);
        ch.lookAt(_w2.x, _w2.y, _w2.z);
      } else if (a.look === 2 || (a.act === 'aim' && this.foe)) {
        const e = this.foe;
        if (e) ch.lookAt(e.ship.x, 3, e.ship.z); else ch.lookAt(null);
      } else if (a.look === 1) {
        dg.pointWith(m, a.lkx, a.lky, a.lkz, _w2);
        ch.lookAt(_w2.x, _w2.y, _w2.z);
      } else ch.lookAt(null);
      // Animation nach Abstand zur Kamera
      const dc = Math.hypot(_w.x - cam.x, _w.y - cam.y, _w.z - cam.z);
      sl.acc += frameDt;
      const every = dc < DECK.near ? 0 : dc < DECK.far ? 1 / 30 : 1 / 15;
      sl.ticked = false;
      if (sl.acc >= every) { ch.update(sl.acc); sl.acc = 0; sl.ticked = true; if (every) this.stats.animThrottled++; else this.stats.animFull++; }
      // Arme nach dem Clip: Hand über Hand am Tau, Entermesser zum Feind
      if (sl.ticked && a.mode === 'work') {
        if (a.act === 'haul' && n.tag === 'pins' && !a.near && a.station === 'segel') this.haulArms(a, ch, m, dg, x, y, z, sx, cz);
        else if (a.act === 'aim' && this.foe && sl.tool === 'entermesser' && dc < DECK.far) this.aimArm(ch, m, dg, x, y, z);
      }
      // Eimer: lotrecht am Bügel, beim Schöpfen und Werfen gekippt; Wasser nur, wenn wirklich geschöpft
      if (sl.tool === 'eimer') this.bucketPose(a, sl, yaw, dc);
      // Zündung: Funke am Zündloch und Zischen (einmal je Kanonier und Salve)
      if (a.fuseDue) { a.fuseDue = false; this.fuseFx(a, n, m, dg, dc); }
      // Kontaktschatten (Deck- bzw. Treppenebene)
      if (dc < CREW_SHADOW.fadeTo) this.shadow(a, m, x, y, z, dc);
      shown++;
      // Mythische Offiziere: dezente Aura aus den vorhandenen Effekten
      if (a.officer && dc < 45 && Math.random() < frameDt * 2) {
        const def = officerDef(a.officer.def);
        if (def?.rarity === 'mythisch') { const A = RAIL_ARCHETYPES[def.archetype]; h.vfx().auraSwirl(_w.x, _w.y + 0.9, _w.z, _col.set(A.core), _col2.set(A.spark), 0.35, 0.5); }
      }
    }
    this.shadows.end();
    this.stats.shadows = this.shadows.stats.drawn;
    this.stats.shown = shown;
    // Dauer der ganzen Crew-Darstellung dieses Bildes (Lage, Animation, Arme, Werkzeug, Effekte, Schatten)
    this.stats.renderMs = performance.now() - t0;
  }

  /** Hand über Hand: beide Hände am Tau vor der Brust, abwechselnd oben greifen und nach unten ziehen (Knochen-Zielführung) */
  private haulArms(a: Agent, ch: Character, m: ArrayLike<number>, dg: DeckGround, x: number, y: number, z: number, sx: number, cz: number) {
    const H = DECK.haul, rX = -cz, rZ = sx;
    for (let i = 0; i < 2; i++) {
      const u = ((a.haulT / H.cycle + i * 0.5) % 1 + 1) % 1;
      // ziehen: oben → unten (gleichmäßig), dann schnell wieder hinauf
      const hgt = u < H.pull ? H.hi - (H.hi - H.lo) * easeInOut(u / H.pull) : H.lo + (H.hi - H.lo) * easeInOut((u - H.pull) / (1 - H.pull));
      const side = i === 0 ? -1 : 1;
      const back = u < H.pull ? 0 : 0.06 * Math.sin(((u - H.pull) / (1 - H.pull)) * Math.PI);
      dg.pointWith(m, x + sx * (H.ahead - back) + rX * H.apart * side, y + hgt, z + cz * (H.ahead - back) + rZ * H.apart * side, _w2);
      _ik.set(_w2.x, _w2.y, _w2.z);
      ch.reach(side < 0 ? 'l' : 'r', _ik);
    }
    this.stats.haulIk++;
  }

  /** Entermesser in Richtung des Feindschiffs (Hand auf Brusthöhe, 45 cm vor dem Körper) */
  private aimArm(ch: Character, m: ArrayLike<number>, dg: DeckGround, x: number, y: number, z: number) {
    const e = this.foe!;
    dg.pointWith(m, x, y + 1.3, z, _w2);
    const dx = e.ship.x - _w2.x, dz = e.ship.z - _w2.z, d = Math.hypot(dx, dz) || 1;
    _ik.set(_w2.x + (dx / d) * 0.45, _w2.y, _w2.z + (dz / d) * 0.45);
    ch.reach('r', _ik);
    this.stats.aimIk++;
    this.stats.aims++;
  }

  /** Eimer am Bügel: lotrecht in der Welt (9 cm neben dem Bein), beim Schöpfen nach vorn gekippt, beim Wurf weit vor und hoch */
  private bucketPose(a: Agent, sl: Slot, yawW: number, dc: number) {
    const tool = sl.tools.eimer;
    const hand = sl.char.sockets.node('mainHand');
    if (!tool || !hand) return;
    hand.updateWorldMatrix(true, false);
    hand.matrixWorld.decompose(_p, _q, _s);
    const sc = _s.x || 1;
    _qInv.copy(_q).invert();
    let k = 0, tip = 0;
    if (a.bp === BP.scoop && sl.clip === 'PickUp') tip = 0.55 * Math.sin(clamp01(sl.char.progress / 0.9) * Math.PI);
    else if (a.bp === BP.throw && sl.clip === 'Interact') {
      const u = sl.char.progress, T = DECK.throwAt;
      k = u < T ? Math.sin((u / T) * Math.PI * 0.5) : Math.max(0, 1 - ((u - T) / (1 - T)) * 1.4);
      tip = k * 1.75;
    }
    const fx = Math.sin(yawW), fz = Math.cos(yawW);
    _q2.setFromAxisAngle(_axisY, yawW).multiply(_qTip.setFromAxisAngle(_axisX, tip));
    _t.set(0, BUCKET_MID, 0).applyQuaternion(_q2);
    _v.set(-fz * 0.09 + fx * 0.25 * k, BUCKET_MID + 0.18 * k, fx * 0.09 + fz * 0.25 * k).sub(_t);
    tool.quaternion.copy(_qInv).multiply(_q2);
    tool.position.copy(_v).applyQuaternion(_qInv).multiplyScalar(1 / sc);
    const w = tool.userData.water as Mesh | undefined;
    if (w) w.visible = a.full;
    // Schöpfen: Tropfen am Eimer; Wurf: Wasserbogen strikt außenbords und Platschen
    if (a.dipDue) {
      a.dipDue = false;
      if (dc < 30) {
        const v = this.host.vfx();
        v.burst('drop', _p.x + fx * 0.2, _p.y - 0.45, _p.z + fz * 0.2, 6, 1.2, WATER, bu(0.6, 0.07, 0.45, 0.12, 12));
        crewSplash(0.12 * clamp01(1 - dc / 30), 0.45);
      }
    }
    if (a.splashDue) {
      a.splashDue = false;
      const dg = this.host.deck();
      if (dg && dc < 60) {
        const m = dg.drawnMatrix(), sd = a.throwSide;
        // außenbords = Querachse des Rumpfs zur Seite der Reling
        const ox = m[0] * sd, oz = m[2] * sd, ol = Math.hypot(ox, oz) || 1;
        const lx = _p.x + fx * 0.35, ly = _p.y + 0.05, lz = _p.z + fz * 0.35;
        const v = this.host.vfx();
        v.burst('drop', lx, ly, lz, 18, 4.2, WATER, bd(ox / ol, 0.42, oz / ol, 0.84, 0.6, 0.09, 1.1));
        v.burst('mist', lx, ly, lz, 5, 1.6, MIST, bd(ox / ol, 0.2, oz / ol, 0.6, 0.3, 0.55, 0.8));
        crewSplash(0.32 * clamp01(1 - dc / 60), 1);
      }
    }
  }

  /** Funke am Zündloch und leiser Zündschnur-Zisch (das Krachen kommt vom Schiff selbst) */
  private fuseFx(a: Agent, n: { side: number; x: number; z: number }, m: ArrayLike<number>, dg: DeckGround, dc: number) {
    if (dc > 50) return;
    const side = n.side || 1;
    // Zündloch: am Bodenstück der Lafette, 45 cm außenbords und 55 cm voraus des Kanoniers
    dg.pointWith(m, n.x + side * 0.45, a.y + 0.92, n.z + 0.55, _w2);
    this.host.vfx().burst('spark', _w2.x, _w2.y, _w2.z, 6, 1.8, _col.set('#FFD27A'), bu(0.9, 0.35, 0.25, 0.04, 4));
    this.stats.fuses++;
    if (this.fuseT <= 0) { this.fuseT = 0.12; crewFuse(0.14 * clamp01(1 - dc / 50)); }
  }

  /** Kontaktschatten: Scheibe in der Deckebene (auf Treppen in der Rampenebene), 2 cm über den Planken, in der Ferne kleiner */
  private shadow(a: Agent, m: ArrayLike<number>, x: number, y: number, z: number, dc: number) {
    const C = CREW_SHADOW;
    const k = dc <= C.fadeFrom ? 1 : 1 - (dc - C.fadeFrom) / (C.fadeTo - C.fadeFrom);
    // Achsen im Schiffsraum: b = längs der Treppe (sonst z), x = quer, n = Normale
    let bx = 0, by = 0, bz = 1;
    if (a.mode === 'walk' && a.stair) {
      const nn = this.graph!.nodes[a.next];
      const dx = nn.x - a.sx, dy = nn.y - a.sy, dz = nn.z - a.sz, l = Math.hypot(dx, dy, dz) || 1;
      bx = dx / l; by = dy / l; bz = dz / l;
    }
    // x = (0,1,0) × b, n = b × x
    let xx = bz, xz = -bx;
    const xl = Math.hypot(xx, xz) || 1;
    xx /= xl; xz /= xl;
    const nx = by * xz, ny = bz * xx - bx * xz, nz = -by * xx;
    dg2(m, xx, 0, xz, _t); dg2(m, nx, ny, nz, _v); dg2(m, bx, by, bz, _s);
    this.host.deck()!.pointWith(m, x, y, z, _w2);
    this.shadows!.put(_w2.x, _w2.y, _w2.z, _t.x, _t.y, _t.z, _v.x, _v.y, _v.z, _s.x, _s.y, _s.z, k);
  }

  /** Wie viele Figuren der Pool belegt (Prüfungen) */
  counts() {
    let busy = 0;
    for (const s of this.slots) if (s.member) busy++;
    return { pool: this.slots.length, busy, agents: this.agents.length, shown: this.stats.shown };
  }

  /** Prüfrunde: was jede Figur gerade tut */
  roster() {
    return this.agents.map((a) => ({ uid: a.uid, officer: !!a.officer, station: a.station, act: a.act, task: a.task, tag: a.tag, mode: a.mode, bp: a.bp, full: a.full, drill: a.drill, clip: a.slot?.clip ?? '', tool: a.slot?.tool ?? null, zone: a.zone, x: a.x, z: a.z, y: a.y, lane: a.lane, ox: a.ox, oz: a.oz, yaw: a.yaw, node: a.node }));
  }

  /** Alles abbauen (Spielstand gewechselt) */
  dispose() {
    for (const s of this.slots) { this.stow(s); s.char.holder.removeFromParent(); s.char.dispose(); }
    this.slots.length = 0;
    this.agents.length = 0;
    this.claims.clear();
    this.graph = null; this.graphKey = '';
    this.shadows?.dispose(); this.shadows = null;
    (this.waterMat as { dispose?: () => void } | null)?.dispose?.();
    this.waterMat = null;
  }
}

/**
 * Richtung des Gegenlehnens auf `CharacterRig.extraRoll`: die Figur lehnt sich zur höheren Seite des Decks (gemessen im Browser: +1 kippt den
 * Kopf zur rechten Seite der Figur)
 */
export const LEAN_SIGN = 1;

/** Richtung aus dem Schiffsraum in die Welt (nur Drehung der Rumpfmatrix) */
function dg2(m: ArrayLike<number>, x: number, y: number, z: number, out: Vector3) {
  out.set(m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z);
  const l = out.length() || 1;
  out.multiplyScalar(1 / l);
}
function wrap(a: number) { return Math.atan2(Math.sin(a), Math.cos(a)); }
/** gedämpfte Drehung: Anteil je Takt aus der Zeitkonstante, höchstens `max` rad/s (kein Einrasten, kein Peitschen) */
export function damp(from: number, to: number, k: number, max: number, dt: number) {
  const d = wrap(to - from);
  const s = d * (1 - Math.exp(-k * dt)), lim = max * dt;
  return from + (s > lim ? lim : s < -lim ? -lim : s);
}
function easeOut(t: number) { return 1 - (1 - t) * (1 - t); }
function easeInOut(t: number) { const u = clamp01(t); return u * u * (3 - 2 * u); }
