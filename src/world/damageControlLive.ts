/**
 * 4.9.8c-3: Seewelt-Schicht der Schadenskontrolle – was der Spieler von Lecks, Bilge und Arbeit an Bord sieht, hört und tut.
 *
 * - Treffer (`Ship.onBreach`): Splitter, Holzstaub, Kamera-Stoß nach Entfernung, tiefes Holzbersten.
 * - Wasserstrahlen im Unterdeck: Wurfparabeln aus jedem offenen Leck (Stufe 1 feiner Zischstrahl, 2 kräftiger Bogen, 3 breiter Schwall), kräftiger,
 *   wenn die Bordwand eintaucht; EIN dynamisches Netz für alle Strahlen (vorab angelegt, nichts Neues je Bild), Fließwasser-Programm der Brunnen
 *   (`leakJetMaterial`: feste Laternen-Helligkeit), Sprühnebel und Schaum über den Staub-Teilchen, Wasserrauschen je Leck im Raum.
 * - Ein-Tasten-Kontext [E] an Deck: Planken aus der Kiste, Leck flicken (halten, Hammer in der Hand), Lenzpumpe (halten, Schwengel und Speigatt-Strahl),
 *   Eimer schöpfen und an Reling oder Gräting ausgießen. Am Gamepad und am Handy dieselbe Aktions-Taste wie sonst (`interact`).
 * - Hafenschutz (Ankerglück), Holzächzen ab 60 %, Mitspieler-Paket (≤ 4 Hz), Wirbel sinkender Schiffe.
 * Regeln und Zahlen nur in `naval/hullDamage.ts` / `data/hullDamage.ts` (über `ShipDamageControlAPI`).
 */
import { BufferAttribute, BufferGeometry, CircleGeometry, Color, Group, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { bank, type BankVoice, type PlayOpts } from '../audio/AudioSampleBank';
import { HULL_DAMAGE as H } from '../data/hullDamage';
import { goldMasterLayout, leakWorkPoint } from '../data/shipGoldMaster';
import type { Input } from '../core/input/input';
import type { Character } from '../entities/character/character';
import type { PlayerFoot } from '../entities/player/playerFoot';
import type { Ship } from '../entities/ship/ship';
import { bilgeSurfaceAt } from '../entities/ship/testHull';
import { ShipDamageControlAPI as API } from '../naval/damageControl';
import { crewSplash } from '../crew/crewSound';
import { breachesBySeverity, emptyDamageNet, type BreachHit, type PlankHand } from '../naval/hullDamage';
import { damagePacketDue, type ShipDamageNet } from '../net/mmoProtocol';
import type { DebrisSystem } from './debris';
import { bilgeMaterial, leakJetMaterial, seaJetMaterial } from './fountain';
import type { EmitOpts, ParticleSystem } from './particles';

/** Was die Seewelt der Schicht gibt (alles über Rückrufe: die Schicht hält keine Welt-Zustände fest) */
export interface DamageLiveHost {
  ship(): Ship;
  foot(): PlayerFoot | null;
  player(): Character | null;
  /** Spielfigur zu Fuß auf dem eigenen Deck (nicht am Steuer, nicht an Land, nicht auf fremdem Deck) */
  onOwnDeck(): boolean;
  /** Spielfigur gehört gerade zum eigenen Schiff (am Steuer oder an Deck): Kamera-Stöße und HUD */
  aboard(): boolean;
  /** Abstand zur Reling am Weltpunkt (Deck der Figur); ≥ 9 = keine Reling */
  railDistance(x: number, z: number): number;
  camera(): Vector3;
  heightAt(x: number, z: number): number;
  fury(): number;
  /** Hafenschutz: kein Zufluss, kein Sinken (Ankerglück, Prolog) */
  frozen(): boolean;
  /** Schiff liegt am Steg (Anlegen bis Ablegen): die Hafenmannschaft lenzt (`HULL_DAMAGE.dockPumps`) */
  docked?(): boolean;
  spray: ParticleSystem;
  dust: ParticleSystem;
  sparks: ParticleSystem;
  debris: DebrisSystem;
  kick(dx: number, dz: number, k: number): void;
  shake(k: number): void;
  message(text: string): void;
  /** Schadenspaket an den Shard (nur geteilte Welt) */
  netSend(d: ShipDamageNet): void;
  crewCall?(): void;
}

export type DamageTask = 'none' | 'repair' | 'pump' | 'scoop' | 'dump';

/** Anzeige der Kapitänstafel (gelesen von `Game`, ≤ 4 Hz) */
export interface DamageHudView { open: number; bilge: number; inflow: number; planks: number; hand: number; bucket: 0 | 1 | 2; critical: boolean; frozen: boolean }

// ---------- Strahlen: ein Netz, vorab angelegt ----------
const SEG = 10;
const RAD = 6;
const RING = RAD + 1;
const VPT = (SEG + 1) * RING;
const IPT = SEG * RAD * 6;
const MAX_TUBES = 18;
/** Strahlen je Stufe: Fächerwinkel (rad), Startradius (m), Anteil der Geschwindigkeit */
const JET_SHAPE: readonly (readonly { a: number; r: number; v: number }[])[] = [
  [],
  [{ a: 0, r: 0.011, v: 1 }],
  [{ a: 0, r: 0.032, v: 1 }, { a: 0.3, r: 0.014, v: 0.78 }],
  [{ a: -0.32, r: 0.05, v: 0.9 }, { a: 0, r: 0.072, v: 1 }, { a: 0.32, r: 0.05, v: 0.88 }],
];
/** Ausströmen je Stufe (m/s waagrecht, m/s nach oben) und Aufweiten des Strahls entlang der Bahn */
const JET_V = [0, 3.1, 2.5, 1.8];
const JET_UP = [0, 0.9, 0.62, 0.38];
const JET_SPREAD = [0, 0.5, 0.8, 1.5];
const G = 9.81;

// Sprühnebel und Schaum im Unterdeck: dunkel genug für das Laternenlicht (die Teilchen sind unbeleuchtet), feine Tröpfchen statt Staubwolken
const MIST = new Color(0.4, 0.46, 0.5);
const FOAM = new Color(0.56, 0.6, 0.62);
const WOOD_DUST = new Color(0.42, 0.31, 0.2);
const WOOD_HEX = '#5b3d22';
const SPARK = new Color(2.2, 1.4, 0.6);
const SEA_FOAM = new Color(0.9, 0.95, 1);

// Arbeitsplätze und Reichweiten (m)
const REACH_BREACH = 1.35;
const REACH_PUMP = 1.25;
const REACH_CRATE = 1.4;
/**
 * 4.9.8c-4 Hammertakt: Schläge je Flick-Stufe (2,4 / 3,5 / 4,6 s → je rund 0,6 s); der Klang fällt auf jeden Anteil k/N des Fortschritts,
 * der letzte genau aufs Fertig. Die Arbeitsanimation läuft über den Fortschritt (`syncHammer`), Schlag und Klang treffen also zusammen.
 */
export const HAMMER_BEATS: readonly number[] = [0, 4, 6, 8];
/** Schlag im Clip `Hammering` (2,67 s): tiefster Punkt der rechten Hand bei 10 % und 60 % der Cliplänge – zwei Schläge je Durchlauf (gemessen 4.9.8c-4) */
export const HAMMER_CLIP = { name: 'Hammering', at: 0.1, per: 2 };
const BUCKET_KEEP = 4;
/** 5.0a-2: Eimer-Zyklus – Schöpfen bis zu diesem Anteil, Ausgießen ab diesem Anteil; Lenzen ab so vielen Litern */
const BAIL_SCOOP = 0.45, BAIL_POUR = 0.68, BAIL_MIN_L = 1;
const fmtL = (l: number) => `${l.toLocaleString('de-DE')} L`;
/** Mitte des Eimers unter dem Bügel (m, Modellraum) */
const BUCKET_MID = -0.37;
/** Eimer-Rand unter dem Bügel und Lippe der Öffnung (Ausguss des Wasserbogens) */
const BUCKET_RIM = -0.22, BUCKET_LIP = 0.16;

// Modul-Temporäre (nichts Neues je Bild)
const _inv = new Matrix4();
const _p = new Vector3();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _s = new Vector3();
const _w = new Vector3();
const _w2 = new Vector3();
const _t = new Vector3();
const _n = new Vector3();
const _b = new Vector3();
const _ref = new Vector3();
const _axisX = new Vector3(1, 0, 0);
const _axisY = new Vector3(0, 1, 0);
const _pts: Vector3[] = Array.from({ length: SEG + 1 }, () => new Vector3());
const _order: number[] = [];
const _local = { x: 0, y: 0, z: 0 };

const _eo: EmitOpts = { speed: 0, up: 0, life: 0, color: MIST };
/** Teilchen-Optionen ohne neues Objekt je Aufruf (ein geteiltes Arbeitsobjekt, gilt nur bis zum nächsten `eo`) */
function eo(speed: number, up: number, life: number, color: Color, spread = 0.3, size = 1, vx = 0, vz = 0): EmitOpts {
  _eo.speed = speed; _eo.up = up; _eo.life = life; _eo.color = color; _eo.spread = spread; _eo.size = size; _eo.vx = vx; _eo.vz = vz;
  return _eo;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Dynamisches Röhren-Netz (Strahlen): Lage, Normale, u, Saat; fester Index; Zeichnen über `drawRange` */
class JetMesh {
  readonly mesh: Mesh;
  private readonly pos: BufferAttribute;
  private readonly nor: BufferAttribute;
  private readonly u: BufferAttribute;
  private readonly seed: BufferAttribute;
  n = 0;

  constructor(max: number, material: Mesh['material'], name: string) {
    const geo = new BufferGeometry();
    this.pos = new BufferAttribute(new Float32Array(max * VPT * 3), 3);
    this.nor = new BufferAttribute(new Float32Array(max * VPT * 3), 3);
    this.u = new BufferAttribute(new Float32Array(max * VPT), 1);
    this.seed = new BufferAttribute(new Float32Array(max * VPT), 1);
    for (const a of [this.pos, this.nor, this.u, this.seed]) a.setUsage(35048 /* DynamicDrawUsage */);
    geo.setAttribute('position', this.pos);
    geo.setAttribute('normal', this.nor);
    geo.setAttribute('aU', this.u);
    geo.setAttribute('aSeed', this.seed);
    const idx = new Uint16Array(max * IPT);
    let o = 0;
    for (let t = 0; t < max; t++) {
      const base = t * VPT;
      for (let k = 0; k < SEG; k++) for (let i = 0; i < RAD; i++) {
        const a = base + k * RING + i, b = a + 1, c = a + RING, d = c + 1;
        idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
      }
    }
    geo.setIndex(new BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    this.mesh = new Mesh(geo, material);
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.userData.noOutline = true;
    this.mesh.visible = false;
  }

  begin() { this.n = 0; }

  /** Röhre entlang `_pts` (Schiffsraum), Radius r0 · (1 + spread · u) */
  tube(r0: number, spread: number, seed: number): boolean {
    if (this.n >= this.pos.count / VPT) return false;
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, U = this.u.array as Float32Array, S = this.seed.array as Float32Array;
    let v = this.n * VPT;
    for (let k = 0; k <= SEG; k++) {
      const a = _pts[Math.max(0, k - 1)], b = _pts[Math.min(SEG, k + 1)];
      _t.subVectors(b, a);
      if (_t.lengthSq() < 1e-10) _t.set(0, -1, 0);
      _t.normalize();
      _ref.copy(Math.abs(_t.y) < 0.95 ? _axisY : _axisX);
      _n.crossVectors(_ref, _t).normalize();
      _b.crossVectors(_t, _n).normalize();
      const u = k / SEG, r = r0 * (1 + spread * u);
      const c = _pts[k];
      for (let i = 0; i <= RAD; i++) {
        const ang = (i / RAD) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        const dx = _n.x * ca + _b.x * sa, dy = _n.y * ca + _b.y * sa, dz = _n.z * ca + _b.z * sa;
        P[v * 3] = c.x + dx * r; P[v * 3 + 1] = c.y + dy * r; P[v * 3 + 2] = c.z + dz * r;
        N[v * 3] = dx; N[v * 3 + 1] = dy; N[v * 3 + 2] = dz;
        U[v] = u; S[v] = seed;
        v++;
      }
    }
    this.n++;
    return true;
  }

  end() {
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n * IPT);
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    const cnt = this.n * VPT;
    for (const a of [this.pos, this.nor] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, cnt * 3); a.needsUpdate = true; }
    for (const a of [this.u, this.seed] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, cnt); a.needsUpdate = true; }
  }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}

