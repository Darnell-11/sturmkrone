// Ankerglück 4.9.6e: Mauerwerk der Großinsel – Kaimauer und Stützmauern an den Terrassenkanten, die 189-m-Stadtmauer mit Wehrgang (Laufdecks,
// Zinnen, Aufgänge), Stadttor über der Kaprampe, Schlupfpforte, Wachturm, Kanonen-Bastion auf dem Festungs-Kap und die sechs Torbögen der Gassen.
// Alles Bruchstein (Poly-Haven-Satz) mit tiefem Fuß: nichts schwebt am Hang.
import { ANKER_GATE, ANKER_LANES, ANKER_SPOTS, ANKER_TERRACES, ANKER_WALL, segDist, type P2 } from '../../data/ankerIsland';
import type { Blocker, Deck } from '../islandGround';
import { ANKER_STAIRS, addAnkerFloor, ankerFine, ankerFloorAt, ankerSinkFloors, fineGround, fineMask, skipAnkerCell, stairHeight, type AnkerFine } from './ankerField';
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

/** 4.9.6e-Fix: Stützmauern – ab dieser Stufe (m), Breite von Fundamentstreifen und Decksteinen je Seite (m; deckt jede Zelle des 1-m-Felds quer
 * über der Mauerlinie), Brüstung ab dieser Höhe (m), ihre Dicke (m), Länge der Mauerabschnitte (m) */
export const RETAIN = { min: 0.28, band: 1.45, parapet: 0.9, parTh: 0.42, seg: 2, flat: 0.12 } as const;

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
/** `x0`/`x1` = wie weit über die Enden hinaus (m; an gehrten Knicken die Eckzelle mitnehmen, die Bänder decken sie) */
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
  void lots;
  const f = ankerFine();
  if (!f) return;
  for (const T of ANKER_TERRACES) {
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => laneCrossing(mx, mz, ex, ez) || inLot(mx + nx * 0.8, mz + nz * 0.8) || inLot(mx - nx * 0.8, mz - nz * 0.8);
    yield* retainRing(B, sink, Hh, f, { poly: T.poly, yIn: (x, z) => T.y + (T.gx ?? 0) * x + (T.gz ?? 0) * z, kai: T.id === 'kai', open });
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
}

/** Ein Mauerabschnitt p0 → p1 (n zeigt nach außen, `up` = innen höher); `first`/`last` = offene Enden mit Stirnseite */
/** 4.9.8a-Polish: Höhen einer Mauer an einem Abschnittsende – Nachbarn rechnen am gemeinsamen Punkt dasselbe (durchgehende Bänder) */
interface RetainEnd { lo: number; hi: number; sea: boolean }
interface RetainPiece {
  p0: P; p1: P; ex: number; ez: number; nx: number; nz: number; up: boolean; yHi: number; yLo: number; par: boolean; first: boolean; last: boolean;
  kai?: boolean; built?: 'floor' | 'stair'; yIn?: (x: number, z: number) => number; plain?: boolean; c0?: RetainEnd; c1?: RetainEnd;
  /** 4.9.8a-Polish: Gehrung an einem Knick der Linie (Richtung zur hohen Seite je Meter Bandbreite, beide Nachbarn gleich) */
  m0?: P; m1?: P;
}

/**
 * 4.9.8a-Polish: Gehrung zweier Mauerstücke am gemeinsamen Punkt – Winkelhalbierende der beiden Richtungen zur hohen Seite, so gestreckt, dass
 * die Bänder ihre Breite behalten. Ohne Gehrung klaffte an jedem Knick ein Keil (bei 2 – 5° rund 5 cm am Bandrand: Blick auf den Hang darunter);
 * eine Überlappung hätte Z-Fighting gegeben. Kehren (> 120°) bleiben ohne Gehrung (offene Enden mit Stirnseite)
 */
