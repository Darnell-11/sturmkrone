// Anzeige-Daten der Raids (6.0): Tribut einer Festung und das Siegesbild „Festung erobert!“ (rein, ohne three.js und DOM).
import { RARITY } from '../data/rarity';
import type { IslandDef } from '../data/regions';
import { SPOILS, type RaidEntry } from '../raid/raidCatalog';
import type { RaidEnd } from '../raid/raidDirector';
import type { PersonalLoot, RaidLootItem } from '../raid/raidLoot';
import { OCCUPATION, tributeAmount } from '../raid/occupation';
import type { PendingChoice } from '../raid/raidSave';
import type { FortressScene } from '../ui/raidScreens';
import { fmtInt } from './format';

/** Was eine besetzte Festung je Tribut abwirft */
export const raidTribute = (def: IslandDef, conquests: number): NonNullable<FortressScene['tribute']> => ({ ...tributeAmount(def.level ?? 15, conquests), minutes: OCCUPATION.minutes });

const LOOT_ICON: Partial<Record<RaidLootItem['kind'], FortressScene['loot'][number]['icon']>> = { gold: 'gold', xp: 'star', gear: 'shield', warlord: 'shield', seal: 'crown', shard: 'gem', sail: 'ship', ornament: 'anchor' };
function lootLine(it: RaidLootItem): FortressScene['loot'][number] {
  const label = it.kind === 'seal' || it.kind === 'shard' ? `${it.amount ?? 1} × ${it.label}` : it.kind === 'gold' ? `${fmtInt(it.amount ?? 0)} Gold` : it.kind === 'xp' ? `${fmtInt(it.amount ?? 0)} Erfahrung` : it.label;
  const note = it.kind === 'sail' ? 'Segel' : it.kind === 'ornament' ? 'Verzierung' : it.kind === 'gear' || it.kind === 'warlord' ? 'Ausrüstung' : '';
  const icon = LOOT_ICON[it.kind] ?? 'gem';
  return { label, icon, color: RARITY[it.rarity].col, note: it.fresh ? note : [note, 'schon in deinem Besitz'].filter(Boolean).join(', ') };
}

/** Siegesbild: nach einem Neuladen fehlen Bilanz und Einzelbeute (sie sind längst gutgeschrieben), die Wahl bleibt */
export function siegeScene(e: RaidEntry, p: PendingChoice, end: RaidEnd | null, loot: PersonalLoot | null, tribute: FortressScene['tribute']): FortressScene {
  const S = SPOILS.big;
  return {
    name: e.name, boss: e.captain, seconds: end?.seconds ?? 0, tally: end?.tally ?? null, loot: loot?.items.map(lootLine) ?? [], tribute,
    plunder: { gold: Math.round((S.gold(e.level) * (p.first ? 1 : 0.8)) / 100) * 100, letters: `${S.letters[0]} bis ${S.letters[1]}` },
  };
}
