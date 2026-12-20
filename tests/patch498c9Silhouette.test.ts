/**
 * 4.9.8c-9 Silhouette und Handwerk aller sieben Gold-Master-Klassen: Tumblehome und Deckssprung (geometrisch), runde Masten (Segmente),
 * Treppengeländer ohne alte Primitiv-Reling, Goldknäufe ohne Luft (≤ 2 mm), Kastell-Fassaden, Klüsen, Deck-Leben ohne verbaute Laufwege.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { DECK_CENTRE, DECK_CARGO, GOLD_MASTER_IDS, gmHullX, gmRailY, gmUpperX, goldMasterLayout } from '../src/data/shipGoldMaster';
import { deckHeightOf, sheerAt } from '../src/entities/ship/bowRig';

const CLASSES = SHIP_CLASSES.filter((c) => GOLD_MASTER_IDS.includes(c.id));
const mounts = (id: string) => JSON.parse(readFileSync(`src/data/gm/${id}_mounts.json`, 'utf8'));

describe('4.9.8c-9 Silhouette: Tumblehome und Deckssprung', () => {
  for (const c of CLASSES) {
    it(`${c.id}: Bordwand fällt über der breitesten Stelle sichtbar nach innen (Tumblehome bis Reling 7,5 – 14°), Sprung an Bug und Heck`, () => {
      const D = deckHeightOf(c);
      let xm = 0, ym = 0;
      for (let y = 0; y <= D; y += 0.01) { const x = gmHullX(c, 0, y, false); if (x > xm) { xm = x; ym = y; } }
      const xd = gmHullX(c, 0, D, false), yr = gmRailY(c, 0), xr = gmUpperX(c, 0, yr);
      const toDeck = (Math.atan2(xm - xd, D - ym) * 180) / Math.PI, toRail = (Math.atan2(xm - xr, yr - ym) * 180) / Math.PI;
      expect(ym).toBeLessThan(D * 0.6);                 // breiteste Stelle unten, nicht an der Deckskante
      expect(toDeck).toBeGreaterThanOrEqual(8);
      expect(toDeck).toBeLessThanOrEqual(18);               // bis zur Deckskante steiler (kleine Klassen ~17°), maßgeblich ist der Winkel bis zur Reling
      expect(toRail).toBeGreaterThanOrEqual(7.5);
      expect(toRail).toBeLessThanOrEqual(14);
      // Sprung: Bug deutlich über der Mitte, Heck darüber, Mitte tiefster Punkt
      const s0 = sheerAt(0, c.L), sb = sheerAt(1, c.L), ss = sheerAt(-1, c.L);
      expect(sb - s0).toBeGreaterThan(Math.min(1.1, c.L * 0.045));
      expect(ss - s0).toBeGreaterThan(Math.min(0.6, c.L * 0.025));
      for (let t = -1; t <= 1; t += 0.05) expect(sheerAt(t, c.L)).toBeGreaterThanOrEqual(s0 - 1e-6);
    });
  }
});

describe('4.9.8c-9 Runde Masten und Rahen', () => {
  it('Untermast 24, Stenge 22, Bramstenge/Royal/Rahen 20 Segmente (vorher 8 – 12), Eisenbänder 16', () => {
    const src = readFileSync('tools/blender/gmship_rig.py', 'utf8');
    const m = /SPAR_SIDES\s*=\s*\{([^}]*)\}/.exec(src);
    expect(m).toBeTruthy();
    const sides = Object.fromEntries([...m![1].matchAll(/'(\w+)':\s*(\d+)/g)].map((x) => [x[1], Number(x[2])]));
    for (const k of ['lower', 'top', 'tg', 'royal', 'yard', 'hoop']) expect(sides[k]).toBeGreaterThanOrEqual(20);
    expect(sides.band).toBeGreaterThanOrEqual(16);
    // jede Spiere im Rig nutzt die Tabelle (keine festen kleinen Seitenzahlen mehr an tube-Aufrufen der Masten)
    expect(src).not.toMatch(/tube\([^)]*,\s*(6|8|10|12),\s*'wood',\s*Z_VARNISH/);
  });
});

describe('4.9.8c-9 Treppengeländer und Goldknäufe (aus dem Blender-Bau)', () => {
  for (const c of CLASSES) {
    it(`${c.id}: 0 alte Primitiv-Relings, profilierte Handläufe mit gedrechselten Docken, Knäufe ohne Luft`, () => {
      const m = mounts(c.id);
      expect(m.railAudit).toBeTruthy();
      expect(m.railAudit.legacyPosts).toBe(0);
      expect(m.railAudit.stairRails).toBeGreaterThanOrEqual(2);
      expect(m.railAudit.balusters).toBeGreaterThanOrEqual(m.railAudit.stairRails * 4);
      expect(m.railAudit.newels).toBeGreaterThanOrEqual(2);
      expect(m.finialAudit.missing).toBe(0);
      expect(m.finialAudit.maxGapMm).toBeLessThanOrEqual(2);
    });
  }
});

describe('4.9.8c-9 Kastelle, Klüsen, Deck-Leben', () => {
  for (const c of CLASSES) {
    it(`${c.id}: Fassade mit Bögen/Fenstern, Kastell-Laternen, zwei Klüsen mit Kabelgatt`, () => {
      const s = mounts(c.id).soulAudit;
      expect(s).toBeTruthy();
      expect(s.facadeBays).toBeGreaterThanOrEqual(1);
      expect(s.castleLamps).toBe(2);
      expect(s.hawse).toBe(2);
      expect(s.coils).toBeGreaterThanOrEqual(2);
      const lay = goldMasterLayout(c)!;
      if (lay.deckLife.centre) expect(s.launch + s.spars).toBe(1);
      expect(s.cargo).toBe(lay.deckLife.cargo.length);
    });
    it(`${c.id}: Barkasse/Spieren und Fracht verbauen keinen Laufweg (Gang ≥ ${DECK_CENTRE.aisle} m zu den Geschützen, ≥ ${DECK_CARGO.aisle} m zur Treppe)`, () => {
      const lay = goldMasterLayout(c)!, C = lay.deckLife.centre;
      if (C) {
        const gunsX = Math.min(...lay.ports.filter((p) => p.gun >= 0).map((p) => p.x)) - 0.9;   // Lafette steht ~0,9 m binnenbords der Pforte
        if (C.kind === 'launch') expect(gunsX - C.hw).toBeGreaterThanOrEqual(DECK_CENTRE.aisle - 0.05);
        expect(C.len).toBeLessThanOrEqual(DECK_CENTRE.boatMax + 1e-6);
      }
      for (const k of lay.deckLife.cargo) {
        expect(k.hx).toBeGreaterThan(0.2);
        expect(Math.abs(k.cx)).toBeGreaterThan(lay.W * 0.25);                // an der Bordwand, nicht mittschiffs
      }
    });
  }
});
