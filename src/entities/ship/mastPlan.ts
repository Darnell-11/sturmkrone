// 4.9.8c-7: Bauplan der dreistufigen Masten (Untermast, Marsstenge, Bramstenge samt Royal-Pfahl), der Rahen und der Stage – reine Rechnung
// ohne three.js. Blender baut daraus die Rundhölzer (tools/blender/gmship_rig.py über `goldMasterLayout(c).rig`), das Spiel hängt Segel und
// Tauwerk an dieselben Zahlen, die Prüfungen rechnen sie nach.
//
// Koordinaten: „Fall-Raum“ eines Masts = Schiffsraum vor der Drehung um (0, D, z) um −rake (der Mast steht darin senkrecht bei z, +z vorn).
// Höhen als Anteil der Masthöhe h über dem Deck D:
//   Untermast bis zum Eselshaupt 0,58 · Mars (Plattform) 0,535 · Marsstenge 0,525 – 0,80 (Saling 0,765) · Bramstenge 0,755 – 1,03 (ohne
//   Royals, Flaggenknopf oben) bzw. mit Royal-Pfahl bis 1,2
//   Rahen: Fock-/Groß-Rah 0,5 (am Untermast), Marsrah 0,74 (Marsstenge), Bramrah 0,98 (Bramstenge), Royal-Rah 1,156 (nur Segel-Stufe 4 – 5)
// Die Stengen stehen VOR dem Mast davor (Doppelung, wie im Original), die Rahen hängen vor ihrer Stenge, die Segel unter ihrer Rah.

import { mastHeightOf } from './bowRig';
import { SAIL_HANG } from './rigClearance';

export interface SparSpec { z: number; y0: number; y1: number; r0: number; r1: number }
export interface YardSpec {
  /** 0 Unterrah, 1 Marsrah, 2 Bramrah, 3 Royal-Rah */
  k: number;
  /** Achse (Fall-Raum), Länge, Radius in der Mitte */
  y: number; z: number; w: number; r: number;
  /** Royal: nur mit Bramsegeln (Segel-Stufe 4 – 5) */
  royal: boolean;
}
export interface MastSpec {
  i: number; z: number; h: number; rake: number; D: number; footY: number;
  /** Untermast: Radius an Deck und am Topp, Oberkante des Topps */
  rDeck: number; rHead: number; capY: number;
  /** Mars: Unterkante, halbe Breite (x) und halbe Länge (z, vorn gerundet), Mitte z */
  topY: number; topHx: number; topHz: number; topZ: number;
  tm: SparSpec;
  /** Saling (Querbäume der Marsstenge): Höhe, halbe Breite */
  ctY: number; ctHx: number;
  tg: SparSpec;
  /** Flaggenknopf (Truck) oben auf dem Royal-Pfahl (mit Royals) bzw. auf der kurzen Bramstenge (ohne) */
  truckY: number; truckLowY: number;
  yards: YardSpec[];
  /** Drehpunkt des Mastbruchs (Fall-Raum) – knapp über dem Eselshaupt */
  pivotY: number;
  /** Püttings-Jungfern am Mars-Rand (Steuerbord, Fall-Raum; Backbord gespiegelt): Fuß der Stengewanten */
  futtock: { x: number; y: number; z: number }[];
  /** Salings-Nocken (Steuerbord, Fall-Raum): Fuß der Bramwanten */
  ctTip: { x: number; y: number; z: number };
  /** Hänger der Unterwanten unter dem Mars (Steuerbord, Fall-Raum, Mitte; je Want um den Rüsten-Versatz × 0,15 verschoben) */
  hounds: { x: number; y: number; z: number };
}

