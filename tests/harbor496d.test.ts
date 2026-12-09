import { describe, expect, it } from 'vitest';
import type { Blocker } from '../src/world/islandGround';
import { layoutHarbor496d, type HarborLayout, type HarborSite } from '../src/world/harbor496d';

// 4.9.6d: Hafen-Umbau von Ankerglück – Orte und Kollider der Meshy-Modelle (rein, ohne Modelle oder Grafik)
const CX = 0, CZ = 160, R = 70;
const PIER_LAND = CZ - R + 5;

function site(): HarborSite & { walk: { blockers: Blocker[] } } {
  // runde Insel: über dem Meer ab dem Radius, flach ansteigend zur Mitte
  return { cx: CX, cz: CZ, r: R, seabed: (x, z) => (R - Math.hypot(x - CX, z - CZ)) * 0.25, walk: { blockers: [] } as never, streetDist: () => 99 };
}

function layout() {
  const s = site();
  const out: HarborLayout = { places: [], pierBlockers: [], shipBlockers: [], old: [], plank: null, cobbles: [], fountainBlocker: null, smoke: null, glow: null };
  layoutHarbor496d(s, out);
  return { s, out };
}

describe('Hafen-Umbau 4.9.6d', () => {
  it('stellt deterministisch auf (fester Zufall)', () => {
    expect(layout().out.places).toEqual(layout().out.places);
  });

  it('Kisten, Fässer, Kanonen und Poller haben Kollider', () => {
    const { s, out } = layout();
    const all = [...s.walk.blockers, ...out.pierBlockers];
    const props = out.places.filter((p) => ['kiste', 'fass', 'kanone', 'poller'].includes(p.kind));
    expect(props.length).toBeGreaterThan(10);
    for (const p of props) expect(all.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 1.6), `${p.kind} bei ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
  });

  it('das Wrack liegt im Wasser und sperrt Schiffe', () => {
    const { s, out } = layout();
    const w = out.places.filter((p) => p.kind === 'wrack');
    expect(w).toHaveLength(1);
    expect(s.seabed(w[0].x, w[0].z)).toBeLessThan(0);
    expect(out.shipBlockers).toHaveLength(1);
  });

  it('die letzten 14 m des Stegs bleiben für die Gangway frei', () => {
    const { out } = layout();
    const onPier = out.places.filter((p) => Math.abs(p.x - CX) < 3 && p.z < PIER_LAND);
    expect(onPier.length).toBeGreaterThan(5);
    for (const p of onPier) expect(p.z).toBeGreaterThanOrEqual(PIER_LAND - 66);
  });
});

describe('Löwenbrunnen und Ziehbrunnen (4.9.6d-Abschluss)', () => {
  it('der Ziehbrunnen steht mit Kollider neben der Schmiede, nicht in der Platzmitte', () => {
    const { s, out } = layout();
    const w = out.places.filter((p) => p.kind === 'brunnen');
    expect(w).toHaveLength(1);
    expect(Math.hypot(w[0].x - CX, w[0].z - CZ)).toBeGreaterThan(20);
    expect(s.walk.blockers.some((b) => Math.hypot(b.x - w[0].x, b.z - w[0].z) < 0.01 && b.r >= 1.7)).toBe(true);
  });

  it('das Code-Wasser liegt auf den gemessenen Flächen, die Strahlen treffen ins Becken', async () => {
    const { LION_FOUNTAIN: F, LION_SPOUT_HIT } = await import('../src/world/fountain');
    // 2 cm über den gemalten Böden (Becken 0,315 m, große Schale 2,055 m, obere Schale 3,09 m), unter den Rändern
    expect(F.pool.y - 0.315).toBeCloseTo(0.02, 2);
    expect(F.bowl.y - 2.055).toBeCloseTo(0.02, 2);
    expect(F.top.y).toBeLessThan(F.top.edgeY + 0.01);
    // Löwenstrahlen: hinter dem Sockelarm (bis 1,06 m) und vor der Innenwand (1,88 m)
    expect(LION_SPOUT_HIT).toBeGreaterThan(1.25);
    expect(LION_SPOUT_HIT).toBeLessThan(F.pool.apothem - 0.25);
  });
});
