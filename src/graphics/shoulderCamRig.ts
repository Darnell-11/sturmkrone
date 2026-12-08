// 4.93A-Fix – 4-Stufen-Kamera-Rig (rein, ohne three.js; getestet). Die Welt wählt je Bild die Stufe, das Rig führt Abstand, Sichtfeld, Höhe,
// Schulterversatz, Neigung und Seitwinkel weich nach (Zero-GC) und liefert dazu Sprint-Roll und Treffer-Stoß:
//
//   1. Erkundung / Deck      Schulterkamera ~2,4 m, Sichtfeld 58°
//   2. Nahkampf              ~3,4 m mit Sprint-Roll (die Kamera neigt sich in Sprint und Ausweichrolle) und Hit-Punch (kurzer Zoom-Stoß)
//   3. Deckgefecht           diagonal überhöht: seitlich versetzt (≈ 32°), höher und weiter, damit Enterkampf und Deck im Bild sind
//   4. Steuerrad-Kommando    weicher 0,35-s-Übergang auf das erhöhte Achterdeck, Sichtfeld 62°
//
// Die Welt (`SeaWorld`) nutzt die Werte für die Fußkamera (Abstand × Zoom des Spielers, Höhe des Drehpunkts, Schulterversatz, Sichtfeld,
// Rollen) und für die Seekamera (Achterdeck-Versatz und Sichtfeld am Steuerrad).

export type CamStage = 'explore' | 'melee' | 'deckBattle' | 'helm';
export const CAM_STAGE_IDS: readonly CamStage[] = ['explore', 'melee', 'deckBattle', 'helm'];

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
  explore: Object.freeze({ label: 'Erkundung / Deck', dist: 2.4, fov: 58, height: 1.55, side: 0.55, pitchMin: 0.08, yawOffset: 0, blend: 0.45 }),
  melee: Object.freeze({ label: 'Nahkampf', dist: 3.4, fov: 60, height: 1.5, side: 0.35, pitchMin: 0.14, yawOffset: 0, blend: 0.3 }),
  deckBattle: Object.freeze({ label: 'Deckgefecht (diagonal überhöht)', dist: 5.2, fov: 60, height: 2.4, side: 0.9, pitchMin: 0.42, yawOffset: 0.56, blend: 0.5 }),
  helm: Object.freeze({ label: 'Steuerrad-Kommando (erhöhtes Achterdeck)', dist: 0.3, fov: 62, height: 2.2, side: 0, pitchMin: 0.3, yawOffset: 0, blend: 0.35 }),
});

/** Sichtfeld-Zuschlag im Hochformat (Grad) – schmale Bildschirme brauchen mehr Rundumsicht */
export const PORTRAIT_FOV = 12;
/** Sprint-Roll und Treffer-Stoß */
export const CAM_FEEL = {
  /** größte Neigung beim Sprint (rad) und in der Ausweichrolle */
  sprintRoll: 0.035, dodgeRoll: 0.085,
  /** Treffer-Stoß: Sichtfeld (Grad), Abstand (m), Abklingen (1/s) */
  punchFov: -3.2, punchDist: -0.28, punchDecay: 11,
  /**
   * 4.9.6b: Sichtfeld-Kick – Sprint bis +4° (weich über das Lauftempo `sprintFrom` … `sprintFull` m/s), Dash/Soru +7° sofort und rasch abklingend
   * (1/s); alles zusammen höchstens `fovCap` (Kamera-Engine: nie mehr als +8°). Trägheit: die Wunschlage folgt mit `follow` 1/s, im Sprint
   * etwas träger (`followSprint`) – die Figur zieht leicht vor, ohne Schaukeln (keine Feder, nur Glättung).
   */
  sprintFov: 4, sprintFrom: 4.2, sprintFull: 6.4, dashFov: 7, dashDecay: 5.5, fovCap: 8, follow: 10, followSprint: 7.5,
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

  /** 4.9.6b: Dash/Soru beginnt – Sichtfeld springt um `dashFov` auf und klingt rasch ab (nicht am Steuerrad) */
  dash() { if (this.stage !== 'helm') this.dashK = 1; }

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
  }

  /** Sichtfeld inklusive Hochformat und Treffer-Stoß (Grad) */
  fovFor(portrait: boolean): number { return this.fov + (portrait ? PORTRAIT_FOV : 0) + CAM_FEEL.punchFov * this.punchK + this.kickFov; }
  /** 4.9.6b: Sichtfeld-Kick aus Sprint und Dash (Grad, höchstens `fovCap`) */
  get kickFov(): number { return Math.min(CAM_FEEL.fovCap, CAM_FEEL.sprintFov * this.sprintK + CAM_FEEL.dashFov * this.dashK); }
  /** 4.9.6b: Folgetempo der Wunschlage (1/s) – im Sprint etwas träger */
  get followRate(): number { return CAM_FEEL.follow + (CAM_FEEL.followSprint - CAM_FEEL.follow) * this.sprintK; }
  /** Abstand inklusive Zoom des Spielers (Faktor) und Treffer-Stoß (m) */
  distFor(zoomK: number): number { return Math.max(0.6, this.dist * (Number.isFinite(zoomK) && zoomK > 0 ? zoomK : 1) + CAM_FEEL.punchDist * this.punchK); }
}
