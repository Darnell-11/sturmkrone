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
import { toon, type RealKind, type RealSurface } from '../render/toon';

const BASE = `${import.meta.env.BASE_URL}assets/world/harbor_496d/`;

export type HarborAsset = 'brunnen' | 'fels' | 'wrack' | 'treibholz' | 'baumstamm' | 'wurzel' | 'fass' | 'kiste' | 'kanone' | 'poller' | 'fontaene'
  | 'amboss' | 'anker' | 'esse' | 'gewuerzstand' | 'hocker' | 'karren' | 'krug' | 'ruderboot' | 'segelboot' | 'segelboot2' | 'tisch' | 'tresen';
export const HARBOR_ASSETS: readonly HarborAsset[] = ['brunnen', 'fels', 'wrack', 'treibholz', 'baumstamm', 'wurzel', 'fass', 'kiste', 'kanone', 'poller', 'fontaene',
  'amboss', 'anker', 'esse', 'gewuerzstand', 'hocker', 'karren', 'krug', 'ruderboot', 'segelboot', 'segelboot2', 'tisch', 'tresen'];

/** Maße der Modelle in Metern: Breite (x), Tiefe (z), Höhe (Blender-Bericht qa_tmp/496d/assets/report.json; Drehpunkt unten mittig) */
export const HARBOR_DIMS: Record<HarborAsset, readonly [number, number, number]> = {
  brunnen: [2.43, 1.65, 2.6], fels: [3.21, 3.22, 3.0], wrack: [30, 13.38, 19.93], treibholz: [3.14, 3.2, 1.78], baumstamm: [3.8, 2.5, 1.84],
  wurzel: [2.6, 1.77, 1.62], fass: [0.875, 0.875, 1.0], kiste: [0.94, 0.94, 0.9], kanone: [2.42, 1.27, 1.3], poller: [1.32, 1.2, 1.6],
  fontaene: [4.4, 4.4, 3.84],
  // 4.9.6e (qa_tmp/496e1/assets/report.json)
  amboss: [1.05, 0.49, 0.53], anker: [2.17, 0.35, 2.8], esse: [2.8, 1.38, 2.56], gewuerzstand: [2.72, 1.34, 2.68], hocker: [0.63, 0.65, 0.76], karren: [4.2, 1.82, 1.76],
  krug: [0.18, 0.14, 0.17], ruderboot: [4.2, 1.65, 1.0], segelboot: [7.0, 2.06, 5.42], segelboot2: [8.0, 2.33, 5.52], tisch: [1.61, 1.61, 0.76], tresen: [5.0, 2.96, 2.24],
};

/** Zahlen des Umbaus (Maßstäbe, Abstände, Tönungen) */
export const HARBOR = {
  /** Löwenbrunnen in der Platzmitte: Kollider (Achteck 4,4 m, Eckpfosten bis 2,38 m – mit dem Figurenradius dicht) */
  fountainR: 2.3,
  /** Kanonen-Rohr zeigt im Modell nach −x: Drehung, damit es aufs Meer (−z der Stadt) zeigt */
  cannonYaw: -Math.PI / 2,
  /** Steg: Höhe der Bohlen, halbe Breite */
  pierY: 1.65, pierHw: 2.5,
  /** Wiese (Decke, Hang) und Strand der Hafeninsel: gedecktes Oliv statt Neon-Grün, warmer Sand statt fast Weiß */
  meadow: '#7E8650', meadow2: '#747C48', sand: '#E2D2AC',
  /** Tönung (Endmittel der Farbe, linear) für Steg-Bohlen und Pflaster */
  plankTint: '#958069', cobbleTint: '#9C9486',
  /** Rauheit wie 4.9.6c-3 (trockenes Holz und Pflaster matt): Ziel-Mittel ÷ Mittel der Rauheitskarte */
  plankRough: 0.82,
  /** Pflaster wie `COBBLE_ROUGH` in town.ts (0,84) */
  cobbleRough: 0.84,
  /** Relieftiefe (m) der Projektions-Sätze an Bauten */
  depth: { stein: 0.03, putz: 0.004, ziegel: 0.025, schiefer: 0.012, balken: 0.006, koralle: 0.012, terrakotta: 0.008 } as Record<RealKind, number>,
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

const texLoader = new TextureLoader();
async function tex(name: string, color: boolean): Promise<Texture> {
  const t = await texLoader.loadAsync(`${BASE}tex/${name}.webp`);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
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
    const src = m.material as MeshStandardMaterial;
    const mat = toon({
      color: '#ffffff', map: src.map, normalMap: src.normalMap, normalScale: Math.abs(src.normalScale?.x ?? 1), normalFlipY: (src.normalScale?.y ?? 1) < 0,
      roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, roughness: 1, metalness: src.metalnessMap ? 1 : 0,
    });
    parts.push({ geo, mat });
  });
  return parts;
}

/** Alles des Hafen-Umbaus laden (einmal, gehalten: Ankerglück ist angeheftet). `lite`: Steg und Pflaster in 1K */
export function loadHarbor496d(lite: boolean): Promise<HarborAssets> {
  return assetPool.get('harbor496d', async () => {
    const sets = await (await fetch(`${BASE}tex/sets.json`)).json() as Record<string, SetInfo>;
    const sfx = lite ? '_1k' : '';
    const [models, surf, uvTex] = await Promise.all([
      Promise.all(HARBOR_ASSETS.map(async (id) => [id, await model(id)] as const)),
      Promise.all((['stein', 'putz', 'ziegel', 'schiefer', 'balken', 'koralle', 'terrakotta'] as RealKind[]).map(async (k) => [k, await tex(`${k}_c`, true), await tex(`${k}_m`, false)] as const)),
      Promise.all([tex(`planken_c${sfx}`, true), tex(`planken_n${sfx}`, false), tex('planken_m', false), tex(`pflaster_c${sfx}`, true), tex(`pflaster_n${sfx}`, false), tex('pflaster_m', false)]),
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
      color: new Color(HARBOR.plankTint).multiplyScalar(sp.gain), map: pc, puddles: 0.6, normalMap: pn, normalScale: 1,
      aoMap: pm, aoMapIntensity: 1, roughnessMap: pm, roughness: HARBOR.plankRough / sp.rough,
    });
    const cobble = toon({
      color: new Color(HARBOR.cobbleTint).multiplyScalar(sc.gain), map: cc, side: 2, puddles: 1, vertexColors: true, normalMap: cn, normalScale: 1.1,
      aoMap: cm, aoMapIntensity: 1, roughnessMap: cm, roughness: HARBOR.cobbleRough / sc.rough,
    });
    const map = new Map<HarborAsset, ModelPart[]>(models);
    let bytes = 0;
    for (const parts of map.values()) for (const p of parts) bytes += geometryBytes(p.geo as never);
    for (const t of textures) { const im = t.image as { width?: number; height?: number }; bytes += (im.width ?? 0) * (im.height ?? 0) * 4 * 1.33; }
    return { models: map, surfaces, plank, cobble, textures, bytes };
  }, { scope: 'harbor', pin: true, bytes: (a) => a.bytes });
}
