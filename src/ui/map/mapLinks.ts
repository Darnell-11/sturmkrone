// 6.0 – Andockstellen der Karten an fremde Systeme: See-Regionen, Meeresleuchten, Expeditionen, Überfälle. Rein (ohne three.js, ohne DOM): das Spiel
// reicht Spielstand und Weltzustand herein, heraus kommen fertige Kartendaten. Wer ein System umbaut, ändert nur die eine Funktion hier.
import type { IslandDef } from '../../data/regions';
import type { ArmadaState, Expedition, RouteId } from '../../fleet/fleetTypes';
import { ROUTE_BY_ID } from '../../fleet/fleetData';
import { elapsedOf, remainingOf, shipOf } from '../../fleet/fleetRules';
import { SHIP_CLASSES } from '../../data/ships';
import { RAID_CATALOG, lootPreview, raidOpen, raidView, type RaidWorldInfo } from '../../raid/raidCatalog';
import { routeAround } from '../../world/oceanCurrents';
import type { MapExpedition, MapGlow, MapRaid, MapSea } from './mapMarks';

const polar = (deg: number, dist: number): { x: number; z: number } => ({ x: Math.round(Math.sin((deg * Math.PI) / 180) * dist), z: Math.round(Math.cos((deg * Math.PI) / 180) * dist) });

/** See-Regionen der Weltkarte: Name, Mitte, Halbmesser, Wasserfarbe des Blatts und ein Satz für den Zeiger */
export const SEA_REGIONS: readonly MapSea[] = [
  { id: 'smaragd', name: 'Smaragd-Passat', ...polar(200, 900), r: 2900, tint: [44, 112, 92], info: 'Steter Wind, klares grünes Wasser: die Heimatsee rund um Ankerglück.' },
  { id: 'asche', name: 'Asche-Meer', ...polar(142, 7700), r: 2500, tint: [112, 62, 44], info: 'Ascheregen und Glutschein um die Vulkan-Bastion. Der Grund ist schwarz.' },
  { id: 'tiefsee', name: 'Flüsternde Tiefsee', ...polar(31, 11600), r: 2300, tint: [38, 66, 118], info: 'Kein Lot findet hier Grund. In klaren Nächten leuchtet das Wasser öfter als irgendwo sonst.' },
  { id: 'handel', name: 'Kaiser-Handelsstraße', ...polar(246, 8800), r: 2500, tint: [120, 96, 50], info: 'Die Konvois der Mächte ziehen hier Tag und Nacht – und mit ihnen die Kaperfahrer.' },
  { id: 'frost', name: 'Nordlicht-See', ...polar(332, 11900), r: 2200, tint: [74, 108, 124], info: 'Kaltes, blankes Wasser unter grünen Himmelsbändern.' },
  { id: 'wracks', name: 'Friedhof der Kronen', ...polar(96, 10900), r: 2200, tint: [66, 58, 86], info: 'Um die Sturmkrone-Ruinen liegen mehr Schiffe auf dem Grund als im Hafen.' },
];

/** Meeresleuchten: Gebiete der laufenden oder angekündigten Nacht (`Biolum.areas()`) */
export function glowOf(areas: readonly { x: number; z: number; r: number; k: number }[] | undefined): MapGlow[] {
  // angekündigte Gebiete (k = 0) schimmern nur ganz zart, laufende voll
  return (areas ?? []).map((a) => ({ x: a.x, z: a.z, r: a.r, k: 0.34 + 0.66 * Math.max(0, Math.min(1, a.k)) }));
}

// ---------- Expeditionen ----------

