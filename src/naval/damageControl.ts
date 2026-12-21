/**
 * 4.9.8c-3: `ShipDamageControlAPI` – typisierte Schnittstelle der Schadenskontrolle für Spieler, künftige KI-Crew (Etappe 4/5) und Tests.
 * Alle Lagen im Schiffsraum (`shipLocal`: x Steuerbord, y oben ab Wasserlinie, z nach vorn). Rein (kein three.js).
 */
import { HULL_DAMAGE as H } from '../data/hullDamage';
import { gmOuterTop, goldMasterLayout, type V3 } from '../data/shipGoldMaster';
import type { HoleSocket } from '../data/shipSockets';
import type { ShipClass } from '../data/ships';
import { deckHeightOf } from '../entities/ship/bowRig';
import { hullFnsOf, hullSideX } from '../entities/ship/hullMath';
import { breachesBySeverity, type HullDamage, type PlankHand, type RepairState } from './hullDamage';

/** Ein Arbeitspunkt an Bord: Stand des Akteurs (Füße), Zone (0 Hauptdeck … 3 Unterdeck), Blickrichtung (Gier, 0 = +z) */
export interface DamageHardpoint { x: number; y: number; z: number; zone: number; yaw: number }

/** Lenzpumpe: Stand am Schwengel, Drehpunkt, Speigatt (Strahl ins Meer); `model` = Blender-Pumpe vorhanden */
export type PumpPoint = DamageHardpoint & { pivot: V3; scupper: V3; model: boolean };

/** Feste Punkte der Schadenskontrolle einer Klasse */
export interface DamagePoints {
  /** erste Lenzpumpe; null = nur Eimer (4.9.8c-5: Schaluppe, Brigg, Korvette) */
  pump: PumpPoint | null;
  /** alle Lenzpumpen (Fregatte eine, Galeone, Linienschiff, Leviathan zwei gespiegelt) */
  pumps: PumpPoint[];
  /** Plankenkiste: Stand davor, Mitte des Bodens */
  planks: DamageHardpoint & { base: V3; model: boolean };
  /**
   * Wo man Lecks flickt: Gold-Master im Unterdeck (Zone 3, Boden `floorY`, Stand vor der Wegerung); sonst vom Hauptdeck an der Reling
   * über dem Sockel (`railX` = Abstand des Stands von der Mittellinie)
   */
  breach: { zone: number; floorY: number; railX: number };
}

/** Schiff aus Sicht der Schadenskontrolle */
export interface DamageControlShip {
  readonly hullDamage: HullDamage;
  readonly damageSockets: readonly HoleSocket[];
  readonly damagePoints: DamagePoints;
}

export interface BreachInfo {
  socketId: number;
  level: number;
  /** Innenseite (Wegerung), Normale nach innen */
  inner: V3;
  normal: V3;
  /** Stand des Flickenden (0,55 m vor der Wegerung auf dem Boden der Zone) */
  stand: V3;
  repairSeconds: number;
  plankCost: number;
}

