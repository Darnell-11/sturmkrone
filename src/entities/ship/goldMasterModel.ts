// 4.9.8c-2: Gold-Master-Schiffe aus Blender (`public/assets/ships/<klasse>/<klasse>_ultra|high.glb`, gebaut von tools/blender/build_fregatte.py)
// auf Abruf über den Schiffs-Pool (`ship:<klasse>`, core/shipClassPool.ts): beim Warmstart und am Hafen 0 B, geladen erst, wenn ein Schiff der Klasse
// in der Nähe ist (`requestGoldMaster`). Solange das Modell fehlt (oder abgelehnt wurde), baut `buildShipSteps` den alten prozeduralen Rumpf.
//
// Vertrag mit dem Export (tools/blender/gmship_export.py):
//  - Knoten `body` (Rumpf, Decks, Kastelle, Galerien, Beschläge), `dach` (Achterdeck über der Kajüte), `unterdeck`, `glas`, `fern` (> 140 m),
//    `lidR_i`/`lidL_i` (Pfortendeckel, Ursprung im Scharnier, geschlossen; offen = Drehung um z), `gate_R`/`gate_L` (Relingtor der Gangway),
//    `anker`, `truhe` (Pool-Props), `kollision` (wird hier verworfen: Kamera und Läufer rechnen mit den Gold-Master-Zahlen);
//  - Materialien `gm_wood`/`gm_deck`/`gm_iron`/`gm_gold` (ein Trim-Satz: Albedo, Normalkarte, ORM), `gm_glass`, `pa_anker`/`pa_truhe`;
//  - COLOR_0: RGB = Verwitterung × Umgebungsverdeckung / 1,25, A = (Anstrich-Zone + 0,5) / 16. Das Spiel färbt je Zone nach dem ShipLook.
//
// Keine neuen Shader-Programme: Rumpf, Eisen und Gold teilen die Optionen des alten Rumpf-Materials (Metall und Rauheit sind Uniforms), das Deck die
// des alten Deck-Materials, das Glas ist `GLOW_WINDOW`. Farben je Aussehen liegen als eigene Farb-Spur in einer Geometrie-Variante, die Lage-, Normalen-,
// UV- und Index-Puffer mit dem Original teilt (eine Variante je Anstrich, alle mit dem Modell entsorgt).
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, type Material, type Mesh, type MeshStandardMaterial, type Object3D, Quaternion, type Texture, Vector3 } from 'three';
import { preload } from '../../core/preload';
import { assetPool } from '../../core/assetStreamingPool';
import { ShipBudgetError, ShipClassPool } from '../../core/shipClassPool';
import { hasGoldMaster } from '../../data/shipGoldMaster';
import type { QualityTier } from '../../data/qualityTiers';
import type { ShipLook } from '../../data/ships';
import { tierHullColor } from '../../data/shipVisuals';
import { GM_STAGE_ZONES } from '../../data/shipEvoLook';
import { markShared } from '../../render/dispose';
import { harborMaterial, toon } from '../../render/toon';
import { disposeShipProps, loadShipProps, type ShipPropSet } from './shipProps';

/** Anstrich-Zonen (gleiche Reihenfolge wie `Z_*` in tools/blender/gmship_hull.py) */
export const GM_ZONE = {
  wood: 0, hull: 1, black: 2, ochre: 3, upper: 4, gold: 5, copper: 6, iron: 7, red: 8, varnish: 9, rope: 10, tex: 11, cream: 12, tar: 13, blue: 14, deck: 15,
} as const;

/** Faktor der Eckpunktfarbe im Export (RGB wurde durch ihn geteilt, damit 1,0 nicht abschneidet) */
const BAKE_GAIN = 1.25;

/**
 * Grundfarbe je Zone (linear, Faktor auf die Trim-Albedo) – Ausgang waren die Zahlen der abgenommenen Blender-Vorschau (`TINT` in build_fregatte.py);
 * seit 4.9.8c-4 sind Lack (9) satter und Holz, Deck, Baluster je Stufe (`GM_STAGE_ZONES`) warm statt grau gebleicht.
 * Rumpf (hull/upper) und Fries (blue) folgen dem Aussehen des Schiffs (`zoneTints`).
 */
