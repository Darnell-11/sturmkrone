// 6.0 – SocketGearPool: Netze und Karten der Socket-Ausrüstung auf Abruf, EIN Satz je Teil für alle Figuren (Spielfigur, Editor, Mitspieler,
// Offiziere) – höchstens 24 MB, ehrlich gerechnet: Geometrie doppelt (Prozessor + Grafikkarte), Karten als RGBA mit Mip-Stufen (die CPU-Kopie
// schließt nach dem Hochladen). Vier Größen; wird es eng, fallen erst unbenutzte Teile heraus, dann werden Teile kleiner, die nur Crew und
// Mitspieler tragen. Größen wechseln in denselben Textur-Objekten: alle Material-Kopien (Treffer-Effekt) sehen die neue Karte, kein Umhängen.
// Alles läuft über den gemeinsamen AssetStreamingPool (Bereich `gear600`), geladen wird nie vor dem Hauptmenü (`heroWeaponsMayLoad`).
import { DoubleSide, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, type BufferGeometry, type Material } from 'three';
import { assetPool, geometryBytes } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { markShared, releaseOwned } from '../render/dispose';
import { toon } from '../render/toon';
import { heroAnisotropy } from '../entities/character/heroFace';
import { SOCKET_BY_ID, type SocketModelId } from './catalog';

const BASE = `${import.meta.env.BASE_URL}assets/gear600/`;
export const SOCKET_POOL_MAX = 24 * 1024 * 1024;

/** Kantenlängen [Farbe, Relief, ORM] je Stufe: 0 Nahaufnahme, 1 Spielfigur mit vielen Teilen, 2 Crew und Mitspieler, 3 Notgröße */
export const GEAR_LEVELS: readonly (readonly [number, number, number])[] = [[512, 512, 256], [512, 256, 256], [256, 256, 128], [128, 128, 64]];
export type GearLevel = 0 | 1 | 2 | 3;
const MIP = 4 / 3;
export const gearLevelBytes = (l: GearLevel): number => GEAR_LEVELS[l].reduce((s, e) => s + e * e * 4 * MIP, 0);
/** Geometrie-Schätzung bis zum Laden (2 200 Dreiecke, CPU + GPU) */
const GEO_EST = 220 * 1024;

type Surf = 'steel' | 'leather' | 'cloth';
/** Oberfläche je Teil: Feinrelief und Rauheit (Meshy-Rauheiten sind für Leder und Tuch zu glatt – Plastik-Glanz) */
const SURF: Record<SocketModelId, Surf> = {
  gear_hat_sturmkrone_captain: 'cloth', gear_crown_cursed_iron: 'steel', gear_hat_admiral_bicorne: 'cloth', gear_mask_ghost_corsair: 'leather', gear_bandana_storm_brass: 'cloth',
  gear_pauldron_royal_epaulette: 'steel', gear_pauldron_kraken_bone: 'leather', gear_pauldron_iron_corsair: 'steel', gear_pauldron_abyss_gold: 'steel',
  gear_back_navigator_pack: 'leather', gear_back_crossed_cutlasses: 'leather', gear_back_soul_lantern: 'steel', gear_belt_pirate_trophy: 'leather',
  gear_wpn_sturmkrone_greatsword: 'steel', gear_wpn_gilded_cutlass: 'steel', gear_wpn_flintlock_duel: 'steel', gear_wpn_storm_trident: 'steel', gear_wpn_boarding_axe: 'steel',
};
const PBR: Record<Surf, number> = { steel: 0.95, leather: 1.25, cloth: 1.35 };
const RIM = 0.14;
/** Himmels-Spiegelung (1 = voll): große, runde Platten spiegelten an Deck den hellen Himmel ringsum und wirkten wie Glas */
const ENV_K: Partial<Record<SocketModelId, number>> = { gear_pauldron_abyss_gold: 0.45, gear_pauldron_iron_corsair: 0.6, gear_pauldron_royal_epaulette: 0.75, gear_crown_cursed_iron: 0.7 };

export interface GearKit { model: SocketModelId; level: GearLevel; geo: BufferGeometry; mat: Material; col: Texture; nrm: Texture; orm: Texture }

interface Entry { model: SocketModelId; level: GearLevel; kit: GearKit | null; busy: boolean; refs: Map<object, GearLevel>; last: number; geo: number; failed: boolean }

const bitmap = async (url: string, side: number): Promise<ImageBitmap> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const opt: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const full = await createImageBitmap(await res.blob(), opt);
  if (full.width <= side) return full;
  const small = await createImageBitmap(full, { ...opt, resizeWidth: side, resizeHeight: side, resizeQuality: 'high' });
  full.close();
  return small;
};
const closeCpu = (t: Texture) => { const b = t.image as unknown as ImageBitmap | null; if (b && typeof b.close === 'function') b.close(); };

function textureOf(bmp: ImageBitmap, srgb: boolean): Texture {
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
  t.onUpdate = () => closeCpu(t);
  return markShared(t);
}

