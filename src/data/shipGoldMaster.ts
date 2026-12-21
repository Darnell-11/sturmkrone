/**
 * Gold-Master-Schiffe (4.9.8c-2): ein Bauplan je Klasse, aus dem Blender (`tools/blender/build_fregatte.py`, über die JSON-Ausgabe von
 * `tools/ships/export_gm_layout.mjs`) und das Spiel (`shipBuilder`, `DeckGround`, Anlegen, Kamera, Trocken-Maske) DIESELBEN Zahlen lesen:
 * begehbare Zonen 0 – 3, Treppen, Kajüte, Unterdeck, Stückpforten, Zugang (Pforte für die Gangway), Masten mit Fall, Rüsten und Jungfern,
 * Aufbauten (Blocker) und Befestigungspunkte (Steuerrad, Kompasshaus, Glocke, Laternen, Wappen, Flaggen, Kranbalken, Galionsfigur).
 * Rein und deterministisch (kein three.js, kein Zufall), strip-sicher (Node lädt die Datei direkt).
 * Raum: Schiffskoordinaten, x Steuerbord (+X = „links“ in `muzzlesL`), y oben (0 = Wasserlinie), z nach vorn (Bug +L/2); 1 Einheit = 1 m.
 * Die Außenhaut folgt exakt `hullSideX` (Sockel, Trocken-Maske, Ausbau-Teile und Anlegen bleiben gültig); alle Maße der begehbaren Flächen
 * erfüllen die Grenzen von `DeckGround` (Bordwand-Innenseite ≥ 0,85 / 0,86 der Rumpfbreite, Kajüte 0,9 · Breite − 0,16).
 */
import { bowRig, bowRigInput, deckHeightOf, mastHeightOf, rakeAt, sheerAt, type BowRig } from '../entities/ship/bowRig';
import { mastSpec, stayPlan, type MastSpec, type StaySpec } from '../entities/ship/mastPlan';
import { gmProfileY, gmUwK, hullFnsOf, hullSideX, keelDraftOf, widthWith, HULL_VARIANTS, WALES } from '../entities/ship/hullMath';
import { HULL_WALL, SOCKET_COUNTS, STAIR_RUN, holeSockets, type HoleSocket, type LowerDeck, type SocketPlan } from './shipSockets';
import type { ShipClass } from './ships';

/** Klassen mit Gold-Master-Modell (Etappe 2: die Fregatte; 4.9.8c-5: die ganze Flotte aus `tools/blender/build_fleet.py`) */
export const GOLD_MASTER_IDS: readonly string[] = ['schaluppe', 'brigg', 'korvette', 'fregatte', 'galeone', 'linienschiff', 'leviathan'];

/** Freie Maße je Klasse (alles Übrige folgt aus L, W, Decks und der Rumpfform) */
export interface GoldMasterParams {
  /** Schanzkleid (Bordwand über dem Deck): größte Dicke und Höhe der Reling über der Deckskante (m) */
  bulwarkT: number; railH: number;
  /** Achterdeck-Treppen: halbe Breite des Abstands zur Mittellinie (Mitte der Treppe) und Breite */
  qStairX: number; qStairW: number; doorHalf: number;
  /** Back (Vorderkastell): Treppen */
  fStairX: number; fStairW: number;
  /** Unterdeck: Boden über der Wasserlinie, Decken-Unterkante unter dem Hauptdeck, Verkleidung (Wand + Spant + Ruhe) */
  lowerFloorY: number; lowerCeil: number; lowerLiner: number;
  /** Niedergang (Treppe zum Unterdeck): Lage, Breite, oberes Ende (Hauptdeck) */
  hatchX: number; hatchW: number; hatchZTop: number;
  /** Gräting über dem Unterdeck (lässt Licht durch, begehbar) */
  grating: { z0: number; z1: number; hx: number };
  /** Spill (Ankerwinde) auf dem Hauptdeck (null = keins, kleine Klassen) */
  capstanZ: number | null;
  /** Stückpforten je Seite (z, von achtern nach vorn); welche offen sind und ein Geschütz tragen, sagt `open` je Kanonen-Stufe */
  ports: readonly number[];
  port: { w: number; h: number; sill: number };
  /** Zugang (Pforte im Schanzkleid für Gangway und Leitern): Lage und herausnehmbares Stück (± halbe Länge) */
  entry: { z: number; half: number };
  /** Spanten im Unterdeck (Abstand, Versatz) */
  frameStep: number; frameOff: number;
  /** Fall der Masten nach achtern (Grad) je Mast */
  rakeDeg: readonly number[];
  /** Jungfern je Mast: Mitte der Rüste relativ zum Mast, Abstand der Jungfern */
  deadeyes: readonly { c: number; step: number }[];
  /**
   * 4.9.8c-3 Schadenskontrolle: Lenzpumpe auf dem Hauptdeck (Mitte des Pumpenstocks, Schwengel zeigt nach achtern), Plankenkiste im Unterdeck
   * (Feld zwischen zwei Spanten ohne Leck-Sockel, Bordseite +1 = Steuerbord / −1 = Backbord). Die Sockel liegen in den übrigen Feldern.
   */
  damage: { pumpX: number; pumpZ: number; crateZ: number; crateSide: 1 | -1 };
  /** 4.9.8c-5: Lenzpumpen an Deck (0 = nur Eimer, 2 = gespiegelt bei ±pumpX) */
  pumps: 0 | 1 | 2;
  /** Steigung (Höhe je Länge) der Achterdeck- und Back-Treppen (Standard 0,58 ≈ 30°), Lauf der Unterdeck-Treppe je m Fallhöhe (Standard STAIR_RUN) */
  qSlope?: number; fSlope?: number; lowerRun?: number;
  /** Nagelbank um den Großmast (halbe Maße; Standard 0,95 × 0,62) */
  fiferail?: { hx: number; hz: number };
  /**
   * Geschütze: Maßstab des Meshy-Modells, offene Pforten je Kanonen-Stufe 1 … 5 (Index in `ports`; alle übrigen bleiben vernagelt und schießen nie),
   * Buggeschütze je Stufe und ihr Abstand zur Mitte
   */
  gunScale: number; open: readonly (readonly number[])[]; bow: readonly number[]; bowGunX: number;
  /** Heck-Laternen: Abstand der äußeren zur Mitte */
  sternLampX: number;
  /** Niedergang als breite Doppeltreppe (zwei Läufe nebeneinander mit Mittelpfosten) */
  twinStair?: boolean;
  /** 4.9.8c-7: nur EINE Achterdeck-Treppe auf dieser Seite (+1 Backbord, −1 Steuerbord) statt zweier (Schaluppe) */
  qStairSide?: 1 | -1;
  /** Optik: zweite, immer geschlossene Pfortenreihe unter dem Hauptdeck, Zahl der Heckgalerien (1 – 2), Kronen-Heck */
  lowerPorts?: boolean; galleries?: 1 | 2; crown?: boolean;
}

