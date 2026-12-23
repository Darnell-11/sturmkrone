// Update 6.0 · Freie Fläche des Bildes (rein, ohne DOM): wohin eine Meldung ausweicht, wenn in der Mitte ein Fenster steht, und wie weit eine
// Schadenszahl rücken muss, damit sie nicht unter einer HUD-Tafel verschwindet. Gemessen wird in `Hud.blocks()`, gerechnet nur hier.

/** Belegtes Rechteck in Bildpunkten */
export interface Box { l: number; t: number; r: number; b: number }

/**
 * Oberkante für eine Meldung der Größe w × h um die Mittelachse `cx`: die gewünschte Höhe, sonst der nächste freie Platz darunter.
 * Zu jedem Fenster bleiben mindestens `air` Punkte Luft. `null` = kein Platz über `limit` (Oberkante der Leisten unten) – die Meldung wartet dann.
 */
export function noticeSlot(want: number, w: number, h: number, cx: number, blocks: readonly Box[], limit: number, gap = 10, air = 7): number | null {
  let y = want;
  for (let i = 0; i <= blocks.length; i++) {
    const hit = blocks.filter((q) => q.l < cx + w / 2 && q.r > cx - w / 2 && q.t < y + h + air && q.b > y - air);
    if (!hit.length) return y + h <= limit ? y : null;
    y = Math.max(...hit.map((q) => q.b)) + gap;
  }
  return null;
}

/**
 * Oberkante für eine Meldung in einem Menü ohne freie Fußleiste: unten am Bild, sonst über den Knöpfen, die dort stehen. Höher als bis zur
 * Zeile `top` steigt sie nicht – dann liefert das `null` und die Meldung wartet.
 */
export function noticeAbove(bottom: number, h: number, l: number, r: number, keys: readonly Box[], top: number, gap = 8): number | null {
  let y = bottom - h;
  for (let i = 0; i <= keys.length; i++) {
    const hit = keys.filter((q) => q.l < r && q.r > l && q.t < y + h + gap / 2 && q.b > y - gap / 2);
    if (!hit.length) return y >= top ? y : null;
    y = Math.min(...hit.map((q) => q.t)) - h - gap;
  }
  return null;
}

/**
 * Freier Platz (linke obere Ecke) für eine w × h große Tafel im Rahmen `area`, so nah wie möglich an der Wunschlage; zu jeder belegten Fläche
 * bleiben `gap` Punkte Luft. Geprüft werden die Wunschlage, die Bildränder und jede Kante der belegten Flächen. `null` = nirgends Platz.
 */
export function freeSlot(w: number, h: number, area: Box, blocks: readonly Box[], want: { x: number; y: number }, gap = 8): { x: number; y: number } | null {
  const x1 = area.r - w, y1 = area.b - h, e = 0.5;
  if (x1 < area.l - e || y1 < area.t - e) return null;
  const xs = [Math.max(area.l, Math.min(x1, want.x)), area.l, x1], ys = [Math.max(area.t, Math.min(y1, want.y)), area.t, y1];
  for (const q of blocks) { xs.push(q.l - gap - w, q.r + gap); ys.push(q.t - gap - h, q.b + gap); }
  let best: { x: number; y: number } | null = null, cost = Infinity;
  for (const x of xs) {
    if (x < area.l - e || x > x1 + e) continue;
    for (const y of ys) {
      const c = Math.abs(x - want.x) + Math.abs(y - want.y);
      if (c >= cost || y < area.t - e || y > y1 + e) continue;
      if (blocks.some((q) => x < q.r + gap - e && x + w > q.l - gap + e && y < q.b + gap - e && y + h > q.t - gap + e)) continue;
      cost = c; best = { x, y };
    }
  }
  return best;
}

/**
 * Ersatzplatz: Oberkante für eine h hohe Tafel, die eine zurücktretende Tafel `spot` ablöst (senkrecht mittig, höhere ragen nach unten hinaus).
 * Was selbst in `spot` liegt, tritt mit zurück. `null` = sie würde auf eine Nachbartafel ragen.
 */
export function standIn(h: number, spot: Box, blocks: readonly Box[], air = 3): number | null {
  const y = spot.t + Math.max(0, (spot.b - spot.t - h) / 2), e = 1;
  const inside = (q: Box) => q.l >= spot.l - e && q.r <= spot.r + e && q.t >= spot.t - e && q.b <= spot.b + e;
  return blocks.some((q) => !inside(q) && q.l < spot.r && q.r > spot.l && q.t < y + h + air && q.b > y + e) ? null : y;
}

const hits = (x: number, y: number, hw: number, hh: number, blocks: readonly Box[]): boolean => {
  for (let i = 0; i < blocks.length; i++) { const q = blocks[i]; if (x + hw > q.l && x - hw < q.r && y + hh > q.t && y - hh < q.b) return true; }
  return false;
};

/**
 * Mittelpunkt (x, y) einer Zahl mit halber Breite/Höhe (hw, hh) auf kürzestem Weg neben alle Tafeln und ganz in das Bild rücken; schreibt in
 * `out`. Geprüft wird jeder Platz gegen ALLE Tafeln (sonst schiebt die linke Spalte die Zahl in den Chat und der Chat sie zurück). Ist nirgends
 * Platz, bleibt die Zahl, wo sie ist. Liefert `true`, wenn die Zahl verschoben wurde (oder werden müsste).
 */
export function keepClear(x: number, y: number, hw: number, hh: number, W: number, H: number, blocks: readonly Box[], out: { x: number; y: number }, m = 6): boolean {
  const x0 = hw + m, x1 = W - hw - m, y0 = hh + m, y1 = H - hh - m;
  const px = Math.max(x0, Math.min(x1, x)), py = Math.max(y0, Math.min(y1, y));
  out.x = px; out.y = py;
  if (!hits(px, py, hw, hh, blocks)) return px !== x || py !== y;
  let best = Infinity;
  const go = (nx: number, ny: number) => {
    const d = Math.abs(nx - px) + Math.abs(ny - py);
    if (d >= best || nx < x0 || nx > x1 || ny < y0 || ny > y1 || hits(nx, ny, hw, hh, blocks)) return;
    best = d; out.x = nx; out.y = ny;
  };
  for (let i = 0; i < blocks.length; i++) {
    const q = blocks[i];
    go(q.r + hw + 4, py); go(q.l - hw - 4, py); go(px, q.b + hh + 4); go(px, q.t - hh - 4);
    // an der Kante entlang ausweichen, wenn der direkte Platz daneben schon belegt ist
    for (let k = 0; k < blocks.length; k++) { const p = blocks[k]; go(q.r + hw + 4, p.b + hh + 1); go(q.r + hw + 4, p.t - hh - 1); go(q.l - hw - 4, p.b + hh + 1); go(q.l - hw - 4, p.t - hh - 1); }
  }
  return true;
}
