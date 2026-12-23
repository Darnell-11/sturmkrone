// Ankerglück 4.9.6e: Mauerwerk der Großinsel – Kaimauer und Stützmauern an den Terrassenkanten, die 189-m-Stadtmauer mit Wehrgang (Laufdecks,
// Zinnen, Aufgänge), Stadttor über der Kaprampe, Schlupfpforte, Wachturm, Kanonen-Bastion auf dem Festungs-Kap und die sechs Torbögen der Gassen.
// Alles Bruchstein (Poly-Haven-Satz) mit tiefem Fuß: nichts schwebt am Hang.
import { ANKER_GATE, ANKER_LANES, ANKER_SPOTS, ANKER_TERRACES, ANKER_WALL, ANKER_WALL_REAR, pointInPoly, polyDist, rearWallGap, segDist, type P2 } from '../../data/ankerIsland';
import type { Blocker, Deck } from '../islandGround';
import { ANKER_STAIRS, BAND_SKIRT, addAnkerFloor, ankerFine, ankerFloorAt, ankerFloorBelow, dropAnkerFloors, type AnkerFloor, ankerSinkFloors, fineGround, fineMask, skipAnkerCell, stairHeight, type AnkerFine } from './ankerField';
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
    // 4.9.8a-Wall-Fix: Stadtrand = außen kein Pflaster (Wiese, Fels, Hang)
    const rampart = (mx: number, mz: number, nx: number, nz: number) => fineMask(f, f.cob, mx + nx * RAMPART.out, mz + nz * RAMPART.out) <= 0 && fineMask(f, f.cob, mx + nx * (RAMPART.out + 2), mz + nz * (RAMPART.out + 2)) <= 0;
    yield* retainRing(B, sink, Hh, f, { poly: T.poly, yIn: (x, z) => T.y + (T.gx ?? 0) * x + (T.gz ?? 0) * z, kai: T.id === 'kai', open, clear, rampart, walled: (mx, mz) => rearWallGap(mx, mz) < REAR_WALL.gap });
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
  /** `d` = Stufe innen − außen (m) an dieser Stelle */
  open: (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number, d: number) => boolean;
  /** 4.9.8a-Hotfix: Freiräume (Treppen, Häuser), an denen die Mauer bündig endet */
  clear?: RetainClear;
  /** 4.9.8a-Wall-Fix: Stadtrand – diese Kante bekommt die Brüstung der Stadtmauer (Höhe, Stärke, Zinnen), siehe `RAMPART` */
  rampart?: (mx: number, mz: number, nx: number, nz: number) => boolean;
  /** 4.9.8a-Wall-2: unter der Nordmauer – keine Brüstung (die Mauer steht davor) */
  walled?: (mx: number, mz: number) => boolean;
}