export const GOLD_MASTER: Readonly<Record<string, GoldMasterParams>> = {
  // 4.9.8c-5: Pforten nie im Bereich der Rüsten (Jungfern ± 2 Abstände + 0,45 m), nie neben dem Zugang (0,4 m Luft); der Niedergang liegt so, dass
  // der Weg von der Kajütentür nach vorn frei bleibt (Prüfung `gmFleet498c5.test.ts` über das Lauf-Raster)
  schaluppe: {
    bulwarkT: 0.22, railH: 0.95,
    // 4.9.8c-7: EINE breitere, flachere Treppe (0,85 m, 41° statt zweier 0,7-m-Treppen mit 44°) – Fuß vor der Kanone (z −1,55) und neben dem
    // Niedergang (Süll |x| ≤ 0,52)
    qStairX: 1.05, qStairW: 0.85, doorHalf: 0.42, qSlope: 0.88, qStairSide: 1,
    // 4.9.8c-10: Back-Treppen 0,9 m breit und 36° (vorher 0,6 m / 42°: zwischen den Wangen blieben 0,56 m, die Figur braucht 0,7 m)
    fStairX: 1.1, fStairW: 0.9, fSlope: 0.72,
    lowerFloorY: -0.66, lowerCeil: -0.32, lowerLiner: 0.2, lowerRun: 0.6,
    hatchX: 0, hatchW: 0.8, hatchZTop: 0,
    grating: { z0: 1.75, z1: 2.5, hx: 0.42 },
    capstanZ: null,
    ports: [-3.5, -1.1, 4.6],
    port: { w: 0.5, h: 0.46, sill: 0.26 },
    entry: { z: 3.2, half: 0.6 },
    frameStep: 1.8, frameOff: 0.9,
    rakeDeg: [5],
    deadeyes: [{ c: -0.25, step: 0.45 }],
    damage: { pumpX: 0, pumpZ: 0, crateZ: -3.6, crateSide: -1 },
    pumps: 0, fiferail: { hx: 0.62, hz: 0.4 },
    gunScale: 0.75, open: [[1], [1, 2], [1, 2], [0, 1, 2], [0, 1, 2]], bow: [0, 0, 0, 1, 1], bowGunX: 0.62, sternLampX: 1.15,
  },
  brigg: {
    bulwarkT: 0.26, railH: 1.0,
    // 4.9.8c-10: Treppen 0,9 m breit (vorher 0,75 / 0,7 m: die Back-Treppe war für die Figur zu schmal)
    qStairX: 1.7, qStairW: 0.9, doorHalf: 0.5, qSlope: 0.8,
    fStairX: 1.2, fStairW: 0.9, fSlope: 0.8,
    lowerFloorY: -0.74, lowerCeil: -0.32, lowerLiner: 0.24, lowerRun: 0.75,
    hatchX: 0, hatchW: 0.9, hatchZTop: 1.2,
    grating: { z0: 2.6, z1: 3.6, hx: 0.45 },
    capstanZ: null,
    ports: [-2.0, -0.6, 5.85, 7.05],
    port: { w: 0.54, h: 0.48, sill: 0.27 },
    entry: { z: 2.0, half: 0.55 },
    frameStep: 2.0, frameOff: 1.0,
    rakeDeg: [4, 5],
    deadeyes: [{ c: -0.3, step: 0.5 }, { c: -0.3, step: 0.5 }],
    damage: { pumpX: 0, pumpZ: 0, crateZ: -6, crateSide: -1 },
    pumps: 0, fiferail: { hx: 0.6, hz: 0.4 },
    gunScale: 0.82, open: [[1], [0, 1], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3]], bow: [0, 0, 1, 1, 1], bowGunX: 0.7, sternLampX: 1.45,
  },
  korvette: {
    bulwarkT: 0.3, railH: 1.05,
    qStairX: 1.9, qStairW: 0.9, doorHalf: 0.6, qSlope: 0.72,
    fStairX: 1.25, fStairW: 0.9, fSlope: 0.72,   // 4.9.8c-10: 0,9 statt 0,8 m (3 cm Luft je Seite waren zu knapp)
    lowerFloorY: -0.48, lowerCeil: -0.32, lowerLiner: 0.28, lowerRun: 0.95,
    hatchX: 0, hatchW: 1.0, hatchZTop: -0.5,
    grating: { z0: 1.8, z1: 3.3, hx: 0.65 },
    capstanZ: 4.3,
    ports: [-4.4, -3.0, -1.6, 4.0, 5.35, 9.3],
    port: { w: 0.58, h: 0.52, sill: 0.28 },
    entry: { z: 2.6, half: 0.6 },
    frameStep: 2.2, frameOff: 1.1,
    rakeDeg: [3.5, 4, 4.5],
    deadeyes: [{ c: -0.3, step: 0.55 }, { c: -0.3, step: 0.55 }, { c: -0.3, step: 0.5 }],
    damage: { pumpX: 0, pumpZ: 0, crateZ: -6.6, crateSide: -1 },
    pumps: 0, fiferail: { hx: 0.8, hz: 0.5 },
    gunScale: 0.9, open: [[2], [2, 3], [1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5]], bow: [0, 0, 0, 2, 2], bowGunX: 0.85, sternLampX: 1.8,
  },
  fregatte: {
    bulwarkT: 0.35, railH: 1.12,
    qStairX: 2.325, qStairW: 1.25, doorHalf: 0.8,
    fStairX: 1.3, fStairW: 1.1,
    lowerFloorY: 0.78, lowerCeil: -0.32, lowerLiner: 0.38,
    hatchX: 0, hatchW: 1.3, hatchZTop: -0.2,
    grating: { z0: 3.5, z1: 5.9, hx: 0.48 },
    capstanZ: 2.6,
    ports: [-8.95, -5.0, -1.9, 2.55, 3.95, 5.35, 6.75, 11.5],
    port: { w: 0.62, h: 0.56, sill: 0.3 },
    entry: { z: -3.3, half: 1.0 },
    frameStep: 2.4, frameOff: 1.2,
    rakeDeg: [4, 4.5, 5],
    deadeyes: [{ c: -0.3, step: 0.62 }, { c: -0.35, step: 0.62 }, { c: -0.3, step: 0.55 }],
    damage: { pumpX: 1.7, pumpZ: 0, crateZ: -7.2, crateSide: -1 },
    pumps: 1,
    gunScale: 1, open: [[4], [3, 4, 5], [2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7]], bow: [0, 0, 2, 2, 2], bowGunX: 0.95, sternLampX: 2.45,
  },
  galeone: {
    bulwarkT: 0.38, railH: 1.15,
    qStairX: 2.8, qStairW: 1.35, doorHalf: 0.9,
    fStairX: 1.5, fStairW: 1.2,
    lowerFloorY: 1.2, lowerCeil: -0.32, lowerLiner: 0.4,
    hatchX: 0, hatchW: 2.6, hatchZTop: 0.6,
    grating: { z0: 6.2, z1: 7.7, hx: 0.65 },
    capstanZ: 4.4,
    ports: [-10.9, -9.5, -5.6, -4.2, -2.8, 3.6, 5.0, 6.4, 7.8, 9.2],
    port: { w: 0.64, h: 0.58, sill: 0.31 },
    entry: { z: -1.0, half: 0.8 },
    frameStep: 2.4, frameOff: 1.2,
    rakeDeg: [4, 4.5, 5],
    deadeyes: [{ c: -0.3, step: 0.62 }, { c: -0.3, step: 0.62 }, { c: -0.3, step: 0.58 }],
    damage: { pumpX: 2.05, pumpZ: 0, crateZ: -9.6, crateSide: -1 },
    pumps: 2, fiferail: { hx: 1.0, hz: 0.65 },
    gunScale: 1.05, open: [[6], [5, 6, 7], [4, 5, 6, 7, 8], [2, 3, 4, 5, 6, 7, 8, 9], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]], bow: [0, 0, 2, 2, 2], bowGunX: 1.1, sternLampX: 3.0,
    twinStair: true, galleries: 2,
  },
  linienschiff: {
    bulwarkT: 0.42, railH: 1.2,
    qStairX: 3.3, qStairW: 1.5, doorHalf: 1.0, qSlope: 0.62,
    fStairX: 1.8, fStairW: 1.3, fSlope: 0.62,
    lowerFloorY: 3.0, lowerCeil: -0.32, lowerLiner: 0.45,
    hatchX: 0, hatchW: 2.8, hatchZTop: 2.1,
    grating: { z0: 6.0, z1: 8.0, hx: 1.1 },
    capstanZ: 9.4,
    ports: [-14.0, -12.5, -3.9, -2.45, -1.0, 0.45, 5.4, 6.85, 8.3, 9.75, 11.2, 12.65],
    port: { w: 0.68, h: 0.62, sill: 0.33 },
    entry: { z: -5.6, half: 0.9 },
    frameStep: 2.6, frameOff: 1.3,
    rakeDeg: [4, 4.5, 5],
    deadeyes: [{ c: -0.3, step: 0.7 }, { c: -0.3, step: 0.7 }, { c: -0.3, step: 0.65 }],
    damage: { pumpX: 2.3, pumpZ: 1.0, crateZ: -13, crateSide: -1 },
    pumps: 2, fiferail: { hx: 1.1, hz: 0.7 },
    gunScale: 1.12, open: [[7], [5, 6, 7, 8], [4, 5, 6, 7, 8, 9], [2, 3, 4, 5, 6, 7, 8, 9, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], bow: [0, 0, 2, 2, 2], bowGunX: 1.2, sternLampX: 3.6,
    twinStair: true, lowerPorts: true, galleries: 2,
  },
  leviathan: {
    bulwarkT: 0.48, railH: 1.25,
    qStairX: 4.0, qStairW: 1.7, doorHalf: 1.2, qSlope: 0.62,
    fStairX: 2.2, fStairW: 1.5, fSlope: 0.62,
    lowerFloorY: 3.85, lowerCeil: -0.32, lowerLiner: 0.5,
    // 4.9.8c-7: vier Masten (Fock 22,2 · Groß 9,4 · Kreuz −3,0 · Besan −16,3): Niedergang nach vorn (der Kreuzmast steht 2,2 m hinter seinem Fuß),
    // Pforten zwischen den Rüsten neu verteilt (gleiche Zahl und Reihenfolge, Stufen unverändert)
    hatchX: 0, hatchW: 3.0, hatchZTop: 4.0,
    grating: { z0: 6.2, z1: 8.6, hx: 1.3 },
    capstanZ: 12.6,
    ports: [-14.1, -12.5, -10.9, -0.8, 0.4, 1.6, 2.8, 4.0, 5.2, 6.4, 11.8, 13.4, 15.0, 16.4],
    port: { w: 0.72, h: 0.66, sill: 0.35 },
    entry: { z: -7.5, half: 1.0 },
    frameStep: 2.8, frameOff: 1.4,
    rakeDeg: [3.5, 4, 4.5, 5],
    deadeyes: [{ c: -0.3, step: 0.8 }, { c: -0.3, step: 0.8 }, { c: -0.3, step: 0.75 }, { c: -0.3, step: 0.7 }],
    damage: { pumpX: 2.4, pumpZ: 0.5, crateZ: -16.8, crateSide: -1 },
    pumps: 2, fiferail: { hx: 1.2, hz: 0.75 },
    gunScale: 1.2, open: [[8], [6, 7, 8, 9], [4, 5, 6, 7, 8, 9, 10], [3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]], bow: [0, 0, 2, 2, 2], bowGunX: 1.3, sternLampX: 4.4,
    twinStair: true, lowerPorts: true, galleries: 2, crown: true,
  },
};

