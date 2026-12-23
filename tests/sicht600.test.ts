/** Update 6.0, Sichtprüfung: was im Bild gestört hat, bleibt behoben (Formeln werden aus dem echten Shader-Text gerechnet) */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ORKAN_SKY } from '../src/data/world';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pick = (s: string, re: RegExp) => { const m = re.exec(s); expect(m, String(re)).not.toBeNull(); return m![1]; };
const js = (glsl: string) => glsl.replace(/\b(\d+)\.(?=\D|$)/g, '$1');
const lib = 'const { exp, max, min, pow, abs, sqrt } = Math, clamp = (v, a, b) => min(b, max(a, v)), smoothstep = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;';

describe('6.0 · Sichtprüfung', () => {
  it('Regenfäden sind nie schmaler als zwei Bildpunkte; breiter gezeichnete Fäden verlieren Deckkraft, aber nie Wasser', () => {
    const s = src('render/fxShaderParts.ts');
    const w = pick(s, /float w = (max\(w0, .*?)\);\n/) + ')', a = pick(s, /vNear = smoothstep\(uFade\.x, uFade\.y, camD\) \* edge \* (pow\(.*?\));\n/);
    const run = new Function('w0', 'camD', 'uPxH', 'P', `${lib} const w = ${js(w).replace(/projectionMatrix\[1\]\[1\]/g, 'P')}; return [w, ${js(a)}];`) as (w0: number, d: number, px: number, P: number) => number[];
    const P = 1 / Math.tan((55 / 2) * Math.PI / 180);
    for (const H of [720, 1080, 2160]) for (const d of [2, 8, 20, 45, 80]) {
      const w0 = 0.012 * (1 + d * 0.045), [b, k] = run(w0, d, 2 / H, P), px = (b * P * H) / 2 / d;
      expect(px, `${H} Zeilen, ${d} m`).toBeGreaterThanOrEqual(1.99);
      expect(b).toBeGreaterThanOrEqual(w0);
      // Fläche mal Deckkraft: nie weniger Regen im Bild als vor der Mindestbreite
      expect(b * k, `Wasser im Bild ${H}/${d}`).toBeGreaterThanOrEqual(w0 * 0.999);
    }
    expect(src('world/weather.ts')).toMatch(/uPxH\.value = 2 \/ Math\.max\(64,/);
  });

  it('echter Nebel lässt die ersten 25 m klar und schluckt die Ferne; klare Luft bleibt unverändert', () => {
    const f = pick(src('render/atmosphere.ts'), /skFogZ -= (24\.0 \* skShape \* \( 1\.0 - exp\( - skFogZ \/ 24\.0 \) \));/);
    const z = new Function('skFogZ', 'skShape', `${lib} return skFogZ - ${js(f)};`) as (d: number, s: number) => number;
    expect(z(300, 0)).toBe(300);
    expect(z(10, 1) / 10).toBeLessThan(0.25);
    expect(z(25, 1) / 25).toBeLessThan(0.45);
    expect(z(120, 1) / 120).toBeGreaterThan(0.75);
    for (let d = 1; d < 200; d++) expect(z(d, 1)).toBeGreaterThan(z(d - 1, 1));
  });

  it('Rauch vor der Linse blendet aus: kein grauer Schleier über dem Landkampf', () => {
    const f = pick(src('render/fxShaderParts.ts'), /vAlpha = iB\.z \* fade \* (smoothstep\(0\.8, 3\.2, skLens\) \* .*?);\n/);
    const k = new Function('skLens', 'size', `${lib} return ${js(f)};`) as (d: number, s: number) => number;
    for (const size of [1, 4, 9]) { expect(k(0.35 * size, size)).toBe(0); expect(k(1.2 * size + 3.3, size)).toBe(1); }
  });

  it('das Meer im Orkan bleibt dunkel, bekommt aber Restlicht auf den Wellenrücken', () => {
    const l = ORKAN_SKY.seaLit; expect(Math.max(...l)).toBeLessThan(0.1); expect(Math.min(...l)).toBeGreaterThan(0.01); expect(l[2]).toBeGreaterThan(l[0]);
  });
});
