// Phase 4.6H: gemeinsames Talent-Menü für N und K
// (ein Punktetopf, Übernahme der alten Faji-Punkte), begehbare Dächer und Zinnen, Himmelssturz mit Abstand zum Deck.
// 6.0: Die Prüfungen der alten Frisur „Mehrlagig“ und des alten Hutsitzes sind mit deren Bausteinen entfernt (die Figur 4.9.5 trägt eigene Modelle;
// den Sitz der neuen Kopfteile prüft `gear600.test.ts`).
// 4.9.8c-7: die Offiziers-Kombo-Assists sind mit dem Crew-System entfernt (ihre Prüfungen samt `combat/officerAssists.ts` gelöscht).
import { describe, expect, it } from 'vitest';
import { emptyTalents, freePoints, grantBonus, mergeFajiPoints, poolTotal, spentRegular, talentTotal, techRespecCost, techSpentOf } from '../src/core/talentRules';
import { createSave, SAVE_VERSION } from '../src/core/save/types';
import { migrateSave } from '../src/core/save/migrations';
import { ROOF, buildRoofField, placeRoof, roofHeight, roofMinOver, type GeoLike, type Roof } from '../src/world/roofFields';
import { IslandGround, shelfOf, type WalkIsland } from '../src/world/islandGround';
import { SKYFALL_OFFSETS, SKYFALL_SHIP_CLEAR, fleetClearance, hullClearance, skyfallShift, type ShipFootprint } from '../src/combat/skyfallClearance';

describe('4.6H gemeinsames Talent-Menü: ein Punktetopf für Talente und Faji-Techniken, Übernahme alter Faji-Punkte', () => {
  it('Topf = Stufen + Siegel + Bonus; Faji-Techniken zahlen aus demselben Topf', () => {
    const t = emptyTalents();
    expect(t.fajiMerged).toBe(true);
    t.bonus = 5;
    expect(poolTotal(t, 10)).toBe(talentTotal(t, 10) + 5);
    expect(freePoints(t, 10, 3)).toBe(talentTotal(t, 10) + 5 - 3);
    expect(grantBonus(t, 2)).toBe(2);
    expect(t.bonus).toBe(7);
    expect(techSpentOf({ eisenfaust: 2, eisenhaut: 9, unbekannt: 3 })).toBe(2 + 3);
    const c = techRespecCost(t, 30, 4);
    expect(c.gold).toBeGreaterThan(0);
    expect(c.seals).toBe(0);
    expect(techRespecCost(t, 30, 0).gold).toBe(0);
  });

  it('Übernahme: freie und gebundene alte Faji-Punkte werden Bonuspunkte – es geht nichts verloren, nur einmal', () => {
    const t = emptyTalents();
    t.fajiMerged = false;
    const skills = { sp: 3, learned: { eisenfaust: 2, eisenhaut: 1 } };
    const before = talentTotal(t, 20);
    expect(mergeFajiPoints(t, skills)).toBe(6);
    expect(t.bonus).toBe(6);
    expect(skills.sp).toBe(0);
    expect(t.fajiMerged).toBe(true);
    // frei bleibt genau, was vorher frei war: alte Talentpunkte plus die drei freien Faji-Punkte; die Techniken sind bezahlt
    expect(freePoints(t, 20, techSpentOf(skills.learned))).toBe(before + 3);
    expect(mergeFajiPoints(t, skills)).toBe(0);
    skills.sp = 2;
    expect(mergeFajiPoints(t, skills)).toBe(2);
    expect(t.bonus).toBe(8);
  });

  it('Spielstand 23 aus 4.6G lädt ohne Verlust: Talentränge, Faji-Formen, Techniken, Frisur und Hut bleiben; Version bleibt 23', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(23);
    const s = createSave('Alt', 'pirat', '4.6.8') as Record<string, any>;
    expect(s.talents.bonus).toBe(1);
    expect(s.talents.fajiMerged).toBe(true);
    expect(s.skills.sp).toBe(0);
    s.player.level = 30;
    s.player.faji = { equipped: 'feuer', mastery: { feuer: 900 }, aura: 1 };
    s.player.look = { ...s.player.look, hairModel: 'frisur_mehrlagig', hat: 'dreispitz', gender: 'female' };
    s.skills = { learned: { eisenfaust: 2, eisenhaut: 1 }, slots: ['eisenfaust', null, null], sp: 4, awakened: [] };
    // Stand aus 4.6G: noch kein gemeinsamer Topf
    delete s.talents.bonus;
    delete s.talents.fajiMerged;
    s.talents.nodes = { 'feuer.glutstand': 2 };
    const r = migrateSave(JSON.parse(JSON.stringify(s)), '4.6.9');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const d = r.data, t = d.talents!;
    expect(d.version).toBe(SAVE_VERSION);
    expect(t.bonus).toBe(4 + 3);
    expect(t.fajiMerged).toBe(true);
    expect(d.skills.sp).toBe(0);
    expect(d.skills.learned).toEqual({ eisenfaust: 2, eisenhaut: 1 });
    expect(t.nodes['feuer.glutstand']).toBe(2);
    expect(d.player.faji).toMatchObject({ equipped: 'feuer', aura: 1 });
    expect(d.player.look.hairModel).toBe('frisur_mehrlagig');
    expect(d.player.look.hat).toBe('dreispitz');
    expect(freePoints(t, d.player.level, techSpentOf(d.skills.learned))).toBe(talentTotal(t, d.player.level) + 4 - spentRegular(t));
    // Rundlauf: kein zweites Mal gutgeschrieben
    const again = migrateSave(JSON.parse(JSON.stringify(d)), '4.6.9');
    expect(again.ok && again.data.talents!.bonus).toBe(7);
  });

});

