// Ankerglück 4.9.6e: Ausstattung der Großinsel – Stege, Löwenbrunnen und Gewürzstände am Markt, Lastenkran, Poller, Kisten, Fässer, Karren und Anker
// am Kai, Kanonen auf der Bastion, Ruderboot, Treibholz und Wurzeln an der Lagune, das Wrack am West-Riff, eingebettete Felsen an allen Steilhängen,
// die begehbare Schmugglerhöhle aus überlappenden Felsbögen, Patios, Laternen und Schilder an den Hauswänden, Palmenhain und Dschungel.
// Modelle stehen als Instanz-Orte (`PropPlace`) – je Art und Kachel ein Instanz-Netz, alle im selben Programm.
import { Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type Group } from 'three';
import { ANKER_MARKET_1B, ANKER_PIER_1E, ANKER_PIRATE_ZONE, ANKER_TERRACES, ANKER_WALL, ANKER_LANES, ANKER_PIERS, hauptFrame, ANKER_QUAY, ANKER_SPOTS, ANKER_STALLS, ANKER_TOWN_BASE, pointInPoly, polyDist, rearWallGap, segDist } from '../../data/ankerIsland';
import { HARBOR, HARBOR_DIMS, type HarborAsset, type ModelPart } from '../harbor496d';
import type { Blocker } from '../islandGround';
import { coastFloraProto, pebbleProto, tropicGrassProto, type Scatter } from '../vegetation';
import { NO_MIRROR_LAYER } from '../../render/planarReflection';
import { lampShadowCull } from '../../render/lampShadowCull';
import { clusterLod } from './meshLod';
import { addAnkerFloor, ankerFine, ankerFloorAt, fineGround, fineMask, sinkAnkerGround, sinkPatioRim, stairHeight, stairKeep } from './ankerField';
import { ankerGreenAt, GROVE, groundTintAt, groveK } from './ankerTerrain';
import { seededOf, type Batch, type RGB, type V3 } from './ankerGeo';
import { patioWallSteps, wallTopNear, xform, type BastionFrame } from './ankerFort';
import { DOOR, modelLots } from './ankerCity';
import type { PropPlace } from './ankerHeroes';
import type { AnkerLayout, AnkerSink } from './ankerTown';

type H = (x: number, z: number) => number;

/** 4.9.6e-1b – Bewuchs aus Meshy-Modellen: Zielhöhen (m bei Maßstab 1) und Mengen */
export const FLORA_1B = { palmH: 8.6, treeH: 10.5, fernH: 1.05, frangiH: 3.6, ivyH: 3.2, grove: 46, coast: 34, jungle: 96, wallFerns: 70, facadeIvy: 16, caveFerns: 60 } as const;

const WOOD: RGB = [0.46, 0.34, 0.24], WOOD_D: RGB = [0.28, 0.2, 0.14], STONE: RGB = [0.56, 0.52, 0.45], CORAL: RGB = [0.7, 0.66, 0.57], WARM: RGB = [1.25, 0.95, 0.55];
/** 4.9.8b-Polish: Oberkante der Baum-Kübel über dem Boden (Brunnenplatz achteckig, Platz-Beete zehneckig, Patios achteckig über der Platte), innere Steinkante und Erde darunter (m) */
export const PLANTER = { fountainTop: 0.62, bedTop: 0.48, patioTop: 0.55, wall: 0.07, sink: 0.05 } as const;

export interface PropsCtx {
  B: Batch; G: Batch; sink: AnkerSink; H: H; layout: AnkerLayout; rnd: () => number;
  inLot: (x: number, z: number) => boolean;
  cannons: readonly (readonly [number, number, number, number])[];
  anchor: readonly [number, number, number, number] | null;
  lanterns: readonly (readonly [number, number, number])[];
  bastion: BastionFrame | null;
  places: PropPlace[];
}
/** `ao` = weiche Kontaktschatten (x, y, z, Halbachse quer, Halbachse längs, Drehung) unter Türtreppen und neuer Ausstattung */
export interface PropsOut { pierBlockers: Blocker[]; fountain: [number, number, number]; crystal: [number, number, number]; ao: [number, number, number, number, number, number][] }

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

/**
 * 4.9.6e-Fix – nackter Boden für Bewuchs: kein Pflaster (Feld `cob` ≥ 0,5 m außerhalb der Kante), keine Treppe, kein Podest, Innenboden oder
 * Mauerstreifen, keine Stützmauer-Zelle, kein Bauplatz, nicht auf der Kaimauer – geprüft an der Stelle und m Meter ringsum. Gras, Farne,
 * Kiesel, Wurzeln und Bäume fragen alle hier (vorher wuchsen spitze Farn-Fächer und Strandgras mitten aus Pflaster, Stufen und Kai)
 */
function soil(c: PropsCtx, x: number, z: number, m = 0.4): boolean {
  if (c.inLot(x, z) || polyDist(ANKER_QUAY, x, z, false) < 2 + m) return false;
  const f = ankerFine();
  if (!f) return true;
  for (let q = 0; q < 5; q++) {
    const px = x + (q === 1 ? m : q === 2 ? -m : 0), pz = z + (q === 3 ? m : q === 4 ? -m : 0);
    if (fineMask(f, f.cob, px, pz) > -5 || Number.isFinite(stairHeight(px, pz)) || ankerFloorAt(px, pz)) return false;
  }
  const i = Math.floor(x - f.x0), j = Math.floor(z - f.z0);
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ii = i + di, jj = j + dj;
    if (ii >= 0 && jj >= 0 && ii < f.nx && jj < f.nz && f.skip[jj * f.nx + ii]) return false;
  }
  return true;
}

/**
 * 4.9.8a-Final: Gassen- und Treppenkern bleibt frei. Ein Stück (Fass, Kiste, Poller, Bank …) darf höchstens `edge` m in eine Gasse ragen,
 * in eine Gassentreppe gar nicht (`stair`). Gilt für das Modell (`put`) und seinen Blocker (`round`/`boxB`) gleich: was an einer Stelle
 * verworfen ist, verwirft auch den zweiten Teil an derselben Stelle (sonst unsichtbare Blocker oder begehbare Kisten).
 */
export const LANE_CORE = { edge: 0.9, stair: 0.05, put: 0.55, same: 0.7 } as const;
const vetoed: [number, number][] = [];
/** Anzahl der verworfenen Stücke im letzten Aufbau (Prüfung) */
export const laneVeto = { count: 0 };
export function inLaneCore(x: number, z: number, r: number): boolean {
  for (const L of ANKER_LANES) {
    const keep = L.stairs ? LANE_CORE.stair : LANE_CORE.edge;
    for (let i = 1; i < L.pts.length; i++) if (segDist(x, z, L.pts[i - 1][0], L.pts[i - 1][1], L.pts[i][0], L.pts[i][1]) - r < L.hw - keep) return true;
  }
  return false;
}
function veto(x: number, z: number, r: number): boolean {
  for (const [vx, vz] of vetoed) if (Math.hypot(vx - x, vz - z) < LANE_CORE.same) return true;
  if (!inLaneCore(x, z, r)) return false;
  vetoed.push([x, z]);
  laneVeto.count++;
  return true;
}
function put(c: PropsCtx, kind: HarborAsset, x: number, y: number, z: number, yaw: number, s = 1, o: { sy?: number; pitch?: number; roll?: number } = {}): void {
  if (veto(x, z, LANE_CORE.put * s)) return;
  c.places.push({ kind, x, y, z, yaw, s, ...o });
}
function round(c: PropsCtx, x: number, z: number, r: number, low?: number): void {
  if (veto(x, z, r)) return;
  const b: Blocker = { x: c.sink.ox + x, z: c.sink.oz + z, r };
  if (low !== undefined) b.low = low;
  c.sink.blockers.push(b);
}
/** Kasten mit Versatz im eigenen Rahmen: u entlang der Breite (hw-Achse), v entlang der Tiefe (hd-Achse), gleiche Drehung wie `boxB` */
function boxAt(c: PropsCtx, x: number, z: number, yaw: number, u: number, v: number, w: number, d: number, low?: number): void {
  const co = Math.cos(yaw), si = Math.sin(yaw);
  boxB(c, x + u * co + v * si, z - u * si + v * co, w, d, yaw, low);
}
function boxB(c: PropsCtx, x: number, z: number, w: number, d: number, yaw: number, low?: number): void {
  if (veto(x, z, Math.min(w, d) / 2)) return;
  const b: Blocker = { x: c.sink.ox + x, z: c.sink.oz + z, r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, yaw };
  if (low !== undefined) b.low = low;
  c.sink.blockers.push(b);
}

/** Kanonenkugel (Achtkant-Doppelkegel, Eisen) – Stapel als Pyramide 3 × 3 + 2 × 2 + 1 */
function ballStack(B: Batch, x: number, y: number, z: number, yaw: number): void {
  const R = 0.12, c = Math.cos(yaw), s = Math.sin(yaw);
  B.tint([0.13, 0.13, 0.14]);
  for (const [n, h] of [[3, 0], [2, 1], [1, 2]] as const) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const lx = (i - (n - 1) / 2) * 2 * R, lz = (j - (n - 1) / 2) * 2 * R, px = x + lx * c + lz * s, pz = z - lx * s + lz * c, py = y + h * R * 1.45;
    B.column('stein', px, py, pz, R * 0.45, R, R, 8, true);
    B.column('stein', px, py + R, pz, R, R * 0.45, R, 8, true);
  }
}

/** Bastion: Munitionsdach (Holz, Ziegel), Pulverfässer, Kisten, Kugelstapel an den Kanonen, zwei rote Banner an der Landseite */
function bastionDress(c: PropsCtx, f: BastionFrame): void {
  const B = c.B, r = c.rnd, T = xform(f.x, f.y, f.z, f.yaw), y = f.y;
  // Kugelstapel neben jeder zweiten Kanone (seitlich versetzt, leicht gedreht)
  c.cannons.forEach(([x, , z, th], i) => {
    if (i % 2) return;
    const sx = Math.cos(th), sz = -Math.sin(th);
    ballStack(B, x + sx * 1.5, y, z + sz * 1.5, th + (r() - 0.5) * 0.5);
    round(c, x + sx * 1.5, z + sz * 1.5, 0.45, 0.6);
  });
  // Munitionsdach an der Landseite rechts der Rampe: vier Pfosten, Pultdach, darunter Fässer und Kisten
  const cx = f.hw - 6.2, cz = f.hd - 2.6, w = 5.4, d = 3.0;
  B.tint(WOOD_D);
  for (const [px, pz, h] of [[-w / 2, -d / 2, 2.5], [w / 2, -d / 2, 2.5], [-w / 2, d / 2, 2.1], [w / 2, d / 2, 2.1]] as const) {
    const p = T.P(cx + px, 0, cz + pz);
    B.box('holz', p[0], y, p[2], 0.2, h, 0.2, f.yaw);
    round(c, p[0], p[2], 0.18);
  }
  for (const pz of [-d / 2, d / 2]) { const p = T.P(cx, 0, cz + pz); B.box('holz', p[0], y + (pz < 0 ? 2.5 : 2.1), p[2], w + 0.4, 0.16, 0.18, f.yaw); }
  const q = (lx: number, ly: number, lz: number) => T.P(cx + lx, ly, cz + lz);
  const n = T.N(0, 0.98, 0.18);
  B.tint([0.5, 0.33, 0.26]);
  B.quad('ziegel', q(-w / 2 - 0.3, 2.68, -d / 2 - 0.4), q(w / 2 + 0.3, 2.68, -d / 2 - 0.4), q(w / 2 + 0.3, 2.28, d / 2 + 0.3), q(-w / 2 - 0.3, 2.28, d / 2 + 0.3), n[0], n[1], n[2]);
  B.tint(WOOD_D, 0.8);
  B.quad('holz', q(-w / 2 - 0.3, 2.62, -d / 2 - 0.4), q(-w / 2 - 0.3, 2.22, d / 2 + 0.3), q(w / 2 + 0.3, 2.22, d / 2 + 0.3), q(w / 2 + 0.3, 2.62, -d / 2 - 0.4), -n[0], -n[1], -n[2]);
  c.sink.ceilings.push({ poly: [T.P(cx - w / 2, 0, cz - d / 2), T.P(cx + w / 2, 0, cz - d / 2), T.P(cx + w / 2, 0, cz + d / 2), T.P(cx - w / 2, 0, cz + d / 2)].map((p) => [p[0], p[2]] as [number, number]), y0: y + 2.15, y1: y + 2.8 });
  // Pulverfässer (gruppiert, eins liegend), Kisten gestapelt
  for (const [lx, lz, s] of [[-1.9, 0.7, 1.0], [-1.1, 0.9, 0.95], [-1.5, -0.05, 1.05], [-0.3, 0.85, 0.9]] as const) { const p = q(lx, 0, lz); put(c, 'fass', p[0], y, p[2], r() * 6, s); round(c, p[0], p[2], 0.42 * s, 1.0); }
  { const p = q(0.9, 0, -0.2); put(c, 'fass', p[0], y + 0.42, p[2], f.yaw + 1.57, 0.9, { roll: 1.57 }); round(c, p[0], p[2], 0.5, 0.9); }
  for (const [lx, lz, s, st] of [[1.9, 0.75, 1.0, true], [1.8, -0.35, 0.9, false]] as const) {
    const p = q(lx, 0, lz), yaw = f.yaw + (r() - 0.5) * 0.6;
    put(c, 'kiste', p[0], y, p[2], yaw, s);
    if (st) put(c, 'kiste', p[0] + 0.04, y + 0.9 * s, p[2] - 0.03, yaw + 0.4, s * 0.78);
    boxB(c, p[0], p[2], 0.95 * s, 0.95 * s, yaw, 0.95);
  }
  { const p = q(0.2, 0, 0.9); ballStack(B, p[0], y, p[2], f.yaw); }
  // zwei rote Banner an der Brüstung der Landseite, links und rechts der Rampe
  for (const sx of [-1, 1]) { const p = T.P(sx * 3.6, 0, f.hd - 0.55); put(c, 'banner', p[0], y, p[2], f.yaw + Math.PI, 1.05); }
  // 4.9.6e-1c: erhöhte Geschützbank (Bankett) an den drei Seeseiten zwischen den Scharten – begehbar, Steinkante
  const sides: [number, number, number, number, number, number][] = [[-f.hw, -f.hd, f.hw, -f.hd, 0, -1], [f.hw, -f.hd, f.hw, f.hd, 1, 0], [-f.hw, f.hd, -f.hw, -f.hd, -1, 0]];
  for (const [ax, az, bx, bz, nx, nz] of sides) {
    const L = Math.hypot(bx - ax, bz - az), nc = Math.max(2, Math.round(L / 5.5));
    for (let k = 0; k <= nc; k++) {
      const t = k / nc, lx = ax + (bx - ax) * t - nx * 1.32, lz = az + (bz - az) * t - nz * 1.32;
      const ux = (bx - ax) / L, uz = (bz - az) / L, hl = k === 0 || k === nc ? 1.9 : 1.25;
      const sx0 = k === 0 ? 1.0 : -hl, sx1 = k === nc ? -1.0 : hl;
      const p0 = T.P(lx + ux * sx0 - nx * 0.42, 0, lz + uz * sx0 - nz * 0.42), p1 = T.P(lx + ux * sx1 - nx * 0.42, 0, lz + uz * sx1 - nz * 0.42);
      const p2 = T.P(lx + ux * sx1 + nx * 0.42, 0, lz + uz * sx1 + nz * 0.42), p3 = T.P(lx + ux * sx0 + nx * 0.42, 0, lz + uz * sx0 + nz * 0.42);
      const m = T.P(lx + ux * (sx0 + sx1) / 2, 0, lz + uz * (sx0 + sx1) / 2);
      B.tint(STONE, 0.86);
      B.box('stein', m[0], y - 0.05, m[2], Math.abs(sx1 - sx0), 0.42, 0.84, Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]));
      B.tint(CORAL, 0.9);
      B.quad('koralle', [p0[0], y + 0.375, p0[2]], [p1[0], y + 0.375, p1[2]], [p2[0], y + 0.375, p2[2]], [p3[0], y + 0.375, p3[2]], 0, 1, 0);
      addAnkerFloor([p0, p1, p2, p3].map((p) => [p[0], p[2]] as [number, number]), y + 0.375);
    }
  }
  // Ruß- und Abriebflecken hinter jeder Kanone (unregelmäßige Achtecke knapp über den Platten)
  c.cannons.forEach(([x, , z, th], i) => {
    const bx = x - Math.sin(th) * 1.4, bz = z - Math.cos(th) * 1.4;
    for (const [rr, k, dy] of [[1.55, 0.42, 0.012], [0.9, 0.3, 0.016]] as const) {
      B.tint([k, k * 0.95, k * 0.9]);
      for (let j = 0; j < 9; j++) {
        const a0 = (j / 9) * Math.PI * 2, a1 = ((j + 1) / 9) * Math.PI * 2, r0 = rr * (0.75 + ((i * 5 + j * 3) % 7) * 0.05), r1 = rr * (0.75 + ((i * 5 + j * 3 + 3) % 7) * 0.05);
        const P0: V3 = [bx + Math.cos(a0) * r0, y + dy, bz + Math.sin(a0) * r0], P1: V3 = [bx + Math.cos(a1) * r1, y + dy, bz + Math.sin(a1) * r1], C0: V3 = [bx, y + dy, bz];
        B.tri('stein', C0, P1, P0, 0, 1, 0);
      }
    }
  });
  // aufgeschossene Taue (drei flache Ringe) neben dem Munitionsdach und an der Rampe
  for (const [lx, lz] of [[f.hw - 9.4, f.hd - 2.2], [-f.hw + 2.2, f.hd - 2.0], [2.9, -f.hd + 3.0]] as const) {
    const p = T.P(lx, 0, lz);
    for (let k = 0; k < 3; k++) { B.tint([0.62 - k * 0.04, 0.52 - k * 0.03, 0.36]); B.column('holz', p[0], y + k * 0.07, p[2], 0.46 - k * 0.07, 0.44 - k * 0.07, 0.07, 12, true); }
    round(c, p[0], p[2], 0.48, 0.62);
  }
  // hoher Fahnenmast an der Seespitze mit Rahe; die Flagge weht in `buildCloth` (sink.flags)
  {
    const p = T.P(-f.hw + 2.6, 0, -f.hd + 2.6), H = 11.5;
    B.tint(STONE, 0.8);
    B.box('stein', p[0], y - 0.1, p[2], 1.1, 0.55, 1.1, f.yaw);
    B.tint(WOOD_D, 0.85);
    B.column('holz', p[0], y + 0.45, p[2], 0.13, 0.07, H, 8, true);
    B.box('holz', p[0], y + H - 0.9, p[2], 1.6, 0.06, 0.06, f.yaw);
    B.tint([0.7, 0.55, 0.2]);
    B.column('stein', p[0], y + 0.45 + H, p[2], 0.1, 0.02, 0.22, 6, true);
    round(c, p[0], p[2], 0.62, 0.62);
    c.sink.flags?.push([p[0], y + H - 0.2, p[2], f.yaw - Math.PI / 4]);
  }
}

/** Tuchfarben der Wäsche und Sonnensegel */
const LINEN: RGB[] = [[0.86, 0.83, 0.76], [0.72, 0.36, 0.26], [0.36, 0.48, 0.6], [0.8, 0.66, 0.38], [0.55, 0.6, 0.44], [0.9, 0.88, 0.84]];
const IRON_D: RGB = [0.12, 0.115, 0.11];

