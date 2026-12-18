// 4.9.8c-6: Sitz der Endgame-Galionsfiguren am Galionsknie der Gold-Master-Schiffe – reine Rechnung (kein three.js, keine Daten-Importe).
// Offline genutzt von tools/ships/figurehead_seats.mjs (schreibt src/data/gm/figurehead_seats.json); das Spiel liest nur die fertigen Sitze.
//
// Eingaben:
//  - das echte Galionsknie der Klasse: je Höhenband (KNEE_DY) und |x|-Band (KNEE_BANDS) die vorderste Fläche des gepackten Modells,
//  - der Bugspriet aus `bowRig` (Achse fest, nur die Länge wächst),
//  - die Figur: Anschraubplatte bei z = 0, Figur nach +z; Umriss der Seitenansicht und die „Mittel-Scheibe“ (Flächen bis |x| 0,4 in 2-cm-Zellen).
// Regeln:
//  - Die Platte liegt auf der Knie-Vorderfläche unter ihrer ganzen Breite (Zierleisten neben dem Kern zählen mit): im mittleren Teil der Platte
//    höchstens `FIG_SEAT.flush` Luft bzw. Eindringen.
//  - Außerhalb der Platte steht keine Fläche der Figur hinter der Knie-Vorderfläche (Abstand ≥ `kneeClear`): kein Clipping mit Knie und Goldleisten.
//  - Die ganze Figur bleibt mindestens `spritClear` unter dem Bugspriet (senkrecht zur Achse) und mit der Unterkante über der Wasserlinie.
//  - Neigung zwischen `tiltMin` und `tiltMax` (alle Figuren lehnen ähnlich weit vor).
//  - Gesucht wird der größte Maßstab bis `figMaxScale(L)` (Fregatte 1,0), danach die höchste Lage und die bündigste Neigung.

export type V3 = [number, number, number];

/** obere Grenzen der |x|-Bänder des Knie-Profils (m) */
export const KNEE_BANDS = [0.04, 0.08, 0.12, 0.16, 0.2] as const;
/** Höhenraster des Knie-Profils (m), Raster der Mittel-Scheibe der Figur (m, Figur-Einheiten) */
export const KNEE_DY = 0.01;
export const SLAB_D = 0.02;

export interface KneeProfile { y0: number; dy: number; front: (number | null)[][] }
export interface FigShape {
  plate: [number, number];
  /** obere / untere Umrisslinie der Seitenansicht (z, y), von hinten nach vorn */
  top: [number, number][];
  bottom: [number, number][];
  /** Mittel-Scheibe: [z, y, |x|] je belegter 2-cm-Zelle (z, y, |x|) */
  slab: [number, number, number][];
}
export interface SpritAxis { heel: { z: number; y: number }; tip: { z: number; y: number }; tilt: number; rHeel: number; rTip: number }

export const FIG_SEAT = {
  /** Maßstab bei Fregatten-Länge und Exponent über die Länge */
  refL: 38, scaleExp: 0.75,
  /** kleinster Anteil des Größtmaßstabs, Suchschritt */
  minK: 0.5, stepK: 0.02,
  /** Abstand zum Bugspriet (m, ab Oberfläche) */
  spritClear: 0.2,
  /** höchste Luft bzw. höchstes Eindringen zwischen Platte und Knie (m) im mittleren Teil der Platte */
  flush: 0.02,
  /** Anteil der Plattenhöhe, auf dem die Bündigkeit gemessen wird */
  flushSpan: 0.5,
  /** Abstand der Figur zur Knie-Vorderfläche außerhalb der Platte (m) */
  kneeClear: 0.012,
  /** Plattenzone der Figur (Figur-Einheiten): z unter diesem Wert und |y| bis halbe Plattenhöhe + Rand */
  plateZ: 0.05, plateEdge: 0.03,
  /** Unterkante über der Wasserlinie: Anteil der Schiffslänge, mindestens (m) */
  lowK: 0.03, lowMin: 0.8,
  /** Neigung der Figur-Achse gegen die Senkrechte (rad) */
  tiltMin: 0.55, tiltMax: 0.98, tiltStep: 0.01,
  /** Höhen-Suchschritt (m) */
  yStep: 0.02,
} as const;

export const figMaxScale = (L: number) => Math.pow(L / FIG_SEAT.refL, FIG_SEAT.scaleExp);

