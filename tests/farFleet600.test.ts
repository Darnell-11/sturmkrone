import { describe, expect, it } from 'vitest';
import { Color, type Mesh } from 'three';
import { FAR_FLEET, FarFleet, farShape } from '../src/world/farFleet';
import { SHIP_CLASSES } from '../src/data/ships';

const FOG = new Color(0.6, 0.7, 0.8);
describe('Schiffe am Horizont', () => {
  it('jede Klasse hat Rumpf und Segel in ihren echten Maßen', () => {
    SHIP_CLASSES.forEach((c, i) => {
      const s = farShape(i);
      let lo = Infinity, hi = -Infinity, top = 0;
      for (let j = 0; j < s.hull.length; j += 3) { lo = Math.min(lo, s.hull[j + 2]); hi = Math.max(hi, s.hull[j + 2]); top = Math.max(top, s.hull[j + 1]); }
      expect(hi - lo).toBeGreaterThan(c.L); expect(hi - lo).toBeLessThan(c.L * 1.35);
      expect(top).toBeCloseTo(s.top, 4);
      expect(s.sail.length / 3).toBe(c.masts.length * 18 + 20); expect(s.dim.length / 3).toBe(c.masts.length * 18);
      expect(Math.max(...s.hullIdx)).toBe(s.hull.length / 3 - 1); expect(Math.max(...s.sailIdx)).toBe(s.sail.length / 3 - 1); expect(Math.max(...s.dimIdx)).toBe(s.dim.length / 3 - 1);
    });
  });
  it('kommt mit den Daten, gleitet weich und weicht dem echten Schiff', () => {
    const f = new FarFleet(), [hull, sail] = f.root.children as Mesh[];
    const tick = (x: number, sails = true, two = true) => { f.begin(); f.add('a', x, 2000, 0, 3, sails); if (two) f.add('b', 500, 2500, 1, 1); f.end(); };
    tick(0); f.frame(1 / 60, 1, FOG);
    expect(f.count).toBe(2); expect(hull.visible && sail.visible).toBe(true);
    const pos = hull.geometry.getAttribute('position').array as Float32Array, x0 = pos[0];
    tick(10);
    for (let i = 0; i < 60; i++) f.frame(1 / 60, 1, FOG);
    const moved = pos[0] - x0;
    expect(moved).toBeGreaterThan(2); expect(moved).toBeLessThan(10);
    tick(10, false, false); f.frame(1 / 60, 0, FOG);
    expect(f.count).toBe(1); expect(sail.visible).toBe(false);
    let n = 0; f.lanterns(0, 1, 0, 0, (i) => { n++; return i + 1; }); expect(n).toBe(1);
    f.begin(); f.end(); f.frame(1 / 60, 1, FOG);
    expect(f.count).toBe(0); expect(hull.visible).toBe(false);
  });
  it('mehr Schiffe als Plätze: der Vorrat bleibt fest, beide Netze teilen ein Programm', () => {
    const f = new FarFleet(), [hull, sail] = f.root.children as Mesh[];
    f.begin(); for (let i = 0; i < 60; i++) f.add('s' + i, i * 40, 2000, i, i % 7); f.end(); f.frame(0.3, 1, FOG);
    expect(f.count).toBe(FAR_FLEET.max);
    const key = (m: Mesh) => (m.material as unknown as { customProgramCacheKey(): string }).customProgramCacheKey();
    expect(key(hull)).toBe(key(sail));
  });
});
