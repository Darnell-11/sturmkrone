// 6.0 · Phase 5.2: Raid-Katalog, kleine Überfälle, Landungstruppe (Kampfmodell), Bombardement, Mörser, Beute, Tribut-Kasse, Trophäen-Offiziere
import { describe, expect, it } from 'vitest';
import { REGIONS } from '../src/data/regions';
import { FIGHT_MODEL, HULL_HP_K, NAVAL_FIGHT_MODEL, hullArmorOf, mitigation, playerNavalDps } from '../src/data/balanceConfig';
import { SHIP_CLASSES } from '../src/data/ships';
import { OFFICER_BY_ID } from '../src/crew/crewOfficers';
import { emptyRoster, grantOfficer, newSailor, postedOfficers } from '../src/crew/crewRules';
import type { CrewRoster } from '../src/crew/crewTypes';
import { buildBlueprints, walkOf } from '../src/world/islandBlueprint';
import { IslandGround, shelfOf, type WalkIsland } from '../src/world/islandGround';
import { RAID_R, buildRaidLayout } from '../src/raid/raidLayout';
import { FACTION_IDS } from '../src/data/factions';
import { KAISER_IDS } from '../src/data/kaiserIslands';
import { BIG_RAIDS, RAID_BY_ID, RAID_CATALOG, SMALL_RAIDS, SPOILS, holderOf, lootPreview, raidOpen, raidOrder, raidView, type RaidWorldInfo } from '../src/raid/raidCatalog';
import { OUTPOST, findOutpostSpot, highestTower, siteOfKaiser } from '../src/raid/raidSites';
import {
  SKIRMISH, abortSkirmish, enterYard, hitTower, leaveYard, newSkirmish, openChest, seaClear, skirmishActive, skirmishFoeDown, skirmishGoal, skirmishGuardDown, skirmishPlan, stepSkirmish,
  SEA_DUEL, SEA_GRADES, seaGradeOf, stepYard, towersFire, waveSpawned, type SkirmishEvent, type SkirmishState,
} from '../src/raid/skirmish';
import { LAND, LAND_ROLES, LAND_SKILLS, basicHit, landHurt, landPlan, landPower, landShareOf, landSlots, landSplit, partyLeaves, PARTY_AWAY, rejoinIndex, skillHit } from '../src/raid/landingRules';
import { PACE_SPEED, healAmount, landUp, newLandUnit, stepLanding, type LandAct, type LandFoe, type LandLeader, type LandSense, type LandUnit } from '../src/raid/landingAi';
import { BOMBARD, MORTAR, bombardAim, bombardBlock, mortarHits, newBombard, newMortars, startBombard, stepBombard, stepMortars, type BombardEvent } from '../src/raid/bombardment';
import { KASSE_CAP, TROPHY_MILESTONES, cleanRaidSave, depositTribute, emptyKasse, emptyRaidSave, grantTrophies, smallRecord, trophyProgress } from '../src/raid/raidSave';
import { applySpoils, countWin, rollBig, rollSmall, smallRest } from '../src/raid/raidSpoils';
import { raidTribute, siegeScene } from '../src/core/raidView';
import { RAID_BOSSES } from '../src/raid/raidBosses';
import { aimSpot, spotInFan } from '../src/naval/aimSpot';
import { OCCUPATION } from '../src/raid/occupation';

import type { CrewRarity } from '../src/crew/crewTypes';

const DEFS = REGIONS.flatMap((r) => r.islands);
const defOf = (id: string) => DEFS.find((d) => d.id === id)!;
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const seq = (seed = 1) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

const info = (o: Partial<RaidWorldInfo> = {}): RaidWorldInfo => ({
  now: 1000, level: 20, discovered: () => true, owner: () => 'england', friendly: () => false, marineStanding: 0, conquest: () => null, kaiserRest: () => 0,
  small: () => ({ readyAt: 0, wins: 0 }), active: null, ...o,
});

/** Volle Besatzung: fünf Offiziere (je Posten einer) auf Posten, zwei Matrosen; Klasse mit fünf Plätzen */
function fullCrew(): CrewRoster {
  const r = emptyRoster(7);
  for (const id of ['darian', 'orlin', 'esme', 'alva', 'runa']) grantOfficer(r, id);
  r.officers.forEach((o, i) => { r.posts[i] = o.uid; });
  for (let i = 0; i < 4; i++) r.sailors.push(newSailor(r));
  return r;
}

