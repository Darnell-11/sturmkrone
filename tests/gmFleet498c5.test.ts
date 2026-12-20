import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { GOLD_MASTER, GOLD_MASTER_IDS, gmBowOf, gmCeilingX, gmHalfWidth, gmHullX, gmOpenOf, gmUpperX, goldMasterLayout, hasGoldMaster } from '../src/data/shipGoldMaster';
import { DRY_CASTLE, DRY_CASTLE_SIDE, DRY_DECK, DRY_INSET, dryHalfAt, dryHullSpec, dryInside, gmProfileY, packDryHull, DRY_GLSL } from '../src/world/dryHull';
import { hullBase, hullFnsOf } from '../src/entities/ship/hullMath';
import { rakeAt, sheerAt } from '../src/entities/ship/bowRig';
import { HULL_WALL } from '../src/data/shipSockets';
import { BERTH, berthModeOf, bowOverhang } from '../src/data/berthPlan';
import { readShipParam } from '../src/data/shipEvoLook';
import { deckHeightOf } from '../src/data/shipVisuals';
import { SHIP_POOL } from '../src/core/shipClassPool';
import { RIG_CLEAR, quarterZones, rakePoint, rigClearance, gmSailFootMin, yardPlan } from '../src/entities/ship/rigClearance';
import { clearShadowMapAfterDraw } from '../src/render/dispose';
import { TENDER, fallreepSide, pierTenderSpot, stepTenderHop, tenderHopTotal, tenderLabel, type TenderHop, type TenderStep } from '../src/world/tenderBoat';

// 4.9.8c-5 Pflichttest der Flotte: sieben Gold-Master-Klassen nach der Tabelle des Auftrags (Kanonen je Stufe, Bug, Unterdeck, Sockel, Pumpen),
// Dateien und Budgets, Liegeplatz-Regeln, QA-Schalter ?ship= und das Beiboot der Reede (reine Regeln).

const cls = (id: string) => SHIP_CLASSES.find((c) => c.id === id)!;

/** Kanonen je Seite auf Stufe 1 … 5, Buggeschütze, Kopffreiheit im Unterdeck (m), Leck-Sockel, Pumpen, Tabelle des Auftrags */
const TABLE: Record<string, { L: number; W: number; masts: number; guns: number[]; bow: number[]; head: number; sockets: number; pumps: number }> = {
  schaluppe: { L: 18, W: 5.8, masts: 1, guns: [1, 2, 2, 3, 3], bow: [0, 0, 0, 1, 1], head: 2.45, sockets: 6, pumps: 0 },
  brigg: { L: 24, W: 7.2, masts: 2, guns: [1, 2, 3, 4, 4], bow: [0, 0, 1, 1, 1], head: 2.55, sockets: 10, pumps: 0 },
  korvette: { L: 30, W: 8.4, masts: 3, guns: [1, 2, 4, 5, 6], bow: [0, 0, 0, 2, 2], head: 2.6, sockets: 12, pumps: 0 },
  fregatte: { L: 38, W: 10, masts: 3, guns: [1, 3, 5, 7, 8], bow: [0, 0, 2, 2, 2], head: 2.65, sockets: 16, pumps: 1 },
  galeone: { L: 46, W: 12.5, masts: 3, guns: [1, 3, 5, 8, 10], bow: [0, 0, 2, 2, 2], head: 2.75, sockets: 20, pumps: 2 },
  linienschiff: { L: 58, W: 15, masts: 3, guns: [1, 4, 6, 9, 12], bow: [0, 0, 2, 2, 2], head: 2.85, sockets: 24, pumps: 2 },
  leviathan: { L: 74, W: 19, masts: 4, guns: [1, 4, 7, 10, 14], bow: [0, 0, 2, 2, 2], head: 3.0, sockets: 24, pumps: 2 },
};

