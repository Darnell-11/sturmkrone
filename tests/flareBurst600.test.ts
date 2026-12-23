// Update 6.0: Leuchtkugeln zerplatzen als Funkenkugel – vorher lag der Kranz waagerecht und stand von der Seite als Klötzchenreihe am Himmel
import { describe, expect, it } from 'vitest';
import { FLARE_BURST, flareSpark, type FlareSpark } from '../src/world/flareBurst';

const at = (j: number, i: number, k: number): FlareSpark => flareSpark(j, i, k, 3, { x: 0, y: 0, z: 0, k: 0, s: 1 });
const all = (k: number, i = 0) => Array.from({ length: FLARE_BURST.sparks }, (_, j) => at(j, i, k));
const span = (v: number[]) => Math.max(...v) - Math.min(...v);

describe('Funkenkugel der Leuchtraketen', () => {
  it('ist aus jeder Richtung rund: Höhe und Breite liegen dicht beieinander', () => {
    for (const k of [0.08, 0.25, 0.5]) for (let a = 0; a < Math.PI; a += 0.4) {
      const p = all(k), w = span(p.map((q) => q.x * Math.cos(a) + q.z * Math.sin(a))), h = span(p.map((q) => q.y));
      expect(h / w).toBeGreaterThan(0.65);
      expect(h / w).toBeLessThan(1.7);
    }
  });
  it('Funken sind ungleich groß, öffnen sich und sinken', () => {
    const s = all(0.3).map((q) => q.s);
    expect(span(s)).toBeGreaterThan(0.35);
    expect(span(all(0.4).map((q) => q.x))).toBeGreaterThan(span(all(0.05).map((q) => q.x)) * 1.5);
    const mid = (k: number) => all(k).reduce((m, q) => m + q.y, 0) / FLARE_BURST.sparks;
    expect(mid(0.9)).toBeLessThan(mid(0.1) - 15);
  });
  it('verlöschen einzeln und vollständig, der Schweif ist dunkler als der Kopf', () => {
    const dead = (k: number) => all(k).filter((q) => q.k <= 0.001).length;
    expect(dead(0.3)).toBe(0);
    expect(dead(0.8)).toBeGreaterThan(2);
    expect(dead(0.8)).toBeLessThan(FLARE_BURST.sparks);
    expect(dead(1)).toBe(FLARE_BURST.sparks);
    for (let j = 0; j < FLARE_BURST.sparks; j++) expect(at(j, 1, 0.3).k).toBeLessThanOrEqual(at(j, 0, 0.3).k);
  });
  it('bleibt endlich und ohne Zufall (gleiche Eingabe, gleiches Bild)', () => {
    for (let k = 0; k <= 1; k += 0.1) for (const q of all(k, 2)) expect(Number.isFinite(q.x + q.y + q.z + q.k + q.s)).toBe(true);
    expect(at(4, 1, 0.37)).toEqual(at(4, 1, 0.37));
  });
});

describe('Punktgröße im Spiegelbild des Meeres', () => {
  it('beide Punkt-Materialien rechnen mit der Puffergröße, sonst stehen Lichter im Wasser als breite Blöcke', async () => {
    const { pointSizeUniform, pointTarget } = await import('../src/render/planarReflection');
    const { ShaderLib } = await import('three');
    for (const expr of ['size', 'size * aSize']) {
      const sh = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.points.vertexShader };
      pointSizeUniform(sh, expr);
      expect(sh.vertexShader).toContain(`gl_PointSize = ${expr} * uPtK;`);
      expect(sh.vertexShader.split('uniform float uPtK;').length).toBe(2);
      expect(sh.uniforms.uPtK).toBe(pointTarget);
    }
    expect(pointTarget.value).toBe(1);
  });
});
