// 4.9.8c-1: Rumpf-Grundriss und Spantform als reine Rechnung (kein three.js). Vorher lagen die Formeln in `shipBuilder.ts` (Breite je Länge)
// und `shipHull2.ts` (Spantform, Berghölzer); Lecks-Sockel (`data/shipSockets.ts`), Tiefgang-Vertrag (`data/berthPlan.ts`), die trockene
// Rumpfmaske im Ozean (`world/dryHull.ts`) und der Rumpfbau rechnen jetzt mit derselben Quelle. Schiffskoordinaten: x Steuerbord,
// y oben (0 = Wasserlinie, Deck bei D + Deckssprung), z nach vorn (Bug +L/2).
import { clamp01, smoothstep } from '../../core/mathUtil';
import { rakeAt, sheerAt } from './bowRig';

export interface HullFns {
  widthAt(t: number): number;
  sheerAt(t: number, L: number): number;
  rakeAt(t: number, L: number): number;
}

/** Grundrissform je Klasse (Bugschärfe, Völligkeit, Heckbreite) */
export const HULL_VARIANTS: Record<string, { e: number; p: number; s: number }> = {
  schaluppe: { e: 2.1, p: 0.62, s: 0.8 }, brigg: { e: 2.3, p: 0.6, s: 0.78 }, korvette: { e: 2.7, p: 0.58, s: 0.76 }, fregatte: { e: 2.9, p: 0.55, s: 0.74 },
  galeone: { e: 2.0, p: 0.7, s: 0.84 }, linienschiff: { e: 2.4, p: 0.65, s: 0.8 }, leviathan: { e: 2.2, p: 0.72, s: 0.86 },
};
export const HULL_DEFAULT = { e: 2.3, p: 0.6, s: 0.78 };

/** Grundriss einer Klasse, bei bauchigen Mächten (`fullness`, Galeonen der Handelsmacht) voller: vorher in `shipBuilder.ts` (gleiche Zahlen) */
export function hullVariantFor(id: string, full = false): { e: number; p: number; s: number } {
  const hv0 = HULL_VARIANTS[id] ?? HULL_DEFAULT;
  return full ? { e: hv0.e * 0.86, p: Math.min(0.9, hv0.p * 1.16), s: Math.min(0.95, hv0.s + 0.07) } : hv0;
}

/** Breite des Rumpfs entlang der Länge (Anteil der halben Breite): t −1 Heck … +1 Bug, fein zulaufender Bug, breiter Heckspiegel */
export function widthWith(hullVar: { e: number; p: number; s: number }, t: number): number {
  // Durchgehend geschwungen wie ein echter Rumpf (vorher über 2/3 der Länge kastenförmig): größte Breite etwas hinter der Mitte
  if (t >= 0) return Math.pow(Math.max(0, 1 - Math.pow(t, hullVar.e)), hullVar.p);
  const u = -t;
  return hullVar.s + (1 - hullVar.s) * Math.pow(Math.max(0, 1 - Math.pow(u, 3)), 0.5);
}

/** Grundriss einer Klasse (ohne Machts-Völligkeit: die gilt nur für die Optik der Galeonen einer Macht) */
export function hullFnsOf(id: string): HullFns {
  const hv = HULL_VARIANTS[id] ?? HULL_DEFAULT;
  return { widthAt: (t: number) => widthWith(hv, t), sheerAt, rakeAt };
}

/** Wales: Bereich in Anteilen der Deckshöhe und Ausladung (Anteil der halben Breite) */
export const WALES = [
  { a: 0.215, b: 0.265, off: 0.013 },   // Kettenbergholz
  { a: 0.5, b: 0.585, off: 0.024 },     // Hauptbergholz
  { a: 0.8, b: 0.855, off: 0.02 },      // oberes Bergholz
  { a: 0.965, b: 1.0, off: 0.03 },      // Schandeckel
];

