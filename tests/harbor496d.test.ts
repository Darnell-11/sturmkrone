import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ANKER_BOATS, ANKER_DUMMIES, ANKER_NPC, ANKER_PIERS, ANKER_SPOTS, ANKER_STALLS, ANKER_TERRACES, ankerLots, lotPenetration, lotPoly, lotTolerance, pointInPoly,
} from '../src/data/ankerIsland';
import { ankerHeight, clearAnkerFloors, setAnkerFine } from '../src/world/anker/ankerField';
import { HARBOR_ASSETS, HARBOR_DIMS } from '../src/world/harbor496d';
import { BEACH_START } from '../src/data/prologue';
import { TOWN_NPCS } from '../src/data/quests';

// 4.9.6e Teil 1: Großinsel Ankerglück – Bauplätze, Orte der Stadtleute, Stege, Boote und Hafen-Dateien (rein, ohne Grafik)
const DIR = join(__dirname, '..', 'public', 'assets', 'world', 'harbor_496d');
const bin = readFileSync(join(DIR, 'anker', 'terrain.bin'));
setAnkerFine(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
clearAnkerFloors();
const layout = JSON.parse(readFileSync(join(DIR, 'anker', 'layout.json'), 'utf8')) as { lots: { id: string; kind: string; poly: [number, number][] }[]; floors: Record<string, number> };
const lots = ankerLots();
const lotAt = (x: number, z: number) => lots.find((l) => pointInPoly(lotPoly(l), x, z));
const terrace = (id: string) => ANKER_TERRACES.find((t) => t.id === id)!;

describe('Großinsel Ankerglück 4.9.6e – Stadtplan', () => {
  it('48 Kolonialhäuser, 9 Arkaden-Kontore, 21 Piratenhütten, dazu Palast, Kloster, Kaserne, Zeughaus und die drei Hero-Bauten', () => {
    const n = (k: string) => lots.filter((l) => l.kind === k).length;
    expect(n('haus')).toBe(48);
    expect(n('kontor')).toBe(9);
    expect(n('huette')).toBe(21);
    expect(n('palast')).toBeGreaterThan(0); expect(n('kloster')).toBeGreaterThan(0); expect(n('kaserne')).toBeGreaterThan(0); expect(n('lager')).toBeGreaterThan(0);
    for (const k of ['taverne', 'schmiede', 'kathedrale']) expect(n(k), k).toBe(1);
    // das gebackene Layout ist derselbe Plan
    expect(layout.lots.map((l) => l.id).sort()).toEqual(lots.map((l) => l.id).sort());
  });

  it('kein Bauplatz steckt in einem anderen', () => {
    for (let i = 0; i < lots.length; i++) for (let j = i + 1; j < lots.length; j++) {
      expect(lotPenetration(lots[i], lots[j]), `${lots[i].id} / ${lots[j].id}`).toBeLessThanOrEqual(lotTolerance(lots[i], lots[j]) + 1e-6);
    }
  });

  it('die drei Hero-Bauten haben einen ebenen Boden über dem Meer', () => {
    for (const id of ['taverne', 'schmiede', 'kathedrale']) expect(layout.floors[id], id).toBeGreaterThan(2);
    expect(layout.floors.kathedrale).toBeGreaterThan(layout.floors.taverne + 6);
  });
});

describe('Großinsel Ankerglück 4.9.6e – Umzug', () => {
  it('alle Stadtleute stehen an Land; Wirt, Schmiedin und Ausrüster in ihren Häusern, alle anderen im Freien', () => {
    const inside: Record<string, string> = { wirt: 'taverne', grete: 'schmiede', bodo: 'schmiede' };
    expect(TOWN_NPCS.map((n) => n.id).sort()).toEqual(Object.keys(ANKER_NPC).sort());
    for (const n of TOWN_NPCS) {
      const [x, z, yaw] = ANKER_NPC[n.id as keyof typeof ANKER_NPC];
      expect([n.x, n.z, n.yaw], n.id).toEqual([x, z, yaw]);
      expect(ankerHeight(x, z), n.id).toBeGreaterThan(0.8);
      expect(lotAt(x, z)?.id ?? '', n.id).toBe(inside[n.id] ?? '');
    }
  });

  it('Übungspuppen auf dem Piratenplatz, Gewürzstände und Brunnen auf dem Markt, Kristall auf dem Domplatz', () => {
    for (const [x, z] of ANKER_DUMMIES) expect(pointInPoly(terrace('piratenplatz').poly, x, z)).toBe(true);
    expect(ANKER_STALLS.length).toBeGreaterThanOrEqual(3);
    for (const [x, z] of ANKER_STALLS) { expect(pointInPoly(terrace('markt').poly, x, z)).toBe(true); expect(lotAt(x, z)).toBeUndefined(); }
    const [bx, bz] = ANKER_SPOTS.brunnen;
    expect(pointInPoly(terrace('markt').poly, bx, bz)).toBe(true);
    for (const [x, z] of ANKER_STALLS) expect(Math.hypot(x - bx, z - bz)).toBeGreaterThan(5);
    const [kx, kz] = ANKER_SPOTS.kristall;
    expect(pointInPoly(terrace('domplatz').poly, kx, kz)).toBe(true);
  });

  it('der Strand-Start der Einführung liegt am Lagunenstrand, außerhalb aller Bauplätze', () => {
    const y = ankerHeight(BEACH_START.x, BEACH_START.z);
    expect(y).toBeGreaterThan(0.3); expect(y).toBeLessThan(3);
    expect(lotAt(BEACH_START.x, BEACH_START.z)).toBeUndefined();
    expect(BEACH_START.x).toBeLessThan(-95);
  });

  it('Hauptsteg: mindestens 70 m, das Ende liegt über tiefem Wasser; die Ambient-Boote fahren und ankern im Wasser', () => {
    const p = ANKER_PIERS.find((q) => q.id === 'haupt')!;
    expect(Math.hypot(p.bx - p.ax, p.bz - p.az)).toBeGreaterThanOrEqual(70);
    expect(ankerHeight(p.bx, p.bz)).toBeLessThan(-3);
    for (const [x, z] of ANKER_BOATS.anchored) expect(ankerHeight(x, z), `Anker ${x}, ${z}`).toBeLessThan(-1.5);
    for (const [ra, rb] of ANKER_BOATS.rings) for (let a = 0; a < Math.PI * 2; a += 0.05) {
      const x = ANKER_BOATS.cx + Math.cos(a) * ra, z = ANKER_BOATS.cz + Math.sin(a) * rb;
      expect(ankerHeight(x, z), `Ring ${ra}: ${x.toFixed(0)}, ${z.toFixed(0)}`).toBeLessThan(-1.5);
    }
  });
});

describe('Hafen-Dateien 4.9.6e', () => {
  it('jedes Modell hat Datei und Maße; das alte Schmiede-Modell ist entfernt; der Ordner bleibt unter 52 MB (Teil 1b: 28 Modelle dazu)', () => {
    for (const id of HARBOR_ASSETS) {
      expect(existsSync(join(DIR, `${id}.glb`)), id).toBe(true);
      expect(HARBOR_DIMS[id], id).toBeDefined();
    }
    expect((HARBOR_ASSETS as readonly string[]).includes('schmiede')).toBe(false);
    expect(existsSync(join(DIR, 'schmiede.glb'))).toBe(false);
    const size = (d: string): number => readdirSync(d).reduce((s, f) => { const st = statSync(join(d, f)); return s + (st.isDirectory() ? size(join(d, f)) : st.size); }, 0);
    expect(size(DIR)).toBeLessThanOrEqual(52 * 1024 * 1024);
  });
});

describe('Löwenbrunnen (4.9.6d-Abschluss)', () => {
  it('das Code-Wasser liegt auf den gemessenen Flächen, die Strahlen treffen ins Becken', async () => {
    const { LION_FOUNTAIN: F, LION_SPOUT_HIT } = await import('../src/world/fountain');
    // 2 cm über den gemalten Böden (Becken 0,315 m, große Schale 2,055 m, obere Schale 3,09 m), unter den Rändern
    expect(F.pool.y - 0.315).toBeCloseTo(0.02, 2);
    expect(F.bowl.y - 2.055).toBeCloseTo(0.02, 2);
    expect(F.top.y).toBeLessThan(F.top.edgeY + 0.01);
    // Löwenstrahlen: hinter dem Sockelarm (bis 1,06 m) und vor der Innenwand (1,88 m)
    expect(LION_SPOUT_HIT).toBeGreaterThan(1.25);
    expect(LION_SPOUT_HIT).toBeLessThan(F.pool.apothem - 0.25);
  });
});
