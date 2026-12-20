// 4.9.8c-1: Trockener Rumpf im Ozean. Bis zu `MAX_DRY` Rümpfe schneiden das Wasser aus ihrem Inneren heraus: der Ozean-Shader rechnet jeden
// Bildpunkt mit der inversen Rumpfmatrix in den Schiffsraum und verwirft ihn, wenn er INNERHALB der Bordwand liegt (Spantform aus
// `hullMath.ts`, um Wanddicke und Rand eingezogen). Außen bleibt jede Welle sichtbar (0 Lücken am Rumpf), drinnen liegt kein Wasser
// (0 Ozean-Bildpunkte im trockenen Unterdeck). Kein three.js: Matrizen kommen als Zahlenfelder, der CPU-Zwilling `dryInside` rechnet exakt
// wie der Shader (Tests).
import { GM_UW_PROFILE, gmProfileY, gmUwK, HULL_SECTION, hullBase, hullVariantFor, WALES } from '../entities/ship/hullMath';
import { SHEER } from '../entities/ship/bowRig';
export { gmProfileY };
import { HULL_WALL } from '../data/shipSockets';

/** Rümpfe mit Trocken-Maske gleichzeitig (Schleifenlänge im Shader: fester Programmtext) */
export const MAX_DRY = 4;
/** Einzug zur Innenhaut: Wanddicke plus Sicherheitsrand (m) – die Maske endet immer hinter der Außenhaut */
export const DRY_INSET = HULL_WALL + 0.06;
/** Bug: die letzten Anteile vor dem Steven bleiben frei (der Rumpf läuft dort zwischen wenigen Spanten spitz zu) */
export const DRY_BOW_T = 0.92;
/** Unter Wasser nur im Mittelteil (Bug hebt den Kiel an, Heck weicht zurück): Anteile der halben Länge */
export const DRY_UNDER_T = { stern: -0.75, bow: 0.85 } as const;
/** Heckspiegel: Abstand der Maske zum Spiegel (m) = Einzug + Anteil der Länge – der Spiegel ist als Fächer schräg trianguliert und liegt
 *  zwischen seinen Ecken bis zu 0,25 % der Länge weiter vorn als die Spanten-Rechnung */
export const DRY_STERN = { inset: DRY_INSET, perL: 0.006 } as const;
/** Gegenhölzer am Heck (`hullGeometry2`): ab diesem Anteil weicht der Spiegel unten nach vorn zurück, Tiefe L · 0,04 */
export const DRY_COUNTER = { from: -0.78, span: 0.22, depth: 0.04 } as const;

/** Deck-Oberfläche unter D (m): das Hauptdeck liegt flach (`shipBuilder`: `deck.position.y = D − 0,05`), ohne Deckssprung */
export const DRY_DECK = 0.05;
/** Raster der offenen Deckslänge (Anteile der halben Länge, ganzzahlig im Shader-Feld: 1 + qa · 2048 + qb, qa/qb ∈ 0 … 2000) */
export const DRY_WAIST_Q = 1000;

/**
 * Maße eines Rumpfs für die Maske: halbe Länge/Breite, Deckshöhe, Tiefgang-Einheit (Kiel bei −1,05), Grundriss (Bugschärfe, Völligkeit, Heck);
 * `oa`/`ob` = offenes Hauptdeck zwischen den Kastellen (Anteile der halben Länge, gerastert; `wz0`/`wz1` die Längen in m, für den Vergleich).
 */
export interface DryHullSpec {
  hl: number; hw: number; D: number; hk: number; e: number; p: number; s: number; full: boolean; oa: number; ob: number; wz0: number; wz1: number;
  /**
   * 4.9.8c-5: Blender-Rumpf (Gold-Master, `tools/blender/gmship_hull.py`). Unter Wasser folgt die Maske dann dessen Profil (`GM_UW_PROFILE`, die
   * Profilhöhe exakt aus der Anhebung `hull_place`: rise · (py + 1,05) / (D + 1,05)) statt der vorsichtigen Bilge-Näherung des alten Netzes – die
   * war bei kleinen Rümpfen (Schaluppe: Tiefgang 1 m) knapp unter der Wasserlinie 0,5 m schmaler als die Wegerung, im Orkan stand dort Meer im
   * Unterdeck. Über Wasser bleibt es bei der Spantform ohne Berghölzer (die Wegerung folgt ihnen seit 4.9.8c-5 nicht mehr, `gmCeilingX`).
   */
  gm?: boolean;
}

