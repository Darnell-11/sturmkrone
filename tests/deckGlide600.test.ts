// 6.0: Kamera an Bord – nie in Heckreling, Laternen oder Bordwand, weiche Übergänge, freie Sicht bleibt unangetastet
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { GOLD_MASTER_IDS, goldMasterLayout } from '../src/data/shipGoldMaster';
import { DECK_GLIDE, deckGlide, deckGlideShape, railTopAt, softMax } from '../src/graphics/deckGlide';

/** Fußkamera an Deck: 3,1 m hinter und 1,5 m über der Figur (Deck-Stufe), Schulterversatz 0,45 m */
const ARM = 3.1, HGT = 1.5, SIDE = 0.45;
const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;

describe('6.0 Kamera gleitet an Heckreling und Bordwand', () => {
  for (const id of GOLD_MASTER_IDS) {
    const c = cls(id), G = goldMasterLayout(c)!, s = deckGlideShape(c)!, q = G.quarter;
    const half = c.W * 0.42;

    it(`${id}: am Steuerrad steht die Linse frei vor der Heckreling, nah genug und nicht von oben`, () => {
      const footZ = G.points.helm[2] - 0.75, p = { lx: SIDE, ly: q.top + HGT, lz: footZ - ARM };
      deckGlide(s, p, footZ, half);
      // vor der Heckreling – oder, wo der Platz fehlt (Schaluppe), frei über ihr
      if (p.lz < s.zIn + DECK_GLIDE.gap - 1e-6) expect(p.ly).toBeGreaterThan(s.taffTop + 0.4);
      const back = footZ - p.lz, up = p.ly - q.top - 1.2;
      expect(back).toBeGreaterThan(1.6);
      expect(Math.hypot(back, up)).toBeGreaterThan(1.9);
      expect(Math.atan2(up, back)).toBeLessThan(0.62);
    });

    it(`${id}: überall auf dem Achterdeck frei von Reling und Laternen (0,3 m), jede Blickrichtung`, () => {
      for (let fz = q.z0 + 0.5; fz < q.z1; fz += 0.25) for (let a = 0; a < 24; a++) {
        const yaw = (a / 24) * Math.PI * 2;
        const p = { lx: -Math.sin(yaw) * ARM, ly: q.top + HGT, lz: fz - Math.cos(yaw) * ARM };
        deckGlide(s, p, fz, half);
        expect(p.lz).toBeGreaterThan(s.zLamp + 0.3);
        if (p.lz < s.zIn + 0.1) expect(p.ly).toBeGreaterThan(s.taffTop + 0.3);
        if (Math.abs(p.lx) > half - 0.3) expect(p.ly).toBeGreaterThan(railTopAt(s, p.lz) + 0.3);
      }
    });

    it(`${id}: beim Gehen vom Heck zum Bug wandert die Linse ohne Sprung (je 5 cm Weg unter 16 cm)`, () => {
      let prev: { ly: number; lz: number } | null = null;
      for (let fz = q.z0 + 0.5; fz < c.L * 0.3; fz += 0.05) {
        const p = { lx: SIDE, ly: q.top + HGT, lz: fz - ARM };
        deckGlide(s, p, fz, half);
        if (prev) expect(Math.hypot(p.ly - prev.ly, p.lz - prev.lz)).toBeLessThan(0.16);
        prev = { ly: p.ly, lz: p.lz };
      }
    });
  }

  for (const id of GOLD_MASTER_IDS) {
    const c = cls(id), G = goldMasterLayout(c)!, s = deckGlideShape(c)!, q = G.quarter, half = c.W * 0.42;

    it(`${id}: an der Bordwand steht die Reling nie zwischen Linse und Figur`, () => {
      const fz = (q.z0 + q.z1) / 2, rail = railTopAt(s, fz);
      for (let fx = -(half - 0.4); fx <= half - 0.4; fx += 0.2) for (const dir of [-1, 1]) {
        const p = { lx: fx + dir * ARM, ly: q.top + HGT, lz: fz };
        deckGlide(s, p, fz, half, fx);
        const out = p.lx * dir, off = Math.abs(p.lx - fx);
        expect(off).toBeGreaterThan(1.4);
        // Sichtlinie zur Hüfte (0,9 m) an der Innenkante der Reling: frei darüber
        if (out > half) { const t = (out - half) / off; expect(p.ly + (q.top + 0.9 - p.ly) * t).toBeGreaterThan(rail); }
      }
    });

    it(`${id}: der Flaggenstock steht nie im Bild (halber Bildwinkel 46°)`, () => {
      for (let fz = q.z0 + 0.45; fz < q.z1; fz += 0.1) for (const fx of [-1.2, -0.4, 0.2, 0.6, 1.2]) {
        const p = { lx: fx + 0.3, ly: q.top + HGT, lz: fz - ARM };
        if (Math.abs(p.lx) < 0.12) continue;
        deckGlide(s, p, fz, half, fx);
        const ahead = s.zPole - p.lz;
        if (ahead > 0.05) expect(Math.abs(p.lx) - 0.05).toBeGreaterThan(ahead * Math.tan((46 * Math.PI) / 180));
      }
    });
  }

  it('mitten auf dem Deck und beim Blick nach achtern bleibt die Wunschlage unverändert', () => {
    const c = cls('fregatte'), s = deckGlideShape(c)!;
    for (const [lz, foot] of [[-4, -1], [6, 3]]) {
      const p = { lx: 0.4, ly: 1.5, lz };
      deckGlide(s, p, foot, 4.2);
      expect(p).toEqual({ lx: 0.4, ly: 1.5, lz });
    }
  });

  it('softMax ist glatt und nie kleiner als beide Werte', () => {
    for (let x = -1; x <= 1; x += 0.05) { const v = softMax(x, 0, 0.3); expect(v).toBeGreaterThanOrEqual(Math.max(x, 0)); expect(v - Math.max(x, 0)).toBeLessThanOrEqual(0.0751); }
  });

  it('die Fußkamera nutzt das Gleiten nur auf offenen Decks; Geländer halten den Arm weiter nie auf', () => {
    const sea = readFileSync('src/world/seaWorld.ts', 'utf-8');
    expect(sea).toMatch(/if \(rdg && drawM && rd\.zone < 2\) \{\s*const hs = rdg\.host as Ship, shape = deckGlideShape\(hs\.cls\);/);
    expect(sea).toContain('4.9.8c-8 Kamera-Whitelist');
  });
});