/** Andere Größe in dasselbe Textur-Objekt (alte Karte auf der Grafikkarte frei, neu hochgeladen beim nächsten Zeichnen) */
function swapImage(t: Texture, bmp: ImageBitmap) {
  t.dispose();
  t.image = bmp as unknown as HTMLImageElement;
  t.needsUpdate = true;
}

export class SocketGearPool {
  private readonly entries = new Map<SocketModelId, Entry>();
  private clock = 0;
  private sweepT: ReturnType<typeof setTimeout> | null = null;
  readonly stats = { loads: 0, shrinks: 0, grows: 0, evictions: 0, peak: 0, refused: 0 };
  private readonly arrived: ((model: SocketModelId) => void)[] = [];
  constructor(private readonly max = SOCKET_POOL_MAX, private readonly loader: (m: SocketModelId, l: GearLevel) => Promise<GearKit> = loadKit,
    private readonly shrink: (k: GearKit, l: GearLevel) => Promise<void> = resizeKit) {}

  onArrived(cb: (model: SocketModelId) => void) { this.arrived.push(cb); }

  private bytesOf(e: Entry): number { return gearLevelBytes(e.level) + (e.geo || GEO_EST); }
  /** Belegte Bytes (laufende Ladungen eingerechnet) */
  get bytes(): number { let b = 0; for (const e of this.entries.values()) b += this.bytesOf(e); return b; }
  /** Prüfungen und Admin-Anzeige */
  report(): { bytes: number; max: number; pieces: { model: string; level: number; refs: number; kb: number }[] } {
    return { bytes: this.bytes, max: this.max, pieces: [...this.entries.values()].map((e) => ({ model: e.model, level: e.level, refs: e.refs.size, kb: Math.round(this.bytesOf(e) / 1024) })) };
  }

  private want(e: Entry): GearLevel { let w: GearLevel = 3; for (const v of e.refs.values()) if (v < w) w = v; return w; }

  /** Platz schaffen: erst Unbenutztes (am längsten her zuerst), dann Teile verkleinern, die niemand in Nahaufnahme trägt */
  private room(need: number, keep: Entry | null, hero: boolean): boolean {
    if (this.bytes + need <= this.max) return true;
    for (const e of [...this.entries.values()].filter((x) => x !== keep && x.refs.size === 0 && !x.busy).sort((a, b) => a.last - b.last)) {
      this.drop(e);
      if (this.bytes + need <= this.max) return true;
    }
    if (hero) for (const e of this.entries.values()) {
      if (e === keep || e.busy || !e.kit || e.level >= 3 || this.want(e) < 2) continue;
      this.resize(e, 3);
      if (this.bytes + need <= this.max) return true;
    }
    return false;
  }

  /** Teil für einen Träger anfordern; fertig geladen kommt es sofort zurück, sonst meldet `onArrived` */
  acquire(owner: object, model: SocketModelId, want: GearLevel): GearKit | null {
    let e = this.entries.get(model);
    if (e) {
      e.refs.set(owner, want);
      e.last = ++this.clock;
      if (e.kit && !e.busy && e.level > want) this.grow(e, want);
      return e.kit;
    }
    let level: GearLevel | null = null;
    for (let l = want; l <= 3; l = (l + 1) as GearLevel) if (this.room(gearLevelBytes(l) + GEO_EST, null, want < 2)) { level = l; break; }
    if (level === null) { this.stats.refused++; return null; }
    e = { model, level, kit: null, busy: true, refs: new Map([[owner, want]]), last: ++this.clock, geo: 0, failed: false };
    this.entries.set(model, e);
    this.note();
    const en = e, lv = level;
    void assetPool.get(`gear600:${model}`, () => this.loader(model, lv), {
      scope: 'gear600',
      bytes: (k) => gearLevelBytes(k.level) + 2 * geometryBytes(k.geo as never),
      dispose: (k) => releaseOwned({ geos: [k.geo], mats: [k.mat], textures: [k.col, k.nrm, k.orm] }),
    }).then((k) => {
      en.busy = false;
      if (this.entries.get(model) !== en) return;
      en.kit = k;
      en.geo = 2 * geometryBytes(k.geo as never);
      this.stats.loads++;
      this.note();
      for (const cb of this.arrived) cb(model);
      const w = this.want(en);
      if (en.refs.size && en.level > w) this.grow(en, w);
    }, (err) => { en.busy = false; en.failed = true; if (this.entries.get(model) === en) this.entries.delete(model); console.warn(`Ausrüstung ${model} nicht geladen`, err); });
    return null;
  }

  /** Träger legt das Teil ab; ohne Träger bleibt es kurz liegen (Durchklicken im Kleiderschrank) */
  release(owner: object, model: SocketModelId) {
    const e = this.entries.get(model);
    if (!e || !e.refs.delete(owner)) return;
    e.last = ++this.clock;
    if (!e.refs.size && !this.sweepT && typeof setTimeout === 'function') {
      this.sweepT = setTimeout(() => { this.sweepT = null; this.sweep(); }, 20000);
      (this.sweepT as { unref?: () => void }).unref?.();
    }
  }
  /** Alles ohne Träger freigeben */
  sweep() { for (const e of [...this.entries.values()]) if (!e.refs.size && !e.busy) this.drop(e); }

