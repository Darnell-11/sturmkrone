// Etappe 5.0b · Platz und Verhalten des Hafenmeisters im offenen Holzstand am Hauptsteg von Ankerglück (rein, ohne three.js). Der Stand selbst
// gehört zum eingefrorenen Hafen (`world/anker/ankerProps.ts` `pierWorks`, Rahmen `hauptFrame()`): hier stehen nur seine Maße zum Nachrechnen
// (Test gegen die offline gebaute Stadt) und der Platz der Figur hinter dem Tresen. u = Meter entlang des Stegs ab der Wurzel, o = quer (+ = Ost).

import { hauptFrame } from '../data/ankerIsland';

/** Maße des Stands (wie in `pierWorks`): Seitenwände u0/u1, Tresenfront oF, Rückwand oB, Wandstärke, Tresenhöhe, Tür in der u0-Wand */
export const HARBOR_BOOTH = {
  u0: 6.4, u1: 11.6, oF: 4.3, oB: 8.05, wall: 0.12, counterTop: 1.11, board: { o0: 3.89, o1: 4.51 }, door: [5.1, 6.25] as const,
  /** Schreibpult (Hindernis) im Stand */
  pult: { u: 9.9, o: 7.2, su: 0.8, so: 1.1 },
} as const;

/**
 * Die Figur: hinter dem Tresen, Blick zur Gasse des Stegs (−o). `bodyR` = halbe Breite der Schultern/Bauch (Abstand zu Wänden und Pult),
 * `lookR` = ab hier schaut er vom Schreiben auf, `gestureR` = er zeigt einladend auf den Tresen, `talkR` = [E] möglich (Abstand zum Tresenpunkt).
 */
export const HARBOR_MASTER = {
  u: 8.55, o: 5.02, bodyR: 0.3,
  lookR: 5, gestureR: 3.4, gestureCd: 22, talkR: 2.7,
  /** Punkt vor dem Tresen (dort steht die Spielfigur zum Reden) */
  counter: { u: 8.55, o: 3.35 },
  /** Kopf dreht höchstens so weit aus der Blickrichtung zum Steg (rad) */
  turnMax: 0.75,
  /** Name und Zeile der Kontext-Taste */
  name: 'Hafenmeister',
  prompt: 'Hafenmeister — Flotte & Werft',
} as const;

/** Lage im Stand → Inselkoordinaten und Blickrichtung (Figur schaut nach −o, zur Gasse) */
export function harborMasterPose(): { x: number; z: number; yaw: number; y: number; cx: number; cz: number } {
  const F = hauptFrame();
  const [x, z] = F.at(HARBOR_MASTER.u, HARBOR_MASTER.o);
  const [cx, cz] = F.at(HARBOR_MASTER.counter.u, HARBOR_MASTER.counter.o);
  // +o = (−uz, ux) in Inselkoordinaten; die Figur blickt nach −o = (uz, −ux); Blickwinkel wie `atan2(dx, dz)` der Figuren
  return { x, z, yaw: Math.atan2(F.uz, -F.ux), y: F.y, cx, cz };
}

/** Kleinster Abstand eines Kreises (u, o, r) zu den Innenseiten der Wände und zum Pult (negativ = Durchdringung) */
export function boothClearance(u: number, o: number, r: number): number {
  const B = HARBOR_BOOTH, w = B.wall / 2;
  const walls = [u - (B.u0 + w), (B.u1 - w) - u, (B.oB - w) - o, o - (B.oF + w)];
  let m = Math.min(...walls) - r;
  const p = B.pult, du = Math.max(0, Math.abs(u - p.u) - p.su / 2), dO = Math.max(0, Math.abs(o - p.o) - p.so / 2);
  m = Math.min(m, Math.hypot(du, dO) - r);
  return m;
}

/** Zustand des Verhaltens: schreiben (Arbeits-Clip), aufschauen (Ruhe-Clip, Blick zur Spielfigur), zeigen (einmalige Geste) */
export type HarborMasterMood = 'write' | 'look' | 'gesture';

/** Reines Verhalten: nächster Zustand aus Abstand zur Spielfigur, Restzeit der Geste und Wartezeit bis zur nächsten Geste */
export function harborMasterStep(mood: HarborMasterMood, dist: number, gestureLeft: number, cooldown: number): { mood: HarborMasterMood; startGesture: boolean } {
  if (mood === 'gesture' && gestureLeft > 0) return { mood, startGesture: false };
  if (dist <= HARBOR_MASTER.gestureR && cooldown <= 0) return { mood: 'gesture', startGesture: true };
  if (dist <= HARBOR_MASTER.lookR) return { mood: 'look', startGesture: false };
  return { mood: 'write', startGesture: false };
}
