import { gearOrnamentTexture } from '../graphics/gearOrnaments';
import {
  Color,
  DataTexture,
  FrontSide,
  LinearFilter,
  MeshStandardMaterial,
  MeshToonMaterial,
  RGBAFormat,
  ShaderChunk,
  type ColorRepresentation,
  type Material,
  type Side,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';
import { markShared } from './dispose';
import { SHORE_BIO_GLSL, SHORE_PH_GLSL } from './shoreGlow';
import { ensureCsm } from './csm';
import { cubeUvDefines, envShared } from './ibl';
import { fogUniforms } from './atmosphere';
import { isWind, windShared, WIND_PARS, WIND_VERTEX } from './wind';
import { whaleSea, WET_SKIN_COLOR, WET_SKIN_PARS, WET_SKIN_VERT, WET_SKIN_VERT_PARS } from './wetSkin';
import { WATER_ALPHA } from './outline';
import { WET_PARS, wetShared } from './wetness';
import { clamp01 } from '../core/mathUtil';
import { FORGE_RECIPES, forgeSet, type ForgeKind } from '../graphics/pbrMaterialForge';
import { TERRAIN_BANDS, TERRAIN_ROUGH, TERRAIN_SLOPE } from '../data/terrainLook';

import { RENDER_LOOK } from '../data/qualityTiers';
import { FACE_FRAG_GLSL, FACE_PARS_GLSL } from './heroFaceGlsl';
import { CLOTH_TINT_FRAG_GLSL, CLOTH_TINT_PARS_GLSL, clothTintUniforms, type ClothTintUniforms } from './clothTintGlsl';
import { HERO_DETAIL_GATE } from '../data/lightLook';

const LIT_KNEE = RENDER_LOOK.litShoulder.knee.toFixed(3);
const LIT_SHOULDER = RENDER_LOOK.litShoulder.shoulder.toFixed(2);
const f2 = (n: number) => n.toFixed(2);
const f3 = (n: number) => n.toFixed(3);

/** Gemeinsame Werte für alle Toon-Materialien – die Umgebung passt sie an Tageszeit und Wetter an. */
export const toonShared = {
  /** 4.6G: Leuchtkraft der Energie-Säume und Runen der Endgame-Ausrüstung (Einstellung „Ausrüstungs-Aura“, im Kampf stärker) */
  gearGlow: { value: 1 },
  rimColor: { value: new Color(1, 0.95, 0.85) },
  rimStrength: { value: 0.55 },
  /** Farbe der Schattenseiten (Anime: kühl, abends violett) */
  shadowTint: { value: new Color(0.74, 0.8, 1.12) },
  /** 1 = Umgebungskarte (IBL) vorhanden; sonst spiegeln Metalle einen einfachen Himmelsverlauf */
  envOn: { value: 0 },
  envLow: { value: new Color(0.5, 0.55, 0.6) },
  envHigh: { value: new Color(0.7, 0.8, 0.95) },
  /** Heroisches Kantenlicht der Figuren (4.4A): Farbe mal Stärke, warm von hinten-rechts; die Umgebung hebt es nachts und im Sturm an */
  heroRim: { value: new Color(0.42, 0.36, 0.3) },
  /** kühles Gegenlicht von hinten-links (Mond, Himmel) */
  heroFill: { value: new Color(0.12, 0.16, 0.24) },
  /**
   * Block C1 – weiche Aufhellung realistischer Figuren von der Kamera her (`uHeroFront`, Farbe mal Stärke): im Gegenlicht der goldenen Stunde
   * und nachts versanken Gesicht und Kleidung sonst vor dem hellen Himmel. Die Umgebung stellt sie je Tageszeit ein, die Bühnen fast aus.
   */
  heroFront: { value: new Color(0, 0, 0) },
  /**
   * 4.9.6b – Figuren im Tageslicht der Welt (`uHeroWorld`): x = Anteil des Halbkugel-/Umgebungslichts, y = Stoff-Schimmer, z = Himmelsspiegelung
   * (ohne Metall), w = direktes Licht. Die Umgebung setzt sie bei klarem Tag (`heroDaylight`), die Studio-Bühnen halten 1 – nur Werte, kein
   * neues Programm.
   */
  heroWorld: { value: new Vector4(1, 1, 1, 1) },
  // ---------- 4.94A: Fighter-Licht (alles Uniforms: ein Programm, jede Stufe) ----------
  /** `uRimIntensity`: Stärke des zweifarbigen Kantenlichts (Grafikstufe × Tageszeit und Wetter) */
  rimIntensity: { value: 1 },
  /** warme Sonnen-/Mondkante: #FFD89B am Tag, #9CC8FF in der Nacht (setzt die Umgebung je Bild) */
  rimWarm: { value: new Color('#FFD89B') },
  /** kühle Ozean-Gegenkante (#38BDF8): Rückstrahl von Meer und Himmel auf der lichtabgewandten Seite */
  rimCool: { value: new Color('#38BDF8') },
  /** Schatten-Terminator: warme Streulicht-Kante an der Hell-Dunkel-Grenze (#FF9A76 mal Stärke) */
  terminator: { value: new Color('#FF9A76') },
  /** `uDeckWetness` 0 … 1: Seegang, Sturm und Regen machen Schiffsplanken nass (Rauheit 0,78 → 0,22, Himmel und Laternen spiegeln sich) */
  deckWet: { value: 0 },
  /** `uCausticsStrength`: tanzende Lichtnetze in der Gezeitenzone der Strände (Grafikstufe × Sonne) */
  caustics: { value: 1 },
};

/** 3-stufige Licht-Rampe mit sauberen, leicht weichen Kanten (Schatten, Halbton, Licht) */
export const TOON_RAMP = (() => {
  const n = 64;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const s = (a: number, b: number) => clamp01((t - a) / (b - a));
    // tiefere Schattenstufe für mehr Dramatik (vorher 0,46)
    const v = 0.4 + 0.3 * s(0.3, 0.36) + 0.3 * s(0.6, 0.66);
    const b = Math.round(v * 255);
    data.set([b, b, b, 255], i * 4);
  }
  const t = new DataTexture(data, n, 1, RGBAFormat);
  t.minFilter = t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return markShared(t);
})();

/** Prozedurale Oberflächen aus der Weltposition; stone, tile und plaster werfen zusätzlich Relief (Bump) aufs Licht */
/** 'grassCap' = Wiese mit ausgefranstem Rand (Attribut aEdge 0 … 1): geht in Büschel, Trockengras und Sand über */
export type DetailKind = 'sand' | 'grass' | 'grassCap' | 'rock' | 'stone' | 'tile' | 'plaster';

export interface ToonOptions {
  color: ColorRepresentation;
  map?: Texture | null;
  /** Weiche Glanzflecken (Haare, Metall): 0 = aus, 1 = stark */
  spec?: number;
  /** Randlicht-Stärke relativ zum gemeinsamen Wert */
  rim?: number;
  emissive?: ColorRepresentation;
  side?: Side;
  transparent?: boolean;
  opacity?: number;
  vertexColors?: boolean;
  flatShading?: boolean;
  /** Prozedurale Oberfläche aus der Weltposition (scharf in jeder Auflösung): Sand, Gras oder Fels */
  detail?: DetailKind;
  /** Eigenes Material statt Cache (für Texturen, die nur einem Objekt gehören – wird mit ihm freigegeben) */
  unique?: boolean;
  // ---------- PBR (fließt ins Anime-Shading ein, ersetzt es nicht) ----------
  /** Reliefkarte (Tangentenraum) und ihre Stärke */
  normalMap?: Texture | null;
  normalScale?: number;
  /** 4.9.5: Reliefkarte in glTF-Anordnung (Textur ohne flipY, Ableitungs-Tangenten): Y gespiegelt wie im GLTFLoader – nur ein Uniform */
  normalFlipY?: boolean;
  /** Umgebungsverdeckung aus der Textur (Kanal R) */
  aoMap?: Texture | null;
  aoMapIntensity?: number;
  /** Rauheit 0 (Spiegel) … 1 (matt); Standard: Metall 0,3–0,42, sonst 0,85 */
  roughness?: number;
  /** Metall 0 … 1; Standard: 1 bei spec ≥ 0,8 (Klingen, Rüstung, Gold), sonst 0 */
  metalness?: number;
  /** Rauheit (Kanal G) und Metall (Kanal B) aus einer Textur – glTF-Anordnung, darf dieselbe ORM-Textur sein */
  roughnessMap?: Texture | null;
  metalnessMap?: Texture | null;
  /** Treffer-Randlicht und Auflösen (nur eigene Material-Kopien je Figur, siehe toonFx) */
  fx?: boolean;
  /** Spiegelnde Fläche für die Bildschirm-Spiegelungen (SSR): 0 = matt … 1 = Pfütze/Spiegel */
  reflect?: number;
  /** Pfützen bei Regen auf flachen Stellen (0 = keine … 1 = viele), nur für Böden: Sand, Gras, Pflaster, Planken */
  puddles?: number;
  /** Ringelstreifen: Streifenhöhe in Modelleinheiten; gilt für Punkte mit Attribut stripe = 1 (Ringelhemd) */
  ringel?: number;
  /**
   * Ausrüstungs-Verzierung (nur mit `surface`): Borte am Saum (Attribut rimD = Abstand zum Rand in Metern), Muster (Kettenhemd,
   * Platten, Schuppen, Brokat, Nieten, Steppung, Streifen, Runen, Filigran) und Farben je Stück aus den Attributen trimC, patC und gset (Muster, Maß,
 * Bortenbreite, Bortenart).
   */
  trim?: boolean;
  /**
   * Bodenschicht, die knapp über einer anderen liegt (Wiese auf Strand, Weg auf Wiese): Tiefenverschiebung, damit die
   * Schichten in der Ferne nicht flimmern. Höhere Zahl = liegt weiter oben.
   */
  layer?: number;
  // ---------- Figuren: Anime-Formen mit PBR-Oberflächen (Stylized Realism) ----------
  /**
   * Figuren-Material: Fresnel-Randlicht aus dem Himmelslicht statt Tusche-Kontur, dazu die Oberfläche:
   * skin (Streuung unter der Haut), cloth/leather/steel (Feinrelief + passender Glanz), hair (Lichtband), eye (Glanzpunkte).
   */
  surface?: Surface;
  /** Welt-Materialien: Feinrelief ohne Figuren-Effekte (Randlicht, Haut, Haare …), z. B. 'cloth' für Segel; Metall bekommt automatisch 'steel' */
  micro?: Surface;
  /**
   * Augen: Lage der Iris in der Textur, für die Glanzpunkte. Die Textur enthält beide Augen nebeneinander:
   * Abstand der Iris-Mitten von u = 0,5, Mitte v, halbe Breite (u) und halbe Höhe (v).
   */
  eyeUv?: [number, number, number, number];
  /** Haare: Kopfmitte im Raum des Haar-Netzes. Das Lichtband folgt der Kopfrundung statt jeder einzelnen Strähne. */
  hairC?: [number, number, number];
  // ---------- PBR-Schmiede (4.4A) ----------
  /**
   * Oberfläche aus der PBR-Schmiede (graphics/pbrMaterialForge.ts): Relief, Rauheit und Verdeckung aus dem ORMH-Satz, dreiseitig im Objektraum
   * projiziert (ohne UV, ohne Verzerrung). Ohne `surface`/`micro` wird daraus ein eigenes Feinrelief; Figuren-Stoff, -Leder und -Stahl nutzen es statt
   * des gerechneten Musters.
   */
  forge?: ForgeKind;
  /** Meter je Kachel (Standard: aus dem Rezept) */
  forgeScale?: number;
  /**
   * 4.6G.2: eigene Schmiede-Textur (ORMH, kachelbar, z. B. Bart-Strähnen) statt eines Satzes aus der Schmiede – nur Figuren-Materialien.
   * Läuft über dieselben Uniforms wie die Schmiede (kein neues Programm); `depth` = Relieftiefe in m, `rough` = Grundrauheit der Textur.
   */
  forgeTex?: { tex: Texture; depth: number; rough: number };
  /** 4.9.6e: echte Oberfläche ausdrücklich wählen (sonst aus `detail`/`forge` abgeleitet) – Korallenstein, Terrakotta-Platten */
  realKind?: RealKind;
  /** Gelände: steile Hänge werden zu Fels dieser Art (Neigung aus der Eckpunkt-Normale, dreiseitig projiziert im Inselraum) */
  slopeRock?: ForgeKind;
  /** Farbe des Hangfelsens */
  slopeColor?: ColorRepresentation;
  /**
   * 4.94A – Schiffsplanken (0 … 1): nimmt die Deck-Nässe (`toonShared.deckWet`) an – glattere, dunklere, spiegelnde Planken bei Seegang und Sturm.
   * Nur ein Uniform (`uSkDeckK`), kein eigenes Programm.
   */
  deck?: number;
  /**
   * 4.9.5b – Realismus der Hero-Figuren (0 = Anime-Fighter-Look, 1 = realistisch): weiches Wrap-Licht statt Cel-Stufen, kein Zusatzglanz auf
   * Haut und Leder, leiser Terminator und Schattenfarbe. Nur ein Uniform (`uSkReal`), kein eigenes Programm.
   */
  real?: number;
  /**
   * 4.9.5b – Feinabstimmung je Figuren-Material (nur Uniforms, kein eigenes Programm): Stärke des Strähnen-/Stoff-Reliefs (`relief`), der
   * dunklen Vertiefungen (`cavity`), der Umgebungs-Spiegelung (`envK`, 1 = voll) und des Haar-Lichtbands (`gloss`, 1 = voll). Frisuren mit
   * gebackenem Relief vom Meshy-Original brauchen das prozedurale Relief kaum noch (doppeltes Relief wirkte nass und streifig).
   */
  relief?: number;
  cavity?: number;
  envK?: number;
  gloss?: number;
  /**
   * Block C1 – leises Eigenleuchten der Kerne magischer Foki (0 = aus): die gesättigt roten Kristall-Flächen der Karte glimmen aus sich
   * selbst, bleiben unter der Bloom-Schwelle (kein Comic-Glühen). Nur Uniform, kein eigenes Programm.
   */
  core?: number;
  /** 4.9.5b: Gesichts-Ebene der Hero-Haut (Augen, Brauen, Wimpern, Make-up, Zeichen, Lidschlag, Blick) – Uniforms je Figur, kein eigenes Programm */
  face?: FaceUniforms;
  /**
   * 4.9.6c-2 – Hero-Figur in der Spielwelt: echtes MeshStandardMaterial (GGX, Mehrfachstreuung, Hafen-Himmelskarte als IBL, Schatten wie die
   * Welt) mit den GLB-Karten statt des Figuren-Toon-Shaders. Gesicht, Feinrelief, Treffer-Effekt und Kantenmaske laufen mit (`patchHero`).
   * Editor und Bühnen setzen es nie (C2-/C2.5-Studio-Look bleibt beim Toon-Pfad).
   */
  heroPbr?: boolean;
  /** 6.0 Schicht 1 – Haupt- und Zierfarbe der Kleidung (render/clothTintGlsl.ts): nur Uniforms, kein eigenes Programm */
  tint?: ClothTintUniforms | null;
  /** 6.0 – Lagen-Ordnung der Hero-Kleidung: nur die Tiefe rückt `[0]` m vom Auge weg (untere Lage unter Rock und Stiefelschaft), ab Höhe `[1]` m der Bindelage */
  push?: [number, number];
}
/**
 * 4.9.5b – Gesichts-Ebene der Hero-Haut (render/heroFaceGlsl.ts). Alle Werte im Raum des Körpernetzes (Meter, y oben, −z vorn, vor Morph und Skinning).
 * `on` = 0: Pfad aus (alle anderen Figuren-Materialien teilen die Nullwerte).
 */
export interface FaceUniforms {
  on: { value: number };
  /** Gesichts-Grundbild (Frontalprojektion, RGBA: Haut ohne gemalte Brauen und Augen, A = Anteil) */
  tex: { value: Texture | null };
  /** Ausschnitt der Projektion: x0, y0 (unten links), 1/Breite, 1/Höhe */
  box: { value: Vector4 };
  /** Augen: Mitte (x, y) je Seite – xy links, zw rechts (Betrag von x gleich, Vorzeichen je Seite) */
  eyeC: { value: Vector4 };
  /** Lidform: halbe Breite, Oberlid-Höhe, Unterlid-Höhe, Neigung der Lidachse (rad, außen hoch) */
  eyeShape: { value: Vector4 };
  /** Iris: Farbe (rgb) und Radius (m) */
  iris: { value: Vector4 };
  /** Blick (x, y in m auf der Augenebene), Lidschlag 0 … 1, Pupille (0 … 1) */
  gaze: { value: Vector4 };
  /** Brauen: Bogen (× Grundbogen), Lage der Spitze (0 … 1), Kantenschärfe, Dichte */
  brow: { value: Vector4 };
  /** Brauen: Dicke innen und außen (m), Frau (0/1), Ausdruck (−1 freundlich … 1 ernst) */
  browTh: { value: Vector4 };
  /** Brauen-Lage über der Augenmitte (|x|, y): innerer Ansatz, Bogenspitze */
  browIn: { value: Vector4 };
  /** Brauen-Ende (|x|, y) */
  browOut: { value: Vector4 };
  /** Farbe der Brauen und Wimpern (rgb), Wimpern-Länge 0 … 1 */
  browCol: { value: Vector4 };
  /** Lidschatten (rgb, Stärke) */
  shadow: { value: Vector4 };
  /** Lippen (rgb, Stärke) */
  lip: { value: Vector4 };
  /** Mund: Mitte y, halbe Breite, Ober- und Unterkante (y) */
  mouth: { value: Vector4 };
  /** Lidstrich, Rouge, Sommersprossen, Lippenglanz */
  paint: { value: Vector4 };
  /** Zeichen (Narben, Tätowierungen): Art (0 = keine), Seite (±1), Stärke, Tönung (Tätowierung: Blauschwarz … Rotbraun) */
  mark: { value: Vector4 };
  /** Block C2: Gesichts-Leinwand der Figur (Bemalung + Datenfeld, vormultipliziert) – null = keine */
  can: { value: Texture | null };
  /** Block C2 – Auge: Tiefe hinter der Lidkante (m), Lid-/Wimpernschatten 0 … 1, blinde Seite (±1, 0 = keine), Leinwand an (0/1) */
  eye2: { value: Vector4 };
  /** Block C2 – Stoppeln: Farbe (rgb, linear) und Stärke */
  stub: { value: Vector4 };
  /** Block C2 – Gesicht: Haaransatz-Schatten 0 … 1, Kinn-Höhe y (m), gemalte Brauen aus (1 = Brauen kommen von der Leinwand), Ohr-Grenze z (m) */
  face2: { value: Vector4 };
}
export type Surface ='skin' | 'cloth' | 'leather' | 'steel' | 'hair' | 'eye' | 'plain' | 'forge';
const SURF_ID: Record<Surface, number> = { plain: 0, skin: 1, cloth: 2, leather: 3, steel: 4, hair: 5, eye: 6, forge: 7 };

/** Figuren zeichnen ihre Ränder mit Licht statt mit Tusche (Konturen an Figuren aus) */
export const CHARACTER_INK = false;
/** Alpha, das Figuren schreiben: die Kantenerkennung (render/outline.ts) lässt diese Pixel aus; für Spiegelungen und AO zählt es als 1 */
export const CHAR_ALPHA = 0.98;
/**
 * 4.6G.2: Alpha für Haut, Haar, Augen und Gesichtsteile (Oberfläche plain) der Figuren. Zählt für Kanten (outline.ts) und Spiegelungen wie CHAR_ALPHA, die Umgebungsverdeckung
 * (gtao.ts) lässt diese Pixel aber ganz aus: die Halbauflösungs-AO legte unter Ponys und Haarsträhnen braune Schmutzflecken auf Stirn, Ohren und Hals.
 * Auch in 8-Bit-Puffern unterscheidbar (252/255 gegen 250/255).
 */
export const CLEAN_ALPHA = 0.99;

/**
 * Figuren-Fassung eines Toon-Materials (gleiche Optionen plus Oberfläche). Ohne Angabe: Metall wird Stahl, alles andere Stoff.
 * Materialien, die schon eine Figuren-Oberfläche haben, bleiben unverändert.
 */
export function toonChar(src: Material, surface?: Surface): Material {
  const o = optsOf.get(src);
  if (!o || o.surface || o.unique) return src;
  const metal = o.metalness ?? ((o.spec ?? 0) >= 0.8 ? 1 : 0);
  return inheritState(toon({ ...o, surface: surface ?? (metal > 0 ? 'steel' : 'cloth') }), src);
}

/**
 * Einstellungen, die nach dem Anlegen eines Toon-Materials gesetzt wurden (alphaTest, depthWrite, Tiefenverschiebung),
 * stehen nicht in den Optionen und gehen bei jeder Kopie verloren. Ohne sie sortieren sich durchscheinende Gesichtsteile
 * (Wimpern, Augenglanz) nach dem ersten Treffer falsch: sie schreiben wieder Tiefe und verdecken sich gegenseitig.
 */
function inheritState<T extends Material>(mat: T, src: Material): T {
  const a = src as MeshToonMaterial;
  mat.alphaTest = a.alphaTest; mat.depthWrite = a.depthWrite; mat.depthTest = a.depthTest;
  mat.polygonOffset = a.polygonOffset; mat.polygonOffsetFactor = a.polygonOffsetFactor; mat.polygonOffsetUnits = a.polygonOffsetUnits;
  return mat;
}

/** Steuerwerte des Treffer-/Auflöse-Effekts eines Materials */
export interface ToonFxUniforms {
  hit: { value: number };
  hitCol: { value: Color };
  dissolve: { value: number };
  dissolveCol: { value: Color };
  /** Stärke des heroischen Kantenlichts dieser Figur (1 = normal; Bosse und Kommandanten höher, 4.4B) */
  hero: { value: number };
  /** Nahbereichs-Ausblenden (4.5A, `cameraNearFade`): 0 = ganz sichtbar, 1 = ganz ausgeblendet (gerastertes Verwerfen, kein Durchsichtig-Pfad) */
  near: { value: number };
}
const optsOf = new WeakMap<Material, ToonOptions>();
const fxOf = new WeakMap<Material, ToonFxUniforms>();

/**
 * Eigene Kopie eines Toon-Materials mit Treffer-Randlicht (Fresnel) und Auflösen – je Figur, damit nur der
 * getroffene Gegner aufleuchtet. Gleiches Shader-Programm für alle Figuren; wird mit der Figur freigegeben.
 */
export function toonFx(src: Material): { mat: ToonMaterial; u: ToonFxUniforms } | null {
  const o = optsOf.get(src);
  if (!o) return null;
  const mat = inheritState(toon({ ...o, unique: true, fx: true }), src);
  // Zusätze (Umhang- und Mantelwind) gehen auf die Kopie über – sonst hörte ein Umhang nach dem ersten Treffer auf zu wehen (4.4B)
  for (const e of extrasOf(src)) extendToon(mat, e.key, e.fn);
  return { mat, u: fxOf.get(mat)! };
}

type ToonExtra = { key: string; fn: (shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) => void };
const extrasOf = (m: Material): ToonExtra[] => ((m.userData as { skExtra?: ToonExtra[] }).skExtra ?? []);

/**
 * Ein Toon-Material um eigenen Shader-Code erweitern (nach dem Toon-Patch), mit eigenem Schlüssel-Anteil. Der Zusatz bleibt am Material
 * vermerkt: Effekt-Kopien (`toonFx`) und Kopien (`cloneToon`) übernehmen ihn.
 */
export function extendToon(mat: Material, key: string, fn: ToonExtra['fn']) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => { prev.call(mat, sh, r); fn(sh); };
  mat.customProgramCacheKey = () => prevKey() + key;
  const ud = mat.userData as { skExtra?: ToonExtra[] };
  ud.skExtra = [...(ud.skExtra ?? []), { key, fn }];
}

const cache = new Map<string, ToonMaterial>();
/** 4.9.6d: geladene echte Oberflächen je Art (früh angelegt: `toon()` fragt sie schon beim Modul-Laden anderer Dateien) */
const realSets = new Map<RealKind, RealSurface>();
/** Uniforms der Welt-Materialien (patchWorld); Kopien über cloneToon teilen sie mit dem Original (gleiches onBeforeCompile) */
const worldU = new WeakMap<Material, RealUniforms>();

/** Geteilte Nullwerte des Treffer-/Auflöse-Effekts für Figuren-Materialien ohne eigene Kopie (gleiches Programm wie die Kopien) */
const NO_FX: ToonFxUniforms = { hit: { value: 0 }, hitCol: { value: new Color(1, 1, 1) }, dissolve: { value: 0 }, dissolveCol: { value: new Color(1, 0.45, 0.12) }, hero: { value: 1 }, near: { value: 0 } };

/** Anteil der dreistufigen Cel-Rampe an Figuren (4.4B): 0 = weicher Verlauf wie in der Welt, 1 = harte Anime-Stufen */
export const CEL = { skin: 0.55, cloth: 0.8, hair: 0.65 };

/** 4.9.5b: Gesichts-Ebene aus – geteilt von allen Figuren-Materialien ohne Hero-Gesicht (gleiches Programm, Pfad über uSkFaceOn = 0) */
const NO_FACE: FaceUniforms = {
  on: { value: 0 }, tex: { value: null }, box: { value: new Vector4(0, 0, 1, 1) }, eyeC: { value: new Vector4() }, eyeShape: { value: new Vector4(0.01, 0.004, 0.004, 0) },
  iris: { value: new Vector4(0, 0, 0, 0.005) }, gaze: { value: new Vector4() }, brow: { value: new Vector4() }, browTh: { value: new Vector4() }, browIn: { value: new Vector4() },
  browOut: { value: new Vector4(0.05, 0, 0, 0) }, browCol: { value: new Vector4() }, shadow: { value: new Vector4() }, lip: { value: new Vector4() }, mouth: { value: new Vector4() },
  paint: { value: new Vector4() }, mark: { value: new Vector4() },
  can: { value: null }, eye2: { value: new Vector4(0.001, 0, 0, 0) }, stub: { value: new Vector4() }, face2: { value: new Vector4(0, 1.5, 0, 0) },
};

let blankTex: DataTexture | null = null;
/** 1 × 1 neutrale ORMH-Textur für Figuren-Materialien ohne Schmiede-Satz (der Pfad ist dann über uSkForgeOn aus) */
function blankForge(): DataTexture {
  if (!blankTex) {
    blankTex = new DataTexture(new Uint8Array([255, 128, 0, 128]), 1, 1);
    blankTex.needsUpdate = true;
    markShared(blankTex);
  }
  return blankTex;
}

/** PBR- und Umgebungs-Uniforms; die Karten-UV folgt der vorhandenen Textur */
const PBR_PARS_GLSL = /* glsl */ `
  uniform float uRough;
  uniform float uMetal;
  // 4.94A: Fighter-Licht und Deck-Nässe (geteilte Uniforms, siehe toonShared)
  uniform float uRimIntensity;
  uniform vec3 uRimWarm;
  uniform vec3 uRimCool;
  uniform vec3 uSkTerm;
  uniform float uDeckWetness;
  uniform float uSkDeckK;
  uniform float uCausticsStrength;
  uniform float uEnvOn;
  uniform float uEnvI;
  uniform vec3 uEnvLow;
  uniform vec3 uEnvHigh;
  #if defined(SK_ROUGHMAP) || defined(SK_METALMAP)
    #if defined(USE_MAP)
      #define SK_PBR_UV vMapUv
    #elif defined(USE_AOMAP)
      #define SK_PBR_UV vAoMapUv
    #else
      #define SK_PBR_UV vNormalMapUv
    #endif
  #endif
  #ifdef SK_ROUGHMAP
    uniform sampler2D uRoughMap;
  #endif
  #ifdef SK_METALMAP
    uniform sampler2D uMetalMap;
  #endif
  #ifdef SK_ENV
    uniform sampler2D uSkEnv;
    /** 1 = Spiegelung an (Figuren tragen den Pfad immer und schalten ihn über diesen Wert, 4.4B) */
    uniform float uSkEnvK;
  #endif
`;

/** Auflösen: Rauschen im Objektraum (klebt am Körper), Pixel unter der Schwelle verschwinden */
const FX_PARS_GLSL = /* glsl */ `
  uniform float uHit;
  uniform vec3 uHitCol;
  uniform float uDissolve;
  uniform vec3 uDissolveCol;
  uniform float uSkHeroK;
  uniform float uSkNear;
  varying vec3 vSkFxPos;
  float skFxH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float skFxN(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(skFxH(i), skFxH(i + vec3(1, 0, 0)), f.x), mix(skFxH(i + vec3(0, 1, 0)), skFxH(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(skFxH(i + vec3(0, 0, 1)), skFxH(i + vec3(1, 0, 1)), f.x), mix(skFxH(i + vec3(0, 1, 1)), skFxH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float skFxNoise() { return skFxN(vSkFxPos * 9.0) * 0.65 + skFxN(vSkFxPos * 23.0) * 0.35; }
`;

/**
 * Nässe (render/wetness.ts): nach oben zeigende Flächen werden zuerst nass. Auf Böden mit Pfützen-Option
 * entstehen in Senken des Rauschens flache Wasserflächen mit Regenringen.
 */
const WET_PRE_GLSL = /* glsl */ `
  float skPud = 0.0;
  vec3 skUpV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  float skUp = clamp(dot(normal, skUpV), 0.0, 1.0);
  // 4.94A: nasse Schiffsplanken (uDeckWetness, nur Materialien mit uSkDeckK) laufen über denselben Pfad wie Regen-Nässe
  // 6.0: Regen und Gischt (skRainK) spiegeln voll; der nasse Ufersaum ist getränkter Sand – dunkler, mit leisem Himmelsglanz, nie ein blauer Lackstreifen
  float skRainK = max(uWet, uDeckWetness * uSkDeckK) * (0.35 + 0.65 * skUp);
  float skWetK = max(skRainK, skShoreWet * (0.35 + 0.65 * skUp));
  vec3 skWN = normal;
  #ifdef SK_PUDDLE
  if (uPuddle > 0.002) {
    vec2 pp = vSkWorld.xz;
    // Ebenheit aus der echten Fläche (nicht aus der Reliefkarte, sonst bekäme Pflaster nie Pfützen)
    vec3 skCr = cross(dFdx(vSkWorld), dFdy(vSkWorld));
    float flatK = smoothstep(0.9, 0.975, abs(skCr.y) * inversesqrt(max(dot(skCr, skCr), 1e-14))) * smoothstep(0.5, 0.8, skUp);
    float n = skWetN(pp * 0.16) * 0.6 + skWetN(pp * 0.5 + 4.7) * 0.28 + skWetN(pp * 1.7 + 1.3) * 0.12;
    float thr = 1.0 - uPuddle * uPuddleAmt * 0.6;
    skPud = smoothstep(thr, thr + 0.05, n) * flatK;
    if (skPud > 0.01 && uRain > 0.05) {
      // Regenringe kippen die Normale der Wasserfläche
      float camD = distance(vSkWorld, cameraPosition);
      float e = 0.04;
      float r0 = skRipple(pp), rx = skRipple(pp + vec2(e, 0.0)), rz = skRipple(pp + vec2(0.0, e));
      vec2 g = vec2(rx - r0, rz - r0) * (0.35 * min(1.0, uRain * 1.5) * (1.0 - smoothstep(15.0, 45.0, camD)));
      vec3 vX = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
      vec3 vZ = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
      skWN = normalize(mix(normal, skUpV, skPud) - (vX * g.x + vZ * g.y));
    } else {
      skWN = normalize(mix(normal, skUpV, skPud));
    }
  }
  #endif
`;

