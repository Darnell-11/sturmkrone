// Patch 4.9.5 – Hero-Figuren im Spiel.
//  • Skelett ohne Download (data/heroSkeleton.ts): jede Figur hat Knochen, Sockets und Waffenhalterungen schon vor dem Hauptmenü.
//  • Körper, Kleidung, Frisuren und Bärte aus public/assets/characters/hero495/ – geladen erst NACH dem Hauptmenü und nur, was eine Figur trägt.
//  • Ein gemeinsames Shader-Programm für Haut, Stoff, Leder, Stahl und Haar (Toon mit Farb-, Relief- und ORM-Karte, doppelseitig, 18 Morph-Ziele);
//    der Bart ist das einzige Zusatzprogramm (Strähnen-Daten über `extendToon`).
//  • Haut unter der Kleidung wird nicht gezeichnet: je Kleidungs-Kombination ein verdichtetes Körpernetz (nur sichtbare Punkte), geteilt von allen
//    Figuren mit derselben Kombination (die Morph-Textur bleibt so klein und entsteht je Kombination nur einmal).
import { surfaceDetail, type DetailKind } from './heroSurfaceDetail';
import { HERO_CLOTH_TINT } from '../../data/heroClothTint';
import { keepBackHull } from '../../gear600/backLay';
import { FigureCloth, weighGrid } from '../../gear600/clothFigure';
import type { ClothGridData } from '../../gear600/clothSolve';
import { LIFT_UNIT, liftDir, liftOf, type CapeLift } from '../../gear600/capeLift';
import { patchWear, type WearPatch, type WearVest } from '../../gear600/wearPatch';
import { clothTintOf, type ClothTintUniforms } from '../../render/clothTintGlsl';
import {
  AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, ImageBitmapLoader, Matrix4, NoColorSpace, Object3D, Quaternion,
  RepeatWrapping, SRGBColorSpace, Skeleton, SkinnedMesh, Texture, TextureLoader, Vector3,
  type Material, type MeshStandardMaterial, type TypedArray,
} from 'three';
import { HERO_ARM_BULK, HERO_ARM_SHIFT, HERO_SKELETON } from '../../data/heroSkeleton';
import { decodeShape, heroHairColor, heroOutfit, morphWeights, outfitFiles, HERO_FILE_KEYS, HERO_KEYS, HERO_SLIDERS, type HeroItem, type HeroOutfit, type HeroSurface } from '../../data/heroWear';
import { genderOf, type CharacterLook, type Gender } from '../../data/characterParts';
import { beardHexOf, hasFaceCanvas, HERO_SKIN_REF, paintOf } from '../../data/heroFaceData';
import { preload } from '../../core/preload';
import { smoothstep } from '../../core/mathUtil';
import { markShared } from '../../render/dispose';
import { extendToon, LAYERED, ONE_SIDED, toon, type Surface } from '../../render/toon';
import { capImage, capSceneTextures, closeAfterUpload, figureTex, loadFigureBitmap } from '../../render/figureTex';
import { applyFaceFields, heroAnisotropy, HeroFace, loadFaceTex, type FaceExtra } from './heroFace';
import { boneCorrections, retargetClip, slotTurn, type RetargetCtx } from './vroid';

const BASE = `${import.meta.env.BASE_URL}assets/characters/hero495/`;
/** 6.0: eigene Karten neben den geschützten Urdateien */
const BASE600 = `${import.meta.env.BASE_URL}assets/gear600/wear/`;
const v1 = new Vector3();

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Grundfigur

/** Waffenhalterung relativ zur Hand */
export interface HeroSlot { pos: Vector3; quat: Quaternion; scale: number }

/**
 * Grundfigur (Mann 1,76 m / Frau 1,60 m): Skelett-Vorlage aus den Daten, übertragene Animationen (sobald die KayKit-Quelle nach dem Menü geladen
 * ist) und Waffenhalterungen. Knochennamen wie die VRoid-Figuren bis 4.9.4 (J_Bip_…): Sockets, Rig und Animations-Übertragung bleiben gleich.
 */
export class HeroBase {
  readonly template = new Group();
  readonly hipH: number;
  readonly female: boolean;
  readonly height: number;
  slot: Record<'l' | 'r', HeroSlot>;
  private corr = new Map<string, Quaternion>();
  private src: { rig: Object3D; clips: Map<string, AnimationClip> } | null = null;
  private clips = new Map<string, AnimationClip>();
  private rctx: RetargetCtx | null = null;
  /** 4.9.6b: Mocap-Clips dieser Grundfigur (Name `mc:<id>`, schon auf das J_Bip-Skelett gebacken – keine Übertragung); null bis geladen */
  mocap: Map<string, AnimationClip> | null = null;

  constructor(readonly sex: Gender) {
    this.female = sex === 'female';
    this.height = sex === 'female' ? 1.6 : 1.76;
    // glTF schaut nach −Z, unsere Figuren nach +Z
    const inner = new Object3D();
    inner.name = 'HeroRoot';
    inner.rotation.y = Math.PI;
    this.template.add(inner);
    const nodes: Object3D[] = [];
    for (const j of HERO_SKELETON[sex]) {
      const n = j.parent < 0 ? new Object3D() : new Bone();
      n.name = j.name;
      n.position.fromArray(j.t);
      n.quaternion.fromArray(j.r);
      n.scale.fromArray(j.s);
      (j.parent < 0 ? inner : nodes[j.parent]).add(n);
      nodes.push(n);
    }
    // 4.9.5b 3B: Grund- und Mittelglied der Meshy-Finger bekommen eigene Gelenke (Mittel- und Endglied), entlang der Fingerachse (+Y)
    for (const S of ['L', 'R']) {
      let parent = this.template.getObjectByName(`J_Bip_${S}_Middle1`);
      if (!parent) continue;
      FINGER_SEG.len.forEach((len, i) => {
        const b = new Bone();
        b.name = `J_Bip_${S}_Middle1_${i + 2}`;
        b.position.set(0, len, 0);
        parent!.add(b);
        parent = b;
      });
    }
    // Daumen der Meshy-Hand: eigenes Gelenk am Handknochen (die Haut des Daumens hing starr an der Hand, die Faust zeigte den Daumen nach oben)
    for (const S of ['L', 'R']) {
      const hand = this.template.getObjectByName(`J_Bip_${S}_Hand`);
      if (!hand || !this.template.getObjectByName(`J_Bip_${S}_Middle1`)) continue;
      const b = new Bone();
      b.name = `J_Bip_${S}_ThumbM`;
      b.position.fromArray(thumbVec(THUMB_SEG.piv, S));
      b.userData.thumbAx = thumbVec(THUMB_SEG.ax, S, true);
      hand.add(b);
    }
    this.template.updateMatrixWorld(true);
    this.hipH = this.template.getObjectByName('J_Bip_C_Hips')!.getWorldPosition(v1).y;
    this.slot = { l: this.palmSlot('l'), r: this.palmSlot('r') };
  }

  /** Animationen verfügbar (Quelle geladen) */
  get ready() { return !!this.src; }

  /** Vorläufige Halterung (in der Handfläche, ohne Drehung) bis die Quelle geladen ist – Figuren sind bis dahin ohnehin unsichtbar */
  private palmSlot(s: 'l' | 'r'): HeroSlot {
    const mid = this.template.getObjectByName(s === 'l' ? 'J_Bip_L_Middle1' : 'J_Bip_R_Middle1');
    return { pos: mid ? mid.position.clone().multiplyScalar(0.75) : new Vector3(), quat: new Quaternion(), scale: 0.8 };
  }

  /** Quellfigur (KayKit-Skelett) und ihre Clips: Ausrichtungskorrektur und Waffenhalterung wie bei den Figuren bis 4.9.4 */
  attachSource(rig: Object3D, clips: Map<string, AnimationClip>, srcSlot: Vector3) {
    this.src = { rig, clips };
    this.corr = boneCorrections(rig, this.template);
    this.slot = { l: this.slotFor('l', srcSlot), r: this.slotFor('r', srcSlot) };
    this.clips.clear();
    this.rctx = null;
  }

  /** Halterung so legen, dass die Waffe in der Welt genauso liegt wie an der Quellfigur (wie `VroidBase.slotFor`) */
  private slotFor(s: 'l' | 'r', srcSlot: Vector3): HeroSlot {
    const src = this.src!.rig;
    src.updateMatrixWorld(true);
    const srcHand = src.getObjectByName(`hand${s}`)!;
    const srcNode = src.getObjectByName(`handslot${s}`);
    const local = srcNode ? srcNode.matrix.clone() : new Matrix4().compose(srcSlot, slotTurn(s), new Vector3(1, 1, 1));
    const slotWorld = new Matrix4().multiplyMatrices(srcHand.matrixWorld, local);
    const slotPos = new Vector3(), slotQuat = new Quaternion(), slotScale = new Vector3();
    slotWorld.decompose(slotPos, slotQuat, slotScale);
    const dstHand = this.template.getObjectByName(s === 'l' ? 'J_Bip_L_Hand' : 'J_Bip_R_Hand')!;
    const inv = this.restWorld(dstHand, new Quaternion()).invert();
    const handScale = dstHand.getWorldScale(new Vector3()).x;
    const mid = this.template.getObjectByName(s === 'l' ? 'J_Bip_L_Middle1' : 'J_Bip_R_Middle1');
    return { pos: mid ? mid.position.clone().multiplyScalar(0.75) : new Vector3(), quat: inv.multiply(slotQuat), scale: 0.8 / handScale };
  }

  /** Ruhe-Weltlage eines Zielknochens inklusive Ausrichtungskorrektur */
  private restWorld(d: Object3D, out: Quaternion) {
    d.getWorldQuaternion(out);
    const c = this.corr.get(d.name);
    if (c) out.premultiply(c);
    return out;
  }

  /** Welt-Ausrichtung eines Knochens in der Ruhehaltung (für die Halterungen der Sockets) */
  restQuat(bone: string): Quaternion | null {
    const b = this.template.getObjectByName(bone);
    if (!b) return null;
    this.template.updateMatrixWorld(true);
    return b.getWorldQuaternion(new Quaternion());
  }

  /** Animation nach Name (wie im KayKit-Skelett), beim ersten Abruf übertragen; null, solange die Quelle fehlt */
  clip(name: string): AnimationClip | null {
    const hit = this.clips.get(name);
    if (hit) return hit;
    const src = this.src?.clips.get(name);
    if (!src) return null;
    this.rctx ??= { srcRig: this.src!.rig, template: this.template, hipH: this.hipH, restWorld: (d, out) => this.restWorld(d, out), srcPose: null, dstPose: null };
    const c = retargetClip(this.rctx, src);
    this.clips.set(name, c);
    return c;
  }
}

/** Die beiden Grundfiguren (einmal je Seite, sofort verfügbar) */
let bases: Record<Gender, HeroBase> | null = null;
export function heroBases(): Record<Gender, HeroBase> {
  bases ??= { male: new HeroBase('male'), female: new HeroBase('female') };
  return bases;
}
export function heroBaseFor(look: CharacterLook): HeroBase { return heroBases()[genderOf(look)]; }

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Laden (nach dem Hauptmenü)

/** Ein Netz aus einer Hero-Datei: geteilte Geometrie, Bindung, Gelenke (Namen) und ob seine Gewichte schon auf die Körper-Reihenfolge zeigen */
interface HeroPart { geo: BufferGeometry; joints: string[]; ibm: Matrix4[]; bind: Matrix4; canonical: boolean; name: string;
  /** 6.0: Stoffgitter (Rock, Umhang); die Gewichte zeigen dann auf Knoten hinter der Knochenliste */
  grid?: ClothGridData }
/**
 * cover = Körperpunkte unter dem Teil (Haut dort aus, samt Futter-Punkten); lining = Futter unter Rissen der Hosen, je Punkt fünf Zahlen
 * (Hautpunkt, nächster Stoffpunkt, Anhebung x/y/z in 1/10 mm; aus tools/blender/hero495/fix495.py); liningGeo = daraus gebautes Netz (geteilt).
 */
interface HeroPiece {
  parts: HeroPart[]; cover: Uint32Array | null; lining: Int32Array | null; liningGeo?: BufferGeometry | null;
  /** 6.0: Leibchen unter offenen Hemden (gear600/wearPatch.ts), vestGeo = daraus gebautes Netz (geteilt) */
  vest?: WearVest | null; vestGeo?: BufferGeometry | null;
  /** Block C1 (Umhänge): Anhebung je Oberteil – tops = Kennungen, pts = je Punkt `6 + tops.length` Zahlen (siehe `capeOver`) */
  over?: CapeOver | null;
  /** Schaftstiefel: die Hose steckt im Schaft (`tuckedLegs`) */
  tuck?: boolean;
}
interface HeroMaps { col: Texture; nrm: Texture; orm: Texture }
/** Körper: Netze je Material (Haut, Unterhose, Oberteil), Start jedes Netzes in der Punkt-Zählung der Abdeck-Listen */
interface HeroBody { parts: (HeroPart & { role: 'skin' | 'bottoms' | 'tops'; mat: MeshStandardMaterial; offset: number })[]; joints: string[]; ibm: Matrix4[]; ibmFile: Matrix4[] }

const bodies = new Map<Gender, Promise<HeroBody>>();
const bodyDone = new Map<Gender, HeroBody>();
const pieces = new Map<string, Promise<HeroPiece | null>>();
const pieceDone = new Map<string, HeroPiece | null>();
const maps = new Map<string, Promise<HeroMaps | null>>();
const mapDone = new Map<string, HeroMaps | null>();
let beardTex: Promise<Texture | null> | null = null;
let beardDone: Texture | null | undefined;
const texLoader = new TextureLoader();

function partsOf(scene: Object3D): HeroPart[] {
  const out: HeroPart[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    markShared(m.geometry);
    alignMorphs(m);
    out.push({ geo: m.geometry, joints: m.skeleton.bones.map((b) => b.name), ibm: m.skeleton.boneInverses.slice(), bind: m.bindMatrix.clone(), canonical: false, name: (m.material as Material).name || m.name });
  });
  return out;
}

/**
 * 4.9.5b Block B: Formschlüssel strikt über ihre Namen (`morphTargetDictionary` aus den Ziel-Namen der Datei): stehen die 18 Datei-Ziele in
 * anderer Reihenfolge als `HERO_KEYS`, werden sie umsortiert – alle Netze einer Figur teilen ein Gewichtsfeld nach `HERO_KEYS`.
 */
function alignMorphs(m: SkinnedMesh) {
  const dict = m.morphTargetDictionary;
  const list = m.geometry.morphAttributes.position as BufferAttribute[] | undefined;
  if (!dict || !list || list.length !== HERO_FILE_KEYS) return;
  const order: number[] = [];
  for (let i = 0; i < HERO_FILE_KEYS; i++) { const at = dict[HERO_KEYS[i]]; if (at === undefined) return; order.push(at); }
  if (order.every((at, i) => at === i)) return;
  m.geometry.morphAttributes.position = order.map((at) => list[at]);
  const nl = m.geometry.morphAttributes.normal as BufferAttribute[] | undefined;
  if (nl?.length === list.length) m.geometry.morphAttributes.normal = order.map((at) => nl[at]);
  console.warn(`Hero-Netz ${m.name}: Formschlüssel nach Namen umsortiert`);
}

/**
 * 4.9.5b Abschluss-Lauf: linke Armgelenke als Spiegelbild der rechten (`HERO_ARM_SHIFT`). Die Vorlage (`HERO_SKELETON`) trägt die neuen Lagen,
 * hier folgen die inversen Bind-Matrizen (gleiche Drehung, verschobene Lage: ibm · T(−Δ)). Nur Matrizen, die exakt der Datei-Ruhelage des
 * Körpers entsprechen (`ref`), werden verschoben – fremde Skelette bleiben, wie sie sind. Rein, vor Finger-Gelenken und `canonize`.
 */
const ARM_SHIFT_TOL = 2e-4;
function shiftArmIbm(joints: string[], ibm: Matrix4[], sex: Gender, ref: { joints: string[]; ibm: Matrix4[] } | null) {
  const table = HERO_ARM_SHIFT[sex];
  const t = new Matrix4();
  for (let i = 0; i < joints.length; i++) {
    const d = table[joints[i]];
    if (!d) continue;
    if (ref) {
      const k = ref.joints.indexOf(joints[i]);
      if (k < 0) continue;
      const a = ibm[i].elements, b = ref.ibm[k].elements;
      let same = true;
      for (let e = 0; e < 16 && same; e++) same = Math.abs(a[e] - b[e]) <= ARM_SHIFT_TOL;
      if (!same) continue;
    }
    ibm[i] = ibm[i].clone().multiply(t.makeTranslation(-d[0], -d[1], -d[2]));
  }
}

/**
 * 4.9.5b Abschluss-Lauf: Gewichte des linken Arms eines Kleidungsteils vom eigenen rechten Arm spiegeln (nächster gespiegelter Punkt im
 * Umkreis `ARM_MIRROR.r`, Gelenknamen _R_ → _L_). Die Körper-Haut ist links ebenso aus rechts gespiegelt (armfix.py) – Haut und Ärmel beugen
 * so an derselben Stelle. Punkte ohne Gegenstück (asymmetrische Teile) behalten ihre Gewichte. Rein, einmal je Teil beim Laden.
 */
