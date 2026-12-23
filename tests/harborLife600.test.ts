/** Update 6.0 (C2): Leben der Häfen – selbst entstehende Baupläne, Kistenträger, Ausleihe der Bewohner, Laternen nacheinander. */
import { describe, expect, it } from 'vitest';
import { ANKER_LIFE } from '../src/data/ankerLifeBlueprint';
import { CARRY_REACH, HARBOR_PLAN, harborPlanSteps, type HarborPlan } from '../src/life/harborBlueprint';
import { harborScene } from '../src/life/harborScene';
import type { CarryRoute } from '../src/life/islandLifeBlueprint';
import { LifeNav } from '../src/life/lifeNav';
import { planPopulation, rosterOf, type Assignment } from '../src/life/npcSchedule';
import { BEND, CARGO_DIM, Porters } from '../src/life/porters';
import type { TownFolk } from '../src/life/townFolk';
import { PORCH } from '../src/life/lifeRules';
import { buildAnkerOffline } from './helpers/ankerBuild';
import { ankerGround, heightAt, pushAt } from './helpers/ankerGround';
import { allIslands, buildIsland, type Built600 } from './helpers/build600';

const run = (b: Built600, pier: number) => {
  const sc = harborScene(b.def, b.done.props, b.sink.piers[pier], b.walk.blockers, b.ground);
  const it = harborPlanSteps(sc);
  for (;;) { const r = it.next(); if (r.done) return r.value as HarborPlan | null; }
};
/** eine Auswahl quer durch Größen, Bauarten und Mächte; der volle Durchgang über alle Häfen lief beim Bau */
const PICK = ['koenigshafen', 'nebelhafen', 'donnerbucht', 'gruenmark', 'palmenkueste', 'perlenhorn', 'goudenstad', 'eisgrat', 'mondsichelatoll', 'kohlenstieg'];
const built = new Map<string, Built600>();
const isl = (id: string) => { let b = built.get(id); if (!b) { b = buildIsland(allIslands().find((d) => d.id === id)!); built.set(id, b); } return b; };

describe('Baupläne der Häfen', () => {
  it.each(PICK)('%s: Netz zusammenhängend, Wege frei und ohne Stufe, Plätze auf festem Boden, genug Leute', (id) => {
    const b = isl(id), bad: string[] = [];
    b.sink.piers.forEach((_p, i) => {
      const plan = run(b, i);
      expect(plan, `${id}#${i}`).toBeTruthy();
      const F = plan!.bp.fillPopulation, nav = new LifeNav(plan!.bp.nav);
      expect(nav.components(), `${id}#${i}`).toBe(1);
      const n = rosterOf(plan!.bp).length;
      expect(n).toBeGreaterThanOrEqual(10); expect(n).toBeLessThanOrEqual(18);
      expect(F.patrolLoops.length).toBe(1);
      expect(F.zones.find((z) => z.id === 'runde')!.spots.length).toBeGreaterThanOrEqual(1);
      const X = b.def.x, Z = b.def.z;
      const push = (x: number, z: number, r: number, y: number) => { const c = b.ground.constrain(X + x, Z + z, r, y); return Math.hypot(c.x - X - x, c.z - Z - z); };
      // wie `TownFolk.placeAt` in den Häfen: Podeste und Vorbauten (bis 1 m) zählen als Boden
      const top = (x: number, z: number) => b.ground.height(X + x, Z + z, b.ground.height(X + x, Z + z) + PORCH);
      for (let e = 0; e < nav.edges.length; e += 2) {
        const a = nav.edges[e], c = nav.edges[e + 1], ax = nav.x[a], az = nav.z[a], bx = nav.x[c], bz = nav.z[c], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3));
        let y = top(ax, az);
        for (let q = 0; q <= k; q++) {
          const x = ax + ((bx - ax) * q) / k, z = az + ((bz - az) * q) / k, h = b.ground.height(X + x, Z + z, y);
          if (!(h > 0.3) || Math.abs(h - y) > 0.62 || push(x, z, 0.22, h) > 0.06) { bad.push(`${id}#${i} Weg ${x.toFixed(1)},${z.toFixed(1)} h ${h.toFixed(2)} Stufe ${(h - y).toFixed(2)} Druck ${push(x, z, 0.22, h).toFixed(2)}`); break; }
          y = h;
        }
      }
      for (const z of F.zones) for (const s of z.spots) { const h = top(s[0], s[1]); if (!(h > 0.3) || push(s[0], s[1], 0.3, h) > 0.05) bad.push(`${id}#${i} Platz ${z.id}`); }
    });
    expect(bad.slice(0, 8)).toEqual([]);
  }, 120000);

  it('gleiche Insel, gleicher Bauplan (deterministisch); ein Teilschritt bleibt klein', () => {
    const b = isl('koenigshafen');
    expect(JSON.stringify(run(b, 0)!.bp)).toBe(JSON.stringify(run(b, 0)!.bp));
    expect(HARBOR_PLAN.chunk).toBeLessThanOrEqual(200);
  }, 60000);

  it('Tagesablauf: mittags Träger, Händler und Seeleute draußen, nachts ruht der Hafen bis auf Wachen und Zecher', () => {
    const plan = run(isl('koenigshafen'), 0)!, r = rosterOf(plan.bp), out: Assignment[] = [];
    planPopulation(plan.bp, r, 13, 'klar', out);
    expect(out.filter((a) => a.act === 'carry').length).toBe(plan.bp.fillPopulation.carry!.length);
    expect(out.filter((a) => a.act !== 'inside').length).toBeGreaterThanOrEqual(12);
    planPopulation(plan.bp, r, 2, 'klar', out);
    expect(out.filter((a) => a.act === 'patrol').length).toBe(2);
    expect(out.filter((a) => a.act === 'carry').length).toBe(0);
    planPopulation(plan.bp, r, 13, 'orkan', out);
    expect(out.filter((a) => a.act !== 'inside').length).toBeLessThanOrEqual(2);
  }, 60000);
});

