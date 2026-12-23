// Inseln 6.0 – Bausteine der Inseln: Insel-Kit aus Blender (`public/assets/world/islands_600/`) und die vorhandenen Hafen-Modelle mit Zwischen- und Fernstufe.
// Maße, Kollision und Laufflächen stehen als Daten im Quellcode (`data/islandKit.json`, `data/islandModels.json`): Bau-Daten sind immer gleich, egal ob die
// Modelle schon geladen sind. Geladen wird erst nach dem Hauptmenü, einmal, geteilt für alle Inseln.
import { BoxGeometry, BufferAttribute, Color, DataTexture, DoubleSide, MeshBasicMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, type BufferGeometry, type Material, type Mesh, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import KIT_JSON from '../../data/islandKit.json';
import MODEL_JSON from '../../data/islandModels.json';
import { assetPool } from '../../core/assetStreamingPool';
import { loadAhead } from '../../core/loadAhead';
import { preload } from '../../core/preload';
import { harborMaterial, toon } from '../../render/toon';
import { markShared } from '../../render/dispose';
import { markWind } from '../../render/wind';
import { HARBOR_DIMS, HARBOR_MODEL_LOOK, HARBOR_WIND, type HarborAsset, type HarborAssets, type ModelPart } from '../harbor496d';
import { cityMats } from '../anker/ankerCity';
import { loadRocks, NEAR } from './mats600';
import { setRoadMats } from './roadMats';
import { ROOF, type RoofField } from '../roofFields';

export interface KitInfo {
  family: 'natur' | 'bau'; atlas?: 'kalk' | 'basalt' | 'laub';
  min: number[]; max: number[]; tris: number[];
  /** Breite, Tiefe, Versatz x/z, Drehung (Grad), Oberkante, niedrig */
  boxes: number[][];
  /** Radius, Versatz x/z, Oberkante */
  circles: number[][];
  /** Laufflächen: Mitte x/z, halbe Breite, halbe Länge, Drehung (Grad), Höhe am −z- und am +z-Ende */
  floors: number[][];
  anchors: Record<string, number[] | number[][]>;
  lamps: (number | string)[][];
}
interface ModelInfo { min: number[]; max: number[]; tris: number[]; wall?: number[]; roof?: { x0: number; z0: number; nx: number; nz: number; cell: number; h: string } }

export const KIT = KIT_JSON as unknown as Record<string, KitInfo>;
export const MODEL = MODEL_JSON as unknown as Partial<Record<HarborAsset, ModelInfo>>;
export const hasKit = (id: string): boolean => id in KIT;

/** Hafen-Häuser ohne eigenes Fundament: Steinsockel in ihren Wandmaßen, reicht 2,4 m in den Boden (Geometrie entsteht beim Laden) */
const PLINTH = ['blockhuette', 'kolonialhaus', 'strohhuette', 'toskanahaus'] as const, PLINTH_TOP = 0.16;
for (const id of PLINTH) {
  const w = MODEL[id]?.wall;
  if (w) KIT[`sockel_${id}`] = { family: 'bau', min: [w[2] - w[0] / 2 - 0.22, -2.4, w[3] - w[1] / 2 - 0.22], max: [w[2] + w[0] / 2 + 0.22, PLINTH_TOP, w[3] + w[1] / 2 + 0.22], tris: [44, 44, 12], boxes: [], circles: [], floors: [], anchors: {}, lamps: [] };
}
/** Stützmauer-Würfel 4 × 4 × 4 m (Oberkante auf 0) für Fundamente an Steilhängen und Kaikanten */
KIT.sockel_block = { family: 'bau', min: [-2, -4, -2], max: [2, 0, 2], tris: [108, 108, 12], boxes: [], circles: [], floors: [], anchors: {}, lamps: [] };
/** Sockel mit gebrochener Oberkante und dunklem Fuß (Eckpunktfarbe wie die übrigen Bauteile: Tönung × Verdeckung) */
function plinthGeo(m: KitInfo): BufferGeometry {
  const w = m.max[0] - m.min[0], d = m.max[2] - m.min[2], g = new BoxGeometry(w, m.max[1] - m.min[1], d, Math.ceil(w / 1.2), 3, Math.ceil(d / 1.2)), p = g.attributes.position, c = new Float32Array(p.count * 3);
  g.translate((m.max[0] + m.min[0]) / 2, (m.max[1] + m.min[1]) / 2, (m.max[2] + m.min[2]) / 2);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), j = Math.sin(p.getX(i) * 7.3 + p.getZ(i) * 5.1) * 0.03;
    if (y > PLINTH_TOP - 0.01) { p.setX(i, p.getX(i) - Math.sign(p.getX(i) - (m.max[0] + m.min[0]) / 2) * (0.05 + j * 0.5)); p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i) - (m.max[2] + m.min[2]) / 2) * (0.05 + j * 0.5)); }
    else if (y > -1.6) p.setY(i, Math.min(y, -0.02 + j));
    const a = y > 0 ? 0.92 : 0.6;
    c[i * 3] = 0.56 * a; c[i * 3 + 1] = 0.52 * a; c[i * 3 + 2] = 0.45 * a;
  }
  g.deleteAttribute('uv'); g.setAttribute('color', new BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

/** Kennung eines Bausteins: `k:<Insel-Kit>` oder `h:<Hafen-Modell>` */
export type PropKind = `k:${string}` | `h:${HarborAsset}`;

/** Hülle eines Bausteins im Objektraum (unten/oben, Halbmesser um die Mitte) */
export function boundsOf(k: PropKind): { r: number; cy: number; h: number; w: number; d: number } {
  const id = k.slice(2), i = k[0] === 'k' ? KIT[id] : undefined;
  const mn = i ? i.min : MODEL[id as HarborAsset]?.min, mx = i ? i.max : MODEL[id as HarborAsset]?.max;
  if (mn && mx) { const w = mx[0] - mn[0], h = mx[1] - mn[1], d = mx[2] - mn[2]; return { r: Math.hypot(w, h, d) / 2, cy: (mn[1] + mx[1]) / 2, h: mx[1], w, d }; }
  const [w, d, h] = HARBOR_DIMS[id as HarborAsset];
  return { r: Math.hypot(w, h, d) / 2, cy: h / 2, h, w, d };
}

// ---------- Laufflächen ----------

const roofCache = new Map<string, RoofField | null>();
/** Höhenraster der begehbaren Oberseiten eines Bausteins (Mauerkronen, Rampen, Dächer) */
export function roofField600(k: PropKind): RoofField | null {
  const hit = roofCache.get(k);
  if (hit !== undefined) return hit;
  const id = k.slice(2);
  let f: RoofField | null = null;
  if (k[0] === 'h') {
    const r = MODEL[id as HarborAsset]?.roof;
    if (r) { const b = atob(r.h), h = new Float32Array(b.length); for (let i = 0; i < b.length; i++) { const v = b.charCodeAt(i); h[i] = v ? v * 0.1 : NaN; } f = { x0: r.x0 - r.cell / 2, z0: r.z0 - r.cell / 2, cell: r.cell, nx: r.nx, nz: r.nz, h, ...topLow(h) }; }
  } else {
    const m = KIT[id];
    if (m && (m.floors.length || m.boxes.length || m.circles.length)) {
      const cell = ROOF.cell, x0 = m.min[0] - 0.5, z0 = m.min[2] - 0.5, nx = Math.ceil((m.max[0] - m.min[0] + 1) / cell), nz = Math.ceil((m.max[2] - m.min[2] + 1) / cell), h = new Float32Array(nx * nz).fill(NaN);
      const put = (ox: number, oz: number, hw: number, hd: number, deg: number, yOf: (t: number) => number) => {
        const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), R = Math.hypot(hw, hd);
        for (let j = Math.max(0, Math.floor((oz - R - z0) / cell)); j < Math.min(nz, Math.ceil((oz + R - z0) / cell)); j++) for (let i = Math.max(0, Math.floor((ox - R - x0) / cell)); i < Math.min(nx, Math.ceil((ox + R - x0) / cell)); i++) {
          const dx = x0 + (i + 0.5) * cell - ox, dz = z0 + (j + 0.5) * cell - oz, lx = dx * c - dz * s, lz = dx * s + dz * c;
          if (Math.abs(lx) > hw || Math.abs(lz) > hd) continue;
          const y = yOf((lz / hd + 1) / 2), q = j * nx + i;
          if (!(h[q] >= y)) h[q] = y;
        }
      };
      for (const [ox, oz, hw, hl, deg, y0, y1] of m.floors) put(ox, oz, hw, hl, deg, (t) => y0 + (y1 - y0) * t);
      for (const [w, d, ox, oz, deg, top] of m.boxes) if (top !== undefined) put(ox, oz, w / 2, d / 2, deg, () => top);
      for (const [r, ox, oz, top] of m.circles) if (top !== undefined) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const dx = x0 + (i + 0.5) * cell - ox, dz = z0 + (j + 0.5) * cell - oz; if (dx * dx + dz * dz < r * r && !(h[j * nx + i] >= top)) h[j * nx + i] = top; }
      f = { x0, z0, cell, nx, nz, h, ...topLow(h) };
    }
  }
  roofCache.set(k, f);
  return f;
}
function topLow(h: Float32Array): { top: number; low: number } {
  let top = -Infinity, low = Infinity;
  for (const v of h) if (v === v) { top = Math.max(top, v); low = Math.min(low, v); }
  return { top, low };
}

