// Das Ziel eines laufenden Raids für Auftragszeile, Kompass, Minikarte und Karte: kurzer Satz, Ort, Anteil. Solange es da ist, ruht der verfolgte
// Auftrag der Seewelt (er wäre mitten im Sturm nur im Weg) und meldet sich nach dem Raid von selbst zurück. Reine Daten und Regeln, ohne three.js.
import type { KaiserBattleState } from '../data/kaiserBattle';
import type { KaiserLayout } from '../data/kaiserIslands';
import { polarPt } from '../data/megaIslands';

export interface RaidGoal {
  /** Überschrift der Auftragszeile (Name des Orts) */
  title: string;
  /** was jetzt zu tun ist, höchstens etwa 60 Zeichen */
  step: string;
  x: number; z: number;
  /** Fortschritt 0 … 1, `null` = kein Balken */
  frac: number | null;
}
export interface GoalPoint { x: number; z: number }

/** Nächster Punkt einer Liste (null, wenn sie leer ist) */
export function nearestPoint<T extends GoalPoint>(list: Iterable<T>, x: number, z: number): T | null {
  let best: T | null = null, bd = Infinity;
  for (const p of list) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
  return best;
}

/**
 * Nächste Station des Kaisersturms: Bastionen → Bucht → äußeres Tor → inneres Tor (das nähere) → Thronhof. Orte in Weltkoordinaten; `from` = Standort
 * des Kapitäns, `ashore` = er ist auf der Insel, `boss` = der Kaiser, sobald er kämpft.
 */
export function kaiserGoal(o: {
  st: Pick<KaiserBattleState, 'phase' | 'bastions' | 'rings'>; L: KaiserLayout; cx: number; cz: number; r: number; name: string; bossName: string;
  bastions: readonly GoalPoint[]; from: GoalPoint; ashore: boolean; boss: GoalPoint | null; throne: GoalPoint;
}): RaidGoal | null {
  const { st, L, cx, cz, from } = o, at = (deg: number, d: number): GoalPoint => { const [x, z] = polarPt(deg, d); return { x: cx + x, z: cz + z }; };
  const goal = (step: string, p: GoalPoint | null, frac: number | null = null): RaidGoal | null => (p ? { title: o.name, step, x: p.x, z: p.z, frac } : null);
  if (st.phase === 'besiegt') return null;
  if (st.phase === 'seesperre') {
    const up = o.bastions.filter((_, i) => st.bastions[i] > 0), down = o.bastions.length - up.length;
    return goal(`Zerschieße die Ketten-Bastionen (${down}/${o.bastions.length})`, nearestPoint(up, from.x, from.z), down / Math.max(1, o.bastions.length));
  }
  if (!o.ashore) return goal('Die Bucht ist offen: Lege am Hafen an', at(L.bay, o.r * 0.88));
  if (o.boss) return goal(`Besiege ${o.bossName}`, o.boss);
  if (st.rings[0] !== 'geraeumt') return goal(st.rings[0] === 'aktiv' ? 'Räume den äußeren Festungsring' : 'Stürme das Kaiser-Tor am äußeren Ring', at(L.outerGates[0], L.outerWall + (st.rings[0] === 'aktiv' ? -20 : 6)));
  if (st.rings[1] !== 'geraeumt') {
    const g = nearestPoint(L.innerGates.map((q) => at(q, L.innerMoat + 6)), from.x, from.z);
    return goal(st.rings[1] === 'aktiv' ? 'Räume den inneren Festungsring' : 'Stürme ein Tor des inneren Rings', g);
  }
  return goal('Tritt dem Kaiser im Thronhof gegenüber', o.throne);
}
