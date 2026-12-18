// 4.9.8c-6: Plätze der Effekt-Träger (Bug-Kohlenbecken, Prunk-Becken am Heck, Trophäenhalter) und Kronleuchter-Haken der Palast-Kajüten
// je Gold-Master-Klasse – offline gesucht und geprüft, das Spiel liest nur das Ergebnis `src/data/gm/cosmetic_mounts.json`.
//
//   npx jiti tools/ships/cosmetic_mounts.mjs          (schreibt die Datei, Bericht nach qa_tmp/498c6_endgame_cosmetics/mount_report.json)
//   ONLY=fregatte DUMP=1 npx jiti tools/ships/cosmetic_mounts.mjs
//
// Regeln je Träger (7 × 3):
//  - steht auf ebener Decksfläche: alle Bodenpunkte unter dem Fuß liegen höchstens 1,5 cm auseinander, der Fuß sitzt 2 mm über dem höchsten;
//  - 0 Dreiecks-Schnitte mit dem Blender-Rumpf (Reling, Schanzkleid, Grätings, Masten, Treppen, Kastellwände);
//  - frei von allen Spiel-Hindernissen: Masten, Nagelbank, Spill, Pumpen, Geschütze (Stufe 5: alle Pforten und Buggeschütze), Steuerrad samt Platz
//    des Steuermanns, Kompasshaus, Glocke, Heck-Laternen (Sockel), Flaggenstock, Bug-Laterne; Treppen samt Antritt und Austritt, Kajütentür;
//  - Laufweg: auf mindestens einer Seite bleibt ein 0,9 m breiter Gang bis zur Bordwand bzw. zum nächsten Hindernis frei.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { SHIP_CLASSES } from '../../src/data/ships.ts';
import { goldMasterLayout, gmBulwarkInner, gmHalfWidth, gmCabinInner } from '../../src/data/shipGoldMaster.ts';
import { gmBowGuns } from '../../src/data/shipEvoLook.ts';

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const SKIP = /^(volute|evo_gold_volute|fern|kollision|glas)/;
const CLS = process.env.ONLY ? [process.env.ONLY] : ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'];

async function tris(path, filter) {
  const d = await io.read(path); const out = [];
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m || (filter && !filter(n.getName()))) continue;
    const M = n.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION'), ix = p.getIndices(); if (!a) continue;
      const v = [0, 0, 0], P = [];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); P.push([M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]); }
      const I = ix ? ix.getArray() : P.map((_, i) => i);
      for (let k = 0; k < I.length; k += 3) out.push({ a: P[I[k]], b: P[I[k + 1]], c: P[I[k + 2]], node: n.getName() });
    }
  }
  return out;
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function segTri(p, q, t) {
  const d = sub(q, p), e1 = sub(t.b, t.a), e2 = sub(t.c, t.a), h = cross(d, e2), det = dot(e1, h);
  if (Math.abs(det) < 1e-12) return false;
  const f = 1 / det, s = sub(p, t.a), u = f * dot(s, h); if (u < 0 || u > 1) return false;
  const qq = cross(s, e1), v = f * dot(d, qq); if (v < 0 || u + v > 1) return false;
  const tt = f * dot(e2, qq); return tt >= 0 && tt <= 1;
}
const triTri = (A, B) => segTri(A.a, A.b, B) || segTri(A.b, A.c, B) || segTri(A.c, A.a, B) || segTri(B.a, B.b, A) || segTri(B.b, B.c, A) || segTri(B.c, B.a, A);
const bbOf = (t) => [Math.min(t.a[0], t.b[0], t.c[0]), Math.min(t.a[1], t.b[1], t.c[1]), Math.min(t.a[2], t.b[2], t.c[2]), Math.max(t.a[0], t.b[0], t.c[0]), Math.max(t.a[1], t.b[1], t.c[1]), Math.max(t.a[2], t.b[2], t.c[2])];

