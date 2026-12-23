// 4.9.8c-2: Gold-Master-Schiffe aus Blender (`public/assets/ships/<klasse>/<klasse>.glb`, gebaut von tools/blender/build_fleet.py)
// auf Abruf über den Schiffs-Pool (`ship:<klasse>`, core/shipClassPool.ts): beim Warmstart und am Hafen 0 B, geladen erst, wenn ein Schiff der Klasse
// in der Nähe ist (`requestGoldMaster`). Solange das Modell fehlt (oder abgelehnt wurde), baut `buildShipSteps` den alten prozeduralen Rumpf.
// 4.9.8c-5: die Klassen-Dateien tragen nur Geometrie und Rollen-Namen; Trim-Texturen, Materialien, Anker-/Truhen-Texturen und die 14 Hero-Props
// liegen EINMAL je Grafikstufe im Kit (`ship:kit:<stufe>`, `public/assets/ships/kit/kit_<stufe>.glb`), den alle geladenen Klassen teilen
// (Zähler je Klasse; die letzte entsorgte Klasse nimmt den Kit mit).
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
import { markShared, releaseOwned } from '../../render/dispose';
import { harborMaterial, toon } from '../../render/toon';
import { disposeShipProps, ensureProps, loadShipProps, propBytes, propsReady, sweepProps, type ShipPropSet } from './shipProps';
import { disposeShipModules, loadShipModules, type ModuleSet } from './shipModules';

/** Anstrich-Zonen (gleiche Reihenfolge wie `Z_*` in tools/blender/gmship_hull.py) */
export const GM_ZONE = {
  wood: 0, hull: 1, black: 2, ochre: 3, upper: 4, gold: 5, copper: 6, iron: 7, red: 8, varnish: 9, rope: 10, tex: 11, cream: 12, tar: 13, blue: 14, deck: 15,
} as const;

/** Faktor der Eckpunktfarbe im Export (RGB wurde durch ihn geteilt, damit 1,0 nicht abschneidet) */
const BAKE_GAIN = 1.25;
/** Schattierung als 8 Bit: Wert × `RGB_K` = Verwitterung × AO × `BAKE_GAIN`; `RGB_ONE` steht für Teile ohne Eckpunktfarbe (≈ 1) */
const RGB_K = BAKE_GAIN / 255;
const RGB_ONE = 204;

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
/** 4.9.8c-5: Blattgold der Stufe-5-Zier (Vorgabe Metall ≈ 0,90, Rauheit 0,28 – 0,36) */
export const GM_GOLD = { metal: 0.9, rough: 0.34 } as const;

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
/** `room`: die Scheibe trägt Raumdaten (Farbe und UV, siehe `paneRooms`) und zeigt einen Innenraum; sonst (Oberlicht) leuchtet sie als Fläche */
export interface GmPane { geo: BufferGeometry; center: Vector3; room: boolean }

export interface GoldMasterAsset {
  klasse: string;
  tier: QualityTier;
  file: string;
  nodes: Map<string, GmNode>;
  /** Materialien je Rolle (aus dem Kit: geteilt von allen Klassen derselben Grafikstufe, entsorgt mit dem Kit) */
  mats: Record<string, Material>;
  panes: GmPane[];
  /** je Quell-Geometrie: Verwitterung × AO (×1,25) und Zone je Eckpunkt */
  /** Verwitterung × AO je Ecke als 8 Bit (× `RGB_K`) und Zone; daraus entsteht je Anstrich die Farb-Spur (`paintedGeometry`) */
  shade: Map<BufferGeometry, { rgb: Uint8Array; zone: Uint8Array }>;
  /** Farb-Varianten je Anstrich-Schlüssel */
  variants: Map<string, Map<BufferGeometry, BufferGeometry>>;
  textures: Texture[];
  /**
   * 4.9.8c-4: Hero-Props (Laternen, Kanonen je Stufe, Steuerrad, Kompass, Glocke, Kajüte, Heckwappen) – seit 4.9.8c-5 aus dem Kit, seit
   * 4.9.8c-6 nur die Grundausstattung fest, alles Weitere auf Abruf (`ensureGmProps`, Zähler je Schiffsmodell)
   */
  props: ShipPropSet | null;
  /** 4.9.8c-8: Meshy-Bausteine des Kits (Geländer, Knie, Gold-Fries, Taurolle, Gräting), geteilt von allen Klassen */
  modules: ModuleSet | null;
  /** eigene Bytes der Klasse (Geometrie, Farb-Spuren); der Kit zählt getrennt (`kitBytes`) */
  bytes: number;
  kitBytes: number;
  /** 4.9.8c-8: entsorgt (Knoten geleert) – darf nie mehr gebaut werden */
  disposed?: boolean;
  loadMs: number;
}

