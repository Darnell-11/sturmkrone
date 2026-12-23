// Das Raid-Ziel für Auftragszeile, Kompass und Karte: jede Phase nennt einen Ort, der Text passt in die Zeile.
import { describe, expect, it } from 'vitest';
import { kaiserGoal, nearestPoint } from '../src/raid/raidGoal';
import { KAISER_SPECS, kaiserLayout, kaiserThrone } from '../src/data/kaiserIslands';
import { polarPt } from '../src/data/megaIslands';

const base = (i = 0) => {
  const spec = KAISER_SPECS[i], L = kaiserLayout(spec), T = kaiserThrone(spec), [bx, bz] = polarPt(L.bay, spec.r + 80);
  return { L, cx: 1000, cz: -500, r: spec.r, name: spec.name, bossName: spec.boss.name, bastions: [{ x: 1000 + bx - 40, z: -500 + bz }, { x: 1000 + bx + 40, z: -500 + bz }], from: { x: 1000 + bx, z: -500 + bz }, ashore: false, boss: null, throne: { x: 1000 + T.x, z: -500 + T.z } };
};
const st = (phase: 'seesperre' | 'festungsringe' | 'thron' | 'besiegt', rings: ['ruhig' | 'aktiv' | 'geraeumt', 'ruhig' | 'aktiv' | 'geraeumt'] = ['ruhig', 'ruhig'], bastions: [number, number] = [0, 0]) => ({ phase, rings, bastions });

describe('Raid-Ziel', () => {
  it('führt durch alle Stationen des Kaisersturms, jede mit eigenem Ort', () => {
    for (let i = 0; i < KAISER_SPECS.length; i++) {
      const b = base(i), seen = [
        kaiserGoal({ ...b, st: st('seesperre', ['ruhig', 'ruhig'], [100, 0]) }), kaiserGoal({ ...b, st: st('festungsringe') }), kaiserGoal({ ...b, ashore: true, st: st('festungsringe') }),
        kaiserGoal({ ...b, ashore: true, st: st('festungsringe', ['geraeumt', 'ruhig']) }), kaiserGoal({ ...b, ashore: true, st: st('thron', ['geraeumt', 'geraeumt']) }), kaiserGoal({ ...b, ashore: true, boss: { x: 1005, z: -495 }, st: st('thron', ['geraeumt', 'geraeumt']) }),
      ];
      for (const g of seen) { expect(g).toBeTruthy(); expect(g!.title).toBe(b.name); expect(g!.step.length).toBeLessThanOrEqual(72); expect(Number.isFinite(g!.x + g!.z)).toBe(true); }
      expect(new Set(seen.map((g) => `${g!.x.toFixed(1)}/${g!.z.toFixed(1)}`)).size).toBe(seen.length);
      expect(seen[0]!.frac).toBe(0.5);
      expect(kaiserGoal({ ...b, st: st('besiegt') })).toBeNull();
    }
  });
  it('nimmt das nähere innere Tor', () => {
    const b = base(1), near = b.L.innerGates[1], [x, z] = polarPt(near, b.L.road), g = kaiserGoal({ ...b, ashore: true, from: { x: 1000 + x, z: -500 + z }, st: st('festungsringe', ['geraeumt', 'ruhig']) })!;
    expect(Math.hypot(g.x - 1000 - x, g.z + 500 - z)).toBeLessThan(b.L.road);
    expect(nearestPoint([], 0, 0)).toBeNull();
  });
});
