import { describe, expect, it } from 'vitest';
import { siteOfKaiser } from '../src/raid/raidSites';
import { walkable } from './helpers/audit600';
import { allIslands, buildIsland } from './helpers/build600';

describe('Kaiser-Zitadellen: Ankerpunkte der Raids passen zum gebauten Gelände', () => {
  it.each(allIslands().filter((d) => d.kaiser).map((d) => [d.id, d] as const))('%s: Tor, Mörser, Thronhof, Beutekiste und Flagge stehen frei und sind zu Fuß erreichbar', (_, d) => {
    const b = buildIsland(d), S = siteOfKaiser(d.id)!, W = walkable(b);
    const free = (x: number, z: number) => Math.min(...b.walk.blockers.map((q) => Math.hypot(q.x - d.x - x, q.z - d.z - z) - q.r));
    for (const [n, p, r] of [['Tor', S.gate!, 4], ...S.mortars.map((m) => [m.id, m, 3] as const), ['Arena', S.arena, 3], ['Kiste', S.chest, 2], ['Flagge', S.flag, 3]] as const) {
      expect(b.hAt(p.x, p.z), n).toBeGreaterThan(0.7);
      expect(W.reach(p.x, p.z, r), n).toBe(true);
      expect(free(p.x, p.z), n).toBeGreaterThan(1.2);
    }
    // Kampfplatz des Kaisers: eben
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 60; i++) { const a = i * 2.4, r = 15 * Math.sqrt(i / 60), y = b.hAt(S.arena.x + Math.cos(a) * r, S.arena.z + Math.sin(a) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    expect(hi - lo).toBeLessThan(1.6);
  }, 60000);
});