export const MAST_PLAN = {
  capK: 0.58, topK: 0.535, tmK0: 0.525, tmK1: 0.8, ctK: 0.765, tgK0: 0.755, tgK1: 1.2, tgLow: 1.03, pivotK: 0.64,
  yardK: [0.5, 0.74, 0.98, 1.156] as const,
  /** Radius des Untermasts an Deck (m): a · h + b, Grenzen */
  rA: 0.0115, rB: 0.02, rMin: 0.15, rMax: 0.48,
  /** Verjüngung: Topp / Deck, Marsstenge Fuß / Deck und Kopf / Fuß, Bramstenge Fuß / Marsstengen-Kopf, Kopf / Fuß */
  head: 0.8, tm0: 0.62, tm1: 0.68, tg0: 0.78, tg1: 0.45,
  /** Mars: halbe Breite je Schiffsbreite, Länge / Breite; Saling / Mars */
  topW: 0.15, topL: 0.62, ct: 0.55,
  /** Rah-Radius je Rah-Länge (Grenzen) */
  yardR: 0.0105, yardRMin: 0.05, yardRMax: 0.22,
} as const;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Länge der Rah k (k = 3: Royal) – dieselben Breiten wie `yardPlan` (0,5 · W für die Royal-Rah) */
export function yardWidth(W: number, k: number): number { return k >= 3 ? W * 0.5 : W * (1.15 - k * 0.22); }

/** Radius einer Spiere zwischen y0 und y1 an der Höhe y */
export function sparR(s: SparSpec, y: number): number {
  const t = clamp((y - s.y0) / Math.max(1e-6, s.y1 - s.y0), 0, 1);
  return s.r0 + (s.r1 - s.r0) * t;
}

/** Bauplan eines Masts (Fall-Raum). `rake` und `footY` aus dem Gold-Master-Bauplan (sonst 0 / D) */
export function mastSpec(c: { L: number; W: number; mh: number; masts: readonly number[] }, D: number, mi: number, rake = 0, footY = D): MastSpec {
  const P = MAST_PLAN, z = c.masts[mi] * c.L, h = mastHeightOf(c, mi);
  const rDeck = clamp(P.rA * h + P.rB, P.rMin, P.rMax), rHead = rDeck * P.head;
  const Y = (k: number) => D + h * k;
  const tm0 = rDeck * P.tm0, tm1 = tm0 * P.tm1;
  const tm: SparSpec = { z: z + rHead + tm0 + 0.02, y0: Y(P.tmK0), y1: Y(P.tmK1), r0: tm0, r1: tm1 };
  const tg0 = tm1 * P.tg0, tg1 = tg0 * P.tg1;
  const tg: SparSpec = { z: tm.z + tm1 + tg0 + 0.01, y0: Y(P.tgK0), y1: Y(P.tgK1), r0: tg0, r1: tg1 };
  const lowerR = (y: number) => rDeck + (rHead - rDeck) * clamp((y - D) / Math.max(1e-6, Y(P.capK) - D), 0, 1);
  const yards: YardSpec[] = P.yardK.map((k, i) => {
    const w = yardWidth(c.W, i), r = clamp(P.yardR * w, P.yardRMin, P.yardRMax), y = Y(k);
    const zAx = i === 0 ? z + lowerR(y) : i === 1 ? tm.z + sparR(tm, y) : tg.z + sparR(tg, y);
    return { k: i, y, z: zAx + r + 0.03, w, r, royal: i === 3 };
  });
  const topHx = Math.max(0.8, P.topW * c.W), topHz = topHx * P.topL;
  const nF = h > 26 ? 4 : 3, fk = clamp(h / 23, 0.7, 1.5);
  const futtock = Array.from({ length: nF }, (_, k) => ({ x: topHx - 0.08, y: Y(P.topK) + 0.12, z: z + (k - (nF - 1) / 2) * 0.36 * fk }));
  return {
    i: mi, z, h, rake, D, footY, rDeck, rHead, capY: Y(P.capK),
    topY: Y(P.topK), topHx, topHz, topZ: z + topHz * 0.28,
    tm, ctY: Y(P.ctK), ctHx: topHx * P.ct, tg, truckY: tg.y1 + 0.1 + 0.02 * h, truckLowY: Y(P.tgLow) + 0.1 + 0.02 * h,
    yards, pivotY: Y(P.pivotK), futtock,
    ctTip: { x: topHx * P.ct * 0.92, y: Y(P.ctK) + 0.06, z: tm.z },
    hounds: { x: rHead + 0.14, y: Y(P.topK) - 0.18, z },
  };
}