/**
 * Maske einer Klasse (gleiche Zahlen wie der Rumpfbau: `deckHeightOf`, `hullGeometry2`, bauchige Mächte über `full`). `waist` = offenes Hauptdeck
 * (Vorderkante Achterkastell `quarter.z1` bis Vorderkastell `fore.z0`); dort endet die Maske an der Deck-Oberfläche – überkommendes Wasser auf dem
 * offenen Deck bleibt sichtbar. Unter den Kastellen (Kajüte, Back) reicht sie wie bisher bis zum Schandeckel. Ohne Angabe: ganze Länge offen.
 */
export function dryHullSpec(c: { id: string; L: number; W: number; decks: number }, D: number, full = false, waist?: { z0: number; z1: number }, gm = false): DryHullSpec {
  const hv = hullVariantFor(c.id, full), hl = c.L / 2;
  const wz0 = waist ? waist.z0 : -hl, wz1 = waist ? waist.z1 : hl;
  // nach außen gerundet: die offene Strecke ist eher ein paar Zentimeter länger (unter der Kastellwand unsichtbar)
  const qa = Math.max(0, Math.min(2 * DRY_WAIST_Q, Math.floor((wz0 / hl + 1) * DRY_WAIST_Q)));
  const qb = Math.max(qa, Math.min(2 * DRY_WAIST_Q, Math.ceil((wz1 / hl + 1) * DRY_WAIST_Q)));
  return { hl, hw: c.W / 2, D, hk: D / (1.4 + c.decks * 0.75), e: hv.e, p: hv.p, s: hv.s, full, oa: qa / DRY_WAIST_Q - 1, ob: qb / DRY_WAIST_Q - 1, wz0, wz1, gm };
}

/** Oberkante der Maske am Längenanteil `tz` (= lz / hl): offenes Deck = Deck-Oberfläche, sonst Schandeckel (D + Deckssprung) */
/**
 * 4.9.8c-5: Blender-Rumpf: das Deck ist flach, die Bordwand steht unter den Kastellen senkrecht bis zum Kastelldeck. Die Maske reicht dort bis so
 * viele Meter über das Hauptdeck (knapp unter das niedrigste Achter- bzw. Vorkastell der Flotte: 2,69 / 1,22 m) – vorher endete sie am Schandeckel
 * (0,2 – 0,5 m), und hohe Orkan-Kämme standen neben der Kajüte zwischen Kajütenwand und Bordwand.
 */
export const DRY_CASTLE = { aft: 2.6, fore: 1.2 } as const;
/**
 * 4.9.8c-5: Blender-Rumpf unter den Kastellen über dem Hauptdeck: die Kajütenwand liegt dort nur 0 – 3 cm innerhalb der glatten Spantform (im
 * Heck von Linienschiff und Leviathan sogar bis 7 cm außerhalb – dort steht die senkrechte Kastellwand am Schandeckel), der Einzug `DRY_INSET`
 * (19 cm) ließ zwischen Maske und Kajütenwand einen Streifen offen: bei 24° Krängung im Orkan stand dort Meer auf dem Kajütenboden.
 * `rim`/`rimFrom` = Schandeckel (oberstes Bergholz aus `WALES`: Aufdopplung und Beginn als Anteil von D), `tum` = stärkster Einzug der
 * Kastellwand je Meter Höhe (`gmTumble` ≤ 0,03), `edge` = Abstand der Maske zur Außenhaut (unter dem Schandeckel glatte Spantform, im
 * Schandeckel-Band mit Aufdopplung, darüber die Kastellwand; der Blender-Rumpf liegt im Bereich der Maske höchstens 0,45 cm innerhalb der Kurve).
 */
export const DRY_CASTLE_SIDE = { rim: WALES[WALES.length - 1].off, rimFrom: WALES[WALES.length - 1].a, tum: 0.03, edge: 0.015 } as const;

export function dryTopAt(s: DryHullSpec, tz: number, rise: number): number {
  if (tz > s.oa && tz < s.ob) return s.D - DRY_DECK;
  return s.D + (s.gm ? Math.max(rise, tz <= s.oa ? DRY_CASTLE.aft : DRY_CASTLE.fore) : rise);
}