/** Offene Pforten (Index in `ports`) einer Klasse bei Kanonen-Stufe 1 … 5 */
export function gmOpenOf(klasse: string, cannonTier: number): readonly number[] {
  const p = GOLD_MASTER[klasse] ?? GOLD_MASTER.fregatte;
  return p.open[Math.max(1, Math.min(5, Math.round(cannonTier))) - 1];
}
/** Buggeschütze einer Klasse bei Kanonen-Stufe 1 … 5 */
export function gmBowOf(klasse: string, cannonTier: number): number {
  const p = GOLD_MASTER[klasse] ?? GOLD_MASTER.fregatte;
  return p.bow[Math.max(1, Math.min(5, Math.round(cannonTier))) - 1];
}

/**
 * 4.9.8c-5: Halbbreite der Außenhaut bei (z, y) auch unter der Wasserlinie (`hullSideX` kennt nur das Überwasserschiff): unter 0 linear zwischen
 * den Stützpunkten des Unterwasser-Profils (liegt innen, also auf der sicheren Seite), Tiefgang wie in Blender D / (1,4 + Decks · 0,75).
 */
export function gmHullX(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, z: number, y: number, wales = true): number {
  const D = deckHeightOf(c), fn = hullFnsOf(c.id);
  if (y > 0.5 + sheerAt(Math.max(-1, Math.min(1, z / (c.L / 2))), c.L)) return hullSideX(c, D, fn, z, y, wales);
  const t = Math.max(-1, Math.min(1, z / (c.L / 2)));
  // 4.9.8c-5: Profilhöhe ohne die Anhebung des Rumpfbaus (unter 0,5 m Profilhöhe hebt er an Bug und Heck nur anteilig an: der Boden lag in
  // Höhe y sonst bis 18 cm schmaler als das Profil bei y)
  const py = gmProfileY(y, fn.sheerAt(t, c.L), D);
  if (py >= 0) return hullSideX(c, D, fn, z, py <= 0.5 ? py : y, wales);
  const w = Math.max(0.04, fn.widthAt(t)) * c.W / 2;
  const k = gmUwK(py / (D / (1.4 + c.decks * 0.75)));
  return Math.min(hullSideX(c, D, fn, z, 0), k * w);
}

/** Achterdeck, Back und Unterdeck im Format von `ShipModel` */
export interface GmQuarter { z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number; flare: number; doorHalf: number; cabin: { zA: number; zB: number } }
export interface GmFore { z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number }
export interface GmBlocker { cx: number; cz: number; hx: number; hz: number; cabin?: boolean; id: string }
export interface GmPort { i: number; z: number; gun: number; y: number; x: number }
/** `collar`: 5.0a-3 Außenradius des Mastkragens an Deck (Mast an Deck + `DECK_LANDING.collar`; Blender baut den Kragen danach) */
export interface GmMast { z: number; h: number; rake: number; footY: number; pivotY: number; topY: number; deadeyes: number[]; chanY: number; chanX: number; collar: number }

/**
 * 5.0a-3: freie Antrittsflächen vor jeder Treppe und jedem Niedergang (Tiefe und Mindestbreite `depth`); ein Mast (Bauteil) darf erst hinter
 * `stand` beginnen. Der Mastkragen reicht `collar` über den Mast an Deck hinaus (Hindernis 1 cm weiter). `world/deckAccess.ts` prüft das.
 */
export const DECK_LANDING = { depth: 1.15, stand: 0.7, collar: 0.12 } as const;
/** 5.0a-3: Nagelbank, nach achtern offen, wenn sie sonst vor dem Niedergang stünde (Blender baut sie danach) */
export interface GmFiferail { cx: number; cz: number; hx: number; hz: number; open: 'fore' | 'aft' | 'sides' }
export type V3 = [number, number, number];

