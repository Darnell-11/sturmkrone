// Kleine Überfälle (6.0, Phase 5.2): Zustandsmaschine eines Außenpostens in der offenen Welt. Rein, JSON-tauglich, je Teilnehmer gezählt.
//
//   ruhe → see (Küstentürme und Wachschiffe) → landung (Strand frei) → sturm (Garnison im Lager) → hauptmann → beute (Truhe) → sieg
//
// Opt-in: der Posten schläft, bis jemand auf ihn schießt, bewaffnet ins Lager geht oder ihn im Planer als Ziel wählt. Wer sich unbemerkt an Land
// stiehlt, überspringt die Seephase – dann feuern die Türme erst wieder, wenn das Schiff zurückkehrt. Abbruch (zu weit weg, Schiff verloren, K.O.)
// führt nach kurzer Zeit in den Ruhezustand zurück; nichts bleibt hängen, der Posten ist sofort wieder angreifbar.
import type { EnemyKindId, SquadTypeId } from './raidTypes';
import type { RaidEntry } from './raidCatalog';

export type SkirmishPhase = 'ruhe' | 'see' | 'landung' | 'sturm' | 'hauptmann' | 'beute' | 'sieg';

export const SKIRMISH = {
  /** Küstentürme: Reichweite, Nachladen (Lebenspunkte und Schaden je Stufe in `SEA_GRADES`) */
  towerRange: 235, towerReload: 5.2,
  /** Ab hier zeigt das Spiel den Posten an, ab hier wacht die Garnison an Land auf (m zur Lagermitte) */
  noticeAt: 420, wakeAt: 46,
  /** Verlassen: weiter als `leaveAt` für `leaveFor` Sekunden → Abbruch */
  leaveAt: 780, leaveFor: 14,
  /** Lager: Radius des Hofs, Radius des Kampfplatzes des Hauptmanns */
  yard: 15, arena: 13,
} as const;

/** Seephase je Stufe des Postens: Küstentürme (Lebenspunkte, Schaden je Kugel) und Wachschiffe (Zahl, Schiffsklasse) */
export interface SeaGrade { level: number; towerHp: number; towerDmg: number; guards: number; guardTier: number }
/**
 * Abgestimmt auf das Schiff, das zur Stufe gehört (`SEA_DUEL`): wer sich vor beide Türme legt und nur schießt, hat sie nach rund einer Minute in
 * Trümmern und dabei etwa die Hälfte seines Rumpfs gelassen. Fahren, Flicken und Begleiter machen es leichter, Ausbau erst recht.
 */
export const SEA_GRADES: readonly SeaGrade[] = [
  { level: 1, towerHp: 220, towerDmg: 4.5, guards: 1, guardTier: 0 },
  { level: 6, towerHp: 320, towerDmg: 7, guards: 1, guardTier: 0 },
  { level: 10, towerHp: 650, towerDmg: 9, guards: 1, guardTier: 1 },
  { level: 15, towerHp: 1150, towerDmg: 13, guards: 2, guardTier: 1 },
  { level: 20, towerHp: 2000, towerDmg: 18, guards: 2, guardTier: 2 },
];
export function seaGradeOf(level: number): SeaGrade { let g = SEA_GRADES[0]; for (const q of SEA_GRADES) if (level >= q.level) g = q; return g; }
/** Standduell gegen ein festes Ziel mit Zielhilfe (Test): Anteil der Kugeln, die treffen, Anteil der Zeit mit Schussfeld, Trefferanteil der Türme */
export const SEA_DUEL = { hit: 0.7, uptime: 0.8, towerHit: 0.8 } as const;

export interface SkirmishWave { kinds: EnemyKindId[]; squads: { typ: SquadTypeId; heads: number }[] }
export interface SkirmishPlan {
  /** Zahl der Wachschiffe und ihre Klassenstufe */
  guards: number; guardTier: number;
  /** Küstentürme: Lebenspunkte je Turm und Schaden je Kugel */
  towerHp: number; towerDmg: number;
  waves: SkirmishWave[];
}

/**
 * Besetzung nach Totenkopfstufe: 4 bis 6 Wellen gemischter Rollen, ab zwei Totenköpfen mit dichten Verbänden dazwischen. Die nächste Welle kommt erst,
 * wenn höchstens zwei Gegner stehen: mehr Wellen machen den Sturm länger, nie voller. Mit Truppe rund zwei Minuten, allein etwa das Doppelte.
 */