/** Steinbank mit Holzauflage an einer Wand (Rücken zur Wand, Sitz zur Gasse) */
function bench(c: PropsCtx, x: number, z: number, yaw: number): void {
  const B = c.B, y = gh(c.H, x, z), ux = Math.cos(yaw), uz = -Math.sin(yaw);
  B.tint(STONE, 0.85);
  for (const s of [-0.7, 0.7]) B.box('stein', x + ux * s, y - 0.15, z + uz * s, 0.2, 0.55, 0.42, yaw);
  B.tint(WOOD, 0.9);
  B.box('holz', x, y + 0.4, z, 1.8, 0.07, 0.46, yaw);
  boxB(c, x, z, 1.9, 0.5, yaw, 0.9);
}

/** Markt-Vordach an einer Wand: Ursprung am Wandfuß, (ux, uz) zeigt von der Wand weg; Tuch in Streifen, zwei Pfosten vorn */
function canopy(c: PropsCtx, x: number, z: number, ux: number, uz: number): void {
  const B = c.B, g = gh(c.H, x, z), tx = -uz, tz = ux, W = 3.2, D = 2.2, y0 = g + 2.75, y1 = g + 2.15, N = 6;
  const col = LINEN[1 + Math.floor(c.rnd() * 4)];
  for (let i = 0; i < N; i++) {
    const a0 = -W / 2 + (i * W) / N, a1 = a0 + W / N;
    B.tint(col, i % 2 ? 1 : 0.78);
    const P = (a: number, o: number, y: number): V3 => [x + tx * a + ux * o, y, z + tz * a + uz * o];
    B.quad('tuch', P(a0, 0, y0), P(a1, 0, y0), P(a1, D, y1), P(a0, D, y1), 0, 1, 0);
    B.quad('tuch', P(a1, 0, y0 - 0.01), P(a0, 0, y0 - 0.01), P(a0, D, y1 - 0.01), P(a1, D, y1 - 0.01), 0, -1, 0);
    B.quad('tuch', P(a0, D, y1), P(a1, D, y1), P(a1, D + 0.02, y1 - 0.24), P(a0, D + 0.02, y1 - 0.24), ux, 0, uz);
  }
  B.tint(WOOD_D, 0.9);
  for (const sd of [-1, 1]) {
    const px = x + tx * sd * (W / 2 - 0.1) + ux * (D - 0.1), pz = z + tz * sd * (W / 2 - 0.1) + uz * (D - 0.1), pg = gh(c.H, px, pz);
    B.box('holz', px, pg - 0.2, pz, 0.12, y1 - pg + 0.2, 0.12);
    round(c, px, pz, 0.14);
  }
  B.box('holz', x + ux * (D - 0.1), y1 - 0.12, z + uz * (D - 0.1), W, 0.1, 0.1, Math.atan2(-tz, tx));
}

/**
 * 4.9.6e-1c – Gassenleben: Wäscheleinen und schmiedeeiserne Laternenbügel quer über schmalen Gassen, auf Augenhöhe Bänke, Kisten, Fässer,
 * Karren und Kübel an den Hauswänden (nie vor Türen, nie in der Gassenmitte), dazu der Galgenplatz und die Marktränder.
 */
function streetLife(c: PropsCtx): void {
  const B = c.B, Hh = c.H, r = c.rnd, doors = c.sink.doors ?? [];
  const nearDoor = (x: number, z: number, d: number) => doors.some((o) => Math.hypot(o.x - x, o.z - z) < d);
  const fx = ANKER_SPOTS.brunnen[0], fz = ANKER_SPOTS.brunnen[1];
  let over = 0, eye = 0;
  for (const L of ANKER_LANES) {
    if (L.trail) continue;
    for (let i = 1; i < L.pts.length; i++) {
      const a = L.pts[i - 1], b = L.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, nx = -uz, nz = ux;
      // ---- über Kopf: alle ~8 m, wenn links und rechts ein Haus steht ----
      if (!L.stairs) for (let u = 4 + r() * 3; u < len - 2; u += 7 + r() * 3) {
        const x = a[0] + ux * u, z = a[1] + uz * u, w = L.hw + 0.6;
        if (!c.inLot(x + nx * (w + 0.6), z + nz * (w + 0.6)) || !c.inLot(x - nx * (w + 0.6), z - nz * (w + 0.6))) continue;
        if (Math.hypot(x - fx, z - fz) < 9) continue;
        const g = gh(Hh, x, z), y0 = g + 4.7 + r() * 0.7, q = r();
        const p0: V3 = [x + nx * w, y0, z + nz * w], p1: V3 = [x - nx * w, y0 + (r() - 0.5) * 0.4, z - nz * w];
        const yawA = Math.atan2(-(p1[2] - p0[2]), p1[0] - p0[0]), span = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
        if (q < 0.62) {
          // Wäscheleine mit Durchhang und hängenden Tüchern
          const N = 8, sag = 0.35 + span * 0.04, at = (t: number): V3 => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - Math.sin(t * Math.PI) * sag, p0[2] + (p1[2] - p0[2]) * t];
          B.tint([0.42, 0.36, 0.28]);
          for (let k = 0; k < N; k++) {
            const s0 = at(k / N), s1 = at((k + 1) / N), mx = (s0[0] + s1[0]) / 2, my = (s0[1] + s1[1]) / 2, mz = (s0[2] + s1[2]) / 2;
            // Teilstück längs der lokalen z-Achse und um den Durchhang geneigt (sonst steht die Leine als Treppe aus Strichen)
            const hl = Math.hypot(s1[0] - s0[0], s1[2] - s0[2]), dy = s1[1] - s0[1];
            B.box('holz', mx, my - 0.012, mz, 0.025, 0.025, Math.hypot(hl, dy) + 0.02, Math.atan2(s1[0] - s0[0], s1[2] - s0[2]), 0, -Math.atan2(dy, hl));
          }
          for (let k = 1; k < N - 1; k++) {
            if (r() < 0.3) continue;
            const t = (k + 0.5) / N, s0 = at(t - 0.04), s1 = at(t + 0.04), cw = 0.35 + r() * 0.35, ch = 0.45 + r() * 0.5, col = LINEN[Math.floor(r() * LINEN.length)];
            const dx = (p1[0] - p0[0]) / span, dz = (p1[2] - p0[2]) / span, m = at(t);
            B.tint(col, 1.12);
            // Tuch mit senkrechter Mittelfalte (zwei Bahnen je Seite, die Mitte bauscht 6 – 10 cm in Gassenrichtung): liest sich als Stoff, nicht als Platte
            const A: V3 = [m[0] - dx * cw / 2, m[1], m[2] - dz * cw / 2], Bq: V3 = [m[0] + dx * cw / 2, m[1] + (s1[1] - s0[1]) * 0.5, m[2] + dz * cw / 2];
            const fo = (0.06 + ((k * 7) % 5) * 0.01) * (k % 2 ? -1 : 1), M: V3 = [m[0] + ux * fo * 0.4, m[1] - 0.01, m[2] + uz * fo * 0.4];
            const dn = (p: V3, o: number): V3 => [p[0] + uz * 0.03 + ux * o, p[1] - ch, p[2] - ux * 0.03 + uz * o];
            const Ad = dn(A, 0), Bd = dn(Bq, 0), Md = dn(M, fo);
            for (const sd of [1, -1]) {
              const tx = dx * sd * 0.5, tz = dz * sd * 0.5, nx1 = ux * sd + tx * Math.sign(fo), nz1 = uz * sd + tz * Math.sign(fo), nx2 = ux * sd - tx * Math.sign(fo), nz2 = uz * sd - tz * Math.sign(fo);
              if (sd > 0) { B.quad('tuch', A, M, Md, Ad, nx1, 0, nz1); B.quad('tuch', M, Bq, Bd, Md, nx2, 0, nz2); }
              else { B.quad('tuch', M, A, Ad, Md, nx1, 0, nz1); B.quad('tuch', Bq, M, Md, Bd, nx2, 0, nz2); }
            }
          }
          // Eisenhaken in den Wänden
          B.tint(IRON_D);
          for (const p of [p0, p1]) B.box('stein', p[0], p[1] - 0.06, p[2], 0.05, 0.12, 0.05);
        } else {
          // schmiedeeiserner Bügel quer über die Gasse mit hängender Laterne in der Mitte
          B.tint(IRON_D);
          B.box('stein', (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2, span, 0.05, 0.05, yawA);
          for (const sd of [-1, 1]) {
            const e = sd < 0 ? p0 : p1, dx = (x - e[0]) * 0.18, dz = (z - e[2]) * 0.18;
            B.box('stein', e[0] + dx, e[1] - 0.55, e[2] + dz, 0.04, 0.6, 0.04, 0, 0, sd * 0.6);
          }
          const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, mz = (p0[2] + p1[2]) / 2;
          B.box('stein', mx, my - 0.5, mz, 0.03, 0.5, 0.03);
          lanternAt(c, mx, my - 0.95, mz, false);
        }
        over++;
      }
      // ---- Augenhöhe: an beiden Gassenrändern, ~0,45 m vor der Hauswand ----
      for (let u = 2 + r() * 3; u < len - 1.5; u += 4.5 + r() * 4) {
        const sd = r() < 0.5 ? -1 : 1, x = a[0] + ux * u + nx * sd * (L.hw - 0.45), z = a[1] + uz * u + nz * sd * (L.hw - 0.45);
        if (!c.inLot(x + nx * sd * 1.0, z + nz * sd * 1.0) || c.inLot(x, z) || nearDoor(x, z, 2.4) || slopeAt(Hh, x, z) > (L.stairs ? 9 : 0.22) || L.stairs) continue;
        if (Math.hypot(x - fx, z - fz) < 8.5) continue;
        const yaw = Math.atan2(nx * sd, nz * sd) + Math.PI, q = r();
        if (q < 0.26) bench(c, x, z, Math.atan2(-uz, ux));
        else if (q < 0.62) cluster(c, x, z, 1 + Math.floor(r() * 3));
        else if (q < 0.72 && L.hw >= 2.2) { put(c, 'karren', x + nx * sd * 0.1, gh(Hh, x, z), z + nz * sd * 0.1, Math.atan2(ux, uz) + (r() - 0.5) * 0.3, 0.72); round(c, x, z, 0.8, 1.0); }
        else if (q < 0.86) {
          // Pflanzkübel (Terrakotta) mit Farn
          const y = gh(Hh, x, z);
          B.tint([0.62, 0.34, 0.22]);
          B.column('terrakotta', x, y, z, 0.3, 0.38, 0.55, 10, true);
          put(c, 'farn', x, y + 0.5, z, r() * 6.28, 0.6 * (FLORA_1B.fernH / HARBOR_DIMS.farn[2]));
          // 4.9.6e-Fix: Kübel mit Farn fest wie der Kübel mit Baum (sonst steht die Figur halb im Beet)
          round(c, x, z, 0.4);
        } else {
          // Sackstapel
          const y = gh(Hh, x, z);
          for (let k = 0; k < 3; k++) { B.tint([0.66, 0.58, 0.42], 0.9 + k * 0.05); B.box('tuch', x + (k - 1) * 0.42, y + (k === 1 ? 0.3 : 0), z, 0.5, 0.32, 0.38, yaw + k * 0.2); }
          round(c, x, z, 0.6, 0.62);
        }
        eye++;
      }
    }
  }
  // ---- Galgenplatz: Bänke an den Rändern, Kisten, Fässer, ein Karren, Kübel ----
  const plaza = (id: string, spots: number, avoid: [number, number, number][]) => {
    const T = ANKER_TERRACES.find((t) => t.id === id);
    if (!T) return;
    let cx = 0, cz = 0;
    for (const [x, z] of T.poly) { cx += x; cz += z; }
    cx /= T.poly.length; cz /= T.poly.length;
    for (let k = 0, n = 0; k < 60 && n < spots; k++) {
      const e = Math.floor(r() * T.poly.length), p = T.poly[e], q2 = T.poly[(e + 1) % T.poly.length], t = 0.15 + r() * 0.7;
      const ex = p[0] + (q2[0] - p[0]) * t, ez = p[1] + (q2[1] - p[1]) * t, dx = cx - ex, dz = cz - ez, dl = Math.hypot(dx, dz) || 1;
      const x = ex + (dx / dl) * 1.6, z = ez + (dz / dl) * 1.6;
      if (c.inLot(x, z) || nearDoor(x, z, 2.6) || avoid.some(([ax, az, ar]) => Math.hypot(ax - x, az - z) < ar) || wayGap(x, z) < -L_CORE) continue;
      const q = r();
      // Vordach (gestreiftes Tuch auf zwei Pfosten) an der Fassade hinter dem Platzrand
      if (c.inLot(ex - (dx / dl) * 0.9, ez - (dz / dl) * 0.9) && r() < 0.7) canopy(c, ex + (dx / dl) * 0.05, ez + (dz / dl) * 0.05, dx / dl, dz / dl);
      if (q < 0.3) bench(c, x, z, Math.atan2(dz, -dx) + Math.PI / 2);
      else if (q < 0.75) cluster(c, x, z, 2 + Math.floor(r() * 2));
      else { put(c, 'karren', x, gh(Hh, x, z), z, Math.atan2(dx, dz) + 1.4, 0.75); round(c, x, z, 0.85, 1.0); }
      avoid.push([x, z, 3.2]);
      n++;
    }
  };
  plaza('piratenplatz', 7, [[ANKER_MARKET_1B.galgen[0], ANKER_MARKET_1B.galgen[1], 4.5], [ANKER_MARKET_1B.feuer[0], ANKER_MARKET_1B.feuer[1], 3.8]]);
  plaza('markt', 8, [[fx, fz, 9], ...ANKER_STALLS.map(([x, z]) => [x, z, 4] as [number, number, number]), ...Object.values(ANKER_MARKET_1B).map(([x, z]) => [x, z, 4.2] as [number, number, number])]);
  void over; void eye;
}
const L_CORE = 0.2;

/**
 * 4.9.6e-1d – Feinschliff: Kübel, Laternen, Kisten und Fässer neben den Türtreppen; Backwaren (14), Getreidesäcke (15) und Brotkörbe (21) an
 * Markt und Kai; Wandfesseln (37) an Pranger-Pfählen bei Bastion, Galgen und in der Schmugglerhöhle; Abflussgitter mit Pfützen,
 * weitere Markisen an Markt, Kai und Ostplatz; Kontaktschatten unter Treppen und neuer Ausstattung (`out.ao`).
 */
