// Begleitschiffe auf See (aus der Spieler-Flotte 4.2D, seit Etappe 5.0b über die Armada in src/fleet): Formationen Keil/Flanke/Nachhut mit
// 1,6-fachem Längenabstand, Fahrt mit der echten Physik (`stepMotion`) und echtem `IslandGround`, Ankern auf der Reede, KI-gegen-KI-Rammen,
// Streuung der KI-Kanonen. Alles deterministisch.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { distToSegment, wrapAngle } from '../src/core/mathUtil';
import { shipUpkeepDaily, upkeepOf } from '../src/core/economyEngine';
import { ACTION_IDS, DEFAULT_KEYS } from '../src/data/actions';
import { SEA_SPEED, SHIP_CLASSES } from '../src/data/ships';
import { evoStats, evolutionOfTier, shipEvolutionTier } from '../src/data/shipEvolution';
import { FLEET_ANCHOR_CLEAR, FORMATIONS, SPACING_K } from '../src/fleet/fleetData';
import { escortSpeed, fallbackRef, formationOffset, formationPoint, keelGap, sideGap } from '../src/fleet/fleetFormation';
import type { FleetFormation } from '../src/fleet/fleetTypes';
import { newMotion, stepMotion, windSpeedK, type Motion, type MotionParams } from '../src/naval/shipMotion';
import { createShipSim, crewEffects, stepSailSet } from '../src/naval/shipSim';
import { aiMayRam, ramContact, ramDamage, ramImpulse, type Kin } from '../src/naval/ramming';
import {
  PredictiveMaritimeSteering, STEER, aiSpreadK, arriveRadius, createAiNav, fireRangeOf, newSteerCommand, newSteerSelf, newSteerTarget, noteRam, standoffOf, type SteerCommand, type SteerEnv, type SteerSelf,
} from '../src/naval/shipSteering';
import { yardRail } from '../src/ui/views/yardView';
import { IslandGround, shelfOf, type WalkIsland } from '../src/world/islandGround';

const DT = 1 / 60;
const ENV: SteerEnv = { windDir: 0.6, windStrength: 0.4 };
const FX = crewEffects(1);
const TIERS = [0, 1, 2, 3, 4, 5, 6];
const FORMS: FleetFormation[] = ['keil', 'flanke', 'nachhut'];

// ---------- Prüfaufbau (wie in shipSteering.test.ts: echte Physik, echte Lenkung) ----------

function island(x: number, z: number, r: number): WalkIsland {
  return { x, z, r, coast: [{ a: 0.06, f: 3, p: 0.4 }, { a: 0.04, f: 5, p: 1.1 }], shelf: shelfOf(r), hills: [], blockers: [] } as unknown as WalkIsland;
}

interface Rig { tier: number; self: SteerSelf; mp: MotionParams; m: Motion; sim: ReturnType<typeof createShipSim>; st: PredictiveMaritimeSteering; nav: ReturnType<typeof createAiNav>; cmd: SteerCommand; ground: IslandGround; time: number }

function rig(tier: number, o: { x?: number; z?: number; heading?: number; speed?: number; id?: string; ground?: IslandGround; hullTier?: number } = {}): Rig {
  const cls = SHIP_CLASSES[tier];
  const evo = evolutionOfTier(3);
  const st = evoStats(evo);
  const self = newSteerSelf();
  self.id = o.id ?? `schiff-${tier}`; self.L = cls.L; self.W = cls.W; self.classTier = tier; self.mass = cls.hp;
  self.hullTier = o.hullTier ?? evo.hullTier; self.turnK = st.turnK; self.vFull = cls.spd * SEA_SPEED * st.speedK; self.upwindK = st.upwindK; self.speedCap = 14.5 - tier * 0.4;
  const ground = o.ground ?? new IslandGround();
  const sim = createShipSim(self.id, cls.hp, cls.hp, cls.crew);
  sim.sailSet = 0.55;
  return {
    tier, self, m: newMotion(o.x ?? 0, o.z ?? 0, o.heading ?? 0, o.speed ?? 10), sim, ground, time: 0,
    mp: { L: cls.L, turnMult: 1, turnK: st.turnK, perfTurn: 1, perfAccel: 1, accelK: st.accelK },
    st: new PredictiveMaritimeSteering(ground, ENV, 6000), nav: createAiNav(self.id), cmd: newSteerCommand(),
  };
}

/** Ein 60-Hz-Schritt eines Schiffs: Zustand ins `SteerSelf`, die Lenkung (`drive`), Segel, Tempo und Bewegung wie `Ship.steer` (bei `hold` Tempo 0 wie in `NavalSystem.aiFleet`) */
function step(r: Rig, drive: () => void): void {
  const { self, m } = r;
  self.x = m.x; self.z = m.z; self.heading = m.heading; self.speed = m.speed;
  drive();
  stepSailSet(r.sim, r.cmd.sail, DT, FX);
  let target = Math.min(self.vFull * r.sim.sailSet * windSpeedK(m.heading, ENV.windDir, ENV.windStrength, self.upwindK), self.speedCap);
  if (r.cmd.hold) target = 0;
  stepMotion(m, r.cmd.turn, target, r.mp, DT);
  if (r.cmd.hold && m.speed < 0.6) m.speed = 0;
  r.time += DT;
}

