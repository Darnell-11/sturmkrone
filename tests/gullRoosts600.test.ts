import { describe, expect, it } from 'vitest';
import { gullRoosts, pickRoost, ROOST } from '../src/world/life';

describe('Möwen ziehen mit dem Spieler um (6.0)', () => {
  const isl = [
    { x: 0, z: 0, r: 200, kind: 'town' }, { x: 1000, z: 0, r: 100, kind: 'harbor' }, { x: 1500, z: 900, r: 80, kind: 'island' },
    { x: 1200, z: -700, r: 60, kind: 'camp' }, { x: 9000, z: 0, r: 120, kind: 'harbor' },
  ];
  const piers = [{ ax: 1090, az: 0, bx: 1150, bz: 0 }, { ax: 9110, az: 0, bx: 9170, bz: 0 }];
  const R = gullRoosts(isl, piers);
  it('Hafenbecken am Steg, sonst rund um die Insel; Ankerglück und Lager nicht', () => {
    expect(R.length).toBe(3);
    expect(R[0].harbor).toBe(true); expect(R[0].x).toBeGreaterThan(1110); expect(R[0].x).toBeLessThan(1150);
    expect(R[1].harbor).toBe(false); expect(R[1].r).toBe(80);
  });
  it('verteilt auf die Plätze in Reichweite, keiner überläuft', () => {
    const n = new Uint8Array(R.length);
    let none = 0;
    for (let i = 0; i < 28; i++) { const at = pickRoost(R, n, 1100, 200); if (at < 0) none++; else n[at]++; }
    expect(n[0]).toBe(ROOST.max); expect(n[1]).toBe(ROOST.max); expect(n[2]).toBe(0); expect(none).toBe(28 - 2 * ROOST.max);
    expect(pickRoost(R, new Uint8Array(3), 5000, 0)).toBe(-1);
    expect(pickRoost(R, new Uint8Array(3), 8800, 0)).toBe(2);
  });
});
