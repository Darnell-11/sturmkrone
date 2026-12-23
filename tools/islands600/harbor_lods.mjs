// Inseln 6.0 – vorhandene Hafen-Modelle auf allen Inseln weiterverwenden: Zwischen- und Fernstufe je Modell (meshoptimizer, ohne Texturen; das Material
// kommt aus dem geladenen Hafen-Paket) nach public/assets/world/islands_600/lod/<id>.glb, dazu Wand-Kasten und Dach-Raster der Häuser als Daten.
// Die Netze der vier Häuser baut `haus_stufen.mjs` (hier entstehen für sie nur Wand-Kasten und Dach-Raster).
// Aufruf: node tools/islands600/harbor_lods.mjs [id …]
import fs from 'node:fs';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { reorder, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder, 'draco3d.decoder': await draco3d.createDecoderModule() });
const SRC = 'public/assets/world/harbor_496d/', OUT = 'public/assets/world/islands_600/lod/', DATA = 'src/data/islandModels.json';
fs.mkdirSync(OUT, { recursive: true });
/** Dreiecke der Zwischen- und Fernstufe; laub = dünne Blätter (kein Wegschneiden kleiner Inseln, dafür Blatt-Auswahl) */
const L = {
  kokospalme: [2400, 520, 'laub'], dschungelbaum: [2800, 620, 'laub'], frangipani: [2000, 420, 'laub'], farn: [900, 170, 'laub'],
  fels: [1100, 200], wrack: [4200, 900], treibholz: [700, 130], baumstamm: [600, 110], wurzel: [650, 120],
  fass: [420, 90], kiste: [360, 60], kanone: [800, 160], poller: [420, 90], amboss: [400, 80], anker: [600, 120], gewuerzstand: [1500, 320], keramikstand: [1500, 320], fleischerstand: [1500, 320],
  karren: [1100, 220], ruderboot: [900, 180], segelboot: [1800, 380], segelboot2: [1600, 340], anschlagbrett: [700, 130], eisentruhe: [420, 90], prunktruhe: [500, 100],
  galgen: [700, 150], waffenstaender: [800, 150], getreidesaecke: [500, 100], feuerstelle: [500, 100], brunnen: [900, 180], engel: [1100, 220],
  blockhuette: [3000, 520, 'haus'], kolonialhaus: [4200, 760, 'haus'], strohhuette: [3400, 560, 'haus'], toskanahaus: [3800, 700, 'haus'],
};
/**
 * Laub: ein Netz-Vereinfacher frisst dünne Blätter zuerst (von der Palme blieb auf 80 m nur der Stamm). Darum bekommen die Bäume ihre Krone aus Blättern
 * mit erhaltener Fläche: `fieder` = jede Fieder wird eine Raute auf ihrer eigenen Achse (Anteil f1/f2, dafür breiter), `krone` = zusätzlich zum vereinfachten
 * Ast-Netz k1/k2 Blattrauten auf der Oberfläche der Krone (Halbmaß s1/s2 in m).
 */
