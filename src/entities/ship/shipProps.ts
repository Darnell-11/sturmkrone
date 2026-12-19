// 4.9.8c-4: Hero-Props der Gold-Master-Schiffe (14 Meshy-Modelle, normiert in tools/blender/build_meshy_props.py, gepackt mit
// tools/ships/build_props.mjs nach `public/assets/ships/props/<name>_ultra|high.glb`). Sie gehören zum Kit der Grafikstufe (goldMasterModel.ts):
// beim Warmstart und am Hafen 0 B, entsorgt mit dem Kit.
//
// 4.9.8c-6: Laden nach Bedarf. Mit dem Kit kommt nur die Grundausstattung (`BASE_PROP_IDS`: Laternen, Steuerrad, Kompass, Glocke); alles Weitere
// – Kanonen nur der benutzten Stufen, Kartentisch/Bücherregal, Heckwappen, die Endgame-Kosmetik (Galionsfiguren Basis/Gold, Palast-Möbel,
// Effekt-Träger) – lädt `ensureProps` auf Abruf, die Schiffe halten es über `holdProps`/`releaseProps` (Zähler je Modell). Fällt der Zähler auf 0,
// wird das Modell sofort entsorgt (Geometrie, Materialien, Texturen): im Grafikspeicher liegt nur, was gerade ein Schiff zeigt.
//
// Vertrag mit dem Export:
//  - Materialien `pm_wood`/`pm_iron`/`pm_gold` (je Modell ein Albedo-, Normal- und ORM-Satz), `pm_glass` (dünnes Laternenglas);
//  - COLOR_0 = Umgebungsverdeckung (RGB, A = 1), Extras am Haupt-Knoten: `kind`, Flammenpunkt (`flame`, Glas `glassR`/`glassH`), Nabe
//    des Steuerrads (`hub`, Kind-Knoten `wheel`), Mündung und Rohrachse der Kanonen (`muzzle`, `axisY`, `length`), `bbox`; Galionsfiguren
//    `plate` und `sockets` (Augen, Rachen/Schwinge), Kronleuchter `flames` (Kerzenspitzen), Kohlenbecken `flame`, Trophäenhalter `hub`;
//  - Halterpunkt im Ursprung (Heck-Laterne: Sockelboden, Wand-Laterne: Rückplatte z = 0, Hänge-Laterne: Öse y = 0, Kanone: Räder auf y = 0,
//    Mündung nach +Z, Galionsfigur: Mitte der Anschraubplatte, Figur nach +Z), Maße in Metern.
//
// Keine neuen Shader-Programme: Holz, Eisen und Gold nutzen genau die Optionen des Gold-Master-Rumpfs (Metall und Rauheit sind Uniforms, eigene
// Texturen ändern das Programm nicht), das Glas ist das gemeinsame `lanternGlass` der Welt-Laternen.
import { BufferAttribute, type BufferGeometry, DataTexture, DoubleSide, type Group, type Material, type Mesh, type MeshStandardMaterial, NoColorSpace, type Object3D, RGBAFormat, type Texture } from 'three';
import { preload } from '../../core/preload';
import type { QualityTier } from '../../data/qualityTiers';
import { clearShadowMapAfterDraw, markShared, onForget, releaseOwned } from '../../render/dispose';
import { lanternGlass } from '../../render/lampMaterials';
import { toon } from '../../render/toon';
import propBytesJson from '../../data/gm/prop_bytes.json';

/** 4.9.8c-6: Speicher je Prop und Fassung (Bytes wie `resBytes`) und flache Normal-Maps (`tools/ships/prop_bytes.mjs`) */
export interface PropBytes { high: number; ultra: number; flat: boolean; tilt: number }
export const PROP_BYTES = propBytesJson as unknown as Record<string, PropBytes>;
/**
 * 4.9.8c-6: Fremd-Fassung. Fremde Schiffe (KI, Mitspieler, Begleiter) holen unter Kino Ultra ihre Kanonen, ihr Heckwappen und ihre Kajütenmöbel
 * in der Hoch-Fassung unter einem eigenen Schlüssel (`<id>~h`): so trägt der Kit des eigenen Schiffs nie fremde Ultra-Modelle, und eine
 * fremde Hoch-Kopie verdrängt nie die Ultra-Fassung des eigenen Schiffs. Gezählt wird sie getrennt (`fremdBytes`, Pool-Bereich `ship:fremd`).
 */