/** Feldwert der offenen Strecke im Shader (`uDryS.w`; 0 = Rumpf aus) */
export function dryWaistCode(s: DryHullSpec): number {
  return 1 + Math.round((s.oa + 1) * DRY_WAIST_Q) * 2048 + Math.round((s.ob + 1) * DRY_WAIST_Q);
}

/** Grundriss-Breite (Anteil der halben Breite) wie `widthWith` */
function widthOf(s: DryHullSpec, t: number): number {
  if (t >= 0) return Math.pow(Math.max(0, 1 - Math.pow(t, s.e)), s.p);
  const u = -t;
  return s.s + (1 - s.s) * Math.pow(Math.max(0, 1 - u * u * u), 0.5);
}

/** Spantform über Wasser (`hullSideX` ohne Berghölzer) und Heckeinzug */
const baseOf = hullBase;
/**
 * 4.9.8c-5: Blender-Rumpf unter Wasser: die Maske liest das Profil so viele Meter tiefer (= Rand um so viel angehoben). Zusammen mit dem seitlichen
 * Einzug `DRY_INSET` bleibt sie so auch am fast waagrechten Boden mindestens 3 cm innerhalb der Haut und reicht in den Ecken über dem flachen
 * Boden trotzdem hinter die Wegerung (die liegt dort nur 7,5 cm senkrecht über der Haut, Brigg am achteren Schott).
 */
export const DRY_UW_LIFT = 0.03;
function tuckOf(t: number): number { return t < 0 ? 0.035 * s01(-t / 0.95) : 0; }
/** Ausstellung am Bug (Flare): die Bordwand steht oben nach außen */
function flareOf(t: number): number { return t > 0 ? 0.11 * s01((t - 0.15) / 0.8) : 0; }
/** Abstand der Profilzeilen im unteren Teil (Anteil von D): so weit kann die Bordwand zwischen zwei Zeilen tiefer liegen */
export const DRY_ROW = 0.12;

/** Spantzahl des Rumpfnetzes (`hullGeometry2`: round(30 + L · 0,35)) */
export function drySections(s: DryHullSpec): number { return Math.round(30 + 2 * s.hl * 0.35); }

/** Breite wie das Netz sie zeichnet: zwischen zwei Spanten gerade (die Kurve dazwischen ragt am Heck bis 5 cm nach außen) */
function chordWidth(s: DryHullSpec, t: number): number {
  const n = drySections(s), ti = (t + 1) * 0.5 * n, i0 = Math.floor(ti), fr = ti - i0;
  const a = Math.max(0.04, widthOf(s, (i0 / n) * 2 - 1)), b = Math.max(0.04, widthOf(s, ((i0 + 1) / n) * 2 - 1));
  return a + (b - a) * fr;
}

const s01 = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** Deckssprung wie `sheerAt` (L = 2 · hl) */
function riseOf(s: DryHullSpec, t: number): number {
  const k = Math.min(SHEER.cap, (2 * s.hl) / 15) * SHEER.k;
  return (t > 0 ? Math.pow(t, SHEER.bowExp) * SHEER.bow : t * t * SHEER.stern) * k;
}

/**
 * Spant-Anteil t (−1 Heckspiegel … +1 Steven) des Rumpfquerschnitts an der Länge lz in Höhe ly: am Heck liegen die Spanten unten um die
 * Gegenhölzer nach vorn versetzt (drei Festpunkt-Schritte, Kontraktion ≤ 0,36). Die Höhe zählt ohne Deckssprung (tiefer = mehr Versatz):
 * so liegt der geschätzte Spant nie vor dem echten.
 */
export function dryRingT(s: DryHullSpec, lz: number, ly: number): number {
  let t = lz / s.hl;
  if (t >= DRY_COUNTER.from) return t;
  const hK = Math.max(0, Math.min(1, (ly - riseOf(s, Math.max(-1, t)) + s.hk) / (s.D + s.hk)));
  const amp = 2 * s.hl * DRY_COUNTER.depth * Math.pow(1 - hK, 1.5);
  for (let i = 0; i < 3; i++) t = (lz - s01((DRY_COUNTER.from - t) / DRY_COUNTER.span) * amp) / s.hl;
  return t;
}

/**
 * Innere Halbbreite (m) in Höhe ly (Wasserlinie 0) am Spant t – dieselbe Spantform wie `hullSideX` (Deckssprung, Heckeinzug,
 * Bug-Ausstellung), ohne Berghölzer (die ragen nur nach außen). Unter Wasser: Bodenprofil (Bilge) unter dem echten Profil (Kiel −1,05 · hk). Über dem
 * Schandeckel (D + Deckssprung) und ≤ 0: kein Innenraum.
 */