export function retainMiter(ax: number, az: number, bx: number, bz: number): P | null {
  const sx = ax + bx, sz = az + bz, l = Math.hypot(sx, sz);
  if (l < 0.99) return null;
  const ux = sx / l, uz = sz / l, k = 1 / Math.max(0.5, ux * ax + uz * az);
  return [ux * k, uz * k];
}

/**
 * 4.9.8a-Polish: zwei Mauerstücke am gemeinsamen Punkt gehren (Gehrung + EINE Höhe). Nur wenn beide Bänder dabei nicht umklappen – an kurzen
 * Stücken mit starkem Knick kreuzten sich sonst die Bandkanten (schräge, verdrehte Platten); dort bleibt es bei offenen Enden mit Stirn
 */
function retainJoin(a: RetainPiece, b: RetainPiece, RB: number): boolean {
  const hs = a.up ? -1 : 1, m = retainMiter(a.nx * hs, a.nz * hs, b.nx * hs, b.nz * hs);
  if (!m) return false;
  const along = (q: P | undefined, ex: number, ez: number) => (q ? Math.abs(q[0] * ex + q[1] * ez) * RB : 0);
  const La = Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]), Lb = Math.hypot(b.p1[0] - b.p0[0], b.p1[1] - b.p0[1]);
  if (La - along(a.m0, a.ex, a.ez) - along(m, a.ex, a.ez) < 0.3 || Lb - along(m, b.ex, b.ez) - along(b.m1, b.ex, b.ez) < 0.3) return false;
  a.last = b.first = false;
  a.m1 = b.m0 = m;
  const ca = a.c1!, cb = b.c0!, c: RetainEnd = { lo: Math.min(ca.lo, cb.lo), hi: Math.max(ca.hi, cb.hi), sea: ca.sea || cb.sea };
  a.c1 = b.c0 = c;
  return true;
}

/** 4.9.8a-Polish: an offenen Enden reicht das Band so weit über das Ende hinaus, dass jede ausgelassene Feldzelle quer zur Linie gedeckt ist */
function endReach(ex: number, ez: number): number { return 0.5 * (Math.abs(ex) + Math.abs(ez)) + 0.08; }

/**
 * Ein Band (Fundamentstreifen oder Decksteine) als Boden – 4.9.8a-Polish: genau die zwei Dreiecke, die `Batch.quad` zeichnet (Diagonale a–c).
 * Vorher eine Ebene entlang der Mauerlinie: am gehrten Ende (Bandkante versetzt, gleiche Höhe) lag die Laufhöhe am steilen Hang bis 1 m über
 * dem sichtbaren Stein
 */
function bandFloor(a: V3, b: V3, c: V3, d: V3): void {
  for (const [p, q, r] of [[a, b, c], [a, c, d]] as const) {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-4) continue;
    const gx = (uy * vz - uz * vy) / det, gz = (ux * vy - uy * vx) / det;
    addAnkerFloor([[p[0], p[2]], [q[0], q[2]], [r[0], r[2]]], p[1] - gx * p[0] - gz * p[2], { sink: false, wall: true, gx, gz });
  }
}

