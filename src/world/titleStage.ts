// Bühne des Startbildschirms (6.0): alles, was in den sieben Kinoszenen neben dem Titelschiff auftritt – die Begleitschiffe der Armada, das
// gegnerische Schiff im Orkan, die ankernde Fregatte, Delfine, Feuerschalen und Crew auf dem Achterdeck; dazu das Vorladen von Hafen und
// Festungsinsel. Die Regie (`titleDirector.ts`) sagt nur, welche Szene läuft und welche bald kommt.
//
// Alles entsteht im Hintergrund des Menüs, eins nach dem anderen und in Häppchen (Schiffe über die Warteschlange des Seesystems), und steht
// danach abgeräumt bereit: ein Schnitt stellt nur noch um. Beim Spielstart baut `stop()` alles wieder ab.
import { BufferAttribute, BufferGeometry, Group, Object3D, Color, Vector3, type Mesh, type MeshBasicMaterial, type PointLight, type Scene } from 'three';
import { ANCHOR, BANKS, DUEL, FLOCK, FRONT, FLOCK_MAX, GEYSER, HITS, PIER, POD, TITLE_ISLAND, WAKE, WEDGE, WEDGE_K, GLOW_ROAD, glowCam, pierX, podSpot, roadOffset, type GlowCam, type PodSpot, type StageShipId } from './titleStagePlan';
import { TITLE_NEEDS, glide, windOf, type TitleNeed, type TitleScenery, type TitleShip, type TitleShot } from './titleDirector';
import { skyCells } from '../render/atmosphere';
import { FaunaSchwarm, leapHeight, loadFauna } from './fauna600';
import { whaleSea } from '../render/wetSkin';
import { createGulls, type GullSwarm } from './gull';
import { archGroup } from './envModels';
import { lightMats } from './architecture';
import { lightningBolt } from './lightningBolt';
import { stageBay, StagePrimer, type PrimeUpload } from './stagePrimer';
import { disposeObject } from '../render/dispose';
import { glowHub, makeEmitter, type GlowEmitter } from '../render/glow';
import { flipbooks } from '../render/vfxFlipbookPool';
import { LAMP_LOOK } from '../render/lamps';
import { battleFx } from '../vfx/battleFx';
import { TitleStern } from './titleStern';
import { Character } from '../entities/character/character';
import type { CharacterAssets } from '../entities/character/assets';
import type { CharacterLook } from '../data/characterParts';
import { officerLook, sailorLook } from '../crew/crewLooks';
import { officerDef } from '../crew/crewOfficers';
import type { Sailor } from '../crew/crewTypes';
import { NPC_LIFE } from '../data/characterRig';
import { SHIP_CLASSES, TITLE_SHIP, factionShipLook, type ShipLook } from '../data/ships';
import type { ShipEvolution } from '../data/shipEvolution';
import { formationOffset } from '../fleet/fleetFormation';
import type { EnemyShip, NavalSystem } from '../naval/naval';
import type { Ship } from '../entities/ship/ship';
import type { ParticleSystem } from './particles';
import type { SmokeSystem } from './smoke';

export interface TitleStageHost {
  readonly scene: Scene;
  readonly outline: () => boolean;
  readonly naval: () => NavalSystem | null;
  readonly assets: () => CharacterAssets | null;
  readonly spray: ParticleSystem;
  readonly smoke: SmokeSystem;
  /** Sturm-Gischt: `dim` = Deckkraft der Fahnen, die der Wind abreißt */
  readonly mist: { dim: number };
  height(x: number, z: number): number;
  /** Schaumring bzw. Leucht-Fontäne an einer Stelle des Meeres */
  splash(x: number, z: number, r: number, power?: number): void;
  /** Spur im Gedächtnis des Meeres von (ax, az) nach (bx, bz): Halbbreite (m), Schaum, Leuchten */
  trace(ax: number, az: number, bx: number, bz: number, r: number, foam: number, glow: number): void;
  /** Lampen aus dem festen Vorrat der Welt leihen (0 = zurückgeben) und die geliehene Lampe `i`, sobald sie dunkel und frei ist */
  lend(n: number): void;
  lamp(i: number): PointLight | null;
  /** ein weicher Gischtschleier mit eigener Bahn: Ort, Geschwindigkeit, Größe, Dauer, Deckkraft, Fallbeschleunigung (Wassersäulen) */
  veil(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, fall: number): void;
  /** Netz des Blitzbands (Vorwärmen) */
  bolt(): Object3D | null;
  /** Lichtstrahlen durch Takelage und Palmen auch bei tiefer Sonne (0 = wie im Spiel) */
  shafts(k: number): void;
  camera(): Vector3;
  /** Hafen von Ankerglück und Insel-Kit laden (einmal; dasselbe Versprechen wie beim Betreten der Welt) */
  harbour(): Promise<void>;
  /** fertige Teile der Welt, die vor ihrer ersten Szene Bild für Bild auf die Grafikkarte sollen (Hafen, Insel-Requisiten), und der Weg dorthin */
  heavy(): Object3D[];
  /** Leute der Stadt (je Figur eigene Kleidung): einzeln vorladen, die Welt schaltet ihre Sichtbarkeit je Bild */
  folk(): Character[];
  upload(): PrimeUpload | null;
  /** die Schattenkarte der Laternen in diesem Bild neu aufnehmen (sonst entstehen ihre Programme erst im ersten Bild einer Nachtszene) */
  lampShadow(): void;
  /** Leuchtkreis an einer Eintauchstelle im leuchtenden Meer, ohne Funkenstoß */
  pool(x: number, z: number, r: number, power: number): void;
  /** Programme eines neuen Objekts im Hintergrund übersetzen */
  warm(o: Object3D): void;
  /** dasselbe mit einem Versprechen, das erfüllt ist, sobald alle Programme bereitstehen */
  warmed(o: Object3D): Promise<void>;
  /** läuft der Startbildschirm gerade? */
  live(): boolean;
  /** Steht diese Insel mit allen Bauten und Requisiten? */
  island(id: string): boolean;
  /** Ist der Browser im Datensparmodus (dann bleibt es bei den Szenen ohne Hafen-Dateien)? */
  lean(): boolean;
}

const tierOf = (id: string) => SHIP_CLASSES.findIndex((c) => c.id === id);
const CROWN: ShipLook = TITLE_SHIP.look;
/** So lange ohne gezeichnetes Titelbild, dann laden wartende Welt-Teile am Stück (ms) */
const BEAT_LOST = 5000;
/** So lange wartet die Bühne insgesamt auf die Kleidung ihrer Leute (s) */
const CREW_PATIENCE = 40;
/** Ausbau der Bühnenschiffe (Gold-Master-Ausstattung der mittleren Stufen) */
const EVO: ShipEvolution = { hullTier: 4, sailTier: 4, cannonTier: 4 };

interface StageShip { readonly id: StageShipId; readonly tier: number; readonly look: ShipLook; readonly name: string; e: EnemyShip | null; asked: boolean; prime: StagePrimer | null }
const shipOf = (id: StageShipId, cls: string, look: ShipLook, name: string): StageShip => ({ id, tier: tierOf(cls), look, name, e: null, asked: false, prime: null });