function dress1d(c: PropsCtx, out: PropsOut): void {
  const B = c.B, Hh = c.H, r = seededOf('ankerglueck:1d'), c2: PropsCtx = { ...c, rnd: r }, doors = c.sink.doors ?? [];
  const ao = (x: number, y: number, z: number, a: number, b: number, yaw = 0) => out.ao.push([x, y, z, a, b, yaw]);
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, d: number) => !taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < d + tr);
  // ---- Türtreppen: Kontaktschatten und eine Kleinigkeit auf der Seite ohne Kellerluke ----
  let n = 0;
  for (const d of doors) {
    if (!d.steps || d.kind.endsWith(':seite') || d.kind.endsWith(':arkade')) continue;
    const yaw = Math.atan2(d.nx, d.nz), tx = d.nz, tz = -d.nx, ext = DOOR.landing + d.steps * DOOR.tread, oc = ext / 2;
    const ax = d.x + d.nx * oc, az = d.z + d.nz * oc;
    ao(ax, gh(Hh, ax, az), az, 1.25, ext / 2 + 0.35, yaw);
    const o = Math.min(ext - 0.35, DOOR.landing + 0.5), u = -1.42, x = d.x + d.nx * o + tx * u, z = d.z + d.nz * o + tz * u, y = gh(Hh, x, z);
    if (c.inLot(x, z) || wayGap(x, z) < -1.3 || !free(x, z, 0.6) || doors.some((e) => e !== d && Math.hypot(e.x - x, e.z - z) < 1.9) || slopeAt(Hh, x, z) > 0.3) continue;
    const q = (n++ * 7 + Math.floor(r() * 3)) % 6;
    if (q === 0 || q === 3) {
      B.tint([0.62, 0.34, 0.22], 0.9 + r() * 0.2);
      B.column('terrakotta', x, y, z, 0.26, 0.33, 0.5, 10, true);
      put(c, 'farn', x, y + 0.45, z, r() * 6.28, 0.5 * (FLORA_1B.fernH / HARBOR_DIMS.farn[2]));
      // 4.9.6e-Fix: fest (nicht überspringbar) – neben dem höheren Türpodest lag die Kübelkante nur 0,34 m über dem Fuß, die Figur stieg „hinein“
      round(c, x, z, 0.36);
      ao(x, y, z, 0.48, 0.48);
    } else if (q === 1) {
      put(c, 'kiste', x, y, z, yaw + (r() - 0.5) * 0.4, 0.55);
      round(c, x, z, 0.4, 0.5);
      ao(x, y, z, 0.5, 0.5, yaw);
    } else if (q === 2 || q === 5) {
      put(c, 'fass', x, y, z, r() * 6.28, 0.62);
      round(c, x, z, 0.32, 0.62);
      ao(x, y, z, 0.42, 0.42);
    } else {
      // kleine Laterne auf einem Steinpoller
      B.tint(STONE, 0.9);
      B.box('stein', x, y - 0.1, z, 0.34, 0.85, 0.34, yaw);
      lanternAt(c, x, y + 0.75, z, false);
      round(c, x, z, 0.25, 0.75);
      ao(x, y, z, 0.4, 0.4, yaw);
    }
    taken.push([x, z, 0.5]);
  }
  // ---- Markt: an jedem Gewürzstand Brotkorb oder Backwaren auf der Kiste, Getreidesäcke daneben ----
  const kH = HARBOR_DIMS.kiste[2] * 0.62;
  ANKER_STALLS.forEach(([sx, sz, yaw], i) => {
    const cx = sx - Math.cos(yaw) * 2.0, cz = sz + Math.sin(yaw) * 2.0, cy = gh(Hh, cx, cz);
    if (i % 2) put(c, 'backwaren', cx, cy + kH, cz, yaw + 0.3, 0.62);
    else put(c, 'brotkorb', cx, cy + kH, cz, yaw + 0.3, 0.9);
    const gx = sx - Math.cos(yaw) * 3.5 + Math.sin(yaw) * 0.4, gz = sz + Math.sin(yaw) * 3.5 + Math.cos(yaw) * 0.4, gy = gh(Hh, gx, gz);
    if (!c.inLot(gx, gz)) {
      put(c, 'getreidesaecke', gx, gy, gz, yaw + 1.2 + r() * 0.4, 0.95);
      boxB(c, gx, gz, 1.3, 1.2, yaw + 1.3, 0.55);
      ao(gx, gy, gz, 0.85, 0.8, yaw);
      if (i % 2) { const bx = gx + Math.sin(yaw) * 1.1, bz = gz + Math.cos(yaw) * 1.1; put(c, 'brotkorb', bx, gh(Hh, bx, bz), bz, r() * 6, 0.85); round(c, bx, bz, 0.3, 0.4); }
    }
    ao(sx, gh(Hh, sx, sz), sz, 1.7, 1.0, yaw + Math.PI / 2);
    taken.push([sx, sz, 3.2]);
  });
  {
    const [mx, mz] = ANKER_MARKET_1B.fleischerstand, my = gh(Hh, mx, mz), fx = ANKER_SPOTS.brunnen[0], fz = ANKER_SPOTS.brunnen[1], yaw = Math.atan2(fx - mx, fz - mz);
    const bx = mx + Math.cos(yaw) * 2.4, bz = mz - Math.sin(yaw) * 2.4;
    if (!c.inLot(bx, bz)) { put(c, 'getreidesaecke', bx, gh(Hh, bx, bz), bz, yaw + 0.5, 0.9); boxB(c, bx, bz, 1.2, 1.15, yaw + 0.5, 0.55); ao(bx, gh(Hh, bx, bz), bz, 0.8, 0.75, yaw); }
    void my;
  }
  // ---- Kai: Sackstapel und Brotkörbe an den Fassgruppen am Wasser ----
  for (const [x, z] of ANKER_SPOTS.barrels) {
    if (z > -88) continue;
    const gx = x + 1.9, gz = z + 0.8, gy = gh(Hh, gx, gz);
    if (c.inLot(gx, gz) || gy < 0.9) continue;
    put(c, 'getreidesaecke', gx, gy, gz, r() * 6.28, 1.0);
    boxB(c, gx, gz, 1.35, 1.25, 0, 0.55);
    ao(gx, gy, gz, 0.9, 0.85);
    const bx = gx + 0.2, bz = gz - 1.2;
    put(c, 'brotkorb', bx, gh(Hh, bx, bz), bz, r() * 6, 0.8);
    taken.push([gx, gz, 1.2]);
  }
  // ---- Pranger-Pfähle mit Wandfesseln (37): Galgenplatz, Bastion, Schmugglerhöhle ----
  const [fw, fd] = HARBOR_DIMS.wandfesseln;
  const pillory = (x: number, z: number, yaw: number, wood: boolean) => {
    const y = gh(Hh, x, z), fx = Math.sin(yaw), fz = Math.cos(yaw);
    B.tint(wood ? WOOD_D : STONE, wood ? 0.8 : 0.82);
    B.box(wood ? 'holz' : 'stein', x, y - 0.3, z, 0.44, 2.75, 0.44, yaw);
    B.tint(IRON_D);
    B.box('stein', x, y + 2.42, z, 0.52, 0.08, 0.52, yaw);
    put(c, 'wandfesseln', x + fx * (0.22 + fd / 2), y + 0.75, z + fz * (0.22 + fd / 2), yaw, 1);
    round(c, x, z, 0.38);
    ao(x, y, z, 0.55, 0.55, yaw);
    void fw;
  };
  {
    const [x, z] = ANKER_MARKET_1B.galgen, yaw = Math.atan2(-63 - x, -55 - z), [w] = HARBOR_DIMS.galgen;
    pillory(x + Math.cos(yaw) * (w * 0.5 + 1.2), z - Math.sin(yaw) * (w * 0.5 + 1.2), yaw, true);
  }
  if (c.anchor) {
    const [ax, , az, ay] = c.anchor;
    pillory(ax - Math.cos(ay) * 3.4 + Math.sin(ay) * 1.2, az + Math.sin(ay) * 3.4 + Math.cos(ay) * 1.2, ay + Math.PI, false);
  }
  {
    const trail = ANKER_LANES.find((l) => l.id === 'schmugglerpfad'), [hx, hz] = ANKER_SPOTS.hoehle, pts: [number, number][] = [];
    if (trail) for (let i = 1; i < trail.pts.length; i++) {
      const a = trail.pts[i - 1], b = trail.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k2 = Math.ceil(l / 3.3);
      for (let k = 0; k < k2; k++) { const t = k / k2, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; if (Math.abs(x - (hx - 6)) < 11.5 && Math.abs(z - hz) < 12) pts.push([x, z]); }
    }
    const i = Math.floor(pts.length / 2) + 1;
    if (pts.length > 3 && i < pts.length - 1) {
      const [x, z] = pts[i], q = pts[i + 1], p = pts[i - 1], tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = -(q[1] - p[1]) / tl, nz = (q[0] - p[0]) / tl;
      pillory(x - nx * 2.0, z - nz * 2.0, Math.atan2(nx, nz), true);
    }
  }
  // ---- Abflussgitter und flache Pfützen (dunkles, glattes Wasser) an Markt, Kai und Kap ----
  const puddle = (x: number, z: number, rr: number) => {
    const N = 9, ph = r() * 6.28, rad = Array.from({ length: N }, (_, k) => rr * (0.7 + 0.3 * Math.sin(k * 2.1 + ph) + r() * 0.15));
    const P = (k: number): V3 => { const a = (k / N) * Math.PI * 2, px = x + Math.cos(a) * rad[k % N], pz = z + Math.sin(a) * rad[k % N]; return [px, gh(Hh, px, pz) + 0.022, pz]; };
    B.tint([0.36, 0.42, 0.46]);
    const m: V3 = [x, gh(Hh, x, z) + 0.02, z];
    for (let k = 0; k < N; k++) B.tri('glas', m, P(k + 1), P(k), 0, 1, 0);
  };
  const grate = (x: number, z: number, yaw: number) => {
    const y = gh(Hh, x, z), cx = Math.cos(yaw), sz = -Math.sin(yaw);
    B.tint([0.1, 0.095, 0.09]);
    B.box('holz', x, y - 0.06, z, 0.95, 0.075, 0.55, yaw);
    B.tint([0.2, 0.19, 0.18]);
    for (let k = -3; k <= 3; k++) B.box('holz', x + cx * k * 0.12, y - 0.01, z + sz * k * 0.12, 0.035, 0.03, 0.5, yaw);
  };
  let grates = 0;
  for (const id of ['hafengasse', 'westgasse', 'oststrasse', 'kontorgasse', 'kaigasse', 'kaprampe', 'lagunenweg']) {
    const L = ANKER_LANES.find((l) => l.id === id);
    if (!L) continue;
    for (let i = 1; i < L.pts.length; i++) {
      const a = L.pts[i - 1], b = L.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, nx = -uz, nz = ux;
      const sd = i % 2 ? 1 : -1, off = L.hw - 0.3;
      const gx = a[0] + ux * len * 0.55 + nx * sd * off, gz = a[1] + uz * len * 0.55 + nz * sd * off;
      if (c.inLot(gx, gz) || !free(gx, gz, 1.0) || slopeAt(Hh, gx, gz) > 0.2) continue;
      grate(gx, gz, Math.atan2(nx, nz) + Math.PI / 2);
      puddle(gx - nx * sd * 0.8 + ux * 0.4, gz - nz * sd * 0.8 + uz * 0.4, 0.32 + r() * 0.22);
      taken.push([gx, gz, 1.2]);
      grates++;
    }
  }
  for (let i = 2; i < ANKER_QUAY.length; i += 2) {
    const a = ANKER_QUAY[i - 1], b = ANKER_QUAY[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
    let gx = a[0] + ux * l * 0.5 - uz * 3.2, gz = a[1] + uz * l * 0.5 + ux * 3.2;
    if (gh(Hh, gx, gz) < 0.9) { gx = a[0] + ux * l * 0.5 + uz * 3.2; gz = a[1] + uz * l * 0.5 - ux * 3.2; }
    if (gh(Hh, gx, gz) < 0.9 || c.inLot(gx, gz) || !free(gx, gz, 1.2) || wayGap(gx, gz) < -3) continue;
    grate(gx, gz, Math.atan2(ux, uz));
    puddle(gx + uz * 0.8, gz - ux * 0.8, 0.38 + r() * 0.25);
    taken.push([gx, gz, 1.2]);
    grates++;
  }
  // zwei flache Pfützen am Brunnenrand (nasses Pflaster), eine am Kap
  { const [fx, fz] = ANKER_SPOTS.brunnen, R = HARBOR.fountain.tier1 + 4.2; for (const a of [0.7, 3.9]) { const x = fx + Math.cos(a) * R, z = fz + Math.sin(a) * R; if (!c.inLot(x, z) && free(x, z, 1)) puddle(x, z, 0.5); } }
  // ---- zusätzliche Markisen an Fassaden um Markt, Kai und Ostplatz ----
  for (const [id, want] of [['markt', 3], ['kai', 4], ['ostplatz', 2]] as const) {
    const T = ANKER_TERRACES.find((t) => t.id === id);
    if (!T) continue;
    let cx = 0, cz = 0;
    for (const [x, z] of T.poly) { cx += x; cz += z; }
    cx /= T.poly.length; cz /= T.poly.length;
    for (let k = 0, m = 0; k < 80 && m < want; k++) {
      const e = Math.floor(r() * T.poly.length), p = T.poly[e], q2 = T.poly[(e + 1) % T.poly.length], t = 0.15 + r() * 0.7;
      const ex = p[0] + (q2[0] - p[0]) * t, ez = p[1] + (q2[1] - p[1]) * t, dx = cx - ex, dz = cz - ez, dl = Math.hypot(dx, dz) || 1;
      if (!c.inLot(ex - (dx / dl) * 0.9, ez - (dz / dl) * 0.9) || c.inLot(ex + (dx / dl) * 1.2, ez + (dz / dl) * 1.2)) continue;
      const mx = ex + (dx / dl) * 1.2, mz = ez + (dz / dl) * 1.2;
      if (!free(mx, mz, 2.4) || doors.some((o) => Math.hypot(o.x - mx, o.z - mz) < 2.2) || wayGap(mx, mz) < -1.5) continue;
      canopy(c2, ex + (dx / dl) * 0.05, ez + (dz / dl) * 0.05, dx / dl, dz / dl);
      taken.push([mx, mz, 2.0]);
      m++;
    }
  }
  void grates;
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

/**
 * 4.9.6e-Fix: Widerlager an der Stegwurzel – ein Bruchsteinblock vom Seegrund bis unter die Bohlen und Stufen vom Kai auf die Steghöhe. Vorher
 * lag der Steg 31 cm über dem Kaipflaster und dazwischen klaffte ein Luftspalt.
 */
function pierRoot(c: PropsCtx, ax: number, az: number, ux: number, uz: number, hw: number, y: number): void {
  const B = c.B, yaw = Math.atan2(-uz, ux), px = -uz, pz = ux;
  const P = (u: number, o: number): [number, number] => [ax + ux * u + px * o, az + uz * u + pz * o];
  const yk = gh(c.H, ax - ux * 2.6, az - uz * 2.6), d = y - yk, w = 2 * hw + 0.3;
  const block = (u0: number, u1: number, top: number, bot: number, walk: boolean) => {
    const m = P((u0 + u1) / 2, 0);
    B.box('stein', m[0], bot, m[1], u1 - u0, top - bot, w, yaw);
    if (walk) addAnkerFloor([P(u0, -w / 2), P(u1, -w / 2), P(u1, w / 2), P(u0, w / 2)], top);
  };
  B.tint(STONE);
  // Widerlager: vom Grund bis unter die Bohlen (Unterkante der Zangen y − 0,26)
  block(-0.2, 2.2, y - 0.27, -3, false);
  if (d > 0.08 && d < 1.2) {
    // Stufen je höchstens 18 cm auf 0,45 m Auftritt; die letzte liegt bündig mit den Bohlen
    const n = Math.max(1, Math.ceil(d / 0.18));
    for (let k = 0; k < n; k++) block(-0.45 * (n - k), -0.45 * (n - k - 1), yk + (d * (k + 1)) / n, yk - 0.4, true);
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
      if (p.id === 'haupt') B.tint(PLANK_TONES[(k * 5) % PLANK_TONES.length]); else B.tint([1, 1, 1], 0.9 + ((k * 5) % 4) * 0.05);
      B.quad('planke', P(u0, -hw, y), P(u0, hw, y), P(u1, hw, y), P(u1, -hw, y), 0, 1, 0, [0, u0 / 2.56, (2 * hw) / 4, u0 / 2.56, (2 * hw) / 4, u1 / 2.56, 0, u1 / 2.56]);
    }
    B.tint(WOOD_D);
    B.quad('holz', P(0, -hw, y - 0.22), P(0, hw, y - 0.22), P(len, hw, y - 0.22), P(len, -hw, y - 0.22), 0, -1, 0);
    for (const s of [-1, 1]) {
      B.quad('holz', P(0, s * hw, y - 0.26), P(len, s * hw, y - 0.26), P(len, s * hw, y + 0.02), P(0, s * hw, y + 0.02), px * s, 0, pz * s);
      const m = P(len / 2, s * (hw - 0.1), y - 0.08);
      B.box('holz', m[0], m[1], m[2], len, 0.12, 0.16, Math.atan2(-uz, ux));
    }
    B.quad('holz', P(len, -hw, y - 0.26), P(len, hw, y - 0.26), P(len, hw, y + 0.02), P(len, -hw, y + 0.02), ux, 0, uz);
    // 4.9.6e-1e: Pfähle mit Salzwasser-Patina (unten dunkel, feucht, veralgt)
    const np = Math.max(2, Math.round(len / 5.5));
    for (let k = 0; k <= np; k++) for (const s of [-1, 1]) {
      const q = P((k * len) / np, s * (hw + 0.08), 0), top = y + (hw > 2 ? 0.75 : 0.45);
      pile(B, q[0], q[2], top, 0.2, (k + s) & 1);
    }
    // 4.9.6e-1e: die alten zehn Poller zogen je eine Zufallszahl – weiter ziehen, damit alles danach (Markt, Kai, Lagune) unverändert bleibt
    if (p.id === 'haupt') { for (let k = 0; k < 10; k++) c.rnd(); pierWorks(c, out); }
    pierRoot(c, p.ax, p.az, ux, uz, hw, y);
  }
}

/**
 * 4.9.6e-1e – Hauptsteg als Black-Flag-Anleger (Rahmen `hauptFrame`: u ab der Wurzel, o seitlich, + = Ost). Laufbahn |o| < 2 m bleibt
 * frei, die letzten 14 m tragen nur Poller, Taurollen und niedrige Laternen. Alles Feste in `B` (je Material ein Netz je Kachel), Ausstattung
 * als Instanz-Orte. Ost: Hafenmeister- und Zollhaus auf einer Plattform (Pultdach, Luke mit Tresen, Pult, Anschlagbrett, Flagge, Kran,
 * Karren, Säcke). West, versetzt: Rum-Stegbar (Fass-Bohlen-Tresen, Hocker, Tisch, Krüge, Rumfässer, Sonnensegel, Schiffslaternen,
 * Netze über dem Seilgeländer). Dazu der Holzbogen an der Wurzel, Dalben, Leiter, Fracht am Rand, Salzwasser-Patina an allen Pfählen.
 */
