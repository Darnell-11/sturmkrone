/**
 * Patch 4.9.8b – Regeln des Insellebens (rein, ohne three.js): erlaubte Animationen (Emote-Verbot), Blick der Bewohner zur Spielfigur,
 * vorausschauendes Ausweichen und die Pegel des Lebens-Klangs. Die Engine fragt nur diese Datei – Tests prüfen sie direkt.
 */
import type { DayPhase, WeatherMode } from './islandLifeBlueprint';
import { dayPhase } from './npcSchedule';

// ---------- Animationen ----------

/**
 * Einzige Clips, die Bewohner (Haupt- und Fill-Figuren) spielen dürfen: ruhiges Stehen, Gehen, Arbeiten, Sitzen auf Möbeln, Zeigen/Reichen.
 * Kein Winken, Jubeln, Hüpfen, Armereißen, Klatschen, kein Sitzen auf dem Boden.
 */
export const NPC_CLIPS = [
  'Idle_A', 'Idle_B', 'mc:02_walk', 'mc:03_jog',
  'Interact', 'PickUp', 'Hammering', 'Working_A', 'Working_B', 'Working_C', 'Sawing', 'Holding_A', 'Holding_C',
  'Sit_Chair_Down', 'Sit_Chair_Idle', 'Sit_Chair_StandUp',
] as const;
export type NpcClip = typeof NPC_CLIPS[number];
/** Gesperrte Gesten (Billig-Emotes): Winken, Jubeln, Boden-Sitzen, Hüpfen, Arme hoch, Klatschen */
export const FORBIDDEN_EMOTES = ['Waving', 'Cheering', 'Sit_Floor_Idle', 'Sit_Floor_Down', 'Sit_Floor_StandUp', 'Jump_Full_Short', 'Jump_Full_Long', 'Jump_Idle', 'Jump_Start', 'Jump_Land', 'Ranged_Magic_Raise', 'Skeletons_Taunt', 'Push_Ups', 'Sit_Ups'] as const;
/**
 * 4.9.8b-Polish: gesperrte Gangarten der Bewohner – die KayKit-Gänge sitzen schief auf der Hero-Figur (Ausfallschritt, Oberschenkel durch die
 * Hose); Bewohner gehen nur mit dem Gehen des Helden (`mc:02_walk`) und laufen im Orkan mit dem reparierten Jog (`mc:03_jog`)
 */
export const FORBIDDEN_GAITS = ['Walking_A', 'Walking_B', 'Walking_C', 'Running_A', 'Running_B', 'Walking_Backwards'] as const;
export function npcClipAllowed(name: string): name is NpcClip { return (NPC_CLIPS as readonly string[]).includes(name); }

// ---------- Haar und Bart ----------

/**
 * 4.9.8b-Polish: natürliche Haar- und Bartfarben der Bewohner (Bart folgt dem Haar). Die hellen Töne der Editor-Palette (Sonnenblond, Platin,
 * Blaugrau) kippten im Bart-Shader (Sättigung × 1,6) ins Gelbgrüne. Gewichtet: dunkelbraun, schwarz, grau, rotbraun, strohblond.
 */
export const NPC_HAIR = [
  '#3A2618', '#3A2618', '#4E3222', '#4E3222', '#5A3A22', // dunkelbraun
  '#1E1A18', '#1E1A18', // schwarz
  '#6E6A66', '#8C8A88', // grau (Salz & Pfeffer, ergraut)
  '#6E3A22', '#5E3020', // rotbraun
  '#8A6A42', // strohblond (gedeckt)
] as const;
export function npcHair(seed: number): string { return NPC_HAIR[((seed >>> 7) ^ (seed >>> 19)) % NPC_HAIR.length]; }

// ---------- Blick ----------

/**
 * Blick zur Spielfigur: nur in Reichweite und im Sichtfeld, Kopf (höchstens 10 – 15 % Oberkörper), hart begrenzt auf ±50°; halten 1,5 – 3 s,
 * dann zurück; wer arbeitet oder spricht, schaut nur kurz auf. Anteile je Knochen für `Character.setGaze`.
 */
export const GAZE = {
  range: 4.5,
  fov: (70 * Math.PI) / 180,
  yawMax: (50 * Math.PI) / 180,
  hold: [1.5, 3.0] as const,
  glance: [0.55, 0.9] as const,
  rest: [3.5, 7.0] as const,
  /** Nachführ-Tempo (ruhiger als die Spielfigur) */
  speed: 3.4,
  /** Anteile der Drehung: Kopf und Hals 88 %, oberer Rücken 12 % */
  share: { spine: 0, chest: 0.04, upperChest: 0.08, neck: 0.36, head: 0.52 },
} as const;

/** Anteil des Oberkörpers an der Blickdrehung (Test: 10 – 15 %) */
export function gazeTorsoShare(): number { const s = GAZE.share; return s.spine + s.chest + s.upperChest; }

