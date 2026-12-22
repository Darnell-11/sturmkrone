/**
 * 4.9.8c-1: Liegeplatz-Vertrag (rein, ohne three.js). Die sichtbare Wassertiefe längs der Liegeplätze eines Stegs ist 1,8 m (innen) bis 3,7 m
 * (Spitze; Etappe-0-Messung am Hauptsteg von Ankerglück, Tiefe aus `seaDepthAt`). Die Stege bleiben, wie sie sind (Geometrie eingefroren):
 * stattdessen entscheidet der Kiel. Bis zur Galeone (46 m, Kiel 1,55 m) liegt jede Klasse mit Luft unter dem Kiel am Steg; Linienschiff
 * (58 m, Kiel 1,78 m) und Leviathan (74 m, Kiel 2,06 m) ankern auf der tiefen Reede – mindestens `FLEET_ANCHOR_CLEAR` (45 m) frei von Stegen,
 * Küste und Schiffen, wie die ankernde Flotte.
 */
import { keelDraftOf } from '../entities/ship/hullMath';
import { FLEET_ANCHOR_CLEAR } from '../fleet/fleetData';

export const BERTH = {
  /** sichtbare Wassertiefe längs der Liegeplätze (m) */
  depthMin: 1.8,
  depthMax: 3.7,
  /** Luft unter dem Kiel am Steg (m) */
  keelAir: 0.2,
  /** längste Klasse am Steg (m) */
  pierMaxL: 46,
  /** 4.9.8c-5: freie Länge an der Stegspitze (Hauptsteg von Ankerglück: Plattformen landwärts von u ≈ 30); längere Schiffe ragen mit dem Bug über die Spitze */
  pierFree: 42,
  /** Abstand der Reede zu Stegen, Küste und Schiffen (m) */
  anchorClear: FLEET_ANCHOR_CLEAR,
  /** Reede: Suchschritte hinaus (m) und höchstens so weit über die Stegspitze */
  step: 10,
  reach: 260,
} as const;

/**
 * 4.9.8c-2 Gold-Master am Steg: der Kielbalken ragt `bar` unter die Rumpflinie (`keelDraftOf`), mit Hacke und Vorfuß reicht er über `flat` · L/2
 * (gemessen am Modell: −1,643 m von z −17,3 bis +16, danach laufen die Steven hoch). Geprüft wird die volle Kieltiefe auf der Mittellinie und
 * `side` · W seitlich davon (die Bilge liegt flacher – sicher abgeschätzt). Liegeplätze werden längs des Stegs gesucht (Rumpf ganz längsseits, Bug an
 * der Spitze), aber nur dort, wo überall `air` m sichtbares Wasser bleiben – das schließt den Hafen-Seegang am Liegeplatz ein (gemessen 0,4 m
 * Eintauchen bei klarem Wetter). 4.9.8c-5: reicht das nirgends in der Nähe des gewünschten Platzes, darf der Platz bis `min` (0,5 m Vorgabe + 0,3 m)
 * heruntergehen, kostet in der Suche aber `minCost` Meter Umweg – so liegt die Galeone mit 4 m Bug-Überhang statt 18 m (Hafenboden an der
 * Westseite 2,64 m tief: 0,83 m Luft unter ihrem 1,81-m-Kiel), kleinere Klassen ändern sich nicht.
 */
export const GM_KEEL = { bar: 0.26, flat: 0.95, side: 0.2, air: 1.0, min: 0.8, minCost: 6, step: 2 } as const;

/** Tiefster Punkt des Gold-Master-Kiels unter der Wasserlinie (m) */
export function gmKeelDepth(c: { L: number; decks: number }): number { return keelDraftOf(c) + GM_KEEL.bar; }

/**
 * Kleinste Luft (m) zwischen flachem Kiel und sichtbarem Hafenboden für eine Lage (Mitte, Kurs; Bug = (sin h, cos h)). `depthAt(x, z)` = sichtbare
 * Wassertiefe (`visibleSeaDepth`). Negativ = der Kiel stäke im Grund.
 */
export function gmKeelAir(pose: { x: number; z: number; heading: number }, c: { L: number; W: number; decks: number }, depthAt: (x: number, z: number) => number): number {
  const fx = Math.sin(pose.heading), fz = Math.cos(pose.heading), half = (c.L / 2) * GM_KEEL.flat, keel = gmKeelDepth(c), lat = c.W * GM_KEEL.side;
  // gleichmäßig von Ende zu Ende (beide Enden immer dabei, Bug und Heck gleich behandelt), Mittellinie und beide Seiten
  const n = Math.max(1, Math.ceil((2 * half) / GM_KEEL.step));
  let air = Infinity;
  for (let i = 0; i <= n; i++) {
    const lz = -half + (2 * half * i) / n;
    for (const k of [0, -1, 1]) air = Math.min(air, depthAt(pose.x + fx * lz + fz * k * lat, pose.z + fz * lz - fx * k * lat) - keel);
  }
  return air;
}

export type BerthMode = 'steg' | 'reede';

/** Am Steg oder auf der Reede? (Länge UND Kiel gegen die flachste sichtbare Tiefe am Liegeplatz) */
export function berthModeOf(c: { L: number; decks: number }): BerthMode {
  return c.L <= BERTH.pierMaxL && keelDraftOf(c) + BERTH.keelAir <= BERTH.depthMin + 1e-9 ? 'steg' : 'reede';
}

/** 4.9.8c-5: Bug-Überhang über die Stegspitze (m): Galeone 46 m → 4 m, bis zur Fregatte 0 */
export function bowOverhang(L: number): number { return Math.max(0, L - BERTH.pierFree); }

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
