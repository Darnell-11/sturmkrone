// Landungstruppe (6.0, Phase 5.2): wer geht bei einem Raid oder Überfall mit an Land, in welcher Rolle und mit welchen Werten. Rein, ohne
// three.js, JSON-tauglich. Die Regel „die Crew kämpft nicht zu Fuß mit“ gilt nur noch außerhalb von Raids und Überfällen.
//
// Zielgruppe an Land = 8 Einheiten: allein der Kapitän + bis 5 Offiziere + 2 Enter-Matrosen, mit 2 – 7 Spielern anteilig weniger KI, zu acht keine.
// Kampfkraft: das Kampfmodell (`FIGHT_MODEL`) rechnet jeden Offizier mit 22 % des Kapitänsschadens und die Bosse sind auf eine Crew im Feld
// abgeglichen (`tests/economyBalance.test.ts`). Fünf Offiziere (5 × 0,22) und zwei Matrosen (2 × 0,105) ergeben 1,31 Kapitäne – genau die Lücke,
// um die ein Raid allein zu schwer war (1,1 × (1 + 5 × 0,22) = 2,31). Bosse werden dafür nicht angefasst.
import { FIGHT_MODEL, playerDps } from '../data/balanceConfig';
import { RARITY_INFO, rarityRank, type RailArchetype } from '../crew/crewData';
import { isWounded, officerMaxHp, postedOfficers, sailorMaxHp } from '../crew/crewRules';
import type { CrewRarity, CrewRoster, OfficerRole } from '../crew/crewTypes';

/** Rolle an Land */
export type LandRole = 'tank' | 'heiler' | 'schuetze' | 'element' | 'klinge';
export type LandMode = 'begleiten' | 'wache';

export const LAND = {
  /** Einheiten an Land (Spieler + KI) */
  group: 8,
  officers: 5,
  sailors: 2,
  /** Schadensanteil eines Matrosen am Kapitän (der eines Offiziers steht in `FIGHT_MODEL.allyPerOfficer`) */
  sailorShare: 0.105,
  /** Seltenheit und Stufe verschieben die Kampfkraft nur mäßig um den Mittelwert (Episch, Stufe 20 = 1) */
  rarityK: { gewoehnlich: 0.86, selten: 0.93, episch: 1, legendaer: 1.08, mythisch: 1.16 } as Record<CrewRarity, number>,
  levelK: 0.004, levelMid: 20,
  starK: 0.02,
  /** Die ganze Truppe bringt nie mehr als so viele Kapitäne (vor dem Talent „Entern“) */
  teamCap: 1.6,
  /** Höchster Aufschlag durch das Talent „Entern“ */
  boardingCap: 0.4,
  /** Anteil der Zeit, in der eine Figur wirklich zuschlägt (Wege, Ausweichen): je Treffer entsprechend mehr */
  uptime: 0.72,
  /** Kampfplatz um den Anführer (m): weiter weg wird nicht gekämpft */
  leash: 30,
  /** Aufprall-Takt der Verwundeten: so lange kniet ein Offizier, dann bringt ihn das Beiboot zum Schiff (s) */
  kneel: 6,
} as const;

/** So lange (s) bleibt die Truppe ohne ihren Kapitän an Land: steht er an Deck oder liegt am Boden, holt das Beiboot sie bald; draußen auf dem Wasser
 *  (Wasserlauf, Rückstoß über die Kante) warten sie am Ufer auf ihn */
export const PARTY_AWAY = { aboard: 2, water: 20 } as const;
export const partyLeaves = (awayT: number, onWater: boolean): boolean => awayT > (onWater ? PARTY_AWAY.water : PARTY_AWAY.aboard);

export interface RoleSpec {
  label: string;
  /** Anteil am Schaden der Truppe (Mittel der fünf Rollen = 1) */
  dps: number;
  /** Anteil des Schadens, der ankommt */
  take: number;
  /** Reichweite des Grundangriffs und Wunschabstand zum Gegner (m) */
  reach: number; keep: number;
  /** Takt des Grundangriffs (s) */
  every: number;
  /** Platz in der Aufstellung: vor (+) oder hinter (−) dem Kapitän */
  ahead: number;
}

