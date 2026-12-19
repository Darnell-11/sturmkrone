// 4.93A-Fix – 4-Stufen-Kamera-Rig (rein, ohne three.js; getestet). Die Welt wählt je Bild die Stufe, das Rig führt Abstand, Sichtfeld, Höhe,
// Schulterversatz, Neigung und Seitwinkel weich nach (Zero-GC) und liefert dazu Sprint-Roll und Treffer-Stoß:
//
//   1. Erkundung / Deck      Schulterkamera ~3,2 m (4.9.6c: Kino-Abstand, tief auf Schulterhöhe), Sichtfeld 58°
//   2. Nahkampf              ~3,4 m mit Sprint-Roll (die Kamera neigt sich in Sprint und Ausweichrolle) und Hit-Punch (kurzer Zoom-Stoß)
//   3. Deckgefecht           diagonal überhöht: seitlich versetzt (≈ 32°), höher und weiter, damit Enterkampf und Deck im Bild sind
//   4. Steuerrad-Kommando    weicher 0,35-s-Übergang auf das erhöhte Achterdeck, Sichtfeld 62°
//
// Die Welt (`SeaWorld`) nutzt die Werte für die Fußkamera (Abstand × Zoom des Spielers, Höhe des Drehpunkts, Schulterversatz, Sichtfeld,
// Rollen) und für die Seekamera (Achterdeck-Versatz und Sichtfeld am Steuerrad).

export type CamStage = 'explore' | 'melee' | 'deckBattle' | 'helm';

export interface CamStageSpec {
  label: string;
  /** Abstand hinter der Figur (m) bzw. Rückversatz über dem Achterdeck (Anteil der Schiffslänge, Stufe 4) */
  dist: number;
  /** Sichtfeld (Grad, Querformat; Hochformat + `PORTRAIT_FOV`) */
  fov: number;
  /** Höhe des Drehpunkts über den Füßen (m) */
  height: number;
  /** Schulterversatz nach rechts (m) */
  side: number;
  /** Mindest-Neigung von oben (rad) – der Spieler kann steiler, nicht flacher */
  pitchMin: number;
  /** Seitwinkel um die Figur (rad, + = rechts herum) */
  yawOffset: number;
  /** Übergangsdauer in diese Stufe (s) */
  blend: number;
}

export const CAM_STAGES: Readonly<Record<CamStage, CamStageSpec>> = Object.freeze({
  // 4.9.6e-Fix (Black-Flag-Kamera): 4,5 / 4,6 m hinter der Figur, Drehpunkt 1,30 m, flacher, leicht heroischer Winkel (Blickpunkt ≈ 1,5 m)
  // Fix 2: Kino-Kamera – Linse unter Schulterhöhe (≈ 1,15 m), Blick ≈ 6° nach oben, Figur links der Bildmitte (Über-die-Schulter-Versatz)
  // 4.9.8c-7 (Black-Flag-Kamera): 2,8 – 3,3 m hinter der Figur, Linse auf Brust-/Schulterhöhe (≈ 1,4 m), Schulterversatz 0,25 – 0,32 m
  explore: Object.freeze({ label: 'Erkundung / Deck', dist: 3.1, fov: 58, height: 1.42, side: 0.3, pitchMin: -0.3, yawOffset: 0, blend: 0.45 }),
  melee: Object.freeze({ label: 'Nahkampf', dist: 3.25, fov: 60, height: 1.44, side: 0.28, pitchMin: 0, yawOffset: 0, blend: 0.3 }),
  deckBattle: Object.freeze({ label: 'Deckgefecht (diagonal überhöht)', dist: 3.3, fov: 60, height: 1.9, side: 0.32, pitchMin: 0.3, yawOffset: 0.5, blend: 0.5 }),
  helm: Object.freeze({ label: 'Steuerrad-Kommando (erhöhtes Achterdeck)', dist: 0.3, fov: 62, height: 2.2, side: 0, pitchMin: 0.3, yawOffset: 0, blend: 0.35 }),
});

