// 4.9.8a-Wall-Fix: Stadtmauer am Stadtrand, keine Pflaster-Pyramiden und Mauerstummel in den Gassen, keine durchlaufbaren Mauerteile,
// Patio-Rand o6 ohne Pflasterblock, kein Sonnensegel über dem Schmiedeplatz. Der Magenta-Lochtest läuft im Browser (qa_tmp/498a_rescue/cmp.js).
import { beforeAll, describe, expect, it } from 'vitest';
import { ANKER_LANES, ANKER_SPOTS, rearWallGap, segDist } from '../src/data/ankerIsland';
import { ANKER_STAIRS, PATIO_RIM, RIDGE, ankerFloorAt, ankerHeight, stairHeight, stairKeep } from '../src/world/anker/ankerField';
import { modelLots } from '../src/world/anker/ankerCity';
import { pointInPoly } from '../src/data/ankerIsland';
import { RAMPART, REAR_WALL, RETAIN } from '../src/world/anker/ankerFort';
import { overSmithy } from '../src/world/anker/ankerLife';
import type { AnkerLayout, RetainFoot } from '../src/world/anker/ankerTown';
import { buildAnkerOffline, type AnkerBuilt } from './helpers/ankerBuild';

let A: AnkerBuilt;
let R: RetainFoot[];
type Blk = { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number; top?: number };

beforeAll(() => {
  A = buildAnkerOffline();
  R = A.sink.retains as RetainFoot[];
}, 180000);

/** Blocker (Inselkoordinaten), der den Punkt bis mindestens `top` deckt */
function blocked(x: number, z: number, top: number): boolean {
  return (A.sink.blockers as Blk[]).some((b) => {
    const px = x - (b.x - A.sink.ox), pz = z - (b.z - A.sink.oz);
    if (px * px + pz * pz > (b.r + 1) ** 2) return false;
    const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), lx = px * c - pz * s, lz = px * s + pz * c;
    return Math.abs(lx) <= (b.hw ?? b.r) + 0.02 && Math.abs(lz) <= (b.hd ?? b.r) + 0.02 && (b.top ?? 99) >= top;
  });
}

describe('Stadtmauer am Stadtrand (4.9.8a-Wall-Fix)', () => {
  // 4.9.8a-Wall-2: West-, Nord- und Kathedralenkante trägt jetzt die volle Nordmauer (`ANKER_WALL_REAR`, eigener Test) – die Brüstung der
  // Stadtmauer bleibt an der Südkante des Westviertels über dem Piratenviertel
  it('die Südkante des Westviertels trägt die Brüstung der Stadtmauer (über 20 m, mit Zinnen-Blockern), unter der Nordmauer keine', () => {
    const ramp = R.filter((r) => r.ramp);
    const len = ramp.reduce((s, r) => s + r.len, 0);
    expect(len).toBeGreaterThan(20);
    expect(ramp.filter((r) => (r.line[0][1] + r.line[1][1]) / 2 < -11 && r.line[0][0] < -76).reduce((s, r) => s + r.len, 0)).toBeGreaterThan(16);
    for (const r of ramp) expect(rearWallGap((r.line[0][0] + r.line[1][0]) / 2, (r.line[0][1] + r.line[1][1]) / 2)).toBeGreaterThanOrEqual(REAR_WALL.gap);
    // nur am Rand: keine Stadtmauer-Brüstung im Hafen- und Marktbereich (Insel-z < −20)
    expect(ramp.some((r) => (r.line[0][1] + r.line[1][1]) / 2 < -20)).toBe(false);
    for (const r of ramp) {
      expect(r.par).toBe(true);
      // Blocker bis über die Zinnen, über die ganze Länge (kein Durchlaufen, kein Darüberklettern)
      const cap = r.cap ?? r.top, yHi = cap - 0.075;
      const [q0, q1] = r.line, n0 = r.poly[3], ex = q1[0] - q0[0], ez = q1[1] - q0[1], L = Math.hypot(ex, ez) || 1;
      let hx = -ez / L, hz = ex / L;
      if ((n0[0] - q0[0]) * hx + (n0[1] - q0[1]) * hz < 0) { hx = -hx; hz = -hz; }
      for (const t of [0.1, 0.5, 0.9]) expect(blocked(q0[0] + ex * t + hx * 0.2, q0[1] + ez * t + hz * 0.2, yHi + 1.1 + RAMPART.merlonH - 0.02), `${q0}`).toBe(true);
    }
  });

  it('die Terrassenbrüstung im Stadtinneren bleibt kniehoch (0,9 m)', () => {
    const inner = R.filter((r) => r.par && !r.ramp && r.src === 'terrasse');
    expect(inner.length).toBeGreaterThan(20);
    for (const r of inner) if (r.top > (r.cap ?? r.top)) expect(r.top - (r.cap ?? r.top) + 0.075).toBeLessThan(RETAIN.parapet + 0.01);
  });
});

