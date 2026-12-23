// Karten-Tests: Zeichenfläche ohne Browser (merkt sich Texte, Textbreite = 6,5 px je Zeichen), Ansicht wie im Kartenfenster und Überlappungs-Zähler
import { MAP_ZOOM_MAX, type MapView } from '../../src/ui/mapView';
import { chartSheetOf } from '../../src/ui/map/chartArt';
import { lastLabels } from '../../src/ui/map/chartLive';
import { clampCam } from '../../src/ui/map/planView';

(globalThis as { Path2D?: unknown }).Path2D ??= class { moveTo() {} lineTo() {} closePath() {} arc() {} addPath() {} rect() {} quadraticCurveTo() {} bezierCurveTo() {} ellipse() {} };

export function fakeCtx(texts: string[]): CanvasRenderingContext2D {
  const grad = { addColorStop() {} };
  const target: Record<string, unknown> = {
    measureText: (t: string) => ({ width: t.length * 6.5 }),
    fillText: (t: string) => { texts.push(t); },
    createRadialGradient: () => grad, createLinearGradient: () => grad, createConicGradient: () => grad, createPattern: () => null,
  };
  return new Proxy(target, { get: (o, k: string) => (k in o ? o[k] : () => undefined), set: (o, k: string, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
}

/** Ansicht der Seekarte bei diesem Zoom (1× = ganze Welt), auf dem Blatt gehalten wie im Spiel */
export function chartView(w: number, h: number, zoom: number, cx = 0, cz = 0): MapView {
  const b = chartSheetOf(w, h, 1), c = clampCam({ cx, cz, s: b.base * zoom }, w, h, { cx: 0, cz: 0, sx: b.sx, sz: b.sz, base: b.base, max: MAP_ZOOM_MAX });
  return { cx: c.cx, cz: c.cz, scale: c.s };
}

/** Zahl der sich überlappenden Paare unter allen Beschriftungen und Zeichen des letzten Bildes. Freigehaltene Flächen (Bogenschriften, Großinseln) dürfen auf
 *  früher gesetzten Zeichen liegen; was danach gesetzt wird, darf sie nicht berühren. */
export function overlaps(L: { count: number; at: (i: number, out: number[]) => number[]; reserved?: (i: number) => boolean } = lastLabels()): number {
  const a: number[] = [], b: number[] = [];
  let bad = 0;
  for (let i = 0; i < L.count; i++) for (let j = i + 1; j < L.count; j++) { if (L.reserved?.(j)) continue; L.at(i, a); L.at(j, b); if (a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) bad++; }
  return bad;
}
