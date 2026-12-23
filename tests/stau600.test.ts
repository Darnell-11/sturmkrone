// 6.0: „0 Feststecken“ – Staulauf mit derselben Lenkung und demselben Boden wie im Spiel, ohne Grafikkarte: viele Läufer gehen kreuz und quer über
// Raid-Festungen, Außenposten und Ankerglück. Keiner klemmt, jeder kommt an. Dazu die drei Ursachen einzeln (Treppenflanke, Startseite, Lücke).
import './helpers/domStub';
import { describe, expect, it } from 'vitest';
import { Group, type Mesh } from 'three';
import { NavAgent, NavGrid, NavPath } from '../src/ai/navGrid';
import type { FactionId } from '../src/data/factions';
import { REGIONS } from '../src/data/regions';
import { buildRaidLayout } from '../src/raid/raidLayout';
import { raidDef, raidIslandSteps, raidWalk } from '../src/raid/raidIsland600';
import { ankerCoast, ankerHeight } from '../src/world/anker/ankerField';
import { boxBlocker, IslandGround, type Blocker, type WalkIsland } from '../src/world/islandGround';
import { Scatter } from '../src/world/vegetation';
import { buildAnkerOffline } from './helpers/ankerBuild';
import { allIslands, buildIsland } from './helpers/build600';

type P = { x: number; z: number };
const R = 0.45, SPEED = 4.6, DT = 1 / 60;

/** `n` Läufer gehen je zwei Strecken; Grenze je Strecke = Weglänge mit 60 % Zugabe */
function crowd(nav: NavGrid, G: IslandGround, w: WalkIsland, raw: P[], n: number) {
  const sn = { x: 0, z: 0 }, out = { x: 0, z: 0 }, path = new NavPath(), bad: string[] = [];
  let seed = 7, legs = 0, closed = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, at = (p: P) => `${(p.x - w.x).toFixed(1)}/${(p.z - w.z).toFixed(1)}`;
  const pts = raw.filter((p) => { nav.snap(p.x, p.z, R, sn); if (Math.hypot(sn.x - p.x, sn.z - p.z) >= 6) return false; p.x = sn.x; p.z = sn.z; return true; });
  for (let a = 0; a < n; a++) {
    const u = { ...pts[Math.floor(rnd() * pts.length)] };
    let y = G.height(u.x, u.z);
    for (let l = 0; l < 2; l++) {
      let g = u as P;
      while (Math.hypot(g.x - u.x, g.z - u.z) < 12) g = pts[Math.floor(rnd() * pts.length)];
      if (!nav.findPath(u.x, u.z, g.x, g.z, R, path)) { closed++; continue; } // Punkt in einem geschlossenen Hof
      let len = 0, px = u.x, pz = u.z;
      for (let i = 0; i < path.n; i++) { len += Math.hypot(path.pts[i * 2] - px, path.pts[i * 2 + 1] - pz); px = path.pts[i * 2]; pz = path.pts[i * 2 + 1]; }
      const agent = new NavAgent(), from = at(u);
      let t = (len / SPEED) * 1.6 + 12;
      legs++;
      for (; t > 0 && Math.hypot(g.x - u.x, g.z - u.z) >= 1.2 && !agent.wedged; t -= DT) {
        agent.steer(nav, u.x, u.z, g.x, g.z, R, DT, out);
        const c = G.constrain(u.x + out.x * SPEED * DT, u.z + out.z * SPEED * DT, R, y);
        u.x = c.x; u.z = c.z;
        const h = G.height(u.x, u.z, y);
        if (Number.isFinite(h)) y += (h - y) * 0.2;
      }
      if (agent.wedged || t <= 0) { bad.push(`${agent.wedged ? 'klemmt' : 'nicht angekommen'} bei ${at(u)}: ${from} → ${at(g)}`); u.x = g.x; u.z = g.z; y = G.height(u.x, u.z); }
    }
  }
  return { legs, closed, bad, points: pts.length };
}
const ringPoints = (w: WalkIsland, G: IslandGround, nav: NavGrid): P[] => {
  const pts: P[] = [];
  for (let r = 8; r < w.r * 0.92; r += 9) for (let k = 0; k < 14; k++) { const q = k * 0.449 + r, x = w.x + Math.sin(q) * r, z = w.z + Math.cos(q) * r, h = G.height(x, z); if (Number.isFinite(h) && h > 0.7 && nav.clearAt(x, z) > 0.6) pts.push({ x, z }); }
  return pts;
};

