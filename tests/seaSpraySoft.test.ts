// 4.9.8a-Wall-Fix: Gischtschleier aus der seitlichen Schiffs-Kamera (~38 m) ohne harte, fleckige Scheiben – große Schleier dünner, Umriss
// ohne Plateau, Rauschen dünnt nur aus. Dasselbe Programm (`sk-seaspray1`), der Orkan-Regen bleibt unberührt.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPRAY_SOFT, sprayThinK } from '../src/world/seaSpray';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', f), 'utf8');

describe('weiche Gischt aus 38 m (4.9.8a-Wall-Fix)', () => {
  it('kleine Schleier unverändert, große dünner (stetig fallend)', () => {
    for (const s of [0.2, 1, 2, SPRAY_SOFT.thin]) expect(sprayThinK(s)).toBe(1);
    // die größte Fahne (1,6 + 2,6) × 1,85 ≈ 7,8 m hat knapp drei Fünftel der Deckkraft
    expect(sprayThinK(7.8)).toBeGreaterThan(0.55);
    expect(sprayThinK(7.8)).toBeLessThan(0.62);
    let last = 1;
    for (let s = SPRAY_SOFT.thin; s <= 12; s += 0.25) {
      const k = sprayThinK(s);
      expect(k).toBeLessThanOrEqual(last);
      last = k;
    }
  });

  it('Umriss ohne Plateau, Rauschen nur als Dichte; gleiches Programm, Regen unberührt', () => {
    const s = src('world/seaSpray.ts');
    expect(s).toMatch(/float body = 1\.0 - smoothstep\(0\.0, 1\.0, r\);/);
    expect(s).toMatch(/body \*= body;/);
    expect(s).toMatch(/mix\(0\.3, 1\.0, smoothstep\(0\.2, 0\.8, n\)\)/);
    expect(s).toMatch(/min\(sp \* 0\.16, 1\.4\)/);
    expect(s).not.toMatch(/smoothstep\(0\.28, 0\.72/);
    expect(s).toMatch(/alpha \*= sprayThinK\(size\)/);
    expect(s).toMatch(/customProgramCacheKey = \(\) => 'sk-seaspray1'/);
    expect(s).not.toMatch(/rain/i);
  });
});