/** Wurfparabel in `_pts` (Schiffsraum): Start p, waagrechte Richtung (dx, dz), Tempo v, nach oben vy, endet auf Höhe yEnd */
function parabola(px: number, py: number, pz: number, dx: number, dz: number, v: number, vy: number, yEnd: number): number {
  const drop = Math.max(0.02, py - yEnd);
  const t = (vy + Math.sqrt(vy * vy + 2 * G * drop)) / G;
  for (let k = 0; k <= SEG; k++) {
    const tt = (t * k) / SEG;
    _pts[k].set(px + dx * v * tt, py + vy * tt - 0.5 * G * tt * tt, pz + dz * v * tt);
  }
  return t;
}

interface LeakVoice { v: BankVoice | null; sock: number; idle: number }

export class DamageControlLive {
  /** Planken in der Hand der Spielfigur (höchstens `HULL_DAMAGE.handMax`) */
  readonly hand: PlankHand = { planks: 0 };
  task: DamageTask = 'none';
  /** Sockel des laufenden Flickens */
  taskSock = -1;
  /** Fortschritt der laufenden Arbeit (0 … 1), für den Ring */
  progress = 0;
  /** Eimer: 0 keiner, 1 leer in der Hand, 2 voll */
  bucket: 0 | 1 | 2 = 0;
  /** Zähler für Prüfungen */
  readonly stats = { breaches: 0, repaired: 0, pumped: 0, bailed: 0, scoops: 0, dumps: 0, crates: 0, jets: 0, sent: 0, applied: 0, groans: 0, nails: 0, cycles: 0, bailedL: 0 };