export interface GoldMasterLayout {
  id: string; L: number; W: number; D: number; hk: number; draft: number;
  /** Laufhöhe des Hauptdecks (Planken-Oberkante) = D */
  deckY: number;
  castleH: number; foreH: number;
  quarter: GmQuarter; fore: GmFore;
  lower: LowerDeck & { floorY: number; grating: { z0: number; z1: number; hx: number } };
  ports: GmPort[]; port: { w: number; h: number; sill: number };
  entry: { z: number; half: number };
  masts: GmMast[];
  /** 5.0a-3: Nagelbank am Großmast (Hindernisse: `fiferail` bzw. `fiferailF/L/R` bei offener Rückseite) */
  fiferail: GmFiferail;
  /** 4.9.8c-7: Bugspriet und Galionsknie (`bowRig` ohne Figur), dreistufige Masten und Stage (`mastPlan`) – Blender und Spiel bauen daraus */
  bowsprit: BowRig;
  rig: { masts: MastSpec[]; stays: StaySpec[] };
  frames: number[];
  beams: number[];
  blockers: GmBlocker[];
  /** Befestigungspunkte (Schiffsraum) */
  points: {
    helm: V3; binnacle: V3; bell: V3; capstan: V3 | null;
    sternLamps: V3[]; crest: V3; ensign: V3; bowLamp: V3;
    catheads: V3[]; anchor: V3; figurehead: V3;
    cabinLamps: V3[]; lowerLamps: V3[];
  };
  bow: { z: number; top: number };
  stern: { z: number; bulge: number; transomZ: number };
  /** Sockel (Lecks): Mitte auf der Außenhaut, Reihe; 4.9.8c-3 mit Innenseite (Wegerung) */
  sockets: { i: number; x: number; y: number; z: number; row: number; inner: V3 }[];
  /**
   * 4.9.8c-3 Schadenskontrolle (Schiffsraum): Lenzpumpe (Fuß des Stocks auf dem Deck, Drehpunkt des Schwengels, Stand des Pumpenden am Griff,
   * Speigatt an der Außenhaut, aus dem der Strahl ins Meer läuft) und Plankenkiste (Mitte des Bodens, Größe, Stand davor).
   */
  damage: {
    /** erste Pumpe (null = nur Eimer), alle Pumpen */
    pump: GmPump | null;
    pumps: GmPump[];
    crate: { base: V3; hx: number; hz: number; h: number; stand: V3 };
  };
  /** 4.9.8c-5: Optik und Ausbau je Klasse (Doppeltreppe, untere Pfortenreihe, Heckgalerien, Kronen-Heck, Geschütz-Maßstab) */
  style: { twinStair: boolean; lowerPorts: boolean; galleries: number; crown: boolean; gunScale: number; bowGunX: number };
  /**
   * 4.9.8c-9 Deck-Leben: Mittschiffs-Herzstück auf der Mittellinie der Kuhl (Blender baut daraus Barkasse auf Klampen mit Laschings und
   * Reservespieren, das Spiel sperrt die Fläche als Hindernis `launch`). `kind` 'launch' (Korvette bis Leviathan) oder 'spars' (Brigg, kompakt).
   */
  deckLife: { centre: { kind: 'launch' | 'spars'; z: number; len: number; hw: number; hatch: { z0: number; z1: number; hx: number; h: number }; blocks: GmBlocker[] } | null;
    /** 4.9.8c-9: Fass- und Kistenbündel unter Netzen in den Ecken an den Kastell-Schotten (an der Bordwand, Laufgang zur Treppe ≥ 0,95 m) */
    cargo: GmCargo[] };
}

/** 4.9.8c-9: Fass- und Kistenbündel (Blender baut Fässer, Kiste und Netz; das Spiel sperrt die Fläche) */
export interface GmCargo { id: string; cx: number; cz: number; hx: number; hz: number; kind: 'fass' | 'mix' }
export const DECK_CARGO = { hx: 0.48, hz: 0.42, waterway: 0.16, aisle: 0.95, portClear: 0.55, gap: 0.12, slide: 1.6 } as const;
function deckCargoPlan(c: ShipClass, castleZ1: number, f0: number, q: GmQuarter, fore: GmFore, entry: { z: number; half: number }, ports: GmPort[], blockers: GmBlocker[]): GmCargo[] {
  const K = DECK_CARGO, out: GmCargo[] = [];
  const hx = K.hx, hz = K.hz;
  const try1 = (id: string, s: 1 | -1, zStart: number, dir: 1 | -1, stairOut: number, kind: GmCargo['kind']) => {
    for (let d = 0; d <= K.slide + 1e-6; d += 0.1) {
      const cz = zStart + dir * d;
      const inner = Math.min(gmBulwarkInner(c, cz - hz), gmBulwarkInner(c, cz + hz));
      const cxA = inner - K.waterway - hx;
      if (cxA - hx - stairOut < K.aisle) return;
      if (ports.some((pt) => pt.gun >= 0 && Math.abs(pt.z - cz) < hz + K.portClear)) continue;
      if (Math.abs(entry.z - cz) < hz + entry.half + 0.3) continue;
      if (blockers.some((b) => Math.abs(b.cx - s * cxA) < b.hx + hx + K.gap && Math.abs(b.cz - cz) < b.hz + hz + K.gap)) continue;
      const cb: GmCargo = { id, cx: r3(s * cxA), cz: r3(cz), hx, hz, kind };
      out.push(cb);
      return;
    }
  };
  for (const s of [1, -1] as const) {
    const fOut = Math.max(0, ...fore.stairX.filter((x) => Math.sign(x) === s || fore.stairX.length === 1).map((x) => Math.abs(x) + fore.stairW / 2));
    const qOut = Math.max(0, ...q.stairX.filter((x) => Math.sign(x) === s || q.stairX.length === 1).map((x) => Math.abs(x) + q.stairW / 2));
    try1(`cargoF${s > 0 ? 'L' : 'R'}`, s, f0 - hz - 0.06, -1, fOut, s > 0 ? 'mix' : 'fass');
    try1(`cargoQ${s > 0 ? 'L' : 'R'}`, s, castleZ1 + hz + 0.06, 1, qOut, s > 0 ? 'fass' : 'mix');
  }
  return out;
}

/** 4.9.8c-9: Mittschiffs-Herzstück – Abstände und Maße (Laufgang neben dem Herzstück bis zu jedem Geschütz ≥ `aisle`) */
/** 5.0a-3: halbe Stärke der Holme und Pfosten der offenen Nagelbank (Hindernis) */
const FIFERAIL_T = 0.08;

export const DECK_CENTRE = { aisle: 0.9, margin: 0.3, doorRun: 1.6, coaming: 0.2, boatK: 0.15, boatMax: 7.2, boatMin: 3.0, beam: 0.24, hwMin: 0.55 } as const;

/**
 * 4.9.8c-9: Herzstück über der Gräting (Hauptluke): erhöhtes Süll mit Gitterrost; passt auf der Mittellinie um die Luke herum eine Barkasse
 * (Masten, Nagelbank, Spill, Pumpen samt Stand, Niedergang, Treppen an der Mitte und Zugang zu Kajüten- und Back-Tür bleiben frei), steht sie
 * auf Klampen über der Luke, sonst liegen Reservespieren gelascht auf dem Süll (kompakt). Daneben bleibt bis zu jedem Geschütz ein Laufgang.
 */
