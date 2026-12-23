// Achterdeck der Editor-Bühne: vorhandene Schiffs-Modelle + eigene Bauteile (Handlauf, Pfosten, Wanten, Tuch, Spiegel) auf EINEN Kartensatz.
// Ausgabe public/assets/gear600/stage/: deck.glb (ein Netz je Stück), deck_{col,nrm,orm}.webp (4 × 4 Kacheln), compass_{col,nrm,orm}.webp, shade.webp
// Metall und Rauheit je Rolle stehen in der ORM-Karte, darum reicht im Spiel ein Material. Aufruf: node tools/gear600/stage.mjs
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';
import { DECK, DECK_PIECES, lanternSpots, railAt, railSegments } from '../../src/gear600/deckLayout.ts';
import { CABIN_MIRROR, mirrorFrameGeos, mirrorGlassGeo } from '../../src/gear600/cabinMirror.ts';

const OUT = 'public/assets/gear600/stage/', PROPS = 'public/assets/ships/props/', KIT = 'public/assets/ships/kit/kit_ultra.glb';
mkdirSync(OUT, { recursive: true });
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
const G = 4, TC = 512, TO = 256, PAD = 6 / 512;
/** Rauheit [Faktor, Untergrenze] und Metall je Rolle (wie MODULE_PBR) */
const ROLE = { pm_wood: [1.0, 0.5, 0], pm_iron: [0.95, 0.42, 0.85], pm_gold: [0.8, 0.26, 0.94], pm_glass: [0.5, 0.2, 0] };
/** Farbabstimmung: Holz der Module ist grau – edles Mahagoni bzw. Eiche aus der Helligkeit [dunkel, hell, Anteil] */
const MAHAGONI = [[0x1c, 0x0d, 0x08], [0xa0, 0x5c, 0x34], 0.92], EICHE = [[0x22, 0x16, 0x0d], [0xb8, 0x8a, 0x58], 0.8];
const TILES = [
  { n: 'balustrade', f: 'kit_balustrade_ornate_high', grade: MAHAGONI }, { n: 'barrels', f: 'kit_cargo_barrels_chest_high', grade: EICHE }, { n: 'coil', f: 'kit_rope_coil_rigging_high' }, { n: 'lantern', f: 'lantern_stern_pedestal_high' },
  { n: 'globe', f: 'prop_standing_globe_astrolabe_high' }, { n: 'spyglass', f: 'kit_spyglass_pedestal_high' }, { n: 'filigree', f: 'kit_gold_filigree_trim_t5_high' }, { n: 'crest', f: 'prop_stern_gold_crest_t5_high' },
  { n: 'wood', px: 'wood' }, { n: 'rope', px: 'rope' }, { n: 'brass', px: 'brass' }, { n: 'flagA', px: 'flagA' }, { n: 'canvas', px: 'canvas' }, { n: 'dark', px: 'dark' }, { n: 'free1', px: 'dark' }, { n: 'flagB', px: 'flagB' },
];
const tileOf = Object.fromEntries(TILES.map((t, i) => [t.n, i]));
const mapUv = (t, u, v) => { const i = tileOf[t], f = (x) => PAD + Math.min(1, Math.max(0, x)) * (1 - 2 * PAD); return [((i % G) + f(u)) / G, (Math.floor(i / G) + f(v)) / G]; };