describe('Flotte 4.9.8c-5 – Baupläne aller sieben Klassen', () => {
  it('jede Klasse hat einen Gold-Master mit Bauplan; Längen und Breiten sind unverändert (Spielstände)', () => {
    expect([...GOLD_MASTER_IDS]).toEqual(Object.keys(TABLE));
    for (const [id, t] of Object.entries(TABLE)) {
      const c = cls(id);
      expect(hasGoldMaster(id)).toBe(true);
      expect(c.L).toBe(t.L);
      expect(c.W).toBe(t.W);
      expect(c.masts.length).toBe(t.masts);
      expect(goldMasterLayout(c)).not.toBeNull();
    }
  });

  it('Kanonen je Seite auf Stufe 1 … 5 und Buggeschütze nach der Tabelle; Stufe 1 = genau eine Kanone je Seite', () => {
    for (const [id, t] of Object.entries(TABLE)) {
      const P = GOLD_MASTER[id];
      for (let s = 1; s <= 5; s++) {
        const open = gmOpenOf(id, s);
        expect(open.length, `${id} Stufe ${s}`).toBe(t.guns[s - 1]);
        expect(new Set(open).size).toBe(open.length);
        for (const i of open) expect(i >= 0 && i < P.ports.length).toBe(true);
        expect(gmBowOf(id, s), `${id} Bug ${s}`).toBe(t.bow[s - 1]);
      }
      // Pforten der höchsten Stufe sind eine Obermenge der kleineren (Ausbau öffnet nur, schließt nie)
      for (let s = 1; s < 5; s++) for (const i of gmOpenOf(id, s)) expect(gmOpenOf(id, s + 1)).toContain(i);
      // Stufe 1: alle übrigen Pforten bleiben vernagelt
      expect(P.ports.length - gmOpenOf(id, 1).length).toBe(P.ports.length - 1);
    }
  });

  it('Kanonen-Pforten liegen im Rumpf, nie im Zugang und nie übereinander', () => {
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!, P = GOLD_MASTER[id];
      const zs = [...P.ports].sort((a, b) => a - b);
      for (let i = 1; i < zs.length; i++) expect(zs[i] - zs[i - 1], `${id} Pfortenabstand`).toBeGreaterThan(P.port.w + 0.2);
      for (const z of P.ports) {
        expect(Math.abs(z)).toBeLessThan(c.L / 2 - 1);
        // neue Klassen mit 0,4 m Luft zum herausnehmbaren Zugangsstück; die Fregatte ist der unveränderte Gold-Master (9 cm, ohne Überschneidung)
        expect(Math.abs(z - GL.entry.z) - GL.entry.half - P.port.w / 2, `${id} Pforte im Zugang`).toBeGreaterThan(id === 'fregatte' ? 0.05 : 0.4);
      }
    }
  });

  it('Unterdeck: Kopffreiheit je Klasse (Deckenbalken bis Boden) und Treppe zum Unterdeck', () => {
    for (const [id, t] of Object.entries(TABLE)) {
      const c = cls(id), P = GOLD_MASTER[id], D = deckHeightOf(c);
      const head = D + P.lowerCeil - P.lowerFloorY;
      expect(head, `${id} Kopffreiheit`).toBeGreaterThanOrEqual(t.head - 1e-9);
      expect(!!P.twinStair, `${id} Doppeltreppe`).toBe(['galeone', 'linienschiff', 'leviathan'].includes(id));
    }
  });

  it('Leck-Sockel und Lenzpumpen je Klasse; Heck-Optik der großen Klassen', () => {
    for (const [id, t] of Object.entries(TABLE)) {
      const GL = goldMasterLayout(cls(id))!;
      expect(GL.sockets.length, `${id} Sockel`).toBe(t.sockets);
      expect(GL.damage.pumps.length, `${id} Pumpen`).toBe(t.pumps);
      expect(!!GL.damage.pump).toBe(t.pumps > 0);
    }
    expect(goldMasterLayout(cls('linienschiff'))!.style.lowerPorts).toBe(true);
    expect(goldMasterLayout(cls('linienschiff'))!.style.galleries).toBe(2);
    expect(goldMasterLayout(cls('leviathan'))!.style.galleries).toBe(2);
    expect(goldMasterLayout(cls('leviathan'))!.style.crown).toBe(true);
  });
});

describe('Flotte 4.9.8c-5 – Rahen und Segel über Achterdeck, Treppen und Steuer (≥ 3,0 m) für alle Klassen', () => {
  for (const id of GOLD_MASTER_IDS) {
    it(`${id}: 0 Eckpunkte im Lauf- und Kameraraum, Freiraum ≥ ${RIG_CLEAR.min} m`, () => {
      const c = cls(id), GL = goldMasterLayout(c)!, D = deckHeightOf(c);
      const zones = quarterZones(GL.quarter, D, c.W / 2, { x: GL.points.helm[0], z: GL.points.helm[2] });
      const sc = c.L / 15;
      for (const [dimK, billow] of [[0.85, 1.3], [1, 1], [1, 0.78]]) {
        const pts: number[] = [];
        c.masts.forEach((mz, mi) => {
          const z = mz * c.L;
          const h = c.mh * (mi === 0 && c.masts.length > 1 ? 0.92 : mi === c.masts.length - 1 && c.masts.length > 2 ? 0.8 : 1);
          const rake = GL.masts[mi].rake;
          // wie `buildShip`: Tuch über Achterdeck und Treppen endet bei `sailFootMin`
          for (const y of yardPlan(c.L, c.W, D, h, dimK, gmSailFootMin(zones, z, h, rake, sc))) {
            const bz = 1.05 * sc * billow * 1.1;
            for (const fx of [-0.5, -0.25, 0, 0.25, 0.5]) {
              for (const [py, pz] of [[y.yardY, z], [y.sailY - y.sh / 2, z + 0.15], [y.sailY - y.sh / 2, z + 0.15 + bz], [y.sailY, z + 0.15 + bz]]) {
                const [ry, rz] = rakePoint(py, pz, D, z, rake);
                pts.push(fx * (py === y.yardY ? y.w : y.sw), ry, rz);
              }
            }
          }
        });
        const r = rigClearance(pts, zones);
        expect(r.inside, `${id} dimK ${dimK} ${JSON.stringify(r)}`).toBe(0);
        expect(r.min).toBeGreaterThanOrEqual(RIG_CLEAR.min);
      }
    });
  }
  // 4.9.8c-11: das Untersegel der großen Klassen reicht tiefer (`courseDepth`) – über dem Achterdeck kürzt die Freiraum-Regel jetzt auch das
  // Besan-Untersegel der Fregatte; Fock- und Großmast bleiben voll, und gekürzt wird nur das unterste Segel
  it('Gold-Master: nur das unterste Segel des achtersten Masts wird über dem Achterdeck gekürzt (Korvette und Fregatte)', () => {
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!, D = deckHeightOf(c), sc = c.L / 15;
      const zones = quarterZones(GL.quarter, D, c.W / 2, { x: GL.points.helm[0], z: GL.points.helm[2] });
      let changed = 0;
      c.masts.forEach((mz, mi) => {
        const z = mz * c.L;
        const h = c.mh * (mi === 0 && c.masts.length > 1 ? 0.92 : mi === c.masts.length - 1 && c.masts.length > 2 ? 0.8 : 1);
        const a = yardPlan(c.L, c.W, D, h, 1), b = yardPlan(c.L, c.W, D, h, 1, gmSailFootMin(zones, z, h, GL.masts[mi].rake, sc));
        a.forEach((y, i) => { if (Math.abs(y.sh - b[i].sh) > 1e-9) { changed++; if (id === 'fregatte' || id === 'korvette') { expect(mi, id).toBe(c.masts.length - 1); expect(i, id).toBe(0); } } });
      });
      if (id === 'korvette' || id === 'fregatte') expect(changed, id).toBeGreaterThan(0);
    }
  });
});

