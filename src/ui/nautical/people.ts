// Update 6.0 · Medaillons von Personen: verbindet das Medaillon aus parts.ts mit den 3D-Porträts (ui/portraitRenderer.ts).
import type { OfficerDef } from '../../crew/crewOfficers';
import type { OfficerRole, Sailor } from '../../crew/crewTypes';
import type { CharacterLook } from '../../data/characterParts';
import { facePic, lookFace, officerFace, portraits, portraitUrl, sailorFace, tallFace, type Face } from '../portraitRenderer';
import { SILHOUETTE, medal, type MedalOpts } from './parts';

export type MedalSize = NonNullable<MedalOpts['size']>;

/** Offizier: Seltenheits-Reif, Posten-Wappen, Sterne, Stufe */
export const officerMedal = (d: OfficerDef, o: { stars?: number; size?: MedalSize; role?: OfficerRole | null; wounded?: boolean; level?: number; tip?: string; cls?: string } = {}): string =>
  medal({ ...facePic(officerFace(d)), name: d.name, rarity: d.rarity, size: o.size, stars: o.stars, role: o.role, hurt: o.wounded, level: o.level, tip: o.tip, cls: o.cls });
export const sailorMedal = (s: Sailor, o: { size?: MedalSize; hurt?: boolean; tip?: string; cls?: string } = {}): string =>
  medal({ ...facePic(sailorFace(s)), name: s.name, size: o.size ?? 'sm', color: '#a98048', hurt: o.hurt, tip: o.tip, cls: o.cls });
/** Noch kein fertiges Bild da: das gemerkte (`ui/faceMemo.ts`) hält den Platz, das neue legt sich weich darüber */
const withStill = (p: { img: string; key: string }, still = ''): { img: string; key: string } => (p.img || !still ? p : { ...p, img: still });
/** Jede andere Figur mit bekanntem Aussehen; ohne Aussehen bleibt der Anfangsbuchstabe */
export const lookMedal = (id: string, name: string, look: CharacterLook | null, o: { size?: MedalSize; tone?: string; color?: string; tip?: string; cls?: string; mood?: Parameters<typeof lookFace>[3]; still?: string } = {}): string =>
  medal({ ...(look ? withStill(facePic(lookFace(id, look, o.tone, o.mood)), o.still) : {}), name, size: o.size ?? 'lg', color: o.color, tip: o.tip, cls: o.cls });
/**
 * Bildnis, das seine Fläche füllt (Poster, Akte, Dossier). `tall` = eigenes Großbildnis vom Hut bis zur Hüfte, Pflicht ab etwa 220 px Höhe; bis es
 * entwickelt ist, steht das Medaillonbild in gleichem Ausschnitt an seiner Stelle.
 */
export function posterOf(f: Face, cls = '', tall = false): string {
  const img = (src: string, c = '') => `<img${c} src="${src}" alt="" draggable="false">`;
  if (!tall) { const p = facePic(f); return `<div class="nt-poster${cls ? ` ${cls}` : ''}" data-portrait="${p.key}"><span class="mp">${p.img ? img(p.img) : SILHOUETTE}</span></div>`; }
  const t = tallFace(f), big = portraitUrl(t), small = big ? '' : portraits.peek(f.key);
  return `<div class="nt-poster tall${cls ? ` ${cls}` : ''}" data-portrait="${t.key}"><span class="mp">${big ? img(big) : small ? img(small, ' class="small"') : SILHOUETTE}</span></div>`;
}
/** Bildnis eines Offiziers: der Name kommt vom Aufrufer darüber */
export const posterHtml = (d: OfficerDef, cls = '', tall = false): string => posterOf(officerFace(d), `r-${d.rarity}${cls ? ` ${cls}` : ''}`, tall);
/** Bildnis einer beliebigen Figur (eigener Kapitän, Mitspieler) */
export const lookPoster = (id: string, look: CharacterLook, cls = '', tall = false): string => posterOf(lookFace(id, look), cls, tall);