/** Punkt (y, z) aus dem Fall-Raum eines Masts in den Schiffsraum (Drehung um −rake um (0, D, zMast)) */
export function mastPoint(m: Pick<MastSpec, 'D' | 'z' | 'rake'>, y: number, z: number): [number, number] {
  const c = Math.cos(m.rake), s = Math.sin(m.rake), dy = y - m.D, dz = z - m.z;
  return [m.D + dy * c + dz * s, m.z - dy * s + dz * c];
}

/** Fußpunkt eines Unterstags am Mast davor (Anteil zwischen Deck und Mars): flach genug, dass es vor dem gebauschten Untersegel bleibt */
export const STAY_FOOT = 0.45;

/**
 * 4.9.8c-8: Taudurchmesser in Metern je Art (kleinstes Schiff … Leviathan): laufendes Gut 1,8 – 3,0 cm, Wanten/Pardunen 3,0 – 4,2 cm,
 * schwere Stage 4,8 – 6,5 cm (vorher bis 18 cm: „Ofenrohre“)
 */
export const ROPE_DIA = { run: [0.018, 0.03], shroud: [0.03, 0.042], stay: [0.048, 0.065] } as const;
/** Halbmesser eines Taus der Art `kind` bei Schiffsmaßstab `sc` (= L / 15) */
export function ropeRadius(kind: keyof typeof ROPE_DIA, sc: number): number {
  const k = Math.min(1, Math.max(0, (sc - 0.8) / 3.2)), [a, b] = ROPE_DIA[kind];
  return (a + (b - a) * k) / 2;
}

/** Stage (Schiffsraum, x = 0): von einem Mast nach vorn hinunter */
export interface StaySpec { id: string; a: [number, number]; b: [number, number]; r: number }

/**
 * Stage aller Masten: jeder Mast hält sich nach vorn am nächsten (Großstag vom Groß-Eselshaupt zum Fuß des Fockmasts, Großmarsstag vom
 * Saling zum Fock-Mars, Bramstag zum Fock-Saling); der Fockmast hält sich am Bugspriet (Vorstag, Vormarsstag zum Eselshaupt, Vorbramstag zur
 * Klüverbaum-Nock). Bugpunkte aus `bowRig` (Schiffsraum). Rückgabe y/z-Paare.
 */
export function stayPlan(masts: readonly MastSpec[], bow: { stayB: [number, number]; cap: [number, number]; jibTip: [number, number] } | null, sc: number): StaySpec[] {
  const out: StaySpec[] = [];
  // 4.9.8c-8: echte Taudicken (Halbmesser = Durchmesser / 2): Unter- und Vorstag schweres Stag, Marsstag Want-Stärke, Bramstag laufendes Gut
  const heavy = ropeRadius('stay', sc), rr = ropeRadius('shroud', sc), light = ropeRadius('run', sc);
  for (let i = 0; i < masts.length; i++) {
    const m = masts[i];
    // Stag-Kragen: Unterstage treten unter dem Mars nach vorn aus (über den Mars hinweg schnitten sie seine Vorderkante)
    const head = mastPoint(m, m.topY - 0.12, m.z + m.rHead + 0.02);
    const tmHead = mastPoint(m, m.ctY + 0.12, m.tm.z + m.tm.r1);
    const tgHead = mastPoint(m, m.yards[2].y + 0.55, m.tg.z + m.tg.r0 * 0.8);
    if (i === 0) {
      if (!bow) continue;
      out.push({ id: `stag${i}_vor`, a: head, b: bow.stayB, r: heavy });
      out.push({ id: `stag${i}_mars`, a: tmHead, b: bow.cap, r: rr });
      out.push({ id: `stag${i}_bram`, a: tgHead, b: bow.jibTip, r: light });
      continue;
    }
    const f = masts[i - 1];
    // Großstag zum Mast davor knapp über Deck (über der Nagelbank), Marsstag zum Mars, Bramstag zur Saling
    out.push({ id: `stag${i}_unter`, a: head, b: mastPoint(f, f.D + STAY_FOOT * (f.topY - f.D), f.z - f.rDeck - 0.04), r: heavy });
    out.push({ id: `stag${i}_mars`, a: tmHead, b: mastPoint(f, f.topY + 0.14, f.topZ - f.topHz - 0.06), r: rr });
    out.push({ id: `stag${i}_bram`, a: tgHead, b: mastPoint(f, f.ctY - 0.1, f.tm.z - f.tm.r1 - 0.03), r: light });
  }
  return out;
}

