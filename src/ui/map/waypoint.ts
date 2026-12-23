// 6.0 – Eigener Wegpunkt des Kapitäns: gesetzt auf einer der beiden Karten, sichtbar auf Karten, Kompass, Minikarte und als Weltmarke mit Entfernung.
// Rein und JSON-tauglich; der Zustand liegt im Spielstand unter `world.waypoint` (neues Spiel und alte Stände beginnen beide ohne Wegpunkt).
import { PLAYABLE_RADIUS } from '../../data/world';
import { isRecord } from '../../core/sanitize';

export interface Waypoint { x: number; z: number; /** Name des Ziels, falls es auf einem Ort liegt */ name?: string }

export const WAYPOINT = {
  /** So nah am Ziel gilt der Wegpunkt als erreicht und verschwindet (zu Fuß / am Steuer, Meter) */
  reachFoot: 6, reachSea: 70,
} as const;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 60000;
/** Punkt in die befahrbare Welt zwingen */
export function clampWaypoint(x: number, z: number): { x: number; z: number } {
  const d = Math.hypot(x, z), max = PLAYABLE_RADIUS - 60, k = d > max ? max / d : 1;
  return { x: Math.round(x * k * 10) / 10, z: Math.round(z * k * 10) / 10 };
}
/** Fremde oder kaputte Daten säubern (Spielstand laden, importieren) */
export function cleanWaypoint(raw: unknown): Waypoint | null {
  if (!isRecord(raw) || !fin(raw.x) || !fin(raw.z)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  return { ...clampWaypoint(raw.x, raw.z), ...(name ? { name } : {}) };
}
/** Ist der Kapitän angekommen? */
export const waypointReached = (w: Waypoint, x: number, z: number, foot: boolean): boolean => Math.hypot(w.x - x, w.z - z) < (foot ? WAYPOINT.reachFoot : WAYPOINT.reachSea);

