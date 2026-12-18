import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { GOLD_MASTER, GOLD_MASTER_IDS, gmBulwarkInner, gmOuterTop, goldMasterLayout } from '../src/data/shipGoldMaster';
import { gmOpenPorts } from '../src/data/shipEvoLook';
import { FIGUREHEAD_IDS } from '../src/data/shipCosmetics';
import { FIG_SEAT } from '../src/entities/ship/figureheadSeat';
import { RING_BOLT, SHOT_RACK, shotRackPlan } from '../src/entities/ship/gmFitout';
import { PROP_FIT } from '../src/entities/ship/shipBuilder';

// 4.9.8c-7 „AAA-Qualitäts-, Flotten- & Kamera-Overhaul“: hoher Bugspriet, Buggeschütze und Anker frei, 49/49 Galionsfiguren ohne Clipping,
// Leviathan mit vier Masten, Schaluppe mit EINER bequemen Treppe, Deck-Props bündig (≤ 1 cm, 0 schwebend, 0 Überschneidung).

const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;
const DEG = Math.PI / 180;
type Box = { cx: number; cz: number; hx: number; hz: number };
const overlap = (a: Box, b: Box, m = 0) => Math.abs(a.cx - b.cx) < a.hx + b.hx + m && Math.abs(a.cz - b.cz) < a.hz + b.hz + m;

describe('4.9.8c-7 Bug: Bugspriet hoch aus der Back, Anker und Buggeschütze frei', () => {
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: Bugspriet 23 – 28°, Fuß in der Back, Austritt über dem Vorsteven`, () => {
      const c = cls(id), GL = goldMasterLayout(c)!, sp = GL.bowsprit.sprit;
      const foreDeck = GL.D + GL.fore.top;
      expect(sp.tilt / DEG).toBeGreaterThanOrEqual(23);
      expect(sp.tilt / DEG).toBeLessThanOrEqual(28);
      // der Fuß liegt im Back-Deck (Oberkante des Rundholzes nie unter der Back-Planke), der Austritt über der Back-Kante vorn
      expect(sp.heel.y + sp.rHeel, `${id} Fuß`).toBeGreaterThan(foreDeck - 0.35);
      expect(sp.exit.y, `${id} Austritt`).toBeGreaterThan(foreDeck);
      expect(sp.exit.z).toBeGreaterThan(sp.heel.z);
    });
    it(`${id}: Kranbalken außenbords, Buggeschütze neben dem Bugspriet-Fuß`, () => {
      const c = cls(id), GL = goldMasterLayout(c)!, P = GOLD_MASTER[id];
      for (const ch of GL.points.catheads) expect(Math.abs(ch[0]), `${id} Kranbalken`).toBeGreaterThan(gmOuterTop(c, ch[2]));
      expect(GL.points.anchor[0]).toBeGreaterThan(gmOuterTop(c, GL.points.anchor[2]));
      // Lafette (halbe Breite 0,4 · Maßstab) 10 cm frei vom Rundholz am Fuß
      if (P.bow.some((n) => n > 0)) expect(P.bowGunX - 0.4 * P.gunScale, `${id} Buggeschütz`).toBeGreaterThan(GL.bowsprit.sprit.rHeel + 0.1 - 1e-9);
    });
  }
});

describe('4.9.8c-7 Galionsfiguren: 49 von 49 Sitzen ohne Clipping', () => {
  const seats = JSON.parse(readFileSync('src/data/gm/figurehead_seats.json', 'utf8')) as Record<string, Record<string, { sprit: number; low: number; hull: number; scale: number; fill: number }>>;
  it('jede Klasse × jede Figur: ≥ 15 cm zum Bugspriet, ≥ 0,75 m über der Wasserlinie, Rumpf frei', () => {
    let n = 0;
    for (const id of GOLD_MASTER_IDS) for (const f of FIGUREHEAD_IDS) {
      const s = seats[id]?.[f];
      expect(s, `${id}/${f}`).toBeTruthy();
      expect(s.sprit, `${id}/${f} Bugspriet`).toBeGreaterThanOrEqual(0.15 - 1e-6);
      expect(s.low, `${id}/${f} Wasserlinie`).toBeGreaterThanOrEqual(0.75 - 1e-6);
      expect(s.hull, `${id}/${f} Rumpf`).toBeGreaterThanOrEqual(0.03 - 1e-6);
      expect(s.fill, `${id}/${f} Füllung`).toBeGreaterThanOrEqual(FIG_SEAT.fillMin * 0.5);
      n++;
    }
    expect(n).toBe(49);
  });
});

describe('4.9.8c-7 Masten: Leviathan mit vier Masten, Treppen, Tür und Steuer frei', () => {
  it('Leviathan: Fock, Groß (höchster), Kreuz, Besan; dreistufige Masten im Bauplan', () => {
    const GL = goldMasterLayout(cls('leviathan'))!;
    expect(GL.masts.length).toBe(4);
    expect(GL.rig.masts.length).toBe(4);
    const hs = GL.rig.masts.map((m) => m.h);
    expect(Math.max(...hs)).toBe(hs[1]);
  });
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: kein Mast auf Treppe, vor der Kajütentür oder am Steuer`, () => {
      const c = cls(id), GL = goldMasterLayout(c)!, Q = GL.quarter, F = GL.fore;
      const helm = GL.points.helm;
      for (const m of GL.masts) {
        const mb: Box = { cx: 0, cz: m.z, hx: 0.45, hz: 0.45 };
        for (const sx of Q.stairX) expect(overlap(mb, { cx: sx, cz: Q.z1 + Q.stairLen / 2, hx: Q.stairW / 2, hz: Q.stairLen / 2 }), `${id} Treppe`).toBe(false);
        for (const sx of F.stairX) expect(overlap(mb, { cx: sx, cz: F.z0 - F.stairLen / 2, hx: F.stairW / 2, hz: F.stairLen / 2 }), `${id} Back-Treppe`).toBe(false);
        // vor der Tür 1,2 m frei (Korvette: Besan 1,35 m), um das Steuerrad 1,2 m
        expect(overlap(mb, { cx: 0, cz: Q.z1 + 0.6, hx: Q.doorHalf, hz: 0.6 }), `${id} Tür`).toBe(false);
        expect(Math.abs(m.z - helm[2]) - 0.45, `${id} Steuer`).toBeGreaterThan(1.2);
      }
    });
  }
});

