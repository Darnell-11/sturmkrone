// Patch 4.9.5b · UV-erhaltendes Vereinfachen für Frisuren, bei denen Blenders Collapse-Decimate stehen bleibt (Meshy-Locken als eine
// verschmolzene Fläche mit tausenden kleinen Henkeln: Wilde Mähne 88 k, Lockenmähne 99 k statt 46/50 k). meshoptimizer wählt nur eine
// Teilmenge der vorhandenen Punkte (Lage, UV und Attribute bleiben exakt), Nähte (gleiche Lage, andere UV) bleiben erhalten.
//   node scripts/hero495-meshopt.mjs <ein.bin> <aus.bin> <ziel-dreiecke>
// ein.bin: uint32 nV, uint32 nI, float32 pos[nV*3], uint32 idx[nI]   aus.bin: uint32 nI, uint32 idx[nI], float32 fehler
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';

const [, , inp, out, tgt] = process.argv;
await MeshoptSimplifier.ready;
const buf = readFileSync(inp);
const head = new Uint32Array(buf.buffer, buf.byteOffset, 2);
const nV = head[0], nI = head[1];
const pos = new Float32Array(buf.buffer.slice(buf.byteOffset + 8, buf.byteOffset + 8 + nV * 12));
const idx = new Uint32Array(buf.buffer.slice(buf.byteOffset + 8 + nV * 12, buf.byteOffset + 8 + nV * 12 + nI * 4));
const target = Math.floor(Number(tgt)) * 3;
// Fehler unbegrenzt (1 = ganze Modellgröße): das Ziel bestimmt die Dichte; ohne „Permissive“ bleiben UV-Nähte zu
const [res, err] = MeshoptSimplifier.simplify(idx, pos, 3, target, 1.0, []);
const o = Buffer.alloc(4 + res.length * 4 + 4);
o.writeUInt32LE(res.length, 0);
Buffer.from(res.buffer, res.byteOffset, res.length * 4).copy(o, 4);
o.writeFloatLE(err * MeshoptSimplifier.getScale(pos, 3), 4 + res.length * 4);
writeFileSync(out, o);
console.log(`meshopt ${nI / 3} -> ${res.length / 3} Dreiecke, Fehler ${(err * MeshoptSimplifier.getScale(pos, 3) * 1000).toFixed(2)} mm`);