export function dryHalfAt(s: DryHullSpec, t: number, ly: number, tz = t): number {
  const w = chordWidth(s, t) * s.hw;
  const rise = riseOf(s, t);
  if (ly > dryTopAt(s, tz, rise)) return -1;
  // Profilhöhe: oberhalb des Übergangs liegt jede Spantzeile um den Deckssprung angehoben (exakt); darunter hebt der Rumpfbau weniger an
  // (rise · (py + 1,05) / (D + 1,05)) – dort zählt die tiefste mögliche Profilhöhe (eine Zeile Abstand dazu), und unter null das Bodenprofil
  const pyx = ly - rise;
  let k: number;
  if (pyx > 0.5 + DRY_ROW * s.D) {
    const f = Math.min(1, pyx / s.D);
    k = baseOf(f) * (1 - tuckOf(t) * f * f + flareOf(t) * f);
  } else {
    const pyLo = pyx - DRY_ROW * s.D;
    if (pyLo >= 0 && s.gm) {
      // 4.9.8c-9: Blender-Rumpf: exakte Profilhöhe (bauchige Spantform: das Minimum zweier geschätzter Höhen gab an der unteren Flanke bis
      // 2 mm zu wenig Maske hinter der Wegerung)
      const fr = Math.min(1, Math.max(0, gmProfileY(ly, rise, s.D)) / s.D);
      k = baseOf(fr) * (1 - tuckOf(t) * fr * fr + flareOf(t) * fr);
    } else if (pyLo >= 0) {
      const fLo = pyLo / s.D, fHi = Math.min(1, Math.max(0, ly) / s.D);
      k = Math.min(baseOf(fLo), baseOf(fHi)) * (1 - tuckOf(t) * fHi * fHi + flareOf(t) * fLo);
    } else if (s.gm) {
      // Blender-Rumpf: exakte Profilhöhe; darüber (py ≥ 0, höchstens DRY_ROW · D) ist die Haut mindestens so breit wie an der Wasserlinie
      if (t < DRY_UNDER_T.stern || t > DRY_UNDER_T.bow) return -1;
      const py = gmProfileY(ly, rise, s.D) - DRY_UW_LIFT;
      // 4.9.8c-9: über der Wasserlinie wächst die bauchige Spantform bis 0,3 · D (Breite an der Profilhöhe statt an der Wasserlinie)
      if (py >= 0) { const fHi = Math.min(1, Math.max(0, ly) / s.D); k = baseOf(Math.min(1, py / s.D)) * (1 - tuckOf(t) * fHi * fHi); }
      else { k = Math.min(baseOf(0), gmUwK(py / s.hk)); if (k <= 0) return -1; }
    } else {
      if (t < DRY_UNDER_T.stern || t > DRY_UNDER_T.bow) return -1;
      const d = -pyLo / s.hk;
      if (d >= 1) return -1;
      k = 0.95 * (1 - Math.pow(d, 1.6));
    }
  }
  // Blender-Rumpf unter den Kastellen über dem Deck: bis knapp an die Außenhaut (dahinter liegt nur Wand). Breite als glatte Kurve: der Blender-Rumpf
  // hat 85 Spanten (an den Enden dicht), die Sehnen des alten Netzes lagen am Heck bis 5 cm innerhalb. Schandeckel-Band nur achtern (am Bug weicht
  // der Deckssprung der Näherung von `sheerAt` ab: das Band läge dort zu tief).
  if (s.gm && !(tz > s.oa && tz < s.ob) && ly >= s.D - DRY_DECK) {
    const ws = Math.max(0.04, widthOf(s, t)) * s.hw, aft = tz <= s.oa;
    if (pyx >= s.D) return (baseOf(1) + (aft ? DRY_CASTLE_SIDE.rim : 0)) * (1 - tuckOf(t) + flareOf(t)) * ws - DRY_CASTLE_SIDE.tum * (pyx - s.D) - DRY_CASTLE_SIDE.edge;
    const fr = pyx / s.D;
    if (aft && fr >= DRY_CASTLE_SIDE.rimFrom) return (baseOf(fr) + DRY_CASTLE_SIDE.rim) * (1 - tuckOf(t) * fr * fr + flareOf(t) * fr) * ws - DRY_CASTLE_SIDE.edge;
    return k * ws - DRY_CASTLE_SIDE.edge;
  }
  return k * w - DRY_INSET;
}