const TINT: readonly (readonly [number, number, number])[] = [
  [1.0, 0.92, 0.8], [0.55, 0.42, 0.32], [0.14, 0.13, 0.12], [2.25, 1.42, 0.42],
  [0.42, 0.31, 0.23], [3.2, 2.4, 0.9], [2.0, 1.1, 0.7], [0.45, 0.45, 0.47],
  [1.55, 0.38, 0.27], [1.0, 0.6, 0.36], [1.0, 0.92, 0.75], [2.4, 2.4, 2.4],
  [2.9, 2.65, 2.1], [0.22, 0.19, 0.17], [0.5, 0.85, 2.2], [1.35, 1.3, 1.22],
];
/**
 * 4.9.8c-4 Farbtiefe am Holz (Ursache „flach und kalkig“, gemessen am Gold-Master im Hafen): die Schiffsmaterialien bekamen das volle
 * Himmelslicht (Faktor 1; die Hafenflächen 0,35 – 0,5 gegen denselben Kalkschleier) und die Welt-Entsättigung 0,74, die Planken eine
 * grau gebleichte Tönung, und Rauheit 1 ließ keinen Glanz. Holz und Deck: Himmelslicht 0,5, Sättigung ×1,28 (≈ 0,95 gesamt), seidig-matt
 * (0,8 / 0,85; die Rauheitskarte verteilt darunter). Metall bleibt unverändert (sein Himmelslicht hängt an der Metallizität). Gleiches Programm.
 * Nachts: kein richtungsloser Laternen-Hof (`lampFill` 0 statt 0,3) – sonst leuchteten Heck- und Deck-Laterne (Stärke 40 – 60, 1 – 6 m) durch
 * die Planken und färbten den Heckspiegel von außen grell orange; Holz bekommt Laternenlicht nur noch von der zugewandten Seite.
 */
export const GM_LOOK = { env: 0.5, sat: 1.28, woodRough: 0.8, deckRough: 0.85, lampFill: 0 } as const;

/** Rumpffarbe, für die die Blender-Vorschau abgestimmt ist (Piraten-Standard) */
const HULL_REF = '#8A5A2B';

const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Farbe auf eine Zone legen: Farbton entsättigt (`desat`: 0 = grau, 1 = voller Ton), Helligkeit relativ zur Referenz (gedämpft) */
function paintTint(base: readonly number[], col: Color, ref: Color, desat: number, curve: number): [number, number, number] {
  const c = [col.r, col.g, col.b], r = [ref.r, ref.g, ref.b];
  const lc = Math.max(1e-4, lum(c)), lr = Math.max(1e-4, lum(r));
  const k = lum(base) * Math.pow(lc / lr, curve);
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[i] = Math.min(4, k * (1 + (c[i] / lc - 1) * desat));
  return out;
}

