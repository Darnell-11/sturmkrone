// Update 6.0 · Stimmungsbilder: eigene Aufnahmen aus der laufenden Welt (public/ui/scenes, je 20 – 110 KB). Sie laden erst, wenn ein Fenster oder
// ein Ladebild sie zeigt, und gehören nicht ins Vorab-Paket des Service Workers.
export const SCENE_IDS = ['hafen', 'stadt', 'schmiede', 'markt', 'kontor', 'schrein', 'werft', 'taverne', 'rathaus', 'fechtplatz', 'pier', 'hafenamt', 'see', 'nacht', 'orkan'] as const;
export type SceneId = (typeof SCENE_IDS)[number];
/** Bild einer Story-Tafel (`STORY_ART_IDS` in data/storyActs.ts) */
export const storyScene = (id: string): string => `${import.meta.env.BASE_URL}ui/scenes/story_${id}.webp`;
export const scene = (id: SceneId): string => `${import.meta.env.BASE_URL}ui/scenes/${id}.webp`;
