// Ankerglück 4.9.6e: Ausstattung der Großinsel – Stege, Löwenbrunnen und Gewürzstände am Markt, Lastenkran, Poller, Kisten, Fässer, Karren und Anker
// am Kai, Kanonen auf der Bastion, Ruderboot, Treibholz und Wurzeln an der Lagune, das Wrack am West-Riff, eingebettete Felsen an allen Steilhängen,
// die begehbare Schmugglerhöhle aus überlappenden Felsbögen, Patios, Laternen und Schilder an den Hauswänden, Palmenhain und Dschungel.
// Modelle stehen als Instanz-Orte (`PropPlace`) – je Art und Kachel ein Instanz-Netz, alle im selben Programm.
import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type Group } from 'three';
import { ANKER_LANES, ANKER_PIERS, ANKER_QUAY, ANKER_SPOTS, ANKER_STALLS, ANKER_TOWN_BASE, pointInPoly, polyDist, segDist } from '../../data/ankerIsland';
import type { HarborAsset, ModelPart } from '../harbor496d';
import type { Blocker } from '../islandGround';
import { coastFloraProto, coastGrassProto, type Scatter } from '../vegetation';
import { addAnkerFloor, sinkAnkerGround } from './ankerField';
import type { Batch, RGB, V3 } from './ankerGeo';
import type { PropPlace } from './ankerHeroes';
import type { AnkerLayout, AnkerSink } from './ankerTown';

type H = (x: number, z: number) => number;

const WOOD: RGB = [0.46, 0.34, 0.24], WOOD_D: RGB = [0.28, 0.2, 0.14], STONE: RGB = [0.56, 0.52, 0.45], CORAL: RGB = [0.7, 0.66, 0.57], WARM: RGB = [1.25, 0.95, 0.55];

export interface PropsCtx {
  B: Batch; G: Batch; sink: AnkerSink; H: H; layout: AnkerLayout; rnd: () => number;
  inLot: (x: number, z: number) => boolean;
  cannons: readonly (readonly [number, number, number, number])[];
  anchor: readonly [number, number, number, number] | null;
  lanterns: readonly (readonly [number, number, number])[];
  places: PropPlace[];
}
export interface PropsOut { pierBlockers: Blocker[]; fountain: [number, number, number]; crystal: [number, number, number] }

const gh = (Hh: H, x: number, z: number, sea = -3) => { const v = Hh(x, z); return Number.isFinite(v) ? v : sea; };
const slopeAt = (Hh: H, x: number, z: number) => Math.hypot(gh(Hh, x + 1.5, z) - gh(Hh, x - 1.5, z), gh(Hh, x, z + 1.5) - gh(Hh, x, z - 1.5)) / 3;
/** Abstand zum nächsten Weg (Gasse, Treppe, Pfad), abzüglich der halben Breite */
function wayGap(x: number, z: number): number {
  let m = Infinity;
  for (const L of ANKER_LANES) for (let i = 1; i < L.pts.length; i++) m = Math.min(m, segDist(x, z, L.pts[i - 1][0], L.pts[i - 1][1], L.pts[i][0], L.pts[i][1]) - L.hw);
  return m;
}

/** Wandlaterne oder Laterne auf einem Pfosten: Gehäuse, warmer Kern, Lichtquelle */
function lanternAt(c: PropsCtx, x: number, y: number, z: number, post: boolean): void {
  const B = c.B;
  B.tint(WOOD_D, 0.6);
  if (post) B.box('holz', x, gh(c.H, x, z) - 0.2, z, 0.14, y - gh(c.H, x, z) + 0.2, 0.14);
  B.box('holz', x, y, z, 0.3, 0.05, 0.3);
  B.box('holz', x, y + 0.4, z, 0.32, 0.06, 0.32);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.box('holz', x + dx * 0.12, y + 0.05, z + dz * 0.12, 0.03, 0.36, 0.03);
  c.G.tint(WARM);
  c.G.box('licht', x, y + 0.08, z, 0.16, 0.26, 0.16);
  c.sink.glows.push({ kind: 'lamp', x, y: y + 0.22, z, ground: gh(c.H, x, z), size: 0.34 });
}

function put(c: PropsCtx, kind: HarborAsset, x: number, y: number, z: number, yaw: number, s = 1, o: { sy?: number; pitch?: number; roll?: number } = {}): void {
  c.places.push({ kind, x, y, z, yaw, s, ...o });
}
function round(c: PropsCtx, x: number, z: number, r: number, low?: number): void {
  const b: Blocker = { x: c.sink.ox + x, z: c.sink.oz + z, r };
  if (low !== undefined) b.low = low;
  c.sink.blockers.push(b);
}
function boxB(c: PropsCtx, x: number, z: number, w: number, d: number, yaw: number, low?: number): void {
  const b: Blocker = { x: c.sink.ox + x, z: c.sink.oz + z, r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, yaw };
  if (low !== undefined) b.low = low;
  c.sink.blockers.push(b);
}

