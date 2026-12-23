// 6.0 · Phase 5.3: Rollen der Landgegner (Schild deckt, Schützen weichen, faire Vorwarnung) und Massenlauf ohne Feststecken.
import { describe, expect, it } from 'vitest';
import { ROLE, backoffSpot, fairWindup, guardSpot, roleOf, wardOf, type RoleMate } from '../src/ai/landRoles';
import { NavAgent, NavGrid, unstick } from '../src/ai/navGrid';
import { ENEMIES } from '../src/data/combat';
import { IslandGround, shelfOf, type Blocker, type WalkIsland } from '../src/world/islandGround';

const mate = (x: number, z: number, def: RoleMate['def'], o: Partial<RoleMate> = {}): RoleMate => ({ x, z, alive: true, aggro: true, hp: 100, maxHp: 100, def, ...o });
const island = (blockers: Blocker[], r = 60): WalkIsland => ({ x: 0, z: 0, r, coast: [], shelf: shelfOf(r), hills: [], blockers } as unknown as WalkIsland);

describe('Rollen', () => {
  it('kommen aus den Gegnerdaten; Bosse behalten ihr eigenes Verhalten', () => {
    expect(roleOf(ENEMIES.schildtraeger)).toBe('front');
    expect(roleOf(ENEMIES.matrose)).toBe('nah');
    expect(roleOf(ENEMIES.musketier)).toBe('fern');
    expect(roleOf(ENEMIES.fajiwirker)).toBe('fern');
    expect(roleOf(ENEMIES.legende)).toBe('nah');
    expect(roleOf({ keep: 1.8, aura: { regen: 0.012 } })).toBe('stuetze');
  });

  it('ein Schildträger deckt den bedrängten Schützen, den Heiler zuerst, und niemanden, der sicher ist', () => {
    const me = mate(0, 0, ENEMIES.schildtraeger), far = mate(5, 0, ENEMIES.musketier), heal = mate(-5, 0, { keep: 1.8, aura: { regen: 0.01 } }), blade = mate(1, 1, ENEMIES.matrose);
    expect(wardOf(me, [me, blade], 0, 8)).toBeNull();
    expect(wardOf(me, [me, blade, far], 0, 8)).toBe(far);
    expect(wardOf(me, [me, blade, far, heal], 0, 8)).toBe(heal);
    expect(wardOf(me, [me, far], 0, 40)).toBeNull();
    expect(wardOf(me, [me, mate(5, 0, ENEMIES.musketier, { alive: false })], 0, 8)).toBeNull();
  });

  it('der Schild steht zwischen Ziel und Schützling, zwei Schilde nebeneinander', () => {
    const w = { x: 2, z: 3 }, a = guardSpot(w, 2, 13, 1, { x: 0, z: 0 }), b = guardSpot(w, 2, 13, -1, { x: 0, z: 0 });
    for (const s of [a, b]) { expect(s.z).toBeGreaterThan(w.z + 2); expect(s.z).toBeLessThan(13); }
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(ROLE.guardSide * 2, 5);
    // Ziel fast beim Schützling: nie hinter das Ziel
    expect(guardSpot(w, 2, 4, 1, { x: 0, z: 0 }).z).toBeLessThan(4);
  });

  it('Schützen weichen vom Ziel weg, an der Wand zur Seite, und stehen, wenn alles versperrt ist', () => {
    const out = { x: 0, z: 0 };
    expect(backoffSpot(null, 0, 0, 0, -3, 0.45, 1, out)).toBe(true);
    expect(out.z).toBeCloseTo(ROLE.back, 5);
    const wall = new NavGrid(island([{ x: 0, z: 2.6, r: 12, hw: 12, hd: 0.5, yaw: 0 }]));
    expect(backoffSpot(wall, 0, 0, 0, -3, 0.45, 1, out)).toBe(true);
    expect(Math.abs(out.x)).toBeGreaterThan(2);
    expect(Math.hypot(out.x, out.z + 3)).toBeGreaterThan(3);
    const box = new NavGrid(island([{ x: 0, z: 1.6, r: 3, hw: 3, hd: 0.4, yaw: 0 }, { x: 1.7, z: 0, r: 3, hw: 0.4, hd: 3, yaw: 0 }, { x: -1.7, z: 0, r: 3, hw: 0.4, hd: 3, yaw: 0 }]));
    expect(backoffSpot(box, 0, 0, 0, -3, 0.45, 1, out)).toBe(false);
  });

  it('Angriffe aus dem Rücken werden länger angekündigt, sichtbare und die der Bosse nicht', () => {
    // Angreifer steht bei (0, 5) und schaut nach −z zum Ziel; das Ziel schaut zu ihm (0) oder weg (π)
    expect(fairWindup(0.45, Math.PI, 0, false)).toBeCloseTo(0.45, 6);
    expect(fairWindup(0.45, Math.PI, Math.PI, false)).toBeGreaterThanOrEqual(ROLE.behindMin);
    expect(fairWindup(1, Math.PI, Math.PI, false)).toBeCloseTo(ROLE.behindK, 6);
    expect(fairWindup(1, Math.PI, Math.PI, true)).toBe(1);
    expect(fairWindup(1, Math.PI, NaN, false)).toBe(1);
  });
});

