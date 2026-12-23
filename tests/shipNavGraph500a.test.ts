// Etappe 5.0a · Wegenetz an Deck auf allen 7 Klassen (Gold-Master-Grundriss)
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { goldMasterLayout, gmOpenOf } from '../src/data/shipGoldMaster';
import { hullFnsOf } from '../src/entities/ship/hullMath';
import { ShipNavGraph, navPlanOf, navClear, deckLevel } from '../src/crew/shipNavGraph';

/** Arbeit beim Aufbau: Abfragen der Decksbreite (jede Prüfung „frei?“ fragt sie einmal) */
let asked = 0;
function graphOf(id: string, cannonTier = 5) {
  const c = SHIP_CLASSES.find((k) => k.id === id)!;
  const gm = goldMasterLayout(c)!;
  const fn = hullFnsOf(c.id);
  const hw = (z: number) => (asked++, 1) * Math.max(0.05, fn.widthAt(z / (c.L / 2))) * c.W / 2;
  return new ShipNavGraph(navPlanOf(gm as never, hw, gmOpenOf(c.id, cannonTier)));
}

describe('ShipNavGraph · alle 7 Klassen', () => {
  for (const c of SHIP_CLASSES) {
    it(`${c.id}: zusammenhängend, frei, Treppen stetig, Lecks über die Luke erreichbar`, () => {
      const g = graphOf(c.id);
      expect(g.nodes.length).toBeGreaterThan(80);
      expect(g.components().sizes.length).toBe(1);
      // Pflicht-Arbeitsplätze
      for (const tag of ['helm', 'below', 'crate', 'breach', 'gun', 'rail', 'lookout'] as const) expect(g.tagged(tag).length, tag).toBeGreaterThan(0);
      const onStair = new Set<number>();
      g.adj.forEach((es, i) => { for (const e of es) if (e.stair) { onStair.add(i); onStair.add(e.to); } });
      for (const n of g.nodes) {
        // jeder Knoten liegt exakt auf der Fläche seiner Zone
        expect(Math.abs(n.y - deckLevel(g.plan, n.x, n.z, n.zone))).toBeLessThan(1e-6);
        // und, außer den Rampenknoten, im Freien (Radius der Figur)
        if (!onStair.has(n.key)) expect(navClear(g.plan, n.x, n.z, n.zone), `${n.zone}:${n.x.toFixed(2)},${n.z.toFixed(2)}`).toBe(true);
      }
      // ebene Kanten bleiben auf einer Höhe, Treppen höchstens 58° steil (Sprung ≤ 0,32 m je 0,2 m)
      g.adj.forEach((es, i) => {
        for (const e of es) {
          const dy = Math.abs(g.nodes[e.to].y - g.nodes[i].y);
          if (e.stair) expect(dy / Math.max(e.len, 1e-6)).toBeLessThan(1.6);
          else expect(dy).toBeLessThan(1e-6);
        }
      });
      // Steuer → jedes Leck in Zone 3: Weg existiert und führt über eine Treppenkante hinunter
      const helm = g.tagged('helm')[0];
      const path: number[] = [];
      for (const [, k] of g.breachNode) {
        expect(g.path(helm, k, path)).toBe(true);
        expect(g.nodes[path[path.length - 1]].zone).toBe(3);
        let stairs = 0;
        for (let i = 1; i < path.length; i++) if (g.adj[path[i - 1]].some((e) => e.to === path[i] && e.stair)) stairs++;
        expect(stairs).toBeGreaterThanOrEqual(3);
      }
      // Lecks: jedes Socket der Klasse hat einen Arbeitsplatz
      expect(g.breachNode.size).toBe(g.plan.posts.breaches.length);
    });
  }

  it('Kanonen-Drills nur an offenen Pforten: weniger Stückpforten offen → weniger Kanonenplätze', () => {
    const full = graphOf('fregatte', 5).tagged('gun').length;
    const few = graphOf('fregatte', 1).tagged('gun').length;
    expect(few).toBeLessThan(full);
    expect(few).toBeGreaterThan(0);
  });

  it('Aufbau ist schnell genug für einen Klassenwechsel (Arbeit gezählt statt Wanduhr: die läuft unter Last der ganzen Suite davon)', () => {
    asked = 0;
    const g = graphOf('leviathan');
    expect(g.nodes.length).toBeGreaterThan(80);
    expect(asked).toBeLessThan(160000);
  });
});