/** Achterdeck (Schiffskoordinaten relativ zum Ruderplatz): zwei Feuerschalen und fünf Leute der Crew; am Abend gehen dieselben fünf über den Hauptsteg */
const STAGE_OFFICER = 'mira';
const BRAZIERS: readonly (readonly [number, number])[] = [[4.0, 2.5], [-4.0, 2.5]];
const CREW: readonly { look: () => CharacterLook; x: number; z: number; yaw: number; clip: string; speed: number }[] = [
  { look: () => officerLook(officerDef(STAGE_OFFICER)!), x: -2.5, z: 1.5, yaw: 0.35, clip: 'Idle_B', speed: 0.9 },
  { look: () => sailorLook({ ...SAILOR, uid: 'titel1', seed: 0x5a17, outfit: 1, hat: 0 }), x: -4.2, z: 1.35, yaw: -1.35, clip: 'Working_A', speed: 0.92 },
  { look: () => sailorLook({ ...SAILOR, uid: 'titel2', seed: 0x91c3, outfit: 2, hat: 1 }), x: 1.25, z: 2.9, yaw: -0.5, clip: 'Idle_A', speed: 1 },
  { look: () => sailorLook({ ...SAILOR, uid: 'titel3', seed: 0x3b71, outfit: 0, hat: 2, female: true }), x: -3.9, z: 5.2, yaw: 2.5, clip: 'Idle_B', speed: 0.95 },
  { look: () => sailorLook({ ...SAILOR, uid: 'titel4', seed: 0x6e2d, outfit: 3, hat: 0 }), x: 3.7, z: 4.9, yaw: -2.6, clip: 'Idle_A', speed: 0.9 },
];
const SAILOR: Omit<Sailor, 'uid' | 'seed' | 'outfit' | 'hat'> = { name: '', female: false, state: 'fit', woundedUntil: 0, hp: 100, contract: 0, renewals: 0 };

const FAR = 60000;
const _m = new Vector3(), _d = new Vector3();
/** Leuchtnacht: Tropfen von den Delfinen und das Licht des Wassers unter ihnen (Farbe, Stärke) */
const GLOW_DROP = new Color(0.5, 1.5, 1.7), GLOW_LIGHT = new Color(0.1, 0.72, 1), GLOW_LUX = 7;
/** Spritzer eines Delfins: Zahl, Tempo zur Seite, nach oben (m/s), Tropfengröße */
const LEAP_DROPS: readonly (readonly [number, number, number, number])[] = [[30, 1.5, 4.4, 0.028], [16, 1.9, 3.2, 0.05], [6, 1.3, 2.2, 0.08]];
/** Achterdeck: Schein der Heck-Laternen auf den Spiegel (Schiffskoordinaten, Reichweite, Stärke) */
const STERN_LAMP = { at: [[2.7, 9.1, -26.3], [-2.7, 9.1, -26.3]], dist: 12, lux: 13, from: 8.2 } as const, STERN_WARM = new Color(1, 0.6, 0.27);
/** Feuerschein einer Breitseite: zwei geliehene Lampen laufen mit dem Feuer die Bordwand entlang (Bug → Heck, die zweite `lag` s dahinter), weiß-heiß beim Abbrand, dann glutrot verlöschend */
const MUZZLE = { from: 0.32, to: -0.28, aft: -0.2, lag: 0.13, out: 7.5, up: -0.4, dist: 62, lux: 900, last: 0.95, roll: 0.42, gap: 0.04, size: 1.7 } as const, MUZZLE_HOT = new Color(1, 0.8, 0.52), MUZZLE_RED = new Color(1, 0.42, 0.13);
/** So lange nach einem Schnitt ruht das Vorladen (s): die Überblendung läuft ohne Nebenarbeit */
const CUT_CALM = 2.4;

export class TitleStage implements TitleScenery {
  /** Vorbereiten erlaubt (nach der zweiten Vorwärm-Stufe des Menüs) */
  private armed = false;
  private readonly done = new Set<TitleNeed>();
  private readonly failed = new Set<TitleNeed>();
  private job: TitleNeed | null = null;
  private first: readonly TitleNeed[] = [];
  private readonly ships: StageShip[] = [
    shipOf('fregatte', 'fregatte', CROWN, 'Abendwind'), shipOf('fregatte2', 'fregatte', CROWN, 'Sturmvogel'),
    shipOf('galeone', 'galeone', CROWN, 'Goldene Woge'), shipOf('gegner', 'fregatte', factionShipLook('marine'), 'Unbeugsam'),
  ];
  private readonly onStage: StageShip[] = [];
  private pod: FaunaSchwarm | null = null;
  private readonly podAir = new Uint8Array(POD.length);
  /** Möwen der Szenen am Tag (Netz und Programm wie die Möwen der Welt) */
  private gulls: GullSwarm | null = null;
  private readonly bird = new Object3D();
  private crew: Character[] = [];
  private readonly deck = new Group();
  private fires: GlowEmitter[] = [];
  private crewT = 0;
  private readonly pier = new Group();
  private volley = 0; private miss = 0;
  private run = 0;
  /** Zähler für Prüfungen */
  readonly stats: { ships: number; volleys: number; leaps: number; primed: StagePrimer['stats'] | null } = { ships: 0, volleys: 0, leaps: 0, primed: null };

  constructor(private readonly host: TitleStageHost) { this.deck.name = 'titel:achterdeck'; this.pier.name = 'titel:steg'; }

  /** Kulissen ab jetzt im Hintergrund vorbereiten */
  arm() { this.armed = true; }
  /**
   * Der Spieler will ins Spiel: nichts mehr in kleinen Portionen, der Ladebildschirm verdeckt das Bild ohnehin. Gilt bis zum Abbau der Bühne – auch
   * wenn die Vorwärm-Stufe erst danach fertig wird und `arm()` ruft (sonst wartet der Hafen auf Bilder, die hinter dem Ladebild nie kommen).
   */
  rush() { this.hurried = true; while (this.cradles.length) this.release(); }
  private hurried = false;
  /** letztes Bild des Startbildschirms (ms) */
  private beat = 0;
  /** Laden fertige Welt-Teile gerade portionsweise hinter dem Titelbild? */
  get gentle(): boolean { return this.armed && !this.hurried && this.host.live(); }
  /** gerade laufende Vorbereitung (Prüfungen, Ladehinweis im Szenen-Wechsler) */
  get working(): TitleNeed | null { return this.job; }
  get complete(): boolean { return TITLE_NEEDS.every((n) => this.failed.has(n === 'insel' ? 'hafen' : n) || this.ready(n)); }

  ready(n: TitleNeed): boolean {
    if (n === 'insel') return this.done.has('hafen') && this.host.island(TITLE_ISLAND.id);
    return this.done.has(n);
  }

  want(shot: TitleShot) { this.first = shot.needs; }

  /** Ort, dessen Insel jetzt schon gebraucht wird (Streaming), oder null */
  interest(): { x: number; z: number } | null { return this.done.has('hafen') ? TITLE_ISLAND : null; }

  // ---------- Vorbereiten ----------

  /** je Bild im Menü: die laufende Vorbereitung ein Stück weiterführen, sonst die nächste beginnen */
  tick(dt: number) {
    this.beat = performance.now();
    if (!this.armed) return;
    const nav = this.host.naval();
    if (nav && nav.pendingSpawns) nav.pumpIdle();
    this.calm -= dt;
    this.primes.length = 0;
    if (this.calm > 0) return;
    const c = this.cradles[0], s = c ? undefined : this.ships.find((q) => q.prime);
    if (c) { if (this.prime(c.p)) this.release(); } else if (s) this.primeShip(s);
    if (this.job) { if (this.advance(this.job, dt)) { this.done.add(this.job); this.job = null; } return; }
    const open = (n: TitleNeed) => !this.done.has(n) && !this.failed.has(n) && n !== 'insel';
    const n = this.first.find(open) ?? TITLE_NEEDS.find(open);
    if (n) this.begin(n);
  }

  private readonly cradles: { bay: Group; p: StagePrimer; ok: () => void }[] = [];
  /**
   * Ein Welt-Teil, der hinter dem Titelbild fertig wurde und noch versteckt ist, vor seinem ersten Bild auf die Grafikkarte laden (Texturen einzeln,
   * Puffer in Portionen). Erfüllt, sobald alles dort liegt – sofort, wenn der Startbildschirm nicht läuft oder verlassen wird.
   */
  cradle(part: Object3D): Promise<void> {
    if (!this.gentle) return Promise.resolve();
    const bay = stageBay(part);
    this.host.scene.add(bay);
    bay.updateMatrixWorld(true);
    this.beat = performance.now();
    return new Promise((ok) => {
      // Sicherung: zeichnet der Startbildschirm nicht mehr (Editor, Ladebild, verdeckter Tab), wartet niemand auf seine Bilder
      const watch = setInterval(() => { if (performance.now() - this.beat > BEAT_LOST) while (this.cradles.length) this.release(); }, 1000);
      this.cradles.push({ bay, p: new StagePrimer([bay], this.host.upload()), ok: () => { clearInterval(watch); ok(); } });
    });
  }
  private release() {
    const c = this.cradles.shift();
    if (!c) return;
    c.p.stop();
    c.bay.removeFromParent();
    c.ok();
  }