describe('Raid-Katalog', () => {
  it('jeder Eintrag zeigt auf eine echte Insel, Kennungen sind eindeutig, Stufen und Dauer passen zur Größe', () => {
    expect(new Set(RAID_CATALOG.map((e) => e.id)).size).toBe(RAID_CATALOG.length);
    for (const e of RAID_CATALOG) {
      expect(defOf(e.islandId), e.id).toBeTruthy();
      expect(e.skulls).toBeGreaterThanOrEqual(1);
      expect(e.skulls).toBeLessThanOrEqual(5);
      expect(e.captain.length).toBeGreaterThan(2);
    }
    expect(SMALL_RAIDS.length).toBeGreaterThanOrEqual(20);
    expect(BIG_RAIDS.length).toBeGreaterThanOrEqual(10);
    for (const kind of ['schmuggler', 'wachposten', 'handel'] as const) expect(SMALL_RAIDS.filter((e) => e.kind === kind).length, kind).toBeGreaterThanOrEqual(4);
    expect(BIG_RAIDS.filter((e) => e.kind === 'kaiser')).toHaveLength(5);
  });

  it('Zustand: unentdeckt, Ruhezeit, laufend, gesperrt und bereit werden in dieser Reihenfolge unterschieden', () => {
    const e = SMALL_RAIDS[0];
    expect(raidView(e, info({ discovered: () => false })).status).toBe('unentdeckt');
    const rest = raidView(e, info({ small: () => ({ readyAt: 1600, wins: 2 }) }));
    expect(rest.status).toBe('ruhe'); expect(rest.rest).toBe(600); expect(rest.text).toContain('10 min'); expect(rest.wins).toBe(2);
    expect(raidView(e, info({ active: e.islandId })).status).toBe('laeuft');
    expect(raidOpen(raidView(e, info()))).toBe(true);
    expect(raidView(RAID_CATALOG.find((x) => x.kind === 'kaiser')!, info({ kaiserRest: () => 120 })).status).toBe('ruhe');
  });

  it('eine befreundete Macht wird nie überfallen: ihren Außenposten halten dann Freibeuter', () => {
    const e = SMALL_RAIDS.find((x) => x.kind === 'wachposten')!;
    expect(holderOf(e, { owner: () => 'england', friendly: () => false })).toBe('england');
    expect(holderOf(e, { owner: () => 'england', friendly: () => true })).toBeNull();
  });

  it('Sortierung: bereite Ziele der eigenen Stufe stehen vor zu schweren und ruhenden', () => {
    const w = info({ level: 12 }), views = SMALL_RAIDS.map((e) => raidView(e, w)).sort((a, b) => raidOrder(a, b, 12));
    expect(Math.abs(views[0].entry.level - 12)).toBeLessThanOrEqual(4);
    const sleeping = raidView(SMALL_RAIDS[0], info({ small: () => ({ readyAt: 9999, wins: 0 }) }));
    expect(raidOrder(sleeping, views[views.length - 1], 12)).toBeGreaterThan(0);
  });

  it('Beute-Vorschau nennt bei Festungen Kaperbriefe, Schmuck und Ausrüstung', () => {
    const icons = lootPreview(BIG_RAIDS[0]).map((l) => l.icon);
    for (const i of ['gold', 'brief', 'schmuck', 'ausruestung'] as const) expect(icons).toContain(i);
  });
});

describe('Platz der Außenposten', () => {
  const G = new IslandGround(), bps = buildBlueprints(DEFS, REGIONS);
  const probe = (id: string, clear: (x: number, z: number, m: number) => number = (_x, _z, m) => m) => {
    const bp = bps.find((b) => b.id === id)!, w = walkOf(bp);
    const keepOut = bp.piers.flatMap((p) => Array.from({ length: 6 }, (_, i) => ({ x: p.ax + ((p.bx - p.ax) * i) / 5 - bp.x, z: p.az + ((p.bz - p.az) * i) / 5 - bp.z, r: 24 })));
    return { w, P: { height: (x: number, z: number) => G.islandHeight(w, x + bp.x, z + bp.z), clear, keepOut } };
  };

  it('jede der Überfall-Inseln hat einen ebenen Platz über dem Wasser mit Strand und zwei Türmen – und immer denselben', () => {
    for (const e of SMALL_RAIDS) {
      const { w, P } = probe(e.islandId), s = findOutpostSpot(defOf(e.islandId), w.coast, P, hash(e.id));
      expect(s, e.id).toBeTruthy();
      expect(P.height(s!.x, s!.z), e.id).toBeGreaterThan(0.9);
      for (const k of P.keepOut) expect(Math.hypot(k.x - s!.x, k.z - s!.z)).toBeGreaterThanOrEqual(k.r + OUTPOST.r);
      for (const t of s!.towers) expect(P.height(t.x, t.z), e.id).toBeGreaterThan(0);
      expect(Math.hypot(s!.beach.x - s!.x, s!.beach.z - s!.z)).toBeGreaterThan(OUTPOST.r);
      expect(findOutpostSpot(defOf(e.islandId), w.coast, P, hash(e.id))).toEqual(s);
    }
  }, 30000);

  it('ein Fels in der Gasse vom Strand zum Tor verdrängt den Posten an eine freie Stelle', () => {
    const id = 'sturmklippe', d = defOf(id), a = probe(id), free = findOutpostSpot(d, a.w.coast, a.P, 5)!;
    const l = Math.hypot(free.x, free.z), k = (l + OUTPOST.r) / l, rock = { x: free.x * k, z: free.z * k, r: 3 };
    const b = probe(id, (x, z, m) => Math.min(m, Math.hypot(rock.x - x, rock.z - z) - rock.r));
    const s = findOutpostSpot(d, b.w.coast, b.P, 5)!, ux = Math.sin(s.yaw), uz = Math.cos(s.yaw);
    for (let q = OUTPOST.r * 0.55; q < 22; q += 2) expect(Math.hypot(rock.x - (s.x + ux * q), rock.z - (s.z + uz * q)) - rock.r).toBeGreaterThan(1.5);
  });

  it('Kaiser-Bastionen liefern Landeplatz, Batterien, Mörser, Kampfplatz und Flagge als Daten', () => {
    for (const e of BIG_RAIDS.filter((x) => x.kind === 'kaiser')) {
      const s = siteOfKaiser(e.islandId)!;
      expect(s.landings.length, e.id).toBeGreaterThan(0);
      expect(s.batteries.filter((b) => b.main).length).toBe(2);
      expect(s.mortars.length).toBe(2);
      expect(s.arena.r).toBeGreaterThan(8);
      expect(s.flag.h).toBeGreaterThan(5);
    }
  });

});

