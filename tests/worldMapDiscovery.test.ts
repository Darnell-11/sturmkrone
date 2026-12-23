import { describe, expect, it } from 'vitest';
import { REGIONS, type IslandDef } from '../src/data/regions';
import { CLICK_SLOP, LABEL_ZOOM, LabelPlacer, MAP_EXTENT, MAP_ZOOM_MAX, dragEnd, dragMove, dragStart, labelShown, newDrag } from '../src/ui/mapView';
import { labelRank } from '../src/ui/map/chartLive';
import { chartSheetOf } from '../src/ui/map/chartArt';
import { anchorCam, clampCam, flightCam, planFromScreen, planToScreen, type Cam, type SheetBox } from '../src/ui/map/planView';
import { chartView } from './helpers/mapCanvas';
import {
  DISCOVERY, chartAround, chartLevel, chartOnLoad, chartToSave, cleanChart, discoverNear, isStartCharted, legacyDiscovered, seedStartCharts, type ChartZone,
} from '../src/world/mapDiscovery';
import { FAST_TRAVEL, findBerth, isTravelPort, travelCost, travelQuote, type TravelCtx } from '../src/world/fastTravel';
import { fleetSpawnPoint } from '../src/fleet/fleetFormation';
import { migrateSave } from '../src/core/save/migrations';
import { createSave, SAVE_VERSION } from '../src/core/save/types';

const ALL: IslandDef[] = REGIONS.flatMap((r) => r.islands);
const byId = (id: string) => ALL.find((i) => i.id === id)!;

// ---------- Kartenansicht: Umrechnung, Zoom, Verschieben, Klemmung ----------