// ---------- Kacheln
const col = Buffer.alloc((G * TC) ** 2 * 3), nrm = Buffer.alloc((G * TO) ** 2 * 3), orm = Buffer.alloc((G * TO) ** 2 * 3);
const rawOf = async (img, w, h = w) => (await sharp(img).removeAlpha().toColourspace('srgb').resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer());
const inner = (s) => Math.round(s * (1 - 2 * PAD));
/** Kachel mit Rand (Randpunkte nach außen verlängert) einsetzen */
function put(dst, S, i, src, w) {
  const p = Math.round((S - w) / 2), ox = (i % G) * S, oy = Math.floor(i / G) * S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const sx = Math.min(w - 1, Math.max(0, x - p)), sy = Math.min(w - 1, Math.max(0, y - p));
    for (let c = 0; c < 3; c++) dst[((oy + y) * G * S + ox + x) * 3 + c] = src[(sy * w + sx) * 3 + c];
  }
}
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const flat = (w) => { const b = Buffer.alloc(w * w * 3); for (let k = 0; k < w * w; k++) { b[k * 3] = 128; b[k * 3 + 1] = 128; b[k * 3 + 2] = 255; } return b; };
const kit = await io.read(KIT), kt = (n) => Buffer.from(kit.getRoot().listTextures().find((t) => t.getName() === n).getImage());
const trim = { c: kt('gm_trim_albedo'), n: kt('gm_trim_normal'), o: kt('gm_trim_orm') };
/** Ausschnitt des Schiffs-Trims (Anteile der Kantenlänge) */
const crop = async (which, x, y, w, h, s) => { const m = await sharp(trim[which]).metadata(), S = m.width; return rawOf(await sharp(trim[which]).extract({ left: Math.round(x * S), top: Math.round(y * S), width: Math.round(w * S), height: Math.round(h * S) }).png().toBuffer(), s); };
const grade = (b, [lo, hi, k]) => { let m = 0; for (let i = 0; i < b.length; i += 3) m += b[i] * 0.3 + b[i + 1] * 0.59 + b[i + 2] * 0.11; m /= b.length / 3; for (let i = 0; i < b.length; i += 3) { const l = b[i] * 0.3 + b[i + 1] * 0.59 + b[i + 2] * 0.11, t = Math.min(1, Math.max(0, 0.45 + (l - m) / 150)); for (let c = 0; c < 3; c++) b[i + c] = Math.round(b[i + c] * (1 - k) + (lo[c] + (hi[c] - lo[c]) * t) * k); } return b; };
const crown = await sharp('public/sturmkrone_crown.webp').resize(600, 600, { fit: 'inside' }).png().toBuffer(), cm = await sharp(crown).metadata();
/** Heckflagge 1024 × 512 (Mast links): nachtblaues Tuch, goldene Borte, Sturmkrone als Golddruck */
const flagArt = async () => {
  const W = 1024, H = 512, svg = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg"><rect width="${W}" height="${H}" fill="#14213f"/><rect width="${W}" height="${H * 0.2}" y="${H * 0.8}" fill="#5e1418"/><rect width="${W}" height="7" y="${H * 0.8 - 4}" fill="#b98e3e"/><rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="#b98e3e" stroke-width="9"/><rect x="32" y="32" width="${W - 64}" height="${H - 64}" fill="none" stroke="#8a6628" stroke-width="3"/></svg>`;
  const k = await sharp(crown).resize({ height: 270 }).png().toBuffer(), km = await sharp(k).metadata();
  return sharp(Buffer.from(svg)).composite([{ input: k, left: Math.round(W * 0.47 - km.width / 2), top: 88 }]).modulate({ saturation: 0.86 }).removeAlpha().raw().toBuffer();
};
const flag = await flagArt();
const weave = (b, w, k, per) => { for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const t = 1 + k * (((x + y) % per < per / 2 ? 0.5 : -0.5) + (rnd() - 0.5)); for (let c = 0; c < 3; c++) b[(y * w + x) * 3 + c] = Math.min(255, Math.round(b[(y * w + x) * 3 + c] * t)); } return b; };
const props = {};
for (const [i, t] of TILES.entries()) {
  const wc = inner(TC), wo = inner(TO); let c, n, o;
  if (t.f) {
    const d = await io.read(PROPS + t.f + '.glb'), geos = [];
    d.getRoot().listNodes().forEach((nd) => { const me = nd.getMesh(); if (!me) return; const M = new T.Matrix4().fromArray(nd.getWorldMatrix()); for (const p of me.listPrimitives()) {
      const g = new T.BufferGeometry(); for (const [a, k] of [['POSITION', 'position'], ['NORMAL', 'normal'], ['TEXCOORD_0', 'uv']]) { const A = p.getAttribute(a); if (!A) continue; const s = A.getElementSize(), arr = new Float32Array(A.getCount() * s), e = []; for (let j = 0; j < A.getCount(); j++) { A.getElement(j, e); arr.set(e.slice(0, s), j * s); } g.setAttribute(k, new T.BufferAttribute(arr, s)); }
      g.setIndex(Array.from(p.getIndices().getArray())); if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); g.applyMatrix4(M); geos.push({ g, role: p.getMaterial().getName(), rough: p.getMaterial().getRoughnessFactor() }); if (!c && p.getMaterial().getBaseColorTexture()) c = p.getMaterial(); } });
    const mat = c; c = await rawOf(Buffer.from(mat.getBaseColorTexture().getImage()), wc); n = await rawOf(Buffer.from(mat.getNormalTexture().getImage()), wo); const src = await rawOf(Buffer.from(mat.getMetallicRoughnessTexture().getImage()), wo); o = Buffer.alloc(wo * wo * 3);
    // Rolle je Bildpunkt: Dreiecke in die Kachel gerastert (1 Punkt Rand)
    const role = new Int8Array(wo * wo).fill(-1), RN = Object.keys(ROLE);
    for (const { g, role: r } of geos) { const uv = g.attributes.uv, ix = g.index.array, R = RN.indexOf(r); for (let k = 0; k < ix.length; k += 3) { const P = [0, 1, 2].map((j) => [uv.getX(ix[k + j]) * wo, uv.getY(ix[k + j]) * wo]); const x0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[0])) - 1)), x1 = Math.min(wo - 1, Math.ceil(Math.max(...P.map((p) => p[0])) + 1)), y0 = Math.max(0, Math.floor(Math.min(...P.map((p) => p[1])) - 1)), y1 = Math.min(wo - 1, Math.ceil(Math.max(...P.map((p) => p[1])) + 1));
      const ar = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); if (Math.abs(ar) < 1e-9) continue; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { let ok = true; for (let j = 0; j < 3 && ok; j++) { const A = P[j], B = P[(j + 1) % 3], e = ((B[0] - A[0]) * (y + 0.5 - A[1]) - (B[1] - A[1]) * (x + 0.5 - A[0])) * Math.sign(ar); if (e < -0.8 * Math.hypot(B[0] - A[0], B[1] - A[1])) ok = false; } if (ok) role[y * wo + x] = R; } } }
    for (let k = 0; k < wo * wo; k++) { const [rk, rm, me] = ROLE[RN[role[k] < 0 ? 0 : role[k]]]; o[k * 3] = src[k * 3]; o[k * 3 + 1] = Math.round(255 * Math.min(1, Math.max(rm, (src[k * 3 + 1] / 255) * rk))); o[k * 3 + 2] = Math.round(255 * me); }
    if (t.grade) grade(c, t.grade);
    props[t.n] = geos;
  } else if (t.px === 'wood') { c = grade(await crop('c', 0, 0.235, 0.25, 0.155, wc), [[0x20, 0x0f, 0x09], [0x9a, 0x58, 0x32], 0.95]); n = await crop('n', 0, 0.235, 0.25, 0.155, wo); o = Buffer.alloc(wo * wo * 3); for (let k = 0; k < wo * wo; k++) { o[k * 3] = 255; o[k * 3 + 1] = 128 + Math.round(rnd() * 14); o[k * 3 + 2] = 0; } }
  else if (t.px === 'rope') { c = await crop('c', 0, 0.535, 0.125, 0.044, wc); n = await crop('n', 0, 0.535, 0.125, 0.044, wo); for (let k = 0; k < c.length; k++) c[k] = Math.round(c[k] * 0.62); o = Buffer.alloc(wo * wo * 3); for (let k = 0; k < wo * wo; k++) { o[k * 3] = 255; o[k * 3 + 1] = 225; o[k * 3 + 2] = 0; } }
  else if (t.px === 'brass') { c = Buffer.alloc(wc * wc * 3); for (let y = 0; y < wc; y++) for (let x = 0; x < wc; x++) { const s = 0.86 + 0.14 * rnd() * (0.5 + 0.5 * Math.sin(y * 0.9)); [0xd2, 0xa2, 0x4e].forEach((v, j) => (c[(y * wc + x) * 3 + j] = Math.round(v * s))); } c = await sharp(c, { raw: { width: wc, height: wc, channels: 3 } }).blur(1.2).raw().toBuffer(); n = flat(wo); o = Buffer.alloc(wo * wo * 3); for (let k = 0; k < wo * wo; k++) { o[k * 3] = 255; o[k * 3 + 1] = 82 + Math.round(rnd() * 22); o[k * 3 + 2] = 240; } }
  else {
    if (t.px === 'dark') c = grade(await crop('c', 0, 0.235, 0.25, 0.155, wc), [[0x0c, 0x09, 0x08], [0x3a, 0x2a, 0x20], 1]);
    else if (t.px === 'canvas') { c = Buffer.alloc(wc * wc * 3); for (let y = 0; y < wc; y++) for (let x = 0; x < wc; x++) { const s = (x % 125 < 3 ? 0.78 : 1) * (0.94 + 0.06 * Math.sin(x * 0.02 + y * 0.013)); [0xc9, 0xb8, 0x97].forEach((v, j) => (c[(y * wc + x) * 3 + j] = Math.round(v * s))); } weave(c, wc, 0.1, 4); }
    else c = weave(await rawOf(await sharp(flag, { raw: { width: 1024, height: 512, channels: 3 } }).extract({ left: t.px === 'flagA' ? 0 : 512, top: 0, width: 512, height: 512 }).png().toBuffer(), wc), wc, 0.1, 4);
    n = flat(wo); o = Buffer.alloc(wo * wo * 3); for (let k = 0; k < wo * wo; k++) { o[k * 3] = 255; o[k * 3 + 1] = t.px === 'dark' ? 160 : 226; o[k * 3 + 2] = 0; }
  }
  put(col, TC, i, c, wc); put(nrm, TO, i, n, wo); put(orm, TO, i, o, wo);
}
const save = (b, s, f, q) => sharp(b, { raw: { width: s, height: s, channels: 3 } }).webp({ quality: q, smartSubsample: true, effort: 6 }).toFile(OUT + f);
await save(col, G * TC, 'deck_col.webp', 86); await save(nrm, G * TO, 'deck_nrm.webp', 92); await save(orm, G * TO, 'deck_orm.webp', 88);

