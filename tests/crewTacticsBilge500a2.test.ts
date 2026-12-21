// Patch 5.0a-2 · Taktik an Deck und Bilge: Kontext-Zustände, kein Luftschöpfen, kein Phantom-Feuer, Gassen auf Treppen, Kanoniere je Seite,
// Lenzen der Spielfigur (1,5 s / 1,8 s je 100 L), Stationen F1 – F5 Mann für Mann (Tasten, Maus, Befehlsrad, Startbesetzung), Bilge-Volumen,
// abnehmender Ertrag, Verschleiß, Sturm-Reffen und 15-s-Gefechtssperre, Budget-Regeln (keine Morph-Ziele, keine neuen Shader, keine Credits).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '../src/data/ships';
import { goldMasterLayout, gmOpenOf } from '../src/data/shipGoldMaster';
import { hullFnsOf } from '../src/entities/ship/hullMath';
import { HULL_DAMAGE as H } from '../src/data/hullDamage';
import { HullDamage, type BilgeEnv } from '../src/naval/hullDamage';
import { createShipSim } from '../src/naval/shipSim';
import { SEA_WEAR, emptyWearOut, seaWearRates, stepSeaWear, type SeaWearInput } from '../src/naval/seaWear';
import { ShipNavGraph, navPlanOf } from '../src/crew/shipNavGraph';
import { CONTEXT_ORDER, DECK_RULES, deckContext, emptySense, laneOffset, LANE, stationActivity, BUSY_ACTIVITIES, type DeckSense } from '../src/crew/crewContext';
import { CREW_KEYS, CrewKeyGate } from '../src/crew/crewKeys';
import {
  STATIONS, STATION_CAP, STATION_OPT, addOne, allHands, clampPlan, emptyPlan, freeHands, planTotal, presetPlan, removeOne, stationEffects, stationShare,
} from '../src/crew/crewStations';
import { SAILOR_SLOTS } from '../src/crew/crewData';
import { CrewCommand, type CrewHost } from '../src/crew/crewCommand';
import { starterRoster } from '../src/crew/crewRules';
import type { CrewRoster } from '../src/crew/crewTypes';
import { CREW_SHADOW } from '../src/crew/crewShadows';
import { DECK, damp } from '../src/crew/crewDeck';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const sense = (o: Partial<DeckSense> = {}): DeckSense => ({ ...emptySense(), ...o });
const env = (o: Partial<BilgeEnv> = {}): BilgeEnv => ({ sea: 0, dip: null, frozen: false, pump: 0, cap: 100, ...o });

function graphOf(id: string, cannonTier = 5) {
  const c = SHIP_CLASSES.find((k) => k.id === id)!;
  const gm = goldMasterLayout(c)!;
  const fn = hullFnsOf(c.id);
  const hw = (z: number) => Math.max(0.05, fn.widthAt(z / (c.L / 2))) * c.W / 2;
  return new ShipNavGraph(navPlanOf(gm as never, hw, gmOpenOf(c.id, cannonTier)));
}

function host(r: CrewRoster, tier: number) {
  const ship = { hull: 1000, maxHull: 1000, alive: true, sinking: 0, crewReloadK: 1, crewSpeedK: 1, crewUpwind: 0, stormSailK: 1, moraleK: 1 };
  const toasts: string[] = [];
  let gold = 100000;
  const h: CrewHost = {
    roster: () => r, tier: () => tier, playersAboard: () => 1, troopPrice: () => 0, priceK: () => 1, gold: () => gold,
    spendGold: (n) => { if (gold < n) return false; gold -= n; return true; }, now: () => 100, dormant: () => false, ship: () => ship as never,
    toast: (t) => { toasts.push(t); },
  };
  return { h, ship, toasts };
}

