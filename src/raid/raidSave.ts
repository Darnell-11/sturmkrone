// Raid-Stand im Spielstand (`progress.raids`, seit Version 31): Siege und Ruhezeiten der kleinen Überfälle, die Kajüten-Kasse (Tribut besetzter
// Festungen, abzuholen am Kartentisch), Zähler und Meilensteine der Trophäen-Offiziere. Reine, JSON-taugliche Daten ohne three.js.
import { finiteOrNull } from '../core/sanitize';
import { grantOfficer } from '../crew/crewRules';
import { OFFICER_BY_ID } from '../crew/crewOfficers';
import type { CrewRoster } from '../crew/crewTypes';
import { RAID_BY_ID } from './raidCatalog';

export interface SmallRaidRecord { wins: number; /** Neue Wache ab dieser Spielzeit (`meta.playTime`) */ readyAt: number }
export interface TributeChest { gold: number; holz: number; nachschub: number }

export type RaidStat = 'small' | 'big' | 'kaiser' | 'batteries' | 'flags' | 'repelled' | 'flawless' | 'plundered';
export type RaidStats = Record<RaidStat, number>;

export interface RaidSave {
  v: 1;
  small: Record<string, SmallRaidRecord>;
  kasse: TributeChest;
  stats: RaidStats;
  /** Verschiedene Festungen und Zitadellen, die schon gefallen sind */
  fallen: string[];
  /** Vergebene Sterne je Trophäen-Offizier (0 fehlt) */
  trophies: Record<string, number>;
  /** Zufall der Raids (Truhen, Kaperbriefe) */
  rng: number;
  /** Gewonnener Groß-Raid, dessen Wahl (plündern oder Flagge) noch offen ist – sie überlebt Neuladen und Absturz */
  pending?: PendingChoice | null;
}

/** Offene Wahl nach einem Groß-Raid */
export interface PendingChoice { raidId: string; first: boolean; batteries: number; down: number }

/** Fassungsvermögen der Kajüten-Kasse (mehr passt nicht hinein; abholen lohnt sich) */
export const KASSE_CAP: TributeChest = { gold: 60000, holz: 120, nachschub: 80 };

export const emptyRaidStats = (): RaidStats => ({ small: 0, big: 0, kaiser: 0, batteries: 0, flags: 0, repelled: 0, flawless: 0, plundered: 0 });
export const emptyRaidSave = (seed = 1): RaidSave => ({ v: 1, small: {}, kasse: { gold: 0, holz: 0, nachschub: 0 }, stats: emptyRaidStats(), fallen: [], trophies: {}, rng: (seed >>> 0) || 1 });

const num = (v: unknown, lo: number, hi: number): number => Math.max(lo, Math.min(hi, Math.floor(finiteOrNull(v) ?? lo)));
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Fremdes oder altes Datenstück säubern (Migration 30 → 31, Import): fehlt es, beginnt ein leerer Stand */
export function cleanRaidSave(raw: unknown, seed = 1): RaidSave {
  const o = rec(raw), out = emptyRaidSave(seed);
  for (const [id, v] of Object.entries(rec(o.small))) {
    if (RAID_BY_ID[id]?.size !== 'ueberfall') continue;
    const s = rec(v);
    out.small[id] = { wins: num(s.wins, 0, 99999), readyAt: Math.max(0, finiteOrNull(s.readyAt) ?? 0) };
  }
  const k = rec(o.kasse);
  out.kasse = { gold: num(k.gold, 0, KASSE_CAP.gold), holz: num(k.holz, 0, KASSE_CAP.holz), nachschub: num(k.nachschub, 0, KASSE_CAP.nachschub) };
  const st = rec(o.stats);
  for (const key of Object.keys(out.stats) as RaidStat[]) out.stats[key] = num(st[key], 0, 999999);
  out.fallen = Array.isArray(o.fallen) ? [...new Set(o.fallen.filter((x): x is string => typeof x === 'string' && RAID_BY_ID[x]?.size === 'gross'))] : [];
  for (const [id, v] of Object.entries(rec(o.trophies))) if (TROPHY_MILESTONES.some((m) => m.officer === id)) out.trophies[id] = num(v, 0, 5);
  const p = rec(o.pending);
  if (typeof p.raidId === 'string' && RAID_BY_ID[p.raidId]?.size === 'gross') out.pending = { raidId: p.raidId, first: p.first === true, batteries: num(p.batteries, 0, 20), down: num(p.down, 0, 20) };
  const r = finiteOrNull(o.rng);
  if (r !== null) out.rng = (Math.floor(r) >>> 0) || 1;
  return out;
}

/** Zufall 0 … 1 aus dem Stand (nie `Math.random`: derselbe Stand liefert dieselbe Truhe) */
export function raidRand(s: RaidSave): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const smallRecord = (s: RaidSave, id: string): SmallRaidRecord => s.small[id] ?? { wins: 0, readyAt: 0 };