export const FREMD = '~h';
export const isFremd = (id: string) => id.endsWith(FREMD);
/**
 * 4.9.8c-6b: Mitspieler-Fassung. Galionsfigur und Effekt-Träger fremder SPIELER-Schiffe (nie KI) kommen immer in der Hoch-Fassung unter eigenem
 * Schlüssel (`<id>~m`) und zählen in einem eigenen Budget (`peerBytes`, Pool-Bereich `ship:mmo`, Deckel `PEER_COSMETICS` in peerCosmetics.ts) –
 * nie im Schiffs-Pool des eigenen Schiffs.
 */
export const MITSPIELER = '~m';
export const isPeerProp = (id: string) => id.endsWith(MITSPIELER);
/** Schlüssel der Mitspieler-Fassung */
export const peerPropKey = (id: string) => (isPeerProp(id) ? id : propBase(id) + MITSPIELER);
/** Modell-Kennung ohne Fremd- oder Mitspieler-Zusatz */
export const propBase = (id: string) => (isFremd(id) ? id.slice(0, -FREMD.length) : isPeerProp(id) ? id.slice(0, -MITSPIELER.length) : id);
/** Schlüssel eines Props für ein Schiff: eigenes Schiff (und Werft-Vorschau) oder Stufe unter Ultra = Kennung, sonst die Fremd-Fassung */
export function fremdKey(id: string, own: boolean, tier: QualityTier): string {
  return own || tier !== 'ultra' || isFremd(id) || isPeerProp(id) || (BASE_PROP_IDS as readonly string[]).includes(id) ? id : id + FREMD;
}

/** Bytes eines Props in dieser Fassung (unbekannt: Schätzwert, Figur oder Prop) */
export function propBytesOf(id: string, ultra: boolean): number {
  if (isFremd(id) || isPeerProp(id)) { id = propBase(id); ultra = false; }
  if ((SMALL_PROPS as readonly string[]).includes(id)) ultra = false;
  const e = PROP_BYTES[id];
  if (e) return ultra ? e.ultra : e.high;
  return (id.startsWith('figurehead_') ? (ultra ? 29.1 : 8.0) : (ultra ? 6.5 : 2.5)) * 1048576;
}

/**
 * 4.9.8c-6: gemeinsame flache Normal-Map für Props, deren eigene praktisch flach ist (95 % der Texel unter 5,5° Neigung): gleiches Programm wie mit
 * eigener Karte, aber kein eigener Speicher (bei Hoch 0,35 – 1,4 MB je Prop). Geteilt, nie freigegeben.
 */
let flatNormalTex: DataTexture | null = null;
function flatNormal(): DataTexture {
  if (flatNormalTex) return flatNormalTex;
  const t = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, RGBAFormat);
  t.colorSpace = NoColorSpace;
  t.needsUpdate = true;
  return (flatNormalTex = markShared(t));
}

export const SHIP_PROP_IDS = [
  'lantern_stern_pedestal', 'lantern_wall_bracket', 'lantern_interior_hanging',
  'cannon_t1_rusty', 'cannon_t2_iron', 'cannon_t3_carronade', 'cannon_t4_bronze', 'cannon_t5_royal_gold',
  'prop_helm_wheel', 'prop_binnacle_compass', 'prop_ship_bell', 'prop_captain_chart_table', 'prop_captain_bookshelf', 'prop_stern_gold_crest_t5',
] as const;
export type ShipPropId = (typeof SHIP_PROP_IDS)[number];

/** 4.9.8c-6: Palast-Möbel und Effekt-Träger (gleicher Ordner und Vertrag wie die Hero-Props) */
export const COSMETIC_PROP_IDS = [
  'prop_palace_war_table', 'prop_captain_throne_chair', 'prop_palace_chandelier', 'prop_weapon_rack_trophy', 'prop_standing_globe_astrolabe',
  'prop_bow_brazier', 'prop_stern_brazier_ornate', 'prop_deck_trophy_banner_stand',
] as const;
export type CosmeticPropId = (typeof COSMETIC_PROP_IDS)[number];