/** 4.9.8c-5: gemeinsamer Satz einer Grafikstufe (Trim-Atlas, Materialien, Pool-Prop-Texturen, Hero-Props) */
export interface GmKit {
  tier: 'ultra' | 'high'; mats: Record<string, Material>; textures: Texture[]; props: ShipPropSet | null;
  /** 4.9.8c-8: die fünf Meshy-Bausteine (fest, zählen im Trim-Teil) */
  modules: ModuleSet | null;
  /** Trim-Atlas und Pool-Prop-Texturen (fest) und Gesamtgröße samt der gerade geladenen Props (wächst und schrumpft, 4.9.8c-6) */
  trimBytes: number;
  bytes: number;
}

const BASE = `${import.meta.env.BASE_URL}assets/ships/`;

let tierNow: QualityTier = 'high';
let pool: ShipClassPool | null = null;
const shipPool = (): ShipClassPool => (pool ??= new ShipClassPool(assetPool, tierNow));
const loaded = new Map<string, GoldMasterAsset>();
const pending = new Set<string>();
const failed = new Set<string>();
/** Prüfwerte (Konsole: `goldMasterStats`) */
export const goldMasterStats = { requests: 0, loads: 0, rejected: 0, failed: 0, lastMs: 0, bytes: 0, kitBytes: 0, fremdBytes: 0, peerBytes: 0, kitLoads: 0, variants: 0 };
const kitRefs = new Map<string, number>();
const kitTier = (t: QualityTier): 'ultra' | 'high' => (t === 'ultra' ? 'ultra' : 'high');
export const gmKitKey = (t: QualityTier) => `ship:kit:${kitTier(t)}`;
/** 4.9.8c-6: Pool-Eintrag der Fremd-Fassungen (Hoch-Modelle fremder Schiffe unter Kino Ultra, `fremdKey`): getrennt vom Kit des eigenen Schiffs */
export const gmFremdKey = (t: QualityTier) => `ship:fremd:${kitTier(t)}`;
/** 4.9.8c-6b: Pool-Eintrag der Mitspieler-Kosmetik (`<id>~m`, Deckel `PEER_COSMETICS.capBytes`): getrennt vom eigenen Schiffs-Pool */
export const gmPeerKey = (t: QualityTier) => `ship:mmo:${kitTier(t)}`;
/** Geladene Klassen und Kit-Zähler (Prüfungen: LRU-Stresstest) */
export function goldMasterPoolInfo(): { classes: string[]; kits: Record<string, number> } {
  return { classes: pool ? pool.loaded() : [], kits: Object.fromEntries(kitRefs) };
}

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
    // Deckel je Klasse: eigene Geometrie plus der geteilte Kit (so viel braucht ein einzelnes Schiff dieser Klasse)
    budget: (a: GoldMasterAsset) => a.bytes + a.kitBytes,
    dispose: (a: GoldMasterAsset) => { if (loaded.get(klasse) === a) loaded.delete(klasse); disposeAsset(a); },
  }).then((a) => {
    // 4.9.8c-8: während des Ladens verdrängt und schon entsorgt (leere Knoten) – nicht merken, die nächste Anforderung lädt neu
    if (a.disposed) return;
    loaded.set(klasse, a);
    goldMasterStats.loads++;
    goldMasterStats.lastMs = a.loadMs;
    goldMasterStats.bytes = a.bytes;
    goldMasterStats.kitBytes = a.kitBytes;
  }).catch((e: unknown) => {
    failed.add(klasse);
    if (e instanceof ShipBudgetError) goldMasterStats.rejected++;
    else goldMasterStats.failed++;
    console.warn('Gold-Master-Schiff nicht geladen, prozeduraler Rumpf bleibt:', klasse, e);
  }).finally(() => pending.delete(klasse));
}

