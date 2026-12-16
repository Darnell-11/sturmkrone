import { describe, expect, it } from 'vitest';
import { gpuVram, ULTRA_MIN_GB, vramAllowsUltra } from '../src/data/gpuVram';
import { detectTier, needsBench, type DeviceInfo } from '../src/render/quality';

// 4.9.8c-1: Grafikstufe nach echtem Grafikspeicher. 8-GB-Karten fahren „Hoch“, nur echte ≥ 12-GB-Karten „Kino Ultra“, Handys „Mobil“.
const base: DeviceInfo = { mobile: false, gpu: '', dpr: 1, memoryGb: 16, cores: 12, webgl2: true };
const angle = (name: string, vendor = 'NVIDIA') => `ANGLE (${vendor}, ${name} (0x00002D04) Direct3D11 vs_5_0 ps_5_0, D3D11)`;
const tier = (gpu: string, p: Partial<DeviceInfo> = {}) => detectTier({ ...base, gpu, ...p }).tier;

describe('Grafikstufe nach Grafikspeicher (4.9.8c-1)', () => {
  const EIGHT_GB = [
    'NVIDIA GeForce RTX 5060',
    'NVIDIA GeForce RTX 5060 Ti',
    'NVIDIA GeForce RTX 5050',
    'NVIDIA GeForce RTX 4060',
    'NVIDIA GeForce RTX 4060 Ti',
    'NVIDIA GeForce RTX 3070',
    'NVIDIA GeForce RTX 3070 Ti',
    'NVIDIA GeForce RTX 3060 Ti',
    'NVIDIA GeForce RTX 2080',
  ];
  const AMD_8GB = ['AMD Radeon RX 7600', 'AMD Radeon RX 9060 XT', 'AMD Radeon RX 6600 XT'];
  const ULTRA = [
    'NVIDIA GeForce RTX 5090',
    'NVIDIA GeForce RTX 5080',
    'NVIDIA GeForce RTX 5070 Ti',
    'NVIDIA GeForce RTX 5070',
    'NVIDIA GeForce RTX 4090',
    'NVIDIA GeForce RTX 4080 SUPER',
    'NVIDIA GeForce RTX 4070 Ti SUPER',
    'NVIDIA GeForce RTX 4070 Ti',
    'NVIDIA GeForce RTX 3090',
  ];
  const AMD_ULTRA = ['AMD Radeon RX 9070 XT', 'AMD Radeon RX 9070', 'AMD Radeon RX 7900 XTX', 'AMD Radeon RX 7900 XT', 'AMD Radeon RX 7900 GRE'];

  it('8-GB-Karten (RTX 5060, 4060, 3070, RX 7600 …) fahren „Hoch“', () => {
    for (const n of EIGHT_GB) {
      expect(gpuVram(angle(n))?.gb, n).toBeLessThan(ULTRA_MIN_GB);
      expect(tier(angle(n)), n).toBe('high');
    }
    for (const n of AMD_8GB) expect(tier(angle(n, 'AMD')), n).toBe('high');
  });

  it('nur echte ≥ 12-GB-Karten (RTX 5070 Ti, 5080, 5090, 4070 Ti, 4080, 4090, RX 9070 XT, 7900 …) fahren „Kino Ultra“', () => {
    for (const n of ULTRA) {
      expect(gpuVram(angle(n))!.gb, n).toBeGreaterThanOrEqual(ULTRA_MIN_GB);
      expect(tier(angle(n)), n).toBe('ultra');
    }
    for (const n of AMD_ULTRA) expect(tier(angle(n, 'AMD')), n).toBe('ultra');
    expect(tier('Apple M3 Max')).toBe('ultra');
  });

  it('die RTX 5060 landet nie wieder auf Ultra (alter Fehler `50[6-9]0`), die RTX 5070 Ti schon', () => {
    const d5060 = detectTier({ ...base, gpu: angle('NVIDIA GeForce RTX 5060') });
    expect(d5060.tier).toBe('high');
    expect(d5060.vramGb).toBe(8);
    expect(d5060.reason).toContain('8 GB');
    const d5070ti = detectTier({ ...base, gpu: angle('NVIDIA GeForce RTX 5070 Ti') });
    expect(d5070ti.tier).toBe('ultra');
    expect(d5070ti.vramGb).toBe(16);
  });

  it('12 GB allein reichen nicht: schwache 12-GB-Karten bleiben auf „Hoch“', () => {
    for (const n of ['NVIDIA GeForce RTX 3060', 'NVIDIA GeForce RTX 4070', 'NVIDIA GeForce RTX 4070 SUPER']) {
      expect(gpuVram(angle(n))!.gb, n).toBe(12);
      expect(tier(angle(n)), n).toBe('high');
    }
    expect(tier(angle('AMD Radeon RX 7700 XT', 'AMD'))).toBe('high');
    expect(tier(angle('AMD Radeon RX 7800 XT', 'AMD'))).toBe('high');
    expect(tier(angle('Intel(R) Arc(TM) B580 Graphics', 'Intel'))).toBe('high');
    expect(vramAllowsUltra({ gb: 16, ultra: false })).toBe(false);
    expect(vramAllowsUltra({ gb: 8, ultra: true })).toBe(false);
  });

  it('Notebook-Chips zählen mit ihrem eigenen, kleineren Speicher', () => {
    expect(gpuVram('NVIDIA GeForce RTX 4060 Laptop GPU')).toEqual({ gb: 8, ultra: false, laptop: true });
    expect(tier(angle('NVIDIA GeForce RTX 4070 Laptop GPU'))).toBe('high');
    expect(tier(angle('NVIDIA GeForce RTX 5070 Ti Laptop GPU'))).toBe('high');
    expect(tier(angle('NVIDIA GeForce RTX 4080 Laptop GPU'))).toBe('high');
    expect(tier(angle('NVIDIA GeForce RTX 4090 Laptop GPU'))).toBe('ultra');
    expect(tier(angle('AMD Radeon RX 7600S', 'AMD'))).toBe('high');
  });

  it('Handys und Tablets bleiben „Mobil“, egal welcher Chip', () => {
    expect(tier('Adreno (TM) 750', { mobile: true })).toBe('mobile');
    expect(tier('Apple GPU', { mobile: true, memoryGb: null })).toBe('mobile');
    expect(tier('Mali-G720 Immortalis', { mobile: true })).toBe('mobile');
    // ein Tablet mit RTX-Namen (Streaming, Emulation) wird trotzdem nicht Ultra
    expect(tier(angle('NVIDIA GeForce RTX 5090'), { mobile: true })).toBe('mobile');
  });

  it('bekannte Karten brauchen keinen Leistungstest, unbekannte schon', () => {
    expect(needsBench({ ...base, gpu: angle('NVIDIA GeForce RTX 5060') })).toBe(false);
    expect(needsBench({ ...base, gpu: angle('AMD Radeon RX 9070 XT', 'AMD') })).toBe(false);
    expect(needsBench({ ...base, gpu: angle('NVIDIA GeForce RTX 5070 Ti') })).toBe(false);
    expect(needsBench({ ...base, gpu: 'ANGLE (NVIDIA, NVIDIA Quadro T1000 Direct3D11)' })).toBe(true);
  });
});