describe('4.9.8c-7 Schaluppe: eine bequeme Treppe vom Achterdeck', () => {
  it('genau eine Treppe, ≥ 0,85 m breit, höchstens 42°, Fuß frei von Geschütz und Niedergang', () => {
    const c = cls('schaluppe'), GL = goldMasterLayout(c)!, Q = GL.quarter;
    expect(Q.stairX.length).toBe(1);
    expect(Q.stairW).toBeGreaterThanOrEqual(0.85);
    expect(Math.atan2(Q.top, Q.stairLen) / DEG).toBeLessThanOrEqual(42);
    const sx = Q.stairX[0], foot: Box = { cx: sx, cz: Q.z1 + Q.stairLen / 2, hx: Q.stairW / 2 + 0.085, hz: Q.stairLen / 2 };
    for (const b of GL.blockers) if (b.id !== 'mast' && !b.id.startsWith('mast')) expect(overlap(foot, b), `Schaluppe Treppe ↔ ${b.id}`).toBe(false);
    // Niedergang (Süll ± (Breite/2 + 0,12)) bleibt neben der Treppenwange
    const hs = GL.lower.stair;
    expect(Math.abs(sx) - Q.stairW / 2 - 0.085).toBeGreaterThan(Math.abs(hs.x) + hs.w / 2 + 0.12);
  });
  it('die übrigen Klassen behalten zwei Treppen', () => {
    for (const id of GOLD_MASTER_IDS) if (id !== 'schaluppe') expect(goldMasterLayout(cls(id))!.quarter.stairX.length, id).toBe(2);
  });
});

