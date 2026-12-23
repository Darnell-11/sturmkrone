// 4.9.6d / 4.9.6e – Hafen-Dateien von Ankerglück: Meshy-Modelle aus dem Pool und Poly-Haven-Oberflächen
//
// `loadHarbor496d` lädt NACH dem Hauptmenü die 23 Modelle (headless gebaut von tools/blender/harbor496d/build_harbor496d.py: reduziert, UV
// erhalten oder neu gebacken, Meter-Maßstab, Drehpunkt unten mittig) und die Oberflächen (scripts/textures/build_harbor_textures.py) über den
// AssetStreamingPool – vor dem Menü fließt kein Byte davon, nichts liegt im Vorab-Paket des Service Workers.
//
// Seit 4.9.6e setzt `world/anker/` die Großinsel daraus zusammen (`ankerBuild` in ankerTown.ts): Gelände aus dem vorab gebackenen Höhenfeld,
// Stadt aus fünf instanzierten Modul-Typen, Mauer und Festungs-Kap, drei begehbare Innenräume, Markt, Kai, Lagune. Die Modelle stehen als
// Instanz-Netze (ein Programm für alle), die echten Oberflächen der Bauten meldet `setRealSurfaces` an (nur Uniforms). Orte stehen als Daten in
// `data/ankerIsland.ts` (`ANKER_SPOTS`, `ANKER_NPC`, `ANKER_PIERS` …), Maße der Modelle in `HARBOR_DIMS`. Das Wasser des Löwenbrunnens baut
// `buildLionFountainWater` (world/fountain.ts, gleicher Effekt-Shader wie der alte Brunnen: kein neues Programm). Das alte Schmiede-Modell
// (N2) ist entfernt – die Meister-Schmiede ist ein begehbarer Modulbau mit Esse und Amboss.

import {
  Color, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, 
  type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial, type Texture } from 'three';
import { preload } from '../core/preload';
import { assetPool, geometryBytes } from '../core/assetStreamingPool';
import { harborMaterial, toon, type HarborLook, type RealKind, type RealSurface } from '../render/toon';
import { markWind } from '../render/wind';
import { BufferAttribute, DoubleSide } from 'three';

const BASE = `${import.meta.env.BASE_URL}assets/world/harbor_496d/`;

export type HarborAsset = 'brunnen' | 'fels' | 'wrack' | 'treibholz' | 'baumstamm' | 'wurzel' | 'fass' | 'kiste' | 'kanone' | 'poller' | 'fontaene'
  | 'amboss' | 'anker' | 'esse' | 'gewuerzstand' | 'hocker' | 'karren' | 'krug' | 'ruderboot' | 'segelboot' | 'segelboot2' | 'tisch' | 'tresen'
  // 4.9.6e-1b: 28 Modelle aus dem Pool (Inventar Teil 1b)
  | 'frangipani' | 'efeu' | 'farn' | 'dschungelbaum' | 'kokospalme' | 'blockhuette' | 'kolonialhaus' | 'strohhuette' | 'toskanahaus' | 'keramikstand' | 'galgen' | 'fleischerstand' | 'anschlagbrett' | 'eisentruhe' | 'prunktruhe' | 'steinkamin' | 'kronleuchter' | 'wandregal' | 'banner' | 'tafel' | 'feuerstelle' | 'werkbank' | 'waffenstaender' | 'kerzen' | 'kelch' | 'engel' | 'lesepult' | 'kirchenbank'
  // 4.9.6e-1d: Kathedralen-Fenster und Mikro-Deko (Inventar Teil 1d)
  | 'gotikfenster' | 'rosette' | 'backwaren' | 'getreidesaecke' | 'brotkorb' | 'holzschrank' | 'wandfesseln' | 'buecherregal';
export const HARBOR_ASSETS: readonly HarborAsset[] = ['brunnen', 'fels', 'wrack', 'treibholz', 'baumstamm', 'wurzel', 'fass', 'kiste', 'kanone', 'poller', 'fontaene',
  'amboss', 'anker', 'esse', 'gewuerzstand', 'hocker', 'karren', 'krug', 'ruderboot', 'segelboot', 'segelboot2', 'tisch', 'tresen',
  'frangipani', 'efeu', 'farn', 'dschungelbaum', 'kokospalme', 'blockhuette', 'kolonialhaus', 'strohhuette', 'toskanahaus', 'keramikstand', 'galgen', 'fleischerstand', 'anschlagbrett', 'eisentruhe', 'prunktruhe', 'steinkamin', 'kronleuchter', 'wandregal', 'banner', 'tafel', 'feuerstelle', 'werkbank', 'waffenstaender', 'kerzen', 'kelch', 'engel', 'lesepult', 'kirchenbank',
  'gotikfenster', 'rosette', 'backwaren', 'getreidesaecke', 'brotkorb', 'holzschrank', 'wandfesseln', 'buecherregal'];