/** Nasser Glanz und Himmelsspiegelung (für Materialien ohne eigene Umgebungskarte) und die Pfützen */
const WET_POST_GLSL = /* glsl */ `
  if (skWetK > 0.002 || skPud > 0.002) {
    vec3 skV = normalize(vViewPosition);
    float skNdv = clamp(dot(skWN, skV), 0.0, 1.0);
    vec3 skRW = inverseTransformDirection(reflect(-skV, skWN), viewMatrix);
    vec3 skSky = mix(uEnvLow, uEnvHigh, clamp(skRW.y * 0.5 + 0.5, 0.0, 1.0)) * uEnvI;
    float skFres = pow(1.0 - skNdv, 5.0);
    float skNoEnv = 1.0;
    #ifdef SK_ENV
      skNoEnv = 1.0 - uSkEnvK;
    #endif
    outgoingLight += skSky * (0.025 + 0.55 * skFres) * skWetK * (1.0 - skPud) * skNoEnv;
    // Pfütze: dunkles Wasser, das den Himmel spiegelt (die Umgebung kommt über die Bildschirm-Spiegelungen dazu)
    outgoingLight = mix(outgoingLight, outgoingLight * 0.32 + skSky * (0.26 + 0.7 * skFres), skPud * 0.92);
    #if NUM_DIR_LIGHTS > 0
      vec3 skL = directionalLights[0].direction;
      float skS = pow(max(dot(skWN, normalize(skL + skV)), 1e-4), mix(90.0, 600.0, skPud));
      outgoingLight += directionalLights[0].color * smoothstep(0.35, 0.65, skS) * (skWetK * 0.22 + skPud * 0.9);
    #endif
  }
`;


/**
 * PBR-Beleuchtung statt der harten 3-Stufen-Rampe: weiche Hell-Dunkel-Kurve (Schatten bleiben wie im Anime angehoben,
 * aber ohne Kante), Metall nimmt der Grundfarbe das Diffuse, dazu echter GGX-Glanz der Sonne mit Rauheit und
 * Fresnel (Cook-Torrance). Rauheit und Metall kommen aus den Uniforms und den Karten, Nässe glättet die Fläche.
 */
const LIGHTS_GLSL = /* glsl */ `
varying vec3 vViewPosition;
struct ToonMaterial { vec3 diffuseColor; };
// 4.94A: Glanzlichter aller Lichter (GGX) getrennt vom diffusen Licht – die Schulter für beleuchtete Flächen staucht nur das Diffuse
vec3 skSpecAcc = vec3(0.0);
// Block C2: Metall-Anteil der Karte je Pixel nachstellen (Gold auf Stoff: nur was auch goldfarben ist) und wie stark Metall die matte Grundfarbe verdrängt
float skMetalK = 1.0;
float skMetalDim = 0.8;
#if defined(SK_CHAR) && defined(SK_MICRO)
  /**
   * Block C1 – realistische Figuren (uSkReal): die Rauheit jeder Oberfläche liegt im Bereich des echten Materials, die Karte verteilt sie darin.
   * Haut 0,36 – 0,64 (Lippen und T-Zone unten, Wangen oben), Hornhaut 0,14, Stoff 0,82 – 0,95, Leder 0,42 – 0,65, Metall 0,22 – 0,38
   * (Stahlteile, dazu jeder Pixel, den die Metall-Karte ausweist: Goldknöpfe, Tressen, Schnallen, Kettenringe).
   */
  float skRoughHero(float r, float metal) {
    if (uSkReal < 0.5) return r;
    r = min(r, 1.0);
    float rs = r;
    if (skSurf == 1) rs = skEyeK > 0.5 ? 0.14 : mix(0.36, 0.64, smoothstep(0.15, 1.0, r));
    else if (skSurf == 2) rs = mix(0.82, 0.95, smoothstep(0.45, 1.0, r));
    else if (skSurf == 3) rs = mix(0.42, 0.65, smoothstep(0.3, 1.0, r));
    else if (skSurf == 4) rs = mix(0.5, 0.7, smoothstep(0.3, 1.0, r));
    else return r;
    return mix(rs, mix(0.22, 0.38, smoothstep(0.2, 0.9, r)), smoothstep(0.25, 0.65, metal));
  }
  /** schwache Werte der Metall-Karte (Goldknöpfe 0,2 – 0,4, Kettenringe 0,45) werden bei realistischen Figuren klar zu Metall */
  float skMetalHero(float m) { return uSkReal > 0.5 ? smoothstep(0.08, 0.42, m) : m; }
#endif
float skMetalL() {
  float m = uMetal;
  #ifdef SK_METALMAP
    m *= texture2D(uMetalMap, SK_PBR_UV).b;
  #endif
  #if defined(SK_CHAR) && defined(SK_MICRO)
    m = skMetalHero(m);
  #endif
  return m * skMetalK;
}
float skRoughL() {
  float r = uRough * skRoughK;
  #ifdef SK_ROUGHMAP
    r *= texture2D(uRoughMap, SK_PBR_UV).g;
  #endif
  // 4.94A: Deck-Nässe senkt die Rauheit der Eichenplanken von 0,78 auf 0,22 – Sonne und Laternen ziehen Lichtbahnen über das nasse Holz
  r = mix(r, r * 0.282, uDeckWetness * uSkDeckK);
  #if defined(SK_CHAR) && defined(SK_MICRO)
    r = skRoughHero(r, skMetalL());
  #endif
  return clamp(mix(r, 0.1, uWet * 0.7), 0.05, 1.0);
}
/** GGX-Glanz (Verteilung × Sichtbarkeit) für eine Rauheit */
float skGgx(float rough, float nh, float nv, float nlc) {
  float a = rough * rough, a2 = a * a;
  float d = nh * nh * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d) * 0.5 / (nlc * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nlc * nlc * (1.0 - a2) + a2) + 1e-4);
}
void RE_Direct_Toon( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 N = geometryNormal, L = directLight.direction, V = geometryViewDir;
  // 4.9.6b: Figuren im Tageslicht der Welt etwas mehr direktes Licht gegen das gedämpfte Halbkugel-Licht (uHeroWorld.w; Bühnen 1)
  #ifdef SK_CHAR
    vec3 skDC = directLight.color * uHeroWorld.w;
  #else
    vec3 skDC = directLight.color;
  #endif
  float nl = dot(N, L);
  float metal = skMetalL();
  // weicher Übergang von Schatten zu Licht (keine Stufen): Schattenseite auf 32 % angehoben, wie zuvor die unterste Stufe
  float lit = mix(0.32, 1.0, smoothstep(-0.3, 0.95, nl));
  #ifdef SK_CHAR
    // Figuren (4.4B, Anime-Fighter-Look): drei klar gezeichnete Stufen – Schatten, Halbton, Licht – mit schmalen, geglätteten Kanten
    // statt des weichen Verlaufs. uSkCel mischt zwischen beiden (Haut etwas weicher als Stoff und Metall).
    // 4.94A – Schatten-Terminator im Fighter-Stil: das Licht greift ein Stück um die Form (Wrap-Diffuse, Haut am weitesten), die Stufen sind
    // schmaler und kontraststärker (Schatten 0,30 statt 0,36), und genau an der Hell-Dunkel-Kante streut warmes Licht unter der Oberfläche
    // (uSkTerm, #FF9A76: kräftig auf Haut, ein Hauch auf Stoff und Leder) – satte Schatten statt ausgewaschener Grautöne.
    #ifdef SK_MICRO
      float skWrap = skSurf == 1 ? 0.2 : 0.07;
    #else
      float skWrap = 0.07;
    #endif
    float skNlW = (nl + skWrap) / (1.0 + skWrap);
    float skCelA = smoothstep(-0.02, 0.05, skNlW), skCelB = smoothstep(0.5, 0.57, skNlW);
    float skCel = 0.3 + 0.4 * skCelA + 0.3 * skCelB;
    lit = mix(lit, skCel, uSkCel);
    // 4.9.5b – Realismus (uSkReal, Hero-Figuren): echtes Lambert mit weichem Wrap (Haut streut, Stoff kaum), nur ein Hauch Anhebung – die Form
    // entsteht aus Licht und Schatten statt aus Stufen; die Schattenseite hellt Umgebung und Fülllicht auf
    #ifdef SK_MICRO
      float skWrapR = skSurf == 1 ? 0.22 : (skSurf == 5 ? 0.18 : 0.1);
    #else
      float skWrapR = 0.1;
    #endif
    float skLam = clamp((nl + skWrapR) / (1.0 + skWrapR), 0.0, 1.0);
    lit = mix(lit, 0.05 + 0.95 * skLam * skLam * (3.0 - 2.0 * skLam) * 0.35 + 0.95 * skLam * 0.65, uSkReal);
  #endif
  vec3 albedo = material.diffuseColor * (1.0 - metal * skMetalDim);
  vec3 skLit3 = vec3(lit);
  #if defined(SK_CHAR) && defined(SK_MICRO)
    if (skSurf == 1 && uSkReal > 0.5) {
      if (skEyeK > 0.5) {
        // Block C1 – Auge: die Lederhaut ist eine Kugel, die Iris liegt als flache Schale HINTER der Hornhaut – ihr Licht fällt auf die dem
        // Licht abgewandte Seite (nach innen gewölbte Normale): die Iris bekommt Tiefe statt wie aufgemalt zu wirken
        float skNlE = dot(normalize(mix(N, skIrisNv, skIrisK)), L);
        // Block C2: das Auge sitzt in der Höhle – es bekommt nie mehr direktes Licht als die Haut ringsum (Normale der Haut vor der
        // Hornhaut-Wölbung). Im Gegenlicht bleibt es so dunkel wie das Gesicht, statt weiß herauszuleuchten
        float skSkinE = clamp((dot(skSkinNv, L) + 0.22) / 1.22, 0.0, 1.0);
        float skEyeE = clamp((skNlE + 0.3) / 1.3, 0.0, 1.0);
        skLit3 = vec3(0.04 + 0.96 * min(skEyeE, skSkinE * 1.2 + 0.04)) * (0.92 + 0.08 * skIrisK);
      } else {
        // Block C1 – Streuung unter der Haut (Wrap je Farbkanal): Rot greift am weitesten um die Form, Blau kaum – an der Hell-Dunkel-Grenze
        // (Ohren, Nasenflügel, Wangen, Lippen, Hals) entsteht der warme, rötlich-bernsteinfarbene Saum echter Haut statt grauer Schatten
        // Block C2: weniger Orange (Rot greift nicht mehr so weit um die Form) – klarere Plastik aus Licht und Schatten
        vec3 skW3 = vec3(0.4, 0.25, 0.17);
        vec3 skL3 = clamp((vec3(nl) + skW3) / (1.0 + skW3), 0.0, 1.0);
        skL3 = skL3 * skL3 * (3.0 - 2.0 * skL3) * 0.35 + skL3 * 0.65;
        skLit3 = mix(vec3(lit), 0.03 + 0.97 * skL3, 0.84);
      }
    }
    // Verdeckung im Gesicht (Augenhöhlen, Nasenunterseite, Mundwinkel, Kinn): dämpft auch das direkte Licht ein Stück
    skLit3 *= mix(1.0, skFaceAO, 0.45);
  #endif
  reflectedLight.directDiffuse += skDC * skLit3 * BRDF_Lambert(albedo);
  #ifdef SK_CHAR
    {
      float skTermB = smoothstep(-0.2, -0.01, skNlW) * (1.0 - smoothstep(0.02, 0.26, skNlW));
      #ifdef SK_MICRO
        float skTermK = skSurf == 1 ? 0.6 : (skSurf == 5 || skSurf == 6 ? 0.0 : 0.16);
      #else
        float skTermK = 0.16;
      #endif
      // realistisch: nur der leise rötliche Streusaum der Haut bleibt
      skTermK *= 1.0 - 0.65 * uSkReal;
      reflectedLight.directDiffuse += skDC * BRDF_Lambert(albedo) * uSkTerm * skTermB * skTermK;
    }
  #endif
  #if defined(SK_MICRO) && defined(SK_CHAR)
    // Haare und Augen haben eigenen Glanz (anisotrop bzw. Glanzpunkte)
    if (skSurf == 5 || skSurf == 6) return;
  #endif
  float nlc = clamp(nl, 0.0, 1.0);
  if (nlc <= 0.0) return;
  float rough = skRoughL();
  vec3 H = normalize(L + V);
  float nh = clamp(dot(N, H), 0.0, 1.0), nv = clamp(dot(N, V), 0.0, 1.0) + 1e-4, lh = clamp(dot(L, H), 0.0, 1.0);
  float skDV = skGgx(rough, nh, nv, nlc);
  vec3 F0 = mix(vec3(0.04), material.diffuseColor, metal);
  // Fresnel, bei rauen Flächen gedämpft (sonst überzieht der Streifwinkel-Glanz Stoff und Leder im Gegenlicht mit Dunst)
  vec3 F = F0 + (vec3(1.0) - F0) * pow(1.0 - lh, 5.0) * (1.0 - rough * 0.88);
  float skSpecCap = 1e6;
  #if defined(SK_CHAR) && defined(SK_MICRO)
    if (uSkReal > 0.5) {
      if (skSurf == 1) {
        if (skEyeK > 0.5) {
          // Block C1 – feuchte Hornhaut: ein enger, klarer Glanzpunkt je Licht (Hauptlicht, Laterne, Sonne), knapp über Weiß, ohne Überstrahlen
          // Block C2: physikalisch begrenzt – F0 der Hornhaut 0,026, enge Keule ohne Verstärkung, je Licht höchstens ein hellgrauer Punkt;
          // ohne Licht auf der Haut ringsum (Gegenlicht, Schatten der Hutkrempe) kein Glanzpunkt
          // Block C2 Feinschliff: der scharfe Punkt +18 % (Deckel 0,78 → 0,9 = der Gesamtdeckel der Hornhaut weiter unten) – lebendiger, aber
          // weiterhin unter Weiß; die breite Spiegelung und das Gegenlicht-Gate bleiben unverändert
          F = vec3(0.026 + 0.3 * pow(1.0 - lh, 5.0)) * smoothstep(-0.12, 0.22, dot(skSkinNv, L)) * 1.18;
          skDV = skGgx(0.2, nh, nv, nlc);
          skSpecCap = 0.9;
        } else {
          // Block C1 – Haut mit zwei Glanzkeulen: ein engerer Film (Talg, 22 %) über einer breiten, weichen Keule (78 %); F0 der Haut 0,028.
          // Der Deckel hält den Glanz als Schimmer (T-Zone, Wangenknochen, Schlüsselbein) – nie als öliger, weißer Fleck
          skDV = skGgx(max(rough * 0.74, 0.27), nh, nv, nlc) * 0.22 + skGgx(min(rough * 1.25, 1.0), nh, nv, nlc) * 0.78;
          F = vec3(0.028 + 0.972 * pow(1.0 - lh, 5.0) * (1.0 - rough * 0.7));
          skSpecCap = 0.3;
        }
        F *= mix(1.0, skFaceAO, 0.7);
      } else {
        // Stoff, Leder, Metall: scharfe Glanzlichter ja, ausgebrannte weiße Flecken nein (Kettenhemd, Messing, Klingen)
        skSpecCap = mix(0.8, 1.9, metal);
      }
    }
  #endif
  // der Toon-Shader zählt reflectedLight.directSpecular nicht mit: der Glanz wird gesammelt und nach der Schulter addiert (RIM_SPEC)
  vec3 skSp = skDC * nlc * F * skDV * 0.9;
  float skSpL = max(max(skSp.r, skSp.g), skSp.b);
  if (skSpL > skSpecCap) skSp *= skSpecCap / skSpL;
  skSpecAcc += skSp;
}
void RE_IndirectDiffuse_Toon( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in ToonMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 skIrr = irradiance;
  #ifdef SK_CHAR
    // Block C1: das Umgebungslicht erreicht Augenhöhlen, Nasenunterseite, Mundwinkel und die Kinnunterseite nur gedämpft
    // 4.9.6b: im Tageslicht der Welt nur ein Teil des Halbkugel-Lichts (uHeroWorld.x; Bühnen 1)
    skIrr *= skFaceAO * uHeroWorld.x;
  #endif
  reflectedLight.indirectDiffuse += skIrr * BRDF_Lambert(material.diffuseColor * (1.0 - skMetalL() * skMetalDim));
}
#define RE_Direct RE_Direct_Toon
#define RE_IndirectDiffuse RE_IndirectDiffuse_Toon
`;

/**
 * Muster und Borten der Ausrüstung. Muster-Nummer in vGSet.x: 1 Platten (Lamellen), 2 Kettenhemd, 3 Schuppen, 4 Brokat (Rauten),
 * 5 Nieten, 6 Steppung, 7 Streifen, 8 Runen (4.6G: schimmernde Zeichen, leuchten). vGSet.y = Maß in Metern (Größe einer Masche, Lamelle,
 * Raute), vGSet.z = Bortenbreite in Metern, vGSet.w = Bortenart (0 schlicht, 1 mit Zierlinie, 2 Zickzack, 3 Energie-Saum: leuchtet, Wellen
 * laufen den Saum entlang). Leuchten über `totalEmissiveRadiance` (über der Bloom-Schwelle), Stärke `uSkGearGlow` (toonShared.gearGlow).
 */
const GEAR_FRAG_GLSL = /* glsl */ `
  {
    vec3 skGp = vSkObj;
    float skGpat = vGSet.x;
    float skGm = max(vGSet.y, 0.002);
    if (skGpat > 0.5) {
      // in der Ferne ausblenden, bevor das Muster kleiner als ein Bildpunkt wird
      float skGpx = (length(dFdx(skGp)) + length(dFdy(skGp))) / skGm;
      float skGfade = 1.0 - smoothstep(0.35, 0.9, skGpx);
      vec2 skGuv = vec2(atan(skGp.x, skGp.z) * 0.13 / skGm, skGp.y / skGm);
      if (skGpat < 1.5) {
        // Platten: waagrechte Lamellen, jede heller zur Oberkante und mit dunkler Fuge unten
        float f = fract(skGuv.y);
        float lame = mix(0.66, 1.08, pow(f, 0.75));
        float edge = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.93, 1.0, f));
        diffuseColor.rgb *= mix(1.0, lame * (0.55 + 0.45 * edge), skGfade);
      } else if (skGpat < 2.5) {
        // Kettenhemd: versetzte Ringreihen, Ringe hell, Mitte dunkel
        vec2 q = skGuv;
        q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 c = fract(q) - 0.5;
        float l = length(c * vec2(1.0, 1.4));
        float ring = smoothstep(0.16, 0.26, l) * (1.0 - smoothstep(0.36, 0.5, l));
        diffuseColor.rgb *= mix(1.0, 0.5 + 0.65 * ring, skGfade);
      } else if (skGpat < 3.5) {
        // Schuppen: dachziegelartig versetzte Halbkreise, Unterkante heller abgesetzt
        vec2 q = skGuv;
        q.x += 0.5 * mod(floor(q.y), 2.0);
        vec2 c = vec2(fract(q.x) - 0.5, fract(q.y) * 1.25 - 0.45);
        float d = length(c);
        float sc = 1.0 - smoothstep(0.44, 0.52, d);
        float rim = smoothstep(0.34, 0.5, d) * sc;
        float shade = mix(0.6, 1.08, sc) + rim * 0.2;
        diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, rim * 0.35 * skGfade) * mix(1.0, shade, skGfade);
      } else if (skGpat < 4.5) {
        // Brokat: Rauten mit Zierfarbe und feiner Linie
        vec2 d = abs(fract(skGuv * vec2(1.0, 0.85)) - 0.5);
        float dia = d.x + d.y;
        float inner = 1.0 - smoothstep(0.2, 0.24, dia);
        float line = smoothstep(0.36, 0.38, dia) * (1.0 - smoothstep(0.4, 0.43, dia));
        diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, (inner * 0.55 + line * 0.8) * skGfade);
      } else if (skGpat < 5.5) {
        // Nieten: Gitter runder Metallköpfe
        vec2 c = fract(skGuv * 0.5) - 0.5;
        float dot0 = 1.0 - smoothstep(0.1, 0.16, length(c));
        diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, dot0 * skGfade);
      } else if (skGpat < 6.5) {
        // Steppung: dunkle Nähte in zwei diagonalen Richtungen
        vec2 q = skGuv * 0.7;
        float a = abs(fract(q.x + q.y) - 0.5), b = abs(fract(q.x - q.y) - 0.5);
        float seam = 1.0 - smoothstep(0.0, 0.07, min(a, b));
        diffuseColor.rgb *= 1.0 - seam * 0.42 * skGfade;
      } else if (skGpat < 7.5) {
        // Streifen: senkrechte Bahnen in der Zierfarbe
        float s = smoothstep(0.42, 0.5, abs(fract(skGuv.x * 0.5) - 0.5));
        diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, s * 0.9 * skGfade);
      } else {
        // 4.6G.2: Runen (8) und Filigran (9) aus der Ornament-Textur (graphics/gearOrnaments.ts, 512 × 512): R = Zeichen, G = Ranken, B = Hof.
        // Ableitungen ohne den Sprung der Umfangskoordinate (atan) – sonst eine Naht aus der kleinsten Mip-Stufe am Rücken
        bool skFil = skGpat > 8.5;
        vec2 q = skGuv * (skFil ? 0.25 : 0.125);
        vec2 dqx = dFdx(q), dqy = dFdy(q);
        dqx.x -= floor(dqx.x + 0.5); dqy.x -= floor(dqy.x + 0.5);
        vec3 orn = textureGrad(uSkOrn, q, dqx, dqy).rgb;
        if (!skFil) {
          // Runen: Zeichen in der Zierfarbe, dunkle Gravur außen herum, Glimmen wandert von Zeichen zu Zeichen
          float glyph = smoothstep(0.35, 0.65, orn.r) * skGfade;
          float halo = clamp(orn.b - orn.r, 0.0, 1.0) * skGfade;
          vec2 cellId = floor(q * 4.0);
          float h = fract(sin(dot(cellId, vec2(12.9898, 78.233))) * 43758.5453);
          float shimmer = 0.2 + 0.8 * pow(0.5 + 0.5 * sin(uSkWetTime * 1.3 + h * 6.2832 + skGp.y * 2.0), 3.0);
          diffuseColor.rgb *= 1.0 - halo * 0.45;
          diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, glyph * 0.85);
          totalEmissiveRadiance += vGPat * (glyph * 0.95 + halo * 0.3) * shimmer * 0.75 * uSkGearGlow;
        } else {
          // Filigran: goldene Ranken mit feiner Kehle daneben (Prägung), glänzender als der Grund
          float fil = smoothstep(0.3, 0.7, orn.g) * skGfade;
          float groove = smoothstep(0.05, 0.3, orn.g) * (1.0 - fil) * skGfade;
          diffuseColor.rgb *= 1.0 - groove * 0.3;
          diffuseColor.rgb = mix(diffuseColor.rgb, vGPat, fil * 0.92);
          skRoughK *= mix(1.0, 0.45, fil);
          totalEmissiveRadiance += vGPat * fil * 0.06 * uSkGearGlow;
        }
      }
    }
    // Borte am Rand des Stücks
    float skGw = vGSet.z;
    if (skGw > 0.0005) {
      float aa = fwidth(vGRim) * 0.8 + 1e-5;
      float rimD = vGRim;
      // Zickzack nur bei Bortenart 2 (4.6G.2: der Energie-Saum 3 erbte es und zeichnete eine weiße Zackennaht oben am Mantelrücken)
      if (vGSet.w > 1.5 && vGSet.w < 2.5) rimD += (abs(fract(skGp.x * 90.0 + skGp.z * 90.0) - 0.5) - 0.25) * skGw * 0.9;
      float band = 1.0 - smoothstep(skGw - aa, skGw + aa, rimD);
      diffuseColor.rgb = mix(diffuseColor.rgb, vGTrim, band);
      // dunkle Kante an der Borte und, bei Art 1, eine feine Zierlinie knapp darüber
      float edge = smoothstep(skGw - aa * 2.0, skGw, rimD) * (1.0 - smoothstep(skGw, skGw + aa * 2.5, rimD));
      diffuseColor.rgb *= 1.0 - edge * 0.35;
      if (vGSet.w > 0.5 && vGSet.w < 1.5) {
        float li = abs(rimD - (skGw + 0.0075));
        float line = 1.0 - smoothstep(0.0012 - aa, 0.0012 + aa, li);
        diffuseColor.rgb = mix(diffuseColor.rgb, vGTrim, line);
      }
      if (vGSet.w > 2.5) {
        // Energie-Saum (4.6G, 4.6G.2 fließend): heller, scharfer Kern mitten in der Borte, Lichtwellen laufen den Saum entlang, darüber
        // züngelnde Ausläufer (Flammenzungen), die mit der Welle wandern, und ein weicher Schein
        float run = atan(skGp.x, skGp.z) * 5.0 + skGp.y * 24.0 - uSkWetTime * 2.8;
        float pulse = 0.55 + 0.45 * sin(run) * sin(run * 0.37 + 1.3);
        float core = 1.0 - smoothstep(skGw * 0.12, skGw * 0.12 + aa * 1.5, abs(rimD - skGw * 0.5));
        float halo = (1.0 - smoothstep(skGw, skGw * 2.8, rimD)) * (1.0 - band);
        float tongue = pow(max(0.5 + 0.5 * sin(run * 3.1 + skGp.y * 40.0), 0.0), 5.0) * (1.0 - smoothstep(skGw, skGw * 2.2, rimD)) * (1.0 - band);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), core * 0.5);
        totalEmissiveRadiance += vGTrim * (band * (0.3 + 0.5 * pulse) + core * (0.8 + 0.6 * pulse) + halo * 0.18 * pulse + tongue * 0.55) * uSkGearGlow;
      }
    }
  }
`;