/**
 * 4.9.6c Kino-Schulterkamera zu Fuß: Abstand hart zwischen `minDist` und `maxDist` (auch mit Mausrad-Zoom, Zielerfassung und Treffer-Stoß –
 * nie mehr die Ameisen-Perspektive), Standard-Neigung `pitch` (rad, flach: die Linse steht mit Drehpunkt 1,32 m bei ≈ 1,6 m = Schulterhöhe,
 * Horizont knapp über der Bildmitte), Höhe des Blickpunkts über den Füßen
 * `lookY` (Brust/Schulter), Zoom-Spanne des Spielers als Faktor auf den Stufen-Abstand. Schritt-Impuls: beim Aufsetzen eines Fußes sinkt die
 * Kamera kurz um `stepDip` × Tempo-Anteil (m) und federt kritisch gedämpft (`stepHz`) zurück – Lage UND Blickpunkt gemeinsam, also keine Nickbewegung.
 */
export const FOOT_CAM = {
  // 4.9.8c-7: Zoom-Spanne 2,4 – 5,0 m (Standard 2,8 – 3,3 m), Blickpunkt auf Brust-/Schulterhöhe
  minDist: 2.4, maxDist: 5.0, pitch: -0.012, pitchMax: 1.0, lookY: 1.5,
  /** Fix 2: tiefster Winkel mit der Maus (rad, negativ = Linse unter dem Drehpunkt, Blick nach oben) */
  pitchLow: -0.25,
  zoomMin: 0.66, zoomMax: 1.42,
  stepDip: 0.016, stepHz: 2.6,
} as const;

/**
 * 4.9.6e-Fix: Innenraum-Profil (Kathedrale, Taverne, Schmiede, Schmugglerhöhle; die Welt meldet den Innenraum über die Decken der Stadt):
 * 2,7 m Abstand, kleinerer Schulterversatz, Übergang mit `rate` 1/s in beide Richtungen
 */
// 4.9.8c-8: flacher Schulterblick (Neigung höchstens 0,22 rad ≈ 13°, auch in der Kapitänskajüte – keine Vogelperspektive mehr), 2,0 m
export const INTERIOR_CAM = { dist: 2.0, side: 0.26, height: 1.38, rate: 2.2, pitchMax: 0.22 } as const;

/**
 * 4.9.8c-7: Laufrichtung strikt aus der waagerechten Kamera-Gierung (W = weg von der Linse). Kollision, Zoom, Schulterversatz, Neigung und das
 * seitliche Ausweichen des Arms ändern weder Richtung noch Tempo: maßgeblich ist allein die Wunsch-Gierung der Kamera (Figuren-Gierung plus
 * Seitwinkel der Stufe; in der Kajüte ohne Seitwinkel).
 */
export function walkYawOf(footYaw: number, yawOffset: number, inCabin: boolean): number {
  const y = footYaw + (inCabin || !Number.isFinite(yawOffset) ? 0 : yawOffset);
  return Number.isFinite(y) ? y : 0;
}

/**
 * 4.9.8c-7: Höhe des Drehpunkts weich nachführen (Treppen, Gangways, Schwellen): die Figur steigt hart (der Fuß sitzt sofort auf der Stufe),
 * die Kamera gleitet mit `rate` 1/s hinterher, höchstens `max` m Versatz; große Sprünge (Teleport, Leiter) setzen zurück. Bewegungen des Decks
 * zählen nicht (der Aufrufer zieht sie ab) – an Bord bleibt der Drehpunkt starr im Schiffsraum (0 cm Rutschen).
 */
export const PIVOT_SMOOTH = { rate: 9, max: 0.6, reset: 1.5 } as const;

export class PivotSmoother {
  /** Versatz des Kamera-Drehpunkts gegenüber der Figur (m, + = Kamera höher) */
  lag = 0;
  /** eigene Höhenänderung der Figur in diesem Bild (ohne Deck) */
  step(ownDy: number, dt: number): number {
    const d = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    if (!Number.isFinite(ownDy) || Math.abs(ownDy) > PIVOT_SMOOTH.reset) { this.lag = 0; return 0; }
    const m = PIVOT_SMOOTH.max;
    this.lag = Math.max(-m, Math.min(m, this.lag - ownDy)) * Math.exp(-PIVOT_SMOOTH.rate * d);
    if (Math.abs(this.lag) < 1e-5) this.lag = 0;
    return this.lag;
  }
  reset() { this.lag = 0; }
}

