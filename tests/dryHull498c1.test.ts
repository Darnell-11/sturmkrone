// 4.9.8c-1: Trockener Rumpf im Ozean – Maske immer innerhalb der Außenhaut (0 Lücken außen), das ganze Unterdeck trocken (0 Ozean-Bildpunkte
// innen), Matrix-Packung = echte Inverse, Bilge-Schwappen begrenzt und beruhigt sich.
import { describe, expect, it } from 'vitest';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { readFileSync } from 'node:fs';
import { SHIP_CLASSES } from '../src/data/ships';
import { deckHeightOf } from '../src/entities/ship/bowRig';
import { hullVariantFor, widthWith } from '../src/entities/ship/hullMath';
import { hullGeometry2 } from '../src/entities/ship/shipHull2';
import { rakeAt, sheerAt } from '../src/entities/ship/bowRig';
import type { ShipLook } from '../src/data/ships';
import { HULL_WALL, lowerDeckLayout, lowerHalfAt } from '../src/data/shipSockets';
import { BILGE_FULL, DRY_DECK, DRY_EDGE_ON, DRY_FOOT_K, DRY_GLSL, DRY_INSET, DRY_WAIST_Q, MAX_DRY, SLOSH, bilgeLevelY, dryHalfAt, dryHullSpec, dryInside, dryWaistCode, packDryHull, stepSlosh, toHullSpace, DRY_CASTLE } from '../src/world/dryHull';

