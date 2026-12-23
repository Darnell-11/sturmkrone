// Ankerpunkte der Raid-Orte als reine Daten (6.0, Phase 5.2): wo landet man, wo stehen Batterien und Mörser, wo liegt das Tor, wo wartet der
// Endboss, wo steht die Beutekiste, wo weht die Flagge. Die Raid-Logik liest NUR diese Punkte und nie die Netze der Bauten – wer eine Festung neu
// baut, meldet ihre Punkte mit `registerRaidSite` an, und Batterien, Tore, Boss und Flagge sitzen sofort richtig.
// Alle Lagen sind Inselkoordinaten (Welt minus Inselmitte), Winkel wie rotation.y (0 = +z). Ohne three.js, JSON-tauglich.
import type { IslandDef } from '../data/regions';
import { kaiserBlockade, kaiserThrone, kaiserLayout, KAISER_SPEC_BY_ID, isKaiserId } from '../data/kaiserIslands';
import { coastK, type Blocker, type WalkIsland } from '../world/islandGround';
import type { RaidLayout } from './raidTypes';

export interface SitePoint { x: number; z: number; yaw: number }
export type LandingKind = 'strand' | 'kai';
export interface SiteLanding extends SitePoint { id: string; kind: LandingKind; label: string }
/** Küstenbatterie: feuert flach auf Schiffe; `main` = Haupt-Seebatterie (erst wenn alle liegen, öffnet sich die Landung) */
export interface SiteBattery extends SitePoint { id: string; label: string; h: number; range: number; dmg: number; reload: number; main: boolean }
/** Mörser: wirft im hohen Bogen, der Einschlag ist vorher als glühender Kreis im Wasser zu sehen */
export interface SiteMortar extends SitePoint { id: string; h: number; min: number; range: number; dmg: number; reload: number; radius: number }

export interface RaidSite {
  islandId: string;
  /** Ankerplatz der angreifenden Flotte (außerhalb der Batterien) */
  anchor: SitePoint;
  landings: SiteLanding[];
  /** Das Tor, durch das der Sturm führt (null: offener Außenposten) */
  gate: SitePoint | null;
  batteries: SiteBattery[];
  mortars: SiteMortar[];
  /** Kampfplatz des Endbosses bzw. des Wach-Hauptmanns */
  arena: { x: number; z: number; r: number };
  /** Beutekiste */
  chest: SitePoint;
  /** Höchster Turm: Fußpunkt und Höhe des Flaggenmasts über dem Boden dort */
  flag: SitePoint & { h: number };
}

/** Zahlen der Mörser: Reichweite in Metern, Schaden je Einschlag am Schiff, Wurf alle so viele Sekunden, Radius des Zielkreises */
export const MORTAR_BASE = { min: 110, range: 620, dmg: 95, reload: 11, radius: 15 } as const;

const custom = new Map<string, RaidSite>();
/** Ankerpunkte eines Neubaus anmelden (überschreibt die abgeleiteten Punkte dieser Insel) */
export function registerRaidSite(site: RaidSite): void { custom.set(site.islandId, site); }
export const customRaidSite = (islandId: string): RaidSite | null => custom.get(islandId) ?? null;

/** Ankerpunkte der instanzierten Belagerung (Entwurf aus `raidLayout.ts`) */
export function siteFromLayout(islandId: string, L: RaidLayout): RaidSite {
  const own = customRaidSite(islandId);
  if (own) return own;
  const c = L.castle;
  const main = L.structures.filter((s) => s.kind === 'battery');
  // zwei Mörser im Hof hinter der Nordmauer (zur Bucht hin), einer an der Ostpforte über dem Strand
  const nx = c.gateN.x - c.x, nz = c.gateN.z - c.z, nl = Math.hypot(nx, nz) || 1;
  const ex = c.gateE.x - c.x, ez = c.gateE.z - c.z, el = Math.hypot(ex, ez) || 1;
  const at = (ux: number, uz: number, d: number, side: number) => ({ x: c.x + ux * d - uz * side, z: c.z + uz * d + ux * side });
  const mortar = (id: string, p: { x: number; z: number }, yaw: number): SiteMortar => ({ id, ...p, yaw, h: 3, ...MORTAR_BASE });
  const yN = Math.atan2(nx, nz), yE = Math.atan2(ex, ez);
  return {
    islandId,
    anchor: { x: L.staging.x, z: L.staging.z, yaw: L.staging.heading },
    landings: L.slots.map((s) => ({ id: s.slotId, kind: s.zone === 'beach' ? 'strand' as const : 'kai' as const, label: s.label, x: s.x, z: s.z, yaw: Math.atan2(-Math.cos(s.approach), -Math.sin(s.approach)) })),
    gate: { x: c.gateN.x, z: c.gateN.z, yaw: yN },
    batteries: main.map((s) => ({ id: s.structureId, label: s.label, x: s.x, z: s.z, yaw: s.yaw, h: s.h, range: s.fire?.range ?? 240, dmg: s.fire?.dmg ?? 20, reload: s.fire?.reload ?? 4.5, main: true })),
    mortars: [
      mortar('moerser_w', at(nx / nl, nz / nl, c.ringR * 0.72, -17), yN),
      mortar('moerser_o', at(nx / nl, nz / nl, c.ringR * 0.72, 17), yN),
      mortar('moerser_s', at(ex / el, ez / el, c.ringR * 0.74, 15), yE),
    ],
    arena: { ...c.arena },
    chest: { x: c.keep.x + (c.arena.x - c.keep.x) * 0.42, z: c.keep.z + (c.arena.z - c.keep.z) * 0.42, yaw: Math.atan2(c.arena.x - c.keep.x, c.arena.z - c.keep.z) },
    flag: { x: c.keep.x, z: c.keep.z, yaw: Math.atan2(c.arena.x - c.keep.x, c.arena.z - c.keep.z), h: 26 },
  };
}

