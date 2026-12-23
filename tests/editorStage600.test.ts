import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, type MeshBasicMaterial, type Object3D, PerspectiveCamera, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { FIT, camRise, fitFigure, screenY, type FreeRect } from '../src/data/stageFrame';
import { wrapBelt } from '../src/gear600/attach';
import { RIM, nearestOnSegment, rayOnSegment, rimOf } from '../src/gear600/clothTrack';
import { DECK, DECK_PIECES, lanternSpots, railAt, railSegments } from '../src/gear600/deckLayout';
import { patchWear } from '../src/gear600/wearPatch';
import type { ClothGridData } from '../src/gear600/clothSolve';
import { vestGeometry } from '../src/entities/character/heroKit';
import { createLamp, freeLamp, setLampLean, setLampReach } from '../src/render/lamps';
import { LAMP_REST, lampLean } from '../src/gear600/clothTrack';
import { LAYERED, ONE_SIDED, toon } from '../src/render/toon';

/** Bildhöhe eines Punkts mit der echten Kamera (Verschiebung wie `shiftView`: Mitte der freien Fläche) */
function shot(fov: number, aspect: number, base: number, free: FreeRect, z: { zoom: number; lookY: number }) {
  const cam = new PerspectiveCamera(fov, aspect, 0.1, 100), d = base * z.zoom;
  cam.position.set(0, z.lookY + camRise(z.zoom), d); cam.lookAt(0, z.lookY, 0); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const sy = 0.5 - free.y - free.h / 2, sx = 0.5 - free.x - free.w / 2;
  return (y: number, x = 0) => { const p = new Vector3(x, y, 0).project(cam); return { y: 0.5 - p.y / 2 - sy, x: 0.5 + p.x / 2 - sx }; };
}

describe('Bildausschnitt der Editor-Bühne', () => {
  const pc: FreeRect = { x: 0, y: 0.1, w: 0.69, h: 0.755 };
  for (const [name, aspect, fov, base, free, fill] of [['16:9', 16 / 9, 30, 6.6, pc, FIT.ganz], ['4:3', 4 / 3, 30, 6.6, { x: 0, y: 0.09, w: 0.6, h: 0.78 }, FIT.ganz], ['Handy hoch', 390 / 844, 40, 7.4, { x: 0, y: 0.08, w: 1, h: 0.42 }, FIT.ganzPortrait]] as const) {
    it(`${name}: Figur mit hohem Hut füllt die freie Fläche und bleibt mittig darin`, () => {
      for (const top of [1.78, 1.95, 2.35]) {
        const f = fitFigure({ fov, aspect, base, free, y0: 0, y1: top, r: 0.45, fill }), at = shot(fov, aspect, base, free, f), a = at(top).y, b = at(0).y;
        expect((b - a) / free.h).toBeCloseTo(fill, 2);
        expect((a + b) / 2).toBeCloseTo(free.y + free.h / 2, 2);
        expect(at(top / 2).x).toBeCloseTo(free.x + free.w / 2, 3);
        expect(a).toBeGreaterThan(free.y);
      }
    });
  }
  it('ausladende Rückenteile bestimmen den Abstand, wenn die Breite nicht reicht', () => {
    const free = { x: 0, y: 0.1, w: 0.3, h: 0.8 }, f = fitFigure({ fov: 30, aspect: 1, base: 6.6, free, y0: 0, y1: 1.8, r: 0.9, fill: 0.75 });
    expect(f.zoom * 6.6 * Math.tan((15 * Math.PI) / 180) * 0.3).toBeGreaterThanOrEqual(0.89);
  });
  it('Oberkörper: Kopf samt Hut bleibt im Bild', () => {
    const f = fitFigure({ fov: 30, aspect: 16 / 9, base: 6.6, free: pc, y0: 0.72, y1: 1.95, r: 0.3, fill: FIT.oberkoerper }), at = shot(30, 16 / 9, 6.6, pc, f);
    expect(at(1.95).y).toBeGreaterThan(pc.y); expect(at(0.72).y).toBeLessThan(pc.y + pc.h);
    expect(screenY(f.lookY, f.lookY, 5, 0.3, 0.27)).toBeCloseTo(0, 6);
  });
});

