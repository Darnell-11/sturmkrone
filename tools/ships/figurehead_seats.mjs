// 4.9.8c-6: Sitz aller Endgame-Galionsfiguren an allen Gold-Master-Klassen (7 × 7), offline gerechnet.
//   npx jiti tools/ships/figurehead_seats.mjs
// Liest nur Dateien aus dem Repo: die gepackten Klassen (public/assets/ships/<klasse>/<klasse>.glb, Knoten ohne volute/fern/kollision)
// und die gepackten Figuren (public/assets/ships/cosmetics/figurehead_<id>_ultra.glb, Platte bei z = 0, Figur nach +z).
// Rechnung in src/entities/ship/figureheadSeat.ts (`figureheadSeat`), Ergebnis src/data/gm/figurehead_seats.json:
//   je Klasse und Figur Sitz (y, z, Neigung, Maßstab), Prüfwerte (Luft/Eindringen an der Platte, Bugspriet-Abstand, Unterkante) und die
//   obere Umrisslinie in Schiffskoordinaten für `bowRig` (Vorstag über die Figur).
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { bowRig, bowRigInput } from '../../src/entities/ship/bowRig.ts';
import { figureheadSeat, seatConsole, seatProfile, spritUnder, FIG_TARGET_LEN, KNEE_BANDS, KNEE_DY, SLAB_D } from '../../src/entities/ship/figureheadSeat.ts';
import { SHIP_CLASSES } from '../../src/data/ships.ts';

const CLS = ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'];
const FIGS = ['storm_lion', 'bone_kraken', 'iron_valkyrie', 'ghost_siren', 'leviathan_skull', 'obsidian_phoenix', 'crowned_reaper'];
// 4.9.8c-7: `wasserstag` (Wasserstage, Stampfstock, Backstage) blendet das Spiel mit Figur aus (cosmeticFit.ts) – kein Bug-Umriss
const SKIP = /^(volute|evo_gold_volute|wasserstag|fern|kollision|glas|dach|unterdeck|lid|gate|werkzeug|pumpe|truhe)/;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const r4 = (v) => Math.round(v * 1e4) / 1e4;

/** Punkte auf allen Dreiecken (Abstand ≤ step), optional gefiltert; Rückgabe [x, y, z][] in Welt-Lage der Datei */
async function surface(path, step, keepNode, keepTri) {
  const d = await io.read(path); const out = [];
  for (const n of d.getRoot().listNodes()) {
    const m = n.getMesh(); if (!m || (keepNode && !keepNode(n.getName()))) continue;
    const M = n.getWorldMatrix();
    for (const p of m.listPrimitives()) {
      const a = p.getAttribute('POSITION'), ix = p.getIndices(); if (!a || !ix) continue;
      const v = [0, 0, 0], P = [];
      for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); P.push([M[0] * v[0] + M[4] * v[1] + M[8] * v[2] + M[12], M[1] * v[0] + M[5] * v[1] + M[9] * v[2] + M[13], M[2] * v[0] + M[6] * v[1] + M[10] * v[2] + M[14]]); }
      const I = ix.getArray();
      for (let k = 0; k < I.length; k += 3) {
        const A = P[I[k]], B = P[I[k + 1]], C = P[I[k + 2]];
        if (keepTri && !keepTri(A, B, C)) continue;
        const len = Math.max(Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), Math.hypot(C[0] - A[0], C[1] - A[1], C[2] - A[2]), Math.hypot(C[0] - B[0], C[1] - B[1], C[2] - B[2]));
        const n = Math.max(1, Math.ceil(len / step));
        for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
          const u = i / n, w = j / n, t = 1 - u - w;
          out.push([A[0] * t + B[0] * u + C[0] * w, A[1] * t + B[1] * u + C[1] * w, A[2] * t + B[2] * u + C[2] * w]);
        }
      }
    }
  }
  return out;
}

// Figuren: Umriss (konvexe Hülle der Seitenansicht), Platte, Mittel-Scheibe (je 2-cm-Zelle in z/y/|x| die kleinste |x|)
function chains(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return { top: up.reverse(), bottom: lo };
}
const shapes = {};
for (const f of FIGS) {
  const path = `public/assets/ships/cosmetics/figurehead_${f}_ultra.glb`;
  const doc = await io.read(path);
  const ex = doc.getRoot().listScenes()[0].listChildren()[0].getExtras();
  const P = await surface(path, 0.01);
  const { top, bottom } = chains(P.map((p) => [p[2], p[1]]));
  const slab = new Map();
  for (const p of P) {
    const ax = Math.abs(p[0]);
    const k = Math.round(p[2] / SLAB_D) + ',' + Math.round(p[1] / SLAB_D) + ',' + Math.floor(ax / SLAB_D);
    const o = slab.get(k); if (o === undefined || ax < o) slab.set(k, ax);
  }
  shapes[f] = { plate: ex.plate, sockets: ex.sockets, top, bottom, slab: [...slab].map(([k, ax]) => { const [z, y] = k.split(',').map(Number); return [z * SLAB_D, y * SLAB_D, ax]; }) };
  if (process.env.DUMP) writeFileSync(`qa_tmp/498c6b_figureheads/shape_${f}.json`, JSON.stringify(shapes[f]));
  console.log('Figur', f, 'Punkte', P.length, 'Scheibe', slab.size);
}

