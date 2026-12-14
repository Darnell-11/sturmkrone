// Patch 4.9.6b – Echtes Motion-Capture der Spielfigur: Zuordnung, Fenster, Anime-Takt der Angriffe, Trefferpause und Schritt-Marken.
// Rein (ohne three.js), damit Tests Takt, Fenster und Schritte prüfen können. Die Clips selbst: public/assets/characters/mocap/mocap496b.glb
// (scripts/mocap496b-pack.mjs aus den Blender-Übertragungen, tools/blender/mocap496b/retarget496b.py), Marken: data/mocap496bMarks.ts.
import { MOCAP_MARKS, type MocapMarks } from './mocap496bMarks';

export type MocapId = '01_idle_hero' | '02_walk' | '03_jog' | '04_sprint' | '05_jump_air' | '06_dash' | '07_vault' | '08_combat_idle_1h'
  | '09_combat_idle_2h' | '10_attack_1h_a' | '11_attack_1h_b' | '12_attack_2h_heavy' | '13_attack_magic' | '14_hit_react';

export const MOCAP_IDS: readonly MocapId[] = ['01_idle_hero', '02_walk', '03_jog', '04_sprint', '05_jump_air', '06_dash', '07_vault',
  '08_combat_idle_1h', '09_combat_idle_2h', '10_attack_1h_a', '11_attack_1h_b', '12_attack_2h_heavy', '13_attack_magic', '14_hit_react'];

/** Datei des Animations-Bündels (unter BASE_URL); lädt nach dem Hauptmenü, nie im Vorab-Paket */
export const MOCAP_FILE = 'assets/characters/mocap/mocap496b.glb';
/** Namensvorsatz der Mocap-Aktionen an der Figur (`mc:02_walk`) */
export const MC = 'mc:';
export const mcName = (id: MocapId): string => MC + id;
export const isMc = (name: string): boolean => name.startsWith(MC);
export const mcId = (name: string): MocapId | null => (name.startsWith(MC) ? (name.slice(MC.length) as MocapId) : null);

/**
 * KayKit-Clip → Mocap-Clip, solange die Spielfigur Mocap trägt (Hafen/Spiel; nie im Editor und nie bei NPCs). Angriffe laufen nicht über
 * diese Tabelle, sondern über `mocapAttackOf` (eigener Takt), Sprung, Ausweichen und Vault über ihre Fenster.
 */
export const MOCAP_ALIAS: Readonly<Record<string, MocapId>> = Object.freeze({
  Idle_A: '01_idle_hero', Idle_B: '01_idle_hero',
  Walking_A: '02_walk', Walking_B: '02_walk',
  Running_A: '03_jog', Running_B: '04_sprint',
  Melee_2H_Idle: '09_combat_idle_2h',
  Hit_A: '14_hit_react', Hit_B: '14_hit_react',
});

/** Clips mit Schrittzyklus (Phasen-Übernahme beim Überblenden) */
export const MOCAP_LOCO: ReadonlySet<string> = new Set([mcName('02_walk'), mcName('03_jog'), mcName('04_sprint')]);
/**
 * 4.9.6c-3: Stand- und Lauf-Clips, deren eigene Drehungen von oberem Brustkorb, Hals und Schlüsselbeinen das Rig unverändert lässt (statt sie wie
 * bei KayKit absolut aus der Ruhelage zu setzen) und die keine zusätzliche Sprint-Vorlage der ganzen Figur bekommen. Kampf-Clips (08 – 13) bleiben
 * bewusst draußen: ihre abgenommene Lage im Spiel (Klinge 25°) entstand mit dem alten Rig-Verhalten.
 */
export const MOCAP_CLIP_TRUE: ReadonlySet<string> = new Set(['01_idle_hero', '02_walk', '03_jog', '04_sprint']);

