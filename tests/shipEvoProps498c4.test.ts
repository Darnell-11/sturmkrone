import { describe, expect, it } from 'vitest';
import { readFileSync, statSync } from 'node:fs';
import { Object3D, Vector3 } from 'three';
import mounts from '../src/data/gm/fregatte_mounts.json';
import { GM_BOW_GUNS, GM_OPEN_PORTS, GM_STAGE_ZONES, evoNodeOn, gmBowGuns, gmOpenPorts, gmSalvoK, readEvoParam } from '../src/data/shipEvoLook';
import { GUN_RECOIL, HANG_SWING_MAX, MAST_LAMPS, gunRecoilAt, stepHangSwing, type GmFitout } from '../src/entities/ship/gmFitout';
import { CANNON_PROP, SHIP_PROP_IDS } from '../src/entities/ship/shipProps';
import { GM_LOOK } from '../src/entities/ship/goldMasterModel';

// 4.9.8c-4: fünf sichtbare Ausbaustufen, Hero-Props, Laternen-Halterungen

describe('Evo-Stufen: Pforten, Buggeschütze, Salve', () => {
  it('offene Pforten je Seite 1 / 3 / 5 / 7 / 8, Buggeschütze 0 / 0 / 2 / 2 / 2 (4.9.8c-5: +2 ab Stufe 3)', () => {
    expect([1, 2, 3, 4, 5].map((t) => gmOpenPorts(t).length)).toEqual([1, 3, 5, 7, 8]);
    expect([1, 2, 3, 4, 5].map((t) => gmBowGuns(t))).toEqual([0, 0, 2, 2, 2]);
    expect(GM_BOW_GUNS.length).toBe(5);
    // Stufen enthalten einander (eine geöffnete Pforte schließt sich beim Ausbau nie wieder), Indizes 0 … 7 ohne Doppel
    for (let t = 1; t < 5; t++) for (const i of GM_OPEN_PORTS[t - 1]) expect(GM_OPEN_PORTS[t]).toContain(i);
    for (const row of GM_OPEN_PORTS) { expect(new Set(row).size).toBe(row.length); for (const i of row) expect(i >= 0 && i <= 7).toBe(true); }
    // außerhalb geklemmt
    expect(gmOpenPorts(0)).toEqual(GM_OPEN_PORTS[0]);
    expect(gmOpenPorts(9)).toEqual(GM_OPEN_PORTS[4]);
  });

  it('Salve: Gesamtwirkung bleibt die der Balance, verteilt auf die offenen Rohre', () => {
    for (const [balls, open] of [[3, 1], [5, 3], [7, 5], [9, 7], [10, 8]]) expect(gmSalvoK(balls, open) * open).toBeCloseTo(balls, 9);
    expect(gmSalvoK(4, 0)).toBe(0);
  });

  it('?evo=4 setzt alle Zweige, ?evo=1,3,5 je Zweig, Unsinn wird ignoriert', () => {
    expect(readEvoParam('?evo=4')).toEqual({ hullTier: 4, sailTier: 4, cannonTier: 4 });
    expect(readEvoParam('?schaden&evo=1,3,5')).toEqual({ hullTier: 1, sailTier: 3, cannonTier: 5 });
    expect(readEvoParam('?evo=2,5')).toEqual({ hullTier: 2, sailTier: 5, cannonTier: 5 });
    expect(readEvoParam('?evo=6')).toBeNull();
    expect(readEvoParam('?evo=1,2,3,4')).toBeNull();
    expect(readEvoParam('?devo=3')).toBeNull();
    expect(readEvoParam('')).toBeNull();
  });

  it('Rumpf-Ausbauteile: Flicken nur Stufe 1, Spanten/Knie ab 3, Panzer ab 4, Gold nur 5', () => {
    expect([1, 2, 3, 4, 5].map((t) => evoNodeOn('evo_patch', t))).toEqual([true, false, false, false, false]);
    expect([1, 2, 3, 4, 5].map((t) => evoNodeOn('evo_knees', t))).toEqual([false, false, true, true, true]);
    expect([1, 2, 3, 4, 5].map((t) => evoNodeOn('evo_armor', t))).toEqual([false, false, false, true, true]);
    expect([1, 2, 3, 4, 5].map((t) => evoNodeOn('evo_gold', t))).toEqual([false, false, false, false, true]);
    expect(evoNodeOn('rumpf', 1)).toBe(true);
  });

  it('Farbtiefe: Holz und Deck ab Stufe 2 warm (Rot > Grün > Blau), Stufe 5 am dunkelsten; Holz-Look ohne Kalkschleier', () => {
    expect(GM_STAGE_ZONES.length).toBe(5);
    for (let t = 1; t < 5; t++) for (const k of ['wood', 'deck'] as const) {
      const [r, g, b] = GM_STAGE_ZONES[t][k];
      expect(r > g && g > b).toBe(true);
      expect(b / r).toBeLessThan(0.72);
    }
    const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    expect(lum(GM_STAGE_ZONES[4].wood)).toBeLessThan(lum(GM_STAGE_ZONES[1].wood));
    expect(lum(GM_STAGE_ZONES[4].deck)).toBeLessThan(lum(GM_STAGE_ZONES[1].deck));
    // Hafenflächen 0,35 – 0,5 gegen den Kalkschleier: das Schiff gleich, Sättigung zurück über 0,9 (Welt 0,74)
    expect(GM_LOOK.env).toBeLessThanOrEqual(0.5);
    expect(0.74 * GM_LOOK.sat).toBeGreaterThan(0.9);
    expect(GM_LOOK.woodRough).toBeLessThan(1);
  });
});

