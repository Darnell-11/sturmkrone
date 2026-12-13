// Ankerglück 4.9.6e: Mauerwerk der Großinsel – Kaimauer und Stützmauern an den Terrassenkanten, die 189-m-Stadtmauer mit Wehrgang (Laufdecks,
// Zinnen, Aufgänge), Stadttor über der Kaprampe, Schlupfpforte, Wachturm, Kanonen-Bastion auf dem Festungs-Kap und die sechs Torbögen der Gassen.
// Alles Bruchstein (Poly-Haven-Satz) mit tiefem Fuß: nichts schwebt am Hang.
import { ANKER_GATE, ANKER_LANES, ANKER_SPOTS, ANKER_TERRACES, ANKER_WALL, pointInPoly, segDist, type P2 } from '../../data/ankerIsland';
import type { Blocker, Deck } from '../islandGround';
import { ANKER_STAIRS, addAnkerFloor, ankerFine, ankerHeight, dropAnkerFloors, type AnkerFloor, ankerFloorAt, ankerSinkFloors, fineGround, fineMask, skipAnkerCell, stairHeight, type AnkerFine } from './ankerField';
import { type Batch, type RGB, type V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink, RetainFoot } from './ankerTown';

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

/** 4.9.6e-Fix: Stützmauern – ab dieser Stufe (m), Breite von Fundamentstreifen und Decksteinen je Seite (m; deckt jede Zelle des 1-m-Felds quer
 * über der Mauerlinie), Brüstung ab dieser Höhe (m), ihre Dicke (m), Länge der Mauerabschnitte (m) */
export const RETAIN = { min: 0.28, band: 1.45, parapet: 0.9, parTh: 0.42, seg: 2 } as const;

/** Kreuzt hier eine Gasse oder Treppe die Kante (Durchgang statt Mauer)? Gassen, die an der Kante entlang laufen, zählen nicht */
function laneCrossing(x: number, z: number, ex: number, ez: number): boolean {
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    for (let i = 1; i < L.pts.length; i++) {
      const [ax, az] = L.pts[i - 1], [bx, bz] = L.pts[i];
      if (segDist(x, z, ax, az, bx, bz) - L.hw > 0.3) continue;
      const lx = bx - ax, lz = bz - az, l = Math.hypot(lx, lz) || 1;
      if (Math.abs((lx * ex + lz * ez) / l) < 0.75) return true;
    }
  }
  return false;
}

/** Höchster Feldpunkt auf einer Seite (side · n > 0) der Mauerlinie p0 → p1 bis `reach` m (−∞ = keiner) */
function sideMax(f: AnkerFine, p0: P, p1: P, nx: number, nz: number, side: number, reach: number, lowest = false): number {
  const ex = p1[0] - p0[0], ez = p1[1] - p0[1], L = Math.hypot(ex, ez) || 1;
  const i0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0]) - reach - f.x0)), i1 = Math.min(f.nx - 1, Math.ceil(Math.max(p0[0], p1[0]) + reach - f.x0));
  const j0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1]) - reach - f.z0)), j1 = Math.min(f.nz - 1, Math.ceil(Math.max(p0[1], p1[1]) + reach - f.z0));
  let m = lowest ? Infinity : -Infinity;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = f.x0 + i - p0[0], dz = f.z0 + j - p0[1], s = (dx * nx + dz * nz) * side, t = (dx * ex + dz * ez) / L;
    if (s <= 0.02 || s > reach || t < -0.3 || t > L + 0.3) continue;
    const y = f.h[j * f.nx + i] * 0.01;
    if (lowest ? y < m : y > m) m = y;
  }
  return m;
}

/** Zellen quer über der Mauerlinie (Ecken auf beiden Seiten) aus dem Geländenetz nehmen */
function skipAcross(f: AnkerFine, p0: P, p1: P, nx: number, nz: number, x0e = 0.05, x1e = 0.05) {
  const ex = p1[0] - p0[0], ez = p1[1] - p0[1], L = Math.hypot(ex, ez) || 1, R = 1.5;
  const i0 = Math.max(0, Math.floor(Math.min(p0[0], p1[0]) - R - f.x0)), i1 = Math.min(f.nx - 2, Math.ceil(Math.max(p0[0], p1[0]) + R - f.x0));
  const j0 = Math.max(0, Math.floor(Math.min(p0[1], p1[1]) - R - f.z0)), j1 = Math.min(f.nz - 2, Math.ceil(Math.max(p0[1], p1[1]) + R - f.z0));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    let lo = Infinity, hi = -Infinity;
    for (const [a, b] of CORNERS) { const s = (f.x0 + i + a - p0[0]) * nx + (f.z0 + j + b - p0[1]) * nz; if (s < lo) lo = s; if (s > hi) hi = s; }
    if (!(lo < 0 && hi > 0)) continue;
    const t = ((f.x0 + i + 0.5 - p0[0]) * ex + (f.z0 + j + 0.5 - p0[1]) * ez) / L;
    if (t < -x0e || t > L + x1e) continue;
    skipAnkerCell(i, j);
  }
}
const CORNERS: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [0, 1], [1, 1]];

/**
 * Stützmauern an den Terrassenkanten (4.9.6e-Fix, ersetzt die Mauern nur an tieferem Vorland): an JEDER Kante mit mehr als 28 cm Stufe – egal
 * ob die Terrasse höher liegt oder der Hang dahinter – steht eine massive Bruchsteinmauer genau auf der Kante. Auf der tiefen Seite liegt ein
 * Fundamentstreifen, auf der hohen Seite liegen Decksteine (je 1,45 m): beide decken die Zellen des 1-m-Felds quer über der Mauerlinie, die das
 * Geländenetz auslässt – kein schräges Dreieck vor der Mauer, keine Mulde dahinter, die Stufe ist senkrecht. Ab 0,9 m eine Brüstung (nicht am
 * Kai). Gassen und Treppen, die die Kante kreuzen, bleiben offen; Häuser an der Kante decken die Stufe selbst.
 */
export function* edgeWallSteps(B: Batch, sink: AnkerSink, Hh: H, lots: AnkerLayout['lots'], inLot: (x: number, z: number) => boolean): Generator<void, void> {
  const f = ankerFine();
  if (!f) return;
  // 4.9.8a-Hotfix: die Mauerlinie endet an jedem Haus (Sockel deckt die Stufe), nicht nur an den Hallen
  const clear = retainClear(sink, (x, z) => inLot(x, z) || lots.some((l) => Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && pointInPoly(l.poly, x, z)));
  for (const T of ANKER_TERRACES) {
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => laneCrossing(mx, mz, ex, ez) || inLot(mx + nx * 0.8, mz + nz * 0.8) || inLot(mx - nx * 0.8, mz - nz * 0.8);
    yield* retainRing(B, sink, Hh, f, { poly: T.poly, yIn: (x, z) => T.y + (T.gx ?? 0) * x + (T.gz ?? 0) * z, kai: T.id === 'kai', open, clear });
  }
}

/** Grundriss aller Laufdecks (Inselkoordinaten, mit 0,6 m Zugabe an den Enden und 0,3 m an den Seiten): `true` = auf oder direkt an einem Deck */
function deckFootprint(sink: AnkerSink): (x: number, z: number) => boolean {
  const decks = sink.decks.map((d) => ({ x: d.x - sink.ox, z: d.z - sink.oz, s: Math.sin(d.yaw), c: Math.cos(d.yaw), hl: d.hl + 0.6, hw: d.hw + 0.3 }));
  return (x, z) => decks.some((d) => { const dx = x - d.x, dz = z - d.z; return Math.abs(dx * d.s + dz * d.c) <= d.hl && Math.abs(dx * d.c - dz * d.s) <= d.hw; });
}

