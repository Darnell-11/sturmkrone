// Update 6.0 · Vorräte als kleine Stillleben (public/ui/goods, errechnet mit tools/ui/build_goods_art.py, je 8 – 25 KB). Sie laden erst, wenn ein
// Fenster sie zeigt. Dieselben Bilder stehen am Marktstand, in der Seekiste, in der Schnellleiste und im Kompendium.
export const GOODS_IDS = ['proviant', 'festmahl', 'kraftsaft', 'eisenhaut', 'falkenauge', 'segeltuch', 'planken', 'fajiessenz'] as const;
/** Handelswaren (Kennungen aus `data/economy.ts`) und Beute der Prisen: gerendert mit tools/ui/render_ware_art.py, je eigenes Bild */
export const WARE_IDS = [
  'kanonenstahl', 'hartholz', 'werkzeuge', 'schwefel', 'obsidian', 'schmiedekohle', 'gewuerze', 'stoffe', 'tuch', 'tee', 'wein', 'seide', 'marineausruestung', 'fechtklingen', 'luxusgueter',
  'schiesspulver', 'waffenkisten', 'medizin', 'gold', 'verband', 'rum', 'kaperbrief', 'amulett', 'siegelring', 'talisman', 'schmucktruhe',
] as const;
const HAS = new Set<string>([...GOODS_IDS, ...WARE_IDS]);
/** Bild eines Vorrats oder einer Ware; '' = kein Bild vorhanden */
export const goodsArt = (id: string): string => HAS.has(id) ? `<img class="ico goods" src="${import.meta.env.BASE_URL}ui/goods/${id}.webp" alt="" width="256" height="256" decoding="async" draggable="false">` : '';
