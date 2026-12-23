import { BOSS_PRESENCE, BOSS_PRESENCE_DEFAULT, NPC_LIFE, type ExpressionId } from '../data/characterRig';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Line,
  LineBasicMaterial,
  MathUtils,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { KNOCKBACK, bounceVelocity, inWater, knockOutcome, overboardLaunch } from '../combat/knockback';
import { DANGER_POISE, RAID_BOSS_HIT_CAP, dangerOfLevel, enemyArmorRating, mitigation } from '../data/balanceConfig';
import { BOSS, ENEMIES, enemyScale, type EnemyAttack, type EnemyDef, type EnemyKind } from '../data/combat';
import { randomLook, type NpcRole } from '../data/characterParts';
import { gearForNpc, gearFromSet } from '../data/gear';
import type { FactionId } from '../data/factions';
import { applyFactionUniform } from '../data/factionLook';
import type { Faction } from '../core/save/types';
import type { CharacterAssets } from './character/assets';
import { Character } from './character/character';
import { enemyWeapons } from './character/weapons';
import { markShared } from '../render/dispose';
import { asFlat } from '../render/shaderPool';
import { NavAgent, unstick, type NavGrid } from '../ai/navGrid';
import { fairWindup } from '../ai/landRoles';
import { ENEMY_TREE, perceive, type BrainCtx } from '../ai/enemyBrain';
import { Hurtbox } from '../combat/hitbox';
import { sweepMove, type SweepGround } from '../combat/sweep';
import { mintEntityId, type EntityId } from '../sim/entityId';
import { ThreatTable } from '../combat/threat';
import { clamp01 } from '../core/mathUtil';
import { hasPostureBar } from '../combat/actionCombatEngine';
import { POSTURE } from '../data/actionStyles';

export type EnemyState = 'idle' | 'patrol' | 'suspicious' | 'chase' | 'strafe' | 'flank' | 'retreat' | 'windup' | 'attack' | 'recover' | 'hit' | 'stagger' | 'air' | 'down' | 'dead' | 'transition';

const _free = { x: 0, z: 0 };
/** Zustände, in denen der Verhaltensbaum entscheidet (alle anderen gehören zu Angriffen und Treffer-Reaktionen) */
const FREE: ReadonlySet<EnemyState> = new Set(['idle', 'patrol', 'suspicious', 'chase', 'strafe', 'flank', 'retreat']);
/** Zustände ohne Kampf (zählen nicht als „im Gefecht“ für den Lager-Alarm) */
const CALM: ReadonlySet<EnemyState> = new Set(['idle', 'patrol', 'suspicious']);

/** Was das Kampfsystem einem Gegner zur Verfügung stellt */
export interface EnemyWorld {
  /** Waffenstufe der Spielfigur (data/items.ts WEAPONS[…].tier): so gut durchschlägt sie die Rüstung der Gegner */
  attackTier?: number;
  playerPos: Vector3 | null;
  playerActive: boolean;
  /** Darf dieser Gegner jetzt angreifen? (höchstens zwei gleichzeitig) */
  requestToken(e: Enemy): boolean;
  releaseToken(e: Enemy): void;
  enemyStrike(e: Enemy, atk: EnemyAttack): void;
  enemyTelegraph(e: Enemy, atk: EnemyAttack): void;
  ground(x: number, z: number, y?: number): number;
  constrain(x: number, z: number, r: number, self?: Enemy): { x: number; z: number };
  /** Begehbarkeits-Netz der Insel (null an Deck: dort ist alles frei) */
  readonly nav: NavGrid | null;
  /** Blickrichtung des aktuellen Ziels (NaN, wenn unbekannt) */
  readonly targetYaw: number;
  /** Wie viele andere Gegner greifen das Ziel von e gerade an? */
  attackersNear(e: Enemy): number;
  /** Alle Gegner im Kampf (6.0: Schildträger decken Schützen und Heiler; fehlt = jeder für sich) */
  readonly enemies?: readonly Enemy[];
  /** Boss beginnt Phase 2 oder 3 (Brüllen, Schockring, Banner) */
  bossPhase(e: Enemy, phase: number): void;
  /** Haltebalken des Bosses leer: „Break“ */
  bossBreak(e: Enemy): void;
  /**
   * Rückstoß-Physik (4.6C, alle optional): Bremsspur beim Schlittern, Aufprall an Wand oder Reling (Tempo, Wand-Normale),
   * über Bord gegangen (fliegt über Reling/Stegrand/Klippe), ins Meer gefallen (`ko` = dadurch besiegt)
   */
  skid?(e: Enemy, speed: number): void;
  wallSlam?(e: Enemy, speed: number, nx: number, nz: number): void;
  overboard?(e: Enemy): void;
  splashdown?(e: Enemy, ko: boolean): void;
}

/** Rückstoß-Physik (4.6C): Zahlen und Regel in combat/knockback.ts */
export { KNOCKBACK } from '../combat/knockback';

export interface HitInfo {
  dmg: number;
  poise: number;
  knock: number;
  launch?: number;
  /** Action-Kampf (4.6A): Ziel in der Luft halten (Steigtempo), Blockhaltung/Deckung knacken, vor die Figur ziehen (Greifwurf), Haltungsbruch-Finisher */
  juggle?: number;
  breakGuard?: boolean;
  pullX?: number;
  pullZ?: number;
  finisher?: boolean;
  /** Ultimate: bricht die Haltung sofort (Elite, Kommandanten, Endbosse) */
  breakNow?: boolean;
  dirX: number;
  dirZ: number;
  heavy: boolean;
  /** Urheber des Treffers (Spielfigur, Offizier, Trupp): speist die Bedrohungstabelle der Hauptmänner und Bosse */
  src?: EntityId;
  /** Fernkampf (Geschosse, Fähigkeiten): braucht 130 % Bedrohung, um das Ziel eines Bosses abzulösen */
  ranged?: boolean;
  /** Waffenstufe des Angreifers (1 … 5) für die Rüstungskurve; fehlt sie, gilt `EnemyWorld.attackTier` */
  tier?: number;
}

const EXCL_TEX = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  // geschmiedete Form statt Schriftzeichen: Klinge und Raute, in dunklem Rand
  g.beginPath();
  for (const q of [[32, 5, 38.5, 13, 34.2, 41, 29.8, 41, 25.5, 13], [32, 45, 37.5, 51.5, 32, 58, 26.5, 51.5]]) { g.moveTo(q[0], q[1]); for (let i = 2; i < q.length; i += 2) g.lineTo(q[i], q[i + 1]); g.closePath(); }
  g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = '#1b1410'; g.stroke();
  g.fillStyle = '#ffffff'; g.fill();
  return markShared(new CanvasTexture(c));
})();
/** Fragezeichen über dem Kopf: Gegner hat etwas bemerkt, sucht aber noch */
const QUEST_TEX = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.font = "700 52px Georgia, 'Times New Roman', serif";
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 8;
  g.strokeStyle = '#1b1410';
  g.strokeText('?', 32, 34);
  g.fillStyle = '#ffffff';
  g.fillText('?', 32, 34);
  return markShared(new CanvasTexture(c));
})();
const BRAIN: BrainCtx = { w: null as unknown as EnemyWorld, nav: null, dt: 0, tx: 0, tz: 0, tYaw: NaN, dist: 0, toT: 0, los: false };
const STEER = { x: 0, z: 0 };
/** Teiltreffer eines Angriffs innerhalb dieser Zeit (s) sind EIN Schlag auf den Schild */
const BLOCK_BEAT = 0.35;

/** Wartezeit (s) einer Boss-Fähigkeit zwischen zwei Einsätzen, falls die Daten keine nennen */
const MECH_CD: Record<string, number> = { summon: 26, guard: 20, counter: 15, blink: 7, lunge: 4, signal: 8 };

/** Rückstoß-Physik: wiederverwendete Ergebnisse (keine Speicheranforderung je Bild) */
const _bounce = { vx: 0, vz: 0 };
const _launch = { vx: 0, vy: 0, vz: 0 };

/**
 * 4.91: geteilter Landgegner (`world/sharedEntities.ts`). Beim Besitzer läuft die KI wie immer (`owner`), sein Ziel kann ein Mitspieler sein
 * (`peer` samt Ort: Ziel der Aggro-Tabelle im Shard). Bei allen anderen ist er eine Kopie ohne KI: Lage, Bewegung, Leben, Haltung und Phase
 * kommen aus dem Schnappschuss, Treffer gehen als Rohwerte über `hit` an den Shard (der Besitzer rechnet Rüstung, Haltung und Tod).
 */
