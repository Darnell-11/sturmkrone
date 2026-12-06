// Block C1 – „Risse“ in der Robe schließen. Befund: das Netz hat dort KEINE Löcher. In der Nahtzone zwischen Oberteil und Rock liegen zwei bis
// drei Stofflagen weniger als 1 mm hintereinander (dazu die Innenwand des doppelwandigen Rocks). Körper-Regler und Posen verschieben die Lagen
// unterschiedlich – die verdeckte Lage sticht dann durch die Außenlage und zeigt ihre beschattete Rückseite: das sieht aus wie ein Riss.
// Dieses Werkzeug entfernt nur die Dreiecke, die vollständig UNTER einer anderen Stofflage liegen (höchstens `gap` dahinter, von außen nie zu sehen).
//  • KEIN Punkt wird verschoben, die Außenlage bleibt Dreieck für Dreieck erhalten: Passform und Silhouette sind unverändert.
//  • Gleiche Attribute, ein Netz, alle Formschlüssel: gleiche Shader-Signatur (0 neue Programme).
// Aufruf (Live-Datei, schon Draco-verdichtet):  node scripts/hero495-seamfix.mjs top_robe_male [--dry]
// Die Pipeline (hero495-draco.mjs, auch aus dem Fit-Studio heraus) ruft `seamFix` für die Teile aus SEAM_FIX selbst auf – ein späterer Export
// aus dem Fit-Studio behält die Korrektur.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Teile mit Naht-Überlagerung: Bereich (Höhe über dem Boden, m) und größter Abstand zur deckenden Lage (m) */
export const SEAM_FIX = {
  top_robe_male: { y0: 0.2, y1: 1.07, gap: 0.02 },
  // Block C2: dazu der innere Hüftring (191 Dreiecke, liegt ganz unter dem Rock und stach an zwei Stellen 1 – 4 mm durch) und vier lose
  // Einzel-Dreiecke (Dezimier-Reste) – siehe `underlayTris`
  top_robe_female: { y0: 0.2, y1: 0.98, gap: 0.02, underlay: { maxTris: 400, covered: 0.95, outside: 0.15, back: 0.004, debris: 3 } },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Dreiecke (Nummern), die vollständig unter einer anderen Lage DESSELBEN zusammenhängenden Stoffteils liegen (Stola und Gürtel sind eigene Teile
 * und zählen nicht als Decke – hinter ihrem Rand darf nichts fehlen). Geprüft wird von den drei Ecken (leicht zur Mitte gerückt) und der Mitte aus
 * entlang der Flächennormale nach außen.
 */
export function coveredTris(P, I, cfg, log = () => {}, N = null) {
  const n = P.length / 3, nt = I.length / 3;
  const key = new Map(), w = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    if (!key.has(k)) key.set(k, i);
    w[i] = key.get(k);
  }
  // zusammenhängende Teile
  const par = new Int32Array(n).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < nt; t++) { const a = find(w[I[t * 3]]); par[find(w[I[t * 3 + 1]])] = a; par[find(w[I[t * 3 + 2]])] = a; }
  // Mitte des Gewands je Höhe (2-cm-Scheiben, über 14 cm gemittelt): „außen“ = waagrecht von dort weg
  const SL = 0.02, slab = new Map();
  for (let i = 0; i < n; i++) { const s = Math.floor(P[i * 3 + 1] / SL); const e = slab.get(s) ?? [0, 0, 0]; e[0] += P[i * 3]; e[1] += P[i * 3 + 2]; e[2]++; slab.set(s, e); }
  const radial = (p) => {
    let x = 0, z = 0, c = 0; const s0 = Math.floor(p[1] / SL);
    for (let s = s0 - 3; s <= s0 + 3; s++) { const e = slab.get(s); if (e) { x += e[0]; z += e[1]; c += e[2]; } }
    const dx = p[0] - (c ? x / c : 0), dz = p[2] - (c ? z / c : 0), l = Math.hypot(dx, dz) || 1;
    return [dx / l, 0, dz / l];
  };
  const tri = [], G = 0.03, grid = new Map();
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    if (w[a] === w[b] || w[b] === w[c] || w[a] === w[c]) continue;
    const pa = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], pb = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], pc = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]];
    const y0 = Math.min(pa[1], pb[1], pc[1]), y1 = Math.max(pa[1], pb[1], pc[1]);
    if (y1 < cfg.y0 - 0.06 || y0 > cfg.y1 + 0.06) continue;
    const id = tri.length;
    tri.push({ t, a, b, c, pa, pb, pc, comp: find(w[a]), y0, y1 });
    for (let s = Math.floor((y0 - 0.025) / G); s <= Math.floor((y1 + 0.025) / G); s++) { const l = grid.get(s) ?? []; l.push(id); grid.set(s, l); }
  }
  /** Abstand zur nächsten Fläche desselben Teils in Richtung d (ohne Nachbarn von T), Infinity = frei */
  const cover = (o0, d, T, back = 0) => {
    // `back`: Start so weit hinter dem Punkt (Innenwände, die fast deckungsgleich mit der Außenlage liegen, gelten auch als verdeckt)
    const o = back ? [o0[0] - d[0] * back, o0[1] - d[1] * back, o0[2] - d[2] * back] : o0;
    let best = Infinity;
    for (const id of grid.get(Math.floor(o[1] / G)) ?? []) {
      const X = tri[id];
      if (X === T || X.comp !== T.comp) continue;
      if (w[X.a] === w[T.a] || w[X.a] === w[T.b] || w[X.a] === w[T.c] || w[X.b] === w[T.a] || w[X.b] === w[T.b] || w[X.b] === w[T.c] || w[X.c] === w[T.a] || w[X.c] === w[T.b] || w[X.c] === w[T.c]) continue;
      const e1 = sub(X.pb, X.pa), e2 = sub(X.pc, X.pa), pv = cross(d, e2), det = dot(e1, pv);
      if (Math.abs(det) < 1e-13) continue;
      const inv = 1 / det, tv = sub(o, X.pa), u = dot(tv, pv) * inv;
      if (u < -1e-4 || u > 1.0001) continue;
      const q = cross(tv, e1), v = dot(d, q) * inv;
      if (v < -1e-4 || u + v > 1.0001) continue;
      const tt = dot(e2, q) * inv;
      if (tt > -1e-5 && tt < best) best = Math.max(tt, 0);
    }
    return Math.max(0, best - back);
  };
  const drop = [];
  for (const T of tri) {
    if (T.y0 < cfg.y0 || T.y1 > cfg.y1) continue;
    let fn = cross(sub(T.pb, T.pa), sub(T.pc, T.pa));
    const fl = Math.hypot(fn[0], fn[1], fn[2]);
    if (fl < 1e-12) continue;
    fn = [fn[0] / fl, fn[1] / fl, fn[2] / fl];
    const cen = [(T.pa[0] + T.pb[0] + T.pc[0]) / 3, (T.pa[1] + T.pb[1] + T.pc[1]) / 3, (T.pa[2] + T.pb[2] + T.pc[2]) / 3];
    const k = dot(fn, radial(cen));
    // Saumlippen und alles, was weder nach außen noch nach innen schaut, bleibt
    if (Math.abs(k) < 0.25) continue;
    const d = k > 0 ? fn : [-fn[0], -fn[1], -fn[2]];
    // Innenwand (Eckpunkt-Normalen zeigen zum Körper)? Dann zählt auch eine Außenlage, die bis 3 mm „dahinter“ liegt (deckungsgleiche Lagen)
    let inward = false;
    if (N) {
      const vn = [N[T.a * 3] + N[T.b * 3] + N[T.c * 3], 0, N[T.a * 3 + 2] + N[T.b * 3 + 2] + N[T.c * 3 + 2]];
      const rd = radial(cen);
      inward = vn[0] * rd[0] + vn[2] * rd[2] < -0.75;
    }
    const back = inward ? 0.003 : 0;
    let mc = cover(cen, d, T, back);
    // Innenwand, deren Mitte höchstens 6 mm unter der Außenlage liegt: fällt auch dann weg, wenn eine Ecke über den Rand der Decke ragt
    // (ausgefranste Ränder der Innenwand in der Nahtzone flimmerten sonst weiter durch)
    if (inward && mc <= 0.006) { if (cfg.probe) cfg.probe(T.t, cen, mc, k); drop.push(T.t); continue; }
    for (const p of [T.pa, T.pb, T.pc]) {
      if (mc > cfg.gap) break;
      mc = Math.max(mc, cover([p[0] + (cen[0] - p[0]) * 0.08, p[1] + (cen[1] - p[1]) * 0.08, p[2] + (cen[2] - p[2]) * 0.08], d, T, back));
    }
    if (cfg.probe) cfg.probe(T.t, cen, mc, k);
    if (mc <= cfg.gap) drop.push(T.t);
  }
  log(`Dreiecke ${nt}, im Bereich ${tri.length}, vollständig verdeckt (≤ ${(cfg.gap * 1000).toFixed(1)} mm unter einer anderen Lage desselben Teils): ${drop.length}`);
  return drop;
}

