// Etappe 5.0b – Armada, Hafenmeister-Kauf, verlustfreier Flaggschiff-Tausch, Expeditionen (Wanduhr, Uhr-Schutz, Abbruch, Sperre),
// 4 − N Begleiter, die fünf Gesetze der KI-Begleiter, Piraten-Gacha 2.0 (sequentielle Pity, Wunsch 50/50, Fokus, ★5-Überlauf,
// Meister-Schmucktruhe, Siegel-Durchbruch), Admin „Flotte, Gacha & UI“ und die Budget-Leitplanken der Oberfläche.
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GACHA, RARITY_INFO, rarityRank } from '../src/crew/crewData';
import { adminMythicPulls, adminSpareOfficer } from '../src/crew/crewAdmin';
import { OFFICER_DEFS } from '../src/crew/crewOfficers';
import { breakthrough, emptyRoster, grantOfficer, pull, pullOnce, setWish, starterRoster, type PullResult } from '../src/crew/crewRules';
import type { CrewRarity, CrewRoster } from '../src/crew/crewTypes';
import { FleetCommand, type FleetHost } from '../src/fleet/fleetCommand';
import {
  ARMADA_MAX, BUY_PRICES, CLOCK_SKEW_MS, ESCORT_SLOTS, FLEET_ANCHOR_CLEAR, ROUTE_BY_ID, SPACING_K, escortCap,
} from '../src/fleet/fleetData';
import {
  assignCaptain, buyShip, cancelExpedition, cleanArmada, crewOf, crewShip, emptyArmada, expeditionOf, finishAllExpeditions, isLocked, nextPrice,
  promoteShip, remainingOf, repairShip, sellShip, startExpedition, stepExpeditions, swapFlagship, upgradeShip, wreckEscort,
} from '../src/fleet/fleetRules';
import type { ArmadaState } from '../src/fleet/fleetTypes';
import { PORTRAIT_BUDGET } from '../src/ui/portraitRenderer';

const src = (f: string) => readFileSync(f, 'utf8');
const MIN = 60_000;

/** Armada mit einem bemannten Flottenschiff (Kapitän + Mindest-Crew), bereit für Begleiter-Platz und Expedition */
function crewedFleet(cls = 0) {
  const a = emptyArmada();
  const r = starterRoster(7, 6);
  a.flagName = 'Sturmkrone';
  const b = buyShip(a, 'Möwenschrei', 1e9);
  if (!b.ok) throw new Error(b.why);
  b.ship.cls = cls;
  grantOfficer(r, OFFICER_DEFS.find((d) => d.rarity === 'episch')!.id);
  const o = r.officers.find((x) => !r.posts.includes(x.uid))!;
  expect(assignCaptain(a, r, b.ship.uid, o.uid).ok).toBe(true);
  expect(crewShip(a, r, 6, b.ship.uid, 99).ok).toBe(true);
  return { a, r, s: b.ship };
}

/** Spiel-Attrappe für die FleetCommand (Gold, Frachtraum, Flaggschiff) */
function fakeHost(a: ArmadaState, r: CrewRoster, gold: number) {
  const st = { gold, flag: { tier: 3, evo: { hullTier: 3, sailTier: 3, cannonTier: 3 }, hull: 0.8 } as { tier: number; evo: { hullTier: 1 | 2 | 3 | 4 | 5; sailTier: 1 | 2 | 3 | 4 | 5; cannonTier: 1 | 2 | 3 | 4 | 5 }; hull: number }, now: 1_000, party: 0 };
  const host: FleetHost = {
    armada: () => a, roster: () => r, flag: () => st.flag, setFlag: (f) => { st.flag = f as typeof st.flag; },
    look: () => ({}) as never, gold: () => st.gold, spendGold: (n) => (st.gold >= n ? ((st.gold -= n), true) : false), addGold: (n) => { st.gold += n; },
    cargo: () => 0, takeCargo: () => false, addGoods: () => {}, yardK: () => 1, hireK: () => 1, gate: () => '', naval: () => null,
    partyShips: () => st.party, now: () => 0, wallNow: () => st.now, dormant: () => false, renewAll: () => 0, toast: () => {}, persist: () => {},
  };
  return { host, st };
}

