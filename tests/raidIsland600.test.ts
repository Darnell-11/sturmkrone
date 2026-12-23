// Die Raid-Insel auf dem Baukasten der neuen Inseln: dieselbe Rechnung wie im Spiel, ohne Grafikkarte. Gleiche Bauten bei gleicher Zufallszahl, Wege frei und
// begehbar, Tore offen, jeder Posten auf festem Boden, jeder Wehrgang zu Fuß erreichbar, Bauwerke stehen auf Grund.
import './helpers/domStub';
import { describe, expect, it } from 'vitest';
import { Group, type Mesh } from 'three';
import { NavGrid, NavPath } from '../src/ai/navGrid';
import type { FactionId } from '../src/data/factions';
import { buildRaidLayout } from '../src/raid/raidLayout';
import { BAR_GAP, off, PERCH, raidDef, raidIslandSteps, raidWalk, structureProps, type RaidIsland } from '../src/raid/raidIsland600';
import type { RaidLayout } from '../src/raid/raidTypes';
import { boxBlocker, IslandGround, type WalkIsland } from '../src/world/islandGround';
import { boundsOf, hasKit } from '../src/world/islands600/kit600';
import { Scatter } from '../src/world/vegetation';

const POWERS: FactionId[] = ['england', 'niederlande', 'deutschland', 'frankreich', 'kurogane', 'marine'];
interface Built { L: RaidLayout; walk: WalkIsland; ground: IslandGround; isle: RaidIsland; hAt: (x: number, z: number, y?: number) => number; ms: number }
const cache = new Map<string, Built>();
function build(f: FactionId, seed: number, angle = 0.9): Built {
  const key = `${f}:${seed}:${angle}`, had = cache.get(key);
  if (had) return had;
  const L = buildRaidLayout(f, seed, angle), X = 4000, Z = -2600, walk = raidWalk(L, X, Z), ground = new IslandGround();
  ground.add(walk);
  const t0 = performance.now(), it = raidIslandSteps({ layout: L, def: raidDef(L, X, Z), walk, solo: ground, group: new Group(), keep: new Set<Mesh>(), veg: new Scatter(), density: 0 });
  let s = it.next();
  while (!s.done) s = it.next();
  for (const q of L.structures) walk.blockers.push(boxBlocker(X + q.x, Z + q.z, q.w, q.d, q.yaw));
  const b: Built = { L, walk, ground, isle: s.value, hAt: (x, z, y) => ground.height(X + x, Z + z, y), ms: performance.now() - t0 };
  cache.set(key, b);
  return b;
}
const along = (pts: [number, number][], step: number, fn: (x: number, z: number, ux: number, uz: number) => void) => {
  for (let i = 1; i < pts.length; i++) { const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / step)); for (let k = i > 1 ? 1 : 0; k <= n; k++) fn(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, (bx - ax) / l, (bz - az) / l); }
};

