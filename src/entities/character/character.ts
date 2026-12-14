import {
  AnimationMixer,
  Bone,
  Group,
  LoopOnce,
  LoopRepeat,
  Matrix4,
  MathUtils,
  Color,
  DoubleSide,
  FrontSide,
  SkinnedMesh,
  Vector3,
  type AnimationAction,
  BufferAttribute,
  BufferGeometry,
  Sphere,
  Object3D,
  type Skeleton,
} from 'three';

/** 4.93A-Fix: kleinere Gesichtsteile (Radius der Hüllkugel in m) werfen keinen Schatten */
export const FACE_SHADOW_MIN_R = 0.18;
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { ROLES, type AnimRole, type ClipRef } from '../../data/animations';
import { genderOf, type CharacterLook } from '../../data/characterParts';
import { addOutlines } from '../../render/outline';
import { CHARACTER_INK, cloneToon, extendToon, toon, toonChar, toonFx, type Surface, type ToonFxUniforms } from '../../render/toon';
import { SABRE_TUNING, type SabreMotion } from '../../data/sabreForms';
import { remakeWeapon, scabbardFor, weaponsFor, type WeaponLook, type WeaponRemake } from './weapons';
import { heroScabbardFor, heroScabbardOf, heroWeaponReady, onHeroWeaponLoaded, type HeroWeaponId } from './heroWeapons';
import { weaponTune, type PlaceTune } from '../../data/heroHandTuned';
import { disposeMaterial } from '../../render/dispose';
import { audio } from '../../audio/audio';
import { TRAIL_DEFAULT, WeaponTrail, type TrailLook } from '../../render/weaponTrail';
import { createLamp } from '../../render/lamps';

/** Höhe der Hüftlaterne der Bausteinfigur über dem Becken-Knochen (die Anime-Figur hängt sie an den gemessenen Socket „hipLeft“) */
const LAMP_HIP_Y = 0.04;
import { glowHub, makeEmitter } from '../../render/glow';
import { Euler, Quaternion, Vector3 as V3, Vector4, type AnimationClip, type Scene } from 'three';
import type { ColorRepresentation, Material, Mesh, MeshToonMaterial } from 'three';
import { disposeObject } from '../../render/dispose';
import type { CharacterAssets } from './assets';
import { GARMENT_LEVEL, garmentKey, VROID_BONES, VroidBase, type GarmentKind, type GarmentSetData } from './vroid';
import { dressHero, heroBaseFor, heroDressKey, HeroDress, heroMissing, heroPbrStale, setHeroShape, setHeroWorldPbr, undressHero, type HeroBase } from './heroKit';
import { heroItem, heroOutfit } from '../../data/heroWear';
import { channelIndex } from './rig/faceRig';

/** 4.9.5b: Kanal des Lidschlags im Mimik-Mischpult (die Hero-Augen sind gemalt und schließen im Shader) */
const EYE_CLOSE_CH = channelIndex('eyeClose');
import type { AuditLayer } from './audit';
import { maskEngine, type MaskLayer } from './bodyMask';
import { legsOnly } from './mocap';
import { MOCAP_ALIAS, MOCAP_CLIP_TRUE, MOCAP_LOCO, MOCAP_TUNING, isMc, mcId, mcName, mocapGait, mocapLocoFor, mocapLocoScale, mocapNaturalSpeed, mocapStepsBetween, mocapStride, type MocapGait, type MocapId } from '../../data/mocap496b';
/** 4.9.6c Teil 2: Gangarten der Figur für die Stufen-Grenzen der Lauf-Clips (je Aufruf neu beschrieben, nichts Neues je Bild) */
const LOCO_GAIT: MocapGait = { walk: 0, jog: 0, sprint: 0 };

/** Umhang: weht beim Laufen nach hinten, flattert leicht in Wellen; oben am Nacken bleibt er fest (Gewicht capeK) */
const CAPE_GLSL = /* glsl */ `
  {
    float ck = capeK;
    transformed.z -= (uCape.x + sin(uCape.w * 1.7 + transformed.y * 5.0) * uCape.z) * ck;
    transformed.x += (uCape.y + sin(uCape.w * 2.3 + transformed.y * 6.0 + transformed.x * 9.0) * uCape.z * 0.5) * ck;
    transformed.y += uCape.x * ck * ck * 0.3;
  }`;

/**
 * Mantelschöße und Kilt (4.4B): mehrstufige Windwelle – Schwung nach hinten mit dem Lauftempo, darüber zwei Wellen verschiedener Länge, die
 * vom Saum nach oben laufen, und ein leichtes seitliches Flattern. Oben an der Hüfte bleibt der Stoff fest (Gewicht tailK).
 */
const TAIL_GLSL = /* glsl */ `
  {
    float tk = tailK;
    float w1 = sin(uCape.w * 2.1 - transformed.y * 9.0 + transformed.x * 3.0);
    float w2 = sin(uCape.w * 3.7 - transformed.y * 17.0 + transformed.x * 11.0) * 0.45;
    transformed.z -= (uCape.x * 0.8 + (w1 + w2) * uCape.z * 1.1) * tk;
    transformed.x += sin(uCape.w * 2.9 + transformed.y * 7.0) * uCape.z * 0.45 * tk;
    transformed.y += uCape.x * 0.12 * tk * tk;
  }`;
import { SocketRig } from './sockets';
import { loadoutFromLook, resolveLoadout, type Finish, type Loadout, type ResolvedLoadout } from '../../data/equipment';
import { attachHeadgear, buildBuckle, buildButton, buildEpaulette, buildKnot, buildPauldron, CAPPED, CAP_RIM_DEFAULT, hairSqueezeFor, PATCH_RX, PATCH_RY } from './animeHats';
import { isSeatedHat, skirtFromRings, type HatSeat } from './hatFit';
import { BELT_KINDS, HELM_KINDS, HELM_SKIRTS, SHOULDERS, buildBeltExtras } from './gear/rigid';
import { finishMat } from './gear/kit';
import { buildHeld, buildSkinned, glbHatSeat, glbModel } from './gear/glbGear';
import { registerCulled, unregisterCulled } from '../../render/matrixSkip';
import { CharacterRig } from './rig/characterRig';
import { chainSkin } from './rig/clothRig';
import type { CharacterSockets } from './rig/characterSockets';
import { SHEATH, SHEATH_LEN, gaitLeanTarget, sheathPose, type BuildId, type ExpressionId, type HandPoseId, type PresenceDef, type StanceId } from '../../data/characterRig';
import { rigProfile } from './rig/rigProfile';


/** 4.6G.2: das Geschlecht wählt die Grundfigur (fehlt es: männlich, alte Stände mit langer Grundfrisur bleiben weiblich – genderOf) */
function isFemale(l: CharacterLook) { return genderOf(l) === 'female'; }

/** Weltmaßstab: Skelett ist 2,2 Einheiten hoch → Figur ca. 1,75 m */
export const CHARACTER_SCALE = 0.8;

/**
 * Halbmesser der Hüllkugel einer Figur um ihre Hüfte (m): kein Körperteil ist in irgendeiner Pose weiter entfernt.
 * three.js berechnet die Kugel eines Skelett-Netzes sonst nur einmal aus der ersten Pose – liegt die Figur später,
 * verschwinden Haare, Gesicht oder Kleidung einzeln am Bildrand. Die Kugel folgt deshalb der Hüfte; so bleibt sie eng
 * (eine feste, große Kugel hielt 30 Figuren im Schattenbild und kostete ein Fünftel mehr Bildzeit).
 */
const CULL_RADIUS = 1.45;

const tmpA = new Vector3();
const tmpB = new Vector3();

export interface PlayOptions {
  fade?: number;
  loop?: boolean;
  speed?: number;
  /** Wird aufgerufen, wenn eine einmalige Animation endet */
  onDone?: () => void;
  /** Animation von vorn starten, auch wenn sie schon läuft */
  restart?: boolean;
}

/** Eine animierte Figur (Spieler oder NPC). */
/** Oberfläche je Teil der Anime-Figur */
/** Schleifen mit Schrittzyklus (gleiche Phasenlage, siehe playClip) */
const LOCO_CLIPS = new Set(['Walking_A', 'Walking_B', 'Walking_C', 'Running_A']);
/** Natürliche Geschwindigkeit der Geh-Clips in m/s (aus Fußkontakten gemessen: Schrittweite × 2 / Dauer) */
/** Beckenhöhe im Gehen (Mittel der Clips), Dämpfung der Auf-und-ab-Bewegung, Anhebung in m */
const GAIT_ELBOW = 0.5, GAIT_UPRIGHT = -0.1;
/** 4.9.6e-Fix: Arbeitsobjekt für das Ziel der Lauf-Vorlage (keine Speicheranforderung je Bild) */
const LEAN_OUT = { rad: 0, w: 0 };
const GAIT_HIP = 0.848, GAIT_DAMP = 0.35, GAIT_LIFT = 0.03, GAIT_ANKLE = 0.08, GAIT_FOOT = 0.42;
export const WALK_NATURAL: Record<string, number> = { Walking_A: 1.5, Walking_B: 1.63, Walking_C: 0.82 };
const SLOT_SURFACE: Record<string, Surface> = { skin: 'skin', hair: 'hair', top: 'cloth', bottom: 'cloth', shoes: 'leather', iris: 'eye' };
/** 4.6G.2: Ton der Wimpern und des Lidstrichs (fast schwarz, mit einem Hauch der Haarfarbe) */
const LASH_TONE = new Color('#1A1214');
/** Clips ohne eigene Ganzkörper-Aktion: hier legt das Rig Atem, Blick und Gewicht voll darüber (4.6F) */
const CALM_CLIP = /^(mc:0[1-4]_|mc:0[89]_|Idle_|Walking_|Running_|Melee_Unarmed_Idle|Melee_2H_Idle|Holding_|Sit_|Lie_Idle|Fishing_Idle|Melee_Blocking|Skeletons_Idle|Skeletons_Walking|Ranged_1H_Aiming)/;
/** 4.9.8b-Polish: ruhige Stand- und Gesprächs-Clips mit festen Füßen (die Hüfte trägt die Gewichtsverlagerung) */
const PIN_CLIP = /^(mc:01_idle_hero|mc:0[89]_combat_idle_\w+|Idle_[A-Z]|Melee_Unarmed_Idle|Melee_2H_Idle|Holding_A|Talking_\w+)$/;
/** 4.9.8b-Polish: Mitte des Oberschenkel-Schwungs je Lauf-Clip (Mittel der Spur, für die Schritt-Streckung im Rig), einmal je Clip */
const strideMeans = new WeakMap<AnimationClip, Float32Array | null>();
function strideMeanOf(clip: AnimationClip, out: [Quaternion, Quaternion]): boolean {
  let m = strideMeans.get(clip);
  if (m === undefined) {
    m = new Float32Array(8);
    let ok = 0;
    for (let s = 0; s < 2; s++) {
      const tr = clip.tracks.find((t) => t.name.endsWith(`${s ? 'J_Bip_R_UpperLeg' : 'J_Bip_L_UpperLeg'}.quaternion`));
      if (!tr) continue;
      const v = tr.values, n = v.length / 4;
      let x = 0, y = 0, z = 0, w = 0;
      for (let i = 0; i < n; i++) {
        const sg = v[i * 4] * v[0] + v[i * 4 + 1] * v[1] + v[i * 4 + 2] * v[2] + v[i * 4 + 3] * v[3] < 0 ? -1 : 1;
        x += v[i * 4] * sg; y += v[i * 4 + 1] * sg; z += v[i * 4 + 2] * sg; w += v[i * 4 + 3] * sg;
      }
      const l = Math.hypot(x, y, z, w);
      if (!(l > 1e-6)) continue;
      m[s * 4] = x / l; m[s * 4 + 1] = y / l; m[s * 4 + 2] = z / l; m[s * 4 + 3] = w / l;
      ok++;
    }
    if (ok < 2) m = null;
    strideMeans.set(clip, m);
  }
  if (!m) return false;
  out[0].set(m[0], m[1], m[2], m[3]); out[1].set(m[4], m[5], m[6], m[7]);
  return true;
}
/** 4.6G: Clips, in denen die Arme entspannt hängen dürfen */
const RELAX_CLIP = /^(Idle_[AB]$|Walking_[AB]$|Skeletons_Idle)/;
/** Anteil der Kette an Mantelschößen und Rocksaum (der Rest folgt Hüfte und Beinen) */
const CHAIN_SHARE = { mantelLang: 0.82, kilt: 0.6, cape: 0.9 } as const;

export class Character {
  /** In die Welt setzen und bewegen */
  readonly holder = registerCulled(new Group());

  // ---------- Weiche Darstellung zwischen den festen Logikschritten (60 Hz) ----------
  // Die Logik setzt die Position 60-mal pro Sekunde (place); die Darstellung gleitet bei jedem Bild
  // zwischen dem letzten und dem aktuellen Schritt (present). So ruckelt nichts auf 90/120/144-Hz-Bildschirmen.
  private static moving = new Set<Character>();
  /** Alle Figuren mit Laterne (für die Lichter, die den nächsten Trägern folgen) */
  static readonly lamped = new Set<Character>();
  /** Laterne an der Hüfte (hängt am Becken-Knochen, pendelt beim Gehen) */
  lamp: Mesh | null = null;
  /** 4.9.5b: Laterne ausgeblendet (Editor im Unterwäsche-Zustand); gilt auch für eine neu angehängte Laterne */
  private lampOff = false;
  private lampPhase = Math.random() * 6.28;
  private from = { x: 0, y: 0, z: 0, yaw: 0 };
  private tgt = { x: 0, y: 0, z: 0, yaw: 0 };
  private placed = false;

  /** Logik-Position setzen (im festen Schritt) */
  place(x: number, y: number, z: number, yaw: number) {
    const t = this.tgt;
    // erste Platzierung oder großer Sprung (Teleport): nicht durchs Bild gleiten
    if (!this.placed || Math.abs(x - t.x) + Math.abs(z - t.z) > 6) {
      this.from.x = x; this.from.y = y; this.from.z = z; this.from.yaw = yaw;
      this.placed = true;
      Character.moving.add(this);
    }
    this.footsteps(x, y, z);
    // Lauf-Animation an das echte Tempo koppeln (keine gleitenden Füße) und in Kurven neigen
    const sp = Math.hypot(x - t.x, z - t.z) * 60;
    if (this.placed) { this.setLocoSpeed(sp); this.lean(yaw, sp, 1 / 60); }
    t.x = x; t.y = y; t.z = z; t.yaw = yaw;
    this.holder.position.set(x, y, z);
    this.holder.rotation.y = yaw;
  }

  /** Lautstärke der Schritte (Stadtleute leiser, 0 = stumm) */
  stepVol = 0.55;
  private stepAcc = 0;
  private stepPrev = { x: NaN, z: NaN };

  /**
   * Schrittgeräusche aus der zurückgelegten Strecke (einmal je fester Logikschritt aufrufen).
   * Schrittlänge wächst mit dem Tempo; der Klang kommt räumlich von der Figur.
   */
  footsteps(x: number, y: number, z: number) {
    const p = this.stepPrev;
    const moved = Number.isNaN(p.x) ? 0 : Math.hypot(x - p.x, z - p.z);
    p.x = x; p.z = z;
    if (this.stepVol <= 0 || moved > 1.5) { this.stepAcc = 0; return; }
    // 4.9.6b: Mocap-Lauf meldet seine Schritte frame-genau am Fußaufsatz (update)
    if (this.mcCur && this.current && MOCAP_LOCO.has(this.current.getClip().name)) { this.stepAcc = 0; return; }
    const speed = moved * 60;
    if (speed < 0.6) { this.stepAcc = 0; return; }
    this.stepAcc += moved;
    const stride = Math.min(1.4, Math.max(0.7, 0.5 + speed * 0.12));
    if (this.stepAcc >= stride) {
      this.stepAcc -= stride;
      this.stepCount++; this.stepSpeed = speed;
      audio.play('step', this.stepVol * Math.min(1.2, 0.6 + speed * 0.1), { x, y: y + 0.1, z });
    }
  }

  /** Zu Beginn jedes festen Schritts: letzter Stand wird Ausgangspunkt fürs Gleiten */
  static beginStep() {
    for (const c of Character.moving) { const f = c.from, t = c.tgt; f.x = t.x; f.y = t.y; f.z = t.z; f.yaw = t.yaw; }
  }

  /** Bei jedem Bild: alpha = Anteil zwischen letztem und nächstem Logikschritt */
  static present(alpha: number) {
    for (const c of Character.moving) {
      const f = c.from, t = c.tgt;
      c.holder.position.set(f.x + (t.x - f.x) * alpha, f.y + (t.y - f.y) * alpha, f.z + (t.z - f.z) * alpha);
      const dy = MathUtils.euclideanModulo(t.yaw - f.yaw + Math.PI, Math.PI * 2) - Math.PI;
      c.holder.rotation.y = f.yaw + dy * alpha;
    }
  }
  rig!: Object3D;
  readonly bones: Record<string, Bone> = {};
  mixer!: AnimationMixer;
  look!: CharacterLook;
  /** Anime-Grundfigur (VRoid) oder null für die Bausteinfigur */
  private vroid: VroidBase | null = null;
  /** Organisches Rig (4.6F): Anatomie, Leben, Gesicht, Hände, Stoff- und Haarphysik, Sockets */
  rigX: CharacterRig | null = null;
  /** Alle lebenden Figuren (Druckwellen auf Stoff und Haar) */
  static readonly all = new Set<Character>();
  private readonly seed = Math.random();
  /** Statur von außen (Endbosse), sonst aus dem Körperbau */
  private buildOverride: BuildId | null = null;
  /** Iris-Netze (Augen-Leuchten im Erwachen) und ihre Leuchtfarbe */
  private irises: SkinnedMesh[] = [];
  private glowCol = new Color('#9FE8FF');
  private glowShown = 0;
  /** 4.6G: Aura-Teile der getragenen Ausrüstung (leer = keine) */
  auraSpecs: ResolvedLoadout['aura'] = [];
  /** Kopfschmuck (4.6G: jedes Teil an seinem Socket: Hut, Brille, Augenklappe, Ohrring, Bart, Narbe) */
  private headgear: Object3D[] = [];
  /** Aus dem Körper erzeugte Kleidung (Hose, Stiefel, Mantel) */
  private garments: SkinnedMesh[] = [];
  private actions = new Map<string, AnimationAction>();
  private current: AnimationAction | null = null;
  private currentName = '';
  private doneCb: (() => void) | null = null;

  /** Proportionen: kleinerer Kopf, längere Glieder (realistischer Anime-Stil statt Chibi) */
  static readonly PROPORTIONS: Record<string, number> = { head: 0.68, spine: 1.05 };

  /**
   * `faceHi`: feine Gesichts-Leinwand (1024 statt 512 Bildpunkte) für Figuren in Nahaufnahme – die Bühnenfigur des Editors und die Spielfigur.
   */
  /**
   * `studio`: Figur einer Bühne (Aussehens-Editor, Face-Off, Vorwärm-Figuren des Editors) – behält den Studio-Look des Toon-Pfads; alle
   * anderen Figuren zeichnen in der Spielwelt mit echtem PBR (4.9.6c-2, `setWorldPbr`)
   */
  constructor(private assets: CharacterAssets, look: CharacterLook, private outline = true, faceHi = false, studio = false) {
    // Figuren zeichnen ihre Ränder mit Himmelslicht (Fresnel) statt mit Tusche
    this.outline = outline && CHARACTER_INK;
    if (faceHi) this.heroDress.face.setRes(1024);
    this.heroDress.world = !studio;
    // 4.9.5: nur noch Hero-Figuren (Skelett sofort, Körper und Kleidung nach dem Hauptmenü) – keine VRoid- und keine Bausteinfiguren mehr
    this.initHero(heroBaseFor(look), look);
  }