export interface FoeLink {
  id: string; key: string; owner: boolean; dead: boolean;
  hit: ((h: HitInfo) => void) | null;
  peer: string; px: number; py: number; pz: number;
  /** wer zuletzt traf ('' = die eigene Figur): bestimmt, wer die Beute würfelt */
  lastBy: string;
}

export class Enemy {
  readonly char: Character;
  /** 4.91: Anschluss an die geteilte Welt (null = nur in dieser Welt) und fester Schlüssel des Aufstellens ('' = keiner) */
  shared: FoeLink | null = null;
  netKey = '';
  /** 4.91 Besitzer: Ziel ist ein Mitspieler (Aggro-Tabelle im Shard) – dann jagt und trifft der Gegner dessen Figur, sonst die eigene */
  private readonly peerV = new Vector3();
  private targetPos(w: EnemyWorld): Vector3 | null {
    const L = this.shared;
    return L && L.owner && L.peer ? this.peerV.set(L.px, L.py, L.pz) : w.playerPos;
  }
  /** 4.91 Kopie: Bewegung (0 steht … 7 Phasenwechsel), Angriffs-Clip und gezeigte Boss-Phase aus dem Schnappschuss */
  mirrorAn = 0;
  mirrorClip = '';
  private mirrorShown = -1;
  private mirrorClipShown = '';
  readonly def: EnemyDef;
  /** Bedrohungstabelle (Hauptmänner und Endbosse): wer zuletzt wie viel Schaden gemacht hat, bestimmt das Ziel; null bei normalen Gegnern */
  readonly threat: ThreatTable | null;
  /** Ziel der Fähigkeiten dieses Gegners: Kennung aus der Bedrohungstabelle (Spielfigur, Offizier, Trupp oder später ein Mitspieler) */
  /** Boss: Lebensanteile, bei denen die nächste Phase beginnt (für Marken in der Boss-Leiste) */
  /** Tempo-Stufe eines Bosses: mit `rage` (Raid-Endbosse) bleibt die dritte Phase so schnell und so klar angekündigt wie die zweite */
  get tempo(): number { return this.def.rage ? Math.min(2, this.phase) : this.phase; }
  get phaseMarks(): number[] {
    const pa = this.def.phaseAt ?? BOSS.phaseAt;
    return (this.def.phases ?? 3) >= 3 ? [pa[0], pa[1]] : [pa[0]];
  }
  targetEntityId: EntityId | null = null;
  /** Aura-Faktoren durch Hauptmänner in der Nähe (1 = keine): Schaden, erlittener Schaden, Tempo; Heilung je Sekunde (Anteil) */
  auraDmg = 1;
  auraTaken = 1;
  auraSpeed = 1;
  auraRegen = 0;
  /** Frontale Deckung (Eisenstein): Treffer aus diesem Bogen vor dem Gegner prallen ab, solange `guardT` läuft */
  guardT = 0;
  guardArc = 0;
  /** Konterhaltung (De Valois): der nächste Treffer löst einen Gegenschlag auf den Angreifer aus */
  counterT = 0;
  counterDmg = 1.5;
  counterRadius = 3;
  riposteReq: { x: number; z: number; dmg: number; r: number } | null = null;
  /** Landepunkt des Schattensprungs (Kurogane), gesetzt beim Ausholen */
  blinkTo: { x: number; z: number } | null = null;
  /** Wann welche Fähigkeit wieder bereit ist (Spielzeit des Gegners) */
  private readonly atkCd = new Map<EnemyAttack, number>();
  private clock = 0;
  /** Angriffswert mit Aura */
  get strength() { return this.dmg * this.auraDmg; }
  x: number;
  z: number;
  y = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  /** 4.6H: Sperrfeuer eines Offiziers hält Hochgeschleuderte länger in der Luft (Restzeit, s): so lange fallen sie langsamer */
  airHoldT = 0;
  hp: number;
  maxHp: number;
  poise: number;
  dmg: number;
  state: EnemyState = 'idle';
  /** fliegt frei über eine Kante (4.6C): ohne Begrenzung, bis er landet oder ins Meer fällt */
  overboard = false;
  private skidT = 0;
  hasToken = false;
  /** Zuletzt getroffen (für Lebensbalken) */
  lastHit = -99;
  /** Sichtprüfung des Lebensbalkens (Kampfsystem): nächste Prüfung und letztes Ergebnis */
  barAt = -1;
  barOk = true;
  /** Letzter Abwehr-Ruck hinter dem Schild (s) */
  private blockedAt = -99;
  timer = 0;
  private atk: EnemyAttack | null = null;
  private struck = false;
  private flash = 0;
  private marker: Sprite;
  private aim: Line | null = null;
  private strafeDir = Math.random() < 0.5 ? -1 : 1;
  /** Boss-Phase 1 … 3 (nach Lebensanteil) */
  phase = 1;
  /** Break: Restzeit, in der der Boss (bzw. das Elite-Ziel mit Haltungsleiste) taumelt und mehr Schaden nimmt */
  brokenT = 0;
  /**
   * Haltungsleiste (4.6A): Elite-Truppen, Hauptmänner/Insel-Kommandanten, Königs- und Kaiser-Endbosse. `poise` ist ihr Füllstand; bricht sie,
   * taumeln sie (`brokenT`) und sind offen für den Haltungsbruch-Finisher. Normale Gegner behalten ihr kurzes Taumeln ohne Leiste.
   */
  readonly hasPosture: boolean;
  /** Nummer des laufenden Angriffs: Warnflächen verfallen, wenn er abgebrochen wird */
  atkSeq = 0;
  /** Sekunden seit dem letzten Treffer (Aufladen des Haltebalkens) */
  private sinceHit = 99;
  /** Zuletzt gewählter Angriff (der Boss wiederholt sich nicht) */
  private lastAtk: EnemyAttack | null = null;
  /** Zugehörigkeit zu einem Weltereignis (Invasion, Elite) – null = normaler Gegner */
  tag: string | null = null;
  // ---------- Verhaltensbaum (Tafel) ----------
  /** Hat das Ziel erkannt und kämpft */
  aggro = false;
  /** Verdacht 0 … 1 (bei 1: Alarm) */
  suspicion = 0;
  /** Letzte bekannte Position des Ziels und Zeit ohne Sicht */
  lkX = 0;
  lkZ = 0;
  unseenT = 0;
  /** Lagerplatz (Patrouille kreist darum) */
  homeX: number;
  homeZ: number;
  patrolWait = Math.random() * 2;
  /** Zielpunkt für Patrouille, Flanke und Rückzug */
  readonly spot = { x: 0, z: 0 };
  /** Seite beim Flankieren (−1 links, 1 rechts) */
  flankSide = Math.random() < 0.5 ? -1 : 1;
  /** Schützling eines Schildträgers und Zeit bis zur nächsten Wahl (s) */
  ward: Enemy | null = null;
  wardT = 0;
  /** Rückzug ab diesem Lebensanteil (Legenden nie, Elite später), einmal je Kampf */
  readonly retreatAt: number;
  retreatT = 0;
  retreatDone = false;
  /** Zuletzt ausgeführtes Blatt des Baums (Anzeige und Tests) */
  btLeaf = '';
  private markerT = 0;
  private lookT = 0;
  private lookYaw = 0;
  readonly agent = new NavAgent();
  /** Trefferzonen (Kopf, Rumpf, Beine), je Logikschritt höchstens einmal aus den Knochen berechnet */
  readonly hurt = new Hurtbox();
  // Bewegungsabsicht des aktuellen Schritts
  private goal = false;
  private gx = 0;
  private gz = 0;
  private gSpeed = 0;
  private gStop = 0.2;
  private faceTarget = false;
  private faceYaw = 0;
  private strafeK = 0;

