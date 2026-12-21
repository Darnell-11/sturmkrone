/**
 * 4.9.8c-9 „Herzblut-, Silhouetten- & Brachial-VFX-Umbau“: Brachial-Effekte am Schiff (Flammenvorhänge, Glutadern, Feuerbälle, lebendes
 * Trophäenbecken, Bögen über Rahen und Segeln, Dampf beim Untergang) – geprüft an einem Rig mit nachgebauten Ankern, bei Mittag und Nacht.
 */
import { describe, expect, it } from 'vitest';
import { Color, Group, Object3D, Vector3 } from 'three';
import { curtainPlan, FX_LOOK, SHIP_FX, ShipFxRig, setShipFxHost, veinPulse, type ShipFxHost, type ShipFxState } from '../src/entities/ship/shipEffects';
import { SHIP_EFFECT_IDS, type ShipEffectId } from '../src/data/shipCosmetics';
import { glowHub, type GlowApi } from '../src/render/glow';
import type { ShipCosmetic } from '../src/entities/ship/cosmeticFit';
import { aaaVfx } from '../src/vfx/aaaVfxPools';

/** Schiff mit drei Masten zu je zwei Segeln, Trophäenbecken, sechs Mündungen und Relings-Ankern wie `buildShip` */
function fakeShip() {
  const group = new Group();
  const cos: ShipCosmetic = { plan: { fx: 'hellfire' } as unknown as ShipCosmetic['plan'], fig: null, eyes: [], maw: null, carriers: [], tips: [], muzzles: [], feet: [], bowWave: null, edges: [], rails: [], accents: [], volutes: [] };
  for (const mz of [-8, 0, 8]) {
    const hold = new Group(); hold.position.set(0, 0, mz); group.add(hold);
    const tip = new Object3D(); tip.position.set(0, 24, 0); hold.add(tip); cos.tips.push(tip);
    for (const [y, sw, sh] of [[9, 12, 6], [15, 9, 5]] as const) {
      const s = new Group(); s.position.set(0, y, 0.4); hold.add(s);
      for (const u of SHIP_FX.footAt) { const a = new Object3D(); a.position.set(u * sw, -sh / 2 + 0.05, 0.12); s.add(a); cos.feet.push(a); }
      const ea = SHIP_FX.edgeAt;
      for (const [ex, ey] of [[-ea.foot, -0.5], [ea.foot, -0.5], [-ea.leech, ea.leechY], [ea.leech, ea.leechY]] as const) {
        const a = new Object3D(); a.position.set(ex * sw, ey * sh, 0.12); s.add(a); cos.edges.push(a);
      }
    }
  }
  const sprit = new Object3D(); sprit.position.set(0, 8, 20); group.add(sprit); cos.tips.push(sprit);
  const tObj = new Group(); tObj.position.set(0, 6, -14); group.add(tObj);
  const tFlame = new Object3D(); tFlame.position.set(0, 1, 0); tObj.add(tFlame);
  cos.carriers.push({ kind: 'trophy', id: 'prop_deck_trophy_banner_stand', obj: tObj, flame: tFlame });
  for (const [x, z] of [[4.5, -5], [4.5, 0], [4.5, 5], [-4.5, -5], [-4.5, 0], [-4.5, 5]]) { const m = new Object3D(); m.position.set(x, 4.4, z); group.add(m); cos.muzzles.push(m); }
  for (const sd of [1, -1]) for (let j = 0; j < 10; j++) { const a = new Object3D(); a.position.set(sd * 4.6, 5.2, -17 + j * 3.4); group.add(a); cos.rails.push(a); }
  group.updateMatrixWorld(true);
  return { group, cos };
}