describe('Flotte 4.9.8c-5 – Trocken-Maske der Blender-Rümpfe', () => {
  // Die alte Maske (Netz `hullGeometry2`) zog unter der Wasserlinie um eine Profilzeile und mit steiler Bilge ein: bei der Schaluppe (Tiefgang 1 m)
  // lag sie 10 cm unter der Wasserlinie 0,5 m vor der Wegerung – im Orkan (0,37 rad Krängung) stand nachts Meer im Unterdeck. Gold-Master-Rümpfe
  // nutzen jetzt das Profil des Blender-Rumpfs. Geprüft wird gegen die ECHTEN Blender-Teile: die Wegerung aus der Tabelle des Bauplans
  // (`ceiling`, so interpoliert wie `ceil_x` in gmship_decks.py) und die Außenhaut so gebaut wie `build_hull_skin` in gmship_hull.py.
  type Doc = { layout: { D: number; lower: { z0: number; z1: number; floorY: number } }; hull: { draft: number; stations: { t: number }[]; wales: { a: number; b: number; off: number }[] }; ceiling: { z: number; ys: number[][] }[] };
  const docOf = (id: string): Doc => JSON.parse(readFileSync(`tools/blender/${id}_layout.json`, 'utf8'));
  const specOf = (id: string) => { const c = cls(id), GL = goldMasterLayout(c)!; return dryHullSpec(c, GL.D, false, { z0: GL.quarter.z1, z1: GL.fore.z0 }, true); };
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const smooth = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

  it('unter den Kastellen reicht die Maske bis knapp unter das Kastelldeck und bleibt dabei innerhalb der senkrechten Bordwand', () => {
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!, s = specOf(id);
      expect(DRY_CASTLE.aft, id).toBeLessThan(GL.quarter.top);
      expect(DRY_CASTLE.fore, id).toBeLessThan(GL.fore!.top);
      for (const [z, h] of [[(GL.quarter.z0 + GL.quarter.z1) / 2, DRY_CASTLE.aft - 0.05], [GL.fore!.z0 + 1, DRY_CASTLE.fore - 0.05]]) {
        const y = GL.D + h, t = z / s.hl;
        expect(dryInside(s, 0, y, z), `${id} z ${z}`).toBe(true);
        expect(dryHalfAt(s, t, y, t), `${id} z ${z}`).toBeLessThan(gmHullX(c, z, y) - 0.02);
        // offenes Hauptdeck unverändert: dort endet die Maske an der Deck-Oberfläche
        const zw = (GL.quarter.z1 + GL.fore!.z0) / 2;
        expect(dryInside(s, 0, GL.D + 0.1, zw), id).toBe(false);
      }
    }
  });
  it('unter den Kastellen über dem Deck reicht die Maske bis an Kajüten- und Schanzkleid-Innenwand und bleibt ≥ 1 cm innerhalb der Außenhaut (Linienschiff: Meer am Kajütenboden bei 24° Krängung)', () => {
    type Row = { z: number; cabin: number; bwMain: number; bwTop: number };
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), GL = goldMasterLayout(c)!, s = specOf(id);
      const G = (JSON.parse(readFileSync(`tools/blender/${id}_layout.json`, 'utf8')) as { grid: Row[] }).grid;
      const st = G[1].z - G[0].z;
      const lerp = (z: number, k: keyof Row) => { const i = clamp((z - G[0].z) / st, 0, G.length - 1.0001), i0 = Math.floor(i), u = i - i0; return G[i0][k] + (G[i0 + 1][k] - G[i0][k]) * u; };
      let n = 0, shortMax = 0, outMin = 9;
      for (let z = -s.hl + 1; z <= s.hl - 1.5; z += 0.1) {
        const aft = z < GL.quarter.z1 - 0.05, fore = z > GL.fore!.z0 + 0.05;
        if (!aft && !fore) continue;
        const need = aft ? Math.max(lerp(z, 'cabin'), lerp(z, 'bwMain'), lerp(z, 'bwTop')) : Math.max(lerp(z, 'bwMain'), lerp(z, 'bwTop'));
        const yTop = GL.D + sheerAt(clamp(z / s.hl, -1, 1), c.L);
        for (let dy = 0; dy <= (aft ? DRY_CASTLE.aft : DRY_CASTLE.fore); dy += 0.1) {
          const y = GL.D + dy, half = dryHalfAt(s, z / s.hl, y, z / s.hl);
          if (half <= 0 || !dryInside(s, 0, y, z)) continue;
          n++;
          shortMax = Math.max(shortMax, need - half);
          outMin = Math.min(outMin, (y > yTop ? gmUpperX(c, z, y) : gmHullX(c, z, y)) - half);
        }
      }
      expect(n, id).toBeGreaterThan(200);
      // Innenwand abgedeckt (höchstens 1 cm Rest an einer Stelle im Leviathan-Heck); außen 1,5 cm Luft zur Kurve (der Blender-Rumpf liegt bis 0,45 cm innen)
      expect(shortMax, id).toBeLessThan(0.01);
      expect(outMin, id).toBeGreaterThan(DRY_CASTLE_SIDE.edge - 0.0005);
    }
    // Der Blender-Rumpf folgt im Bereich der Maske der glatten Grundriss-Kurve (Spanten an den Enden dicht; unter 38 m ausgedünnt wie gmship_hull.py)
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), DET = clamp((c.L - 18) / 20, 0, 1);
      let sts = docOf(id).hull.stations as unknown as { z: number; w: number }[];
      if (c.L < 38 && sts.length > 20) {
        const N = sts.length, m = Math.max(20, Math.round(N * (0.36 + 0.64 * DET)));
        sts = [...new Set(Array.from({ length: m }, (_, i) => Math.round((i * (N - 1)) / (m - 1))))].sort((a, b) => a - b).map((i) => sts[i]);
      }
      let sag = 0;
      for (let i = 0; i + 1 < sts.length; i++) for (let k = 1; k < 10; k++) {
        const z = sts[i].z + (sts[i + 1].z - sts[i].z) * k / 10;
        if (z < -c.L / 2 + DRY_INSET + 0.006 * c.L || z > 0.92 * c.L / 2) continue;
        sag = Math.max(sag, gmHalfWidth(c, z) - (sts[i].w + (sts[i + 1].w - sts[i].w) * k / 10));
      }
      expect(sag, id).toBeLessThan(DRY_CASTLE_SIDE.edge - 0.004);
    }
    // gleiche Zahlen im Shader
    expect(DRY_GLSL).toContain(`edge = ${DRY_CASTLE_SIDE.edge};`);
    expect(DRY_GLSL).toContain('wd = max(0.04, skDryW(sp, t)) * hw;');
  });

  /** `ceil_x` aus gmship_decks.py: Tabelle je z (0,4 m), je Zeile linear in y */
  const ceilX = (C: Doc['ceiling'], z: number, y: number) => {
    const st = C[1].z - C[0].z, i = clamp((z - C[0].z) / st, 0, C.length - 1.0001), i0 = Math.floor(i), u = i - i0;
    const at = (ys: number[][]) => {
      if (y <= ys[0][0]) return ys[0][1];
      for (let k = 0; k + 1 < ys.length; k++) if (ys[k][0] <= y && y <= ys[k + 1][0]) return ys[k][1] + (ys[k + 1][1] - ys[k][1]) * (y - ys[k][0]) / (ys[k + 1][0] - ys[k][0]);
      return ys[ys.length - 1][1];
    };
    return at(C[i0].ys) + (at(C[i0 + 1].ys) - at(C[i0].ys)) * u;
  };

  it('die Wegerung im Unterdeck liegt bei jeder Klasse in der Maske (Boden bis Decke, Schott bis Schott, 1 cm dahinter noch trocken)', () => {
    for (const id of GOLD_MASTER_IDS) {
      const d = docOf(id), lo = d.layout.lower, D = d.layout.D, s = specOf(id);
      let n = 0, miss = 0, first = '';
      for (let z = lo.z0; z <= lo.z1 + 1e-9; z += 0.1) for (let y = lo.floorY - 0.05; y <= D - 0.1 + 1e-9; y += 0.04) {
        const x = ceilX(d.ceiling, z, y) + 0.01;
        if (!(x > 0.3)) continue;
        n++;
        if (!dryInside(s, x, y, z)) { miss++; if (!first) first = `${id} (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`; }
      }
      expect(n, id).toBeGreaterThan(5000);
      expect(first, id).toBe('');
      expect(miss, id).toBe(0);
    }
  });

  it('die Maske endet überall innerhalb der Blender-Außenhaut, über Wasser mindestens eine Wanddicke dahinter (0 Lücken außen, alle Spanten, Kupfer bis Schandeckel)', () => {
    const UW: [number, number][] = [[0, -1.05], [0.12, -1.03], [0.3, -0.96], [0.5, -0.82], [0.7, -0.6], [0.86, -0.33], [0.95, -0.1], [1.0, 0]];
    // _catmull aus gmship_hull.py (3 Teilpunkte je Abschnitt, nie innerhalb der Geraden)
    const cat: [number, number][] = [];
    for (let i = 0; i + 1 < UW.length; i++) {
      const p0 = UW[Math.max(0, i - 1)], p1 = UW[i], p2 = UW[i + 1], p3 = UW[Math.min(UW.length - 1, i + 2)];
      for (let k = 0; k < 3; k++) {
        const t = k / 3, t2 = t * t, t3 = t2 * t;
        const f = (a: number, b: number, c: number, e: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - e) * t2 + (-a + 3 * b - 3 * c + e) * t3);
        cat.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    cat.push(UW[UW.length - 1]);
    const UWC = cat.map(([x, fy]) => {
      let lin = 0;
      for (let i = 0; i + 1 < UW.length; i++) if (UW[i][1] - 1e-9 <= fy && fy <= UW[i + 1][1] + 1e-9) lin = UW[i][0] + (UW[i + 1][0] - UW[i][0]) * ((fy - UW[i][1]) / ((UW[i + 1][1] - UW[i][1]) || 1));
      return [Math.max(x, lin), fy] as [number, number];
    }).filter((p) => p[1] < 0);
    const resample = (pts: [number, number][], n: number) => {
      const acc = [0];
      for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const out: [number, number][] = []; let j = 0;
      for (let k = 0; k <= n; k++) {
        const sv = (acc[acc.length - 1] * k) / n;
        while (j < pts.length - 2 && acc[j + 1] < sv) j++;
        const u = (sv - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]);
        out.push([pts[j][0] + (pts[j + 1][0] - pts[j][0]) * u, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * u]);
      }
      return out;
    };
    // 4.9.8c-9: Spantform mit Tumblehome = HULL_SECTION (gmlib.py base() rechnet dieselbe Kurve)
    const base = hullBase;
    let n = 0, bad = 0, first = '';
    for (const id of GOLD_MASTER_IDS) {
      const c = cls(id), d = docOf(id), D = d.layout.D, L = c.L, HL = L / 2, DRAFT = d.hull.draft, fn = hullFnsOf(id), s = specOf(id);
      const DET = clamp((L - 18) / 20, 0, 1), FC = 0.15 / D, nUw = 7 + Math.round(4 * DET);
      let st = d.hull.stations.map((q) => q.t);
      if (L < 38 && st.length > 20) {
        const N = st.length, m = Math.max(20, Math.round(N * (0.36 + 0.64 * DET)));
        st = [...new Set(Array.from({ length: m }, (_, i) => Math.round((i * (N - 1)) / (m - 1))))].sort((a, b) => a - b).map((i) => st[i]);
      }
      const W = (t: number) => Math.max(0.04, fn.widthAt(t)) * c.W / 2;
      const hullX = (t: number, f: number, off: number) => {
        const tuck = t < 0 ? 0.035 * smooth(0, -0.95, t) : 0, flare = t > 0 ? 0.11 * smooth(0.15, 0.95, t) : 0;
        return (base(f) + off) * (1 - tuck * f * f + flare * f) * W(t);
      };
      const place = (t: number, px: number, py: number): [number, number, number] => {
        const z = t * HL, rise = sheerAt(t, L), rk = rakeAt(t, L);
        const pyy = py < 0 ? py * (1 - Math.max(0, t - 0.85) * 1.6) : py;
        const topK = clamp((py + 0.3) / (D + 0.3), 0, 1), hK = clamp((py + DRAFT) / (D + DRAFT), 0, 1);
        const counter = t < -0.78 ? smooth(0, 1, (-0.78 - t) / 0.22) * L * 0.04 * (1 - hK) ** 1.5 : 0;
        return [px, pyy + (py > 0.5 ? rise : rise * Math.max(0, (py + 1.05) / (D + 1.05))), z + counter + rk * topK ** 1.3];
      };
      // skin_levels
      const w = d.hull.wales, lv: [number, number][] = [[FC, 0]];
      const band = (fa: number, fb: number, k: number) => { for (let i = 1; i <= k; i++) lv.push([fa + ((fb - fa) * i) / k, 0]); };
      band(FC, w[0].a, 3);
      for (let i = 0; i < w.length; i++) {
        lv.push([w[i].a, w[i].off], [w[i].b, w[i].off]);
        if (i === w.length - 1) break;
        lv.push([w[i].b, 0]); band(w[i].b, w[i + 1].a, i === 0 ? 4 : i === 1 ? 3 : 2);
      }
      const cols = st.map((t) => {
        const uw: [number, number][] = UWC.map(([x, fy]) => [x * W(t), fy * DRAFT]);
        uw.push([hullX(t, 0, 0), 0]);
        // Kiel bis Wasserlinie gleichmäßig, die Wasserlinie als eigener Punkt, darüber der Kupferrand (15 cm)
        const col = [...resample(uw, nUw - 1), [hullX(t, FC, 0), FC * D] as [number, number]].map(([px, py]) => place(t, px, py));
        for (const [f, off] of lv.slice(1)) col.push(place(t, hullX(t, f, off), f * D));
        return col;
      });
      for (let i = 0; i + 1 < cols.length; i++) for (let k = 0; k + 1 < cols[i].length; k++) {
        const A = cols[i][k], B = cols[i][k + 1], C = cols[i + 1][k + 1], E = cols[i + 1][k];
        // Normale aus den Diagonalen, nach außen (weg von der Achse in halber Deckshöhe)
        const d1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], d2 = [B[0] - E[0], B[1] - E[1], B[2] - E[2]];
        let nx = d1[1] * d2[2] - d1[2] * d2[1], ny = d1[2] * d2[0] - d1[0] * d2[2], nz = d1[0] * d2[1] - d1[1] * d2[0];
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-9) continue;
        nx /= nl; ny /= nl; nz /= nl;
        const mx = (A[0] + B[0] + C[0] + E[0]) / 4, my = (A[1] + B[1] + C[1] + E[1]) / 4;
        if (nx * mx + ny * (my - D * 0.5) < 0) { nx = -nx; ny = -ny; nz = -nz; }
        // Stufen der Berghölzer (waagrechte Ringe zwischen glatter Haut und Bergholz) liegen selbst auf der Haut: ohne innen und außen
        if (Math.abs(A[1] - B[1]) < 1e-6 && Math.abs(E[1] - C[1]) < 1e-6) continue;
        for (const [u, v] of [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) {
          const P = [0, 1, 2].map((q) => (A[q] * (1 - u) + E[q] * u) * (1 - v) + (B[q] * (1 - u) + C[q] * u) * v);
          // über Wasser mindestens eine Wanddicke, darunter mindestens 2,5 cm (Rand dort 3 cm angehoben; Wasser erreicht den Boden nur innen);
          // unter den Kastellen über dem Deck ist die Bordwand zugleich Kajüten- bzw. Schanzkleidwand: dort mindestens 4 mm (DRY_CASTLE_SIDE.edge
          // 1,5 cm vor der glatten Kurve, die Sehnen des Blender-Rumpfs liegen bis 0,95 cm innen; 4.9.8c-5)
          const castle = P[1] >= D - DRY_DECK && (P[2] / HL <= s.oa || P[2] / HL >= s.ob);
          for (const dep of castle ? [-0.05, 0, 0.004] : P[1] >= 0 ? [-0.05, 0, 0.06, HULL_WALL - 0.001] : [-0.05, 0, 0.025]) {
            n++;
            const qx = P[0] - nx * dep, qy = P[1] - ny * dep, qz = P[2] - nz * dep;
            // Unter den Kastellen reicht die Maske bis in den Schandeckel: ein Punkt, der von der glatten Haut darunter schräg nach oben in dieses
            // Bergholz wandert, liegt im Holz (keine Lücke im Meer)
            if (castle) {
              const tq = qz / HL, fq = (qy - sheerAt(tq, L)) / D, wl = w[w.length - 1];
              if (fq >= wl.a && fq <= wl.b && Math.abs(qx) <= hullX(tq, fq, wl.off)) continue;
            }
            if (dryInside(s, qx, qy, qz)) { bad++; if (!first) first = `${id} (${qx.toFixed(3)}, ${qy.toFixed(3)}, ${qz.toFixed(3)}) Tiefe ${dep}`; }
          }
        }
      }
    }
    expect(n).toBeGreaterThan(50000);
    expect(first).toBe('');
    expect(bad).toBe(0);
  });

  it('Schaluppe 10 cm unter der Wasserlinie: Maske reicht jetzt hinter die Wegerung (vorher 0,5 m davor); Schalter im Vorzeichen des Tiefgangs', () => {
    const c = cls('schaluppe'), GL = goldMasterLayout(c)!, D = GL.D, z = -3, y = -0.1;
    const old = dryHullSpec(c, D, false, { z0: GL.quarter.z1, z1: GL.fore.z0 }), gm = specOf('schaluppe');
    const t = z / gm.hl, lining = gmCeilingX(c, z, y);
    expect(dryHalfAt(old, t, y, t)).toBeLessThan(lining - 0.4);
    expect(dryHalfAt(gm, t, y, t)).toBeGreaterThan(lining + 0.1);
    expect(dryHalfAt(gm, t, y, t)).toBeLessThan(gmHullX(c, z, y) - DRY_INSET + 1e-9);
    // Umkehrung der Anhebung von hull_place
    for (const [py, rise] of [[-0.8, 0.6], [-0.2, 0.3], [0.3, 0.9], [0.7, 0.4], [-1.2, 0.5]]) {
      const yy = py + (py > 0.5 ? rise : rise * Math.max(0, (py + 1.05) / (D + 1.05)));
      expect(gmProfileY(yy, rise, D)).toBeCloseTo(py, 9);
    }
    const M: number[] = new Array(16).fill(0), S: number[] = [0, 0, 0, 0], I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    packDryHull(I, gm, M, S); expect(M[15]).toBeCloseTo(-gm.hk, 9);
    packDryHull(I, old, M, S); expect(M[15]).toBeCloseTo(old.hk, 9);
    expect(DRY_GLSL).toContain('bool gm = M[3].w < 0.0;');
    expect(DRY_GLSL).toContain('float skDryUw(float f)');
  });
});

