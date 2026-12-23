// 6.0: Crew-Figuren, die der Kamera im Weg stehen, weichen kurz (rein, ohne three.js).
//
// An Deck gehen bis zu fünfzehn Leute dicht an Figur und Linse vorbei; ohne diese Regel füllte ein Rücken das halbe Bild. Entschieden wird mit
// Hysterese ganz oder gar nicht – das gerasterte Ausblenden ist nur der kurze Übergang und bleibt nie als Punktmuster stehen.
export const CREW_SIGHT = {
  /** Abstand Linse → Körper (m): näher weicht die Figur, erst weiter weg kommt sie wieder */
  near: 1.15, nearOff: 1.45,
  /** halbe Breite des freien Streifens zwischen Linse und Spielfigur (m) */
  line: 0.42, lineOff: 0.6,
  /** so dicht an der Spielfigur steht niemand mehr „davor“ (m) */
  lead: 0.7,
  /** Höhe einer Figur und Blickhöhe zur Spielfigur (m) */
  height: 1.85, aim: 1.2,
  /** Übergang je Sekunde: weichen, wiederkommen */
  out: 7, back: 4,
} as const;

/**
 * Steht eine Figur (Füße x, y, z) der Kamera im Weg? `hidden` = bisheriger Zustand (Hysterese), `lead` = Füße der Spielfigur oder null
 * (dann zählt nur die Nähe zur Linse).
 */
export function crewInSight(hidden: boolean, x: number, y: number, z: number, cx: number, cy: number, cz: number, lead: { x: number; y: number; z: number } | null): boolean {
  const K = CREW_SIGHT;
  const dy = cy - Math.min(Math.max(cy, y), y + K.height), dx = x - cx, dz = z - cz;
  if (Math.hypot(dx, dy, dz) < (hidden ? K.nearOff : K.near)) return true;
  if (!lead) return false;
  const lx = lead.x - cx, lz = lead.z - cz, len = Math.hypot(lx, lz);
  if (len < 1 || len > 9) return false;
  const t = (dx * lx + dz * lz) / len;
  if (t <= 0 || t >= len - K.lead) return false;
  if (Math.abs(dx * lz - dz * lx) / len >= (hidden ? K.lineOff : K.line)) return false;
  // Blickhöhe an dieser Stelle: über dem Kopf der Figur verdeckt sie nichts
  return cy + (lead.y + K.aim - cy) * (t / len) < y + K.height + 0.1;
}

/** Ausblenden einen Schritt weiterführen (0 = sichtbar, 1 = weg) */
export function sightFade(fade: number, hide: boolean, dt: number): number {
  return hide ? Math.min(1, fade + dt * CREW_SIGHT.out) : Math.max(0, fade - dt * CREW_SIGHT.back);
}