describe('Kleine Überfälle: Zustandsmaschine', () => {
  const make = (skulls: 1 | 2 | 3 | 4 | 5 = 2) => {
    const log: SkirmishEvent[] = [], plan = skirmishPlan({ skulls, kind: 'wachposten', level: 1 + skulls * 4 }), s = newSkirmish('x', plan);
    return { s, plan, log, emit: (e: SkirmishEvent) => { log.push(e); } };
  };
  const phases = (log: SkirmishEvent[]) => log.filter((e) => e.type === 'phase').map((e) => (e as { phase: string }).phase);

  it('läuft See → Landung → Sturm → Hauptmann → Beute → Sieg; jede Welle erst, wenn die vorige fast steht', () => {
    const { s, plan, log, emit } = make();
    expect(skirmishActive(s)).toBe(false);
    hitTower(s, 0, 1, 'a', emit);
    expect(s.phase).toBe('see');
    expect(towersFire(s, false)).toBe(true); expect(towersFire(s, true)).toBe(false);
    hitTower(s, 0, 1e6, 'a', emit); hitTower(s, 1, 1e6, 'b', emit);
    expect(s.phase).toBe('see');
    for (let i = 0; i < plan.guards; i++) skirmishGuardDown(s, emit);
    expect(seaClear(s)).toBe(true); expect(s.phase).toBe('landung');
    enterYard(s, emit);
    for (let w = 0; w < plan.waves.length; w++) {
      expect(s.wave).toBe(w);
      const n = plan.waves[w].kinds.length;
      waveSpawned(s, n);
      stepYard(s, n, 2, emit); expect(s.wave).toBe(w);
      stepYard(s, 3, 0, emit); expect(s.wave).toBe(w);
      for (let i = 0; i < n; i++) skirmishFoeDown(s, 'a', emit);
      stepYard(s, 0, 0, emit);
    }
    expect(s.phase).toBe('hauptmann');
    expect(openChest(s, emit)).toBe(false);
    skirmishFoeDown(s, 'a', emit, true);
    expect(s.phase).toBe('beute');
    expect(openChest(s, emit)).toBe(true); expect(openChest(s, emit)).toBe(false);
    expect(phases(log)).toEqual(['see', 'landung', 'sturm', 'hauptmann', 'beute', 'sieg']);
    expect(s.part.a.towers).toBeGreaterThan(0); expect(s.part.b.towers).toBeGreaterThan(0);
    expect(s.foesDown).toBe(s.foesTotal);
  });

  it('wer sich an Land schleicht, überspringt die Seeschlacht', () => {
    const { s, log, emit } = make();
    enterYard(s, emit);
    expect(s.phase).toBe('sturm'); expect(phases(log)).toEqual(['sturm']);
  });

  it('Rückzug vom Strand: die Garnison sammelt sich neu, Türme und Wachschiffe bleiben besiegt', () => {
    const { s, plan, emit } = make();
    hitTower(s, 0, 1e6, 'a', emit); hitTower(s, 1, 1e6, 'a', emit);
    for (let i = 0; i < plan.guards; i++) skirmishGuardDown(s, emit);
    enterYard(s, emit); waveSpawned(s, 4);
    expect(leaveYard(s, emit)).toBe(true);
    expect(s.phase).toBe('landung'); expect(s.wave).toBe(-1); expect(s.towers.every((h) => h === 0)).toBe(true);
    enterYard(s, emit); expect(s.wave).toBe(0);
  });

  it('kein Softlock: aus jeder Phase führt Wegsegeln oder ein verlorenes Schiff in den Ruhezustand zurück, danach beginnt alles von vorn', () => {
    const until: ((s: SkirmishState, e: (x: SkirmishEvent) => void) => void)[] = [
      (s, e) => { hitTower(s, 0, 5, 'a', e); },
      (s, e) => { enterYard(s, e); },
      (s, e) => { enterYard(s, e); s.wave = s.waves - 1; stepYard(s, 0, 0, e); },
      (s, e) => { enterYard(s, e); s.wave = s.waves - 1; stepYard(s, 0, 0, e); skirmishFoeDown(s, 'a', e, true); },
    ];
    for (const go of until) {
      const { s, emit } = make(3);
      go(s, emit);
      expect(skirmishActive(s)).toBe(true);
      for (let t = 0; t < SKIRMISH.leaveFor + 1; t++) stepSkirmish(s, SKIRMISH.leaveAt + 10, 1, emit);
      expect(s.phase).toBe('ruhe'); expect(s.towers).toEqual([s.towerMax, s.towerMax]); expect(s.guardsDown).toBe(0); expect(s.captain).toBe('wartet');
      go(s, emit); abortSkirmish(s, 'schiff', emit); expect(s.phase).toBe('ruhe');
    }
  });

  it('kurz weg ist kein Abbruch, der Zustand ist JSON und jede Phase nennt ein Ziel', () => {
    const { s, emit } = make();
    hitTower(s, 0, 5, 'a', emit);
    for (let i = 0; i < 10; i++) stepSkirmish(s, 2000, 1, emit);
    stepSkirmish(s, 100, 1, emit);
    expect(s.awayT).toBe(0); expect(s.phase).toBe('see');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    for (const p of ['ruhe', 'see', 'landung', 'sturm', 'hauptmann', 'beute', 'sieg'] as const) expect(skirmishGoal({ ...s, phase: p }).length).toBeGreaterThan(8);
  });

  it('mehr Totenköpfe und mehr Kapitäne bringen eine stärkere Garnison', () => {
    const heads = (k: 1 | 2 | 3 | 4 | 5, n = 1) => skirmishPlan({ skulls: k, kind: 'wachposten', level: 10 }, n).waves.reduce((m, w) => m + w.kinds.length + w.squads.reduce((q, x) => q + x.heads, 0), 0);
    expect(heads(3)).toBeGreaterThan(heads(1));
    expect(heads(2, 4)).toBeGreaterThan(heads(2, 1));
    for (let i = 1; i < SEA_GRADES.length; i++) { expect(SEA_GRADES[i].towerHp).toBeGreaterThan(SEA_GRADES[i - 1].towerHp); expect(SEA_GRADES[i].towerDmg).toBeGreaterThan(SEA_GRADES[i - 1].towerDmg); }
    for (const e of SMALL_RAIDS) expect(skirmishPlan(e).towerHp).toBe(seaGradeOf(e.level).towerHp);
  });

  it('Seephase: ein Schiff passend zur Stufe legt beide Türme in rund einer Minute und behält gut die Hälfte des Rumpfs', () => {
    // Stufe des Postens → übliches Schiff (Klasse, Ausbaustufe) an dieser Stelle der Reise
    const usual: Record<number, [number, number]> = { 3: [0, 2], 7: [1, 2], 11: [2, 2], 16: [2, 3], 21: [3, 3] };
    for (const level of new Set(SMALL_RAIDS.map((e) => e.level))) {
      const [cls, evo] = usual[level], c = SHIP_CLASSES[cls], g = seaGradeOf(level);
      const aim = (SEA_DUEL.hit * SEA_DUEL.uptime) / (NAVAL_FIGHT_MODEL.hitRate * NAVAL_FIGHT_MODEL.uptime);
      const dps = playerNavalDps({ level, classTier: cls, rank: c.rank, cannonTier: evo, ports: c.can }, 0) * aim, each = g.towerHp / dps;
      const hull = c.hp * HULL_HP_K[evo - 1], hits = (each * 2 + each) / SKIRMISH.towerReload * SEA_DUEL.towerHit, lost = hits * g.towerDmg * (1 - mitigation(hullArmorOf(cls, evo), 3));
      expect(each * 2, `Stufe ${level}: Dauer`).toBeGreaterThan(38); expect(each * 2, `Stufe ${level}: Dauer`).toBeLessThan(80);
      expect(lost / hull, `Stufe ${level}: Rumpf`).toBeGreaterThan(0.25); expect(lost / hull, `Stufe ${level}: Rumpf`).toBeLessThan(0.6);
    }
  });
});