/** Sichtfeld-Zuschlag im Hochformat (Grad) – schmale Bildschirme brauchen mehr Rundumsicht */
export const PORTRAIT_FOV = 12;
/** Sprint-Roll und Treffer-Stoß */
export const CAM_FEEL = {
  /** größte Neigung beim Sprint (rad) und in der Ausweichrolle */
  sprintRoll: 0.035, dodgeRoll: 0.085,
  /** Treffer-Stoß: Sichtfeld (Grad), Abstand (m), Abklingen (1/s) */
  punchFov: -3.2, punchDist: -0.28, punchDecay: 11,
  /**
   * 4.9.6b: Sichtfeld-Kick – Sprint bis +4° (weich über das Lauftempo `sprintFrom` … `sprintFull` m/s; 4.9.6c: Sprint jetzt 4,6 – 5 m/s), Dash/Soru +7° sofort und rasch abklingend
   * (1/s); alles zusammen höchstens `fovCap` (Kamera-Engine: nie mehr als +8°). Trägheit: die Wunschlage folgt mit `follow` 1/s, im Sprint
   * etwas träger (`followSprint`) – die Figur zieht leicht vor, ohne Schaukeln (keine Feder, nur Glättung).
   */
  // 4.9.6e-Fix: Sprint 6,0 – 6,4 m/s (Laufen 3,8 – 4,1): Kick +5° ab 4,4 m/s voll bei 6,0; weichere Nachführung (Black-Flag-Feder)
  // Fix 2: deutlicher Sprint-Kick (+6,5°) und weicheres Kino-Damping
  sprintFov: 6.5, sprintFrom: 4.4, sprintFull: 6.0, dashFov: 7, dashDecay: 5.5, fovCap: 8, follow: 4.8, followSprint: 3.8,
} as const;

/** Was die Welt je Bild meldet */
export interface CamInput {
  onFoot: boolean;
  /** am Steuerrad (Segelmodus) */
  sailing: boolean;
  /** Kampfnähe 0 … 1 (Gegner in der Nähe, eigene Angriffe) */
  combatK: number;
  /** steht auf einem Schiffsdeck (eigenes oder geentert) */
  onDeck: boolean;
  /** ein Gegnerschiff ist längsseits bzw. geentert (Enterkampf an Deck) */
  boarding: boolean;
}

