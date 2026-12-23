// 6.0 – Kaltstart: vor dem Menü entstehen nur die Programme, die das Startbild zeigt; der Rest wartet auf der verborgenen Ebene und kommt vollständig zurück
import { describe, expect, it } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, Sprite, type Object3D } from 'three';
import { HIDDEN_LAYER, park, titleObjects, unpark, warmupRest, warmupShaders } from '../src/core/warmup';

const box = (x: number, y: number, z: number, name = '') => { const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()); m.position.set(x, y, z); m.name = name; return m; };
function world() {
  const scene = new Scene(), cam = new PerspectiveCamera(50, 16 / 9, 0.1, 5000);
  scene.add(cam);
  const vorn = box(0, 0, -50, 'vorn'), hinten = box(0, 0, 50, 'hinten'), aus = box(0, 0, -20, 'aus'), immer = box(0, 0, 80, 'immer'), rand = box(52, 0, -50, 'rand'), ebene = box(0, 0, -30, 'ebene');
  aus.visible = false; immer.frustumCulled = false; ebene.layers.set(5);
  const spaeter = new Group(); spaeter.name = 'seaEvents'; const tief = box(0, 0, -40, 'tief'); tief.frustumCulled = false; spaeter.add(tief);
  const schild = new Sprite(); schild.position.set(2, 0, -30); schild.name = 'schild';
  scene.add(vorn, hinten, aus, immer, rand, ebene, spaeter, schild);
  return { scene, cam, all: [vorn, hinten, aus, immer, rand, ebene, tief, schild] as Object3D[] };
}

describe('6.0 – Startbild zuerst', () => {
  it('wählt nur, was die Startbild-Kamera zeichnen kann – mit Reserve am Bildrand', () => {
    const { scene, cam } = world();
    // „rand“ liegt knapp außerhalb des Bildes (halbe Bildbreite dort ≈ 41 m), aber im geweiteten Blickfeld
    expect(titleObjects(scene, cam, ['seaEvents']).map((o) => o.name).sort()).toEqual(['immer', 'rand', 'schild', 'vorn']);
  });

  it('parkt den Rest und stellt nach der Zwischenstufe jede Ebene genau wieder her', async () => {
    const { scene, cam, all } = world(), before = all.map((o) => o.layers.mask), calls: (string[] | null)[] = [];
    const gl = { info: { programs: [] }, initTexture() {} } as never;
    const folge: string[] = [];
    await warmupShaders({ renderer: gl, scene, camera: cam, prepare: () => { folge.push('rechnen'); }, renderFrame: () => { folge.push('zeichnen'); }, cull() {}, later: ['seaEvents'], precompile: async (only) => { folge.push('auftrag'); calls.push(only ? only.map((o) => o.name) : null); } }, () => {});
    // genau ein Auftrag, und zwar VOR dem ersten gezeichneten Bild (sonst wartet alles auf das erste fertige Programm)
    expect(calls).toHaveLength(1);
    expect(calls[0]?.slice().sort()).toEqual(['immer', 'rand', 'schild', 'vorn']);
    expect(folge.slice(0, 3)).toEqual(['rechnen', 'auftrag', 'zeichnen']);
    const geparkt = all.filter((o) => o.layers.mask === (1 << HIDDEN_LAYER) >>> 0 || o.layers.mask === (1 << HIDDEN_LAYER)).map((o) => o.name).sort();
    expect(geparkt).toEqual(['aus', 'hinten', 'tief']);
    let ganz = false;
    await warmupRest(async (...a: unknown[]) => { ganz = a.length === 0; });
    expect(ganz).toBe(true);
    expect(all.map((o) => o.layers.mask)).toEqual(before);
  });

  it('lässt leere Instanz-Netze liegen (sie zeichnen nichts, brauchten aber ein eigenes Programm)', () => {
    const { scene, cam } = world(), leer = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4), voll = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 4);
    for (const [m, n, c] of [[leer, 'leer', 0], [voll, 'voll', 4]] as const) { m.name = n; m.count = c; m.frustumCulled = false; scene.add(m); }
    const namen = titleObjects(scene, cam).map((o) => o.name);
    expect(namen).toContain('voll');
    expect(namen).not.toContain('leer');
  });

  it('lässt das Titelschiff ganz: seine gerade verborgene Detailstufe darf nie auf der verborgenen Ebene landen', () => {
    const { scene, cam } = world(), schiff = new Group(), nah = box(0, 0, 60, 'nah'), fern = box(0, 0, -60, 'fern');
    nah.visible = false; schiff.add(nah, fern); scene.add(schiff);
    park(scene, cam, new Set(titleObjects(scene, cam)), [schiff]);
    expect([nah.layers.mask, fern.layers.mask]).toEqual([1, 1]);
    unpark();
    expect([nah.layers.mask, fern.layers.mask]).toEqual([1, 1]);
  });

  it('kommt auch dann vollständig zurück, wenn die Übersetzung scheitert', async () => {
    const { scene, cam, all } = world(), before = all.map((o) => o.layers.mask);
    await warmupShaders({ renderer: { info: { programs: [] }, initTexture() {} } as never, scene, camera: cam, prepare() {}, renderFrame() {}, cull() {}, precompile: async () => {} }, () => {});
    expect(all[1].layers.mask >>> 0).toBe((1 << HIDDEN_LAYER) >>> 0);
    await expect(warmupRest(async () => { throw new Error('weg'); })).rejects.toThrow('weg');
    expect(all.map((o) => o.layers.mask)).toEqual(before);
  });
});
