// Patch 5.0a-4 · Ausweichen an Deck, rein (kein three.js, nichts Neues je Aufruf): wer gehend unter `near` Meter an einen Kameraden oder die
// Spielfigur herankommt, geht in einem weichen Bogen von `arc` Metern seitlich vorbei – zur Seite, die vom anderen weg zeigt. Arbeitsplätze
// halten untereinander `slotGap` Meter Abstand.

export const AVOID = {
  /** ab diesem Abstand (m) wird ausgewichen */
  near: 0.85,
  /** seitlicher Bogen (m), 0,55 … 0,75 je nach Nähe */
  arcMin: 0.55,
  arcMax: 0.75,
  /** Platzmachen für die Spielfigur, wenn eine Figur steht (m) */
  makeWay: 0.55,
  /** Mindestabstand zwischen zwei besetzten Arbeitsplätzen (m) */
  slotGap: 1.0,
} as const;

/**
 * Seitlicher Versatz für eine Figur bei (ax, az), die in Richtung (dx, dz) geht, gegenüber einem Hindernis bei (ox, oz): 0, wenn es weiter
 * als `near` entfernt oder hinter ihr liegt; sonst senkrecht zur Laufrichtung, weg vom Hindernis, umso weiter, je näher es ist. Ergebnis in `out`.
 */
export function avoidLateral(ax: number, az: number, dx: number, dz: number, ox: number, oz: number, out: { x: number; z: number }): number {
  out.x = 0; out.z = 0;
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return 0;
  const fx = dx / l, fz = dz / l;
  const rx = ox - ax, rz = oz - az, d = Math.hypot(rx, rz);
  if (d >= AVOID.near || rx * fx + rz * fz < -0.1) return 0;
  // rechts der Laufrichtung = (fz, −fx); das Hindernis liegt rechts → nach links ausweichen und umgekehrt
  const right = rx * fz - rz * fx;
  const s = right >= 0 ? -1 : 1;
  const k = 1 - d / AVOID.near;
  const arc = AVOID.arcMin + (AVOID.arcMax - AVOID.arcMin) * k;
  out.x = fz * s * arc; out.z = -fx * s * arc;
  return arc;
}

/** Platzmachen im Stand: weg von der Spielfigur bei (px, pz), höchstens `makeWay` Meter; 0 = weit genug weg */
export function makeWay(ax: number, az: number, px: number, pz: number, out: { x: number; z: number }): number {
  out.x = 0; out.z = 0;
  const rx = ax - px, rz = az - pz, d = Math.hypot(rx, rz);
  if (d >= AVOID.near) return 0;
  const k = (AVOID.near - d) / AVOID.near, m = AVOID.makeWay * Math.min(1, k * 1.6);
  const nx = d > 1e-4 ? rx / d : 1, nz = d > 1e-4 ? rz / d : 0;
  out.x = nx * m; out.z = nz * m;
  return m;
}

/** Abstand eines Kandidaten-Platzes (x, z) zum nächsten besetzten Platz derselben Ebene ≥ `slotGap`? */
export function slotClear(x: number, z: number, taken: readonly { x: number; z: number }[], gap: number = AVOID.slotGap): boolean {
  for (const t of taken) if ((t.x - x) ** 2 + (t.z - z) ** 2 < gap * gap) return false;
  return true;
}
