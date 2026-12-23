// 6.0 · Genauigkeit der Ortskarten: Der gezeichnete Plan wird gegen die Welt gemessen, in der man läuft – Bauten gegen Kollider, Höhen und Küste gegen die
// Laufhöhe, Stege gegen die Liegeplätze, Zeichen gegen Weltkoordinaten, und das gemalte Blatt (Zeichenbefehle) gegen die Lage der Zeichen darüber.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { recordedIds, planSourceOf, MAP_ISLANDS } from './helpers/mapPlan';
import { buildAnkerOffline } from './helpers/ankerBuild';
import { fakeCtx } from './helpers/mapCanvas';
import { makePlan, partKind, type IslandPlan, type PlanSource } from '../src/ui/map/islandPlan';
import { paintPlan, sheetOf } from '../src/ui/map/planArt';
import { planFromScreen, planToScreen, planZoomMax } from '../src/ui/map/planView';
import { drawPlanLive, planHit, type PlanLive } from '../src/ui/map/planLive';
import { coastK, type Blocker } from '../src/world/islandGround';
import { harborMasterPose } from '../src/fleet/harborMasterSpot';
import { RIFT_LOOK } from '../src/world/megaRifts';
import { pointAt, polyLength, riftHalf, riftNeck } from '../src/world/riftMath';
import { SITES } from '../src/data/settlements';
import { bankAt } from '../src/ui/map/ink';
import { TOWN_NPCS } from '../src/data/quests';

// 14 gebaute Inseln und gemalte Blätter (das erste rechnet auch das Papier): neben anderer Last reichen 30 s nicht immer
vi.setConfig({ testTimeout: 120000 });

const inside = (p: ArrayLike<number>, x: number, z: number): boolean => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
const toEdge = (p: ArrayLike<number>, x: number, z: number, closed = true): number => { let m = 1e9; for (let i = 0; i + (closed ? 0 : 2) < p.length; i += 2) { const j = (i + 2) % p.length, ex = p[j] - p[i], ez = p[j + 1] - p[i + 1], t = Math.max(0, Math.min(1, ((x - p[i]) * ex + (z - p[i + 1]) * ez) / (ex * ex + ez * ez || 1))); m = Math.min(m, Math.hypot(x - p[i] - ex * t, z - p[i + 1] - ez * t)); } return m; };
/** Abstand eines Punkts zu einem Kollider (0 = darin) */
const toBlocker = (b: Blocker, x: number, z: number): number => {
  const dx = x - b.x, dz = z - b.z;
  if (b.hw === undefined || b.hd === undefined) return Math.max(0, Math.hypot(dx, dz) - b.r);
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.hw), Math.max(0, Math.abs(dx * s + dz * c) - b.hd));
};
const mid = (p: readonly number[]): [number, number] => { let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; } return [x / (p.length / 2), z / (p.length / 2)]; };

const HM = harborMasterPose();
const src = new Map<string, PlanSource>(), plans = new Map<string, IslandPlan>();
beforeAll(() => {
  for (const id of recordedIds()) { src.set(id, planSourceOf(id)); plans.set(id, makePlan(src.get(id)!)); }
  const a = planSourceOf('ankerglueck', buildAnkerOffline().sink.blockers);
  src.set('ankerglueck', a); plans.set('ankerglueck', makePlan(a));
}, 240000);

