// Patch 4.9.5b · Block B – Waffen der Spielfigur direkt vom 1:1-Meshy-Rohmodell, unreduziert (Säbel: tools/blender/hero495/sabreraw.py,
// die übrigen 14: tools/blender/hero495/weaponraw.py).
//  • Je Waffe eine Datei (Rollen steel = Klinge, hilt = Gefäß/Stab/Teil) und bei Säbel, Langschwert und Doppelklinge eine Scheide
//    (<name>_scheide.glb, Rolle scabbard), EIN Kartensatz je Waffe (Original-Abwicklung, Original-PBR: 2048² Klingen, 1024² sonst),
//    Marken in <name>.json. Alles unter public/assets/characters/hero495/wear/.
//  • Raum wie die bisherigen Waffen (weapons.ts): Griffpunkt am Ursprung, Klinge/Stab +Y, Schneide −X; die Scheide liegt im selben Raum um
//    die Klinge – eine gesteckte Waffe sitzt genau auf ihrem Ursprung. Buch, Schlagring und Cestus legt `HW_FIT` in die Hand.
//  • EIN gemeinsames PBR-Programm für alle Waffen der Spielfigur: das Figuren-Toon-Material mit Farb-, Relief- und ORM-Karte (Metall aus Kanal B,
//    Rauheit aus Kanal G, GGX + Umgebungs-Spiegelung) auf einem starren Netz – keine Leucht-Karte, keine Transparenz (kein neues Programm).
//  • 0 Bytes vor dem Hauptmenü: die Dateien laden auf Abruf über den AssetStreamingPool (je Halter ein Bereich `hw:<halter>`, der Säbel weiter
//    über die Bereiche seines Kits) und werden mit dem Bereich wieder freigegeben. Bis eine Waffe da ist, hält die Figur einen leeren Platzhalter
//    (`userData.heroWant`); `onHeroWeaponLoaded` tauscht ihn bei allen Figuren aus (nie die alten Rollen-Modelle aus public/models/gear/).
//    Gegner, Offiziere und Stadtbewohner tragen weiter die Rollen-Modelle.
import { Color, DoubleSide, Euler, Group, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, Object3D, RepeatWrapping, SRGBColorSpace, Texture, type BufferGeometry, type ColorRepresentation, type Material } from 'three';
import type { ActionStyleId } from '../../data/actionStyles';
import type { StyleId } from '../../data/animations';
import { preload } from '../../core/preload';
import { markShared } from '../../render/dispose';
import { toon } from '../../render/toon';
import { heroAnisotropy } from './heroFace';
import { HOLD_POSE } from '../../data/characterRig';
import { weaponTune } from '../../data/heroHandTuned';

const BASE = `${import.meta.env.BASE_URL}assets/characters/hero495/wear/`;

/** Die 15 Meshy-Waffen der Spielfigur */
export type HeroWeaponId = 'w_saebel' | 'w_langschwert' | 'w_grossschwert' | 'w_doppelklinge' | 'w_cestus' | 'w_schlagring' | 'w_feuer' | 'w_eis'
  | 'w_wasser' | 'w_wind' | 'w_blitz' | 'w_sonne' | 'w_mond' | 'w_schwarzloch' | 'w_himmelslicht';

export const HERO_WEAPON_IDS: readonly HeroWeaponId[] = ['w_saebel', 'w_langschwert', 'w_grossschwert', 'w_doppelklinge', 'w_cestus', 'w_schlagring',
  'w_feuer', 'w_eis', 'w_wasser', 'w_wind', 'w_blitz', 'w_sonne', 'w_mond', 'w_schwarzloch', 'w_himmelslicht'];

/** Waffe je Action-Stil (= Spezialisierung): Sturmfaust trägt Schlagringe, Erdspalter den schweren Cestus; der Priester das Himmelslicht-Zepter */
export const HERO_WEAPON_OF: Readonly<Record<ActionStyleId, HeroWeaponId>> = {
  sturmfaust: 'w_schlagring', erdspalter: 'w_cestus', doppel: 'w_doppelklinge', saebel: 'w_saebel', langklinge: 'w_langschwert', zweihaender: 'w_grossschwert',
  feuer: 'w_feuer', eis: 'w_eis', wasser: 'w_wasser', wind: 'w_wind', blitz: 'w_blitz', sonne: 'w_sonne', mond: 'w_mond', schwarzloch: 'w_schwarzloch',
  priester: 'w_himmelslicht',
} as Record<ActionStyleId, HeroWeaponId>;

