// Kein Gegner steckt im Boden, schwebt oder steht im Fels: alle Posten der fünf Kaiser-Inseln und aller Außenposten auf dem echten Gelände (derselbe
// Inselbau wie im Spiel, ohne Grafikkarte). Dazu die Wegsuche der Landungstruppe: Strand → Lager bzw. Hafen → Ringe → Thronhof.
import { describe, expect, it } from 'vitest';
import { allIslands, buildIsland } from './helpers/build600';
import { NavGrid, NavPath } from '../src/ai/navGrid';
import { KAISER_IDS, KAISER_SPEC_BY_ID, kaiserLayout, kaiserRingPosts, kaiserThrone } from '../src/data/kaiserIslands';
import { polarPt } from '../src/data/megaIslands';
import { RAID_CATALOG } from '../src/raid/raidCatalog';
import { findOutpostSpot, OUTPOST } from '../src/raid/raidSites';
import { buildOutpostSteps } from '../src/raid/outpostBuild';
import { clearFor, givesWay } from '../src/raid/outpostClearing';

const isles = new Map(allIslands().map((d) => [d.id, d]));
const steep = (h: (x: number, z: number) => number, x: number, z: number, d = 1.5) => Math.max(Math.abs(h(x + d, z) - h(x - d, z)), Math.abs(h(x, z + d) - h(x, z - d))) / (2 * d);

describe('Posten auf den Kaiser-Inseln', () => {
  for (const id of KAISER_IDS) it(id, () => {
    const def = isles.get(id)!, b = buildIsland(def), spec = KAISER_SPEC_BY_ID[id], L = kaiserLayout(spec), nav = new NavGrid(b.walk), P = new NavPath(), bad: string[] = [];
    const T = kaiserThrone(spec), from = polarPt(L.bay, def.r * 0.8);
    const posts: { n: string; x: number; z: number; r: number }[] = [{ n: 'Thron', x: T.x, z: T.z, r: 1.6 }];
    for (const r of [0, 1] as const) { const q = kaiserRingPosts(spec, r); q.squads.forEach((s, i) => posts.push({ n: `Ring ${r + 1} Verband ${i + 1}`, x: s.x, z: s.z, r: 1.6 })); q.officers.forEach((s, i) => { posts.push({ n: `Ring ${r + 1} Offizier ${i + 1}`, x: s.x, z: s.z, r: 0.8 }); posts.push({ n: `Ring ${r + 1} Gruppen-Offizier ${i + 1}`, x: s.x + 5, z: s.z + 5, r: 0.8 }); }); }
    // Etappen des Angriffs: Hafen → vor den Graben → Tor → Ringweg → innere Brücke → inneres Tor → Thronhof (beide Seiten)
    const g0 = L.outerGates[0], legs: [string, [number, number]][] = [['Hafen', from], ['vor dem Graben', polarPt(g0, L.outerMoat + 21)], ['äußeres Tor', polarPt(g0, L.outerWall - 14)]];
    for (const g of L.innerGates) { const chain: [string, [number, number]][] = [...legs, ['Ringweg', polarPt(g, L.road)], ['innere Brücke', polarPt(g, L.innerMoat + 12)]]; for (let i = 1; i < chain.length; i++) if (!nav.findPath(def.x + chain[i - 1][1][0], def.z + chain[i - 1][1][1], def.x + chain[i][1][0], def.z + chain[i][1][1], 0.38, P)) bad.push(`${chain[i - 1][0]} → ${chain[i][0]} (Peilung ${g}): kein Weg`); }
    // Vom Hafen bis in den Thronhof als EIN Weg (ohne die Knotengrenze der Laufzeit)
    if (!nav.findPath(def.x + from[0], def.z + from[1], def.x + T.x, def.z + T.z, 0.38, P, 8e6)) bad.push('Thronhof vom Hafen aus nicht erreichbar');
    const at0 = { x: 0, z: 0 };
    for (const p of posts) {
      // dieselbe Korrektur wie beim Erscheinen im Spiel (`KaiserLive.post`)
      nav.snap(def.x + p.x, def.z + p.z, p.r, at0);
      const px = at0.x - def.x, pz = at0.z - def.z, far = Math.hypot(px - p.x, pz - p.z), y = b.hAt(px, pz), s = steep(b.hAt, px, pz), at = `${p.n} (${p.x.toFixed(0)}/${p.z.toFixed(0)} → ${far.toFixed(1)} m, y ${y.toFixed(1)}, Hang ${s.toFixed(2)})`;
      if (far > 9) bad.push(`${at}: zu weit vom Posten`);
      if (!(y > 0.6)) bad.push(`${at}: im Wasser`);
      if (s > 0.75) bad.push(`${at}: zu steil`);
      if (nav.clearAt(at0.x, at0.z) <= 0) bad.push(`${at}: steht in einem Hindernis`);
    }
    expect(bad).toEqual([]);
  }, 120_000);
});