/** 4.9.8c-13: Laden endgültig gescheitert (Fehler oder Budget-Ablehnung) – dann bleibt der prozedurale Rumpf als letzte Rückfallebene */
export function goldMasterFailed(klasse: string): boolean { return failed.has(klasse); }

/** 4.9.8c-13: geladenes Modell gehört zu einer anderen Grafikstufe (Titelschiff in der Hoch-Fassung, Sitzung auf Kino Ultra) */
export function goldMasterTierStale(klasse: string): boolean {
  const a = loaded.get(klasse);
  return !!a && kitTier(a.tier) !== kitTier(tierNow);
}
/**
 * 4.9.8c-13: Modell einer anderen Grafikstufe freigeben, damit die nächste Anforderung die Fassung der Sitzung lädt – nur, wenn kein Schiff in der
 * Szene es mehr hält (sonst bleibt es bis zum Neustart, wie bisher). true = freigegeben.
 */
export function retierGoldMaster(klasse: string): boolean {
  if (!goldMasterTierStale(klasse) || (pool && pool.holdCount(klasse) > 0)) return false;
  loaded.delete(klasse);
  shipPool().drop(klasse);
  return true;
}

/** 4.9.8c-13: erster Blick auf ein geladenes Modell, dessen Kern-Ausstattung noch lädt (ms), je Klasse */
const coreSeen = new Map<string, number>();
/** längstes Warten auf die Kern-Ausstattung, bevor ein Spawn trotzdem freigegeben wird (die fehlenden Teile hängt `pumpLateProps` nach) */
export const GM_SPAWN_CORE_WAIT = 3000;

/**
 * 4.9.8c-13: Darf ein Schiff dieser Klasse JETZT entstehen, ohne dass ein Alt-Modell (prozeduraler Rumpf) in die Szene kommt? Fordert Modell und
 * Kern-Ausstattung an und meldet true, sobald beides da ist (Kern höchstens `GM_SPAWN_CORE_WAIT` ms abgewartet) – bzw. für Klassen ohne
 * Gold-Master oder nach endgültigem Fehlschlag. Spawn-Stellen fragen das vor `new Ship`, sonst warten sie einen Takt.
 */
export function gmReady(klasse: string, core: readonly string[] = []): boolean {
  if (!hasGoldMaster(klasse) || failed.has(klasse)) return true;
  const a = loaded.get(klasse);
  if (!a) { requestGoldMaster(klasse); return false; }
  if (!core.length || !a.props || propsReady(a.props, core)) { coreSeen.delete(klasse); return true; }
  const now = performance.now();
  const t0 = coreSeen.get(klasse);
  if (t0 === undefined) { coreSeen.set(klasse, now); void ensureGmProps(klasse, core); return false; }
  return now - t0 > GM_SPAWN_CORE_WAIT;
}

/**
 * 4.9.8c-13: Modell der Klasse laden und warten, bis es da ist (oder endgültig fehlt) – vor dem Bau eines Schiffs, das sofort sichtbar ist
 * (Titelbild, eigenes Schiff beim Spielstart, Klassenwechsel, Raid- und Prolog-Bühne). Mit `core` auch die Kern-Ausstattung.
 */
export function preloadGoldMaster(klasse: string, core: readonly string[] = []): Promise<void> {
  if (!hasGoldMaster(klasse)) return Promise.resolve();
  requestGoldMaster(klasse);
  return new Promise<void>((res) => {
    const t0 = performance.now();
    const poll = () => {
      if (failed.has(klasse) || performance.now() - t0 > 20000) { res(); return; }
      if (loaded.has(klasse)) {
        if (!core.length) { res(); return; }
        void ensureGmProps(klasse, core).then(() => res(), () => res());
        return;
      }
      if (!pending.has(klasse)) requestGoldMaster(klasse);
      setTimeout(poll, 40);
    };
    poll();
  });
}