describe('Kistenträger', () => {
  it('Ankerglück: Standplätze und Ablagen frei, eben und nah am Wegenetz', () => {
    const g = ankerGround(buildAnkerOffline()), nav = new LifeNav(ANKER_LIFE.nav);
    for (const c of ANKER_LIFE.fillPopulation.carry!) for (const e of [c.a, c.b]) {
      const y = heightAt(g, e.at[0], e.at[1]);
      expect(pushAt(g, e.at[0], e.at[1], 0.35, y)).toBeLessThan(0.02);
      const k = nav.nearest(e.at[0], e.at[1]);
      expect(Math.hypot(nav.x[k] - e.at[0], nav.z[k] - e.at[1])).toBeLessThan(4);
      for (const s of e.slots) {
        expect(pushAt(g, s[0], s[1], 0.25, y)).toBeLessThan(0.02);
        expect(Math.abs(heightAt(g, s[0], s[1]) - y)).toBeLessThan(0.08);
        expect(Math.hypot(s[0] - e.at[0], s[1] - e.at[1])).toBeCloseTo(CARRY_REACH, 1);
      }
    }
    expect(ANKER_LIFE.fillPopulation.roles.find((r) => r.schedule.mittag.act === 'carry')!.count).toBe(ANKER_LIFE.fillPopulation.carry!.length);
  });

  it('Ankerglück: die Abendrunden stehen im Schein einer Straßenlaterne, frei und eben', () => {
    const o = buildAnkerOffline(), g = ankerGround(o), L = (o.sink.glows as { kind: string; x: number; y: number; z: number; ground: number }[]).filter((q) => q.kind === 'lamp' && q.y - q.ground < 4.2);
    const Z = ANKER_LIFE.fillPopulation.zones.find((z) => z.id === 'laternen_runde')!;
    expect(Z.spots.length).toBeGreaterThanOrEqual(5);
    for (const s of Z.spots) {
      expect(Math.min(...L.map((q) => Math.hypot(q.x - s[0], q.z - s[1])))).toBeLessThan(2.6);
      const y = heightAt(g, s[0], s[1]);
      for (let k = 0; k < 6; k++) { const x = s[0] + Math.sin(k) * 0.8, z = s[1] + Math.cos(k) * 0.8; expect(pushAt(g, x, z, 0.3, y)).toBeLessThan(0.05); expect(Math.abs(heightAt(g, x, z) - y)).toBeLessThan(0.15); }
    }
    // Die Bevölkerung nutzt sie: Kunden und Bürger stehen abends nicht mehr auf dem dunklen Markt
    for (const r of ANKER_LIFE.fillPopulation.roles) if (r.role === 'kunde' || r.role === 'buerger') expect(r.schedule.abend.zones).toContain('laternen_runde');
  }, 60000);

  const route: CarryRoute = {
    id: 't', a: { at: [0, 0, 0], slots: [[-0.5, 0.6, 0], [0.5, 0.6, 0]] }, b: { at: [0, 20, 0], slots: [[-0.5, 20.6, 0], [0.5, 20.6, 0]] }, loads: ['kiste', 'fass', 'kiste'],
  };
  /** Attrappe eines Bewohners: geht mit 1,4 m/s, bückt sich in 1,2 s */
  const dummy = () => {
    const f = {
      x: 0, y: 0, z: 0, yaw: 0, burden: 1, addressed: false, act: 'carry', tgt: { yaw: 0 }, moving: false, goal: [0, 0] as [number, number], bt: 2,
      char: { rigX: { carry: { k: 0, u: 0, half: 0, hh: 0, sx: 0, sy: 0, sz: 0, syaw: 0 } } },
      bend() { this.bt = 0; }, get bendAt() { return Math.min(1, this.bt / 1.2); },
      clearLoad() { this.burden = 1; this.char.rigX.carry.k = 0; this.char.rigX.carry.u = 0; },
      step(dt: number) { this.bt += dt; this.yaw = this.tgt.yaw; if (this.moving) { const d = Math.hypot(this.goal[0] - this.x, this.goal[1] - this.z), v = 1.4 * this.burden * dt; if (d <= v) { [this.x, this.z] = this.goal; this.moving = false; } else { this.x += ((this.goal[0] - this.x) / d) * v; this.z += ((this.goal[1] - this.z) / d) * v; } } },
    };
    return f;
  };
  it('drei Lasten bleiben immer drei: jede steht auf einem Platz oder liegt in den Händen, nie zwei auf einem Platz', () => {
    const f = dummy(), p = new Porters([route], 0, 0, { height: () => 0 }, (_f, x, z) => { f.goal = [x, z]; f.moving = true; });
    p.reset(); p.begin(0, f as unknown as TownFolk);
    let held = 0;
    for (let t = 0; t < 240; t += 1 / 60) {
      f.step(1 / 60); p.update(() => {});
      const inHand = p.items.filter((i) => i.by).length, on = p.items.filter((i) => !i.by).map((i) => `${i.x},${i.z}`);
      expect(inHand).toBeLessThanOrEqual(1);
      expect(new Set(on).size).toBe(on.length);
      if (inHand) held++;
      const c = f.char.rigX.carry;
      if (f.moving && inHand) { expect(c.k).toBe(1); expect(c.u).toBe(1); expect(f.burden).toBeLessThan(1); }
    }
    expect(p.routes[0].trips).toBeGreaterThanOrEqual(8);
    expect(held / (240 * 60)).toBeGreaterThan(0.6);
  });
  it('abgelöst: bringt seine Last erst ans Ziel, dann ist er frei', () => {
    const f = dummy(), p = new Porters([route], 0, 0, { height: () => 0 }, (_f, x, z) => { f.goal = [x, z]; f.moving = true; });
    p.reset(); p.begin(0, f as unknown as TownFolk);
    let t = 0; const step = () => { f.step(1 / 60); let done = false; p.update(() => { done = true; }); t += 1 / 60; return done; };
    while (!(f.moving && p.items.some((i) => i.by)) && t < 30) step();
    expect(p.end(0)).toBe(false);
    let freed = false; while (!freed && t < 90) freed = step();
    expect(freed).toBe(true);
    expect(p.items.every((i) => !i.by)).toBe(true);
    expect(f.char.rigX.carry.k).toBe(0);
    expect(p.end(0)).toBe(true);
  });
  it('Zeitpunkte und Maße passen zusammen (Greifen vor dem Heben, Last zwischen den Händen)', () => {
    expect(BEND.reach).toBeLessThan(BEND.hold); expect(BEND.hold).toBeLessThan(BEND.free); expect(BEND.free).toBeLessThan(BEND.up);
    for (const d of Object.values(CARGO_DIM)) { expect(d.half).toBeLessThan(0.3); expect(d.half).toBeGreaterThan(0.15); }
  });
});
