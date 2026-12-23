import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOAM_CELLS, FOAM_RES, foamBytes } from '../src/world/ocean';

describe('6.0 – Rausch- und Blasenfeld des Wassers', () => {
  const d = foamBytes(), at = (x: number, y: number, k: number) => d[(((y + FOAM_RES) % FOAM_RES) * FOAM_RES + ((x + FOAM_RES) % FOAM_RES)) * 2 + k];

  it('ist jedes Mal gleich und füllt genau zwei Kanäle', () => {
    expect(d.length).toBe(FOAM_RES * FOAM_RES * 2);
    expect(Buffer.compare(Buffer.from(d), Buffer.from(foamBytes()))).toBe(0);
  });

  it('kachelt ohne Naht: über den Rand springt das Blasennetz nicht stärker als im Inneren', () => {
    let inner = 0, seam = 0;
    for (let i = 0; i < FOAM_RES; i++) {
      seam = Math.max(seam, Math.abs(at(-1, i, 0) - at(0, i, 0)), Math.abs(at(i, -1, 0) - at(i, 0, 0)));
      for (let x = 1; x < FOAM_RES; x += 7) inner = Math.max(inner, Math.abs(at(x - 1, i, 0) - at(x, i, 0)));
    }
    expect(seam).toBeLessThanOrEqual(inner + 2);
  });

  it('hat Blasenmitten nahe 0 und Stege nahe 1, der Zufallskanal ist gleichverteilt', () => {
    let lo = 255, hi = 0, sum = 0;
    const bins = new Array<number>(8).fill(0), n = FOAM_RES * FOAM_RES;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, d[i * 2]); hi = Math.max(hi, d[i * 2]); sum += d[i * 2 + 1]; bins[d[i * 2 + 1] >> 5]++; }
    expect(lo).toBeLessThan(20);
    expect(hi).toBe(255);
    expect(sum / n).toBeGreaterThan(125);
    expect(sum / n).toBeLessThan(130);
    for (const b of bins) expect(Math.abs(b / (n / 8) - 1)).toBeLessThan(0.05);
    // benachbarte Bildpunkte dürfen nicht zusammenhängen, sonst zeigte das Wasser Streifen
    let c = 0;
    for (let y = 0; y < FOAM_RES; y++) for (let x = 0; x < FOAM_RES; x++) c += (at(x, y, 1) - 127.5) * (at(x + 1, y, 1) - 127.5);
    expect(Math.abs(c / n / 5419)).toBeLessThan(0.02);
    expect(FOAM_RES % FOAM_CELLS).toBe(0);
  });

  it('der Shader liest Blasen und Rauschen aus der Textur und rechnet das Netz nicht mehr je Rumpf', () => {
    const o = readFileSync('src/world/ocean.ts', 'utf8'), loop = o.slice(o.indexOf('for (int i = 0; i < HULL_N; i++) {', o.indexOf('vec4 skBw = vec4(0.0);')), o.indexOf('if (skBw.w > 0.003)'));
    expect(o).toContain('float skCell(vec2 p, float lod) { return textureLod(uFoamN,');
    expect(loop.length).toBeGreaterThan(500);
    expect(loop).not.toContain('skLace(');
  });
});
