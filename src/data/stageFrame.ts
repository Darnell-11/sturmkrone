/**
 * Bildausschnitt der Editor-Bühne (6.0), rein: die ganze Figur samt Hut und Rückenteil füllt einen festen Anteil der freien Fläche zwischen
 * Kopfleiste, Tafel und Fußleiste und steht genau in deren Mitte – auf jedem Seitenverhältnis.
 */
/** Freie Fläche als Anteile des Bildes (0 … 1, Ursprung oben links) */
export interface FreeRect { x: number; y: number; w: number; h: number }
/** Ausmaß der Figur: Oberkante (m über dem Boden) und größter Abstand von der Drehachse (m) */
export interface FigureExtent { top: number; r: number }

/** Anteil der freien Höhe: ganze Figur im Quer- und Hochformat, Oberkörper (ab Oberschenkel) */
export const FIT = { ganz: 0.75, ganzPortrait: 0.86, oberkoerper: 0.9, hips: 0.46, width: 0.96 } as const;

/** Höhe der Kamera über der Blickhöhe (wie `EditorStage.frame` ohne Umkreisen) */
export const camRise = (zoom: number): number => 0.35 * Math.min(1, zoom + 0.2);

/** Bildhöhe (−1 … 1) eines Punkts in Höhe `y` auf der Drehachse */
export function screenY(y: number, lookY: number, dist: number, rise: number, tanHalf: number): number {
  const d = y - lookY;
  return ((d * dist) / (dist * dist + rise * rise - d * rise)) / tanHalf;
}

/**
 * Zoom (Anteil von `base` Metern) und Blickhöhe, mit denen [y0, y1] den Anteil `fill` der freien Höhe füllt und mittig steht; die Breite `r`
 * bleibt in der freien Breite.
 */
export function fitFigure(o: { fov: number; aspect: number; base: number; free: FreeRect; y0: number; y1: number; r: number; fill: number }): { zoom: number; lookY: number } {
  const t = Math.tan((o.fov * Math.PI) / 360), want = Math.max(0.05, o.free.h * o.fill);
  let dist = o.base, look = (o.y0 + o.y1) / 2;
  for (let i = 0; i < 14; i++) {
    const rise = camRise(dist / o.base), a = screenY(o.y0, look, dist, rise, t), b = screenY(o.y1, look, dist, rise, t);
    look += ((a + b) / 2) * dist * t;
    dist *= (b - a) / 2 / want;
  }
  const wide = o.r / (t * o.aspect * Math.max(0.05, o.free.w) * FIT.width);
  return { zoom: Math.max(dist, wide) / o.base, lookY: look };
}
