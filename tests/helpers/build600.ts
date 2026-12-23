// Prüf-Helfer: baut eine Insel mit demselben Code wie das Spiel (ohne Grafikkarte, ohne geladene Modelle) und liefert Lage-Daten und Höhen.
import './domStub';
import { Group, type Mesh } from 'three';
import { REGIONS, type IslandDef } from '../../src/data/regions';
import { islandBlueprint, styleOfDef, walkOf } from '../../src/world/islandBlueprint';
import { IslandGround, type WalkIsland } from '../../src/world/islandGround';
import { Scatter } from '../../src/world/vegetation';
import { build600Steps, emptySink, type Done600Island, type Sink600 } from '../../src/world/islands600/build600';

export const allIslands = (): IslandDef[] => REGIONS.flatMap((r) => r.islands).filter((d) => d.kind !== 'town');
export interface Built600 { def: IslandDef; walk: WalkIsland; sink: Sink600; done: Done600Island; group: Group; ground: IslandGround; /** Boden in Inselkoordinaten wie beim Laufen */ hAt: (x: number, z: number) => number; steps: number; ms: number; worst: number }

export function buildIsland(def: IslandDef, density = 0): Built600 {
  const bp = islandBlueprint(def, 0, REGIONS), walk = walkOf(bp), sink = emptySink(), group = new Group(), keep = new Set<Mesh>();
  const it = build600Steps({ def, style: styleOfDef(def, REGIONS), walk, piers: bp.piers, group, keep, veg: new Scatter(), density, sink });
  const t0 = performance.now(); let steps = 0, worst = 0, last = t0;
  for (;;) {
    const s = it.next(), n = performance.now();
    worst = Math.max(worst, n - last); last = n; steps++;
    if (s.done) {
      const ground = new IslandGround();
      ground.add(walk);
      for (const p of sink.piers) ground.piers.push(p);
      ground.touchPiers();
      return { def, walk, sink, done: s.value, group, ground, hAt: (x, z) => ground.height(def.x + x, def.z + z), steps, ms: n - t0, worst };
    }
  }
}
