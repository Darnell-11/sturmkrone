// Ankerglück 4.9.6e: Mauerwerk der Großinsel – Kaimauer und Stützmauern an den Terrassenkanten, die 189-m-Stadtmauer mit Wehrgang (Laufdecks,
// Zinnen, Aufgänge), Stadttor über der Kaprampe, Schlupfpforte, Wachturm, Kanonen-Bastion auf dem Festungs-Kap und die sechs Torbögen der Gassen.
// Alles Bruchstein (Poly-Haven-Satz) mit tiefem Fuß: nichts schwebt am Hang.
import { ANKER_GATE, ANKER_LANES, ANKER_SPOTS, ANKER_TERRACES, ANKER_WALL, segDist, type P2 } from '../../data/ankerIsland';
import type { Blocker, Deck } from '../islandGround';
import { addAnkerFloor } from './ankerField';
import { type Batch, type RGB, type V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink } from './ankerTown';

type P = readonly [number, number];
type H = (x: number, z: number) => number;

const STONE: RGB = [0.56, 0.52, 0.45], STONE_D: RGB = [0.46, 0.43, 0.38], COPING: RGB = [0.68, 0.64, 0.55];
const TILE: RGB = [0.44, 0.3, 0.25];

/** Wall-Laufhöhe über Grund, Dicke, Brüstung */
export const WALL = { h: 5.4, th: 2.6, par: 1.1, parTh: 0.5 } as const;

const lerp2 = (a: P, b: P, t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const gh = (Hh: H, x: number, z: number, sea = -3) => { const v = Hh(x, z); return Number.isFinite(v) ? v : sea; };

/** Plattform der Kanonen-Bastion (Mitte, Laufhöhe, Drehung, halbe Maße; Landseite = lokal +z) für die Ausstattung */
export interface BastionFrame { x: number; y: number; z: number; yaw: number; hw: number; hd: number }
export interface FortOut { cannons: [number, number, number, number][]; anchor: [number, number, number, number] | null; lanterns: [number, number, number][]; bastion: BastionFrame | null }

/** Lage im Raum: lokales (x, y, z) mit Drehung um y wie `rotation.y` */
export function xform(x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {
    P: (lx: number, ly: number, lz: number): V3 => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c],
    N: (lx: number, ly: number, lz: number): V3 => [lx * c + lz * s, ly, -lx * s + lz * c],
  };
}

/**
 * Mauerscheibe mit Rundbogen-Durchgang: Breite W (lokal x), Höhe H, Dicke dep (lokal z, Durchgang entlang z), Öffnung 2R breit, Kämpfer bei ys.
 * Der Fuß reicht `foot` unter y.
 */
export function archSlab(B: Batch, mat: string, x: number, y: number, z: number, yaw: number, W: number, Hh: number, R: number, ys: number, dep: number, foot = 1.8): void {
  const T = xform(x, y, z, yaw), hw = W / 2, hd = dep / 2, N = 12;
  const q = (a: V3, b: V3, c: V3, d: V3, n: V3) => B.quad(mat, a, b, c, d, n[0], n[1], n[2]);
  for (const zz of [hd, -hd]) {
    const n = T.N(0, 0, zz > 0 ? 1 : -1);
    for (const s of [-1, 1]) {
      q(T.P(s * hw, -foot, zz), T.P(s * R, -foot, zz), T.P(s * R, ys, zz), T.P(s * hw, ys, zz), n);
      q(T.P(s * hw, ys, zz), T.P(s * R, ys, zz), T.P(s * R, Hh, zz), T.P(s * hw, Hh, zz), n);
    }
    for (let i = 0; i < N; i++) {
      const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N);
      q(T.P(R * Math.cos(t0), ys + R * Math.sin(t0), zz), T.P(R * Math.cos(t1), ys + R * Math.sin(t1), zz), T.P(R * Math.cos(t1), Hh, zz), T.P(R * Math.cos(t0), Hh, zz), n);
    }
  }
  for (let i = 0; i < N; i++) {
    const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N), tm = (t0 + t1) / 2;
    q(T.P(R * Math.cos(t0), ys + R * Math.sin(t0), hd), T.P(R * Math.cos(t1), ys + R * Math.sin(t1), hd), T.P(R * Math.cos(t1), ys + R * Math.sin(t1), -hd), T.P(R * Math.cos(t0), ys + R * Math.sin(t0), -hd),
      T.N(-Math.cos(tm), -Math.sin(tm), 0));
  }
  for (const s of [-1, 1]) {
    q(T.P(s * R, -foot, hd), T.P(s * R, ys, hd), T.P(s * R, ys, -hd), T.P(s * R, -foot, -hd), T.N(-s, 0, 0));
    q(T.P(s * hw, -foot, hd), T.P(s * hw, Hh, hd), T.P(s * hw, Hh, -hd), T.P(s * hw, -foot, -hd), T.N(s, 0, 0));
  }
  q(T.P(-hw, Hh, hd), T.P(hw, Hh, hd), T.P(hw, Hh, -hd), T.P(-hw, Hh, -hd), [0, 1, 0]);
}