  private grow(e: Entry, want: GearLevel) {
    for (let l = want; l < e.level; l = (l + 1) as GearLevel) {
      if (this.room(gearLevelBytes(l) - gearLevelBytes(e.level), e, want < 2)) { this.stats.grows++; this.resize(e, l); return; }
    }
  }
  private resize(e: Entry, l: GearLevel) {
    if (!e.kit) return;
    if (l > e.level) this.stats.shrinks++;
    e.level = l;
    e.busy = true;
    this.note();
    const k = e.kit;
    k.level = l;
    void this.shrink(k, l).catch(() => { /* die alte Größe bleibt */ }).then(() => { e.busy = false; assetPool.resize(`gear600:${e.model}`, this.bytesOf(e)); });
  }
  private drop(e: Entry) {
    this.entries.delete(e.model);
    this.stats.evictions++;
    assetPool.evict(`gear600:${e.model}`);
  }
  private note() { const b = this.bytes; if (b > this.stats.peak) this.stats.peak = b; }
}

async function loadKit(model: SocketModelId, level: GearLevel): Promise<GearKit> {
  const [c, n, o] = GEAR_LEVELS[level];
  const [glb, col, nrm, orm] = await Promise.all([
    preload.loadGltf(`${BASE}${model}.glb`), bitmap(`${BASE}${model}_col.webp`, c), bitmap(`${BASE}${model}_nrm.webp`, n), bitmap(`${BASE}${model}_orm.webp`, o),
  ]);
  let geo: BufferGeometry | null = null;
  glb.scene.updateMatrixWorld(true);
  glb.scene.traverse((x) => { const m = x as Mesh; if (m.isMesh && !geo) { geo = m.geometry.clone().applyMatrix4(m.matrixWorld); } });
  if (!geo) throw new Error(`${model}: Modell ohne Netz`);
  const g = markShared(geo as BufferGeometry);
  g.computeBoundingSphere();
  const kit = { model, level, geo: g, col: textureOf(col, true), nrm: textureOf(nrm, false), orm: textureOf(orm, false) } as GearKit;
  kit.mat = markShared(gearMat(kit));
  return kit;
}

async function resizeKit(k: GearKit, level: GearLevel): Promise<void> {
  const [c, n, o] = GEAR_LEVELS[level];
  const [col, nrm, orm] = await Promise.all([bitmap(`${BASE}${k.model}_col.webp`, c), bitmap(`${BASE}${k.model}_nrm.webp`, n), bitmap(`${BASE}${k.model}_orm.webp`, o)]);
  if (k.level !== level) { col.close(); nrm.close(); orm.close(); return; }
  swapImage(k.col, col); swapImage(k.nrm, nrm); swapImage(k.orm, orm);
}

/**
 * Material eines Teils: dasselbe Programm wie die Meshy-Waffen der Spielfigur (starres Netz, Farbe/Relief/ORM, doppelseitig). `glow` < 0 lässt die
 * kalten Steine, Runen und Flammen der Karte leise glimmen (Uniform `uSkCore`, `render/toon.ts`).
 */
export function gearMat(k: Pick<GearKit, 'model' | 'col' | 'nrm' | 'orm'>): Material {
  const s = SURF[k.model], glow = GLOW[k.model] ?? 0;
  return toon({
    ...(glow ? { core: -glow } : {}),
    color: 0xffffff, map: k.col, normalMap: k.nrm, normalFlipY: true, roughnessMap: k.orm, metalnessMap: k.orm, surface: s, side: DoubleSide,
    roughness: PBR[s], metalness: 1, rim: RIM, envK: ENV_K[k.model] ?? 1, real: 1, unique: true,
  });
}
const GLOW: Partial<Record<SocketModelId, number>> = { gear_crown_cursed_iron: 1.1, gear_back_soul_lantern: 1.4, gear_wpn_sturmkrone_greatsword: 1.1, gear_wpn_storm_trident: 1.1 };

/** Der eine Pool des Spiels */
export const socketGearPool = new SocketGearPool();

/** Wartet, bis die Teile eines Aussehens geladen sind (Porträts); null = nichts zu laden. Fehlschläge und Überzogenes halten nie auf (höchstens 6 s) */
export function socketGearReady(extra: readonly string[] | undefined, level: GearLevel = 2, pool = socketGearPool): Promise<void> | null {
  const models = [...new Set((extra ?? []).map((id) => SOCKET_BY_ID[id]?.model).filter((m): m is SocketModelId => !!m))];
  if (!models.length) return null;
  const owner = {};
  const open = () => models.some((m) => !pool.acquire(owner, m, level));
  if (!open()) { for (const m of models) pool.release(owner, m); return null; }
  return new Promise((done) => {
    const t0 = Date.now();
    const tick = () => {
      if (open() && Date.now() - t0 < 6000) { setTimeout(tick, 60); return; }
      // die Figur meldet sich gleich selbst an; bis dahin bleiben die Teile liegen (Ablage räumt erst nach 20 s)
      for (const m of models) pool.release(owner, m);
      done();
    };
    setTimeout(tick, 60);
  });
}