// ---------- Dächer, Wehrgänge, Zinnen ----------

/** Dreiecke (je 9 Zahlen) als Punktdaten wie bei three.js */
function geo(tris: number[]): GeoLike {
  return { getAttribute: () => ({ count: tris.length / 3, getX: (i: number) => tris[i * 3], getY: (i: number) => tris[i * 3 + 1], getZ: (i: number) => tris[i * 3 + 2] }), index: null };
}
/** waagrechtes Rechteck (y), zwei Dreiecke */
const flat = (x0: number, x1: number, z0: number, z1: number, y: number) => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
/** Dachschräge von (z0, y0) nach (z1, y1) über x0 … x1 */
const slope = (x0: number, x1: number, z0: number, y0: number, z1: number, y1: number) => [x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z1];
/** senkrechte Wand (keine Grundfläche: zählt nicht) */
const wall = (x0: number, x1: number, z: number, y0: number, y1: number) => [x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z];

describe('4.6H begehbare Dächer, Wehrgänge und Zinnen', () => {
  // Haus 4 × 3 m, Traufe 2,4 m (Überstand), First 3,6 m, Schornstein bis 4,4 m
  const house = buildRoofField([
    { geo: geo([...wall(-2, 2, -1.5, 0, 2.5), ...wall(-2, 2, 1.5, 0, 2.5)]), role: 'stone' },
    { geo: geo([...slope(-2.2, 2.2, -1.8, 2.4, 0, 3.6), ...slope(-2.2, 2.2, 1.8, 2.4, 0, 3.6)]), role: 'roof' },
    { geo: geo(flat(0.8, 1.2, 0.4, 0.8, 4.4)), role: 'stone' },
    { geo: geo(flat(-3, 3, -3, 3, 9)), role: 'cloth' },
  ])!;
  const g0 = 1.0, yaw = 0.5, hx = 10, hz = 20;
  const roof = placeRoof(house, hx, g0, hz, yaw);
  const W = (lx: number, lz: number) => ({ x: hx + lx * roof.c + lz * roof.s, z: hz - lx * roof.s + lz * roof.c });

  it('Dachfeld: oberste Flächen je Zelle, Wände und Tuch zählen nicht; Schrägen glatt, Kanten (Schornstein) kantig', () => {
    expect(house.top).toBeCloseTo(4.4, 5);
    expect(house.low).toBeGreaterThan(2.3);
    const c = W(0, 0);
    // First: glatt gemittelt (bilinear über die Zellen beiderseits), höchstens 10 cm unter der Kante
    expect(Math.abs(roofHeight(roof, c.x, c.z) - (g0 + 3.6))).toBeLessThan(0.1);
    const e = W(0, -1.6);
    expect(roofHeight(roof, e.x, e.z)).toBeCloseTo(g0 + 2.4 + 1.2 * (0.2 / 1.8), 1);
    const ch = W(1.0, 0.6);
    expect(roofHeight(roof, ch.x, ch.z)).toBeCloseTo(g0 + 4.4, 5);
    const out = W(3, 0);
    expect(roofHeight(roof, out.x, out.z)).toBeNaN();
    expect(roof.eave).toBeCloseTo(g0 + house.low, 9);
  });

  const island = (): { g: IslandGround; isl: WalkIsland } => {
    const g = new IslandGround();
    const isl: WalkIsland = { x: 0, z: 0, r: 200, beachY: g0, hillY: g0, coast: [], hills: [], shelf: shelfOf(200), blockers: [] };
    g.add(isl);
    return { g, isl };
  };

  it('Boden mit Höhenhinweis: auf dem Dach das Dach, darunter der Boden; ohne Hinweis (Gegner, Kamera) immer der Boden', () => {
    const { g, isl } = island();
    const ground = g.height(hx, hz);
    isl.roofs = [{ ...roof, y: ground, eave: ground + house.low }];
    const r: Roof = isl.roofs[0];
    const top = roofHeight(r, hx, hz);
    expect(g.height(hx, hz)).toBe(ground);
    expect(g.height(hx, hz, top + 0.05)).toBeCloseTo(top, 6);
    expect(g.height(hx, hz, top - 0.4)).toBeCloseTo(top, 6);
    expect(g.height(hx, hz, ground + 0.05)).toBe(ground);
    // Kante höher als eine Stufe über den Füßen: zählt nicht (Figur steht darunter / prallt ab)
    expect(g.height(hx, hz, top - ROOF.step - 0.2)).toBe(ground);
  });

  it('Wände sperren unten, über der Traufe läuft man frei; Schornstein und höhere Dachteile sind oben die Wand', () => {
    const { g, isl } = island();
    const ground = g.height(hx, hz);
    const r: Roof = { ...roof, y: ground, eave: ground + house.low };
    isl.roofs = [r];
    const top = roofMinOver(r, hx, hz, 2, 1.5, yaw);
    expect(top).toBeGreaterThan(ground + 2.3);
    isl.blockers.push({ x: hx, z: hz, r: Math.hypot(2, 1.5), hw: 2, hd: 1.5, yaw, top });
    // vom Boden gegen die Wand: herausgeschoben
    const inWall = W(0, -1.2);
    const c = g.constrain(inWall.x, inWall.z, 0.35, ground);
    const lz = (c.x - hx) * roof.s + (c.z - hz) * roof.c;
    expect(lz).toBeLessThanOrEqual(-1.5 - 0.35 + 1e-3);
    // auf Traufhöhe über der Wand: frei (die Wand liegt unter den Füßen)
    const eaveP = W(0, -1.4), yE = roofHeight(r, eaveP.x, eaveP.z);
    const c2 = g.constrain(eaveP.x, eaveP.z, 0.35, yE);
    expect(Math.hypot(c2.x - eaveP.x, c2.z - eaveP.z)).toBeLessThan(1e-6);
    // auf dem Dach in den Schornstein: zurück auf begehbares Dach (Kante höchstens eine Stufe über den Füßen)
    const nearCh = W(1.0, 0.25), yR = roofHeight(r, nearCh.x, nearCh.z), into = W(1.0, 0.6);
    const c3 = g.constrain(into.x, into.z, 0.3, yR);
    expect(roofHeight(r, c3.x, c3.z)).toBeLessThanOrEqual(yR + ROOF.step + 1e-6);
    expect(Math.hypot(c3.x - into.x, c3.z - into.z)).toBeGreaterThan(0.05);
  });

  it('Zinnenmauer: Wehrgang begehbar, Zinnen sind Wände, Scharten eine Stufe; vom Boden aus bleibt die Mauer zu', () => {
    const merlons: number[] = [];
    for (const x0 of [-2.5, -0.5, 1.5]) merlons.push(...flat(x0, x0 + 1, 0.8, 1.2, 6.6));
    const crenels: number[] = [];
    for (const x0 of [-3, -1.5, 0.5, 2.5]) crenels.push(...flat(x0, x0 + 0.5, 0.8, 1.2, 5.9));
    const f = buildRoofField([{ geo: geo([...flat(-3, 3, -0.8, 0.8, 5.5), ...flat(-3, 3, -1.2, -0.8, 5.9)]), role: 'stone' }, { geo: geo([...merlons, ...crenels]), role: 'stone' }])!;
    const { g, isl } = island();
    const ground = g.height(-40, 30);
    const r = placeRoof(f, -40, ground, 30, 0);
    isl.roofs = [r];
    isl.blockers.push({ x: -40, z: 30, r: Math.hypot(3, 1.2), hw: 3, hd: 1.2, yaw: 0, top: roofMinOver(r, -40, 30, 3, 1.2, 0) });
    const walk = ground + 5.5;
    // Wehrgang: Stehen und Laufen in Längsrichtung (gleiche Höhe)
    for (const x of [-2.6, -1, 0, 1.2, 2.6]) expect(g.height(-40 + x, 30, walk), `x ${x}`).toBeCloseTo(walk, 6);
    // Zinne: wirkt als Wand – ein Schritt vom Wehrgang hinein endet wieder auf dem Wehrgang
    const c = g.constrain(-40, 30.88, 0.3, walk);
    expect(roofHeight(r, c.x, c.z)).toBeLessThanOrEqual(walk + ROOF.step + 1e-6);
    expect(c.z).toBeLessThan(30.8 + 1e-6);
    // Scharte (0,4 m höher): eine Stufe, betretbar
    expect(g.height(-40 + 0.75, 31.0, walk)).toBeCloseTo(ground + 5.9, 6);
    // vom Boden aus: die Mauer sperrt
    const c2 = g.constrain(-40, 30.5, 0.35, ground);
    expect(Math.abs(c2.z - 30)).toBeGreaterThanOrEqual(1.2 + 0.35 - 1e-3);
  });
});