/** Platte in Schiffskoordinaten: Fuß (y, z), Kopf (y, z), halbe Breite */
function plateOf(seat, plate) {
  const h = (plate[1] * seat.scale) / 2, c = Math.cos(seat.tilt), s = Math.sin(seat.tilt);
  return [r4(seat.y - h * c), r4(seat.z - h * s), r4(seat.y + h * c), r4(seat.z + h * s), r4((plate[0] * seat.scale) / 2)];
}
const seats = { _doc: 'npx jiti tools/ships/figurehead_seats.mjs – Sitz je Klasse und Figur (Schiffskoordinaten, Platte = Ursprung der Figur)' };
let fail = 0;
for (const id of CLS) {
  const c = SHIP_CLASSES.find((k) => k.id === id);
  const sp = bowRig(bowRigInput(c, null)).sprit;
  // Knie: je Höhenband (KNEE_DY) und |x|-Band die vorderste Fläche
  const zMin = c.L * 0.38;
  // 4.9.8c-7: Bugspriet samt Eselshaupt, Klüverbaum und Zurring-Köpfen liegen im Modell – alles über der Unterseite des Rundholzes gehört
  // nicht zum Bug-Umriss (die Figur bleibt über `spritClear` darunter; sonst zählte die Spriet-Nock als „Vorderkante des Knies“)
  const zEx = sp.heel.z + (sp.tip.z - sp.heel.z) * 0.05;
  // Eselshaupt an der Nock hängt bis ~1,7 Nock-Radien unter das Rundholz (die Figur bleibt ohnehin `spritClear` unter dem Rundholz)
  const sLen = Math.hypot(sp.tip.z - sp.heel.z, sp.tip.y - sp.heel.y), cT = Math.cos(sp.tilt);
  const overSprit = (P) => {
    if (P[2] <= zEx) return false;
    const along = (P[2] - sp.heel.z) / cT / sLen;
    return P[1] > spritUnder(sp, P[2]) - 0.02 - (along > 0.7 ? 2 * sp.rTip + 0.05 : 0);
  };
  const pts = await surface(`public/assets/ships/${id}/${id}.glb`, 0.012, (n) => !SKIP.test(n), (A, B, C) => Math.max(A[2], B[2], C[2]) > zMin && Math.min(Math.abs(A[0]), Math.abs(B[0]), Math.abs(C[0])) < KNEE_BANDS[KNEE_BANDS.length - 1] && !(overSprit(A) && overSprit(B) && overSprit(C)));
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) if (Math.abs(p[0]) < KNEE_BANDS[KNEE_BANDS.length - 1]) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const ny = Math.ceil((y1 - y0) / KNEE_DY) + 1;
  const front = KNEE_BANDS.map(() => new Float64Array(ny).fill(-Infinity));
  for (const p of pts) {
    const ax = Math.abs(p[0]); const b = KNEE_BANDS.findIndex((v) => ax < v); if (b < 0) continue;
    const i = Math.round((p[1] - y0) / KNEE_DY); if (p[2] > front[b][i]) front[b][i] = p[2];
  }
  const knee = { y0, dy: KNEE_DY, front: front.map((a) => Array.from(a, (v) => (Number.isFinite(v) ? v : null))) };
  seats[id] = {};
  if (process.env.DUMP) writeFileSync(`qa_tmp/498c6b_figureheads/knee_${id}.json`, JSON.stringify(knee));
  for (const f of FIGS) {
    const seat = figureheadSeat(knee, sp, c.L, shapes[f], f, FIG_TARGET_LEN[id]);
    if (!seat) { console.log(id, f, 'KEIN SITZ'); fail++; continue; }
    const pr = seatProfile(seat, shapes[f]);
    seats[id][f] = { y: r4(seat.y), z: r4(seat.z), tilt: r4(seat.tilt), scale: r4(seat.scale), sprit: r4(seat.sprit), low: r4(seat.low), hull: r4(seat.hull),
      top: r4(seat.top), free: r4(seat.free), fill: r4(seat.fill), len: r4(seat.len), target: seat.target, depth: r4(seat.depth),
      front: r4(pr.front), profile: pr.profile.map((p) => [r4(p.z), r4(p.y)]), con: seatConsole(knee, seat, shapes[f]), pl: plateOf(seat, shapes[f].plate) };
    console.log(id.padEnd(12), f.padEnd(16), 's', seat.scale.toFixed(2), 'y', seat.y.toFixed(2), 'z', seat.z.toFixed(2), 'Neigung', (-seat.tilt * 57.2958).toFixed(1) + '° hoch',
      'Länge', seat.len.toFixed(2), '/', seat.target, 'Füllung', (seat.fill * 100).toFixed(0) + '%', 'Spriet', seat.sprit.toFixed(2), 'unten', seat.low.toFixed(2), 'Bug', (seat.hull * 100).toFixed(1) + 'cm', 'Konsole', seat.depth.toFixed(2));
  }
}
writeFileSync('src/data/gm/figurehead_seats.json', JSON.stringify(seats));
if (fail) { console.error(fail, 'Paare ohne Sitz'); process.exit(1); }
