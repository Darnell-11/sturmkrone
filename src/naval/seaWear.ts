// Patch 5.0a-2 · Verschleiß auf See und Feld-Reparatur der Crew (nur das eigene Schiff): Rumpf und Tuch nutzen sich bei normaler Fahrt
// langsam ab, im Sturm deutlich schneller (gerefftes Tuch schont die Segel um rund 70 %). Die Crew an F2 (Lecks, nur ohne offene Lecks) und
// F4 (Segel) bessert nach ihrem Besatzungs-Anteil aus. Jeder Feindtreffer (`ShipSimState.sinceHit`) und seit 5.0a-3 auch jeder eigene Schuss
// oder Angriff (`sinceAct`) legt die Feld-Reparatur 10 s still;
// Flicken der Lecks (F2) und Lenzen (F3) laufen im Gefecht weiter. Rein (kein three.js, nichts Neues je Schritt), Zahlen in `SEA_WEAR`.
import type { ShipSimState } from './shipSim';

/** Alle Raten in Prozent des Höchstwerts je Minute */
export const SEA_WEAR = {
  /** normale Fahrt: Rumpf −0,08 %/min, Tuch −0,12 %/min bei voll gesetztem Tuch (anteilig zur Segelfläche, gerefft 0) */
  hullCalm: 0.08,
  sailCalm: 0.12,
  /** Sturm (Stärke 1): Rumpf ≈ −0,6 %/min, Tuch ≈ −1,2 %/min bei vollem Tuch */
  hullStorm: 0.6,
  sailStorm: 1.2,
  /** Anteil des Sturm-Tuchschadens, der bei ganz gerefftem Tuch bleibt (0,3 = 70 % weniger) */
  reefKeep: 0.3,
  /** unter dieser Sturmstärke gilt die See als ruhig */
  stormFrom: 0.02,
  /** Verschleiß allein reißt nie unter diesen Anteil (Rumpf und Tuch; sinken lässt nur der Feind) */
  floor: 0.2,
  /** Feld-Reparatur bei voll besetzter Station: F2 Rumpf (nur ohne offene Lecks), F4 Tuch */
  fieldHull: 0.6,
  fieldSail: 0.8,
  /** Gefechtssperre: so lange nach jedem Feindtreffer UND jedem eigenen Schuss/Angriff ruht die Feld-Reparatur (s; 5.0a-3: 15 → 10) */
  lockS: 10,
} as const;

export interface SeaWearInput {
  /** Sturmstärke 0 … 1 */
  storm: number;
  /** Navigator-Schutz des Tuchs im Sturm (1 = keiner, kleiner = weniger Schaden) */
  stormSailK: number;
  /** festgemacht im Hafen: kein Verschleiß */
  moored: boolean;
  /** Besatzungs-Anteil 0 … 1 an F2 (Rumpf) und F4 (Segel), bereits mit abnehmendem Ertrag */
  hullShare: number;
  sailShare: number;
  /** offene Lecks: F2 flickt dann zuerst, die Rumpf-Ausbesserung ruht */
  openLeaks: number;
}

export interface SeaWearOut {
  /** Prozent je Minute (positiv = Verlust bzw. Ausbesserung) */
  hullLoss: number;
  sailLoss: number;
  hullFix: number;
  sailFix: number;
  /** Feld-Reparatur ruht (Feindtreffer oder eigener Schuss vor weniger als `lockS`) */
  locked: boolean;
  /** Restzeit der Sperre (s) */
  lockLeft: number;
}

export function emptyWearOut(): SeaWearOut {
  return { hullLoss: 0, sailLoss: 0, hullFix: 0, sailFix: 0, locked: false, lockLeft: 0 };
}

/** Raten dieses Augenblicks (rein; Prozent je Minute) */
export function seaWearRates(s: ShipSimState, w: SeaWearInput, out: SeaWearOut): SeaWearOut {
  const W = SEA_WEAR;
  const storm = w.storm > W.stormFrom ? Math.min(1, w.storm) : 0;
  const set = Math.max(0, Math.min(1, s.sailSet));
  if (w.moored) { out.hullLoss = 0; out.sailLoss = 0; }
  else {
    out.hullLoss = W.hullCalm + (W.hullStorm - W.hullCalm) * storm;
    const calmSail = W.sailCalm * set * (1 - storm);
    const stormSail = W.sailStorm * (W.reefKeep + (1 - W.reefKeep) * set) * storm * Math.max(0, w.stormSailK);
    out.sailLoss = calmSail + stormSail;
  }
  out.lockLeft = Math.max(0, W.lockS - Math.min(s.sinceHit, s.sinceAct ?? 99));
  out.locked = out.lockLeft > 0;
  const hs = Math.max(0, Math.min(1, w.hullShare)), ss = Math.max(0, Math.min(1, w.sailShare));
  out.hullFix = !out.locked && w.openLeaks === 0 ? W.fieldHull * hs : 0;
  out.sailFix = !out.locked ? W.fieldSail * ss : 0;
  return out;
}

/**
 * Ein Schritt: Verschleiß abziehen, Feld-Reparatur aufschlagen (bis 100 %), `sinceHit` weiterzählen. Verschleiß allein drückt nie unter
 * `floor`; die Ausbesserung hebt auch darüber hinaus. Liefert `out` mit den Raten dieses Schritts.
 */
export function stepSeaWear(s: ShipSimState, dt: number, w: SeaWearInput, out: SeaWearOut): SeaWearOut {
  s.sinceHit += dt;
  s.sinceAct = (s.sinceAct ?? 99) + dt;
  seaWearRates(s, w, out);
  if (s.hull <= 0) return out;
  const k = dt / 60 / 100;
  const hullFloor = s.maxHull * SEA_WEAR.floor, sailFloor = s.sail.max * SEA_WEAR.floor;
  let h = s.hull;
  if (h > hullFloor) h = Math.max(hullFloor, h - out.hullLoss * s.maxHull * k);
  s.hull = Math.min(s.maxHull, h + out.hullFix * s.maxHull * k);
  let sp = s.sail.hp;
  if (sp > sailFloor) sp = Math.max(sailFloor, sp - out.sailLoss * s.sail.max * k);
  s.sail.hp = Math.min(s.sail.max, sp + out.sailFix * s.sail.max * k);
  return out;
}