/** Feinrelief (Micro-Normals) aus der Körperposition in Metern: klebt an der Figur, braucht weder UV noch Tangenten */
const MICRO_PARS_GLSL = /* glsl */ `
  varying vec3 vSkObj;
  float skMH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float skMN(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(skMH(i), skMH(i + vec3(1, 0, 0)), f.x), mix(skMH(i + vec3(0, 1, 0)), skMH(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(skMH(i + vec3(0, 0, 1)), skMH(i + vec3(1, 0, 1)), f.x), mix(skMH(i + vec3(0, 1, 1)), skMH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  uniform float uSkCavity;
  uniform float uSkRelief;
  #ifdef SK_FORGE
  uniform sampler2D uSkForge;
  /** x = Kacheln je Meter, y = Relieftiefe (m), z = Grundrauheit des Satzes, w = Anteil an der Rauheit; uSkForgeOn 0 = kein Satz (Figuren) */
  uniform vec4 uSkForgeP;
  uniform float uSkForgeOn;
  varying vec3 vSkObjN;
  float skForgeAO = 1.0;
  #ifdef SK_WORLD
  /** 4.9.6d – echte Oberflächen (Poly Haven) an Bauten ohne UV: x = an, y = Farb-Verstärkung (Mittel der Farbkarte → 1) */
  uniform vec4 uSkRealP;
  /**
   * Projektion in Metern (Objektraum). Ebene Flächen über ihre eigene Ebene: u waagrecht entlang der Fläche, v die Fallinie hinauf (schräg
   * gestellte Häuser ohne Verzerrung, Ziegelreihen laufen parallel zum First); waagrechte Flächen von oben; gekrümmte Flächen (Rundtürme,
   * Kegeldächer – dort ergäbe die Ebene Streifen) dreiseitig. Gradienten vor der Verzweigung (textureGrad), Krümmung aus den Ableitungen
   * der Normale je Meter (eine ebene Fläche hat 0).
   */
  vec4 skRealTex(sampler2D t, vec3 p, vec3 n) {
    vec3 q = p * uSkForgeP.x;
    vec3 qx = dFdx(q), qy = dFdy(q);
    float flatK = 1.0 - smoothstep(0.05, 0.16, length(fwidth(n)) / max(length(fwidth(p)), 1e-5));
    bool top = abs(n.y) > 0.96;
    vec3 T = top ? vec3(1.0, 0.0, 0.0) : normalize(vec3(n.z, 0.0, -n.x));
    vec3 B = top ? vec3(0.0, 0.0, 1.0) : cross(n, T);
    vec4 r = vec4(0.0);
    if (flatK > 0.01) r = textureGrad(t, vec2(dot(q, T), dot(q, B)), vec2(dot(qx, T), dot(qx, B)), vec2(dot(qy, T), dot(qy, B))) * flatK;
    if (flatK < 0.99) {
      vec3 w = abs(n); w = w * w; w = w * w; w /= (w.x + w.y + w.z + 1e-5);
      r += (textureGrad(t, q.zy, qx.zy, qy.zy) * w.x + textureGrad(t, q.xz, qx.xz, qy.xz) * w.y + textureGrad(t, q.xy, qx.xy, qy.xy) * w.z) * (1.0 - flatK);
    }
    return r;
  }
  #endif
  /** Dreiseitige Projektion im Objektraum: Gewichte aus der Objekt-Normale (scharf, ohne UV-Verzerrung) */
  vec4 skForgeTri(vec3 p) {
    #ifdef SK_WORLD
    // Karte der echten Oberflächen ohne Alpha (R = 1, G = Rauheit, B = Höhe) → Schmiede-Belegung (R = AO, G = Rauheit, A = Höhe)
    if (uSkRealP.x > 0.5) { vec4 skRt = skRealTex(uSkForge, p, normalize(vSkObjN)); return vec4(skRt.r, skRt.g, 0.0, skRt.b); }
    #endif
    vec3 w = abs(normalize(vSkObjN)); w = w * w; w = w * w; w /= (w.x + w.y + w.z + 1e-5);
    vec3 q = p * uSkForgeP.x;
    return texture2D(uSkForge, q.zy) * w.x + texture2D(uSkForge, q.xz) * w.y + texture2D(uSkForge, q.xy) * w.z;
  }
  #endif
  /** x = Höhe in Metern, y = Höhe 0 … 1 (für die Vertiefungen), z = Wellen je Meter (zum Ausblenden in der Ferne) */
  vec3 skMicroH(vec3 p) {
    // ein Ergebnis, ein Ausgang (HLSL warnt sonst vor möglicherweise unbelegten Rückgabewerten)
    vec3 skR = vec3(0.0);
    #ifdef SK_FORGE
    if (uSkForgeOn > 0.5) {
      vec4 f = skForgeTri(p);
      skRoughK *= mix(1.0, f.g / max(uSkForgeP.z, 0.05), uSkForgeP.w);
      skForgeAO = f.r;
      skR = vec3(f.a * uSkForgeP.y, f.a, uSkForgeP.x * 24.0);
    } else
    #endif
    if (skSurf == 2) {
      // Stoff: Köperbindung aus zwei schrägen Fadenrichtungen
      float a = sin(dot(p, vec3(1.0, 1.0, 0.35)) * 1257.0), b = sin(dot(p, vec3(-1.0, 1.0, 0.6)) * 1257.0);
      float h = a * b * 0.5 + 0.5;
      skR = vec3(h * 0.00042, h, 200.0);
    } else if (skSurf == 3) {
      // Leder: Narbung aus zwei Rauschgrößen mit feinen Falten
      float n = skMN(p * 240.0) * 0.65 + skMN(p * 610.0) * 0.35;
      float h = 1.0 - abs(n - 0.5) * 2.0;
      skR = vec3(h * 0.0011, h, 130.0);
      #ifdef SK_CHAR
        // Block C1: geöltes Leder – die Narben-Täler sind rauer, die getragenen Kuppen glatter
        if (uSkReal > 0.5) skRoughK *= mix(1.16, 0.88, h);
      #endif
    } else if (skSurf == 4) {
      // Stahl: gebürstete Riefen längs, dazu einzelne Kratzer
      float n = skMN(vec3(p.x * 1100.0, p.y * 45.0, p.z * 1100.0));
      float sc = smoothstep(0.82, 0.9, skMN(vec3(p.x * 300.0 + p.y * 90.0, p.y * 14.0, p.z * 300.0)));
      float h = n * 0.8 + sc * 0.2;
      skR = vec3(h * 0.00016, h, 520.0);
    } else if (skSurf == 1) {
      // Haut: sehr feine Poren (wirken nur im Glanz)
      // Block C2: Poren etwas tiefer und bis in den Porträt-Abstand sichtbar
      float h = skMN(p * 820.0) * 0.6 + skMN(p * 2100.0) * 0.4;
      skR = vec3(h * 0.00013, h, 400.0);
      #ifdef SK_CHAR
        // Block C1: Poren sind matter als die Haut dazwischen (bricht den Glanz in feines Korn statt in eine glatte Fläche)
        if (uSkReal > 0.5) skRoughK *= mix(1.14, 0.9, h);
      #endif
    }
    #ifdef SK_CHAR
    else if (skSurf == 5 && uSkReal > 0.5) {
      // 4.9.5b: Strähnen statt glatter Schale (Meshy-Frisuren haben keine Strähnen-UV). Um die Kopfmitte (uHairC) laufen die Haare vom Scheitel
      // abwärts: quer dazu (Winkel um die Hochachse) liegen Bündel und feine Haare, längs (Polarwinkel) ändert sich das Muster nur langsam.
      // Rauschen auf dem Einheitskreis statt atan: keine Naht am Hinterkopf. Feine Haare blenden aus, bevor sie kleiner als ein Bildpunkt werden.
      vec3 hp = vSkHairP;
      float hl = length(hp.xz);
      vec2 hq = hp.xz / max(hl, 1e-4);
      float th = atan(hl, hp.y);
      #ifdef SK_BEARD
        // Bart: kurze, krause Haare – dichter quer, deutlich kürzer längs, stärker verwirbelt (kein Cord-Muster)
        vec3 c3 = vec3(hq * 16.0, th * 14.0);
        float n1 = skMN(c3);
        vec3 s3 = vec3(hq * 80.0, th * 9.0) + vec3((n1 - 0.5) * 3.0, (skMN(c3 * 2.3 + 4.1) - 0.5) * 3.0, (n1 - 0.5) * 2.0);
      #else
        vec3 c3 = vec3(hq * 7.0, th * 2.4);
        float n1 = skMN(c3);
        vec3 s3 = vec3(hq * 44.0, th * 1.2) + vec3((n1 - 0.5) * 1.6, (skMN(c3 * 1.9 + 4.1) - 0.5) * 1.6, 0.0);
      #endif
      float fw = length(fwidth(s3));
      // Block C1: feine Haare blenden etwas früher in ihren Mittelwert (kein Flirren in der Halbtotalen)
      float kF = 1.0 - smoothstep(0.38, 1.0, fw);
      float fine = smoothstep(0.2, 0.8, skMN(s3) * 0.65 + skMN(s3 * vec3(2.3, 2.3, 1.3) + 7.1) * 0.35);
      float h = mix(0.5, fine, kF) * 0.72 + n1 * 0.28;
      skHairH = h;
      skR = vec3(h * 0.00022, h, 1.0);
    }
    #endif
    return skR;
  }
`;
const MICRO_FRAG_GLSL = /* glsl */ `
  vec3 skMicroN = normal;
  bool skMicroOn = (skSurf >= 1 && skSurf <= 4) || skSurf == 7;
  #ifdef SK_FORGE
    // 4.6G.2: Haar-Oberfläche mit eigener Textur (Bart-Strähnen): Verdeckung zwischen den Haaren aus der Textur
    if (skSurf == 5 && uSkForgeOn > 0.5) skMicroOn = true;
  #endif
  #ifdef SK_CHAR
    // 4.9.5b: realistisches Haar und Bart – Strähnen-Relief aus der Lage um die Kopfmitte (skMicroH)
    if (skSurf == 5 && uSkReal > 0.5) skMicroOn = true;
  #endif
  if (skMicroOn) {
    // in der Ferne ausblenden, bevor das Muster kleiner als ein Bildpunkt wird (kein Flimmern)
    float skPx = length(dFdx(vSkObj)) + length(dFdy(vSkObj));
    vec3 skMh = skMicroH(vSkObj);
    float skFade = 1.0 - smoothstep(0.1, 0.3, skPx * skMh.z);
    if (skFade > 0.01) {
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
      float det = dot(sx, r1);
      vec3 g = sign(det) * (dFdx(skMh.x) * r1 + dFdy(skMh.x) * r2);
      vec3 skMn = abs(det) * normal - g * skFade;
      skMicroN = skMn * inversesqrt(max(dot(skMn, skMn), 1e-20));
      // das Relief wirkt auch auf das diffuse Licht (Stoff, Leder und Stahl werden plastisch), nicht nur auf den Glanz
      normal = normalize(mix(normal, skMicroN, uSkRelief));
      // Vertiefungen etwas dunkler (Fäden, Narben, Riefen)
      diffuseColor.rgb *= 1.0 - (0.5 - skMh.y) * uSkCavity * skFade;
      #ifdef SK_FORGE
        diffuseColor.rgb *= mix(1.0, skForgeAO, 0.55 * skFade);
      #endif
    }
  }
  #ifdef SK_CHAR
  if (uSkReal > 0.5) {
    // Block C2.5 – Augenzone: Unterlid-Wölbung und Unterseite des Brauenbogens zeigen auf dem groben Netz je Dreieck nach unten und bekamen
    // fast nur das olivgrüne Bodenlicht (Meer, Deck) – eckige graue Keile unter und Flecken über den Augen. Die Licht-Normale wird dort zur
    // Blickrichtung des Gesichts hin geglättet (die Form bleibt, die Dreiecke verschwinden)
    if (skEyeZoneK > 0.001) normal = normalize(mix(normal, skFaceFwdV, 0.7 * skEyeZoneK));
    skSkinNv = normal;
    if (skEyeK > 0.001) {
      // Block C1 – Hornhaut: gedachte Augapfel-Wölbung statt der flachen Gesichtshaut (scharfe Glanzpunkte, Spiegelung der Umgebung)
      normal = normalize(mix(normal, skEyeNv, skEyeK * 0.94));
      skMicroN = normal;
    }
    if (skSurf == 2) {
      // Block C2 – Gold auf Stoff (Knöpfe, Epauletten, Tressen und Kordeln der Marine-Uniform): warmes Messing statt dunkler Flecken. Als Metall
      // zählt nur, was die Karte ausweist UND goldfarben ist (Rot > Grün > Blau) – weißes Tuch neben verschmierten Rändern der Metall-Karte
      // bleibt Tuch; das Gold behält seine matte Eigenfarbe (es spiegelt sonst nur den dunklen Abendhimmel und wird schwarz)
      float skMt0 = skMetalL();
      if (skMt0 > 0.03) {
        float skGr = max(diffuseColor.r, 0.02);
        float skGold = smoothstep(0.16, 0.36, (diffuseColor.r - diffuseColor.b) / skGr) * smoothstep(0.32, 0.5, diffuseColor.g / skGr);
        float skGl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.62, 0.2) * clamp(skGl * 1.5 + 0.34, 0.46, 1.0), skMt0 * skGold * 0.72);
        skMetalK = skGold;
        skMetalDim = 0.38;
      }
      // Block C1 – kein Reinweiß: helle, ungesättigte Stoffe (Leinen, Rüschen, Schal) bekommen den warmen Ton gealterten Naturleinens
      float skMx = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b), skMi = min(min(diffuseColor.r, diffuseColor.g), diffuseColor.b);
      float skWh = smoothstep(0.42, 0.8, skMi) * (1.0 - smoothstep(0.06, 0.2, skMx - skMi));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.92, 0.86, 0.755), skWh);
    } else if (skSurf == 5) {
      // Block C1 – Haar mit Tiefe: am Oberkopf (Ansatz) dunkler, in den Längen heller, die Lücken zwischen den Strähnen tiefer
      diffuseColor.rgb *= mix(1.12, 0.92, smoothstep(-0.22, 0.03, vSkHairP.y));
      diffuseColor.rgb *= 1.0 - 0.22 * (1.0 - smoothstep(0.1, 0.44, skHairH));
    } else if (skSurf == 1) {
      // Block C2 – Haut lebt: leise Farbflecken (≈ 4 mm und 1,5 mm), in den dunkleren Stellen rötlicher – weg vom gleichmäßigen
      // Knetmasse-Ton; blendet aus, bevor das Muster kleiner als ein Bildpunkt wird
      float skMp = length(fwidth(vSkObj));
      float skMo = (skMN(vSkObj * 240.0) - 0.5) * (1.0 - smoothstep(0.0012, 0.004, skMp)) * 0.55 + (skMN(vSkObj * 640.0 + 3.1) - 0.5) * (1.0 - smoothstep(0.0005, 0.0015, skMp)) * 0.45;
      diffuseColor.rgb *= vec3(1.0) + skMo * vec3(0.05, 0.11, 0.12) * (1.0 - skEyeK);
    }
  }
  #endif
`;

/** Oberflächen der Figuren: Glanz und Streuung je Material, Lichtband im Haar, Glanzpunkte im Auge, Randlicht aus dem Himmel */
const CHAR_GLSL = /* glsl */ `
  {
    // Block C2: das Auge trägt kein Rand- und Kantenlicht (die gedachte Wölbung stünde sonst im Profil als weiße Kante da)
    if (skSurf == 1) ndv = mix(ndv, 1.0, skEyeK);
    vec3 skNW = inverseTransformDirection(normal, viewMatrix);
    vec3 skUpC = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float skLit = 1.0 - skShade;
    #if NUM_DIR_LIGHTS > 0
      vec3 skL = directionalLights[0].direction;
      vec3 skLC = directionalLights[0].color;
    #else
      vec3 skL = skUpC;
      vec3 skLC = vec3(0.0);
    #endif
    vec3 skSkyC = mix(uEnvLow, uEnvHigh, clamp(skNW.y * 0.5 + 0.5, 0.0, 1.0));
    float skNH = max(dot(skN2, normalize(skL + viewDir)), 1e-4);
    if (skSurf == 1) {
      // Haut: Licht streut unter der Oberfläche. Rötlicher Saum an der Schattengrenze, warme statt kühle Schatten,
      // Durchleuchten an dünnen Rändern (Ohren, Finger) im Gegenlicht, dazu ein weicher, breiter Glanz
      // 4.9.5b: realistisch nur noch ein leiser Streusaum, kein Zusatzglanz (der Ölfilm-Look kam von hier, nicht von der Rauheit)
      float skBand = skShade * skLit * 4.0;
      // Block C1: realistisch übernimmt die Streuung je Farbkanal im Lichtmodell – hier bleibt nur ein Hauch
      float skSssK = 1.0 - 0.72 * uSkReal;
      outgoingLight += diffuseColor.rgb * vec3(0.9, 0.24, 0.14) * skBand * 0.3 * skSssK;
      outgoingLight += diffuseColor.rgb * vec3(0.3, 0.06, 0.03) * skShade * 0.22 * skSssK;
      float skBack = pow(clamp(dot(viewDir, -skL), 0.0, 1.0), 3.0) * (1.0 - ndv) * (1.0 - ndv);
      outgoingLight += diffuseColor.rgb * vec3(1.0, 0.3, 0.18) * skLC * skBack * 0.5 * skSssK;
      outgoingLight += skLC * (pow(skNH, 42.0) * 0.07 + pow(skNH, 9.0) * 0.03) * skLit * (1.0 - uSkReal);
    } else if (skSurf == 2) {
      // Stoff: matter Schimmer zu den Rändern hin (Fasern stehen ab)
      // 4.9.6b: beide Schimmer im Tageslicht der Welt gedämpft (uHeroWorld.y; Bühnen 1)
      float skSheen = pow(1.0 - clamp(dot(skN2, viewDir), 0.0, 1.0), 3.0);
      outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.25) * (skLC * (0.25 + 0.75 * skLit) + skSkyC * 0.5) * skSheen * 0.16 * (1.0 - 0.6 * uSkReal) * uHeroWorld.y;
      // Block C1 – Stoff-Schimmer (abstehende Fasern): zum Rand hin ein weicher Hauch in der Stofffarbe, auf der Lichtseite kräftiger
      outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.12) * (skLC * (0.12 + 0.88 * skLit) + skSkyC * 0.35) * pow(1.0 - clamp(dot(skN2, viewDir), 0.0, 1.0), 4.0) * 0.2 * uSkReal * (1.0 - skMetal) * uHeroWorld.y;
    } else if (skSurf == 3) {
      // Leder: weicher, mittelgroßer Glanz, an der Narbung gebrochen
      outgoingLight += skLC * mix(vec3(1.0), diffuseColor.rgb, 0.3) * pow(skNH, 46.0) * 0.3 * skLit * (1.0 - 0.9 * uSkReal);
    } else if (skSurf == 4) {
      // Stahl: enger Glanzkern über dem Anime-Glanzfleck
      outgoingLight += skLC * mix(vec3(1.0), diffuseColor.rgb, 0.5) * pow(skNH, 160.0) * 0.9 * skLit * (1.0 - uSkReal);
      // 4.94A: gestochen scharfer Glanzpunkt auf Schneiden und Messing (über der Bloom-Schwelle: blitzt kurz auf)
      outgoingLight += skLC * mix(vec3(1.0), diffuseColor.rgb, 0.35) * pow(skNH, 520.0) * 1.5 * skLit * (1.0 - uSkReal);
    } else if (skSurf == 5) {
      // Haar: anisotroper Glanz (Kajiya-Kay). Die Strähnen laufen am Kopf entlang nach unten; das Lichtband liegt quer dazu
      // und wandert mit Blickwinkel und Licht. Zwei Bänder: schmal und hell, darunter breiter in der Haarfarbe.
      // Kopfrundung statt Strähnen-Normale: sonst zerfällt das Band an jeder Strähne in Splitter
      // 4.9.5b realistisch: die Strähnen-Normale wirkt stärker mit (das Band bricht je Strähne)
      vec3 skHN = normalize(mix(normal, normalize(vSkSph), 0.8 - 0.35 * uSkReal));
      vec3 skT = skUpC - skHN * dot(skUpC, skHN);
      float skTl = dot(skT, skT);
      if (skTl > 0.003) {
        skT *= inversesqrt(skTl);
        // Licht von schräg oben, damit das Band auch im Schatten und nachts lesbar bleibt
        vec3 skHh = normalize(normalize(skL + skUpC * 0.9) + viewDir);
        // 4.6G.3: weicher Seidenglanz statt eines gezackten weißen Streifens – das Band wellt sich nur noch sanft über den Strähnen
        // (Rauschen aus der Lage statt aus dem Winkel um den Kopf: keine Naht am Hinterkopf), Kern breit und weich ausgeblendet,
        // getönt in der Haarfarbe statt fast weiß; das zweite, breite Band trägt den Schimmer
        float skJit = mix(skMN(vec3(vSkObj.x * 9.0, vSkObj.y * 4.0, vSkObj.z * 9.0)) - 0.5, (skHairH - 0.5) * 2.2, uSkReal);
        vec3 skT1 = normalize(skT + skHN * (-0.42 + skJit * 0.07));
        vec3 skT2 = normalize(skT + skHN * (-0.7 + skJit * 0.12));
        float skD1 = dot(skT1, skHh), skD2 = dot(skT2, skHh);
        float skB1 = pow(sqrt(max(1.0 - skD1 * skD1, 1e-4)), 70.0);
        float skB2 = pow(sqrt(max(1.0 - skD2 * skD2, 1e-4)), 14.0);
        float skFace = smoothstep(0.0, 0.5, clamp(dot(skHN, viewDir), 0.0, 1.0)) * smoothstep(0.003, 0.1, skTl);
        float skLum = clamp(dot(skLC, vec3(0.3, 0.6, 0.1)), 0.18, 1.2) * (0.45 + 0.55 * skLit);
        // 4.94A: der schmale Glanz der Strähnen etwas klarer gezeichnet
        // 4.9.5b: realistisch matter (Rauheit ≈ 0,6) – der schmale Glanz leiser und in der Haarfarbe, der breite Schimmer bleibt
        if (uSkReal > 0.5) {
          // 4.9.5b: echter Haarglanz – schmales, helles Band vom Schuppenrand (auch schwarzes Haar glänzt grau-weiß) und breites Band in der
          // Haarfarbe; beide je Strähne verschoben und in den Lücken zwischen den Haaren gedämpft (kein glatter Plastik-Streifen)
          float skStr = smoothstep(0.25, 0.85, skHairH);
          vec3 skC1 = mix(vec3(0.78, 0.75, 0.7), diffuseColor.rgb * 3.0 + 0.04, 0.35);
          // 4.9.5b Piloten: uSkGloss je Material (gebackene Meshy-Frisuren und Bärte leiser: weich statt nass gestreift)
          // Block C1: seidiges Band – der schmale Glanz klarer und enger, der breite Schimmer in der Haarfarbe trägt ihn
          // (Abstimmung: das schmale Band weich ausgeblendet und je Strähne nur sanft gebrochen – Seide, kein nasser Kamm-Streifen)
          outgoingLight += skC1 * smoothstep(0.04, 1.0, skB1) * skLum * skFace * 0.27 * (0.5 + 0.5 * skStr) * uSkGloss;
          outgoingLight += diffuseColor.rgb * 1.6 * skB2 * skLum * skFace * 0.6 * (0.6 + 0.4 * skStr) * uSkGloss;
          // 4.9.6c – nur in der Welt: feine anisotrope Strähnen-Glanzlinie – ein drittes, sehr enges Band nah am Schuppenrand, je Strähne
          // versetzt und nur auf den Kuppen der Haare, in der Farbe der Sonne: im Hafenlicht liest sich das Haar als Strähnen statt als Kappe
          if (uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}) {
            vec3 skT3 = normalize(skT + skHN * (-0.3 + skJit * 0.1));
            float skD3 = dot(skT3, skHh);
            float skB3 = pow(sqrt(max(1.0 - skD3 * skD3, 1e-4)), 240.0);
            outgoingLight += mix(vec3(1.0, 0.96, 0.9), diffuseColor.rgb * 2.6 + 0.08, 0.3) * skLC * skB3 * smoothstep(0.5, 0.92, skHairH) * skFace * skLit * 0.52 * uSkGloss;
          }
        } else {
          outgoingLight += mix(diffuseColor.rgb * 1.8, vec3(1.0), 0.26) * smoothstep(0.1, 0.8, skB1) * skLum * skFace * 0.52;
          outgoingLight += diffuseColor.rgb * skB2 * skLum * skFace * 0.38;
        }
      }
    } else if (skSurf == 6) {
      // Auge: zwei scharfe Glanzpunkte auf der Iris. Sie wandern ein Stück mit dem Licht und überstrahlen leicht (Bloom).
      #ifdef USE_MAP
        // beide Augen liegen nebeneinander in einer Textur; v läuft nach unten
        vec2 skE = (vMapUv - vec2(0.5 + sign(vMapUv.x - 0.5) * uEyeUv.x, uEyeUv.y)) / uEyeUv.zw;
        skE.y = -skE.y;
        vec2 skO = vec2(clamp(dot(skL, cross(skUpC, viewDir)), -1.0, 1.0), 0.0) * 0.14;
        float skA = fwidth(skE.x) + fwidth(skE.y) + 0.02;
        float skD1 = length((skE - vec2(0.24, 0.3) - skO) * vec2(1.0, 0.8));
        float skD2 = length(skE - vec2(-0.26, -0.3) + skO * 0.5);
        float skG = (1.0 - smoothstep(0.2 - skA, 0.2, skD1)) + (1.0 - smoothstep(0.085 - skA, 0.085, skD2)) * 0.8;
        // feuchter Schimmer: die Iris spiegelt den Himmel leicht
        outgoingLight += skSkyC * 0.1;
        // Tiefe (4.4B): das Oberlid wirft einen weichen Schatten auf die obere Iris, unten leuchtet sie in ihrer eigenen Farbe auf
        // (Licht fällt durch die Hornhaut) – der typische Anime-Fighter-Blick
        float skIr = length(skE * vec2(1.0, 0.85));
        float skIn = 1.0 - smoothstep(0.85, 1.15, skIr);
        float skLid = smoothstep(0.05, 0.75, skE.y) * skIn;
        outgoingLight *= 1.0 - 0.42 * skLid;
        float skLow = (1.0 - smoothstep(-0.8, -0.05, skE.y)) * (1.0 - smoothstep(0.55, 0.95, skIr));
        outgoingLight += diffuseColor.rgb * diffuseColor.rgb * skLow * 0.9;
        // 4.6G.2: dunkler Irisrand (Limbus) und sanfter Verlauf zur Mitte – Tiefe und klare Kontur wie gezeichnet
        outgoingLight *= 1.0 - 0.38 * smoothstep(0.7, 0.95, skIr) * skIn;
        outgoingLight *= 1.0 - 0.18 * (1.0 - smoothstep(0.1, 0.32, skIr));
        outgoingLight = mix(outgoingLight, vec3(1.9) * (0.35 + 0.65 * clamp(dot(skLC, vec3(0.3, 0.6, 0.1)) + 0.25, 0.0, 1.0)), clamp(skG, 0.0, 1.0));
      #endif
    }
    // Randlicht: Fresnel statt Tusche. Die Ränder nehmen das Himmelslicht ihrer Seite an, zur Sonne hin deren Farbe.
    float skFr = pow(1.0 - ndv, 3.4);
    float skSun = clamp(dot(-viewDir, skL) * 0.5 + 0.5, 0.0, 1.0);
    vec3 skRimC = skSkyC * (0.55 + 0.45 * clamp(skNW.y + 0.6, 0.0, 1.0)) + uRimColor * skLC * skSun * skSun * 0.55;
    // 4.9.5b: realistisch nimmt der Saum die eigene Farbe an (kein weißer Draht an Hals, Schultern und Strähnen-Kanten)
    // 4.9.6b: im Tageslicht der Welt nimmt sich der Himmels-Saum wie die Himmelsspiegelung zurück (uHeroWorld.z, Metall nicht; Bühnen 1) –
    // sonst liegt ein Cyan-Schleier auf dunklem Leder und auf den Kanten heller Stoffe
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.55 - 0.35 * uSkReal) * skRimC * skFr * uRimAmount * 1.35 * (1.0 - (skSurf == 5 ? 0.6 : 0.3) * uSkReal) * mix(uHeroWorld.z, 1.0, skMetal);
    // Heroisches Kantenlicht (4.4A): zwei feste Lichter im Blickraum hinter der Figur – warm von rechts oben, kühl von links. Die Silhouette hebt sich
    // so vor jedem Hintergrund ab (Nacht, Sturm, Lava, Hafenfeuer); die Stärke stellt die Umgebung je Tageszeit und Wetter ein.
    float skEdge = 1.0 - ndv;
    float skEdge2 = skEdge * skEdge;
    // 4.94A: auf schon hellen Flächen (weiße Hemden im Laternen- oder Sonnenlicht) nimmt sich alles Kantenlicht zurück – die Kante soll dunkle
    // Silhouetten zeichnen, nicht helle Stoffe ausbrennen (Sichtprüfung: „clipped white“ auf Westen und Hemden)
    float skRoomK = 1.0 - 0.8 * smoothstep(0.5, 1.0, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
    float skKey = clamp(dot(normal, normalize(vec3(0.62, 0.45, -0.64))) * 0.9 + 0.2, 0.0, 1.0);
    float skFill = clamp(dot(normal, normalize(vec3(-0.7, 0.25, -0.66))) * 0.9 + 0.15, 0.0, 1.0);
    float skHeroK = 1.0;
    #ifdef SK_FX
      skHeroK = uSkHeroK;
    #endif
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.6) * (uHeroRim * skKey + uHeroFill * skFill) * skEdge2 * smoothstep(0.15, 0.6, skEdge) * uRimAmount * skHeroK * 0.72 * skRoomK;
    // scharfe Lichtkante (4.4B): schmales, klar gezeichnetes Band an der Silhouette auf der Seite des Hauptlichts – wie im Fighter-Anime
    float skHard = smoothstep(0.62, 0.7, skEdge) * clamp(dot(normal, skL) * 1.4 + 0.25, 0.0, 1.0);
    // 4.9.5b: die gezeichnete Anime-Kante gibt es im Realismus nicht (weiße Linien an Hals, Schultern und jeder Haarsträhne)
    outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.7) * (skLC * 0.32 + uHeroRim * 0.5) * skHard * uRimAmount * (0.6 + 0.4 * skHeroK) * skRoomK * (1.0 - 0.9 * uSkReal);
    // 4.94A – zweifarbiges Fresnel-Kantenlicht im Fighter-Stil: eine gestochen scharfe warme Kante (Sonne am Tag #FFD89B, Mond in der Nacht
    // #9CC8FF) auf der Lichtseite und eine kühle Ozean-Gegenkante (#38BDF8) auf der abgewandten Seite. Schmal und hell (knapp über der
    // Bloom-Schwelle), damit sich Kapitäne, Frisuren, Umhänge und Klingen vor jedem Hintergrund abheben. Stärke: uRimIntensity.
    {
      float skLineW = smoothstep(0.74, 0.82, skEdge) * clamp(skKey * 1.25, 0.0, 1.0);
      float skLineC = smoothstep(0.75, 0.83, skEdge) * skFill * (1.0 - 0.75 * clamp(skKey * 1.25, 0.0, 1.0));
      outgoingLight += (uRimWarm * skLineW + uRimCool * skLineC * 0.8) * uRimIntensity * uRimAmount * (0.55 + 0.45 * skHeroK) * skRoomK * (1.0 - 0.8 * uSkReal);
    }
    // Block C1 – weiche Aufhellung von der Kamera her (nur realistische Figuren): hält Gesicht und Kleidung im Gegenlicht lesbar
    outgoingLight += diffuseColor.rgb * (1.0 - skMetal * 0.7) * uHeroFront * (0.4 + 0.6 * ndv) * skFaceAO * uSkReal;
    // Block C1 – Kerne magischer Foki (gesättigtes Rubinrot der Karte) glimmen leise aus sich selbst, auch auf der Schattenseite
    if (uSkCore > 0.0) outgoingLight += diffuseColor.rgb * smoothstep(0.3, 0.58, diffuseColor.r - max(diffuseColor.g, diffuseColor.b)) * uSkCore * (0.75 + 0.25 * ndv);
    // 6.0 – Socket-Ausrüstung: kaltes Leuchten (türkise Runen, Steine, Seelenlicht der Karte) über denselben Regler mit negativem Vorzeichen
    if (uSkCore < 0.0) outgoingLight -= diffuseColor.rgb * smoothstep(0.1, 0.34, min(diffuseColor.g, diffuseColor.b) - diffuseColor.r) * uSkCore * (0.75 + 0.25 * ndv);
    // 4.9.6c – kein blaues Aufleuchten der Haare (nur in der Welt): die kühlen Kanten – Ozean-Gegenkante (#38BDF8, knapp über der Bloom-Schwelle),
    // Himmels-Saum, kühles Gegenlicht und Himmelsspiegelung – zogen dunkles und braunes Haar bei jeder Drehung im Angriff ins Cyan. Zum Rand hin
    // bleibt jeder Kanal nahe am Farbton des Haars selbst (blau gefärbtes Haar darf blau leuchten; die Lichtbänder in der Mitte bleiben unberührt)
    if (skSurf == 5 && uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}) {
      float skLo = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
      vec3 skHue = diffuseColor.rgb / max(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), 0.01);
      vec3 skAllow = (skHue * 0.85 + 0.15) * skLo * 1.08 + 0.01;
      outgoingLight = mix(outgoingLight, min(outgoingLight, skAllow), smoothstep(0.3, 0.75, 1.0 - ndv));
    }
  }
`;