/** Ein Mauerabschnitt p0 → p1 (n zeigt nach außen, `up` = innen höher); `first`/`last` = offene Enden mit Stirnseite */
interface RetainPiece {
  p0: P; p1: P; ex: number; ez: number; nx: number; nz: number; up: boolean; yHi: number; yLo: number; par: boolean; first: boolean; last: boolean;
  kai?: boolean; built?: 'floor' | 'stair'; yIn?: (x: number, z: number) => number; plain?: boolean;
  /** 4.9.8a-Hotfix: Ende an einem Freiraum (Treppe, Haus) – kein Überstand über das Ende hinaus, die Stirn schließt bündig */
  cut0?: boolean; cut1?: boolean;
  /**
   * 4.9.8a-Rescue: Breite von Fundamentstreifen (`bLo`, tiefe Seite) und Decksteinen (`bHi`, hohe Seite), Standard `RETAIN.band`. Vor einer
   * Haustreppe werden nur die Bänder schmaler (sie enden an der Wange) – die Mauer selbst bleibt stehen.
   */
  bLo?: number; bHi?: number;
  /** 4.9.8a-Wall-Fix: Stadtrand – Brüstung der Stadtmauer (`WALL.par`, `WALL.parTh`) mit Zinnen */
  ramp?: boolean;
  /** 4.9.8a-Rescue: die Brüstung endet am Anfang/Ende, die Mauer läuft ohne Brüstung weiter bis an die Treppenwange (Stirn der Brüstung) */
  parEnd0?: boolean; parEnd1?: boolean;
  /** 4.9.8a-Rescue: Überstand an einem geschnittenen Ende bis an die Treppenwange (< 0,5 m; fehlt = bündig am Ende) */
  ov0?: number; ov1?: number;
  /** 4.9.8a-Rescue: Bandbreite des Nachbarstücks am Anfang/Ende (schmaler: die Stirn des eigenen Bands ab dort schließen) */
  nLo0?: number; nHi0?: number; nLo1?: number; nHi1?: number;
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
 * 4.9.8a-Hotfix: Freiraum-Regeln der Stützmauern. Haustreppen (Podest, Stufen, Wangen, Geländer: `sink.stairFeet`), Gassentreppen
 * (`ANKER_STAIRS`) und Häuser bleiben frei von der Mauerlinie. 4.9.8a-Rescue: nur noch die Mauer selbst (Front, Brüstung) endet an der Treppe –
 * auf den Zentimeter an der Wange (`RETAIN_CUT`); Fundamentstreifen und Decksteine werden davor schmaler (`stair`). Vorher fiel jedes Mauerstück
 * weg, dessen 1,45-m-Band eine Haustreppe berührte, und die Schnitte lagen im 0,5-m-Raster (Lücken bis 0,5 m neben der Wange).
 */
export interface RetainClear {
  /** Punkt in einer Haustreppe; `m` = Rand außerhalb des Grundrisses (Standard 6 cm) */
  door: (x: number, z: number, m?: number) => boolean;
  /** Punkt auf einer Gassentreppe oder tief in einem Haus (für die Mauerlinie) */
  line: (x: number, z: number) => boolean;
  /** 4.9.8a-Rescue: Punkt auf einer Gassentreppe (für die Mauerlinie; dort bleibt das Gelände als Rampe unter den Stufen) */
  lane: (x: number, z: number) => boolean;
  /** 4.9.8a-Rescue: Punkt in einer Haustreppe samt Wangen und Geländer (für die Bänder) */
  stair: (x: number, z: number) => boolean;
  /**
   * Punkt der Mauerlinie (Richtung u) liegt schon auf einer gebauten Mauer, die mindestens so hoch (`top`) und so tief (`low`) reicht –
   * dieselbe Kante zweier Nachbarflächen bekam sonst zwei Mauern 0 – 14 cm auseinander (lose Scheibe neben der Mauer)
   */
  occ: (x: number, z: number, ux: number, uz: number, top: number, low: number) => boolean;
}
/**
 * 4.9.8a-Rescue: Abstände an Treppen (m). `door`: die Mauerlinie endet 1 cm vor dem Grundriss der Haustreppe (= 3 cm vor der Wange);
 * `lane`: Gassentreppen wie im Hotfix 5 cm innerhalb der Tritte (die Mauerstirn deckt die Fuge); `band`: Bänder bleiben 2 cm vor jeder Haustreppe; `min`: kürzester Mauerrest
 * zwischen zwei Treppen; `fine`: Abtastung der Linie, danach Halbierung auf unter 1 cm
 */
export const RETAIN_CUT = { door: 0.01, lane: -0.05, band: 0.02, min: 0.35, fine: 0.05 } as const;
export function retainClear(sink: AnkerSink, inLot: (x: number, z: number) => boolean, ownStair?: number): RetainClear {
  const feet = (sink.stairFeet ?? []).map((s) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of s.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    return { poly: s.poly, x0: x0 - 0.06, x1: x1 + 0.06, z0: z0 - 0.06, z1: z1 + 0.06 };
  });
  const lane = ANKER_STAIRS.map((s, k) => ({ k, s, ux: (s.bx - s.ax) / s.len, uz: (s.bz - s.az) / s.len }));
  const door = (x: number, z: number, m = 0.06) => {
    for (const f of feet) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && polyDepth(f.poly, x, z) > -m) return true;
    return false;
  };
  const inLane = (x: number, z: number, w: number, e: number) => {
    for (const q of lane) {
      if (q.k === ownStair) continue;
      const px = x - q.s.ax, pz = z - q.s.az, l = px * q.ux + pz * q.uz, o = Math.abs(px * -q.uz + pz * q.ux);
      if (l > e && l < q.s.len - e && o < q.s.hw + w) return true;
    }
    return false;
  };
  return {
    door,
    stair: (x, z) => door(x, z, RETAIN_CUT.band),
    lane: (x, z) => inLane(x, z, RETAIN_CUT.lane, 0.05),
    line: (x, z) => inLane(x, z, RETAIN_CUT.lane, 0.05) || (inLot(x, z) && inLotDeep(inLot, x, z)),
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

/** 4.9.8a-Rescue: schmalstes Band vor einer Treppe, Raster der Bandbreite (m) */
export const RETAIN_BAND = { min: 0.1, step: 0.05 } as const;
/** 4.9.8a-Rescue: so weit (m) läuft ein offenes Mauerende bis an eine Haustreppe weiter */
export const RETAIN_REACH = 0.6;

/**
 * Einen Mauerabschnitt gegen die Freiräume prüfen. 4.9.8a-Rescue: die Mauer selbst (Front, Brüstung) fehlt nur, wo ihre LINIE in einer Haus-
 * oder Gassentreppe, tief in einem Haus oder auf einer schon gebauten, gleich hohen Mauer liegt; dort endet sie bündig mit Stirnseite an der
 * Treppenwange (Schnitt auf unter 1 cm genau). Berührt eine Treppe nur das Band, werden Fundamentstreifen bzw. Decksteine dort schmaler
 * (`bLo`/`bHi`) – vorher (Hotfix) fiel dann das ganze Mauerstück weg. Ergebnis: die Stücke (gleich breite Nachbarn zusammengefasst) und die
 * Strecken ohne Mauer, deren Zellen trotzdem aus dem Geländenetz fallen (`skips`: der geschlossene Baugrund schließt die Stufe dort senkrecht).
 */
export function clipPiece(S: RetainPiece, C: RetainClear | undefined): { pieces: RetainPiece[]; skips: [P, P][] } {
  const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!C) return { pieces: S.first && S.last && len(S.p0, S.p1) < 1 ? [] : [S], skips: [] };
  const RB = RETAIN.band, hs = S.up ? -1 : 1, hx = S.nx * hs, hz = S.nz * hs, BD = RETAIN_BAND, CU = RETAIN_CUT;
  // 4.9.8a-Rescue: ein offenes Ende bis `RETAIN_REACH` vor einer Haustreppe läuft bis in ihren Grundriss weiter – der Schnitt unten setzt die
  // Stirn dann auf den Zentimeter an die Wange, und die Bänder davor werden schmaler. Der Überstand am Ende scheiterte dort an den
  // 1,45-m-Bändern (sie berührten die Treppe schon, bevor die Mauerlinie sie erreichte): die Hangmauer neben der Schmiedetreppe endete 39 cm davor
  if ((S.first && !S.cut0) || (S.last && !S.cut1)) {
    const bodyIn = (x: number, z: number) => { for (const o of [0, 0.03, 0.06]) if (C.door(x + hx * o, z + hz * o, CU.door)) return true; return false; };
    const gap = (o: P, sx: number, sz: number): number => { for (let d = 0.02; d <= RETAIN_REACH + 1e-9; d += 0.02) if (bodyIn(o[0] + sx * d, o[1] + sz * d)) return d; return 0; };
    let p0 = S.p0, p1 = S.p1;
    if (S.first && !S.cut0) { const d = gap(p0, -S.ex, -S.ez); if (d) p0 = [p0[0] - S.ex * (d + 0.03), p0[1] - S.ez * (d + 0.03)]; }
    if (S.last && !S.cut1) { const d = gap(p1, S.ex, S.ez); if (d) p1 = [p1[0] + S.ex * (d + 0.03), p1[1] + S.ez * (d + 0.03)]; }
    if (p0 !== S.p0 || p1 !== S.p1) S = { ...S, p0, p1 };
  }
  // Körper der Mauer zur hohen Seite: die Front mit Fuge (6 cm) entscheidet, wo die Mauer steht; die Brüstung (0,44 m) nur, ob sie auf diesem
  // Stück mitläuft – sonst endete die ganze Mauer dort, wo erst die Brüstung eine schräg anstoßende Treppe berührt (bis 35 cm vor der Wange)
  const body = 0.06, parBody = RETAIN.parTh + 0.02;
  const parPt = (x: number, z: number): boolean => {
    for (const o of [parBody * 0.25, parBody * 0.5, parBody * 0.75, parBody]) if (C.door(x + hx * o, z + hz * o, CU.door)) return true;
    return false;
  };
  // belegt: auf einer gebauten Mauer (nicht für verkehrte Stücke, Hochseite unter der Tiefseite: deren Streifen schließt die Terrassenecke)
  const top = S.yHi + 0.075, low = S.yLo + 0.05, mayOcc = S.yHi > S.yLo;
  const L = len(S.p0, S.p1), at = (t: number): P => [S.p0[0] + (S.p1[0] - S.p0[0]) * t, S.p0[1] + (S.p1[1] - S.p0[1]) * t];
  const along = (a: P, b: P, fn: (x: number, z: number) => boolean): boolean => {
    const n = Math.max(2, Math.ceil(len(a, b) / 0.1));
    for (let i = 0; i <= n; i++) { const t = i / n; if (fn(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return true; }
    return false;
  };
  // die Mauer selbst steht hier nicht (Linie oder Körper in einer Treppe, Linie tief im Haus)
  const wallPt = (x: number, z: number): boolean => {
    if (C.line(x, z)) return true;
    for (const o of [0, body * 0.5, body]) if (C.door(x + hx * o, z + hz * o, CU.door)) return true;
    return false;
  };
  const blockedAt = (t: number): boolean => { const [x, z] = at(t); return wallPt(x, z) || (mayOcc && C.occ(x, z, S.ex, S.ez, top, low)); };
  // freie Breite des Bands auf einer Seite (+1 = hohe Seite): bis vor die erste Treppe (Abtastung ohne die Endpunkte: dort liegt die Wange)
  const band = (a: P, b: P, side: number): number => {
    const n = Math.max(2, Math.ceil(len(a, b) / 0.1));
    for (let o = BD.min; o <= RB + 1e-6; o += BD.step) {
      for (let i = 0; i <= n; i++) {
        const t = 0.02 + (0.96 * i) / n, x = a[0] + (b[0] - a[0]) * t + hx * side * o, z = a[1] + (b[1] - a[1]) * t + hz * side * o;
        if (C.stair(x, z)) return Math.max(BD.min, Math.round((o - BD.step) / BD.step) * BD.step);
      }
    }
    return RB;
  };
  // schneller Weg: keine Treppe im ganzen Bandbereich, kein Haus, keine Doppelmauer
  const near = along(S.p0, S.p1, (x, z) => {
    for (const o of [-RB, -RB / 2, 0, RB / 2, RB]) if (C.stair(x + hx * o, z + hz * o)) return true;
    return wallPt(x, z) || (S.par && parPt(x, z));
  }) || (mayOcc && along(S.p0, S.p1, (x, z) => C.occ(x, z, S.ex, S.ez, top, low)));
  const skips: [P, P][] = [];
  let out: RetainPiece[] = [];
  const chains: [number, number][] = [];
  if (!near) { out = [S]; chains.push([0, 0]); }
  else {
    // freie Strecken der Linie (Abtastung 5 cm, Ränder halbiert auf < 1 cm). Gesperrt: 1 = Gassentreppe (das Gelände bleibt dort als Rampe
    // unter den Stufen, wie im Hotfix), 2 = Haustreppe, Haus oder Doppelmauer (die Zellen fallen aus dem Netz, der Baugrund schließt die Stufe)
    const n = Math.max(2, Math.ceil(L / CU.fine)), blk = new Uint8Array(n + 1);
    for (let i = 0; i <= n; i++) { const t = i / n, [x, z] = at(t); blk[i] = !blockedAt(t) ? 0 : C.lane(x, z) ? 1 : 2; }
    const edge = (tf: number, tb: number): number => { for (let k = 0; k < 7; k++) { const m = (tf + tb) / 2; if (blockedAt(m)) tb = m; else tf = m; } return tf; };
    for (let i = 0; i <= n; ) {
      if (blk[i] !== 2) { i++; continue; }
      let j = i;
      while (j < n && blk[j + 1] === 2) j++;
      skips.push([at(Math.max(0, (i - 1) / n)), at(Math.min(1, (j + 1) / n))]);
      i = j + 1;
    }
    const free: [number, number, number, number][] = [];
    for (let i = 0; i <= n; ) {
      if (blk[i]) { i++; continue; }
      let j = i;
      while (j < n && !blk[j + 1]) j++;
      free.push([i === 0 ? 0 : edge(i / n, (i - 1) / n), j === n ? 1 : edge(j / n, (j + 1) / n), i === 0 ? 0 : blk[i - 1], j === n ? 0 : blk[j + 1]]);
      i = j + 1;
    }
    for (const [ta, tb, kA, kB] of free) {
      const l = (tb - ta) * L, cutA = ta > 0, cutB = tb < 1;
      // Reste zwischen zwei Treppen unter 35 cm: keine Mauer (neben einer Haustreppe fallen die Zellen aus dem Netz, der Baugrund schließt die Stufe)
      if (l < CU.min) { if (kA === 2 || kB === 2) skips.push([at(ta), at(tb)]); continue; }
      // Teilstrecken mit bzw. ohne Brüstung (Ränder ebenfalls auf < 1 cm halbiert); Brüstungsreste unter 30 cm entfallen
      const parts: [number, number, boolean][] = [];
      if (!S.par) parts.push([ta, tb, false]);
      else {
        const pAt = (t: number) => { const [x, z] = at(t); return parPt(x, z); };
        const pEdge = (tf: number, tb2: number): number => { for (let k = 0; k < 7; k++) { const mm = (tf + tb2) / 2; if (pAt(mm)) tb2 = mm; else tf = mm; } return tf; };
        const pn = Math.max(2, Math.ceil(l / CU.fine));
        let t0 = ta, on = !pAt(ta);
        for (let i = 1; i <= pn; i++) {
          const t = ta + ((tb - ta) * i) / pn, now = !pAt(t);
          if (now === on) continue;
          const tPrev = ta + ((tb - ta) * (i - 1)) / pn, cut = on ? pEdge(tPrev, t) : pEdge(t, tPrev);
          parts.push([t0, cut, on]); t0 = cut; on = now;
        }
        parts.push([t0, tb, on]);
        for (const p of parts) if (p[2] && (p[1] - p[0]) * L < 0.3) p[2] = false;
      }
      const c0 = out.length;
      let cur: RetainPiece | null = null, k = 0;
      for (const [pa, pb, pr] of parts) {
        const m = Math.max(1, Math.round(((pb - pa) * L) / 0.5));
        for (let q = 0; q < m; q++, k++) {
          const a = at(pa + ((pb - pa) * q) / m), b = at(pa + ((pb - pa) * (q + 1)) / m);
          const lo = band(a, b, -1), hi = band(a, b, 1);
          if (cur && cur.bLo === lo && cur.bHi === hi && cur.par === pr) { cur.p1 = b; continue; }
          const prevP: RetainPiece | null = cur;
          cur = { ...S, par: pr, p0: a, p1: b, bLo: lo, bHi: hi, first: k === 0 ? (cutA || S.first) : false, last: false, cut0: k === 0 ? (cutA || !!S.cut0) : false, cut1: false, parEnd0: false, parEnd1: false };
          if (prevP) {
            prevP.nLo1 = lo; prevP.nHi1 = hi; cur.nLo0 = prevP.bLo; cur.nHi0 = prevP.bHi;
            // Brüstung endet mitten in der Mauer: Stirn der Brüstung
            if (prevP.par && !pr) prevP.parEnd1 = true;
            if (!prevP.par && pr) cur.parEnd0 = true;
          }
          out.push(cur);
        }
      }
      cur!.last = cutB || S.last; cur!.cut1 = cutB || !!S.cut1;
      chains.push([c0, out.length - 1]);
    }
  }
  // einzelne Ketten unter 1 m mit zwei offenen Enden (kurze Bodenkanten ohne Treppe) stünden als Steinkasten frei: weglassen (Gelände bleibt Hang)
  const keep: RetainPiece[] = [];
  for (const [c0, c1] of chains) {
    const A = out[c0], Z = out[c1];
    let l = 0;
    for (let k = c0; k <= c1; k++) l += len(out[k].p0, out[k].p1);
    if (A.first && Z.last && !A.cut0 && !Z.cut1 && l < 1) continue;
    for (let k = c0; k <= c1; k++) keep.push(out[k]);
  }
  // Überstand an offenen Enden (0,5 m) nur, wo Mauer und Bänder frei bleiben – sonst endet die Mauer bündig
  for (const T of keep) {
    const lo = T.bLo ?? RB, hi = T.bHi ?? RB, free = (a: P, b: P) => !along(a, b, (x, z) => wallPt(x, z) || (T.par && parPt(x, z))) && band(a, b, -1) >= lo && band(a, b, 1) >= hi;
    // 4.9.8a-Rescue: steht eine Treppe näher als 0,5 m vor dem Ende, reicht der Überstand bis an ihre Wange (vorher endete die Mauer am
    // Rasterpunkt, bis 35 cm vor der Treppe)
    const reach = (sx: number, sz: number, o: P): number => {
      let ok = 0, bad = 0.5;
      for (let k = 0; k < 7; k++) { const m = (ok + bad) / 2, e: P = [o[0] + sx * m, o[1] + sz * m]; if (sx * T.ex + sz * T.ez > 0 ? free(o, e) : free(e, o)) ok = m; else bad = m; }
      return ok > 0.02 ? ok : 0;
    };
    if (T.first && !T.cut0 && !free([T.p0[0] - T.ex * 0.5, T.p0[1] - T.ez * 0.5], T.p0)) { T.cut0 = true; T.ov0 = reach(-T.ex, -T.ez, T.p0); }
    if (T.last && !T.cut1 && !free(T.p1, [T.p1[0] + T.ex * 0.5, T.p1[1] + T.ez * 0.5])) { T.cut1 = true; T.ov1 = reach(T.ex, T.ez, T.p1); }
  }
  return { pieces: keep, skips };
}

/** 4.9.8a-Rescue: einen Abschnitt prüfen und bauen – freie Stücke als Mauer, die Strecken ohne Mauer nur aus dem Geländenetz nehmen */
function buildRetain(B: Batch, sink: AnkerSink, f: AnkerFine, S: RetainPiece, C: RetainClear | undefined): void {
  const { pieces, skips } = clipPiece(S, C);
  for (const [a, b] of skips) skipAcross(f, a, b, S.nx, S.nz);
  for (const T of pieces) retainPiece(B, sink, f, T);
}

function retainPiece(B: Batch, sink: AnkerSink, f: AnkerFine, S: RetainPiece): void {
  const RB = RETAIN.band, { p0, p1, ex, ez, nx, nz, up, yHi, yLo, par, first, last, built } = S, kai = !!S.kai;
  // 4.9.8a-Rescue: Bandbreiten je Stück (vor Treppen schmaler)
  const bL = S.bLo ?? RB, bH = S.bHi ?? RB;
  const hs = up ? -1 : 1, hx = nx * hs, hz = nz * hs;
  // Abschnitte überlappen an Ecken leicht (sonst Keile ohne Deckung); 4.9.8a-Hotfix: an Freiraum-Schnitten bündig (kein Überstand in die Treppe)
  const x0 = first ? (S.cut0 ? S.ov0 ?? 0 : 0.5) : 0, x1 = last ? (S.cut1 ? S.ov1 ?? 0 : 0.5) : 0;
  const q0: P = [p0[0] - ex * x0, p0[1] - ez * x0], q1: P = [p1[0] + ex * x1, p1[1] + ez * x1];
  // 4.9.6e-Fix: liegt vor der Mauer Wasser (tiefster Feldpunkt im Fundamentstreifen unter −0,3 m: Kaimauer), liegt der Streifen unter
  // Wasser (knapp darüber schwebte er als grauer Streifen); vor Strand bleibt er auf dem Sand
  const sea = yLo < 0.3 && sideMax(f, p0, p1, nx, nz, -hs, RB + 0.15, true) < -0.3;
  // Decksteine 7,5 cm über der Kante: das Pflaster (+4 cm) und die Wiesendecke (+3 cm) deckten das Band sonst zellweise zu (Sägezahn).
  // 4.9.8a-Hotfix: wieder EINE Höhe je Abschnitt – Bänder liegen eben (die Politur neigte sie zwischen den Enden: schräge Pflasterrampen)
  // 4.9.8a-Wall-Fix: am Stadtrand die Brüstung der Stadtmauer (1,1 m, 0,5 m stark, Zinnen) statt der kniehohen Terrassenbrüstung
  const ramp = !!S.ramp && !!par, pH = ramp ? WALL.par : RETAIN.parapet, pT = ramp ? WALL.parTh : RETAIN.parTh;
  const yC = yHi + 0.075, yA = sea ? Math.min(yLo + 0.05, -0.45) : yLo + 0.05, yF = Math.min(yLo, yA) - 0.8, yTop = par ? yHi + pH : yC;
  // über tieferem Gelände folgt die Mauerkrone einer Treppe ihrer Neigung (sonst stünde sie halb über, halb unter den Stufen)
  const slope = built === 'stair' && up && !!S.yIn, t0 = slope ? S.yIn!(q0[0], q0[1]) + 0.045 : yTop, t1 = slope ? S.yIn!(q1[0], q1[1]) + 0.045 : yTop;
  const H0: P = [q0[0] + hx * bH, q0[1] + hz * bH], H1: P = [q1[0] + hx * bH, q1[1] + hz * bH];
  const L0: P = [q0[0] - hx * bL, q0[1] - hz * bL], L1: P = [q1[0] - hx * bL, q1[1] - hz * bL];
  // innen ein Belag: die tiefe bzw. hohe Seite innen deckt er selbst
  const apron = !built || up, coping = !built || !up;
  // Mauerfront zur tiefen Seite
  B.tint(kai ? STONE_D : STONE);
  B.quad('stein', [q0[0], yF, q0[1]], [q1[0], yF, q1[1]], [q1[0], t1, q1[1]], [q0[0], t0, q0[1]], -hx, 0, -hz);
  // Fundamentstreifen (tiefe Seite) und Decksteine (hohe Seite); 4.9.8a-Rescue: Stände merken – `dropFloatingAprons` nimmt Streifen weg,
  // unter die später ein tieferer Boden kam (Patio-Platte)
  const sA0 = B.snap();
  let apronFloor: AnkerFloor | null = null;
  if (apron) {
    // auf Pflaster liegt der Streifen als Pflaster (gleiche Weltkoordinaten-UV wie das Gelände) – helle Steinbänder lasen sich als lose Platten
    const am: P = [(L0[0] + L1[0] + q0[0] + q1[0]) / 4, (L0[1] + L1[1] + q0[1] + q1[1]) / 4];
    if (fineMask(f, f.cob, am[0], am[1]) > 0) { B.tint([1, 1, 1]); B.quad('pflaster', [L0[0], yA, L0[1]], [q0[0], yA, q0[1]], [q1[0], yA, q1[1]], [L1[0], yA, L1[1]], 0, 1, 0, [L0[0] / 3, L0[1] / 3, q0[0] / 3, q0[1] / 3, q1[0] / 3, q1[1] / 3, L1[0] / 3, L1[1] / 3]); B.tint(STONE_D); }
    else { B.tint(STONE_D); B.quad('stein', [L0[0], yA, L0[1]], [q0[0], yA, q0[1]], [q1[0], yA, q1[1]], [L1[0], yA, L1[1]], 0, 1, 0); }
    // jeder sichtbare Streifen ist ebener Boden; unter Wasser nur ein schmaler Saum vor der Front (dort hing die Kaihöhe sonst in der Luft)
    if (!sea) apronFloor = addAnkerFloor([L0, q0, q1, L1], yA, { sink: false, wall: true });
    else apronFloor = addAnkerFloor([[q0[0] - hx * 0.15, q0[1] - hz * 0.15], q0, q1, [q1[0] - hx * 0.15, q1[1] - hz * 0.15]], yA, { sink: false, wall: true });
    // Außenkante bis in den Grund: am fallenden Hang schwebt der Streifen sonst
    B.quad('stein', [L0[0], yA - BAND_SKIRT, L0[1]], [L1[0], yA - BAND_SKIRT, L1[1]], [L1[0], yA, L1[1]], [L0[0], yA, L0[1]], -hx, 0, -hz);
    // 4.9.8a-Rescue: wo das Nachbarstück einen schmaleren Streifen hat (vor einer Treppe), die Stufe im Streifen mit einer Stirn schließen
    B.tint(STONE_D);
    bandStep(B, q0, -hx, -hz, S.nLo0, bL, yA, -ex, -ez);
    bandStep(B, q1, -hx, -hz, S.nLo1, bL, yA, ex, ez);
  }
  const sA1 = B.snap();
  const pin = par ? pT : 0;
  const I0: P = [q0[0] + hx * pin, q0[1] + hz * pin], I1: P = [q1[0] + hx * pin, q1[1] + hz * pin];
  if (coping) {
    // Hang-Mauern ohne helle Decksteine: am unregelmäßigen Hang lasen sich die Bänder als verstreute Fliesen
    if (S.plain) { B.tint(STONE_D); B.quad('stein', [I0[0], yC, I0[1]], [I1[0], yC, I1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], 0, 1, 0); }
    else { B.tint(COPING); B.quad('koralle', [I0[0], yC, I0[1]], [I1[0], yC, I1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], 0, 1, 0); }
    addAnkerFloor([I0, I1, H1, H0], yC, { sink: false, wall: true });
    B.tint(STONE);
    B.quad('stein', [H0[0], yC - BAND_SKIRT, H0[1]], [H1[0], yC - BAND_SKIRT, H1[1]], [H1[0], yC, H1[1]], [H0[0], yC, H0[1]], hx, 0, hz);
    bandStep(B, q0, hx, hz, S.nHi0, bH, yC, -ex, -ez);
    bandStep(B, q1, hx, hz, S.nHi1, bH, yC, ex, ez);
  }
  if (par) {
    B.tint(STONE);
    B.quad('stein', [I0[0], yHi, I0[1]], [I1[0], yHi, I1[1]], [I1[0], yTop, I1[1]], [I0[0], yTop, I0[1]], hx, 0, hz);
    B.tint(COPING);
    B.quad('koralle', [q0[0] - hx * 0.05, yTop, q0[1] - hz * 0.05], [q1[0] - hx * 0.05, yTop, q1[1] - hz * 0.05], [I1[0] + hx * 0.02, yTop, I1[1] + hz * 0.02], [I0[0] + hx * 0.02, yTop, I0[1] + hz * 0.02], 0, 1, 0);
    const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
    sink.blockers.push({ x: sink.ox + (q0[0] + I1[0]) / 2, z: sink.oz + (q0[1] + I1[1]) / 2, r: Math.hypot(l, pin) / 2, hw: l / 2 + 0.05, hd: pin / 2, yaw: Math.atan2(-(q1[1] - q0[1]), q1[0] - q0[0]), top: yTop + (ramp ? RAMPART.merlonH : 0) });
    // Zinnen wie auf dem Wehrgang der Stadtmauer (`wallRun`): 1,15 m breit, 0,75 m hoch, Raster ≈ 2,3 m
    if (ramp) {
      B.tint(STONE);
      const nm = l < 1.2 ? 0 : Math.max(1, Math.round(l / RAMPART.pitch)), yaw = Math.atan2(-(q1[1] - q0[1]), q1[0] - q0[0]);
      for (let k = 0; k < nm; k++) {
        const t = (k + 0.5) / nm;
        B.box('stein', q0[0] + (q1[0] - q0[0]) * t + hx * pT / 2, yTop, q0[1] + (q1[1] - q0[1]) * t + hz * pT / 2, RAMPART.merlonW, RAMPART.merlonH, pT, yaw, 1);
      }
    }
    // 4.9.8a-Rescue: Brüstung endet vor einer Treppe, die Mauer läuft darunter weiter – Stirn der Brüstung über den Decksteinen
    B.tint(STONE);
    if (S.parEnd0) B.quad('stein', [q0[0], yC, q0[1]], [I0[0], yC, I0[1]], [I0[0], yTop, I0[1]], [q0[0], yTop, q0[1]], -ex, 0, -ez);
    if (S.parEnd1) B.quad('stein', [q1[0], yC, q1[1]], [I1[0], yC, I1[1]], [I1[0], yTop, I1[1]], [q1[0], yTop, q1[1]], ex, 0, ez);
  }
  // Stirnseiten an offenen Enden (Gassen, Häuser, flache Kanten, Treppen)
  B.tint(STONE);
  // (zum Meer hin liegt der Fundamentstreifen unter Wasser: die Stirn deckt nur die Mauer, sonst ragt eine Platte ins Wasser)
  const e0: P = apron && !sea ? L0 : q0, e1: P = apron && !sea ? L1 : q1, f0: P = coping ? H0 : q0, f1: P = coping ? H1 : q1;
  const sE0 = B.snap();
  if (first) B.quad('stein', [e0[0], yF, e0[1]], [f0[0], yF, f0[1]], [f0[0], t0, f0[1]], [e0[0], t0, e0[1]], -ex, 0, -ez);
  if (last) B.quad('stein', [f1[0], yF, f1[1]], [e1[0], yF, e1[1]], [e1[0], t1, e1[1]], [f1[0], t1, f1[1]], ex, 0, ez);
  const sE1 = B.snap();
  skipAcross(f, p0, p1, nx, nz);
  // 4.9.6e-Fix: zum Meer hin endet das Gelände an der Mauer – Feldpunkte im Fundamentstreifen unter den Streifen senken (sonst ragten
  // schräge Geländedreiecke vor der Kaimauer aus dem Wasser, und die Laufhöhe lief dort schräg ins Meer)
  if (sea) clampSide(f, q0, q1, ex, ez, -hx, -hz, RB + 0.6, yA - 0.1);
  // 4.9.8a-Polish: auch ohne Meer bleibt das Feld unter dem Fundamentstreifen (graue Gelände-Zelte durch den Streifen am Ost-Kai)
  else if (apron) clampSide(f, q0, q1, ex, ez, -hx, -hz, bL, yA - 0.05);
  // 4.9.8a-Hotfix: Grundriss für die Bau-Prüfung (`tests/ankerClearance.test.ts`)
  {
    const o0 = apron && !sea ? L0 : q0, o1 = apron && !sea ? L1 : q1, n0 = coping ? H0 : par ? I0 : q0, n1 = coping ? H1 : par ? I1 : q1;
    const foot: RetainFoot = { poly: [o0, o1, n1, n0], line: [q0, q1], top: Math.max(t0, t1, yC), low: yA, first, last, len: Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), src: built ?? (S.plain ? 'feld' : 'terrasse'), cap: yC, apron, coping, par: !!par, sea, cut: !!(S.cut0 || S.cut1), ramp };
    (sink.retains ??= []).push(foot);
    if (apron && !sea && apronFloor) APRON_PARTS.set(foot, { sA0, sA1, sE0, sE1, floor: apronFloor, band: [L0, q0, q1, L1], q: [q0, q1], f: [f0, f1], yF, yA, t: [t0, t1], n: [-hx, -hz], e: [ex, ez], first, last });
  }
  (sink.edges ??= []).push([p0[0], p0[1], p1[0], p1[1]]);
}

/** 4.9.8a-Rescue: was `dropFloatingAprons` von einem Mauerstück mit Fundamentstreifen braucht */
interface ApronParts {
  sA0: Map<string, number>; sA1: Map<string, number>; sE0: Map<string, number>; sE1: Map<string, number>; floor: AnkerFloor;
  band: [P, P, P, P]; q: [P, P]; f: [P, P]; yF: number; yA: number; t: [number, number]; n: [number, number]; e: [number, number]; first: boolean; last: boolean;
}
const APRON_PARTS = new WeakMap<RetainFoot, ApronParts>();
/** 4.9.8a-Rescue: ab so viel (m) über einem tieferen Boden gilt ein Fundamentstreifen als schwebend; `share` = Anteil der Proben im Streifen */
export const APRON_FLOAT = { lift: 0.3, share: 0.34, below: 0.3 } as const;
/**
 * 4.9.8a-Rescue: nach dem letzten Absenken (Patios in `propSteps`) – Fundamentstreifen, unter die später ein tieferer begehbarer Boden kam,
 * lagen als Pflaster-Klotz bis 0,9 m über der Patio-Platte (Hof an der Gasse bei Welt x 2,5 / z 135). Nur der Streifen geht weg (Netz,
 * Boden, Grundriss), die Mauer bleibt und reicht mit Front und Stirnseiten bis unter den tieferen Boden. Anders als `pruneRetains` (Final)
 * entfernt das nie ein Mauerstück. Liefert die Zahl entfernter Streifen.
 */
export function dropFloatingAprons(B: Batch, sink: AnkerSink): number {
  const R = sink.retains;
  if (!R?.length) return 0;
  const drop = new Set<AnkerFloor>();
  for (const r of R) {
    const A = APRON_PARTS.get(r);
    if (!A || !r.apron) continue;
    const [L0, q0, q1, L1] = A.band;
    let n = 0, hit = 0, low = Infinity;
    for (const u of [0.15, 0.5, 0.85]) for (const v of [0.3, 0.75]) {
      const ax = q0[0] + (q1[0] - q0[0]) * u, az = q0[1] + (q1[1] - q0[1]) * u, bx = L0[0] + (L1[0] - L0[0]) * u, bz = L0[1] + (L1[1] - L0[1]) * u;
      const y = ankerFloorBelow(ax + (bx - ax) * v, az + (bz - az) * v, A.yA - APRON_FLOAT.lift);
      n++;
      if (Number.isFinite(y)) { hit++; low = Math.min(low, y); }
    }
    if (hit < n * APRON_FLOAT.share) continue;
    B.collapse(A.sA0, A.sA1);
    drop.add(A.floor);
    r.apron = false;
    r.poly = [q0, q1, r.poly[2], r.poly[3]];
    // Front und Stirnseiten bis unter den tieferen Boden
    const yF = Math.min(A.yF, low - APRON_FLOAT.below), [nx, nz] = A.n, [ex, ez] = A.e, [f0, f1] = A.f, [t0, t1] = A.t;
    B.tint(STONE);
    if (yF < A.yF - 0.01) B.quad('stein', [q0[0], yF, q0[1]], [q1[0], yF, q1[1]], [q1[0], A.yF, q1[1]], [q0[0], A.yF, q0[1]], nx, 0, nz);
    B.collapse(A.sE0, A.sE1);
    if (A.first) B.quad('stein', [q0[0], yF, q0[1]], [f0[0], yF, f0[1]], [f0[0], t0, f0[1]], [q0[0], t0, q0[1]], -ex, 0, -ez);
    if (A.last) B.quad('stein', [f1[0], yF, f1[1]], [q1[0], yF, q1[1]], [q1[0], t1, q1[1]], [f1[0], t1, f1[1]], ex, 0, ez);
    r.low = Math.min(r.low, low);
  }
  dropAnkerFloors(drop);
  return drop.size;
}

/**
 * 4.9.8a-Rescue: Stirn einer Bandstufe – am Stoß zweier Stücke mit verschieden breitem Streifen bzw. Deckstein liegt das breitere Band über
 * den Rand des schmaleren hinaus frei; die Stirn (Breite `nb` … `b`, `BAND_SKIRT` tief) schließt es zur Seite des schmaleren Stücks (Richtung o).
 */
function bandStep(B: Batch, q: P, sx: number, sz: number, nb: number | undefined, b: number, y: number, ox: number, oz: number): void {
  if (nb === undefined || nb >= b - 1e-6) return;
  const u: P = [q[0] + sx * nb, q[1] + sz * nb], v: P = [q[0] + sx * b, q[1] + sz * b];
  // (`quad` richtet die Wicklung selbst nach der Normale aus)
  B.quad('stein', [u[0], y - BAND_SKIRT, u[1]], [v[0], y - BAND_SKIRT, v[1]], [v[0], y, v[1]], [u[0], y, u[1]], ox, 0, oz);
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
      if (!want || R.open(mx, mz, ex, ez, nx, nz, d)) { segs.push(null); continue; }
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
      const par = !kai && !(built === 'stair' && up) && yHi - yLo > RETAIN.parapet && !R.walled?.(mx, mz);
      segs.push({ p0, p1, ex, ez, nx, nz, up, yHi, yLo, par, ramp: par && up && yHi - yLo >= RAMPART.drop && !!R.rampart?.(mx, mz, nx, nz), first: false, last: false, kai, built, yIn: R.yIn });
    }
    for (let k = 0; k < segs.length; k++) {
      const S = segs[k];
      if (!S) continue;
      S.first = k === 0 || !segs[k - 1]; S.last = k === segs.length - 1 || !segs[k + 1];
      buildRetain(B, sink, f, S, R.clear);
    }
    yield;
  }
}