describe('5.0b Hafenmeister: Kauf, Preise, Namen', () => {
  it('Preise 15 000 / 35 000 / 75 000 / 140 000 / 240 000; sechs Schiffe mit dem Flaggschiff, dann ist Schluss', () => {
    expect(BUY_PRICES).toEqual([15000, 35000, 75000, 140000, 240000]);
    expect(ARMADA_MAX).toBe(5);
    const a = emptyArmada();
    for (let i = 0; i < 5; i++) {
      expect(nextPrice(a)).toBe(BUY_PRICES[i]);
      expect(buyShip(a, `Schiff ${i}`, 1e9).ok).toBe(true);
    }
    expect(nextPrice(a)).toBeNull();
    expect(buyShip(a, 'Zu viel', 1e9).ok).toBe(false);
  });

  it('jeder Kauf ist eine Schaluppe 1/1/1 im Dock; ohne Namen, mit doppeltem Namen oder zu wenig Gold kein Kauf', () => {
    const a = emptyArmada();
    a.flagName = 'Sturmkrone';
    const b = buyShip(a, '  Seeschwalbe  ', 15000);
    expect(b.ok && b.ship).toMatchObject({ name: 'Seeschwalbe', cls: 0, evo: { hullTier: 1, sailTier: 1, cannonTier: 1 }, hp: 1, status: 'dock', slot: -1 });
    expect(buyShip(a, '', 1e9).ok).toBe(false);
    expect(buyShip(a, 'seeschwalbe', 1e9).ok).toBe(false);
    expect(buyShip(a, 'Sturmkrone', 1e9).ok).toBe(false);
    expect(buyShip(a, 'Arm', 34999).ok).toBe(false);
  });

  it('FleetCommand.buy zieht genau den Preis vom Gold ab (zu wenig Gold: kein Schiff, kein Abzug)', () => {
    const a = emptyArmada(), r = starterRoster(3, 3);
    const { host, st } = fakeHost(a, r, 20_000);
    const f = new FleetCommand(host);
    expect(f.buy('Möwe')).toMatch(/Schaluppe 1\/1\/1/);
    expect(st.gold).toBe(5_000);
    expect(a.ships).toHaveLength(1);
    expect(f.buy('Kormoran')).toMatch(/Zu wenig Gold/);
    expect(st.gold).toBe(5_000);
    expect(a.ships).toHaveLength(1);
  });
});