/** Waffe zum Darstellungsstil, wenn der Action-Stil fehlt (Editor ohne Klasse, Mitspieler alter Stände) */
const HERO_WEAPON_OF_STYLE: Readonly<Record<StyleId, HeroWeaponId>> = {
  saebel: 'w_saebel', langklinge: 'w_langschwert', zweihaender: 'w_grossschwert', doppel: 'w_doppelklinge', faust: 'w_schlagring', effekt: 'w_feuer',
};

/** Meshy-Waffe zu Darstellungsstil und (falls bekannt) Action-Stil; null = der Stil hat keine (es gibt keinen solchen Fall) */
export function heroWeaponOf(style: StyleId, act?: ActionStyleId | null): HeroWeaponId {
  const byAct = act ? (HERO_WEAPON_OF as Record<string, HeroWeaponId | undefined>)[act] : undefined;
  // nur, wenn der Action-Stil zum Darstellungsstil passt (beim Klassenwechsel kann einer noch nachhängen)
  if (byAct && heroStyleOf(byAct) === style) return byAct;
  return HERO_WEAPON_OF_STYLE[style];
}

/** Darstellungsstil einer Meshy-Waffe */
export function heroStyleOf(id: HeroWeaponId): StyleId {
  switch (id) {
    case 'w_saebel': return 'saebel';
    case 'w_langschwert': return 'langklinge';
    case 'w_grossschwert': return 'zweihaender';
    case 'w_doppelklinge': return 'doppel';
    case 'w_cestus': case 'w_schlagring': return 'faust';
    default: return 'effekt';
  }
}

/** Marken einer Waffe im Raum der Handhalterung (m): Lichtschweif, Klinge, Scheidenmündung, Stichblatt, Knauf, Länge */
export interface HeroBladeMarks { trailBase: [number, number, number]; trailTip: [number, number, number]; mouth: [number, number, number]; bladeLen: number; guardY: number; pommelY: number }
interface HeroMarks { kind?: 'blade' | 'staff' | 'prop'; trailBase?: [number, number, number]; trailTip?: [number, number, number]; mouth?: [number, number, number]; bladeLen?: number; guardY?: number; pommelY?: number; len?: number; topY?: number; bottomY?: number; size?: [number, number, number] }

interface HeroKit { id: HeroWeaponId; roles: Map<string, BufferGeometry>; scabbard: BufferGeometry | null; col: Texture; nrm: Texture; orm: Texture; marks: HeroMarks; texSize: number }

const kits = new Map<HeroWeaponId, HeroKit>();
/** Waffen mit Scheide (Datei <name>_scheide.glb) */
const HAS_SCABBARD: ReadonlySet<HeroWeaponId> = new Set<HeroWeaponId>(['w_saebel', 'w_langschwert', 'w_doppelklinge']);
/** Kantenlänge der Karten (Grafikspeicher-Schätzung des Pools) */
const TEX_SIZE: Partial<Record<HeroWeaponId, number>> = { w_saebel: 2048, w_langschwert: 2048, w_grossschwert: 2048, w_doppelklinge: 2048 };

/** Ist die Waffe geladen? */
export const heroWeaponReady = (id: HeroWeaponId): boolean => kits.has(id);
/** Ist der Meshy-Säbel geladen? (sonst hält die Figur einen leeren Platzhalter, bis das Säbel-Kit da ist) */
export const heroSabreReady = (): boolean => kits.has('w_saebel');
export const heroSabreMarks = (): HeroBladeMarks | null => (kits.get('w_saebel')?.marks as HeroBladeMarks | undefined) ?? null;

/**
 * Lage der Waffe in der Hand (Raum der Handhalterung: +Y quer aus der Faust, Bügel/Knöchel −X; Grad, Meter). Klingen und Stäbe liegen schon im
 * richtigen Raum (Griffpunkt am Ursprung), Buch, Schlagring und Cestus werden hier an die Hand gelegt. `l` = Lage in der linken Hand
 * (fehlt: wie rechts); `mirror` spiegelt das Teil für die linke Hand (Cestus, Schlagring).
 */