export interface FigSeat {
  /** Mitte der Anschraubplatte (Schiffskoordinaten, x = 0) */
  y: number; z: number;
  /** Drehung um x (rad, positiv = Oberkante nach vorn); Maßstab */
  tilt: number; scale: number;
  /** größte Luft bzw. größtes Eindringen der Knie-Fläche gegen die Plattenebene im Messbereich (m) */
  air: number; pen: number;
  /** kleinster Abstand der Figur zur Bugspriet-Oberfläche (m), Unterkante (m über Wasser), kleinster Abstand zur Knie-Fläche außerhalb der Platte (m) */
  sprit: number; low: number; knee: number;
}

/** Punkt der normierten Figur → Schiffskoordinaten */
export function seatPoint(s: { y: number; z: number; tilt: number; scale: number }, p: readonly number[], out: V3 = [0, 0, 0]): V3 {
  const c = Math.cos(s.tilt), si = Math.sin(s.tilt);
  const x = p[0] * s.scale, y = p[1] * s.scale, z = p[2] * s.scale;
  out[0] = x; out[1] = s.y + y * c - z * si; out[2] = s.z + y * si + z * c;
  return out;
}

/** vorderste Knie-Fläche im |x|-Band b auf Höhe y (Maximum der Nachbarzellen; NaN = kein Knie) */
export function kneeFront(k: KneeProfile, b: number, y: number): number {
  const a = k.front[b]; const i = Math.round((y - k.y0) / k.dy);
  let m = -Infinity;
  for (let j = i - 1; j <= i + 1; j++) { const v = j >= 0 && j < a.length ? a[j] : null; if (v !== null && v !== undefined && v > m) m = v; }
  return m === -Infinity ? Number.NaN : m;
}

/** senkrechter Abstand eines Punkts (y, z) zur Bugspriet-Oberfläche (negativ = im Rundholz oder darüber) */
export function spritGap(sp: SpritAxis, y: number, z: number): number {
  const c = Math.cos(sp.tilt), s = Math.sin(sp.tilt);
  const dz = z - sp.heel.z, dy = y - sp.heel.y;
  const along = dz * c + dy * s, len = Math.hypot(sp.tip.z - sp.heel.z, sp.tip.y - sp.heel.y);
  const k = Math.max(0, Math.min(1, along / Math.max(1e-6, len)));
  const r = sp.rHeel + (sp.rTip - sp.rHeel) * k;
  const perp = dz * s - dy * c;
  if (along > len) return Math.hypot(along - len, perp) - r;
  return perp - r;
}

/** vorderste Knie-Fläche unter der ganzen Plattenbreite (Bänder bis zur halben Plattenbreite: Zierleisten neben dem Kern zählen mit) */
export function plateFront(k: KneeProfile, bands: number, y: number): number {
  let m = Number.NaN;
  for (let b = 0; b < bands; b++) { const f = kneeFront(k, b, y); if (Number.isFinite(f) && !(f <= m)) m = f; }
  return m;
}

/** Zahl der Knie-Bänder unter einer Platte der halben Breite hw (m) */
export const plateBands = (hw: number) => { let b = 1; while (b < KNEE_BANDS.length - 1 && KNEE_BANDS[b - 1] < hw) b++; return b; };

/** Bündigkeit der Platte (Mitte (y0, z0) auf der Knie-Fläche, Neigung tilt): Luft (Kern) und Eindringen (ganze Breite) entlang der Plattennormale */
function flushOf(k: KneeProfile, y0: number, z0: number, tilt: number, half: number, bands: number) {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  let air = 0, pen = 0;
  for (let i = -8; i <= 8; i++) {
    const t = (i / 8) * half;
    const yy = y0 + t * c;
    const ze = plateFront(k, bands, yy);
    if (!Number.isFinite(ze)) return null;
    const d = (ze - (z0 + t * s)) * c;
    if (d > pen) pen = d;
    if (-d > air) air = -d;
  }
  return { air, pen };
}

