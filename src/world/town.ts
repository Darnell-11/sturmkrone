import {
  
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  
  
  DoubleSide,
  Float32BufferAttribute,
  RepeatWrapping,
  SRGBColorSpace,
  Group,
  Mesh,
  
  
  
  
  
  Vector3,
  type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cloneToon, toon, usesVertexColors } from '../render/toon';
import { detailCanvas, texDetail } from '../render/texDetail';
import { markShared } from '../render/dispose';
import { toonPbr } from '../render/pbrMaps';

let cobbleTex: CanvasTexture | null = null;
/** Kopfsteinpflaster: unregelmäßige Steine mit dunklen Fugen (Graustufen, über die Farbe getönt) */
function cobbleTexture(): CanvasTexture {
  if (cobbleTex) return cobbleTex;
  const { c, g } = detailCanvas(256, 256);
  // dunkle Fugen, dicht gesetzte, unregelmäßig eckige Steine mit wenig Kontrast
  g.fillStyle = '#9a9288';
  g.fillRect(0, 0, 256, 256);
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rows = 10, cols = 8, cw = 256 / cols, rh = 256 / rows;
  for (let y = 0; y < rows; y++) for (let x = -1; x < cols; x++) {
    const ox = (y % 2) * cw * 0.5;
    const v = Math.round(196 + r() * 40);
    g.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
    const x0 = x * cw + ox + 1.5, y0 = y * rh + 1.5, w = cw - 3, h = rh - 3;
    g.beginPath();
    g.moveTo(x0 + r() * 3, y0 + r() * 2);
    g.lineTo(x0 + w - r() * 3, y0 + r() * 2);
    g.lineTo(x0 + w - r() * 2, y0 + h - r() * 3);
    g.lineTo(x0 + r() * 2, y0 + h - r() * 3);
    g.closePath();
    g.fill();
    // leichte Abnutzung oben hell, unten dunkler
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(x0 + 2, y0 + 1, w - 4, 3);
  }
  cobbleTex = markShared(new CanvasTexture(c));
  cobbleTex.wrapS = cobbleTex.wrapT = RepeatWrapping;
  cobbleTex.colorSpace = SRGBColorSpace;
  cobbleTex.anisotropy = texDetail.aniso;
  return cobbleTex;
}

let dirtTex: CanvasTexture | null = null;
/** Festgetretene Erde mit Kieseln und Spuren (Dorfwege, Ränder der Pflasterstraßen) */
function dirtTexture(): CanvasTexture {
  if (dirtTex) return dirtTex;
  const { c, g } = detailCanvas(256, 256);
  g.fillStyle = '#8c7856';
  g.fillRect(0, 0, 256, 256);
  let sd = 23;
  const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  // weiche Flecken
  for (let i = 0; i < 70; i++) {
    const x = r() * 256, y = r() * 256, rr = 10 + r() * 28;
    const gr = g.createRadialGradient(x, y, 0, x, y, rr);
    const dark = r() < 0.5;
    gr.addColorStop(0, dark ? 'rgba(60,44,28,0.28)' : 'rgba(200,176,132,0.26)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
  }
  // Wagenspuren längs (v-Richtung): zwei dunklere Bänder
  for (const bx of [70, 186]) { const gr = g.createLinearGradient(bx - 14, 0, bx + 14, 0); gr.addColorStop(0, 'rgba(50,36,22,0)'); gr.addColorStop(0.5, 'rgba(50,36,22,0.22)'); gr.addColorStop(1, 'rgba(50,36,22,0)'); g.fillStyle = gr; g.fillRect(bx - 14, 0, 28, 256); }
  // Kiesel
  for (let i = 0; i < 160; i++) {
    const x = r() * 256, y = r() * 256, rr = 1.2 + r() * 3.2, v = Math.round(150 + r() * 70);
    g.fillStyle = `rgba(${v},${v - 8},${v - 20},0.9)`;
    g.beginPath(); g.ellipse(x, y, rr, rr * 0.7, r() * 3, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + 0.8, y + 0.9, rr, rr * 0.7, r() * 3, 0, Math.PI * 2); g.fill();
  }
  // feine Körnung
  for (let i = 0; i < 1800; i++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},0.06)`; g.fillRect(r() * 256, r() * 256, 1.5, 1.5); }
  dirtTex = markShared(new CanvasTexture(c));
  dirtTex.wrapS = dirtTex.wrapT = RepeatWrapping;
  dirtTex.colorSpace = SRGBColorSpace;
  dirtTex.anisotropy = texDetail.aniso;
  return dirtTex;
}

/** Erdweg-Material (Dörfer, Außenposten, Wegränder); k = Tiefenschicht */
export function dirtMaterial(k = 0, tint = '#C4A676'): Material {
  const m = cloneToon(toon({ color: tint, map: dirtTexture(), side: DoubleSide, puddles: 1, ...toonPbr(dirtTexture(), { strength: 1.1, rough: 0.92, roughVar: 0.3, ao: 0.85 }) }));
  m.polygonOffset = true; m.polygonOffsetFactor = -1 - k * 0.5; m.polygonOffsetUnits = -2 - k;
  return m;
}

/** 4.9.6c-3: trockenes Kopfsteinpflaster – Kuppen abgelaufen ≈ 0,71, Fugen 1,0 (vorher 0,7 ± 0,3: Kuppen 0,4 – 0,5, bei echtem Glanz wie lackiert) */
const COBBLE_ROUGH = 0.84, COBBLE_ROUGH_VAR = 0.18;
/** Pflaster-Material für Wege außerhalb der Stadt (Burghöfe, Dörfer); k = Tiefenschicht gegen Flackern bei Überlappung */
export function cobbleMaterial(k = 1, tint = '#A89C88'): Material {
  const m = cloneToon(toon({ color: tint, map: cobbleTexture(), side: DoubleSide, puddles: 1, ...toonPbr(cobbleTexture(), { strength: 1.6, rough: COBBLE_ROUGH, roughVar: COBBLE_ROUGH_VAR, ao: 0.9 }) }));
  m.polygonOffset = true; m.polygonOffsetFactor = -1 - k; m.polygonOffsetUnits = -2 - k * 2;
  return m;
}

/** Straße als Band, das dem Boden folgt */
export function roadMesh(pts: [number, number][], width: number, cx: number, cz: number, groundAt: (x: number, z: number) => number, mat: Material, lift = 0.09): Mesh {
  // Punkte alle 1,2 m, drei Stützreihen quer – so schaut kein Hügel durch die Mitte
  const path: { x: number; z: number }[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2));
    for (let k = 0; k < n; k++) path.push({ x: ax + (bx - ax) * (k / n), z: az + (bz - az) * (k / n) });
  }
  path.push({ x: pts[pts.length - 1][0], z: pts[pts.length - 1][1] });
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  path.forEach((p, i) => {
    const q = path[Math.min(path.length - 1, i + 1)], o = path[Math.max(0, i - 1)];
    const dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l, nz = dx / l;
    if (i > 0) along += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z);
    for (const s of [-1, 0, 1]) {
      // Ränder leicht unregelmäßig, damit es nicht wie ein Lineal aussieht
      const w = width / 2 * (1 + Math.sin(along * 0.7 + s) * 0.08);
      const x = cx + p.x + nx * w * s, z = cz + p.z + nz * w * s;
      pos.push(x, groundAt(x, z) + lift, z);
      uv.push((s + 1) / 2 * width / 3, along / 3);
    }
    if (i > 0) {
      const b = i * 3, a = b - 3;
      idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new Mesh(geo, mat);
  m.receiveShadow = true;
  m.userData.noOutline = true;
  return m;
}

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