describe('4.9.8c-1 trockener Rumpf', () => {
  it('Maske endet für alle 7 Klassen (auch bauchige Galeonen) mindestens eine Wanddicke hinter der echten Außenhaut – 0 Lücken außen', () => {
    let checks = 0, bad = 0, firstBad = '';
    for (const c of SHIP_CLASSES) for (const full of [false, true]) {
      const D = deckHeightOf(c), spec = dryHullSpec(c, D, full), hv = hullVariantFor(c.id, full);
      const geo = hullGeometry2(c, D, { hull: '#806040', stripe: '#202020' } as ShipLook, { widthAt: (t: number) => widthWith(hv, t), sheerAt, rakeAt });
      const p = geo.getAttribute('position').array as Float32Array;
      const A = new Vector3(), B = new Vector3(), C = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3(), S = new Vector3(), mid = new Vector3();
      for (let i = 0; i + 8 < p.length; i += 9) {
        A.set(p[i], p[i + 1], p[i + 2]); B.set(p[i + 3], p[i + 4], p[i + 5]); C.set(p[i + 6], p[i + 7], p[i + 8]);
        n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A));
        if (n.lengthSq() < 1e-10) continue;
        n.normalize();
        // außen = weg von der Rumpfachse (Heckspiegel: nach achtern)
        mid.set(0, D * 0.5, Math.max(-0.7, Math.min(0.7, (A.z + B.z + C.z) / (3 * spec.hl))) * spec.hl);
        S.copy(A).add(B).add(C).multiplyScalar(1 / 3);
        if (n.dot(S.clone().sub(mid)) < 0) n.negate();
        for (const [a, b] of [[1 / 3, 1 / 3], [0.7, 0.15], [0.15, 0.7], [0.15, 0.15]]) {
          S.set(0, 0, 0).addScaledVector(A, a).addScaledVector(B, b).addScaledVector(C, 1 - a - b);
          for (const depth of [-0.05, 0, 0.06, HULL_WALL - 0.001]) {
            checks++;
            const qx = S.x - n.x * depth, qy = S.y - n.y * depth, qz = S.z - n.z * depth;
            if (dryInside(spec, qx, qy, qz)) { bad++; if (!firstBad) firstBad = `${c.id}${full ? '+voll' : ''} (${qx.toFixed(2)}, ${qy.toFixed(2)}, ${qz.toFixed(2)}) Tiefe ${depth}`; }
          }
        }
      }
      geo.dispose();
    }
    expect(checks).toBeGreaterThan(200000);
    expect(firstBad).toBe('');
    expect(bad).toBe(0);
  });

  it('Maske ist kein leerer Rumpf: mittschiffs fast die ganze Breite trocken', () => {
    for (const c of SHIP_CLASSES) {
      const s = dryHullSpec(c, deckHeightOf(c));
      expect(dryHalfAt(s, 0, 1), c.id).toBeGreaterThan(s.hw * 0.9 - DRY_INSET);
      expect(dryInside(s, 0, 1, 0), c.id).toBe(true);
      expect(dryInside(s, 0, s.D + 0.3, 0), c.id).toBe(false);
    }
  });

  it('das ganze Unterdeck (Boden bis Decke, Bordwand bis Bordwand) liegt in der Maske – kein Wasser im Raum, auch bei 0,34 rad Rollen', () => {
    // Unterdeck gibt es nur in Schiffen mit mindestens zwei Decks (Fregatte, Galeone, Linienschiff, Leviathan)
    const multi = SHIP_CLASSES.filter((c) => c.decks >= 2);
    expect(multi.map((c) => c.id)).toEqual(['fregatte', 'galeone', 'linienschiff', 'leviathan']);
    for (const c of multi) {
      const D = deckHeightOf(c), s = dryHullSpec(c, D), lo = lowerDeckLayout(c, 0, c.L * 0.1);
      let miss = 0, n = 0;
      for (let i = 0; i <= 40; i++) {
        const lz = lo.z0 + (i / 40) * (lo.z1 - lo.z0), half = lowerHalfAt(lo, lz);
        for (let ly = D + lo.drop; ly <= D + lo.ceil; ly += 0.1) for (let k = -10; k <= 10; k++) {
          n++;
          if (!dryInside(s, (k / 10) * half, ly, lz)) miss++;
        }
      }
      expect(n, c.id).toBeGreaterThan(1000);
      expect(miss, c.id).toBe(0);
    }
  });

  it('Packung = echte Inverse der Rumpfmatrix (Maße in der vierten Zeile), auch stark gekrängt', () => {
    const M = new Matrix4().compose(new Vector3(812.5, -1.4, -2203.25), new Quaternion().setFromEuler(new Euler(0.18, 2.4, -0.36, 'YXZ')), new Vector3(1, 1, 1));
    const inv = M.clone().invert();
    const c = SHIP_CLASSES.find((k) => k.id === 'fregatte')!, s = dryHullSpec(c, deckHeightOf(c));
    const pm = new Float32Array(16), ps = [0, 0, 0, 0];
    packDryHull(M.elements, s, pm, ps);
    expect([pm[3], pm[7], pm[11], pm[15]]).toEqual([s.hl, s.hw, Math.fround(s.D), Math.fround(s.hk)].map((v) => Math.fround(v)));
    expect(ps).toEqual([s.e, s.p, s.s, dryWaistCode(s)]);
    expect(ps[3]).toBe(1 + 0 * 2048 + 2 * DRY_WAIST_Q);
    const o = { x: 0, y: 0, z: 0 };
    for (const [x, y, z] of [[812, 0, -2200], [830, 2, -2190], [790, -3, -2215]]) {
      const ref = new Vector3(x, y, z).applyMatrix4(inv);
      // wie der Shader: Zeilen der Packung · Punkt + Verschiebung
      const lx = pm[0] * x + pm[4] * y + pm[8] * z + pm[12], ly = pm[1] * x + pm[5] * y + pm[9] * z + pm[13], lz = pm[2] * x + pm[6] * y + pm[10] * z + pm[14];
      expect(lx).toBeCloseTo(ref.x, 2); expect(ly).toBeCloseTo(ref.y, 2); expect(lz).toBeCloseTo(ref.z, 2);
      toHullSpace(M.elements, x, y, z, o);
      expect(o.x).toBeCloseTo(ref.x, 9); expect(o.y).toBeCloseTo(ref.y, 9); expect(o.z).toBeCloseTo(ref.z, 9);
    }
  });

  it('Shader-Text: feste Schleife über MAX_DRY ≥ 4, gleiche Konstanten wie der CPU-Zwilling; Ozean-Schlüssel sk-ocean34', () => {
    expect(MAX_DRY).toBeGreaterThanOrEqual(4);
    expect(DRY_GLSL).toContain(`uniform mat4 uDry[${MAX_DRY}]`);
    expect(DRY_GLSL).toContain(`float edge = ${DRY_INSET};`);
    expect(DRY_GLSL).toContain('if (abs(l.x) < k * wd - edge) return true;');
    expect(DRY_GLSL).toContain('if (l.y > top) continue;');
    // 4.9.8c-5: unter den Kastellen der Blender-Rümpfe bis knapp unter das Kastelldeck (DRY_CASTLE), sonst bis zum Schandeckel
    expect(DRY_GLSL).toContain(`D - ${DRY_DECK} : D + (gm ? max(rise, tz <= oa ? ${DRY_CASTLE.aft} : ${DRY_CASTLE.fore}) : rise)`);
    const o = readFileSync('src/world/ocean.ts', 'utf8');
    // 4.9.8c-2: Schwerpunkt-Lage (Kantenglättung) und mit der Kamera im Rumpf der ganze Pixel-Fußabdruck
    expect(o).toContain('centroid varying vec3 vSkWc;');
    expect(o).toContain('if (skDry(vSkWc)) discard;');
    expect(o).toContain('skDryFoot(vSkWc, skDx, skDy)');
    // Kamera auf Wasserhöhe: Dreiecke in Kanten-Sicht (Ebene < DRY_EDGE_ON an der Kamera vorbei) nur bei Kamera im Rumpf verworfen
    expect(o).toMatch(/if \(uDryNear > 0\.5\) \{ vec3 skNe = cross\(skDx, skDy\); if \(abs\(dot\(skNe, cameraPosition - vSkW\)\) < \$\{DRY_EDGE_ON\.toFixed\(3\)\} \* length\(skNe\)\) discard; \}/);
    expect(DRY_EDGE_ON).toBeGreaterThan(0.02); expect(DRY_EDGE_ON).toBeLessThanOrEqual(0.08);
    expect(DRY_GLSL.match(/bool skDry\(vec3 w\)/g)?.length).toBe(1);
    expect(DRY_GLSL.match(/bool skDryFoot\(vec3 w, vec3 dx, vec3 dy\)/g)?.length).toBe(1);
    expect(DRY_GLSL).toContain(`* ${DRY_FOOT_K.grow} + ${DRY_FOOT_K.pad};`);
    expect(o).toMatch(/sk-ocean34-\$\{wakeN\}/);
    expect(o).not.toMatch(/sk-ocean33/);
  });

  it('offenes Hauptdeck: Maske endet an der flachen Deck-Oberfläche (überkommendes Wasser bleibt sichtbar), unter den Kastellen am Schandeckel', () => {
    // Deckmaße der Fregatte aus dem Bau (quarter.z1, fore.z0)
    const c = SHIP_CLASSES.find((k) => k.id === 'fregatte')!, D = deckHeightOf(c), hl = c.L / 2;
    const s = dryHullSpec(c, D, false, { z0: -9.88, z1: 8.74 });
    expect(s.oa).toBeLessThanOrEqual(-9.88 / hl + 1e-9); expect(s.ob).toBeGreaterThanOrEqual(8.74 / hl - 1e-9);
    expect(s.oa).toBeGreaterThan(-9.88 / hl - 1.5 / DRY_WAIST_Q); expect(s.ob).toBeLessThan(8.74 / hl + 1.5 / DRY_WAIST_Q);
    for (const lz of [-9, -4, 0, 4, 8]) {
      expect(dryInside(s, 0, D - DRY_DECK - 0.02, lz), 'unter dem Deck ' + lz).toBe(true);
      expect(dryInside(s, 0, D - DRY_DECK + 0.01, lz), 'auf dem Deck ' + lz).toBe(false);
    }
    // Kajüte (Achterkastell): bis zum Schandeckel trocken wie bisher (Deckssprung am Heck > 0)
    expect(dryInside(s, 0, D + 0.1, -14)).toBe(true);
    // Feldwert = Shader-Entschlüsselung
    const code = dryWaistCode(s), wv = code - 1, qa = Math.floor(wv / 2048), qb = wv - qa * 2048;
    expect(qa / DRY_WAIST_Q - 1).toBeCloseTo(s.oa, 9); expect(qb / DRY_WAIST_Q - 1).toBeCloseTo(s.ob, 9);
    expect(Math.fround(code)).toBe(code);
    // ohne Angabe: ganze Länge offen
    const all = dryHullSpec(c, D);
    expect([all.oa, all.ob]).toEqual([-1, 1]);
  });

  it('Bilge-Wasser: eigenes Laternenlicht statt Tageshimmel, Brunnen-Kaustik fast aus; Brunnen unverändert (Kaustik 1), derselbe Shader', () => {
    const fx = readFileSync('src/render/fxShaderParts.ts', 'utf8'), fo = readFileSync('src/world/fountain.ts', 'utf8');
    expect(fx).toContain('uniform float uCaust;');
    expect(fx).toContain('smoothstep(0.35, 0.95, c1) * uCaust;');
    expect(fo).toContain('uCaust: { value: look.caust ?? 1 }');
    expect(fo).not.toMatch(/(MARBLE|LION)_POOL: PoolLook = \{[^}]*caust/);
    const caust = Number(/BILGE_POOL: PoolLook = \{[^}]*caust: ([\d.]+)/.exec(fo)?.[1]);
    expect(caust).toBeGreaterThan(0); expect(caust).toBeLessThan(0.3);
    expect(fo).toMatch(/m\.uniforms\.uDay = \{ value: BILGE_LIGHT\.day \}/);
    expect(fo).toMatch(/m\.uniforms\.uSkyRef = \{ value: BILGE_LIGHT\.reflect\.clone\(\) \}/);
    expect(fo).toContain('return nofogMaterial(NOFOG_PART.pool,');
  });

  it('Bilge: Stand 0 … 100 % zwischen Boden und Decke, Schwappen folgt der Krängung gedämpft und bleibt begrenzt', () => {
    expect(bilgeLevelY(-2.25, -0.12, 0)).toBeCloseTo(-2.23, 6);
    expect(bilgeLevelY(-2.25, -0.12, 1)).toBeCloseTo(-2.23 + BILGE_FULL, 6);
    expect(bilgeLevelY(-2.25, -0.12, 0.45)).toBeLessThan(bilgeLevelY(-2.25, -0.12, 0.85));
    const st = { ar: 0, vr: 0, ap: 0, vp: 0 };
    let peak = 0;
    for (let i = 0; i < 60 * 20; i++) { stepSlosh(st, 0.32, -0.1, 1 / 60); peak = Math.max(peak, Math.abs(st.ar)); }
    expect(st.ar).toBeCloseTo(-0.32, 2);
    expect(st.ap).toBeCloseTo(0.1, 2);
    // Überschwingen wie Wasser, aber nie über die doppelte Neigung
    expect(peak).toBeGreaterThan(0.32);
    expect(peak).toBeLessThan(0.64);
    stepSlosh(st, 9, 9, 1 / 60);
    for (let i = 0; i < 600; i++) stepSlosh(st, 9, 9, 1 / 60);
    expect(Math.abs(st.ar)).toBeLessThanOrEqual(SLOSH.max * 2);
  });
});