  private readonly jets: JetMesh;
  private readonly scupper: JetMesh;
  private taskT = 0;
  private beatN = 0;
  private taskLv = 1;
  private bucketT = 0;
  private dumped = false;
  /** 4.9.8c-3: Guss über die Reling (sonst durch die Gräting ins Unterdeck) */
  private pourRail = false;
  private dt = 1 / 60;
  private emitT = 0;
  private groanT = 6;
  private netT = 0;
  private lastNet: ShipDamageNet | null = null;
  private readonly net: ShipDamageNet = { ship: '', ...emptyDamageNet() };
  private readonly leakVoices: LeakVoice[] = Array.from({ length: 4 }, () => ({ v: null, sock: -1, idle: 0 }));
  private pumpVoice: BankVoice | null = null;
  private pumpPhase = 0;
  private pumpAngle = 0;
  private pumpFlow = 0;
  /** welche Pumpe gerade läuft (Index in `damagePoints.pumps`) */
  private pumpIdx = 0;
  private readonly leverBase = new WeakMap<Object3D, Quaternion>();
  private hammer: Group | null = null;
  private bucketObj: Group | null = null;
  private water: Mesh | null = null;
  private toolOwner: Character | null = null;
  private toolShip: Ship | null = null;
  private readonly onBreachFn = (i: number, hit: BreachHit, power: number) => this.breachFx(i, hit, power);
  private wiredShip: Ship | null = null;
  private preloaded = false;
  private sinkFx = new WeakMap<Ship, number>();

  constructor(private readonly host: DamageLiveHost) {
    this.jets = new JetMesh(MAX_TUBES, leakJetMaterial(), 'leck_strahlen');
    this.scupper = new JetMesh(1, seaJetMaterial(), 'speigatt_strahl');
  }

  // ---------- Logik (60 Hz) ----------

  /** Je Logikschritt vor dem Kontext: Umwelt der Bilge, Hafenschutz, Mitspieler-Paket, Ächzen */
  step(dt: number) {
    this.dt = dt;
    const s = this.host.ship();
    if (this.wiredShip !== s) {
      if (this.wiredShip && this.wiredShip.onBreach === this.onBreachFn) this.wiredShip.onBreach = null;
      this.wiredShip = s;
      this.dropTools();
      this.task = 'none';
    }
    s.onBreach = this.onBreachFn;
    const de = s.damageEnv;
    de.cap = 100;
    de.frozen = this.host.frozen();
    de.sea = this.host.fury();
    de.pump = this.host.docked?.() ? H.dockPumps : 0;
    const d = s.hullDamage;
    // Holz ächzt ab 60 %: tiefe, langsame Knarren aus dem Rumpf
    if (d.bilge >= H.groanAt && s.sinking <= 0) {
      this.groanT -= dt;
      if (this.groanT <= 0) {
        const k = clamp01((d.bilge - H.groanAt) / (100 - H.groanAt));
        this.groanT = 5.5 - 3 * k + Math.random() * 2;
        _w.set(0, s.model.deckY * 0.4, 0).applyMatrix4(s.model.group.matrixWorld);
        bank.play('s.creak', { at: _w, vol: 0.55 + 0.5 * k, rate: 0.62 + 0.1 * Math.random(), prio: 2, inside: this.host.onOwnDeck() });
        this.stats.groans++;
      }
    } else this.groanT = Math.min(this.groanT, 3);
    // Mitspieler: höchstens 4 Hz, nur bei Änderung
    this.netT += dt;
    d.toNet(this.net);
    this.net.ship = s.entityId;
    if (damagePacketDue(this.netT, this.lastNet, this.net)) {
      this.host.netSend(this.net);
      if (!this.lastNet) this.lastNet = { ship: '', ...emptyDamageNet() };
      Object.assign(this.lastNet, this.net);
      this.netT = 0;
      this.stats.sent++;
    }
  }

  /** Soll das eigene Schiff vollgelaufen sinken? (Bilge 100 %, kein Hafenschutz) */
  wantsSink(): boolean {
    const s = this.host.ship();
    return !s.damageEnv.frozen && s.hullDamage.bilge >= 100 && s.sinking <= 0 && s.alive;
  }

  /**
   * Kontext an Deck (zu Fuß, eigenes Schiff): liefert die Beschriftung der Plakette oder null. Taste: `talk` (E) bzw. `interact`
   * (Gamepad, Handy-Plakette) – beide lösen dasselbe aus. Halten: Flicken, Pumpen; Drücken: Kiste, Schöpfen, Ausgießen.
   */
  context(input: Input): string | null {
    const f = this.host.foot(), s = this.host.ship(), ch = this.host.player();
    if (!f || !ch || !this.host.onOwnDeck() || s.sinking > 0) { this.cancel(); return null; }
    const down = input.down('talk') || input.down('interact');
    const pressed = input.pressed('talk') || input.pressed('interact');
    const dt = this.dt;
    const d = s.hullDamage, pts = s.damagePoints;
    const lp = this.toLocal(s, f.x, f.y, f.z);
    const gm = !!s.model.gm;
    const lay = gm ? goldMasterLayout(s.cls) : null;
    const lower = !!lay && lp.y < lay.lower.floorY + 1.1 && lp.y > lay.lower.floorY - 0.6;

    // laufende Arbeit
    if (this.task === 'repair') {
      if (!down || !d.levels[this.taskSock]) { this.finishRepair(false); return null; }
      const r = API.applyRepairTick(s, this.taskSock, dt, this.hand);
      this.progress = r.progress;
      const nb = HAMMER_BEATS[this.taskLv] || 4;
      const beat = Math.floor(r.progress * nb + 1e-6);
      if (r.state === 'working' && beat > this.beatN) { this.beatN = beat; this.nail(s); }
      if (r.state === 'working') this.syncHammer(f, r.progress * nb);
      if (r.state === 'done') {
        this.nail(s);
        this.stats.repaired++;
        this.finishRepair(true);
        this.host.message(`Leck geflickt · ${this.hand.planks} Planke${this.hand.planks === 1 ? '' : 'n'} in der Hand`);
        return null;
      }
      if (r.state === 'noPlanks') { this.finishRepair(false); this.host.message('Keine Planken mehr in der Hand – hol neue aus der Kiste.'); return null; }
      return `Flicken … ${Math.round(r.progress * 100)} %`;
    }
    // 5.0a-2: Lenz-Zyklus – Drücken startet genau einen Zyklus, Halten reiht den nächsten an; ein Druck mitten im Zyklus zählt nicht
    if (this.task === 'pump' || this.task === 'scoop' || this.task === 'dump') {
      const pump = this.task === 'pump';
      const cyc = pump ? H.pumpCycleS : H.bucketCycleS;
      this.taskT += dt;
      this.progress = clamp01(this.taskT / cyc);
      if (!pump) {
        // Eimer: Schöpfen bis 45 %, dann Ausgießen in die Lenzrinne an der Bordwand
        if (this.task === 'scoop' && this.taskT >= cyc * BAIL_SCOOP) {
          this.task = 'dump'; this.bucket = 2; this.dumped = false; this.pourRail = false;
          f.work = 'throw';
          this.playAt('ship.bucket', f.x, f.y + 0.3, f.z, 0.75, 1, true);
        }
        if (this.task === 'dump' && !this.dumped && this.taskT >= cyc * BAIL_POUR) { this.dumped = true; this.pourFx(s, f); }
      } else this.pumpFlow = d.bilge > 0 ? 1 : 0;
      if (this.taskT + 1e-9 >= cyc) {
        const got = API.applyBailLiters(s, H.cycleL);
        this.stats.cycles++; this.stats.bailedL += got;
        if (pump) this.stats.pumped++; else this.stats.dumps++;
        this.cycleSplash(s, f, pump, got);
        if (down && d.waterL >= BAIL_MIN_L) { this.startCycle(s, f, pump, pump ? this.pumpIdx : -1); }
        else { this.endCycle(); return null; }
      }
      const left = Math.max(0, Math.round(d.waterL));
      return `${pump ? 'Pumpen' : 'Wasser schöpfen'} … ${fmtL(left)} an Bord`;
    }

    // Plankenkiste
    const crate = pts.planks;
    if (this.near(lp, crate.x, crate.y, crate.z, REACH_CRATE, crate.zone, lay)) {
      const room = H.handMax - this.hand.planks;
      if (pressed) {
        if (room <= 0) this.host.message(`Du trägst schon ${H.handMax} Planken.`);
        else if (d.planks <= 0) this.host.message('Die Kiste ist leer – Planken gibt es auf der Werft in Ankerglück oder aus Treibgut.');
        else {
          const n = API.takePlanks(s, this.hand);
          this.stats.crates++;
          this.playAt('ship.rope', f.x, f.y + 0.8, f.z, 0.6, 1.2, true);
          this.host.message(`+${n} Planke${n === 1 ? '' : 'n'} · in der Hand ${this.hand.planks}/${H.handMax} · Kiste ${Math.round(d.planks)}`);
        }
      }
      return `Planken nehmen (${this.hand.planks}/${H.handMax} · Kiste ${Math.round(d.planks)})`;
    }

    // Leck in Reichweite (mit Planken in der Hand geht Flicken vor; ohne Planken darf man daneben lenzen)
    const sock = this.breachNear(s, lp, lower, lay);
    let plankHint: string | null = null;
    if (sock >= 0) {
      const lv = d.levels[sock];
      const cost = H.plankCost[lv];
      if (this.hand.planks >= cost) {
        if (down) { this.startRepair(s, f, sock); return 'Flicken …'; }
        return `Leck flicken (Stufe ${lv}, halten)`;
      }
      plankHint = `Leck (Stufe ${lv}) – Planken holen`;
    }

    // 5.0a-2: Lenzen mit [E] – an jeder Pumpe `cycleL` (5.0a-4: 120 L) je 1,5 s, überall im stehenden Bilgewasser des Unterdecks je 1,8 s (Eimer)
    const water = d.waterL >= BAIL_MIN_L;
    if (water) {
      for (let i = 0; i < pts.pumps.length; i++) {
        const pp = pts.pumps[i];
        if (!this.near(lp, pp.x, pp.y, pp.z, REACH_PUMP, pp.zone, lay)) continue;
        if (pressed || down) { this.startCycle(s, f, true, i); return 'Pumpen …'; }
        return `Pumpen / Wasser schöpfen · ${fmtL(Math.round(d.waterL))} an Bord`;
      }
      const p0 = pts.pump;
      if (lower || (!lay && !!p0 && Math.hypot(lp.x - p0.x, lp.z - p0.z) < 2.6)) {
        if (pressed || down) { this.startCycle(s, f, false, -1); return 'Wasser schöpfen …'; }
        return `Wasser schöpfen · ${fmtL(Math.round(d.waterL))} an Bord`;
      }
    }
    if (plankHint) {
      if (pressed) this.host.message(d.planks > 0 ? 'Keine Planken in der Hand – hol sie aus der Plankenkiste im Unterdeck.' : 'Keine Planken mehr an Bord!');
      return plankHint;
    }
    return null;
  }