const ARM_MIRROR = { r: 0.02, names: ['UpperArm', 'LowerArm', 'Hand', 'Middle1'] } as const;
function mirrorArmWeights(p: HeroPart) {
  const jn = p.joints;
  const armL = new Set<number>(), armR = new Set<number>();
  for (const n of ARM_MIRROR.names) {
    const l = jn.indexOf(`J_Bip_L_${n}`), r = jn.indexOf(`J_Bip_R_${n}`);
    if (l >= 0) armL.add(l);
    if (r >= 0) armR.add(r);
  }
  if (!armL.size || !armR.size) return;
  // Zuordnung rechts → links (C bleibt, ein linkes Gelenk in der Quelle verwirft die Quelle)
  const remap = jn.map((n, i) => (n.includes('_R_') ? jn.indexOf(n.replace('_R_', '_L_')) : n.includes('_L_') ? -1 : i));
  const pa = p.geo.attributes.position as BufferAttribute, si = p.geo.attributes.skinIndex as BufferAttribute, sw = p.geo.attributes.skinWeight as BufferAttribute;
  if (!si || !sw) return;
  const n = pa.count, q = new Float32Array(n * 3), v = new Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(p.bind); q[i * 3] = v.x; q[i * 3 + 1] = v.y; q[i * 3 + 2] = v.z; }
  const armOf = (i: number, set: Set<number>) => {
    let w = 0;
    for (let c = 0; c < 4; c++) if (set.has(si.getComponent(i, c))) w += sw.getComponent(i, c);
    return w;
  };
  const cell = ARM_MIRROR.r, grid = new Map<string, number[]>();
  const keyOf = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let i = 0; i < n; i++) {
    if (armOf(i, armR) <= 0) continue;
    const k = keyOf(-q[i * 3], q[i * 3 + 1], q[i * 3 + 2]);
    const list = grid.get(k);
    if (list) list.push(i); else grid.set(k, [i]);
  }
  const r2 = cell * cell;
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (armOf(i, armL) <= 0) continue;
    const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2];
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell);
    let best = -1, bd = r2;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const list = grid.get(`${cx + a},${cy + b},${cz + c}`);
      if (!list) continue;
      for (const j of list) {
        const dx = -q[j * 3] - x, dy = q[j * 3 + 1] - y, dz = q[j * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d < bd) { bd = d; best = j; }
      }
    }
    if (best < 0) continue;
    let ok = true;
    for (let c = 0; c < 4 && ok; c++) if (sw.getComponent(best, c) > 0 && remap[si.getComponent(best, c)] < 0) ok = false;
    if (!ok) continue;
    for (let c = 0; c < 4; c++) {
      const w = sw.getComponent(best, c);
      si.setComponent(i, c, w > 0 ? remap[si.getComponent(best, c)] : 0);
      sw.setComponent(i, c, w);
    }
    moved++;
  }
  if (moved) { si.needsUpdate = true; sw.needsUpdate = true; }
}

/**
 * 4.9.5b Abschluss-Lauf: Kleidungsteile folgen den kräftigeren Unterarmen der Haut (`HERO_ARM_BULK`, gleiche Rechnung wie armfix.py): radialer
 * Zuwachs um die Armachse der rechten Seite (links gespiegelt) und Zusatz in den Formschlüsseln weight/thin/muscle an Hand und Fingern. Nur
 * Punkte, die am Arm hängen. Rein, einmal je Teil beim Laden (nach `mirrorArmWeights`, vor der Gelenk-Verschiebung).
 */
function interpAt(x: number, xs: readonly number[], ys: readonly number[]) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
}
function armBulk(p: HeroPart, sex: Gender, ref: { joints: string[]; ibm: Matrix4[] }) {
  const jn = p.joints, B = HERO_ARM_BULK, prof = B[sex];
  const arm = new Map<number, 'u' | 'l' | 'h' | 'f'>();
  for (const S of ['L', 'R']) for (const [n, t] of [['UpperArm', 'u'], ['LowerArm', 'l'], ['Hand', 'h'], ['Middle1', 'f']] as const) {
    const i = jn.indexOf(`J_Bip_${S}_${n}`);
    if (i >= 0) arm.set(i, t);
  }
  if (!arm.size) return;
  const m = new Matrix4(), jp = (name: string, out: Vector3) => {
    const k = ref.joints.indexOf(name);
    return k >= 0 ? out.setFromMatrixPosition(m.copy(ref.ibm[k]).invert()) : null;
  };
  const E = new Vector3(), H = new Vector3(), M = new Vector3();
  if (!jp('J_Bip_R_LowerArm', E) || !jp('J_Bip_R_Hand', H) || !jp('J_Bip_R_Middle1', M)) return;
  const u = H.clone().sub(E), Lf = u.length(); u.normalize();
  const uh = M.clone().sub(H), Lh = uh.length(); uh.normalize();
  const sR = Math.sign(H.x) || -1, edge = Math.abs(E.x) - 0.05;
  const pa = p.geo.attributes.position as BufferAttribute, na = p.geo.attributes.normal as BufferAttribute | undefined;
  const si = p.geo.attributes.skinIndex as BufferAttribute, sw = p.geo.attributes.skinWeight as BufferAttribute;
  if (!si || !sw) return;
  const morph = p.geo.morphAttributes.position as BufferAttribute[] | undefined;
  // Reihenfolge nach HERO_KEYS (weight, thin, muscle) nur bei vollständigen Datei-Zielen (alignMorphs)
  const mk = morph && morph.length === HERO_FILE_KEYS ? morph : null;
  const bind = p.bind, inv = p.bind.clone().invert();
  const X = new Vector3(), r1 = new Vector3(), r2 = new Vector3(), d = new Vector3(), nv = new Vector3();
  let moved = 0;
  for (let i = 0; i < pa.count; i++) {
    let wa = 0, wh = 0, wf = 0;
    for (let c = 0; c < 4; c++) {
      const t = arm.get(si.getComponent(i, c));
      if (!t) continue;
      const w = sw.getComponent(i, c);
      wa += w;
      if (t === 'h') wh += w; else if (t === 'f') wf += w;
    }
    if (wa < 0.85) continue;
    X.fromBufferAttribute(pa, i).applyMatrix4(bind);
    const left = X.x * sR < 0;
    if (left) X.x = -X.x;
    if (X.x * sR < edge) continue;
    const s = r1.copy(X).sub(E).dot(u);
    r1.addScaledVector(u, -s);
    const s2 = r2.copy(X).sub(H).dot(uh);
    r2.addScaledVector(uh, -s2);
    if (s2 > Lh) continue;
    const kfa = interpAt(Math.min(1, Math.max(0, s / Lf)), B.at.fa, prof.fa) * smoothstep(-0.03, 0.04, s);
    const khd = interpAt(Math.min(1, Math.max(0, s2 / Lh)), B.at.hd, prof.hd);
    const bl = smoothstep(Lf - 0.015, Lf + 0.015, s), kw = smoothstep(0.85, 0.98, wa);
    d.copy(r1).multiplyScalar(kfa * (1 - bl) * kw).addScaledVector(r2, khd * bl * kw);
    if (left) d.x = -d.x;
    if (d.lengthSq() > 1e-12) {
      const len = d.length();
      d.transformDirection(inv).multiplyScalar(len);
      pa.setXYZ(i, pa.getX(i) + d.x, pa.getY(i) + d.y, pa.getZ(i) + d.z);
      moved++;
    }
    if (mk && na && (wh > 0 || wf > 0)) {
      nv.fromBufferAttribute(na, i);
      const fat = B.fat.k * (B.fat.hand * wh + B.fat.finger * wf) * B.fat.m, mus = B.mus.k * (B.mus.hand * wh + B.mus.finger * wf) * prof.muscle;
      const add = (a: BufferAttribute, k: number) => a.setXYZ(i, a.getX(i) + nv.x * k, a.getY(i) + nv.y * k, a.getZ(i) + nv.z * k);
      add(mk[0], fat); add(mk[1], fat * B.fat.thin); add(mk[2], mus);
    }
  }
  if (moved) {
    pa.needsUpdate = true;
    if (p.geo.boundingSphere) p.geo.computeBoundingSphere();
    if (p.geo.boundingBox) p.geo.computeBoundingBox();
  }
}

/** Gewichte eines Teils auf die Gelenk-Reihenfolge des Körpers umschreiben (gleiche Ruhelage vorausgesetzt), sonst eigenes Skelett */
function canonize(p: HeroPart, body: HeroBody) {
  const map = p.joints.map((n) => body.joints.indexOf(n));
  if (map.some((i) => i < 0)) return;
  for (let i = 0; i < map.length; i++) {
    const a = p.ibm[i].elements, b = body.ibm[map[i]].elements;
    for (let k = 0; k < 16; k++) if (Math.abs(a[k] - b[k]) > 2e-4) return;
  }
  const si = p.geo.attributes.skinIndex as BufferAttribute;
  if (map.some((m, i) => m !== i)) {
    for (let v = 0; v < si.count; v++) for (let c = 0; c < 4; c++) si.setComponent(v, c, map[si.getComponent(v, c)] ?? 0);
    si.needsUpdate = true;
  }
  p.canonical = true;
}

/**
 * Finger der Meshy-Hand (4.9.5b Block B): das Meshy-Skelett hat je Hand nur EIN Fingergelenk (`J_Bip_*_Middle1`), die Haut hing ganz am
 * Handknochen – die Hand blieb offen, eine Waffe lag nur in der Handfläche. Die vier Finger (alles vor der Knöchellinie, ohne Daumen und
 * Daumenballen) hängen jetzt weich an diesem Gelenk: die Griff-Haltungen des Rigs schließen die Hand um den Waffengriff. Rein, einmal je Körper.
 */
export const FINGER_CURL = { u0: -0.005, u1: 0.01, probe: 0.045, thumb0: 0.008, thumb1: 0.001 } as const;

function fingerWeights(body: HeroBody) {
  const pH = new Vector3(), pM = new Vector3(), dir = new Vector3(), sAx = new Vector3(), v = new Vector3(), m = new Matrix4();
  for (const S of ['L', 'R']) {
    const iH = body.joints.indexOf(`J_Bip_${S}_Hand`), iM = body.joints.indexOf(`J_Bip_${S}_Middle1`);
    if (iH < 0 || iM < 0) continue;
    pH.setFromMatrixPosition(m.copy(body.ibm[iH]).invert());
    pM.setFromMatrixPosition(m.copy(body.ibm[iM]).invert());
    dir.copy(pM).sub(pH);
    if (dir.lengthSq() < 1e-8) continue;
    dir.normalize();
    // quer über die Handfläche (der Daumen liegt auf der −s-Seite)
    sAx.set(0, 0, 1).addScaledVector(dir, -dir.z).normalize();
    for (const part of body.parts) {
      if (part.role !== 'skin') continue;
      const pa = part.geo.attributes.position as BufferAttribute, si = part.geo.attributes.skinIndex as BufferAttribute, sw = part.geo.attributes.skinWeight as BufferAttribute;
      const n = pa.count;
      const u = new Float32Array(n), sv = new Float32Array(n), wh = new Float32Array(n);
      // Kante des Zeigefingers: kleinstes s weit vor den Knöcheln (dorthin reicht kein Daumen)
      let edge = Infinity;
      for (let i = 0; i < n; i++) {
        for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === iH) wh[i] += sw.getComponent(i, c);
        if (wh[i] <= 0.02) continue;
        v.fromBufferAttribute(pa, i).applyMatrix4(part.bind).sub(pM);
        u[i] = v.dot(dir); sv[i] = v.dot(sAx);
        if (u[i] > FINGER_CURL.probe && sv[i] < edge) edge = sv[i];
      }
      if (edge === Infinity) continue;
      let moved = 0;
      for (let i = 0; i < n; i++) {
        if (wh[i] <= 0.02) continue;
        const k = smoothstep(FINGER_CURL.u0, FINGER_CURL.u1, u[i]) * smoothstep(edge - FINGER_CURL.thumb0, edge - FINGER_CURL.thumb1, sv[i]);
        if (k <= 0.01) continue;
        // freier Platz: ein Platz ohne Gewicht, sonst der schwächste (nie der Handknochen)
        let slot = -1, low = Infinity;
        for (let c = 0; c < 4; c++) {
          const b = si.getComponent(i, c), w = sw.getComponent(i, c);
          if (b === iM) { slot = c; break; }
          if (b !== iH && w < low) { low = w; slot = c; }
        }
        if (slot < 0 || (si.getComponent(i, slot) !== iM && low > 0.08)) continue;
        const had = si.getComponent(i, slot) === iM ? sw.getComponent(i, slot) : 0;
        const give = wh[i] * k;
        for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === iH) sw.setComponent(i, c, sw.getComponent(i, c) * (1 - k));
        si.setComponent(i, slot, iM);
        sw.setComponent(i, slot, had + give);
        moved++;
      }
      if (moved) { si.needsUpdate = true; sw.needsUpdate = true; }
    }
  }
}

/**
 * 4.9.5b Block B 3B: Fingerglieder der Meshy-Hand. Das Skelett kennt je Hand nur das Grundgelenk – ein starres Fingerbrett lässt sich nicht zur
 * Faust schließen. Zwei ergänzte Gelenke (`J_Bip_*_Middle1_2`, `_3`, Länge `len` je Glied in m) übernehmen weich (Überblendung ±`blend`) die
 * Haut ab der Mitte von Grund- und Mittelglied; Körper und jedes Teil mit Finger-Gewichten (Handschuhe) bekommen dieselbe Aufteilung, damit
 * nichts durch die Haut sticht. Rein, einmal je Datei.
 */
export const FINGER_SEG = { len: [0.042, 0.03] as const, blend: 0.006 } as const;

/**
 * 4.9.5b 3B: Daumen der Meshy-Hand. Werte im Raum des rechten Handknochens (Finger entlang +Y; links an x gespiegelt): Drehpunkt am
 * Daumensattel `piv`, Daumenseite `side` (Haut mit Abstand `s0` … `s1` über die Zeigefinger-Kante hinaus und ab `y0` … `y1` wandert weich
 * auf das Daumengelenk) und Drehachse `ax`: sie führt die Daumenspitze vor die Mittelglieder von Zeige- und Mittelfinger (Faust).
 * Gemessen an beiden Meshy-Körpern.
 */
export const THUMB_SEG = { piv: [0.0198, 0.025, 0.0225], side: [0.66, 0, 0.75], s0: 0.04, s1: 0.052, y0: 0.02, y1: 0.04, ax: [-0.295, -0.42, 0.859] } as const;

/** Richtung (bzw. Drehachse, `axis`) für die Seite: links an x gespiegelt */
function thumbVec(v: readonly number[], S: string, axis = false): [number, number, number] {
  return S === 'R' ? [v[0], v[1], v[2]] : axis ? [v[0], -v[1], -v[2]] : [-v[0], v[1], v[2]];
}

/** Ergänzte Fingergelenke an eine Gelenkliste hängen (Ruhe-Matrix aus dem Grundgelenk); false, wenn die Liste keine Meshy-Hand hat */
function addFingerJoints(joints: string[], ibm: Matrix4[]) {
  let any = false;
  for (const S of ['L', 'R']) {
    const iM = joints.indexOf(`J_Bip_${S}_Middle1`);
    if (iM < 0) continue;
    any = true;
    let prev = ibm[iM];
    FINGER_SEG.len.forEach((len, i) => {
      const name = `J_Bip_${S}_Middle1_${i + 2}`;
      let k = joints.indexOf(name);
      if (k < 0) { k = joints.length; joints.push(name); ibm.push(new Matrix4().makeTranslation(0, -len, 0).multiply(prev)); }
      prev = ibm[k];
    });
    const iH = joints.indexOf(`J_Bip_${S}_Hand`), name = `J_Bip_${S}_ThumbM`;
    if (iH >= 0 && joints.indexOf(name) < 0) {
      const p = thumbVec(THUMB_SEG.piv, S);
      joints.push(name);
      ibm.push(new Matrix4().makeTranslation(-p[0], -p[1], -p[2]).multiply(ibm[iH]));
    }
  }
  return any;
}

/** Haut am Grundgelenk entlang der Fingerachse auf die drei Glieder verteilen */
function splitFingers(geo: BufferGeometry, joints: string[], ibm: Matrix4[], bind: Matrix4) {
  const si = geo.attributes.skinIndex as BufferAttribute | undefined, sw = geo.attributes.skinWeight as BufferAttribute | undefined;
  const pa = geo.attributes.position as BufferAttribute;
  if (!si || !sw) return;
  const m = new Matrix4(), pM = new Vector3(), dir = new Vector3(), v = new Vector3();
  const L1 = FINGER_SEG.len[0], L2 = L1 + FINGER_SEG.len[1], B = FINGER_SEG.blend;
  const bi = [0, 0, 0, 0, 0, 0], bw = [0, 0, 0, 0, 0, 0];
  let moved = 0;
  for (const S of ['L', 'R']) {
    const iM = joints.indexOf(`J_Bip_${S}_Middle1`), i2 = joints.indexOf(`J_Bip_${S}_Middle1_2`), i3 = joints.indexOf(`J_Bip_${S}_Middle1_3`);
    if (iM < 0 || i2 < 0 || i3 < 0) continue;
    m.copy(ibm[iM]).invert();
    pM.setFromMatrixPosition(m);
    dir.setFromMatrixColumn(m, 1).normalize();
    for (let i = 0; i < pa.count; i++) {
      let wM = 0, slot = -1;
      for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === iM) { wM += sw.getComponent(i, c); slot = c; }
      if (slot < 0 || wM <= 0) continue;
      const u = v.fromBufferAttribute(pa, i).applyMatrix4(bind).sub(pM).dot(dir);
      const k2 = smoothstep(L1 - B, L1 + B, u), k3 = smoothstep(L2 - B, L2 + B, u);
      if (k2 <= 0.001) continue;
      // Einflüsse sammeln, das Grundgelenk aufteilen, die vier stärksten behalten
      let n = 0;
      for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), w = sw.getComponent(i, c); if (b !== iM && w > 0) { bi[n] = b; bw[n++] = w; } }
      bi[n] = iM; bw[n++] = wM * (1 - k2);
      bi[n] = i2; bw[n++] = wM * (k2 - k3);
      bi[n] = i3; bw[n++] = wM * k3;
      for (let a = 1; a < n; a++) for (let b = a; b > 0 && bw[b] > bw[b - 1]; b--) {
        const tw = bw[b]; bw[b] = bw[b - 1]; bw[b - 1] = tw; const ti = bi[b]; bi[b] = bi[b - 1]; bi[b - 1] = ti;
      }
      const top = Math.min(4, n);
      let sum = 0;
      for (let c = 0; c < top; c++) sum += bw[c];
      for (let c = 0; c < 4; c++) {
        si.setComponent(i, c, c < top ? bi[c] : 0);
        sw.setComponent(i, c, c < top && sum > 0 ? bw[c] / sum : 0);
      }
      moved++;
    }
  }
  // Daumen: Haut der Hand jenseits der Zeigefinger-Kante weich auf das Daumengelenk
  for (const S of ['L', 'R']) {
    const iH = joints.indexOf(`J_Bip_${S}_Hand`), iT = joints.indexOf(`J_Bip_${S}_ThumbM`);
    if (iH < 0 || iT < 0) continue;
    const sd = thumbVec(THUMB_SEG.side, S);
    for (let i = 0; i < pa.count; i++) {
      let wH = 0;
      for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === iH) wH += sw.getComponent(i, c);
      if (wH <= 0) continue;
      v.fromBufferAttribute(pa, i).applyMatrix4(bind).applyMatrix4(ibm[iH]);
      const k = smoothstep(THUMB_SEG.s0, THUMB_SEG.s1, v.x * sd[0] + v.z * sd[2]) * smoothstep(THUMB_SEG.y0, THUMB_SEG.y1, v.y);
      if (k <= 0.001) continue;
      let n = 0;
      for (let c = 0; c < 4; c++) { const b = si.getComponent(i, c), w = sw.getComponent(i, c); if (b !== iH && b !== iT && w > 0) { bi[n] = b; bw[n++] = w; } }
      bi[n] = iH; bw[n++] = wH * (1 - k);
      bi[n] = iT; bw[n++] = wH * k;
      for (let a = 1; a < n; a++) for (let b = a; b > 0 && bw[b] > bw[b - 1]; b--) {
        const tw = bw[b]; bw[b] = bw[b - 1]; bw[b - 1] = tw; const ti = bi[b]; bi[b] = bi[b - 1]; bi[b - 1] = ti;
      }
      const top = Math.min(4, n);
      let sum = 0;
      for (let c = 0; c < top; c++) sum += bw[c];
      for (let c = 0; c < 4; c++) {
        si.setComponent(i, c, c < top ? bi[c] : 0);
        sw.setComponent(i, c, c < top && sum > 0 ? bw[c] / sum : 0);
      }
      moved++;
    }
  }
  if (moved) { si.needsUpdate = true; sw.needsUpdate = true; }
}

