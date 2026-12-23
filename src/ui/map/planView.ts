// 6.0 – Kartenblatt und Kamera: beide Karten benutzen dieselbe Rechnung. Ein Blatt hat Mitte, halbe Größe (Meter) und den Maßstab, bei dem es die
// Zeichenfläche genau füllt (1×). Rein, x nach Westen gespiegelt wie überall. Darüber hinaus wechselt `mapScreen.ts` zur anderen Karte.
import type { ArtView, PlanSheet } from './planArt';

export interface Cam { cx: number; cz: number; s: number }
/** Blatt samt höchster Vergrößerung */
export interface SheetBox { cx: number; cz: number; sx: number; sz: number; base: number; max: number }

/** Höchste Vergrößerung der Ortskarte: rund neun Bildpunkte je Meter, mindestens 3× */
export const planZoomMax = (sh: Pick<PlanSheet, 'base'>): number => Math.max(3, Math.min(12, 9 / sh.base));

/** Kamera in das Blatt zwingen: nie über den Blattrand hinaus, nie weiter weg als 1× */
export function clampCam<T extends Cam>(v: T, w: number, h: number, sh: SheetBox): T {
  v.s = Math.max(sh.base, Math.min(sh.base * sh.max, v.s));
  const lx = Math.max(0, sh.sx - w / 2 / v.s), lz = Math.max(0, sh.sz - h / 2 / v.s);
  v.cx = Math.max(sh.cx - lx, Math.min(sh.cx + lx, v.cx));
  v.cz = Math.max(sh.cz - lz, Math.min(sh.cz + lz, v.cz));
  return v;
}

/** Punkt → Bildschirm */
export function planToScreen(v: Pick<ArtView, 'cx' | 'cz' | 's' | 'w' | 'h'>, x: number, z: number, out: { x: number; y: number }): { x: number; y: number } {
  out.x = v.w / 2 - (x - v.cx) * v.s; out.y = v.h / 2 - (z - v.cz) * v.s;
  return out;
}
/** Bildschirm → Punkt */
export function planFromScreen(v: Pick<ArtView, 'cx' | 'cz' | 's' | 'w' | 'h'>, sx: number, sy: number, out: { x: number; z: number }): { x: number; z: number } {
  out.x = v.cx - (sx - v.w / 2) / v.s; out.z = v.cz - (sy - v.h / 2) / v.s;
  return out;
}

/** Zoom um einen Bildschirmpunkt: `wx`/`wz` bleiben unter (sx, sy) liegen */
export function anchorCam(v: Cam, w: number, h: number, sx: number, sy: number, wx: number, wz: number): void {
  v.cx = wx + (sx - w / 2) / v.s;
  v.cz = wz + (sy - h / 2) / v.s;
}

/**
 * Übergang zwischen den Karten: der Punkt `f` (Inselmitte) wandert auf dem Bildschirm geradeaus, während der Maßstab gleichmäßig wächst oder
 * schrumpft – so liest es sich als eine einzige Bewegung, auch wenn der Maßstab sich verfünfzigfacht. `k` 0 … 1.
 */
export function flightCam(a: Cam, b: Cam, f: { x: number; z: number }, k: number, out: Cam): Cam {
  const s = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * k);
  const ox = -(f.x - a.cx) * a.s, oy = -(f.z - a.cz) * a.s, px = -(f.x - b.cx) * b.s, py = -(f.z - b.cz) * b.s;
  out.s = s; out.cx = f.x + (ox + (px - ox) * k) / s; out.cz = f.z + (oy + (py - oy) * k) / s;
  return out;
}
/** Sanfter Verlauf 0 … 1 zwischen `a` und `b` */
export const ramp = (k: number, a: number, b: number): number => { const t = Math.max(0, Math.min(1, (k - a) / (b - a))); return t * t * (3 - 2 * t); };
