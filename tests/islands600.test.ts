import { describe, expect, it } from 'vitest';
import { allIslands, buildIsland, type Built600 } from './helpers/build600';
import { KIT, MODEL } from '../src/world/islands600/kit600';
import { glowBay, mayHaveLagoon, planIsland } from '../src/world/islands600/plan600';
import { chartHills, horizon600 } from '../src/world/islands600/horizon600';
import { REGIONS } from '../src/data/regions';
import { WEATHER } from '../src/data/world';
import { Biolum, isGlowNight } from '../src/world/biolum';
import { islandBlueprint, walkOf } from '../src/world/islandBlueprint';

const byId = (id: string) => allIslands().find((d) => d.id === id)!;
/** Alles, was Spielregeln berührt: Bausteine, Hindernisse, Laufdecks, Stege, Laufhöhe an festen Stellen */
const data = (b: Built600) => JSON.stringify([
  b.done.props, b.walk.blockers.length, b.walk.blockers.slice(0, 60), b.walk.decks ?? [], b.sink.piers,
  Array.from({ length: 400 }, (_, i) => { const y = b.hAt(Math.cos(i * 2.4) * b.def.r * Math.sqrt(i / 400), Math.sin(i * 2.4) * b.def.r * Math.sqrt(i / 400)); return Number.isFinite(y) ? Math.round(y * 1000) : null; }),
]);