/** Ein Ring von Stützmauern um eine Fläche (Terrasse, Boden, Treppe) */
interface RetainRing {
  poly: readonly P[];
  /** Höhe der Innenfläche an einer Stelle */
  yIn: (x: number, z: number) => number;
  /** Kaimauer: dunkler, ohne Brüstung */
  kai?: boolean;
  /**
   * Innen liegt ein gebauter Belag (Boden, Treppe), kein Gelände: innen weder Decksteine noch Fundamentstreifen, die Höhe innen ist `yIn`.
   * `pit`: nur Kanten, an denen das Gelände außen höher liegt (Grube um einen Boden)
   */
  built?: 'floor' | 'stair';
  /** Durchgang an dieser Kante (Gasse, Haus, Nachbarboden): keine Mauer */
  open: (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => boolean;
  /** 4.9.8a-Hotfix: Freiräume (Treppen, Häuser), an denen die Mauer bündig endet */
  clear?: RetainClear;
}

/** Ein Mauerabschnitt p0 → p1 (n zeigt nach außen, `up` = innen höher); `first`/`last` = offene Enden mit Stirnseite */
interface RetainPiece {
  p0: P; p1: P; ex: number; ez: number; nx: number; nz: number; up: boolean; yHi: number; yLo: number; par: boolean; first: boolean; last: boolean;
  kai?: boolean; built?: 'floor' | 'stair'; yIn?: (x: number, z: number) => number; plain?: boolean;
  /** 4.9.8a-Hotfix: Ende an einem Freiraum (Treppe, Haus) – kein Überstand über das Ende hinaus, die Stirn schließt bündig */
  cut0?: boolean; cut1?: boolean;
}

/**
 * Gehrung zweier Linienstücke am gemeinsamen Punkt (Winkelhalbierende der Außenrichtungen, so gestreckt, dass die Dicke bleibt); Kehren über
 * 120° ohne Gehrung. 4.9.8a-Hotfix: nur noch für die Stadtmauer (`wallRun`) – die Stützmauern liegen wieder als ebene Stücke mit Stirnseiten
 * (die gehrten, an den Enden verschieden hohen Bänder der Politur lasen sich als schräge Rampen und schiefe Platten)
 */
export function retainMiter(ax: number, az: number, bx: number, bz: number): P | null {
  const sx = ax + bx, sz = az + bz, l = Math.hypot(sx, sz);
  if (l < 0.99) return null;
  const ux = sx / l, uz = sz / l, k = 1 / Math.max(0.5, ux * ax + uz * az);
  return [ux * k, uz * k];
}

/**
 * 4.9.8a-Hotfix: Freiraum-Regeln der Stützmauern. Haustreppen (Podest, Stufen, Wangen, Geländer: `sink.stairFeet`) sind ganz frei – weder Mauer
 * noch Band ragt hinein; Gassentreppen (`ANKER_STAIRS`) und Häuser frei von der Mauerlinie (ihre Bänder liegen unter den Stufen bzw. im Sockel).
 * Vorher liefen Terrassen- und Bodenmauern quer durch Treppen und Geländer und standen als Steinkästen vor Fassaden.
 */
export interface RetainClear {
  /** Punkt in einer Haustreppe (mit Rand) */
  door: (x: number, z: number) => boolean;
  /** Punkt auf einer Gassentreppe oder in einem Haus (für die Mauerlinie) */
  line: (x: number, z: number) => boolean;
  /**
   * Punkt der Mauerlinie (Richtung u) liegt schon auf einer gebauten Mauer, die mindestens so hoch (`top`) und so tief (`low`) reicht –
   * dieselbe Kante zweier Nachbarflächen bekam sonst zwei Mauern 0 – 14 cm auseinander (lose Scheibe neben der Mauer)
   */
  occ: (x: number, z: number, ux: number, uz: number, top: number, low: number) => boolean;
}
export function retainClear(sink: AnkerSink, inLot: (x: number, z: number) => boolean, ownStair?: number): RetainClear {
  const feet = (sink.stairFeet ?? []).map((s) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of s.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { poly: s.poly, x0: x0 - 0.06, x1: x1 + 0.06, z0: z0 - 0.06, z1: z1 + 0.06 };
  });
  const lane = ANKER_STAIRS.map((s, k) => ({ k, s, ux: (s.bx - s.ax) / s.len, uz: (s.bz - s.az) / s.len }));
  return {
    door: (x, z) => {
      for (const f of feet) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && polyDepth(f.poly, x, z) > -0.06) return true;
      return false;
    },
    line: (x, z) => {
      for (const q of lane) {
        if (q.k === ownStair) continue;
        const px = x - q.s.ax, pz = z - q.s.az, l = px * q.ux + pz * q.uz, o = Math.abs(px * -q.uz + pz * q.ux);
        if (l > 0.05 && l < q.s.len - 0.05 && o < q.s.hw - 0.05) return true;
      }
      return inLot(x, z) && inLotDeep(inLot, x, z);
    },
    occ: (x, z, ux, uz, top, low) => {
      const R = sink.retains;
      if (!R) return false;
      for (const r of R) {
        if (r.top < top - 0.05 || r.low > low + 0.05) continue;
        const [a, b] = r.line, fx = b[0] - a[0], fz = b[1] - a[1], M = Math.hypot(fx, fz) || 1, vx = fx / M, vz = fz / M;
        if (Math.abs(ux * vx + uz * vz) < 0.97) continue;
        const px = x - a[0], pz = z - a[1], al = px * vx + pz * vz;
        if (al < 0.05 || al > M - 0.05 || Math.abs(px * -vz + pz * vx) > 0.3) continue;
        return true;
      }
      return false;
    },
  };
}
/** Abstand eines Punkts zum Rand eines Vielecks (positiv innen) */
function polyDepth(poly: readonly (readonly [number, number])[], x: number, z: number): number {
  let inside = false, d = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    if ((bz > z) !== (az > z) && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
    const ex = ax - bx, ez = az - bz, L2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - bx) * ex + (z - bz) * ez) / L2));
    d = Math.min(d, Math.hypot(x - bx - ex * t, z - bz - ez * t));
  }
  return inside ? d : -d;
}
/** Punkt mindestens 0,15 m tief im Haus (vier Nachbarpunkte ebenfalls im Haus) – Mauern dürfen bis an den Sockel heran */
function inLotDeep(inLot: (x: number, z: number) => boolean, x: number, z: number): boolean {
  const r = 0.15;
  return inLot(x + r, z) && inLot(x - r, z) && inLot(x, z + r) && inLot(x, z - r);
}

/**
 * 4.9.8a-Hotfix: einen Mauerabschnitt gegen die Freiräume prüfen und bei Bedarf in 0,5-m-Stücke teilen. Ergebnis: freie Teilstücke (mit
 * `cut0/cut1` an den Schnittstellen) oder null, wenn das ganze Stück frei bleibt.
 */
