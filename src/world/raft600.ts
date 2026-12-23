// Floß der Schiffbrüchigen (Update 6.0): Modell aus Blender (`tools/blender/build_raft600.py` → `tools/events600/pack.mjs` →
// `public/assets/world/events600/`), aus Wrackteilen gezimmert: gebrochene Rundhölzer, Decksplanken, ein Stück Gräting, Laschungen, Notmast, zerfetztes
// Segel und ein roter Fetzen als Signal. Gezeichnet als Instanzen mit dem Material der Meerestiere (= Laub des Insel-Kits, kein weiteres Programm);
// Segel und Fetzen wehen über den Wind-Baustein. Dazu Wasserfass und Kiste aus dem Hafen-Satz (`eventProps.ts`).
import { BufferAttribute, Color, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Vector3, type BufferGeometry, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetPool } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { markShared } from '../render/dispose';
import { meshoptReady, solidKitMaterial, solidTex } from './fauna600';

/** Oberkante der Planken über der Wasserlinie (m); Abstand (m), ab dem das leichte Netz genügt */
export const RAFT = { deck: 0.265, lodAt: 46, max: 4 } as const;

/** Windgewicht (m Ausschlag) am Tuch: das Segel schwingt unten, der rote Fetzen am freien Ende; Holz und Tauwerk stehen still */
export function raftWind(x: number, y: number): number {
  if (y > 2.52 && x > 0.6) return 0.62 * Math.min(1, Math.max(0, (x - 0.61) / 0.55));
  return 0.42 * Math.min(1, Math.max(0, (2.36 + 0.155 * (x + 0.4) - y) / 1.3)) ** 1.5;
}

export interface RaftHost { warm(o: Object3D): void; upload(t: Texture): void }
interface SolidModel { geos: BufferGeometry[]; mat: Material; textures: Texture[] }

/** Wenige gleiche, gebackene Dinge auf dem Wasser (Floß, Flaschenpost): je Detailstufe ein Instanz-Netz, je Bild `begin` → `put` → `end` */
export class SolidField {
  readonly root = new Group();
  private readonly lods: InstancedMesh[] = [];
  private readonly n = [0, 0];
  private asked = false;
  get ready(): boolean { return this.lods.length > 0; }

  constructor(private readonly name: string, private readonly model: () => Promise<SolidModel>, private readonly max: number, private readonly lodAt: number, private readonly tints: readonly number[]) { this.root.name = name; }

  /** Modell holen (nach dem Hauptmenü, einmal) */
  load(h: RaftHost): void {
    if (this.asked) return;
    this.asked = true;
    void (async () => {
      try {
        const m = await assetPool.get(`events600:${this.name}`, this.model, { scope: 'fauna', pin: true, bytes: () => 11e6 });
        for (const t of m.textures) { h.upload(t); await new Promise((r) => setTimeout(r, 60)); }
        const g = new Group(), tint = new Color();
        for (const geo of m.geos) {
          const im = new InstancedMesh(geo, m.mat, this.max);
          im.instanceMatrix.setUsage(DynamicDrawUsage);
          im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.visible = false; im.count = 0;
          im.userData.noOutline = true; im.name = this.name;
          for (let i = 0; i < this.max; i++) im.setColorAt(i, tint.setScalar(this.tints[i % this.tints.length]));
          g.add(im); this.lods.push(im);
        }
        h.warm(g);
        for (const im of this.lods) this.root.add(im);
      } catch (e) { console.warn(`${this.name}:`, e); }
    })();
  }

  begin() { this.n[0] = this.n[1] = 0; }
  /** Ein Stück setzen (`d` = Abstand zur Kamera) */
  put(m: Matrix4, d: number) {
    const l = d < this.lodAt || this.lods.length < 2 ? 0 : 1, im = this.lods[l];
    if (im && this.n[l] < this.max) im.setMatrixAt(this.n[l]++, m);
  }
  end() { for (let l = 0; l < this.lods.length; l++) { const im = this.lods[l]; im.count = this.n[l]; im.visible = this.n[l] > 0; if (im.visible) im.instanceMatrix.needsUpdate = true; } }
}

export const raftField = () => new SolidField('floss', loadRaft, RAFT.max, RAFT.lodAt, [1, 0.86, 0.95, 0.8]);

async function loadRaft() {
  await meshoptReady();
  const base = `${import.meta.env.BASE_URL}assets/world/events600/floss`;
  const [c, n, orm, g] = await Promise.all([solidTex(`${base}_c.webp`, true), solidTex(`${base}_n.webp`, false), solidTex(`${base}_orm.webp`, false), preload.loader.loadAsync(`${base}.glb`)]);
  g.scene.updateMatrixWorld(true);
  const parts: BufferGeometry[][] = [[], []], v = new Vector3();
  g.scene.traverse((o) => {
    const m = o as Mesh, name = `${m.name} ${m.parent?.name ?? ''}`, i = m.isMesh ? /lod(\d)/.exec(name) : null;
    if (!i) return;
    const cloth = name.includes('tuch'), src = m.geometry, geo = src.clone(), p = src.attributes.position, nn = src.attributes.normal, uv = src.attributes.uv;
    const P = new Float32Array(p.count * 3), N = new Int8Array(p.count * 3), U = new Float32Array(p.count * 2), W = new Float32Array(p.count);
    for (let q = 0; q < p.count; q++) {
      v.fromBufferAttribute(p, q).applyMatrix4(m.matrixWorld).toArray(P, q * 3);
      if (cloth) W[q] = raftWind(P[q * 3], P[q * 3 + 1]);
      v.fromBufferAttribute(nn, q).transformDirection(m.matrixWorld);
      N[q * 3] = Math.round(v.x * 127); N[q * 3 + 1] = Math.round(v.y * 127); N[q * 3 + 2] = Math.round(v.z * 127);
      U[q * 2] = uv.getX(q); U[q * 2 + 1] = uv.getY(q);
    }
    geo.setAttribute('position', new BufferAttribute(P, 3)); geo.setAttribute('normal', new BufferAttribute(N, 3, true));
    geo.setAttribute('uv', new BufferAttribute(U, 2)); geo.setAttribute('aWind', new BufferAttribute(W, 1));
    parts[+i[1]].push(geo);
  });
  const geos = parts.map((q) => { const o = mergeGeometries(q, false)!; for (const x of q) x.dispose(); o.computeBoundingSphere(); return markShared(o); });
  return { geos, mat: solidKitMaterial(c, n, orm, 0.35), textures: [c, n, orm] };
}
