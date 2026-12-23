// 6.0 · Oberer Kompass ohne überlappende Texte, eigener Wegpunkt, Expeditions- und Raid-Zeichen der Seekarte, Kartenmaler in Häppchen
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { COMPASS, CompassLayout, type CompassPoi } from '../src/ui/map/compassLayout';
import { WAYPOINT, clampWaypoint, cleanWaypoint, waypointReached } from '../src/ui/map/waypoint';
import { SEA_MILE, fmtDist } from '../src/core/format';
import { SEA_REGIONS, expeditionMarks, expeditionPath, glowOf } from '../src/ui/map/mapLinks';
import { GLYPH, glyphName } from '../src/ui/map/glyphs';
import { PLAN_GROUPS, groupOf } from '../src/ui/map/planLive';
import { MAP_LAYERS, defaultLayers } from '../src/ui/map/chartLive';
import { dossierHtml, travelHtml, waypointHtml } from '../src/ui/map/mapDossier';
import type { PoiKind, WorldMapData } from '../src/ui/map/mapMarks';
import { createSave } from '../src/core/save/types';
import { migrateSave } from '../src/core/save/migrations';
import { MAP_ISLANDS } from './helpers/mapPlan';
import { PLAYABLE_RADIUS } from '../src/data/world';
import { REGIONS } from '../src/data/regions';
import type { ArmadaState } from '../src/fleet/fleetTypes';

const KINDS = Object.keys(GLYPH) as PoiKind[];
/** Zufall mit festem Startwert */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('Oberer Kompass: kein Text auf einem anderen', () => {
  const measure = (p: CompassPoi) => fmtDist(p.dist).length * 7.4;
  it('400 zufällige Lagen mit bis zu 40 Zielen: Zeichen halten Abstand, Entfernungen und der Name in der Mitte überlappen nie', () => {
    const L = new CompassLayout(), r = dice(77);
    let texts = 0, names = 0;
    for (let t = 0; t < 400; t++) {
      const w = [340, 520, 760][t % 3], keep = t % 2 ? 120 : 0, pois: CompassPoi[] = [];
      for (let k = 0; k < 4 + Math.floor(r() * 36); k++) pois.push({ bearing: r() < 0.4 ? r() * 0.7 : r() * Math.PI * 2, dist: r() * 9000, kind: KINDS[Math.floor(r() * KINDS.length)], name: r() < 0.5 ? 'Grünmarkt' : undefined });
      const n = L.build(r() * 6.28, pois, w, measure, keep, (p) => (p.name!.length + 9) * 7.4);
      const spans: [number, number][] = [];
      for (let k = 0; k < n; k++) {
        const s = L.slots[k];
        expect(s.x).toBeGreaterThanOrEqual(COMPASS.edge - 1e-6); expect(s.x).toBeLessThanOrEqual(w - COMPASS.edge + 1e-6);
        for (let j = 0; j < k; j++) expect(Math.abs(L.slots[j].x - s.x)).toBeGreaterThanOrEqual(COMPASS.gap - 0.02);
        if (k === L.focus) { spans.push([s.x - L.focusW, s.x + L.focusW]); names++; } else if (s.text) { spans.push([s.tx - s.tw, s.tx + s.tw]); texts++; }
      }
      spans.sort((a, b) => a[0] - b[0]);
      for (let k = 1; k < spans.length; k++) expect(spans[k][0], `Lauf ${t}`).toBeGreaterThanOrEqual(spans[k - 1][1]);
      for (const [a, b] of spans) { expect(a).toBeGreaterThanOrEqual(keep); expect(b).toBeLessThanOrEqual(w); }
    }
    expect(texts).toBeGreaterThan(900);
    expect(names).toBeGreaterThan(5);
  });

  it('Wegpunkt und Auftragsziel verschwinden nie hinter einem anderen Zeichen und haften am Rand, wenn sie hinter dem Rücken liegen', () => {
    const L = new CompassLayout(), near = (kind: PoiKind, b: number): CompassPoi => ({ bearing: b, dist: 300, kind });
    L.build(0, [near('isle', 0), near('quest', 0.01), near('waypoint', 0.02), near('target', 0.015), near('enemy', 0)], 600, measure);
    const shown = L.slots.slice(0, L.n).map((s) => s.poi!.kind);
    expect(shown).toContain('waypoint'); expect(shown).toContain('target');
    L.build(0, [near('waypoint', Math.PI * 0.98), near('isle', Math.PI)], 600, measure);
    expect(L.n).toBe(1);
    expect(L.slots[0].clamped).toBe(true);
  });

  it('Osten liegt rechts vom Norden (die Welt ist gespiegelt: Osten = −x)', () => {
    const L = new CompassLayout();
    L.build(0, [{ bearing: Math.atan2(-100, 0.001), dist: 100, kind: 'isle' }], 600, measure);
    expect(L.n).toBe(1); expect(L.slots[0].x).toBeGreaterThan(300);
  });
});