function clipPiece(S: RetainPiece, C: RetainClear | undefined): RetainPiece[] {
  if (!C) return S.first && S.last && Math.hypot(S.p1[0] - S.p0[0], S.p1[1] - S.p0[1]) < 1 ? [] : [S];
  const RB = RETAIN.band, hs = S.up ? -1 : 1;
  // belegt: ganz auf einer gebauten Mauer (nicht für verkehrte Stücke, Hochseite unter der Tiefseite: deren Streifen schließt die Terrassenecke)
  const top = S.yHi + 0.075, low = S.yLo + 0.05, mayOcc = S.yHi > S.yLo;
  const occ = (a: P, b: P, all: boolean): boolean => {
    if (!mayOcc) return false;
    const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, o = C.occ(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, S.ex, S.ez, top, low);
      if (o !== all) return o;
    }
    return all;
  };
  const hit = (a: P, b: P): boolean => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / 0.2));
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      if (C.line(x, z)) return true;
      for (const o of [-RB, -RB / 2, 0, RB / 2, RB]) if (C.door(x + S.nx * hs * o, z + S.nz * hs * o)) return true;
    }
    return false;
  };
  let out: RetainPiece[];
  if (!hit(S.p0, S.p1) && !occ(S.p0, S.p1, false)) out = [S];
  else {
    const L = Math.hypot(S.p1[0] - S.p0[0], S.p1[1] - S.p0[1]), n = Math.max(1, Math.round(L / 0.5));
    out = [];
    let prevFree = false;
    for (let k = 0; k < n; k++) {
      const a = lerp2(S.p0, S.p1, k / n), b = lerp2(S.p0, S.p1, (k + 1) / n);
      if (hit(a, b) || occ(a, b, true)) { if (prevFree) { const l = out[out.length - 1]; l.last = true; l.cut1 = true; } prevFree = false; continue; }
      out.push({ ...S, p0: a, p1: b, first: k === 0 ? S.first : !prevFree, last: k === n - 1 ? S.last : false, cut0: k === 0 ? S.cut0 : !prevFree, cut1: k === n - 1 ? S.cut1 : false });
      prevFree = true;
    }
    // Reste zwischen zwei Schnitten unter 1 m blieben als Steinkasten stehen: weglassen (die Treppe bzw. das Haus deckt die Stufe)
    const keep: RetainPiece[] = [];
    for (let i = 0; i < out.length; ) {
      let j = i, len = 0;
      for (;;) { len += Math.hypot(out[j].p1[0] - out[j].p0[0], out[j].p1[1] - out[j].p0[1]); if (out[j].last || j === out.length - 1) break; j++; }
      if (!(len < 1 && (out[i].cut0 || out[j].cut1))) for (let k = i; k <= j; k++) keep.push(out[k]);
      i = j + 1;
    }
    out = keep;
  }
  // einzelne Stücke unter 1 m mit zwei offenen Enden (kurze Bodenkanten) stünden als Steinkasten frei: weglassen
  out = out.filter((T) => !(T.first && T.last && Math.hypot(T.p1[0] - T.p0[0], T.p1[1] - T.p0[1]) < 1));
  // Überstand an offenen Enden (0,5 m) nur, wo er frei bleibt – sonst endet die Mauer bündig
  for (const T of out) {
    if (T.first && !T.cut0 && hit([T.p0[0] - T.ex * 0.5, T.p0[1] - T.ez * 0.5], T.p0)) T.cut0 = true;
    if (T.last && !T.cut1 && hit(T.p1, [T.p1[0] + T.ex * 0.5, T.p1[1] + T.ez * 0.5])) T.cut1 = true;
  }
  return out;
}

interface RetainParts { s0: Map<string, number>; s1: Map<string, number>; sA0: Map<string, number> | null; sA1: Map<string, number> | null; own: AnkerFloor[]; apronFloor: AnkerFloor | null; parBlock: object | null; hs: [number, number]; q: [P, P] }
const RETAIN_PARTS = new WeakMap<RetainFoot, RetainParts>();
/** 4.9.8a-Final: Grenzen für `pruneRetains` (m): Mindest-Stufe im fertigen Gelände, Höhe eines schwebenden Fundamentstreifens */
export const RETAIN_PRUNE = { step: 0.25, front: 0.2, float: 0.3, probe: 0.35 } as const;

/**
 * 4.9.8a-Final: nach dem Absenken und `settleAnkerGround` – jedes Stützmauer-Stück gegen das FERTIGE Gelände prüfen. Stücke ohne echte Stufe
 * (beide Seiten gleich hoch, Front unter 20 cm) lagen als lose Platten im Pflaster und gehen ganz weg (Netz, Böden, Brüstungs-Blocker);
 * Fundamentstreifen über fallendem Gelände (Platte in der Luft) gehen allein weg, die Front reicht ohnehin bis unter den Grund.
 * Treppen werden nie angefasst. Liefert die Zahl entfernter Stücke und Streifen.
 */
export function pruneRetains(B: Batch, sink: AnkerSink): { pieces: number; aprons: number } {
  // jede Entfernung ändert die Laufhöhe der Nachbarn (ihre Streifen sind Böden): bis zu drei Durchgänge
  const sum = { pieces: 0, aprons: 0 };
  for (let pass = 0; pass < 3; pass++) {
    const r = pruneOnce(B, sink);
    sum.pieces += r.pieces; sum.aprons += r.aprons;
    if (!r.pieces && !r.aprons) break;
  }
  return sum;
}
function pruneOnce(B: Batch, sink: AnkerSink): { pieces: number; aprons: number } {
  const R = sink.retains;
  if (!R?.length) return { pieces: 0, aprons: 0 };
  const P = RETAIN_PRUNE, drop = new Set<AnkerFloor>(), dropB = new Set<object>(), keep: RetainFoot[] = [];
  const at = (x: number, z: number) => { const h = ankerHeight(x, z); return Number.isFinite(h) ? h : NaN; };
  const avg = (v: number[]) => { const ok = v.filter((x) => Number.isFinite(x)); return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : NaN; };
  let pieces = 0, aprons = 0;
  // erst alle Urteile (die eigenen Streifen zählen zur Laufhöhe – darum außerhalb der Bänder messen), dann entfernen
  const verdict: [RetainFoot, RetainParts, number][] = [];
  for (const r of R) {
    const parts = RETAIN_PARTS.get(r);
    if (!parts || r.sea) { verdict.push([r, parts!, 0]); continue; }
    const [o0, o1, n1, n0] = r.poly, [hx, hz] = parts.hs, k = P.probe;
    const hi = [at(n0[0] + hx * k, n0[1] + hz * k), at(n1[0] + hx * k, n1[1] + hz * k), at((n0[0] + n1[0]) / 2 + hx * k, (n0[1] + n1[1]) / 2 + hz * k)];
    const lo = [at(o0[0] - hx * k, o0[1] - hz * k), at(o1[0] - hx * k, o1[1] - hz * k), at((o0[0] + o1[0]) / 2 - hx * k, (o0[1] + o1[1]) / 2 - hz * k)];
    const mh = avg(hi), ml = avg(lo), cap = r.cap ?? r.top;
    let v = 0;
    if (r.src !== 'stair' && (cap - r.low < P.front || (Number.isFinite(mh) && Number.isFinite(ml) && mh - ml < P.step))) v = 2;
    else if (r.apron && parts.sA0 && parts.sA1 && Number.isFinite(Math.min(...lo.filter(Number.isFinite))) && r.low - Math.min(...lo.filter(Number.isFinite)) > P.float) v = 1;
    verdict.push([r, parts, v]);
  }
  for (const [r, parts, v] of verdict) {
    if (v === 2) {
      B.collapse(parts.s0, parts.s1);
      for (const F of parts.own) drop.add(F);
      if (parts.parBlock) dropB.add(parts.parBlock);
      pieces++;
      continue;
    }
    if (v === 1) {
      B.collapse(parts.sA0!, parts.sA1!);
      if (parts.apronFloor) drop.add(parts.apronFloor);
      r.apron = false;
      r.poly = [parts.q[0], parts.q[1], r.poly[2], r.poly[3]];
      aprons++;
    }
    keep.push(r);
  }
  sink.retains = keep;
  if (dropB.size) { let w = 0; for (const b of sink.blockers) if (!dropB.has(b)) sink.blockers[w++] = b; sink.blockers.length = w; }
  dropAnkerFloors(drop);
  return { pieces, aprons };
}

