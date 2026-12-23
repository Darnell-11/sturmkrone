// Inseln 6.0 – der ganze Aufbau einer Insel (ohne Ankerglück) als EIN Iterator: Höhenfeld, Stege, Bauten, Landmarken, Bewuchs, Geländenetz, Fahnen, Lichter.
// Die Seewelt (`SeaWorld.islandStages`) und die Prüfungen (`tests/islands600.test.ts`) rufen genau denselben Code. Reine Lage-Daten (Hindernisse, Stege,
// Feuerstellen, Dörfer, Wachrunden) landen in `Sink600`; nichts hängt davon ab, ob Modelle schon geladen sind oder welche Grafikstufe läuft.
import type { Group, Mesh } from 'three';
import type { IslandDef, IslandStyle } from '../../data/regions';
import { SITES } from '../../data/settlements';
import type { GlowPlaced } from '../../render/glow';
import { coastK, IslandGround, type Pier, type WalkIsland } from '../islandGround';
import { OUTPOST_PIER } from '../islandBlueprint';
import { plantFactionBanners } from '../factionBanners';
import { buildSiteSteps } from '../settlement';
import type { Scatter } from '../vegetation';
import { kaiserApproachSteps } from '../../raid/kaiserApproach';
import { finish600, kindSteps, open600, pier600, wildSteps, type Comp600 } from './compose600';
import { SHELF_END } from './form600';
import { island600Steps } from './island600';
import { polyDist } from './plan600';
import type { Prop600 } from './props600';

interface P3 { x: number; y: number; z: number }
export interface Sink600 {
  piers: Pier[]; campfires: P3[]; chimneys: P3[]; smokeVents: P3[];
  villages: Map<string, { x: number; z: number; r: number }>;
  patrols: Map<string, { x: number; z: number }[][]>;
}
export const emptySink = (): Sink600 => ({ piers: [], campfires: [], chimneys: [], smokeVents: [], villages: new Map(), patrols: new Map() });

export interface Opts600 {
  def: IslandDef; style: IslandStyle;
  /** begehbare Insel (Weltkoordinaten): bekommt Laufhöhe, Einebnungen, Hindernisse, Laufflächen */
  walk: WalkIsland;
  piers: readonly Pier[];
  /** Wurzel der Insel (Lage = Inselmitte); `keep` = Netze, die beim Verschmelzen eigene Netze bleiben */
  group: Group; keep: Set<Mesh>;
  veg: Scatter;
  /** Dichte von Gras, Blumen und Kieseln (Grafikstufe) */
  density: number;
  sink: Sink600;
  lap?: (label: string) => void;
}
export interface Done600Island {
  /** höchste Stelle des Geländes */
  top: number;
  props: Prop600[]; flags: Mesh[];
  glows: GlowPlaced[][];
  trees: P3[]; bushes: P3[];
  comp: Comp600;
}

interface Turf { g: { n: number; x0: number; cell: number }; veg: Int8Array }
/** Bewuchs für die Ortskarte, gemittelt auf höchstens 240 Punkte je Seite (das volle Raster einer Großinsel wären 370 KB); ohne Wiese eine leere Fläche */
function mapTurf(t: Turf | undefined): NonNullable<WalkIsland['turf']> {
  if (!t) return { n: 2, x0: -1e5, cell: 2e5, v: new Int8Array(4).fill(-90) };
  const { n: N, x0, cell } = t.g, q = Math.max(1, Math.ceil(N / 240)), n = Math.floor(N / q), v = new Int8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0;
    for (let b = 0; b < q; b++) for (let a = 0; a < q; a++) s += t.veg[(j * q + b) * N + i * q + a];
    v[j * n + i] = s / (q * q);
  }
  return { n, x0: x0 + ((q - 1) / 2) * cell, cell: cell * q, v };
}

