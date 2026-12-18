// 4.9.8c-6: Sitz der sieben Endgame-Galionsfiguren auf allen sieben Gold-Master-Klassen (7 × 7) und Plätze der Effekt-Träger (7 × 3).
// Die Sitze rechnet tools/ships/figurehead_seats.mjs gegen das Blender-Modell und die echten Figuren-Netze (Dreiecks-Schnitte, siehe
// qa_tmp/498c6_endgame_cosmetics/fig_audit.mjs), die Träger tools/ships/cosmetic_mounts.mjs; hier wird das Ergebnis festgehalten.
import { describe, expect, it } from 'vitest';
import seats from '../src/data/gm/figurehead_seats.json';
import mounts from '../src/data/gm/cosmetic_mounts.json';
import { FIG_PITCH, FIG_SEAT, FIG_TARGET_LEN, seatPoint } from '../src/entities/ship/figureheadSeat';
import { type Material, MeshBasicMaterial, type Mesh } from 'three';
import { FIGUREHEAD_IDS } from '../src/data/shipCosmetics';
import { SHIP_CLASSES } from '../src/data/ships';
import { buildFigConsole, CARRIER_KIND, gmCoreNeeds, lookCosmetics, planBytes, planCosmetics, type CosmeticBudget, type ConsoleKit } from '../src/entities/ship/cosmeticFit';
import { BASE_PROP_IDS, PROP_BYTES, propBytesOf } from '../src/entities/ship/shipProps';
import { CARRIER_PROP_IDS, figPropId, palacePropsOf } from '../src/data/shipCosmetics';

const CLASSES = ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'];
type Row = {
  y: number; z: number; tilt: number; scale: number; sprit: number; low: number; hull: number; fill: number; len: number; target: number;
  con: [number, number][]; pl: [number, number, number, number, number];
};
const KIT: ConsoleKit = { wood: new MeshBasicMaterial() as Material, gold: new MeshBasicMaterial() as Material, tints: new Float32Array(18).fill(0.5), gilded: true };
const S = seats as unknown as Record<string, Record<string, Row>>;
const M = mounts as unknown as Record<string, Record<string, { p: number[]; yaw: number; s: number } | { z: number; y: number } | null>>;
const MB = 1024 * 1024;