/** Liegt der Schiffsraum-Punkt (lx, ly, lz; ly = 0 Wasserlinie) im trockenen Inneren? CPU-Zwilling von `skDry` */
export function dryInside(s: DryHullSpec, lx: number, ly: number, lz: number): boolean {
  const t = dryRingT(s, lz, ly);
  // Heckspiegel: mindestens eine Wanddicke davor; Bug: Spitze frei
  if ((t + 1) * s.hl < DRY_STERN.inset + DRY_STERN.perL * 2 * s.hl || t >= DRY_BOW_T) return false;
  const half = dryHalfAt(s, t, ly, lz / s.hl);
  return half > 0 && Math.abs(lx) < half;
}

/** Welt → Schiffsraum mit einer Rumpfmatrix (spaltenweise wie three.js, Drehung orthonormal: Inverse = Transponierte) */
export function toHullSpace(m: ArrayLike<number>, x: number, y: number, z: number, out: { x: number; y: number; z: number }) {
  const dx = x - m[12], dy = y - m[13], dz = z - m[14];
  out.x = m[0] * dx + m[1] * dy + m[2] * dz;
  out.y = m[4] * dx + m[5] * dy + m[6] * dz;
  out.z = m[8] * dx + m[9] * dy + m[10] * dz;
  return out;
}

/**
 * Uniform-Daten eines Rumpfs: die inverse Matrix (Welt → Schiffsraum, spaltenweise) mit den Maßen (hl, hw, D, hk) in der vierten Zeile – die
 * ist bei einer starren Matrix immer (0, 0, 0, 1) und wird im Shader nicht für die Lage gebraucht – und (e, p, s, offenes Deck) im zweiten Feld
 * (`dryWaistCode`, 0 = aus).
 */
export function packDryHull(m: ArrayLike<number>, s: DryHullSpec, outM: Float32Array | number[], outS: Float32Array | number[], oM = 0, oS = 0) {
  // Inverse einer starren Matrix: R^T und −R^T·t (Spalte i der Inversen = Zeile i von R)
  const tx = m[12], ty = m[13], tz = m[14];
  const r00 = m[0], r10 = m[1], r20 = m[2], r01 = m[4], r11 = m[5], r21 = m[6], r02 = m[8], r12 = m[9], r22 = m[10];
  // Spalte 0 (Zeilen 0–2) = erste Spalte von R^T = (r00, r01, r02); vierte Zeile trägt die Maße
  outM[oM + 0] = r00; outM[oM + 1] = r01; outM[oM + 2] = r02; outM[oM + 3] = s.hl;
  outM[oM + 4] = r10; outM[oM + 5] = r11; outM[oM + 6] = r12; outM[oM + 7] = s.hw;
  outM[oM + 8] = r20; outM[oM + 9] = r21; outM[oM + 10] = r22; outM[oM + 11] = s.D;
  outM[oM + 12] = -(r00 * tx + r10 * ty + r20 * tz);
  outM[oM + 13] = -(r01 * tx + r11 * ty + r21 * tz);
  outM[oM + 14] = -(r02 * tx + r12 * ty + r22 * tz);
  // Gold-Master: Tiefgang mit negativem Vorzeichen (kein eigenes Uniform, kein neues Programm)
  outM[oM + 15] = s.gm ? -s.hk : s.hk;
  outS[oS + 0] = s.e; outS[oS + 1] = s.p; outS[oS + 2] = s.s; outS[oS + 3] = dryWaistCode(s);
}

const f = (n: number) => (Number.isInteger(n) ? n.toFixed(1) : String(n));

/**
 * 4.9.8c-2: Kamera im Rumpf auf Höhe des Meeresspiegels: Wasser-Dreiecke, deren Ebene näher als so viele Meter an der Kamera vorbeiläuft, sieht
 * man streng von der Kante. Für solche hauchdünnen Splitter rechnet die GPU Tiefe und Lage ungenau (eine Probe lag vor der Wegerung, ihre Lage
 * 16 m entfernt hinter dem Heck, außerhalb der Maske); sie tragen sichtbar nichts bei und werden verworfen
 */
export const DRY_EDGE_ON = 0.05;