function loadBody(sex: Gender): Promise<HeroBody> {
  let p = bodies.get(sex);
  if (!p) {
    // 4.9.5b: das Gesichts-Grundbild kommt mit dem Körper (eine Figur ist erst mit beidem fertig)
    p = Promise.all([preload.loadGltf(`${BASE}body_${sex}.glb`), loadFaceTex(sex)]).then(async ([g]) => {
      // 4.9.8c-1: auf Hoch/Mobil Haut-Karten 2048² → 1024² vor dem Hochladen (Ultra unverändert)
      await capSceneTextures(g.scene);
      const raw = partsOf(g.scene);
      // 4.9.5b: weiche Gesichtsfelder statt der Datei-Ziele (Körper = Bezugsraum)
      for (const r of raw) applyFaceFields(r.geo, sex);
      let skel: Skeleton | null = null;
      g.scene.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh && !skel) skel = m.skeleton; });
      const sk = skel as Skeleton | null;
      if (!sk) throw new Error(`Hero-Körper ${sex} ohne Skelett`);
      const mats: MeshStandardMaterial[] = [];
      g.scene.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh) mats.push(m.material as MeshStandardMaterial); });
      let offset = 0;
      const body: HeroBody = { parts: [], joints: sk.bones.map((b) => b.name), ibm: sk.boneInverses.slice(), ibmFile: sk.boneInverses.slice() };
      // linke Armgelenke = Spiegel der rechten (die Haut-Gewichte links sind in der Datei schon gespiegelt)
      shiftArmIbm(body.joints, body.ibm, sex, null);
      raw.forEach((r, i) => {
        const mat = mats[i];
        // 4.9.5b: scharfe Karten auch unter flachem Blickwinkel (Höchstwert der Grafikkarte)
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) { markShared(t); t.anisotropy = heroAnisotropy(); }
        const role = /Underwear_Bottoms/i.test(mat.name) ? 'bottoms' : /Underwear_Tops/i.test(mat.name) ? 'tops' : 'skin';
        body.parts.push({ ...r, canonical: true, role, mat, offset });
        offset += r.geo.attributes.position.count;
      });
      fingerWeights(body);
      if (addFingerJoints(body.joints, body.ibm)) for (const part of body.parts) splitFingers(part.geo, body.joints, body.ibm, part.bind);
      bodyDone.set(sex, body);
      return body;
    });
    bodies.set(sex, p);
  }
  return p;
}

/** 6.0: Stücke mit bereinigtem Kartensatz (lose Farbfetzen der gebackenen Karten entfernt, `tools/gear600/clean_coat.mjs`) – die Urdateien in `wear/` bleiben unverändert */
const WEAR_MAPS_600: Readonly<Record<string, readonly string[]>> = { top_robe: ['col', 'nrm', 'orm'], top_gehrock: ['col', 'nrm', 'orm'], top_waffenrock: ['col', 'nrm', 'orm'], top_marine: ['col', 'nrm', 'orm'], feet_stulpen: ['col', 'orm'], legs_beinschienen: ['col', 'orm'], legs_leder: ['col', 'orm'], cape_schal: ['col', 'orm'], cape_kapitaen: ['col', 'nrm', 'orm'], top_leinenhemd: ['col'] };
const wearMapUrl = (stem: string, k: string) => (WEAR_MAPS_600[stem]?.includes(k) ? `${BASE600}${stem}_${k}.webp` : `${BASE}wear/${stem}_${k}.webp`);

function loadMaps(stem: string): Promise<HeroMaps | null> {
  let p = maps.get(stem);
  if (!p) {
    // 4.9.8c-1: Hoch/Mobil laden als verkleinertes ImageBitmap (1024²), Ultra unverändert über den TextureLoader (Bildelement, 2048²)
    const one = (k: string, srgb: boolean) => (figureTex.maxSide ? loadFigureBitmap(wearMapUrl(stem, k), srgb).then((bmp) => {
      const t = new Texture(bmp as unknown as HTMLImageElement);
      t.premultiplyAlpha = false;
      t.needsUpdate = true;
      closeAfterUpload(t);
      return t;
    }) : texLoader.loadAsync(wearMapUrl(stem, k))).then((t) => {
      t.flipY = false;
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = heroAnisotropy();
      return markShared(t);
    });
    p = Promise.all([one('col', true), one('nrm', false), one('orm', false)])
      .then(([col, nrm, orm]) => ({ col, nrm, orm }))
      .catch((e) => { console.warn(`Hero-Karten ${stem} fehlen`, e); return null; })
      .then((m) => { mapDone.set(stem, m); return m; });
    maps.set(stem, p);
  }
  return p;
}

/** Bart-Daten (R Helligkeit, G Länge, B Auflösen, A Stoppeln): ohne Vormultiplizieren, sonst gehen die Kanäle unter Alpha 0 verloren */
function loadBeardTex(): Promise<Texture | null> {
  beardTex ??= new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' } as ImageBitmapOptions)
    .loadAsync(`${BASE}wear/beard_tex.webp`)
    .then((bmp) => capImage(bmp))
    .then((bmp) => {
      const t = new Texture(bmp as unknown as HTMLImageElement);
      t.flipY = false;
      t.colorSpace = NoColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.premultiplyAlpha = false;
      t.needsUpdate = true;
      return markShared(t);
    })
    .catch((e) => { console.warn('Bart-Textur fehlt', e); return null; })
    .then((t) => { beardDone = t; return t; });
  return beardTex;
}

/**
 * 4.9.5b Piloten – Formschlüssel einer Frisur: three.js legt jedes Morph-Ziel dicht ab (Eckpunkte × 12 B auf der CPU, × 16 B in der
 * Morph-Textur); 20 Ziele × 71 000 Eckpunkte waren 18 – 20 MB je Frisur, obwohl die Gesichtsregler (Augen, Nase, Mund, Brauen) das Haar gar nicht
 * oder kaum bewegen. Behalten werden die HAIR_MORPHS Ziele mit der größten Verschiebung auf diesem Netz (Schädel-/Breitenregler wie Gewicht,
 * Gesichtsform, Kiefer); immer genau so viele, damit alle Frisuren dasselbe Programm teilen. Die Zuordnung läuft danach strikt über die Namen
 * (`morphTargetDictionary`, gefüllt in `dressHero`, Gewichte in `setHeroShape`), nie über die Lage in der Liste.
 */
const HAIR_MORPHS = 3;
const MORPH_MIN = 2e-4;

export function trimHairMorphs(geo: BufferGeometry): readonly number[] | null {
  const ud = geo.userData as { heroKeys?: number[] };
  if (ud.heroKeys) return ud.heroKeys;
  const list = geo.morphAttributes.position as BufferAttribute[] | undefined;
  if (!list?.length || list.length !== HERO_KEYS.length) return null;
  const mag = list.map((a, k) => {
    const v = a.array as ArrayLike<number>;
    let m = 0;
    for (let i = 0; i < v.length; i += 3) { const s = v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2]; if (s > m) m = s; }
    return { k, m: Math.sqrt(m) };
  });
  const keep = mag.slice().sort((a, b) => b.m - a.m).slice(0, HAIR_MORPHS).map((x) => x.k).sort((a, b) => a - b);
  geo.morphAttributes.position = keep.map((k) => list[k]);
  const nl = geo.morphAttributes.normal as BufferAttribute[] | undefined;
  if (nl?.length === list.length) geo.morphAttributes.normal = keep.map((k) => nl[k]);
  ud.heroKeys = keep;
  (geo.userData as { heroKeyMag?: Record<string, number> }).heroKeyMag = Object.fromEntries(mag.filter((x) => x.m > MORPH_MIN).map((x) => [HERO_KEYS[x.k], +(x.m * 1000).toFixed(1)]));
  return keep;
}

/**
 * 4.9.5b Piloten – Speicher einer Frisur: die Stücke sind geteilt und werden nie freigegeben (`markShared` in `partsOf`), niemand liest ihre
 * Eckpunkte nach dem Anziehen (keine Strahltests gegen Figuren, die Hüllkugel setzt `Character.fitCull`). Darum fallen die CPU-Kopien nach dem
 * ersten Hochladen weg (three.js-Weg über `onUpload`); die Morph-Ziele, sobald three.js aus ihnen die Morph-Textur gebaut hat (nach dem ersten
 * Zeichnen). Vorher wird die Hüllkugel der Geometrie einmal berechnet (Rückfall für ein Netz ohne gemeinsame Hüllkugel).
 * Grenze: geht der WebGL-Kontext verloren, können diese Puffer nicht neu hochgeladen werden.
 */
const EMPTY_F32 = new Float32Array(0);
function dropArray(this: BufferAttribute) { (this as unknown as { array: ArrayLike<number> }).array = EMPTY_F32; }

function freeAfterUpload(geo: BufferGeometry) {
  const ud = geo.userData as { cpuFree?: boolean };
  if (ud.cpuFree) return;
  ud.cpuFree = true;
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius += 0.15;
  for (const a of Object.values(geo.attributes)) (a as BufferAttribute).onUpload(dropArray);
  geo.index?.onUpload(dropArray);
}

function freeMorphsAfterDraw(m: SkinnedMesh) {
  const geo = m.geometry;
  const ud = geo.userData as { cpuFree?: boolean; morphFree?: boolean };
  if (!ud.cpuFree || ud.morphFree) return;
  m.onAfterRender = () => {
    m.onAfterRender = () => {};
    if (ud.morphFree) return;
    ud.morphFree = true;
    for (const list of Object.values(geo.morphAttributes)) for (const a of list) dropArray.call(a as BufferAttribute);
  };
}

