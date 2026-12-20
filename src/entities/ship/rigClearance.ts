// 4.9.8c-4: Freiraum der Takelage über Achterdeck, Treppen und Steuer (rein, ohne three.js).
// Segel, Rahen, Bäume und Gaffeln dürfen nie in den Lauf- und Kameraraum hängen: über jeder begehbaren Fläche dieser Zonen gilt ein Freiraum
// von mindestens `RIG_CLEAR.min` Metern (Figur ≈ 1,8 m, Kamera-Arm an Deck bis ≈ 2,9 m über dem Boden). Gemessen wird an den echten Eckpunkten
// im Schiffsraum (Prüfskript `qa_tmp/498c4_evo_meshy/e4_mizzen.js` reicht die Netze des Schiffs herein), gerechnet nur hier.

export const RIG_CLEAR = {
  /** Mindestabstand (m) zwischen begehbarer Fläche und jedem Segel-/Spieren-Eckpunkt darüber */
  min: 3.0,
  /** Halbmesser (m) der Steuer-Zone um die Radnabe */
  helmR: 1.6,
} as const;

/** Rechteckige Zone mit linear zwischen z0 (Höhe y0) und z1 (Höhe y1) verlaufendem Boden – flach, wenn y0 = y1 */
export interface ClearZone { id: string; x0: number; x1: number; z0: number; z1: number; y0: number; y1: number }

/** Lage des Achterdecks wie `ShipModel.quarter` (z0 = Heckkante, z1 = Vorderkante, `top` = Höhe ÜBER dem Hauptdeck, Treppen laufen von z1 nach vorn hinunter) */
export interface QuarterLike { z0: number; z1: number; top: number; stairX: readonly number[]; stairW: number; stairLen: number }

/** Bodenhöhe einer Zone an der Stelle z (linear zwischen den Enden) */
export function floorAt(zn: ClearZone, z: number): number {
  const span = zn.z1 - zn.z0;
  if (Math.abs(span) < 1e-6) return zn.y0;
  const t = Math.max(0, Math.min(1, (z - zn.z0) / span));
  return zn.y0 + (zn.y1 - zn.y0) * t;
}

/**
 * Zonen über Achterdeck (volle Breite `halfW` an der Vorderkante), jeder Treppe (Hauptdeck `deckY` unten, Achterdeck oben) und dem Steuer
 * (Quadrat mit Halbmesser `RIG_CLEAR.helmR` um die Nabe, Boden = Achterdeck).
 */
export function quarterZones(q: QuarterLike, deckY: number, halfW: number, helm?: { x: number; z: number } | null): ClearZone[] {
  const top = deckY + q.top;
  const out: ClearZone[] = [{ id: 'achterdeck', x0: -halfW, x1: halfW, z0: Math.min(q.z0, q.z1), z1: Math.max(q.z0, q.z1), y0: top, y1: top }];
  const fwd = q.z1 >= q.z0 ? 1 : -1;
  q.stairX.forEach((sx, i) => {
    out.push({ id: `treppe_${i}`, x0: sx - q.stairW / 2, x1: sx + q.stairW / 2, z0: q.z1, z1: q.z1 + fwd * q.stairLen, y0: top, y1: deckY });
  });
  if (helm) {
    const r = RIG_CLEAR.helmR;
    out.push({ id: 'steuer', x0: helm.x - r, x1: helm.x + r, z0: helm.z - r, z1: helm.z + r, y0: top, y1: top });
  }
  return out;
}

export interface ClearReport {
  /** kleinster Abstand (m) eines Eckpunkts über einer Zone (Infinity, wenn keiner darüber liegt) */
  min: number;
  /** Eckpunkte mit weniger als `min` Metern Abstand (müssen 0 sein) */
  inside: number;
  /** Zone des knappsten Eckpunkts */
  worst: string | null;
  /** Eckpunkte über irgendeiner Zone */
  over: number;
  /** je Zone der kleinste Abstand */
  byZone: Record<string, number>;
}

/**
 * Eckpunkte (x, y, z hintereinander, Schiffsraum) gegen die Zonen prüfen. Ein Eckpunkt unterhalb des Bodens (Rumpf, Unterdeck) zählt nicht:
 * Netze unter dem Deck hängen nicht in den Laufraum.
 */