describe('Landungstruppe: Skalierung auf acht und Kampfmodell', () => {
  it('ein Ausflug aufs Wasser schickt die Truppe nicht fort: sie wartet am Ufer, erst an Deck holt sie das Beiboot', () => {
    expect(partyLeaves(PARTY_AWAY.aboard + 0.1, false)).toBe(true);
    expect(partyLeaves(PARTY_AWAY.aboard + 5, true)).toBe(false);
    expect(partyLeaves(PARTY_AWAY.water + 0.1, true)).toBe(true);
  });
  it('abgehängte Figuren treten nur nahe beim Kapitän wieder ein, nie in eine alte Spur am anderen Ende der Insel', () => {
    const lead = { x: 0, z: 0 }, cam = { x: 0, z: -5 };
    const spur = [{ x: 0, z: -6 }, { x: 1, z: -9 }, { x: 2, z: -12 }];
    expect(rejoinIndex(spur, lead, cam, false)).toBe(2); // der älteste Punkt hinter der Kamera
    expect(rejoinIndex([{ x: 0, z: 6 }], lead, cam, false)).toBe(-1); // im Bild: warten
    expect(rejoinIndex([{ x: 0, z: 6 }], lead, cam, true)).toBe(0); // weit abgehängt: jeder nahe Punkt
    expect(rejoinIndex([{ x: -340, z: -18 }, { x: -338, z: -20 }], lead, cam, true)).toBe(-1); // Spur vor der Rettung nach dem K.O.
  });
  it('Spieler und KI ergeben zusammen immer acht, gleichmäßig verteilt; acht Spieler brauchen keine KI', () => {
    for (let n = 1; n <= 8; n++) {
      let ai = 0; const shares: number[] = [];
      for (let i = 0; i < n; i++) { shares.push(landShareOf(n, i)); ai += shares[i]; }
      expect(n + ai).toBe(LAND.group);
      expect(landSlots(n)).toBe(ai);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
    }
    expect(landSplit(7)).toEqual({ officers: 5, sailors: 2 });
    expect(landSplit(0)).toEqual({ officers: 0, sailors: 0 });
    expect(landPlan(fullCrew(), 6, 0, { players: 8, index: 0 })).toHaveLength(0);
  });

  it('allein landen fünf Offiziere in fünf Rollen und zwei Enter-Matrosen; „Schiff bewachen“ lässt alle an Bord', () => {
    const p = landPlan(fullCrew(), 6, 0);
    expect(p.filter((u) => u.kind === 'offizier').map((u) => u.role).sort()).toEqual(['element', 'heiler', 'klinge', 'schuetze', 'tank']);
    expect(p.filter((u) => u.kind === 'matrose')).toHaveLength(2);
    expect(landPlan(fullCrew(), 6, 0, { mode: 'wache' })).toHaveLength(0);
  });

  it('Verwundete bleiben an Bord', () => {
    const r = fullCrew(), o = postedOfficers(r, 6)[0].o;
    o.woundedUntil = 999;
    expect(landPlan(r, 6, 0).some((u) => u.uid === o.uid)).toBe(false);
    expect(landPlan(r, 6, 1000).some((u) => u.uid === o.uid)).toBe(true);
  });

  it('die Truppe schließt die gemessene Lücke von rund 2,1×, ohne den Kapitän zu ersetzen', () => {
    // Alter Entwurf der Bosse: +10 % Angriff und fünf Mitkämpfer; seit 4.9.8c-7 fehlten beide
    const gap = 1.1 * (1 + 5 * FIGHT_MODEL.allyPerOfficer);
    expect(gap).toBeGreaterThan(2.0); expect(gap).toBeLessThan(2.4);
    const team = 1 + landPower(landPlan(fullCrew(), 6, 0));
    expect(team / gap).toBeGreaterThan(0.85); expect(team / gap).toBeLessThan(1.12);
    // Kapitän trägt weiter den größten Einzelanteil
    for (const u of landPlan(fullCrew(), 6, 0)) expect(u.share).toBeLessThan(0.4);
  });

  it('das Talent „Entern“ stärkt die Landkraft, bis zur Obergrenze', () => {
    const base = landPower(landPlan(fullCrew(), 6, 0)), k = (b: number) => landPower(landPlan(fullCrew(), 6, 0, { boarding: b })) / base;
    expect(k(0.2)).toBeCloseTo(1.2, 5);
    expect(k(3)).toBeCloseTo(1 + LAND.boardingCap, 5);
  });

  it('Grundangriff und Fähigkeiten zusammen ergeben genau den Anteil der Figur (keine doppelte Kraft)', () => {
    for (const u of landPlan(fullCrew(), 6, 0)) {
      const atk = 100, crit = 0.1, own = u.share;
      const dps = (basicHit(u, atk, crit) / LAND_ROLES[u.role].every + u.skills.reduce((n, id) => n + skillHit(u, id, atk, crit) / LAND_SKILLS[id].cd, 0)) * LAND.uptime;
      const captain = basicHit({ share: 1, role: 'klinge', skills: [] }, atk, crit) / LAND_ROLES.klinge.every * LAND.uptime;
      expect(dps / captain).toBeCloseTo(own, 5);
    }
  });

  it('Treffer: die Vorhut steckt am meisten weg, ein Schlag nimmt höchstens 30 %, der Kampfruf schützt', () => {
    const u = (role: LandUnit['role']) => ({ role, maxHp: 100, kind: 'offizier' as const });
    expect(landHurt(200, 1000, u('tank'))).toBeLessThan(landHurt(200, 1000, u('schuetze')));
    expect(landHurt(1e6, 1000, u('schuetze'))).toBe(30);
    expect(landHurt(200, 1000, u('tank'), { wall: true })).toBeLessThan(landHurt(200, 1000, u('tank')));
    expect(landHurt(0, 1000, u('tank'))).toBe(0);
  });
});