/** Maße der Modelle in Metern: Breite (x), Tiefe (z), Höhe (Blender-Bericht qa_tmp/496d/assets/report.json; Drehpunkt unten mittig) */
export const HARBOR_DIMS: Record<HarborAsset, readonly [number, number, number]> = {
  brunnen: [2.43, 1.65, 2.6], fels: [3.21, 3.22, 3.0], wrack: [30, 13.38, 19.93], treibholz: [3.14, 3.2, 1.78], baumstamm: [3.8, 2.5, 1.84],
  wurzel: [2.6, 1.77, 1.62], fass: [0.875, 0.875, 1.0], kiste: [0.94, 0.94, 0.9], kanone: [2.42, 1.27, 1.3], poller: [1.32, 1.2, 1.6],
  fontaene: [4.4, 4.4, 3.84],
  // 4.9.6e (qa_tmp/496e1/assets/report.json)
  amboss: [1.05, 0.49, 0.53], anker: [2.17, 0.35, 2.8], esse: [2.8, 1.38, 2.56], gewuerzstand: [2.72, 1.34, 2.68], hocker: [0.63, 0.65, 0.76], karren: [4.2, 1.82, 1.76],
  krug: [0.18, 0.14, 0.17], ruderboot: [4.2, 1.65, 1.0], segelboot: [7.0, 2.06, 5.42], segelboot2: [8.0, 2.33, 5.52], tisch: [1.61, 1.61, 0.76], tresen: [5.0, 2.96, 2.24],
  // 4.9.6e-1b (qa_tmp/496e1b/assets/report.json)
  frangipani: [3.405, 3.068, 4.6], efeu: [1.37, 0.926, 3.2], farn: [1.771, 1.96, 1.118], dschungelbaum: [9.33, 6.837, 11.0], kokospalme: [6.144, 6.273, 8.352], blockhuette: [5.503, 7.2, 5.445], kolonialhaus: [10.5, 6.302, 9.829], strohhuette: [9.0, 5.755, 7.227], toskanahaus: [9, 7.098, 7.825], keramikstand: [3.4, 2.265, 2.251], galgen: [4.643, 4.927, 4.4], fleischerstand: [3.4, 1.645, 2.328], anschlagbrett: [2.617, 1.005, 2.5], eisentruhe: [1.15, 0.69, 0.808], prunktruhe: [1.05, 0.663, 0.778], steinkamin: [2.122, 1.372, 2.9], kronleuchter: [1.4, 1.212, 1.449], wandregal: [2, 0.55, 1.795], banner: [1.097, 0.217, 2.8], tafel: [3.2, 2.25, 1.324], feuerstelle: [1.7, 1.666, 0.34], werkbank: [2.1, 1.474, 1.486], waffenstaender: [1.9, 0.779, 1.956], kerzen: [0.458, 0.461, 0.5], kelch: [0.177, 0.177, 0.34], engel: [1.315, 0.748, 2.5], lesepult: [1.115, 0.691, 1.35], kirchenbank: [3.4, 1.07, 1.542],
  // 4.9.6e-1d (qa_tmp/496e1d/assets/report.json)
  gotikfenster: [2.267, 0.692, 4.8], rosette: [2.222, 0.244, 4.8], backwaren: [0.95, 0.855, 0.183], getreidesaecke: [1.35, 1.268, 0.535], brotkorb: [0.62, 0.522, 0.415],
  holzschrank: [1.304, 0.438, 2.05], wandfesseln: [1.041, 0.572, 1.15], buecherregal: [1.912, 0.761, 2.15],
};

