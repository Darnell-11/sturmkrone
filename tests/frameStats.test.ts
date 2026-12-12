import { describe, expect, it } from 'vitest';
import { FrameWindow } from '../src/render/frameStats';
import { AutoQuality } from '../src/render/quality';
import { DynamicResolution } from '../src/render/dynamicResolution';

describe('Robuste Bildraten-Messung', () => {
  it('ein Mittelwert würde einbrechen, die gekürzte Messung nicht', () => {
    const w = new FrameWindow();
    for (let i = 0; i < 150; i++) w.push(i % 50 === 0 ? 0.18 : 1 / 60);
    // 3 Ruckler von 150 Bildern: roher Mittelwert ≈ 50 fps, gekürzt (4 % = 6 Bilder) wieder 60 fps
    const raw = w.frames / w.acc;
    expect(raw).toBeLessThan(54);
    expect(w.fps()).toBeGreaterThan(59);
  });

  it('anhaltend langsames Zeichnen bleibt sichtbar', () => {
    const w = new FrameWindow();
    for (let i = 0; i < 100; i++) w.push(1 / 30);
    expect(w.fps()).toBeLessThan(31);
  });

  it('Ruckleranteil', () => {
    const w = new FrameWindow();
    for (let i = 0; i < 100; i++) w.push(i < 10 ? 0.12 : 1 / 60);
    expect(w.hitchShare()).toBeCloseTo(0.1, 1);
  });
});

describe('Automatische Grafikstufe', () => {
  it('senkt nicht voreilig: erst nach drei langsamen Fenstern von 8 s, nicht in den ersten 12 Sekunden (4.94A)', () => {
    const a = new AutoQuality();
    // 1) erste 12 s langsam: ignoriert (Schonfrist nach Start und Stufenwechsel)
    let lowered = false;
    for (let t = 0; t < 12; t += 1 / 25) lowered ||= a.sample(1 / 25);
    expect(lowered).toBe(false);
    // 2) zwei langsame Fenster (16 s), dann flüssig: nichts
    for (let t = 0; t < 16.5; t += 1 / 25) lowered ||= a.sample(1 / 25);
    for (let t = 0; t < 30; t += 1 / 60) lowered ||= a.sample(1 / 60);
    expect(lowered).toBe(false);
    // 3) drei langsame Fenster in Folge: senken
    for (let t = 0; t < 26; t += 1 / 25) lowered ||= a.sample(1 / 25);
    expect(lowered).toBe(true);
    expect(AutoQuality.BAD_WINDOWS).toBe(3);
    expect(AutoQuality.WINDOW_S).toBeGreaterThanOrEqual(8);
  });

  it('Ruckler allein senken die Stufe nicht', () => {
    const a = new AutoQuality();
    let lowered = false;
    for (let i = 0; i < 60 * 60; i++) lowered ||= a.sample(i % 30 === 0 ? 0.12 : 1 / 60);
    expect(lowered).toBe(false);
  });
});

describe('Dynamische Auflösung', () => {
  it('ein Ruckler ändert die Auflösung nicht', () => {
    const d = new DynamicResolution();
    d.reset(1.5);
    let changed = false;
    for (let i = 0; i < 60 * 40; i++) changed ||= d.sample(i % 45 === 0 ? 0.15 : 1 / 60);
    expect(changed).toBe(false);
    expect(d.scale).toBe(1);
  });

  it('anhaltend zu langsam: senkt in Schritten', () => {
    const d = new DynamicResolution();
    d.reset(1.5);
    let changed = false;
    for (let i = 0; i < 40 * 40; i++) changed ||= d.sample(1 / 40);
    expect(changed).toBe(true);
    expect(d.scale).toBeLessThan(1);
  });
});

describe('4.9.8a-Hotfix: Untergrenze der dynamischen Auflösung relativ zur Stufe', () => {
  it('auf Pixelverhältnis 1,25 (WQHD, 125 %) nie unter 85 % der Kantenlänge, bei 1,0 nie unter 0,85, bei 0,8 nie unter 0,75', () => {
    for (const [base, floor] of [[1.25, 0.85], [2, 0.85], [1, 0.85], [0.8, 0.75 / 0.8]] as const) {
      const d = new DynamicResolution();
      d.reset(base);
      // kleinster erlaubter Faktor (privat) und ein langer Lauf mit 20 fps: der Faktor bleibt darüber
      expect((d as unknown as { min: number }).min).toBeCloseTo(floor, 9);
      for (let i = 0; i < 60 * 400; i++) d.sample(1 / 20);
      expect(d.scale).toBeGreaterThanOrEqual(floor - 1e-9);
    }
    expect(DynamicResolution.REL_FLOOR).toBe(0.85);
  });
});