export interface HeroFit { p: [number, number, number]; r: [number, number, number]; s?: number }
export const HW_FIT: Partial<Record<HeroWeaponId, { r: HeroFit; l?: HeroFit; mirror?: boolean }>> = {
  // Buch: Deckel in der Handfläche (Handfläche = −Z des Platzes), Rücken entlang der Hand, auf handliche 22 × 18 × 9 cm verkleinert
  w_wasser: { r: { p: [0.01, 0, -0.074], r: [-180, 0, -90], s: 0.75 }, l: { p: [-0.01, 0, -0.074], r: [-180, 0, 90], s: 0.75 }, mirror: true },
  // Schlagring: Ringe um das Grundglied der geballten Faust (Beugung 1,46 rad), Schlagfläche vorn, Griffbügel in der Faust
  w_schlagring: { r: { p: [0.01, 0, -0.0282], r: [-180, 6.35, -90], s: 1.05 }, l: { p: [-0.01, 0, -0.0282], r: [-180, -6.35, 90], s: 1.05 }, mirror: true },
  // Cestus: rote Wickel um das Handgelenk, Stachelplatte auf dem Handrücken bis über die Knöchel
  w_cestus: { r: { p: [-0.036, 0, -0.001], r: [-180, 0, -90] }, l: { p: [0.036, 0, -0.001], r: [-180, 0, 90] }, mirror: true },
};

const WEAPON_PBR = { steel: { r: 0.9 }, leather: { r: 1.2 } } as const;
const WEAPON_RIM = 0.14;

/** Block C1: die neun magischen Foki tragen Kristall-Kerne, die leise glimmen (`core` im Figuren-Shader) */
const FOCUS_CORE: ReadonlySet<string> = new Set(['w_feuer', 'w_eis', 'w_wasser', 'w_wind', 'w_blitz', 'w_sonne', 'w_mond', 'w_schwarzloch', 'w_himmelslicht']);
const CORE_GLOW = 0.85;

function weaponMat(k: HeroKit, surface: 'steel' | 'leather', color: ColorRepresentation, emissive?: ColorRepresentation, core = 0): Material {
  return toon({
    ...(core > 0 ? { core } : {}),
    color, map: k.col, normalMap: k.nrm, normalFlipY: true, roughnessMap: k.orm, metalnessMap: k.orm, surface, side: DoubleSide,
    roughness: WEAPON_PBR[surface].r, metalness: 1, rim: WEAPON_RIM, real: 1, ...(emissive !== undefined ? { emissive } : {}),
    // eigenes Material je Waffe (gleiches Programm): es wird mit der Waffe freigegeben und hält nach dem Entladen des Kits keine Karten fest
    unique: true,
  });
}

function roleGeos(scene: Object3D): Map<string, BufferGeometry> {
  const out = new Map<string, BufferGeometry>();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const role = ((Array.isArray(m.material) ? m.material[0] : m.material) as Material).name.replace(/\.\d+$/, '') || 'main';
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    geo.computeBoundingSphere();
    out.set(role, markShared(geo));
  });
  return out;
}

const bitmaps = new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' } as ImageBitmapOptions);

/** Karte als ImageBitmap; nach dem Hochladen auf die Grafikkarte gibt `close` die CPU-Kopie frei (kein Aufstauen beim Durchklicken) */
function loadTex(url: string, srgb: boolean): Promise<Texture> {
  return bitmaps.loadAsync(url).then((bmp) => {
    const t = new Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.premultiplyAlpha = false;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = heroAnisotropy();
    t.needsUpdate = true;
    t.onUpdate = () => { const b = t.image as unknown as ImageBitmap | null; if (b && typeof b.close === 'function') b.close(); };
    return markShared(t);
  });
}

