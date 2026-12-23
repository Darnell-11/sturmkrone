// 6.0: Kamera an Bord – Gleiten vor der Heckreling und über der Bordwand. Rein, ohne three.js und ohne Speicheranforderung je Bild.
//
// Geländer, Brustwehr und Laternen halten den Kamera-Arm nie auf (Kamera-Whitelist seit 4.9.8c-8). Auf kleinen Schiffen steht das Steuerrad aber so
// nah am Heck, dass die Wunschlage hinter der Figur IN der geschlossenen Heckreling oder in der Heck-Laterne lag (Schaluppe: 2,3 m Platz bei 3,1 m
// Arm) – eine dunkle Fläche verdeckte dann das halbe Bild. Statt zu stoßen, gleitet die Wunschlage im Schiffsraum: längs bleibt sie vor der Reling
// (mindestens `minBack` m hinter der Figur, nie an den Laternen vorbei), der fehlende Abstand kommt zum Teil als Höhe zurück, und über Reling und
// Bordwand liegt sie immer frei darüber. Quer gilt dasselbe an der Bordwand (sonst stand die Reling zwischen Linse und Figur), und dem Flaggenstock
// auf der Heckreling weicht sie seitlich aus. Alle Übergänge sind weich, die Schiffe bleiben unverändert.
import type { ShipClass } from '../data/ships';
import { gmRailY, goldMasterLayout } from '../data/shipGoldMaster';

export const DECK_GLIDE = {
  /** waagerechter Mindestabstand zur Figur längs des Schiffs (m) */
  minBack: 1.65,
  /** Luft der Linse zur Innenseite der Heckreling und über Oberkanten (m; Nahebene 0,1 m samt Ecken) */
  gap: 0.42, over: 0.45,
  /** so viel Höhe je Meter verlorenem Abstand */
  give: 0.55,
  /** Weichheit der Übergänge (m) */
  soft: 0.3,
  /** so weit vor den Heck-Laternen bleibt die Linse mindestens (m; Laternen-Halbmesser 0,22 m) – sie stehen damit immer hinter ihr */
  lamp: 0.5,
  /** Flaggenstock: seitliche Luft je Meter, den er vor der Linse steht (über dem halben Bildwinkel bei 16:9), und am Stock selbst */
  pole: 1.25, poleMin: 0.16,
  /** höchstens so viel zusätzliche Höhe aus verlorenem Abstand (m) */
  giveMax: 1.1,
} as const;

export interface DeckGlideShape {
  /** Innenseite der Heckreling und Lage der Laternen (längs, Bug = +z) */
  zIn: number; zLamp: number;
  /** Flaggenstock längs (quer immer mittschiffs) */
  zPole: number;
  /** Oberkante der Heckreling samt Mittelstück über dem Hauptdeck */
  taffTop: number;
  /** Bordwand-Oberkante über dem Hauptdeck in gleichen Abständen von `-hl` bis `+hl` */
  hl: number; rail: Float32Array;
}

const cache = new Map<string, DeckGlideShape | null>();
const RAIL_N = 33;

/** Maße je Klasse (einmal gerechnet); null = Klasse ohne Gold-Master-Maße */
export function deckGlideShape(c: ShipClass): DeckGlideShape | null {
  const hit = cache.get(c.id);
  if (hit !== undefined) return hit;
  const G = goldMasterLayout(c);
  let s: DeckGlideShape | null = null;
  if (G) {
    const hl = c.L / 2, rail = new Float32Array(RAIL_N);
    for (let i = 0; i < RAIL_N; i++) rail[i] = gmRailY(c, -hl + (2 * hl * i) / (RAIL_N - 1)) - G.deckY;
    let zLamp = -Infinity;
    for (const l of G.points.sternLamps) zLamp = Math.max(zLamp, l[2]);
    // die Heckreling steigt zur Mitte an (Mittelstück mit Wappen): 0,42 m über der Relinglinie, Leviathan 1,25 m
    const crown = c.L >= 70 ? 1.25 : 0.42;
    s = { zIn: G.quarter.z0 + 0.08, zLamp, zPole: G.points.ensign[2], taffTop: rail[0] + crown, hl, rail };
  }
  cache.set(c.id, s);
  return s;
}