  /** Arbeit sofort beenden (Deck verlassen, Steuer, Untergang, Teleport): Fortschritt verfällt, Werkzeug weg */
  cancel() {
    if (this.task === 'repair') this.finishRepair(false);
    else if (this.task !== 'none') this.endCycle();
    if (this.bucket) this.bucket = 0;
    this.dropTools();
  }

  /** Werft (Ankerglück): Narben weg, Kiste voll – die Hand bleibt */
  get handPlanks() { return this.hand.planks; }

  hudView(out: DamageHudView): DamageHudView | null {
    const s = this.host.ship(), d = s.hullDamage;
    const open = d.openCount();
    if (!this.host.aboard() || (open === 0 && d.bilge <= H.hudFrom && this.task === 'none' && !this.bucket)) return null;
    out.open = open; out.bilge = d.bilge; out.inflow = d.lastInflow; out.planks = d.planks; out.hand = this.hand.planks;
    out.bucket = this.bucket; out.critical = d.bilge >= H.criticalAt; out.frozen = s.damageEnv.frozen;
    return out;
  }

  // ---------- Darstellung (je gezeichnetem Bild) ----------

  render(frameDt: number) {
    const s = this.host.ship();
    const g = s.model.group;
    g.updateWorldMatrix(true, false);
    this.renderTools(frameDt);
    this.renderJets(s, frameDt);
    this.renderPump(s, frameDt);
    this.renderLeakAudio(s, frameDt);
  }

  /** Wirbel, Blasen und Schaum über sinkenden Schiffen in Kameranähe (eigenes und fremde) */
  sinkVortex(list: readonly Ship[], frameDt: number) {
    const cam = this.host.camera();
    for (const s of list) {
      if (s.sinking <= 0 || s.sinking > 9) continue;
      if (Math.hypot(s.x - cam.x, s.z - cam.z) > 320) continue;
      let acc = (this.sinkFx.get(s) ?? 0) + frameDt;
      while (acc > 0.07) {
        acc -= 0.07;
        const k = Math.min(1, s.sinking / 3);
        const r = s.cls.W * (0.6 + 0.5 * k) + Math.random() * s.cls.L * 0.25;
        const a = Math.random() * Math.PI * 2;
        const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r * (s.cls.L / s.cls.W) * 0.45;
        const y = this.host.heightAt(x, z) + 0.15;
        // Strudel: viele kleine Schaumflocken laufen flach und tangential um das Wrack (große Teilchen wirken auf dem Meer als weiße Kugeln)
        this.host.spray.emit(4, x, y, z, eo(0.6, 0.22 + 0.2 * k, 1.6, SEA_FOAM, 0.9, 0.5, -Math.sin(a) * 2.4 * k, Math.cos(a) * 2.4 * k));
        // Blasen steigen aus dem Rumpf und zerplatzen knapp über dem Wasser
        const bx = s.x + (Math.random() - 0.5) * s.cls.W, bz = s.z + (Math.random() - 0.5) * s.cls.L * 0.6;
        this.host.spray.emit(2, bx, this.host.heightAt(bx, bz) + 0.05, bz, eo(0.35, 1.1 + 1.2 * k, 0.55, SEA_FOAM, 0.35, 0.34));
      }
      this.sinkFx.set(s, acc);
    }
  }

  // ---------- intern: Treffer ----------

