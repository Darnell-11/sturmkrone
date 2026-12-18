// 4.9.8c-6 Palast-Kajüten: Waffenständer im Wandfeld zwischen zwei Pilastern, Kronleuchter am Deckenbalken
import { describe, expect, it } from 'vitest';
import mounts from '../src/data/gm/cosmetic_mounts.json';
import { CABIN_PILASTER, CHANDELIER, chandelierHook, rackBay, RACK_HALF } from '../src/entities/ship/cosmeticFit';

const PALACE_CLASSES = ['fregatte', 'galeone', 'linienschiff', 'leviathan'] as const;
/** Deckshöhe D der Kajüte je Klasse (gemessen im Spiel, `ShipModel.deckY`); die Decken-Daten sind absolut */
const DECK_Y: Record<(typeof PALACE_CLASSES)[number], number> = { fregatte: 3.821, galeone: 4.285, linienschiff: 6.198, leviathan: 7.173 };
type Ceiling = { z: number; y: number; beams?: number[] };
const ceilingOf = (id: string) => (mounts as unknown as Record<string, { ceiling?: Ceiling }>)[id]?.ceiling;

describe('Palast-Kajüte 4.9.8c-6', () => {
  it('Wandfeld: der Waffenständer berührt keinen Pilaster und bleibt in seinem Bereich', () => {
    const P = CABIN_PILASTER;
    // Maße der vier Großschiffe (zB, Bereich zwischen Bücherregal und Anrichte, Wunschplatz)
    const cases: [number, number, number, number][] = [
      [-10.04, -15.572, -14.373, -14.8], [-12.12, -19.06, -16.755, -18.29],
      [-15.24, -24.292, -21.229, -23.066], [-19.4, -31.268, -26.882, -29.913],
    ];
    for (const [zB, lo, hi, want] of cases) {
      const bay = rackBay(zB, lo, hi, want);
      expect(bay).not.toBeNull();
      const s = Math.min(1.3, bay!.len / (2 * RACK_HALF));
      const z0 = bay!.z - RACK_HALF * s, z1 = bay!.z + RACK_HALF * s;
      expect(z0).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(z1).toBeLessThanOrEqual(hi + 1e-9);
      for (let k = 0; k < 30; k++) {
        const pz = zB - P.first - P.step * k;
        expect(z1 <= pz - P.half || z0 >= pz + P.half).toBe(true);
      }
      expect(s).toBeGreaterThan(0.75);
    }
  });

  it('Kronleuchter hängt an einem echten Balken und lässt Kopffreiheit', () => {
    // Kronleuchter und Kriegstisch erst ab 9 m Raumlänge (die Fregatte bekommt Thron und Waffenständer)
    for (const id of PALACE_CLASSES.filter((k) => k !== 'fregatte')) {
      const c = ceilingOf(id);
      expect(c?.beams?.length).toBeGreaterThan(2);
      const zs = c!.beams!;
      const mid = (zs[0] + zs[zs.length - 1]) / 2;
      const hook = chandelierHook(id, mid)!;
      expect(zs).toContain(hook.z);
      expect(Math.abs(hook.z - mid)).toBeLessThanOrEqual(0.61);
      const room = hook.y - DECK_Y[id];
      const cs = Math.min(CHANDELIER.sMax, Math.max(CHANDELIER.sMin, (room - CHANDELIER.headroom) / CHANDELIER.height));
      // Unterkante des Leuchters bleibt über der Kopfhöhe
      expect(room - CHANDELIER.height * cs).toBeGreaterThanOrEqual(CHANDELIER.headroom - 1e-6);
    }
  });
});