/** Abstand zur nächsten Gasse/Treppe (ohne Pfad), abzüglich ihrer halben Breite */
function laneGap(x: number, z: number): number {
  let m = Infinity;
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    for (let i = 1; i < L.pts.length; i++) m = Math.min(m, segDist(x, z, L.pts[i - 1][0], L.pts[i - 1][1], L.pts[i][0], L.pts[i][1]) - L.hw);
  }
  return m;
}

/**
 * Kaimauer und Stützmauern: an jeder Terrassenkante, hinter der das Gelände mehr als 0,7 m tiefer liegt, steht eine Bruchsteinmauer vor der
 * Böschung (Kai: 1 m, sonst 0,5 m), oben mit Deckplatten bündig zur Terrasse (dort gilt die Terrassenhöhe auch als Laufhöhe) und – außer am Kai –
 * mit einer niedrigen Brüstung. Gassen und Treppen bleiben offen.
 */
export function* edgeWallSteps(B: Batch, sink: AnkerSink, Hh: H, lots: AnkerLayout['lots'], inLot: (x: number, z: number) => boolean): Generator<void, void> {
  void lots;
  for (const T of ANKER_TERRACES) {
    const poly = T.poly, n = poly.length, kai = T.id === 'kai';
    let ar = 0;
    for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; }
    const sg = ar > 0 ? 1 : -1, off = kai ? 1.0 : 0.5, par = kai ? 0 : 0.9;
    const nrm = (i: number): [number, number] => { const a = poly[i], b = poly[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [(dz / l) * sg, (-dx / l) * sg]; };
    const miter = (i: number): [number, number] => {
      const n1 = nrm((i + n - 1) % n), n2 = nrm(i), k = 1 + n1[0] * n2[0] + n1[1] * n2[1];
      const s = Math.max(-2.2, Math.min(2.2, 1 / Math.max(0.25, k)));
      return [poly[i][0] + (n1[0] + n2[0]) * s * off, poly[i][1] + (n1[1] + n2[1]) * s * off];
    };
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n], ao = miter(i), bo = miter((i + 1) % n), [nx, nz] = nrm(i);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ns = Math.max(1, Math.round(L / 2));
      const yT = (x: number, z: number) => T.y + (T.gx ?? 0) * x + (T.gz ?? 0) * z;
      let prev = false;
      for (let k = 0; k < ns; k++) {
        const t0 = k / ns, t1 = (k + 1) / ns, p0 = lerp2(a, b, t0), p1 = lerp2(a, b, t1), o0 = lerp2(ao, bo, t0), o1 = lerp2(ao, bo, t1);
        const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2, y = yT(mx, mz);
        const out = Math.min(gh(Hh, mx + nx * (off + 0.9), mz + nz * (off + 0.9)), gh(Hh, mx + nx * (off + 2.2), mz + nz * (off + 2.2)));
        const need = y - out > 0.7 && laneGap(mx + nx * 0.5, mz + nz * 0.5) > 0.5 && !inLot(mx + nx * (off + 0.3), mz + nz * (off + 0.3));
        if (need) {
          const yB = Math.min(out, gh(Hh, mx + nx * off, mz + nz * off)) - (kai ? 0.6 : 1.6), yTop = y + par;
          B.tint(kai ? STONE_D : STONE);
          B.quad('stein', [o0[0], yB, o0[1]], [o1[0], yB, o1[1]], [o1[0], yTop, o1[1]], [o0[0], yTop, o0[1]], nx, 0, nz);
          if (!prev) B.quad('stein', [p0[0], yB, p0[1]], [o0[0], yB, o0[1]], [o0[0], yTop, o0[1]], [p0[0], yTop, p0[1]], -(b[0] - a[0]) / L, 0, -(b[1] - a[1]) / L);
          const pin = par ? 0.42 : 0;
          const i0: [number, number] = [o0[0] - nx * pin, o0[1] - nz * pin], i1: [number, number] = [o1[0] - nx * pin, o1[1] - nz * pin];
          // Deckplatten bündig zur Terrasse (Laufhöhe = Terrassenhöhe)
          B.tint(COPING);
          B.quad('koralle', [p0[0], y + 0.045, p0[1]], [p1[0], y + 0.045, p1[1]], [i1[0], y + 0.045, i1[1]], [i0[0], y + 0.045, i0[1]], 0, 1, 0);
          addAnkerFloor([p0, p1, i1, i0], y + 0.04);
          if (par) {
            B.tint(STONE);
            B.quad('stein', [i0[0], y, i0[1]], [i1[0], y, i1[1]], [i1[0], yTop, i1[1]], [i0[0], yTop, i0[1]], -nx, 0, -nz);
            B.tint(COPING);
            B.quad('koralle', [i0[0] - nx * 0.05, yTop, i0[1] - nz * 0.05], [i1[0] - nx * 0.05, yTop, i1[1] - nz * 0.05], [o1[0] + nx * 0.05, yTop, o1[1] + nz * 0.05], [o0[0] + nx * 0.05, yTop, o0[1] + nz * 0.05], 0, 1, 0);
            const dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz);
            sink.blockers.push({ x: sink.ox + (i0[0] + o1[0]) / 2, z: sink.oz + (i0[1] + o1[1]) / 2, r: Math.hypot(l, 0.42) / 2, hw: l / 2 + 0.05, hd: 0.21, yaw: Math.atan2(-dz, dx), top: yTop });
          }
        } else if (prev) {
          const yB = gh(Hh, p0[0] + nx * off, p0[1] + nz * off) - 1.6;
          B.tint(STONE);
          B.quad('stein', [p0[0], yB, p0[1]], [o0[0], yB, o0[1]], [o0[0], y + par, o0[1]], [p0[0], y + par, p0[1]], (b[0] - a[0]) / L, 0, (b[1] - a[1]) / L);
        }
        prev = need;
      }
      yield;
    }
  }
}