export const LAND_ROLES: Record<LandRole, RoleSpec> = {
  tank: { label: 'Vorhut', dps: 0.8, take: 0.42, reach: 2.3, keep: 1.7, every: 1.25, ahead: 3.4 },
  klinge: { label: 'Brecher', dps: 1.25, take: 0.7, reach: 2.4, keep: 1.8, every: 1.05, ahead: 1.6 },
  schuetze: { label: 'Schütze', dps: 1.2, take: 0.85, reach: 21, keep: 12, every: 1.6, ahead: -3.4 },
  element: { label: 'Elementar', dps: 1.25, take: 0.85, reach: 17, keep: 10, every: 1.5, ahead: -2.8 },
  heiler: { label: 'Feldscher', dps: 0.5, take: 0.75, reach: 13, keep: 9, every: 1.9, ahead: -4.6 },
};

/** Posten an Bord → Rolle an Land */
export const ROLE_OF_POST: Record<OfficerRole, LandRole> = { enterer: 'tank', arzt: 'heiler', kanonier: 'schuetze', navigator: 'element', zimmermann: 'klinge' };

/** Fähigkeiten an Land: je Rolle zwei; die zweite ab Selten, Mythische schlagen mit beiden härter zu */
export type LandSkillId = 'spott' | 'schildstoss' | 'verband' | 'laeuterung' | 'salve' | 'sprengkugel' | 'lanze' | 'elementsturm' | 'panzerbrecher' | 'wirbel';
export interface LandSkillDef {
  id: LandSkillId; name: string; role: LandRole; cd: number;
  /** Anteil am Schaden der Figur, der in dieser Fähigkeit steckt (0 = keine Schadensfähigkeit) */
  share: number;
  /** Wirkradius (0 = ein Ziel) und Haltungsschaden */
  r: number; poise: number;
  /** Reichweite, aus der sie eingesetzt wird */
  reach: number;
  desc: string;
}
const K = (id: LandSkillId, name: string, role: LandRole, cd: number, share: number, r: number, poise: number, reach: number, desc: string): LandSkillDef => ({ id, name, role, cd, share, r, poise, reach, desc });
export const LAND_SKILLS: Record<LandSkillId, LandSkillDef> = {
  spott: K('spott', 'Kampfruf', 'tank', 12, 0, 11, 0, 11, 'Zieht alle Gegner im Umkreis auf sich und steht 4 s wie eine Mauer.'),
  schildstoss: K('schildstoss', 'Enterstoß', 'tank', 11, 0.25, 0, 42, 2.8, 'Bricht Schilde und unterbricht ausholende Gegner.'),
  verband: K('verband', 'Feldverband', 'heiler', 8, 0, 0, 0, 16, 'Heilt den am schwersten Verletzten der Truppe, auch den Kapitän.'),
  laeuterung: K('laeuterung', 'Läuterung', 'heiler', 24, 0, 8, 0, 12, 'Löst Fesseln, Gift und Brand und heilt alle im Lichtkreis.'),
  salve: K('salve', 'Drei-Lauf-Salve', 'schuetze', 9, 0.2, 0, 16, 22, 'Drei gezielte Schüsse auf ein Ziel.'),
  sprengkugel: K('sprengkugel', 'Sprengkugel', 'schuetze', 17, 0.2, 3.6, 24, 20, 'Eine Granate mitten in den Haufen.'),
  lanze: K('lanze', 'Elementarlanze', 'element', 9, 0.2, 1.8, 14, 17, 'Durchschlägt alles in einer Linie.'),
  elementsturm: K('elementsturm', 'Elementarsturm', 'element', 20, 0.25, 5, 26, 16, 'Feuer, Blitz, Frost, Blut oder Licht – je nach Meister.'),
  panzerbrecher: K('panzerbrecher', 'Panzerbrecher', 'klinge', 10, 0.25, 0, 46, 2.8, 'Ein Hammerschlag, der Haltung und Schild zertrümmert.'),
  wirbel: K('wirbel', 'Wirbelschlag', 'klinge', 15, 0.2, 3.2, 20, 2.8, 'Reißt alle Gegner ringsum von den Beinen.'),
};
export const SKILLS_OF_LAND: Record<LandRole, readonly [LandSkillId, LandSkillId]> = {
  tank: ['spott', 'schildstoss'], heiler: ['verband', 'laeuterung'], schuetze: ['salve', 'sprengkugel'], element: ['lanze', 'elementsturm'], klinge: ['panzerbrecher', 'wirbel'],
};

/** Heilung in Anteilen der Höchst-HP */
export const LAND_HEAL = { verband: 0.2, laeuterung: 0.12, captainK: 0.5 } as const;

