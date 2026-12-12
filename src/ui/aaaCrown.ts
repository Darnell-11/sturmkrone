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

// 4.9.7b-Lockup – das breite Titel-Lockup (Krone, Drachen-Medaillon, Schriftzug, Kompass-Zierleiste) nur im Hauptmenü. Pause, Trailer-Startbild,
// Lader und Icons behalten die Krone. Die Effekte sind reines CSS (`aaa.css`, Abschnitt „Titel-Lockup“): ein mit dem Logo selbst maskierter
// Glanzstreifen (`.lk-sheen`, Maske = dieselbe Datei über `--lk-src`, damit der Pfad die Basis-Adresse der Seite trägt), atmendes Kronenlicht
// hinter der Mittelspitze (`.lk-glow`) und sechs Goldfunken (`.lk-sparks b`, nur `transform`/`opacity`). Kein Skript, keine Schleife: verlässt
// man das Hauptmenü, wird es ausgeblendet (`hidden`) und mit ihm endet jede Animation; das nächste Menü ersetzt den Baustein.
export const LOCKUP_FILE = 'sturmkrone_lockup.webp';
export const LOCKUP_W = 960;
export const LOCKUP_H = 515;
export const LOCKUP_SPARKS = 6;

/** Titel-Lockup mit Glanz, Kronenlicht und Funken (rein dekorativ: der Name steht als `h1.sr-only` daneben). */
export function aaaLockup(): string {
  const base = import.meta.env?.BASE_URL ?? '/';
  const src = `${base}${LOCKUP_FILE}`;
  return `<div class="lk" style="--lk-src: url('${src}')" aria-hidden="true"><i class="lk-glow"></i>`
    + `<img class="aaa-lockup" src="${src}" alt="" width="${LOCKUP_W}" height="${LOCKUP_H}" decoding="async" draggable="false">`
    + `<i class="lk-sheen"></i><i class="lk-sparks">${'<b></b>'.repeat(LOCKUP_SPARKS)}</i></div>`;
}