function loadPiece(sex: Gender, file: string, item: HeroItem): Promise<HeroPiece | null> {
  const key = `${file}_${sex}`;
  let p = pieces.get(key);
  if (!p) {
    const info = item.slot === 'hair' || item.slot === 'beard' ? Promise.resolve(null)
      : fetch(`${BASE}wear/${key}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ cover?: number[]; lining?: number[][]; tuck?: boolean; over?: { tops: string[]; pts: number[][] } } | null>;
    // 6.0: Flicken für Löcher in der äußeren Stofflage (gear600/wearPatch.ts)
    const mend = /^(top|legs|feet|hands|cape|hat)_/.test(file) ? fetch(`${BASE600}${key}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<WearPatch | null> : Promise.resolve(null);
    p = Promise.all([loadBody(sex), preload.loadGltf(`${BASE}wear/${key}.glb`), info, item.slot === 'beard' ? loadBeardTex() : loadMaps(item.tex), mend])
      .then(([body, g, j, , fix]) => {
        const parts = partsOf(g.scene);
        const grids = parts.map((part) => fix?.parts.find((q) => q?.n === part.geo.attributes.position.count)?.grid);
        if (fix) for (const part of parts) patchWear(part.geo, fix);
        // 4.9.5b Abschluss-Lauf: linker Arm wie die Haut (Gewichte vom rechten gespiegelt, Bind-Lage der gespiegelten Gelenke)
        const ref = { joints: body.joints, ibm: body.ibmFile };
        for (const part of parts) { mirrorArmWeights(part); armBulk(part, sex, ref); shiftArmIbm(part.joints, part.ibm, sex, ref); }
        // 4.9.5b 3B: Teile mit Finger-Gewichten (Handschuhe, Bandagen) beugen ihre Finger wie die Haut
        for (const part of parts) if (addFingerJoints(part.joints, part.ibm)) splitFingers(part.geo, part.joints, part.ibm, part.bind);
        for (const part of parts) canonize(part, body);
        // 6.0: lange Kleider hängen an einem Stoffgitter (nach `canonize`: die Knoten zählen hinter der endgültigen Knochenliste)
        if (fix) parts.forEach((part, k) => { const grid = grids[k]; if (grid) { weighGrid(part.geo, grid, part.canonical ? body.joints : part.joints); part.grid = grid; } });
        // 4.9.5b: Gesichtsfelder auch für Haar, Bart, Hut, Brille und Kleidung (gleiche Felder wie der Körper: alles folgt den Zügen)
        const bodyBindInv = body.parts[0] ? body.parts[0].bind.clone().invert() : null;
        for (const part of parts) applyFaceFields(part.geo, sex, bodyBindInv ? bodyBindInv.clone().multiply(part.bind) : null);
        // 4.9.5b Piloten: Frisuren behalten nur ihre HAIR_MORPHS stärksten Formschlüssel (Speicher: 20 dichte Ziele kosteten 18 – 20 MB je Frisur)
        if (item.slot === 'hair') for (const part of parts) { trimHairMorphs(part.geo); keepBackHull(part.geo, part.bind); freeAfterUpload(part.geo); }
        const lining = j?.lining?.length ? Int32Array.from(j.lining.flat()) : null;
        // 6.0: Futterpunkte neben den Schärpen-Zipfeln tragen den Hosenstoff statt der roten Schärpe (tools/gear600/lining.mjs)
        if (lining && fix?.lining) for (let k = 0; k < fix.lining.length; k += 2) if (fix.lining[k] * 5 < lining.length) lining[fix.lining[k] * 5 + 1] = fix.lining[k + 1];
        // Futter-Punkte zählen zur Abdeckung: die Haut darunter fällt weg, das Futter tritt an ihre Stelle
        const bare = fix?.vest ? new Set(fix.vest.bare) : null, cov = (j?.cover ?? []).filter((i) => !bare?.has(i));
        if (lining) for (let i = 0; i < lining.length; i += 5) cov.push(lining[i]);
        const over = j?.over?.tops?.length && j.over.pts?.length ? { tops: j.over.tops, stride: 6 + j.over.tops.length, pts: Int32Array.from(j.over.pts.flat()), add: fix?.over ?? null } : null;
        return { parts, cover: cov.length ? Uint32Array.from(cov) : null, lining, tuck: !!j?.tuck, over, vest: fix?.vest ?? null } as HeroPiece;
      })
      .catch((e) => { console.warn(`Hero-Teil ${key} nicht geladen`, e); return null; })
      .then((pc) => { pieceDone.set(key, pc); return pc; });
    pieces.set(key, p);
  }
  return p;
}

/** Alles, was ein Aussehen braucht, schon geladen? Sonst: Versprechen, das nach dem Laden erfüllt ist */
export function heroMissing(look: CharacterLook): Promise<void> | null {
  const sex = genderOf(look);
  const files = outfitFiles(heroOutfit(look));
  const need: Promise<unknown>[] = [];
  if (!bodyDone.has(sex)) need.push(loadBody(sex));
  for (const f of files) {
    if (!pieceDone.has(`${f.file}_${sex}`)) need.push(loadPiece(sex, f.file, f.item));
  }
  return need.length ? Promise.all(need).then(() => {}) : null;
}

/** Vorab laden (Hintergrund nach dem Menü): beide Körper und die drei Starter-Sets samt Frisuren */
export function heroPrefetch(looks: CharacterLook[]): Promise<void> {
  return Promise.all(looks.map((l) => heroMissing(l))).then(() => {});
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Materialien (ein Programm für alles außer dem Bart)

const SURF: Record<HeroSurface, Surface> = { cloth: 'cloth', leather: 'leather', steel: 'steel', hair: 'hair' };
/** Hauttöne: die Farbkarte trägt einen mittleren Ton, das Aussehen färbt relativ dazu */
const SKIN_REF = new Color(HERO_SKIN_REF);

/**
 * Rauheit = Faktor × Karte (glTF-Regel). Die Meshy-Karten liegen im Mittel bei 0,5 – 0,6 – mit den Welt-Grundwerten (Haut 0,55, Leder 0,5)
 * ergab das 0,26 – 0,33 und die Figuren glänzten wie eingeölt. Die Faktoren heben sie auf matte Werte des Realismus-Ziels: Haut ≈ 0,6,
 * Leinen ≈ 0,9, Leder ≈ 0,62, Kettenstahl ≈ 0,42 (Metall aus Kanal B), Haar ≈ 0,52. Dazu ein leiseres Kantenlicht (Anime-Hauch statt Kontur).
 * Alles Uniforms: kein neues Programm (Schlüssel bleibt sk-toon-11crm).
 */
const HERO_PBR: Partial<Record<Surface, { r: number; m: number }>> = {
  // 4.9.5b: Haut-Karte gemessen (G-Kanal, Median 0,53, p10 0,48) – ×1,15 legt sie auf 0,55 – 0,65 (Brust und Schultern glänzten ölig)
  // Block C1: Stoff und Leder lesen jetzt die Metall-Karte (Kanal B, auf Stoff 0): Goldknöpfe, Tressen und Schnallen werden echtes Metall
  // 4.9.8b-Polish: Haut ×1,36 (Karte 0,53 → 0,72; „wachsig“ war 0,61 mit voller Umgebungs-Spiegelung), Stahl-Metall ×0,85 (0,75 – 0,88)
  skin: { r: 1.36, m: 0 }, cloth: { r: 1.6, m: 1 }, leather: { r: 1.2, m: 1 }, steel: { r: 0.8, m: 0.85 }, hair: { r: 1.2, m: 0 },
};
/**
 * 4.9.8b-Polish: Umgebungs-Spiegelung je Oberfläche (1 = voll; vorher überall voll – Haut und Stoff glänzten wie Wachs) und geteilte
 * Detail-Texturen (Haut-Poren, Leinwandbindung) über `forgeTex` – nur Uniforms, kein neues Programm.
 */
const HERO_ENV: Partial<Record<Surface, number>> = { skin: 0.4, cloth: 0.25, leather: 0.5 };
const HERO_DETAIL: Partial<Record<Surface, DetailKind>> = { skin: 'skin', cloth: 'cloth', leather: 'leather', steel: 'steel' };
/** 6.0 Schicht 1: schweres Wolltuch und Filz (Röcke, Kapitänsmantel, Dreispitz) tragen Köper statt Leinwandbindung */
/** 6.0 – Lagen-Ordnung im Bild (m, nur Tiefe): Hose hinter Rock und Schaft, Futter und Beinhaut noch so viel hinter der Hose; `lowShoe` = Höhe, ab der es über niedrigen Schuhen gilt (Schuhe reichen bis 0,12, die Robe bis 0,23); `shaft` = Anteil, den der Stiefelschaft unter langen Röcken zurücktritt */
const PUSH = { legs: 0.015, lining: 0.011, skin: 0.015, lowShoe: 0.2, shaft: 0.7 } as const;
/** lange Schöße, die dem Schritt nicht ganz folgen: so weit tritt die Hose dahinter zurück (statt durch den Stoff zu stechen) */
const PUSH_UNDER: Record<string, number> = { robe: 0.075, gehrock: 0.04, waffenrock: 0.03 };
/** Pluderhose bauscht sich weiter als das Leinenhemd darüber: ohne Rücktritt fraß sie dessen Saum aus */
const PUSH_PUFF: Record<string, number> = { leinenhemd: 0.045 };
/** Röcke mit eigenem Futter: rundum geschlossene Hüllen, ihre Rückseiten bleiben weg (`ONE_SIDED`, geprüft mit tools/gear600/stride.mjs) */
const CLOSED_TOPS = new Set(['gehrock', 'waffenrock']);
const TWILL_ITEMS = new Set(['top_gehrock', 'top_marine', 'top_waffenrock', 'cape_kapitaen', 'hat_dreispitz', 'hat_kapitaen']);
/**
 * 4.9.5b: Realismus statt Anime-Fighter (Black-Flag-Ziel): weiches Lambert ohne Cel-Stufen, kein Zusatzglanz auf Haut und Leder (`real`),
 * Kantenlicht nur noch ein Hauch (vorher 0,5: brannte Stirn, Schultern und helle Stoffe weiß aus).
 */
const HERO_RIM = 0.14;
const HERO_REAL = 1;

/**
 * 4.9.5b: Kopfmitte der beiden Grundkörper im Modellraum (three, Blick −Z; gemessen an Scheitel und Tiefe der Frisuren). Haar und Bart legen
 * ihre Strähnen und das Glanzband um diesen Punkt (Uniform `uHairC`, kein neues Programm).
 */
const HERO_HEAD_C: Record<'male' | 'female', [number, number, number]> = { male: [0, 1.655, 0.015], female: [0, 1.505, 0.022] };

/**
 * 4.9.5b Piloten: Frisuren mit gebackenem Strähnen-Relief (Normal + AO vom 7,6-Mio.-Meshy-Original) – im Browser wirkten sie nass und streifig,
 * weil das prozedurale Strähnen-Relief, das Lichtband und die Umgebungs-Spiegelung zusätzlich zur gebackenen Tiefe liefen. Weich und gepflegt
 * wie in Blender: Relief-Karte ×0,62, prozedurales Relief und Vertiefungen leise, Spiegelung ×0,4, Lichtband ×0,55, Rauheit ≈ 0,70
 * (Faktor × Karte; die Karte liegt im Mittel bei 0,56). Nur Uniforms: kein neues Programm.
 */
/** Haarfarbe aufhellen, ohne den Farbton zu kippen: ein Faktor für alle Kanäle (höchstens so, dass der hellste 0,98 erreicht) plus Boden */
export function boostHue(c: Color, k: number, floor: number): Color {
  const s = Math.min(k, 0.98 / Math.max(c.r, c.g, c.b, 1e-4));
  return new Color(Math.min(1, c.r * s + floor), Math.min(1, c.g * s + floor), Math.min(1, c.b * s + floor));
}

/** Block C2: Bartfarbe aus der Haarfarbe – heller als bisher (×1,6) und mit warmem Boden: auch schwarzes Haar ergibt einen tiefbraunen Bart */
export function beardTone(hairC: Color): Color {
  const c = boostHue(hairC, 1.6, 0.02);
  c.r = Math.min(1, c.r + 0.012); c.g = Math.min(1, c.g + 0.006);
  // Block C2 Feinschliff: satte Töne (Kupfer, Rot) ein Stück zur Helligkeit hin entsättigen und leicht abdunkeln – Barthaar ist stumpfer und
  // gemischter als Kopfhaar; ein kupferroter Vollbart las sich sonst als grell-oranger Schwamm. Dunkle und graue Töne bleiben fast gleich.
  const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), sat = mx > 1e-4 ? (mx - mn) / mx : 0;
  const L = c.r * 0.3 + c.g * 0.59 + c.b * 0.11, k = 0.32 * sat * sat, dim = 1 - 0.18 * sat;
  c.setRGB((c.r + (L - c.r) * k) * dim, (c.g + (L - c.g) * k) * dim, (c.b + (L - c.b) * k) * dim);
  return c;
}

const BAKED_HAIR = { normalScale: 0.62, relief: 0.2, cavity: 0.12, envK: 0.4, gloss: 0.55, r: 1.25 } as const;

function heroMat(color: Color, m: HeroMaps | { col: Texture | null; nrm: Texture | null; orm: Texture | null }, surface: Surface, face: HeroFace | null = null, hairC?: [number, number, number], baked = false, pbr = false, tex = '', tint: ClothTintUniforms | null = null, push: [number, number] | null = null): Material {
  const p = HERO_PBR[surface] ?? { r: 1, m: 0 };
  const b = baked ? BAKED_HAIR : null;
  return toon({
    color, map: m.col, normalMap: m.nrm, normalFlipY: true, roughnessMap: m.orm, metalnessMap: m.orm, surface, side: DoubleSide,
    // 4.9.6c-2: Weltfiguren mit echtem PBR (ORM-Karte auch als Verdeckung, glTF-Regel: Kanal R); Editor und Bühnen ohne beides
    ...(pbr ? { heroPbr: true, aoMap: m.orm } : {}),
    roughness: b ? b.r : p.r, metalness: p.m, rim: HERO_RIM, real: HERO_REAL, ...(hairC ? { hairC } : {}),
    ...(HERO_ENV[surface] !== undefined ? { envK: HERO_ENV[surface] } : {}),
    ...(HERO_DETAIL[surface] ? surfaceDetail(TWILL_ITEMS.has(tex) ? 'twill' : HERO_DETAIL[surface]!) : {}),
    ...(b ? { normalScale: b.normalScale, relief: b.relief, cavity: b.cavity, envK: b.envK, gloss: b.gloss } : {}),
    // die Haut mit Gesicht gehört einer Figur (eigene Uniforms, gleiches Programm)
    ...(face ? { face: face.u, unique: true } : {}),
    // 6.0: umgefärbte Kleidung ebenso (sonst sammelte der Vorrat je Farbwahl ein Material an)
    ...(tint ? { tint, unique: true } : {}),
    ...(push ? { push } : {}),
  });
}

/** Strähnen-Regel des Barts (gleich wie in tools/blender/hero495/check_wear.py): Schale h, Stoppel-Stil und Rand aus der Eckpunktfarbe */
const BEARD_GLSL = /* glsl */ `
  {
    vec4 bt = texture2D( map, vMapUv );
    #ifdef USE_COLOR_ALPHA
      float bEdge = vColor.a;
    #else
      float bEdge = 1.0;
    #endif
    float bH = vColor.r;
    float bInner = bH < 0.01 ? 1.0 : 0.0;
    // 4.9.5b: feines Rauschen auf den Schwellen – der Rand franst in einzelne Haare aus statt in Treppenstufen
    // (2. Runde: gröber und leiser – 900/m lag unter einem Bildpunkt und streute Salz-Körner um jeden Bart)
    // 4.9.5b Piloten (3. Runde): halb so starkes Rauschen – in der Profil-Nahaufnahme wirkte der Vollbart verrauscht und löchrig
    float bJ = ( skMN( vSkObj * 380.0 ) - 0.5 ) * 0.06;
    // Block C2: am Rand zerfällt der Bart in einzelne feine Haare statt in ganze Strähnen-Blöcke – längs gestrecktes Rauschen (Haare wachsen
    // abwärts), ausgeblendet, bevor ein Haar schmaler als ein Bildpunkt wird; das Gewicht wächst zum Rand
    float bPx = length( fwidth( vSkObj ) );
    float bFk = 1.0 - smoothstep( 0.45, 1.1, bPx * 1250.0 );
    float bFine = mix( 0.5, skMN( vec3( vSkObj.x * 1250.0, vSkObj.y * 170.0, vSkObj.z * 1250.0 ) ) * 0.6 + skMN( vec3( vSkObj.x * 2300.0 + 3.1, vSkObj.y * 260.0, vSkObj.z * 2300.0 ) ) * 0.4, bFk );
    float bRim = 1.0 - smoothstep( 0.25, 0.95, bEdge );
    float bVal = mix( bt.b, bFine, 0.62 * bRim );
    // zum Rand hin lichter: nur die Haare mit hohem Strähnen-Wert bleiben stehen, die Haut scheint durch
    float bDis = bVal + bJ > 1.0 - bEdge * bEdge * ( 3.0 - 2.0 * bEdge ) ? 1.0 : 0.0;
    // die innerste Schale bleibt außerhalb des Randbands geschlossen (dort, wo die Textur zwischen den Haaren leer ist, entstanden Löcher bis
    // auf die Haut); nur am Rand franst sie weiter aus (Block C2: die Grenze selbst läuft in feinen Haaren aus statt als harte Linie)
    // Block C2 Feinschliff: breiteres, stärker gestreutes Übergangsband – die Wangenkante zeichnete sich als harte Linie ab
    // Block C2.5 (Vollbart, Eckpunkt-Blau): die geschlossene Innenschale endet später und gestreuter – an der Wangenkante steht Haar vor Haut
    float bInnerKeep = bInner * smoothstep( mix( 0.3, 0.46, vColor.b ), mix( 0.72, 0.95, vColor.b ), bEdge + ( bFine - 0.5 ) * mix( 0.7, 1.1, vColor.b ) );
    bDis = max( bDis, step( 0.5, bInnerKeep ) );
    float bLayer = max( bInner, bt.g + bJ * 0.5 > bH ? 1.0 : 0.0 );
    float bIsS = vColor.g > 0.5 ? 1.0 : 0.0;
    float bKeep = mix( bDis * bLayer, ( bt.a > 0.5 ? 1.0 : 0.0 ) * bDis, bIsS );
    if ( bKeep < 0.5 ) discard;
    float bStrand = bt.g > 0.001 ? 1.0 : 0.0;
    float bInC = 0.28 + bStrand * ( bt.r * 0.85 - 0.28 );
    // 4.9.5b: tiefere Lagen dunkler (Tiefe statt flacher dunkler Fläche)
    // Block C2: weniger Schwarz in der Tiefe (0,38 → 0,5) – der Vollbart las sich als dunkler Block
    // Block C2 Feinschliff: etwas dunklerer Ansatz (innere Lagen 0,5 → 0,46), die äußeren Haarspitzen bleiben gleich hell
    float bSh = mix( bt.r, bInC, bInner ) * ( 0.46 + bH * 0.54 );
    bSh = mix( bSh, 0.3, bIsS );
    // 4.9.5b (2): jedes Haar hat seinen eigenen Ton (±25 % über den Strähnen-Wert) und die Spitzen der äußeren Lagen fangen Licht –
    // auch ein schwarzer Bart zeigt so Haare statt einer Fläche (Schuppenglanz ist farblos: ein Hauch Grau, nicht die Haarfarbe)
    // Block C2 Feinschliff: Streuung ±15 % statt ±25 % (weniger Rinden-/Schwamm-Muster)
    // Block C2.5 (nur Vollbart: Eckpunkt-Blau, sonst 0 = unverändert): Büschel-Tiefe – ganze Büschel (~5 mm) liegen heller oder tiefer,
    // die Streuung je Haar wächst auf ±25 %, der Ansatz innen wird satter und dunkler (bei Rot: kupferbraune Tiefe statt flachem Lachs)
    float bDv = vColor.b;
    float bClump = skMN( vSkObj * 210.0 ) * 0.65 + skMN( vSkObj * 520.0 + 7.3 ) * 0.35;
    bSh *= mix( 1.0, ( 0.72 + 0.52 * bClump ) * ( 0.74 + 0.38 * bH ), bDv );
    float bVR = 0.3 + 0.2 * bDv;
    float bVar = 1.0 - 0.5 * bVR + bVR * fract( bt.b * 7.31 + bt.g * 3.17 );
    vec3 bBase = diffuse * mix( vec3( 1.0 ), diffuse / max( max( diffuse.r, max( diffuse.g, diffuse.b ) ), 1e-3 ), 0.45 * ( 1.0 - bH ) * bDv );
    // Block C2: Spitzen der äußeren Lagen heller und eine Spur wärmer (sonnengebleichte Haarspitzen), am Rand dünner = heller
    vec3 bTip = bBase * ( 1.0 + 0.55 * bH * bH ) + vec3( 0.03, 0.021, 0.012 ) * bH * bH;
    diffuseColor.rgb = bTip * bSh * 2.2 * mix( bVar, 1.0, bIsS ) * ( 1.0 + 0.3 * bRim ) + vec3( 0.03, 0.026, 0.02 ) * bStrand * bH * bH * bt.r * ( 1.0 - bIsS );
  }`;

function beardMat(color: Color, tex: Texture, hairC: [number, number, number], pbr = false): Material {
  // 4.9.5b Piloten: matter (Rauheit 0,85 = keine Umgebungs-Spiegelung) und halbes Lichtband – der harte Glanz ließ den Vollbart nass wirken
  const mat = toon({ color, map: tex, vertexColors: true, surface: 'hair', side: DoubleSide, rim: HERO_RIM, real: HERO_REAL, hairC, roughness: 0.78, gloss: 0.85, cavity: 0.26, ...(pbr ? { heroPbr: true } : {}) });
  if (!mat.userData.heroBeard) {
    mat.userData.heroBeard = true;
    extendToon(mat, '-beard', (sh) => {
      // SK_BEARD: kürzere, krausere Strähnen im Relief (toon.ts skMicroH)
      sh.fragmentShader = '#define SK_BEARD\n' + sh.fragmentShader.replace('#include <map_fragment>', BEARD_GLSL).replace('#include <color_fragment>', '');
    });
  }
  return mat;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Körper ohne verdeckte Haut (geteilt je Kleidungs-Kombination)

interface CulledBody { geo: (BufferGeometry | null)[]; users: number }
const culled = new Map<string, CulledBody>();
const CULL_KEEP = 10;

/**
 * 4.9.8b-MemOpt – gleiche Zuschnitte teilen: verschiedene Kleidungs-Kombinationen (Schlüssel `cullKey`) verdecken oft genau dieselben
 * Haut-Dreiecke. Vorher bekam jede Kombination ihre eigene Kopie samt eigener Morph-Textur (gemessen im Hafen: ein Zuschnitt mit 9 349
 * Eckpunkten fünfmal, einer mit 8 423 viermal – 24,5 MB Grafikspeicher und dieselbe Menge im JS-Heap). Jetzt gibt es je Quelle und
 * Dreiecks-Maske genau eine Geometrie; die Maske wird bei jedem Treffer vollständig verglichen (kein Hash-Risiko), freigegeben wird mit dem
 * letzten Nutzer (`releaseCut`).
 */
interface SharedCut { geo: BufferGeometry; keep: Uint8Array; refs: number }
const cuts = new Map<BufferGeometry, SharedCut[]>();
const cutOf = new WeakMap<BufferGeometry, SharedCut>();

function sameMask(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function sharedCompact(src: BufferGeometry, keep: Uint8Array): BufferGeometry | null {
  let list = cuts.get(src);
  if (!list) cuts.set(src, (list = []));
  for (const c of list) if (sameMask(c.keep, keep)) { c.refs++; return c.geo; }
  const geo = compact(src, keep);
  if (!geo) return null;
  const c: SharedCut = { geo, keep, refs: 1 };
  list.push(c);
  cutOf.set(geo, c);
  return geo;
}

function releaseCut(geo: BufferGeometry) {
  const c = cutOf.get(geo);
  if (c && --c.refs > 0) return;
  if (c) for (const [src, list] of cuts) {
    const i = list.indexOf(c);
    if (i < 0) continue;
    list.splice(i, 1);
    if (!list.length) cuts.delete(src);
    break;
  }
  geo.dispose();
}

/** Für Prüfungen: geteilte Zuschnitte (Geometrien) und ihre Nutzer */
export function heroCutStats(): { cuts: number; refs: number } {
  let n = 0, refs = 0;
  for (const list of cuts.values()) for (const c of list) { n++; refs += c.refs; }
  return { cuts: n, refs };
}

function compact(src: BufferGeometry, keepTri: Uint8Array): BufferGeometry | null {
  const idx = src.index!;
  const nt = idx.count / 3;
  const used = new Int32Array(src.attributes.position.count).fill(-1);
  let nv = 0, kept = 0;
  for (let t = 0; t < nt; t++) {
    if (!keepTri[t]) continue;
    kept++;
    for (let c = 0; c < 3; c++) { const v = idx.getX(t * 3 + c); if (used[v] < 0) used[v] = nv++; }
  }
  if (!kept) return null;
  const pick = (a: BufferAttribute) => {
    // 4.9.5b Block B: die Körper-Dateien tragen verschachtelte Puffer (ein Puffer je Netz, Schrittweite > Elementgröße) – roh kopieren mit
    // Schrittweite und Versatz (vorher wurden Lage, Normale und UV durcheinander gelesen: zerrissene Haut unter jeder Kleidung)
    const il = a as unknown as { isInterleavedBufferAttribute?: boolean; data: { array: TypedArray; stride: number }; offset: number };
    const s = il.isInterleavedBufferAttribute ? il.data.array : a.array;
    const stride = il.isInterleavedBufferAttribute ? il.data.stride : a.itemSize, off = il.isInterleavedBufferAttribute ? il.offset : 0;
    const arr = new (s.constructor as new (n: number) => TypedArray)(nv * a.itemSize);
    for (let v = 0; v < used.length; v++) {
      const d = used[v];
      if (d < 0) continue;
      for (let k = 0; k < a.itemSize; k++) arr[d * a.itemSize + k] = s[v * stride + off + k];
    }
    return new BufferAttribute(arr, a.itemSize, a.normalized);
  };
  const out = new BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) out.setAttribute(k, pick(a as BufferAttribute));
  const morphs = out.morphAttributes as Record<string, BufferAttribute[]>;
  for (const [k, list] of Object.entries(src.morphAttributes)) morphs[k] = list.map((a) => pick(a as BufferAttribute));
  out.morphTargetsRelative = src.morphTargetsRelative;
  const ix = nv > 65535 ? new Uint32Array(kept * 3) : new Uint16Array(kept * 3);
  let w = 0;
  for (let t = 0; t < nt; t++) if (keepTri[t]) for (let c = 0; c < 3; c++) ix[w++] = used[idx.getX(t * 3 + c)];
  out.setIndex(new BufferAttribute(ix, 1));
  out.computeBoundingSphere();
  return out;
}

function culledBody(body: HeroBody, k: string, covers: Uint32Array[], hide: Set<string>): CulledBody {
  let e = culled.get(k);
  if (e) { e.users++; return e; }
  const total = body.parts.reduce((n, p) => n + p.geo.attributes.position.count, 0);
  const flag = new Uint8Array(total);
  for (const c of covers) for (let i = 0; i < c.length; i++) if (c[i] < total) flag[c[i]] = 1;
  e = {
    users: 1,
    geo: body.parts.map((p) => {
      if (hide.has(p.role)) return null;
      const idx = p.geo.index;
      if (!idx) return p.geo;
      const nt = idx.count / 3;
      const keep = new Uint8Array(nt);
      let all = true;
      for (let t = 0; t < nt; t++) {
        const a = flag[p.offset + idx.getX(t * 3)], b = flag[p.offset + idx.getX(t * 3 + 1)], c = flag[p.offset + idx.getX(t * 3 + 2)];
        keep[t] = a && b && c ? 0 : 1;
        if (!keep[t]) all = false;
      }
      return all ? p.geo : sharedCompact(p.geo, keep);
    }),
  };
  culled.set(k, e);
  return e;
}

/**
 * Futter unter Rissen einer Hose (4.9.5): die Meshy-Hosen haben echte Risse (Lederhose und Beinschienen am Knie). Das Futter ist die Haut
 * darunter, 4 mm angehoben, mit Texturkoordinaten des nächsten Stoffpunkts und gleichen Attributen wie die Kleidung (Lage, Normale, UV,
 * Knochen, 18 relative Morph-Ziele) – mit dem Material der Hose gezeichnet ist es dasselbe Shader-Programm. Dreiecke: alle Haut-Dreiecke, deren
 * drei Ecken im Futter liegen (die Haut darunter fällt über die Abdeckung weg). Rein, ohne Szene; Ergebnis gehört dem Aufrufer.
 */
export function liningGeometry(skin: BufferGeometry, garment: BufferGeometry, lining: Int32Array | Float32Array): BufferGeometry | null {
  const sp = skin.attributes.position as BufferAttribute;
  const guv = garment.attributes.uv as BufferAttribute | undefined;
  const idx = skin.index;
  if (!idx || !guv || lining.length < 15) return null;
  const n = lining.length / 5;
  const at = new Int32Array(sp.count).fill(-1);
  for (let i = 0; i < n; i++) { const b = lining[i * 5]; if (b >= 0 && b < sp.count) at[b] = i; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  const si = skin.attributes.skinIndex as BufferAttribute, sw = skin.attributes.skinWeight as BufferAttribute;
  const ji = new (si.array.constructor as new (k: number) => TypedArray)(n * 4), jw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const b = lining[i * 5], g = Math.min(lining[i * 5 + 1], guv.count - 1);
    const ox = lining[i * 5 + 2] * 1e-4, oy = lining[i * 5 + 3] * 1e-4, oz = lining[i * 5 + 4] * 1e-4;
    const ol = Math.hypot(ox, oy, oz) || 1;
    pos[i * 3] = sp.getX(b) + ox; pos[i * 3 + 1] = sp.getY(b) + oy; pos[i * 3 + 2] = sp.getZ(b) + oz;
    // Normale = Anhebungs-Richtung (an UV-Naht-Zwillingen gleich, anders als die Haut-Normalen)
    nor[i * 3] = ox / ol; nor[i * 3 + 1] = oy / ol; nor[i * 3 + 2] = oz / ol;
    uv[i * 2] = guv.getX(g); uv[i * 2 + 1] = guv.getY(g);
    for (let c = 0; c < 4; c++) { ji[i * 4 + c] = si.getComponent(b, c); jw[i * 4 + c] = sw.getComponent(b, c); }
  }
  const tris: number[] = [];
  for (let t = 0; t < idx.count; t += 3) {
    const a = at[idx.getX(t)], b = at[idx.getX(t + 1)], c = at[idx.getX(t + 2)];
    if (a >= 0 && b >= 0 && c >= 0) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  out.setAttribute('uv', new BufferAttribute(uv, 2));
  out.setAttribute('skinIndex', new BufferAttribute(ji, 4, si.normalized));
  out.setAttribute('skinWeight', new BufferAttribute(jw, 4));
  // nur Lage-Ziele (die Kleidung hat keine Normalen-Ziele: sonst ein anderes Programm)
  const mp = skin.morphAttributes.position as BufferAttribute[] | undefined;
  if (mp?.length) {
    out.morphAttributes.position = mp.map((m) => {
      const arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const b = lining[i * 5]; arr[i * 3] = m.getX(b); arr[i * 3 + 1] = m.getY(b); arr[i * 3 + 2] = m.getZ(b); }
      return new BufferAttribute(arr, 3);
    });
    out.morphTargetsRelative = skin.morphTargetsRelative;
  }
  out.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(tris) : new Uint16Array(tris), 1));
  out.computeBoundingSphere();
  return out;
}

