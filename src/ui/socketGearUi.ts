// Update 6.0 – Socket-Ausrüstung in der Oberfläche: Auslage des Kaper-Münzen-Kontors (drei Stücke je See-Tag). Reine Zeichenketten; Kauf und
// Regeln liegen in `Game.buySocket` und `gear600/drops.ts`.
import { RARITY_INFO } from '../crew/crewData';
import { GEAR_SET_BY_ID } from '../data/gear';
import { SOCKET_CAT_LABEL, socketIcon } from '../gear600/catalog';
import type { SocketOffer } from '../gear600/drops';
import { esc } from './dom';
import { chip, glyph, heading } from './nautical/parts';

/** Auslage: Bild, Name, Set, Platz, Güte und Preis je Stück */
export function socketOffersHtml(offers: readonly SocketOffer[], coins: number): string {
  if (!offers.length) return '';
  return `<section class="nt-panel sg-stall">${heading('Aus dem Waffenschrank des Kontors', 'Sichtbare Ausrüstung, die Auslage wechselt mit jedem See-Tag')}
    <div class="sg-row">${offers.map(({ piece: p, coins: price }) => {
    const ok = coins >= price, set = GEAR_SET_BY_ID[p.set]?.n ?? '';
    return `<button class="nt-card sg-ware" style="--q:var(--nt-r-${p.rarity})" data-a="shopGear" data-id="${p.id}"${ok ? '' : ' disabled'}>
        <span class="sg-pic"><img src="${import.meta.env.BASE_URL}${socketIcon(p.id)}" alt="" loading="lazy" decoding="async" draggable="false"></span>
        <b>${esc(p.n)}</b><small>${esc(set)} · ${esc(SOCKET_CAT_LABEL[p.cat] ?? '')}</small>${chip(RARITY_INFO[p.rarity].label, { dot: true, color: `var(--nt-r-${p.rarity})` })}
        <em>${glyph('coins')}${price}${ok ? '' : `<i>dir fehlen ${price - coins}</i>`}</em></button>`;
  }).join('')}</div></section>`;
}
