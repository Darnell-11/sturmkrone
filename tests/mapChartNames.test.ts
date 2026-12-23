// Namen der Seekarte: Mächte, Ringe und Meere stehen auf jedem Weg zur Karte und bei jedem Zoom genau einmal und ganz da. Der Test bedient das
// echte Kartenfenster (`MapScreen`) samt Zeichenstube Bild für Bild ohne Browser und liest mit, was auf der Kartenfläche landet.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { arcBoxes, chartArcs, chartSheetOf, warmArcs, type ChartArc } from '../src/ui/map/chartArt';
import { chartDataOf, chartIsleOf } from '../src/ui/map/chartData';
import { SEA_REGIONS } from '../src/ui/map/mapLinks';
import { MapScreen, type MapHost } from '../src/ui/map/mapScreen';
import { MapService, type MapSource } from '../src/ui/map/mapService';
import { MAP_ZOOM_MAX } from '../src/ui/mapView';
import { REGIONS } from '../src/data/regions';
import { PLAYABLE_RADIUS } from '../src/data/world';
import { leaderReach } from '../src/ui/map/chartLive';
import { islandBlueprint, styleOfDef, walkOf } from '../src/world/islandBlueprint';
import { fakeCtx } from './helpers/mapCanvas';
import { planSourceOf } from './helpers/mapPlan';

type Any = Record<string, unknown>;
const G = globalThis as Any, KEYS = ['OffscreenCanvas', 'document', 'Worker', 'devicePixelRatio', 'innerWidth', 'innerHeight', 'addEventListener', 'removeEventListener', 'requestAnimationFrame', 'cancelAnimationFrame', 'window'] as const;
const was: Any = {};

/** Was in einem Bild auf eine Fläche kam: Blätter (Bild, Lage, Deckkraft) und Buchstaben mit ihrem Ort */
interface Log { blits: { img: unknown; a: number; x: number; y: number; w: number; h: number }[]; glyphs: { c: string; x: number; y: number; px?: number }[]; order: string }
class Surface2 {
  className = ''; style: Any = {}; dataset: Any = {}; texts: string[] = []; log: Log = { blits: [], glyphs: [], order: '' };
  classList = { add() {}, remove() {}, toggle: () => false, contains: () => false };
  handlers = new Map<string, (e: unknown) => void>();
  private ctx: unknown = null;
  constructor(public width = 0, public height = 0) {}
  setAttribute() {} setPointerCapture() {} focus() {}
  addEventListener(t: string, f: (e: unknown) => void) { this.handlers.set(t, f); }
  toDataURL() { return 'data:,'; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.width, height: this.height }; }
  getContext() {
    if (this.ctx) return this.ctx;
    const img = (a: number, b: number) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }), self = this, st: Any = { globalAlpha: 1, font: '10px x' }, stack: Any[] = [];
    let mx = 0, my = 0;
    const own: Any = {
      createImageData: img, getImageData: (_x: number, _y: number, a: number, b: number) => img(a, b),
      measureText: (t: string) => ({ width: t.length * parseFloat(/([\d.]+)px/.exec(String(st.font))?.[1] ?? '10') * 0.5 }),
      save: () => { stack.push({ ...st }); }, restore: () => { Object.assign(st, stack.pop() ?? {}); },
      setTransform: (_a: number, _b: number, _c: number, _d: number, e: number, f: number) => { mx = e; my = f; },
      fillRect: (x: number, y: number, w: number, h: number) => { if (st.globalAlpha === 1 && x === 0 && y === 0 && w >= self.width && h >= self.height && st.fillStyle === '#17130e') self.log = { blits: [], glyphs: [], order: '' }; },
      drawImage: (i: unknown, ...q: number[]) => {
        // Buchstabe aus dem Setzkasten eines Namens (obere Reihe Säume, untere Reihe Lettern): welcher es ist, steht an seiner Stelle im Kasten
        if (q.length === 8 && i instanceof Surface2 && !sheets.has(i)) { const at = i.log.glyphs.filter((c) => c.x > q[0] && c.x < q[0] + q[2]); if (at.length !== 1) throw new Error(`Setzkasten: ${at.length} Buchstaben im Ausschnitt`); if (q[1] > 0) self.log.glyphs.push({ c: at[0].c, x: mx, y: my }); self.log.order += 't'; return; }
        if (q.length === 8) { self.log.blits.push({ img: i, a: Number(st.globalAlpha), x: q[4], y: q[5], w: q[6], h: q[7] }); self.log.order += 'b'; } },
      fillText: (t: string, x: number, y: number) => { self.texts.push(t); self.log.glyphs.push({ c: t, x: mx + x, y: my + y, px: parseFloat(/([\d.]+)px/.exec(String(st.font))?.[1] ?? '10') }); self.log.order += 't'; },
    };
    const base = fakeCtx([]) as unknown as Any;
    this.ctx = new Proxy({}, { get: (_o, k: string) => (k in own ? own[k] : k in st ? st[k] : base[k]), set: (_o, k: string, v) => { st[k] = v; return true; } });
    return this.ctx;
  }
}
let art: Surface2, size = { w: 1180, h: 760 };
class El extends Surface2 {
  hidden = false; innerHTML = ''; textContent = ''; parts = new Map<string, El>();
  get clientWidth() { return size.w; } get clientHeight() { return size.h; }
  appendChild() {} remove() {} closest() { return null; }
  querySelectorAll() { return []; }
  querySelector(s: string) { let e = this.parts.get(s); if (!e) { this.parts.set(s, (e = new El())); if (s === '.mapx-art') art = e; } return e; }
}
let clock = 0, next: ((t: number) => void) | null = null;
/** Gemalte Blätter (alles andere, was mit Ausschnitt gezeichnet wird, ist ein Setzkasten) */
const sheets = new Set<unknown>();
const globalOn = new Map<string, (e: unknown) => void>();
beforeAll(() => {
  for (const k of KEYS) was[k] = G[k];
  Object.assign(G, {
    OffscreenCanvas: Surface2, Worker: undefined, devicePixelRatio: 1, innerWidth: 1600, innerHeight: 900,
    document: { createElement: (t: string) => (t === 'canvas' ? new Surface2() : new El()), baseURI: 'http://localhost/' },
    addEventListener: (t: string, f: (e: unknown) => void) => { globalOn.set(t, f); }, removeEventListener: () => {},
    requestAnimationFrame: (f: (t: number) => void) => { next = f; return 1; }, cancelAnimationFrame: () => { next = null; },
    window: { clearTimeout: () => {}, setTimeout: () => 0 },
  });
});
afterAll(() => { for (const k of KEYS) G[k] = was[k]; });

