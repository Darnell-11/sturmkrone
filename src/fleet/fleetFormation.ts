/**
 * Etappe 5.0b – Geometrie der Begleitschiffe auf See (aus der Spieler-Flotte 4.3.1 übernommen und um drei Formationen erweitert): Plätze rund um
 * das Flaggschiff für Keil, Flanke und Nachhut, Tempo der Platzbahn in Kurven, Startpunkt, Schusslinie (Gesetz 3). Abstände wachsen mit beiden
 * Schiffsgrößen und halten Mitte zu Mitte mindestens das 1,6-Fache der größeren Schiffslänge (Gesetz 2). Rein, ohne three.js, nichts Neues je Bild.
 */
import { SPACING_K } from './fleetData';
import type { FleetFormation } from './fleetTypes';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export interface Hull2 { L: number; W: number }
export interface FormationOffset {
  /** Abstand seitlich vom Flaggschiff (m, positiv = Backbord/links) und längs (m, positiv = voraus, negativ = achteraus), in Schiffsachsen des Flaggschiffs */
  side: number;
  ahead: number;
}
/** Bewegung des Flaggschiffs: Tempo (m/s) und Drehgeschwindigkeit des Bugs (rad/s, positiv = der Bug dreht nach Backbord/links, wie `heading` wächst) */
export interface FlagMotion { speed: number; yawRate: number }
export interface FlagPose { x: number; z: number; heading: number; L: number; W: number }

/** Ab dieser Drehgeschwindigkeit (rad/s) gilt das Flaggschiff als in der Kurve */
export const FLEET_TURN_RATE = 0.03;

/** Seitenabstand Mitte zu Mitte zweier Schiffe nebeneinander (m): mindestens 1,6 × die größere Länge */
export function sideGap(a: Hull2, b: Hull2): number {
  return Math.max(0.5 * (a.W + b.W) + 14 + 0.3 * (a.L + b.L), SPACING_K * Math.max(a.L, b.L));
}
/** Abstand in der Kiellinie Mitte zu Mitte (m): mindestens 1,6 × die größere Länge */
export function keelGap(a: Hull2, b: Hull2): number {
  return Math.max(0.5 * (a.L + b.L) + 28 + 0.2 * a.L, SPACING_K * Math.max(a.L, b.L));
}

/**
 * Platz `slot` (0 … 2) einer Formation im Schiffssystem des Flaggschiffs.
 * - Keil: Platz 0/1 schräg hinter Backbord/Steuerbord, Platz 2 in der Kiellinie dahinter.
 * - Flanke: Platz 0 Backbord, Platz 1 Steuerbord, Platz 2 außen neben Platz 0 (breite Linie).
 * - Nachhut: alle in der Kiellinie hintereinander (leere Plätze rücken auf).
 * `line` = Rümpfe der Plätze 0 … 2 (null = leer; ohne `line` gelten alle Plätze als belegt mit `own`): Abstände untereinander rechnen mit den echten
 * Größen der Nachbarn (Gesetz 2 gilt auch zwischen den Begleitern). Enge Kurve: liegt ein Seitenplatz auf der Innenseite näher am Drehpunkt, als ein
 * Schiff dort fahren kann, fällt er in die Kiellinie zurück und kehrt nach der Kurve zurück. Fährt dort schon ein Schiff (siehe `fallbackRef`: im Keil der
 * Platz 2, in der Flanke der Platz 0), reiht es sich mit vollem Kiellinien-Abstand dahinter ein – auch bei ungleichen Größen.
 */
