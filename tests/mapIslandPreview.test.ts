// Insel-Vorschau des Kartenwerks (Raid-Planer): Lage, Zwischenspeicher, Reihenfolge der Aufträge und „nur Land, keine Schrift“.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MapService, type MapSource } from '../src/ui/map/mapService';
import { makePlan, planOutline } from '../src/ui/map/islandPlan';
import { paintPlan, previewSheet } from '../src/ui/map/planArt';
import { fakeCtx } from './helpers/mapCanvas';
import { planSourceOf } from './helpers/mapPlan';

type Any = Record<string, unknown>;
const G = globalThis as Any, was = { OffscreenCanvas: G.OffscreenCanvas, document: G.document, Worker: G.Worker, devicePixelRatio: G.devicePixelRatio };
const texts: string[] = [];
let blits = 0;
class Surface2 {
  width = 0; height = 0; className = ''; attrs: Any = {}; classes = new Set<string>();
  classList = { add: (c: string) => { this.classes.add(c); }, contains: (c: string) => this.classes.has(c) };
  constructor(w = 0, h = 0) { this.width = w; this.height = h; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  getContext() {
    const img = (a: number, b: number) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) });
    return new Proxy(fakeCtx(texts), {
      get: (o, k: string) => (k === 'createImageData' ? img : k === 'getImageData' ? (_x: number, _y: number, a: number, b: number) => img(a, b) : k === 'drawImage' ? () => { blits++; } : (o as unknown as Any)[k]),
      set: (o, k: string, v) => { (o as unknown as Any)[k] = v; return true; },
    });
  }
}
beforeAll(() => { G.devicePixelRatio = 1; G.Worker = undefined; G.OffscreenCanvas = Surface2; G.document = { createElement: () => new Surface2(), baseURI: 'http://localhost/' }; });
afterAll(() => { Object.assign(G, was); });

/** Kartenwerk mit echten Inseln ohne Browser; `stamp` lässt sich umstellen wie im Spiel nach dem ersten Besuch */
function service(stamp: (id: string) => string | null = () => 'gebaut'): { s: MapService; run(max?: number): number } {
  const src = new Proxy({} as Any, { get: (_o, k: string) => (k === 'planStamp' ? stamp : k === 'planSource' ? (id: string) => planSourceOf(id) : () => null) }) as unknown as MapSource;
  const s = new MapService(src);
  return { s, run: (max = 4000) => { let n = 0; while (n < max && s.previewBusy) { s.previewTick(4); n++; } return n; } };
}

