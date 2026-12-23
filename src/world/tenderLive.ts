// 4.9.8c-5: Beiboote der Reede in der Welt (Laden auf Abruf, Schaukeln auf den Wellen). Regeln und Maße: `world/tenderBoat.ts`.
// Zwei Kopien eines Modells (Geometrie und Material geteilt), ein Schatten-Wurf, kein Licht, kein neues Shader-Programm.
import { BufferAttribute, type BufferGeometry, DoubleSide, Group, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Scene, type Texture } from 'three';
import { assetPool } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { clearShadowMapAfterDraw, disposeObject, markShared, releaseOwned } from '../render/dispose';
import { toon } from '../render/toon';
import { TENDER } from './tenderBoat';

export interface TenderAsset { tpl: Object3D; geos: BufferGeometry[]; mats: Material[]; textures: Texture[]; bytes: number }

const URL = `${import.meta.env.BASE_URL}assets/ships/props/prop_tender_rowboat.glb`;
export const TENDER_KEY = 'ship:tender:model';
export const TENDER_SCOPE = 'ship:tender';

/** Ruderboot laden (Reede und Landungsboote der Belagerungen, `entities/troops/landingBoat.ts`) */
export async function loadTender(): Promise<TenderAsset> {
  const gltf = await preload.loader.loadAsync(URL);
  const a: TenderAsset = { tpl: gltf.scene, geos: [], mats: [], textures: [], bytes: 0 };
  const done = new Map<Material, Material>();
  gltf.scene.traverse((o: Object3D) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry;
    for (const k of ['tangent', 'uv1', 'uv2', 'uv3']) if (geo.getAttribute(k)) geo.deleteAttribute(k);
    // gleiche Programm-Variante wie die Holz-Props: Eckpunktfarbe mit drei Kanälen (hier weiß, keine eigene Verdeckung)
    if (!geo.getAttribute('color')) geo.setAttribute('color', new BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3).fill(1), 3));
    markShared(geo);
    a.geos.push(geo);
    const src = m.material as MeshStandardMaterial;
    let mat = done.get(src);
    if (!mat) {
      const orm = (src.roughnessMap ?? src.metalnessMap) as Texture | null;
      for (const t of [src.map, src.normalMap, orm]) if (t && !a.textures.includes(t)) { markShared(t); a.textures.push(t); }
      mat = markShared(toon({
        color: 0xffffff, vertexColors: true, map: src.map ?? undefined, side: DoubleSide, normalMap: src.normalMap ?? undefined, normalScale: 1, normalFlipY: true,
        roughnessMap: orm ?? undefined, aoMap: orm ?? undefined, aoMapIntensity: 0.85, unique: true, roughness: 0.82, metalness: 0,
      }));
      a.mats.push(mat);
      done.set(src, mat);
      src.dispose();
    }
    m.material = mat;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.noOutline = true;
  });
  let b = 0;
  for (const g of a.geos) {
    if (g.index) b += g.index.array.byteLength;
    for (const k of Object.keys(g.attributes)) b += (g.attributes[k] as BufferAttribute).array.byteLength;
  }
  for (const t of a.textures) { const img = t.image as { width?: number; height?: number } | undefined; b += (img?.width ?? 1024) * (img?.height ?? 1024) * 4 * 1.34; }
  a.bytes = Math.round(b);
  return a;
}

/** 4.9.8c-6: über den zentralen Safe-Dispose (leert die Listen) */
export function disposeTender(a: TenderAsset) { releaseOwned(a); }

/** Lage eines Boots für einen Schritt (Weltpunkt der Mitte und Kurs; null = ausgeblendet) */
export interface TenderPose { x: number; z: number; yaw: number }

export class TenderLive {
  readonly pierBoat = new Group();
  readonly shipBoat = new Group();
  private asset: TenderAsset | null = null;
  private want = false;
  private gen = 0;
  /** Prüfung: Ladevorgänge und Entsorgungen */
  readonly stats = { loads: 0, releases: 0 };

  constructor(scene: Scene) {
    this.pierBoat.name = 'beiboot:steg';
    this.shipBoat.name = 'beiboot:fallreep';
    for (const g of [this.pierBoat, this.shipBoat]) { g.visible = false; g.rotation.order = 'YXZ'; scene.add(g); }
  }

  get ready(): boolean { return !!this.asset; }

  /** Modell anfordern (Reede-Klasse aktiv) oder freigeben (Klassenwechsel, Raid, Prolog) */
  setWanted(on: boolean) {
    if (on === this.want) return;
    this.want = on;
    const gen = ++this.gen;
    if (on) {
      this.stats.loads++;
      assetPool.get(TENDER_KEY, loadTender, { scope: TENDER_SCOPE, bytes: (v: TenderAsset) => v.bytes, dispose: disposeTender }).then((a) => {
        if (gen !== this.gen || !this.want) return;
        this.asset = a;
        for (const g of [this.pierBoat, this.shipBoat]) {
          const c = a.tpl.clone(true);
          // eigene Farbtextur wird beim Abwählen freigegeben: den Schatten-Uniform nach jedem Zeichnen leeren (sonst Neu-Hochladen nach dem Freigeben)
          c.traverse((o: Object3D) => { if ((o as Mesh).isMesh) clearShadowMapAfterDraw(o); });
          g.add(c);
        }
      }).catch((e: unknown) => console.warn('Beiboot fehlt:', e));
    } else {
      this.stats.releases++;
      this.clearCopies();
      this.asset = null;
      assetPool.leaveScope(TENDER_SCOPE);
    }
  }

  private clearCopies() {
    for (const g of [this.pierBoat, this.shipBoat]) {
      g.visible = false;
      // Geometrie und Material sind geteilt (markShared): disposeObject vergisst nur Konturen und Zuordnungen der Kopie
      for (const c of [...g.children]) { disposeObject(c); g.remove(c); }
    }
  }

  /** Boote setzen: Lage (oder null), Wasserhöhe, Zeit (s) für das Schaukeln */
  place(pier: TenderPose | null, side: TenderPose | null, heightAt: (x: number, z: number) => number, t: number) {
    this.put(this.pierBoat, pier, heightAt, t, 0);
    this.put(this.shipBoat, side, heightAt, t, 1.7);
  }

  private put(g: Group, p: TenderPose | null, heightAt: (x: number, z: number) => number, t: number, phase: number) {
    const on = !!p && !!this.asset;
    if (g.visible !== on) g.visible = on;
    if (!on || !p) return;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), h = TENDER.len * 0.4;
    const hf = heightAt(p.x + fx * h, p.z + fz * h), ha = heightAt(p.x - fx * h, p.z - fz * h);
    const hl = heightAt(p.x + fz * TENDER.halfW, p.z - fx * TENDER.halfW), hr = heightAt(p.x - fz * TENDER.halfW, p.z + fx * TENDER.halfW);
    g.position.set(p.x, (hf + ha + hl + hr) / 4 - TENDER.draft + Math.sin(t * 1.3 + phase) * 0.03, p.z);
    g.rotation.set(-Math.atan2(hf - ha, 2 * h) + Math.sin(t * 0.9 + phase) * 0.012, p.yaw, Math.atan2(hl - hr, 2 * TENDER.halfW) * 0.8 + Math.sin(t * 1.1 + phase) * 0.03);
  }

  dispose() { this.setWanted(false); this.pierBoat.removeFromParent(); this.shipBoat.removeFromParent(); }
}
