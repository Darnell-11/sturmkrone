/**
 * Patch 4.9.8b – Inselleben je Insel (Kennung → `IslandLifeBlueprint`). Die Seewelt fragt nur diese Tabelle; eine neue belebte Insel ist ein
 * Eintrag hier plus ihr Blueprint (Vorlage: `ankerLifeBlueprint.ts`, zweites Beispiel ohne Sonderfälle: `outpostLifeBlueprint.ts`).
 */
import type { IslandLifeBlueprint } from '../life/islandLifeBlueprint';
import { ANKER_LIFE } from './ankerLifeBlueprint';

export const LIFE_BLUEPRINTS: Readonly<Record<string, IslandLifeBlueprint>> = {
  [ANKER_LIFE.id]: ANKER_LIFE,
};