/** Anhebung des Leibchens über der Haut (0,1 mm) */
const VEST_LIFT = 15;
/** 6.0: Ausschnitt der Leibwäsche des Körpers mit dem Stoff des Hemds – sonst sah man durch das offene Leinenhemd in das hohle Innere (gleiches Material, gleiches Programm) */
export function vestGeometry(tops: BufferGeometry, garment: BufferGeometry, vest: WearVest): BufferGeometry | null {
  const nor = tops.attributes.normal as BufferAttribute | undefined; if (!nor) return null;
  const list = new Float32Array(vest.b.length * 5);
  vest.b.forEach((b, i) => { list[i * 5] = b; list[i * 5 + 1] = vest.g; for (let c = 0; c < 3; c++) list[i * 5 + 2 + c] = b < nor.count ? nor.getComponent(b, c) * VEST_LIFT : 0; });
  return liningGeometry(tops, garment, list);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Hose im Stiefelschaft (4.9.5b Block B)

/**
 * Schaftstiefel (`tuck` in der Stiefel-Datei): die Hose endet im Schaft statt durch das Leder zu stechen. Je Bein wird die Schaftöffnung aus den
 * obersten `band` m des Stiefels gemessen (Mitte, je Richtung Randhöhe und engster Radius). Hosenpunkte bis `up` über dem Rand werden auf einen
 * Trichter begrenzt, der am Rand `clear` innerhalb der Öffnung liegt und sich nach oben quadratisch öffnet (der Stoff bauscht sich über dem
 * Schaft); Dreiecke, die ganz tiefer als `depth` unter dem Rand liegen, fallen weg. Punkte im Schaft übernehmen Knochen-Gewichte und
 * Formschlüssel des nächsten Stiefelpunkts am Rand – sie bleiben in jeder Pose und bei jedem Körper-Regler in der Öffnung.
 */
export const TUCK = { band: 0.03, depth: 0.04, clear: 0.005, up: 0.07, flare: 0.09, taper: 0.25, hold: 0.012, sectors: 24, side: 0.005, skin: 0.035 } as const;

interface TuckRing { cx: number; cz: number; top: number; r: Float32Array; y: Float32Array; band: Int32Array }
interface TuckSrc { geo: BufferGeometry; bind: Matrix4; canonical: boolean }

/**
 * Block C1 – Vorrat der abgeleiteten Netze je Kombination (Hose im Schaft, Lage unter der oberen Lage, Umhang über dem Oberteil).
 * Jede abgeleitete Geometrie kostet eine eigene Morph-Textur: three.js legt sie je Geometrie an, auch wenn die Formschlüssel mit der Quelle
 * geteilt sind (2 – 4 MB im Haupt- und noch einmal im Grafikspeicher). Ohne Grenze wuchs der Speicher beim Durchklicken vieler Outfits um rund
 * 4 MB je neuer Kombination (gemessen 738 → 926 MB nach 48 neuen Kombinationen). Darum zählen die Figuren ihre Nutzung (`holdDerived` beim
 * Anziehen, Abgabe in `undressHero`); über dem Vorrat fallen die am längsten ungenutzten Kombinationen weg und entstehen bei Bedarf neu.
 */
export const DERIVED_KEEP = 20;
interface DerivedInfo {
  map: Map<string, BufferGeometry | null>; key: string; users: number;
  /** Quelle, deren Puffer und Formschlüssel das Netz teilt */
  src: BufferGeometry;
  /** selbst abgeleitete Quelle (Hose im Schaft unter einer oberen Lage): bleibt, solange diese Kombination lebt */
  parent: BufferGeometry | null;
  /** eigene Attribute – alles andere gehört der Quelle und darf beim Freigeben nicht mit von der Grafikkarte (null = alles eigen) */
  own: string[] | null;
  ownIndex: boolean;
}
/** Reihenfolge = zuletzt genutzt am Ende */
const derived = new Map<BufferGeometry, DerivedInfo>();

function noteDerived(map: Map<string, BufferGeometry | null>, key: string, geo: BufferGeometry, src: BufferGeometry, own: string[] | null, ownIndex: boolean) {
  const p = derived.get(src);
  if (p) p.users++;
  derived.set(geo, { map, key, users: 0, src, parent: p ? src : null, own, ownIndex });
}

/**
 * Voller Vorrat: ein ungenutztes Netz derselben Quelle und Art weiterverwenden. Es hat dieselbe Punktzahl, dieselben geteilten Puffer und
 * dieselben Formschlüssel – seine Morph-Textur gilt weiter, der Aufrufer überschreibt nur Lage (und Index). Spart je neuer Kombination das
 * Anlegen und Hochladen einer Morph-Textur (≈ 1,8 MB bei 5 800 Punkten) samt dem Abfall der verdrängten.
 */
function recycleDerived(map: Map<string, BufferGeometry | null>, src: BufferGeometry): BufferGeometry | null {
  if (derived.size < DERIVED_KEEP) return null;
  for (const [geo, e] of derived) {
    if (e.users > 0 || e.map !== map || e.src !== src || !e.own) continue;
    derived.delete(geo);
    e.map.delete(e.key);
    const p = e.parent ? derived.get(e.parent) : undefined;
    if (p) p.users--;
    return geo;
  }
  return null;
}

/** Lage eines weiterverwendeten Netzes überschreiben (gleiche Quelle → gleiche Feldgröße) */
function rewritePosition(geo: BufferGeometry, pos: BufferAttribute) {
  const p = geo.attributes.position as BufferAttribute;
  (p.array as Float32Array).set(pos.array as Float32Array);
  p.needsUpdate = true;
}

function holdDerived(d: HeroDress, geo: BufferGeometry) {
  const e = derived.get(geo);
  if (!e) return;
  e.users++;
  derived.delete(geo);
  derived.set(geo, e);
  d.derived.push(geo);
}

function trimDerived() {
  // zwei Durchgänge: eine Quelle wird erst frei, wenn ihre letzte Ableitung gefallen ist
  for (let pass = 0; pass < 2 && derived.size > DERIVED_KEEP; pass++) {
    for (const [geo, e] of derived) {
      if (derived.size <= DERIVED_KEEP) break;
      if (e.users > 0) continue;
      derived.delete(geo);
      e.map.delete(e.key);
      const p = e.parent ? derived.get(e.parent) : undefined;
      if (p) p.users--;
      if (e.own) {
        // geteilte Puffer der Quelle abnehmen: `dispose()` löschte sie sonst auch für die Quelle von der Grafikkarte
        for (const name of Object.keys(geo.attributes)) if (!e.own.includes(name)) geo.deleteAttribute(name);
        if (!e.ownIndex) geo.index = null;
        geo.morphAttributes = {};
      }
      geo.dispose();
    }
  }
}

/** Prüfwerte des Vorrats (Tests, Messungen) */
export function derivedStats(): { size: number; used: number } {
  let used = 0;
  for (const e of derived.values()) if (e.users > 0) used++;
  return { size: derived.size, used };
}

const tucked = new Map<string, BufferGeometry | null>();
const _tv = new Vector3();

function sameMatrix(a: Matrix4, b: Matrix4): boolean {
  for (let k = 0; k < 16; k++) if (Math.abs(a.elements[k] - b.elements[k]) > 2e-4) return false;
  return true;
}

/** Schaftöffnung eines Beins (sgn = Vorzeichen von x) aus den Punkten des Stiefels in Bindungs-Lage */
function tuckRing(pos: Float32Array, sgn: number): TuckRing | null {
  const n = pos.length / 3, S = TUCK.sectors;
  let top = -Infinity;
  for (let i = 0; i < n; i++) if (pos[i * 3] * sgn > TUCK.side && pos[i * 3 + 1] > top) top = pos[i * 3 + 1];
  if (!(top > 0)) return null;
  const band: number[] = [];
  let cx = 0, cz = 0;
  for (let i = 0; i < n; i++) if (pos[i * 3] * sgn > TUCK.side && pos[i * 3 + 1] > top - TUCK.band) { band.push(i); cx += pos[i * 3]; cz += pos[i * 3 + 2]; }
  if (band.length < 12) return null;
  cx /= band.length; cz /= band.length;
  const r = new Float32Array(S).fill(Infinity), y = new Float32Array(S).fill(-Infinity);
  for (const i of band) {
    const dx = pos[i * 3] - cx, dz = pos[i * 3 + 2] - cz;
    const s = Math.min(S - 1, Math.floor((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * S));
    const rr = Math.hypot(dx, dz);
    if (rr < r[s]) r[s] = rr;
    if (pos[i * 3 + 1] > y[s]) y[s] = pos[i * 3 + 1];
  }
  // leere Richtungen vom nächsten gefüllten Nachbarn
  for (let s = 0; s < S; s++) {
    if (r[s] !== Infinity) continue;
    for (let d = 1; d < S; d++) {
      const a = (s + d) % S, b = (s - d + S) % S;
      const from = r[a] !== Infinity && y[a] !== -Infinity ? a : r[b] !== Infinity && y[b] !== -Infinity ? b : -1;
      if (from >= 0) { r[s] = r[from]; y[s] = y[from]; break; }
    }
  }
  // glätten: der Radius wird dabei nie größer, die Randhöhe nie höher als gemessen
  const r2 = new Float32Array(S), y2 = new Float32Array(S);
  for (let s = 0; s < S; s++) {
    const a = (s + 1) % S, b = (s - 1 + S) % S;
    r2[s] = Math.min(r[s], (r[a] + r[s] + r[b]) / 3);
    y2[s] = Math.min(y[s], (y[a] + y[s] + y[b]) / 3);
  }
  return { cx, cz, top, r: r2, y: y2, band: Int32Array.from(band) };
}

/** Punkte eines Netzes in Bindungs-Lage (Meter, y oben) */
function bindPositions(src: TuckSrc): Float32Array {
  const p = src.geo.attributes.position as BufferAttribute;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { _tv.fromBufferAttribute(p, i).applyMatrix4(src.bind); out[i * 3] = _tv.x; out[i * 3 + 1] = _tv.y; out[i * 3 + 2] = _tv.z; }
  return out;
}

/**
 * Hosen-Netz für ein Paar Hose × Schaftstiefel (geteilt je Kombination, null = nichts zu tun). Rein bis auf den Zwischenspeicher; die Quelle
 * bleibt unverändert.
 */
export function tuckedLegs(key: string, legs: TuckSrc, boots: TuckSrc[]): BufferGeometry | null {
  const hit = tucked.get(key);
  if (hit !== undefined) return hit;
  let out: BufferGeometry | null = null;
  const boot = boots[0];
  const idx = legs.geo.index;
  if (boot && idx && legs.geo.attributes.position.count > 0 && boot.geo.attributes.position.count > 0) {
    const bp = bindPositions(boot);
    const rings = [tuckRing(bp, -1), tuckRing(bp, 1)];
    if (rings[0] || rings[1]) {
      const g = legs.geo.clone();
      const lp = bindPositions(legs);
      const pos = g.attributes.position as BufferAttribute;
      const n = pos.count, S = TUCK.sectors;
      const inv = legs.bind.clone().invert();
      const deep = new Uint8Array(n);
      // Gewichte und Formschlüssel dürfen nur zwischen Netzen mit gleicher Bindung und gleicher Gelenk-Reihenfolge wandern
      const mate = legs.canonical && boot.canonical && sameMatrix(legs.bind, boot.bind);
      const lm = g.morphAttributes.position as BufferAttribute[] | undefined, bm = boot.geo.morphAttributes.position as BufferAttribute[] | undefined;
      const morphMate = mate && !!lm && !!bm && lm.length === bm.length;
      const lsi = g.attributes.skinIndex as BufferAttribute, lsw = g.attributes.skinWeight as BufferAttribute;
      const bsi = boot.geo.attributes.skinIndex as BufferAttribute, bsw = boot.geo.attributes.skinWeight as BufferAttribute;
      let moved = 0;
      for (let i = 0; i < n; i++) {
        const x = lp[i * 3], y = lp[i * 3 + 1], z = lp[i * 3 + 2];
        const ring = Math.abs(x) < TUCK.side ? null : rings[x < 0 ? 0 : 1];
        if (!ring || y > ring.top + TUCK.up) continue;
        const dx = x - ring.cx, dz = z - ring.cz;
        const r = Math.hypot(dx, dz);
        // Rand und Öffnung in dieser Richtung (zwischen den Richtungs-Mitten gemischt)
        const f = (Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * S - 0.5;
        const s0 = ((Math.floor(f) % S) + S) % S, s1 = (s0 + 1) % S, k = f - Math.floor(f);
        const yr = ring.y[s0] * (1 - k) + ring.y[s1] * k, rr = ring.r[s0] * (1 - k) + ring.r[s1] * k;
        if (y > yr + TUCK.up) continue;
        if (y < yr - TUCK.depth) deep[i] = 1;
        const y0 = yr - 0.005;
        let lim: number;
        if (y <= y0) lim = Math.max(rr * 0.6, rr - TUCK.clear - (y0 - y) * TUCK.taper);
        else { const t = (y - y0) / (TUCK.up + 0.005); lim = rr - TUCK.clear + t * t * TUCK.flare; }
        if (r <= lim || r < 1e-5) continue;
        const q = lim / r;
        const nx = ring.cx + dx * q, nz = ring.cz + dz * q;
        _tv.set(nx, y, nz).applyMatrix4(inv);
        pos.setXYZ(i, _tv.x, _tv.y, _tv.z);
        moved++;
        if (!mate || y > yr + TUCK.hold) continue;
        // im Schaft: wie der nächste Stiefelpunkt am Rand bewegen (Knochen, Körper-Regler)
        let best = -1, bd = Infinity;
        for (let b = 0; b < ring.band.length; b++) {
          const j = ring.band[b];
          const ex = bp[j * 3] - nx, ey = bp[j * 3 + 1] - y, ez = bp[j * 3 + 2] - nz;
          const d = ex * ex + ey * ey + ez * ez;
          if (d < bd) { bd = d; best = j; }
        }
        if (best < 0) continue;
        for (let c = 0; c < 4; c++) { lsi.setComponent(i, c, bsi.getComponent(best, c)); lsw.setComponent(i, c, bsw.getComponent(best, c)); }
        if (morphMate) for (let m = 0; m < lm!.length; m++) lm![m].setXYZ(i, bm![m].getX(best), bm![m].getY(best), bm![m].getZ(best));
      }
      const nt = idx.count / 3;
      const keep = new Uint8Array(nt);
      let cut = 0;
      for (let t = 0; t < nt; t++) {
        keep[t] = deep[idx.getX(t * 3)] && deep[idx.getX(t * 3 + 1)] && deep[idx.getX(t * 3 + 2)] ? 0 : 1;
        if (!keep[t]) cut++;
      }
      if (moved || cut) {
        out = compact(g, keep);
        if (out) { out.userData = { ...legs.geo.userData, tuck: { moved, cut } }; markShared(out); noteDerived(tucked, key, out, legs.geo, null, true); }
      }
      g.dispose();
    }
  }
  tucked.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Lagen zwischen zwei Kleidungsstücken (4.9.5b Block B 3A)

/**
 * Untere Lage unter einer oberen: Hose unter dem Oberteil (Achse y, Schnitte quer zum Rumpf), Ärmel unter Stulpen (Achse x, je Arm) und
 * Riemen niedriger Schuhe unter dem Hosensaum (Achse y, je Bein; 3B: die Knöchelriemen der Sandale stachen durch den Saum der Stoffhose).
 * Die obere Lage wird in Schnitte zu `slice` m und `sectors` Richtungen um die Schnittmitte zerlegt; je Feld zählt ihr äußerster Punkt. Punkte
 * der unteren Lage, die in einem bedeckten Feld weiter als „äußerster Punkt − `clear`“ (Rumpf `clearTorso`) hinausragen, rücken radial darunter (höchstens
 * `maxMove`; weiter abstehender Zierrat bleibt). Bedeckt heißt: das Feld oder seine Nachbarn tragen Punkte der oberen Lage – offene
 * Mantelfronten und Säume bleiben frei, Lücken bis `gap` Richtungen werden geschlossen.
 */
export const LAYER = { slice: 0.012, sectors: 48, sample: 0.006, clear: 0.004, clearTorso: 0.012, clearLeg: 0.006, legSide: 0.02, maxMove: 0.09, gap: 2,
  hideDepth: 0.06, hideSpread: 2, hideAbove: 0.02 } as const;
/**
 * Abschluss Block B – „Oberteil dominiert Hose“: Hosenpunkte, die tief unter dem Oberteil liegen, fallen ganz weg (wie die Hose im Stiefelschaft).
 * Tief heißt: in dieser Richtung UND den `hideSpread` Nachbarrichtungen ist das Oberteil vom Punkt abwärts lückenlos mindestens `hideDepth`
 * lang vorhanden (echte Abtastung, nicht die geschlossenen Lücken – offene Fronten von Gehrock, Waffenrock und Robe bleiben sichtbar), und der
 * Punkt liegt über der Hüfte (`minY` = Oberschenkel-Gelenk + `hideAbove`): unterhalb schwingen Rockschöße, dort wird nur geschoben. Ein Dreieck
 * fällt nur, wenn alle drei Ecken tief liegen.
 */
export interface LayerHide { minY: number }

const layered = new Map<string, BufferGeometry | null>();

/**
 * Fläche der oberen Lage in Bindungs-Lage, dicht abgetastet (Eckpunkte plus Raster auf jedem Dreieck, Abstand ≤ `step`): die Eckpunkte allein
 * sind zu dünn (unter zwei je Feld), dann bestimmte ein einzelner Futterpunkt die Grenze und die untere Lage blieb draußen.
 */
function surfaceSamples(src: TuckSrc, step: number): Float32Array {
  const p = bindPositions(src), idx = src.geo.index;
  if (!idx) return p;
  const ix = idx.array, out: number[] = Array.from(p);
  for (let t = 0; t + 2 < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const L = Math.max(Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]), Math.hypot(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]),
      Math.hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]));
    const n = Math.min(12, Math.ceil(L / step));
    if (n < 2) continue;
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      if ((i === 0 && j === 0) || i === n || j === n) continue;   // Ecken stehen schon drin
      const u = i / n, v = j / n;
      for (let k = 0; k < 3; k++) out.push(p[a + k] + (p[b + k] - p[a + k]) * u + (p[c + k] - p[a + k]) * v);
    }
  }
  return new Float32Array(out);
}

