// Patch 5.0a-3 · Begehbarkeit aller 7 Schiffsklassen (Ausbaustufe 1/1/1 und 5/5/5): vor jedem Niedergang und jeder Treppe mindestens 1,15 m
// freie, ebene Antrittsfläche; die Spielfigur (Kapsel 0,35 m, Kollision wie im Spiel über `DeckGround`) läuft ohne Springen vom Steuerrad über
// Achterdeck-Treppe, Hauptdeck und Niedergang in den Schiffsraum (Zone 3) zur Plankenkiste, an jedes Leck, zurück an Deck, an die Pumpen und
// wieder ans Rad – 0 × hängen geblieben, 0 × gefallen. Die Blocker stammen aus dem echten Spiel (`tests/fixtures/deckAccess500a3.json`,
// aufgenommen mit `qa_tmp/500a3_crew_polish_boarding/p_capture.js`); Rad, Pumpen, Kiste und Lecks aus dem Bauplan.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { DECK_LANDING, damageSocketsOf, goldMasterLayout, leakWorkPoint } from '../src/data/shipGoldMaster';
import { DECK_ACCESS, landingAudit, walkAudit, type DeckData } from '../src/world/deckAccess';

interface Cap { L: number; deckY: number; hwZ0: number; hwStep: number; hw: number[]; blockers: DeckData['blockers']; quarter: DeckData['quarter']; fore: DeckData['fore']; lower: DeckData['lower'] }
const CAP = JSON.parse(readFileSync(new URL('./fixtures/deckAccess500a3.json', import.meta.url), 'utf8')) as { classes: Record<string, Record<string, Cap>> };

function deckOf(id: string, evo: string): DeckData {
  const c = SHIP_CLASSES.find((x) => x.id === id)!;
  const GL = goldMasterLayout(c)!;
  const r = CAP.classes[id][evo];
  const hw = (z: number) => {
    const f = (z - r.hwZ0) / r.hwStep, i = Math.max(0, Math.min(r.hw.length - 2, Math.floor(f))), t = Math.max(0, Math.min(1, f - i));
    return r.hw[i] * (1 - t) + r.hw[i + 1] * t;
  };
  return {
    L: r.L, deckY: r.deckY, halfWidth: hw, blockers: r.blockers, quarter: r.quarter, fore: r.fore, lower: r.lower,
    masts: GL.blockers.filter((b) => b.id.startsWith('mast')),
    helmZ: GL.points.helm[2], pumps: GL.damage.pumps.map((p) => ({ x: p.stand[0], z: p.stand[2] })),
    crate: { x: GL.damage.crate.stand[0], z: GL.damage.crate.stand[2] },
    leaks: damageSocketsOf(c).filter((s) => s.inner[1] < GL.deckY - 0.2).map((s) => { const [x, z] = leakWorkPoint(GL.lower, s.inner, s.in); return { x, y: s.inner[1], z }; }),
  };
}

describe('5.0a-3 Niedergänge und Treppen frei (7 Klassen × 2 Ausbaustufen)', () => {
  it('die Aufnahme deckt alle Klassen ab', () => {
    expect(Object.keys(CAP.classes).sort()).toEqual(SHIP_CLASSES.map((c) => c.id).sort());
    for (const c of SHIP_CLASSES) expect(Object.keys(CAP.classes[c.id]).sort()).toEqual(['111', '555']);
    expect(DECK_ACCESS.landing).toBeGreaterThanOrEqual(1.15);
    expect(DECK_LANDING.depth).toBe(1.15);
  });

  for (const c of SHIP_CLASSES) for (const evo of ['555', '111']) {
    it(`${c.id} ${evo}: ≥ 1,15 m Antrittsfläche vor jeder Treppe, Rad → Zone 3 → Lecks → Pumpen → Rad ohne Hängenbleiben`, () => {
      const d = deckOf(c.id, evo);
      const la = landingAudit(d);
      expect(la.length).toBeGreaterThanOrEqual(4);
      for (const l of la) expect(l.ok, `${l.id}: ${l.why} (frei ${l.free.toFixed(2)} m)`).toBe(true);
      const wa = walkAudit(d);
      for (const l of wa.legs) expect(l.ok, `${l.from} → ${l.to}: ${l.why}`).toBe(true);
      expect(wa.ok).toBe(true);
      expect(wa.snags).toBe(0);
      expect(wa.falls).toBe(0);
      expect(wa.jumps).toBe(0);
      expect(wa.legs.some((l) => /Leck/.test(l.to))).toBe(true);
      expect(wa.legs.filter((l) => /Leck/.test(l.to)).length).toBe(d.leaks.length);
      expect(wa.minClear).toBeGreaterThanOrEqual(DECK_ACCESS.playerR - 1e-6);
    }, 60000);
  }
});