function retainPiece(B: Batch, sink: AnkerSink, f: AnkerFine, S: RetainPiece): void {
  const RB = RETAIN.band, { p0, p1, ex, ez, nx, nz, up, yHi, yLo, par, first, last, built } = S, kai = !!S.kai;
  const hs = up ? -1 : 1, hx = nx * hs, hz = nz * hs;
  // Abschnitte überlappen an Ecken (sonst Keile ohne Deckung); 4.9.8a-Polish: weit genug für schräge Linien (bis 0,79 m)
  const xr = endReach(ex, ez);
  const q0: P = [p0[0] - ex * (first ? xr : 0), p0[1] - ez * (first ? xr : 0)], q1: P = [p1[0] + ex * (last ? xr : 0), p1[1] + ez * (last ? xr : 0)];
  // 4.9.6e-Fix: liegt vor der Mauer Wasser (tiefster Feldpunkt im Fundamentstreifen unter −0,3 m: Kaimauer), liegt der Streifen unter
  // Wasser (knapp darüber schwebte er als grauer Streifen); vor Strand bleibt er auf dem Sand
  const sea = yLo < 0.3 && sideMax(f, p0, p1, nx, nz, -hs, RB + 0.15, true) < -0.3;
  // 4.9.8a-Polish: Höhen je Ende statt je Abschnitt – Nachbarn teilen den Punkt und damit die Höhe: die Bänder laufen ohne Stufen durch
  // (vorher lag jeder 2-m-Abschnitt auf seiner eigenen Höchsthöhe, am Hang wirkten die Streifen wie verschobene Platten)
  const c0 = S.c0 ?? { lo: yLo, hi: yHi, sea }, c1 = S.c1 ?? { lo: yLo, hi: yHi, sea };
  const yA = (c: RetainEnd) => c.sea ? Math.min(c.lo + 0.05, -0.45) : c.lo + 0.05;
  // Decksteine 7,5 cm über der Kante: das Pflaster (+4 cm) und die Wiesendecke (+3 cm) deckten das Band sonst zellweise zu (Sägezahn)
  const yA0 = yA(c0), yA1 = yA(c1), yC0 = c0.hi + 0.075, yC1 = c1.hi + 0.075;
  const yF = Math.min(c0.lo, c1.lo, yA0, yA1) - 0.8, yT0 = par ? c0.hi + RETAIN.parapet : yC0, yT1 = par ? c1.hi + RETAIN.parapet : yC1;
  // über tieferem Gelände folgt die Mauerkrone einer Treppe ihrer Neigung (sonst stünde sie halb über, halb unter den Stufen)
  const slope = built === 'stair' && up && !!S.yIn, t0 = slope ? S.yIn!(q0[0], q0[1]) + 0.045 : yT0, t1 = slope ? S.yIn!(q1[0], q1[1]) + 0.045 : yT1;
  // 4.9.8a-Polish: an Knicken gehrt (beide Nachbarn teilen die Kante, kein Keil, keine Überlappung)
  const M0: P = S.m0 ?? [hx, hz], M1: P = S.m1 ?? [hx, hz];
  const H0: P = [q0[0] + M0[0] * RB, q0[1] + M0[1] * RB], H1: P = [q1[0] + M1[0] * RB, q1[1] + M1[1] * RB];
  const L0: P = [q0[0] - M0[0] * RB, q0[1] - M0[1] * RB], L1: P = [q1[0] - M1[0] * RB, q1[1] - M1[1] * RB];
  // innen ein Belag: die tiefe bzw. hohe Seite innen deckt er selbst
  const apron = !built || up, coping = !built || !up;
  // Mauerfront zur tiefen Seite
  B.tint(kai ? STONE_D : STONE);
  B.quad('stein', [q0[0], yF, q0[1]], [q1[0], yF, q1[1]], [q1[0], t1, q1[1]], [q0[0], t0, q0[1]], -hx, 0, -hz);
  // Fundamentstreifen (tiefe Seite) und Decksteine (hohe Seite)
  if (apron) {
    // auf Pflaster liegt der Streifen als Pflaster (gleiche Weltkoordinaten-UV wie das Gelände) – helle Steinbänder lasen sich als lose Platten
    const am: P = [(L0[0] + L1[0] + q0[0] + q1[0]) / 4, (L0[1] + L1[1] + q0[1] + q1[1]) / 4];
    if (fineMask(f, f.cob, am[0], am[1]) > 0) { B.tint([1, 1, 1]); B.quad('pflaster', [L0[0], yA0, L0[1]], [q0[0], yA0, q0[1]], [q1[0], yA1, q1[1]], [L1[0], yA1, L1[1]], 0, 1, 0, [L0[0] / 3, L0[1] / 3, q0[0] / 3, q0[1] / 3, q1[0] / 3, q1[1] / 3, L1[0] / 3, L1[1] / 3]); B.tint(STONE_D); }
    else { B.tint(STONE_D); B.quad('stein', [L0[0], yA0, L0[1]], [q0[0], yA0, q0[1]], [q1[0], yA1, q1[1]], [L1[0], yA1, L1[1]], 0, 1, 0); }
    // 4.9.8a-Polish: jeder sichtbare Streifen ist Boden (vorher erst ab 0,5 m – am Kai knapp über dem Wasser lief die Laufhöhe in der
    // Mauerzelle schräg bis 1 m über den Stein); unter Wasser nur ein schmaler Saum vor der Front (dort hing die Kaihöhe 1 – 3 cm in der Luft)
    if (!c0.sea || !c1.sea) bandFloor([L0[0], yA0, L0[1]], [q0[0], yA0, q0[1]], [q1[0], yA1, q1[1]], [L1[0], yA1, L1[1]]);
    else {
      const S0: P = [q0[0] - M0[0] * 0.15, q0[1] - M0[1] * 0.15], S1: P = [q1[0] - M1[0] * 0.15, q1[1] - M1[1] * 0.15];
      bandFloor([S0[0], yA0, S0[1]], [q0[0], yA0, q0[1]], [q1[0], yA1, q1[1]], [S1[0], yA1, S1[1]]);
    }
    // Außenkante bis in den Grund: am fallenden Hang schwebt der Streifen sonst
    B.quad('stein', [L0[0], yA0 - 1.1, L0[1]], [L1[0], yA1 - 1.1, L1[1]], [L1[0], yA1, L1[1]], [L0[0], yA0, L0[1]], -hx, 0, -hz);
  }
  const pin = par ? RETAIN.parTh : 0;
  const I0: P = [q0[0] + M0[0] * pin, q0[1] + M0[1] * pin], I1: P = [q1[0] + M1[0] * pin, q1[1] + M1[1] * pin];
  if (coping) {
    // Hang-Mauern ohne helle Decksteine: am unregelmäßigen Hang lasen sich die Bänder als verstreute Fliesen
    if (S.plain) { B.tint(STONE_D); B.quad('stein', [I0[0], yC0, I0[1]], [I1[0], yC1, I1[1]], [H1[0], yC1, H1[1]], [H0[0], yC0, H0[1]], 0, 1, 0); }
    else { B.tint(COPING); B.quad('koralle', [I0[0], yC0, I0[1]], [I1[0], yC1, I1[1]], [H1[0], yC1, H1[1]], [H0[0], yC0, H0[1]], 0, 1, 0); }
    bandFloor([I0[0], yC0, I0[1]], [I1[0], yC1, I1[1]], [H1[0], yC1, H1[1]], [H0[0], yC0, H0[1]]);
    B.tint(STONE);
    B.quad('stein', [H0[0], yC0 - 1.1, H0[1]], [H1[0], yC1 - 1.1, H1[1]], [H1[0], yC1, H1[1]], [H0[0], yC0, H0[1]], hx, 0, hz);
  }
  if (par) {
    B.tint(STONE);
    B.quad('stein', [I0[0], c0.hi, I0[1]], [I1[0], c1.hi, I1[1]], [I1[0], yT1, I1[1]], [I0[0], yT0, I0[1]], hx, 0, hz);
    B.tint(COPING);
    B.quad('koralle', [q0[0] - M0[0] * 0.05, yT0, q0[1] - M0[1] * 0.05], [q1[0] - M1[0] * 0.05, yT1, q1[1] - M1[1] * 0.05], [I1[0] + M1[0] * 0.02, yT1, I1[1] + M1[1] * 0.02], [I0[0] + M0[0] * 0.02, yT0, I0[1] + M0[1] * 0.02], 0, 1, 0);
    const l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]);
    sink.blockers.push({ x: sink.ox + (q0[0] + I1[0]) / 2, z: sink.oz + (q0[1] + I1[1]) / 2, r: Math.hypot(l, pin) / 2, hw: l / 2 + 0.05, hd: pin / 2, yaw: Math.atan2(-(q1[1] - q0[1]), q1[0] - q0[0]), top: Math.max(yT0, yT1) });
  }
  // Stirnseiten an offenen Enden (Gassen, Häuser, flache Kanten)
  B.tint(STONE);
  // (zum Meer hin liegt der Fundamentstreifen unter Wasser: die Stirn deckt nur die Mauer, sonst ragt eine Platte ins Wasser)
  const e0: P = apron && !c0.sea ? L0 : q0, e1: P = apron && !c1.sea ? L1 : q1, f0: P = coping ? H0 : q0, f1: P = coping ? H1 : q1;
  if (first) B.quad('stein', [e0[0], yF, e0[1]], [f0[0], yF, f0[1]], [f0[0], t0, f0[1]], [e0[0], t0, e0[1]], -ex, 0, -ez);
  if (last) B.quad('stein', [f1[0], yF, f1[1]], [e1[0], yF, e1[1]], [e1[0], t1, e1[1]], [f1[0], t1, f1[1]], ex, 0, ez);
  // an flachen gehrten Knicken (< 35°) die Fugenzelle mitnehmen – nur wo beide Seiten ein Band haben (an Böden und Treppen deckt innen der
  // Belag, nicht das Band); an steileren Ecken liefe die verlängerte Linie aus den Bändern des Nachbarn heraus (Loch im Gelände)
  const xk = (m?: P) => !built && m && Math.hypot(m[0], m[1]) < 1.05 ? 0.3 : 0.05;
  skipAcross(f, p0, p1, nx, nz, xk(S.m0), xk(S.m1));
  // 4.9.6e-Fix: zum Meer hin endet das Gelände an der Mauer – Feldpunkte im Fundamentstreifen unter den Streifen senken (sonst ragten
  // schräge Geländedreiecke vor der Kaimauer aus dem Wasser, und die Laufhöhe lief dort schräg ins Meer)
  if (sea) clampSide(f, q0, q1, ex, ez, -hx, -hz, RB + 0.6, Math.min(yA0, yA1) - 0.1);
  // 4.9.8a-Polish: auch ohne Meer bleibt das Feld unter dem Fundamentstreifen – Feldpunkte knapp vor der Front (vom Terrassen-Raster mit
  // angehoben) standen sonst als graue Gelände-Zelte durch den Streifen (Ost-Kai am Steg)
  else if (apron) clampSide(f, q0, q1, ex, ez, -hx, -hz, RB, yA0 - 0.05, yA1 - 0.05);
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
function clampSide(f: AnkerFine, a: P, b: P, ex: number, ez: number, sx: number, sz: number, w: number, yMax: number, yMax1 = yMax): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const xs = [a[0], b[0], a[0] + sx * w, b[0] + sx * w], zs = [a[1], b[1], a[1] + sz * w, b[1] + sz * w];
  const i0 = Math.max(0, Math.floor(Math.min(...xs) - f.x0)), i1 = Math.min(f.nx - 1, Math.ceil(Math.max(...xs) - f.x0));
  const j0 = Math.max(0, Math.floor(Math.min(...zs) - f.z0)), j1 = Math.min(f.nz - 1, Math.ceil(Math.max(...zs) - f.z0));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = f.x0 + i - a[0], dz = f.z0 + j - a[1], u = dx * ex + dz * ez, s = dx * sx + dz * sz;
    // 4.9.8a-Polish: schon ab knapp vor der Mauerfront (vorher erst ab 5 cm: ein Feldpunkt 1 – 4 cm vor der Front blieb auf Kaihöhe, seine
    // Zellen lagen ganz auf der Seeseite und standen als graue Zeltspitzen vor der Kaimauer)
    if (u < -0.3 || u > L + 0.3 || s <= 0.001 || s > w) continue;
    const k = j * f.nx + i, lim = Math.round((yMax + (yMax1 - yMax) * Math.min(1, Math.max(0, u / (L || 1)))) * 100);
    if (f.h[k] > lim) f.h[k] = lim;
  }
}

