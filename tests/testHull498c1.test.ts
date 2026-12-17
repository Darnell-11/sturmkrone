import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, Vector3, type Mesh } from 'three';
import { SHIP_CLASSES } from '../src/data/ships';
import { deckHeightOf } from '../src/entities/ship/bowRig';
import { holeSockets, lowerDeckFloorOf, lowerDeckLayout, STAIR_RUN } from '../src/data/shipSockets';
import { BILGE_HEAD, bilgeSurfaceAt, buildTestInterior, DOOR_CLEAR, hatchSpot, LINER_TOP, lowerPillars, readTestHullFlag, SEAM_TUCK, stairSpot, updateTestHull } from '../src/entities/ship/testHull';
import { readFileSync } from 'node:fs';
import { bilgeLevelY } from '../src/world/dryHull';

// Deck der Mehrdeck-Klassen, gemessen im Bau (4.9.8c-1, `ShipModel.quarter`/`fore`): Vorderkante des Achterkastells, Treppenlänge und -lage, Vorderkastell
const DECKS: Record<string, { D: number; qz1: number; stairLen: number; stairX: number[]; stairW: number; fz0: number; fstair: number }> = {
  fregatte: { D: 3.821, qz1: -9.88, stairLen: 5.239, stairX: [-3.42], stairW: 1.65, fz0: 8.74, fstair: 2.448 },
  galeone: { D: 4.285, qz1: -11.96, stairLen: 5.846, stairX: [-4.51], stairW: 1.8375, fz0: 10.58, fstair: 2.448 },
  linienschiff: { D: 6.198, qz1: -15.08, stairLen: 8.146, stairX: [-5.56], stairW: 2.025, fz0: 13.34, fstair: 2.793 },
  leviathan: { D: 7.173, qz1: -19.24, stairLen: 9.39, stairX: [-2.92, 2.92], stairW: 2.325, fz0: 17.02, fstair: 2.793 },
};
/** wie im Bau (`buildShipSteps`): Mastring, Treppenfuß, Vorderkastell, Mitte */
function hatchOf(c: (typeof SHIP_CLASSES)[number]) {
  const d = DECKS[c.id], D = deckHeightOf(c), run = (D - lowerDeckFloorOf(c)) * STAIR_RUN;
  const ring = 0.19 * Math.min(c.L / 15, 3.2) + 0.55;
  const castleEnd = d.qz1 + d.stairLen + 0.8, foreStart = d.fz0 - d.fstair - 0.9, mid = (castleEnd + foreStart) / 2 - c.L * 0.02;
  return { d, D, run, ring, castleEnd, foreStart, mid, tz: hatchSpot(c.masts, c.L, run, d.qz1, castleEnd, foreStart, mid, ring) };
}

