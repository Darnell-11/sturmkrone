import { describe, expect, it } from 'vitest';
import { screenToWorldInto, worldToScreenInto, type MapView } from '../src/ui/mapView';
import { ANKER_ID, CHART, coastK } from '../src/ui/seaChart';
import { REGIONS } from '../src/data/regions';

describe('Karte', () => {
  it('Bildschirm und Welt sind ineinander umrechenbar (x gespiegelt)', () => {
    const v: MapView = { cx: 120, cz: -340, scale: 0.37 };
    const s = worldToScreenInto(v, 800, 600, 500, 80, { x: 0, y: 0 });
    const w = screenToWorldInto(v, 800, 600, s.x, s.y, { x: 0, z: 0 });
    expect(w.x).toBeCloseTo(500);
    expect(w.z).toBeCloseTo(80);
  });

  it('Der Mittelpunkt liegt in der Bildschirmmitte, +x liegt links, +z oben', () => {
    const v: MapView = { cx: 0, cz: 0, scale: 1 };
    expect(worldToScreenInto(v, 800, 600, 0, 0, { x: 0, y: 0 })).toEqual({ x: 400, y: 300 });
    expect(worldToScreenInto(v, 800, 600, 10, 0, { x: 0, y: 0 }).x).toBeLessThan(400);
    expect(worldToScreenInto(v, 800, 600, 0, 10, { x: 0, y: 0 }).y).toBeLessThan(300);
  });

  it('4.9.7b: die Seekarte ist dunkel (Nachtsee) und kennt die Heimatinsel', () => {
    const lum = (hex: string) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255); };
    expect(lum(CHART.seaMid)).toBeLessThan(40);
    expect(lum(CHART.seaEdge)).toBeLessThan(lum(CHART.seaMid));
    expect(CHART.gold.toUpperCase()).toBe('#C29B57');
    expect(REGIONS.some((r) => r.islands.some((i) => i.id === ANKER_ID))).toBe(true);
  });

  it('Küstenfaktor: Wellenküste und Tabellenküste', () => {
    expect(coastK([], 1)).toBe(1);
    const lut = Object.assign([], { lut: new Float32Array([1, 2, 3, 4]) });
    const k = coastK(lut as never, 0);
    expect(k).toBeGreaterThanOrEqual(1);
    expect(k).toBeLessThanOrEqual(4);
  });
});