/**
 * 4.9.8a-Wall-Fix: Stadtrand. Die hohe Stadtmauer mit Wehrgang (`ANKER_WALL`, 189 m) stand seit dem ersten Ankerglück-Stand (13f1617) nur an
 * der Ostseite; West-, Nord- und Kathedralen-Kante der Oberstadt trugen immer nur die 0,9-m-Brüstung der Terrassenmauern. Dort, wo eine
 * Terrasse nach außen (kein Pflaster `out` m vor der Kante) mindestens `drop` m abfällt, bekommt die Mauer die Brüstung der Stadtmauer:
 * `WALL.par` hoch, `WALL.parTh` stark, Zinnen `merlonW` × `merlonH` im Raster `pitch`.
 */
export const RAMPART = { drop: 1.5, out: 3, merlonW: 1.15, merlonH: 0.75, pitch: 2.3 } as const;
/**
 * 4.9.8a-Wall-2: Nordmauer (`ANKER_WALL_REAR`). `reach` = Abstand zur Terrasse, bis zu dem ein Knoten auf der Terrasse steht; `slope` = größte
 * Steigung des Wehrgangs (an der Schlupfpforte fällt der Grund 18 m); Mitte der Stadt (`cx`, `cz`) für innen/außen; `stairs` = Aufgänge als
 * [Stück, von, bis] (Anteile des Stücks, `bis` = oben am Wehrgang): Westviertel und Senke; `tower` = Endturm, `towerOver` = Krone über dem Wehrgang.
 * Unter der Mauer tragen die Stützmauern der Terrassenkanten keine eigene Brüstung (`walled`, `gap`).
 */