export interface BilgeStatus {
  level: number;
  inflowPerSec: number;
  openLeaks: number;
  patched: number;
  planks: number;
  critical: boolean;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Punkte je Klasse: Gold-Master aus dem Bauplan (Blender-Pumpe und -Kiste), sonst auf dem Hauptdeck neben dem Großmast
 * (bis Etappe 5 alle Klassen einen Gold-Master haben; dort gibt es nur den Arbeitspunkt, kein Modell).
 */
export function damagePointsOf(c: ShipClass): DamagePoints {
  const g = goldMasterLayout(c);
  if (g) {
    const k = g.damage.crate;
    const pumps: PumpPoint[] = g.damage.pumps.map((p) => ({ x: p.stand[0], y: p.stand[1], z: p.stand[2], zone: 0, yaw: 0, pivot: p.pivot, scupper: p.scupper, model: true }));
    return {
      pump: pumps[0] ?? null, pumps,
      planks: { x: k.stand[0], y: k.stand[1], z: k.stand[2], zone: 3, yaw: k.base[0] > k.stand[0] ? Math.PI / 2 : -Math.PI / 2, base: k.base, model: true },
      breach: { zone: 3, floorY: g.lower.floorY, railX: 0 },
    };
  }
  const D = deckHeightOf(c);
  const mz = c.masts[Math.min(1, c.masts.length - 1)] * c.L;
  const pz = r3(mz + 1.3), kz = r3(mz - 1.3), px = r3(c.W * 0.16);
  const fn = hullFnsOf(c.id);
  const sx = hullSideX(c, D, fn, pz, D - 0.05);
  const pump: PumpPoint = { x: px, y: r3(D), z: r3(pz - 0.9), zone: 0, yaw: 0, pivot: [px, r3(D + 1.08), pz], scupper: [r3(sx + 0.04), r3(D + 0.06), pz], model: false };
  return {
    pump, pumps: [pump],
    planks: { x: -px, y: r3(D), z: kz, zone: 0, yaw: 0, base: [-px, r3(D), kz], model: false },
    breach: { zone: 0, floorY: r3(D), railX: r3(c.W / 2 * 0.85 - 0.45) },
  };
}

/** Speigatt-Lage über die Außenhaut eines Gold-Masters (für Prüfungen) */
export function scupperOf(c: ShipClass, z: number): number { return gmOuterTop(c, z); }

const _order: number[] = [];

export const ShipDamageControlAPI = {
  /** Offene Lecks nach Schwere (Stufe 3 zuerst, dann die tieferen) */
  getOpenBreachesSortedBySeverity(ship: DamageControlShip): BreachInfo[] {
    const d = ship.hullDamage;
    breachesBySeverity(d, ship.damageSockets, _order);
    return _order.map((i) => {
      const s = ship.damageSockets[i];
      const lv = d.levels[i];
      const nx = s.in[0], nz = s.in[2], l = Math.hypot(nx, nz) || 1;
      const b = ship.damagePoints.breach;
      const stand: V3 = b.zone === 3 ? [r3(s.inner[0] + (nx / l) * 0.55), b.floorY, r3(s.inner[2] + (nz / l) * 0.55)] : [r3(Math.sign(s.x) * b.railX), b.floorY, s.z];
      return {
        socketId: i, level: lv, inner: s.inner, normal: s.in, stand,
        repairSeconds: H.repairS[lv], plankCost: H.plankCost[lv],
      };
    });
  },
  getBilgeStatus(ship: DamageControlShip): BilgeStatus {
    const d = ship.hullDamage;
    let patched = 0;
    for (let i = 0; i < d.n; i++) if (d.isPatched(i)) patched++;
    return { level: d.bilge, inflowPerSec: d.lastInflow, openLeaks: d.openCount(), patched, planks: d.planks, critical: d.bilge >= H.criticalAt };
  },
  /** erste Lenzpumpe (null: die Klasse lenzt nur mit Eimern) */
  getPumpHardpoint(ship: DamageControlShip, i = 0): DamageHardpoint | null {
    const p = ship.damagePoints.pumps[i];
    return p ? { x: p.x, y: p.y, z: p.z, zone: p.zone, yaw: p.yaw } : null;
  },
  getPumpHardpoints(ship: DamageControlShip): DamageHardpoint[] { return ship.damagePoints.pumps.map((p) => ({ x: p.x, y: p.y, z: p.z, zone: p.zone, yaw: p.yaw })); },
  getPlankSupplyHardpoint(ship: DamageControlShip): DamageHardpoint { const p = ship.damagePoints.planks; return { x: p.x, y: p.y, z: p.z, zone: p.zone, yaw: p.yaw }; },
  /** Flicken: Fortschritt in Sekunden; Planken aus `hand` (Akteur) oder ohne Hand direkt aus der Kiste */
  applyRepairTick(ship: DamageControlShip, socketId: number, dt: number, hand: PlankHand | null = null): { state: RepairState; progress: number } {
    return ship.hullDamage.repairTick(socketId, dt, hand);
  },
  /** Pumpen: senkt die Bilge um `pumpRate · dt`; liefert die entfernte Menge (Prozentpunkte) */
  applyPumpTick(ship: DamageControlShip, dt: number): number { return ship.hullDamage.bail(H.pumpRate * Math.max(0, dt)); },
  /** Eimer: senkt die Bilge um `amount` (Standard ein Eimer); liefert die entfernte Menge */
  applyBailAmount(ship: DamageControlShip, amount: number = H.bucket): number { return ship.hullDamage.bail(amount); },
  /** 5.0a-2: `liters` Liter hinaus (Spieler-Zyklus, Crew-Eimer über die Reling, je `HULL_DAMAGE.cycleL`); liefert die entfernten Liter */
  applyBailLiters(ship: DamageControlShip, liters: number = H.cycleL): number { return ship.hullDamage.bailLiters(liters); },
  /** Planken aus der Kiste in die Hand */
  takePlanks(ship: DamageControlShip, hand: PlankHand): number { return ship.hullDamage.takePlanks(hand); },
} as const;