describe('Weltkarte: Ansicht', () => {
  const W = 1144, H = 838;
  const box = (w: number, h: number): SheetBox => { const b = chartSheetOf(w, h, 1); return { cx: 0, cz: 0, sx: b.sx, sz: b.sz, base: b.base, max: MAP_ZOOM_MAX }; };

  it('Bildschirm und Welt sind ohne neue Objekte ineinander umrechenbar (x gespiegelt, +z oben)', () => {
    const v = { cx: 1200, cz: -800, s: 0.12, w: W, h: H }, s = { x: 0, y: 0 }, w = { x: 0, z: 0 };
    expect(planToScreen(v, 3000, 400, s)).toBe(s);
    expect(planFromScreen(v, s.x, s.y, w)).toBe(w);
    expect(w.x).toBeCloseTo(3000, 6);
    expect(w.z).toBeCloseTo(400, 6);
    planToScreen(v, v.cx + 100, v.cz, s);
    expect(s.x).toBeLessThan(W / 2);
    planToScreen(v, v.cx, v.cz + 100, s);
    expect(s.y).toBeLessThan(H / 2);
  });

  it('1× zeigt die ganze Welt; der Zoom bleibt zwischen 1× und 7×', () => {
    for (const [w, h] of [[W, H], [390, 760], [844, 341]]) {
      const b = box(w, h);
      expect(b.base * MAP_EXTENT * 2).toBeGreaterThanOrEqual(Math.min(w, h) * 0.98);
      expect(b.sx * b.base).toBeGreaterThanOrEqual(w / 2 - 1e-6);
      expect(b.sz * b.base).toBeGreaterThanOrEqual(h / 2 - 1e-6);
      expect(clampCam({ cx: 0, cz: 0, s: 99 }, w, h, b).s).toBeCloseTo(b.base * 7, 9);
      expect(clampCam({ cx: 0, cz: 0, s: 1e-9 }, w, h, b).s).toBeCloseTo(b.base, 9);
    }
  });

  it('Mausrad-Zoom hält den Weltpunkt unter dem Zeiger fest', () => {
    const b = box(W, H), c: Cam = clampCam({ cx: 3000, cz: 2000, s: b.base * 2 }, W, H, b);
    for (let i = 0; i < 4; i++) {
      const p = planFromScreen({ ...c, w: W, h: H }, 640, 380, { x: 0, z: 0 });
      c.s *= 1.25; anchorCam(c, W, H, 640, 380, p.x, p.z); clampCam(c, W, H, b);
      const q = planFromScreen({ ...c, w: W, h: H }, 640, 380, { x: 0, z: 0 });
      expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(1e-6);
    }
  });

  it('Verschieben lässt das Fenster nie über den Blattrand laufen (Desktop, Handy hoch und quer)', () => {
    for (const [w, h] of [[W, H], [390, 760], [844, 341]]) {
      const b = box(w, h);
      for (const z of [1, 2.5, 7]) for (const [x, y] of [[9e5, -9e5], [-9e5, 9e5], [1200, 900]]) {
        const c = clampCam({ cx: x, cz: y, s: b.base * z }, w, h, b);
        expect(Math.abs(c.cx) + w / 2 / c.s).toBeLessThanOrEqual(Math.max(b.sx, w / 2 / c.s) + 1e-6);
        expect(Math.abs(c.cz) + h / 2 / c.s).toBeLessThanOrEqual(Math.max(b.sz, h / 2 / c.s) + 1e-6);
        if (x === 1200 && z >= 2.5) { expect(c.cx).toBeCloseTo(1200, 6); expect(c.cz).toBeCloseTo(900, 6); }
      }
    }
  });

  it('Flug zwischen Seekarte und Ortskarte: Anfang und Ende treffen genau, der Maßstab wächst gleichmäßig, die Insel wandert geradeaus', () => {
    const a: Cam = { cx: 0, cz: 0, s: 0.03 }, b: Cam = { cx: 4010, cz: -2990, s: 2.4 }, f = { x: 4000, z: -3000 }, o: Cam = { cx: 0, cz: 0, s: 1 };
    flightCam(a, b, f, 0, o); expect(o.cx).toBeCloseTo(a.cx, 6); expect(o.cz).toBeCloseTo(a.cz, 6); expect(o.s).toBeCloseTo(a.s, 9);
    flightCam(a, b, f, 1, o); expect(o.cx).toBeCloseTo(b.cx, 6); expect(o.cz).toBeCloseTo(b.cz, 6); expect(o.s).toBeCloseTo(b.s, 9);
    const at = (k: number) => planToScreen({ ...flightCam(a, b, f, k, o), w: W, h: H }, f.x, f.z, { x: 0, y: 0 });
    const p0 = at(0), p1 = at(1);
    let s0 = 0;
    for (let k = 0; k <= 1.0001; k += 0.1) { const p = at(k); expect(p.x).toBeCloseTo(p0.x + (p1.x - p0.x) * k, 5); expect(p.y).toBeCloseTo(p0.y + (p1.y - p0.y) * k, 5); expect(o.s).toBeGreaterThan(s0); s0 = o.s; }
  });

  it('Bis 5 Pixel ist es ein Klick (Insel wählen), darüber ein Verschieben – auch wenn der Zeiger zurückkehrt', () => {
    const d = newDrag(), step = { dx: 0, dy: 0 };
    dragStart(d, 100, 100);
    expect(dragMove(d, 103, 104, step)).toBe(false); // genau 5 px
    expect(step.dx).toBe(0);
    expect(dragEnd(d)).toBe(true);
    dragStart(d, 100, 100);
    expect(dragMove(d, 104, 104, step)).toBe(true); // 5,66 px
    expect(step.dx).toBe(4); // vom Berührungspunkt an
    expect(dragMove(d, 100, 100, step)).toBe(true);
    expect(dragEnd(d)).toBe(false);
    expect(CLICK_SLOP).toBe(5);
  });
});

// ---------- Semantischer Zoom: Beschriftung ohne Überlappung ----------

