/**
 * 4.9.8c-3: Zahlen des Schadenssystems (Lecks, Bilge, Flicken, Lenzpumpe, Eimer, Tiefgang, Sinken) – eine Quelle für Spiel, KI-Crew,
 * Tests und Mitspieler. Rein (kein three.js), strip-sicher.
 *
 * Lecks sitzen auf den festen Sockeln der Klasse (`data/shipSockets.ts`, Gold-Master: `damageSocketsOf`), Stufe 0 – 3 je Sockel:
 * 1 Riss (Plankennaht), 2 mittleres Loch, 3 großer Durchbruch zwischen zwei Spanten. Ein Folgetreffer am selben Sockel steigert die Stufe,
 * ein Treffer auf ein Flickbrett reißt es ab (Stufe 2).
 */

export const HULL_DAMAGE = {
  /**
   * Zufluss je offenem Leck nach Stufe als Verhältnis zum mittleren Loch (Stufe 2 = 1). 5.0a-4: Riss ≈ 9 L/s, mittleres Loch ≈ 15 L/s,
   * Durchbruch ≈ 22 L/s (ruhige See, ohne Tiefgang-Zuschlag; `leakLps` der Klasse = mittleres Loch); mehrere Lecks stapeln linear.
   */
  inflow: [0, 0.6, 1, 1.47] as readonly number[],
  /** 5.0a-4: Fassungsvermögen der Bilge je Klasse (Liter; Schaluppe, Brigg, Korvette, Fregatte, Galeone, Linienschiff, Leviathan) */
  volumeL: [1400, 2200, 3200, 4600, 6400, 8600, 11500] as readonly number[],
  /**
   * 5.0a-4: Zufluss eines MITTLEREN Lecks je Klasse (L/s). Ohne Eimer: Brigg mit 4 mittleren Löchern ≈ 38 s, Schaluppe mit 3 ≈ 30 s,
   * Leviathan mit 4 ≈ 175 s und mit 8 – 10 Gefechts-Löchern ≈ 75 – 90 s (vorher sank die Brigg mit 4 Löchern in ≈ 7 s).
   */
  leakLps: [15, 14, 14.5, 15, 15.5, 15.8, 16] as readonly number[],
  /** 5.0a-4: Liter je Lenz-Zyklus des Spielers ([E]) und je Eimerwurf der Crew über die Reling (Schaluppe 8,6 % … Leviathan 1,04 %) */
  cycleL: 120,
  /** 5.0a-2: Dauer eines Spieler-Zyklus (s): an der Pumpe, mit dem Eimer im stehenden Bilgewasser */
  pumpCycleS: 1.5,
  bucketCycleS: 1.8,
  /** Seegang: Zuschlag bei vollem Orkan (Wetter `fury` 0 … 1) */
  seaK: 0.3,
  /** Eintauchen: Zuschlag, solange die Bordwand am Sockel unter der Welle liegt (0 … 1 je Sockel); 5.0a-4: 0,8 → 0,35 (fair rettbar) */
  dipK: 0.35,
  /** Tiefgang: der Zufluss wächst mit dem Wasserstand (bei 100 % um diesen Anteil) */
  draftK: 0.06,
  /** Flicken: Dauer je Stufe (s, Taste halten; 4.9.8c-4 statt 1,2 / 1,8 / 2,4 – ein Durchbruch braucht spürbar Zeit) und Planken je Stufe */
  repairS: [0, 2.4, 3.5, 4.6] as readonly number[],
  plankCost: [0, 1, 1, 2] as readonly number[],
  /** Planken: Vorrat des Schiffs (Kiste), Hand des Spielers */
  planksStart: 24,
  planksMax: 24,
  handMax: 5,
  /** Treibgut auf See: Planken je Fund */
  flotsamPlanks: 4,
  /** Werft: Gold je Planke eines offenen Lecks, je ersetztem Flickbrett (nur Ankerglück), je nachgefüllter Planke, fürs Lenzen */
  yardLeak: 16,
  yardScar: 8,
  yardPlank: 3,
  yardPump: 10,
  /** Hafenmannschaft an der Lenzpumpe (Prozent je Sekunde und Hand) und Eimer der Offiziers-Fähigkeit (Prozent je Guss) */
  pumpRate: 7,
  bucket: 10,
  /**
   * Festgemacht am Steg: die Hafenmannschaft lenzt mit so vielen Händen (2 = 14 %/s). Ohne sie läge ein vollgelaufenes Schiff bis 1,1 m
   * tiefer am Liegeplatz und der Kiel stäche in den Hafenboden (Kiel-Luft am Steg nur 0,67 m).
   */
  dockPumps: 2,
  /** Schöpfen und Ausgießen (s) */
  scoopS: 0.7,
  dumpS: 0.55,
  /** Bilge über dieser Marke: Anzeige und Eimer möglich */
  hudFrom: 5,
  bailFrom: 0.5,
  /** Tiefgang: +1,1 m bei 90 % (linear), Fahrt und Drehen werden träge */
  floodDraft: 1.1,
  floodDraftAt: 90,
  speedLoss: 0.45,
  turnLoss: 0.5,
  /** Krängung zur Seite mit mehr Wasser (rad bei 100 %) */
  floodList: 0.07,
  /** Holz ächzt ab hier (Prozent) */
  groanAt: 60,
  /** Kritisch (Anzeige rot) */
  criticalAt: 80,
  /** Treffer-Wucht je Quelle (Stufen-Zuwachs vor dem Rumpf-Widerstand) */
  power: { kugel: 1, schwer: 1.3, ramm: 1.4, grund: 1, kataklysmus: 2 } as Readonly<Record<string, number>>,
  /** Ein Treffer gilt für den nächsten Sockel der getroffenen Seite, höchstens so weit entfernt (m); weiter weg → nur Rumpfschaden */
  hitReach: 6,
  /** Feindschiffe: Bilge höchstens bis hier (sie sinken nur über den Rumpf, Enterphase bleibt gültig) */
  enemyBilgeCap: 90,
} as const;

