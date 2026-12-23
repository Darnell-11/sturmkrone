// Beute der Raids (6.0, Phase 5.2): Truhe der kleinen Überfälle und die Wahl nach dem Groß-Raid – „Komplett plündern“ (Jackpot, Kaperbriefe, sicher
// Schmuck und Ausrüstung ab Episch) oder „Sturmkrone-Flagge hissen“ (wenig sofort, laufender Tribut). Rein: der Zufall steckt im `RaidSave`.
// Ausrüstung mit Sockeln vergibt das Spiel über `SpoilsHost.gear` (Drop-Tabelle der Socket-Ausrüstung); hier fällt nur die Seltenheit.
import { MORALE } from '../crew/crewData';
import { addMorale, grantOfficerXp, makeTrinket } from '../crew/crewRules';
import type { CrewRarity, CrewRoster, Trinket } from '../crew/crewTypes';
import { SPOILS, raidEntry, type RaidEntry, type Skulls } from './raidCatalog';
import { grantTrophies, raidRand, smallRecord, type RaidSave } from './raidSave';

export type SpoilsChoice = 'pluendern' | 'flagge';

export interface Spoils {
  raidId: string;
  choice: SpoilsChoice | null;
  gold: number; xp: number;
  letters: number;
  holz: number; nachschub: number;
  trinkets: CrewRarity[];
  /** Seltenheiten der Ausrüstungsstücke mit Sockeln */
  gear: CrewRarity[];
  /** Erster Sieg an diesem Ort */
  first: boolean;
}

/** Ruhezeit eines geplünderten Außenpostens (Sekunden Spielzeit): je Totenkopf etwas länger */
export const smallRest = (skulls: Skulls): number => 60 * (26 + 6 * skulls);

function pickRarity(table: readonly (readonly [CrewRarity, number])[], u: number): CrewRarity {
  let a = 0;
  for (const [r, w] of table) { a += w; if (u < a) return r; }
  return table[table.length - 1][0];
}
const between = (r: RaidSave, [lo, hi]: readonly [number, number]): number => lo + Math.floor(raidRand(r) * (hi - lo + 1));

/** Truhe eines kleinen Überfalls (würfelt im Stand weiter; Gutschrift über `applySpoils`) */
export function rollSmall(save: RaidSave, e: RaidEntry): Spoils {
  const S = SPOILS.small, first = smallRecord(save, e.id).wins === 0, k = first ? 1 : S.repeat;
  const s: Spoils = {
    raidId: e.id, choice: null, first, gold: Math.round(S.gold(e.level) * k * (0.92 + raidRand(save) * 0.16)), xp: Math.round(S.xp(e.level) * k),
    letters: first || raidRand(save) < S.letterAgain ? 1 : 0, holz: between(save, S.wood), nachschub: between(save, S.supplies), trinkets: [], gear: [],
  };
  if (raidRand(save) < S.trinket[e.skulls]) s.trinkets.push(pickRarity(S.table[e.skulls], raidRand(save)));
  if (raidRand(save) < S.gear[e.skulls]) s.gear.push(e.skulls >= 3 && raidRand(save) < 0.12 ? 'legendaer' : 'episch');
  return s;
}

/** Lohn der Wahl nach einem Groß-Raid */
export function rollBig(save: RaidSave, e: RaidEntry, choice: SpoilsChoice, first: boolean): Spoils {
  const S = SPOILS.big, k = (choice === 'flagge' ? S.flagGold : 1) * (first ? 1 : 0.8);
  const s: Spoils = {
    raidId: e.id, choice, first, gold: Math.round(S.gold(e.level) * k * (0.94 + raidRand(save) * 0.12)), xp: 0,
    letters: choice === 'flagge' ? S.flagLetters : between(save, S.letters), holz: choice === 'flagge' ? 0 : 6 + Math.floor(raidRand(save) * 7), nachschub: choice === 'flagge' ? 0 : 4 + Math.floor(raidRand(save) * 4),
    trinkets: [], gear: [],
  };
  if (choice === 'pluendern') {
    const t = S.table[Math.max(3, e.skulls) as 3 | 4 | 5];
    for (let i = 0; i < S.trinkets; i++) s.trinkets.push(pickRarity(t, raidRand(save)));
    for (let i = 0; i < S.gear; i++) s.gear.push(pickRarity(t, raidRand(save)));
  }
  return s;
}

/** Zähler nach einem Sieg fortschreiben (vor `grantTrophies`) */
export function countWin(save: RaidSave, e: RaidEntry, o: { now: number; batteries?: number; officersDown?: number; choice?: SpoilsChoice | null }): void {
  const st = save.stats;
  if (e.size === 'ueberfall') {
    const r = smallRecord(save, e.id);
    save.small[e.id] = { wins: r.wins + 1, readyAt: o.now + smallRest(e.skulls) };
    st.small++;
    return;
  }
  if (e.kind === 'kaiser') st.kaiser++; else st.big++;
  // Ketten-Bastionen der Kaiser-Zitadellen zählen als Haupt-Seebatterien mit
  st.batteries += Math.max(0, Math.floor(o.batteries ?? 0));
  if (!save.fallen.includes(e.id)) save.fallen.push(e.id);
  if ((o.officersDown ?? 0) === 0) st.flawless++;
  if (o.choice === 'flagge') st.flags++;
  if (o.choice === 'pluendern') st.plundered++;
}

/** Was das Gutschreiben vom Spiel braucht */
export interface SpoilsHost {
  gold(n: number): void;
  xp(n: number): void;
  /** Hartholz in den Frachtraum (was nicht passt, wird zu Gold) und Nachschub (Proviant und Verbände) */
  wood(n: number): void;
  supplies(n: number): void;
  /** Ausrüstung mit Sockeln über die Drop-Tabelle; liefert die Namen der Stücke */
  gear(rarities: readonly CrewRarity[], raidId: string): string[];
}
export interface SpoilsResult { trinkets: Trinket[]; gear: string[]; trophies: { officer: string; name: string; stars: number; fresh: boolean }[]; levels: number }

/** Beute gutschreiben: Gold, Vorräte, Briefe und Schmuck in die Crew, Ausrüstung ins Gepäck, Erfahrung der Offiziere, Trophäen-Offiziere */
export function applySpoils(s: Spoils, save: RaidSave, roster: CrewRoster | null, tier: number, h: SpoilsHost): SpoilsResult {
  const out: SpoilsResult = { trinkets: [], gear: [], trophies: [], levels: 0 };
  if (s.gold) h.gold(s.gold);
  if (s.xp) h.xp(s.xp);
  if (s.holz) h.wood(s.holz);
  if (s.nachschub) h.supplies(s.nachschub);
  if (s.gear.length) out.gear = h.gear(s.gear, s.raidId);
  if (roster) {
    roster.letters += s.letters;
    for (const rar of s.trinkets) { const k = makeTrinket(roster, null, rar); roster.trinkets.push(k); out.trinkets.push(k); }
    const e = raidEntry(s.raidId);
    out.levels = grantOfficerXp(roster, tier, e?.size === 'gross' ? 320 : 90);
    addMorale(roster, MORALE.victory);
    out.trophies = grantTrophies(save, roster);
  }
  return out;
}