  /** Kennung dieses Gegners (gleiche Pipeline wie jede andere Kämpfer-Entität) */
  readonly entityId: EntityId = mintEntityId('enemy');
  private sweepG: SweepGround | null = null;
  private sweepW: EnemyWorld | null = null;
  /** Boden für die gesweepte Bewegung: Höhe und Hindernisse der Welt, mit Abstand zu anderen Kämpfern */
  private sweepGround(w: EnemyWorld): SweepGround {
    if (!this.sweepG || this.sweepW !== w) {
      this.sweepW = w;
      this.sweepG = { height: (x, z) => w.ground(x, z, this.y), constrain: (x, z, r) => w.constrain(x, z, r ?? this.radius, this) };
    }
    return this.sweepG;
  }

  constructor(assets: CharacterAssets, readonly kind: EnemyKind, readonly level: number, faction: Faction, x: number, z: number, outline: boolean, readonly name?: string, readonly power?: FactionId, opts: { def?: EnemyDef } = {}) {
    // Haltung wächst mit der Gefahrenstufe (Bosse und Raid-Gegner haben eigene, schon hohe Werte)
    const baseDef = opts.def ?? ENEMIES[kind];
    const pf = baseDef.boss || baseDef.raid ? 1 : DANGER_POISE[dangerOfLevel(level)];
    this.def = pf === 1 ? baseDef : { ...baseDef, poise: Math.round(baseDef.poise * pf) };
    this.threat = this.def.raid ? new ThreatTable() : null;
    this.hasPosture = hasPostureBar(this.def);
    const sc = enemyScale(level);
    this.maxHp = this.hp = Math.round(this.def.hp * sc.hp);
    this.dmg = this.def.dmg * sc.dmg;
    this.poise = this.def.poise;
    this.x = x;
    this.z = z;
    this.homeX = this.spot.x = x;
    this.homeZ = this.spot.z = z;
    this.retreatAt = this.def.boss || this.def.raid ? 0 : this.def.elite ? 0.15 : kind === 'schlaeger' ? 0.12 : 0.25;
    const role: NpcRole = faction === 'marine' ? (this.def.elite ? 'offizier' : 'marine') : this.def.role === 'offizier' ? 'pirat' : this.def.role;
    const look = randomLook(Math.random, role);
    if (kind === 'schlaeger') { look.body = 'kraeftig'; look.gloves = true; }
    if (this.def.elite) { look.coat = 'kapitaen'; look.coatColor = faction === 'marine' ? '#14284A' : '#4A1418'; }
    // Ausrüstung nach Stufe: Eliten und Bosse tragen ganze Sets, einfache Gegner gelegentlich einzelne Teile
    // Besetzte Inseln und Festungen: Soldaten tragen die Uniform ihrer Weltmacht (data/factionLook.ts), sonst gilt die Ausrüstung nach Stufe
    const rank = this.def.boss ? 'boss' : this.def.elite ? 'elite' : 'normal';
    if (power) applyFactionUniform(look, power, rank);
    else {
      const gear = gearForNpc(level, rank, faction === 'marine');
      if (gear.length) look.extra = gear;
    }
    // Raid-Boss: eigenes Beute-Set (Helm, Waffen, Rock aus Blender, public/models/bosses/) über der Uniform der Macht
    if (this.def.kit) look.extra = [...(look.extra ?? []), ...gearFromSet(this.def.kit, 'boss')];
    this.char = new Character(assets, look, outline);
    this.char.holder.scale.setScalar(this.def.scale);
    // 4.6F: Präsenz – Königs- und Kaiser-Endbosse mit Koloss-Statur, eigener Haltung und Ausdruck; übrige Gegner mit der Haltung ihrer Rolle
    if (this.def.raid === 'boss' || this.def.boss) {
      const pr = (this.def.kit && BOSS_PRESENCE[this.def.kit]) || BOSS_PRESENCE_DEFAULT;
      const kaiser = !!this.def.aura?.id?.startsWith('kaiser_');
      this.char.presence({ ...pr, build: kaiser ? 'koloss' : pr.build, stance: kaiser ? 'thron' : pr.stance });
      this.baseMood = pr.face;
    } else {
      const life = NPC_LIFE[this.def.role as NpcRole];
      if (life) this.char.presence({ stance: life.stance });
    }
    this.char.setGround(this.groundFn);
    const w = enemyWeapons(this.def.weapon);
    // Boss-Waffen sind Blender-Modelle am Beute-Set (Haupt- und Nebenhand): die Standardwaffe weicht ihnen (Character.hold nimmt das Set-Modell)
    if (this.def.kit && w.right) { w.right.userData.swordSkin = true; this.char.hold('r', w.right); this.char.hold('l', null); }
    else { this.char.hold('r', w.right); this.char.hold('l', w.left); }
    this.marker = new Sprite(new SpriteMaterial({ map: EXCL_TEX, color: new Color(1.7, 0.36, 0.16), depthTest: false, transparent: true, fog: false }));
    this.marker.scale.setScalar(0.7);
    this.marker.position.y = 2.4;
    this.marker.visible = false;
    this.char.holder.add(this.marker);
    this.yaw = Math.random() * Math.PI * 2;
    this.char.play('idle');
    // Treffer-Randlicht und Auflösen gleich beim Erscheinen vorbereiten (kein Ruckler beim ersten Treffer)
    this.char.enableFx();
    // Boss-Silhouette (4.4B): Raid-Bosse, Hauptmänner und Legenden tragen ein deutlich kräftigeres Kantenlicht
    const heroK = this.def.raid === 'boss' || this.def.boss ? 1.9 : this.def.raid === 'captain' || this.def.elite ? 1.45 : 1;
    if (heroK > 1) this.char.setHeroRim(heroK);
  }

  slowT = 0;
  fearT = 0;
  frozenT = 0;
  /** Sonnen-Faji: Rüstung und Heilung durchgebrannt (Restzeit) · Schwarzes Loch: Aura gebannt (Restzeit) */
  sunderT = 0;
  suppressT = 0;
  /** Sturmblick der Spielfigur: Ausholen leuchtet hell auf (setzt das Kampfsystem je Bild) */
  foresight = false;
  /** Dachschütze (Raid): steht fest in Höhe y auf einem Dach, bewegt sich nicht, fällt beim Tod zu Boden */
  perch: { y: number } | null = null;

  get alive() { return this.state !== 'dead'; }
  get engaged() { return this.alive && !CALM.has(this.state); }

  /** Schaden ohne Reaktion (Brand, Gift) */
  dot(dmg: number): 'hit' | 'kill' {
    if (!this.alive) return 'hit';
    // 4.91: Kopie – auch Brand und Gift gehen an den Shard (der Besitzer rechnet den Tod)
    if (this.shared && !this.shared.owner) {
      if (!this.shared.dead) { this.shared.hit?.({ dmg, poise: 0, knock: 0, dirX: 0, dirZ: 0, heavy: false }); this.hp = Math.max(1, this.hp - dmg); }
      return 'hit';
    }
    this.hp -= dmg;
    this.aggro = true;
    if (this.hp <= 0) { this.hp = 0; this.die({ dmg, poise: 0, knock: 0, dirX: 0, dirZ: 0, heavy: false }); return 'kill'; }
    return 'hit';
  }

  /** Betäuben bzw. einfrieren */
  stun(dur: number, freeze = false) {
    if (!this.alive || this.state === 'air' || this.state === 'transition') return;
    this.cancelAttack();
    if (this.hasToken) this.hasToken = false;
    this.state = 'stagger';
    this.timer = dur * (this.def.boss ? 0.5 : 1);
    if (freeze) { this.frozenT = this.timer; this.char.mixer.timeScale = 0; }
    else this.char.play('stun', { fade: 0.05, restart: true });
  }

  fear(dur: number) { if (this.alive && !this.def.boss && this.def.raid !== 'captain') { this.fearT = dur; this.cancelAttack(); this.toChase(); } }

  launch(v: number) {
    if (!this.alive || this.def.boss || this.def.poise >= 100) return;
    this.cancelAttack();
    this.vy = v;
    this.state = 'air';
    this.char.play('hitHeavy', { restart: true, fade: 0.05 });
  }
  /** Vom Lager alarmiert */
  alert() { if (!this.aggro && this.alive) this.becomeAlert(); }

  /** Ziel erkannt: Ausrufezeichen und in den Kampf */
  becomeAlert() {
    if (this.aggro) return;
    this.aggro = true;
    this.suspicion = 1;
    this.bark('alert');
  }