export function underOuter(key: string, inner: TuckSrc, outers: TuckSrc[], axis: 'torso' | 'arms' | 'legs', hide?: LayerHide): BufferGeometry | null {
  const hit = layered.get(key);
  if (hit !== undefined) return hit;
  let out: BufferGeometry | null = null;
  const S = LAYER.sectors;
  const op: Float32Array[] = outers.filter((o) => o.geo.attributes.position.count > 0).map((o) => surfaceSamples(o, LAYER.sample));
  if (op.length && inner.geo.attributes.position.count > 0) {
    const ip = bindPositions(inner);
    // a = Längsachse, (u, v) = Querschnitt
    const A = axis === 'arms' ? 0 : 1, U = axis === 'arms' ? 1 : 0, V = 2;
    const sides = axis === 'torso' ? [0] : [-1, 1];
    const sideMin = axis === 'legs' ? LAYER.legSide : 0.12;
    const pos = (inner.geo.attributes.position as BufferAttribute).clone();
    const inv = inner.bind.clone().invert();
    let moved = 0;
    const deep = hide && axis === 'torso' ? new Uint8Array(ip.length / 3) : null;
    let nDeep = 0;
    for (const sg of sides) {
      const ok = (p: Float32Array, i: number) => sg === 0 || p[i * 3] * sg > sideMin;
      let lo = Infinity, hi = -Infinity;
      for (const p of op) for (let i = 0; i < p.length / 3; i++) if (ok(p, i)) { const a = p[i * 3 + A]; if (a < lo) lo = a; if (a > hi) hi = a; }
      if (!(hi > lo)) continue;
      const ns = Math.ceil((hi - lo) / LAYER.slice) + 1;
      const cu = new Float64Array(ns), cv = new Float64Array(ns), cn = new Int32Array(ns);
      for (const p of op) for (let i = 0; i < p.length / 3; i++) {
        if (!ok(p, i)) continue;
        const s = Math.round((p[i * 3 + A] - lo) / LAYER.slice);
        cu[s] += p[i * 3 + U]; cv[s] += p[i * 3 + V]; cn[s]++;
      }
      for (let s = 0; s < ns; s++) if (cn[s]) { cu[s] /= cn[s]; cv[s] /= cn[s]; }
      const rmax = new Float32Array(ns * S).fill(-1);
      const sec = (du: number, dv: number) => Math.min(S - 1, Math.floor((Math.atan2(du, dv) + Math.PI) / (2 * Math.PI) * S));
      for (const p of op) for (let i = 0; i < p.length / 3; i++) {
        if (!ok(p, i)) continue;
        const s = Math.round((p[i * 3 + A] - lo) / LAYER.slice);
        const du = p[i * 3 + U] - cu[s], dv = p[i * 3 + V] - cv[s];
        const k = s * S + sec(du, dv), r = Math.hypot(du, dv);
        if (r > rmax[k]) rmax[k] = r;
      }
      // kleine Lücken zwischen bedeckten Richtungen schließen (der kleinere Nachbar gilt), offene Fronten bleiben offen
      const filled = rmax.slice();
      for (let s = 0; s < ns; s++) for (let q = 0; q < S; q++) {
        if (rmax[s * S + q] >= 0) continue;
        let a = -1, b = -1;
        for (let d = 1; d <= LAYER.gap + 1 && (a < 0 || b < 0); d++) {
          if (a < 0 && rmax[s * S + (q + d) % S] >= 0) a = rmax[s * S + (q + d) % S];
          if (b < 0 && rmax[s * S + (q - d + S) % S] >= 0) b = rmax[s * S + (q - d + S) % S];
        }
        if (a >= 0 && b >= 0) filled[s * S + q] = Math.min(a, b);
      }
      const hideSl = Math.ceil(LAYER.hideDepth / LAYER.slice);
      // Dreiecke der oberen Lage je Feld: ein tiefer Hosenpunkt fällt nur, wenn der Strahl von ihm radial nach außen das Oberteil trifft
      // (Kerben und Schnürlöcher am Ledergürtel sind kleiner als ein Feld – dort sah man sonst ins Leere)
      const cells = deep ? triCells(outers, A, U, V, lo, ns, S, cu, cv, sec) : null;
      for (let i = 0; i < ip.length / 3; i++) {
        if (sg !== 0 && ip[i * 3] * sg < sideMin) continue;
        const s = Math.round((ip[i * 3 + A] - lo) / LAYER.slice);
        if (s < 0 || s >= ns || !cn[s]) continue;
        const du = ip[i * 3 + U] - cu[s], dv = ip[i * 3 + V] - cv[s];
        const r = Math.hypot(du, dv);
        if (r < 1e-5) continue;
        const q = sec(du, dv);
        if (deep && ip[i * 3 + A] > hide!.minY && s >= hideSl) {
          // vom Punkt abwärts lückenlos bedeckt, in allen Nachbarrichtungen (echte Abtastung)
          let ok = true;
          for (let dq = -LAYER.hideSpread; dq <= LAYER.hideSpread && ok; dq++) {
            const qq = (q + dq + S) % S;
            for (let t = s + 1; t >= s - hideSl && ok; t--) if (t >= ns || rmax[t * S + qq] < 0) ok = false;
          }
          // eigener Strahl und die Nachbarfelder darüber/darunter und seitlich: in der Pose verschieben sich die Lagen um einige Millimeter
          if (ok && cells) for (const [da, dl] of RAY_SPREAD) {
            const w = Math.abs(dl) > 0.01 ? 2 : 0;
            let hit = false;
            for (let dq = -w; dq <= w && !hit; dq++) hit = rayOut(cells, s * S + (q + dq + S) % S, ip, i, du / r, dv / r, A, U, V, da, dl);
            if (!hit) { ok = false; break; }
          }
          // schräge Strahlen (Blick von vorn/seitlich zwischen zwei Lagen hindurch, etwa Weste und Mantelkante des Gehrocks)
          if (ok && cells) for (const a of RAY_TILT) {
            const ca = Math.cos(a), sa = Math.sin(a), eu = (du * ca - dv * sa) / r, ev = (du * sa + dv * ca) / r;
            let hit = false;
            for (let dq = -6; dq <= 6 && !hit; dq++) hit = rayOut(cells, s * S + (q + dq + S) % S, ip, i, eu, ev, A, U, V, 0, 0, RAY_TILT_MAX);
            if (!hit) { ok = false; break; }
          }
          if (ok) { deep[i] = 1; nDeep++; }
        }
        if (filled[s * S + q] < 0) continue;
        // Grenze = kleinster bedeckter Wert der Nachbarschaft (vorsichtig an Kanten der Abtastung)
        let lim = Infinity;
        for (let ds = -1; ds <= 1; ds++) {
          const t = s + ds;
          if (t < 0 || t >= ns) continue;
          for (let dq = -1; dq <= 1; dq++) { const w = filled[t * S + (q + dq + S) % S]; if (w >= 0 && w < lim) lim = w; }
        }
        // Hose unter dem Oberteil tiefer: Oberschenkel und Hüfte bewegen die beiden Lagen in der Pose gegeneinander
        lim -= axis === 'torso' ? LAYER.clearTorso : axis === 'legs' ? LAYER.clearLeg : LAYER.clear;
        // weit abstehender Zierrat bleibt – außer am Rumpf, wo das Oberteil noch mindestens zwei Schnitte tiefer reicht: dort sticht er
        // sonst durchs Oberteil (Abschluss B: Schärpen-Schleife durch das Leder) und kommt nun erst unter dem Saum hervor
        const tucked = axis === 'torso' && s >= 2 && rmax[(s - 1) * S + q] >= 0 && rmax[(s - 2) * S + q] >= 0;
        if (!(lim > 0) || r <= lim || (r - lim > LAYER.maxMove && !tucked)) continue;
        const f = lim / r;
        _tv.set(0, 0, 0);
        _tv.setComponent(A, ip[i * 3 + A]); _tv.setComponent(U, cu[s] + du * f); _tv.setComponent(V, cv[s] + dv * f);
        _tv.applyMatrix4(inv);
        pos.setXYZ(i, _tv.x, _tv.y, _tv.z);
        moved++;
      }
    }
    // Randstreifen: neben sichtbar bleibender Hose fällt nichts (in der Pose rutschen Lagen des Oberteils um 1 – 2 cm, etwa die Westenkante des Gehrocks)
    if (deep && nDeep && inner.geo.index) nDeep = erodeDeep(deep, ip, inner.geo.index.array);
    // tief verdeckte Dreiecke fallen (eigener Index nur dann, sonst teilt die Kombination den Index der Quelle)
    let index = inner.geo.index, hidden = 0;
    if (deep && nDeep && index && !inner.geo.groups.length) {
      const src = index.array, keep: number[] = [];
      for (let t = 0; t + 2 < src.length; t += 3) {
        if (deep[src[t]] && deep[src[t + 1]] && deep[src[t + 2]]) { hidden++; continue; }
        keep.push(src[t], src[t + 1], src[t + 2]);
      }
      if (hidden) index = new BufferAttribute(src instanceof Uint32Array ? Uint32Array.from(keep) : Uint16Array.from(keep), 1);
    }
    if (moved || hidden) {
      // nur die Lage ist neu; Index, Normalen, UV, Gewichte und Formschlüssel teilt die Kombination mit der Quelle (kein Speicherstau beim Durchklicken)
      out = recycleDerived(layered, inner.geo);
      if (out) {
        rewritePosition(out, pos);
        out.setIndex(index);
      } else {
        out = new BufferGeometry();
        for (const [n, a] of Object.entries(inner.geo.attributes)) out.setAttribute(n, n === 'position' ? pos : a);
        out.setIndex(index);
        out.morphAttributes = inner.geo.morphAttributes;
        out.morphTargetsRelative = inner.geo.morphTargetsRelative;
        for (const g of inner.geo.groups) out.addGroup(g.start, g.count, g.materialIndex);
        markShared(out);
      }
      // srcIndex: Verweis auf den Index der Quelle (nur für Prüfungen, kein eigener Speicher)
      out.userData = { ...inner.geo.userData, layered: moved, hidden, srcIndex: hidden ? inner.geo.index : null };
      out.computeBoundingSphere();
      noteDerived(layered, key, out, inner.geo, ['position'], index !== inner.geo.index);
    }
  }
  layered.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Umhang über dem Oberteil (Block C1)
// ---------------------------------------------------------------------------------------------------------------------------------------------

/**
 * Anhebungs-Tabelle eines Umhangs (tools/blender/hero495/capes495.py `over_table`): die Datei trägt den Umhang in der Lage über der bloßen
 * Haut; je Oberteil steht für jeden betroffenen Punkt, wie weit er entlang einer festen Richtung hinaus muss, damit der Umhang über diesem
 * Oberteil liegt. `pts` je Punkt: x, y, z (Bindungs-Lage, y oben, 1/10 mm), Richtung × 1000, dann die Anhebung je Oberteil (1/10 mm).
 */
export interface CapeOver { tops: string[]; stride: number; pts: Int32Array;
  /** 6.0: neu gebauter Umhang – die letzten Punkte des Netzes heben sich nach dieser Tabelle (`gear600/capeLift.ts`) */
  add?: CapeLift | null }

const caped = new Map<string, BufferGeometry | null>();
/** Suchweite der Zuordnung Netzpunkt → Tabellenpunkt (Draco rundet auf 0,1 mm, `armBulk` rückt Schulterpunkte um wenige Millimeter) */
const CAPE_MATCH = 0.006;

/**
 * Umhang-Netz für ein Paar Umhang × Oberteil (geteilt je Kombination, null = nichts zu tun: kein Oberteil oder keine Tabelle). Nur die Lage
 * ist neu; Index, Normalen, UV, Gewichte und Formschlüssel teilt die Kombination mit der Quelle. Rein bis auf den Zwischenspeicher.
 */
export function capeOver(key: string, cape: TuckSrc, over: CapeOver, top: string): BufferGeometry | null {
  const hit = caped.get(key);
  if (hit !== undefined) return hit;
  let out: BufferGeometry | null = null;
  const ti = over.tops.indexOf(top), S = over.stride, T = over.pts, n = T.length / S;
  const src = cape.geo.attributes.position as BufferAttribute | undefined;
  const own = over.add ? liftOf(over.add, top) : null, from = src && own ? src.count - own.length : src?.count ?? 0;
  if ((ti >= 0 && n > 0 || own) && src && src.count > 0) {
    // Tabellenpunkte in ein Raster (Zellgröße = Suchweite)
    const cell = CAPE_MATCH, grid = new Map<number, number[]>();
    const ck = (x: number, y: number, z: number) => ((Math.floor(x / cell) + 4096) * 8192 + Math.floor(y / cell) + 4096) * 8192 + Math.floor(z / cell) + 4096;
    for (let j = 0; j < n; j++) {
      if (T[j * S + 6 + ti] <= 0) continue;
      const k = ck(T[j * S] * 1e-4, T[j * S + 1] * 1e-4, T[j * S + 2] * 1e-4);
      const l = grid.get(k);
      if (l) l.push(j); else grid.set(k, [j]);
    }
    const bp = bindPositions(cape);
    const pos = src.clone();
    const inv = cape.bind.clone().invert();
    let moved = 0;
    if (own && over.add) for (let i = Math.max(0, from), d = [0, 0, 0]; i < src.count; i++) {
      const lift = own[i - from] * LIFT_UNIT;
      if (!lift) continue;
      const x = bp[i * 3], y = bp[i * 3 + 1], z = bp[i * 3 + 2];
      liftDir(x, y, z, over.add.y * 1e-4, over.add.z * 1e-4, over.add.h * 1e-4, d);
      _tv.set(x + d[0] * lift, y + d[1] * lift, z + d[2] * lift).applyMatrix4(inv);
      pos.setXYZ(i, _tv.x, _tv.y, _tv.z);
      moved++;
    }
    if (ti >= 0) for (let i = 0; i < from; i++) {
      const x = bp[i * 3], y = bp[i * 3 + 1], z = bp[i * 3 + 2];
      let best = -1, bd = cell * cell;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
        const l = grid.get(ck(x + a * cell, y + b * cell, z + c * cell));
        if (!l) continue;
        for (const j of l) {
          const dx = T[j * S] * 1e-4 - x, dy = T[j * S + 1] * 1e-4 - y, dz = T[j * S + 2] * 1e-4 - z, d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = j; }
        }
      }
      if (best < 0) continue;
      const lift = T[best * S + 6 + ti] * 1e-4;
      _tv.set(x + T[best * S + 3] * 1e-3 * lift, y + T[best * S + 4] * 1e-3 * lift, z + T[best * S + 5] * 1e-3 * lift).applyMatrix4(inv);
      pos.setXYZ(i, _tv.x, _tv.y, _tv.z);
      moved++;
    }
    if (moved) {
      out = recycleDerived(caped, cape.geo);
      if (out) rewritePosition(out, pos);
      else {
        out = new BufferGeometry();
        for (const [nm, a] of Object.entries(cape.geo.attributes)) out.setAttribute(nm, nm === 'position' ? pos : a);
        out.setIndex(cape.geo.index);
        out.morphAttributes = cape.geo.morphAttributes;
        out.morphTargetsRelative = cape.geo.morphTargetsRelative;
        for (const g of cape.geo.groups) out.addGroup(g.start, g.count, g.materialIndex);
        markShared(out);
      }
      out.userData = { ...cape.geo.userData, caped: moved };
      out.computeBoundingSphere();
      noteDerived(caped, key, out, cape.geo, ['position'], false);
    }
  }
  caped.set(key, out);
  return out;
}