// ---------- Himmelssturz ----------

describe('4.6H Himmelssturz: Einschläge mindestens 36 m vom eigenen Rumpf (4.93A: der Koloss reißt einen 34-m-Krater)', () => {
  const flag: ShipFootprint = { x: 0, z: 0, heading: 0.3, L: 40, W: 11 };
  const escort: ShipFootprint = { x: 30, z: -10, heading: 0.3, L: 24, W: 7 };

  it('an Deck in jede Blickrichtung: alle drei Einschlagpunkte (nächster und fernster Vorhut-Meteorit, Koloss) ≥ 36 m vom Rumpf jedes eigenen Schiffs, Verschiebung minimal', () => {
    expect(SKYFALL_SHIP_CLEAR).toBe(36);
    expect(SKYFALL_OFFSETS).toEqual([6, 20, 36]);
    for (let k = 0; k < 32; k++) {
      const yaw = (k / 32) * Math.PI * 2;
      for (const [px, pz] of [[0, 0], [4, 12], [-2, -15]]) {
        const ships = [flag, escort];
        const s = skyfallShift(px, pz, yaw, ships);
        const clear = (sh: number) => Math.min(...SKYFALL_OFFSETS.map((o) => fleetClearance(px + Math.sin(yaw) * (o + sh), pz + Math.cos(yaw) * (o + sh), ships)));
        expect(clear(s), `yaw ${yaw.toFixed(2)} (${px}, ${pz})`).toBeGreaterThanOrEqual(SKYFALL_SHIP_CLEAR - 1e-3);
        if (s > 0.01) expect(clear(s - 0.05)).toBeLessThan(SKYFALL_SHIP_CLEAR);
      }
    }
  });

  it('an Land oder auf freier See: keine Verschiebung; Abstand zum Rumpf als Rechteck', () => {
    expect(skyfallShift(0, 0, 0, [])).toBe(0);
    expect(skyfallShift(300, 300, 0, [flag])).toBe(0);
    expect(hullClearance(0, 0, flag)).toBe(0);
    const side = { x: Math.cos(0.3) * (5.5 + 10), z: -Math.sin(0.3) * (5.5 + 10) };
    expect(hullClearance(side.x, side.z, flag)).toBeCloseTo(10, 6);
  });
});
