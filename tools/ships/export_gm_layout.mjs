// 4.9.8c-2: Bauplan eines Gold-Master-Schiffs als JSON für Blender (eine Quelle: `src/data/shipGoldMaster.ts`).
//   node tools/ships/export_gm_layout.mjs [klasse=fregatte] [ausgabe=tools/blender/<klasse>_layout.json]
// Enthält den Bauplan (`goldMasterLayout`), die Spanten der Außenhaut (exakt `hullSideX` über Wasser samt Berghölzern als echte Stufen,
// unter Wasser das Profil von `hullGeometry2` als Catmull-Rom-Kurve, die nie innerhalb der Sehnen liegt – die Trocken-Maske bleibt
// innerhalb der Haut) und Längsschnitte (Grundriss, Deckssprung, Schanzkleid-Innenseite, Kajütenwand) im 0,25-m-Raster.
import { existsSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

registerHooks({
  resolve(spec, ctx, next) {
    if ((spec.startsWith('./') || spec.startsWith('../')) && ctx.parentURL?.endsWith('.ts') && !/\.[cm]?[jt]s$/.test(spec)) {
      const u = new URL(`${spec}.ts`, ctx.parentURL);
      if (existsSync(fileURLToPath(u))) return next(u.href, ctx);
    }
    return next(spec, ctx);
  },
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { SHIP_CLASSES } = await import('../../src/data/ships.ts');
const GM = await import('../../src/data/shipGoldMaster.ts');
const { hullFnsOf, hullSideX, WALES } = await import('../../src/entities/ship/hullMath.ts');
const { sheerAt, rakeAt, deckHeightOf } = await import('../../src/entities/ship/bowRig.ts');
const { dryHullSpec, dryRingT, dryHalfAt } = await import('../../src/world/dryHull.ts');

const id = process.argv[2] || 'fregatte';
const out = process.argv[3] || path.join(ROOT, 'tools', 'blender', `${id}_layout.json`);
const c = SHIP_CLASSES.find((k) => k.id === id);
if (!c) throw new Error(`Klasse fehlt: ${id}`);
const lay = GM.goldMasterLayout(c);
if (!lay) throw new Error(`kein Gold-Master: ${id}`);
const D = deckHeightOf(c), fn = hullFnsOf(c.id), hl = c.L / 2;
const draft = D / (1.4 + c.decks * 0.75);
const r4 = (v) => Math.round(v * 10000) / 10000;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---- Unterwasser-Profil (hullGeometry2) als Catmull-Rom-Kurve; Punkte (x-Anteil, f = y / Tiefgang) ----
const UW = [[0, -1.05], [0.12, -1.03], [0.3, -0.96], [0.5, -0.82], [0.7, -0.6], [0.86, -0.33], [0.95, -0.1], [1.0, 0]];
function catmull(pts, per) {
  const o = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      o.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  o.push(pts[pts.length - 1]);
  // nie innerhalb der Sehne (Maske): x mindestens die lineare Interpolation
  return o.map(([x, f]) => {
    let lin = 0;
    for (let i = 0; i < pts.length - 1; i++) if (f >= pts[i][1] - 1e-9 && f <= pts[i + 1][1] + 1e-9) { const u = (f - pts[i][1]) / ((pts[i + 1][1] - pts[i][1]) || 1); lin = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * u; }
    return [Math.max(x, lin), f];
  });
}
const uw = catmull(UW, 3);

// ---- Höhenstufen über Wasser (Anteile von D): fein, Berghölzer als Stufen (je Kante zwei Punkte gleicher Höhe) ----
const lv = new Set([0.04, 0.1, 0.16, 0.3, 0.38, 0.44, 0.66, 0.73, 0.9]);
const wl = [];
for (const w of WALES) { wl.push(w.a, w.b); }
const levels = [...new Set([...lv, ...wl, 0.999])].filter((f) => f > 0).sort((a, b) => a - b);

/** Spant bei t: Punkte von Kiel (Mitte) über die Kimm zur Deckskante, Steuerbord; Felder [x, y, z, art] (art: 0 Unterwasser, 1 Haut, 2 Bergholz) */
function station(t) {
  const z = t * hl;
  const w = Math.max(0.04, fn.widthAt(t)) * c.W / 2;
  const rise = fn.sheerAt(t, c.L), rk = fn.rakeAt(t, c.L);
  const tuck = t < 0 ? 0.035 * smooth(0, -0.95, t) : 0;
  const flare = t > 0 ? 0.11 * smooth(0.15, 0.95, t) : 0;
  const pts = [];
  const place = (px, py, kind) => {
    const pyy = py < 0 ? py * (1 - Math.max(0, t - 0.85) * 1.6) : py;
    const topK = clamp01((py + 0.3) / (D + 0.3));
    const hK = clamp01((py + draft) / (D + draft));
    const counter = t < -0.78 ? smooth(0, 1, (-0.78 - t) / 0.22) * c.L * 0.04 * Math.pow(1 - hK, 1.5) : 0;
    const y = pyy + (py > 0.5 ? rise : rise * Math.max(0, (py + 1.05) / (D + 1.05)));
    pts.push([r4(px), r4(y), r4(z + counter + rk * Math.pow(topK, 1.3)), kind]);
  };
  for (const [x, f] of uw) { if (f >= 0) continue; place(x * w, f * draft, 0); }
  // Wasserlinie bis Deckskante: exakt hullSideX (über 0,5 m mit Deckssprung), Bergholz-Kanten doppelt
  const xAt = (f) => hullSideX(c, D, fn, z, f * D + (f * D > 0.5 ? rise : 0));
  place(xAt(0), 0, 1);
  for (const f of levels) {
    const wale = WALES.find((q) => Math.abs(q.a - f) < 1e-9 || Math.abs(q.b - f) < 1e-9);
    if (!wale) { place(xAt(f), f * D, 1); continue; }
    // Kante: Haut ohne Bergholz und mit Bergholz auf gleicher Höhe (Stufe)
    const base = (ff) => (ff < 0.35 ? 1 - 0.02 * Math.pow((0.35 - ff) / 0.35, 2) : 1 - 0.095 * Math.pow((ff - 0.35) / 0.65, 1.5));
    const k = (1 - tuck * f * f + flare * f) * w;
    const plain = base(f) * k, bump = (base(f) + wale.off) * k;
    if (Math.abs(wale.a - f) < 1e-9) { place(plain, f * D, 1); place(bump, f * D, 2); }
    else { place(bump, f * D, 2); if (f < 0.999) place(plain, f * D, 1); }
  }
  return { t: r4(t), z: r4(z), w: r4(w), rise: r4(rise), rake: r4(rk), pts };
}

// Spanten: dichter an Bug und Heck (Kosinus-Verteilung gemischt mit gleichmäßig)
const NS = 84;
const stations = [];
for (let i = 0; i <= NS; i++) {
  const u = i / NS, cosU = 0.5 - 0.5 * Math.cos(Math.PI * u);
  const t = -1 + 2 * (0.45 * u + 0.55 * cosU);
  stations.push(station(Math.min(1, t)));
}
// Längsschnitte im Raster
const grid = [];
for (let z = -hl - 0.5; z <= hl + 3.5 + 1e-9; z += 0.25) {
  const zz = Math.max(-hl, Math.min(hl, z)), t = zz / hl;
  grid.push({
    z: r4(z), hw: r4(GM.gmHalfWidth(c, zz)), outer: r4(GM.gmOuterTop(c, zz)), rise: r4(sheerAt(t, c.L)), rake: r4(rakeAt(t, c.L)),
    bwMain: r4(GM.gmBulwarkInner(c, zz)), bwTop: r4(GM.gmBulwarkInner(c, zz, true)), cabin: r4(GM.gmCabinInner(c, zz)),
    // Rumpf-Funktionen der Klasse (hullFnsOf): Spantbreite und Deckssprung, wie `hullSideX` sie nutzt
    w: r4(Math.max(0.04, fn.widthAt(t)) * c.W / 2), riseFn: r4(fn.sheerAt(t, c.L)), rakeFn: r4(fn.rakeAt(t, c.L)),
    rail: r4(GM.gmRailY(c, z)), tum: r4(GM.gmTumble(c, z)),
  });
}
// Wegerung im Unterdeck (Innenseite der Spanten) je z in mehreren Höhen; dritter Wert = Halbbreite der Trocken-Maske (sk-ocean34, schmale
// Rumpf-Variante ohne Deckskappe; seit 4.9.8c-5 mit dem Profil des Blender-Rumpfs) – Blender legt die Hinterschale des Unterdecks zwischen
// Wegerung und Maskenrand (4.9.8c-2)
const dry = dryHullSpec(c, D, false, undefined, true);
const ceiling = [];
for (let z = lay.lower.z0 - 0.6; z <= lay.lower.z1 + 0.6 + 1e-9; z += 0.4) {
  const ys = [];
  for (let k = 0; k <= 8; k++) {
    const y = lay.lower.floorY - 0.6 + (k / 8) * (D - lay.lower.floorY + 0.6);
    ys.push([r4(y), r4(GM.gmCeilingX(c, z, y)), r4(dryHalfAt(dry, dryRingT(dry, z, y), y, 99))]);
  }
  ceiling.push({ z: r4(z), ys });
}
const doc = { version: 1, generated: 'tools/ships/export_gm_layout.mjs', cls: { ...c }, layout: lay, hull: { draft: r4(draft), stations, wales: WALES }, grid, ceiling };
writeFileSync(out, JSON.stringify(doc, null, 0));
console.log(`== ${id}: ${stations.length} Spanten × ${stations[0].pts.length} Punkte, ${lay.ports.length} Pforten/Seite, ${lay.blockers.length} Blocker → ${path.relative(ROOT, out)}`);
