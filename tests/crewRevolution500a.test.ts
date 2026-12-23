// Etappe 5.0a – Crew-Revolution: Taverne (Quoten, Pity 40/90, Zehnerzug), Sterne und Kaper-Münzen, Schmuck, Verwundung mit Arzt,
// Matrosen (Verträge, Veteranen, Gefallene), Verdrängung durch 1 – 8 Spieler, Moral, Truppenpreis, Migration auf Spielstand 29.
import { describe, expect, it } from 'vitest';
import {
  CREW_ECON, CREW_RARITIES, GACHA, MAX_CREW_FIGURES, OFFICER_POSTS, RARITY_INFO, SAILOR_SLOTS, crewSizeOf, rarityRank,
} from '../src/crew/crewData';
import { OFFICER_DEFS, STARTER_OFFICER } from '../src/crew/crewOfficers';
import {
  assignPost, autoPost, buyWithCoins, cleanRoster, crewEffects, doctorK, emptyRoster, equipTrinket, fitSailors, goldPayment, grantOfficer,
  grantOfficerXp, healOfficer, hireSailor, killSailor, makeTrinket, manning, moraleBaseOf, moraleLevel, mythicChance, officerHealCost, pull,
  pullOnce, renewAll, rollRarity, starterRoster, stepCrew, woundOfficer, woundSailor, type CrewTick,
} from '../src/crew/crewRules';
import { migrateSave } from '../src/core/save/migrations';
import { createSave, SAVE_VERSION } from '../src/core/save/types';

const tick = (): CrewTick => ({ expired: [], healed: 0, officersHealed: 0 });

describe('5.0a Datenmodell', () => {
  it('Posten und Matrosen je Klasse wie im Brief, höchstens 15 KI-Figuren', () => {
    expect(OFFICER_POSTS).toEqual([1, 2, 2, 3, 4, 4, 5]);
    expect(SAILOR_SLOTS).toEqual([2, 4, 5, 6, 7, 8, 10]);
    expect(crewSizeOf(0)).toBe(4);
    expect(crewSizeOf(6)).toBe(16);
    for (let t = 0; t < 7; t++) expect(OFFICER_POSTS[t] + SAILOR_SLOTS[t]).toBeLessThanOrEqual(MAX_CREW_FIGURES);
  });
  it('fünf Mythische, Stufen-Deckel 30/40/50/50/50, eindeutige Kennungen', () => {
    expect(OFFICER_DEFS.filter((d) => d.rarity === 'mythisch').map((d) => d.id).sort()).toEqual(['eisenbart', 'kaelis', 'sera', 'torben', 'vex']);
    expect(CREW_RARITIES.map((r) => RARITY_INFO[r].cap)).toEqual([30, 40, 50, 50, 50]);
    expect(new Set(OFFICER_DEFS.map((d) => d.id)).size).toBe(OFFICER_DEFS.length);
    for (const r of CREW_RARITIES) expect(OFFICER_DEFS.some((d) => d.rarity === r)).toBe(true);
  });
  it('Startbesetzung: 1 Offizier auf Posten, volle Matrosen, 10 Kaperbriefe; JSON-Rundreise', () => {
    for (let tier = 0; tier < 7; tier++) {
      const r = starterRoster(42, tier);
      expect(r.officers.length).toBe(1);
      expect(r.officers[0].def).toBe(STARTER_OFFICER);
      expect(r.posts[0]).toBe(r.officers[0].uid);
      expect(fitSailors(r, tier).length).toBe(SAILOR_SLOTS[tier]);
      expect(r.letters).toBe(10);
      const back = cleanRoster(JSON.parse(JSON.stringify(r)), tier, 0);
      expect(back).toEqual(r);
    }
  });
  it('kaputte Daten werden zur Startbesetzung, fremde Felder fallen weg', () => {
    expect(cleanRoster(null, 2, 0).letters).toBe(10);
    const r = starterRoster(3, 1);
    const bad = JSON.parse(JSON.stringify(r));
    bad.officers.push({ uid: 'x', def: 'gibtsnicht' });
    bad.posts = ['nix', r.officers[0].uid, r.officers[0].uid];
    bad.letters = -5;
    const c = cleanRoster(bad, 1, 0);
    expect(c.officers.length).toBe(1);
    expect(c.posts.filter(Boolean).length).toBe(1);
    expect(c.letters).toBe(0);
  });
});