/** Zahlen des Umbaus (Maßstäbe, Abstände, Tönungen) */
export const HARBOR = {
  /** Löwenbrunnen in der Platzmitte: Kollider (Achteck 4,4 m, Eckpfosten bis 2,38 m – mit dem Figurenradius dicht) */
  fountainR: 2.3,
  /** 4.9.6e-1c: Brunnen ×1,45 (Becken ≈ 6,4 m, Höhe ≈ 5,6 m) auf zwei Achteck-Stufen (Außenradius 5,3 / 4,35 m, je 0,25 m) */
  fountain: { scale: 1.45, step: 0.25, tier1: 5.3, tier2: 4.35 },
  /** Kanonen-Rohr zeigt im Modell nach −x: Drehung, damit es aufs Meer (−z der Stadt) zeigt */
  cannonYaw: -Math.PI / 2,
  /** Steg: Höhe der Bohlen, halbe Breite */
  pierY: 1.65, pierHw: 2.5,
  /** Wiese (Decke, Hang) und Strand der Hafeninsel: gedecktes Oliv statt Neon-Grün, warmer Sand statt fast Weiß */
  meadow: '#7E8650', meadow2: '#747C48', sand: '#E6CEA0',
  /** Tönung (Endmittel der Farbe, linear) für Steg-Bohlen und Pflaster */
  plankTint: '#958069',
  /** 4.9.6e-1c: dunkleres, kontrastreiches Natursteinpflaster (vorher #9C9486; das Farbspiel kommt aus `harborMaterial`, ground = 1) */
  cobbleTint: '#7F776B',
  /** Rauheit wie 4.9.6c-3 (trockenes Holz und Pflaster matt): Ziel-Mittel ÷ Mittel der Rauheitskarte */
  plankRough: 0.82,
  /** Pflaster wie `COBBLE_ROUGH` in town.ts (0,84) */
  cobbleRough: 0.84,
  /** Relieftiefe (m) der Projektions-Sätze an Bauten (4.9.6e-1b: Bruchstein, Putz, Holz × 1,5 – tiefere Fugen und Maserung im Streiflicht) */
  depth: { stein: 0.045, putz: 0.006, ziegel: 0.03, schiefer: 0.014, balken: 0.009, koralle: 0.018, terrakotta: 0.01, marmor: 0.0012, gewebe: 0.0035 } as Record<RealKind, number>,
  /** 4.9.6e-1b: Normalen-Stärke von Steg-Bohlen und Pflaster (vorher 1 / 1,1) und der Meshy-Modelle aus Holz/Stein/Putz */
  plankNormal: 1.45, cobbleNormal: 1.55, modelNormal: 1.4,
} as const;

export interface ModelPart { geo: BufferGeometry; mat: Material }
interface SetInfo { size: number; gain: number; rough: number; uv: boolean }
export interface HarborAssets {
  models: Map<HarborAsset, ModelPart[]>;
  surfaces: Partial<Record<RealKind, RealSurface>>;
  plank: Material;
  cobble: Material;
  textures: Texture[];
  bytes: number;
}

