// Anschluss der Raids und Überfälle an das Spiel (6.0): was die Seewelt nicht selbst weiß – Spielstand, Talente, Gruppe, Lohn. Reine Schnittstelle.
import type { CrewRoster } from '../crew/crewTypes';
import type { FactionId } from '../data/factions';
import type { RaidEntry } from './raidCatalog';
import type { RaidSave } from './raidSave';
import type { SkirmishState } from './skirmish';

export interface RaidHooks {
  roster(): CrewRoster | null;
  raids(): RaidSave | null;
  /** Spielzeit in Sekunden */
  time(): number;
  /** Talent „Entern“ (0,2 = +20 % Enter- und Landkraft) */
  boarding(): number;
  /** Gruppe an Land: Zahl der Spieler und eigener Platz (0 = Anführer) */
  party(): { players: number; index: number };
  /** eigenes Team, Verbündete und wohlgesonnene Mächte: ihre Außenposten halten Freibeuter besetzt */
  friendly(f: FactionId): boolean;
  /** Verwundung, Heilung, Erfahrung der Offiziere: Spielstand geändert */
  changed(): void;
  /** Beutekiste geöffnet */
  won(e: RaidEntry, s: SkirmishState, downed: readonly string[]): void;
}