/** Blick-Zustand einer Figur (rein; `rnd` liefert 0 … 1) */
export class GazeTracker {
  /** schaut gerade hin */
  looking = false;
  private t = 0;
  private rest = 0;
  /** Seitenwinkel des Blicks (rad, begrenzt) – nur zur Anzeige und Prüfung */
  yaw = 0;

  /**
   * `dist` = Abstand zur Spielfigur, `rel` = Winkel zwischen Blickrichtung der Figur und Spielfigur (rad, −π … π), `busy` = arbeitet/spricht.
   * Gibt zurück, ob die Figur jetzt hinschaut.
   */
  update(dt: number, dist: number, rel: number, busy: boolean, rnd: () => number): boolean {
    const inView = dist < GAZE.range && Math.abs(rel) < GAZE.fov;
    if (this.looking) {
      this.t -= dt;
      if (this.t <= 0 || !inView) {
        this.looking = false;
        this.rest = GAZE.rest[0] + rnd() * (GAZE.rest[1] - GAZE.rest[0]);
      }
    } else {
      this.rest -= dt;
      if (inView && this.rest <= 0) {
        this.looking = true;
        const r = busy ? GAZE.glance : GAZE.hold;
        this.t = r[0] + rnd() * (r[1] - r[0]);
      }
    }
    this.yaw = this.looking ? clampGaze(rel) : 0;
    return this.looking;
  }
  reset() { this.looking = false; this.t = 0; this.rest = 0; this.yaw = 0; }
}

export function clampGaze(rel: number): number { return Math.max(-GAZE.yawMax, Math.min(GAZE.yawMax, rel)); }

// ---------- Ausweichen ----------

/** 6.0: Zuschlag beim Aufstellen in den Häfen (m): Podeste bis `PORCH` + Dachstufe über dem Gelände zählen als Boden */
export const PORCH = 0.45;
/** Persönlicher Raum: Abstand zwischen zwei Figuren, Spielfigur bekommt mehr Platz; Vorausschau in Sekunden */
export const SPACE = { npc: 0.85, player: 1.15, horizon: 2.4, look: 6, maxSide: 0.9, sprint: 4.2, shoulder: 1.5 } as const;

/**
 * Vorausschauendes Ausweichen (rein): Mittelpunkt (px, pz), eigene Geschwindigkeit (vx, vz), Nachbarn als flache Liste [x, z, vx, vz, raum] × n.
 * Ergebnis in `out`: `side` = gewünschter Seitenversatz (m, + = rechts der Gehrichtung), `slow` = Tempo-Faktor 0,35 … 1 (Gegenverkehr).
 * Die Figur schiebt nie andere – sie plant den eigenen Weg um.
 */
export function avoidStep(px: number, pz: number, vx: number, vz: number, others: ArrayLike<number>, n: number, out: { side: number; slow: number }): { side: number; slow: number } {
  const sp = Math.hypot(vx, vz);
  out.side = 0; out.slow = 1;
  if (sp < 0.05) return out;
  const fx = vx / sp, fz = vz / sp, rx = fz, rz = -fx;
  let side = 0, slow = 1;
  for (let i = 0; i < n; i++) {
    const o = i * 5, dx = others[o] - px, dz = others[o + 1] - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 > SPACE.look * SPACE.look || d2 < 1e-6) continue;
    const ux = others[o + 2] - vx, uz = others[o + 3] - vz, R = others[o + 4];
    const uu = ux * ux + uz * uz;
    const t = uu > 1e-6 ? Math.max(0, Math.min(SPACE.horizon, -(dx * ux + dz * uz) / uu)) : 0;
    const cx = dx + ux * t, cz = dz + uz * t, close = Math.hypot(cx, cz);
    if (close >= R) continue;
    // nur, was vor mir liegt (oder mir entgegenkommt)
    if (dx * fx + dz * fz < -0.3) continue;
    const w = ((R - close) / R) * (1 - t / (SPACE.horizon * 1.2));
    // weg von der Stelle der größten Nähe; genau mittig: rechts halten
    const lat = cx * rx + cz * rz;
    side += (lat > 0.05 ? -1 : lat < -0.05 ? 1 : 1) * w;
    if (t < 1.2) slow = Math.min(slow, 0.35 + 0.65 * (close / R));
  }
  out.side = Math.max(-1, Math.min(1, side)) * SPACE.maxSide;
  out.slow = slow;
  return out;
}

// ---------- Klang des Lebens ----------

/** Zielpegel 0 … 1 des Lebens-Klangs je Tageszeit und Wetter (weich überblendet in `islandSoundscape`) */
export interface LifeAudioLevels { market: number; hammer: number; gulls: number; tavern: number }
const MARKET: Record<DayPhase, number> = { morgen: 0.8, mittag: 1, abend: 0.3, nacht: 0 };
const TAVERN: Record<DayPhase, number> = { morgen: 0.2, mittag: 0.4, abend: 1, nacht: 0.75 };
const WEATHER_K: Record<WeatherMode, number> = { klar: 1, regen: 0.45, sturm: 0.12, orkan: 0 };