/** senkrechter Strahl nach unten bei (x, z) ab yTop: höchster Treffer darunter (oder −∞) */
function rayDownY(grid, CELL, x, z, yTop, yBot) {
  let best = -Infinity;
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
  for (let gy = Math.floor(yTop / CELL); gy >= Math.floor(yBot / CELL); gy--) {
    const list = grid.get(gx + ',' + gy + ',' + gz); if (!list) continue;
    for (const t of list) {
      // Schnitt der Senkrechten mit dem Dreieck (baryzentrisch in xz)
      const [ax, , az] = t.a, [bx, , bz] = t.b, [cx, , cz] = t.c;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const y = u * t.a[1] + v * t.b[1] + w * t.c[1];
      if (y <= yTop && y >= yBot && y > best) best = y;
    }
  }
  return best;
}
function rayUpY(grid, CELL, x, z, yFrom, yMax) {
  let best = Infinity;
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
  for (let gy = Math.floor(yFrom / CELL); gy <= Math.floor(yMax / CELL); gy++) {
    const list = grid.get(gx + ',' + gy + ',' + gz); if (!list) continue;
    for (const t of list) {
      const [ax, , az] = t.a, [bx, , bz] = t.b, [cx, , cz] = t.c;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const y = u * t.a[1] + v * t.b[1] + w * t.c[1];
      if (y >= yFrom && y <= yMax && y < best) best = y;
    }
  }
  return best;
}

// ---- Träger: Modell, Fuß-Radius, Maßstab je Klasse ----
const CARRIERS = {
  bow: { id: 'prop_bow_brazier', foot: 0.3 },
  stern: { id: 'prop_stern_brazier_ornate', foot: 0.42 },
  trophy: { id: 'prop_deck_trophy_banner_stand', foot: 0.42 },
};
const carrierScale = (L) => Math.round(Math.min(1.4, Math.max(0.68, Math.sqrt(L / 38))) * 100) / 100;
const propTris = {}, propBox = {};
for (const [k, d] of Object.entries(CARRIERS)) {
  propTris[k] = await tris(`public/assets/ships/props/${d.id}_high.glb`);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity;
  for (const t of propTris[k]) for (const p of [t.a, t.b, t.c]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); y1 = Math.max(y1, p[1]); }
  propBox[k] = { hx: Math.max(-x0, x1), hz: Math.max(-z0, z1), h: y1 };
}

