import { describe, expect, it } from 'vitest';
import { AssetStreamingPool } from '../src/core/assetStreamingPool';
import { SHIP_POOL, ShipBudgetError, ShipClassPool, shipPoolKey } from '../src/core/shipClassPool';
import { allHoleSockets, BREACH_BITS, breachCount, holeSockets, lowerDeckFloorOf, SOCKET_COUNTS } from '../src/data/shipSockets';
import { SHIP_CLASSES } from '../src/data/ships';
import { deckHeightOf } from '../src/entities/ship/bowRig';
import { hullFnsOf, hullSideX } from '../src/entities/ship/hullMath';
import {
  cleanProfile, cleanShipDamage, cleanShipLocal, cleanState, copyState, damagePacketDue, MMO, newPlayerState, newProfile, SHIP_LOCAL_BOUNDS,
} from '../src/net/mmoProtocol';
import { RIDE_BOUNDS } from '../src/net/partyRules';

describe('Lecks-Sockel je Klasse (4.9.8c-1)', () => {
  it('feste Zahlen 6/10/12/16/20/24/24, alle Klassen, Bits passen in 24', () => {
    expect(SHIP_CLASSES.map((c) => holeSockets(c).length)).toEqual([6, 10, 12, 16, 20, 24, 24]);
    for (const c of SHIP_CLASSES) expect(SOCKET_COUNTS[c.id]).toBeLessThanOrEqual(BREACH_BITS);
  });

  it('deterministisch und bitgleich bei jedem Aufruf', () => {
    expect(JSON.stringify(allHoleSockets())).toBe(JSON.stringify(allHoleSockets()));
  });

  it('jeder Sockel sitzt auf der Außenhaut, im Rumpf, mit Normale nach außen und Gegennormale nach innen', () => {
    for (const c of SHIP_CLASSES) {
      const D = deckHeightOf(c), fn = hullFnsOf(c.id);
      const socks = holeSockets(c);
      const sides = { steuerbord: 0, backbord: 0 };
      for (const s of socks) {
        sides[s.side]++;
        expect(Math.sign(s.x)).toBe(s.side === 'steuerbord' ? 1 : -1);
        expect(Math.abs(Math.abs(s.x) - hullSideX(c, D, fn, s.z, s.y))).toBeLessThan(0.002);
        expect(Math.abs(s.z)).toBeLessThan(c.L / 2 * 0.9);
        expect(s.y).toBeGreaterThan(0.2);
        expect(s.y).toBeLessThan(D);
        expect(Math.hypot(...s.out)).toBeCloseTo(1, 2);
        expect(Math.sign(s.out[0])).toBe(Math.sign(s.x));
        expect(s.in.map((v, k) => v + s.out[k]).every((v) => Math.abs(v) < 1e-9)).toBe(true);
      }
      expect(sides.steuerbord).toBe(sides.backbord);
      expect(new Set(socks.map((s) => s.i)).size).toBe(socks.length);
      expect(lowerDeckFloorOf(c)).toBeGreaterThanOrEqual(0.45);
    }
  });

  it('Bitmasken zählen offene Lecks', () => {
    expect(breachCount(0)).toBe(0);
    expect(breachCount(0b1011)).toBe(3);
    expect(breachCount((1 << 24) - 1)).toBe(24);
  });
});