describe('5.0b Werft: verlustfreier Flaggschiff-Tausch', () => {
  it('Klasse, Ausbau und Rumpf wandern verlustfrei; das alte Flaggschiff liegt mit seinen Werten im Dock; keine Crew geht verloren', () => {
    const { a, r, s } = crewedFleet(3);
    const officers = r.officers.length, sailors = r.sailors.length;
    const captain = r.officers.find((o) => o.ship === s.uid)!.uid;
    const flag = { tier: 5, evo: { hullTier: 3, sailTier: 4, cannonTier: 2 } as const, hull: 0.8 };
    const res = swapFlagship(a, r, flag, s.uid);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.flag).toEqual({ tier: 3, evo: { hullTier: 1, sailTier: 1, cannonTier: 1 }, hull: 1 });
    expect(res.old).toMatchObject({ cls: 5, evo: { hullTier: 3, sailTier: 4, cannonTier: 2 }, hp: 0.8, status: 'dock', name: 'Sturmkrone' });
    expect(a.flagName).toBe('Möwenschrei');
    expect(a.ships).toHaveLength(1);
    expect(r.officers.length).toBe(officers);
    expect(r.sailors.length).toBe(sailors);
    // der Kapitän des Flottenschiffs übernimmt einen freien Posten des neuen Flaggschiffs
    expect(r.posts.includes(captain)).toBe(true);
    expect(r.officers.some((o) => o.ship === s.uid)).toBe(false);
  });

  it('auf eine Schaluppe (ein Posten) getauscht: der Kapitän wartet in der Reserve – kein Offizier geht verloren', () => {
    const { a, r, s } = crewedFleet(0);
    const captain = r.officers.find((o) => o.ship === s.uid)!;
    const res = swapFlagship(a, r, { tier: 4, evo: { hullTier: 2, sailTier: 2, cannonTier: 2 }, hull: 1 }, s.uid);
    expect(res.ok).toBe(true);
    expect(r.officers).toContain(captain);
    expect(captain.ship).toBeUndefined();
  });

  it('Reparatur holt ein schwer beschädigtes Schiff zurück; Ausbau 1/1/1 → 5/5/5 und Klassen-Aufstieg bis Leviathan', () => {
    const { a, r, s } = crewedFleet(0);
    wreckEscort(a, r, s.uid, 6, 0);
    expect(s.status).toBe('wrecked');
    expect(repairShip(a, s.uid).ok).toBe(true);
    expect(s).toMatchObject({ status: 'dock', hp: 1 });
    for (let k = 0; k < 4; k++) for (const b of ['hull', 'sail', 'cannon'] as const) expect(upgradeShip(a, s.uid, b).ok).toBe(true);
    expect(s.evo).toEqual({ hullTier: 5, sailTier: 5, cannonTier: 5 });
    expect(upgradeShip(a, s.uid, 'hull').ok).toBe(false);
    for (let c = 0; c < 6; c++) expect(promoteShip(a, s.uid).ok).toBe(true);
    expect(s.cls).toBe(6);
    expect(promoteShip(a, s.uid).ok).toBe(false);
  });
});

