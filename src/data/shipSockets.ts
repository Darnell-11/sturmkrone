/**
 * Feste Lecks-Sockel im Unterdeck je Schiffsklasse (4.9.8c-1). Ersetzt künftig die zufällig gesetzten Loch-Aufkleber (`Ship.addHole`,
 * höchstens 24): ein Treffer öffnet einen bestimmten Sockel, damit Loch, eindringendes Wasser (Bilge) und Mitspieler übereinstimmen –
 * das Schadenspaket überträgt nur die Bitmaske `breachMask` (Bit i = Sockel i offen, 24 Bit, siehe `net/mmoProtocol.ts`).
 * Zahl je Klasse: 6, 10, 12, 16, 20, 24, 24 (Leviathan nutzt denselben 24-Bit-Rahmen wie das Linienschiff).
 * Rein und deterministisch (kein Zufall, kein three.js): Lage aus derselben Spantform wie der Rumpf (`entities/ship/hullMath.ts`).
 * Raum: Schiffskoordinaten, x Steuerbord, y oben (0 = Wasserlinie), z nach vorn; 1 Einheit = 1 m.
 */
import { SHIP_CLASSES, type ShipClass } from './ships';
import { deckHeightOf } from '../entities/ship/bowRig';
import { hullFnsOf, hullSideX } from '../entities/ship/hullMath';

/** Sockel je Klasse in der Reihenfolge von `SHIP_CLASSES` */
export const SOCKET_COUNTS: Readonly<Record<string, number>> = {
  schaluppe: 6, brigg: 10, korvette: 12, fregatte: 16, galeone: 20, linienschiff: 24, leviathan: 24,
};

/** Bits im Schadenspaket */
export const BREACH_BITS = 24;

export type HullSide = 'steuerbord' | 'backbord';

export interface HoleSocket {
  /** Bit im `breachMask` */
  i: number;
  /** Lage auf der Außenhaut */
  x: number; y: number; z: number;
  /** Flächennormale nach außen bzw. nach innen (Einheitsvektor) */
  out: [number, number, number];
  in: [number, number, number];
  /** Bordseite */
  side: HullSide;
  /** nächster Spant (Spantabstand `FRAME_SPACING`, 0 = mittschiffs, positiv nach vorn) */
  frame: number;
  /** Reihe: 0 an der Wasserlinie (flutet), 1 in Höhe des Unterdecks */
  row: 0 | 1;
  /** 4.9.8c-3: Lage auf der Innenseite (Wegerung bzw. Bordwand innen) – dort sitzen Loch, Flickbretter und Wasserstrahl im Unterdeck */
  inner: [number, number, number];
}

/**
 * 4.9.8c-3: fester Sockel-Plan eines Gold-Master-Rumpfs (`data/shipGoldMaster.ts` `gmSocketPlan`): Mitten der Felder zwischen zwei Spanten
 * (`zs`, je Bordseite eins), zwei Reihen (`ys`, in den Gängen zwischen den Berghölzern) und die Innenkante der Wegerung (`innerX`).
 */
export interface SocketPlan {
  zs: readonly number[];
  ys: readonly [number, number];
  innerX(z: number, y: number): number;
}

export const FRAME_SPACING = 1.2;
/** Stärke der Bordwand (Rumpfschale) in m – Innenseite des Sockels = Lage + in · WALL */
export const HULL_WALL = 0.12;

/**
 * Boden des Unterdecks über der Wasserlinie: 2,25 m Kopfhöhe unter dem Hauptdeck, mindestens 0,45 m über Wasser
 * (kleine Schiffe haben statt eines Decks nur den Laderaum).
 */
export function lowerDeckFloorOf(c: Pick<ShipClass, 'L' | 'decks'>): number {
  return Math.max(0.45, deckHeightOf(c) - 2.25);
}

function round(v: number): number { return Math.round(v * 1000) / 1000; }

/**
 * Unterdeck (Zone 3) im Schiffsraum, Höhen relativ zum Hauptdeck (`ShipModel.deckY`): Boden `drop` (negativ), Deckenunterkante `ceil`,
 * begehbar zwischen `z0` und `z1` mit der halben Breite `half` (gleichmäßig über die Länge abgetastet, Bordwand und Verkleidung schon
 * abgezogen). Zugang über die offene Luke mit gerader Treppe: oben (Hauptdeck) bei `zTop`, unten (Unterdeck) bei `zBot`.
 */
export interface LowerDeck {
  drop: number;
  ceil: number;
  z0: number; z1: number;
  half: number[];
  stair: { x: number; w: number; zTop: number; zBot: number };
  /** Mastsäulen im Unterdeck (Hindernisse nur dort) */
  pillars?: { x: number; z: number; r: number }[];
  /** 4.9.8c-3: weitere feste Dinge im Unterdeck (Plankenkiste), Achsenkästen im Schiffsraum, Hindernisse nur dort */
  boxes?: { cx: number; cz: number; hx: number; hz: number }[];
}

/** Halbe Breite des Unterdecks an der Schiffsposition z (linear zwischen den Abtastwerten, 0 außerhalb) */
export function lowerHalfAt(lo: LowerDeck, z: number): number {
  if (z < lo.z0 || z > lo.z1) return 0;
  const n = lo.half.length - 1;
  const u = ((z - lo.z0) / Math.max(1e-6, lo.z1 - lo.z0)) * n;
  const i = Math.min(n - 1, Math.max(0, Math.floor(u)));
  const f = u - i;
  return lo.half[i] + (lo.half[i + 1] - lo.half[i]) * f;
}