/** Kisten- und Fassgruppe um einen Ort */
function cluster(c: PropsCtx, x: number, z: number, n: number): void {
  const r = c.rnd;
  for (let k = 0; k < n; k++) {
    const a = r() * Math.PI * 2, d = k === 0 ? 0 : 0.75 + r() * 0.7, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (c.inLot(px, pz)) continue;
    const y = gh(c.H, px, pz), s = 0.85 + r() * 0.3;
    if (r() < 0.5) { put(c, 'fass', px, y, pz, r() * 6, s); round(c, px, pz, 0.42 * s, 1.0); }
    else {
      const yaw = r() * 3;
      put(c, 'kiste', px, y, pz, yaw, s);
      if (r() < 0.35) put(c, 'kiste', px + 0.05, y + 0.9 * s, pz - 0.04, yaw + 0.5, s * 0.8);
      boxB(c, px, pz, 0.92 * s, 0.92 * s, yaw, 0.95);
    }
  }
}

/** Stege (Bohlen mit Textur, Zangen, Pfähle), Poller und Ladung am Hauptsteg; die letzten 14 m bleiben für die Gangway frei */
function piers(c: PropsCtx, out: PropsOut): void {
  const B = c.B;
  for (const p of ANKER_PIERS) {
    const dx = p.bx - p.ax, dz = p.bz - p.az, len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, px = -uz, pz = ux, hw = p.hw, y = p.y;
    const P = (u: number, o: number, yy: number): V3 => [p.ax + ux * u + px * o, yy, p.az + uz * u + pz * o];
    const n = Math.ceil(len / 3.2);
    for (let k = 0; k < n; k++) {
      const u0 = (k * len) / n, u1 = ((k + 1) * len) / n;
      B.tint([1, 1, 1], 0.9 + ((k * 5) % 4) * 0.05);
      B.quad('planke', P(u0, -hw, y), P(u0, hw, y), P(u1, hw, y), P(u1, -hw, y), 0, 1, 0, [0, u0 / 2.56, (2 * hw) / 4, u0 / 2.56, (2 * hw) / 4, u1 / 2.56, 0, u1 / 2.56]);
    }
    B.tint(WOOD_D);
    B.quad('holz', P(0, -hw, y - 0.22), P(0, hw, y - 0.22), P(len, hw, y - 0.22), P(len, -hw, y - 0.22), 0, -1, 0);
    for (const s of [-1, 1]) {
      B.quad('holz', P(0, s * hw, y - 0.26), P(len, s * hw, y - 0.26), P(len, s * hw, y + 0.02), P(0, s * hw, y + 0.02), px * s, 0, pz * s);
      const m = P(len / 2, s * (hw - 0.1), y + 0.02);
      B.box('holz', m[0], m[1], m[2], len, 0.12, 0.16, Math.atan2(-uz, ux));
    }
    B.quad('holz', P(len, -hw, y - 0.26), P(len, hw, y - 0.26), P(len, hw, y + 0.02), P(len, -hw, y + 0.02), ux, 0, uz);
    const np = Math.max(2, Math.round(len / 5.5));
    for (let k = 0; k <= np; k++) for (const s of [-1, 1]) {
      const q = P((k * len) / np, s * (hw + 0.08), 0), top = y + (hw > 2 ? 0.75 : 0.45);
      B.tint(WOOD_D, 0.85 + ((k + s) & 1) * 0.12);
      B.column('holz', q[0], -3.4, q[2], 0.2, 0.17, top + 3.4, 7, true);
    }
    if (p.id !== 'haupt') continue;
    // Poller an beiden Kanten, Ladung am Stegkopf (nur auf den ersten 40 m: das Ende bleibt frei zum Anlegen)
    for (let u = 9; u < len - 15; u += 11.5) for (const s of [-1, 1]) {
      const q = P(u, s * (hw - 0.55), y);
      put(c, 'poller', q[0], q[1], q[2], c.rnd() * 6, 0.5);
      out.pierBlockers.push({ x: c.sink.ox + q[0], z: c.sink.oz + q[2], r: 0.36, low: 0.9 });
    }
    for (const [u, o, kind, s] of [[5, 1.5, 'kiste', 1], [6.1, 1.55, 'fass', 0.95], [16, -1.5, 'kiste', 0.9], [17, -1.45, 'kiste', 0.8], [27, 1.5, 'fass', 1], [28, 1.4, 'fass', 0.9], [38, -1.5, 'kiste', 1]] as const) {
      const q = P(u, o, y);
      put(c, kind, q[0], q[1], q[2], u, s);
      out.pierBlockers.push({ x: c.sink.ox + q[0], z: c.sink.oz + q[2], r: 0.5 * s, low: 1.0 });
    }
    lanternAt(c, P(1.5, hw + 0.08, 0)[0], y + 2.6, P(1.5, hw + 0.08, 0)[2], true);
    lanternAt(c, P(len - 16, -hw - 0.08, 0)[0], y + 2.6, P(len - 16, -hw - 0.08, 0)[2], true);
  }
}