describe('Weltkarte: Beschriftung', () => {
  it('Unter 1,15× erscheinen nur Städte, Festungen und das Hauptquartier; ab 1,15× alle', () => {
    expect(labelShown(3, 0.65)).toBe(true);
    expect(labelShown(2, 1.14)).toBe(false);
    expect(labelShown(1, 1.14)).toBe(false);
    expect(labelShown(2, LABEL_ZOOM)).toBe(true);
    expect(labelShown(1, 4.5)).toBe(true);
    expect(labelRank(byId('ankerglueck'))).toBe(3);
    expect(labelRank(byId('nebelhafen'))).toBe(2);
    expect(labelRank(byId('muschelruh'))).toBe(1);
  });

  it('Gesetzte Rechtecke überlappen sich nie', () => {
    const p = new LabelPlacer(16);
    expect(p.tryPlace(0, 0, 50, 12)).toBe(true);
    expect(p.tryPlace(40, 5, 90, 17)).toBe(false);
    expect(p.tryPlace(53, 0, 100, 12)).toBe(true);
    expect(p.tryPlace(0, 15, 50, 27)).toBe(true);
    for (let i = 0; i < 40; i++) p.tryPlace(i * 3, i * 2, i * 3 + 30, i * 2 + 12);
    expect(p.n).toBeLessThanOrEqual(16);
  });

  it('Alle Inselnamen der Welt in jeder Zoomstufe: kein Paar überlappt, sichtbar ist genau, was der Zoom erlaubt', () => {
    const W = 1144, H = 838;
    const sorted = ALL.slice().sort((a, b) => labelRank(b) - labelRank(a) || b.r - a.r);
    for (const zoom of [1, 1.15, 2, 4.5]) {
      const q0 = chartView(W, H, zoom, 0, 300), v = { cx: q0.cx, cz: q0.cz, s: q0.scale, w: W, h: H };
      const p = new LabelPlacer(400);
      const s = { x: 0, y: 0 };
      let shown = 0;
      for (const i of sorted) {
        if (!labelShown(labelRank(i), zoom)) continue;
        planToScreen(v, i.x, i.z, s);
        if (s.x < -80 || s.x > W + 80 || s.y < -60 || s.y > H + 60) continue;
        const w = i.name.length * 6.6, y = s.y - i.r * v.s * 1.3 - 6;
        if (p.tryPlace(s.x - w / 2, y - 12, s.x + w / 2, y + 3)) shown++;
      }
      const r: number[] = [], q: number[] = [];
      for (let a = 0; a < p.n; a++) for (let b = a + 1; b < p.n; b++) {
        p.at(a, r); p.at(b, q);
        const overlap = r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1];
        expect(overlap).toBe(false);
      }
      expect(shown).toBeGreaterThan(zoom < LABEL_ZOOM ? 3 : 10);
    }
  });
});

// ---------- Entdeckung ----------

describe('Entdeckung und Kartierung', () => {
  const secrets = ALL.filter((i) => i.uncharted);

  it('Es gibt genau sieben Geheim-Inseln (vier seit 4.3B, drei seit 4.5C); keine ist von Anfang an kartiert', () => {
    expect(secrets).toHaveLength(7);
    for (const s of secrets) expect(isStartCharted(s)).toBe(false);
  });

  it('Start: Ankerglück und alles bis 3 050 m (seit 4.5C entzerrt, dieselben Inseln wie früher bis 2 400 m) sind kartiert, der Rest zeigt Umrisse, Geheim-Inseln nichts', () => {
    const known = new Set<string>();
    seedStartCharts(ALL, known);
    expect(known.has('ankerglueck')).toBe(true);
    for (const i of ALL) {
      const lvl = chartLevel(i, known);
      if (i.uncharted) expect(lvl).toBe('hidden');
      else if (Math.hypot(i.x, i.z) <= DISCOVERY.startRadius) expect(lvl).toBe('known');
      else expect(lvl).toBe('outline');
    }
    expect(ALL.some((i) => chartLevel(i, known) === 'outline')).toBe(true);
  });

  it('Normale Inseln werden ab 1 600 m Küstenabstand entdeckt, Geheim-Inseln erst ab 1 400 m', () => {
    const far = ALL.find((i) => !i.uncharted && Math.hypot(i.x, i.z) > 6000)!;
    const out: string[] = [];
    const known = new Set<string>();
    const dir = { x: far.x / Math.hypot(far.x, far.z), z: far.z / Math.hypot(far.x, far.z) };
    const at = (gap: number) => ({ x: far.x - dir.x * (far.r + gap), z: far.z - dir.z * (far.r + gap) });
    let p = at(1650);
    discoverNear([far], known, p.x, p.z, 1, out);
    expect(known.has(far.id)).toBe(false);
    p = at(1590);
    expect(discoverNear([far], known, p.x, p.z, 1, out)).toBe(1);
    expect(out).toEqual([far.id]);
    // die Liste wird wiederverwendet (kein neues Feld)
    expect(discoverNear([far], known, p.x, p.z, 1, out)).toBe(0);
    expect(out).toHaveLength(0);

    const sec = secrets[0];
    const sk = new Set<string>();
    const sd = { x: sec.x / Math.hypot(sec.x, sec.z), z: sec.z / Math.hypot(sec.x, sec.z) };
    const sp = (gap: number) => ({ x: sec.x - sd.x * (sec.r + gap), z: sec.z - sd.z * (sec.r + gap) });
    let q = sp(1500);
    discoverNear([sec], sk, q.x, q.z, 1.25, out); // Ausguck hilft bei Geheim-Inseln nicht
    expect(sk.has(sec.id)).toBe(false);
    q = sp(1390);
    discoverNear([sec], sk, q.x, q.z, 1, out);
    expect(sk.has(sec.id)).toBe(true);
    expect(DISCOVERY.near).toBe(1600);
    expect(DISCOVERY.secret).toBe(1400);
  });

  it('Anlegen oder Leuchtfeuer kartiert 3 200 m rundum – Geheim-Inseln bleiben verborgen', () => {
    const port = ALL.find((i) => i.kind === 'harbor' && Math.hypot(i.x, i.z) > 4000)!;
    const known = new Set<string>(), zones: ChartZone[] = [], out: string[] = [];
    chartAround(ALL, known, zones, port, out);
    expect(known.has(port.id)).toBe(true);
    expect(zones).toHaveLength(1);
    expect(zones[0].r).toBe(port.r + DISCOVERY.harborChart);
    for (const i of ALL) {
      const gap = Math.hypot(i.x - port.x, i.z - port.z) - i.r - port.r;
      if (i.uncharted) expect(known.has(i.id)).toBe(false);
      else if (gap <= 3200) expect(known.has(i.id)).toBe(true);
      else if (gap > 3300) expect(known.has(i.id)).toBe(false);
    }
    // nochmals: keine doppelte Zone, nichts Neues
    expect(chartAround(ALL, known, zones, port, out)).toBe(0);
    expect(zones).toHaveLength(1);
    // auch mit allen Geheim-Inseln im Umkreis bleiben sie verborgen
    for (const s of secrets) { chartAround(ALL, known, zones, { ...s, uncharted: false, id: `x-${s.id}`, kind: 'lighthouse' }, out); expect(known.has(s.id)).toBe(false); }
  });

  it('Spielstand-Daten: säubern, sortiert speichern, kaputte Einträge fallen weg', () => {
    const c = cleanChart({ islands: ['a', 'a', 7, '', 'b'], zones: [{ src: 'h', x: 1.4, z: 2.6, r: 3300 }, { src: 'h', x: 0, z: 0, r: 1 }, { src: 'k', x: NaN, z: 0, r: 5 }, 'x'] });
    expect(c.islands).toEqual(['a', 'b']);
    expect(c.zones).toEqual([{ src: 'h', x: 1, z: 3, r: 3300 }]);
    expect(chartToSave(new Set(['z', 'a']), c.zones)).toEqual({ islands: ['a', 'z'], zones: [{ src: 'h', x: 1, z: 3, r: 3300 }] });
    expect(cleanChart(null)).toEqual({ islands: [], zones: [] });
  });
});