/**
 * Widerstand des Rumpfs gegen das Aufreißen (`hullDamageResistance`) je Ausbaustufe 1 – 5 des Rumpf-Zweigs (`ship.evo.hullTier`):
 * der Stufen-Zuwachs eines Treffers ist Wucht · (1 − Widerstand). Etappe 4/5 hängt die Rumpf-Upgrades hier ein.
 */
export const HULL_DAMAGE_RESIST: readonly number[] = [0, 0.06, 0.12, 0.2, 0.28];

/** Widerstand für eine Rumpf-Stufe (1 … 5) */
export function hullDamageResistance(hullTier: number): number {
  const i = Math.max(1, Math.min(HULL_DAMAGE_RESIST.length, Math.round(hullTier || 1))) - 1;
  return HULL_DAMAGE_RESIST[i];
}

/** Fahrt-Faktor bei Wasserstand `bilge` (0 … 100) */
export function floodSpeedK(bilge: number): number {
  const f = Math.max(0, Math.min(1, bilge / 100));
  return 1 - HULL_DAMAGE.speedLoss * Math.pow(f, 1.3);
}

/** Dreh-Faktor bei Wasserstand `bilge` */
export function floodTurnK(bilge: number): number {
  const f = Math.max(0, Math.min(1, bilge / 100));
  return 1 - HULL_DAMAGE.turnLoss * Math.pow(f, 1.3);
}

/** Zusätzlicher Tiefgang (m) bei Wasserstand `bilge`: linear bis `floodDraftAt`, darüber gleiche Steigung */
export function floodDraftOf(bilge: number): number {
  const f = Math.max(0, Math.min(100, bilge));
  return (HULL_DAMAGE.floodDraft * f) / HULL_DAMAGE.floodDraftAt;
}
