// Prüf-Helfer: Bodenkontakt, Überschneidungen und Begehbarkeit einer gebauten Insel (Inseln 6.0). Rechnet mit den echten Aufstandsflächen der Modelle
// (`src/data/islandFeet.json`, `tools/islands600/feet.mjs`) und mit genau dem Boden, auf dem die Figuren laufen.
import FEET from '../../src/data/islandFeet.json';
import { MODEL, boundsOf } from '../../src/world/islands600/kit600';
import type { HarborAsset } from '../../src/world/harbor496d';
import { interlock, plotOf, plotOverlap, type Placed600 } from '../../src/world/islands600/place600';
import type { Built600 } from './build600';

const feet = FEET as unknown as Record<string, number[][]>;
export interface Gap { k: string; x: number; z: number; gap: number }
/** Teile, die ausdrücklich nicht auf dem Boden stehen (Flügel am Turm, Seilbrücke, Teile auf Mauerkronen und Stegen) */
/** Brückenjoche: Pfeiler und Pfähle stehen auf der Sohle, geprüft werden die beiden Köpfe – dort muss das Ufer bis an den Unterbau reichen (Tiefe des Unterbaus in m) */
const SPAN: Record<string, { l: number; w: number; deep: number }> = { 'k:brueckenbogen': { l: 6, w: 2, deep: 2.5 }, 'k:brueckenbogen_breit': { l: 6, w: 4.2, deep: 2.5 }, 'k:holzbruecke': { l: 4.5, w: 2, deep: 0.29 } };
export const HANGING = new Set(['k:muehle_fluegel', 'k:bruecke_seil', 'k:steg_modul600', 'k:steg_kopf600']);

/** größter Luftspalt je Requisite: Fußebene des Modells gegen den tiefsten Boden unter seiner Aufstandsfläche (≤ 0 = steckt im Boden) */
export function gaps(b: Built600): Gap[] {
  const out: Gap[] = [];
  for (const p of b.done.props) {
    // Hafen-Häuser stehen auf ihrem Steinsockel (eigenes Teil, 2,4 m tief): gemessen wird der Sockel
    const span = SPAN[p.k];
    if (span) {
      const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw), L = span.l * (p.sz ?? p.s), dy = -Math.sin(p.pitch ?? 0) * L, run = Math.cos(p.pitch ?? 0) * L;
      for (const [t, y] of [[0, p.y], [run, p.y + dy]]) {
        const ex = p.x + sn * t, ez = p.z + cs * t;
        if (b.done.props.some((q) => q !== p && q.k === p.k && [0, run].some((u) => Math.hypot(q.x + Math.sin(q.yaw) * u - ex, q.z + Math.cos(q.yaw) * u - ez) < 0.1))) continue;
        for (const o of [-span.w, 0, span.w]) out.push({ k: p.k, x: ex, z: ez, gap: y - span.deep - b.hAt(ex + cs * o, ez - sn * o) });
      }
      continue;
    }
    const house = p.k[0] === 'h' && MODEL[p.k.slice(2) as HarborAsset]?.wall, bs = boundsOf(p.k);
    const f = p.k.startsWith('k:sockel_') ? [-1, 1].flatMap((i) => [-1, 1].map((j) => [(i * bs.w) / 2, boundsOf(p.k).cy * 2 - bs.h, (j * bs.d) / 2])) : feet[p.k];
    if (!f || HANGING.has(p.k) || house) continue;
    // Kanonen in den Kasematten des Eisenforts stehen im Turm
    if (p.k === 'h:kanone' && b.done.props.some((q) => q.k === 'k:eisenfort' && Math.hypot(q.x - p.x, q.z - p.z) < 9 * q.s && Math.abs(p.y - q.y - 6 * q.s) < 0.1)) continue;
    // liegendes Fass: Bauch statt Boden
    if (Math.abs(p.pitch ?? 0) > 1.2) { out.push({ k: p.k, x: p.x, z: p.z, gap: p.y - (bs.w / 2) * p.s - b.hAt(p.x, p.z) }); continue; }
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), sx = p.sx ?? p.s, sy = p.sy ?? p.s, sz = p.sz ?? p.s, cp = Math.cos(p.pitch ?? 0), sp = Math.sin(p.pitch ?? 0), cr = Math.cos(p.roll ?? 0), sr = Math.sin(p.roll ?? 0);
    let worst = -Infinity, held = 0;
    // auf einer gebauten Fläche (Bastion, Wehrgang): Mitte getragen und mindestens das halbe Teil auf der Fläche – Rad oder Rohr dürfen in die Schießscharte ragen
    const mid = p.y - b.ground.height(b.def.x + p.x, b.def.z + p.z, p.y + 0.25), built = mid < 0.02 && p.y - b.hAt(p.x, p.z) > 0.5;
    for (const [fx, fy, fz] of f) {
      // Drehfolge wie `propMatrix` (Gier, Nick, Roll): Punkt der Fußebene (Unterseite höchstens so tief, wie das Modell wirklich reicht)
      const X = fx * sx, Y = Math.min(0, fy) * sy, Z = fz * sz, x1 = X * cr - Y * sr, y1 = X * sr + Y * cr, y2 = y1 * cp - Z * sp, z2 = y1 * sp + Z * cp;
      // Boden, auf dem das Teil steht: Gelände oder Lauffläche darunter (Mauerkrone, Bastion); Meeresboden tiefer als 4 m sieht niemand
      const wx = b.def.x + p.x + x1 * c + z2 * s, wz = b.def.z + p.z - x1 * s + z2 * c;
      const g = p.y + y2 - Math.max(-4, b.ground.height(wx, wz), b.ground.height(wx, wz, p.y + 0.25), b.ground.height(wx, wz) === -Infinity ? b.done.comp.I.form.at(wx - b.def.x, wz - b.def.z) : -9);
      worst = Math.max(worst, g);
      if (g < 0.02) held++;
    }
    if (built && held * 2 >= f.length) worst = mid;
    // steht auf einem anderen Teil (zweite Kiste im Stapel, liegendes Fass)?
    if (worst > 0.02 && bs.r < 2) for (const q of b.done.props) {
      if (q === p || Math.abs(q.x - p.x) > 2 || Math.abs(q.z - p.z) > 2) continue;
      const e = boundsOf(q.k), top = q.y + e.h * (q.sy ?? q.s);
      if (Math.hypot(q.x - p.x, q.z - p.z) < Math.max(e.w, e.d) * 0.55 * q.s && Math.abs(p.y - top) < 0.12) worst = Math.min(worst, p.y - top);
    }
    // Stützmauer unter dem Fundament (eigenes Teil, wird selbst gemessen)
    if (worst > 0.02 && b.done.props.some((q) => q.k === 'k:sockel_block' && Math.hypot(q.x - p.x, q.z - p.z) < 4 && Math.abs(q.yaw - p.yaw) < 1e-6 && q.y >= p.y + Math.min(...f.map((v) => v[1])) * (p.sy ?? p.s) - 0.01)) worst = 0;
    out.push({ k: p.k, x: p.x, z: p.z, gap: worst });
  }
  return out;
}