const DEFS = REGIONS.flatMap((r) => r.islands);
const chart = chartDataOf(DEFS.map((d, i) => { const w = walkOf(islandBlueprint(d, i, REGIONS)); return chartIsleOf(d, true, { x: d.x, z: d.z, base: w.r, r: d.r, coast: w.coast } as never, null as never, styleOfDef(d, REGIONS)); }), { own: { x: 0, z: -300 }, seas: [...SEA_REGIONS] as never, sectors: true, seaNames: true });
const POWERS = chart.powers.map((p) => p.name);
const NAMES = [...POWERS, ...chart.rings.map((r) => r.name), ...chart.seas.map((s) => s.name).filter(Boolean)];

interface Frame { log: Log; names: ReturnType<MapScreen['debug']>['names']; dbg: ReturnType<MapScreen['debug']> }
function open(layer: 'local' | 'world', at = 'nebelhafen') {
  size = { w: 1180, h: 760 }; clock = 1000; next = null;
  const painted: Surface2[] = [];
  const src = { planStamp: () => 'gebaut', planSource: (id: string) => planSourceOf(id), chartStamp: () => 'karte', chartData: () => chart } as unknown as MapSource;
  const svc = new MapService(src, () => clock), done = (svc as unknown as { done: (p: { ch: string; img: Surface2 }) => void }).done.bind(svc);
  (svc as unknown as Any).done = (p: { ch: string; img: Surface2 }) => { sheets.add(p.img); if (p.ch.startsWith('chart')) painted.push(p.img); done(p as never); };
  const home = DEFS.find((d) => d.id === at)!;
  const markers = { player: { x: home.x, z: home.z, heading: 0 }, enemies: [], target: at === 'ankerglueck' ? { x: home.x + 60, z: home.z + 420 } : null, digs: [], waypoint: null };
  const data = { islands: DEFS, regions: REGIONS, known: () => true, islandMarks: new Map(), markers };
  const host = {
    service: svc, data: () => data, chart: () => chart, here: () => home.id, setWaypoint() {}, close() {}, logbook() {},
    local: (id: string) => { const d = DEFS.find((x) => x.id === id); return d ? { ox: d.x, oz: d.z, player: { x: 0, z: 0, heading: 0 }, foot: true, pois: [] } : null; },
  } as unknown as MapHost;
  const s = new MapScreen(new El() as unknown as HTMLElement, host, { layer });
  const live = (s as unknown as { live: Surface2 }).live;
  const frame = (): Frame => { clock += 16.7; const f = next!; next = null; f(clock); const dbg = s.debug(); return { log: art.log, names: dbg.names, dbg }; };
  const run = (n: number, each: (f: Frame, k: number) => void = () => {}) => { let f!: Frame; for (let k = 0; k < n; k++) { f = frame(); each(f, k); } return f; };
  /** weiterlaufen, bis Karte und Blätter zur Ruhe gekommen sind */
  const rest = (each?: (f: Frame, k: number) => void): Frame => { let f!: Frame, calm = 0; for (let k = 0; k < 900 && calm < 45; k++) { f = frame(); each?.(f, k); calm = !f.dbg.flight && !(['chart', 'chartCut', 'plan', 'planCut'] as const).some((c) => svc.pending(c)) && !svc.chart?.under && !svc.chartCut?.under ? calm + 1 : 0; } return f; };
  const wheel = (dy: number, x = size.w * 0.42, y = size.h * 0.52) => live.handlers.get('wheel')!({ deltaY: dy, deltaMode: 0, offsetX: x, offsetY: y, ctrlKey: false, preventDefault() {}, stopPropagation() {} });
  const resize = (w: number, h: number) => { size = { w, h }; (globalOn.get('resize') as (e: unknown) => void)({}); };
  return { s, svc, live, painted, frame, run, rest, wheel, resize };
}