/** 4.9.8c-2: Fußabdruck-Prüfung (`skDryFoot`): Ausdehnung ×grow + pad (m), breiteste Höhe des Rumpfs als Anteil von D */
export const DRY_FOOT_K = { grow: 1.5, pad: 0.1, wideY: HULL_SECTION.peakF } as const;

/**
 * 4.9.8c-2: Schleife der Maske über alle Rümpfe als Vorlage – `skDry` prüft einen Punkt, `skDryFoot` den ganzen Pixel-Fußabdruck (gleiche Rechnung,
 * nur die Lage im Schiffsraum wird vorher auf den innersten Punkt des Fußabdrucks geschoben)
 */
const dryLoop = (sig: string, foot: string) => /* glsl */ `
  bool ${sig} {
    for (int i = 0; i < ${MAX_DRY}; i++) {
      vec4 sp = uDryS[i];
      if (sp.w < 0.5) continue;
      mat4 M = uDry[i];
      float hl = M[0].w, hw = M[1].w, D = M[2].w, hk = abs(M[3].w);
      bool gm = M[3].w < 0.0;
      vec3 l = vec3(dot(vec3(M[0].x, M[1].x, M[2].x), w), dot(vec3(M[0].y, M[1].y, M[2].y), w), dot(vec3(M[0].z, M[1].z, M[2].z), w)) + M[3].xyz;
${foot}      float t = l.z / hl;
      if (t < ${f(DRY_COUNTER.from)}) {
        float hK = clamp((l.y - skDryRise(hl, max(-1.0, t)) + hk) / (D + hk), 0.0, 1.0);
        float amp = 2.0 * hl * ${f(DRY_COUNTER.depth)} * pow(1.0 - hK, 1.5);
        for (int j = 0; j < 3; j++) t = (l.z - smoothstep(0.0, 1.0, (${f(DRY_COUNTER.from)} - t) / ${f(DRY_COUNTER.span)}) * amp) / hl;
      }
      if ((t + 1.0) * hl < ${f(DRY_STERN.inset)} + ${f(DRY_STERN.perL * 2)} * hl || t >= ${f(DRY_BOW_T)}) continue;
      // Breite wie das Netz: zwischen zwei Spanten gerade (Spantzahl round(30 + L · 0,35))
      float secs = floor(30.0 + hl * 0.7 + 0.5);
      float ti = (t + 1.0) * 0.5 * secs, i0 = floor(ti);
      float wd = mix(max(0.04, skDryW(sp, i0 / secs * 2.0 - 1.0)), max(0.04, skDryW(sp, (i0 + 1.0) / secs * 2.0 - 1.0)), ti - i0) * hw;
      float rise = skDryRise(hl, t);
      // offenes Hauptdeck (uDryS.w = 1 + qa · 2048 + qb): Oberkante = Deck-Oberfläche, unter den Kastellen der Schandeckel (Blender-Rumpf: DRY_CASTLE)
      float wv = sp.w - 1.0, qa = floor(wv / 2048.0), qb = wv - qa * 2048.0, tz = l.z / hl;
      float oa = qa / ${f(DRY_WAIST_Q)} - 1.0, ob = qb / ${f(DRY_WAIST_Q)} - 1.0;
      float top = tz > oa && tz < ob ? D - ${f(DRY_DECK)} : D + (gm ? max(rise, tz <= oa ? ${f(DRY_CASTLE.aft)} : ${f(DRY_CASTLE.fore)}) : rise);
      if (l.y > top) continue;
      float tuck = t < 0.0 ? 0.035 * smoothstep(0.0, 1.0, -t / 0.95) : 0.0;
      float flare = t > 0.0 ? 0.11 * smoothstep(0.15, 0.95, t) : 0.0;
      float pyx = l.y - rise;
      float k;
      if (pyx > 0.5 + ${f(DRY_ROW)} * D) {
        float fr = min(1.0, pyx / D);
        k = skDryBase(fr) * (1.0 - tuck * fr * fr + flare * fr);
      } else {
        float pyLo = pyx - ${f(DRY_ROW)} * D;
        if (pyLo >= 0.0 && gm) {
          float py = (l.y - rise * 1.05 / (D + 1.05)) / (1.0 + rise / (D + 1.05));
          if (py > 0.5) py = l.y - rise;
          float fr = clamp(py / D, 0.0, 1.0);
          k = skDryBase(fr) * (1.0 - tuck * fr * fr + flare * fr);
        } else if (pyLo >= 0.0) {
          float fHi = clamp(l.y / D, 0.0, 1.0);
          k = min(skDryBase(pyLo / D), skDryBase(fHi)) * (1.0 - tuck * fHi * fHi + flare * pyLo / D);
        } else if (gm) {
          if (t < ${f(DRY_UNDER_T.stern)} || t > ${f(DRY_UNDER_T.bow)}) continue;
          float py = l.y <= -1.05 ? l.y : (l.y - rise * 1.05 / (D + 1.05)) / (1.0 + rise / (D + 1.05));
          if (py > 0.5) py = l.y - rise;
          py -= ${f(DRY_UW_LIFT)};
          if (py >= 0.0) { float fHi = clamp(l.y / D, 0.0, 1.0); k = skDryBase(min(1.0, py / D)) * (1.0 - tuck * fHi * fHi); }
          else { k = min(skDryBase(0.0), skDryUw(py / hk)); if (k <= 0.0) continue; }
        } else {
          if (t < ${f(DRY_UNDER_T.stern)} || t > ${f(DRY_UNDER_T.bow)}) continue;
          float d = -pyLo / hk;
          if (d >= 1.0) continue;
          k = 0.95 * (1.0 - pow(d, 1.6));
        }
      }
      // Blender-Rumpf unter den Kastellen über dem Deck: bis knapp an die Außenhaut (DRY_CASTLE_SIDE), sonst Einzug zur Innenhaut
      float edge = ${f(DRY_INSET)};
      if (gm && !(tz > oa && tz < ob) && l.y >= D - ${f(DRY_DECK)}) {
        edge = ${f(DRY_CASTLE_SIDE.edge)};
        wd = max(0.04, skDryW(sp, t)) * hw;
        float rim = tz <= oa ? ${f(DRY_CASTLE_SIDE.rim)} : 0.0;
        if (pyx >= D) k = (skDryBase(1.0) + rim) * (1.0 - tuck + flare) - ${f(DRY_CASTLE_SIDE.tum)} * (pyx - D) / wd;
        else if (rim > 0.0 && pyx >= ${f(DRY_CASTLE_SIDE.rimFrom)} * D) { float fr = pyx / D; k = (skDryBase(fr) + rim) * (1.0 - tuck * fr * fr + flare * fr); }
      }
      if (abs(l.x) < k * wd - edge) return true;
    }
    return false;
  }
`;