// ---------- Bauteile
const clean = (g) => { const o = g.index ? g : g.clone(); for (const k of Object.keys(o.attributes)) if (!['position', 'normal', 'uv'].includes(k)) o.deleteAttribute(k); if (!o.index) o.setIndex([...Array(o.attributes.position.count).keys()]); o.morphAttributes = {}; return o; };
/** Kachel zuweisen: `su`/`sv` strecken die vorhandenen UV, alles bleibt in der Kachel */
const tile = (g, t, su = 1, sv = 1) => { const o = clean(g), uv = o.attributes.uv; for (let i = 0; i < uv.count; i++) { const [u, v] = mapUv(t, uv.getX(i) * su, uv.getY(i) * sv); uv.setXY(i, u, v); } return o; };
const at = (g, x, y, z, ry = 0, s = 1) => g.clone().applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ry), new T.Vector3(s, s, s)));
const propGeo = (n, roles) => mergeGeometries(props[n].filter((p) => !roles || roles(p.role)).map((p) => tile(p.g, n)));
/** Quader mit gebrochenen Kanten: Holz in Kachelstücken */
const block = (w, h, d, t = 'wood') => tile(new T.BoxGeometry(w, h, d), t, Math.min(1, Math.max(w, d) / 0.7), Math.min(1, h / 0.7));
const lathe = (pts, n, t) => { const g = new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), n); g.computeVertexNormals(); return tile(g, t, 0.6, 1); };
/** Querschnitt entlang einer Bahn ziehen: Punkte { x, z, nx, nz } (n = nach außen), Profil [[aus, hoch], …] geschlossen */
function sweep(path, prof, t, per = 0.7) {
  const parts = []; let len = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), P = [], N = [], U = [], X = [];
    const u0 = (len % per) / per, u1 = Math.min(1, u0 + L / per); len += L;
    prof.forEach((p, k) => { const q = prof[(k + 1) % prof.length], ex = q[0] - p[0], ey = q[1] - p[1], el = Math.hypot(ex, ey), no = ey / el, ny = -ex / el, o = P.length / 3;
      for (const [s, uu] of [[a, u0], [b, u1]]) for (const [pp, vv] of [[p, k / prof.length], [q, (k + 1) / prof.length]]) { P.push(s.x + s.nx * pp[0], pp[1], s.z + s.nz * pp[0]); N.push(s.nx * no, ny, s.nz * no); U.push(uu, vv); }
      X.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(X); parts.push(tile(g, t));
  }
  return mergeGeometries(parts);
}
const rail = (() => { const p = [], n = DECK.n * 6; for (let i = -n; i <= n; i++) { const a = (i / 6) * DECK.seg, q = railAt(a); p.push({ x: q.x, z: q.z, nx: Math.sin(a), nz: -Math.cos(a) }); } const e = p[p.length - 1], side = (s) => [0, 1.5, 3, 4.5, 6].map((d) => ({ x: s * e.x, z: e.z + 0.02 + d, nx: s, nz: 0 })); return { arc: p, l: side(-1), r: side(1) }; })();
const R0 = DECK.rail, C = DECK.cap;
// Handlauf: profilierte Mahagoni-Leiste mit Messing-Linie, darunter Fußleiste (Wassergang)
const capProf = [[-0.12, R0 + 0.012], [-0.105, R0 - 0.01], [0.105, R0 - 0.01], [0.12, R0 + 0.012], [0.12, R0 + C - 0.022], [0.09, R0 + C], [-0.09, R0 + C], [-0.12, R0 + C - 0.022]].reverse();
const lineProf = [[-0.124, R0 + 0.026], [-0.116, R0 + 0.026], [-0.116, R0 + 0.04], [-0.124, R0 + 0.04]].reverse(), footProf = [[-0.14, 0], [0.14, 0], [0.14, 0.05], [0.1, 0.085], [-0.1, 0.085], [-0.14, 0.05]].reverse();
const fix = [];
for (const p of [rail.arc, rail.l, rail.r]) fix.push(sweep(p, capProf, 'wood'), sweep(p, lineProf, 'brass'), sweep(p, footProf, 'wood'));
// Pfosten: gefast, mit Messingkappe und Goldzierde zur Bühne hin
const post = mergeGeometries([block(0.2, R0 + C + 0.03, 0.2).translate(0, (R0 + C + 0.03) / 2, 0), block(0.26, 0.045, 0.26).translate(0, R0 + C + 0.05, 0), block(0.25, 0.12, 0.25).translate(0, 0.06, 0), tile(new T.BoxGeometry(0.212, 0.016, 0.212), 'brass').translate(0, R0 - 0.09, 0), tile(new T.BoxGeometry(0.212, 0.016, 0.212), 'brass').translate(0, 0.17, 0)]);
const cutF = propGeo('filigree').scale(1, 1, 1);
for (const i of DECK.posts) { const p = railAt(i * DECK.seg); fix.push(at(post, p.x, 0, p.z, p.ry)); }
fix.push(at(propGeo('crest').scale(0.4, 0.4, 0.6), railAt(0, -0.1).x, 0.56, railAt(0, -0.105).z, 0));
void cutF;
// Seil als Kette kurzer Zylinder (Tau-Kachel wiederholt sich je Stück)
const ropeBetween = (a, b, r, seg = 0.45, n = 6, t = 'rope') => { const A = new T.Vector3(...a), B = new T.Vector3(...b), L = A.distanceTo(B), k = Math.max(1, Math.round(L / seg)), dir = B.clone().sub(A).normalize(), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir), out = []; for (let i = 0; i < k; i++) { const g = new T.CylinderGeometry(r, r, L / k * 1.01, n, 1, true); const uv = g.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getY(j), uv.getX(j)); out.push(tile(g, t).applyQuaternion(q).translate(...A.clone().lerp(B, (i + 0.5) / k).toArray())); } return mergeGeometries(out); };
// Wanten: von den Rüsteisen außenbords schräg nach oben, Jungfern mit Taljereep, Webeleinen
const top = new T.Vector3(-3.9, 7.4, -2.75), feet = [-0.75, -1.08, -1.41, -1.74].map((i) => { const p = railAt(i * DECK.seg, 0.24); return new T.Vector3(p.x, 0.62, p.z); });
const on = (f, y) => f.clone().lerp(top, (y - f.y) / (top.y - f.y));
for (const f of feet) {
  const l = on(f, 1.16), u = on(f, 1.5), eye = tile(new T.SphereGeometry(0.075, 12, 8), 'dark', 0.8, 0.8).scale(1, 1, 0.5);
  fix.push(eye.clone().translate(...l.toArray()), eye.clone().translate(...u.toArray()), ropeBetween(f.toArray(), l.toArray(), 0.02, 0.5, 6, 'dark'), ropeBetween(u.toArray(), on(f, 6.6).toArray(), 0.02));
  for (const d of [-0.035, 0, 0.035]) fix.push(ropeBetween([l.x + d, l.y + 0.03, l.z + 0.03], [u.x + d, u.y - 0.03, u.z + 0.03], 0.008, 0.4, 5));
}
for (let y = 1.82; y < 6; y += 0.38) { const P = feet.map((f) => on(f, y)); for (let i = 0; i < 3; i++) { const m = P[i].clone().lerp(P[i + 1], 0.5); m.y -= 0.018; fix.push(ropeBetween(P[i].toArray(), m.toArray(), 0.0095, 0.4, 5), ropeBetween(m.toArray(), P[i + 1].toArray(), 0.0095, 0.4, 5)); } }
// aufgeschossenes Tau am Handlauf (Belegnagel links der Mitte)
for (const i of [-0.42, 0.6, 1.5]) { const p = railAt(i * DECK.seg, -0.15), loops = []; for (let k = 0; k < 4; k++) { const w = 0.055 + 0.012 * k, h = 0.2 + 0.018 * k; let prev = null; for (let j = 0; j <= 14; j++) { const a = (j / 14) * Math.PI * 2, q = [Math.sin(a) * w, 0.79 - h + Math.cos(a) * h, 0.012 * k]; if (prev) loops.push(ropeBetween(prev, q, 0.0095, 0.4, 5)); prev = q; } } loops.push(tile(new T.CylinderGeometry(0.013, 0.02, 0.3, 8), 'brass').translate(0, 0.82, -0.01)); fix.push(at(mergeGeometries(loops), p.x, 0, p.z, p.ry)); }
// Flaggenstock mit Goldknauf
const sp = railAt(DECK.staff.at * DECK.seg, 0.03), dirS = new T.Vector3(Math.sin(DECK.staff.at * DECK.seg) * Math.sin(DECK.staff.rake), Math.cos(DECK.staff.rake), -Math.cos(DECK.staff.at * DECK.seg) * Math.sin(DECK.staff.rake)), s0 = new T.Vector3(sp.x, 0.62, sp.z), qS = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dirS);
const stick = mergeGeometries([tile(new T.CylinderGeometry(0.02, 0.032, DECK.staff.len, 10, 4), 'wood').translate(0, DECK.staff.len / 2, 0), tile(new T.SphereGeometry(0.05, 14, 10), 'brass').translate(0, DECK.staff.len + 0.03, 0), tile(new T.TorusGeometry(0.036, 0.014, 6, 16).rotateX(Math.PI / 2), 'brass').translate(0, 0.42, 0)]).applyQuaternion(qS).translate(...s0.toArray());
fix.push(stick);