function crane(c: PropsCtx): void {
  const B = c.B, [x, z] = ANKER_SPOTS.kran, y = gh(c.H, x, z), yaw = Math.atan2(-0.86, -0.5), dx = Math.sin(yaw), dz = Math.cos(yaw);
  B.tint(STONE);
  B.box('stein', x, y - 0.5, z, 2.6, 1.3, 2.6, yaw);
  B.tint(WOOD_D);
  B.box('holz', x, y + 0.8, z, 0.42, 8.2, 0.42, yaw);
  B.box('holz', x + dx * 2.2, y + 8.3, z + dz * 2.2, 0.3, 0.32, 8.2, yaw);
  B.box('holz', x + dx * 1.6, y + 6.6, z + dz * 1.6, 0.2, 0.22, 4.6, yaw, 0, -0.78);
  B.box('holz', x - dx * 0.9, y + 6.9, z - dz * 0.9, 0.2, 0.22, 2.6, yaw, 0, 0.9);
  // Winde und Tretrad am Fuß
  B.tint(WOOD);
  B.box('holz', x - dx * 0.9, y + 0.8, z - dz * 0.9, 1.5, 1.2, 0.5, yaw);
  B.tint([0.2, 0.18, 0.15]);
  B.box('holz', x + dx * 5.8, y + 3.6, z + dz * 5.8, 0.05, 4.7, 0.05);
  put(c, 'kiste', x + dx * 5.8, y + 2.7, z + dz * 5.8, yaw + 0.4, 1.0);
  round(c, x, z, 1.7);
  cluster(c, x - 4, z + 3.5, 4);
  put(c, 'anker', x + 4.4, y + 0.1, z - 1.5, 0.6, 1.15, { pitch: -0.42 });
  put(c, 'kiste', x + 4.6, y, z - 0.6, 0.6, 1.1);
  boxB(c, x + 4.5, z - 1.0, 2.6, 1.6, 0.6, 1.2);
}