export function formationOffset(form: FleetFormation, slot: number, flag: Hull2, own: Hull2, out: FormationOffset = { side: 0, ahead: 0 }, mo?: FlagMotion, line?: readonly (Hull2 | null | undefined)[] | null): FormationOffset {
  const sg = sideGap(flag, own), kg = keelGap(flag, own);
  const i = clamp(Math.floor(slot), 0, 2);
  const at = (k: number): Hull2 | null => (k === i ? own : line ? line[k] ?? null : own);
  if (form === 'nachhut') {
    let ahead = 0, prev: Hull2 | null = null;
    for (let k = 0; k <= i; k++) { const h = at(k); if (!h) continue; ahead -= prev ? keelGap(prev, h) : keelGap(flag, h); prev = h; }
    out.side = 0; out.ahead = ahead;
    return out;
  }
  if (form === 'keil') {
    if (i === 2) {
      // hinter Platz 0/1: auch zu ihnen mindestens das 1,6-Fache der größeren Länge
      let ahead = -kg * 1.35;
      for (let k = 0; k < 2; k++) {
        const h = at(k);
        if (!h) continue;
        const need = SPACING_K * Math.max(h.L, own.L), dx = sideGap(flag, h);
        if (dx < need) ahead = Math.min(ahead, -0.55 * keelGap(flag, h) - Math.sqrt(need * need - dx * dx));
      }
      out.side = 0; out.ahead = ahead;
      return out;
    }
    out.side = i === 0 ? sg : -sg;
    out.ahead = -0.55 * kg;
  } else {
    if (i === 2) { const h0 = at(0); out.side = h0 ? sideGap(flag, h0) + sideGap(h0, own) : sg; out.ahead = -0.1 * flag.L; return out; }
    out.side = i === 0 ? sg : -sg;
    out.ahead = -0.1 * flag.L;
  }
  if (mo && Math.abs(mo.yawRate) > FLEET_TURN_RATE && mo.speed > 1) {
    const radius = mo.speed / Math.abs(mo.yawRate);
    const inner = (out.side > 0) === (mo.yawRate > 0);
    if (inner && radius - Math.abs(out.side) < 0.75 * own.L + 25) {
      out.side = 0;
      out.ahead = -kg;
      const rs = fallbackRef(form, i), ref = rs >= 0 && line ? line[rs] ?? null : null;
      if (ref) {
        // Lage des Schiffs davor in der Kiellinie: Keil = Platz 2 auf seinem Platz, Flanke = Platz 0 in seiner eigenen Rückfall-Lage
        const refAhead = form === 'keil' ? formationOffset('keil', 2, flag, ref, _refOff, undefined, line).ahead : -keelGap(flag, ref);
        out.ahead = Math.min(out.ahead, refAhead - keelGap(ref, own));
      }
    }
  }
  return out;
}
const _refOff: FormationOffset = { side: 0, ahead: 0 };

/** Welcher Platz fährt beim Rückfall in die Kiellinie vor `slot`? Keil: Platz 0/1 hinter Platz 2; Flanke: Platz 2 hinter Platz 0; sonst keiner (−1) */
export function fallbackRef(form: FleetFormation, slot: number): number {
  if (form === 'keil') return slot === 2 ? -1 : 2;
  if (form === 'flanke') return slot === 2 ? 0 : -1;
  return -1;
}

/**
 * Tempo, mit dem der Platz selbst läuft (m/s): auf der Außenseite einer Kurve schneller als das Flaggschiff, innen langsamer (`v − Drehrate · Seitenabstand`,
 * positiver Abstand = Backbord). Das Begleitschiff fährt dieses Tempo statt dem des Flaggschiffs und bleibt so in der Kurve auf seinem Platz.
 */
export const slotSpeed = (flagSpeed: number, yawRate: number, side: number): number => Math.max(0, flagSpeed - yawRate * side);