describe('5.0a Taverne', () => {
  it('Quoten: Silber 55/30/12/3, Gold 66/24/8,8/1,2 – je Summe 1', () => {
    const s = GACHA.silver.odds, g = GACHA.gold.odds;
    expect([s.gewoehnlich, s.selten, s.episch, s.legendaer, s.mythisch]).toEqual([0.55, 0.3, 0.12, 0.03, 0]);
    expect([g.selten, g.episch, g.legendaer, g.mythisch]).toEqual([0.66, 0.24, 0.088, 0.012]);
    expect(Object.values(s).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(Object.values(g).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(rollRarity(s, 0.549)).toBe('gewoehnlich');
    expect(rollRarity(s, 0.849)).toBe('selten');
    expect(rollRarity(s, 0.851)).toBe('episch');
    expect(rollRarity(s, 0.99)).toBe('legendaer');
  });
  it('Silber-Quoten über viele Züge (±2 Punkte)', () => {
    const r = emptyRoster(11);
    const n = 20000, cnt: Record<string, number> = {};
    for (let i = 0; i < n; i++) { const p = pullOnce(r, 'silber'); cnt[p.rarity] = (cnt[p.rarity] ?? 0) + 1; }
    expect(cnt.gewoehnlich / n).toBeCloseTo(0.55, 1);
    expect(cnt.selten / n).toBeCloseTo(0.3, 1);
    expect(cnt.episch / n).toBeCloseTo(0.12, 1);
    expect(Math.abs(cnt.legendaer / n - 0.03)).toBeLessThan(0.01);
    expect(cnt.mythisch ?? 0).toBe(0);
  });
  it('Pity: spätestens Zug 40 Legendär, ab 70 Soft-Pity, Zug 90 sicher Mythisch', () => {
    expect(mythicChance(1)).toBeCloseTo(0.012);
    expect(mythicChance(69)).toBeCloseTo(0.012);
    expect(mythicChance(70)).toBeGreaterThan(0.06);
    expect(mythicChance(90)).toBe(1);
    for (let seed = 1; seed < 40; seed++) {
      const r = emptyRoster(seed);
      let sinceLegend = 0, sinceMythic = 0;
      for (let i = 0; i < 400; i++) {
        const p = pullOnce(r, 'gold');
        sinceLegend = rarityRank(p.rarity) >= rarityRank('legendaer') ? 0 : sinceLegend + 1;
        sinceMythic = p.rarity === 'mythisch' ? 0 : sinceMythic + 1;
        expect(sinceLegend).toBeLessThan(40);
        expect(sinceMythic).toBeLessThan(90);
        expect(p.rarity).not.toBe('gewoehnlich');
      }
    }
  });
  it('erzwungen: 89 Züge ohne Mythisch → der 90. ist Mythisch; 39 ohne Legendär → der 40. ist Legendär', () => {
    const r = emptyRoster(5);
    r.pity.gold = 89; r.pity.legend = 10;
    expect(pullOnce(r, 'gold').rarity).toBe('mythisch');
    expect(r.pity.gold).toBe(0);
    r.pity.gold = 10; r.pity.legend = 39;
    expect(rarityRank(pullOnce(r, 'gold').rarity)).toBeGreaterThanOrEqual(rarityRank('legendaer'));
  });
  it('Zehnerzug: immer mindestens ein Epischer', () => {
    for (let seed = 1; seed < 300; seed++) {
      const r = emptyRoster(seed);
      const res = pull(r, 'silber', 10);
      expect(res.length).toBe(10);
      expect(res.some((p) => rarityRank(p.rarity) >= rarityRank('episch'))).toBe(true);
    }
  });
  it('Duplikate geben Sterne bis ★5, danach Kaper-Münzen', () => {
    const r = emptyRoster(1);
    expect(grantOfficer(r, 'bram')).toEqual({ dup: false, stars: 1, coins: 0 });
    for (let s = 2; s <= 5; s++) expect(grantOfficer(r, 'bram').stars).toBe(s);
    const g = grantOfficer(r, 'bram');
    expect(g.coins).toBe(RARITY_INFO.gewoehnlich.coins);
    expect(r.coins).toBe(25); // 5.0b: Überlauf 25/60/150/350/750
    expect(r.officers.length).toBe(1);
  });
  it('Goldzug-Bezahlung: erst Briefe, Rest in Gold', () => {
    const r = emptyRoster(1);
    r.letters = 3;
    expect(goldPayment(r, 10, 1e9)).toEqual({ letters: 3, gold: GACHA.gold.gold * 7 });
    expect(goldPayment(r, 10, 100)).toBeNull();
    expect(goldPayment(r, 1, 0)).toEqual({ letters: 1, gold: 0 });
  });
  it('Münz-Laden: Truhe, Verbände, Rum, Wunsch-Legendär', () => {
    const r = emptyRoster(9);
    r.coins = 2000;
    const c = buyWithCoins(r, 'chest');
    expect(c?.trinket).toBeTruthy();
    expect(rarityRank(c!.trinket!.rarity)).toBeGreaterThanOrEqual(1);
    buyWithCoins(r, 'bandages'); buyWithCoins(r, 'rum');
    expect(r.bandages).toBe(5); expect(r.rum).toBe(5);
    expect(buyWithCoins(r, 'wish', 'bram')).toBeNull();
    expect(buyWithCoins(r, 'wish', 'lorcan')?.officer).toBe('lorcan');
    expect(r.officers.some((o) => o.def === 'lorcan')).toBe(true);
  });
});

describe('5.0a Offiziere', () => {
  it('drei Schmuck-Plätze nur mit passendem Stück; ein Stück nur einmal getragen', () => {
    const r = emptyRoster(2);
    grantOfficer(r, 'magnus'); grantOfficer(r, 'edvard');
    const [a, b] = r.officers;
    const amu = makeTrinket(r, 'amulett', 'episch'), ring = makeTrinket(r, 'siegelring', 'legendaer'), tal = makeTrinket(r, 'talisman', 'selten');
    r.trinkets.push(amu, ring, tal);
    expect(equipTrinket(r, a.uid, 0, amu.uid)).toBe(true);
    expect(equipTrinket(r, a.uid, 0, ring.uid)).toBe(false);
    expect(equipTrinket(r, a.uid, 1, ring.uid)).toBe(true);
    expect(equipTrinket(r, a.uid, 2, tal.uid)).toBe(true);
    expect(equipTrinket(r, b.uid, 0, amu.uid)).toBe(true);
    expect(a.trinkets[0]).toBeNull();
    expect(cleanRoster(JSON.parse(JSON.stringify(r)), 3, 0).officers[0].trinkets).toEqual([null, ring.uid, tal.uid]);
  });
  it('Stufen-Deckel nach Seltenheit', () => {
    const r = emptyRoster(2);
    grantOfficer(r, 'bram'); grantOfficer(r, 'kassandra');
    assignPost(r, 6, 0, r.officers[0].uid); assignPost(r, 6, 1, r.officers[1].uid);
    grantOfficerXp(r, 6, 1e7);
    expect(r.officers[0].level).toBe(30);
    expect(r.officers[1].level).toBe(50);
  });
  it('Verwundung 3 – 8 min, mit Arzt (Kaelis) halbiert; Bonus ruht, Sofortheilung braucht Verband oder Rum', () => {
    const tier = 6;
    const r = emptyRoster(4);
    grantOfficer(r, 'magnus'); grantOfficer(r, 'kaelis');
    assignPost(r, tier, 0, r.officers[0].uid);
    const plain: number[] = [];
    for (let i = 0; i < 50; i++) { r.officers[0].woundedUntil = 0; plain.push(woundOfficer(r, tier, r.officers[0].uid, 0)); }
    expect(Math.min(...plain)).toBeGreaterThanOrEqual(180);
    expect(Math.max(...plain)).toBeLessThanOrEqual(480);
    assignPost(r, tier, 1, r.officers[1].uid);
    expect(doctorK(r, tier, 0)).toBeCloseTo(0.5, 5);
    const halved: number[] = [];
    for (let i = 0; i < 50; i++) { r.officers[0].woundedUntil = 0; halved.push(woundOfficer(r, tier, r.officers[0].uid, 0)); }
    expect(Math.max(...halved)).toBeLessThanOrEqual(240 + 1e-9);
    // Heilkosten mit Arzt halb so hoch
    const withDoc = officerHealCost(r, tier, r.officers[0].uid, 0);
    assignPost(r, tier, 1, null);
    const noDoc = officerHealCost(r, tier, r.officers[0].uid, 0);
    expect(withDoc).toBeCloseTo(noDoc / 2, 0);
    // Bonus ruht
    const e1 = crewEffects(r, tier, 0, 1, null);
    r.officers[0].woundedUntil = 0;
    const e2 = crewEffects(r, tier, 0, 1, null);
    expect(e2.reloadK).toBeLessThan(e1.reloadK);
    r.officers[0].woundedUntil = 999;
    expect(healOfficer(r, r.officers[0].uid, 0)).toBe(false);
    r.rum = 1;
    expect(healOfficer(r, r.officers[0].uid, 0)).toBe(true);
    expect(r.rum).toBe(0);
  });
  it('Mythische Signaturen: Eisenbart jede 3. Salve, Sera −25 % Orkan, Torben −50 % Planken + Regeneration, Vex −40 % Verluste', () => {
    const r = starterRoster(8, 6);
    r.officers.length = 0;
    for (const id of ['eisenbart', 'sera', 'torben', 'vex', 'kaelis']) grantOfficer(r, id);
    r.officers.forEach((o, i) => assignPost(r, 6, i, o.uid));
    const e = crewEffects(r, 6, 0, 1, null);
    expect(e.salvoEvery).toBe(3);
    expect(e.stormK).toBeLessThanOrEqual(0.75);
    expect(e.plankK).toBeCloseTo(0.5, 5);
    expect(e.regen).toBeGreaterThan(0);
    expect(e.boardLossK).toBeLessThanOrEqual(0.6 + 1e-9);
    expect(e.speedK).toBeGreaterThanOrEqual(1.18);
    expect(e.reloadK).toBeLessThan(1 / 1.2 + 1e-6);
    expect(doctorK(r, 6, 0)).toBeCloseTo(0.5, 5);
  });
});

describe('5.0a Matrosen', () => {
  it('5.0a-3: angeschlagen arbeitet weiter und heilt nicht von selbst, gefallen bleibt leer bis zur Neuanheuerung', () => {
    const r = starterRoster(1, 3, 0);
    const [a, b] = r.sailors;
    woundSailor(r, 3, a, 0);
    const hp = a.hp;
    expect(hp).toBeLessThan(100);
    killSailor(r, b);
    expect(fitSailors(r, 3).length).toBe(5);
    stepCrew(r, 400, 50, tick());
    expect(a.state).toBe('fit');
    expect(a.hp).toBe(hp);
    expect(b.state).toBe('gefallen');
    expect(fitSailors(r, 3).length).toBe(5);
    const n = hireSailor(r, 3);
    expect(n).toBeTruthy();
    expect(r.sailors[1]).toBe(n);
    expect(fitSailors(r, 3).length).toBe(6);
    expect(hireSailor(r, 3)).toBeNull();
  });
  it('Vertrag über 5 See-Tage, Verlängern macht Veteranen (+10 % Nachladen/Flicken)', () => {
    const r = starterRoster(1, 0, 0);
    const day = CREW_ECON.seaDay;
    for (let d = 1; d <= 4; d++) stepCrew(r, d * day, 50, tick());
    expect(r.sailors.length).toBe(2);
    expect(r.sailors[0].contract).toBe(1);
    const before = crewEffects(r, 0, 4 * day, 1, null).reloadK;
    expect(renewAll(r)).toBe(2);
    expect(r.sailors[0].contract).toBe(6);
    const after = crewEffects(r, 0, 4 * day, 1, null).reloadK;
    expect(after).toBeLessThan(before);
    expect(before / after).toBeCloseTo(1.1, 2);
    const t = tick();
    for (let d = 5; d <= 10; d++) stepCrew(r, d * day, 50, t.expired.length ? tick() : t);
    expect(r.sailors.length).toBe(0);
  });
});

describe('5.0a Verdrängung 1 – 8 Spieler', () => {
  it('Vorrang Spieler > Offiziere > Matrosen', () => {
    // Schaluppe 4 Plätze: 1 Spieler → 1 Offizier + 2 Matrosen; 8 Spieler → 0 KI
    expect(manning(0, 1, 1, 2)).toEqual({ size: 4, officers: 1, sailors: 2 });
    expect(manning(0, 2, 1, 2)).toEqual({ size: 4, officers: 1, sailors: 1 });
    expect(manning(0, 3, 1, 2)).toEqual({ size: 4, officers: 1, sailors: 0 });
    expect(manning(0, 4, 1, 2)).toEqual({ size: 4, officers: 0, sailors: 0 });
    expect(manning(0, 8, 1, 2)).toEqual({ size: 4, officers: 0, sailors: 0 });
    // Fregatte 10 Plätze, Leviathan 16
    expect(manning(3, 1, 3, 6)).toEqual({ size: 10, officers: 3, sailors: 6 });
    expect(manning(3, 8, 3, 6)).toEqual({ size: 10, officers: 2, sailors: 0 });
    expect(manning(6, 1, 5, 10)).toEqual({ size: 16, officers: 5, sailors: 10 });
    expect(manning(6, 8, 5, 10)).toEqual({ size: 16, officers: 5, sailors: 3 });
    for (let tier = 0; tier < 7; tier++) for (let p = 1; p <= 8; p++) {
      const m = manning(tier, p, OFFICER_POSTS[tier], SAILOR_SLOTS[tier]);
      expect(p + m.officers + m.sailors).toBeLessThanOrEqual(Math.max(p, m.size));
      expect(m.officers + m.sailors).toBeLessThanOrEqual(MAX_CREW_FIGURES);
    }
  });
  it('Spieler füllen Matrosen-Plätze: Besetzung bleibt voll', () => {
    const r = starterRoster(1, 0, 0);
    killSailor(r, r.sailors[0]); killSailor(r, r.sailors[1]);
    expect(crewEffects(r, 0, 0, 1, null).manned).toBe(0);
    expect(crewEffects(r, 0, 0, 3, null).manned).toBe(1);
  });
});

describe('5.0a Moral und Truppenpreis', () => {
  it('fünf Stufen Meuterisch … Legendär', () => {
    expect(moraleLevel(0).id).toBe('meuterisch');
    expect(moraleLevel(30).id).toBe('erschoepft');
    expect(moraleLevel(50).id).toBe('stabil');
    expect(moraleLevel(70).id).toBe('begeistert');
    expect(moraleLevel(95).id).toBe('legendaer');
  });
  it('Truppenpreis hebt die Grundmoral, Moral nähert sich ihr', () => {
    const r = starterRoster(1, 0, 0);
    expect(moraleBaseOf(r, 0.35)).toBeGreaterThan(moraleBaseOf(r, 0));
    r.morale = 10;
    stepCrew(r, 600, 70, tick());
    expect(r.morale).toBeGreaterThan(10);
  });
  it('Moral Legendär lädt schneller als Meuterisch', () => {
    const r = starterRoster(1, 2, 0);
    r.morale = 95; const hi = crewEffects(r, 2, 0, 1, null).reloadK;
    r.morale = 5; const lo = crewEffects(r, 2, 0, 1, null).reloadK;
    expect(hi).toBeLessThan(lo);
  });
  it('autoPost füllt freie Posten mit den Besten', () => {
    const r = starterRoster(1, 6, 0);
    grantOfficer(r, 'eisenbart'); grantOfficer(r, 'bram');
    autoPost(r, 6);
    expect(r.posts.filter(Boolean).length).toBe(3);
  });
});

describe('5.0a Migration', () => {
  it('Spielstand 28 → 29: Gold, Stufe, Schiff bleiben; Starter-Offizier, volle Matrosen, 10 Kaperbriefe', () => {
    const s: any = createSave('Test', 'pirat', 'x', 1000);
    s.version = 28;
    delete s.roster; delete s.armada;
    s.player.gold = 12345; s.player.level = 37; s.ship.tier = 3;
    const m = migrateSave(s, 'x');
    expect(m.ok).toBe(true);
    if (!m.ok) return;
    expect(m.data.version).toBe(SAVE_VERSION);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(30);
    expect(m.data.player.gold).toBe(12345);
    expect(m.data.player.level).toBe(37);
    expect(m.data.ship.tier).toBe(3);
    const r = m.data.roster!;
    expect(r.officers.length).toBe(1);
    expect(r.letters).toBe(10);
    expect(fitSailors(r, 3).length).toBe(6);
    expect(m.data.armada!.ships).toEqual([]);
    expect(m.data.armada!.expeditions).toEqual([]);
  });
  it('ein Stand ohne Crew-Feld lädt absturzfrei; ein Stand 29 behält seine Crew', () => {
    const s: any = createSave('Test', 'pirat', 'x', 1000);
    s.roster.letters = 3;
    s.roster.coins = 77;
    const m = migrateSave(JSON.parse(JSON.stringify(s)), 'x');
    expect(m.ok && m.data.roster!.letters).toBe(3);
    expect(m.ok && m.data.roster!.coins).toBe(77);
    delete s.roster;
    const m2 = migrateSave(s, 'x');
    expect(m2.ok && m2.data.roster!.letters).toBe(10);
  });
});