export function lifeAudioLevels(hour: number, weather: WeatherMode, out: LifeAudioLevels): LifeAudioLevels {
  const ph = dayPhase(hour), h = ((hour % 24) + 24) % 24, day = h >= 6 && h < 20, wk = WEATHER_K[weather];
  // Markt: am Abend nur noch Ausklang bis 21 Uhr, danach still (nachts sind Markt, Hammer und Möwen aus, die Taverne murmelt)
  out.market = h >= 21 || h < 6 ? 0 : MARKET[ph] * wk;
  // Amboss: die Schmiede arbeitet von 7 bis 19 Uhr (die Schläge selbst kommen vom Schmied, das ist nur die Freigabe)
  out.hammer = h >= 7 && h < 19 ? 1 : 0;
  out.gulls = day ? (weather === 'klar' ? 1 : weather === 'regen' ? 0.5 : weather === 'sturm' ? 0.2 : 0) : 0;
  // im Unwetter sitzt die Stadt in der Taverne
  out.tavern = weather === 'orkan' || weather === 'sturm' ? 1 : TAVERN[ph];
  return out;
}

// ---------- Tierwelt ----------

/** Zahlen der Tierwelt (Meter, Sekunden) */
export const FAUNA = {
  /** Möwen: Zahl im Schwarm, Auffliegen bei Annäherung, Flugtempo */
  gulls: 16, gullFlee: 4, gullSpeed: 7.5,
  /** Fische je Schwarm, Fluchtradius vor Rumpf/Schwimmer, Mindesttiefe unter der Oberfläche */
  fishPer: 7, fishFlee: 5.5, fishMinDepth: 1.0,
  /** Krabben je Linie, Ausweichen vor der Spielfigur */
  crabsPer: 4, crabFlee: 2.2,
  /** Katzen weichen einem Sprint unter 3 m, Hunde drehen den Kopf unter 6 m */
  catFlee: 3, dogLook: 6,
  /** 4.9.8b-Polish: Hunde-Trab (diagonale Beinpaare: vorn links + hinten rechts gleichphasig), Schritte je Meter, Beinschwung (rad) */
  dogTrot: { stepsPerM: 1.6, swing: 0.5 },
  /** 4.9.8b-Polish: Katzen-Schwanz aus drei Gliedern in S-Form (Grundbiegung je Glied, rad), langsame Welle */
  catTail: { segs: 3, bend: [0.55, -0.7, 0.6] as const, wave: 0.25 },
} as const;

/** Verhalten der Tierwelt je Uhrzeit und Wetter (rein, getestet) */
export interface FaunaState {
  /** Anteil der Möwen in der Luft (Rest sitzt), Anteil überhaupt sichtbarer Möwen, Höhenfaktor der Flugkreise */
  gullsFly: number; gullsShown: number; gullHeight: number;
  /** Tiefenfaktor der Fischschwärme (1 = normal, Unwetter tiefer) */
  fishDepth: number;
  /** Hunde und Katzen unter Dach */
  dogsShelter: boolean; catsShelter: boolean;
  /** Krabben sichtbar */
  crabs: boolean;
}

export function faunaState(hour: number, weather: WeatherMode, out: FaunaState): FaunaState {
  const h = ((hour % 24) + 24) % 24, day = h >= 6 && h < 20;
  out.gullsShown = weather === 'orkan' ? 0 : weather === 'sturm' ? 0.3 : 1;
  out.gullsFly = weather === 'orkan' ? 0 : !day ? 0 : weather === 'sturm' ? 1 : weather === 'regen' ? 0.35 : 0.65;
  out.gullHeight = weather === 'sturm' ? 0.4 : weather === 'regen' ? 0.75 : 1;
  out.fishDepth = weather === 'orkan' ? 2.6 : weather === 'sturm' ? 1.8 : 1;
  out.dogsShelter = weather !== 'klar';
  out.catsShelter = weather !== 'klar';
  out.crabs = weather !== 'orkan' && weather !== 'sturm';
  return out;
}

/**
 * 4.9.8b-MemOpt: Pause des Insellebens auf hoher See. Abstand = Entfernung zur Küste der Heimatinsel (Mitte minus Radius) in Metern; weiter als
 * `out` ruhen Bewohner und Tiere, ab `back` laufen sie weiter (Spanne gegen Flattern an der Grenze).
 */
export const LIFE_PAUSE = { out: 400, back: 380 } as const;

/** Nächster Pausen-Zustand (rein): bleibt in der Spanne zwischen `back` und `out` beim alten Wert */
export function lifePauseNext(paused: boolean, shore: number): boolean {
  if (!paused) return shore > LIFE_PAUSE.out;
  return shore > LIFE_PAUSE.back;
}
