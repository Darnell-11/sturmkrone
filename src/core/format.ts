// Anzeige-Formate (Deutsch): eine Stelle für Zahlen, Prozent und Entfernungen. Vorher stand der Code an drei Stellen
// (Kompass, HUD, Weltkarte) und `toLocaleString('de-DE')` gut zwanzigmal verstreut.

/** Ganze Zahl mit Tausenderpunkt: 12 500 → „12.500“ */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString('de-DE');

/** Anteil 0 … 1 als Prozent: 0,456 → „46 %“ */
export const fmtPct = (f: number, digits = 0): string => `${(f * 100).toFixed(digits).replace('.', ',')} %`;

/** Zahl mit Komma als Dezimaltrenner: 1.2 → „1,2“ */
export const fmtNum = (n: number, digits = 1): string => n.toFixed(digits).replace('.', ',');

/** Zahl mit höchstens einer Nachkommastelle, die nur steht, wenn es sie gibt: 4.6 → „4,6“, 21 → „21“ */
export const fmtDec = (n: number): string => String(Math.round(n * 10) / 10).replace('.', ',');

/** Eine Seemeile in Metern */
export const SEA_MILE = 1852;
/** Entfernung, überall gleich (Kompass, Karten, Meldungen, Fenster): bis eine halbe Seemeile in Metern („47 m“, „240 m“), darüber in
 *  Seemeilen („1,3 sm“, ab zehn ohne Nachkomma). Kilometer gibt es im Spiel nicht. */
export function fmtDist(m: number): string {
  if (m >= SEA_MILE / 2) { const n = m / SEA_MILE; return `${fmtNum(n, n >= 9.95 ? 0 : 1)} sm`; }
  return `${m < 100 ? Math.max(0, Math.round(m)) : Math.round(m / 10) * 10} m`;
}
