// Update 6.0: die Goldstickerei der Stufe-5-Segel leuchtet bei Tag voll und glimmt nachts nur noch warm (stand vorher als Neonfläche im Himmel)
import { describe, expect, it } from 'vitest';
import { makeSailUniforms, SAIL_GOLD_GLOW, SAIL_GOLD_NIGHT, sailGoldGlow } from '../src/render/flags';

describe('Goldleuchten der Segel nach Tageszeit', () => {
  it('Tag = voller Wert, Nacht = Anteil, dazwischen stetig fallend', () => {
    expect(sailGoldGlow(SAIL_GOLD_GLOW, 0)).toBe(SAIL_GOLD_GLOW);
    expect(sailGoldGlow(SAIL_GOLD_GLOW, 1)).toBeCloseTo(SAIL_GOLD_GLOW * SAIL_GOLD_NIGHT, 6);
    let last = Infinity;
    for (let n = 0; n <= 1; n += 0.05) { const v = sailGoldGlow(SAIL_GOLD_GLOW, n); expect(v).toBeLessThanOrEqual(last); last = v; }
  });
  it('bleibt nachts sichtbar, aber unter der Bloom-Schwelle (Gold 0,8 × Leuchten < 1,12)', () => {
    const v = sailGoldGlow(SAIL_GOLD_GLOW, 1);
    expect(v).toBeGreaterThan(0.2);
    expect(v * 0.8).toBeLessThan(1.12);
  });
  it('Segel ohne Goldstickerei bleiben dunkel und jedes Segel hat eigene Werte', () => {
    const a = makeSailUniforms(8, 6, 0), b = makeSailUniforms(8, 6, 0, SAIL_GOLD_GLOW);
    expect(a.uGoldDay.value).toBe(0); expect(a.uGlow.value).toBe(0);
    expect(b.uGoldDay.value).toBe(SAIL_GOLD_GLOW); expect(b.uGlow).not.toBe(b.uGoldDay);
  });
});