  private breachFx(i: number, hit: BreachHit, _power: number) {
    const s = this.host.ship();
    const sk = s.damageSockets[i];
    if (!sk) return;
    this.stats.breaches++;
    if (!this.preloaded) { this.preloaded = true; for (const id of ['ship.nail', 'ship.bucket', 'ship.rope']) void bank.load(id); }
    const lv = s.hullDamage.levels[i] || 2;
    const m = s.model.group.matrixWorld;
    _w.set(sk.x, sk.y, sk.z).applyMatrix4(m);
    _w2.set(sk.inner[0], sk.inner[1], sk.inner[2]).applyMatrix4(m);
    // nach außen: Richtung der Außenhaut in der Welt (nur Drehung)
    _n.set(sk.out[0], sk.out[1], sk.out[2]).transformDirection(m);
    const h = this.host;
    h.debris.splinters(_w.x, _w.y, _w.z, _n.x, _n.z, 6 + 4 * lv, WOOD_HEX);
    h.sparks.emit(3 + lv, _w.x, _w.y, _w.z, eo(6, 2, 0.35, SPARK, 0.4));
    // innen: Holzstaub und Späne fliegen in den Raum
    h.dust.emit(10 + 6 * lv, _w2.x, _w2.y, _w2.z, eo(2.4, 1.1, 1.1, WOOD_DUST, 0.7, 1, -_n.x * 2.5, -_n.z * 2.5));
    // Spritzer an der Wasserlinie: viele kleine Tropfen (große Gischt-Teilchen wirken auf dem Meer als weiße Kugeln)
    if (s.dipOf(i) > 0.2 || sk.row === 0) h.spray.emit(10 + 4 * lv, _w.x, _w.y, _w.z, eo(3.2, 2.2, 0.7, SEA_FOAM, 0.7, 0.4, _n.x * 2, _n.z * 2));
    // tiefes Holzbersten (Bass), dazu Splittern und – bei offener Bordwand – ein Schwall
    const inside = h.onOwnDeck();
    bank.play('s.woodhit', { at: _w, vol: 1.15, rate: 0.68 + 0.08 * Math.random(), prio: 3, inside, punch: true });
    bank.play('s.creak', { at: _w, vol: 0.7, rate: 0.5 + 0.06 * lv, prio: 2, inside });
    if (hit === 'blown') bank.play('ship.nail', { at: _w, vol: 0.8, rate: 0.7, prio: 2, inside });
    // Kamera-Stoß nach Entfernung (nur an Bord)
    if (h.aboard()) {
      const cam = h.camera();
      const dx = cam.x - _w.x, dz = cam.z - _w.z, dist = Math.hypot(dx, dz) || 1;
      const k = (0.35 + 0.15 * lv) * clamp01(1 - dist / 45);
      if (k > 0.02) { h.kick(dx / dist, dz / dist, k); h.shake(k * 0.35); }
      if (hit === 'open' && s.hullDamage.openCount() === 1) h.crewCall?.();
    }
  }

  // ---------- intern: Arbeit ----------

  private toLocal(s: Ship, x: number, y: number, z: number) {
    _inv.copy(s.model.group.matrixWorld).invert();
    _p.set(x, y, z).applyMatrix4(_inv);
    _local.x = _p.x; _local.y = _p.y; _local.z = _p.z;
    return _local;
  }

  private near(lp: { x: number; y: number; z: number }, x: number, y: number, z: number, r: number, zone: number, lay: unknown): boolean {
    if (Math.hypot(lp.x - x, lp.z - z) > r) return false;
    // gleiche Ebene (Unterdeck 3 gegen Hauptdeck 0): Höhe im Schiffsraum
    const dy = lp.y - y;
    return lay ? dy > -0.6 && dy < 1.2 : dy > -0.8 && dy < 1.6 && zone >= 0;
  }

  /** Offenes Leck in Reichweite (Gold-Master: Stand vor der Wegerung im Unterdeck; sonst an der Reling darüber) */
  private breachNear(s: Ship, lp: { x: number; y: number; z: number }, lower: boolean, lay: ReturnType<typeof goldMasterLayout>): number {
    const d = s.hullDamage, b = s.damagePoints.breach;
    let best = -1, bd = REACH_BREACH;
    for (let i = 0; i < d.n; i++) {
      if (!d.levels[i]) continue;
      const k = s.damageSockets[i];
      let sx: number, sz: number;
      if (lay) {
        if (!lower) continue;
        // 5.0a-3: Arbeitspunkt nie mehr als 0,6 m über den begehbaren Rand hinaus (schlanke Rümpfe)
        const wp = leakWorkPoint(lay.lower, k.inner, k.in);
        sx = wp[0]; sz = wp[1];
      } else {
        if (Math.abs(lp.y - b.floorY) > 1.2) continue;
        sx = Math.sign(k.x) * b.railX; sz = k.z;
      }
      const dd = Math.hypot(lp.x - sx, lp.z - sz);
      if (dd < bd) { bd = dd; best = i; }
    }
    return best;
  }

  private faceLocal(s: Ship, f: PlayerFoot, lx: number, lz: number) {
    const lp = this.toLocal(s, f.x, f.y, f.z);
    const ax = lx - lp.x, az = lz - lp.z;
    if (ax * ax + az * az < 1e-4) return;
    // Schiffsraum → Welt: Gier des Schiffs plus lokale Gier
    f.face(s.heading + Math.atan2(ax, az));
  }

  private startRepair(s: Ship, f: PlayerFoot, sock: number) {
    this.task = 'repair'; this.taskSock = sock; this.beatN = 0; this.taskLv = Math.max(1, s.hullDamage.levels[sock] || 1); this.progress = 0;
    this.bucket = 0;
    const k = s.damageSockets[sock];
    this.faceLocal(s, f, k.inner[0], k.inner[2]);
    f.work = 'hammer';
    f.toolHeld = false;
  }

  private finishRepair(done: boolean) {
    const s = this.host.ship(), f = this.host.foot();
    if (!done && this.taskSock >= 0) s.hullDamage.cancelRepair(this.taskSock);
    this.task = 'none'; this.taskSock = -1; this.progress = 0;
    this.dropTools();
    if (f) f.work = null;
  }

  /** Arbeitsanimation am Fortschritt führen: bei ganzzahligem `b` steht der Hammer im Schlag (Clip-Zeit statt freier Wiedergabe) */
  private syncHammer(f: PlayerFoot, b: number) {
    const a = f.workAction;
    if (!a || a.getClip().name !== HAMMER_CLIP.name) return;
    const dur = a.getClip().duration;
    const u = HAMMER_CLIP.at + b / HAMMER_CLIP.per;
    a.timeScale = 0;
    a.time = (u - Math.floor(u)) * dur;
  }

  private nail(s: Ship) {
    const i = this.taskSock;
    const k = s.damageSockets[i];
    if (!k) return;
    _w.set(k.inner[0], k.inner[1], k.inner[2]).applyMatrix4(s.model.group.matrixWorld);
    bank.play('ship.nail', { at: _w, vol: 0.85, rate: 0.94 + Math.random() * 0.12, prio: 2, inside: true, cooldownMs: 120 });
    this.host.dust.emit(3, _w.x, _w.y, _w.z, eo(1, 0.5, 0.6, WOOD_DUST, 0.3));
    this.stats.nails++;
  }

  /** 5.0a-2: einen Lenz-Zyklus beginnen (Pumpe `i` oder Eimer im Bilgewasser) */
  private startCycle(s: Ship, f: PlayerFoot, pump: boolean, i: number) {
    this.taskT = 0; this.progress = 0; this.dumped = false;
    if (pump) {
      this.task = 'pump'; this.bucket = 0; this.pumpIdx = Math.max(0, i);
      const p = s.damagePoints.pumps[this.pumpIdx];
      if (p) this.faceLocal(s, f, p.pivot[0], p.pivot[2]);
      f.work = 'work';
      f.toolHeld = false;
      this.dropTools();
    } else {
      this.task = 'scoop'; this.bucket = 1;
      // zur nächsten Bordwand drehen: dort läuft die Lenzrinne
      const lp = this.toLocal(s, f.x, f.y, f.z);
      this.faceLocal(s, f, lp.x + Math.sign(lp.x || 1) * 2, lp.z);
      f.work = 'pickup';
      this.playAt('ship.bucket', f.x, f.y + 0.2, f.z, 0.55, 0.9, true);
    }
  }

