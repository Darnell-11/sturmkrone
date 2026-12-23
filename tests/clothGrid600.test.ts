import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three';
import { ClothSolver, gridPick, pickNodes, type ClothGridData } from '../src/gear600/clothSolve';
import { weighGrid } from '../src/gear600/clothFigure';

const FILES = ['top_robe', 'top_gehrock', 'top_waffenrock', 'cape_kapitaen'].flatMap((s) => ['male', 'female'].map((x) => `${s}_${x}`));
const load = (f: string): ClothGridData => JSON.parse(readFileSync(`public/assets/gear600/wear/${f}.json`, 'utf8')).parts[0].grid;
const ONE = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const rested = (d: ClothGridData) => { const s = new ClothSolver(d); for (let i = 0; i < d.limbs.length; i++) s.limbM.set(ONE, i * 12); for (let i = 0; i < d.anchor.length; i++) s.anchorM.set(ONE, i * 12); s.frameM.set(ONE); return s; };
/** Bein um die Hüfte kippen (Drehung um die x-Achse am Punkt y, z) */
const swing = (a: number, y: number, z: number) => { const c = Math.cos(a), n = Math.sin(a); return [1, 0, 0, 0, c, n, 0, -n, c, 0, y - (c * y - n * z), z - (n * y + c * z)]; };

describe('Stoffgitter langer Kleider (6.0)', () => {
  it.each(FILES)('%s: Daten vollständig, Knochen-Nummern passen in ein Byte', (f) => {
    const d = load(f), n = d.phi.length * d.ys.length;
    expect(d.rest.length).toBe(n * 3); expect(d.out.length).toBe(n * 2); expect(d.free.length).toBe(n);
    expect(d.stiff.length).toBe(d.ys.length); expect(d.rate.length).toBe(d.ys.length);
    expect(d.aw.length).toBe(d.anchor.length * d.phi.length); expect(d.balls.length % 5).toBe(0);
    expect(n + 60).toBeLessThan(255);
    for (let i = 1; i < d.phi.length; i++) expect(d.phi[i]).toBeGreaterThan(d.phi[i - 1]);
    for (let i = 1; i < d.ys.length; i++) expect(d.ys[i]).toBeLessThan(d.ys[i - 1]);
  });

  it.each(FILES)('%s: jeder Punkt am Gitter hängt mit Summe 1 an gültigen Knoten', (f) => {
    const d = load(f), o = gridPick(), n = d.phi.length * d.ys.length;
    for (let y = d.ys[d.ys.length - 1] / 1e4 - 0.05; y < d.band / 1e4 + 0.05; y += 0.037) for (let a = 0; a < 360; a += 7) {
      pickNodes(d, d.axis[0] / 1e4 - Math.sin((a * Math.PI) / 180) * 0.25, y, d.axis[1] / 1e4 - Math.cos((a * Math.PI) / 180) * 0.25, o);
      if (o.k <= 0) continue;
      let w = 0; for (let c = 0; c < o.n; c++) { w += o.w[c]; expect(o.j[c]).toBeGreaterThanOrEqual(0); expect(o.j[c]).toBeLessThan(n); }
      expect(w).toBeCloseTo(1, 3); expect(o.k).toBeLessThanOrEqual(1);
    }
  });

  it('Bein schwingt nach hinten und nach vorn: der Stoff bleibt außen, nichts reißt aus', () => {
    for (const f of ['top_robe_male', 'top_robe_female']) {
      const d = load(f), s = rested(d), C = d.phi.length, hip = d.ys[0] / 1e4 - 0.1;
      for (const sign of [1, -1]) {
        s.reset();
        for (let t = 0; t < 90; t++) {
          const a = 0.55 * Math.min(1, t / 30) * sign, m = swing(a, hip, 0.05);
          d.limbs.forEach((b, i) => { if (b.startsWith('J_Bip_L')) s.limbM.set(m, i * 12); });
          s.step(1 / 60);
        }
        for (let i = C; i < s.count; i++) {
          expect(s.slack(i)).toBeLessThan(0.035);
          expect(Number.isFinite(s.P[i * 3] + s.P[i * 3 + 1] + s.P[i * 3 + 2])).toBe(true);
          const u = i - C, l = Math.hypot(s.P[i * 3] - s.P[u * 3], s.P[i * 3 + 1] - s.P[u * 3 + 1], s.P[i * 3 + 2] - s.P[u * 3 + 2]);
          expect(l).toBeLessThan(0.3);
        }
      }
    }
  });

  it('ohne Zeit und ohne Bewegung bleibt der Stoff ruhig; Sprünge und Wind geben keine ungültigen Zahlen', () => {
    const d = load('cape_kapitaen_male'), s = rested(d);
    for (let t = 0; t < 120; t++) s.step(1 / 60);
    const a = s.P.slice(); s.step(1 / 60); s.step(1 / 60);
    for (let i = 0; i < a.length; i++) expect(Math.abs(s.P[i] - a[i])).toBeLessThan(2e-3);
    s.windX = 7; s.windZ = -7;
    s.shift(new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 30, 0, 30])); s.step(5); s.step(1 / 60); s.step(0);
    for (const v of s.node) expect(Number.isFinite(v)).toBe(true);
  });

  it('Umhang liegt über dem Rock darunter', () => {
    const rock = rested(load('top_waffenrock_male')), u = rested(load('cape_kapitaen_male'));
    u.over(rock);
    for (let t = 0; t < 60; t++) { rock.step(1 / 60); u.step(1 / 60); }
    const C = u.cols, c = Math.floor(C / 2), k = rock.cols, m = Math.floor(k / 2);
    // Datei-Achsen: hinten = +z
    for (let r = 5; r < u.rows; r++) for (let q = 3; q < rock.rows; q++) if (Math.abs(u.P[(r * C + c) * 3 + 1] - rock.P[(q * k + m) * 3 + 1]) < 0.03) expect(u.P[(r * C + c) * 3 + 2]).toBeGreaterThan(rock.P[(q * k + m) * 3 + 2]);
  });

  it('Gewichte: Rock am Gitter, Ärmel nie, Summe 1', () => {
    const d = load('top_robe_male'), g = new BufferGeometry(), y = d.ys[4] / 1e4;
    g.setAttribute('position', new BufferAttribute(new Float32Array([0.1, y, -0.2, 0.1, y, -0.2, 0, 1.4, 0]), 3));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array([0, 1, 0, 0, 2, 0, 0, 0, 0, 1, 0, 0]), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([0.5, 0.5, 0, 0, 1, 0, 0, 0, 0.5, 0.5, 0, 0]), 4));
    expect(weighGrid(g, d, ['J_Bip_C_Hips', 'J_Bip_L_UpperLeg', 'J_Bip_L_LowerArm'])).toBe(1);
    const j = g.attributes.skinIndex, w = g.attributes.skinWeight;
    for (let c = 0; c < 4; c++) if (w.getComponent(0, c) > 0) expect(j.getComponent(0, c)).toBeGreaterThanOrEqual(3);
    expect([0, 1, 2, 3].reduce((a, c) => a + w.getComponent(0, c), 0)).toBeCloseTo(1, 5);
    expect(j.getComponent(1, 0)).toBe(2); expect(w.getComponent(2, 0)).toBe(0.5);
  });
});