  /** Kurzes Zeichen über dem Kopf: ! (Alarm), ? (Verdacht), Rückzug */
  bark(kind: 'alert' | 'suspect' | 'retreat') {
    if (this.state === 'windup') return;
    const m = this.marker.material as SpriteMaterial;
    m.map = kind === 'suspect' ? QUEST_TEX : EXCL_TEX;
    m.color.set(kind === 'alert' ? new Color(1.7, 0.36, 0.16) : kind === 'suspect' ? new Color(1.6, 1.15, 0.38) : new Color(0.5, 0.95, 1.7));
    this.marker.visible = true;
    this.markerT = kind === 'suspect' ? 0.3 : 0.9;
  }

  /** Verschnaufen nach dem Rückzug: etwas Leben zurück */
  recover(frac: number) { this.hp = Math.min(this.maxHp, this.hp + this.maxHp * frac); }

  // ---------- Absichten für einen Logikschritt (setzt der Verhaltensbaum) ----------
  goTo(x: number, z: number, speedK: number, faceTarget: boolean, faceYaw: number, stop = 0.2) {
    this.goal = true; this.gx = x; this.gz = z; this.gSpeed = speedK; this.gStop = stop;
    this.faceTarget = faceTarget; this.faceYaw = faceYaw;
  }
  stand(faceYaw: number) { this.goal = false; this.faceTarget = true; this.faceYaw = faceYaw; }
  strafe(faceYaw: number, k: number) { this.faceTarget = true; this.faceYaw = faceYaw; this.strafeK = k; }
  lookAround(dt: number) {
    this.goal = false;
    this.lookT -= dt;
    if (this.lookT <= 0) { this.lookT = 1.2 + Math.random() * 1.6; this.lookYaw = this.yaw + (Math.random() - 0.5) * 2.4; }
    this.faceTarget = true; this.faceYaw = this.lookYaw;
  }
  get radius() { return this.def.radius * this.def.scale; }
  get pos() { return new Vector3(this.x, this.y, this.z); }
  /** Kopfhöhe für Balken und Zahlen */
  get head() { return new Vector3(this.x, this.y + 2.2 * this.def.scale, this.z); }
  /** Kopfposition in einen vorhandenen Vektor (für Anzeigen, die jedes Bild laufen) */
  headInto(out: Vector3) { return out.set(this.x, this.y + 2.2 * this.def.scale, this.z); }

  /** Treffer durch den Spieler. Rückgabe: ob geblockt wurde */
  takeHit(h: HitInfo, now: number, w?: EnemyWorld): 'hit' | 'blocked' | 'stagger' | 'kill' {
    if (!this.alive) return 'hit';
    // 4.91: Kopie eines geteilten Landgegners – der Treffer geht roh an den Shard; hier nur Aufblitzen und eine Schätzung fürs Leben
    if (this.shared && !this.shared.owner) {
      if (this.shared.dead) return 'hit';
      this.lastHit = now;
      this.flash = 0.09;
      this.char.hitFlash(h.heavy ? '#FFD9A0' : '#FFFFFF', h.heavy ? 1.3 : 1);
      const tier = h.tier ?? w?.attackTier ?? 1;
      const est = h.dmg * (1 - mitigation(enemyArmorRating(this.kind, this.level), tier)) * (1 - (this.def.armor ?? 0)) * (this.brokenT > 0 ? BOSS.breakDmg : 1);
      this.shared.hit?.(h);
      this.hp = Math.max(1, this.hp - est);
      return 'hit';
    }
    this.aggro = true;
    this.lastHit = now;
    this.sinceHit = 0;
    // Phasenwechsel: der Boss brüllt und ist unverwundbar
    if (this.state === 'transition') return 'blocked';
    // Konterhaltung: jeder Treffer löst stattdessen einen Gegenschlag auf den Angreifer aus (Rückstoß und Schaden), die Haltung endet
    if (this.counterT > 0) {
      this.counterT = 0;
      this.riposteReq = { x: this.x - h.dirX * 1.7, z: this.z - h.dirZ * 1.7, dmg: this.counterDmg, r: this.counterRadius };
      this.char.hitFlash('#FFD27A', 1.3);
      if (h.src) this.threat?.add(h.src, h.dmg * 0.3);
      return 'blocked';
    }
    // Frontale Deckung: von vorn prallt alles ab; Flanke und Rücken bleiben offen – der Schildbrecher-Stoß knackt sie
    if (this.guardT > 0) {
      const facing = Math.sin(this.yaw) * -h.dirX + Math.cos(this.yaw) * -h.dirZ;
      if (facing > Math.cos(this.guardArc / 2)) {
        if (!h.breakGuard) {
          this.char.hitFlash('#9FD8FF', 0.9);
          if (h.src) this.threat?.add(h.src, h.dmg * 0.3);
          return 'blocked';
        }
        this.guardT = 0;
        h = { ...h, poise: h.poise * 1.6 };
      }
    }
    // Rüstung der Raid-Gegner und Aura „Bollwerk“ eines Hauptmanns in der Nähe
    // Rüstung nach Gefahrenstufe (asymptotische Kurve, data/balanceConfig.ts): die Waffenstufe des Angreifers entscheidet, wie viel durchkommt
    const tier = h.tier ?? w?.attackTier ?? 1;
    const soak = (1 - mitigation(enemyArmorRating(this.kind, this.level) * (this.sunderT > 0 ? 0.5 : 1), tier)) * (1 - (this.def.armor ?? 0) * (this.sunderT > 0 ? 0.5 : 1)) * this.auraTaken;
    if (soak !== 1) h = { ...h, dmg: h.dmg * soak };
    // Break: Schwachstelle offen, mehr Schaden
    if (this.brokenT > 0) h = { ...h, dmg: h.dmg * BOSS.breakDmg };
    // Anti-One-Shot: ein Raid-Endboss verliert durch einen einzelnen Treffer höchstens 8 % seiner Lebenspunkte
    if (this.def.raid === 'boss') h = { ...h, dmg: Math.min(h.dmg, this.maxHp * (this.def.hitCap ?? RAID_BOSS_HIT_CAP)) };
    if (h.src && this.threat) this.threat.add(h.src, h.dmg, { ranged: !!h.ranged });
    // Schildträger: Angriffe von vorn prallen ab (außer schwere); der Schildbrecher-Stoß reißt den Schild auf
    if (this.def.frontBlock && !h.heavy && this.state !== 'stagger') {
      const facing = Math.sin(this.yaw) * -h.dirX + Math.cos(this.yaw) * -h.dirZ;
      if (facing > 0.4 && !h.breakGuard) {
        // 6.0: die Teiltreffer eines Wirbels zählen alle auf die Haltung (so bricht ein ganzer Wirbel den Schild auf), der Abwehr-Ruck kommt aber nur einmal
        this.poise -= h.poise * 0.5;
        if (now - this.blockedAt > BLOCK_BEAT) { this.blockedAt = now; this.char.play('blockHit', { restart: true, fade: 0.05, onDone: () => this.toChase() }); }
        if (this.poise > 0) return 'blocked';
      } else if (facing > 0.4) this.poise = 0;
    }
    this.hp -= h.dmg;
    this.flash = 0.09;
    if (!this.aggro) this.becomeAlert();
    // Fresnel-Randlicht: schwere Treffer heller und wärmer
    this.char.hitFlash(h.heavy ? '#FFD9A0' : '#FFFFFF', h.heavy ? 1.3 : 1);
    // Bosse haben Standfestigkeit im Angriff: normale Treffer unterbrechen sie nicht, nur der Break
    if (!this.def.boss) this.cancelAttack();
    if (this.hp <= 0) {
      this.hp = 0;
      this.cancelAttack();
      this.die(h);
      return 'kill';
    }
    // Haltungsbruch-Finisher: das Taumeln endet mit dem Treffer, die Leiste ist wieder voll (einfache Elite-Gegner gehen zu Boden)
    if (h.finisher && this.brokenT > 0) {
      this.brokenT = 0;
      this.poise = this.def.poise;
      this.vx += h.dirX * h.knock * 0.4; this.vz += h.dirZ * h.knock * 0.4;
      if (!this.def.boss && this.def.poise < 140) { this.vy = 6.5; this.state = 'air'; this.char.play('hitHeavy', { restart: true, fade: 0.05 }); }
      else { this.state = 'hit'; this.timer = 0.6; this.char.play('hitHeavy', { fade: 0.04, restart: true }); }
      return 'hit';
    }
    // Greifwurf: das Ziel wird vor die Figur gezogen (Bosse und Schwergewichte bleiben stehen)
    if (h.pullX !== undefined && h.pullZ !== undefined && !this.def.boss && this.def.poise < 140 && w) {
      const c = w.constrain(h.pullX, h.pullZ, this.radius, this);
      this.x = c.x; this.z = c.z; this.vx = this.vz = 0;
    }
    // Ultimate: die Haltung bricht sofort
    if (h.breakNow && this.hasPosture && this.brokenT <= 0) h = { ...h, poise: Math.max(h.poise, this.poise / (this.def.boss ? 0.8 : 1) + 1) };
    // Haltungsleiste (Elite, Kommandanten, Endbosse): leer = Bruch (langes Taumeln, mehr Schaden, Finisher), danach lädt sie sich neu
    if (this.hasPosture && this.brokenT <= 0) {
      this.poise -= h.poise * (this.def.boss ? 0.8 : 1);
      if (this.poise <= 0) {
        this.poise = 0;
        this.brokenT = this.def.boss ? BOSS.breakTime : POSTURE.staggerElite;
        this.cancelAttack();
        if (this.hasToken) { w?.releaseToken(this); this.hasToken = false; }
        if (this.state === 'air') { this.vy = Math.min(this.vy, 0); return 'stagger'; }
        this.state = 'stagger';
        this.timer = this.brokenT;
        this.char.play('stun', { fade: 0.08, restart: true });
        w?.bossBreak(this);
        return 'stagger';
      }
    }
    // In der Luft (Orkan-Launcher, Luft-Kombo): jongliert bleiben statt zu Boden zu springen
    if (this.state === 'air') {
      if (h.launch && !this.def.boss) this.vy = Math.max(this.vy, h.launch);
      else if (h.juggle) this.vy = Math.max(this.vy * 0.3, h.juggle);
      this.vx += h.dirX * h.knock * 0.35;
      this.vz += h.dirZ * h.knock * 0.35;
      this.char.play('hitHeavy', { restart: true, fade: 0.04 });
      return 'hit';
    }
    if (this.def.boss) {
      this.vx += h.dirX * h.knock * 0.3;
      this.vz += h.dirZ * h.knock * 0.3;
      if (this.state === 'stagger' || this.state === 'attack' || this.state === 'windup') return 'hit';
      this.state = 'hit';
      this.timer = 0.25;
      this.char.play(h.heavy ? 'hitHeavy' : 'hit', { fade: 0.04, restart: true });
      return 'hit';
    }
    if (!this.hasPosture) this.poise -= h.poise;
    this.vx += h.dirX * h.knock * (this.hasPosture ? 0.6 : 1);
    this.vz += h.dirZ * h.knock * (this.hasPosture ? 0.6 : 1);
    if (h.launch && !this.def.boss && this.def.poise < 100) {
      this.vy = h.launch;
      this.state = 'air';
      this.char.play('hitHeavy', { restart: true, fade: 0.05 });
      return 'hit';
    }
    // Taumeln nach dem Bruch hält an (Finisher-Fenster); Treffer unterbrechen es nicht
    if (this.brokenT > 0) return 'hit';
    if (!this.hasPosture && this.poise <= 0) {
      this.poise = this.def.poise;
      this.state = 'stagger';
      this.timer = this.def.boss ? 1.6 : 1.4;
      this.char.play('stun', { fade: 0.08, restart: true });
      return 'stagger';
    }
    // Schwere Gegner zucken bei leichten Treffern nur kurz
    if (this.def.poise >= 70 && !h.heavy && this.state === 'attack') return 'hit';
    this.state = 'hit';
    this.timer = 0.35;
    this.char.play(h.heavy ? 'hitHeavy' : 'hit', { fade: 0.04, restart: true });
    return 'hit';
  }