/**
 * Block C2 – ganze Unterlagen: kleine zusammenhängende Stoffteile (höchstens `maxTris` Dreiecke), die fast vollständig UNTER einem anderen Teil
 * liegen (Anteil `covered` der Fläche hat waagrecht nach außen eine Decke) und nur mit einem kleinen Rest (`outside`, bis `back` Meter) durch
 * die Decke stechen: Reste einer Innenlage, die an Körper-Reglern und in Posen als kurze dunkle Spalten durchscheinen. Dazu lose Reste mit
 * höchstens `debris` Dreiecken. Teile, die außen aufliegen (Gürtelende, Stola), bleiben. Liefert die Dreiecks-Nummern.
 */
export function underlayTris(P, I, u, log = () => {}) {
  const n = P.length / 3, nt = I.length / 3;
  const key = new Map(), w = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    if (!key.has(k)) key.set(k, i);
    w[i] = key.get(k);
  }
  const par = new Int32Array(n).map((_, i) => i);
  const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let t = 0; t < nt; t++) { const a = find(w[I[t * 3]]); par[find(w[I[t * 3 + 1]])] = a; par[find(w[I[t * 3 + 2]])] = a; }
  const comp = new Int32Array(nt), size = new Map();
  for (let t = 0; t < nt; t++) { comp[t] = find(w[I[t * 3]]); size.set(comp[t], (size.get(comp[t]) ?? 0) + 1); }
  const V = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  // nächste Fläche eines ANDEREN Teils in Richtung d
  const ray = (o, d, own) => {
    let best = Infinity;
    for (let t = 0; t < nt; t++) {
      if (comp[t] === own) continue;
      const pa = V(I[t * 3]), e1 = sub(V(I[t * 3 + 1]), pa), e2 = sub(V(I[t * 3 + 2]), pa), pv = cross(d, e2), det = dot(e1, pv);
      if (Math.abs(det) < 1e-13) continue;
      const inv = 1 / det, tv = sub(o, pa), uu = dot(tv, pv) * inv;
      if (uu < -1e-4 || uu > 1.0001) continue;
      const q = cross(tv, e1), v = dot(d, q) * inv;
      if (v < -1e-4 || uu + v > 1.0001) continue;
      const tt = dot(e2, q) * inv;
      if (tt > 0 && tt < best) best = tt;
    }
    return best;
  };
  const drop = [];
  for (const [c, sz] of size) {
    if (sz > u.maxTris) continue;
    const mine = [];
    for (let t = 0; t < nt; t++) if (comp[t] === c) mine.push(t);
    if (sz <= (u.debris ?? 0)) { drop.push(...mine); log(`loser Rest mit ${sz} Dreieck(en) entfernt`); continue; }
    let area = 0, cov = 0, out = 0;
    for (const t of mine) {
      const pa = V(I[t * 3]), pb = V(I[t * 3 + 1]), pc = V(I[t * 3 + 2]);
      const cen = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
      const fn = cross(sub(pb, pa), sub(pc, pa)), ar = Math.hypot(fn[0], fn[1], fn[2]) / 2;
      const rl = Math.hypot(cen[0], cen[2]) || 1, d = [cen[0] / rl, 0, cen[2] / rl];
      const h = ray([cen[0] - d[0] * u.back, cen[1], cen[2] - d[2] * u.back], d, c);
      area += ar;
      if (h < Infinity) { cov += ar; if (h < u.back) out += ar; }
    }
    if (area > 0 && cov / area >= u.covered && out / area <= u.outside) {
      drop.push(...mine);
      log(`Unterlage mit ${sz} Dreiecken entfernt (verdeckt ${(100 * cov / area).toFixed(0)} %, davon durchstechend ${(100 * out / area).toFixed(0)} %)`);
    }
  }
  return drop;
}

