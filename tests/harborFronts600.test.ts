// 6.0 · Häfen: kein Hafen sieht aus wie der nächste. Gemessen an den Siedlungsdaten: welche Bauten wie um den Steg stehen.
import { describe, expect, it } from 'vitest';
import { SITES } from '../src/data/settlements';
import { harborFront, harborFronts } from '../src/data/harborPlans';

/** Hafen-Bausteine aller Siedlungen mit ihrer Aufstellung (gerundet, ohne Kleinkram) */
const BIG = new Set(['lagerhaus', 'steinturm', 'kapelle', 'gasthaus', 'scheune', 'kran', 'haus', 'fachwerkhaus', 'blockhaus', 'holzhuette', 'stelzenhuette', 'marktstand', 'wachturm', 'brunnen']);
const fronts = Object.entries(SITES).flatMap(([id, s]) => s.clusters.filter((c) => / · (hafen|kontor|werft|perlen|schwarzmarkt|mole)$/.test(c.name)).map((c) => ({
  id, theme: c.name.split(' · ').pop()!, key: c.items.filter((i) => BIG.has(i.t) || /haus/.test(i.t)).map((i) => `${i.t}@${Math.round(i.x)},${Math.round(i.z)}`).sort().join('|'),
})));

describe('Hafenfronten', () => {
  it('es gibt je Hafenart mindestens vier Grundrisse, Hafen und Kontor mindestens sechs', () => {
    for (const t of ['hafen', 'kontor']) expect(harborFronts(t), t).toBeGreaterThanOrEqual(6);
    for (const t of ['werft', 'perlen', 'schwarzmarkt', 'mole']) expect(harborFronts(t), t).toBeGreaterThanOrEqual(4);
  });

  it('keine Aufstellung kommt in mehr als einem Achtel der Häfen vor, Nachbarn in der Inselliste sind immer verschieden', () => {
    expect(fronts.length).toBeGreaterThan(40);
    const n = new Map<string, number>();
    for (const f of fronts) n.set(f.key, (n.get(f.key) ?? 0) + 1);
    expect(Math.max(...n.values()) / fronts.length).toBeLessThan(0.125);
    expect(n.size).toBeGreaterThan(18);
    const seen = fronts.filter((f, i) => i > 0 && f.theme === fronts[i - 1].theme && f.key === fronts[i - 1].key).map((f) => f.id);
    expect(seen).toEqual([]);
  });

  it('Stege bleiben in jedem Grundriss an ihrem Platz und ihre Bahn bleibt frei', () => {
    const items = [{ t: 'steg' as const, x: 0, z: 4, yaw: 0, len: 24 }];
    for (let n = 0; n < harborFronts('hafen'); n++) {
      const F = harborFront('hafen', items, 'fachwerkhaus', n);
      expect(F.filter((i) => i.t === 'steg')).toEqual(items);
      for (const i of F) if (BIG.has(i.t) && i.z > -8) expect(Math.abs(i.x), `${n}: ${i.t}`).toBeGreaterThan(2.4);
    }
  });
});