// ---------- Laden ----------

/** `roof`: Dachdeckung – bekommt den zweiten Farbton des Bauteils (`Prop600.roof`) */
export interface Part600 extends ModelPart { roof?: boolean; /** 6.0: Scheiben, hinter denen abends Licht brennt (Instanzfarbe = Helligkeit) */ lit?: boolean }
export interface KindParts { lods: Part600[][]; color: boolean }
const ROOF_ROLE = new Set(['ziegel', 'terrakotta', 'schiefer']);
export interface Kit600 { parts: Map<string, KindParts>; textures: Texture[] }

const BASE = `${import.meta.env.BASE_URL}assets/world/islands_600/`;
const texLoader = new TextureLoader();
async function tex(name: string, color: boolean): Promise<Texture> {
  const t = await texLoader.loadAsync(`${BASE}${name}.webp`);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.flipY = false; t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8;
  return markShared(t);
}

/** Entpacker der verdichteten Kit-Dateien: kommt erst mit dem ersten Insel-Modell (nicht im Startpaket) */
let decoder: Promise<void> | null = null;
const ready = () => (decoder ??= import('three/examples/jsm/libs/meshopt_decoder.module.js').then(async ({ MeshoptDecoder }) => { await MeshoptDecoder.ready; preload.loader.setMeshoptDecoder(MeshoptDecoder); }));