/** Schmugglerhöhle: überlappende Felsbögen über dem Pfad (Seitenfelsen + Deckfelsen), innen Laterne, Kisten und Fässer */
function cave(c: PropsCtx): void {
  const trail = ANKER_LANES.find((l) => l.id === 'schmugglerpfad')!;
  // Abschnitt um die Höhle: Punkte entlang des Pfads im Umkreis des Höhlen-Orts
  const [hx, hz] = ANKER_SPOTS.hoehle, pts: [number, number][] = [];
  for (let i = 1; i < trail.pts.length; i++) {
    const a = trail.pts[i - 1], b = trail.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(l / 3.3);
    for (let k = 0; k < n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.abs(x - (hx - 6)) < 11.5 && Math.abs(z - hz) < 12) pts.push([x, z]); }
  }
  const r = c.rnd;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i], q = pts[Math.min(pts.length - 1, i + 1)], p = pts[Math.max(0, i - 1)];
    const tx = q[0] - p[0], tz = q[1] - p[1], tl = Math.hypot(tx, tz) || 1, nx = -tz / tl, nz = tx / tl, g = gh(c.H, x, z);
    for (const s of [-1, 1]) {
      const sc = 2.0 + r() * 0.35, off = 2.05 + 1.45 * sc, sx = x + nx * s * off, sz = z + nz * s * off;
      put(c, 'fels', sx, Math.min(g, gh(c.H, sx, sz)) - 1.3, sz, r() * 6.28, sc, { sy: sc * (1.05 + r() * 0.25) });
      c.sink.blockers.push({ x: c.sink.ox + sx, z: c.sink.oz + sz, r: 1.3 * sc, camTop: g + 6 });
    }
    const st = 2.75 + r() * 0.3;
    put(c, 'fels', x + nx * (r() - 0.5) * 0.8, g + 3.55, z + nz * (r() - 0.5) * 0.8, r() * 6.28, st, { sy: st * 0.52, roll: (r() - 0.5) * 0.2 });
    // zweite Lage: Flankenfelsen außen und ein Deckfels dazwischen (überlappend, kein Himmel zwischen den Bögen)
    for (const s of [-1, 1]) {
      const sc = 2.2 + r() * 0.6, off = 7.4 + r() * 1.4, sx = x + nx * s * off + (tx / tl) * 1.6, sz = z + nz * s * off + (tz / tl) * 1.6;
      put(c, 'fels', sx, Math.min(g, gh(c.H, sx, sz)) - 1.6, sz, r() * 6.28, sc, { sy: sc * (0.8 + r() * 0.3) });
      c.sink.blockers.push({ x: c.sink.ox + sx, z: c.sink.oz + sz, r: 1.25 * sc });
      const s2 = 2.3 + r() * 0.4;
      put(c, 'fels', x + nx * s * 3.4 + (tx / tl) * 1.6, g + 4.6, z + nz * s * 3.4 + (tz / tl) * 1.6, r() * 6.28, s2, { sy: s2 * 0.6, roll: s * 0.35 });
    }
    c.sink.ceilings.push({ poly: [[x - 4.5, z - 4.5], [x + 4.5, z - 4.5], [x + 4.5, z + 4.5], [x - 4.5, z + 4.5]], y0: g + 3.5, y1: g + 9 });
    if (i === Math.floor(pts.length / 2)) {
      // Schmugglerlager in der Mitte: Kisten, Fässer, Laterne auf einer Kiste
      const bx = x + nx * 1.45, bz = z + nz * 1.45, by = gh(c.H, bx, bz);
      put(c, 'kiste', bx, by, bz, 0.3, 1.0);
      put(c, 'kiste', bx - tx / tl * 1.0, by, bz - tz / tl * 1.0, 1.1, 0.85);
      put(c, 'fass', bx + tx / tl * 1.0, by, bz + tz / tl * 1.0, 0, 1.0);
      put(c, 'fass', x - nx * 1.5, gh(c.H, x - nx * 1.5, z - nz * 1.5), z - nz * 1.5, 2, 0.9);
      boxB(c, bx, bz, 3.0, 1.0, Math.atan2(-tz, tx), 1.0);
      round(c, x - nx * 1.5, z - nz * 1.5, 0.42, 1.0);
      lanternAt(c, bx, by + 0.92, bz, false);
      c.sink.glows.push({ kind: 'lamp', x: x - nx * 1.2, y: g + 2.4, z: z - nz * 1.2, ground: g, size: 0.3 });
    }
  }
}

/** Eingebettete Felsen an Steilhängen (> 35°) von Grat, Nordklippe und Kap – nichts gedehnt, alles gefasst */
function* cliffRocks(c: PropsCtx): Generator<void, void> {
  const r = c.rnd;
  let n = 0;
  for (let z = -196; z <= 104 && n < 280; z += 4.6) {
    for (let x = -212; x <= 150 && n < 280; x += 4.6) {
      const px = x + (r() - 0.5) * 4, pz = z + (r() - 0.5) * 4, y = gh(c.H, px, pz, -9);
      if (y < 0.6 || r() > 0.8) continue;
      const sl = slopeAt(c.H, px, pz);
      if (sl < 0.7) continue;
      if (pointInPoly(ANKER_TOWN_BASE, px, pz) && polyDist(ANKER_TOWN_BASE, px, pz) > 3) continue;
      if (wayGap(px, pz) < 3.2 || c.inLot(px, pz)) continue;
      const s = 0.8 + r() * 1.25, sy = s * (0.7 + r() * 0.55);
      put(c, 'fels', px, y - 3.0 * sy * 0.38, pz, r() * 6.28, s, { sy, pitch: (r() - 0.5) * 0.3, roll: (r() - 0.5) * 0.3 });
      if (s > 1.1) c.sink.blockers.push({ x: c.sink.ox + px, z: c.sink.oz + pz, r: 1.15 * s });
      n++;
    }
    yield;
  }
  // Fuß der Felsnadeln und Riff-Brocken
  for (const [sx, sz, h] of ANKER_SPOTS.stacks) for (let k = 0; k < 3; k++) {
    const a = r() * 6.28, d = 3 + h * 0.25, px = sx + Math.cos(a) * d, pz = sz + Math.sin(a) * d, s = 1.2 + r();
    put(c, 'fels', px, Math.max(-2.2, gh(c.H, px, pz, -2.2)) - 0.9 * s, pz, r() * 6.28, s, { sy: s * (0.8 + r() * 0.5) });
  }
}

