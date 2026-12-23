// Grasteppich um die Kamera: fest je Weltzelle, dicht genug im Kampf, nie auf Pflaster, in Bauten oder über dem Boden, billig beim Gehen.
import './helpers/domStub';
import { describe, expect, it } from 'vitest';
import { Group, Matrix4, PerspectiveCamera, Vector3, type InstancedMesh, type Mesh } from 'three';
import { buildRaidLayout } from '../src/raid/raidLayout';
import { raidDef, raidIslandSteps, raidWalk } from '../src/raid/raidIsland600';
import { CARPET, cellRnd, GrassCarpet } from '../src/world/grassCarpet';
import { IslandGround } from '../src/world/islandGround';
import { STREU, STREUS, streuGeo } from '../src/world/islands600/streu600';
import { TUFTS } from '../src/world/grassCarpetGeo';
import type { IslandStyle } from '../src/data/regions';
import { Scatter } from '../src/world/vegetation';

const X = 4000, Z = -2600;
function island(seed = 77) {
  const L = buildRaidLayout('england', seed, 0.9), walk = raidWalk(L, X, Z), ground = new IslandGround(), root = new Group();
  ground.add(walk);
  const it = raidIslandSteps({ layout: L, def: raidDef(L, X, Z), walk, solo: ground, group: root, keep: new Set<Mesh>(), veg: new Scatter(), density: 0 });
  let s = it.next();
  while (!s.done) s = it.next();
  return { L, walk, ground, root };
}
const isl = island();
const carpet = () => { const c = new GrassCarpet(); c.register(c, isl.root, X, Z, isl.L.r, isl.walk); return c; };
const cam = (x: number, z: number) => { const c = new PerspectiveCamera(); c.position.set(x, (isl.ground.height(x, z) || 0) + 2, z); return c; };
const settle = (c: GrassCarpet, k: PerspectiveCamera) => { for (let i = 0; i < 24; i++) c.update(k, isl.ground, 1, true); };
const tufts = (c: GrassCarpet) => {
  const out: Vector3[] = [], m = new Matrix4();
  for (const o of c.group.children as InstancedMesh[]) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); out.push(new Vector3().setFromMatrixPosition(m)); }
  return out;
};

