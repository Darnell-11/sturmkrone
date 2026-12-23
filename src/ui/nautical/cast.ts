// Update 6.0 · Gesichter der namentlichen Figuren für Fenster und Gespräche: Kennung → Bildnis.
import { LIFE_BLUEPRINTS } from '../../data/lifeBlueprints';
import { TOWN_NPCS, VILLAGE_NPC_BY_ID } from '../../data/quests';
import { COMMANDER_BY_ID } from '../../data/campaigns';
import { bossLook, commanderLook, envoyLook, harborMasterLook, konradDress, legendLook, townLook, villagerLook } from '../../life/castLook';
import { LEGEND_BY_ID } from '../../data/legends';
import { TEAM_PITCH } from '../../data/allegiance';
import type { PowerId } from '../../data/factions';
import { RAID_BOSSES } from '../../raid/raidBosses';
import type { FactionId } from '../../data/factions';
import type { CharacterLook } from '../../data/characterParts';
import { lookMedal, posterOf, type MedalSize } from './people';
import { lookFace } from '../portraitRenderer';
import { SILHOUETTE } from './parts';

const HOME = Object.values(LIFE_BLUEPRINTS)[0];
const cache = new Map<string, CharacterLook | null>();

/** Aussehen einer Figur: Kennung aus `TOWN_NPCS`, den Dorfleuten, `COMMANDER_BY_ID`, `hafenmeister`, `boss:<macht>`, `legende:<id>` oder `gesandt:<macht>` */
export function castLook(id: string): CharacterLook | null {
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  let l: CharacterLook | null = null;
  if (id === 'hafenmeister') l = harborMasterLook();
  else if (id.startsWith('boss:')) {
    const p = id.slice(5) as FactionId, b = RAID_BOSSES[p];
    l = b ? bossLook(b.id, p, b.def.kit) : null;
  } else if (id.startsWith('legende:')) {
    const d = LEGEND_BY_ID[id.slice(8)];
    l = d ? legendLook(d.id, d.col, d.faction === 'marine') : null;
  } else if (id.startsWith('gesandt:')) l = envoyLook(id.slice(8) as FactionId);
  else {
    const d = TOWN_NPCS.find((n) => n.id === id);
    const v = VILLAGE_NPC_BY_ID[id], c = COMMANDER_BY_ID[id];
    if (d) { l = townLook(HOME.seed, d.id, d.role); if (id === 'konrad') l = konradDress(l); }
    else if (v) l = villagerLook(id, v.role);
    else if (c) l = commanderLook(id, c.nation);
  }
  cache.set(id, l);
  return l;
}
export function castName(id: string): string {
  if (id === 'hafenmeister') return 'Henning Lotblei';
  if (id.startsWith('boss:')) return RAID_BOSSES[id.slice(5) as FactionId]?.name ?? '';
  if (id.startsWith('legende:')) return LEGEND_BY_ID[id.slice(8)]?.n ?? '';
  if (id.startsWith('gesandt:')) return TEAM_PITCH[id.slice(8) as PowerId]?.envoy.split(',')[0] ?? '';
  return TOWN_NPCS.find((n) => n.id === id)?.name ?? VILLAGE_NPC_BY_ID[id]?.name ?? COMMANDER_BY_ID[id]?.name ?? '';
}
/** Bosse und Legenden blicken kampfbereit, Stadtleute freundlich */
const grim = (id: string) => id.startsWith('boss:') || id.startsWith('legende:');
export const castMedal = (id: string, size: MedalSize = 'lg', cls = ''): string => lookMedal(`npc:${id}`, castName(id) || '?', castLook(id), { size, cls, mood: grim(id) ? 'kampf' : 'hafen' });
/** Hochformat-Bildnis (Gespräch, Steckbrief, Siegesbild); `tall` = eigenes Großbildnis */
export function castPoster(id: string, cls = '', tall = false): string {
  const l = castLook(id);
  if (!l) return `<div class="nt-poster ${cls}"><span class="mp">${SILHOUETTE}</span></div>`;
  return posterOf(lookFace(`npc:${id}`, l, grim(id) ? '#ff7a4a' : '#e0b07a', grim(id) ? 'kampf' : 'hafen'), cls, tall);
}