describe('Flotte 4.9.8c-5 – Dateien, Kit und Speicher-Deckel', () => {
  it('jede Klasse hat ihre gepackte Datei (ohne Texturen), dazu der geteilte Kit und das Beiboot', () => {
    for (const id of GOLD_MASTER_IDS) {
      const f = `public/assets/ships/${id}/${id}.glb`;
      expect(existsSync(f), f).toBe(true);
      // 4.9.8c-9: 3 → 3,5 MiB (runde Spieren 20 – 24 Seiten, Kastell-Fassade, Deck-Leben; Leviathan 3,2 MiB) – der eigentliche Deckel ist der Pool (Ultra ≤ 335 MB)
      expect(statSync(f).size).toBeLessThan(3.5 * 1048576);
      expect(existsSync(`src/data/gm/${id}_mounts.json`)).toBe(true);
    }
    for (const t of ['ultra', 'high']) expect(existsSync(`public/assets/ships/kit/kit_${t}.glb`)).toBe(true);
    expect(statSync('public/assets/ships/kit/kit_ultra.glb').size).toBeLessThan(10 * 1048576);
    expect(statSync('public/assets/ships/props/prop_tender_rowboat.glb').size).toBeLessThan(1048576);
  });

  it('jedes Teil jeder Klassen-Datei trägt TEXCOORD_0 für den Trim-Atlas des Kits (ohne UV läge der Rumpf auf einem Texel: schwarz)', () => {
    for (const id of GOLD_MASTER_IDS) {
      const b = readFileSync(`public/assets/ships/${id}/${id}.glb`);
      const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { meshes: { primitives: { attributes: Record<string, number> }[] }[]; images?: unknown[] };
      const prims = j.meshes.flatMap((m) => m.primitives);
      expect(prims.length, id).toBeGreaterThan(20);
      expect(prims.filter((q) => !('TEXCOORD_0' in q.attributes)).length, id).toBe(0);
      expect(prims.filter((q) => 'COLOR_0' in q.attributes).length, id).toBeGreaterThan(prims.length * 0.8);
      expect(j.images ?? [], id).toHaveLength(0);
    }
  });

  it('jede Klasse passt mit dem Kit unter den Deckel (Hoch 115 MB, Ultra 335 MB; Kit gemessen 4.9.8c-8)', () => {
    // Schätzung wie `loadAsset`: Lage 12 + Normale 6 (Int16) + UV 8 + Schattierung 4 + Farb-Spur eines Anstrichs 12 Byte je Ecke, Index 2 bzw. 4 Byte
    const KIT_MB = { high: 85.4, ultra: 302.8 };
    for (const id of GOLD_MASTER_IDS) {
      const b = readFileSync(`public/assets/ships/${id}/${id}.glb`);
      const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as { meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[]; accessors: { count: number }[] };
      let bytes = 0;
      for (const m of j.meshes) for (const q of m.primitives) {
        const v = j.accessors[q.attributes.POSITION].count, i = q.indices != null ? j.accessors[q.indices].count : 0;
        bytes += v * 42 + i * (v > 65535 ? 4 : 2);
      }
      const mb = bytes / 1048576;
      expect(mb + KIT_MB.high, id).toBeLessThan(SHIP_POOL.capMb.high);
      expect(mb + KIT_MB.ultra, id).toBeLessThan(SHIP_POOL.capMb.ultra);
    }
  });

  it('höchstens drei Klassen im Speicher, Deckel Ultra 335 MB und Hoch 115 MB je Klasse (Klasse + Kit)', () => {
    expect(SHIP_POOL.maxClasses).toBe(3);
    expect(SHIP_POOL.capMb.ultra).toBeLessThanOrEqual(335);
    expect(SHIP_POOL.capMb.high).toBeLessThanOrEqual(115);
  });

  it('Gold-Master-Schiffe tragen keine Standard-Galionsfigur (Sockel frei für Beute-Figuren, Etappe 7)', () => {
    const src = readFileSync('src/entities/ship/shipBuilder.ts', 'utf8');
    // 4.9.8c-7: auch im Gold-Master-Ersatzbau (Modell noch nicht geladen) keine Standard-Figur, sonst ragt sie aus dem neuen Vorsteven
    expect(src).toContain('const fhId = GL || hasGoldMaster(c.id) ? null : figureheadModel(look.figurehead);');
  });
});

