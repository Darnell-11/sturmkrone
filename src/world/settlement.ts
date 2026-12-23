import type { Group, Mesh } from 'three';
import type { IslandDef } from '../data/regions';
import type { SiteDef } from '../data/settlements';
import { ringZone } from '../data/kaiserIslands';
import { coastK, type Blocker, type WalkIsland } from './islandGround';
import type { GlowPlaced } from '../render/glow';
import { type Biome, type Scatter, type Spot } from './vegetation';
import { frucht } from './islands600/flora600';
import { hashId, seeded } from './waves';
import { siteFrame, stegLength, stegPlacement } from './islandBlueprint';
import { buildRiftsSteps } from './megaRifts';
import { pier600, type Comp600 } from './islands600/compose600';
import { looseClear, plotOf } from './islands600/place600';
import { dense, laneGap, routeSteps, Solids, type Lane } from './islands600/route600';
import { set600 } from './islands600/sets600';
import { roadSteps } from './islands600/road600';
import { grassAt, hits, onPath, plantRock } from './islands600/wild600';

export interface SiteBuild {
  /** Feuerstellen und Leuchtfeuer (Inselkoordinaten, y = Welt-Höhe) */
  fires: Spot[];
  /** Schornsteine (Inselkoordinaten, y = Welt-Höhe) */
  chimneys: Spot[];
  /** Lampen, Fackeln und Feuer für Lichtschein und Flammen (Inselkoordinaten) */
  glows: GlowPlaced[];
  /** Stege als Strecke in Weltkoordinaten (Schiffskollision) */
  piers: { ax: number; az: number; bx: number; bz: number; hw: number; y: number }[];
  /** Hauptsiedlung: hier schlendern die Bewohner (Weltkoordinaten) */
  village: { x: number; z: number; r: number };
  /** Dampf aus Lavaspalten (Weltkoordinaten) */
  vents: { x: number; y: number; z: number }[];
}

export interface SiteOpts {
  group: Group;
  /** Netze, die beim Verschmelzen eigene Netze bleiben */
  keep: Set<Mesh>;
  def: IslandDef;
  site: SiteDef;
  biome: Biome;
  walk: WalkIsland;
  /** Bodenhöhe in Inselkoordinaten */
  hAt: (x: number, z: number) => number;
  veg: Scatter;
  /** 6.0: Aufsteller der Insel – Bauten als Instanzen aus dem Insel-Kit und den Hafen-Modellen, Bewuchs über `wild600.ts` */
  c600: Comp600;
}

const RAD = Math.PI / 180;
/** steht am Platz oder über der Straße (Mauern, Tore, Hochburgen, Brunnen, Denkmäler): die Straße richtet sich nach ihnen, nicht umgekehrt. Zäune öffnen sich */
const ON_ROAD = new Set(['torhaus', 'zinnenmauer', 'zinnenturm', 'brunnen', 'statue', 'bergfried', 'pagode', 'leuchtturm', 'zaun', 'mauer']);
/** Wohnhäuser: vor der Tür ist der Boden festgetreten */
const HOUSES = new Set(['holzhuette', 'steinhaus', 'gasthaus', 'scheune', 'stelzenhuette']);