/** 4.9.8c-6: Galionsfiguren (Ordner `cosmetics/`), Kennung `figurehead_<figur>` bzw. `figurehead_<figur>_gold` */
export type FigurePropId = `figurehead_${string}`;
export type PropId = ShipPropId | CosmeticPropId | FigurePropId;

/** mit dem Kit geladen und nie gezählt (jedes Gold-Master-Schiff zeigt sie) */
/**
 * 4.9.8c-8 Pool-Entschlackung: kleine Props (Kompass, Glocke, Wand- und Hängelaterne) laden auch unter Kino Ultra die Hoch-Fassung (Albedo 512 statt
 * 1K; −4,1 MB je Prop); Steuerrad und Heck-Laterne direkt vor der Steuer-Kamera bleiben 1K
 */
export const SMALL_PROPS: readonly ShipPropId[] = ['prop_binnacle_compass', 'prop_ship_bell', 'lantern_wall_bracket', 'lantern_interior_hanging'];
export const BASE_PROP_IDS: readonly ShipPropId[] = ['lantern_stern_pedestal', 'lantern_wall_bracket', 'lantern_interior_hanging', 'prop_helm_wheel', 'prop_binnacle_compass', 'prop_ship_bell'];

/** Kanonen-Modell je Kanonen-Stufe 1 … 5 */
export const CANNON_PROP: readonly ShipPropId[] = ['cannon_t1_rusty', 'cannon_t2_iron', 'cannon_t3_carronade', 'cannon_t4_bronze', 'cannon_t5_royal_gold'];

/** Extras des Haupt-Knotens (Blender → glTF-Extras → `userData`) */
export interface ShipPropInfo {
  kind: string;
  flame?: [number, number, number];
  flames?: [number, number, number][];
  glassR?: number;
  glassH?: number;
  hub?: [number, number, number];
  muzzle?: [number, number, number];
  axisY?: number;
  length?: number;
  plate?: [number, number];
  sockets?: { eyeL: [number, number, number]; eyeR: [number, number, number]; maw: [number, number, number] };
  bbox?: [[number, number, number], [number, number, number]];
}

/** Ressourcen eines geladenen Modells (einzeln entsorgbar) */
interface PropRes { mats: Material[]; geos: BufferGeometry[]; textures: Texture[]; bytes: number; file: string }

export interface ShipPropSet {
  tier: QualityTier;
  /** Vorlage je Modell (Materialien getauscht, Geometrien und Materialien geteilt: Kopien über `propClone`) */
  tpl: Map<string, Object3D>;
  info: Map<string, ShipPropInfo>;
  /** Dreiecke je Modell (Prüfungen, Prüfbogen) */
  tris: Map<string, number>;
  /** 4.9.8c-6: Ressourcen, Ladeaufträge und Nutzer je Modell (Grundausstattung ohne Zähler) */
  res: Map<string, PropRes>;
  loading: Map<string, Promise<boolean>>;
  users: Map<string, number>;
  /** Summe aller geladenen Modelle (Grafik- plus Arbeitsspeicher, wie der Kit zählt) – ohne die Fremd-Fassungen */
  bytes: number;
  /** 4.9.8c-6: Summe der geladenen Fremd-Fassungen (`<id>~h`, Hoch-Modelle fremder Schiffe unter Kino Ultra) */
  fremdBytes: number;
  /** 4.9.8c-6b: Summe der geladenen Mitspieler-Fassungen (`<id>~m`: Galionsfiguren und Effekt-Träger fremder Spieler-Schiffe) */
  peerBytes: number;
  /** Ladevorgänge und Entsorgungen (Prüfungen, Leaktest) */
  stats: { loads: number; frees: number; failed: number };
  disposed: boolean;
  /** nach jedem Laden und Entsorgen (der Kit führt seine Größe im Pool nach) */
  onChange?: (set: ShipPropSet) => void;
  /** letzte Anforderung je Modell (ms, `performance.now`): ungenutzte, lange nicht angeforderte Modelle räumt `sweepProps` ab */
  askedAt: Map<string, number>;
}

const BASE = `${import.meta.env.BASE_URL}assets/ships/`;

