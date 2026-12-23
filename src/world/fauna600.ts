// Meerestiere 6.0 – Modelle aus Blender (`tools/blender/build_fauna600.py` → `tools/fauna600/pack.mjs` → `public/assets/world/fauna600/`) als
// Instanz-Schwärme. Ein Schwarm = höchstens drei Zeichenaufrufe (je Detailstufe einer), keine Bewegung auf der CPU: die Körperwelle rechnet der
// vorhandene Wind-Baustein (`render/wind.ts`, negatives Gewicht), Material wie das Laub des Insel-Kits (gleiches Programm).
//
// Neues Tier: Modell in `tools/blender/fauna600/<tier>.py` bauen, packen, hier in `FAUNA` eintragen (Bewegungsart, Länge in m, Stufen-Abstände).
import { BufferAttribute, Color, DoubleSide, Euler, ImageBitmapLoader, InstancedMesh, Matrix4, NoColorSpace, Object3D, Quaternion, SRGBColorSpace, Texture, Vector3, type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial } from 'three';
import { assetPool } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { harborMaterial, toon } from '../render/toon';
import { markShared } from '../render/dispose';
import { markWind } from '../render/wind';
import { NO_MIRROR_LAYER } from '../render/planarReflection';

/** Bewegungsart: 0 Körperwelle auf und ab, 1 seitlich, 2 Flossenschlag, 3 Beine trippeln (die Wölbung sagt „läuft“); `size` = übliche Länge (m); `lod` = Abstände der Stufen in Körperlängen */
export const FAUNA = {
  delfin: { gait: 0, size: 2.7, lod: [9, 30] as const },
  wal: { gait: 0, size: 14, lod: [4.5, 13] as const },
  fisch: { gait: 1, size: 0.62, lod: [11, 34] as const },
  schildkroete: { gait: 2, size: 1.25, lod: [6, 20] as const },
  krabbe: { gait: 3, size: 0.4, lod: [8, 26] as const },
} as const;
export type FaunaKind = keyof typeof FAUNA;

export interface FaunaModel { geos: BufferGeometry[]; mat: Material; textures: Texture[] }

const BASE = `${import.meta.env.BASE_URL}assets/world/fauna600/`;

/** Lage des Eckpunkts am Körper als Gewicht des Wind-Bausteins (rein): Nase (+z 0,5) 0 … Schwanz 1, bei Flossentieren Abstand von der Körpermitte */
export function gaitWeight(gait: number, x: number, z: number): number {
  // Schildkröte: ab dem Panzerrand; Krabbe: nur die Laufbeine (die Scheren liegen vor z = 0,2)
  const w = gait === 3 ? (z > 0.2 ? 0 : Math.max(0, Math.min(1, (Math.abs(x) - 0.2) / 0.28))) : gait === 2 ? Math.max(0, Math.min(1, (Math.abs(x) - 0.26) / 0.33)) : Math.max(0, Math.min(1, 0.5 - z));
  return -(gait + 0.002 + 0.996 * w);
}

let decoder: Promise<void> | null = null;
const ready = () => (decoder ??= import('three/examples/jsm/libs/meshopt_decoder.module.js').then(async ({ MeshoptDecoder }) => { await MeshoptDecoder.ready; preload.loader.setMeshoptDecoder(MeshoptDecoder); }));
// die Karten werden neben dem Bild entpackt (ImageBitmap) und nach dem Hochladen losgelassen: kein Hänger, keine Kopie im Arbeitsspeicher
let bitmaps: ImageBitmapLoader | null = null;
const bitmapLoader = () => bitmaps ??= new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' } as ImageBitmapOptions);
const tex = (name: string, color: boolean): Promise<Texture> => solidTex(`${BASE}${name}.webp`, color);
/** Entpacker der verdichteten Netze bereit (auch für `raft600.ts`) */
export const meshoptReady = ready;
/** Karte eines gebackenen Modells laden (geteilt, wird nie freigegeben) */
export async function solidTex(url: string, color: boolean): Promise<Texture> {
  const t = new Texture(await bitmapLoader().loadAsync(url) as unknown as HTMLImageElement);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.flipY = false; t.premultiplyAlpha = false; t.anisotropy = 8;
  t.onUpdate = () => { const b = t.image as unknown as ImageBitmap | null; if (b && typeof b.close === 'function') b.close(); };
  t.needsUpdate = true;
  return markShared(t);
}

