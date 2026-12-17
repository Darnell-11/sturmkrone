import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { goldMasterLayout } from '../src/data/shipGoldMaster';
import { deckHeightOf } from '../src/data/shipVisuals';
import { RIG_CLEAR, floorAt, quarterZones, rakePoint, rigClearance, yardPlan } from '../src/entities/ship/rigClearance';

// 4.9.8c-4 Pflichttest: kein Segel, keine Rah und kein Baum im Lauf- oder Kameraraum über Achterdeck, Treppen und Steuer (≥ 3,0 m)
const Q = { z0: -19, z1: -10, top: 2, stairX: [-2, 2], stairW: 1.4, stairLen: 3.5 }; // 2 m über dem Hauptdeck (4 m) = 6 m

describe('rigClearance – Zonen und Zählung', () => {
  it('Treppe fällt linear vom Achterdeck zum Hauptdeck', () => {
    const zs = quarterZones(Q, 4, 5, { x: 0, z: -13 });
    expect(zs.map((z) => z.id)).toEqual(['achterdeck', 'treppe_0', 'treppe_1', 'steuer']);
    const t = zs[1];
    expect(floorAt(t, -10)).toBeCloseTo(6, 6);
    expect(floorAt(t, -6.5)).toBeCloseTo(4, 6);
    expect(floorAt(t, -8.25)).toBeCloseTo(5, 6);
  });

  it('zählt Eckpunkte unter 3 m, lässt Punkte außerhalb und unter dem Boden aus', () => {
    const zs = quarterZones(Q, 4, 5, { x: 0, z: -13 });
    const pts = [
      0, 6 + 2.6, -14, // Achterdeck, 2,6 m: zu tief
      0, 6 + 3.4, -14, // Achterdeck, 3,4 m: frei
      -2, 5 + 2.9, -8.25, // Treppe 0 (Boden 5 m): zu tief
      9, 7, -14, // außerhalb (neben dem Schiff)
      0, 3, -14, // unter dem Achterdeck (Kajüte): zählt nicht
    ];
    const r = rigClearance(pts, zs);
    expect(r.inside).toBe(2);
    expect(r.over).toBe(3);
    expect(r.min).toBeCloseTo(2.6, 6);
    expect(['achterdeck', 'steuer']).toContain(r.worst);
    expect(r.byZone.treppe_0).toBeCloseTo(2.9, 6);
  });
});

describe('Gold-Master-Fregatte: Besan und Rahen über Achterdeck, Treppen, Steuer', () => {
  const c = SHIP_CLASSES.find((k) => k.id === 'fregatte')!;
  const GL = goldMasterLayout(c)!;
  const D = deckHeightOf(c);
  const zones = quarterZones(GL.quarter, D, c.W / 2, { x: GL.points.helm[0], z: GL.points.helm[2] });

  /** Eckpunkte aller Rahen und Rahsegel (Ecken, Kanten-Mitten, Bauch nach vorn) aller Masten im Schiffsraum */
  const rigPoints = (dimK: number, billow: number): number[] => {
    const out: number[] = [];
    const sc = c.L / 15;
    c.masts.forEach((mz, mi) => {
      const z = mz * c.L;
      const h = c.mh * (mi === 0 && c.masts.length > 1 ? 0.92 : mi === c.masts.length - 1 && c.masts.length > 2 ? 0.8 : 1);
      const rake = GL.masts[mi].rake;
      for (const y of yardPlan(c.L, c.W, D, h, dimK)) {
        const bz = 1.05 * sc * billow * 1.1;
        for (const fx of [-0.5, -0.25, 0, 0.25, 0.5]) {
          for (const [py, pz] of [[y.yardY, z], [y.sailY - y.sh / 2, z + 0.15], [y.sailY - y.sh / 2, z + 0.15 + bz], [y.sailY, z + 0.15 + bz]]) {
            const [ry, rz] = rakePoint(py, pz, D, z, rake);
            out.push(fx * (py === y.yardY ? y.w : y.sw), ry, rz);
          }
        }
      }
    });
    return out;
  };

  it('Segel-Stufe 1 (kleineres Tuch, mehr Bauch) bis 5: Freiraum ≥ 3,0 m, 0 Eckpunkte im Lauf- und Kameraraum', () => {
    for (const [dimK, billow] of [[0.85, 1.3], [1, 1.1], [1, 1], [1, 0.88], [1, 0.78]]) {
      const r = rigClearance(rigPoints(dimK, billow), zones);
      expect(r.inside).toBe(0);
      expect(r.min).toBeGreaterThanOrEqual(RIG_CLEAR.min);
    }
  });

  it('die Besan-Rah liegt über den Treppen (sonst prüft der Test nichts)', () => {
    const r = rigClearance(rigPoints(1, 1), zones);
    expect(r.over).toBeGreaterThan(0);
    expect(Math.min(r.byZone.treppe_0, r.byZone.treppe_1)).toBeLessThan(12);
  });
});
