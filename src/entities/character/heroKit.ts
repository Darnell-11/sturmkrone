// Patch 4.9.5 – Hero-Figuren im Spiel.
//  • Skelett ohne Download (data/heroSkeleton.ts): jede Figur hat Knochen, Sockets und Waffenhalterungen schon vor dem Hauptmenü.
//  • Körper, Kleidung, Frisuren und Bärte aus public/assets/characters/hero495/ – geladen erst NACH dem Hauptmenü und nur, was eine Figur trägt.
//  • Ein gemeinsames Shader-Programm für Haut, Stoff, Leder, Stahl und Haar (Toon mit Farb-, Relief- und ORM-Karte, doppelseitig, 18 Morph-Ziele);
//    der Bart ist das einzige Zusatzprogramm (Strähnen-Daten über `extendToon`).
//  • Haut unter der Kleidung wird nicht gezeichnet: je Kleidungs-Kombination ein verdichtetes Körpernetz (nur sichtbare Punkte), geteilt von allen
//    Figuren mit derselben Kombination (die Morph-Textur bleibt so klein und entsteht je Kombination nur einmal).
import {
  AnimationClip, Bone, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, ImageBitmapLoader, Matrix4, NoColorSpace, Object3D, Quaternion,
  RepeatWrapping, SRGBColorSpace, Skeleton, SkinnedMesh, Texture, TextureLoader, Vector3,
  type Material, type MeshStandardMaterial, type TypedArray,
} from 'three';
import { HERO_SKELETON } from '../../data/heroSkeleton';
import { heroHairColor, heroOutfit, morphWeights, outfitFiles, HERO_KEYS, type HeroItem, type HeroOutfit, type HeroSurface } from '../../data/heroWear';
import { genderOf, type CharacterLook, type Gender } from '../../data/characterParts';
import { preload } from '../../core/preload';
import { markShared } from '../../render/dispose';
import { extendToon, toon, type Surface } from '../../render/toon';
import { boneCorrections, retargetClip, slotTurn, type RetargetCtx } from './vroid';

const BASE = `${import.meta.env.BASE_URL}assets/characters/hero495/`;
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
interface HeroPart { geo: BufferGeometry; joints: string[]; ibm: Matrix4[]; bind: Matrix4; canonical: boolean; name: string }
/**
 * cover = Körperpunkte unter dem Teil (Haut dort aus, samt Futter-Punkten); lining = Futter unter Rissen der Hosen, je Punkt fünf Zahlen
 * (Hautpunkt, nächster Stoffpunkt, Anhebung x/y/z in 1/10 mm; aus tools/blender/hero495/fix495.py); liningGeo = daraus gebautes Netz (geteilt).
 */
interface HeroPiece { parts: HeroPart[]; cover: Uint32Array | null; lining: Int32Array | null; liningGeo?: BufferGeometry | null }
interface HeroMaps { col: Texture; nrm: Texture; orm: Texture }
/** Körper: Netze je Material (Haut, Unterhose, Oberteil), Start jedes Netzes in der Punkt-Zählung der Abdeck-Listen */
interface HeroBody { parts: (HeroPart & { role: 'skin' | 'bottoms' | 'tops'; mat: MeshStandardMaterial; offset: number })[]; joints: string[]; ibm: Matrix4[] }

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
    out.push({ geo: m.geometry, joints: m.skeleton.bones.map((b) => b.name), ibm: m.skeleton.boneInverses, bind: m.bindMatrix.clone(), canonical: false, name: (m.material as Material).name || m.name });
  });
  return out;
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

function loadBody(sex: Gender): Promise<HeroBody> {
  let p = bodies.get(sex);
  if (!p) {
    p = preload.loadGltf(`${BASE}body_${sex}.glb`).then((g) => {
      const raw = partsOf(g.scene);
      let skel: Skeleton | null = null;
      g.scene.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh && !skel) skel = m.skeleton; });
      const sk = skel as Skeleton | null;
      if (!sk) throw new Error(`Hero-Körper ${sex} ohne Skelett`);
      const mats: MeshStandardMaterial[] = [];
      g.scene.traverse((o) => { const m = o as SkinnedMesh; if (m.isSkinnedMesh) mats.push(m.material as MeshStandardMaterial); });
      let offset = 0;
      const body: HeroBody = { parts: [], joints: sk.bones.map((b) => b.name), ibm: sk.boneInverses };
      raw.forEach((r, i) => {
        const mat = mats[i];
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (t) markShared(t);
        const role = /Underwear_Bottoms/i.test(mat.name) ? 'bottoms' : /Underwear_Tops/i.test(mat.name) ? 'tops' : 'skin';
        body.parts.push({ ...r, canonical: true, role, mat, offset });
        offset += r.geo.attributes.position.count;
      });
      bodyDone.set(sex, body);
      return body;
    });
    bodies.set(sex, p);
  }
  return p;
}