/**
 * Dreiecke, deren Umlaufsinn gegen ihre eigenen Eckpunkt-Normalen läuft (Meshy-/Dezimier-Fehler): bei beidseitigem Material dreht der Shader
 * dort die Normale um – die Fläche wird wie von hinten beleuchtet und steht als dunkler Fleck im hellen Stoff. Liefert ihre Nummern.
 */
export function flippedTris(P, N, I) {
  const out = [];
  for (let t = 0; t < I.length / 3; t++) {
    const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2];
    const fn = cross([P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]]);
    const vn = [N[a * 3] + N[b * 3] + N[c * 3], N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]];
    const fl = Math.hypot(fn[0], fn[1], fn[2]), vl = Math.hypot(vn[0], vn[1], vn[2]);
    if (fl < 1e-12 || vl < 1e-6) continue;
    if (dot(fn, vn) / (fl * vl) < -0.2) out.push(t);
  }
  return out;
}

/**
 * Scheinrisse eines gltf-transform-Dokuments beheben (vor der Draco-Verdichtung): (1) verdeckte Lagen entfernen, (2) verdrehte Dreiecke der
 * sichtbaren Lage richtig herum drehen (nur die Reihenfolge der drei Ecken – kein Punkt bewegt sich). Liefert { drop, flip }.
 */
