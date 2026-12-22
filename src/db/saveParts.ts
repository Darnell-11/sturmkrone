// 6.0: Aufteilung eines Spielstands auf die Bereiche der Datenbank (sturmkroneDb.ts) – rein und verlustfrei. Jeder Pfad gehört genau einem Bereich;
// alles, was hier nicht steht (auch Felder künftiger Versionen), bleibt in `profiles`. Zusammengesetzt ergibt sich wieder derselbe Stand.
import { isRecord } from '../core/sanitize';

export const SAVE_STORES = ['profiles', 'worldState', 'crewAndFleet', 'inventoryAndLoot', 'expeditions', 'storyAndRaids'] as const;
export type SaveStoreName = (typeof SAVE_STORES)[number];
export type SavePart = Record<string, unknown>;
export type SaveParts = Record<SaveStoreName, SavePart>;

/** Welche Pfade in welchen Bereich gehören (tiefere Pfade gehen vor: `progress.economy` liegt beim Inventar, der Rest von `progress` bei der Geschichte) */
export const PART_PATHS: Record<Exclude<SaveStoreName, 'profiles'>, readonly string[]> = {
  // Zeit, Wetter, Ereignisse, Ökosystem der Mächte, Einfluss, eroberte Inseln samt Tribut-Uhren
  worldState: ['world', 'progress.conquest', 'progress.standing', 'progress.reputation', 'progress.maps'],
  // Offiziere, Matrosen, Verträge, Pity und Wunsch, Schiffe, Ausbau, Formation
  crewAndFleet: ['roster', 'ship', 'armada', 'crew', 'fleet', 'fleet5'],
  // Gold, Waren und Material, Munition, Ausrüstung, Schmuck, Kaperbriefe und -Münzen, Verbände und Rum, Freischaltungen
  inventoryAndLoot: ['player.gold', 'gear', 'progress.economy', 'progress.unlocks', 'progress.adminCosmetics', 'roster.letters', 'roster.coins', 'roster.bandages', 'roster.rum', 'roster.trinkets', 'ship.cosmetics'],
  // See-Expeditionen (echte Wanduhr-Zeiten) und ihre Logbücher
  expeditions: ['armada.expeditions', 'armada.logs'],
  // Kampagne, Entscheidungen, Aufträge, Merker, Legenden, Talente und Techniken, Stand aus 1.0
  storyAndRaids: ['progress', 'legends', 'talents', 'skills', 'legacy10'],
};

const ORDER = (Object.entries(PART_PATHS) as [SaveStoreName, readonly string[]][])
  .flatMap(([store, paths]) => paths.map((path) => ({ store, path, keys: path.split('.') })))
  .sort((a, b) => b.keys.length - a.keys.length);

const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Zerlegt einen Stand; der übergebene Stand bleibt unverändert (die Teile verweisen auf dieselben Unterobjekte) */
export function splitSave(save: Record<string, unknown>): SaveParts {
  const root: Record<string, unknown> = { ...save };
  const parts: SaveParts = { profiles: root, worldState: {}, crewAndFleet: {}, inventoryAndLoot: {}, expeditions: {}, storyAndRaids: {} };
  const own = new Set<unknown>([root]);
  for (const { store, path, keys } of ORDER) {
    let at: Record<string, unknown> | null = root;
    // erst prüfen, ob es den Pfad gibt – sonst würde unnötig kopiert
    for (let i = 0; at && i < keys.length - 1; i++) at = has(at, keys[i]) && isRecord(at[keys[i]]) ? (at[keys[i]] as Record<string, unknown>) : null;
    if (!at || !has(at, keys[keys.length - 1])) continue;
    at = root;
    for (let i = 0; i < keys.length - 1; i++) {
      let next: Record<string, unknown> = at[keys[i]] as Record<string, unknown>;
      if (!own.has(next)) { next = { ...next }; own.add(next); at[keys[i]] = next; }
      at = next;
    }
    const leaf = keys[keys.length - 1];
    parts[store][path] = at[leaf];
    delete at[leaf];
  }
  return parts;
}

/** Setzt die Bereiche wieder zu einem Stand zusammen (die Teile bleiben unverändert) */
export function joinSave(parts: SaveParts): Record<string, unknown> {
  const root: Record<string, unknown> = { ...parts.profiles };
  const own = new Set<unknown>([root]);
  for (let n = ORDER.length - 1; n >= 0; n--) {
    const { store, path, keys } = ORDER[n];
    if (!has(parts[store], path)) continue;
    let at = root;
    for (let i = 0; i < keys.length - 1; i++) {
      const old = at[keys[i]];
      if (own.has(old)) { at = old as Record<string, unknown>; continue; }
      const next: Record<string, unknown> = isRecord(old) ? { ...old } : {};
      own.add(next);
      at[keys[i]] = next;
      at = next;
    }
    at[keys[keys.length - 1]] = parts[store][path];
  }
  return root;
}
