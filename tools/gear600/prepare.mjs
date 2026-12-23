// Schritt 1: Meshy-Rohmodelle → aufgeräumte Netze im Socket-Raum (volle Karten), Ziel qa_tmp/600_aaa_masterwork/e/zwischen/<teil>.glb
// Aufruf: node tools/gear600/prepare.mjs [teil …]
import { mkdirSync } from 'node:fs';
import { Document } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import { io } from './figure.mjs';
import { boundsOf, compact, fromPrimitive, triCount, windByNormals } from './geo.mjs';
import { PIECES } from './pieces.mjs';

export const RAW = 'qa_tmp/600_aaa_masterwork/e/meshy/', MID = 'qa_tmp/600_aaa_masterwork/e/zwischen/';
const MAX_TRIS = 2200;

function simplify(g) {
  if (triCount(g) <= MAX_TRIS) return g;
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(g.idx, g.pos, 3, Float32Array.from({ length: (g.pos.length / 3) * 5 }, (_, i) => { const v = Math.floor(i / 5), k = i % 5; return k < 3 ? g.nrm[v * 3 + k] : g.uv[v * 2 + k - 3]; }), 5, [0.4, 0.4, 0.4, 1, 1], null, MAX_TRIS * 3, 0.02, []);
  return compact({ ...g, idx });
}
await MeshoptSimplifier.ready;
mkdirSync(MID, { recursive: true });
const only = process.argv.slice(2);
for (const [id, P] of Object.entries(PIECES)) {
  if (only.length && !only.some((o) => id.includes(o))) continue;
  const src = await (await io()).read(`${RAW}${P.raw}.glb`);
  const m0 = src.getRoot().listMaterials()[0];
  const g = windByNormals(simplify(P.build(fromPrimitive(src.getRoot().listMeshes()[0].listPrimitives()[0]))));
  const doc = new Document(), buf = doc.createBuffer();
  const tex = (t, n) => doc.createTexture(n).setImage(t.getImage()).setMimeType(t.getMimeType());
  const mat = doc.createMaterial(id).setBaseColorTexture(tex(m0.getBaseColorTexture(), 'col')).setNormalTexture(tex(m0.getNormalTexture(), 'nrm')).setMetallicRoughnessTexture(tex(m0.getMetallicRoughnessTexture(), 'orm')).setMetallicFactor(1).setRoughnessFactor(1).setDoubleSided(true);
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
  const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', g.pos)).setAttribute('NORMAL', acc('VEC3', g.nrm)).setAttribute('TEXCOORD_0', acc('VEC2', g.uv)).setIndices(acc('SCALAR', g.pos.length / 3 < 65536 ? Uint16Array.from(g.idx) : g.idx)).setMaterial(mat);
  doc.createScene().addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
  await (await io()).write(`${MID}${id}.glb`, doc);
  const b = boundsOf(g), f = (a) => a.map((v) => v.toFixed(3)).join(' ');
  console.log(id.padEnd(34), 'Dreiecke', triCount(g), 'Punkte', g.pos.length / 3, '| min', f(b.lo), '| max', f(b.hi));
}