/** Datei eines Modells (Figuren in `cosmetics/`, alles andere in `props/`); `forceHigh`: die kleinere Fassung auch unter Kino Ultra */
export function propFile(id: string, tier: QualityTier, forceHigh = false): string {
  if (isFremd(id) || isPeerProp(id)) { id = propBase(id); forceHigh = true; }
  if ((SMALL_PROPS as readonly string[]).includes(id)) forceHigh = true;
  const t = tier === 'ultra' && !forceHigh ? 'ultra' : 'high';
  return `${BASE}${id.startsWith('figurehead_') ? 'cosmetics' : 'props'}/${id}_${t}.glb`;
}

/** Matt-Kalibrierung je Rolle (Metall fest, Rauheit als Faktor auf die ORM-Karte aus dem Export, gedeckelt auf die Vorgabe) */
const ROLE_PBR: Record<string, { metal: number; roughMin: number; roughMax: number }> = {
  pm_wood: { metal: 0, roughMin: 0.68, roughMax: 1.6 },
  pm_iron: { metal: 0.85, roughMin: 0.42, roughMax: 1.6 },
  pm_gold: { metal: 0.92, roughMin: 0.26, roughMax: 1.2 },
};

function resBytes(r: PropRes): number {
  let b = 0;
  for (const g of r.geos) {
    if (g.index) b += g.index.array.byteLength;
    for (const k of Object.keys(g.attributes)) b += (g.attributes[k] as BufferAttribute).array.byteLength;
  }
  for (const t of r.textures) {
    const img = t.image as { width?: number; height?: number } | undefined;
    b += (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34;
  }
  return Math.round(b);
}

async function loadOne(id: string, set: ShipPropSet, forceHigh: boolean) {
  const file = propFile(id, set.tier, forceHigh);
  const gltf = await preload.loader.loadAsync(file);
  const root = gltf.scene;
  const matOf = new Map<Material, Material>();
  const texSeen = new Set<Texture>();
  const r: PropRes = { mats: [], geos: [], textures: [], bytes: 0, file };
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
    if (!r.geos.includes(geo)) r.geos.push(geo);
    let mat = matOf.get(src);
    if (!mat) {
      if (src.name === 'pm_glass') mat = lanternGlass;
      else {
        const pbr = ROLE_PBR[src.name] ?? ROLE_PBR.pm_wood;
        const orm = (src.roughnessMap ?? src.metalnessMap) as Texture | null;
        // flache Normal-Map: die eigene nie hochladen, sondern sofort freigeben (das Bild stirbt mit ihr)
        let nrm = src.normalMap;
        if (nrm && PROP_BYTES[propBase(id)]?.flat) {
          if (!texSeen.has(nrm)) { texSeen.add(nrm); nrm.dispose(); (nrm.image as { close?: () => void } | null)?.close?.(); }
          nrm = flatNormal();
        }
        for (const t of [src.map, nrm, orm]) if (t && t !== flatNormalTex && !texSeen.has(t)) { texSeen.add(t); markShared(t); r.textures.push(t); }
        mat = markShared(toon({
          color: 0xffffff, vertexColors: true, map: src.map ?? undefined, side: DoubleSide, normalMap: nrm ?? undefined, normalScale: 1, normalFlipY: true,
          roughnessMap: orm ?? undefined, aoMap: orm ?? undefined, aoMapIntensity: 0.85, unique: true,
          roughness: Math.min(pbr.roughMax, Math.max(pbr.roughMin, src.roughness)), metalness: pbr.metal,
        }));
        r.mats.push(mat);
      }
      matOf.set(src, mat);
    }
    m.material = mat;
    m.castShadow = true;
    m.receiveShadow = true;
  });
  for (const m of matOf.keys()) m.dispose();
  r.bytes = resBytes(r);
  if (set.disposed) { freeRes(r); return; }
  root.name = propBase(id);
  set.tpl.set(id, root);
  set.info.set(id, info);
  set.tris.set(id, Math.round(tris));
  set.res.set(id, r);
  if (isFremd(id)) set.fremdBytes += r.bytes; else if (isPeerProp(id)) set.peerBytes += r.bytes; else set.bytes += r.bytes;
  set.stats.loads++;
  set.onChange?.(set);
}