/** Tuch als Masse-Feder-Netz (Verlet) fallen lassen: natürliche Falten ohne Handarbeit */
function drape({ w, h, nx, ny, pin, wind, steps, start, hold = () => null }) {
  const N = nx * ny, p = Array.from({ length: N }, (_, k) => start((k % nx) / (nx - 1), Math.floor(k / nx) / (ny - 1))), o = p.map((v) => v.clone()), link = [], id = (i, j) => j * nx + i, a = new T.Vector3();
  const L = (i, j, d) => link.push([i, j, d]);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const dx = w / (nx - 1), dy = h / (ny - 1); if (i + 1 < nx) L(id(i, j), id(i + 1, j), dx); if (j + 1 < ny) L(id(i, j), id(i, j + 1), dy); if (i + 1 < nx && j + 1 < ny) { L(id(i, j), id(i + 1, j + 1), Math.hypot(dx, dy)); L(id(i + 1, j), id(i, j + 1), Math.hypot(dx, dy)); } if (i + 2 < nx) L(id(i, j), id(i + 2, j), dx * 2); if (j + 2 < ny) L(id(i, j), id(i, j + 2), dy * 2); }
  const fixed = p.map((v, k) => (pin((k % nx) / (nx - 1), Math.floor(k / nx) / (ny - 1)) ? v.clone() : null));
  for (let s = 0; s < steps; s++) {
    const t = s / steps;
    for (let k = 0; k < N; k++) { if (fixed[k]) continue; const v = p[k], q = o[k]; a.copy(v).sub(q).multiplyScalar(0.985); q.copy(v); v.add(a); v.y -= 9.81 * 0.0001; const W = wind(v, t); v.x += W[0] * 0.0001; v.y += W[1] * 0.0001; v.z += W[2] * 0.0001; }
    for (let it = 0; it < 24; it++) for (const [i, j, d] of link) { const A = p[i], B = p[j]; a.copy(B).sub(A); const l = a.length() || 1e-6, wi = fixed[i] ? 0 : 1, wj = fixed[j] ? 0 : 1, m = wi + wj; if (!m) continue; const stiff = l > d ? 1 : 0.35; a.multiplyScalar(((l - d) / l / m) * stiff); if (wi) A.add(a); if (wj) B.sub(a); }
    for (let k = 0; k < N; k++) hold(p[k]);
  }
  return p;
}
const cloth = (p, nx, ny, uvOf) => { const g = new T.BufferGeometry(), X = []; g.setAttribute('position', new T.Float32BufferAttribute(p.flatMap((v) => v.toArray()), 3)); for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i; X.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); } g.setIndex(X); g.computeVertexNormals(); return uvOf(g); };
// Heckflagge: am Stock angeschlagen, hängt in Falten, ein Hauch Wind trägt sie nach rechts
const FW = 1.42, FH = 0.94, FX = 57, FY = 39, hoist = (v) => s0.clone().addScaledVector(dirS, DECK.staff.len - 0.05 - v * FH);
const fp = drape({ w: FW, h: FH, nx: FX, ny: FY, steps: 1500, pin: (u) => u === 0, start: (u, v) => hoist(v).add(new T.Vector3(u * FW * 0.86, -u * 0.35, -Math.sin(u * 9 + v * 3) * 0.07 * u)), wind: (q, t) => [3.4 + 1.1 * Math.sin(t * 17 + q.y * 5), 0.4, -1.2 + 2.2 * Math.sin(q.x * 11 + q.y * 7 + t * 23)] });
const flagGeo = (() => { // Naht in der Mitte: linke und rechte Hälfte liegen auf zwei Kacheln
  const half = (i0, i1, t) => { const nx = i1 - i0 + 1, q = []; for (let j = 0; j < FY; j++) for (let i = i0; i <= i1; i++) q.push(fp[j * FX + i]); return cloth(q, nx, FY, (g) => { const uv = new Float32Array(nx * FY * 2); for (let j = 0; j < FY; j++) for (let i = 0; i < nx; i++) uv.set(mapUv(t, i / (nx - 1), j / (FY - 1)), (j * nx + i) * 2); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g; }); };
  const A = half(0, 28, 'flagA'), B = half(28, 56, 'flagB'), na = A.attributes.normal, nb = B.attributes.normal, v = new T.Vector3(), w = new T.Vector3(); for (let j = 0; j < FY; j++) { const a = j * 29 + 28, b = j * 29; v.fromBufferAttribute(na, a).add(w.fromBufferAttribute(nb, b)).normalize(); na.setXYZ(a, v.x, v.y, v.z); nb.setXYZ(b, v.x, v.y, v.z); } return mergeGeometries([A, B]); })();
