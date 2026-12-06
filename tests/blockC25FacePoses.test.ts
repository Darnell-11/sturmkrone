// Block C2.5: Mund-Maße der Gesichts-Leinwand, Tiefen-Kanal nur für den Vollbart, Haltungen (Zweihand-Wache, Kampfposen, Kontrapost),
// Bart-Leinwand am echten Mund. Topologie der Grundfiguren und die obere Bart-Reihe b0–b3 prüft weiter `blockC2EditorFaceBeards.test.ts`.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HERO_FACE, defaultPaint } from '../src/data/heroFaceData';
import { COMBAT_STANCE, FENCE_POSE, FIGURE_POSE, HOLD_POSE, type CombatStanceId } from '../src/data/characterRig';
import { drawFaceCanvas, type FaceCanvasSpec } from '../src/entities/character/faceCanvas';

/** Farbkanal B (0 … 1) aller Ecken einer unkomprimierten glb */
function blueOf(file: string): number[] {
  const b = readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(20 + jl + 8);
  const p = j.meshes[0].primitives[0], a = j.accessors[p.attributes.COLOR_0], bv = j.bufferViews[a.bufferView];
  expect(a.componentType).toBe(5123);
  const stride = bv.byteStride ?? 8, o0 = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0), out: number[] = [];
  for (let i = 0; i < a.count; i++) out.push(bin.readUInt16LE(o0 + i * stride + 4) / 65535);
  return out;
}

describe('Block C2.5: Mund-Maße', () => {
  for (const g of ['male', 'female'] as const) {
    it(`${g}: Lippenspalt zwischen Ober- und Unterkante, gemalte Mundwinkel außerhalb der Lippen-Halbbreite`, () => {
      const m = HERO_FACE[g].mouth;
      expect(m.lo).toBeLessThan(m.seam);
      expect(m.seam).toBeLessThan(m.up);
      expect(m.cx).toBeGreaterThan(m.half);
      expect(m.cx).toBeLessThan(m.half * 1.8);
      expect(Math.abs(m.cy - m.y)).toBeLessThan(0.002);
      expect(m.up - m.lo).toBeGreaterThan(0.012);
      expect(m.up - m.lo).toBeLessThan(0.024);
    });
  }
  it('der Gesichts-Shader bekommt Spalt, Mundwinkel, Ober- und Unterkante', () => {
    expect(readFileSync('src/entities/character/heroFace.ts', 'utf8')).toMatch(/mouth\.value\.set\(f\.mouth\.seam, f\.mouth\.cx, f\.mouth\.up, f\.mouth\.lo\)/);
  });
});