/** Grundfarben aller 16 Zonen für ein Aussehen und eine Rumpf-Stufe (48 Werte, linear) */
export function zoneTints(look: ShipLook, hullTier: number): Float32Array {
  const out = new Float32Array(48);
  for (let z = 0; z < 16; z++) for (let i = 0; i < 3; i++) out[z * 3 + i] = TINT[z][i];
  const hull = new Color(tierHullColor(look.hull, hullTier)), ref = new Color(HULL_REF);
  out.set(paintTint(TINT[GM_ZONE.hull], hull, ref, 0.45, 0.8), GM_ZONE.hull * 3);
  out.set(paintTint(TINT[GM_ZONE.upper], hull, ref, 0.45, 0.8), GM_ZONE.upper * 3);
  // 4.9.8c-4: Zonen je Rumpf-Stufe (Messing/Gold, Ockerband, Eisen, Kupfer der Wasserlinie, Teer, Schwarz)
  const z = GM_STAGE_ZONES[Math.max(1, Math.min(5, Math.round(hullTier))) - 1];
  out.set(z.gold, GM_ZONE.gold * 3);
  out.set(z.ochre, GM_ZONE.ochre * 3);
  out.set(z.iron, GM_ZONE.iron * 3);
  out.set(z.copper, GM_ZONE.copper * 3);
  out.set(z.tar, GM_ZONE.tar * 3);
  out.set(z.black, GM_ZONE.black * 3);
  out.set(z.wood, GM_ZONE.wood * 3);
  out.set(z.deck, GM_ZONE.deck * 3);
  out.set(z.cream, GM_ZONE.cream * 3);
  // Fries: Farbe des Zierstreifens mit der Helligkeit des Vorschau-Blaus (Stufe 1 – 2 ausgeblichen bzw. gedeckt)
  const st = new Color(look.stripe);
  const fr = paintTint(TINT[GM_ZONE.blue], st, st, z.frieze.desat, 0);
  out.set([fr[0] * z.frieze.k, fr[1] * z.frieze.k, fr[2] * z.frieze.k], GM_ZONE.blue * 3);
  return out;
}

export interface GmTextures { albedo: Texture; normal: Texture; orm: Texture }
export interface GmPart { geo: BufferGeometry; role: string }
export interface GmNode { name: string; pos: Vector3; quat: Quaternion; parts: GmPart[] }
/** Eine Glasscheibe (Heckgalerie, Seitengalerien): Geometrie um ihre Mitte, Normalen nach außen */
export interface GmPane { geo: BufferGeometry; center: Vector3 }

export interface GoldMasterAsset {
  klasse: string;
  tier: QualityTier;
  file: string;
  nodes: Map<string, GmNode>;
  /** Materialien je Rolle (geteilt von allen Schiffen dieser Klasse, mit dem Modell entsorgt) */
  mats: Record<string, Material>;
  panes: GmPane[];
  /** je Quell-Geometrie: Verwitterung × AO (×1,25) und Zone je Eckpunkt */
  shade: Map<BufferGeometry, { rgb: Float32Array; zone: Uint8Array }>;
  /** Farb-Varianten je Anstrich-Schlüssel */
  variants: Map<string, Map<BufferGeometry, BufferGeometry>>;
  textures: Texture[];
  /** 4.9.8c-4: Hero-Props (Laternen, Kanonen je Stufe, Steuerrad, Kompass, Glocke, Kajüte, Heckwappen) – laden und gehen mit dem Modell */
  props: ShipPropSet | null;
  bytes: number;
  loadMs: number;
}

const BASE = `${import.meta.env.BASE_URL}assets/ships/`;

let tierNow: QualityTier = 'high';
let pool: ShipClassPool | null = null;
const shipPool = (): ShipClassPool => (pool ??= new ShipClassPool(assetPool, tierNow));
const loaded = new Map<string, GoldMasterAsset>();
const pending = new Set<string>();
const failed = new Set<string>();
/** Prüfwerte (Konsole: `goldMasterStats`) */
export const goldMasterStats = { requests: 0, loads: 0, rejected: 0, failed: 0, lastMs: 0, bytes: 0, variants: 0 };

/** Grafikstufe für das nächste Laden (Kino Ultra: 4K-Satz, sonst der 2K-Satz; ein geladenes Modell bleibt bis zum Neustart) */
export function setGoldMasterTier(t: QualityTier) {
  tierNow = t;
  pool?.setTier(t);
}

/** Geladenes Modell der Klasse oder null (synchron, für `buildShipSteps`) */
export function peekGoldMaster(klasse: string): GoldMasterAsset | null {
  return loaded.get(klasse) ?? null;
}

/** Wird gerade geladen? (Prüfungen) */
export function goldMasterPending(klasse: string): boolean { return pending.has(klasse); }