describe('Achterdeck der Editor-Bühne', () => {
  it('Reling, Laternen und Ladung stehen auf dem Deck und lassen der Figur Platz', () => {
    expect(railSegments().length).toBe(2 * (DECK.n + DECK.side));
    for (const p of DECK_PIECES) { expect(Math.hypot(p.x, p.z), p.m).toBeGreaterThan(1.45); expect(p.z, p.m).toBeGreaterThan(DECK.back - 0.2); }
    const L = lanternSpots();
    expect(L).toHaveLength(2); expect(L[0].x).toBeCloseTo(-L[1].x, 5); expect(L[0].y).toBeGreaterThan(DECK.rail);
    expect(railAt(0).z).toBeCloseTo(DECK.back, 5);
  });
  it('alle Dateien der Bühne liegen vor und bleiben klein', () => {
    let sum = 0;
    for (const f of ['deck.glb', ...['deck_col', 'deck_nrm', 'deck_orm', 'compass_col', 'compass_nrm', 'compass_orm', 'shade', 'plate_sonne', 'plate_tag', 'plate_laterne'].map((n) => `${n}.webp`)]) { const p = `public/assets/gear600/stage/${f}`; expect(existsSync(p), f).toBe(true); sum += readFileSync(p).length; }
    expect(sum).toBeLessThan(3e6);
  });
  it('Hintergrund, Hafenbild und Deckschatten teilen ein Programm; die Aufbauten bringen keine Lichter mit', () => {
    const stage = readFileSync('src/world/editorStage.ts', 'utf8'), set = readFileSync('src/world/deckSet.ts', 'utf8');
    expect(stage.match(/new ShaderMaterial\(/g)).toHaveLength(1);
    expect(set).not.toMatch(/new ShaderMaterial\(|new \w*Light\(|onBeforeCompile|extendToon|alphaTest|InstancedMesh|vertexColors/);
  });
});

describe('Gürtel und Haken am Stoff', () => {
  it('Strecken-Rechnung: nächster Punkt und Strahl', () => {
    expect(nearestOnSegment(0, 0, 2, 0, 0.5, 3)).toBeCloseTo(0.25, 6); expect(nearestOnSegment(0, 0, 2, 0, 9, 0)).toBe(1);
    expect(rayOnSegment(-1, 1, 1, 1, 0, 1)).toBeCloseTo(0.5, 6); expect(rayOnSegment(-1, 1, 1, 1, 0, -1)).toBe(-1);
  });
  const rows = (f: (a: number) => number) => [0, 1, 2].map(() => Float32Array.from({ length: RIM.rays }, (_, i) => f((i / RIM.rays) * Math.PI * 2)));
  it('straffes Leder liegt nie unter dem Stoff und nirgends weiter weg als `span`', () => {
    const f = (a: number) => 0.14 + 0.03 * Math.abs(Math.cos(a)) + -0.06 * Math.exp(-((a - Math.PI) ** 2) / 0.12), r = rimOf(rows(f))!;
    for (const row of r) row.forEach((v, i) => { const c = f((i / RIM.rays) * Math.PI * 2); expect(v).toBeGreaterThanOrEqual(c - 1e-6); expect(v).toBeLessThanOrEqual(c + RIM.span + 9e-3); });
    expect(rimOf(rows((a) => (a < 4 ? 0 : 0.15)))).toBeNull();
  });
  it('das Band folgt dem Umriss, behält seine Dicke und saubere Normalen', () => {
    const src = new TorusGeometry(0.15, 0.01, 8, 64); src.rotateX(Math.PI / 2);
    const f = (a: number) => 0.13 + 0.03 * Math.sin(a) ** 2, g = wrapBelt(src, rimOf(rows(f))!, 1, 0.003), p = g.getAttribute('position'), n = g.getAttribute('normal');
    let lo = 9, hi = 0;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = Math.hypot(x, z) - f(Math.atan2(x, z)); lo = Math.min(lo, d); hi = Math.max(hi, d); expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 4); }
    expect(lo).toBeGreaterThan(-0.001); expect(lo).toBeLessThan(0.006); expect(hi).toBeLessThan(0.02 + RIM.span + 0.006);
  });
});

describe('Flicken der Grundkleider', () => {
  const dir = 'public/assets/gear600/wear/', list = readdirSync(dir).filter((f) => f.endsWith('.json'));
  it('jedes Stück hat beide Fassungen; alle Dreiecke zeigen auf eigene Zusatz-Eckpunkte', () => {
    expect(list.length).toBeGreaterThanOrEqual(38);
    for (const f of list) {
      expect(list).toContain(f.replace(/_(male|female)\.json$/, (_, s) => `_${s === 'male' ? 'female' : 'male'}.json`));
      const j = JSON.parse(readFileSync(dir + f, 'utf8')) as { parts: ({ n: number; v: number[]; t: number[]; flip: number; swap?: number[]; nor?: string; split?: { e: number[]; t: number[] }; move?: { i: number[]; y: number[]; j: number[]; w: number[] } } | null)[] };
      for (const p of j.parts) if (p) { expect(p.t.length % 3).toBe(0); for (const t of p.t) expect(t).toBeLessThan(p.v.length); expect(p.flip).toBeLessThanOrEqual(p.v.length); expect((p.swap?.length ?? 0) * 3).toBeLessThanOrEqual(p.t.length); const all = p.n + (p.split?.e.length ?? 0) / 3; if (p.nor) expect(atob(p.nor).length).toBe(all * 3);
        if (p.split) { expect(p.split.e.length % 3).toBe(0); expect(p.split.t.length % 4).toBe(0); for (let k = 0; k < p.split.t.length; k++) if (k % 4) expect(p.split.t[k]).toBeLessThan(all); }
        if (p.move) { const m = p.move.i.length; expect([p.move.y.length, p.move.j.length, p.move.w.length]).toEqual([m, m * 4, m * 4]); expect(Math.max(...p.move.i)).toBeLessThan(all); for (let k = 0; k < m; k++) expect(p.move.w.slice(k * 4, k * 4 + 4).reduce((a, b) => a + b, 0)).toBe(255); } }
    }
  });
  it('ein Eckpunkt mit verkehrter Normale schiebt den Flicken nicht hinter das Loch', () => {
    // Innenlage (Vorderseite nach −z): zwei Normalen stimmen, die dritte zeigt falsch nach außen
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 0, 1, 0, 0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, -1, 0, 0, -1, 0.1, 0, 0.99]), 3)); g.setIndex([0, 1, 2]);
    expect(patchWear(g, { lift: 0.001, uv: [0.5, 0.5], parts: [{ n: 3, flip: 3, v: [0, 1, 2], c: [0, 0, 0], t: [0, 2, 1], ring: [] }] })).toBe(true);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 3; i < 6; i++) { expect(p.getZ(i)).toBeCloseTo(0.001, 5); expect(n.getZ(i)).toBeGreaterThan(0.99); }
  });
  it('verirrte Dreiecke zeigen nur auf eine andere Kartenstelle; geglättete Normalen gelten vor dem Anhängen', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const nor = btoa(String.fromCharCode(...[0, 1, 2, 3].flatMap(() => [0, 0, 127])));
    expect(patchWear(g, { lift: 0.001, uv: [0.25, 0.75], parts: [{ n: 4, flip: 0, v: [1, 3, 2], c: [0, 0, 0], t: [0, 1, 2], ring: [], swap: [1], nor }] })).toBe(true);
    expect(Array.from(g.index!.array)).toEqual([0, 1, 2, 4, 5, 6]);
    for (let i = 0; i < 7; i++) expect(g.attributes.normal.getZ(i)).toBeCloseTo(1, 2);
    expect([g.attributes.uv.getX(4), g.attributes.uv.getY(6), g.attributes.uv.getX(1)]).toEqual([0.25, 0.75, 0]);
    expect([g.attributes.position.getX(5), g.attributes.position.getY(5)]).toEqual([1, 1]);
  });
  it('Schritt der Pluderhose: Kante von Bein zu Bein geteilt, neuer Punkt hochgerückt und auf beide Beine verteilt', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-0.1, 0.3, 0, 0.1, 0.3, 0, 0.1, 0.1, 0]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1]), 2));
    g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array([17, 0, 0, 0, 21, 0, 0, 0, 21, 0, 0, 0]), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4)); g.setIndex([0, 1, 2]);
    expect(patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 3, flip: 0, v: [0], c: [0], t: [], ring: [], split: { e: [0, 1, 500, 0, 2, 500], t: [0, 0, 3, 4, -1, 4, 3, 2, -1, 3, 1, 2] }, move: { i: [3], y: [6000], j: [16, 20, 0, 0], w: [128, 127, 0, 0] } }] })).toBe(true);
    expect(Array.from(g.index!.array)).toEqual([0, 3, 4, 4, 3, 2, 3, 1, 2]);
    const { position: pos, uv, skinIndex: si, skinWeight: sw } = g.attributes; expect(pos.getX(3)).toBeCloseTo(0); expect(pos.getY(3)).toBeCloseTo(0.6); expect(pos.getY(4)).toBeCloseTo(0.2); expect(uv.getX(3)).toBeCloseTo(0.5);
    expect([si.getX(3), si.getY(3), si.getX(4)]).toEqual([16, 20, 17]); expect(sw.getX(3) + sw.getY(3)).toBeCloseTo(1); expect(sw.getX(4)).toBe(1);
  });
  it('verkehrte Eckpunkt-Normalen: nur die genannten Punkte bekommen die neue Richtung', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, -1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setIndex([0, 1, 2]);
    patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 3, flip: 0, v: [0], c: [0], t: [], ring: [], turn: { i: [1], n: [0, 0, 127] } }] });
    expect([0, 1, 2].map((i) => g.getAttribute('normal').getZ(i))).toEqual([1, 1, 1]);
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) for (const p of (JSON.parse(readFileSync(dir + f, 'utf8')) as { parts: ({ n: number; turn?: { i: number[]; n: number[] } } | null)[] }).parts) if (p?.turn) { expect(p.turn.n.length).toBe(p.turn.i.length * 3); for (const i of p.turn.i) expect(i).toBeLessThan(p.n); }
  });
  it('gefüllte Rückenfurche: nur genannte Punkte rücken nach hinten, auch die angehängten Flicken folgen', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0.1, 1, 0, 0.1, 0, 1, 0.1]), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setIndex([0, 1, 2]);
    patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 3, flip: 0, v: [0], c: [0], t: [], ring: [], fill: { i: [0], z: [1300], n: [0, 0, 127] } }] });
    expect([0, 1, 2, 3].map((i) => +g.getAttribute('position').getZ(i).toFixed(4))).toEqual([0.13, 0.1, 0.1, 0.13]); expect(g.getAttribute('normal').getZ(0)).toBe(1); expect(g.getAttribute('normal').getX(3)).toBe(0);
    const f = (JSON.parse(readFileSync(`${dir}top_gehrock_male.json`, 'utf8')) as { parts: ({ n: number; fill?: { i: number[]; z: number[]; n: number[] } } | null)[] }).parts[0]!.fill!;
    expect(f.z.length).toBe(f.i.length); expect(f.n.length).toBe(f.i.length * 3); expect(new Set(f.i).size).toBe(f.i.length); expect(Math.max(...f.z)).toBeLessThan(1900);
  });
  it('Futter der Pluderhose: unter der Schärpe überall derselbe ruhige Hosenstoff, nie die rote Schärpe', () => {
    for (const sex of ['male', 'female']) {
      const own = (JSON.parse(readFileSync(`${dir}legs_schaerpe_${sex}.json`, 'utf8')) as { lining: number[] }).lining, base = (JSON.parse(readFileSync(`public/assets/characters/hero495/wear/legs_schaerpe_${sex}.json`, 'utf8')) as { lining: number[][] }).lining.flat();
      expect(own.length).toBeGreaterThan(400); const at = own.filter((_, i) => i % 2 === 0); expect(new Set(at).size).toBe(at.length); expect(Math.max(...at) * 5).toBeLessThan(base.length); expect(new Set(own.filter((_, i) => i % 2 === 1)).size).toBe(1);
    }
  });
  it('Leibchen unter dem offenen Leinenhemd: Stoff an einer Farbstelle, leicht über der Haut, mit Gewichten der Leibwäsche', () => {
    const j = JSON.parse(readFileSync(`${dir}top_leinenhemd_female.json`, 'utf8')) as { vest: { b: number[]; g: number; bare: number[] } };
    expect(j.vest.b.length).toBeGreaterThan(500); expect(new Set(j.vest.b).size).toBe(j.vest.b.length); expect(j.vest.bare.length).toBeGreaterThan(50);
    const tops = new BufferGeometry(); tops.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 5, 5, 5]), 3)); tops.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
    tops.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(16).fill(3), 4)); tops.setAttribute('skinWeight', new BufferAttribute(new Float32Array(16).fill(0.25), 4)); tops.setIndex([0, 1, 2, 1, 3, 2]);
    const shirt = new BufferGeometry(); shirt.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 0.25, 0.75]), 2));
    const v = vestGeometry(tops, shirt, { b: [0, 1, 2], g: 1, bare: [] })!;
    expect(v.index!.count).toBe(3); expect(v.getAttribute('position').getZ(0)).toBeCloseTo(0.0015, 5); expect(v.getAttribute('normal').getZ(2)).toBeCloseTo(1, 5);
    for (let i = 0; i < 3; i++) { expect(v.getAttribute('uv').getX(i)).toBe(0.25); expect(v.getAttribute('uv').getY(i)).toBe(0.75); expect(v.getAttribute('skinIndex').getX(i)).toBe(3); }
  });
  it('Umhänge und Hüte: Dateien nur mit gerichteten Normalen gelten auch ohne Flicken', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, -1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setIndex([0, 1, 2]);
    expect(patchWear(g, { lift: 0.001, uv: [], parts: [{ n: 3, flip: 0, v: [], c: [], t: [], ring: [], turn: { i: [1], n: [0, 0, 127] } }] })).toBe(true); expect(g.getAttribute('normal').getZ(1)).toBe(1); expect(g.getAttribute('position').count).toBe(3);
    for (const s of ['cape_schal', 'cape_kapitaen', 'cape_schulterpanzer', 'hat_dreispitz']) for (const x of ['male', 'female']) expect(list).toContain(`${s}_${x}.json`);
  });
  it('Lederhose: das linke Bein reicht bis zum Saum des rechten, Saumzipfel hängen nicht mehr heraus', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.3, 0, 1, 0.3, 0, 0, 1, 0]), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(12), 4)); g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(12).fill(0.25), 4)); g.setIndex([0, 1, 2]);
    patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 3, flip: 0, v: [0], c: [0], t: [], ring: [], hem: { i: [1], p: [10000, 1000, 0], j: [7, 0, 0, 0], w: [255, 0, 0, 0] } }] });
    expect(g.getAttribute('position').getY(0)).toBeCloseTo(0.3); expect(g.getAttribute('position').getY(1)).toBeCloseTo(0.1); expect(g.getAttribute('skinIndex').getX(1)).toBe(7); expect(g.getAttribute('skinWeight').getX(1)).toBeCloseTo(1);
    for (const f of ['legs_leder', 'legs_stoffhose']) for (const x of ['male', 'female']) { const h = (JSON.parse(readFileSync(`${dir}${f}_${x}.json`, 'utf8')) as { parts: ({ n: number; hem?: { i: number[]; p: number[]; j?: number[]; w?: number[] } } | null)[] }).parts.find((p) => p?.hem)!.hem!; expect(h.p.length).toBe(h.i.length * 3); if (h.j) expect([h.j.length, h.w!.length]).toEqual([h.i.length * 4, h.i.length * 4]); }
  });
  it('Robe: der Rock hängt am Stoffgitter vor beiden Beinen bis unter das Knie (nicht mehr starr an den Oberschenkeln); Waffenrock: Riemen über dem Halstuch, eigene Normalenkarte', () => {
    type Hem = { i: number[]; p: number[]; j?: number[]; w?: number[] };
    const hemOf = (f: string) => { const p = (JSON.parse(readFileSync(dir + f, 'utf8')) as { parts: ({ n: number; hem?: Hem } | null)[] }).parts[0]!; for (const i of p.hem!.i) expect(i).toBeLessThan(p.n); expect(p.hem!.p.length).toBe(p.hem!.i.length * 3); return p.hem!; };
    for (const x of ['male', 'female']) {
      // 6.0: das Stoffgitter ersetzt die Bindung der Bahnen an die Beinknochen (`hem` mit Knochen); beides zugleich zöge den Rock doppelt
      const { hem, grid: d } = (JSON.parse(readFileSync(`${dir}top_robe_${x}.json`, 'utf8')) as { parts: { hem?: Hem; grid?: ClothGridData }[] }).parts[0]; expect(hem).toBeUndefined();
      const C = d!.phi.length, R = d!.ys.length, n = C * R; expect(C).toBeGreaterThanOrEqual(12); expect(R).toBeGreaterThanOrEqual(7); expect([d!.rest.length, d!.out.length, d!.free.length]).toEqual([n * 3, n * 2, n]);
      for (let c = 0; c < C; c++) { const w = d!.anchor.map((_, k) => d!.aw[c * d!.anchor.length + k]); expect(w.reduce((a, b) => a + b, 0)).toBe(255); expect(Math.min(...w)).toBeGreaterThanOrEqual(0); }
      const at = (b: string) => { const k = d!.limbs.indexOf(b), y: number[] = []; for (let q = 0; q < d!.balls.length; q += 5) if (d!.balls[q] === k) y.push(d!.balls[q + 2]); return y; };
      for (const side of ['L', 'R']) { const up = at(`J_Bip_${side}_UpperLeg`), low = at(`J_Bip_${side}_LowerLeg`); expect(up.length).toBeGreaterThan(3); expect(low.length).toBeGreaterThan(3); expect(d!.ys[R - 1]).toBeLessThan(Math.max(...low)); }
      expect(hemOf(`top_waffenrock_${x}.json`).j).toBeUndefined(); // nur gehoben, Knochen bleiben
    }
    for (const k of ['col', 'nrm', 'orm']) expect(existsSync(`${dir}top_waffenrock_${k}.webp`)).toBe(true);
  });
  it('ein geschlossenes Loch mit verkehrter Eckpunkt-Normale bekommt die Richtung der Fläche', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, -1, 0, 0, 1]), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2)); g.setIndex([0, 1, 2]);
    patchWear(g, { lift: 0.001, uv: [0, 0], parts: [{ n: 3, flip: 0, v: [0, 1, 2], c: [0, 0, 0], t: [0, 1, 2], ring: [] }] });
    for (const i of [3, 4, 5]) expect(g.getAttribute('normal').getZ(i)).toBeCloseTo(1);
  });
  it('ein fremdes Netz (andere Eckpunktzahl) bleibt unangetastet', () => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3)); g.setIndex([0, 1, 2]);
    const j = JSON.parse(readFileSync(dir + list[0], 'utf8'));
    patchWear(g, j);
    expect(g.index!.count).toBe(3); expect(new SphereGeometry().index).not.toBeNull();
  });
});