export const REAR_WALL = { reach: 2.6, slope: 0.5, cx: -20, cz: 0, stairs: [[10, 0.78, 0.25], [2, 0.9, 0.15]] as readonly (readonly [number, number, number])[], tower: 6, towerOver: 2.6, gap: 0.3 } as const;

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
      walls.push({ p0, p1, ex, ez, nx, nz, up, yHi, yLo, par: yHi - yLo > RETAIN.parapet && yLo > 0.3 && rearWallGap(mx, mz) >= REAR_WALL.gap, first: q === 1, last: q === pts.length - 1, plain: true, kai: yLo <= 0.3 });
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
      buildRetain(B, sink, f, w, clear);
      if (++built % 40 === 0) yield;
    }
  }
}

/**
 * 4.9.6e-Fix: Stützmauern um Böden und Treppen, die in den Hang geschnitten sind – statt der Gruben, die das Absenken des Geländes riss. Die
 * Mauer steht genau an der Kante des Belags, außen liegen Decksteine (ab 0,9 m mit Brüstung); Treppen über tieferem Gelände bekommen eine
 * Mauerfront mit Fundamentstreifen. Häuser, Nachbarböden und kreuzende Gassen bleiben offen. Läuft VOR `sinkAnkerGround`.
 */
/**
 * 4.9.8a-Rescue: Treppenwange neben einem Haus. Steht das Haus direkt an der Wange (`near`), bleibt sie offen. Steht es bis `far` entfernt,
 * bleibt sie nur offen, solange das Gelände daneben höchstens `flush` über oder unter der Treppe liegt – dann senkt `sinkAnkerGround` den
 * schmalen Streifen bündig auf die Stufen (Gasse A, Welt −3 | 125: eine Wangenmauer stand dort als Stufenplatten neben der Treppe).
 * Bei größerem Sprung (Welt −39 | 136: bis 2,7 m) fasst eine Mauer den Streifen, sonst stand dort ein Pflasterbuckel über den Stufen.
 * Die Werte sind Prüfwerte; nur Tests ändern sie.
 */