/** Modell der Klasse anfordern (einmal; Fehler und Budget-Ablehnung bleiben bis zum Neustart beim prozeduralen Rumpf) */
export function requestGoldMaster(klasse: string): void {
  if (!hasGoldMaster(klasse) || loaded.has(klasse) || pending.has(klasse) || failed.has(klasse)) return;
  goldMasterStats.requests++;
  pending.add(klasse);
  const tier = tierNow;
  shipPool().get(klasse, {
    load: () => loadAsset(klasse, tier),
    bytes: (a: GoldMasterAsset) => a.bytes,
    dispose: (a: GoldMasterAsset) => { if (loaded.get(klasse) === a) loaded.delete(klasse); disposeAsset(a); },
  }).then((a) => {
    loaded.set(klasse, a);
    goldMasterStats.loads++;
    goldMasterStats.lastMs = a.loadMs;
    goldMasterStats.bytes = a.bytes;
  }).catch((e: unknown) => {
    failed.add(klasse);
    if (e instanceof ShipBudgetError) goldMasterStats.rejected++;
    else goldMasterStats.failed++;
    console.warn('Gold-Master-Schiff nicht geladen, prozeduraler Rumpf bleibt:', klasse, e);
  }).finally(() => pending.delete(klasse));
}

/** Ein Schiff dieser Klasse steht mit dem Modell in der Szene (nie verdrängen) bzw. ist abgebaut */
export function goldMasterHold(klasse: string) { shipPool().hold(klasse); }
export function goldMasterRelease(klasse: string) { shipPool().release(klasse); }

// ---------------------------------------------------------------- Laden