/** Platz in Weltkoordinaten (Bug voraus = (sin h, cos h), Backbord = (cos h, −sin h)) */
export function formationPoint(form: FleetFormation, slot: number, flag: FlagPose, own: Hull2, out: { x: number; z: number } = { x: 0, z: 0 }, mo?: FlagMotion, line?: readonly (Hull2 | null | undefined)[] | null, offOut?: FormationOffset): { x: number; z: number } {
  const o = formationOffset(form, slot, flag, own, offOut ?? _off, mo, line);
  const fx = Math.sin(flag.heading), fz = Math.cos(flag.heading), lx = Math.cos(flag.heading), lz = -Math.sin(flag.heading);
  out.x = flag.x + fx * o.ahead + lx * o.side;
  out.z = flag.z + fz * o.ahead + lz * o.side;
  return out;
}
const _off: FormationOffset = { side: 0, ahead: 0 };

/**
 * Wunschtempo in der Formation (m/s): das des Flaggschiffs, korrigiert um den Rückstand zum Platz (`behind` in m, positiv = der Platz liegt weiter voraus als das
 * Schiff): höchstens +4 m/s zum Aufschließen; liegt der Platz achteraus, bremst das Schiff mit dem Viertel des Abstands bis zum Stillstand (nie überholen). Nie unter 0.
 */
export function escortSpeed(flagSpeed: number, behind: number): number {
  return Math.max(0, flagSpeed + clamp(behind * 0.25, -Math.max(0, flagSpeed), 4));
}

/**
 * Startpunkt eines Begleitschiffs neben dem Flaggschiff: erst sein Platz, dann die Kiellinie, dann immer weiter hinter dem Flaggschiff (bis 600 m).
 * `free(x, z)` meldet offenes Wasser mit dem verlangten Abstand zu Küste und Stegen. Liefert false, wenn nirgends Platz war.
 */
export function fleetSpawnPoint(form: FleetFormation, slot: number, flag: FlagPose, own: Hull2, free: (x: number, z: number) => boolean, out: { x: number; z: number }): boolean {
  formationPoint(form, slot, flag, own, out);
  if (free(out.x, out.z)) return true;
  formationPoint('nachhut', slot, flag, own, out);
  if (free(out.x, out.z)) return true;
  for (let back = 100; back <= 600; back += 100) { out.x = flag.x - Math.sin(flag.heading) * back; out.z = flag.z - Math.cos(flag.heading) * back; if (free(out.x, out.z)) return true; }
  return false;
}

/** Ein Rumpf für die Schusslinie: Mitte, Bug-Richtung, Länge, Breite */
export interface HullPose { x: number; z: number; heading: number; L: number; W: number }

/** Abstand eines Punkts zur Rumpf-Kapsel (Mittellinie von Heck bis Bug, Radius halbe Breite); negativ = im Rumpf */
function capsuleDist(px: number, pz: number, h: HullPose): number {
  const half = Math.max(0, (h.L - h.W) / 2);
  const dx = Math.sin(h.heading), dz = Math.cos(h.heading);
  const t = clamp((px - h.x) * dx + (pz - h.z) * dz, -half, half);
  return Math.hypot(px - (h.x + dx * t), pz - (h.z + dz * t)) - h.W / 2;
}

/**
 * Gesetz 3: ist die Schusslinie von (ax, az) nach (bx, bz) frei von befreundeten Rümpfen? Prüft entlang der Linie in Schritten von höchstens 4 m
 * gegen jede Rumpf-Kapsel mit `margin` Metern Luft. Keine Speicheranforderung.
 */
export function lineOfFireClear(ax: number, az: number, bx: number, bz: number, friends: readonly HullPose[], margin: number): boolean {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1e-3) return true;
  const n = Math.max(2, Math.ceil(len / 4));
  for (let f = 0; f < friends.length; f++) {
    const h = friends[f];
    // grobe Vorprüfung: Abstand der Mitte zur Strecke
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const t = clamp((h.x - ax) * ux + (h.z - az) * uz, 0, len);
    if (Math.hypot(h.x - (ax + ux * t), h.z - (az + uz * t)) > h.L / 2 + margin) continue;
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (capsuleDist(ax + (bx - ax) * k, az + (bz - az) * k, h) < margin) return false;
    }
  }
  return true;
}