/** Rumpf als Kapsel: Mittellinie von Heck bis Bug (um die halbe Breite gekürzt) mit dem Radius der halben Breite – genauer als ein Kreis um die Mitte */
interface Hull { x: number; z: number; heading: number; L: number; W: number }
function segDist(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number): number {
  const cross = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  const d1 = cross(cx, cz, dx, dz, ax, az), d2 = cross(cx, cz, dx, dz, bx, bz), d3 = cross(ax, az, bx, bz, cx, cz), d4 = cross(ax, az, bx, bz, dx, dz);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(distToSegment(ax, az, cx, cz, dx, dz), distToSegment(bx, bz, cx, cz, dx, dz), distToSegment(cx, cz, ax, az, bx, bz), distToSegment(dx, dz, ax, az, bx, bz));
}
function capsuleGap(a: Hull, b: Hull): number {
  const ha = Math.max(0, (a.L - a.W) / 2), hb = Math.max(0, (b.L - b.W) / 2);
  const ax = Math.sin(a.heading) * ha, az = Math.cos(a.heading) * ha, bx = Math.sin(b.heading) * hb, bz = Math.cos(b.heading) * hb;
  return segDist(a.x - ax, a.z - az, a.x + ax, a.z + az, b.x - bx, b.z - bz, b.x + bx, b.z + bz) - (a.W + b.W) / 2;
}
const hullOf = (r: { m: Motion; tier: number }): Hull => ({ x: r.m.x, z: r.m.z, heading: r.m.heading, L: SHIP_CLASSES[r.tier].L, W: SHIP_CLASSES[r.tier].W });

const kin = (r: { m: Motion; tier: number }): Kin => ({ x: r.m.x, z: r.m.z, heading: r.m.heading, course: r.m.course, speed: r.m.speed, L: SHIP_CLASSES[r.tier].L, W: SHIP_CLASSES[r.tier].W });


