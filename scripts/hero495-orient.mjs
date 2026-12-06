// Patch 4.9.5b – Dreiecks-Orientierung der Grundkörper vereinheitlichen (public/assets/characters/hero495/body_<sex>.glb).
// Das Meshy-Netz hat Streifen mit umgekehrter Windung (z. B. unter dem Kiefer vom Ohr bis zum Kinn). Die Eckpunkte an der Grenze sind
// doppelt (gleiche Lage, gleiche UV, entgegengesetzte Normale); im Spiel zeichnete das eine graue Linie, unabhängig von Licht und Textur.
// Hier: Eckpunkte nach Lage verschweißen, über gemeinsame Kanten eine einheitliche Windung je Zusammenhangskomponente ausbreiten, die
// Komponente nach außen drehen (Vorzeichen-Volumen) und umgedrehte Dreiecke samt ihrer Normalen spiegeln. Lage, UV, Gewichte und Morphs bleiben.
// Aufruf: node scripts/hero495-orient.mjs [--write] [male|female …]   (ohne --write nur Bericht)
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const HERO = join(root, 'public', 'assets', 'characters', 'hero495');
const args = process.argv.slice(2);
const write = args.includes('--write');
const sexes = args.filter((a) => a === 'male' || a === 'female');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

/** Windung vereinheitlichen; gibt die Liste der umzudrehenden Dreiecke zurück */
export function orientTriangles(pos, idx) {
  const nV = pos.length / 3, nT = idx.length / 3;
  const weld = new Int32Array(nV), map = new Map();
  for (let i = 0; i < nV; i++) {
    const k = Math.round(pos[i * 3] * 2e4) + ',' + Math.round(pos[i * 3 + 1] * 2e4) + ',' + Math.round(pos[i * 3 + 2] * 2e4);
    let w = map.get(k);
    if (w === undefined) { w = map.size; map.set(k, w); }
    weld[i] = w;
  }
  // gerichtete Kante (a→b) → Dreiecke; ungerichtete Kante → Liste [Dreieck, Richtung]
  const edges = new Map();
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let t = 0; t < nT; t++) {
    for (let e = 0; e < 3; e++) {
      const a = weld[idx[t * 3 + e]], b = weld[idx[t * 3 + (e + 1) % 3]];
      if (a === b) continue;
      const k = key(a, b);
      let l = edges.get(k);
      if (!l) { l = []; edges.set(k, l); }
      l.push(t, a < b ? 1 : -1);
    }
  }
  const flip = new Int8Array(nT).fill(-1); // -1 unbesucht, 0 bleibt, 1 umdrehen
  const comp = new Int32Array(nT).fill(-1);
  const comps = [];
  const queue = new Int32Array(nT);
  for (let s = 0; s < nT; s++) {
    if (flip[s] >= 0) continue;
    const ci = comps.length, members = [];
    flip[s] = 0; comp[s] = ci;
    let qh = 0, qt = 0;
    queue[qt++] = s;
    while (qh < qt) {
      const t = queue[qh++];
      members.push(t);
      for (let e = 0; e < 3; e++) {
        const a = weld[idx[t * 3 + e]], b = weld[idx[t * 3 + (e + 1) % 3]];
        if (a === b) continue;
        const l = edges.get(key(a, b));
        if (!l || l.length !== 4) continue; // Rand oder nicht-mannigfaltig: nicht über diese Kante ausbreiten
        const myDir = (a < b ? 1 : -1) * (flip[t] ? -1 : 1);
        const o = l[0] === t ? 2 : 0;
        const u = l[o], uDir = l[o + 1];
        if (flip[u] >= 0) continue;
        // einheitlich: Nachbar läuft die gemeinsame Kante in Gegenrichtung
        flip[u] = uDir === -myDir ? 0 : 1;
        comp[u] = ci;
        queue[qt++] = u;
      }
    }
    comps.push(members);
  }
  // je Komponente nach außen: Vorzeichen-Volumen (bezogen auf den Schwerpunkt) muss positiv sein
  let flipped = 0;
  const out = [];
  for (const members of comps) {
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const t of members) for (let k = 0; k < 3; k++) { const v = idx[t * 3 + k]; cx += pos[v * 3]; cy += pos[v * 3 + 1]; cz += pos[v * 3 + 2]; n++; }
    cx /= n; cy /= n; cz /= n;
    let vol = 0;
    for (const t of members) {
      let a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      if (flip[t]) { const s = b; b = c; c = s; }
      const ax = pos[a * 3] - cx, ay = pos[a * 3 + 1] - cy, az = pos[a * 3 + 2] - cz;
      const bx = pos[b * 3] - cx, by = pos[b * 3 + 1] - cy, bz = pos[b * 3 + 2] - cz;
      const qx = pos[c * 3] - cx, qy = pos[c * 3 + 1] - cy, qz = pos[c * 3 + 2] - cz;
      vol += ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx);
    }
    const inv = vol < 0;
    for (const t of members) {
      const f = (flip[t] === 1) !== inv;
      if (f) { out.push(t); flipped++; }
    }
  }
  return { flip: out, comps: comps.length, sizes: comps.map((c) => c.length).sort((a, b) => b - a).slice(0, 6) };
}

/** Dreiecke umdrehen und Normalen der nur von ihnen benutzten Eckpunkte spiegeln */
export function applyFlip(idx, nrm, list) {
  const nV = nrm.length / 3;
  const useF = new Uint8Array(nV), useK = new Uint8Array(nV);
  const isF = new Set(list);
  for (let t = 0; t < idx.length / 3; t++) for (let k = 0; k < 3; k++) (isF.has(t) ? useF : useK)[idx[t * 3 + k]] = 1;
  let mixed = 0, neg = 0;
  for (let v = 0; v < nV; v++) {
    if (useF[v] && useK[v]) { mixed++; continue; }
    if (useF[v]) { nrm[v * 3] *= -1; nrm[v * 3 + 1] *= -1; nrm[v * 3 + 2] *= -1; neg++; }
  }
  for (const t of list) { const s = idx[t * 3 + 1]; idx[t * 3 + 1] = idx[t * 3 + 2]; idx[t * 3 + 2] = s; }
  return { mixed, neg };
}

if (process.argv[1] && process.argv[1].endsWith('hero495-orient.mjs')) {
  for (const sex of sexes.length ? sexes : ['male', 'female']) {
    const path = join(HERO, `body_${sex}.glb`);
    const doc = await io.read(path);
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), I = prim.getIndices();
        if (!P || !N || !I) continue;
        const pos = P.getArray(), idx = I.getArray().slice(), nrm = N.getArray().slice();
        const r = orientTriangles(pos, idx);
        const a = applyFlip(idx, nrm, r.flip);
        console.log(sex, prim.getMaterial()?.getName() ?? '?', 'Ecken', pos.length / 3, 'Dreiecke', idx.length / 3, 'Komponenten', r.comps, r.sizes.join('/'), 'umgedreht', r.flip.length, 'Normalen', a.neg, 'gemischt', a.mixed);
        if (write && r.flip.length) { I.setArray(idx); N.setArray(nrm); }
      }
    }
    if (write) { await io.write(path, doc); console.log('geschrieben', path); }
  }
}
