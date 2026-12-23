// 6.0 · Bauwerke als Ziel der Breitseite (rein, ohne three.js): Küstenturm, Batterie, Seetor, Ketten-Bastion.
import { wrapAngle } from '../core/mathUtil';

/** Angaben wie ein liegendes Schiff (die Salve rechnet damit denselben Vorhalt), dazu die Treffhöhe */
export interface AimSpot {
  readonly id: string;
  x: number; z: number; aimY: number;
  readonly heading: 0; readonly speed: 0; readonly cls: { readonly L: number };
  alive: boolean;
  /** Das Gefecht läuft: liegt es näher als ein Feindschiff im selben Fächer, wird es zuerst beschossen */
  hot: boolean;
  /** Begleitschiffe beschießen es auf „Aggressiv“ und „Fokus“ mit (Batterien, Türme, Bastionen; ein Seetor bleibt dem Kapitän) */
  readonly fleet: boolean;
}
export const aimSpot = (id: string, x: number, z: number, aimY: number, L: number, fleet = true): AimSpot => ({ id, x, z, aimY, heading: 0, speed: 0, cls: { L }, alive: true, hot: true, fleet });

/** Halber Öffnungswinkel des Feuerfächers (rad), wie bei Schiffen */
const FAN = 0.62;

/** Nächstes stehendes Bauwerk im Feuerfächer einer Seite (+1 = Backbord) */
export function spotInFan(L: readonly AimSpot[], p: { x: number; z: number; heading: number }, side: number, range: number): AimSpot | null {
  const dir = p.heading + side * Math.PI / 2;
  let best: AimSpot | null = null, bd = range * 1.08;
  for (const t of L) {
    if (!t.alive) continue;
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (d < 6 || d > bd || Math.abs(wrapAngle(Math.atan2(t.x - p.x, t.z - p.z) - dir)) > FAN) continue;
    bd = d; best = t;
  }
  return best;
}