describe('Block C2.5: Bärte', () => {
  const dir = 'public/assets/characters/hero495/wear/';
  it('Tiefen-Kanal (Eckfarbe Blau) nur im Vollbart; die übrigen Bart-Netze bleiben bei 0', () => {
    const files = readdirSync(dir).filter((f) => /^beard_.*\.glb$/.test(f));
    expect(files).toContain('beard_vollbart_male.glb');
    for (const f of files) {
      const b = blueOf(dir + f);
      if (f === 'beard_vollbart_male.glb') expect(Math.min(...b), f).toBeGreaterThan(0.99);
      else expect(Math.max(...b), f).toBe(0);
    }
    expect(readFileSync('tools/blender/hero495/beards495.py', 'utf8')).toMatch(/DEPTH_VAR = \{'vollbart': 1\.0\}/);
  });
  it('Bart-Shader: ohne Tiefen-Kanal (B = 0) bleibt die Rechnung wie vorher', () => {
    const src = readFileSync('src/entities/character/heroKit.ts', 'utf8');
    expect(src).toMatch(/float bDv = vColor\.b;/);
    expect(src).toMatch(/bSh \*= mix\( 1\.0, .*, bDv \);/);
    expect(src).toMatch(/smoothstep\( mix\( 0\.3, 0\.46, vColor\.b \), mix\( 0\.72, 0\.95, vColor\.b \)/);
  });
  it('Leinwand-Bärte b4/b5: Schnurrbart und Kinnbart lassen die Oberlippe frei', () => {
    const fills = (beard: string) => {
      const pts: [number, number][] = [];
      const ctx = new Proxy({} as Record<string, unknown>, {
        get(t, k: string) {
          if (k in t) return t[k];
          if (k === 'moveTo' || k === 'lineTo') return (x: number, y: number) => { pts.push([x, y]); };
          if (k === 'quadraticCurveTo') return (_a: number, _b: number, x: number, y: number) => { pts.push([x, y]); };
          if (k === 'bezierCurveTo') return (_a: number, _b: number, _c: number, _d: number, x: number, y: number) => { pts.push([x, y]); };
          if (k === 'createRadialGradient' || k === 'createLinearGradient' || k === 'createPattern') return () => ({ addColorStop() {} });
          if (k === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
          return () => undefined;
        },
        set(t, k: string, v) { t[k] = v; return true; },
      });
      const spec: FaceCanvasSpec = { sex: 'male', skin: '#d8a585', brow: [0.1, 0.07, 0.05], expr: 0, beard, paint: defaultPaint('male') };
      drawFaceCanvas(ctx as unknown as CanvasRenderingContext2D, 512, spec);
      return pts.length;
    };
    // beide Leinwand-Bärte zeichnen mehr Pfade als das glatte Gesicht (Strähnen und Lippen-Linse)
    expect(fills('schnurrbart')).toBeGreaterThan(fills(''));
    expect(fills('kinnbart')).toBeGreaterThan(fills(''));
    const src = readFileSync('src/entities/character/faceCanvas.ts', 'utf8');
    expect(src).toMatch(/lipU/);
    expect(src).toMatch(/lipL/);
  });
});

describe('Block C2.5: Haltungen', () => {
  const fin = (v: unknown): void => {
    if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    else if (Array.isArray(v)) v.forEach(fin);
    else if (v && typeof v === 'object') Object.values(v).forEach(fin);
  };
  it('Zweihand-Wache: rechte Hand vor der Körpermitte (beide Arme vor Brust und Bauch), Klinge nach vorn/oben', () => {
    for (const w of ['w_grossschwert', 'w_langschwert'] as const) {
      for (const k of ['fight', 'rest'] as const) {
        const g = HOLD_POSE.guard[w][k];
        expect(g.fwd, `${w}.${k}`).toBeGreaterThanOrEqual(0.8);
        expect(Math.abs(g.side), `${w}.${k}`).toBeLessThan(0.15);
        expect(Math.hypot(...g.blade)).toBeGreaterThan(0.9);
        expect(g.blade[2], `${w}.${k}: Klinge zeigt nach vorn`).toBeGreaterThan(0.45);
      }
    }
    fin(HOLD_POSE.guard);
  });
  it('Kampfposen je Waffenart: endliche Werte, maßvolles Kauern und Drehen, Wirkhand ohne Waffe', () => {
    const ids: CombatStanceId[] = ['doppel', 'faust', 'grossstab', 'fokus', 'buch', 'saebel'];
    for (const id of ids) {
      const s = COMBAT_STANCE[id];
      fin(s);
      expect(Math.abs(s.crouch), id).toBeLessThanOrEqual(0.15);
      expect(Math.abs(s.lean), id).toBeLessThanOrEqual(0.2);
      expect(Math.abs(s.twist), id).toBeLessThanOrEqual(0.3);
      expect(Math.abs(s.chin), id).toBeLessThanOrEqual(0.1);
      for (const arm of [s.l, s.r]) if (arm) { expect(arm.down).toBeGreaterThanOrEqual(-0.1); expect(Math.hypot(arm.down, arm.fwd, arm.out)).toBeLessThanOrEqual(1.05); }
      // die Wirkhand (offene Hand) zeigt die Handfläche: ohne Handflächen-Richtung bliebe sie in der Clip-Faust
      if (s.free) expect(s[s.free]?.palm, `${id}: Wirkhand`).toBeDefined();
    }
    fin(FENCE_POSE);
  });
  it('Kontrapost: kleine Zusatz-Drehungen (unter 0,1 rad), beide Figuren mit offener Brust und Schultern zurück', () => {
    for (const g of ['male', 'female'] as const) {
      const p = FIGURE_POSE[g];
      fin(p);
      for (const k of ['chestOpen', 'shoulderBack', 'torsoYaw', 'contra'] as const) { expect(p[k], `${g}.${k}`).toBeGreaterThan(0); expect(p[k], `${g}.${k}`).toBeLessThan(0.1); }
    }
    expect(FIGURE_POSE.female.contra).toBeGreaterThan(FIGURE_POSE.male.contra);
  });
});
