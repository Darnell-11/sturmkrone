// 6.0 · Rollen der Landgegner: wer die Front hält, wer Abstand wahrt, wer geschützt wird, und wie lang ein Angriff angekündigt wird.
// Rein: ohne three.js, ohne `Math.random`, nichts Neues je Aufruf (Ergebnisse stehen in den übergebenen Zielobjekten).
import type { NavGrid } from './navGrid';

/** front = Schildträger, nah = Klingen und Schläger, fern = Schützen und Faji-Wirker, stuetze = heilt oder stärkt andere über seine Aura */
export type LandRole = 'front' | 'nah' | 'fern' | 'stuetze';

export interface RoleSource { keep: number; frontBlock?: boolean; boss?: boolean; aura?: { regen?: number } }
export interface RoleMate { x: number; z: number; alive: boolean; aggro: boolean; hp: number; maxHp: number; def: RoleSource }

export const ROLE = {
  /** Schildträger decken Verbündete in dieser Nähe (m), solange das Ziel dem Schützling so nah ist */
  guardRange: 16,
  threatRange: 15,
  /** Abstand des Schildes vor dem Schützling (m) und Versatz zur Seite, damit zwei Schilde nebeneinander stehen */
  guardAhead: 3.4,
  guardSide: 0.8,
  /** Neubewertung des Schützlings (s) */
  every: 0.6,
  /** Schützen weichen, sobald das Ziel näher ist als ihr Abstand minus so viel; Schrittweite des Ausweichens (m) */
  slack: 3,
  back: 4.5,
  /** Angriffe aus dem Rücken des Ziels werden länger angekündigt */
  behind: 1.9,
  behindK: 1.35,
  /** Kürzeste Ankündigung eines Angriffs, den das Ziel nicht kommen sehen kann (s) */
  behindMin: 0.6,
} as const;

export function roleOf(d: RoleSource): LandRole {
  if (d.boss) return 'nah';
  if ((d.aura?.regen ?? 0) > 0) return 'stuetze';
  return d.keep > 4 ? 'fern' : d.frontBlock ? 'front' : 'nah';
}

/** Wen deckt ein Schildträger? Den am stärksten bedrängten Schützen oder Heiler in der Nähe; null, wenn niemand Schutz braucht. */
export function wardOf<M extends RoleMate>(self: M, mates: readonly M[], tx: number, tz: number): M | null {
  let best: M | null = null, bv = 0;
  for (let i = 0; i < mates.length; i++) {
    const m = mates[i];
    if (m === self || !m.alive || !m.aggro) continue;
    const r = roleOf(m.def);
    if (r !== 'fern' && r !== 'stuetze') continue;
    const dt = Math.hypot(m.x - tx, m.z - tz);
    if (dt > ROLE.threatRange || Math.hypot(m.x - self.x, m.z - self.z) > ROLE.guardRange) continue;
    const v = (r === 'stuetze' ? 2 : 1) + (1 - dt / ROLE.threatRange) * 2 + (1 - m.hp / Math.max(1, m.maxHp));
    if (v > bv) { bv = v; best = m; }
  }
  return best;
}

/** Platz des Schildes: auf der Linie vom Schützling zum Ziel, leicht zur Seite versetzt, nie hinter dem Ziel */
export function guardSpot(ward: { x: number; z: number }, tx: number, tz: number, side: number, out: { x: number; z: number }): { x: number; z: number } {
  const dx = tx - ward.x, dz = tz - ward.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const a = Math.min(ROLE.guardAhead, d * 0.5);
  out.x = ward.x + ux * a + uz * side * ROLE.guardSide; out.z = ward.z + uz * a - ux * side * ROLE.guardSide;
  return out;
}

const FAN = [0, 0.55, -0.55, 1.1, -1.1, 1.65, -1.65] as const;

/**
 * Wohin weicht ein Schütze? Vom Ziel weg, aber nur auf freiem Weg: ein Fächer von Richtungen, die geradeste freie gewinnt.
 * false = in die Enge getrieben (dann steht er und kämpft, statt gegen die Wand zu laufen).
 */
export function backoffSpot(nav: NavGrid | null, x: number, z: number, tx: number, tz: number, r: number, side: number, out: { x: number; z: number }): boolean {
  const away = Math.atan2(x - tx, z - tz), d0 = Math.hypot(x - tx, z - tz);
  for (let i = 0; i < FAN.length; i++) {
    const a = away + FAN[i] * side, px = x + Math.sin(a) * ROLE.back, pz = z + Math.cos(a) * ROLE.back;
    if (Math.hypot(px - tx, pz - tz) < d0 + 0.5) continue;
    if (nav && (nav.clearAt(px, pz) < r || !nav.lineClear(x, z, px, pz, r))) continue;
    out.x = px; out.z = pz;
    return true;
  }
  return false;
}

/** Ausholzeit: Wer dem Ziel im Rücken steht, holt sichtbar länger aus. Bosse behalten ihre eigenen Zeiten. `tYaw` NaN = Blick unbekannt. */
export function fairWindup(windup: number, toTarget: number, tYaw: number, boss: boolean): number {
  if (boss || !Number.isFinite(tYaw)) return windup;
  // Blick des Ziels gegen die Richtung zum Angreifer
  let a = tYaw - (toTarget + Math.PI);
  a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  return a > ROLE.behind ? Math.max(ROLE.behindMin, windup * ROLE.behindK) : windup;
}
