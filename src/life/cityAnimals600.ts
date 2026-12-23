// Tiere der Hafenstadt 6.0: Hund, Katze (liegend und laufend) und Krabbe aus Blender (`tools/blender/build_stadttiere600.py` →
// `tools/fauna600/packstadt.mjs` → `public/assets/world/fauna600/stadt.*`). Ein Kartenblatt für alle Tiere, Material wie die Meerestiere und das Floß
// (= Laub des Insel-Kits: kein weiteres Programm). Die Tiere stehen in Teilen im Modell, die `islandWildlife.ts` bewegt: Beine drehen um die Hüfte
// (Ursprung), der Hundekopf ums Halsende, ein Schwanzglied um seine Wurzel (zeigt nach −z); vorn = +Z, Maße in Metern.
import { BufferAttribute, Color, InstancedMesh, Vector3, type BufferGeometry, type Material, type Mesh, type Texture } from 'three';
import { assetPool } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { markShared } from '../render/dispose';
import { meshoptReady, solidKitMaterial, solidTex } from '../world/fauna600';

export const CITY_PARTS = ['hund_rumpf', 'hund_kopf', 'hund_bein_v', 'hund_bein_h', 'katze_liegt', 'katze_laeuft', 'katze_bein_v', 'katze_bein_h', 'katze_schwanz'] as const;
export type CityPart = (typeof CITY_PARTS)[number];
export interface CityModel { geo: Record<CityPart, BufferGeometry>; mat: Material; textures: Texture[] }

/** Hundekopf: Drehpunkt am Halsende im Körperraum (hoch, vorn) */
export const DOG_NECK = [0.685, 0.335] as const;
/** Hüften der laufenden Katze im Körperraum (vorn links, vorn rechts, hinten links, hinten rechts) */
export const CAT_HIPS: readonly (readonly [number, number, number])[] = [[0.036, 0.15, 0.1], [-0.036, 0.15, 0.1], [0.038, 0.15, -0.105], [-0.038, 0.15, -0.105]];
/** Schwanzwurzel der Katze im Körperraum (hoch, hinten): liegend, laufend; Länge eines Glieds der Haltung, gezeichnet in `sub` kurzen Stücken (weicher Bogen ohne Knick) */
export const CAT_TAIL = { lie: [0.085, 0.165], walk: [0.195, 0.155], seg: 0.104, sub: 3 } as const;

export function loadCityAnimals(): Promise<CityModel> {
  return assetPool.get('fauna600:stadt', async () => {
    await meshoptReady();
    const base = `${import.meta.env.BASE_URL}assets/world/fauna600/stadt`;
    const [c, n, orm, g] = await Promise.all([solidTex(`${base}_c.webp`, true), solidTex(`${base}_n.webp`, false), solidTex(`${base}_orm.webp`, false), preload.loader.loadAsync(`${base}.glb`)]);
    g.scene.updateMatrixWorld(true);
    const geo = {} as Record<CityPart, BufferGeometry>, v = new Vector3();
    g.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const name = CITY_PARTS.find((p) => m.name === p || m.parent?.name === p);
      if (!name) return;
      const src = m.geometry, out = src.clone(), p = src.attributes.position, nn = src.attributes.normal, uv = src.attributes.uv;
      const P = new Float32Array(p.count * 3), N = new Int8Array(p.count * 3), U = new Float32Array(p.count * 2);
      for (let q = 0; q < p.count; q++) {
        v.fromBufferAttribute(p, q).applyMatrix4(m.matrixWorld).toArray(P, q * 3);
        v.fromBufferAttribute(nn, q).transformDirection(m.matrixWorld);
        N[q * 3] = Math.round(v.x * 127); N[q * 3 + 1] = Math.round(v.y * 127); N[q * 3 + 2] = Math.round(v.z * 127);
        U[q * 2] = uv.getX(q); U[q * 2 + 1] = uv.getY(q);
      }
      for (const a of Object.keys(out.attributes)) out.deleteAttribute(a);
      out.setAttribute('position', new BufferAttribute(P, 3)); out.setAttribute('normal', new BufferAttribute(N, 3, true)); out.setAttribute('uv', new BufferAttribute(U, 2));
      out.setAttribute('aWind', new BufferAttribute(new Float32Array(p.count), 1));      // still: kein Wind, keine Körperwelle
      out.computeBoundingSphere();
      geo[name] = markShared(out);
    });
    for (const p of CITY_PARTS) if (!geo[p]) throw new Error(`Stadttiere: Teil ${p} fehlt`);
    return { geo, mat: solidKitMaterial(c, n, orm, 1), textures: [c, n, orm] };
  }, { scope: 'fauna', pin: true, bytes: () => 13e6 });
}

const _c = new Color();
/** Instanz-Netz eines Teils (Schatten wie das Laub: ausgestanzte Haarkarten, dasselbe vorgewärmte Schattenprogramm); Tönung je Platz (`tint`: Fellton, Standard leichte Helligkeits-Unterschiede) */
export function cityInstances(m: CityModel, part: CityPart, n: number, shadow: boolean, tint?: (i: number) => readonly [number, number, number]): InstancedMesh {
  const im = new InstancedMesh(m.geo[part], m.mat, Math.max(1, n));
  im.count = n; im.frustumCulled = false; im.castShadow = shadow; im.receiveShadow = true; im.userData.noOutline = true; im.name = `stadttier:${part}`;
  for (let i = 0; i < Math.max(1, n); i++) { const t = tint?.(i); im.setColorAt(i, t ? _c.setRGB(t[0], t[1], t[2]) : _c.setScalar(0.9 + 0.1 * ((i * 0.618) % 1))); }
  (im.instanceMatrix.array as Float32Array).fill(0);
  return im;
}