describe('4.9.8c-1 Prüfrumpf', () => {
  it('nur über die Adresse ?testrumpf', () => {
    expect(readTestHullFlag('?testrumpf')).toBe(true);
    expect(readTestHullFlag('?x=1&testrumpf')).toBe(true);
    expect(readTestHullFlag('?testrumpf=1&q=2')).toBe(true);
    expect(readTestHullFlag('')).toBe(false);
    expect(readTestHullFlag('?testrumpfx')).toBe(false);
    expect(readTestHullFlag('?server=testrumpf.example')).toBe(false);
  });

  it('Luke aller Mehrdeck-Klassen (echte Deckmaße): frei von Masten, Achterdeck-Treppen und Kajütentür, im Unterdeck; Säulen zwischen den Schotten', () => {
    // die Fregatte findet im Mittelschiff keinen Platz (Großmast bei 0,03 · L) – der zweite Bereich vor der Kajütentür greift
    { const f = SHIP_CLASSES.find((k) => k.id === 'fregatte')!, h = hatchOf(f);
      expect(stairSpot(f.masts, f.L, h.run, Math.max(h.castleEnd + 0.6, -f.L * 0.36 + 1.2), Math.min(h.foreStart - 0.6, f.L * 0.3 - 1.2), h.mid, h.ring)).toBeNull(); }
    for (const c of SHIP_CLASSES.filter((k) => k.decks >= 2)) {
      const { d, D, run, ring, tz } = hatchOf(c);
      expect(D, c.id).toBeCloseTo(d.D, 2);
      expect(tz, c.id).not.toBeNull();
      for (const m of c.masts) expect(Math.abs(m * c.L - tz!), c.id).toBeGreaterThanOrEqual(run / 2 + ring + 0.4 - 1e-9);
      const lo = lowerDeckLayout(c, 0, tz! + run / 2);
      // Kajütentür (x = 0 in der Vorderwand) bleibt frei, die Achterdeck-Treppen stehen seitlich neben der Luke
      expect(lo.stair.zBot - 0.04, c.id).toBeGreaterThanOrEqual(d.qz1 + DOOR_CLEAR - 1e-6);
      for (const sx of d.stairX) expect(Math.abs(sx) - d.stairW / 2, c.id).toBeGreaterThan(Math.abs(lo.stair.x) + lo.stair.w / 2 + 0.04 + 0.3);
      // vor dem Vorderkastell
      expect(lo.stair.zTop, c.id).toBeLessThanOrEqual(d.fz0 - d.fstair - 1.5 + 1e-6);
      expect(lo.stair.zBot, c.id).toBeGreaterThan(lo.z0);
      expect(lo.stair.zTop, c.id).toBeLessThan(lo.z1);
      expect(lo.stair.zTop - lo.stair.zBot, c.id).toBeCloseTo(run, 2);
      const p = lowerPillars(c.masts, c.L, lo, 0.3);
      expect(p.length, c.id).toBeGreaterThan(0);
      for (const q of p) {
        expect(q.z > lo.z0 && q.z < lo.z1, c.id).toBe(true);
        // keine Säule im Treppenlauf
        expect(q.z < lo.stair.zBot - q.r || q.z > lo.stair.zTop + q.r, c.id).toBe(true);
      }
    }
  });

  it('Innenraum: Boden, Verkleidung, Balken, Treppe, 16 Marken (Fregatte), Bilge folgt Stand und bleibt unter der Decke', () => {
    const c = SHIP_CLASSES.find((k) => k.id === 'fregatte')!;
    const { D, run } = hatchOf(c), tz = hatchOf(c).tz!;
    const lo = lowerDeckLayout(c, 0, tz + run / 2);
    lo.pillars = lowerPillars(c.masts, c.L, lo, 0.3);
    const sockets = holeSockets(c);
    expect(sockets.length).toBe(16);
    const m = new MeshBasicMaterial();
    const { group, view } = buildTestInterior(lo, D, sockets, { floor: m, liner: m, beam: m, stair: m, mark0: m, mark1: m, bilge: m });
    const meshes: Mesh[] = [];
    group.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
    // Boden, Verkleidung, Balken + Säulen, Treppe, zwei Markenreihen, Bilge = 7 Zeichenaufrufe
    expect(meshes.length).toBe(7);
    for (const me of meshes) { expect(me.userData.noOutline).toBe(true); const p = me.geometry.getAttribute('position'); for (let i = 0; i < p.count * 3; i++) expect(Number.isFinite(p.array[i])).toBe(true); }
    expect(view.bilge.visible).toBe(false);
    // Verkleidung und Schotten reichen bis 2 mm unter die Hauptdeck-Planke (D − 0,05): kein offenes Band unter Deck
    expect(readFileSync('src/entities/ship/shipBuilder.ts', 'utf8')).toContain('deck.position.y = D - 0.05;');
    expect(LINER_TOP).toBeGreaterThan(0.05); expect(LINER_TOP).toBeLessThan(0.055);
    const liner = meshes[1].geometry.getAttribute('position');
    let yMax = -Infinity; for (let i = 0; i < liner.count; i++) yMax = Math.max(yMax, liner.getY(i));
    expect(yMax).toBeCloseTo(D - LINER_TOP, 6);
    // Fugen überlappen: Verkleidung unter den Boden, Boden unter die Verkleidung und über die Schotten hinaus (keine Kante an Kante)
    let yMin = Infinity, lzMin = Infinity, lzMax = -Infinity, lxMax = 0;
    for (let i = 0; i < liner.count; i++) { yMin = Math.min(yMin, liner.getY(i)); lzMin = Math.min(lzMin, liner.getZ(i)); lzMax = Math.max(lzMax, liner.getZ(i)); }
    expect(yMin).toBeCloseTo(D + lo.drop - SEAM_TUCK, 6);
    expect(lzMin).toBeCloseTo(lo.z0 - SEAM_TUCK, 6); expect(lzMax).toBeCloseTo(lo.z1 + SEAM_TUCK, 6);
    const fl = meshes[0].geometry.getAttribute('position');
    let fzMin = Infinity, fzMax = -Infinity;
    for (let i = 0; i < fl.count; i++) { lxMax = Math.max(lxMax, Math.abs(fl.getX(i))); fzMin = Math.min(fzMin, fl.getZ(i) + meshes[0].position.z); fzMax = Math.max(fzMax, fl.getZ(i) + meshes[0].position.z); }
    expect(lxMax).toBeCloseTo(Math.max(...lo.half) + SEAM_TUCK, 4);
    expect(fzMin).toBeLessThan(lo.z0 - SEAM_TUCK / 2); expect(fzMax).toBeGreaterThan(lo.z1 + SEAM_TUCK / 2);
    for (const lvl of [0.45, 0.85]) {
      for (let i = 0; i < 600; i++) updateTestHull(view, lvl, 0.34 * Math.sin(i / 30), 0.1 * Math.cos(i / 41), 1 / 60);
      expect(view.bilge.visible).toBe(true);
      expect(view.bilge.position.y).toBeCloseTo(D + bilgeLevelY(lo.drop, lo.ceil, lvl), 3);
      // höchster Punkt der geneigten Fläche bleibt unter der Decke
      const ly = bilgeLevelY(lo.drop, lo.ceil, lvl);
      const top = ly + Math.tan(Math.abs(view.bilge.rotation.z)) * view.halfW + Math.tan(Math.abs(view.bilge.rotation.x)) * view.halfL;
      expect(top).toBeLessThanOrEqual(lo.ceil - BILGE_HEAD + 1e-6);
      // Spiegel-Höhe aus der Ebene = gezeichnete Eckpunkte der Fläche
      view.bilge.updateMatrix();
      const bp = view.bilge.geometry.getAttribute('position'), pv = new Vector3();
      for (let k = 0; k < bp.count; k += 7) {
        pv.fromBufferAttribute(bp, k).applyMatrix4(view.bilge.matrix);
        expect(bilgeSurfaceAt(view, pv.x, pv.z)! + D).toBeCloseTo(pv.y, 5);
      }
      expect(ly + Math.tan(Math.abs(view.bilge.rotation.z)) * view.halfW).toBeLessThanOrEqual(lo.ceil - 0.05 + 1e-6);
    }
    for (let i = 0; i < 200; i++) updateTestHull(view, 0, 0, 0, 1 / 60);
    expect(view.bilge.visible).toBe(false);
  });
});
