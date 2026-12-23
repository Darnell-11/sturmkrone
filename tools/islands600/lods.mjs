// Insel-Kit 6.0 – NATUR: lod1/lod2 aus lod0 vereinfachen (meshoptimizer, Normalen + UV gewichtet), schreibt raw/<id>.glb zurück
// Dreiecke, die im Atlas über den Rand einer UV-Insel laufen (Streifen im Bild), werden auf eine einzige Insel umgelegt.
import fs from 'node:fs'; import { NodeIO } from '@gltf-transform/core'; import { MeshoptSimplifier } from 'meshoptimizer';
const D = 'qa_tmp/600_aaa_masterwork/c/kit/'; const only = process.argv.slice(2); await MeshoptSimplifier.ready; const io = new NodeIO();
for (const f of fs.readdirSync(D + 'meta')) {
  const m = JSON.parse(fs.readFileSync(D + 'meta/' + f)); if (m.family !== 'natur' || m.atlas === 'laub' || (only.length && !only.includes(m.id))) continue;
  const doc = await io.read(`${D}raw/${m.id}.glb`), root = doc.getRoot(), sc = root.listScenes()[0];
  for (const n of root.listNodes()) if (n.getName() !== 'lod0') { n.getMesh()?.dispose(); n.dispose(); }
  const pr = root.listNodes()[0].getMesh().listPrimitives()[0], P = pr.getAttribute('POSITION').getArray(), N = pr.getAttribute('NORMAL').getArray(), U = pr.getAttribute('TEXCOORD_0').getArray(), I = new Uint32Array(pr.getIndices().getArray()); const nv = P.length / 3; const buf = root.listBuffers()[0];
  const A = new Float32Array(nv * 5); for (let i = 0; i < nv; i++) { A.set(N.subarray(i * 3, i * 3 + 3), i * 5); A[i * 5 + 3] = U[i * 2]; A[i * 5 + 4] = U[i * 2 + 1]; }
  m.tris = [I.length / 3];
  // Fläche der Dreiecke, deren Eckpunkt-Normalen gegen die Fläche zeigen (umgeklappt beim Vereinfachen: im Spiel Loch oder schwarzes Dreieck)
  const flaeche = (v) => { const [a, b, c] = v.map((i) => i * 3), ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2], x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1e-12; return [x / l, y / l, z / l, l / 2]; };
  const punkt = (g, i) => g[0] * N[i * 3] + g[1] * N[i * 3 + 1] + g[2] * N[i * 3 + 2];
  const klapp = (ix) => { let s = 0; for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]], g = flaeche(v), d = v.reduce((q, i) => q + punkt(g, i), 0) / 3; if (d < 0.1) s += g[3] * (d < -0.2 ? 2 : 1); } return s; };
  // UV-Inseln: Zugehörigkeit je Dreieck, Belegung im Raster (2 Texel Zugabe), Fläche ausserhalb
  const G = 1024, eltern = Int32Array.from({ length: nv }, (_, i) => i), find = (i) => { while (eltern[i] !== i) i = eltern[i] = eltern[eltern[i]]; return i; }; for (let t = 0; t < I.length; t += 3) { const a = find(I[t]); eltern[find(I[t + 1])] = a; eltern[find(I[t + 2])] = a; }
  const raster = (uv, cb) => { const x = uv.map((q) => q[0] * G - 0.5), y = uv.map((q) => q[1] * G - 0.5), d = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]); if (Math.abs(d) < 1e-9) return; const lo = (v) => Math.max(0, Math.floor(Math.min(...v))), hi = (v) => Math.min(G - 1, Math.ceil(Math.max(...v))); for (let j = lo(y); j <= hi(y); j++) for (let i = lo(x); i <= hi(x); i++) { const b = ((i - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (j - y[0])) / d, c = ((x[1] - x[0]) * (j - y[0]) - (i - x[0]) * (y[1] - y[0])) / d; if (b >= 0 && c >= 0 && b + c <= 1) cb(j * G + i); } };
  const uvVon = (i) => [U[i * 2], U[i * 2 + 1]], beleg = new Int32Array(G * G).fill(-1); for (let t = 0; t < I.length; t += 3) { const c = find(I[t]); raster([uvVon(I[t]), uvVon(I[t + 1]), uvVon(I[t + 2])], (k) => { beleg[k] = c; }); }
  for (let r = 0; r < 2; r++) { const b0 = beleg.slice(); for (let k = G; k < G * G - G; k++) if (b0[k] < 0) beleg[k] = Math.max(b0[k - 1], b0[k + 1], b0[k - G], b0[k + G]); }
  // Anteil eines Dreiecks, der nicht auf der Insel seiner Ecken liegt (c = erlaubte Insel, sonst die Inseln der Ecken)
  const fremd = (uv, cs) => { let n = 0, o = 0; raster(uv, (k) => { n++; if (!cs.includes(beleg[k])) o++; }); return n ? o / n : 0; };
  const rand = (ix) => { let s = 0; for (let t = 0; t < ix.length; t += 3) { const v = [ix[t], ix[t + 1], ix[t + 2]]; s += flaeche(v)[3] * fremd(v.map(uvVon), v.map(find)); } return s; };
  // nächster Punkt auf einem Dreieck (Ericson) → [Abstand², b, c]
  const naechst = (p, t) => { const [i, j, k] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ab = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]], ac = [P[k] - P[i], P[k + 1] - P[i + 1], P[k + 2] - P[i + 2]], ap = [p[0] - P[i], p[1] - P[i + 1], p[2] - P[i + 2]], dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; const d1 = dot(ab, ap), d2 = dot(ac, ap), aa = dot(ab, ab), cc = dot(ac, ac), xx = dot(ab, ac); let b, c; const den = aa * cc - xx * xx || 1e-12; b = (cc * d1 - xx * d2) / den; c = (aa * d2 - xx * d1) / den;
    if (b < 0 || c < 0 || b + c > 1) { const kl = (q) => Math.min(1, Math.max(0, q)), e1 = kl(d1 / (aa || 1e-12)), e2 = kl(d2 / (cc || 1e-12)), bc = [ac[0] - ab[0], ac[1] - ab[1], ac[2] - ab[2]], bp = [ap[0] - ab[0], ap[1] - ab[1], ap[2] - ab[2]], e3 = kl(dot(bc, bp) / (dot(bc, bc) || 1e-12)); let best = 1e9; for (const [q, r] of [[e1, 0], [0, e2], [1 - e3, e3]]) { const s = (ap[0] - q * ab[0] - r * ac[0]) ** 2 + (ap[1] - q * ab[1] - r * ac[1]) ** 2 + (ap[2] - q * ab[2] - r * ac[2]) ** 2; if (s < best) { best = s; b = q; c = r; } } return [best, b, c]; }
    return [(ap[0] - b * ab[0] - c * ac[0]) ** 2 + (ap[1] - b * ab[1] - c * ac[1]) ** 2 + (ap[2] - b * ab[2] - c * ac[2]) ** 2, b, c]; };
  const uvF = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; let su = 0, s3 = 0; for (let t = 0; t < I.length; t += 3) { su += uvF(uvVon(I[t]), uvVon(I[t + 1]), uvVon(I[t + 2])); s3 += flaeche([I[t], I[t + 1], I[t + 2]])[3]; } const dichte = su / s3; // UV-Fläche je m², mit Vorzeichen
  const inselTris = new Map(); for (let t = 0; t < I.length; t += 3) { const c = find(I[t]); if (!inselTris.has(c)) inselTris.set(c, []); inselTris.get(c).push(t); }
  /** beste Lage im Atlas für ein Dreieck: eigene UV oder alle drei Ecken auf einer Insel */
  const umlegen = (v) => {
    const g = flaeche(v), eig = v.map(uvVon), f0 = fremd(eig, v.map(find)), wert = (uv, f, weit) => { const q = uvF(...uv) / (g[3] * dichte); return f * 3 + weit * 0.6 + (q <= 0.02 ? 2 : Math.abs(Math.log2(q)) * 0.25); }; if (f0 < 0.06) return null;
    const mi = [0, 1, 2].map((z) => (P[v[0] * 3 + z] + P[v[1] * 3 + z] + P[v[2] * 3 + z]) / 3), ecken = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); let best = wert(eig, f0, 0), out = null;
    for (const [c, ts] of inselTris) {
      const ok = ts.filter((t) => { const h = flaeche([I[t], I[t + 1], I[t + 2]]); return h[0] * g[0] + h[1] * g[1] + h[2] * g[2] > -0.2; }); if (!ok.length) continue; let weit = 0; const uv = [];
      for (const p of [mi, ...ecken]) { let b = [1e9], bt = 0; for (const t of ok) { const q = naechst(p, t); if (q[0] < b[0]) { b = q; bt = t; } } weit += Math.sqrt(b[0]) / 4; if (weit > 1.5) break; if (p !== mi) { const [x, y, z] = [uvVon(I[bt]), uvVon(I[bt + 1]), uvVon(I[bt + 2])]; uv.push([0, 1].map((k) => x[k] * (1 - b[1] - b[2]) + y[k] * b[1] + z[k] * b[2])); } }
      if (uv.length < 3 || weit > 1.5) continue; const w = wert(uv, fremd(uv, [c]), weit); if (w < best) { best = w; out = uv; }
    }
    return out;
  };
  for (const [l, ziel, nw, uw, fl] of [[1, 1580, 0.25, 1.5, ['Permissive']], [2, 345, 0.05, 0.4, ['Permissive', 'Prune']]]) {
    let ix, err, best = 1e9; const probe = [];
    for (const [a, b] of [[nw, uw], [nw * 0.3, uw * 0.2], [nw * 2.5, uw], [nw * 2.5, uw * 0.2], [nw * 6, uw * 0.2], [0.01, 0.02], [nw, uw * 4], [nw * 0.3, uw * 10]]) for (const g of [fl, [], ['Prune'], ['Permissive', 'Prune'], ['Permissive', 'Prune', 'Regularize'], ['Permissive', 'Prune', 'RegularizeLight']]) {
      const [x, e] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 5, [a, a, a, b, b], null, ziel * 3, 1, g); if (x.length / 3 > ziel * 1.01) continue; probe.push([x, e, klapp(x), rand(x)]);
    }
    if (!probe.length) throw new Error(m.id + ': keine Vereinfachung im Budget');
    // Wertung: umgeklappte Fläche zuerst, dann Fläche ausserhalb der UV-Inseln, danach der Formfehler (nicht mehr als das 1,6-Fache des kleinsten)
    const em = Math.min(...probe.map((q) => q[1])); for (const [x, e, k, r] of probe) { if (e > em * 1.6) continue; const w = k + (r / s3) * 6 + (e / em) * 0.25; if (w < best) { best = w; ix = x; err = e; } } m['klapp' + l] = +klapp(ix).toFixed(2);
    { // entartete und doppelte Dreiecke (gleiche Ecklagen) entfernen
      const key = new Map(), w = (i) => { const s = P[i * 3] + ',' + P[i * 3 + 1] + ',' + P[i * 3 + 2]; let k = key.get(s); if (k === undefined) key.set(s, k = key.size); return k; }; const seen = new Set(), out = [];
      for (let t = 0; t < ix.length; t += 3) { const a = [w(ix[t]), w(ix[t + 1]), w(ix[t + 2])]; if (a[0] === a[1] || a[1] === a[2] || a[0] === a[2]) continue; const s = a.sort((x, y) => x - y).join(); if (seen.has(s)) continue; seen.add(s); out.push(ix[t], ix[t + 1], ix[t + 2]); }
      ix = new Uint32Array(out);
    }
    const map = new Map(), quelle = [], nor = [], uvs = [], idx = new Uint32Array(ix.length);
    let neu = 0, rest = 0; for (let t = 0; t < ix.length; t += 3) {
      const v = [ix[t], ix[t + 1], ix[t + 2]], g = flaeche(v), um = umlegen(v), w = um ?? v.map(uvVon); if (um) neu++; rest += g[3] * fremd(w, um ? [...inselTris.keys()].filter((c) => w.some(([x, y]) => beleg[Math.min(G - 1, (y * G) | 0) * G + Math.min(G - 1, (x * G) | 0)] === c)) : v.map(find));
      v.forEach((o, k) => { // Ecke, deren Normale unter die Fläche zeigt: eigener Eckpunkt, Normale knapp über die Fläche gehoben
        const d = punkt(g, o), krumm = d < 0.12, s = (krumm ? o + '_' + t : o) + (um ? '|' + um[k].map((z) => z.toFixed(5)) : ''); let q = map.get(s);
        if (q === undefined) { map.set(s, (q = quelle.length)); quelle.push(o); uvs.push(...w[k]); let r = [N[o * 3], N[o * 3 + 1], N[o * 3 + 2]]; if (krumm) { r = r.map((z, j) => (z - d * g[j]) * 0.6 + g[j] * 0.8); const l_ = Math.hypot(...r); r = r.map((z) => z / l_); } nor.push(...r); }
        idx[t + k] = q;
      });
    }
    const p = new Float32Array(quelle.length * 3), n = new Float32Array(nor), u = new Float32Array(uvs); quelle.forEach((o, k) => { p.set(P.subarray(o * 3, o * 3 + 3), k * 3); }); m['rand' + l] = +((100 * rest) / s3).toFixed(1); m['neu' + l] = neu;
    const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf); const q = doc.createPrimitive().setAttribute('POSITION', acc(p, 'VEC3')).setAttribute('NORMAL', acc(n, 'VEC3')).setAttribute('TEXCOORD_0', acc(u, 'VEC2')).setIndices(acc(idx, 'SCALAR')).setMaterial(pr.getMaterial());
    sc.addChild(doc.createNode(`lod${l}`).setMesh(doc.createMesh(`lod${l}`).addPrimitive(q))); m.tris.push(ix.length / 3); m['fehler' + l] = +err.toFixed(4);
  }
  await io.write(`${D}raw/${m.id}.glb`, doc); fs.writeFileSync(D + 'meta/' + f, JSON.stringify(m)); console.log(m.id, m.tris.join('/'), 'Fehler', m.fehler1, m.fehler2, 'umgeklappt m²', m.klapp1, m.klapp2, 'außerhalb UV-Insel %', m.rand1, m.rand2, 'umgelegt', m.neu1, m.neu2);
}