describe('Insel-Vorschau', () => {
  it('kennt ihre Lage sofort: Norden oben, Osten rechts, Küste und Stege im runden Rahmen mit Platz für eigene Zeichen', () => {
    const { s } = service();
    for (const id of ['kronenklippe', 'nebelhafen', 'ankerfriedhof', 'glutberg', 'albion']) {
      const p = s.preview(id, 300)!, o = planOutline(planSourceOf(id));
      let far = 0;
      const see = (x: number, z: number) => { const [u, v] = p.at(x, z); far = Math.max(far, Math.hypot(u - 0.5, v - 0.5)); };
      for (let i = 0; i < o.coast.length; i += 2) see(o.coast[i], o.coast[i + 1]);
      for (const q of o.piers) see(q[2], q[3]);
      expect(far, id).toBeGreaterThan(0.37); expect(far, id).toBeLessThan(0.385);
      const [x0, y0] = p.at(0, 0), [x1, y1] = p.at(-10, 10);
      expect(x1).toBeGreaterThan(x0); expect(y1).toBeLessThan(y0);
      expect(x1 - x0).toBeCloseTo(p.perM * 10, 9);
      expect(p.ready).toBe(false);
    }
  });

  it('malt nebenher, hebt das Bild auf und malt neu, sobald die Insel vermessen ist', () => {
    let st = 'roh';
    const { s, run } = service(() => st), a = s.preview('nebelhafen', 260)!;
    expect(s.preview('nebelhafen', 260)).toBe(a);
    expect(run()).toBeGreaterThan(0);
    expect(a.ready).toBe(true); expect(a.canvas.classList.contains('on')).toBe(true); expect(a.canvas.width).toBe(260);
    const n = blits;
    s.preview('nebelhafen', 260); expect(s.previewBusy).toBe(false);
    s.previewTick(4); expect(blits).toBe(n);
    st = 'gebaut';
    expect(s.preview('nebelhafen', 260)).toBe(a);
    expect(s.previewBusy).toBe(true); run();
    expect(a.ready).toBe(true); expect(s.previewBusy).toBe(false);
  });

  it('die zuletzt gewünschte Insel kommt zuerst, alle anderen folgen; höchstens acht bleiben liegen', () => {
    const { s } = service(), ids = ['muschelruh', 'moewennest', 'kraehenfels', 'glutberg', 'eichenhain', 'sturmzahn', 'albion', 'oranjehaven'];
    const L = ids.map((id) => s.preview(id, 120)!);
    while (!L.some((p) => p.ready)) s.previewTick(4);
    expect(L[7].ready).toBe(true); expect(L.filter((p) => p.ready).length).toBe(1);
    for (let i = 0; i < 4000 && s.previewBusy; i++) s.previewTick(4);
    expect(L.every((p) => p.ready)).toBe(true);
    s.preview('nebelhafen', 120);
    expect(s.preview('moewennest', 120)).toBe(L[1]);
    expect(s.preview('muschelruh', 120)).not.toBe(L[0]);
  });

  it('ein fremdes Blatt (Belagerungsfestung) bekommt seine eigene Kennung und verdrängt die Insel der offenen Welt nicht', () => {
    const src = new Proxy({} as Any, { get: (_o, k: string) => (k === 'planStamp' ? () => 'a' : k === 'planSource' ? (id: string) => planSourceOf(id.replace('festung:', '')) : () => null) }) as unknown as MapSource;
    const s = new MapService(src), a = s.preview('festung:albion', 120)!, b = s.preview('albion', 120)!;
    for (let i = 0; i < 4000 && s.previewBusy; i++) s.previewTick(4);
    expect(a.ready && b.ready).toBe(true); expect(a).not.toBe(b);
    expect(s.plan('festung:albion')?.id).toBe('festung:albion'); expect(s.plan('albion')?.id).toBe('albion');
  });

  it('unbekannte Inseln und leere Größen liefern nichts, ohne den Rest aufzuhalten', () => {
    const { s } = service((id) => (id === 'glutberg' ? 'roh' : null));
    expect(s.preview('gibtsnicht', 200)).toBeNull(); expect(s.preview('glutberg', 0)).toBeNull();
    s.previewTick(4); expect(s.previewBusy).toBe(false);
  });

  it('freigestellt: keine Schrift, kein Papier, kein Rahmen – das volle Blatt trägt beides', () => {
    const p = makePlan(planSourceOf('nebelhafen')), sh = previewSheet(p, 300, 300), v = { cx: sh.cx, cz: sh.cz, s: sh.base, w: 300, h: 300 };
    const paint = (bare: boolean) => {
      const T: string[] = []; let full = 0;
      const g = new Proxy(new Surface2(300, 300).getContext(), { get: (o, k: string) => (k === 'fillText' ? (t: string) => { T.push(t); } : k === 'fillRect' ? (_x: number, _y: number, w: number, h: number) => { if (w >= 299 && h >= 299) full++; } : (o as unknown as Any)[k]), set: (o, k: string, x) => { (o as unknown as Any)[k] = x; return true; } });
      for (const _ of paintPlan(g as unknown as CanvasRenderingContext2D, p, v, sh, bare));
      return { n: T.length, full };
    };
    expect(paint(true)).toEqual({ n: 0, full: 0 });
    const b = paint(false); expect(b.n).toBeGreaterThan(5); expect(b.full).toBeGreaterThan(1);
  });
});