/** weiches Maximum: glatt, nie unter dem größeren Wert, höchstens `w / 4` darüber */
export function softMax(a: number, b: number, w: number): number {
  const d = Math.abs(a - b);
  const m = Math.max(a, b);
  return d >= w ? m : m + ((w - d) * (w - d)) / (4 * w);
}
const ramp = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Oberkante der Bordwand über dem Hauptdeck an z */
export function railTopAt(s: DeckGlideShape, z: number): number {
  const f = Math.max(0, Math.min(RAIL_N - 1, ((z + s.hl) / (2 * s.hl)) * (RAIL_N - 1))), i = Math.min(RAIL_N - 2, Math.floor(f));
  return s.rail[i] + (s.rail[i + 1] - s.rail[i]) * (f - i);
}

/**
 * Wunschlage der Kamera im Schiffsraum (`p`: lx quer, ly über dem Hauptdeck, lz längs) an Heckreling, Laternen und Bordwand entlang führen.
 * `footZ`/`footX` = Figur längs und quer, `half` = halbe Rumpfbreite an der Kamera. Schreibt in `p` und meldet den seitlichen Ausweichschritt vor dem
 * Flaggenstock (m quer): der Blickpunkt geht um denselben Betrag mit, sonst drehte sich der Blick zum Stock zurück.
 */
export function deckGlide(s: DeckGlideShape, p: { lx: number; ly: number; lz: number }, footZ: number, half: number, footX = 0): number {
  const K = DECK_GLIDE;
  let raise = 0;
  // 1) längs: vor der Heckreling bleiben, aber nie näher als `minBack` an die Figur (steht sie selbst an der Reling, geht es darüber hinaus)
  // und nie an den Heck-Laternen vorbei (1,25 m hoch, sie stünden sonst mitten im Bild)
  const lim = Math.max(s.zLamp + K.lamp, Math.min(s.zIn + K.gap, footZ - K.minBack));
  if (p.lz < footZ && lim < footZ) {
    const z = softMax(p.lz, lim, K.soft), lost = Math.max(0, z - p.lz);
    p.lz = z;
    // 2) der verlorene Abstand kommt zum Teil als Höhe zurück: die Figur bleibt in Bildgröße, der Blick geht über sie hinweg nach vorn
    raise += lost * K.give;
  }
  // ebenso quer: vor der Bordwand bleiben, sonst stünde die Reling zwischen Linse und Figur
  const sx = p.lx >= footX ? 1 : -1, outX = p.lx * sx, limX = Math.max(half - K.gap, footX * sx + K.minBack);
  if (outX > limX - K.soft) {
    const x = -softMax(-outX, -limX, K.soft);
    raise += Math.max(0, outX - x) * K.give;
    p.lx = x * sx;
  }
  p.ly += Math.min(K.giveMax, raise);
  // 3) über den Oberkanten bleiben: Heckreling (Anlauf 1,1 m davor), Bordwand (0,7 m davor)
  let top = -1e3;
  const kr = 1 - ramp(s.zIn + 0.1, s.zIn + 1.2, p.lz);
  if (kr > 0) top = Math.max(top, s.taffTop + K.over - (1 - kr) * 1.6);
  const ks = ramp(half - 1.0, half - 0.3, Math.abs(p.lx));
  if (ks > 0 && p.lz < s.hl) top = Math.max(top, railTopAt(s, p.lz) + K.over - (1 - ks) * 1.2);
  if (top > -1e2) p.ly = softMax(p.ly, top, K.soft);
  // 4) Flaggenstock: steht er vor der Linse, rückt sie so weit zur Seite, dass er aus dem Bild ist
  const ahead = s.zPole - p.lz;
  if (ahead <= -0.2 || footZ < s.zPole) return 0;
  const need = K.poleMin + Math.max(0, ahead) * K.pole, side = Math.max(-1, Math.min(1, p.lx / 0.12)), was = p.lx;
  if (Math.abs(p.lx) < need) p.lx += (side * need - p.lx) * ramp(-0.2, 0, ahead);
  return p.lx - was;
}