interface WallNode { x: number; z: number; yW: number; yG: number }

/** Stadtmauer entlang einer Linie: Körper, Wehrgang (Laufdeck), Brüstung mit Zinnen; gibt die Knoten zurück (Aufgänge, Tor) */
function wallRun(B: Batch, sink: AnkerSink, Hh: H, line: P2, cx: number, cz: number): WallNode[] {
  const nodes: WallNode[] = [];
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ns = Math.max(1, Math.round(L / 7));
    for (let k = i === 1 ? 0 : 1; k <= ns; k++) { const p = lerp2(a, b, k / ns), g = gh(Hh, p[0], p[1], 0); nodes.push({ x: p[0], z: p[1], yG: g, yW: g + WALL.h }); }
  }
  // Wehrgang glätten: höchstens 30 % Steigung zwischen Knoten
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < nodes.length; i++) {
    for (const j of [i - 1, i + 1]) if (nodes[j]) { const d = Math.hypot(nodes[j].x - nodes[i].x, nodes[j].z - nodes[i].z); nodes[i].yW = Math.max(nodes[i].yW, nodes[j].yW - d * 0.3); }
  }
  const th = WALL.th / 2;
  // Knicke: 0,9 m vor und hinter jedem Knick läuft der Wehrgang eben – im Überlappungs-Keil zweier geneigter Platten wich die Laufhöhe sonst
  // bis 0,19 m von der sichtbaren Platte ab
  const bend = (i: number): boolean => {
    const p = nodes[i - 1], c = nodes[i], q = nodes[i + 1];
    if (!p || !q) return false;
    const d = Math.atan2(q.x - c.x, q.z - c.z) - Math.atan2(c.x - p.x, c.z - p.z);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.05;
  };
  const FLAT = 0.9, pieces: [WallNode, WallNode, boolean, boolean][] = [];
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    const at = (t: number, yW: number): WallNode => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yG: a.yG + (b.yG - a.yG) * t, yW });
    const pts = [a];
    if (L > 3.2 && bend(i - 1)) pts.push(at(FLAT / L, a.yW));
    if (L > 3.2 && bend(i)) pts.push(at(1 - FLAT / L, b.yW));
    pts.push(b);
    for (let k = 1; k < pts.length; k++) pieces.push([pts[k - 1], pts[k], i === 1 && k === 1, i === nodes.length - 1 && k === pts.length - 1]);
  }
  for (const [a, b, first, last] of pieces) {
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    let nx = uz, nz = -ux;
    if (nx * ((a.x + b.x) / 2 - cx) + nz * ((a.z + b.z) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
    const yB = Math.min(a.yG, b.yG, gh(Hh, a.x + nx * th, a.z + nz * th, 0), gh(Hh, b.x + nx * th, b.z + nz * th, 0), gh(Hh, a.x - nx * th, a.z - nz * th, 0)) - 2;
    const O = (p: WallNode, o: number, y: number): V3 => [p.x + nx * o, y, p.z + nz * o];
    const pi = th - WALL.parTh;
    B.tint(STONE);
    B.quad('stein', O(a, th, yB), O(b, th, yB), O(b, th, b.yW + WALL.par), O(a, th, a.yW + WALL.par), nx, 0, nz);
    B.quad('stein', O(a, -th, yB), O(b, -th, yB), O(b, -th, b.yW), O(a, -th, a.yW), -nx, 0, -nz);
    B.quad('stein', O(a, pi, a.yW), O(b, pi, b.yW), O(b, pi, b.yW + WALL.par), O(a, pi, a.yW + WALL.par), -nx, 0, -nz);
    B.tint(COPING);
    B.quad('koralle', O(a, -th, a.yW), O(b, -th, b.yW), O(b, pi, b.yW), O(a, pi, a.yW), 0, 1, 0);
    B.quad('koralle', O(a, pi, a.yW + WALL.par), O(b, pi, b.yW + WALL.par), O(b, th, b.yW + WALL.par), O(a, th, a.yW + WALL.par), 0, 1, 0);
    // Zinnen
    B.tint(STONE);
    const nm = L < 1.2 ? 0 : Math.max(1, Math.round(L / 2.3));
    for (let k = 0; k < nm; k++) {
      const t = (k + 0.5) / nm, y = a.yW + (b.yW - a.yW) * t + WALL.par;
      B.box('stein', a.x + dx * t + nx * (th - WALL.parTh / 2), y, a.z + dz * t + nz * (th - WALL.parTh / 2), 1.15, 0.75, WALL.parTh, Math.atan2(-uz, ux), 1);
    }
    if (first) B.quad('stein', O(a, -th, yB), O(a, th, yB), O(a, th, a.yW + WALL.par), O(a, -th, a.yW), -ux, 0, -uz);
    if (last) B.quad('stein', O(b, -th, yB), O(b, th, yB), O(b, th, b.yW + WALL.par), O(b, -th, b.yW), ux, 0, uz);
    // Kollision: Körper (oben begehbar), Brüstung; Laufdeck
    const yaw = Math.atan2(-uz, ux), lo = Math.min(a.yW, b.yW), hi = Math.max(a.yW, b.yW);
    const body: Blocker = { x: sink.ox + (a.x + b.x) / 2, z: sink.oz + (a.z + b.z) / 2, r: Math.hypot(L, WALL.th) / 2, hw: L / 2, hd: th, yaw, top: lo - 0.05, camTop: hi + WALL.par };
    const parB: Blocker = { x: sink.ox + (a.x + b.x) / 2 + nx * (th - 0.2), z: sink.oz + (a.z + b.z) / 2 + nz * (th - 0.2), r: Math.hypot(L, 0.5) / 2, hw: L / 2, hd: 0.25, yaw, top: hi + WALL.par + 0.7 };
    sink.blockers.push(body, parB);
    const deck: Deck = { x: sink.ox + (a.x + b.x) / 2, z: sink.oz + (a.z + b.z) / 2, hw: th, hl: L / 2 + 0.05, yaw: Math.atan2(ux, uz), y0: a.yW, y1: b.yW, r2: (L / 2 + th + 1) ** 2 };
    sink.decks.push(deck);
  }
  return nodes;
}

/** Aufgang zum Wehrgang: Rampe mit Stufen an der Innenseite der Mauer, von `from` (unten) nach `to` (oben, auf Wehrgang-Höhe) */
function wallStair(B: Batch, sink: AnkerSink, Hh: H, fx: number, fz: number, tx: number, tz: number, yTop: number, w = 1.7): void {
  const dx = tx - fx, dz = tz - fz, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, px = -uz, pz = ux, y0 = gh(Hh, fx, fz, 0), n = Math.max(3, Math.round((yTop - y0) / 0.2));
  B.tint(STONE);
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n, y = y0 + ((yTop - y0) * (k + 1)) / n;
    const A = (t: number, o: number, yy: number): V3 => [fx + dx * t + px * o, yy, fz + dz * t + pz * o];
    B.quad('koralle', A(t0, -w / 2, y), A(t1, -w / 2, y), A(t1, w / 2, y), A(t0, w / 2, y), 0, 1, 0);
    // Laufhöhe = Tritt (das Deck darunter ist nur die Rampe: ohne die Tritt-Böden sanken die Füße bis 0,19 m in jede Stufe)
    addAnkerFloor([A(t0, -w / 2, y), A(t1, -w / 2, y), A(t1, w / 2, y), A(t0, w / 2, y)].map((q) => [q[0], q[2]] as [number, number]), y);
    B.quad('stein', A(t0, -w / 2, y0 - 1.5), A(t0, w / 2, y0 - 1.5), A(t0, w / 2, y), A(t0, -w / 2, y), -ux, 0, -uz);
    for (const s of [-1, 1]) B.quad('stein', A(t0, (s * w) / 2, y0 - 1.5), A(t1, (s * w) / 2, y0 - 1.5), A(t1, (s * w) / 2, y), A(t0, (s * w) / 2, y), px * s, 0, pz * s);
  }
  sink.decks.push({ x: sink.ox + (fx + tx) / 2, z: sink.oz + (fz + tz) / 2, hw: w / 2, hl: L / 2, yaw: Math.atan2(ux, uz), y0, y1: yTop, r2: (L / 2 + w) ** 2 });
}

