// 4.9.8c-8: fünf wiederverwendbare Meshy-Architektur-Bausteine für alle sieben Gold-Master-Klassen (Geländer, Schanzkleid-Knie, Gold-Fries der
// Stufe 5, Taurolle, Gräting). Je Grafikstufe EIN Satz (Teil des Schiffs-Kits, geteilt von allen Schiffen); je Schiffsmodell ein `InstancedMesh`
// je Baustein und Rolle, gesetzt nach den Befestigungspunkten aus Blender (`modules` in `src/data/gm/<klasse>_mounts.json`, gmship_evo.py).
//
// Programme: das Material folgt genau dem Rezept der instanzierten Hafen-Modelle (`harbor496d.ts`: Toon mit Farb-, Normalen-, Rauheits- und
// Metallkarte, `harborMaterial`, ohne Eckpunktfarbe) – das Instanz-Programm (samt Schatten-Fassung) steht im Hafen ohnehin, also +0 Programme.
// Metall je Rolle als Wert: die Metallkarte ist ein geteiltes weißes Texel (gleiche Programm-Belegung, Metall = Uniform).
import { type BufferGeometry, DataTexture, Euler, InstancedMesh, Matrix4, type Material, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, RGBAFormat, NoColorSpace, type Texture, Vector3 } from 'three';
import { preload } from '../../core/preload';
import { markShared, releaseOwned } from '../../render/dispose';
import { harborMaterial, toon } from '../../render/toon';

export const SHIP_MODULES = {
  balustrade: 'kit_balustrade_ornate',
  knee: 'kit_bulwark_knee_carved',
  filigree: 'kit_gold_filigree_trim_t5',
  coil: 'kit_rope_coil_rigging',
  grating: 'kit_deck_grating_ornate',
  // 4.9.8c-13: Achterdeck-Ausstattung (Meshy, 512-px-WebP): Mahagoni-Oberlicht, Fernrohr auf Standfuß, Fässer mit Truhe – Lage setzt `buildShip`
  skylight: 'kit_skylight_ornate',
  spyglass: 'kit_spyglass_pedestal',
  cargo: 'kit_cargo_barrels_chest',
} as const;
export type ModuleKind = keyof typeof SHIP_MODULES;
export const MODULE_KINDS = Object.keys(SHIP_MODULES) as ModuleKind[];

/** Instanz: [x, y, z, rx, ry, rz, sx, sy, sz] im Schiffsraum, Euler-Reihenfolge YXZ */
export type ModuleMount = readonly number[];
export type ModuleMounts = Partial<Record<ModuleKind, readonly ModuleMount[]>>;

/** Metall und Rauheit je Rolle (Rauheit = Faktor auf den ORM-Kanal; Gold-Fries 0,92 / 0,26 im Mittel laut Vorgabe) */
export const MODULE_PBR: Record<string, { metal: number; roughMin: number; roughMax: number }> = {
  pm_wood: { metal: 0, roughMin: 0.68, roughMax: 1.6 },
  pm_iron: { metal: 0.85, roughMin: 0.42, roughMax: 1.6 },
  pm_gold: { metal: 0.92, roughMin: 0.26, roughMax: 1.2 },
};
/** Himmelslicht wie die Hafen-Modelle (nur Uniform) */
const MODULE_ENV = 0.45;
/** Der Gold-Fries gehört zur Rumpf-Stufe 5 (wie `evo_gold`) */
export const moduleOn = (kind: ModuleKind, hullTier: number) => kind !== 'filigree' || hullTier >= 5;

export interface ModulePart { geo: BufferGeometry; mat: Material; role: string }
export interface ModuleSet {
  tier: 'ultra' | 'high';
  parts: Map<ModuleKind, ModulePart[]>;
  tris: Map<ModuleKind, number>;
  textures: Texture[];
  bytes: number;
}

let whiteTex: DataTexture | null = null;
function white(): DataTexture {
  if (whiteTex) return whiteTex;
  const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return (whiteTex = markShared(t));
}

const moduleFile = (kind: ModuleKind, tier: 'ultra' | 'high') => `${import.meta.env.BASE_URL}assets/ships/props/${SHIP_MODULES[kind]}_${tier}.glb`;