/** Ein Name steht ganz da: genau einmal, jeder Buchstabe innerhalb der Fläche gesetzt */
const written = (f: Frame): string => f.log.glyphs.map((g) => g.c).join('');
const spaceless = (t: string): string => t.replace(/ /g, '');
function whole(f: Frame, where: string): number {
  const line = written(f); let n = 0;
  expect(f.log.order, `${where}: Namen stehen über allen Blättern`).toMatch(/^b*t*$/);
  for (const a of f.names) {
    // Kasten um den Bogen: liegt er ganz im Bild, muss der ganze Name da sein
    const t = [-1, -0.5, 0, 0.5, 1].map((k) => Math.atan2(a.y - a.cy, a.x - a.cx) + k * a.half);
    const xs = t.map((q) => a.cx + Math.cos(q) * a.r), ys = t.map((q) => a.cy + Math.sin(q) * a.r), m = a.size;
    if (Math.min(...xs) < m || Math.max(...xs) > size.w - m || Math.min(...ys) < m || Math.max(...ys) > size.h - m) continue;
    // auf kleinen Blättern trägt ein enger Ring nur seine Ziffer („I“ steckt dann auch in „III“): dort zählt nur, dass sie da ist
    const times = line.split(spaceless(a.text)).length - 1;
    if (a.text.length > 3) expect(times, `${where}: „${a.text}“`).toBe(1); else expect(times, `${where}: „${a.text}“`).toBeGreaterThan(0);
    n++;
  }
  return n;
}

/** Sichtbarer Anteil jedes Blatts in der Bildmitte: springt nie, neue Blätter blenden über die alten */
function shares(f: Frame): Map<unknown, number> {
  const m = new Map<unknown, number>(); let rest = 1;
  for (const b of [...f.log.blits].reverse()) { const mid = b.x <= size.w / 2 && b.x + b.w >= size.w / 2 && b.y <= size.h / 2 && b.y + b.h >= size.h / 2 ? 1 : 0; const q = rest * b.a * mid; m.set(b.img, (m.get(b.img) ?? 0) + q); rest -= q; }
  return m;
}
function smooth() {
  let old: Map<unknown, number> | null = null, worst = 0;
  return { step(f: Frame) { const now = shares(f); if (old) for (const k of new Set([...old.keys(), ...now.keys()])) worst = Math.max(worst, Math.abs((now.get(k) ?? 0) - (old.get(k) ?? 0))); old = now; }, get worst() { return worst; } };
}

