import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SHIP_CLASSES } from '../src/data/ships';
import { BERTH, berthModeOf, keelAirAtPier, pierDist, reedeSpot, type PierSeg } from '../src/data/berthPlan';
import { keelDraftOf } from '../src/entities/ship/hullMath';
import { FLEET_ANCHOR_CLEAR } from '../src/data/playerFleet';
import { seaDepthAt } from '../src/data/oceanLook';

describe('4.9.8c-1 Liegeplatz-Vertrag', () => {
  it('Kiel aller 7 Klassen gegen die sichtbare Tiefe 1,8 – 3,7 m: bis 46 m am Steg mit Luft, 58/74 m auf die Reede', () => {
    const drafts = Object.fromEntries(SHIP_CLASSES.map((c) => [c.id, Math.round(keelDraftOf(c) * 100) / 100]));
    expect(drafts).toEqual({ schaluppe: 1.05, brigg: 1.05, korvette: 1.2, fregatte: 1.38, galeone: 1.55, linienschiff: 1.78, leviathan: 2.06 });
    for (const c of SHIP_CLASSES) {
      const mode = berthModeOf(c);
      if (c.L <= 46) {
        expect(mode, c.id).toBe('steg');
        expect(keelAirAtPier(c), c.id).toBeGreaterThanOrEqual(BERTH.keelAir - 1e-9);
      } else {
        expect(mode, c.id).toBe('reede');
        // an der flachen Stelle des Stegs bliebe weniger als die Luft unter dem Kiel (Leviathan: Kiel sichtbar im Grund)
        expect(keelAirAtPier(c), c.id).toBeLessThan(BERTH.keelAir);
      }
    }
    expect(SHIP_CLASSES.filter((c) => berthModeOf(c) === 'reede').map((c) => c.L)).toEqual([58, 74]);
    expect(BERTH.anchorClear).toBe(FLEET_ANCHOR_CLEAR);
    expect(BERTH.anchorClear).toBeGreaterThanOrEqual(45);
  });

  it('die gemessene Tiefe stammt aus dem Tiefenfeld: 1,8 m innen (≈ 40 m vom Ufer) bis 3,7 m an der Spitze des 72-m-Stegs', () => {
    expect(seaDepthAt(40)).toBeGreaterThan(1.7);
    expect(seaDepthAt(40)).toBeLessThan(1.95);
    expect(seaDepthAt(72)).toBeGreaterThan(3.5);
    expect(seaDepthAt(72)).toBeLessThan(4.1);
    expect(BERTH.depthMin).toBe(1.8);
    expect(BERTH.depthMax).toBe(3.7);
  });

  it('Reede liegt mindestens 45 m + L/2 frei von Steg und Küste, Bug hinaus', () => {
    // Steg 72 m nach +z ins Wasser, Küste als Halbebene z < 0 (Abstand = z)
    const pier: PierSeg = { ax: 0, az: 0, bx: 0, bz: 72, hw: 3 };
    const other: PierSeg = { ax: 40, az: 0, bx: 40, bz: 30, hw: 2.5 };
    for (const c of SHIP_CLASSES.filter((k) => berthModeOf(k) === 'reede')) {
      for (const side of [1, -1] as const) {
        const r = reedeSpot(pier, side, c.L, (_x, z) => z, [pier, other]);
        expect(r, c.id).not.toBeNull();
        const need = BERTH.anchorClear + c.L / 2;
        expect(pierDist(pier, r!.x, r!.z)).toBeGreaterThanOrEqual(need - 1e-9);
        expect(pierDist(other, r!.x, r!.z)).toBeGreaterThanOrEqual(need - 1e-9);
        expect(r!.z).toBeGreaterThanOrEqual(need - 1e-9);
        expect(r!.heading).toBeCloseTo(0, 9);
      }
    }
    // kein Platz in Reichweite (Küste rundum) → null
    expect(reedeSpot(pier, 1, 74, () => 10, [pier])).toBeNull();
  });

  it('Anbindung: Steg-Suche weist Reede-Klassen ab, Hafen bleibt von der Reede erreichbar; Stege unverändert (Geometrie eingefroren)', () => {
    const ds = readFileSync('src/world/dockingSystem.ts', 'utf8');
    expect(ds).toMatch(/if \(berthModeOf\(s\.cls\) === 'reede'\) return null;/);
    expect(ds).toMatch(/reedeSpot\(p, raw\.side, s\.cls\.L/);
    const sw = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(sw).toMatch(/'Auf Reede ankern'/);
    expect(sw).toMatch(/this\.docking\.anchorReede\(reedeAt\)/);
    // der Vertrag ändert keine Steg-Daten
    expect(readFileSync('src/data/berthPlan.ts', 'utf8')).not.toMatch(/piersOf|PIER_LEN|stegPlacement/);
  });
});