export function rigClearance(pos: ArrayLike<number>, zones: readonly ClearZone[], min: number = RIG_CLEAR.min): ClearReport {
  const rep: ClearReport = { min: Infinity, inside: 0, worst: null, over: 0, byZone: {} };
  for (const zn of zones) rep.byZone[zn.id] = Infinity;
  for (let i = 0; i + 2 < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    let tight = false, counted = false;
    for (const zn of zones) {
      if (x < zn.x0 || x > zn.x1 || z < Math.min(zn.z0, zn.z1) || z > Math.max(zn.z0, zn.z1)) continue;
      const d = y - floorAt(zn, z);
      if (d < -0.05) continue;
      counted = true;
      if (d < rep.byZone[zn.id]) rep.byZone[zn.id] = d;
      if (d < rep.min) { rep.min = d; rep.worst = zn.id; }
      if (d < min) tight = true;
    }
    if (counted) rep.over++;
    if (tight) rep.inside++;
  }
  return rep;
}

/**
 * 4.9.8c-11: Segel-Proportionen der großen Klassen. Die Rahen wachsen ab der Korvette (30 m) mit der Länge bis +30 % (Linienschiff und
 * Leviathan), das Untersegel (Fock/Groß) reicht tiefer (23,5 % → bis 32 % der Masthöhe, die Rah bleibt, der Fuß sinkt). Vorher wirkten die
 * Segel der großen Schiffe neben ihren hohen Masten wie Briefmarken. Eine Quelle für Spiel, Blender-Rahen (`mastSpec`) und Tests.
 */
export const SAIL_GROW = { from: 30, span: 20, wide: 0.3, course: 0.235, courseDeep: 0.085 } as const;
const growK = (L: number) => Math.max(0, Math.min(1, (L - SAIL_GROW.from) / SAIL_GROW.span));
/** Breiten-Faktor der Rahen einer Klasse (1 bis 1,3) */
export function sailSpread(L: number): number { return 1 + SAIL_GROW.wide * growK(L); }
/** Länge der Rah k (0 Unter-, 1 Mars-, 2 Bram-, 3 Royal-Rah) */
export function yardSpan(L: number, W: number, k: number): number { return (k >= 3 ? W * 0.5 : W * (1.15 - k * 0.22)) * sailSpread(L); }
/** Höhe des Untersegels als Anteil der Masthöhe */
export function courseDepth(L: number): number { return SAIL_GROW.course + SAIL_GROW.courseDeep * growK(L); }

/**
 * 4.9.8c-11: gestuftes Reffen. Beim Bergen kommen Royals zuerst, dann Bram-, Mars- und zuletzt die Untersegel; ein Segel rollt dabei zur Rah
 * hinauf (der Fuß steigt, die Oberkante bleibt). Vorher wurden alle Segel gleichmäßig um ihre Mitte gestaucht: bei 70 % hingen alle Tücher
 * frei zwischen den Rahen. `set` = gesetztes Tuch 0 … 1, `hp` = Zustand des Tuchs 0 … 1 (zerfetztes Tuch hängt etwas kürzer).
 */
export const SAIL_REEF = { span: [[0, 0.3], [0.1, 0.42], [0.35, 0.66], [0.6, 0.86]] as const, furled: 0.15, torn: 0.18 } as const;
export function sailReefK(k: number, set: number, hp: number): number {
  const s = SAIL_REEF.span[Math.max(0, Math.min(3, k | 0))];
  const t = Math.max(0, Math.min(1, (set - s[0]) / (s[1] - s[0])));
  const torn = 1 - SAIL_REEF.torn * (1 - Math.max(0, Math.min(1, hp)));
  return Math.max(SAIL_REEF.furled, (SAIL_REEF.furled + (1 - SAIL_REEF.furled) * t) * torn);
}

/** Rah und Segel eines Masts vor der Fall-Drehung (Schiffsraum, Mast bei z): Rah-Höhe, Segelmitte, Segelhöhe und -breite */
export interface YardSail { k: number; y: number; yardY: number; w: number; sailY: number; sw: number; sh: number }

/**
 * Rahen und Rahsegel eines Masts (dieselben Zahlen wie `buildShip`): `yards` Rahen ab 30 % der Masthöhe in Schritten von 24 %, Rah 20 % darüber,
 * Höhe 23,5 % der Masthöhe, Breite 95 % der Rah (beides × `dimK` der Segel-Stufe). 4.9.8c-7: das Segel hängt UNTER seiner Rah (Oberliek
 * `SAIL_HANG` unter der Rah-Achse) – vorher lag die Oberkante bei voller Tuchgröße 0,4 m über der Rah.
 */
export const SAIL_HANG = 0.06;
/**
 * 4.9.8c-7: Form des Rahsegels (eine Quelle für Spiel, Blender-Prüfung und Tests). Das Oberliek hängt gerade unter der Rah (Bauch 0 und ohne
 * Knick), der Bauch wächst bis 70 % der Höhe auf `SAIL_DEPTH` × Tuchhöhe × `billow` und fällt zum Unterliek wieder um 35 %; die Ecken bleiben an
 * den Rahnocken (cos über die Breite). Marssegel und darüber tragen eine Gilling (`SAIL_ROACH`): das Unterliek steigt zur Mitte, damit Stage und
 * Marsen frei bleiben. Vorher bauchte das Tuch schon an der Oberkante 1,8 m vor die Rah.
 */
