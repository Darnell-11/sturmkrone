// Update 6.0 · Flaggen der Mächte als Bild für Fenster (gemalt von render/heraldry.ts, einmal je Macht, PNG im Speicher).
import type { FactionId } from '../../data/factions';
import { FACTIONS } from '../../data/factions';
import { paintFactionFlag } from '../../render/heraldry';
import { esc } from '../dom';

const cache = new Map<FactionId, string>();
export function flagUrl(id: FactionId): string {
  if (typeof document === 'undefined') return ''; // Prüflauf ohne Seite
  let u = cache.get(id);
  if (u === undefined) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 160;
    const g = c.getContext('2d');
    if (g) paintFactionFlag(id, g, 256, 160);
    u = g ? c.toDataURL('image/webp', 0.85) : '';
    cache.set(id, u);
  }
  return u;
}
/** Tuchflagge mit Falten und Schatten (`.nt-flag`) */
export const flag = (id: FactionId, cls = ''): string => `<span class="nt-flag${cls ? ` ${cls}` : ''}"><img src="${flagUrl(id)}" alt="Flagge: ${esc(FACTIONS[id].name)}" draggable="false"></span>`;