describe('Inseln 6.0', () => {
  it('jeder Aufbau ergibt dieselbe Insel, unabhängig von der Bewuchsdichte der Grafikstufe', () => {
    for (const id of ['kraehenfels', 'glutberg', 'korallenkranz', 'nebelhafen', 'weisswacht', 'sternenfall', 'muschelruh']) {
      const a = data(buildIsland(byId(id), 0));
      expect(data(buildIsland(byId(id), 0)), id).toBe(a);
      expect(data(buildIsland(byId(id), 1)), id).toBe(a);
    }
  }, 60000);

  it('Leuchtbuchten: vor alten Ruinen und Schatzinseln glimmt das Wasser in jeder klaren Nacht, ohne ein Ereignis zu melden', () => {
    const bays = allIslands().flatMap((d) => { const bp = islandBlueprint(d, 0, REGIONS); return glowBay(d, bp.style, walkOf(bp).coast, bp.piers) ?? []; });
    expect(bays.length).toBeGreaterThan(12);
    const b = new Biolum(6007), q = bays[0], news: unknown[] = [];
    b.setBays(bays); b.onEvent = (n) => news.push(n);
    // Nacht 2 ist keine Leuchtnacht
    expect(isGlowNight(2, 6007)).toBe(false);
    b.update(0.1, 2, 13, q.x, q.z, WEATHER.klar); expect(b.k).toBe(0);
    b.update(0.1, 2, 23, q.x, q.z, WEATHER.klar); expect(b.k).toBeGreaterThan(0.6); expect(b.at(q.x, q.z)).toBeGreaterThan(0.6); expect(b.areas()[0].name).toBe(q.name);
    b.update(0.1, 2, 23, q.x + 20000, q.z, WEATHER.klar); expect(b.areas().some((a) => a.name === q.name)).toBe(false);
    b.update(0.1, 2, 23, q.x, q.z, WEATHER.orkan); expect(b.k).toBe(0);
    expect(news).toHaveLength(0);
  });

  it('der Bauplan verteilt die fünf Archetypen und wiederholt sich nicht', () => {
    const arch = new Map<string, number>(), faces = new Map<string, string[]>();
    for (const d of allIslands()) {
      const bp = islandBlueprint(d, 0, REGIONS), w = walkOf(bp);
      const p = planIsland({ def: d, style: bp.style, coast: w.coast, piers: bp.piers, hills: w.hills.map((h) => ({ x: h.x - d.x, z: h.z - d.z, r: h.r, h: h.h })) });
      arch.set(p.arch, (arch.get(p.arch) ?? 0) + 1);
      expect(p.marks.length, d.id).toBeGreaterThan(0);
      expect(!!p.lagoon, d.id).toBe(mayHaveLagoon(d.id));
      const f = [p.arch, bp.style, p.marks.map((m) => m.kind).join('+'), p.massifs.map((m) => m.kind).join('+'), Math.round(d.r / 12)].join('|');
      faces.set(f, [...(faces.get(f) ?? []), d.id]);
    }
    for (const k of ['vulkan', 'atoll', 'kaiser', 'ruine', 'handel']) expect(arch.get(k) ?? 0, k).toBeGreaterThan(0);
    const worst = [...faces.entries()].filter(([k, v]) => v.length > 5 && !k.startsWith('kaiser'));
    expect(worst).toEqual([]);
  });

  it('Atolle: die Hängebrücke über der Mündung trägt von Ufer zu Ufer, ohne Stufe und ohne Sperre', () => {
    for (const d of allIslands().filter((q) => mayHaveLagoon(q.id))) {
      const b = buildIsland(d), seg = b.done.props.filter((p) => p.k === 'k:bruecke_seil'), masts = b.done.props.filter((p) => p.k === 'k:bruecke_mast');
      expect(seg.length, d.id).toBeGreaterThan(1);
      expect(masts.length, d.id).toBe(2);
      const [p, q] = masts, L = Math.hypot(q.x - p.x, q.z - p.z), ux = (q.x - p.x) / L, uz = (q.z - p.z) / L;
      let y = b.ground.height(d.x + p.x - ux * 3, d.z + p.z - uz * 3);
      for (let t = -3; t <= L + 3; t += 0.2) {
        const x = d.x + p.x + ux * t, z = d.z + p.z + uz * t, h = b.ground.height(x, z, y);
        expect(Math.abs(h - y), `${d.id} bei ${t.toFixed(1)} m: ${y.toFixed(2)} → ${h.toFixed(2)}`).toBeLessThan(0.45);
        for (const o of b.walk.blockers) if (o.hw === undefined && (o.top === undefined || o.top > h + 0.3)) expect(Math.hypot(o.x - x, o.z - z) - o.r, `${d.id} Sperre bei ${t.toFixed(1)}`).toBeGreaterThan(0.1);
        y = h;
      }
      expect(Math.min(...Array.from({ length: 40 }, (_, i) => b.done.comp.I.form.at(p.x + (ux * L * i) / 40, p.z + (uz * L * i) / 40))), d.id).toBeLessThan(0);
    }
  }, 60000);

  it('Bausteine: jedes Modell hat Maße, drei Stufen und ein Budget', () => {
    for (const [id, m] of Object.entries(KIT)) {
      expect(m.tris.length, id).toBe(3);
      expect(m.tris[0], id).toBeLessThanOrEqual(26000);
      expect(m.tris[2], id).toBeLessThanOrEqual(Math.max(60, m.tris[0] * 0.5));
      expect(m.max[1], id).toBeGreaterThan(m.min[1]);
    }
    expect(Object.keys(MODEL).length).toBeGreaterThan(25);
  });

  it('Silhouette an der Kimm: Berge und Landmarken der echten Insel, endliche Zahlen, wenige Punkte', () => {
    for (const d of allIslands()) {
      const bp = islandBlueprint(d, 0, REGIONS), w = walkOf(bp), h = horizon600(d, bp.style, w, bp.piers);
      expect(h.pos.every(Number.isFinite), d.id).toBe(true);
      expect(h.pos.length / 3).toBeLessThan(1600);
      for (const i of h.idx) expect(i).toBeLessThan(h.pos.length / 3);
      expect(h.top, d.id).toBeGreaterThan(4);
      expect(chartHills(d, bp.style, w, bp.piers).length).toBeGreaterThanOrEqual(bp.hills.length);
    }
  });
});