const h01 = (seed: number, k: number): number => { let a = (seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0; a = Math.imul(a ^ (a >>> 16), 0x45d9f3b) >>> 0; a = Math.imul(a ^ (a >>> 15), 0x45d9f3b) >>> 0; return ((a ^ (a >>> 16)) >>> 0) / 4294967296; };
/** Fernster Punkt der Fahrt je Route: innere Ringe, Reviere der Mächte, Sturmgürtel */
const REACH: Record<RouteId, readonly [number, number]> = { konvoi: [3200, 5200], kaperfahrt: [6400, 9200], tiefsee: [11200, 13800] };
export const ROUTE_COLOR: Record<RouteId, string> = { konvoi: '#e9cf8c', kaperfahrt: '#f0906a', tiefsee: '#8fd0ea' };

const pathCache = new Map<string, number[]>();
/**
 * Weg einer Expedition als flacher Linienzug (x, z, …): vom Heimathafen in einer Schleife zum fernsten Punkt und auf anderem Weg zurück, um alle Inseln
 * herum. Folgt allein aus Route und Startwert – dieselbe Fahrt zeigt auf jedem Gerät denselben Kurs.
 */
export function expeditionPath(route: RouteId, seed: number, home: { x: number; z: number }, isles: readonly Pick<IslandDef, 'x' | 'z' | 'r'>[]): number[] {
  const key = `${route}|${seed}|${isles.length}`;
  const hit = pathCache.get(key);
  if (hit) return hit;
  const [lo, hi] = REACH[route], a = h01(seed, 1) * Math.PI * 2, d = lo + (hi - lo) * h01(seed, 2), side = h01(seed, 3) < 0.5 ? -1 : 1, open = 0.2 + 0.16 * h01(seed, 4);
  const at = (ang: number, r: number) => ({ x: Math.sin(ang) * r, z: Math.cos(ang) * r });
  const legs = [home, at(a - side * open, d * 0.55), at(a, d), at(a + side * open, d * 0.6), home];
  // Catmull-Rom durch die Stützpunkte: weiche, gezeichnete Schleife
  const raw: { x: number; z: number }[] = [];
  for (let k = 0; k + 1 < legs.length; k++) {
    const p0 = legs[Math.max(0, k - 1)], p1 = legs[k], p2 = legs[k + 1], p3 = legs[Math.min(legs.length - 1, k + 2)];
    for (let n = 0; n < 4; n++) { const t = n / 4, t2 = t * t, t3 = t2 * t, f = (q0: number, q1: number, q2: number, q3: number) => 0.5 * (2 * q1 + (q2 - q0) * t + (2 * q0 - 5 * q1 + 4 * q2 - q3) * t2 + (3 * q1 - q0 - 3 * q2 + q3) * t3); raw.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) }); }
  }
  raw.push(home);
  // Zwischenziele dürfen nie auf einer Insel liegen, die Teilstücke weichen ihr aus
  for (const p of raw.slice(1, -1)) for (const i of isles) { const c = i.r * 1.35 + 160, q = Math.hypot(p.x - i.x, p.z - i.z); if (q < c) { const u = q > 1 ? c / q : c; p.x = i.x + (p.x - i.x || 1) * u; p.z = i.z + (p.z - i.z) * u; } }
  const out: number[] = [raw[0].x, raw[0].z];
  for (let k = 0; k + 1 < raw.length; k++) {
    const A = raw[k], B = raw[k + 1], near = isles.filter((i) => Math.hypot(i.x - home.x, i.z - home.z) > i.r + 200).map((i) => ({ x: i.x, z: i.z, c: i.r * 1.3 + 90 }));
    const leg = routeAround(A.x, A.z, B.x, B.z, near, 320);
    for (let n = 1; n < leg.xs.length; n++) out.push(Math.round(leg.xs[n]), Math.round(leg.zs[n]));
  }
  // Kleine Inseln passen zwischen zwei Wegpunkte: wo ein Teilstück eine Küste schneidet, kommt ein Punkt daneben hinzu
  for (let pass = 0; pass < 4; pass++) {
    let hit = false;
    for (let k = 0; k + 3 < out.length; k += 2) {
      const ax = out[k], az = out[k + 1], ex = out[k + 2] - ax, ez = out[k + 3] - az, l2 = ex * ex + ez * ez || 1;
      for (const i of isles) {
        if (Math.hypot(i.x - home.x, i.z - home.z) <= i.r + 200) continue;
        const t = Math.max(0, Math.min(1, ((i.x - ax) * ex + (i.z - az) * ez) / l2)), dx = ax + ex * t - i.x, dz = az + ez * t - i.z, d = Math.hypot(dx, dz);
        if (d >= i.r * 1.12 + 24 || t <= 0 || t >= 1) continue;
        const c = i.r * 1.35 + 120, l = Math.sqrt(l2), ux = d > 1 ? dx / d : -ez / l, uz = d > 1 ? dz / d : ex / l;
        out.splice(k + 2, 0, Math.round(i.x + ux * c), Math.round(i.z + uz * c)); hit = true; break;
      }
    }
    if (!hit) break;
  }
  if (pathCache.size > 24) pathCache.clear();
  pathCache.set(key, out);
  return out;
}

/** Laufende Expeditionen für die Seekarte (Wanduhr, läuft auch bei angehaltenem Spiel weiter) */
export function expeditionMarks(a: ArmadaState | undefined, now: number, home: { x: number; z: number }, isles: readonly Pick<IslandDef, 'x' | 'z' | 'r'>[], out: MapExpedition[] = []): MapExpedition[] {
  out.length = 0;
  for (const e of a?.expeditions ?? []) out.push(expeditionMark(a!, e, now, home, isles));
  return out;
}
function expeditionMark(a: ArmadaState, e: Expedition, now: number, home: { x: number; z: number }, isles: readonly Pick<IslandDef, 'x' | 'z' | 'r'>[]): MapExpedition {
  const s = shipOf(a, e.ship), k = e.duration > 0 ? Math.min(1, elapsedOf(e, now) / e.duration) : 1;
  return { id: e.uid, name: ROUTE_BY_ID[e.route].name, ship: s?.name || (s ? SHIP_CLASSES[s.cls]?.n : '') || 'Schiff der Flotte', pts: expeditionPath(e.route, e.seed, home, isles), k, left: remainingOf(e, now) / 1000, back: k > 0.5, color: ROUTE_COLOR[e.route] };
}

// ---------- Überfälle und Groß-Raids ----------

/** Überfälle und Groß-Raids mit Zustand, Totenköpfen und Beute-Hinweis; unentdeckte Orte bleiben verborgen */
export function raidMarks(w: RaidWorldInfo, islandOf: (id: string) => Pick<IslandDef, 'x' | 'z' | 'r' | 'name'> | undefined): MapRaid[] {
  const out: MapRaid[] = [];
  for (const e of RAID_CATALOG) {
    const d = islandOf(e.islandId), v = raidView(e, w);
    if (!d || v.status === 'unentdeckt') continue;
    out.push({ id: e.islandId, x: d.x, z: d.z, r: d.r, name: e.name, skulls: e.skulls, big: e.size === 'gross', status: v.status, open: raidOpen(v), line: v.text, loot: lootPreview(e, v.wins).slice(0, 3).map((l) => l.text), level: e.level });
  }
  return out;
}
