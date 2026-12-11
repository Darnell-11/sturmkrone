import { describe, expect, it } from 'vitest';
import { IcosahedronGeometry } from 'three';
import { clusterLod } from '../src/world/anker/meshLod';

describe('4.9.6e-Fix2 · Fern-Stufe durch Eckpunkt-Bündelung', () => {
  it('vereinfacht einen runden Körper stark, behält Spuren, Hülle und Einheitsnormalen', () => {
    const src = new IcosahedronGeometry(1.5, 20);
    src.computeBoundingBox();
    const lo = clusterLod(src, 10);
    const triSrc = src.attributes.position.count / 3, triLo = lo.index!.count / 3;
    expect(triLo).toBeGreaterThan(50);
    expect(triLo).toBeLessThan(triSrc * 0.25);
    expect(Object.keys(lo.attributes).sort()).toEqual(Object.keys(src.attributes).sort());
    // Hülle bleibt fast gleich groß (die Silhouette aus der Ferne ändert sich nicht)
    expect(lo.boundingSphere!.radius).toBeGreaterThan(src.boundingBox!.max.x * 0.9);
    expect(lo.boundingSphere!.radius).toBeLessThan(src.boundingBox!.max.x * 1.1);
    const n = lo.attributes.normal;
    for (let i = 0; i < n.count; i++) expect(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1)).toBeLessThan(1e-4);
    const ix = lo.index!;
    for (let i = 0; i < ix.count; i++) expect(ix.getX(i)).toBeLessThan(lo.attributes.position.count);
  });
});