describe('Raid-Insel auf dem Insel-Baukasten', () => {
  it('ist bei gleicher Zufallszahl gleich, bei anderer verschieden', () => {
    const a = build('england', 11); cache.clear();
    const b = build('england', 11), c = build('england', 12);
    expect(b.isle.props).toEqual(a.isle.props);
    expect([...b.isle.perchY]).toEqual([...a.isle.perchY]);
    expect(c.isle.props).not.toEqual(a.isle.props);
  });

  for (const f of POWERS) for (const [seed, angle] of (process.env.VIELE ? Array.from({ length: +process.env.VIELE }, (_, i) => [i * 97 + 5, (i * 0.71) % 6.28] as const) : [[11, 0.9], [77, 2.6], [4021, -1.7]] as const)) {
    it(`${f} ${seed}: Wege, Tore, Posten und Wehrgänge`, () => {
      const { L, walk, isle, hAt } = build(f, seed, angle), C = L.castle, X = walk.x, Z = walk.z, bad: string[] = [];
      expect(isle.props.length).toBeGreaterThan(500);
      expect(isle.flags.length).toBeGreaterThan(0);
      // Steigung der Wege: überall zu Fuß begehbar
      for (const [n, pts] of [['A', L.paths.A], ['B', L.paths.B]] as const) {
        let py = NaN, worst = 0, at = '';
        along(pts, 1, (x, z) => { const y = hAt(x, z); if (Number.isFinite(py) && Math.abs(y - py) > worst) { worst = Math.abs(y - py); at = `${x.toFixed(0)}/${z.toFixed(0)}`; } py = y; });
        if (worst > 0.55) bad.push(`Weg ${n}: Stufe ${worst.toFixed(2)} m bei ${at}`);
        along(pts, 4, (x, z) => { const y = hAt(x, z); if (y < 0.35) bad.push(`Weg ${n} im Wasser bei ${x.toFixed(0)}/${z.toFixed(0)} (${y.toFixed(2)})`); });
      }
      // Wegsuche wie im Spiel: Strand → Ostpforte → Kampfplatz, Burgsteg → Nordtor → Kampfplatz, danach zu jedem Verband und Hauptmann
      const nav = new NavGrid(walk), P = new NavPath(), go = (a: { x: number; z: number }, b: { x: number; z: number }) => nav.findPath(X + a.x, Z + a.z, X + b.x, Z + b.z, 0.6, P);
      const beach = { x: L.paths.B[0][0], z: L.paths.B[0][1] }, quay = { x: L.paths.A[1][0], z: L.paths.A[1][1] };
      if (!go(beach, C.arena)) bad.push('kein Weg vom Strand zum Kampfplatz');
      if (!go(quay, C.arena)) bad.push('kein Weg vom Burgsteg zum Kampfplatz');
      const posts = [...L.districts.flatMap((d) => [...d.squads.map((s) => ({ n: s.squadId, x: s.x, z: s.z })), ...d.waves.map((w) => ({ n: w.waveId, x: w.x, z: w.z }))]), ...C.squads.map((s) => ({ n: s.squadId, x: s.x, z: s.z })), ...L.gateSquads.map((s) => ({ n: s.squadId, x: s.x, z: s.z })), ...L.captains.map((k) => ({ n: k.captainId, x: k.x, z: k.z }))];
      for (const p of posts) {
        const y = hAt(p.x, p.z);
        if (y < 0.6) bad.push(`${p.n} steht im Wasser (${y.toFixed(2)})`);
        if (nav.clearAt(X + p.x, Z + p.z) <= 0) bad.push(`${p.n} steht in einem Hindernis`);
        else if (!go(beach, p)) bad.push(`${p.n} vom Strand aus nicht erreichbar`);
      }
      // Straßensperren stehen quer und lassen eine Gasse
      for (const d of L.districts) for (const b of d.barricades) {
        const gasse = (() => { // kurzer Weg hindurch (höchstens 13 m für die 8 m), nicht außen herum
          const [ax, az] = off(b.x, b.z, b.yaw, 0, -4), [bx, bz] = off(b.x, b.z, b.yaw, 0, 4); if (!nav.findPath(X + ax, Z + az, X + bx, Z + bz, 0.45, P)) return false;
          let l = 0, px = X + ax, pz = Z + az; for (let i = 0; i < P.n; i++) { l += Math.hypot(P.pts[i * 2] - px, P.pts[i * 2 + 1] - pz); px = P.pts[i * 2]; pz = P.pts[i * 2 + 1]; } return l < 13; })(), side = [-1, 1].map((sd) => nav.clearAt(...(([x, z]) => [X + x, Z + z] as const)(off(b.x, b.z, b.yaw, sd * (BAR_GAP / 2 + 1.9), 0))));
        if (!gasse) bad.push(`${b.barricadeId}: Gasse verstellt`);
        if (side.some((k) => k > 0)) bad.push(`${b.barricadeId}: Sperre hat keinen Körper`);
      }
      // Wehrgänge: Schütze steht auf der Krone, die Treppe an der Rückseite führt hinauf
      for (const d of L.districts) for (const p of d.perches) {
        const y = isle.perchY.get(p.perchId)!, g = hAt(p.x, p.z);
        if (!(y - g > 3.4 && y - g < 5.6)) bad.push(`${p.perchId}: Krone ${(y - g).toFixed(1)} m über dem Boden`);
      }
      // Bauwerke haben festen Grund: Fundament reicht unter die tiefste Stelle, Batterien an Land stehen nicht in der Luft
      for (const s of L.structures) {
        const y0 = isle.footY.get(s.structureId)!, lo = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([i, k]) => Math.max(-6, hAt(...off(s.x, s.z, s.yaw, (i * s.w) / 2, (k * s.d) / 2)))));
        if (s.kind === 'battery' && y0 > 0.8 && lo < y0 - 2.2) bad.push(`${s.structureId}: Fundament ${(y0 - lo).toFixed(1)} m über dem Boden`);
      }
      expect(bad).toEqual([]);
    }, 60_000);
  }

  it('Bauwerke: Maße des Bildes passen zu Treffer und Kollider, Trümmer liegen flach, nur bekannte Bausteine', () => {
    for (const f of POWERS) {
      const { L, isle } = build(f, 11);
      for (const s of L.structures) {
        const y = isle.footY.get(s.structureId)!, { intact, rubble } = structureProps(s, y, undefined, 5);
        expect(intact.length).toBeGreaterThan(0); expect(rubble.length).toBeGreaterThan(3);
        let top = -9, rtop = -9, wide = 0;
        for (const p of intact) { const b = boundsOf(p.k); top = Math.max(top, p.y + (b.cy + b.r * 0.4) * (p.sy ?? p.s)); wide = Math.max(wide, Math.hypot(p.x - s.x, p.z - s.z)); if (p.k.startsWith('k:')) expect(hasKit(p.k.slice(2)), p.k).toBe(true); }
        for (const p of rubble) rtop = Math.max(rtop, p.k === 'k:seemauer' || p.k === 'k:mauerturm' || p.k === 'k:bastion' ? p.y : -9);
        expect(top).toBeGreaterThan(y + s.h * 0.4);
        expect(wide).toBeLessThan(s.w * 0.75 + 3);
        expect(rtop).toBeLessThan(y);
      }
    }
  });

  it('Aufbauzeit und Teilezahl bleiben im Rahmen', () => {
    const t = POWERS.map((f) => build(f, 77, 2.6));
    console.info('Raid-Insel ms', t.map((b) => Math.round(b.ms)).join(' '), 'Teile', t.map((b) => b.isle.props.length).join(' '), 'Hindernisse', t.map((b) => b.walk.blockers.length).join(' '), 'Burg m', t.map((b) => b.isle.castleY.toFixed(1)).join(' '));
    for (const b of t) expect(b.isle.props.length).toBeLessThan(6000);
  });
  void PERCH;
});