// Segeltuch über der Ladung: Plane fällt über Fässer und Truhe
const mirror = (() => { const { hw, hh } = CABIN_MIRROR, y = 1.16, S = 1.18, fr = mirrorFrameGeos().map((g) => tile(g, 'brass', 0.9, 0.9)); const frame = mergeGeometries(fr).rotateY(Math.PI).scale(S, S, S).translate(0, y, 0), px = hw * S + 0.17;
  const turned = [[0.0, 0.0], [0.05, 0.0], [0.055, 0.05], [0.034, 0.09], [0.03, 0.4], [0.045, 0.46], [0.03, 0.52], [0.026, 1.02], [0.045, 1.08], [0.026, 1.14], [0.022, 1.42], [0.036, 1.47], [0.0, 1.56]], posts = [-1, 1].flatMap((s) => [lathe(turned, 14, 'wood').translate(s * px, 0.06, 0), tile(new T.SphereGeometry(0.034, 10, 8), 'brass').translate(s * px, 1.64, 0), tile(new T.CylinderGeometry(0.014, 0.014, 0.2, 8).rotateZ(Math.PI / 2), 'brass').translate(s * (px - 0.07), y, 0), block(0.07, 0.07, 0.62).translate(s * px, 0.055, 0), tile(new T.SphereGeometry(0.045, 10, 8), 'brass').translate(s * px, 0.045, 0.3), tile(new T.SphereGeometry(0.045, 10, 8), 'brass').translate(s * px, 0.045, -0.3)]);
  const g = mirrorGlassGeo().rotateY(Math.PI).scale(S, S, 1).translate(0, y, 0); return { frame: mergeGeometries([frame, ...posts, block(px * 2, 0.05, 0.06).translate(0, 0.2, 0)]), glass: clean(g) }; })();