describe('MMO-Typen: Schiffsraum, Ausbaustufen, Schadenspaket', () => {
  it('ShipLocalRide wird geprüft und begrenzt (Unterdeck bis −3,5 m)', () => {
    expect(cleanShipLocal({ lx: 1, ly: -2.25, lz: -6, localYaw: 0.5, deckZone: 3 })).toEqual({ lx: 1, ly: -2.25, lz: -6, localYaw: 0.5, deckZone: 3 });
    expect(cleanShipLocal({ lx: 99, ly: -99, lz: 0, localYaw: 0, deckZone: 7 })).toEqual({ lx: SHIP_LOCAL_BOUNDS.x, ly: SHIP_LOCAL_BOUNDS.yMin, lz: 0, localYaw: 0, deckZone: 0 });
    expect(cleanShipLocal({ lx: NaN, ly: 0, lz: 0, localYaw: 0 })).toBeNull();
    expect(cleanShipLocal('x')).toBeNull();
    expect(RIDE_BOUNDS.yMin).toBeLessThanOrEqual(-2.25);
  });

  it('Zustand trägt Blickrichtung und Zone an Bord, auch über copyState', () => {
    const st = cleanState({ ...newPlayerState(), ride: 'p1', rx: 1, ry: -2.25, rz: 3, ryaw: 1.2, rzone: 3 })!;
    expect(st.ryaw).toBe(1.2);
    expect(st.rzone).toBe(3);
    expect(cleanState({ ...newPlayerState(), rzone: 9 })!.rzone).toBe(0);
    const c = copyState(st, newPlayerState());
    expect([c.ryaw, c.rzone]).toEqual([1.2, 3]);
  });

  it('Steckbrief trägt Rumpf/Segel/Kanonen-Stufe 1 … 5 (fehlend = 1)', () => {
    const p = cleanProfile({ ...newProfile('a'), hullEvo: 4, sailEvo: 9, cannonEvo: 0 })!;
    expect([p.hullEvo, p.sailEvo, p.cannonEvo]).toEqual([4, 5, 1]);
    const old = cleanProfile({ id: 'b', name: 'Alt' })!;
    expect([old.hullEvo, old.sailEvo, old.cannonEvo]).toEqual([1, 1, 1]);
  });

  it('Schadenspaket: 24-Bit-Maske, Bilge 0 … 100 %, höchstens 4 Hz und nie doppelt', () => {
    expect(MMO.damageHz).toBeLessThanOrEqual(4);
    // 4.9.8c-3: ältere Pakete (nur Maske) gelten als Stufe 1 je offenem Bit; Stufen, Flickbretter und Planken kommen dazu
    const lv5 = 1 + 1 * 16; // Bits 0 und 2 → Stufe 1
    expect(cleanShipDamage({ ship: 's1', breachMask: 2 ** 30 + 5, bilgeLevel: 140 })).toEqual({ ship: 's1', breachMask: 5, bilgeLevel: 100, breachLevels: lv5, patchedMask: 0, planksRemaining: 24 });
    const all = cleanShipDamage({ ship: 's1', breachMask: -1, bilgeLevel: -3 })!;
    expect([all.breachMask, all.bilgeLevel]).toEqual([(1 << 24) - 1, 0]);
    expect(cleanShipDamage({ breachMask: 1 })).toBeNull();
    const a = cleanShipDamage({ ship: 's', breachMask: 1, bilgeLevel: 10 })!, b = cleanShipDamage({ ship: 's', breachMask: 3, bilgeLevel: 10 })!;
    expect(damagePacketDue(0.1, a, b)).toBe(false);
    expect(damagePacketDue(0.25, a, b)).toBe(true);
    expect(damagePacketDue(5, a, { ...a })).toBe(false);
    expect(damagePacketDue(0.3, null, a)).toBe(true);
  });

  it('Protokoll-Datei bleibt abstreifbares TypeScript (Relay-Server lädt sie direkt)', async () => {
    const fs = await import('node:fs');
    const src = fs.readFileSync('src/net/mmoProtocol.ts', 'utf8');
    expect(src).not.toMatch(/\benum\s+\w+/);
    expect(src).not.toMatch(/\bnamespace\s+\w+/);
    expect(src).not.toMatch(/from 'three'/);
  });
});

describe('Schiffs-Pool ship:<klasse> (LRU, höchstens 3 Klassen, Deckel je Stufe)', () => {
  const mb = 1048576;
  const mk = () => new AssetStreamingPool(4096 * mb);
  const src = (name: string, size: number, log: string[]) => ({
    load: async () => ({ name, size }),
    bytes: (v: { size: number }) => v.size,
    dispose: (v: { name: string }) => { log.push(v.name); },
  });

  it('Deckel: Ultra 335 MB, Hoch 115 MB, Mobil 110 MB je Klasse (4.9.8c-8 mit den Meshy-Bausteinen)', () => {
    expect(SHIP_POOL.capMb.ultra).toBe(335);
    expect(SHIP_POOL.capMb.high).toBe(115);
    expect(SHIP_POOL.maxClasses).toBe(3);
  });

  it('die vierte Klasse verdrängt die am längsten unbenutzte und entsorgt sie vollständig', async () => {
    const pool = mk(), log: string[] = [];
    const ships = new ShipClassPool(pool, 'high');
    await ships.get('schaluppe', src('schaluppe', 40 * mb, log));
    await ships.get('brigg', src('brigg', 50 * mb, log));
    await ships.get('fregatte', src('fregatte', 90 * mb, log));
    await ships.get('schaluppe', src('schaluppe', 40 * mb, log)); // Treffer, rückt nach hinten
    expect(ships.loaded()).toEqual(['brigg', 'fregatte', 'schaluppe']);
    await ships.get('galeone', src('galeone', 100 * mb, log));
    expect(log).toEqual(['brigg']);
    expect(ships.loaded()).toEqual(['fregatte', 'schaluppe', 'galeone']);
    expect(pool.has(shipPoolKey('brigg'))).toBe(false);
    expect(pool.stats.bytes).toBe((90 + 40 + 100) * mb);
    expect(ships.stats.evictions).toBe(1);
  });

  it('gehaltene (sichtbare) Klassen werden nie verdrängt', async () => {
    const pool = mk(), log: string[] = [];
    const ships = new ShipClassPool(pool, 'ultra');
    for (const k of ['a', 'b', 'c']) await ships.get(k, src(k, mb, log));
    ships.hold('a');
    await ships.get('d', src('d', mb, log));
    expect(log).toEqual(['b']);
    ships.release('a');
    await ships.get('e', src('e', mb, log));
    expect(log).toEqual(['b', 'a']);
  });

  it('ein Modell über dem Deckel wird entsorgt und abgelehnt', async () => {
    const pool = mk(), log: string[] = [];
    const ships = new ShipClassPool(pool, 'high');
    await expect(ships.get('linienschiff', src('linienschiff', 200 * mb, log))).rejects.toBeInstanceOf(ShipBudgetError);
    expect(log).toEqual(['linienschiff']);
    expect(ships.loaded()).toEqual([]);
    expect(pool.stats.bytes).toBe(0);
    expect(ships.stats.rejected).toBe(1);
    ships.setTier('ultra');
    await expect(ships.get('linienschiff', src('linienschiff', 200 * mb, log))).resolves.toEqual({ name: 'linienschiff', size: 200 * mb });
    ships.clear();
    expect(pool.stats.bytes).toBe(0);
  });
});