/** Ankerpunkte einer Kaiser-Zitadelle (offene Welt): Ketten-Bastionen als Haupt-Seebatterien, Bucht als Landung, Thronhof als Arena */
export function siteOfKaiser(islandId: string): RaidSite | null {
  const own = customRaidSite(islandId);
  if (own) return own;
  if (!isKaiserId(islandId)) return null;
  const k = KAISER_SPEC_BY_ID[islandId], bl = kaiserBlockade(k), L = kaiserLayout(k), T = kaiserThrone(k);
  const rad = (L.bay * Math.PI) / 180, ux = Math.sin(rad), uz = Math.cos(rad);
  const inYaw = Math.atan2(-ux, -uz);
  const bay = (d: number, side = 0) => ({ x: ux * d + uz * side, z: uz * d - ux * side });
  const gate = bay(L.outerWall);
  return {
    islandId,
    anchor: { ...bl.approach, yaw: inYaw },
    landings: [{ id: 'bucht', kind: 'kai', label: 'Kaiserbucht', ...bay(k.r * 0.98), yaw: inYaw }],
    gate: { ...gate, yaw: Math.atan2(ux, uz) },
    batteries: bl.bastions.map((b, i) => ({ id: `bastion_${i}`, label: i === 0 ? 'Ketten-Bastion Backbord' : 'Ketten-Bastion Steuerbord', x: b.x, z: b.z, yaw: Math.atan2(ux, uz), h: 21, range: 560, dmg: 70, reload: 4.2, main: true })),
    mortars: [-1, 1].map((s) => ({ id: `moerser_${s < 0 ? 'w' : 'o'}`, ...bay(L.outerWall - 26, s * 46), yaw: Math.atan2(ux, uz), h: 3, ...MORTAR_BASE, min: 180, range: 760, dmg: 130 })),
    arena: { x: T.x, z: T.z, r: 18 },
    chest: { x: T.x - ux * 11, z: T.z - uz * 11, yaw: Math.atan2(ux, uz) },
    flag: { x: T.x - ux * 20, z: T.z - uz * 20, yaw: Math.atan2(ux, uz), h: 34 },
  };
}

/** Höchster Turm der Insel: das Bauwerk mit der obersten Dachfläche (Bäume und Kleinkram tragen kein `top`) */
export function highestTower(blockers: readonly Blocker[]): { x: number; y: number; z: number } | null {
  let best: Blocker | null = null;
  for (const b of blockers) if (b.top !== undefined && Number.isFinite(b.top) && b.low === undefined && (!best || b.top > best.top!)) best = b;
  return best ? { x: best.x, y: best.top!, z: best.z } : null;
}

// ---------- Kleine Überfälle: Platz des Außenpostens ----------

/** Was die Platzsuche über das Gelände wissen muss (die Welt liefert es, Tests reichen eine Attrappe) */
export interface SiteProbe {
  /** Bodenhöhe in Inselkoordinaten (unter 0 = Wasser) */
  height(x: number, z: number): number;
  /** Abstand zum nächsten Hindernis (Haus, Baum, Mauer), höchstens `max` */
  clear(x: number, z: number, max: number): number;
  /** Orte, die frei bleiben müssen (Stege, Dorfmitte), in Inselkoordinaten */
  keepOut: readonly { x: number; z: number; r: number }[];
}

export interface OutpostSpot {
  /** Mitte des Außenpostens */
  x: number; z: number;
  /** Blick zum Meer (rotation.y) */
  yaw: number;
  /** Strandpunkt davor */
  beach: { x: number; z: number };
  /** Zwei Küstentürme links und rechts am Ufer */
  towers: [{ x: number; z: number }, { x: number; z: number }];
  /** Güte 0 … 1 (1 = eben, frei, nah am Ufer) */
  score: number;
}