/** Royal-Segel (Segel-Stufe 4 – 5): unter der Royal-Rah bis knapp über die Bramrah (Fall-Raum) */
export function royalSail(m: MastSpec, W: number): { sailY: number; sh: number; sw: number } {
  const top = m.yards[3].y - SAIL_HANG, foot = m.yards[2].y + m.yards[2].r + 0.12, sh = Math.max(0.5, top - foot);
  return { sailY: (top + foot) / 2, sh, sw: yardWidth(W, 3) * 0.95 };
}

/** Takelage-Linie im Schiffsraum */
export interface RigLine { a: [number, number, number]; b: [number, number, number] }

/**
 * Wanten eines Masts (Schiffsraum): Unterwanten von den oberen Jungfern der Rüsten (`deadeyes`, `chanX`, `chanY` aus dem Gold-Master) zu den
 * Hängern unter dem Mars, Stengewanten von den Püttings-Jungfern am Mars-Rand zur Saling, Bramwanten von den Salings-Nocken zur Bramstenge;
 * Webeleinen (`rat` Meter Abstand, 0 = keine) quer über die Unter- und Stengewanten jeder Seite.
 */
export function shroudPlan(m: MastSpec, gm: { deadeyes: readonly number[]; chanX: number; chanY: number }, rat: number): { shrouds: RigLine[]; ratlines: RigLine[] } {
  const shrouds: RigLine[] = [], ratlines: RigLine[] = [];
  const P3 = (x: number, y: number, z: number): [number, number, number] => { const [yy, zz] = mastPoint(m, y, z); return [x, yy, zz]; };
  for (const s of [-1, 1]) {
    const low: RigLine[] = gm.deadeyes.map((zd) => ({ a: [s * gm.chanX, gm.chanY + 1.09, zd], b: P3(s * m.hounds.x, m.hounds.y, m.hounds.z + clamp((zd - m.z) * 0.15, -0.45, 0.45)) }));
    shrouds.push(...low);
    const top: RigLine[] = m.futtock.map((f) => ({ a: P3(s * f.x, f.y, f.z), b: P3(s * (m.tm.r1 + 0.06), m.ctY - 0.06, m.tm.z + (f.z - m.z) * 0.12) }));
    shrouds.push(...top);
    for (const dz of [-0.25, 0.25]) shrouds.push({ a: P3(s * m.ctTip.x, m.ctTip.y, m.ctTip.z + dz), b: P3(s * (m.tg.r0 + 0.04), m.yards[2].y + 0.3, m.tg.z) });
    if (rat > 0) for (const set of [low, top]) {
      if (set.length < 2) continue;
      const f = set[0], l = set[set.length - 1], span = Math.max(f.b[1] - f.a[1], 0.5);
      for (let y = rat * 0.8; y < span - 0.35; y += rat) {
        const t = y / span, at = (q: RigLine): [number, number, number] => [q.a[0] + (q.b[0] - q.a[0]) * t, q.a[1] + (q.b[1] - q.a[1]) * t, q.a[2] + (q.b[2] - q.a[2]) * t];
        ratlines.push({ a: at(f), b: at(l) });
      }
    }
  }
  return { shrouds, ratlines };
}
