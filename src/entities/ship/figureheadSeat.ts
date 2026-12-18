// 4.9.8c-6: Sitz der Endgame-Galionsfiguren am Bug der Gold-Master-Schiffe – reine Rechnung (kein three.js, keine Daten-Importe).
// Offline genutzt von tools/ships/figurehead_seats.mjs (schreibt src/data/gm/figurehead_seats.json); das Spiel liest nur die fertigen Sitze.
//
// 4.9.8c-6b: neuer Sitz. Bisher lag die Anschraubplatte bündig auf dem um ~45° geneigten Galionsknie – die Figuren kippten dadurch um 40 – 52°
// nach vorn und „tauchten“ Richtung Wasser, und sie blieben klein und hoch unter dem Bugspriet. Jetzt:
//  - Neigung je Figur (`FIG_PITCH`): die liegenden Figuren heben die Nase leicht an und folgen dem Bugspriet (Platte fast senkrecht), die
//    stehende Walküre lehnt sich stolz nach vorn. Die Platte sitzt nicht mehr auf dem Knie, sondern auf einer geschnitzten Galions-Konsole,
//    die den Spalt zum geneigten Knie füllt (Geometrie im Spiel aus `con`, siehe cosmeticFit.ts).
//  - Größe bis zur Ziel-Länge der Klasse entlang der Bug-Achse (`FIG_TARGET_LEN`), begrenzt durch die Füllhöhe (höchstens `fillMax` der freien
//    Höhe zwischen Wasserlinie und Bugspriet über der Figurmitte), `spritClear` Luft zum Bugspriet und die Unterkante über dem Wasser.
//  - Kein Clipping mit dem ganzen Bug: jede Zelle der Figur (alle |x|, nicht nur der Kern) bleibt `hullClear` vor der vordersten Fläche des
//    Schiffsmodells in ihrem |x|-Band (Knie, Zierleisten, Galionsregeling, Kranbalken, Anker, Bordwand).
//  - Unter allen zulässigen Höhen wählt die Rechnung die Lage mit der kürzesten Konsole (4.9.8c-7, `depthTie`), die Figur steht so weit
//    hinten wie möglich.

export type V3 = [number, number, number];

/** obere Grenzen der |x|-Bänder des Bug-Profils (m) – innen fein (Knie, Leisten), außen grob (Regeling, Bordwand, Anker) */
export const KNEE_BANDS = [0.04, 0.08, 0.12, 0.16, 0.2, 0.28, 0.38, 0.5, 0.65, 0.82, 1.0, 1.25, 1.55, 1.9, 2.3, 2.8] as const;
/** Höhenraster des Bug-Profils (m), Raster der Figur-Zellen (Figur-Einheiten) */
export const KNEE_DY = 0.01;
export const SLAB_D = 0.02;
/** Bänder, über denen die Konsole steht (|x| ≤ 0,12: Kern des Knies) */
export const CON_BANDS = 3;

export interface KneeProfile { y0: number; dy: number; front: (number | null)[][] }
export interface FigShape {
  plate: [number, number];
  /** obere / untere Umrisslinie der Seitenansicht (z, y), von hinten nach vorn */
  top: [number, number][];
  bottom: [number, number][];
  /** Zellen der ganzen Figur: [z, y, |x|] je belegter 2-cm-Zelle (z, y, |x|) */
  slab: [number, number, number][];
}
export interface SpritAxis { heel: { z: number; y: number }; tip: { z: number; y: number }; tilt: number; rHeel: number; rTip: number }

/** Ziel-Länge der Figur entlang der Bug-Achse je Klasse (m; 4.9.8c-7: +20 % gegenüber 4.9.8c-6b, monumentaler unter dem hohen Bugspriet) */
export const FIG_TARGET_LEN: Readonly<Record<string, number>> = {
  schaluppe: 2.6, brigg: 3.4, korvette: 4.0, fregatte: 5.0, galeone: 6.0, linienschiff: 7.4, leviathan: 9.4,
};

/**
 * Neigung je Figur (Drehung um x in rad; positiv = Oberkante nach vorn, negativ = Nase hoch): Spanne und Wunschwert. Die liegenden Figuren
 * (Löwe, Krake, Sirene, Schädel, Phönix, Tod) heben die Nase 3 – 15°, Wunsch ≈ 7° (dem Bugspriet folgend); die stehende Walküre lehnt
 * 8 – 22° nach vorn, Wunsch 15°.
 */