/** Lage als Gleitkomma (die Dateien speichern sie als 16-Bit-Bruchteile: die Maß-Matrix würde sonst abschneiden), Farbe ohne Deckkraft (vier Kanäle wären ein eigenes Programm) */
function unpack(src: BufferGeometry): BufferGeometry {
  const g = src.clone();
  for (const [name, n] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2]] as const) {
    const a = g.attributes[name];
    if (!a) continue;
    const out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) { out[i * n] = a.getX(i); out[i * n + 1] = a.getY(i); if (n === 3) out[i * n + 2] = a.getZ(i); }
    if (name === 'color' || name === 'normal') {
      // vier Bytes je Eckpunkt genügen
      const b = name === 'color' ? new Uint8Array(a.count * 3) : new Int8Array(a.count * 3), k = name === 'color' ? 255 : 127;
      for (let i = 0; i < b.length; i++) b[i] = Math.round(Math.max(name === 'color' ? 0 : -1, Math.min(1, out[i])) * k);
      g.setAttribute(name, new BufferAttribute(b, 3, true));
    } else g.setAttribute(name, new BufferAttribute(out, n));
  }
  return g;
}

/** Nur die Bytes einer Datei: entpackt wird weiter eine nach der anderen, die Bilder bleiben ruhig */
async function bytes(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.arrayBuffer();
}
/** Schon unterwegs, abgeholt wird später: ein Fehler zeigt sich erst dort */
const early = <T>(p: Promise<T>): Promise<T> => { p.catch(() => {}); return p; };
/** Anfragen, die beim Laden des Kits zugleich unterwegs sind */
const AHEAD = 8;