export const CHEEK_HOUSE = { near: 0.3, far: 0.8, flush: 0.8 };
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
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number, d: number) => {
      if (Math.abs(ex * ux + ez * uz) < 0.7) return true;
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      // 4.9.8a-Rescue: ein Haus schließt die Wange, wenn es direkt an ihr steht – oder bis 0,8 m entfernt bei kleinem Sprung (`CHEEK_HOUSE`)
      const C = CHEEK_HOUSE, house = inLot(mx + nx * C.near, mz + nz * C.near) || (Math.abs(d) <= C.flush && inLot(mx + nx * C.far, mz + nz * C.far));
      return house || inHall(ox, oz) || !!ankerFloorAt(ox, oz) || stairHeight(ox, oz) === stairHeight(ox, oz);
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
interface WallOpts {
  /** 4.9.8a-Wall-2: Grundhöhe der Knoten (Standard: Gelände unter der Mittellinie) – die Nordmauer steht auf den Terrassenkanten */
  base?: (x: number, z: number) => number;
  /** größte Steigung des Wehrgangs zwischen Knoten (Standard 0,3) */
  slope?: number;
  /** Glättungsläufe (Standard 3; die Nordmauer glättet vollständig, auch rückwärts von der Terrassenkante in die Senke) */
  passes?: number;
}
/** Knoten einer Mauerlinie: Grundhöhe und geglättete Höhe des Wehrgangs (Bau der Mauer und alles, was an ihr hängt, rechnen gleich) */
function wallNodes(Hh: H, line: P2, opts: WallOpts = {}): WallNode[] {
  const nodes: WallNode[] = [], base = opts.base ?? ((x: number, z: number) => gh(Hh, x, z, 0)), slope = opts.slope ?? 0.3;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ns = Math.max(1, Math.round(L / 7));
    for (let k = i === 1 ? 0 : 1; k <= ns; k++) { const p = lerp2(a, b, k / ns), g = base(p[0], p[1]); nodes.push({ x: p[0], z: p[1], yG: g, yW: g + WALL.h }); }
  }
  // Wehrgang glätten: höchstens 30 % Steigung zwischen Knoten
  for (let pass = 0; pass < (opts.passes ?? 3); pass++) for (let i = 0; i < nodes.length; i++) {
    for (const j of [i - 1, i + 1]) if (nodes[j]) { const d = Math.hypot(nodes[j].x - nodes[i].x, nodes[j].z - nodes[i].z); nodes[i].yW = Math.max(nodes[i].yW, nodes[j].yW - d * slope); }
  }
  return nodes;
}