  /** Fortschritt des Ausgießens im Eimer-Zyklus (0 … 1) */
  private pourT(): number { return clamp01((this.progress - BAIL_SCOOP) / (1 - BAIL_SCOOP)); }

  /** Zyklus beenden (losgelassen, Bilge leer, Deck verlassen) */
  private endCycle() {
    const f = this.host.foot();
    this.task = 'none'; this.progress = 0; this.taskT = 0; this.pumpFlow = 0; this.bucket = 0;
    if (f) f.work = null;
  }

  /** Eimer ausgießen (sichtbar): der Schwall läuft in die Lenzrinne an der Bordwand */
  private pourFx(_s: Ship, f: PlayerFoot) {
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    this.playAt('ship.bucket', f.x + fx * 0.7, f.y + 1.0, f.z + fz * 0.7, 0.85, 1.1, true);
  }

  /** Ende eines Zyklus: −`cycleL` Liter sind draußen – Platsch an der Bordwand bzw. am Speigatt, prozeduraler Platsch-Klang */
  private cycleSplash(s: Ship, f: PlayerFoot, pump: boolean, liters: number) {
    if (liters <= 0) return;
    const m = s.model.group.matrixWorld;
    const pp = pump ? (s.damagePoints.pumps[this.pumpIdx] ?? s.damagePoints.pump) : null;
    if (pp) _w.set(pp.scupper[0], pp.scupper[1], pp.scupper[2]).applyMatrix4(m);
    else {
      // Lenzrinne: außen an der Bordwand neben der Figur
      const lp = this.toLocal(s, f.x, f.y, f.z);
      _w.set(Math.sign(lp.x || 1) * (s.cls.W * 0.5 + 0.2), s.model.deckY - 0.4, lp.z).applyMatrix4(m);
    }
    const sea = this.host.heightAt(_w.x, _w.z);
    this.host.spray.emit(10, _w.x, sea + 0.1, _w.z, eo(1.6, 1.5, 0.7, SEA_FOAM, 0.55, 0.45));
    const cam = this.host.camera();
    crewSplash(0.42 / (1 + _w.distanceTo(cam) / 12), 0.9);
  }

  private playAt(id: string, x: number, y: number, z: number, vol: number, rate: number, inside: boolean) {
    const o: PlayOpts = { at: { x, y, z }, vol, rate, prio: 2, inside };
    bank.play(id, o);
  }

  // ---------- intern: Werkzeug in der Hand ----------

  private dropTools() {
    const ch = this.toolOwner;
    if (this.hammer) { this.hammer.removeFromParent(); }
    if (this.bucketObj) { this.bucketObj.removeFromParent(); }
    if (ch && (this.hammer?.userData.held || this.bucketObj?.userData.held)) ch.rigX?.setHand('r', 'offen');
    if (this.hammer) this.hammer.userData.held = false;
    if (this.bucketObj) this.bucketObj.userData.held = false;
    const f = this.host.foot();
    if (f) f.toolHeld = false;
  }

  /** Werkzeug-Vorlagen des Gold-Masters klonen (geteilte Geometrie und Materialien); ohne Gold-Master kein Werkzeug */
  private ensureTools(s: Ship): boolean {
    if (this.toolShip === s && (this.hammer || this.bucketObj)) return true;
    const gm = s.model.gm;
    if (!gm) return false;
    this.disposeTools();
    const mk = (id: string) => {
      const parts = gm.tools.get(id);
      if (!parts || !parts.length) return null;
      const g = new Group();
      g.name = `werkzeug_${id}`;
      for (const m of parts) { const c = new Mesh(m.geometry, m.material); c.position.copy(m.position); c.quaternion.copy(m.quaternion); c.scale.copy(m.scale); c.castShadow = true; c.userData.noOutline = true; g.add(c); }
      g.userData.held = false;
      return g;
    };
    this.hammer = mk('hammer');
    this.bucketObj = mk('eimer');
    if (this.bucketObj) {
      // Wasserspiegel im Eimer (Bilge-Material: gleiches Programm wie die Bilge im Unterdeck)
      const w = new Mesh(new CircleGeometry(0.136, 20).rotateX(-Math.PI / 2), bilgeMaterial());
      w.position.set(0, -0.53 + 0.255, 0);
      w.userData.noOutline = true;
      w.castShadow = false;
      w.renderOrder = 5;
      this.water = w;
      this.bucketObj.add(w);
    }
    this.toolShip = s;
    return !!(this.hammer || this.bucketObj);
  }

  private disposeTools() {
    this.dropTools();
    // geteilte Geometrie und Materialien der Vorlagen bleiben; nur Gruppe und Wasserscheibe gehören uns
    if (this.water) { this.water.removeFromParent(); this.water.geometry.dispose(); (this.water.material as { dispose(): void }).dispose(); this.water = null; }
    this.hammer = null; this.bucketObj = null; this.toolShip = null;
  }

  private renderTools(frameDt: number) {
    const f = this.host.foot(), ch = this.host.player(), s = this.host.ship();
    const want = this.task === 'repair' ? 'hammer' : this.bucket ? 'eimer' : '';
    if (!f || !ch || !want || !this.host.onOwnDeck()) { if (this.hammer?.userData.held || this.bucketObj?.userData.held) this.dropTools(); return; }
    if (!this.ensureTools(s)) return;
    if (this.bucket && this.task === 'none') {
      // leerer Eimer: nach einer Weile weggestellt; voller bleibt in der Hand (Gehen erlaubt, Kampf ruht)
      this.bucketT += frameDt;
      if (this.bucket === 1 && this.bucketT > BUCKET_KEEP) { this.bucket = 0; this.dropTools(); return; }
    }
    f.toolHeld = !!this.bucket && this.task !== 'repair';
    const slot = ch.sockets.node('mainHand');
    if (!slot) return;
    const tool = want === 'hammer' ? this.hammer : this.bucketObj;
    const other = want === 'hammer' ? this.bucketObj : this.hammer;
    if (other?.userData.held) { other.removeFromParent(); other.userData.held = false; }
    if (!tool) return;
    if (!tool.userData.held) {
      // erst, wenn die Waffen weggesteckt sind (die Hand ist frei)
      for (let i = 0; i < slot.children.length; i++) if (slot.children[i] !== tool && slot.children[i].visible) return;
      slot.add(tool);
      tool.userData.held = true;
      ch.rigX?.setHand('r', 'griff');
      this.toolOwner = ch;
    }
    slot.updateWorldMatrix(true, false);
    slot.matrixWorld.decompose(_p, _q, _s);
    const sc = _s.x || 1;
    _qInv.copy(_q).invert();
    if (tool === this.bucketObj) {
      // Der Eimer hängt senkrecht am Bügel (gegen die Drehung der Hand), 9 cm neben dem Bein. Beim Ausgießen kippt er um seine Mitte
      // nach vorn (Öffnung voraus, der Boden schwenkt nie in den Körper) und rückt dabei 25 cm vor und 18 cm hoch.
      const k = this.task === 'dump' ? Math.sin(clamp01(this.pourT() * 1.25) * Math.PI * 0.5) : 0;
      const tip = this.task === 'dump' ? k * 1.75 : this.task === 'scoop' ? 0.55 * Math.sin(clamp01(this.progress / BAIL_SCOOP) * Math.PI) : 0;
      const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
      _q2.setFromAxisAngle(_axisY, f.yaw).multiply(_qTip.setFromAxisAngle(_axisX, tip));
      _t.set(0, BUCKET_MID, 0).applyQuaternion(_q2);
      _w.set(-fz * 0.09 + fx * 0.25 * k, BUCKET_MID + 0.18 * k, fx * 0.09 + fz * 0.25 * k).sub(_t);
      tool.quaternion.copy(_qInv).multiply(_q2);
      tool.position.copy(_w).applyQuaternion(_qInv).multiplyScalar(1 / sc);
      if (this.water) this.water.visible = this.bucket === 2 && (this.task !== 'dump' || this.pourT() < 0.45);
    } else {
      // Hammer: Stiel entlang +Y wie eine Klinge, Ursprung im Griff
      tool.position.set(0, 0, 0);
      tool.quaternion.identity();
    }
    tool.scale.setScalar(1 / sc);
  }