/**
 * 4.9.8c-9: Spantform über Wasser (Anteil der Spantbreite bei f = Höhe über der Wasserlinie / D). Der Rumpf baucht über der Wasserlinie aus
 * (größte Breite `peak` bei `peakF`) und zieht zur Deckskante ein (Tumblehome, oben unverändert `top` = 0,905: Schandeckel, Pforten, Laufgrenze
 * und Reling bleiben, wo sie waren). Vorher stand die Bordwand bis 0,35 · D senkrecht (0,98 → 1,0): kastenförmig. Eine Quelle für
 * `hullSideX`, die Trocken-Maske (`dryHull.ts`, auch als GLSL) und Blender (`gmlib.py` `Layout.base`, gleiche Zahlen).
 */
export const HULL_SECTION = { peakF: 0.3, peak: 1.03, wl: 0.98, top: 0.905, exp: 1.35 } as const;
export function hullBase(f: number): number {
  const S = HULL_SECTION;
  return f < S.peakF ? S.peak - (S.peak - S.wl) * Math.pow((S.peakF - f) / S.peakF, 2) : S.peak - (S.peak - S.top) * Math.pow(Math.min(1, (f - S.peakF) / (1 - S.peakF)), S.exp);
}

/** Halbbreite des Rumpfs (Steuerbord, positiv) in Höhe y an der Schiffsposition z: dieselbe Spantform wie `hullGeometry2` */
export function hullSideX(c: { L: number; W: number }, D: number, fn: HullFns, z: number, y: number, wales = true): number {
  const t = Math.max(-1, Math.min(1, z / (c.L / 2)));
  const w = Math.max(0.04, fn.widthAt(t)) * c.W / 2;
  const rise = fn.sheerAt(t, c.L);
  const f = clamp01((y - (y > 0.5 ? rise : 0)) / D);
  const base = hullBase(f);
  let off = 0;
  if (wales) for (const wl of WALES) if (f >= wl.a && f <= wl.b) off = wl.off;
  const tuck = t < 0 ? 0.035 * smoothstep(0, -0.95, t) : 0;
  const flare = t > 0 ? 0.11 * smoothstep(0.15, 0.95, t) : 0;
  return (base + off) * (1 - tuck * f * f + flare * f) * w;
}

/**
 * Unterwasser-Profil des Blender-Rumpfs (Gold-Master; x-Anteil der Spantbreite, y-Anteil des Tiefgangs D / (1,4 + Decks · 0,75); wie
 * `UW_PROFILE` in tools/blender/gmship_hull.py). Linear zwischen den Stützpunkten liegt es innen (Blender rundet nach außen).
 */
export const GM_UW_PROFILE: readonly (readonly [number, number])[] = [[0, -1.05], [0.12, -1.03], [0.3, -0.96], [0.5, -0.82], [0.7, -0.6], [0.86, -0.33], [0.95, -0.1], [1.0, 0]];

/** Breiten-Anteil des Gold-Master-Unterwasserschiffs bei f = y / Tiefgang (≤ 0; unter dem Kiel 0) */
export function gmUwK(f: number): number {
  const P = GM_UW_PROFILE;
  if (f >= 0) return 1;
  for (let i = 0; i + 1 < P.length; i++) {
    const [x0, f0] = P[i], [x1, f1] = P[i + 1];
    if (f >= f0 && f <= f1) return x0 + ((f - f0) / (f1 - f0)) * (x1 - x0);
  }
  return 0;
}

/**
 * 4.9.8c-5: Profilhöhe des Blender-Rumpfs in Höhe ly (Umkehrung von `hull_place` in tools/blender/gmship_hull.py: unter 0,5 m Profilhöhe hebt der
 * Rumpfbau um rise · max(0, (py + 1,05) / (D + 1,05)) an, darüber um den ganzen Deckssprung)
 */
export function gmProfileY(ly: number, rise: number, D: number): number {
  if (ly <= -1.05) return ly;
  const py = (ly - (rise * 1.05) / (D + 1.05)) / (1 + rise / (D + 1.05));
  return py > 0.5 ? ly - rise : py;
}

/** Tiefgang einer Klasse in Metern (Kiel unter der Wasserlinie; `hullGeometry2`: draft = D / (1,4 + Decks · 0,75) = 1,05 · hk, Kielprofil −1,05) */
export function keelDraftOf(c: { L: number; decks: number }): number {
  const hk = Math.pow(Math.max(1, c.L / 24), 0.6);
  return 1.05 * hk;
}