async function loadKit(id: HeroWeaponId): Promise<HeroKit> {
  const scab = HAS_SCABBARD.has(id);
  const [a, b, marks, col, nrm, orm] = await Promise.all([
    preload.loadGltf(`${BASE}${id}.glb`), scab ? preload.loadGltf(`${BASE}${id}_scheide.glb`) : Promise.resolve(null),
    fetch(`${BASE}${id}.json`).then((r) => r.json() as Promise<HeroMarks>),
    loadTex(`${BASE}${id}_col.webp`, true), loadTex(`${BASE}${id}_nrm.webp`, false), loadTex(`${BASE}${id}_orm.webp`, false),
  ]);
  const roles = roleGeos(a.scene);
  const scabbard = b ? roleGeos(b.scene).get('scabbard') ?? null : null;
  if (!roles.size) throw new Error(`${id}: Modell ohne Netz`);
  if (scab && !scabbard) throw new Error(`${id}: Scheide ohne Rolle scabbard`);
  if (id === 'w_saebel' && (!roles.get('steel') || !roles.get('hilt'))) throw new Error('Säbel-Modell ohne Rollen steel/hilt');
  return { id, roles, scabbard, col, nrm, orm, marks, texSize: TEX_SIZE[id] ?? 1024 };
}

const loaded: (() => void)[] = [];
/** Rückruf, sobald irgendeine Meshy-Waffe fertig geladen ist (die Figuren tauschen ihre Platzhalter) */
export function onHeroWeaponLoaded(cb: () => void) { loaded.push(cb); }

/**
 * Meshy-Waffe auf Abruf in den Bereich `scope` (`assetPool.leaveScope(bereich)` gibt Netze und Karten wieder frei, sobald kein Bereich sie mehr
 * braucht). Fertig geladen: alle Figuren tauschen ihre Platzhalter.
 */
export async function streamHeroWeapon(id: HeroWeaponId, scope: string): Promise<void> {
  const { assetPool, geometryBytes } = await import('../../core/assetStreamingPool');
  const had = kits.has(id);
  await assetPool.get(`hero:${id}`, async () => { const k = await loadKit(id); kits.set(id, k); return k; }, {
    scope, pin: false,
    // Karten: RGBA mit Mip-Stufen im Grafikspeicher
    bytes: (k) => [...k.roles.values()].reduce((s, g) => s + geometryBytes(g as never), 0) + (k.scabbard ? geometryBytes(k.scabbard as never) : 0) + 3 * k.texSize * k.texSize * 4 * 1.34,
    dispose: (k) => {
      if (kits.get(k.id) === k) kits.delete(k.id);
      for (const g of k.roles.values()) g.dispose();
      k.scabbard?.dispose();
      for (const t of [k.col, k.nrm, k.orm]) t.dispose();
    },
  }).then(() => { if (!had && kits.has(id)) for (const cb of loaded) cb(); }, (e) => { console.warn(`Meshy-Waffe ${id} nicht geladen`, e); });
}

/** Säbel samt Scheide auf Abruf (Bereiche des Säbel-Kits: 'class:saebel', 'preview:saebel', 'mmo:saebel', 'editor:saebel') */
export function streamHeroSabre(scope: string): Promise<void> { return streamHeroWeapon('w_saebel', scope); }

const holders = new Map<string, HeroWeaponId>();
let armed = false;
/**
 * 3B-Abschluss: die Spielfigur der Welt ('player') steht im Hauptmenü unsichtbar bereit. Lud ihre Waffe schon dort, übersetzte die Grafikkarte das
 * Waffen-Programm (starres Netz mit Karten) bereits im Menü (+1 Programm, 145 statt 144) – ihre Waffe lädt erst mit dem ersten Spielzustand.
 */
let playerArmed = false;
const mayLoad = (holder: string) => armed && (holder !== 'player' || playerArmed);
/** Ab jetzt dürfen Waffen-Dateien laden (nach Hauptmenü und zweiter Vorwärm-Stufe, `Game`): die gemerkten Wünsche der Halter laden sofort */
export function armHeroWeapons() {
  if (armed) return;
  armed = true;
  for (const [h, id] of holders) if (mayLoad(h)) void streamHeroWeapon(id, `hw:${h}`);
}
/** Erster Spielzustand ('play', `Game`): ab jetzt lädt auch die Waffe der Spielfigur (vorher nur merken) */
export function armPlayerHeroWeapon() {
  if (playerArmed) return;
  playerArmed = true;
  const id = holders.get('player');
  if (armed && id) void streamHeroWeapon(id, 'hw:player');
}
/**
 * Waffe eines Halters (Spielfigur 'player', Editor-Bühne 'editor', Mitspieler 'mmo:<id>'): lädt sie in den Bereich `hw:<halter>` und gibt die
 * vorige des Halters frei (null = keine). Billig, wenn sich nichts ändert.
 */