async function loadAsset(klasse: string, tier: QualityTier): Promise<GoldMasterAsset> {
  const t0 = performance.now();
  const file = `${BASE}${klasse}/${klasse}_${tier === 'ultra' ? 'ultra' : 'high'}.glb`;
  const propsP = loadShipProps(tier).catch((e: unknown) => { console.warn('Schiffs-Props nicht geladen:', e); return null; });
  const gltf = await preload.loader.loadAsync(file);
  const nodes = new Map<string, GmNode>();
  const texOf = new Map<string, GmTextures>();
  const gltfMats = new Set<Material>();
  const shade = new Map<BufferGeometry, { rgb: Float32Array; zone: Uint8Array }>();
  const drop: BufferGeometry[] = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    // Knoten mit mehreren Materialien kommen als Gruppe mit Kind-Netzen
    const node = m.parent && m.parent !== gltf.scene && !(m.parent as Mesh).isMesh ? m.parent : m;
    const mat = m.material as MeshStandardMaterial;
    gltfMats.add(mat);
    const role = mat?.name ?? '';
    if (node.name === 'kollision') { drop.push(m.geometry); return; }
    const geo = m.geometry;
    for (const k of ['tangent', 'uv1', 'uv2', 'uv3']) if (geo.getAttribute(k)) geo.deleteAttribute(k);
    // Eckpunktfarbe (normiert, vier Kanäle) → Verwitterung × AO und Zone; die Spur selbst entsteht je Anstrich neu
    const col = geo.getAttribute('color') as BufferAttribute | undefined;
    const n = geo.getAttribute('position').count;
    const rgb = new Float32Array(n * 3), zone = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (col) {
        rgb[i * 3] = col.getX(i) * BAKE_GAIN; rgb[i * 3 + 1] = col.getY(i) * BAKE_GAIN; rgb[i * 3 + 2] = col.getZ(i) * BAKE_GAIN;
        zone[i] = col.itemSize >= 4 ? Math.max(0, Math.min(15, Math.floor(col.getW(i) * 16))) : 0;
      } else { rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = 1; zone[i] = GM_ZONE.wood; }
    }
    if (col) geo.deleteAttribute('color');
    shade.set(geo, { rgb, zone });
    markShared(geo);
    if (mat?.map && !texOf.has(role)) texOf.set(role, { albedo: mat.map, normal: mat.normalMap!, orm: mat.roughnessMap ?? mat.metalnessMap! });
    const entry = nodes.get(node.name) ?? { name: node.name, pos: node.position.clone(), quat: node.quaternion.clone(), parts: [] };
    entry.parts.push({ geo, role });
    nodes.set(node.name, entry);
  });
  for (const g of drop) g.dispose();
  for (const m of gltfMats) m.dispose();
  // Materialien: Optionen wie das alte Rumpf- bzw. Deck-Material (gleiche Programme), Metall und Rauheit als Uniform
  const trim = texOf.get('gm_wood') ?? texOf.get('gm_deck') ?? texOf.get('gm_iron');
  if (!trim) throw new Error(`Gold-Master ${klasse}: Trim-Texturen fehlen`);
  const textures = new Set<Texture>();
  for (const t of texOf.values()) { textures.add(t.albedo); textures.add(t.normal); textures.add(t.orm); }
  // geteilt: Schiffe klonen Materialien (Deck-Nässe, Verkohlen) – deren Entsorgung darf die Texturen nie mitnehmen
  for (const t of textures) markShared(t);
  const hullOpts = (t: GmTextures) => ({
    color: 0xffffff, vertexColors: true, map: t.albedo, side: DoubleSide, normalMap: t.normal, normalScale: 1, normalFlipY: true,
    roughnessMap: t.orm, aoMap: t.orm, aoMapIntensity: 0.85, unique: true,
  });
  const deep = (m: Material) => harborMaterial(m, { env: GM_LOOK.env, sat: GM_LOOK.sat, lampFill: GM_LOOK.lampFill });
  const mats: Record<string, Material> = {
    gm_wood: deep(toon({ ...hullOpts(trim), roughness: GM_LOOK.woodRough })),
    gm_iron: toon({ ...hullOpts(trim), roughness: 0.85, metalness: 0.7 }),
    gm_gold: toon({ ...hullOpts(trim), roughness: 0.62, metalness: 1 }),
    gm_deck: deep(toon({
      color: 0xffffff, vertexColors: true, side: DoubleSide, map: trim.albedo, unique: true, puddles: 0.3, deck: 1,
      normalMap: trim.normal, normalScale: 1, normalFlipY: true, aoMap: trim.orm, aoMapIntensity: 1, roughnessMap: trim.orm, roughness: GM_LOOK.deckRough,
    })),
  };
  for (const role of ['pa_anker', 'pa_truhe']) {
    const t = texOf.get(role);
    if (t) mats[role] = role === 'pa_anker' ? toon({ ...hullOpts(t), roughness: 1, metalness: 0.8 }) : deep(toon({ ...hullOpts(t), roughness: GM_LOOK.woodRough, metalness: 0.15 }));
  }
  for (const m of Object.values(mats)) markShared(m);
  const panes = glassPanes(nodes.get('glas'));
  nodes.delete('glas');
  let bytes = 0;
  for (const n of nodes.values()) for (const p of n.parts) bytes += geoBytes(p.geo) + (shade.get(p.geo)?.rgb.byteLength ?? 0) * 1.2;
  for (const t of textures) {
    const img = t.image as { width?: number; height?: number } | undefined;
    bytes += (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34;
  }
  const props = await propsP;
  if (props) bytes += props.bytes;
  const a: GoldMasterAsset = {
    klasse, tier, file, nodes, mats, panes, shade, variants: new Map(), textures: [...textures], props, bytes: Math.round(bytes), loadMs: Math.round(performance.now() - t0),
  };
  return a;
}

function geoBytes(g: BufferGeometry): number {
  let b = g.index ? g.index.array.byteLength : 0;
  for (const k of Object.keys(g.attributes)) b += (g.attributes[k] as BufferAttribute).array.byteLength;
  return b;
}