function retainPiece(B: Batch, sink: AnkerSink, f: AnkerFine, S: RetainPiece): void {
  const RB = RETAIN.band, { p0, p1, ex, ez, nx, nz, up, yHi, yLo, par, first, last, built } = S, kai = !!S.kai;
  const hs = up ? -1 : 1, hx = nx * hs, hz = nz * hs;
  // Abschnitte überlappen an Ecken leicht (sonst Keile ohne Deckung); 4.9.8a-Hotfix: an Freiraum-Schnitten bündig (kein Überstand in die Treppe)
  const x0 = first && !S.cut0 ? 0.5 : 0, x1 = last && !S.cut1 ? 0.5 : 0;
  const q0: P = [p0[0] - ex * x0, p0[1] - ez * x0], q1: P = [p1[0] + ex * x1, p1[1] + ez * x1];
  // 4.9.6e-Fix: liegt vor der Mauer Wasser (tiefster Feldpunkt im Fundamentstreifen unter −0,3 m: Kaimauer), liegt der Streifen unter
  // Wasser (knapp darüber schwebte er als grauer Streifen); vor Strand bleibt er auf dem Sand
  const sea = yLo < 0.3 && sideMax(f, p0, p1, nx, nz, -hs, RB + 0.15, true) < -0.3;
  // Decksteine 7,5 cm über der Kante: das Pflaster (+4 cm) und die Wiesendecke (+3 cm) deckten das Band sonst zellweise zu (Sägezahn).
  // 4.9.8a-Hotfix: wieder EINE Höhe je Abschnitt – Bänder liegen eben (die Politur neigte sie zwischen den Enden: schräge Pflasterrampen)
  const yC = yHi + 0.075, yA = sea ? Math.min(yLo + 0.05, -0.45) : yLo + 0.05, yF = Math.min(yLo, yA) - 0.8, yTop = par ? yHi + RETAIN.parapet : yC;
  // über tieferem Gelände folgt die Mauerkrone einer Treppe ihrer Neigung (sonst stünde sie halb über, halb unter den Stufen)
  const slope = built === 'stair' && up && !!S.yIn, t0 = slope ? S.yIn!(q0[0], q0[1]) + 0.045 : yTop, t1 = slope ? S.yIn!(q1[0], q1[1]) + 0.045 : yTop;
  const H0: P = [q0[0] + hx * RB, q0[1] + hz * RB], H1: P = [q1[0] + hx * RB, q1[1] + hz * RB];
  const L0: P = [q0[0] - hx * RB, q0[1] - hz * RB], L1: P = [q1[0] - hx * RB, q1[1] - hz * RB];
  // innen ein Belag: die tiefe bzw. hohe Seite innen deckt er selbst
  const apron = !built || up, coping = !built || !up;
  // 4.9.8a-Final: Stände des Netzes und eigene Böden merken – `pruneRetains` entfernt nach dem Absenken sinnlose Stücke oder schwebende Streifen
  const s0 = B.snap(), own: AnkerFloor[] = [];
  let sA0: Map<string, number> | null = null, sA1: Map<string, number> | null = null, apronFloor: AnkerFloor | null = null, parBlock: object | null = null;
  // Mauerfront zur tiefen Seite
  B.tint(kai ? STONE_D : STONE);
  B.quad('stein', [q0[0], yF, q0[1]], [q1[0], yF, q1[1]], [q1[0], t1, q1[1]], [q0[0], t0, q0[1]], -hx, 0, -hz);
  // Fundamentstreifen (tiefe Seite) und Decksteine (hohe Seite)
  if (apron) {
    sA0 = B.snap();
    // auf Pflaster liegt der Streifen als Pflaster (gleiche Weltkoordinaten-UV wie das Gelände) – helle Steinbänder lasen sich als lose Platten
    const am: P = [(L0[0] + L1[0] + q0[0] + q1[0]) / 4, (L0[1] + L1[1] + q0[1] + q1[1]) / 4];
    if (fineMask(f, f.cob, am[0], am[1]) > 0) { B.tint([1, 1, 1]); B.quad('pflaster', [L0[0], yA, L0[1]], [q0[0], yA, q0[1]], [q1[0], yA, q1[1]], [L1[0], yA, L1[1]], 0, 1, 0, [L0[0] / 3, L0[1] / 3, q0[0] / 3, q0[1] / 3, q1[0] / 3, q1[1] / 3, L1[0] / 3, L1[1] / 3]); B.tint(STONE_D); }
    else { B.tint(STONE_D); B.quad('stein', [L0[0], yA, L0[1]], [q0[0], yA, q0[1]], [q1[0], yA, q1[1]], [L1[0], yA, L1[1]], 0, 1, 0); }
    // jeder sichtbare Streifen ist ebener Boden; unter Wasser nur ein schmaler Saum vor der Front (dort hing die Kaihöhe sonst in der Luft)
    if (!sea) apronFloor = addAnkerFloor([L0, q0, q1, L1], yA, { sink: false, wall: true });
    else apronFloor = addAnkerFloor([[q0[0] - hx * 0.15, q0[1] - hz * 0.15], q0, q1, [q1[0] - hx * 0.15, q1[1] - hz * 0.15]], yA, { sink: false, wall: true });
    own.push(apronFloor);
    // Außenkante bis in den Grund: am fallenden Hang schwebt der Streifen sonst
    B.quad('stein', [L0[0], yA - 1.1, L0[1]], [L1[0], yA - 1.1, L1[1]], [L1[0], yA, L1[1]], [L0[0], yA, L0[1]], -hx, 0, -hz);
    sA1 = B.snap();
  }
  const pin = par ? RETAIN.parTh : 0;
  const I0: P = [q0[0] + hx * pin, q0[1] + hz * pin], I1: P = [q1[0] + hx * pin, q1[1] + hz * pin];
  if (coping) {
    // Hang-Mauern ohne helle Decksteine: am unregelmäßigen Hang lasen sich die Bänder als verstreute Fliesen
    if (S.plain) { B.tint(STONE_D); B.quad('stein', [I0[0], yC, I0[1]], [I1[0], yC, I1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], 0, 1, 0); }
    else { B.tint(COPING); B.quad('koralle', [I0[0], yC, I0[1]], [I1[0], yC, I1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], 0, 1, 0); }
    own.push(addAnkerFloor([I0, I1, H1, H0], yC, { sink: false, wall: true }));
    B.tint(STONE);
    B.quad('stein', [H0[0], yC - 1.1, H0[1]], [H1[0], yC - 1.1, H1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], hx, 0, hz);
  }
  if (par) {
    B.tint(STONE);
    B.quad('stein', [I0[0], yHi, I0[1]], [I1[0], yHi, I1[1]], [I1[0], yTop, I1[1]], [I0[0], yTop, I0[1]], hx, 0, hz);
    B.tint(COPING);
    B.quad('koralle', [q0[0] - hx * 0.05, yTop, q0[1] - hz * 0.05], [q1[0] - hx * 0.05, yTop, q1[1] - hz * 0.05], [I1[0] + hx * 0.02, yTop, I1[1] + hz * 0.02], [I0[0] + hx * 0.02, yTop, I0[1] + hz * 0.02], 0, 1, 0);
    const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
    sink.blockers.push(parBlock = { x: sink.ox + (q0[0] + I1[0]) / 2, z: sink.oz + (q0[1] + I1[1]) / 2, r: Math.hypot(l, pin) / 2, hw: l / 2 + 0.05, hd: pin / 2, yaw: Math.atan2(-(q1[1] - q0[1]), q1[0] - q0[0]), top: yTop });
  }
  // Stirnseiten an offenen Enden (Gassen, Häuser, flache Kanten, Treppen)
  B.tint(STONE);
  // (zum Meer hin liegt der Fundamentstreifen unter Wasser: die Stirn deckt nur die Mauer, sonst ragt eine Platte ins Wasser)
  const e0: P = apron && !sea ? L0 : q0, e1: P = apron && !sea ? L1 : q1, f0: P = coping ? H0 : q0, f1: P = coping ? H1 : q1;
  if (first) B.quad('stein', [e0[0], yF, e0[1]], [f0[0], yF, f0[1]], [f0[0], t0, f0[1]], [e0[0], t0, e0[1]], -ex, 0, -ez);
  if (last) B.quad('stein', [f1[0], yF, f1[1]], [e1[0], yF, e1[1]], [e1[0], t1, e1[1]], [f1[0], t1, f1[1]], ex, 0, ez);
  skipAcross(f, p0, p1, nx, nz);
  // 4.9.6e-Fix: zum Meer hin endet das Gelände an der Mauer – Feldpunkte im Fundamentstreifen unter den Streifen senken (sonst ragten
  // schräge Geländedreiecke vor der Kaimauer aus dem Wasser, und die Laufhöhe lief dort schräg ins Meer)
  if (sea) clampSide(f, q0, q1, ex, ez, -hx, -hz, RB + 0.6, yA - 0.1);
  // 4.9.8a-Polish: auch ohne Meer bleibt das Feld unter dem Fundamentstreifen (graue Gelände-Zelte durch den Streifen am Ost-Kai)
  else if (apron) clampSide(f, q0, q1, ex, ez, -hx, -hz, RB, yA - 0.05);
  // 4.9.8a-Hotfix: Grundriss für die Bau-Prüfung (`tests/ankerClearance.test.ts`)
  {
    const o0 = apron && !sea ? L0 : q0, o1 = apron && !sea ? L1 : q1, n0 = coping ? H0 : par ? I0 : q0, n1 = coping ? H1 : par ? I1 : q1;
    const foot: RetainFoot = { poly: [o0, o1, n1, n0], line: [q0, q1], top: Math.max(t0, t1, yC), low: yA, first, last, len: Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), src: built ?? (S.plain ? 'feld' : 'terrasse'), cap: yC, apron, coping, par: !!par, sea };
    (sink.retains ??= []).push(foot);
    RETAIN_PARTS.set(foot, { s0, s1: B.snap(), sA0, sA1, own, apronFloor, parBlock, hs: [hx, hz], q: [q0, q1] });
  }
  (sink.edges ??= []).push([p0[0], p0[1], p1[0], p1[1]]);
}