describe('Eigener Wegpunkt', () => {
  it('neues Spiel und alter Stand beginnen gleich: ohne Wegpunkt; ein gesetzter bleibt erhalten, Unsinn fällt weg', () => {
    const s = createSave('T', 'pirat', '6.0.0');
    expect(s.world.waypoint).toBeNull();
    const old = JSON.parse(JSON.stringify(s)); delete old.world.waypoint;
    const load = (raw: unknown) => { const r = migrateSave(raw, '6.0.0'); if (!r.ok) throw new Error(r.error); return r.data.world.waypoint; };
    expect(load(old)).toBeNull();
    expect(load({ ...old, world: { ...old.world, waypoint: { x: 1200.44, z: -800, name: '  Grünmarkt ' } } })).toEqual({ x: 1200.4, z: -800, name: 'Grünmarkt' });
    for (const bad of [{ x: 'a', z: 1 }, 7, { x: NaN, z: 0 }, { x: 1e9, z: 0 }]) expect(cleanWaypoint(bad)).toBeNull();
  });
  it('liegt immer in der befahrbaren Welt und gilt zu Fuß erst ganz nah als erreicht', () => {
    const p = clampWaypoint(30000, 0);
    expect(Math.hypot(p.x, p.z)).toBeLessThan(PLAYABLE_RADIUS);
    expect(waypointReached({ x: 0, z: 0 }, 0, WAYPOINT.reachFoot + 1, true)).toBe(false);
    expect(waypointReached({ x: 0, z: 0 }, 0, WAYPOINT.reachFoot + 1, false)).toBe(true);
  });
  it('Entfernungen überall gleich: bis eine halbe Seemeile Meter, darüber „sm“ – nie Kilometer', () => {
    expect(fmtDist(47.4)).toBe('47 m');
    expect(fmtDist(912)).toBe('910 m');
    expect(fmtDist(SEA_MILE / 2)).toBe('0,5 sm');
    expect(fmtDist(SEA_MILE * 2.5)).toBe('2,5 sm');
    expect(fmtDist(SEA_MILE * 9.97)).toBe('10 sm');
    expect(fmtDist(SEA_MILE * 14.6)).toBe('15 sm');
    // eine Quelle: kein Spieltext baut sich seine Entfernung selbst
    const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.ts$/.test(e.name) ? [`${d}/${e.name}`] : []));
    const bad = walk('src').filter((f) => /\}(?: |\\u00a0)km\b/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
  it('Karte, Kompass und Weltmarke lesen denselben Wegpunkt aus dem Spielstand', () => {
    const g = readFileSync('src/core/game.ts', 'utf8'), d = readFileSync('src/ui/map/mapDesk.ts', 'utf8');
    expect(g).toMatch(/waypoint: this\.save\.world\.waypoint \?\? null/);
    expect(g).toMatch(/waypoint: this\.desk\.waypoint/);
    expect(d).toMatch(/add\(wp\.x, wp\.z, 'waypoint'/);
    expect(d).toMatch(/className = 'wpmark'/);
  });
});

describe('Seekarte: Expeditionen, Leuchtgebiete, See-Regionen', () => {
  it('der Kurs einer Expedition beginnt und endet im Heimathafen, schneidet keine Insel und ist auf jedem Gerät derselbe', () => {
    const home = { x: 0, z: -300 };
    for (const [k, route] of (['konvoi', 'kaperfahrt', 'tiefsee'] as const).entries()) for (const seed of [5, 77, 4711]) {
      const p = expeditionPath(route, seed + k, home, MAP_ISLANDS);
      expect(p.slice(0, 2)).toEqual([home.x, home.z]); expect(p.slice(-2)).toEqual([home.x, home.z]);
      expect(expeditionPath(route, seed + k, home, MAP_ISLANDS)).toBe(p);
      let far = 0;
      for (let i = 0; i + 3 < p.length; i += 2) for (let t = 0; t <= 1; t += 0.1) {
        const x = p[i] + (p[i + 2] - p[i]) * t, z = p[i + 1] + (p[i + 3] - p[i + 1]) * t; far = Math.max(far, Math.hypot(x, z));
        for (const d of MAP_ISLANDS) if (Math.hypot(d.x - home.x, d.z - home.z) > d.r + 200) expect(Math.hypot(x - d.x, z - d.z), `${route} ${seed} ${d.id}`).toBeGreaterThan(d.r * 0.98);
      }
      expect(far).toBeGreaterThan(2500); expect(far).toBeLessThan(PLAYABLE_RADIUS);
    }
  });
  it('das Mini-Schiff steht nach der Wanduhr auf dem Kurs, die Restzeit zählt herunter', () => {
    const a = { ships: [{ uid: 's', name: 'Rabe', cls: 1 }], expeditions: [{ uid: 'e', ship: 's', route: 'konvoi', startedAt: 1000, duration: 100000, seed: 9 }] } as unknown as ArmadaState;
    const m = expeditionMarks(a, 26000, { x: 0, z: -300 }, MAP_ISLANDS)[0];
    expect(m.k).toBeCloseTo(0.25, 6); expect(m.left).toBeCloseTo(75, 6); expect(m.back).toBe(false); expect(m.ship).toBe('Rabe');
    expect(expeditionMarks(a, 9e9, { x: 0, z: -300 }, MAP_ISLANDS)[0].k).toBe(1);
    expect(expeditionMarks(undefined, 0, { x: 0, z: 0 }, [])).toEqual([]);
  });
  it('See-Regionen tragen eindeutige Namen, angekündigte Leuchtgebiete schimmern nur zart', () => {
    expect(new Set(SEA_REGIONS.map((s) => s.name)).size).toBe(SEA_REGIONS.length);
    expect(SEA_REGIONS.length).toBeGreaterThanOrEqual(3);
    expect(glowOf(undefined)).toEqual([]);
    const [soon, on] = glowOf([{ x: 1, z: 2, r: 300, k: 0 }, { x: 1, z: 2, r: 300, k: 1 }]);
    expect(soon.k).toBeLessThan(0.4); expect(on.k).toBeCloseTo(1, 6);
  });
});

describe('Kartentisch: Zeichen, Ebenen, Inselblatt', () => {
  it('jedes Zeichen hat einen deutschen Namen und eine Gruppe auf der Ortskarte; jede Ebene Kennung, Name und Erklärung', () => {
    for (const k of KINDS) { expect(glyphName(k).length, k).toBeGreaterThan(2); expect(PLAN_GROUPS.some((g) => g.id === groupOf(k)), k).toBe(true); }
    const L = defaultLayers();
    for (const m of MAP_LAYERS) { expect(m.label.length).toBeGreaterThan(2); expect(L[m.id], m.id).toBe(true); }
    expect(new Set(MAP_LAYERS.map((m) => m.id)).size).toBe(MAP_LAYERS.length);
  });
  it('das Inselblatt nennt jeden Sperrgrund der Schnellreise und verrät von Unentdecktem nur den Umriss', () => {
    const i = MAP_ISLANDS.find((d) => d.id === 'nebelhafen')!;
    const h = travelHtml(i, { ok: false, gold: 1200, provisions: 3, dist: 5000, reasons: ['Du bist im Kampf', 'Zu wenig Gold'] } as never);
    expect(h).toContain('Du bist im Kampf'); expect(h).toContain('Zu wenig Gold'); expect(h).toMatch(/disabled/);
    const d = { islands: MAP_ISLANDS, regions: REGIONS, known: () => false, islandMarks: new Map(), markers: { player: { x: 0, z: 0, heading: 0 }, enemies: [], target: null, digs: [] } } as unknown as WorldMapData;
    const u = dossierHtml(d, i, { layer: 'world', quote: null, kaiser: null });
    expect(u).toContain('Unentdeckte Insel'); expect(u).not.toContain(i.name); expect(u).not.toMatch(/data-a="detail"/);
    expect(dossierHtml({ ...d, known: () => true }, i, { layer: 'world', quote: null, kaiser: null })).toMatch(/data-a="detail"/);
    expect(waypointHtml({ x: 0, z: 1000 }, { x: 0, z: 0 })).toContain('0,5 sm');
    expect(`${h}${u}`).not.toMatch(/ title="/);
  });
});