describe('Staulauf: niemand bleibt stecken', () => {
  for (const [f, seed, angle] of [['england', 11, 0.9], ['england', 205, 2.32], ['kurogane', 108, 1.61], ['frankreich', 11, 0.9], ['marine', 205, 2.32]] as [FactionId, number, number][]) {
    it(`Festung ${f} ${seed}`, () => {
      const L = buildRaidLayout(f, seed, angle), X = 4000, Z = -2600, walk = raidWalk(L, X, Z), G = new IslandGround();
      G.add(walk);
      const it = raidIslandSteps({ layout: L, def: raidDef(L, X, Z), walk, solo: G, group: new Group(), keep: new Set<Mesh>(), veg: new Scatter(), density: 1 });
      while (!it.next().done);
      for (const q of L.structures) if (!['battery', 'gate', 'wall', 'seagate'].includes(q.kind)) walk.blockers.push(boxBlocker(X + q.x, Z + q.z, q.w, q.d, q.yaw));
      const nav = new NavGrid(walk), pts: P[] = [...L.paths.A.slice(1), ...L.paths.B].map((p) => ({ x: X + p[0], z: Z + p[1] }));
      for (const D of L.districts) for (let k = 0; k < 18; k++) { const b = k * 0.35, r = D.radius * (0.3 + (0.6 * ((k * 7) % 10)) / 10), x = X + D.x + Math.sin(b) * r, z = Z + D.z + Math.cos(b) * r; if (nav.clearAt(x, z) > 0.6) pts.push({ x, z }); }
      for (let k = 0; k < 12; k++) pts.push({ x: X + L.castle.arena.x + Math.sin(k * 0.52) * 9, z: Z + L.castle.arena.z + Math.cos(k * 0.52) * 9 });
      const r = crowd(nav, G, walk, pts, 40);
      expect(r.bad).toEqual([]);
      expect(r.legs).toBeGreaterThan(70);
    }, 60_000);
  }

  for (const id of ['palmenkueste', 'muschelruh', 'kohlenstieg']) it(`Außenposten ${id}`, () => {
    const b = buildIsland(allIslands().find((d) => d.id === id)!, 1), nav = new NavGrid(b.walk), r = crowd(nav, b.ground, b.walk, ringPoints(b.walk, b.ground, nav), 60);
    expect(r.bad).toEqual([]);
    expect(r.closed).toBe(0);
  }, 60_000);

  it('Ankerglück', () => {
    const A = buildAnkerOffline(), S = A.sink, def = REGIONS.flatMap((r) => r.islands).find((d) => d.id === 'ankerglueck')!, G = new IslandGround();
    const w = { x: S.ox, z: S.oz, r: def.r, shelf: 0.2, beachY: 0.9, hillY: 1, hills: [], coast: ankerCoast(def.r), blockers: [...S.blockers, ...A.propBlockers], decks: S.decks, roofs: S.roofs, field: ankerHeight } as unknown as WalkIsland;
    G.add(w);
    G.pierBlockers.push(...A.pierBlockers);
    const nav = new NavGrid(w), r = crowd(nav, G, w, ringPoints(w, G, nav), 80);
    expect(r.bad).toEqual([]);
    expect(r.legs).toBeGreaterThan(80);
  }, 120_000);
});

describe('Wegeraster: die drei Ursachen', () => {
  const isle = (blockers: Blocker[], r = 170): WalkIsland => ({ x: 0, z: 0, r, coast: [], blockers }) as unknown as WalkIsland;
  it('beginnt den Weg auf der Seite der Wand, auf der die Figur steht', () => {
    // Mauer längs x, Figur dicht davor (z < 0), Ziel weit auf derselben Seite, seitlich ein Block: das nächste freie Feld liegt genauso nah jenseits
    const nav = new NavGrid(isle([boxBlocker(0, 0, 30, 0.6, 0), boxBlocker(3, -4, 1, 6, 0)])), P0 = new NavPath();
    for (const x of [-3.2, -1.1, 0.4]) for (const z of [-0.78, -0.95]) { expect(nav.findPath(x, z, 12, -9, R, P0)).toBe(true); for (let i = 0; i < P0.n; i++) expect(P0.pts[i * 2 + 1]).toBeLessThan(0); }
  });
  it('plant nicht zwischen zwei Stämmen hindurch, zwischen die niemand passt', () => {
    for (const s of [0, 0.3, 0.7]) {
      const nav = new NavGrid(isle([{ x: s, z: 1.66 + s, r: 1.37 }, { x: s, z: -1.74 + s, r: 1.47 }])); // 0,56 m Lücke
      expect(nav.lineClear(-6, s, 6, s, R)).toBe(false);
    }
  });
  it('ein unerreichbares Ziel kostet keine Suche über die ganze Insel', () => {
    // geschlossener Mauerring um (60, 0), das Ziel steht darin: der Weg führt an die Mauer, und das ohne jedes Feld der Insel zu prüfen
    const ring: Blocker[] = Array.from({ length: 40 }, (_, k) => ({ x: 60 + Math.sin(k * 0.157) * 9, z: Math.cos(k * 0.157) * 9, r: 1.2 }));
    const nav = new NavGrid(isle(ring)), P0 = new NavPath(), P1 = new NavPath();
    expect(nav.findPath(-60, 10, 60, 0, R, P0)).toBe(false); // erste Suche: hier entstehen die Gebiete
    expect(nav.findPath(-60, 10, 60, 0, R, P1)).toBe(false);
    expect(nav.nodes).toBeLessThan(1500);
    for (const p of [P0, P1]) { const x = p.pts[p.n * 2 - 2], z = p.pts[p.n * 2 - 1]; expect(Math.hypot(x - 60, z)).toBeLessThan(13); expect(Math.hypot(x - 60, z)).toBeGreaterThan(9); }
    // erreichbare Ziele bleiben erreichbar
    expect(nav.findPath(-60, 10, 60, 30, R, P1)).toBe(true);
  });
  it('die gerade Strecke schneidet keine gesperrte Ecke', () => {
    const nav = new NavGrid(isle([{ x: 0.5, z: 0.5, r: 0.4 }]));
    let cut = 0;
    for (let k = 0; k < 400; k++) { const a = k * 0.0157, ox = Math.sin(a) * 5 + 0.5, oz = Math.cos(a) * 5 + 0.5; if (nav.lineClear(ox, oz, 1 - ox, 1 - oz, R)) cut++; }
    expect(cut).toBe(0);
  });
});