function deckCentrePlan(klasse: string, L: number, castleZ1: number, f0: number, q: GmQuarter, fore: GmFore, lower: { stair: { w: number; zTop: number; zBot: number }; grating: { z0: number; z1: number; hx: number } }, blockers: GmBlocker[], pumps: GmPump[]): GoldMasterLayout['deckLife']['centre'] {
  if (klasse === 'schaluppe') return null;
  const C = DECK_CENTRE, g = lower.grating;
  const band = 0.95 + C.margin;
  const busy: [number, number][] = [[-Infinity, castleZ1 + C.doorRun], [f0 - C.doorRun, Infinity]];
  for (const b of blockers) if (Math.abs(b.cx) - b.hx < band) busy.push([b.cz - b.hz - C.margin, b.cz + b.hz + C.margin]);
  for (const pm of pumps) busy.push([pm.stand[2] - 0.45, pm.base[2] + 0.45]);
  const st = lower.stair; busy.push([Math.min(st.zBot, st.zTop) - C.margin, Math.max(st.zBot, st.zTop) + C.margin]);
  // 5.0a-3: Antrittsfläche vor dem Niedergang (oben) frei – samt den 10 cm Rand, die jedes Hindernis des Herzstücks trägt
  const landPad = 0.1 + 0.02;
  if (st.zTop > st.zBot) busy.push([st.zTop, st.zTop + DECK_LANDING.depth + landPad]);
  else busy.push([st.zTop - DECK_LANDING.depth - landPad, st.zTop]);
  // Treppen an der Mitte: ganz frei halten, wenn sie die Mitte schneiden; sonst darf das Herzstück daneben stehen (schmaler, `stairs`)
  const stairs: { e: number; z0: number; z1: number }[] = [];
  for (const sx of q.stairX) {
    const e = Math.abs(sx) - q.stairW / 2;
    if (e < C.hwMin + 0.05) busy.push([castleZ1, castleZ1 + q.stairLen + C.margin]); else stairs.push({ e, z0: castleZ1, z1: castleZ1 + q.stairLen + C.margin });
  }
  for (const sx of fore.stairX) {
    const e = Math.abs(sx) - fore.stairW / 2;
    if (e < C.hwMin + 0.05) busy.push([f0 - fore.stairLen - C.margin, f0]); else stairs.push({ e, z0: f0 - fore.stairLen - C.margin, z1: f0 });
    // 5.0a-3: Antrittsfläche vor dem Fuß der Back-Treppe (mindestens `DECK_LANDING.depth` breit)
    const el = Math.abs(sx) - Math.max(fore.stairW, DECK_LANDING.depth) / 2 - 0.06;
    stairs.push({ e: el, z0: f0 - fore.stairLen - DECK_LANDING.depth - landPad, z1: f0 - fore.stairLen });
  }
  for (const sx of q.stairX) {
    const el = Math.abs(sx) + (q.flare ?? 0) - Math.max(q.stairW, DECK_LANDING.depth) / 2 - 0.06;
    stairs.push({ e: el, z0: castleZ1 + q.stairLen, z1: castleZ1 + q.stairLen + DECK_LANDING.depth + landPad });
  }
  // freier Abschnitt um die Luke (die Luke selbst gehört zum Herzstück)
  const gm = (g.z0 + g.z1) / 2;
  let z0 = -Infinity, z1 = Infinity;
  for (const [a, b] of busy) {
    if (b <= gm) z0 = Math.max(z0, b);
    else if (a >= gm) z1 = Math.min(z1, a);
    else { z0 = z1 = gm; }
  }
  const hatch = { z0: r3(g.z0 - 0.12), z1: r3(g.z1 + 0.12), hx: r3(g.hx + 0.12), h: C.coaming };
  const free = z1 - z0;
  let len = Math.min(C.boatMax, L * C.boatK, free - 0.1);
  let launch = len >= C.boatMin;
  let cz = launch ? r3(Math.min(Math.max((z0 + z1) / 2, hatch.z1 - len / 2 + 0.3), hatch.z0 + len / 2 - 0.3)) : r3(gm);
  if (launch && (cz - len / 2 < z0 - 1e-6 || cz + len / 2 > z1 + 1e-6)) cz = r3((z0 + z1) / 2);
  let hw = launch ? Math.min(0.95, len * C.beam) : hatch.hx;
  const zA = launch ? cz - len / 2 : hatch.z0, zB = launch ? cz + len / 2 : hatch.z1;
  for (const b of blockers) {
    if (b.id.startsWith('fiferail') || b.id.startsWith('mast') || b.id === 'capstan') continue;
    if (b.cz + b.hz < zA || b.cz - b.hz > zB) continue;
    hw = Math.min(hw, Math.abs(b.cx) - b.hx - C.aisle - 0.1);
  }
  for (const s of stairs) if (s.z1 > zA && s.z0 < zB) hw = Math.min(hw, s.e - 0.05);
  if (launch && hw < C.hwMin) { launch = false; hw = hatch.hx; }
  if (!launch) { len = r3(hatch.z1 - hatch.z0); cz = r3((hatch.z0 + hatch.z1) / 2); }
  // Hindernisse: erhöhte Luke und (falls da) Barkasse samt Klampen, je 10 cm Rand
  const blocks: GmBlocker[] = [{ id: 'hatch', cx: 0, cz: r3((hatch.z0 + hatch.z1) / 2), hx: r3(hatch.hx + 0.1), hz: r3((hatch.z1 - hatch.z0) / 2 + 0.1) }];
  if (launch) blocks.push({ id: 'launch', cx: 0, cz: cz, hx: r3(hw + 0.1), hz: r3(len / 2 + 0.1) });
  return { kind: launch ? 'launch' : 'spars', z: cz, len: r3(len), hw: r3(launch ? hw : hatch.hx), hatch, blocks };
}
export interface GmPump { base: V3; pivot: V3; stand: V3; scupper: V3; leverLen: number }

function r3(v: number): number { return Math.round(v * 1000) / 1000; }

export function hasGoldMaster(id: string): boolean { return GOLD_MASTER_IDS.includes(id) && !!GOLD_MASTER[id]; }

/** Halbe Rumpfbreite im Grundriss (`shipBuilder.halfWidth`) */
export function gmHalfWidth(c: Pick<ShipClass, 'id' | 'L' | 'W'>, z: number): number {
  const hv = HULL_VARIANTS[c.id];
  return Math.max(0.05, widthWith(hv, z / (c.L / 2))) * c.W / 2;
}

/** Außenhaut an der Deckskante (Schandeckel) bei z */
export function gmOuterTop(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, z: number): number {
  const D = deckHeightOf(c), t = z / (c.L / 2);
  return hullSideX(c, D, hullFnsOf(c.id), z, D + sheerAt(t, c.L) - 1e-4);
}

/**
 * Innenseite des Schanzkleids bei z: höchstens `bulwarkT` hinter der Außenhaut, nie innerhalb der Laufgrenze von `DeckGround`
 * (Hauptdeck 0,85, obere Decks 0,86 der Grundriss-Breite, + 2 cm Luft) und nie dünner als 0,1 m.
 */
export function gmBulwarkInner(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, z: number, top = false): number {
  const p = GOLD_MASTER[c.id];
  const out = gmOuterTop(c, z), walk = gmHalfWidth(c, z) * (top ? 0.86 : 0.85) + 0.02;
  return Math.min(out - 0.1, Math.max(walk, out - p.bulwarkT));
}

/** Innenwand der Kajüte (`shipBuilder.xIn`): 0,9 · Grundriss − 0,16 */
export function gmCabinInner(c: Pick<ShipClass, 'id' | 'L' | 'W'>, z: number): number {
  return Math.max(0.3, gmHalfWidth(c, z) * 0.9 - 0.16);
}

/**
 * Unterdeck-Verkleidung (Innenkante der Wegerung zwischen den Spanten) bei (z, y). 4.9.8c-5: von der glatten Haut ohne Berghölzer aus gemessen –
 * die Berghölzer sind außen aufgedoppelte Planken, die Wegerung innen folgt ihnen nicht (vorher sprang sie im Leviathan bis 28 cm nach außen
 * und stand dort vor dem Rand der Trocken-Maske).
 */
export function gmCeilingX(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, z: number, y: number): number {
  return gmHullX(c, z, y, false) - HULL_WALL - 0.25;
}