export function holdHeroWeapon(holder: string, id: HeroWeaponId | null) {
  const cur = holders.get(holder) ?? null;
  if (cur === id) return;
  const scope = `hw:${holder}`;
  if (id) holders.set(holder, id); else holders.delete(holder);
  // vor dem Hauptmenü und der zweiten Vorwärm-Stufe nur merken (0 Bytes Waffen-Dateien vor dem Menü); die Spielfigur erst ab dem Spiel
  if (!mayLoad(holder)) return;
  void import('../../core/assetStreamingPool').then(({ assetPool }) => {
    if (cur) assetPool.leaveScope(scope);
    if (id && holders.get(holder) === id) void streamHeroWeapon(id, scope);
  });
}

const WHITE = new Color(1, 1, 1);
const _c = new Color();
const _e = new Euler();
const D2R = Math.PI / 180;

/**
 * Klingenfarbe der Waffenstufe als Tönung der Stahl-Karte: nur der Farbton (hellster Kanal = 1), zu 55 % – die Karte behält Helligkeit, Kratzer
 * und Glanz, die Stufe bleibt lesbar (Stufe 0 „rostig-grau“ = ungetönt).
 */
function tierTint(blade: string): Color {
  _c.set(blade);
  const m = Math.max(_c.r, _c.g, _c.b, 1e-4);
  return new Color(_c.r / m, _c.g / m, _c.b / m).lerp(WHITE, 0.45);
}

function mark(g: Object3D, name: string, p: [number, number, number], fit: Object3D | null) {
  const o = new Object3D(); o.name = name; o.position.fromArray(p);
  if (fit) o.position.applyMatrix4(fit.matrix);
  g.add(o);
}

/** Leerer Platzhalter, bis die Waffe geladen ist (die Figur tauscht ihn über `onHeroWeaponLoaded`) */
export function heroPlaceholder(id: HeroWeaponId, look: { blade: string; glow?: boolean }, style: StyleId, act: ActionStyleId | null | undefined, side: 'r' | 'l'): Group {
  const g = new Group();
  g.name = 'heroWant';
  g.userData.heroWant = { id, look, style, act: act ?? null, side };
  // Lage-Merkmale wie die echte Waffe (Rückenwaffe, Schweif), damit Wegstecken und Schweife bis zum Tausch unverändert laufen
  if (id === 'w_saebel') { g.userData.swordSkin = true; g.userData.bladeLen = 0.72; }
  return g;
}

/** Säbel der Spielfigur (null, solange die Dateien nicht geladen sind): Klinge mit Rolle `steel` (Klingen-Leuchten), Gefäß, Schweif-Marken */
export function heroSabreFor(look: { blade: string; glow?: boolean }): Group | null {
  return heroWeaponFor('w_saebel', look, 'r');
}

