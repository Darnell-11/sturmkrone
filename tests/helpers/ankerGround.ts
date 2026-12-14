// Patch 4.9.8b – der Boden von Ankerglück offline wie im Spiel: echte `IslandGround` mit Feld, Hindernissen, Decks, Dächern, Stegen und
// Steg-Hindernissen aus dem Offline-Bau (`ankerBuild.ts`). Grundlage der Inselleben-Prüfungen (Wege, Plätze, Sitze, Unterstände).
import { IslandGround } from '../../src/world/islandGround';
import { islandBlueprint, townPiers, walkOf } from '../../src/world/islandBlueprint';
import { REGIONS } from '../../src/data/regions';
import type { AnkerBuilt } from './ankerBuild';

export const ANKER_OX = 0, ANKER_OZ = 160;

export function ankerGround(A: AnkerBuilt): IslandGround {
  const def = REGIONS.flatMap((r) => r.islands).find((i) => i.id === 'ankerglueck')!;
  const walk = walkOf(islandBlueprint(def, 0, REGIONS));
  walk.blockers.push(...A.sink.blockers);
  walk.decks = A.sink.decks;
  walk.roofs = A.sink.roofs;
  const g = new IslandGround();
  g.islands.push(walk);
  g.piers = townPiers(def);
  g.pierBlockers.push(...A.pierBlockers);
  return g;
}

/** Laufhöhe (Inselkoordinaten) mit Höhenhinweis der Füße */
export const heightAt = (g: IslandGround, lx: number, lz: number, y?: number) => g.height(ANKER_OX + lx, ANKER_OZ + lz, y);

/** Wie weit schiebt die Kollision eine Figur mit Radius r an (lx, lz) weg (m)? 0 = frei */
export function pushAt(g: IslandGround, lx: number, lz: number, r = 0.3, y?: number): number {
  const x = ANKER_OX + lx, z = ANKER_OZ + lz, c = g.constrain(x, z, r, y);
  return Math.hypot(c.x - x, c.z - z);
}
