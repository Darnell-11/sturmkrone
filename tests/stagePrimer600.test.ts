import { describe, expect, it } from 'vitest';
import { BoxGeometry, DataTexture, Group, InstancedMesh, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, type Texture } from 'three';
import { PRIME_BYTES, StagePrimer, stageBay } from '../src/world/stagePrimer';
import { kitProbe } from '../src/world/kitProbe';
import { registerCulled, restoreCulledHolders, unregisterCulled, updateCulledHolders } from '../src/render/matrixSkip';

const tex = () => { const t = new DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
function upl() {
  const on = new Set<Texture>();
  return { on, ready: (t: Texture) => on.has(t), upload: (t: Texture) => { on.add(t); return true; } };
}

describe('Vorladen des Hafens für den Startbildschirm (6.0)', () => {
  it('lädt je Bild höchstens eine Textur und jede nur einmal, danach die Netze', () => {
    const root = new Group(), a = tex(), b = tex(), geo = new BoxGeometry();
    root.add(new Mesh(geo, new MeshStandardMaterial({ map: a, normalMap: b })), new Mesh(geo, new MeshStandardMaterial({ map: a })));
    const u = upl(), p = new StagePrimer([root], u);
    expect(p.step()).toBe(false); expect(u.on.size).toBe(1);
    expect(p.step()).toBe(false); expect(u.on.size).toBe(2);
    expect(p.step()).toBe(false);
    expect(root.children.every((c) => !c.frustumCulled)).toBe(true);
    expect(p.step()).toBe(true);
    expect(root.children.every((c) => c.frustumCulled), 'der Sichttest gilt danach wieder').toBe(true);
  });

  it('verteilt große Puffer auf mehrere Bilder und rechnet die Hüllkugeln vorher', () => {
    const root = new Group(), mat = new MeshStandardMaterial(), g = () => new PlaneGeometry(1, 1, 200, 200);
    for (let i = 0; i < 6; i++) root.add(new Mesh(g(), mat));
    root.add(new InstancedMesh(new BoxGeometry(), mat, 8));
    const p = new StagePrimer([root], null);
    let n = 0, most = 0;
    while (!p.step() && n++ < 50) {
      let bytes = 0;
      for (const c of root.children as Mesh[]) if (!c.frustumCulled) for (const k in c.geometry.attributes) bytes += c.geometry.attributes[k].array.byteLength;
      most = Math.max(most, bytes);
    }
    expect(n).toBeGreaterThan(2);
    expect(most).toBeLessThan(PRIME_BYTES * 2);
    expect(p.stats.meshes).toBe(7);
    expect((root.children[0] as Mesh).geometry.boundingSphere).not.toBeNull();
    expect((root.children[6] as InstancedMesh).boundingSphere).not.toBeNull();
  });

  it('wartet auf eine ausgeblendete Wurzel, lässt Verborgenes aus und gibt beim Abbruch den Sichttest zurück', () => {
    const root = new Group(), mat = new MeshStandardMaterial(), m = new Mesh(new BoxGeometry(), mat), h = new Mesh(new BoxGeometry(), mat);
    h.visible = false;
    root.add(m, h);
    root.visible = false;
    const p = new StagePrimer([root], null);
    for (let i = 0; i < 5; i++) expect(p.step()).toBe(false);
    expect(m.frustumCulled).toBe(true);
    root.visible = true;
    p.step();
    expect(m.frustumCulled).toBe(false);
    expect(h.frustumCulled).toBe(true);
    p.stop();
    expect(m.frustumCulled).toBe(true);
  });

  it('lädt eine ausgeblendete Wurzel über Stellvertreter weit hinter der Fernebene, statt auf sie zu warten', () => {
    // Orkan-Szene: Ankerglück liegt jenseits der Nebelweite und ist ausgeblendet, solange man dort auf die nächste Szene wartet
    const scene = new Group(), root = new Group(), mat = new MeshStandardMaterial(), geo = new BoxGeometry(), m = new Mesh(geo, mat), im = new InstancedMesh(new BoxGeometry(), mat, 4);
    root.add(m, im); root.visible = false; scene.add(root);
    const p = new StagePrimer([root], null, null, undefined, scene);
    expect(p.step()).toBe(false);
    const bay = scene.children.find((c) => c.name === 'titel:vorrat')!;
    expect(bay.children.map((c) => (c as Mesh).geometry)).toEqual(expect.arrayContaining([geo, im.geometry]));
    for (const c of bay.children as Mesh[]) { expect(c.frustumCulled).toBe(false); expect(c.matrixWorld.elements[14]).toBeGreaterThan(20000); }
    expect((bay.children.find((c) => (c as InstancedMesh).isInstancedMesh) as InstancedMesh).instanceMatrix).toBe(im.instanceMatrix);
    expect(root.visible, 'die Wurzel selbst bleibt ausgeblendet').toBe(false);
    expect(m.frustumCulled && im.frustumCulled).toBe(true);
    expect(p.step()).toBe(true);
    expect(scene.children, 'danach ist die Szene wieder wie vorher').toEqual([root]);
    expect(p.stats.aside).toBe(2);
  });

  it('findet auch Texturen, die nur in den Uniforms hängen, und lässt Zielpuffer aus', () => {
    const root = new Group(), mat = new MeshStandardMaterial(), a = tex(), b = tex(), ziel = tex();
    (ziel as unknown as { isRenderTargetTexture: boolean }).isRenderTargetTexture = true;
    root.add(new Mesh(new BoxGeometry(), mat));
    const u = { ...upl(), uniforms: () => ({ uA: { value: a }, uB: { value: [b, a] }, uZ: { value: ziel }, uK: { value: 1 } }) }, p = new StagePrimer([root], u);
    let n = 0; while (!p.step() && n++ < 20);
    expect([u.on.size, u.on.has(a), u.on.has(b), u.on.has(ziel)]).toEqual([2, true, true, false]);
  });

  it('zeigt versteckte Figuren einzeln ein Bild lang tief unter dem Meer und stellt danach alles zurück', () => {
    const fig = (y: number, on: boolean) => { const g = new Group(); g.position.y = y; g.visible = on; g.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: tex() }))); return g; };
    const a = fig(1.5, false), b = fig(2, true), warm: unknown[] = [], u = upl();
    const p = new StagePrimer([], u, { roots: [a, b], warm: (o) => { warm.push(o); } });
    let n = 0; const tief = new Set<unknown>();
    while (!p.step() && n++ < 40) {
      p.late();
      const da = a.position.y < -800, db = b.position.y < -800;
      expect(da && db, 'nie zwei zugleich').toBe(false);
      for (const [g, d] of [[a, da], [b, db]] as const) if (d) { tief.add(g); expect(g.visible).toBe(true); expect(g.children[0].frustumCulled).toBe(false); expect(p.busy).toBe(true); }
    }
    expect([warm.length, tief.size, u.on.size]).toEqual([2, 2, 2]);
    expect([a.visible, a.position.y, b.visible, b.position.y]).toEqual([false, 1.5, true, 2]);
    expect([a, b].every((g) => g.children[0].frustumCulled)).toBe(true);
    expect(p.busy).toBe(false);
  });

  it('eine Figur tief unter dem Meer wird wirklich gezeichnet (Figuren außerhalb des Bilds blendet der Renderer sonst aus), höchstens zwei neue Netze je Bild', () => {
    const cam = new PerspectiveCamera(55, 16 / 9, 0.1, 4800), geo = Array.from({ length: 5 }, () => new BoxGeometry()), mat = new MeshStandardMaterial();
    const fig = () => { const g = registerCulled(new Group()); g.position.z = -20; g.visible = false; for (const x of geo) g.add(new Mesh(x, mat)); return g; };
    const a = fig(), b = fig(), drawn: unknown[] = [];
    const p = new StagePrimer([], upl(), { roots: [a, b], warm: () => {} });
    let n = 0;
    while (!p.step() && n++ < 40) {
      p.late();
      updateCulledHolders(cam);
      let now = 0;
      for (const g of [a, b]) if (g.visible) for (const m of g.children as Mesh[]) if (!m.frustumCulled) { drawn.push(m.geometry); now++; }
      expect(now).toBeLessThanOrEqual(2);
      restoreCulledHolders();
    }
    expect(new Set(drawn).size, 'jede Geometrie').toBe(5);
    expect(drawn.length, 'und jede nur einmal').toBe(5);
    expect([a.visible, b.visible, a.userData.priming, b.userData.priming]).toEqual([false, false, undefined, false]);
    unregisterCulled(a); unregisterCulled(b);
  });

  it('stellt Figuren zurück, deren Kleidung noch lädt, und gibt nach langem Warten auf', () => {
    const fig = () => { const g = new Group(); g.visible = false; g.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial())); return g; };
    const nackt = fig(), fertig = fig(), order: unknown[] = []; let an = false;
    const p = new StagePrimer([], upl(), { roots: [fertig, nackt], warm: (o) => { order.push(o); }, ready: (o) => o === fertig || an });
    for (let k = 0; k < 30; k++) expect(p.step(), 'wartet auf die Kleidung').toBe(false);
    expect(order).toEqual([fertig]);
    an = true;
    let n = 0; while (!p.step() && n++ < 20);
    expect(order).toEqual([fertig, nackt]);
    const nie = new StagePrimer([], upl(), { roots: [fig()], warm: () => {}, ready: () => false });
    n = 0; while (!nie.step() && n++ < 5000);
    expect(n).toBeLessThan(2600);
  });
  it('lädt einen noch versteckten Welt-Teil über Stellvertreter, die nichts besitzen', () => {
    const part = new Group(), geo = new BoxGeometry(), mat = new MeshStandardMaterial({ map: tex() }), im = new InstancedMesh(geo, mat, 5), zu = new Mesh(geo, mat);
    zu.visible = false; part.visible = false;
    part.add(new Mesh(geo, mat), im, zu);
    const bay = stageBay(part);
    expect(bay.children.length, 'verborgene Teile bleiben draußen').toBe(2);
    const q = bay.children[1] as InstancedMesh;
    expect([q.geometry === geo, q.material === mat, q.instanceMatrix === im.instanceMatrix, q.count]).toEqual([true, true, true, 5]);
    const u = upl(), p = new StagePrimer([bay], u);
    let n = 0; while (!p.step() && n++ < 20);
    expect([u.on.size, p.stats.meshes, part.visible]).toEqual([1, 2, false]);
  });

  it('Probe-Netze des Insel-Kits: je Material und Farbart eines, mit Instanzfarbe wie im Spiel', () => {
    const geo = new BoxGeometry(), a = new MeshStandardMaterial(), b = new MeshStandardMaterial(), part = (mat: MeshStandardMaterial) => ({ geo, mat });
    const kit = { parts: new Map([['x', { color: false, lods: [[part(a), part(b)], [part(a)]] }], ['y', { color: true, lods: [[part(a)]] }]]) };
    const g = kitProbe(kit as unknown as Parameters<typeof kitProbe>[0]);
    expect(g.children.length).toBe(3);
    expect(g.children.map((c) => !!(c as InstancedMesh).instanceColor)).toEqual([false, false, true]);
  });

  it('ruht nach einem teuren Hochladen, damit das Titelbild flüssig bleibt', () => {
    let t = 0;
    const root = new Group(), u = upl(), slow = { ready: u.ready, upload: (x: Texture) => { t += 30; return u.upload(x); } };
    root.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial({ map: tex(), normalMap: tex() })));
    const p = new StagePrimer([root], slow, null, () => t);
    p.step(); expect(u.on.size).toBe(1);
    t += 40; p.step(); expect(u.on.size, 'noch Pause').toBe(1);
    t += 60; p.step(); expect(u.on.size).toBe(2);
  });
});