/** Meshy-Waffe für eine Hand (null, solange sie nicht geladen ist) */
export function heroWeaponFor(id: HeroWeaponId, look: { blade: string; glow?: boolean }, side: 'r' | 'l'): Group | null {
  const k = kits.get(id);
  if (!k) return null;
  const g = new Group();
  const F = HW_FIT[id];
  const fitDef = F ? (side === 'l' ? F.l ?? F.r : F.r) : null;
  const fit = fitDef ? new Group() : null;
  if (fit && fitDef) {
    fit.name = 'heroFit';
    fit.position.fromArray(fitDef.p);
    fit.quaternion.setFromEuler(_e.set(fitDef.r[0] * D2R, fitDef.r[1] * D2R, fitDef.r[2] * D2R));
    fit.scale.setScalar(fitDef.s ?? 1);
    if (side === 'l' && F?.mirror) fit.scale.x *= -1;
    fit.updateMatrix();
    g.add(fit);
  }
  const host = fit ?? g;
  const col = new Color(look.blade);
  const steel = k.roles.get('steel');
  if (steel) {
    const m = new Mesh(steel, weaponMat(k, 'steel', tierTint(look.blade), look.glow ? col.clone().multiplyScalar(0.3) : 0x000000, FOCUS_CORE.has(id) ? CORE_GLOW : 0));
    m.userData.role = 'steel'; m.castShadow = true; host.add(m);
  }
  const hilt = k.roles.get('hilt');
  if (hilt) {
    const m = new Mesh(hilt, weaponMat(k, 'steel', 0xffffff));
    m.userData.role = 'hilt'; m.castShadow = true; host.add(m);
  }
  const M = k.marks;
  if (M.trailBase && M.trailTip) { mark(g, 'trailBase', M.trailBase, fit); mark(g, 'trailTip', M.trailTip, fit); }
  g.userData.heroWeapon = id;
  // Fit-Studio: Zusatz-Lage in der Halterung und Größe der ganzen Waffe (die Figur rechnet die Größe beim Wegstecken über `tuneS` mit)
  const T = weaponTune(id), hp = T?.hand?.[side], ts = T?.s ?? 1;
  if (hp) {
    g.position.fromArray(hp.p);
    g.quaternion.setFromEuler(_e.set(hp.r[0] * D2R, hp.r[1] * D2R, hp.r[2] * D2R));
  }
  if (ts !== 1) { g.scale.setScalar(ts); g.userData.tuneS = ts; }
  if (id === 'w_saebel') {
    g.userData.heroSabre = true;
    // wie der bisherige Säbel: Entermesser/Parierdolch der Ausrüstung dürfen ihn ersetzen, die Klingenlänge zählt für Rücken und Schweif
    g.userData.swordSkin = true;
    g.userData.bladeLen = M.bladeLen;
  } else if (M.kind === 'blade') {
    // Klingen: Rücken (Großschwert) bzw. eigene Hüftscheide (Langschwert, Doppelklinge)
    g.userData.bladeLen = M.bladeLen;
    if (k.scabbard) g.userData.hipScab = id;
    // 3B-Abschluss: Großschwert und Langschwert führt die linke Hand am Griff unter der rechten (Rig-Halte-Schicht, Lage entlang +Y)
    if ((id === 'w_grossschwert' || id === 'w_langschwert') && typeof M.pommelY === 'number') g.userData.twoHand = M.pommelY * HOLD_POSE.two.grip;
  } else if (M.kind === 'staff') {
    // Stäbe und Zepter: am Steuer schräg über den Rücken (Kopf über der Schulter)
    g.userData.carryLen = M.len;
    g.userData.carryTop = M.topY;
    g.userData.carryBot = M.bottomY;
  } else if (id === 'w_wasser') { g.userData.carryFlat = true; g.userData.handPose = 'buch'; }
  // Cestus und Schlagring: geschlossene Faust
  if (id === 'w_cestus' || id === 'w_schlagring') g.userData.handPose = 'faust';
  return g;
}

/** Hüftscheide zur Meshy-Waffe (derselbe Raum wie die Klinge); null ohne Scheide oder solange nicht geladen */
export function heroScabbardOf(id: HeroWeaponId): Group | null {
  const k = kits.get(id);
  if (!k?.scabbard) return null;
  const g = new Group();
  const m = new Mesh(k.scabbard, weaponMat(k, 'leather', 0xffffff));
  m.userData.role = 'scabbard';
  m.castShadow = true;
  g.add(m);
  g.name = id === 'w_saebel' ? 'saebelScheide' : `${id}Scheide`;
  g.userData.heroSabre = id === 'w_saebel';
  g.userData.heroScab = id;
  g.userData.mouthY = k.marks.mouth?.[1] ?? 0.12;
  // Fit-Studio: die Scheide wächst mit der Klinge (das Netz, nicht die Gruppe – deren Maßstab setzt die Figur)
  const ts = weaponTune(id)?.s ?? 1;
  if (ts !== 1) m.scale.setScalar(ts);
  // Block C1: Abstand Griff (Ursprung) → Scheidenspitze entlang +Y (für die steile Lage unter einem langen Umhang)
  if (!k.scabbard.boundingBox) k.scabbard.computeBoundingBox();
  g.userData.tipY = (k.scabbard.boundingBox?.max.y ?? 0.86) * ts;
  return g;
}

/** Hüftscheide zum Meshy-Säbel */
export function heroScabbardFor(): Group | null { return heroScabbardOf('w_saebel'); }
