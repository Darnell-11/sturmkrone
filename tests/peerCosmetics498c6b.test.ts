// 4.9.8c-6b: Mitspieler-Kosmetik – fremde Spieler-Schiffe zeigen Galionsfigur und Effekt in der Hoch-Fassung über ein eigenes, kleines Budget
// (höchstens 4 Schiffe, 25 MB), getrennt vom Schiffs-Pool des eigenen Schiffs; KI-Schiffe nie.
import { describe, expect, it } from 'vitest';
import { NO_PEER_GRANT, PEER_COSMETICS, grantLook, peerGrantKey, planPeerCosmetics, type PeerCosRequest } from '../src/entities/ship/peerCosmetics';
import { cosmeticKeys, shipCosmeticPlan } from '../src/entities/ship/cosmeticFit';
import { fremdKey, isPeerProp, MITSPIELER, peerPropKey, propBase, propBytesOf, propFile } from '../src/entities/ship/shipProps';
import { CARRIER_PROP_IDS, FIGUREHEAD_IDS } from '../src/data/shipCosmetics';

const MB = 1048576;
const req = (id: string, dist: number, fig?: string, fx?: string, gold = false, held = false): PeerCosRequest => ({ id, dist, held, look: { fig, fx, figGold: gold } });

describe('Mitspieler-Budget (4.9.8c-6b)', () => {
  it('höchstens 4 Schiffe und 25 MB; jedes Modell zählt einmal', () => {
    const reqs = FIGUREHEAD_IDS.map((f, i) => req(`p${i}`, 50 + i * 40, f, 'hellfire', i % 2 === 0));
    const p = planPeerCosmetics(reqs);
    expect(p.ships).toBeLessThanOrEqual(PEER_COSMETICS.maxShips);
    expect(p.bytes).toBeLessThanOrEqual(PEER_COSMETICS.capBytes);
    expect(new Set(p.models).size).toBe(p.models.length);
    let sum = 0;
    for (const id of p.models) sum += propBytesOf(id, false);
    expect(p.bytes).toBe(sum);
    // die Nächsten zuerst: das nächste Schiff bekommt Figur und Effekt
    expect(p.grants.get('p0')).toEqual({ fig: FIGUREHEAD_IDS[0], gold: true, fx: 'hellfire' });
  });

  it('gleiche Figur und gleicher Effekt bei vier Freunden: alle vier voll ausgestattet, Modelle nur einmal', () => {
    const reqs = [0, 1, 2, 3, 4].map((i) => req(`f${i}`, 30 + i, 'storm_lion', 'hellfire', true));
    const p = planPeerCosmetics(reqs);
    expect(p.ships).toBe(4);
    expect(p.grants.has('f4')).toBe(false);
    expect(p.models).toHaveLength(1 + CARRIER_PROP_IDS.length);
    for (const i of [0, 1, 2, 3]) expect(p.grants.get(`f${i}`)).toEqual({ fig: 'storm_lion', gold: true, fx: 'hellfire' });
  });

  it('passt Figur + Effekt nicht mehr, kommt erst die Figur allein, dann der Effekt allein – nie über den Deckel', () => {
    const big = (id: string) => (id.startsWith('figurehead_') ? 9 * MB : 2 * MB);
    const p = planPeerCosmetics([req('a', 10, 'storm_lion', 'hellfire'), req('b', 20, 'bone_kraken', 'ghostfire'), req('c', 30, 'ghost_siren')], big);
    expect(p.grants.get('a')).toEqual({ fig: 'storm_lion', gold: false, fx: 'hellfire' });
    // b: Figur 9 + Träger schon geladen = 24 MB ≤ 25
    expect(p.grants.get('b')).toEqual({ fig: 'bone_kraken', gold: false, fx: 'ghostfire' });
    expect(p.grants.has('c')).toBe(false);
    expect(p.bytes).toBeLessThanOrEqual(25 * MB);
  });

  it('LRU-Halten: ein ausgestattetes Schiff verliert seinen Platz nicht an ein kaum näheres', () => {
    const lim = (id: string) => (id.startsWith('figurehead_') ? 13 * MB : 1 * MB);
    const held = planPeerCosmetics([req('alt', 300, 'storm_lion', undefined, false, true), req('neu', 250, 'bone_kraken')], lim);
    expect(held.grants.has('alt')).toBe(true);
    expect(held.grants.has('neu')).toBe(false);
    const far = planPeerCosmetics([req('alt', 600, 'storm_lion', undefined, false, true), req('neu', 250, 'bone_kraken')], lim);
    expect(far.grants.has('neu')).toBe(true);
  });

  it('ohne Auswahl, mit fremden Kennungen oder zu weit weg: nichts', () => {
    const p = planPeerCosmetics([req('x', 10), req('y', 10, 'drache', 'regenbogen'), req('z', PEER_COSMETICS.maxDist + 1, 'storm_lion', 'hellfire')]);
    expect(p.ships).toBe(0);
    expect(p.bytes).toBe(0);
    expect(peerGrantKey(NO_PEER_GRANT)).toBe('||');
    expect(grantLook({ fig: 'storm_lion', gold: true, fx: null })).toEqual({ fig: 'storm_lion', figGold: true });
  });

  it('Mitspieler-Fassung: eigener Schlüssel, immer Hoch, nie im Kit des eigenen Schiffs', () => {
    const k = peerPropKey('figurehead_storm_lion_gold');
    expect(k).toBe(`figurehead_storm_lion_gold${MITSPIELER}`);
    expect(isPeerProp(k)).toBe(true);
    expect(propBase(k)).toBe('figurehead_storm_lion_gold');
    expect(propFile(k, 'ultra')).toMatch(/cosmetics\/figurehead_storm_lion_gold_high\.glb$/);
    expect(propBytesOf(k, true)).toBe(propBytesOf('figurehead_storm_lion_gold', false));
    expect(fremdKey(k, false, 'ultra')).toBe(k);
    expect(peerPropKey(k)).toBe(k);
  });

  it('nur Mitspieler-Schiffe zeigen ihre Auswahl: KI-Schiffe (weder eigen noch Mitspieler) bekommen nie Kosmetik', () => {
    const look = { fig: 'crowned_reaper', figGold: true, fx: 'hellfire' } as const;
    const ai = shipCosmeticPlan('fregatte', look, false, false, false, [], null);
    expect(ai.figProp).toBeNull();
    expect(ai.carriers).toHaveLength(0);
    const peer = shipCosmeticPlan('fregatte', look, false, false, true, [], { tier: 'ultra' });
    expect(peer.figProp).toBe('figurehead_crowned_reaper_gold');
    expect(peer.carriers).toHaveLength(3);
    expect(peer.palace).toHaveLength(0);
    for (const id of cosmeticKeys(peer, true)) expect(isPeerProp(id), id).toBe(true);
    const own = shipCosmeticPlan('fregatte', look, true, true, false, [], { tier: 'high' });
    for (const id of cosmeticKeys(own, false)) expect(isPeerProp(id), id).toBe(false);
  });
});
