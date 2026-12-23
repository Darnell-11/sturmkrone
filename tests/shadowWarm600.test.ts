// 6.0: Schattenprogramme – Farbtextur nur zum Ausstanzen, alle Fassungen beim Spielstart, Linien teilen das Programm der einfarbigen Flächen
import { describe, expect, it } from 'vitest';
import { BackSide, BoxGeometry, DoubleSide, Group, LineBasicMaterial, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshDistanceMaterial, PerspectiveCamera, Texture, type Object3D } from 'three';
import { asFlat, installShaderPool, shadowWarmers } from '../src/render/shaderPool';
import { registerCulled, restoreCulledHolders, unregisterCulled, updateCulledHolders } from '../src/render/matrixSkip';

const before = (o: Object3D, d: unknown) => (o.onBeforeShadow as (...a: unknown[]) => void)(null, o, null, null, null, d, null);
const after = (o: Object3D, d: unknown) => (o.onAfterShadow as (...a: unknown[]) => void)({ properties: { get: () => ({}) } }, o, null, null, null, d, null);

describe('Schattenprogramme (6.0)', () => {
  installShaderPool();
  it('Einzelnetze geben ihre Farbtextur nur zum Ausstanzen in den Schatten', () => {
    const m = new Mesh(new BoxGeometry(), new MeshBasicMaterial()), tex = new Texture(), d = new MeshDepthMaterial();
    d.map = tex; d.alphaTest = 0; before(m, d); expect(d.map).toBeNull();
    d.map = tex; d.alphaTest = 0.4; before(m, d); expect(d.map).toBe(tex);
  });
  it('die Werfer verlangen jede Fassung einmal und räumen sich nach der ersten Laternen-Aufnahme selbst weg', async () => {
    let done = 0;
    const root = new Mesh(), g = shadowWarmers(() => { done++; }), sun = new MeshDepthMaterial(), lamp = new MeshDistanceMaterial(), seen = new Set<string>();
    root.add(g);
    for (const d of [sun, lamp]) for (const c of g.children) {
      const v = d.version; before(c, d);
      expect(d.version).toBeGreaterThan(v);
      seen.add(`${d.type} ${d.side} ${!!d.map} ${(c as { isInstancedMesh?: boolean }).isInstancedMesh === true}`);
      after(c, d);
      expect(c.frustumCulled).toBe(false);
      expect(c.userData.skOwn).toBe(true); // sonst nähme ihnen die Schatten-Detailstufe des Renderers den Schatten
      if (d === sun) expect(done).toBe(0);
    }
    expect(seen.size).toBe(8);
    expect([...seen].filter((s) => s.includes(` ${BackSide} `)).length).toBe(4);
    await new Promise((r) => setTimeout(r, 5));
    expect(done).toBe(1); expect(g.parent).toBeNull();
  });
  it('ausgetragene Vorwärm-Figuren bleiben auch weit unter der Kamera sichtbar (sonst nähme die Laterne ihre Schatten nie auf)', () => {
    const h = registerCulled(new Group()), cam = new PerspectiveCamera(50, 1, 0.1, 1000);
    h.position.set(0, -400, 0);
    updateCulledHolders(cam); expect(h.visible).toBe(false);
    restoreCulledHolders(); unregisterCulled(h);
    updateCulledHolders(cam); expect(h.visible).toBe(true);
  });
  it('Linien tragen denselben Mischwert wie Flächen (gleicher Programm-Schlüssel)', () => {
    expect((asFlat(new LineBasicMaterial()) as unknown as { combine: number }).combine).toBe(new MeshBasicMaterial({ side: DoubleSide }).combine);
  });
});
