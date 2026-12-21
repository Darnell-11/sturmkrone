// Patch 5.0a-2 · Mann-für-Mann-Stationen F1 – F5: Besetzungsplan der Matrosen (wer steht wo), Voreinstellungen fürs Befehlsrad, abnehmender
// Ertrag je Station (Wurzel-Kurve bis zur Sollstärke der Klasse) und die Wirkung aufs Schiff. Rein (kein three.js, kein DOM, kein Zufall);
// der Plan lebt in `CrewCommand` (nicht im Spielstand: beim Laden und beim Schiffswechsel gilt wieder „Ausgeglichen“).
import { CREW_ORDERS, clampTier, type CrewOrder } from './crewData';
import type { OfficerRole } from './crewTypes';

/** Matrosen je Station */
export type StationPlan = Record<CrewOrder, number>;

/** Reihenfolge der Tasten F1 – F5 */
export const STATIONS: readonly CrewOrder[] = CREW_ORDERS.map((o) => o.id);

/** Sollstärke je Station und Klasse (Schaluppe … Leviathan): bis dahin wächst der Ertrag mit √(n / Soll), darüber nicht mehr */
export const STATION_OPT: Record<CrewOrder, readonly number[]> = {
  feuer: [2, 3, 3, 4, 5, 5, 6],
  schaden: [1, 1, 1, 2, 2, 2, 3],
  eimer: [1, 1, 1, 2, 2, 2, 3],
  segel: [1, 2, 2, 3, 3, 4, 4],
  entern: [1, 2, 2, 2, 3, 3, 4],
};

/** Obergrenze der Matrosen-Wirkung je Station (bei voller Sollstärke); die Offiziere wirken getrennt (`crewEffects`) */
export const STATION_CAP = {
  feuer: { reload: 0.35, precision: 0.15 },
  segel: { sailSet: 0.3, turn: 0.15, speed: 0.08 },
  entern: { boardLoss: 0.2 },
} as const;

/** Zuständiger Offizier je Station (Goldmarke auf der Leiste) */
export const STATION_OFFICER: Record<CrewOrder, OfficerRole> = {
  feuer: 'kanonier', schaden: 'zimmermann', eimer: 'zimmermann', segel: 'navigator', entern: 'enterer',
};

export type CrewPreset = 'ausgeglichen' | 'gefecht' | 'sturm' | 'frei';
export const CREW_PRESETS: readonly { id: CrewPreset; label: string; desc: string }[] = [
  { id: 'ausgeglichen', label: 'Ausgeglichen', desc: 'Kanonen und Segel zuerst, dann Lecks und Eimer – die Grundbesetzung.' },
  { id: 'gefecht', label: 'Gefecht', desc: 'So viele Hände wie möglich an die Kanonen, je einer an Lecks, Eimer und Segel, der Rest entert.' },
  { id: 'sturm', label: 'Sturm / Notfall', desc: 'Eimerkette und Zimmerleute zuerst, dann Segel reffen; Kanonen nur mit dem Rest.' },
  { id: 'frei', label: 'Alle frei', desc: 'Alle Matrosen in die Freiwache.' },
];

/**
 * Wer zuerst dran ist: die ersten n Einträge ergeben den Plan für n Matrosen. „Ausgeglichen“ trifft genau die Grundbesetzung je Klasse
 * (Schaluppe 1 Kanone + 1 Segel … Leviathan 4 Kanonen, 2 Lecks, 2 Eimer, 2 Segel).
 */
const PRESET_ORDER: Record<Exclude<CrewPreset, 'frei'>, readonly CrewOrder[]> = {
  ausgeglichen: ['feuer', 'segel', 'feuer', 'schaden', 'eimer', 'segel', 'feuer', 'schaden', 'eimer', 'feuer', 'entern', 'segel', 'feuer', 'entern', 'eimer'],
  gefecht: ['feuer', 'feuer', 'schaden', 'feuer', 'eimer', 'feuer', 'entern', 'feuer', 'segel', 'entern', 'feuer', 'entern', 'schaden', 'eimer', 'segel'],
  sturm: ['eimer', 'schaden', 'segel', 'eimer', 'schaden', 'segel', 'eimer', 'feuer', 'schaden', 'segel', 'eimer', 'feuer', 'segel', 'schaden', 'eimer'],
};
/** Abgabe-Vorrang bei Gleichstand (wer zuerst einen Mann abgibt): F5 vor F3 vor F2 vor F4 vor F1 */
const DROP_ORDER: readonly CrewOrder[] = ['entern', 'eimer', 'schaden', 'segel', 'feuer'];

export function emptyPlan(): StationPlan { return { feuer: 0, schaden: 0, eimer: 0, segel: 0, entern: 0 }; }