/** Markt, Kai, Bastion, Lagune, Wrack, Patios, Laternen und Schilder */
export function* propSteps(c: PropsCtx): Generator<void, PropsOut> {
  const B = c.B, Hh = c.H, r = c.rnd;
  const out: PropsOut = { pierBlockers: [], fountain: [0, 0, 0], crystal: [0, 0, 0] };
  piers(c, out);
  yield;
  // ---- Markt: Löwenbrunnen, Gewürzstände ----
  {
    const [fx, fz] = ANKER_SPOTS.brunnen, fy = gh(Hh, fx, fz);
    put(c, 'fontaene', fx, fy, fz, 0, 1);
    out.fountain = [fx, fy, fz];
    round(c, fx, fz, 2.3);
    for (const [sx, sz, yaw] of ANKER_STALLS) {
      const y = gh(Hh, sx, sz);
      put(c, 'gewuerzstand', sx, y, sz, yaw, 1.05);
      boxB(c, sx, sz, 2.9, 1.5, yaw);
      // Säcke und Körbe neben dem Stand (Kisten/Fässer in klein)
      put(c, 'fass', sx + Math.cos(yaw) * 2.0, y, sz - Math.sin(yaw) * 2.0, yaw, 0.6);
      put(c, 'kiste', sx - Math.cos(yaw) * 2.0, y, sz + Math.sin(yaw) * 2.0, yaw + 0.3, 0.62);
    }
  }
  crane(c);
  yield;
  // ---- Kai: Poller entlang der Kaimauer, Kisten, Fässer, Karren ----
  for (let i = 1; i < ANKER_QUAY.length; i++) {
    const a = ANKER_QUAY[i - 1], b = ANKER_QUAY[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    for (let u = 5; u < l - 3; u += 12) {
      let px = a[0] + ux * u - uz * 1.6, pz = a[1] + uz * u + ux * 1.6;
      if (gh(Hh, px, pz) < 0.9) { px = a[0] + ux * u + uz * 1.6; pz = a[1] + uz * u - ux * 1.6; }
      const y = gh(Hh, px, pz);
      if (y < 0.9 || ANKER_PIERS.some((p) => Math.hypot(p.ax - px, p.az - pz) < 4.5)) continue;
      put(c, 'poller', px, y, pz, r() * 6, 0.55);
      round(c, px, pz, 0.38, 0.9);
    }
  }
  for (const [x, z] of ANKER_SPOTS.barrels) cluster(c, x, z, 3 + Math.floor(r() * 3));
  for (const [x, z] of ANKER_SPOTS.carts) {
    if (c.inLot(x, z)) continue;
    const yaw = r() * 6.28;
    put(c, 'karren', x, gh(Hh, x, z), z, yaw, 0.8);
    boxB(c, x, z, 3.4, 1.5, yaw, 1.3);
  }
  yield;
  // ---- Bastion: Kanonen, massiver Anker, Pulverfässer ----
  for (const [x, y, z, th] of c.cannons) { put(c, 'kanone', x, y, z, th + Math.PI / 2, 1.1); round(c, x, z, 0.95, 1.2); }
  if (c.anchor) {
    const [x, y, z, yaw] = c.anchor;
    put(c, 'anker', x, y + 0.25, z, yaw, 1.6, { pitch: -1.32 });
    boxB(c, x, z, 3.4, 4.2, yaw, 0.8);
    for (let k = 0; k < 3; k++) { const px = x + 5 + k * 1.0, pz = z + 1.5 - (k % 2) * 0.9; put(c, 'fass', px, y, pz, k, 0.95); round(c, px, pz, 0.42, 1.0); }
  }
  for (const [x, y, z] of c.lanterns) lanternAt(c, x, y, z, false);
  // ---- Lagune: Ruderboot, Treibholz, Wurzeln, Stämme; Wrack am Riff ----
  {
    const [bx, bz] = ANKER_SPOTS.ruderboot, by = gh(Hh, bx, bz);
    put(c, 'ruderboot', bx, by - 0.12, bz, 0.7, 1.0, { roll: 0.16 });
    boxB(c, bx, bz, 4.2, 1.6, 0.7, 1.0);
    put(c, 'anker', bx - 3.2, by - 0.15, bz + 3.6, 2.2, 0.9, { pitch: -1.25 });
    cluster(c, bx + 3.6, bz + 2.4, 3);
    let n = 0;
    for (let k = 0; k < 400 && n < 16; k++) {
      const x = -152 + r() * 56, z = -112 + r() * 96, y = gh(Hh, x, z, -9);
      if (y < 0.35 || y > 2.0 || slopeAt(Hh, x, z) > 0.3 || wayGap(x, z) < 1.5 || c.inLot(x, z)) continue;
      const kind: HarborAsset = n % 3 === 0 ? 'treibholz' : n % 3 === 1 ? 'wurzel' : 'baumstamm', s = 0.7 + r() * 0.5;
      put(c, kind, x, y - 0.18 * s, z, r() * 6.28, s);
      round(c, x, z, 1.0 * s, 1.1);
      n++;
    }
    const [wx, wz] = ANKER_SPOTS.wrack;
    put(c, 'wrack', wx, -2.6, wz, 0.6, 0.85, { pitch: 0.1, roll: 0.24 });
  }
  yield;
  cave(c);
  yield;
  yield* cliffRocks(c);
  // ---- Patios: Terrakotta-Boden, Pflanzkübel, Bank ----
  for (const p of c.layout.patios) {
    let cx = 0, cz = 0;
    for (const [x, z] of p.poly) { cx += x; cz += z; }
    cx /= p.poly.length; cz /= p.poly.length;
    const y = gh(Hh, cx, cz) + 0.05;
    B.tint([0.56, 0.44, 0.38]);
    for (let i = 0; i < p.poly.length; i++) { const a = p.poly[i], b = p.poly[(i + 1) % p.poly.length]; B.tri('terrakotta', [cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], 0, 1, 0); }
    addAnkerFloor(p.poly, y);
    B.tint(CORAL);
    B.column('koralle', cx, y, cz, 1.05, 0.95, 0.55, 8, false);
    B.tint([0.3, 0.24, 0.18]);
    B.column('koralle', cx, y + 0.5, cz, 0.85, 0.85, 0.02, 8, true);
    round(c, cx, cz, 1.1, 0.6);
    put(c, 'fass', cx + 2.2, y, cz + 0.4, 1, 0.8);
  }
  // alle Böden stehen fest: Gelände darunter absenken (vor Kanten-Dressing und Geländenetz)
  sinkAnkerGround();
  yield;
  // ---- Kanten-Dressing: Laternen, Schilder, Fässer und Kisten an Hauswänden ----
  let li = 0;
  for (const l of c.layout.lots) {
    if (l.kind !== 'haus' && l.kind !== 'kontor' && l.kind !== 'huette' && l.kind !== 'hafenamt' && l.kind !== 'palast') continue;
    const a = l.poly[0], b = l.poly[1], ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez);
    if (el < 4) continue;
    let nx = ez / el, nz = -ex / el;
    if (nx * ((a[0] + b[0]) / 2 - l.x) + nz * ((a[1] + b[1]) / 2 - l.z) < 0) { nx = -nx; nz = -nz; }
    const at = (t: number, o: number): [number, number] => [a[0] + ex * t + nx * o, a[1] + ez * t + nz * o];
    const q = r();
    if (l.kind !== 'huette' && li++ % 3 === 0) {
      // Wandlaterne am Ausleger neben dem Portal
      const [x, z] = at(0.5 + (el > 9 ? 2.4 / el : 0.3), 0.5), y = gh(Hh, x, z) + 2.9;
      B.tint(WOOD_D, 0.6);
      B.box('holz', x - nx * 0.25, y + 0.5, z - nz * 0.25, 0.05, 0.05, 0.6, Math.atan2(nx, nz));
      lanternAt(c, x, y, z, false);
    }
    if (l.kind === 'kontor' || (l.kind === 'haus' && q < 0.22)) {
      // Ladenschild quer zur Wand
      const [x, z] = at(0.22, 0.62), y = gh(Hh, x, z) + 3.0;
      B.tint(WOOD_D, 0.7);
      B.box('holz', x - nx * 0.3, y + 0.74, z - nz * 0.3, 0.05, 0.05, 1.3, Math.atan2(nx, nz));
      B.tint([0.3 + r() * 0.4, 0.26 + r() * 0.3, 0.2 + r() * 0.25]);
      B.box('holz', x, y, z, 0.06, 0.68, 0.95, Math.atan2(nx, nz));
    }
    if (q > 0.45) {
      const [x, z] = at(0.12 + r() * 0.76, 0.75);
      if (!c.inLot(x, z) && wayGap(x, z) > -0.9 && slopeAt(Hh, x, z) < 0.25) cluster(c, x, z, 1 + Math.floor(r() * 2));
    }
  }
  // ---- Faji-Kristall auf dem Domplatz: Sockel aus Korallenstein ----
  {
    const [kx, kz] = ANKER_SPOTS.kristall, ky = gh(Hh, kx, kz);
    B.tint(CORAL);
    B.column('koralle', kx, ky, kz, 1.7, 1.55, 0.35, 8, true);
    B.column('koralle', kx, ky + 0.35, kz, 1.15, 1.0, 0.45, 8, true);
    B.tint(STONE);
    for (let k = 0; k < 4; k++) { const a = k * (Math.PI / 2) + Math.PI / 4; B.box('stein', kx + Math.cos(a) * 2.3, ky, kz + Math.sin(a) * 2.3, 0.5, 2.4, 0.5, a); round(c, kx + Math.cos(a) * 2.3, kz + Math.sin(a) * 2.3, 0.4); }
    round(c, kx, kz, 1.5, 0.9);
    out.crystal = [kx, ky + 2.4, kz];
    c.sink.glows.push({ kind: 'lamp', x: kx, y: ky + 2.4, z: kz, ground: ky, size: 0.7 });
  }
  return out;
}