export function* build600Steps(o: Opts600): Generator<void, Done600Island> {
  const { def, style, walk, group, keep, sink } = o, X = def.x, Z = def.z, site = def.site ? SITES[def.site] : null, lap = o.lap ?? (() => {});
  /** Bodenhöhe in Inselkoordinaten – dieselbe Rechnung wie beim Laufen */
  const solo = new IslandGround();
  solo.add(walk);
  // Bauplan (Berge, Klippen, Landmarken, Pfade) und EIN Höhenfeld für Netz, Laufhöhe und Bodenkontakt. Die Bauten ebnen ihre Standflächen direkt darin
  // ein (`walk.addPad`); das Geländenetz entsteht danach aus dem Endstand
  const I = yield* island600Steps(def, style, walk, solo, o.piers), hAt = (x: number, z: number) => { const y = solo.height(X + x, Z + z); return y > -9 ? y : -2; };
  const top = I.form.top, W = (p: P3): P3 => ({ x: X + p.x, y: p.y, z: Z + p.z }), glows: GlowPlaced[][] = [];
  walk.pads = []; walk.decks = [];
  lap('1 Höhenfeld');
  yield;
  // Bauten, Landmarken, Klippen, Bäume und Kleinteile stehen als Lage-Daten im Aufsteller und erscheinen über das gemeinsame Instanz-Feld
  const c = open600({ group, def, style, walk, hAt, keep, veg: o.veg, density: o.density, I });
  if (def.kind === 'harbor' && !site) {
    // Außenposten-Hafen (Häfen mit Siedlung bauen ihren Kai selbst): der Steg setzt an der echten Wasserlinie an
    const a = Math.atan2(-X, -Z), fx = Math.sin(a), fz = Math.cos(a), e = def.r * coastK(walk.coast, Math.atan2(fz, fx)), { from, to } = OUTPOST_PIER;
    const solid = pier600(c, fx * (e + from), fz * (e + from), a, to - from - 2.5);
    for (let d = -4; d < to; d += 2) c.occ.add({ x: X + fx * (e + d), z: Z + fz * (e + d), r: 2.6 });
    sink.piers.push({ ax: X + fx * (e + from), az: Z + fz * (e + from), bx: X + fx * (e + to), bz: Z + fz * (e + to), hw: 1.5, y: 1.45 });
    for (const [pr, ox, oz] of solid ?? []) walk.blockers.push({ x: X + fx * (e + from + oz) + fz * ox, z: Z + fz * (e + from + oz) - fx * ox, r: pr });
  }
  if (site) {
    // Dörfer, Höfe, Türme und Ruinen nach Siedlungsplan
    const b = yield* buildSiteSteps({ group, keep, def, site, biome: c.biome, walk, hAt, veg: o.veg, c600: c });
    sink.smokeVents.push(...b.vents);
    sink.campfires.push(...b.fires.map(W)); sink.chimneys.push(...b.chimneys.map(W));
    sink.piers.push(...b.piers);
    sink.villages.set(def.id, b.village);
    glows.push(b.glows);
  } else {
    yield* kindSteps(c);
    if (c.patrols.length) sink.patrols.set(def.id, c.patrols.map((rt) => rt.map((p) => ({ x: X + p.x, z: Z + p.z }))));
    const f = I.plan.focus;
    if ((def.kind === 'quiet' || def.kind === 'harbor') && !def.skerry && f) sink.villages.set(def.id, { x: X + f.x, z: Z + f.z, r: Math.max(14, f.r) });
  }
  lap('2 Bauten');
  if (def.kaiser) yield* kaiserApproachSteps(c);
  yield* wildSteps(c);
  lap('3 Landmarken, Klippen, Bewuchs');
  // Geländenetz aus dem Endstand des Höhenfelds (alle Standflächen, Pfade und Spalten sind eingearbeitet)
  let turf: Turf | undefined;
  for (const m of yield* I.meshSteps(style)) { group.add(m); keep.add(m); turf ??= m.userData.turf as Turf | undefined; }
  // Ufer der Spalten auf die endgültige Bodenkante setzen
  for (const f of c.late) yield* f((x, z) => { const y = I.form.at(x, z); return y < SHELF_END ? -Infinity : y; }, I.soil!);
  I.soil = undefined;
  walk.turf = mapTurf(turf); walk.trails = I.form.paths;
  yield;
  plantFactionBanners(group, def, walk, hAt, keep, (x, z) => (c.roads ?? []).every((q) => polyDist(q.pts, x, z) > q.w / 2 + 1));
  yield;
  const done = yield* finish600(c);
  if (c.lava.length) walk.lava = c.lava.map(({ pts, w, pool }) => ({ pts, w, pool }));
  for (const m of [...done.lava, ...done.flags]) { group.add(m); keep.add(m); }
  sink.campfires.push(...done.fires.map(W)); sink.chimneys.push(...done.smokes.map(W)); sink.smokeVents.push(...c.vents.map(W));
  glows.push(done.glows);
  lap('4 Geländenetz');
  return { top, props: c.P.props, flags: done.flags, glows, trees: c.trees.map(W), bushes: c.bushes.map(W), comp: c };
}
