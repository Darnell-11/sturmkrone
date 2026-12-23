// Meerestiere 6.0 – Regeln (rein, ohne three.js): Bewegungsablauf des Wals (Atemzüge, Buckel, Abtauchen, Fluke), Plätze der Delfinschule an der
// Bugwelle, Schwimmbahn der Fischschwärme. Darstellung: `world/seaFauna.ts`, Modelle: `world/fauna600.ts`.
import { clamp01, smoothstep } from '../core/mathUtil';

const TAU = Math.PI * 2;

/** Lagunen der aufgebauten Inseln in Weltkoordinaten (meldet `islands600/island600.ts` an) */
export interface LagoonAt { x: number; z: number; r: number }
export const LAGOONS = new Map<string, LagoonAt>();

/** Weicher Verlauf durch Stützwerte (Hermite, Steigungen aus den Nachbarn; außerhalb gelten die Randwerte) */
export function keyed(t: number, T: readonly number[], V: readonly number[]): number {
  const n = T.length;
  if (t <= T[0]) return V[0];
  if (t >= T[n - 1]) return V[n - 1];
  let i = 1;
  while (T[i] < t) i++;
  const a = i - 1, h = T[i] - T[a], u = (t - T[a]) / h;
  const m0 = a > 0 ? (V[i] - V[a - 1]) / (T[i] - T[a - 1]) : 0, m1 = i < n - 1 ? (V[i + 1] - V[a]) / (T[i + 1] - T[a]) : 0;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * V[a] + (u3 - 2 * u2 + u) * h * m0 + (3 * u2 - 2 * u3) * V[i] + (u3 - u2) * h * m1;
}

// ---------- Wal ----------

/** Begegnung mit einem Buckelwal: selten genug, dass man hinsieht; Zeiten in s, Strecken in m */
export const WHALE = {
  size: 14,
  /** Pause zwischen zwei Begegnungen, erste Begegnung nach dem Betreten der Welt */
  gap: [150, 280] as const, first: 50,
  /** Schwimmtempo an der Oberfläche */
  speed: 2.4,
  /** Atemzüge je Auftritt, Dauer des Auftauchens und eines Atemzugs */
  breaths: 3, rise: 5, breath: 9,
  /** Abtauchen: Dauer bis der Wal ganz verschwunden ist */
  dive: 12.5,
  /** Kommt ein Schiff näher als das (Rumpfmitte), taucht er sofort ab */
  shy: 26,
  /** seitlicher Abstand zum Kurs des Schiffs, Mindestabstand zum Ufer */
  side: [42, 82] as const, shore: 70,
  /** Spritzloch und Hinterkante der Fluke am Körper (Körperlängen: Höhe, längs) */
  nose: [0.062, 0.3] as const, fluke: [0.005, -0.505] as const, flukeSpan: 0.165,
} as const;
/** Beginn des Abtauchens und Ende des Auftritts (s nach dem Start) */
export const WHALE_DIVE = WHALE.rise + WHALE.breaths * WHALE.breath;
export const WHALE_END = WHALE_DIVE + WHALE.dive;

export type WhalePhase = 'steigt' | 'blas' | 'ruecken' | 'abtauchen' | 'fluke' | 'weg';
export interface WhalePose {
  phase: WhalePhase;
  /** Höhe der Körpermitte über dem Wasser (m), Nase hoch (+, Bogenmaß), Wölbung (Nase und Schwanz hängen), Anteil des Schwimmtempos */
  y: number; pitch: number; arch: number; run: number;
}

const D_T = [0, 2.4, 4.4, 6.3, 7.8, 9.4, WHALE.dive] as const;
const D_Y = [-0.58, -0.5, -1.75, -3.55, -4.25, -6.2, -13] as const;
const D_P = [0.02, -0.3, -0.78, -1.16, -1.34, -1.42, -1.42] as const;
/** Beim Abtauchen krümmt er sich zum Buckel: Kopf und Schwanzstiel hängen unter Wasser, erst dann hebt sich die Fluke */
const D_A = [0.4, 0.98, 0.95, 0.42, 0.16, 0.08, 0.05] as const;