describe('Landungstruppe: Verhalten', () => {
  const foe = (id: string, x: number, z: number, o: Partial<LandFoe> = {}): LandFoe => ({ id, x, z, r: 0.5, rank: 1, hpK: 1, casting: false, shield: false, on: null, ranged: false, high: false, ...o });
  const sense = (foes: LandFoe[], L: Partial<LandLeader> = {}, danger: LandSense['danger'] = () => -1): LandSense => ({
    leader: { entityId: 'cap', x: 0, z: 0, yaw: 0, alive: true, hpK: 1, ill: false, moving: false, ...L }, foes, foeN: foes.length, danger, rnd: seq(3),
  });
  const team = () => landPlan(fullCrew(), 6, 0).map((p, i) => newLandUnit(p, i, (i % 2 ? 1 : -1) * 2, 0, -2 - i * 0.4, 0));
  const run = (us: LandUnit[], S: LandSense, sec: number, on?: (a: LandAct) => void) => {
    for (let t = 0; t < sec; t += 1 / 30) {
      stepLanding(us, S, 1 / 30, (a) => on?.(a));
      for (const u of us) { const dx = u.wantX - u.x, dz = u.wantZ - u.z, d = Math.hypot(dx, dz), k = u.pace && d > 0.01 ? Math.min(1, PACE_SPEED[u.pace] / 30 / d) : 0; u.x += dx * k; u.z += dz * k; }
    }
  };

  it('Dachschützen: Nahkämpfer rennen nicht gegen die Hauswand, Schützen und Elementare nehmen sie aufs Korn', () => {
    const us = team(), S = sense([foe('dach', 0, 16, { ranged: true, high: true })]), shots = new Set<string>();
    run(us, S, 5, (a) => { if (a.act === 'grund') shots.add(a.unit.role); });
    for (const u of us) if (LAND_ROLES[u.role].reach < 5) { expect(u.target, u.role).toBeNull(); expect(u.state, u.role).toBe('folgen'); }
    expect(shots.has('schuetze') || shots.has('element')).toBe(true);
  });
  it('Vorhut und Klingen gehen vor, Schützen, Elementare und Feldscher halten Abstand', () => {
    const us = team(), S = sense([foe('a', 0, 14, { rank: 3, r: 1 })]);
    run(us, S, 6);
    const d = (u: LandUnit) => Math.hypot(u.x, u.z - 14);
    for (const u of us) if (LAND_ROLES[u.role].reach < 5) expect(d(u), u.role).toBeLessThan(4.5); else expect(d(u), u.role).toBeGreaterThan(6);
  });

  it('weicht angekündigten Flächen aus, bevor sie einschlagen', () => {
    const us = team(), S = sense([], {}, (x, z, r, out) => { const d = Math.hypot(x, z); if (d > 6 + r) return -1; out.x = (x / (d || 1)) * 8; out.z = (z / (d || 1)) * 8; return 1.4; });
    run(us, S, 1.4);
    for (const u of us) expect(Math.hypot(u.x, u.z), u.role).toBeGreaterThan(5.9);
  });

  it('Rollen handeln: der Feldscher heilt den verletzten Kapitän, die Vorhut zieht Gegner auf sich und unterbricht den Hauptmann', () => {
    const us = team(), acts = new Set<string>();
    run(us, sense([foe('h', 0, 5, { rank: 2, casting: true, on: 'cap', shield: true }), foe('b', 1, 5.5, { on: 'cap' }), foe('c', -1, 5, { on: 'cap' })], { hpK: 0.4 }), 14, (a) => { acts.add(`${a.unit.role}:${a.act}`); });
    expect(acts).toContain('heiler:verband');
    expect(acts).toContain('tank:spott');
    expect([...acts].some((a) => a === 'tank:schildstoss' || a === 'klinge:panzerbrecher')).toBe(true);
    expect([...acts].filter((a) => a.endsWith(':grund')).length).toBeGreaterThanOrEqual(4);
  });

  it('niemand stirbt: wer fällt, kniet und wird vom Beiboot geholt; ohne Gegner folgt die Truppe und klebt nicht am Kapitän', () => {
    const us = team();
    us[0].hp = 0;
    run(us, sense([]), 0.2);
    expect(us[0].state).toBe('kniet'); expect(landUp(us[0])).toBe(false);
    run(us, sense([], { x: 0, z: 40, moving: false }), 16);
    expect(us[0].state).toBe('fort');
    for (const u of us.slice(1)) { const d = Math.hypot(u.x, u.z - 40); expect(d).toBeLessThan(12); expect(d).toBeGreaterThan(0.9); }
    expect(healAmount('verband', null, 1)).toBeGreaterThan(0);
  });
});