describe('5.0b Expeditionen: Wanduhr, offline, Abbruch, Sperre', () => {
  it('Routen 15 – 30 / 30 – 60 / 60 – 120 min', () => {
    expect([ROUTE_BY_ID.konvoi.min, ROUTE_BY_ID.konvoi.max]).toEqual([15, 30]);
    expect([ROUTE_BY_ID.kaperfahrt.min, ROUTE_BY_ID.kaperfahrt.max]).toEqual([30, 60]);
    expect([ROUTE_BY_ID.tiefsee.min, ROUTE_BY_ID.tiefsee.max]).toEqual([60, 120]);
    const { a, r, s } = crewedFleet(2);
    const t0 = Date.UTC(2026, 11, 21, 12);
    const e = startExpedition(a, r, s.uid, 'kaperfahrt', t0);
    expect(e.ok && e.exp.duration).toBeGreaterThanOrEqual(30 * MIN);
    expect(e.ok && e.exp.duration).toBeLessThanOrEqual(60 * MIN);
  });

  it('ein Schiff auf Expedition ist gesperrt: kein Verkauf, keine Werft, kein Tausch, kein Begleiter-Platz', () => {
    const { a, r, s } = crewedFleet(0);
    expect(startExpedition(a, r, s.uid, 'konvoi', 1e12).ok).toBe(true);
    expect(isLocked(s)).toBe(true);
    expect(sellShip(a, r, s.uid).ok).toBe(false);
    expect(repairShip(a, s.uid).ok).toBe(false);
    expect(upgradeShip(a, s.uid, 'hull').ok).toBe(false);
    expect(promoteShip(a, s.uid).ok).toBe(false);
    expect(swapFlagship(a, r, { tier: 2, evo: { hullTier: 2, sailTier: 2, cannonTier: 2 }, hull: 1 }, s.uid).ok).toBe(false);
    expect(startExpedition(a, r, s.uid, 'tiefsee', 1e12).ok).toBe(false);
  });

  it('läuft offline über Date.now weiter: nach der Dauer liegt ein Logbuch bereit, das Schiff ist zurück im Dock', () => {
    const { a, r, s } = crewedFleet(1);
    const t0 = 1_800_000_000_000;
    const e = startExpedition(a, r, s.uid, 'konvoi', t0);
    if (!e.ok) throw new Error(e.why);
    expect(stepExpeditions(a, r, t0 + e.exp.duration - 1)).toHaveLength(0);
    // Spiel geschlossen, Spielstand neu geladen: die Uhr läuft weiter
    const b = cleanArmada(JSON.parse(JSON.stringify(a)), r, t0 + 3 * 3600 * 1000);
    const logs = stepExpeditions(b, r, t0 + 3 * 3600 * 1000);
    expect(logs).toHaveLength(1);
    expect(b.ships[0].status).toBe('dock');
    expect(b.ships[0].hp).toBeGreaterThanOrEqual(0.05);
    expect(logs[0].loot.some((l) => l.kind === 'gold' && l.n > 0)).toBe(true);
  });

  it('Uhr-Schutz: zurückgestellte Uhr ergibt nie negative Zeit, ein Start weit in der Zukunft beginnt jetzt', () => {
    const { a, r, s } = crewedFleet(0);
    const t0 = 1_800_000_000_000;
    const e = startExpedition(a, r, s.uid, 'konvoi', t0);
    if (!e.ok) throw new Error(e.why);
    expect(remainingOf(e.exp, t0 - 5 * 3600 * 1000)).toBe(e.exp.duration);
    e.exp.startedAt = t0 + CLOCK_SKEW_MS + 1;
    expect(stepExpeditions(a, r, t0)).toHaveLength(0);
    expect(e.exp.startedAt).toBe(t0);
    const raw = JSON.parse(JSON.stringify(a));
    raw.expeditions[0].startedAt = t0 + 2 * CLOCK_SKEW_MS;
    expect(cleanArmada(raw, r, t0).expeditions[0].startedAt).toBe(t0);
  });

  it('Abbruch: unversehrt zurück, ohne Beute (kein Logbuch); Admin schließt alle sofort ab', () => {
    const { a, r, s } = crewedFleet(0);
    const hp = s.hp;
    expect(startExpedition(a, r, s.uid, 'tiefsee', 5e12).ok).toBe(true);
    expect(cancelExpedition(a, s.uid).ok).toBe(true);
    expect(s).toMatchObject({ status: 'dock', hp });
    expect(a.logs).toHaveLength(0);
    expect(expeditionOf(a, s.uid)).toBeNull();
    expect(startExpedition(a, r, s.uid, 'tiefsee', 5e12).ok).toBe(true);
    expect(finishAllExpeditions(a, 5e12 + 1)).toBe(1);
    expect(stepExpeditions(a, r, 5e12 + 1)).toHaveLength(1);
  });
});