/** Ein Schiff dieser Klasse steht mit dem Modell in der Szene (nie verdrängen) bzw. ist abgebaut */
export function goldMasterHold(klasse: string) { shipPool().hold(klasse); }
export function goldMasterRelease(klasse: string) { shipPool().release(klasse); }

/**
 * 4.9.8c-6: Speicher-Deckel eines Schiffs dieser Klasse und sein fester Anteil in Bytes: eigene Geometrie und Trim-Texturen des Kits (die Props
 * rechnet `planCosmetics` aus der Tabelle dazu); null = Modell nicht geladen. Grundlage des Budget-Wächters der Kosmetik.
 */
export function gmBudget(klasse: string): { cap: number; classBytes: number; trimBytes: number } | null {
  const a = loaded.get(klasse);
  if (!a) return null;
  return { cap: shipPool().capBytes, classBytes: a.bytes, trimBytes: Math.max(0, a.kitBytes - (a.props ? a.props.bytes : 0)) };
}

/** Props eines Schiffs nachladen (Kanonen der Stufe, Möbel, Galionsfigur, Effekt-Träger); true, wenn danach alle da sind */
export function ensureGmProps(klasse: string, ids: readonly string[], forceHigh: readonly string[] = []): Promise<boolean> {
  const a = loaded.get(klasse);
  if (!a?.props) return Promise.resolve(false);
  const set = a.props;
  const hi = ids.filter((id) => forceHigh.includes(id)), lo = ids.filter((id) => !forceHigh.includes(id));
  return Promise.all([ensureProps(set, lo), ensureProps(set, hi, true)]).then(([x, y]) => x && y);
}

/** Sind diese Props geladen? (synchron, für `buildShipSteps`) */
export function gmPropsReady(klasse: string, ids: readonly string[]): boolean { return propsReady(loaded.get(klasse)?.props, ids); }
/** Bytes geladener Props (Budget-Rechnung) */
export function gmPropBytes(klasse: string, ids: readonly string[]): number { return propBytes(loaded.get(klasse)?.props, ids); }

/** Ungenutzte, lange nicht angeforderte Props aller geladenen Sätze entsorgen (vorgeladen, dann doch nicht gebraucht); Zahl der entsorgten */
export function gmSweepProps(now: number, idleMs = 4000): number {
  const seen = new Set<ShipPropSet>();
  let n = 0;
  for (const a of loaded.values()) {
    if (!a.props || seen.has(a.props)) continue;
    seen.add(a.props);
    n += sweepProps(a.props, now, idleMs);
  }
  return n;
}

// ---------------------------------------------------------------- Laden