function pierWorks(c: PropsCtx, out: PropsOut): void {
  const B = c.B, F = hauptFrame(), y = F.y, yawB = Math.atan2(-F.uz, F.ux), D = ANKER_PIER_1E;
  /** Punkt im Stegrahmen (Höhe absolut) */
  const P = (u: number, o: number, yy: number): V3 => { const [x, z] = F.at(u, o); return [x, yy, z]; };
  /** Quader im Stegrahmen: su entlang des Stegs, so quer, Unterkante yb */
  const bx = (mat: string, u: number, o: number, yb: number, su: number, sy: number, so: number, dyaw = 0, pitch = 0) => { const [x, z] = F.at(u, o); B.box(mat, x, yb, z, su, sy, so, yawB + dyaw, 0, pitch); };
  const putF = (kind: HarborAsset, u: number, o: number, yy: number, yaw: number, s = 1, o2: { sy?: number; pitch?: number; roll?: number } = {}) => { const [x, z] = F.at(u, o); put(c, kind, x, yy, z, yawB + yaw, s, o2); };
  const pierBlock = (u: number, o: number, r: number, low = 1.0) => { const [x, z] = F.at(u, o); out.pierBlockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r, low }); };
  const isleBox = (u: number, o: number, su: number, so: number, low?: number) => { const [x, z] = F.at(u, o); boxB(c, x, z, su, so, yawB, low); };
  const ao = (u: number, o: number, au: number, ao2: number) => { const [x, z] = F.at(u, o); out.ao.push([x, y, z, ao2, au, yawB]); };
  // ---- Plattformen: Bohlen, Stirnbretter, Randbalken, Pfähle bis in den Grund (mit Patina), Boden zum Laufen ----
  const platform = (q: { u0: number; u1: number; o0: number; o1: number }) => {
    const oa = Math.min(q.o0, q.o1), ob = Math.max(q.o0, q.o1), n = Math.ceil((q.u1 - q.u0) / 3.2);
    for (let k = 0; k < n; k++) {
      const u0 = q.u0 + ((q.u1 - q.u0) * k) / n, u1 = q.u0 + ((q.u1 - q.u0) * (k + 1)) / n;
      B.tint(PLANK_TONES[(k * 3 + Math.round(q.u0)) % PLANK_TONES.length]);
      B.quad('planke', P(u0, oa, y), P(u0, ob, y), P(u1, ob, y), P(u1, oa, y), 0, 1, 0, [oa / 4, u0 / 2.56, ob / 4, u0 / 2.56, ob / 4, u1 / 2.56, oa / 4, u1 / 2.56]);
    }
    B.tint(WOOD_D);
    B.quad('holz', P(q.u0, oa, y - 0.22), P(q.u1, oa, y - 0.22), P(q.u1, ob, y - 0.22), P(q.u0, ob, y - 0.22), 0, -1, 0);
    const out1 = q.o1 > 0 ? 1 : -1;
    // Stirnbretter an den drei Wasserkanten
    for (const [a, b2, nx] of [[P(q.u0, oa, 0), P(q.u0, ob, 0), -1], [P(q.u1, oa, 0), P(q.u1, ob, 0), 1]] as const) {
      B.quad('holz', [a[0], y - 0.26, a[2]], [b2[0], y - 0.26, b2[2]], [b2[0], y + 0.02, b2[2]], [a[0], y + 0.02, a[2]], F.ux * nx, 0, F.uz * nx);
    }
    { const a = P(q.u0, q.o1, 0), b2 = P(q.u1, q.o1, 0); B.quad('holz', [a[0], y - 0.26, a[2]], [b2[0], y - 0.26, b2[2]], [b2[0], y + 0.02, b2[2]], [a[0], y + 0.02, a[2]], -F.uz * out1, 0, F.ux * out1); }
    // Pfähle: Raster ~3,6 m, Kopf 0,1 m unter den Bohlen (die Randpfähle tragen das Seilgeländer)
    const nu = Math.max(2, Math.round((q.u1 - q.u0) / 3.6)), no = Math.max(1, Math.round((ob - oa) / 3.6));
    for (let i = 0; i <= nu; i++) for (let j = 1; j <= no; j++) {
      const u = q.u0 + ((q.u1 - q.u0) * i) / nu, o = q.o0 + ((q.o1 - q.o0) * j) / no, [x, z] = F.at(u, o);
      pile(B, x, z, j === no ? y + 1.05 : y - 0.1, 0.19, (i + j) & 1);
    }
    addAnkerFloor([F.at(q.u0, oa), F.at(q.u1, oa), F.at(q.u1, ob), F.at(q.u0, ob)], y);
    // Seilgeländer an der Außenkante und den beiden Stirnseiten (zum Steg hin offen): zwei Taue, niedrige Sperre (überspringbar)
    const rope = (ua: number, oa2: number, ub: number, ob2: number) => {
      const a = P(ua, oa2, 0), b2 = P(ub, ob2, 0), len = Math.hypot(b2[0] - a[0], b2[2] - a[2]), yaw = Math.atan2(-(b2[2] - a[2]), b2[0] - a[0]);
      B.tint([0.55, 0.47, 0.34]);
      for (const h of [0.55, 0.98]) {
        const n2 = Math.max(2, Math.round(len / 1.8));
        for (let k = 0; k < n2; k++) {
          const t0 = k / n2, t1 = (k + 1) / n2, m = (t0 + t1) / 2, sag = 0.07;
          B.box('holz', a[0] + (b2[0] - a[0]) * m, y + h - sag, a[2] + (b2[2] - a[2]) * m, len / n2 + 0.02, 0.035, 0.035, yaw);
        }
      }
      const n3 = Math.max(1, Math.round(len / 1.9));
      B.tint(WOOD_D, 0.9);
      for (let k = 1; k < n3; k++) { const t = k / n3; B.box('holz', a[0] + (b2[0] - a[0]) * t, y, a[2] + (b2[2] - a[2]) * t, 0.1, 1.05, 0.1, yaw); }
      const cx = (a[0] + b2[0]) / 2, cz = (a[2] + b2[2]) / 2;
      const bl: Blocker = { x: c.sink.ox + cx, z: c.sink.oz + cz, r: len / 2 + 0.2, hw: len / 2, hd: 0.12, yaw, low: 1.05 };
      c.sink.blockers.push(bl);
    };
    const ins = 0.12 * out1;
    rope(q.u0 + 0.12, q.o1 - ins, q.u1 - 0.12, q.o1 - ins);
    rope(q.u0 + 0.12, q.o0 + out1 * 1.1, q.u0 + 0.12, q.o1 - ins);
    rope(q.u1 - 0.12, q.o0 + out1 * 1.1, q.u1 - 0.12, q.o1 - ins);
  };
  platform(D.zoll);
  platform(D.bar);
  // ---- Hafenmeister- und Zollhaus (Ost, landwärts): offener Holzstand mit Pultdach, Luke über dem Tresen zum Steg ----
  {
    const u0 = 6.4, u1 = 11.6, oF = 4.3, oB = 8.05, hF = 3.25, hB = 2.6, t = 0.12, um = (u0 + u1) / 2;
    const top = (o: number) => hF + ((o - oF) / (oB - oF)) * (hB - hF);
    B.tint(WOOD, 0.95);
    // Rückwand (zum Wasser), Seitenwände mit Giebeldreieck, Tür in der landwärtigen Seite
    bx('holz', um, oB, y, u1 - u0, hB, t);
    for (const u of [u0, u1]) {
      const door = u === u0;
      if (door) { bx('holz', u, (oF + 5.1) / 2, y, t, hF - 0.25, 5.1 - oF); bx('holz', u, (6.25 + oB) / 2, y, t, hB, oB - 6.25); bx('holz', u, (5.1 + 6.25) / 2, y + 2.25, t, top(5.7) - 2.25, 1.15); }
      else bx('holz', u, (oF + oB) / 2, y, t, hB, oB - oF);
      const a = P(u, oF, y + hB), b2 = P(u, oB, y + hB), cc = P(u, oF, y + hF);
      for (const sg of [-1, 1]) B.tri('holz', a, b2, cc, F.ux * sg, 0, F.uz * sg);
    }
    // Front: Brüstung mit Tresenbrett, Luke (aufgestellte Klappe auf zwei Stützen), Wandstücke daneben und darüber
    B.tint(WOOD_D, 1.05);
    bx('holz', um, oF, y, u1 - u0, 1.05, t);
    bx('holz', um, oF - 0.1, y + 1.05, u1 - u0 + 0.1, 0.06, 0.62);
    B.tint(WOOD, 0.95);
    for (const u of [u0 + 0.4, u1 - 0.4]) bx('holz', u, oF, y + 1.11, 0.8, hF - 1.11, t);
    bx('holz', um, oF, y + 2.35, u1 - u0, hF - 2.35, t);
    B.tint(WOOD_D, 0.9);
    bx('holz', um, oF - 0.55, y + 2.3, u1 - u0 - 1.7, 0.05, 1.1, 0, -0.35);
    for (const u of [u0 + 1.0, u1 - 1.0]) bx('holz', u, oF - 0.98, y + 1.11, 0.05, 1.2, 0.05);
    // Pultdach (Bretter, Überstand 0,35 m), Traufbrett, Decke für die Kamera
    B.tint([0.36, 0.25, 0.17]);
    const r0 = P(u0 - 0.35, oF - 0.55, y + hF + 0.12 + 0.08), r1 = P(u1 + 0.35, oF - 0.55, y + hF + 0.12 + 0.08), r2 = P(u1 + 0.35, oB + 0.35, y + hB + 0.02 - 0.05), r3 = P(u0 - 0.35, oB + 0.35, y + hB + 0.02 - 0.05);
    B.quad('holz', r0, r1, r2, r3, 0, 1, 0);
    B.quad('holz', [r0[0], r0[1] - 0.08, r0[2]], [r3[0], r3[1] - 0.08, r3[2]], [r2[0], r2[1] - 0.08, r2[2]], [r1[0], r1[1] - 0.08, r1[2]], 0, -1, 0);
    for (let k = 0; k <= 8; k++) { const u = u0 - 0.3 + ((u1 - u0 + 0.6) * k) / 8; B.tint([0.3, 0.21, 0.14], 0.9 + (k % 3) * 0.06); bx('holz', u, (oF + oB) / 2 - 0.1, y + (hF + hB) / 2 + 0.14, 0.05, 0.04, oB - oF + 0.8, 0, 0); }
    c.sink.ceilings.push({ poly: [F.at(u0, oF), F.at(u1, oF), F.at(u1, oB), F.at(u0, oB)], y0: y + hB - 0.05, y1: y + hF + 0.6 });
    // Wände als Hindernisse (Tür frei), Brüstung überspringbar
    isleBox(um, oB, u1 - u0, 0.2);
    isleBox(u1, (oF + oB) / 2, 0.2, oB - oF);
    isleBox(u0, (oF + 5.1) / 2, 0.2, 5.1 - oF);
    isleBox(u0, (6.25 + oB) / 2, 0.2, oB - 6.25);
    isleBox(um, oF, u1 - u0, 0.2, 1.1);
    // Innen: Schreibpult, Truhe, Kerzen; außen Laterne unter dem Traufbrett, Anschlagbrett, Flaggenmast mit Banner und wehender Flagge
    putF('lesepult', um + 0.9, oB - 0.85, y, Math.PI / 2, 0.95);
    isleBox(um + 0.9, oB - 0.85, 0.8, 1.1);
    putF('eisentruhe', u1 - 0.75, oB - 0.6, y, 0, 0.9);
    putF('kerzen', um + 0.6, oF - 0.15, y + 1.11, 0.4, 0.5);
    putF('krug', um - 1.3, oF - 0.2, y + 1.11, 1.1, 1.2);
    // 5.0b: Ausstattung des Hafenmeisters (Holz-Batch mit Farbe je Eckpunkt: keine neue Textur, kein neues Material, < 0,2 MB). Das Schild
    // „HAFENMEISTER“ hängt unter der Traufe über Kopfhöhe, Register, Seekarten-Rollen und Messing-Kompass liegen flach auf dem Tresen (alles
    // unter 0,35 m Höhe oder über 1,6 m: die Kollisions-Parität der eingefrorenen Stadt bleibt unberührt).
    {
      const sy0 = y + hF + 0.26, sh = 0.46, so = oF - 0.42, sw = 3.0;
      B.tint(WOOD_D, 0.7);
      bx('holz', um, so, sy0, sw, sh, 0.05);
      B.tint([0.62, 0.47, 0.22]);
      for (const yy of [sy0 - 0.025, sy0 + sh - 0.005]) bx('holz', um, so - 0.01, yy, sw + 0.08, 0.03, 0.06);
      for (const du of [-sw / 2 - 0.025, sw / 2 + 0.025]) bx('holz', um + du, so - 0.01, sy0 - 0.025, 0.03, sh + 0.05, 0.06);
      B.tint(WOOD_D, 0.8);
      for (const du of [-1.1, 1.1]) bx('holz', um + du, so + 0.06, y + hF + 0.1, 0.06, 0.18, 0.06);
      // Strichschrift im 2 × 4-Raster (x nach rechts, y nach oben, je Strich x0 y0 x1 y1), gelesen vom Steg aus (Blick nach +o: rechts = −u)
      const FONT: Record<string, readonly number[]> = {
        H: [0, 0, 0, 4, 2, 0, 2, 4, 0, 2, 2, 2], A: [0, 0, 0, 4, 2, 0, 2, 4, 0, 4, 2, 4, 0, 2, 2, 2], F: [0, 0, 0, 4, 0, 4, 2, 4, 0, 2, 1.6, 2],
        E: [0, 0, 0, 4, 0, 4, 2, 4, 0, 2, 1.6, 2, 0, 0, 2, 0], N: [0, 0, 0, 4, 2, 0, 2, 4, 0, 4, 2, 0], M: [0, 0, 0, 4, 2, 0, 2, 4, 0, 4, 1, 2, 1, 2, 2, 4],
        I: [1, 0, 1, 4, 0.4, 0, 1.6, 0, 0.4, 4, 1.6, 4], S: [0, 4, 2, 4, 0, 2, 0, 4, 0, 2, 2, 2, 2, 0, 2, 2, 0, 0, 2, 0], T: [0, 4, 2, 4, 1, 0, 1, 4],
        R: [0, 0, 0, 4, 0, 4, 2, 4, 2, 2, 2, 4, 0, 2, 2, 2, 0.8, 2, 2, 0],
      };
      const text = 'HAFENMEISTER', unit = 0.078, lw = 0.042, fo = so - 0.029, total = text.length * 3 - 1;
      const uL = um + (total * unit) / 2, yb = sy0 + (sh - 4 * unit) / 2, nx = F.uz, nz = -F.ux;
      B.tint([0.88, 0.7, 0.34]);
      for (let i = 0; i < text.length; i++) {
        const seg = FONT[text[i]], h0 = i * 3;
        for (let k = 0; k < seg.length; k += 4) {
          const ua = uL - (h0 + seg[k]) * unit, ya = yb + seg[k + 1] * unit, ub = uL - (h0 + seg[k + 2]) * unit, yb2 = yb + seg[k + 3] * unit;
          const du = ub - ua, dy = yb2 - ya, L = Math.hypot(du, dy) || 1, pu = (-dy / L) * lw / 2, py = (du / L) * lw / 2, eu = (du / L) * lw / 2, ey = (dy / L) * lw / 2;
          B.quad('holz', P(ua - eu - pu, fo, ya - ey - py), P(ub + eu - pu, fo, yb2 + ey - py), P(ub + eu + pu, fo, yb2 + ey + py), P(ua - eu + pu, fo, ya - ey + py), nx, 0, nz);
        }
      }
      // Tresen: offenes Register vor dem Hafenmeister, zwei geschlossene Bände, Messing-Kompass, drei Seekarten-Rollen
      const ct = y + 1.11;
      B.tint([0.36, 0.2, 0.12]); bx('holz', 8.55, 4.0, ct, 0.46, 0.012, 0.32, 0.05);
      B.tint([0.9, 0.84, 0.7]); bx('holz', 8.55, 4.0, ct + 0.012, 0.44, 0.018, 0.3, 0.05);
      B.tint([0.3, 0.2, 0.13]); bx('holz', 8.55, 4.0, ct + 0.03, 0.012, 0.004, 0.28, 0.05);
      B.tint([0.42, 0.12, 0.1]); bx('holz', 9.12, 4.02, ct, 0.32, 0.07, 0.24, 0.14);
      B.tint([0.16, 0.26, 0.18]); bx('holz', 9.14, 4.03, ct + 0.07, 0.28, 0.06, 0.21, -0.1);
      const [kx, kz] = F.at(10.3, 4.02);
      B.tint([0.78, 0.6, 0.28]); B.column('holz', kx, ct, kz, 0.09, 0.085, 0.035, 12, true);
      B.tint([0.93, 0.89, 0.78]); B.column('holz', kx, ct + 0.035, kz, 0.07, 0.07, 0.003, 12, true);
      B.tint([0.6, 0.1, 0.08]); bx('holz', 10.3, 4.02, ct + 0.039, 0.012, 0.004, 0.11, 0.6);
      B.tint([0.86, 0.79, 0.62]);
      for (const [u, o, yy] of [[7.42, 3.88, 0], [7.42, 3.96, 0], [7.4, 3.92, 0.062]] as const) bx('holz', u, o, ct + yy, 0.38, 0.065, 0.065);
    }
    const [lx, lz] = F.at(um, oF - 0.75);
    B.tint(WOOD_D, 0.6); B.box('holz', lx, y + 2.72, lz, 0.03, 0.5, 0.03);
    pierLamp(c, lx, y + 2.3, lz, y);
    putF('anschlagbrett', 13.6, 7.75, y, Math.PI, 0.9);
    isleBox(13.6, 7.75, 2.4, 0.5);
    {
      const [fx, fz] = F.at(12.6, 4.0);
      B.tint(WOOD_D);
      B.column('holz', fx, y - 0.05, fz, 0.09, 0.06, 6.4, 7, true);
      c.sink.blockers.push({ x: c.sink.ox + fx, z: c.sink.oz + fz, r: 0.18 });
      (c.sink.flags ??= []).push([fx, y + 6.25, fz, yawB + Math.PI / 2 + 0.5]);
      bx('holz', 12.6, 4.0, y + 4.05, 0.06, 0.06, 1.3);
      putF('banner', 12.6, 4.55, y + 1.2, Math.PI / 2, 0.95);
    }
    // Karren (geparkt) und Getreidesäcke neben dem Kran
    putF('karren', 15.2, 5.35, y, Math.PI / 2 + 0.06, 0.92);
    isleBox(15.2, 5.35, 3.9, 1.7, 1.0);
    ao(15.2, 5.35, 1.8, 0.8);
    for (const [u, o, s, yw] of [[17.0, 6.9, 0.75, 0.2], [17.8, 7.3, 0.7, 1.4], [17.35, 7.1, 0.62, 0.8]] as const) putF('getreidesaecke', u, o, y + (s < 0.65 ? 0.38 : 0), yw, s);
    isleBox(17.4, 7.1, 1.7, 1.2, 1.0);
    // Lade-Schwenkkran an der Außenecke: Fuß, Mast, Ausleger über das Wasser, Strebe, Winde, Seil mit Netzlast
    {
      const ku = 18.6, ko = 7.85, [kx, kz] = F.at(ku, ko), sw = -0.65, dx = Math.sin(yawB + Math.PI / 2 + sw), dz = Math.cos(yawB + Math.PI / 2 + sw);
      B.tint(WOOD_D, 0.95);
      bx('holz', ku, ko, y, 0.9, 0.3, 0.9);
      B.box('holz', kx, y + 0.3, kz, 0.3, 4.6, 0.3, yawB);
      B.box('holz', kx + dx * 1.7, y + 4.55, kz + dz * 1.7, 0.22, 0.24, 3.8, yawB + sw + Math.PI / 2);
      B.box('holz', kx + dx * 0.95, y + 3.3, kz + dz * 0.95, 0.12, 0.14, 2.2, yawB + sw + Math.PI / 2, 0, -0.62);
      B.tint(WOOD);
      B.box('holz', kx - dx * 0.35, y + 0.9, kz - dz * 0.35, 0.8, 0.55, 0.42, yawB + sw + Math.PI / 2);
      B.tint([0.2, 0.18, 0.15]);
      B.box('holz', kx + dx * 3.4, y + 1.75, kz + dz * 3.4, 0.04, 2.85, 0.04);
      put(c, 'kiste', kx + dx * 3.4, y + 0.95, kz + dz * 3.4, yawB + 0.4, 0.85);
      c.sink.blockers.push({ x: c.sink.ox + kx, z: c.sink.oz + kz, r: 0.6 });
    }
  }
  // ---- Rum-Stegbar (West, versetzt): Fass-Bohlen-Tresen, Hocker, runder Tisch, Rumfässer, Sonnensegel, Schiffslaternen, Netze ----
  {
    const oc = -6.6, ua = 18.6, ub = 24.4;
    for (let k = 0; k < 4; k++) { const u = ua + 0.45 + ((ub - ua - 0.9) * k) / 3; putF('fass', u, oc, y, k * 1.3, 1.08); }
    B.tint(WOOD, 1.05);
    bx('planke', (ua + ub) / 2, oc, y + 1.08, ub - ua + 0.3, 0.08, 1.0);
    B.tint(WOOD_D);
    bx('holz', (ua + ub) / 2, oc + 0.48, y + 1.02, ub - ua + 0.3, 0.06, 0.06);
    isleBox((ua + ub) / 2, oc, ub - ua + 0.3, 1.0, 1.15);
    ao((ua + ub) / 2, oc, 3.2, 0.7);
    for (let k = 0; k < 4; k++) putF('krug', ua + 0.7 + k * 1.45, oc + 0.15 - (k % 2) * 0.25, y + 1.16, k * 1.7, 1.25);
    putF('kerzen', ub - 0.3, oc - 0.2, y + 1.16, 0.3, 0.45);
    // Rum-Regal hinter dem Tresen: liegende Fässer auf einem Bock
    B.tint(WOOD_D, 0.9);
    bx('holz', (ua + ub) / 2, -8.0, y, ub - ua - 0.8, 0.55, 0.6);
    for (let k = 0; k < 5; k++) putF('fass', ua + 0.9 + k * 1.05, -8.0, y + 0.95, 0, 0.62, { pitch: Math.PI / 2 });
    isleBox((ua + ub) / 2, -8.0, ub - ua - 0.6, 0.7, 1.4);
    // Hocker vor dem Tresen (Seite zum Steg)
    for (const u of [19.6, 21.5, 23.4]) putF('hocker', u, -5.45, y, u, 0.86);
    // runder Tisch mit zwei Hockern und Krügen
    putF('tisch', 26.0, -4.7, y, 0.4, 0.82);
    { const [tx, tz] = F.at(26.0, -4.7); round(c, tx, tz, 0.7, 0.8); }
    for (const a of [0.6, 3.4]) putF('hocker', 26.0 + Math.cos(a) * 1.05, -4.7 + Math.sin(a) * 1.05, y, a, 0.74);
    putF('krug', 25.85, -4.6, y + 0.63, 0.7, 1.2);
    putF('krug', 26.2, -4.85, y + 0.63, 2.1, 1.2);
    // Rumfässer (gestapelt) und Kisten an der landwärtigen Ecke
    for (const [u, o, yy, s] of [[16.4, -7.6, 0, 1.0], [17.35, -7.7, 0, 0.95], [16.85, -7.65, 0.88, 0.9], [16.3, -6.65, 0, 0.9]] as const) putF('fass', u, o, y + yy, u * 2, s);
    isleBox(16.9, -7.4, 2.0, 1.6, 1.0);
    putF('kiste', 16.35, -4.6, y, 0.3, 0.95);
    putF('kiste', 16.4, -4.55, y + 0.85, 0.9, 0.75);
    isleBox(16.35, -4.6, 1.0, 1.0, 0.95);
    // Sonnensegel: vier Masten, Ecken landseitig höher, Schiffslaternen an den Stegmasten
    const cor: [number, number, number][] = [];
    for (const [u, o, h] of [[18.2, -3.5, 3.55], [27.0, -3.5, 3.45], [27.0, -8.0, 2.95], [18.2, -8.0, 3.05]] as const) {
      const [x, z] = F.at(u, o);
      B.tint(WOOD_D);
      B.column('holz', x, y - 0.05, z, 0.085, 0.07, h + 0.25, 7, true);
      c.sink.blockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r: 0.14 });
      cor.push([x, y + h, z]);
    }
    (c.sink.sails ??= []).push(cor);
    for (const u of [18.2, 27.0]) { const [x, z] = F.at(u, -3.62); pierLamp(c, x, y + 2.05, z, y); B.tint(WOOD_D, 0.6); B.box('holz', x, y + 2.47, z, 0.05, 0.05, 0.05); }
    // Fischernetze über dem Seilgeländer (Außenkante): Maschen aus dünnen Tauen, durchhängend, mit Korkschwimmern
    for (const [ua2, ub2] of [[19.0, 22.6], [23.6, 26.2]] as const) {
      const oe = D.bar.o1 + 0.12, n = Math.round((ub2 - ua2) / 0.24);
      B.tint([0.3, 0.27, 0.2]);
      for (let k = 0; k <= n; k++) {
        const u = ua2 + ((ub2 - ua2) * k) / n, hang = 0.55 + 0.25 * Math.sin((k / n) * Math.PI);
        bx('holz', u, oe - 0.05, y + 0.98 - hang, 0.012, hang, 0.012, 0, 0.12);
        bx('holz', u, oe + 0.16, y + 1.0 - hang * 0.9, 0.012, hang * 0.85, 0.012, 0, -0.2);
      }
      for (const v of [0.18, 0.4, 0.62]) bx('holz', (ua2 + ub2) / 2, oe - 0.06 + v * 0.1, y + 1.0 - v, ub2 - ua2, 0.012, 0.012);
      B.tint([0.62, 0.48, 0.28]);
      for (let k = 0; k < 5; k++) bx('holz', ua2 + 0.35 + k * ((ub2 - ua2 - 0.7) / 4), oe + 0.05, y + 0.38 + (k % 2) * 0.12, 0.12, 0.08, 0.08);
    }
  }
  // ---- Holzbogen am Übergang zum Kai: 5,1 m lichte Breite, 5,0 m lichte Höhe, Hängeschild, Hängelaternen, Wimpel ----
  {
    const u = D.arch, oP = F.hw - 0.22, hP = 6.1, lint = y + 5.55;
    B.tint(WOOD_D, 1.05);
    for (const s of [-1, 1]) {
      bx('holz', u, s * oP, y - 0.05, 0.38, hP, 0.38);
      bx('holz', u, s * oP, y - 0.05, 0.56, 0.5, 0.56);
      pierBlock(u, s * oP, 0.36, 9);
      // Kopfbänder (über 4,8 m: die lichte Höhe bleibt)
      bx('holz', u, s * (oP - 0.45), lint - 0.62, 0.16, 0.16, 1.1, 0, 0);
    }
    bx('holz', u, 0, lint, 0.46, 0.4, 2 * oP + 1.3);
    bx('holz', u, 0, lint + 0.55, 0.3, 0.22, 2 * oP + 0.9);
    B.tint(WOOD, 0.9);
    for (const s of [-1, 1]) bx('holz', u, s * (oP - 0.62), lint + 0.4, 0.22, 0.15, 0.22);
    // Hängeschild: Ketten, schwarzes Brett mit Goldrand, Anker davor (Unterkante 5,0 m über dem Steg)
    const sy0 = y + 5.0, sh = 0.62, sw = 2.5;
    B.tint([0.15, 0.14, 0.13]);
    for (const s of [-1, 1]) bx('holz', u, s * (sw / 2 - 0.2), sy0 + sh, 0.025, lint - sy0 - sh, 0.025);
    B.tint([0.1, 0.09, 0.09]);
    bx('holz', u, 0, sy0, 0.08, sh, sw);
    B.tint([0.72, 0.56, 0.2]);
    for (const yy of [sy0 - 0.03, sy0 + sh - 0.03]) bx('holz', u, 0, yy, 0.11, 0.06, sw + 0.06);
    for (const s of [-1, 1]) bx('holz', u, s * (sw / 2), sy0, 0.11, sh, 0.06);
    for (const s of [-1, 1]) putF('anker', u + s * 0.07, 0, sy0 + 0.06, s > 0 ? 0 : Math.PI, 0.18);
    // Hängelaternen an den Auslegern außen
    for (const s of [-1, 1]) {
      bx('holz', u, s * (oP + 0.45), lint - 0.1, 0.1, 0.1, 0.8);
      const [x, z] = F.at(u, s * (oP + 0.75));
      B.tint(WOOD_D, 0.6); B.box('holz', x, y + 4.55, z, 0.03, lint - 0.1 - y - 4.55, 0.03);
      pierLamp(c, x, y + 4.1, z, y);
    }
    // Wimpel: über den Bogen (landwärts versetzt) und zu den Zollhaus- und Segelmasten
    const top = (o: number): [number, number, number] => [...P(u - 0.35, o, lint + 0.75)] as [number, number, number];
    (c.sink.pennants ??= []).push([top(-oP - 0.3), top(oP + 0.3)]);
    c.sink.pennants.push([top(oP + 0.3), [...P(12.6, 4.0, y + 5.8)] as [number, number, number]]);
    c.sink.pennants.push([top(-oP - 0.3), [...P(18.2, -3.5, y + 3.5)] as [number, number, number]]);
  }
  // ---- Dalben mit Vertäuung, Leiter ins Wasser ----
  for (const [u, o] of D.dolphins) {
    const [x, z] = F.at(u, o);
    // Bündel: ein hoher Mittelpfahl, vier etwas kürzere im Kranz
    pile(B, x, z, y + 1.25, 0.17, 0);
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; pile(B, x + Math.cos(a) * 0.34, z + Math.sin(a) * 0.34, y + 0.65 + (k % 2) * 0.15, 0.16, (k + 1) & 1); }
    B.tint([0.42, 0.35, 0.24]);
    for (const h of [y + 0.15, y + 0.65]) B.column('holz', x, h, z, 0.58, 0.58, 0.12, 10, false);
    // Tau zum nächsten Poller auf dem Steg (durchhängend)
    const [px, pz] = F.at(u + (o < 0 ? 1.4 : -1.2), Math.sign(o) * (F.hw - 0.4)), dxp = px - x, dzp = pz - z, len = Math.hypot(dxp, dzp), yaw = Math.atan2(-dzp, dxp);
    B.tint([0.55, 0.47, 0.34]);
    for (let k = 0; k < 4; k++) { const t = (k + 0.5) / 4; B.box('holz', x + dxp * t, y + 0.55 - Math.sin(t * Math.PI) * 0.35 + t * 0.2, z + dzp * t, len / 4 + 0.03, 0.04, 0.04, yaw); }
  }
  {
    const u = D.ladder, o = -(F.hw + 0.12);
    B.tint(WOOD_D, 0.95);
    for (const du of [-0.3, 0.3]) { const [x, z] = F.at(u + du, o); B.box('holz', x, -1.5, z, 0.07, y + 1.5 + 0.9, 0.07, yawB); B.tint(PATINA); B.box('holz', x, -1.5, z, 0.075, 1.5 + PATINA_TOP, 0.075, yawB); B.tint(WOOD_D, 0.95); }
    for (let h = -1.2; h < y; h += 0.3) { B.tint(h < PATINA_TOP ? PATINA : WOOD_D, h < PATINA_TOP ? 1 : 0.9); bx('holz', u, o, h, 0.6, 0.05, 0.06); }
  }
  // ---- Fracht an den Stegrändern (|o| ≥ 2,05: die Laufbahn bleibt frei), Poller mit Taurollen; die Spitze trägt nur Niedriges ----
  const tip = F.len - D.tipFree, H2 = F.hw - 0.5;
  const pollers: [number, number][] = [[30.6, 1], [42.5, 1], [42.5, -1], [54.5, 1], [54.5, -1], [36.6, -1], [61.0, 1], [61.0, -1]];
  for (const [u, s] of pollers) {
    putF('poller', u, s * (F.hw - 0.42), y, u, 0.5);
    pierBlock(u, s * (F.hw - 0.42), 0.34, 0.9);
    // aufgerollte Tauschlinge daneben
    const [x, z] = F.at(u + 0.75, s * (F.hw - 0.45));
    B.tint([0.6, 0.51, 0.36]);
    for (let k = 0; k < 4; k++) B.column('holz', x, y + k * 0.055, z, 0.3 - k * 0.025, 0.3 - k * 0.025, 0.05, 10, true);
    // 4.9.6e-Fix: die Taurolle (22 cm) trägt einen eigenen Kollider wie der Poller – sonst stand die Figur mitten in den Ringen
    pierBlock(u + 0.75, s * (F.hw - 0.45), 0.3, 0.9);
  }
  const cargo: [number, number, HarborAsset, number, number][] = [
    [32.6, 1, 'getreidesaecke', 0.7, 0.1], [34.6, 1, 'fass', 0.95, 0], [35.5, 1, 'fass', 0.9, 0], [37.6, 1, 'kiste', 0.92, 0.1], [38.5, 1, 'kiste', 0.85, 0.4],
    [46.0, 1, 'kiste', 0.95, 0.2], [48.4, 1, 'getreidesaecke', 0.7, 1.4], [50.6, 1, 'fass', 0.95, 0],
    [34.0, -1, 'kiste', 0.9, 0.3], [39.4, -1, 'fass', 0.95, 0], [40.3, -1, 'fass', 0.88, 0], [45.2, -1, 'getreidesaecke', 0.7, 0.3], [47.6, -1, 'kiste', 0.95, 0.6], [48.5, -1, 'kiste', 0.8, 0.1], [51.8, -1, 'fass', 0.95, 0],
  ];
  for (const [u, s, kind, sc, yw] of cargo) {
    const o = s * H2;
    putF(kind, u, o, y, yw + (kind === 'getreidesaecke' ? Math.PI / 2 : 0), sc);
    pierBlock(u, o, kind === 'getreidesaecke' ? 0.62 : 0.48 * sc, 1.0);
    ao(u, o, 0.55, 0.5);
  }
  putF('kiste', 37.65, H2, y + 0.83, 0.6, 0.72);
  putF('kiste', 46.05, H2, y + 0.87, 0.9, 0.75);
  // niedrige Laternen an der Spitze (Pfosten 1,1 m) und Stegmitte
  for (const [u, s] of [[F.len - 1.2, 1], [F.len - 1.2, -1], [44.5, -1]] as const) {
    const [x, z] = F.at(u, s * (F.hw - 0.2));
    pierLamp(c, x, y + (u > tip ? 1.1 : 2.6), z, y, true);
    pierBlock(u, s * (F.hw - 0.2), 0.16, 2);
  }
}

