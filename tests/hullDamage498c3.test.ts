// 4.9.8c-3: Schadenssystem – Sockel, Stufen, Bilge-Timing, Flicken, Pumpe, Eimer, KI-Crew über die API, Netz-Rundreise bitgleich.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { damageSocketsOf, goldMasterLayout, gmSocketRows } from '../src/data/shipGoldMaster';
import { holeSockets, SOCKET_COUNTS } from '../src/data/shipSockets';
import { HULL_DAMAGE as H, floodDraftOf, floodSpeedK, hullDamageResistance } from '../src/data/hullDamage';
import { HullDamage, socketForHit, emptyDamageNet, type BilgeEnv, type PlankHand } from '../src/naval/hullDamage';
import { ShipDamageControlAPI as API, damagePointsOf, type DamageControlShip } from '../src/naval/damageControl';
import { cleanShipDamage, damagePacketDue, decodePacket, encodePacket, MMO, cleanIntent, cleanServerMsg } from '../src/net/mmoProtocol';
import { WALES } from '../src/entities/ship/hullMath';
import { deckHeightOf } from '../src/entities/ship/bowRig';
import { gmTrimUv } from '../src/entities/ship/breachView';

const FREG = SHIP_CLASSES.find((c) => c.id === 'fregatte')!;
const env = (o: Partial<BilgeEnv> = {}): BilgeEnv => ({ sea: 0, dip: null, frozen: false, pump: 0, cap: 100, ...o });

function shipOf(c = FREG): DamageControlShip {
  const sockets = damageSocketsOf(c);
  return { hullDamage: new HullDamage(sockets.length), damageSockets: sockets, damagePoints: damagePointsOf(c) };
}

/** Sekunden bis 100 % bei festen Stufen (60 Hz); `tier` = Klasse (5.0a-2: Liter je Klasse, ohne Angabe die Fregatte) */
function timeToFull(levels: number[], tier = 3): number {
  const d = new HullDamage(16);
  d.setVolume(tier);
  levels.forEach((lv, k) => { d.levels[k * 2] = lv; });
  const e = env();
  let t = 0;
  while (d.bilge < 100 && t < 900) { d.step(1 / 60, e); t += 1 / 60; }
  return t;
}

describe('Sockel der Gold-Master-Fregatte (4.9.8c-3)', () => {
  it('16 feste Sockel in den Feldern zwischen den Spanten, Kisten-Feld frei, Reihen zwischen den Berghölzern', () => {
    const g = goldMasterLayout(FREG)!;
    const s = damageSocketsOf(FREG);
    expect(s.length).toBe(16);
    expect(JSON.stringify(s)).toBe(JSON.stringify(damageSocketsOf(FREG)));
    const D = deckHeightOf(FREG);
    const [y0, y1] = gmSocketRows(FREG);
    expect(y0).toBeGreaterThan(WALES[0].b * D + 0.4);
    expect(y0).toBeLessThan(WALES[1].a * D - 0.4);
    expect(y1).toBeGreaterThan(WALES[1].b * D + 0.38);
    expect(y1).toBeLessThan(WALES[2].a * D - 0.38);
    for (const k of s) {
      // im Unterdeck: zwischen zwei Spanten (≥ 1 m Abstand zu jedem), nicht im Feld der Kiste, über dem Boden, unter den Balken
      expect(k.z).toBeGreaterThan(g.lower.z0 + 1);
      expect(k.z).toBeLessThan(g.lower.z1 - 1);
      for (const f of g.frames) expect(Math.abs(k.z - f)).toBeGreaterThanOrEqual(1.19);
      expect(Math.abs(k.z - g.damage.crate.base[2])).toBeGreaterThan(1);
      expect(k.y).toBeGreaterThan(g.lower.floorY + 0.5);
      expect(k.y).toBeLessThan(D - 0.32 - 0.6);
      // Innenseite auf der Wegerung, innerhalb der Außenhaut
      expect(Math.abs(k.inner[0])).toBeLessThan(Math.abs(k.x) - 0.2);
      expect(Math.sign(k.inner[0])).toBe(Math.sign(k.x));
    }
    // 4.9.8c-5: alle Klassen sind Gold-Master und legen ihre Sockel nach dem Spanten-Plan (nie mehr die gleichmäßige Verteilung)
    for (const c of SHIP_CLASSES) expect(JSON.stringify(damageSocketsOf(c))).not.toBe(JSON.stringify(holeSockets(c)));
    expect(SHIP_CLASSES.map((c) => damageSocketsOf(c).length)).toEqual(SHIP_CLASSES.map((c) => SOCKET_COUNTS[c.id]));
  });

  it('Treffer finden den nächsten Sockel der getroffenen Seite', () => {
    const s = damageSocketsOf(FREG);
    for (const k of s) expect(socketForHit(s, k.x + Math.sign(k.x) * 0.1, k.y + 0.2, k.z + 0.3)).toBe(k.i);
    expect(socketForHit(s, 4.9, 1.4, 40)).toBe(-1);
  });
});