  /** Vorlader, die in diesem Bild etwas zeigen */
  private readonly primes: StagePrimer[] = [];
  private calm = 0;
  private prime(p: StagePrimer): boolean {
    if (p.step()) return true;
    this.primes.push(p);
    return false;
  }

  /** nach dem Ausblenden der Welt, direkt vor dem Zeichnen: was gerade vorlädt, einmal zeigen – auch den Laternen-Schatten */
  late() {
    for (const p of this.primes) {
      p.late();
      if (p.busy) this.host.lampShadow();
    }
  }

  private begin(n: TitleNeed) {
    // Mündungsfeuer, Treffer und Wassersäulen des Gefechts kommen aus dem Flipbook-Pool der Seeschlachten (seine Blätter laden beim ersten Bedarf)
    if (n === 'gegner') { flipbooks().ensure(); flipbooks().ensureBattle().catch(() => {}); }
    // das Blitzband hat vor dem ersten Einschlag keine Eckpunkte: sein Programm entstünde sonst mitten in der Fahrt
    const bolt = n === 'gegner' ? this.host.bolt() : null;
    if (bolt) this.host.warm(bolt);
    const run = this.run, fail = (e: unknown) => { if (run !== this.run) return; console.warn(`Startbildschirm: Kulisse „${n}“ fehlt`, e); this.failed.add(n); if (this.job === n) this.job = null; };
    if (n === 'hafen' && this.host.lean()) { this.failed.add(n); return; }
    this.job = n;
    if (n === 'delfine') {
      loadFauna('delfin').then((m) => {
        if (run !== this.run) return;
        // erst übersetzen, dann in die Szene (sonst wartet das nächste Bild auf das Programm)
        const pod = new FaunaSchwarm('delfin', m, POD.length), on = () => {
          if (run !== this.run) { pod.dispose(); return; }
          this.pod = pod;
          this.host.scene.add(pod.group);
        };
        return this.host.warmed(pod.group).then(on, on);
      }).catch(fail);
    } else if (n === 'hafen') this.host.harbour().then(() => { if (run === this.run) this.harbourUp = true; }, fail);
    else if (n === 'crew') {
      this.crewT = 0;
      const S = this.stern = new TitleStern(SHIP_CLASSES[TITLE_SHIP.tier]), end = () => { if (this.stern === S) this.sternUp = true; };
      this.sternUp = false;
      // die Zier ist Beiwerk: fehlt sie, läuft die Szene ohne
      S.load().then((ok) => (ok ? this.host.warmed(S.root) : undefined)).then(end, (e: unknown) => { console.warn('Startbildschirm: Heckzier fehlt', e); end(); });
    }
  }
  /** Wappen und Namensbretter am Heck des Titelschiffs (geladen und übersetzt: `sternUp`) */
  private stern: TitleStern | null = null;
  private sternUp = false;
  private harbourUp = false;
  private primer: StagePrimer | null = null;
  /** ausstehende Programme der Deck-Leute und Feuerschalen */
  private crewWarm = 0;
  /** zuletzt angelegte Figur, deren Kleidung vielleicht noch lädt; so lange wurde insgesamt gewartet (s) */
  private crewNew: Character | null = null;
  private crewWait = 0;

  private warmCrew(o: Object3D) {
    const run = this.run, end = () => { if (run === this.run) this.crewWarm--; };
    this.crewWarm++;
    this.host.warmed(o).then(end, end);
  }

  /** true = diese Kulisse steht */
  private advance(n: TitleNeed, dt: number): boolean {
    switch (n) {
      case 'delfine': return !!this.pod;
      case 'hafen':
        if (!this.harbourUp) return false;
        if (!this.primer) {
          const who = new Map<Object3D, Character>(this.host.folk().map((c) => [c.holder, c]));
          this.primer = new StagePrimer(this.host.heavy(), this.host.upload(), { roots: [...who.keys()], warm: (o) => this.host.warm(o), ready: (o) => who.get(o)!.dressed }, undefined, this.host.scene);
        }
        if (!this.prime(this.primer)) return false;
        this.stats.primed = this.primer.stats;
        this.primer = null;
        return true;
      case 'insel': return true;
      case 'gegner': return this.build('gegner');
      case 'fregatte': return this.build('fregatte');
      case 'flotte': return this.build('fregatte') && this.build('fregatte2') && this.build('galeone');
      case 'crew': return this.buildCrew(dt);
    }
  }

  /** Bühnenschiff bauen (Warteschlange des Seesystems, ein Schiff nach dem anderen); true = fertig und einmal gezeichnet */
  private build(id: StageShipId): boolean {
    const s = this.ships.find((q) => q.id === id)!, nav = this.host.naval();
    if (s.e) return !s.prime;
    if (s.asked || !nav) return false;
    s.asked = true;
    const run = this.run;
    nav.queuePeer(0, FAR, 0, s.tier, s.look, s.name, [], (e) => {
      if (run !== this.run) { nav.removeEventShip(e); return; }
      e.dormant = true;
      s.e = e;
      this.stats.ships++;
      this.park(s);
      this.host.warm(e.ship.model.group);
      s.prime = new StagePrimer([e.ship.model.group], this.host.upload());
    }, undefined, EVO);
    return false;
  }

  /** Schiff von der Bühne nehmen: es zählt nicht mehr zum Seesystem, zeichnet nichts und seine Laternen liegen weit draußen */
  private park(s: StageShip) {
    const nav = this.host.naval(), e = s.e;
    if (!e) return;
    const i = nav ? nav.enemies.indexOf(e) : -1;
    if (i >= 0) nav!.enemies.splice(i, 1);
    const g = e.ship.model.group;
    e.ship.place(0, FAR, 0); e.ship.speed = 0;
    g.position.set(0, -400, FAR);
    g.updateMatrixWorld(true);
    g.visible = false;
  }

  /** Texturen und Puffer eines neuen Schiffs vor seinem Auftritt hochladen: in Portionen, tief unter dem Meer (unsichtbar) */
  private primeShip(s: StageShip) {
    const e = s.e;
    if (!e || this.onStage.includes(s)) { s.prime?.stop(); s.prime = null; return; }
    const g = e.ship.model.group, c = this.host.camera();
    g.visible = true;
    g.position.set(c.x, -900, c.z);
    g.updateMatrixWorld(true);
    if (this.prime(s.prime!)) { s.prime = null; this.park(s); }
  }

  /** Feuerschalen und Leute des Achterdecks (je Bild höchstens eine Figur) */
  private buildCrew(dt: number): boolean {
    const a = this.host.assets();
    if (!a?.loaded) return false;
    // erst die Kleidung, dann übersetzen und vorladen (sonst entstünde beides im ersten Bild der Szene)
    const fresh = this.crewNew;
    if (fresh) {
      if (!fresh.dressed && (this.crewWait += dt) < CREW_PATIENCE) return false;
      this.crewNew = null;
      this.warmCrew(fresh.holder);
    }
    if (this.crew.length === CREW.length) return this.primeCrew();
    this.crewT -= dt;
    if (this.crewT > 0) return false;
    this.crewT = 0.25;
    if (!this.fires.length) {
      for (const [x, z] of BRAZIERS) {
        const g = archGroup('feuerkorb', lightMats) ?? new Group();
        g.position.set(x, 0, z);
        const top = new Object3D();
        top.position.set(0, 1.12, 0);
        g.add(top);
        this.deck.add(g);
        this.fires.push(Object.assign(makeEmitter('fire', 0, 0, 0, { obj: top, size: 1.05, pool: 0, ground: null, on: 0 }), { smokeK: 0 }));
      }
      this.warmCrew(this.deck);
      return false;
    }
    const d = CREW[this.crew.length], c = new Character(a, d.look(), this.host.outline());
    const life = NPC_LIFE.pirat;
    c.presence({ stance: life.stance, face: life.face, breath: life.breath });
    c.stepVol = 0;
    c.showLamp(false);
    c.holder.position.set(d.x, 0, d.z);
    c.holder.rotation.y = d.yaw;
    c.playClip(d.clip, { loop: true, fade: 0, speed: d.speed });
    this.deck.add(c.holder);
    this.crewNew = c;
    this.crew.push(c);
    return false;
  }
  private crewPrimer: StagePrimer | null = null;

