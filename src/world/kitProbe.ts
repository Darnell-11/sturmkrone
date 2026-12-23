// Probe-Netze des Insel-Kits (6.0): je Material und Farbart ein Instanz-Netz mit einer Instanz, belegt wie die Netze in `islands600/props600.ts`
// (`lodMesh`). Damit übersetzt die Grafikkarte alle Programme der Insel-Requisiten, bevor die ersten von ihnen im Bild stehen.
import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, type Material } from 'three';
import type { Kit600 } from './islands600/kit600';

export function kitProbe(kit: Pick<Kit600, 'parts'>): Group {
  const g = new Group(), seen = new Map<Material, Set<boolean>>(), one = new Matrix4();
  g.name = 'inseln:probe';
  for (const kp of kit.parts.values()) for (const lod of kp.lods) for (const p of lod) {
    let s = seen.get(p.mat);
    if (!s) seen.set(p.mat, (s = new Set()));
    if (s.has(kp.color)) continue;
    s.add(kp.color);
    const im = new InstancedMesh(p.geo, p.mat, 1), light = (p.mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial === true;
    im.setMatrixAt(0, one);
    if (kp.color) im.instanceColor = new InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
    im.castShadow = im.receiveShadow = !light;
    im.userData.noOutline = true;
    g.add(im);
  }
  return g;
}
