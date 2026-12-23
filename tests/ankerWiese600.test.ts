import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { setAnkerFine } from '../src/world/anker/ankerField';
import { TINY_GREEN, tinyGreen, vegEdge } from '../src/world/anker/ankerTerrain';

// 6.0: winzige Grasinseln auf Ankerglück standen als einzelne Dreiecke mit hellem Rand im Boden (schon in 5.0b)
const field = (rows: string[]) => ({ nx: rows[0].length, v: Float32Array.from(rows.join(''), (c) => (c === '#' ? 30 : -30)) });

describe('Ankerglück: winzige Grasinseln', () => {
  it('erkennt Inseln aus 1 bis 4 Rasterpunkten, größere bleiben Wiese', () => {
    const { nx, v } = field(['..........', '.#...##...', '.....##...', '..........', '.###......', '.##...#...', '......#...', '..........']);
    const hit = (x: number, y: number) => tinyGreen(v, nx, y * nx + x);
    expect(hit(1, 1)).toBe(true);
    expect([hit(5, 1), hit(6, 1), hit(5, 2), hit(6, 2)]).toEqual([true, true, true, true]);
    expect([hit(1, 4), hit(3, 4), hit(2, 5)]).toEqual([false, false, false]);
    expect(hit(6, 6)).toBe(true);
    expect(hit(0, 0)).toBe(false);
  });
  it('im echten Gelände verschwinden nur Kleinstflächen, die Wiesen bleiben', () => {
    const bin = readFileSync(join(__dirname, '..', 'public', 'assets', 'world', 'harbor_496d', 'anker', 'terrain.bin'));
    const f = setAnkerFine(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer), n = f.nx * f.nz, v = new Float32Array(n);
    for (let k = 0; k < n; k++) v[k] = vegEdge(f.veg[k], f.x0 + (k % f.nx), f.z0 + Math.floor(k / f.nx), f.cob[k]);
    let green = 0, tiny = 0;
    for (let k = 0; k < n; k++) if (v[k] > 0) { green++; if (tinyGreen(v, f.nx, k)) tiny++; }
    expect(TINY_GREEN).toBe(4);
    expect(tiny).toBeGreaterThan(20);
    expect(tiny / green).toBeLessThan(0.02);
    // der gemeldete Streifen an der Ostmauer
    const at = (x: number, z: number) => tinyGreen(v, f.nx, (z - f.z0) * f.nx + (x - f.x0));
    for (const [x, z] of [[99, -99], [98, -96], [97, -93], [96, -90], [94, -84]]) expect(at(x, z), `${x}/${z}`).toBe(true);
  });
});