/** Ausschnitte (Anteil der Clip-Dauer) für Sprung, Ausweichen und Vault */
export const MOCAP_WINDOW = Object.freeze({
  /** Absprung bis Scheitel · Fallen (gehalten) · Landung */
  jumpUp: [0.07, 0.36] as const,
  jumpFall: [0.43, 0.6] as const,
  jumpLand: [0.64, 1] as const,
  /** Anime-Dash („Soru“): der explosive Antritt des Hechtsprungs (Vorlage bis gut 60°), über die Dash-Dauer gerafft */
  dash: [0.04, 0.27] as const,
  /** Vault: Abdruck, Flug über das Hindernis, Landung (aus 4,2 s Clip) */
  vault: [0.38, 0.72] as const,
});

export const MOCAP_TUNING = Object.freeze({
  /**
   * Lauf-Stufen mit Hysterese (m/s), wenn die Gangarten der Figur nicht bekannt sind (sonst liegen die Grenzen zwischen ihren Gangarten,
   * `mocapLocoFor(…, gait)`). 4.9.6c Teil 2: Gehen ≈ 1,66, entspanntes Joggen ≈ 2,38, Sprint ≈ 5,05 m/s
   */
  // 4.9.6e-Fix: Mitten zwischen den neuen Gangarten (1,7 / 3,95 / 6,2 m/s)
  jogFrom: 2.95, jogBack: 2.7, sprintFrom: 5.1, sprintBack: 4.85,
  /**
   * Äußere Grenzen des Abspieltempos der Lauf-Clips (je Clip enger: `MOCAP_LOCO_SCALE`) – die Beine strampeln nie im Zeitraffer; das Tempo
   * der Figur ist dafür auf die natürliche Schrittlänge kalibriert (`mocapGait`), schnellere Bewegung kommt über Dash und Kampf-Schub
   */
  minScale: 0.92, maxScale: 1.08,
  /** Überblendzeiten (s) */
  locoFade: 0.22, idleFade: 0.35,
  /** Beine laufen unter einem Angriff weiter, sobald die Figur so schnell gleitet (m/s) */
  upperFrom: 1.8,
  /** Gewicht der Bein-Schicht gegen den Ganzkörper-Angriff (Verhältnis im Mischer: 19 → 95 % Beine aus dem Lauf-Clip) */
  legWeight: 19,
  /** Vault: Hindernishöhe (m über dem Fuß), Abstand des Auslösers (m), Weg über das Hindernis (m), Dauer (s) */
  vaultMinH: 0.35, vaultMaxH: 1.15, vaultReach: 1.4, vaultDist: 2.4, vaultDur: 0.85,
  /** Rig: Einblendtempo des Mocap-Anteils (1/s) und Rest der konkurrierenden prozeduralen Haltungen im Mocap (0 = ganz aus) */
  rigBlend: 5, rigKeep: 0.15,
});

/** Marken eines Clips für eine Grundfigur */
export function mocapMarks(id: MocapId, female: boolean): MocapMarks & { dur: number } {
  const m = MOCAP_MARKS[id];
  return { ...(female ? m.female : m.male), dur: m.dur };
}

/**
 * 4.9.6c Teil 2: Abspieltempo je Lauf-Clip (Gehen 0,92 – 1,08, Joggen 0,92 – 1,03, Sprint 1,00 – 1,08) – die Gangarten der Figur bleiben
 * darin (`mocapGait`), beim Anlaufen und Abbremsen hält der Clip die Grenze. Gehen bis 1,08×: die Standardfigur (Weltmaß 1, natürliches
 * Tempo 1,53 m/s) erreicht so die verlangten 1,65 m/s – Tempo und Abspieltempo bleiben gekoppelt, die Füße rutschen nicht, nur die
 * Schrittfolge wird um bis zu 8 % schneller
 */
