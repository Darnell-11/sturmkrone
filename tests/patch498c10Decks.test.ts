// 4.9.8c-10: Treppen breit genug für die Spielfigur, Kajütentür frei, Brustwehr der Schaluppe, Gold-Master-Tausch auch zu Fuß
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GOLD_MASTER_IDS, goldMasterLayout } from '../src/data/shipGoldMaster';
import { SHIP_CLASSES } from '../src/data/ships';

/** Radius der Spielfigur (`PlayerFoot.radius`) und Wangen der Deckstreppen (`DeckGround`: Mitte ± (stairW/2 + 0,04), halbe Dicke 0,06) */
const FIG_R = 0.35;
const innerGap = (w: number) => 2 * (w / 2 + 0.04 - 0.06);

describe('4.9.8c-10 Deckstreppen', () => {
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: Achterdeck- und Back-Treppe lassen die Figur durch`, () => {
      const c = SHIP_CLASSES.find((k) => k.id === id)!;
      const L = goldMasterLayout(c)!;
      expect(innerGap(L.quarter.stairW)).toBeGreaterThanOrEqual(2 * FIG_R + 0.1);
      expect(innerGap(L.fore.stairW)).toBeGreaterThanOrEqual(2 * FIG_R + 0.1);
    });
  }

  it('Schaluppe: Back-Treppe ist von 0,6 auf 0,9 m verbreitert und stößt nicht an die Bordwand', () => {
    const c = SHIP_CLASSES.find((k) => k.id === 'schaluppe')!;
    const L = goldMasterLayout(c)!;
    expect(L.fore.stairW).toBeCloseTo(0.9, 3);
    for (const sx of L.fore.stairX) expect(Math.abs(sx) + L.fore.stairW / 2).toBeLessThan(c.W / 2);
  });
});

describe('4.9.8c-10 Quelltext-Regeln', () => {
  const ground = readFileSync('src/world/islandGround.ts', 'utf-8');
  const sea = readFileSync('src/world/seaWorld.ts', 'utf-8');
  const evo = readFileSync('tools/blender/gmship_evo.py', 'utf-8');
  const love = readFileSync('tools/blender/gmship_love.py', 'utf-8');
  const build = readFileSync('tools/blender/build_fregatte.py', 'utf-8');

  it('Aufbauten des Achterdecks sperren nur oben (Kajütentür der Schaluppe frei)', () => {
    expect(ground).toMatch(/if \(zone !== 1 && q && w\.cz <= q\.z1 && w\.cz >= q\.z0 - 0\.5\) return false;/);
  });

  it('Gold-Master wird auch zu Fuß an Deck getauscht', () => {
    expect(sea).toMatch(/this\.mode === 'foot' && this\.ownDeck[^\n]*\n\s*this\.swapGoldMasterOnDeck\(\)/);
    expect(sea).toMatch(/private swapGoldMasterOnDeck\(\)/);
    // jeder Umbau mit der Figur an Deck (Gold-Master-Tausch, Admin-Klassenwechsel, Ausbaustufe) hält sie im Schiffsraum fest
    expect(sea).toMatch(/const keep = this\.deckKeep\(\);/);
    expect(sea).toMatch(/if \(keep\) this\.deckRestore\(keep\);/);
  });

  it('Brustwehr des Achterdecks auch auf der Schaluppe', () => {
    expect(evo).not.toMatch(/if cls != 'schaluppe':\s*\n\s*zq = QZ1/);
    expect(evo).toMatch(/_row\(bal, 'balustrade', \(s0, zq\), \(s1, zq\), QTOPY, 0\.95/);
  });

  it('Liebe im Detail ist eingebunden und baut nur mit vorhandenen Zonen', () => {
    expect(build).toMatch(/'gmship_love\.py'/);
    for (const f of ['build_cabin_front_love', 'build_fore_wall_love', 'build_bulwark_love']) expect(build).toContain(`${f}(decks)`);
    const zones = new Set(love.match(/Z_[A-Z]+/g));
    for (const z of zones) expect(['Z_WOOD', 'Z_BLACK', 'Z_GOLD', 'Z_VARNISH', 'Z_TAR']).toContain(z);
    expect(love).not.toMatch(/mirror_x/);
  });
});

describe('4.9.8c-10 Modelle', () => {
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: Gold-Master-Datei vorhanden`, () => {
      const b = readFileSync(`public/assets/ships/${id}/${id}.glb`);
      expect(b.length).toBeGreaterThan(200_000);
      expect(b.toString('latin1', 0, 4)).toBe('glTF');
    });
  }
});