/** Palmenhain an der Lagune, Küstenpalmen, Dschungel auf dem Grat, Farne an Mauerkanten und in den Patios */
export function* floraSteps(veg: Scatter, c: PropsCtx): Generator<void, void> {
  const Hh = c.H, r = c.rnd;
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, d: number) => { for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < d + t[2]) return false; return true; };
  const inTown = (x: number, z: number) => pointInPoly(ANKER_TOWN_BASE, x, z) || polyDist(ANKER_TOWN_BASE, x, z) < 2.5;
  const tree = (flora: 'palme' | 'laubbaum' | 'banane', x: number, z: number, s: number) => {
    const y = gh(Hh, x, z);
    veg.add(coastFloraProto(flora, Math.floor(r() * 6)), x, y - 0.15, z, r() * 6.28, s, s * (0.9 + r() * 0.25), 0, (r() - 0.5) * (flora === 'palme' ? 0.34 : 0.1), 0.92 + r() * 0.16);
    taken.push([x, z, flora === 'banane' ? 0.8 : 1.3]);
    if (flora !== 'banane') c.sink.blockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r: 0.42 });
  };
  // dichter Palmenhain an der Lagune und auf dem West-Arm
  let n = 0;
  for (let k = 0; k < 2600 && n < 64; k++) {
    const x = -156 + r() * 62, z = -160 + r() * 150, y = gh(Hh, x, z, -9);
    if (y < 0.95 || y > 4.2 || slopeAt(Hh, x, z) > 0.4 || inTown(x, z) || wayGap(x, z) < 1.2 || !free(x, z, 1.7)) continue;
    tree('palme', x, z, 0.95 + r() * 0.5);
    n++;
  }
  yield;
  // Küstenpalmen rund um die Insel
  n = 0;
  for (let k = 0; k < 3000 && n < 46; k++) {
    const x = -210 + r() * 360, z = -196 + r() * 300, y = gh(Hh, x, z, -9);
    if (y < 1.0 || y > 3.4 || slopeAt(Hh, x, z) > 0.35 || inTown(x, z) || wayGap(x, z) < 1.2 || c.inLot(x, z) || !free(x, z, 2.6)) continue;
    tree('palme', x, z, 0.9 + r() * 0.45);
    n++;
  }
  yield;
  // Dschungel auf Grat und Hängen (außerhalb der Stadt): Laubbäume, Palmen, Bananenstauden
  n = 0;
  for (let k = 0; k < 6000 && n < 120; k++) {
    const x = -200 + r() * 345, z = -60 + r() * 165, y = gh(Hh, x, z, -9);
    if (y < 3.2 || slopeAt(Hh, x, z) > 0.62 || inTown(x, z) || wayGap(x, z) < 1.4 || c.inLot(x, z) || !free(x, z, 2.2)) continue;
    const q = r();
    tree(q < 0.22 ? 'laubbaum' : q < 0.8 ? 'palme' : 'banane', x, z, 0.85 + r() * 0.5);
    n++;
    if ((n & 31) === 0) yield;
  }
  yield;
  // Farne: Dschungelboden, Pfadränder, Mauerkanten der Stadt
  const farn = (x: number, z: number, s: number) => veg.add(coastFloraProto('farn', Math.floor(r() * 2)), x, gh(Hh, x, z) - 0.04, z, r() * 6.28, s, s, 0, 0, 0.85 + r() * 0.25);
  n = 0;
  for (let k = 0; k < 5000 && n < 230; k++) {
    const x = -205 + r() * 350, z = -120 + r() * 225, y = gh(Hh, x, z, -9);
    if (y < 2.2 || slopeAt(Hh, x, z) > 0.75 || inTown(x, z) || wayGap(x, z) < 0.3 || c.inLot(x, z)) continue;
    farn(x, z, 0.8 + r() * 0.9);
    n++;
  }
  yield;
  for (const l of c.layout.lots) {
    const P = l.poly, m = P.length;
    for (let i = 0; i < m; i++) {
      if (r() < 0.45) continue;
      const a = P[i], b = P[(i + 1) % m], t = 0.1 + r() * 0.8, ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
      let nx = ez / el, nz = -ex / el;
      if (nx * ((a[0] + b[0]) / 2 - l.x) + nz * ((a[1] + b[1]) / 2 - l.z) < 0) { nx = -nx; nz = -nz; }
      const x = a[0] + ex * t + nx * 0.32, z = a[1] + ez * t + nz * 0.32;
      if (c.inLot(x, z) || wayGap(x, z) < -1.2) continue;
      farn(x, z, 0.55 + r() * 0.5);
    }
  }
  for (const p of c.layout.patios) {
    let cx = 0, cz = 0;
    for (const [x, z] of p.poly) { cx += x; cz += z; }
    cx /= p.poly.length; cz /= p.poly.length;
    veg.add(coastFloraProto('palme', Math.floor(r() * 6)), cx, gh(Hh, cx, cz) + 0.4, cz, r() * 6.28, 0.8, 0.8, 0, 0.08);
    for (let k = 0; k < 3; k++) farn(cx + Math.cos(k * 2.1) * 0.6, cz + Math.sin(k * 2.1) * 0.6, 0.7);
  }
  yield;
  // Strandgras an Dünen und Lagunenufer
  const gp = [coastGrassProto(0), coastGrassProto(1)];
  n = 0;
  for (let k = 0; k < 5000 && n < 260; k++) {
    const x = -210 + r() * 360, z = -196 + r() * 300, y = gh(Hh, x, z, -9), g = gp[n & 1];
    if (!g || y < 0.9 || y > 3.0 || slopeAt(Hh, x, z) > 0.4 || inTown(x, z) || wayGap(x, z) < 0.4 || c.inLot(x, z)) continue;
    veg.add(g, x, y - 0.03, z, r() * 6.28, 0.8 + r() * 0.7);
    n++;
  }
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ'), _p = new Vector3(), _s = new Vector3();
/** Arten, die man nur aus der Nähe sieht (Einrichtung): Sichtweite in Metern */
const NEAR: Partial<Record<HarborAsset, number>> = { krug: 45, hocker: 70, tisch: 90, tresen: 110, amboss: 90, esse: 130, fass: 170, kiste: 170, poller: 200, gewuerzstand: 220, karren: 220, anker: 220, treibholz: 220, wurzel: 220, baumstamm: 220, brunnen: 200, kanone: 260 };