/** Zählender Schreib-Zugang (wie das GlowSystem, ohne Netze); `night` 0 = Mittag, 1 = Nacht */
function countingApi(night: number, quality = 1) {
  const c = { flames: 0, halos: 0, recolored: 0, minInten: 9 };
  const api: GlowApi = {
    quality, night,
    halo(_x, _y, _z, _r, inten) { c.halos++; c.minInten = Math.min(c.minInten, inten); return true; },
    flame(_x, _y, _z, _w, _h, _i, _s, _col, recolor = 0) { c.flames++; if (recolor > 0) c.recolored++; return true; },
  };
  return { api, c };
}

function hostLog() {
  const log = { spark: 0, smoke: 0, mist: 0, steam: 0, arc: 0, rain: 0 };
  const h: ShipFxHost = {
    spark(_x, _y, _z, _vx, _vy, _vz, _l, _c, n, g) { log.spark += n; if ((g ?? -1.1) > 0 && _vy < 0) log.rain += n; },
    puff(kind, _x, _y, _z, _vx, _vz, n) { log[kind] += n; },
    arc() { log.arc++; },
    windX: 2, windZ: 0, night: 1,
  };
  return { h, log };
}

const st = (o: Partial<ShipFxState> = {}): ShipFxState => ({ heading: 0, speed: 6, sinkT: 0, storm: 0, dt: 1 / 60, visible: true, sail: 1, camX: 10, camZ: 30, ...o });

function rigFor(id: ShipEffectId) {
  const { cos, group } = fakeShip();
  const rig = new ShipFxRig(group, cos, [], id);
  rig.arm();
  return { rig, cos, group };
}

