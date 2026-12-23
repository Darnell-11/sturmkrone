import { heroStyleOf, heroWeaponOf, type HeroWeaponId } from '../../entities/character/heroWeapons';
import type { ActionStyleId } from '../../data/actionKit';
import type { FlagId } from '../../data/ships';

// Update 6.0 · Bilder aller Gegenstände (public/ui/items, je 3 – 20 KB, laden erst, wenn ein Fenster sie zeigt). Galionsfiguren, Waffen, Kleidung,
// Helme und Schultern sind die Modelle des Spiels, die Schiffs-Effekte brennen im echten Kohlenbecken; Platten, Schuppen, Talismane, Flaggen und Zier
// baut tools/ui/render_wear_art.py als kleine Modelle und fotografiert sie im selben Licht.
// Erzeugen: siehe Kopf von tools/ui/build_item_art.py. Neue Kompendium-Einträge brauchen dort einen Lauf (tests/ui600Art.test.ts meldet fehlende Bilder).

/** Bild aus public/ui/items (Dateiname ohne Endung) */
export const itemPic = (file: string, cls = ''): string => `<img class="ico goods${cls && ` ${cls}`}" src="${import.meta.env.BASE_URL}ui/items/${file}.webp" alt="" width="192" height="192" loading="lazy" decoding="async" draggable="false">`;

/** Tuchfarben der Schiffsflagge: Reihenfolge = Endziffer der Bilder `flagtuch_<zeichen>_<n>` (TUCH in tools/ui/render_wear_art.py) */
export const FLAG_CLOTHS = ['#1E1A20', '#A8322A', '#1F4E79', '#2F6E4F', '#4A2E6E', '#E3B04B'] as const;
/** Flagge auf dem gewählten Tuch (Werft, Reiter „Anstrich“) */
export const flagPic = (id: FlagId, cloth: string): string => itemPic(`flagtuch_${id}_${Math.max(0, FLAG_CLOTHS.findIndex((c) => c === cloth.toUpperCase()))}`);

/** Waffenlinie (`schwert`, `faust`, `effekt`) → Waffe, die das Bild zeigt; die eigene Klasse setzt ihre Linie selbst */
const LINE: Record<string, HeroWeaponId> = { schwert: 'w_saebel', faust: 'w_schlagring', effekt: 'w_feuer' };
/** Waffe der eigenen Klasse für Schmiede, Seekiste und Kompendium (ruft das Spiel beim Klassenwechsel) */
export function setOwnWeapon(act: ActionStyleId, style: Parameters<typeof heroWeaponOf>[0]): void {
  const w = heroWeaponOf(style, act), k = heroStyleOf(w);
  LINE[k === 'faust' || k === 'effekt' ? k : 'schwert'] = w;
}
/** Dateiname zum Kompendium-Schlüssel (`set:ritter_head`, `weapon:schwert:3`, `armor:2` …) */
export function picFile(id: string): string {
  const [k, a, b] = id.split(':');
  return k === 'weapon' && LINE[a] ? `${LINE[a]}_${b}` : id.replace(/:/g, '_');
}