  // ---------- Hero-Figur (4.9.5) ----------

  /** Hero-Grundfigur dieser Figur (null nur im alten VRoid-Pfad) */
  private hero: HeroBase | null = null;
  private readonly heroDress = new HeroDress();
  /** Gewartete Ladung: Zähler, damit eine überholte Anfrage nichts mehr anzieht */
  private heroGen = 0;
  /** Gewünschte Animation, solange die Animationen noch nicht geladen sind */
  private pendingClip: { name: string; opts: PlayOptions } | null = null;

  private initHero(hb: HeroBase, look: CharacterLook) {
    const old = this.rig;
    const held = { l: this.bones.handslotl?.children[0] ?? null, r: this.bones.handslotr?.children[0] ?? null };
    held.l?.removeFromParent(); held.r?.removeFromParent();
    if (old) { this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(old); this.undress(); disposeRig(old); }
    this.rigX?.sockets.clear();
    this.vroid = null;
    this.hero = hb;
    this.actions.clear();
    this.current = null;
    this.currentName = '';
    this.legAct = null; this.legK = 0; this.legPhaseSrc = null; this.mcCur = null; this.winEnd = -1;
    this.rig = hb.template.clone(true);
    for (const k of Object.keys(this.bones)) delete this.bones[k];
    const byName = new Map<string, Bone>();
    this.rig.traverse((o) => { if ((o as Bone).isBone) byName.set(o.name, o as Bone); });
    this.heroBones = byName;
    for (const [ours, theirs] of Object.entries({ ...VROID_BONES, ...VroidBase.HAND_ALIAS })) {
      const b = byName.get(theirs);
      if (b) this.bones[ours] = b;
    }
    for (const s of ['l', 'r'] as const) {
      const slot = new Bone();
      slot.name = `handslot${s}`;
      this.bones[`hand${s}`]?.add(slot);
      this.bones[slot.name] = slot;
      if (held[s]) slot.add(held[s]!);
    }
    this.placeSlots();
    this.sockets = new SocketRig(this.rig, 'vroid', (n) => hb.restQuat(n));
    this.holder.add(this.rig);
    this.rigX = new CharacterRig({ holder: this.holder, rig: this.rig }, { seed: this.seed, cloth: null, measures: null, face: [] });
    Character.all.add(this);
    for (const s of ['l', 'r'] as const) this.rigX.setHand(s, held[s] ? (held[s]!.userData.handPose as HandPoseId | undefined) ?? 'griff' : 'offen', true);
    this.mixer = new AnimationMixer(this.rig);
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.current && this.doneCb) {
        const cb = this.doneCb;
        this.doneCb = null;
        cb();
      }
    });
    this.look = look;
    this.applyHeroLook(look);
    this.mountLamp();
  }

  /** Knochen der Figur nach Namen (Hero) */
  private heroBones = new Map<string, Bone>();

  /** Waffenhalterungen nach der Grundfigur legen (vorläufig vor dem Laden der Animationen, danach wie die Quellfigur) */
  private placeSlots() {
    const hb = this.hero;
    if (!hb) return;
    for (const s of ['l', 'r'] as const) {
      const slot = this.bones[`handslot${s}`];
      if (!slot) continue;
      slot.position.copy(hb.slot[s].pos);
      slot.quaternion.copy(hb.slot[s].quat);
      slot.scale.setScalar(hb.slot[s].scale);
    }
  }

  /** Block C1: trägt die Figur einen langen Umhang (Kapitänsumhang)? Dann hängen die Hüftscheiden steil unter der Bahn (`steepUnderCape`) */
  private capeSteep = false;

  /** Aussehen der Hero-Figur: Netze anziehen (sobald geladen), Regler, Größe */
  private applyHeroLook(look: CharacterLook) {
    const gen = ++this.heroGen;
    const steep = !!heroItem('cape', heroOutfit(look).cape)?.long;
    if (steep !== this.capeSteep) {
      // Umhang gewechselt: Hüftscheiden (samt gesteckter Klingen) neu legen
      this.capeSteep = steep;
      if (this.scabbard) this.fitScabbard();
      this.fitHipScab('r');
      this.fitHipScab('l');
    }
    this.rigX?.setFigure(isFemale(look) ? 'female' : 'male');
    { const rp = rigProfile(look); this.rigX?.setTraits(rp.eyes, rp.brows, rp.mouth); }
    const h = Math.min(1.1, Math.max(0.9, look.height));
    this.rig.scale.setScalar(h);
    if (this.buildOverride) this.rigX?.setBuild(this.buildOverride);
    const key = heroDressKey(look);
    if (key === this.heroDress.key) {
      setHeroShape(this.heroDress, look);
    } else {
      const wait = this.assets.loaded ? heroMissing(look) : null;
      if (this.assets.loaded && !wait) this.dressNow(look);
      else if (wait) void wait.then(() => { if (gen === this.heroGen && !this.disposed) this.dressNow(this.look); });
    }
    this.sockets.normalize();
    this.fitCull();
  }

  private dressNow(look: CharacterLook) {
    const root = this.rig.getObjectByName('HeroRoot') ?? this.rig;
    const hadFx = this.fxReady;
    if (hadFx) this.dropFx();
    if (!dressHero(this.heroDress, look, this.heroBones, root)) return;
    if (hadFx) this.enableFx();
    this.fitCull();
  }

  /** Animationen und Grundteile sind geladen: Halterungen neu legen, Figur anziehen, wartende Animation starten */
  private heroLoaded() {
    if (!this.hero || this.disposed) return;
    this.placeSlots();
    this.sockets.normalize();
    this.dropLegs();
    this.legPhaseSrc = null;
    this.actions.clear();
    this.heroDress.key = this.heroDress.meshes.length ? this.heroDress.key : '';
    this.applyHeroLook(this.look);
    // Waffen aus der Zeit vor dem Laden: gegen die Modelle aus Blender tauschen (weapons.ts, `userData.remake`)
    for (const s of ['r', 'l'] as const) {
      const cur = this.sockets.node(s === 'r' ? 'mainHand' : 'offHand')?.children[0];
      const r = cur?.userData.remake as WeaponRemake | undefined;
      const o = r ? remakeWeapon(r) : null;
      if (o) this.hold(s, o, (cur!.userData.remakeGrip as number | undefined) ?? 0.3);
    }
    const p = this.pendingClip;
    this.pendingClip = null;
    if (p) this.playClip(p.name, { ...p.opts, fade: 0.01, restart: true });
    else this.play('idle', { fade: 0.01 });
  }

  /** Nach dem Laden der Figuren-Dateien (CharacterAssets.onLoaded): alle lebenden Figuren anziehen */
  static heroArrived() {
    for (const c of [...Character.all]) c.heroLoaded();
  }

  /**
   * 4.9.6c-2: Weltfiguren auf echtes PBR umstellen (beim ersten Spielstart, `Game.awaitWarm`) – angezogene Figuren der Welt ziehen sich mit den
   * PBR-Materialien neu an (gleiche Netze, nur der Material-Pfad wechselt); Bühnenfiguren bleiben beim Studio-Look
   */
  static setWorldPbr(on: boolean) {
    setHeroWorldPbr(on);
    for (const c of [...Character.all]) if (c.hero && !c.disposed && heroPbrStale(c.heroDress)) c.dressNow(c.look);
  }

  private disposed = false;

  // ---------- Anime-Figur (VRoid) ----------

  private initVroid(vb: VroidBase, look: CharacterLook) {
    const old = this.rig;
    const held = { l: this.bones.handslotl?.children[0] ?? null, r: this.bones.handslotr?.children[0] ?? null };
    // gehaltene Waffen wandern zur neuen Figur – vorher abnehmen, damit sie nicht mit der alten freigegeben werden
    held.l?.removeFromParent(); held.r?.removeFromParent();
    if (old) { this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(old); this.undress(); disposeRig(old); }
    this.vroid = vb;
    this.actions.clear();
    this.current = null;
    this.currentName = '';
    this.rig = cloneSkinned(vb.template);
    for (const k of Object.keys(this.bones)) delete this.bones[k];
    for (const [ours, theirs] of Object.entries({ ...VROID_BONES, ...VroidBase.HAND_ALIAS })) {
      const b = this.rig.getObjectByName(theirs);
      if (b) this.bones[ours] = b as Bone;
    }
    for (const s of ['l', 'r'] as const) {
      const slot = new Bone();
      slot.name = `handslot${s}`;
      slot.position.copy(vb.slot[s].pos);
      slot.quaternion.copy(vb.slot[s].quat);
      slot.scale.setScalar(vb.slot[s].scale);
      this.bones[`hand${s}`]?.add(slot);
      this.bones[slot.name] = slot;
      if (held[s]) slot.add(held[s]!);
    }
    this.sockets = new SocketRig(this.rig, 'vroid', (n) => vb.restQuat(n));
    // Gesichtsteile mit Morph-Zielen (Lider, Wimpern, Iris, Brauen, Mund): alle teilen sich ein Gewichtsfeld im Rig
    const faces: SkinnedMesh[] = [];
    this.rig.traverse((o) => {
      const m = o as SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      m.castShadow = true;
      // 4.93A-Fix: Schatten-Diät der Gesichtsteile – Augen, Iris, Glanz, Brauen, Wimpern, Mund liegen in der Kopf-Silhouette; ihr Schatten ist
      // unsichtbar, kostete aber je Teil und Kaskade einen Zeichenaufruf (gemessen: 10 Gesichtsteile ≈ 25 % aller Tiefen-Zeichenaufrufe im
      // Ultimate-Aufbau). Es werfen nur die großen, deckenden Gesichtsflächen (Haut).
      if (/Face/i.test(m.name)) {
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const mt = m.material as { transparent?: boolean } | undefined;
        if (mt?.transparent || (m.geometry.boundingSphere?.radius ?? 0) < FACE_SHADOW_MIN_R) { m.castShadow = false; m.userData.faceDetail = true; }
      }
      // Anime-Gesichter bleiben schattenfrei (sonst legt sich ein dunkler Haarschatten über die Augen)
      m.receiveShadow = !/Face/i.test(m.name);
      m.frustumCulled = true;
      if (m.morphTargetInfluences?.length) faces.push(m);
    });
    this.holder.add(this.rig);
    this.rigX = new CharacterRig({ holder: this.holder, rig: this.rig }, { seed: this.seed, cloth: vb.cloth, measures: vb.socketMeasures(), face: faces });
    Character.all.add(this);
    for (const s of ['l', 'r'] as const) this.rigX.setHand(s, held[s] ? (held[s]!.userData.handPose as HandPoseId | undefined) ?? 'griff' : 'offen', true);
    this.mixer = new AnimationMixer(this.rig);
    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.current && this.doneCb) {
        const cb = this.doneCb;
        this.doneCb = null;
        cb();
      }
    });
    this.look = look;
    this.applyVroidLook(look);
    if (this.outline) this.rig.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh && !(m.material as { transparent?: boolean }).transparent) addOutlines(m, 0.7); });
    this.mountLamp();
  }

  /** 4.9.5b: Hüft-Laterne zeigen oder ausblenden (nur Darstellung; der Editor zeigt die Figur in Unterwäsche ohne Laterne) */
  showLamp(on: boolean) {
    this.lampOff = !on;
    if (this.lamp) this.lamp.visible = on;
  }

  /** Laterne an die Hüfte hängen (Socket „legs“, Maße in Metern): außen an der Hüfte, etwa in Oberschenkelhöhe */
  private mountLamp() {
    this.lamp?.removeFromParent();
    this.lamp = null;
    glowHub.removeOwner(this);
    // Anime-Figur: an der linken Hüfte (Socket „hipLeft“ aus dem neuen Rig, gemessen an Gürtel und Mantel); Bausteinfigur: alter Hüft-Socket
    const anime = !!(this.vroid || this.hero);
    const node = anime ? this.rigX?.sockets.get('hipLeft') ?? null : this.sockets.node('legs');
    if (!node) { Character.lamped.delete(this); return; }
    this.sockets.normalize();
    const lamp = createLamp(1.25);
    if (anime) { lamp.position.set(0, 0, 0); lamp.rotation.y = Math.PI; } else lamp.position.set(-0.22, LAMP_HIP_Y, 0);
    lamp.userData.holder = this.holder;
    lamp.visible = !this.lampOff;
    node.add(lamp);
    this.lamp = lamp;
    // Lichthof an der Laterne (das Glas hängt etwa 0,25 m unter dem Aufhängepunkt)
    glowHub.add(makeEmitter('lamp', 0, 0, 0, { obj: (lamp.userData.glowAnchor as Object3D | undefined) ?? lamp, oy: lamp.userData.glowAnchor ? 0 : -0.35, size: 0.26, owner: this }));
    Character.lamped.add(this);
  }

  /** Farben der Anime-Figur aus dem Look (Haut, Haare, Kleidung, Augen) */
  private applyVroidLook(look: CharacterLook) {
    const vb = this.vroid!;
    const skinBase = new Color('#F6DCC6');
    const skin = new Color(look.skin);
    const skinTint = new Color(Math.min(1.08, skin.r / skinBase.r), Math.min(1.08, skin.g / skinBase.g), Math.min(1.08, skin.b / skinBase.b));
    const colorFor: Record<string, Color> = {
      skin: skinTint, hair: new Color(look.hairColor), brow: new Color(look.hairColor).multiplyScalar(0.8), top: new Color(look.outfitColor),
      bottom: new Color(look.pantsColor), shoes: new Color(look.shoesColor), iris: new Color(look.eyeColor), fixed: new Color(0xffffff),
      lash: new Color(look.hairColor).multiplyScalar(0.3).lerp(LASH_TONE, 0.7),
    };
    this.irises = [];
    this.glowShown = 0;
    { const rp = rigProfile(look); this.rigX?.setTraits(rp.eyes, rp.brows, rp.mouth); }
    // 4.6G.2: Haltung und Gang des Geschlechts
    this.rigX?.setFigure(isFemale(look) ? 'female' : 'male');
    this.rig.traverse((o) => {
      const m = o as SkinnedMesh;
      const i = m.userData.vroidPart as number | undefined;
      if (!m.isSkinnedMesh || i === undefined) return;
      const p = vb.parts[i];
      if (p.slot === 'iris') this.irises.push(m);
      const mat = toon({ color: colorFor[p.slot], map: p.gray ?? p.map, side: p.doubleSided ? DoubleSide : FrontSide, transparent: p.transparent, spec: p.slot === 'hair' ? 0.7 : 0, rim: p.slot === 'lash' ? 0 : p.slot === 'fixed' ? 0.4 : 1, surface: SLOT_SURFACE[p.slot] ?? 'plain', eyeUv: p.slot === 'iris' ? vb.irisUv() : undefined, hairC: p.slot === 'hair' ? vb.hairCenter() : undefined });
      mat.alphaTest = p.alphaTest || (p.transparent ? 0 : 0.5);
      // durchscheinende Gesichtsteile (Wimpern, Augenglanz) liegen übereinander: ohne Tiefenschreiben verdecken sie
      // sich nicht gegenseitig je nach Zeichenreihenfolge (wie MToon „Transparent“ ohne ZWrite)
      mat.depthWrite = !p.transparent;
      m.material = mat;
    });
    this.equipVroid(vb, look, this.custom ?? loadoutFromLook(look));
  }

  /**
   * Alles an der Figur (Kleidung, Hüte, Schmuck, Waffen) bekommt die Figuren-Fassung seines Materials:
   * Feinrelief, passender Glanz und Randlicht. Tusche-Hüllen fremder Bausteine (Waffen) fallen weg.
   */
  private stylize(root: Object3D) {
    const hulls: Object3D[] = [];
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const mat = m.material as Material & { userData: { outline?: boolean; toon?: boolean } };
      if (mat.userData?.outline) { if (!CHARACTER_INK) hulls.push(m); return; }
      if (mat.userData?.toon) m.material = toonChar(mat);
    });
    for (const h of hulls) h.removeFromParent();
  }

  /** Halterungen der Figur (Head, Chest, Legs, Feet, Hands, MainHand, OffHand) */
  sockets!: SocketRig;
  /** Was die Figur gerade trägt */
  loadout: Loadout | null = null;
  /** Von außen gesetzte Ausrüstung (statt der aus dem Aussehen abgeleiteten) */
  private custom: Loadout | null = null;
  /** Netze mit eigener Dreiecksliste (verdeckte Dreiecke entfernt): Punktdaten bleiben die der Vorlage */
  private masked: { mesh: SkinnedMesh; geo: BufferGeometry; src: BufferGeometry; index: BufferAttribute | null }[] = [];
  private garmentIndex: BufferAttribute | null = null;

  /** Ausrüstung direkt setzen, ohne das Aussehen zu ändern; null = wieder aus dem Aussehen ableiten */
  equip(loadout: Loadout | null) {
    this.custom = loadout;
    this.setLook(this.look);
  }

  /** Kleidung, Hut, Anker und Masken abnehmen und alles freigeben, was nur dieser Figur gehört */
  private undress() {
    undressHero(this.heroDress);
    for (const p of this.headgear) disposeObject(p);
    this.headgear = [];
    for (const a of this.sockets?.takeAnchors() ?? []) disposeObject(a);
    const engine = this.vroid ? maskEngine(this.vroid) : null;
    // gemeinsame Dreiecksliste der Kleidung nur einmal zurückgeben (mehrere Netze können sie teilen)
    const freed = !!engine?.release(this.garmentIndex);
    for (const g of this.garments) releaseGarment(g, g.userData.ownIndex ? true : freed);
    for (const k of ['r', 'l'] as const) { const h = this.heldSkin[k]; if (h?.parent) h.parent.remove(h); }
    this.heldSkin = { r: null, l: null };
    this.garments = [];
    this.capeU = [];
    this.garmentIndex = null;
    for (const k of this.masked) { k.mesh.geometry = k.src; releaseShared(k.geo, !!engine?.release(k.index)); }
    this.masked = [];
    this.worn = [];
    this.wornPart = null;
  }

  /** Netz bekommt eine eigene Dreiecksliste (und unter Hüten eine eigene, geteilte Lage); alle übrigen Punktdaten teilt es mit der Vorlage */
  private mask(m: SkinnedMesh, src: BufferGeometry, index: BufferAttribute | null, fromEngine: boolean, position: BufferAttribute | null = null, morphs = false) {
    const geo = new BufferGeometry();
    for (const k in src.attributes) geo.setAttribute(k, src.attributes[k]);
    if (position) geo.setAttribute('position', position);
    // 4.6G.3: Teile mit Gesichts-Morphs (Wimpern blinzeln mit) behalten ihre Morph-Ziele – sonst fiele das Netz auf ein anderes Programm
    if (morphs) { geo.morphAttributes = src.morphAttributes; geo.morphTargetsRelative = src.morphTargetsRelative; }
    geo.setIndex(index);
    geo.boundingSphere = src.boundingSphere;
    m.geometry = geo;
    this.masked.push({ mesh: m, geo, src, index: fromEngine ? index : null });
  }

  /**
   * Ausrüstung anlegen (data/equipment.ts): Hüllen aus dem Körper (Hose, Hemd, Mantel …), starre Teile auf Haut-Ankern,
   * Kopfbedeckung. Was unter deckender Kleidung liegt, wird nicht gezeichnet (bodyMask.ts).
   */
  private equipVroid(vb: VroidBase, look: CharacterLook, loadout: Loadout) {
    this.undress();
    this.loadout = loadout;
    const R = resolveLoadout(loadout);
    // 4.6G: Aura-Teilchen der Endgame-Ausrüstung (graphics/gearAura.ts liest sie je Bild)
    this.auraSpecs = R.aura;
    const engine = maskEngine(vb);
    // deckende Schichten: erzeugte Stücke und die sichtbare Kleidung der Grundfigur
    const layers: MaskLayer[] = [];
    for (const s of R.shells) {
      const cover = vb.garmentCover(s.kind, R.ctx);
      if (cover) layers.push({ key: garmentKey(s.kind, R.ctx), level: GARMENT_LEVEL[s.kind], cover });
    }
    for (const g of R.glb) {
      const cover = g.maskAs ? vb.garmentCover(g.maskAs, R.ctx) : null;
      if (g.maskAs && cover && glbModel(g.model)) layers.push({ key: `glb.${g.model}.${g.maskAs}`, level: GARMENT_LEVEL[g.maskAs], cover });
    }
    // 4.6H: die Frisur „Mehrlagig“ entsteht im Spiel um den Schädel (layeredHair.ts) und ersetzt das Haar der Grundfigur
    const hairCut = R.hairCut ? (isFemale(look) ? 'female' : 'male') : null;
    const hideHair = R.glb.some((g) => g.hidesHair && glbModel(g.model)) || !!hairCut;
    if (R.base.top) layers.push({ key: 'grund.top', level: 1, cover: vb.baseCover('top') });
    if (R.base.shoes) layers.push({ key: 'grund.shoes', level: 1, cover: vb.baseCover('shoes') });
    // Hüte aus Modellen bekommen dieselbe Haar-Ausblendung wie Helme
    const glbHat = R.glb.some((g) => g.trimsHair && glbModel(g.model));
    const hatModel = R.glb.find((g) => g.trimsHair && glbModel(g.model)) ?? null;
    // 4.6G.3: Standard-Hüte sitzen am Schädel; das Haar über dem Band wird in die Krone gedrückt, nichts abgeschnitten (keine kahle Stirn).
    // 4.6H: dieselbe Passform (0,8 cm höher, Kranz 3,5 % weiter) für die Ausrüstungshelme – Bausatz-Helme am Sitz „helm“, Helme und der Dreispitz
    // der Sets aus Modellen am Sitz, eingepasst in die innerste Fläche des Modells
    const helmKind = HELM_KINDS.includes(R.hat);
    const box = vb.skullBox();
    const body0 = vb.bodySkin(this.rig);
    let seated: HatSeat | null = null, seatKey = '';
    if (hatModel && box && body0) {
      const base = vb.hatSeat(hatModel.model === 'dreispitz' ? 'dreispitz' : 'helm');
      if (base) { seated = glbHatSeat(vb, glbModel(hatModel.model)!, body0, box, base); seatKey = `glb:${hatModel.model}`; }
    } else if (helmKind) {
      // Bausatz-Helme: Sitz „helm“, dazu die Schürze aus den Maßen des Helms (Nackenlamellen, Nackenschutz, Kapuze)
      const s0 = vb.hatSeat('helm'), sk = HELM_SKIRTS[R.hat];
      seated = s0 && sk ? { ...s0, skirt: skirtFromRings(s0, sk) } : s0;
      seatKey = seated ? `helm:${R.hat}` : '';
    }
    else if (isSeatedHat(R.hat)) { seated = vb.hatSeat(R.hat); seatKey = R.hat; }
    const cap = seated ? undefined : glbHat ? { sink: 0.13, margin: 0.012 } : CAPPED[R.hat];
    // Hüte ohne Kappe (Dreispitz, Marinemütze) ohne Schädelmessung: Haar nur stauchen, nichts abschneiden
    const hatFit = cap || seated ? null : hairSqueezeFor(R.hat);
    // 4.6G.3: unter der Augenklappe Wimpern und Lidstrich ausblenden (sie stehen bis 2 cm vor dem Auge)
    const an0 = look.eyepatch ? vb.anchors() : null;
    this.rig.traverse((o) => {
      const m = o as SkinnedMesh;
      const i = m.userData.vroidPart as number | undefined;
      if (!m.isSkinnedMesh || i === undefined) return;
      const p = vb.parts[i], src = vb.partGeo[i];
      // 4.6G.2: weitere Netze eines Teils (Morph-Gruppen, z. B. das Ohr der Gesichtshaut) haben eigene Punktdaten – nie mit der Vorlage maskieren
      const own = m.geometry === src;
      // Hose bzw. Rock der Grundfigur bleibt aus: an gebeugten Knien stach dort die Haut durch – die erzeugte Hose bewegt sich genau mit
      if (p.slot === 'bottom') { m.visible = false; return; }
      // Frisur aus einem Modell ersetzt das Haar der Grundfigur
      if (p.slot === 'hair') { m.visible = !hideHair; if (hideHair) return; }
      if (p.slot === 'top') m.visible = R.base.top;
      if (p.slot === 'shoes') m.visible = R.base.shoes;
      if (!src.index || !own) return;
      let index: BufferAttribute | null = null;
      if (p.slot === 'hair' && seated) {
        const pos = vb.hairUnderSeat(i, seated, seatKey);
        if (pos) this.mask(m, src, src.index, false, pos);
        return;
      }
      if (p.slot === 'lash' && an0?.pupilR) {
        const li = vb.lashUnderPatch(i, an0.pupilR, PATCH_RX * 1.08, PATCH_RY * 1.12);
        if (li) this.mask(m, src, li, false, null, true);
        return;
      }
      if (p.slot === 'skin' && /^Body/.test(p.name)) index = engine.indexFor({ key: 'haut', index: src.index, src: src.index.array, level: 0 }, layers);
      // Das Hemd der Grundfigur bleibt ganz: Schärpe und Halstuch liegen stellenweise unter seinem losen Saum bzw. Kragen –
      // dort ein Loch ins Hemd zu schneiden sähe falsch aus. Nur der Schuh verschwindet unter dem Stiefelschaft.
      else if (p.slot === 'shoes' && m.visible) {
        const bs = vb.baseSrc(i);
        if (bs) index = engine.indexFor({ key: `grund${i}`, index: src.index, src: bs, level: 1 }, layers);
      } else if (p.slot === 'hair' && (hatFit || (cap && (HELM_KINDS.includes(R.hat) || glbHat)))) {
        // 4.6G.2: unter aufgesetzten Hüten (Dreispitz, Marinemütze), Helmen und Kronen wird das Haar nach innen und unten gestaucht (eigene
        // Lage); Helme und Kronen schneiden zusätzlich ab, was ganz darüber liegt. Kappen aus der Frisurform (Kopftuch, Mütze …) umschließen
        // das Haar schon – dort bleibt es beim Abschneiden (sonst läge die Kopfhaut zwischen Kappe und gestauchtem Haar frei).
        const h = cap ? vb.hairUnderHat(i, cap.sink, -0.012, true) : vb.hairUnderHat(i, hatFit!.sink, hatFit!.rim, false);
        if (h.index || h.position) { this.mask(m, src, h.index ?? src.index, false, h.position); return; }
      } else if (p.slot === 'hair' && cap) index = vb.hairUnderCap(i, cap.sink, CAP_RIM_DEFAULT);
      if (index && index !== src.index) this.mask(m, src, index, p.slot !== 'hair');
    });
    const body = vb.bodySkin(this.rig);
    const set = vb.garmentSet(R.shells.map((s) => s.kind), R.ctx);
    if (body?.parent && set) {
      this.worn = R.shells.map((s) => s.kind);
      this.wornPart = set.attributes.part as BufferAttribute;
      const sd = set.userData as GarmentSetData;
      const index = engine.indexFor({ key: sd.key, index: set.index!, src: sd.src, level: sd.level }, layers);
      this.garmentIndex = index !== set.index ? index : null;
      this.addShells(body, set, index, R.shells);
    }
    if (body?.parent && R.cape) this.addCape(vb, body, R.cape, R.ctx.coat === 'lang' || this.worn.includes('kilt'));
    // 4.6G: echter Schultermantel – leere Ärmel hängen an eigenen Federketten
    const sleeves = !!(body?.parent && R.cape?.drape && vb.cloth?.sleeves);
    if (sleeves) this.addSleeves(vb, body!, R.cape!);
    // Federketten (4.6F): was die Figur trägt, schwingt; Schalenden und Schärpenbänder als eigene Bänder
    const rx = this.rigX;
    if (rx) {
      rx.setWorn('tails', this.worn.includes('mantelLang') || this.worn.includes('kilt'));
      rx.setWorn('cape', !!R.cape && !!body?.parent);
      rx.setWorn('sleeves', sleeves);
      // 4.6H: die Rückensträhnen der Frisur „Mehrlagig“ (Frau) hängen an eigenen Federketten (`mane`)
      rx.setWorn('hair', !hideHair);
      rx.setWorn('mane', hairCut === 'female');
      const scarf = R.shells.find((s) => s.kind === 'schal');
      const knot = R.rigid.find((r) => r.build === 'knoten');
      const belt = R.shells.find((s) => s.kind === 'guertel');
      rx.setWorn('scarf', !!scarf && !!body?.parent);
      rx.setWorn('sash', !!knot && !!body?.parent);
      if (body?.parent && scarf) this.addRibbon(vb, body, 'scarf', scarf.color, scarf.spec.finish);
      if (body?.parent && knot) this.addRibbon(vb, body, 'sash', knot.color ?? belt?.color ?? '#A8322A', belt?.spec.finish ?? 'stoff');
    }
    // Modelle aus Blender: Stiefel, Hose, Gehrock (am Körper) und Hut, Frisur (an einem Knochen)
    if (body?.parent) for (const g of R.glb) {
      const model = glbModel(g.model);
      if (!model) continue;
      // Frisur unter einem Hut aus einem Modell: Haare über dem Hutrand (Höhe 1,668 der männlichen Vorlage) weglassen
      const headFit = g.mode === 'bone' ? { box: vb.skullBox(), seat: g.hidesHair && seated ? seated : null, seatKey, relax: !!g.trimsHair } : null;
      for (const m of buildSkinned(vb, model, g.mode, g.bone, body, g.look, g.hidesHair && glbHat && !seated ? 1.668 : undefined, headFit)) {
        m.userData.parts = [];
        // fürs Prüfwerkzeug (audit.ts): Name und Ebene des Modells; Hüte und Frisuren (an einem Knochen) liegen ganz außen
        m.userData.glbModel = g.model;
        // Hosen liegen über dem Hemd (Hemd in die Hose gesteckt)
        m.userData.glbLevel = g.maskAs === 'hose' ? 3 : g.maskAs ? GARMENT_LEVEL[g.maskAs] : g.mode === 'bone' ? 9 : 2;
        m.name = `glb:${g.model}/${m.userData.glbRole}`;
        body.parent.add(m);
        this.garments.push(m);
      }
    }
    // 4.6H: Frisur „Mehrlagig“ – im selben Material wie die Grundfrisur (gleiche Instanz, gleiches Programm), unter Hut und Helm in die Krone gedrückt
    if (body?.parent && hairCut) {
      const geoSrc = vb.layeredHair(hairCut, seated, seated ? seatKey : '');
      let hairMat: Material | null = null;
      this.rig.traverse((o) => { const m = o as SkinnedMesh; if (!hairMat && m.isSkinnedMesh && vb.parts[m.userData.vroidPart as number]?.slot === 'hair') hairMat = m.material as Material; });
      if (geoSrc && hairMat) {
        const geo = new BufferGeometry();
        for (const name of Object.keys(geoSrc.attributes)) geo.setAttribute(name, geoSrc.attributes[name]);
        geo.setIndex(geoSrc.index);
        geo.boundingSphere = geoSrc.boundingSphere;
        const m = new SkinnedMesh(geo, hairMat);
        m.bind(body.skeleton, body.bindMatrix);
        m.castShadow = true;
        m.receiveShadow = true;
        m.userData.parts = [];
        m.userData.glbModel = 'frisur_mehrlagig';
        m.userData.glbLevel = 9;
        m.userData.ownIndex = false;
        m.userData.layeredHair = hairCut;
        m.name = `frisur:mehrlagig/${hairCut}`;
        body.parent.add(m);
        this.garments.push(m);
      }
    }
    // Waffen aus Modellen: ersetzen den Säbel (rechts) und füllen die freie Linke mit dem Dolch (siehe hold)
    this.heldSkin = { r: null, l: null };
    for (const h of R.held) {
      const model = glbModel(h.model);
      if (model) this.heldSkin[h.hand] = buildHeld(model, h.look);
    }
    // starre Kleinteile auf Haut-Ankern: sie bewegen sich mit dem Stoff unter ihnen
    if (body) for (const r of R.rigid) {
      if (SHOULDERS[r.build]) {
        // Schulterpanzer aus dem Bausatz: Rahmen x nach außen, y oben, z vorn (die Brust-Knochen schauen nach −Z)
        const over = (['mantelLang', 'mantelKurz', 'jacke', 'uniform', 'weste', 'tunika', 'ringel', 'hemd'] as GarmentKind[]).find((k) => this.worn.includes(k)) ?? null;
        for (const s of vb.shoulderAnchors(R.ctx, over) ?? []) {
          const piece = SHOULDERS[r.build](r.color, r.color2);
          const wrap = new Group();
          wrap.position.copy(s.pos);
          wrap.scale.set(s.pos.x < 0 ? -1 : 1, 1, -1);
          wrap.add(piece);
          this.sockets.skinAnchor(body.skeleton, s.pin, 'J_Bip_C_Chest')?.add(wrap);
        }
      } else if (BELT_KINDS.includes(r.build)) {
        const b = vb.beltAnchors(R.ctx);
        if (!b) continue;
        const wrap = new Group();
        wrap.rotation.y = Math.PI;
        wrap.add(buildBeltExtras(r.build, r.color, r.color2));
        this.sockets.skinAnchor(body.skeleton, b.bucklePin, 'J_Bip_C_Hips')?.add(wrap);
      } else if (r.build === 'knoepfe') {
        // 4.6G: Knopfleiste auf dem äußersten Oberteil (Mantel > Rock/Jacke > Weste), jeder Knopf auf dem Stoff darunter verankert
        const over = (['mantelLang', 'mantelKurz', 'uniform', 'jacke', 'weste'] as GarmentKind[]).find((k) => this.worn.includes(k)) ?? null;
        if (!over) continue;
        for (const s of vb.buttonAnchors(R.ctx, over) ?? []) this.sockets.skinAnchor(body.skeleton, s.pin, 'J_Bip_C_Chest')?.add(buildButton(s.pos, r.color));
      } else if (r.build === 'schulterstuecke' || r.build === 'schulterplatten') {
        // gemessen am äußersten Stück über der Schulter
        const over = (['mantelLang', 'mantelKurz', 'jacke', 'uniform', 'weste', 'tunika', 'ringel', 'hemd'] as GarmentKind[]).find((k) => this.worn.includes(k)) ?? null;
        for (const s of vb.shoulderAnchors(R.ctx, over) ?? []) {
          this.sockets.skinAnchor(body.skeleton, s.pin, 'J_Bip_C_Chest')?.add(r.build === 'schulterstuecke' ? buildEpaulette(s.pos, this.outline) : buildPauldron(s.pos, r.color, this.outline));
        }
      } else {
        const b = vb.beltAnchors(R.ctx);
        if (!b) continue;
        const knot = r.build === 'knoten';
        this.sockets.skinAnchor(body.skeleton, knot ? b.knotPin : b.bucklePin, 'J_Bip_C_Hips')?.add(knot ? buildKnot(r.color, b.knot, this.outline) : buildBuckle(b.buckle, this.outline));
      }
    }
    // Kopf: Hut, Schmuck, Bart und Narbe (gemessene Anker statt geschätzter Abstände)
    const head = this.sockets.bone('head');
    // Brille aus der Ausrüstung (4.6G: eigene Kategorie, auch zusammen mit einem Hut)
    const hatLook: CharacterLook = { ...look, hat: R.hat, hatColor: R.hatColor ?? loadout.colors.hat, hatAccent: R.hatAccent ?? undefined, glasses: R.glasses?.kind ?? 'keine' };
    const eyewear = hatLook.glasses !== 'keine' || look.eyepatch;
    const face = {
      beard: look.beard !== 'keiner' && !isFemale(look) ? vb.beard(look.beard) : null, scar: look.scar ? vb.scarPlacement() : null, cap: (sink: number, margin: number) => vb.capShell(sink, margin),
      field: eyewear ? vb.faceField() : null,
      // 4.6G.3: vorderste Gesichtsfläche vor den Augen (Brillen-Ebene) und Sitz der Standard-Hüte am Schädel
      front: (x: number, y: number, R: number, solid: boolean) => vb.eyeFront(x, y, R, solid),
      hatSeat: seated,
    };
    if (head) this.headgear = attachHeadgear(head, this.rig.getObjectByName('J_Adj_L_FaceEye') ?? null, this.rig.getObjectByName('J_Adj_R_FaceEye') ?? null, hatLook, this.outline, vb.hairFit, vb.anchors(), face, this.rigX?.sockets ?? null);
    const h = Math.min(1.1, Math.max(0.9, look.height));
    const base = vb.template.scale.x;
    // Statur über die Glieder (4.6F) statt die ganze Figur in die Breite zu ziehen (das machte auch den Kopf breiter)
    this.rig.scale.set(base * h, base * h, base * h);
    this.rigX?.setBuild(this.buildOverride ?? rigProfile(look).build);
    this.sockets.normalize();
    this.fitCull();
    this.stylize(this.holder);
  }

  /**
   * Hüllen als Netze je Oberfläche (Stoff, Leder, Stahl, Gold …): jede Gruppe bekommt ihr eigenes Material, alle teilen Lage,
   * Gewichte und Randabstand. Farben, Borten und Muster sind Attribute je Punkt und Figur.
   */
  private addShells(body: SkinnedMesh, set: BufferGeometry, index: BufferAttribute, shells: ResolvedLoadout['shells']) {
    const part = set.attributes.part as BufferAttribute;
    const n = part.count;
    const fin = shells.map((s) => s.spec.finish);
    const trimmed = shells.map((s) => !!(s.spec.trim || s.spec.pattern));
    const anyTrim = trimmed.some(Boolean);
    const col = new Float32Array(n * 3);
    const trimC = anyTrim ? new Float32Array(n * 3) : null, patC = anyTrim ? new Float32Array(n * 3) : null, gset = anyTrim ? new Float32Array(n * 4) : null;
    const cols = shells.map((s) => new Color(s.color));
    const tcols = shells.map((s) => new Color(s.spec.trim ?? s.spec.patColor));
    const pcols = shells.map((s) => new Color(s.spec.patColor));
    for (let i = 0; i < n; i++) {
      const k = part.getX(i);
      cols[k].toArray(col, i * 3);
      if (anyTrim) {
        tcols[k].toArray(trimC!, i * 3); pcols[k].toArray(patC!, i * 3);
        const sp = shells[k].spec;
        gset![i * 4] = sp.pattern; gset![i * 4 + 1] = sp.patSize; gset![i * 4 + 2] = sp.trimW; gset![i * 4 + 3] = sp.trimStyle;
      }
    }
    const own: BufferAttribute[] = [new BufferAttribute(col, 3)];
    if (anyTrim) own.push(new BufferAttribute(trimC!, 3), new BufferAttribute(patC!, 3), new BufferAttribute(gset!, 4));
    // Dreiecke je Oberfläche sortieren (nur nötig, wenn mehrere vorkommen)
    const kinds = [...new Set(fin)];
    const lists = new Map<string, number[]>();
    if (kinds.length > 1) {
      const idx = index;
      for (let t = 0; t < idx.count; t += 3) {
        const f = fin[part.getX(idx.getX(t))];
        const l = lists.get(f);
        if (l) l.push(idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)); else lists.set(f, [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]);
      }
    }
    const scale = Math.max(1e-4, body.getWorldScale(new V3()).y);
    for (const f of kinds) {
      const ids = shells.map((_, i) => i).filter((i) => fin[i] === f);
      const needTrim = ids.some((i) => trimmed[i]);
      const hasRingel = ids.some((i) => shells[i].kind === 'ringel');
      const geo = new BufferGeometry();
      for (const name of ['position', 'normal', 'skinIndex', 'skinWeight'] as const) geo.setAttribute(name, set.attributes[name]);
      geo.setAttribute('color', own[0]);
      if (needTrim) {
        geo.setAttribute('rimD', set.attributes.rimD);
        geo.setAttribute('trimC', own[1]); geo.setAttribute('patC', own[2]); geo.setAttribute('gset', own[3]);
      }
      // Streifen des Ringelhemds zeichnet der Shader (Höhe im Körpermodell; 3,5 cm in Weltmaß)
      if (set.attributes.stripe && hasRingel) geo.setAttribute('stripe', set.attributes.stripe);
      // Mantelschöße und Kilt (4.4B): Gewicht je Punkt von der Hüfte (0) bis zum Knie (1) – sie wehen im Shader mit Lauf und Wind
      const tails = ids.some((i) => shells[i].kind === 'mantelLang' || shells[i].kind === 'kilt') ? this.tailWeights(body, set, part, shells, ids) : null;
      if (tails) geo.setAttribute('tailK', tails);
      // Mantelschöße und Rocksaum hängen an den Federketten (4.6F): Gewichte einmal je Kleidungs-Satz, geteilt
      const cs = this.chainSkinOf(set, part, shells);
      if (cs) { geo.setAttribute('skinIndex', cs.skinIndex); geo.setAttribute('skinWeight', cs.skinWeight); }
      let own_ = false;
      if (kinds.length > 1) {
        const l = lists.get(f)!;
        geo.setIndex(new BufferAttribute(set.attributes.position.count > 65535 ? Uint32Array.from(l) : Uint16Array.from(l), 1));
        own_ = true;
      } else geo.setIndex(index);
      geo.boundingSphere = set.boundingSphere;
      const mat = finishMat(f as Finish, '#ffffff', { vertexColors: true, rim: 0.8, trim: needTrim, ringel: hasRingel ? 0.035 / scale : 0, unique: !!tails });
      if (tails) this.flutter(mat, 'tailK', TAIL_GLSL, '-tail');
      // kleine Tiefenverschiebung: am Saumrand liegt die untere Schicht noch darunter – ihre letzten Millimeter stechen nicht durch
      mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -2;
      const m = new SkinnedMesh(geo, mat);
      m.bind(body.skeleton, body.bindMatrix);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.ownIndex = own_;
      m.userData.parts = ids;
      body.parent!.add(m);
      // wehende Schöße: keine Tusche-Hülle (sie folgte dem Wind nicht)
      if (this.outline && !tails) addOutlines(m, 0.7);
      this.garments.push(m);
    }
  }

  /** Ketten-Gewichte eines Kleidungs-Satzes (nur wenn er Mantelschöße oder einen Rock enthält); geteilt über den Satz */
  private chainSkinOf(set: BufferGeometry, part: BufferAttribute, shells: ResolvedLoadout['shells']) {
    const lay = this.vroid?.cloth;
    if (!lay) return null;
    const kinds = shells.map((s) => s.kind);
    if (!kinds.includes('mantelLang') && !kinds.includes('kilt')) return null;
    const ud = set.userData as GarmentSetData & { chainSkin?: ReturnType<typeof chainSkin>; chainKey?: string };
    const key = kinds.join(',');
    if (ud.chainKey !== key) {
      ud.chainSkin = chainSkin(lay, 'tails', set, (i) => { const k = kinds[part.getX(i)]; return k === 'mantelLang' ? CHAIN_SHARE.mantelLang : k === 'kilt' ? CHAIN_SHARE.kilt : 0; });
      ud.chainKey = key;
    }
    return ud.chainSkin ?? null;
  }

  /** Schalenden bzw. Schärpenbänder: Bänder an den Federketten, Farbe und Oberfläche der Figur */
  private addRibbon(vb: VroidBase, body: SkinnedMesh, kind: 'scarf' | 'sash', color: string, finish: Finish) {
    const rg = vb.cloth?.ribbons[kind];
    if (!rg) return;
    const src = rg.geo;
    const geo = new BufferGeometry();
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight'] as const) geo.setAttribute(name, src.attributes[name]);
    geo.setIndex(src.index);
    geo.boundingSphere = src.boundingSphere;
    const n = src.attributes.position.count, col = new Float32Array(n * 3), c = new Color(color);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    geo.setAttribute('color', new BufferAttribute(col, 3));
    const mat = finishMat(finish, '#ffffff', { vertexColors: true, rim: 0.8 });
    const m = new SkinnedMesh(geo, mat);
    m.bind(body.skeleton, body.bindMatrix);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.ownIndex = false;
    m.userData.parts = [];
    m.name = `band:${kind}`;
    body.parent!.add(m);
    this.garments.push(m);
  }

  /** Gewicht der Mantelschöße je Punkt (nur Teile der Arten mantelLang/kilt): 0 an der Hüfte, 1 ab dem Knie, im Raum des Körpermodells */
  private tailWeights(body: SkinnedMesh, set: BufferGeometry, part: BufferAttribute, shells: ResolvedLoadout['shells'], ids: number[]): BufferAttribute | null {
    const bones = body.skeleton.bones;
    const bindY = (re: RegExp) => {
      const i = bones.findIndex((b) => re.test(b.name));
      if (i < 0) return null;
      return new Matrix4().copy(body.skeleton.boneInverses[i]).invert().elements[13];
    };
    const hipsY = bindY(/J_Bip_C_Hips$/), kneeY = bindY(/J_Bip_L_LowerLeg$/);
    if (hipsY === null || kneeY === null || hipsY - kneeY < 0.05) return null;
    const pos = set.attributes.position as BufferAttribute;
    const n = pos.count;
    const out = new Float32Array(n);
    const want = new Set(ids.filter((i) => shells[i].kind === 'mantelLang' || shells[i].kind === 'kilt'));
    let any = false;
    for (let i = 0; i < n; i++) {
      if (!want.has(part.getX(i))) continue;
      const t = Math.min(1, Math.max(0, (hipsY - 0.04 - pos.getY(i)) / (hipsY - 0.04 - kneeY)));
      out[i] = t * t * (3 - 2 * t);
      if (out[i] > 0) any = true;
    }
    return any ? new BufferAttribute(out, 1) : null;
  }

  /** Wind und Schwung für Umhang und Mantelschöße: eigener Wert je Figur (`uCape`, siehe updateCape), Code nach dem Skinning */
  private flutter(mat: Material, attr: string, glsl: string, key: string) {
    const U = { value: new Vector4(0, 0, 0.006, 0) };
    extendToon(mat, key, (sh) => {
      sh.uniforms.uCape = U;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float ${attr};\nuniform vec4 uCape;`)
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n' + glsl);
    });
    this.capeU.push(U);
  }

  /**
   * 4.6G: leere Ärmel des Schultermantels – Röhren an den Ketten `sleeves` (Form und Gewichte von der Grundfigur, geteilt), Farbe, Oberfläche
   * und Borte am Aufschlag wie der Mantel; die Innenkappe am Aufschlag ist dunkel (leerer Ärmel). Gleiches Programm wie die übrige Kleidung.
   */
  private addSleeves(vb: VroidBase, body: SkinnedMesh, c: NonNullable<ResolvedLoadout['cape']>) {
    const sg = vb.cloth?.sleeves;
    if (!sg) return;
    const src = sg.geo, n = src.attributes.position.count;
    const geo = new BufferGeometry();
    // Lage, Gewichte und Saum-Abstand sind geteilt (releaseGarment nimmt sie vor dem Freigeben ab)
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', 'rimD'] as const) geo.setAttribute(name, src.attributes[name]);
    geo.setIndex(src.index);
    geo.boundingSphere = src.boundingSphere;
    const col = new Float32Array(n * 3), trimC = new Float32Array(n * 3), patC = new Float32Array(n * 3), gset = new Float32Array(n * 4);
    const base = new Color(c.color), dark = base.clone().multiplyScalar(0.22), tc = new Color(c.spec.trim ?? c.spec.patColor), pc = new Color(c.spec.patColor);
    for (let i = 0; i < n; i++) {
      (i >= sg.capFrom ? dark : base).toArray(col, i * 3); tc.toArray(trimC, i * 3); pc.toArray(patC, i * 3);
      // Muster nur auf dem Stoff, Borte am Aufschlag (rimD = Abstand zum Aufschlag)
      gset[i * 4] = i >= sg.capFrom ? 0 : c.spec.pattern; gset[i * 4 + 1] = c.spec.patSize; gset[i * 4 + 2] = c.spec.trimW; gset[i * 4 + 3] = c.spec.trimStyle;
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    geo.setAttribute('trimC', new BufferAttribute(trimC, 3));
    geo.setAttribute('patC', new BufferAttribute(patC, 3));
    geo.setAttribute('gset', new BufferAttribute(gset, 4));
    const mat = finishMat(c.spec.finish, '#ffffff', { vertexColors: true, rim: 0.8, trim: true });
    const m = new SkinnedMesh(geo, mat);
    m.bind(body.skeleton, body.bindMatrix);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.ownIndex = false;
    m.userData.parts = [];
    m.userData.socket = 'shouldersCoat';
    m.name = 'band:sleeves';
    body.parent!.add(m);
    this.garments.push(m);
  }

  /** Umhang als eigenes Netz am Skelett (Form und Gewichte kommen von der Grundfigur, Farbe und Borte von der Figur) */
  private addCape(vb: VroidBase, body: SkinnedMesh, c: NonNullable<ResolvedLoadout['cape']>, overCoat = false) {
    const g0 = vb.cape(c.len, overCoat, !!c.drape, c.cut ?? 'glatt');
    if (!g0) return;
    const n = g0.attributes.position.count;
    const geo = new BufferGeometry();
    for (const name of ['position', 'normal', 'skinIndex', 'skinWeight', 'rimD', 'capeK'] as const) geo.setAttribute(name, g0.attributes[name]);
    // Umhang an den Federketten (4.6F): Gewichte einmal je Umhang-Form, geteilt
    const lay = vb.cloth;
    if (lay) {
      const ud = g0.userData as { chainSkin?: ReturnType<typeof chainSkin> };
      if (ud.chainSkin === undefined) ud.chainSkin = chainSkin(lay, 'cape', g0, () => CHAIN_SHARE.cape);
      if (ud.chainSkin) { geo.setAttribute('skinIndex', ud.chainSkin.skinIndex); geo.setAttribute('skinWeight', ud.chainSkin.skinWeight); }
    }
    geo.setIndex(g0.index);
    geo.boundingSphere = g0.boundingSphere;
    const col = new Float32Array(n * 3), trimC = new Float32Array(n * 3), patC = new Float32Array(n * 3), gset = new Float32Array(n * 4);
    const base = new Color(c.color), tc = new Color(c.spec.trim ?? c.spec.patColor), pc = new Color(c.spec.patColor);
    for (let i = 0; i < n; i++) {
      base.toArray(col, i * 3); tc.toArray(trimC, i * 3); pc.toArray(patC, i * 3);
      gset[i * 4] = c.spec.pattern; gset[i * 4 + 1] = c.spec.patSize; gset[i * 4 + 2] = c.spec.trimW; gset[i * 4 + 3] = c.spec.trimStyle;
    }
    geo.setAttribute('color', new BufferAttribute(col, 3));
    geo.setAttribute('trimC', new BufferAttribute(trimC, 3));
    geo.setAttribute('patC', new BufferAttribute(patC, 3));
    geo.setAttribute('gset', new BufferAttribute(gset, 4));
    // eigenes Material je Umhang: Wehen und Schwingen laufen über Werte, die diese Figur setzt (siehe update); der Zusatz überlebt die
    // Effekt-Kopien (extendToon), sonst hörte der Umhang nach dem ersten Treffer auf zu wehen
    const mat = finishMat(c.spec.finish, '#ffffff', { vertexColors: true, rim: 0.8, trim: true, unique: true }) as MeshToonMaterial;
    this.flutter(mat, 'capeK', CAPE_GLSL, '-cape');
    const m = new SkinnedMesh(geo, mat);
    m.bind(body.skeleton, body.bindMatrix);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.ownIndex = false;
    m.userData.parts = [];
    body.parent!.add(m);
    this.garments.push(m);
  }

  /** Umhang-Schwingung: gemessen an der Bewegung der Hüfte (m/s), geglättet */
  private capeU: { value: Vector4 }[] = [];
  private capeT = 0;
  private capeFlow = 0;
  private capeLast = new Vector3();
  private capeHas = false;
  private updateCape(dt: number) {
    if (!this.capeU.length || dt <= 0) return;
    this.capeT += dt;
    const hp = this.bones.hips.getWorldPosition(tmpA);
    const sp = this.capeHas ? Math.min(8, Math.hypot(hp.x - this.capeLast.x, hp.z - this.capeLast.z) / dt) : 0;
    this.capeLast.copy(hp);
    this.capeHas = true;
    this.capeFlow += (Math.min(1, sp / 4) - this.capeFlow) * Math.min(1, dt * 5);
    const f = this.capeFlow;
    // Schwung und Wind kommen seit 4.6F aus den Federketten; der Shader legt nur noch feine Wellen im Stoff darüber
    const chained = !!this.vroid?.cloth;
    if (chained) for (const u of this.capeU) u.value.set(0, 0, 0.003 + f * 0.007, this.capeT * (1.3 + f * 3));
    else for (const u of this.capeU) u.value.set(0.015 + f * 0.17, Math.sin(this.capeT * 1.1) * 0.01 * (1 - f * 0.5), 0.005 + f * 0.022, this.capeT * (1.3 + f * 3));
  }

  /** Hüllkugel aller Netze der Figur: folgt der Hüfte (siehe CULL_RADIUS) */
  private cull = new Sphere();
  /** Raum des Hüft-Elternknotens → Raum der Netze (beides bewegt sich nicht gegeneinander) */
  private cullM = new Matrix4();
  private cullOn = false;

  /** Alle Netze der Figur teilen sich eine Hüllkugel, die bei jedem Schritt der Hüfte nachgeführt wird */
  private fitCull() {
    const hips = this.bones.hips;
    this.cullOn = false;
    if (!hips?.parent) return;
    this.holder.updateMatrixWorld(true);
    let first: SkinnedMesh | null = null;
    this.rig.traverse((o) => {
      const m = o as SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      // die Netze der Figur liegen alle im selben Raum; ein abweichendes bleibt sicherheitshalber immer sichtbar
      if (!first) first = m;
      else if (!m.matrixWorld.equals((first as SkinnedMesh).matrixWorld)) { m.frustumCulled = false; return; }
      m.boundingSphere = this.cull;
      m.frustumCulled = true;
    });
    const ref = first as SkinnedMesh | null;
    if (!ref) return;
    this.cullM.copy(ref.matrixWorld).invert().multiply(hips.parent.matrixWorld);
    this.holder.getWorldScale(tmpA);
    ref.getWorldScale(tmpB);
    this.cull.radius = (CULL_RADIUS * Math.min(1.1, Math.max(0.9, this.look.height)) * Math.max(tmpA.x, tmpA.y, tmpA.z)) / Math.max(1e-4, Math.min(tmpB.x, tmpB.y, tmpB.z));
    this.cullOn = true;
    this.syncCull();
  }

  /** Hüllkugel auf die Hüfte setzen (nach jedem Animationsschritt; ohne neue Objekte) */
  syncCull() {
    if (this.cullOn) this.cull.center.copy(this.bones.hips.position).applyMatrix4(this.cullM);
  }

  private worn: GarmentKind[] = [];
  /** Mantel, Jacke oder Uniformrock über den Armen (entspannte Arme halten etwas Abstand) */
  private get coatOn() { return this.worn.includes('mantelLang') || this.worn.includes('mantelKurz') || this.worn.includes('jacke') || this.worn.includes('uniform'); }
  private wornPart: BufferAttribute | null = null;

  /** Für das Prüfwerkzeug (audit.ts): alle gezeichneten Schichten von innen nach außen */
  auditLayers(): AuditLayer[] {
    // Frisuren mit freigegebenen CPU-Kopien (heroKit `freeAfterUpload`) haben keine lesbaren Eckpunkte mehr
    if (this.hero) return this.heroDress.meshes.filter((m) => !m.geometry.userData.cpuFree).map((m, i) => ({ name: `hero${i}`, level: i === 0 ? 0 : 1, mesh: m }));
    const vb = this.vroid;
    if (!vb) return [];
    const out: AuditLayer[] = [];
    this.rig.traverse((o) => {
      const m = o as SkinnedMesh;
      const i = m.userData.vroidPart as number | undefined;
      if (!m.isSkinnedMesh || i === undefined || !m.visible) return;
      const p = vb.parts[i];
      if (p.slot === 'skin' && /^Body/.test(p.name)) out.push({ name: 'haut', level: 0, mesh: m });
      else if (p.slot === 'top') out.push({ name: 'grundhemd', level: 1, mesh: m });
      else if (p.slot === 'shoes') out.push({ name: 'grundschuhe', level: 1, mesh: m });
    });
    if (this.wornPart) for (const g of this.garments) for (const id of (g.userData.parts as number[]) ?? []) out.push({ name: this.worn[id], level: GARMENT_LEVEL[this.worn[id]], mesh: g, part: { attr: this.wornPart, id } });
    // Modelle aus Blender: je Rolle eine Schicht
    for (const g of this.garments) if (g.userData.glbModel) out.push({ name: g.name, level: g.userData.glbLevel as number, mesh: g });
    // Reihenfolge innen → außen
    out.sort((a, b) => a.level - b.level);
    return out;
  }

  /** Aussehen ändern (baut die Figur neu) */
  setLook(look: CharacterLook) {
    const hadFx = this.fxReady;
    if (hadFx) this.dropFx();
    this.look = look;
    if (hadFx) queueMicrotask(() => this.enableFx());
    // 4.9.5: Hero-Figuren (Geschlechtswechsel baut das Skelett neu)
    if (this.hero) {
      const hb = heroBaseFor(look);
      if (hb !== this.hero) { this.initHero(hb, look); this.play('idle', { fade: 0.01 }); }
      else this.applyHeroLook(look);
      return;
    }
    if (this.assets.vroid) {
      const vb = isFemale(look) ? this.assets.vroid.female : this.assets.vroid.male;
      if (vb !== this.vroid) { this.initVroid(vb, look); this.play('idle', { fade: 0.01 }); }
      else this.applyVroidLook(look);
    }
  }

  /**
   * 4.9.6b: Name der wirklich gespielten Animation – trägt die Figur Mocap (`mocapOn`, nur die Spielfigur im Spiel), werden KayKit-Namen
   * über `MOCAP_ALIAS` und `mc:`-Namen auf die Clips des Bündels umgelenkt; fehlt das Bündel, bleibt KayKit.
   */
  private resolveClip(name: string): string {
    if (!this.mocapOn) return name;
    const mc = this.hero?.mocap;
    if (!mc) return name;
    const id = isMc(name) ? mcId(name) : MOCAP_ALIAS[name];
    return id && mc.has(mcName(id)) ? mcName(id) : name;
  }

  private action(name: string): AnimationAction | null {
    name = this.resolveClip(name);
    let a = this.actions.get(name);
    if (!a) {
      const clip = isMc(name) ? this.hero?.mocap?.get(name) ?? null : this.hero ? this.hero.clip(name) : this.vroid ? this.vroid.clip(name) : this.assets.clips.get(name);
      if (!clip) return null;
      a = this.mixer.clipAction(clip);
      this.actions.set(name, a);
    }
    return a;
  }

  /** Eigener Geh-Clip dieser Figur (Bewohner schlendern mit `Walking_B`: ruhiger Gang, passt zu 1 bis 1,6 m/s) */
  walkVariant: string | null = null;

  /** Eine Spielaktion abspielen (siehe data/animations.ts) */
  play(role: AnimRole, opts: PlayOptions = {}) {
    const r = ROLES[role] as ClipRef;
    return this.playClip(role === 'walk' && this.walkVariant ? this.walkVariant : r.clip, { loop: r.loop, speed: r.speed, ...opts });
  }

  playClip(name: string, opts: PlayOptions = {}): AnimationAction | null {
    const a = this.action(name);
    // 4.9.5: Animationen kommen erst nach dem Hauptmenü – der letzte Wunsch startet dann (heroLoaded)
    if (!a) { if (this.hero && !this.hero.ready) this.pendingClip = { name, opts }; return null; }
    // 4.9.6b: Lauf-Clip → Lauf-Clip unter Mocap: die Stufe wählt setLocoSpeed nach dem Tempo (kein Hin und Her an den Schwellen der Aufrufer)
    if (!isMc(name) && this.current && this.current !== a && opts.loop !== false && MOCAP_LOCO.has(a.getClip().name) && MOCAP_LOCO.has(this.current.getClip().name)) {
      this.currentName = name;
      return this.current;
    }
    const fade = opts.fade ?? 0.18;
    const speed = opts.speed ?? 1;
    const loop = opts.loop ?? true;
    if (a === this.current && !opts.restart) {
      a.timeScale = speed;
      return a;
    }
    a.reset();
    a.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Infinity : 1);
    a.clampWhenFinished = !loop;
    a.timeScale = speed;
    a.enabled = true;
    a.setEffectiveWeight(1);
    // Gehen ↔ Rennen: Schrittphase übernehmen, damit beim Überblenden nicht plötzlich das andere Bein vorn ist
    const key = a.getClip().name;
    if (this.current && this.current !== a && loop && ((LOCO_CLIPS.has(name) && LOCO_CLIPS.has(this.currentName)) || (MOCAP_LOCO.has(key) && MOCAP_LOCO.has(this.current.getClip().name)))) {
      const cur = this.current;
      a.time = ((cur.time / cur.getClip().duration) % 1) * a.getClip().duration;
    }
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    else a.fadeIn(fade);
    a.play();
    this.current = a;
    this.currentName = name;
    this.doneCb = opts.onDone ?? null;
    this.winEnd = -1;
    this.mcNote(a);
    return a;
  }

  // ---------- 4.9.6b: Motion-Capture der Spielfigur ----------

  /** Mocap-Clips statt KayKit (nur die Spielfigur im Spiel; Editor, Vorschau und NPCs bleiben bei KayKit und den C2.5-Posen) */
  mocapOn = false;
  /** Gerade gespielter Mocap-Clip (null = KayKit) */
  mcCur: MocapId | null = null;
  /** Schritt-Ereignis eines Mocap-Lauf-Clips (frame-genau am Fußaufsatz); ohne Abnehmer spielt die Figur den Schritt selbst */
  onMocapStep: ((foot: 'L' | 'R', speed: number) => void) | null = null;
  /** 4.9.6c: Zähler der Fußaufsätze (Mocap frame-genau, sonst nach Schrittweite) und Tempo dabei (m/s) – Schritt-Impuls der Kamera */
  stepCount = 0;
  stepSpeed = 0;
  /** Fenster-Wiedergabe: Clip-Zeit (s), an der der Clip anhält (−1 = keine) */
  private winEnd = -1;
  private winHold = true;
  private readonly stepOut: ('L' | 'R')[] = [];
  /** Bein-Schicht unter einem Angriff (Lauf-Clip, nur Beine) */
  private legAct: AnimationAction | null = null;
  private legK = 0;
  private legWant = 0;
  private legSpeed = 0;
  /** Weibliche Grundfigur (Schritt-Marken und Tempo je Grundfigur) */
  get female() { return isFemale(this.look); }

  /** Mocap an/aus; ein laufender Clip wird umgehend auf die andere Quelle gelegt */
  setMocap(on: boolean) {
    if (on === this.mocapOn) return;
    this.mocapOn = on;
    if (!on) this.dropLegs();
    const n = this.currentName;
    if (n && this.current && this.current.loop !== LoopOnce) this.playClip(isMc(n) ? 'Idle_A' : n, { fade: 0.2, restart: true });
  }

  /** Ist das Mocap-Bündel für diese Figur da? */
  get mocapReady() { return this.mocapOn && !!this.hero?.mocap?.size; }

  private mcNote(a: AnimationAction) {
    const n = a.getClip().name;
    this.mcCur = isMc(n) ? mcId(n) : null;
  }

  /**
   * Ausschnitt eines Mocap-Clips (Anteile w0 … w1) in `dur` Sekunden spielen; am Ende hält der Clip (hold) oder meldet `onDone`.
   * null = kein Mocap (dann spielt der Aufrufer seinen KayKit-Clip).
   */
  playWindow(id: MocapId, w0: number, w1: number, dur: number, opts: { fade?: number; hold?: boolean; onDone?: () => void } = {}): AnimationAction | null {
    if (!this.mocapReady) return null;
    const name = mcName(id);
    if (!this.hero!.mocap!.has(name)) return null;
    const a = this.playClip(name, { loop: false, fade: opts.fade ?? 0.12, restart: true, onDone: opts.onDone });
    if (!a) return null;
    const d = a.getClip().duration;
    a.time = w0 * d;
    a.timeScale = Math.max(0.05, ((w1 - w0) * d) / Math.max(0.05, dur));
    this.winEnd = w1 * d;
    this.winHold = opts.hold ?? true;
    return a;
  }

  /** Bein-Schicht: unter einem Ganzkörper-Angriff laufen die Beine im Lauf-Clip weiter (mps = Tempo, 0 = aus) */
  setLegLoco(mps: number) {
    this.legWant = this.mocapReady && mps > MOCAP_TUNING.upperFrom ? 1 : 0;
    if (this.legWant) this.legSpeed = mps;
  }

  private stepLegs(dt: number) {
    if (!this.legWant && !this.legAct) return;
    const k = this.legK + (this.legWant - this.legK) * Math.min(1, dt * 10);
    this.legK = this.legWant ? k : k < 0.02 ? 0 : k;
    if (!this.legAct && this.legWant) {
      const id = mocapLocoFor(this.legSpeed, '03_jog', this.gait(LOCO_GAIT));
      const src = this.hero?.mocap?.get(mcName(id));
      if (!src) return;
      const a = this.mixer.clipAction(legsOnly(src));
      a.reset(); a.setLoop(LoopRepeat, Infinity); a.enabled = true; a.play();
      // Schrittphase des zuletzt gelaufenen Clips übernehmen
      const cur = this.legPhaseSrc;
      if (cur) a.time = ((cur.time / cur.getClip().duration) % 1) * a.getClip().duration;
      this.legAct = a;
    }
    const a = this.legAct;
    if (!a) return;
    if (this.legK <= 0) { this.dropLegs(); return; }
    a.setEffectiveWeight(MOCAP_TUNING.legWeight * this.legK);
    const id = mcId(a.getClip().name.replace('#beine', '')) ?? '03_jog';
    a.timeScale = mocapLocoScale(id, this.legSpeed, this.female, this.holder.scale.y * this.rig.scale.y);
  }

  /** Fußaufsatz eines Mocap-Lauf-Clips */
  private mocapStep(foot: 'L' | 'R') {
    this.stepCount++; this.stepSpeed = this.locoMps;
    if (this.onMocapStep) { this.onMocapStep(foot, this.locoMps); return; }
    if (this.stepVol <= 0) return;
    const p = this.holder.position;
    audio.play('step', this.stepVol * Math.min(1.2, 0.6 + this.locoMps * 0.1), { x: p.x, y: p.y + 0.1, z: p.z });
  }

  private dropLegs() {
    const a = this.legAct;
    if (a) { a.stop(); this.mixer.uncacheAction(a.getClip(), this.rig); }
    this.legAct = null;
    this.legK = 0;
  }

  /** Letztes Lauftempo (m/s) für die Schritt-Klänge */
  private locoMps = 0;
  /** Letzter gelaufener Lauf-Clip (Phase für die Bein-Schicht) */
  private legPhaseSrc: AnimationAction | null = null;

  get playing() { return this.currentName; }
  /** 4.9.8b: laufende Clip-Aktion (Takt der Arbeitsanimation, z. B. Amboss-Schlag) */
  get currentAction(): AnimationAction | null { return this.current; }

  /**
   * Clip für die Action-Kampf-Engine (4.6A): die Zeit setzt der Aufrufer jedes Logikbild selbst (`time`, `timeScale` 0), die Animation folgt
   * also exakt der Simulation (auch in der Trefferpause). Folgt ein Angriff mit demselben Clip (Faust, Faust), blendet ein Zwilling des
   * Clips über statt denselben Clip neu zu starten – sonst zöge die Überblendung die Figur kurz zur Grundhaltung.
   */
  playSynced(name: string, fade: number): AnimationAction | null {
    let a = this.action(name);
    if (!a) return null;
    if (a === this.current) {
      const twinKey = `${name}#2`;
      let twin = this.actions.get(twinKey);
      if (!twin) { twin = this.mixer.clipAction(a.getClip().clone()); this.actions.set(twinKey, twin); }
      a = twin;
    }
    a.reset();
    a.setLoop(LoopOnce, 1);
    a.clampWhenFinished = true;
    a.timeScale = 0;
    a.enabled = true;
    a.setEffectiveWeight(1);
    if (this.current && this.current !== a) a.crossFadeFrom(this.current, fade, false);
    else a.fadeIn(fade);
    a.play();
    if (this.current && MOCAP_LOCO.has(this.current.getClip().name)) this.legPhaseSrc = this.current;
    this.current = a;
    this.currentName = name;
    this.doneCb = null;
    this.winEnd = -1;
    this.mcNote(a);
    return a;
  }

  /**
   * Schrittgeschwindigkeit an die echte Bewegung anpassen, damit die Füße nicht über den Boden rutschen.
   * Gemessen (Fußkontakte, Welt-Maßstab der Figur 1,085): Gehen ≈ 1,5 m/s, Rennen ≈ 5,9 m/s bei normaler Abspielgeschwindigkeit.
   * Früher stand für Rennen 3,7: bei 6,2 m/s lief der Clip mit dem 1,7-Fachen seiner Geschwindigkeit, die Beine hasteten wie im Trickfilm.
   */
  setLocoSpeed(mps: number) {
    const a = this.current;
    if (!a) return;
    // 4.9.6b: Mocap-Lauf – Stufe (Gehen/Joggen/Sprint, mit Hysterese) nach dem Tempo, Abspieltempo aus dem gemessenen Fuß-Gleiten
    if (this.mcCur && MOCAP_LOCO.has(mcName(this.mcCur))) {
      const want = mocapLocoFor(mps, this.mcCur, this.gait(LOCO_GAIT));
      let act = a;
      if (want !== this.mcCur) {
        const keep = this.currentName;
        const b = this.playClip(mcName(want), { fade: MOCAP_TUNING.locoFade });
        this.currentName = keep;
        if (b) act = b;
      }
      const id = this.mcCur ?? want, sc = this.holder.scale.y * this.rig.scale.y;
      act.timeScale = mocapLocoScale(id, mps, this.female, sc);
      // 4.9.8b-Polish: Bewohner gleichen den Schritt auch beim Anlaufen und Bremsen genau ab (Takt = Tempo ÷ natürliches Tempo, ohne untere
      // Grenze des Helden – die Füße gleiten nie); die Spielfigur behält ihre Grenzen
      if (this.locoExact && id === '02_walk') act.timeScale = Math.max(0.3, Math.min(1.22, mps / mocapNaturalSpeed(id, this.female, sc)));
      // 4.9.8b-Polish: längerer Schritt statt Zeitraffer (Joggen/Sprint; Gehen bleibt 1)
      const rx = this.rigX;
      if (rx) {
        rx.strideWant = mocapStride(id, mps, this.female, sc);
        if (rx.strideWant > 1 && strideMeanOf(act.getClip(), rx.strideMean)) rx.strideOn = true;
      }
      this.locoMps = mps;
      return;
    }
    // Weite Grenzen: bei schnellerem Spieler (Fähigkeiten, Tempo-Bonus) darf der Clip nicht an die Grenze stoßen, sonst rutscht er
    if (this.currentName in WALK_NATURAL) a.timeScale = Math.max(0.4, Math.min(2.1, mps / WALK_NATURAL[this.currentName]));
    else if (this.currentName === 'Running_A') a.timeScale = Math.max(0.6, Math.min(1.7, mps / 5.9));
  }

  /** 4.9.8b-Polish: Bewohner – Geh-Takt exakt aus dem Tempo (siehe `setLocoSpeed`) */
  locoExact = false;
  /** 4.9.8b-Polish: natürliches Tempo eines Mocap-Lauf-Clips dieser Figur (m/s, Grundfigur und Weltmaß) */
  naturalSpeed(id: MocapId): number { return mocapNaturalSpeed(id, this.female, this.holder.scale.y * this.rig.scale.y); }

  /** 4.9.6c: Gangarten dieser Figur (m/s) aus der natürlichen Schrittlänge ihrer Mocap-Lauf-Clips (Grundfigur und Weltmaß) */
  gait(out: MocapGait): MocapGait { return mocapGait(this.female, this.holder.scale.y * this.rig.scale.y, out); }

  /** Fortschritt der aktuellen Animation 0 … 1 */
  get progress() {
    const a = this.current;
    if (!a) return 0;
    return a.time / a.getClip().duration;
  }

  // ---------- Waffenschweif ----------
  private static trailed = new Set<Character>();
  private trails: WeaponTrail[] = [];
  private trailColor = '#ffffff';
  private trailLook: TrailLook = TRAIL_DEFAULT;

  /** Waffenschweif an/aus (z. B. während eines Hiebs); Farbe nach Kampfstil oder Element; 4.93B-1-Overhaul: Aussehen (Säbel: `TRAIL_SABRE`) */
  setTrail(on: boolean, color?: string, look?: TrailLook) {
    if (color) this.trailColor = color;
    if (look) this.trailLook = look;
    if (on && !this.trails.length) {
      let root: Object3D = this.holder;
      while (root.parent) root = root.parent;
      if (!(root as Scene).isScene) return;
      const tips: Object3D[] = [];
      this.holder.traverse((o) => { if (o.name === 'trailTip') tips.push(o); });
      for (const tip of tips) {
        const base = tip.parent?.getObjectByName('trailBase');
        if (base) this.trails.push(new WeaponTrail(root as Scene, base, tip, this.trailColor, this.trailLook));
      }
      if (this.trails.length) Character.trailed.add(this);
    }
    for (const t of this.trails) { t.active = on; if (on && color) t.setColor(color); if (on) t.setLook(this.trailLook); }
  }

  private dropTrails() {
    glowHub.removeOwner(this);
    for (const t of this.trails) t.dispose();
    this.trails = [];
    Character.trailed.delete(this);
  }

  /** Bei jedem Bild (nach dem Ausrichten aller Figuren): Schweife abtasten */
  static renderTrails(dt: number) {
    for (const c of Character.trailed) {
      let fresh = false;
      for (const t of c.trails) {
        if (t.active && !fresh) { c.holder.updateWorldMatrix(true, true); fresh = true; }
        t.update(dt);
      }
    }
  }

  // ---------- Gewicht: Neigung in Kurven und beim Beschleunigen ----------
  private leanYaw = NaN;
  private leanSpeed = 0;

  /**
   * Bewegung des Logikschritts an das Rig geben (Drehtempo × Lauftempo → Kurvenneigen, Beschleunigung → Vorlage). Die Neigung selbst kippt
   * seit 4.6F die ganze Figur um die Füße (characterRig.ts) statt nur Wirbelsäule und Brust zu biegen.
   */
  lean(yaw: number, speed: number, dt: number) {
    if (Number.isNaN(this.leanYaw)) this.leanYaw = yaw;
    const dy = MathUtils.euclideanModulo(yaw - this.leanYaw + Math.PI, Math.PI * 2) - Math.PI;
    this.leanYaw = yaw;
    const turn = dy / Math.max(dt, 1e-3);
    const accel = (speed - this.leanSpeed) / Math.max(dt, 1e-3);
    this.leanSpeed = speed;
    this.rigX?.motion(turn, speed, accel);
  }

  // ---------- Arme zu einem Ziel strecken (Steuerrad) ----------
  private static readonly IK_S = new V3();
  private static readonly IK_SS = new V3();
  private static readonly IK_EL = new V3();
  private static readonly IK_T = new V3();
  private static readonly IK_W2 = new V3();
  private static readonly IK_D2 = new V3();
  private static readonly IK_E = new V3();
  private static readonly IK_W = new V3();
  private static readonly IK_D = new V3();
  private static readonly IK_H = new V3();
  private static readonly IK_Q = new Quaternion();
  private static readonly IK_PQ = new Quaternion();

  /** Knochen so drehen, dass die Richtung zu seinem Kind auf das Ziel zeigt (Weltraum) */
  private aimBone(bone: Bone, child: Bone, target: V3) {
    // eigene Hilfsvektoren: das Ziel darf nicht mit ihnen zusammenfallen (sonst überschreibt die Kindposition das Ziel)
    const tgt = Character.IK_T.copy(target);
    const P = Character.IK_S.set(0, 0, 0), C = Character.IK_W2, Dn = Character.IK_D2;
    bone.getWorldPosition(P);
    child.getWorldPosition(C);
    const cur = C.sub(P).normalize();
    const want = Dn.copy(tgt).sub(P).normalize();
    const dq = Character.IK_Q.setFromUnitVectors(cur, want);
    bone.getWorldQuaternion(Character.IK_PQ);
    const nq = dq.multiply(Character.IK_PQ);
    const par = bone.parent;
    if (par) { par.getWorldQuaternion(Character.IK_PQ); bone.quaternion.copy(Character.IK_PQ.invert().multiply(nq)); } else bone.quaternion.copy(nq);
    bone.updateMatrixWorld(true);
  }

  /**
   * Zwei-Knochen-Zielführung: Hand ans Ziel (Weltposition), Ellbogen nach außen und unten.
   * Läuft nach der Animation (jedes Bild neu aus dem Ziel berechnet, summiert sich nicht auf).
   */
  reach(side: 'l' | 'r', target: V3) {
    const up = this.bones[`upperarm${side}`], lo = this.bones[`lowerarm${side}`], wr = this.bones[`wrist${side}`];
    if (!up || !lo || !wr) return;
    this.holder.updateWorldMatrix(true, true);
    const S = Character.IK_SS, E = Character.IK_E, W = Character.IK_W;
    up.getWorldPosition(S);
    lo.getWorldPosition(E);
    wr.getWorldPosition(W);
    const a = E.distanceTo(S), b = W.distanceTo(E);
    const dir = Character.IK_D.copy(target).sub(S);
    const dist = Math.min(Math.max(dir.length(), 0.05), (a + b) * 0.995);
    dir.normalize();
    // Ellbogen-Hinweis: nach außen (zur Körperseite) und unten, in Blickrichtung der Figur gedreht
    const hint = Character.IK_H.set(side === 'l' ? 0.6 : -0.6, -1, -0.45);
    this.holder.getWorldQuaternion(Character.IK_Q);
    hint.applyQuaternion(Character.IK_Q);
    hint.addScaledVector(dir, -hint.dot(dir)).normalize();
    const x = (a * a - b * b + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    const elbow = Character.IK_EL.copy(S).addScaledVector(dir, x).addScaledVector(hint, h);
    this.aimBone(up, lo, elbow);
    this.aimBone(lo, wr, target);
  }

  /**
   * Gehen ruhiger machen: Der Clip senkt das Becken bei jedem Schritt um bis zu 14 cm (knickende Knie, "Stampfen"). Hier wird die
   * Auf-und-ab-Bewegung auf gut ein Drittel gedämpft und das Becken etwas höher geführt; die Füße bleiben dank Beinführung genau
   * dort, wo der Clip sie hinsetzt (kein Rutschen), nur die Knie strecken sich.
   */
  private softenGait() {
    // Arme: der Clip hält die Ellbogen fast im rechten Winkel (wie beim Joggen); zum Gehen nur halb gebeugt, Oberkörper etwas aufrechter
    for (const sd of ['l', 'r']) {
      const lo = this.bones[`lowerarm${sd}`];
      if (lo) lo.quaternion.slerp(Character.IDQ, GAIT_ELBOW);
    }
    this.gaitPitchWant = GAIT_UPRIGHT;
    const hips = this.bones.hips;
    if (!hips || !hips.parent) return;
    this.holder.updateWorldMatrix(true, true);
    const sc = this.holder.scale.y || 1;
    const base = Character.SG_B.set(0, 0, 0);
    this.holder.getWorldPosition(base);
    const hp = Character.SG_H;
    hips.getWorldPosition(hp);
    const h = (hp.y - base.y) / sc;
    const want = GAIT_HIP + (h - GAIT_HIP) * GAIT_DAMP + GAIT_LIFT;
    const dy = (want - h) * sc;
    if (Math.abs(dy) < 0.002) return;
    const legs = this.sgLegs;
    for (let i = 0; i < 2; i++) {
      const side = i ? 'r' : 'l', L = legs[i];
      L.up = this.bones[`upperleg${side}`]; L.lo = this.bones[`lowerleg${side}`]; L.ft = this.bones[`foot${side}`];
      if (!L.up || !L.lo || !L.ft) return;
      L.ft.getWorldPosition(L.ank); L.lo.getWorldPosition(L.knee); L.ft.getWorldQuaternion(L.q);
      // Knochenlängen aus der unveränderten Pose (vor Beckenverschiebung und Fußhub-Dämpfung)
      L.up.getWorldPosition(Character.SG_T);
      L.a = L.knee.distanceTo(Character.SG_T); L.b = L.ank.distanceTo(L.knee);
      // Fußhub dämpfen: der Clip hebt den Fuß beim Schwingen bis über 65 cm (Ferse zum Gesäß, wie beim Joggen); ein Gehen hebt ihn ~25 cm
      L.ank.y = base.y + sc * (GAIT_ANKLE + 0.02 + (((L.ank.y - base.y) / sc) - GAIT_ANKLE) * GAIT_FOOT);
    }
    hp.y += dy;
    hips.position.copy(hips.parent.worldToLocal(hp));
    hips.updateMatrixWorld(true);
    for (const L of legs) {
      const S = Character.SG_S.set(0, 0, 0);
      L.up.getWorldPosition(S);
      const a = L.a, b = L.b;
      const dir = Character.SG_D.copy(L.ank).sub(S);
      const dist = Math.min(Math.max(dir.length(), 0.05), (a + b) * 0.998);
      dir.normalize();
      // Kniebeuge zeigt dorthin, wohin das Knie im Clip zeigte
      const hint = Character.SG_K.copy(L.knee).sub(S);
      hint.addScaledVector(dir, -hint.dot(dir));
      if (hint.lengthSq() < 1e-8) continue;
      hint.normalize();
      const x = (a * a - b * b + dist * dist) / (2 * dist);
      const hh = Math.sqrt(Math.max(0, a * a - x * x));
      const knee = Character.SG_E.copy(S).addScaledVector(dir, x).addScaledVector(hint, hh);
      this.aimBone(L.up, L.lo, knee);
      this.aimBone(L.lo, L.ft, Character.SG_A.copy(L.ank));
      const par = L.ft.parent;
      if (par) { par.getWorldQuaternion(Character.IK_PQ); L.ft.quaternion.copy(Character.IK_PQ.invert().multiply(L.q)); L.ft.updateMatrixWorld(true); }
    }
  }
  private sgLegs = [0, 1].map(() => ({ up: null as unknown as Bone, lo: null as unknown as Bone, ft: null as unknown as Bone, ank: new V3(), knee: new V3(), q: new Quaternion(), a: 0.4, b: 0.4 }));
  private static readonly IDQ = new Quaternion();
  private gaitPitch = 0;
  private gaitPitchWant = 0;
  private static readonly SG_B = new V3();
  private static readonly SG_H = new V3();
  private static readonly SG_S = new V3();
  private static readonly SG_T = new V3();
  private static readonly SG_D = new V3();
  private static readonly SG_K = new V3();
  private static readonly SG_E = new V3();
  private static readonly SG_A = new V3();

  // ---------- Treffer-Randlicht und Auflösen ----------
  private fxU: ToonFxUniforms[] = [];
  private fxMats: Material[] = [];
  private fxReady = false;
  private hitT = 0;
  private hitAmp = 0;
  private tintAmt = 0;
  private dissolveK = 0;

  /**
   * Eigene Effekt-Materialien anlegen (eine Kopie je verwendetem Material dieser Figur, gleiches Shader-Programm).
   * Gegner bekommen sie gleich beim Erscheinen, damit der erste Treffer nicht ruckelt.
   */
  enableFx() {
    if (this.fxReady) return;
    this.fxReady = true;
    const made = new Map<Material, Material>();
    this.holder.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || Array.isArray(m.material)) return;
      const src = m.material as Material;
      if ((src as Material & { userData: { outline?: boolean } }).userData?.outline) return;
      let v = made.get(src);
      if (!v) {
        const fx = toonFx(src);
        if (!fx) return;
        v = fx.mat;
        made.set(src, v);
        fx.u.hero.value = this.heroK;
        fx.u.near.value = this.nearK;
        this.fxU.push(fx.u);
        this.fxMats.push(v);
      }
      m.material = v;
    });
  }

  /** Stärke des heroischen Kantenlichts (1 = normal): Bosse und Insel-Kommandanten heben sich damit vor jeder Kulisse ab (4.4B) */
  private heroK = 1;
  setHeroRim(k: number) {
    this.heroK = k;
    this.enableFx();
    for (const u of this.fxU) u.hero.value = k;
  }

  /** Nahbereichs-Ausblenden (4.5A): 0 = sichtbar, 1 = ausgeblendet; die Kamera rückt an einer Wand an die Figur heran (`cameraNearFade`) */
  private nearK = 0;
  setNearFade(k: number) {
    const v = k > 0.001 ? Math.min(1, k) : 0;
    if (v === this.nearK) return;
    this.nearK = v;
    if (v > 0) this.enableFx();
    for (const u of this.fxU) u.near.value = v;
  }

  /** Effekt-Kopien verwerfen (z. B. nach Aussehen-Wechsel, der neue Materialien setzt) */
  private dropFx() {
    for (const m of this.fxMats) disposeMaterial(m);
    this.fxMats = [];
    this.fxU = [];
    this.fxReady = false;
  }

  /** Treffer: Ränder leuchten kurz in der Trefferfarbe auf */
  hitFlash(color: ColorRepresentation = 0xffffff, strength = 1) {
    this.enableFx();
    for (const u of this.fxU) u.hitCol.value.set(color);
    this.hitT = 0.16;
    this.hitAmp = strength;
    // sofort sichtbar – auch während des Standbilds, in dem keine Logikschritte laufen
    for (const u of this.fxU) u.hit.value = Math.max(this.tintAmt, strength);
  }

  /** Dauerhafte Färbung (z. B. eingefroren); 0 = aus */
  setTint(color: ColorRepresentation, amount: number) {
    if (amount > 0) this.enableFx();
    if (amount > 0) for (const u of this.fxU) u.hitCol.value.set(color);
    this.tintAmt = amount;
  }

  /** Nur die Stärke der Färbung ändern (Puls einer Aura): ohne die Farbe neu zu lesen */
  setTintAmount(amount: number) {
    if (amount > 0) this.enableFx();
    this.tintAmt = amount;
  }

  /** Auflösen beim Besiegen: 0 = ganz, 1 = verschwunden */
  setDissolve(k: number) {
    if (k > 0) this.enableFx();
    if (k > 0 && this.dissolveK === 0) {
      // Konturen und Schatten folgen den Löchern nicht – während des Auflösens aus
      this.holder.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        // auch die Schatten-Detailstufe des Renderers soll ihn nicht wieder einschalten
        (m.userData as { skCast?: boolean }).skCast = false;
        if ((m.material as Material & { userData: { outline?: boolean } }).userData?.outline) m.visible = false;
      });
    }
    this.dissolveK = k;
    for (const u of this.fxU) u.dissolve.value = k;
  }

  update(dt: number) {
    if (this.fxReady) {
      this.hitT = Math.max(0, this.hitT - dt);
      const v = Math.max(this.tintAmt, this.hitAmp * (this.hitT / 0.16));
      for (const u of this.fxU) u.hit.value = v;
    }
    const rx = this.rigX;
    // Clip-Stand des letzten Schritts zurück (alles vom Rig Gesetzte fällt weg), Mischer, Clip-Stand sichern
    rx?.restore();
    // 4.9.6b: Schritt-Marken des Mocap-Lauf-Clips (Zeit vor und nach dem Mischer-Schritt)
    const cur = this.current;
    const stepClip = this.mcCur && cur && MOCAP_LOCO.has(cur.getClip().name) && cur.getEffectiveWeight() > 0.5 ? this.mcCur : null;
    const t0 = stepClip ? cur!.time : 0;
    this.stepLegs(dt);
    this.mixer.update(dt);
    if (stepClip) {
      const steps = mocapStepsBetween(stepClip, this.female, t0, t0 + dt * cur!.timeScale, this.stepOut);
      for (const ft of steps) this.mocapStep(ft);
    }
    // Fenster-Wiedergabe: am Ende des Ausschnitts anhalten (Haltepose) oder melden
    if (this.winEnd >= 0 && cur && cur.time >= this.winEnd) {
      cur.time = this.winEnd;
      cur.timeScale = 0;
      this.winEnd = -1;
      if (!this.winHold && this.doneCb) { const cb = this.doneCb; this.doneCb = null; cb(); }
    }
    rx?.snapshot();
    this.gaitPitchWant = 0;
    if (this.currentName in WALK_NATURAL && !this.mcCur) this.softenGait();
    this.gaitPitch += (this.gaitPitchWant - this.gaitPitch) * Math.min(1, dt * 6);
    if (rx) {
      rx.busy = !CALM_CLIP.test(this.currentName);
      // 4.6G: entspannte Arme nur in ruhigen Stand- und Geh-Clips (nie am Steuer, im Sitzen oder in Kampfhaltungen)
      rx.relaxClip = RELAX_CLIP.test(this.currentName);
      // 4.9.6b: echter Mocap-Clip → konkurrierende prozedurale Stand-, Lauf- und Armwinkel weichen (Blick, Kurvenneigung, Griffe bleiben)
      rx.mocapWant = this.mcCur ? 1 : 0;
      // 4.9.6c-3: Stand- und Lauf-Clips behalten Brustkorb, Hals und Schlüsselbeine des Clips (Kampf-Clips nicht)
      rx.clipTrueWant = this.mcCur && MOCAP_CLIP_TRUE.has(this.mcCur) ? 1 : 0;
      // 4.9.8b-Polish: Schrittweite nur in Joggen und Sprint; Füße fest in ruhigen Stand- und Gesprächs-Clips (eingeblendet)
      if (this.mcCur !== '03_jog' && this.mcCur !== '04_sprint') rx.strideWant = 1;
      // (beim Wechsel zwischen zwei Stand-Clips bleiben sie fest: sonst lösten sie sich kurz und rasteten mitten in der Gewichtsverlagerung
      // des neuen Clips bis 9 cm daneben wieder ein)
      rx.pinWant = cur && PIN_CLIP.test(this.currentName) && (rx.pinWant > 0.5 || cur.getEffectiveWeight() > 0.97) ? 1 : 0;
      rx.coatOn = this.coatOn;
      { const f = this.heroDress.inf; rx.bulk = Math.max(0, f[0]) + 0.5 * Math.max(0, f[5]) + 0.4 * Math.max(0, f[2]); }
      // Gang: Oberkörper etwas aufrechter als im Clip (vorher als eigene Neigung, jetzt im Rig)
      rx.extraPitch = this.gaitPitch;
      // 4.9.6e-Fix: Lauf-Vorlage (Joggen 8°, Sprint 16°) über Wirbelsäule und Brust – nur in den Lauf-Clips
      gaitLeanTarget(this.mcCur === '03_jog' || this.mcCur === '04_sprint' ? this.locoMps : 0, LEAN_OUT);
      rx.leanTarget = LEAN_OUT.rad; rx.leanW = LEAN_OUT.w;
      rx.apply(dt);
      this.eyeGlow(rx.glow);
      // 4.9.5b: Lidschlag (aus dem Mimik-Mischpult) und ruhige Blicksprünge der gemalten Hero-Augen
      if (this.hero && this.heroDress.meshes.length) this.heroDress.face.update(dt, rx.face.weights[EYE_CLOSE_CH]);
    }
    this.syncCull();
    this.stepSabreAnim(dt);
    this.updateCape(dt);
    if (this.lamp) {
      // die Laterne pendelt leicht, beim Gehen stärker
      const lt = performance.now() * 0.001 + this.lampPhase;
      const w = this.currentName in WALK_NATURAL ? 1 : this.currentName === 'Running_A' || this.currentName === 'Running_B' ? 1.8 : 0.35;
      this.lamp.rotation.z = Math.sin(lt * 2.6) * 0.07 * w;
      this.lamp.rotation.x = Math.sin(lt * 3.1 + 1) * 0.06 * w;
    }
  }

  /** Augen-Leuchten (Sturm-Erwachen, Ultimates): die Iris strahlt in der Leuchtfarbe und blüht im Bloom */
  private eyeGlow(k: number) {
    if (Math.abs(k - this.glowShown) < 0.01 && !(k === 0 && this.glowShown !== 0)) return;
    const v = k < 0.01 ? 0 : k;
    this.glowShown = v;
    if (v > 0) this.enableFx();
    for (const m of this.irises) {
      const mat = m.material as MeshToonMaterial;
      // nur eigene Kopien färben (Effekt-Kopien je Figur), nie das geteilte Material
      // so stark, dass die Iris im Bloom aufglüht, Pupille und Glanzpunkte aber lesbar bleiben
      if (mat?.emissive && this.fxMats.includes(mat)) mat.emissive.copy(this.glowCol).multiplyScalar(v * 0.75);
    }
  }

  // ---------- Rig: Blick, Mimik, Bereitschaft, Stöße (4.6F) ----------

  /** Blickziel in Welt (null = geradeaus) */
  lookAt(x: number | null, y = 0, z = 0) { this.rigX?.lookAt(x, y, z); }
  /** 4.9.8b: Blick-Profil (Anteile je Knochen, Seitenwinkel-Grenze); null = Standard der Spielfigur */
  setGaze(p: Parameters<NonNullable<Character['rigX']>['setGaze']>[0]) { this.rigX?.setGaze(p); }
  setMood(id: ExpressionId, k = 1) { this.rigX?.setMood(id, k); }
  setReady(k: number) { this.rigX?.setReady(k); }
  /** 4.93B-1: Korsaren-Fechthaltung (0 … 1) und Sprint mit nachgezogener Klinge (0 … 1) – nur Säbel */
  setFence(k: number, sprint = 0) { const r = this.rigX; if (r) { r.fence.k = k; r.fence.sprint = sprint; } }
  /** 4.93B-1-Overhaul: Ganzkörper-Bewegung des laufenden Säbel-Hiebs (null = keine), u = Anteil der Angriffsdauer */
  setStrike(m: SabreMotion | null, u = 0) { const r = this.rigX; if (r) { r.strike.m = m; r.strike.u = u; } }
  /** Aufprall nach Sprung oder Sturz (m/s) */
  land(impact: number) { this.rigX?.land(impact); }
  /** Sprechen: Mund und Gesten für sec Sekunden */
  talk(sec: number, gesture = 0.6) { this.rigX?.talk(sec, gesture); }
  kick(vx: number, vy: number, vz: number) { this.rigX?.kick(vx, vy, vz); }
  setGround(fn: ((x: number, z: number, y: number) => number) | null) { if (this.rigX) this.rigX.ground = fn; }
  setGrounded(on: boolean) { if (this.rigX) this.rigX.grounded = on; }
  setHandPose(side: 'l' | 'r', id: HandPoseId) { this.rigX?.setHand(side, id); }
  setGlowColor(color: ColorRepresentation) { this.glowCol.set(color); this.glowShown = -1; }
  /** Die zwölf Sockets der Figur (headTop … handOff) */
  get charSockets(): CharacterSockets | null { return this.rigX?.sockets ?? null; }

  /** Präsenz (Endbosse, Stadtleute): Statur, Haltung, Ausdruck, Atemtempo */
  presence(p: Partial<PresenceDef> & { stance?: StanceId }) {
    const rx = this.rigX;
    if (!rx) return;
    if (p.build && p.build !== this.buildOverride) { this.buildOverride = p.build; rx.setBuild(p.build); this.sockets.normalize(); }
    if (p.stance) rx.setStance(p.stance);
    if (p.face) rx.setMood(p.face, 0.8);
    if (p.breath) rx.setBreath(p.breath);
  }

  /** Wind an allen Figuren (Welt, m/s) und Betrachter (Kamera) für die Detailstufen */
  static setWind(x: number, z: number) { CharacterRig.wind.set(x, 0, z); }
  static setViewer(v: Vector3 | null) { CharacterRig.viewerOn = !!v; if (v) CharacterRig.viewer.copy(v); }
  /** Detail-Faktor der Grafikstufe (Sichtweite der Figuren / 112 m): schwache Geräte rechnen Stoff und Füße nur ganz nah */
  static setRigDetail(k: number) { CharacterRig.detail = Math.max(0.45, Math.min(1.3, Number.isFinite(k) ? k : 1)); }

  /** Druckwelle auf Stoff und Haar aller Figuren im Umkreis (Ultimates, Königsdruck, Explosionen) */
  static blastAll(x: number, y: number, z: number, radius: number, strength: number) {
    for (const c of Character.all) {
      const p = c.holder.position;
      if (Math.abs(p.x - x) > radius + 2 || Math.abs(p.z - z) > radius + 2) continue;
      c.rigX?.blast(x, y, z, radius, strength);
    }
  }

  /**
   * 4.93B-1: Ansatz und Spitze der Klinge in der rechten Hand (Welt, schreibt in `base`/`tip`); false = keine Klinge in der Hand
   * (weggesteckt oder leer). Nutzt die Lichtschweif-Marken des Säbels, sonst die Klingenlänge entlang der lokalen y-Achse.
   */
  bladeLine(base: V3, tip: V3): boolean {
    if (this.sheath) return false;
    const slot = this.sockets.node('mainHand');
    const o = slot && slot.children.length ? slot.children[0] : null;
    if (!o || typeof o.userData.bladeLen !== 'number') return false;
    let b: Object3D | null = null, t: Object3D | null = null;
    for (let i = 0; i < o.children.length; i++) { const c = o.children[i]; if (c.name === 'trailBase') b = c; else if (c.name === 'trailTip') t = c; }
    if (b && t) { b.getWorldPosition(base); t.getWorldPosition(tip); return true; }
    const L = o.userData.bladeLen as number;
    o.updateWorldMatrix(true, false);
    base.set(0, L * 0.3, 0).applyMatrix4(o.matrixWorld);
    tip.set(0, L, 0).applyMatrix4(o.matrixWorld);
    return true;
  }

  /** Objekt in eine Hand legen ('r' oder 'l'). null entfernt. */
  /** Waffen aus Modellen der Ausrüstung (Entermesser rechts, Parierdolch links) und ob rechts gerade ein Säbel liegt */
  private heldSkin: { r: Object3D | null; l: Object3D | null } = { r: null, l: null };
  private sabre = false;
  /** 4.9.5b: rechts liegt der Säbel vom Meshy-Rohmodell (dann hängt auch seine Scheide an der Hüfte) */
  private sabreHero = false;

  hold(side: 'l' | 'r', obj: Object3D | null, grip = 0.3) {
    const slot = this.sockets.node(side === 'r' ? 'mainHand' : 'offHand');
    if (!slot) return;
    // 4.6G: weggesteckte Waffen erst zurück in die Hände (dann gibt der Tausch unten sie richtig frei), danach wieder wegstecken
    const sh = this.sheath;
    if (sh) this.unsheatheNow();
    if (side === 'r') {
      this.sabre = !!obj?.userData.swordSkin;
      if (obj && this.sabre && this.heldSkin.r) {
        // Lichtschweif-Marken des Säbels übernehmen (Klinge des Entermessers: Ansatz bei 0,3, Spitze bei 0,9)
        const skin = this.heldSkin.r;
        for (const c of [...skin.children]) if (c.name === 'trailBase' || c.name === 'trailTip') skin.remove(c);
        const b = new Object3D(); b.name = 'trailBase'; b.position.set(0.02, 0.3, 0);
        const t = new Object3D(); t.name = 'trailTip'; t.position.set(0.11, 0.84, 0);
        skin.add(b, t);
        obj = skin;
      }
      this.sabreHero = !!obj?.userData.heroSabre;
    } else if (!obj && this.sabre && this.heldSkin.l) obj = this.heldSkin.l;
    // neue Waffe: Schweife beim nächsten Einschalten neu anlegen
    this.dropTrails();
    // Vorige Waffe freigeben (Modelle aus Blender sind geteilt und bleiben, Säbel und Schilde aus Formen werden frei)
    for (const c of [...slot.children]) { slot.remove(c); if (c !== obj) disposeObject(c); }
    if (obj) { slot.add(obj); this.stylize(obj); if (obj.userData.remake) obj.userData.remakeGrip = grip; }
    // 4.9.5b: Fäuste (Cestus, Schlagring) ballen die Hand, das Buch liegt in der offenen Hand (`userData.handPose`)
    this.rigX?.setHandTune(side, obj ? weaponTune(obj.userData.heroWeapon as string | undefined)?.fingers?.[side] ?? null : null);
    this.rigX?.setHand(side, obj ? (obj.userData.handPose as HandPoseId | undefined) ?? 'griff' : grip >= 0.95 ? 'faust' : grip >= 0.6 ? 'steuer' : 'offen');
    // Länge der Klinge für die Rückenwaffe (Modelle aus Blender: Entermesser rechts, Parierdolch links)
    if (obj && obj === this.heldSkin.r) obj.userData.bladeLen ??= SHEATH_LEN.entermesser;
    if (obj && obj === this.heldSkin.l) obj.userData.bladeLen ??= SHEATH_LEN.dolch;
    if (side === 'r') { this.cancelSabreAnim(); this.bladeGlowK = -1; this.fitScabbard(); }
    // 4.9.5b: eigene Hüftscheiden der Meshy-Klingen (Langschwert, Doppelklinge), danach die Laterne auf die freie Hüfte
    this.fitHipScab(side);
    this.placeLamp();
    if (sh) this.sheathe(true, sh.grip, sh.all);
  }

  /** 4.9.5b: Hüftscheiden der Meshy-Klingen: rechte Klinge an der linken Hüfte (wie der Säbel), linke Doppelklinge gespiegelt an der rechten */
  private hipScab: { r: Group | null; l: Group | null } = { r: null, l: null };

  private fitHipScab(side: 'l' | 'r') {
    const o = this.sockets.node(side === 'r' ? 'mainHand' : 'offHand')?.children[0] ?? null;
    const id = (o?.userData.hipScab as HeroWeaponId | undefined) ?? null;
    let sc = this.hipScab[side];
    if (sc && (sc.userData.heroScab !== id || !(this.vroid || this.hero))) { sc.removeFromParent(); disposeObject(sc); sc = this.hipScab[side] = null; }
    if (!id || !(this.vroid || this.hero)) return;
    if (!sc) {
      sc = heroScabbardOf(id);
      if (!sc) return;
      this.stylize(sc);
      this.hipScab[side] = sc;
    }
    const node = this.rigX?.sockets.get(side === 'r' ? 'hipLeft' : 'hipRight');
    if (node && sc.parent !== node) node.add(sc);
    const f = HIP_SCAB_FIT[id] ?? HIP_SCAB_FIT.w_saebel!;
    sc.position.fromArray(f.p);
    sc.quaternion.copy(f.q);
    sc.scale.setScalar(HERO_SCABBARD_SCALE);
    if (!(this.look && isFemale(this.look))) sc.position.x += HERO_SCABBARD_MALE_OUT;
    if (this.capeSteep) steepUnderCape(sc, !!(this.look && isFemale(this.look)));
    // Fit-Studio: Zusatz-Lage der Scheide (Raum der rechten Klinge; die linke Doppelklinge bekommt sie gespiegelt)
    scabTune(sc, weaponTune(id)?.scab ?? null);
    if (side === 'l') {
      // Spiegelbild an der rechten Hüfte (Socket-Raum: +X = links): Lage spiegeln, Netz über scale.x = −1 (Material doppelseitig)
      const q = sc.quaternion;
      sc.position.x = -sc.position.x;
      q.set(q.x, -q.y, -q.z, q.w);
      sc.scale.x = -sc.scale.x;
    }
  }

  /** Hüft-Laterne auf die freie Hüfte: links, solange dort weder Schild, Säbel- noch Klingenscheide hängt (sonst rechts, bei zwei Scheiden hinten) */
  private placeLamp() {
    if (!this.lamp || !(this.vroid || this.hero)) return;
    const l = this.sockets.node('offHand')?.children[0] ?? this.sheath?.items.find((it) => it.side === 'l')?.obj ?? null;
    const r = this.sockets.node('mainHand')?.children[0] ?? this.sheath?.items.find((it) => it.side === 'r')?.obj ?? null;
    const leftBusy = !!l?.userData.wide || !!this.scabbard || !!this.hipScab.r;
    const rightBusy = !!this.hipScab.l || !!r?.userData.carryFlat || !!l?.userData.carryFlat;
    const left = !leftBusy;
    const node = this.rigX?.sockets.get(left ? 'hipLeft' : 'hipRight');
    if (node && this.lamp.parent !== node) node.add(this.lamp);
    // 3B-Abschluss: hält (oder trägt) die Hand derselben Seite eine Waffe, rückt die Laterne nach hinten und etwas hinaus – sonst schnitten
    // Laterne und Kette den Säbelkorb, das Handgelenk bzw. die Doppelklingen-Scheide; bei zwei Scheiden ganz nach hinten
    // 4.9.8b-Polish: ein Zweihänder holt die linke Hand an den Griff vor die Brust – die Laterne links vorn lag im Weg von Unterarm und Hand
    // (Bild 4): wie bei einer Waffe in der linken Hand nach hinten
    const handBusy = left ? !!l || typeof r?.userData.twoHand === 'number' : !!r;
    const back = leftBusy && rightBusy ? LAMP_BACK.both : handBusy ? LAMP_BACK.hand : 0;
    // die Halterung schaut mit dem Rücken zum Körper: beim Seitenwechsel mitdrehen
    // Block B: ohne Waffe an der Seite hängt die Laterne 3,5 cm weiter außen (das Glas streifte sonst den Oberschenkel)
    this.lamp.position.set((left ? 1 : -1) * (back ? LAMP_BACK.out : LAMP_BACK.side), 0, back);
    this.lamp.rotation.y = left ? Math.PI : 0;
    // Fit-Studio: Verschiebung der Laterne zur getragenen Waffe (rechte Hand zuerst)
    const lt = weaponTune((r?.userData.heroWeapon ?? l?.userData.heroWeapon) as string | undefined)?.lamp;
    if (lt) this.lamp.position.x += lt[0], this.lamp.position.y += lt[1], this.lamp.position.z += lt[2];
  }

  /** 4.9.5b: eine Meshy-Waffe ist geladen – Platzhalter in den Händen (auch weggesteckte) gegen die echte Waffe tauschen */
  refitHeroWeapons() {
    if (this.disposed) return;
    for (const side of ['r', 'l'] as const) {
      const cur = this.sockets.node(side === 'r' ? 'mainHand' : 'offHand')?.children[0] ?? this.sheath?.items.find((it) => it.side === side)?.obj ?? null;
      const want = cur?.userData.heroWant as { id: HeroWeaponId; look: WeaponLook; style: Parameters<typeof weaponsFor>[0]; act: WeaponLook['act'] } | undefined;
      if (!want || !heroWeaponReady(want.id)) continue;
      const w = weaponsFor(want.style, { ...want.look, act: want.act }, true);
      this.hold(side, side === 'r' ? w.right : w.left);
    }
  }

  // ---------- 4.93B-1 Säbel: Hüftscheide, Zieh- und Rücksteck-Regie, Klingen-Leuchten ----------

  /** Hüftscheide (nur mit Säbel in der rechten Hand; hängt an der linken Hüfte, auch an den Figuren der Mitspieler) */
  private scabbard: Group | null = null;
  /** Rücksteck-Animation: Zeit (−1 = keine), Klinge, ihre Lage in der Hand, Griff-Haltung danach */
  private readonly sabreAnim = { t: -1, obj: null as Object3D | null, p0: new V3(), q0: new Quaternion(), s0: new V3(1, 1, 1), grip: 0.3, manual: false };
  /** Ereignisse der Scheide (Klang, Glanz): 'draw' beim Ziehen, 'click' beim Einrasten – Ort = Scheidenmündung in Welt */
  onSabreSheath: ((kind: 'draw' | 'click', x: number, y: number, z: number) => void) | null = null;
  private bladeGlowK = 0;

  /** Trägt die Figur gerade einen Säbel (Hüftscheide)? */
  get hasScabbard(): boolean { return !!this.scabbard; }
  /** Läuft gerade die Rücksteck-Animation? */
  get sheathing(): boolean { return this.sabreAnim.t >= 0; }

  /** Hüftscheide an- bzw. abhängen (nur mit Säbel); ohne geladenes Säbel-Kit bleibt sie weg, bis die Waffe neu angelegt wird */
  private fitScabbard() {
    // 4.9.5b: Platzhalter des Meshy-Säbels (Kit lädt noch): keine Scheide, schon gar nicht die alte Rollen-Scheide
    const want = !!this.sockets.node('mainHand')?.children[0]?.userData.heroWant;
    if (!this.sabre || want || !(this.vroid || this.hero)) {
      if (this.scabbard) { this.scabbard.removeFromParent(); disposeObject(this.scabbard); this.scabbard = null; }
      return;
    }
    // Scheide passend zur Klinge: Meshy-Säbel → Meshy-Scheide, Rollen-Säbel → Rollen-Scheide
    if (this.scabbard && !!this.scabbard.userData.heroSabre !== this.sabreHero) { this.scabbard.removeFromParent(); disposeObject(this.scabbard); this.scabbard = null; }
    if (!this.scabbard) {
      const sc = this.sabreHero ? heroScabbardFor() : scabbardFor();
      if (!sc) return;
      this.stylize(sc);
      this.scabbard = sc;
    }
    const node = this.rigX?.sockets.get('hipLeft');
    if (node && this.scabbard.parent !== node) node.add(this.scabbard);
    // Meshy-Figur: die Mündung sitzt weiter vorn und tiefer – die ruhende linke Hand hängt hinter dem Korb statt durch ihn hindurch
    this.scabbard.position.copy(this.sabreHero ? HERO_SCABBARD_POS : SCABBARD_POS);
    if (this.sabreHero && !(this.look && isFemale(this.look))) this.scabbard.position.x += HERO_SCABBARD_MALE_OUT;
    this.scabbard.quaternion.copy(SCABBARD_Q);
    // Meshy-Scheide im Maß der Hand (Handhalterung 0,8): der gesteckte Säbel ist genau so groß wie der gezogene
    this.scabbard.scale.setScalar(this.sabreHero ? HERO_SCABBARD_SCALE : 1);
    if (this.sabreHero && this.capeSteep) steepUnderCape(this.scabbard, !!(this.look && isFemale(this.look)));
    if (this.sabreHero) scabTune(this.scabbard, weaponTune('w_saebel')?.scab ?? null);
    // die Laterne weicht auf die rechte Hüfte aus
    this.placeLamp();
  }

  /** Säbel-Kit nachgeladen: Hüftscheide anhängen und einen weggesteckten Säbel neu in sie stecken */
  refitScabbard() {
    if (!this.sabre) return;
    // 4.9.5b: der Rollen-Säbel wartete auf das Meshy-Modell – jetzt tauschen (`hold` hängt die passende Scheide um und steckt wieder weg)
    const cur = this.sockets.node('mainHand')?.children[0] ?? this.sheath?.items.find((it) => it.side === 'r')?.obj ?? null;
    if (cur?.userData.heroWant) { this.refitHeroWeapons(); return; }
    if (this.scabbard) return;
    const sh = this.sheath;
    if (sh) this.unsheatheNow();
    this.fitScabbard();
    if (sh) this.sheathe(true, sh.grip, sh.all);
  }

  /** Mündung der Scheide in Welt (Ziel des Glanzes und des Klangs) */
  private scabbardMouth(out: V3): V3 {
    if (this.scabbard) return this.scabbard.localToWorld(out.set(0, (this.scabbard.userData.mouthY as number | undefined) ?? 0.11, 0));
    return this.holder.getWorldPosition(out).setY(out.y + 1);
  }

  private emitSheath(kind: 'draw' | 'click') {
    if (!this.onSabreSheath) return;
    const p = this.scabbardMouth(_sab.P);
    this.onSabreSheath(kind, p.x, p.y, p.z);
  }

  /**
   * Säbel wegstecken (mit Regie) bzw. ziehen. Wegstecken: ein Klingen-Wirbel aus dem Handgelenk, dann gleitet die Klinge in die Scheide und
   * rastet mit einem Klick ein (`SABRE_TUNING.sheathDur`). Ziehen: sofort, mit einem Glanz an der Scheidenmündung. Ohne Scheide wie `sheathe`.
   */
  sheatheSabre(on: boolean, grip = 0.3) {
    if (!this.scabbard) { this.sheathe(on, grip, false); return; }
    const a = this.sabreAnim;
    if (!on) {
      if (a.t >= 0) { this.cancelSabreAnim(); return; }
      if (this.sheath) { this.sheathe(false); this.emitSheath('draw'); }
      return;
    }
    if (this.sheath || a.t >= 0) return;
    const o = this.sockets.node('mainHand')?.children[0] ?? null;
    if (!o) return;
    a.t = 0; a.obj = o; a.grip = grip;
    a.p0.copy(o.position); a.q0.copy(o.quaternion); a.s0.copy(o.scale);
  }

  /**
   * 4.93B-1: Rückstecken ohne Wirbel (Ultimate-Finisher: die Klinge gleitet nur noch in die Scheide); `finishSheath` rastet sofort ein (Klick
   * genau im Takt der Regie)
   */
  sheatheSabreQuick(grip = 0.3) {
    this.sheatheSabre(true, grip);
    const a = this.sabreAnim;
    if (a.t >= 0 && a.t < SABRE_TUNING.sheathSpin) a.t = SABRE_TUNING.sheathSpin;
  }
  /** 4.93B-1-Overhaul: Iai-Haltung der Sturmflut – die Klinge steckt sofort (ohne Wirbel, ohne Klick) in der Hüftscheide */
  iaiReady() {
    if (!this.scabbard) return;
    this.cancelSabreAnim();
    if (!this.sheath) this.sheathe(true, 0.3, false);
  }

  /**
   * 4.93B-1-Overhaul: Rückstecken genau nach dem Fortschritt der Regie (0 … 1 über 0,65 s Echtzeit, unabhängig von der Zeitlupe): die Klinge
   * gleitet langsam und kontrolliert in die Scheide; den Klick setzt `finishSheath`
   */
  sheathProgress(u: number) {
    const a = this.sabreAnim;
    if (a.t < 0) { if (this.sheath) return; this.sheatheSabre(true, 0.3); }
    if (a.t < 0) return;
    a.manual = true;
    const S = SABRE_TUNING.sheathSpin, D = SABRE_TUNING.sheathDur;
    a.t = S + Math.max(0, Math.min(0.999, u)) * (D - S);
    this.stepSabreAnim(0);
  }

  finishSheath() {
    const a = this.sabreAnim;
    a.manual = false;
    if (a.t < 0) { if (!this.sheath && this.scabbard) { this.sheathe(true, 0.3, false); this.emitSheath('click'); } return; }
    a.t = SABRE_TUNING.sheathDur + 1;
    this.stepSabreAnim(0);
  }

  /** Rücksteck-Animation abbrechen (Angriff, neue Waffe): die Klinge liegt wieder in der Hand */
  private cancelSabreAnim() {
    const a = this.sabreAnim;
    if (a.t < 0) return;
    if (a.obj) { a.obj.position.copy(a.p0); a.obj.quaternion.copy(a.q0); a.obj.scale.copy(a.s0); }
    a.t = -1; a.obj = null; a.manual = false;
  }

  /** je Bild: Wirbel, Gleiten, Einrasten */
  private stepSabreAnim(dt: number) {
    const a = this.sabreAnim, o = a.obj;
    if (a.t < 0 || !o) return;
    const slot = o.parent, sc = this.scabbard;
    if (!slot || !sc) { this.cancelSabreAnim(); return; }
    if (!a.manual) a.t += dt;
    const D = SABRE_TUNING.sheathDur, S = SABRE_TUNING.sheathSpin;
    if (a.t < S) {
      // Klingen-Wirbel aus dem Handgelenk: eine volle Drehung um die Querachse der Hand
      const w = a.t / S, e = w * w * (3 - 2 * w);
      o.position.copy(a.p0); o.scale.copy(a.s0);
      o.quaternion.copy(a.q0).multiply(_sab.Q.setFromAxisAngle(_xAxis, -Math.PI * 2 * e));
      return;
    }
    if (a.t < D) {
      // die Klinge gleitet aus der Hand in die Scheide: Weltlage überblenden, als Kind der Hand gesetzt
      const w = (a.t - S) / Math.max(1e-3, D - S), e = w * w * (3 - 2 * w);
      _sab.M.compose(a.p0, a.q0, a.s0).premultiply(slot.matrixWorld).decompose(_sab.PA, _sab.QA, _sab.SA);
      sc.updateWorldMatrix(true, false);
      sc.matrixWorld.decompose(_sab.PB, _sab.QB, _sab.SB);
      _sab.SB.multiplyScalar((o.userData.tuneS as number | undefined) ?? 1);
      _sab.PA.lerp(_sab.PB, e); _sab.QA.slerp(_sab.QB, e); _sab.SA.lerp(_sab.SB, e);
      _sab.M.compose(_sab.PA, _sab.QA, _sab.SA).premultiply(_sab.MI.copy(slot.matrixWorld).invert());
      _sab.M.decompose(o.position, o.quaternion, o.scale);
      return;
    }
    // eingerastet: Hand-Lage zurück (sheathe merkt sie sich), dann in die Scheide und Klick
    o.position.copy(a.p0); o.quaternion.copy(a.q0); o.scale.copy(a.s0);
    a.t = -1; a.obj = null;
    this.sheathe(true, a.grip, false);
    this.emitSheath('click');
  }

  /**
   * Klingen-Leuchten (Gezeiten-Rhythmus, 0 … 1,5): Azur-Eigenleuchten auf Klinge und Schneide des Säbels, das mit jedem Stapel heller über das
   * Fresnel-Randlicht hinaus glüht. Eigene Materialkopien je Figur (`cloneToon`: dasselbe Shader-Programm), nie das geteilte Material färben.
   */
  setBladeGlow(k: number, color: ColorRepresentation = SABRE_GLOW) {
    const v = !(k > 0.01) ? 0 : Math.min(1.5, k);
    if (Math.abs(v - this.bladeGlowK) < 0.01) return;
    this.bladeGlowK = v;
    const r = this.sockets.node('mainHand')?.children[0] ?? this.sheath?.items.find((it) => it.side === 'r')?.obj ?? null;
    if (!r) return;
    _sab.C.set(color);
    r.traverse((o) => {
      const m = o as Mesh;
      const role = m.userData?.role;
      if (!m.isMesh || (role !== 'steel' && role !== 'edge') || Array.isArray(m.material)) return;
      let mat = m.material as MeshToonMaterial;
      if (!mat.emissive) return;
      if (!this.fxMats.includes(mat)) {
        if (v === 0) return;
        m.userData.baseEmissive ??= mat.emissive.clone();
        mat = cloneToon(mat);
        this.fxMats.push(mat);
        m.material = mat;
      }
      const base = m.userData.baseEmissive as Color | undefined;
      mat.emissive.copy(_sab.C).multiplyScalar(v * (role === 'edge' ? 1.1 : 0.5));
      if (base) mat.emissive.add(base);
    });
  }

  /** 4.6G: weggesteckte Waffen (Rücken-Socket) samt ihrer Lage in der Hand */
  private sheath: { grip: number; all: boolean; items: { obj: Object3D; side: 'l' | 'r'; pos: V3; quat: Quaternion; scale: V3; visible: boolean }[] } | null = null;

  /** Stecken die Waffen gerade weg? */
  get sheathed() { return !!this.sheath; }

  /**
   * Waffen wegstecken (true) oder wieder in die Hände nehmen (false). Klingen (`userData.bladeLen`) wandern auf den Socket `backWeapon`:
   * Griff über der rechten Schulter, Doppelklingen gekreuzt, Abstand zum Rücken nach der äußersten Kleidung; unter einem Umhang oder
   * Schultermantel liegen sie verdeckt. Schilde liegen flach auf dem Rücken. `all`: auch Fäuste und Fokus-Kugeln ablegen (am Steuer).
   * `grip`: Handhaltung ohne Waffe (0,8 = am Steuerrad). Billig, wenn sich nichts ändert (je Bild aufrufbar).
   */
  sheathe(on: boolean, grip = 0.3, all = false) {
    if (!on) { if (this.sheath) this.unsheatheNow(); return; }
    if (this.sheath && this.sheath.grip === grip && this.sheath.all === all) return;
    if (this.sheath) this.unsheatheNow();
    const back = this.rigX?.sockets.get('backWeapon') ?? null;
    const slots = { r: this.sockets.node('mainHand'), l: this.sockets.node('offHand') };
    const held = { r: slots.r?.children[0] ?? null, l: slots.l?.children[0] ?? null };
    const blade = (o: Object3D | null) => !!o && typeof o.userData.bladeLen === 'number';
    // 4.93B-1: der Säbel steckt in der Hüftscheide – ein Parierdolch daneben liegt dann allein (nicht gekreuzt) auf dem Rücken
    const hip = this.sabre && !!this.scabbard;
    const double = blade(held.r) && blade(held.l) && !hip;
    const covered = !!this.rigX?.cloth?.isOn('cape');
    const clear = this.sheathClear();
    const items: NonNullable<Character['sheath']>['items'] = [];
    this.dropTrails();
    for (const side of ['r', 'l'] as const) {
      const o = held[side];
      if (!o) continue;
      const wide = !!o.userData.wide;
      // 4.9.5b: Stäbe und Zepter (`carryLen`) quer über den Rücken, das Buch (`carryFlat`) an die rechte Hüfte – auch in der Hafen-Haltung
      const carry = typeof o.userData.carryLen === 'number', flat = !!o.userData.carryFlat;
      const heroK = o.userData.heroWeapon ? HERO_SCABBARD_SCALE : 1;
      // Fit-Studio: Größe der Waffe (`tuneS`) und Zusatz-Lage weggesteckt (`holster`; Klingen in der Scheide folgen der Scheide)
      const ts = (o.userData.tuneS as number | undefined) ?? 1, hk = heroK * ts;
      const holsterT = weaponTune(o.userData.heroWeapon as string | undefined)?.holster ?? null;
      const hs = this.hipScab[side];
      const hipR = flat ? this.rigX?.sockets.get('hipRight') ?? null : null;
      if (!blade(o) && !wide && !carry && !flat && !all) continue;
      items.push({ obj: o, side, pos: o.position.clone(), quat: o.quaternion.clone(), scale: o.scale.clone(), visible: o.visible });
      if (hip && side === 'r' && blade(o)) {
        this.scabbard!.add(o);
        o.position.set(0, 0, 0);
        o.quaternion.identity();
        o.scale.setScalar(ts);
        o.visible = true;
      } else if (hs && blade(o) && o.userData.hipScab === hs.userData.heroScab) {
        // Langschwert, Doppelklinge: in die eigene Hüftscheide (derselbe Raum wie die Klinge in der Hand)
        hs.add(o);
        o.position.set(0, 0, 0);
        o.quaternion.identity();
        o.scale.setScalar(ts);
        o.visible = true;
      } else if (back && blade(o)) {
        // Meshy-Klingen im Maß der Hand (Halterung 0,8): der Großschwert-Griff ragt so weit über die Schulter wie gezogen
        const p = sheathPose((o.userData.bladeLen as number) * hk, side, double, clear);
        back.add(o);
        o.position.set(p.hx, p.hy, p.z);
        o.quaternion.setFromAxisAngle(_zAxis, p.rotZ);
        o.scale.setScalar(hk);
        holsterTune(o, holsterT);
        o.visible = !covered;
      } else if (back && carry) {
        // Stab: Kopf über der rechten Schulter, Mitte des Stabs zwischen den Schulterblättern
        const top = ((o.userData.carryTop as number | undefined) ?? 0.8) * hk, bot = ((o.userData.carryBot as number | undefined) ?? -0.4) * hk;
        const c = (top + bot) / 2, t = STAFF_BACK.tilt;
        back.add(o);
        o.quaternion.setFromAxisAngle(_zAxis, t);
        // 3B-Abschluss: über langem Haar (Frau) liegt der Stab weiter vom Rücken – der Orb des Schwarzloch-Zepters saß sonst im Haar
        const hairOff = this.look && isFemale(this.look) ? STAFF_BACK.hair : 0;
        // Block B: kurzes Zepter (Schwarzloch): der Orb liegt auf Schulterhöhe – beim Mann (ohne Haar-Abstand) drückte er in den Rücken
        const orbOff = !hairOff && (o.userData.carryLen as number) < 1 ? STAFF_BACK.orb : 0;
        o.position.set(Math.sin(t) * c, STAFF_BACK.y - Math.cos(t) * c, -clear - STAFF_BACK.off - hairOff - orbOff);
        o.scale.setScalar(hk);
        holsterTune(o, holsterT);
        o.visible = !covered;
      } else if (hipR && flat) {
        // Buch flach an der rechten Hüfte: Lage des Rohmodells (ohne die Hand-Lage `heroFit`, Größe wie in der Hand) über BOOK_HIP
        const fit = o.getObjectByName('heroFit');
        hipR.add(o);
        _sab.M.compose(BOOK_HIP.p, BOOK_HIP.q, _sab.SA.setScalar(hk * (fit ? Math.abs(fit.scale.y) : 1)));
        if (fit) _sab.M.multiply(_sab.MI.copy(fit.matrix).invert());
        _sab.M.decompose(o.position, o.quaternion, o.scale);
        holsterTune(o, holsterT);
        o.visible = true;
      } else if (back && wide) {
        // Schild flach zwischen den Schulterblättern (Rand nach oben), unter dem Umhang verdeckt
        back.add(o);
        o.position.set(0, -0.06, -clear - 0.02);
        o.quaternion.setFromAxisAngle(_yAxis, Math.PI / 2);
        o.scale.setScalar(0.8);
        o.visible = !covered;
      } else o.visible = false;
    }
    this.sheath = { grip, all, items };
    for (const side of ['r', 'l'] as const) {
      const still = slots[side]?.children[0];
      this.rigX?.setHandTune(side, still && still.visible ? weaponTune(still.userData.heroWeapon as string | undefined)?.fingers?.[side] ?? null : null);
      this.rigX?.setHand(side, still && still.visible ? (still.userData.handPose as HandPoseId | undefined) ?? 'griff' : grip >= 0.95 ? 'faust' : grip >= 0.6 ? 'steuer' : 'offen');
    }
  }

  /** Weggesteckte Waffen sofort zurück in ihre Halterungen (Lage wie vorher) */
  private unsheatheNow() {
    const sh = this.sheath;
    if (!sh) return;
    this.sheath = null;
    for (const it of sh.items) {
      const slot = this.sockets.node(it.side === 'r' ? 'mainHand' : 'offHand');
      if (!slot) { disposeObject(it.obj); continue; }
      slot.add(it.obj);
      it.obj.position.copy(it.pos);
      it.obj.quaternion.copy(it.quat);
      it.obj.scale.copy(it.scale);
      it.obj.visible = it.visible;
      this.rigX?.setHandTune(it.side, it.visible ? weaponTune(it.obj.userData.heroWeapon as string | undefined)?.fingers?.[it.side] ?? null : null);
      this.rigX?.setHand(it.side, (it.obj.userData.handPose as HandPoseId | undefined) ?? 'griff');
    }
  }

  /** Abstand der Rückenwaffe zum Rücken: äußerste getragene Schicht am Oberkörper */
  private sheathClear() {
    let c = SHEATH.clear.haut;
    for (const k of this.worn) c = Math.max(c, SHEATH.clear[k === 'kuerass' ? 'ruestung' : k] ?? 0);
    return c;
  }

  /** Figur entfernen und alles freigeben, was nur ihr gehört (Kleidung, Hut, Waffen, Skelett-Daten) */
  dispose() {
    this.disposed = true;
    Character.moving.delete(this);
    Character.all.delete(this);
    // weggesteckte Waffen hängen am Rücken-Socket bzw. in der Hüftscheide: zurück in die Hände, damit sie mit der Figur freigegeben werden
    this.cancelSabreAnim();
    this.unsheatheNow();
    if (this.scabbard) { this.scabbard.removeFromParent(); disposeObject(this.scabbard); this.scabbard = null; }
    for (const k of ['r', 'l'] as const) { const sc = this.hipScab[k]; if (sc) { sc.removeFromParent(); disposeObject(sc); this.hipScab[k] = null; } }
    this.rigX?.sockets.clear();
    Character.lamped.delete(this);
    unregisterCulled(this.holder);
    this.lamp?.removeFromParent();
    this.lamp = null;
    this.dropTrails();
    // Effekt-Kopien gehören nur dieser Figur (hängen sie gerade nicht an einem Netz, hier freigeben)
    for (const m of this.fxMats) disposeMaterial(m);
    this.fxMats = [];
    this.fxU = [];
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.rig);
    this.undress();
    // Block C2: Gesichts-Leinwand und ihre Textur gehören der Figur
    this.heroDress.face.dispose();
    disposeRig(this.holder);
  }
}