  /** Holt gerade zum Nahkampf-Schlag aus oder schlägt zu (Klingen-Clash, 4.6C) */
  get swinging(): boolean {
    const a = this.atk;
    if (!a || a.projectile || a.zones) return false;
    return (this.state === 'attack' && !this.struck) || (this.state === 'windup' && this.timer <= 0.32);
  }

  /** Klingen-Clash (4.6C): sein Schlag prallt ab – der Angriff bricht ab, kurzer Rückprall (die Haltung nimmt der Clash-Treffer) */
  clashed(w?: EnemyWorld, dirX = 0, dirZ = 0) {
    if (this.state === 'dead' || this.state === 'transition' || this.state === 'stagger') return;
    this.cancelAttack();
    if (this.hasToken) { w?.releaseToken(this); this.hasToken = false; }
    this.vx += dirX * 5; this.vz += dirZ * 5;
    if (this.state === 'air') return;
    this.state = 'hit';
    this.timer = this.def.boss ? 0.55 : 0.8;
    this.char.play('hitHeavy', { fade: 0.04, restart: true });
  }

  /** Darf über Bord gehen? (nie Bosse, Raid-Hauptmänner und -Endbosse, Dachschützen) */
  get canGoOverboard(): boolean { return !this.def.boss && !this.def.raid && !this.perch; }

  /** Perfekte Parade des Spielers: Gegner taumelt */
  parried(w?: EnemyWorld) {
    if (this.state === 'transition') return;
    this.cancelAttack();
    this.state = 'stagger';
    this.timer = 1.6;
    if (this.hasPosture) {
      // Perfekte Parade nimmt 40 % der Haltungsleiste; ist sie leer, folgt der Bruch
      this.poise = Math.max(0, this.poise - this.def.poise * 0.4);
      if (this.hasToken) { w?.releaseToken(this); this.hasToken = false; }
      if (this.poise <= 0 && this.brokenT <= 0) { this.brokenT = this.def.boss ? BOSS.breakTime : POSTURE.staggerElite; this.timer = this.brokenT; w?.bossBreak(this); }
    } else this.poise = this.def.poise;
    this.char.play('stun', { fade: 0.05, restart: true });
  }

  /** Haltebalken 0 … 1 (0 im Break) */
  get breakFrac() { return this.brokenT > 0 ? 0 : clamp01(this.poise / this.def.poise); }

  /** Phase 2 oder 3 beginnt: Brüllen, kurz unverwundbar, danach neue Angriffe */
  private beginTransition(w: EnemyWorld) {
    this.cancelAttack();
    if (this.hasToken) { w.releaseToken(this); this.hasToken = false; }
    this.state = 'transition';
    this.timer = BOSS.transition;
    this.poise = this.def.poise;
    this.brokenT = 0;
    this.lastAtk = null;
    // 4.9.8b: kein Jubel-Clip mehr – der Boss taumelt kurz in die neue Phase
    this.char.play('hitHeavy', { fade: 0.1, restart: true });
    w.bossPhase(this, this.phase);
  }

  private die(h: HitInfo) {
    this.state = 'dead';
    this.vx = h.dirX * (h.knock + 3);
    this.vz = h.dirZ * (h.knock + 3);
    this.vy = 3;
    this.marker.visible = false;
    this.char.play(Math.random() < 0.5 ? 'death' : 'deathLong', { fade: 0.05, restart: true });
    this.timer = 4;
  }

  private cancelAttack() {
    this.char.setTrail(false);
    this.atk = null;
    this.marker.visible = false;
    if (this.aim) { this.aim.removeFromParent(); this.aim = null; }
  }

  private toChase() { if (this.alive && this.state !== 'air' && this.state !== 'dead') { this.state = 'chase'; this.aggro = true; } }

  /** Zeit nach dem Tod bis zum Entfernen */
  get removable() { return this.state === 'dead' && this.timer <= 0; }

  /** Zeit im aktuellen Zustand (Wächter gegen hängende Angriffe und Flüge) */
  private stateT = 0;
  private stateWas: EnemyState = 'idle';

  /** Rig (4.6F): Boden für die Füße (Welt des letzten Schritts), Grund-Ausdruck, zuletzt gesetzter Ausdruck */
  private groundW: EnemyWorld | null = null;
  private readonly groundFn = (x: number, z: number, y: number) => (this.groundW ? this.groundW.ground(x, z, y) : NaN);
  private baseMood: ExpressionId = 'grimmig';
  private moodShown: ExpressionId | '' = '';