function* retainRing(B: Batch, sink: AnkerSink, Hh: H, f: AnkerFine, R: RetainRing): Generator<void, void> {
  const RB = RETAIN.band, poly = R.poly, n = poly.length, kai = !!R.kai, built = R.built;
  let ar = 0;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; ar += a[0] * b[1] - b[0] * a[1]; }
  const sg = ar > 0 ? 1 : -1;
  // 4.9.8a-Polish: erst alle Kanten beurteilen, dann die Ecken gehren, dann bauen
  const edges: (RetainPiece | null)[][] = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.2) { edges.push([]); continue; }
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
      // 4.9.8a-Polish: kaum Stufe im Feld (unter 12 cm, etwa nach dem Einebnen eines Platzes): keine Mauer – sie lag sonst als heller
      // Deckstein-Strich mitten auf dem Pflaster
      if (yHi - yLo < RETAIN.flat) { segs.push(null); continue; }
      // Brüstung auf der hohen Seite – nie auf einem Belag (sie verengte die Treppe)
      segs.push({ p0, p1, ex, ez, nx, nz, up, yHi, yLo, par: !kai && !(built === 'stair' && up) && yHi - yLo > RETAIN.parapet, first: false, last: false, kai, built, yIn: R.yIn });
    }
    // 4.9.8a-Polish: Höhen an den Abschnittsenden aus einem 2-m-Fenster um den Punkt (Nachbarn rechnen am gemeinsamen Punkt dasselbe)
    const endAt = (P: P, up: boolean): RetainEnd => {
      const hs = up ? -1 : 1, A: P = [P[0] - ex, P[1] - ez], Bq: P = [P[0] + ex, P[1] + ez];
      const yIn = R.yIn(P[0], P[1]), out = gh(Hh, P[0] + nx * 1.9, P[1] + nz * 1.9);
      let hi: number, lo: number;
      if (built) {
        const side = sideMax(f, A, Bq, nx, nz, 1, RB + 0.15);
        if (up) { hi = yIn; lo = side > -Infinity ? side : out; } else { hi = Math.max(side, out); lo = yIn; }
      } else {
        const hiF = sideMax(f, A, Bq, nx, nz, hs, RB + 0.15), loF = sideMax(f, A, Bq, nx, nz, -hs, RB + 0.15);
        hi = Math.max(hiF, up ? yIn : out); lo = loF > -Infinity ? loF : up ? out : yIn;
      }
      return { lo, hi, sea: lo < 0.3 && sideMax(f, A, Bq, nx, nz, -hs, RB + 0.15, true) < -0.3 };
    };
    for (let k = 0; k < segs.length; k++) {
      const S = segs[k];
      if (!S) continue;
      S.first = k === 0 || !segs[k - 1]; S.last = k === segs.length - 1 || !segs[k + 1];
      S.c0 = endAt(S.p0, S.up); S.c1 = endAt(S.p1, S.up);
    }
    edges.push(segs);
  }
  // Ecken des Rings: letztes Stück einer Kante und erstes der nächsten mit gleicher Stufe gehren (statt über die Ecke hinaus zu verlängern –
  // die überlappenden Decksteine lagen dort doppelt) und mit EINER Höhe an der Ecke
  for (let i = 0; i < n; i++) {
    const A = edges[i], Bs = edges[(i + 1) % n];
    const a = A[A.length - 1], b = Bs[0];
    if (!a || !b || a === b || a.up !== b.up) continue;
    retainJoin(a, b, RB);
  }
  for (const segs of edges) {
    for (const S of segs) if (S) retainPiece(B, sink, f, S);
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
    // 4.9.8a-Polish: offene Enden auch an Lücken der Linie (Dünen, flache Stücke) und Höhen je Ende (durchgehende Bänder, siehe `retainRing`)
    const RB = RETAIN.band;
    const endAt = (P: P, w: RetainPiece): RetainEnd => {
      const hs = w.up ? -1 : 1, A: P = [P[0] - w.ex, P[1] - w.ez], Bq: P = [P[0] + w.ex, P[1] + w.ez];
      const hi = sideMax(f, A, Bq, w.nx, w.nz, hs, RB + 0.15), lo = sideMax(f, A, Bq, w.nx, w.nz, -hs, RB + 0.15);
      const c: RetainEnd = { lo: lo > -Infinity ? lo : w.yLo, hi: hi > -Infinity ? hi : w.yHi, sea: false };
      c.sea = c.lo < 0.3 && sideMax(f, A, Bq, w.nx, w.nz, -hs, RB + 0.15, true) < -0.3;
      return c;
    };
    const same = (a: P, b: P) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    for (let q = 0; q < walls.length; q++) {
      const w = walls[q], prev = walls[q - 1], next = walls[q + 1];
      w.first = !prev || !same(prev.p1, w.p0) || prev.up !== w.up;
      w.last = !next || !same(w.p1, next.p0) || next.up !== w.up;
      w.c0 = endAt(w.p0, w); w.c1 = endAt(w.p1, w);
    }
    // 4.9.8a-Polish: an jedem Knick gehrt und mit EINER Höhe für beide Nachbarn (vorher rechnete jedes Stück sein Ende in eigener Richtung:
    // Keil am Bandrand und ein paar Zentimeter Stufe in den Decksteinen)
    for (let q = 1; q < walls.length; q++) {
      const a = walls[q - 1], b = walls[q];
      if (a.last || b.first) continue;
      if (!retainJoin(a, b, RB)) a.last = b.first = true;
    }
    for (const w of walls) {
      retainPiece(B, sink, f, w);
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
  const onDeck = deckFootprint(sink);
  for (const F of ankerSinkFloors()) {
    let cx = 0, cz = 0, ar = 0;
    for (let i = 0; i < F.poly.length; i++) { const a = F.poly[i], b = F.poly[(i + 1) % F.poly.length]; ar += a[0] * b[1] - b[0] * a[1]; cx += a[0]; cz += a[1]; }
    cx /= F.poly.length; cz /= F.poly.length;
    if (Math.abs(ar) / 2 < 1.2 || inHall(cx, cz)) continue;
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => {
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      if (inLot(ox, oz) || inHall(ox, oz) || laneCrossing(mx, mz, ex, ez) || onDeck(ox, oz)) return true;
      if (stairHeight(ox, oz) === stairHeight(ox, oz)) return true;
      const N = ankerFloorAt(ox, oz);
      return !!N && N !== F;
    };
    yield* retainRing(B, sink, Hh, f, { poly: F.poly, yIn: () => F.y, built: 'floor', open });
  }
  for (const s of ANKER_STAIRS) {
    const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len, px = -uz, pz = ux, w = s.hw + 0.06;
    const poly: P[] = [[s.ax + px * w, s.az + pz * w], [s.bx + px * w, s.bz + pz * w], [s.bx - px * w, s.bz - pz * w], [s.ax - px * w, s.az - pz * w]];
    const yIn = (x: number, z: number) => s.ay + (s.by - s.ay) * Math.max(0, Math.min(1, ((x - s.ax) * ux + (z - s.az) * uz) / s.len));
    // nur die Wangen (Längsseiten); die Enden schließen an Gasse oder Podest an
    const open = (mx: number, mz: number, ex: number, ez: number, nx: number, nz: number) => {
      if (Math.abs(ex * ux + ez * uz) < 0.7) return true;
      const ox = mx + nx * 0.8, oz = mz + nz * 0.8;
      return inLot(ox, oz) || inHall(ox, oz) || !!ankerFloorAt(ox, oz) || stairHeight(ox, oz) === stairHeight(ox, oz);
    };
    yield* retainRing(B, sink, Hh, f, { poly, yIn, built: 'stair', open });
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
    yield* retainRing(B, sink, Hh, f, { poly: P.poly as P[], yIn: () => P.y, built: 'floor', open });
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
