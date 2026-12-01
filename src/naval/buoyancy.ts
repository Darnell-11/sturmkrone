// Patch 4.94A – Schiffs-Auftrieb an vier Punkten (rein, ohne three.js, nichts Neues je Bild).
//
// Das Schiff liegt auf derselben Gerstner-Dünung wie das Meer (`Ocean.heightAt` = CPU-Zwilling des Meeres-Shaders): die Wasserhöhe wird an
// Bug, Heck, Backbord und Steuerbord gelesen. Aus den vier Höhen folgen Hub (Mittel), Stampfen (Bug gegen Heck) und Rollen (Bord gegen Bord);
// `Ship.render` führt den Rumpf mit einer gedämpften Feder nach (große Schiffe träger). Bei hoher Fahrt sticht der Bug in die anlaufende Welle
// (`bowPlunge`): der Rumpf nickt tiefer ein und die Welt schleudert eine Gischtwand über das Vorschiff.

/** Lage der Auftriebspunkte (Anteile der Schiffslänge und -breite ab der Mitte), Tiefgang der Wasserlinie und Schwellen des Eintauchens */
export const BUOY = {
  /** Bug und Heck: ± 0,42 · Länge */
  bow: 0.42,
  /** Backbord und Steuerbord: ± 0,45 · Breite */
  side: 0.45,
  /** die ruhige Wasserlinie liegt so viele Meter über dem Ursprung des Rumpfs */
  draft: 0.25,
  /** Rollen wird gedämpft übernommen (breite Rümpfe liegen satt im Wasser) */
  rollK: 0.8,
  /** Eintauchen: ab dieser Fahrt (m/s) und dieser Wassertiefe über der Bug-Wasserlinie (m); voll bei `plungeFull` m und `plungeSpeed` + 6 m/s */
  plungeSpeed: 5,
  plungeDepth: 0.4,
  plungeFull: 1.5,
  /** zusätzliche Neigung des Bugs beim Eintauchen (Bogenmaß bei vollem Eintauchen) */
  plungePitch: 0.05,
} as const;

/** Ergebnis: Hub (m), Stampfen und Rollen (Bogenmaß; Stampfen positiv = Bug taucht) */
export interface BuoyancyOut { heave: number; pitch: number; roll: number }

/**
 * Hub, Stampfen und Rollen aus den Wasserhöhen an Bug, Heck, Backbord und Steuerbord für ein Schiff der Länge `L` und Breite `W`.
 * Schreibt in `out` (keine Zuweisung).
 */
export function buoyancy4(hBow: number, hStern: number, hPort: number, hStar: number, L: number, W: number, out: BuoyancyOut): BuoyancyOut {
  out.heave = (hBow + hStern + hPort + hStar) * 0.25;
  out.pitch = Math.atan2(hStern - hBow, L * BUOY.bow * 2);
  out.roll = Math.atan2(hPort - hStar, W * BUOY.side * 2) * BUOY.rollK;
  return out;
}

/** Höhe der Wasserlinie am Bug eines Rumpfs mit Ursprungshöhe `y` und Stampfwinkel `pitch` (positiv = Bug unten) */
export function bowWaterline(y: number, pitch: number, L: number): number {
  return y + BUOY.draft - Math.sin(pitch) * L * BUOY.bow;
}

/**
 * Eintauchen des Bugs 0 … 1: wie tief die Welle am Bug über der Bug-Wasserlinie steht, mal Fahrt. In ruhiger See und bei langsamer Fahrt 0.
 */
export function bowPlunge(hBow: number, bowLine: number, speed: number): number {
  const deep = (hBow - bowLine - BUOY.plungeDepth) / (BUOY.plungeFull - BUOY.plungeDepth);
  const fast = (speed - BUOY.plungeSpeed) / 6;
  const d = deep < 0 ? 0 : deep > 1 ? 1 : deep, f = fast < 0 ? 0 : fast > 1 ? 1 : fast;
  return d * f;
}