/** Haltung des Wals zur Zeit `t` nach Beginn seines Auftritts */
export function whalePose(t: number, out: WhalePose): WhalePose {
  if (t < 0 || t >= WHALE_END) { out.phase = 'weg'; out.y = -14; out.pitch = 0; out.arch = 0; out.run = 0; return out; }
  if (t < WHALE.rise) {
    const u = smoothstep(0, 1, t / WHALE.rise);
    out.phase = 'steigt'; out.y = -7 + 6.42 * u; out.pitch = 0.24 * (1 - u) + 0.08 * u; out.arch = 0.1 + 0.16 * u; out.run = 1;
    return out;
  }
  if (t < WHALE_DIVE) {
    // ein Atemzug: Kopf hebt sich, Blas, der Rücken rollt mit der Finne durch, sinkt knapp unter die Oberfläche, kommt wieder
    const b = ((t - WHALE.rise) % WHALE.breath) / WHALE.breath, last = t - WHALE.rise >= (WHALE.breaths - 1) * WHALE.breath;
    out.phase = b < 0.22 ? 'blas' : 'ruecken';
    out.y = keyed(b, [0, 0.16, 0.42, 0.66, 0.84, 1], [-0.58, -0.24, -0.6, last ? -1.0 : -1.95, last ? -0.8 : -1.75, -0.58]);
    out.pitch = keyed(b, [0, 0.14, 0.4, 0.62, 0.84, 1], [0.08, 0.118, -0.07, -0.09, 0.06, last ? 0.02 : 0.08]);
    out.arch = keyed(b, [0, 0.14, 0.4, 0.62, 0.84, 1], [last && t - WHALE.rise > (WHALE.breaths - 0.5) * WHALE.breath ? 0.4 : 0.26, 0.28, 0.66, 0.74, 0.5, last ? 0.4 : 0.26]); out.run = 1;
    return out;
  }
  const d = t - WHALE_DIVE;
  out.phase = d < 3.6 ? 'abtauchen' : 'fluke';
  out.y = keyed(d, D_T, D_Y); out.pitch = keyed(d, D_T, D_P); out.arch = keyed(d, D_T, D_A);
  out.run = 1 - 0.72 * smoothstep(1.5, 6.5, d);
  return out;
}

/** Wie viel Wasser läuft gerade von der Haut ab (0 … 1)? Voll, sobald ein Körperteil durch die Oberfläche bricht, danach reißt der Film auf */
export function whaleRun(t: number): number {
  if (t < WHALE_DIVE) {
    if (t < WHALE.rise) return smoothstep(2.2, 3.6, t);
    const b = (t - WHALE.rise) % WHALE.breath, last = t - WHALE.rise >= (WHALE.breaths - 1) * WHALE.breath;
    // nach dem Blas trocknet er ab; vor dem nächsten Atemzug kommt er nass wieder hoch
    return Math.max(0.16, 1.08 - 0.19 * b, (last ? 0.55 : 1) * smoothstep(6.4, 7.6, b));
  }
  const d = t - WHALE_DIVE;
  return d < 4 ? Math.max(0.55, smoothstep(2.8, 4, d)) : Math.max(0.3, 1.05 - (d - 4) * 0.11);
}

/** Höhe über dem Wasser und Strecke nach vorn eines Körperpunkts (Höhe `ly`, längs `lz` in Körperlängen) bei dieser Haltung (m) */
export function bodyPoint(p: WhalePose, size: number, ly: number, lz: number, out: { up: number; ahead: number }) {
  const y = (ly - p.arch * lz * lz) * size, z = lz * size, s = Math.sin(p.pitch), c = Math.cos(p.pitch);
  out.up = p.y + y * c + z * s; out.ahead = z * c - y * s;
  return out;
}

/** Umriss des Walkörpers (Körperlängen) an den Stellen `s` von der Schnauze: Oberkante, halbe Breite, Höhe der größten Breite (aus `tools/blender/fauna600/wal.py`) */
const HULL_S = [0, 0.045, 0.12, 0.21, 0.32, 0.46, 0.6, 0.72, 0.86, 0.965, 1] as const;
const HULL_T = [0.002, 0.0225, 0.036, 0.0545, 0.079, 0.09, 0.0825, 0.0655, 0.0365, 0.016, 0.006] as const;
const HULL_W = [0.01, 0.053, 0.076, 0.09, 0.101, 0.0965, 0.0715, 0.0435, 0.019, 0.01, 0.005] as const;
const HULL_M = [-0.006, -0.0165, -0.025, -0.0245, -0.014, -0.001, 0.006, 0.0085, 0.006, 0.0025, 0.001] as const;

/**
 * Wo teilt der Wal an der Stelle `lz` (Körperlängen, vorn +) die Oberfläche? Halbe Breite des Körpers in der Wasserlinie (m; 0 = ganz unter Wasser),
 * Höhe des Rückens darüber und Strecke nach vorn. Daran liegen Schaumsaum und ablaufendes Wasser.
 */
export function waterlineAt(p: WhalePose, size: number, lz: number, out: { hw: number; up: number; ahead: number }) {
  const s = 0.5 - lz, c = Math.max(0.2, Math.cos(p.pitch)), sn = Math.sin(p.pitch), bend = p.arch * lz * lz;
  const t = keyed(s, HULL_S, HULL_T), m = keyed(s, HULL_S, HULL_M), y = (-p.y / size - lz * sn) / c, ly = y + bend;
  out.up = (t - ly) * c * size; out.ahead = (lz * c - y * sn) * size;
  if (ly >= t) { out.hw = 0; return out; }
  const e = Math.max(0, (ly - m) / (t - m));
  out.hw = keyed(s, HULL_S, HULL_W) * Math.sqrt(Math.max(0, 1 - e * e)) * size;
  return out;
}