/** kleinster Abstand der Figur (außerhalb der Plattenzone) vor der Knie-Fläche; Abbruch, sobald er unter `stop` fällt */
function kneeGap(k: KneeProfile, seat: FigSeat, shape: FigShape, stop: number): number {
  const S = FIG_SEAT, plateY = shape.plate[1] / 2 + S.plateEdge;
  const c = Math.cos(seat.tilt), si = Math.sin(seat.tilt), sc = seat.scale;
  let gap = Infinity;
  for (const q of shape.slab) {
    if (q[0] < S.plateZ && Math.abs(q[1]) <= plateY) continue;
    const X = q[2] * sc;
    let b = 0;
    while (b < KNEE_BANDS.length && X >= KNEE_BANDS[b]) b++;
    if (b >= KNEE_BANDS.length) continue;
    const y = seat.y + q[1] * sc * c - q[0] * sc * si, z = seat.z + q[1] * sc * si + q[0] * sc * c;
    const f = kneeFront(k, b, y);
    if (!Number.isFinite(f)) continue;
    const g = z - f;
    if (g < gap) { gap = g; if (gap < stop) return gap; }
  }
  return gap;
}

/** Sitz einer Figur an einer Klasse (null: passt nirgends) */
export function figureheadSeat(k: KneeProfile, sp: SpritAxis, L: number, shape: FigShape): FigSeat | null {
  const S = FIG_SEAT;
  const sMax = figMaxScale(L);
  const low = Math.max(S.lowMin, S.lowK * L);
  let kTop = -Infinity, kBot = Infinity;
  k.front[0].forEach((v, i) => { if (v !== null) { const y = k.y0 + i * k.dy; kTop = Math.max(kTop, y); kBot = Math.min(kBot, y); } });
  const pt: V3 = [0, 0, 0];
  for (let kk = 1; kk >= S.minK - 1e-9; kk -= S.stepK) {
    const sc = sMax * kk;
    const half = (shape.plate[1] * sc * S.flushSpan) / 2;
    const bands = plateBands((shape.plate[0] * sc) / 2);
    for (let yc = kTop - half; yc >= kBot + half; yc -= S.yStep) {
      const zc = plateFront(k, bands, yc);
      if (!Number.isFinite(zc)) continue;
      let pick: FigSeat | null = null;
      for (let tilt = S.tiltMin; tilt <= S.tiltMax + 1e-9; tilt += S.tiltStep) {
        const f = flushOf(k, yc, zc, tilt, half, bands);
        if (!f || f.air > S.flush || f.pen > S.flush) continue;
        if (pick && Math.max(f.air, f.pen) >= Math.max(pick.air, pick.pen)) continue;
        const seat: FigSeat = { y: yc, z: zc, tilt, scale: sc, air: f.air, pen: f.pen, sprit: Infinity, low: Infinity, knee: Infinity };
        let ok = true;
        for (const q of shape.top) {
          seatPoint(seat, [0, q[1], q[0]], pt);
          const g = spritGap(sp, pt[1], pt[2]);
          if (g < seat.sprit) seat.sprit = g;
          if (g < S.spritClear) { ok = false; break; }
        }
        if (!ok) continue;
        for (const q of shape.bottom) { seatPoint(seat, [0, q[1], q[0]], pt); if (pt[1] < seat.low) seat.low = pt[1]; }
        if (seat.low < low) continue;
        seat.knee = kneeGap(k, seat, shape, S.kneeClear);
        if (seat.knee < S.kneeClear) continue;
        pick = seat;
      }
      if (pick) return pick;
    }
  }
  return null;
}

/** Obere Umrisslinie in Schiffskoordinaten ab dem höchsten Punkt nach vorn (Vertrag von `bowRig`: Vorstag über die Figur) */
export function seatProfile(seat: FigSeat, shape: FigShape): { front: number; top: number; profile: { z: number; y: number }[] } {
  const pt: V3 = [0, 0, 0];
  const profile: { z: number; y: number }[] = [];
  let front = -Infinity, top = -Infinity;
  for (const q of shape.top) {
    seatPoint(seat, [0, q[1], q[0]], pt);
    profile.push({ z: pt[2], y: pt[1] });
    front = Math.max(front, pt[2]); top = Math.max(top, pt[1]);
  }
  for (const q of shape.bottom) { seatPoint(seat, [0, q[1], q[0]], pt); front = Math.max(front, pt[2]); }
  const hi = profile.reduce((m, p, i) => (p.y > profile[m].y ? i : m), 0);
  return { front, top, profile: profile.slice(hi) };
}