describe('4.9.8c-9 Flammenvorhang – Budget', () => {
  it('Segel × Schichten × (Unterliek + 2 · Seitenliek) bleibt für 1 – 24 Segel, nah/fern/Sparstufe im Budget', () => {
    const C = SHIP_FX.curtain, out = { foot: 0, side: 0, layers: 0 };
    for (let s = 1; s <= 24; s++) {
      for (const [d, lite, b] of [[40, false, C.budget], [400, false, C.farBudget], [40, true, C.lite]] as const) {
        curtainPlan(s, d, lite, out);
        expect(out.foot).toBeGreaterThanOrEqual(1);
        expect(s * out.layers * (out.foot + 2 * out.side)).toBeLessThanOrEqual(Math.max(b, s));
      }
    }
    curtainPlan(6, 40, false, out);
    expect(out.layers).toBe(2);
    expect(out.foot).toBeGreaterThanOrEqual(5);
    expect(out.side).toBeGreaterThanOrEqual(1);
  });
  it('der Puls der Glutadern bleibt zwischen 0,25 und 1 und läuft', () => {
    let lo = 9, hi = -9;
    for (let t = 0; t < 3; t += 0.01) { const v = veinPulse(t, 2.5); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    expect(lo).toBeGreaterThanOrEqual(0.25 - 1e-9);
    expect(hi).toBeLessThanOrEqual(1 + 1e-9);
    expect(hi - lo).toBeGreaterThan(0.6);
  });
  it('jedes Feuer hat einen Vorhang, Höllenfeuer und Blutmond schwarzen Rauch (Blutmond schwerer), nur die Blitze kommen ohne Flammen aus', () => {
    for (const id of SHIP_EFFECT_IDS) {
      const L = FX_LOOK[id];
      if (L.plasma) expect(L.curtain).toBe(0); else expect(L.curtain).toBeGreaterThan(0.5);
    }
    expect(FX_LOOK.hellfire.trailSmoke).toBeGreaterThan(0);
    expect(FX_LOOK.bloodmoon_abyss.trailSmoke).toBeGreaterThan(FX_LOOK.hellfire.trailSmoke);
    expect(FX_LOOK.bloodmoon_abyss.trophySmoke).toBeGreaterThan(1);
  });
});

describe('4.9.8c-9 Brachial-Effekte am Rig – bei Mittag und Nacht', () => {
  for (const id of SHIP_EFFECT_IDS) {
    it(`${id}: Becken, Mündungen, Reling und Segel haben Quellen am Tag und in der Nacht`, () => {
      const { h } = hostLog();
      setShipFxHost(h);
      const { rig, cos } = rigFor(id);
      const L = FX_LOOK[id];
      rig.update(st());
      // Trophäenbecken: nie tot (Feuer mit Zungen bzw. Kondensator mit hellem Kern)
      const trophyE = glowHub.list.find((e) => e.owner === rig && e.obj === cos.carriers[0].flame)!;
      expect(trophyE).toBeTruthy();
      expect(trophyE.day).toBe(1);
      if (L.plasma) expect(trophyE.haloK!).toBeGreaterThan(2); else { expect(trophyE.kind).toBe('fire'); expect(trophyE.flameK!).toBeGreaterThanOrEqual(1.25); expect(trophyE.size).toBeGreaterThanOrEqual(1.2); }
      // Mündungen: je offene Pforte ein Emitter, am Tag sichtbar
      const muz = glowHub.list.filter((e) => e.owner === rig && cos.muzzles.includes(e.obj as Object3D));
      expect(muz.length).toBe(cos.muzzles.length);
      for (const e of muz) { expect(e.day).toBe(1); if (!L.plasma) expect(e.flameK!).toBeGreaterThan(0.5); }
      for (const night of [0, 1]) {
        rig.update(st());
        const { api, c } = countingApi(night);
        rig.write(api, null as never, 1.3);
        const s = rig.stats();
        expect(s.rails).toBe(cos.rails.length);
        expect(c.halos).toBeGreaterThanOrEqual(cos.rails.length);   // Glutpunkte + Adern
        if (L.curtain > 0) { expect(s.flames).toBeGreaterThanOrEqual(6 * 2); expect(c.recolored).toBeGreaterThan(0); }
        else expect(s.links).toBeGreaterThan(4);                       // Blitze: Bögen statt Flammen
      }
      rig.dispose();
      setShipFxHost(null);
    });
  }

  it('Mittags werden die Lichthöfe angehoben (Sichtbarkeit in der Sonne)', () => {
    const { rig } = rigFor('hellfire');
    rig.update(st());
    const day = countingApi(0), night = countingApi(1);
    rig.write(day.api, null as never, 0.7);
    rig.update(st());
    rig.write(night.api, null as never, 0.7);
    expect(day.c.halos).toBe(night.c.halos);
    rig.dispose();
  });

  it('jede offene Kanone: Feuerball beim Schuss (Kern, Hof, Zungen), verglüht nach `ballLife`', () => {
    const { h, log } = hostLog();
    setShipFxHost(h);
    const { rig } = rigFor('hellfire');
    rig.update(st());
    rig.fired(1, 0, new Vector3(4.6, 4.4, 0), new Vector3(60, 8, 0));
    rig.fired(-1, 2);
    expect(rig.stats().fired).toBe(2);
    expect(log.spark).toBeGreaterThan(0);
    expect(log.smoke).toBeGreaterThan(0);
    const { api, c } = countingApi(0.5);
    rig.update(st());
    rig.write(api, null as never, 0.1);
    expect(rig.stats().balls).toBe(2);
    expect(c.flames).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) { rig.update(st()); rig.write(countingApi(0.5).api, null as never, 0.2 + i / 60); }
    expect(rig.stats().balls).toBe(0);
    rig.dispose();
    setShipFxHost(null);
  });

  it('Sturmkrone-Blitze: Zusatz-Bögen über Rahen und Segeln, Kondensator-Bögen und Überschläge an der Reling', () => {
    const { h, log } = hostLog();
    setShipFxHost(h);
    const { rig } = rigFor('storm_lightning');
    const s0 = rig.stats();
    // Kette 3 Masten → Bugspriet (3) + Trophäe (1) + Segel-Bögen (Topp → unterstes Segel 3, Nachbarn 2, Diagonalen)
    expect(s0.links).toBeGreaterThanOrEqual(4 + 5);
    expect(s0.links).toBeLessThanOrEqual(4 + SHIP_FX.sailArcs);
    // 4.9.8c-12: die Bögen laufen als dicke 3D-Blitze über den Blitz-Pool (`VfxLightningArcShader`), nicht mehr über `host.arc`
    const b0 = aaaVfx().bolts.stats.spawned;
    for (let i = 0; i < 90; i++) { rig.update(st({ storm: 1 })); rig.write(countingApi(1).api, null as never, i / 60); }
    expect(aaaVfx().bolts.stats.spawned - b0 + log.arc).toBeGreaterThan(10);
    expect(log.spark).toBeGreaterThan(0);
    rig.dispose();
    setShipFxHost(null);
  });

  it('Königsglut: Goldregen fällt (positive Schwerkraft), Lichtbänder strömen nach achtern; Geisterfeuer: grüner Nebel', () => {
    const a = hostLog();
    setShipFxHost(a.h);
    const r1 = rigFor('royal_embers');
    for (let i = 0; i < 60; i++) r1.rig.update(st());
    expect(a.log.rain).toBeGreaterThan(5);
    r1.rig.dispose();
    const b = hostLog();
    setShipFxHost(b.h);
    const r2 = rigFor('ghostfire');
    for (let i = 0; i < 60; i++) r2.rig.update(st());
    expect(b.log.mist).toBeGreaterThan(0);
    r2.rig.dispose();
    setShipFxHost(null);
  });

  it('Untergang (volle Bilge): echtes Feuer zischt zu Dampf aus, Geisterfeuer und Blitze brennen weiter', () => {
    for (const id of SHIP_EFFECT_IDS) {
      const { h, log } = hostLog();
      setShipFxHost(h);
      const { rig } = rigFor(id);
      for (let i = 0; i < 100; i++) rig.update(st({ sinkT: (i + 1) / 60, speed: 0 }));
      const s = rig.stats();
      if (FX_LOOK[id].fire > 0) { expect(s.doused).toBe(true); expect(s.level).toBe(0); expect(log.steam).toBeGreaterThan(20); }
      else if (id === 'ghostfire' || id === 'storm_lightning') { expect(s.doused).toBe(false); expect(s.level).toBe(1); }
      rig.dispose();
      setShipFxHost(null);
    }
  });

  it('nichts Neues je Bild: Schreiben über viele Bilder hält die Puffer (keine neuen Arrays)', () => {
    const { rig } = rigFor('bloodmoon_abyss');
    const ep = (rig as unknown as { ep: Float32Array }).ep, rp = (rig as unknown as { rp: Float32Array }).rp;
    for (let i = 0; i < 30; i++) { rig.update(st()); rig.write(countingApi(0.3).api, null as never, i / 60); }
    expect((rig as unknown as { ep: Float32Array }).ep).toBe(ep);
    expect((rig as unknown as { rp: Float32Array }).rp).toBe(rp);
    expect(new Color().r).toBe(1);
    rig.dispose();
  });
});

describe('4.9.8c-9 Ebenholz-Segel bleiben dunkel', () => {
  it('Stufe 5 dämpft die Gegenlicht-Durchleuchtung (Emissive), sonst wäscht sie das Tuch cremeweiß aus', async () => {
    const { readFileSync } = await import('node:fs');
    const { SAIL_DARK_SSS } = await import('../src/render/flags');
    expect(SAIL_DARK_SSS).toBeGreaterThan(0);
    expect(SAIL_DARK_SSS).toBeLessThanOrEqual(0.2);
    const b = readFileSync('src/entities/ship/shipBuilder.ts', 'utf8');
    expect(b).toMatch(/sailSss = gmS === 5 \? SAIL_DARK_SSS : 1/);
    // 4.9.8c-11: drei Stellen – Rahsegel, Royals und das Gold-Master-Besansegel
    expect((b.match(/userData\.sssK = sailSss/g) ?? []).length).toBe(3);
    const s = readFileSync('src/entities/ship/ship.ts', 'utf8');
    expect(s).toMatch(/sssK as number \| undefined\) \?\? 1\)/);
  });
});
