// Patch 5.0a-3 · Feste Crew-Lebenspunkte, keine Zufallsverluste im Fernkampf, Heilen/Verlängern teurer als Anheuern, 10-s-Gefechtssperre
// (Treffer UND eigener Schuss), Kaper-Übersicht „Schiff geentert!“ mit Heil-Knöpfen und Summen, Crew-Leiste rechts/links in den Einstellungen,
// Budget-Regeln (keine neuen Shader, keine bezahlten Dienste in den neuen Modulen).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREW_ECON, CREW_HP } from '../src/crew/crewData';
import { CrewCommand, type CrewHost } from '../src/crew/crewCommand';
import {
  hireCost, newSailor, officerBadge, officerMaxHp, renewCost, renewSailor, sailorBadge, sailorHealCost, sailorMaxHp, starterRoster,
} from '../src/crew/crewRules';
import { adminBoardScene } from '../src/crew/crewAdmin';
import { BOARD_PRIZE, emptyBoardReport, rollBoardPrize, splitGoods } from '../src/crew/boardPrize';
import { boardingHtml } from '../src/ui/boardingScreen';
import type { CrewRoster } from '../src/crew/crewTypes';
import { createShipSim } from '../src/naval/shipSim';
import { SEA_WEAR, emptyWearOut, stepSeaWear, type SeaWearInput } from '../src/naval/seaWear';
import { sanitizeSettings } from '../src/core/settings';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

function host(r: CrewRoster, tier = 6, extra: Partial<CrewHost> = {}) {
  const ship = { hull: 1000, maxHull: 1000, alive: true, sinking: 0, crewReloadK: 1, crewSpeedK: 1, crewUpwind: 0, stormSailK: 1, moraleK: 1 };
  let gold = 100000;
  const h: CrewHost = {
    roster: () => r, tier: () => tier, playersAboard: () => 1, troopPrice: () => 0, priceK: () => 1, gold: () => gold,
    spendGold: (n) => { if (gold < n) return false; gold -= n; return true; }, now: () => 100, dormant: () => false, ship: () => ship,
    toast: () => {}, ...extra,
  };
  return { h, ship, setGold: (g: number) => { gold = g; } };
}

describe('5.0a-3 feste Lebenspunkte', () => {
  it('Matrose 100 HP, Veteran 130 HP (erste Verlängerung +30 HP), Offiziere höher nach Seltenheit, Stufe und Sternen', () => {
    const r = starterRoster(3, 6);
    const s = newSailor(r);
    expect(s.hp).toBe(CREW_HP.sailor);
    expect(sailorMaxHp(s)).toBe(100);
    renewSailor(s);
    expect(sailorMaxHp(s)).toBe(130);
    expect(s.hp).toBe(130);
    renewSailor(s);
    expect(sailorMaxHp(s)).toBe(130);
    for (const o of r.officers) {
      expect(o.hp).toBe(officerMaxHp(o));
      expect(officerMaxHp(o)).toBeGreaterThan(CREW_HP.veteran);
    }
    const o = r.officers[0];
    const base = officerMaxHp(o);
    o.level += 5;
    expect(officerMaxHp(o)).toBe(base + 5 * CREW_HP.officerPerLevel);
    o.stars += 1;
    expect(officerMaxHp(o)).toBe(base + 5 * CREW_HP.officerPerLevel + CREW_HP.officerPerStar);
    const rk = Object.values(CREW_HP.officer);
    for (let i = 1; i < rk.length; i++) expect(rk[i]).toBeGreaterThan(rk[i - 1]);
  });

  it('Fernkampf: 60 s Breitseiten-Beschuss bis 10 % Rumpf kosten keinen Matrosen einen einzigen HP', () => {
    const r = starterRoster(7, 6);
    const { h, ship } = host(r);
    const c = new CrewCommand(h);
    const hp0 = r.sailors.map((s) => s.hp), off0 = r.officers.map((o) => o.hp);
    for (let i = 0; i < 3600; i++) { ship.hull = Math.max(100, 1000 - i * 0.25); c.update(1 / 60); }
    expect(r.sailors.map((s) => s.hp)).toEqual(hp0);
    expect(r.officers.map((o) => o.hp)).toEqual(off0);
    expect(r.sailors.every((s) => s.state !== 'gefallen')).toBe(true);
    // die alte Zufalls-Verlustrechnung über den Rumpf ist entfernt
    const cmd = src('crew/crewCommand.ts');
    expect(cmd).not.toMatch(/watchHull|lossAcc|WOUND_STEP/);
  });

  it('Entern: echte HP-Treffer, Matrosen fallen endgültig bei 0 HP, Offiziere nur „Schwer verwundet“ (nie tot)', () => {
    const r = starterRoster(9, 6);
    const { h } = host(r);
    const c = new CrewCommand(h);
    c.boardBegin();
    for (let i = 0; i < 2400; i++) c.boardTick(0.5, 14, 30);
    const L = c.boardEnd();
    expect(L.hits).toBeGreaterThan(10);
    expect(L.dmg).toBeGreaterThan(L.hits * 10);
    const dead = r.sailors.filter((s) => s.state === 'gefallen');
    expect(dead.length).toBeGreaterThan(0);
    for (const s of dead) expect(s.hp).toBe(0);
    for (const s of r.sailors.filter((x) => x.state !== 'gefallen')) expect(s.hp).toBeGreaterThan(0);
    expect(L.fallen.length).toBe(dead.length);
    for (const o of r.officers) {
      expect(['fit', 'verwundet', 'schwer']).toContain(officerBadge(o, 100));
      expect(r.officers).toContain(o);
    }
    // gefallene Matrosen kommen nicht von selbst zurück
    c.update(600);
    for (const s of dead) { expect(s.state).toBe('gefallen'); expect(sailorBadge(s)).toBe('gefallen'); }
  });
});