/** 4.9.6e-1e: liegt (x, z) im Bereich der Steg-Bauten (Bogen, Plattformen, Dalben, Boot)? */
function inPierWorks(x: number, z: number): boolean {
  const F = hauptFrame(), dx = x - F.at(0, 0)[0], dz = z - F.at(0, 0)[1], u = dx * F.ux + dz * F.uz, o = -dx * F.uz + dz * F.ux;
  return u > -3 && u < 35 && Math.abs(o) < 11;
}

/** 4.9.6e-1e: Salzwasser-Patina – die unteren 0,7 m über dem Wasser (und alles darunter) dunkel, feucht und grün veralgt */
const PATINA: RGB = [0.12, 0.2, 0.11], PATINA_TOP = 0.72, PILE_WOOD: RGB = [0.4, 0.3, 0.21];
/** verwitterte Bohlen: leicht wechselnde Töne (grau ausgeblichen, warm, dunkler) */
const PLANK_TONES: RGB[] = [[0.95, 0.95, 0.95], [0.86, 0.88, 0.9], [1.0, 0.95, 0.88], [0.9, 0.9, 0.9], [0.8, 0.8, 0.8], [0.97, 0.93, 0.86]];
/** Pfahl bis in den Grund: Patina-Abschnitt bis 0,72 m über dem Wasser, darüber Holz */
function pile(B: Batch, x: number, z: number, top: number, r: number, alt: number): void {
  B.tint(PATINA, 0.9 + alt * 0.12);
  B.column('holz', x, -3.4, z, r, r * 0.96, 3.4 + PATINA_TOP, 7, false);
  // feuchter Übergang (dunkler Spritzwasser-Saum), darüber ausgeblichenes Holz
  B.tint([0.2, 0.17, 0.12], 1);
  B.column('holz', x, PATINA_TOP, z, r * 0.96, r * 0.95, 0.14, 7, false);
  B.tint(PILE_WOOD, 0.85 + alt * 0.12);
  B.column('holz', x, PATINA_TOP + 0.14, z, r * 0.95, r * 0.88, top - PATINA_TOP - 0.14, 7, true);
}

/** 4.9.6e-1e: Steglaterne – Gehäuse wie `lanternAt`, Bodenlicht klein (2 m) auf den Bohlen statt auf dem Wasser; `post`: Pfosten ab dem Steg */
function pierLamp(c: PropsCtx, x: number, y: number, z: number, floor: number, post = false): void {
  const B = c.B;
  B.tint(WOOD_D, 0.6);
  if (post) B.box('holz', x, floor - 0.05, z, 0.12, y - floor + 0.05, 0.12);
  B.box('holz', x, y, z, 0.3, 0.05, 0.3);
  B.box('holz', x, y + 0.4, z, 0.32, 0.06, 0.32);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.box('holz', x + dx * 0.12, y + 0.05, z + dz * 0.12, 0.03, 0.36, 0.03);
  c.G.tint(WARM);
  c.G.box('licht', x, y + 0.08, z, 0.16, 0.26, 0.16);
  c.sink.glows.push({ kind: 'lamp', x, y: y + 0.22, z, ground: floor, size: 0.3, pool: 2.0 });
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
  // 4.9.6e-Fix: zwei Kästen nach der sichtbaren Grundfläche (Ankerstock quer, Kiste dahinter) statt eines Kastens, der seitlich 1 m ins Leere ragte
  boxAt(c, x + 4.5, z - 1.0, 0.6, 0.1, -0.75, 2.6, 0.6, 1.2);
  boxAt(c, x + 4.5, z - 1.0, 0.6, -0.1, 0.25, 1.4, 1.4, 1.2);
}

/** Schmugglerhöhle: überlappende Felsbögen über dem Pfad (Seitenfelsen + Deckfelsen), innen Laterne, Kisten und Fässer */
function cave(c: PropsCtx): void {
  const B = c.B;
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
      c.sink.blockers.push({ x: c.sink.ox + sx, z: c.sink.oz + sz, r: 1.3 * sc, camTop: g + 6, camR: 1.6 * sc });
    }
    const st = 2.75 + r() * 0.3;
    put(c, 'fels', x + nx * (r() - 0.5) * 0.8, g + 3.55, z + nz * (r() - 0.5) * 0.8, r() * 6.28, st, { sy: st * 0.52, roll: (r() - 0.5) * 0.2 });
    // zweite Lage: Flankenfelsen außen und ein Deckfels dazwischen (überlappend, kein Himmel zwischen den Bögen)
    for (const s of [-1, 1]) {
      const sc = 2.2 + r() * 0.6, off = 7.4 + r() * 1.4, sx = x + nx * s * off + (tx / tl) * 1.6, sz = z + nz * s * off + (tz / tl) * 1.6;
      put(c, 'fels', sx, Math.min(g, gh(c.H, sx, sz)) - 1.6, sz, r() * 6.28, sc, { sy: sc * (0.8 + r() * 0.3) });
      c.sink.blockers.push({ x: c.sink.ox + sx, z: c.sink.oz + sz, r: 1.25 * sc, camR: 1.55 * sc });
      const s2 = 2.3 + r() * 0.4;
      put(c, 'fels', x + nx * s * 3.4 + (tx / tl) * 1.6, g + 4.6, z + nz * s * 3.4 + (tz / tl) * 1.6, r() * 6.28, s2, { sy: s2 * 0.6, roll: s * 0.35 });
    }
    // 4.9.6e-1b: Zwickel zwischen Wand und Dach schließen (dort schien links unter dem Felsdach der Himmel durch) – Füllfelsen über Kopfhöhe
    for (const s of [-1, 1]) {
      const sc = 1.8 + r() * 0.4, sx = x + nx * s * 4.5, sz = z + nz * s * 4.5;
      put(c, 'fels', sx, g + 2.9, sz, r() * 6.28, sc, { sy: sc * 0.75, roll: s * 0.5, pitch: (r() - 0.5) * 0.3 });
    }
    c.sink.ceilings.push({ poly: [[x - 4.5, z - 4.5], [x + 4.5, z - 4.5], [x + 4.5, z + 4.5], [x - 4.5, z + 4.5]], y0: g + 3.5, y1: g + 9, room: true });
    if (i === Math.floor(pts.length / 2)) {
      // Schmugglerlager in der Mitte (4.9.6e-1b): Bohlen am Boden, Eisentruhe und Prunktruhe, Rumfässer, Feuerstelle mit Glut, Kerzen
      const ux = tx / tl, uz = tz / tl, yawT = Math.atan2(ux, uz);
      const bx = x + nx * 1.6, bz = z + nz * 1.6, by = gh(c.H, bx, bz);
      B.tint([1, 1, 1], 0.78);
      for (let k = -2; k <= 2; k++) {
        const ox = x + ux * k * 0.9 + nx * 1.2, oz = z + uz * k * 0.9 + nz * 1.2, w = 0.42, L = 1.5 + ((k + 2) % 2) * 0.4;
        // Bohle folgt dem Höhlenboden in 0,5-m-Stücken (eine starre Bohle stand am Hang bis 7 cm über der Laufhöhe)
        const P = (a: number, b: number): V3 => { const px = ox + ux * a + nx * b, pz = oz + uz * a + nz * b; return [px, gh(c.H, px, pz) + 0.025, pz]; };
        const ns = Math.max(2, Math.round((2 * L) / 0.5));
        for (let q = 0; q < ns; q++) {
          const b0 = -L + (2 * L * q) / ns, b1 = -L + (2 * L * (q + 1)) / ns;
          B.quad('planke', P(-w, b0), P(w, b0), P(w, b1), P(-w, b1), 0, 1, 0, [0, (b0 + L) / 1.28, 0.21, (b0 + L) / 1.28, 0.21, (b1 + L) / 1.28, 0, (b1 + L) / 1.28]);
        }
      }
      put(c, 'eisentruhe', bx, by + 0.03, bz, yawT + Math.PI / 2, 1.0);
      put(c, 'prunktruhe', bx + ux * 1.35, by + 0.03, bz + uz * 1.35, yawT + Math.PI / 2 - 0.25, 0.95);
      boxB(c, bx + ux * 0.65, bz + uz * 0.65, 2.6, 0.9, Math.atan2(-uz, ux), 0.9);
      for (const [a, b, s] of [[-1.4, 1.4, 1.0], [-2.1, 1.7, 0.92], [-1.8, 2.4, 0.86]] as const) {
        const fx = x + ux * a + nx * b, fz = z + uz * a + nz * b;
        put(c, 'fass', fx, gh(c.H, fx, fz), fz, r() * 6, s);
        round(c, fx, fz, 0.42 * s, 1.0);
      }
      put(c, 'kerzen', bx - ux * 0.05, by + 0.03 + 0.81, bz - uz * 0.05, r() * 6, 0.55);
      c.G.tint([1.6, 1.15, 0.5]);
      c.G.box('licht', bx - ux * 0.05, by + 0.03 + 0.81 + 0.3, bz - uz * 0.05, 0.03, 0.05, 0.03);
      c.sink.glows.push({ kind: 'lamp', x: bx, y: by + 1.3, z: bz, ground: by, size: 0.18 });
      // Feuerstelle auf der Gegenseite: Steinring mit Glut, gedämpftes Feuerlicht
      const ex = x - nx * 1.7 + ux * 1.2, ez = z - nz * 1.7 + uz * 1.2, ey = gh(c.H, ex, ez);
      put(c, 'feuerstelle', ex, ey, ez, r() * 6.28, 0.8);
      round(c, ex, ez, 0.7, 0.4);
      c.sink.glows.push({ kind: 'fire', x: ex, y: ey + 0.18, z: ez, ground: ey, size: 0.28, pool: 2.6 });
      lanternAt(c, x - nx * 1.6 - ux * 1.6, gh(c.H, x - nx * 1.6 - ux * 1.6, z - nz * 1.6 - uz * 1.6) + 1.9, z - nz * 1.6 - uz * 1.6, true);
      round(c, x - nx * 1.6 - ux * 1.6, z - nz * 1.6 - uz * 1.6, 0.15);
    }
  }
}

