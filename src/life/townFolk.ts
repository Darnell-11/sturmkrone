/**
 * Patch 4.9.8b – eine Bewohnerin / ein Bewohner einer Insel (Haupt- oder Fill-Figur). Ersetzt die alte `Npc`-Klasse (Schlendern, Winken,
 * Jubeln, Boden-Sitzen) vollständig: Bewegung nur entlang des Wegenetzes, weiches Anlaufen, Bremsen und Drehen, Sitzen nur auf Möbeln,
 * ruhige Arbeitsanimationen aus `NPC_CLIPS`, Blick zur Spielfigur über das eigene Blick-Profil (Kopf und Hals, ±50°), vorausschauendes
 * Ausweichen (die Figur schiebt nie die Spielfigur), Schulter-Ausweichen bei Sprint. Nichts Neues je Bild.
 */
import type { Vector3 } from 'three';
import type { NpcRole } from '../data/characterParts';
import { NPC_LIFE } from '../data/characterRig';
import type { TownNpcDef } from '../data/quests';
import type { CharacterAssets } from '../entities/character/assets';
import { Character } from '../entities/character/character';
import { mintEntityId, type EntityId } from '../sim/entityId';
import type { IslandGround } from '../world/islandGround';
import type { CharacterLook } from '../data/characterParts';
import type { LifeAct, WeatherMode } from './islandLifeBlueprint';
import { GAZE, GazeTracker, PORCH, SPACE, avoidStep, npcClipAllowed, type NpcClip } from './lifeRules';

/** Zahlen der Bewegung */
export const FOLK = {
  /** Anlaufen und Bremsen (m/s²), Drehtempo im Gehen und im Stand (rad/s), Ankunft (m) */
  accel: 1.5, decel: 2.2, turnWalk: 2.6, turnStand: 1.7, arrive: 0.28, waypoint: 0.7,
  /** Unwetter: zügiger (Faktor) und geduckt (Vorlage der Wirbelsäule, rad) */
  brisk: 1.1, duck: 0.16,
  /**
   * 4.9.8b-Polish: Grundtempo der Bewohner (× natürliches Gehtempo des Clips) und eiliges Laufen im Orkan (× Jog-Tempo der Gangarten dieser
   * Figur, `Character.gait`): erst über der Schwelle Gehen → Joggen läuft der Jog-Clip. Vorher × natürliches Jog-Tempo (2,7 m/s) – das lag
   * unter der Schwelle (2,9 m/s), die Bewohner rannten mit dem Geh-Clip am Deckel (Takt 1,22) und die Füße glitten
   */
  tempo: [0.88, 1.08] as const, hurry: 0.86,
  /** Gesprächspartner dreht sich ruhig zur Spielfigur (rad/s) */
  turnTalk: 2.2,
  /** Schulter-Ausweichen bei Sprint: Drehung (rad) und Dauer (s) */
  shoulder: 0.42, shoulderT: 0.7,
  /** feststecken: so lange ohne Fortschritt, dann den nächsten Wegpunkt nehmen (s) */
  stuck: 2.5,
  /** so nah am Ziel bleibt eine Figur nach erfolglosem neuen Weg einfach stehen (m) */
  giveUp: 6,
  /** Sitzhöhe der Sitz-Clips über dem Boden der Figur (m bei Größe 1): die Figur sinkt so tief, dass das Becken auf der Sitzfläche ruht */
  seatH: 0.5,
  /** bis hierher (m zur Kamera) jedes Bild animiert */
  animNear: 8,
} as const;

/** 4.9.8b-Polish: Gang aller Bewohner = Gehen des Helden */
const WALK_CLIP = 'mc:02_walk';
const _gait = { walk: 0, jog: 0, sprint: 0 };

/** Hamer-Schlag im Clip `Hammering` (Anteil der Cliplänge, an dem der Hammer auf den Amboss trifft) */
export const HAMMER_HIT = 0.46;