describe('Gassen ohne Pyramiden und Stummel (4.9.8a-Wall-Fix)', () => {
  it('am Platz zwischen Markt-Torbogen und Taverne: kein Pflaster-Zelt über 0,6 m, keine Hangmauer', () => {
    const f = A.fine;
    let worst = 0, at = '';
    for (let z = -60; z < -40; z++) for (let x = -40; x < -22; x++) {
      const i = x - f.x0, j = z - f.z0, k = j * f.nx + i;
      if (f.skip[k]) continue;
      const c = [k, k + 1, k + f.nx, k + f.nx + 1];
      // Zellen im Haus (alle Ecken im Bauplatz) deckt der Bau
      if ([[0, 0], [1, 0], [0, 1], [1, 1]].every(([a, b]) => A.inLot(x + a, z + b))) continue;
      if (ankerFloorAt(x + 0.5, z + 0.5) || stairHeight(x + 0.5, z + 0.5) === stairHeight(x + 0.5, z + 0.5)) continue;
      const ys = c.map((q) => f.h[q] / 100), d = Math.max(...ys) - Math.min(...ys);
      if (d > worst) { worst = d; at = `${x},${z}`; }
    }
    // vorher bis 1,57 m (Pyramiden am Tavernen-Sockel); ein Hang mit bis 0,6 m je Zelle bleibt sichtbar Hang, kein Block
    expect(worst, at).toBeLessThan(0.6);
    const feld = R.filter((r) => r.src === 'feld' && r.line.some((p) => Math.hypot(p[0] + 34, p[1] + 52) < 8));
    expect(feld).toEqual([]);
  });

  it('kein isolierter Mauerstummel in einer Gasse (Kette unter 4 m, beide Enden frei)', () => {
    const W = R.filter((r) => r.src !== 'stair' && !r.sea);
    const par = W.map((_, i) => i);
    const find = (i: number): number => (par[i] === i ? i : (par[i] = find(par[i])));
    for (let i = 0; i < W.length; i++) for (let j = i + 1; j < W.length; j++) {
      if (W[i].line.some((p) => W[j].line.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.3))) par[find(i)] = find(j);
    }
    const G = new Map<number, RetainFoot[]>();
    W.forEach((r, i) => { const k = find(i); if (!G.has(k)) G.set(k, []); G.get(k)!.push(r); });
    const inLane = (x: number, z: number) => ANKER_LANES.some((L) => !L.trail && L.pts.some((p, i) => i > 0 && segDist(x, z, L.pts[i - 1][0], L.pts[i - 1][1], p[0], p[1]) < L.hw));
    const free = (x: number, z: number) => !A.inLot(x, z) && !ankerFloorAt(x, z) && stairHeight(x, z) !== stairHeight(x, z);
    const endFree = (p: readonly number[]) => [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].every(([dx, dz]) => free(p[0] + dx, p[1] + dz));
    const stubs: string[] = [];
    for (const g of G.values()) {
      if (g.reduce((s, r) => s + r.len, 0) >= 4) continue;
      const ends = g.flatMap((r) => r.line), mx = ends.reduce((s, p) => s + p[0], 0) / ends.length, mz = ends.reduce((s, p) => s + p[1], 0) / ends.length;
      if (inLane(mx, mz) && endFree(g[0].line[0]) && endFree(g[g.length - 1].line[1])) stubs.push(`${mx.toFixed(1)},${(mz + 160).toFixed(1)}`);
    }
    expect(stubs).toEqual([]);
  });

  it('das Grat-Senken fasst nie Treppen an, bleibt über dem Wasser und senkt höchstens 1,6 m', () => {
    const keep = stairKeep(A.sink.stairFeet ?? []);
    const L = A.ridgeLog;
    expect(L.length / 4).toBeGreaterThan(50);
    for (let i = 0; i < L.length; i += 4) {
      const x = L[i], z = L[i + 1];
      expect(keep(x, z), `${x},${z}`).toBe(false);
      expect(L[i + 3]).toBeGreaterThanOrEqual(RIDGE.floor * 100);
      expect(L[i + 2] - L[i + 3]).toBeLessThanOrEqual(RIDGE.maxDrop * 100);
    }
    // die sieben Gassentreppen bleiben (zusammen mit den Haustreppen 64)
    expect(ANKER_STAIRS.length).toBe(7);
  });
});