export function overlaps(b: Built600): { a: string; b: string; x: number; z: number; d: number }[] {
  const P = b.done.comp.P.placed.filter((q) => q.set.pad), out = [], name = (q: Placed600) => q.set.refs[0]?.k ?? '?';
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    if (Math.hypot(P[i].x - P[j].x, P[i].z - P[j].z) > 40) continue;
    const d = plotOverlap(plotOf(P[i].set, P[i].x, P[i].z, P[i].yaw), plotOf(P[j].set, P[j].x, P[j].z, P[j].yaw));
    if (d > 0 && !interlock(P[i].set, P[j].set)) out.push({ a: name(P[i]), b: name(P[j]), x: P[i].x, z: P[i].z, d });
  }
  return out;
}

export interface Walk600 { cell: number; n: number; seen: Uint8Array; cells: number; land: number; reach(x: number, z: number, r: number): boolean }
/** Flutung vom Steg (sonst vom Landeplatz) mit den Regeln der Spielfigur: Stufen ≤ 0,45 m, Hänge < 42°, 35 cm Körperradius, Hindernisse über `constrain` */
export function walkable(b: Built600, cell = 0.8): Walk600 {
  const { def, ground } = b, R = def.r * 1.45 + 70, n = Math.ceil((2 * R) / cell), seen = new Uint8Array(n * n), H = new Float32Array(n * n), pier = b.sink.piers[0] ?? null, st = b.done.comp.I.plan.start;
  const sx = pier ? pier.bx - (pier.bx - pier.ax) * 0.1 : def.x + st.x, sz = pier ? pier.bz - (pier.bz - pier.az) * 0.1 : def.z + st.z, up = 0.45 + 0;
  const at = (i: number, j: number) => [def.x - R + (i + 0.5) * cell, def.z - R + (j + 0.5) * cell] as const;
  const i0 = Math.floor((sx - def.x + R) / cell), j0 = Math.floor((sz - def.z + R) / cell), Q = new Int32Array(n * n);
  let q0 = 0, q1 = 0, land = 0;
  const y0 = ground.height(...at(i0, j0), pier ? pier.y : undefined);
  seen[j0 * n + i0] = 1; H[j0 * n + i0] = Number.isFinite(y0) ? y0 : pier ? pier.y : 1; Q[q1++] = j0 * n + i0;
  while (q0 < q1) {
    const k = Q[q0++], i = k % n, j = (k - i) / n, y = H[k];
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, c = j + dj, m = c * n + a;
      if (a < 0 || c < 0 || a >= n || c >= n || seen[m]) continue;
      const [x, z] = at(a, c);
      // zwei Teilschritte: eine Stufe darf hoch sein, ein Hang nicht steiler als 42°
      const [px, pz] = at(i, j), hm = ground.height((x + px) / 2, (z + pz) / 2, y), h = Number.isFinite(hm) ? ground.height(x, z, hm) : NaN;
      if (!Number.isFinite(h) || h < 0.15) continue;
      if (hm - y > Math.max(up, cell * 0.45) || h - hm > Math.max(up, cell * 0.45) || Math.abs(h - y) > cell * 0.9 + 0.3) continue;
      const q = ground.constrain(x, z, 0.35, h + 0.05);
      if (Math.hypot(q.x - x, q.z - z) > 0.28) continue;
      seen[m] = 1; H[m] = h; Q[q1++] = m;
    }
  }
  for (let j = 0; j < n; j += 3) for (let i = 0; i < n; i += 3) { const [x, z] = at(i, j), h = ground.height(x, z); if (Number.isFinite(h) && h > 0.9) land += 9; }
  return {
    cell, n, seen, cells: q1, land,
    reach(x, z, r) { const i1 = Math.round((x + R) / cell), j1 = Math.round((z + R) / cell), w = Math.ceil(r / cell); for (let j = j1 - w; j <= j1 + w; j++) for (let i = i1 - w; i <= i1 + w; i++) if (i >= 0 && j >= 0 && i < n && j < n && seen[j * n + i] && Math.hypot(i - i1, j - j1) * cell <= r) return true; return false; },
  };
}
