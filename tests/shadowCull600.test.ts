// 6.0: Figuren und Kleinteile werfen ihren Schatten nur in die Kaskaden, die ihn zeigen – nie fehlt einer, den der Shader liest.
import { describe, expect, it } from 'vitest';
import { BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, PerspectiveCamera, SphereGeometry, Vector2, type Frustum } from 'three';
import { csmShared } from '../src/render/csm';
import { cascadeSpan, installShadowCull, SHADOW_CULL, shadowReaches } from '../src/render/shadowCull';

const B = [new Vector2(0, 0.12), new Vector2(0.12, 0.4), new Vector2(0.4, 1)], RANGE = 380;

describe('Schatten je Kaskade', () => {
  it('die Abschnitte enthalten den Überblendungsrand des Shaders und lassen keine Tiefe aus', () => {
    const s = { start: 0, end: 0 };
    for (let k = 0; k < 1000; k++) {
      const lin = k / 1000;
      B.forEach((c, i) => {
        const edge = lin < (c.x + c.y) / 2 ? c.x : c.y, margin = 0.25 * edge * edge, lo = c.x - margin / 2, hi = c.y + margin / 2;
        if (lin < lo || (lin >= hi && i < 2)) return;
        cascadeSpan(i, 3, B, RANGE, s);
        expect(lin * RANGE).toBeGreaterThanOrEqual(s.start); expect(lin * RANGE).toBeLessThanOrEqual(s.end);
      });
    }
  });

  it('verwirft nie einen Schatten, der im Abschnitt auf dem Boden liegt', () => {
    // Figur (Kugel 1 m) steht auf 0 bis 9 m Höhe, Licht aus allen Richtungen: jeder Schattenpunkt am Boden liegt in einem Abschnitt, der sie zeichnet
    for (let q = 0; q < 24; q++) for (const el of [0.2, 0.5, 0.9, 1.4]) for (const h of [0, 4, SHADOW_CULL.lift]) {
      const a = q * 0.2618, down = Math.sin(el), along = Math.cos(el) * Math.cos(a);
      for (let d = 1; d < 120; d += 3.7) {
        const reach = (h + 2) / Math.max(0.12, down);
        for (const t of [0, 0.5, 1]) {
          const at = d + reach * t * along; // Tiefe des Schattenpunkts
          if (at < 0) continue;
          for (let i = 0; i < 3; i++) { const s = cascadeSpan(i, 3, B, RANGE, { start: 0, end: 0 }); if (at >= s.start && at <= s.end) expect(shadowReaches(d, 1, along, down, s.start, s.end), `d ${d} h ${h} el ${el}`).toBe(true); }
        }
      }
    }
  });

  it('eine nahe Figur zeichnet nur in die erste Kaskade, ein Haus weiter in alle', () => {
    csmShared.uniforms.CSM_cascades.value = B; csmShared.uniforms.cameraNear.value = 0.1; csmShared.uniforms.shadowFar.value = RANGE;
    const cam = new PerspectiveCamera(60, 16 / 9, 0.1, 4000); cam.position.set(0, 2, 0); cam.lookAt(0, 2, -10); cam.updateMatrixWorld(true);
    const lights = [0, 1, 2].map(() => { const l = new DirectionalLight(); l.position.set(3, 10, 2); l.target.position.set(0, 0, 0); l.updateMatrixWorld(true); l.target.updateMatrixWorld(true); return l; });
    const F = lights.map((l) => (l.shadow as unknown as { _frustum: Frustum })._frustum);
    for (const f of F) for (const p of f.planes) { p.normal.set(0, 1, 0); p.constant = 1e6; } // der Quader der Kaskade enthält alles
    installShadowCull(lights, () => cam); installShadowCull(lights, () => cam); // zweimal einhängen ändert nichts
    const fig = new Mesh(new SphereGeometry(1), new MeshBasicMaterial()), haus = new Mesh(new BoxGeometry(8, 9, 8), new MeshBasicMaterial());
    for (const m of [fig, haus]) { m.position.set(0, 1, -6); m.geometry.computeBoundingSphere(); m.updateMatrixWorld(true); }
    expect(F.map((f) => f.intersectsObject(fig))).toEqual([true, false, false]);
    expect(F.map((f) => f.intersectsObject(haus))).toEqual([true, true, true]);
    fig.position.z = -90; fig.updateMatrixWorld(true);
    expect(F.map((f) => f.intersectsObject(fig))).toEqual([false, true, false]);
    csmShared.uniforms.CSM_cascades.value = [];
  });
});