describe('5.0a-2 Kontext an Deck', () => {
  it('Zustandsmaschine: Hafen > Gefecht > Leck > Wasser > Sturm > ruhige See', () => {
    expect(CONTEXT_ORDER).toEqual(['hafen', 'gefecht', 'leck', 'wasser', 'sturm', 'ruhig']);
    expect(deckContext(sense())).toBe('ruhig');
    expect(deckContext(sense({ storm: 0.6 }))).toBe('sturm');
    expect(deckContext(sense({ storm: 0.6, waterL: 40 }))).toBe('wasser');
    expect(deckContext(sense({ storm: 0.6, waterL: 40, leaks: 2 }))).toBe('leck');
    expect(deckContext(sense({ storm: 0.6, waterL: 40, leaks: 2, foeNear: true }))).toBe('gefecht');
    expect(deckContext(sense({ storm: 0.6, waterL: 40, leaks: 2, foeNear: true, moored: true }))).toBe('hafen');
    // knapp unter den Schwellen
    expect(deckContext(sense({ storm: DECK_RULES.stormFrom - 0.01 }))).toBe('ruhig');
    expect(deckContext(sense({ waterL: DECK_RULES.bucketMinL - 0.01 }))).toBe('ruhig');
  });

  it('F3: bei 0 % Bilge wird nie geschöpft (Warten mit leerem Eimer), mit Wasser läuft die Kette', () => {
    for (const ctx of [sense(), sense({ moored: true }), sense({ foeNear: true }), sense({ storm: 1 }), sense({ leaks: 3 })]) {
      expect(stationActivity('eimer', ctx)).toBe('bucketWait');
    }
    expect(stationActivity('eimer', sense({ waterL: 0.5 }))).toBe('bucketWait');
    expect(stationActivity('eimer', sense({ waterL: 100 }))).toBe('chain');
    // die Darstellung prüft den Wasserstand vor dem Bücken und noch einmal im Schöpf-Moment
    const deck = src('crew/crewDeck.ts');
    const arrive = deck.slice(deck.indexOf('private bucketArrive('), deck.indexOf('private workBucket('));
    expect(arrive.indexOf('waterL')).toBeLessThan(arrive.indexOf("playOnce(a, 'PickUp')"));
    expect(deck).toMatch(/if \(this\.sense\.waterL < 1\) \{ this\.stats\.airScoops\+\+; this\.endChain\(a\); return; \}/);
  });

  it('F1: im Hafen und ohne Schuss kein Feuer-Drill; nachgeladen wird nur die Seite, die geschossen hat', () => {
    // Hafen: auch mit Nachladezeit (z. B. Schuss kurz vor dem Anlegen) entspannt
    expect(stationActivity('feuer', sense({ moored: true, reload: [4, 4] }), 1)).toBe('gunReady');
    expect(stationActivity('feuer', sense({ moored: true, foeNear: true }), -1)).toBe('gunReady');
    expect(stationActivity('feuer', sense(), 1)).toBe('gunTend');
    expect(stationActivity('feuer', sense({ foeNear: true }), 1)).toBe('gunReady');
    // Backbord (+x, Index 0) hat geschossen: nur dort laden
    const s = sense({ foeNear: true, reload: [6, 0] });
    expect(stationActivity('feuer', s, 1)).toBe('gunReload');
    expect(stationActivity('feuer', s, -1)).toBe('gunReady');
    const s2 = sense({ reload: [0, 3] });
    expect(stationActivity('feuer', s2, 1)).toBe('gunTend');
    expect(stationActivity('feuer', s2, -1)).toBe('gunReload');
    // Drill nur nach einem echten Schuss: der Schiffszähler je Seite, die Crew schaut nur auf Änderungen; Reling-Feuer nur im Gefecht
    expect(src('entities/ship/ship.ts')).toMatch(/if \(side\) this\.fireSeq\[side > 0 \? 0 : 1\]\+\+;/);
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/if \(s\.fireSeq\[i\] === this\.fireSeen\[i\]\) continue;/);
    expect(deck).toMatch(/if \(n\.tag !== 'gun' \|\| n\.side !== side\) continue;/);
    expect(deck).toMatch(/if \(!dg \|\| this\.context !== 'gefecht'\) return;/);
  });

  it('F2/F4/F5: Arbeit nur mit Anlass (kein Luft-Hämmern, kein Holen im Hafen, Waffe nur gegen Feinde)', () => {
    expect(stationActivity('schaden', sense({ leaks: 1 }))).toBe('patch');
    expect(stationActivity('schaden', sense({ hull: 0.8 }))).toBe('patrol');
    expect(stationActivity('schaden', sense({ hull: 0.8, locked: true }))).toBe('toolWait');
    expect(stationActivity('schaden', sense({ hull: 0.8, moored: true }))).toBe('toolWait');
    expect(stationActivity('schaden', sense())).toBe('toolWait');
    expect(stationActivity('segel', sense({ sailSet: 0.3, sailWant: 1 }))).toBe('haul');
    expect(stationActivity('segel', sense({ turn: 0.3 }))).toBe('haul');
    expect(stationActivity('segel', sense({ storm: 0.8 }))).toBe('haul');
    expect(stationActivity('segel', sense({ moored: true, sailSet: 0, sailWant: 1 }))).toBe('coil');
    expect(stationActivity('segel', sense({ sail: 0.7 }))).toBe('mend');
    expect(stationActivity('segel', sense())).toBe('coil');
    expect(stationActivity('entern', sense({ foeNear: true }))).toBe('aim');
    expect(stationActivity('entern', sense({ foeNear: true, moored: true }))).toBe('watch');
    expect(stationActivity('entern', sense())).toBe('watch');
    expect(stationActivity(null, sense({ foeNear: true, leaks: 4, waterL: 900 }))).toBe('free');
    // Ruhe-Zustände sind nie „beschäftigt“
    for (const a of ['gunReady', 'gunTend', 'toolWait', 'bucketWait', 'coil', 'watch', 'free'] as const) expect(BUSY_ACTIVITIES.has(a)).toBe(false);
    // die Crew pumpt nie mehr unsichtbar (nur sichtbare Eimer über die Reling)
    expect(src('crew/crewDeck.ts')).not.toMatch(/applyPumpTick/);
    expect(src('crew/crewDeck.ts')).toMatch(/applyBailLiters\(this\.host\.ship\(\) as never, HULL_DAMAGE\.cycleL\)/);
  });
});