// ---------- Schnellreise ----------

describe('Seekarten-Schnellreise', () => {
  const port = ALL.find((i) => i.kind === 'harbor' && Math.hypot(i.x, i.z) > 3000)!;
  const base = (o: Partial<TravelCtx> = {}): TravelCtx => ({
    dest: port, discovered: true, from: { x: 0, z: 0 }, standing: 10, tariff: 1, blockade: false, inCombat: false, inStorm: false, heat: 0, hunted: false,
    cargoUnits: 0, sailing: true, gold: 100000, provisions: 10, ...o,
  });

  it('Frei: Gold und Proviant wachsen mit der Strecke, der Hafen-Tarif wirkt aufs Gold', () => {
    const q = travelQuote(base());
    expect(q.ok).toBe(true);
    expect(q.lock).toBeNull();
    expect(q.reasons).toEqual([]);
    const near = travelCost(1000, 1), far = travelCost(8000, 1);
    expect(far.gold).toBeGreaterThan(near.gold);
    expect(far.provisions).toBeGreaterThan(near.provisions);
    expect(travelCost(8000, 1.35).gold).toBeGreaterThan(far.gold);
    expect(travelCost(8000, 0.8).gold).toBeLessThan(far.gold);
    expect(travelCost(0, 1)).toEqual({ gold: FAST_TRAVEL.minGold, provisions: FAST_TRAVEL.minProvisions });
  });

  it('Gesperrt bei Blockade, Kampf, Handelsfracht, Sturm, Fahndung und Verfemung – mit deutschem Hinweis', () => {
    const cases: [Partial<TravelCtx>, string, RegExp][] = [
      [{ blockade: true }, 'blockade', /Blockade/],
      [{ inCombat: true }, 'combat', /Kampf/],
      [{ cargoUnits: 3 }, 'cargo', /Handelsware/],
      [{ inStorm: true }, 'storm', /Sturm/],
      [{ heat: FAST_TRAVEL.heatLock }, 'wanted', /Fahndung/],
      [{ hunted: true }, 'wanted', /Fahndung/],
      [{ standing: -60 }, 'standing', /verfemt/],
      [{ discovered: false }, 'undiscovered', /entdeckt/],
      [{ sailing: false }, 'notSailing', /Schiff/],
      [{ gold: 0 }, 'gold', /Gold/],
      [{ provisions: 0 }, 'provisions', /Proviant/],
    ];
    for (const [o, lock, text] of cases) {
      const q = travelQuote(base(o));
      expect(q.ok, lock).toBe(false);
      expect(q.lock).toBe(lock);
      expect(q.reasons.join(' ')).toMatch(text);
    }
    // Ansehen −59 reicht noch
    expect(travelQuote(base({ standing: -59 })).ok).toBe(true);
    // mehrere Sperren werden alle genannt
    expect(travelQuote(base({ inCombat: true, cargoUnits: 1, blockade: true })).reasons).toHaveLength(3);
  });

  it('Nur Häfen und Städte sind Ziele', () => {
    expect(isTravelPort('harbor')).toBe(true);
    expect(isTravelPort('town')).toBe(true);
    for (const k of ['camp', 'lighthouse', 'marinefort', 'citadel', 'quiet'] as const) expect(isTravelPort(k)).toBe(false);
    const camp = ALL.find((i) => i.kind === 'camp')!;
    expect(travelQuote(base({ dest: camp })).lock).toBe('noPort');
  });

  it('Anlegeplatz: offenes Wasser seewärts der Stegspitze, Bug zum Hafen', () => {
    const isl = { x: 1000, z: 2000, r: 80 };
    const pier = { ax: 1000, az: 2080, bx: 1000, bz: 2150, hw: 3 };
    const out = { x: 0, z: 0, heading: 0 };
    // Wasser frei, wenn mindestens 45 m vom Steg und 60 m von der Küste
    const clear = (x: number, z: number) => Math.hypot(x - isl.x, z - isl.z) > isl.r + 60 && Math.hypot(x - pier.bx, z - pier.bz) > 45;
    const b = findBerth(isl, [pier], 50, clear, out)!;
    expect(b).not.toBeNull();
    expect(clear(b.x, b.z)).toBe(true);
    expect(b.z).toBeGreaterThan(pier.bz);
    const toIsland = Math.atan2(isl.x - b.x, isl.z - b.z);
    expect(Math.abs(b.heading - toIsland)).toBeLessThan(1e-9);
    expect(findBerth(isl, [pier], 50, () => false, out)).toBeNull();
  });

  it('Begleitschiffe laufen nach der Reise mit mehr als 45 m Abstand zu allen Stegen aus', () => {
    const flag = { x: 0, z: 0, heading: 0, L: 40, W: 10 };
    const own = { L: 30, W: 8 };
    // ein Steg genau dort, wo Backbord-Flanke und Nachhut lägen
    const piers = [{ ax: -60, az: -80, bx: 60, bz: -80, hw: 3 }, { ax: -40, az: -20, bx: 40, bz: -20, hw: 3 }];
    const dist = (x: number, z: number, p: (typeof piers)[number]) => {
      const t = Math.max(0, Math.min(1, ((x - p.ax) * (p.bx - p.ax) + (z - p.az) * (p.bz - p.az)) / ((p.bx - p.ax) ** 2 + (p.bz - p.az) ** 2)));
      return Math.hypot(x - (p.ax + t * (p.bx - p.ax)), z - (p.az + t * (p.bz - p.az))) - p.hw - own.W / 2;
    };
    const free = (x: number, z: number) => piers.every((p) => dist(x, z, p) > FAST_TRAVEL.arrivalClear);
    for (let idx = 0; idx < 3; idx++) {
      const pt = { x: 0, z: 0 };
      expect(fleetSpawnPoint('keil', idx, flag, own, free, pt)).toBe(true);
      for (const p of piers) expect(dist(pt.x, pt.z, p)).toBeGreaterThan(45);
    }
  });
});