describe('Laternen-Halterungen (Fregatte)', () => {
  const L = mounts as unknown as {
    sternLamps: { p: number[] }[]; wallLamps: { id: string; p: number[]; n: number[] }[]; hangLamps: { id: string; p: number[]; zone: number }[]; beamBottomY: number;
  };

  it('3 Heck-Laternen auf Sockeln: symmetrisch, die mittlere höher', () => {
    expect(L.sternLamps.length).toBe(3);
    const [a, m, b] = L.sternLamps.map((s) => s.p);
    expect(a[0]).toBeCloseTo(-b[0], 4);
    expect(m[0]).toBeCloseTo(0, 6);
    expect(a[1]).toBeCloseTo(b[1], 4);
    expect(a[2]).toBeCloseTo(b[2], 4);
    expect(m[1] - a[1]).toBeGreaterThan(0.1);
  });

  it('6 – 8 Wand-Laternen (Wandhalter plus Masten) plus 4.9.8c-9 je Seite eine Kastell-Laterne, alle mit waagrechter Wand-Normale', () => {
    const castle = L.wallLamps.filter((w) => w.id.startsWith('kastell_')).length;
    expect(castle).toBe(2);
    const n = L.wallLamps.length - castle + MAST_LAMPS.length;
    expect(n).toBeGreaterThanOrEqual(6);
    expect(n).toBeLessThanOrEqual(8);
    for (const w of L.wallLamps) { expect(w.n[1]).toBe(0); expect(Math.hypot(w.n[0], w.n[2])).toBeCloseTo(1, 6); }
  });

  it('4 – 5 Hänge-Laternen, Öse genau an der Balken-Unterkante (topY === beamBottomY), Zonen 2/3', () => {
    expect(L.hangLamps.length).toBeGreaterThanOrEqual(4);
    expect(L.hangLamps.length).toBeLessThanOrEqual(5);
    const lower = L.hangLamps.filter((h) => h.zone === 3);
    for (const h of lower) expect(h.p[1]).toBe(L.beamBottomY);
    expect(L.hangLamps.some((h) => h.zone === 2)).toBe(true);
  });
});