/**
 * 4.9.8c-2: Fußabdruck eines Pixels auf der Wasserfläche (`dx`, `dy` = Bildschirm-Ableitungen der Weltlage). Bei Kantenglättung färbt die GPU
 * jede abgedeckte Probe mit der Farbe EINER Lage je Pixel; bei streifendem Blick reicht ein Pixel über Meter – eine Probe sieht das Wasser im Raum,
 * die Lage liegt jenseits der Bordwand. Achsenparallele Hülle des Fußabdrucks im Schiffsraum (Ausdehnung ×1,5 + 10 cm Reserve), daraus der Punkt,
 * der am weitesten innen liegt: nah an der Mittschiffslinie, auf der breitesten Höhe (0,35 · D über dem Sprung), nah an Mittschiffs
 */
const DRY_FOOT = /* glsl */ `      vec3 skR0 = vec3(M[0].x, M[1].x, M[2].x), skR1 = vec3(M[0].y, M[1].y, M[2].y), skR2 = vec3(M[0].z, M[1].z, M[2].z);
      vec3 skE = (abs(vec3(dot(skR0, dx), dot(skR1, dx), dot(skR2, dx))) + abs(vec3(dot(skR0, dy), dot(skR1, dy), dot(skR2, dy)))) * ${f(DRY_FOOT_K.grow)} + ${f(DRY_FOOT_K.pad)};
      l.z = clamp(0.0, l.z - skE.z, l.z + skE.z);
      l.y = clamp(${f(DRY_FOOT_K.wideY)} * D + skDryRise(hl, l.z / hl), l.y - skE.y, l.y + skE.y);
      l.x = sign(l.x) * max(0.0, abs(l.x) - skE.x);
`;

/**
 * GLSL der Maske (nur Fragment-Shader). `uDry[i]` = inverse Rumpfmatrix mit Maßen in der vierten Zeile, `uDryS[i]` = (e, p, s, an). Die Zahlen
 * stehen hier als Konstanten (fester Programmtext für alle Stufen). Der Ozean ruft `skDry(vSkWc)` direkt nach der Land-Maske, mit der Kamera im
 * Rumpf zusätzlich `skDryFoot` (Pixel-Fußabdruck).
 */