describe('Grasteppich', () => {
  it('liefert je Weltzelle immer denselben Zufall', () => {
    expect(cellRnd(12, -7, 3)).toBe(cellRnd(12, -7, 3));
    expect(cellRnd(12, -7, 3)).not.toBe(cellRnd(13, -7, 3));
    let s = 0; for (let i = 0; i < 4000; i++) s += cellRnd(i, i * 7 - 900, 1);
    expect(s / 4000).toBeGreaterThan(0.47); expect(s / 4000).toBeLessThan(0.53);
  });
  it('steht dicht in den Kampfvierteln, auf dem Boden, außerhalb von Bauten und Wegen', () => {
    const c = carpet(); let sum = 0;
    for (const d of isl.L.districts) {
      const k = cam(X + d.x, Z + d.z); settle(c, k); const t = tufts(c); sum += t.length;
      for (let i = 0; i < t.length; i += 7) {
        const p = t[i], y = isl.ground.height(p.x, p.z);
        expect(Math.abs(p.y - y)).toBeLessThan(0.12);
        for (const b of isl.ground.blockersNear(isl.walk, p.x, p.z)) if (b.hw === undefined) expect(Math.hypot(p.x - b.x, p.z - b.z)).toBeGreaterThan(b.r);
        expect(Math.hypot(p.x - k.position.x, p.z - k.position.z)).toBeLessThan(CARPET.r + 0.01);
      }
    }
    expect(sum / isl.L.districts.length).toBeGreaterThan(3000);
  });
  it('bleibt beim Hin- und Hergehen gleich und rechnet nur den Rand neu', () => {
    const c = carpet(), d = isl.L.districts[1], a = cam(X + d.x, Z + d.z), b = cam(X + d.x + 9, Z + d.z - 6);
    settle(c, a); const before = tufts(c).map((p) => `${p.x.toFixed(3)}:${p.z.toFixed(3)}`).sort(), n0 = c.stats.cells;
    a.position.x += CARPET.cell; c.update(a, isl.ground, 1, true); expect(c.stats.cells - n0).toBeLessThan(CARPET.n * 2.2); a.position.x -= CARPET.cell;
    settle(c, b); settle(c, a);
    expect(tufts(c).map((p) => `${p.x.toFixed(3)}:${p.z.toFixed(3)}`).sort()).toEqual(before);
  });
  it('verschwindet mit der Insel, in der Höhe und auf See', () => {
    const c = carpet(), d = isl.L.districts[1], k = cam(X + d.x, Z + d.z); settle(c, k); expect(c.group.visible).toBe(true);
    k.position.y += CARPET.maxUp + 5; c.update(k, isl.ground, 1, true); expect(c.group.visible).toBe(false);
    k.position.y -= CARPET.maxUp + 5; c.update(k, isl.ground, 1, true); expect(c.group.visible).toBe(true);
    c.unregister(c); c.update(k, isl.ground, 1, true); expect(c.group.visible).toBe(false);
  });
  it('kostet beim Laufen kaum Rechenzeit', () => {
    const c = carpet(), d = isl.L.districts[1], k = cam(X + d.x, Z + d.z); settle(c, k);
    // Arbeit zählen statt Wanduhr (die läuft unter Last der ganzen Suite davon): neu gerechnete Zellen auf 28,8 m Weg
    const n0 = c.stats.cells; for (let i = 0; i < 240; i++) { k.position.x += 0.12; c.update(k, isl.ground, 1, true); }
    const rows = Math.ceil((240 * 0.12) / CARPET.cell) + 1;
    expect(c.stats.cells - n0).toBeLessThanOrEqual(rows * CARPET.n);
  });
  it('streut Steine, Laub und Strandgut auf offenen Boden, am Saum von Fels und Mauern dichter', () => {
    const c = carpet(), form = new Map<number, number>(); let nearN = 0, nearA = 0, farN = 0, farA = 0;
    for (const d of isl.L.districts) {
      const k = cam(X + d.x, Z + d.z); settle(c, k);
      const at = new Set<string>(), m = new Matrix4(), p = new Vector3();
      (c.group.children as InstancedMesh[]).forEach((o, w) => {
        const f = (w % (TUFTS + STREUS)) - TUFTS; if (f < 0) return;
        form.set(f + TUFTS, (form.get(f + TUFTS) ?? 0) + o.count);
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, m); p.setFromMatrixPosition(m); at.add(`${Math.floor(p.x)}:${Math.floor(p.z)}`);
          expect(Math.abs(p.y - isl.ground.height(p.x, p.z))).toBeLessThan(0.16);
        }
      });
      // Anteil der Quadratmeter mit Streu: im Meter vor festen Dingen gegen freies Feld (15 m um die Kamera)
      for (let x = -15; x <= 15; x++) for (let z = -15; z <= 15; z++) {
        const wx = Math.floor(k.position.x) + x, wz = Math.floor(k.position.z) + z; let g = 99;
        for (const b of isl.ground.blockersNear(isl.walk, wx + 0.5, wz + 0.5)) {
          const X0 = wx + 0.5 - b.x, Z0 = wz + 0.5 - b.z, c0 = Math.cos(b.yaw ?? 0), s0 = Math.sin(b.yaw ?? 0);
          if (b.hw === undefined || b.hd === undefined) { if (b.r > 0.6) g = Math.min(g, Math.hypot(X0, Z0) - b.r); } else g = Math.min(g, Math.hypot(Math.max(0, Math.abs(X0 * c0 - Z0 * s0) - b.hw), Math.max(0, Math.abs(X0 * s0 + Z0 * c0) - b.hd)));
        }
        const hit = at.has(`${wx}:${wz}`) ? 1 : 0;
        if (g > 0.2 && g < 1) { nearA++; nearN += hit; } else if (g > 3) { farA++; farN += hit; }
      }
    }
    expect((form.get(STREU.stein) ?? 0) + (form.get(STREU.steinfern) ?? 0)).toBeGreaterThan(300);
    expect(form.get(STREU.laub) ?? 0).toBeGreaterThan(20);
    expect(nearA).toBeGreaterThan(30);
    expect(nearN / nearA).toBeGreaterThan(farN / farA);
  });
  it('baut die Streu je Landschaft einmal, endlich, flach und mit sichtbarer Farbe', () => {
    for (const st of ['tropisch', 'atoll', 'festland', 'weinland', 'kreide', 'nord', 'nebel', 'klippe', 'sturm', 'glut', 'schlund'] as IslandStyle[]) for (let k = TUFTS; k < TUFTS + STREUS; k++) {
      const g = streuGeo(st, k); expect(streuGeo(st, k)).toBe(g);
      const P = g.attributes.position, C = g.attributes.color; let sum = 0;
      for (let i = 0; i < P.count; i++) {
        expect(Number.isFinite(P.getX(i) + P.getY(i) + P.getZ(i))).toBe(true);
        expect(P.getY(i), `${st} ${k}`).toBeLessThan(0.16); expect(Math.hypot(P.getX(i), P.getZ(i))).toBeLessThan(0.95);
        sum += C.getX(i) + C.getY(i) + C.getZ(i);
      }
      expect(sum / P.count, `${st} ${k}`).toBeGreaterThan(0.06);
      expect(g.index!.count / 3, `${st} ${k}`).toBeLessThan(k === STREU.steinfern ? 320 : 1500);
    }
  });
});