/** Stufe aus der Lage der Figur (rein) */
export function camStageOf(s: CamInput): CamStage {
  if (s.sailing && !s.onFoot) return 'helm';
  if (s.onDeck && (s.boarding || s.combatK > 0.35)) return 'deckBattle';
  if (s.combatK > 0.25) return 'melee';
  return 'explore';
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { const k = clamp01(x); return k * k * (3 - 2 * k); };

/** Das Rig: Werte gleiten zwischen den Stufen (Übergangsdauer der Zielstufe) */
export class ShoulderCamRig {
  stage: CamStage = 'explore';
  /** geglättete Werte */
  dist = CAM_STAGES.explore.dist;
  fov = CAM_STAGES.explore.fov;
  height = CAM_STAGES.explore.height;
  side = CAM_STAGES.explore.side;
  pitchMin = CAM_STAGES.explore.pitchMin;
  yawOffset = CAM_STAGES.explore.yawOffset;
  /** Rollen der Kamera (rad) und Treffer-Stoß (0 … 1) */
  roll = 0;
  punchK = 0;
  /** Fortschritt des laufenden Übergangs (1 = angekommen) */
  blendU = 1;
  private blendDur = 0.45;
  private f = { dist: 0, fov: 0, height: 0, side: 0, pitchMin: 0, yawOffset: 0 };
  /** Zähler (Prüfungen): Stufenwechsel, Treffer-Stöße und Schnitt-Neigungen */
  readonly stats = { changes: 0, punches: 0, cutRolls: 0 };
  /** 4.93B-1: Roll-Neigung eines Dash-Schnitts (rad), klingt rasch ab; Grund-Neigung aus Sprint, Kurve und Ausweichrolle */
  cutRollV = 0;
  private baseRoll = 0;
  /** 4.9.6b: Sprint- und Dash-Anteil des Sichtfeld-Kicks (0 … 1) */
  sprintK = 0;
  dashK = 0;

  /** 4.9.6c Schritt-Impuls: Absenkung der Kamera (m, ≤ 0) und ihre Geschwindigkeit */
  bobY = 0;
  private bobV = 0;
  readonly stepStats = { steps: 0 };

  /** 4.9.6b: Dash/Soru beginnt – Sichtfeld springt um `dashFov` auf und klingt rasch ab (nicht am Steuerrad) */
  dash() { if (this.stage !== 'helm') this.dashK = 1; }

  /**
   * 4.9.6c: ein Fuß setzt auf (`speed` m/s) – kurzer, gewichtiger Mikro-Impuls nach unten (Gehen kaum spürbar, Sprint deutlicher), am Steuerrad nie.
   * Als Geschwindigkeits-Stoß auf eine kritisch gedämpfte Feder: kein Nachschwingen, keine Seekrankheit.
   */
  step(speed: number) {
    if (this.stage === 'helm' || !(speed > 0.5)) return;
    const k = Math.min(1, speed / 5);
    const w = FOOT_CAM.stepHz * Math.PI * 2;
    // Stoß so, dass die tiefste Stelle bei ≈ stepDip · k liegt (kritisch gedämpft: Maximum = v / (ω · e))
    this.bobV = Math.min(this.bobV, -FOOT_CAM.stepDip * k * w * Math.E);
    this.stepStats.steps++;
  }

  /** Stufe wählen; ein Wechsel startet den Übergang von den aktuellen Werten */
  setStage(next: CamStage) {
    if (next === this.stage) return;
    const f = this.f;
    f.dist = this.dist; f.fov = this.fov; f.height = this.height; f.side = this.side; f.pitchMin = this.pitchMin; f.yawOffset = this.yawOffset;
    this.stage = next;
    this.blendU = 0;
    this.blendDur = CAM_STAGES[next].blend;
    this.stats.changes++;
  }

  /** Treffer-Stoß (eigener Treffer): Stärke 0 … 1 */
  punch(k: number) {
    if (!(k > 0)) return;
    this.punchK = Math.max(this.punchK, Math.min(1, k));
    this.stats.punches++;
  }

  /**
   * 4.93B-1: leichte Roll-Neigung der Schulterkamera bei einem Dash-Schnitt bzw. einer Kettenstufe (Säbel): ±`deg` Grad in Schnittrichtung,
   * klingt in gut 0,2 s ab (nur in der Nahkampf- und Erkundungs-Stufe)
   */
  cutRoll(sign: number, deg = 2.5) {
    if (!(Math.abs(sign) > 0)) return;
    this.cutRollV = (sign > 0 ? 1 : -1) * Math.min(4, Math.max(0, deg)) * (Math.PI / 180);
    this.stats.cutRolls++;
  }

  /**
   * Je Bild (Echtzeit): Werte nachführen. `sprintK` 0 … 1 (Laufgeschwindigkeit über Gehen), `dodge` = Ausweichrolle läuft, `turn` = Drehrate
   * der Figur (rad/s, + = links) – die Kamera neigt sich in die Kurve.
   */
  update(dt: number, sprintK = 0, dodge = false, turn = 0, speed = 0) {
    const d = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
    // 4.9.6b: Sichtfeld-Kick (Sprint weich, Dash als Flanke)
    const F = CAM_FEEL;
    const sw = this.stage === 'helm' ? 0 : smooth((speed - F.sprintFrom) / (F.sprintFull - F.sprintFrom));
    this.sprintK += (sw - this.sprintK) * Math.min(1, d * 3);
    if (this.dashK > 0) { this.dashK *= Math.exp(-d * F.dashDecay); if (this.dashK < 1e-3) this.dashK = 0; }
    const t = CAM_STAGES[this.stage];
    if (this.blendU < 1) this.blendU = Math.min(1, this.blendU + d / Math.max(0.05, this.blendDur));
    const e = smooth(this.blendU), f = this.f;
    if (this.blendU >= 1) {
      this.dist = t.dist; this.fov = t.fov; this.height = t.height; this.side = t.side; this.pitchMin = t.pitchMin; this.yawOffset = t.yawOffset;
    } else {
      this.dist = f.dist + (t.dist - f.dist) * e;
      this.fov = f.fov + (t.fov - f.fov) * e;
      this.height = f.height + (t.height - f.height) * e;
      this.side = f.side + (t.side - f.side) * e;
      this.pitchMin = f.pitchMin + (t.pitchMin - f.pitchMin) * e;
      this.yawOffset = f.yawOffset + (t.yawOffset - f.yawOffset) * e;
    }
    // Sprint-Roll: im Nahkampf und beim Erkunden neigt sich die Kamera in Sprint, Kurve und Ausweichrolle (am Steuer nie)
    const rollable = this.stage === 'melee' || this.stage === 'explore';
    const want = rollable ? Math.max(-1, Math.min(1, -turn * 0.35)) * (CAM_FEEL.sprintRoll * clamp01(sprintK)) + (dodge ? CAM_FEEL.dodgeRoll * (turn >= 0 ? -1 : 1) : 0) : 0;
    this.baseRoll += (want - this.baseRoll) * Math.min(1, d * 7);
    // 4.93B-1: Schnitt-Neigung kommt sofort und klingt ab (Halbwertszeit ≈ 70 ms)
    if (this.cutRollV !== 0) { this.cutRollV *= Math.exp(-d * 10); if (Math.abs(this.cutRollV) < 1e-4) this.cutRollV = 0; }
    this.roll = this.baseRoll + (rollable ? this.cutRollV : 0);
    if (this.punchK > 0) this.punchK = Math.max(0, this.punchK - d * CAM_FEEL.punchDecay * Math.max(0.2, this.punchK));
    // 4.9.6c Schritt-Impuls: kritisch gedämpfte Feder (halbimplizit, stabil bis 0,1 s)
    if (this.bobV !== 0 || this.bobY !== 0) {
      const w = FOOT_CAM.stepHz * Math.PI * 2;
      this.bobV += (-w * w * this.bobY - 2 * w * this.bobV) * d;
      this.bobY += this.bobV * d;
      if (this.bobY > 0) { this.bobY = 0; if (this.bobV > 0) this.bobV = 0; }
      if (this.bobY < -FOOT_CAM.stepDip * 1.5) this.bobY = -FOOT_CAM.stepDip * 1.5;
      if (Math.abs(this.bobY) < 1e-5 && Math.abs(this.bobV) < 1e-4) { this.bobY = 0; this.bobV = 0; }
    }
  }

  /** Sichtfeld inklusive Hochformat und Treffer-Stoß (Grad) */
  fovFor(portrait: boolean): number { return this.fov + (portrait ? PORTRAIT_FOV : 0) + CAM_FEEL.punchFov * this.punchK + this.kickFov; }
  /** 4.9.6b: Sichtfeld-Kick aus Sprint und Dash (Grad, höchstens `fovCap`) */
  get kickFov(): number { return Math.min(CAM_FEEL.fovCap, CAM_FEEL.sprintFov * this.sprintK + CAM_FEEL.dashFov * this.dashK); }
  /** 4.9.6b: Folgetempo der Wunschlage (1/s) – im Sprint etwas träger */
  get followRate(): number { return CAM_FEEL.follow + (CAM_FEEL.followSprint - CAM_FEEL.follow) * this.sprintK; }
  /** Abstand inklusive Zoom des Spielers (Faktor) und Treffer-Stoß (m); zu Fuß hart in [`minDist`, `maxDist`] (4.9.6c, am Steuerrad frei) */
  distFor(zoomK: number, extra = 0): number {
    const z = Number.isFinite(zoomK) && zoomK > 0 ? Math.min(FOOT_CAM.zoomMax, Math.max(FOOT_CAM.zoomMin, zoomK)) : 1;
    const d = this.dist * z + CAM_FEEL.punchDist * this.punchK + (Number.isFinite(extra) ? extra : 0);
    if (this.stage === 'helm') return Math.max(0.6, d);
    return d < FOOT_CAM.minDist ? FOOT_CAM.minDist : d > FOOT_CAM.maxDist ? FOOT_CAM.maxDist : d;
  }
}
