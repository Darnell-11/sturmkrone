// Update 6.0 (2.2): Tiere der Inseln – Krabbe und Meeresschildkröte aus der Werkstatt, Papageien und Krähen auf dem Möwen-Netz, Falter mit echten Flügeln
import { readFileSync, statSync } from 'node:fs';
import { Color, InstancedMesh, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { FAUNA, gaitWeight } from '../src/world/fauna600';
import { IslandFauna } from '../src/world/fauna';
import { LAND_BIRD, createLandBirds, gullGeometry, landBirdGeometry } from '../src/world/gull';
import type { IslandDef } from '../src/data/regions';

const insel = (id: string, kind = 'quiet') => ({ id, kind }) as unknown as IslandDef, baum = [{ x: 10, y: 2, z: 5 }, { x: -12, y: 2, z: 3 }, { x: 4, y: 2, z: -14 }];

describe('Inseltiere', () => {
  it('keine Klötzchen mehr: Krabbe und Schildkröte kommen als gebackene Modelle mit drei Stufen', () => {
    const src = readFileSync('src/world/fauna.ts', 'utf8');
    expect(src).not.toMatch(/SphereGeometry|BoxGeometry/);
    const kit = JSON.parse(readFileSync('public/assets/world/fauna600/fauna.json', 'utf8')).animals;
    for (const [t, min] of [['krabbe', 5000], ['schildkroete', 6000]] as const) {
      expect(kit[t].tris).toHaveLength(3); expect(kit[t].tris[0]).toBeGreaterThan(min); expect(kit[t].tris[2]).toBeLessThan(600);
      const kb = ['.glb', '_c.webp', '_n.webp', '_orm.webp'].reduce((s, f) => s + statSync(`public/assets/world/fauna600/${t}${f}`).size, 0) / 1024;
      expect(kb, t).toBeLessThan(450);
    }
  });

  it('Bewegungsarten: Schildkröte rührt nur die Flossen, Krabbe nur die Laufbeine', () => {
    expect(FAUNA.schildkroete.gait).toBe(2); expect(FAUNA.krabbe.gait).toBe(3);
    const w = (g: number, x: number, z: number) => -gaitWeight(g, x, z) - g;
    expect(w(2, 0.2, 0)).toBeLessThan(0.01); expect(w(2, 0.59, 0)).toBeGreaterThan(0.9);
    expect(w(3, 0.15, 0)).toBeLessThan(0.01); expect(w(3, 0.48, -0.1)).toBeGreaterThan(0.9); expect(w(3, 0.26, 0.3), 'Schere').toBeLessThan(0.01);
  });

  it('Landvögel: gleiches Netz und Programm wie die Möwe, eigene Gestalt', () => {
    const m = gullGeometry(), key = (x: InstancedMesh) => (x.material as { customProgramCacheKey(): string }).customProgramCacheKey();
    for (const k of ['papagei', 'kraehe'] as const) {
      const g = landBirdGeometry(k), P = g.getAttribute('position');
      expect(P.count).toBe(m.getAttribute('position').count);
      for (let i = 0; i < P.count; i++) for (const v of [P.getX(i), P.getY(i), P.getZ(i)]) expect(Number.isFinite(v)).toBe(true);
      g.computeBoundingBox(); const b = g.boundingBox!, S = LAND_BIRD[k].scale;
      expect((b.max.x - b.min.x) * S, 'Spannweite').toBeGreaterThan(0.85); expect((b.max.x - b.min.x) * S).toBeLessThan(1.2);
      expect((b.max.z - b.min.z) * S, 'Länge').toBeGreaterThan(k === 'papagei' ? 0.85 : 0.45); expect((b.max.z - b.min.z) * S).toBeLessThan(k === 'papagei' ? 1.15 : 0.75);
      const f = createLandBirds(k, 3); f.dress(1, new Color(1, 0, 0), new Color(0, 0, 1));
      expect(key(f.mesh)).toBe('sk-gull5'); expect(f.mesh.geometry.getAttribute('aHue').getX(1)).toBe(1);
    }
  });

  it('zeichnet nur Belegtes in der Nähe und räumt beim Abbau der Insel auf', () => {
    const scene = new Scene(), F = new IslandFauna(scene), cam = { x: 0, y: 5, z: 40 }, G = () => 2, W = () => 0;
    F.addIsland(insel('a'), 0, 0, 60, baum, [], 'tropisch'); F.addIsland(insel('b'), 5000, 0, 60, baum, [], 'tropisch'); F.addIsland(insel('c'), 0, 200, 60, baum, [], 'schlund');
    F.update(1 / 60, 0, 0, 0, G, W, cam);
    expect(F.counts.birds).toBeGreaterThan(0); expect(F.counts.moths).toBeGreaterThan(0);
    const vorher = F.counts.birds;
    for (let i = 0; i < 600; i++) F.update(1 / 60, 0, 0, 0, G, W, cam);
    expect(F.counts.birds).toBe(vorher);
    F.update(1 / 60, 0, 0, 1, G, W, cam); expect(F.counts.birds, 'nachts im Laub').toBe(0);
    F.removeIsland('a'); F.removeIsland('c'); F.update(1 / 60, 0, 0, 0, G, W, cam);
    expect(F.counts.birds + F.counts.moths).toBe(0);
    for (const o of scene.children) expect(o.visible).toBe(false);
  });

  it('Aufstellung je Insel ist fest (gleiche Kennung, gleiche Vögel)', () => {
    const lies = () => { const s = new Scene(), F = new IslandFauna(s); F.addIsland(insel('x'), 0, 0, 80, baum, [], 'nebel'); F.update(1 / 60, 0, 0, 0, () => 2, () => 0, { x: 0, y: 3, z: 0 }); const m = s.children.find((o) => o.visible) as InstancedMesh; return [m.count, ...Array.from(m.instanceMatrix.array.slice(0, 16))]; };
    expect(lies()).toEqual(lies());
  });
});