describe('Massenlauf: niemand bleibt an Toren, Mauern oder Palmen hängen', () => {
  it('60 Läufer durch ein 3 m breites Tor mit Palmen dahinter kommen alle an', () => {
    const blockers: Blocker[] = [{ x: -11.5, z: 0, r: 10, hw: 10, hd: 0.5, yaw: 0 }, { x: 11.5, z: 0, r: 10, hw: 10, hd: 0.5, yaw: 0 }];
    for (let i = 0; i < 26; i++) blockers.push({ x: Math.sin(i * 2.4) * (4 + (i % 7) * 2.1), z: 6 + ((i * 1.7) % 16), r: 0.35 });
    const isl = island(blockers), nav = new NavGrid(isl), g = new IslandGround();
    g.islands.push(isl); g.reindex();
    const R = 0.45, S = Array.from({ length: 60 }, (_, i) => ({ x: ((i % 12) - 5.5) * 1.4, z: -8 - Math.floor(i / 12) * 1.5, gx: (((i * 7) % 12) - 5.5) * 1.5, gz: 26 + Math.floor(i / 12) * 1.7, agent: new NavAgent(), hops: 0, done: -1 }));
    const DT = 1 / 30, st = { x: 0, z: 0 };
    // Angekommene treten zur Seite: geprüft wird der Weg, nicht das Gedränge am Ziel
    let t = 0;
    for (; t < 75 && S.some((s) => s.done < 0); t += DT) for (const s of S) {
      const d = Math.hypot(s.gx - s.x, s.gz - s.z);
      if (d < 1.6) { if (s.done < 0) s.done = t; continue; }
      s.agent.steer(nav, s.x, s.z, s.gx, s.gz, R, DT, st);
      let x = s.x + st.x * 3.4 * DT, z = s.z + st.z * 3.4 * DT;
      for (const o of S) { if (o === s || o.done >= 0) continue; const dx = x - o.x, dz = z - o.z, q = Math.hypot(dx, dz); if (q > 1e-4 && q < R * 2) { const k = Math.min(0.5 * (R * 2 - q), 3 * DT) / q; x += dx * k; z += dz * k; } }
      const c = g.constrain(x, z, R); s.x = c.x; s.z = c.z;
      // wie `Enemy.freeWedge`: im Gedränge wird gewartet, versetzt wird nur, wer an einem Hindernis hängt
      if (s.agent.wedged) { s.agent.clearWedge(); if (S.some((o) => o !== s && o.done < 0 && Math.hypot(o.x - s.x, o.z - s.z) < R * 2 + 0.35)) continue; s.hops++; const u = unstick(g, s.x, s.z, s.gx, s.gz, R, 0); if (u) { s.x = u.x; s.z = u.z; } }
    }
    const open = S.filter((s) => s.done < 0);
    expect(open.map((s) => [s.x.toFixed(1), s.z.toFixed(1)])).toEqual([]);
    expect(S.reduce((n, s) => n + s.hops, 0)).toBeLessThan(6);
  });
});
