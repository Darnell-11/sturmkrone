// Lebensbalken dicht stehender Gegner entzerren (6.0): der Balken des nächsten Gegners bleibt über seinem Kopf, alle dahinter weichen Reihe um Reihe nach
// oben aus. Findet einer binnen `BAR_ROWS` Reihen keinen Platz, wird er nicht gezeigt – lieber ein lesbarer Balken als fünf übereinander. Rein, ohne DOM.

/** Ein Balken auf dem Bildschirm: Mitte, Unterkante, Breite, Höhe, Tiefe (klein = nah); Ergebnis: Versatz nach oben (px), −1 = kein Platz */
export interface ScreenBar { sx: number; sy: number; w: number; h: number; z: number; up: number }

/** Höchstzahl Reihen übereinander, Abstand zwischen zwei Balken (px) */
export const BAR_ROWS = 4, BAR_GAP = 3;

/** Versätze setzen; `list` wird nach Tiefe sortiert (kein neues Feld je Bild) */
export function spreadBars(list: ScreenBar[]) {
  // Einfügesortieren: fast sortiert von Bild zu Bild, ohne Speicher
  for (let i = 1; i < list.length; i++) { const b = list[i]; let j = i - 1; while (j >= 0 && list[j].z > b.z) { list[j + 1] = list[j]; j--; } list[j + 1] = b; }
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    let up = 0, rows = 0;
    for (let again = true; again && up >= 0;) {
      again = false;
      for (let j = 0; j < i; j++) {
        const o = list[j];
        if (o.up < 0 || Math.abs(o.sx - b.sx) >= (o.w + b.w) / 2 + BAR_GAP) continue;
        const ob = o.sy - o.up, bb = b.sy - up;
        if (bb - b.h - BAR_GAP >= ob || ob - o.h - BAR_GAP >= bb) continue;
        // über den belegten Balken rücken und von vorn prüfen
        up = b.sy - (ob - o.h - BAR_GAP);
        if (++rows >= BAR_ROWS) up = -1; else again = true;
        break;
      }
    }
    b.up = up;
  }
}