/** 4.9.8c-6: über den zentralen Safe-Dispose (leert die Listen) */
function freeRes(r: PropRes) { releaseOwned(r); }

/** Leerer Satz einer Grafikstufe */
export function emptyPropSet(tier: QualityTier): ShipPropSet {
  return { tier, tpl: new Map(), info: new Map(), tris: new Map(), res: new Map(), loading: new Map(), users: new Map(), bytes: 0, fremdBytes: 0, peerBytes: 0, stats: { loads: 0, frees: 0, failed: 0 }, disposed: false, askedAt: new Map() };
}

/** Grundausstattung einer Grafikstufe laden (parallel); Fehler einzelner Modelle bleiben stumm (der Schiffsbauer greift dann auf die alte Form zurück) */
export async function loadShipProps(tier: QualityTier, ids: readonly string[] = BASE_PROP_IDS): Promise<ShipPropSet> {
  const set = emptyPropSet(tier);
  await ensureProps(set, ids);
  return set;
}

/** Fehlende Modelle laden (jedes nur einmal gleichzeitig); true, wenn danach alle da sind */
export function ensureProps(set: ShipPropSet, ids: readonly string[], forceHigh = false): Promise<boolean> {
  const jobs: Promise<boolean>[] = [];
  const now = performance.now();
  for (const id of ids) {
    set.askedAt.set(id, now);
    if (set.tpl.has(id)) {
      // 4.9.8c-6: falsche Fassung (Ultra statt Rückfall auf Hoch oder umgekehrt) und von niemandem benutzt: neu laden, sonst bleibt sie
      if (set.res.get(id)?.file === propFile(id, set.tier, forceHigh) || !freeProp(set, id)) continue;
    }
    let p = set.loading.get(id);
    if (!p) {
      p = loadOne(id, set, forceHigh).then(() => true, (e: unknown) => { set.stats.failed++; console.warn('Schiffs-Prop fehlt:', id, e); return false; })
        .finally(() => { set.loading.delete(id); });
      set.loading.set(id, p);
    }
    jobs.push(p);
  }
  if (!jobs.length) return Promise.resolve(true);
  return Promise.all(jobs).then((r) => r.every(Boolean) && ids.every((id) => set.tpl.has(id)));
}

/** Sind alle Modelle geladen? */
export const propsReady = (set: ShipPropSet | null | undefined, ids: readonly string[]) => !!set && ids.every((id) => set.tpl.has(id));

const isBase = (id: string) => (BASE_PROP_IDS as readonly string[]).includes(id);

/** Ein Schiffsmodell nutzt diese Props (Zähler; die Grundausstattung zählt nicht) */
export function holdProps(set: ShipPropSet | null | undefined, ids: readonly string[]) {
  if (!set) return;
  for (const id of ids) if (!isBase(id)) set.users.set(id, (set.users.get(id) ?? 0) + 1);
}

/**
 * Ein Schiffsmodell gibt seine Props frei; ohne Nutzer wird das Modell entsorgt – nach dem laufenden Aufruf (Mikro-Aufgabe), damit ein Umbau
 * (altes Modell weg, neues mit denselben Kanonen gebaut) nichts entlädt, was das neue Modell gleich wieder braucht
 */
export function releaseProps(set: ShipPropSet | null | undefined, ids: readonly string[]) {
  if (!set) return;
  for (const id of ids) {
    if (isBase(id)) continue;
    const n = (set.users.get(id) ?? 0) - 1;
    if (n > 0) { set.users.set(id, n); continue; }
    set.users.delete(id);
    freeLater(set, id);
  }
}

const pendingFree: { set: ShipPropSet; id: string }[] = [];
function freeLater(set: ShipPropSet, id: string) {
  if (!pendingFree.length) queueMicrotask(flushFree);
  pendingFree.push({ set, id });
}
function flushFree() {
  const list = pendingFree.splice(0);
  for (const { set, id } of list) if (!set.disposed) freeProp(set, id);
}

/**
 * Ungenutzte Modelle abräumen, die seit `idleMs` niemand mehr angefordert hat (vorgeladen und dann doch nicht gebaut, etwa beim schnellen
 * Durchschalten in der Werft). Gibt die Zahl der entsorgten Modelle zurück.
 */