describe('5.0a-3 Preise: Heilen und Verlängern teurer als Anheuern, Truppenpreis wirkt auf alles', () => {
  it('Heilen 135 – 155 % des Handgelds (+ Verband), Verlängern 125 – 140 %', () => {
    for (const k of [0.6, 1, 1.35]) {
      const hire = hireCost(k);
      for (const m of [0.01, 0.3, 0.7, 1]) {
        const heal = sailorHealCost(k, m);
        expect(heal).toBeGreaterThan(hire);
        expect(heal / hire).toBeGreaterThanOrEqual(1.34);
        expect(heal / hire).toBeLessThanOrEqual(1.56);
      }
      const renew = renewCost(k);
      expect(renew).toBeGreaterThan(hire);
      expect(renew / hire).toBeGreaterThanOrEqual(1.25);
      expect(renew / hire).toBeLessThanOrEqual(1.4);
    }
    expect(CREW_ECON.healK[0]).toBeGreaterThanOrEqual(1.35);
    expect(CREW_ECON.healK[1]).toBeLessThanOrEqual(1.55);
  });

  it('Talent „Truppenpreis“ senkt Anheuern, Heilen und Verlängern gleich', () => {
    const r = starterRoster(3, 6);
    const full = new CrewCommand(host(r).h).costs();
    const cheap = new CrewCommand(host(r, 6, { troopPrice: () => 0.2 }).h).costs();
    expect(cheap.hire).toBeLessThan(full.hire);
    expect(cheap.renewOne).toBeLessThan(full.renewOne);
    r.sailors[0].hp = 40;
    expect(new CrewCommand(host(r, 6, { troopPrice: () => 0.2 }).h).costs().healSailor(r.sailors[0].uid)).toBeLessThan(full.healSailor(r.sailors[0].uid) || sailorHealCost(1, 0.6));
    expect(cheap.silver1).toBeLessThan(full.silver1);
  });

  it('Heilen verbraucht Medizinbedarf; ohne Verband und Rum bleibt der Knopf gesperrt', () => {
    const r = starterRoster(3, 6);
    const { h } = host(r);
    const c = new CrewCommand(h);
    r.sailors[0].hp = 30;
    r.bandages = 0; r.rum = 0;
    expect(c.healQuote('sailors').ok).toBe(false);
    expect(typeof c.healSailorOne(r.sailors[0].uid)).toBe('string');
    r.bandages = 1;
    expect(c.healSailorOne(r.sailors[0].uid)).toBe(true);
    expect(r.sailors[0].hp).toBe(sailorMaxHp(r.sailors[0]));
    expect(r.bandages).toBe(0);
  });
});