/** Material eines gebackenen Modells: Belegung wie die Laubbäume des Insel-Kits (ausgestanzt, beidseitig, im Wind) – dasselbe Programm für Tiere und Floß */
export function solidKitMaterial(c: Texture, n: Texture, orm: Texture, env: number, skin: boolean | number = false): Material {
  const base = toon({ color: '#ffffff', map: c, normalMap: n, normalScale: 1, normalFlipY: true, roughnessMap: orm, metalnessMap: orm, roughness: 1, metalness: 1 });
  const mat = harborMaterial(base, skin ? { env, skin, wetRough: 0.09 } : { env });
  mat.alphaTest = 0.5; mat.side = DoubleSide; mat.shadowSide = DoubleSide;
  markWind(base);
  return markShared(mat);
}

/** Modell eines Tiers laden (einmal, geteilt, erst nach dem Hauptmenü gerufen) */
export function loadFauna(kind: FaunaKind): Promise<FaunaModel> {
  return assetPool.get(`fauna600:${kind}`, async () => {
    await ready();
    const [c, n, orm, g] = await Promise.all([tex(`${kind}_c`, true), tex(`${kind}_n`, false), tex(`${kind}_orm`, false), preload.loader.loadAsync(`${BASE}${kind}.glb`)]);
    g.scene.updateMatrixWorld(true);
    const geos: BufferGeometry[] = [], v = new Vector3();
    g.scene.traverse((o) => {
      const m = o as Mesh, i = m.isMesh ? /lod(\d)/.exec(`${m.name} ${m.parent?.name ?? ''}`) : null;
      if (!i) return;
      const src = m.geometry, geo = src.clone(), p = src.attributes.position, nn = src.attributes.normal, uv = src.attributes.uv;
      const P = new Float32Array(p.count * 3), N = new Int8Array(p.count * 3), U = new Float32Array(p.count * 2), W = new Float32Array(p.count);
      for (let q = 0; q < p.count; q++) {
        v.fromBufferAttribute(p, q).applyMatrix4(m.matrixWorld).toArray(P, q * 3);
        W[q] = gaitWeight(FAUNA[kind].gait, P[q * 3], P[q * 3 + 2]);
        v.fromBufferAttribute(nn, q).transformDirection(m.matrixWorld);
        N[q * 3] = Math.round(v.x * 127); N[q * 3 + 1] = Math.round(v.y * 127); N[q * 3 + 2] = Math.round(v.z * 127);
        U[q * 2] = uv.getX(q); U[q * 2 + 1] = uv.getY(q);
      }
      geo.setAttribute('position', new BufferAttribute(P, 3)); geo.setAttribute('normal', new BufferAttribute(N, 3, true));
      geo.setAttribute('uv', new BufferAttribute(U, 2)); geo.setAttribute('aWind', new BufferAttribute(W, 1));
      geo.computeBoundingSphere();
      geos[+i[1]] = markShared(geo);
    });
    // Belegung wie die Laubbäume des Insel-Kits (ausgestanzt, beidseitig, im Wind): dasselbe Programm; feuchte Haut spiegelt den Himmel
    return { geos, mat: solidKitMaterial(c, n, orm, kind === 'krabbe' ? 0.6 : 1, kind === 'wal' ? 1 : kind === 'krabbe' ? false : 0.3), textures: [c, n, orm] };
  }, { scope: 'fauna', pin: true, bytes: () => 4e6 });
}