const RIM_SPEC_GLSL = /* glsl */ `
  {
    // 4.94A – Schulter für beleuchtete Flächen (RENDER_LOOK.litShoulder): heller Sand, Kreide, Segel und weiße Kleidung bleiben unter der
    // Bloom-Schwelle und behalten Zeichnung; Leuchten (Emissive) und die Glanzlichter der Lichter bleiben unberührt und kommen danach dazu.
    {
      vec3 skLit0 = outgoingLight - totalEmissiveRadiance;
      float skL0 = dot(skLit0, vec3(0.2126, 0.7152, 0.0722));
      if (skL0 > ${LIT_KNEE}) { float skX = skL0 - ${LIT_KNEE}; skLit0 *= (${LIT_KNEE} + skX / (1.0 + skX * ${LIT_SHOULDER})) / skL0; }
      #ifdef SK_CHAR
        // Block C2: alle Glanzpunkte im Auge zusammen bleiben unter Weiß (kein Überstrahlen, kein Bloom)
        if (skSurf == 1 && skEyeK > 0.5) skSpecAcc = min(skSpecAcc, vec3(0.9));
      #endif
      outgoingLight = skLit0 + totalEmissiveRadiance + skSpecAcc;
    }
    float skRough = uRough * skRoughK;
    float skMetal = uMetal;
    #ifdef SK_ROUGHMAP
      skRough *= texture2D(uRoughMap, SK_PBR_UV).g;
    #endif
    #ifdef SK_METALMAP
      skMetal *= texture2D(uMetalMap, SK_PBR_UV).b;
    #endif
    // 4.9.5: Faktor × Karte darf 1 übersteigen (matte Hero-Stoffe) – für Spiegelung und Fresnel auf 1 begrenzen
    skRough = min(skRough, 1.0);
    #if defined(SK_CHAR) && defined(SK_MICRO)
      // Block C1: gleiche Bereiche wie im Lichtmodell (skRoughL/skMetalL)
      skMetal = skMetalHero(skMetal) * skMetalK;
      skRough = skRoughHero(skRough, skMetal);
    #endif
    // Nässe: Wasserfilm macht die Fläche glatt (Rauheit sinkt), die Pfütze spiegelt wie ein Spiegel (Spiegelanteil steigt);
    // nasse Stoffe, Holz und Erde werden dunkler und satter
    skRough = mix(skRough, 0.06, max(skWetK * 0.8, skPud));
    skMetal = mix(skMetal, max(skMetal, 0.3), skPud);
    outgoingLight *= 1.0 - skWetK * 0.26 * (1.0 - skMetal);
    // Anime-Schatten: Schattenseiten kühl einfärben statt nur abdunkeln
    float skLum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
    float skBase = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) + 0.001;
    float skShade = 1.0 - smoothstep(0.5, 0.95, skLum / skBase);
    #ifdef SK_CHAR
      // 4.9.5b: realistische Figuren nur leicht kühl in den Schatten
      outgoingLight = mix(outgoingLight, outgoingLight * uShadowTint, skShade * 0.75 * (1.0 - 0.6 * uSkReal));
    #else
      outgoingLight = mix(outgoingLight, outgoingLight * uShadowTint, skShade * 0.75);
    #endif
    vec3 viewDir = normalize(vViewPosition);
    float ndv = clamp(dot(normal, viewDir), 0.0, 1.0);
    #ifdef SK_MICRO
      // Glanz und Spiegelung folgen dem Feinrelief (die Beleuchtung hat es schon in der Normale)
      vec3 skN2 = skMicroN;
    #else
      vec3 skN2 = normal;
    #endif
    #ifdef SK_CHAR
      // Figuren: das Randlicht kommt weiter unten aus dem Himmel
      float rim = 0.0;
    #else
      float rim = smoothstep(0.58, 0.74, 1.0 - ndv) * uRimStrength * uRimAmount;
    #endif
    #if NUM_DIR_LIGHTS > 0
      vec3 L = directionalLights[0].direction;
      // Randlicht vor allem auf der Seite, die vom Licht abgewandt zur Kamera zeigt
      rim *= 0.55 + 0.45 * clamp(dot(-viewDir, L) * 0.5 + 0.5, 0.0, 1.0);
      // Der Glanz der Sonne kommt jetzt aus dem PBR-Lichtmodell (RE_Direct_Toon: GGX mit Rauheit und Metall), nicht mehr
      // aus einem harten Glanzfleck. Hier bleibt nur der nasse Glanz (WET_POST).
      float skRimSun = clamp(dot(normal, L) * 0.7 + 0.4, 0.0, 1.0);
    #else
      float skRimSun = 0.5;
    #endif
    #ifdef SK_CHAR
      outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.35) * uRimColor * rim;
    #else
      // 4.94A – zweifarbiges Kantenlicht der Welt (Schiffsrümpfe, Masten, Bauten, Kanonen): warme Sonnen-/Mondkante auf der Lichtseite, kühle
      // Ozean-Gegenkante auf Flächen, die vom Licht weg und nach unten zum Wasser zeigen. Gleiche Stärke-Regler wie bisher (uRimAmount je Material).
      {
        float skDown = clamp(0.55 - normalize((vec4(normal, 0.0) * viewMatrix).xyz).y * 0.6, 0.0, 1.0);
        vec3 skRimC = mix(uRimColor, uRimWarm, 0.6) * skRimSun + uRimCool * (1.0 - skRimSun) * skDown * 0.7;
        outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.35) * skRimC * rim * mix(1.0, uRimIntensity, 0.8);
      }
    #endif
    #ifdef SK_ENV
    if (uSkEnvK > 0.01) {
      // Bildbasierte Spiegelung (IBL): Himmel, Sonne und Abendrot aus der vorgefilterten Umgebungskarte
      vec3 rW = inverseTransformDirection(reflect(-viewDir, skN2), viewMatrix);
      vec3 envC = uEnvOn > 0.5 ? textureCubeUV(uSkEnv, rW, skRough).rgb : mix(uEnvLow, uEnvHigh, clamp(rW.y * 0.5 + 0.5, 0.0, 1.0));
      float fres = pow(1.0 - ndv, 5.0);
      vec3 F0 = mix(vec3(0.04), diffuseColor.rgb, skMetal);
      vec3 F = F0 + (vec3(1.0) - F0) * fres * (1.0 - skRough * 0.8);
      #ifdef SK_CHAR
        // 4.9.5b: Haar streut zwischen den Fasern – kaum Spiegelung am Rand (sonst weiße Streifen an jeder Strähnen-Kante)
        if (skSurf == 5) F *= 1.0 - 0.7 * uSkReal;
        // 4.9.5b: matte Haut spiegelt am Rand nur einen Hauch – die volle Fresnel-Spiegelung zog an jeder streifend gesehenen Rundung
        // (Kieferunterseite vom Ohr bis zum Kinn, Nasenflügel, Halsansatz) eine hellgraue Linie
        // Block C1: die Hornhaut spiegelt voll (feuchter Schimmer, Fenster der Umgebung); Verdeckung dämpft die Spiegelung im Gesicht
        if (skSurf == 1) F *= (1.0 - 0.75 * uSkReal * (1.0 - skEyeK)) * mix(1.0, skFaceAO, 0.8);
        // Block C2 – Hornhaut: begrenzte Spiegelung (kein weißer Streifwinkel-Rand im Profil, kein ausgebranntes Auge im Gegenlicht); Brauen und
        // Wimpern verdecken den Himmel über dem Auge
        if (skSurf == 1 && skEyeK > 0.5) { F = min(F, vec3(0.13)) * (1.0 - 0.7 * smoothstep(0.1, 0.7, rW.y)); envC = min(envC, vec3(1.4)); }
        // realistisch: was nach unten spiegelt, sieht den eigenen Körper und den Boden, nicht den hellen Himmel der Umgebungskarte
        F *= 1.0 - uSkReal * (1.0 - smoothstep(-0.55, 0.12, rW.y)) * (skMetal > 0.5 ? 0.5 : 0.8);
        // 4.9.5b: Stärke der Spiegelung je Material (1 = voll; gebackene Frisuren 0,4); 4.9.6b: im Tageslicht der Welt auf Stoff, Leder und Haut
        // gedämpft (uHeroWorld.z) – Metall behält seine Spiegelung (seine Farbe kommt aus ihr)
        F *= uSkEnvK * mix(uHeroWorld.z, 1.0, skMetal);
      #endif
      // Metall: die Farbe kommt aus der Spiegelung, die matte Grundfarbe tritt zurück
      outgoingLight = outgoingLight * (1.0 - skMetal * 0.6875 * skMetalDim) + envC * F * uEnvI;
    }
    #endif
    #ifdef SK_CHAR
${CHAR_GLSL}
    #endif
    #ifdef SK_FX
      // Treffer: Fresnel-Randlicht leuchtet kurz auf (Kanten zur Kamera hin hell, Mitte bleibt lesbar)
      float skFres = pow(1.0 - ndv, 3.0);
      outgoingLight += uHitCol * (skFres * 2.4 + 0.1) * max(uHit, 0.0);
      // Auflösen: glühender Rand an der Schwelle
      if (uDissolve > 0.0) {
        float skEdge = 1.0 - smoothstep(0.0, 0.07, skFxNoise() - uDissolve);
        outgoingLight = mix(outgoingLight, uDissolveCol * 3.0, skEdge);
      }
    #endif
  }
`;

/** Rauschfunktionen und Oberflächen für Sand, Gras und Fels (Weltkoordinaten, mit Entfernung weich ausgeblendet) */
const DETAIL_GLSL = /* glsl */ `
  float skdH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float skdN(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(skdH(i), skdH(i + vec2(1.0, 0.0)), f.x), mix(skdH(i + vec2(0.0, 1.0)), skdH(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float skdF(vec2 p) { return skdN(p) * 0.5 + skdN(p * 2.03) * 0.3 + skdN(p * 4.1) * 0.2; }
  // Anti-Flimmern: ein Muster mit der Periode T (Meter) blendet nach der Pixelgröße fp (Meter je Pixel, aus Ansichts-Koordinaten) aus.
  // Ab etwa 8 Pixeln je Periode beginnt es zu verschwinden, ab etwa 3 Pixeln ist es weg (dann würde es kriseln und glitzern).
  // Gilt zusätzlich zu den Abstands-Ausblendungen: dort sieht ein flacher Blickwinkel die Fläche viel gröber, als die Entfernung sagt.
  float skFade(float T, float fp) { return 1.0 - smoothstep(T * 0.125, T * 0.34, fp); }
  // Phase großer Koordinaten ohne Stufen: A = Kameraanteil (groß, je Pixel gleich), r = Rest (klein, genau). Liefert Zellnummer und Anteil darin.
  void skPhase(float A, float r, float period, float off, out float cellI, out float fr) {
    float b = A / period + off; float bi = floor(b);
    float t = (b - bi) + r / period; float ti = floor(t);
    cellI = bi + ti; fr = t - ti;
  }
`;
/** Dichter Tropenboden über 4,5 m: dunkle Walderde mit Moosflecken über der Farbe `c` (`p` = Weltlage). Sand-Muster und Sand-Rand der Wiesendecke nutzen dieselbe Rechnung */
const soilGlsl = (c: string, p: string, k = '1.0', after = ''): string => `{
      float skSoil = smoothstep(${f2(TERRAIN_BANDS.beach - 0.2)}, ${f2(TERRAIN_BANDS.beach + 1.3)}, vSkWorld.y + (skdF(${p} * 0.09 + 13.0) - 0.5) * 1.6) * ${k};
      if (skSoil > 0.003) {
        float skMossN = smoothstep(0.42, 0.72, skdF(${p} * 0.21 + 31.0));
        vec3 skEarth = mix(vec3(0.23, 0.17, 0.11), mix(vec3(0.165, 0.145, 0.085), vec3(0.15, 0.26, 0.1), skQ), skMossN);
        skEarth *= 0.82 + 0.36 * skdN(${p} * 3.1 + 9.0);
        ${c} = mix(${c}, skEarth * (0.7 + 0.5 * dot(${c}, vec3(0.333))), skSoil * 0.78);
        ${after}
      }
    }`;
const DETAIL_FRAG: Record<DetailKind, string> = {
  sand: /* glsl */ `{
    vec2 p = vSkWorld.xz;
    float camD = distance(vSkWorld, cameraPosition);
    float skFp = min(max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), 2.0);
    float nearK = 1.0 - smoothstep(25.0, 90.0, camD);
    // feines Korn aus weichem Rauschen (keine Pixelquadrate aus der Nähe)
    // skQ = 0: Inselboden mit Nahkachel – das feine Korn kommt aus der Aufnahme (gerechnetes Korn verlor weit vom Ursprung die Rechengenauigkeit und
    // wurde zu Würmern), ebenso Windrippel und Dünen: im Zwei-Meter-Takt standen sie als Zebrastreifen auf Sand und Erde
    float fineK = (1.0 - smoothstep(8.0, 40.0, camD)) * skFade(0.03, skFp) * skQ;
    float grain = (skdN(p * 34.0) - 0.5) * 0.2 * fineK + (skdN(p * 11.0) - 0.5) * 0.12 * nearK * skFade(0.09, skFp) + (skdN(p * 5.0) - 0.5) * 0.14 * (1.0 - smoothstep(60.0, 160.0, camD)) * skFade(0.2, skFp);
    // 4.9.6e-1b: Windrippel ohne Parallel-Streifen – Phase großräumig verbogen (Domänen-Verzerrung, ~25 m), Stärke fleckig (Rippelfelder
    // wechseln mit glattem Sand), damit die Lagune aus der Höhe kein Linienraster zeigt
    float rip = sin((p.x * 0.8 + p.y * 0.35) * 3.2 + skdF(p * 0.045 + 7.0) * 26.0 + skdN(p * 0.6) * 4.0) * 0.5 + 0.5;
    float macro = skdF(p * 0.04) - 0.5;
    float ripMask = smoothstep(0.38, 0.72, skdF(p * 0.06 + 23.0));
    float ripK = mix(0.5, smoothstep(0.25, 0.75, rip), ripMask * skQ);
    diffuseColor.rgb *= 1.0 + grain + (ripK - 0.5) * 0.16 * (1.0 - smoothstep(50.0, 140.0, camD)) + macro * 0.26;
    // Farbspiel: helle, trockene Flächen gegen goldbraune Senken
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.94, 0.8), smoothstep(0.45, 0.8, skdF(p * 0.07 + 3.1)) * (0.25 + 0.35 * skQ));
    // 4.94A – vier Höhenschichten des Inselbodens (Höhe über der ruhigen Wasserlinie, siehe data/terrainLook.ts):
    // (1) Nasse Gezeitenzone 0 – 1,4 m: dunkler, spiegelnder Ufersand (Rauheit ~0,18). Die Nassgrenze atmet mit den auflaufenden Wellen
    //     (sanfte Benetzung), dicht an der Wasserlinie tanzt das Licht der Kaustiken über den Sand.
    float skWash = sin(uSkWetTime * 0.75 + skdN(p * 0.13) * 6.2831) * 0.16 + (skdN(p * 0.6 + 2.0) - 0.5) * 0.22;
    float wet = 1.0 - smoothstep(${f2(TERRAIN_BANDS.tidal - 0.5)}, ${f2(TERRAIN_BANDS.tidal + 0.12)}, vSkWorld.y + skWash);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.58, 0.46), wet * 0.92);
    // 6.0: dunkler Basalt- und Aschesand saugt das Wasser auf – ohne die Dämpfung spiegelte sein schwarzer Saum den Himmel als blaues Lackband (heller Sand unverändert)
    skShoreWet = wet * 0.95 * mix(0.32, 1.0, smoothstep(0.06, 0.36, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))));
    skRoughK *= mix(${f3(TERRAIN_ROUGH.beach / 0.85)}, ${f3(TERRAIN_ROUGH.tidal / 0.85)}, wet);
    if (uCausticsStrength > 0.01 && vSkWorld.y < 0.55) {
      // weiche Lichtflecken dicht an der Wasserlinie (breit und ruhig: ein Widerschein, kein Liniennetz auf trockenem Sand)
      vec2 skCq = p * 0.7;
      vec2 skCt = vec2(sin(uSkWetTime * 0.3), cos(uSkWetTime * 0.25)) * 2.0;
      float skCn = abs(skdN(skCq + skCt) - skdN(skCq * 1.73 - skCt * 0.8));
      float skCa = pow(max(1.0 - clamp(skCn * 2.2, 0.0, 1.0), 1e-4), 4.0);
      diffuseColor.rgb += vec3(0.5, 0.62, 0.56) * skCa * uCausticsStrength * (1.0 - smoothstep(0.05, 0.55, vSkWorld.y)) * (1.0 - smoothstep(40.0, 130.0, camD)) * 0.34;
    }
    // (2) Sonnengebleichter Karibikstrand 1,4 – 4,5 m: heller Korallensand, feine Körnung (Rauheit ~0,82)
    float skBleach = smoothstep(${f2(TERRAIN_BANDS.tidal)}, ${f2(TERRAIN_BANDS.tidal + 0.9)}, vSkWorld.y) * (1.0 - smoothstep(${f2(TERRAIN_BANDS.beach - 0.5)}, ${f2(TERRAIN_BANDS.beach + 0.6)}, vSkWorld.y));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.02, 1.0, 0.955), skBleach * 0.8);
    diffuseColor.rgb *= 1.0 + (skdN(p * 58.0) - 0.5) * 0.1 * skBleach * fineK;
    // (3) Dichter Tropenboden über 4,5 m: wo keine Wiese liegt, ist der Grund dunkle Walderde mit Moosflecken (flache Stellen)
    ${soilGlsl('diffuseColor.rgb', 'p', '1.0', 'skRoughK *= mix(1.0, 1.08, skSoil);')}
    // 6.0 – Inselboden landeinwärts: dunkle, humose Krume, trockener heller Lehm und Trittspuren wechseln im Maßstab von Schritten (vorher eine einzige
    // ockerfarbene Fläche von der Figur bis zum Hügel); der Strand bleibt heller Sand mit leichtem Spiel
    if (skQ < 0.5) {
      float skLa = mix(0.22, 1.0, smoothstep(1.7, 3.2, vSkWorld.y)), skKr = smoothstep(0.42, 0.68, skdF(p * 0.19 + 27.0)), skLe = smoothstep(0.46, 0.72, skdF(p * 0.083 + 71.0)) * (1.0 - skKr);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.56, 0.52), skKr * 0.8 * skLa) * mix(vec3(1.0), vec3(1.2, 1.18, 1.14), skLe * skLa) * (1.0 + (skdF(p * 0.85 + 15.0) - 0.5) * 0.34 * skLa);
    }
    // Dünen: flache Wellen im Maßstab von Metern, Kämme heller, Mulden warm und dunkel (gibt der Fläche Tiefe, auch aus der Ferne)
    float dn = skdF(p * 0.11 + 17.0);
    float duneBand = sin((p.x * 0.7 + p.y * 0.45) * 0.55 + dn * 6.0 + skdF(p * 0.018 + 5.0) * 16.0) * 0.5 + 0.5;
    duneBand = mix(0.5, duneBand, smoothstep(0.3, 0.7, skdF(p * 0.03 + 61.0)) * skQ);
    diffuseColor.rgb *= 0.93 + duneBand * 0.14;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.9, 0.78), smoothstep(0.5, 0.85, skdF(p * 0.23 + 41.0)) * (0.2 + 0.25 * skQ));
    // Spülsaum: dunkle Linie aus Tang und Treibgut am Flutrand, dahinter feuchter Glanz
    float tideY = vSkWorld.y - (0.78 + (skdN(p * 0.35) - 0.5) * 0.28);
    float wrack = (1.0 - smoothstep(0.0, 0.07, abs(tideY))) * (0.35 + 0.65 * smoothstep(0.35, 0.8, skdN(p * 2.4 + 6.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.17, 0.11), wrack * 0.7 * (1.0 - smoothstep(60.0, 160.0, camD)));
    // Muschelsplitter / helle Körner
    float peb = smoothstep(0.86, 0.93, skdN(p * 13.0 + 5.7)) * skFade(0.077, skFp) * skQ;
    diffuseColor.rgb += peb * 0.1 * nearK;
    // Kiesel und dunkle Treibgutkörner, Rippelkämme etwas heller: mehr Tiefe im Nahbereich
    float dark = smoothstep(0.9, 0.96, skdN(p * 21.0 + 1.3)) * skFade(0.048, skFp) * skQ;
    diffuseColor.rgb *= 1.0 - dark * 0.22 * nearK;
    diffuseColor.rgb *= 0.92 + ripK * 0.14 * (1.0 - smoothstep(30.0, 110.0, camD));
    // Relief fürs Licht: Windrippel, Korn und Kiesel
    skDetH = ripK * 0.8 + (skdN(p * 34.0) - 0.5) * 0.5 * fineK + peb * 0.9 + dark * 0.5;
    skDetA = 0.05 * (1.0 - smoothstep(10.0, 52.0, camD));
  }`,
  grass: /* glsl */ `{
    vec2 p = vSkWorld.xz;
    float camD = distance(vSkWorld, cameraPosition);
    float nearK = 1.0 - smoothstep(20.0, 70.0, camD);
    float macro = skdF(p * 0.035);
    vec3 dry = diffuseColor.rgb * vec3(1.45, 1.28, 0.7);
    vec3 lush = diffuseColor.rgb * vec3(0.72, 0.92, 0.72);
    diffuseColor.rgb = mix(lush, dry, smoothstep(0.35, 0.75, macro));
    // Großflächige Abwechslung (aus der Ferne sichtbar): Wiesenflecken, dunkler Waldboden mit kühlem Grün, Wildblumeninseln
    float patchN = skdF(p * 0.018 + 11.0);
    diffuseColor.rgb *= 1.0 + (patchN - 0.5) * 0.55;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.74, 0.84, 0.7), smoothstep(0.55, 0.8, skdF(p * 0.03 + 5.0)) * 0.75);
    float meadowK = smoothstep(0.6, 0.78, skdF(p * 0.05 + 21.0));
    float skFp = min(max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), 2.0);
    float flK = step(0.93, skdN(p * 15.0 + 3.0)) * meadowK * skFade(0.067, skFp) * mix(smoothstep(24.0, 50.0, camD), 1.0, skQ);
    vec3 flC = mix(vec3(0.96, 0.86, 0.34), vec3(0.88, 0.42, 0.56), step(0.5, skdN(p * 3.1 + 7.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb, flC, flK * 0.85 * (1.0 - smoothstep(70.0, 220.0, camD)));
    float mid = skdN(p * 0.45) - 0.5;
    // 6.0: das Korn der Wiese hat keine Richtung mehr. Vorher waren die Halme Rauschen, das 4 : 1 bis 5 : 1 immer entlang derselben Weltachse gestreckt war,
    // als Farbe UND als Relief: am Boden lange, parallele Schlieren. Halme zeigt jetzt die Nahkachel aus Aufnahmen (NEAR_GLSL)
    float bl = mix(0.5, skdN(p * 27.0 + 3.3), skFade(0.037, skFp));
    float tuft = -smoothstep(0.75, 0.95, skdN(p * 3.1 + 9.1)) * 0.6 * nearK;
    diffuseColor.rgb *= 1.0 + mid * 0.24 + (bl - 0.5) * 0.3 * nearK * skQ + (skdN(p * 6.0) - 0.5) * 0.18 * (1.0 - smoothstep(40.0, 130.0, camD)) * skFade(0.17, skFp) + tuft * 0.18;
    float dirt = smoothstep(0.78, 0.86, skdN(p * 0.09 + 7.3));
    // Erdflecken nie heller als der Boden drumherum (auf Asche und Schlundgras leuchteten sie wie Sandinseln)
    // und nur auf grünem Gras erdbraun: auf Asche, Moos und Schlundgras ist die kahle Stelle ein dunklerer Ton des Bodens
    float skDirtK = clamp(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) / 0.17, 0.3, 1.0);
    float skGreen = clamp((diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * 9.0, 0.0, 1.0);
    vec3 skDirt = mix(diffuseColor.rgb * vec3(0.72, 0.66, 0.6), vec3(0.42, 0.33, 0.22) * skDirtK, skGreen);
    diffuseColor.rgb = mix(diffuseColor.rgb, skDirt * mix(1.0, 0.88 + skdN(p * 16.0) * 0.24, skFade(0.06, skFp)), dirt * mix(0.28, 0.7, skQ));
    // Klee- und Blütentupfer, dunkle Rillen zwischen den Büscheln, feine Lichtkanten: Tiefe wie bei den Pflanzen darüber
    float clover = smoothstep(0.62, 0.9, skdN(p * 4.2 + 2.2)) * nearK * skFade(0.24, skFp);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 1.12, 0.8), clover * 0.5);
    float gap = smoothstep(0.7, 0.15, skdN(vec2(p.x * 6.0, p.y * 6.0) + 4.0)) * nearK * skFade(0.17, skFp);
    diffuseColor.rgb *= 1.0 - gap * 0.12;
    skDetH = bl * 0.9 * skQ + tuft * 0.5;
    skDetA = 0.045 * (1.0 - smoothstep(8.0, 36.0, camD));
  }`,
  grassCap: '', // unten aus grass + Randcode zusammengesetzt
  rock: /* glsl */ `{
    vec3 w = vSkWorld;
    float camD = distance(w, cameraPosition);
    float skFp = min(max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), 2.0);
    float strata = sin(w.y * 3.1 + skdN(w.xz * 0.3) * 3.0) * 0.5 + 0.5;
    float speck = (skdN((w.xz + w.y) * 16.0) - 0.5) * 0.16 * (1.0 - smoothstep(20.0, 70.0, camD)) * skFade(0.06, skFp);
    diffuseColor.rgb *= 0.9 + strata * 0.16 + speck + (skdF(w.xz * 0.2 + w.y * 0.1) - 0.5) * 0.18;
    // Risse und Schichtkanten: dunkle Fugen, die im Licht Tiefe geben (dünne Linien: nach der Pixelgröße ausgeblendet, sonst flimmern sie)
    float cr = (1.0 - smoothstep(0.0, 0.035, abs(skdN((w.xz + w.y * 0.7) * 2.6) - 0.5))) * skFade(0.04, skFp);
    diffuseColor.rgb *= 1.0 - cr * 0.28 * (1.0 - smoothstep(20.0, 80.0, camD));
    skDetH = strata * 0.6 + (skdN((w.xz + w.y) * 9.0) - 0.5) * 0.7 * skFade(0.11, skFp) - cr * 0.8;
    skDetA = 0.07 * (1.0 - smoothstep(14.0, 70.0, camD));
  }`,
  stone: /* glsl */ `{
    // Mauerwerk: Quader im Läuferverband, Mörtelfugen, Moos auf Oberseiten und in feuchten Flecken.
    // Alles Feine blendet nach der Pixelgröße aus (fp = Meter je Pixel): so flimmert und kritzelt nichts mehr.
    // Fläche und Pixelgröße aus Ansichts-Koordinaten (klein und genau): aus Weltkoordinaten mit Beträgen bis 3000 m rauschte die Normale je Pixel
    #ifdef FLAT_SHADED
    vec3 wn = normalize(normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))) * mat3(viewMatrix));
    #else
    // Eckpunkt-Normale (exakt, rauschfrei): aus den Ableitungen schwankte die Richtung je Pixel, und bei Koordinaten um 3000 m wurde daraus Gekritzel
    vec3 wn = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    #endif
    float fpx = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)));
    // Rahmen aus der auf 1/4096 gerundeten Normale: je Fläche exakt gleich (die Interpolation schwankt um 1e-7, mal 3000 m wären das Millimeter-Rauschen)
    vec3 wq = normalize(floor(wn * 4096.0 + 0.5) / 4096.0);
    vec3 t3 = vec3(-wq.z, 0.0, wq.x); float tl = length(t3); t3 = tl > 0.05 ? t3 / tl : vec3(1.0, 0.0, 0.0);
    vec3 s3 = cross(wq, t3);
    // Koordinaten getrennt: Kameraanteil (groß, je Wand gleich) und Rest relativ zur Kamera (klein, genau) – so bleiben die Fugen auch bei 3000 m scharf
    vec3 skRel = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
    float uA = dot(cameraPosition, t3), vA = dot(cameraPosition, s3);
    float u = uA + dot(skRel, t3), v = vA + dot(skRel, s3);
    float camD = distance(vSkWorld, cameraPosition);
    float fp = min(fpx, 0.6);
    float lod = 1.0 - smoothstep(0.010, 0.05, fp);
    float row, rowF; skPhase(vA, dot(skRel, s3), 0.34, 0.0, row, rowF);
    float rowOff = skdH(vec2(row, 3.7)) * 4.0 + mod(row, 2.0) * 0.5;
    float cellX, fx; skPhase(uA, dot(skRel, t3), 0.62, rowOff, cellX, fx);
    vec2 cell = vec2(cellX, row);
    vec2 f = vec2(fx, rowF);
    float ed = min(min(f.x, 1.0 - f.x) * 0.62, min(f.y, 1.0 - f.y) * 0.34);
    float aa = fp * 0.9 + 0.004;
    float mortar = (1.0 - smoothstep(0.014 - aa, 0.034 + aa, ed)) * lod;
    float rnd = skdH(cell + 11.0);
    float fadeD = lod;
    // Quader leicht verschieden hell, Verwitterung in großen Flecken
    float weather = skdF(vec2(u, v) * 0.7 + 3.0) - 0.5;
    diffuseColor.rgb *= 1.08 + mix(0.0, (rnd - 0.5) * 0.3, lod) + weather * 0.22 + (skdN(vec2(u, v) * 5.0) - 0.5) * 0.1 * lod;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.5, 0.47), mortar);
    // Kantenabrundung der Quader: helle Oberkante, dunkle Unterkante
    float bevel = (smoothstep(0.0, 0.1, f.y) - smoothstep(0.78, 1.0, f.y)) * lod;
    diffuseColor.rgb *= 1.0 + (f.y > 0.5 ? 0.06 : -0.08) * (1.0 - bevel) * lod;
    float up = clamp(wn.y, 0.0, 1.0);
    float mossN = skdF(vSkWorld.xz * 0.55 + vSkWorld.y * 0.3 + 7.0);
    float moss = smoothstep(0.52, 0.82, mossN + up * 0.3) * 0.55;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.26, 0.4, 0.17) * (0.85 + weather), moss);
    // Relief: weiche Fugenrinne (stetig), keine Zufallsstufen je Quader
    skDetH = -mortar * 0.8 + bevel * 0.12; skDetA = 0.02 * lod;
  }`,
  tile: /* glsl */ `{
    // Dachziegel: überlappende Reihen entlang des Gefälles, gerundete Kanten, versetzt je Reihe; bandbegrenzt nach Pixelgröße
    // Fläche und Pixelgröße aus Ansichts-Koordinaten (klein und genau): aus Weltkoordinaten mit Beträgen bis 3000 m rauschte die Normale je Pixel
    #ifdef FLAT_SHADED
    vec3 wn = normalize(normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))) * mat3(viewMatrix));
    #else
    // Eckpunkt-Normale (exakt, rauschfrei): aus den Ableitungen schwankte die Richtung je Pixel, und bei Koordinaten um 3000 m wurde daraus Gekritzel
    vec3 wn = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    #endif
    float fpx = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)));
    // Rahmen aus der auf 1/4096 gerundeten Normale: je Fläche exakt gleich (die Interpolation schwankt um 1e-7, mal 3000 m wären das Millimeter-Rauschen)
    vec3 wq = normalize(floor(wn * 4096.0 + 0.5) / 4096.0);
    vec3 t3 = vec3(-wq.z, 0.0, wq.x); float tl = length(t3); t3 = tl > 0.05 ? t3 / tl : vec3(1.0, 0.0, 0.0);
    vec3 s3 = cross(wq, t3);
    vec3 skRel = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz;
    float uA = dot(cameraPosition, t3), vA = dot(cameraPosition, s3);
    float u = uA + dot(skRel, t3), v = vA + dot(skRel, s3);
    float camD = distance(vSkWorld, cameraPosition);
    float fp = min(fpx, 0.6);
    float lod = 1.0 - smoothstep(0.012, 0.06, fp);
    float row, cv; skPhase(vA, dot(skRel, s3), 0.3, 0.0, row, cv);
    float cellX, cu; skPhase(uA, dot(skRel, t3), 0.24, mod(row, 2.0) * 0.5, cellX, cu);
    float rnd = skdH(vec2(cellX, row));
    // Ziegelschatten: unten dunkle Überlappung, Seitenfugen
    float aa = fp * 0.8 + 0.01;
    float gapY = smoothstep(0.0, 0.14 + aa, cv);
    float gapX = smoothstep(0.0, 0.07 + aa, min(cu, 1.0 - cu));
    float gap = gapY * gapX;
    float tileTone = 0.84 + mix(0.0, (rnd - 0.5) * 0.4, lod) + (skdF(vec2(u, v) * 0.6) - 0.5) * 0.2;
    diffuseColor.rgb *= tileTone * mix(0.9, 0.7 + 0.3 * gap, lod);
    float moss = smoothstep(0.7, 0.9, skdF(vSkWorld.xz * 0.4 + 2.0)) * 0.4 * clamp(wn.y * 1.5, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.28, 0.12), moss);
    skDetH = (gap - 0.5) * 0.6; skDetA = 0.05 * lod;
  }`,
  plaster: /* glsl */ `{
    // Putz: feine Körnung nur aus der Nähe, große Flecken und Schmutz am Sockel und unter der Traufe
    // Fläche und Pixelgröße aus Ansichts-Koordinaten (klein und genau): aus Weltkoordinaten mit Beträgen bis 3000 m rauschte die Normale je Pixel
    #ifdef FLAT_SHADED
    vec3 wn = normalize(normalize(cross(dFdx(-vViewPosition), dFdy(-vViewPosition))) * mat3(viewMatrix));
    #else
    // Eckpunkt-Normale (exakt, rauschfrei): aus den Ableitungen schwankte die Richtung je Pixel, und bei Koordinaten um 3000 m wurde daraus Gekritzel
    vec3 wn = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    #endif
    float fpx = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)));
    // Rahmen aus der auf 1/4096 gerundeten Normale: je Fläche exakt gleich (die Interpolation schwankt um 1e-7, mal 3000 m wären das Millimeter-Rauschen)
    vec3 wq = normalize(floor(wn * 4096.0 + 0.5) / 4096.0);
    vec3 t3 = vec3(-wq.z, 0.0, wq.x); float tl = length(t3); t3 = tl > 0.05 ? t3 / tl : vec3(1.0, 0.0, 0.0);
    float u = dot(vSkWorld, t3), v = vSkWorld.y;
    float camD = distance(vSkWorld, cameraPosition);
    float fp = min(fpx, 0.6);
    float lod = 1.0 - smoothstep(0.006, 0.03, fp);
    float g = skdN(vec2(u, v) * 18.0) * 0.6 + skdN(vec2(u, v) * 6.0) * 0.4;
    diffuseColor.rgb *= 0.95 + (skdF(vec2(u, v) * 0.8) - 0.5) * 0.2 + (g - 0.5) * 0.08 * lod;
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.76, 0.68), smoothstep(0.55, 0.9, skdN(vec2(u * 0.7, v * 1.6) + 4.0)) * 0.45);
    skDetH = (g - 0.5) * 0.6; skDetA = 0.01 * lod;
  }`,
};