/** Turm (quadratisch) mit Zinnenkranz, Schießscharten als dunkle Nischen, Zeltdach */
function tower(B: Batch, sink: AnkerSink, Hh: H, x: number, z: number, w: number, h: number, yaw: number, roof = true): number {
  let yB = Infinity, yG = -Infinity;
  for (const [ox, oz] of [[0, 0], [w / 2, w / 2], [-w / 2, w / 2], [w / 2, -w / 2], [-w / 2, -w / 2]]) { const g = gh(Hh, x + ox, z + oz, -1); yB = Math.min(yB, g); yG = Math.max(yG, g); }
  const top = yG + h;
  B.tint(STONE);
  B.box('stein', x, yB - 2, z, w, top - yB + 2, w, yaw, 1 | 2);
  B.tint(COPING);
  B.box('koralle', x, top, z, w + 0.5, 0.35, w + 0.5, yaw);
  B.tint(STONE);
  const T = xform(x, top + 0.35, z, yaw), hw = w / 2 + 0.1;
  for (let k = 0; k < 4; k++) for (const s of [-1, 0, 1]) {
    const a = (k * Math.PI) / 2, c = Math.cos(a), sn = Math.sin(a), lx = c * hw - sn * s * (w / 2 - 0.5), lz = sn * hw + c * s * (w / 2 - 0.5), p = T.P(lx, 0, lz);
    B.box('stein', p[0], p[1], p[2], 0.5, 0.9, 1.0, yaw + a, 1);
  }
  if (roof) {
    B.tint(TILE);
    const yr = top + 1.2, apex = T.P(0, 3.6, 0), r = w / 2 - 0.35;
    const c4 = [T.P(-r, 0.85, -r), T.P(r, 0.85, -r), T.P(r, 0.85, r), T.P(-r, 0.85, r)];
    void yr;
    for (let k = 0; k < 4; k++) { const a = c4[k], b = c4[(k + 1) % 4]; B.tri('ziegel', a, b, apex, (a[0] + b[0]) / 2 - x, 0.6, (a[2] + b[2]) / 2 - z); }
  }
  sink.blockers.push({ x: sink.ox + x, z: sink.oz + z, r: Math.hypot(w, w) / 2, hw: w / 2, hd: w / 2, yaw, camTop: top + 3 });
  return top;
}

