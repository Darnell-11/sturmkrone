/**
 * 4.9.8c-1: Liegeplatz-Vertrag (rein, ohne three.js). Die sichtbare Wassertiefe längs der Liegeplätze eines Stegs ist 1,8 m (innen) bis 3,7 m
 * (Spitze; Etappe-0-Messung am Hauptsteg von Ankerglück, Tiefe aus `seaDepthAt`). Die Stege bleiben, wie sie sind (Geometrie eingefroren):
 * stattdessen entscheidet der Kiel. Bis zur Galeone (46 m, Kiel 1,55 m) liegt jede Klasse mit Luft unter dem Kiel am Steg; Linienschiff
 * (58 m, Kiel 1,78 m) und Leviathan (74 m, Kiel 2,06 m) ankern auf der tiefen Reede – mindestens `FLEET_ANCHOR_CLEAR` (45 m) frei von Stegen,
 * Küste und Schiffen, wie die ankernde Flotte.
 */
import { keelDraftOf } from '../entities/ship/hullMath';
import { FLEET_ANCHOR_CLEAR } from './playerFleet';

export const BERTH = {
  /** sichtbare Wassertiefe längs der Liegeplätze (m) */
  depthMin: 1.8,
  depthMax: 3.7,
  /** Luft unter dem Kiel am Steg (m) */
  keelAir: 0.2,
  /** längste Klasse am Steg (m) */
  pierMaxL: 46,
  /** Abstand der Reede zu Stegen, Küste und Schiffen (m) */
  anchorClear: FLEET_ANCHOR_CLEAR,
  /** Reede: Suchschritte hinaus (m) und höchstens so weit über die Stegspitze */
  step: 10,
  reach: 260,
} as const;

export type BerthMode = 'steg' | 'reede';

/** Am Steg oder auf der Reede? (Länge UND Kiel gegen die flachste sichtbare Tiefe am Liegeplatz) */
export function berthModeOf(c: { L: number; decks: number }): BerthMode {
  return c.L <= BERTH.pierMaxL && keelDraftOf(c) + BERTH.keelAir <= BERTH.depthMin + 1e-9 ? 'steg' : 'reede';
}

/** Luft unter dem Kiel an der flachsten Stelle des Liegeplatzes (negativ = der Kiel stäke sichtbar im Grund) */
export function keelAirAtPier(c: { L: number; decks: number }): number { return BERTH.depthMin - keelDraftOf(c); }

/** Steg als Strecke (a = Land, b = Spitze), halbe Breite */
export interface PierSeg { ax: number; az: number; bx: number; bz: number; hw: number }

/** Abstand eines Punkts zur Stegfläche (m) */
export function pierDist(p: PierSeg, x: number, z: number): number {
  const vx = p.bx - p.ax, vz = p.bz - p.az, l2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((x - p.ax) * vx + (z - p.az) * vz) / l2));
  return Math.max(0, Math.hypot(x - (p.ax + vx * t), z - (p.az + vz * t)) - p.hw);
}

/**
 * Ankerplatz auf der Reede vor einem Steg: hinaus über die Spitze (Stegachse, dann seitlich gefächert), bis der ganze Rumpf (Kreis L/2) mindestens
 * `anchorClear` von Stegen und Küste entfernt ist. `coast(x, z)` = freier Abstand zur Küste (m), `piers` = alle Stege in der Nähe.
 * Kurs parallel zum Steg, Bug hinaus. null = kein Platz in Reichweite.
 */
export function reedeSpot(p: PierSeg, side: 1 | -1, L: number, coast: (x: number, z: number) => number, piers: readonly PierSeg[]): { x: number; z: number; heading: number } | null {
  const vx = p.bx - p.ax, vz = p.bz - p.az, len = Math.hypot(vx, vz) || 1;
  const ux = vx / len, uz = vz / len, nx = -uz, nz = ux;
  const need = BERTH.anchorClear + L / 2;
  for (let out = need; out <= need + BERTH.reach; out += BERTH.step) {
    for (const lat of [0, 0.35, -0.35, 0.7, -0.7]) {
      const l = side * lat * out;
      const x = p.bx + ux * out + nx * l, z = p.bz + uz * out + nz * l;
      if (coast(x, z) < need) continue;
      if (piers.some((q) => pierDist(q, x, z) < need)) continue;
      return { x, z, heading: Math.atan2(ux, uz) };
    }
  }
  return null;
}