describe('durchlaufbare Mauerteile (4.9.8a-Wall-Fix)', () => {
  it('jede Brüstung hat einen Blocker, jeder Deckstein eine Lauffläche', () => {
    const bad: string[] = [];
    for (const r of R) {
      if (r.sea) continue;
      const [q0, q1] = r.line, n0 = r.poly[3], n1 = r.poly[2], ex = q1[0] - q0[0], ez = q1[1] - q0[1], L = Math.hypot(ex, ez) || 1;
      let hx = -ez / L, hz = ex / L;
      if ((n0[0] - q0[0]) * hx + (n0[1] - q0[1]) * hz < 0) { hx = -hx; hz = -hz; }
      const pin = r.ramp ? 0.5 : RETAIN.parTh;
      for (const t of [0.15, 0.5, 0.85]) {
        const fx = q0[0] + ex * t, fz = q0[1] + ez * t;
        if (r.par && !blocked(fx + hx * 0.2, fz + hz * 0.2, r.top - 0.3)) bad.push(`Brüstung ${r.src} ${fx.toFixed(1)},${(fz + 160).toFixed(1)}`);
        if (!r.coping) continue;
        const dep = Math.hypot(n0[0] + (n1[0] - n0[0]) * t - fx, n0[1] + (n1[1] - n0[1]) * t - fz);
        // schmaler als die Brüstung: der Deckstein liegt unter ihr (deckt der Brüstungs-Blocker)
        if (r.par && dep <= pin + 0.05) continue;
        const o = r.par ? Math.min(0.6, dep - 0.05) : Math.min(0.12, dep / 2), x = fx + hx * o, z = fz + hz * o;
        if ((r.cap ?? r.top) - ankerHeight(x, z) > 0.45) bad.push(`Deckstein ${r.src} ${x.toFixed(1)},${(z + 160).toFixed(1)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('Hof o6 und Schmiedeplatz (4.9.8a-Wall-Fix)', () => {
  it('am Patio-Rand zum Haus liegt kein Gelände über der Platte (der Pflasterblock bei Welt x 39 / z 150,6)', () => {
    const f = A.fine, keep = stairKeep(A.sink.stairFeet ?? []);
    const lots = A.layout.lots as AnkerLayout['lots'], swap = modelLots(lots), open = lots.filter((l) => swap.has(l.id));
    const inOpen = (x: number, z: number) => open.some((l) => pointInPoly(l.poly, x, z));
    let checked = 0;
    for (const p of A.layout.patios) {
      let cx = 0, cz = 0;
      for (const [x, z] of p.poly) { cx += x; cz += z; }
      cx /= p.poly.length; cz /= p.poly.length;
      const F = ankerFloorAt(cx, cz);
      expect(F).toBeTruthy();
      const y = F!.y;
      for (let j = 0; j < f.nz; j++) for (let i = 0; i < f.nx; i++) {
        const x = f.x0 + i, z = f.z0 + j;
        if (Math.abs(x - cx) > 30 || Math.abs(z - cz) > 30 || !A.inLot(x, z) || keep(x, z)) continue;
        let d = Infinity;
        for (let k = 0; k < p.poly.length; k++) { const a = p.poly[k], b = p.poly[(k + 1) % p.poly.length]; d = Math.min(d, segDist(x, z, a[0], a[1], b[0], b[1])); }
        // am Modell-Haus (Sockelkasten kleiner als der Bauplatz) der freie Rest bis `PATIO_RIM.open`
        if (d > (inOpen(x, z) ? PATIO_RIM.open : PATIO_RIM.lot)) continue;
        checked++;
        expect(f.h[j * f.nx + i] / 100, `${x},${z + 160}`).toBeLessThanOrEqual(y + 0.005);
      }
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('genau ein Sonnensegel lag über dem Schmiedeplatz – es entfällt, alle anderen bleiben', () => {
    const over = ANKER_SPOTS.sails.filter(([x, z]) => overSmithy(x, z));
    expect(over).toEqual([[-36, -37.5]]);
  });
});