export const SAIL_DEPTH = 0.42;
export const SAIL_ROACH = 0.16;
/** Bauch-Verlauf über die Höhe: v = 0 Oberliek … 1 Unterliek */
export function sailBulgeV(v: number): number {
  if (v <= 0) return 0;
  if (v <= 0.7) return (1 - Math.cos((Math.PI * v) / 0.7)) / 2;
  const t = Math.min(1, (v - 0.7) / 0.3);
  return 1 - 0.35 * t * t;
}
/** Bauch (m, nach vorn) an der Stelle x (−sw/2 … sw/2) und Höhe v */
export function sailBulge(x: number, v: number, sw: number, sh: number, billow: number): number {
  return SAIL_DEPTH * sh * billow * Math.cos((Math.PI * Math.max(-0.5, Math.min(0.5, x / sw)))) * sailBulgeV(v);
}
/** Gilling: Anteil der Tuchhöhe, um den das Unterliek an der Stelle x angehoben ist (Rah k ≥ 1) */
export function sailRoach(x: number, sw: number, k: number): number {
  return k >= 1 ? SAIL_ROACH * Math.cos(Math.PI * Math.max(-0.5, Math.min(0.5, x / sw))) : 0;
}
export function yardPlan(L: number, W: number, D: number, h: number, dimK: number, footMin = -Infinity): YardSail[] {
  const yards = L > 16 ? 3 : 2, out: YardSail[] = [];
  for (let k = 0; k < yards; k++) {
    const y = D + h * (0.3 + k * 0.24), w = yardSpan(L, W, k);
    let sh = h * (k === 0 ? courseDepth(L) : 0.235) * dimK, sailY = y + h * 0.2 - SAIL_HANG - sh / 2;
    // 4.9.8c-5: ein Segel über Achterdeck oder Treppen endet unten bei `footMin` (Oberkante bleibt, das Tuch wird kürzer)
    if (sailY - sh / 2 < footMin) { const top = sailY + sh / 2; sh = Math.max(sh * 0.4, top - footMin); sailY = top - sh / 2; }
    out.push({ k, y, yardY: y + h * 0.2, w, sailY, sw: w * 0.95 * dimK, sh });
  }
  return out;
}

/**
 * 4.9.8c-5: tiefste erlaubte Unterkante der Rahsegel eines Masts (Schiffsraum): das Tuch reicht längs von `zA` (Fuß, mit dem Fall nach achtern)
 * bis `zB` (Bauch nach vorn); liegt darunter Achterdeck, Treppe oder Steuer, gilt der höchste Boden dort + `RIG_CLEAR.min` + 3 cm (der Fall senkt
 * die Unterkante um ≤ 2 cm), sonst −∞. Die Korvette hing sonst 2,76 m über ihren Treppen (gefunden von `gmFleet498c5.test.ts`); der
 * Gold-Master (Fregatte) bleibt unverändert, ihr Tuch liegt schon höher.
 */
export function sailFootMin(zones: readonly ClearZone[], zA: number, zB: number): number {
  const a = Math.min(zA, zB), b = Math.max(zA, zB);
  let floor = -Infinity;
  for (const zn of zones) {
    const lo = Math.min(zn.z0, zn.z1), hi = Math.max(zn.z0, zn.z1);
    if (b < lo || a > hi) continue;
    floor = Math.max(floor, floorAt(zn, Math.max(a, lo)), floorAt(zn, Math.min(b, hi)));
  }
  return floor === -Infinity ? floor : floor + RIG_CLEAR.min + 0.03;
}

/** Fuß-Grenze der Rahsegel eines Gold-Master-Masts bei z mit Höhe h und Fall `rake` (wie `buildShip`; `sc` = L / 15) */
export function gmSailFootMin(zones: readonly ClearZone[], z: number, h: number, rake: number, sc: number): number {
  const dy = h * (0.5 - courseDepth(sc * 15)) + 0.06; // Unterkante des Untersegels (Rah bei 0,5 · h, Tiefe nach Klasse)
  return sailFootMin(zones, z - dy * Math.sin(rake) - 0.1, z + 0.15 + 1.05 * sc * 1.3 * 1.1);
}

/** Punkt (y, z) aus der Fall-Gruppe eines Masts (Drehung um −rake um (0, D, zMast)) in den Schiffsraum */
export function rakePoint(y: number, z: number, D: number, zMast: number, rake: number): [number, number] {
  const c = Math.cos(rake), s = Math.sin(rake), dy = y - D, dz = z - zMast;
  return [D + dy * c + dz * s, zMast - dy * s + dz * c];
}