describe('5.0a-3 Gefechtssperre der Feld-Reparatur: 10 s, neu bei Treffer UND eigenem Schuss', () => {
  const W = (o: Partial<SeaWearInput> = {}): SeaWearInput => ({ storm: 0, stormSailK: 1, moored: true, hullShare: 1, sailShare: 1, openLeaks: 0, ...o });
  it('Sperre 10 s; ein eigener Schuss oder ein Treffer stellt die Uhr zurück', () => {
    expect(SEA_WEAR.lockS).toBe(10);
    const s = createShipSim('t' as never, 900, 1000, 10);
    s.sinceHit = 999; s.sinceAct = 999;
    const o = emptyWearOut();
    stepSeaWear(s, 0.1, W(), o);
    expect(o.locked).toBe(false);
    // eigener Schuss
    s.sinceAct = 0;
    for (let i = 0; i < 9; i++) { stepSeaWear(s, 1, W(), o); expect(o.locked).toBe(true); }
    s.sinceAct = 0;
    for (let i = 0; i < 9; i++) { stepSeaWear(s, 1, W(), o); expect(o.locked).toBe(true); }
    stepSeaWear(s, 1.05, W(), o);
    expect(o.locked).toBe(false);
    // feindlicher Treffer
    s.sinceHit = 0;
    stepSeaWear(s, 4, W(), o);
    expect(o.locked).toBe(true);
    expect(o.lockLeft).toBeCloseTo(6, 5);
    stepSeaWear(s, 6.05, W(), o);
    expect(o.locked).toBe(false);
  });
  it('jede eigene Angriffsquelle meldet sich (Breitseite, Bugschuss, Drehbassen, Rammen, Formen, Geist-Faji außer Heilung, Ultimate)', () => {
    const nav = src('naval/naval.ts');
    expect((nav.match(/noteAttack\(\)/g) ?? []).length).toBeGreaterThanOrEqual(4);
    const sea = src('world/seaWorld.ts');
    expect(sea).toMatch(/if \(g\.effect !== 'heal'\) s\.noteAttack\(\)/);
    expect((sea.match(/noteAttack\(\)/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(src('entities/ship/ship.ts')).toMatch(/noteAttack\(\) \{ this\.sim\.sinceAct = 0; \}/);
  });
});

describe('5.0a-3 Kaper-Übersicht „Schiff geentert!“', () => {
  function scene() {
    const r = starterRoster(8, 6);
    const { h, setGold } = host(r);
    const c = new CrewCommand(h);
    const sc = adminBoardScene(r, 6, 100);
    const rep = emptyBoardReport('Prüf-Brigg');
    rep.gold = 500; rep.planks = 6; rep.planksLost = 2; rep.bandages = 2; rep.rum = 1; rep.letters = 1; rep.lostUnits = 3;
    splitGoods([{ good: 'schiesspulver', name: 'Schießpulver', units: 4 }, { good: 'gewuerze', name: 'Gewürze', units: 6 }], rep);
    Object.assign(rep.before, sc.before);
    rep.fallen.push(...sc.fallen); rep.downed.push(...sc.downed);
    return { r, c, rep, setGold };
  }
  const html = (x: ReturnType<typeof scene>, gold = 100000) => boardingHtml({ cmd: x.c, report: x.rep, gold, t: 100, posts: 6, msg: '' });

  it('Beute, Frachtraum-Hinweis, Offiziere und Matrosen mit Abzeichen und HP-Balken', () => {
    const x = scene();
    const out = html(x);
    expect(out).toMatch(/Schiff geentert!/);
    for (const t of ['Gold', 'Planken in die Kiste', 'Schießpulver', 'Gewürze', 'Rum', 'Kaperbrief', 'Frachtraum voll']) expect(out).toContain(t);
    expect(x.rep.ammo.map((a) => a.name)).toEqual(['Schießpulver']);
    expect(x.rep.goods.map((a) => a.name)).toEqual(['Gewürze']);
    for (const b of ['Verwundet', 'Schwer verwundet', 'Angeschlagen', 'Gefallen', 'Fit']) expect(out).toContain(`>${b}</span>`);
    expect((out.match(/class="bd-hp /g) ?? []).length).toBe(x.r.officers.length + x.r.sailors.length);
    expect(out).toMatch(/<em>−\d+<\/em>/);
  });

  it('Heilen-Knopf je Verletztem mit genauem Preis; Gruppen-Summen = Summe der Einzelpreise; „Alle heilen“ gesperrt, wenn alle voll sind', () => {
    const x = scene();
    const out = html(x);
    const k = x.c.costs(), t = 100;
    const hurtO = x.r.officers.filter((o) => officerBadge(o, t) !== 'fit');
    const hurtS = x.r.sailors.filter((s) => sailorBadge(s) === 'angeschlagen');
    expect(hurtO.length).toBeGreaterThanOrEqual(2);
    expect(hurtS.length).toBeGreaterThanOrEqual(5);
    expect((out.match(/data-a="healO"/g) ?? []).length).toBe(hurtO.length);
    expect((out.match(/data-a="healS"/g) ?? []).length).toBe(hurtS.length);
    let sumO = 0, sumS = 0;
    for (const o of hurtO) { const p = k.healOfficer(o.uid); sumO += p; expect(out).toContain(`data-id="${o.uid}"`); expect(out).toMatch(new RegExp(`Heilen · ${p.toLocaleString('de-DE').replace('.', '\\.')}`)); }
    for (const s of hurtS) { const p = k.healSailor(s.uid); sumS += p; expect(p).toBeGreaterThan(k.hire); }
    expect(x.c.healQuote('officers').gold).toBe(sumO);
    expect(x.c.healQuote('sailors').gold).toBe(sumS);
    expect(x.c.healQuote('all').gold).toBe(sumO + sumS);
    expect(x.c.healQuote('all').med).toBe(hurtO.length + hurtS.length);
    expect(out).toMatch(/Heilen ist teurer als Anheuern/);
    // Medizinbedarf reicht nicht → „Alle heilen“ gesperrt, Einzelheilung möglich
    x.r.bandages = 1; x.r.rum = 0;
    expect(x.c.healQuote('all').ok).toBe(false);
    expect(html(x)).toMatch(/data-a="healAll"[^>]*disabled/);
    // genug Medizin: alle heilen → alles voll, Knöpfe gesperrt, keine Einzel-Knöpfe mehr
    x.r.bandages = 40;
    expect(x.c.healGroup('all')).toBe(hurtO.length + hurtS.length);
    const after = html(x);
    expect((after.match(/data-a="heal[OS]"/g) ?? []).length).toBe(0);
    expect(after).toMatch(/data-a="healAll"[^>]*disabled/);
    expect(after).toMatch(/data-a="healOff"[^>]*disabled/);
    expect(after).toMatch(/data-a="healSail"[^>]*disabled/);
  });

  it('zu wenig Gold sperrt den Knopf und nennt den Grund', () => {
    const x = scene();
    expect(html(x, 5)).toMatch(/data-a="healS"[^>]*Gold fehlen[^>]*disabled/);
  });

  it('Prise: Gold, Planken, Versorgung; Legenden bringen immer einen Kaperbrief; Fenster öffnet nach dem Sieg und im Admin-Menü', () => {
    let i = 0;
    const u = () => [0.5, 0.1, 0.2, 0.9, 0.1, 0.3, 0.99][i++ % 7];
    const p = rollBoardPrize(20, 'patrouille', false, u);
    expect(p.gold).toBeGreaterThan(BOARD_PRIZE.gold.base);
    expect(p.planks).toBeGreaterThanOrEqual(BOARD_PRIZE.planks.base);
    expect(rollBoardPrize(5, 'legende', false, () => 0.99).letters).toBe(1);
    const game = src('core/game.ts');
    expect(game).toMatch(/this\.openBoarding\(rep, 1400\)/);
    expect(game).toMatch(/adminBoardingTest/);
    // 6.0: Admin-Knopf im Master-Admin
    expect(src('ui/masterAdmin.ts')).toContain('Test: Enter-Übersicht öffnen (mit Loot & verwundeter Crew)');
    expect(src('ui/menus.ts')).toMatch(/showBoarding\(report: BoardReport, back: \(\) => void/);
  });
});

describe('5.0a-3 Crew-Leiste rechts/links', () => {
  it('Standard rechts, „Links“ bleibt im Profil, Unsinn fällt auf rechts zurück', () => {
    expect(sanitizeSettings({}).crewDock).toBe('right');
    expect(sanitizeSettings({ crewDock: 'left' }).crewDock).toBe('left');
    expect(sanitizeSettings({ crewDock: 'mitte' }).crewDock).toBe('right');
    const round = sanitizeSettings(JSON.parse(JSON.stringify(sanitizeSettings({ crewDock: 'left' }))));
    expect(round.crewDock).toBe('left');
  });
  it('die Leiste hängt senkrecht unten rechts bzw. links über dem Chat, nie in der unteren Mitte', () => {
    const hud = src('ui/hud.ts');
    expect(hud).toMatch(/<div class="hud-br"><div class="hud-orders"/);
    expect(hud).not.toMatch(/<div class="hud-bc">[\s\S]*?hud-orders[\s\S]*?<\/div>\s*<div class="hud-br">/);
    expect(hud).toMatch(/setCrewDock\(side: 'right' \| 'left'\)/);
    expect(hud).toMatch(/side === 'left' \? this\.regions\.bl : this\.regions\.br/);
    const css = src('ui/css/crew.css');
    expect(css).toMatch(/\.hud-orders \{ display: flex; flex-direction: column;/);
    expect(src('core/game.ts')).toMatch(/this\.hud\.setCrewDock\(s\.crewDock\)/);
    expect(src('ui/menus.ts')).toMatch(/data-a="crewdock"/);
    // Bedienung bleibt: Links +1, Rechts −1, Doppelklick alle, Goldmarke, Hinweis
    expect(hud).toMatch(/e\.detail >= 2 \? 'all' : 'add'/);
    expect(hud).toMatch(/'remove'/);
    expect(hud).toMatch(/st-off/);
  });
});

describe('5.0a-3 Budget-Regeln', () => {
  it('neue Module ohne Shader, ohne three.js und ohne bezahlte Dienste', () => {
    for (const p of ['crew/boardPrize.ts', 'ui/boardingScreen.ts', 'world/deckAccess.ts']) {
      const s = src(p);
      expect(s, p).not.toMatch(/ShaderMaterial|onBeforeCompile|new (Mesh|Material)\b|meshy|elevenlabs/i);
      if (p !== 'world/deckAccess.ts') expect(s, p).not.toMatch(/from 'three'/);
    }
  });
});