describe('Formation: Keil, Flanke, Nachhut rund um das Flaggschiff', () => {
  it('drei Formationen mit deutschen Namen', () => {
    expect(FORMATIONS.map((f) => f.id)).toEqual(FORMS);
    expect(FORMATIONS.map((f) => f.label)).toEqual(['Keil', 'Flanke', 'Nachhut']);
  });

  it('Gesetz 2: Mitte zu Mitte mindestens das 1,6-Fache der größeren Schiffslänge – für alle Klassenpaare, Formationen und Plätze (auch untereinander)', () => {
    const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
    for (const form of FORMS) for (const fl of SHIP_CLASSES) for (const a of SHIP_CLASSES) for (const b of SHIP_CLASSES) for (const c of SHIP_CLASSES) {
      const own = [a, b, c];
      const pos = own.map((o, i) => { const q = formationOffset(form, i, fl, o, undefined, undefined, own); return { x: q.side, z: q.ahead, L: o.L }; });
      const label = `${form} ${fl.n}: ${own.map((o) => o.n)}`;
      for (const p of pos) expect(dist(p, { x: 0, z: 0 }), label).toBeGreaterThanOrEqual(SPACING_K * Math.max(fl.L, p.L) - 1e-6);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) expect(dist(pos[i], pos[j]), label).toBeGreaterThanOrEqual(SPACING_K * Math.max(pos[i].L, pos[j].L) * 0.999);
    }
  });

  it('Gesetz 2 mit Lücken: leere Plätze rücken in der Nachhut auf, Platz 2 der Flanke rechnet mit dem Nachbarn auf Platz 0', () => {
    const fl = SHIP_CLASSES[1], big = SHIP_CLASSES[6], small = SHIP_CLASSES[0];
    expect(formationOffset('nachhut', 2, fl, small, undefined, undefined, [null, null, small]).ahead).toBeCloseTo(-keelGap(fl, small), 9);
    const a0 = formationOffset('nachhut', 0, fl, big, undefined, undefined, [big, small, null]).ahead;
    const a1 = formationOffset('nachhut', 1, fl, small, undefined, undefined, [big, small, null]).ahead;
    expect(a0 - a1).toBeGreaterThanOrEqual(SPACING_K * big.L - 1e-6);
    const f0 = formationOffset('flanke', 0, fl, big, undefined, undefined, [big, null, small]).side;
    const f2 = formationOffset('flanke', 2, fl, small, undefined, undefined, [big, null, small]).side;
    expect(f2 - f0).toBeGreaterThanOrEqual(SPACING_K * big.L - 1e-6);
  });

  it('Keil: Platz 0 Backbord, Platz 1 Steuerbord (gespiegelt), Platz 2 in der Kiellinie dahinter; Nachhut: alle in der Kiellinie', () => {
    const fl = SHIP_CLASSES[3], o = SHIP_CLASSES[2];
    expect(formationOffset('keil', 0, fl, o).side).toBeGreaterThan(0);
    expect(formationOffset('keil', 0, fl, o).side).toBeCloseTo(-formationOffset('keil', 1, fl, o).side, 9);
    expect(formationOffset('keil', 2, fl, o).side).toBe(0);
    expect(formationOffset('keil', 2, fl, o).ahead).toBeLessThan(formationOffset('keil', 0, fl, o).ahead);
    for (const i of [0, 1, 2]) expect(formationOffset('nachhut', i, fl, o).side).toBe(0);
    expect(formationOffset('nachhut', 2, fl, o).ahead).toBeLessThan(formationOffset('nachhut', 1, fl, o).ahead);
    expect(formationOffset('flanke', 2, fl, o).side).toBeGreaterThan(formationOffset('flanke', 0, fl, o).side);
  });

  it('die Abstände wachsen mit der Größe des Flaggschiffs und des Begleiters', () => {
    const small = { L: 18, W: 5.8 }, big = { L: 74, W: 19 };
    expect(sideGap(big, small)).toBeGreaterThan(sideGap(small, small));
    expect(sideGap(small, big)).toBeGreaterThan(sideGap(small, small));
    expect(keelGap(big, small)).toBeGreaterThan(keelGap(small, small));
  });

  it('Weltkoordinaten: Backbord ist links vom Bug (Bug = (sin h, cos h)), die Kiellinie liegt achteraus', () => {
    for (const form of FORMS) for (const h of [0, 0.7, -2.1, Math.PI]) {
      const flag = { x: 100, z: -50, heading: h, L: 38, W: 10 }, own = { L: 30, W: 8.4 };
      const fwd = { x: Math.sin(h), z: Math.cos(h) }, left = { x: Math.cos(h), z: -Math.sin(h) };
      for (const slot of [0, 1, 2]) {
        const p = formationPoint(form, slot, flag, own), o = formationOffset(form, slot, flag, own);
        const dx = p.x - flag.x, dz = p.z - flag.z;
        expect(dx * fwd.x + dz * fwd.z).toBeCloseTo(o.ahead, 9);
        expect(dx * left.x + dz * left.z).toBeCloseTo(o.side, 9);
      }
    }
  });

  it('enge Kurve: die Innenseite fällt in die Kiellinie zurück – mit vollem Abstand hinter dem Schiff, das dort fährt (auch bei ungleichen Größen)', () => {
    const fl = SHIP_CLASSES[0];
    for (const form of ['keil', 'flanke'] as FleetFormation[]) for (const own of SHIP_CLASSES) for (const rear of SHIP_CLASSES) {
      for (const slot of [0, 1, 2]) {
        const rs = fallbackRef(form, slot);
        if (rs < 0) continue;
        // Drehung zur Seite des Platzes (positiv = Backbord)
        const side = formationOffset(form, slot, fl, own).side;
        const mo = { speed: 8, yawRate: Math.sign(side) * 0.4 };
        const line = [null, null, null] as (typeof own | null)[];
        line[slot] = own; line[rs] = rear;
        const o = formationOffset(form, slot, fl, own, undefined, mo, line);
        if (o.side !== 0) continue;
        const refPos = form === 'keil' ? formationOffset('keil', 2, fl, rear, undefined, undefined, line).ahead : -keelGap(fl, rear);
        expect(refPos - o.ahead, `${form} Platz ${slot} ${own.n} hinter ${rear.n}`).toBeGreaterThanOrEqual(SPACING_K * Math.max(own.L, rear.L) - 1e-6);
      }
    }
  });

  it('Wunschtempo: folgt dem Flaggschiff, holt höchstens 4 m/s auf, bremst bei einem Platz achteraus bis zum Stillstand, nie unter 0', () => {
    expect(escortSpeed(10, 0)).toBe(10);
    expect(escortSpeed(10, 100)).toBe(14);
    expect(escortSpeed(10, -8)).toBe(8);
    expect(escortSpeed(10, -100)).toBe(0);
    expect(escortSpeed(1, -100)).toBe(0);
    expect(escortSpeed(0, 0)).toBe(0);
    let prev = -Infinity;
    for (let b = -30; b <= 30; b += 5) { const v = escortSpeed(10, b); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
});

// ---------- 5. Formation auf See (Fahrt mit der echten Physik) ----------

describe('Formation auf See: ruhig, kollisionsfrei, kein Kreisfahren', () => {
  it('zwei Begleitschiffe folgen dem Flaggschiff über Geradeaus, eine Kurve und wieder Geradeaus, ohne ein Schiff zu berühren', () => {
    // Begleiter-Klassen (1 bis 3 Schiffe), je Kurve nach rechts (Steuerbord innen) und nach links (Backbord innen)
    const cases = [[1, 2], [0, 5], [2, 2], [1, 3, 4]].flatMap((tiers) => [1, -1].map((dir) => ({ tiers, dir })));
    for (const { tiers, dir } of cases) {
      const flagTier = 3;
      const fc = SHIP_CLASSES[flagTier];
      const flag = newMotion(0, 0, 0, 9);
      const fmp: MotionParams = { L: fc.L, turnMult: 1, turnK: 1, perfTurn: 1, perfAccel: 1, accelK: 1 };
      const pose = { x: 0, z: 0, heading: 0, L: fc.L, W: fc.W };
      const pt = { x: 0, z: 0 };
      const off = { side: 0, ahead: 0 };
      const mo = { speed: 9, yawRate: 0 };
      const comps = tiers.map((t, i) => {
        formationPoint('keil', i, pose, SHIP_CLASSES[t], pt);
        // Start 60 m hinter dem eigenen Platz
        return rig(t, { x: pt.x, z: pt.z - 60, heading: 0, speed: 9, id: `fleet-${t}-${i}` });
      });
      const turned = comps.map((c) => ({ last: c.m.heading, total: 0 }));
      let flagTurned = 0, flagLast = flag.heading;
      let minGap = Infinity, rams = 0;
      const errs: { t: number; e: number[] }[] = [];
      const total = 130;
      for (let i = 0; i < 60 * total; i++) {
        const t = i / 60;
        const rudder = t >= 50 && t < 58 ? 0.4 * dir : 0;
        stepMotion(flag, rudder, 9, fmp, DT);
        flagTurned += Math.abs(wrapAngle(flag.heading - flagLast)); flagLast = flag.heading;
        pose.x = flag.x; pose.z = flag.z; pose.heading = flag.heading;
        mo.speed = flag.speed; mo.yawRate = -flag.yawRate;          // Motion.yawRate: positiv = nach rechts; die Formation rechnet positiv = nach links
        const errNow: number[] = [];
        comps.forEach((c, k) => {
          // Keil: Innenschiffe in der Kurve fahren mit vollem Abstand hinter Platz 2 (wie `NavalSystem.aiFleet`)
          const line = [0, 1, 2].map((j) => (comps[j] ? SHIP_CLASSES[comps[j].tier] : null));
          formationPoint('keil', k, pose, SHIP_CLASSES[c.tier], pt, mo, line, off);
          const sx = pt.x, sz = pt.z;
          const ef = { heading: flag.heading, speed: flag.speed, yawRate: mo.yawRate, side: off.side };
          c.st.clearObstacles();
          c.st.addObstacle('flag', flag.x, flag.z, Math.sin(flag.course) * flag.speed, Math.cos(flag.course) * flag.speed, fc.L * 0.32);
          comps.forEach((o, j) => { if (j !== k) c.st.addObstacle(o.self.id, o.m.x, o.m.z, Math.sin(o.m.course) * o.m.speed, Math.cos(o.m.course) * o.m.speed, SHIP_CLASSES[o.tier].L * 0.32); });
          step(c, () => c.st.escort(c.nav, c.self, sx, sz, ef, false, DT, c.cmd));
          turned[k].total += Math.abs(wrapAngle(c.m.heading - turned[k].last)); turned[k].last = c.m.heading;
          errNow.push(Math.hypot(c.m.x - sx, c.m.z - sz));
          if (ramContact(kin(c), { x: flag.x, z: flag.z, heading: flag.heading, course: flag.course, speed: flag.speed, L: fc.L, W: fc.W }).hit) rams++;
          minGap = Math.min(minGap, capsuleGap(hullOf(c), { x: flag.x, z: flag.z, heading: flag.heading, L: fc.L, W: fc.W }));
        });
        for (let a = 0; a < comps.length; a++) for (let b = a + 1; b < comps.length; b++) minGap = Math.min(minGap, capsuleGap(hullOf(comps[a]), hullOf(comps[b])));
        if (i % 60 === 0) errs.push({ t, e: errNow });
      }
      const at = (sec: number) => errs.find((x) => x.t >= sec)!.e;
      const label = `Begleiter ${tiers}, Kurve ${dir > 0 ? 'rechts' : 'links'}`;
      expect(rams, label).toBe(0);
      expect(minGap, label).toBeGreaterThan(0);
      // nach dem Aufschließen sitzen sie auf ihrem Platz (Geradeaus), nach der Kurve wieder
      for (const e of at(48)) expect(e, label).toBeLessThan(25);
      for (const e of at(total - 1)) expect(e, label).toBeLessThan(25);
      // kein Kreisfahren: die Gesamt-Kursänderung bleibt in der Nähe der des Flaggschiffs
      for (const tr of turned) expect(tr.total, label).toBeLessThan(flagTurned + 1.2 * Math.PI);
    }
  });

  it('bleibt das Flaggschiff stehen (Anker, Flaute, Befehl), rücken die Begleiter auf ihre Plätze und stehen dort still (kein Verharren neben dem Platz)', () => {
    for (const tiers of [[1, 2], [0, 5], [2, 4]]) {
      const fc = SHIP_CLASSES[3];
      const flag = newMotion(0, 0, 0, 9);
      const fmp: MotionParams = { L: fc.L, turnMult: 1, turnK: 1, perfTurn: 1, perfAccel: 1, accelK: 1 };
      const pose = { x: 0, z: 0, heading: 0, L: fc.L, W: fc.W }, pt = { x: 0, z: 0 };
      const comps = tiers.map((t, i) => { formationPoint('keil', i, pose, SHIP_CLASSES[t], pt); return rig(t, { x: pt.x + (i ? -30 : 30), z: pt.z + (i ? 70 : -70), heading: i ? 2.4 : -0.8, speed: 8, id: `still-${t}-${i}` }); });
      let minGap = Infinity;
      for (let i = 0; i < 60 * 150; i++) {
        const t = i / 60;
        stepMotion(flag, 0, t < 30 ? 9 : 0, fmp, DT);              // nach 30 s bleibt das Flaggschiff stehen
        pose.x = flag.x; pose.z = flag.z; pose.heading = flag.heading;
        comps.forEach((c, k) => {
          formationPoint('keil', k, pose, SHIP_CLASSES[c.tier], pt);
          const sx = pt.x, sz = pt.z;
          c.st.clearObstacles();
          c.st.addObstacle('flag', flag.x, flag.z, 0, 0, fc.L * 0.32);
          comps.forEach((o, j) => { if (j !== k) c.st.addObstacle(o.self.id, o.m.x, o.m.z, 0, 0, SHIP_CLASSES[o.tier].L * 0.32); });
          step(c, () => c.st.escort(c.nav, c.self, sx, sz, { heading: flag.heading, speed: flag.speed }, false, DT, c.cmd));
          minGap = Math.min(minGap, capsuleGap(hullOf(c), { x: flag.x, z: flag.z, heading: flag.heading, L: fc.L, W: fc.W }));
        });
        if (i === 60 * 149) comps.forEach((c, k) => {
          formationPoint('keil', k, pose, SHIP_CLASSES[c.tier], pt);
          expect(Math.hypot(c.m.x - pt.x, c.m.z - pt.z), `Begleiter ${tiers} Schiff ${k}: Abstand zum Platz`).toBeLessThan(15);
          expect(c.m.speed, `Begleiter ${tiers} Schiff ${k}: Tempo`).toBeLessThan(1);
        });
      }
      expect(minGap, `Begleiter ${tiers}`).toBeGreaterThan(0);
    }
  });

  it('die Tempoanpassung ist sanft: das Segel springt nicht zwischen den Extremen', () => {
    const fc = SHIP_CLASSES[3];
    const flag = newMotion(0, 0, 0, 9);
    const fmp: MotionParams = { L: fc.L, turnMult: 1, turnK: 1, perfTurn: 1, perfAccel: 1, accelK: 1 };
    const c = rig(2, { x: 40, z: -30, heading: 0, speed: 9, id: 'sanft' });
    const pose = { x: 0, z: 0, heading: 0, L: fc.L, W: fc.W }, pt = { x: 0, z: 0 };
    let jumps = 0, last = c.cmd.sail;
    for (let i = 0; i < 60 * 70; i++) {
      stepMotion(flag, 0, 9, fmp, DT);
      pose.x = flag.x; pose.z = flag.z; pose.heading = flag.heading;
      formationPoint('keil', 0, pose, SHIP_CLASSES[2], pt);
      c.st.clearObstacles();
      step(c, () => c.st.escort(c.nav, c.self, pt.x, pt.z, { heading: flag.heading, speed: flag.speed }, false, DT, c.cmd));
      if (i > 60 * 20 && Math.abs(c.cmd.sail - last) > 0.2) jumps++;
      last = c.cmd.sail;
    }
    expect(jumps).toBeLessThanOrEqual(2);
  });

  it('Sammeln (rush): die Begleiter kommen mit allem Tuch zurück und sind schneller als in der Formation', () => {
    const time = (rush: boolean) => {
      const fc = SHIP_CLASSES[3];
      const flag = newMotion(0, 0, 0, 6);
      const fmp: MotionParams = { L: fc.L, turnMult: 1, turnK: 1, perfTurn: 1, perfAccel: 1, accelK: 1 };
      const c = rig(2, { x: 0, z: -260, heading: 0, speed: 6, id: 'sammeln' });
      const pose = { x: 0, z: 0, heading: 0, L: fc.L, W: fc.W }, pt = { x: 0, z: 0 };
      for (let i = 0; i < 60 * 120; i++) {
        stepMotion(flag, 0, 6, fmp, DT);
        pose.x = flag.x; pose.z = flag.z; pose.heading = flag.heading;
        formationPoint('keil', 0, pose, SHIP_CLASSES[2], pt);
        c.st.clearObstacles();
        step(c, () => c.st.escort(c.nav, c.self, pt.x, pt.z, { heading: flag.heading, speed: flag.speed }, rush, DT, c.cmd));
        if (Math.hypot(c.m.x - pt.x, c.m.z - pt.z) < 20) return c.time;
      }
      return Infinity;
    };
    expect(time(true)).toBeLessThan(time(false));
    expect(time(true)).toBeLessThan(120);
  });
});

// ---------- 6. Ankern beim Anlegen ----------

describe('Ankern: Begleitschiffe halten ≥ 45 m Abstand zu Stegen und Küste und stehen still', () => {
  /** Hafen: eine Insel mit Küste bei z ≈ 360, ein Steg von der Küste 60 m aufs Meer, das Flaggschiff liegt an seinem Ende */
  const harbor = () => {
    const g = new IslandGround();
    g.add(island(0, 600, 250));
    g.piers.push({ ax: 0, az: 352, bx: 0, bz: 292, hw: 2.4, y: 1.5, id: 'pier-1' });
    return g;
  };
  const minClearAt = (g: IslandGround, x: number, z: number, W: number) => {
    let c = g.shipClearance(x, z, W, 400);
    for (const p of g.piers) c = Math.min(c, distToSegment(x, z, p.ax, p.az, p.bx, p.bz) - p.hw - W / 2);
    return c;
  };

  it('alle sieben Klassen: zwei Begleiter laufen auf den Steg zu und bleiben mit ≥ 45 m Abstand stehen (Tempo 0), ohne Steg oder Küste zu berühren', () => {
    for (const tier of TIERS) {
      const g = harbor();
      const flagPos = { x: 14, z: 292, L: 38, W: 10 };
      const wants = [{ x: 14 + 40, z: 292 - 20 }, { x: 14 - 40, z: 292 - 20 }];
      const comps = wants.map((w, i) => rig(tier, { x: -260 - i * 60, z: 0, heading: Math.atan2(w.x + 260, w.z), speed: 10, ground: g, id: `anker-${tier}-${i}` }));
      let worst = Infinity;
      const turned = comps.map((c) => ({ last: c.m.heading, total: 0 }));
      for (let i = 0; i < 60 * 150; i++) {
        comps.forEach((c, k) => {
          c.st.clearObstacles();
          c.st.addObstacle('flag', flagPos.x, flagPos.z, 0, 0, flagPos.L * 0.32);
          comps.forEach((o, j) => { if (j !== k) c.st.addObstacle(o.self.id, o.m.x, o.m.z, Math.sin(o.m.course) * o.m.speed, Math.cos(o.m.course) * o.m.speed, SHIP_CLASSES[o.tier].L * 0.32); });
          step(c, () => c.st.anchor(c.nav, c.self, wants[k].x, wants[k].z, FLEET_ANCHOR_CLEAR, DT, c.cmd));
          worst = Math.min(worst, minClearAt(g, c.m.x, c.m.z, SHIP_CLASSES[tier].W));
          turned[k].total += Math.abs(wrapAngle(c.m.heading - turned[k].last)); turned[k].last = c.m.heading;
        });
      }
      for (const [k, c] of comps.entries()) {
        const W = SHIP_CLASSES[tier].W;
        expect(c.m.speed, `Klasse ${tier} Schiff ${k}: Tempo`).toBeLessThan(0.1);
        expect(c.cmd.hold, `Klasse ${tier} Schiff ${k}: hold`).toBe(true);
        expect(minClearAt(g, c.m.x, c.m.z, W), `Klasse ${tier} Schiff ${k}: Abstand`).toBeGreaterThanOrEqual(45 - 0.5);
        expect(turned[k].total, `Klasse ${tier} Schiff ${k}: kein Kreisen`).toBeLessThan(3 * Math.PI);
      }
      expect(worst, `Klasse ${tier}: nie Steg oder Küste berührt`).toBeGreaterThan(0);
      // die beiden Schiffe liegen nicht aufeinander
      expect(Math.hypot(comps[0].m.x - comps[1].m.x, comps[0].m.z - comps[1].m.z)).toBeGreaterThan(0.3 * (SHIP_CLASSES[tier].L * 2));
    }
  });

  it('ein Schiff, das auf offener See schon weit genug weg ist, bleibt dort (der Ankerplatz ist der Wunschplatz selbst)', () => {
    const g = harbor();
    const c = rig(2, { x: 0, z: -400, heading: 0, speed: 0, ground: g, id: 'frei' });
    for (let i = 0; i < 60 * 60; i++) { c.st.clearObstacles(); step(c, () => c.st.anchor(c.nav, c.self, 10, -380, 45, DT, c.cmd)); }
    expect(c.nav.anchorSet).toBe(true);
    expect(Math.hypot(c.nav.anchorX - 10, c.nav.anchorZ + 380)).toBeLessThan(1e-9);
    expect(c.cmd.hold).toBe(true);
    expect(c.m.speed).toBe(0);
  });

  it('legt das Flaggschiff ab, ist der Wunschplatz neu: der Ankerplatz wird neu gesucht (kein Festkleben am alten)', () => {
    const g = harbor();
    const c = rig(3, { x: -100, z: 150, heading: 0.4, speed: 6, ground: g, id: 'neu' });
    c.st.clearObstacles();
    step(c, () => c.st.anchor(c.nav, c.self, 40, 270, 45, DT, c.cmd));
    const first = { x: c.nav.anchorX, z: c.nav.anchorZ };
    step(c, () => c.st.anchor(c.nav, c.self, 40, 270, 45, DT, c.cmd));
    expect({ x: c.nav.anchorX, z: c.nav.anchorZ }).toEqual(first);                 // gleicher Wunsch: bleibt
    step(c, () => c.st.anchor(c.nav, c.self, 600, -300, 45, DT, c.cmd));
    expect(Math.hypot(c.nav.anchorX - 600, c.nav.anchorZ + 300)).toBeLessThan(1e-9);  // neuer Wunsch weit weg auf offener See: der Platz selbst
  });
});

// ---------- 7. KI gegen KI: Rammen mit Gegenstoß ----------

describe('KI-vs.-KI-Rammen in Seeschlachten', () => {
  it('nur ein Schiff im Rammangriff (RAM_CHARGE) mit Rumpf-Stufe ≥ 4, das selbst noch kämpft, gegen ein Ziel, das noch kämpft', () => {
    const ok = { aiState: 'RAM_CHARGE', hullTier: 4, disabled: false };
    expect(aiMayRam(ok, { disabled: false })).toBe(true);
    expect(aiMayRam({ ...ok, hullTier: 5 }, { disabled: false })).toBe(true);
    for (const ht of [1, 2, 3]) expect(aiMayRam({ ...ok, hullTier: ht }, { disabled: false })).toBe(false);
    for (const st of ['TRANSIT', 'APPROACH', 'BROADSIDE_ORBIT', 'DISENGAGE', undefined]) expect(aiMayRam({ ...ok, aiState: st }, { disabled: false })).toBe(false);
    expect(aiMayRam({ ...ok, disabled: true }, { disabled: false })).toBe(false);
    expect(aiMayRam(ok, { disabled: true })).toBe(false);
  });

  it('der Stoß wirkt auf beide Rümpfe (Gegenstoß), die Schiffe prallen auseinander, das Manöver endet sofort', () => {
    // A (Rumpf 4) rammt B im Duell: Kontaktprüfung, Schaden, Abprall und noteRam wie in NavalSystem.tryRam
    const A = rig(3, { x: 0, z: 0, heading: 0, speed: 12, hullTier: 4, id: 'A' });
    const B = rig(3, { x: 0, z: 140, heading: Math.PI, speed: 0, hullTier: 4, id: 'B' });
    const tgt = newSteerTarget();
    Object.assign(tgt, { id: 'B', x: B.m.x, z: B.m.z, heading: B.m.heading, speed: 0, L: SHIP_CLASSES[3].L, W: SHIP_CLASSES[3].W, mass: SHIP_CLASSES[3].hp });
    A.sim.sailSet = 0.7;
    let hit = false, contactDist = 0, hullA = SHIP_CLASSES[3].hp, hullB = SHIP_CLASSES[3].hp, after = 0, distAfter = 0, shoveBefore = 0;
    for (let i = 0; i < 60 * 60 && !hit; i++) {
      A.st.clearObstacles();
      step(A, () => A.st.fight(A.nav, A.self, tgt, DT, A.cmd));
      if (A.nav.aiState === 'RAM_CHARGE') {
        const c = ramContact(kin(A), kin(B));
        if (c.hit) {
          hit = true; contactDist = Math.hypot(A.m.x - B.m.x, A.m.z - B.m.z);
          const d = ramDamage(c.relSpeed, A.self.mass, 4);
          hullB -= d.target; hullA -= d.self;
          const imp = ramImpulse(c, A.self.mass, B.self.mass);
          // Abprall: A wird gegen seine Stoßrichtung gedrückt, B in Stoßrichtung; die Rümpfe werden getrennt
          shoveBefore = imp.shoveA.x * Math.sin(A.m.heading) + imp.shoveA.z * Math.cos(A.m.heading);
          A.m.x += imp.sepA.x; A.m.z += imp.sepA.z; B.m.x += imp.sepB.x; B.m.z += imp.sepB.z;
          A.m.speed *= 0.55;
          noteRam(A.nav);
          expect(d.target).toBeGreaterThan(0);
          expect(d.self).toBeGreaterThan(0);                       // der Rammer nimmt den Gegenstoß ab
          expect(d.self).toBeLessThan(d.target);                   // Rammsporn: viel weniger als das Ziel
          expect(shoveBefore).toBeLessThan(0);                     // zurück, gegen die eigene Fahrtrichtung
        }
      }
    }
    expect(hit).toBe(true);
    expect(hullB).toBeLessThan(SHIP_CLASSES[3].hp);
    expect(hullA).toBeLessThan(SHIP_CLASSES[3].hp);
    // nächster Schritt: sofort Umkreisen, nie ein zweiter Anlauf in der Pause
    A.st.clearObstacles();
    step(A, () => A.st.fight(A.nav, A.self, tgt, DT, A.cmd));
    after = A.nav.aiState === 'BROADSIDE_ORBIT' ? 1 : 0;
    expect(after).toBe(1);
    expect(A.nav.ramCooldown).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 12; i++) { A.st.clearObstacles(); step(A, () => A.st.fight(A.nav, A.self, tgt, DT, A.cmd)); }
    distAfter = Math.hypot(A.m.x - B.m.x, A.m.z - B.m.z);
    expect(distAfter).toBeGreaterThan(contactDist);
  });

  it('Schiffe einer Seeschlacht dürfen rammen (canRam im Duell), wenn sie zum Ziel hin ausgerichtet sind; auf den Spieler zielende Schlachtschiffe nicht', () => {
    // Die Regel in der Seewelt: canRam = !training && (!battle || duel) – hier als Quelltext-Prüfung, weil die Seewelt ohne Szene nicht läuft
    const naval = readFileSync('src/naval/naval.ts', 'utf8');
    expect(naval).toMatch(/ramOk = !e\.battle && !e\.training/);
    expect(naval).toMatch(/this\.fillSteerSelf\(e, self, false, !e\.training\)/);
    expect(naval).toMatch(/aiMayRam\(/);
    expect(naval).toMatch(/this\.battleFoe\(e\)/);
    expect(naval).toMatch(/e\.nav\?\.aiState !== 'RAM_CHARGE'/);
  });
});

// ---------- 8. Streuung und Reichweite der KI-Kanonen ----------

describe('Breitseiten-Reichweite und Streuung (4.2D-1)', () => {
  it('die Streuung ist bis 115 m normal, wächst dann linear und liegt bei 140 m beim Vierfachen', () => {
    expect(aiSpreadK(0)).toBe(1);
    expect(aiSpreadK(115)).toBe(1);
    expect(aiSpreadK(127.5)).toBeCloseTo(2.5, 9);
    expect(aiSpreadK(140)).toBeCloseTo(4, 9);
    expect(aiSpreadK(500)).toBe(4);
    let prev = 0;
    for (let d = 0; d <= 200; d += 5) { const k = aiSpreadK(d); expect(k).toBeGreaterThanOrEqual(prev); prev = k; }
    expect(STEER.spreadFrom).toBe(115);
  });

  it('die Schussweite ist höchstens 140 m und liegt für alle Klassen über dem Gefechtsabstand', () => {
    for (const t of TIERS) {
      expect(fireRangeOf(t)).toBeLessThanOrEqual(140);
      expect(fireRangeOf(t)).toBeGreaterThan(standoffOf(t));
    }
    expect(fireRangeOf(6)).toBe(140);
    expect(fireRangeOf(0)).toBeCloseTo(78, 9);
  });

  it('der Quelltext streut KI-Schützen jenseits von 115 m stärker, der Spieler zielt nach seinen Kanonieren (5.0a-2: F1 bis −15 % Streuung)', () => {
    const naval = readFileSync('src/naval/naval.ts', 'utf8');
    expect(naval).toMatch(/ship === this\.player \? ship\.crewSpreadK : aiSpreadK\(/);
  });
});

// ---------- 9. Eingabe: Flottenbefehle ----------

describe('Flottenbefehle liegen im Befehlsrad (keine eigenen Tasten mehr)', () => {
  it('die alten Aktionen 6/7/Z sind entfernt; keine Kollision mit 1–9, 1–4 und F1–F5', () => {
    for (const id of ['fleetHold', 'fleetAttack', 'fleetRally']) expect(ACTION_IDS as readonly string[]).not.toContain(id);
    expect(Object.keys(DEFAULT_KEYS)).not.toContain('fleetHold');
  });
});

describe('Verdrahtung der Flotte', () => {
  const src = (f: string) => readFileSync(f, 'utf8');
  it('die Seewelt kennt Armada-Begleiter, Anker, Rückzug und Gutschrift; keine alte Flotte mehr', () => {
    const naval = src('src/naval/naval.ts');
    expect(naval).not.toMatch(/ensureCompanions/);
    expect(naval).not.toMatch(/playerFleet/);
    expect(naval).toMatch(/ensureFleet\(\)/);
    expect(naval).toMatch(/setFleet\(/);
    expect(naval).toMatch(/this\.steering\.anchor\(/);
    expect(naval).toMatch(/this\.steering\.escort\(/);
    expect(naval).toMatch(/retreatFleet\(/);
    expect(src('src/world/seaWorld.ts')).toMatch(/fleetAnchored = this\.mode !== 'sail' \|\| !!this\.ship\.moored \|\| !!this\.docking\.ladderId/);
    expect(src('src/raid/raidRules.ts')).not.toMatch(/ownEscortsForRank/);
  });

  it('kein Beschuss unter Freunden: Kugeln von Begleitern treffen weder das Flaggschiff noch andere Begleiter', () => {
    expect(src('src/naval/naval.ts')).toMatch(/this\.friendly\.has\(b\.owner\) && this\.friendly\.has\(s\)/);
  });

  it('die Werft hat den Reiter „Flotte“ (zum Hafenmeister) und den Knopf „Vorschau zurücksetzen“', () => {
    const menus = src('src/ui/menus.ts');
    expect(menus).toMatch(/data-a="pvreset"/);
    expect(menus).toMatch(/Vorschau zurücksetzen/);
    expect(menus).toMatch(/showFleet\(/);
    expect(menus).toMatch(/openHarborMaster\(/);
    // 6.0: die Reiter der Werft stehen in ui/views/yardView.ts; der Reiter muss gezeichnet sein UND zum Hafenmeister führen
    const rail = yardRail('yard', 3);
    expect(rail).toMatch(/data-a="tab" data-id="fleet"/);
    expect(rail).toContain('Flotte');
    expect(menus).toMatch(/if \(id === 'fleet'\) \{ this\.showFleet\(/);
    expect(menus).toMatch(/tab: \(id\) => this\.yardTab\(id, back\)/);
    expect(menus).not.toMatch(/FLEET_RESTING/);
  });

  it('nichts Neues je Bild in den reinen Dateien', () => {
    const strip = (s: string) => s.replace(new RegExp('//.*$', 'gm'), '').replace(new RegExp('/\\*[\\s\\S]*?\\*/', 'g'), '');
    for (const f of ['src/fleet/fleetFormation.ts', 'src/fleet/fleetRules.ts', 'src/fleet/fleetData.ts', 'src/naval/shipSteering.ts']) {
      const s = strip(src(f));
      expect(s).not.toMatch(/from 'three'/);
      expect(s).not.toMatch(/Math\.random/);
      expect(s).not.toMatch(/new (Vector[234]|Matrix[34]|Quaternion|Euler|Color)\b/);
    }
  });

  it('Wartung der Begleiter: dieselbe Rechnung wie beim Flaggschiff (shipUpkeepDaily = upkeepOf ohne Crew), wächst mit der Klasse', () => {
    for (let t = 0; t < 7; t++) {
      const one = shipUpkeepDaily({ tier: t, seamen: 0, evoTier: 1 }).daily;
      expect(upkeepOf({ tier: 0, seamen: 0, troops: 0, officers: 0, evoTier: 1, fleet: [{ tier: t, seamen: 0, evoTier: 1 }] }).fleet).toBeCloseTo(one, 9);
      if (t) expect(one).toBeGreaterThan(shipUpkeepDaily({ tier: t - 1, seamen: 0, evoTier: 1 }).daily);
    }
    expect(shipEvolutionTier(evolutionOfTier(4))).toBe(4);
    expect(arriveRadius(newSteerSelf())).toBeGreaterThan(0);
  });
});
