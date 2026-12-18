// Ziel auf der Seite der Spielfigur, das Gegner statt ihr angreifen können (Trupps, `combat.allies`).
// Reiner Typ ohne three.js: früher in `entities/ally.ts` (Offiziere der Crew, mit der Crew entfernt).
import type { EntityId } from '../sim/entityId';

/** Ziel, das Gegner statt der Spielfigur angreifen können */
export interface AllyTarget {
  /** Kennung (Bedrohungstabelle der Hauptmänner und Bosse) */
  readonly entityId?: EntityId;
  x: number; y: number; z: number; radius: number;
  readonly alive: boolean;
  /** Name für Anzeigen (z. B. wer das Ziel eines Bosses ist) */
  readonly label?: string;
  /** Zieht Gegner besonders an (Tanks) */
  readonly taunt: boolean;
  receive(dmg: number, dirX: number, dirZ: number): void;
  /** 4.7B: Heilung durch einen Priester (Anteil der Höchst-LP); fehlt sie, heilt nichts */
  heal?(frac: number): void;
}