async function loadAsset(klasse: string, tier: QualityTier): Promise<GoldMasterAsset> {
  const t0 = performance.now();
  const file = `${BASE}${klasse}/${klasse}.glb`;
  const kitP = acquireKit(tier);
  let kit: GmKit;
  let gltf: Awaited<ReturnType<typeof preload.loader.loadAsync>>;
  try {
    [kit, gltf] = await Promise.all([kitP, preload.loader.loadAsync(file)]);
  } catch (e) {
    // Kit nur freigeben, wenn er geladen wurde (ein fehlgeschlagener Kit hat seinen Zähler schon zurückgenommen)
    kitP.then(() => releaseKit(tier), () => undefined);
    throw e;
  }
  const nodes = new Map<string, GmNode>();
  const gltfMats = new Set<Material>();
  const shade = new Map<BufferGeometry, { rgb: Uint8Array; zone: Uint8Array }>();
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
    // 4.9.8c-5: die Datei trägt die Farbe ohnehin mit 8 Bit (Draco `quantizeColor: 8`) – als Uint8 statt Float32 (ein Viertel des Speichers)
    const rgb = new Uint8Array(n * 3), zone = new Uint8Array(n);
    const q8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let i = 0; i < n; i++) {
      if (col) {
        rgb[i * 3] = q8(col.getX(i)); rgb[i * 3 + 1] = q8(col.getY(i)); rgb[i * 3 + 2] = q8(col.getZ(i));
        zone[i] = col.itemSize >= 4 ? Math.max(0, Math.min(15, Math.floor(col.getW(i) * 16))) : 0;
      } else { rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = RGB_ONE; zone[i] = GM_ZONE.wood; }
    }
    if (col) geo.deleteAttribute('color');
    shade.set(geo, { rgb, zone });
    markShared(geo);
    const entry = nodes.get(node.name) ?? { name: node.name, pos: node.position.clone(), quat: node.quaternion.clone(), parts: [] };
    entry.parts.push({ geo, role });
    nodes.set(node.name, entry);
  });
  for (const g of drop) g.dispose();
  for (const m of gltfMats) m.dispose();
  const panes = glassPanes(nodes.get('glas'));
  nodes.delete('glas');
  // 4.9.8c-5: kompakte GPU-Spuren (gleiches Bild): Normalen als normiertes Int16, Index als Uint16, wo die Ecken reichen
  for (const n of nodes.values()) for (const p of n.parts) compactGeo(p.geo);
  // Speicher ehrlich: GPU-Spuren + Schattierung (Farbe, Zone) + die Farb-Spur eines Anstrichs (Float32 × 3 je Ecke)
  let bytes = 0;
  for (const n of nodes.values()) for (const p of n.parts) {
    const sh = shade.get(p.geo);
    bytes += geoBytes(p.geo) + (sh ? sh.rgb.byteLength + sh.zone.byteLength + sh.zone.length * 12 : 0);
  }
  return {
    klasse, tier, file, nodes, mats: kit.mats, panes, shade, variants: new Map(), textures: [], props: kit.props, modules: kit.modules, bytes: Math.round(bytes), kitBytes: kit.bytes,
    loadMs: Math.round(performance.now() - t0),
  };
}

// ---------------------------------------------------------------- Kit (4.9.8c-5)

/** Kit der Grafikstufe holen (lädt beim ersten Mal; Zähler je Klasse) */
function acquireKit(tier: QualityTier): Promise<GmKit> {
  const key = gmKitKey(tier);
  kitRefs.set(key, (kitRefs.get(key) ?? 0) + 1);
  return assetPool.get(key, () => loadKit(kitTier(tier)), { scope: 'ship:kit', bytes: (k: GmKit) => k.bytes, dispose: disposeKit }).catch((e: unknown) => {
    releaseKit(tier);
    throw e;
  });
}

/** Eine Klasse gibt den Kit frei; ohne Klasse wird er entsorgt */
function releaseKit(tier: QualityTier) {
  const key = gmKitKey(tier);
  const n = (kitRefs.get(key) ?? 0) - 1;
  if (n > 0) { kitRefs.set(key, n); return; }
  kitRefs.delete(key);
  assetPool.evict(key);
}

async function loadKit(tier: 'ultra' | 'high'): Promise<GmKit> {
  const propsP = loadShipProps(tier).catch((e: unknown) => { console.warn('Schiffs-Props nicht geladen:', e); return null; });
  const modulesP = loadShipModules(tier).catch((e: unknown) => { console.warn('Schiffs-Bausteine nicht geladen:', e); return null; });
  const gltf = await preload.loader.loadAsync(`${BASE}kit/kit_${tier}.glb`);
  const texOf = new Map<string, GmTextures>();
  gltf.scene.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mat = m.material as MeshStandardMaterial;
    if (mat?.map && !texOf.has(mat.name)) texOf.set(mat.name, { albedo: mat.map, normal: mat.normalMap!, orm: mat.roughnessMap ?? mat.metalnessMap! });
    m.geometry.dispose();
    mat?.dispose();
  });
  // Materialien: Optionen wie das alte Rumpf- bzw. Deck-Material (gleiche Programme), Metall und Rauheit als Uniform
  const trim = texOf.get('gm_wood');
  if (!trim) throw new Error('Schiffs-Kit: Trim-Texturen fehlen');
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
    // 4.9.8c-5: poliertes Blattgold (Metall 0,9, Rauheit 0,34 × ORM-Kanal des Gold-Streifens; nur Uniforms, kein neues Programm)
    gm_gold: toon({ ...hullOpts(trim), roughness: GM_GOLD.rough, metalness: GM_GOLD.metal }),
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
  let bytes = 0;
  for (const t of textures) {
    const img = t.image as { width?: number; height?: number } | undefined;
    bytes += (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34;
  }
  const props = await propsP;
  const modules = await modulesP;
  const trimBytes = Math.round(bytes) + (modules ? modules.bytes : 0);
  goldMasterStats.kitLoads++;
  const kit: GmKit = { tier, mats, textures: [...textures], props, modules, trimBytes, bytes: trimBytes + (props ? props.bytes : 0) };
  // 4.9.8c-6: Props auf Abruf ändern die Größe des Kits – im Pool, an den geladenen Klassen und in den Prüfwerten nachführen
  if (props) props.onChange = () => syncKitBytes(kit);
  // Fremd-Fassungen zählen in einem eigenen, festgehaltenen Pool-Eintrag (Größe führt `syncKitBytes` nach)
  if (props) void assetPool.get(gmFremdKey(tier), () => Promise.resolve(true), { scope: 'ship:fremd', pin: true, bytes: () => props.fremdBytes });
  if (props) void assetPool.get(gmPeerKey(tier), () => Promise.resolve(true), { scope: 'ship:mmo', pin: true, bytes: () => props.peerBytes });
  return kit;
}