/** Geometrien einer Datei je Stufe und Rolle (Objektraum) */
async function lodParts(data: ArrayBuffer): Promise<Map<number, { geo: BufferGeometry; role: string }[]>> {
  await ready();
  const g = await preload.loader.parseAsync(data, BASE);
  g.scene.updateMatrixWorld(true);
  const out = new Map<number, { geo: BufferGeometry; role: string }[]>();
  g.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    let n: typeof o | null = o, l = -1;
    while (n && l < 0) { const q = /^lod(\d)/.exec(n.name); if (q) l = +q[1]; n = n.parent; }
    if (l < 0) return;
    const geo = unpack(m.geometry).applyMatrix4(m.matrixWorld);
    geo.computeBoundingSphere();
    (out.get(l) ?? out.set(l, []).get(l)!).push({ geo: markShared(geo), role: (m.material as Material).name });
  });
  return out;
}

/** Geometrien einer Datei je Knotenname (Nahstufe der Häuser) */
async function namedParts(data: ArrayBuffer): Promise<Map<string, BufferGeometry>> {
  await ready();
  const g = await preload.loader.parseAsync(data, BASE), out = new Map<string, BufferGeometry>();
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const geo = unpack(m.geometry).applyMatrix4(m.matrixWorld); geo.computeBoundingSphere(); out.set(m.name, markShared(geo)); });
  return out;
}

/** Grundfarbe der Laubbäume auf den Inseln anheben: vor hellem Gras und offenem Himmel stehen sie sonst als schwarze Klumpen (nur der Farbwert, gleiches Programm) */
const LEAF_GAIN: Partial<Record<HarborAsset, number>> = { dschungelbaum: 2.3, frangipani: 1.35, kokospalme: 1.3, farn: 1.5 }, LAUB_GAIN = 1.85, LEAF_ENV = 0.9,
  /** Licht der Nachbarblätter im Schatten der Krone und Sonne, die durch die Blätter scheint (toon.ts, `grime` < −0,7) */
  LEAF_BOUNCE = -0.9,
  /** Rückstreuung vom hellen Boden auf Wände und Dächer im Schatten: Häuser im Gegenlicht bleiben lesbar statt blauschwarz (nur Uniforms) */
  WALL_BOUNCE = -0.62;
type Rgb = readonly [number, number, number];
const brighten = <T extends Material>(m: T, k: number | Rgb): T => { const c = (m as unknown as { color: Color }).color; if (typeof k === 'number') c.multiplyScalar(k); else { c.r *= k[0]; c.g *= k[1]; c.b *= k[2]; } return m; };
/**
 * Grundfarbe der Hafen-Modelle auf den Inseln (gemessen mit `c/albedo.mjs`): Stroh und Holz waren mit 3 – 16 % Rückstrahlung gebacken, verwittertes Holz hat rund 15 %,
 * trockenes Stroh rund 30 %. In der Sonne fiel das nicht auf, im Gegenlicht standen die Hütten als schwarze Umrisse da. Nur der Farbwert, gleiches Programm.
 */
const WARE_GAIN: Partial<Record<HarborAsset, Rgb>> = {
  strohhuette: [1.95, 1.9, 1.55], blockhuette: [1.15, 1.35, 1.5], fass: [1.35, 1.4, 1.45], kiste: [2.1, 2.3, 2.4], karren: [2, 2, 2.1], treibholz: [2.2, 2.4, 2.6], baumstamm: [2.4, 2.6, 2.8],
  wurzel: [1.8, 1.9, 2], ruderboot: [1.4, 1.35, 1.3], anschlagbrett: [1.6, 1.6, 1.6], galgen: [1.6, 1.65, 1.8], waffenstaender: [1.8, 1.9, 2], fleischerstand: [1.35, 1.5, 1.5], wrack: [2.6, 3, 3.6], eisentruhe: [1.8, 1.9, 2.1],
};