// 4.9.6e-Fix: die verlangten Gangarten (Gehen 1,7, Joggen 3,8 – 4,1, Sprint 6,0 – 6,4 m/s) liegen über der natürlichen Schrittlänge der drei
// Clips (Gehen 1,53 / 1,40, Joggen 2,77 / 2,56, Sprint 4,65 / 4,27 m/s, Mann / Frau). Ohne Fußgleiten geht das nur über eine schnellere
// Schrittfolge: Abspieltempo = Tempo ÷ natürliches Tempo, die Grenzen reichen für beide Grundfiguren (die Frau braucht die höheren Werte).
// Die 28 Mocap-Dateien bleiben unverändert.
// 4.9.8b-Polish: Joggen höchstens 1,2× (vorher 1,56: 233 Schritte/min, Arme und Beine im Zeitraffer), Sprint 1,12× (vorher 1,46); das fehlende
// Tempo kommt aus der Schrittweite (`MOCAP_STRIDE`). Gehen unverändert (Gold-Referenz).
export const MOCAP_LOCO_SCALE: Readonly<Partial<Record<MocapId, readonly [number, number]>>> = Object.freeze({
  '02_walk': [0.92, 1.22] as const,
  '03_jog': [0.95, 1.2] as const,
  '04_sprint': [1.0, 1.12] as const,
});

/**
 * 4.9.8b-Polish: größte Streckung des Schritts je Lauf-Clip (Oberschenkel-Schwung um seine Mitte, im Rig `strideLayer`). Gehen 1 (unverändert).
 * Männlich braucht Joggen ≈ 1,19 und Sprint ≈ 1,19, weiblich (kürzere Schrittlänge) ≈ 1,29 / 1,3.
 */
export const MOCAP_STRIDE: Readonly<Partial<Record<MocapId, number>>> = Object.freeze({ '03_jog': 1.32, '04_sprint': 1.32 });
export const strideMax = (id: MocapId): number => MOCAP_STRIDE[id] ?? 1;
const scaleOf = (id: MocapId): readonly [number, number] => MOCAP_LOCO_SCALE[id] ?? [MOCAP_TUNING.minScale, MOCAP_TUNING.maxScale];

/** Natürliches Lauftempo eines Lauf-Clips (m/s im Weltmaß der Figur) */
export function mocapNaturalSpeed(id: MocapId, female: boolean, scale = 1): number {
  const s = (female ? MOCAP_MARKS[id].female : MOCAP_MARKS[id].male).speed ?? 0;
  return s * scale;
}

/**
 * 4.9.6e Drei-Stufen-Tempo: Gehen 1,65, Joggen 3,1 – 3,4 (neuer Clip „Slow Run“, natürlich ≈ 2,76 m/s), Sprint 5,3 – 5,6; Abspieltempo
 * höchstens 1,14× (`MOCAP_LOCO_SCALE`), die Füße rutschen nicht.
 * 4.9.6c Gangarten der Spielfigur (m/s): natürliche Schrittlänge der Lauf-Clips × `k`, begrenzt auf die Spielgefühl-Bänder (Teil 2: souveränes
 * Gehen 1,65 – 1,80, entspanntes Joggen 3,0 – 3,4, Sprint 4,8 – 5,2) – aber nur so weit, wie der Clip dafür innerhalb von `MOCAP_LOCO_SCALE`
 * spielt. Der neue Jogging-Clip (Mixamo „Jogging“) hat eine natürliche Schrittlänge für ≈ 2,3 m/s: das Band ist mit sauberen Füßen nicht
 * erreichbar, darum joggt die Figur mit dem schnellsten erlaubten Abspieltempo (1,03 → ≈ 2,38 m/s).
 */
// 4.9.6e-Fix: Gehen 1,7, Joggen 3,95 (Band 3,8 – 4,1), Sprint 6,2 m/s (Band 6,0 – 6,4) – gemessen im Live-Build mit echten Tasten
export const MOCAP_GAIT = Object.freeze({
  k: 1,
  walk: [1.7, 1.75] as const,
  jog: [3.95, 4.05] as const,
  sprint: [6.2, 6.35] as const,
});

export interface MocapGait { walk: number; jog: number; sprint: number }

/** Gangarten einer Grundfigur (`scale` = Weltmaß der Figur); schreibt in `out` (keine Speicheranforderung je Bild) */
export function mocapGait(female: boolean, scale = 1, out: MocapGait = { walk: 0, jog: 0, sprint: 0 }): MocapGait {
  const G = MOCAP_GAIT;
  const band = (id: MocapId, b: readonly [number, number]) => {
    const n = mocapNaturalSpeed(id, female, scale), v = n * G.k;
    const w = v < b[0] ? b[0] : v > b[1] ? b[1] : v;
    // die Füße rutschen nie: das Band gilt nur, solange der Clip dafür innerhalb seiner Abspiel-Grenzen läuft (die weibliche Figur geht mit
    // ihrer kürzeren Schrittlänge darum etwas langsamer)
    const sc = scaleOf(id), lo = n * sc[0], hi = n * sc[1] * strideMax(id);
    return w < lo ? lo : w > hi ? hi : w;
  };
  out.walk = band('02_walk', G.walk);
  out.jog = band('03_jog', G.jog);
  out.sprint = band('04_sprint', G.sprint);
  return out;
}