export function seamFix(doc, cfg, { log = () => {}, dry = false } = {}) {
  const prim = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).sort((a, b) => b.getAttribute('POSITION').getCount() - a.getAttribute('POSITION').getCount())[0];
  const P = prim.getAttribute('POSITION').getArray(), N = prim.getAttribute('NORMAL').getArray(), idx = prim.getIndices(), I = idx.getArray();
  const drop = new Set(coveredTris(P, I, cfg, log, N));
  if (cfg.underlay) for (const t of underlayTris(P, I, cfg.underlay, log)) drop.add(t);
  const flip = new Set(flippedTris(P, N, I).filter((t) => !drop.has(t)));
  log(`gegen die eigenen Normalen gedreht (sichtbare Lage): ${flip.size}`);
  if (dry || (!drop.size && !flip.size)) return { drop: drop.size, flip: flip.size };
  const out = new I.constructor(I.length - drop.size * 3);
  let k = 0;
  for (let t = 0; t < I.length / 3; t++) {
    if (drop.has(t)) continue;
    const f = flip.has(t);
    out[k++] = I[t * 3]; out[k++] = I[t * 3 + (f ? 2 : 1)]; out[k++] = I[t * 3 + (f ? 1 : 2)];
  }
  idx.setArray(out);
  return { drop: drop.size, flip: flip.size };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Aufruf für schon verdichtete Live-Dateien
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { draco } = await import('@gltf-transform/functions');
  const draco3d = (await import('draco3dgltf')).default;
  const DIR = process.env.HERO495_WEAR_DIR || new URL('../public/assets/characters/hero495/wear/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const args = process.argv.slice(2), dry = args.includes('--dry');
  const gapArg = args.find((a) => a.startsWith('--gap='));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
  for (const file of args.filter((a) => !a.startsWith('--'))) {
    const cfg = SEAM_FIX[file];
    if (!cfg) { console.error('kein Eintrag in SEAM_FIX:', file); process.exitCode = 1; continue; }
    const p = join(DIR, file + '.glb');
    const doc = await io.read(p);
    const k = seamFix(doc, gapArg ? { ...cfg, gap: +gapArg.slice(6) } : cfg, { log: (s) => console.log(file, s), dry });
    if (!dry && (k.drop || k.flip)) {
      await doc.transform(draco({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
      await io.write(p, doc);
      console.log(file, 'geschrieben');
    }
  }
}