/** 6.0: untere Stofflagen verlieren die Tiefenprüfung gegen Rock und Stiefelschaft (nur die Tiefe rückt nach hinten, das Bild bleibt gleich); negativ = Haut: nur die Beine, Hände und Rumpf bleiben */
const PUSH_GLSL = `#include <project_vertex>
if (uSkPush.x != 0.0) { float skPk = abs(uSkPush.x) * smoothstep(uSkPush.y, uSkPush.y + 0.06, position.y); if (uSkPush.x < 0.0) skPk *= (1.0 - smoothstep(0.24, 0.3, abs(position.x))) * (1.0 - smoothstep(1.06, 1.12, position.y)); if (uSkPush.y > 5.0) skPk = uSkPush.x * smoothstep(0.0, 0.3, dot(normalize(transformedNormal), normalize(mvPosition.xyz))); vec4 skPq = projectionMatrix * vec4(mvPosition.xyz * (1.0 + skPk / max(length(mvPosition.xyz), 0.1)), 1.0); gl_Position.z = skPq.z / skPq.w * gl_Position.w; }`;

/**
 * 6.0: geschlossene Stoffhüllen (Rock mit Futter) zeigen nie eine Rückseite. `push: ONE_SIDED` lässt sie weg: sonst sticht im Schritt die Rückseite
 * des Futters als farbiger Fetzen durch den Stoff. Schalter über `uSkPush.y` (sonst die Höhe, unter 2 m), kein neues Programm.
 */
export const ONE_SIDED: [number, number] = [0, 9];
/** 6.0: Umhänge, Schal und Riemen haben zwei fast aufeinanderliegende Lagen, sind aber nicht überall geschlossen: die abgewandte Lage tritt 18 mm zurück, statt als graue Flecken durchzustechen */
export const LAYERED: [number, number] = [0.018, 6];
const ONE_SIDED_GLSL = '#include <clipping_planes_fragment>\nif (uSkPush.y > 8.0 && !gl_FrontFacing) discard;';

interface PbrPatch { deck: number; rough: number; metal: number; roughMap: Texture | null; metalMap: Texture | null; env: boolean; envOn: boolean; fx?: ToonFxUniforms; reflect: number; puddles: number; ringel: number; trim: boolean; surf: number; char: boolean; eyeUv: [number, number, number, number] | null; hairC: [number, number, number] | null; mask: boolean; forge: ForgeKind | null; forgeScale: number; forgeTex: { tex: Texture; depth: number; rough: number } | null; slope: ForgeKind | null; slopeColor: Color | null; real: number; face: FaceUniforms | null; tint: ClothTintUniforms | null; push: [number, number] | null; relief?: number; cavity?: number; envK?: number; gloss?: number; core?: number }

/** Steile Hänge werden zu Fels (4.4A): Neigung aus der Eckpunkt-Normale, Fels dreiseitig im Inselraum projiziert; nach dem Muster des Bodens eingemischt */
const SLOPE_GLSL = /* glsl */ `
  {
    vec3 skWnS = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    // 4.94A: Klippen ab 38° Neigung (uSkSlopeP.z = 1 − cos 36°, weicher Übergang bis ~41°)
    // 6.0: der Übergang franst je Bildpunkt aus, statt an den Dreieckskanten des Geländes entlangzulaufen
    float skSl = 1.0 - skWnS.y;
    // (die Stärke wächst mit der Neigung: sonst brachen auf sanften Wiesen einzelne kahle Felsflecken durch)
    if (skSl > uSkSlopeP.z - 0.08) skSl += ((skdN(vSkLoc.xz * 1.1 + vSkLoc.y * 0.9) - 0.5) * 0.11 + (skdN(vSkLoc.xz * 3.7 - vSkLoc.y * 2.9 + 9.0) - 0.5) * 0.07 * (1.0 - smoothstep(30.0, 80.0, distance(vSkWorld, cameraPosition)))) * smoothstep(uSkSlopeP.z - 0.08, uSkSlopeP.z + 0.02, skSl);
    float skSteep = smoothstep(uSkSlopeP.z, uSkSlopeP.z + mix(0.2, ${f3(TERRAIN_SLOPE.span)}, skQ), skSl);
    // 6.0: die Halm- und Rippelmuster liegen in der Waagerechten; an Hängen zögen sie sich zu Wülsten in die Länge
    skDetA *= smoothstep(0.82, 0.975, skWnS.y);
    if (skSteep > 0.002) {
      // Inseln (skQ = 0): schmale Übergänge zwischen den Projektionen, sonst verschmiert ein 45°-Hang zu Falten
      vec3 w = abs(skWnS); w = w * w; w = w * w; w *= mix(w, vec3(1.0), skQ); w /= (w.x + w.y + w.z + 1e-5);
      vec3 q = vSkLoc * uSkSlopeP.x;
      vec4 rx = texture2D(uSkRock, q.zy), ry = texture2D(uSkRock, q.xz), rz = texture2D(uSkRock, q.xy);
      vec4 r = rx * w.x + ry * w.y + rz * w.z;
      // 6.0: zweite Lage, gut doppelt so groß und schräg gestellt; ein Rauschfeld entscheidet, welche Lage vorn liegt – kein Fugenraster, keine Kachel
      vec3 qb = vec3(q.x * 0.79 - q.z * 0.61, q.y + q.x * 0.21, q.x * 0.61 + q.z * 0.79) * 0.44 + 0.37;
      vec4 bx = texture2D(uSkRock, qb.zy), by = texture2D(uSkRock, qb.xz), bz = texture2D(uSkRock, qb.xy);
      vec4 rb = bx * w.x + by * w.y + bz * w.z;
      // Aufnahmen echter Felswände (tools/islands600/hangfels.mjs): Blaukanal = Sockel 0,1 + Tiefe der Klüfte, Grün und Deckkraft = Gefälle des
      // Reliefs (±1,25) statt Rauheit und Höhe – eine 8-Bit-Höhe zerfiel aus der Nähe in Höhenlinien. Gerechnete Felssätze haben im Blaukanal 0
      float skHang = smoothstep(0.02, 0.08, r.b);
      float skMixF = skdF(vSkLoc.xz * 0.11 + vSkLoc.y * 0.17 + 41.0);
      if (skHang > 0.0) {
        vec2 a = (rx.ga - 0.5) * 2.5 * w.x, b = (ry.ga - 0.5) * 2.5 * w.y, c = (rz.ga - 0.5) * 2.5 * w.z;
        vec3 g0 = vec3(b.x + c.x, a.y + c.y, a.x + b.y);
        a = (bx.ga - 0.5) * 2.5 * w.x; b = (by.ga - 0.5) * 2.5 * w.y; c = (bz.ga - 0.5) * 2.5 * w.z;
        vec3 g1 = vec3(b.x + c.x, a.y + c.y, a.x + b.y);
        // zweite Lage zurück in den Inselraum drehen (Transponierte der Drehung oben)
        g1 = vec3(0.79 * g1.x + 0.21 * g1.y + 0.61 * g1.z, g1.y, 0.79 * g1.z - 0.61 * g1.x);
        skRockG = mix(g0 + g1 * 0.6, g1 + g0 * 0.45, smoothstep(0.36, 0.64, skMixF + (rb.r - r.r) * 0.35)) * uSkSlopeP.y * 3.0;
        r.g = mix(r.g, 0.95 - 0.12 * r.r, skHang); rb.g = r.g; r.a = mix(r.a, r.r, skHang); rb.a = mix(rb.a, rb.r, skHang);
      }
      float skMixB = smoothstep(0.36, 0.64, skMixF + (rb.a - r.a) * 0.35);
      if (skHang > 0.5) {
        // 6.0: aus der Nähe eine dritte Lage derselben Aufnahme, 2,9-mal kleiner (rund 300 Bildpunkte je Meter): Bruchkanten und Splitter statt weicher Falten
        float skCn = (1.0 - skQ) * (1.0 - smoothstep(13.0, 32.0, distance(vSkWorld, cameraPosition)));
        if (skCn > 0.01) {
          vec3 qn = vec3(q.x * 0.87 + q.z * 0.49, q.y, q.z * 0.87 - q.x * 0.49) * 2.9 + 0.13;
          vec4 nx = texture2D(uSkRock, qn.zy), ny = texture2D(uSkRock, qn.xz), nz = texture2D(uSkRock, qn.xy), rn = nx * w.x + ny * w.y + nz * w.z;
          vec2 a = (nx.ga - 0.5) * w.x, b = (ny.ga - 0.5) * w.y, c = (nz.ga - 0.5) * w.z;
          skRockG += vec3(b.x + c.x, a.y + c.y, a.x + b.y) * 2.5 * uSkSlopeP.y * 1.9 * skCn;
          float skCl = mix(1.0, (0.42 + 1.15 * rn.r) * (1.0 - 0.5 * smoothstep(0.25, 0.75, (rn.b - 0.1) / 0.9)), skCn);
          r.r *= skCl; rb.r *= skCl;
        }
        // Der Boden füllt die Klüfte bis zu einer Tiefe, die mit der Neigung sinkt: flache Hänge zeigen einzelne Blöcke im Gras, Wände den ganzen Fels
        float skDp = (mix(r.b, rb.b, skMixB) - 0.1) / 0.9, skL = mix(r.r * (0.8 + 0.4 * rb.r), rb.r * (0.8 + 0.4 * r.r), skMixB), skE = skSteep * 1.2 - skDp;
        // (auf der Wiese erst ab deutlicher Neigung: einzelne flache Blöcke lasen sich als kahle Flecken)
        if (uSkDet == 2 && skQ < 0.5) skE -= 0.4 * (1.0 - smoothstep(0.2, 0.55, skSteep));
        skRockK = smoothstep(0.0, 0.14, skE);
        float skGr = smoothstep(0.1, 0.24, dot(uSkSlopeC, vec3(0.333))) * smoothstep(2.0, 5.0, vSkWorld.y);
        // im Grund der Klüfte Humus und niedriges Grün, am Fuß der Blöcke ein Schattensaum
        // (beides wächst mit der Neigung: ohne die Rampe lagen auf fast ebenen Wegen scharf begrenzte olivgrüne Folien)
        float skRp = smoothstep(0.02, 0.4, skSteep);
        if (uSkDet == 1) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.165, 0.07), 0.7 * skGr * skRp);
        diffuseColor.rgb *= 1.0 - 0.45 * smoothstep(-0.3, 0.02, skE) * mix(skRp, 1.0, skQ);
        vec3 rc = uSkSlopeC * mix(vec3(1.12, 0.95, 0.76), vec3(1.02, 0.985, 0.94), smoothstep(0.1, 0.6, skL)) * (0.17 + 1.1 * skL) * (0.72 + 0.5 * skdF(vSkLoc.xz * 0.05 + vSkLoc.y * 0.04));
        // Regenfahnen laufen die Wand hinab, auf Absätzen und in tiefen Fugen sitzt Moos
        rc *= 1.0 - 0.22 * smoothstep(0.55, 0.9, skdN(vec2(dot(vSkLoc.xz, vec2(0.71, 0.7)) * 1.9, vSkLoc.y * 0.22))) * (1.0 - w.y);
        rc = mix(rc, vec3(0.13, 0.15, 0.055) * (0.4 + 1.2 * skL), skGr * 0.75 * smoothstep(0.5, 0.95, skDp * 0.6 + 0.55 * skdF(vSkLoc.xz * 0.3 + vSkLoc.y * 0.21 + 5.0)));
        diffuseColor.rgb = mix(diffuseColor.rgb, rc, skRockK);
        skRockG *= 0.25 + 0.75 * skRockK;
        skDetA *= 1.0 - skRockK; skRoughK *= mix(1.0, 1.1 - 0.14 * skL, skRockK); skShoreWet *= 1.0 - skRockK;
      } else {
      // Gesteinsbänke: waagerechte Schichten mit wechselnder Dicke, die sich leicht wellen
      float skStr = skdN(vec2(vSkLoc.y * 0.85 + skdF(vSkLoc.xz * 0.06) * 3.0, dot(vSkLoc.xz, vec2(0.031, 0.027))));
      r = mix(vec4(r.r * (0.72 + 0.5 * rb.r), r.g, r.b, r.a * 0.62 + rb.a * 0.38), vec4(rb.r * (0.72 + 0.5 * r.r), rb.g, rb.b, rb.a * 0.72 + r.a * 0.28), skMixB);
      r.a += (smoothstep(0.42, 0.58, skStr) - 0.5) * 0.5 * (1.0 - w.y);
      float camDs = distance(vSkWorld, cameraPosition);
      // Fels: Grundfarbe mit Schichten aus dem Höhenkanal und dunklen Fugen aus der Verdeckung; großflächig etwas Abwechslung
      vec3 rc = uSkSlopeC * (0.62 + 0.55 * r.a) * (0.5 + 0.5 * r.r) * (0.78 + 0.44 * skdF(vSkLoc.xz * 0.05 + vSkLoc.y * 0.04));
      // 4.94A – verwitterter, dunkler Vulkan- und Kalkfels: Regenrinnen laufen die Wand hinab (dunkle Streifen), in Fugen und auf Absätzen
      // sitzen grüne Moos-Adern (folgen der Verdeckung des Felsens und großen Rauschfeldern, an Steilwänden nach unten gezogen)
      float skStreak = skdN(vec2(dot(vSkLoc.xz, vec2(0.71, 0.7)) * 1.9, vSkLoc.y * 0.22));
      rc *= 0.84 - 0.2 * smoothstep(0.55, 0.9, skStreak);
      float skVein = smoothstep(0.5, 0.74, skdF(vec2(dot(vSkLoc.xz, vec2(0.6, 0.8)) * 0.42, vSkLoc.y * 0.16) + 23.0)) * smoothstep(0.75, 0.35, r.r + (skdN(vSkLoc.xz * 2.3 + vSkLoc.y) - 0.5) * 0.3);
      skVein = max(skVein, smoothstep(0.25, 0.6, skWnS.y) * smoothstep(0.45, 0.7, skdF(vSkLoc.xz * 0.3 + 5.0)) * 0.8);
      rc = mix(rc, vec3(0.12, 0.23, 0.085) * (0.75 + 0.5 * r.a), min(skVein, 1.0) * 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, rc, skSteep);
      skRockK = skSteep;
      skDetH = mix(skDetH, r.a * 1.6, skSteep);
      skDetA = mix(skDetA, uSkSlopeP.y * (1.0 - smoothstep(25.0, 110.0, camDs)), skSteep);
      skRoughK *= mix(1.0, r.g / 0.85, skSteep);
      skShoreWet *= 1.0 - skSteep;
      }
    }
  }
`;

