/** Update 6.0 (C2): die neue Möwe – glattes Netz mit zwei Haltungen, Normalen zeigen nach außen, ein Programm für alle Schwärme. */
import { describe, expect, it } from 'vitest';
import type { MeshBasicMaterial } from 'three';
import { createGulls, gullGeometry } from '../src/world/gull';

const g = gullGeometry(), G = g.getAttribute('aG'), n = G.count;
const box = (name: string) => { const p = g.getAttribute(name), lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, a) => { lo[a] = Math.min(lo[a], v); hi[a] = Math.max(hi[a], v); }); return { lo, hi }; };

describe('Möwe', () => {
  it('hat Vogelmaße: 1,72 m Spannweite, im Sitzen Füße am Ursprung und Flügel an der Flanke', () => {
    const f = box('position'), s = box('aFold');
    expect(f.hi[0]).toBeCloseTo(0.86, 2); expect(f.lo[0]).toBeCloseTo(-0.86, 2); expect(f.hi[2] - f.lo[2]).toBeGreaterThan(0.8); expect(f.hi[2] - f.lo[2]).toBeLessThan(0.9);
    expect(s.lo[1]).toBeGreaterThan(-0.005); expect(s.lo[1]).toBeLessThan(0.01); expect(s.hi[1]).toBeGreaterThan(0.33); expect(s.hi[0]).toBeLessThan(0.11);
    expect(g.index!.count / 3).toBeGreaterThan(3000); expect(g.index!.count / 3).toBeLessThan(6000);
  });
  it.each(['Flug', 'Sitz'] as const)('%s: Normalen von Rumpf, Schnabel und Flügeln zeigen nach außen, nichts ist ungültig', (pose) => {
    const p = g.getAttribute(pose === 'Flug' ? 'position' : 'aFold'), N = g.getAttribute(pose === 'Flug' ? 'normal' : 'aFoldN');
    let tail = 0, tailUp = 0, body = 0, bodyOut = 0, top = 0, topUp = 0, low = 0, lowDown = 0;
    for (let i = 0; i < n; i++) {
      const v = [p.getX(i), p.getY(i), p.getZ(i), N.getX(i), N.getY(i), N.getZ(i)];
      expect(v.every(Number.isFinite)).toBe(true);
      if (G.getX(i) === 2) { tail++; if (v[4] > 0) tailUp++; }
      if (G.getX(i) === 0 && Math.abs(v[0]) > 0.02) { body++; if (v[3] * Math.sign(v[0]) > 0) bodyOut++; }
      if (G.getX(i) === 1 && G.getY(i) > 0.2 && G.getZ(i) > 0.1 && G.getZ(i) < 0.95) {
        const out = pose === 'Flug' ? v[4] : v[3] * Math.sign(v[0]) + v[4] * 0.8;
        if (G.getW(i) > 0.5) { top++; if (out > 0) topUp++; } else { low++; if (out < 0) lowDown++; }
      }
    }
    expect(tailUp).toBe(tail); expect(bodyOut / body).toBeGreaterThan(0.97); expect(topUp / top).toBeGreaterThan(0.95); expect(lowDown / low).toBeGreaterThan(0.95);
  });
  it('alle Schwärme teilen ein Programm, das Titelbild schaltet nur einen Wert', () => {
    const a = createGulls(3).mesh.material as MeshBasicMaterial, b = createGulls(5, false).mesh.material as MeshBasicMaterial;
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    const sh = (m: MeshBasicMaterial) => { const s = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }; m.onBeforeCompile(s as never, null as never); return s; };
    const x = sh(a), y = sh(b);
    expect(x.vertexShader).toBe(y.vertexShader); expect(x.fragmentShader).toBe(y.fragmentShader);
    expect(x.uniforms.uLit.value).toBe(1); expect(y.uniforms.uLit.value).toBe(0);
  });
});