/** Schwanzschlag des Schwimm-Shaders (`render/wind.ts`) für einen Körperpunkt, damit Tropfen an der Fluke hängen (m, entlang der Körper-Hochachse) */
export function flapAt(time: number, size: number, lz: number, id = 0): number {
  const w = clamp01(0.5 - lz), P = time * Math.min(24 / size, 13) + id * 2.17;
  return 0.092 * (0.05 + 0.95 * w * w) * Math.sin(P - w * 3.4) * size;
}

/** Startort des Wals vor dem fahrenden Schiff: längs voraus so weit, dass man ihn auf halber Strecke querab hat; `side` = ±1 */
export function whaleStart(speed: number, side: number, r1: number, out: { ahead: number; lat: number }) {
  out.ahead = 62 + Math.min(16, Math.max(0, speed)) * 15;
  out.lat = side * (WHALE.side[0] + (WHALE.side[1] - WHALE.side[0]) * r1);
  return out;
}

// ---------- Delfine ----------

/** Delfinschule: reitet die Bugwelle; Zeiten in s */
export const POD = {
  max: 9, min: 6, size: 2.6,
  /** Pause zwischen zwei Besuchen, erster Besuch, Dauer am Bug */
  gap: [38, 85] as const, first: 14, stay: [26, 42] as const,
  /** Fahrt, ab der sie kommen und unter der sie abdrehen (m/s) */
  minSpeed: 4, dropSpeed: 1.6,
  arrive: 7, leave: 6,
} as const;

/** Platz des Delfins `i` in der Bugwelle: längs vor der Schiffsmitte und seitlich (m); `L`, `W` = Länge und Breite des Schiffs */
export function podSlot(i: number, L: number, W: number, out: { along: number; lat: number }) {
  const h = L / 2, w = W / 2, s = i % 2 ? -1 : 1;
  switch (i) {
    case 0: out.along = h + 3.4; out.lat = 1.7; break;
    case 1: out.along = h + 2.1; out.lat = -2.3; break;
    case 2: out.along = h + 6.2; out.lat = -0.5; break;
    // Flanken: dort steht die Bugwelle, der Rumpf wird nach hinten breiter
    default: { const k = (i - 3) >> 1; out.along = h - 1.5 - k * 3.1 - (i % 2) * 1.2; out.lat = s * (w * Math.min(1, 0.55 + k * 0.2) + 2.1 + k * 0.7); }
  }
  return out;
}

/** Wie nah ist der Delfin an seinem Platz? 0 = weit achteraus (kommt oder geht), 1 = am Bug */
export function podNear(t: number, stay: number): number {
  return smoothstep(0, POD.arrive, t) * (1 - smoothstep(POD.arrive + stay, POD.arrive + stay + POD.leave, t));
}
export const podLife = (stay: number): number => POD.arrive + stay + POD.leave;

// ---------- Fischschwarm ----------

export const SHOAL = {
  /** Schwärme zugleich, Fische je Schwarm, davon Plätze für Springer (insgesamt) */
  max: 3, fish: 20, jumpers: 4, size: 0.62,
  /** Umkreis um die Spielfigur, in dem Schwärme stehen; Tiefe unter der Oberfläche (m) */
  reach: 95, depth: [0.35, 1.25] as const,
  /** Uferabstand der Plätze im flachen Wasser (m) */
  shore: [6, 24] as const,
  speed: 0.85, scare: 8.5,
} as const;

/** Ort und Schwimmrichtung eines Schwarms auf seiner Bahn (Phase `f` in Bogenmaß, Halbmesser `r` in m); eine liegende, sich drehende Schleife */
export function shoalPath(f: number, r: number, seed: number, out: { x: number; z: number; dx: number; dz: number }) {
  const q = seed * TAU, a = 0.55 + 0.25 * Math.sin(seed * 31);
  out.x = r * Math.cos(f) + r * 0.22 * Math.cos(2 * f + q); out.z = r * a * Math.sin(f) + r * 0.3 * Math.sin(2 * f + q * 1.7);
  out.dx = -r * Math.sin(f) - r * 0.44 * Math.sin(2 * f + q); out.dz = r * a * Math.cos(f) + r * 0.6 * Math.cos(2 * f + q * 1.7);
  return out;
}

/**
 * Das Meer zeichnet undurchsichtig. Damit ein Fisch unter der Oberfläche zu sehen ist, wird er auf der Blicklinie zur Kamera bis knapp über das
 * Wasser geschoben und im selben Verhältnis verkleinert: im Bild exakt dasselbe, aber vor der Wasserfläche (und weiterhin hinter Stegen, Felsen,
 * Rümpfen). Liefert das Verhältnis 0 … 1 (0 = Kamera zu tief, nicht zeichnen).
 */
export function throughWater(camY: number, surf: number, fishY: number): number {
  const h = camY - surf - 0.16;
  return h < 0.8 || fishY > surf ? 0 : h / (camY - fishY);
}