describe('Ortskarte: gezeichnete Bauten gegen die Kollider der gebauten Welt', () => {
  it('jeder begehungssperrende Bau steht auf dem Plan: 0 fehlende, 0 verschobene (Toleranz 0,3 m)', () => {
    let n = 0;
    for (const [id, p] of plans) {
      const def = src.get(id)!.def;
      for (const b of src.get(id)!.walk.blockers) {
        if (b.hw === undefined || Math.min(b.hw, b.hd!) < 1.6 || p.rifts.some((f) => toEdge(f.pts, b.x - def.x, b.z - def.z, false) < f.w * 0.5 + 3.4)) continue;
        const x = b.x - def.x, z = b.z - def.z, off = Math.min(...p.buildings.map((q) => (inside(q.poly, x, z) ? 0 : toEdge(q.poly, x, z))), ...p.walls.map((w) => Math.max(0, toEdge(w.pts, x, z, false) - w.hw)), ...p.crags.map((q) => (inside(q, x, z) ? 0 : toEdge(q, x, z))));
        expect(off, `${id}: Bau bei ${x.toFixed(1)}/${z.toFixed(1)}`).toBeLessThan(0.3);
        n++;
      }
    }
    expect(n).toBeGreaterThan(110);
  });

  it('kein erfundener Bau: unter jedem gezeichneten Haus der Inseln steht ein Kollider; in Ankerglück stehen die Hauswände auf der gezeichneten Kante', () => {
    for (const [id, p] of plans) {
      const s = src.get(id)!, B = s.walk.blockers;
      if (id !== 'ankerglueck') {
        // (Zelt und Holzturm sind innen hohl: bei ihnen steht der Kollider an der Ecke des Grundrisses)
        for (const q of p.buildings) { const [x, z] = mid(q.poly); expect(Math.min(...B.map((b) => Math.min(toBlocker(b, x + s.def.x, z + s.def.z), toBlocker(b, q.poly[0] + s.def.x, q.poly[1] + s.def.z)))), `${id} ${q.kind}`).toBeLessThan(0.3); }
        continue;
      }
      // Stadthäuser haben Wand-Kollider: Mitte jeder Hauskante höchstens 0,9 m von einer Wand (Türen und offene Hallen ausgenommen)
      let edges = 0, on = 0;
      for (const q of p.buildings) {
        if (q.round || q.kind === 'markt' || q.kind === 'tor' || q.kind === 'kran') continue;
        for (let i = 0; i < q.poly.length; i += 2) { const j = (i + 2) % q.poly.length, x = (q.poly[i] + q.poly[j]) / 2 + s.def.x, z = (q.poly[i + 1] + q.poly[j + 1]) / 2 + s.def.z; edges++; if (B.some((b) => toBlocker(b, x, z) < 0.9)) on++; }
      }
      expect(edges).toBeGreaterThan(300);
      expect(on / edges).toBeGreaterThan(0.9);
    }
  });

  it('gezeichnete Grundrisse haben die Größe ihres Kolliders (auch wo der Inselbau ein anderes Haus hinstellt), gestufte Bauten erscheinen einmal', () => {
    let n = 0;
    for (const [id, p] of plans) {
      if (id === 'ankerglueck') continue;
      const s = src.get(id)!, boxes = s.walk.blockers.filter((b) => b.hw !== undefined && Math.min(b.hw, b.hd!) >= 1.6), seen = new Set<string>();
      for (const q of p.buildings) {
        if (q.poly.length !== 8) continue;
        const [cx, cz] = mid(q.poly), here = boxes.filter((b) => Math.hypot(b.x - s.def.x - cx, b.z - s.def.z - cz) < 0.05);
        if (!here.length) continue;
        const A = Math.hypot(q.poly[2] - q.poly[0], q.poly[3] - q.poly[1]) * Math.hypot(q.poly[4] - q.poly[2], q.poly[5] - q.poly[3]), key = `${cx.toFixed(1)}|${cz.toFixed(1)}`;
        expect(A / Math.max(...here.map((b) => 4 * b.hw! * b.hd!)), `${id} ${q.kind} bei ${key}`).toBeCloseTo(1, 1);
        expect(seen.has(key), `${id}: ${key} doppelt`).toBe(false);
        seen.add(key); n++;
      }
    }
    expect(n).toBeGreaterThan(300);
  });

  it('Fels ist Fels, Baum ist Baum: die Art kommt vom Baustein des Inselbaus, nicht von der Form seines Kolliders', () => {
    const rock = /^(klippe|basalt|brocken|fels|hoehle)/, tree = /^(kiefer|laubbaum|tanne|totbaum|kokospalme|frangipani|zypresse|dschungelbaum)/;
    expect([partKind('klippe_b'), partKind('kiefer'), partKind('seemauer'), partKind('trockenmauer'), partKind('fass')]).toEqual([null, null, null, null, null]);
    expect([partKind('haus_b'), partKind('kapelle'), partKind('leuchtturm'), partKind('leuchtturm_ruine'), partKind('zelt'), partKind('speicher_ost')]).toEqual(['haus', 'kirche', 'leuchtturm', 'ruine', 'huette', 'lager']);
    let houses = 0, cliffs = 0, trees = 0;
    for (const [id, p] of plans) {
      if (id === 'ankerglueck') continue;
      const s = src.get(id)!, B = s.walk.blockers.filter((b) => !p.rifts.some((f) => toEdge(f.pts, b.x - s.def.x, b.z - s.def.z, false) < f.w * 0.5 + 3.4));
      // kein Dach auf einer Klippe, einem Baum oder einer Mauer
      for (const q of p.buildings) {
        const [x, z] = mid(q.poly), here = B.filter((b) => b.part && Math.hypot(b.x - s.def.x - x, b.z - s.def.z - z) < 0.05);
        if (!here.length) continue;
        expect(here.some((b) => partKind(b.part!) !== null), `${id}: ${q.kind} auf ${here[0].part}`).toBe(true);
        houses++;
      }
      // jede größere Klippenscheibe liegt in einem gezeichneten Felsstück (höchstens 1 m daneben), jeder Baum steht als Baum darauf
      for (const b of B) {
        if (!b.part || !rock.test(b.part) || b.hw === undefined || Math.min(b.hw, b.hd!) < 0.9) continue;
        const x = b.x - s.def.x, z = b.z - s.def.z;
        expect(Math.min(...p.crags.map((q) => (inside(q, x, z) ? 0 : toEdge(q, x, z)))), `${id}: ${b.part} bei ${x.toFixed(1)}/${z.toFixed(1)}`).toBeLessThan(1);
        cliffs++;
      }
      expect(p.trees.length / 3, id).toBeGreaterThanOrEqual(B.filter((b) => b.part && tree.test(b.part)).length);
      trees += p.trees.length / 3;
    }
    expect(houses).toBeGreaterThan(300); expect(cliffs).toBeGreaterThan(5000); expect(trees).toBeGreaterThan(3000);
  }, 60000);

  it('Küste, Höhen und Stege stimmen mit der Laufwelt überein', () => {
    for (const [id, p] of plans) {
      const s = src.get(id)!, def = s.def;
      // Umriss = Küstenfaktor der Kollision
      for (let k = 0; k < p.coast.length; k += 14) { const x = p.coast[k], z = p.coast[k + 1]; expect(Math.hypot(x, z)).toBeCloseTo(s.walk.r * coastK(s.walk.coast, Math.atan2(z, x)), 1); }
      // Höhenraster = Laufhöhe an derselben Weltstelle
      const cell = (p.R * 2) / (p.n - 1);
      for (let j = 3; j < p.n; j += 11) for (let i = 3; i < p.n; i += 11) { const y = s.height(def.x + p.R - i * cell, def.z + p.R - j * cell), v = p.h[j * p.n + i]; if (Number.isFinite(y)) expect(v).toBeCloseTo(y, 4); else expect(v).toBe(-99); }
      expect(p.piers.length, id).toBe(s.piers.length);
      p.piers.forEach((q, k) => { expect(q[2] + def.x).toBeCloseTo(s.piers[k].bx, 6); expect(q[3] + def.z).toBeCloseTo(s.piers[k].bz, 6); });
    }
  });
});