describe('Flotte 4.9.8c-5 – Wasserlauf an Bord, Fernstufe ohne Maske', () => {
  const src = readFileSync('src/world/seaWorld.ts', 'utf8');
  it('im Rumpfgrundriss eines schwimmenden Schiffs trägt das Deck (Unterdeck unter der Wasserlinie, Orkan-Kamm über Deck)', () => {
    expect(src).toMatch(/f\.waterY = this\.prologue \|\| this\.onFloatingDeck\(f\.x, f\.z, f\.y\) \? Number\.NaN : playerWaterY\(/);
    // sinkende Schiffe tragen nicht mehr
    expect(src).toMatch(/private onFloatingDeck[\s\S]{0,260}sinking <= 0[\s\S]{0,160}sinking <= 0/);
  });
  it('Schiffe in der Fernstufe (vereinfachte Hülle ohne Innenraum) bekommen keine Trockenmaske', () => {
    expect(src).toMatch(/const ok = \(sh: Ship\) => [^;]*!sh\.farModel;/);
  });
});

describe('Flotte 4.9.8c-5 – Liegeplätze, QA-Schalter', () => {
  it('Schaluppe bis Galeone am Steg, Linienschiff und Leviathan auf der Reede; Bug-Überhang nur ab 42 m', () => {
    for (const id of ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone']) expect(berthModeOf(cls(id)), id).toBe('steg');
    for (const id of ['linienschiff', 'leviathan']) expect(berthModeOf(cls(id)), id).toBe('reede');
    expect(BERTH.pierFree).toBe(42);
    expect(bowOverhang(38)).toBe(0);
    expect(bowOverhang(46)).toBe(4);
    expect(BERTH.anchorClear).toBeGreaterThanOrEqual(45);
  });

  it('?ship= nimmt nur bekannte Klassen', () => {
    const ids = SHIP_CLASSES.map((c) => c.id);
    expect(readShipParam('?ship=linienschiff&evo=5', ids)).toBe('linienschiff');
    expect(readShipParam('?evo=5&ship=schaluppe', ids)).toBe('schaluppe');
    expect(readShipParam('?ship=leviathan', ids)).toBe('leviathan');
    expect(readShipParam('?ship=drache', ids)).toBeNull();
    expect(readShipParam('?shipx=brigg', ids)).toBeNull();
    expect(readShipParam('', ids)).toBeNull();
  });
});

describe('Beiboot der Reede (4.9.8c-5)', () => {
  const pier = { ax: -6, az: 54, bx: -2, bz: -18, hw: 3, y: 1.65 };
  const len = Math.hypot(pier.bx - pier.ax, pier.bz - pier.az), ux = (pier.bx - pier.ax) / len, uz = (pier.bz - pier.az) / len;
  const along = (x: number, z: number) => (x - pier.ax) * ux + (z - pier.az) * uz;
  const across = (x: number, z: number) => (x - pier.ax) * -uz + (z - pier.az) * ux;

  it('das Stegboot liegt neben dem Steg (nicht darunter), der Standpunkt auf den Bohlen', () => {
    for (const side of [1, -1] as const) {
      const s = pierTenderSpot(pier, side);
      expect(along(s.x, s.z)).toBeCloseTo(len - TENDER.pierBack, 6);
      expect(Math.abs(across(s.x, s.z))).toBeCloseTo(pier.hw + TENDER.gap + TENDER.halfW, 6);
      expect(Math.sign(across(s.x, s.z))).toBe(side);
      expect(Math.abs(across(s.standX, s.standZ))).toBeLessThan(pier.hw - 0.3);
      expect(along(s.standX, s.standZ)).toBeGreaterThan(0);
      expect(along(s.standX, s.standZ)).toBeLessThan(len);
      expect(s.deckY).toBe(pier.y);
    }
  });

  it('Fallreep auf der Seite zum Steg', () => {
    // Steg im Westen (x < 0): die Bordseite, deren Relingspunkt näher am Steg liegt
    expect(fallreepSide({ x: -40, z: 0 }, { x: 5, z: 10 }, { x: -5, z: 10 })).toBe(-1);
    expect(fallreepSide({ x: -40, z: 0 }, { x: -5, z: 10 }, { x: 5, z: 10 })).toBe(1);
  });

  it('Überfahrt: Blende auf, Versetzen genau einmal in der Schwarzphase, Blende ab, Ende ohne Hänger', () => {
    const h: TenderHop = { dir: 'shore', t: 0, moved: false }, out: TenderStep = { fade: 0, move: false, done: false };
    let moves = 0, maxFade = 0, steps = 0, fadeAtMove = -1;
    while (!out.done && steps < 1000) {
      stepTenderHop(h, 1 / 60, out);
      if (out.move) { moves++; fadeAtMove = out.fade; }
      maxFade = Math.max(maxFade, out.fade);
      steps++;
    }
    expect(out.done).toBe(true);
    expect(moves).toBe(1);
    expect(fadeAtMove).toBe(1);
    expect(maxFade).toBe(1);
    expect(out.fade).toBe(0);
    expect(steps / 60).toBeCloseTo(tenderHopTotal(), 1);
    expect(tenderHopTotal()).toBeLessThan(1.6);
  });

  it('Texte der Kontext-Taste', () => {
    expect(tenderLabel('ship', 'Linienschiff', 'Ankerglück')).toBe('Mit Beiboot zum Linienschiff übersetzen');
    expect(tenderLabel('ship', 'Leviathan', 'Ankerglück')).toBe('Mit Beiboot zum Leviathan übersetzen');
    expect(tenderLabel('shore', 'Leviathan', 'Ankerglück')).toBe('Mit Beiboot nach Ankerglück');
  });

  it('die Farbtextur bleibt nach dem Freigeben nicht im Schatten-Uniform stehen (Leck: eine 1024²-Textur je Reede-Wechsel)', () => {
    // three.js leert den `map`-Uniform des gemeinsamen Tiefenmaterials nie: der nächste Schatten-Durchgang lud die freigegebene Textur neu hoch
    const tex = { isTexture: true }, depth = { isMeshDepthMaterial: true }, uniforms = { map: { value: tex as unknown } };
    const renderer = { properties: { get: (m: object) => (m === depth ? { uniforms } : {}) } };
    const mesh = {} as { onAfterShadow?: (...a: unknown[]) => void };
    clearShadowMapAfterDraw(mesh as never);
    mesh.onAfterShadow!(renderer, mesh, null, null, null, depth, null);
    expect(uniforms.map.value).toBeNull();
    // jede Kopie des Beiboots bekommt den Haken (die Kopien entstehen per clone(), der Haken kommt nicht mit)
    const src = readFileSync('src/world/tenderLive.ts', 'utf8');
    expect(src).toMatch(/a\.tpl\.clone\(true\)[\s\S]{0,260}clearShadowMapAfterDraw\(o\)/);
  });
});