const LAUB = {
  kokospalme: { fieder: [1, 0.24], wide: [0.95, 3.5], holz: [420, 110] }, farn: { fieder: [0.62, 0.16], wide: [1.7, 5.5], holz: [60, 0] },
  dschungelbaum: { krone: [420, 260], size: [0.3, 0.48], holz: [2300, 460] }, frangipani: { krone: [560, 230], size: [0.1, 0.2], holz: [1700, 330] },
};
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const only = process.argv.slice(2), data = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA)) : {};
for (const [id, [t1, t2, art]] of Object.entries(L)) {
  if (only.length && !only.includes(id)) continue;
  const src = await io.read(`${SRC}${id}.glb`), P = [], N = [], U = [], I = [];
  for (const n of src.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m) continue; const w = n.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION'), b = p.getAttribute('NORMAL'), c = p.getAttribute('TEXCOORD_0'), base = P.length / 3, v = [0, 0, 0];
      const sx = Math.hypot(w[0], w[1], w[2]);
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, v); const x = w[0] * v[0] + w[4] * v[1] + w[8] * v[2] + w[12], y = w[1] * v[0] + w[5] * v[1] + w[9] * v[2] + w[13], z = w[2] * v[0] + w[6] * v[1] + w[10] * v[2] + w[14]; P.push(x, y, z);
        b.getElement(i, v); const nx = (w[0] * v[0] + w[4] * v[1] + w[8] * v[2]) / sx, ny = (w[1] * v[0] + w[5] * v[1] + w[9] * v[2]) / sx, nz = (w[2] * v[0] + w[6] * v[1] + w[10] * v[2]) / sx, l = Math.hypot(nx, ny, nz) || 1; N.push(nx / l, ny / l, nz / l);
        c.getElement(i, v); let q = v[1]; if (id === 'kokospalme' && y < 1.6 && v[0] < 0.16 && q > 0.865) q = 1.73 - q; U.push(v[0], q);
      }
      const ix = p.getIndices().getArray(); for (const i of ix) I.push(base + i);
    }
  }
  const p = new Float32Array(P), nv = p.length / 3, att = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) att.set([N[i * 3], N[i * 3 + 1], N[i * 3 + 2], U[i * 2], U[i * 2 + 1]], i * 5);
  let idx = new Uint32Array(I);
  const doc = new Document(), buf = doc.createBuffer(), sc = doc.createScene(), tris = [idx.length / 3];
  // zusammenhängende Teile (Blätter): über gleiche Ecklagen
  const comp = (() => { const key = new Map(), w = new Int32Array(nv); for (let i = 0; i < nv; i++) { const s = `${p[i * 3].toFixed(4)},${p[i * 3 + 1].toFixed(4)},${p[i * 3 + 2].toFixed(4)}`; let k = key.get(s); if (k === undefined) key.set(s, k = key.size); w[i] = k; }
    const par = Int32Array.from({ length: key.size }, (_, i) => i), f = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
    for (let t = 0; t < idx.length; t += 3) { const a = f(w[idx[t]]); par[f(w[idx[t + 1]])] = a; par[f(w[idx[t + 2]])] = f(a); }
    return (v) => f(w[v]); })();
  const nComp = new Set(Array.from(idx, comp)).size;
  for (const [l, ziel] of [[1, t1], [2, t2]]) {
    let ix, err, best = null;
    const tries = art === 'laub' ? [[0.05, 0.4, ['Permissive']], [0.02, 0.1, ['Permissive']], [0.005, 0.02, ['Permissive', 'Prune']]] : l === 1 ? [[0.25, 1.5, ['Permissive']], [0.08, 0.4, ['Permissive', 'Prune']], [0.01, 0.02, ['Permissive', 'Prune']]] : [[0.06, 0.4, ['Permissive', 'Prune']], [0.01, 0.02, ['Permissive', 'Prune']]];
    for (const [a, b, g] of tries) { [ix, err] = MeshoptSimplifier.simplifyWithAttributes(idx, p, 3, att, 5, [a, a, a, b, b], null, ziel * 3, 1, g); if (!best || ix.length < best[0].length) best = [ix, err]; if (ix.length / 3 <= ziel * 1.05) break; }
    [ix, err] = best;
    if (ix.length / 3 > ziel * 1.6) { const [sx, se] = MeshoptSimplifier.simplifySloppy(idx, p, 3, null, ziel * 3, 1); if (sx.length > 60) { ix = sx; err = se; } }
    // Zusatz-Blätter: [Ecken (4 × xyz), Normale, UV (4 × 2)]
    const cards = [], LB = LAUB[id], rnd = seeded(77 + l);
    if (LB) {
      const by = new Map(); for (let t = 0; t < idx.length; t += 3) { const c = comp(idx[t]); (by.get(c) ?? by.set(c, []).get(c)).push(idx[t], idx[t + 1], idx[t + 2]); }
      let wood = [], ribs = [];
      if (LB.fieder) {
        const f = LB.fieder[l - 1], wd = LB.wide[l - 1], all = [...by.values()].filter((c) => c.length < 18 * 3); wood = [...by.values()].filter((c) => c.length > 45 * 3).flat();
        // Wedelrippen (gebogene dünne Rohre): in der Zwischenstufe ganz, in der Fernstufe tragen die Fiedern die Form
        ribs = l === 1 ? [...by.values()].filter((c) => c.length >= 18 * 3 && c.length <= 45 * 3).flat() : [];
        all.forEach((c, ci) => {
          // gleichmäßig jede n-te Fieder; lange Rippen (über 0,8 m) bleiben immer
          const vs = [...new Set(c)], m = [0, 1, 2].map((q) => vs.reduce((s, v) => s + P[v * 3 + q], 0) / vs.length);
          let far = 0, fd = -1; for (const v of vs) { const d = Math.hypot(...[0, 1, 2].map((q) => P[v * 3 + q] - m[q])); if (d > fd) { fd = d; far = v; } }
          let ax = [0, 1, 2].map((q) => P[far * 3 + q] - m[q]); const al = Math.hypot(...ax) || 1; ax = ax.map((q) => q / al);
          const keep = fd > 1.2 || Math.floor(ci * f) !== Math.floor((ci + 1) * f); if (!keep) return;
          const nm = [0, 1, 2].map((q) => vs.reduce((s, v) => s + N[v * 3 + q], 0)), dt = nm[0] * ax[0] + nm[1] * ax[1] + nm[2] * ax[2], n1 = nm.map((q, k) => q - ax[k] * dt), nl = Math.hypot(...n1) || 1; for (let k = 0; k < 3; k++) n1[k] /= nl;
          const sd = [ax[1] * n1[2] - ax[2] * n1[1], ax[2] * n1[0] - ax[0] * n1[2], ax[0] * n1[1] - ax[1] * n1[0]];
          let a0 = 0, a1 = 0, w = 0, i0 = vs[0], i1 = vs[0]; for (const v of vs) { const e = [0, 1, 2].map((q) => P[v * 3 + q] - m[q]), a = e[0] * ax[0] + e[1] * ax[1] + e[2] * ax[2], s = Math.abs(e[0] * sd[0] + e[1] * sd[1] + e[2] * sd[2]); if (a < a0) { a0 = a; i0 = v; } if (a > a1) { a1 = a; i1 = v; } w = Math.max(w, s); }
          const len = a1 - a0, hw = Math.min(Math.max(w, len * 0.05) * (fd > 1.2 ? 1 : wd), len * 0.42), at = (a, s) => [0, 1, 2].map((q) => m[q] + ax[q] * a + sd[q] * s), uv = (v) => [U[v * 2], U[v * 2 + 1]], um = [(U[i0 * 2] + U[i1 * 2]) / 2, (U[i0 * 2 + 1] + U[i1 * 2 + 1]) / 2];
          cards.push([[at(a0, 0), at(a0 + len * 0.42, hw), at(a1, 0), at(a0 + len * 0.42, -hw)], n1, [uv(i0), um, uv(i1), um]]);
        });
      } else {
        wood = [...idx];
        // Flächen der Krone (oberhalb der Astgabel, dünne Blätter überwiegen), Punkte weit auseinander
        let top = 0; for (let i = 0; i < nv; i++) top = Math.max(top, P[i * 3 + 1]);
        const T = [], W = []; let sum = 0;
        for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]], y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3; if (y < top * 0.5) continue; const e = [0, 1, 2].map((q) => P[b * 3 + q] - P[a * 3 + q]), g = [0, 1, 2].map((q) => P[c * 3 + q] - P[a * 3 + q]); sum += Math.hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) / 2; T.push(t); W.push(sum); }
        const pts = [], K = LB.krone[l - 1], s0 = LB.size[l - 1];
        while (pts.length < K) {
          let best = null, bd = -1;
          for (let c = 0; c < 8; c++) { const r = rnd() * sum; let lo2 = 0, hi2 = W.length - 1; while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (W[m] < r) lo2 = m + 1; else hi2 = m; } const v = [idx[T[lo2]], idx[T[lo2] + 1], idx[T[lo2] + 2]], q = [0, 1, 2].map((k) => (P[v[0] * 3 + k] + P[v[1] * 3 + k] + P[v[2] * 3 + k]) / 3); let d = 9; for (const o of pts) d = Math.min(d, Math.hypot(o[0][0] - q[0], o[0][1] - q[1], o[0][2] - q[2])); if (d > bd) { bd = d; best = [q, v[0]]; } }
          pts.push(best);
        }
        for (const [q, v] of pts) {
          const n1 = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]], h = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], dt = h[0] * n1[0] + h[1] * n1[1] + h[2] * n1[2], a = h.map((x, k) => x - n1[k] * dt), al = Math.hypot(...a) || 1; for (let k = 0; k < 3; k++) a[k] /= al;
          const b = [n1[1] * a[2] - n1[2] * a[1], n1[2] * a[0] - n1[0] * a[2], n1[0] * a[1] - n1[1] * a[0]], s = s0 * (0.75 + rnd() * 0.55), at = (x, y) => [0, 1, 2].map((k) => q[k] + a[k] * x * s + b[k] * y * s), uv = [U[v * 2], U[v * 2 + 1]];
          cards.push([[at(-1, 0), at(0.1, 0.72), at(1, 0), at(0.1, -0.72)], n1, [uv, uv, uv, uv]]);
        }
      }
      const goal = LB.holz[l - 1];
      ix = goal && wood.length ? MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(wood), p, 3, att, 5, LB.fieder ? [0.05, 0.05, 0.05, 0.4, 0.4] : [0.02, 0.02, 0.02, 0.1, 0.1], null, goal * 3, 1, ['Permissive'])[0] : new Uint32Array(0);
      if (ribs.length) ix = Uint32Array.from([...ix, ...ribs]);
    }
    const map = new Map(), o0 = new Uint32Array(ix.length); for (let i = 0; i < ix.length; i++) { let k = map.get(ix[i]); if (k === undefined) map.set(ix[i], k = map.size); o0[i] = k; }
    const nb = map.size, nAll = nb + cards.length * 4, o = new Uint32Array(ix.length + cards.length * 6); o.set(o0);
    const pp = new Float32Array(nAll * 3), nn = new Float32Array(nAll * 3), uu = new Float32Array(nAll * 2);
    cards.forEach(([c, n1, uv], i) => { const k = nb + i * 4; for (let e = 0; e < 4; e++) { pp.set(c[e], (k + e) * 3); nn.set(n1, (k + e) * 3); uu.set(uv[e], (k + e) * 2); } o.set([k, k + 1, k + 2, k, k + 2, k + 3], ix.length + i * 6); });
    ix = o;
    for (const [q, k] of map) { for (let c = 0; c < 3; c++) { pp[k * 3 + c] = P[q * 3 + c]; nn[k * 3 + c] = N[q * 3 + c]; } uu[k * 2] = U[q * 2]; uu[k * 2 + 1] = U[q * 2 + 1]; }
    const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
    sc.addChild(doc.createNode(`lod${l}`).setMesh(doc.createMesh(`lod${l}`).addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc(pp, 'VEC3')).setAttribute('NORMAL', acc(nn, 'VEC3')).setAttribute('TEXCOORD_0', acc(uu, 'VEC2')).setIndices(acc(map.size > 65535 ? o : Uint16Array.from(o), 'SCALAR')))));
    tris.push(ix.length / 3);
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13, quantizationVolume: 'scene' }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  if (art !== 'haus') await io.write(`${OUT}${id}.glb`, doc);
  // Daten: Hülle, Wand-Kasten (0,3 – 1,8 m), Dach-Raster
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < nv; i++) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], P[i * 3 + c]); hi[c] = Math.max(hi[c], P[i * 3 + c]); }
  const r2 = (v) => Math.round(v * 100) / 100, e = { min: lo.map(r2), max: hi.map(r2), tris: art === 'haus' && data[id] ? data[id].tris : tris };
  if (art === 'haus') {
    const xs = [], zs = []; for (let t = 0; t < idx.length; t += 3) { const y = (P[idx[t] * 3 + 1] + P[idx[t + 1] * 3 + 1] + P[idx[t + 2] * 3 + 1]) / 3; if (y > 0.5 && y < 2) for (let k = 0; k < 3; k++) { xs.push(P[idx[t + k] * 3]); zs.push(P[idx[t + k] * 3 + 2]); } }
    xs.sort((a, b) => a - b); zs.sort((a, b) => a - b); const q = (a, f) => a[Math.floor((a.length - 1) * f)];
    const x0 = q(xs, 0.03), x1 = q(xs, 0.97), z0 = q(zs, 0.03), z1 = q(zs, 0.97); e.wall = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2].map(r2);
    const cell = 0.4, nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1, H = new Float32Array(nx * nz).fill(-1);
    for (let t = 0; t < idx.length; t += 3) {
      const v = [0, 1, 2].map((k) => [P[idx[t + k] * 3], P[idx[t + k] * 3 + 1], P[idx[t + k] * 3 + 2]]);
      const i0 = Math.max(0, Math.ceil((Math.min(v[0][0], v[1][0], v[2][0]) - lo[0]) / cell)), i1 = Math.min(nx - 1, Math.floor((Math.max(v[0][0], v[1][0], v[2][0]) - lo[0]) / cell));
      const j0 = Math.max(0, Math.ceil((Math.min(v[0][2], v[1][2], v[2][2]) - lo[2]) / cell)), j1 = Math.min(nz - 1, Math.floor((Math.max(v[0][2], v[1][2], v[2][2]) - lo[2]) / cell));
      const d = (v[1][2] - v[2][2]) * (v[0][0] - v[2][0]) + (v[2][0] - v[1][0]) * (v[0][2] - v[2][2]); if (Math.abs(d) < 1e-9) continue;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = lo[0] + i * cell, z = lo[2] + j * cell, a = ((v[1][2] - v[2][2]) * (x - v[2][0]) + (v[2][0] - v[1][0]) * (z - v[2][2])) / d, b = ((v[2][2] - v[0][2]) * (x - v[2][0]) + (v[0][0] - v[2][0]) * (z - v[2][2])) / d, c = 1 - a - b; if (a < -0.001 || b < -0.001 || c < -0.001) continue; const y = a * v[0][1] + b * v[1][1] + c * v[2][1]; if (y > H[j * nx + i]) H[j * nx + i] = y; }
    }
    e.roof = { x0: r2(lo[0]), z0: r2(lo[2]), nx, nz, cell, h: Buffer.from(Uint8Array.from(H, (y) => (y < 1.5 ? 0 : Math.min(255, Math.round(y * 10))))).toString('base64') };
  }
  data[id] = e;
  console.log(id.padEnd(16), tris.join(' / ').padEnd(24), 'Teile', nComp, (fs.statSync(`${OUT}${id}.glb`).size / 1024).toFixed(0) + ' KB', art === 'haus' ? 'Wand ' + e.wall : '');
}
fs.writeFileSync(DATA, '{\n' + Object.entries(data).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n');