const out = { _doc: 'npx jiti tools/ships/cosmetic_mounts.mjs – Effekt-Träger (Schiffskoordinaten: p = Fußpunkt, yaw, s) und Kronleuchter-Haken je Klasse' };
const report = {};
let bad = 0;
for (const id of CLS) {
  const c = SHIP_CLASSES.find((k) => k.id === id);
  const GL = goldMasterLayout(c), D = GL.D, Q = GL.quarter, F = GL.fore;
  const M = JSON.parse(readFileSync(`src/data/gm/${id}_mounts.json`, 'utf-8'));
  const ship = await tris(`qa_tmp/498c5_fleet/${id}/${id}_raw.glb`, (n) => !SKIP.test(n));
  const CELL = 0.3, grid = new Map();
  for (const t of ship) { t.bb = bbOf(t); for (let x = Math.floor(t.bb[0] / CELL); x <= Math.floor(t.bb[3] / CELL); x++) for (let y = Math.floor(t.bb[1] / CELL); y <= Math.floor(t.bb[4] / CELL); y++) for (let z = Math.floor(t.bb[2] / CELL); z <= Math.floor(t.bb[5] / CELL); z++) { const k = x + ',' + y + ',' + z; (grid.get(k) ?? grid.set(k, []).get(k)).push(t); } }
  const s = carrierScale(c.L), gs = GL.style.gunScale;

  // ---- Spiel-Hindernisse (Rechtecke im Grundriss: cx, cz, hx, hz, Name) ----
  const obs = [];
  const box = (name, cx, cz, hx, hz) => obs.push({ name, cx, cz, hx, hz });
  for (const b of GL.blockers) box(b.id, b.cx, b.cz, b.hx + 0.05, b.hz + 0.05);
  // Geschütze der Stufe 5 an allen Pforten: Lafette + Rückstoß (Rohr 1,68 m) bis zur Bordwand
  for (const q of GL.ports) { const inner = gmBulwarkInner(c, q.z); const len = 1.6753 * gs + 0.38; for (const sd of [-1, 1]) box(`gun${q.i}`, sd * (inner - len / 2), q.z, len / 2 + 0.1, 0.5); }
  // Buggeschütze (Stufe 5 und alle Möglichkeiten: Mitte und beide Seiten)
  // (eins steht bei +bowGunX, zwei bei ±bowGunX – wie gmFitout)
  if (gmBowGuns(5, id) > 0) for (const x of [-GL.style.bowGunX, GL.style.bowGunX]) {
    let zw = F.z0 + 2;
    while (zw < F.z1 && gmBulwarkInner(c, zw) > Math.abs(x) + 0.37 * gs) zw += 0.05;
    const len = 1.6753 * gs, bz = zw - 0.06 - 0.8376 * gs;
    box('bowgun', x, bz - len * 0.04, 0.45 * gs + 0.1, len * 0.5 + 0.1);
  }
  // Steuerrad mit dem Platz des Steuermanns (hinter dem Rad, 0,9 m), Kompasshaus, Glocke
  const H = M.helm; box('helm', H.origin[0], H.origin[2] + 0.05, 0.5, 0.35); box('steuermann', H.origin[0], H.origin[2] - 0.75, 0.55, 0.6);
  box('kompass', M.binnacle.origin[0], M.binnacle.origin[2], 0.5, 0.32);
  { const dir = Math.cos(M.bell.yaw) >= 0 ? 1 : -1; box('glocke', M.bell.origin[0], M.bell.origin[2] + dir * 0.42, 0.3, 0.5); }
  for (const [i, l] of M.sternLamps.entries()) box(`heck_laterne_${i}`, l.p[0], l.p[2], 0.42, 0.42);
  if (M.ensign) box('flaggenstock', M.ensign.p?.[0] ?? M.ensign[0] ?? 0, M.ensign.p?.[2] ?? M.ensign[2] ?? Q.z0, 0.35, 0.35);
  // Treppen samt Antritt (0,8 m) und Austritt (0,8 m), Kajütentür
  for (const x of Q.stairX) box('treppe_achter', x, Q.z1 + Q.stairLen / 2, Q.stairW / 2 + 0.15, Q.stairLen / 2 + 0.8);
  for (const x of F.stairX) box('treppe_back', x, F.z0 - F.stairLen / 2, F.stairW / 2 + 0.15, F.stairLen / 2 + 0.8);
  box('kajuetentuer', 0, Q.z1 + 0.7, Q.doorHalf + 0.35, 0.8);
  // Bug-Laterne am Bugpfosten
  if (GL.points.bowLamp) box('bug_laterne', GL.points.bowLamp[0], GL.points.bowLamp[2], 0.4, 0.4);
  const hitObs = (x, z, hx, hz) => obs.filter((o) => Math.abs(o.cx - x) < o.hx + hx && Math.abs(o.cz - z) < o.hz + hz).map((o) => o.name);

  // ---- Laufweg: auf einer Seite 0,9 m frei bis zur Bordwand (Laufbreite) bzw. zum nächsten Hindernis ----
  const lane = (x, z, hw, top) => {
    const walk = gmHalfWidth(c, z) * (top ? 0.86 : 0.85);
    let ok = false;
    for (const sd of [-1, 1]) {
      const a = x + sd * hw, b = a + sd * 0.9;
      if (Math.abs(b) > walk) continue;
      const lx = (a + b) / 2;
      if (hitObs(lx, z, 0.45, hw).length) continue;
      ok = true;
    }
    return ok;
  };

  // ---- Prüfung eines Platzes ----
  const tryAt = (k, x, z, yaw, yExp, top) => {
    const pb = propBox[k], r = CARRIERS[k].foot * s;
    // Boden unter dem Fuß (Kreis aus 25 Punkten)
    const ys = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const px = x + (i / 2) * r, pz = z + (j / 2) * r;
      if (i * i + j * j > 4.5) continue;
      ys.push(rayDownY(grid, CELL, px, pz, yExp + 0.5, yExp - 0.6));
    }
    if (ys.some((y) => !Number.isFinite(y))) return { ok: false, why: 'kein Deck' };
    const y0 = Math.max(...ys), flat = y0 - Math.min(...ys);
    if (flat > 0.015) return { ok: false, why: `uneben ${(flat * 100).toFixed(1)} cm` };
    if (Math.abs(y0 - yExp) > 0.25) return { ok: false, why: `falsches Deck ${y0.toFixed(2)}` };
    const hx = Math.abs(Math.cos(yaw)) * pb.hx * s + Math.abs(Math.sin(yaw)) * pb.hz * s, hz = Math.abs(Math.sin(yaw)) * pb.hx * s + Math.abs(Math.cos(yaw)) * pb.hz * s;
    const o = hitObs(x, z, hx, hz);
    if (o.length) return { ok: false, why: 'Hindernis ' + o.join(',') };
    if (!lane(x, z, hx, top)) return { ok: false, why: 'Laufweg' };
    // Dreiecke des Trägers gegen den Rumpf
    const cs = Math.cos(yaw), sn = Math.sin(yaw), y = y0 + 0.002;
    const tf = (p) => [x + (p[0] * cs + p[2] * sn) * s, y + p[1] * s, z + (-p[0] * sn + p[2] * cs) * s];
    let clips = 0;
    for (const t0 of propTris[k]) {
      const T = { a: tf(t0.a), b: tf(t0.b), c: tf(t0.c) }, B = bbOf(T), seen = new Set();
      for (let gx = Math.floor(B[0] / CELL); gx <= Math.floor(B[3] / CELL); gx++) for (let gy = Math.floor(B[1] / CELL); gy <= Math.floor(B[4] / CELL); gy++) for (let gz = Math.floor(B[2] / CELL); gz <= Math.floor(B[5] / CELL); gz++) {
        const list = grid.get(gx + ',' + gy + ',' + gz); if (!list) continue;
        for (const st of list) {
          if (seen.has(st)) continue; seen.add(st);
          if (st.bb[3] < B[0] || st.bb[0] > B[3] || st.bb[4] < B[1] || st.bb[1] > B[4] || st.bb[5] < B[2] || st.bb[2] > B[5]) continue;
          if (triTri(T, st)) { clips++; if (clips > 0) return { ok: false, why: `Schnitt mit ${st.node}` }; }
        }
      }
    }
    return { ok: true, y: Math.round((y0 + 0.002) * 1e4) / 1e4, flat, hx, hz };
  };

  const res = {}, rep = {};
  // Bug-Becken: Back, Mittellinie zuerst, so weit vorn wie möglich (Blick nach vorn = yaw 0)
  const search = (k, zs, xs, yExp, top, yaw) => {
    const why = {};
    for (const z of zs) for (const x of xs) {
      const r = tryAt(k, x, z, yaw, yExp, top);
      if (r.ok) return { p: [Math.round(x * 1e3) / 1e3, r.y, Math.round(z * 1e3) / 1e3], yaw, s, flat: r.flat };
      why[r.why.split(' ')[0]] = (why[r.why.split(' ')[0]] ?? 0) + 1;
      if (process.env.DUMP && x === 0) console.log('   ', k, 'z', z.toFixed(2), r.why);
    }
    return { fail: why };
  };
  const steps = (a, b, d) => { const o = []; if (d > 0) for (let v = a; v <= b + 1e-9; v += d) o.push(v); else for (let v = a; v >= b - 1e-9; v += d) o.push(v); return o; };
  const yF = D + F.top, yQ = D + Q.top;
  const foreHalf = (z) => gmHalfWidth(c, z) * 0.86;
  // Bug: von vorn nach achtern, Mitte → seitlich
  const xsMid = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6];
  // (Mitte vor seitlich: erst die ganze Mittellinie von vorn nach achtern, dann die Nachbar-Linien – ein Becken steht lieber mittig weiter achtern
  // als seitlich am Bugpfosten)
  res.bow = { fail: {} };
  for (const x of xsMid) { res.bow = search('bow', steps(F.z1 - 1.0, F.z0 + 1.0, -0.1), [x], yF, true, 0); if (!res.bow.fail) break; }
  // Heck: auf dem Achterdeck von achtern nach vorn, Mitte → seitlich (Blick nach achtern über die Heckreling ist Schmuck: yaw π)
  res.stern = search('stern', steps(Q.z0 + 0.8, Q.z1 - 0.8, 0.1), xsMid, yQ, true, Math.PI);
  // Trophäe: Back (achterer Teil, seitlich der Mitte), dann Achterdeck seitlich, dann Hauptdeck
  {
    const xsSide = [];
    for (let f = 0.45; f <= 0.8; f += 0.05) xsSide.push(f, -f);
    const backZ = steps(F.z0 + 0.9, F.z1 - 2.0, 0.1);
    let r = { fail: {} };
    for (const z of backZ) {
      const hw = foreHalf(z);
      const xs = xsSide.map((f) => Math.round(f * hw * 100) / 100);
      r = search('trophy', [z], xs, yF, true, 0);
      if (!r.fail) break;
    }
    if (r.fail) {
      for (const z of steps(Q.z1 - 1.0, Q.z0 + 1.0, -0.1)) {
        const hw = gmHalfWidth(c, z) * 0.86;
        r = search('trophy', [z], xsSide.map((f) => Math.round(f * hw * 100) / 100), yQ, true, 0);
        if (!r.fail) break;
      }
    }
    res.trophy = r;
  }
  // ---- Kronleuchter-Haken (Palast-Kajüten): unterste Deckenfläche über der Raummitte nahe zm ----
  const zA = Q.cabin.zA, zB = Q.cabin.zB, zm = (zA + zB) / 2;
  const hooks = [];
  for (const z of steps(zm - 1.6, zm + 1.6, 0.05)) {
    const y = rayUpY(grid, CELL, 0, z, D + 1.6, D + GL.castleH + 0.6);
    if (Number.isFinite(y)) hooks.push({ z, y });
  }
  hooks.sort((a, b) => a.y - b.y || Math.abs(a.z - zm) - Math.abs(b.z - zm));
  const hook = hooks[0] ?? null;
  // Deckenbalken über die ganze Kajüte (Mittellinie): zusammenhängende Strecken mit der untersten Deckenhöhe, Mitte je Balken
  const beams = [];
  if (hook) {
    let run = null;
    for (const z of steps(zA + 0.3, zB - 0.3, 0.025)) {
      const y = rayUpY(grid, CELL, 0, z, D + 1.6, D + GL.castleH + 0.6);
      const low = Number.isFinite(y) && y <= hook.y + 0.01;
      if (low) run = run ? { a: run.a, b: z } : { a: z, b: z };
      else if (run) { beams.push(Math.round(((run.a + run.b) / 2) * 1e3) / 1e3); run = null; }
    }
    if (run) beams.push(Math.round(((run.a + run.b) / 2) * 1e3) / 1e3);
  }
  // ---- Ergebnis ----
  out[id] = {};
  for (const k of ['bow', 'stern', 'trophy']) {
    const r = res[k];
    if (r.fail) { bad++; rep[k] = { fail: r.fail }; console.log(id.padEnd(12), k.padEnd(7), 'KEIN PLATZ', JSON.stringify(r.fail)); continue; }
    out[id][k] = { p: r.p, yaw: Math.round(r.yaw * 1e4) / 1e4, s: r.s };
    rep[k] = { p: r.p, flatCm: +(r.flat * 100).toFixed(2), s: r.s };
    console.log(id.padEnd(12), k.padEnd(7), 'p', r.p.join(' / '), 'eben', (r.flat * 100).toFixed(2) + ' cm', 's', r.s);
  }
  out[id].ceiling = hook ? { z: Math.round(hook.z * 1e3) / 1e3, y: Math.round(hook.y * 1e4) / 1e4, cabinW: Math.round(gmCabinInner(c, zm) * 1e3) / 1e3, beams } : null;
  console.log(id.padEnd(12), 'decke', hook ? `z ${hook.z.toFixed(2)} y ${hook.y.toFixed(3)} (D+castleH ${(D + GL.castleH).toFixed(3)}) Balken ${beams.join(' ')}` : 'keine');
  report[id] = rep;
}
if (!process.env.ONLY) writeFileSync('src/data/gm/cosmetic_mounts.json', JSON.stringify(out));
mkdirSync('qa_tmp/498c6_endgame_cosmetics', { recursive: true });
writeFileSync('qa_tmp/498c6_endgame_cosmetics/mount_report.json', JSON.stringify(report, null, 1));
console.log(bad ? `${bad} Träger ohne Platz` : 'alle 21 Träger gesetzt');