describe('Ortskarte: Dienste und Bewohner stehen im richtigen gezeichneten Haus', () => {
  it('Wirt in der Taverne, Schmiedin in der Schmiede, Hafenmeister auf dem Hauptsteg; alle anderen auf festem Boden', () => {
    const p = plans.get('ankerglueck')!, cell = (p.R * 2) / (p.n - 1);
    const houseAt = (x: number, z: number) => p.buildings.filter((b) => inside(b.poly, x, z)).map((b) => b.kind);
    const onPier = (x: number, z: number) => p.piers.some((q) => toEdge([q[0], q[1], q[2], q[3]], x, z, false) <= q[4] + 0.4);
    const at = (id: string) => TOWN_NPCS.find((n) => n.id === id)!;
    expect(houseAt(at('wirt').x, at('wirt').z)).toContain('taverne');
    expect(houseAt(at('grete').x, at('grete').z)).toContain('schmiede');
    for (const n of [...TOWN_NPCS, { id: 'hafenmeister', ...HM }]) {
      const y = p.h[Math.round((p.R - n.z) / cell) * p.n + Math.round((p.R - n.x) / cell)];
      expect(y > 0.3 || onPier(n.x, n.z), n.id).toBe(true);
    }
  });
});

describe('Ortskarte: gemaltes Blatt und lebende Zeichen liegen deckungsgleich', () => {
  /** Mittelpunkte aller gefüllten Flächen, die `paintPlan` zeichnet */
  function painted(p: IslandPlan, w: number, h: number): { fills: [number, number][]; s: number; cx: number; cz: number } {
    const fills: [number, number][] = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, tx = 0, ty = 0;
    const stack: [number, number][] = [], pt = (x: number, y: number) => { x += tx; y += ty; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    const base = fakeCtx([]);
    const rec: Record<string, unknown> = {
      save: () => { stack.push([tx, ty]); }, restore: () => { [tx, ty] = stack.pop() ?? [0, 0]; }, translate: (x: number, y: number) => { tx += x; ty += y; },
      beginPath: () => { x0 = y0 = 1e9; x1 = y1 = -1e9; }, moveTo: pt, lineTo: pt, arc: (x: number, y: number, r: number) => { pt(x - r, y - r); pt(x + r, y + r); },
      fill: () => { if (x1 > x0) fills.push([(x0 + x1) / 2, (y0 + y1) / 2]); },
      createImageData: (a: number, b: number) => ({ width: a, height: b, data: new Uint8ClampedArray(a * b * 4) }),
    };
    const g = new Proxy(base, { get: (o, k: string) => (k in rec ? rec[k] : (o as unknown as Record<string, unknown>)[k]), set: (o, k: string, v) => { (o as unknown as Record<string, unknown>)[k] = v; return true; } });
    const G = globalThis as { OffscreenCanvas?: unknown }, was = G.OffscreenCanvas;
    G.OffscreenCanvas = class { constructor(public width: number, public height: number) {} getContext() { return new Proxy({}, { get: (_o, k: string) => (k === 'createImageData' ? rec.createImageData : k === 'createPattern' ? () => null : k === 'measureText' ? () => ({ width: 10 }) : /^create.*Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true }); } };
    const sh = sheetOf(p.box, w, h);
    try { for (const _ of paintPlan(g as CanvasRenderingContext2D, p, { cx: sh.cx, cz: sh.cz, s: sh.base, w, h }, sh)); } finally { G.OffscreenCanvas = was; }
    return { fills, s: sh.base, cx: sh.cx, cz: sh.cz };
  }

  it('Klüfte führen Wasser wie der Inselbau: Sohle unter dem Meeresspiegel, auf der Karte keine trockene schwarze Schlucht', () => {
    for (const k of ['kluft', 'kanal', 'sund'] as const) expect(RIFT_LOOK[k].floor, k).toBeLessThan(-1);
    expect(RIFT_LOOK.lava.floor).toBeGreaterThan(0);
    const p = plans.get('kronenklippe')!, sh = sheetOf(p.box, 900, 620), fills = new Set<string>();
    expect(p.rifts.map((q) => q.kind)).toContain('kluft');
    const base = fakeCtx([]), g = new Proxy({}, { get: (_o, k) => (base as unknown as Record<string | symbol, unknown>)[k], set: (_o, k, v) => { if (k === 'fillStyle') fills.add(String(v)); return true; } }) as unknown as CanvasRenderingContext2D;
    for (const _ of paintPlan(g, p, { cx: sh.cx, cz: sh.cz, s: sh.base, w: 900, h: 620 }, sh)) void _;
    expect(fills.has('#7f9e9b')).toBe(true); expect(fills.has('#15100c')).toBe(false);
  });

  it('Spalten tragen die Ufer des Inselbaus: eng an der Brücke, weit in der Mündung, spitz oder rund am Ende; Pfade enden am Wasser', () => {
    let n = 0;
    for (const id of ['kronenklippe', 'drachenamboss', 'irrlichtbucht', 'boisroyal', 'goudenstad', 'britannia']) {
      const def = MAP_ISLANDS.find((q) => q.id === id)!, p = makePlan(planSourceOf(id)), site = SITES[def.site!]!;
      expect(p.rifts.length, id).toBe(site.rifts!.length);
      site.rifts!.forEach((d, i) => {
        const f = p.rifts[i], L = polyLength(d.pts);
        for (let s = 0; s <= L; s += 7.3) for (const side of [1, -1] as const) { expect(Math.abs(bankAt(f, s, side) - riftHalf(d, s, L, side)), `${id} ${f.name} bei ${s.toFixed(0)} m`).toBeLessThan(0.9); n++; }
        for (const c of d.cross) expect(bankAt(f, c * L, 1) + bankAt(f, c * L, -1), `${id}: Brücke`).toBeCloseTo(riftNeck(d), 0);
        if (d.tip) expect(bankAt(f, L, 1), `${id}: Spitze`).toBeLessThan(0.6);
      });
    }
    expect(n).toBeGreaterThan(1200);
    const b = plans.get('boisroyal')!, w = src.get('boisroyal')!.walk, arm = b.rifts[0], q = { x: 0, z: 0, dx: 0, dz: 0 }, pts = Array.from({ length: arm.pts.length / 2 }, (_, k): [number, number] => [arm.pts[k * 2], arm.pts[k * 2 + 1]]), L = polyLength(pts);
    expect(b.paths.filter((k) => k.kind === 'pfad').length).toBeGreaterThan(w.trails!.length); // geteilt
    for (const t of b.paths) if (t.kind === 'pfad') for (let k = 0; k < t.pts.length; k += 2) for (let s = 0; s <= L; s += 2) { pointAt(pts, s, q); expect(Math.hypot(t.pts[k] - q.x, t.pts[k + 1] - q.z)).toBeGreaterThan(Math.min(bankAt(arm, s, 1), bankAt(arm, s, -1)) - 0.5); }
  });

  it('Lavaströme des Vulkans: jeder Strom der gebauten Insel steht auf dem Plan, läuft bergab und wird mit heller Ader gezeichnet', () => {
    const p = plans.get('glutberg')!, w = src.get('glutberg')!, d = w.def, real = w.walk.lava!;
    expect(real.length).toBeGreaterThan(6); expect(p.lava.length).toBe(real.length);
    real.forEach((q, k) => { expect(p.lava[k].pts).toEqual(q.pts.flat()); expect(p.lava[k].w).toBe(q.w); });
    const flow = real.filter((q) => q.w > 0.8);
    expect(flow.length).toBeGreaterThan(3);
    for (const q of flow) { const [a, b] = [q.pts[0], q.pts[q.pts.length - 1]].map(([x, z]) => Math.max(0, w.height(d.x + x, d.z + z))); expect(b).toBeLessThan(a); }
    const inks: string[] = [], base = fakeCtx([]), g = new Proxy({}, { get: (_o, k) => (base as unknown as Record<string | symbol, unknown>)[k], set: (_o, k, v) => { if (k === 'strokeStyle') inks.push(String(v)); return true; } });
    const sh = sheetOf(p.box, 1500, 980); for (const _ of paintPlan(g as never, p, { cx: sh.cx, cz: sh.cz, s: sh.base, w: 1500, h: 980 }, sh)) void _;
    expect(inks.filter((c) => c === '#f0a24c').length).toBe(flow.length);
    // auf grünen Inseln fließt nichts
    for (const id of ['eichenhain', 'muschelruh', 'kronenklippe']) expect(plans.get(id)!.lava.length, id).toBe(0);
  });

  it('Wiesen und Pfade kommen vom gebauten Boden: Gras der Karte liegt auf Gras der Insel, Strand auf Strand; jeder Trampelpfad steht auf dem Plan', () => {
    for (const id of ['muschelruh', 'nebelhafen', 'glutberg', 'kronenklippe']) {
      const p = plans.get(id)!, w = src.get(id)!.walk, T = w.turf!, cell = (p.R * 2) / (p.n - 1);
      expect(w.trails!.length, id).toBeGreaterThan(0);
      for (const t of w.trails!) expect(p.paths.some((q) => q.kind === 'pfad' && q.pts.length === t.length * 2 && q.pts[0] === t[0][0] && q.pts[1] === t[0][1]), id).toBe(true);
      let n = 0, wrong = 0;
      for (let j = 0; j < p.n; j++) for (let i = 0; i < p.n; i++) {
        const o = j * p.n + i, u = Math.round((p.R - i * cell - T.x0) / T.cell), v = Math.round((p.R - j * cell - T.x0) / T.cell);
        if (p.h[o] <= 0 || u < 0 || v < 0 || u >= T.n || v >= T.n) continue;
        const real = T.v[v * T.n + u]; if (Math.abs(real) < 40) continue; // Säume
        n++; if ((p.cover[o] > 127) !== real > 0) wrong++;
      }
      expect(n, id).toBeGreaterThan(400); expect(wrong / n, `${id}: ${wrong} von ${n}`).toBeLessThan(0.02);
    }
  });

  it('Überfall-Lager: Zelte, Hütte, Palisade und Küstentürme erscheinen als das, was sie sind', () => {
    const base = planSourceOf('muschelruh'), d = base.def, at = (x: number, z: number, part: string, hw?: number, hd?: number, r = 0): Blocker => ({ x: d.x + x, z: d.z + z, r: r || Math.hypot(hw!, hd!), ...(hw ? { hw, hd, yaw: 0.4 } : {}), part });
    base.walk.blockers.push(at(30, -30, 'zelt_lager', 1.35, 2.05), at(20, -34, 'blockhuette', 2.4, 1.9), at(24, -20, 'palisade', 1.1, 0.25), at(40, -20, 'turm_kueste', undefined, undefined, 4.1), at(26, -28, 'tisch', 0.9, 0.9), at(14, -40, 'galgen', 1.4, 1.2));
    const p = makePlan(base), old = plans.get('muschelruh')!;
    expect(p.buildings.length - old.buildings.length).toBe(4);
    expect(p.buildings.slice(-4).map((q) => q.kind).sort()).toEqual(['huette', 'huette', 'huette', 'turm']);
    expect(p.walls.length - old.walls.length).toBe(1); expect(p.walls[p.walls.length - 1].low).toBe(true);
  });

  it('kein Viertelname steht doppelt nebeneinander', () => {
    for (const [id, p] of plans) { const v = p.places.filter((q) => q.kind === 'viertel'); v.forEach((a, k) => v.slice(k + 1).forEach((b) => { if (a.label === b.label) expect(Math.hypot(a.x - b.x, a.z - b.z), `${id}: ${a.label}`).toBeGreaterThan(119); })); }
  });

  it('jedes Haus wird genau dort gefüllt, wo ein Zeichen derselben Weltkoordinate steht (unter 0,75 Bildpunkte)', () => {
    const o = { x: 0, y: 0 };
    let n = 0;
    for (const [id, p] of plans) {
      const w = 1500, h = 980, r = painted(p, w, h), v = { cx: r.cx, cz: r.cz, s: r.s, w, h };
      for (const q of p.buildings) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let i = 0; i < q.poly.length; i += 2) { x0 = Math.min(x0, q.poly[i]); x1 = Math.max(x1, q.poly[i]); z0 = Math.min(z0, q.poly[i + 1]); z1 = Math.max(z1, q.poly[i + 1]); }
        planToScreen(v, (x0 + x1) / 2, (z0 + z1) / 2, o);
        expect(Math.min(...r.fills.map((f) => Math.hypot(f[0] - o.x, f[1] - o.y))), `${id} ${q.kind}`).toBeLessThan(0.75);
        n++;
      }
    }
    expect(n).toBeGreaterThan(230);
  }, 60000);

  it('Klick → Welt → Zeichen: ein Punkt der Karte trifft in jeder Zoomstufe wieder dieselbe Stelle, das Zeichen liegt unter dem Zeiger', () => {
    const p = plans.get('ankerglueck')!, def = src.get('ankerglueck')!.def, w = 1144, h = 838, sh = sheetOf(p.box, w, h), s = { x: 0, y: 0 }, q = { x: 0, z: 0 };
    for (const z of [1, 2.2, planZoomMax(sh)]) for (const [x, y] of [[HM.x, HM.z], [-15, -57], [64, -49], [-92, 10]] as const) {
      const v = { cx: x, cz: y, s: sh.base * z, w, h, base: sh.base };
      planToScreen(v, x + 3, y - 2, s); planFromScreen(v, s.x, s.y, q);
      expect(Math.hypot(q.x - x - 3, q.z - y + 2)).toBeLessThan(1e-6);
      const live: PlanLive = { ox: def.x, oz: def.z, player: null, foot: true, pois: [{ x: def.x + x + 3, z: def.z + y - 2, kind: 'harbormaster', name: 'Mira' }] };
      drawPlanLive(fakeCtx([]), 1, v, p, live, { t: 0 });
      expect(planHit(live, v, s.x, s.y)?.name).toBe('Mira');
      expect(planHit(live, v, s.x + 60, s.y)).toBeNull();
    }
  });

  it('alle Inseln der Welt lassen sich vermessen – auch nie betretene (nur Umriss, Höhen, Stege)', () => {
    for (const d of MAP_ISLANDS) {
      const p = makePlan(planSourceOf(d.id, []));
      expect(p.coast.length, d.id).toBeGreaterThan(150);
      expect(p.box.hx, d.id).toBeGreaterThan(d.r * 0.5);
      expect(Number.isFinite(p.maxH) && p.maxH > 0, d.id).toBe(true);
    }
  }, 60000);
});
