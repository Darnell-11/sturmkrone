// Rechnung entlang der Spalten der Mega-Inseln (4.3.6), rein und ohne three.js: Länge eines Linienzugs, Punkt und Richtung bei einer Bogenlänge,
// stehengelassene Brückenstellen. Benutzt von world/megaRifts.ts (Aufbau), SeaWorld (Seekarten-Topografie) und den Tests.
import type { RiftDef } from '../data/settlements';

/** Halbe Breite der stehengelassenen Brückenstelle entlang der Spalte (Brücke 4,6 m breit, etwas Luft) */
export const RIFT_GAP = 3.4;
/** Breite Brücken (Kaiser-Inseln): Öffnung und Fahrbahn so viel breiter */
export const RIFT_WIDE_K = 2;

/** Abstand der Spaltenwand von der Mittellinie: der Aushub (Sohle) reicht genau bis hierhin */
export const riftWallOff = (w: number): number => w / 2 + 0.2;

/** Halbe Breite der Randsperren quer zur Spalte: bis über die Mauerkrone hinaus, damit niemand an den Rand der Spalte hinabsteigt */
export const riftBlockHalf = (w: number): number => w / 2 + 1;

const h01 = (k: number): number => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const wob = (s: number, seed: number, q: number): number => { const u = s / q, i = Math.floor(u), f = u - i, t = f * f * (3 - 2 * f); return h01(i * 1.7 + seed) * (1 - t) + h01((i + 1) * 1.7 + seed) * t; };

/** Breite an den Brücken */
export const riftNeck = (r: Pick<RiftDef, 'w' | 'neck'>): number => r.neck ?? r.w;

/**
 * Halbe Breite der Sohle bei Bogenlänge `s` auf einer Seite (+1 = links der Laufrichtung (−dz, dx)). Kanäle, Gräben, Lava und Klüfte sind überall gleich breit;
 * gewachsene Ufer (`form`) sind unruhig, Lagunen laufen an beiden Enden rund zu, Spitzen (`tip`) spitz. Nie breiter als `w`, an den Brücken genau `neck` (sonst `w`).
 */
export function riftHalf(r: Pick<RiftDef, 'w' | 'cross' | 'form' | 'neck' | 'tip'>, s: number, total: number, side: number): number {
  const w = r.w / 2;
  if (!r.form) return w;
  const reach = r.neck ? 30 : 12;
  let near = 0;
  for (let i = 0; i < r.cross.length; i++) { const t = Math.max(0, Math.min(1, (Math.abs(s - r.cross[i] * total) - 6) / reach)); near = Math.max(near, 1 - t * t * (3 - 2 * t)); }
  const sd = total * 0.37 + side * 11.3;
  if (r.neck) {
    // zur Mündung hin weitet sich der Arm auf die volle Breite
    const e = Math.max(0, Math.min(1, (Math.abs((2 * s) / total - 1) - 0.78) / 0.22)) * (r.tip === 'beide' || (r.tip === 'ende' && s > total / 2) ? 0 : 1);
    let k = 1 - (0.42 * wob(s, sd, 37) + 0.12 * wob(s, sd + 5, 9.5)) * (1 - 0.7 * e);
    const end = r.tip === 'beide' ? Math.min(s, total - s) : r.tip === 'ende' ? total - s : Infinity;
    if (end < 26) k *= Math.pow(Math.max(0, end / 26), 0.7);
    return (w * k) * (1 - near) + (r.neck / 2) * near;
  }
  let k = 1 - (0.24 * wob(s, sd, 21) + 0.09 * wob(s, sd + 5, 7.5)) * (1 - near);
  if (r.form === 'becken') k *= Math.pow(Math.max(0, 1 - Math.abs((2 * s) / total - 1) ** 3), 0.4545);
  return w * k;
}

/** Länge eines Linienzugs */
export function polyLength(pts: readonly (readonly [number, number])[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}

/** Punkt und Richtung bei Bogenlänge s (ohne neue Objekte: Ergebnis in `out`) */
export function pointAt(pts: readonly (readonly [number, number])[], s: number, out: { x: number; z: number; dx: number; dz: number }): { x: number; z: number; dx: number; dz: number } {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], az = pts[i - 1][1], bx = pts[i][0], bz = pts[i][1];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    if (s <= acc + l || i === pts.length - 1) {
      const t = Math.max(0, Math.min(1, (s - acc) / l));
      out.x = ax + (bx - ax) * t; out.z = az + (bz - az) * t; out.dx = (bx - ax) / l; out.dz = (bz - az) / l;
      return out;
    }
    acc += l;
  }
  out.x = pts[0][0]; out.z = pts[0][1]; out.dx = 0; out.dz = 1;
  return out;
}

/** Liegt die Bogenlänge s an einem Übergang (dort bleibt der Boden stehen)? */
export const inCrossing = (rift: Pick<RiftDef, 'cross' | 'wide'>, total: number, s: number): boolean => {
  const gap = rift.wide ? RIFT_GAP * RIFT_WIDE_K : RIFT_GAP;
  for (let k = 0; k < rift.cross.length; k++) if (Math.abs(s - rift.cross[k] * total) < gap) return true;
  return false;
};
