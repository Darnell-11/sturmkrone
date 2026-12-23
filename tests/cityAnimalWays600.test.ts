/** Update 6.0 (C2): Hunde und Katzen von Ankerglück gehen nur dort, wo Boden ist: nie übers Wasser, nicht durch Mauern oder Kisten, keine hohen Stufen. */
import { describe, expect, it } from 'vitest';
import { ANKER_LIFE } from '../src/data/ankerLifeBlueprint';
import { ANKER_STALLS } from '../src/data/ankerIsland';
import { DOG_BODY, dogClear } from '../src/life/islandWildlife';
import { LifeNav } from '../src/life/lifeNav';
import { buildAnkerOffline } from './helpers/ankerBuild';
import { ankerGround, heightAt, pushAt } from './helpers/ankerGround';

const built = buildAnkerOffline(), g = ankerGround(built), nav = new LifeNav(ANKER_LIFE.nav), W = ANKER_LIFE.wildlife;
/** jeder Weg eines Tiers wie im Spiel (`IslandWildlife.route`: Hunde unter 4 m geradeaus, sonst das Wegenetz; Katzen immer das Netz), alle 0,2 m geprüft */
function check(name: string, at: readonly (readonly [number, number])[], r: number, step: number, direct: number): string[] {
  const bad: string[] = [], out = new Float32Array(400);
  for (let a = 0; a < at.length; a++) for (let b = 0; b < at.length; b++) {
    if (a === b) continue;
    const [sx, sz] = at[a], [tx, tz] = at[b];
    let n = 1; out[0] = tx; out[1] = tz;
    if (Math.hypot(tx - sx, tz - sz) >= direct) n = nav.path(sx, sz, tx, tz, out);
    let x = sx, z = sz, y = heightAt(g, sx, sz);
    if (!n) bad.push(`${name} ${a}->${b} kein Weg`);
    for (let i = 0; i < n; i++) {
      const ex = out[i * 2], ez = out[i * 2 + 1], k = Math.max(1, Math.ceil(Math.hypot(ex - x, ez - z) / 0.2)), x0 = x, z0 = z;
      for (let q = 1; q <= k; q++) {
        x = x0 + ((ex - x0) * q) / k; z = z0 + ((ez - z0) * q) / k;
        const h = heightAt(g, x, z, y + 0.3), p = pushAt(g, x, z, r, h);
        if (!(h > 0.15) || Math.abs(h - y) > step || p > 0.05) bad.push(`${name} ${a}->${b} ${i === n - 1 ? 'Ende' : 'Netz'} ${x.toFixed(1)},${z.toFixed(1)} h ${h.toFixed(2)} Stufe ${(h - y).toFixed(2)} Druck ${p.toFixed(2)}`);
        y = h;
      }
    }
  }
  return bad;
}
describe('Wege der Stadttiere', () => {
  it('Hunde', () => {
    const bad = W.dogZones.flatMap((z, i) => check(`Hund ${i}`, [...z.spots.map((s) => [s[0], s[1]] as const), [z.shelter[0], z.shelter[1]] as const], 0.22, 0.5, 4));
    expect(bad).toEqual([]);
  });
  it('Katzen', () => {
    const bad = W.catZones.flatMap((z, i) => check(`Katze ${i}`, [...z.spots.map((s) => [s[4]!, s[5]!] as const), [z.shelter[0], z.shelter[1]] as const], 0.14, 0.52, 0));
    expect(bad).toEqual([]);
    expect(W.catZones.map((z) => z.spots.length).every((n) => n >= 3)).toBe(true);
  });
  it('Hunde gehen Personen aus dem Weg: von vorn, von der Seite und im Stand, bis nichts mehr überlappt', () => {
    const o = { x: 0, z: 0 };
    for (const [px, pz] of [[0, 0.5], [0.1, 0.3], [-0.3, 0], [0.05, -0.3], [0, 0]]) {
      let x = 0, z = 0, k = 0;
      for (; k < 120; k++) { if (dogClear(x, z, 0, px, pz, o) <= 0.001) break; const l = Math.hypot(o.x, o.z), s = Math.min(l, DOG_BODY.step / 60) / l; x += o.x * s; z += o.z * s; }
      expect(k, `${px}/${pz}`).toBeLessThan(90);
      expect(Math.hypot(x, z)).toBeLessThan(1.1);
    }
    expect(dogClear(0, 0, 0, 0, 1.4, o)).toBe(0);
    expect(o).toEqual({ x: 0, z: 0 });
  });
  it('Möwen sitzen auf dem Pfostenkopf der Poller, nicht über der Taurolle daneben', () => {
    const pol = built.heroProps.filter((p) => p.kind === 'poller').map((p) => [p.x + 0.02 * p.s * Math.cos(p.yaw) - 0.42 * p.s * Math.sin(p.yaw), p.y + 1.575 * p.s, p.z - 0.02 * p.s * Math.sin(p.yaw) - 0.42 * p.s * Math.cos(p.yaw)]);
    for (const q of W.gullPerches) expect(Math.min(...pol.map((p) => Math.hypot(p[0] - q.x, p[1] - q.y, p[2] - q.z))), `${q.x}/${q.z}`).toBeLessThan(0.05);
  });
  it('keine Katze sitzt auf den Kisten der Gewürzstände (darauf stehen Brotkorb und Backwaren)', () => {
    const taken = ANKER_STALLS.map(([x, z, yaw]) => [x - Math.cos(yaw) * 2, z + Math.sin(yaw) * 2]);
    for (const z of W.catZones) for (const s of z.spots) expect(Math.min(...taken.map((q) => Math.hypot(s[0] - q[0], s[1] - q[1])))).toBeGreaterThan(0.7);
  });
  it('Katzen springen vom Boden neben der Kiste hinauf (0,15 bis 1,75 m hoch, höchstens 1,5 m weit)', () => {
    for (const z of W.catZones) for (const [x, zz, y, , fx, fz] of z.spots) {
      const up = y - heightAt(g, fx!, fz!);
      expect(up).toBeGreaterThan(0.15); expect(up).toBeLessThan(1.76); expect(Math.hypot(fx! - x, fz! - zz)).toBeLessThan(1.55);
    }
  });
});
