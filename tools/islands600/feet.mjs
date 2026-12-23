// Inseln 6.0 – Aufstandsfläche jedes Bausteins aus dem echten Netz messen (LOD0): je Himmelsrichtung der äußerste Punkt, an dem die Unterseite den Boden
// berührt (Unterseite höchstens 15 cm über der Fußebene). Der Aufsteller (`place600.ts`) senkt damit jedes Teil, bis nirgends Luft bleibt; der Test misst nach.
// Aufruf nach jedem Kit-Bau: node tools/islands600/feet.mjs
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const KIT = JSON.parse(fs.readFileSync('src/data/islandKit.json')), MOD = JSON.parse(fs.readFileSync('src/data/islandModels.json'));
const CELL = 0.2, NEAR = 0.15, SECT = 14, out = {};
// Bäume mit Ästen bis zum Boden stehen auf ihrem Stamm (Wurzelanlauf), nicht auf den Astspitzen
const TRUNK = { tanne_a: 1, tanne_b: 1 };
// Rückseiten der Hafen-Häuser hängen an der Wand: den Boden berühren nur Wurzelstock, Spalierpfosten und Stufen (alles unter −0,3 m), nicht die Blattspitzen
const WALL_HUNG = { rueck_kolonial: -0.3, rueck_toskana: -0.3 };
async function feet(file, lod0, maxR = Infinity, maxY = Infinity) {
  const d = await io.read(file), low = new Map(); let ymin = Infinity, tri = 0;
  const V = [];
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m) continue;
    if (lod0) { let q = n, l = -1; while (q && l < 0) { const r = /^lod(\d)/.exec(q.getName()); if (r) l = +r[1]; q = q.getParentNode?.(); } if (l !== 0) continue; }
    const w = n.getWorldMatrix(), v = [0, 0, 0];
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION'), P = [];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); P.push([w[0] * v[0] + w[4] * v[1] + w[8] * v[2] + w[12], w[1] * v[0] + w[5] * v[1] + w[9] * v[2] + w[13], w[2] * v[0] + w[6] * v[1] + w[10] * v[2] + w[14]]); }
      const ix = p.getIndices().getArray();
      for (let t = 0; t < ix.length; t += 3) {
        const A = P[ix[t]], B = P[ix[t + 1]], C = P[ix[t + 2]]; tri++;
        // Dreieck in Schritten unter der Zellgröße abtasten (große Bodenplatten haben nur Eckpunkte am Rand)
        const L = Math.max(Math.hypot(A[0] - B[0], A[2] - B[2]), Math.hypot(A[0] - C[0], A[2] - C[2]), Math.hypot(B[0] - C[0], B[2] - C[2])), s = Math.min(60, Math.max(1, Math.ceil(L / CELL)));
        for (let i = 0; i <= s; i++) for (let j = 0; j <= s - i; j++) { const u = i / s, q = j / s, r = 1 - u - q; V.push(A[0] * u + B[0] * q + C[0] * r, A[1] * u + B[1] * q + C[1] * r, A[2] * u + B[2] * q + C[2] * r); }
      }
    }
  }
  for (let i = 0; i < V.length; i += 3) { const k = Math.round(V[i] / CELL) + ',' + Math.round(V[i + 2] / CELL), y = V[i + 1], e = low.get(k); ymin = Math.min(ymin, y); if (!e || y < e[1]) low.set(k, [V[i], y, V[i + 2]]); }
  const base = Math.max(ymin, Math.min(0, ymin + 0.4) === 0 ? ymin : 0), pick = new Array(SECT).fill(null); let deep = null;
  for (const c of low.values()) {
    if ((c[1] > Math.max(0, base) + NEAR && c[1] > ymin + NEAR) || Math.hypot(c[0], c[2]) > maxR || c[1] > maxY) continue;
    const s = Math.floor(((Math.atan2(c[2], c[0]) + Math.PI) / (2 * Math.PI)) * SECT) % SECT, d2 = c[0] ** 2 + c[2] ** 2;
    if (!pick[s] || d2 > pick[s][3]) pick[s] = [...c, d2];
    if (!deep || c[1] < deep[1]) deep = c;
  }
  return [deep, ...pick.filter(Boolean)].filter(Boolean).map((c) => [c[0], c[1], c[2]].map((v) => Math.round(v * 100) / 100));
}
for (const id of Object.keys(KIT)) out['k:' + id] = await feet(`public/assets/world/islands_600/${id}.glb`, true, TRUNK[id], WALL_HUNG[id]);
for (const id of Object.keys(MOD)) out['h:' + id] = await feet(`public/assets/world/harbor_496d/${id}.glb`, false);

fs.writeFileSync('src/data/islandFeet.json', '{\n' + Object.entries(out).map(([i, v]) => `${JSON.stringify(i)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
for (const [k, v] of Object.entries(out)) { const r = Math.max(...v.map((c) => Math.hypot(c[0], c[2]))), hi = Math.max(...v.map((c) => c[1])), lo = Math.min(...v.map((c) => c[1])); console.log(k.padEnd(24), 'Punkte', v.length, 'r', r.toFixed(2), 'y', lo.toFixed(2), '…', hi.toFixed(2)); }