function patch(mat: MeshToonMaterial, spec: number, rim: number, detail: DetailKind | undefined, pbr: PbrPatch) {
  const uSpec = { value: spec };
  const uRimAmount = { value: rim };
  const uRough = { value: pbr.rough };
  const uMetal = { value: pbr.metal };
  const uRoughMap = { value: pbr.roughMap };
  const uMetalMap = { value: pbr.metalMap };
  const uDeckK = { value: pbr.deck };
  mat.onBeforeCompile = (shader) => {
    // Pflanzen wiegen sich im Wind (Gewicht je Eckpunkt in aWind, siehe render/wind.ts)
    if (isWind(mat)) {
      Object.assign(shader.uniforms, windShared);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + WIND_PARS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND_VERTEX);
    }
    // Spiegelungsmaske im Alpha-Kanal (nur mit Nachbearbeitung, die das Bild danach undurchsichtig macht)
    if (pbr.reflect > 0) shader.uniforms.uReflect = { value: pbr.reflect };
    if (pbr.reflect > 0 || pbr.puddles > 0) shader.uniforms.uSkMaskOff = WATER_ALPHA;
    // Nässe bei Regen (alle Toon-Materialien), Pfützen nur auf Böden
    shader.uniforms.uWet = wetShared.uWet;
    shader.uniforms.uPuddle = wetShared.uPuddle;
    shader.uniforms.uRain = wetShared.uRain;
    shader.uniforms.uSkWetTime = windShared.uSkTime;
    if (pbr.puddles > 0) shader.uniforms.uPuddleAmt = { value: pbr.puddles };
    shader.uniforms.uRimColor = toonShared.rimColor;
    if (pbr.char) { shader.uniforms.uHeroRim = toonShared.heroRim; shader.uniforms.uHeroFill = toonShared.heroFill; shader.uniforms.uHeroFront = toonShared.heroFront; shader.uniforms.uHeroWorld = toonShared.heroWorld; shader.uniforms.uSkCore = { value: pbr.core ?? 0 }; }
    shader.uniforms.uRimStrength = toonShared.rimStrength;
    shader.uniforms.uShadowTint = toonShared.shadowTint;
    shader.uniforms.uSpec = uSpec;
    shader.uniforms.uRimAmount = uRimAmount;
    shader.uniforms.uRough = uRough;
    shader.uniforms.uMetal = uMetal;
    shader.uniforms.uRoughMap = uRoughMap;
    shader.uniforms.uMetalMap = uMetalMap;
    shader.uniforms.uSkEnv = envShared.map;
    shader.uniforms.uEnvOn = toonShared.envOn;
    shader.uniforms.uEnvI = envShared.intensity;
    shader.uniforms.uEnvLow = toonShared.envLow;
    shader.uniforms.uEnvHigh = toonShared.envHigh;
    // 4.94A: Fighter-Licht, Deck-Nässe und Lichtnetze (geteilt; uSkDeckK je Material)
    shader.uniforms.uRimIntensity = toonShared.rimIntensity;
    shader.uniforms.uRimWarm = toonShared.rimWarm;
    shader.uniforms.uRimCool = toonShared.rimCool;
    shader.uniforms.uSkTerm = toonShared.terminator;
    shader.uniforms.uDeckWetness = toonShared.deckWet;
    shader.uniforms.uSkDeckK = uDeckK;
    shader.uniforms.uCausticsStrength = toonShared.caustics;
    fogUniforms(shader);
    // Figuren tragen den Treffer-/Auflöse-Pfad immer (4.4B): ohne eigene Werte mit den geteilten Nullwerten, dann teilen sich alle ein Programm
    const fxU = pbr.fx ?? (pbr.char ? NO_FX : undefined);
    if (fxU) {
      shader.uniforms.uHit = fxU.hit;
      shader.uniforms.uHitCol = fxU.hitCol;
      shader.uniforms.uDissolve = fxU.dissolve;
      shader.uniforms.uDissolveCol = fxU.dissolveCol;
      shader.uniforms.uSkHeroK = fxU.hero;
      shader.uniforms.uSkNear = fxU.near;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkFxPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkFxPos = position;');
      shader.fragmentShader = shader.fragmentShader
        // Nahbereichs-Ausblenden: gerastertes Verwerfen über ein Rauschen in Bildschirmkoordinaten (bleibt undurchsichtig, keine Sortierung, kein neues Programm)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uDissolve > 0.0 && skFxNoise() < uDissolve) discard;\nif (uSkNear > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uSkNear) discard;');
    }
    // 4.9.5b: realistisches Haar (Hero) mit Strähnen-Relief und dunklen Lücken zwischen den Haaren (nur Werte, kein neues Programm)
    const realHair = pbr.char && pbr.surf === 5 && pbr.real > 0.5;
    const cav = pbr.cavity ?? (realHair ? 0.7 : [0, 0.05, 0.2, 0.26, 0.12, 0, 0, 0.3][Math.max(0, pbr.surf)]);
    const relief = pbr.relief ?? (realHair ? 0.75 : [0, 0.35, 0.7, 0.7, 0.5, 0, 0, 0.8][Math.max(0, pbr.surf)]);
    const forgeOn = (!!pbr.forge || pbr.char) && pbr.surf >= 0;
    if (pbr.surf >= 0) {
      shader.uniforms.uSkSurf = { value: pbr.surf };
      shader.uniforms.uSkCavity = { value: cav };
      shader.uniforms.uSkRelief = { value: relief };
    }
    if (pbr.char) {
      const real = clamp01(pbr.real);
      shader.uniforms.uSkCel = { value: (pbr.surf === 1 ? CEL.skin : pbr.surf === 5 || pbr.surf === 6 ? CEL.hair : CEL.cloth) * (1 - real) };
      shader.uniforms.uSkReal = { value: real };
      shader.uniforms.uSkGloss = { value: pbr.gloss ?? 1 };
      // 4.9.5b: Gesichts-Ebene (je Figur eigene Werte, sonst die geteilten Nullwerte – ein Programm)
      Object.assign(shader.uniforms, clothTintUniforms(pbr.tint));
      const fu = pbr.face ?? NO_FACE;
      shader.uniforms.uSkFaceOn = fu.on;
      shader.uniforms.uSkFaceTex = fu.tex;
      shader.uniforms.uSkFaceBox = fu.box;
      shader.uniforms.uSkEyeC = fu.eyeC;
      shader.uniforms.uSkEyeShape = fu.eyeShape;
      shader.uniforms.uSkIris = fu.iris;
      shader.uniforms.uSkGaze = fu.gaze;
      shader.uniforms.uSkBrow = fu.brow;
      shader.uniforms.uSkBrowTh = fu.browTh;
      shader.uniforms.uSkBrowIn = fu.browIn;
      shader.uniforms.uSkBrowOut = fu.browOut;
      shader.uniforms.uSkBrowCol = fu.browCol;
      shader.uniforms.uSkShadowC = fu.shadow;
      shader.uniforms.uSkLip = fu.lip;
      shader.uniforms.uSkMouth = fu.mouth;
      shader.uniforms.uSkPaint = fu.paint;
      shader.uniforms.uSkMark = fu.mark;
      shader.uniforms.uSkFaceCan = fu.can;
      shader.uniforms.uSkEye2 = fu.eye2;
      shader.uniforms.uSkStub = fu.stub;
      shader.uniforms.uSkFace2 = fu.face2;
    }
    if (pbr.env) shader.uniforms.uSkEnvK = { value: pbr.envOn ? (pbr.envK ?? 1) : 0 };
    if (forgeOn) {
      // geteilte Schmiede-Textur (beim ersten Übersetzen geholt: dann steht der Startsatz schon bereit); Figuren ohne Satz bekommen eine
      // leere Textur und schalten den Pfad über uSkForgeOn ab (ein Programm für alle Figuren-Oberflächen, 4.4B)
      const R = pbr.forge ? FORGE_RECIPES[pbr.forge] : null;
      // 4.6G.2: eigene Textur (Bart-Strähnen) nur an Figuren – gleiche Uniforms, gleiches Programm
      const ft = pbr.char ? pbr.forgeTex : null;
      shader.uniforms.uSkForge = { value: ft ? ft.tex : pbr.forge ? forgeSet(pbr.forge).orm : blankForge() };
      shader.uniforms.uSkForgeP = { value: new Vector4(1 / pbr.forgeScale, ft ? ft.depth : R?.depth ?? 0, ft ? ft.rough : R?.rough ?? 0.5, ft || R ? 1 : 0) };
      shader.uniforms.uSkForgeOn = { value: ft || R ? 1 : 0 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkObjN;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSkObjN = objectNormal;');
    }
    if (pbr.slope && detail) {
      const R = FORGE_RECIPES[pbr.slope];
      shader.uniforms.uSkRock = { value: forgeSet(pbr.slope).orm };
      // x = Kacheln je Meter, y = Reliefstärke, z = Neigung (1 − n.y), ab der Fels einsetzt
      shader.uniforms.uSkSlopeP = { value: new Vector3(1 / R.tile, 0.12, TERRAIN_SLOPE.start) };
      shader.uniforms.uSkSlopeC = { value: pbr.slopeColor ?? new Color(0.5, 0.48, 0.45) };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkLoc;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkLoc = position;');
    }
    // Oberfläche: Figuren als Uniform (ein Programm für Haut, Stoff, Leder, Stahl, Haar, Auge), Welt als Konstante (der Übersetzer faltet die Zweige weg)
    const defs = (pbr.surf >= 0 ? '#define SK_MICRO\n' + (pbr.char ? 'uniform int uSkSurf;\n#define skSurf uSkSurf\n' : `const int skSurf = ${pbr.surf};\n`) : '') + (forgeOn ? '#define SK_FORGE\n' : '') + (pbr.slope && detail ? '#define SK_SLOPE\n' : '') + (pbr.char ? '#define SK_CHAR\n' : '') + (pbr.puddles > 0 ? '#define SK_PUDDLE\n' : '') + (pbr.roughMap ? '#define SK_ROUGHMAP\n' : '') + (pbr.metalMap ? '#define SK_METALMAP\n' : '') + (pbr.env ? '#define SK_ENV\n' + cubeUvDefines() : '') + (fxU ? '#define SK_FX\n' : '');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', defs + '#include <common>\nuniform vec3 uShadowTint;\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uSpec;\nuniform float uRimAmount;\nfloat skRoughK = 1.0;float skRockK = 0.0;vec3 skRockG = vec3(0.0);\n' + (pbr.char ? 'uniform vec3 uHeroRim;\nuniform vec3 uHeroFill;\nuniform vec3 uHeroFront;\nuniform vec4 uHeroWorld;\nuniform float uSkCore;\nuniform float uSkCel;\nuniform float uSkGloss;\nuniform float uSkMaskK;\n' + FACE_PARS_GLSL + CLOTH_TINT_PARS_GLSL : '') + PBR_PARS_GLSL + WET_PARS + 'float skShoreWet = 0.0;\n' + (pbr.puddles > 0 ? 'uniform float uPuddleAmt;\n' : '') + (fxU ? FX_PARS_GLSL : '') + (pbr.surf >= 0 ? (pbr.char ? 'uniform vec4 uEyeUv;\nvarying vec3 vSkSph;\nvarying vec3 vSkHairP;\nfloat skHairH = 0.5;\n' + (!(pbr.reflect > 0 || pbr.puddles > 0) ? 'uniform float uSkMaskOff;\n' : '') : '') + MICRO_PARS_GLSL : '') + (pbr.env ? '#include <cube_uv_reflection_fragment>\n' : ''))
      .replace('#include <lights_toon_pars_fragment>', LIGHTS_GLSL)
      .replace('#include <opaque_fragment>', WET_PRE_GLSL + RIM_SPEC_GLSL + WET_POST_GLSL + '\n#include <opaque_fragment>'
        + (pbr.reflect > 0 ? '\ngl_FragColor.a = mix(1.0 - 0.4 * clamp(uReflect, 0.0, 1.0), 1.0, uSkMaskOff);' : '')
        // Pfützen in die Spiegelungsmaske (0,6 … 0,96 = spiegelnde Toon-Fläche)
        + (pbr.puddles > 0 ? '\nif (skPud > 0.05) gl_FragColor.a = min(gl_FragColor.a, mix(1.0 - 0.38 * skPud, 1.0, uSkMaskOff));' : ''))
      .replace('#include <common>', '#include <common>\n' + (pbr.reflect > 0 ? 'uniform float uReflect;\n' : '') + (pbr.reflect > 0 || pbr.puddles > 0 ? 'uniform float uSkMaskOff;' : ''));
    if (detail || pbr.puddles > 0) {
      // Weltposition je Pixel (auch für instanzierte Netze)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec4 skWp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nskWp = instanceMatrix * skWp;\n#endif\nvSkWorld = (modelMatrix * skWp).xyz; }');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkWorld;\n');
    }
    if (pbr.surf >= 0) {
      // Figuren-Oberfläche: Körperposition in Metern (vor dem Skinning – das Muster klebt an der Figur)
      if (pbr.char) shader.uniforms.uEyeUv = { value: new Vector4(...(pbr.eyeUv ?? [0.25, 0.5, 0.15, 0.3])) };
      if (pbr.char) {
        // Haare: Richtung von der Kopfmitte zum Punkt, mit dem Skelett mitgedreht (für das Lichtband); für alle Figuren-Oberflächen gleich (ein Programm)
        shader.uniforms.uHairC = { value: new Vector3(...(pbr.hairC ?? [0, 0, 0])) };
        shader.uniforms.uSkPush = { value: new Vector2(...(pbr.push ?? [0, 0])) };
        shader.vertexShader = shader.vertexShader
          .replace('#include <project_vertex>', PUSH_GLSL)
          .replace('#include <common>', '#include <common>\nuniform vec2 uSkPush;\nuniform vec3 uHairC;\nvarying vec3 vSkSph;\nvarying vec3 vSkHairP;')
          // 4.9.5b: vSkHairP = Lage zur Kopfmitte im Modellraum (vor dem Skinning – das Strähnen-Muster klebt am Haar)
          .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n{ vec3 skSph = position - uHairC;\nvSkHairP = skSph;\n#ifdef USE_SKINNING\nskSph = (skinMatrix * vec4(skSph, 0.0)).xyz;\n#endif\nvSkSph = normalMatrix * skSph; }');
      }
      if (pbr.char) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec2 uSkPush;').replace('#include <clipping_planes_fragment>', ONE_SIDED_GLSL);
      if (pbr.char) { shader.uniforms.uSkMaskOff = WATER_ALPHA; shader.uniforms.uSkMaskK = { value: pbr.mask ? 1 : 0 }; }
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSkObj;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkObj = position * length(modelMatrix[1].xyz);');
      shader.fragmentShader = shader.fragmentShader
        // 4.9.5b: Gesichts-Ebene der Hero-Haut (aus über uSkFaceOn; vor dem Feinrelief, damit Augen und Lippen dessen Rauheit mitnehmen)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + (pbr.char ? CLOTH_TINT_FRAG_GLSL + FACE_FRAG_GLSL : ''))
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MICRO_FRAG_GLSL)
        // 4.6G.2: Haut, Haar und Augen schreiben eine eigene Kennung (CLEAN_ALPHA) – die Umgebungsverdeckung lässt sie aus (keine Schmutzflecken im Gesicht)
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>' + (pbr.char ? `\ngl_FragColor.a = mix(gl_FragColor.a, mix((skSurf <= 1 || skSurf == 5 || skSurf == 6) ? ${CLEAN_ALPHA.toFixed(3)} : ${CHAR_ALPHA.toFixed(3)}, 1.0, uSkMaskOff), uSkMaskK);` : ''));
    }
    if (pbr.ringel > 0) {
      // Ringelhemd: scharfe waagrechte Streifen aus der Höhe im Modell (vor dem Skinning – kleben am Körper)
      shader.uniforms.uRingel = { value: pbr.ringel };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float stripe;\nvarying float vSkRingel;\nvarying float vSkRingY;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkRingel = stripe;\nvSkRingY = position.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uRingel;\nvarying float vSkRingel;\nvarying float vSkRingY;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (vSkRingel > 0.5) { float q = vSkRingY / uRingel; float aa = fwidth(q) * 0.7; float s = smoothstep(0.5 - aa, 0.5 + aa, fract(q)) - smoothstep(1.0 - aa, 1.0, fract(q)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.91, 0.86), s); }');
    }
    if (pbr.trim && pbr.surf >= 0) {
      // Borte und Muster der Ausrüstung: scharf aus Randabstand und Körperposition (vor dem Skinning – klebt am Körper)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rimD;\nattribute vec3 trimC;\nattribute vec3 patC;\nattribute vec4 gset;\nvarying float vGRim;\nvarying vec3 vGTrim;\nvarying vec3 vGPat;\nvarying vec4 vGSet;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGRim = rimD;\nvGTrim = trimC;\nvGPat = patC;\nvGSet = gset;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGRim;\nvarying vec3 vGTrim;\nvarying vec3 vGPat;\nvarying vec4 vGSet;\nuniform float uSkGearGlow;\nuniform sampler2D uSkOrn;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + GEAR_FRAG_GLSL);
      shader.uniforms.uSkGearGlow = toonShared.gearGlow;
      // 4.6G.2: Ornament-Textur (Runen, Filigran), geteilt; ohne Dokument die neutrale Textur
      shader.uniforms.uSkOrn = { value: gearOrnamentTexture() ?? blankForge() };
    }
    if (detail === 'grassCap') {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aEdge;\nvarying float vSkEdge;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkEdge = aEdge;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSkEdge;\n');
    }
    if (detail) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + DETAIL_GLSL + 'float skDetH = 0.0, skQ = 1.0;\nfloat skDetA = 0.0;\n' + (pbr.slope ? 'uniform sampler2D uSkRock;\nuniform vec3 uSkSlopeP;\nuniform vec3 uSkSlopeC;\nvarying vec3 vSkLoc;\n' : ''))
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + DETAIL_FRAG[detail] + (pbr.slope ? SLOPE_GLSL : ''));
      if (detail !== undefined) {
        // Relief aus der Höhe des Musters: die Normale kippt nach dem Gefälle von skDetH (Bump per Bildschirm-Ableitung)
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    vec3 skSx = dFdx(-vViewPosition), skSy = dFdy(-vViewPosition);
    vec3 skR1 = cross(skSy, normal), skR2 = cross(normal, skSx);
    float skDet = dot(skSx, skR1);
    vec2 skGd = vec2(dFdx(skDetH), dFdy(skDetH));
    float skGl = length(skGd);
    skGd *= min(1.0, 0.22 / max(skGl, 1e-5));
    vec3 skG = sign(skDet) * (skGd.x * skR1 + skGd.y * skR2) * skDetA;
    normal = normalize(abs(skDet) * normal - skG);
  }`);
      }
    }
  };
  // Schmiede-Art und Hangfels sind nur Uniforms (Textur, Maße): gleicher Programmtext für alle Arten, darum nur das Merkmal im Schlüssel.
  // Figuren (4.4B): Oberfläche, Schmiede, Spiegelung, Kantenmaske und Treffer-Effekt sind Uniforms – im Schlüssel stehen nur noch Merkmale mit
  // eigenen Attributen (Borten, Ringel) und eigene Karten. Früher ergab das rund 25 Figuren-Programme je Grundform, jetzt eines.
  const progKey = pbr.char
    ? `sk-toon-11c${pbr.roughMap ? 'r' : ''}${pbr.metalMap ? 'm' : ''}${pbr.reflect > 0 ? 's' : ''}${pbr.puddles > 0 ? 'p' : ''}${pbr.ringel > 0 ? 'g' : ''}${pbr.trim ? 't' : ''}`
    : `sk-toon-11${(!!pbr.forge && pbr.surf >= 0) ? '-F' : ''}${pbr.slope && detail ? '-S' : ''}${pbr.surf >= 0 ? 'u' + pbr.surf : ''}${detail ? '-' + detail : ''}-${pbr.env ? 'e' : ''}${pbr.roughMap ? 'r' : ''}${pbr.metalMap ? 'm' : ''}${pbr.fx ? 'f' : ''}${pbr.reflect > 0 ? 's' : ''}${pbr.puddles > 0 ? 'p' : ''}${pbr.ringel > 0 ? 'g' : ''}${pbr.trim ? 't' : ''}-wet`;
  mat.customProgramCacheKey = () => progKey + (isWind(mat) ? 'w' : '');
}

// Wiesenrand: Trockengras und Sandflecken in Zungen, dann ausgefranst (Rauschen) – der Sand darunter schaut durch
DETAIL_FRAG.grassCap = DETAIL_FRAG.grass + /* glsl */ `
  {
    float skE = vSkEdge;
    vec2 ep = vSkWorld.xz;
    float eN = skdN(ep * 1.7) * 0.5 + skdN(ep * 5.3 + 4.0) * 0.32 + skdN(ep * 17.0 + 9.0) * 0.18;
    float eLine = skE + (eN - 0.5) * 0.9;
    // trockenes, ausgebleichtes Gras vor dem Rand
    float dryK = smoothstep(0.2, 0.75, eLine);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.5, 1.32, 0.78) + vec3(0.03, 0.02, 0.0), dryK * 0.75);
    // letzte Büschel: kleine Inseln, dann Sand
    if (eLine > 0.86) discard;
  }`;

// ---------------------------------------------------------------------------------------------------------------------------------------
// 4.9.6a – Anti-Toon-PBR-Welt: Häuser, Stege, Festungen, Inseln, Schiffe und Props zeichnen mit einem echten MeshStandardMaterial
// (Lambert + GGX, Mehrfachstreuung, Bildbasierte Beleuchtung aus derselben Himmelskarte wie Figuren und Wasser). Alle Oberflächen-Varianten
// (Detail-Muster, Schmiede-Satz, Hangfels, Feinrelief, Pfützen, Spiegelungsmaske, Deck-Nässe, Eckpunktfarben, flache Schattierung) sind
// Uniforms: im Programm-Schlüssel stehen nur noch Merkmale mit eigenem Attribut (Wiesenrand `aEdge`, Wind `aWind`) und der Treffer-Effekt.
// ---------------------------------------------------------------------------------------------------------------------------------------

/** Welt-Licht (4.9.6a): Anteile von Halbkugel-Licht und Himmelskarte am Umgebungslicht – eine Lichtwelt, nie doppelt (setzt die Umgebung) */
export const worldLight = {
  /** Anteil des Halbkugel-/Umgebungslichts, solange die Himmelskarte da ist (ohne Karte immer 1) */
  hemiW: { value: 0.22 },
  /** Anteil der Himmelskarte am diffusen Umgebungslicht */
  iblW: { value: 0.44 },
  /** Sonne/Mond auf der Welt (nur Welt-Materialien, Figuren unberührt): trägt das Licht, damit Schlagschatten gegen das Umgebungslicht lesbar bleiben */
  sunW: { value: 1.6 },
  /** Laternen und Feuer auf der Welt: Stärke des direkten Lichts und weicher Lichthof (Streulicht aus allen Richtungen, Anteil) */
  lampK: { value: 1.45 },
  lampFill: { value: 0.3 },
  /** Anteil der Himmelskarte an der Spiegelung */
  specW: { value: 1 },
  /**
   * 4.9.6c-3 Rauheits-Schutz: Rest der Himmelsspiegelung auf trockenen, rauen Flächen (Rauheit ≥ 0,8; ab 0,5 eingeblendet). Eine raue Keule
   * sieht ringsum Häuser, Boden und die Mikro-Schatten der eigenen Körnung, nicht den freien Himmel der Karte. Gemessen im Hafen (Tag, trocken,
   * Bodenfläche) nach der Rauheits-Korrektur der Reliefkarten (`toonPbr`, `roughness: 1`): Pflaster +2 % und Steg +4 % Helligkeit gegenüber
   * ganz ohne Himmelsspiegelung bei voller Sättigung; mit 1 waren es +5 % / +6 % und das Pflaster verlor ein Fünftel der Sättigung.
   * Die eigentliche Ursache des Plastik-Glanzes war die Karten-Rauheit (Steinkuppen ≈ 0,45), nicht dieser Wert. Nasse Flächen, Metall, Glas: voll.
   */
  drySpec: { value: 0.35 },
  /** Sättigung der Grundfarben (Black-Flag-Palette: gedämpft, erdig; 1 = unverändert) */
  sat: { value: 0.74 },
  /** Nässe an der Wasserlinie (Pfähle, Stege, Rümpfe, Felsen ohne eigenes Bodenmuster): dunkler und glatter bis ~1,5 m über dem Meer */
  shore: { value: 0.85 },
  /**
   * 4.9.6e-1c Warm/Kalt-Tageslicht (nur Welt-Materialien, Figuren unberührt): Farbe der Sonne (warmes Karibik-Gold) und des Himmels-/Umgebungslichts
   * (kühles Blau in den Schatten) als Faktor auf das jeweilige Licht; die Umgebung setzt beide aus `worldDaylight` (Nacht, Sturm: Weiß)
   */
  sunTint: { value: new Color(1, 1, 1) },
  skyTint: { value: new Color(1, 1, 1) },
  /** 6.0 – Leuchtende See: Licht des Meeres von unten (Farbe mal Stärke, w = Abnahme je Meter Höhe; 0 = aus) */
  bio: { value: new Vector4(0, 0, 0, 0) },
};

/**
 * 4.9.6c-2: Rauheits-Bereiche der Hero-Figuren in der Spielwelt (echtes PBR, `patchHero`): die Karte verteilt die Rauheit innerhalb des Bereichs
 * (Haut matt mit leisem Schimmer, Haar seidig, Leinen stumpf, geöltes Leder). Metall-Pixel der Karte liegen bei 0,22 – 0,38.
 */
export const HERO_PBR_ROUGH = { skin: [0.58, 0.68], cloth: [0.82, 0.9], leather: [0.45, 0.55], hair: [0.48, 0.58] } as const;
const hr = (k: keyof typeof HERO_PBR_ROUGH, i: 0 | 1) => HERO_PBR_ROUGH[k][i].toFixed(3);

const DET_ID: Record<DetailKind, number> = { sand: 1, grass: 2, grassCap: 3, rock: 4, stone: 5, tile: 6, plaster: 7 };

/**
 * 6.0 – Nahkachel aus Aufnahmen (`tools/islands600/nahboden.mjs`, `HarborLook.near`) für Boden, Hangfels und Felsbrocken der Inseln: rund 500 Bildpunkte je
 * Meter für Halme, Krume und Steinchen, rund 380 für Risse und Korn im Fels. Sie liegt im freien Platz der Putz-Textur, kostet also weder ein Programm noch
 * einen Textur-Platz. Der Mittelwert ist neutral: mit der Entfernung mitteln die Verkleinerungsstufen sie weg, eine Grenze gibt es nicht. Boden: zwei zufällig
 * versetzte Ausschnitte, ein Rauschfeld blendet (keine Kachelung). Ab rund 12 m kommt dieselbe Aufnahme sechsmal so groß dazu: ohne sie endete die Wiese hinter
 * dem Grasteppich in einer glatten grünen Fläche. Fels: nach der Flächenrichtung projiziert, an Wänden zieht sich nichts in die Länge.
 */
const NEAR_GLSL = /* glsl */ `{
    float skNd = distance(vSkWorld, cameraPosition), skNk = -uSkHv2.z * (1.0 - smoothstep(34.0, 60.0, skNd)), skNw = uSkDet == 0 ? 0.0 : -uSkHv2.z * smoothstep(9.0, 38.0, skNd) * (1.0 - smoothstep(280.0, 640.0, skNd));
    // Kameraanteil gefaltet, Rest klein: scharf auch 15 km vom Ursprung
    vec3 skNr = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz, skNg = fract(cameraPosition * 0.5) + skNr * 0.5, skNf = fract(cameraPosition * 0.37) + skNr * 0.37;
    vec3 skNx = dFdx(skNr), skNy = dFdy(skNr);
    if (max(skNk, skNw) > 0.004) {
      float skNs = uSkDet == 0 ? 1.0 : skRockK;
      if (skNs < 0.99) {
        float skNi = skdN(vSkWorld.xz * 0.7) * 7.0, skNb = floor(skNi);
        vec4 skNt = mix(textureGrad(uSkHvTex, skNg.xz + sin(vec2(3.0, 7.0) * skNb), skNx.xz * 0.5, skNy.xz * 0.5), textureGrad(uSkHvTex, skNg.xz + sin(vec2(3.0, 7.0) * (skNb + 1.0)), skNx.xz * 0.5, skNy.xz * 0.5), smoothstep(0.2, 0.8, skNi - skNb));
        skHvR = mix(0.5, skNt.r, min(skNk, 1.0));
        if (skNw > 0.004) {
          vec2 skNv = fract(cameraPosition.xz * 0.083) + skNr.xz * 0.083;
          skNi = skdN(vSkWorld.xz * 0.12 + 5.0) * 5.0; skNb = floor(skNi);
          float skNo = mix(textureGrad(uSkHvTex, skNv + sin(vec2(5.0, 2.0) * skNb), skNx.xz * 0.083, skNy.xz * 0.083).r, textureGrad(uSkHvTex, skNv + sin(vec2(5.0, 2.0) * (skNb + 1.0)), skNx.xz * 0.083, skNy.xz * 0.083).r, smoothstep(0.2, 0.8, skNi - skNb));
          diffuseColor.rgb *= mix(vec3(1.0), uSkDet == 1 ? mix(vec3(0.62, 0.57, 0.52), vec3(1.38, 1.42, 1.46), skNo) : mix(vec3(0.5, 0.42, 0.5), vec3(1.5, 1.58, 1.4), skNo), skNw * (1.0 - skNs));
        }
        // Strand: feiner Sand mit wenig Kies, landeinwärts Krume und Steinchen
        // (Kiesnester wechseln mit feiner Krume: gleichmäßig verteilte Steinchen sahen nach Tapete aus)
        float skNa = skNk * (1.0 - skNs) * (uSkDet == 1 ? mix(0.42, 1.0, smoothstep(1.6, 4.6, vSkWorld.y)) * mix(0.6, 1.12, smoothstep(0.34, 0.66, skdN(vSkWorld.xz * 0.43 + 9.0))) : 1.0);
        diffuseColor.rgb *= mix(vec3(1.0), uSkDet == 1 ? mix(vec3(0.46, 0.38, 0.3), vec3(1.52, 1.6, 1.72), skNt.r) * mix(vec3(1.04, 1.0, 0.94), vec3(0.98, 1.0, 1.03), skdN(vSkWorld.xz * 0.31 + 3.0)) : mix(vec3(0.52, 0.27, 0.42), vec3(1.5, 1.74, 1.36), skNt.r), skNa);
        // unter dem Grasteppich liegt der Boden im Schatten der Halme
        if (uSkDet == 2) diffuseColor.rgb *= mix(1.0 - 0.42 * smoothstep(0.35, 0.85, vSkHv), 1.0, smoothstep(6.0, 30.0, skNd));
        skRockG += vec3(skNt.g - 0.5, 0.0, skNt.a - 0.5) * (uSkDet == 1 ? 1.5 : 0.9) * skNa;
      }
      if (skNs > 0.01) {
        vec3 w = max(abs((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz) - 0.3, 0.0); w.y *= uSkHv2.y; w /= w.x + w.y + w.z + 1e-4;
        vec3 a = vec3(0.0), b = a, c = a;
        if (w.x > 0.0) a = skNq(skNf.zy, skNx.zy * 0.37, skNy.zy * 0.37) * w.x;
        if (w.y > 0.0) b = skNq(skNf.xz + 0.31, skNx.xz * 0.37, skNy.xz * 0.37) * w.y;
        if (w.z > 0.0) c = skNq(skNf.xy + 0.67, skNx.xy * 0.37, skNy.xy * 0.37) * w.z;
        diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.36, 0.37, 0.39), vec3(1.64, 1.63, 1.61), a.x + b.x + c.x), skNk * skNs);
        skRockG += vec3(b.y + c.y, a.z + c.z, a.y + b.z) * 2.2 * skNk * skNs;
      }
    }
  }`;

/** Alle Detail-Muster in einem Programm: Auswahl über `uSkDet` (der Wiesenrand mit `discard` nur im eigenen Programm `SK_CAP`) */
const WORLD_DETAIL_GLSL = /* glsl */ `
  if (uSkHv2.z < 0.0) skQ = 0.0;
  if (uSkDet == 1) ${DETAIL_FRAG.sand.replace('float wet = 1.0 -', '// 6.0: im Binnenland der Inseln (aSkHv) ist auch niedriger Boden trocken\n    float wet = 1.0 - (skQ > 0.5 ? 0.0 : vSkHv); wet *= 1.0 -')}
  else if (uSkDet == 2) ${DETAIL_FRAG.grass}
  else if (uSkDet == 4) ${DETAIL_FRAG.rock}
  else if (uSkDet == 5) ${DETAIL_FRAG.stone}
  else if (uSkDet == 6) ${DETAIL_FRAG.tile}
  else if (uSkDet == 7) ${DETAIL_FRAG.plaster}
  #ifdef SK_CAP
  else if (uSkDet == 3) { ${DETAIL_FRAG.grassCap} }
  #endif
  if (uSkSlopeOn > 0.5) ${SLOPE_GLSL}
  if (uSkHv2.z < 0.0) ${NEAR_GLSL}
  // Wasserlinie: was nah über dem Meer steht, ist nass (Spritzwasser, Gezeiten) – Bodenmuster (Sand, Wiese) haben ihre eigene Uferzone
  if (uSkDet == 0) skShoreWet = max(skShoreWet, (1.0 - smoothstep(0.15, 1.5, vSkWorld.y)) * uSkShore);
  // 6.0 – Leuchtende See: Sand, Wiese und Fels im selben kühlen Nachtton wie Himmel und Wasser (warm bleiben nur Laternen und Fenster)
  if (uSkBio.w > 0.0 && uSkDet > 0 && uSkDet < 5) diffuseColor.rgb = mix(diffuseColor.rgb, (uSkDet == 1 ? mix(vec3(0.60, 0.64, 0.70), vec3(1.25, 1.12, 0.96), smoothstep(0.7, 1.7, vSkWorld.y)) : vec3(0.42, 0.56, 0.80)) * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), min(uSkBio.b * 0.2, 0.7));
  // Jede Welle läuft als Lichtsaum auf den Sand (gleiche Phase wie im Meer)
  if (uSkDet == 1) {${SHORE_BIO_GLSL}
  }
  // gedämpfte Palette: Grundfarben zur Helligkeit hin ziehen (Leuchtfarben über totalEmissiveRadiance bleiben unberührt)
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, uSkSat);
`;

/** 4.9.6e-1c – Hafen-Feinschliff: Rauschen im Inselraum (Objektraum der Stadt-Netze: |x| < 200 m, kein Float-Rauschen) */
const HARBOR_PARS_GLSL = /* glsl */ `
uniform vec4 uSkHv;
uniform vec4 uSkHv2;
uniform sampler2D uSkHvTex;
uniform vec3 uSkSunTint;
uniform vec3 uSkSkyTint;
varying float vSkHv;
float skHvWet = 0.0, skHvR = 0.5;
// Fels-Nahkachel: Helligkeit und Gefälle (anderthalb Bildpunkte Abstand: Ableitungen am Schirm ergaben Klötzchen aus 2 × 2 Bildpunkten)
vec3 skNq(vec2 u, vec2 x, vec2 y) { float f = textureGrad(uSkHvTex, u, x, y).b; return vec3(f, textureGrad(uSkHvTex, u + vec2(0.0015, 0.0), x, y).b - f, textureGrad(uSkHvTex, u + vec2(0.0, 0.0015), x, y).b - f); }
float skHvH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skHvN(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skHvH(i), skHvH(i + vec3(1, 0, 0)), f.x), mix(skHvH(i + vec3(0, 1, 0)), skHvH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(skHvH(i + vec3(0, 0, 1)), skHvH(i + vec3(1, 0, 1)), f.x), mix(skHvH(i + vec3(0, 1, 1)), skHvH(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float skHvF(vec3 p) { return skHvN(p) * 0.55 + skHvN(p * 2.13 + 7.1) * 0.3 + skHvN(p * 4.71 + 2.3) * 0.15; }
`;

/**
 * 4.9.6e-1c – Havanna-Putz und Natursteinpflaster (nach Farbe und Detail, vor der Beleuchtung). Putz: an Flecken aus Inselraum-Rauschen schimmert
 * der Bruchstein-Satz durch (dunkler Bruchrand), zum Mauerfuß hin mehr (vSkHv = 1 am Boden, 0 ab 1,3 m); Sockel-Schmutz dunkelt und befeuchtet
 * den Mauerfuß. Boden: großflächiges Farbspiel der Steine, nasse glänzende Flecken nach vSkHv (Brunnen, Kai, Rinnen). Sättigung je Material zuletzt.
 */
const HARBOR_COLOR_GLSL = /* glsl */ `
  if (uSkHv.y > 0.0) {
    vec3 skHp = vSkObj * 0.42;
    float skHn = skHvF(skHp + vec3(0.0, vSkObj.y * 0.35, 0.0));
    float skHt = 0.7 - 0.3 * vSkHv;
    float skHm = smoothstep(skHt, skHt + 0.035, skHn) * uSkHv.y;
    float skHr = (smoothstep(skHt - 0.07, skHt, skHn) - smoothstep(skHt + 0.01, skHt + 0.05, skHn)) * uSkHv.y;
    vec3 skSt = skRealTex(uSkHvTex, vSkObj * (uSkHv2.z / max(uSkForgeP.x, 1e-4)), normalize(vSkObjN)).rgb * uSkHv2.y;
    diffuseColor.rgb = mix(diffuseColor.rgb, skSt * vec3(0.98, 0.93, 0.85), skHm);
    diffuseColor.rgb *= 1.0 - 0.4 * skHr;
    skRoughK *= mix(1.0, 1.08, skHm);
    // 4.9.6e-1d: senkrechte Regen- und Schmutzschlieren unter Gesimsen, Fensterbänken und Balkonen (je ~3,3 m Geschoss nach unten auslaufend)
    vec3 skNn = normalize(vSkObjN);
    float skU = dot(vSkObj.xz, vec2(-skNn.z, skNn.x));
    float skStr = smoothstep(0.55, 0.85, skHvF(vec3(skU * 2.3, vSkObj.y * 0.09, 5.3))) * smoothstep(0.35, 0.7, skHvF(vec3(skU * 0.55, vSkObj.y * 0.05 + 3.0, 7.1)));
    skStr *= mix(0.3, 1.0, fract(vSkObj.y / 3.3 + 0.12)) * (1.0 - smoothstep(0.25, 0.5, abs(skNn.y))) * (1.0 - skHm);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.7, 0.68, 0.64), skStr * uSkHv.y);
  } else if (uSkHv.y < 0.0) {
    // 4.9.6e-1d: Dachziegel – Farbe und Alter wechseln von Dach zu Dach (frisch orange ↔ verblichen grau, dunkle alte Dächer, Moos in Flecken)
    float skG = -uSkHv.y, skA = skHvF(vec3(vSkObj.xz * 0.075, 11.0)), skB = skHvF(vec3(vSkObj.xz * 0.075 + 17.0, 3.0));
    vec3 skTn = mix(vec3(1.14, 0.97, 0.86), vec3(0.8, 0.76, 0.72), smoothstep(0.3, 0.7, skA)) * mix(1.0, 0.82, smoothstep(0.55, 0.85, skB));
    float skMs = smoothstep(0.6, 0.8, skHvF(vec3(vSkObj.xz * 0.6, vSkObj.y * 0.4 + 1.0))) * smoothstep(0.4, 0.7, skB);
    diffuseColor.rgb *= mix(vec3(1.0), skTn, skG);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.6, 0.68, 0.48), skMs * 0.55 * skG);
  }
  if (uSkHv.w > 0.0) {
    float skHg = vSkHv * vSkHv * (uSkHv.w > 1.0 ? uSkHv.w - 1.0 : uSkHv.w);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.52, 0.5), skHg);
    skHvWet = max(skHvWet, skHg * 0.4);
  }
  if (uSkHv.z > 0.0) {
    float skHa = skHvF(vec3(vSkObj.xz * 0.09, 1.7)), skHb = skHvN(vec3(vSkObj.xz * 0.55, 4.2));
    diffuseColor.rgb *= mix(vec3(0.72, 0.7, 0.68), vec3(1.14, 1.08, 0.98), skHa) * (0.86 + 0.28 * skHb) * mix(1.0, 1.0, uSkHv.z);
    skHvWet = max(skHvWet, smoothstep(0.32, 0.62, vSkHv * (0.55 + 0.9 * skHvF(vec3(vSkObj.xz * 0.35, 9.0)))) * uSkHv.z);
    // 4.9.6e-Fix: dezente Erd- und Moosflecken auf großen Pflasterflächen (großes Inselraum-Rauschen, höchstens ein Drittel der Farbe)
    float skPe = smoothstep(0.58, 0.82, skHvF(vec3(vSkObj.xz * 0.075, 13.0)));
    float skPm = smoothstep(0.6, 0.84, skHvF(vec3(vSkObj.xz * 0.13 + 3.7, 15.0))) * (1.0 - skPe);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.9, 0.79, 0.64), skPe * 0.42 * uSkHv.z);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.86, 0.56), skPm * 0.38 * uSkHv.z);
  } else if (uSkHv.z < 0.0) {
    // 4.9.6e-Fix – Tropenboden auf der Wiesendecke: Gras, Erde, Moos und trockene Halme in Flecken (Inselraum-Rauschen in drei Größen, Faktoren
    // auf das Wiesen-Grün); zum Rand der Decke (vSkHv: 0 an der Kante, 1 ab ~4 m innen) läuft er über ausgefranstes Rauschen weich in sandige Erde
    vec2 skTp = vSkObj.xz;
    vec3 skTr = diffuseColor.rgb;
    float skTa = skHvF(vec3(skTp * 0.085, 31.0)), skTb = skHvF(vec3(skTp * 0.29, 33.0)), skTc = skHvN(vec3(skTp * 1.9, 35.0));
    float skTf = clamp(length(fwidth(skTp)) * 1.2, 0.0, 1.0);
    float skTe = smoothstep(0.54, 0.78, skTa + 0.3 * (skTb - 0.5));
    float skTm = smoothstep(0.52, 0.76, skTb) * (1.0 - skTe);
    float skTy = smoothstep(0.6, 0.82, skHvF(vec3(skTp * 0.045, 37.0)));
    vec3 skTk = mix(vec3(1.0), vec3(1.45, 1.06, 1.15), skTy * 0.75);
    skTk = mix(skTk, vec3(0.56, 0.7, 0.62), skTm * 0.7);
    // (Inseln: dünner, trockener Rasen statt blanker Erde – zwischen den Halmen des Grasteppichs stand die braune Fläche sonst glatt und dunkel da)
    skTk = mix(skTk, vec3(1.2, 0.6, 1.25), skTe * mix(0.6, 0.3, step(uSkHv.z, -1.5)));
    // Grasbüschel-Flecken (~1,3 m): dunkleres sattes Grün neben hellerem Gelbgrün, darunter feines Korn
    float skTg = skHvN(vec3(skTp * 0.75, 41.0));
    skTk *= mix(vec3(0.8, 0.9, 0.78), vec3(1.14, 1.08, 0.96), mix(skTg, 0.5, skTf * 0.6));
    skTk *= 0.8 + 0.4 * mix(skTc, 0.5, skTf);
    float skTi = step(uSkHv.z, -1.5), skTd = vSkHv + 0.42 * (skHvF(vec3(skTp * 0.55, 39.0)) - 0.5) + 0.18 * (skTc - 0.5) * (1.0 - skTf) + skTi * 0.24 * (skHvR - 0.5) + 0.34 * (skHvN(vec3(skTp * 8.5, 43.0)) - 0.5) * (1.0 - skTf);
    // 6.0 – Inseln (ground: -2): die Decke endet je Bildpunkt in ausgefransten Grasnarben über Pfad und Fels statt an Dreieckskanten, nah Halm für
    // Halm nach der Aufnahme; am Strand läuft sie wie bisher in Sand aus, darüber in festgetretene Erde
    // (Ankerglück: nur der äußerste Saum fällt weg – er stand als heller Strich um jede Wiese; Grasinseln aus 1 – 4 Rasterpunkten tragen −1)
    if (skTd < mix(0.2, 0.34, skTi)) discard;
    // Erde und Sand am Rand als feste Farbtöne (Faktoren auf die Grundfarbe diffuse), nur die Helligkeit folgt der Textur – Faktoren auf das
    // Texel färbten grünarme Texel rosa
    float skTl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / max(dot(diffuse, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
    vec3 skTs = mix(vec3(1.25, 0.62, 1.3), vec3(5.1, 2.68, 4.9), 1.0 - smoothstep(0.0, 0.35, skTd)) * diffuse * skTl;
    // Ankerglück: über 4,5 m liegt daneben kein Strandsand, sondern Walderde – kleine Grasinseln standen dort als gelbe Dreiecke mit hellem Rand
    ${soilGlsl('skTs', 'vSkWorld.xz', '(1.0 - skTi)')}
    skTs = mix(skTs, diffuseColor.rgb * skTk * vec3(1.12, 0.74, 0.82), skTi);
    diffuseColor.rgb = mix(diffuseColor.rgb * skTk, skTs, min(1.0, -uSkHv.z) * (1.0 - smoothstep(mix(0.06, 0.3, skTi), mix(0.6, 0.8, skTi), skTd)));
    skRoughK *= mix(1.0, 1.06, skTe);
    // 6.0: durchbrechender Hangfels bekommt keine Wiesen-Faktoren (sie färbten ihn rosa)
    diffuseColor.rgb = mix(diffuseColor.rgb, skTr, skRockK);
  }
  if (uSkHv2.x != 1.0) diffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), diffuseColor.rgb, uSkHv2.x), 0.0);
`;

const WORLD_BUMP_GLSL = /* glsl */ `
  if (skDetA > 0.0) {
    vec3 skSx = dFdx(-vViewPosition), skSy = dFdy(-vViewPosition);
    vec3 skR1 = cross(skSy, normal), skR2 = cross(normal, skSx);
    float skDet = dot(skSx, skR1);
    vec2 skGd = vec2(dFdx(skDetH), dFdy(skDetH));
    float skGl = length(skGd);
    skGd *= min(1.0, 0.22 / max(skGl, 1e-5));
    vec3 skG = sign(skDet) * (skGd.x * skR1 + skGd.y * skR2) * skDetA;
    normal = normalize(abs(skDet) * normal - skG);
  }
  // 6.0: Hangfels der Inseln – Relief als Gefälle aus der Textur
  if (dot(skRockG, skRockG) > 0.0) { vec3 skGv = (viewMatrix * vec4(skRockG, 0.0)).xyz; normal = normalize(normal - (skGv - normal * dot(skGv, normal))); }
  // 6.0: Relief und Normalenkarte fangen kein Sonnenlicht, wo die Fläche selbst abgewandt ist: im Schattensaum der Felsen stand sonst ein Punktraster
  // aus der Schattenkarte (Selbstschatten im streifenden Licht)
  #if NUM_DIR_LIGHTS > 0
  if (uSkHv2.z < 0.0) { vec3 skLd = directionalLights[0].direction; normal = normalize(normal - skLd * max(0.0, dot(normal, skLd) - max(0.0, dot(normalize(vNormal), skLd) - 0.02) * 3.0)); }
  #endif
`;

/** Nässe als echte Materialwerte: nasse Flächen werden glatt und dunkler, Pfützen spiegeln flach (vor der Beleuchtung) */
const WORLD_WET_GLSL = /* glsl */ `
  {
    roughnessFactor *= skRoughK;
    // nasse Schiffsplanken (Seegang, Sturm, Regen): Eiche von ~0,78 auf ~0,22
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.282, uDeckWetness * uSkDeckK);
    roughnessFactor = clamp(mix(roughnessFactor, 0.1, uWet * 0.7), 0.045, 1.0);
    roughnessFactor = mix(roughnessFactor, 0.06, max(max(skRainK, skWetK * 0.35) * 0.8, skPud));
    // Wasser im Porenraum: dunkler und satter (Holz, Stein, Erde); Metall bleibt
    diffuseColor.rgb *= 1.0 - skWetK * 0.3 * (1.0 - metalnessFactor);
    diffuseColor.rgb *= 1.0 - 0.62 * skPud;
    normal = normalize(mix(normal, skWN, skPud));
    // 4.9.6e-1c: feuchte Flecken (Brunnen, Kai, Rinnen) und Mauerfuß: glatter (Rauheit ~0,2) und dunkler, aber keine Pfütze
    if (skHvWet > 0.0) { roughnessFactor = mix(roughnessFactor, uSkHv2.w, skHvWet); diffuseColor.rgb *= 1.0 - 0.3 * skHvWet * (1.0 - metalnessFactor); }
  }
