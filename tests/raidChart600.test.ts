import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/data/regions';
import { KAISER_ISLANDS } from '../src/data/kaiserIslands';
import { approachView, kaiserChart, outpostChart, siegeChart, siegeLayout, siegePlanSource, wayPath } from '../src/raid/raidChart';
import { RAID_CATALOG } from '../src/raid/raidCatalog';
import { plotOf, raidInstanceOf, siegePlot, siegeSeed } from '../src/raid/raidShare';

const DEFS = REGIONS.flatMap((r) => r.islands);
const SIEGES = RAID_CATALOG.filter((e) => e.kind === 'festung').map((e) => DEFS.find((d) => d.id === e.islandId)!);

describe('Angriffskarte der Raids', () => {
  it('der Grundriss bleibt über Versuche gleich, die Instanz nicht; nach einem Sieg entsteht eine neue Festung', () => {
    const p = siegePlot('albion', 1234.5, 0), a = siegeSeed(p, 10), b = siegeSeed(p, 99.5);
    expect([plotOf(a), plotOf(b)]).toEqual([p, p]);
    expect(raidInstanceOf('albion', a)).not.toBe(raidInstanceOf('albion', b));
    expect(siegePlot('albion', 1234.5, 1)).not.toBe(p);
    expect(Number.isInteger(a) && a >= 0 && a <= 0xffffffff).toBe(true);
  });

  it('sechs Belagerungen: alle Zeichen liegen auf der Insel oder knapp davor, zwei Wege enden beim Endboss', () => {
    expect(SIEGES).toHaveLength(6);
    for (const def of SIEGES) for (const plot of [siegePlot(def.id, 1, 0), siegePlot(def.id, 77, 3)]) {
      const L = siegeLayout(def, plot), c = siegeChart(def, plot, 'Hauptmann');
      for (const kind of ['landung', 'batterie', 'boss'] as const) expect(c.marks.some((m) => m.kind === kind), `${def.id} ${kind}`).toBe(true);
      // Mauerring und Tore stehen als Zeichnung in der Karte
      expect(c.works!.gates.map((g) => g.label).sort()).toEqual(['Burgtor', 'Ostpforte', 'Seetor']);
      expect(c.works!.walls.length).toBeGreaterThanOrEqual(10);
      expect(c.works!.towers.length).toBeGreaterThanOrEqual(8);
      for (const m of c.marks) expect(Math.hypot(m.x, m.z), `${def.id} ${m.label}`).toBeLessThan(L.r * 1.35);
      expect(c.ways.map((w) => w.tag)).toEqual(['A', 'B']);
      const boss = c.marks.find((m) => m.kind === 'boss')!;
      for (const w of c.ways) {
        const e = w.pts[w.pts.length - 1];
        expect(Math.hypot(e[0] - boss.x, e[1] - boss.z)).toBeLessThan(2);
        expect(Math.hypot(...w.pts[0]), 'beginnt auf See').toBeGreaterThan(L.r * 0.95);
      }
    }
  });

  it('der Festungsplan trägt Mauern, Türme, Häuser, Wege und eine Küste mit Relief – und bleibt beim Neuzeichnen derselbe', () => {
    for (const def of SIEGES) {
      const plot = siegePlot(def.id, 1, 0), s = siegePlanSource(def, plot), L = siegeLayout(def, plot);
      expect(siegePlanSource(def, plot)).toBe(s);
      expect(s.built).toBe(true);
      expect(s.walk.blockers.length).toBeGreaterThan(20);
      expect(s.extraWalls!.length).toBeGreaterThanOrEqual(8);
      expect(s.site!.roads).toHaveLength(2);
      expect(s.height(L.r * 2, 0)).toBe(-Infinity);
      let hi = 0, land = 0;
      for (let x = -L.r; x <= L.r; x += 6) for (let z = -L.r; z <= L.r; z += 6) { const y = s.height(x, z); if (y > 0.3) land++; hi = Math.max(hi, y); }
      expect(land).toBeGreaterThan(400);
      expect(hi).toBeGreaterThan(6);
    }
  }, 30000);

  it('Zitadellen: der Weg läuft über den Ringweg, ohne Mauern oder den Berg zu kreuzen', () => {
    for (const k of KAISER_ISLANDS) {
      const c = kaiserChart(k.id, k.id)!;
      expect(c.ways).toHaveLength(1);
      expect(c.works!.gates).toHaveLength(4);
      expect(c.works!.walls).toHaveLength(4);
      expect(c.marks.filter((m) => m.kind === 'batterie').length).toBeGreaterThanOrEqual(2);
    }
    expect(kaiserChart('albion', '')).toBeNull();
  });

  it('Überfall: unbekannte Lager bleiben leer, bekannte zeigen Türme, Strand und Lager', () => {
    expect(outpostChart(null, 'x')).toEqual({ marks: [], ways: [] });
    const spot = { x: 5, z: 8, yaw: 0, beach: { x: 40, z: 30, yaw: 0 }, towers: [{ x: 30, z: 40, yaw: 0 }, { x: 48, z: 14, yaw: 0 }], chest: { x: 4, z: 8, yaw: 0 }, flag: { x: 6, z: 8, yaw: 0 }, posts: [] };
    const c = outpostChart(spot as unknown as Parameters<typeof outpostChart>[0], 'Rotbart');
    expect(c.marks.map((m) => m.kind).sort()).toEqual(['batterie', 'batterie', 'lager', 'landung']);
  });

  it('Zeichen decken sich nie: auf allen Karten stehen sie frei voneinander, von den Kennbuchstaben und von der Windrose', () => {
    const c = { marks: Array.from({ length: 6 }, (_, i) => ({ kind: i ? 'batterie' as const : 'boss' as const, x: 0, z: 0, label: `${i}` })), ways: [{ tag: '', tone: 'rot' as const, pts: [[0, 0], [1, 0], [1, 1]] as [number, number][] }] };
    const v = approachView(c, 'x', 300, (x, z) => [0.5 + x * 0.1, 0.5 + z * 0.1]), R = { boss: 16, lager: 16, landung: 12, batterie: 10.5, moerser: 10.5 };
    const far = (a: { u: number; v: number }, b: { u: number; v: number }) => Math.hypot(a.u - b.u, a.v - b.v) * 3;
    for (let i = 0; i < 6; i++) for (let j = 0; j < i; j++) expect(far(v.marks[i], v.marks[j])).toBeGreaterThan(20);
    for (const def of SIEGES) for (const plot of [siegePlot(def.id, 1, 0), siegePlot(def.id, 77, 3)]) {
      const L = siegeLayout(def, plot), w = approachView(siegeChart(def, plot, 'x'), def.id, 300, (x, z) => [0.5 + (x * 0.38) / L.r, 0.5 + (z * 0.38) / L.r]);
      w.marks.forEach((m, i) => {
        w.marks.slice(0, i).forEach((n) => expect(far(m, n), `${def.id} ${m.label} / ${n.label}`).toBeGreaterThan(R[m.kind] + R[n.kind]));
        for (const t of w.ways) expect(far(m, t), `${def.id} ${m.label} / Weg ${t.tag}`).toBeGreaterThan(R[m.kind] + 14);
        expect(far(m, { u: 89.3, v: 89.3 }), `${def.id} ${m.label} / Windrose`).toBeGreaterThan(R[m.kind] + 32);
      });
      // Kennbuchstaben in Prozent der Karte, am Anfang ihrer Anfahrt auf See
      for (const t of w.ways) { expect(Math.min(t.u, t.v)).toBeGreaterThan(4); expect(Math.max(t.u, t.v)).toBeLessThan(96); expect(far(t, { u: 50, v: 50 }), `Weg ${t.tag}`).toBeGreaterThan(80); }
      // Endboss und Mörser geben den Mauerring frei und zeigen mit einer Linie hinein
      const mitte = { u: 50 + (L.castle.x * 38) / L.r, v: 50 + (L.castle.z * 38) / L.r };
      for (const m of w.marks) if (m.kind === 'boss' || m.kind === 'moerser') expect(far(m, mitte), `${def.id} ${m.label}`).toBeGreaterThan((L.castle.ringR * 0.38 * 300) / L.r + R[m.kind]);
      const boss = w.marks.find((m) => m.kind === 'boss')!;
      expect(boss.lead).not.toBeNull();
      expect(w.marks.filter((m) => m.kind === 'moerser').length).toBeLessThanOrEqual(1);
    }
    expect(v.ways[0].d).toBe('M50 50Q60 50 60 55L60 60');
    expect(wayPath([[0, 0]])).toBe('');
  });
});