/** Größe des Kits nach dem Laden oder Entsorgen eines Props nachführen (Pool, Klassen derselben Stufe, Prüfwerte) */
function syncKitBytes(kit: GmKit) {
  kit.bytes = kit.trimBytes + (kit.props ? kit.props.bytes : 0);
  assetPool.resize(`ship:kit:${kit.tier}`, kit.bytes);
  for (const a of loaded.values()) if (a.props === kit.props) a.kitBytes = kit.bytes;
  goldMasterStats.kitBytes = kit.bytes;
  const fb = kit.props ? kit.props.fremdBytes : 0;
  assetPool.resize(gmFremdKey(kit.tier), fb);
  goldMasterStats.fremdBytes = fb;
  const pb = kit.props ? kit.props.peerBytes : 0;
  assetPool.resize(gmPeerKey(kit.tier), pb);
  goldMasterStats.peerBytes = pb;
}

function disposeKit(k: GmKit) {
  // 4.9.8c-6: zentraler Safe-Dispose (Materialien und Texturen des Kits; die Props geben ihre eigenen Sätze frei)
  releaseOwned({ mats: Object.values(k.mats), textures: k.textures });
  if (k.props) disposeShipProps(k.props);
  if (k.modules) disposeShipModules(k.modules);
  assetPool.resize(gmFremdKey(k.tier), 0);
  assetPool.resize(gmPeerKey(k.tier), 0);
}

/**
 * 4.9.8c-5: Normalen als normiertes Int16 (statt Float32) und Index als Uint16, wenn das Teil höchstens 65 535 Ecken hat. Das Bild bleibt gleich
 * (WebGL entnormiert im Eckpunkt-Shader, `getX` auf der CPU ebenso); so passt auch der Leviathan mit UV-Spur unter den Deckel der Stufe Hoch.
 */
function compactGeo(g: BufferGeometry) {
  const nrm = g.getAttribute('normal') as BufferAttribute | undefined;
  if (nrm && nrm.array instanceof Float32Array && !(nrm as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) {
    const src = nrm.array, q = new Int16Array(src.length);
    for (let i = 0; i < src.length; i++) q[i] = Math.round(Math.max(-1, Math.min(1, src[i])) * 32767);
    g.setAttribute('normal', new BufferAttribute(q, nrm.itemSize, true));
  }
  const idx = g.index;
  if (idx && idx.array instanceof Uint32Array && g.getAttribute('position').count <= 65535) g.setIndex(new BufferAttribute(Uint16Array.from(idx.array), 1));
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
      out.push({ geo: markShared(g), center: center.add(node.pos), room: false });
    }
    src.dispose();
    p.geo.dispose();
  }
  paneRooms(out);
  return out;
}