describe('5.0a-2 Gassen auf Treppen und in Gängen', () => {
  it('rechts der Laufrichtung: rauf rechts, runter rechts – Gegenverkehr geht aneinander vorbei', () => {
    const o = { x: 0, z: 0 };
    // Blick zum Bug (+z): rechts ist −x (three.js: +x liegt links einer Figur, die nach +z schaut)
    laneOffset(0, 2, 0.28, o);
    expect(o.x).toBeCloseTo(-0.28, 6); expect(o.z).toBeCloseTo(0, 6);
    const up = { ...o };
    laneOffset(0, -2, 0.28, o);
    expect(o.x).toBeCloseTo(0.28, 6);
    expect(Math.abs(o.x - up.x)).toBeCloseTo(0.56, 6);
    laneOffset(3, 0, 0.25, o);
    expect(o.x).toBeCloseTo(0, 6); expect(o.z).toBeCloseTo(0.25, 6);
    laneOffset(0, 0, 0.28, o);
    expect(o.x).toBe(0); expect(o.z).toBe(0);
    expect(LANE.min).toBeGreaterThanOrEqual(0.25);
    expect(LANE.max).toBeLessThanOrEqual(0.3);
  });

  it('alle 7 Klassen: Treppenkanten tragen eine Gasse (0 … 0,28 m), Gänge 0,25 – 0,28 m oder mittig, wenn es zu eng ist', () => {
    for (const c of SHIP_CLASSES) {
      const g = graphOf(c.id);
      let stairs = 0, stairLaned = 0, flat = 0, flatLaned = 0;
      g.adj.forEach((es) => {
        for (const e of es) {
          expect(e.lane, c.id).toBeGreaterThanOrEqual(0);
          expect(e.lane, c.id).toBeLessThanOrEqual(LANE.max + 1e-9);
          if (e.stair) { stairs++; if (e.lane > 0) stairLaned++; }
          else { flat++; if (e.lane > 0) { flatLaned++; expect(e.lane).toBeGreaterThanOrEqual(LANE.min - 1e-9); } }
        }
      });
      // Treppenkanten: Hin und Rück mit derselben Gasse (die Richtung entscheidet die Seite)
      g.adj.forEach((es, i) => {
        for (const e of es) if (e.stair) { const back = g.adj[e.to].find((b) => b.to === i)!; expect(back.lane).toBeCloseTo(e.lane, 9); }
      });
      expect(stairs, c.id).toBeGreaterThan(0);
      expect(stairLaned, `${c.id} Treppen mit Gasse`).toBeGreaterThan(0);
      expect(flatLaned / flat, `${c.id} Gänge mit Gasse`).toBeGreaterThan(0.3);
    }
  });
});