describe('Küsten-Bombardement und Mörser', () => {
  it('Horn, Salve, Einschläge im Kreis, 45 s Abklingzeit', () => {
    const s = newBombard(), log: [BombardEvent, number, number][] = [];
    expect(bombardBlock(s, { shipAfloat: true, shipDist: 100 })).toBe('');
    startBombard(s, 'cap', 50, 20, 2, seq());
    const n = s.shells.length;
    expect(n).toBe(BOMBARD.shells + 2 * BOMBARD.perEscort);
    for (let t = 0; t < 6; t += 1 / 60) stepBombard(s, 1 / 60, (e, x, z) => log.push([e, x, z]));
    expect(log[0][0]).toBe('horn');
    expect(log[1][0]).toBe('salve');
    const hits = log.filter((l) => l[0] === 'einschlag');
    expect(hits).toHaveLength(n);
    for (const h of hits) expect(Math.hypot(h[1] - 50, h[2] - 20)).toBeLessThanOrEqual(BOMBARD.r);
    expect(log[log.length - 1][0]).toBe('ende');
    expect(bombardBlock(s, { shipAfloat: true, shipDist: 100 })).toBe('laedt');
    stepBombard(s, BOMBARD.cooldown, () => {});
    expect(bombardBlock(s, { shipAfloat: true, shipDist: 100 })).toBe('');
    expect(bombardBlock(s, { shipAfloat: false, shipDist: 100 })).toBe('schiff');
    expect(bombardBlock(s, { shipAfloat: true, shipDist: BOMBARD.reach + 1 })).toBe('fern');
  });

  it('der Zielkreis rastet auf die dichteste Gruppe im Blickfeld ein und nie auf die eigenen Füße', () => {
    const out = { x: 0, z: 0 };
    bombardAim(0, 0, 0, [], out);
    expect(out.z).toBeCloseTo(BOMBARD.ahead);
    bombardAim(0, 0, 0, [{ x: 1, z: 30 }, { x: 2, z: 31 }, { x: -1, z: 29 }, { x: 8, z: 18 }, { x: 0, z: 3 }], out);
    expect(out.z).toBeGreaterThan(28);
    bombardAim(0, 0, 0, [{ x: 0, z: -20 }], out);
    expect(out.z).toBeCloseTo(BOMBARD.ahead);
  });

  it('Mörser warnen jeden Wurf mit der vollen Flugzeit an; wer Fahrt aufnimmt und dreht, entkommt, wer still liegt, wird getroffen', () => {
    const run = (move: (t: number) => { x: number; z: number; vx: number; vz: number; h: number }) => {
      const m = newMortars([{ id: 'a', x: 0, z: 300, min: 100, range: 600, dmg: 90, reload: 11, radius: 15 }]);
      let hits = 0, shots = 0, warn = Infinity; const rnd = seq(9);
      for (let t = 0; t < 120; t += 1 / 30) {
        const p = move(t);
        stepMortars(m, [{ id: 's', x: p.x, z: p.z, vx: p.vx, vz: p.vz, r: 8 }], 1 / 30, rnd, (e, q) => {
          if (e === 'wurf') { shots++; warn = Math.min(warn, q.T); } else if (mortarHits(q, { x: p.x, z: p.z, heading: p.h, L: 34, W: 9 })) hits++;
        });
      }
      return { hits, shots, warn };
    };
    const still = run(() => ({ x: 0, z: 0, vx: 0, vz: 0, h: 0 }));
    const weave = run((t) => { const h = Math.sin(t * 0.5) * 1.3 + 1.57; return { x: Math.cos(t * 0.25) * 60, z: Math.sin(t * 0.25) * 60, vx: -Math.sin(t * 0.25) * 15, vz: Math.cos(t * 0.25) * 15, h }; });
    expect(still.warn).toBe(MORTAR.flight);
    expect(still.shots).toBeGreaterThanOrEqual(8);
    expect(still.hits / still.shots).toBeGreaterThan(0.6);
    expect(weave.hits / weave.shots).toBeLessThan(still.hits / still.shots);
  });
});