describe('Posten der Überfälle', () => {
  const small = RAID_CATALOG.filter((e) => e.size === 'ueberfall');
  it('jeder Außenposten findet einen ebenen, trockenen Platz mit freier Gasse', () => {
    const bad: string[] = [];
    for (const e of small) {
      const def = isles.get(e.islandId); if (!def) { bad.push(`${e.id}: Insel ${e.islandId} fehlt`); continue; }
      const b = buildIsland(def), W = b.walk;
      const clear = (x: number, z: number, max: number) => { let m = max; for (const q of W.blockers) if (q.hw !== undefined || q.r >= 1.3) m = Math.min(m, Math.hypot(q.x - def.x - x, q.z - def.z - z) - q.r); return m; };
      const h = (x: number, z: number) => b.ground.islandHeight(W, def.x + x, def.z + z);
      const s = findOutpostSpot(def, W.coast, { height: h, clear, keepOut: b.sink.piers.map((p) => ({ x: (p.ax + p.bx) / 2 - def.x, z: (p.az + p.bz) / 2 - def.z, r: 24 })) }, 7);
      if (!s) { bad.push(`${e.id}: kein Platz`); continue; }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, x = s.x + Math.cos(a) * OUTPOST.r * 0.6, z = s.z + Math.sin(a) * OUTPOST.r * 0.6, y = h(x, z);
        if (!(y > 0.6)) bad.push(`${e.id}: Platz ${i} im Wasser (${y.toFixed(1)})`);
        if (steep(h, x, z) > 0.75) bad.push(`${e.id}: Platz ${i} zu steil (${steep(h, x, z).toFixed(2)})`);
      }
      for (const t of s.towers) if (!(h(t.x, t.z) > 0.2)) bad.push(`${e.id}: Turm im Wasser`);
    }
    expect(bad).toEqual([]);
  }, 240_000);
  it('Strand, Hof, Antrittsplätze und Kiste sind zu Fuß verbunden, kein Baum und kein Brocken steht im Lager', () => {
    const bad: string[] = [];
    for (const e of small) {
      const def = isles.get(e.islandId)!, b = buildIsland(def), W = b.walk, seed = 7;
      const clear = (x: number, z: number, max: number) => { let m = max; for (const q of W.blockers) if (q.hw !== undefined || q.r >= 1.3) m = Math.min(m, Math.hypot(q.x - def.x - x, q.z - def.z - z) - q.r); return m; };
      const s = findOutpostSpot(def, W.coast, { height: (x, z) => b.ground.islandHeight(W, def.x + x, def.z + z), clear, keepOut: b.sink.piers.map((p) => ({ x: (p.ax + p.bx) / 2 - def.x, z: (p.az + p.bz) / 2 - def.z, r: 24 })) }, seed);
      if (!s) continue;
      const it = buildOutpostSteps({ spot: s, ox: def.x, oz: def.z, kind: e.kind as 'schmuggler', holder: null, seed, height: (x, z) => b.ground.islandHeight(W, x, z), models: null });
      let r = it.next(); while (!r.done) r = it.next();
      const o = r.value, ux = Math.sin(s.yaw), uz = Math.cos(s.yaw), L = Math.hypot(s.beach.x - s.x, s.beach.z - s.z) + 2;
      const near = (x: number, z: number, q: number) => { const dx = x - s.x, dz = z - s.z, al = dx * ux + dz * uz; return Math.hypot(dx, dz) < OUTPOST.r + 1.4 + q || (al > 0 && al < L && Math.abs(dx * uz - dz * ux) < OUTPOST.lane + q); };
      const w = clearFor(b.done.props, W.blockers, def.x, def.z, near);
      for (const p of b.done.props) if (!w.gone.has(p) && givesWay(p.k) && Math.hypot(p.x - s.x, p.z - s.z) < OUTPOST.r) bad.push(`${e.id}: ${p.k} steht im Lager`);
      W.blockers = [...W.blockers.filter((q) => !w.cut.has(q)), ...o.blockers, ...o.towers.map((t) => t.foot)];
      const nav = new NavGrid(W), P = new NavPath(), from = { x: 0, z: 0 };
      nav.snap(def.x + s.beach.x - ux * 3, def.z + s.beach.z - uz * 3, 0.5, from);
      if (Math.hypot(from.x - def.x - s.beach.x, from.z - def.z - s.beach.z) > 8) bad.push(`${e.id}: Landestelle zugestellt`);
      const go = (n: string, x: number, z: number) => { const q = { x: 0, z: 0 }; nav.snap(x, z, 0.5, q); if (Math.hypot(q.x - x, q.z - z) > 2.5) bad.push(`${e.id}: ${n} zugestellt`); if (!nav.findPath(from.x, from.z, q.x, q.z, 0.38, P, 4e5)) bad.push(`${e.id}: ${n} nicht erreichbar`); };
      go('Hof', o.yard.x, o.yard.z); o.posts.forEach((p, i) => go(`Platz ${i + 1}`, p.x, p.z));
      const c = o.chest; go('Kiste', c.x + (o.yard.x - c.x) * 0.35, c.z + (o.yard.z - c.z) * 0.35);
    }
    expect(bad).toEqual([]);
  }, 240_000);
});