describe('5.0b KI-Begleiter auf See: 4 − N und die fünf Gesetze', () => {
  it('max(0, 4 − Spielerschiffe) für 1 – 8 Schiffe (nie mehr als drei Plätze)', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(escortCap)).toEqual([3, 2, 1, 0, 0, 0, 0, 0]);
    expect(ESCORT_SLOTS).toBe(3);
    expect(escortCap(0)).toBe(3);
    expect(escortCap(Number.NaN)).toBe(3);
  });

  it('Admin-Simulator 1 – 8 setzt die Spielerzahl; 0 = echte Gruppe', () => {
    const { host, st } = fakeHost(emptyArmada(), starterRoster(1, 3), 0);
    const f = new FleetCommand(host);
    for (let n = 1; n <= 8; n++) { f.simShips = n; expect(f.playerShips()).toBe(n); expect(f.cap()).toBe(Math.max(0, 4 - n)); }
    f.simShips = 0;
    st.party = 2;
    expect(f.playerShips()).toBe(3);
    expect(f.cap()).toBe(1);
  });

  it('Gesetz 1 und 2: Ankern auf der Reede ≥ 45 m, Abstand ≥ 1,6 × Schiffslänge', () => {
    expect(FLEET_ANCHOR_CLEAR).toBeGreaterThanOrEqual(45);
    expect(SPACING_K).toBeGreaterThanOrEqual(1.6);
  });

  it('Gesetz 3: kein Eigenbeschuss (Kugeln, Schusslinie); Gesetz 4: Feuerpause auf das geenterte Schiff (0 Schaden)', () => {
    const n = src('src/naval/naval.ts');
    expect(n).toMatch(/this\.friendly\.has\(b\.owner\) && this\.friendly\.has\(s\)/);
    expect(n).toMatch(/private fireLineClear\(/);
    expect(n).toMatch(/if \(o\.boarded\) \{ this\.fleetStats\.ceaseBoard\+\+; return false; \}/);
    expect(n).toMatch(/target\?\.boarded \? 0/);
  });

  it('Gesetz 5: Beute und Erfahrung an den Spieler, kein Untergang (Dock, Kapitän verwundet, Reparatur möglich)', () => {
    const n = src('src/naval/naval.ts');
    expect(n).toMatch(/this\.onDisabled\(en2, b\.owner === this\.player \|\| !!byEscort\)/);
    expect(n).toMatch(/this\.hooks\.fleetKill\?\.\(byEscort\.fleetId!\)/);
    const { a, r, s } = crewedFleet(0);
    const cap = r.officers.find((o) => o.ship === s.uid)!;
    const w = wreckEscort(a, r, s.uid, 6, 100);
    expect(w).toBe(s);
    expect(a.ships).toContain(s);
    expect(s).toMatchObject({ status: 'wrecked', hp: 0, slot: -1 });
    expect(cap.woundedUntil).toBeGreaterThan(100);
    expect(repairShip(a, s.uid).ok).toBe(true);
  });

  it('eine Datenquelle: keine alte Flotte, keine parallelen Flotten-Arrays', () => {
    expect(readdirSync('src/data')).not.toContain('playerFleet.ts');
    for (const f of ['src/core/game.ts', 'src/naval/naval.ts', 'src/world/seaWorld.ts', 'src/ui/menus.ts']) expect(src(f), f).not.toMatch(/playerFleet|SaveData\['fleet'\]|save\.fleet\b/);
  });
});