const out = {
  fix: mergeGeometries(fix.map(clean)), balustrade: propGeo('balustrade'), barrels: propGeo('barrels'), coil: propGeo('coil'), lantern: propGeo('lantern', (r) => r !== 'pm_glass'), lampglass: propGeo('lantern', (r) => r === 'pm_glass'),
  globe: propGeo('globe'), spyglass: propGeo('spyglass'), flag: flagGeo, mirror: mirror.frame, mirrorglass: mirror.glass,
};
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
for (const [n, g] of Object.entries(out)) {
  const A = (k, type) => doc.createAccessor().setType(type).setArray(new Float32Array(g.attributes[k].array)).setBuffer(buf), nV = g.attributes.position.count;
  const prim = doc.createPrimitive().setAttribute('POSITION', A('position', 'VEC3')).setAttribute('NORMAL', A('normal', 'VEC3')).setAttribute('TEXCOORD_0', A('uv', 'VEC2')).setIndices(doc.createAccessor().setType('SCALAR').setArray(nV > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array)).setBuffer(buf));
  scene.addChild(doc.createNode(n).setMesh(doc.createMesh(n).addPrimitive(prim))); g.computeBoundingBox(); console.log(n.padEnd(12), g.index.count / 3, 'Dreiecke', g.boundingBox.min.toArray().map((v) => v.toFixed(2)).join(), g.boundingBox.max.toArray().map((v) => v.toFixed(2)).join());
}
await doc.transform(draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 13 }));
writeFileSync(OUT + 'deck.glb', await io.writeBinary(doc));