// ---------- Spielstand Version 19 ----------

describe('Spielstand: Weltkarte (Version 19)', () => {
  it('Ein Stand der Version 18 übernimmt besuchte und eroberte Inseln als entdeckt', () => {
    const s = createSave('Test', 'pirat', 't', 1) as unknown as Record<string, any>;
    s.version = 18;
    delete s.world.chart;
    delete s.world.seaEvents;
    s.progress.flags = { seen_nebelhafen: true, loot_kraehenfels: true, raidwon_koenigshafen: true, disc: ['moewennest'], quest_x: true };
    s.progress.conquest = { eisenfels: { islandId: 'eisenfels' } };
    const r = migrateSave(s, 't');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(18);
    expect(r.data.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(19);
    for (const id of ['nebelhafen', 'kraehenfels', 'koenigshafen', 'moewennest', 'eisenfels']) expect(r.data.world.chart!.islands).toContain(id);
    expect(r.data.world.chart!.islands).not.toContain('x');
    expect(r.data.world.chart!.zones).toEqual([]);
  });

  it('Ein früher Stand der Version 19 ohne Karte bekommt sie; eine gespeicherte Karte bleibt erhalten', () => {
    const s = createSave('Test', 'pirat', 't', 1) as unknown as Record<string, any>;
    delete s.world.chart;
    s.progress.flags = { seen_banda: true };
    const r = migrateSave(s, 't');
    expect(r.ok && r.data.world.chart!.islands).toEqual(['banda']);
    const t = createSave('Test', 'pirat', 't', 1);
    t.world.chart = { islands: ['knochenriff', 'nebelhafen'], zones: [{ src: 'nebelhafen', x: 10, z: 20, r: 3240 }] };
    const r2 = migrateSave(JSON.parse(JSON.stringify(t)), 't');
    expect(r2.ok && r2.data.world.chart).toEqual(t.world.chart);
    expect(legacyDiscovered({ flags: { beat_x: true, crystal_y: true, seen_z: false } }).sort()).toEqual(['x', 'y']);
    expect(chartOnLoad(undefined, undefined)).toEqual({ islands: [], zones: [] });
  });
});

// ---------- Mehr-Bild-Spawning normaler Feindschiffe ----------

describe('Feindschiffe entstehen ohne Ruckler', () => {
  it('Patrouillen, Jäger und Kopfgeldjäger laufen über die Warteschlange; Texturen werden Bild für Bild hochgeladen', async () => {
    const { readFileSync } = await import('node:fs');
    const naval = readFileSync(new URL('../src/naval/naval.ts', import.meta.url), 'utf8');
    expect(naval).toContain('if (this.pendingSpawns < 2) this.queueEnemy(p.x, p.z);');
    expect(naval).toContain("this.queueEnemy(p.x, p.z, 'jaeger', undefined, pick, true,");
    expect(naval).toContain('const ship = yield* Ship.buildSteps(this.scene, tier, look, foe,');
    expect(naval).toContain('yield* this.uploadSteps(ship);');
    expect(naval).toContain("if (tu.upload(t)) yield 'gpu';");
    expect(naval).toContain("if (r.value === 'gpu' || r.value === 'wait' || performance.now() - t0 >= NavalSystem.SPAWN_BUILD_MS) return;");
    // halbe Aufträge werden beim Leeren der See verworfen
    expect(naval.replace(/\r/g, '')).toMatch(/clear\(\) \{\n {4}this\.dropSpawns\(\);/);
  });

  it('Segeltexturen gleicher Optik sind geteilt und werden mit dem letzten Segel freigegeben', async () => {
    const { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } = await import('three');
    const { cachedSailTexture, sailCacheStats } = await import('../src/render/textures');
    const { disposeObject } = await import('../src/render/dispose');
    let made = 0, disposed = 0;
    const make = () => { made++; const t = new CanvasTexture(undefined as unknown as HTMLCanvasElement); t.addEventListener('dispose', () => disposed++); return t; };
    const a = cachedSailTexture('test|weiß|1', make), b = cachedSailTexture('test|weiß|1', make), c = cachedSailTexture('test|weiß|2', make);
    expect(a).toBe(b);
    expect(c).not.toBe(a);
    expect(made).toBe(2);
    expect(a.userData.staticCanvas).toBe(true);
    const base = sailCacheStats();
    const ma = new Mesh(new PlaneGeometry(), new MeshBasicMaterial({ map: a }));
    const mb = new Mesh(new PlaneGeometry(), new MeshBasicMaterial({ map: b }));
    disposeObject(ma);
    disposeObject(ma); // zweimal abbauen zählt nur einmal
    expect(disposed).toBe(0);
    disposeObject(mb);
    expect(disposed).toBe(1);
    expect(sailCacheStats().entries).toBe(base.entries - 1);
  });
});