const _c = new Color(), _m = new Matrix4(), _p = new Vector3(), _s = new Vector3(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ');

/** Ein Schwarm gleicher Tiere mit festen Plätzen (`cap`); gezeichnet werden nur belegte Plätze, je Platz die passende Detailstufe */
export class FaunaSchwarm {
  readonly group = new Object3D();
  private readonly lods: InstancedMesh[] = [];
  private readonly on: Uint8Array;
  private readonly mats: Float32Array;
  private readonly at: Float32Array;
  private shown = false;
  /** `land` = Tiere der Strände: nur die belegten Plätze gehen (dicht gepackt) an die Grafikkarte, und sie werfen Schatten */
  constructor(private readonly kind: FaunaKind, private readonly model: FaunaModel, readonly cap: number, private readonly land = false) {
    this.on = new Uint8Array(cap); this.mats = new Float32Array(cap * 16); this.at = new Float32Array(cap * 4);
    this.group.name = `fauna:${kind}`;
    for (const geo of model.geos) {
      const im = new InstancedMesh(geo, model.mat, cap);
      im.frustumCulled = false; im.castShadow = land; im.receiveShadow = true; im.visible = false;
      im.userData.noOutline = true; im.name = this.group.name;
      // leichte Unterschiede im Grau; die Instanzfarbe gehört zum Laub-Programm des Insel-Kits (ohne sie wäre es ein eigenes)
      for (let i = 0; i < cap; i++) im.setColorAt(i, _c.setScalar(0.86 + 0.14 * ((i * 0.618) % 1)));
      (im.instanceMatrix.array as Float32Array).fill(0);
      this.lods.push(im); this.group.add(im);
    }
  }
  /** Platz `i` belegen: Ort (Welt), Kurs, Nase hoch (+) in Bogenmaß, Rolle, Länge in m, Wölbung im Sprung (0 … 0,4: Nase und Schwanz hängen) */
  put(i: number, x: number, y: number, z: number, yaw: number, pitch: number, roll: number, size: number = FAUNA[this.kind].size, arch = 0) {
    if (i < 0 || i >= this.cap) return;
    this.on[i] = 1;
    // Wölbung reist als winzige Breiten-Änderung mit (`WIND_VERTEX`: (Breite ÷ Höhe − 1) · 25)
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(-pitch, yaw, roll)), _s.set(size * (1 + arch / 25), size, size)).toArray(this.mats, i * 16);
    this.at[i * 4] = x; this.at[i * 4 + 1] = y; this.at[i * 4 + 2] = z; this.at[i * 4 + 3] = size;
  }
  hide(i: number) { this.on[i] = 0; }
  /** Eigene Tönung eines Platzes (Fische unter Wasser sind blaugrün gedämpft); einmal beim Anlegen setzen */
  tint(i: number, r: number, g: number, b: number) { _c.setRGB(r, g, b); for (const im of this.lods) { im.setColorAt(i, _c); if (im.instanceColor) im.instanceColor.needsUpdate = true; } }
  /** Widerschein des leuchtenden Wassers auf der nassen Haut (0 = aus); gilt für alle Schwärme dieses Tiers, nur ein Uniform-Wert */
  shine(k: number) { (this.model.mat as MeshStandardMaterial).emissive?.setRGB(0.005 * k, 0.03 * k, 0.045 * k); }
  clear() { this.on.fill(0); }
  /** Im Spiegelbild des Meeres zeigen? (nur eine Zeichen-Ebene, kein Programm). Ein Körper, der halb im Wasser liegt, spiegelt sonst als dunkler Fleck: die Spiegelebene kennt keine Wellen */
  mirror(on: boolean) { const l = on ? 0 : NO_MIRROR_LAYER; for (const im of this.lods) if (im.layers.mask !== 1 << l) im.layers.set(l); }
  /** Je Bild nach allen `put`: Detailstufen nach Abstand zur Kamera wählen und Puffer übergeben */
  commit(cam: { x: number; y: number; z: number }) {
    const [near, far] = FAUNA[this.kind].lod, last = this.lods.length - 1;
    let used = false;
    for (let i = 0; i < this.cap && !used; i++) used = this.on[i] === 1;
    if (!used && !this.shown) return;
    this.shown = used;
    for (let l = 0; l <= last; l++) {
      const im = this.lods[l], a = im.instanceMatrix.array as Float32Array;
      let any = false, n = 0;
      for (let i = 0; i < this.cap; i++) {
        let lod = -1;
        if (this.on[i]) { const o = i * 4, d = Math.hypot(this.at[o] - cam.x, this.at[o + 1] - cam.y, this.at[o + 2] - cam.z) / this.at[o + 3]; lod = Math.min(last, d < near ? 0 : d < far ? 1 : 2); }
        if (lod === l) { any = true; const o = (this.land ? n++ : i) * 16; for (let k = 0; k < 16; k++) a[o + k] = this.mats[i * 16 + k]; }
        else if (!this.land) a.fill(0, i * 16, i * 16 + 16);
      }
      if (this.land) im.count = n;
      if (any || im.visible) im.instanceMatrix.needsUpdate = true;
      im.visible = any;
    }
  }
  /** Netze abbauen (Modell und Texturen bleiben im Pool) */
  dispose() { this.group.removeFromParent(); for (const im of this.lods) im.dispose(); this.lods.length = 0; }
}

/** Sprungbahn eines Delfins (rein): Höhe der Körpermitte über dem Wasser zur Zeit `t` einer Periode `per`; `jump` = Anteil in der Luft, `top` = Scheitel (m) */
export function leapHeight(t: number, per: number, jump: number, top: number): number {
  const ph = (((t % per) + per) % per) / per;
  if (ph < jump) { const u = ph / jump; return -0.7 + (top + 0.7) * 4 * u * (1 - u); }
  return -0.7 + 0.42 * Math.sin((Math.PI * (ph - jump)) / (1 - jump));
}