/** Bauplan einer Figur der Landungstruppe (reine Daten) */
export interface LandUnitPlan {
  uid: string;
  /** Kennung der Offiziers-Vorlage (Bildnis); fehlt bei Matrosen */
  def?: string;
  kind: 'offizier' | 'matrose';
  name: string;
  role: LandRole;
  archetype: RailArchetype;
  rarity: CrewRarity;
  hp: number; maxHp: number;
  /** Schaden je Sekunde als Anteil des Kapitänsschadens (schon mit Rolle, Seltenheit, Stufe und Talent) */
  share: number;
  skills: LandSkillId[];
}

// ---------- Größe der Truppe ----------

/** KI-Plätze an Land bei so vielen Spielern (8 = volle Raidgruppe) */
export const landSlots = (players: number): number => Math.max(0, LAND.group - Math.max(1, Math.floor(players)));

/** KI-Plätze, die der `index`-te Spieler (0 = Anführer) stellen darf: gleichmäßig verteilt, Reste von vorn */
export function landShareOf(players: number, index: number): number {
  const n = Math.max(1, Math.floor(players)), s = landSlots(n);
  return Math.floor(s / n) + (index < s % n ? 1 : 0);
}

/** Aufteilung der eigenen Plätze: zuerst Offiziere (5 von 7), dann Enter-Matrosen (höchstens zwei) */
export function landSplit(slots: number): { officers: number; sailors: number } {
  if (slots <= 0) return { officers: 0, sailors: 0 };
  const officers = Math.min(LAND.officers, Math.max(1, Math.round((slots * LAND.officers) / (LAND.officers + LAND.sailors))));
  return { officers, sailors: Math.min(LAND.sailors, slots - officers) };
}

/** Kampfkraft eines Offiziers um den Mittelwert 1 */
export function officerPower(rarity: CrewRarity, level: number, stars: number): number {
  return LAND.rarityK[rarity] * (1 + LAND.levelK * (Math.max(1, level) - LAND.levelMid)) * (1 + LAND.starK * (Math.max(1, stars) - 1));
}

/**
 * Landungstruppe eines Kapitäns: Offiziere auf Posten (gesund), dann die fittesten Matrosen des Flaggschiffs. `boarding` = Talent „Entern“
 * (0,2 = +20 % Enter- und Landkraft), `players`/`index` = Gruppe und eigener Platz darin.
 */
export function landPlan(r: CrewRoster, tier: number, t: number, o: { players?: number; index?: number; mode?: LandMode; boarding?: number } = {}): LandUnitPlan[] {
  if ((o.mode ?? landModeOf(r)) === 'wache') return [];
  const split = landSplit(landShareOf(o.players ?? 1, o.index ?? 0));
  const boardK = 1 + Math.max(0, Math.min(LAND.boardingCap, o.boarding ?? 0));
  const out: LandUnitPlan[] = [];
  for (const { o: of, d } of postedOfficers(r, tier)) {
    if (out.length >= split.officers) break;
    if (isWounded(of, t) || of.hp <= 0) continue;
    const role = ROLE_OF_POST[d.role];
    out.push({
      uid: of.uid, def: of.def, kind: 'offizier', name: d.name, role, archetype: d.archetype, rarity: d.rarity, hp: Math.min(of.hp, officerMaxHp(of)), maxHp: officerMaxHp(of),
      share: FIGHT_MODEL.allyPerOfficer * LAND_ROLES[role].dps * officerPower(d.rarity, of.level, of.stars),
      skills: SKILLS_OF_LAND[role].slice(0, rarityRank(d.rarity) >= 1 ? 2 : 1),
    });
  }
  const sail = r.sailors.filter((s) => s.state !== 'gefallen' && !s.ship && s.hp > sailorMaxHp(s) * 0.25).sort((a, b) => b.hp - a.hp || (a.uid < b.uid ? -1 : 1));
  for (const s of sail.slice(0, split.sailors)) {
    out.push({ uid: s.uid, kind: 'matrose', name: s.name, role: 'klinge', archetype: 'blut', rarity: 'gewoehnlich', hp: Math.min(s.hp, sailorMaxHp(s)), maxHp: sailorMaxHp(s), share: LAND.sailorShare, skills: [] });
  }
  // Deckel über die ganze Truppe, danach das Talent
  const sum = out.reduce((n, u) => n + u.share, 0), k = sum > LAND.teamCap ? LAND.teamCap / sum : 1;
  for (const u of out) u.share *= k * boardK;
  return out;
}