  /** Leute und Feuerschalen einmal einzeln tief unter dem Meer zeichnen, dann liegt alles auf der Grafikkarte */
  private primeCrew(): boolean {
    if (this.crewWarm > 0 || (this.stern && !this.sternUp)) return false;
    const D = this.deck;
    if (!this.crewPrimer && this.stern) D.add(this.stern.root);
    if (!this.crewPrimer) {
      this.crewPrimer = new StagePrimer([], this.host.upload(), { roots: D.children, warm: () => { /* schon übersetzt */ } });
      for (const o of D.children) o.visible = false;
    }
    if (!D.parent) { D.position.set(0, 0, 0); this.host.scene.add(D); }
    if (!this.prime(this.crewPrimer)) return false;
    this.crewPrimer = null;
    for (const o of D.children) o.visible = true;
    this.stern?.root.removeFromParent();
    D.removeFromParent();
    return true;
  }

  // ---------- Szenen ----------

  /** Kennung der Szene, die gerade verlassen wird */
  private played = '';
  /**
   * Reste der alten Szene räumen. Nur das Orkan-Gefecht führt Kugeln weiter: ein Schnitt mitten im Flug ließ sie sonst stehen, und in der Nachtsee
   * hingen sie als schwarze Punkte neben dem Rumpf in der Luft (die Bühnen liegen nah beieinander), dazu der Pulverdampf der letzten Salve.
   */
  private sweep(next: string) {
    this.host.naval()?.stageEnd();
    if (this.played === 'orkan') { this.host.smoke.clear(); flipbooks().clear(); }
    this.played = next;
  }

  enter(shot: TitleShot, lead: TitleShip) {
    this.sweep(shot.id);
    for (const s of this.onStage) this.park(s);
    this.onStage.length = 0;
    this.volley = this.miss = 0;
    this.calm = CUT_CALM;
    // die Gischtfahnen sind für die Nähe gemacht: in dieser weiten Einstellung standen sie im Blitzlicht als weiße Flecken vor Wasser und Bordwand
    this.host.mist.dim = shot.id === 'orkan' ? 0.4 : 1;
    for (const q of this.queue) q.t = -1;
    this.clearFront();
    const wd = windOf(shot, lead.heading);
    this.windX = Math.sin(wd); this.windZ = Math.cos(wd);
    this.podAt.fill(0);
    this.borrow(shot.id === 'leuchtnacht' ? this.under.length + 2 : shot.id === 'kajuete' ? STERN_LAMP.at.length : shot.id === 'orkan' ? 2 : 0);
    this.muzzle.t = 9;
    this.lampBack();
    if (shot.id === 'kajuete') this.lampAft(lead);
    if (this.done.has('crew')) this.stern?.mount(lead.model.group);
    this.host.shafts(shot.shafts ?? 0);
    this.podAir.fill(0);
    this.flock(0, shot, lead);
    this.pod?.clear();
    this.pod?.commit(this.host.camera());
    this.deck.removeFromParent();
    this.pier.removeFromParent();
    for (const f of this.fires) { f.on = 0; glowHub.remove(f); }
    // Delfine der Leuchtnacht: dunkler, nasser Körper, Licht nur von unten (render/wetSkin.ts)
    whaleSea.uSkRun.value.z = this.pod && shot.id === 'leuchtnacht' ? 1 : 0;
    if (shot.id === 'armada') { for (const w of WEDGE) this.bring(w.id); this.wedge(lead, 0); this.stormFront(lead, shot.front ?? 0); }
    else if (shot.id === 'orkan') { const s = this.bring('gegner'); if (s) this.foe(lead, s, 0); }
    else if (shot.id === 'morgenrot') { this.moor('fregatte', ANCHOR.dawn); this.banks(); }
    else if (shot.id === 'ankerglueck') { this.moor('fregatte', ANCHOR.town); if (this.done.has('crew')) this.stroll(0, 0); }
    else if (shot.id === 'kajuete' && this.done.has('crew')) {
      this.crew.forEach((c, i) => { this.deck.add(c.holder); this.post(c, i); });
      this.deck.position.copy(lead.model.helm);
      lead.model.group.add(this.deck);
      for (const f of this.fires) { f.on = 1; glowHub.add(f); }
    }
  }

