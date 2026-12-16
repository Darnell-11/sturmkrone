// Gemeinsame Bausteine der Figuren (aus dem früheren VRoid-Pfad): Knochennamen, Übertragen der Animationen, Kleidungs-Maße und -Typen.
// 4.9.8b-MemOpt: die VRoid-Grundfigur selbst (`VroidBase`, `loadVroid`) und ihre Modelle sind entfernt – seit 4.9.5 gibt es nur Hero-Figuren.
import type { CapeCut } from '../../data/equipment';
import {
  PropertyBinding,
  AnimationClip,
  AnimationMixer,
  BufferGeometry,
  Object3D,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { smoothstep } from '../../core/mathUtil';
import { clamp01 } from '../../core/mathUtil';

/** Unsere Knochennamen (KayKit-Skelett) → VRoid-Knochen */
export const VROID_BONES: Record<string, string> = {
  hips: 'J_Bip_C_Hips', spine: 'J_Bip_C_Spine', chest: 'J_Bip_C_Chest', head: 'J_Bip_C_Head',
  upperarml: 'J_Bip_L_UpperArm', lowerarml: 'J_Bip_L_LowerArm', wristl: 'J_Bip_L_Hand',
  upperarmr: 'J_Bip_R_UpperArm', lowerarmr: 'J_Bip_R_LowerArm', wristr: 'J_Bip_R_Hand',
  upperlegl: 'J_Bip_L_UpperLeg', lowerlegl: 'J_Bip_L_LowerLeg', footl: 'J_Bip_L_Foot', toesl: 'J_Bip_L_ToeBase',
  upperlegr: 'J_Bip_R_UpperLeg', lowerlegr: 'J_Bip_R_LowerLeg', footr: 'J_Bip_R_Foot', toesr: 'J_Bip_R_ToeBase',
};
/** Quelle der Handbewegung beim Übertragen (in Ruhe deckungsgleich mit dem Handgelenk) */
const SRC_HAND: Record<string, string> = { wristl: 'handl', wristr: 'handr' };
/** Für Waffen und andere Halterungen: unsere Hand liegt auf der VRoid-Hand */
export const HAND_ALIAS: Record<string, string> = { handl: 'J_Bip_L_Hand', handr: 'J_Bip_R_Hand' };


const q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion();
const v1 = new Vector3();

/** 4.6G.2: Kontrast der Haartextur (vorher 1,15: helle Streifen je Strähne) */
export const HAIR_CONTRAST = 0.5;




/** Übertragung einer Animation: Quellfigur (KayKit), Vorlage der Grundfigur, Ruhe-Weltlage je Zielknochen (mit Korrektur), Hüfthöhe */
export interface RetargetCtx {
  srcRig: Object3D;
  template: Object3D;
  hipH: number;
  restWorld(d: Object3D, out: Quaternion): Quaternion;
  srcPose: { rig: Object3D; mixer: AnimationMixer } | null;
  dstPose: Object3D | null;
}

/**
 * Ausrichtungskorrektur je Knochen: die alte Figur steht in Ruhe leicht im A, die neue im T.
 * C dreht die Ruherichtung des neuen Knochens auf die des alten, damit Bewegungen gleich aussehen.
 */
export function boneCorrections(srcRig: Object3D, template: Object3D): Map<string, Quaternion> {
  const corr = new Map<string, Quaternion>();
  const CHILD: Record<string, [string, string]> = {
    hips: ['spine', 'J_Bip_C_Spine'], spine: ['chest', 'J_Bip_C_Chest'], chest: ['head', 'J_Bip_C_Head'],
    upperarml: ['lowerarml', 'J_Bip_L_LowerArm'], lowerarml: ['wristl', 'J_Bip_L_Hand'], wristl: ['handl', 'J_Bip_L_Middle1'],
    upperarmr: ['lowerarmr', 'J_Bip_R_LowerArm'], lowerarmr: ['wristr', 'J_Bip_R_Hand'], wristr: ['handr', 'J_Bip_R_Middle1'],
    upperlegl: ['lowerlegl', 'J_Bip_L_LowerLeg'], lowerlegl: ['footl', 'J_Bip_L_Foot'], footl: ['toesl', 'J_Bip_L_ToeBase'],
    upperlegr: ['lowerlegr', 'J_Bip_R_LowerLeg'], lowerlegr: ['footr', 'J_Bip_R_Foot'], footr: ['toesr', 'J_Bip_R_ToeBase'],
  };
  srcRig.updateMatrixWorld(true);
  template.updateMatrixWorld(true);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
  for (const [sn, dn] of Object.entries(VROID_BONES)) {
    const ch = CHILD[sn];
    const s = srcRig.getObjectByName(sn), dd = template.getObjectByName(dn);
    if (!ch || !s || !dd || sn === 'hips' || sn === 'spine' || sn === 'chest') continue;
    const sc = srcRig.getObjectByName(ch[0]), dc = template.getObjectByName(ch[1]);
    if (!sc || !dc) continue;
    s.getWorldPosition(a); sc.getWorldPosition(b);
    dd.getWorldPosition(c); dc.getWorldPosition(d);
    const ds = b.sub(a).normalize(), dt = d.sub(c).normalize();
    if (ds.lengthSq() < 0.5 || dt.lengthSq() < 0.5) continue;
    corr.set(dn, new Quaternion().setFromUnitVectors(dt, ds));
  }
  return corr;
}

/**
 * Bewegung jedes Knochens in Weltlage übertragen: Δ = Quelle(t) · Quelle(Ruhe)⁻¹, Ziel = Δ · Ziel(Ruhe). Eigenständig (4.6F), damit Prüfungen
 * die echten Animationen ohne Grafikkarte auf das Skelett der Grundfigur übertragen können.
 */
export function retargetClip(ctx: RetargetCtx, src: AnimationClip): AnimationClip {
  if (!ctx.srcPose) {
    const rig = cloneSkinned(ctx.srcRig);
    ctx.srcPose = { rig, mixer: new AnimationMixer(rig) };
  }
  if (!ctx.dstPose) ctx.dstPose = cloneSkinned(ctx.template);
  const { rig, mixer } = ctx.srcPose;
  const dst = ctx.dstPose;
  rig.updateMatrixWorld(true);
  // Ruhelagen merken (Quelle vor dem Abspielen, Ziel aus der Vorlage)
  const pairs: { s: Object3D; d: Object3D; sr: Quaternion; dr: Quaternion; dl: Quaternion }[] = [];
  const resetSrc = () => { mixer.stopAllAction(); rig.traverse((o) => { const r = o.userData.rest as { q: Quaternion; p: Vector3 } | undefined; if (r) { o.quaternion.copy(r.q); o.position.copy(r.p); } }); };
  rig.traverse((o) => { if (!o.userData.rest) o.userData.rest = { q: o.quaternion.clone(), p: o.position.clone() }; });
  resetSrc();
  rig.updateMatrixWorld(true);
  dst.traverse((o) => { if (!o.userData.rest) o.userData.rest = { q: o.quaternion.clone(), p: o.position.clone() }; else { o.quaternion.copy(o.userData.rest.q); o.position.copy(o.userData.rest.p); } });
  dst.updateMatrixWorld(true);
  for (const [sn, dn] of Object.entries(VROID_BONES)) {
    // die Hand folgt dem Handknochen (hinter dem Handgelenk), den die Kampfanimationen eigens drehen –
    // sonst ginge die Drehung der Faust verloren und die Klinge zeigte beim Zustechen schräg zur Seite
    const s = rig.getObjectByName(SRC_HAND[sn] ?? sn), d = dst.getObjectByName(dn);
    if (!s || !d) continue;
    pairs.push({ s, d, sr: s.getWorldQuaternion(new Quaternion()), dr: ctx.restWorld(d, new Quaternion()), dl: d.quaternion.clone() });
  }
  // Eltern vor Kindern
  pairs.sort((a, b) => depth(a.d) - depth(b.d));
  const sHips = rig.getObjectByName('hips')!, dHips = dst.getObjectByName('J_Bip_C_Hips')!;
  const sHip0 = sHips.getWorldPosition(new Vector3());
  const dHip0 = dHips.getWorldPosition(new Vector3());
  const ratio = ctx.hipH / Math.max(0.01, sHip0.y);
  const fps = 30;
  const n = Math.max(2, Math.ceil(src.duration * fps) + 1);
  const times = new Float32Array(n);
  const qv = pairs.map(() => new Float32Array(n * 4));
  const pv = new Float32Array(n * 3);
  // Spuren ohne Ziel in der Quellfigur (Waffenhalterungen „handslot“, die erst die Spielfigur bekommt) weglassen –
  // sonst meldet three.js für jeden übertragenen Clip „No target node found“
  const bound = src.clone();
  bound.tracks = bound.tracks.filter((tr) => !!rig.getObjectByName(PropertyBinding.parseTrackName(tr.name).nodeName));
  const action = mixer.clipAction(bound);
  action.play();
  // Arme näher am Körper: die Vorlagen stammen von breiten Figuren, deren Arme stets abgespreizt sind
  const side = (name: string) => (name.includes('_L_') ? 'l' : name.includes('_R_') ? 'r' : null);
  const armDir = new Map<string, Vector3>();
  for (const p of pairs) {
    if (!/UpperArm$/.test(p.d.name)) continue;
    const child = p.d.children.find((c) => /LowerArm$/.test(c.name));
    if (child) armDir.set(p.d.name, child.position.clone().normalize());
  }
  const tuck = { l: new Quaternion(), r: new Quaternion() };
  const inPlace = /Attack|Hit_|Block|Interact|Magic|Spell/.test(src.name);
  for (let i = 0; i < n; i++) {
    const t = Math.min(src.duration, i / fps);
    times[i] = t;
    action.time = t;
    mixer.update(0);
    rig.updateMatrixWorld(true);
    tuck.l.identity(); tuck.r.identity();
    for (let k = 0; k < pairs.length; k++) {
      const p = pairs[k];
      p.s.getWorldQuaternion(q1);
      q2.copy(p.sr).invert();
      q1.multiply(q2).multiply(p.dr); // Zielweltlage
      const sd = side(p.d.name);
      const dir = armDir.get(p.d.name);
      if (sd && dir) {
        tuckArm(v1.copy(dir).applyQuaternion(q1), sd, tuck[sd]);
        q1.premultiply(tuck[sd]);
      } else if (sd && /LowerArm$|_Hand$/.test(p.d.name)) {
        q1.premultiply(tuck[sd]);
      }
      p.d.parent!.getWorldQuaternion(q3).invert();
      p.d.quaternion.copy(q3.multiply(q1));
      p.d.updateMatrixWorld(true);
      p.d.quaternion.toArray(qv[k], i * 4);
    }
    // Hüftbewegung maßstäblich übertragen
    sHips.getWorldPosition(v1).sub(sHip0).multiplyScalar(ratio);
    if (inPlace) {
      // Angriffe der Vorlagen springen bis 1,5 m vor und am Ende zurück – das Spiel schiebt die Figur
      // selbst nach vorn (Ausfallschritt), sonst wirkt es wie Vorspringen und Zurückschnappen
      const h = Math.hypot(v1.x, v1.z);
      if (h > 1e-4) { const k = Math.min(h * 0.3, 0.3) / h; v1.x *= k; v1.z *= k; }
      if (v1.y > 0) v1.y = 0.4 * Math.tanh(v1.y / 0.4);
    }
    v1.add(dHip0);
    dHips.parent!.worldToLocal(v1);
    v1.toArray(pv, i * 3);
    dHips.position.copy(v1);
    dHips.updateMatrixWorld(true);
  }
  action.stop();
  // Hilfs-Clip wieder freigeben (der Quell-Mixer behielte sonst eine Aktion je übertragenem Clip)
  mixer.uncacheClip(bound);
  resetSrc();
  const tracks = pairs.map((p, k) => new QuaternionKeyframeTrack(`${p.d.name}.quaternion`, times, qv[k]));
  tracks.push(new VectorKeyframeTrack(`${dHips.name}.position`, times, pv));
  return new AnimationClip(src.name, src.duration, tracks);
}

/**
 * 4.6G: Hebung des Umhang-Saums je Spalte (Anteil der Länge) für eindrucksvolle Silhouetten: u = −1 … 1 über die Breite, c = Spalte.
 * Rein und deterministisch (gleiche Form für jede Figur, geteilt über den Zwischenspeicher).
 */
export function capeCutLift(cut: CapeCut, u: number, c: number): number {
  const a = Math.abs(u);
  switch (cut) {
    // V-Kerbe in der Mitte, zwei lange Schwänze außen
    case 'schwalbe': return 0.3 * Math.max(0, 1 - a / 0.55) ** 1.2;
    // gleichmäßige Sägezähne (vier über die Breite)
    case 'zacken': { const f = ((u + 1) * 2) % 1; return 0.085 * (1 - Math.abs(f * 2 - 1)); }
    // ausgefranste Fetzen: je Spalte eigene Länge (fest aus der Spalte, kein Zufall)
    case 'zerrissen': { const h = Math.sin(c * 12.9898 + 4.1) * 43758.5453; return 0.03 + 0.12 * (h - Math.floor(h)); }
    // Sternspitzen: schmale, lange Spitzen zwischen tiefen Buchten (Kosmos-Umhang)
    case 'sterne': { const f = ((u + 1) * 2.5) % 1; return 0.15 * Math.pow(Math.abs(f * 2 - 1), 0.6); }
    default: return 0;
  }
}

/** Kleidungsstücke, die aus dem Körper erzeugt werden */
export type GarmentKind = 'hose' | 'stiefel' | 'mantelKurz' | 'mantelLang' | 'guertel'
  | 'weste' | 'jacke' | 'tunika' | 'ringel' | 'hemd' | 'handschuhe' | 'schal'
  | 'uniform' | 'armschiene' | 'beinschiene' | 'kuerass' | 'kilt' | 'kragen';

/**
 * Was unter Gürtel, Halstuch und Mantel liegt – danach richtet sich, wie weit außen sie sitzen:
 * „grund“ = Hemd der Grundfigur, „eng“ = erzeugtes enges Hemd, sonst das genannte eigene Oberteil.
 */
export type TopUnder = 'grund' | 'eng' | 'ringel' | 'tunika' | 'jacke' | 'uniform';
export interface GarmentCtx { under: TopUnder; coat: 'keiner' | 'kurz' | 'lang'; /** Stiefel getragen (Beinschienen sitzen dann auf dem Schaft) */ boots?: boolean }

/** Maße der Vorlage, nach denen die Stücke zugeschnitten werden (Weltmaß, Ruhehaltung) */
export interface Region { hipsY: number; kneeY: number; ankleY: number; neckY: number; leg: number; ankleZ: number; toeZ: number; elbowX: number; wristX: number; /** 4.6G.2: weibliche Grundfigur (V-Ausschnitt statt breiter Öffnung über der Brust) */ female?: boolean }

/** Körperregionen als Bits; ein Hautpunkt gehört zu einer Region, wenn ihre Knochen zusammen mehr als die Hälfte wiegen */
const C_HAND = 0, C_ARM = 1, C_UPARM = 2, C_TORSO = 3, C_PELVIS = 4, C_FOOT = 5, C_UPLEG = 6, C_LOWLEG = 7, C_LOWARM = 8, NCLS = 9;
function boneClass(b: string): number {
  let c = 0;
  if (/Hand$|Thumb|Index|Middle|Ring|Little/.test(b)) c |= 1 << C_HAND;
  if (/UpperArm$|LowerArm$/.test(b)) c |= 1 << C_ARM;
  if (/UpperArm$/.test(b)) c |= 1 << C_UPARM;
  if (/LowerArm$/.test(b)) c |= 1 << C_LOWARM;
  // 4.6G.2: die Brust der weiblichen Grundfigur hängt an Zusatzknochen (J_Sec_*_Bust*) – sie gehört zum Rumpf (sonst ließ der Mantel dort ein Loch)
  if (/Hips$|Spine$|Chest$|UpperChest$|Shoulder$|Bust\d*$/.test(b)) c |= 1 << C_TORSO;
  if (/Hips$|_Spine$/.test(b)) c |= 1 << C_PELVIS;
  if (/Foot$|Toe/.test(b)) c |= 1 << C_FOOT;
  if (/UpperLeg$/.test(b)) c |= 1 << C_UPLEG;
  if (/LowerLeg$/.test(b)) c |= 1 << C_LOWLEG;
  return c;
}

/**
 * 4.6G.2 (Prüfungen): Regions-Gewichte eines Hautpunkts aus seinen Knochen (Name, Gewicht) – wie `buildGarment` sie für `garmentOffset` bildet.
 */
export function classWeights(bones: [string, number][]): Float32Array {
  const who = new Float32Array(NCLS);
  for (const [b, w] of bones) { const c = boneClass(b); for (let j = 0; j < NCLS; j++) if (c & (1 << j)) who[j] += w; }
  return who;
}

/** 4.6G.2: halbe Breite des hinteren Gehschlitzes am Saum (m) und Ausstellung der Mantelschöße (Abstand an der Hüfte + Zuwachs je m nach unten) */
export const COAT_VENT = 0.034;
export const COAT_FLARE = { base: 0.034, per: 0.22 } as const;



/** 4.6G.2: Stauchung des Haars unter Hüten: ab `band` m unter dem Sitz nach innen bis `radius` × Frisurbreite, darüber Höhe × `flat` */
export const HAT_SQUEEZE = { band: 0.04, radius: 0.95, flat: 0.62 } as const;



/**
 * Unter Mantel und Weste wird das weite Hemd der Grundfigur (Puffärmel, abstehender Kragen) durch ein eng anliegendes,
 * erzeugtes Hemd ersetzt. Alles darüber rechnet dann höchstens mit dieser Hemddicke – schlanke Mäntel ohne Durchstechen.
 */
export const SHIRT_CAP = 0.014;


/** Gemessene Ankerpunkte: Ohrläppchen und Augenhöhe im Kopfraum, Schultern im Brustraum, Schärpe im Hüftraum */
/** Aus der Frisur gemessene Kappe (Kopfraum): Netz, Sitzhöhe, Mitte und mittlerer Randradius */
export interface CapShell { geo: BufferGeometry; seatY: number; cx: number; cz: number; ringR: number }

/**
 * faceZ (4.6G): Gesichtsoberfläche vor den Augen im Kopfraum (z, das Gesicht schaut nach −Z) – die Augenknochen liegen 7 bis 8 cm dahinter;
 * templeX: halbe Gesichtsbreite an den Schläfen auf Augenhöhe (dort sitzen die Scharniere einer Brille)
 */
export interface Anchors {
  earLobe: Vector3; eyeY: number; shoulders: [Vector3, Vector3]; faceZ: number; templeX: number;
  /** 4.6G.2: halbe Schädelbreite auf Augenhöhe zwischen Schläfe und Ohr (Brillenbügel laufen dort gerade nach hinten), Oberkante des Ohrs */
  skullX?: number; earTopY?: number;
  /**
   * 4.6G.3: Pupillenmitte je Auge (x/y aus dem Iris-Netz, z = Hornhaut) im Kopfraum – L/R wie die Augenknochen J_Adj_L/R. Brillen, Monokel
   * und Augenklappe richten sich danach (die Augenknochen liegen 2 cm näher an der Nase).
   */
  pupilL?: Vector3; pupilR?: Vector3;
}

/** 4.6G.3: Schädelmaße im Kopfraum (Gesicht nach −Z): halbe Breite, Stirn (z vorn), Hinterkopf (z hinten), Scheitel */
export interface SkullBox { hx: number; zf: number; zb: number; top: number }



/**
 * Abstand eines Hautpunkts zur Kleidung in Metern, −1 = gehört nicht dazu.
 * b: Knochen mit dem größten Gewicht, P/N: Lage und Normale in der Vorlage.
 * cTop/cBot/cShoe: Abstand der Grundkleidung (Hemd, Hose, Schuhe) an diesem Punkt, −1 = keine.
 * Schichten von innen nach außen: Hemd → Ringelhemd/Tunika → Weste/Jacke → Gürtel/Schärpe → Schal → Mantel.
 */
export function garmentOffset(kind: GarmentKind, who: ArrayLike<number>, P: Vector3, N: Vector3, r: Region, cTop: number, cBot: number, cShoe: number, ctx: GarmentCtx): number {
  const isPelvis = who[C_PELVIS] > 0.5;
  const arm = who[C_ARM] > 0.5;
  const hand = who[C_HAND] > 0.5;
  const torso = who[C_TORSO] > 0.5;
  const upperArm = who[C_UPARM] >= who[C_LOWARM];
  const foot = who[C_FOOT] > 0.5;
  const under = Math.max(cTop, cBot, 0);
  // Außenfläche eines eigenen Oberteils (Ringelhemd, Tunika, Jacke, Uniformrock) an dieser Stelle: was darüber getragen
  // wird, muss darüber liegen. Vorher rechneten Gürtel und Mantel immer mit dem engen Hemd und versanken in der Jacke.
  const own = ctx.under === 'ringel' || ctx.under === 'tunika' || ctx.under === 'jacke' || ctx.under === 'uniform';
  // Unter einem Mantel sitzen auch eigene Oberteile schlank: sie folgen sonst den Puffärmeln des Hemds der Grundfigur,
  // und an deren Saum blitzt das Oberteil unter dem Mantelärmel hervor
  const cT = ctx.coat !== 'keiner' && cTop >= 0 ? Math.min(cTop, SHIRT_CAP) : cTop;
  // Wo die Hose reicht (bis knapp über die Hüfte), liegt jedes Oberteil klar über ihr: ein eng anliegender Hemdsaum
  // lag sonst auf gleicher Höhe wie der Hosenbund und flackerte auf Entfernung
  const overHose = (o: number) => (P.y < r.hipsY + 0.07 ? Math.max(o, 0.017) : o);
  const slim = cTop < 0 ? 0 : overHose(Math.min(cTop * 0.6, SHIRT_CAP - 0.004) + 0.004);
  const T = ctx.under === 'jacke' || ctx.under === 'uniform' ? (cTop < 0 ? 0.018 : arm ? Math.max(0.016, cT + 0.008) : Math.max(0.018, cT + 0.009))
    : ctx.under === 'tunika' ? (cTop < 0 ? 0.021 : overHose(Math.max(0.012, cT + 0.006)))
    : ctx.under === 'ringel' ? (cTop < 0 ? 0 : overHose(cT + 0.004)) : 0;
  /** Außenfläche dessen, was am Oberkörper unter Platten und Schienen liegt (0 = nackte Haut) */
  const topSurface = () => (own ? (ctx.under === 'ringel' || ctx.under === 'tunika' ? (cTop < 0 ? 0 : T) : arm || torso ? T : 0)
    : cTop < 0 ? 0 : ctx.under === 'eng' ? slim : cTop);
  switch (kind) {
    case 'hose':
      // Bund knapp über der Hüfte, Saum steckt in den Stiefeln; nur nach Höhe (das Becken hat gemischte Gewichte),
      // Hände und Arme liegen in der T-Pose ohnehin weiter oben
      // bis zum Knöchel (ohne Stiefel sonst eine zu kurze Hose), Fuß frei für die Schuhe
      if (hand || arm || foot || P.y > r.hipsY + 0.07 || P.y < r.ankleY + 0.012) return -1;
      return 0.011;
    case 'ringel':
      // Ringelhemd: liegt dicht auf dem Hemd der Grundfigur, überall wo es Hemd gibt
      if (cTop < 0 || hand) return -1;
      return overHose(cT + 0.004);
    case 'hemd':
      // eng anliegendes Hemd überall, wo die Grundfigur eines trägt (ersetzt es unter Mantel und Weste)
      if (cTop < 0 || hand) return -1;
      return slim;
    case 'tunika':
      // lange Tunika: Oberkörper und Ärmel wie das Hemd, unten bis zur Mitte des Oberschenkels
      if (hand) return -1;
      if (cTop >= 0) return overHose(Math.max(0.012, cT + 0.006));
      if (who[C_TORSO] + who[C_UPLEG] > 0.5 && P.y < r.hipsY && P.y > r.hipsY - (r.hipsY - r.kneeY) * 0.5) return Math.max(0.02, under + 0.008 + (r.hipsY - P.y) * 0.06);
      return -1;
    case 'weste': {
      // Weste über dem engen Hemd: Rumpf ohne Ärmel, vorn offen, bis über die Schultern
      if (hand || arm) return -1;
      if (cTop < 0 && !(torso && P.y > r.hipsY - 0.04 && P.y < r.neckY + 0.02)) return -1;
      if (P.y < r.hipsY - 0.04 || P.y > r.neckY + 0.02) return -1;
      // schmaler als die Mantelöffnung, damit die Weste im Ausschnitt sichtbar bleibt
      // 4.6G.2: gerader Schnitt nach der Lage (vorn, schmaler Streifen) statt nach der Neigung der Haut – an der weiblichen Brust folgte die Öffnung
      // sonst der Brustform (Bikini-Ausschnitt); nur nach oben zeigende Flächen (Schultern) bleiben bedeckt
      if (N.z > 0.05 && N.y < 0.7 && Math.abs(P.x) < (r.female ? vNeck(P.y, r, 0.008, 0.05) : 0.012 + Math.max(0, P.y - (r.hipsY + 0.25)) * 0.12)) return -1;
      // immer 8 mm über dem engen Hemd darunter
      return Math.max(0.016, slim + 0.008);
    }
    case 'jacke': {
      // Weste: Rumpf ohne Ärmel, vorn offen; Jacke: überall, wo die Grundfigur ein Hemd trägt, dazu lange Ärmel.
      // Fläche nach dem Hemd statt nach Knochen – die Brust hängt an eigenen Knochen (sonst Löcher)
      if (hand) return -1;
      if (arm) return Math.max(0.016, cT + 0.008);
      if (cTop < 0 && !(torso && P.y > r.hipsY - 0.04 && P.y < r.neckY + 0.02)) return -1;
      return Math.max(0.018, cT + 0.009);
    }
    case 'guertel':
      // Schärpe bzw. Koppel: breites Band um die Taille, über Hemd, Hose, Weste und Tunika, unter dem Mantel
      // (eng: über dem erzeugten engen Hemd unter Mantel/Weste; über einem eigenen Oberteil knapp auf diesem)
      if (!isPelvis || P.y < r.hipsY - 0.005 || P.y > r.hipsY + 0.065) return -1;
      if (own) return Math.max(0.026, T + 0.008);
      return ctx.under === 'eng' ? Math.max(0.026, Math.min(under, SHIRT_CAP) + 0.02, slim + 0.014) : Math.max(0.026, under + 0.026);
    case 'handschuhe':
      // Fäustlinge: Hand und Finger, knapp über das Handgelenk
      if (!hand) return -1;
      return 0.006;
    case 'schal':
      // Halstuch: Ring um den Hals auf Höhe des Kragens
      // nur um den Hals: die Schultern liegen auf gleicher Höhe und gehören nicht dazu (sonst wird es ein Schulterkragen)
      if (P.y < r.neckY - 0.06 || P.y > r.neckY + 0.025 || hand || arm || Math.abs(P.x) > 0.1) return -1;
      {
        let o = own ? Math.max(0.022, T + 0.01) : Math.max(0.022, cTop + 0.012);
        // über dem Mantelkragen, wo einer liegt (vorher lag das Tuch auf gleicher Höhe wie der Mantel und flackerte)
        if (ctx.coat !== 'keiner') {
          const c = garmentOffset(ctx.coat === 'kurz' ? 'mantelKurz' : 'mantelLang', who, P, N, r, cTop, cBot, cShoe, ctx);
          if (c >= 0) o = Math.max(o, c + 0.008);
        }
        return o;
      }
    case 'stiefel':
      // vom Knöchel bis knapp unter das Knie, oben eine weite Stulpe – immer über Hose und Schuhen
      if (who[C_LOWLEG] + who[C_FOOT] <= 0.5 || P.y > r.kneeY - r.leg * 0.08 || P.y < r.ankleY - 0.06) return -1;
      return Math.max(0.026 + smoothstep(r.kneeY - r.leg * 0.32, r.kneeY - r.leg * 0.1, P.y) * 0.022, cBot + 0.008, cShoe + 0.005);
    case 'mantelKurz':
    case 'mantelLang': {
      // eng über Hemd und Weste (2 cm), nur über der Schärpe weiter; Ärmel schlank – vorher überall 3,4–3,6 cm (klobig)
      // unter dem Mantel liegt immer das enge Hemd (höchstens SHIRT_CAP dick)
      const thin = Math.min(Math.max(cTop, 0), SHIRT_CAP);
      const over = own ? Math.max(0.024, T + 0.012) : Math.max(0.024, thin + 0.016);
      if (arm) return own ? Math.max(0.018, T + 0.009) : upperArm ? Math.max(0.018, thin + 0.01) : Math.max(0.015, thin + 0.008);
      // bis über die Schultern (die Schulterhaut liegt auf Höhe des Halsansatzes; Hals und Kopf gehören zu eigenen Knochen)
      if (torso && P.y >= r.hipsY - 0.03 && P.y < r.neckY + 0.03) {
        // offene Front: schmales V, Schultern und nach oben zeigende Flächen bleiben bedeckt
        // weiblich: schmaler V-Ausschnitt, der unter der Brust schließt (keine Öffnung über die ganze Brust)
        const open = r.female ? vNeck(P.y, r, 0.012, 0.058) : 0.04 + smoothstep(r.hipsY + 0.22, r.neckY, P.y) * 0.025;
        // 4.6G.2: gerade, senkrechte Öffnung (an der weiblichen Brust folgte sie sonst der Brustform); Schultern bleiben bedeckt
        if (N.z > 0.05 && N.y < 0.7 && Math.abs(P.x) < open) return -1;
        const band = smoothstep(r.hipsY - 0.03, r.hipsY - 0.005, P.y) * (1 - smoothstep(r.hipsY + 0.075, r.hipsY + 0.1, P.y));
        return over + band * 0.016;
      }
      // Schöße nur beim langen Mantel: seitlich und hinten bis übers Knie, nach unten etwas weiter
      if (kind === 'mantelLang' && who[C_TORSO] + who[C_UPLEG] > 0.5 && P.y < r.hipsY && P.y > r.kneeY + 0.02) {
        if (N.z > 0.2) return -1;
        if ((P.x > 0 && N.x < -0.35) || (P.x < 0 && N.x > 0.35)) return -1;
        // 4.6G.2: hinterer Gehschlitz – öffnet sich von einer Handbreit unter dem Gesäß bis zum Saum, das Bein schwingt hindurch statt durch den Stoff
        if (N.z < -0.25 && Math.abs(P.x) < COAT_VENT * smoothstep(r.hipsY - 0.12, r.kneeY + 0.04, P.y)) return -1;
        // weiter ausgestellt (Hüllkurve über Gesäß, Oberschenkel und Stiefelschaft beim Schritt)
        return Math.max(COAT_FLARE.base + (r.hipsY - P.y) * COAT_FLARE.per, over + 0.01);
      }
      return -1;
    }
    case 'uniform': {
      // Uniformrock: geschlossen, lange Ärmel, kurzer Schoß bis über die Hüfte
      if (hand) return -1;
      if (arm) return Math.max(0.016, cT + 0.008);
      if (cTop >= 0 || (torso && P.y > r.hipsY - 0.04 && P.y < r.neckY + 0.02)) return Math.max(0.018, cT + 0.009);
      if (who[C_TORSO] + who[C_UPLEG] > 0.5 && P.y <= r.hipsY && P.y > r.hipsY - 0.13) return 0.02 + (r.hipsY - P.y) * 0.07;
      return -1;
    }
    case 'armschiene': {
      // Schiene um den Unterarm, über Ärmel und Mantel
      const f = (Math.abs(P.x) - r.elbowX) / Math.max(0.01, r.wristX - r.elbowX);
      if (!arm || upperArm || hand || f < 0.22 || f > 0.9) return -1;
      let o = Math.max(0.008, topSurface() + 0.006);
      if (ctx.coat !== 'keiner') {
        const c = garmentOffset(ctx.coat === 'kurz' ? 'mantelKurz' : 'mantelLang', who, P, N, r, cTop, cBot, cShoe, ctx);
        if (c >= 0) o = Math.max(o, c + 0.006);
      }
      return o;
    }
    case 'beinschiene': {
      // Platte vorn auf dem Schienbein, auf dem Stiefelschaft bzw. der Hose
      if (who[C_LOWLEG] <= 0.5 || N.z < 0.05 || P.y > r.kneeY - r.leg * 0.14 || P.y < r.ankleY + r.leg * 0.14) return -1;
      const base = ctx.boots ? garmentOffset('stiefel', who, P, N, r, cTop, cBot, cShoe, ctx) : 0.011;
      return (base < 0 ? 0.011 : base) + 0.007;
    }
    case 'kilt': {
      // Lendenschurz bzw. Hüftplatten: vom Gürtel bis über die Mitte der Oberschenkel, nach unten weiter abstehend.
      // Die Innenseiten der Oberschenkel bleiben frei (sonst stechen die beiden Hälften ineinander).
      const bot = r.hipsY - (r.hipsY - r.kneeY) * 0.6;
      if (hand || arm || who[C_TORSO] + who[C_UPLEG] <= 0.5 || P.y > r.hipsY + 0.012 || P.y < bot) return -1;
      // Innenseiten der Oberschenkel frei – 4.6G.2: erst eine Handbreit unter dem Gürtel (oben bleibt der Schurz vorn geschlossen, vorher klaffte
      // dort ein gezacktes Loch, durch das die Hose stach)
      if (P.y < r.hipsY - 0.07 && ((P.x > 0.005 && N.x < -0.3) || (P.x < -0.005 && N.x > 0.3))) return -1;
      const k = clamp01((r.hipsY + 0.012 - P.y) / (r.hipsY + 0.012 - bot));
      // unter dem Gürtel: knapp über dem, was darunter liegt – 4.6G.2: auch über dem Saum eines eigenen Oberteils (Jacke, Uniform, Tunika lagen
      // sonst gleich weit außen und flackerten durch die Platten)
      return Math.max(0.016, under + 0.008, own ? T + 0.008 : 0) + k * k * 0.028;
    }
    case 'kragen': {
      // Stehkragen bzw. Halsberge: höher und weiter als das Halstuch, oben nach außen aufgestellt
      if (P.y < r.neckY - 0.07 || P.y > r.neckY + 0.045 || hand || arm || Math.abs(P.x) > 0.11) return -1;
      let o = own ? Math.max(0.03, T + 0.014) : Math.max(0.03, cTop + 0.016);
      if (ctx.coat !== 'keiner') {
        const c = garmentOffset(ctx.coat === 'kurz' ? 'mantelKurz' : 'mantelLang', who, P, N, r, cTop, cBot, cShoe, ctx);
        if (c >= 0) o = Math.max(o, c + 0.01);
      }
      return o + smoothstep(r.neckY - 0.01, r.neckY + 0.045, P.y) * 0.02;
    }
    case 'kuerass': {
      // Brustplatte: Rumpf ohne Ärmel, von über der Schärpe bis unter den Hals
      if (hand || arm || !torso || P.y < r.hipsY + 0.075 || P.y > r.neckY - 0.015) return -1;
      return Math.max(0.026, topSurface() + 0.009);
    }
  }
}

/** 4.6G.2: halbe Breite eines V-Ausschnitts (m): `bottom` an der Taille, nach oben linear bis `top` am Halsansatz */
function vNeck(y: number, r: Region, bottom: number, top: number) {
  return bottom + (top - bottom) * clamp01((y - (r.hipsY + 0.06)) / Math.max(0.05, r.neckY - (r.hipsY + 0.06))) ** 1.6;
}



const TUCK = 0.42; // ≈ 24°
const Z_AXIS = new Vector3(0, 0, 1);
/**
 * Seitliches Abspreizen des Oberarms (in der Körperebene, Figur schaut nach +Z) verringern.
 * Nach vorn oder über den Kopf gerichtete Arme bleiben fast unverändert.
 */
function tuckArm(dir: Vector3, s: 'l' | 'r', out: Quaternion) {
  out.identity();
  // links liegt bei +X, rechts bei −X; Arme vor dem Körper über Kreuz nicht anfassen
  const lateral = s === 'l' ? dir.x : -dir.x;
  const inPlane = Math.hypot(dir.x, dir.y);
  if (lateral <= 0 || inPlane < 0.15) return;
  const phi = Math.atan2(lateral, -dir.y); // 0 = hängt gerade herab, π/2 = waagrecht zur Seite
  const fade = phi < 1.75 ? 1 : Math.max(0, 1 - (phi - 1.75) / 0.9); // über Kopfhöhe ausblenden
  const amount = Math.min(TUCK * fade * Math.min(1, inPlane / 0.6), Math.max(0, phi - 0.14));
  if (amount <= 0) return;
  out.setFromAxisAngle(Z_AXIS, s === 'l' ? -amount : amount);
}

/** Drehung der Waffenhalterung gegen die Hand (wie in den Animationsdateien): rechts +90°, links −90° um Z */
export function slotTurn(s: 'l' | 'r') { return new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), s === 'r' ? Math.PI / 2 : -Math.PI / 2); }

function depth(o: Object3D) { let d = 0; let p = o.parent; while (p) { d++; p = p.parent; } return d; }