const _zAxis = new V3(0, 0, 1), _yAxis = new V3(0, 1, 0), _xAxis = new V3(1, 0, 0);

/** 4.93B-1: Azur des Klingen-Leuchtens (Gezeiten-Rhythmus) */
const SABRE_GLOW = '#00E5FF';
/**
 * Lage der Hüftscheide im Socket `hipLeft` (+Z vorn, +Y oben, +X zur linken Körperseite, m): die Mündung sitzt vorn an der linken Hüfte, die
 * Klinge (lokal +Y) läuft schräg nach hinten unten und leicht nach außen, die Krümmung (lokal +X) zeigt nach unten-vorn – die Spitze hebt sich.
 */
const SCABBARD_POS = new V3(0.07, -0.04, 0.1);
/** Lage der Meshy-Hüftscheide (Meshy-Körper: Arme hängen enger an der Hüfte als bei der alten Grundfigur; gemessen in der Hafen-Haltung an Mann und Frau) */
const HERO_SCABBARD_POS = new V3(0.05, -0.07, 0.17);
/** Maßstab der Meshy-Hüftscheide = Maßstab der Handhalterung (`heroKit`/`vroid`: 0,8) */
const HERO_SCABBARD_SCALE = 0.8;
/** Block B: beim Mann liegt der Hüft-Socket näher an Becken und Oberschenkel – Scheide (samt gesteckter Klinge) 3 cm weiter nach außen */
const HERO_SCABBARD_MALE_OUT = 0.03;
const SCABBARD_Q = (() => {
  const y = new V3(0.1, -0.55, -0.83).normalize();
  const x = new V3(0, -0.83, 0.55);
  x.sub(y.clone().multiplyScalar(x.dot(y))).normalize();
  const z = new V3().crossVectors(x, y).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
})();
/** 4.9.5b: Lage der Hüftscheiden der Meshy-Klingen im Socket `hipLeft` (rechte Klinge; die linke Doppelklinge gespiegelt an `hipRight`) */
const HIP_SCAB_FIT: Partial<Record<HeroWeaponId, { p: [number, number, number]; q: Quaternion }>> = {
  w_saebel: { p: [HERO_SCABBARD_POS.x, HERO_SCABBARD_POS.y, HERO_SCABBARD_POS.z], q: SCABBARD_Q },
  w_langschwert: { p: [HERO_SCABBARD_POS.x, HERO_SCABBARD_POS.y, HERO_SCABBARD_POS.z], q: SCABBARD_Q },
  w_doppelklinge: { p: [HERO_SCABBARD_POS.x, HERO_SCABBARD_POS.y, HERO_SCABBARD_POS.z], q: SCABBARD_Q },
};
/**
 * Block C1 – Hüftscheide unter einem langen Umhang (Socket-Raum, m): die Rückenbahn hängt links hinten 15 – 20 cm hinter dem Hüft-Socket.
 * `tipZ` = so weit hinten darf die Scheidenspitze höchstens liegen, `out` = Anteil nach außen (weg vom Oberschenkel), `floor` = Boden unter
 * dem Socket je Grundfigur, `clear` = Mindesthöhe der Spitze über dem Boden (lange Klingen hängen dafür etwas flacher).
 */
