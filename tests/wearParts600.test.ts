import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three';
import { patchWear, type WearPatch } from '../src/gear600/wearPatch';

const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
const open = (s: string) => { const u = Uint8Array.from(Buffer.from(s, 'base64')); return u.buffer; };
const FILES = ['top_waffenrock', 'legs_schaerpe'].flatMap((s) => ['male', 'female'].map((x) => `${s}_${x}`));

describe('Neu gebaute Teile an den Grundkleidern (6.0)', () => {
  it('weggefallene Dreiecke verschwinden, neue übernehmen Gewichte und Formziele ihrer Quellpunkte', () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array([5, 0, 0, 0, 6, 0, 0, 0, 5, 0, 0, 0, 6, 0, 0, 0]), 4));
    g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    g.morphAttributes.position = [new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]), 3)];
    g.morphTargetsRelative = true;
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const third = [0, 1, 2].flatMap(() => [0, 1, 0, 0]), share = [0, 1, 2].flatMap(() => [153, 102, 0, 0]);
    const add = { s: b64(new Uint16Array(third)), w: b64(new Uint8Array(share)), p: b64(new Int16Array([0, 0, 5000, 10000, 0, 5000, 0, 10000, 5000])), n: b64(new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127])), uv: b64(new Uint16Array(6).fill(65535)), t: b64(new Uint16Array([0, 1, 2])) };
    expect(patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 4, flip: 0, v: [0], c: [0], t: [], ring: [], drop: [0, 1], add }] })).toBe(true);
    // 4 alte Punkte, 1 Flicken-Punkt, 3 neue; das erste Dreieck ist weg, das zweite geblieben, das neue hängt hinten an
    expect(g.attributes.position.count).toBe(8);
    expect(Array.from(g.index!.array)).toEqual([1, 3, 2, 5, 6, 7]);
    expect(g.attributes.position.getZ(6)).toBeCloseTo(0.5, 4); expect(g.attributes.uv.getX(7)).toBeCloseTo(1, 4);
    expect([g.attributes.skinIndex.getX(5), g.attributes.skinIndex.getY(5)]).toEqual([5, 6]);
    expect(g.attributes.skinWeight.getX(5)).toBeCloseTo(0.6, 2); expect(g.attributes.skinWeight.getY(5)).toBeCloseTo(0.4, 2);
    expect((g.morphAttributes.position[0] as BufferAttribute).getZ(5)).toBeCloseTo(0.4, 2);
  });

  it.each(FILES)('%s: Listen passen zum Netz, Anteile ergeben eins, Formate reichen aus', (f) => {
    const p = (JSON.parse(readFileSync(`public/assets/gear600/wear/${f}.json`, 'utf8')) as WearPatch).parts[0]!, a = p.add!, all = p.n + (p.split?.e.length ?? 0) / 3 + p.v.length;
    const s = new Uint16Array(open(a.s)), w = new Uint8Array(open(a.w)), pos = new Int16Array(open(a.p)), n = new Int8Array(open(a.n)), uv = new Uint16Array(open(a.uv)), t = new Uint16Array(open(a.t)), m = pos.length / 3;
    expect([s.length, w.length, n.length, uv.length]).toEqual([m * 4, m * 4, m * 3, m * 2]);
    expect(t.length % 3).toBe(0); expect(t.every((i) => i < m)).toBe(true); expect(s.every((i) => i < all)).toBe(true); expect(all + m).toBeLessThan(65536);
    let flat = 0; for (let i = 0; i < m; i++) { expect(w[i * 4] + w[i * 4 + 1] + w[i * 4 + 2] + w[i * 4 + 3]).toBe(255); if (Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]) < 100) flat++; }
    expect(flat).toBe(0);
    for (let k = 2; k < p.drop!.length; k += 2) expect(p.drop![k]).toBeGreaterThan(p.drop![k - 2] + p.drop![k - 1] - 1);
  });
});
