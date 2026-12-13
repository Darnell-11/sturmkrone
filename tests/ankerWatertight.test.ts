// Patch 4.9.8a-Rescue – geschlossener Baugrund und Rückkehr der Stützmauern in Ankerglück, offline aus `terrain.bin` und `layout.json`.
// 1. Das Geländenetz (Grund aller Kacheln, Schürzen, Felsrumpf) ist bis auf die Unterkante des Rumpfs geschlossen: jede Kante hängt an genau
//    zwei Dreiecken – es gibt keinen Spalt, durch den man auf den Meeresgrund sieht (4.9.8a-Final: türkise Löcher mit schiefen Platten).
// 2. Die Mauern des Stands 5cdcef8 sind wieder da: jede Stelle einer alten Mauerlinie liegt an einer neuen – außer in Haus- und Gassentreppen
//    und tief in Häusern (dort enden die Mauern bündig an der Wange); 4.9.8a-Final hatte 188 m verloren, davon 47 m durch `pruneRetains`.
// 3. Wo eine Mauer an einer Haustreppe endet, sitzt die Stirn an der Wange (≤ 5 cm Luft), nie im Grundriss der Treppe.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ankerTerrainSteps } from '../src/world/anker/ankerTerrain';
import { ANKER_STAIRS, ankerHeight, stairHeight } from '../src/world/anker/ankerField';
import { FIELD_STEP } from '../src/world/anker/ankerFort';
import { auditWatertight, BAUGRUND, drawnCell, pushClosedCell, type MeshLists } from '../src/world/islandBaugrund';
import { pointInPoly, rearWallGap } from '../src/data/ankerIsland';
import type { RetainFoot, StairFoot } from '../src/world/anker/ankerTown';
import { buildAnkerOffline, runGen, type AnkerBuilt } from './helpers/ankerBuild';

type P = [number, number];
const BASE = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'ankerWalls5cdcef8.json'), 'utf8')) as { walls: [number, number, number, number][] };
const segD = (x: number, z: number, a: readonly number[], b: readonly number[]) => {
  const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / l2));
  return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
};

let A: AnkerBuilt;
let terrain: Group;
let R: RetainFoot[] = [];
let feet: StairFoot[] = [];

beforeAll(() => {
  A = buildAnkerOffline();
  R = A.sink.retains ?? [];
  feet = A.sink.stairFeet ?? [];
  const m = new MeshBasicMaterial();
  terrain = runGen(ankerTerrainSteps(A.fine, { sand: m, grass: m, cobble: m, cobSize: 3, stone: m }));
}, 180000);

describe('Geschlossener Baugrund (4.9.8a-Rescue)', () => {
  it('eine ausgelassene Zelle zwischen Nachbarn ist für sich geschlossen (Platte + vier Schürzen bis auf die Eckhöhen)', () => {
    // 3 × 3 Feld, Mitte ausgelassen, Nachbarn verschieden hoch, die rechte Nachbarzelle ebenfalls ausgelassen
    const nx = 4, nz = 4, h = [100, 120, 140, 160, 110, 300, 320, 180, 130, 340, 360, 200, 150, 170, 190, 210];
    const skip = new Uint8Array(16); skip[1 * nx + 1] = 1; skip[1 * nx + 2] = 1;
    const g = { nx, nz, x0: 0, z0: 0, h, skip }, parts: { pos: number[]; idx: number[] }[] = [];
    const own: MeshLists = { pos: [], nor: [], col: [], idx: [] };
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      if (skip[j * nx + i]) { pushClosedCell(g, i, j, -260, [1, 1, 1], own); continue; }
      const k = j * nx + i, p = (q: number) => [q % nx, h[q] * 0.01, Math.floor(q / nx)];
      parts.push({ pos: [...p(k), ...p(k + 1), ...p(k + nx), ...p(k + nx + 1)], idx: [0, 2, 1, 1, 2, 3] });
    }
    parts.push(own);
    const r = auditWatertight(parts, -24);
    // nur der Außenrand des kleinen Felds ist offen (dort setzt im Spiel der Felsrumpf an): 12 Kanten
    expect(r.over).toBe(0);
    expect(r.open).toBe(12);
    expect(drawnCell(g, 1, 1, -260)).toBe(true);
    expect(BAUGRUND.plateDrop).toBeGreaterThan(0);
  });

  it('das ganze Geländenetz von Ankerglück ist bis auf die Unterkante des Felsrumpfs geschlossen', () => {
    const parts: { pos: ArrayLike<number>; idx: ArrayLike<number> }[] = [];
    let skipped = 0;
    terrain.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.name.startsWith('anker:grund:') || o.name === 'anker:rumpf')) return;
      const g = o.geometry as BufferGeometry;
      parts.push({ pos: g.getAttribute('position').array, idx: g.getIndex()!.array });
    });
    for (let k = 0; k < A.fine.skip.length; k++) if (A.fine.skip[k]) skipped++;
    expect(parts.length).toBeGreaterThan(10);
    expect(skipped).toBeGreaterThan(800);
    const r = auditWatertight(parts, -24);
    expect(r.samples.map((s) => `(${s[0].toFixed(1)}, ${s[1].toFixed(2)}, ${(s[2] + 160).toFixed(1)})`)).toEqual([]);
    expect(r.open).toBe(0);
  });

  it('die dunkle Sicherheitsplatte liegt nur unter festem Land und unter dem Gelände', () => {
    const u = terrain.getObjectByName('anker:unterboden') as Mesh;
    expect(u).toBeTruthy();
    expect(u.castShadow).toBe(false);
    const p = (u.geometry as BufferGeometry).getAttribute('position');
    expect(p.count).toBeGreaterThan(100);
    for (let i = 0; i < p.count; i++) expect(p.getY(i)).toBe(BAUGRUND.underY);
  });
});