/** Tätigkeit der Haupt-Figur am Arbeitsplatz → ruhiger Arbeits-Clip */
export const WORK_CLIP: Record<string, NpcClip> = {
  hammer: 'Hammering', counter: 'Working_B', stall: 'Idle_B', net: 'Working_C', harbor: 'Holding_A', yard: 'Sawing', shrine: 'Idle_A',
  mayor: 'Idle_B', drill: 'Idle_A', host: 'Working_A', dock: 'Working_A', guard: 'Idle_A',
};

type Mode = 'walk' | 'stand' | 'work' | 'talk' | 'sitDown' | 'sit' | 'standUp' | 'hidden' | 'carry';

export interface FolkTarget {
  x: number; z: number; yaw: number;
  act: LifeAct;
  /** Sitzplatz: Oberkante der Sitzfläche (Welt-y) */
  seatY: number;
  /** Arbeits-Clip am Ziel */
  work: NpcClip | null;
  /** Gesprächsrunde: Mitte und Größe */
  gx: number; gz: number; gn: number;
}

let seq = 0;

export class TownFolk {
  readonly char: Character;
  readonly entityId: EntityId = mintEntityId('npc');
  x = 0; z = 0; y = 0; yaw = 0;
  /** Daten der benannten Person (Laden, Aufträge, Sprüche); null = Fill-Figur ohne Marke */
  townDef: TownNpcDef | null = null;
  /** Haupt-Figur: Arbeitsplatz (Welt) – bleibt dort bzw. am trockenen Platz der Station */
  station: { x: number; z: number; yaw: number } | null = null;
  /** sichtbar in der Welt (nicht im Haus verschwunden) */
  shown = true;
  /** gerade im Gespräch mit der Spielfigur (dreht sich zu ihr, bleibt stehen) */
  addressed = false;
  /** Tätigkeit (Prüfungen) */
  get act(): LifeAct { return this.tgt.act; }
  get moving(): boolean { return this.mode === 'walk'; }
  get clip(): string { return this.clipNow; }
  /** Seitenwinkel des Blicks (rad, Prüfungen) */
  get gazeYaw(): number { return this.gaze.yaw; }
  /** Amboss-Schlag (Welt-Koordinaten der Figur) – setzt der Insel-Manager */
  onStrike: ((f: TownFolk) => void) | null = null;

  readonly tgt: FolkTarget = { x: 0, z: 0, yaw: 0, act: 'stand', seatY: 0, work: null, gx: 0, gz: 0, gn: 0 };
  private mode: Mode = 'stand';
  private readonly path = new Float32Array(2 * 96);
  private pathN = 0;
  private pathI = 0;
  private vel = 0;
  private stepV = 0.8;
  private stuckT = 0;
  private lastD = 1e9;
  private idleT = 0;
  private talkT = 0;
  private shoulderT = 0;
  private shoulderS = 0;
  private acc = 0;
  private rnd: () => number;
  private readonly gaze = new GazeTracker();
  private clipNow = '';
  private idleB = false;
  private duckK = 0;
  private brisk = false;
  /** 4.9.8b-Polish: Orkan – eiliges Laufen (repariertes Jog) */
  private hurry = false;
  /** Grundtempo (× natürliches Gehtempo) und Startphase des Gangs (0 … 1) */
  private tempo = 1;
  private phase0 = 0;
  private hammerPrev = 0;
  private readonly avoid = { side: 0, slow: 1 };
  /** 4.9.8b: Gedränge-Auflösung: Zeit, in der die Figur durch andere Leute gehen darf, Zahl der Hänger in Folge, Bitte um neuen Weg */
  private ghostT = 0;
  private stuckN = 0;
  /** Neue Wege zum selben Ziel (nach Gedränge) */
  private goalRepaths = 0;
  wantsRepath = false;
  /** Ziel liegt in einem Innenraum (Taverne, Kathedrale, Schmiede): am Platz von draußen nicht zu sehen */
  indoor = false;
  /** 6.0: Gehtempo mit Last (Faktor) und Fortschritt des Bückens (0 … 1, 1 = fertig) – der Träger-Ablauf steht in `porters.ts` */
  burden = 1;
  private bending = false;