`;

/** Bildbasierte Beleuchtung aus der gemeinsamen Himmelskarte (envShared) – ohne Karte ein einfacher Himmelsverlauf für die Spiegelung */
const WORLD_IBL_GLSL = /* glsl */ `
  {
    vec3 skNw = inverseTransformDirection(geometryNormal, viewMatrix);
    vec3 skRv = reflect(-geometryViewDir, geometryNormal);
    skRv = inverseTransformDirection(normalize(mix(skRv, geometryNormal, material.roughness * material.roughness)), viewMatrix);
    // 4.9.6c-3 Rauheits-Schutz: eine raue Keule sieht ringsum Häuser, Boden und Mikro-Schatten der eigenen Körnung, nicht den freien Himmel der
    // Karte – trockene, raue Flächen (Planken, Pflaster, Putz, Dächer, Wiese, Sand) spiegeln ihn nur gedämpft; nasse (Rauheit < 0,5), Metall und Glas voll
    float skDry = mix(1.0, uSkDrySpec, smoothstep(0.5, 0.8, material.roughness));
    // 4.9.6e-1c: Himmelslicht je Material (matte Hafenflächen 0,35 – 0,5 gegen den Kalkschleier; Metall und Nasses behalten das volle Licht)
    // und kühler Himmel (Warm/Kalt-Kontrast zur goldenen Sonne)
    float skEnvK = mix(uSkHv.x, 1.0, clamp(max(metalnessFactor, max(skHvWet, max(skRainK, skPud))), 0.0, 1.0));
    // nasser Ufersand: Spiegelung halb und entsättigt, das Himmelslicht im Sand bleibt wie im Trockenen (volles Blau auf dunklem Sand wurde violett)
    float skEnvS = max(skEnvK, mix(uSkHv.x, 0.6, skWetK)), skShK = clamp(skWetK - skRainK, 0.0, 1.0);
    // 6.0 – Rückstreuung (grime < 0): im Schatten sieht ein Hang besonnten Boden und ein Blatt die Nachbarblätter, nicht nur blauen Himmel.
    // Ohne das standen Gegenlicht-Hänge und Baumkronen blauschwarz vor dem Himmel
    // (über 1: Sockel-Schmutz UND Rückstreuung, die Mauern der Insel-Städte)
    float skBo = uSkHv.w > 1.0 ? 0.62 : clamp(-uSkHv.w, 0.0, 1.0);
    // Blätter spiegeln den Himmel gar nicht (flach angeschaute Laubkarten standen sonst blaugrau in der Krone)
    skEnvS *= 1.0 - 0.6 * skBo - 0.4 * smoothstep(0.7, 0.88, skBo);
    // Innenräume (Himmelslicht-Faktor unter 0,4): auch das Halbkugel-Licht gedämpft (0,2 → 55 %), damit Kamin, Kerzen und Laternen tragen
    irradiance *= uSkSkyTint * clamp(0.55 + (skEnvK - 0.2) * 2.25, 0.55, 1.0);
    if (uEnvOn > 0.5) {
      irradiance *= uSkHemiW;
      iblIrradiance += PI * textureCubeUV(uSkEnv, skNw, 1.0).rgb * uEnvI * uSkIblW * skEnvK * uSkSkyTint;
      radiance += textureCubeUV(uSkEnv, skRv, material.roughness).rgb * uEnvI * uSkSpecW * skDry * skEnvS;
    } else {
      radiance += mix(uEnvLow, uEnvHigh, clamp(skRv.y * 0.5 + 0.5, 0.0, 1.0)) * uEnvI * uSkSpecW * skDry * skEnvS;
    }
    radiance = mix(radiance, vec3(dot(radiance, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.0, 0.97, 0.92), skShK * 0.55);
    // 6.0 – Leuchtende See: Rumpf, Heck, unterste Segel, Fels und Ufer nehmen das Licht des Wassers von unten auf (an Land nur der Saum)
    #ifndef SK_BIO_K
    #define SK_BIO_K 1.0
    #endif
    if (uSkBio.w > 0.0) irradiance += uSkBio.rgb * SK_BIO_K * (0.55 - 0.45 * skNw.y) * exp(-max(vSkWorld.y, 0.0) * (uSkHv.w < 0.0 ? 0.8 + max(vSkWorld.y, 0.0) : uSkHv.x < 0.95 ? 0.8 : uSkBio.w));
    if (skBo > 0.0) {
      vec3 skBt = vec3(1.12, 1.03, 0.76) * (1.0 + 0.85 * skBo);
      // steile Flächen sehen mehr vom hellen Boden als vom Himmel
      if (uSkHv.w > -0.7) skBt *= 1.0 + 0.95 * (1.0 - smoothstep(0.2, 0.85, abs(skNw.y)));
      iblIrradiance = mix(iblIrradiance, dot(iblIrradiance, vec3(0.2126, 0.7152, 0.0722)) * skBt, skBo);
      irradiance = mix(irradiance, dot(irradiance, vec3(0.2126, 0.7152, 0.0722)) * skBt, skBo);
    }
  }
`;

/** Schulter nur für das diffuse Licht (heller Sand, Kalk und Segel bleiben unter der Bloom-Schwelle); Glanzspitzen begrenzt (keine Glühwürmchen) */
const WORLD_OUT_GLSL = /* glsl */ `
  {
    vec3 skD = totalDiffuse;
    float skL0 = dot(skD, vec3(0.2126, 0.7152, 0.0722));
    if (skL0 > ${LIT_KNEE}) { float skX = skL0 - ${LIT_KNEE}; skD *= (${LIT_KNEE} + skX / (1.0 + skX * ${LIT_SHOULDER})) / skL0; }
    vec3 skS = totalSpecular;
    float skSl = max(max(skS.r, skS.g), skS.b);
    // nasser Ufersaum: die Sonne glänzt im Sand, brennt aber keinen weißen Fleck hinein
    float skSm = mix(6.0, 0.55, clamp(skShoreWet, 0.0, 1.0));
    // Laub: kein weißer Sonnenglanz auf ganzen Blattflächen
    if (uSkHv.w < -0.7) skSm = min(skSm, 0.3);
    // Inselboden und Fels: ein halb feuchter Streifen über dem Ufersaum blitzte im Gegenlicht als weiße Fläche auf (nur Regen darf dort glänzen)
    else if (uSkHv.w < -0.2) skSm = min(skSm, 0.6 + 2.4 * skRainK);
    if (skSl > skSm) skS *= (skSm + (6.0 - skSm) * (1.0 - exp(-(skSl - skSm) * 0.05)) * 0.12) / skSl;
    outgoingLight = skD + skS + totalEmissiveRadiance;
    #if NUM_DIR_LIGHTS > 0
      // 6.0 – Laub: Blick gegen die Sonne, die Blätter leuchten gelbgrün durch
      if (uSkHv.w < -0.7) outgoingLight += diffuseColor.rgb * vec3(1.05, 1.0, 0.5) * directionalLights[0].color * pow(clamp(-dot(normalize(vViewPosition), directionalLights[0].direction), 0.0, 1.0), 3.0) * 0.16;
    #endif
    #ifdef SK_FX
      float skNdv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float skFres = pow(1.0 - skNdv, 3.0);
      outgoingLight += uHitCol * (skFres * 2.4 + 0.1) * max(uHit, 0.0);
      if (uDissolve > 0.0) {
        float skEdge = 1.0 - smoothstep(0.0, 0.07, skFxNoise() - uDissolve);
        outgoingLight = mix(outgoingLight, uDissolveCol * 3.0, skEdge);
      }
    #endif
  }
`;

interface WorldPatch {
  detail: DetailKind | undefined; vc: boolean; flat: boolean; deck: number; reflect: number; puddles: number;
  surf: number; forge: ForgeKind | null; forgeScale: number; slope: ForgeKind | null; slopeColor: Color | null; fx?: ToonFxUniforms;
}

function patchWorld(mat: MeshStandardMaterial, p: WorldPatch) {
  const cap = p.detail === 'grassCap';
  const forgeR = p.forge ? FORGE_RECIPES[p.forge] : null;
  const slopeR = p.slope && p.detail ? FORGE_RECIPES[p.slope] : null;
  const u = {
    uSkVc: { value: p.vc ? 1 : 0 },
    uSkFlat: { value: p.flat ? 1 : 0 },
    uSkDet: { value: p.detail ? DET_ID[p.detail] : 0 },
    uSkSurf: { value: p.surf },
    uSkCavity: { value: [0, 0.05, 0.2, 0.26, 0.12, 0, 0, 0.3][Math.max(0, p.surf)] },
    uSkRelief: { value: [0, 0.35, 0.7, 0.7, 0.5, 0, 0, 0.8][Math.max(0, p.surf)] },
    uSkForgeP: { value: new Vector4(1 / p.forgeScale, forgeR?.depth ?? 0, forgeR?.rough ?? 0.5, forgeR ? 1 : 0) },
    uSkForgeOn: { value: forgeR && p.surf >= 0 ? 1 : 0 },
    uSkSlopeOn: { value: slopeR ? 1 : 0 },
    uSkSlopeP: { value: new Vector3(slopeR ? 1 / slopeR.tile : 1, 0.12, TERRAIN_SLOPE.start) },
    uSkSlopeC: { value: p.slopeColor ?? new Color(0.5, 0.48, 0.45) },
    uSkDeckK: { value: p.deck },
    uReflect: { value: p.reflect },
    uPuddleAmt: { value: p.puddles },
    // 4.9.6d: Texturen im Material-Objekt, damit `setRealSurfaces` sie ohne Neuübersetzen tauschen kann. `uSkRock` ist der zweite Satz:
    // Hangfels (Sand, Wiese) oder die Farbkarte einer echten Oberfläche (Bauten haben keinen Hangfels) – kein zusätzlicher Textur-Platz
    uSkForge: { value: null as Texture | null },
    uSkRock: { value: null as Texture | null },
    uSkRealP: { value: new Vector4(0, 1, 0, 0) },
    // 4.9.6e-1c Hafen-Feinschliff, neutral = aus (`harborMaterial` gibt Kopien eigene Werte): x Himmelslicht/Spiegelung, y abblätternder Putz,
    // z Boden (Farbspiel, nasse Flecken), w Sockel-Schmutz; zweiter Satz: x Sättigung, y Helligkeit und z Kantenlänge (1/m) des Bruchsteins, w Nass-Rauheit
    uSkHv: { value: new Vector4(1, 0, 0, 0) },
    uSkHv2: { value: new Vector4(1, 1, 1, 0.2) },
    uSkHvTex: { value: null as Texture | null },
    // 6.0: nasse Haut großer Meerestiere (`wetSkin.ts`), 0 = aus
    uSkSkin: { value: 0 },
  };
  // nicht in userData: `clone()` kopiert userData als JSON (Texturen würden dabei als Bild serialisiert); Kopien teilen die Uniforms über cloneToon
  worldU.set(mat, u);
  mat.onBeforeCompile = (shader) => {
    // geteilte Texturen erst beim Übersetzen holen (dann steht der Startsatz der Schmiede bereit)
    u.uSkForge.value ??= forgeR && p.surf >= 0 ? forgeSet(p.forge!).orm : blankForge();
    u.uSkRock.value ??= slopeR ? forgeSet(p.slope!).orm : blankForge();
    u.uSkHvTex.value ??= blankForge();
    Object.assign(shader.uniforms, u);
    shader.uniforms.uSkSunTint = worldLight.sunTint;
    shader.uniforms.uSkSkyTint = worldLight.skyTint;
    shader.uniforms.uWet = wetShared.uWet;
    shader.uniforms.uPuddle = wetShared.uPuddle;
    shader.uniforms.uRain = wetShared.uRain;
    shader.uniforms.uSkWetTime = windShared.uSkTime;
    shader.uniforms.uSkMaskOff = WATER_ALPHA;
    shader.uniforms.uDeckWetness = toonShared.deckWet;
    shader.uniforms.uCausticsStrength = toonShared.caustics;
    shader.uniforms.uSkEnv = envShared.map;
    shader.uniforms.uEnvOn = toonShared.envOn;
    shader.uniforms.uEnvI = envShared.intensity;
    shader.uniforms.uEnvLow = toonShared.envLow;
    shader.uniforms.uEnvHigh = toonShared.envHigh;
    shader.uniforms.uSkHemiW = worldLight.hemiW;
    shader.uniforms.uSkIblW = worldLight.iblW;
    shader.uniforms.uSkBio = worldLight.bio;
    shader.uniforms.uSkSunW = worldLight.sunW;
    shader.uniforms.uSkSpecW = worldLight.specW;
    shader.uniforms.uSkDrySpec = worldLight.drySpec;
    shader.uniforms.uSkSat = worldLight.sat;
    shader.uniforms.uSkLampK = worldLight.lampK;
    shader.uniforms.uSkLampFill = worldLight.lampFill;
    shader.uniforms.uSkShore = worldLight.shore;
    Object.assign(shader.uniforms, whaleSea);
    fogUniforms(shader);
    if (p.fx) {
      shader.uniforms.uHit = p.fx.hit;
      shader.uniforms.uHitCol = p.fx.hitCol;
      shader.uniforms.uDissolve = p.fx.dissolve;
      shader.uniforms.uDissolveCol = p.fx.dissolveCol;
      shader.uniforms.uSkHeroK = p.fx.hero;
      shader.uniforms.uSkNear = p.fx.near;
    }
    // SK_PUDDLE immer: ob ein Boden Pfützen bildet, entscheidet `uPuddleAmt` (ohne den Schalter fiel der ganze Pfützen-Pfad weg)
    const defs = '#define SK_WORLD\n#define SK_MICRO\n#define SK_FORGE\n#define SK_PUDDLE\n' + cubeUvDefines() + (cap ? '#define SK_CAP\n' : '') + (p.fx ? '#define SK_FX\n' : '');
    let vs = shader.vertexShader
      .replace('#include <common>', defs + `#include <common>
attribute vec4 color;
varying vec4 vSkVc;
varying vec3 vSkWorld;
varying vec3 vSkLoc;
varying vec3 vSkObj;
varying vec3 vSkObjN;
attribute float aSkHv;
varying float vSkHv;
#ifdef SK_CAP
attribute float aEdge;
varying float vSkEdge;
#endif
#ifdef SK_FX
varying vec3 vSkFxPos;
#endif`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSkObjN = objectNormal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSkVc = color;
vSkHv = aSkHv;
vSkLoc = position;
vSkObj = position * length(modelMatrix[1].xyz);
#ifdef SK_CAP
vSkEdge = aEdge;
#endif
#ifdef SK_FX
vSkFxPos = position;
#endif
{ vec4 skWp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
skWp = instanceMatrix * skWp;
#endif
vSkWorld = (modelMatrix * skWp).xyz; }`);
    // Pflanzen und Tuch wiegen sich im Wind (Gewicht je Eckpunkt in aWind, siehe render/wind.ts)
    if (isWind(mat)) {
      Object.assign(shader.uniforms, windShared);
      vs = vs.replace('#include <common>', '#include <common>\n' + WIND_PARS + WET_SKIN_VERT_PARS).replace(/(vSkWorld = \(modelMatrix \* skWp\)\.xyz; \})/, '$1\n' + WIND_VERTEX + WET_SKIN_VERT);
    }
    shader.vertexShader = vs;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', defs + `#include <common>
uniform int uSkSurf;
#define skSurf uSkSurf
float skRoughK = 1.0;float skRockK = 0.0;vec3 skRockG = vec3(0.0);
uniform float uSkVc;
uniform float uSkFlat;
uniform int uSkDet;
varying vec4 vSkVc;
varying vec3 vSkWorld;
varying vec3 vSkLoc;
uniform float uSkDeckK;
uniform float uDeckWetness;
uniform float uCausticsStrength;
uniform float uEnvOn;
uniform float uEnvI;
uniform vec3 uEnvLow;
uniform vec3 uEnvHigh;
uniform sampler2D uSkEnv;
uniform float uSkHemiW;
uniform float uSkIblW;
uniform vec4 uSkBio;
${SHORE_PH_GLSL}
uniform float uSkSunW;
uniform float uSkSpecW;
uniform float uSkDrySpec;
uniform float uSkSat;
uniform float uSkShore;
uniform float uSkLampK;
uniform float uSkLampFill;
vec3 skLampAmb = vec3(0.0);
uniform float uReflect;
uniform float uSkMaskOff;
uniform float uPuddleAmt;
uniform sampler2D uSkRock;
uniform vec3 uSkSlopeP;
uniform vec3 uSkSlopeC;
uniform float uSkSlopeOn;
${HARBOR_PARS_GLSL}${isWind(mat) ? WET_SKIN_PARS : ''}
#ifdef SK_CAP
varying float vSkEdge;
#endif
${WET_PARS}
float skShoreWet = 0.0;
${DETAIL_GLSL}
float skDetH = 0.0, skQ = 1.0;
float skDetA = 0.0;
${MICRO_PARS_GLSL}
#ifdef SK_FX
${FX_PARS_GLSL}
#endif`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n#ifdef SK_FX\nif (uDissolve > 0.0 && skFxNoise() < uDissolve) discard;\nif (uSkNear > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uSkNear) discard;\n#endif')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor *= mix(vec4(1.0), vSkVc, uSkVc);\nif (uSkRealP.x > 0.5) diffuseColor.rgb *= skRealTex(uSkRock, vSkObj, normalize(vSkObjN)).rgb * uSkRealP.y;\n' + WORLD_DETAIL_GLSL + HARBOR_COLOR_GLSL + (isWind(mat) ? WET_SKIN_COLOR : ''))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (uSkFlat > 0.5) normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WORLD_BUMP_GLSL + MICRO_FRAG_GLSL)
      .replace('#include <lights_physical_fragment>', WET_PRE_GLSL.replace('if (uPuddle > 0.002) {', 'if (uPuddle * uPuddleAmt > 0.002) {') + WORLD_WET_GLSL + '#include <lights_physical_fragment>')
      // Laternen: Punktlichter etwas kräftiger und mit weichem Lichthof (warme Lichtinseln auf Stegen, Mauern und Rümpfen);
      // Sonne/Mond (alle Richtungslichter samt CSM-Kaskaden) tragen das Welt-Licht über `uSkSunW`, damit Schlagschatten lesbar bleiben
      // 4.9.6c-3: mit DFG-Tabelle (`pbrLightsBegin`) – ohne sie hatte die Welt seit 4.9.6a keinen Glanz und keine Himmelsspiegelung
      .replace('#include <lights_fragment_begin>', pbrLightsBegin().split('directLight.color *= uSkSunW;').join('directLight.color *= uSkSunW * uSkSunTint;'))
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + WORLD_IBL_GLSL + 'irradiance += skLampAmb;\n')
      .replace('#include <opaque_fragment>', WORLD_OUT_GLSL + `#include <opaque_fragment>
if (uReflect > 0.0) gl_FragColor.a = mix(1.0 - 0.4 * clamp(uReflect, 0.0, 1.0), 1.0, uSkMaskOff);
if (skPud > 0.05) gl_FragColor.a = min(gl_FragColor.a, mix(1.0 - 0.38 * skPud, 1.0, uSkMaskOff));`);
  };
  const key = `sk-pbr-2${cap ? 'c' : ''}${p.fx ? 'f' : ''}`;
  mat.customProgramCacheKey = () => key + (isWind(mat) ? 'w' : '');
  // fehlende Attribute (Eckpunktfarbe, Wind, Wiesenrand) lesen sich als Weiß bzw. 0
  (mat as unknown as { defaultAttributeValues: Record<string, number[]> }).defaultAttributeValues = { color: [1, 1, 1, 1], aWind: [0], aEdge: [0], aSkHv: [0] };
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 4.9.6c-2 – Hero-Figuren in der Spielwelt mit echtem PBR: MeshStandardMaterial mit den GLB-Karten (Farbe, Normale, Rauheit/Metall/AO aus der
// ORM-Karte), dasselbe Welt-Licht wie Häuser und Schiffe (Sonne `sunW`, Halbkugel `hemiW`, Hafen-Himmelskarte als IBL, Laternen, CSM-Schatten).
// Von der Figuren-Fassung bleiben nur Dinge, die das PBR-Modell nicht selbst kann: Gesichts-Ebene (Augen, Brauen, Lippen), Feinrelief und
// Strähnen, Rauheits-Bereiche je Oberfläche, Haut-Streuung, anisotroper Haarglanz, ein leises Kantenlicht, Treffer/Auflösen und die Kantenmaske.
// Editor, Face-Off und Bühnen bleiben beim Toon-Pfad (Studio-Look C2/C2.5 unverändert). Ein Programm für alle Hero-Teile, der Bart ein zweites.
// ---------------------------------------------------------------------------------------------------------------------------------------

/** Sonne/Mond und Laternen wie die Welt (`patchWorld`): Sonnen-Gewicht und Laternen-Hof auf das direkte Licht (CSM-Fassung des Chunks) */
function worldLightsBegin(): string {
  return ShaderChunk.lights_fragment_begin
    .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\tdirectLight.color *= uSkLampK;\n\t\tskLampAmb += directLight.color * uSkLampFill;')
    .split('getDirectionalLightInfo( directionalLight, directLight );').join('getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= uSkSunW;')
    .split('getDirectionalLightInfo( directionalLights[0], directLight );').join('getDirectionalLightInfo( directionalLights[0], directLight );\n\t\tdirectLight.color *= uSkSunW;');
}

/**
 * 4.9.6c-2 – DFG-Tabelle für PBR-Glanz: der CSM-Baustein aus three/examples (`render/csm.ts` ersetzt damit `lights_fragment_begin` global) stammt
 * aus der Zeit vor r18x und setzt weder `material.dfg` noch `material.multiScatteringCompensation` – beide blieben 0, jedes Standard-Material
 * verlor damit seinen gesamten Glanz (Sonne UND Umgebungsspiegelung; Metall wurde schwarz). Hero-Figuren (4.9.6c-2) und Welt (`patchWorld`,
 * 4.9.6c-3) holen den Block aus dem Kern nach; jedes neue PBR-Material mit dem CSM-Baustein braucht ihn ebenso.
 */
const DFG_GLSL = /* glsl */ `
#ifdef STANDARD
  material.dfg = texture2D( dfgLUT, vec2( material.roughness, saturate( dot( geometryNormal, geometryViewDir ) ) ) ).rg;
  material.multiScatteringCompensation = 1.0 + material.specularColorBlended * ( 1.0 / max( material.dfg.x + material.dfg.y, 1e-3 ) - 1.0 );
#endif
`;
function pbrLightsBegin(): string {
  const src = worldLightsBegin();
  // der Kern-Baustein setzt die Tabelle selbst (falls CSM einmal aus ist) – dann nichts doppelt
  if (src.includes('material.dfg =')) return src;
  return src.replace('IncidentLight directLight;', DFG_GLSL + 'IncidentLight directLight;');
}

/**
 * Direktes Licht der Hero-Figuren: PBR (`RE_Direct_Physical`) mit drei Ausnahmen – Haar (weiches Lambert + zwei anisotrope Bänder nach
 * Kajiya-Kay statt der runden GGX-Keule), Auge (nie heller als die Haut ringsum: es sitzt in der Höhle) und Haut (Streuung unter der Oberfläche:
 * Rot greift weiter um die Form als Blau – warmer Saum an der Hell-Dunkel-Grenze). Verdeckung im Gesicht dämpft auch das direkte Licht.
 */
const HERO_DIRECT_GLSL = /* glsl */ `
#undef RE_Direct
void RE_Direct_Hero( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight skDl = directLight;
  skDl.color *= mix(1.0, skFaceAO, 0.45);
  vec3 N = geometryNormal, L = skDl.direction, V = geometryViewDir;
  float nl = dot(N, L);
  if (skSurf == 5) {
    float skLam = clamp((nl + 0.18) / 1.18, 0.0, 1.0);
    reflectedLight.directDiffuse += skLam * skDl.color * BRDF_Lambert(material.diffuseContribution);
    vec3 skHN = normalize(mix(N, normalize(vSkSph), 0.45));
    vec3 skUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 skT = skUp - skHN * dot(skUp, skHN);
    float skTl = dot(skT, skT);
    if (skTl > 0.003) {
      skT *= inversesqrt(skTl);
      vec3 skH = normalize(L + V);
      float skJit = (skHairH - 0.5) * 2.2;
      vec3 skT1 = normalize(skT + skHN * (-0.42 + skJit * 0.07));
      vec3 skT2 = normalize(skT + skHN * (-0.7 + skJit * 0.12));
      float skD1 = dot(skT1, skH), skD2 = dot(skT2, skH);
      float skB1 = pow(sqrt(max(1.0 - skD1 * skD1, 1e-4)), 90.0);
      float skB2 = pow(sqrt(max(1.0 - skD2 * skD2, 1e-4)), 16.0);
      float skStr = smoothstep(0.25, 0.85, skHairH);
      float skVis = smoothstep(0.0, 0.5, clamp(dot(skHN, V), 0.0, 1.0)) * smoothstep(0.003, 0.1, skTl) * smoothstep(-0.1, 0.35, nl);
      vec3 skC1 = mix(vec3(0.78, 0.75, 0.7), material.diffuseColor * 3.0 + 0.04, 0.35);
      reflectedLight.directSpecular += skDl.color * skVis * uSkGloss * (skC1 * skB1 * 0.2 * (0.5 + 0.5 * skStr) + material.diffuseColor * skB2 * 0.5 * (0.6 + 0.4 * skStr));
    }
    return;
  }
  if (skSurf == 1 && skEyeK > 0.5) {
    float skSkinL = clamp((dot(skSkinNv, L) + 0.22) / 1.22, 0.0, 1.0) * 1.2 + 0.04;
    skDl.color *= min(1.0, skSkinL / max(nl, 1e-3)) * smoothstep(-0.12, 0.22, dot(skSkinNv, L));
  }
  RE_Direct_Physical(skDl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  if (skSurf == 1 && skEyeK < 0.5) {
    vec3 skW3 = vec3(0.3, 0.15, 0.08);
    vec3 skL3 = clamp((vec3(nl) + skW3) / (1.0 + skW3), 0.0, 1.0);
    reflectedLight.directDiffuse += max(skL3 - vec3(clamp(nl, 0.0, 1.0)), 0.0) * skDl.color * BRDF_Lambert(material.diffuseContribution);
  }
}
#define RE_Direct RE_Direct_Hero
`;

/** Rauheit je Oberfläche (aus der Karte in den Bereich des echten Materials gelegt), Metall-Pixel glatt, Nässe; vor der Beleuchtung */
const HERO_ROUGH_GLSL = /* glsl */ `
  {
    float skR0 = min(roughnessFactor * skRoughK, 1.0);
    float skRs = skR0;
    if (skSurf == 1) skRs = skEyeK > 0.5 ? 0.14 : mix(${hr('skin', 0)}, ${hr('skin', 1)}, smoothstep(0.15, 1.0, skR0));
    else if (skSurf == 2) skRs = mix(${hr('cloth', 0)}, ${hr('cloth', 1)}, smoothstep(0.45, 1.0, skR0));
    else if (skSurf == 3) skRs = mix(${hr('leather', 0)}, ${hr('leather', 1)}, smoothstep(0.3, 1.0, skR0));
    else if (skSurf == 4) skRs = mix(0.3, 0.48, smoothstep(0.3, 1.0, skR0));
    else if (skSurf == 5) skRs = mix(${hr('hair', 0)}, ${hr('hair', 1)}, smoothstep(0.2, 1.0, skR0));
    roughnessFactor = mix(skRs, mix(0.22, 0.38, smoothstep(0.2, 0.9, skR0)), smoothstep(0.25, 0.65, metalnessFactor));
    // Regen: nasse Haut, Leder und Haare glänzen; Stoff saugt sich voll und bleibt matter (aber dunkler)
    float skWetH = max(uWet * 0.6, skWetK * 0.5) * (1.0 - skEyeK);
    roughnessFactor = mix(roughnessFactor, 0.16, skWetH * (skSurf == 2 ? 0.35 : 1.0));
    diffuseColor.rgb *= 1.0 - skWetK * 0.22 * (1.0 - metalnessFactor) * (skSurf == 1 ? 0.3 : 1.0);
  }
`;

/** Bildbasierte Beleuchtung aus der Hafen-Himmelskarte (wie die Welt), mit Spiegel-Verdeckung nach unten, im Gesicht und im Haar */
const HERO_IBL_GLSL = /* glsl */ `
  {
    vec3 skNw = inverseTransformDirection(geometryNormal, viewMatrix);
    vec3 skRv = reflect(-geometryViewDir, geometryNormal);
    skRv = inverseTransformDirection(normalize(mix(skRv, geometryNormal, material.roughness * material.roughness)), viewMatrix);
    // was nach unten spiegelt, sieht den eigenen Körper und den Boden, nicht den hellen Himmel; Augenhöhlen und Nasenunterseite sehen wenig Himmel
    float skSpK = (1.0 - (1.0 - smoothstep(-0.55, 0.12, skRv.y)) * mix(0.8, 0.5, material.metalness)) * mix(1.0, skFaceAO, 0.8);
    if (skSurf == 5) skSpK *= 0.3;
    if (skSurf == 1 && skEyeK > 0.5) skSpK *= 0.7 * (1.0 - 0.7 * smoothstep(0.1, 0.7, skRv.y));
    vec3 skRad;
    if (uEnvOn > 0.5) {
      irradiance *= uSkHemiW;
      iblIrradiance += PI * textureCubeUV(uSkEnv, skNw, 1.0).rgb * uEnvI * uSkIblW;
      skRad = textureCubeUV(uSkEnv, skRv, material.roughness).rgb * uEnvI * uSkSpecW;
    } else {
      skRad = mix(uEnvLow, uEnvHigh, clamp(skRv.y * 0.5 + 0.5, 0.0, 1.0)) * uEnvI * uSkSpecW;
    }
    // kein blaues Aufleuchten der Haare: die Himmelsspiegelung nimmt den Farbton des Haars an
    if (skSurf == 5) {
      float skHl = max(dot(material.diffuseColor, vec3(0.2126, 0.7152, 0.0722)), 0.02);
      skRad = dot(skRad, vec3(0.2126, 0.7152, 0.0722)) * mix(vec3(1.0), min(material.diffuseColor / skHl, vec3(2.0)), 0.5);
    }
    radiance += skRad * skSpK;
    irradiance += skLampAmb;
    irradiance *= skFaceAO;
    iblIrradiance *= skFaceAO;
  }
`;

/** Breite des Seltenheits-Saums in Metern (rund 2 % der Figurenbreite) */
const SEAM_W = 0.008;
/** Ausgabe: Schulter fürs diffuse Licht, Glanzdeckel (Auge unter Weiß), warmer Hautsaum, leises Kantenlicht, Front-Aufhellung, Treffer, Seltenheits-Saum */
const HERO_OUT_GLSL = /* glsl */ `
  {
    vec3 skD = totalDiffuse;
    float skL0 = dot(skD, vec3(0.2126, 0.7152, 0.0722));
    if (skL0 > ${LIT_KNEE}) { float skX = skL0 - ${LIT_KNEE}; skD *= (${LIT_KNEE} + skX / (1.0 + skX * ${LIT_SHOULDER})) / skL0; }
    vec3 skS = totalSpecular;
    float skSl = max(max(skS.r, skS.g), skS.b);
    float skCap = (skSurf == 1 && skEyeK > 0.5) ? 0.9 : 6.0;
    if (skSl > skCap) skS *= skCap / skSl;
    outgoingLight = skD + skS + totalEmissiveRadiance;
    vec3 skV = normalize(vViewPosition);
    float skNdv = clamp(dot(normal, skV), 0.0, 1.0);
    if (skSurf == 1) skNdv = mix(skNdv, 1.0, skEyeK);
    float skEdge = 1.0 - skNdv;
    #if NUM_DIR_LIGHTS > 0
      vec3 skLd = directionalLights[0].direction;
      vec3 skLc = directionalLights[0].color * uSkSunW;
    #else
      vec3 skLd = vec3(0.0, 1.0, 0.0);
      vec3 skLc = vec3(0.0);
    #endif
    // warmer Saum der Haut: Licht scheint im Gegen- und Seitenlicht durch Ohren, Nasenflügel und Hals
    if (skSurf == 1) {
      float skBack = pow(clamp(dot(skV, -skLd), 0.0, 1.0), 3.0) * skEdge * skEdge;
      float skSide = skEdge * skEdge * skEdge * clamp(dot(normal, skLd) * 0.6 + 0.4, 0.0, 1.0);
      outgoingLight += diffuseColor.rgb * vec3(1.0, 0.42, 0.26) * skLc * (skBack * 0.3 + skSide * 0.12) * skFaceAO * (1.0 - skEyeK);
    }
    // leises Kantenlicht (zwei feste Lichter im Blickraum hinter der Figur): die Silhouette hebt sich vor jeder Kulisse ab
    float skKey = clamp(dot(normal, normalize(vec3(0.62, 0.45, -0.64))) * 0.9 + 0.2, 0.0, 1.0);
    float skFill = clamp(dot(normal, normalize(vec3(-0.7, 0.25, -0.66))) * 0.9 + 0.15, 0.0, 1.0);
    float skRoomK = 1.0 - 0.8 * smoothstep(0.5, 1.0, dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
    vec3 skRimT = skSurf == 5 ? diffuseColor.rgb / max(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.02) : mix(diffuseColor.rgb, vec3(1.0), 0.6);
    outgoingLight += skRimT * (uHeroRim * skKey + uHeroFill * skFill) * skEdge * skEdge * smoothstep(0.15, 0.6, skEdge) * uRimAmount * uSkHeroK * 0.72 * skRoomK;
    // weiche Aufhellung von der Kamera her: Gesicht und Kleidung bleiben im Gegenlicht lesbar
    outgoingLight += diffuseColor.rgb * (1.0 - metalnessFactor * 0.7) * uHeroFront * (0.4 + 0.6 * skNdv) * skFaceAO * 0.5;
    // Treffer: Fresnel-Randlicht; Auflösen: glühender Rand an der Schwelle
    outgoingLight += uHitCol * (pow(skEdge, 3.0) * 2.4 + 0.1) * max(uHit, 0.0);
    // 6.0 – Seltenheits-Saum (uHit negativ, Character.setSeam): nur ein ${SEAM_W * 100} cm schmaler Streifen an der äußersten Kante von Kleidung
    // und Ausrüstung. Abstand zur Kante aus der Krümmung (0,5 · ndv / |∇ndv|), Haut und Haar bleiben unverfälscht, Helligkeit folgt dem Licht
    if (uHit < 0.0 && skSurf != 1 && skSurf != 5) {
      float skSn = clamp(dot(nonPerturbedNormal, skV), 0.0, 1.0);
      float skSp = max(max(abs(dFdx(vViewPosition.x)), abs(dFdy(vViewPosition.y))), 1e-6);
      float skSd = 0.5 * skSn / max(length(vec2(dFdx(skSn), dFdy(skSn))), 1e-4) * skSp;
      float skSk = (1.0 - smoothstep(${SEAM_W * 0.45}, ${SEAM_W}, skSd)) * (1.0 - smoothstep(0.26, 0.4, skSn)) * min(1.0, ${SEAM_W} / skSp);
      outgoingLight = mix(outgoingLight, uHitCol * (0.07 + 1.35 * dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), skSk * min(-uHit, 1.0));
    }
    if (uDissolve > 0.0) {
      float skDe = 1.0 - smoothstep(0.0, 0.07, skFxNoise() - uDissolve);
      outgoingLight = mix(outgoingLight, uDissolveCol * 3.0, skDe);
    }
  }
`;

interface HeroPatch {
  surf: number; cavity: number; relief: number; gloss: number; rim: number; mask: boolean; hairC: [number, number, number] | null;
  forge: ForgeKind | null; forgeScale: number; forgeTex: ToonOptions['forgeTex'] | null; face: FaceUniforms | null; fx: ToonFxUniforms | null;
  tint: ClothTintUniforms | null; push: [number, number] | null;
}

function patchHero(mat: MeshStandardMaterial, p: HeroPatch) {
  const fxU = p.fx ?? NO_FX;
  const R = p.forge ? FORGE_RECIPES[p.forge] : null;
  const ft = p.forgeTex;
  const u = {
    uSkSurf: { value: p.surf },
    uSkCavity: { value: p.cavity },
    uSkRelief: { value: p.relief },
    uSkReal: { value: 1 },
    uSkGloss: { value: p.gloss },
    uSkMaskK: { value: p.mask ? 1 : 0 },
    uRimAmount: { value: p.rim },
    uHairC: { value: new Vector3(...(p.hairC ?? [0, 0, 0])) },
    uSkForgeP: { value: new Vector4(1 / p.forgeScale, ft ? ft.depth : R?.depth ?? 0, ft ? ft.rough : R?.rough ?? 0.5, ft || R ? 1 : 0) },
    uSkForgeOn: { value: ft || R ? 1 : 0 },
    uSkDeckK: { value: 0 },
    uSkPush: { value: new Vector2(...(p.push ?? [0, 0])) },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.uniforms.uSkForge = { value: ft ? ft.tex : p.forge ? forgeSet(p.forge).orm : blankForge() };
    shader.uniforms.uWet = wetShared.uWet;
    shader.uniforms.uPuddle = wetShared.uPuddle;
    shader.uniforms.uRain = wetShared.uRain;
    shader.uniforms.uSkWetTime = windShared.uSkTime;
    shader.uniforms.uSkMaskOff = WATER_ALPHA;
    shader.uniforms.uDeckWetness = toonShared.deckWet;
    shader.uniforms.uSkEnv = envShared.map;
    shader.uniforms.uEnvOn = toonShared.envOn;
    shader.uniforms.uEnvI = envShared.intensity;
    shader.uniforms.uEnvLow = toonShared.envLow;
    shader.uniforms.uEnvHigh = toonShared.envHigh;
    shader.uniforms.uSkHemiW = worldLight.hemiW;
    shader.uniforms.uSkIblW = worldLight.iblW;
    shader.uniforms.uSkSunW = worldLight.sunW;
    shader.uniforms.uSkSpecW = worldLight.specW;
    shader.uniforms.uSkLampK = worldLight.lampK;
    shader.uniforms.uSkLampFill = worldLight.lampFill;
    shader.uniforms.uHeroRim = toonShared.heroRim;
    shader.uniforms.uHeroFill = toonShared.heroFill;
    shader.uniforms.uHeroFront = toonShared.heroFront;
    shader.uniforms.uHit = fxU.hit;
    shader.uniforms.uHitCol = fxU.hitCol;
    shader.uniforms.uDissolve = fxU.dissolve;
    shader.uniforms.uDissolveCol = fxU.dissolveCol;
    shader.uniforms.uSkHeroK = fxU.hero;
    shader.uniforms.uSkNear = fxU.near;
    Object.assign(shader.uniforms, clothTintUniforms(p.tint));
    const fu = p.face ?? NO_FACE;
    shader.uniforms.uSkFaceOn = fu.on;
    shader.uniforms.uSkFaceTex = fu.tex;
    shader.uniforms.uSkFaceBox = fu.box;
    shader.uniforms.uSkEyeC = fu.eyeC;
    shader.uniforms.uSkEyeShape = fu.eyeShape;
    shader.uniforms.uSkIris = fu.iris;
    shader.uniforms.uSkGaze = fu.gaze;
    shader.uniforms.uSkBrow = fu.brow;
    shader.uniforms.uSkBrowTh = fu.browTh;
    shader.uniforms.uSkBrowIn = fu.browIn;
    shader.uniforms.uSkBrowOut = fu.browOut;
    shader.uniforms.uSkBrowCol = fu.browCol;
    shader.uniforms.uSkShadowC = fu.shadow;
    shader.uniforms.uSkLip = fu.lip;
    shader.uniforms.uSkMouth = fu.mouth;
    shader.uniforms.uSkPaint = fu.paint;
    shader.uniforms.uSkMark = fu.mark;
    shader.uniforms.uSkFaceCan = fu.can;
    shader.uniforms.uSkEye2 = fu.eye2;
    shader.uniforms.uSkStub = fu.stub;
    shader.uniforms.uSkFace2 = fu.face2;
    fogUniforms(shader);
    const defs = '#define SK_HERO_PBR\n#define SK_CHAR\n#define SK_MICRO\n#define SK_FORGE\n#define SK_FX\n' + cubeUvDefines();
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform vec3 uHairC;
uniform vec2 uSkPush;
varying vec3 vSkSph;
varying vec3 vSkHairP;
varying vec3 vSkObj;
varying vec3 vSkObjN;
varying vec3 vSkFxPos;`)
      .replace('#include <project_vertex>', PUSH_GLSL)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvSkObjN = objectNormal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkFxPos = position;\nvSkObj = position * length(modelMatrix[1].xyz);')
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n{ vec3 skSph = position - uHairC;\nvSkHairP = skSph;\n#ifdef USE_SKINNING\nskSph = (skinMatrix * vec4(skSph, 0.0)).xyz;\n#endif\nvSkSph = normalMatrix * skSph; }');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', defs + `#include <common>
uniform int uSkSurf;
#define skSurf uSkSurf
float skRoughK = 1.0;float skRockK = 0.0;
uniform float uSkGloss;
uniform float uSkMaskK;
uniform float uSkMaskOff;
uniform float uRimAmount;
uniform vec3 uHeroRim;
uniform vec3 uHeroFill;
uniform vec3 uHeroFront;
uniform float uDeckWetness;
uniform float uSkDeckK;
uniform float uEnvOn;
uniform float uEnvI;
uniform vec3 uEnvLow;
uniform vec3 uEnvHigh;
uniform sampler2D uSkEnv;
uniform float uSkHemiW;
uniform float uSkIblW;
uniform float uSkSunW;
uniform float uSkSpecW;
uniform float uSkLampK;
uniform float uSkLampFill;
vec3 skLampAmb = vec3(0.0);
varying vec3 vSkSph;
varying vec3 vSkHairP;
float skHairH = 0.5;
float skMetalK = 1.0;
float skMetalDim = 0.8;
float skMetalNow = 0.0;
float skMetalL() { return skMetalNow * skMetalK; }
${FACE_PARS_GLSL}
${CLOTH_TINT_PARS_GLSL}
${WET_PARS}
float skShoreWet = 0.0;
uniform vec2 uSkPush;
${MICRO_PARS_GLSL}
${FX_PARS_GLSL}`)
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + HERO_DIRECT_GLSL)
      .replace('#include <clipping_planes_fragment>', ONE_SIDED_GLSL + '\nif (uDissolve > 0.0 && skFxNoise() < uDissolve) discard;\nif (uSkNear > 0.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uSkNear) discard;')
      // Gesichts-Ebene vor dem Feinrelief (Augen und Lippen nehmen dessen Rauheit mit)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + CLOTH_TINT_FRAG_GLSL + FACE_FRAG_GLSL)
      // schwache Werte der Metall-Karte (Goldknöpfe, Kettenringe) werden klar zu Metall
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = smoothstep(0.08, 0.42, metalnessFactor);\nskMetalNow = metalnessFactor;')
      // Gold auf Stoff behält einen Teil seiner matten Eigenfarbe (es spiegelte sonst nur den dunklen Abendhimmel und würde schwarz)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + MICRO_FRAG_GLSL + '\nmetalnessFactor *= skMetalK * (skMetalDim < 0.5 ? 0.62 : 1.0);\n')
      .replace('#include <lights_physical_fragment>', WET_PRE_GLSL + HERO_ROUGH_GLSL + '#include <lights_physical_fragment>')
      .replace('#include <lights_fragment_begin>', pbrLightsBegin())
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + HERO_IBL_GLSL)
      .replace('#include <opaque_fragment>', HERO_OUT_GLSL + `#include <opaque_fragment>
gl_FragColor.a = mix(gl_FragColor.a, mix((skSurf <= 1 || skSurf == 5 || skSurf == 6) ? ${CLEAN_ALPHA.toFixed(3)} : ${CHAR_ALPHA.toFixed(3)}, 1.0, uSkMaskOff), uSkMaskK);`);
  };
  mat.customProgramCacheKey = () => 'sk-hero-2';
}

/** Toon-Material im Anime-Stil (gecacht – gleiche Optionen ergeben dasselbe Material). */
/** Welt (4.9.6a): MeshStandardMaterial; Figuren und Ausrüstung: MeshToonMaterial */
export type ToonMaterial = MeshToonMaterial | MeshStandardMaterial;

/** Eckpunktfarben eines Toon-Materials (Welt-Materialien lesen sie über eine Uniform, nicht über three.js `vertexColors`) */
export function usesVertexColors(m: Material): boolean {
  const u = (m.userData as { skVc?: boolean }).skVc;
  return u ?? !!(m as Material & { vertexColors?: boolean }).vertexColors;
}

export function toon(opts: ToonOptions | ColorRepresentation): ToonMaterial {
  const o: ToonOptions = typeof opts === 'object' && opts !== null && 'color' in (opts as object) ? (opts as ToonOptions) : { color: opts as ColorRepresentation };
  const unique = !!o.unique;
  const tex = (t: Texture | null | undefined) => t?.uuid ?? null;
  const key = unique ? '' : JSON.stringify({
    ...o, color: new Color(o.color).getHex(), emissive: o.emissive !== undefined ? new Color(o.emissive).getHex() : 0,
    map: tex(o.map), normalMap: tex(o.normalMap), aoMap: tex(o.aoMap), roughnessMap: tex(o.roughnessMap), metalnessMap: tex(o.metalnessMap),
    forgeTex: o.forgeTex ? `${o.forgeTex.tex.uuid}|${o.forgeTex.depth}|${o.forgeTex.rough}` : null,
    // Gesichts-Werte gehören einer Figur: solche Materialien sind immer `unique` (hier nur, damit der Schlüssel keine Texturen serialisiert)
    face: o.face ? 'face' : null,
  });
  const hit = unique ? undefined : cache.get(key);
  if (hit) return hit;
  // Metall und Rauheit: bisherige Glanz-Materialien (spec ≥ 0,8: Klingen, Rüstung, Gold, Kanonen) werden zu Metall
  const spec = o.spec ?? 0;
  const metal = o.metalness ?? (spec >= 0.8 ? 1 : 0);
  const surfRough: Partial<Record<Surface, number>> = { skin: 0.55, cloth: 0.9, leather: 0.5, hair: 0.6, eye: 0.2 };
  const rough = o.roughness ?? (o.surface && metal === 0 && surfRough[o.surface] !== undefined ? surfRough[o.surface]! : metal > 0 ? (spec >= 1 ? 0.3 : 0.42) : 0.85);
  const fx: ToonFxUniforms | undefined = o.fx
    ? { hit: { value: 0 }, hitCol: { value: new Color(1, 1, 1) }, dissolve: { value: 0 }, dissolveCol: { value: new Color(1.0, 0.45, 0.12) }, hero: { value: 1 }, near: { value: 0 } }
    : undefined;
  // PBR-Schmiede (4.4A): Figuren-Stoff und -Leder, Metall ohne eigene Reliefkarte und ausdrücklich gewählte Sätze
  const forge: ForgeKind | null = o.forge ?? (o.surface === 'cloth' || o.micro === 'cloth' ? 'stoff' : o.surface === 'leather' || o.micro === 'leather' ? 'leder' : metal > 0 && !o.normalMap && !o.surface ? 'stahl' : null);
  // 4.9.6c-2 – Hero-Figur in der Spielwelt: echtes PBR mit den GLB-Karten (Editor und Bühnen kommen ohne `heroPbr` hierher nie)
  if (o.surface && o.heroPbr) {
    const hm = new MeshStandardMaterial({
      color: o.color, map: o.map ?? null, emissive: o.emissive ?? 0x000000, side: o.side ?? FrontSide,
      transparent: o.transparent ?? false, opacity: o.opacity ?? 1, normalMap: o.normalMap ?? null, vertexColors: o.vertexColors ?? false,
      aoMap: o.aoMap ?? null, aoMapIntensity: o.aoMapIntensity ?? 1, roughness: rough, metalness: metal,
      roughnessMap: o.roughnessMap ?? null, metalnessMap: o.metalnessMap ?? null,
    });
    if (o.normalMap) { const s = o.normalScale ?? 1; hm.normalScale.set(s, o.normalFlipY ? -s : s); }
    if (o.layer) { hm.polygonOffset = true; hm.polygonOffsetFactor = -o.layer; hm.polygonOffsetUnits = -4 * o.layer; }
    const surf = SURF_ID[o.surface];
    const realHair = surf === 5;
    patchHero(hm, {
      surf,
      cavity: o.cavity ?? (realHair ? 0.7 : [0, 0.05, 0.2, 0.26, 0.12, 0, 0, 0.3][surf]),
      relief: o.relief ?? (realHair ? 0.75 : [0, 0.35, 0.7, 0.7, 0.5, 0, 0, 0.8][surf]),
      gloss: o.gloss ?? 1, rim: o.rim ?? 1, mask: !o.transparent, hairC: o.hairC ?? null,
      forge, forgeScale: o.forgeScale ?? (forge ? FORGE_RECIPES[forge].tile : 1), forgeTex: o.forgeTex ?? null,
      face: o.face ?? null, fx: fx ?? null, tint: o.tint ?? null, push: o.push ?? null,
    });
    optsOf.set(hm, o);
    if (fx) fxOf.set(hm, fx);
    hm.userData.toon = true;
    hm.userData.heroPbr = true;
    ensureCsm(hm);
    if (unique) return hm;
    cache.set(key, hm);
    return markShared(hm);
  }
  // 4.9.6a – Welt: echtes PBR-Material (Figuren, Ausrüstung mit Borten/Ringeln und Gesichter bleiben beim Figuren-Shader)
  if (!o.surface && !o.trim && !(o.ringel ?? 0) && !o.face) {
    const wm = new MeshStandardMaterial({
      color: o.color, map: o.map ?? null, emissive: o.emissive ?? 0x000000, side: o.side ?? FrontSide,
      transparent: o.transparent ?? false, opacity: o.opacity ?? 1, normalMap: o.normalMap ?? null,
      aoMap: o.aoMap ?? null, aoMapIntensity: o.aoMapIntensity ?? 1, roughness: rough, metalness: metal,
      roughnessMap: o.roughnessMap ?? null, metalnessMap: o.metalnessMap ?? null,
    });
    if (o.normalMap) { const s = o.normalScale ?? 1; wm.normalScale.set(s, o.normalFlipY ? -s : s); }
    if (o.layer) { wm.polygonOffset = true; wm.polygonOffsetFactor = -o.layer; wm.polygonOffsetUnits = -4 * o.layer; }
    const flat = !!o.flatShading && o.detail !== 'stone' && o.detail !== 'tile' && o.detail !== 'plaster';
    patchWorld(wm, {
      detail: o.detail, vc: !!o.vertexColors, flat, deck: o.deck ?? 0, reflect: o.reflect ?? 0, puddles: o.puddles ?? 0,
      surf: o.micro ? SURF_ID[o.micro] : forge ? SURF_ID.forge : metal > 0 && !o.normalMap ? SURF_ID.steel : -1,
      forge, forgeScale: o.forgeScale ?? (forge ? FORGE_RECIPES[forge].tile : 1),
      slope: o.slopeRock ?? null, slopeColor: o.slopeColor !== undefined ? new Color(o.slopeColor) : null, fx,
    });
    wm.userData.skVc = !!o.vertexColors;
    wm.userData.skFlat = flat;
    const rk = realKindOf(o);
    if (rk) { wm.userData.skReal = rk; const rs = realSets.get(rk); if (rs) applyReal(wm, rs); }
    optsOf.set(wm, o);
    if (fx) fxOf.set(wm, fx);
    wm.userData.toon = true;
    ensureCsm(wm);
    if (unique) return wm;
    cache.set(key, wm);
    return markShared(wm);
  }
  const mat = new MeshToonMaterial({
    color: o.color,
    map: o.map ?? null,
    gradientMap: TOON_RAMP,
    emissive: o.emissive ?? 0x000000,
    side: o.side ?? FrontSide,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    vertexColors: o.vertexColors ?? false,
    normalMap: o.normalMap ?? null,
    aoMap: o.aoMap ?? null,
    aoMapIntensity: o.aoMapIntensity ?? 1,
  });
  if (o.normalMap) { const s = o.normalScale ?? 1; mat.normalScale.set(s, o.normalFlipY ? -s : s); }
  // Stein, Ziegel und Putz brauchen die exakten Eckpunkt-Normalen (die Muster rechnen mit Weltkoordinaten bis 3000 m: aus Pixel-Ableitungen
  // schwankte die Richtung und das Mauerwerk kritzelte). Flache Flächen bringen ihre Normalen aus dem Modell mit.
  if (o.flatShading && o.detail !== 'stone' && o.detail !== 'tile' && o.detail !== 'plaster') (mat as any).flatShading = true;
  if (o.layer) { mat.polygonOffset = true; mat.polygonOffsetFactor = -o.layer; mat.polygonOffsetUnits = -4 * o.layer; }
  patch(mat, spec, o.rim ?? 1, o.detail, {
    forge, forgeScale: o.forgeScale ?? (forge ? FORGE_RECIPES[forge].tile : 1), forgeTex: o.forgeTex ?? null,
    slope: o.slopeRock ?? null, slopeColor: o.slopeColor !== undefined ? new Color(o.slopeColor) : null,
    deck: o.deck ?? 0,
    rough, metal, roughMap: o.roughnessMap ?? null, metalMap: o.metalnessMap ?? null,
    // Spiegelungen nur, wo sie sichtbar sind: Metall oder glatte Flächen (Eis, Lack). Figuren tragen den Pfad immer und schalten ihn
    // über uSkEnvK (ein Programm für alle Figuren-Oberflächen)
    env: !!o.surface || metal > 0 || rough < 0.75 || !!o.metalnessMap,
    envOn: metal > 0 || rough < 0.75 || !!o.metalnessMap,
    fx,
    reflect: o.reflect ?? 0,
    puddles: o.puddles ?? 0,
    ringel: o.ringel ?? 0,
    trim: !!o.trim,
    // Feinrelief: Figuren-Oberfläche, ausdrücklich gewählt (micro) oder bei Metall ohne eigene Reliefkarte gekratzter Stahl
    // Welt-Oberflächen mit Schmiede-Satz (auch Metalle) teilen einen Programmpfad (weniger Shader-Varianten beim Start)
    surf: o.surface ? SURF_ID[o.surface] : o.micro ? SURF_ID[o.micro] : forge ? SURF_ID.forge : metal > 0 && !o.normalMap ? SURF_ID.steel : -1,
    char: !!o.surface,
    eyeUv: o.eyeUv ?? null,
    hairC: o.hairC ?? null,
    // undurchsichtige Figurenteile melden sich bei der Kantenerkennung ab (durchscheinende mischen ihr Alpha)
    mask: !!o.surface && !o.transparent && !(o.reflect ?? 0) && !(o.puddles ?? 0),
    real: o.real ?? 0,
    face: o.face ?? null,
    tint: o.tint ?? null, push: o.push ?? null,
    relief: o.relief, cavity: o.cavity, envK: o.envK, gloss: o.gloss, core: o.core,
  });
  optsOf.set(mat, o);
  if (fx) fxOf.set(mat, fx);
  mat.userData.toon = true;
  ensureCsm(mat);
  if (unique) return mat;
  cache.set(key, mat);
  return markShared(mat);
}

/** Alle zwischengespeicherten Toon-Materialien (z. B. um Schatten-Schalter umzustellen) */
export function forEachToon(fn: (m: ToonMaterial) => void) {
  for (const m of cache.values()) fn(m);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 4.9.6d – echte Oberflächen an Bauten (Poly Haven, CC0): Mauerstein, Putz, Ton- und Schieferdächer, Fachwerk-Balken. Die Bauten haben keine
// UV; der Welt-Shader projiziert Farbe und AO/Rauheit/Höhe im Objektraum (`skRealTex`). Alles läuft über Uniforms und Texturen im
// Material-Objekt: kein neues Programm, kein Neuübersetzen. Die Sätze lädt der Hafen nach dem Hauptmenü (`world/harbor496d.ts`).
// ---------------------------------------------------------------------------------------------------------------------------------------

export type RealKind = 'stein' | 'putz' | 'ziegel' | 'schiefer' | 'balken' | 'koralle' | 'terrakotta' | 'marmor' | 'gewebe';
/** Ein Satz: Farbe (sRGB, Mittel ≈ 1/gain), Karte R = 1, G = Rauheit, B = Höhe (ohne Alpha); Kantenlänge in Metern, Rauheits-Mittel, Relieftiefe (m) */
export interface RealSurface { color: Texture; ormh: Texture; size: number; gain: number; rough: number; depth: number }

/** Welche echte Oberfläche ein Welt-Material bekommt (Bodenbeläge mit `layer` behalten ihr Muster) */
function realKindOf(o: ToonOptions): RealKind | null {
  if (o.realKind) return o.realKind;
  if (o.layer || o.map) return null;
  if (o.detail === 'stone') return 'stein';
  if (o.detail === 'plaster') return 'putz';
  if (o.detail === 'tile') { const c = new Color(o.color); return c.b >= c.r * 0.92 ? 'schiefer' : 'ziegel'; }
  if (o.forge === 'fachwerk') return 'balken';
  return null;
}

function applyReal(m: Material, s: RealSurface) {
  const u = worldU.get(m);
  if (!u) return;
  u.uSkDet.value = 0;
  u.uSkSurf.value = SURF_ID.forge;
  u.uSkForgeOn.value = 1;
  u.uSkCavity.value = 0.3;
  u.uSkRelief.value = 0.8;
  u.uSkForgeP.value.set(1 / s.size, s.depth, s.rough, 1);
  u.uSkForge.value = s.ormh;
  u.uSkRock.value = s.color;
  u.uSkRealP.value.set(1, s.gain, 0, 0);
}
/** Die Uniforms aus `patchWorld`, die eine echte Oberfläche setzt */
interface RealUniforms {
  uSkDet: { value: number }; uSkSurf: { value: number }; uSkForgeOn: { value: number }; uSkCavity: { value: number }; uSkRelief: { value: number };
  uSkForgeP: { value: Vector4 }; uSkForge: { value: Texture | null }; uSkRock: { value: Texture | null }; uSkRealP: { value: Vector4 };
}

/** Echte Oberflächen übernehmen: alle Welt-Materialien der Art (auch später angelegte) tauschen Muster gegen die Sätze */
export function setRealSurfaces(sets: Partial<Record<RealKind, RealSurface>>) {
  for (const k of Object.keys(sets) as RealKind[]) realSets.set(k, sets[k]!);
  forEachToon((m) => {
    const k = m.userData.skReal as RealKind | undefined;
    const rs = k ? realSets.get(k) : undefined;
    if (rs) applyReal(m, rs);
  });
}

/** 4.9.6e-1c – Werte des Hafen-Feinschliffs (alle optional, neutral = aus) */
export interface HarborLook {
  /** Himmelslicht und Spiegelung (envMapIntensity): matt 0,35 – 0,5, Metall/Nasses bleiben voll */
  env?: number;
  /** abblätternder Putz: Anteil 0 … 1, Bruchstein-Satz (Farbe), dessen Helligkeit und Kantenlänge (m) */
  peel?: number; peelTex?: Texture | null; peelGain?: number; peelSize?: number;
  /** 6.0: Nahkachel (Boden und Fels aus Aufnahmen) mit Stärke, nur ohne Putz: sie nutzt dessen Textur-Platz (NEAR_GLSL). Der Textur-Behälter darf später gefüllt werden */
  near?: { tex: { value: Texture | null }; k: number };
  /** Boden: Farbspiel und nasse Flecken nach Attribut `aSkHv` */
  ground?: number;
  /** Sockel-Schmutz nach Attribut `aSkHv` (1 am Boden); unter 0: Rückstreuung im Schatten (−1 … 0, Gelände und Laub der Inseln), unter −0,7 scheint die Sonne durch (Blätter); 1 + Schmutz: beides (Mauern der Inseln) */
  grime?: number;
  /** Sättigung (1 = unverändert) */
  sat?: number;
  /** Rauheit nasser Flecken */
  wetRough?: number;
  /**
   * 4.9.8c-4: eigener Laternen-Hof (sonst der Welt-Wert `worldLight.lampFill`, 0,3). Der Hof ist richtungslos und geht durch Wände; an den
   * starken Schiffslichtern (Heck-Laterne, Deck-Laterne, je 40 – 60) ließ er den Heckspiegel von innen grell orange leuchten. 0 = nur
   * echtes Licht nach Einfallswinkel.
   */
  lampFill?: number;
  /** 6.0: Schmiede-Relief in eigener Größe: Kantenlänge und Tiefe (m), Dunkelung der Vertiefungen, Anteil am Licht (`forgeScale` allein dehnt nur das Muster und macht es flach) */
  relief?: { tile: number; depth: number; cavity: number; k: number };
  /** 6.0: nasse Haut eines großen Meerestiers (Wal): Runzeln aus der Nähe, ablaufendes Wasser, spülender Schaumsaum (`wetSkin.ts`); 0,3 = nur der Lichtsaum in der Leuchtenden See (Delfin, Fisch) */
  skin?: boolean | number;
}
interface HarborU { uSkSkin?: { value: number }; uSkHv: { value: Vector4 }; uSkHv2: { value: Vector4 }; uSkHvTex: { value: Texture | null }; uSkLampFill?: { value: number }; uSkForgeP?: { value: Vector4 }; uSkCavity?: { value: number }; uSkRelief?: { value: number } }
/**
 * Eigene Kopie eines Welt-Materials mit eigenen Feinschliff-Werten (gleicher Programm-Schlüssel, kein neues Programm): das Grundmaterial aus dem
 * Toon-Cache (geteilt mit Menü, Inseln, Editor-Bühnen) bleibt unberührt. Wieder aufrufbar auf einer Kopie (neue Werte überschreiben).
 */
export function harborMaterial<T extends Material>(src: T, look: HarborLook): T {
  const c = cloneToon(src);
  const hv: HarborU = {
    uSkHv: { value: new Vector4(look.env ?? 1, look.peel ?? 0, look.ground ?? 0, look.grime ?? 0) },
    uSkHv2: { value: new Vector4(look.sat ?? 1, look.peelGain ?? 1, 1 / Math.max(0.1, look.peelSize ?? 1), look.wetRough ?? 0.2) },
    uSkHvTex: look.near?.tex ?? { value: look.peelTex ?? null },
  };
  if (look.near) hv.uSkHv2.value.z = -look.near.k;
  if (look.skin) hv.uSkSkin = { value: +look.skin };
  if (look.lampFill != null) hv.uSkLampFill = { value: look.lampFill };
  if (look.relief) { const R = look.relief, f = optsOf.get(src as unknown as ToonMaterial)?.forge; hv.uSkForgeP = { value: new Vector4(1 / R.tile, R.depth, f ? FORGE_RECIPES[f].rough : 0.5, 1) }; hv.uSkCavity = { value: R.cavity }; hv.uSkRelief = { value: R.k }; }
  const base = c.onBeforeCompile;
  c.onBeforeCompile = (sh, r) => {
    base.call(c, sh, r);
    hv.uSkHvTex.value ??= blankForge();
    Object.assign(sh.uniforms, hv);
  };
  return c;
}

/** Kopie eines Toon-Materials, die Anime-Shading und Schatten-Schalter behält (clone() verliert beides) */
export function cloneToon<T extends Material>(src: T): T {
  const c = src.clone() as T;
  c.onBeforeCompile = src.onBeforeCompile;
  c.customProgramCacheKey = src.customProgramCacheKey;
  // clone() kopiert userData als JSON: die Zusätze (Funktionen) ausdrücklich mitnehmen
  if ((src.userData as { skExtra?: unknown }).skExtra) (c.userData as { skExtra?: unknown }).skExtra = (src.userData as { skExtra?: unknown }).skExtra;
  c.defines = { ...(src.defines ?? {}) };
  const wu = worldU.get(src);
  if (wu) worldU.set(c, wu);
  const dav = (src as { defaultAttributeValues?: unknown }).defaultAttributeValues;
  if (dav) (c as { defaultAttributeValues?: unknown }).defaultAttributeValues = dav;
  ensureCsm(c);
  return c;
}