export function skirmishPlan(e: Pick<RaidEntry, 'skulls' | 'kind' | 'level'>, players = 1): SkirmishPlan {
  const s = e.skulls, extra = Math.min(3, Math.max(0, players - 1));
  const front: EnemyKindId = e.kind === 'schmuggler' ? 'schlaeger' : 'schildtraeger', line: SquadTypeId = e.kind === 'schmuggler' ? 'schlaeger' : 'schwert';
  const waves: SkirmishWave[] = [
    { kinds: [front, 'matrose', 'matrose', 'musketier'], squads: [] },
    { kinds: s >= 2 ? [front, front, 'musketier', 'fajiwirker'] : [front, 'matrose', 'matrose', 'musketier'], squads: s >= 2 ? [{ typ: line, heads: 6 + 2 * s }] : [] },
    { kinds: s >= 3 ? [front, 'schlaeger', 'musketier', 'musketier', 'fajiwirker'] : s >= 2 ? ['schlaeger', 'schlaeger', 'musketier', 'musketier'] : [front, 'schlaeger', 'matrose', 'musketier'], squads: [] },
    { kinds: s >= 2 ? [front, front, 'schlaeger', 'fajiwirker'] : [front, front, 'matrose', 'musketier', 'musketier'], squads: s >= 2 ? [{ typ: 'musketier', heads: 2 + 2 * s }] : [] },
  ];
  if (s >= 2) waves.push({ kinds: [front, front, 'schlaeger', 'musketier', 'fajiwirker'], squads: [] });
  if (s >= 3) waves.push({ kinds: [front, 'schlaeger', 'schlaeger', 'musketier', 'fajiwirker'], squads: [{ typ: line, heads: 12 }] });
  for (let i = 0; i < extra; i++) for (const w of waves) w.kinds.push(i % 2 ? 'musketier' : front);
  const { level: _, ...sea } = seaGradeOf(e.level);
  return { ...sea, waves };
}

export interface SkirmishState {
  v: 1;
  raidId: string;
  phase: SkirmishPhase;
  /** Türme: Rest der Lebenspunkte */
  towers: number[];
  /** Lebenspunkte eines heilen Turms */
  towerMax: number;
  guardsTotal: number; guardsDown: number;
  wave: number; waves: number;
  foesTotal: number; foesDown: number;
  captain: 'wartet' | 'lebt' | 'tot';
  /** Zeit außerhalb (s) und Dauer des Überfalls */
  awayT: number; t: number;
  /** Schaden und Abschüsse je Teilnehmer (`playerId`) */
  part: Record<string, { towers: number; kills: number }>;
}

export type SkirmishEvent =
  | { type: 'phase'; phase: SkirmishPhase; from: SkirmishPhase }
  | { type: 'turm'; index: number; left: number }
  | { type: 'welle'; index: number }
  | { type: 'abbruch'; why: 'fern' | 'ko' | 'schiff' | 'wahl' };

export function newSkirmish(raidId: string, plan: SkirmishPlan, towers = 2): SkirmishState {
  return {
    v: 1, raidId, phase: 'ruhe', towers: Array.from({ length: towers }, () => plan.towerHp), towerMax: plan.towerHp, guardsTotal: plan.guards, guardsDown: 0, wave: -1, waves: plan.waves.length,
    foesTotal: 0, foesDown: 0, captain: 'wartet', awayT: 0, t: 0, part: {},
  };
}

export type Emit = (e: SkirmishEvent) => void;
const to = (s: SkirmishState, p: SkirmishPhase, emit: Emit): void => { if (s.phase === p) return; const from = s.phase; s.phase = p; emit({ type: 'phase', phase: p, from }); };
const who = (s: SkirmishState, id: string) => (s.part[id] ??= { towers: 0, kills: 0 });

export const seaClear = (s: SkirmishState): boolean => s.towers.every((h) => h <= 0) && s.guardsDown >= s.guardsTotal;
export const skirmishActive = (s: SkirmishState | null): boolean => !!s && s.phase !== 'ruhe' && s.phase !== 'sieg';
/** Türme feuern nur, solange die Seeschlacht läuft und jemand auf See ist */
export const towersFire = (s: SkirmishState, ashore: boolean): boolean => !ashore && (s.phase === 'see' || s.phase === 'landung' || s.phase === 'sturm' || s.phase === 'hauptmann');

/** Alarm: Schuss auf Turm oder Wachschiff, oder Ziel im Planer gewählt und in Reichweite */
export function alarm(s: SkirmishState, emit: Emit): void { if (s.phase === 'ruhe') to(s, seaClear(s) ? 'landung' : 'see', emit); }

export function hitTower(s: SkirmishState, i: number, dmg: number, playerId: string | null, emit: Emit): number {
  if (!(s.towers[i] > 0) || !(dmg > 0) || s.phase === 'sieg') return 0;
  alarm(s, emit);
  const took = Math.min(s.towers[i], dmg);
  s.towers[i] -= took;
  if (playerId) who(s, playerId).towers += took;
  if (s.towers[i] <= 0) { s.towers[i] = 0; emit({ type: 'turm', index: i, left: s.towers.filter((h) => h > 0).length }); if (s.phase === 'see' && seaClear(s)) to(s, 'landung', emit); }
  return took;
}
export function skirmishGuardDown(s: SkirmishState, emit: Emit): void {
  if (s.phase === 'sieg' || s.guardsDown >= s.guardsTotal) return;
  alarm(s, emit);
  s.guardsDown++;
  if (s.phase === 'see' && seaClear(s)) to(s, 'landung', emit);
}