describe('Namen der Seekarte', () => {
  it('Ortskarte → mit dem Rad ganz hinaus: alle fünf Mächte, alle Ringe und Meere ganz, kein alter Ausschnitt bleibt liegen', () => {
    const m = open('local'), blend = smooth();
    m.rest();
    expect(m.s.debug().layer).toBe('local');
    for (let k = 0; k < 24; k++) { m.wheel(240); m.run(5, (f) => { blend.step(f); if (f.dbg.layer === 'world' && !f.dbg.flight) whole(f, `Rad ${k}`); }); }
    const f = m.rest((q) => { blend.step(q); if (!q.dbg.flight) whole(q, 'danach'); });
    expect(f.dbg.layer).toBe('world'); expect(f.dbg.zoom).toBeCloseTo(1, 3);
    for (const p of POWERS) expect(f.names.some((a) => a.text === p), p).toBe(true);
    expect(whole(f, 'Ruhe')).toBe(f.names.length);
    expect(f.names.length).toBe(NAMES.length);
    // in Ruhe liegt allein das Gesamtblatt da
    expect(m.svc.chartCut).toBeNull(); expect(f.log.blits.length).toBe(1); expect(f.log.blits[0].a).toBe(1);
    expect(blend.worst).toBeLessThan(0.2);
    m.s.dispose();
  });

  it('die gemalten Blätter tragen selbst keinen dieser Namen (sonst zerschnitte ihn jede Blattkante)', () => {
    const m = open('world');
    m.rest(); m.wheel(-500); m.rest(); m.wheel(-500); m.rest();
    expect(m.painted.length).toBeGreaterThanOrEqual(3);
    for (const c of m.painted) { const t = c.texts.join(''); for (const n of NAMES) expect(t).not.toContain(n); }
    m.s.dispose();
  });

  it('hinein und hinaus durch alle Stufen: jeder Name im Bild steht einmal und ganz da, kein Blatt springt auf oder weg', () => {
    const m = open('world'), blend = smooth();
    m.rest();
    let seen = 0, stufen = 0;
    const look = (f: Frame) => { blend.step(f); seen += whole(f, `${f.dbg.zoom.toFixed(2)}×`); };
    for (const dir of [-1, 1, -1, 1]) for (let k = 0; k < 14; k++) {
      // am Anschlag ginge es weiter in die Ortskarte: hier bleibt es auf der Seekarte
      if (dir > 0 || m.s.debug().zoom < MAP_ZOOM_MAX * 0.7) m.wheel(dir * (120 + (k % 3) * 60), size.w * (0.3 + 0.05 * k), size.h * 0.45);
      m.run(k % 4 === 0 ? 40 : 6, look); stufen++;
      expect(m.s.debug().layer).toBe('world');
    }
    const f = m.rest(look);
    expect(stufen).toBe(56); expect(seen).toBeGreaterThan(2000);
    expect(f.dbg.zoom).toBeCloseTo(1, 3); expect(m.svc.chartCut).toBeNull();
    expect(blend.worst).toBeLessThan(0.2);
    m.s.dispose();
  });

  it('nah heran deckt der scharfe Ausschnitt die ganze Ansicht, sein weicher Rand bleibt draußen', () => {
    const m = open('world');
    m.rest(); m.wheel(-420, 700, 300);
    const f = m.rest(), c = m.svc.chartCut!;
    expect(f.dbg.zoom).toBeGreaterThan(1.3); expect(c.a).toBe(1);
    const fx = c.view.w * 0.036, fy = c.view.h * 0.036, cam = f.dbg.cam;
    const x0 = size.w / 2 - (c.view.cx - cam.cx) * cam.s - c.view.w / 2, y0 = size.h / 2 - (c.view.cz - cam.cz) * cam.s - c.view.h / 2;
    expect(x0 + fx).toBeLessThanOrEqual(0.5); expect(y0 + fy).toBeLessThanOrEqual(0.5);
    expect(x0 + c.view.w - fx).toBeGreaterThanOrEqual(size.w - 0.5); expect(y0 + c.view.h - fy).toBeGreaterThanOrEqual(size.h - 0.5);
    m.s.dispose();
  });

  it('Fenstergröße ändern: die Karte bleibt ohne Lücke stehen, danach ist jeder Name ganz und die Vergrößerung dieselbe', () => {
    const m = open('world');
    m.rest();
    for (const [w, h] of [[900, 640], [1500, 700], [760, 560], [1180, 760]] as const) {
      m.resize(w, h);
      const f = m.rest((q) => { expect(q.log.blits.length, `${w}×${h}: Blatt liegt da`).toBeGreaterThan(0); whole(q, `${w}×${h}`); });
      expect(f.dbg.zoom).toBeCloseTo(1, 3);
      for (const p of POWERS) expect(f.names.some((a) => a.text === p), `${p} bei ${w}×${h}`).toBe(true);
      expect(whole(f, `${w}×${h} Ruhe`)).toBe(f.names.length);
      expect(m.svc.chart!.view.w).toBe(w); expect(m.svc.chart!.under).toBeNull();
    }
    // auch mitten in einer Vergrößerung
    m.wheel(-500); m.rest(); const z = m.s.debug().zoom;
    m.resize(1000, 700);
    const f = m.rest((q) => whole(q, 'nah, 1000×700'));
    expect(f.dbg.zoom).toBeCloseTo(z, 2);
    m.s.dispose();
  });

  it('kein Inselname überschreibt einen Macht-, Ring- oder Meeresnamen, und keiner steht auf dem Bild einer Großinsel', () => {
    const names = new Map(DEFS.map((d) => [d.name, d])), big = DEFS.filter((d) => d.mega);
    let checked = 0;
    for (const [w, h] of [[1180, 760], [1580, 940], [2300, 1300]] as const) {
      const m = open('world');
      m.resize(w, h); m.rest();
      for (const dy of [0, -60, -160, -260]) {
        if (dy) m.wheel(dy, w * 0.5, h * 0.5);
        m.rest(); m.live.log = { blits: [], glyphs: [], order: '' };
        const f = m.run(1), again = m.run(2), z = again.dbg.zoom, c = again.dbg.cam;
        const boxes = f.names.flatMap((a) => { if (a.kind === 'macht' && z >= 1.6) return []; const b = arcBoxes({ ...a, mid: Math.atan2(a.y - a.cy, a.x - a.cx), sp: 0, color: '', alpha: 1, halo: 1 }, []), out: number[][] = []; for (let k = 0; k < b.length; k += 4) out.push([a.text as never, ...b.slice(k, k + 4)]); return out; });
        for (const t of m.live.log.glyphs) {
          if (!names.has(t.c)) continue;
          const hw = (t.c.length * t.px! * 0.5) / 2;
          for (const [text, x0, y0, x1, y1] of boxes) expect(t.x + hw > x0 && t.x - hw < x1 && t.y > y0 && t.y - 10 < y1, `${w}×${h} bei ${z.toFixed(2)}×: „${t.c}“ auf „${text}“`).toBe(false);
          for (const i of big) { const q = i.r * c.s * 0.75, x = w / 2 - (i.x - c.cx) * c.s, y = h / 2 - (i.z - c.cz) * c.s; if (q > 7) expect(t.x + hw > x - q && t.x - hw < x + q && t.y > y - q && t.y - 10 < y + q, `${w}×${h} bei ${z.toFixed(2)}×: „${t.c}“ auf dem Bild von ${i.name}`).toBe(false); }
          checked++;
        }
      }
      m.s.dispose();
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('die Heimatstadt behält ihren Namen, auch wenn Schiff und Auftrag im Hafen liegen; kein Inselname steht auf diesen beiden Zeichen', () => {
    const names = new Set(DEFS.map((d) => d.name));
    for (const [w, h] of [[1180, 760], [1540, 900], [2300, 1300], [844, 390]] as const) {
      const m = open('world', 'ankerglueck'), home = DEFS.find((d) => d.id === 'ankerglueck')!;
      m.resize(w, h); m.rest();
      for (const dy of [0, -60, -120, -200]) {
        if (dy) m.wheel(dy, w * 0.5, h * 0.5);
        m.rest(); m.live.log = { blits: [], glyphs: [], order: '' };
        // Ring-, Macht- und Meeresnamen halten Abstand von der Heimatstadt: dort liegen Schiff, Aufträge und Banner übereinander
        if (!dy && w > 1000) { const f = m.run(1), c0 = f.dbg.cam, hx = w / 2 - (home.x - c0.cx) * c0.s, hy = h / 2 - (home.z - c0.cz) * c0.s; for (const a of f.names) for (let k = -1; k <= 1; k += 0.1) { const t = Math.atan2(a.y - a.cy, a.x - a.cx) + k * a.half; expect(Math.hypot(a.cx + Math.cos(t) * a.r - hx, a.cy + Math.sin(t) * a.r - hy), `${w}×${h}: „${a.text}“ am Hafen`).toBeGreaterThan(22); } m.live.log = { blits: [], glyphs: [], order: '' }; }
        const { cam: c, zoom } = m.run(3).dbg, where = `${w}×${h} bei ${zoom.toFixed(2)}×`, X = (x: number) => w / 2 - (x - c.cx) * c.s, Y = (z: number) => h / 2 - (z - c.cz) * c.s;
        const set = m.live.log.glyphs.filter((t) => names.has(t.c));
        const own = set.filter((t) => t.c === 'Ankerglück');
        expect(own.length, `${where}: Ankerglück`).toBeGreaterThan(0);
        for (const t of own) expect(Math.hypot(t.x - X(home.x), t.y - Y(home.z)), `${where}: Ankerglück nah an der Insel`).toBeLessThan(Math.max(90, home.r * c.s * 2 + 60));
        // Gesamtansicht: der Name steht höchstens 20 px neben dem Zeichen seiner Stadt (auch am Handy quer)
        if (!dy) for (const t of own) { const hw = (t.c.length * t.px! * 0.5) / 2, gx = Math.max(0, Math.abs(t.x - X(home.x)) - hw), gy = Math.max(0, t.y - 10 - Y(home.z), Y(home.z) - t.y); expect(Math.hypot(gx, gy) - 12 * Math.max(0.72, Math.min(1, (PLAYABLE_RADIUS * c.s) / 300)), `${where}: Abstand Name – Zeichen`).toBeLessThanOrEqual(20); }
        for (const [px, py] of [[X(home.x), Y(home.z)], [X(home.x + 60), Y(home.z + 420)]]) for (const t of set) {
          const hw = (t.c.length * t.px! * 0.5) / 2;
          expect(t.x + hw > px - 10 && t.x - hw < px + 10 && t.y > py - 10 && t.y - 10 < py + 10, `${where}: „${t.c}“ auf einem Zeichen`).toBe(false);
        }
      }
      m.s.dispose();
    }
  });

  it('der Zeiger eines versetzten Zeichens endet vor den Buchstaben eines Machtnamens', () => {
    const box = [100, 100, 112, 112];
    expect(leaderReach(140, 106, 106, 106, box)).toBe(25); // Ort unter dem Buchstaben: 3 px davor ist Schluss
    expect(leaderReach(140, 106, 80, 106, box)).toBeLessThan(26); // Ort dahinter: nicht hindurch
    expect(leaderReach(140, 140, 170, 180, box)).toBe(50); // freie Strecke: ganz
    expect(leaderReach(10, 10, 10, 10, box)).toBe(0);
  });

  it('die Plätze der Namen werden schon auf der Ortskarte gesucht, ein Name je Schritt: danach sucht das erste Bild der Seekarte nichts mehr', () => {
    const g = fakeCtx([]), sh = chartSheetOf(1733, 977, 1);
    // jeder Suchlauf geht die Inseln durch: gezählt wird, wer die Liste noch anfasst
    let reads = 0; const isles = new Proxy(chart.isles as object[], { get: (o, k) => { if (k === Symbol.iterator || k === 'map' || k === 'filter') reads++; return Reflect.get(o, k); } }), d = { ...chart, isles } as typeof chart;
    const steps: number[] = []; for (const _ of warmArcs(g, d, sh)) { steps.push(reads); void _; }
    expect(steps.length).toBe(chart.seas.filter((q) => q.name).length + chart.rings.length + chart.powers.length);
    const before = reads, names = chartArcs(g, d, { cx: 0, cz: 0, s: sh.base, w: 1733, h: 977 }, sh);
    expect(names.length).toBe(steps.length); expect(reads).toBe(before);
  });

  it('beim ruhigen Zoomen wandern die Namen ohne Sprung, in Ruhe stehen sie still', () => {
    const m = open('world');
    m.rest(); m.wheel(-300);
    const last = new Map<string, ChartArc | Frame['names'][number]>();
    let z = m.s.debug().zoom, worst = 0;
    const f = m.rest((q) => {
      const k = Math.abs(Math.log(q.dbg.zoom / z)); z = q.dbg.zoom;
      for (const a of q.names) { const o = last.get(a.text); if (o) worst = Math.max(worst, Math.abs(Math.log(a.size / o.size)) - k, k < 1e-6 ? Math.hypot(a.x - (o as typeof a).x, a.y - (o as typeof a).y) : 0); last.set(a.text, a); }
    });
    expect(f.dbg.zoom).toBeGreaterThan(1.2); expect(worst).toBeLessThan(0.2);
    m.s.dispose();
  });
});