describe('Galionsfiguren 7 × 7 (4.9.8c-6b: tiefer, größer, stolz geneigt)', () => {
  it('jede Figur sitzt an jeder Klasse ≥ 15 cm unter dem Bugspriet, ≥ 3 cm vor Knie, Anker und Bordwand, über dem Wasser', () => {
    for (const id of CLASSES) {
      const c = SHIP_CLASSES.find((k) => k.id === id)!;
      for (const f of FIGUREHEAD_IDS) {
        const r = S[id]?.[f];
        expect(r, `${id}/${f}`).toBeTruthy();
        expect(r.sprit, `${id}/${f} Bugspriet`).toBeGreaterThanOrEqual(FIG_SEAT.spritClear - 1e-3);
        expect(r.hull, `${id}/${f} Bug`).toBeGreaterThanOrEqual(FIG_SEAT.hullClear - 1e-3);
        expect(r.low, `${id}/${f} Wasser`).toBeGreaterThanOrEqual(Math.max(FIG_SEAT.lowMin, FIG_SEAT.lowK * c.L) - 1e-3);
      }
    }
  });

  it('jede Figur füllt 60 – 75 % der freien Höhe zwischen Wasserlinie und Bugspriet und bleibt unter der Ziel-Länge der Klasse', () => {
    for (const id of CLASSES) for (const f of FIGUREHEAD_IDS) {
      const r = S[id][f];
      expect(r.fill, `${id}/${f} Füllung`).toBeGreaterThanOrEqual(FIG_SEAT.fillMin);
      expect(r.fill, `${id}/${f} Füllung`).toBeLessThanOrEqual(FIG_SEAT.fillMax + 1e-3);
      expect(r.target).toBe(FIG_TARGET_LEN[id]);
      expect(r.len, `${id}/${f} Länge`).toBeLessThanOrEqual(r.target * (1 + FIG_SEAT.lenOver) + 1e-3);
    }
  });

  it('größere Klassen tragen größere Figuren (mindestens 1,8× von der Schaluppe zum Leviathan)', () => {
    for (const f of FIGUREHEAD_IDS) {
      expect(S.leviathan[f].scale / S.schaluppe[f].scale, f).toBeGreaterThanOrEqual(1.8);
      expect(S.fregatte[f].scale, f).toBeGreaterThan(S.schaluppe[f].scale);
    }
  });

  it('Neigung je Figur im Fenster: liegende Figuren heben die Nase, die Walküre lehnt sich nach vorn – keine taucht ab', () => {
    for (const id of CLASSES) for (const f of FIGUREHEAD_IDS) {
      const r = S[id][f], P = FIG_PITCH[f];
      expect(P, f).toBeTruthy();
      expect(r.tilt, `${id}/${f}`).toBeGreaterThanOrEqual(P.min - 1e-6);
      expect(r.tilt, `${id}/${f}`).toBeLessThanOrEqual(P.max + 1e-6);
      if (f !== 'iron_valkyrie') expect(r.tilt, `${id}/${f} Nase hoch`).toBeLessThan(0);
      // die alte Lage (Platte bündig am 45°-Knie) kippte bis 52° nach vorn
      expect(r.tilt, `${id}/${f}`).toBeLessThan(0.4);
    }
  });

  it('die Galions-Schegg trägt die Platte: Zeilen von unten nach oben, hinten im Knie, vorn nie vor der Platte', () => {
    for (const id of CLASSES) for (const f of FIGUREHEAD_IDS) {
      const r = S[id][f];
      expect(r.con.length, `${id}/${f}`).toBeGreaterThanOrEqual(3);
      expect(r.pl).toHaveLength(5);
      for (let i = 1; i < r.con.length; i++) expect(r.con[i][0]).toBeGreaterThan(r.con[i - 1][0]);
      expect(r.con[r.con.length - 1][0]).toBeCloseTo(r.pl[2], 1);
      for (const [, zb] of r.con) expect(zb).toBeLessThan(Math.max(r.pl[1], r.pl[3]));
      const g = buildFigConsole(r, KIT);
      expect(g, `${id}/${f}`).toBeTruthy();
      for (const m of g!.children as Mesh[]) {
        const geo = m.geometry;
        expect(geo.getAttribute('color').itemSize).toBe(3);
        expect(geo.getAttribute('uv')).toBeTruthy();
        expect(geo.getAttribute('normal')).toBeTruthy();
        expect([KIT.wood, KIT.gold]).toContain(m.material);
        geo.computeBoundingBox();
        expect(geo.boundingBox!.max.z, `${id}/${f} vor der Platte`).toBeLessThanOrEqual(Math.max(r.pl[1], r.pl[3]) + 1e-3);
        expect(geo.boundingBox!.max.y).toBeLessThanOrEqual(r.pl[2] + 1e-3);
        expect(geo.boundingBox!.min.y).toBeGreaterThanOrEqual(0);
        geo.dispose();
      }
    }
  });

  it('die Platzierung im Spiel (Drehung um x) ist dieselbe Rechnung wie der Sitz', () => {
    const r = S.fregatte.storm_lion;
    const p = seatPoint(r, [0, 1, 1]);
    const c = Math.cos(r.tilt), s = Math.sin(r.tilt);
    expect(p[1]).toBeCloseTo(r.y + (c - s) * r.scale, 6);
    expect(p[2]).toBeCloseTo(r.z + (s + c) * r.scale, 6);
  });
});

describe('Effekt-Träger 7 × 3 und Kronleuchter-Haken (4.9.8c-6)', () => {
  it('jede Klasse hat Bug-Becken, Prunk-Becken und Trophäenhalter auf ihrem Deck', () => {
    for (const id of CLASSES) {
      const c = SHIP_CLASSES.find((k) => k.id === id)!;
      for (const k of Object.values(CARRIER_KIND)) {
        const m = M[id]?.[k] as { p: number[]; yaw: number; s: number } | undefined;
        expect(m, `${id}/${k}`).toBeTruthy();
        expect(Math.abs(m!.p[2])).toBeLessThan(c.L / 2);
        expect(m!.s).toBeGreaterThan(0.6);
        expect(m!.s).toBeLessThan(1.45);
      }
      const bow = M[id].bow as { p: number[] }, stern = M[id].stern as { p: number[] };
      expect(bow.p[2]).toBeGreaterThan(0);
      expect(stern.p[2]).toBeLessThan(0);
      const ceil = M[id].ceiling as { z: number; y: number } | null;
      expect(ceil, `${id} Decke`).toBeTruthy();
    }
  });
});

