/**
 * 4.9.6e-Fix2: Fern-Stufe für Instanz-Modelle durch Eckpunkt-Bündelung (vertex clustering).
 *
 * Alle Eckpunkte in derselben Rasterzelle (Kantenlänge = größte Ausdehnung ÷ `grid`) verschmelzen zu einem; Lage, Normale und Farbe werden
 * gemittelt, alle übrigen Spuren (UV …) übernimmt der erste Eckpunkt der Zelle. Dreiecke, deren Ecken in dieselbe Zelle fallen, entfallen.
 * Gedacht für Felsen und ähnliche runde Körper, die ab einigen zehn Metern nur noch wenige Bildpunkte groß sind; das Material bleibt gleich
 * (kein neues Shader-Programm). Läuft einmal beim Aufbau, nichts je Bild.
 */
import { BufferAttribute, BufferGeometry } from 'three';

export function clusterLod(src: BufferGeometry, grid = 9): BufferGeometry {
  const pos = src.getAttribute('position');
  const n = pos.count;
  if (!src.boundingBox) src.computeBoundingBox();
  const bb = src.boundingBox!;
  const ex = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z, 1e-6);
  const cell = ex / grid;
  const key = new Map<number, number>();
  const map = new Int32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    const ix = Math.floor((pos.getX(i) - bb.min.x) / cell), iy = Math.floor((pos.getY(i) - bb.min.y) / cell), iz = Math.floor((pos.getZ(i) - bb.min.z) / cell);
    const k = (ix * 1024 + iy) * 1024 + iz;
    let c = key.get(k);
    if (c === undefined) { c = m++; key.set(k, c); }
    map[i] = c;
  }
  const out = new BufferGeometry();
  const cnt = new Float32Array(m);
  for (let i = 0; i < n; i++) cnt[map[i]]++;
  for (const name of Object.keys(src.attributes)) {
    const a = src.getAttribute(name) as BufferAttribute;
    const sz = a.itemSize, avg = name === 'position' || name === 'normal' || name === 'color';
    const arr = new Float32Array(m * sz), seen = new Uint8Array(m);
    for (let i = 0; i < n; i++) {
      const c = map[i];
      if (avg) { for (let j = 0; j < sz; j++) arr[c * sz + j] += a.getComponent(i, j) / cnt[c]; }
      else if (!seen[c]) { seen[c] = 1; for (let j = 0; j < sz; j++) arr[c * sz + j] = a.getComponent(i, j); }
    }
    if (name === 'normal') for (let c = 0; c < m; c++) { const x = arr[c * 3], y = arr[c * 3 + 1], z = arr[c * 3 + 2], l = Math.hypot(x, y, z) || 1; arr[c * 3] = x / l; arr[c * 3 + 1] = y / l; arr[c * 3 + 2] = z / l; }
    out.setAttribute(name, new BufferAttribute(arr, sz, false));
  }
  const idx = src.getIndex();
  const tris = idx ? idx.count / 3 : n / 3;
  const ind: number[] = [];
  for (let t = 0; t < tris; t++) {
    const a = map[idx ? idx.getX(t * 3) : t * 3], b = map[idx ? idx.getX(t * 3 + 1) : t * 3 + 1], c = map[idx ? idx.getX(t * 3 + 2) : t * 3 + 2];
    if (a !== b && b !== c && a !== c) ind.push(a, b, c);
  }
  out.setIndex(m > 65535 ? new BufferAttribute(new Uint32Array(ind), 1) : new BufferAttribute(new Uint16Array(ind), 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  out.name = (src.name || 'lod') + ':fern';
  return out;
}