/** Glatter Übergang (S-Kurve) 0 … 1 */
function sstep(a: number, b: number, x: number): number { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/** Länge der Absätze (Achterdeck → Kuhl, Kuhl → Back) entlang z */
export const GM_DRIFT = { aft: 0.9, fore: 0.75 } as const;

/**
 * Oberkante der Planken unter dem Handlauf (Schandeckel-Oberkante + Schanzkleid) bei z: Achterdeck (Kastell) hoch, Kuhl 1,12 m über der
 * Deckskante, Back 1 m über ihrem Deck; dazwischen S-förmige Absätze. Der Handlauf liegt 9 cm darüber.
 */
export function gmRailY(c: ShipClass, z: number): number {
  const p = GOLD_MASTER[c.id], D = deckHeightOf(c), hl = c.L / 2;
  const lay = gmZones(c);
  const sh = (zz: number) => sheerAt(Math.max(-1, Math.min(1, zz / hl)), c.L);
  const yq = D + lay.qTop + 1.05 + 0.35 * (sh(z) - sh(lay.qz1));
  const yw = D + sh(z) + p.railH;
  const yf = D + lay.fTop + 1.0 + 0.3 * (sh(z) - sh(lay.fz0));
  if (z <= lay.qz1) return yq;
  if (z < lay.qz1 + GM_DRIFT.aft) return yq + (yw - yq) * sstep(lay.qz1, lay.qz1 + GM_DRIFT.aft, z);
  if (z < lay.fz0 - GM_DRIFT.fore) return yw;
  if (z < lay.fz0) return yw + (yf - yw) * sstep(lay.fz0 - GM_DRIFT.fore, lay.fz0, z);
  return yf;
}

/**
 * Einzug der Bordwand über der Deckskante (m je m Höhe): Kastell leicht, Kuhl stärker eingezogen, Bug ausfallend. 4.9.8c-9: 0,012/0,03 →
 * 0,03/0,06 – die Bordwand setzt das Tumblehome des Rumpfs (`HULL_SECTION`) bis zur Reling fort (Trocken-Maske: `DRY_CASTLE_SIDE.tum` ≥ Kastell)
 */
export const GM_TUMBLE = { castle: 0.03, waist: 0.06 } as const;
export function gmTumble(c: ShipClass, z: number): number {
  const lay = gmZones(c);
  // der stärkere Einzug der Kuhl beginnt erst an der Kastellkante (unter dem Achterkastell bleibt `castle`: dort rechnet die Trocken-Maske damit)
  const t = GM_TUMBLE.castle + (GM_TUMBLE.waist - GM_TUMBLE.castle) * sstep(lay.qz1, lay.qz1 + 1.6, z);
  return t - 0.1 * sstep(c.L * 0.26, c.L * 0.47, z);
}

/** Außenhaut über der Deckskante (Schanzkleid, Kastell, Back) bei (z, y) – ohne Bug-Fall (Blender folgt dem Fall exakt) */
export function gmUpperX(c: ShipClass, z: number, y: number): number {
  const D = deckHeightOf(c), hl = c.L / 2;
  const yTop = D + sheerAt(Math.max(-1, Math.min(1, z / hl)), c.L);
  return gmOuterTop(c, z) - gmTumble(c, z) * Math.max(0, y - yTop);
}

/** Heckgalerie: Grundriss-Wölbung nach achtern bei s = x / Halbbreite (−1 … 1) in Höhe y (oben weniger: einwärts geneigt) */
export function gmGalleryZ(c: ShipClass, s: number, y: number): number {
  const D = deckHeightOf(c), y0 = D + sheerAt(-1, c.L);
  const bulge = Math.max(0.08, 0.42 - 0.07 * (y - y0));
  return -c.L / 2 - bulge * (1 - Math.min(1, s * s));
}

/** Höhen und Grenzen der Zonen (für die Reling-Rechnung; gleiche Zahlen wie in goldMasterLayout) */
function gmZones(c: ShipClass): { qTop: number; qz1: number; fTop: number; fz0: number } {
  const hk = Math.pow(Math.max(1, c.L / 24), 0.6);
  const castleH = Math.max(2.55, (1.2 + c.decks * 0.5) * hk);
  const castleZ0 = -c.L / 2 + c.L * 0.02;
  return { qTop: castleH + 0.14, qz1: castleZ0 + c.L * 0.22, fTop: 0.9 + c.decks * 0.2 + 0.12, fz0: 0.46 * c.L / 2 };
}

/** 4.9.8c-3: Höhen der zwei Sockel-Reihen in den Gängen zwischen den Berghölzern (Kettenbergholz → Hauptbergholz → oberes Bergholz) */
export function gmSocketRows(c: Pick<ShipClass, 'L' | 'decks'>): [number, number] {
  const D = deckHeightOf(c);
  return [r3(((WALES[0].b + WALES[1].a) / 2) * D), r3(((WALES[1].b + WALES[2].a) / 2) * D)];
}

/**
 * 4.9.8c-3: Sockel-Plan eines Gold-Master-Rumpfs. Felder = Mitten zwischen zwei Spanten im Unterdeck; das Feld der Plankenkiste bleibt frei,
 * aus den übrigen werden je Bordseite `n / 2` gleichmäßig gewählt (Reihen abwechselnd). Null ohne Gold-Master.
 */
export function gmSocketPlan(c: ShipClass): SocketPlan | null {
  const p = GOLD_MASTER[c.id];
  if (!p || !GOLD_MASTER_IDS.includes(c.id)) return null;
  const z0 = -c.L * 0.36, z1 = c.L * 0.3;
  const frames: number[] = [];
  for (let z = Math.ceil((z0 - p.frameOff) / p.frameStep) * p.frameStep + p.frameOff; z <= z1 + 1e-6; z += p.frameStep) frames.push(r3(z));
  const bays: number[] = [];
  for (let i = 0; i + 1 < frames.length; i++) {
    const m = r3((frames[i] + frames[i + 1]) / 2);
    if (Math.abs(m - p.damage.crateZ) > 0.3) bays.push(m);
  }
  const per = Math.max(1, Math.floor((SOCKET_COUNTS[c.id] ?? 16) / 2));
  const zs: number[] = [];
  for (let k = 0; k < per; k++) zs.push(bays[per === 1 ? 0 : Math.round((k * (bays.length - 1)) / (per - 1))]);
  return { zs, ys: gmSocketRows(c), innerX: (z: number, y: number) => gmCeilingX(c, z, y) };
}

/** Halbbreite des begehbaren Unterdecks an der Stelle z (lineare Zwischenwerte der 17 Stützstellen) */
export function lowerHalfAt(lo: { z0: number; z1: number; half: readonly number[] }, z: number): number {
  const n = lo.half.length - 1, f = Math.max(0, Math.min(n, ((z - lo.z0) / (lo.z1 - lo.z0)) * n)), i = Math.min(n - 1, Math.floor(f)), t = f - i;
  return lo.half[i] * (1 - t) + lo.half[i + 1] * t;
}

/**
 * 5.0a-3: Arbeitspunkt am Leck im Unterdeck (Schiffsraum x, z): 0,55 m vor der Wegerung, aber nie weiter als 0,6 m über den begehbaren Rand
 * hinaus – an schlanken Rümpfen (Brigg) lag er sonst 1,4 m vom nächsten Stand entfernt, außerhalb der Reichweite von 1,35 m.
 */
export function leakWorkPoint(lo: { z0: number; z1: number; half: readonly number[] }, inner: readonly number[], inN: readonly number[]): [number, number] {
  const l = Math.hypot(inN[0], inN[2]) || 1;
  const x = inner[0] + (inN[0] / l) * 0.55, z = inner[2] + (inN[2] / l) * 0.55;
  const lim = lowerHalfAt(lo, z) + LEAK_REACH_OUT;
  return [Math.abs(x) > lim ? Math.sign(x) * lim : x, z];
}
export const LEAK_REACH_OUT = 0.6;

/** 4.9.8c-3: Lecks-Sockel einer Klasse – Gold-Master nach Spanten-Plan, sonst die gleichmäßige Verteilung (`holeSockets`) */
export function damageSocketsOf(c: ShipClass): HoleSocket[] {
  return holeSockets(c, gmSocketPlan(c));
}

/** Bauplan einer Klasse (null = kein Gold-Master) */
export function goldMasterLayout(c: ShipClass): GoldMasterLayout | null {
  const p = GOLD_MASTER[c.id];
  if (!p || !GOLD_MASTER_IDS.includes(c.id)) return null;
  const D = deckHeightOf(c), hk = Math.pow(Math.max(1, c.L / 24), 0.6);
  const hw = (z: number) => gmHalfWidth(c, z);
  // ---- Achterdeck und Kajüte (gleiche Zahlen wie der alte Rumpfbau: Kajüte, Kamera und Trocken-Maske bleiben gleich) ----
  const castleH = Math.max(2.55, (1.2 + c.decks * 0.5) * hk);
  const sternLen = c.L * 0.22;
  const castleZ0 = -c.L / 2 + c.L * 0.02, castleZ1 = castleZ0 + sternLen;
  const top = castleH + 0.14;
  const quarter: GmQuarter = {
    z0: r3(castleZ0), z1: r3(castleZ1), top: r3(top), stairX: p.qStairSide ? [p.qStairSide * p.qStairX] : [-p.qStairX, p.qStairX], stairW: p.qStairW, stairLen: r3(top / (p.qSlope ?? 0.58)), flare: 0,
    doorHalf: p.doorHalf, cabin: { zA: r3(castleZ0 + 0.16), zB: r3(castleZ1 - 0.16) },
  };
  // ---- Back ----
  const foreT0 = 0.46;
  const f0 = foreT0 * c.L / 2, fh = 0.9 + c.decks * 0.2, topF = fh + 0.12;
  const bowZ = c.L / 2 + rakeAt(1, c.L), bowTop = D + sheerAt(1, c.L);
  const fore: GmFore = { z0: r3(f0), z1: r3(c.L / 2 + rakeAt(1, c.L)), top: r3(topF), stairX: [-p.fStairX, p.fStairX], stairW: p.fStairW, stairLen: r3(topF / (p.fSlope ?? 0.58)) };
  // ---- Unterdeck ----
  const drop = p.lowerFloorY - D;
  const z0 = r3(-c.L * 0.36), z1 = r3(c.L * 0.3);
  const half: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const z = z0 + (i / 16) * (z1 - z0);
    let w = Infinity;
    for (let k = 0; k <= 6; k++) w = Math.min(w, gmHullX(c, z, p.lowerFloorY + (k / 6) * (D + p.lowerCeil - p.lowerFloorY)));
    half.push(r3(Math.max(0.4, w - HULL_WALL - p.lowerLiner)));
  }
  const run = Math.abs(drop) * (p.lowerRun ?? STAIR_RUN);
  const masts: GmMast[] = c.masts.map((mz, mi) => {
    const z = mz * c.L, h = mastHeightOf(c, mi), dz = p.deadeyes[mi] ?? { c: -0.3, step: 0.6 };
    const deadeyes = [-2, -1, 0, 1, 2].map((k) => r3(z + dz.c + k * dz.step)).sort((a, b) => b - a);
    const chanY = D + sheerAt((z + dz.c) / (c.L / 2), c.L) + 0.62;
    return {
      z: r3(z), h: r3(h), rake: (p.rakeDeg[mi] ?? 4) * Math.PI / 180, footY: r3(p.lowerFloorY), pivotY: r3(D + h * 0.64), topY: r3(D + h),
      deadeyes, chanY: r3(chanY), chanX: r3(gmOuterTop(c, z + dz.c) + 0.5),
      collar: r3(mastSpec(c, D, mi, (p.rakeDeg[mi] ?? 4) * Math.PI / 180, p.lowerFloorY).rDeck + DECK_LANDING.collar),
    };
  });
  const pillars = masts.filter((m) => m.z > z0 + 0.3 && m.z < z1 - 0.3).map((m) => ({ x: 0, z: m.z, r: 0.3 }));

  // ---- Stückpforten ----
  const portY = D + p.port.sill + p.port.h / 2;
  // `gun`: Platz in der alten Geschütz-Reihe (die Pforten, die auf Kanonen-Stufe 3 offen sind), −1 = keiner
  const ports: GmPort[] = p.ports.map((z, i) => ({ i, z, gun: p.open[2].indexOf(i), y: r3(portY), x: r3(gmOuterTop(c, z)) }));
  // ---- Spanten (Unterdeck) und Decksbalken ----
  const frames: number[] = [], beams: number[] = [];
  for (let z = Math.ceil((z0 - p.frameOff) / p.frameStep) * p.frameStep + p.frameOff; z <= z1 + 1e-6; z += p.frameStep) frames.push(r3(z));
  for (let z = Math.ceil((z0 - p.frameOff) / (p.frameStep / 2)) * (p.frameStep / 2) + p.frameOff; z <= z1 + 1e-6; z += p.frameStep / 2) beams.push(r3(z));
  // ---- Aufbauten an Deck (Blocker) ----
  const blockers: GmBlocker[] = [];
  // 5.0a-3: Mastkragen nach der Mastdicke (vorher fest 0,45 m: der Kragen stand bis 0,63 m vor dem Niedergang)
  for (const m of masts) {
    const mr = r3(m.collar + 0.01);
    if (m.z > castleZ1 && m.z < f0) blockers.push({ id: `mast${m.z}`, cx: 0, cz: m.z, hx: mr, hz: mr });
  }
  // Nagelbank um den Großmast (Belegnägel), Spill, Kanonen an den offenen Pforten
  const main = masts[Math.min(1, masts.length - 1)];
  const fr = p.fiferail ?? { hx: 0.95, hz: 0.62 };
  // 5.0a-3: stünde die Nagelbank in der Antrittsfläche des Niedergangs, öffnet sie nach achtern (Querholz vorn), endet achtern am Kragen
  // und rückt mit den Seitenholmen neben die Fläche (Treppen bleiben, wo sie sind; nur die Bank weicht)
  const hs = { x: p.hatchX, w: p.hatchW, zTop: p.hatchZTop };
  const frZ0 = main.z + 0.05 - fr.hz, frZ1 = main.z + 0.05 + fr.hz, landEnd = hs.zTop + DECK_LANDING.depth;
  const landHalf = Math.max(DECK_LANDING.depth, hs.w) / 2;
  let fiferail: GmFiferail = { cx: 0, cz: r3(main.z + 0.05), hx: fr.hx, hz: fr.hz, open: 'fore' };
  if (frZ0 < landEnd + 0.1 && frZ1 > hs.zTop && Math.abs(hs.x) < fr.hx + landHalf) {
    const z0 = main.z - main.collar, hx = r3(Math.max(fr.hx, Math.abs(hs.x) + landHalf + 0.2));
    // kurze Decks (Schaluppe): vorn beginnt gleich die Antrittsfläche der Back-Treppen – dann enden die Holme davor; passt das Querholz nicht
    // mehr vor den Mastkragen, bleiben nur die zwei Seitenholme neben dem Mast (`open: 'sides'`)
    const fl0 = fore.z0 - fore.stairLen - DECK_LANDING.depth, t = FIFERAIL_T;
    const foreIn = Math.min(...fore.stairX.map((x) => Math.abs(x))) - Math.max(fore.stairW, DECK_LANDING.depth) / 2;
    const z1 = hx + t > foreIn ? Math.min(frZ1, fl0 - 0.05) : frZ1;
    const open: GmFiferail['open'] = z1 - 2 * t < main.z + main.collar ? 'sides' : 'aft';
    fiferail = { cx: 0, cz: r3((z0 + z1) / 2), hx, hz: r3((z1 - z0) / 2), open };
    const F = fiferail;
    if (open === 'aft') blockers.push({ id: 'fiferailF', cx: 0, cz: r3(F.cz + F.hz - t), hx: F.hx, hz: t });
    for (const s of [-1, 1]) blockers.push({ id: s < 0 ? 'fiferailR' : 'fiferailL', cx: r3(s * (F.hx - t)), cz: F.cz, hx: t, hz: F.hz });
  } else blockers.push({ id: 'fiferail', cx: 0, cz: fiferail.cz, hx: fr.hx, hz: fr.hz });
  if (p.capstanZ !== null) blockers.push({ id: 'capstan', cx: 0, cz: p.capstanZ, hx: 0.55, hz: 0.55 });
  for (const q of ports) {
    if (q.gun < 0) continue;
    const inner = gmBulwarkInner(c, q.z);
    const gw = r3(0.78 * p.gunScale);
    for (const s of [-1, 1]) blockers.push({ id: `gun${q.gun}${s > 0 ? 'L' : 'R'}`, cx: r3(s * (inner - gw)), cz: q.z, hx: gw, hz: 0.45 });
  }
  // 4.9.8c-3: Lenzpumpe (Stock, Gabel und Schwengel nach achtern) – der Griff bleibt frei, dort steht der Pumpende
  // 4.9.8c-5: 0 Pumpen (nur Eimer), 1 (Steuerbord, +x) oder 2 (gespiegelt); das Speigatt liegt auf der Seite der Pumpe
  const dm = p.damage, leverLen = 1.45;
  const pumpXs = p.pumps === 2 ? [dm.pumpX, -dm.pumpX] : p.pumps === 1 ? [dm.pumpX] : [];
  const pumps: GmPump[] = pumpXs.map((px) => {
    blockers.push({ id: pumpXs.length > 1 && px < 0 ? 'pump2' : 'pump', cx: px, cz: dm.pumpZ, hx: 0.3, hz: 0.3 });
    const sx = gmOuterTop(c, dm.pumpZ) * (px < 0 ? -1 : 1);
    return {
      base: [px, r3(D), dm.pumpZ], pivot: [px, r3(D + 1.08), dm.pumpZ], stand: [px, r3(D), r3(dm.pumpZ - leverLen - 0.35)],
      scupper: [r3(sx + Math.sign(sx || 1) * 0.04), r3(D + 0.06), dm.pumpZ], leverLen,
    };
  });
  const crateHx = 0.36, crateHz = 0.62;
  const crateX = r3(dm.crateSide * (gmCeilingX(c, dm.crateZ, p.lowerFloorY + 0.3) - 0.06 - crateHx));
  const damage: GoldMasterLayout['damage'] = {
    pump: pumps[0] ?? null, pumps,
    crate: { base: [crateX, p.lowerFloorY, dm.crateZ], hx: crateHx, hz: crateHz, h: 0.55, stand: [r3(crateX - dm.crateSide * (crateHx + 0.55)), p.lowerFloorY, dm.crateZ] },
  };
  // ---- Unterdeck (nach der Kiste: sie ist dort ein Hindernis, samt der zwei an der Wegerung lehnenden Planken) ----
  const lower: GoldMasterLayout['lower'] = {
    drop: r3(drop), ceil: p.lowerCeil, z0, z1, half,
    stair: { x: p.hatchX, w: p.hatchW, zTop: p.hatchZTop, zBot: r3(p.hatchZTop - run) },
    pillars, boxes: [{ cx: r3(crateX + dm.crateSide * 0.03), cz: dm.crateZ, hx: r3(crateHx + 0.07), hz: r3(crateHz + 0.4) }],
    floorY: p.lowerFloorY, grating: { ...p.grating },
  };
  // ---- Befestigungspunkte ----
  const castleMid = (castleZ0 + castleZ1) / 2;
  const qTop = D + top;
  const sternZ = castleZ0;
  const bulge = Math.min(1.7, 0.026 * c.L + 0.16);
  const helm: V3 = [0, r3(qTop), r3(castleMid + sternLen * 0.15)];
  // Heck: Oberkante der Heckreling (Taffrail) und Halbbreite dort
  const yT = gmRailY(c, -c.L / 2), xsT = gmUpperX(c, -c.L / 2, yT);
  const points: GoldMasterLayout['points'] = {
    helm,
    binnacle: [0, r3(qTop), r3(helm[2] + 1.25)],
    bell: [0, r3(qTop), r3(castleZ1 - 0.32)],
    capstan: p.capstanZ === null ? null : [0, r3(D), p.capstanZ],
    sternLamps: [[0, r3(yT + 0.85), r3(gmGalleryZ(c, 0, yT) - 0.3)], ...[-1, 1].map((sd) => [r3(sd * p.sternLampX), r3(yT + 0.7), r3(gmGalleryZ(c, (sd * p.sternLampX) / xsT, yT) - 0.3)] as V3)],
    crest: [0, r3(qTop + 0.62), r3(gmGalleryZ(c, 0, qTop + 0.62) - 0.27)],
    // 4.9.8c-4: Flaggenstock-Schuh auf dem Achterdeck, 0,3 m vor der Innenkante der Heckreling (die Kappe trägt die mittlere Heck-Laterne)
    ensign: [0, r3(qTop), r3(gmGalleryZ(c, 0, yT) + 0.645)],
    bowLamp: [0, r3(D + topF + 1.4), r3(bowZ - 1.9)],
    catheads: [-1, 1].map((s) => [r3(s * (hw(c.L * 0.36) * 0.98 + 0.75)), r3(D + topF + 0.55), r3(c.L * 0.36)] as V3),
    anchor: [r3(hw(c.L * 0.36) * 0.98 + 1.0), r3(D + topF - 0.9), r3(c.L * 0.36)],
    figurehead: [0, r3(bowTop), r3(bowZ)],
    cabinLamps: [[0, r3(D + castleH - 0.75), r3(castleMid + 0.2)]],
    lowerLamps: frames.filter((_, i) => i % 2 === 1).map((z) => [0, r3(D + p.lowerCeil - 0.5), r3(z + p.frameStep / 2)] as V3),
  };
  const sockets = damageSocketsOf(c).map((s) => ({ i: s.i, x: s.x, y: s.y, z: s.z, row: s.row, inner: s.inner }));
  // ---- 4.9.8c-9: Mittschiffs-Herzstück (Hindernis mit 10 cm Rand um Klampen und Laschings) ----
  const centre = deckCentrePlan(c.id, c.L, castleZ1, f0, quarter, fore, lower, blockers, pumps);
  if (centre) blockers.push(...centre.blocks);
  const cargo = deckCargoPlan(c, castleZ1, f0, quarter, fore, p.entry, ports, blockers);
  for (const cb of cargo) blockers.push({ id: cb.id, cx: cb.cx, cz: cb.cz, hx: r3(cb.hx + 0.06), hz: r3(cb.hz + 0.06) });
  // ---- 4.9.8c-7: Bugspriet, Masten und Stage ----
  const bowsprit = bowRig(bowRigInput(c, null, masts[0]?.rake));
  const rigMasts = masts.map((m, mi) => mastSpec(c, D, mi, m.rake, p.lowerFloorY));
  const up = (q: { z: number; y: number }, k: number): [number, number] => [q.y + Math.cos(bowsprit.sprit.tilt) * k, q.z - Math.sin(bowsprit.sprit.tilt) * k];
  const stays = stayPlan(rigMasts, { stayB: [bowsprit.stay.b.y, bowsprit.stay.b.z], cap: up(bowsprit.cap.c, bowsprit.cap.hy), jibTip: up(bowsprit.jib.tip, bowsprit.jib.r1) }, c.L / 15);
  return {
    id: c.id, L: c.L, W: c.W, D: r3(D), hk: r3(hk), draft: r3(keelDraftOf(c)), deckY: r3(D), castleH: r3(castleH), foreH: r3(fh),
    quarter, fore, lower, ports, port: { ...p.port }, entry: { ...p.entry }, masts, fiferail, bowsprit, rig: { masts: rigMasts, stays }, frames, beams, blockers, points,
    bow: { z: r3(bowZ), top: r3(bowTop) }, stern: { z: r3(sternZ), bulge: r3(bulge), transomZ: r3(-c.L / 2) }, sockets, damage,
    style: { twinStair: !!p.twinStair, lowerPorts: !!p.lowerPorts, galleries: p.galleries ?? 1, crown: !!p.crown, gunScale: p.gunScale, bowGunX: p.bowGunX },
    deckLife: { centre, cargo },
  };
}