  /** Blick, Ausdruck, Bereitschaft und Bodenhaftung der Figur (4.6F) */
  private rigInputs(p: { x: number; y: number; z: number } | null, dist: number) {
    const ch = this.char;
    ch.setGrounded(this.state !== 'air');
    if (this.alive && p && (this.aggro || dist < 9)) ch.lookAt(p.x, p.y + 1.5, p.z); else ch.lookAt(null);
    ch.setReady(this.aggro && this.alive ? 1 : 0);
    const boss = !!(this.def.boss || this.def.raid === 'boss');
    const mood: ExpressionId = !this.alive ? 'ko'
      : this.state === 'hit' || this.state === 'stagger' || this.state === 'down' ? 'schmerz'
        : this.aggro ? (boss && this.phase >= 2 ? 'entschlossen' : boss ? this.baseMood : 'kampf') : boss ? this.baseMood : 'hafen';
    if (mood !== this.moodShown) { this.moodShown = mood; ch.setMood(mood); }
  }

  update(dt: number, w: EnemyWorld) {
    // 4.91: Kopie eines geteilten Landgegners – keine KI, keine Physik
    if (this.shared && !this.shared.owner) { this.updateMirror(dt, w); return; }
    this.groundW = w;
    if (this.state !== this.stateWas) { this.stateWas = this.state; this.stateT = 0; } else this.stateT += dt;
    // Softlock-Wächter: Angriff endet über das Animationsende, Flug über die Landung – beides abgesichert
    if (this.state === 'attack' && this.stateT > 5) this.endAttack(w);
    else if (this.state === 'windup' && this.stateT > 4) { this.cancelAttack(); if (this.hasToken) { w.releaseToken(this); this.hasToken = false; } this.toChase(); }
    else if (this.state === 'air' && this.stateT > 6) { this.vy = 0; this.y = w.ground(this.x, this.z, this.y); this.state = 'down'; this.timer = 0.6; this.char.play('lie', { fade: 0.1 }); }
    this.timer -= dt;
    this.clock += dt;
    this.guardT = Math.max(0, this.guardT - dt);
    this.counterT = Math.max(0, this.counterT - dt);
    this.threat?.update(dt);
    // Heilung durch Auren (Feldscher) – nicht, solange Sonnen-Faji sie durchbrennt
    if (this.auraRegen > 0 && this.sunderT <= 0 && this.alive && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + this.maxHp * this.auraRegen * dt);
    this.sinceHit += dt;
    this.flash -= dt;
    this.slowT -= dt;
    this.fearT -= dt;
    this.sunderT = Math.max(0, this.sunderT - dt);
    this.suppressT = Math.max(0, this.suppressT - dt);
    if (this.frozenT > 0) {
      this.frozenT -= dt;
      if (this.frozenT <= 0) this.char.mixer.timeScale = 1;
    }
    const p = this.targetPos(w);
    const dx = p ? p.x - this.x : 0, dz = p ? p.z - this.z : 0;
    const dist = Math.hypot(dx, dz);
    const toPlayer = Math.atan2(dx, dz);
    const def = this.def;
    // Boss-Phasen
    if (def.boss && this.alive) {
      const frac = this.hp / this.maxHp;
      const pa = def.phaseAt ?? BOSS.phaseAt;
      const ph = (def.phases ?? 3) >= 3 && frac < pa[1] ? 3 : frac < pa[0] ? 2 : 1;
      if (ph > this.phase && this.state !== 'air') { for (let q = this.phase + 1; q <= ph; q++) this.dmg *= def.rage?.[q - 2] ?? 1.15; this.phase = ph; this.beginTransition(w); }
    }
    // Haltungsleiste (Elite, Kommandanten, Endbosse): Bruch läuft ab, danach ist sie wieder voll; sonst lädt sie sich nach 3 s ohne Treffer langsam auf
    if (this.hasPosture && this.alive) {
      if (this.brokenT > 0) {
        this.brokenT -= dt;
        if (this.brokenT <= 0) { this.brokenT = 0; this.poise = this.def.poise; }
        // nach einer Landung (gebrochen in der Luft) taumelt das Ziel den Rest des Bruchs
        else if (FREE.has(this.state)) { this.state = 'stagger'; this.timer = this.brokenT; this.char.play('stun', { fade: 0.08, restart: true }); }
      } else if (this.poise < this.def.poise && w.playerActive && this.sinceHit > 3 && this.sunderT <= 0) this.poise = Math.min(this.def.poise, this.poise + this.def.poise * (def.boss ? BOSS.breakRegen : POSTURE.regenRate) * dt);
    }
    const speed = def.speed * (def.boss ? 1 + (this.tempo - 1) * 0.15 : 1) * (this.slowT > 0 ? 0.45 : 1) * this.auraSpeed * (this.guardT > 0 ? 0.6 : 1);

    let mvx = 0, mvz = 0;
    const face = (target: number, rate = 8) => {
      const diff = MathUtils.euclideanModulo(target - this.yaw + Math.PI, Math.PI * 2) - Math.PI;
      this.yaw += diff * Math.min(1, dt * rate);
    };

    if (!w.playerActive && this.state !== 'dead' && this.state !== 'air') {
      if (this.hasToken) { w.releaseToken(this); this.hasToken = false; }
      if (this.state === 'windup' || this.state === 'attack') { this.state = 'idle'; this.cancelAttack(); }
      this.aggro = false;
    }
    this.markerT -= dt;
    if (this.markerT <= 0 && this.marker.visible && this.state !== 'windup') this.marker.visible = false;

    if (FREE.has(this.state)) {
      // ---------- Verhaltensbaum: Wahrnehmung, dann Entscheidung ----------
      const c = BRAIN;
      c.w = w; c.nav = w.nav; c.dt = dt;
      c.tx = p ? p.x : this.x; c.tz = p ? p.z : this.z; c.tYaw = w.targetYaw;
      c.dist = dist; c.toT = toPlayer;
      // Sichtlinie nur prüfen, wenn sie etwas ändern kann (nah genug)
      c.los = !!p && dist < 30 && (!w.nav || w.nav.lineClear(this.x, this.z, p.x, p.z, 0.05));
      const wasSuspect = this.suspicion > 0.3;
      perceive(this, c);
      if (!this.aggro && !wasSuspect && this.suspicion > 0.3) this.bark('suspect');
      this.goal = false; this.strafeK = 0; this.faceTarget = false;
      ENEMY_TREE.tick(this, c);
      if (FREE.has(this.state)) {
        if (this.goal) {
          const rest = this.agent.steer(w.nav, this.x, this.z, this.gx, this.gz, this.radius, dt, STEER);
          if (rest > this.gStop) {
            const k = speed * this.gSpeed * Math.min(1, 0.35 + (rest - this.gStop));
            mvx = STEER.x * k; mvz = STEER.z * k;
            if (this.agent.wedged) this.freeWedge(w);
          }
        }
        if (this.strafeK > 0) {
          if (Math.random() < dt * 0.25) this.strafeDir *= -1;
          const side = this.faceYaw + (Math.PI / 2) * this.strafeDir;
          mvx += Math.sin(side) * speed * this.strafeK;
          mvz += Math.cos(side) * speed * this.strafeK;
        }
        const sp = Math.hypot(mvx, mvz);
        if (this.faceTarget) face(this.faceYaw);
        else if (sp > 0.3) face(Math.atan2(mvx, mvz), 6);
        const anim = sp > 0.3 ? (sp > 2.6 ? 'run' : 'walk') : 'idle';
        if (this.char.playing !== (anim === 'run' ? 'Running_A' : anim === 'walk' ? 'Walking_A' : 'Idle_A')) this.char.play(anim, { fade: 0.2 });
        if (sp > 0.3) this.char.setLocoSpeed(sp / Math.max(0.6, this.def.scale));
      }
    }

    switch (this.state) {
      case 'transition':
        // Brüllen: Blick zum Spieler, Rückstoß gegen alles ringsum kommt aus bossPhase
        face(toPlayer, 4);
        if (this.timer <= 0) this.toChase();
        break;
      case 'windup':
        // Warnflächen „am Boss“ zeigen dorthin, wo er beim Ausholen hinsah: er dreht sich danach nicht mehr mit
        if (!(this.atk?.zones && this.atk.zones.some((z) => z.at === undefined || z.at === 'self'))) face(toPlayer, 5);
        if (this.timer <= 0 && this.atk) {
          this.state = 'attack';
          this.marker.visible = false;
          this.struck = false;
          const a = this.char.playClip(this.atk.clip, { loop: false, speed: this.atk.speed * (def.boss ? 1 + (this.tempo - 1) * 0.1 : 1), fade: 0.05, restart: true, onDone: () => this.endAttack(w) });
          if (!a) this.endAttack(w);
          if (this.aim) { this.aim.removeFromParent(); this.aim = null; }
        } else if (this.aim && p) {
          const pos = this.aim.geometry.attributes.position;
          pos.setXYZ(0, this.x, this.y + 1.4, this.z);
          pos.setXYZ(1, p.x, p.y + 1, p.z);
          pos.needsUpdate = true;
        }
        break;
      case 'attack':
        // roter Schweif beim Nahkampfhieb (Warnung und Wucht)
        this.char.setTrail(!!this.atk && !this.atk.projectile && this.char.progress < this.atk.hitAt + 0.15, '#FF6A4A');
        if (this.atk && !this.struck && this.char.progress >= this.atk.hitAt) {
          this.struck = true;
          w.enemyStrike(this, this.atk);
        }
        if (this.atk && this.char.progress < this.atk.hitAt) { mvx = Math.sin(this.yaw) * 1.5; mvz = Math.cos(this.yaw) * 1.5; }
        break;
      case 'recover':
        if (this.timer <= 0) this.toChase();
        break;
      case 'hit':
        if (this.timer <= 0) this.toChase();
        break;
      case 'stagger':
        if (this.timer <= 0) this.toChase();
        break;
      case 'air':
        // 4.6H: Sperrfeuer – im Sinkflug nur ein Viertel der Schwerkraft (längere Luft-Kombos)
        if (this.airHoldT > 0) { this.airHoldT -= dt; this.vy -= (this.vy < 0 ? 5.5 : 22) * dt; } else this.vy -= 22 * dt;
        this.y += this.vy * dt;
        {
          const g = w.ground(this.x, this.z, this.y);
          // über Bord: fällt er unter die Wasserlinie, ist er besiegt
          if (this.overboard && inWater(this.y, g)) { this.splashdown(w); break; }
          if (this.y <= g && this.vy < 0) {
            this.overboard = false;
            this.y = g;
            this.vy = 0;
            this.state = 'down';
            this.timer = 0.9;
            this.char.play('lie', { fade: 0.1 });
          }
        }
        break;
      case 'down':
        if (this.timer <= 0) { this.state = 'recover'; this.timer = 0.5; this.char.play('spawn', { fade: 0.15, restart: true }); }
        break;
      case 'dead':
        this.vy -= 18 * dt;
        {
          const g = w.ground(this.x, this.z, this.y);
          const ny = Math.max(g, this.y + this.vy * dt);
          // ein Besiegter, der über eine Kante fliegt, klatscht ins Wasser
          if (this.overboard && this.y >= KNOCKBACK.seaLevel && inWater(ny, g)) { this.overboard = false; w.splashdown?.(this, false); }
          this.y = ny;
        }
        // nach dem Fallen in Glut auflösen (4 s nach dem Tod wird die Figur entfernt)
        this.char.setDissolve(clamp01((2.7 - this.timer) / 1.8));
        break;
    }

    // Bewegung, Rückstoß, Boden
    if (this.perch && this.state !== 'dead' && this.state !== 'air') { mvx = 0; mvz = 0; this.vx = 0; this.vz = 0; }
    this.vx *= Math.pow(0.02, dt);
    this.vz *= Math.pow(0.02, dt);
    if (this.overboard) {
      // frei über die Kante: keine Begrenzung (Reling, Stegrand), die Schwerkraft rechnet der Zustand 'air'/'dead'
      this.x += this.vx * dt; this.z += this.vz * dt;
    } else {
      // Rückstoß und Schritte als gesweepte Bewegung: kein Wanddurchbruch bei hohem Tempo (Teilschritte ≤ 0,15 m)
      const r = sweepMove(this, (mvx + this.vx) * dt, (mvz + this.vz) * dt, this.sweepGround(w), false);
      this.knockPhysics(w, r.hit, r.nx, r.nz, dt);
    }
    if (this.state !== 'air' && this.state !== 'dead') {
      const g = this.perch ? this.perch.y : w.ground(this.x, this.z, this.y);
      this.y += ((Number.isFinite(g) ? g : this.y) - this.y) * Math.min(1, dt * 15);
    }
    this.rigInputs(p, dist);
    this.char.place(this.x, this.y, this.z, this.yaw);
    this.char.update(dt);
    this.updateFlash();
  }

