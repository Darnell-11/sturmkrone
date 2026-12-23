import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/data/regions';
import { WEATHER_CELL_DEFS, WORLD_EVENT_KINDS } from '../src/data/seaEvents';
import { SEA_REGION_DEFS, seaCellK, seaEventK, seaRegionAt } from '../src/data/seaRegions';
import { PLAYABLE_RADIUS } from '../src/data/world';
import { SEA_REGIONS } from '../src/ui/map/mapLinks';
import { BIOLUM } from '../src/world/biolum';
import { ATMO_SPOTS, atmosphereAt, createAtmoState } from '../src/world/regionAtmosphere';

describe('See-Regionen (6.0, A3)', () => {
  it('Karte, Leuchten und Stimmung führen dieselben Meere', () => {
    expect(SEA_REGIONS.map((s) => s.id)).toEqual(SEA_REGION_DEFS.map((s) => s.id));
    for (const s of SEA_REGION_DEFS) {
      const m = SEA_REGIONS.find((q) => q.id === s.id)!;
      expect([m.name, m.x, m.z, m.r, m.info]).toEqual([s.name, s.x, s.z, s.r, s.info]);
      expect([...m.tint]).toEqual([...s.tint]);
      expect(Math.hypot(s.x, s.z) + s.r * 0.6).toBeLessThan(PLAYABLE_RADIUS);
      expect(ATMO_SPOTS.some((a) => a.id === s.id)).toBe(!!s.atmo);
    }
    const deep = SEA_REGION_DEFS.find((s) => s.id === 'tiefsee')!;
    expect(deep.r).toBe(BIOLUM.deep.r); expect(deep.name).toBe(BIOLUM.deep.name);
    expect(deep.glow).toBe(Math.max(...SEA_REGION_DEFS.map((s) => s.glow)));
  });
  it('jede Region hat ein eigenes Gesicht: Farbe, Wetter und Begegnungen', () => {
    const faces = SEA_REGION_DEFS.map((s) => JSON.stringify([s.atmo?.sea ?? null, s.events, s.cells]));
    expect(new Set(faces).size).toBe(faces.length);
    for (const s of SEA_REGION_DEFS) {
      expect(seaRegionAt(s.x, s.z)!.id).toBe(s.id);
      for (const [k, v] of Object.entries(s.events)) { expect(WORLD_EVENT_KINDS).toContain(k); expect(v).toBeGreaterThan(0.3); expect(v).toBeLessThan(2.5); expect(seaEventK(k as never, s.x, s.z)).toBe(v); }
      for (const [k, v] of Object.entries(s.cells)) { expect(WEATHER_CELL_DEFS).toHaveProperty(k); expect(seaCellK(k as never, s.x, s.z)).toBe(v); }
      expect(Object.values(s.events).some((v) => v > 1.15)).toBe(true);
    }
    expect(seaRegionAt(0, 15000)).toBeNull();
    expect(seaEventK('treibgut', 0, 15000)).toBe(1);
  });
  it('die Stimmung kommt weich herein und lässt die Heimatsee unverfälscht', () => {
    const a = createAtmoState(), b = createAtmoState();
    for (const s of SEA_REGION_DEFS) {
      atmosphereAt(s.x, s.z, a);
      if (!s.atmo) continue;
      if (s.id !== 'asche') expect(a.region).toBe(s.id); // mitten im Asche-Meer liegt die Vulkan-Festung mit ihrem eigenen Schein
      expect(a.seaK).toBeGreaterThan(0.2); expect(a.seaK).toBeLessThanOrEqual(1);
      expect(a.haze).toBeGreaterThan(0.5);
      for (let d = 0; d < s.r * 1.2; d += 40) {
        atmosphereAt(s.x + d, s.z, a); atmosphereAt(s.x + d + 40, s.z, b);
        expect(Math.abs(a.seaK - b.seaK)).toBeLessThan(0.03); expect(Math.abs(a.haze - b.haze)).toBeLessThan(0.03);
      }
    }
    expect(atmosphereAt(0, 150, a).seaK).toBe(0);
  });
  it('Inseln liegen in benannten Meeren (die Karte ist lesbar), Sektoren bleiben unberührt', () => {
    const named = REGIONS.flatMap((r) => r.islands).filter((d) => !d.skerry && seaRegionAt(d.x, d.z));
    expect(named.length).toBeGreaterThan(20);
  });
});