export function sweepProps(set: ShipPropSet | null | undefined, now: number, idleMs = 4000): number {
  if (!set || set.disposed) return 0;
  let n = 0;
  for (const id of [...set.res.keys()]) {
    if (isBase(id) || (set.users.get(id) ?? 0) > 0 || set.loading.has(id)) continue;
    if (now - (set.askedAt.get(id) ?? 0) < idleMs) continue;
    if (freeProp(set, id)) n++;
  }
  return n;
}

/** Wird ein Modell gerade von einem Schiff benutzt? (Budget: ungenutzte zählen als frei) */
export const propUsers = (set: ShipPropSet | null | undefined, id: string) => set?.users.get(id) ?? 0;

/**
 * Nutzung eines Schiffsmodells: die Gruppe trägt in `userData.propHold` ihren Satz und die gehaltenen Modelle; `disposeObject` (Umbau,
 * Abbau, Vorschau, Ersatzmodell) gibt sie über diesen Haken frei – kein Weg, ein Modell zu entsorgen, vergisst die Props.
 */
export interface PropHold { set: ShipPropSet; ids: string[] }
export function holdOne(hold: PropHold, id: string) {
  if (isBase(id) || hold.ids.includes(id)) return;
  hold.ids.push(id);
  holdProps(hold.set, [id]);
}
onForget((o) => {
  const h = o.userData.propHold as PropHold | undefined;
  if (!h) return;
  o.userData.propHold = undefined;
  releaseProps(h.set, h.ids);
});

/** Modell ohne Nutzer entsorgen (auch vorgeladene, die nie gezeigt wurden) */
export function freeProp(set: ShipPropSet, id: string): boolean {
  if (isBase(id) || (set.users.get(id) ?? 0) > 0) return false;
  const r = set.res.get(id);
  if (!r) return false;
  freeRes(r);
  set.res.delete(id);
  set.tpl.delete(id);
  set.info.delete(id);
  set.tris.delete(id);
  if (isFremd(id)) set.fremdBytes -= r.bytes; else if (isPeerProp(id)) set.peerBytes -= r.bytes; else set.bytes -= r.bytes;
  set.stats.frees++;
  set.onChange?.(set);
  return true;
}

/** Bytes einer Auswahl (nur geladene) */
export function propBytes(set: ShipPropSet | null | undefined, ids: readonly string[]): number {
  let b = 0;
  if (set) for (const id of ids) b += set.res.get(id)?.bytes ?? 0;
  return b;
}

/** Datei, aus der ein geladenes Modell stammt (Prüfungen: Ultra- oder Hoch-Fassung) */
export const propSource = (set: ShipPropSet | null | undefined, id: string) => set?.res.get(id)?.file ?? null;

/** Kopie eines Modells (teilt Geometrien und Materialien mit der Vorlage; `disposeObject` lässt beides stehen) oder null */
export function propClone(set: ShipPropSet | null | undefined, id: string): Group | null {
  const t = set?.tpl.get(id);
  if (!t) return null;
  const g = t.clone(true) as Group;
  g.userData.prop = id;
  // 4.9.8c-6 Leck-Sweep: texturierte Schattenwerfer leeren nach dem Schatten-Zeichnen die Karte des Tiefen-Materials (sonst hält three.js die
  // Textur des zuletzt gezeichneten Modells fest, auch wenn es längst entsorgt ist)
  g.traverse((c) => { if ((c as Mesh).isMesh && c.castShadow) clearShadowMapAfterDraw(c); });
  return g;
}

/** Kind-Knoten einer Kopie nach Namen (Steuerrad: `wheel`, Glas: `glass`) */
export function propNode(o: Object3D, name: string): Object3D | null {
  let hit: Object3D | null = null;
  o.traverse((c) => { if (!hit && c.name === name) hit = c; });
  return hit;
}

export function disposeShipProps(set: ShipPropSet) {
  set.disposed = true;
  for (const r of set.res.values()) freeRes(r);
  set.res.clear();
  set.tpl.clear();
  set.info.clear();
  set.tris.clear();
  set.users.clear();
  set.bytes = 0;
  set.fremdBytes = 0;
  set.peerBytes = 0;
}