describe('Stufen, Flickbretter, Widerstand', () => {
  it('Folgetreffer steigern 0 → 1 → 2 → 3, ein Treffer auf ein Flickbrett reißt es ab (Stufe 2)', () => {
    const d = new HullDamage(16);
    expect(d.hit(3, 1)).toBe('open'); expect(d.levels[3]).toBe(1);
    expect(d.hit(3, 1)).toBe('widen'); expect(d.levels[3]).toBe(2);
    expect(d.hit(3, 1)).toBe('widen'); expect(d.levels[3]).toBe(3);
    expect(d.hit(3, 1)).toBe('max'); expect(d.levels[3]).toBe(3);
    const hand: PlankHand = { planks: 5 };
    let r = d.repairTick(3, 4.5, hand);
    expect(r.state).toBe('working');
    r = d.repairTick(3, 0.2, hand);
    expect(r.state).toBe('done');
    expect(hand.planks).toBe(3);
    expect(d.isPatched(3)).toBe(true);
    expect(d.breachMask).toBe(0);
    expect(d.hit(3, 1)).toBe('blown');
    expect([d.levels[3], d.isPatched(3)]).toEqual([2, false]);
  });

  it('Rumpf-Widerstand der fünf Ausbaustufen bremst das Aufreißen (hullDamageResistance)', () => {
    expect(hullDamageResistance(1)).toBe(0);
    for (let t = 2; t <= 5; t++) expect(hullDamageResistance(t)).toBeGreaterThan(hullDamageResistance(t - 1));
    const a = new HullDamage(6), b = new HullDamage(6);
    b.resist = hullDamageResistance(5);
    for (let k = 0; k < 2; k++) { a.hit(0, 1); b.hit(0, 1); }
    expect(a.levels[0]).toBe(2);
    expect(b.levels[0]).toBe(2); // mindestens eine Stufe je Treffer
    a.hit(0, 1); b.hit(0, 1);
    expect(b.stress[0]).toBeLessThanOrEqual(a.stress[0]);
  });

  it('Flicken: 2,4 / 3,5 / 4,6 s (4.9.8c-4), Planken 1 / 1 / 2; ohne Planken bleibt das Leck offen', () => {
    expect(H.repairS.slice(1)).toEqual([2.4, 3.5, 4.6]);
    for (const lv of [1, 2, 3]) {
      const d = new HullDamage(6);
      for (let k = 0; k < lv; k++) d.hit(1, 1);
      const hand = { planks: H.plankCost[lv] };
      let t = 0, st = 'working';
      while (st === 'working') { st = d.repairTick(1, 1 / 60, hand).state; t += 1 / 60; }
      expect(st).toBe('done');
      expect(Math.abs(t - H.repairS[lv])).toBeLessThan(0.03);
      expect(hand.planks).toBe(0);
    }
    const d = new HullDamage(6);
    d.hit(0, 1);
    expect(d.repairTick(0, 5, { planks: 0 }).state).toBe('noPlanks');
    expect(d.levels[0]).toBe(1);
  });
});