  constructor(assets: CharacterAssets, look: CharacterLook, private ground: IslandGround, readonly role: NpcRole, seed: number, outline: boolean,
    readonly pace: number, readonly hero: boolean) {
    let s = (seed >>> 0) || 1;
    this.rnd = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; return ((s >>> 0) % 100003) / 100003; };
    this.char = new Character(assets, look, outline);
    // 4.9.8b-Polish: alle Bewohner gehen mit dem Gehen des Helden (Mocap 02_walk, nie KayKit-Gänge: schiefer Ausfallschritt, Oberschenkel durch
    // die Hose), Takt exakt aus dem Tempo; Grundtempo 0,88 – 1,08 × natürliches Tempo, versetzte Startphase
    this.char.walkVariant = WALK_CLIP;
    this.char.locoExact = true;
    this.tempo = FOLK.tempo[0] + (FOLK.tempo[1] - FOLK.tempo[0]) * Math.min(1, Math.max(0, (pace - 0.85) / 0.6));
    this.phase0 = this.rnd();
    const life = NPC_LIFE[role];
    this.char.presence({ stance: life.stance, face: life.face, breath: life.breath });
    this.char.setGaze(GAZE);
    this.char.setGround((x, z, y) => this.ground.height(x, z, y));
    this.char.stepVol = 0.22;
    this.char.showLamp(false);
    this.acc = -this.rnd() * 0.16;
    this.idleT = 4 + this.rnd() * 8;
    this.talkT = 1 + this.rnd() * 4;
    seq++;
  }

  /** Sofort an einen Ort stellen (Laden der Welt, Figur unsichtbar) – nie während die Figur zu sehen ist */
  placeAt(x: number, z: number, yaw: number, porch = false) {
    this.x = x; this.z = z; this.yaw = yaw;
    let y = this.ground.height(x, z);
    // 6.0: in den Häfen führen Wege auch über die Podeste der Häuser (Kontor: 0,9 m mit Rampe)
    if (porch && Number.isFinite(y)) y = this.ground.height(x, z, y + PORCH);
    this.y = Number.isFinite(y) ? y : 0;
    this.pathN = 0; this.pathI = 0; this.vel = 0;
    // 6.0: wer im Haus verschwunden war, ist an seinem neuen Platz wieder da (sonst blieb er nach einer Pause des Inselebens unsichtbar)
    this.shown = true;
    this.arrive(true);
  }

  /** Neues Ziel über einen Weg (Welt-Punkte, `n` Stück) – die Figur geht hin, ohne zu springen */
  goTo(pts: Float32Array, n: number, repath = false) {
    const m = Math.min(n, this.path.length / 2);
    for (let i = 0; i < m * 2; i++) this.path[i] = pts[i];
    this.pathN = m; this.pathI = 0; this.stuckT = 0; this.lastD = 1e9; this.stuckN = 0;
    this.goalRepaths = repath ? this.goalRepaths + 1 : 0;
    if (this.mode === 'sit' || this.mode === 'sitDown') { this.mode = 'standUp'; this.play('Sit_Chair_StandUp', false, 0.35); return; }
    if (this.mode === 'hidden') { this.shown = true; this.char.holder.visible = true; }
    if (this.mode !== 'standUp') this.startWalk();
  }

  /** Arbeits-, Steh- oder Gesprächsziel ändern, ohne den Ort zu wechseln (Haupt-Figur: Tag ↔ Nacht) */
  settle() { if (this.mode !== 'walk' && this.mode !== 'standUp' && this.mode !== 'sitDown') this.arrive(false); }

  /** Wetter für Gangart und Haltung (zügig und geduckt im Unwetter) */
  setWeather(w: WeatherMode) {
    this.brisk = w !== 'klar';
    this.hurry = w === 'orkan';
  }

  /** Laterne an der Hüfte (Wachen bei Nacht; Lichthof und echtes Licht kommen aus dem vorhandenen Lampen-Pool) */
  lamp(on: boolean) { this.char.showLamp(on); }

  /** Während des Gesprächs (Spiel pausiert): ruhig zur Spielfigur drehen */
  faceToward(px: number, pz: number, dt: number) {
    const want = Math.atan2(px - this.x, pz - this.z);
    this.yaw = turnToward(this.yaw, want, FOLK.turnTalk * dt);
    this.char.place(this.x, this.y, this.z, this.yaw);
  }

  private play(name: NpcClip, loop = true, fade = 0.5) {
    if (!npcClipAllowed(name)) return;
    if (name === this.clipNow && loop) return;
    this.clipNow = name;
    this.char.playClip(name, { loop, fade, onDone: loop ? undefined : () => this.clipDone(name) });
  }

  private clipDone(name: string) {
    if (name === 'Sit_Chair_Down' && this.mode === 'sitDown') { this.mode = 'sit'; this.clipNow = ''; this.play('Sit_Chair_Idle', true, 0.25); }
    else if (name === 'PickUp' && this.bending) { this.bending = false; this.clipNow = ''; if (this.mode === 'carry') this.play('Idle_A', true, 0.25); }
    else if (name === 'Sit_Chair_StandUp' && this.mode === 'standUp') { this.clipNow = ''; if (this.pathN) this.startWalk(); else this.arrive(false); }
  }

  /** 6.0: Träger bückt sich einmal (Last absetzen oder aufnehmen); `bendAt` = Fortschritt, danach steht er wieder ruhig */
  bend() { this.bending = true; this.clipNow = ''; this.play('PickUp', false, 0.22); }
  /** Ohne Aufgabe unsichtbar abstellen (Häfen leihen sich die Bewohner); `placeAt` holt sie wieder hervor */
  stow() { this.clearLoad(); this.lamp(false); this.indoor = false; this.tgt.act = 'inside'; this.tgt.work = null; this.arrive(true); }
  /** Hände frei (Figur wechselt ihre Aufgabe oder ihren Hafen) */
  clearLoad() {
    this.burden = 1; this.bending = false;
    const c = this.char.rigX?.carry;
    if (c) { c.k = 0; c.u = 0; }
  }
  get bendAt(): number { return this.bending ? Math.min(0.999, this.char.progress) : 1; }

  private startWalk() {
    this.mode = 'walk';
    this.clipNow = '';
    const a = this.char.play('walk', { fade: 0.45 });
    // versetzte Startphase: nie zwei Bewohner im Gleichschritt
    if (a && a.time < 1e-3) a.time = this.phase0 * a.getClip().duration;
    this.clipNow = WALK_CLIP;
  }

  /** am Ziel: Tätigkeit beginnen (Stehen, Arbeiten, Gespräch, Sitzen, im Haus verschwinden) */
  private arrive(instant: boolean) {
    const t = this.tgt;
    this.pathN = 0; this.vel = 0;
    switch (t.act) {
      case 'inside':
        this.mode = 'hidden'; this.shown = false; this.char.holder.visible = false; return;
      case 'sit':
        this.mode = instant ? 'sit' : 'sitDown';
        this.play(instant ? 'Sit_Chair_Idle' : 'Sit_Chair_Down', instant, 0.4);
        return;
      case 'talk':
        this.mode = t.gn >= 2 ? 'talk' : 'stand';
        this.play(this.idleB ? 'Idle_B' : 'Idle_A', true, 0.5);
        return;
      case 'carry':
        this.mode = 'carry';
        this.play('Idle_A', true, 0.35);
        return;
      case 'work':
        this.mode = 'work';
        this.play(t.work ?? 'Working_A', true, 0.5);
        return;
      default:
        if (t.work) { this.mode = 'work'; this.play(t.work, true, 0.5); return; }
        this.mode = 'stand';
        this.play(this.idleB ? 'Idle_B' : 'Idle_A', true, 0.5);
    }
  }

  /** 6.0: angesprochen (steht still, dreht sich zur Spielfigur, legt die Arbeit hin) bzw. wieder an seinem Tagwerk */
  converse(on: boolean) {
    this.addressed = on;
    if (this.mode === 'work') this.play(on ? 'Idle_A' : this.tgt.work ?? 'Working_A', true, 0.35);
    else if (this.mode === 'walk') { if (on) this.play('Idle_A', true, 0.35); else this.startWalk(); }
  }

  /**
   * Ein Schritt. `player` = Spielfigur zu Fuß (Welt, y = Fuß) oder null, `pSpeed` ihr Tempo, `others` flache Liste der Nachbarn
   * [x, z, vx, vz, raum] × `n` (ohne sich selbst, inklusive Spielfigur), `camDist` für die Animations-Drosselung.
   */
  update(dt: number, player: Vector3 | null, pSpeed: number, others: Float32Array, n: number, camDist: number) {
    if (this.mode === 'hidden') return;
    const px = player ? player.x : 0, pz = player ? player.z : 0;
    const pd = player ? Math.hypot(px - this.x, pz - this.z) : 999;
    if (this.addressed) {
      this.vel = 0;
      if (player) this.yaw = turnToward(this.yaw, Math.atan2(px - this.x, pz - this.z), FOLK.turnTalk * dt);
    } else if (this.mode === 'walk') this.walk(dt, others, n);
    else if (this.mode === 'stand' || this.mode === 'work' || this.mode === 'talk') {
      // am Platz: ruhig in die Blickrichtung des Platzes drehen
      const want = this.mode === 'talk' ? Math.atan2(this.tgt.gx - this.x, this.tgt.gz - this.z) : this.tgt.yaw;
      this.yaw = turnToward(this.yaw, want, FOLK.turnStand * dt);
      // Stehen: Ruhe-Clips wechseln ab (kein Hampeln, keine Gesten)
      if (this.mode === 'stand') {
        this.idleT -= dt;
        if (this.idleT <= 0) { this.idleT = 8 + this.rnd() * 10; this.idleB = !this.idleB; this.play(this.idleB ? 'Idle_B' : 'Idle_A', true, 0.8); }
      } else if (this.mode === 'talk') {
        // Gesprächsrunde: abwechselnd sprechen (Mund, kleine Geste) und zuhören (Nicken über das Rig)
        this.talkT -= dt;
        if (this.talkT <= 0) { this.talkT = 3 + this.rnd() * 4; this.char.talk(1.6 + this.rnd() * 1.6, 0.25); }
      }
    } else if (this.mode === 'carry') {
      if (!this.bending) this.yaw = turnToward(this.yaw, this.tgt.yaw, FOLK.turnTalk * dt);
    } else if (this.mode === 'sitDown' || this.mode === 'sit' || this.mode === 'standUp') {
      this.yaw = turnToward(this.yaw, this.tgt.yaw, FOLK.turnStand * 2 * dt);
    }
    // Sprint dicht vorbei: Schulter wegdrehen und kurz hinschauen
    if (player && pSpeed > SPACE.sprint && pd < SPACE.shoulder && this.shoulderT <= 0 && this.mode !== 'sit') {
      this.shoulderT = FOLK.shoulderT;
      const rel = wrap(Math.atan2(px - this.x, pz - this.z) - this.yaw);
      this.shoulderS = rel > 0 ? -1 : 1;
      this.gaze.reset();
    }
    let shoulder = 0;
    if (this.shoulderT > 0) { this.shoulderT -= dt; const u = 1 - this.shoulderT / FOLK.shoulderT; shoulder = Math.sin(Math.PI * Math.min(1, u)) * FOLK.shoulder * this.shoulderS; }
    // Blick: nur in Reichweite und im Sichtfeld, Kopf und Hals, hart begrenzt (Blick-Profil am Rig)
    const busy = this.mode === 'work' || this.mode === 'carry' || this.mode === 'talk' || this.mode === 'walk';
    const rel = player ? wrap(Math.atan2(px - this.x, pz - this.z) - this.yaw) : 0;
    const look = this.addressed || (player !== null && this.gaze.update(dt, this.shoulderT > 0 ? Math.min(pd, GAZE.range - 0.01) : pd, rel, busy, this.rnd));
    if (look && player) this.char.lookAt(px, player.y + 1.55, pz);
    else if (this.mode === 'talk') this.char.lookAt(this.tgt.gx, this.y + 1.5, this.tgt.gz);
    else this.char.lookAt(null);
    // Haltung im Unwetter: geduckt beim Gehen
    const duck = this.brisk && this.mode === 'walk' ? FOLK.duck : 0;
    this.duckK += (duck - this.duckK) * Math.min(1, dt * 2.5);
    if (this.char.rigX) this.char.rigX.extraPitch = this.duckK;
    // Boden: Höhe mit Hinweis (Taverne über der Gasse, Treppen, Stege); sitzend tiefer, damit das Becken auf der Sitzfläche ruht
    const gy = this.ground.height(this.x, this.z, this.y);
    if (Number.isFinite(gy)) this.y = gy;
    let py = this.y;
    if (this.mode === 'sit' || this.mode === 'sitDown' || this.mode === 'standUp') {
      const want = this.tgt.seatY - FOLK.seatH * this.char.holder.scale.y;
      py = this.mode === 'sit' ? want : this.y + (want - this.y) * 0.5;
    }
    this.char.place(this.x, py, this.z, this.yaw + shoulder);
    // Amboss-Schlag im Takt des Clips (Schmied)
    if (this.clipNow === 'Hammering' && this.onStrike) {
      const a = this.char.currentAction;
      if (a) {
        const u = (a.time / Math.max(1e-3, a.getClip().duration)) % 1;
        if (this.hammerPrev < HAMMER_HIT && u >= HAMMER_HIT) this.onStrike(this);
        this.hammerPrev = u;
      }
    }
    // Animation (Skelett, Gesicht, Stoff) nach Abstand gestaffelt: unter 8 m jedes Bild, bis 22 m 24 Hz, bis 60 m 12 Hz, dahinter 6 Hz.
    // Die Lage gleitet weiter jedes Bild (`place`); versetzte Startwerte verteilen die Figuren auf verschiedene Bilder
    this.acc += dt;
    const every = camDist < FOLK.animNear ? 0 : camDist < 22 ? 1 / 24 : camDist < 60 ? 1 / 12 : 1 / 6;
    if (this.acc >= every) {
      this.char.update(this.acc);
      this.acc = 0;
    }
  }

  /** Gehen entlang des Wegs: weich anlaufen, vor Kurven und Ziel bremsen, vorausschauend ausweichen */
  private walk(dt: number, others: Float32Array, n: number) {
    if (this.pathI >= this.pathN) { this.arrive(false); return; }
    const last = this.pathI === this.pathN - 1;
    const tx = this.path[this.pathI * 2], tz = this.path[this.pathI * 2 + 1];
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d < (last ? FOLK.arrive : FOLK.waypoint)) {
      this.pathI++;
      this.stuckT = 0; this.lastD = 1e9;
      if (this.pathI >= this.pathN) {
        this.x = tx; this.z = tz;
        if (this.tgt.act === 'sit' || this.tgt.act === 'inside' || this.tgt.act === 'work' || this.tgt.work) { /* Blickrichtung erst am Platz */ }
        this.arrive(false);
      }
      return;
    }
    // 4.9.8b-Polish: Tempo aus dem natürlichen Gang der Figur (Schritt passt immer); Regen zügiger im Gehen, Orkan im Jog
    const pace = this.hurry ? this.char.gait(_gait).jog * FOLK.hurry : this.char.naturalSpeed('02_walk') * this.tempo * (this.brisk ? FOLK.brisk : 1) * this.burden;
    // Ausweichen: geplanter Seitenversatz relativ zur Gehrichtung
    const vx = Math.sin(this.yaw) * this.vel, vz = Math.cos(this.yaw) * this.vel;
    avoidStep(this.x, this.z, vx, vz, others, n, this.avoid);
    const fx = dx / d, fz = dz / d, side = this.avoid.side * Math.min(1, d / 2);
    const want = Math.atan2(fx * 2.2 + fz * side, fz * 2.2 - fx * side);
    const diff = wrap(want - this.yaw);
    this.yaw = turnToward(this.yaw, want, FOLK.turnWalk * dt);
    const facing = Math.max(0, Math.cos(diff));
    const goal = pace * facing * this.avoid.slow * (last ? Math.min(1, d / 1.4) : 1);
    const rate = goal > this.vel ? FOLK.accel : FOLK.decel;
    this.vel += Math.sign(goal - this.vel) * Math.min(Math.abs(goal - this.vel), rate * dt);
    const bx = this.x, bz = this.z;
    let nx = this.x + Math.sin(this.yaw) * this.vel * dt, nz = this.z + Math.cos(this.yaw) * this.vel * dt;
    // Blase: nie näher als 0,69 m an die Spielfigur, 0,42 m an andere Leute. Die Figur gleitet seitlich vorbei (der Anteil der Bewegung
    // auf den anderen zu fällt weg) – sie blockiert nie und schiebt nie andere. Wer festhängt (`ghostT`), darf kurz durch Leute hindurch,
    // nie durch die Spielfigur (Raum > 1 m = Spielfigur)
    let mx = nx - bx, mz = nz - bz;
    for (let i = 0; i < n; i++) {
      const o = i * 5, R = others[o + 4], isPlayer = R > 1;
      if (!isPlayer && this.ghostT > 0) continue;
      const min = isPlayer ? R * 0.6 : 0.42;
      const rx = bx - others[o], rz = bz - others[o + 1], bd = Math.hypot(rx, rz);
      if (bd > min + 0.6 || bd < 1e-4) continue;
      const ux = rx / bd, uz = rz / bd, inward = mx * ux + mz * uz;
      const ad = Math.hypot(bx + mx - others[o], bz + mz - others[o + 1]);
      if (ad < min && inward < 0) { mx -= ux * inward; mz -= uz * inward; }
      if (bd < min) { const out = Math.min(min - bd, 0.8 * dt); mx += ux * out; mz += uz * out; }
    }
    nx = bx + mx; nz = bz + mz;
    const c = this.ground.constrain(nx, nz, 0.3, this.y);
    nx = c.x; nz = c.z;
    this.x = nx; this.z = nz;
    const moved = Math.hypot(nx - bx, nz - bz) / Math.max(dt, 1e-4);
    this.stepV += (Math.max(0.5, moved) - this.stepV) * Math.min(1, dt * 5);
    this.char.setLocoSpeed(this.stepV);
    // Fortschritt zum Wegpunkt; ohne Fortschritt (Gedränge an einer Engstelle) kurz durch Leute hindurch, beim dritten Mal neu planen.
    // Nie Wegpunkte überspringen (die gerade Linie zum übernächsten Punkt führt durch Wände)
    if (this.ghostT > 0) this.ghostT -= dt;
    // Der beste Abstand bleibt über ein Feststecken hinweg stehen (ein Zurücksetzen auf „unendlich“ zählte den nächsten Schritt als
    // Fortschritt und löschte den Zähler: der neue Weg kam nie). Hängt die Figur auch mit neuem Weg kurz vor dem Ziel fest (Platz knapp an
    // einer Wand, Engstelle), bleibt sie dort stehen, wo sie ist – nie versetzen
    if (d < this.lastD - 0.05) { this.lastD = d; this.stuckT = 0; this.stuckN = 0; }
    else {
      this.stuckT += dt;
      if (this.stuckT > FOLK.stuck) {
        this.stuckT = 0; this.ghostT = 2.5;
        if (++this.stuckN >= 3) {
          this.stuckN = 0;
          if (this.goalRepaths >= 1 && Math.hypot(this.tgt.x - this.x, this.tgt.z - this.z) < FOLK.giveUp) {
            // nie neben dem Möbel hinsetzen (Sitzhöhe passt nur am Platz)
            if (this.tgt.act === 'sit') this.tgt.act = 'stand';
            this.tgt.x = this.x; this.tgt.z = this.z; this.pathI = this.pathN; this.arrive(false);
          } else this.wantsRepath = true;
        }
      }
    }
  }

  /** Tempo der Figur (Ausweichen der anderen) */
  get vx(): number { return this.mode === 'walk' ? Math.sin(this.yaw) * this.vel : 0; }
  get vz(): number { return this.mode === 'walk' ? Math.cos(this.yaw) * this.vel : 0; }

  dispose() {
    this.onStrike = null;
    this.char.holder.removeFromParent();
    this.char.dispose();
  }
}

function wrap(a: number): number { return a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2)); }
function turnToward(cur: number, want: number, max: number): number {
  const d = wrap(want - cur);
  return cur + (d > max ? max : d < -max ? -max : d);
}