/** Feldpunkte auf einer Seite einer Kante zur Rampe heben: Höhe ≥ yTop − k · Abstand (Dünen statt Mauerstücken am Strand) */
function rampSide(f: AnkerFine, a: P, b: P, ex: number, ez: number, sx: number, sz: number, w: number, yTop: number, k: number): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const xs = [a[0], b[0], a[0] + sx * w, b[0] + sx * w], zs = [a[1], b[1], a[1] + sz * w, b[1] + sz * w];
  const i0 = Math.max(0, Math.floor(Math.min(...xs) - f.x0) - 1), i1 = Math.min(f.nx - 1, Math.ceil(Math.max(...xs) - f.x0) + 1);
  const j0 = Math.max(0, Math.floor(Math.min(...zs) - f.z0) - 1), j1 = Math.min(f.nz - 1, Math.ceil(Math.max(...zs) - f.z0) + 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = f.x0 + i - a[0], dz = f.z0 + j - a[1], u = dx * ex + dz * ez, s = dx * sx + dz * sz;
    if (s < -0.6 || s > w) continue;
    // an den Enden weich auslaufen (kein Keil quer zum Strand)
    const end = u < 0 ? -u : u > L ? u - L : 0;
    if (end > 1.5) continue;
    const y = Math.round((yTop - k * Math.max(0, s) - end * 0.5) * 100), q = j * f.nx + i;
    if (f.h[q] < y) f.h[q] = y;
  }
}

/** Feldpunkte auf einer Seite einer Mauerlinie (Richtung (sx, sz), Breite w) auf höchstens yMax senken */
function clampSide(f: AnkerFine, a: P, b: P, ex: number, ez: number, sx: number, sz: number, w: number, yMax: number): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), lim = Math.round(yMax * 100);
  const xs = [a[0], b[0], a[0] + sx * w, b[0] + sx * w], zs = [a[1], b[1], a[1] + sz * w, b[1] + sz * w];
  const i0 = Math.max(0, Math.floor(Math.min(...xs) - f.x0)), i1 = Math.min(f.nx - 1, Math.ceil(Math.max(...xs) - f.x0));
  const j0 = Math.max(0, Math.floor(Math.min(...zs) - f.z0)), j1 = Math.min(f.nz - 1, Math.ceil(Math.max(...zs) - f.z0));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = f.x0 + i - a[0], dz = f.z0 + j - a[1], u = dx * ex + dz * ez, s = dx * sx + dz * sz;
    // 4.9.8a-Polish: schon ab knapp vor der Mauerfront (ein Feldpunkt 1 – 4 cm vor der Front stand sonst als graue Zeltspitze vor der Kaimauer)
    if (u < -0.3 || u > L + 0.3 || s <= 0.001 || s > w) continue;
    const k = j * f.nx + i;
    if (f.h[k] > lim) f.h[k] = lim;
  }
}