describe('Bilge: Solo-Timing, Pumpe, Eimer, Hafen, Tiefgang', () => {
  it('5.0a-4 Liter: Fregatte 4 600 L, ein kleines Leck ≈ 9 L/s (≈ 8 min bis voll); mehrere Lecks stapeln linear', () => {
    const one = timeToFull([1]);
    expect(one).toBeGreaterThan(470);
    expect(one).toBeLessThan(530);
    const two = timeToFull([1, 1]);
    expect(two).toBeGreaterThan(one * 0.48);
    expect(two).toBeLessThan(one * 0.52);
    // gemischte Gefechtslecks füllen eine Fregatte in gut einer bis anderthalb Minuten: jetzt muss jemand lenzen
    for (const mix of [[1, 2, 3], [1, 2, 2, 3]]) {
      const t = timeToFull(mix);
      expect(t, mix.join('/')).toBeGreaterThan(60);
      expect(t, mix.join('/')).toBeLessThan(110);
    }
  });

  it('Hafen-Pumpe 7 %/s schlägt vier Durchbrüche (5.0a-4 Liter), 120 L je Zyklus, Eimer −10 %, Orkan und Eintauchen erhöhen den Zufluss', () => {
    const s = shipOf();
    const d = s.hullDamage;
    for (const i of [0, 3, 6, 9]) { d.hit(i, 1); d.hit(i, 1); d.hit(i, 1); }
    d.bilge = 80;
    for (let k = 0; k < 60 * 10; k++) { d.step(1 / 60, env()); API.applyPumpTick(s, 1 / 60); }
    expect(d.bilge).toBeLessThan(80 - 10 * 2);
    d.bilge = 30;
    expect(API.applyBailAmount(s)).toBe(10);
    expect(d.bilge).toBe(20);
    // 5.0a-4: ein Zyklus (Spieler [E] oder Crew-Eimer) zieht genau 120 L ab
    expect(API.applyBailLiters(s)).toBeCloseTo(120, 6);
    expect(d.waterL).toBeCloseTo(0.2 * d.volumeL - 120, 6);
    const calm = d.inflow(env()), storm = d.inflow(env({ sea: 1 }));
    const dip = new Float32Array(24).fill(1);
    expect(storm).toBeGreaterThan(calm * 1.25);
    expect(d.inflow(env({ dip }))).toBeGreaterThan(calm * 1.3);
  });

  it('Hafenschutz: kein Zufluss; Feindschiffe höchstens 90 %', () => {
    const d = new HullDamage(16);
    d.hit(0, 3);
    for (let k = 0; k < 6000; k++) d.step(1 / 60, env({ frozen: true }));
    expect(d.bilge).toBe(0);
    for (let k = 0; k < 60 * 400; k++) d.step(1 / 60, env({ cap: H.enemyBilgeCap }));
    expect(d.bilge).toBe(90);
  });

  it('Festgemacht am Steg: die Hafenmannschaft lenzt (Kiel bleibt über dem Hafenboden)', () => {
    const d = new HullDamage(16);
    d.hit(0, 3);
    d.bilge = 85;
    // ein Liegeplatz ist Hafenschutz (kein Zufluss) plus Hafenmannschaft an der Pumpe
    for (let k = 0; k < 60 * 7; k++) d.step(1 / 60, env({ frozen: true, pump: H.dockPumps }));
    expect(H.dockPumps * H.pumpRate).toBeGreaterThanOrEqual(12);
    expect(d.bilge).toBe(0);
    expect(floodDraftOf(d.bilge)).toBe(0);
  });

  it('Tiefgang +1,1 m bei 90 %, träge Fahrt', () => {
    expect(floodDraftOf(90)).toBeCloseTo(1.1, 5);
    expect(floodDraftOf(0)).toBe(0);
    expect(floodSpeedK(0)).toBe(1);
    expect(floodSpeedK(90)).toBeLessThan(0.65);
  });
});

describe('ShipDamageControlAPI: KI-Crew rettet ein leckes Schiff allein', () => {
  it('Planken holen, nach Schwere flicken, dann lenzen – nie über 100 %, am Ende dicht und trocken', () => {
    const s = shipOf();
    const d = s.hullDamage;
    // Gefecht (5.0a-2 Liter, linear): ein Riss und ein Durchbruch – allein schafft es ein Mann; bei mehr Lecks braucht es F2 und F3
    d.hit(0, 1); d.hit(15, 3);
    // 5.0a-2: Liter-Modell (linear gestapelt) – die Crew beginnt bei 5 % statt 35 %, die Pumpe bleibt die alte Lenzpumpe der KI
    d.bilge = 5;
    const crew = { x: 0, z: 0, zone: 0, stair: 0, hand: { planks: 0 } as PlankHand };
    const SPEED = 3.2; // m/s an Bord
    const walk = (x: number, z: number, zone: number, dt: number): boolean => {
      // Zonenwechsel über die Treppe kostet 2 s
      if (zone !== crew.zone) { crew.stair += dt; if (crew.stair < 2) return false; crew.zone = zone; crew.stair = 0; }
      const dist = Math.hypot(x - crew.x, z - crew.z);
      const step = SPEED * dt;
      if (dist <= step) { crew.x = x; crew.z = z; crew.zone = zone; return true; }
      const k = step / dist;
      crew.x += (x - crew.x) * k; crew.z += (z - crew.z) * k;
      return false;
    };
    let t = 0, peak = d.bilge;
    const e = env({ sea: 0.4 });
    while (t < 300) {
      const dt = 1 / 60;
      d.step(dt, e);
      peak = Math.max(peak, d.bilge);
      const open = API.getOpenBreachesSortedBySeverity(s);
      if (open.length) {
        const b = open[0];
        if (crew.hand.planks < b.plankCost) {
          const p = API.getPlankSupplyHardpoint(s);
          if (walk(p.x, p.z, p.zone, dt)) API.takePlanks(s, crew.hand);
        } else if (walk(b.stand[0], b.stand[2], s.damagePoints.breach.zone, dt)) {
          API.applyRepairTick(s, b.socketId, dt, crew.hand);
        }
      } else if (API.getBilgeStatus(s).level > 0) {
        const p = API.getPumpHardpoint(s);
        if (!p) throw new Error('Fregatte ohne Pumpe');
        if (walk(p.x, p.z, p.zone, dt)) API.applyPumpTick(s, dt);
      } else break;
      t += dt;
    }
    const st = API.getBilgeStatus(s);
    expect(st.openLeaks).toBe(0);
    expect(st.level).toBe(0);
    expect(st.patched).toBe(2);
    expect(peak).toBeLessThan(100);
    expect(t).toBeLessThan(120);
    // Planken: 1 (Riss) + 2 (Durchbruch) … Kiste plus Hand
    expect(st.planks + crew.hand.planks).toBe(H.planksStart - (1 + 2));
  });
});