/**
 * 4.9.6e-Fix: ein Hangfels darf weder auf Pflaster, Böden oder Treppen liegen noch in einer Stützmauer stecken (Prüfung über die ganze
 * Breite des Felsens: Mitte und vier Punkte im Abstand s)
 */
function rockClear(c: PropsCtx, x: number, z: number, s: number): boolean {
  // 4.9.8a-Wall-2: kein Fels in oder an der Nordmauer (gleiche Zufallsfolge: die Prüfung verwirft nur)
  if (rearWallGap(x, z) < s + 1.2) return false;
  const f = ankerFine();
  for (const [dx, dz] of [[0, 0], [s, 0], [-s, 0], [0, s], [0, -s]]) {
    const px = x + dx, pz = z + dz;
    if (f && fineMask(f, f.cob, px, pz) > 0) return false;
    if (ankerFloorAt(px, pz)) return false;
    const st = stairHeight(px, pz);
    if (st === st) return false;
  }
  for (const [ax, az, bx, bz] of c.sink.edges ?? []) if (segDist(x, z, ax, az, bx, bz) < s + 0.8) return false;
  return true;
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
      const s = 0.8 + r() * 1.25, sy = s * (0.7 + r() * 0.55), yaw = r() * 6.28, pitch = (r() - 0.5) * 0.3, roll = (r() - 0.5) * 0.3;
      n++;
      // 4.9.6e-1e: nicht auf den Steg-Plattformen und am Bogen (gleiche Zufallsfolge wie vorher, die übrige Stadt bleibt, wie sie war)
      if (inPierWorks(px, pz) || !rockClear(c, px, pz, s)) continue;
      put(c, 'fels', px, y - 3.0 * sy * 0.38, pz, yaw, s, { sy, pitch, roll });
      if (s > 1.1) c.sink.blockers.push({ x: c.sink.ox + px, z: c.sink.oz + pz, r: 1.15 * s });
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
  vetoed.length = 0; laneVeto.count = 0;
  const out: PropsOut = { pierBlockers: [], fountain: [0, 0, 0], crystal: [0, 0, 0], ao: [] };
  piers(c, out);
  yield;
  // ---- Markt: Löwenbrunnen, Gewürzstände ----
  {
    const [fx, fz] = ANKER_SPOTS.brunnen;
    // 4.9.6e-1c: monumentaler Brunnen (×1,45) auf zweistufigem, verwittertem Achteck-Podest (+0,5 m) mit radialem Pflaster und nassem Glanz
    const F = HARBOR.fountain, R1 = F.tier1, R2 = F.tier2;
    let gmax = -Infinity, gmin = Infinity;
    for (let k = 0; k < 16; k++) for (const rr of [0, R1 * 0.5, R1]) {
      const h = gh(Hh, fx + Math.cos((k / 16) * Math.PI * 2) * rr, fz + Math.sin((k / 16) * Math.PI * 2) * rr);
      gmax = Math.max(gmax, h); gmin = Math.min(gmin, h);
    }
    const t1 = gmax + F.step, t2 = t1 + F.step, fy = t2;
    const oct = (rr: number, k: number): [number, number] => { const a = ((k + 0.5) / 8) * Math.PI * 2; return [fx + Math.cos(a) * rr, fz + Math.sin(a) * rr]; };
    const wet = (x: number, z: number) => { const d = Math.hypot(x - fx, z - fz); return d < R2 ? 1 : Math.max(0, 1 - (d - R2) / 3.6) * 0.85; };
    // Stufenkörper: Bruchstein-Wangen bis unter das Gelände, Kante aus hellerem Kalkstein
    for (const [rr, top, kt] of [[R1, t1, 0.92], [R2, t2, 1.0]] as const) {
      for (let k = 0; k < 8; k++) {
        const p0 = oct(rr, k), p1 = oct(rr, k + 1), mx = (p0[0] + p1[0]) / 2 - fx, mz = (p0[1] + p1[1]) / 2 - fz, ml = Math.hypot(mx, mz);
        B.tint(STONE, 0.78 * kt);
        B.quad('stein', [p0[0], gmin - 0.4, p0[1]], [p1[0], gmin - 0.4, p1[1]], [p1[0], top - 0.07, p1[1]], [p0[0], top - 0.07, p0[1]], mx / ml, 0, mz / ml);
        B.tint(CORAL, 0.86 * kt);
        const q0 = oct(rr + 0.05, k), q1 = oct(rr + 0.05, k + 1), i0 = oct(rr - 0.35, k), i1 = oct(rr - 0.35, k + 1);
        B.quad('koralle', [q0[0], top - 0.08, q0[1]], [q1[0], top - 0.08, q1[1]], [q1[0], top, q1[1]], [q0[0], top, q0[1]], mx / ml, 0, mz / ml);
        B.quad('koralle', [q0[0], top, q0[1]], [q1[0], top, q1[1]], [i1[0], top, i1[1]], [i0[0], top, i0[1]], 0, 1, 0);
      }
      addAnkerFloor(Array.from({ length: 8 }, (_, k) => oct(rr + 0.05, k)), top);
    }
    // radiales Pflaster auf beiden Stufen (Ringe aus Polarkoordinaten-UV) und als Ring um das Podest auf dem Platz
    B.hvAt = wet;
    const ring = (r0: number, r1: number, yOf: (x: number, z: number) => number, seg: number) => {
      for (let k = 0; k < seg; k++) {
        const a0 = (k / seg) * Math.PI * 2, a1 = ((k + 1) / seg) * Math.PI * 2;
        const P = (a: number, rr: number): V3 => { const x = fx + Math.cos(a) * rr, z = fz + Math.sin(a) * rr; return [x, yOf(x, z), z]; };
        const uv = [a0 * r0 / 2.2, r0 / 2.2, a1 * r0 / 2.2, r0 / 2.2, a1 * r1 / 2.2, r1 / 2.2, a0 * r1 / 2.2, r1 / 2.2];
        B.tint([0.8 + ((k * 7) % 5) * 0.02, 0.77 + ((k * 3) % 5) * 0.015, 0.72], 1);
        B.quad('pflaster', P(a0, r0), P(a1, r0), P(a1, r1), P(a0, r1), 0, 1, 0, uv);
      }
    };
    void ring;
    // Achteck-Ringe (passen lückenlos an die Achteck-Kanten der Stufen): je Kante m Stücke, UV polar
    // 4.9.8a-Hotfix: u läuft je Ring mit EINER Zahl Kacheln rundherum (Mittelradius, auf ganze Kacheln gerundet). Vorher war u = Winkel × r –
    // innen und außen um bis zu 4,4 Kacheln gegeneinander verschoben: das Pflaster scherte zu langen Strichen („Holzbohlen“) und hatte bei
    // 0°/360° eine Naht.
    const octRing = (r0: number, r1: number, yOf: (x: number, z: number) => number, m: number) => {
      const n = Math.max(4, Math.round((Math.PI * (r0 + r1)) / 2.2)), U = (a: number) => (a / (Math.PI * 2)) * n;
      for (let k = 0; k < 8; k++) for (let s = 0; s < m; s++) {
        const t0 = s / m, t1 = (s + 1) / m, a0 = ((k + 0.5 + t0) / 8) * Math.PI * 2, a1 = ((k + 0.5 + t1) / 8) * Math.PI * 2;
        const L = (rr: number, t: number): V3 => { const p = oct(rr, k), q = oct(rr, k + 1), x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; return [x, yOf(x, z), z]; };
        const uv = [U(a0), r0 / 2.2, U(a1), r0 / 2.2, U(a1), r1 / 2.2, U(a0), r1 / 2.2];
        B.tint([0.8 + (((k * m + s) * 7) % 5) * 0.02, 0.77 + (((k * m + s) * 3) % 5) * 0.015, 0.72], 1);
        B.quad('pflaster', L(r0, t0), L(r0, t1), L(r1, t1), L(r1, t0), 0, 1, 0, uv);
      }
    };
    octRing(R2 * 0.55, R2 - 0.33, () => t2 + 0.005, 5);
    octRing(R2 - 0.1, R1 - 0.33, () => t1 + 0.005, 6);
    // Platzhöhe etwas außerhalb messen: genau auf der Podest-Kante liefert das Feld schon die Stufenhöhe
    for (const [r0, r1] of [[R1 + 0.05, R1 + 1.6], [R1 + 1.6, R1 + 3.2]] as const) octRing(r0, r1, (x, z) => gh(Hh, fx + (x - fx) * 1.04 + Math.sign(x - fx) * 0.05, fz + (z - fz) * 1.04 + Math.sign(z - fz) * 0.05) + 0.035, 7);
    B.hvAt = null;
    put(c, 'fontaene', fx, fy, fz, 0, F.scale);
    out.fountain = [fx, fy, fz];
    round(c, fx, fz, HARBOR.fountainR * F.scale);
    // Poller und Pflanzkübel mit Frangipani an den acht Ecken des Platzes, Bänke dazwischen
    for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2, x = fx + Math.cos(a) * (R1 + 2.4), z = fz + Math.sin(a) * (R1 + 2.4), y = gh(Hh, x, z);
      if (c.inLot(x, z)) continue;
      if (k % 2 === 0) {
        // 4.9.8b-Polish: offene Oberseite – Erde 5 cm unter der Randkrone mit innerer Steinkante (vorher lag die Erde 2 cm über dem Deckel:
        // Z-Fighting auf dem achteckigen Kübel); Mantel und Kollision unverändert
        B.tint(CORAL, 0.82);
        B.column('koralle', x, y - 0.1, z, 0.62, 0.55, 0.72, 8, false);
        B.planterTop('koralle', 'stein', x, y + PLANTER.fountainTop, z, 0.55, 8, PLANTER.wall, PLANTER.sink, [CORAL[0] * 0.82, CORAL[1] * 0.82, CORAL[2] * 0.82], [0.26, 0.2, 0.14]);
        put(c, 'frangipani', x, y + PLANTER.fountainTop - PLANTER.sink, z, k, (FLORA_1B.frangiH / HARBOR_DIMS.frangipani[2]) * 0.62);
        round(c, x, z, 0.62, 0.75);
      } else {
        put(c, 'poller', x, y, z, a, 0.8);
        round(c, x, z, 0.3, 0.9);
      }
    }
    for (const [sx, sz, yaw] of ANKER_STALLS) {
      const y = gh(Hh, sx, sz);
      put(c, 'gewuerzstand', sx, y, sz, yaw, 1.05);
      boxB(c, sx, sz, 2.9, 1.5, yaw);
      // Säcke und Körbe neben dem Stand (Kisten/Fässer in klein)
      put(c, 'fass', sx + Math.cos(yaw) * 2.0, y, sz - Math.sin(yaw) * 2.0, yaw, 0.6);
      put(c, 'kiste', sx - Math.cos(yaw) * 2.0, y, sz + Math.sin(yaw) * 2.0, yaw + 0.3, 0.62);
    }
    // 4.9.6e-1b: Keramik- und Fleischerstand, Anschlagbrett – Vorderseite (Modell +z) zum Brunnen, leicht verdreht
    const face = (x: number, z: number) => Math.atan2(fx - x, fz - z);
    for (const kind of ['keramikstand', 'fleischerstand', 'anschlagbrett'] as const) {
      const [x, z] = ANKER_MARKET_1B[kind], y = gh(Hh, x, z), yaw = face(x, z) + (r() - 0.5) * 0.2, [w, d] = HARBOR_DIMS[kind];
      put(c, kind, x, y - 0.02, z, yaw, 1);
      boxB(c, x, z, w * 0.92, d * 0.85, yaw, kind === 'anschlagbrett' ? undefined : 1.3);
    }
    { const [x, z] = ANKER_MARKET_1B.keramikstand, yaw = face(x, z); cluster(c, x + Math.cos(yaw) * 2.6, z - Math.sin(yaw) * 2.6, 2); }
  }
  // ---- Piratenplatz: Galgen (prominent zur Platzmitte), Feuerstelle mit Fässern ----
  {
    const [x, z] = ANKER_MARKET_1B.galgen, y = gh(Hh, x, z), yaw = Math.atan2(-63 - x, -55 - z), [w, d] = HARBOR_DIMS.galgen;
    put(c, 'galgen', x, y - 0.03, z, yaw, 1);
    // 4.9.6e-Fix: das Podest endet vorn 0,7 m vor dem alten Kasten, dort steht nur die Treppe (links) – zwei Kästen nach der sichtbaren Grundfläche
    const hw = w * 0.4, hd = d * 0.4, front = 1.25;
    boxAt(c, x, z, yaw, 0, (front - hd) / 2, hw * 2, front + hd);
    boxAt(c, x, z, yaw, (-hw - 0.75) / 2, (front + hd) / 2, hw - 0.75, hd - front);
    const [ex, ez] = ANKER_MARKET_1B.feuer, ey = gh(Hh, ex, ez);
    put(c, 'feuerstelle', ex, ey, ez, 0.4, 1.0);
    round(c, ex, ez, 0.85, 0.4);
    c.sink.glows.push({ kind: 'fire', x: ex, y: ey + 0.25, z: ez, ground: ey, size: 0.45, pool: 3.4 });
    cluster(c, ex - 2.2, ez + 1.6, 3);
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
    // 4.9.6e-Fix: drei Teil-Kollider nach dem gemessenen Grundriss (Stock, Schaft, Arme; lokal z −3,5 … 0) statt eines 3,4 × 4,2-m-Kastens
    // um den Drehpunkt – der lag 2 m neben dem liegenden Anker (unsichtbare Wand auf der Bastion)
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    for (const [lz, w, d] of [[-3.25, 2.6, 0.6], [-2.0, 0.6, 3.0], [-1.1, 3.5, 1.5]] as const) boxB(c, x + lz * sy, z + lz * cy, w, d, yaw, 0.8);
    for (let k = 0; k < 3; k++) { const px = x + 5 + k * 1.0, pz = z + 1.5 - (k % 2) * 0.9; put(c, 'fass', px, y, pz, k, 0.95); round(c, px, pz, 0.42, 1.0); }
  }
  if (c.bastion) bastionDress(c, c.bastion);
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
  const patios: { poly: readonly (readonly [number, number])[]; y: number }[] = [];
  // 4.9.8a-Wall-Fix: Bauplätze mit Modell-Haus (Sockelkasten kleiner als der Platz) und Treppen-Umfeld für `sinkPatioRim`
  const swap = modelLots(c.layout.lots), openLots = c.layout.lots.filter((l) => swap.has(l.id));
  const inOpen = (x: number, z: number) => openLots.some((l) => pointInPoly(l.poly, x, z));
  const keepStairs = stairKeep(c.sink.stairFeet ?? []);
  for (const p of c.layout.patios) {
    let cx = 0, cz = 0;
    for (const [x, z] of p.poly) { cx += x; cz += z; }
    cx /= p.poly.length; cz /= p.poly.length;
    const y = gh(Hh, cx, cz) + 0.05;
    B.tint([0.56, 0.44, 0.38]);
    for (let i = 0; i < p.poly.length; i++) { const a = p.poly[i], b = p.poly[(i + 1) % p.poly.length]; B.tri('terrakotta', [cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], 0, 1, 0); }
    addAnkerFloor(p.poly, y);
    sinkPatioRim(p.poly, y, c.inLot, inOpen, keepStairs);
    patios.push({ poly: p.poly, y });
    // 4.9.6e-Fix: Steinsockel rund um die Platte bis unter das Gelände – zwischen Platte und Hauswand (dort keine Stützmauer) sah man sonst darunter
    B.tint([0.5, 0.46, 0.4]);
    for (let i = 0; i < p.poly.length; i++) {
      const a = p.poly[i], b = p.poly[(i + 1) % p.poly.length], ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1;
      let nx = ez / L, nz = -ex / L;
      if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
      let lo = y;
      for (const t of [0, 0.5, 1]) for (const d of [0, 0.45]) lo = Math.min(lo, gh(Hh, a[0] + ex * t + nx * d, a[1] + ez * t + nz * d));
      if (lo > y - 0.08) continue;
      const yb = lo - 0.6;
      B.quad('stein', [a[0], yb, a[1]], [b[0], yb, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], nx, 0, nz);
    }
    // 4.9.8b-Polish: Randkrone, innere Steinkante und Erde 5 cm darunter (vorher offener Mantel mit schmalerer Erdscheibe: Spalt am Rand)
    B.tint(CORAL);
    B.column('koralle', cx, y, cz, 1.05, 0.95, PLANTER.patioTop, 8, false);
    B.planterTop('koralle', 'koralle', cx, y + PLANTER.patioTop, cz, 0.95, 8, PLANTER.wall, PLANTER.sink, CORAL, [0.3, 0.24, 0.18]);
    round(c, cx, cz, 1.15);
    put(c, 'fass', cx + 2.2, y, cz + 0.4, 1, 0.8);
  }
  // 4.9.6e-Fix: freie Patio-Ränder über abfallendem Gelände bekommen eine Stützmauer (am Hof an der Freitreppe schwebte die Platte
  // bis 0,6 m über dem Pflaster); Ränder an Häusern bleiben offen
  yield* patioWallSteps(B, c.sink, Hh, patios, c.inLot);
  // alle Böden stehen fest: Gelände darunter absenken (vor Kanten-Dressing und Geländenetz)
  sinkAnkerGround();
  yield;
  // ---- Kanten-Dressing: Laternen, Schilder, Fässer und Kisten an Hauswänden ----
  let li = 0;
  const swapped = modelLots(c.layout.lots);
  for (const l of c.layout.lots) {
    if (l.kind !== 'haus' && l.kind !== 'kontor' && l.kind !== 'huette' && l.kind !== 'hafenamt' && l.kind !== 'palast') continue;
    if (swapped.has(l.id)) continue;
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
  // 4.9.6e-1c: Gassenleben über Kopf und auf Augenhöhe, Galgenplatz und Markt gefüllt
  streetLife(c);
  yield;
  // 4.9.6e-1d: Feinschliff mit eigenem Zufall (die Plätze aus 1c bleiben unverändert)
  dress1d(c, out);
  yield;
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

/**
 * 4.9.6e-Fix – feiner Sand-Rand unter einer Bohlengruppe im Piratenviertel: unregelmäßiges Vieleck (16 Ecken, Rauschen im Radius) um die Mitte
 * (x, z) mit den Achsen a (längs) und b (quer), Halbmaße ha × hb; Material `sandRand` = Grund-Sand (eigene Kopie). Innen heller, feiner
 * Sand, am Rand exakt Farbe und Normale des Grundnetzes (`groundTintAt`, bilinear) – der Rand verschwindet in der Trampelerde; 1 cm über dem
 * Grund innen, außen bündig (3 mm), die Bohlen 2,2 cm
 */
function sandRim(c: PropsCtx, x: number, z: number, ax: number, az: number, bx: number, bz: number, ha: number, hb: number): void {
  const f = ankerFine();
  if (!f) return;
  const r = c.rnd, N = 16, ring: V3[] = [], cols: RGB[] = [], nors: V3[] = [];
  const tintAt = (lx: number, lz: number): RGB => {
    const fx = Math.min(Math.max(lx - f.x0, 0), f.nx - 1.001), fz = Math.min(Math.max(lz - f.z0, 0), f.nz - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const out = [0, 0, 0];
    for (const [di, dj, w] of [[0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)], [0, 1, (1 - tx) * tz], [1, 1, tx * tz]] as const) { const t = groundTintAt(f, i + di, j + dj); out[0] += t[0] * w; out[1] += t[1] * w; out[2] += t[2] * w; }
    return out as unknown as RGB;
  };
  const normalAt = (lx: number, lz: number): V3 => {
    const dx = fineGround(f, lx + 0.5, lz) - fineGround(f, lx - 0.5, lz), dz = fineGround(f, lx, lz + 0.5) - fineGround(f, lx, lz - 0.5), l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  };
  const ph = r() * 6.28;
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2, ca = Math.cos(t), sa = Math.sin(t);
    // Superellipse (eckiger als eine Ellipse: deckt die Bohlenenden), Radius ±12 % aus zwei Wellen
    const e = 0.55, cx = Math.sign(ca) * Math.pow(Math.abs(ca), e), cz = Math.sign(sa) * Math.pow(Math.abs(sa), e);
    const w = 1 + 0.08 * Math.sin(3 * t + ph) + 0.05 * Math.sin(7 * t + ph * 2.3) + (r() - 0.5) * 0.06;
    const px = x + (ax * cx * ha + bx * cz * hb) * w, pz = z + (az * cx * ha + bz * cz * hb) * w;
    ring.push([px, gh(c.H, px, pz) + 0.003, pz]); cols.push(tintAt(px, pz)); nors.push(normalAt(px, pz));
  }
  // innerer Ring (60 %): etwas hellerer, feiner Sand; Mitte noch etwas heller – dezent, der Außenrand liegt bündig (3 mm) auf dem Grund und hat
  // exakt dessen Farbe, so entsteht weder eine Stufe (dunkle Linie aus der Umgebungsverdeckung) noch ein heller Hof
  const inner: V3[] = [], icol: RGB[] = [], inor: V3[] = [];
  for (let k = 0; k < N; k++) {
    const q = ring[k], px = x + (q[0] - x) * 0.6, pz = z + (q[2] - z) * 0.6, base = tintAt(px, pz), m = 0.3;
    inner.push([px, gh(c.H, px, pz) + 0.012, pz]); icol.push([base[0] + (0.96 - base[0]) * m, base[1] + (0.9 - base[1]) * m, base[2] + (0.78 - base[2]) * m]); inor.push(normalAt(px, pz));
  }
  const mid: V3 = [x, gh(c.H, x, z) + 0.013, z], mb = tintAt(x, z), mcol: RGB = [mb[0] + (0.98 - mb[0]) * 0.36, mb[1] + (0.93 - mb[1]) * 0.36, mb[2] + (0.8 - mb[2]) * 0.36], mn = normalAt(x, z);
  for (let k = 0; k < N; k++) {
    const k2 = (k + 1) % N;
    c.B.triC('sandRand', ring[k], ring[k2], inner[k2], cols[k], cols[k2], icol[k2], nors[k], nors[k2], inor[k2]);
    c.B.triC('sandRand', ring[k], inner[k2], inner[k], cols[k], icol[k2], icol[k], nors[k], inor[k2], inor[k]);
    c.B.triC('sandRand', inner[k], inner[k2], mid, icol[k], icol[k2], mcol, inor[k], inor[k2], mn);
  }
}