/** Glas in einzelne Scheiben zerlegen (Leuchtfläche je Fenster, Normalen nach außen: von innen sieht man durch das Fenster aufs Meer) */
function glassPanes(node: GmNode | undefined): GmPane[] {
  if (!node) return [];
  const out: GmPane[] = [];
  for (const p of node.parts) {
    const src = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    const pos = src.getAttribute('position');
    const tris = pos.count / 3;
    // Dreiecke über gemeinsame Ecken (auf 1 mm) zu Scheiben gruppieren
    const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
    const parent = Array.from({ length: tris }, (_, i) => i);
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    const owner = new Map<string, number>();
    for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
      const s = key(t * 3 + k), o = owner.get(s);
      if (o === undefined) owner.set(s, t); else parent[find(t)] = find(o);
    }
    const groups = new Map<number, number[]>();
    for (let t = 0; t < tris; t++) { const r = find(t); (groups.get(r) ?? groups.set(r, []).get(r)!).push(t); }
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), nrm = new Vector3(), out0 = new Vector3();
    for (const list of groups.values()) {
      const center = new Vector3();
      for (const t of list) for (let k = 0; k < 3; k++) center.add(a.fromBufferAttribute(pos, t * 3 + k));
      center.multiplyScalar(1 / (list.length * 3));
      const arr: number[] = [];
      for (const t of list) {
        a.fromBufferAttribute(pos, t * 3); b.fromBufferAttribute(pos, t * 3 + 1); c.fromBufferAttribute(pos, t * 3 + 2);
        nrm.subVectors(b, a).cross(c.clone().sub(a));
        // außen = weg von der Kajütenmitte (Heckgalerie nach achtern, Seitengalerien nach außen)
        out0.set(center.x, 0, center.z + 12);
        if (nrm.dot(out0) < 0) { const t2 = b.clone(); b.copy(c); c.copy(t2); }
        arr.push(a.x - center.x, a.y - center.y, a.z - center.z, b.x - center.x, b.y - center.y, b.z - center.z, c.x - center.x, c.y - center.y, c.z - center.z);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(arr, 3));
      g.computeVertexNormals();
      out.push({ geo: markShared(g), center: center.add(node.pos) });
    }
    src.dispose();
    p.geo.dispose();
  }
  return out;
}

/** Anstrich-Schlüssel eines Aussehens (Varianten werden geteilt) */
export function paintKey(look: ShipLook, hullTier: number): string {
  return `${hullTier}|${tierHullColor(look.hull, hullTier)}|${look.stripe}`;
}

/**
 * Geometrie mit der Farb-Spur eines Anstrichs (geteilt von allen Schiffen mit demselben Anstrich; Lage, Normalen, UV und Index gehören dem Original).
 * `plain`: Zone ignorieren (Pool-Props: Farbe 1 × Verwitterung).
 */
export function paintedGeometry(a: GoldMasterAsset, src: BufferGeometry, key: string, tints: Float32Array, plain = false): BufferGeometry {
  let v = a.variants.get(key);
  if (!v) { v = new Map(); a.variants.set(key, v); goldMasterStats.variants++; }
  const hit = v.get(src);
  if (hit) return hit;
  const sh = a.shade.get(src);
  const g = new BufferGeometry();
  g.setIndex(src.index);
  for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]);
  const n = src.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const z = plain ? -1 : sh ? sh.zone[i] : 0;
    for (let k = 0; k < 3; k++) col[i * 3 + k] = (sh ? sh.rgb[i * 3 + k] : 1) * (z < 0 ? 1 : tints[z * 3 + k]);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  if (src.boundingSphere) g.boundingSphere = src.boundingSphere.clone(); else g.computeBoundingSphere();
  if (src.boundingBox) g.boundingBox = src.boundingBox.clone();
  v.set(src, markShared(g));
  return g;
}

function disposeAsset(a: GoldMasterAsset) {
  // Varianten zuerst (ihre eigene Farb-Spur), dann die Originale (geteilte Puffer), Scheiben, Texturen, Materialien
  for (const v of a.variants.values()) for (const g of v.values()) g.dispose();
  a.variants.clear();
  for (const n of a.nodes.values()) for (const p of n.parts) p.geo.dispose();
  for (const p of a.panes) p.geo.dispose();
  for (const m of Object.values(a.mats)) m.dispose();
  for (const t of a.textures) t.dispose();
  if (a.props) disposeShipProps(a.props);
  a.nodes.clear();
  a.shade.clear();
}
