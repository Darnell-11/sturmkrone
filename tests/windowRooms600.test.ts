// Heckfenster mit gerechnetem Innenraum (Update 6.0): Raumdaten je Scheibe, Teil im gebündelten Nebel-Shader (kein eigenes Programm), Namensbretter
// am Heck des Titelschiffs zwischen den Füllungsrahmen.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { paneRooms, type GmPane } from '../src/entities/ship/goldMasterModel';
import { SHIP_CLASSES, TITLE_SHIP } from '../src/data/ships';
import { FOG_PART, FOG_PARTS, fogFx } from '../src/render/fxShaderParts';
import { cabinWindow, coalMaterial } from '../src/render/lampMaterials';
import { WINDOW_PART } from '../src/render/windowPart';
import { BOARD, boardGeometry } from '../src/world/titleStern';

/** Scheibe b × h (m) um `c`, Blick nach `n` */
function pane(c: Vector3, n: Vector3, b = 0.8, h = 1.6): GmPane {
  const ax = new Vector3(n.z, 0, -n.x), q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  const g = new BufferGeometry(), pos: number[] = [], nor: number[] = [];
  for (const [u, v] of q) { pos.push(ax.x * u * b / 2, v * h / 2, ax.z * u * b / 2); nor.push(n.x, n.y, n.z); }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  return { geo: g, center: c, room: false };
}

describe('Raumdaten der Heckfenster', () => {
  const aft = new Vector3(0, 0, -1), port = new Vector3(1, 0, 0);
  const upper = [-3.6, -1.2, 1.2, 3.6].map((x) => pane(new Vector3(x, 6.3, -23), aft));
  const lower = [-2.4, 0, 2.4].map((x) => pane(new Vector3(x, 4.4, -22.8), aft, 0.8, 1.1));
  const side = [-21, -19.5].map((z) => pane(new Vector3(5.5, 6.4, z), port));
  const sky = pane(new Vector3(0, 9, -20), new Vector3(0, 1, 0));
  paneRooms([...upper, ...lower, ...side, sky]);
  const col = (p: GmPane) => { const c = p.geo.getAttribute('color'); return [c.getX(0), c.getY(0), c.getZ(0)]; };

  it('eine Reihe blickt in denselben Raum: Lage entlang der Reihe, gleiche Höhe über dem Boden, gleiche Breite', () => {
    const s = upper.map((p) => col(p)[0]);
    // Blick nach achtern: die Raumachse läuft gegen x
    expect(s[0] - s[1]).toBeCloseTo(2.4, 5);
    expect(s[0]).toBeCloseTo(-s[3], 5);
    for (const p of upper) { expect(col(p)[1]).toBeCloseTo(col(upper[0])[1], 6); expect(col(p)[2]).toBeCloseTo(4, 5); }
    expect(col(upper[0])[1], 'Fensterbank über dem Boden').toBeCloseTo(0.8 + 0.62, 5);
  });

  it('nur die oberste Reihe am Heck ist die Kapitänskajüte, waagerechtes Glas bekommt keinen Raum', () => {
    expect(upper.every((p) => p.room && col(p)[2] > 0)).toBe(true);
    expect([...lower, ...side].every((p) => p.room && col(p)[2] < 0)).toBe(true);
    expect(sky.room).toBe(false);
    expect(sky.geo.getAttribute('uv')).toBeUndefined();
  });

  it('die Lage in der Scheibe läuft von −1 bis 1', () => {
    for (const p of [...upper, ...side]) {
      const uv = p.geo.getAttribute('uv');
      const us = Array.from({ length: uv.count }, (_, i) => uv.getX(i)), vs = Array.from({ length: uv.count }, (_, i) => uv.getY(i));
      expect([Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)].map((v) => Math.round(v * 1e4) / 1e4)).toEqual([-1, 1, -1, 1]);
    }
  });
});

describe('Fenster als Teil des gebündelten Nebel-Shaders', () => {
  it('derselbe Quelltext und dieselben Schalter wie die Glut: kein neues Programm', () => {
    expect(FOG_PARTS[FOG_PART.window]).toBe(WINDOW_PART);
    expect(cabinWindow.vertexShader).toBe(coalMaterial.vertexShader);
    expect(cabinWindow.fragmentShader).toBe(coalMaterial.fragmentShader);
    for (const k of ['side', 'blending', 'transparent', 'fog', 'vertexColors'] as const) expect((cabinWindow as unknown as Record<string, unknown>)[k], k).toBe((coalMaterial as unknown as Record<string, unknown>)[k]);
    expect(cabinWindow.uniforms.uSkPart.value).toBe(FOG_PART.window);
    // nur von außen: aus der Kajüte sieht man durch das Fenster aufs Meer
    expect(cabinWindow.uniforms.uSkFront.value).toBe(1);
    expect(fogFx().fragmentShader).not.toMatch(/pow\((?!max|\s*max)[^)]*-/);
  });
});

describe('Heckzier des Titelschiffs', () => {
  const c = SHIP_CLASSES[TITLE_SHIP.tier];
  it('die Namensbretter liegen eben vor der Heckwand, zeigen nach achtern und sind von dort in Leserichtung', () => {
    for (const [side, row] of [[1, 0], [-1, 1]] as const) {
      const g = boardGeometry(c, side, row), p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = g.getAttribute('uv');
      for (let i = 0; i < p.count; i++) {
        expect(n.getZ(i)).toBeLessThan(-0.95);
        expect(Math.abs(p.getX(i))).toBeGreaterThanOrEqual(BOARD.x0 - 1e-6);
        expect(p.getZ(i)).toBeLessThan(-c.L / 2);
        expect(p.getZ(i)).toBeGreaterThan(-c.L / 2 - 0.6);
        expect(uv.getY(i)).toBeGreaterThanOrEqual(row / 2);
        expect(uv.getY(i)).toBeLessThanOrEqual((row + 1) / 2);
      }
      // achteraus stehend liegt +x links: die Schrift läuft gegen x
      expect(p.getX(0)).toBeGreaterThan(p.getX(p.count - 1));
      expect(uv.getX(0)).toBeLessThan(uv.getX(p.count - 1));
    }
  });

  it('die gebackenen Karten liegen vor und bleiben klein', () => {
    let sum = 0;
    for (const n of ['albedo', 'normal', 'orm']) { const f = new URL(`../public/assets/world/title600/namensbrett_${n}.webp`, import.meta.url); expect(existsSync(f)).toBe(true); sum += statSync(f).size; }
    expect(sum).toBeLessThan(400 * 1024);
    const st = readFileSync(new URL('../src/world/titleStage.ts', import.meta.url), 'utf8');
    expect(st).toMatch(/this\.stern\?\.dispose\(\)/);
  });
});
