// Patch 5.0a-3 · Prise nach einem gewonnenen Entern: was an Bord des Feindschiffs liegt (Gold, Planken, Verbände, Rum, Kaperbriefe) und der
// Bericht für die Kaper-Übersicht „Schiff geentert!“ (`ui/boardingScreen.ts`). Rein (kein three.js, kein DOM); der Zufall wird übergeben.

/** Was die Prise abwirft (vor Gold-Faktoren des Spiels) */
export interface BoardPrizeRoll { gold: number; planks: number; bandages: number; rum: number; letters: number }

/** Bericht der Kaper-Übersicht (Beute-Teil; die Crew liest das Fenster live aus dem Spielstand) */
export interface BoardReport {
  ship: string;
  gold: number;
  /** Planken in die Kiste (und was nicht mehr hineinpasste) */
  planks: number;
  planksLost: number;
  bandages: number;
  rum: number;
  letters: number;
  /** Schmuck der Mannschaft; `slot` = Platz (Amulett, Siegelring, Talisman) und damit das Bild */
  trinkets: { name: string; rarity: string; slot?: string }[];
  /** Kriegsware aus dem Frachtraum (Pulver, Waffenkisten) */
  ammo: { name: string; units: number; id?: string }[];
  /** Waren; `id` = Kennung aus `data/economy.ts` für das Bild */
  goods: { name: string; units: number; id?: string }[];
  /** Einheiten, die der volle Frachtraum nicht mehr aufnahm */
  lostUnits: number;
  /** Verlauf des Enterkampfs: HP vorher (uid → HP), Gefallene, schwer Verwundete */
  before: Record<string, number>;
  fallen: string[];
  downed: string[];
}

export type PrizeRole = 'haendler' | 'patrouille' | 'jaeger' | 'legende';

/** Zahlen der Prise */
export const BOARD_PRIZE = {
  gold: { base: 60, perLevel: 18, spread: 0.3 },
  roleK: { haendler: 1.6, patrouille: 1, jaeger: 1.25, legende: 3 } as Record<PrizeRole, number>,
  planks: { base: 3, rand: 4, perLevel: 0.1 },
  /** Chance auf Verbände bzw. Rum und wie viele höchstens */
  supply: { p: 0.75, max: 3 },
  letter: { p: 0.06, perLevel: 0.002 },
  /** Kriegsware zählt als Munition */
  ammoGoods: ['schiesspulver', 'waffenkisten'] as readonly string[],
} as const;

/** Prise würfeln (`u` liefert 0 … 1); Legenden geben immer einen Kaperbrief */
export function rollBoardPrize(level: number, role: PrizeRole, ghost: boolean, u: () => number): BoardPrizeRoll {
  const B = BOARD_PRIZE, lv = Math.max(0, level);
  const gold = Math.round((B.gold.base + B.gold.perLevel * lv) * (B.roleK[role] ?? 1) * (ghost ? 1.5 : 1) * (1 - B.gold.spread / 2 + B.gold.spread * u()));
  const planks = B.planks.base + Math.floor(u() * B.planks.rand) + Math.floor(lv * B.planks.perLevel);
  const bandages = u() < B.supply.p ? 1 + Math.floor(u() * B.supply.max) : 0;
  const rum = u() < B.supply.p ? 1 + Math.floor(u() * B.supply.max) : 0;
  const letters = role === 'legende' || u() < B.letter.p + B.letter.perLevel * lv ? 1 : 0;
  return { gold, planks, bandages, rum, letters };
}

export function emptyBoardReport(ship = ''): BoardReport {
  return { ship, gold: 0, planks: 0, planksLost: 0, bandages: 0, rum: 0, letters: 0, trinkets: [], ammo: [], goods: [], lostUnits: 0, before: {}, fallen: [], downed: [] };
}

/** Beute-Zeilen in Munition und Waren teilen */
export function splitGoods(taken: readonly { good: string; name: string; units: number }[], r: BoardReport): BoardReport {
  for (const d of taken) (BOARD_PRIZE.ammoGoods.includes(d.good) ? r.ammo : r.goods).push({ name: d.name, units: d.units, id: d.good });
  return r;
}