  /** Blitz der Bühne: dasselbe Netz und Programm wie im Spiel, aber ein feiner, verästelter Kanal – weit draußen bis hinauf in die Wolkentürme */
  bolt(eye: Vector3, x: number, z: number, far: boolean) {
    const m = this.host.bolt() as Mesh | null;
    if (!m) return;
    const b = lightningBolt(eye, x, z, far ? { top: 480 + Math.random() * 90, width: 0.0015, fade: true } : { top: 300, width: 0.0024 });
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(b.positions, 3));
    g.setIndex(new BufferAttribute(b.index, 1));
    m.geometry.dispose();
    m.geometry = g;
  }

  /** Gewitterfront voraus: Wolkentürme mit Regenvorhang aus den Wetterzellen des Himmels (im Menü ruht das lebendige Meer, die Plätze sind frei) */
  readonly front = FRONT.map((f) => [...f]);
  private stormFront(lead: TitleShip, front: number) {
    this.front.forEach(([turn, dist, r, k], i) => {
      const c = skyCells[i], a = lead.heading + front + turn;
      c.kind = 'gewitter'; c.x = lead.x + Math.sin(a) * dist; c.z = lead.z + Math.cos(a) * dist; c.r = r; c.k = k;
    });
    this.fronted = true;
  }
  /** Morgendunst: flache Nebelbänke zwischen Strand, Palmen und Festung (dieselben Plätze wie die Nebelbänke der See) */
  private banks() {
    BANKS.forEach(([x, z, r, k], i) => { const c = skyCells[i]; c.kind = 'nebel'; c.x = x; c.z = z; c.r = r; c.k = k; });
    this.fronted = true;
  }
  private fronted = false;
  private clearFront() {
    if (!this.fronted) return;
    this.fronted = false;
    for (const c of skyCells) c.k = 0;
  }

  private bring(id: StageShipId): Ship | null {
    const s = this.ships.find((q) => q.id === id)!, nav = this.host.naval();
    if (!s.e || !nav) return null;
    s.prime?.stop(); s.prime = null;
    if (!nav.enemies.includes(s.e)) nav.enemies.push(s.e);
    s.e.ship.model.group.visible = true;
    this.onStage.push(s);
    return s.e.ship;
  }

  /** Schiff vor Anker (Segel aufgetucht, es schwoit nur im Seegang) */
  private moor(id: StageShipId, at: { x: number; z: number; heading: number; sails: number }) {
    const s = this.bring(id);
    if (!s) return;
    s.place(at.x, at.z, at.heading);
    s.speed = 0; s.sim.sailSet = at.sails;
  }

  step(dt: number, t: number, shot: TitleShot, lead: TitleShip, eye: Vector3) {
    if (shot.id === 'armada') this.wedge(lead, dt);
    else if (shot.id === 'orkan') this.duel(dt, t, lead);
    else if (shot.id === 'leuchtnacht') this.leap(dt, t, shot.length, lead, eye);
    else if (shot.id === 'kajuete') { for (const c of this.crew) c.update(dt); this.sternLight(t, lead); }
    else if (shot.id === 'ankerglueck') this.stroll(t, dt);
    if (FLOCK[shot.id]) this.flock(t, shot, lead);
  }

  /** Laternenschein auf Heckspiegel, Wappen und Galerie: zwei geliehene Lampen knapp achteraus der Heck-Laternen (deren eigenes Licht streift die Wand nur) */
  private sternLight(t: number, lead: TitleShip) {
    // erst wenn die Kamera hinter das Heck sinkt: vorher blendete der Schein den Flaggenstock am Bildrand aus
    const u = Math.min(1, Math.max(0, (t - STERN_LAMP.from) / 2.5)), in01 = u * u * (3 - 2 * u);
    STERN_LAMP.at.forEach(([x, y, z], i) => {
      const L = this.host.lamp(i);
      if (!L) return;
      L.color.copy(STERN_WARM); L.distance = STERN_LAMP.dist; L.decay = 2;
      L.intensity = STERN_LAMP.lux * in01 * (0.94 + 0.04 * Math.sin(t * 7.1 + i * 2) + 0.03 * Math.sin(t * 17 + i));
      L.position.set(x, y, z).applyMatrix4(lead.model.group.matrixWorld);
    });
  }

  /** Das Licht der mittleren Heck-Laterne rückt für die Nahfahrt achteraus: keinen Meter vor dem Flaggenstock blendete es ihn und das Oberlicht weiß aus */
  private aft: { at: Vector3; y: number; z: number } | null = null;
  private lampAft(lead: TitleShip) {
    const at = (lead as unknown as Ship).model.lights?.[0]?.position;
    if (!at) return;
    this.aft = { at, y: at.y, z: at.z };
    at.y += 0.2; at.z -= 3.4;
  }
  private lampBack() {
    if (!this.aft) return;
    this.aft.at.y = this.aft.y; this.aft.at.z = this.aft.z;
    this.aft = null;
  }

  /** Mann an seinen Platz auf dem Achterdeck stellen */
  private post(c: Character, i: number) {
    const d = CREW[i];
    c.holder.position.set(d.x, 0, d.z);
    c.holder.rotation.y = d.yaw;
    c.playClip(d.clip, { loop: true, fade: 0, speed: d.speed });
  }

  /** Abend auf dem Hauptsteg: die Leute schlendern an der Kamera vorbei zur Stadt und zurück, einer wartet am Stand des Hafenmeisters (Lage = Funktion der Zeit) */
  private stroll(t: number, dt: number) {
    if (!this.crew.length) return;
    const first = dt <= 0;
    if (first) this.host.scene.add(this.pier);
    for (let i = 0; i < this.crew.length; i++) {
      const c = this.crew[i], [z0, v, off, yaw] = PIER.folk[i], z = z0 + v * t;
      if (first) {
        this.pier.add(c.holder);
        if (v) c.play('walk', { fade: 0 }); else c.playClip('Idle_B', { loop: true, fade: 0, speed: 0.9 });
      }
      c.holder.position.set(pierX(z) + off, PIER.y, z);
      c.holder.rotation.y = v ? Math.atan2((PIER.x54 - PIER.x18) / 72 * v, v) : yaw;
      if (v) c.setLocoSpeed(Math.abs(v));
      if (dt > 0) c.update(dt);
    }
  }

  /** Möwen kreisen im Aufwind (reine Funktion der Szenenzeit: gleiten, wenige Schläge, leichte Schräglage in der Kurve) */
  private flock(t: number, shot: TitleShot, lead: TitleShip) {
    const F = FLOCK[shot.id];
    if (!F) { if (this.gulls) this.gulls.mesh.visible = false; return; }
    const g = this.gulls ??= createGulls(FLOCK_MAX, false), o = this.bird, fa = g.flap.array as Float32Array;
    if (!g.mesh.parent) { g.mesh.name = 'titel:moewen'; g.mesh.userData.noOutline = true; this.host.scene.add(g.mesh); }
    g.mesh.visible = true;
    g.mesh.count = F.n;
    (g.mesh.material as MeshBasicMaterial).color.setScalar(F.tone);
    const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
    const cx = F.ship ? lead.x + fx * F.z + fz * F.x : F.x, cz = F.ship ? lead.z + fz * F.z - fx * F.x : F.z;
    for (let i = 0; i < F.n; i++) {
      const a = (i * 0.618) % 1, b = (i * 0.414) % 1, dir = i % 4 === 3 ? -1 : 1, r = F.r * (0.45 + 0.9 * a), sp = 7 + 2 * b;
      const ang = i * 2.4 + dir * (sp / r) * t, wob = Math.sin(t * 0.6 + i * 1.9);
      const beat = Math.max(0.08, Math.min(1, Math.sin(t * 0.55 + i * 1.7) * 1.4));
      o.position.set(cx + Math.cos(ang) * r, F.h * (0.66 + 0.7 * b) + wob * 1.6, cz + Math.sin(ang) * r);
      o.rotation.set(-0.06 * Math.cos(t * 0.6 + i * 1.9), Math.atan2(-Math.sin(ang) * dir, Math.cos(ang) * dir), dir * (0.26 + 0.1 * wob), 'YXZ');
      o.scale.setScalar(1 + 0.25 * a);
      o.updateMatrix();
      g.mesh.setMatrixAt(i, o.matrix);
      fa[i * 2] = t * (6.5 + b * 2) + i; fa[i * 2 + 1] = beat;
    }
    g.mesh.instanceMatrix.needsUpdate = true;
    g.flap.needsUpdate = true;
  }

  /** Bühnenschiff an eine Lage führen (je Bild; die Darstellung interpoliert nicht) */
  private lead(s: Ship, x: number, z: number, heading: number, speed: number, sails: number, dt: number) {
    if (dt <= 0) s.place(x, z, heading);
    s.x = x; s.z = z; s.heading = s.course = heading; s.speed = speed;
    s.sim.sailSet = sails;
    s.prev.x = x; s.prev.z = z; s.prev.heading = heading;
  }

  private wedge(lead: TitleShip, dt: number) {
    const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
    // das Meer nimmt je Bild nur `TRACE_SPLATS` Spuren an: die Schiffe wechseln sich ab (eine Spur hält Sekunden)
    const turn = this.wakeTurn = this.wakeTurn ? 0 : 1;
    WEDGE.forEach((w, i) => {
      const s = this.ships.find((q) => q.id === w.id)?.e?.ship;
      if (!s) return;
      const o = formationOffset('keil', w.slot, lead.cls, s.cls), side = o.side * WEDGE_K, ahead = o.ahead;
      this.lead(s, lead.x + fx * ahead + fz * side, lead.z + fz * ahead - fx * side, lead.heading, lead.speed, 1, dt);
      if (dt > 0 && (i & 1) === turn) this.wake(s, WAKE.day, 0.95, 0);
    });
    if (dt > 0 && turn) this.wake(lead, WAKE.day, 0.95, 0);
  }
  private wakeTurn = 0;

  private foe(lead: TitleShip, s: Ship, dt: number) {
    const F = DUEL.foe, fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
    this.lead(s, lead.x + fx * F.ahead + fz * F.side, lead.z + fz * F.ahead - fx * F.side, lead.heading + F.turn, lead.speed, 0.7, dt);
  }

  private duel(dt: number, t: number, lead: TitleShip) {
    const nav = this.host.naval(), s = this.ships.find((q) => q.id === 'gegner')?.e?.ship;
    if (!nav || !s) return;
    this.foe(lead, s, dt);
    const own = lead as unknown as Ship, V = DUEL.volleys;
    while (this.volley < V.length && t >= V[this.volley].t) {
      const v = V[this.volley++], a = v.own ? own : s, b = v.own ? s : own;
      nav.remoteBroadside(a, v.own ? 1 : -1, DUEL.guns, b.x, b.z);
      HITS.forEach(([wait, at, y], i) => this.soon(wait, v.own ? 1 : 2, at, y, i & 1));
      this.muzzle.t = 0; this.muzzle.own = v.own;
      for (let i = 0; i < DUEL.guns; i++) this.soon(i * MUZZLE.gap, v.own ? 4 : 5, i, 0, 0);
      this.stats.volleys++;
    }
    const M = DUEL.misses, fx = Math.sin(lead.heading), fz = Math.cos(lead.heading);
    while (this.miss < M.length && t >= M[this.miss][0]) {
      const [, side, ahead] = M[this.miss++];
      this.column(lead.x + fx * ahead + fz * side, lead.z + fz * ahead - fx * side);
    }
    this.later(dt, own, s);
    this.gunLight(dt, this.muzzle.own ? lead : s, this.muzzle.own ? 1 : -1);
    if (dt > 0) { this.skirt(lead); this.skirt(s as unknown as TitleShip); }
    nav.stageStep(dt);
  }

  /** Widerschein der Breitseite auf Bordwand, Tuch und Wellen: die Rohre feuern nacheinander, darum flackert er, solange die Salve rollt */
  private readonly muzzle = { t: 9, own: true };
  private gunLight(dt: number, s: TitleShip, side: number) {
    const m = this.muzzle, M = MUZZLE;
    m.t += dt;
    const g = s.model.group, cls = s.cls, red = Math.min(1, m.t / M.last), fade = Math.max(0, 1 - red), roll = m.t < M.roll ? 1 : Math.pow(fade / (1 - M.roll / M.last), 2.2);
    for (let i = 0; i < 2; i++) {
      const L = this.host.lamp(i), run = (m.t - i * M.lag) / M.roll;
      if (!L) continue;
      if (fade <= 0 || run < 0) { L.intensity = 0; continue; }
      // jede Hälfte der Batterie hat ihren eigenen Takt
      const beat = 0.55 + 0.45 * Math.max(0, Math.sin(m.t * 43 + i * 2.1)) * Math.max(0, Math.sin(m.t * 27 + i));
      L.color.copy(MUZZLE_HOT).lerp(MUZZLE_RED, red); L.distance = M.dist; L.decay = 1.7;
      L.intensity = M.lux * roll * beat;
      L.position.set(side * (cls.W * 0.5 + M.out), this.deckOf(s) + M.up, (M.from + (M.to - M.from) * Math.min(1, run)) * cls.L).applyMatrix4(g.matrixWorld);
    }
  }
  /** Feuerlanze eines Rohrs: dasselbe Mündungsfeuer wie im Gefecht, nur größer – die Kamera steht hier weit weg und die Salve muss gegen Regen und Blitz bestehen */
  private lance(s: Ship, side: number, i: number) {
    const all = side > 0 ? s.model.muzzlesL : s.model.muzzlesR;
    if (!all.length) return;
    // gleichmäßig an der Bordwand entlang, vom Bug bis vor die Heckgalerie (wie der Feuerschein): die Rohre des Modells stehen dicht am Bug –
    // nach Nummern verteilt brannte fast die ganze Salve an einer Stelle
    const lo = all[0], hi = all[all.length - 1], z = hi.z + (Math.min(lo.z, MUZZLE.aft * s.cls.L) - hi.z) * (i / Math.max(1, DUEL.guns - 1));
    let k = 0;
    while (k < all.length - 2 && all[k + 1].z < z) k++;
    const p = all[k], n = all[Math.min(k + 1, all.length - 1)], dz = n.z - p.z;
    _m.copy(p).lerp(n, dz > 0.01 ? Math.min(1, Math.max(0, (z - p.z) / dz)) : 0); _m.z = z; _m.applyMatrix4(s.model.group.matrixWorld);
    _d.set(side, 0.04, 0).transformDirection(s.model.group.matrixWorld);
    battleFx().muzzle(_m.x, _m.y, _m.z, _d.x, _d.z, MUZZLE.size, true);
  }
  private deckOf(s: TitleShip): number { return (s as unknown as Ship).model.deckY; }

  /** Verzögerte Einschläge des Gefechts: Nebensäulen (kind 0: Welt-Ort, Größe; 3: Gischt am Fuß), Mündungsfeuer (4 eigenes Schiff, 5 Gegner: Nummer des Rohrs) und Treffer im Rumpf (kind 1 = Gegner, 2 = eigenes Schiff: Lage in Schiffskoordinaten) */
  private readonly queue = Array.from({ length: 64 }, () => ({ t: -1, kind: 0, a: 0, b: 0, c: 0 }));
  private soon(t: number, kind: number, a: number, b: number, c: number) {
    const q = this.queue.find((o) => o.t < 0);
    if (q) { q.t = t; q.kind = kind; q.a = a; q.b = b; q.c = c; }
  }
  private later(dt: number, own: Ship, foe: Ship) {
    for (const q of this.queue) {
      if (q.t < 0) continue;
      if ((q.t -= dt) > 0) continue;
      q.t = -1;
      // tief im Wasser verankert: die See hebt und senkt sich um Meter, sonst stünde der Fuß als gerade Kante frei über dem Wellental
      if (q.kind === 0) { battleFx().waterColumn(q.a, q.b, q.c, this.host.height(q.a, q.b) - 2.6 * q.c); continue; }
      if (q.kind === 3) { this.foot(q.a, q.b, q.c); continue; }
      if (q.kind > 3) { this.lance(q.kind === 4 ? own : foe, q.kind === 4 ? 1 : -1, q.a); continue; }
      const s = q.kind === 1 ? foe : own, side = q.kind === 1 ? -1 : 1, M = s.model.group;
      // Kugeln kommen von der Gegenseite: Aufschlag an der zugewandten Bordwand
      _m.set(side * s.cls.W * 0.47, s.model.deckY + q.b, q.a * s.cls.L).applyMatrix4(M.matrixWorld);
      _d.set(-side, 0, 0).transformDirection(M.matrixWorld);
      battleFx().hullHit(_m.x, _m.y, _m.z, _d.x, _d.z, s.look.hull, q.c > 0, 1.15);
    }
  }

  /** Kochende Gischt am Fuß einer Fontäne, je Stoß auf der augenblicklichen Welle (die Säule selbst steht fest, die See hebt und senkt sich darunter) */
  private foot(x: number, z: number, k: number) {
    const H = this.host, r = Math.random;
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.28, d = (1.2 + 2.6 * r()) * k, px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
      H.veil(px, H.height(px, pz) + 0.3, pz, Math.sin(a) * 3.2 + this.windX * 5, 2.2 + 2.4 * r(), Math.cos(a) * 3.2 + this.windZ * 5, 1.5 + 0.8 * r(), 1.1 + 0.5 * r(), 0.62, 7);
    }
  }

  /** Weißes Wasser an der Bordwand: im Orkan brechen die Wellen am Rumpf, statt ihn glatt zu umfließen */
  private skirt(s: TitleShip) {
    const H = this.host, fx = Math.sin(s.heading), fz = Math.cos(s.heading), L = s.cls.L, w = s.cls.W * 0.5;
    for (let side = -1; side <= 1; side += 2) H.trace(s.x + fx * L * 0.42 + fz * side * w * 0.5, s.z + fz * L * 0.42 - fx * side * w * 0.5, s.x - fx * L * 0.5 + fz * side * w, s.z - fz * L * 0.5 - fx * side * w, 1.5, 0.85, 0);
    H.trace(s.x - fx * L * 0.5, s.z - fz * L * 0.5, s.x - fx * L * 1.25, s.z - fz * L * 1.25, w * 0.95, 0.6, 0);
  }

  /** Haushohe Fontäne eines nahen Fehlschusses: drei Wassersäulen der Seeschlacht dicht beieinander, dazu die Gischtfahne, die der Sturm aus der Krone reißt */
  private column(x: number, z: number) {
    const H = this.host, r = Math.random, turn = r() * 6.28;
    for (const [d, a, k, wait] of GEYSER) this.soon(wait, 0, x + Math.sin(a + turn) * d, z + Math.cos(a + turn) * d, k * (0.9 + 0.2 * r()));
    for (let i = 0; i < 6; i++) this.soon(0.06 + i * 0.16, 3, x, z, 1 + 0.12 * i);
    const y = H.height(x, z), wx = this.windX * 13, wz = this.windZ * 13;
    for (let i = 0; i < 9; i++) {
      const k = i / 8, up = 5 + 13 * k;
      H.veil(x + (r() - 0.5) * 2.4, y + 1.5 + 3 * k, z + (r() - 0.5) * 2.4, wx * (0.35 + 0.65 * k), up, wz * (0.35 + 0.65 * k), 1.8 + 1.4 * r(), 1.7 + 1.1 * k, 0.5, 8);
    }
    H.splash(x, z, 4.6);
  }
  /** Wind der Szene (Einheitsvektor, wohin er weht) */
  private windX = 0; private windZ = 1;

  /** Kielspur eines fahrenden Schiffs, gleich beim ersten Bild in voller Länge (das Gedächtnis des Meeres füllt sie sonst erst in 15 s): Schwall und die beiden Arme der Bugwelle */
  private wake(s: TitleShip, W: (typeof WAKE)[keyof typeof WAKE], foam: number, glow: number) {
    const H = this.host, fx = Math.sin(s.heading), fz = Math.cos(s.heading), aft = s.cls.L * 0.45, w = s.cls.W;
    for (let i = 0; i < W.n; i++) {
      const a = aft + i * W.len, b = a + W.len, k = 1 - i / W.n;
      const r = w * W.r + (a - aft) * W.wide;
      H.trace(s.x - fx * a, s.z - fz * a, s.x - fx * b, s.z - fz * b, r, foam * k, glow * (0.25 + 0.75 * k));
      // schmaler, heller Kern in einem weichen Saum (eine breite, gleich helle Bahn las sich als Milch auf dem Wasser)
      if (glow > 0) H.trace(s.x - fx * a, s.z - fz * a, s.x - fx * b, s.z - fz * b, r * 3.1, 0, glow * 0.3 * k);
    }
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < W.armN; i++) {
      const a = -s.cls.L * 0.2 + i * W.armLen, b = a + W.armLen, k = 1 - i / W.armN, oa = side * (w * 0.55 + i * W.armLen * W.arm), ob = side * (w * 0.55 + (i + 1) * W.armLen * W.arm);
      H.trace(s.x - fx * a + fz * oa, s.z - fz * a - fx * oa, s.x - fx * b + fz * ob, s.z - fz * b - fx * ob, 0.8 + i * 0.5, foam * 0.8 * k, glow * 0.85 * k);
    }
  }

  /** Lichter unter den springenden Delfinen: das Glühen des Wassers trifft Bauch und Flanken (zwei geliehene Lampen, die Lichtzahl bleibt) */
  private readonly under = [{ i: -1, k: 0 }, { i: -1, k: 0 }];
  private readonly spots = POD.map((): PodSpot => ({ a: 0, l: 0, y: -1, u: 0 }));
  private readonly podAt = new Float32Array(POD.length * 6);
  private readonly cam: GlowCam = { a: 0, l: 0, y: 0 };
  private readonly spot: PodSpot = { a: 0, l: 0, y: 0, u: 0 };

  /** Delfine kreuzen die Kielspur vor der Kamera: jeder zieht unter Wasser einen Lichtfaden und springt in einem Schleier aus leuchtendem Wasser */
  private leap(dt: number, t: number, len: number, lead: TitleShip, eye: Vector3) {
    this.road(dt, lead, eye);
    const p = this.pod;
    if (!p) return;
    const H = this.host, h0 = lead.heading, fx = Math.sin(h0), fz = Math.cos(h0), A = this.podAt;
    for (let i = 0; i < POD.length; i++) {
      const size = POD[i][6], o = podSpot(i, t, glowCam(glide(Math.min(1.05, t / len)), this.cam), leapHeight, this.spots[i]);
      const q = podSpot(i, t + 0.05, glowCam(glide(Math.min(1.05, (t + 0.05) / len)), this.cam), leapHeight, this.spot), wrap = q.u < o.u;
      const x = lead.x + fx * o.a + fz * o.l, z = lead.z + fz * o.a - fx * o.l, wy = H.height(x, z), J = i * 6;
      // Geschwindigkeit über Grund: Fahrt des Schiffs plus Bahn des Tiers (am Anfang einer neuen Runde bleibt die letzte Richtung)
      if (!wrap) { A[J] = lead.speed + (q.a - o.a) / 0.05; A[J + 1] = (q.l - o.l) / 0.05; A[J + 2] = (q.y - o.y) / 0.05; }
      const va = A[J], vl = A[J + 1], sp = Math.max(4, Math.hypot(va, vl)), head = Math.atan2(fx * va + fz * vl, fz * va - fx * vl), y = o.y, air = y > 0.12 ? 1 : 0;
      p.put(i, x, wy + y, z, head, Math.atan2(A[J + 2], sp), Math.sin(t * 1.1 + i * 1.7) * 0.22, size, air ? Math.min(0.34, y * 0.15) : 0);
      const px = A[J + 3], pz = A[J + 4], fresh = A[J + 5] > 0 && Math.hypot(x - px, z - pz) < 3;
      A[J + 3] = x; A[J + 4] = z; A[J + 5] = 1;
      const hx = Math.sin(head), hz = Math.cos(head);
      if (!air) {
        // dicht unter der Oberfläche: der Lichtfaden, den jedes Tier in einer Leuchtnacht hinter sich herzieht
        if (fresh) H.trace(px, pz, x, z, 0.42 + 0.06 * size, 0, 1.25);
      } else if (dt > 0) {
        // Wasser läuft leuchtend von Bauch und Schwanz ab
        // (ein feiner, weicher Schleier, der dem Bogen nachhängt; die Tropfen darin sind klein – große lasen sich als Eiszapfen)
        this.drip += dt * 26;
        while (this.drip >= 1) {
          this.drip--;
          const b = -(0.1 + Math.random() * 0.42) * size, q = Math.random();
          H.veil(x + hx * b, wy + y - size * 0.07, z + hz * b, hx * sp * 0.3, 0.1 - q * 0.5, hz * sp * 0.3, 0.16 + 0.2 * q, 0.55 + 0.35 * q, 0.2, 6);
          if (q < 0.55) H.spray.emit(1, x + hx * b, wy + y - size * 0.09, z + hz * b, { speed: 0.25, up: 0.1, life: 0.7, color: GLOW_DROP, gravity: 9, spread: 0.2, size: 0.02 + 0.035 * q, vx: hx * sp * 0.25, vz: hz * sp * 0.25 });
        }
      }
      if (air === this.podAir[i]) continue;
      this.podAir[i] = air;
      if (t < 0.1) continue;
      this.stats.leaps++;
      const n = air ? 1 : 1.35;
      // Tropfen in drei Größen: viele feine fliegen hoch, wenige schwere bleiben unten
      for (const [cnt, v, up, sz] of LEAP_DROPS) H.spray.emit(Math.round(cnt * n), x + hx * 0.3, wy + 0.08, z + hz * 0.3, { speed: v * n, up: up * (air ? 0.85 : 1.1), life: 0.95, color: GLOW_DROP, gravity: 9.5, spread: 0.7, size: sz, vx: hx * sp * 0.12, vz: hz * sp * 0.12 });
      // ein weicher Kranz aus leuchtendem Wasser, der mit dem Tier nach vorn geworfen wird
      for (let k = 0; k < 9; k++) { const a = k * 0.698 + i, v = 0.7 + 0.45 * (k % 3); H.veil(x + Math.sin(a) * 0.45, wy + 0.05, z + Math.cos(a) * 0.45, Math.sin(a) * v + hx * sp * 0.2, (air ? 1.7 : 2.3) + 0.55 * (k % 4), Math.cos(a) * v + hz * sp * 0.2, 0.34 + 0.11 * (k % 5), 0.9, 0.36, 7.5); }
      H.pool(x, z, air ? 1.1 : 1.6, air ? 0.8 : 1.1);
    }
    p.commit(eye);
    this.belly(dt, lead, eye);
  }
  private drip = 0;

  /** Spur in Schiffskoordinaten: von `a` nach `b` Metern achteraus der Mitte, `oa`/`ob` quer (+ = im Bild links) */
  private line(s: TitleShip, a: number, oa: number, b: number, ob: number, r: number, foam: number, glow: number) {
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    this.host.trace(s.x - fx * a + fz * oa, s.z - fz * a - fx * oa, s.x - fx * b + fz * ob, s.z - fz * b - fx * ob, r, foam, glow);
  }

  /** Lichtstraße hinter dem Schiff (`GLOW_ROAD`) und ihr Widerschein: ein Hauch Cyan von unten an Heck und Bordwand, Fenster und Laternen bleiben warm */
  private roadRun = 0;
  private roadPart = 0;
  private road(dt: number, s: TitleShip, eye: Vector3) {
    const R = GLOW_ROAD, H = this.host, fx = Math.sin(s.heading), fz = Math.cos(s.heading), aft = s.cls.L * 0.44, w = s.cls.W;
    this.roadRun += s.speed * dt;
    const run = this.roadRun, part = (this.roadPart = (this.roadPart + 1) % R.parts);
    let q = 0;
    for (let i = 0; i < R.n; i++) for (let side = -1; side <= 1; side += 2) {
      if (q++ % R.parts !== part) continue;
      const a = i * R.len, b = a + R.len, k = Math.exp(-(a / R.fade) * 1.1);
      this.line(s, aft + a, roadOffset(a, side, run, w), aft + b, roadOffset(b, side, run, w), R.r + a * R.rK, R.foam * k, R.glow * (0.12 + 0.88 * k));
    }
    for (let i = 0; i < R.halo.n; i++) {
      if (q++ % R.parts !== part) continue;
      const a = i * R.halo.len, b = a + R.halo.len;
      this.line(s, aft + a, -0.5 * R.bend * a * a, aft + b, -0.5 * R.bend * b * b, R.halo.r + a * R.halo.rK, 0, R.halo.glow * Math.exp(-(a / R.fade) * 0.9));
    }
    // Bugwelle: zwei schmale Arme, die sich am Rumpf öffnen
    for (let i = 0; i < R.bow.n; i++) for (let side = -1; side <= 1; side += 2) {
      if (q++ % R.parts !== part) continue;
      const a = -s.cls.L * 0.24 + i * R.bow.len, b = a + R.bow.len, o = side * (w * 0.5 + i * R.bow.len * R.bow.open);
      this.line(s, a, o, b, o + side * R.bow.len * R.bow.open, R.bow.r + i * 0.4, R.foam * (1 - 0.5 * i), R.bow.glow * (1 - 0.55 * i));
    }
    const n = this.under.length, flick = 0.9 + 0.1 * Math.sin(run * 0.9) * Math.sin(run * 0.37);
    const L = H.lamp(n), M = H.lamp(n + 1);
    if (L) {
      const a = aft + R.hull.off, x = s.x - fx * a, z = s.z - fz * a;
      L.color.copy(GLOW_LIGHT); L.distance = R.hull.dist; L.decay = 2; L.intensity = R.hull.lux * flick; L.position.set(x, H.height(x, z) + R.hull.y, z);
    }
    if (M) {
      // die Bordwand auf der Kameraseite
      const side = (eye.x - s.x) * fz - (eye.z - s.z) * fx > 0 ? 1 : -1, o = side * (w * 0.5 + R.side.off), x = s.x + fz * o + fx * s.cls.L * 0.06, z = s.z - fx * o + fz * s.cls.L * 0.06;
      M.color.copy(GLOW_LIGHT); M.distance = R.side.dist; M.decay = 2; M.intensity = R.side.lux * flick; M.position.set(x, H.height(x, z) + R.side.y, z);
    }
  }
  private belly(dt: number, lead: TitleShip, eye: Vector3) {
    const fx = Math.sin(lead.heading), fz = Math.cos(lead.heading), A = this.podAt;
    this.under.forEach((U, n) => {
      const L = this.host.lamp(n);
      if (!L) return;
      if (U.i < 0 || this.spots[U.i].y < -0.3) {
        // nächstes Tier in der Luft, das noch kein Licht hat (das nächste zur Kamera zuerst)
        U.i = -1;
        let best = 1e9;
        for (let i = 0; i < POD.length; i++) { const o = this.spots[i]; if (o.y < 0 || this.under.some((V) => V !== U && V.i === i)) continue; const d = Math.hypot(A[i * 6 + 3] - eye.x, A[i * 6 + 4] - eye.z); if (d < best) { best = d; U.i = i; } }
        U.k = 0;
      }
      if (U.i < 0) { L.intensity *= Math.exp(-dt * 8); return; }
      const o = this.spots[U.i], x = lead.x + fx * o.a + fz * o.l, z = lead.z + fz * o.a - fx * o.l;
      U.k = Math.min(1, U.k + dt * 7);
      L.color.copy(GLOW_LIGHT); L.distance = 9; L.decay = 2;
      L.intensity = GLOW_LUX * U.k * Math.min(1, Math.max(0, (o.y + 0.3) / 0.5));
      // knapp über dem Wasser, ein Stück zur Kamera hin: so trifft das Licht die zugewandte Unterseite
      const d = Math.hypot(eye.x - x, eye.z - z) || 1;
      L.position.set(x + ((eye.x - x) / d) * 0.7, this.host.height(x, z) + 0.12, z + ((eye.z - z) / d) * 0.7);
    });
  }
  /** Lampen der Bühne: `n` vom Vorrat leihen bzw. alle zurückgeben */
  private borrowed = 0;
  private borrow(n: number) {
    if (!n && !this.borrowed) return;
    for (let i = 0; i < this.borrowed; i++) { const l = this.host.lamp(i); if (l) { l.intensity = 0; l.decay = LAMP_LOOK.decay; } }
    for (const U of this.under) { U.i = -1; U.k = 0; }
    this.borrowed = n;
    this.host.lend(n);
  }

  // ---------- Abbau ----------

  /** Startbildschirm zu Ende (oder neu begonnen): alle Darsteller abbauen; Hafen, Insel-Kit und Modelle bleiben für das Spiel im Speicher */
  stop() {
    this.run++;
    this.lampBack();
    const nav = this.host.naval();
    nav?.stageEnd();
    for (const s of this.ships) {
      const e = s.e;
      s.prime?.stop();
      s.asked = false; s.prime = null; s.e = null;
      if (!e) continue;
      const i = nav ? nav.enemies.indexOf(e) : -1;
      if (i >= 0) nav!.enemies.splice(i, 1);
      e.ship.dispose();
    }
    this.onStage.length = 0;
    this.host.mist.dim = 1;
    this.borrow(0);
    this.host.shafts(0);
    this.clearFront();
    this.stern?.dispose(); this.stern = null; this.sternUp = false;
    whaleSea.uSkRun.value.z = 0;
    this.pod?.dispose(); this.pod = null;
    if (this.gulls) { this.gulls.mesh.removeFromParent(); disposeObject(this.gulls.mesh); this.gulls = null; }
    for (const f of this.fires) glowHub.remove(f);
    this.fires = [];
    for (const c of this.crew) c.dispose();
    this.crew = [];
    this.deck.removeFromParent(); this.pier.removeFromParent();
    this.deck.clear(); this.pier.clear();
    while (this.cradles.length) this.release();
    this.hurried = false;
    this.primer?.stop(); this.primer = null;
    this.crewPrimer?.stop(); this.crewPrimer = null;
    this.primes.length = 0; this.calm = 0;
    this.crewWarm = 0; this.crewWait = 0; this.crewNew = null;
    this.job = null;
    const h = this.done.has('hafen');
    this.done.clear(); this.failed.clear();
    if (h) this.done.add('hafen');
  }
}