/** Stadtmauer, Tor, Schlupfpforte, Wachturm, Bastion, Torbögen */
export function* fortSteps(B: Batch, sink: AnkerSink, Hh: H, layout: AnkerLayout): Generator<void, FortOut> {
  const cannons: [number, number, number, number][] = [], lanterns: [number, number, number][] = [];
  let anchor: [number, number, number, number] | null = null, bastion: BastionFrame | null = null;
  // ---- Stadtmauer (zwei Züge), Aufgänge ----
  const runs = ANKER_WALL.map((l) => wallRun(B, sink, Hh, l, 20, -30));
  yield;
  const [w1, w2] = runs;
  {
    // Aufgang 1: nördlich des Tors an der Innenseite (Westseite) der Ostmauer
    const top = w1[w1.length - 2], lo = w1[w1.length - 1];
    void lo;
    wallStair(B, sink, Hh, top.x - WALL.th / 2 - 0.95, top.z + 12, top.x - WALL.th / 2 - 0.95, top.z + 1.5, top.yW);
    // Aufgang 2: am Wachturm (Innenseite der Kap-Mauer)
    const k = Math.min(w2.length - 2, 3), a = w2[k], b = w2[k + 1], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    let nx = uz, nz = -ux;
    if (nx * (a.x - 20) + nz * (a.z + 30) < 0) { nx = -nx; nz = -nz; }
    const off = WALL.th / 2 + 0.95;
    wallStair(B, sink, Hh, a.x - nx * off - ux * 9, a.z - nz * off - uz * 9, a.x - nx * off + ux * 1, a.z - nz * off + uz * 1, a.yW + (b.yW - a.yW) * (1 / L));
  }
  yield;
  // ---- Stadttor über der Kaprampe: Torhaus zwischen den Mauerzügen, Durchfahrt 5,2 × 5,6 m ----
  {
    const a = w1[w1.length - 1], b = w2[0], gx = (a.x + b.x) / 2, gz = (a.z + b.z) / 2, yaw = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
    const W = Math.hypot(b.x - a.x, b.z - a.z) + 1.2, y = gh(Hh, gx, gz, 0), Hh2 = Math.max(a.yW, b.yW) - y + 3.4;
    B.tint(STONE);
    archSlab(B, 'stein', gx, y, gz, yaw, W, Hh2, 2.6, 3.0, 4.2, 2.5);
    const T = xform(gx, y, gz, yaw);
    // Zinnen und Ziegelhaube des Torhauses
    for (const s of [-1, 1]) for (let k = 0; k < Math.floor(W / 2.2); k++) { const p = T.P(-W / 2 + 1.1 + k * 2.2, Hh2, s * 1.85); B.box('stein', p[0], p[1], p[2], 1.1, 0.8, 0.5, yaw, 1); }
    B.tint(COPING);
    for (const s of [-1, 1]) { const p = T.P(s * (W / 2 - 0.9), Hh2 - 2.2, 2.12); B.box('koralle', p[0], p[1], p[2], 0.5, 1.1, 0.08, yaw); }
    for (const s of [-1, 1]) {
      const p = T.P(s * (2.6 + (W / 2 - 2.6) / 2), 0, 0);
      sink.blockers.push({ x: sink.ox + p[0], z: sink.oz + p[2], r: Math.hypot(W / 2 - 2.6, 4.2) / 2, hw: (W / 2 - 2.6) / 2, hd: 2.1, yaw, camTop: y + Hh2 + 0.8 });
      lanterns.push([T.P(s * 2.9, 3.4, 2.3)[0], y + 3.4, T.P(s * 2.9, 3.4, 2.3)[2]]);
    }
    // Wehrgang läuft über das Torhaus: Laufdeck auf der Mauerkrone des Tors (Höhe wie die Mauer daneben)
    sink.ceilings.push({ poly: [T.P(-2.6, 0, -2.1), T.P(2.6, 0, -2.1), T.P(2.6, 0, 2.1), T.P(-2.6, 0, 2.1)].map((p) => [p[0], p[2]] as [number, number]), y0: y + 5.5, y1: y + Hh2 + 0.8 });
  }
  yield;
  // ---- Schlupfpforte am Nordende der Ostmauer: niedriger Bogen, durch den der Schmugglerpfad in die Stadt führt ----
  {
    const a = w1[0], b = w1[1], ux = (a.x - b.x), uz = (a.z - b.z), L = Math.hypot(ux, uz), px = a.x + (ux / L) * 2.6, pz = a.z + (uz / L) * 2.6, y = gh(Hh, px, pz, 0);
    B.tint(STONE_D);
    archSlab(B, 'stein', px, y, pz, Math.atan2(ux, uz) + Math.PI / 2, 5.2, 5.0, 1.5, 2.0, 2.2, 2.2);
    const T = xform(px, y, pz, Math.atan2(ux, uz) + Math.PI / 2);
    for (const s of [-1, 1]) { const p = T.P(s * 2.05, 0, 0); sink.blockers.push({ x: sink.ox + p[0], z: sink.oz + p[2], r: 1.3, hw: 0.55, hd: 1.1, yaw: Math.atan2(ux, uz) + Math.PI / 2, camTop: y + 5 }); }
    lanterns.push([T.P(1.9, 0, 1.3)[0], y + 2.9, T.P(1.9, 0, 1.3)[2]]);
  }
  yield;
  // ---- Wachturm und Bastion ----
  for (const l of layout.lots) {
    if (l.kind === 'turm') {
      tower(B, sink, Hh, l.x, l.z, l.w, 15, (l.yaw * Math.PI) / 180);
      lanterns.push([l.x, gh(Hh, l.x, l.z) + 3.2, l.z - l.w / 2 - 0.4]);
    } else if (l.kind === 'bastion') {
      // Kanonen-Bastion: Plattform mit geböschter Bruchsteinmauer, Brüstung mit Scharten zur See, Kanonen dahinter
      const yaw = (l.yaw * Math.PI) / 180, T = xform(l.x, 0, l.z, yaw), hw = l.w / 2, hd = l.d / 2;
      let yP = -Infinity, yB = Infinity;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const p = T.P((i / 2) * hw, 0, (j / 2) * hd), g = gh(Hh, p[0], p[2], -3); yP = Math.max(yP, g); yB = Math.min(yB, g); }
      yP += 0.6;
      const c = [T.P(-hw, 0, -hd), T.P(hw, 0, -hd), T.P(hw, 0, hd), T.P(-hw, 0, hd)], co = [T.P(-hw - 1.4, 0, -hd - 1.4), T.P(hw + 1.4, 0, -hd - 1.4), T.P(hw + 1.4, 0, hd + 1.4), T.P(-hw - 1.4, 0, hd + 1.4)];
      const ns4: V3[] = [T.N(0, 0, -1), T.N(1, 0, 0), T.N(0, 0, 1), T.N(-1, 0, 0)];
      for (let k = 0; k < 4; k++) {
        const a = c[k], b = c[(k + 1) % 4], ao = co[k], bo = co[(k + 1) % 4], n = ns4[k];
        B.tint(STONE);
        // geböschter Fuß, Brüstung außen/innen/oben
        B.quad('stein', [ao[0], yB - 2.5, ao[2]], [bo[0], yB - 2.5, bo[2]], [b[0], yP + 1.2, b[2]], [a[0], yP + 1.2, a[2]], n[0], 0.3, n[2]);
        const ai: V3 = [a[0] - n[0] * 0.9, 0, a[2] - n[2] * 0.9], bi: V3 = [b[0] - n[0] * 0.9, 0, b[2] - n[2] * 0.9];
        B.quad('stein', [ai[0], yP, ai[2]], [bi[0], yP, bi[2]], [bi[0], yP + 1.2, bi[2]], [ai[0], yP + 1.2, ai[2]], -n[0], 0, -n[2]);
        B.tint(COPING);
        B.quad('koralle', [a[0], yP + 1.2, a[2]], [b[0], yP + 1.2, b[2]], [bi[0], yP + 1.2, bi[2]], [ai[0], yP + 1.2, ai[2]], 0, 1, 0);
        const L = Math.hypot(b[0] - a[0], b[2] - a[2]), mx = (a[0] + b[0]) / 2 - n[0] * 0.45, mz = (a[2] + b[2]) / 2 - n[2] * 0.45;
        if (k !== 2) sink.blockers.push({ x: sink.ox + mx, z: sink.oz + mz, r: Math.hypot(L, 0.9) / 2, hw: L / 2, hd: 0.45, yaw: yaw + (k % 2 ? Math.PI / 2 : 0), top: yP + 1.2 });
        // Zinnen zwischen den Scharten und Kanonen an den drei Seeseiten
        if (k !== 2) {
          const nc = Math.max(2, Math.round(L / 5.5));
          B.tint(STONE);
          for (let q = 0; q <= nc; q++) { const t = q / nc; B.box('stein', a[0] + (b[0] - a[0]) * t - n[0] * 0.45, yP + 1.2, a[2] + (b[2] - a[2]) * t - n[2] * 0.45, 1.9, 0.8, 0.9, yaw + (k % 2 ? Math.PI / 2 : 0), 1); }
          for (let q = 0; q < nc; q++) { const t = (q + 0.5) / nc; cannons.push([a[0] + (b[0] - a[0]) * t - n[0] * 2.3, yP, a[2] + (b[2] - a[2]) * t - n[2] * 2.3, Math.atan2(n[0], n[2])]); }
        }
      }
      // Plattform (Bruchstein-Platten) – gilt als Laufhöhe
      // 4.9.6e-1b: verwitterte Steinplatten (Pflaster-Material mit Welt-UV, eine Kachel = 3 m) statt hellem Bruchstein
      const pUV = (q: readonly V3[]) => q.flatMap((p) => [p[0] / 3, p[2] / 3]);
      B.tint([0.86, 0.82, 0.76]);
      B.quad('pflaster', [c[0][0], yP, c[0][2]], [c[1][0], yP, c[1][2]], [c[2][0], yP, c[2][2]], [c[3][0], yP, c[3][2]], 0, 1, 0, pUV(c));
      addAnkerFloor(c.map((p) => [p[0], p[2]] as [number, number]), yP);
      // Rampe an der Landseite (+z lokal): 6 m lang
      const r0 = T.P(0, 0, hd + 6.5), r1 = T.P(0, 0, hd - 0.2), yR = gh(Hh, r0[0], r0[2], 0);
      B.tint([0.82, 0.78, 0.72]);
      const rp = [T.P(-2.2, 0, hd + 6.5), T.P(2.2, 0, hd + 6.5), T.P(2.2, 0, hd - 0.2), T.P(-2.2, 0, hd - 0.2)];
      B.quad('pflaster', [rp[0][0], yR, rp[0][2]], [rp[1][0], yR, rp[1][2]], [rp[2][0], yP, rp[2][2]], [rp[3][0], yP, rp[3][2]], 0, 1, 0, pUV(rp));
      B.tint(STONE, 0.6);
      for (const s of [0, 1]) { const p = rp[s], q = rp[3 - s], nn = T.N(s ? 1 : -1, 0, 0); B.quad('stein', [p[0], yB - 2, p[2]], [q[0], yB - 2, q[2]], [q[0], yP, q[2]], [p[0], yR, p[2]], nn[0], 0, nn[2]); }
      sink.decks.push({ x: sink.ox + (r0[0] + r1[0]) / 2, z: sink.oz + (r0[2] + r1[2]) / 2, hw: 2.2, hl: 3.35, yaw: Math.atan2(r1[0] - r0[0], r1[2] - r0[2]), y0: yR, y1: yP, r2: 6 ** 2 });
      bastion = { x: l.x, y: yP, z: l.z, yaw, hw, hd };
      const ap = T.P(-hw + 4, 0, hd - 4);
      anchor = [ap[0], yP, ap[2], yaw + 0.7];
      const fp = T.P(hw - 2.5, 0, hd - 2.5);
      lanterns.push([fp[0], yP + 3, fp[2]]);
    }
  }
  yield;
  // ---- Torbögen der Gassen: Mauerscheibe mit Rundbogen (Durchgang 3,4 × 3,9 m), Ziegel-Abdeckung ----
  for (const [x, z, deg] of ANKER_SPOTS.arches) {
    const yaw = (deg * Math.PI) / 180, y = gh(Hh, x, z, 0), W = 6.2, R = 1.7, hh = 5.3;
    B.tint(COPING, 0.96);
    archSlab(B, 'koralle', x, y, z, yaw, W, hh, R, 2.2, 0.9, 2.0);
    B.tint(TILE);
    const T = xform(x, y, z, yaw);
    const rA = T.P(-W / 2 - 0.15, hh, 0.75), rB = T.P(W / 2 + 0.15, hh, 0.75), rC = T.P(W / 2 + 0.15, hh, -0.75), rD = T.P(-W / 2 - 0.15, hh, -0.75), tA = T.P(-W / 2 - 0.15, hh + 0.55, 0), tB = T.P(W / 2 + 0.15, hh + 0.55, 0);
    B.quad('ziegel', rA, rB, tB, tA, T.N(0, 0.7, 0.7)[0], 0.7, T.N(0, 0.7, 0.7)[2]);
    B.quad('ziegel', rD, rC, tB, tA, T.N(0, 0.7, -0.7)[0], 0.7, T.N(0, 0.7, -0.7)[2]);
    for (const s of [-1, 1]) {
      const p = T.P(s * (R + (W / 2 - R) / 2), 0, 0);
      sink.blockers.push({ x: sink.ox + p[0], z: sink.oz + p[2], r: Math.hypot(W / 2 - R, 0.9) / 2, hw: (W / 2 - R) / 2, hd: 0.45, yaw, camTop: y + hh + 0.6 });
    }
    lanterns.push([T.P(R + 0.5, 0, 0.7)[0], y + 3.1, T.P(R + 0.5, 0, 0.7)[2]]);
    yield;
  }
  void ANKER_GATE;
  return { cannons, anchor, lanterns, bastion };
}