/** Dasselbe in Teilschritten (Streaming, Phase 4.3A): gibt nach jedem Bauwerk, jedem Weg und vor dem Bewuchs ab; das Ergebnis ist dasselbe */
export function* buildSiteSteps(o: SiteOpts): Generator<void, SiteBuild> {
  const { group, def, site, walk, hAt, veg, c600 } = o;
  const rnd = seeded(hashId(def.id) ^ 0x51f7a3);
  const r = def.r;
  const E = (a: number) => r * coastK(walk.coast, a);
  const occ = c600.occ;
  /** Kornfeld: sechs gehackte Furchen im Boden, darauf goldene Halme in Reihen (instanziert, wiegen sich im Wind) */
  const field = (len: number, x: number, z: number, yaw: number) => {
    const c0 = Math.cos(yaw), s0 = Math.sin(yaw);
    for (let i = 0; i < 6; i++) {
      const lz0 = -3.75 + i * 1.5;
      for (let d = 0.4; d < len - 0.4; d += 0.42) {
        const lx = -len / 2 + d + (rnd() - 0.5) * 0.24, lz = lz0 + (rnd() - 0.5) * 0.5, fx = x + lx * c0 + lz * s0, fz = z - lx * s0 + lz * c0, k = 0.9 + rnd() * 0.25;
        if (Math.floor(d / 0.42) % 2 === 0) c600.I.form.tread(fx, fz, 0.95, 0.85);
        veg.add(frucht('weizen', Math.floor(rnd() * 3)), fx, hAt(fx, fz) - 0.03, fz, rnd() * 6, 0.9 + rnd() * 0.3, 0.85 + rnd() * 0.3, 0, 0, k * 0.95);
      }
    }
    // auf dem Feld wächst nichts Fremdes
    for (let d = -len / 2; d <= len / 2; d += 3) for (const lz of [-2.6, 0, 2.6]) occ.add({ x: def.x + x + d * c0 + lz * s0, z: def.z + z - d * s0 + lz * c0, r: 2.2 });
  };
  const out: SiteBuild = { fires: [], chimneys: [], glows: [], piers: [], village: { x: def.x, z: def.z, r: r * 0.5 }, vents: [] };
  const block = (b: Blocker) => { walk.blockers.push(b); occ.add(b); };

  // Spalten zuerst (Mega-Inseln): ihre Sohle gewinnt gegen spätere Einebnungen, ihre Sperren halten Bauten und Bewuchs fern
  if (site.rifts?.length) {
    const rb = yield* buildRiftsSteps({ group, def, walk, rifts: site.rifts, hAt, late: c600.late, block, rnd, place: c600.P, keep: o.keep, style: c600.style, inland: (x, z) => c600.I.form.at(x, z, c600.I.form.q) });
    out.glows.push(...rb.glows);
    out.vents.push(...rb.vents);
  }

  /** Straßen des Plans; Punkte, die über die Küste hinausragen, liegen am Strand */
  const lanes: Lane[] = site.roads.map((rd) => ({ w: rd.w, pts: rd.pts.map(([x, z]): [number, number] => { const d = Math.hypot(x, z), lim = E(Math.atan2(z, x)) * 0.95; return d > lim ? [(x / d) * lim, (z / d) * lim] : [x, z]; }) }));
  // Kleinteile und Zaunstücke, die auf der Fahrbahn lägen, entfallen: so öffnet sich jeder Zaun an der Straße
  c600.P.host.road = lanes.length ? (p) => laneGap(lanes, p) : undefined;

  for (const [ci, c] of site.clusters.entries()) {
    // Mittelpunkt und Ausrichtung der Siedlung: „vorn“ zeigt von der Inselmitte weg (zur Küste); dieselbe Rechnung wie im Blueprint (Stege)
    const frame = siteFrame(c, r, walk.coast);
    const { cx, cz, phi } = frame;
    const cs = Math.cos(phi), sn = Math.sin(phi);
    c600.clear.push({ x: cx, z: cz, r: c.clear });
    if (ci === 0) out.village = { x: def.x + cx, z: def.z + cz, r: Math.max(14, c.clear * 0.8) };

    for (const it of c.items) {
      yield;
      const lx = cx + it.x * cs + it.z * sn, lz = cz - it.x * sn + it.z * cs, yaw = phi + (it.yaw ?? 0) * RAD;
      if (it.t === 'steg') {
        // Steg aus dem Insel-Kit: seitlich um x versetzt, beginnt 3 m vor der Wasserlinie und läuft in Blickrichtung hinaus (`stegPlacement`); 22 m länger als
        // in den Daten (2.9.90): weiter draußen liegt man freier und legt leichter ab
        const { x, z, dx, dz } = stegPlacement(frame, it.x, it.yaw, r, walk.coast), len = stegLength(it.len);
        out.piers.push({ ax: def.x + x, az: def.z + z, bx: def.x + x + dx * (len + 2.5), bz: def.z + z + dz * (len + 2.5), hw: 1.5, y: 1.45 });
        // unter und neben den Bohlen wächst nichts und liegt kein Fels
        for (let s = -6; s <= len; s += 2) occ.add({ x: def.x + x + dx * s, z: def.z + z + dz * s, r: 2.6 });
        for (const [pr, ox, oz] of pier600(c600, x, z, yaw, len) ?? []) block({ x: def.x + x + ox * dz + oz * dx, z: def.z + z - ox * dx + oz * dz, r: pr });
        continue;
      }
      if (it.t === 'feld') { field(it.len ?? 8, lx, lz, yaw); continue; }
      const S = set600(it.t, rnd, it.len, c600.style, c600.look, it.v);
      if (!S) continue;
      // die Bausteine sind teils größer als die alten Häuser der Pläne: überschneiden sie sich, rückt der spätere Bau auf den nächsten freien Fleck
      // auf Kaiser-Inseln bleibt er dabei auf seiner Seite der Mauern (sonst stünde er abgeschnitten zwischen Mauer und Graben)
      const zone = def.kaiser && HOUSES.has(it.t) ? ringZone(def, lx, lz) : -2, offRoad = lanes.length > 0 && !ON_ROAD.has(it.t);
      const at = c600.P.room(S, lx, lz, yaw, 21, zone > -2 || offRoad ? (px, pz) => (zone < -1 || (zone < 0 ? ringZone(def, px, pz) >= 0 : ringZone(def, px, pz) === zone)) && (!offRoad || (S.pad ? laneGap(lanes, plotOf(S, px, pz, yaw)) > 0.6 : looseClear(S, px, pz, yaw, (p) => laneGap(lanes, p)))) : undefined);
      if (!at) continue;
      c600.P.set(S, at[0], at[1], yaw);
      if (S.pad && HOUSES.has(it.t)) c600.I.form.tread(at[0] + Math.sin(yaw) * (S.pad[1] * 0.5 + 0.8), at[1] + Math.cos(yaw) * (S.pad[1] * 0.5 + 0.8), 2.2, 0.9);
    }
  }

  // Wege: festgetretene Erde steckt im Gelände (`form600.tread`); Pflaster und Marmor sind gebaute Fahrbahnen mit Bordsteinen (`road600.ts`)
  {
    c600.P.host.road = undefined;
    // die Bauten stehen: Straßen um Mauern und Häuser herum durch die Tore legen
    const routed = yield* routeSteps({ lanes, solids: new Solids(walk.blockers, def.x, def.z), hAt, sunk: c600.P.host.sunk, placed: c600.P.placed });
    c600.roads = routed;
    const lines: { pts: [number, number][]; w: number; paved: boolean; marble: boolean }[] = [];
    for (const road of routed) {
      yield;
      const pts = road.pts, surface = site.roads[road.plan].surface, paved = surface === 'stein' || surface === 'marmor';
      lines.push({ pts, w: road.w, paved, marble: surface === 'marmor' });
      // Umwege: auch dort ist der Boden festgetreten
      if (road.pts !== lanes[road.plan].pts) for (const [x, z] of dense(pts, 2.5)) c600.I.form.tread(x, z, road.w * 0.62, 1);
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
        for (let k = 0; k <= n; k++) occ.add({ x: def.x + ax + (bx - ax) * (k / n), z: def.z + az + (bz - az) * (k / n), r: road.w / 2 + 0.3 });
      }
    }
    // erst wenn alle Straßen als belegt gelten, kommen Allee-Bäume, Laternen und der Bewuchs der Ränder
    for (const l of lines) {
      if (l.paved) { yield* roadSteps(c600, group, o.keep, l.pts, l.w, l.marble, !!def.kaiser || l.w >= 4); continue; }
      let q = 0;
      for (let i = 0; i < l.pts.length - 1; i++) {
        const [ax, az] = l.pts[i], [bx, bz] = l.pts[i + 1], len = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let d = 0; d < len; d += 1.1) for (const sd of [-1, 1]) {
          if ((++q & 31) === 0) yield;
          const at = (e: number): [number, number] => [ax + ((bx - ax) * d) / len + nx * sd * e, az + ((bz - az) * d) / len + nz * sd * e];
          if (rnd() < 0.05) { const [x, z] = at(l.w / 2 + 0.75 + rnd() * 0.6); if (hAt(x, z) > 0.9 && !hits(c600, x, z, 0.3) && !onPath(c600, x, z)) plantRock(c600, x, z, 0.16 + rnd() * 0.24); }
          for (let k = 0; k < 2; k++) if (c600.rg() < 0.75 * c600.density) { const [x, z] = at(l.w / 2 + 0.2 + c600.rg() * 1.1); if (hAt(x, z) > 0.95) grassAt(c600, x, z, 0.9); }
        }
      }
    }
  }

  // Bäume und Findlinge der Wildnis halten Abstand: Kronen und Blöcke sind breiter als ihr Mittelpunkt
  for (const q of c600.roads ?? []) for (const [x, z] of dense(q.pts, 2)) occ.add({ x: def.x + x, z: def.z + z, r: q.w / 2 + (q.w >= 4 ? 1.7 : 1.1) });

  // Bewuchs, Felsen, Klippen und Landmarken folgen für alle Inseln in `wildSteps` (islands600/compose600.ts)
  return out;
}
