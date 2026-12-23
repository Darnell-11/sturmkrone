// Straßen sind frei: auf jeder Siedlungs-Insel steht kein Haus, kein Fels und kein Baum auf der Fahrbahn; auf den Kaiser-Inseln ist die Ringstraße (Angriffsweg
// des Kaisersturms) ringsum begehbar.
import { describe, expect, it } from 'vitest';
import { allIslands, buildIsland } from './helpers/build600';
import { KAISER_IDS, KAISER_SPEC_BY_ID, kaiserLayout } from '../src/data/kaiserIslands';
import { polarPt } from '../src/data/megaIslands';
import { SITES } from '../src/data/settlements';
import { Solids } from '../src/world/islands600/route600';

const isles = allIslands().filter((d) => SITES[d.id]?.roads.length);

describe('Straßen der Siedlungs-Inseln', () => {
  it('es gibt Inseln mit Straßen', () => expect(isles.length).toBeGreaterThan(20));
  for (const def of isles) it(def.id, () => {
    const b = buildIsland(def), solids = new Solids(b.walk.blockers, def.x, def.z), bad: string[] = [], rift = b.done.comp.I.form.rift;
    /** wer sperrt: das nächste Hindernis und das Bauteil an seiner Stelle */
    const near = (x: number, z: number) => {
      let q = null as (typeof b.walk.blockers)[number] | null, bd = 1e9;
      for (const o of b.walk.blockers) { const d = Math.hypot(o.x - def.x - x, o.z - def.z - z) - o.r; if (d < bd) { bd = d; q = o; } }
      let k = 'Gelände', pd = 1e9;
      if (q) for (const p of b.done.props) { const d = Math.hypot(p.x - (q.x - def.x), p.z - (q.z - def.z)); if (d < pd) { pd = d; k = p.k; } }
      return `${k} (${bd.toFixed(1)} m)`;
    };
    const probe = (n: string, x: number, z: number, wide = false) => {
      if (b.hAt(x, z) < 0.6 || (rift && b.done.comp.I.form.at(x, z, rift.sd) < 2.5)) return;
      const X = def.x + x, Z = def.z + z, q = b.ground.constrain(X, Z, 0.4);
      if (Math.hypot(q.x - X, q.z - Z) > 0.05 || (wide && solids.gap(x, z) < 1.2)) bad.push(`${n} ${x.toFixed(0)},${z.toFixed(0)}: ${near(x, z)}`);
    };
    const roads = b.done.comp.roads ?? [];
    // keine Straße des Plans geht verloren
    expect(new Set(roads.map((r) => (r as { plan?: number }).plan)).size).toBe(SITES[def.id].roads.length);
    roads.forEach((r, ri) => {
      for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5)); for (let k = 0; k <= n; k++) probe(`Straße ${ri}`, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n); }
    });
    if (KAISER_IDS.includes(def.id as never)) { const L = kaiserLayout(KAISER_SPEC_BY_ID[def.id as keyof typeof KAISER_SPEC_BY_ID]); for (let k = -176; k <= 180; k++) { const [x, z] = polarPt(L.bay + k, L.road); probe('Ringstraße', x, z, true); } }
    expect(bad).toEqual([]);
  });
});