/** Update 6.0: Farbkarte des Bruchsteins ohne den hellen Quader, der auf großen Mauern alle 2,5 m wiederkehrte (`tools/world/retouch_stone600.py`) */
const REAL_COLOR: Partial<Record<RealKind, string>> = { stein: '../../islands_600/bruchstein_c' };
const texLoader = new TextureLoader();
async function tex(name: string, color: boolean): Promise<Texture> {
  const t = await texLoader.loadAsync(`${BASE}tex/${name}.webp`);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** 4.9.6e-1b: Pflanzen im Passatwind – Ausschlag an der Spitze (m bei voller Windstärke); Gewicht wächst mit (Höhe ÷ Modellhöhe)^1,6 */
export const HARBOR_WIND: Partial<Record<HarborAsset, number>> = { kokospalme: 0.34, dschungelbaum: 0.22, frangipani: 0.12, farn: 0.09, efeu: 0.04 };

/**
 * 4.9.6e-1c – Feinschliff je Modell: der bunte Kolonialbau (Nr. 11) etwas entsättigt und gedämpft, damit er verwittert zu den Nachbarn passt;
 * Innenraum-Stücke (Kamin, Kronleuchter, Kerzen, Regal, Tresen, Tafel) fast ohne Himmelslicht
 */
export const HARBOR_MODEL_LOOK: Partial<Record<HarborAsset, HarborLook>> = {
  kolonialhaus: { sat: 0.68, grime: 0 },
  // 4.9.6e-1d (Tavernen-Fix): Möbel, die nur in der Taverne stehen, mit mehr Himmelslicht (lesbare Mitten und Kanten statt schwarzer Klumpen);
  // 4.9.6e-1e: die Schankfront (Tresen) noch einmal heller in Maserung und Kanten (0,42 → 0,8)
  steinkamin: { env: 0.3 }, kronleuchter: { env: 0.3 }, kerzen: { env: 0.2 }, wandregal: { env: 0.38 }, tresen: { env: 0.8 }, tafel: { env: 0.36 },
  hocker: { env: 0.36 }, tisch: { env: 0.36 }, krug: { env: 0.3 }, kirchenbank: { env: 0.3 }, lesepult: { env: 0.3 }, kelch: { env: 0.6 },
  // 4.9.6e-1d: Kathedralen-Fenster und Innen-Deko fast ohne Himmelslicht (kühl und schattig, die Glasfenster leuchten selbst)
  gotikfenster: { env: 0.22 }, rosette: { env: 0.2 }, holzschrank: { env: 0.4 }, buecherregal: { env: 0.22 }, wandfesseln: { env: 0.35 },
};

/** 4.9.6e-1e: Grundfarbe einzelner Modelle anheben (nur die Materialfarbe, kein neues Programm) – die Schankfront liegt im Gegenlicht der Fenster */
export const HARBOR_MODEL_GAIN: Partial<Record<HarborAsset, number>> = { tresen: 1.45 };

/**
 * 4.9.6e-Fix – „Elefantenfuß“ der Kokospalme (09): die Meshy-Textur ist am Stammfuß fast schwarz gebacken (Bildhelligkeit 26 – 64 statt ~112 für
 * v > 0,87 in der Stamm-Insel u < 0,16). Dort die Texturkoordinaten an v = 0,865 spiegeln: der Fuß trägt dieselbe helle Borke wie der Stamm
 * darüber, stetig und ohne Dehnung (gemessen mit `qa_tmp/496e_fix/palm_tex.js`)
 */
function mirrorTrunkFoot(geo: BufferGeometry): void {
  const uv = geo.attributes.uv, pos = geo.attributes.position;
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) if (pos.getY(i) < 1.6 && uv.getX(i) < 0.16 && uv.getY(i) > 0.865) uv.setY(i, 1.73 - uv.getY(i));
  uv.needsUpdate = true;
}

/** Modell als Teile (Geometrie in Modellraum, Material als Welt-Material über `toon`) */
async function model(id: HarborAsset): Promise<ModelPart[]> {
  const g = await preload.loader.loadAsync(`${BASE}${id}.glb`);
  g.scene.updateMatrixWorld(true);
  const parts: ModelPart[] = [];
  g.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (id === 'kokospalme') mirrorTrunkFoot(geo);
    const src = m.material as MeshStandardMaterial;
    const base = toon({
      color: '#ffffff', map: src.map, normalMap: src.normalMap, normalScale: Math.abs(src.normalScale?.x ?? 1) * HARBOR.modelNormal, normalFlipY: (src.normalScale?.y ?? 1) < 0,
      roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, roughness: src.roughnessMap ? 1 : src.roughness, metalness: src.metalnessMap ? 1 : 0,
    });
    // 4.9.6e-1c: eigene Kopie (der Toon-Cache bleibt unberührt) mit mattem Himmelslicht; Metall-Pixel behalten über die Metallkarte das volle Licht
    const mat = harborMaterial(base, { env: 0.45, ...HARBOR_MODEL_LOOK[id] });
    const gain = HARBOR_MODEL_GAIN[id];
    if (gain) (mat as unknown as { color?: { multiplyScalar(k: number): void } }).color?.multiplyScalar(gain);
    // 4.9.6e-1b: Blattkarten (glTF alphaMode MASK, z. B. Farn): ausgestanzt und beidseitig; Schatten stanzt three über alphaTest mit aus
    if (src.alphaTest > 0) { mat.alphaTest = 0.5; mat.side = DoubleSide; mat.shadowSide = DoubleSide; }
    const amp = HARBOR_WIND[id];
    if (amp) {
      const pos = geo.attributes.position, h = Math.max(0.1, HARBOR_DIMS[id][2]), w = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) w[i] = amp * Math.pow(Math.min(1, Math.max(0, pos.getY(i) / h)), 1.6);
      geo.setAttribute('aWind', new BufferAttribute(w, 1));
      markWind(base);  // das Grundmaterial: Programm-Schlüssel und Wind-Shader der Kopie fragen es ab
    }
    parts.push({ geo, mat });
  });
  return parts;
}