function texBytes(t: Texture): number {
  const img = t.image as { width?: number; height?: number } | undefined;
  return (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34;
}
function geoBytes(g: BufferGeometry): number {
  let b = g.index ? g.index.array.byteLength : 0;
  for (const k of Object.keys(g.attributes)) b += (g.attributes[k] as { array: ArrayLike<number> & { byteLength: number } }).array.byteLength;
  return b;
}

async function loadModule(kind: ModuleKind, tier: 'ultra' | 'high', set: ModuleSet) {
  const g = await preload.loader.loadAsync(moduleFile(kind, tier));
  g.scene.updateMatrixWorld(true);
  const parts: ModulePart[] = [];
  const matOf = new Map<Material, Material>();
  const seen = new Set<Texture>();
  let tris = 0;
  g.scene.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    m.geometry.dispose();
    for (const k of ['color', 'tangent', 'uv1', 'uv2', 'uv3']) if (geo.getAttribute(k)) geo.deleteAttribute(k);
    geo.computeBoundingSphere();
    markShared(geo);
    tris += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
    const src = m.material as MeshStandardMaterial;
    let mat = matOf.get(src);
    if (!mat) {
      const pbr = MODULE_PBR[src.name] ?? MODULE_PBR.pm_wood;
      const orm = (src.roughnessMap ?? src.metalnessMap) as Texture | null;
      for (const t of [src.map, src.normalMap, orm]) if (t && !seen.has(t)) { seen.add(t); markShared(t); set.textures.push(t); }
      const base = toon({
        color: '#ffffff', map: src.map ?? undefined, normalMap: src.normalMap ?? undefined, normalScale: Math.abs(src.normalScale?.x ?? 1), normalFlipY: (src.normalScale?.y ?? 1) < 0,
        roughnessMap: orm ?? undefined, metalnessMap: white(),
        roughness: Math.min(pbr.roughMax, Math.max(pbr.roughMin, src.roughness)), metalness: pbr.metal,
      });
      mat = markShared(harborMaterial(base, { env: MODULE_ENV }));
      matOf.set(src, mat);
    }
    parts.push({ geo, mat, role: src.name });
  });
  for (const m of matOf.keys()) m.dispose();
  set.parts.set(kind, parts);
  set.tris.set(kind, Math.round(tris));
}

/** Satz einer Grafikstufe laden (alle fünf Bausteine parallel; ein fehlender Baustein bleibt still leer) */
export async function loadShipModules(tier: 'ultra' | 'high'): Promise<ModuleSet> {
  const set: ModuleSet = { tier, parts: new Map(), tris: new Map(), textures: [], bytes: 0 };
  await Promise.all(MODULE_KINDS.map((k) => loadModule(k, tier, set).catch((e: unknown) => { console.warn('Schiffs-Baustein fehlt:', k, e); })));
  let b = 0;
  for (const t of set.textures) b += texBytes(t);
  for (const ps of set.parts.values()) for (const p of ps) b += geoBytes(p.geo);
  set.bytes = Math.round(b);
  return set;
}

export function disposeShipModules(set: ModuleSet) {
  const geos: BufferGeometry[] = [], mats = new Set<Material>();
  for (const ps of set.parts.values()) for (const p of ps) { geos.push(p.geo); mats.add(p.mat); }
  releaseOwned({ geos, mats: [...mats], textures: set.textures });
  set.parts.clear();
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ'), _p = new Vector3(), _s = new Vector3();

/** Matrix einer Instanz (Schiffsraum) */
export function moduleMatrix(r: ModuleMount, out: Matrix4 = _m): Matrix4 {
  _q.setFromEuler(_e.set(r[3], r[4], r[5], 'YXZ'));
  return out.compose(_p.set(r[0], r[1], r[2]), _q, _s.set(r[6], r[7], r[8]));
}

/**
 * Bausteine eines Schiffsmodells aufstellen: je Baustein und Rolle ein Instanz-Netz in `parent` (Nah-Stufe des Schiffs). Geometrie und Material
 * sind geteilt (`markShared`), `disposeObject` gibt nur die Instanz-Puffer frei.
 */
export function placeModules(parent: Object3D, set: ModuleSet | null, mounts: ModuleMounts | undefined, hullTier: number): InstancedMesh[] {
  const out: InstancedMesh[] = [];
  if (!set || !mounts) return out;
  for (const kind of MODULE_KINDS) {
    const list = mounts[kind];
    const parts = set.parts.get(kind);
    if (!list?.length || !parts?.length || !moduleOn(kind, hullTier)) continue;
    for (const part of parts) {
      const im = new InstancedMesh(part.geo, part.mat, list.length);
      for (let i = 0; i < list.length; i++) im.setMatrixAt(i, moduleMatrix(list[i]));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = kind !== 'filigree';
      im.receiveShadow = true;
      im.userData.noOutline = true;
      im.userData.shipModule = kind;
      im.matrixAutoUpdate = false;
      im.name = `modul:${kind}:${part.role}`;
      parent.add(im);
      out.push(im);
    }
  }
  return out;
}
