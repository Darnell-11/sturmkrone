import { describe, expect, it } from 'vitest';
import { makeEmitter, tiltPool } from '../src/render/glow';

const lamp = (ground: number | null, o = {}) => makeEmitter('lamp', 10, 5, -4, { ground, ...o });

describe('6.0: Bodenlicht der Laternen liegt am Boden an (keine harte Lichtkante am Hang)', () => {
  it('geneigtes Pflaster: der Fleck übernimmt die Neigung', () => {
    const e = tiltPool(lamp(2), (x, z) => 2 + (x - 10) * 0.08 - (z + 4) * 0.05);
    expect(e.tx).toBeCloseTo(0.08, 3); expect(e.tz).toBeCloseTo(-0.05, 3); expect(e.tl).toBeCloseTo(0, 3);
  });
  it('Hauswand und Stufen fallen als Ausreißer heraus', () => {
    const e = tiltPool(lamp(2), (x, z) => (x > 12 ? 5 : 2 + (x - 10) * 0.06 + (z + 4) * 0));
    expect(e.tx).toBeCloseTo(0.06, 2); expect(Math.abs(e.tz!)).toBeLessThan(0.02);
  });
  it('gewölbter Boden: höchstens 7 cm Anhebung', () => {
    const e = tiltPool(lamp(2), (x, z) => 2 + Math.min(0.14, Math.hypot(x - 10, z + 4) * 0.05));
    expect(e.tl!).toBeGreaterThan(0.03); expect(e.tl!).toBeLessThanOrEqual(0.07);
  });
  it('Balkon, Deck und Lampen ohne Bodenlicht bleiben waagrecht; steile Hänge auch', () => {
    expect(tiltPool(lamp(6), () => 2).tx).toBeUndefined();
    expect(tiltPool(lamp(null), () => 2).tx).toBeUndefined();
    expect(tiltPool(lamp(2), (x) => 2 + (x - 10) * 0.6).tx).toBeUndefined();
  });
});