function* retainRing(B: Batch, sink: AnkerSink, Hh: H, f: AnkerFine, R: RetainRing): Generator<void, void> {
  const RB = RETAIN.band, poly = R.poly, n = poly.length, kai = !!R.kai, built = R.built;
  let ar = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; }
  const sg = ar > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.2) continue;
    const ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L, nx = ez * sg, nz = -ex * sg;
    const ns = Math.max(1, Math.round(L / RETAIN.seg));
    // Abschnitte: Stufe (+ = Innenfläche höher), Höhen beider Seiten aus den Feldpunkten
    const segs: (RetainPiece | null)[] = [];
    for (let k = 0; k < ns; k++) {
      const p0 = lerp2(a, b, k / ns), p1 = lerp2(a, b, (k + 1) / ns), mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
      const yIn = R.yIn(mx, mz), out = gh(Hh, mx + nx * 1.9, mz + nz * 1.9);
      const d = yIn - out;
      const want = Math.abs(d) > RETAIN.min;
      if (!want || R.open(mx, mz, ex, ez, nx, nz)) { segs.push(null); continue; }
      const up = d > 0, hs = up ? -1 : 1;
      let yHi: number, yLo: number;
      if (built) {
        // innen der Belag selbst, außen das höchste Gelände im Streifen
        const side = sideMax(f, p0, p1, nx, nz, 1, RB + 0.15);
        if (up) { yHi = yIn; yLo = side > -Infinity ? side : out; } else { yHi = Math.max(side, out); yLo = yIn; }
      } else {
        const hiF = sideMax(f, p0, p1, nx, nz, hs, RB + 0.15), loF = sideMax(f, p0, p1, nx, nz, -hs, RB + 0.15);
        yHi = Math.max(hiF, up ? yIn : out); yLo = loF > -Infinity ? loF : up ? out : yIn;
      }
      // Brüstung auf der hohen Seite – nie auf einem Belag (sie verengte die Treppe)
      segs.push({ p0, p1, ex, ez, nx, nz, up, yHi, yLo, par: !kai && !(built === 'stair' && up) && yHi - yLo > RETAIN.parapet, first: false, last: false, kai, built, yIn: R.yIn });
    }
    for (let k = 0; k < segs.length; k++) {
      const S = segs[k];
      if (!S) continue;
      S.first = k === 0 || !segs[k - 1]; S.last = k === segs.length - 1 || !segs[k + 1];
      for (const T of clipPiece(S, R.clear)) retainPiece(B, sink, f, T);
    }
    yield;
  }
}

/** Steilste zulässige Feldkante in der Stadt (m je Meter); darüber setzt `fieldStepSteps` eine Stützmauer */
export const FIELD_STEP = 0.45;

/**
 * 4.9.6e-Fix: Abschluss-Durchlauf über das fertige Feld (nach dem Absenken, vor dem Geländenetz): jede verbliebene Kante zwischen zwei
 * Feldpunkten mit mehr als `FIELD_STEP` Höhenunterschied – Ränder der Hallenböden, Kappen der Stadt-Grundfläche, Hangkanten am Stadtrand –
 * bekommt eine Stützmauer. Die Linie entsteht wie bei Marching Squares durch die Mitten der steilen Zellkanten, gerade Stücke werden
 * zusammengefasst. Zellen unter Bauten, Böden und Treppen bleiben aus (die decken sich selbst).
 */
/** Douglas-Peucker: Linienzug mit höchstens `tol` Abweichung vereinfachen (geschlossene Züge über den fernsten Punkt geteilt) */
function simplifyLine(line: P[], tol: number): P[] {
  if (line.length < 3) return line.slice();
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const A = line[a], Bp = line[b], ex = Bp[0] - A[0], ez = Bp[1] - A[1], L = Math.hypot(ex, ez);
    let best = -1, bi = -1;
    for (let q = a + 1; q < b; q++) {
      const d = L < 1e-6 ? Math.hypot(line[q][0] - A[0], line[q][1] - A[1]) : Math.abs((line[q][0] - A[0]) * ez - (line[q][1] - A[1]) * ex) / L;
      if (d > best) { best = d; bi = q; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return line.filter((_, q) => keep[q]);
}

export function* fieldStepSteps(B: Batch, sink: AnkerSink, inTown: (x: number, z: number) => boolean, covered: (x: number, z: number) => boolean): Generator<void, void> {
  const f = ankerFine();
  if (!f) return;
  const { nx, x0, z0, h } = f, lim = FIELD_STEP * 100;
  // eine Kante ist eine Stufe, wenn der Höhensprung in DIESER Zelle liegt – gleichmäßig steile Hänge (davor und dahinter ebenso steil) bleiben Hang
  const cliff = (a: number, b: number): boolean => {
    const d = h[b] - h[a];
    if (Math.abs(d) <= lim) return false;
    const st = b - a, pa = a - st, pb = b + st;
    if (pa < 0 || pb >= h.length) return true;
    return !(Math.abs(h[a] - h[pa]) > lim * 0.6 && Math.abs(h[pb] - h[b]) > lim * 0.6);
  };
  // 4.9.6e-Fix: auch Laufdecks (Rampen, Brücken) decken ihre Kante selbst – sonst stand am oberen Ende der Bastions-Rampe eine Stufenmauer
  // mit Brüstung quer über dem Aufgang (die Bastion war nicht mehr erreichbar)
  const onDeck = deckFootprint(sink);
  const coverAt = (x: number, z: number) => covered(x, z) || !!ankerFloorAt(x, z) || stairHeight(x, z) === stairHeight(x, z) || onDeck(x, z);
  const clear = retainClear(sink, covered);
  // Mitten der steilen Kanten: Schlüssel je Kante (waagrecht: 2k, senkrecht: 2k + 1)
  const i0 = Math.max(0, Math.floor(-130 - x0)), i1 = Math.min(f.nx - 2, Math.ceil(125 - x0)), j0 = Math.max(0, Math.floor(-190 - z0)), j1 = Math.min(f.nz - 2, Math.ceil(80 - z0));
  const segs: [number, number, number, number][] = [];
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (f.skip[k]) continue;
      const cx = x0 + i + 0.5, cz = z0 + j + 0.5;
      if (!inTown(cx, cz)) continue;
      const c = [k, k + 1, k + 1 + nx, k + nx], X = [x0 + i, x0 + i + 1, x0 + i + 1, x0 + i], Z = [z0 + j, z0 + j, z0 + j + 1, z0 + j + 1];
      let cov = false;
      for (let e = 0; e < 4 && !cov; e++) cov = coverAt(X[e], Z[e]);
      if (cov) continue;
      const mids: [number, number][] = [];
      for (let e = 0; e < 4; e++) { const a = c[e], b = c[(e + 1) & 3]; if (cliff(a, b)) mids.push([(X[e] + X[(e + 1) & 3]) / 2, (Z[e] + Z[(e + 1) & 3]) / 2]); }
      if (mids.length === 2) segs.push([mids[0][0], mids[0][1], mids[1][0], mids[1][1]]);
      else if (mids.length === 4) { segs.push([mids[0][0], mids[0][1], mids[1][0], mids[1][1]]); segs.push([mids[2][0], mids[2][1], mids[3][0], mids[3][1]]); }
      else if (mids.length === 3) segs.push([mids[0][0], mids[0][1], mids[2][0], mids[2][1]]);
    }
    if ((j & 31) === 0) yield;
  }
  // zu Linien verketten (Endpunkte liegen auf Kantenmitten: exakt gleich)
  const key = (x: number, z: number) => Math.round(x * 2) * 100003 + Math.round(z * 2);
  const at = new Map<number, number[]>();
  segs.forEach((s, n) => { for (const [x, z] of [[s[0], s[1]], [s[2], s[3]]]) { const q = key(x, z); const a = at.get(q); if (a) a.push(n); else at.set(q, [n]); } });
  const used = new Uint8Array(segs.length);
  const chains: P[][] = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue;
    used[s0] = 1;
    const line: P[] = [[segs[s0][0], segs[s0][1]], [segs[s0][2], segs[s0][3]]];
    for (const dir of [1, 0]) {
      for (;;) {
        const end = dir ? line[line.length - 1] : line[0];
        const nb = (at.get(key(end[0], end[1])) ?? []).find((m) => !used[m]);
        if (nb === undefined) break;
        used[nb] = 1;
        const s = segs[nb], far: P = key(s[0], s[1]) === key(end[0], end[1]) ? [s[2], s[3]] : [s[0], s[1]];
        if (dir) line.push(far); else line.unshift(far);
      }
    }
    chains.push(line);
  }
  // gerade Stücke zusammenfassen und als Mauern bauen
  let built = 0;
  for (const line of chains) {
    // kurze Stücke (einzelne steile Zellen) bleiben Hang – als Mauer wären es Stümpfe
    let len = 0;
    for (let q = 1; q < line.length; q++) len += Math.hypot(line[q][0] - line[q - 1][0], line[q][1] - line[q - 1][1]);
    if (len < 1.5) continue;
    // die Kantenmitten des 1-m-Rasters bilden an schrägen Kanten eine Säge – zur Linie glätten (Abweichung ≤ 0,65 m, innerhalb der
    // 1,45-m-Bänder von Fundament und Decksteinen) und danach wieder in Stücke ≤ RETAIN.seg teilen (Höhen je Stück)
    const simple = simplifyLine(line, 0.65), pts: P[] = [simple[0]];
    for (let q = 1; q < simple.length; q++) {
      const a = simple[q - 1], b = simple[q], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / RETAIN.seg));
      for (let t = 1; t <= n; t++) pts.push([a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n]);
    }
    // erst alle Stücke der Linie am unveränderten Feld beurteilen, dann Dünen anheben, dann Mauern bauen (eine Düne hob sonst die tiefe
    // Seite des Nachbarstücks an, und dort blieb ein kurzer Mauerstumpf im Sand)
    const ramps: (() => void)[] = [], walls: RetainPiece[] = [];
    for (let q = 1; q < pts.length; q++) {
      const p0 = pts[q - 1], p1 = pts[q], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (L < 0.2) continue;
      const ex = (p1[0] - p0[0]) / L, ez = (p1[1] - p0[1]) / L, nx = ez, nz = -ex, mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
      const yA = fineGround(f, mx + nx * 0.6, mz + nz * 0.6), yB = fineGround(f, mx - nx * 0.6, mz - nz * 0.6);
      if (!(Math.abs(yA - yB) > RETAIN.min)) continue;
      // `n` zeigt nach außen, innen (−n) liegt hier die hohe Seite, wenn up
      const up = yB > yA, hs = up ? -1 : 1;
      const yHi = sideMax(f, p0, p1, nx, nz, hs, RETAIN.band + 0.15), yLo = sideMax(f, p0, p1, nx, nz, -hs, RETAIN.band + 0.15);
      if (!(yHi > -Infinity && yLo > -Infinity) || yHi - yLo < RETAIN.min) continue;
      // zum Strand hin (tiefe Seite Sand knapp über dem Wasser, hohe Seite ungepflastert): kein Mauerstück mitten im Sand, sondern eine
      // Düne – das Feld auf der tiefen Seite steigt bis an die Kante an (höchstens 42 % Neigung)
      if (yLo < 0.6 && sideMax(f, p0, p1, nx, nz, -hs, RETAIN.band + 0.15, true) >= -0.3 && fineMask(f, f.cob, mx - nx * hs * 1.2, mz - nz * hs * 1.2) <= 0) {
        ramps.push(() => rampSide(f, p0, p1, ex, ez, -nx * hs, -nz * hs, (yHi - yLo) / 0.42 + 0.5, yHi, 0.42));
        continue;
      }
      walls.push({ p0, p1, ex, ez, nx, nz, up, yHi, yLo, par: yHi - yLo > RETAIN.parapet && yLo > 0.3, first: q === 1, last: q === pts.length - 1, plain: true, kai: yLo <= 0.3 });
    }
    for (const r of ramps) r();
    // 4.9.8a-Polish: offene Enden (Stirnseiten) auch an Lücken der Linie (Dünen, flache Stücke). 4.9.8a-Hotfix: ohne Gehrung und ohne
    // Höhen je Ende – jedes Stück liegt eben (die geneigten Bänder lasen sich als schiefe Platten)
    const same = (a: P, b: P) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    for (let q = 0; q < walls.length; q++) {
      const w = walls[q], prev = walls[q - 1], next = walls[q + 1];
      w.first = !prev || !same(prev.p1, w.p0) || prev.up !== w.up;
      w.last = !next || !same(w.p1, next.p0) || next.up !== w.up;
    }
    for (const w of walls) {
      for (const T of clipPiece(w, clear)) retainPiece(B, sink, f, T);
      if (++built % 40 === 0) yield;
    }
  }
}