describe('5.0b Piraten-Gacha 2.0', () => {
  const lastIdx = (res: PullResult[], min: CrewRarity) => res.findIndex((p) => rarityRank(p.rarity) >= rarityRank(min));

  it('Pity zählt im Zehnerzug Zug für Zug: Legendär spätestens beim 40., Mythisch beim 90. Goldzug', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = emptyRoster(seed);
      r.pity.legend = 37;
      const res = pull(r, 'gold', 10);
      const k = lastIdx(res, 'legendaer');
      expect(k, `seed ${seed}`).toBeGreaterThanOrEqual(0);
      expect(k, `seed ${seed}`).toBeLessThanOrEqual(2);
      // Zählstand nach jedem Zug: +1 oder 0 nach einem Legendären/Mythischen
      let prev = 37;
      for (const p of res) {
        expect(p.legend).toBe(rarityRank(p.rarity) >= rarityRank('legendaer') ? 0 : prev + 1);
        prev = p.legend!;
      }
      const m = emptyRoster(seed + 100);
      m.pity.gold = 84;
      const rm = pull(m, 'gold', 10);
      const km = rm.findIndex((p) => p.rarity === 'mythisch');
      expect(km).toBeGreaterThanOrEqual(0);
      expect(km).toBeLessThanOrEqual(5);
    }
  });

  it('Wunsch-Kaperbrief: ein Mythischer ist zu 50 % der Wunsch; nach einem verlorenen 50/50 ist der nächste sicher der Wunsch („Fokus“)', () => {
    const r = emptyRoster(11);
    expect(setWish(r, 'sera')).toBe(true);
    expect(setWish(r, 'gibtsnicht')).toBe(false);
    let won = 0, lost = 0, focus = 0;
    let after: PullResult['wish'] | undefined;
    for (let i = 0; i < 400; i++) {
      r.pity.gold = GACHA.pity.mythicAt - 1;
      const p = pullOnce(r, 'gold');
      expect(p.rarity).toBe('mythisch');
      if (after === 'lost') expect(p.wish).toBe('focus');
      if (p.wish === 'won') { won++; expect(p.def).toBe('sera'); }
      if (p.wish === 'focus') { focus++; expect(p.def).toBe('sera'); }
      if (p.wish === 'lost') { lost++; expect(p.def).not.toBe('sera'); expect(r.pity.focus).toBe(true); }
      after = p.wish;
    }
    expect(focus).toBe(lost);
    expect(won / (won + lost)).toBeGreaterThan(0.4);
    expect(won / (won + lost)).toBeLessThan(0.6);
  });

  it('★5-Überlauf: 25 / 60 / 150 / 350 / 750 Kaper-Münzen; Legendär und Mythisch dazu eine Meister-Schmucktruhe', () => {
    const want: Record<CrewRarity, number> = { gewoehnlich: 25, selten: 60, episch: 150, legendaer: 350, mythisch: 750 };
    for (const rar of Object.keys(want) as CrewRarity[]) {
      expect(RARITY_INFO[rar].coins).toBe(want[rar]);
      const r = emptyRoster(5);
      const d = OFFICER_DEFS.find((x) => x.rarity === rar)!;
      for (let i = 0; i < 5; i++) grantOfficer(r, d.id);
      expect(r.officers[0].stars).toBe(5);
      const t0 = r.trinkets.length;
      const g = grantOfficer(r, d.id);
      expect(g).toMatchObject({ dup: true, stars: 5, coins: want[rar] });
      expect(r.coins).toBe(want[rar]);
      const chest = rar === 'legendaer' || rar === 'mythisch';
      expect(!!g.chest).toBe(chest);
      expect(r.trinkets.length - t0).toBe(chest ? 1 : 0);
      if (chest) expect(r.trinkets.at(-1)!.rarity).toBe(rar);
    }
  });

  it('Siegel-Durchbruch bei rund 20 % der Siegel ab Episch, nie darunter', () => {
    let n = 0, brk = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const r = emptyRoster(seed);
      pull(r, 'gold', 10).forEach((p, i) => {
        const b = breakthrough(p, i);
        if (rarityRank(p.rarity) < rarityRank('episch')) expect(b).toBe(false);
        else { n++; if (b) brk++; }
      });
    }
    expect(n).toBeGreaterThan(200);
    expect(brk / n).toBeGreaterThan(0.12);
    expect(brk / n).toBeLessThan(0.28);
  });
});