/** Ausschlag im Wind am Wipfel (Meter); steife Stämme weniger, Gras mehr */
const LAUB_WIND: Record<string, number> = { tanne_a: 0.2, tanne_b: 0.16, kiefer: 0.22, zypresse: 0.24, laubbaum_a: 0.22, laubbaum_b: 0.2, totbaum: 0.05, busch_a: 0.09, busch_b: 0.09, grasbueschel: 0.1 };
/** Wind-Gewicht je Eckpunkt: wächst mit der Höhe (gleiche Kurve wie die Hafen-Pflanzen) */
function sway(g: BufferGeometry, h: number, amp: number): BufferGeometry {
  const pos = g.attributes.position, w = new Float32Array(pos.count);
  for (let q = 0; q < pos.count; q++) w[q] = amp * Math.pow(Math.min(1, Math.max(0, pos.getY(q) / Math.max(0.1, h))), 1.6);
  g.setAttribute('aWind', new BufferAttribute(w, 1));
  return g;
}

/** Hafen-Häuser für die Inseln aufbereitet (`tools/islands600/haus_stufen.mjs`): die Zwischen- und Fernstufen tragen einen gemeinsamen Atlas aus fünf Ansichten,
 *  die Blockhütte dunkles Glas vor den aufgemalten gelben Scheiben */
const HOUSE_FAR = PLINTH as readonly string[];
/** Nahstufe mit eigenen, dicht gepackten Karten vom Original (`tools/islands600/haus_nah.mjs`): im Hafen-Paket sind nur 8 – 10 % der Karte belegt (25 – 36 Bildpunkte je
 *  Meter, Flecken und Klötzchen aus der Nähe). Darüber liegt eine Nahkachel mit Halmen bzw. Putzkorn. */
const HOUSE_NEAR: Partial<Record<HarborAsset, { near: 'stroh' | 'putz'; k: number; /** Anteil der Aufsicht: Halme laufen dachabwärts, also fast nur von den Seiten projizieren */ top?: number }>> = { kolonialhaus: { near: 'putz', k: 0.5 }, strohhuette: { near: 'stroh', k: 0.8, top: 0.05 }, toskanahaus: { near: 'putz', k: 0.55 } };
/** Einfarbige Karte (gleiche Belegung wie die Hafen-Modelle, also gleiches Programm) */
function flat(r: number, g: number, b: number): Texture { const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return markShared(t); }
type HouseMat = Material & { map: Texture | null; normalMap: Texture | null; roughnessMap: Texture | null; metalnessMap: Texture | null };