/** Instanz-Netze je Art und Kachel (alle Modelle teilen ein Programm: gleiche Karten-Belegung, immer instanziert) */
export function buildProps(parent: Group, models: Map<HarborAsset, ModelPart[]>, places: readonly PropPlace[], tile = 80): { mesh: InstancedMesh; near: number }[] {
  const bins = new Map<string, PropPlace[]>();
  for (const p of places) {
    const near = NEAR[p.kind] ?? 0, key = near ? `${p.kind}|${Math.floor(p.x / tile)}|${Math.floor(p.z / tile)}` : p.kind;
    (bins.get(key) ?? bins.set(key, []).get(key)!).push(p);
  }
  const out: { mesh: InstancedMesh; near: number }[] = [];
  for (const [key, list] of bins) {
    const kind = key.split('|')[0] as HarborAsset;
    for (const part of models.get(kind) ?? []) {
      const im = new InstancedMesh(part.geo, part.mat, list.length);
      list.forEach((p, i) => {
        _q.setFromEuler(_e.set(p.pitch ?? 0, p.yaw, p.roll ?? 0));
        _m.compose(_p.set(p.x, p.y, p.z), _q, _s.set(p.s, p.sy ?? p.s, p.s));
        im.setMatrixAt(i, _m);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = kind !== 'krug';
      im.receiveShadow = true;
      im.userData.noOutline = true;
      im.matrixAutoUpdate = false;
      im.name = `anker:${key}`;
      parent.add(im);
      out.push({ mesh: im, near: NEAR[kind] ?? 0 });
    }
  }
  return out;
}