export function planTotal(p: StationPlan): number { return p.feuer + p.schaden + p.eimer + p.segel + p.entern; }

/** Matrosen in der Freiwache */
export function freeHands(p: StationPlan, sailors: number): number { return Math.max(0, sailors - planTotal(p)); }

/** Plan einer Voreinstellung für `sailors` Matrosen */
export function presetPlan(id: CrewPreset, sailors: number, out: StationPlan = emptyPlan()): StationPlan {
  for (const k of STATIONS) out[k] = 0;
  if (id === 'frei') return out;
  const seq = PRESET_ORDER[id];
  const n = Math.max(0, Math.floor(sailors));
  for (let i = 0; i < n; i++) out[seq[i % seq.length]]++;
  return out;
}

/** meistbesetzte Station außer `except` (bei Gleichstand nach `DROP_ORDER`), null = keine besetzt */
function mostManned(p: StationPlan, except: CrewOrder | null): CrewOrder | null {
  let best: CrewOrder | null = null;
  for (const k of DROP_ORDER) if (k !== except && p[k] > 0 && (!best || p[k] > p[best])) best = k;
  return best;
}

/** Plan an die Zahl der Matrosen anpassen (Verwundete, Gefallene, kleineres Schiff): die meistbesetzte Station gibt zuerst ab */
export function clampPlan(p: StationPlan, sailors: number): boolean {
  let changed = false;
  for (const k of STATIONS) if (!(p[k] >= 0) || !Number.isFinite(p[k])) { p[k] = 0; changed = true; } else if (p[k] !== Math.floor(p[k])) { p[k] = Math.floor(p[k]); changed = true; }
  while (planTotal(p) > Math.max(0, sailors)) { const k = mostManned(p, null); if (!k) break; p[k]--; changed = true; }
  return changed;
}

/** +1 an `st`: aus der Freiwache, sonst von der meistbesetzten anderen Station; liefert die Herkunft ('frei', Station) oder null */
export function addOne(p: StationPlan, st: CrewOrder, sailors: number): CrewOrder | 'frei' | null {
  if (freeHands(p, sailors) > 0) { p[st]++; return 'frei'; }
  const from = mostManned(p, st);
  if (!from) return null;
  p[from]--; p[st]++;
  return from;
}

/** −1 an `st` zurück in die Freiwache */
export function removeOne(p: StationPlan, st: CrewOrder): boolean {
  if (p[st] <= 0) return false;
  p[st]--;
  return true;
}

/** „Alle Mann!“: jeder Matrose an `st` */
export function allHands(p: StationPlan, st: CrewOrder, sailors: number): void {
  for (const k of STATIONS) p[k] = 0;
  p[st] = Math.max(0, Math.floor(sailors));
}

/** Anteil einer Station 0 … 1 (√-Kurve bis zur Sollstärke) */
export function stationShare(n: number, opt: number): number {
  if (!(opt > 0) || !(n > 0)) return 0;
  return Math.min(1, Math.sqrt(n / opt));
}

export function stationOpt(st: CrewOrder, tier: number): number { return STATION_OPT[st][clampTier(tier)]; }

/** Wirkung der Matrosen an den Stationen (Faktoren; die Offiziere kommen in `crewEffects` dazu) */
export interface StationFx {
  /** Anteil je Station 0 … 1 */
  feuer: number; schaden: number; eimer: number; segel: number; entern: number;
  /** Faktor auf die Nachladezeit (< 1 schneller), auf die Streuung (< 1 genauer) */
  reloadK: number; spreadK: number;
  /** Faktor aufs Setzen/Reffen, aufs Drehtempo, auf die Höchstfahrt */
  sailSetK: number; turnK: number; speedK: number;
  /** Faktor auf die Enterverluste */
  boardLossK: number;
}

export function emptyStationFx(): StationFx {
  return { feuer: 0, schaden: 0, eimer: 0, segel: 0, entern: 0, reloadK: 1, spreadK: 1, sailSetK: 1, turnK: 1, speedK: 1, boardLossK: 1 };
}

export function stationEffects(p: StationPlan | null, tier: number, out: StationFx = emptyStationFx()): StationFx {
  for (const k of STATIONS) out[k] = p ? stationShare(p[k], stationOpt(k, tier)) : 0;
  const C = STATION_CAP;
  out.reloadK = 1 / (1 + C.feuer.reload * out.feuer);
  out.spreadK = 1 - C.feuer.precision * out.feuer;
  out.sailSetK = 1 + C.segel.sailSet * out.segel;
  out.turnK = 1 + C.segel.turn * out.segel;
  out.speedK = 1 + C.segel.speed * out.segel;
  out.boardLossK = 1 - C.entern.boardLoss * out.entern;
  return out;
}