describe('Speicherplan der Kosmetik (Single-Active-Cosmetic-Budget)', () => {
  const HI = { tier: 'high' as const }, UL = { tier: 'ultra' as const };
  const sum = (ids: readonly string[], ultra: boolean) => ids.reduce((a, id) => a + propBytesOf(id, ultra), 0);
  /** fester Anteil so, dass nach Grundausstattung und Kern genau `free` Bytes bleiben */
  const room = (cap: number, core: string[], ultra: boolean, free: number): CosmeticBudget => ({ cap, classBytes: cap - free - sum([...new Set([...BASE_PROP_IDS, ...core])], ultra), trimBytes: 0 });

  it('jedes Prop und jede Figur hat gemessene Bytes; flache Normal-Maps nur an Props, nie an Galionsfiguren', () => {
    for (const fig of FIGUREHEAD_IDS) for (const gold of [false, true]) {
      const e = PROP_BYTES[figPropId(fig, gold)];
      expect(e, fig).toBeTruthy();
      expect(e.flat).toBe(false);
      expect(e.high).toBeGreaterThan(5 * MB);
      expect(e.ultra).toBeGreaterThan(e.high);
    }
    for (const id of [...BASE_PROP_IDS, ...CARRIER_PROP_IDS, ...palacePropsOf('leviathan'), 'cannon_t5_royal_gold', 'prop_stern_gold_crest_t5', 'prop_captain_bookshelf']) {
      expect(PROP_BYTES[id], id).toBeTruthy();
      expect(PROP_BYTES[id].ultra).toBeGreaterThan(PROP_BYTES[id].high);
      if (PROP_BYTES[id].flat) expect(PROP_BYTES[id].tilt).toBeLessThanOrEqual(5.5);
    }
  });

  it('ohne Kosmetik wird nichts angefordert; ein Effekt braucht alle drei Träger; Palast nur am eigenen Schiff', () => {
    const core = gmCoreNeeds('linienschiff', { hullTier: 5, cannonTier: 5 });
    expect(core).toContain('cannon_t5_royal_gold');
    expect(core).toContain('prop_stern_gold_crest_t5');
    const b = room(120 * MB, core, false, 40 * MB);
    const none = planCosmetics('linienschiff', {}, false, core, HI, b);
    expect(none.figProp).toBeNull();
    expect(none.carriers.length + none.palace.length).toBe(0);
    const full = planCosmetics('linienschiff', { fig: 'crowned_reaper', figGold: true, fx: 'hellfire' }, true, core, HI, b);
    expect(full.figProp).toBe('figurehead_crowned_reaper_gold');
    expect(full.carriers).toHaveLength(3);
    expect(full.palace).toHaveLength(5);
    expect(planBytes(core, full, false, b)).toBeLessThanOrEqual(120 * MB);
    const foe = planCosmetics('linienschiff', { fig: 'crowned_reaper', fx: 'hellfire' }, false, core, HI, b);
    expect(foe.palace).toHaveLength(0);
  });

  it('Vorrang Figur > Träger > Palast, Gruppen ganz oder gar nicht, unter Ultra zuerst die kleinere Fassung, nie über den Deckel', () => {
    const fig = 'figurehead_leviathan_skull', pal = palacePropsOf('leviathan');
    const look = { fig: 'leviathan_skull', fx: 'ghostfire' } as const;
    // Hoch: Platz für Figur + Träger, nicht für den ganzen Palast
    const b1 = room(120 * MB, [], false, propBytesOf(fig, false) + sum(CARRIER_PROP_IDS, false) + sum(pal, false) - 1);
    const p = planCosmetics('leviathan', look, true, [], HI, b1);
    expect(p.figProp).toBe(fig);
    expect(p.carriers).toHaveLength(3);
    expect(p.palace).toHaveLength(0);
    expect(p.dropped).toEqual([...pal]);
    expect(planBytes([], p, false, b1)).toBeLessThanOrEqual(120 * MB);
    // Ultra: Figur in voller Fassung, Träger nur noch in der kleineren
    const b2 = room(350 * MB, [], true, propBytesOf(fig, true) + sum(CARRIER_PROP_IDS, false));
    const u = planCosmetics('leviathan', look, false, [], UL, b2);
    expect(u.figProp).toBe(fig);
    expect(u.forceHigh).toEqual([...CARRIER_PROP_IDS]);
    expect(planBytes([], u, true, b2)).toBeLessThanOrEqual(350 * MB);
    // kein Platz für drei Träger: keiner (nie ein Effekt mit fehlenden Trägern)
    const b3 = room(350 * MB, [], true, propBytesOf(fig, true) + sum(CARRIER_PROP_IDS, false) - 1);
    const z = planCosmetics('leviathan', look, false, [], UL, b3);
    expect(z.carriers).toHaveLength(0);
    expect(z.dropped).toHaveLength(3);
  });

  it('der Plan hängt nur von Klasse, Aussehen und Stufe ab (nicht davon, was gerade geladen ist)', () => {
    const core = gmCoreNeeds('galeone', { hullTier: 5, cannonTier: 5 });
    const b = room(120 * MB, core, false, 25 * MB);
    const a = planCosmetics('galeone', { fig: 'ghost_siren', fx: 'ghostfire' }, true, core, HI, b);
    const c = planCosmetics('galeone', { fig: 'ghost_siren', fx: 'ghostfire' }, true, core, { tier: 'high' }, b);
    expect(c).toEqual(a);
  });

  it('unbekannte oder fremde Werte im Aussehen rüsten nichts aus', () => {
    expect(lookCosmetics({ fig: 'drache', fx: 'regenbogen' })).toEqual({ fig: null, gold: false, fx: null });
    expect(lookCosmetics({ figGold: true })).toEqual({ fig: null, gold: false, fx: null });
  });
});