interface TriCells { p: Float32Array[]; ix: ArrayLike<number>[]; b: (number[] | undefined)[] }

/** Dreiecke der oberen Lage nach Feld (Schnitt × Richtung, je eine Richtung Rand), für den Strahltest der Ausblendung */
function triCells(outers: TuckSrc[], A: number, U: number, V: number, lo: number, ns: number, S: number,
  cu: Float64Array, cv: Float64Array, sec: (du: number, dv: number) => number): TriCells {
  const c: TriCells = { p: [], ix: [], b: new Array(ns * S) };
  const qs = [0, 0, 0];
  for (const o of outers) {
    const idx = o.geo.index;
    if (!idx || !o.geo.attributes.position.count) continue;
    const p = bindPositions(o), ix = idx.array, oi = c.p.length;
    c.p.push(p); c.ix.push(ix);
    for (let t = 0; t + 2 < ix.length; t += 3) {
      let s0 = Infinity, s1 = -Infinity;
      for (let k = 0; k < 3; k++) { const s = (p[ix[t + k] * 3 + A] - lo) / LAYER.slice; if (s < s0) s0 = s; if (s > s1) s1 = s; }
      const a0 = Math.max(0, Math.round(s0) - 1), a1 = Math.min(ns - 1, Math.round(s1) + 1);
      if (a1 < a0) continue;
      const sm = Math.min(ns - 1, Math.max(0, Math.round((s0 + s1) / 2)));
      for (let k = 0; k < 3; k++) { const j = ix[t + k] * 3; qs[k] = sec(p[j + U] - cu[sm], p[j + V] - cv[sm]); }
      qs.sort((x, y) => x - y);
      // kürzester Bogen über die drei Richtungen (über die Naht bei ±π hinweg)
      let q0 = qs[0], q1 = qs[2];
      const g01 = qs[1] - qs[0], g12 = qs[2] - qs[1], g20 = qs[0] + S - qs[2];
      if (g01 > g20 && g01 >= g12) { q0 = qs[1]; q1 = qs[0] + S; } else if (g12 > g20 && g12 > g01) { q0 = qs[2]; q1 = qs[1] + S; }
      if (q1 - q0 > S / 2) { q0 = 0; q1 = S - 1; }
      for (let s = a0; s <= a1; s++) for (let q = q0 - 1; q <= q1 + 1; q++) {
        const k = s * S + ((q % S) + S) % S;
        (c.b[k] ??= []).push(oi * 4194304 + t);
      }
    }
  }
  return c;
}

/**
 * Randstreifen (m), in dem die Hose neben sichtbar bleibender Hose immer stehen bleibt: quer 4 cm (Westen- und Mantelkanten rutschen in der Pose
 * bis 3 cm), längs 7 cm (der Westensaum hebt sich mit kräftiger Statur und in der Kampfhaltung)
 */
const HIDE_MARGIN = 0.04, HIDE_MARGIN_Y = 0.07;

/**
 * Nimmt tiefe Punkte zurück, die im Ellipsoid (`HIDE_MARGIN` quer, `HIDE_MARGIN_Y` längs) um einen benutzten, nicht tiefen Punkt liegen
 * (Bindungs-Lage, Längsachse y); liefert die neue Zahl.
 */
function erodeDeep(deep: Uint8Array, ip: Float32Array, ix: ArrayLike<number>): number {
  const C = HIDE_MARGIN, ky = HIDE_MARGIN / HIDE_MARGIN_Y, n = deep.length, used = new Uint8Array(n), grid = new Map<number, number[]>();
  for (let t = 0; t < ix.length; t++) used[ix[t]] = 1;
  const cell = (x: number, y: number, z: number) => ((Math.floor(x / C) + 512) * 1024 + Math.floor(y * ky / C) + 512) * 1024 + Math.floor(z / C) + 512;
  for (let i = 0; i < n; i++) if (used[i] && !deep[i]) {
    const k = cell(ip[i * 3], ip[i * 3 + 1], ip[i * 3 + 2]);
    let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(i);
  }
  const drop: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!deep[i]) continue;
    const x = ip[i * 3], y = ip[i * 3 + 1], z = ip[i * 3 + 2], cx = Math.floor(x / C), cy = Math.floor(y * ky / C), cz = Math.floor(z / C);
    let near = false;
    for (let a = -1; a <= 1 && !near; a++) for (let b = -1; b <= 1 && !near; b++) for (let c = -1; c <= 1 && !near; c++) {
      const l = grid.get(((cx + a + 512) * 1024 + cy + b + 512) * 1024 + cz + c + 512);
      if (l) for (const j of l) {
        const dx = ip[j * 3] - x, dy = (ip[j * 3 + 1] - y) * ky, dz = ip[j * 3 + 2] - z;
        if (dx * dx + dy * dy + dz * dz < C * C) { near = true; break; }
      }
    }
    if (near) drop.push(i);
  }
  for (const i of drop) deep[i] = 0;
  let m = 0;
  for (let i = 0; i < n; i++) m += deep[i];
  return m;
}

/**
 * Strahlen der Ausblende-Prüfung: Versatz längs der Achse und quer (m). Längs bleiben 12 mm im Rand der Feld-Einträge (±1 Schnitt);
 * quer prüfen die 20-mm-Strahlen auch die Nachbarfelder: in der Pose rutscht die Westenkante des Gehrocks um 1 – 2 cm (Lücke zum Mantel)
 */
const RAY_SPREAD: readonly (readonly [number, number])[] = [[0, 0], [0.008, 0], [-0.008, 0], [0.012, 0], [-0.012, 0], [0, 0.008], [0, -0.008], [0, 0.02], [0, -0.02]];
/** schräge Prüfstrahlen der Ausblendung (rad gegen die Richtung nach außen, um die Längsachse gedreht) */
const RAY_TILT: readonly number[] = [0.5, -0.5, 0.95, -0.95, 1.3, -1.3];
/** Reichweite der schrägen Strahlen (m): weiter entfernte Teile des Oberteils (Ärmel in der Bindungs-Lage) verdecken in der Pose nichts */
const RAY_TILT_MAX = 0.07;
const _ro = [0, 0, 0], _rd = [0, 0, 0];

/**
 * Trifft der Strahl vom Punkt `i` radial nach außen (Richtung (du, dv) im Querschnitt) ein Dreieck der oberen Lage im Feld `k`?
 * `da`/`dl` versetzen den Ursprung längs der Achse bzw. quer zur Richtung.
 */
function rayOut(c: TriCells, k: number, ip: Float32Array, i: number, du: number, dv: number, A: number, U: number, V: number, da: number, dl: number, tMax = Infinity): boolean {
  const list = c.b[k];
  if (!list) return false;
  _ro[0] = ip[i * 3]; _ro[1] = ip[i * 3 + 1]; _ro[2] = ip[i * 3 + 2];
  _ro[A] += da; _ro[U] -= dv * dl; _ro[V] += du * dl;
  const ox = _ro[0], oy = _ro[1], oz = _ro[2];
  const d = _rd; d[0] = 0; d[1] = 0; d[2] = 0; d[U] = du; d[V] = dv;
  for (const e of list) {
    const oi = Math.floor(e / 4194304), t = e - oi * 4194304, p = c.p[oi], ix = c.ix[oi];
    const a = ix[t] * 3, b = ix[t + 1] * 3, cc = ix[t + 2] * 3;
    const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2];
    const e2x = p[cc] - p[a], e2y = p[cc + 1] - p[a + 1], e2z = p[cc + 2] - p[a + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det, tx = ox - p[a], ty = oy - p[a + 1], tz = oz - p[a + 2];
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (tt > 0 && tt < tMax) return true;
  }
  return false;
}

/** Höhe, über der die Hose unter dem Oberteil wegfallen darf: höheres Oberschenkel-Gelenk der Grundfigur (Bindungs-Lage) + `hideAbove` */
const hideOf = new WeakMap<HeroBody, LayerHide>();
function layerHideOf(body: HeroBody): LayerHide {
  let h = hideOf.get(body);
  if (!h) {
    let y = -Infinity;
    for (const n of ['J_Bip_L_UpperLeg', 'J_Bip_R_UpperLeg']) {
      const k = body.joints.indexOf(n);
      if (k >= 0) y = Math.max(y, _tv.setFromMatrixPosition(_hm.copy(body.ibm[k]).invert()).y);
    }
    h = { minY: (Number.isFinite(y) ? y : 0.9) + LAYER.hideAbove };
    hideOf.set(body, h);
  }
  return h;
}
const _hm = new Matrix4();

const tuckCovers = new Map<string, Uint32Array | null>();

/**
 * Beinhaut unter „Hose im Schaft“: alle Körperpunkte der Beine bis `skin` m über dem Schaftrand (Zählung der Abdeck-Listen). Im Schaft liegt die
 * Hose `clear` innerhalb der Öffnung – Haut, die dem Leder näher ist, stünde sonst als Punkt zwischen Stoff und Stiefelrand. Nur wenn die Hose bis
 * in den Schaft reicht (eine Kniehose lässt das Bein darunter frei). Geteilt je Kombination.
 */
function tuckCover(key: string, body: HeroBody, legs: TuckSrc[], boots: TuckSrc[]): Uint32Array | null {
  const hit = tuckCovers.get(key);
  if (hit !== undefined) return hit;
  let out: Uint32Array | null = null;
  const boot = boots[0];
  if (boot && boot.geo.attributes.position.count > 0) {
    const bp = bindPositions(boot);
    const rings = [tuckRing(bp, -1), tuckRing(bp, 1)];
    // tiefster Hosenpunkt je Bein
    const low = [Infinity, Infinity];
    for (const l of legs) {
      const lp = bindPositions(l);
      for (let i = 0; i < lp.length; i += 3) { if (Math.abs(lp[i]) < TUCK.side) continue; const k = lp[i] < 0 ? 0 : 1; if (lp[i + 1] < low[k]) low[k] = lp[i + 1]; }
    }
    const list: number[] = [];
    const S = TUCK.sectors;
    for (const part of body.parts) {
      const pp = bindPositions(part);
      for (let i = 0; i < pp.length / 3; i++) {
        const x = pp[i * 3], y = pp[i * 3 + 1], z = pp[i * 3 + 2];
        if (Math.abs(x) < TUCK.side) continue;
        const k = x < 0 ? 0 : 1, ring = rings[k];
        if (!ring || low[k] > ring.top - 0.02 || y > ring.top + TUCK.skin) continue;
        const dx = x - ring.cx, dz = z - ring.cz;
        const s = Math.min(S - 1, Math.floor((Math.atan2(dx, dz) + Math.PI) / (2 * Math.PI) * S));
        // nur das Bein in diesem Schaft (nie eine Hand, die in Bindungs-Lage zufällig tief hängt)
        if (y > ring.y[s] + TUCK.skin || Math.hypot(dx, dz) > ring.r[s] * 1.8) continue;
        list.push(part.offset + i);
      }
    }
    if (list.length) out = Uint32Array.from(list);
  }
  tuckCovers.set(key, out);
  return out;
}