/**
 * 4.9.6e-Fix: Stützmauern um Böden und Treppen, die in den Hang geschnitten sind – statt der Gruben, die das Absenken des Geländes riss. Die
 * Mauer steht genau an der Kante des Belags, außen liegen Decksteine (ab 0,9 m mit Brüstung); Treppen über tieferem Gelände bekommen eine
 * Mauerfront mit Fundamentstreifen. Häuser, Nachbarböden und kreuzende Gassen bleiben offen. Läuft VOR `sinkAnkerGround`.
 */
export function* floorWallSteps(B: Batch, sink: AnkerSink, Hh: H, inLot: (x: number, z: number) => boolean, inHall: (x: number, z: number) => boolean): Generator<void, void> {
  const f = ankerFine();
  if (!f) return;
  // 4.9.6e-Fix: wo ein Laufdeck (Rampe, Brücke) an den Boden anschließt, bleibt die Kante offen (die Bastion hatte eine Brüstung quer über dem Rampenkopf)
  const onDeck = deckFootprint(sink), clear = retainClear(sink, inLot);
  for (const F of ankerSinkFloors()) {
    let cx = 0, cz = 0, ar = 0;
    for (let i = 0; i < F.poly.length; i++) { const a = F.poly[i], b = F.poly[(i + 1) % F.poly.length]; ar += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; }
    cx /= F.poly.length; cz /= F.poly.length;
    // 4.9.8a-Hotfix: Podeste, Stufen und Wangen der Haustreppen bekommen keinen Mauerring – ihre Steinblöcke reichen selbst bis unter den Grund.
    // Der Ring stand sonst als zweite Mauer samt Pflasterstreifen und Brüstung um die Treppe (Steinkästen vor Fassaden, Blöcke im Geländer)
    if (Math.abs(ar) / 2 < 1.2 || inHall(cx, cz) || clear.door(cx, cz)) continue;
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => {
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      if (inLot(ox, oz) || inHall(ox, oz) || laneCrossing(mx, mz, ex, ez) || onDeck(ox, oz)) return true;
      if (stairHeight(ox, oz) === stairHeight(ox, oz)) return true;
      const N = ankerFloorAt(ox, oz);
      return !!N && N !== F;
    };
    yield* retainRing(B, sink, Hh, f, { poly: F.poly, yIn: () => F.y, built: 'floor', open, clear });
  }
  for (let si = 0; si < ANKER_STAIRS.length; si++) {
    const s = ANKER_STAIRS[si];
    const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, px = -uz, pz = ux, w = s.hw + 0.06;
    const poly: P[] = [[s.ax + px * w, s.az + pz * w], [s.bx + px * w, s.bz + pz * w], [s.bx - px * w, s.bz - pz * w], [s.ax - px * w, s.az - pz * w]];
    const yIn = (x: number, z: number) => s.ay + (s.by - s.ay) * Math.max(0, Math.min(1, ((x - s.ax) * ux + (z - s.az) * uz) / s.len));
    // nur die Wangen (Längsseiten); die Enden schließen an Gasse oder Podest an
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => {
      if (Math.abs(ex * ux + ez * uz) < 0.7) return true;
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      return inLot(ox, oz) || inHall(ox, oz) || !!ankerFloorAt(ox, oz) || stairHeight(ox, oz) === stairHeight(ox, oz);
    };
    yield* retainRing(B, sink, Hh, f, { poly, yIn, built: 'stair', open, clear: retainClear(sink, inLot, si) });
  }
}