  /**
   * 4.91: Kopie eines geteilten Landgegners je Logikschritt – Lage setzt `world/sharedEntities.ts` aus dem Schnappschuss; hier Bewegung und
   * Angriffe als Clips, Blick, Ausdruck, Aufblitzen. Stirbt der Gegner beim Besitzer, fällt die Kopie (`mirrorDie`) ohne Beute und Lohn.
   */
  private updateMirror(dt: number, w: EnemyWorld) {
    this.groundW = w;
    this.timer -= dt;
    this.flash -= dt;
    const p = this.targetPos(w);
    const dist = p ? Math.hypot(p.x - this.x, p.z - this.z) : 99;
    if (this.state === 'dead') {
      this.char.setDissolve(clamp01((2.7 - this.timer) / 1.8));
    } else {
      const an = this.mirrorAn;
      if (an !== this.mirrorShown || ((an === 3 || an === 4) && this.mirrorClip !== this.mirrorClipShown)) {
        this.mirrorShown = an;
        this.mirrorClipShown = this.mirrorClip;
        if ((an === 3 || an === 4) && this.mirrorClip && this.char.playClip(this.mirrorClip, { loop: false, fade: 0.08, restart: true })) { /* Angriffs-Clip des Besitzers */ }
        else this.char.play(an === 1 ? 'walk' : an === 2 ? 'run' : an === 3 || an === 4 ? 'throw' : an === 5 ? 'hit' : an === 6 ? 'lie' : an === 7 ? 'hitHeavy' : 'idle', { fade: 0.15, restart: an >= 3 });
      }
      if (an === 1 || an === 2) this.char.setLocoSpeed((an === 2 ? 4 : 1.8) / Math.max(0.6, this.def.scale));
      this.state = an === 5 ? 'hit' : an === 6 ? 'down' : an === 7 ? 'transition' : an >= 3 ? 'attack' : an > 0 ? 'chase' : 'idle';
      this.aggro = an > 0;
    }
    this.rigInputs(p, dist);
    this.char.place(this.x, this.y, this.z, this.yaw);
    this.char.update(dt);
    this.updateFlash();
  }

  /** 4.91: die Kopie fällt (beim Besitzer besiegt): Todes-Clip, Auflösen, Entfernen nach 4 s – ohne Beute und Lohn */
  mirrorDie() {
    if (this.state === 'dead') return;
    this.state = 'dead';
    this.hp = 0;
    this.marker.visible = false;
    this.char.play(Math.random() < 0.5 ? 'death' : 'deathLong', { fade: 0.05, restart: true });
    this.timer = 4;
  }

  /** 4.91 Besitzer: Bewegungs-Code für den Schnappschuss (0 steht, 1 geht, 2 rennt, 3 holt aus, 4 greift an, 5 getroffen, 6 liegt, 7 Phasenwechsel) */
  get netAnim(): number {
    switch (this.state) {
      case 'windup': return 3;
      case 'attack': return 4;
      case 'hit': case 'stagger': return 5;
      case 'down': case 'air': return 6;
      case 'transition': return 7;
      default: { const sp = Math.hypot(this.vx, this.vz); const pl = this.char.playing; return pl === 'Running_A' ? 2 : pl === 'Walking_A' || sp > 0.5 ? 1 : 0; }
    }
  }
  /** 4.91 Besitzer: Clip des laufenden Angriffs ('' = keiner) */
  get netClip(): string { return this.atk && (this.state === 'windup' || this.state === 'attack') ? this.char.playing || '' : ''; }