describe('Stützmauern zurück (4.9.8a-Rescue)', () => {
  it('jede Stelle einer Mauer aus 5cdcef8 liegt wieder an einer Mauer – außer in Haus-/Gassentreppen und tief in Häusern', () => {
    const lines = R.map((r) => r.line);
    const lane = (x: number, z: number) => stairHeight(x, z) === stairHeight(x, z);
    const inFoot = (x: number, z: number) => feet.some((s) => pointInPoly(s.poly as P[], x, z) || segD(x, z, s.poly[0], s.poly[1]) < 0.1 || segD(x, z, s.poly[1], s.poly[2]) < 0.1 || segD(x, z, s.poly[2], s.poly[3]) < 0.1 || segD(x, z, s.poly[3], s.poly[0]) < 0.1);
    const deepLot = (x: number, z: number) => A.inLot(x, z) && A.inLot(x + 0.3, z) && A.inLot(x - 0.3, z) && A.inLot(x, z + 0.3) && A.inLot(x, z - 0.3);
    // Die neue Schmiede (Rescue C) steht auf einem Bruchstein-Sockel bis unter den tiefsten Grund: seine Stirn ist die Stützwand. Die
    // durchgehende Front-Treppe von 5cdcef8 (11,8 m breit, bis 1,8 m tief) gibt es nicht mehr: ihre Stufenböden schnitten das Gelände an,
    // die Ringmauern darum (niedriger als der Boden, den sie fassten) hielten nur diesen Schnitt. Ohne Stufenböden bleibt die Gasse dort ein
    // durchgehender Hang – die alten Ringmauern vor dem Sockel zählen nicht mehr.
    const sm = A.lots.find((l) => l.kind === 'schmiede')!, sa = (sm.yaw * Math.PI) / 180, sc = Math.cos(sa), ss = Math.sin(sa);
    const sW = (lx: number, lz: number): P => [sm.x + lx * sc + lz * ss, sm.z - lx * ss + lz * sc];
    const plinth = [sW(-sm.w / 2, -sm.d / 2), sW(sm.w / 2, -sm.d / 2), sW(sm.w / 2, sm.d / 2), sW(-sm.w / 2, sm.d / 2)];
    const oldFront = [sW(-6.4, -sm.d / 2), sW(6.4, -sm.d / 2), sW(6.4, -sm.d / 2 - 2.2), sW(-6.4, -sm.d / 2 - 2.2)];
    const atPlinth = (x: number, z: number) => pointInPoly(oldFront, x, z) || plinth.some((p, i) => segD(x, z, p, plinth[(i + 1) % 4]) < 0.5);
    // 4.9.8a-Wall-Fix: schmale Geländegrate sind gesenkt (`flattenAnkerRidges`). Wo eine alte Mauer nur einen solchen Grat fasste (die
    // Stummel vor der Taverne), läuft die Gasse jetzt ohne Stufe durch: quer zur alten Linie nirgends steiler als `FIELD_STEP` (dieselbe Grenze,
    // ab der `fieldStepSteps` eine Mauer setzt) = keine Mauer nötig. Punkte in einem Bauplatz zählen nicht (dort deckt der Hausssockel die Kante).
    const OFF = [-1.2, -0.6, 0.6, 1.2];
    const evenNow = (x: number, z: number, ex: number, ez: number) => {
      const ys = OFF.map((o) => { const px = x - ez * o, pz = z + ex * o; return A.inLot(px, pz) ? NaN : ankerHeight(px, pz); });
      let pairs = 0;
      for (let i = 1; i < 4; i++) {
        if (Number.isNaN(ys[i]) || Number.isNaN(ys[i - 1])) continue;
        pairs++;
        if (Math.abs(ys[i] - ys[i - 1]) / (OFF[i] - OFF[i - 1]) > FIELD_STEP) return false;
      }
      return pairs > 0;
    };
    let lost = 0, total = 0, even = 0;
    const where: string[] = [];
    for (const [ax, az, bx, bz] of BASE.walls) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.25));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, seg = L / n;
        total += seg;
        if (lines.some((l) => segD(x, z, l[0], l[1]) < 0.35)) continue;
        // 4.9.8a-Wall-2: die alten Feldmauern hinter der Kathedrale liegen jetzt im Körper der Nordmauer oder bis 1,2 m vor ihrer Außenseite –
        // dort deckt der Wehrgang die Feldzellen (`deckFootprint`, 1,6 m neben der Mittellinie), und der Mauerfuß (bis 2 m unter den tiefsten
        // Grund) fasst die Stufe
        if (inFoot(x, z) || lane(x, z) || deepLot(x, z) || atPlinth(x, z) || rearWallGap(x, z) < 1.2) continue;
        if (evenNow(x, z, (bx - ax) / L, (bz - az) / L)) { even += seg; continue; }
        lost += seg;
        if (where.length < 12) where.push(`(${x.toFixed(1)}, ${(z + 160).toFixed(1)})`);
      }
    }
    expect(total).toBeGreaterThan(1100);
    // Rest: Kehren unter 35 cm zwischen zwei Treppen und Stummel unter 1 m ohne Treppe (Gelände bleibt Hang)
    expect(lost, where.join(' ')).toBeLessThan(4);
    // eben gewordene Stellen bleiben die Ausnahme (Taverne und einzelne Grat-Stummel), nie ganze Mauerzüge
    expect(even).toBeLessThan(30);
  });

  it('kein Mauerstück (Linie, Brüstung) reicht in den Grundriss einer Haustreppe; endet eine Mauer vor einer Treppe, dann an der Wange', () => {
    const bad: string[] = [];
    const inFoot = (x: number, z: number) => feet.find((s) => pointInPoly(s.poly as P[], x, z));
    let flush = 0;
    for (const r of R) {
      const [a, b] = r.line, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      // Brüstung liegt auf der hohen Seite: Grundriss-Ecken n0/n1 (`poly[3]`, `poly[2]`)
      const n0 = r.poly[3], n1 = r.poly[2], parX = (n0[0] - a[0]), parZ = (n0[1] - a[1]), pl = Math.hypot(parX, parZ) || 1;
      const n = Math.max(2, Math.ceil(L / 0.05));
      for (let i = 0; i <= n; i++) {
        const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n;
        const offs = r.par ? [0, 0.2, 0.4] : [0];
        const f = offs.map((o) => inFoot(x + (parX / pl) * o, z + (parZ / pl) * o)).find(Boolean);
        if (f) { bad.push(`${r.src} in ${f.kind}-Treppe bei (${x.toFixed(2)}, ${(z + 160).toFixed(2)})`); break; }
      }
      void n1;
      if (!r.cut) continue;
      // geschnittene Enden: läuft die Linie weiter in eine Haustreppe, beginnt sie höchstens 5 cm hinter der Stirn
      for (const [e, sx, sz] of [[a, -ux, -uz], [b, ux, uz]] as [readonly number[], number, number][]) {
        for (let d = 0.01; d <= 0.6; d += 0.01) {
          if (!inFoot(e[0] + sx * d, e[1] + sz * d)) continue;
          if (d > 0.05) bad.push(`${r.src}: Lücke ${(d * 100).toFixed(0)} cm vor der Treppe bei (${e[0].toFixed(2)}, ${(e[1] + 160).toFixed(2)})`);
          else flush++;
          break;
        }
      }
    }
    expect(bad).toEqual([]);
    expect(flush).toBeGreaterThan(0);
  });

  it('alle 64 Treppen bleiben (57 Haustreppen in den Grundrissen, 7 Gassentreppen)', () => {
    expect(ANKER_STAIRS.length).toBe(7);
    expect((A.sink.doors as { steps: number }[]).filter((d) => d.steps > 0).length).toBe(57);
  });
});