/** Abspieltempo eines Lauf-Clips für ein Tempo (m/s): Füße rollen ab statt zu rutschen */
export function mocapLocoScale(id: MocapId, mps: number, female: boolean, scale = 1): number {
  const n = mocapNaturalSpeed(id, female, scale);
  if (!(n > 0)) return 1;
  const k = mps / n, sc = scaleOf(id);
  return k < sc[0] ? sc[0] : k > sc[1] ? sc[1] : k;
}

/** 4.9.8b-Polish: Schrittweite (≥ 1) zu Tempo und Abspieltempo: was der Clip im erlaubten Takt nicht schafft, trägt der längere Schritt */
export function mocapStride(id: MocapId, mps: number, female: boolean, scale = 1): number {
  const n = mocapNaturalSpeed(id, female, scale), mx = strideMax(id);
  if (!(n > 0) || mx <= 1) return 1;
  const k = mps / (n * mocapLocoScale(id, mps, female, scale));
  return k < 1 ? 1 : k > mx ? mx : k;
}

/**
 * Lauf-Stufe zum Tempo mit Hysterese (aktuelle Stufe zählt). Mit den Gangarten der Figur (`gait`) liegen die Grenzen zwischen ihnen
 * (Teil 2: Gehen und Joggen liegen nah beieinander – feste Grenzen würden die weibliche Figur im Joggen gehen lassen)
 */
export function mocapLocoFor(mps: number, cur: MocapId | null, gait?: MocapGait): MocapId {
  const T = MOCAP_TUNING;
  let jogFrom: number = T.jogFrom, jogBack: number = T.jogBack, sprintFrom: number = T.sprintFrom, sprintBack: number = T.sprintBack;
  if (gait && gait.walk > 0 && gait.jog > gait.walk && gait.sprint > gait.jog) {
    const wj = (gait.walk + gait.jog) / 2, js = (gait.jog + gait.sprint) / 2, hw = (gait.jog - gait.walk) * 0.1;
    jogFrom = wj + hw; jogBack = wj - hw; sprintFrom = js; sprintBack = js - (gait.sprint - gait.jog) * 0.1;
  }
  if (cur === '04_sprint') return mps < sprintBack ? (mps < jogBack ? '02_walk' : '03_jog') : '04_sprint';
  if (cur === '03_jog') return mps > sprintFrom ? '04_sprint' : mps < jogBack ? '02_walk' : '03_jog';
  return mps > sprintFrom ? '04_sprint' : mps > jogFrom ? '03_jog' : '02_walk';
}

/**
 * Fußaufsätze, die zwischen zwei Clip-Zeiten liegen (Schleife: ein Umlauf dazwischen zählt), für frame-genaue Schritt-Klänge.
 * prev/now in Sekunden des Clips; gibt die Füße in Reihenfolge zurück (höchstens zwei je Aufruf).
 */
