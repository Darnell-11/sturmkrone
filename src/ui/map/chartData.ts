// 6.0 – Weltdaten in Kartendaten übersetzen: aus Insel, Küstenform und Topografie wird die schlanke Beschreibung für den Seekarten-Zeichner.
// Rein (kein three.js, kein DOM); das Ergebnis ist strukturiert kopierbar und geht unverändert in den Worker.
import type { IslandDef, IslandStyle } from '../../data/regions';
import { FACTIONS, SECTORS } from '../../data/factions';
import { RINGS } from '../../data/worldRings';
import { isTravelPort } from '../../world/fastTravel';
import { coastK, type WalkIsland } from '../../world/islandGround';
import type { MapTopo, ShapeLike } from './mapMarks';
import type { ChartData, ChartIsle, ChartSea, IsleTone } from './chartArt';

const TONE: Record<IslandStyle, IsleTone> = { tropisch: 'jade', nebel: 'gruen', nord: 'nord', glut: 'vulkan', sturm: 'gruen', schlund: 'vulkan', festland: 'gruen', klippe: 'gruen', kreide: 'kreide', atoll: 'sand', weinland: 'sand' };
export const toneOf = (style: IslandStyle | undefined): IsleTone => (style ? TONE[style] : 'jade');

/** Küste als Vieleck relativ zur Mitte (Meter) */
export function coastFlat(shape: ShapeLike | undefined, r: number, n: number): Float32Array {
  const o = new Float32Array(n * 2), base = shape?.base ?? shape?.r ?? r;
  for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, e = shape?.coast ? base * coastK(shape.coast as WalkIsland['coast'], a) : base; o[k * 2] = Math.cos(a) * e; o[k * 2 + 1] = Math.sin(a) * e; }
  return o;
}

/** Bildzeichen einer kartierten Insel */
export function markOf(d: IslandDef): ChartIsle['mark'] {
  if (d.kaiser || d.kind === 'citadel' || d.marine === 'hq') return 'zitadelle';
  if (d.kind === 'marinefort') return 'feste';
  if (d.kind === 'lighthouse') return 'turm';
  if (d.kind === 'town' || (d.mega && isTravelPort(d.kind))) return 'stadt';
  if (d.kind === 'harbor') return 'hafen';
  if (d.kind === 'ruin') return 'ruine';
  if (d.kind === 'camp' || d.kind === 'boss') return 'lager';
  return d.site ? 'dorf' : null;
}

const cache = new Map<string, ChartIsle>();
/** Insel der Seekarte (Form einmal je Insel gerechnet, nur `known` wechselt) */
export function chartIsleOf(d: IslandDef, known: boolean, shape: ShapeLike | undefined, topo: MapTopo | undefined, style: IslandStyle | undefined): ChartIsle {
  let c = cache.get(d.id);
  if (!c || (!c.coast.length && shape)) {
    const cross: number[] = [];
    for (const f of topo?.rifts ?? []) for (const [bx, bz] of f.cross) {
      // Richtung quer zur Spalte: aus dem nächstgelegenen Teilstück
      let dx = 0, dz = 1, best = Infinity;
      for (let m = 1; m < f.pts.length; m++) {
        const [ax, az] = f.pts[m - 1], [ex, ez] = f.pts[m], mx = (ax + ex) / 2 - bx, mz = (az + ez) / 2 - bz, q = mx * mx + mz * mz;
        if (q < best) { best = q; const l = Math.hypot(ex - ax, ez - az) || 1; dx = -(ez - az) / l; dz = (ex - ax) / l; }
      }
      cross.push(bx, bz, dx, dz, f.w * 0.5 + 6);
    }
    c = {
      id: d.id, x: d.x, z: d.z, r: d.r, known, tone: toneOf(style ?? d.biome), coast: coastFlat(shape, d.r, d.mega || d.kaiser || (shape?.coast as { lut?: unknown } | undefined)?.lut ? 160 : 72),
      hills: (topo?.hills ?? []).flatMap((h) => [h.x, h.z, h.r, h.h]), rifts: (topo?.rifts ?? []).map((f) => ({ kind: f.kind, w: f.w, pts: f.pts.flatMap((p) => [p[0], p[1]]) })), cross,
      piers: (topo?.piers ?? []).flatMap((p) => [p.ax, p.az, p.bx, p.bz]), mega: d.mega, kaiser: d.kaiser, skerry: d.skerry, mark: markOf(d),
    };
    cache.set(d.id, c);
  }
  return c.known === known ? c : { ...c, known };
}

export const CHART_POWERS = SECTORS.map((s) => ({ name: FACTIONS[s.factionId].name, color: FACTIONS[s.factionId].color, from: s.fromDeg, to: s.toDeg }));
export const CHART_RINGS = RINGS.map((r) => ({ ring: r.ring, name: r.name.split(' · ')[0], from: r.from, to: r.to }));

export function chartDataOf(isles: ChartIsle[], o: { zones?: readonly { x: number; z: number; r: number }[]; own: { x: number; z: number }; seas?: ChartSea[]; sectors: boolean; seaNames: boolean; horizon?: boolean }): ChartData {
  return {
    isles, zones: (o.zones ?? []).map((q) => ({ x: q.x, z: q.z, r: q.r })), own: { x: o.own.x, z: o.own.z }, seas: o.seas ?? [], powers: CHART_POWERS, rings: CHART_RINGS,
    sectors: o.sectors, seaNames: o.seaNames, horizon: !!o.horizon,
  };
}