describe('5.0b Admin „Flotte, Gacha & UI“', () => {
  it('Mythische Zeremonie: echter Zehnerzug, erster Zug Mythisch, Mythische/Legendäre brechen durch, Pity zurückgesetzt', () => {
    const r = starterRoster(9, 3);
    const res = adminMythicPulls(r, 3);
    expect(res).toHaveLength(10);
    expect(res[0].rarity).toBe('mythisch');
    expect(res[0].brk).toBe(true);
    for (const p of res) if (rarityRank(p.rarity) >= rarityRank('legendaer')) expect(p.brk).toBe(true);
    expect(res.some((p) => rarityRank(p.rarity) >= rarityRank('episch'))).toBe(true);
  });

  it('Test-Armada (6.0: vier Schiffe): Schaluppe 1/1/1, Fregatte 3/3/3, Leviathan 5/5/5 auf Begleiter-Plätzen, Brigg 2/2/2 im Hafen, alle mit Kapitän und Matrosen', () => {
    const a = emptyArmada(), r = starterRoster(4, 6);
    const { host } = fakeHost(a, r, 0);
    const f = new FleetCommand(host);
    expect(f.testArmada(() => adminSpareOfficer(r))).toMatch(/4 Schiffe/);
    expect(a.ships.map((s) => [s.cls, s.evo.hullTier, s.evo.sailTier, s.evo.cannonTier])).toEqual([[0, 1, 1, 1], [3, 3, 3, 3], [6, 5, 5, 5], [1, 2, 2, 2]]);
    for (const s of a.ships) {
      expect(r.officers.some((o) => o.ship === s.uid), s.name).toBe(true);
      expect(crewOf(r, s.uid).length, s.name).toBeGreaterThan(0);
    }
    expect(a.ships.filter((s) => s.status === 'escort')).toHaveLength(3);
    // zweiter Druck: sie steht schon, kein fünftes Schiff; ein verkauftes Schiff kommt einzeln zurück
    expect(f.testArmada(() => adminSpareOfficer(r))).toMatch(/steht schon: 4 Schiffe/);
    expect(a.ships).toHaveLength(4);
    a.ships.splice(a.ships.findIndex((s) => s.name === 'Nebelhorn'), 1);
    expect(f.testArmada(() => adminSpareOfficer(r))).toMatch(/^1 Schiff in die Armada/);
    expect(a.ships).toHaveLength(4);
  });

  it('das Fenster bietet alle Werkzeuge aus dem Brief (Enter-Übersicht bleibt)', () => {
    // 6.0: Bereich „Flotte, Gacha & UI“ des Master-Admins; die Vorräte sind zwei Knöpfe (500 000 Gold und 100 Briefe, 500 Hartholz)
    const m = src('src/ui/masterAdmin.ts');
    for (const label of [
      'Flotte, Gacha &amp; UI', '+500 000 Gold &amp; +100 Kaperbriefe', '+500 Hartholz', 'Test: Mythische Gacha-Zeremonie sofort auslösen (inkl. Siegel-Durchbruch)',
      'Test-Armada spawnen', 'Schaluppe 1/1/1, Fregatte 3/3/3, Leviathan 5/5/5 mit Kapitänen und Matrosen', 'Alle laufenden Expeditionen sofort abschließen',
      'Multiplayer-Schiffs-Simulator', '(Regel 4−N)', '[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => pickChip(\'sim\'', 'Test: Enter-Übersicht öffnen',
    ]) expect(m, label).toContain(label.replace(/&amp;/g, m.includes(label) ? '&amp;' : '&'));
    // 6.0: `btn(text, aktion)` maskiert die Beschriftung selbst; jede Handlung ist weiter verdrahtet
    for (const a of ['riches', 'wood', 'mythic', 'armada', 'finish']) { expect(m, a).toContain(`'${a}'`); expect(m, a).toMatch(new RegExp(`\\b${a}: \\(`)); }
  });
});

