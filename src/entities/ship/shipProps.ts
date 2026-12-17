// 4.9.8c-4: Hero-Props der Gold-Master-Schiffe (14 Meshy-Modelle, normiert in tools/blender/build_meshy_props.py, gepackt mit
// tools/ships/build_props.mjs nach `public/assets/ships/props/<name>_ultra|high.glb`). Sie laden zusammen mit dem Schiffsmodell der Klasse
// (Pool `ship:<klasse>`, goldMasterModel.ts): beim Warmstart und am Hafen 0 B, entsorgt mit dem Modell.
//
// Vertrag mit dem Export:
//  - Materialien `pm_wood`/`pm_iron`/`pm_gold` (je Modell ein Albedo-, Normal- und ORM-Satz), `pm_glass` (dünnes Laternenglas);
//  - COLOR_0 = Umgebungsverdeckung (RGB, A = 1), Extras am Haupt-Knoten: `kind`, Flammenpunkt (`flame`, Glas `glassR`/`glassH`), Nabe
//    des Steuerrads (`hub`, Kind-Knoten `wheel`), Mündung und Rohrachse der Kanonen (`muzzle`, `axisY`, `length`), `bbox`;
//  - Halterpunkt im Ursprung (Heck-Laterne: Sockelboden, Wand-Laterne: Rückplatte z = 0, Hänge-Laterne: Öse y = 0, Kanone: Räder auf y = 0,
//    Mündung nach +Z), Maße in Metern.
//
// Keine neuen Shader-Programme: Holz, Eisen und Gold nutzen genau die Optionen des Gold-Master-Rumpfs (Metall und Rauheit sind Uniforms, eigene
// Texturen ändern das Programm nicht), das Glas ist das gemeinsame `lanternGlass` der Welt-Laternen.
import { BufferAttribute, type BufferGeometry, DoubleSide, type Group, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three';
import { preload } from '../../core/preload';
import type { QualityTier } from '../../data/qualityTiers';
import { markShared } from '../../render/dispose';
import { lanternGlass } from '../../render/lampMaterials';
import { toon } from '../../render/toon';

export const SHIP_PROP_IDS = [
  'lantern_stern_pedestal', 'lantern_wall_bracket', 'lantern_interior_hanging',
  'cannon_t1_rusty', 'cannon_t2_iron', 'cannon_t3_carronade', 'cannon_t4_bronze', 'cannon_t5_royal_gold',
  'prop_helm_wheel', 'prop_binnacle_compass', 'prop_ship_bell', 'prop_captain_chart_table', 'prop_captain_bookshelf', 'prop_stern_gold_crest_t5',
] as const;
export type ShipPropId = (typeof SHIP_PROP_IDS)[number];

/** Kanonen-Modell je Kanonen-Stufe 1 … 5 */
export const CANNON_PROP: readonly ShipPropId[] = ['cannon_t1_rusty', 'cannon_t2_iron', 'cannon_t3_carronade', 'cannon_t4_bronze', 'cannon_t5_royal_gold'];

/** Extras des Haupt-Knotens (Blender → glTF-Extras → `userData`) */
export interface ShipPropInfo {
  kind: string;
  flame?: [number, number, number];
  glassR?: number;
  glassH?: number;
  hub?: [number, number, number];
  muzzle?: [number, number, number];
  axisY?: number;
  length?: number;
  bbox?: [[number, number, number], [number, number, number]];
}

export interface ShipPropSet {
  tier: QualityTier;
  /** Vorlage je Modell (Materialien getauscht, Geometrien und Materialien geteilt: Kopien über `propClone`) */
  tpl: Map<ShipPropId, Object3D>;
  info: Map<ShipPropId, ShipPropInfo>;
  /** Dreiecke je Modell (Prüfungen, Prüfbogen) */
  tris: Map<ShipPropId, number>;
  mats: Material[];
  geos: BufferGeometry[];
  textures: Texture[];
  bytes: number;
}

const BASE = `${import.meta.env.BASE_URL}assets/ships/props/`;

/** Matt-Kalibrierung je Rolle (Metall fest, Rauheit als Faktor auf die ORM-Karte aus dem Export, gedeckelt auf die Vorgabe) */
const ROLE_PBR: Record<string, { metal: number; roughMin: number; roughMax: number }> = {
  pm_wood: { metal: 0, roughMin: 0.68, roughMax: 1.6 },
  pm_iron: { metal: 0.85, roughMin: 0.42, roughMax: 1.6 },
  pm_gold: { metal: 0.92, roughMin: 0.26, roughMax: 1.2 },
};

async function loadOne(id: ShipPropId, tier: QualityTier, set: ShipPropSet, texSeen: Set<Texture>) {
  const gltf = await preload.loader.loadAsync(`${BASE}${id}_${tier === 'ultra' ? 'ultra' : 'high'}.glb`);
  const root = gltf.scene;
  const matOf = new Map<Material, Material>();
  let info: ShipPropInfo = { kind: '' };
  let tris = 0;
  root.traverse((o: Object3D) => {
    if (o.userData && typeof o.userData.kind === 'string') info = o.userData as ShipPropInfo;
    const m = o as Mesh;
    if (!m.isMesh) return;
    const src = m.material as MeshStandardMaterial;
    const geo = m.geometry;
    for (const k of ['tangent', 'uv1', 'uv2', 'uv3']) if (geo.getAttribute(k)) geo.deleteAttribute(k);
    // Eckpunktfarbe (normierte 16-Bit-Werte, vier Kanäle) → drei Kanäle Float (gleiche Programm-Variante wie der Rumpf)
    const col = geo.getAttribute('color') as BufferAttribute | undefined;
    if (src?.name === 'pm_glass') {
      if (col) geo.deleteAttribute('color');
    } else if (col && (col.itemSize !== 3 || col.normalized)) {
      const n = col.count, out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { out[i * 3] = col.getX(i); out[i * 3 + 1] = col.getY(i); out[i * 3 + 2] = col.getZ(i); }
      geo.setAttribute('color', new BufferAttribute(out, 3));
    } else if (!col) {
      const n = geo.getAttribute('position').count;
      geo.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    }
    tris += (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
    markShared(geo);
    set.geos.push(geo);
    let mat = matOf.get(src);
    if (!mat) {
      if (src.name === 'pm_glass') mat = lanternGlass;
      else {
        const pbr = ROLE_PBR[src.name] ?? ROLE_PBR.pm_wood;
        const orm = (src.roughnessMap ?? src.metalnessMap) as Texture | null;
        for (const t of [src.map, src.normalMap, orm]) if (t && !texSeen.has(t)) { texSeen.add(t); markShared(t); set.textures.push(t); }
        mat = markShared(toon({
          color: 0xffffff, vertexColors: true, map: src.map ?? undefined, side: DoubleSide, normalMap: src.normalMap ?? undefined, normalScale: 1, normalFlipY: true,
          roughnessMap: orm ?? undefined, aoMap: orm ?? undefined, aoMapIntensity: 0.85, unique: true,
          roughness: Math.min(pbr.roughMax, Math.max(pbr.roughMin, src.roughness)), metalness: pbr.metal,
        }));
        set.mats.push(mat);
      }
      matOf.set(src, mat);
    }
    m.material = mat;
    m.castShadow = true;
    m.receiveShadow = true;
  });
  for (const m of matOf.keys()) m.dispose();
  root.name = id;
  set.tpl.set(id, root);
  set.info.set(id, info);
  set.tris.set(id, Math.round(tris));
}

/** Alle 14 Modelle einer Grafikstufe laden (parallel); Fehler einzelner Modelle bleiben stumm (der Schiffsbauer greift dann auf die alte Form zurück) */
export async function loadShipProps(tier: QualityTier): Promise<ShipPropSet> {
  const set: ShipPropSet = { tier, tpl: new Map(), info: new Map(), tris: new Map(), mats: [], geos: [], textures: [], bytes: 0 };
  const seen = new Set<Texture>();
  await Promise.all(SHIP_PROP_IDS.map((id) => loadOne(id, tier, set, seen).catch((e: unknown) => console.warn('Schiffs-Prop fehlt:', id, e))));
  let b = 0;
  for (const g of set.geos) {
    if (g.index) b += g.index.array.byteLength;
    for (const k of Object.keys(g.attributes)) b += (g.attributes[k] as BufferAttribute).array.byteLength;
  }
  for (const t of set.textures) {
    const img = t.image as { width?: number; height?: number } | undefined;
    b += (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34;
  }
  set.bytes = Math.round(b);
  return set;
}

/** Kopie eines Modells (teilt Geometrien und Materialien mit der Vorlage; `disposeObject` lässt beides stehen) oder null */
export function propClone(set: ShipPropSet | null | undefined, id: ShipPropId): Group | null {
  const t = set?.tpl.get(id);
  if (!t) return null;
  const g = t.clone(true) as Group;
  g.userData.prop = id;
  return g;
}

/** Kind-Knoten einer Kopie nach Namen (Steuerrad: `wheel`, Glas: `glass`) */
export function propNode(o: Object3D, name: string): Object3D | null {
  let hit: Object3D | null = null;
  o.traverse((c) => { if (!hit && c.name === name) hit = c; });
  return hit;
}

export function disposeShipProps(set: ShipPropSet) {
  for (const g of set.geos) g.dispose();
  for (const m of set.mats) m.dispose();
  for (const t of set.textures) t.dispose();
  set.tpl.clear();
  set.geos.length = 0;
  set.mats.length = 0;
  set.textures.length = 0;
}