  // ---------- intern: Strahlen und Pumpe ----------

  private renderJets(s: Ship, frameDt: number) {
    const J = this.jets;
    if (J.mesh.parent !== s.model.group) s.model.group.add(J.mesh);
    J.begin();
    const d = s.hullDamage;
    const lay = s.model.gm ? goldMasterLayout(s.cls) : null;
    const cam = this.host.camera();
    const near = !!lay && Math.hypot(cam.x - s.x, cam.z - s.z) < 70 && s.sinking < 3;
    if (near && d.openCount() > 0) {
      const t = performance.now() / 1000;
      const view = s.model.testHull ?? null;
      const fury = this.host.fury();
      breachesBySeverity(d, s.damageSockets, _order);
      this.emitT += frameDt;
      const emit = this.emitT > 0.06;
      if (emit) this.emitT = 0;
      const m = s.model.group.matrixWorld;
      for (const i of _order) {
        const lv = d.levels[i];
        const k = s.damageSockets[i];
        const dip = s.dipOf(i);
        const str = (0.78 + 0.5 * dip) * (0.92 + 0.22 * fury) * (1 + 0.1 * Math.sin(t * 2.3 + i * 1.7));
        const nx = k.in[0], nz = k.in[2], l = Math.hypot(nx, nz) || 1;
        const px = k.inner[0] + (nx / l) * 0.015, py = k.inner[1], pz = k.inner[2] + (nz / l) * 0.015;
        let floor = lay!.lower.floorY + 0.03;
        if (view) { const by = bilgeSurfaceAt(view, px, pz); if (by !== null) floor = Math.max(floor, s.model.deckY + by); }
        if (py <= floor + 0.03) {
          // Leck unter dem Wasserspiegel der Bilge: es sprudelt nur
          if (emit) { _w.set(px + (nx / l) * 0.3, floor + 0.02, pz + (nz / l) * 0.3).applyMatrix4(m); this.host.dust.emit(lv > 1 ? 2 : 1, _w.x, _w.y, _w.z, eo(0.5, 0.9, 0.5, FOAM, 0.15 + 0.1 * lv, 0.16 + 0.05 * lv)); }
          continue;
        }
        let endX = 0, endY = 0, endZ = 0;
        for (const sh of JET_SHAPE[lv]) {
          const ca = Math.cos(sh.a), sa = Math.sin(sh.a);
          const dx = (nx / l) * ca - (nz / l) * sa, dz = (nx / l) * sa + (nz / l) * ca;
          parabola(px, py, pz, dx, dz, JET_V[lv] * sh.v * str, JET_UP[lv] * str, floor);
          if (!J.tube(sh.r * (0.9 + 0.2 * str), JET_SPREAD[lv], i * 0.37 + sh.a)) break;
          if (sh.a === 0) { endX = _pts[SEG].x; endY = _pts[SEG].y; endZ = _pts[SEG].z; }
        }
        if (emit) {
          // Sprühnebel am Leck, Schaum, wo der Strahl aufschlägt
          _w.set(px, py, pz).applyMatrix4(m);
          _n.set(nx / l, 0, nz / l).transformDirection(m);
          const push = 1.1 + 0.45 * lv;
          // Tröpfchen direkt vor der Linse wirken als weiße Kugeln: unter 2 m zur Kamera kein Sprühnebel (der Strahl selbst bleibt)
          const cam = this.host.camera();
          if (cam.distanceToSquared(_w) > 4) this.host.dust.emit(lv === 3 ? 2 : 1, _w.x, _w.y, _w.z, eo(0.45 + 0.3 * lv, 0.25, 0.42, MIST, 0.08 + 0.07 * lv, 0.07 + 0.04 * lv, _n.x * push, _n.z * push));
          if (endY) { _w.set(endX, endY, endZ).applyMatrix4(m); if (cam.distanceToSquared(_w) > 1.96) this.host.dust.emit(lv, _w.x, _w.y + 0.02, _w.z, eo(0.7, 0.45, 0.38, FOAM, 0.12 + 0.14 * lv, 0.12 + 0.06 * lv)); }
          // außen: die Welle schlägt ins Loch
          if (dip > 0.25 && lv >= 2 && Math.random() < 0.4) { _w.set(k.x, k.y, k.z).applyMatrix4(m); this.host.spray.emit(1, _w.x, _w.y, _w.z, eo(1.2, 1, 0.6, SEA_FOAM, 0.4)); }
        }
      }
    }
    // Eimer ausgießen: ein kurzer Wasserbogen aus der Eimeröffnung (Strahl-Netz der Lecks: kein neues Programm), Schaum nur am Aufschlag
    const pail = this.bucketObj;
    const pt = this.pourT();
    if (this.task === 'dump' && pt > 0.4 && pt < 0.96 && lay && pail?.userData.held) {
      const f = this.host.foot();
      if (f) {
        const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
        let endY = lay.lower.floorY + 0.03;
        if (this.pourRail) endY = this.toLocal(s, f.x + fx * 1.8, this.host.heightAt(f.x + fx * 1.8, f.z + fz * 1.8), f.z + fz * 1.8).y;
        // vordere Lippe der Eimeröffnung (Rand 22 cm unter dem Bügel, Radius 16 cm; beim Kippen zeigt +Z nach unten)
        pail.updateWorldMatrix(true, false);
        _w2.set(0, BUCKET_RIM, BUCKET_LIP).applyMatrix4(pail.matrixWorld);
        const lp = this.toLocal(s, _w2.x, _w2.y, _w2.z);
        const px = lp.x, py = lp.y, pz = lp.z;
        _n.set(fx, 0, fz).transformDirection(_inv);
        const hl = Math.hypot(_n.x, _n.z) || 1;
        const swell = clamp01(1 - Math.abs(pt - 0.64) / 0.32);
        parabola(px, py, pz, _n.x / hl, _n.z / hl, 0.9 + 0.6 * swell, 0.15, endY);
        if (J.tube(0.03 + 0.035 * swell, 0.7, 9.1) && Math.random() < frameDt * 12) {
          const m = s.model.group.matrixWorld;
          _w.set(_pts[SEG].x, _pts[SEG].y, _pts[SEG].z).applyMatrix4(m);
          if (this.pourRail) this.host.spray.emit(1, _w.x, _w.y + 0.05, _w.z, eo(0.9, 0.8, 0.5, SEA_FOAM, 0.35, 0.45));
          else this.host.dust.emit(1, _w.x, _w.y + 0.02, _w.z, eo(0.6, 0.35, 0.35, FOAM, 0.2, 0.14));
        }
      }
    }
    J.end();
    this.stats.jets = J.n;
  }

