import { BufferAttribute, BufferGeometry, Float32BufferAttribute, Group, Mesh, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { usesVertexColors } from '../render/toon';

/** Statische Teile pro Material zusammenfassen (wenige Zeichenaufrufe) */
export function mergeByMaterial(group: Group, keep: Set<Mesh>) {
  for (const _ of mergeByMaterialSteps(group, keep)) { /* in einem Zug */ }
}

/** Dasselbe in Teilschritten (Streaming, Phase 4.3A): gibt nach je zehn Netzen und nach jedem Material ab; das Ergebnis ist dasselbe */
export function* mergeByMaterialSteps(group: Group, keep: Set<Mesh>): Generator<void> {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const rel = (m: Mesh) => inv.clone().multiply(m.matrixWorld);
  const buckets = new Map<Material, { geos: BufferGeometry[]; meshes: Mesh[] }>();
  const list: Mesh[] = [];
  group.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || keep.has(m) || Array.isArray(m.material)) return;
    list.push(m);
  });
  let count = 0;
  for (const m of list) {
    if (++count % 10 === 0) yield;
    const b = buckets.get(m.material as Material) ?? { geos: [], meshes: [] };
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    // Texturkoordinaten nur behalten, wenn das Material eine Textur hat (Kisten, Fässer)
    const keepUv = !!(m.material as Material & { map?: unknown }).map && !!g.attributes.uv;
    // Eckpunktfarben (Ambient-Occlusion der Blender-Bauten) bleiben, wenn das Material sie nutzt
    const keepCol = usesVertexColors(m.material as Material);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'aWind' && k !== 'aEdge' && k !== 'aFlag' && !(keepUv && k === 'uv') && !(keepCol && k === 'color')) g.deleteAttribute(k);
    g = g.applyMatrix4(rel(m));
    b.geos.push(g);
    b.meshes.push(m);
    buckets.set(m.material as Material, b);
  }
  const kept: Mesh[] = [];
  group.traverse((o) => { if (keep.has(o as Mesh)) kept.push(o as Mesh); });
  for (const [mat, b] of buckets) {
    if (b.meshes.length < 2) continue;
    // Windgewichte: Teile ohne Gewicht (z. B. Stamm-Material an Zäunen) bekommen 0, damit alle zusammenpassen
    if (b.geos.some((g) => g.attributes.aWind)) {
      for (const g of b.geos) if (!g.attributes.aWind) g.setAttribute('aWind', new Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    }
    if (b.geos.some((g) => g.attributes.aFlag)) {
      for (const g of b.geos) if (!g.attributes.aFlag) g.setAttribute('aFlag', new Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    }
    if (b.geos.some((g) => g.attributes.aEdge)) {
      for (const g of b.geos) if (!g.attributes.aEdge) g.setAttribute('aEdge', new Float32BufferAttribute(new Float32Array(g.attributes.position.count), 1));
    }
    // Eckpunktfarben: Teile ohne Farben (eigene Netze neben Blender-Bauten mit Ambient-Occlusion) bekommen Weiß, sonst schlägt das Zusammenfassen fehl
    const refCol = b.geos.find((g) => g.attributes.color)?.attributes.color as BufferAttribute | undefined;
    if (refCol) {
      // gleiche Bauart wie die vorhandenen Farben (Blender: oft normierte Ganzzahlen, RGB oder RGBA)
      const Arr = refCol.array.constructor as new (n: number) => Float32Array | Uint8Array | Uint16Array;
      const one = refCol.normalized ? (refCol.array instanceof Uint8Array ? 255 : refCol.array instanceof Uint16Array ? 65535 : 1) : 1;
      for (const g of b.geos) if (!g.attributes.color) g.setAttribute('color', new BufferAttribute(new Arr(g.attributes.position.count * refCol.itemSize).fill(one), refCol.itemSize, refCol.normalized));
    }
    const merged = mergeGeometries(b.geos, false);
    if (!merged) continue;
    for (const m of b.meshes) m.removeFromParent();
    const mesh = new Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    yield;
  }
  // Behaltene Meshes in Weltkoordinaten direkt an die Gruppe hängen
  for (const m of kept) {
    m.updateMatrixWorld(true);
    const wp = new Vector3(), ws = new Vector3();
    rel(m).decompose(wp, m.quaternion, ws);
    m.removeFromParent();
    m.position.copy(wp);
    m.scale.copy(ws);
    group.add(m);
  }
  for (const c of [...group.children]) if (!(c as Mesh).isMesh && c.children.length === 0) c.removeFromParent();
}