/** Steigung der Unterdeck-Treppe: Länge = Fallhöhe · STAIR_RUN (≈ 35°) */
export const STAIR_RUN = 1.45;

/**
 * Grundriss des Unterdecks einer Klasse mit Treppe an (`sx`, `zTop` → `zTop − Lauf`) – rein, für den Prüfrumpf und künftige Zwei-Deck-Rümpfe.
 * Die Breite kommt aus der Spantform auf Bodenhöhe abzüglich Bordwand, Verkleidung (`liner`) und Läufer-Radius.
 */
export function lowerDeckLayout(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, sx: number, zTop: number, liner = 0.3): LowerDeck {
  const D = deckHeightOf(c);
  const floor = lowerDeckFloorOf(c);
  const drop = floor - D;
  const fn = hullFnsOf(c.id);
  const z0 = round(-c.L * 0.36), z1 = round(c.L * 0.3);
  const half: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const z = z0 + (i / 16) * (z1 - z0);
    // schmalste Stelle zwischen Boden und Decke (die Bordwand fällt oben ein), Bordwand und Verkleidung abgezogen
    let w = Infinity;
    for (let k = 0; k <= 6; k++) w = Math.min(w, hullSideX(c, D, fn, z, floor + (k / 6) * (D - 0.12 - floor)));
    half.push(round(Math.max(0.4, w - HULL_WALL - liner)));
  }
  const run = Math.abs(drop) * STAIR_RUN;
  return { drop: round(drop), ceil: -0.12, z0, z1, half, stair: { x: round(sx), w: 1.0, zTop: round(zTop), zBot: round(zTop - run) } };
}

/**
 * Sockel einer Klasse; immer dieselben Zahlen (Tests vergleichen bitgenau, Mitspieler rechnen dieselben Lagen). 4.9.8c-3: mit `plan`
 * (Gold-Master) liegen die Sockel in den Feldern zwischen den Spanten des Unterdecks, sonst gleichmäßig über 76 % der Länge.
 */
export function holeSockets(c: ShipClass, plan: SocketPlan | null = null): HoleSocket[] {
  const n = SOCKET_COUNTS[c.id] ?? 0;
  const D = deckHeightOf(c);
  const fn = hullFnsOf(c.id);
  const floor = lowerDeckFloorOf(c);
  const rows = plan ? plan.ys : [0.32, Math.min(D * 0.62, floor + 0.7)] as const;
  const perSide = n / 2;
  const out: HoleSocket[] = [];
  for (let k = 0; k < perSide; k++) {
    // gleichmäßig über 76 % der Länge, die Reihen versetzt (Wasserlinie / Unterdeck)
    const u = perSide === 1 ? 0 : k / (perSide - 1);
    const zRaw = plan ? plan.zs[Math.min(plan.zs.length - 1, k)] : (u * 2 - 1) * c.L * 0.38;
    const frame = Math.round(zRaw / FRAME_SPACING);
    const z = plan ? zRaw : frame * FRAME_SPACING + FRAME_SPACING * 0.5;
    const row: 0 | 1 = (k % 2) as 0 | 1;
    const y = rows[row];
    for (const s of [1, -1] as const) {
      const x = hullSideX(c, D, fn, z, y);
      // Normale der Fläche x = s · f(y, z): (s, −f_y, −f_z) mit Vorzeichen so, dass sie nach außen zeigt
      const e = 0.02;
      const fy = (hullSideX(c, D, fn, z, y + e) - hullSideX(c, D, fn, z, y - e)) / (2 * e);
      const fz = (hullSideX(c, D, fn, z + e, y) - hullSideX(c, D, fn, z - e, y)) / (2 * e);
      const nx = s, ny = -fy, nz = -fz;
      const len = Math.hypot(nx, ny, nz) || 1;
      const o: [number, number, number] = [round(nx / len), round(ny / len), round(nz / len)];
      // Innenseite: Wegerung des Gold-Master-Unterdecks bzw. die Bordwand innen (Stärke `HULL_WALL` entlang der Normalen)
      const ix = plan ? s * plan.innerX(z, y) : s * x - o[0] * HULL_WALL;
      const inner: [number, number, number] = plan ? [round(ix), round(y), round(z)] : [round(ix), round(y - o[1] * HULL_WALL), round(z - o[2] * HULL_WALL)];
      out.push({
        i: out.length, x: round(s * x), y: round(y), z: round(z), out: o, in: [-o[0], -o[1], -o[2]] as [number, number, number],
        side: s > 0 ? 'steuerbord' : 'backbord', frame, row, inner,
      });
    }
  }
  return out;
}

/** Alle Klassen auf einmal (Prüfungen, Werkzeuge) */
export function allHoleSockets(): Record<string, HoleSocket[]> {
  const o: Record<string, HoleSocket[]> = {};
  for (const c of SHIP_CLASSES) o[c.id] = holeSockets(c);
  return o;
}

/** Zahl der offenen Lecks in einer Maske */
export function breachCount(mask: number): number {
  let m = mask >>> 0, n = 0;
  while (m) { n += m & 1; m >>>= 1; }
  return n;
}
