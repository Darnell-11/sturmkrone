// Karten-Tests: Vermessungs-Quelle einer Insel wie im Spiel (`MapDesk.planSource`), nur ohne Netze. Die Hindernisse kommen aus dem
// Inselbau selbst (`build600.ts`, derselbe Code wie im Spiel – eine Aufnahme veraltet bei jeder Änderung an einer Insel) bzw. für Ankerglück aus dem
// Offline-Bau der Stadt (`ankerBuild.ts`).
import { buildIsland } from './build600';
import { REGIONS } from '../../src/data/regions';
import { SITES } from '../../src/data/settlements';
import type { PlanSource } from '../../src/ui/map/islandPlan';
import { islandBlueprint, piersOf, walkOf } from '../../src/world/islandBlueprint';
import { IslandGround, type Blocker, type WalkIsland } from '../../src/world/islandGround';
import { pointAt, polyLength } from '../../src/world/riftMath';

export const MAP_ISLANDS = REGIONS.flatMap((r) => r.islands);
/** Prüf-Inseln quer durch alle Bauarten: Lager, Dorf, Handel, Themen-Insel, Vulkan, Grenzfestung, zwei Hauptstädte, eine Mega-Insel, eine Ruinen- und eine Windmühlen-Insel, zwei Kaiser-Zitadellen */
const CHECKED = ['nebelhafen', 'eichenhain', 'graueklippe', 'moewennest', 'muschelruh', 'glutberg', 'grenzwacht_suedwall', 'albion', 'oranjehaven', 'kronenklippe', 'versunkenekrone', 'boisroyal', 'britannia', 'tenkoku'];
const built = new Map<string, Blocker[]>(), boden = new Map<string, Pick<WalkIsland, 'lava' | 'turf' | 'trails'>>();
export const recordedIds = (): string[] => CHECKED;

/** Hindernisse der gebauten Insel in Weltkoordinaten */
export function recordedBlockers(id: string): Blocker[] {
  let b = built.get(id);
  if (!b) { const def = MAP_ISLANDS.find((d) => d.id === id); const w = CHECKED.includes(id) && def ? buildIsland(def).walk : null; if (w) boden.set(id, { lava: w.lava, turf: w.turf, trails: w.trails }); built.set(id, (b = w?.blockers ?? [])); }
  return b;
}

export function planSourceOf(id: string, blockers: Blocker[] = recordedBlockers(id)): PlanSource {
  const i = MAP_ISLANDS.findIndex((d) => d.id === id), def = MAP_ISLANDS[i], bp = islandBlueprint(def, i, REGIONS), walk = walkOf(bp), site = def.site ? SITES[def.site] : null;
  walk.blockers.push(...blockers); if (blockers.length) Object.assign(walk, boden.get(id));
  const G = new IslandGround();
  G.islands.push(walk);
  const pt = { x: 0, z: 0, dx: 0, dz: 0 };
  return {
    def, walk, height: (x, z) => G.islandHeight(walk, x, z, true, false), built: blockers.length > 0, site, piers: piersOf(def, bp.coast),
    rifts: (site?.rifts ?? []).map((r) => { const L = polyLength(r.pts); return { kind: r.kind, w: r.w, pts: r.pts, cross: r.cross.map((c): [number, number] => { pointAt(r.pts, c * L, pt); return [pt.x, pt.z]; }) }; }),
  };
}