describe('Beute, Kasse und Trophäen-Offiziere', () => {
  const RANK: Record<CrewRarity, number> = { gewoehnlich: 0, selten: 1, episch: 2, legendaer: 3, mythisch: 4 };
  const host = () => { const got = { gold: 0, xp: 0, wood: 0, supplies: 0, gear: 0 }; return { got, h: { gold: (n: number) => { got.gold += n; }, xp: (n: number) => { got.xp += n; }, wood: (n: number) => { got.wood += n; }, supplies: (n: number) => { got.supplies += n; }, gear: (r: readonly CrewRarity[]) => { got.gear += r.length; return r.map(() => 'Stück'); } } }; };

  it('Plündern: 3 bis 5 Kaperbriefe, Schmuck und Ausrüstung garantiert ab Episch; Flagge: weniger Gold', () => {
    for (const e of BIG_RAIDS) for (let seed = 1; seed < 25; seed++) {
      const s = rollBig(emptyRaidSave(seed), e, 'pluendern', true), f = rollBig(emptyRaidSave(seed), e, 'flagge', true);
      expect(s.letters).toBeGreaterThanOrEqual(3); expect(s.letters).toBeLessThanOrEqual(5);
      expect(s.trinkets.length + s.gear.length).toBeGreaterThanOrEqual(2);
      for (const r of [...s.trinkets, ...s.gear]) expect(RANK[r]).toBeGreaterThanOrEqual(2);
      expect(f.gold).toBeLessThan(s.gold);
      expect(f.gear).toHaveLength(0);
    }
  });

  it('kleine Überfälle: erster Sieg bringt sicher einen Brief, danach Ruhezeit und kleinere Truhe; derselbe Stand würfelt gleich', () => {
    const e = SMALL_RAIDS[3], a = emptyRaidSave(5), b = emptyRaidSave(5), first = rollSmall(a, e);
    expect(first).toEqual(rollSmall(b, e));
    expect(first.letters).toBe(1);
    countWin(a, e, { now: 100 });
    expect(smallRecord(a, e.id)).toEqual({ wins: 1, readyAt: 100 + smallRest(e.skulls) });
    expect(rollSmall(a, e).gold).toBeLessThan(first.gold);
    expect(SPOILS.small.repeat).toBeLessThan(1);
  });

  it('Gutschrift: jede Größe genau einmal, Schmuck und Briefe in die Crew', () => {
    const save = emptyRaidSave(2), r = fullCrew(), { got, h } = host(), e = BIG_RAIDS[0], s = rollBig(save, e, 'pluendern', true), letters = r.letters, tr = r.trinkets.length;
    const out = applySpoils(s, save, r, 6, h);
    expect(got.gold).toBe(s.gold); expect(got.gear).toBe(s.gear.length);
    expect(r.letters).toBe(letters + s.letters); expect(r.trinkets.length).toBe(tr + s.trinkets.length);
    expect(out.trinkets).toHaveLength(s.trinkets.length);
  });

  it('die Kasse ist gedeckelt und wird genau einmal geleert', () => {
    const s = emptyRaidSave();
    expect(depositTribute(s, { gold: 5000, holz: 10, nachschub: 6 })).toEqual({ gold: 5000, holz: 10, nachschub: 6 });
    depositTribute(s, { gold: 1e9, holz: 1e9, nachschub: 1e9 });
    expect(s.kasse).toEqual(KASSE_CAP);
    expect(emptyKasse(s)).toEqual(KASSE_CAP);
    expect(emptyKasse(s)).toEqual({ gold: 0, holz: 0, nachschub: 0 });
  });

  it('fünf Trophäen-Offiziere, je Posten einer, mit eigener Geschichte; jeder Meilenstein vergibt genau einmal', () => {
    const roles = TROPHY_MILESTONES.map((m) => OFFICER_BY_ID[m.officer].role);
    expect(new Set(roles).size).toBe(5);
    expect(new Set(TROPHY_MILESTONES.map((m) => m.story)).size).toBe(5);
    const s = emptyRaidSave(), r = emptyRoster(3), m = TROPHY_MILESTONES[0], e = SMALL_RAIDS[0];
    for (let i = 0; i < m.steps[0] - 1; i++) countWin(s, e, { now: 0 });
    expect(grantTrophies(s, r)).toHaveLength(0);
    countWin(s, e, { now: 0 });
    expect(grantTrophies(s, r)).toEqual([{ officer: m.officer, name: OFFICER_BY_ID[m.officer].name, stars: 1, fresh: true }]);
    expect(grantTrophies(s, r)).toHaveLength(0);
    expect(r.officers.filter((o) => o.def === m.officer)).toHaveLength(1);
    while (s.stats.small < m.steps[1]) countWin(s, e, { now: 0 });
    expect(grantTrophies(s, r)[0]).toMatchObject({ stars: 2, fresh: false });
    expect(r.officers.find((o) => o.def === m.officer)!.stars).toBe(2);
    expect(trophyProgress(s)[0]).toMatchObject({ stars: 2, next: m.steps[2] });
  });

  it('Batterien, makellose Siege und verschiedene Festungen zählen; dieselbe Festung zählt für die Sammlung nur einmal', () => {
    const s = emptyRaidSave(), e = BIG_RAIDS[0];
    countWin(s, e, { now: 0, batteries: 3, officersDown: 0, choice: 'flagge' });
    countWin(s, e, { now: 0, batteries: 2, officersDown: 1, choice: 'pluendern' });
    expect(s.stats).toMatchObject({ big: 2, batteries: 5, flawless: 1, flags: 1, plundered: 1 });
    expect(s.fallen).toEqual([e.id]);
  });

  it('Speicher: Müll wird bereinigt, ein gültiger Stand samt offener Wahl übersteht Speichern und Laden', () => {
    const s = emptyRaidSave(9);
    countWin(s, SMALL_RAIDS[2], { now: 50 });
    s.pending = { raidId: BIG_RAIDS[1].id, first: true, batteries: 3, down: 0 };
    depositTribute(s, { gold: 700, holz: 2, nachschub: 1 });
    expect(cleanRaidSave(JSON.parse(JSON.stringify(s)))).toEqual(s);
    const bad = cleanRaidSave({ small: { nix: { wins: 3 }, [SMALL_RAIDS[0].id]: { wins: -4, readyAt: 'x' } }, kasse: { gold: 9e9 }, fallen: ['nix', 3], trophies: { nix: 4 }, pending: { raidId: 'nix' }, stats: null });
    expect(bad.small).toEqual({ [SMALL_RAIDS[0].id]: { wins: 0, readyAt: 0 } });
    expect(bad.kasse.gold).toBe(KASSE_CAP.gold); expect(bad.fallen).toEqual([]); expect(bad.trophies).toEqual({}); expect(bad.pending ?? null).toBeNull();
    for (const raw of [null, undefined, 4, [], 'x']) expect(cleanRaidSave(raw).stats.small).toBe(0);
  });

  it('die Flagge weht auf dem höchsten Bauwerk, nie auf Zaun oder Baum', () => {
    const b = (x: number, top?: number, low?: number) => ({ x, z: 0, r: 1, top, low });
    expect(highestTower([b(1, 8), b(2, 21), b(3, 30, 1), b(4)] as never)).toEqual({ x: 2, y: 21, z: 0 });
    expect(highestTower([b(4)] as never)).toBeNull();
  });

  it('jeder Eintrag ist über seine Insel auffindbar', () => { for (const e of RAID_CATALOG) expect(RAID_BY_ID[e.id]).toBe(e); });
});