describe('5.0b Leitplanken der Oberfläche', () => {
  const NEW = ['src/ui/nauticArt.ts', 'src/ui/portraitRenderer.ts', 'src/ui/nautical/parts.ts', 'src/ui/nautical/people.ts', 'src/ui/nautical/signs.ts', 'src/ui/harborScreens.ts', 'src/ui/armadaScreens.ts', 'src/ui/crewScreens.ts', 'src/ui/boardingScreen.ts',
    'src/fleet/fleetSound.ts', 'src/fleet/fleetCommand.ts', 'src/fleet/fleetRules.ts', 'src/fleet/fleetData.ts', 'src/fleet/fleetFormation.ts'];

  it('kein WebGL, keine Shader, keine Morph-Ziele, keine Texturen, keine Bezahldienste in den neuen Modulen', () => {
    for (const f of NEW) {
      const s = src(f);
      expect(s, f).not.toMatch(/ShaderMaterial|onBeforeCompile|new (Mesh|Texture|CanvasTexture|DataTexture)\b|morphAttributes|from 'three'/);
      expect(s, f).not.toMatch(/meshy|elevenlabs/i);
      expect(s, f).not.toMatch(/fetch\(|\.ogg|\.mp3|\.wav/);
    }
  });

  it('das Nautik-Stylesheet nutzt nur Inline-SVG (Daten-URIs), keine Bilddateien, keinen Weichzeichner auf dem Fenster', () => {
    const css = src('src/ui/css/crew.css');
    // eingebettete Verweise im SVG selbst (url(%23id)) zählen nicht
    for (const m of css.matchAll(/url\(\s*["']?([^"')]*)/g)) expect(m[1].startsWith('data:image/svg+xml') || m[1].startsWith('%23'), m[1].slice(0, 40)).toBe(true);
    const card = css.slice(css.indexOf('.card.aaa.crew-desk {'), css.indexOf('}', css.indexOf('.card.aaa.crew-desk {')));
    // das Siegel-Overlay ist position: fixed im Fenster: keine CSS-Eigenschaft transform/filter am Fenster selbst (SVG-Attribute in Daten-URIs zählen nicht)
    expect(card).not.toMatch(/^\s*(backdrop-filter|transform|filter)\s*:/m);
    // Anti-Excel: dunkler Grund (Mahagoni/Schiefer), Messing-Rahmen; Pergament nur für Briefe, Siegel und Plaketten. Seit 6.0 trägt ihn das
    // Designsystem für ALLE Fenster (`.nt-window, .aaa-surface`) statt nur für den Kartentisch: Holz-Textur, Rahmen, dunkle Grundtöne.
    const theme = src('src/ui/css/nauticalTheme.css'), tokens = src('src/ui/css/tokens.css');
    const win = theme.slice(theme.indexOf('.nt-window, .aaa-surface {'), theme.indexOf('}', theme.indexOf('.nt-window, .aaa-surface {')));
    expect(win).toMatch(/var\(--nt-mat-oak\)/);
    expect(win).not.toMatch(/^\s*(backdrop-filter|transform|filter)\s*:/m);
    expect(theme).toMatch(/\.nt-window::before, \.aaa-surface\.orn::before \{[^}]*var\(--nt-art-frame\)/);
    for (const t of ['--nt-oak-0', '--nt-oak-1', '--nt-oak-2', '--nt-slate-0']) {
      const hex = new RegExp(`${t}: #([0-9a-f]{6})`).exec(tokens)?.[1] ?? 'ffffff';
      expect(Math.max(...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))), `${t} ist dunkel`).toBeLessThan(0x24);
    }
    // Goldglanz beim Überfahren und fühlbares Einrasten beim Drücken: für jeden Knopf des Designsystems
    expect(theme).toMatch(/\.nt-btn\.nt-btn\.nt-btn:not\(:disabled\):hover::after[^{]*\{[^}]*animation: nt-sheen/);
    expect(theme).toMatch(/@keyframes nt-sheen/);
    expect(theme).toMatch(/\.nt-btn\.nt-btn\.nt-btn:not\(:disabled\):active[^{]*\{[^}]*translateY\(2px\)/);
  });

  it('Porträt-Medaillons: Zeichenflächen-Cache unter 2 MB', () => {
    expect(PORTRAIT_BUDGET).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it('Messing-Klick beim Drücken (WebAudio), die F1 – F5-Leiste behält ihr Messing', () => {
    // 6.0: der Klang beim Drücken sitzt einmal für alle Fenster in ui/nautical/index.ts (main.ts schaltet ihn ein), nicht mehr nur am Kartentisch
    const nt = src('src/ui/nautical/index.ts');
    expect(nt).toMatch(/addEventListener\('pointerdown'[\s\S]{0,300}nauticalSound\([\s\S]{0,120}'latch'\)/);
    expect(nt).toMatch(/PRESS =[^;]*button/);
    expect(src('src/main.ts')).toMatch(/installNautical\(/);
    expect(src('src/ui/nautical/sounds.ts')).not.toMatch(/new (window\.)?(webkit)?AudioContext|new Audio\(/);
    const css = src('src/ui/css/crew.css');
    expect(css).toMatch(/\.hud-orders \{ display: flex; flex-direction: column;/);
    expect(css).toMatch(/\.cap-crew \.cc-alert \{[^}]*color: #9c1426/);
  });
});