describe('Rückstoß und Pendel', () => {
  it('Rückstoß: 0 vor dem Schuss, volle Strecke nach `back`, stetig, nach `home` wieder ausgerannt', () => {
    expect(gunRecoilAt(-1)).toBe(0);
    expect(gunRecoilAt(0)).toBe(0);
    expect(gunRecoilAt(GUN_RECOIL.back)).toBeCloseTo(GUN_RECOIL.dist, 6);
    expect(gunRecoilAt(GUN_RECOIL.back + GUN_RECOIL.home)).toBeCloseTo(0, 6);
    expect(gunRecoilAt(9)).toBeCloseTo(0, 6);
    // stetig (kein Sprung an der Umkehr) und das Ausrennen deutlich langsamer als der Stoß
    expect(Math.abs(gunRecoilAt(GUN_RECOIL.back - 1e-6) - gunRecoilAt(GUN_RECOIL.back + 1e-6))).toBeLessThan(1e-4);
    const dt = 1 / 240;
    let maxIn = 0, maxOut = 0;
    for (let t = 0; t <= 1.4; t += dt) {
      const v = gunRecoilAt(t), d = gunRecoilAt(t + dt) - v;
      expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(GUN_RECOIL.dist + 1e-9);
      if (t < GUN_RECOIL.back) maxIn = Math.max(maxIn, d); else maxOut = Math.max(maxOut, -d);
    }
    expect(maxIn).toBeLessThanOrEqual((2 * GUN_RECOIL.dist / GUN_RECOIL.back) * dt + 1e-9);
    expect(maxOut).toBeLessThan(maxIn / 5);
  });

  it('Pendel: hängt gegen die Schiffsneigung lotrecht, bleibt in ±12°, beruhigt sich', () => {
    const obj = new Object3D();
    const lamp = { obj, flame: new Object3D(), fp: new Vector3(0, -0.3, 0) };
    const s = { lamp, ax: 0, az: 0, vx: 0, vz: 0 };
    const F = { swing: [s] } as unknown as GmFitout;
    let maxA = 0;
    for (let i = 0; i < 600; i++) { stepHangSwing(F, 1 / 60, 0.3, -0.5); maxA = Math.max(maxA, Math.abs(s.ax), Math.abs(s.az)); }
    expect(maxA).toBeLessThanOrEqual(HANG_SWING_MAX + 1e-9);
    expect(s.ax).toBeCloseTo(-Math.min(0.3, HANG_SWING_MAX), 3);
    expect(s.az).toBeCloseTo(HANG_SWING_MAX, 3);
    for (let i = 0; i < 900; i++) stepHangSwing(F, 1 / 60, 0.05, 0.02);
    expect(s.ax).toBeCloseTo(-0.05, 3);
    expect(s.az).toBeCloseTo(-0.02, 3);
    expect(Math.abs(s.vx) + Math.abs(s.vz)).toBeLessThan(1e-3);
  });
});

describe('Hero-Props: Vertrag mit dem Export', () => {
  /** JSON-Teil einer .glb (erster Block) */
  const glbJson = (path: string) => {
    const b = readFileSync(path);
    expect(b.readUInt32LE(0)).toBe(0x46546c67);
    const len = b.readUInt32LE(12);
    return JSON.parse(b.subarray(20, 20 + len).toString('utf8')) as { nodes: { extras?: Record<string, unknown>; name?: string }[]; materials?: { name?: string }[] };
  };

  it('14 Modelle, je Hoch und Ultra vorhanden, zusammen unter 7 MB', () => {
    expect(SHIP_PROP_IDS.length).toBe(14);
    expect(CANNON_PROP.length).toBe(5);
    let total = 0;
    for (const id of SHIP_PROP_IDS) for (const t of ['high', 'ultra']) {
      const sz = statSync(`public/assets/ships/props/${id}_${t}.glb`).size;
      total += sz;
      expect(sz).toBeLessThan(t === 'high' ? 300_000 : 520_000);
    }
    expect(total).toBeLessThan(7_000_000);
  });

  it('Rollen-Materialien pm_*, Extras `kind`, Laternen mit Flammenpunkt, Kanonen mit Mündung, Steuerrad mit Nabe', () => {
    for (const id of SHIP_PROP_IDS) for (const t of ['high', 'ultra']) {
      const j = glbJson(`public/assets/ships/props/${id}_${t}.glb`);
      for (const m of j.materials ?? []) expect(m.name ?? '').toMatch(/^pm_(wood|iron|gold|glass)/);
      const ex = j.nodes.map((n) => n.extras).find((e) => e && typeof e.kind === 'string');
      expect(ex, `${id}_${t}: Extras`).toBeTruthy();
      if (id.startsWith('lantern_')) expect(Array.isArray(ex!.flame)).toBe(true);
      if (id.startsWith('cannon_')) { expect(Array.isArray(ex!.muzzle)).toBe(true); expect(typeof ex!.length).toBe('number'); }
      if (id === 'prop_helm_wheel') { expect(Array.isArray(ex!.hub)).toBe(true); expect(j.nodes.some((n) => n.name === 'wheel')).toBe(true); }
    }
  });
});