export const FIG_PITCH: Readonly<Record<string, { min: number; max: number; pref: number }>> = {
  storm_lion: { min: -0.26, max: -0.05, pref: -0.12 },
  bone_kraken: { min: -0.26, max: -0.05, pref: -0.12 },
  iron_valkyrie: { min: 0.14, max: 0.38, pref: 0.26 },
  ghost_siren: { min: -0.26, max: -0.05, pref: -0.12 },
  leviathan_skull: { min: -0.26, max: -0.05, pref: -0.12 },
  obsidian_phoenix: { min: -0.26, max: -0.05, pref: -0.12 },
  crowned_reaper: { min: -0.26, max: -0.05, pref: -0.12 },
};
const PITCH_DEFAULT = { min: -0.26, max: -0.05, pref: -0.12 };

export const FIG_SEAT = {
  /** Luft zum Bugspriet (m, ab Oberfläche, senkrecht zur Achse) */
  spritClear: 0.15,
  /** Luft jeder Figur-Zelle vor der vordersten Fläche des Bugs in ihrem |x|-Band (m; deckt das 2-cm-Raster der Zellen ab) */
  hullClear: 0.03,
  /** Füllhöhe: Anteil der freien Höhe (Wasserlinie bis Unterseite Bugspriet über der Figurmitte), höchstens / angestrebt mindestens */
  // 4.9.8c-7: unter dem hohen Bugspriet ist die freie Höhe größer – die längen-gedeckelten Figuren der Schaluppe erreichen dort 52 – 58 %
  fillMax: 0.75, fillMin: 0.5,
  /** Ziel-Länge darf um diesen Anteil überschritten werden */
  lenOver: 0.02,
  /** Unterkante über der Wasserlinie: Anteil der Schiffslänge, mindestens (m) */
  lowK: 0.022, lowMin: 0.75,
  /** Suche: Neigungsschritt (rad), Maßstabsschritt (Anteil), kleinster Maßstab, Höhenschritt (m) */
  tiltStep: 0.02, scaleStep: 0.01, minScale: 0.4, yStep: 0.02,
  /** Konsolentiefe, ab der eine tiefere Lage gleich gut gilt (m) */
  depthTie: 0.04,
  /** größte Konsolentiefe als Anteil der Ziel-Länge */
  conMaxK: 0.32,
  /** Maßstab-Spielraum zugunsten der Wunsch-Neigung (Anteil) */
  pitchSlack: 0.03,
  /** Höhenraster der Konsole (m) */
  conStep: 0.05,
  /** tiefste Unterkante der Galions-Schegg über der Wasserlinie (m) */
  conLow: 0.2,
} as const;

export interface FigSeat {
  /** Mitte der Anschraubplatte (Schiffskoordinaten, x = 0) */
  y: number; z: number;
  /** Drehung um x (rad, positiv = Oberkante nach vorn, negativ = Nase hoch); Maßstab */
  tilt: number; scale: number;
  /** kleinster Abstand zur Bugspriet-Oberfläche (m), Unterkante (m über Wasser), kleinster Abstand einer Zelle vor dem Bug (m) */
  sprit: number; low: number; hull: number;
  /** Oberkante (m), freie Höhe über der Figurmitte (m), Füllhöhe (Anteil), Länge entlang der Bug-Achse (m), Ziel-Länge (m) */
  top: number; free: number; fill: number; len: number; target: number;
  /** Tiefe der Konsole hinter der Plattenmitte (m) */
  depth: number;
}

/** Punkt der normierten Figur → Schiffskoordinaten */
export function seatPoint(s: { y: number; z: number; tilt: number; scale: number }, p: readonly number[], out: V3 = [0, 0, 0]): V3 {
  const c = Math.cos(s.tilt), si = Math.sin(s.tilt);
  const x = p[0] * s.scale, y = p[1] * s.scale, z = p[2] * s.scale;
  out[0] = x; out[1] = s.y + y * c - z * si; out[2] = s.z + y * si + z * c;
  return out;
}