// ---------- Schatten der Aufbauten auf den Planken (Rot = Verdeckung, Grün = warmer Lichtschein der Hecklaternen)
{ const [x0, z0, x1, z1] = DECK.shade, W = 512, H = Math.round(W * (z1 - z0) / (x1 - x0)), occ = new Float32Array(W * H), px = W / (x1 - x0);
  const stamp = (g, hmax) => { const p = g.attributes.position, ix = g.index.array, v = [new T.Vector3(), new T.Vector3(), new T.Vector3()]; for (let k = 0; k < ix.length; k += 3) { for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(p, ix[k + j]); const y = Math.min(v[0].y, v[1].y, v[2].y); if (y > hmax) continue; const n = Math.max(2, Math.ceil(Math.max(v[0].distanceTo(v[1]), v[0].distanceTo(v[2])) * px)); for (let a = 0; a <= n; a++) for (let b = 0; b <= n - a; b++) { const u = a / n, w = b / n, X = v[0].x + (v[1].x - v[0].x) * u + (v[2].x - v[0].x) * w, Y = v[0].y + (v[1].y - v[0].y) * u + (v[2].y - v[0].y) * w, Z = v[0].z + (v[1].z - v[0].z) * u + (v[2].z - v[0].z) * w, i = Math.floor((X - x0) * px), j = Math.floor((Z - z0) * px); if (i >= 0 && j >= 0 && i < W && j < H) occ[j * W + i] = Math.max(occ[j * W + i], 1 - Math.max(0, Y) / hmax); } } };
  stamp(out.fix, 0.6); for (const p of railSegments()) stamp(at(out.balustrade, p.x, 0, p.z, p.ry), 0.9); for (const p of DECK_PIECES) if (p.when !== 'mirror') stamp(at(out[p.m], p.x, p.y, p.z, p.ry, p.s), 0.8);
  const blur = async (s) => { const b = Buffer.alloc(W * H); for (let k = 0; k < W * H; k++) b[k] = Math.round(255 * occ[k]); return (await sharp(b, { raw: { width: W, height: H, channels: 1 } }).blur(s).toColourspace('b-w').raw().toBuffer()); };
  const [a, b, c] = [await blur(2.2), await blur(8), await blur(24)], L = lanternSpots(), px3 = Buffer.alloc(W * H * 3);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, X = x0 + (i + 0.5) / px, Z = z0 + (j + 0.5) / px, ao = 1 - (1 - 0.62 * a[k] / 255) * (1 - 0.6 * Math.min(1, b[k] / 170)) * (1 - 0.5 * Math.min(1, c[k] / 120)); let w = 0; for (const l of L) { const h = l.y + 0.6, d = Math.hypot(X - l.x, Z - l.z); w += (h * h * h) / (d * d + h * h) ** 1.5; } const edge = Math.min(smooth(0, 0.6, X - x0), smooth(0, 0.6, x1 - X), smooth(0, 0.8, z1 - Z)); px3[k * 3] = Math.round(255 * Math.min(1, ao) * edge); px3[k * 3 + 1] = Math.round(255 * Math.min(1, w * 0.9) * edge); }
  await sharp(px3, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 90, smartSubsample: true }).toFile(OUT + 'shade.webp'); }