/** Update 6.0: Höhe des Wehrgangs der Stadtmauer an der Stelle neben (x, z) – Efeu hängt von dort, nicht von einer geschätzten Höhe */
export function wallTopNear(Hh: H, line: P2, x: number, z: number): number {
  const n = wallNodes(Hh, line);
  let best = Infinity, y = 0;
  for (let i = 1; i < n.length; i++) {
    const a = n[i - 1], b = n[i], dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))), d = Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    if (d < best) { best = d; y = a.yW + (b.yW - a.yW) * t; }
  }
  return y;
}

function wallRun(B: Batch, sink: AnkerSink, Hh: H, line: P2, cx: number, cz: number, opts: WallOpts = {}): WallNode[] {
  const nodes = wallNodes(Hh, line, opts);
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
  // 4.9.8a-Wall-2: Brüstung über der Stirnwand – man tritt oben seitlich auf den Wehrgang; wer geradeaus weiterlief, stürzte bis 9 m tief
  {
    const yaw = Math.atan2(ux, uz), cx = tx - ux * 0.15, cz = tz - uz * 0.15;
    B.tint(STONE);
    B.box('stein', cx, yTop, cz, w, 1.0, 0.3, yaw, 1);
    B.tint(COPING);
    B.box('koralle', cx, yTop + 1.0, cz, w + 0.1, 0.08, 0.4, yaw, 1);
    sink.blockers.push({ x: sink.ox + cx, z: sink.oz + cz, r: Math.hypot(w, 0.3) / 2, hw: w / 2, hd: 0.15, yaw, top: yTop + 1.08 });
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
  // ---- 4.9.8a-Wall-2: Nordmauer hinten um die Stadt (Schlupfpforte → Senke → Terrassenkanten → Südwest-Ecke), zwei Aufgänge, Endturm ----
  {
    const base = (x: number, z: number): number => {
      let y = gh(Hh, x, z, 0);
      for (const T of ANKER_TERRACES) if (pointInPoly(T.poly, x, z) || polyDist(T.poly, x, z) < REAR_WALL.reach) y = Math.max(y, T.y + (T.gx ?? 0) * x + (T.gz ?? 0) * z);
      return y;
    };
    const rear = wallRun(B, sink, Hh, ANKER_WALL_REAR, REAR_WALL.cx, REAR_WALL.cz, { base, slope: REAR_WALL.slope, passes: 60 });
    // Wehrgang-Höhe an einem Punkt der Linie (nächstes Knotenstück)
    const yW = (x: number, z: number): number => {
      let best = Infinity, y = rear[0].yW;
      for (let i = 1; i < rear.length; i++) {
        const a = rear[i - 1], b = rear[i], ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
        const d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
        if (d < best) { best = d; y = a.yW + (b.yW - a.yW) * t; }
      }
      return y;
    };
    for (const [i, t0, t1] of REAR_WALL.stairs) {
      const a = ANKER_WALL_REAR[i], b = ANKER_WALL_REAR[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      let nx = dz / L, nz = -dx / L;
      if (nx * (REAR_WALL.cx - a[0]) + nz * (REAR_WALL.cz - a[1]) < 0) { nx = -nx; nz = -nz; }
      const off = WALL.th / 2 + 0.95, tx = a[0] + dx * t1, tz = a[1] + dz * t1;
      wallStair(B, sink, Hh, a[0] + dx * t0 + nx * off, a[1] + dz * t0 + nz * off, tx + nx * off, tz + nz * off, yW(tx, tz));
    }
    // Endturm über der Südwest-Ecke (das offene Ende der Mauer über dem Piratenviertel)
    {
      const n = ANKER_WALL_REAR.length, e = ANKER_WALL_REAR[n - 1], p = ANKER_WALL_REAR[n - 2], L = Math.hypot(e[0] - p[0], e[1] - p[1]), ux = (e[0] - p[0]) / L, uz = (e[1] - p[1]) / L;
      const w = REAR_WALL.tower, x = e[0] + ux * 1.2, z = e[1] + uz * 1.2;
      let yG = -Infinity;
      for (const [ox, oz] of [[0, 0], [w / 2, w / 2], [-w / 2, w / 2], [w / 2, -w / 2], [-w / 2, -w / 2]]) yG = Math.max(yG, gh(Hh, x + ox, z + oz, -1));
      tower(B, sink, Hh, x, z, w, rear[rear.length - 1].yW + REAR_WALL.towerOver - yG, Math.atan2(-uz, ux));
      lanterns.push([x - ux * (w / 2 + 0.4) + uz * 1.4, rear[rear.length - 1].yW - 2.2, z - uz * (w / 2 + 0.4) - ux * 1.4]);
    }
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
        // 4.9.8a-Wall-Fix: Blocker bis über die Zinnen (yP + 2,0) – wer per Kantengriff auf die Brüstung stieg, lief sonst durch die Zinnen
        if (k !== 2) sink.blockers.push({ x: sink.ox + mx, z: sink.oz + mz, r: Math.hypot(L, 0.9) / 2, hw: L / 2, hd: 0.45, yaw: yaw + (k % 2 ? Math.PI / 2 : 0), top: yP + 2.0 });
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