/**
 * 4.9.7a: Ladefortschritt des Hafen-Pakets (Dateien fertig / alle) für den Welt-Ladebildschirm – gezählt, wenn eine Datei wirklich geladen
 * und entpackt ist (kein geschätzter Balken)
 */
export const harborLoad = { done: 0, total: 1 + HARBOR_ASSETS.length + 9 * 2 + 6 };
const counted = <T>(p: Promise<T>): Promise<T> => p.then((v) => { harborLoad.done++; return v; });

/** Alles des Hafen-Umbaus laden (einmal, gehalten: Ankerglück ist angeheftet). `lite`: Steg und Pflaster in 1K */
export function loadHarbor496d(lite: boolean): Promise<HarborAssets> {
  return assetPool.get('harbor496d', async () => {
    harborLoad.done = 0;
    const sets = await counted((await fetch(`${BASE}tex/sets.json`)).json() as Promise<Record<string, SetInfo>>);
    const sfx = lite ? '_1k' : '';
    const [models, surf, uvTex] = await Promise.all([
      Promise.all(HARBOR_ASSETS.map(async (id) => [id, await counted(model(id))] as const)),
      Promise.all((['stein', 'putz', 'ziegel', 'schiefer', 'balken', 'koralle', 'terrakotta', 'marmor', 'gewebe'] as RealKind[]).map(async (k) => [k, await counted(tex(REAL_COLOR[k] ?? `${k}_c`, true)), await counted(tex(`${k}_m`, false))] as const)),
      Promise.all([tex(`planken_c${sfx}`, true), tex(`planken_n${sfx}`, false), tex('planken_m', false), tex(`pflaster_c${sfx}`, true), tex(`pflaster_n${sfx}`, false), tex('pflaster_m', false)].map(counted)),
    ]);
    const surfaces: Partial<Record<RealKind, RealSurface>> = {};
    const textures: Texture[] = [...uvTex];
    for (const [k, c, m] of surf) {
      const si = sets[k];
      surfaces[k] = { color: c, ormh: m, size: si.size, gain: si.gain, rough: si.rough, depth: HARBOR.depth[k] };
      textures.push(c, m);
    }
    // Steg: Bohlen quer über den Steg (Texturkoordinaten des Decks: 1 Einheit = 4 m quer, 2,56 m längs, siehe `deckUV`)
    const [pc, pn, pm, cc, cn, cm] = uvTex;
    const sp = sets.planken, sc = sets.pflaster;
    for (const t of [pc, pn, pm]) t.repeat.set(4 / sp.size, 2.56 / sp.size);
    // Pflaster: Straßen und Platz haben 1 Einheit = 3 m
    for (const t of [cc, cn, cm]) t.repeat.set(3 / sc.size, 3 / sc.size);
    const plank = toon({
      color: new Color(HARBOR.plankTint).multiplyScalar(sp.gain), map: pc, puddles: 0.6, normalMap: pn, normalScale: HARBOR.plankNormal,
      aoMap: pm, aoMapIntensity: 1, roughnessMap: pm, roughness: HARBOR.plankRough / sp.rough,
    });
    const cobble = toon({
      color: new Color(HARBOR.cobbleTint).multiplyScalar(sc.gain), map: cc, side: 2, puddles: 1, vertexColors: true, normalMap: cn, normalScale: HARBOR.cobbleNormal,
      aoMap: cm, aoMapIntensity: 1, roughnessMap: cm, roughness: HARBOR.cobbleRough / sc.rough,
    });
    const map = new Map<HarborAsset, ModelPart[]>(models);
    let bytes = 0;
    for (const parts of map.values()) for (const p of parts) bytes += geometryBytes(p.geo as never);
    for (const t of textures) { const im = t.image as { width?: number; height?: number }; bytes += (im.width ?? 0) * (im.height ?? 0) * 4 * 1.33; }
    return { models: map, surfaces, plank, cobble, textures, bytes };
  }, { scope: 'harbor', pin: true, bytes: (a) => a.bytes });
}