/** Jemand betritt den Hof: die Garnison wacht auf (auch ohne Seeschlacht) */
export function enterYard(s: SkirmishState, emit: Emit): void {
  if (s.phase !== 'ruhe' && s.phase !== 'see' && s.phase !== 'landung') return;
  to(s, 'sturm', emit);
  nextWave(s, emit);
}
/** Nächste Welle, wenn höchstens zwei Gegner der laufenden stehen; liefert den Index oder −1 */
export function nextWave(s: SkirmishState, emit: Emit): number {
  if (s.phase !== 'sturm' || s.wave + 1 >= s.waves) return -1;
  s.wave++;
  emit({ type: 'welle', index: s.wave });
  return s.wave;
}
export function waveSpawned(s: SkirmishState, n: number): void { s.foesTotal += n; }
export function skirmishFoeDown(s: SkirmishState, playerId: string | null, emit: Emit, isCaptain = false): void {
  if (playerId) who(s, playerId).kills++;
  if (isCaptain) { if (s.captain === 'lebt') { s.captain = 'tot'; to(s, 'beute', emit); } return; }
  s.foesDown = Math.min(s.foesTotal, s.foesDown + 1);
}
/** Lebende Gegner der Garnison (die Welt zählt sie) → weiter mit Welle, Hauptmann */
export function stepYard(s: SkirmishState, alive: number, pending: number, emit: Emit): void {
  if (s.phase !== 'sturm' || pending > 0) return;
  if (s.wave + 1 < s.waves) { if (alive <= 2) nextWave(s, emit); return; }
  if (alive === 0) { s.captain = 'lebt'; to(s, 'hauptmann', emit); }
}
export function openChest(s: SkirmishState, emit: Emit): boolean { if (s.phase !== 'beute') return false; to(s, 'sieg', emit); return true; }

/** Abbruch: alles zurück auf Anfang (Türme und Wache stehen wieder) */
export function abortSkirmish(s: SkirmishState, why: 'fern' | 'ko' | 'schiff' | 'wahl', emit: Emit): void {
  if (!skirmishActive(s)) return;
  emit({ type: 'abbruch', why });
  const from = s.phase;
  s.phase = 'ruhe';
  s.towers = s.towers.map(() => s.towerMax);
  s.guardsDown = 0; s.wave = -1; s.foesTotal = 0; s.foesDown = 0; s.captain = 'wartet'; s.awayT = 0; s.t = 0; s.part = {};
  emit({ type: 'phase', phase: 'ruhe', from });
}

/** Uhr und Entfernungs-Wächter; `dist` = nächster Teilnehmer zur Lagermitte */
export function stepSkirmish(s: SkirmishState, dist: number, dt: number, emit: Emit): void {
  if (!skirmishActive(s)) return;
  s.t += dt;
  s.awayT = dist > SKIRMISH.leaveAt ? s.awayT + dt : 0;
  if (s.awayT >= SKIRMISH.leaveFor) abortSkirmish(s, 'fern', emit);
}

/** Auftragszeile für die Tafel */
export function skirmishGoal(s: SkirmishState): string {
  const up = s.towers.filter((h) => h > 0).length;
  switch (s.phase) {
    case 'ruhe': return 'Beschieße die Küstentürme oder schleich dich an Land';
    case 'see': return [up ? `Küstentürme zerstören (${s.towers.length - up}/${s.towers.length})` : '', s.guardsDown < s.guardsTotal ? `Wachschiffe ausschalten (${s.guardsDown}/${s.guardsTotal})` : ''].filter(Boolean).join(' · ');
    case 'landung': return 'Der Strand ist frei: geh an Land und stürme den Posten';
    case 'sturm': return `Garnison niederkämpfen – Welle ${s.wave + 1} von ${s.waves}`;
    case 'hauptmann': return 'Besiege den Wach-Hauptmann';
    case 'beute': return 'Öffne die Beutekiste';
    default: return 'Der Posten ist gefallen';
  }
}

/**
 * Rückzug vom Strand (zurück an Bord, K.O.): die Garnison sammelt sich neu, zerstörte Türme und versenkte Wachschiffe bleiben Trümmer. Beim
 * nächsten Landgang beginnt der Sturm mit der ersten Welle – der Kampf auf See war nicht umsonst.
 */
export function leaveYard(s: SkirmishState, emit: Emit): boolean {
  if (s.phase !== 'sturm' && s.phase !== 'hauptmann') return false;
  s.wave = -1; s.foesTotal = 0; s.foesDown = 0; s.captain = 'wartet';
  to(s, seaClear(s) ? 'landung' : 'see', emit);
  return true;
}