  /**
   * Rückstoß-Physik (4.6C): schlittert der Gegner schnell über den Boden, zieht er eine Bremsspur; trifft er eine Wand oder Reling,
   * prallt er ab (kurz benommen) – oder fliegt über die Kante, wenn dahinter Tiefe liegt (Reling, Stegrand, Klippe).
   */
  private knockPhysics(w: EnemyWorld, hit: boolean, nx: number, nz: number, dt: number) {
    const sp = Math.hypot(this.vx, this.vz);
    if (sp < KNOCKBACK.skidMin) { this.skidT = 0; return; }
    const sliding = this.state === 'hit' || this.state === 'stagger' || this.state === 'down' || this.state === 'dead' || this.state === 'recover';
    if (sliding) {
      this.skidT -= dt;
      if (this.skidT <= 0) { this.skidT = KNOCKBACK.skidEvery; w.skid?.(this, sp); }
    }
    if (!hit || sp < KNOCKBACK.bounceMin) return;
    // Kante oder Wand? Hinter der Berührung messen (die Regel steht rein in combat/knockback.ts)
    const ux = this.vx / sp, uz = this.vz / sp;
    const beyond = w.ground(this.x + ux * KNOCKBACK.probe, this.z + uz * KNOCKBACK.probe, this.y);
    const out = knockOutcome(this.vx, this.vz, hit, nx, nz, beyond, this.y, this.canGoOverboard);
    if (out === 'overboard') {
      this.overboard = true;
      overboardLaunch(this.vx, this.vz, this.vy, _launch);
      this.vx = _launch.vx; this.vz = _launch.vz; this.vy = _launch.vy;
      if (this.state !== 'dead') {
        this.cancelAttack();
        if (this.hasToken) { w.releaseToken(this); this.hasToken = false; }
        this.state = 'air';
        this.char.play('hitHeavy', { restart: true, fade: 0.04 });
      }
      w.overboard?.(this);
      return;
    }
    if (out !== 'bounce') return;
    // Abprallen: Geschwindigkeit an der Wand-Normale spiegeln, Energie geht verloren
    bounceVelocity(this.vx, this.vz, nx, nz, _bounce);
    this.vx = _bounce.vx; this.vz = _bounce.vz;
    w.wallSlam?.(this, sp, nx, nz);
    if (this.state === 'hit' || this.state === 'recover') { this.timer = Math.max(this.timer, KNOCKBACK.slamStun); }
  }

  /** Ins Meer gefallen (über Bord): besiegt, sinkt langsam */
  private splashdown(w: EnemyWorld) {
    this.overboard = false;
    const ko = this.state !== 'dead' && this.hp > 0;
    if (ko) { this.hp = 0; this.cancelAttack(); if (this.hasToken) { w.releaseToken(this); this.hasToken = false; } this.die({ dmg: 0, poise: 0, knock: 0, dirX: 0, dirZ: 0, heavy: false }); }
    this.vx *= 0.15; this.vz *= 0.15; this.vy = -1.2;
    w.splashdown?.(this, ko);
  }

  /** Verkeilt (Treppe, Mauerecke, Palme): steht nur ein Kamerad im Weg, geht es andersherum; sonst ein kleines Stück zum Ziel hin versetzen */
  private freeWedge(w: EnemyWorld) {
    this.agent.clearWedge();
    this.flankSide = -this.flankSide;
    for (const o of w.enemies ?? []) if (o !== this && o.alive && Math.hypot(o.x - this.x, o.z - this.z) < this.radius + o.radius + 0.35) return;
    const u = unstick(this.sweepGround(w) as { constrain(x: number, z: number, r?: number): { x: number; z: number } }, this.x, this.z, this.gx, this.gz, this.radius, this.y, _free);
    if (u && Math.abs(w.ground(u.x, u.z, this.y) - this.y) < 1.2) { this.x = u.x; this.z = u.z; }
  }

  /** Angriff beginnen (Ausholen mit Warnzeichen) – ruft der Verhaltensbaum */
  startWindup(w: EnemyWorld) {
    this.markerT = 0;
    (this.marker.material as SpriteMaterial).map = EXCL_TEX;
    // Bosse: eigene Angriffe je Phase
    const opts = (this.def.boss && this.def.phaseAttacks?.[this.phase as 2 | 3]) || this.def.attacks;
    const p = this.targetPos(w);
    const dist = p ? Math.hypot(p.x - this.x, p.z - this.z) : 99;
    // Passenden Angriff wählen: Fernkampf auf Distanz, sonst zufällig (Bosse wiederholen sich nicht)
    let usable = opts.filter((a) => a.range >= dist - 0.5 || a.projectile || a.aoe || a.zones);
    if (this.def.boss && usable.length > 1) usable = usable.filter((a) => a !== this.lastAtk);
    // Boss-Fähigkeiten mit Wartezeit (Verstärkung, Deckung, Konter, Sprung, Streuflächen): nur wenn bereit
    const ready = usable.filter((a) => (this.atkCd.get(a) ?? 0) <= this.clock);
    if (ready.length) usable = ready;
    this.atk = (usable.length ? usable : opts)[Math.floor(Math.random() * (usable.length || opts.length))];
    this.lastAtk = this.atk;
    const cd = this.atk.mech ? MECH_CD[this.atk.mech.kind] ?? 0 : this.atk.zones?.some((z) => z.at === 'scatter') ? 7 : 0;
    if (cd > 0) this.atkCd.set(this.atk, this.clock + cd);
    this.atkSeq++;
    this.state = 'windup';
    this.timer = fairWindup(this.atk.windup, p ? Math.atan2(p.x - this.x, p.z - this.z) : 0, p ? w.targetYaw : NaN, !!this.def.boss || !!this.def.raid) * (this.def.boss && this.tempo === 3 ? 0.7 : 1);
    this.marker.visible = true;
    (this.marker.material as SpriteMaterial).color.set(this.atk.aoe || this.atk.windup > 0.7 ? new Color(5, 0.6, 0.3) : new Color(4, 3.2, 0.6));
    // Ausholen: Anfang der Angriffsanimation sehr langsam
    this.char.playClip(this.atk.clip, { loop: false, speed: 0.12, fade: 0.15, restart: true });
    if (this.atk.projectile && this.def.weapon === 'muskete') {
      // Normalen und ohne Nebel: dasselbe Programm wie die übrigen leuchtenden Flächen (kein eigenes mitten im Kampf)
      const g = new BufferGeometry().setFromPoints([this.pos, this.pos]); g.setAttribute('normal', new BufferAttribute(new Float32Array(6), 3));
      this.aim = new Line(g, asFlat(new LineBasicMaterial({ color: new Color(4, 0.4, 0.3), transparent: true, opacity: 0.8, fog: false })));
      this.aim.frustumCulled = false;
      this.char.holder.parent?.add(this.aim);
    }
    w.enemyTelegraph(this, this.atk);
  }

  private endAttack(w: EnemyWorld) {
    if (this.state !== 'attack') return;
    this.char.setTrail(false);
    this.atk = null;
    if (this.hasToken) { w.releaseToken(this); this.hasToken = false; }
    this.state = 'recover';
    this.timer = 0.5 + Math.random() * 0.6;
    this.char.play('idle', { fade: 0.2 });
  }

  /** Eingefroren: eisblaue Färbung über das Randlicht (der Treffer-Blitz läuft im Effekt-Shader) */
  private updateFlash() {
    if (this.frozenT > 0) this.char.setTint('#9FE6FF', 0.85);
    // Sturmblick: das Ausholen leuchtet vorher hell auf (Angriffs-Telegraph)
    else if (this.foresight && this.state === 'windup') this.char.setTint('#7AD8FF', 0.95);
    else if (this.suppressT > 0) this.char.setTint('#8A5AFF', 0.55);
    else if (this.sunderT > 0) this.char.setTint('#FFB04A', 0.5);
    else if (this.guardT > 0) this.char.setTint('#8FC8FF', 0.7);
    else if (this.counterT > 0) this.char.setTint('#FFD27A', 0.75);
    // Boss ab Phase 2: dauerhaft gerötete Ränder (entfesselt), in Phase 3 stärker
    else if (this.def.boss && this.phase >= 2 && this.alive) this.char.setTint('#FF3A2A', this.phase >= 3 ? 0.42 : 0.28);
    else this.char.setTint('#9FE6FF', 0);
  }

  dispose() {
    this.cancelAttack();
    this.threat?.clear();
    this.hasToken = false;
    this.char.dispose();
  }
}