const CAPE_SCAB = { tipZ: -0.11, out: 0.05, floor: { male: 0.98, female: 0.905 }, clear: 0.1 };
const _capeD = new V3(), _capeN = new V3(), _capeQ = new Quaternion();
/**
 * Scheide steil stellen: gedreht wird um den Griff der gesteckten Klinge (Ursprung der Scheide – die Hand findet ihn an derselben Stelle),
 * die Spitze bleibt unter der Bahn. Vor der Fit-Studio-Zusatzlage (`scabTune`) und vor dem Spiegeln der linken Doppelklinge aufrufen.
 */
function steepUnderCape(sc: Object3D, female: boolean) {
  const L = ((sc.userData.tipY as number | undefined) ?? 0.86) * Math.abs(sc.scale.y);
  if (!(L > 0.05)) return;
  // waagrechter Weg nach hinten bis zur erlaubten Spitzenlage, mindestens so steil, dass die Spitze über dem Boden bleibt
  const back = Math.max(0, Math.min(0.9 * L, sc.position.z - CAPE_SCAB.tipZ));
  let drop = Math.sqrt(Math.max(L * L - back * back, 0)) * Math.sqrt(1 - CAPE_SCAB.out * CAPE_SCAB.out);
  const room = sc.position.y + (female ? CAPE_SCAB.floor.female : CAPE_SCAB.floor.male) - CAPE_SCAB.clear;
  if (drop > room) drop = Math.max(room, 0.3 * L);
  const dy = -drop / L, dx = CAPE_SCAB.out;
  _capeN.set(dx, dy, -Math.sqrt(Math.max(1 - dy * dy - dx * dx, 0)));
  _capeD.set(0, 1, 0).applyQuaternion(sc.quaternion);
  // nur steiler, nie flacher als die Grundlage
  if (_capeN.y >= _capeD.y) return;
  sc.quaternion.premultiply(_capeQ.setFromUnitVectors(_capeD, _capeN));
}
/** 4.9.5b: Stab auf dem Rücken (Socket `backWeapon`): Neigung aus der Senkrechten (Kopf zur rechten Schulter), Höhe der Stabmitte, Abstand */
const STAFF_BACK = { tilt: 0.42, y: -0.06, off: 0.035, hair: 0.075, orb: 0.035 };
/** 3B-Abschluss: Hüft-Laterne hinter der Hand bzw. hinter zwei Scheiden (Socket-Raum: z nach hinten negativ, out < 0 = etwas zur Wirbelsäule hin) */
const LAMP_BACK = { hand: -0.15, both: -0.17, out: -0.03, side: 0.035 };
/** 4.9.5b: Buch an der rechten Hüfte (Socket `hipRight`, Raum des Rohmodells: Buchdeckel flach am Oberschenkel) */
const BOOK_HIP = { p: new V3(-0.1, -0.1, 0.0), q: new Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.PI / 2) };
/** Fit-Studio: Zusatz-Lage weggesteckt – Verschieben im Raum der Halterung, Drehen um den Waffen-Ursprung (Grad) */
function holsterTune(o: Object3D, t: PlaceTune | null) {
  if (!t) return;
  o.position.x += t.p[0]; o.position.y += t.p[1]; o.position.z += t.p[2];
  o.quaternion.multiply(_tuneQ.setFromEuler(_tuneE.set(t.r[0] * TUNE_D2R, t.r[1] * TUNE_D2R, t.r[2] * TUNE_D2R)));
}
/** Fit-Studio: Zusatz-Lage einer Hüftscheide (gleiche Regel wie weggesteckt) */
const scabTune = holsterTune;
const TUNE_D2R = Math.PI / 180;
const _tuneQ = new Quaternion();
const _tuneE = new Euler();
/** wiederverwendete Rechenobjekte der Scheiden-Regie (keine Speicheranforderung je Bild) */
const _sab = { P: new V3(), PA: new V3(), PB: new V3(), SA: new V3(), SB: new V3(), Q: new Quaternion(), QA: new Quaternion(), QB: new Quaternion(), M: new Matrix4(), MI: new Matrix4(), C: new Color() };