/**
 * Fußspur (jüngster Punkt zuerst), in die eine abgehängte Figur eintritt: der älteste Punkt nahe beim Kapitän, der hinter der Kamera liegt (`far`: überall).
 * Punkte fern vom Kapitän zählen nie – nach einem Sprung (Rettung nach dem K.O.) lag die alte Spur am anderen Ende der Insel, und die Truppe wurde dort in
 * jedem Bild neu hingesetzt. −1 = kein Punkt taugt.
 */
export function rejoinIndex(trail: readonly { x: number; z: number }[], lead: { x: number; z: number }, cam: { x: number; z: number }, far: boolean): number {
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    if (Math.hypot(p.x - lead.x, p.z - lead.z) > 24) continue;
    if (!far && (p.x - cam.x) * (lead.x - cam.x) + (p.z - cam.z) * (lead.z - cam.z) > 0) continue;
    return i;
  }
  return -1;
}

/** Kampfkraft der Truppe in Kapitänen */
export const landPower = (plan: readonly LandUnitPlan[]): number => plan.reduce((n, u) => n + u.share, 0);

/** Schalter am Kartentisch: „An Land begleiten“ (Standard) oder „Schiff bewachen“ */
export const landModeOf = (r: CrewRoster | null | undefined): LandMode => (r?.land === 'wache' ? 'wache' : 'begleiten');

// ---------- Treffer der Truppe ----------

/** Schaden eines Grundangriffs (vor der Rüstung des Ziels) aus den Werten des Kapitäns */
export function basicHit(u: Pick<LandUnitPlan, 'share' | 'role' | 'skills'>, atk: number, crit: number): number {
  const inSkills = u.skills.reduce((n, id) => n + LAND_SKILLS[id].share, 0);
  return (playerDps(atk, crit) * u.share * (1 - inSkills) * LAND_ROLES[u.role].every) / LAND.uptime;
}
/** Schaden einer Fähigkeit je Ziel */
export function skillHit(u: Pick<LandUnitPlan, 'share'>, id: LandSkillId, atk: number, crit: number): number {
  const s = LAND_SKILLS[id];
  return (playerDps(atk, crit) * u.share * s.share * s.cd) / LAND.uptime;
}

/**
 * HP-Verlust einer Figur durch einen gegnerischen Treffer: der Schaden zählt im Verhältnis zu den Lebenspunkten des Kapitäns (dadurch hält die
 * Crew auf jeder Gefahrenstufe gleich lang), gedämpft nach Rolle und Talent; nie mehr als 30 % auf einmal.
 */
export function landHurt(dmg: number, captainMaxHp: number, u: Pick<LandUnitPlan, 'role' | 'maxHp' | 'kind'>, o: { boarding?: number; wall?: boolean } = {}): number {
  if (!(dmg > 0) || !(captainMaxHp > 0)) return 0;
  const take = LAND_ROLES[u.role].take * (u.kind === 'matrose' ? 1.15 : 1) * (o.wall ? 0.35 : 1) / (1 + 0.5 * Math.max(0, Math.min(LAND.boardingCap, o.boarding ?? 0)));
  return Math.max(0.5, Math.min(u.maxHp * 0.3, (dmg / captainMaxHp) * take * u.maxHp));
}

/** Erfahrung je Offizier an Land: je gefallenem Gegner, je Hauptmann und für den Sieg */
export const LAND_XP = { foe: 3, captain: 40, small: 90, big: 320 } as const;

/** Kurzer Satz für den Planer: „Vorhut, Feldscher, 2 Schützen“ */
export function rolesText(plan: readonly LandUnitPlan[]): string {
  const n = new Map<string, number>();
  for (const u of plan) { const l = u.kind === 'matrose' ? 'Enter-Matrose' : LAND_ROLES[u.role].label; n.set(l, (n.get(l) ?? 0) + 1); }
  const pl: Record<string, string> = { Vorhut: 'Vorhuten', Brecher: 'Brecher', Schütze: 'Schützen', Elementar: 'Elementare', Feldscher: 'Feldscher', 'Enter-Matrose': 'Enter-Matrosen' };
  return [...n].map(([l, c]) => (c > 1 ? `${c} ${pl[l] ?? l}` : l)).join(', ');
}
export const rarityLabel = (r: CrewRarity): string => RARITY_INFO[r].label;