function loadMaps(stem: string): Promise<HeroMaps | null> {
  let p = maps.get(stem);
  if (!p) {
    const one = (k: string, srgb: boolean) => texLoader.loadAsync(`${BASE}wear/${stem}_${k}.webp`).then((t) => {
      t.flipY = false;
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 4;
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

function loadPiece(sex: Gender, file: string, item: HeroItem): Promise<HeroPiece | null> {
  const key = `${file}_${sex}`;
  let p = pieces.get(key);
  if (!p) {
    const info = item.slot === 'hair' || item.slot === 'beard' ? Promise.resolve(null)
      : fetch(`${BASE}wear/${key}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ cover?: number[]; lining?: number[][] } | null>;
    p = Promise.all([loadBody(sex), preload.loadGltf(`${BASE}wear/${key}.glb`), info, item.slot === 'beard' ? loadBeardTex() : loadMaps(item.tex)])
      .then(([body, g, j]) => {
        const parts = partsOf(g.scene);
        for (const part of parts) canonize(part, body);
        const lining = j?.lining?.length ? Int32Array.from(j.lining.flat()) : null;
        // Futter-Punkte zählen zur Abdeckung: die Haut darunter fällt weg, das Futter tritt an ihre Stelle
        const cov = [...(j?.cover ?? [])];
        if (lining) for (let i = 0; i < lining.length; i += 5) cov.push(lining[i]);
        return { parts, cover: cov.length ? Uint32Array.from(cov) : null, lining } as HeroPiece;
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
const SKIN_REF = new Color('#D8A585');

/**
 * Rauheit = Faktor × Karte (glTF-Regel). Die Meshy-Karten liegen im Mittel bei 0,5 – 0,6 – mit den Welt-Grundwerten (Haut 0,55, Leder 0,5)
 * ergab das 0,26 – 0,33 und die Figuren glänzten wie eingeölt. Die Faktoren heben sie auf matte Werte des Realismus-Ziels: Haut ≈ 0,6,
 * Leinen ≈ 0,9, Leder ≈ 0,62, Kettenstahl ≈ 0,42 (Metall aus Kanal B), Haar ≈ 0,52. Dazu ein leiseres Kantenlicht (Anime-Hauch statt Kontur).
 * Alles Uniforms: kein neues Programm (Schlüssel bleibt sk-toon-11crm).
 */
const HERO_PBR: Partial<Record<Surface, { r: number; m: number }>> = {
  skin: { r: 1.0, m: 0 }, cloth: { r: 1.6, m: 0 }, leather: { r: 1.2, m: 0 }, steel: { r: 0.8, m: 1 }, hair: { r: 1.1, m: 0 },
};
const HERO_RIM = 0.5;

function heroMat(color: Color, m: HeroMaps | { col: Texture | null; nrm: Texture | null; orm: Texture | null }, surface: Surface): Material {
  const p = HERO_PBR[surface] ?? { r: 1, m: 0 };
  return toon({
    color, map: m.col, normalMap: m.nrm, normalFlipY: true, roughnessMap: m.orm, metalnessMap: m.orm, surface, side: DoubleSide,
    roughness: p.r, metalness: p.m, rim: HERO_RIM,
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
    float bDis = bt.b > 1.0 - bEdge ? 1.0 : 0.0;
    float bLayer = max( bInner, bt.g > bH ? 1.0 : 0.0 );
    float bIsS = vColor.g > 0.5 ? 1.0 : 0.0;
    float bKeep = mix( bDis * bLayer, ( bt.a > 0.5 ? 1.0 : 0.0 ) * bDis, bIsS );
    if ( bKeep < 0.5 ) discard;
    float bStrand = bt.g > 0.001 ? 1.0 : 0.0;
    float bInC = 0.28 + bStrand * ( bt.r * 0.85 - 0.28 );
    float bSh = mix( bt.r, bInC, bInner ) * ( 0.6 + bH * 0.4 );
    bSh = mix( bSh, 0.3, bIsS );
    diffuseColor.rgb = diffuse * bSh * 2.2;
  }`;

function beardMat(color: Color, tex: Texture): Material {
  const mat = toon({ color, map: tex, vertexColors: true, surface: 'hair', side: DoubleSide });
  if (!mat.userData.heroBeard) {
    mat.userData.heroBeard = true;
    extendToon(mat, '-beard', (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', BEARD_GLSL).replace('#include <color_fragment>', '');
    });
  }
  return mat;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Körper ohne verdeckte Haut (geteilt je Kleidungs-Kombination)

interface CulledBody { geo: (BufferGeometry | null)[]; users: number }
const culled = new Map<string, CulledBody>();
const CULL_KEEP = 10;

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
    const arr = new (a.array.constructor as new (n: number) => TypedArray)(nv * a.itemSize);
    const s = a.array;
    for (let v = 0; v < used.length; v++) {
      const d = used[v];
      if (d < 0) continue;
      for (let k = 0; k < a.itemSize; k++) arr[d * a.itemSize + k] = s[v * a.itemSize + k];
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
      return all ? p.geo : compact(p.geo, keep);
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
export function liningGeometry(skin: BufferGeometry, garment: BufferGeometry, lining: Int32Array): BufferGeometry | null {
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
    for (const g of c.geo) if (g && !body?.parts.some((p) => p.geo === g)) g.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Anziehen

/** Was eine Figur gerade an Hero-Netzen trägt */
export class HeroDress {
  meshes: SkinnedMesh[] = [];
  /** Skelette dieser Figur (das gemeinsame zuerst; Teile mit abweichender Ruhelage bekommen ein eigenes) */
  skeletons: Skeleton[] = [];
  /** Gewichte der 18 Morph-Ziele – alle Netze der Figur teilen dieses Feld */
  readonly inf: number[] = new Array<number>(HERO_KEYS.length).fill(0);
  outfit: HeroOutfit | null = null;
  cullKey = '';
  key = '';
}

/** Kennung eines Aussehens für die Hero-Netze (Änderungen außerhalb davon brauchen kein neues Anziehen) */
export function heroDressKey(look: CharacterLook): string {
  const o = heroOutfit(look);
  return [genderOf(look), o.top, o.legs, o.feet, o.hands, o.hat, o.hair, o.beard, o.acc.join('+'), look.skin, look.hairColor].join('|');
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
  undressHero(d);
  d.outfit = o;
  d.key = heroDressKey(look);
  const canon = new Skeleton(body.joints.map((n) => bones.get(n) ?? new Bone()), body.ibm);
  d.skeletons.push(canon);
  const add = (geo: BufferGeometry, part: HeroPart, mat: Material, shadow = true) => {
    const m = new SkinnedMesh(geo, mat);
    let sk = canon;
    if (!part.canonical) {
      sk = new Skeleton(part.joints.map((n) => bones.get(n) ?? new Bone()), part.ibm);
      d.skeletons.push(sk);
    }
    m.bind(sk, part.bind);
    m.morphTargetInfluences = d.inf;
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
  const hide = new Set<string>();
  if (o.legs || o.top === 'konrad') hide.add('bottoms');
  if (o.top) hide.add('tops');
  d.cullKey = `${sex}|${coverIds.sort().join('+')}|${[...hide].sort().join('+')}`;
  const cb = culledBody(body, d.cullKey, covers, hide);
  const skin = new Color(look.skin);
  const tint = new Color(Math.min(1.15, skin.r / SKIN_REF.r), Math.min(1.15, skin.g / SKIN_REF.g), Math.min(1.15, skin.b / SKIN_REF.b));
  body.parts.forEach((p, i) => {
    const geo = cb.geo[i];
    if (!geo) return;
    const mat = heroMat(p.role === 'skin' ? tint : new Color(0xffffff), { col: p.mat.map, nrm: p.mat.normalMap, orm: p.mat.roughnessMap ?? p.mat.metalnessMap }, p.role === 'skin' ? 'skin' : 'cloth');
    add(geo, p, mat);
  });
  // Kleidung, Frisur, Bart, Zubehör
  const hairHex = heroHairColor(look.hairColor);
  const hairC = new Color(hairHex);
  for (const { f, pc } of loaded) {
    if (!pc) continue;
    let mat: Material | null = null;
    if (f.slot === 'beard') {
      if (beardDone) mat = beardMat(hairC, beardDone);
    } else {
      const m = mapDone.get(f.item.tex);
      if (!m) continue;
      // Haar: graue Farbkarte × Haarfarbe (×2,2 wie in den Prüfbildern, auf 1 begrenzt)
      const c = f.slot === 'hair' ? new Color(Math.min(1, hairC.r * 2.2), Math.min(1, hairC.g * 2.2), Math.min(1, hairC.b * 2.2)) : new Color(0xffffff);
      mat = heroMat(c, m, SURF[f.item.surface]);
    }
    if (!mat) continue;
    for (const part of pc.parts) add(part.geo, part, mat, f.slot !== 'beard' && f.slot !== 'acc');
    // Futter unter Rissen (nur Hosen): Haut-Geometrie mit Stoff-UV, gleiches Material, gleiches Programm; einmal je Teil gebaut und geteilt
    const skinPart = body.parts.find((p) => p.role === 'skin' && p.offset === 0);
    if (pc.lining && skinPart && pc.parts[0]) {
      if (pc.liningGeo === undefined) {
        pc.liningGeo = liningGeometry(skinPart.geo, pc.parts[0].geo, pc.lining);
        if (pc.liningGeo) markShared(pc.liningGeo);
      }
      if (pc.liningGeo) add(pc.liningGeo, skinPart, mat, false);
    }
  }
  setHeroShape(d, look);
  return true;
}

/** Regler des Aussehens auf die Morph-Gewichte legen (ohne neues Anziehen) */
export function setHeroShape(d: HeroDress, look: CharacterLook) {
  morphWeights(look.shape, genderOf(look), d.inf);
}

/** Hero-Netze abnehmen (geteilte Geometrie und Materialien bleiben; nur die Skelett-Texturen gehören der Figur) */
export function undressHero(d: HeroDress) {
  for (const m of d.meshes) m.removeFromParent();
  d.meshes = [];
  for (const s of d.skeletons) s.dispose();
  d.skeletons = [];
  if (d.cullKey) releaseCulled(d.cullKey);
  d.cullKey = '';
  d.outfit = null;
  d.key = '';
}