describe('Festung erobert und Endbosse', () => {
  it('das Siegesbild nennt Beute und Tribut; nach dem Neuladen bleibt die Wahl, nur Bilanz und Einzelstücke fehlen', () => {
    const e = RAID_BY_ID.albion, def = defOf('albion'), t = raidTribute(def, 1);
    const p: Parameters<typeof siegeScene>[1] = { raidId: 'albion', first: true, batteries: 3, down: 0 };
    const v = siegeScene(e, p, null, null, t);
    expect(v.name).toBe(e.name);
    expect(v.boss).toBe(e.captain);
    expect(v.tally).toBeNull();
    expect(v.loot).toEqual([]);
    expect(v.plunder.letters).toBe(`${SPOILS.big.letters[0]} bis ${SPOILS.big.letters[1]}`);
    expect(v.plunder.gold).toBeGreaterThan(siegeScene(e, { ...p, first: false }, null, null, t).plunder.gold);
    expect(v.tribute!.minutes).toBe(OCCUPATION.minutes);
    expect(v.tribute!.gold).toBeGreaterThan(0);
    expect(siegeScene(e, p, null, null, null).tribute).toBeNull();
  });

  it('drei Phasen bei 60 % und 25 %, ohne die Bosse stärker oder schwächer zu machen (Schaden über den Kampf gemittelt wie mit zwei Phasen)', () => {
    for (const B of Object.values(RAID_BOSSES)) {
      expect(B.def.phaseAt, B.name).toEqual([0.6, 0.25]);
      const [r2, r3] = B.def.rage!;
      const now = 0.4 + 0.35 * r2 + 0.25 * r2 * r3, before = 0.5 + 0.5 * 1.15;
      expect(Math.abs(now / before - 1), B.name).toBeLessThan(0.01);
      expect(B.phase3.length).toBeGreaterThan(8);
    }
  });
});

describe('Zielhilfe auf Türme und Batterien', () => {
  it('nimmt nur stehende Bauwerke im Fächer der Seite auf, das nächste zuerst', () => {
    const p = { x: 0, z: 0, heading: 0 }, near = aimSpot('t1', 90, 5, 6, 8), far = aimSpot('t2', 130, -10, 6, 8), left = aimSpot('t3', -80, 0, 6, 8), L = [far, near, left];
    expect(spotInFan(L, p, 1, 150)).toBe(near);
    expect(spotInFan(L, p, -1, 150)).toBe(left);
    near.alive = false;
    expect(spotInFan(L, p, 1, 150)).toBe(far);
    expect(spotInFan(L, p, 1, 100)).toBeNull();
    // quer voraus: nicht mehr im Fächer
    expect(spotInFan([aimSpot('t4', 20, 100, 6, 8)], p, 1, 150)).toBeNull();
  });

  /** Kürzester Abstand eines Bauwerks zu Wasser, auf dem ein Schiff der Breite `W` frei liegt */
  const toWater = (G: IslandGround, x: number, z: number, W: number): number => {
    for (let r = 8; r < 200; r += 4) for (let k = 0; k < 72; k++) { const a = (k / 72) * Math.PI * 2; if (G.shipClearance(x + Math.sin(a) * r, z + Math.cos(a) * r, W) >= 0.5) return r; }
    return 999;
  };
  // Schussweite der kleinsten Klasse: 75 m (naval.seaRange)
  it('jede Haupt-Seebatterie einer Belagerung liegt in Schussweite vom fahrbaren Wasser, auch für eine Schaluppe', () => {
    for (const f of FACTION_IDS) for (let seed = 1; seed <= 8; seed++) {
      const L = buildRaidLayout(f, seed * 7919, (seed * 0.8) % 6.28), G = new IslandGround();
      G.add({ x: 0, z: 0, r: RAID_R, beachY: 1.3, hillY: 1.2, coast: L.coast, hills: [], shelf: shelfOf(RAID_R), blockers: [] } as unknown as WalkIsland);
      for (const b of L.structures.filter((q) => q.kind === 'battery')) expect(toWater(G, b.x, b.z, 16), `${f} ${seed} ${b.label}`).toBeLessThan(62);
    }
  });

  it('die Ketten-Bastionen der Kaiser liegen in Schussweite vom fahrbaren Wasser', () => {
    const G = new IslandGround(); for (const b of buildBlueprints(DEFS, REGIONS)) G.add(walkOf(b));
    for (const id of KAISER_IDS) { const d = defOf(id), s = siteOfKaiser(id)!; for (const b of s.batteries) expect(toWater(G, d.x + b.x, d.z + b.z, 16), `${id} ${b.label}`).toBeLessThan(62); }
  });
});