export function mocapStepsBetween(id: MocapId, female: boolean, prev: number, now: number, out: ('L' | 'R')[] = []): ('L' | 'R')[] {
  out.length = 0;
  const m = mocapMarks(id, female);
  const steps = m.steps;
  if (!steps || !(m.dur > 0) || !Number.isFinite(prev) || !Number.isFinite(now)) return out;
  const d = m.dur;
  let a = ((prev % d) + d) % d, b = ((now % d) + d) % d;
  if (now - prev >= d) return out; // Sprung (Neustart, Pause): keine Schrittfolge nachholen
  // in zeitlicher Folge: erst die Aufsätze nach `a`, über die Schleifen-Naht dann die bis `b`
  if (b >= a) { for (const s of steps) if (s.t > a && s.t <= b && out.length < 2) out.push(s.foot); return out; }
  for (const s of steps) if (s.t > a && out.length < 2) out.push(s.foot);
  for (const s of steps) if (s.t <= b && out.length < 2) out.push(s.foot);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Angriffe: Zuordnung und Anime-Takt

/** Darstellungs-Stil der Waffe → Mocap-Kampfhaltung (Stand, Kampfbereitschaft) */
export function mocapCombatIdle(twoHanded: boolean): MocapId {
  return twoHanded ? '09_combat_idle_2h' : '08_combat_idle_1h';
}

/**
 * Mocap-Clip für einen Angriffs-Clip der Kampf-Engine (null = bleibt KayKit, z. B. Fäuste, Tritte, Bogen, Ultimates):
 * Einhand-Hiebe wechseln zwischen 10 und 11 (Kombo), Zweihand und Sprung-Hieb → 12, Magie → 13.
 * 4.9.8b-Polish: mit einer Zweihandwaffe (`twoHanded`, Langklinge) werden auch Einhand-Hiebe zu 12 – in 10/11 dreht der Oberkörper so weit, dass
 * der Griff hinter dem Rumpf liegt (Linie Schulter → Griff 11 cm tief im Körper): die linke Hand konnte ihn nur durch den Bauch erreichen.
 */
export function mocapAttackOf(clip: string, comboIdx: number, twoHanded = false): MocapId | null {
  if (/^Melee_2H_Attack_(Chop|Slice|Stab)$|^Melee_1H_Attack_Jump_Chop$/.test(clip)) return '12_attack_2h_heavy';
  if (/^Melee_(1H|Dualwield)_Attack_(Slice_Diagonal|Slice_Horizontal|Chop|Stab|Slice)$/.test(clip)) return twoHanded ? '12_attack_2h_heavy' : comboIdx % 2 === 0 ? '10_attack_1h_a' : '11_attack_1h_b';
  if (/^Ranged_Magic_(Shoot|Spellcasting|Raise)$/.test(clip)) return '13_attack_magic';
  return null;
}

/** Anime-Takt: Ausholen mit gut 0,85-fachem Tempo, der Hieb explosiv mit 1,45- bis 1,6-fachem, danach eine kraftvoll auslaufende Endpose */
export const ANIME_TIMING = Object.freeze({
  windup: 0.85, strike: 1.52, recover: 0.9,
  /** Trefferpause beim Treffer-Bild (s): leichte Hiebe am unteren, schwere am oberen Rand */
  hitstopLight: 0.045, hitstopHeavy: 0.07,
  /** vor dem Schwungfenster beginnt der Clip so viel früher (Anteil), danach endet er so viel später – die Endpose bleibt sichtbar */
  lead: 0.3, tail: 0.32,
});

/**
 * Zeit-Verzerrung eines Mocap-Angriffs: u = Fortschritt der Engine (0 … 1), uHit = [Beginn, Ende] des Trefferfensters der Engine (Anteil),
 * swing = Schwungfenster des Clips (Anteil), Ergebnis = Clip-Anteil. Der Schwung des Clips fällt exakt auf das Trefferfenster; innerhalb der
 * Abschnitte verteilt eine Kurve das Tempo im Verhältnis Ausholen : Hieb : Auslaufen = 0,85 : 1,52 : 0,9 (gespannt → explosiv → wuchtig).
 */
export function animeWarp(u: number, uHit: readonly [number, number], swing: readonly [number, number]): number {
  const A = ANIME_TIMING;
  const c0 = Math.max(0, swing[0] - A.lead), c3 = Math.min(1, swing[1] + A.tail);
  const h0 = clamp01(uHit[0]), h1 = Math.max(h0 + 1e-3, clamp01(uHit[1]));
  const x = clamp01(u);
  if (x <= h0) {
    // Ausholen: erst gespannt langsam (Tempo-Anteil windup), zum Hieb hin beschleunigend – Kurve mit Anfangssteigung windup/mittel
    const s = h0 > 0 ? x / h0 : 1;
    const k = A.windup / ((A.windup + A.strike) / 2);
    return c0 + (swing[0] - c0) * easeInK(s, k);
  }
  if (x <= h1) return swing[0] + (swing[1] - swing[0]) * ((x - h0) / (h1 - h0));
  // Auslaufen: schnell aus dem Hieb heraus, weich in die Endpose
  const s = (x - h1) / Math.max(1e-3, 1 - h1);
  const k = A.strike / ((A.strike + A.recover) / 2);
  return swing[1] + (c3 - swing[1]) * easeOutK(s, k);
}

/** Tempo-Profil (Ableitung von `animeWarp` als Faktor auf das mittlere Tempo, für Prüfungen) */
export function animeRate(u: number, uHit: readonly [number, number], swing: readonly [number, number], du = 1e-3): number {
  const a = animeWarp(Math.max(0, u - du), uHit, swing), b = animeWarp(Math.min(1, u + du), uHit, swing);
  const c0 = Math.max(0, swing[0] - ANIME_TIMING.lead), c3 = Math.min(1, swing[1] + ANIME_TIMING.tail);
  return (b - a) / (Math.min(1, u + du) - Math.max(0, u - du)) / Math.max(1e-6, c3 - c0);
}

/** Trefferpause eines Mocap-Hiebs der Spielfigur (s): 45 ms leicht … 70 ms schwer */
export function mocapHitstop(raw: number, heavy: boolean): number {
  const A = ANIME_TIMING;
  if (heavy) return A.hitstopHeavy;
  return Math.min(A.hitstopHeavy, Math.max(A.hitstopLight, raw));
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Ease-in mit Anfangssteigung k (0 < k ≤ 1): f(0)=0, f(1)=1, f'(0)=k */
function easeInK(s: number, k: number) { return k * s + (1 - k) * s * s; }
/** Ease-out mit Anfangssteigung k (1 ≤ k ≤ 2): f(0)=0, f(1)=1, f'(0)=k */
function easeOutK(s: number, k: number) { return k * s + (1 - k) * s * s; }

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Klänge (4.9.6b-Bündel, public/audio/496b/)

/** Klang-Kennungen der 4.9.6b-Aufnahmen (Manifest public/audio/496b/manifest.json, nach dem Hauptmenü geladen) */
export const MOCAP_SFX = Object.freeze({
  ambience: 'p496.ambience_harbor',
  step: { holz: 'p496.step_wood', stein: 'p496.step_stone', sand: 'p496.step_sand' } as const,
  dash: 'p496.sfx_dash',
  swingLight: 'p496.sfx_sword_light',
  swingHeavy: 'p496.sfx_sword_heavy',
  hitHeavy: 'p496.sfx_hit_heavy',
  magic: 'p496.sfx_magic_cast',
});

/**
 * 4.9.6c: diese Klänge lädt das Spiel nach dem Vorwärmen vorab (Hafen-Schleife, Schritte, Dash, Hiebe, Treffer) – sonst fehlen die ersten
 * Schritte und die Hafen-Atmosphäre setzt erst nach dem Entschlüsseln ein
 */
export const MOCAP_SFX_PRELOAD: readonly string[] = Object.freeze([
  MOCAP_SFX.ambience, MOCAP_SFX.step.holz, MOCAP_SFX.step.stein, MOCAP_SFX.step.sand, MOCAP_SFX.dash, MOCAP_SFX.swingLight, MOCAP_SFX.swingHeavy, MOCAP_SFX.hitHeavy,
]);

/** Welcher Klang zum Schwung-Scheitel eines Mocap-Angriffs gehört */
export function mocapSwingSfx(id: MocapId): string {
  return id === '13_attack_magic' ? MOCAP_SFX.magic : id === '12_attack_2h_heavy' ? MOCAP_SFX.swingHeavy : MOCAP_SFX.swingLight;
}

/** Schritt-Klang: leichte Tonhöhen- und Pegel-Variation (Faktoren aus zwei Zufallszahlen 0 … 1) */
export function stepVariation(r1: number, r2: number): { rate: number; vol: number } {
  return { rate: 0.94 + 0.12 * r1, vol: 0.82 + 0.3 * r2 };
}