/** Fensterbank über dem Fußboden und kleinste halbe Raumbreite (m) */
const PANE_SILL = 0.62, PANE_ROOM_MIN = 2.1;
/**
 * 6.0: Raumdaten der Scheiben für den gerechneten Innenraum (`render/windowPart.ts`). Scheiben derselben Seite und Höhe gehören zu EINER Reihe und
 * blicken in denselben Raum. `uv` = Lage in der Scheibe (−1 … 1), `color` = [Mitte der Scheibe entlang der Reihe, Höhe über dem Fußboden,
 * ± halbe Raumbreite (positiv = Kapitänskajüte: oberste Reihe am Heck)]. Achsen wie im Shader: x = (az.z, 0, −az.x) mit az = Blick nach außen.
 */
export function paneRooms(panes: GmPane[]): void {
  interface Info { p: GmPane; ax: number; az: number; s: number; y: number; hw: number; hh: number; ms: number; mh: number }
  const list: Info[] = [];
  for (const p of panes) {
    const pos = p.geo.getAttribute('position'), nor = p.geo.getAttribute('normal');
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < nor.count; i++) { nx += nor.getX(i); ny += nor.getY(i); nz += nor.getZ(i); }
    if (Math.abs(ny) > Math.hypot(nx, nz)) continue;
    const stern = Math.abs(nz) > Math.abs(nx), ax = stern ? Math.sign(nz) : 0, az = stern ? 0 : -Math.sign(nx);
    let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pos.count; i++) { const s = pos.getX(i) * ax + pos.getZ(i) * az, y = pos.getY(i); s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    list.push({ p, ax, az, s: p.center.x * ax + p.center.z * az, y: p.center.y, hw: Math.max(0.05, (s1 - s0) / 2), hh: Math.max(0.05, (y1 - y0) / 2), ms: (s0 + s1) / 2, mh: (y0 + y1) / 2 });
  }
  let top = -Infinity;
  for (const o of list) if (o.ax !== 0) top = Math.max(top, o.y);
  const done = new Set<Info>();
  for (const o of list) {
    if (done.has(o)) continue;
    const row = list.filter((q) => !done.has(q) && q.ax === o.ax && q.az === o.az && Math.abs(q.y - o.y) < 0.75);
    let a = Infinity, b = -Infinity, sill = Infinity, high = -Infinity;
    for (const q of row) { done.add(q); a = Math.min(a, q.s + q.ms - q.hw); b = Math.max(b, q.s + q.ms + q.hw); sill = Math.min(sill, q.y + q.mh - q.hh); high = Math.max(high, q.y); }
    const mid = (a + b) / 2, half = Math.max(PANE_ROOM_MIN, (b - a) / 2) * (o.ax !== 0 && high >= top - 0.01 ? 1 : -1);
    for (const q of row) {
      const pos = q.p.geo.getAttribute('position'), n = pos.count, uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        uv[i * 2] = (pos.getX(i) * q.ax + pos.getZ(i) * q.az - q.ms) / q.hw;
        uv[i * 2 + 1] = (pos.getY(i) - q.mh) / q.hh;
        col[i * 3] = q.s - mid; col[i * 3 + 1] = q.y - sill + PANE_SILL; col[i * 3 + 2] = half;
      }
      q.p.geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
      q.p.geo.setAttribute('color', new Float32BufferAttribute(col, 3));
      q.p.room = true;
    }
  }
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
    for (let k = 0; k < 3; k++) col[i * 3 + k] = (sh ? sh.rgb[i * 3 + k] * RGB_K : 1) * (z < 0 ? 1 : tints[z * 3 + k]);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  if (src.boundingSphere) g.boundingSphere = src.boundingSphere.clone(); else g.computeBoundingSphere();
  if (src.boundingBox) g.boundingBox = src.boundingBox.clone();
  v.set(src, markShared(g));
  return g;
}

function disposeAsset(a: GoldMasterAsset) {
  a.disposed = true;
  // Varianten zuerst (ihre eigene Farb-Spur), dann die Originale (geteilte Puffer), Scheiben; Materialien, Texturen und Props gehören dem Kit
  for (const v of a.variants.values()) for (const g of v.values()) g.dispose();
  a.variants.clear();
  for (const n of a.nodes.values()) for (const p of n.parts) p.geo.dispose();
  for (const p of a.panes) p.geo.dispose();
  a.nodes.clear();
  a.shade.clear();
  releaseKit(a.tier);
}