/**
 * Geometrie freigeben, die ihre Punktdaten mit der Grundfigur teilt: nur was der Figur allein gehört.
 * Die geteilten Puffer werden vorher abgehängt (dispose() gäbe sonst deren Grafikspeicher frei); die Dreiecksliste
 * bleibt nur dran, wenn sie verworfen ist und mit freigegeben werden soll.
 */
function releaseShared(g: BufferGeometry, freeIndex: boolean, own: string[] = []) {
  for (const name of Object.keys(g.attributes)) if (!own.includes(name)) g.deleteAttribute(name);
  if (!freeIndex) g.setIndex(null);
  g.dispose();
}

/** Kleidung teilt Lage, Gewichte und Dreiecksliste: nur die eigenen Farben freigeben */
function releaseGarment(m: SkinnedMesh, freeIndex: boolean) {
  const g = m.geometry;
  for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'stripe', 'rimD', 'capeK']) g.deleteAttribute(name);
  if (!freeIndex) g.setIndex(null);
  disposeObject(m);
}

/** Figur samt Skelett-Texturen (eine je Klon) freigeben; geteilte Netze der Grundfigur bleiben */
function disposeRig(root: Object3D) {
  const skeletons = new Set<Skeleton>();
  root.traverse((o) => { const sm = o as SkinnedMesh; if (sm.isSkinnedMesh) skeletons.add(sm.skeleton); });
  for (const s of skeletons) s.dispose();
  disposeObject(root);
}

// 4.9.5b: geladene Meshy-Waffe → alle lebenden Figuren tauschen ihre Platzhalter
onHeroWeaponLoaded(() => { for (const c of [...Character.all]) c.refitHeroWeapons(); });