describe('Uniforms statt neuer Programme', () => {
  it('Tiefen-Versatz der Hose und Seltenheits-Saum teilen das Figuren-Programm', () => {
    const plain = toon({ color: '#ffffff', surface: 'cloth', heroPbr: true }).customProgramCacheKey();
    for (const push of [[0.015, 0.1], [-0.03, 0.1], ONE_SIDED, LAYERED] as [number, number][]) expect(toon({ color: '#ffffff', surface: 'cloth', heroPbr: true, push }).customProgramCacheKey()).toBe(plain);
    const src = readFileSync('src/render/toon.ts', 'utf8');
    // Treffer und Färbung (uHit > 0) rechnen wie immer; der Saum lebt allein im negativen Bereich
    expect(src.match(/\(uHit, 0\.0\)/g)!.length).toBeGreaterThanOrEqual(3);
    expect(src).toMatch(/if \(uHit < 0\.0 && skSurf != 1 && skSurf != 5\)/);
    const deck = readFileSync('src/crew/crewDeck.ts', 'utf8');
    expect(deck).toMatch(/setSeam\(/); expect(deck).not.toMatch(/setTint\('#C8202E'/);
  });
  it('Hüftlaterne: liegt auf weitem Stoff, statt darin zu verschwinden – gleiches Programm, eigene Materialkopie nur bei Bedarf', () => {
    // Stoff 5 cm außerhalb der Achse, 33 cm unter der Öse: die Laterne lehnt sich um 5 cm plus ihren Halbmesser hinaus
    expect(Math.tan(lampLean(0.05, 0, 0.33))).toBeCloseTo((0.05 + LAMP_REST.r) / 0.33, 5);
    expect(lampLean(-0.08, 0, 0.33)).toBe(0); expect(lampLean(0.05, LAMP_REST.wide, 0.33)).toBe(0); expect(lampLean(0.4, 0, 0.12)).toBeLessThanOrEqual(LAMP_REST.max);
    const l = createLamp(1), base = l.material as MeshBasicMaterial; setLampLean(l, 0); expect(l.material).toBe(base);
    setLampLean(l, 0.5); const own = l.material as MeshBasicMaterial;
    expect(own).not.toBe(base); expect(own.customProgramCacheKey()).toBe(base.customProgramCacheKey());
    expect((l.userData.glowAnchor as Object3D).position.x).toBeLessThan(-0.15); freeLamp(l); expect(l.material).toBe(base);
  });
  it('Hüftlaterne: der Haken wird nur in engen Grenzen länger, die Laterne selbst bleibt gleich', () => {
    const l = createLamp(1), base = l.geometry, n = base.getAttribute('position').count;
    expect(setLampReach(l, 0.05)).toBeCloseTo(0.052, 3);
    expect(l.geometry.getAttribute('position').count).toBe(n);
    expect(setLampReach(l, 0.9)).toBeCloseTo(0.12, 6); expect(setLampReach(l, -0.9)).toBeCloseTo(-0.02, 6);
    setLampReach(l, 0); expect(l.geometry).toBe(base);
  });
});
