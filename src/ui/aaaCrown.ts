// Patch 4.9.7b-Logo – die freigestellte Sturmkrone als Logo: ein transparentes WebP (`public/sturmkrone_crown.webp`, ≤ 65 KB, erzeugt von
// `scripts/build-icons.py` aus der Rohdatei mit Alpha-Kanal, Rand entsäumt) ohne Kreis, ohne Rahmen, ohne Kasten. Sie thront frei über der
// Oberfläche; Rücklicht und Tiefenschatten setzt das CSS des Ortes (`filter: drop-shadow`, `aaa.css`). Ein Baustein für Hauptmenü (oben links),
// Pause-Menü und Trailer-Startbild; Browser-Tab und App-Symbole kommen aus derselben Datei (`favicon_sturmkrone.png` usw.).
// Ersetzt das runde Medaillon aus 4.9.7b und die Linienzeichnung aus 4.9.7a. Boot-Lader und Welt-Lader zeigen kein Logo.

export const CROWN_FILE = 'sturmkrone_crown.webp';
/** Pixelmaße der Datei (nur für das Seitenverhältnis, damit beim Laden nichts springt) */
export const CROWN_W = 640;
export const CROWN_H = 629;

/** Freigestellte Krone als `<img class="aaa-crown …">`. Die Größe setzt das CSS des Ortes; `alt` leer = Zierde (der Name steht dann im Text daneben). */
export function aaaCrown(cls = '', alt = ''): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  return `<img class="aaa-crown${cls ? ` ${cls}` : ''}" src="${base}${CROWN_FILE}" alt="${alt}" width="${CROWN_W}" height="${CROWN_H}" decoding="async" draggable="false">`;
}
