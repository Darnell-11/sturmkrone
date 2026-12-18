import { describe, expect, it } from 'vitest';
import { apparentDrift, arcLinks, arcPath, arcSpan, fxLevel, hash01, SHIP_FX } from '../src/entities/ship/shipEffects';
import { SHIP_FX_SOUNDS, shipFxSamples, type ShipFxSoundId } from '../src/audio/shipFxSounds';
import { SHIP_EFFECT_IDS, SHIP_EFFECTS } from '../src/data/shipCosmetics';

describe('4.9.8c-6 Schiffs-Effekte: reine Regeln', () => {
  it('Fahrtwind zeigt nach achtern (gegen die Fahrt) und wächst mit dem Tempo bis 17 kn', () => {
    const o = { x: 0, z: 0 };
    for (const h of [0, 0.7, Math.PI / 2, 2.4, -1.3]) {
      for (const kn of [0, 4, 10, 17]) {
        const v = kn / 1.944;
        apparentDrift(h, v, o);
        // Zusatzwind · Fahrtrichtung = −Tempo: die Flammen lehnen genau nach achtern
        expect(o.x * Math.sin(h) + o.z * Math.cos(h)).toBeCloseTo(-v, 6);
        expect(Math.hypot(o.x, o.z)).toBeCloseTo(v, 6);
      }
    }
    apparentDrift(1, Number.NaN, o);
    expect(o.x).toBe(-0); expect(o.z).toBe(-0);
  });

  it('Untergang: echtes Feuer verlischt in douseS, Geisterfeuer und Blitze glühen weiter', () => {
    expect(fxLevel(0, true)).toBe(1);
    expect(fxLevel(SHIP_FX.douseS / 2, true)).toBeCloseTo(0.5, 6);
    expect(fxLevel(SHIP_FX.douseS * 2, true)).toBe(0);
    expect(fxLevel(30, false)).toBe(1);
    for (const id of SHIP_EFFECT_IDS) {
      const d = SHIP_EFFECTS[id];
      expect(d.douse).toBe(id === 'hellfire' || id === 'bloodmoon_abyss' || id === 'royal_embers');
    }
  });

  it('Bogen-Verbindungen: Kette über alle Masten, Bugspriet, Figur; Trophäenhalter zum nächsten Mast', () => {
    const out: number[] = [];
    // 3 Masten, Bugspriet, Figur, Trophäe → Anker 0,1,2 | 3 | 4 | 5
    arcLinks(3, true, true, true, 1, out);
    expect(out).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 5, 1]);
    // ohne Figur
    arcLinks(2, true, false, true, 0, out);
    expect(out).toEqual([0, 1, 1, 2, 3, 0]);
    // ein Mast, keine Trophäe
    arcLinks(1, true, false, false, 0, out);
    expect(out).toEqual([0, 1]);
    // jeder Index liegt im Anker-Bereich
    arcLinks(4, true, true, true, 9, out);
    for (const i of out) expect(i).toBeLessThan(4 + 1 + 1 + 1);
  });

  it('Zickzack-Pfad: Enden fest, Auslenkung begrenzt, wiederholbar', () => {
    const a = new Float32Array((SHIP_FX.arcSegs + 1) * 3), b = new Float32Array(a.length);
    const n = arcPath(0, 30, -10, 0, 34, 12, 77, SHIP_FX.arcSegs, a);
    arcPath(0, 30, -10, 0, 34, 12, 77, SHIP_FX.arcSegs, b);
    expect(n).toBe(SHIP_FX.arcSegs + 1);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(a[0]).toBeCloseTo(0, 5); expect(a[1]).toBeCloseTo(30, 5); expect(a[2]).toBeCloseTo(-10, 5);
    const e = SHIP_FX.arcSegs * 3;
    expect(a[e]).toBeCloseTo(0, 4); expect(a[e + 1]).toBeCloseTo(34, 4); expect(a[e + 2]).toBeCloseTo(12, 4);
    const len = Math.hypot(0, 4, 22);
    for (let i = 0; i <= SHIP_FX.arcSegs; i++) {
      const t = i / SHIP_FX.arcSegs;
      const off = Math.hypot(a[i * 3] - 0, a[i * 3 + 1] - (30 + 4 * t), a[i * 3 + 2] - (-10 + 22 * t));
      expect(Number.isFinite(off)).toBe(true);
      expect(off).toBeLessThanOrEqual(Math.min(1.6, len * 0.075) * Math.SQRT2 + 0.06 * len + 1e-4);
    }
    // senkrechter Bogen (Mast-Topp über Trophäenhalter) ohne NaN
    arcPath(1, 2, 3, 1, 20, 3, 5, SHIP_FX.arcSegs, a);
    for (const v of a) expect(Number.isFinite(v)).toBe(true);
    expect(hash01(3, 4)).toBe(hash01(3, 4));
    expect(hash01(3, 4)).not.toBe(hash01(3, 5));
  });

  it('Takt der Bögen: im Orkan kürzere Pausen, Brennzeiten fest begrenzt', () => {
    for (const r of [0, 0.3, 0.99]) {
      const on = arcSpan(true, r, 0);
      expect(on).toBeGreaterThanOrEqual(SHIP_FX.arcOn[0]);
      expect(on).toBeLessThanOrEqual(SHIP_FX.arcOn[1]);
      expect(arcSpan(false, r, 1)).toBeLessThan(arcSpan(false, r, 0));
      expect(arcSpan(false, r, 1)).toBeLessThanOrEqual(SHIP_FX.arcOffStorm[1]);
    }
  });
});

describe('4.9.8c-6 prozedurale Effekt-Klänge (0 ElevenLabs, keine Dateien)', () => {
  const SR = 24000;
  for (const id of Object.keys(SHIP_FX_SOUNDS) as ShipFxSoundId[]) {
    it(`${id}: Länge, Pegel, keine NaN, wiederholbar${SHIP_FX_SOUNDS[id].loop ? ', nahtlose Schleife' : ''}`, () => {
      const S = SHIP_FX_SOUNDS[id];
      const x = shipFxSamples(id, SR);
      expect(x.length).toBe(Math.round(S.dur * SR));
      let peak = 0, rms = 0;
      for (const v of x) { expect(Number.isFinite(v)).toBe(true); peak = Math.max(peak, Math.abs(v)); rms += v * v; }
      rms = Math.sqrt(rms / x.length);
      expect(peak).toBeLessThanOrEqual(0.91);
      expect(peak).toBeGreaterThan(0.5);
      expect(rms).toBeGreaterThan(0.01);
      const y = shipFxSamples(id, SR);
      expect(y[1234]).toBe(x[1234]);
      if (S.loop) {
        // Sprung an der Naht nicht größer als der übliche Sprung zwischen Nachbarproben
        let mean = 0;
        for (let i = 1; i < x.length; i++) mean += Math.abs(x[i] - x[i - 1]);
        mean /= x.length - 1;
        expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThan(Math.max(0.12, mean * 8));
      }
    });
  }
});