// ---------- Kompass-Einlage: Intarsien aus Ebenholz, Ahorn und Mahagoni, Messing-Einfassungen (erhaben, metallisch)
{ const S = 1024, c = S / 2, star = (n, r1, r2, rot, f1, f2) => { let s = ''; for (let i = 0; i < n; i++) { const a = rot + (i / n) * Math.PI * 2, p = (r, t) => `${(c + Math.sin(t) * r).toFixed(1)},${(c - Math.cos(t) * r).toFixed(1)}`, h = Math.PI / n; s += `<polygon points="${p(0, 0)} ${p(r2, a - h)} ${p(r1, a)}" fill="${f1}"/><polygon points="${p(0, 0)} ${p(r1, a)} ${p(r2, a + h)}" fill="${f2}"/>`; } return s; };
  const ring = (r, w, f) => `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${f}" stroke-width="${w}"/>`, ticks = (r0, r1, n, w, f, skip = 0) => Array.from({ length: n }, (_, i) => (skip && i % skip === 0 ? '' : `<line x1="${c}" y1="${c - r0}" x2="${c}" y2="${c - r1}" stroke="${f}" stroke-width="${w}" transform="rotate(${(i / n) * 360} ${c} ${c})"/>`)).join('');
  const letters = (f) => ['N', 'O', 'S', 'W'].map((t, i) => `<text x="${c}" y="${c - 414}" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="62" text-anchor="middle" fill="${f}" transform="rotate(${i * 90} ${c} ${c})">${t}</text>`).join('');
  const wrap = (s) => Buffer.from(`<svg width="${S}" height="${S}" xmlns="http://www.w3.org/2000/svg">${s}</svg>`);
  const wood = `<rect width="${S}" height="${S}" fill="#3a1d11"/><circle cx="${c}" cy="${c}" r="500" fill="#5a2e19"/>${ring(438, 104, '#2a140c')}<circle cx="${c}" cy="${c}" r="376" fill="#6d3b20"/><circle cx="${c}" cy="${c}" r="178" fill="#2a140c"/>` + star(16, 300, 62, Math.PI / 16, '#8a5a30', '#4a2413') + star(8, 344, 92, Math.PI / 4, '#b88a50', '#5b3018') + star(4, 372, 84, Math.PI / 4, '#c79a5e', '#2b160d') + star(4, 398, 96, 0, '#e0bb7c', '#1e0f09') + `<circle cx="${c}" cy="${c}" r="40" fill="#1e0f09"/>`;
  const brass = (f) => ring(500, 14, f) + ring(490 - 2, 3, f) + ring(386, 8, f) + ring(178, 5, f) + ring(40, 8, f) + `<circle cx="${c}" cy="${c}" r="15" fill="${f}"/>` + ticks(482, 462, 72, 3, f, 18) + ticks(482, 446, 8, 6, f, 2) + letters(f);
  const w3 = await sharp(wrap(wood)).removeAlpha().raw().toBuffer(), b3 = await sharp(wrap(`<rect width="${S}" height="${S}" fill="#000"/>` + brass('#fff'))).removeAlpha().raw().toBuffer();
  const g1 = await rawOf(await sharp(trim.c).extract({ left: 0, top: Math.round(4096 * 0.235), width: 1024, height: 620 }).png().toBuffer(), S);
  const edge = await sharp(wrap(wood)).removeAlpha().greyscale().convolve({ width: 3, height: 3, kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1], scale: 1 }).toColourspace('b-w').raw().toBuffer();
  const C3 = Buffer.alloc(S * S * 3), O3 = Buffer.alloc(S * S * 3), hgt = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = y * S + x, m = b3[k * 3] / 255, l = (g1[k * 3] * 0.3 + g1[k * 3 + 1] * 0.59 + g1[k * 3 + 2] * 0.11) / 118, gr = 0.62 + 0.38 * Math.min(1.5, l) + (rnd() - 0.5) * 0.04, j = Math.min(1, edge[k] / 40) * (1 - m), br = 0.9 + 0.1 * Math.sin(x * 0.7 + y * 0.3) * rnd(), B = [0xd0, 0xa0, 0x4c];
    for (let q = 0; q < 3; q++) C3[k * 3 + q] = Math.round(Math.min(255, w3[k * 3 + q] * gr * (1 - 0.6 * j) * (1 - m) + B[q] * br * m)); O3[k * 3] = 255; O3[k * 3 + 1] = Math.round(255 * ((0.46 + 0.1 * (1.2 - l)) * (1 - m) + (0.3 + 0.08 * rnd()) * m)); O3[k * 3 + 2] = Math.round(245 * m); hgt[k] = m * 1.6 - j * 1.1 + (l - 1) * 0.5; }
  const N3 = Buffer.alloc(S * S * 3); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const h = (i, j) => hgt[Math.min(S - 1, Math.max(0, j)) * S + Math.min(S - 1, Math.max(0, i))], dx = (h(x + 1, y) - h(x - 1, y)) * 0.5, dy = (h(x, y + 1) - h(x, y - 1)) * 0.5, l = Math.hypot(dx, dy, 1), k = (y * S + x) * 3; N3[k] = Math.round((-dx / l + 1) * 127.5); N3[k + 1] = Math.round((dy / l + 1) * 127.5); N3[k + 2] = Math.round((1 / l + 1) * 127.5); }
  await save(C3, S, 'compass_col.webp', 88); await save(N3, S, 'compass_nrm.webp', 88); await sharp(O3, { raw: { width: S, height: S, channels: 3 } }).resize(512).webp({ quality: 88, smartSubsample: true }).toFile(OUT + 'compass_orm.webp'); }
for (const f of ['deck.glb', 'deck_col.webp', 'deck_nrm.webp', 'deck_orm.webp', 'compass_col.webp', 'compass_nrm.webp', 'compass_orm.webp', 'shade.webp']) console.log(f.padEnd(18), (statSync(OUT + f).size / 1024).toFixed(0), 'KB');
