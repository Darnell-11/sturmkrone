// Patch 5.0a-2 · Kontext an Deck (rein, ohne three.js): was das Schiff gerade erlebt (Hafen, Gefecht, Leck, Wasser, Sturm, ruhige See) und was
// ein Matrose an seiner Station deshalb tut. Hier steht die Regel gegen Leerlauf-Animationen: kein Schöpfen ohne Wasser, kein Feuern ohne
// Schuss, kein Hämmern ohne Leck oder Schaden. Die Darstellung (`crewDeck.ts`) setzt die Tätigkeit nur um.
import type { CrewOrder } from './crewData';

export type DeckContext = 'hafen' | 'gefecht' | 'leck' | 'wasser' | 'sturm' | 'ruhig';
/** Vorrang der Kontexte (der erste zutreffende gilt) */
export const CONTEXT_ORDER: readonly DeckContext[] = ['hafen', 'gefecht', 'leck', 'wasser', 'sturm', 'ruhig'];

/** Was das Deck vom Schiff wissen muss (je Takt aus dem Schiff gefüllt; wiederverwendet) */
export interface DeckSense {
  /** angelegt (Steg, Hafen) */
  moored: boolean;
  /** Feindschiff in Gefechtsnähe */
  foeNear: boolean;
  /** offene Lecks */
  leaks: number;
  /** Wasser in der Bilge (L) */
  waterL: number;
  /** Sturmstärke 0 … 1 */
  storm: number;
  /** Rumpf und Tuch 0 … 1 */
  hull: number;
  sail: number;
  /** gesetzte und gewünschte Segelfläche 0 … 1 */
  sailSet: number;
  sailWant: number;
  /** Drehtempo (rad/s, Betrag) */
  turn: number;
  /** 15-s-Gefechtssperre der Feld-Reparatur aktiv */
  locked: boolean;
  /** Nachladezeit je Seite (s, 0 = geladen): Index 0 = Seite +x, 1 = Seite −x */
  reload: [number, number];
}

export function emptySense(): DeckSense {
  return { moored: false, foeNear: false, leaks: 0, waterL: 0, storm: 0, hull: 1, sail: 1, sailSet: 0.55, sailWant: 0.55, turn: 0, locked: false, reload: [0, 0] };
}

export const DECK_RULES = {
  /** ab diesem Bilgestand (L) lohnt ein Eimer; darunter wartet die Eimerkette */
  bucketMinL: 1,
  /** Sturm ab dieser Stärke */
  stormFrom: 0.35,
  /** Segel holen, solange gesetzte und gewünschte Fläche so weit auseinanderliegen */
  sailGap: 0.02,
  /** Wenden: Drehtempo ab (rad/s) */
  tackTurn: 0.12,
  /** Rumpf/Tuch gilt als heil ab */
  whole: 0.999,
} as const;

export function deckContext(s: DeckSense): DeckContext {
  if (s.moored) return 'hafen';
  if (s.foeNear) return 'gefecht';
  if (s.leaks > 0) return 'leck';
  if (s.waterL >= DECK_RULES.bucketMinL) return 'wasser';
  if (s.storm >= DECK_RULES.stormFrom) return 'sturm';
  return 'ruhig';
}

/** Tätigkeit an einer Station (null = Freiwache) */
export type StationActivity =
  | 'gunReady' | 'gunTend' | 'gunReload'
  | 'patch' | 'patrol' | 'toolWait'
  | 'chain' | 'bucketWait'
  | 'haul' | 'mend' | 'coil'
  | 'aim' | 'watch'
  | 'free';

/**
 * Was ein Matrose an seiner Station tut. `side` = Seite seiner Kanone (+1 / −1, nur F1): nachgeladen wird nur nach einem echten Schuss dieser
 * Seite (Nachladezeit > 0) und nie im Hafen.
 */
export function stationActivity(st: CrewOrder | null, s: DeckSense, side = 1): StationActivity {
  const R = DECK_RULES;
  switch (st) {
    case 'feuer': {
      if (s.moored) return 'gunReady';
      if (s.reload[side > 0 ? 0 : 1] > 0) return 'gunReload';
      return s.foeNear ? 'gunReady' : 'gunTend';
    }
    case 'schaden':
      if (s.leaks > 0) return 'patch';
      if (s.hull < R.whole && !s.locked && !s.foeNear && !s.moored) return 'patrol';
      return 'toolWait';
    case 'eimer':
      return s.waterL >= R.bucketMinL ? 'chain' : 'bucketWait';
    case 'segel':
      if (!s.moored && (Math.abs(s.sailSet - s.sailWant) > R.sailGap || s.turn > R.tackTurn || s.storm >= R.stormFrom)) return 'haul';
      if (s.sail < R.whole && !s.foeNear) return 'mend';
      return 'coil';
    case 'entern':
      return s.foeNear && !s.moored ? 'aim' : 'watch';
    default:
      return 'free';
  }
}

/** Tätigkeiten, bei denen die Figur wirklich arbeitet (Schöpfen, Laden, Hämmern, Holen) – nur mit Anlass erlaubt */
export const BUSY_ACTIVITIES: ReadonlySet<StationActivity> = new Set(['gunReload', 'patch', 'patrol', 'chain', 'haul', 'mend']);

/**
 * Seitlicher Versatz auf Treppen und in Gängen: rechts der Laufrichtung (Schiffsraum, x Backbord, z Bug). Liefert den Versatz-Vektor in `out`;
 * „rauf rechts, runter rechts“ – zwei Figuren in Gegenrichtung gehen aneinander vorbei.
 */
export function laneOffset(dx: number, dz: number, lane: number, out: { x: number; z: number }): { x: number; z: number } {
  const l = Math.hypot(dx, dz);
  if (l < 1e-6 || lane <= 0) { out.x = 0; out.z = 0; return out; }
  // rechts der Blickrichtung (atan2(dx, dz)): Rechtssystem mit y oben → (−dz, dx)
  out.x = (-dz / l) * lane; out.z = (dx / l) * lane;
  return out;
}

/** Abstand der Gassen (m): so weit weicht eine Figur auf Treppen und in Gängen nach rechts aus (Breite ±0,25 … 0,30 m) */
export const LANE = { max: 0.28, min: 0.25, clear: 0.24, blend: 0.6 } as const;