function releaseCulled(k: string) {
  const e = culled.get(k);
  if (!e) return;
  e.users--;
  if (culled.size <= CULL_KEEP) return;
  // über dem Vorrat: alle ungenutzten Kombinationen freigeben (die Original-Netze des Körpers bleiben)
  for (const [key, c] of culled) {
    if (c.users > 0) continue;
    culled.delete(key);
    const body = bodyDone.get(key.startsWith('female|') ? 'female' : 'male');
    for (const g of c.geo) if (g && !body?.parts.some((p) => p.geo === g)) releaseCut(g);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Anziehen

/** Was eine Figur gerade an Hero-Netzen trägt */
export class HeroDress {
  meshes: SkinnedMesh[] = [];
  /** Skelette dieser Figur (das gemeinsame zuerst; Teile mit abweichender Ruhelage bekommen ein eigenes) */
  skeletons: Skeleton[] = [];
  /** 6.0: Stoffgitter der getragenen langen Kleider (`Character.update` rechnet sie nach dem Rig) */
  cloth: FigureCloth[] = [];
  /** Gewichte der 20 Morph-Ziele – alle Netze der Figur teilen dieses Feld */
  readonly inf: number[] = new Array<number>(HERO_KEYS.length).fill(0);
  /** Netze mit eigenen, gekürzten Formschlüsseln (Frisuren): Gewichte über `morphTargetDictionary` aus `inf` */
  named: SkinnedMesh[] = [];
  outfit: HeroOutfit | null = null;
  cullKey = '';
  key = '';
  /** 4.9.5b: Gesichts-Ebene (Augen, Brauen, Make-up, Zeichen, Lidschlag, Blick) – Uniforms der eigenen Haut */
  readonly face: HeroFace;
  /** eigene Haut-Materialien dieser Figur (werden beim Ausziehen freigegeben) */
  ownMats: Material[] = [];
  /** Block C1: abgeleitete Netze je Kombination, die diese Figur gerade trägt (Nutzung im Vorrat gezählt) */
  derived: BufferGeometry[] = [];
  /**
   * 4.9.6c-2: Figur der Spielwelt (echtes PBR, sobald `setHeroWorldPbr(true)` gilt); Editor, Face-Off und Bühnen setzen `false` und behalten den
   * Studio-Look (Toon-Pfad C2/C2.5)
   */
  world = true;
  /** Material-Pfad der aktuell getragenen Netze (true = PBR) – `heroPbrStale` meldet, wenn die Figur neu angezogen werden muss */
  pbr = false;
  /** Vorwärm-Figur: trägt PBR schon vor dem Welt-Schalter (`withHeroPbr`), damit die Programme vor dem Spielstart übersetzt sind */
  forcePbr = false;
  constructor(seed = ++dressSeed) { this.face = new HeroFace(seed); }
}
let dressSeed = 0;

/**
 * 4.9.6c-2: Weltfiguren zeichnen erst ab dem ersten Spielstart mit echtem PBR. Vorher (Titelbild, Charaktererstellung) tragen auch sie den
 * Toon-Pfad der Bühnen: so übersetzt das Hauptmenü und der Editor kein einziges PBR-Programm (Budget Menü ≤ 92, Editor ≤ 108 unverändert).
 */
let worldPbr = false;
let forcePbr = false;
export function setHeroWorldPbr(on: boolean) { worldPbr = on; }
/** Figuren, die in `fn` entstehen, tragen PBR unabhängig vom Welt-Schalter (Vorwärmen der Programme im Hintergrund) */
export function withHeroPbr<T>(fn: () => T): T {
  const prev = forcePbr;
  forcePbr = true;
  try { return fn(); } finally { forcePbr = prev; }
}
const wantPbr = (d: HeroDress) => d.world && (worldPbr || d.forcePbr);
/** Trägt die Figur gerade den falschen Material-Pfad (Welt-Schalter umgelegt)? */
export function heroPbrStale(d: HeroDress): boolean { return d.meshes.length > 0 && d.pbr !== wantPbr(d); }

/** Kennung eines Aussehens für die Hero-Netze (Änderungen außerhalb davon brauchen kein neues Anziehen) */
export function heroDressKey(look: CharacterLook): string {
  const o = heroOutfit(look);
  return [genderOf(look), o.top, o.legs, o.feet, o.hands, o.cape, o.flatHair ? 'flach' : o.hat, o.hair, o.beard, o.acc.join('+'), look.skin, look.hairColor, o.beard ? beardHexOf(look) ?? '' : '', look.clothA ?? '', look.clothB ?? ''].join('|');
}

/**
 * Netze für ein Aussehen anlegen (alles muss geladen sein: vorher `heroMissing`). bones = Knochen der Figur nach Namen, root = Elternknoten aller
 * Netze (der gedrehte Wurzelknoten der Figur).
 */
export function dressHero(d: HeroDress, look: CharacterLook, bones: Map<string, Bone>, root: Object3D): boolean {
  const sex = genderOf(look);
  const body = bodyDone.get(sex);
  if (!body) return false;
  const o = heroOutfit(look);
  const files = outfitFiles(o);
  const loaded = files.map((f) => ({ f, pc: pieceDone.get(`${f.file}_${sex}`) }));
  if (loaded.some((x) => x.pc === undefined)) return false;
  // der Vorrat wird erst nach dem Anziehen gekürzt: was die Figur gleich wieder trägt, soll nicht erst fallen und neu entstehen
  undressHero(d, false);
  d.outfit = o;
  d.key = heroDressKey(look);
  if (forcePbr) d.forcePbr = true;
  const pbr = wantPbr(d);
  d.pbr = pbr;
  const canon = new Skeleton(body.joints.map((n) => bones.get(n) ?? new Bone()), body.ibm);
  d.skeletons.push(canon);
  const add = (geo: BufferGeometry, part: HeroPart, mat: Material, shadow = true) => {
    const m = new SkinnedMesh(geo, mat);
    let sk = canon;
    if (!part.canonical) {
      sk = new Skeleton(part.joints.map((n) => bones.get(n) ?? new Bone()), part.ibm);
      d.skeletons.push(sk);
    }
    if (part.grid) {
      // Stoffgitter: eigenes Skelett mit den Knoten hinter den Knochen (gleiches Programm, eine Knochen-Textur mehr)
      const names = part.canonical ? body.joints : part.joints, own = names.map((n) => bones.get(n) ?? new Bone()), inv = part.canonical ? body.ibm : part.ibm, cloth = new FigureCloth(part.grid, names, own, inv, root);
      sk = new Skeleton([...own, ...cloth.nodes], [...inv, ...cloth.nodes.map(() => new Matrix4())]);
      d.skeletons.push(sk);
      d.cloth.push(cloth);
    }
    m.bind(sk, part.bind);
    if ((geo.userData as { cpuFree?: boolean }).cpuFree && geo.boundingSphere) {
      // Rückfall-Hüllkugel ohne Eckpunkt-Lesen (die CPU-Kopien sind nach dem Hochladen weg); fitCull setzt danach die gemeinsame
      m.boundingSphere = geo.boundingSphere.clone();
      freeMorphsAfterDraw(m);
    }
    const keys = (geo.userData as { heroKeys?: number[] }).heroKeys;
    if (keys) {
      // gekürzte Frisur: eigene Gewichte, Zuordnung über die Namen (setHeroShape füllt sie aus d.inf)
      m.morphTargetDictionary = Object.fromEntries(keys.map((k, i) => [HERO_KEYS[k], i]));
      m.morphTargetInfluences = new Array<number>(keys.length).fill(0);
      d.named.push(m);
    } else {
      m.morphTargetInfluences = d.inf;
    }
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.frustumCulled = true;
    m.userData.heroPart = true;
    root.add(m);
    d.meshes.push(m);
  };
  // Körper: verdeckte Haut weg, Unterwäsche unter Hose/Oberteil aus
  const covers: Uint32Array[] = [];
  const coverIds: string[] = [];
  for (const x of loaded) if (x.pc?.cover && x.f.slot !== 'hair' && x.f.slot !== 'hat' && x.f.slot !== 'acc') { covers.push(x.pc.cover); coverIds.push(x.f.file); }
  // Hose im Schaftstiefel: die Beinhaut im Schaft fällt ganz weg (sonst Hautpunkte zwischen Stoff und Stiefelrand)
  const bootX = loaded.find((x) => x.f.slot === 'feet'), legsX = loaded.find((x) => x.f.slot === 'legs');
  if (bootX?.pc?.tuck && legsX?.pc) {
    const tc = tuckCover(`${sex}|${legsX.f.file}|${bootX.f.file}`, body, legsX.pc.parts, bootX.pc.parts);
    if (tc) { covers.push(tc); coverIds.push(`tuck:${bootX.f.file}`); }
  }
  const hide = new Set<string>();
  if (o.legs || o.top === 'konrad') hide.add('bottoms');
  if (o.top) hide.add('tops');
  d.cullKey = `${sex}|${coverIds.sort().join('+')}|${[...hide].sort().join('+')}`;
  const cb = culledBody(body, d.cullKey, covers, hide);
  const skin = new Color(look.skin);
  const tint = new Color(Math.min(1.15, skin.r / SKIN_REF.r), Math.min(1.15, skin.g / SKIN_REF.g), Math.min(1.15, skin.b / SKIN_REF.b));
  const legPush = Math.max(PUSH_UNDER[o.top ?? ''] ?? PUSH.legs, o.legs === 'schaerpe' ? PUSH_PUFF[o.top ?? ''] ?? 0 : 0);
  body.parts.forEach((p, i) => {
    const geo = cb.geo[i];
    if (!geo) return;
    const isSkin = p.role === 'skin';
    // 4.9.5b: die Haut trägt die Gesichts-Ebene dieser Figur (eigenes Material, gleiches Programm)
    const mat = heroMat(isSkin ? tint : new Color(0xffffff), { col: p.mat.map, nrm: p.mat.normalMap, orm: p.mat.roughnessMap ?? p.mat.metalnessMap }, isSkin ? 'skin' : 'cloth', isSkin ? d.face : null, undefined, false, pbr, '', null, isSkin && o.legs ? [-(legPush + PUSH.skin), 0.1] : null);
    if (isSkin) d.ownMats.push(mat);
    add(geo, p, mat);
  });
  // Kleidung, Frisur, Bart, Zubehör
  const hairHex = heroHairColor(look.hairColor);
  // 4.9.5b: Haar-Grundfarbe ×2,2 mit kleinem Boden – schwarzes Haar war ein schwarzes Loch ohne Strähnen-Zeichnung. Piloten (3. Runde): die
  // Verstärkung gilt für alle Kanäle gemeinsam und hält den hellsten unter 0,98 – vorher wurde jeder Kanal einzeln auf 1 begrenzt, Rot lief bei
  // Blond an die Decke, Grün nicht: Blond bekam einen gelbgrünen Stich
  const hairC = new Color(hairHex);
  const headC = HERO_HEAD_C[sex];
  const bootEntry = loaded.find((x) => x.f.slot === 'feet');
  const bootPc = bootEntry?.pc ?? null, bootFile = bootEntry?.f.file ?? '';
  const topEntry = loaded.find((x) => x.f.slot === 'top'), handsEntry = loaded.find((x) => x.f.slot === 'hands'), legsEntry = loaded.find((x) => x.f.slot === 'legs');
  for (const { f, pc } of loaded) {
    if (!pc) continue;
    let mat: Material | null = null, linMat: Material | null = null;
    if (f.slot === 'beard') {
      // 4.9.5b: gleiche Helligkeit wie das Haupthaar (Bart-Shader ≈ ×0,76) – dunkle Bärte waren schwarze Flächen ohne Strähnen
      // Block C2: natürliches Dunkelbraun statt Schwarz – etwas heller und mit warmem Boden (schwarzes Haar wird Tiefbraun-Schwarz)
      if (beardDone) { const bh = beardHexOf(look); mat = beardMat(beardTone(bh ? new Color(heroHairColor(bh)) : hairC), beardDone, headC, pbr); }
    } else {
      const m = mapDone.get(f.item.tex);
      if (!m) continue;
      // Haar: graue Farbkarte × Haarfarbe (×2,2 wie in den Prüfbildern, farbtreu begrenzt)
      const isHair = f.slot === 'hair';
      const c = isHair ? boostHue(hairC, 2.2, 0.018) : new Color(0xffffff);
      const tint = isHair ? null : clothTintOf(HERO_CLOTH_TINT[f.item.tex], f.slot === 'legs' ? look.clothLegs ?? look.clothA : look.clothA, look.clothB);
      // 6.0: die Hose verliert die Tiefenprüfung gegen Rockschoß und Stiefelschaft (über niedrigen Schuhen erst ab Kniehöhe: dort liegt der
      // Saum über den Riemen); ihr Futter liegt noch eine Spur tiefer
      const push: [number, number] | null = f.slot === 'legs' ? [legPush, bootPc?.tuck ? -1 : PUSH.lowShoe] : f.slot === 'feet' && PUSH_UNDER[o.top ?? ''] ? [PUSH_UNDER[o.top ?? ''] * PUSH.shaft, PUSH.lowShoe] : f.slot === 'top' && CLOSED_TOPS.has(o.top ?? '') ? ONE_SIDED : f.slot === 'cape' ? LAYERED : null;
      mat = heroMat(c, m, SURF[f.item.surface], null, isHair ? headC : undefined, isHair && !!f.item.baked, pbr, f.item.tex, tint, push);
      if (tint) d.ownMats.push(mat);
      if (push && f.slot === 'legs' && pc.lining) {
        linMat = heroMat(c, m, SURF[f.item.surface], null, undefined, false, pbr, f.item.tex, tint, [legPush + PUSH.lining, -1]);
        if (tint) d.ownMats.push(linMat);
      }
    }
    if (!mat) continue;
    // Hose im Schaft eines Schaftstiefels: gekapptes, in die Öffnung gelegtes Netz je Kombination (geteilt)
    const tuckOn = f.slot === 'legs' && !!bootPc?.tuck;
    // Lagen: die Hose liegt unter dem Oberteil, die Ärmel unter den Stulpen, niedrige Schuhe (ohne Schaft) unter dem Hosensaum
    // (je Kombination, nur die Lage ist neu)
    const over = !f.item.editor ? undefined : f.slot === 'legs' ? topEntry : f.slot === 'top' ? handsEntry : f.slot === 'feet' && !pc.tuck ? legsEntry : undefined;
    const axis = f.slot === 'legs' ? 'torso' : f.slot === 'feet' ? 'legs' : 'arms';
    // Hose unter dem Oberteil: tief Verdecktes fällt weg (nur über der Hüfte, siehe LayerHide)
    const hide = f.slot === 'legs' && over ? layerHideOf(body) : undefined;
    pc.parts.forEach((part, pi) => {
      const tg = tuckOn ? tuckedLegs(`${sex}|${f.file}|${bootFile}|${pi}`, part, bootPc!.parts) : null;
      const base = tg ?? part.geo;
      const lg = over?.pc
        ? underOuter(`${sex}|${f.file}|${tg ? bootFile : ''}|${over.f.file}|${pi}`, { geo: base, bind: part.bind, canonical: part.canonical }, over.pc.parts, axis, hide)
        : null;
      // Block C1: der Umhang liegt über dem getragenen Oberteil (Tabelle aus Blender, je Kombination nur die Lage neu)
      const cg = f.slot === 'cape' && pc.over && o.top ? capeOver(`${sex}|${f.file}|${o.top}|${pi}`, { geo: part.geo, bind: part.bind, canonical: part.canonical }, pc.over, o.top) : null;
      const worn = cg ?? lg ?? base;
      add(worn, part, mat!, f.slot !== 'beard' && f.slot !== 'acc');
      holdDerived(d, worn);
      d.meshes[d.meshes.length - 1].userData.heroSlot = f.slot;
    });
    // Futter unter Rissen (nur Hosen): Haut-Geometrie mit Stoff-UV, gleiches Material, gleiches Programm; einmal je Teil gebaut und geteilt
    const skinPart = body.parts.find((p) => p.role === 'skin' && p.offset === 0);
    if (pc.lining && skinPart && pc.parts[0]) {
      if (pc.liningGeo === undefined) {
        pc.liningGeo = liningGeometry(skinPart.geo, pc.parts[0].geo, pc.lining);
        if (pc.liningGeo) markShared(pc.liningGeo);
      }
      if (pc.liningGeo) { add(pc.liningGeo, skinPart, linMat ?? mat, false); d.meshes[d.meshes.length - 1].userData.heroSlot = 'lining'; }
    }
    const topsPart = pc.vest && f.slot === 'top' ? body.parts.find((p) => p.role === 'tops') : undefined;
    if (pc.vest && topsPart && pc.parts[0]) {
      if (pc.vestGeo === undefined) { pc.vestGeo = vestGeometry(topsPart.geo, pc.parts[0].geo, pc.vest); if (pc.vestGeo) markShared(pc.vestGeo); }
      if (pc.vestGeo) { add(pc.vestGeo, topsPart, mat, false); d.meshes[d.meshes.length - 1].userData.heroSlot = 'lining'; }
    }
  }
  // 6.0: der Umhang hängt über dem Rock des Oberteils (Rock zuerst rechnen)
  const skirt = d.cloth.find((c) => c.skirt), cloak = d.cloth.find((c) => !c.skirt);
  if (skirt && cloak) { cloak.over(skirt); d.cloth = [skirt, cloak]; }
  setHeroShape(d, look);
  trimDerived();
  return true;
}

const EXPR_SLIDER = HERO_SLIDERS.findIndex((s) => s.pos === 'browTilt');
const HERO_KEY_INDEX: Record<string, number> = Object.fromEntries(HERO_KEYS.map((k, i) => [k, i]));
const _hairC = new Color();
const _beardC = new Color();
const _faceX: FaceExtra = { skin: '#E8BE96', beard: '', bald: false, canvas: false, beardCol: null };

/** Regler des Aussehens auf die Morph-Gewichte legen und die Gesichts-Ebene stellen (ohne neues Anziehen) */
export function setHeroShape(d: HeroDress, look: CharacterLook) {
  const sex = genderOf(look);
  morphWeights(look.shape, sex, d.inf);
  // gekürzte Frisuren: strikt über die Namen (nie über die Lage in der Liste)
  for (const m of d.named) {
    const dict = m.morphTargetDictionary, infl = m.morphTargetInfluences;
    if (!dict || !infl) continue;
    for (const name in dict) infl[dict[name]] = d.inf[HERO_KEY_INDEX[name] ?? -1] ?? 0;
  }
  // Gesicht: Augenfarbe, Brauen in Haarfarbe, Bemalung; der Ausdrucks-Regler kippt auch die gemalten Brauen ein Stück mit
  const expr = EXPR_SLIDER >= 0 ? decodeShape(look.shape)[EXPR_SLIDER] * 0.6 : 0;
  // Block C2: Leinwand nur für Aussehen aus dem neuen Editor (lange Bemalungs-Kennung); Bart und Frisur für Stoppel-Saum und Haaransatz
  const o = heroOutfit(look);
  const bh = beardHexOf(look);
  _faceX.skin = look.skin;
  _faceX.beard = sex === 'male' ? o.beard ?? '' : '';
  _faceX.bald = !o.hair;
  _faceX.canvas = hasFaceCanvas(look);
  _faceX.beardCol = bh ? _beardC.set(heroHairColor(bh)) : null;
  d.face.set(sex, look.eyeColor, _hairC.set(heroHairColor(look.hairColor)), paintOf(look), expr, _faceX);
}

/** Hero-Netze abnehmen (geteilte Geometrie und Materialien bleiben; nur die Skelett-Texturen und die eigene Haut gehören der Figur) */
export function undressHero(d: HeroDress, trim = true) {
  for (const m of d.meshes) m.removeFromParent();
  d.meshes = [];
  d.named = [];
  for (const g of d.derived) { const e = derived.get(g); if (e) e.users--; }
  d.derived = [];
  if (trim) trimDerived();
  for (const m of d.ownMats) m.dispose();
  d.ownMats = [];
  for (const s of d.skeletons) s.dispose();
  d.skeletons = [];
  for (const c of d.cloth) c.dispose();
  d.cloth = [];
  if (d.cullKey) releaseCulled(d.cullKey);
  d.cullKey = '';
  d.outfit = null;
  d.key = '';
}