export const DRY_GLSL = /* glsl */ `
  uniform mat4 uDry[${MAX_DRY}];
  uniform vec4 uDryS[${MAX_DRY}];
  float skDryW(vec4 sp, float t) {
    if (t >= 0.0) return pow(max(0.0, 1.0 - pow(max(t, 0.0), sp.x)), sp.y);
    float u = -t;
    return sp.z + (1.0 - sp.z) * sqrt(max(0.0, 1.0 - u * u * u));
  }
  float skDryRise(float hl, float t) {
    float k = min(${f(SHEER.cap)}, hl * 2.0 / 15.0) * ${f(SHEER.k)};
    return (t > 0.0 ? pow(max(t, 0.0), ${f(SHEER.bowExp)}) * ${f(SHEER.bow)} : t * t * ${f(SHEER.stern)}) * k;
  }
  float skDryBase(float f) { return f < ${f(HULL_SECTION.peakF)} ? ${f(HULL_SECTION.peak)} - ${f(+(HULL_SECTION.peak - HULL_SECTION.wl).toFixed(6))} * pow((${f(HULL_SECTION.peakF)} - f) / ${f(HULL_SECTION.peakF)}, 2.0) : ${f(HULL_SECTION.peak)} - ${f(+(HULL_SECTION.peak - HULL_SECTION.top).toFixed(6))} * pow(clamp((f - ${f(HULL_SECTION.peakF)}) / ${f(+(1 - HULL_SECTION.peakF).toFixed(6))}, 0.0, 1.0), ${f(HULL_SECTION.exp)}); }
  float skDryUw(float f) {
${GM_UW_PROFILE.slice(0, -1).map(([x0, f0], i) => { const [x1, f1] = GM_UW_PROFILE[i + 1]; return `    if (f >= ${f(f0)} && f <= ${f(f1)}) return ${f(x0)} + (f - ${f(f0)}) * ${f(+((x1 - x0) / (f1 - f0)).toFixed(6))};`; }).join('\n')}
    return f >= 0.0 ? 1.0 : 0.0;
  }

${dryLoop('skDry(vec3 w)', '')}${dryLoop('skDryFoot(vec3 w, vec3 dx, vec3 dy)', DRY_FOOT)}`;

/** Bilge: Wasserstand über dem Unterdeck-Boden bei 100 % (m) */
export const BILGE_FULL = 1.6;
/** Schwappen: Eigenkreisfrequenz (rad/s) und Dämpfung der Wasserfläche gegenüber der Krängung */
export const SLOSH = { w0: 2.4, zeta: 0.18, max: 0.5 } as const;

/** Höhe der Bilge-Fläche im Schiffsraum (ly über dem Hauptdeck) bei Stand 0 … 1 */
export function bilgeLevelY(drop: number, ceil: number, level: number): number {
  const k = Math.max(0, Math.min(1, level));
  return Math.min(ceil - 0.05, drop + 0.02 + k * BILGE_FULL);
}

/**
 * Schwappen eines Bilge-Spiegels (Halbschritt-Euler, rein): die Wasserfläche will waagerecht bleiben – im Schiffsraum also gegen die Krängung
 * (`roll`, `pitch` der Rumpflage) gekippt – und schwingt gedämpft nach. Zustand (a = Neigung, v = Neigungsgeschwindigkeit) je Achse.
 */
export function stepSlosh(st: { ar: number; vr: number; ap: number; vp: number }, roll: number, pitch: number, dt: number) {
  const w0 = SLOSH.w0, z = SLOSH.zeta;
  const tr = Math.max(-SLOSH.max, Math.min(SLOSH.max, -roll)), tp = Math.max(-SLOSH.max, Math.min(SLOSH.max, -pitch));
  st.vr += (w0 * w0 * (tr - st.ar) - 2 * z * w0 * st.vr) * dt; st.ar += st.vr * dt;
  st.vp += (w0 * w0 * (tp - st.ap) - 2 * z * w0 * st.vp) * dt; st.ap += st.vp * dt;
  if (!Number.isFinite(st.ar + st.ap + st.vr + st.vp)) { st.ar = tr; st.ap = tp; st.vr = 0; st.vp = 0; }
  return st;
}