describe('Netz: Schadenspaket ≤ 4 Hz, Rundreise zweier Instanzen bitgleich', () => {
  it('Treffer → Loch Stufe 2 → Flicken → Bilge steigt und wird gepumpt → Werft', () => {
    const A = shipOf(), B = shipOf();
    const net = emptyDamageNet();
    let prev: ReturnType<typeof cleanShipDamage> = null, since = 1, sent = 0, t = 0;
    let last: ReturnType<typeof cleanShipDamage> = null;
    const sync = (dt: number) => {
      t += dt; since += dt;
      const p = cleanShipDamage({ ship: 'kap1', ...A.hullDamage.toNet(net) })!;
      if (!damagePacketDue(since, prev, p)) return;
      // über den Draht (JSON, Absicht → Server → Nachricht)
      const intent = cleanIntent(decodePacket(encodePacket({ k: 'sdmg', d: p })));
      expect(intent?.k).toBe('sdmg');
      const msg = cleanServerMsg(decodePacket(encodePacket({ k: 'sdmg', from: 'kap1', d: (intent as { d: typeof p }).d })));
      expect(msg?.k).toBe('sdmg');
      B.hullDamage.applyNet((msg as { d: typeof p }).d);
      prev = p; last = (msg as { d: typeof p }).d; since = 0; sent++;
    };
    // bitgleich: der Empfänger hält genau das zuletzt gesendete Paket; Stufen und Flickbretter gleichen dem Sender
    const same = () => {
      const { ship: _s, ...sentNet } = last!;
      expect(B.hullDamage.toNet(emptyDamageNet())).toEqual(sentNet);
      expect(Array.from(B.hullDamage.levels)).toEqual(Array.from(A.hullDamage.levels));
      expect(B.hullDamage.patched).toBe(A.hullDamage.patched);
    };
    const run = (sec: number, f?: (dt: number) => void) => { for (let k = 0; k < sec * 60; k++) { A.hullDamage.step(1 / 60, env()); f?.(1 / 60); sync(1 / 60); } };
    A.hullDamage.hit(6, 1); A.hullDamage.hit(6, 1);
    run(3); same();
    expect(B.hullDamage.levels[6]).toBe(2);
    expect(B.hullDamage.bilge).toBeGreaterThan(0);
    const hand = { planks: 5 };
    run(3.6, (dt) => API.applyRepairTick(A, 6, dt, hand));
    run(1); same();
    expect(B.hullDamage.isPatched(6)).toBe(true);
    run(2, (dt) => API.applyPumpTick(A, dt));
    run(1); same();
    expect(B.hullDamage.bilge).toBe(0);
    A.hullDamage.reset();
    run(1); same();
    expect(B.hullDamage.patched).toBe(0);
    expect(B.hullDamage.planks).toBe(H.planksStart);
    // höchstens 4 Hz
    expect(sent).toBeLessThanOrEqual(Math.ceil(t * MMO.damageHz) + 1);
  });

  it('48-Bit-Stufen und 24-Bit-Flickmaske überstehen JSON verlustfrei (alle Sockel Stufe 3)', () => {
    const d = new HullDamage(24);
    for (let i = 0; i < 24; i++) { d.hit(i, 3); }
    const p = cleanShipDamage(JSON.parse(JSON.stringify({ ship: 'x', ...d.toNet(emptyDamageNet()) })))!;
    expect(p.breachLevels).toBe(4 ** 24 - 1);
    expect(p.breachMask).toBe((1 << 24) - 1);
    const e = new HullDamage(24);
    e.applyNet(p);
    expect(Array.from(e.levels)).toEqual(new Array(24).fill(3));
  });
});