describe('5.0a-2 Lenzen der Spielfigur und Bilge-Volumen', () => {
  it('Takt: Pumpe 120 L je 1,5 s, Eimer am Wasser 120 L je 1,8 s; jeder Zyklus nimmt genau 120 L (5.0a-4)', () => {
    expect(H.cycleL).toBe(120);
    expect(H.pumpCycleS).toBe(1.5);
    expect(H.bucketCycleS).toBe(1.8);
    const d = new HullDamage(8);
    d.setVolume(6);
    d.bilge = 50;
    const w0 = d.waterL;
    expect(d.bailLiters(H.cycleL)).toBeCloseTo(120, 9);
    expect(w0 - d.waterL).toBeCloseTo(120, 9);
    // nie mehr als da ist
    d.bilge = (30 / d.volumeL) * 100;
    expect(d.bailLiters(100)).toBeCloseTo(30, 9);
    expect(d.waterL).toBeCloseTo(0, 9);
    // kein Spam: ein Druck mitten im Zyklus startet keinen neuen (der Zyklus-Zweig steht vor allen Auslösern)
    const live = src('world/damageControlLive.ts');
    const cyc = live.indexOf("if (this.task === 'pump' || this.task === 'scoop' || this.task === 'dump')");
    expect(cyc).toBeGreaterThan(0);
    expect(cyc).toBeLessThan(live.indexOf('this.startCycle(s, f, true, i)'));
    expect(live).toMatch(/const cyc = pump \? H\.pumpCycleS : H\.bucketCycleS;/);
    expect(live).toMatch(/API\.applyBailLiters\(s, H\.cycleL\)/);
    expect(live).toMatch(/Pumpen \/ Wasser schöpfen/);
    expect(live).toMatch(/crewSplash\(/);
  });

  it('Volumen je Klasse 1 400 … 11 500 L (5.0a-4); Lecks klein ≈ 9, mittel ≈ 15, groß ≈ 22 L/s; stapeln linear', () => {
    expect(H.volumeL).toEqual([1400, 2200, 3200, 4600, 6400, 8600, 11500]);
    const fill = (tier: number, leaks: number) => {
      const d = new HullDamage(16);
      d.setVolume(tier);
      for (let k = 0; k < leaks; k++) d.levels[k] = 2;
      let t = 0;
      while (d.bilge < 100 && t < 1200) { d.step(1 / 60, env()); t += 1 / 60; }
      return { t, lps: d.leakLps * leaks };
    };
    for (let tier = 0; tier < 7; tier++) {
      const d = new HullDamage(4); d.setVolume(tier);
      for (const [lv, lo, hi] of [[1, 8, 10], [2, 13.5, 16.5], [3, 20, 24]] as const) {
        d.levels.fill(0); d.levels[0] = lv;
        const lps = (d.inflow(env()) / 100) * d.volumeL;
        expect(lps, `Stufe ${tier} Leck ${lv}`).toBeGreaterThan(lo);
        expect(lps, `Stufe ${tier} Leck ${lv}`).toBeLessThan(hi);
      }
    }
    // Schaluppe mit 3 mittleren Lecks: 25 – 32 s bis voll (ohne Eimer)
    const sl = fill(0, 3);
    expect(sl.t).toBeGreaterThan(25);
    expect(sl.t).toBeLessThan(32);
    // linear gestapelt
    const d = new HullDamage(16); d.setVolume(3);
    d.levels[0] = 1; const one = d.inflow(env());
    d.levels[1] = 1; d.levels[2] = 1; expect(d.inflow(env())).toBeCloseTo(one * 3, 9);
  });

  it('Eimer-Wirkung (5.0a-4): Schaluppe 8,6 % je Eimer, Leviathan 1,04 % je Eimer', () => {
    const pct = (tier: number) => (H.cycleL / H.volumeL[tier]) * 100;
    expect(pct(0)).toBeCloseTo(8.57, 2);
    expect(pct(6)).toBeCloseTo(1.04, 2);
  });
});

describe('5.0a-2 Stationen F1 – F5 Mann für Mann', () => {
  it('kurzer Druck = +1 aus der Freiwache, sonst von der meistbesetzten anderen Station; Umschalt = −1', () => {
    const p = emptyPlan();
    expect(addOne(p, 'feuer', 3)).toBe('frei');
    expect(addOne(p, 'feuer', 3)).toBe('frei');
    expect(addOne(p, 'segel', 3)).toBe('frei');
    expect(freeHands(p, 3)).toBe(0);
    // voll: F2 holt einen Mann von F1 (meistbesetzt)
    expect(addOne(p, 'schaden', 3)).toBe('feuer');
    expect(p).toEqual({ feuer: 1, schaden: 1, eimer: 0, segel: 1, entern: 0 });
    // genau ein Mann je Druck
    expect(planTotal(p)).toBe(3);
    expect(removeOne(p, 'segel')).toBe(true);
    expect(removeOne(p, 'segel')).toBe(false);
    expect(freeHands(p, 3)).toBe(1);
    // keine Matrosen: nichts zu verteilen
    expect(addOne(emptyPlan(), 'feuer', 0)).toBeNull();
    allHands(p, 'eimer', 3);
    expect(p).toEqual({ feuer: 0, schaden: 0, eimer: 3, segel: 0, entern: 0 });
    // weniger Matrosen (Verwundete): die meistbesetzte Station gibt ab
    expect(clampPlan(p, 1)).toBe(true);
    expect(p.eimer).toBe(1);
  });

  it('Tasten: Wiederholungen zählen nicht, Halten ≥ 0,45 s = „Alle Mann!“ genau einmal, kein Doppel beim Loslassen', () => {
    expect(CREW_KEYS.holdS).toBe(0.45);
    const g = new CrewKeyGate();
    // kurzer Druck
    expect(g.down('feuer', false, false, 0)).toBeNull();
    expect(g.tick(0.2)).toBeNull();
    expect({ ...g.up('feuer', 0.25)! }).toEqual({ station: 'feuer', action: 'add' });
    // Halten mit Betriebssystem-Wiederholungen
    expect(g.down('segel', false, false, 1)).toBeNull();
    for (let t = 1.03; t < 1.44; t += 0.03) { expect(g.down('segel', false, true, t)).toBeNull(); expect(g.tick(t)).toBeNull(); }
    expect({ ...g.tick(1.45)! }).toEqual({ station: 'segel', action: 'all' });
    expect(g.tick(1.6)).toBeNull();
    expect(g.tick(3)).toBeNull();
    expect(g.up('segel', 3.1)).toBeNull();
    expect(g.stats.repeats).toBeGreaterThan(10);
    expect(g.stats.alls).toBe(1);
    // Umschalt + F = −1 sofort
    expect({ ...g.down('entern', true, false, 4)! }).toEqual({ station: 'entern', action: 'remove' });
    expect(g.holding).toBeNull();
    // langer Druck ohne Takt dazwischen (Bildstocken): beim Loslassen einmal „Alle Mann!“
    g.down('eimer', false, false, 5);
    expect({ ...g.up('eimer', 5.9)! }).toEqual({ station: 'eimer', action: 'all' });
    expect(g.up('eimer', 6)).toBeNull();
    // Fokusverlust vergisst die gehaltene Taste
    g.down('schaden', false, false, 7);
    g.reset();
    expect(g.tick(9)).toBeNull();
    expect(g.up('schaden', 9)).toBeNull();
  });

  it('F-Tasten: preventDefault und stopPropagation vor dem Wiederholungs-Filter (F5 lädt die Seite nie neu)', () => {
    const inp = src('core/input/input.ts');
    const pd = inp.indexOf('FKEY_RE.test(');
    const rep = inp.indexOf('if (e.repeat) return', pd > 0 ? pd - 400 : 0);
    expect(pd).toBeGreaterThan(0);
    expect(rep).toBeGreaterThan(pd);
    const block = inp.slice(pd, rep);
    expect(block).toMatch(/preventDefault\(\)/);
    expect(block).toMatch(/stopPropagation\(\)/);
    expect('F5').toMatch(new RegExp(inp.match(/FKEY_RE = (\/[^\n;]+\/)/)![1].slice(1, -1)));
  });

  it('Maus auf der Leiste: Links +1, Rechts −1 (ohne Kontextmenü), Doppelklick „Alle Mann“', () => {
    const hud = src('ui/hud.ts');
    expect(hud).toMatch(/e\.detail >= 2 \? 'all' : 'add'/);
    const cm = hud.slice(hud.indexOf("'contextmenu'"), hud.indexOf("'contextmenu'") + 400);
    expect(cm).toMatch(/preventDefault\(\)/);
    expect(cm).toMatch(/'remove'/);
  });

  it('Befehlsrad-Voreinstellungen und Startbesetzung „Ausgeglichen“ (Schaluppe 1 + 1 … Leviathan 4 / 2 / 2 / 2)', () => {
    expect(presetPlan('ausgeglichen', SAILOR_SLOTS[0])).toEqual({ feuer: 1, schaden: 0, eimer: 0, segel: 1, entern: 0 });
    expect(presetPlan('ausgeglichen', SAILOR_SLOTS[6])).toEqual({ feuer: 4, schaden: 2, eimer: 2, segel: 2, entern: 0 });
    for (let n = 0; n <= 15; n++) {
      for (const id of ['ausgeglichen', 'gefecht', 'sturm'] as const) expect(planTotal(presetPlan(id, n))).toBe(n);
      expect(planTotal(presetPlan('frei', n))).toBe(0);
    }
    expect(presetPlan('gefecht', 10).feuer).toBeGreaterThan(presetPlan('ausgeglichen', 10).feuer);
    expect(presetPlan('sturm', 3)).toEqual({ feuer: 0, schaden: 1, eimer: 1, segel: 1, entern: 0 });
    // im Spiel: neuer Stand und neues Schiff beginnen mit „Ausgeglichen“
    for (const tier of [0, 6]) {
      const r = starterRoster(7, tier);
      const { h } = host(r, tier);
      const c = new CrewCommand(h);
      c.adopt(r, 7);
      c.refresh();
      expect(c.preset).toBe('ausgeglichen');
      expect(c.plan).toEqual(presetPlan('ausgeglichen', c.crew.sailors.length));
      c.station('entern', 'add');
      expect(c.preset).toBeNull();
      c.shipChanged();
      expect(c.preset).toBe('ausgeglichen');
    }
    // Leiste: [F1 Kanonen · n], Goldmarke des Offiziers, Hinweis mit Prozent
    const r = starterRoster(7, 6);
    const { h } = host(r, 6);
    const c = new CrewCommand(h);
    c.refresh();
    const v = c.stationViews();
    expect(v.map((x) => x.id)).toEqual([...STATIONS]);
    expect(v[0].tip).toMatch(/%/);
    expect(src('ui/hud.ts')).toMatch(/st-off/);
  });

  it('abnehmender Ertrag: √(n / Soll) bis zur Sollstärke; F1 höchstens +35 % Nachladen / +15 % Präzision, F4 +30 % / +15 % / +8 %', () => {
    expect(STATION_OPT.feuer).toEqual([2, 3, 3, 4, 5, 5, 6]);
    expect(STATION_OPT.segel).toEqual([1, 2, 2, 3, 3, 4, 4]);
    expect(stationShare(1, 4)).toBeCloseTo(0.5, 9);
    expect(stationShare(4, 4)).toBe(1);
    expect(stationShare(9, 4)).toBe(1);
    // jeder weitere Mann bringt weniger
    let prev = 0, gain = Infinity;
    for (let n = 1; n <= 6; n++) { const s = stationShare(n, 6); expect(s - prev).toBeLessThan(gain); gain = s - prev; prev = s; }
    const full = stationEffects({ feuer: 99, schaden: 0, eimer: 0, segel: 99, entern: 0 }, 6);
    expect(1 / full.reloadK - 1).toBeCloseTo(STATION_CAP.feuer.reload, 9);
    expect(STATION_CAP.feuer.reload).toBe(0.35);
    expect(1 - full.spreadK).toBeCloseTo(0.15, 9);
    expect(full.sailSetK).toBeCloseTo(1.3, 9);
    expect(full.turnK).toBeCloseTo(1.15, 9);
    expect(full.speedK).toBeCloseTo(1.08, 9);
    const half = stationEffects({ feuer: 1, schaden: 0, eimer: 0, segel: 1, entern: 0 }, 6);
    expect(1 / half.reloadK - 1).toBeLessThan(0.35 * 0.5);
    expect(stationEffects(null, 6).reloadK).toBe(1);
  });
});

describe('5.0a-2 Verschleiß, Sturm-Reffen, Gefechtssperre', () => {
  const W = (o: Partial<SeaWearInput> = {}): SeaWearInput => ({ storm: 0, stormSailK: 1, moored: false, hullShare: 0, sailShare: 0, openLeaks: 0, ...o });

  it('normale Fahrt −0,08 %/min Rumpf, Tuch −0,12 %/min nach gesetzter Fläche; Hafen und gerefft 0', () => {
    const s = createShipSim('t' as never, 1000, 1000, 10);
    s.sinceHit = 999;
    s.sailSet = 1;
    const o = seaWearRates(s, W(), emptyWearOut());
    expect(o.hullLoss).toBeCloseTo(0.08, 9);
    expect(o.sailLoss).toBeCloseTo(0.12, 9);
    s.sailSet = 0.5;
    expect(seaWearRates(s, W(), o).sailLoss).toBeCloseTo(0.06, 9);
    s.sailSet = 0;
    expect(seaWearRates(s, W(), o).sailLoss).toBe(0);
    s.sailSet = 1;
    const m = seaWearRates(s, W({ moored: true }), o);
    expect(m.hullLoss).toBe(0); expect(m.sailLoss).toBe(0);
  });

  it('Sturm: Rumpf ≈ −0,6 %/min, Tuch ≈ −1,2 %/min voll gesetzt; Reffen spart rund 70 %', () => {
    const s = createShipSim('t' as never, 1000, 1000, 10);
    s.sinceHit = 999;
    s.sailSet = 1;
    const full = seaWearRates(s, W({ storm: 1 }), emptyWearOut());
    expect(full.hullLoss).toBeCloseTo(0.6, 9);
    expect(full.sailLoss).toBeCloseTo(1.2, 9);
    s.sailSet = 0;
    const reef = seaWearRates(s, W({ storm: 1 }), emptyWearOut());
    expect(1 - reef.sailLoss / full.sailLoss).toBeCloseTo(0.7, 6);
    expect(SEA_WEAR.reefKeep).toBe(0.3);
    // eine Stunde Orkan mit vollem Tuch kostet deutlich mehr Tuch als gerefft
    const run = (set: number) => {
      const x = createShipSim('t' as never, 1000, 1000, 10);
      x.sinceHit = 999; x.sailSet = set;
      const o = emptyWearOut();
      for (let i = 0; i < 60 * 60; i++) stepSeaWear(x, 1, W({ storm: 1 }), o);
      return x;
    };
    const a = run(1), b = run(0);
    expect(a.sail.hp / a.sail.max).toBeLessThan(0.3 + 0.05);
    expect(b.sail.hp / b.sail.max).toBeGreaterThan(0.75);
    // Verschleiß allein lässt nie sinken
    expect(a.hull).toBeGreaterThanOrEqual(a.maxHull * SEA_WEAR.floor - 1e-6);
  });

  it('Feld-Reparatur nach Besatzung (F2 bis +0,6 %/min nur ohne Lecks, F4 bis +0,8 %/min); jeder Feindtreffer sperrt 15 s', () => {
    const s = createShipSim('t' as never, 1000, 1000, 10);
    s.hull = 500; s.sail.hp = s.sail.max * 0.5; s.sailSet = 0;
    s.sinceHit = 999;
    const o = seaWearRates(s, W({ hullShare: 1, sailShare: 1, moored: true }), emptyWearOut());
    expect(o.hullFix).toBeCloseTo(0.6, 9);
    expect(o.sailFix).toBeCloseTo(0.8, 9);
    expect(seaWearRates(s, W({ hullShare: 0.5, sailShare: 0.25, moored: true }), o).hullFix).toBeCloseTo(0.3, 9);
    expect(seaWearRates(s, W({ hullShare: 1, openLeaks: 2, moored: true }), o).hullFix).toBe(0);
    // Treffer: Sperre (5.0a-3: 10 s statt 15 s), danach wieder
    s.sinceHit = 0;
    const lk = emptyWearOut();
    for (let i = 0; i < 9; i++) { stepSeaWear(s, 1, W({ hullShare: 1, sailShare: 1, moored: true }), lk); expect(lk.locked).toBe(true); expect(lk.hullFix).toBe(0); expect(lk.sailFix).toBe(0); }
    const before = s.hull;
    stepSeaWear(s, 1.01, W({ hullShare: 1, sailShare: 1, moored: true }), lk);
    expect(lk.locked).toBe(false);
    expect(s.hull).toBeGreaterThan(before);
    expect(SEA_WEAR.lockS).toBe(10);
    // Anzeige im HUD (dezent) und Treffer-Uhr im Schiff
    expect(src('ui/hud.ts')).toMatch(/st-lock/);
    expect(src('core/game.ts')).toMatch(/wear\.locked \? this\.world\.ship\.wear\.lockLeft : 0/);
  });
});

describe('5.0a-2 Bewegung und Budget', () => {
  it('gedämpfte Drehung ohne Einrasten (Zeitkonstante und Höchsttempo), Überblenden 0,20 – 0,35 s, ±8 % Tempo', () => {
    let y = 0;
    const steps: number[] = [];
    for (let i = 0; i < 30; i++) { const n = damp(y, Math.PI * 0.9, DECK.yawK, DECK.yawMax, 1 / 60); steps.push(n - y); y = n; }
    for (const d of steps) expect(Math.abs(d)).toBeLessThanOrEqual(DECK.yawMax / 60 + 1e-9);
    expect(y).toBeGreaterThan(0.5);
    expect(y).toBeLessThan(Math.PI * 0.9);
    // über die kurze Seite (−π … π)
    expect(damp(3, -3, 9, 5, 1 / 60)).toBeGreaterThan(3);
    for (const f of DECK.fade) { expect(f).toBeGreaterThanOrEqual(0.2); expect(f).toBeLessThanOrEqual(0.35); }
    expect(DECK.vary).toBeCloseTo(0.08, 9);
    // Geh-Takt aus dem Tempo: exakt (`locoExact`) und je Bild nach der wirklichen Geschwindigkeit
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/c\.locoExact = true/);
    expect(deck).toMatch(/if \(a\.mode === 'walk'\) ch\.setLocoSpeed\(a\.vel\)/);
  });

  it('Kontaktschatten: EIN Instanz-Netz mit vorhandenem Effekt-Material (kein neues Programm), < 0,5 MB', () => {
    const sh = src('crew/crewShadows.ts');
    expect(sh).toMatch(/new InstancedMesh\(/);
    expect(sh).toMatch(/vfxMaterial\('emberSpark', 'ink'/);
    expect(sh).not.toMatch(/ShaderMaterial|onBeforeCompile|new Mesh(Standard|Basic|Physical|Lambert|Phong)Material|new Texture|CanvasTexture/);
    // 16 Instanzen × (Matrix 64 B + Farbe 12 B) + Scheibe
    expect(CREW_SHADOW.cap * (64 + 12) + 4 * (12 + 12 + 8) + 6 * 2).toBeLessThan(0.05 * 1024 * 1024);
    // Eimer-Wasser: geteilte Scheibe + Bilge-Material (Programm der Bilge im Unterdeck)
    expect(src('crew/crewDeck.ts')).toMatch(/bilgeMaterial\(\)/);
  });

  it('keine neuen Morph-Ziele, keine eigenen Shader, keine bezahlten Dienste in den neuen Modulen', () => {
    const mods = ['crew/crewDeck.ts', 'crew/crewContext.ts', 'crew/crewKeys.ts', 'crew/crewStations.ts', 'crew/crewShadows.ts', 'crew/crewSound.ts',
      'crew/shipNavGraph.ts', 'naval/seaWear.ts', 'world/damageControlLive.ts', 'entities/character/rig/characterRig.ts'];
    for (const m of mods) {
      const s = src(m);
      expect(s, m).not.toMatch(/morphAttributes\s*\.\s*\w+\s*=|morphTargetInfluences\s*\[[^\]]*\]\s*=(?!=)|morphTargetDictionary\s*\[[^\]]*\]\s*=(?!=)/);
      // (das Rig nennt „Meshy-Körper“ nur im Kommentar: dort zählen Aufrufe, keine Wörter)
      expect(s, m).not.toMatch(m.endsWith('characterRig.ts') ? /elevenlabs|fetch\(|meshy\w*\(/i : /elevenlabs|meshy|fetch\(/i);
      if (m !== 'entities/character/rig/characterRig.ts' && m !== 'world/damageControlLive.ts') expect(s, m).not.toMatch(/ShaderMaterial|onBeforeCompile|RawShaderMaterial/);
    }
    // Bewegungen der Crew nur über Knochen: Zielführung der Arme (`reach`), Rig-Lehnen (`extraRoll`/`extraPitch`), Blick (`lookAt`)
    const deck = src('crew/crewDeck.ts');
    expect(deck).toMatch(/ch\.reach\(/);
    expect(deck).toMatch(/rigX\.extraRoll =/);
    expect(deck).not.toMatch(/\.morph|morphTarget|morphAttributes/);
    // Klänge rein prozedural
    const snd = src('crew/crewSound.ts');
    for (const f of ['crewSplash', 'crewRope', 'crewRam', 'crewFuse']) expect(snd).toMatch(new RegExp(`export function ${f}\\(`));
    expect(snd).not.toMatch(/\.ogg|\.mp3|decodeAudioData/);
  });
});