/** Palmenhain an der Lagune, Küstenpalmen, Dschungel auf dem Grat, Farne an Mauerkanten und in den Patios */
export function* floraSteps(veg: Scatter, c: PropsCtx): Generator<void, void> {
  const Hh = c.H;
  // 4.9.6e-Fix2: `r` wechselt am Ende auf eine eigene Folge (der Hain-Bewuchs verschiebt so keinen Zufall der übrigen Bauteile)
  let r: () => number = c.rnd;
  const grovePalms: [number, number][] = [];
  const taken: [number, number, number][] = [];
  const free = (x: number, z: number, d: number) => { for (const t of taken) if (Math.hypot(t[0] - x, t[1] - z) < d + t[2]) return false; return true; };
  // 4.9.8a-Wall-2: auch nichts in oder dicht an der Nordmauer (Kronen der Palmen und Laubbäume reichen weit)
  const inTown = (x: number, z: number) => pointInPoly(ANKER_TOWN_BASE, x, z) || polyDist(ANKER_TOWN_BASE, x, z) < 2.5 || rearWallGap(x, z) < 3.5;
  // 4.9.6e-1b: Palmen und Laubbäume sind die Meshy-Modelle 09 (Kokospalme) und 07 (Dschungelbaum) als Instanzen – Neigung, Drehung,
  // Größe streuen, Passatwind über `aWind`; nur die Bananenstauden bleiben prozedural
  const palmH = FLORA_1B.palmH / HARBOR_DIMS.kokospalme[2], treeH = FLORA_1B.treeH / HARBOR_DIMS.dschungelbaum[2];
  // 4.9.6e-Fix: Bodenbewuchs – weich gebogene Tropengras-Büschel (3 Varianten), Farne 04 (Meshy), Kiesel; alles nur auf nacktem Boden (`soil`)
  const tropen = [tropicGrassProto(0), tropicGrassProto(1), tropicGrassProto(2)], kiesel = [pebbleProto(0), pebbleProto(1)];
  const tuft = (x: number, z: number, s: number, m = 0.3): boolean => {
    if (!soil(c, x, z, m)) return false;
    veg.add(tropen[Math.floor(r() * 3)], x, gh(Hh, x, z) - 0.02, z, r() * 6.28, s, s * (0.85 + r() * 0.3), (r() - 0.5) * 0.08, (r() - 0.5) * 0.08, 0.88 + r() * 0.24);
    return true;
  };
  const pebbles = (x: number, z: number, s: number): boolean => {
    if (!soil(c, x, z, 0.3)) return false;
    veg.add(kiesel[r() < 0.5 ? 0 : 1], x, gh(Hh, x, z) - 0.015, z, r() * 6.28, s, s, 0, 0, 0.85 + r() * 0.3);
    return true;
  };
  const fernS = FLORA_1B.fernH / HARBOR_DIMS.farn[2];
  const farnM = (x: number, z: number, s: number): boolean => {
    if (!soil(c, x, z, 0.5)) return false;
    put(c, 'farn', x, gh(Hh, x, z) - 0.05, z, r() * 6.28, s * fernS, { sy: s * fernS * (0.85 + r() * 0.3) });
    return true;
  };
  // ersetzt die Fächer-Farne aus Kegeln (spitze Dreiecke): Büschel, dazwischen Farne 04 und Kiesel
  const farn = (x: number, z: number, s: number): boolean => {
    const q = r();
    if (q < 0.2) return farnM(x, z, 0.5 + s * 0.3);
    if (q < 0.3) return pebbles(x, z, 0.8 + r() * 0.5);
    return tuft(x, z, 0.6 + s * 0.3);
  };
  const tree = (flora: 'palme' | 'laubbaum' | 'banane', x: number, z: number, s: number): boolean => {
    if (!soil(c, x, z, flora === 'banane' ? 0.5 : 0.9)) return false;
    const y = gh(Hh, x, z);
    if (flora === 'palme') {
      // 4.9.6e-Fix: senkrecht (±1°) und tief eingegraben – Modell 09 knickt zwischen 0,25 und 0,85 m um ~40° zur Seite ab (der „Elefantenfuß“),
      // darüber verjüngt er sich noch bis 1,2 m: 1,2 m × Höhenmaß unter den tiefsten Bodenpunkt im Umkreis von 0,9 m; ringsum Gras-Büschel, oft ein kleiner
      // Farn 04, manchmal eine Wurzel
      let lo = y;
      for (let a = 0; a < 8; a++) lo = Math.min(lo, gh(Hh, x + Math.cos(a * 0.785) * 0.9, z + Math.sin(a * 0.785) * 0.9));
      const sy = s * palmH * (0.92 + r() * 0.2);
      put(c, 'kokospalme', x, lo - 1.2 * sy, z, r() * 6.28, s * palmH, { sy, pitch: (r() - 0.5) * 0.035, roll: (r() - 0.5) * 0.035 });
      const nt = 2 + Math.floor(r() * 2);
      for (let k = 0; k < nt; k++) { const a = r() * 6.28, d = 0.55 + r() * 0.5; tuft(x + Math.cos(a) * d, z + Math.sin(a) * d, 0.75 + r() * 0.35, 0.2); }
      if (r() < 0.55) { const a = r() * 6.28; farnM(x + Math.cos(a) * 0.95, z + Math.sin(a) * 0.95, 0.5 + r() * 0.25); }
      if (r() < 0.22) { const a = r() * 6.28, ws = 0.2 + r() * 0.1, wx = x + Math.cos(a) * 0.7, wz = z + Math.sin(a) * 0.7; if (soil(c, wx, wz, 0.4)) put(c, 'wurzel', wx, gh(Hh, wx, wz) - 0.12 * ws * HARBOR_DIMS.wurzel[2], wz, a, ws, { sy: ws * 0.7 }); }
    } else if (flora === 'laubbaum') put(c, 'dschungelbaum', x, y - 0.2, z, r() * 6.28, s * treeH, { sy: s * treeH * (0.9 + r() * 0.2), pitch: (r() - 0.5) * 0.06, roll: (r() - 0.5) * 0.06 });
    else veg.add(coastFloraProto(flora, Math.floor(r() * 6)), x, y - 0.15, z, r() * 6.28, s, s * (0.9 + r() * 0.25), 0, (r() - 0.5) * 0.1, 0.92 + r() * 0.16);
    taken.push([x, z, flora === 'banane' ? 0.8 : 1.3]);
    if (flora !== 'banane') c.sink.blockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r: 0.42 });
    return true;
  };
  // dichter Palmenhain an der Lagune und auf dem West-Arm
  let n = 0;
  for (let k = 0; k < 2600 && n < FLORA_1B.grove; k++) {
    const x = -156 + r() * 62, z = -160 + r() * 150, y = gh(Hh, x, z, -9);
    if (y < 0.95 || y > 4.2 || slopeAt(Hh, x, z) > 0.4 || inTown(x, z) || wayGap(x, z) < 1.2 || !free(x, z, 1.7)) continue;
    if (tree('palme', x, z, 0.95 + r() * 0.5)) { n++; grovePalms.push([x, z]); }
  }
  yield;
  // Küstenpalmen rund um die Insel
  n = 0;
  for (let k = 0; k < 3000 && n < FLORA_1B.coast; k++) {
    const x = -210 + r() * 360, z = -196 + r() * 300, y = gh(Hh, x, z, -9);
    if (y < 1.0 || y > 3.4 || slopeAt(Hh, x, z) > 0.35 || inTown(x, z) || wayGap(x, z) < 1.2 || c.inLot(x, z) || !free(x, z, 2.6)) continue;
    if (tree('palme', x, z, 0.9 + r() * 0.45)) n++;
  }
  yield;
  // Dschungel auf Grat und Hängen (außerhalb der Stadt): Laubbäume, Palmen, Bananenstauden
  n = 0;
  for (let k = 0; k < 6000 && n < FLORA_1B.jungle; k++) {
    const x = -200 + r() * 345, z = -60 + r() * 165, y = gh(Hh, x, z, -9);
    if (y < 3.2 || slopeAt(Hh, x, z) > 0.62 || inTown(x, z) || wayGap(x, z) < 1.4 || c.inLot(x, z) || !free(x, z, 2.2)) continue;
    // auf dem Grat (über 9 m) mehr Dschungelbäume
    const q = r(), tk = y > 9 ? 0.42 : 0.2;
    if (!tree(q < tk ? 'laubbaum' : q < 0.8 ? 'palme' : 'banane', x, z, 0.85 + r() * 0.45)) continue;
    n++;
    if ((n & 31) === 0) yield;
  }
  yield;
  // Bodenbewuchs: Dschungelboden und Pfadränder (Büschel, Farne 04, Kiesel)
  n = 0;
  for (let k = 0; k < 6000 && n < 300; k++) {
    const x = -205 + r() * 350, z = -120 + r() * 225, y = gh(Hh, x, z, -9);
    if (y < 2.2 || slopeAt(Hh, x, z) > 0.75 || inTown(x, z) || wayGap(x, z) < 0.3 || c.inLot(x, z)) continue;
    if (farn(x, z, 0.8 + r() * 0.9)) n++;
  }
  yield;
  // 4.9.6e-Fix: Natur-Übergänge – am ausgefransten Rand der Wiese (`ankerGreenAt`, ± 0,6 m) Büschel in Gruppen, Kiesel und Farne auf der Wiesenseite
  {
    const f = ankerFine();
    let ne = 0;
    for (let k = 0; f && k < 9000 && ne < 240; k++) {
      const x = -210 + r() * 360, z = -196 + r() * 300, y = gh(Hh, x, z, -9), g = ankerGreenAt(f, x, z);
      if (y < 0.9 || g < -40 || g > 30 || slopeAt(Hh, x, z) > 0.55 || wayGap(x, z) < 0.3 || rearWallGap(x, z) < 1.5) continue;
      const q = r();
      let ok = false;
      if (q < 0.62) { for (let t = 0; t < 2 + Math.floor(r() * 3); t++) ok = tuft(x + (r() - 0.5) * 1.3, z + (r() - 0.5) * 1.3, 0.6 + r() * 0.45) || ok; }
      else if (q < 0.82) ok = pebbles(x, z, 0.8 + r() * 0.6);
      else if (g > 0) ok = farnM(x, z, 0.55 + r() * 0.35);
      if (ok) ne++;
    }
  }
  yield;
  // Farne 04 (Meshy) an Mauerkanten der Häuser: gruppiert (2 – 3 je Stelle), nie mitten in der Gasse und nie auf Pflaster (`soil`); Büschel dazwischen
  let nm = 0;
  for (const l of c.layout.lots) {
    const P = l.poly, m = P.length;
    for (let i = 0; i < m; i++) {
      if (r() < 0.45) continue;
      const a = P[i], b = P[(i + 1) % m], t = 0.1 + r() * 0.8, ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
      let nx = ez / el, nz = -ex / el;
      if (nx * ((a[0] + b[0]) / 2 - l.x) + nz * ((a[1] + b[1]) / 2 - l.z) < 0) { nx = -nx; nz = -nz; }
      const x = a[0] + ex * t + nx * 0.36, z = a[1] + ez * t + nz * 0.36;
      if (c.inLot(x, z) || wayGap(x, z) < -1.2) continue;
      if (nm < FLORA_1B.wallFerns && r() < 0.42 && wayGap(x, z) > -0.4) {
        if (farnM(x, z, 0.75 + r() * 0.4)) nm++;
        if (r() < 0.6) farnM(x + (ex / el) * 0.8, z + (ez / el) * 0.8, 0.55 + r() * 0.3);
      } else farn(x, z, 0.55 + r() * 0.5);
    }
  }
  // 4.9.6e-1c: Piratenviertel – grobe Bohlenstege über der Trampelerde, Unkraut und Farnbüschel an Hütten und Wegrändern
  {
    const zone = ANKER_PIRATE_ZONE, B = c.B;
    for (const L of ANKER_LANES) {
      if (L.stairs) continue;
      for (let i = 1; i < L.pts.length; i++) {
        const a = L.pts[i - 1], b = L.pts[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len, nx = -uz, nz = ux;
        for (let u = 1 + r() * 1.5; u < len - 1; u += 2.0 + r() * 1.6) {
          const x = a[0] + ux * u + nx * (r() - 0.5) * 0.8, z = a[1] + uz * u + nz * (r() - 0.5) * 0.8;
          if (!pointInPoly(zone, x, z) || c.inLot(x, z) || r() < 0.12 || gh(Hh, x, z) < 1.3) continue;
          // 5 – 7 Bohlen quer zum Weg, leicht verdreht, mit Fugen; Höhe folgt dem Gelände je Ecke (+2 cm: bündig im Sand-Rand)
          const nb = 5 + Math.floor(r() * 3), tw = 0.24, yaw0 = (r() - 0.5) * 0.25, cy = Math.cos(yaw0), sy = Math.sin(yaw0);
          const ax = ux * cy - nx * sy, az = uz * cy - nz * sy, bx = nx * cy + ux * sy, bz = nz * cy + uz * sy, half = Math.min(L.hw - 0.2, 1.1 + r() * 0.4);
          let placed = 0;
          for (let k = 0; k < nb; k++) {
            if (r() < 0.12) continue;
            const o = (k - (nb - 1) / 2) * (tw + 0.035), sh = (r() - 0.5) * 0.25, ln = half + (r() - 0.5) * 0.3;
            const P = (along: number, across: number): V3 => { const px = x + ax * along + bx * across, pz = z + az * along + bz * across; return [px, gh(Hh, px, pz) + 0.02, pz]; };
            B.tint([0.33 + r() * 0.08, 0.27 + r() * 0.05, 0.2 + r() * 0.03]);
            const p0 = P(o - tw / 2, -ln + sh), p1 = P(o + tw / 2, -ln + sh), p2 = P(o + tw / 2, ln + sh), p3 = P(o - tw / 2, ln + sh);
            const u0 = r() * 2;
            // nur wo das Gelände unter der Bohle eben genug ist (die Bohle ist gerade, der Boden darunter nicht): 3 cm Abstand + ≤ 2,5 cm Bogen < 6 cm
            let bend = 0;
            for (const t of [0.25, 0.5, 0.75]) { const q = P(o, (-ln + sh) * (1 - t) + (ln + sh) * t), lin = (p0[1] + p1[1]) / 2 * (1 - t) + (p2[1] + p3[1]) / 2 * t; bend = Math.max(bend, Math.abs(q[1] - lin)); }
            if (bend > 0.018) continue;
            placed++;
            // UV wie die Stegbohlen: die Maserung läuft in der Textur waagrecht (u = Länge, 4 m), je Bohle ein Streifen von 1/13 in v
            const v0 = ((k * 5 + nb) % 13) / 13 + 0.004, v1 = v0 + 0.07, u1 = u0 + (2 * ln) / 4;
            B.quad('planke', p0, p1, p2, p3, 0, 1, 0, [u0, v0, u0, v1, u1, v1, u1, v0]);
          }
          if (placed) sandRim(c, x, z, ax, az, bx, bz, (nb * (tw + 0.035)) / 2 + 0.16, half + 0.32);
        }
      }
    }
    // Unkraut und Farne an Hüttenwänden und Wegrändern im Viertel
    let nw = 0;
    for (let k = 0; k < 1400 && nw < 110; k++) {
      const x = -118 + r() * 64, z = -106 + r() * 66;
      if (!pointInPoly(zone, x, z) || c.inLot(x, z) || wayGap(x, z) < 0.25 || wayGap(x, z) > 3) continue;
      if (r() < 0.35 ? farnM(x, z, 0.45 + r() * 0.35) : farn(x, z, 0.4 + r() * 0.45)) nw++;
    }
  }
  // 4.9.6e-1c: Höhlenmund – Felsbrocken, Geröll und Farne brechen den glatten Grashang auf
  {
    const [hx, hz] = ANKER_SPOTS.hoehle;
    let nr = 0, nf = 0;
    for (let k = 0; k < 700 && (nr < 18 || nf < 34); k++) {
      const x = hx + 2 + r() * 24, z = hz - 14 + r() * 28;
      if (c.inLot(x, z) || wayGap(x, z) < 0.6 || !free(x, z, 0.9)) continue;
      const y = gh(Hh, x, z);
      if (y < 2) continue;
      if (nr < 18 && r() < 0.42) {
        const sc = 0.22 + r() * 0.45;
        put(c, 'fels', x, y - 0.55 * sc * HARBOR_DIMS.fels[2] * 0.4, z, r() * 6.28, sc, { sy: sc * (0.55 + r() * 0.35), roll: (r() - 0.5) * 0.4 });
        if (sc > 0.35) c.sink.blockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r: 1.2 * sc, low: 0.9 } as Blocker);
        taken.push([x, z, 1.4 * sc]);
        // Geröll drumherum
        for (let j = 0; j < 3; j++) { const gx = x + (r() - 0.5) * 2.4, gz = z + (r() - 0.5) * 2.4, s2 = 0.06 + r() * 0.08; put(c, 'fels', gx, gh(Hh, gx, gz) - 0.08, gz, r() * 6.28, s2, { sy: s2 * 0.6 }); }
        nr++;
      } else if (nf < 34) {
        if (r() < 0.5) farnM(x, z, 0.6 + r() * 0.5); else farn(x, z, 0.7 + r() * 0.6);
        nf++;
      }
    }
  }
  // Patios: Frangipani (01) im Pflanzkübel statt Palme, Farne drumherum
  for (const p of c.layout.patios) {
    let cx = 0, cz = 0;
    for (const [x, z] of p.poly) { cx += x; cz += z; }
    cx /= p.poly.length; cz /= p.poly.length;
    put(c, 'frangipani', cx, gh(Hh, cx, cz) + 0.05 + PLANTER.patioTop - PLANTER.sink, cz, r() * 6.28, (FLORA_1B.frangiH / HARBOR_DIMS.frangipani[2]) * (0.85 + r() * 0.25));
    for (let k = 0; k < 3; k++) farn(cx + Math.cos(k * 2.1) * 0.7, cz + Math.sin(k * 2.1) * 0.7, 0.7);
  }
  // Plätze: je zwei bis drei Frangipani in gemauerten Beeten an den Rändern (nie in Gassenmündungen, nie vor Türen)
  for (const t of ANKER_TERRACES) {
    if (t.id === 'kai' || t.id === 'kathedrale') continue;
    let cx = 0, cz = 0;
    for (const [x, z] of t.poly) { cx += x; cz += z; }
    cx /= t.poly.length; cz /= t.poly.length;
    let put2 = 0;
    for (let i = 0; i < t.poly.length && put2 < 3; i++) {
      const [vx, vz] = t.poly[(i * 2 + 1) % t.poly.length], dx = cx - vx, dz = cz - vz, dl = Math.hypot(dx, dz) || 1;
      const x = vx + (dx / dl) * 3.4, z = vz + (dz / dl) * 3.4;
      if (c.inLot(x, z) || wayGap(x, z) < 1.6 || Math.hypot(x - ANKER_SPOTS.brunnen[0], z - ANKER_SPOTS.brunnen[1]) < 7 || !free(x, z, 2.5)) continue;
      if (ANKER_STALLS.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 4.5) || Object.values(ANKER_MARKET_1B).some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 5)) continue;
      const y = gh(Hh, x, z);
      // 4.9.8b-Polish: offene Oberseite, Erde 5 cm unter der Randkrone (vorher bündig auf dem Deckel: Z-Fighting)
      c.B.tint(CORAL);
      c.B.column('koralle', x, y - 0.3, z, 1.05, 0.98, 0.78, 10, false);
      c.B.planterTop('koralle', 'koralle', x, y + PLANTER.bedTop, z, 0.98, 10, PLANTER.wall, PLANTER.sink, CORAL, [0.3, 0.24, 0.18]);
      round(c, x, z, 1.15); // Kübel mit Baum: fest (nicht überspringbar, sonst steht die Figur halb im Beet)
      put(c, 'frangipani', x, y + PLANTER.bedTop - PLANTER.sink, z, r() * 6.28, (FLORA_1B.frangiH / HARBOR_DIMS.frangipani[2]) * (0.8 + r() * 0.3));
      taken.push([x, z, 1.4]);
      put2++;
    }
  }
  yield;
  // Efeu (02) an der Stadtmauer (Innenseite, hängt vom Wehrgang), an den Torbögen und an einzelnen Fassaden
  const ivyS = FLORA_1B.ivyH / HARBOR_DIMS.efeu[2];
  for (const W of ANKER_WALL) for (let i = 1; i < W.length; i++) {
    const a = W[i - 1], b = W[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let nx = uz, nz = -ux;
    if (nx * (20 - a[0]) + nz * (-30 - a[1]) < 0) { nx = -nx; nz = -nz; }
    for (let u = 3 + r() * 4; u < L - 2; u += 7 + r() * 6) {
      const x = a[0] + ux * u + nx * 1.62, z = a[1] + uz * u + nz * 1.62, g = gh(Hh, x, z);
      const s = ivyS * (0.8 + r() * 0.35);
      // Update 6.0: hängt von der Innenkante des Wehrgangs (dort steht keine Brüstung). Vorher zählte Boden + 6,5 m: die Ranken schwebten bis
      // über einen Meter über der Mauerkrone. Wo die Mauer innen niedriger als die Ranke ist (Hangfuß am Tor), wächst keine.
      const top = wallTopNear(Hh, W, x, z) + 0.14, h1 = HARBOR_DIMS.efeu[2] * s, y1 = (r() - 0.5) * 0.4, room = top - g > h1 + 0.2;
      if (room) put(c, 'efeu', x, top - h1, z, Math.atan2(nx, nz) + y1, s);
      if (r() < 0.45) { const y2 = (r() - 0.5) * 0.4, x2 = x + ux * 0.9, z2 = z + uz * 0.9, t2 = wallTopNear(Hh, W, x2, z2) + 0.1; if (room) put(c, 'efeu', x2, t2 - h1 * 0.85, z2, Math.atan2(nx, nz) + y2, s * 0.85); }
    }
  }
  for (const [x, z, deg] of ANKER_SPOTS.arches) {
    const yaw = (deg * Math.PI) / 180, T = xform(x, gh(Hh, x, z, 0), z, yaw);
    for (const s of [-1, 1]) {
      if (r() < 0.35) continue;
      const p = T.P(s * 2.6, 0, s * 1.05), sc = ivyS * (0.85 + r() * 0.3);
      put(c, 'efeu', p[0], p[1] + 5.3 - HARBOR_DIMS.efeu[2] * sc, p[2], yaw + (s < 0 ? Math.PI : 0), sc);
    }
  }
  const swapped = modelLots(c.layout.lots);
  let iv = 0;
  for (const l of c.layout.lots) {
    if ((l.kind !== 'haus' && l.kind !== 'kloster' && l.kind !== 'kontor') || swapped.has(l.id) || r() > 0.2 || iv >= FLORA_1B.facadeIvy) continue;
    const a = l.poly[0], b = l.poly[1], ex = b[0] - a[0], ez = b[1] - a[1], el = Math.hypot(ex, ez) || 1;
    let nx = ez / el, nz = -ex / el;
    if (nx * ((a[0] + b[0]) / 2 - l.x) + nz * ((a[1] + b[1]) / 2 - l.z) < 0) { nx = -nx; nz = -nz; }
    // an der Hausecke (neben der Brandwand), weg von Tür und Fenstern der Mitte
    const t = r() < 0.5 ? 0.06 : 0.94, x = a[0] + ex * t + nx * 0.3, z = a[1] + ez * t + nz * 0.3, g = gh(Hh, x, z);
    const sc = ivyS * (1.1 + r() * 0.5);
    put(c, 'efeu', x, g + 0.05, z, Math.atan2(nx, nz) + (r() - 0.5) * 0.3, sc, { sy: sc * (1.1 + r() * 0.4) });
    iv++;
  }
  yield;
  // 4.9.6e-1b: Höhlen-Saum – dichte Farne (04), Büsche und halb eingesunkene Felsen auf dem Gras-/Sand-Übergang rund um die Höhle,
  // nie auf dem Schmugglerpfad (wayGap) und nicht im Felsbogen selbst (≥ 9 m vom Höhlenort)
  {
    const [hx, hz] = ANKER_SPOTS.hoehle, cx = hx - 6, bushP = coastFloraProto('busch', 0), bushQ = coastFloraProto('busch', 1);
    let nf = 0, nb = 0, nr = 0;
    for (let k = 0; k < 2400 && (nf < FLORA_1B.caveFerns || nb < 34 || nr < 16); k++) {
      const a = r() * 6.28, d = 9 + r() * 13, x = cx + Math.cos(a) * d, z = hz + Math.sin(a) * d * 0.85, y = gh(Hh, x, z, -9);
      if (y < 0.9 || slopeAt(Hh, x, z) > 0.7 || wayGap(x, z) < 0.6 || c.inLot(x, z)) continue;
      const q = r();
      if (q < 0.5 && nf < FLORA_1B.caveFerns) { if (farnM(x, z, 0.8 + r() * 0.55)) nf++; }
      else if (q < 0.85 && nb < 34) { veg.add(nb & 1 ? bushQ : bushP, x, y - 0.08, z, r() * 6.28, 0.7 + r() * 0.5, 0.65 + r() * 0.4, 0, 0, 0.9 + r() * 0.2); nb++; }
      else if (nr < 16 && free(x, z, 1.2)) {
        const sc = 0.45 + r() * 0.55;
        put(c, 'fels', x, y - 0.5 * sc, z, r() * 6.28, sc, { sy: sc * (0.55 + r() * 0.3), pitch: (r() - 0.5) * 0.3 });
        if (sc > 0.7) c.sink.blockers.push({ x: c.sink.ox + x, z: c.sink.oz + z, r: 0.95 * sc, low: 0.8 * sc });
        taken.push([x, z, 1.1 * sc]);
        nr++;
      }
    }
  }
  yield;
  // Dünen und Lagunenufer: lockere Gruppen weicher Tropengras-Büschel (ersetzt das steife Strandgras mit Schilf-Spitzen)
  n = 0;
  for (let k = 0; k < 5000 && n < 170; k++) {
    const x = -210 + r() * 360, z = -196 + r() * 300, y = gh(Hh, x, z, -9);
    if (y < 0.9 || y > 3.0 || slopeAt(Hh, x, z) > 0.4 || inTown(x, z) || wayGap(x, z) < 0.4 || c.inLot(x, z)) continue;
    let ok = false;
    for (let t = 0; t < 1 + Math.floor(r() * 3); t++) ok = tuft(x + (r() - 0.5) * 1.1, z + (r() - 0.5) * 1.1, 0.55 + r() * 0.4) || ok;
    if (ok) n++;
  }
  yield;
  // 4.9.6e-Fix2: Palmenhain – Gras, Erde und Sand gemischt statt glatter Wiese: um jeden Palmenfuß ein Kranz weich gebogener Tropengras-Büschel
  // und 1 – 2 Farne 04 in gestreuter Größe; auf der Wiese dichte Büschel-Gruppen (bricht die glatte Fläche auf), am zerfaserten Rand Büschel,
  // Farne und Kiesel, im Sand nur vereinzelt. Alles über `soil` (nie auf Pflaster, Kai, Stufen), eigene Zufallsfolge
  r = seededOf('anker:hain-496e-fix2');
  for (const [px, pz] of grovePalms) {
    const nt = 3 + Math.floor(r() * 3);
    for (let k = 0; k < nt; k++) { const a = r() * 6.28, d = 0.5 + r() * 0.85; tuft(px + Math.cos(a) * d, pz + Math.sin(a) * d, 0.85 + r() * 0.5, 0.2); }
    const nf = r() < 0.55 ? 2 : 1;
    for (let k = 0; k < nf; k++) { const a = r() * 6.28, d = 0.95 + r() * 0.6; farnM(px + Math.cos(a) * d, pz + Math.sin(a) * d, 0.45 + r() * 0.45); }
  }
  {
    const f = ankerFine();
    let ng = 0;
    for (let k = 0; f && k < 16000 && ng < 560; k++) {
      if ((k & 2047) === 2047) yield;
      const x = GROVE.x + (r() * 2 - 1) * GROVE.r1, z = GROVE.z + (r() * 2 - 1) * GROVE.r1, w = groveK(x, z);
      if (w <= 0 || r() > w) continue;
      const y = gh(Hh, x, z, -9);
      if (y < 0.95 || slopeAt(Hh, x, z) > 0.5 || wayGap(x, z) < 0.3 || c.inLot(x, z)) continue;
      const g = ankerGreenAt(f, x, z);
      let ok = false;
      if (g > 25) { for (let t = 0; t < 2 + Math.floor(r() * 3); t++) ok = tuft(x + (r() - 0.5) * 1.2, z + (r() - 0.5) * 1.2, 0.9 + r() * 0.6) || ok; }
      else if (g > -70) {
        const q = r();
        if (q < 0.7) { for (let t = 0; t < 1 + Math.floor(r() * 3); t++) ok = tuft(x + (r() - 0.5) * 0.9, z + (r() - 0.5) * 0.9, 0.7 + r() * 0.5) || ok; }
        else if (q < 0.85) ok = farnM(x, z, 0.4 + r() * 0.4);
        else ok = pebbles(x, z, 0.7 + r() * 0.6);
      } else if (r() < 0.2) ok = tuft(x, z, 0.5 + r() * 0.3);
      if (ok) ng++;
    }
  }
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ'), _p = new Vector3(), _s = new Vector3();
/** Arten, die man nur aus der Nähe sieht (Einrichtung): Sichtweite in Metern */
const NEAR: Partial<Record<HarborAsset, number>> = { krug: 45, hocker: 70, tisch: 90, tresen: 110, amboss: 90, esse: 130, fass: 170, kiste: 170, poller: 200, gewuerzstand: 220, karren: 220, anker: 220, treibholz: 220, wurzel: 220, baumstamm: 220, brunnen: 200, kanone: 260,
  // 4.9.6e-1b: Bäume in Kacheln (Kegel-Auslese je Kachel, Silhouette bleibt bis zum Horizont), Einrichtung nur nah
  kokospalme: 1400, dschungelbaum: 1400, frangipani: 260, farn: 70, efeu: 240, banner: 240, galgen: 380, keramikstand: 220, fleischerstand: 220, anschlagbrett: 200,
  feuerstelle: 160, eisentruhe: 90, prunktruhe: 90, kerzen: 45, kelch: 40, kronleuchter: 70, wandregal: 60, tafel: 90, steinkamin: 120, werkbank: 90, waffenstaender: 90,
  engel: 120, lesepult: 70, kirchenbank: 110,
  // 4.9.6e-Fix2: Felsen in Kacheln (vorher EIN Instanz-Netz mit 397 Felsen zu je 6 000 Dreiecken: ohne Kegel-Auslese 7,9 Mio. Dreiecke je Bild in
  // Haupt- und Schattendurchgang, auch am Steg); 900 m = bleibt über die ganze Insel sichtbar
  fels: 900 };
/**
 * 4.9.6e-Fix2: Schattenweite in Metern (Abstand Kamera → nächster Rand der Kachel). Felsen (6 000 Dreiecke je Stück) und kleine Ausstattung werfen
 * nur in der Nähe Schatten – weiter weg fällt ihr Schatten unter einen Bildpunkt der Schattenkarte, kostete aber jede Kaskade erneut.
 */
const SHADE: Partial<Record<HarborAsset, number>> = { fels: 70, fass: 45, kiste: 45, karren: 55, poller: 45, getreidesaecke: 45, treibholz: 55, wurzel: 60, hocker: 30, tisch: 35, anker: 55, kanone: 60,
  kokospalme: 110, dschungelbaum: 130, frangipani: 110, farn: 45, efeu: 120 };

/**
 * 4.9.6e-Fix2: Arten ohne Wasserspiegelung (Ebene `NO_MIRROR_LAYER`): Bodendecker und Einrichtung in Innenräumen – im Spiegelbild des Meeres
 * nie zu sehen, kosteten am Steg aber rund 0,5 Mio. Dreiecke im zweiten Durchgang der Planar-Spiegelung.
 */
const NO_MIRROR = new Set<HarborAsset>(['farn', 'efeu', 'krug', 'hocker', 'tisch', 'tresen', 'kerzen', 'kelch', 'kronleuchter', 'wandregal', 'tafel', 'steinkamin', 'werkbank', 'waffenstaender', 'engel', 'lesepult', 'kirchenbank', 'eisentruhe', 'prunktruhe', 'amboss', 'esse', 'buecherregal', 'holzschrank', 'brotkorb', 'backwaren', 'wandfesseln']);

/**
 * 4.9.6e-Fix2: Arten mit Fern-Stufe (Eckpunkt-Bündelung, `clusterLod`): eigene, kleinere Kacheln und ab `range` Metern (Kamera → Kachelrand)
 * das vereinfachte Netz mit demselben Material. Felsen: 6 000 → rund 700 Dreiecke je Stück.
 */
const LOD: Partial<Record<HarborAsset, { tile: number; range: number; grid: number }>> = { fels: { tile: 32, range: 34, grid: 10 } };
/** 4.9.6e-Fix2: kleinere Kacheln für dichte Kleinpflanzen (Farne: 4 700 Dreiecke je Stück, vorher bis ~170 m sichtbar) */
const TILE: Partial<Record<HarborAsset, number>> = { farn: 32 };

export interface PropMesh { mesh: InstancedMesh; near: number; shade: number; lo?: InstancedMesh; lodRange?: number }

/** Instanz-Netze je Art und Kachel (alle Modelle teilen ein Programm: gleiche Karten-Belegung, immer instanziert) */
export function buildProps(parent: Group, models: Map<HarborAsset, ModelPart[]>, places: readonly PropPlace[], tile = 80): PropMesh[] {
  const it = buildPropsSteps(parent, models, places, tile);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
/** 6.0: dasselbe Netz für Netz (Zeitscheiben) */
export function* buildPropsSteps(parent: Group, models: Map<HarborAsset, ModelPart[]>, places: readonly PropPlace[], tile = 80): Generator<void, PropMesh[]> {
  const bins = new Map<string, PropPlace[]>();
  for (const p of places) {
    const near = NEAR[p.kind] ?? 0, t = LOD[p.kind]?.tile ?? TILE[p.kind] ?? tile, key = near ? `${p.kind}|${Math.floor(p.x / t)}|${Math.floor(p.z / t)}` : p.kind;
    (bins.get(key) ?? bins.set(key, []).get(key)!).push(p);
  }
  const out: PropMesh[] = [];
  const loGeo = new Map<ModelPart, ReturnType<typeof clusterLod>>();
  const make = (geo: ModelPart['geo'], part: ModelPart, kind: HarborAsset, key: string, list: PropPlace[]) => {
    const im = new InstancedMesh(geo, part.mat, list.length);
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
    if (NO_MIRROR.has(kind)) im.layers.set(NO_MIRROR_LAYER);
    im.name = `anker:${key}`;
    parent.add(im);
    // 4.9.8a-Polish: im Würfel-Schatten der Laterne nur die nahen Instanzen (`render/lampShadowCull.ts`)
    if (im.castShadow) lampShadowCull.register(im);
    return im;
  };
  for (const [key, list] of bins) {
    const kind = key.split('|')[0] as HarborAsset;
    const lod = NEAR[kind] ? LOD[kind] : undefined;
    for (const part of models.get(kind) ?? []) {
      const im = make(part.geo, part, kind, key, list);
      const e: PropMesh = { mesh: im, near: NEAR[kind] ?? 0, shade: im.castShadow && NEAR[kind] ? SHADE[kind] ?? 0 : 0 };
      if (lod) {
        let g = loGeo.get(part);
        if (!g) { g = clusterLod(part.geo, lod.grid); loGeo.set(part, g); }
        e.lo = make(g, part, kind, key + '|fern', list);
        e.lo.visible = false;
        e.lodRange = lod.range;
      }
      out.push(e);
      yield;
    }
  }
  return out;
}