/** Größe des Außenpostens (m): Radius des Lagers, Abstand der Türme von der Mitte, Abstand vom Ufer */
export const OUTPOST = { r: 15, towerSide: 27, inland: 24, maxStep: 1.7, lane: 3.4 } as const;

/** Uferpunkt in Richtung `a` (atan2(z, x)): von außen nach innen, bis der Boden über dem Wasser liegt */
function shoreAt(def: Pick<IslandDef, 'r'>, coast: WalkIsland['coast'], probe: SiteProbe, a: number): number {
  const e = def.r * coastK(coast, a) * 1.32;
  for (let d = e; d > def.r * 0.3; d -= 1.5) if (probe.height(Math.cos(a) * d, Math.sin(a) * d) > 0.35) return d;
  return def.r;
}

/**
 * Platz des Außenpostens einer Insel: 48 Richtungen, bewertet nach Ebenheit, Freiraum und Abstand zu Stegen und Dorf. Deterministisch (der
 * Startwinkel kommt aus der Insel), dadurch steht der Posten bei allen Spielern an derselben Stelle.
 */
export function findOutpostSpot(def: Pick<IslandDef, 'r'>, coast: WalkIsland['coast'], probe: SiteProbe, seed: number): OutpostSpot | null {
  const g = findOutpostSpotSteps(def, coast, probe, seed);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}
/** Dasselbe in Teilschritten (vier Richtungen je Schritt), damit die Suche beim Ansegeln nie ein Bild aufhält */
export function* findOutpostSpotSteps(def: Pick<IslandDef, 'r'>, coast: WalkIsland['coast'], probe: SiteProbe, seed: number): Generator<void, OutpostSpot | null> {
  const N = 48, a0 = ((seed % 997) / 997) * Math.PI * 2;
  let best: OutpostSpot | null = null;
  for (let i = 0; i < N; i++) {
    if (i % 4 === 3) yield;
    const a = a0 + (i / N) * Math.PI * 2;
    const ux = Math.cos(a), uz = Math.sin(a);
    const shore = shoreAt(def, coast, probe, a);
    for (const inland of [OUTPOST.inland, OUTPOST.inland + 8]) {
      const d = shore - inland;
      if (d < 6) continue;
      const x = ux * d, z = uz * d;
      let ok = true, lo = Infinity, hi = -Infinity, free = 99;
      for (const k of probe.keepOut) if (Math.hypot(k.x - x, k.z - z) < k.r + OUTPOST.r) { ok = false; break; }
      if (!ok) continue;
      for (let j = 0; j < 12 && ok; j++) {
        const b = (j / 12) * Math.PI * 2, rr = j % 2 ? OUTPOST.r * 0.62 : OUTPOST.r;
        const h = probe.height(x + Math.cos(b) * rr, z + Math.sin(b) * rr);
        if (h < 0.9) ok = false;
        lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (!ok || hi - lo > OUTPOST.maxStep * 2) continue;
      free = Math.min(probe.clear(x, z, 20), probe.clear(x + uz * 7, z - ux * 7, 12) + 6, probe.clear(x - uz * 7, z + ux * 7, 12) + 6);
      const flat = 1 - Math.min(1, (hi - lo) / (OUTPOST.maxStep * 2));
      let score = flat * 0.3 + Math.min(1, free / 12) * 0.3 + (inland === OUTPOST.inland ? 0.05 : 0);
      if (best && score + 0.35 <= best.score + 0.001) continue;
      // Gasse vom Strand durch das Tor und der Zaunring: kein Fels darf den Weg der Landungstruppe versperren
      let lane: number = OUTPOST.lane, rim = 2;
      for (let q = d + OUTPOST.r * 0.55; q < shore - 1; q += 3) lane = Math.min(lane, probe.clear(ux * q, uz * q, OUTPOST.lane));
      for (let j = 0; j < 10; j++) rim = Math.min(rim, probe.clear(x + Math.cos(j * 0.628) * OUTPOST.r * 0.93, z + Math.sin(j * 0.628) * OUTPOST.r * 0.93, 2));
      score += Math.max(0, lane / OUTPOST.lane) * 0.25 + Math.max(0, rim / 2) * 0.1;
      if (best && score <= best.score + 0.001) continue;
      const tower = (s: number) => {
        // am Ufer entlang um `towerSide` versetzt, dort neu ans Wasser
        const ta = a + (s * OUTPOST.towerSide) / Math.max(20, shore);
        const td = shoreAt(def, coast, probe, ta) - 6.5;
        return { x: Math.cos(ta) * td, z: Math.sin(ta) * td };
      };
      best = { x, z, yaw: Math.atan2(ux, uz), beach: { x: ux * (shore - 2), z: uz * (shore - 2) }, towers: [tower(-1), tower(1)], score };
    }
  }
  return best;
}