  private renderPump(s: Ship, frameDt: number) {
    const gm = s.model.gm;
    const pumping = this.task === 'pump';
    const lever = gm?.pumpLevers[this.pumpIdx] ?? gm?.pumpLever ?? null;
    // 5.0a-2: ein Schwengel-Hub je Zyklus (1,5 s)
    if (pumping) this.pumpPhase += (frameDt * Math.PI * 2) / H.pumpCycleS;
    const want = pumping ? 0.36 * Math.sin(this.pumpPhase) : 0;
    const before = this.pumpAngle;
    this.pumpAngle += (want - this.pumpAngle) * Math.min(1, frameDt * (pumping ? 20 : 4));
    if (lever) {
      let base = this.leverBase.get(lever);
      if (!base) { base = lever.quaternion.clone(); this.leverBase.set(lever, base); }
      lever.quaternion.copy(base).multiply(_qTip.setFromAxisAngle(_axisX, this.pumpAngle));
    }
    const pp = s.damagePoints.pumps[this.pumpIdx] ?? s.damagePoints.pump;
    if (!pp) return;
    const m = s.model.group.matrixWorld;
    // Schwengel-Schlag: Knarren und Kolben bei jedem Umkehrpunkt oben
    if (pumping && before < 0.3 && this.pumpAngle >= 0.3) {
      _w.set(pp.pivot[0], pp.pivot[1], pp.pivot[2]).applyMatrix4(m);
      bank.play('z.creak', { at: _w, vol: 0.5, rate: 1.25 + Math.random() * 0.1, prio: 1, cooldownMs: 300 });
    }
    // Speigatt-Strahl ins Meer, solange Wasser kommt
    const J = this.scupper;
    if (J.mesh.parent !== s.model.group) s.model.group.add(J.mesh);
    J.begin();
    const flow = pumping && this.pumpFlow > 0 && s.hullDamage.bilge > 0 ? 0.65 + 0.35 * Math.max(0, Math.sin(this.pumpPhase)) : 0;
    if (flow > 0) {
      const sc = pp.scupper;
      _w.set(sc[0], sc[1], sc[2]).applyMatrix4(m);
      const water = this.host.heightAt(_w.x, _w.z);
      const endY = sc[1] - Math.max(0.3, _w.y - water);
      const side = Math.sign(sc[0]) || 1;
      parabola(sc[0], sc[1], sc[2], side, 0, 2.3 * flow, 0.45 * flow, endY);
      J.tube(0.05, 0.9, 3.7);
      if (Math.random() < frameDt * 14) {
        _w2.set(_pts[SEG].x, _pts[SEG].y, _pts[SEG].z).applyMatrix4(m);
        this.host.spray.emit(3, _w2.x, water + 0.1, _w2.z, eo(1.4, 1.2, 0.6, SEA_FOAM, 0.55, 0.45));
      }
    }
    J.end();
    // Wasser rauscht aus dem Speigatt
    if (flow > 0) {
      _w.set(pp.scupper[0], pp.scupper[1], pp.scupper[2]).applyMatrix4(m);
      if (!this.pumpVoice) this.pumpVoice = startLoaded('z.fountain', { vol: 0, organic: false, pos: { x: _w.x, y: _w.y, z: _w.z }, prio: 2, filter: true });
      if (this.pumpVoice) { this.pumpVoice.setPos(_w.x, _w.y, _w.z); this.pumpVoice.setGain(0.55 * flow, 0.08); this.pumpVoice.setCutoff(6000); }
    } else if (this.pumpVoice) { this.pumpVoice.fadeStop(0.35); this.pumpVoice = null; }
  }

  /** Wasserrauschen je Leck (die vier nächsten zur Kamera), Pegel nach Stufe, Eintauchen und Entfernung, gedämpft außerhalb des Rumpfs */
  private renderLeakAudio(s: Ship, frameDt: number) {
    const d = s.hullDamage, cam = this.host.camera();
    const m = s.model.group.matrixWorld;
    const inside = this.host.onOwnDeck();
    // Kandidaten nach Abstand (kleine feste Liste, ohne Sortier-Speicher)
    const lv = this.leakVoices;
    for (const v of lv) v.sock = -1;
    if (d.openCount() > 0 && s.sinking <= 0 && !s.damageEnv.frozen && Math.hypot(cam.x - s.x, cam.z - s.z) < 60) {
      for (let slot = 0; slot < lv.length; slot++) {
        let best = -1, bd = 1e9;
        for (let i = 0; i < d.n; i++) {
          if (!d.levels[i]) continue;
          let used = false;
          for (let j = 0; j < slot; j++) if (lv[j].sock === i) used = true;
          if (used) continue;
          const k = s.damageSockets[i];
          _w.set(k.inner[0], k.inner[1], k.inner[2]).applyMatrix4(m);
          const dd = _w.distanceToSquared(cam);
          if (dd < bd) { bd = dd; best = i; }
        }
        lv[slot].sock = best;
      }
    }
    for (const v of lv) {
      if (v.sock < 0) {
        if (v.v) { v.v.setGain(0, 0.2); v.idle += frameDt; if (v.idle > 2) { v.v.fadeStop(0.3); v.v = null; } }
        continue;
      }
      v.idle = 0;
      const k = s.damageSockets[v.sock];
      _w.set(k.inner[0], k.inner[1], k.inner[2]).applyMatrix4(m);
      if (!v.v) v.v = startLoaded('z.fountain', { vol: 0, organic: false, pos: { x: _w.x, y: _w.y, z: _w.z }, prio: 2, filter: true });
      if (!v.v) continue;
      const level = d.levels[v.sock];
      const dist = _w.distanceTo(cam);
      const g = (0.3 + 0.22 * level) * (0.75 + 0.45 * s.dipOf(v.sock)) / (1 + (dist / 7) * (dist / 7));
      v.v.setPos(_w.x, _w.y, _w.z);
      v.v.setGain(g, 0.12);
      v.v.setCutoff(inside ? 7000 : 700, 0.2);
    }
  }

  /** Alles abbauen (Welt wird verworfen) */
  dispose() {
    this.cancel();
    this.disposeTools();
    for (const v of this.leakVoices) { v.v?.fadeStop(0.1); v.v = null; }
    this.pumpVoice?.fadeStop(0.1); this.pumpVoice = null;
    this.jets.dispose();
    this.scupper.dispose();
    if (this.wiredShip?.onBreach === this.onBreachFn) this.wiredShip.onBreach = null;
  }
}

const _qTip = new Quaternion();
const _qInv = new Quaternion();

function startLoaded(id: string, o: PlayOpts): BankVoice | null {
  if (!bank.ready(id)) { void bank.load(id); return null; }
  return bank.start(id, o);
}