/** Alles des Insel-Kits laden (nach dem Hafen-Paket: dessen Texturen tragen die Hafen-Modelle und die Baustoffe) */
export function loadKit600(harbor: HarborAssets, breathe: () => Promise<void> = async () => {}): Promise<Kit600> {
  return assetPool.get('islands600', async () => {
    const parts = new Map<string, KindParts>(), textures: Texture[] = [];
    const atlas = new Map<string, Material>();
    // Vorausgriff: alle Karten und die Haus-Nahstufe sofort anfordern, die Modelle mit einem Fenster von acht Dateien; verarbeitet wird in unveränderter Reihenfolge
    early(ready());
    const maps = (c: string, n: string, orm: string) => early(Promise.all([tex(c, true), tex(n, false), tex(orm, false)]));
    const rocks = early(loadRocks(BASE)), stone = { kalk: maps('kalk_c', 'kalk_n', 'kalk_orm'), basalt: maps('basalt_c', 'basalt_n', 'basalt_orm') }, leaves = Object.values(KIT).some((m) => m.atlas === 'laub') ? maps('laub_c', 'laub_n', 'laub_orm') : null;
    const farMap = early(tex('haus_fern_c', true)), nearFile = early(bytes(`${BASE}haus_nah.glb`)), houses = new Map(Object.keys(HOUSE_NEAR).filter((id) => harbor.models.get(id as HarborAsset)?.length).map((id) => [id, maps(`haus_c_${id}`, `haus_n_${id}`, `haus_orm_${id}`)] as const));
    const kitUrl = (id: string) => `${BASE}${id}.glb`, lodUrl = (id: string) => `${BASE}lod/${id}.glb`;
    const file = loadAhead([...Object.keys(KIT).filter((id) => !id.startsWith('sockel_')).map(kitUrl), ...(Object.keys(MODEL) as HarborAsset[]).filter((id) => harbor.models.get(id)?.length).map(lodUrl)], bytes, AHEAD);
    try { textures.push(...await rocks); } catch (e) { console.warn('Hangfels:', e); }
    for (const a of ['kalk', 'basalt'] as const) {
      const [c, n, orm] = await stone[a];
      textures.push(c, n, orm);
      // gleiche Karten-Belegung wie die Hafen-Modelle (Farbe, Relief, Rauheit, Metall): gleiches Programm
      // Basalt: die Aufnahme liegt linear bei 9 %, im Schatten fiel sie auf Schwarz; trockener Basalt reflektiert rund 14 %
      atlas.set(a, markShared(harborMaterial(toon({ color: a === 'basalt' ? '#fff8f0' : '#ffffff', map: c, normalMap: n, normalScale: 1.25, normalFlipY: true, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 }), { env: 0.95, grime: WALL_BOUNCE, near: { tex: NEAR.erde, k: 0.85 } })));
      // (Himmelslicht 0,95 statt 0,45: Findlinge standen auf der Schattenseite 27-mal dunkler als der Sand daneben)
      if (a === 'basalt') brighten(atlas.get(a)!, 1.9);
    }
    // Bäume und Sträucher: ausgestanzte Blattkarten wie der Farn des Hafens (gleiches Programm)
    if (leaves) {
      const [c, n, orm] = await leaves;
      textures.push(c, n, orm);
      const base = toon({ color: '#ffffff', map: c, normalMap: n, normalScale: 1, normalFlipY: true, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
      const mat = harborMaterial(base, { env: LEAF_ENV, grime: LEAF_BOUNCE });
      mat.alphaTest = 0.5; mat.side = DoubleSide; mat.shadowSide = DoubleSide;
      markWind(base);
      atlas.set('laub', markShared(brighten(mat, LAUB_GAIN)));
    }
    const city = cityMats(harbor.surfaces.stein, true) as unknown as Record<string, Material>;
    city.glut = new MeshBasicMaterial({ color: new Color(3.0, 0.85, 0.16) });
    for (const m of Object.values(city)) markShared(m);
    // Pflasterstraßen: dasselbe Material wie die Straßen von Ankerglück (gleiches Programm)
    const pave = harborMaterial(harbor.cobble, { env: 0.45, ground: 1, wetRough: 0.2 });
    pave.polygonOffset = true; pave.polygonOffsetFactor = -2; pave.polygonOffsetUnits = -4;
    setRoadMats({ pave: markShared(pave), kerb: city.stein });
    for (const [id, info] of Object.entries(KIT)) {
      if (id.startsWith('sockel_')) { const part: ModelPart = { geo: markShared(plinthGeo(info)), mat: city.stein }; parts.set(`k:${id}`, { lods: [[part], [part], [part]], color: true }); continue; }
      try {
        const l = await lodParts(await file(kitUrl(id))), lods: Part600[][] = [];
        for (let i = 0; i < 3; i++) lods.push((l.get(i) ?? []).map((p) => ({ geo: info.atlas === 'laub' ? sway(p.geo, info.max[1], LAUB_WIND[id] ?? 0.16) : p.geo, mat: info.family === 'natur' ? atlas.get(info.atlas ?? 'kalk')! : city[p.role] ?? city.stein, roof: info.family === 'bau' && ROOF_ROLE.has(p.role) })));
        if (info.family === 'bau') for (let i = 0; i < 3; i++) lods[i] = litParts(lods[i], city, i);
        parts.set(`k:${id}`, { lods: fill(lods), color: info.family === 'bau' });
      } catch (e) { console.warn('Insel-Kit:', id, e); }
      await breathe();
    }
    let far: { map: Texture; normal: Texture; orm: Texture } | null = null;
    try { far = { map: await farMap, normal: flat(128, 128, 255), orm: flat(255, 218, 0) }; textures.push(far.map); } catch (e) { console.warn('Haus-Atlas:', e); }
    let nah = new Map<string, BufferGeometry>();
    try { nah = await namedParts(await nearFile); } catch (e) { console.warn('Haus-Nahstufe:', e); }
    for (const id of Object.keys(MODEL) as HarborAsset[]) {
      const src = harbor.models.get(id), gain = LEAF_GAIN[id];
      if (!src?.length) continue;
      const base: ModelPart[] = gain ? src.map((p) => ({ geo: p.geo, mat: markShared(brighten(harborMaterial(p.mat, { env: LEAF_ENV, grime: LEAF_BOUNCE }), gain)) }))
        // Bauten und Kleinteile aus dem Hafen-Bestand: auf den Inseln dieselbe Rückstreuung wie das Kit (eigene Kopie, Ankerglück bleibt unberührt)
        : src.map((p) => ({ geo: p.geo, mat: markShared(brighten(harborMaterial(p.mat, { env: 0.45, ...HARBOR_MODEL_LOOK[id], grime: WALL_BOUNCE }), WARE_GAIN[id] ?? 1)) }));
      const lods: ModelPart[][] = [base];
      try {
        const l = await lodParts(await file(lodUrl(id))), amp = HARBOR_WIND[id];
        let mat = base[0].mat;
        if (far && HOUSE_FAR.includes(id)) {
          const m = markShared(brighten(harborMaterial(src[0].mat, { env: 0.45, grime: WALL_BOUNCE }), WARE_GAIN[id] ?? 1)) as HouseMat;
          m.map = far.map; m.normalMap = far.normal; m.roughnessMap = m.metalnessMap = far.orm; mat = m;
          const near = l.get(0), H = HOUSE_NEAR[id], part = nah.get(id);
          if (near) lods[0] = near.map((p) => ({ geo: p.geo, mat: base[0].mat }));
          if (H && part) {
            const [c, n, orm] = await houses.get(id)!, k = markShared(brighten(harborMaterial(src[0].mat, { env: 0.45, ...HARBOR_MODEL_LOOK[id], grime: WALL_BOUNCE, peelGain: H.top, near: { tex: NEAR[H.near], k: H.k } }), WARE_GAIN[id] ?? 1)) as HouseMat;
            textures.push(c, n, orm); k.map = c; k.normalMap = n; k.roughnessMap = k.metalnessMap = orm;
            lods[0] = [{ geo: part, mat: k }];
          }
        }
        for (const i of [1, 2]) lods.push((l.get(i) ?? []).map((p) => ({ geo: amp ? sway(p.geo, HARBOR_DIMS[id][2], amp) : p.geo, mat })));
      } catch (e) { console.warn('Insel-Kit LOD:', id, e); }
      parts.set(`h:${id}`, { lods: fill(lods), color: false });
      await breathe();
    }
    return { parts, textures };
  }, { scope: 'islands', pin: true, bytes: () => 60e6 });
}
/**
 * 6.0 – Scheiben der Häuser: am Tag dunkles Glas wie die übrigen Fenster, abends brennt dahinter Licht. Die Rolle `licht` bekommt dafür eine Kopie
 * im Glas-Teil und rückt selbst um wenige Zentimeter nach außen (mit der Entfernung mehr, sonst flimmern die beiden Flächen); wie hell sie ist,
 * steht je Haus in der Instanzfarbe (`PropField.setNight`). Gleiche Materialien, keine neuen Programme.
 */
const LIT_OUT = [0.012, 0.03, 0.06] as const;
function litParts(parts: Part600[], city: Record<string, Material>, lod: number): Part600[] {
  const i = parts.findIndex((p) => p.mat === city.licht);
  if (i < 0) return parts;
  const src = parts[i].geo, geo = src.clone(), pos = geo.attributes.position, nor = geo.attributes.normal, out = [...parts];
  for (let v = 0; v < pos.count; v++) {
    const x = nor.getX(v), y = nor.getY(v), z = nor.getZ(v), k = LIT_OUT[lod] / (Math.hypot(x, y, z) || 1);
    pos.setXYZ(v, pos.getX(v) + x * k, pos.getY(v) + y * k, pos.getZ(v) + z * k);
  }
  geo.computeBoundingSphere();
  out[i] = { geo: markShared(geo), mat: city.licht, lit: true };
  const g = out.findIndex((p) => p.mat === city.glas), both = g < 0 ? src : mergeGeometries([out[g].geo, src]);
  if (!both) return parts;
  both.computeBoundingSphere();
  const pane: Part600 = { geo: markShared(both), mat: city.glas };
  if (g < 0) out.push(pane); else out[g] = pane;
  return out;
}
/** fehlende Stufen durch die nächstfeinere ersetzen */
function fill(l: ModelPart[][]): ModelPart[][] { for (let i = 1; i < 3; i++) if (!l[i]?.length) l[i] = l[i - 1]; return l; }