// ---------- Kajüten-Kasse ----------

/** Tribut einzahlen; liefert, was wirklich hineinpasste */
export function depositTribute(s: RaidSave, t: TributeChest): TributeChest {
  const put = (k: keyof TributeChest): number => { const n = Math.max(0, Math.min(KASSE_CAP[k] - s.kasse[k], Math.round(t[k]))); s.kasse[k] += n; return n; };
  return { gold: put('gold'), holz: put('holz'), nachschub: put('nachschub') };
}
/** Kasse leeren (am Kartentisch): liefert den Inhalt */
export function emptyKasse(s: RaidSave): TributeChest {
  const k = { ...s.kasse };
  s.kasse = { gold: 0, holz: 0, nachschub: 0 };
  return k;
}
export const kasseFull = (k: TributeChest): boolean => k.gold >= KASSE_CAP.gold;
export const kasseEmpty = (k: TributeChest): boolean => k.gold + k.holz + k.nachschub <= 0;

// ---------- Meilensteine der Trophäen-Offiziere ----------

export interface TrophyMilestone {
  officer: string;
  /** Fortschritt aus dem Stand */
  value(s: RaidSave): number;
  /** Schwellen: der erste Wert bringt den Offizier, jeder weitere einen Stern (bis ★5) */
  steps: readonly [number, number, number, number, number];
  /** „Reiße {n} Haupt-Seebatterien ein“ */
  text: string;
  story: string;
}

export const TROPHY_MILESTONES: readonly TrophyMilestone[] = [
  { officer: 'wulfgar', value: (s) => s.stats.small, steps: [6, 14, 26, 42, 64], text: '{n} kleine Überfälle gewinnen',
    story: 'Wulfgar war Schmied, bis man ihm die Schmiede nahm und ein Tor davor baute. Das Tor hat er mitgenommen. Seitdem sucht er größere.' },
  { officer: 'philippa', value: (s) => s.stats.batteries, steps: [6, 15, 27, 42, 60], text: '{n} Haupt-Seebatterien einreißen',
    story: 'Philippa goss zwölf Jahre lang Festungsgeschütze. Sie weiß bei jedem, wo der Guss dünn ist, und sie zielt genau dorthin.' },
  { officer: 'ingmar', value: (s) => s.fallen.length, steps: [2, 4, 6, 8, 11], text: '{n} verschiedene Festungen erobern',
    story: 'Ingmar lotste die Flotten der Mächte an ihre eigenen Mauern. Dann verlor er dabei seinen Bruder und verkaufte die Karten an dich.' },
  { officer: 'oda', value: (s) => s.stats.flawless, steps: [1, 3, 6, 10, 15], text: '{n}× einen Groß-Raid gewinnen, ohne dass ein Offizier zu Boden geht',
    story: 'Oda führte ein Feldlazarett zwischen zwei Fronten und fragte nie nach der Uniform. Beide Seiten wollten sie dafür hängen.' },
  { officer: 'balduin', value: (s) => s.stats.repelled, steps: [1, 3, 5, 8, 12], text: '{n}× eine Insel unter deiner Flagge verteidigen',
    story: 'Balduin setzte Masten auf Schiffen, die nie zurückkamen. Den einen auf deiner Festung hat er selbst gerichtet, und er bleibt daneben stehen.' },
];

export interface TrophyProgress { officer: string; name: string; have: number; stars: number; next: number | null; text: string; story: string }

export function trophyProgress(s: RaidSave): TrophyProgress[] {
  return TROPHY_MILESTONES.map((m) => {
    const have = m.value(s), stars = m.steps.filter((n) => have >= n).length, next = stars < 5 ? m.steps[stars] : null;
    return { officer: m.officer, name: OFFICER_BY_ID[m.officer].name, have, stars, next, text: m.text.replace('{n}', String(next ?? m.steps[4])), story: m.story };
  });
}

/** Fällige Trophäen-Offiziere und Sterne vergeben (rückwirkend sicher: verglichen wird mit den schon vergebenen Sternen) */
export function grantTrophies(s: RaidSave, r: CrewRoster): { officer: string; name: string; stars: number; fresh: boolean }[] {
  const out: { officer: string; name: string; stars: number; fresh: boolean }[] = [];
  for (const m of TROPHY_MILESTONES) {
    const due = m.steps.filter((n) => m.value(s) >= n).length;
    let got = s.trophies[m.officer] ?? 0;
    // Admin oder Import: der Offizier fehlt trotz Eintrag → neu vergeben
    if (got > 0 && !r.officers.some((o) => o.def === m.officer)) got = 0;
    if (due <= got) continue;
    const fresh = got === 0;
    while (got < due) { grantOfficer(r, m.officer); got++; }
    s.trophies[m.officer] = got;
    out.push({ officer: m.officer, name: OFFICER_BY_ID[m.officer].name, stars: got, fresh });
  }
  return out;
}