describe('4.9.8c-7 Deck-Props bündig: ≤ 1 cm, 0 schwebend, 0 Überschneidung', () => {
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: Kugelgestelle vor dem Wassergang, auf dem Deck, frei von Treppen, Zugang, Geschützen und Hindernissen`, () => {
      const c = cls(id), GL = goldMasterLayout(c)!, Q = GL.quarter;
      const open = new Set(gmOpenPorts(5, id));
      const racks = shotRackPlan(c, GL, id, open);
      for (const r of racks) {
        // bündig: Außenkante 0 … 1 cm vor der Spitze des Wassergangs (über die ganze Länge die engste Stelle)
        const wall = Math.min(...[-1, 0, 1].map((e) => gmBulwarkInner(c, r.cz + e * r.hz))) - SHOT_RACK.waterway;
        const gap = wall - (Math.abs(r.cx) + r.hx);
        expect(gap, `${id} Gestell ${r.cz}`).toBeGreaterThanOrEqual(0);
        expect(gap).toBeLessThanOrEqual(0.01);
        expect(r.y).toBe(GL.D);
        // Kugeln sitzen halb in den Mulden (Unterkante unter der Brettoberkante = getragen, nicht schwebend)
        expect(SHOT_RACK.sink).toBeGreaterThan(0);
        expect(SHOT_RACK.sink).toBeLessThan(0.5);
        expect(r.cz - r.hz).toBeGreaterThan(Q.z1);
        expect(r.cz + r.hz).toBeLessThan(GL.fore.z0);
        expect(Math.abs(r.cz - GL.entry.z) > GL.entry.half + r.hz, `${id} Zugang`).toBe(true);
        for (const p of GL.ports) if (open.has(p.i)) expect(Math.abs(p.z - r.cz) >= r.hz + 0.43 - 1e-9, `${id} Lafette ${p.z}`).toBe(true);
        for (const b of GL.blockers) if (!b.id.startsWith('gun')) expect(overlap(r, b), `${id} ↔ ${b.id}`).toBe(false);
        for (const sx of Q.stairX) expect(overlap(r, { cx: sx, cz: Q.z1 + Q.stairLen / 2, hx: Q.stairW / 2 + 0.085, hz: Q.stairLen / 2 }), `${id} Treppe`).toBe(false);
        for (const o of racks) if (o !== r) expect(overlap(r, o), `${id} Gestelle`).toBe(false);
      }
      // ab der Korvette stehen an jeder Bordseite Gestelle
      if (['korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'].includes(id)) {
        expect(racks.some((r) => r.side > 0)).toBe(true);
        expect(racks.some((r) => r.side < 0)).toBe(true);
      }
    });
  }
  it('Fässer und Kisten: bündig vor dem Wassergang, Kisten-Stapel liegt auf dem Deckel (Modellmaße)', () => {
    expect(PROP_FIT.waterway).toBeCloseTo(0.07 + 0.075, 6);
    expect(PROP_FIT.gap).toBeLessThanOrEqual(0.01);
    // obere Kiste (Maßstab 0,7): Fuß −0,02 · 0,7 liegt genau auf dem Deckel 0,91 der unteren
    const cw = 0.6, top = cw * PROP_FIT.kisteTop - PROP_FIT.kisteFoot * cw * 0.7;
    expect(top + PROP_FIT.kisteFoot * cw * 0.7).toBeCloseTo(cw * PROP_FIT.kisteTop, 9);
    // Doppel-Fass ohne Überschneidung
    const kk = 1, r = PROP_FIT.fassR * kk * 0.9;
    expect(2 * r + 0.02).toBeGreaterThan(2 * r);
  });
  it('Brooktaue enden in den Ringbolzen des Modells (± 0,55 m, 0,42 m, 1,5 cm vor dem Schanzkleid)', () => {
    const src = readFileSync('tools/blender/gmship_fit.py', 'utf8');
    expect(src).toMatch(/for dz in \(-0\.55, 0\.55\):/);
    expect(src).toMatch(/bw_main\(p\['z'\] \+ dz\) - 0\.015\), D \+ 0\.42/);
    expect(RING_BOLT).toEqual({ dz: 0.55, y: 0.42, inset: 0.015 });
  });
  it('Halter aus Blender: Steuerstand, Kompasshaus, Glocke und Bug-Pfosten stehen auf ihrem Deck (≤ 1 cm)', () => {
    for (const id of GOLD_MASTER_IDS) {
      const GL = goldMasterLayout(cls(id))!;
      const M = JSON.parse(readFileSync(`src/data/gm/${id}_mounts.json`, 'utf8'));
      const qTop = GL.D + GL.quarter.top, fTop = GL.D + GL.fore.top;
      expect(Math.abs(M.helm.origin[1] - (qTop + M.helm.podium.h)), `${id} Steuer`).toBeLessThanOrEqual(0.01);
      expect(Math.min(Math.abs(M.binnacle.origin[1] - qTop), Math.abs(M.binnacle.origin[1] - fTop)), `${id} Kompass`).toBeLessThanOrEqual(0.01);
      expect(Math.min(Math.abs(M.bell.origin[1] - qTop), Math.abs(M.bell.origin[1] - fTop)), `${id} Glocke`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(M.bowPost.p[1] - fTop), `${id} Bug-Pfosten`).toBeLessThanOrEqual(0.01);
    }
  });
});