/** vorderste Bug-Fläche im |x|-Band b auf Höhe y (Maximum der Nachbarzellen; NaN = keine Fläche) */
export function kneeFront(k: KneeProfile, b: number, y: number): number {
  const a = k.front[b]; const i = Math.round((y - k.y0) / k.dy);
  let m = -Infinity;
  for (let j = i - 1; j <= i + 1; j++) { const v = j >= 0 && j < a.length ? a[j] : null; if (v !== null && v !== undefined && v > m) m = v; }
  return m === -Infinity ? Number.NaN : m;
}

/** vorderste Fläche über die Bänder 0 … bands−1 (Kern der Konsole) */
export function coreFront(k: KneeProfile, y: number, bands = CON_BANDS): number {
  let m = Number.NaN;
  for (let b = 0; b < bands; b++) { const f = kneeFront(k, b, y); if (Number.isFinite(f) && !(f <= m)) m = f; }
  return m;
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

/** Unterseite des Bugspriets über der Länge z (m über Wasser) */
export function spritUnder(sp: SpritAxis, z: number): number {
  const t = Math.tan(sp.tilt), len = Math.hypot(sp.tip.z - sp.heel.z, sp.tip.y - sp.heel.y);
  const k = Math.max(0, Math.min(1, ((z - sp.heel.z) / Math.cos(sp.tilt)) / Math.max(1e-6, len)));
  const r = sp.rHeel + (sp.rTip - sp.rHeel) * k;
  return sp.heel.y + (z - sp.heel.z) * t - r / Math.cos(sp.tilt);
}

/** Band eines |x|-Werts (m), −1 = außerhalb aller Bänder */
function bandOf(ax: number): number {
  for (let b = 0; b < KNEE_BANDS.length; b++) if (ax < KNEE_BANDS[b]) return b;
  return -1;
}

interface Rot { dy: Float32Array; dz: Float32Array; ax: Float32Array; topY: number[]; topZ: number[]; botY: number[]; botZ: number[]; lenAlong: number; zMin: number; zMax: number }

/**
 * Figur bei Neigung t (Maßstab 1): Zellen gedreht und verdichtet (je Höhenzeile von 1 cm und |x|-Fach von 2 cm zählt nur die hinterste Zelle –
 * nur sie kann den Bug zuerst berühren), Umriss gedreht, Länge entlang der Bug-Achse (Neigung sa)
 */
function rotated(shape: FigShape, t: number, sa: number): Rot {
  const c = Math.cos(t), s = Math.sin(t);
  const back = new Map<number, number>();
  const rowOf = new Map<number, number>();
  for (const q of shape.slab) {
    const y = q[1] * c - q[0] * s, z = q[1] * s + q[0] * c;
    const key = Math.round(y / 0.01) * 4096 + Math.floor(q[2] / SLAB_D);
    const o = back.get(key);
    if (o === undefined || z < o) { back.set(key, z); rowOf.set(key, y); }
  }
  const n = back.size, dy = new Float32Array(n), dz = new Float32Array(n), ax = new Float32Array(n);
  let i = 0;
  for (const [key, z] of back) { dy[i] = rowOf.get(key)!; dz[i] = z; ax[i] = (((key % 4096) + 4096) % 4096) * SLAB_D; i++; }
  const map = (ch: [number, number][], Y: number[], Z: number[]) => { for (const q of ch) { Y.push(q[1] * c - q[0] * s); Z.push(q[1] * s + q[0] * c); } };
  const topY: number[] = [], topZ: number[] = [], botY: number[] = [], botZ: number[] = [];
  map(shape.top, topY, topZ); map(shape.bottom, botY, botZ);
  const ca = Math.cos(sa), sn = Math.sin(sa);
  let lo = Infinity, hi = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (const [Y, Z] of [[topY, topZ], [botY, botZ]] as const) for (let j = 0; j < Y.length; j++) {
    const a = Z[j] * ca + Y[j] * sn; if (a < lo) lo = a; if (a > hi) hi = a;
    if (Z[j] < zMin) zMin = Z[j]; if (Z[j] > zMax) zMax = Z[j];
  }
  return { dy, dz, ax, topY, topZ, botY, botZ, lenAlong: hi - lo, zMin, zMax };
}

/** kleinste Plattenlage z, bei der jede Zelle `hullClear` vor dem Bug steht (−∞: keine Fläche hinter der Figur), dazu der Abstand */
function needZ(k: KneeProfile, r: Rot, sc: number, yc: number): number {
  const C = FIG_SEAT.hullClear;
  let z = -Infinity;
  const n = r.dy.length;
  for (let i = 0; i < n; i++) {
    const b = bandOf(r.ax[i] * sc);
    if (b < 0) continue;
    const f = kneeFront(k, b, yc + r.dy[i] * sc);
    if (!Number.isFinite(f)) continue;
    const need = f + C - r.dz[i] * sc;
    if (need > z) z = need;
  }
  return z;
}

/** kleinster Abstand aller Zellen vor dem Bug bei fertigem Sitz */
function hullGap(k: KneeProfile, r: Rot, sc: number, yc: number, zc: number): number {
  let g = Infinity;
  for (let i = 0; i < r.dy.length; i++) {
    const b = bandOf(r.ax[i] * sc);
    if (b < 0) continue;
    const f = kneeFront(k, b, yc + r.dy[i] * sc);
    if (!Number.isFinite(f)) continue;
    const d = zc + r.dz[i] * sc - f;
    if (d < g) g = d;
  }
  return g;
}

/** Bewertung eines Sitzes bei (Neigung, Maßstab, Höhe): null = unzulässig */
function evalSeat(k: KneeProfile, sp: SpritAxis, r: Rot, t: number, sc: number, yc: number, low0: number, target: number): FigSeat | 'sprit' | null {
  const zc = needZ(k, r, sc, yc);
  if (!Number.isFinite(zc)) return null;
  let sprit = Infinity, top = -Infinity, low = Infinity;
  for (let i = 0; i < r.topY.length; i++) {
    const y = yc + r.topY[i] * sc, z = zc + r.topZ[i] * sc;
    const g = spritGap(sp, y, z);
    if (g < sprit) sprit = g;
    if (y > top) top = y;
  }
  if (sprit < FIG_SEAT.spritClear) return 'sprit';
  for (let i = 0; i < r.botY.length; i++) { const y = yc + r.botY[i] * sc; if (y < low) low = y; }
  if (low < low0) return null;
  const free = spritUnder(sp, zc + ((r.zMin + r.zMax) / 2) * sc);
  const fill = (top - low) / free;
  if (fill > FIG_SEAT.fillMax) return null;
  const depth = zc - coreFront(k, yc);
  // 4.9.8c-7: die Platte sitzt auf dem Knie (Kern vorhanden) und die Konsole bleibt ein Kragstein – keine Figur auf einem langen Balken
  if (!Number.isFinite(depth) || depth > FIG_SEAT.conMaxK * target) return null;
  return { y: yc, z: zc, tilt: t, scale: sc, sprit, low, hull: hullGap(k, r, sc, yc, zc), top, free, fill, len: r.lenAlong * sc, target, depth };
}

/**
 * Sitz einer Figur an einer Klasse (null: passt nirgends). Gesucht wird je Neigung der Figur der größte Maßstab bis zur Ziel-Länge, der
 * irgendwo zwischen Wasser und Bugspriet passt; Sieger ist der größte Maßstab (Spielraum `pitchSlack`), darin die Neigung am nächsten am Wunschwert.
 */
export function figureheadSeat(k: KneeProfile, sp: SpritAxis, L: number, shape: FigShape, fig: string, target: number): FigSeat | null {
  const S = FIG_SEAT, P = FIG_PITCH[fig] ?? PITCH_DEFAULT;
  const low0 = Math.max(S.lowMin, S.lowK * L);
  let best: FigSeat | null = null;
  const cands: FigSeat[] = [];
  for (let t = P.min; t <= P.max + 1e-9; t += S.tiltStep) {
    const r = rotated(shape, t, sp.tilt);
    const sCap = (target * (1 + S.lenOver)) / r.lenAlong;
    // die tiefste mögliche Plattenhöhe (Unterkante auf low0) und eine sichere Obergrenze (Bugspriet-Spitze)
    let found: FigSeat | null = null;
    const tryScale = (sc: number): FigSeat | null => {
      let yLo = Infinity;
      for (const v of r.botY) yLo = Math.min(yLo, low0 - v * sc);
      const ok: FigSeat[] = [];
      for (let yc = yLo; yc <= sp.tip.y + 2; yc += S.yStep) {
        const s = evalSeat(k, sp, r, t, sc, yc, low0, target);
        if (s === 'sprit') { if (ok.length) break; continue; }
        if (s) ok.push(s);
      }
      if (!ok.length) return null;
      // 4.9.8c-7: unter dem hohen Bugspriet ist die zulässige Spanne groß – gewählt wird die Lage mit der kürzesten Konsole (die Figur wächst
      // aus dem Knie heraus statt auf einem langen Balken davor zu schweben), bei gleicher Tiefe (± `depthTie`) die tiefere
      // Füllhöhe ab `fillMin` geht vor (die Figur füllt den Raum unter dem Rundholz), darunter nur, wenn keine Lage sie erreicht
      const full = ok.filter((s) => s.fill >= S.fillMin);
      const pool = full.length ? full : ok;
      let pick = pool[0];
      for (const s of pool) if (s.depth < pick.depth - S.depthTie) pick = s;
      return pick;
    };
    // grob in 4-%-Schritten abwärts, dann in 1-%-Schritten zurück nach oben
    let sc = sCap, hit: FigSeat | null = null;
    for (; sc >= S.minScale - 1e-9; sc -= sCap * S.scaleStep * 4) {
      if (best && sc < best.scale / (1 + S.pitchSlack)) break;
      hit = tryScale(sc);
      if (hit) break;
    }
    if (hit) {
      found = hit;
      for (let up = sc + sCap * S.scaleStep; up < Math.min(sCap, sc + sCap * S.scaleStep * 4) + 1e-9; up += sCap * S.scaleStep) {
        const h = tryScale(up);
        if (!h) break;
        found = h;
      }
    }
    if (!found) continue;
    cands.push(found);
    if (!best || found.scale > best.scale) best = found;
  }
  if (!best) return null;
  const top = best.scale;
  let pick = best;
  for (const c of cands) if (c.scale >= top / (1 + S.pitchSlack) && Math.abs(c.tilt - P.pref) < Math.abs(pick.tilt - P.pref)) pick = c;
  return pick;
}

/** Obere Umrisslinie in Schiffskoordinaten ab dem höchsten Punkt nach vorn (Vertrag von `bowRig`: Vorstag über die Figur) */
export function seatProfile(seat: { y: number; z: number; tilt: number; scale: number }, shape: FigShape): { front: number; top: number; profile: { z: number; y: number }[] } {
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

/**
 * Galions-Konsole hinter der Platte: Höhenzeilen [y, z hinten] über die Plattenhöhe (gedreht) und eine Unterseite, die vom Fuß der Platte
 * schräg zurück zum Knie läuft. z hinten = vorderste Fläche des Knie-Kerns (|x| ≤ 0,12) minus `back` Überlappung; über dem Knie bleibt die
 * oberste Knie-Lage. Rückgabe in Schiffskoordinaten; das Spiel baut daraus das Netz (cosmeticFit.ts).
 */
export function seatConsole(k: KneeProfile, seat: { y: number; z: number; tilt: number; scale: number }, shape: FigShape, back = 0.04): [number, number][] {
  const h = (shape.plate[1] * seat.scale) / 2, c = Math.cos(seat.tilt);
  const y0 = seat.y - h * c, y1 = seat.y + h * c;
  let kTop = -Infinity, kTopZ = Number.NaN;
  k.front[0].forEach((v, i) => { const y = k.y0 + i * k.dy; if (v !== null && y > kTop) { kTop = y; kTopZ = v; } });
  const rows: [number, number][] = [];
  // Unterseite: vom Plattenfuß 0,6 × Konsolentiefe schräg nach unten-hinten (Kragstein), höchstens bis zur Hälfte der Plattenhöhe
  const zFoot = coreFront(k, y0);
  const drop = Number.isFinite(zFoot) ? Math.min(h, Math.max(0, (seat.z - zFoot) * 0.6)) : 0;
  // nie unter die Wasserlinie (die Schegg läuft dort im Knie aus)
  const yStart = Math.min(y0, Math.max(FIG_SEAT.conLow, y0 - drop));
  const m = Math.max(2, Math.ceil((y1 - yStart) / FIG_SEAT.conStep));
  for (let i = 0; i <= m; i++) {
    const y = yStart + ((y1 - yStart) * i) / m;
    let z = y > kTop ? kTopZ : coreFront(k, y);
    if (!Number.isFinite(z)) z = kTopZ;
    rows.push([+y.toFixed(4), +(z - back).toFixed(4)]);
  }
  return rows;
}
