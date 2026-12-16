// Patch 4.9.8a-Rescue – Gischt nah an der Kamera, Mauerenden an Haustreppen (Schmiede und Mauern: ankerSmithy/ankerWatertight/ankerClearance)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SPRAY_NEAR, sprayMaxSize, sprayNearK } from '../src/world/seaSpray';
import { RETAIN_REACH } from '../src/world/anker/ankerFort';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', f), 'utf8');

describe('Gischt nah an der Kamera (4.9.8a-Rescue D)', () => {
  it('unter 4 m unsichtbar, ab 10 m voll, dazwischen stetig steigend', () => {
    for (const d of [0, 1, 2.5, SPRAY_NEAR.fade0]) expect(sprayNearK(d)).toBe(0);
    for (const d of [SPRAY_NEAR.fade1, 15, 200]) expect(sprayNearK(d)).toBe(1);
    let last = 0;
    for (let d = SPRAY_NEAR.fade0; d <= SPRAY_NEAR.fade1; d += 0.25) {
      const k = sprayNearK(d);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
  });

  it('nahe Schleier bleiben klein (höchstens 0,3 × Abstand), ferne unverändert', () => {
    expect(sprayMaxSize(2)).toBeCloseTo(0.6, 6);
    expect(sprayMaxSize(10)).toBeCloseTo(3, 6);
    // die größte Fahne (1,6 + 2,6) × 1,85 ≈ 7,8 m bleibt ab 26 m Abstand ungedeckelt
    expect(sprayMaxSize(26)).toBeGreaterThan((1.6 + 2.6) * 1.85);
  });

  it('nur CPU: dasselbe Shader-Programm, die Seewelt reicht die Kamera durch', () => {
    const s = src('world/seaSpray.ts');
    expect(s).toMatch(/customProgramCacheKey = \(\) => 'sk-seaspray1'/);
    expect(s).not.toMatch(/uCam|cameraPosition/);
    expect(src('world/seaWorld.ts')).toMatch(/this\.seaSpray\.update\(frameDt, this\.camera\.position[,)]/);
  });
});

describe('Mauerenden an Haustreppen (4.9.8a-Rescue A)', () => {
  it('ein offenes Ende läuft bis 0,6 m weit an den Grundriss einer Haustreppe heran', () => {
    expect(RETAIN_REACH).toBe(0.6);
    const f = src('world/anker/ankerFort.ts');
    expect(f).toMatch(/gap\(p0, -S\.ex, -S\.ez\)/);
    expect(f).toMatch(/gap\(p1, S\.ex, S\.ez\)/);
  });
});

describe('Gelände an Gassentreppen und Fundamentstreifen über Patios (4.9.8a-Rescue A)', () => {
  // ein Bau für beide Prüfungen (Offline-Nachbau von `buildTown`)
  let built: import('./helpers/ankerBuild').AnkerBuilt | null = null;
  const town = async () => (built ??= (await import('./helpers/ankerBuild')).buildAnkerOffline());

  it('kein Geländekeil über den Stufen der sieben Gassentreppen (vorher bis 1,05 m an der Wange)', async () => {
    const A = await town();
    const { ANKER_STAIRS, fineGround, fineMask, COB_LIFT } = await import('../src/world/anker/ankerField');
    const f = A.fine as any;
    // gezeichnetes Gelände: ausgelassene Zellen liegen als Platte unter ihrem tiefsten Eckpunkt (zählen hier nicht)
    const top = (x: number, z: number) => {
      if (f.skip[Math.floor(z - f.z0) * f.nx + Math.floor(x - f.x0)]) return -Infinity;
      const y = fineGround(f, x, z);
      return fineMask(f, f.cob, x, z) > 0 ? y + COB_LIFT : y;
    };
    expect(ANKER_STAIRS.length).toBe(7);
    for (const s of ANKER_STAIRS) {
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len;
      let worst = 0;
      for (let l = 0.05; l < s.len - 0.05; l += 0.1) for (let o = -s.hw - 0.05; o <= s.hw + 0.05 + 1e-9; o += 0.1) {
        const x = s.ax + ux * l - uz * o, z = s.az + uz * l + ux * o, t = l / s.len;
        const step = s.ay + ((s.by - s.ay) * (Math.floor(t * s.n) + 1)) / s.n;
        worst = Math.max(worst, top(x, z) - step);
      }
      expect(worst, s.id).toBeLessThan(0.05);
    }
  });

  it('keine flache Wangenmauer zwischen Gassentreppe und nahem Haus; hohe Hangkanten behalten ihre Mauer', async () => {
    const A = await town();
    const { ANKER_STAIRS } = await import('../src/world/anker/ankerField');
    const { CHEEK_HOUSE } = await import('../src/world/anker/ankerFort');
    const R = (A.sink.retains as import('../src/world/anker/ankerTown').RetainFoot[]).filter((r) => r.src === 'stair');
    const segD = (x: number, z: number, a: readonly number[], b: readonly number[]) => {
      const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / l2));
      return Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
    };
    // Gasse A (Welt −3 | 125): bis 0,56 m Sprung, Haus 0,3 – 0,8 m neben der Wange – dort standen Stufenplatten neben der Treppe
    let checked = 0;
    for (const s of ANKER_STAIRS) {
      const ux = (s.bx - s.ax) / s.len, uz = (s.bz - s.az) / s.len;
      for (const side of [-1, 1]) for (let l = 0.3; l < s.len - 0.3; l += 0.25) {
        const v = side * (s.hw + 0.06), x = s.ax + ux * l - uz * v, z = s.az + uz * l + ux * v;
        const ox = x - uz * side * CHEEK_HOUSE.far, oz = z + ux * side * CHEEK_HOUSE.far;
        if (!A.inLot(ox, oz)) continue;
        for (const r of R) if (segD(x, z, r.line[0], r.line[1]) < 0.1) {
          checked++;
          expect(r.top - r.low, `${s.id} bei Welt (${x.toFixed(1)} | ${(z + 160).toFixed(1)})`).toBeGreaterThan(CHEEK_HOUSE.flush);
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    // Welt −39 | 136 (Treppe 1, bis 2,7 m) und −19 | 148 (Treppe 4): die Mauer fasst den Hang, kein Pflasterbuckel über den Stufen
    for (const [x, z] of [[-39.5, 137 - 160], [-19.2, 148.3 - 160]]) expect(R.some((r) => segD(x, z, r.line[0], r.line[1]) < 0.5), `Mauer bei (${x} | ${z + 160})`).toBe(true);
  }, 120000);

  it('kein Fundamentstreifen schwebt über einem tieferen Boden; jede Mauer bleibt stehen', async () => {
    const A = await town();
    const { ankerFloorBelow } = await import('../src/world/anker/ankerField');
    const { APRON_FLOAT } = await import('../src/world/anker/ankerFort');
    // am Hof bei Welt x 2,5 / z 135 lagen zwei Streifen 0,5 und 0,9 m über der Patio-Platte
    expect(A.aprons).toBeGreaterThanOrEqual(2);
    let walls = 0;
    for (const r of A.sink.retains as import('../src/world/anker/ankerTown').RetainFoot[]) {
      walls++;
      if (!r.apron || r.sea) continue;
      const [L0, L1] = [r.poly[0], r.poly[1]], [q0, q1] = r.line;
      let hit = 0;
      for (const u of [0.15, 0.5, 0.85]) for (const v of [0.3, 0.75]) {
        const ax = q0[0] + (q1[0] - q0[0]) * u, az = q0[1] + (q1[1] - q0[1]) * u, bx = L0[0] + (L1[0] - L0[0]) * u, bz = L0[1] + (L1[1] - L0[1]) * u;
        if (Number.isFinite(ankerFloorBelow(ax + (bx - ax) * v, az + (bz - az) * v, r.low - APRON_FLOAT.lift))) hit++;
      }
      expect(hit, `Streifen bei (${q0[0].toFixed(1)}, ${q0[1].toFixed(1)})`).toBeLessThan(6 * APRON_FLOAT.share);
    }
    // die Bereinigung nimmt nur Streifen weg, nie ein Mauerstück
    expect(walls).toBeGreaterThan(300);
  }, 120000);
});
