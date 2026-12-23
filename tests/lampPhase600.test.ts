import { describe, expect, it } from 'vitest';
import { BufferAttribute, BufferGeometry } from 'three';
import { LAMP_STAGE, LAMP_STAGE_GLSL, lampPhase, lampStage, paneCount, seedPhase, stagePanes } from '../src/render/lampPhase';
import { windowGlow } from '../src/world/islands600/props600';
import { FOG_PARTS } from '../src/render/fxShaderParts';

describe('Laternen und Fenster gehen nacheinander an (6.0)', () => {
  const spots = Array.from({ length: 400 }, (_, i) => [((i * 137) % 900) - 450, ((i * 71) % 700) - 350] as const);
  it('Tag: alles aus, volle Nacht: alles an, dazwischen steigend', () => {
    for (const [x, z] of spots) {
      const p = lampPhase(x, z);
      expect(p).toBeGreaterThanOrEqual(0); expect(p).toBeLessThanOrEqual(1);
      expect(lampStage(0, p)).toBe(0); expect(lampStage(LAMP_STAGE.first, p)).toBe(0); expect(lampStage(0.6, p)).toBe(1); expect(lampStage(1, p)).toBe(1);
      let last = 0;
      for (let n = 0; n <= 1; n += 0.02) { const v = lampStage(n, p); expect(v).toBeGreaterThanOrEqual(last); last = v; }
    }
  });
  it('mitten in der Dämmerung brennt ein Teil', () => {
    const lit = (n: number) => spots.filter(([x, z]) => lampStage(n, lampPhase(x, z)) > 0.5).length / spots.length;
    expect(lit(0.15)).toBeGreaterThan(0.02); expect(lit(0.15)).toBeLessThan(0.45);
    expect(lit(0.3)).toBeGreaterThan(0.3); expect(lit(0.3)).toBeLessThan(0.75);
    expect(lit(0.45)).toBeGreaterThan(0.7);
    const win = (n: number) => spots.filter(([x, z]) => windowGlow(n, x, z) > 0.5).length / spots.length;
    expect(win(0.05)).toBe(0); expect(win(0.3)).toBeGreaterThan(0.3); expect(win(0.3)).toBeLessThan(0.7); expect(win(0.6)).toBe(1);
  });
  it('eine Laterne liegt auf einer Schwelle, mitfahrende Lampen behalten ihre', () => {
    for (const [x, z] of spots) expect(Math.abs(lampPhase(x + 0.12, z + 0.12) - lampPhase(x, z))).toBeLessThan(0.08);
    for (let s = 0; s < 40; s += 0.7) { expect(seedPhase(s)).toBeGreaterThanOrEqual(0); expect(seedPhase(s)).toBeLessThan(1); }
  });
  it('Shader rechnet mit denselben Zahlen', () => {
    for (const v of [LAMP_STAGE.first, LAMP_STAGE.spread, LAMP_STAGE.glow]) expect(LAMP_STAGE_GLSL).toContain(v.toFixed(3));
    for (const c of ['0.83', '0.51', '0.37', '0.91', '1.7']) expect(LAMP_STAGE_GLSL).toContain(c);
    expect(FOG_PARTS.filter((p) => p.frag.includes('skLampStage(uDusk, vWp.xz)')).length).toBe(2);
  });
  it('Scheiben: nach Schwelle geordnet, nichts geht verloren', () => {
    const n = 60, pos: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) { const x = (i % 10) * 3, y = Math.floor(i / 10) * 3, z = i * 0.7, o = i * 4; pos.push(x, y, z, x + 1, y, z, x + 1, y + 1, z, x, y + 1, z); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
    const at = stagePanes(g), ix = g.getIndex()!;
    expect(at.length).toBe(n);
    for (let i = 1; i < n; i++) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]);
    expect(new Set(Array.from(ix.array)).size).toBe(n * 4);
    for (let q = 0; q < n; q++) expect(new Set([0, 1, 2, 3, 4, 5].map((k) => Math.floor(ix.getX(q * 6 + k) / 4))).size).toBe(1);
    expect(paneCount(at, 0)).toBe(0); expect(paneCount(at, 1)).toBe(n);
    const half = paneCount(at, 0.3); expect(half).toBeGreaterThan(10); expect(half).toBeLessThan(50);
  });
});