describe('Werft: fremder Hafen flickt, Ankerglück erneuert (4.9.8c-3)', () => {
  it('yardPatch macht offene Lecks zu Flickbrettern, leert die Bilge, Planken bleiben; reset entfernt alles', () => {
    const d = new HullDamage(16);
    d.hit(2, 1); d.hit(5, 1); d.hit(5, 1); d.hit(9, 1); d.hit(9, 1); d.hit(9, 1);
    d.planks = 7;
    for (let k = 0; k < 600; k++) d.step(1 / 60, env());
    expect(d.bilge).toBeGreaterThan(0);
    expect(d.openCount()).toBe(3);
    const v = d.version;
    d.yardPatch();
    expect(d.openCount()).toBe(0);
    expect(d.scarCount()).toBe(3);
    expect(d.bilge).toBe(0);
    expect(d.planks).toBe(7);
    expect(d.version).toBeGreaterThan(v);
    // geflickt heißt dicht: kein Zufluss mehr
    for (let k = 0; k < 600; k++) d.step(1 / 60, env());
    expect(d.bilge).toBe(0);
    d.reset();
    expect(d.scarCount()).toBe(0);
    expect(d.planks).toBe(H.planksStart);
  });

  it('Werftpreise je Leck, Narbe, Planke und Pumpen sind positiv und gestaffelt', () => {
    expect(H.yardLeak).toBeGreaterThan(H.yardScar);
    expect(H.yardScar).toBeGreaterThan(H.yardPlank);
    expect(H.yardPump).toBeGreaterThan(0);
    expect(H.flotsamPlanks).toBeGreaterThan(0);
  });
});

/** JSON-Teil einer GLB-Datei (ohne Draco-Entpacken) */
function glbJson(path: string): { materials?: { name?: string }[]; nodes?: { name?: string }[] } {
  const b = readFileSync(path);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString('utf8'));
}

describe('Gold-Master-Dateien (4.9.8c-3)', () => {
  // 4.9.8c-5: eine texturlose Datei je Klasse (Texturen im gemeinsamen Kit), die Rollen-Materialien bleiben
  it('die Klassen-Datei behält die Rollen-Materialien (optimize_glb nur mit --keep-materials) und trägt Pumpe und Werkzeuge', () => {
    for (const t of ['fregatte']) {
      const j = glbJson(`public/assets/ships/fregatte/${t}.glb`);
      const mats = new Set((j.materials ?? []).map((m) => m.name));
      for (const r of ['gm_wood', 'gm_deck', 'gm_gold', 'gm_iron', 'gm_glass']) expect(mats.has(r), `${t}: ${r}`).toBe(true);
      const nodes = new Set((j.nodes ?? []).map((n) => n.name));
      for (const n of ['body', 'pumpe_hebel', 'werkzeug_hammer', 'werkzeug_eimer']) expect(nodes.has(n), `${t}: ${n}`).toBe(true);
    }
  });
});

describe('Bruchkanten und Flickbretter lesen den richtigen Trim-Streifen (4.9.8c-3)', () => {
  it('gmTrimUv zählt v wie glTF (von oben): Planke im Rumpf-Streifen, Eisen im Eisen-Streifen der Datei', () => {
    // gemessen in fregatte_high.glb (4.9.8c-3; seit 4.9.8c-5 fregatte.glb mit demselben Atlas; qa_tmp/498c3_damage/uvrange.mjs): gm_wood-Rumpf v 0,229 – 0,395, gm_iron v 0,402 – 0,526
    for (const a of [0, 0.5, 1]) {
      const [, vh] = gmTrimUv('hull', 1.2, a), [, vi] = gmTrimUv('iron', 0.4, a), [, vp] = gmTrimUv('plain', 0.3, a);
      expect(vh).toBeGreaterThan(0.228); expect(vh).toBeLessThan(0.396);
      expect(vi).toBeGreaterThan(0.401); expect(vi).toBeLessThan(0.527);
      expect(vp).toBeGreaterThan(0.933); expect(vp).toBeLessThan(0.981);
    }
  });
});