/**
 * 4.9.6e-Fix: Stützmauern an den freien Rändern der Patios (Terrakotta-Böden aus `propSteps`, die erst nach `floorWallSteps` entstehen).
 * Offen bleiben Ränder an Häusern, Gassen, Treppen, Laufdecks und anderen Böden – wie bei `floorWallSteps`.
 */
export function* patioWallSteps(B: Batch, sink: AnkerSink, Hh: H, patios: readonly { poly: readonly (readonly [number, number])[]; y: number }[], inLot: (x: number, z: number) => boolean): Generator<void, void> {
  const f = ankerFine();
  if (!f) return;
  const onDeck = deckFootprint(sink);
  for (const P of patios) {
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => {
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      if (inLot(ox, oz) || laneCrossing(mx, mz, ex, ez) || onDeck(ox, oz)) return true;
      if (stairHeight(ox, oz) === stairHeight(ox, oz)) return true;
      const N = ankerFloorAt(ox, oz);
      return !!N && N.poly !== P.poly;
    };
    yield* retainRing(B, sink, Hh, f, { poly: P.poly as P[], yIn: () => P.y, built: 'floor', open, clear: retainClear(sink, inLot) });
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
  // 4.9.8a-Polish: Außenseiten je Stück vorab, damit jeder Knoten gehrt werden kann – vorher endeten Körper, Wehrgang und Brüstung rechtwinklig
  // zur eigenen Richtung, und an jedem Knick klaffte außen ein Keil (bis 0,3 m: Blick durch den Wehrgang auf den Hang)
  const outN = pieces.map(([a, b]): P => {
    const L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
    return uz * ((a.x + b.x) / 2 - cx) - ux * ((a.z + b.z) / 2 - cz) < 0 ? [-uz, ux] : [uz, -ux];
  });
  const rawMiter = (k: number, end: 0 | 1): P | null => {
    const j = end ? k + 1 : k - 1;
    return j < 0 || j >= pieces.length ? null : retainMiter(outN[k][0], outN[k][1], outN[j][0], outN[j][1]);
  };
  // Versatz der Bandkante entlang des Stücks an beiden Enden zusammen
  const shift = (q: number) => {
    const [a, b] = pieces[q], L = Math.hypot(b.x - a.x, b.z - a.z);
    let d = 0;
    for (const e of [0, 1] as const) { const m = rawMiter(q, e); if (m) d += (Math.abs(m[0] * (b.x - a.x) + m[1] * (b.z - a.z)) / L) * th; }
    return L - d;
  };
  const miterAt = (k: number, end: 0 | 1): P => {
    const j = end ? k + 1 : k - 1, m = rawMiter(k, end);
    // nicht umklappen: auf keinem der beiden Stücke kreuzen sich die Kanten (gleiche Prüfung von beiden Seiten: beide gehren oder keins)
    return m && shift(k) > 0.1 && shift(j) > 0.1 ? m : outN[k];
  };
  for (let pk = 0; pk < pieces.length; pk++) {
    const [a, b, first, last] = pieces[pk];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    const nx = outN[pk][0], nz = outN[pk][1], mA = miterAt(pk, 0), mB = miterAt(pk, 1);
    const yB = Math.min(a.yG, b.yG, gh(Hh, a.x + nx * th, a.z + nz * th, 0), gh(Hh, b.x + nx * th, b.z + nz * th, 0), gh(Hh, a.x - nx * th, a.z - nz * th, 0)) - 2;
    const O = (p: WallNode, o: number, y: number): V3 => { const m = p === a ? mA : mB; return [p.x + m[0] * o, y, p.z + m[1] * o]; };
    // gehrter Knick: der Keil zwischen den beiden Laufdecks (Rechtecke je Stück) ist sichtbar Wehrgang – als Boden in Wehrgang-Höhe eintragen
    // (sonst fiel die Laufhöhe dort auf das Gelände 5 m tiefer)
    if (pk + 1 < pieces.length && mB !== outN[pk]) {
      const nj = outN[pk + 1];
      for (const sd of [1, -1]) addAnkerFloor([[b.x, b.z], [b.x + nx * th * sd, b.z + nz * th * sd], [b.x + mB[0] * th * sd, b.z + mB[1] * th * sd], [b.x + nj[0] * th * sd, b.z + nj[1] * th * sd]], b.yW, { sink: false, wall: true });
    }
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
    const deck: Deck = { x: sink.ox + (a.x + b.x) / 2, z: sink.oz + (a.z + b.z) / 2, hw: th, hl: L / 2 + (first || last ? 0 : 0.05), yaw: Math.atan2(ux, uz), y0: a.yW, y1: b.yW, r2: (L / 2 + th + 1) ** 2 };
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
    const A2 = (t: number, o: number): [number, number] => [fx + dx * t + px * o, fz + dz * t + pz * o];
    B.quad('koralle', A(t0, -w / 2, y), A(t1, -w / 2, y), A(t1, w / 2, y), A(t0, w / 2, y), 0, 1, 0);
    // Laufhöhe = Tritt (das Deck darunter ist nur die Rampe: ohne die Tritt-Böden sanken die Füße bis 0,19 m in jede Stufe)
    addAnkerFloor([A(t0, -w / 2, y), A(t1, -w / 2, y), A(t1, w / 2, y), A(t0, w / 2, y)].map((q) => [q[0], q[2]] as [number, number]), y);
    B.quad('stein', A(t0, -w / 2, y0 - 1.5), A(t0, w / 2, y0 - 1.5), A(t0, w / 2, y), A(t0, -w / 2, y), -ux, 0, -uz);
    // 4.9.6e-Fix: die Wangen reichen bis unter das tiefste Gelände neben der Stufe – oben am Wehrgang lag es bis 5 m tiefer als der Treppenfuß
    // (unter dem Podest klaffte eine offene Lücke)
    for (const s of [-1, 1]) {
      const yb = Math.min(y0 - 1.5, gh(Hh, ...A2(t0, (s * w) / 2 + s * 0.4), 0) - 0.6, gh(Hh, ...A2(t1, (s * w) / 2 + s * 0.4), 0) - 0.6);
      B.quad('stein', A(t0, (s * w) / 2, yb), A(t1, (s * w) / 2, yb), A(t1, (s * w) / 2, y), A(t0, (s * w) / 2, y), px * s, 0, pz * s);
    }
  }
  // 4.9.6e-Fix: Stirnwand am oberen Ende (der Aufgang endet seitlich am Wehrgang; vorn sah man unter das Podest)
  {
    const ex = tx + ux * 0.4, ez = tz + uz * 0.4, yb = Math.min(y0 - 1.5, Math.min(gh(Hh, ex - px * w * 0.5, ez - pz * w * 0.5, 0), gh(Hh, ex + px * w * 0.5, ez + pz * w * 0.5, 0)) - 0.6);
    const E = (o: number, yy: number): V3 => [tx + px * o, yy, tz + pz * o];
    B.quad('stein', E(w / 2, yb), E(-w / 2, yb), E(-w / 2, yTop), E(w / 2, yTop), ux, 0, uz);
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
