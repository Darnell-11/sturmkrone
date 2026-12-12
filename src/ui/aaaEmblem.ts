// Patch 4.9.7b – Sturmkrone-Emblem: die Leviathan-Krone aus dem Key Art als rund maskiertes Medaillon mit Altgold-Ring
// (`public/sturmkrone_emblem.webp`, 256 × 256, 24 KB, erzeugt von `scripts/build-icons.py`). Ein Baustein für Hauptmenü (neben der Wortmarke),
// Pause-Menü und Trailer-Startbild; Browser-Tab und App-Symbole kommen aus denselben Bildern (`favicon_sturmkrone.png` usw.).
// Ersetzt die Linienzeichnung (Krone, Blitz, Wellen) aus 4.9.7a. Boot-Lader und Welt-Lader zeigen kein Emblem.

export const EMBLEM_FILE = 'sturmkrone_emblem.webp';

/** `<img>` des Emblems; `cls` ergänzt die Klasse `aaa-emblem` (Größe setzt das CSS des Ortes) */
export function aaaEmblem(cls = ''): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  return `<img class="aaa-emblem${cls ? ` ${cls}` : ''}" src="${base}${EMBLEM_FILE}" alt="Sturmkrone" width="256" height="256" decoding="async" draggable="false">`;
}
