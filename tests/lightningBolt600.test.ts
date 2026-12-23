import { describe, expect, it } from 'vitest';
import { lightningBolt } from '../src/world/lightningBolt';

const folge = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

describe('Blitz des Startbildschirms (6.0)', () => {
  it('reicht von den Wolken bis aufs Meer, bleibt am Einschlag und hat nur gültige Punkte', () => {
    for (let k = 1; k <= 20; k++) {
      const B = lightningBolt({ x: 10, z: -5 }, 210, 95, { top: 300, width: 0.0024, rnd: folge(k * 911) }), P = B.positions;
      let top = 0, low = 1e9, weit = 0;
      for (let i = 0; i < P.length; i += 3) { expect(Number.isFinite(P[i] + P[i + 1] + P[i + 2])).toBe(true); top = Math.max(top, P[i + 1]); low = Math.min(low, P[i + 1]); weit = Math.max(weit, Math.hypot(P[i] - 210, P[i + 2] - 95)); }
      expect(top).toBeGreaterThan(295); expect(low).toBe(0); expect(weit, 'kein Ast quer durchs Bild').toBeLessThan(260);
      expect(Math.max(...B.index)).toBeLessThan(P.length / 3);
      expect(B.index.length / 3, 'fein gebrochen, mit Ästen').toBeGreaterThan(600); expect(B.index.length / 3).toBeLessThan(2400);
    }
  });

  it('ist aus jeder Entfernung gleich fein: höchstens 3 Bildpunkte halbe Breite bei 1080 Zeilen, unten schmaler als oben', () => {
    for (const d of [170, 270, 2500]) {
      const P = lightningBolt({ x: 0, z: 0 }, 0, d, { top: 300, width: 0.0024, rnd: folge(77) }).positions, px = 1080 / (2 * Math.tan((55 / 2) * (Math.PI / 180)));
      const half = (i: number) => (Math.hypot(P[i * 6] - P[i * 6 + 3], P[i * 6 + 1] - P[i * 6 + 4], P[i * 6 + 2] - P[i * 6 + 5]) / 2 / d) * px;
      for (let i = 0; i < 129; i++) expect(half(i)).toBeLessThan(3);
      expect(half(5)).toBeGreaterThan(1.5); expect(half(120)).toBeLessThan(half(5));
    }
  });

  it('läuft am Horizont oben spitz aus (tritt aus den Wolken)', () => {
    const P = lightningBolt({ x: 0, z: 0 }, 0, 2400, { top: 640, width: 0.0016, fade: true, rnd: folge(5) }).positions;
    const half = (i: number) => Math.hypot(P[i * 6] - P[i * 6 + 3], P[i * 6 + 1] - P[i * 6 + 4]);
    expect(half(0)).toBeLessThan(half(40) * 0.2);
  });
});
