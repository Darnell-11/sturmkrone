/**
 * 4.9.8c-6 – Schiffs-Effekte (Höllenfeuer, Geisterfeuer, Sturmkrone-Blitze, Königsglut, Blutmond-Abgrund) am Gold-Master.
 *
 * Alles läuft über vorhandene Zeichner, darum kostet kein Effekt ein Shader-Programm:
 *  - Flammen, Funken, Rauch und Lichthöfe der Kohlenbecken sind `GlowEmitter` (Schichten des GlowSystems); Fahrtwind (`drift` = −Fahrt)
 *    und Umfärbung (`recolor`) gehen je Instanz in den Shader (`iFx`), die Zungen lehnen sich mit dem scheinbaren Wind nach achtern.
 *  - Augen der Galionsfigur und Plasma-Kugeln sind Lichthöfe ohne Zungen (`flameK = 0`).
 *  - Lichtbögen zwischen Mast-Topps, Bugspriet, Trophäenhalter und Figur: Takt und Zickzack-Lauf im `GlowWriter`, gezeichnet als
 *    Blitz-Glieder aus dem Pool der Kampf-Effekte (`jag`, wie die Faji-Blitze) plus ein lockerer Schein aus Lichthöfen.
 *  - Königsglut-Funken, Bugnebel, dunkler Rauch und der Dampfstoß beim Untergang gehen über die Teilchen der Welt (`ShipFxHost`, setzt
 *    `SeaWorld`): sie leben in Weltlage und ziehen von selbst achteraus, wenn das Schiff fährt.
 *  - Klänge sind prozedural (`audio/shipFxSounds.ts`) bzw. die lokale Feuer-Schleife `z.fire` – 0 ElevenLabs.
 *
 * Nichts Neues je Bild: Emitter, Farben, Pfad-Puffer und Optionen entstehen beim Ausrüsten (`ShipFxRig`), danach werden nur Zahlen
 * nachgeführt. Die Regeln (scheinbarer Wind, Verlöschen, Bogen-Verbindungen, Zickzack-Pfad, Takt) sind rein und getestet.
 */
import { Color, type Object3D, type PerspectiveCamera, Vector3 } from 'three';
import { bank, distanceGain, type BankVoice } from '../../audio/AudioSampleBank';
import { registerShipFxSounds, type ShipFxSoundId } from '../../audio/shipFxSounds';
import { SHIP_EFFECTS, type ShipEffectDef, type ShipEffectId } from '../../data/shipCosmetics';
import { glowHub, makeEmitter, type GlowApi, type GlowEmitter, type GlowWriter } from '../../render/glow';
import type { LightAnchor } from '../../render/shipLights';
import type { ShipCosmetic } from './cosmeticFit';
import { flipbookOpts, flipbooks, type FlipbookId } from '../../render/vfxFlipbookPool';
import { aaaVfx, ribbonSpec, type RibbonSpec } from '../../vfx/aaaVfxPools';
import { VFX_PAL, type VfxPalette } from '../../vfx/aaaVfxShaders';

// ------------------------------------------------------------------------------------------------ Zahlen

export const SHIP_FX = {
  /** Verlöschen beim Untergang (s) und Dampfwolken des Stoßes */
  douseS: 1.2,
  steamN: 10,
  /** Lichtbögen nur bis zu diesem Kameraabstand (m) */
  arcNear: 420,
  /** kleinster Perlenabstand (m) und Höchstzahl der Lichthöfe je Schiff und Bild; reicht das Budget nicht, wachsen Abstand und Perlen
   *  gemeinsam (die Kette bleibt geschlossen) */
  beadStep: 0.3,
  beadsMax: 150,
  /** Glieder eines Bogens und neuer Zickzack-Lauf alle … s (die Glieder leben so lange, bei voller Fahrt bleiben sie ≤ 0,35 m zurück) */
  arcSegs: 12,
  arcJitterS: 0.04,
  /** Brennzeit eines Bogens und Pause bis zum nächsten (s): ruhig bzw. im Orkan */
  arcOn: [0.12, 0.34] as const,
  arcOffCalm: [0.5, 2.4] as const,
  arcOffStorm: [0.06, 0.5] as const,
  /** Teilchen der Welt je Sekunde (nur bis `particleNear` m Kameraabstand) */
  // 4.9.8c-13: alle Teilchen-Raten der Segel- und Ganz-Schiff-Effekte um rund 30 % gesenkt (Schiff und Segel bleiben lesbar)
  emberRate: 21,
  mistRate: 2.4,
  smokeRate: 1.25,
  particleNear: 260,
  /** Klangschleifen: Start unter … m, Ende über … m */
  audioIn: 95,
  audioOut: 115,
  // ---- 4.9.8c-8: Ganz-Schiff-Effekte (alles Lichthöfe und kleine Zungen des GlowSystems: +0 Programme)
  /** höchstens so viele Mündungen je Schiff (offene, besetzte Pforten; gleichmäßig verteilt) */
  muzzleMax: 32,
  /** Anker am Unterliek je Segel (Anteil der Segelbreite) */
  footAt: [-0.32, 0, 0.32] as const,
  /** Segel gerafft: nur leises Glimmen (Stärke); gesetzt: voll. Lichthof am Unterliek (m) */
  footFurled: 0.22,
  footSize: 0.26,
  /** Tuch-Leuchten (Emissive-Anteil der Effektfarbe): gerafft / gesetzt */
  sailGlow: [0.006, 0.022] as const,
  /** Elmsfeuer an den Topps (m) */
  elmoSize: 0.34,
  /** Bugwellen-Glut: Teilchen je Sekunde bei 10 m/s, ab dieser Fahrt (m/s) */
  bowRate: 14,
  bowMin: 1.5,
  // ---- 4.9.8c-9: Brachial-Effekte (Flammenvorhänge, Glutadern, Feuerbälle, lebendes Trophäenbecken; alles GlowSystem/Teilchen: +0 Programme)
  /** Kanten-Anker je Segel (Anteil der Segelbreite/-höhe): Unterliek-Ecken bei ±foot, Seitenliek-Mitte bei ±leech in Höhe leechY · Höhe */
  edgeAt: { foot: 0.49, leech: 0.46, leechY: 0.14 },
  /** Flammenvorhang: Zungen am Unterliek und je Seitenliek (nah), Breite/Höhe (m), Flammen-Budget je Schiff und Bild (voll / Sparstufe / fern),
   *  ab `far` m die ferne Zahl */
  curtain: { foot: 7, side: 3, w: 0.62, h: 1.5, budget: 132, lite: 36, farBudget: 40, far: 190 },
  /** Glutadern an Reling, Pfosten und Schanzkleid: Anker je Seite (höchstens), Abstand (m), Perlen je Glied */
  railMax: 14,
  railStep: 3.0,
  railBeads: 2,
  /** Feuerball der Mündung: Plätze, Lebensdauer (s), Startgeschwindigkeit (m/s) */
  ballMax: 24,
  ballLife: 0.62,
  ballSpeed: 21,
  /** Teilchen der Vorhänge je Schiff und Sekunde: schwarzer Rauch, Funken-/Aschenschweif, Geisternebel, Goldregen */
  curtainSmoke: 1.5,
  curtainAsh: 75,
  ghostMist: 1.8,
  goldRain: 21,
  /** Seelen-Irrlichter durch die Takelage, Lichtbänder der Königsglut (Perlen je Band) */
  wisps: 4,
  bands: 5,
  /** Trophäenbecken: Größe des Feuers (m, × Trägermaßstab), Takt der Kondensator-Bögen (s) */
  trophySize: 1.3,
  condenserS: 0.075,
  /** Lichtbögen: Grundbreite (m) und höchstens so viele Zusatz-Bögen über Rahen und Segeln */
  arcWidth: 0.52,
  sailArcs: 12,
} as const;

// ------------------------------------------------------------------------------------------------ 4.9.8c-11: Flipbook-Effekte

/** Raten (je Sekunde) und Maße der Flipbook-Effekte an Segeln und Mündungen */
export const FLIP_FX = {
  /** Flammen je Segel an den Schothörnern und am Unterliek, Rauch je Segel; gerefft nur dieser Anteil (das Tuch hängt dann an der Rah) */
  clew: 6.5,
  hem: 10.5,
  smoke: 1.1,
  furled: 0.45,
  /** Kometenschweif je Segel bei voller Fahrt (ab `tailMin` m/s, voll ab `tailFull`) */
  tail: 4.8,
  /** 4.9.8c-13: Schweife nur an den Schothörnern, höchstens 1,2 m breit, lang gezogen */
  tailMax: 1.2,
  tailStretch: 3,
  tailMin: 2,
  tailFull: 11,
  /** Mündungen: Flämmchen und Rauch je Mündung */
  muzzle: 4.5,
  muzzleSmoke: 1.1,
  /** volle Rate bis … m Kameraabstand (deckt die Steuer-Kamera des Leviathan, ~170 m), dann linear bis `particleNear` auf `lodMin` */
  lodNear: 190,
  lodMin: 0.25,
  /** Abdunkelung des Rauchs (0 … 1) */
  smokeDark: 0.42,
  /** 4.9.8c-13: seidige Schleier statt runder Scheiben – Größe der Schothorn-/Saum-Zungen (m, höchstens), Streckung entlang der Bahn,
   *  Deckkraft von Rauch und Nebel (0,18 … 0,35), Funken-Fäden und Glut-Splitter je Segel und Sekunde */
  clewMax: 1.5,
  hemMax: 1.15,
  stretch: 1.7,
  smokeAlpha: [0.18, 0.35] as const,
  threads: 2.2,
} as const;

/**
 * Flipbook-Aussehen je Effekt: Atlas, Palette (`VFX_PAL`, Farbe kommt aus der HDR-Rampe des Shaders) und Größenfaktor für Segelflammen,
 * Rauch, Schweif, Mündung, Feuerball (seit 4.9.8c-12 immer `ember_burst`: Feuerball + Glut-Schockwelle) und Funken
 */
export interface FlipLook {
  flame: FlipbookId; flameK: number; pal: VfxPalette;
  smoke: number; smokePal: VfxPalette;
  tail: FlipbookId; tailDark: boolean; tailPal: VfxPalette;
  muzzle: FlipbookId;
  ball: FlipbookId;
  spark: FlipbookId; sparkPal: VfxPalette;
}
export const FLIP_LOOK: Readonly<Record<ShipEffectId, FlipLook>> = {
  hellfire: { flame: 'fire_roar', flameK: 1, pal: 'hellfire', smoke: 1, smokePal: 'smoke', tail: 'fire_roar', tailDark: false, tailPal: 'hellfire',
    muzzle: 'fire_roar', ball: 'ember_burst', spark: 'ember_burst', sparkPal: 'ember' },
  ghostfire: { flame: 'ghost_wisp', flameK: 0.75, pal: 'ghostfire', smoke: 0, smokePal: 'smoke', tail: 'ghost_wisp', tailDark: false, tailPal: 'ghostfire',
    muzzle: 'ghost_wisp', ball: 'ember_burst', spark: 'ember_burst', sparkPal: 'ghostfire' },
  storm_lightning: { flame: 'lightning_arc', flameK: 0.95, pal: 'storm', smoke: 0, smokePal: 'smoke', tail: 'lightning_arc', tailDark: false, tailPal: 'storm',
    muzzle: 'lightning_arc', ball: 'ember_burst', spark: 'ember_burst', sparkPal: 'storm' },
  royal_embers: { flame: 'fire_roar', flameK: 0.8, pal: 'royal', smoke: 0, smokePal: 'smoke', tail: 'ember_burst', tailDark: false, tailPal: 'royal',
    muzzle: 'fire_roar', ball: 'ember_burst', spark: 'ember_burst', sparkPal: 'royal' },
  bloodmoon_abyss: { flame: 'fire_roar', flameK: 1.05, pal: 'blood', smoke: 1.8, smokePal: 'abyss', tail: 'smoke_plume', tailDark: true, tailPal: 'abyss',
    muzzle: 'fire_roar', ball: 'ember_burst', spark: 'ember_burst', sparkPal: 'blood' },
};

/** Abstands-Faktor der Flipbook-Raten (1 nah, `lodMin` an der Teilchen-Grenze) */
export function flipLod(dist: number): number {
  if (dist <= FLIP_FX.lodNear) return 1;
  const k = (dist - FLIP_FX.lodNear) / Math.max(1, SHIP_FX.particleNear - FLIP_FX.lodNear);
  return Math.max(FLIP_FX.lodMin, 1 - k * (1 - FLIP_FX.lodMin));
}

// ------------------------------------------------------------------------------------------------ 4.9.8c-12: AAA-Endgame-VFX

/** Zahlen der Erosions-Bänder (Vorhänge, Schleier, Kanonen-Kegel, Kronen) und 3D-Blitze */
export const AAA_FX = {
  /** Bänder nur bis zu diesem Kameraabstand (m) */
  near: 230,
  /** Flammenvorhang am Unterliek: Höhe (m) knapp gesetzt … voll gesetzt; Schleier nach achtern (m) ab `veilMin` m/s, voll ab `veilFull` */
  curtainH: [1.1, 2.4] as const,
  veil: [5, 10] as const,
  veilMin: 2,
  veilFull: 11,
  /** unter diesem Segelstand (Anteil der Tuchhöhe, `Segel.scale.y`) gilt ein Segel als gerefft: kein Band, nur Glimmen an der Rah */
  reefRibbon: 0.36,
  /** Kanonen-Kegel: Länge (m) zwischen Puls-Tief und -Hoch, Puls (Hz), Breite am Rohr / an der Spitze (m) */
  // 4.9.8c-13: schlanke Zungen 1,5 … 2,2 m nach achtern (vorher 1,4 … 2,4 m und 0,62 m breit), weiß-heißer Kern innen
  jetLen: [1.5, 2.2] as const,
  jetHz: 1.05,
  jetW: [0.28, 0.04] as const,
  /** weiß-heißer Glutkern der Mündung: Breite am Rohr (m), Länge (Anteil der Zunge), HDR-Faktor (die Rampe läuft dort ins Weiß) */
  coreW: 0.15,
  coreLen: 0.5,
  coreK: 2.8,
  /** aufsteigende Rauch- und Funkenlinien je Mündung und Sekunde */
  muzzleSparks: 0.7,
  /** Glühen der Segel-Unterkante (HDR-Faktor auf die Effektfarbe) */
  hem: 0.75,
  /** Vorhänge hängen so weit hinter dem Tuch (m, nach achtern): sie färben das Segel nicht ein */
  curtainOff: 0.45,
  /** Stärke der Vorhänge relativ zur Effekt-Stärke */
  curtainK: 0.45,
  /** Blitze von Rohr zu Rohr: Pause (s) */
  cannonArc: [0.1, 0.42] as const,
  /** Kronen-Aura: Zacken je Mastspitze, Radius (m) */
  crown: 5,
  crownR: 0.62,
  /** Gold-Glühwürmchen, Geister-Kielwasser, Feuer-Bugwelle (Teilchen je Sekunde) */
  fireflies: 30,
  wake: 6.5,
  bowFire: 11,
  /** 4.9.8c-13: Rumpf-Akzente (Bergholz/Schanzkleid-Oberkante, Bug-Übergang, Heck-Seitenkanten) – dezent: eine Glut-Ader alle … s je Schiff,
   *  Glut-Ader breit (m) und lang (Anker), Nebel je Sekunde (Geisterfeuer), Blitz-Faden alle … s (Sturmkrone) */
  veinGap: [0.22, 0.55] as const,
  veinW: 0.045,
  veinSpan: 4,
  hullMist: 2.4,
  hullArc: [0.7, 1.9] as const,
} as const;

/** Bänder-Aussehen je Effekt */
export interface AaaLook {
  pal: VfxPalette;
  /** Höhe der Vorhänge, Länge der Schleier, Schothorn-Flammen (Anteile), Stärke */
  curtain: number; veil: number; clew: number; k: number;
  /** Blutmond: pechschwarze Schatten-Vorhänge hinter dem Feuer; Höllenfeuer: Drachenmaul an den Kanonen; Königsglut: Kronen; Geist: Nebel */
  dark: boolean; jaw: boolean; crown: boolean; mistVeil: boolean;
  /** Länge der Kanonen-Kegel (Anteil) */
  jet: number;
}
export const AAA_LOOK: Readonly<Record<ShipEffectId, AaaLook>> = {
  hellfire: { pal: 'hellfire', curtain: 1, veil: 1, clew: 1, k: 1.15, dark: false, jaw: true, crown: false, mistVeil: false, jet: 1 },
  ghostfire: { pal: 'ghostfire', curtain: 0.95, veil: 1.1, clew: 0.9, k: 1.05, dark: false, jaw: false, crown: false, mistVeil: true, jet: 0.95 },
  storm_lightning: { pal: 'storm', curtain: 0.55, veil: 0.65, clew: 0.7, k: 1.1, dark: false, jaw: false, crown: false, mistVeil: false, jet: 0.9 },
  royal_embers: { pal: 'royal', curtain: 0.8, veil: 1.15, clew: 0.8, k: 1, dark: false, jaw: false, crown: true, mistVeil: false, jet: 0.85 },
  bloodmoon_abyss: { pal: 'blood', curtain: 1, veil: 1, clew: 1, k: 1.1, dark: true, jaw: false, crown: false, mistVeil: false, jet: 1 },
};

/**
 * Bänder eines Segels aus Segelstand (`reef` = sichtbarer Anteil der Tuchhöhe), Fahrt (m/s) und Effekt: gerefft (unter `reefRibbon`)
 * keine Bänder (nur Glimmen und Rauch an der Rah); gesetzt ein Vorhang von 1,5 … 3,5 m, bei Fahrt ein Schleier von 5 … 10 m nach achtern.
 */
export function sailRibbonPlan(reef: number, speed: number, look: Pick<AaaLook, 'curtain' | 'veil'>, out: { on: boolean; h: number; veil: number }) {
  const r = Number.isFinite(reef) ? Math.max(0, Math.min(1, reef)) : 0, sp = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  out.on = r >= AAA_FX.reefRibbon && look.curtain > 0;
  if (!out.on) { out.h = 0; out.veil = 0; return out; }
  const k = (r - AAA_FX.reefRibbon) / (1 - AAA_FX.reefRibbon);
  out.h = (AAA_FX.curtainH[0] + (AAA_FX.curtainH[1] - AAA_FX.curtainH[0]) * k) * Math.min(1, look.curtain);
  const vk = Math.max(0, Math.min(1, (sp - AAA_FX.veilMin) / (AAA_FX.veilFull - AAA_FX.veilMin)));
  out.veil = vk > 0 ? (AAA_FX.veil[0] + (AAA_FX.veil[1] - AAA_FX.veil[0]) * vk) * look.veil * (0.6 + 0.4 * k) : 0;
  return out;
}

/** Länge eines Kanonen-Kegels (m) aus dem Puls 0 … 1 */
export function jetLen(pulse: number): number {
  const p = Number.isFinite(pulse) ? Math.max(0, Math.min(1, pulse)) : 0;
  return AAA_FX.jetLen[0] + (AAA_FX.jetLen[1] - AAA_FX.jetLen[0]) * p;
}

/** Seite einer Mündung aus ihrer Lage im Schiff: −1/+1 Bordwand, 0 Bug */
export function muzzleSide(x: number): number { return Math.abs(x) < 0.6 ? 0 : Math.sign(x); }

/** Rohr-zu-Rohr-Paare für die Sturmblitze: Nachbarn derselben Bordseite (Liste je Seite nach z sortiert, wie `gmFitout` sie liefert) */
export function cannonPairs(sides: readonly number[], out: number[]): number[] {
  out.length = 0;
  for (let i = 0; i + 1 < sides.length; i++) if (sides[i] !== 0 && sides[i] === sides[i + 1]) out.push(i, i + 1);
  return out;
}

/** Aussehen je Effekt: Flammenhöhe (Anteil), Umfärbung, Funken/Rauch/Lichthof-Anteile, Plasma statt Flamme */
interface FxLook {
  flame: number; recolor: number; emberK: number; smokeK: number; haloK: number; plasma: boolean; sounds: ShipFxSoundId[]; fire: number;
  /** 4.9.8c-9: Flammenvorhang an den Segeln (Höhe, 0 = keiner), schwarzer Rauch und Aschen-/Funkenschweif der Vorhänge (Anteile), Rauch des
   *  Trophäenbeckens */
  curtain: number; trailSmoke: number; ash: number; trophySmoke: number;
}
export const FX_LOOK: Readonly<Record<ShipEffectId, FxLook>> = {
  hellfire: { flame: 1.55, recolor: 0.12, emberK: 1.4, smokeK: 0.35, haloK: 1.25, plasma: false, sounds: [], fire: 1, curtain: 1, trailSmoke: 1, ash: 1, trophySmoke: 0.9 },
  ghostfire: { flame: 1.5, recolor: 0.88, emberK: 0.5, smokeK: 0, haloK: 1.6, plasma: false, sounds: ['fx.ghost'], fire: 0, curtain: 0.95, trailSmoke: 0, ash: 0.35, trophySmoke: 0 },
  storm_lightning: { flame: 0, recolor: 0, emberK: 0, smokeK: 0, haloK: 1.8, plasma: true, sounds: ['fx.arc', 'fx.zap'], fire: 0, curtain: 0, trailSmoke: 0, ash: 0, trophySmoke: 0 },
  royal_embers: { flame: 0.7, recolor: 0.35, emberK: 2.2, smokeK: 0, haloK: 1.1, plasma: false, sounds: ['fx.sparkle'], fire: 0.45, curtain: 0.62, trailSmoke: 0, ash: 0, trophySmoke: 0.2 },
  bloodmoon_abyss: { flame: 1.45, recolor: 0.62, emberK: 0.8, smokeK: 1.8, haloK: 1.35, plasma: false, sounds: ['fx.abyss'], fire: 0.6, curtain: 1, trailSmoke: 1.9, ash: 0.6, trophySmoke: 1.8 },
};

/**
 * 4.9.8c-9: Zungen je Segel für den Flammenvorhang aus Segelzahl, Abstand und Stufe – so, dass `sails · layers · (foot + 2 · side)` das Budget
 * nie übersteigt (nah zwei Schichten: Außenflamme in der Effektfarbe, heller Kern darin).
 */
export function curtainPlan(sails: number, dist: number, lite: boolean, out: { foot: number; side: number; layers: number }) {
  const C = SHIP_FX.curtain;
  out.foot = 0; out.side = 0; out.layers = 0;
  if (sails <= 0 || !(dist < 1e8)) return out;
  const budget = lite ? C.lite : dist > C.far ? C.farBudget : C.budget;
  out.layers = lite || dist > C.far ? 1 : 2;
  const per = Math.floor(budget / (sails * out.layers));
  out.foot = Math.max(1, Math.min(C.foot, Math.floor(per * 0.6)));
  out.side = Math.max(0, Math.min(C.side, Math.floor((per - out.foot) / 2)));
  while (sails * out.layers * (out.foot + 2 * out.side) > budget && (out.side > 0 || out.foot > 1)) { if (out.side > 0) out.side--; else out.foot--; }
  if (sails * out.layers * (out.foot + 2 * out.side) > budget) { out.layers = 1; }
  return out;
}

/** 4.9.8c-9: Puls einer Glutader an der Reling 0.25 … 1 (läuft mit 4/s nach vorn, `s` = Lage entlang der Reling in Gliedern) */
export function veinPulse(t: number, s: number): number {
  const p = Math.max(0, Math.sin(t * 4 - s * 1.3));
  return 0.25 + 0.75 * p * p;
}

// ------------------------------------------------------------------------------------------------ reine Regeln

/** Zusatzwind einer Quelle an Bord: der Fahrtwind = −Fahrt (Weltachsen, m/s); Kurs `h` wie `Ship.heading` (vorwärts = (sin h, cos h)) */
export function apparentDrift(heading: number, speed: number, out: { x: number; z: number }) {
  const s = Number.isFinite(speed) ? Math.max(0, speed) : 0;
  out.x = -Math.sin(heading) * s;
  out.z = -Math.cos(heading) * s;
  return out;
}

/** Stärke 0 … 1 eines Effekts beim Untergang: echtes Feuer verlischt in `douseS` s, Geisterfeuer und Blitze glühen weiter */
export function fxLevel(sinkT: number, douse: boolean): number {
  if (!douse || !(sinkT > 0)) return 1;
  return Math.max(0, 1 - sinkT / SHIP_FX.douseS);
}

/**
 * Bogen-Verbindungen als Indexpaare. Anker-Reihenfolge: Mast-Topps von achtern nach vorn (`masts` Stück), Bugspriet-Spitze, dann – falls
 * vorhanden – Figur und Trophäenhalter. Kette Mast → Mast → Bugspriet → Figur, der Trophäenhalter springt zum nächsten Mast (`trophyMast`).
 */
export function arcLinks(masts: number, sprit: boolean, fig: boolean, trophy: boolean, trophyMast: number, out: number[]): number[] {
  out.length = 0;
  const chain = masts + (sprit ? 1 : 0) + (fig && sprit ? 1 : 0);
  for (let i = 0; i + 1 < chain; i++) out.push(i, i + 1);
  if (trophy && masts > 0) {
    const t = masts + (sprit ? 1 : 0) + (fig ? 1 : 0);
    out.push(t, Math.max(0, Math.min(masts - 1, trophyMast)));
  }
  return out;
}

/** fester Zufall 0 … 1 aus zwei Zahlen (kein `Math.random`: Prüfungen sind wiederholbar) */
export function hash01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Zickzack-Pfad eines Bogens von A nach B in `segs` Gliedern (schreibt `segs + 1` Punkte nach `out`): quer zur Linie ausgelenkt, an den
 * Enden fest (Hüllkurve sin πt), dazu ein leichter Durchhang nach unten. `seed` wechselt alle `arcJitterS` s.
 */
export function arcPath(ax: number, ay: number, az: number, bx: number, by: number, bz: number, seed: number, segs: number, out: Float32Array): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 1;
  // zwei Querachsen: waagrecht quer (u) und „oben“ senkrecht dazu (w)
  let ux = -dz, uz = dx;
  const ul = Math.hypot(ux, uz);
  if (ul < 1e-6) { ux = 1; uz = 0; } else { ux /= ul; uz /= ul; }
  const wx = (dy * uz) / len, wy = (dz * ux - dx * uz) / len, wz = (-dy * ux) / len;
  const amp = Math.min(1.6, len * 0.075);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, env = Math.sin(Math.PI * t);
    const a = (hash01(seed, i * 2) - 0.5) * 2 * amp * env, b = (hash01(seed, i * 2 + 1) - 0.5) * 2 * amp * env;
    const sag = -0.06 * len * env;
    out[i * 3] = ax + dx * t + ux * a + wx * b;
    out[i * 3 + 1] = ay + dy * t + wy * b + sag;
    out[i * 3 + 2] = az + dz * t + uz * a + wz * b;
  }
  return segs + 1;
}

/** Brennzeit bzw. Pause eines Bogens (s) aus einem Zufallswert; `storm` 0 … 1 verkürzt die Pausen bis auf die Orkan-Werte */
export function arcSpan(on: boolean, r: number, storm: number): number {
  if (on) return SHIP_FX.arcOn[0] + (SHIP_FX.arcOn[1] - SHIP_FX.arcOn[0]) * r;
  const s = Math.max(0, Math.min(1, storm));
  const lo = SHIP_FX.arcOffCalm[0] + (SHIP_FX.arcOffStorm[0] - SHIP_FX.arcOffCalm[0]) * s;
  const hi = SHIP_FX.arcOffCalm[1] + (SHIP_FX.arcOffStorm[1] - SHIP_FX.arcOffCalm[1]) * s;
  return lo + (hi - lo) * r;
}

// ------------------------------------------------------------------------------------------------ Anschluss an die Welt

/** Teilchen der Welt (setzt `SeaWorld`): Funken, Nebel, Rauch, Dampf – alles vorhandene Systeme */
export interface ShipFxHost {
  /** Funken (additiv); `g` = Schwerkraft (m/s², Standard −1,1 = steigen; positiv fallen, etwa Goldregen) */
  spark(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, col: Color, n: number, g?: number): void;
  puff(kind: 'mist' | 'smoke' | 'steam', x: number, y: number, z: number, vx: number, vz: number, n: number, col: Color): void;
  /** Lichtbogen als Blitz-Glieder aus dem Pool der Kampf-Effekte (`n` Punkte in `pts`, Breite m, Lebensdauer s); `full` mit dunklem Mantel
   *  und weißer Ader, sonst nur der Kern */
  arc(pts: Float32Array, n: number, width: number, life: number, col: Color, full: boolean): void;
  /** wahrer Wind (m/s, Weltachsen) */
  readonly windX: number;
  readonly windZ: number;
  /** 4.9.8c-11: Nacht 0 … 1 (Leuchtstärke der Flipbooks bei Tag höher) */
  readonly night: number;
}
let host: ShipFxHost | null = null;
export function setShipFxHost(h: ShipFxHost | null) { host = h; }

/** Was der Rig je Bild vom Schiff braucht */
export interface ShipFxState {
  heading: number; speed: number; sinkT: number; storm: number; dt: number; visible: boolean;
  /** 4.9.8c-8: gesetztes Tuch 0 (gerafft) … 1 (voll gesetzt) */
  sail: number;
  /** Kamera (Ship.viewX/viewZ) */
  camX: number; camZ: number;
  /** 4.9.8c-12: Rumpflänge (m) – Kielwasser hinter dem Heck */
  len?: number;
}

const _v = new Vector3();
const _w = new Vector3();
const _col = new Color();
const _plan = { foot: 0, side: 0, layers: 0 };
const _mini = new Float32Array(9 * 3);
const _rp = { on: false, h: 0, veil: 0 };
const _pairs: number[] = [];

/** Bogen zwischen zwei Ankern */
interface ArcLink { a: number; b: number; on: boolean; t: number; n: number; seed: number; jit: number; pts: Float32Array; np: number }

/**
 * Effekt-Rig eines Schiffs: meldet Emitter an, führt Fahrtwind, Untergang und Klang nach und schreibt die Lichtbögen. Lebt mit dem
 * Modell (neu bei jedem Umbau), `disarm` bei Werft-Vorschau und Abbau, `arm` danach wieder.
 */
export class ShipFxRig implements GlowWriter {
  readonly def: ShipEffectDef;
  private readonly look: FxLook;
  private readonly emitters: GlowEmitter[] = [];
  private readonly base: { e: GlowEmitter; size: number }[] = [];
  /** 4.9.8c-8: Lichthöfe am Unterliek (Stärke folgt dem Segelstand) und Elmsfeuer an den Topps (Flackern) */
  private readonly footE: GlowEmitter[] = [];
  private readonly elmoE: GlowEmitter[] = [];
  /** 4.9.8c-11: Mündungs-Emitter (Zungen aus, sobald die Flipbooks bereit sind: dann bleibt nur die Glut) */
  private readonly muzzleE: { e: GlowEmitter; flameK: number; haloK: number }[] = [];
  private readonly flip: FlipLook;
  private readonly fo = flipbookOpts();
  /** 4.9.8c-12: Bänder und Blitze */
  private readonly aaa: AaaLook;
  private readonly rs: RibbonSpec = ribbonSpec();
  private aaaT = 0;
  private cArcT = 0;
  private ffAcc = 0;
  private wakeAcc = 0;
  private bowFireAcc = 0;
  private readonly sides: number[] = [];
  private readonly flipAcc = new Float32Array(8);
  /** 4.9.8c-13: Rumpf-Akzente und Mündungs-Funken */
  private readonly vein = new Float32Array(16 * 3);
  private veinT = 0.3;
  private hullArcT = 0.6;
  private hullMistAcc = 0;
  private sparkAcc = 0;
  private flipOn = false;
  private seenMuzzles = -1;
  private seenFeet = -1;
  private sailK = 0;
  private bowAcc = 0;
  private flick = 0;
  private readonly drift = { x: 0, z: 0 };
  private armed = false;
  private seenCarriers = -1;
  private seenEyes = -1;
  private seenTips = -1;
  private level = 1;
  private doused = false;
  private readonly fxCol: Color;
  private readonly coreCol: Color;
  private readonly eyeCol: Color;
  private readonly tintCol: Color;
  /** Schiffslichter und ihre Ursprungsfarbe (Rücksetzen beim Ablegen) */
  private readonly lightOrig: [LightAnchor, Color][] = [];
  // Lichtbögen
  private readonly anchors: Object3D[] = [];
  private readonly ap: Float32Array = new Float32Array(3 * 64);
  // 4.9.8c-9: Weltlage der Kanten-, Relings- und Topp-Anker dieses Bilds, Feuerbälle, Kondensator-Takt, Zähler
  private ep = new Float32Array(0);
  private rp = new Float32Array(0);
  private readonly tp = new Float32Array(3 * 8);
  private readonly balls = new Float32Array(SHIP_FX.ballMax * 8);
  private ballN = 0;
  private wDt = 0;
  private wT = 0;
  private condT = 0;
  private microT = 0;
  private heading = 0;
  private rainAcc = 0;
  private ashAcc = 0;
  private trailAcc = 0;
  private readonly white = new Color(3, 3.2, 3.6);
  private trophyObj: Object3D | null = null;
  private readonly counts = { flames: 0, halos: 0, balls: 0, edges: 0, rails: 0, fired: 0 };
  private readonly links: ArcLink[] = [];
  private readonly linkIdx: number[] = [];
  private arcClock = 0;
  private arcDist = 1e9;
  private strike = 0;
  private storm = 0;
  private rnd = 1;
  // Teilchen
  private emberAcc = 0;
  private puffAcc = 0;
  // Klang
  private loop: BankVoice | null = null;
  private loop2: BankVoice | null = null;
  private readonly pos = { x: 0, y: 0, z: 0 };
  private readonly opts = { vol: 0, organic: false, pos: this.pos, prio: 1 };
  private readonly zapPos = { x: 0, y: 0, z: 0 };
  private readonly oneOpts = { vol: 1, at: this.zapPos, profile: 'foot' as const, range: 1, prio: 1, cooldownMs: 90 };

  constructor(readonly owner: object, readonly cos: ShipCosmetic, readonly lights: readonly LightAnchor[], id: ShipEffectId) {
    this.def = SHIP_EFFECTS[id];
    this.look = FX_LOOK[id];
    this.flip = FLIP_LOOK[id];
    this.aaa = AAA_LOOK[id];
    this.fxCol = new Color(...this.def.color);
    this.coreCol = new Color(...this.def.core);
    this.eyeCol = new Color(...this.def.eye);
    const m = Math.max(this.def.color[0], this.def.color[1], this.def.color[2]) || 1;
    this.tintCol = new Color(this.def.color[0] / m, this.def.color[1] / m, this.def.color[2] / m);
    this.rnd = (hash01(id.length, Math.floor(Math.random() * 1e6)) * 1e6) | 0;
    registerShipFxSounds(this.look.sounds);
  }

  /** Emitter anmelden (Träger und Augen, soweit geladen), Lichter färben */
  arm() {
    if (this.armed) return;
    this.armed = true;
    flipbooks().ensure();
    this.register();
    glowHub.addWriter(this);
    for (const l of this.lights) { this.lightOrig.push([l, l.color.clone()]); l.color.lerp(this.tintCol, this.def.tint); }
  }

  /** abmelden (Werft-Vorschau, Umbau, Abbau): Emitter, Bögen, Klang, Lichtfarbe zurück */
  disarm() {
    if (!this.armed) return;
    this.armed = false;
    for (const e of this.emitters) glowHub.remove(e);
    this.emitters.length = 0;
    this.base.length = 0;
    glowHub.removeWriter(this);
    for (const [l, c] of this.lightOrig) l.color.copy(c);
    this.lightOrig.length = 0;
    this.stopSound();
    this.seenCarriers = this.seenEyes = this.seenTips = this.seenMuzzles = this.seenFeet = -1;
    this.footE.length = 0;
    this.elmoE.length = 0;
  }

  /** Lampen und Fenster des Schiffs (vom Schiff neu angemeldet) zur Effektfarbe ziehen */
  tintLamps() {
    if (!this.armed) return;
    for (const e of glowHub.list) if (e.owner === this.owner && (e.kind === 'lamp' || e.kind === 'window')) e.color.lerp(_col.copy(this.tintCol).multiplyScalar(3), this.def.tint * 0.6);
  }

  private add(e: GlowEmitter, size: number) { glowHub.add(e); this.emitters.push(e); this.base.push({ e, size }); return e; }

  private register() {
    for (const e of this.emitters) glowHub.remove(e);
    this.emitters.length = 0;
    this.base.length = 0;
    this.muzzleE.length = 0;
    const L = this.look;
    for (const c of this.cos.carriers) {
      const s = c.obj.scale.x || 1;
      if (c.kind === 'trophy') {
        // 4.9.8c-9: das Trophäenbecken ist nie tot – Blitze: Kondensator (heller Kern, die Bögen schreibt `write`), sonst Feueraltar bzw.
        // Geisterkessel mit meterhoher Flamme, Funken und Rauch (vorher ein glimmender Kern ohne Zungen)
        if (L.plasma) {
          const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: c.flame, size: 0.36 * s, color: this.coreCol.clone(), owner: this, day: 1, pool: 2.6 * s }), 0.36 * s);
          e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 1.6; e.oy = 0.2 * s;
          continue;
        }
        const ts = SHIP_FX.trophySize * s;
        const e = this.add(makeEmitter('fire', 0, 0, 0, { obj: c.flame, size: ts, color: this.fxCol.clone(), owner: this, day: 1, pool: 3.4 * s, glint: true }), ts);
        e.drift = this.drift; e.recolor = L.recolor; e.flameK = Math.max(1.25, L.flame); e.emberK = Math.max(1.2, L.emberK); e.smokeK = L.trophySmoke; e.haloK = L.haloK * 1.15;
        continue;
      }
      const sz = (c.kind === 'stern' ? 1.05 : 0.9) * s;
      if (L.plasma) {
        const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: c.flame, size: 0.32 * s, color: this.fxCol.clone(), owner: this, day: 1 }), 0.32 * s);
        e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK;
        continue;
      }
      // Flammenhöhe über `flameK` (Zungen wachsen, ihr seitlicher Versatz bleibt beim Becken), nicht über die Größe des Emitters
      const e = this.add(makeEmitter('fire', 0, 0, 0, { obj: c.flame, size: sz, color: this.fxCol.clone(), owner: this, day: 1, pool: 3.2 * s, glint: true }), sz);
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.flame; e.emberK = L.emberK; e.smokeK = L.smokeK; e.haloK = L.haloK;
    }
    for (const eye of this.cos.eyes) {
      const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: eye, size: 0.2, color: this.eyeCol.clone(), owner: this, day: 1 }), 0.2);
      e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = 2.6; e.oy = -0.1;
    }
    // 4.9.8c-8: Mündungen der offenen Pforten (kleine Zungen bzw. Plasma), Unterliek der Segel, Elmsfeuer an Topps und Klüverbaum
    for (const m of this.cos.muzzles) {
      // 4.9.8c-9: kräftigere Zungen und glühende Mündung (vorher 0,3 m, Zungen 0,55)
      const e = this.add(makeEmitter('torch', 0, 0, 0, { obj: m, size: 0.36, color: this.fxCol.clone(), owner: this, day: 1, pool: 0 }), 0.36);
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.plasma ? 0 : 0.85 * L.flame; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * (L.plasma ? 1.3 : 1.05);
      this.muzzleE.push({ e, flameK: e.flameK, haloK: e.haloK });
    }
    this.footE.length = 0;
    for (const f of this.cos.feet) {
      const e = makeEmitter('torch', 0, 0, 0, { obj: f, size: SHIP_FX.footSize, color: this.fxCol.clone(), owner: this, day: 1, pool: 0 });
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.plasma ? 0 : 0.3 * L.flame; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 0.35;
      glowHub.add(e); this.emitters.push(e); this.footE.push(e);
    }
    this.elmoE.length = 0;
    for (const t of this.cos.tips) {
      const e = makeEmitter('torch', 0, 0, 0, { obj: t, size: SHIP_FX.elmoSize, color: this.coreCol.clone(), owner: this, day: 1, pool: 0 });
      e.flameK = 0; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 1.1;
      glowHub.add(e); this.emitters.push(e); this.elmoE.push(e);
    }
    this.seenCarriers = this.cos.carriers.length;
    this.seenEyes = this.cos.eyes.length;
    this.seenMuzzles = this.cos.muzzles.length;
    this.sides.length = 0;
    for (const m of this.cos.muzzles) this.sides.push(muzzleSide(m.position.x));
    this.seenFeet = this.cos.feet.length;
    this.trophyObj = this.cos.carriers.find((c) => c.kind === 'trophy')?.flame ?? null;
    if (this.ep.length !== this.cos.edges.length * 3) this.ep = new Float32Array(this.cos.edges.length * 3);
    if (this.rp.length !== this.cos.rails.length * 3) this.rp = new Float32Array(this.cos.rails.length * 3);
    this.buildArcs();
  }

  /** 4.9.8c-8: Tuch-Leuchten in der Effektfarbe (Emissive-Zusatz für `Ship.render`); Stärke 0, wenn aus */
  sailTint(out: Color): number {
    if (!this.armed || this.level <= 0.01) return 0;
    out.copy(this.fxCol);
    const m = Math.max(out.r, out.g, out.b) || 1;
    out.multiplyScalar(1 / m);
    const [lo, hi] = SHIP_FX.sailGlow;
    return (lo + (hi - lo) * this.sailK) * this.level * (0.85 + 0.15 * Math.sin(this.flick * 2.3));
  }

  /**
   * 4.9.8c-12: Glühen der Segel-Unterkante von unten (Uniform `uHem` des Segel-Shaders, `Ship.render`): Effektfarbe, Stärke folgt Segelstand
   * und Flackern; 0, wenn aus
   */
  hemTint(out: Color): number {
    if (!this.armed || this.level <= 0.01) return 0;
    out.copy(this.fxCol);
    const m = Math.max(out.r, out.g, out.b) || 1;
    out.multiplyScalar(1 / m);
    const fl = 0.82 + 0.18 * Math.sin(this.flick * 3.1) * Math.sin(this.flick * 7.7 + 1.3);
    return AAA_FX.hem * (0.3 + 0.7 * this.sailK) * this.level * fl * (this.look.plasma ? 0.75 : 1);
  }

  /** Bogen-Anker und Verbindungen neu (Mast-Topps nach z sortiert, Bugspriet, Figur, Trophäenhalter) */
  private buildArcs() {
    this.anchors.length = 0;
    this.links.length = 0;
    this.seenTips = this.cos.tips.length;
    if (this.def.kind !== 'arc' || !this.cos.tips.length) return;
    const tips = this.cos.tips;
    const masts = tips.slice(0, tips.length - 1).sort((a, b) => a.position.z - b.position.z);
    const sprit = tips[tips.length - 1];
    this.anchors.push(...masts, sprit);
    const figA = this.cos.maw ?? this.cos.eyes[0] ?? null;
    if (figA) this.anchors.push(figA);
    const trophy = this.cos.carriers.find((c) => c.kind === 'trophy')?.flame ?? null;
    let tm = 0;
    if (trophy) {
      let bd = 1e9;
      masts.forEach((m, i) => { const d = Math.abs(m.position.z - trophy.position.z); if (d < bd) { bd = d; tm = i; } });
      this.anchors.push(trophy);
    }
    arcLinks(masts.length, true, !!figA, !!trophy, tm, this.linkIdx);
    this.sailLinks(masts);
    for (let i = 0; i < this.linkIdx.length; i += 2) {
      this.links.push({ a: this.linkIdx[i], b: this.linkIdx[i + 1], on: false, t: hash01(this.rnd, i) * 1.5, n: 0, seed: this.rnd + i * 97, jit: 0, pts: new Float32Array((SHIP_FX.arcSegs + 1) * 3), np: 0 });
    }
  }

  /**
   * 4.9.8c-9: Zusatz-Bögen über Rahen und Segeln (höchstens `SHIP_FX.sailArcs`): Topp → Unterliek des untersten Segels seines Masts, Diagonale
   * über die größten Segel (Unterliek-Ecke → gegenüberliegendes Seitenliek), unterste Segel benachbarter Masten untereinander
   */
  private sailLinks(masts: Object3D[]) {
    const E = this.cos.edges, F = this.cos.feet, ns = Math.floor(E.length / 4), nf = SHIP_FX.footAt.length;
    if (!ns || !masts.length) return;
    const at = (o: Object3D) => { const i = this.anchors.indexOf(o); if (i >= 0) return i; if (this.anchors.length >= 64) return -1; this.anchors.push(o); return this.anchors.length - 1; };
    const sails: { i: number; m: number; y: number; w: number; mid: Object3D }[] = [];
    const q = new Vector3();
    for (let i = 0; i < ns; i++) {
      const mid = F[i * nf + 1] ?? E[i * 4];
      mid.getWorldPosition(_v);
      E[i * 4].getWorldPosition(_w);
      const w = _w.distanceTo(E[i * 4 + 1].getWorldPosition(q));
      let m = 0, bd = 1e9;
      masts.forEach((t, k) => { t.getWorldPosition(_w); const d = Math.hypot(_w.x - _v.x, _w.z - _v.z); if (d < bd) { bd = d; m = k; } });
      sails.push({ i, m, y: _v.y, w, mid });
    }
    const add = (a: number, b: number) => { if (a < 0 || b < 0 || a === b || this.linkIdx.length / 2 >= 64) return; this.linkIdx.push(a, b); };
    let budget = SHIP_FX.sailArcs;
    const lowest: (typeof sails[number] | null)[] = masts.map(() => null);
    for (const s of sails) { const l = lowest[s.m]; if (!l || s.y < l.y) lowest[s.m] = s; }
    masts.forEach((t, k) => { const l = lowest[k]; if (l && budget > 0) { add(at(t), at(l.mid)); budget--; } });
    for (let k = 0; k + 1 < masts.length && budget > 0; k++) { const a = lowest[k], b = lowest[k + 1]; if (a && b) { add(at(a.mid), at(b.mid)); budget--; } }
    const big = sails.slice().sort((a, b) => b.w - a.w);
    for (let j = 0; j < big.length && budget > 0; j++) { const s = big[j], fl = j % 2 === 0; add(at(E[s.i * 4 + (fl ? 0 : 1)]), at(E[s.i * 4 + (fl ? 3 : 2)])); budget--; }
  }

  /** je Bild aus `Ship.render` */
  update(st: ShipFxState) {
    if (!this.armed) return;
    if (this.cos.carriers.length !== this.seenCarriers || this.cos.eyes.length !== this.seenEyes || this.cos.tips.length !== this.seenTips
      || this.cos.muzzles.length !== this.seenMuzzles || this.cos.feet.length !== this.seenFeet) this.register();
    const D = this.def;
    apparentDrift(st.heading, st.sinkT > 0 ? 0 : st.speed, this.drift);
    const lvl = fxLevel(st.sinkT, D.douse);
    if (D.douse && st.sinkT > 0 && !this.doused) { this.doused = true; this.douse(st); }
    this.level = lvl;
    this.storm = st.storm;
    this.heading = st.heading;
    for (const b of this.base) b.e.on = lvl * (st.visible ? 1 : 0);
    // 4.9.8c-8: Unterliek folgt dem Segelstand (gerafft leises Glimmen, gesetzt voll), Elmsfeuer flackert
    this.sailK = Math.max(0, Math.min(1, Number.isFinite(st.sail) ? st.sail : 0));
    this.flick += st.dt;
    // 4.9.8c-11: sind die Flipbooks bereit, ersetzen sie die Lichterkette am Unterliek (Lichthöfe aus) und die Zungen der Mündungen
    // (die Glut der Mündung bleibt); bis dahin und ohne Atlas bleibt alles wie vorher
    const flip = flipbooks().ready;
    if (flip !== this.flipOn) { this.flipOn = flip; for (const m of this.muzzleE) m.e.flameK = flip ? 0 : m.flameK; }
    const fk = (SHIP_FX.footFurled + (1 - SHIP_FX.footFurled) * this.sailK) * lvl * (st.visible ? 1 : 0) * (flip ? 0 : 1);
    for (const e of this.footE) e.on = fk;
    for (let i = 0; i < this.elmoE.length; i++) this.elmoE[i].on = lvl * (st.visible ? 1 : 0) * (0.65 + 0.35 * Math.sin(this.flick * (7 + i * 1.7) + i * 2.1) * Math.sin(this.flick * 3.1 + i));
    // Lichtbögen: Abstand zur Kamera für den Zeichner
    const g = this.cos.carriers[0]?.flame ?? this.cos.tips[0] ?? null;
    const cx = st.camX, cz = st.camZ;
    if (g && Number.isFinite(cx)) { g.getWorldPosition(_v); this.arcDist = Math.hypot(_v.x - cx, _v.z - cz); this.pos.x = _v.x; this.pos.y = _v.y; this.pos.z = _v.z; } else this.arcDist = 1e9;
    if (!st.visible) { this.arcDist = 1e9; this.stopSound(); return; }
    this.arcClock += st.dt;
    this.wDt += st.dt;
    this.particles(st, lvl);
    if (this.flipOn && this.arcDist < SHIP_FX.particleNear && lvl > 0.01) this.flipTick(st, lvl);
    if (this.arcDist < AAA_FX.near && lvl > 0.01) this.aaaTick(st, lvl);
    else for (const m of this.muzzleE) m.e.haloK = m.haloK;
    this.sound(st, lvl);
  }

  private r01(): number { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x7fffffff; }

  /** Optionen eines Flipbook-Ausstoßes setzen (ein wiederverwendetes Objekt) */
  private fopt(blend: 'add' | 'dark', grow: number, lift: number, drag: number, spin: number, frame: number, pal: number, glow: number, alpha: number) {
    const o = this.fo;
    o.blend = blend; o.grow = grow; o.lift = lift; o.drag = drag; o.spin = spin; o.frame = frame; o.pal = pal; o.glow = glow; o.alpha = alpha;
    return o;
  }

  /**
   * 4.9.8c-11/12: Flipbook-Effekte je Bild – dichte Feuer-Wirbel an Schothörnern und Unterliek (gerefft am gerollten Tuch an der Rah: die
   * Anker hängen am Segel und ziehen mit), wogender Rauch mit Licht und Schatten (Blutmond: Abgrund-Tendrils), Kometenschweif hinter den
   * Segeln bei Fahrt, Flammen bzw. Blitze an den Mündungen mit Rauch nach achtern. Farbe aus der HDR-Rampe der Palette. Weltlage, Raten nach
   * Abstand gedrosselt.
   */
  private flipTick(st: ShipFxState, lvl: number) {
    const h = host, fb = flipbooks();
    if (!h) return;
    const F = this.flip, A = this.flipAcc, dt = st.dt;
    const night = Math.min(1, h.night), k = lvl * flipLod(this.arcDist), ck = k * (1 + 0.6 * (1 - night));
    const wx = h.windX, wz = h.windZ, fx = Math.sin(st.heading), fz = Math.cos(st.heading), sp = Math.max(0, st.speed);
    const E = this.cos.edges, ns = Math.floor(E.length / 4);
    const sk = FLIP_FX.furled + (1 - FLIP_FX.furled) * this.sailK;
    const pal = VFX_PAL[F.pal], spal = VFX_PAL[F.smokePal], tpal = VFX_PAL[F.tailPal];
    // Rauch: im Licht der Flammen nie ganz schwarz, bei Tag hell
    const sl = 0.42 + 0.58 * (1 - night);
    if (ns) {
      const sailW = (s: number) => { const p = E[s * 4].parent; return (p?.userData.sw as number | undefined) ?? 6; };
      // Feuer-Wirbel an den Schothörnern (Ecken des Unterlieks)
      A[0] += dt * FLIP_FX.clew * ns * k * sk;
      while (A[0] >= 1) {
        A[0] -= 1;
        const s = Math.min(ns - 1, (this.r01() * ns) | 0), c = this.r01() < 0.5 ? 0 : 1;
        E[s * 4 + c].getWorldPosition(_v);
        // 4.9.8c-13: schmale, lang gezogene Zunge (Streckung entlang der steigenden Bahn) statt einer runden Scheibe
        const sz = Math.max(0.5, Math.min(FLIP_FX.clewMax, sailW(s) * 0.09)) * F.flameK * (0.8 + 0.4 * this.r01());
        fb.spawn(F.flame, _v.x + (this.r01() - 0.5) * 0.2, _v.y - 0.1 + sz * 0.3, _v.z + (this.r01() - 0.5) * 0.2, wx * 0.3, 1.5 + this.r01() * 0.9, wz * 0.3,
          sz, ck, ck, ck, 0.5 + this.r01() * 0.3, FLIP_FX.stretch, this.fopt('add', 1.05, 1.6, 0.5, 0, -1, pal, 1.25, 0.85));
      }
      // Feuer entlang des Unterlieks (Saum)
      A[1] += dt * FLIP_FX.hem * ns * k * sk;
      while (A[1] >= 1) {
        A[1] -= 1;
        const s = Math.min(ns - 1, (this.r01() * ns) | 0), u = 0.08 + 0.84 * this.r01();
        E[s * 4].getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w); _v.lerp(_w, u);
        const sz = Math.max(0.4, Math.min(FLIP_FX.hemMax, sailW(s) * 0.07)) * F.flameK * (0.75 + 0.5 * this.r01());
        fb.spawn(F.flame, _v.x, _v.y + sz * 0.3, _v.z, wx * 0.3, 1.2 + this.r01() * 0.7, wz * 0.3, sz, ck, ck, ck, 0.45 + this.r01() * 0.25, FLIP_FX.stretch * 0.85,
          this.fopt('add', 1.05, 1.4, 0.5, 0, -1, pal, 1.15, 0.8));
      }
      // Rauch über dem Saum (Licht und Schatten; Blutmond: gestreckte Abgrund-Tendrils)
      if (F.smoke > 0) {
        A[2] += dt * FLIP_FX.smoke * F.smoke * ns * k * sk;
        while (A[2] >= 1) {
          A[2] -= 1;
          const s = Math.min(ns - 1, (this.r01() * ns) | 0), u = this.r01();
          E[s * 4].getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w); _v.lerp(_w, u);
          // 4.9.8c-13: Rauch-/Nebelschleier mit 0,18 … 0,35 Deckkraft, gestreckt (kein Ballen vor dem Tuch)
          const sz = Math.max(1.2, Math.min(3.4, sailW(s) * 0.17)), tendril = F.smokePal === 'abyss';
          const sa = FLIP_FX.smokeAlpha[0] + (FLIP_FX.smokeAlpha[1] - FLIP_FX.smokeAlpha[0]) * this.r01();
          fb.spawn('smoke_plume', _v.x, _v.y + 0.9, _v.z, wx * 0.5, tendril ? 1.6 : 1.1, wz * 0.5, sz, sl, sl, sl, 2.4 + this.r01() * 0.9, tendril ? 1.1 : 0.7,
            this.fopt('dark', 2.2, 0.5, 0.45, (this.r01() - 0.5) * 0.6, -1, spal, 0, sa * Math.min(1, k)));
        }
      }
      // Kometenschweif: hinter Seitenlieken und Schothörnern, gestreckt entlang der Bahn
      const tk = Math.max(0, Math.min(1, (sp - FLIP_FX.tailMin) / (FLIP_FX.tailFull - FLIP_FX.tailMin)));
      if (tk > 0) {
        A[3] += dt * FLIP_FX.tail * ns * k * tk * sk;
        while (A[3] >= 1) {
          A[3] -= 1;
          // 4.9.8c-13: nur an den Schothörnern (untere Ecken), schmal und lang gezogen – keine treibenden Flecken um die ganze Segelfläche
          const s = Math.min(ns - 1, (this.r01() * ns) | 0), c = (this.r01() * 2) | 0;
          E[s * 4 + c].getWorldPosition(_v);
          const sz = Math.max(0.4, Math.min(FLIP_FX.tailMax, sailW(s) * 0.06)) * (0.8 + 0.4 * this.r01());
          const back = sp * (0.25 + 0.15 * this.r01()), dark = F.tailDark;
          if (dark) {
            fb.spawn(F.tail, _v.x, _v.y, _v.z, -fx * back + wx * 0.3, 0.15, -fz * back + wz * 0.3, sz, sl, sl, sl, 1.2 + this.r01() * 0.5, 0.6,
              this.fopt('dark', 2.2, 0.3, 0.8, 0, -1, tpal, 0, FLIP_FX.smokeAlpha[1] * Math.min(1, k)));
            // Blutmond: karmesinrote Schleier im Rauch (schmal, gestreckt)
            if (this.r01() < 0.4) fb.spawn('ghost_wisp', _v.x, _v.y, _v.z, -fx * back, 0.2, -fz * back, sz * 0.55, ck * 0.8, ck * 0.8, ck * 0.8, 1, 2,
              this.fopt('add', 1.2, 0.6, 0.8, 0, -1, pal, 1, 0.8));
          } else {
            fb.spawn(F.tail, _v.x, _v.y, _v.z, -fx * back + wx * 0.3, 0.15, -fz * back + wz * 0.3, sz, ck * 0.85, ck * 0.85, ck * 0.85, 0.9 + this.r01() * 0.5, FLIP_FX.tailStretch,
              this.fopt('add', 1.2, 0.6, 0.8, 0, F.tail === 'ember_burst' ? 6 : -1, tpal, 1.15, 0.85));
          }
        }
      }
    }
    // 4.9.8c-13: Funken-Fäden und Glut-Splitter an Schothörnern und Saum (Welt-Funken: feine Striche, keine Scheiben)
    if (ns) {
      A[6] += dt * FLIP_FX.threads * ns * k * sk;
      while (A[6] >= 1) {
        A[6] -= 1;
        const s = Math.min(ns - 1, (this.r01() * ns) | 0), c = (this.r01() * 2) | 0;
        E[s * 4 + c].getWorldPosition(_v);
        h.spark(_v.x, _v.y, _v.z, wx * 0.25 + (this.r01() - 0.5) * 0.8, 1.4 + this.r01() * 1.6, wz * 0.25 + (this.r01() - 0.5) * 0.8, 0.7 + this.r01() * 0.6,
          this.coreCol, 1, -0.9);
      }
    }
    // Mündungen: Feuer bzw. Blitze nach außen, Rauch nach achtern entlang der Bordwand
    const M = this.cos.muzzles;
    if (M.length) {
      const rx = Math.cos(st.heading), rz = -Math.sin(st.heading);
      A[4] += dt * FLIP_FX.muzzle * M.length * k;
      A[5] += dt * FLIP_FX.muzzleSmoke * M.length * k;
      while (A[4] >= 1 || A[5] >= 1) {
        const fire = A[4] >= 1;
        if (fire) A[4] -= 1; else A[5] -= 1;
        const m = M[Math.min(M.length - 1, (this.r01() * M.length) | 0)];
        m.getWorldPosition(_v);
        const sd = muzzleSide(m.position.x);
        const ox = sd ? rx * sd : fx, oz = sd ? rz * sd : fz;
        if (fire) {
          const lightning = F.muzzle === 'lightning_arc';
          fb.spawn(F.muzzle, _v.x + ox * 0.1, _v.y + 0.08, _v.z + oz * 0.1, ox * 1.2 - fx * 0.5, lightning ? 0 : 0.6, oz * 1.2 - fz * 0.5,
            lightning ? 1.2 : 0.95, ck, ck, ck, lightning ? 0.16 : 0.34 + this.r01() * 0.15, lightning ? 0 : 0.5,
            this.fopt('add', 1.35, lightning ? 0 : 1.1, 1.5, lightning ? (this.r01() - 0.5) * 4 : 0, -1, pal, 1.2, 1));
        } else {
          // 4.9.8c-13: feine aufsteigende Rauchlinie (gestreckt, 0,18 … 0,35 Deckkraft) statt eines Ballens
          fb.spawn('smoke_plume', _v.x + ox * 0.15, _v.y + 0.1, _v.z + oz * 0.15, -fx * 0.7 + ox * 0.2 + wx * 0.2, 0.95, -fz * 0.7 + oz * 0.2 + wz * 0.2,
            0.6, sl, sl, sl, 1.6 + this.r01() * 0.6, 1.2, this.fopt('dark', 2, 0.6, 0.35, (this.r01() - 0.5) * 0.5, -1, spal, 0, FLIP_FX.smokeAlpha[1] * Math.min(1, k)));
        }
      }
    }
  }

  /**
   * 4.9.8c-12: Bänder und Blitze je Bild – Flammenvorhänge (1,5 … 3,5 m) an Unterliek und Schothörnern gesetzter Segel, bei Fahrt Schleier
   * (5 … 10 m) nach achtern, Kanonen-Kegel (1,4 … 2,4 m, Höllenfeuer: Drachenmaul) mit pulsierendem Glutkern an jeder offenen, bestückten
   * Pforte, Effekt-Eigenheiten (Schatten-Vorhänge, Nebel-Vorhänge, Kronen, Glühwürmchen, Kielwasser, Bugwellen-Feuer, Rohr-zu-Rohr-Blitze).
   */
  private aaaTick(st: ShipFxState, lvl: number) {
    const h = host;
    if (!h) return;
    const V = aaaVfx(), R = V.ribbons, rs = this.rs, X = this.aaa, dt = st.dt;
    const night = Math.min(1, h.night), day = 1 + 0.55 * (1 - night);
    const pal = VFX_PAL[X.pal];
    const fx = Math.sin(st.heading), fz = Math.cos(st.heading), sp = st.sinkT > 0 ? 0 : Math.max(0, st.speed);
    const awx = h.windX - fx * sp, awz = h.windZ - fz * sp;
    this.aaaT += dt;
    const t = this.aaaT, kk = X.k * lvl * day;
    const E = this.cos.edges, ns = Math.floor(E.length / 4);
    let ux = 1, uy = 0, uz = 0;
    const set = (px: number, py: number, pz: number, w0: number, w1: number, dx: number, dy: number, dz: number, len: number,
      bbx: number, bby: number, bbz: number, p: number, k: number, sd: number, dark: boolean, flut: number) => {
      rs.px = px; rs.py = py; rs.pz = pz; rs.ux = ux; rs.uy = uy; rs.uz = uz; rs.w0 = w0; rs.w1 = w1;
      rs.dx = dx; rs.dy = dy; rs.dz = dz; rs.len = len; rs.bx = bbx; rs.by = bby; rs.bz = bbz;
      rs.pal = p; rs.k = k; rs.seed = sd; rs.dark = dark; rs.flutter = flut;
      R.ribbon(rs);
    };
    // ---- Segel: Schatten-Vorhänge (Blutmond, liegen hinter dem Feuer), Vorhänge, Schothörner, Nebel, Schleier
    for (let s = 0; s < ns; s++) {
      const e0 = E[s * 4], reef = e0.parent ? e0.parent.scale.y : 1;
      sailRibbonPlan(reef, sp, X, _rp);
      if (!_rp.on) continue;
      e0.getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w);
      ux = _w.x - _v.x; uy = _w.y - _v.y; uz = _w.z - _v.z;
      const fl = Math.hypot(ux, uy, uz) || 1; ux /= fl; uy /= fl; uz /= fl;
      // hinter das Tuch versetzt (Normale des Unterlieks, nach achtern)
      let ox = -uz, oz = ux;
      const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
      if (ox * -fx + oz * -fz < 0) { ox = -ox; oz = -oz; }
      ox *= AAA_FX.curtainOff; oz *= AAA_FX.curtainOff;
      _v.x += ox; _v.z += oz; _w.x += ox; _w.z += oz;
      const mx = (_v.x + _w.x) / 2, my = (_v.y + _w.y) / 2, mz = (_v.z + _w.z) / 2, H = _rp.h, seed = (s * 0.618) % 1;
      const ck = kk * AAA_FX.curtainK;
      // Biegung der Spitze im scheinbaren Wind (gedeckelt), Fuß fest am Tuch
      const aw = Math.hypot(awx, awz) || 1, bk = Math.min(0.75 * H, aw * 0.07 * H);
      const bx = (awx / aw) * bk, bz = (awz / aw) * bk;
      // 4.9.8c-13: seidige, schmal zulaufende Schleier am Saum statt eines Tuchs über die ganze Segelbreite
      if (X.dark) set(mx, my + 0.15, mz, fl * 0.95, fl * 0.4, 0, 1, 0, H * 1.35, bx * 1.2, 0, bz * 1.2, VFX_PAL.abyss, 0.8, (seed + 0.31) % 1, true, 0.45);
      set(mx, my - 0.12, mz, fl * 0.88, fl * 0.32, 0, 1, 0, H, bx, 0, bz, pal, ck, seed, false, 0.38);
      // Schothörner: schmal, höher, laufen spitz aus
      const cw = Math.min(1.1, fl * 0.15) * X.clew;
      set(_v.x, _v.y - 0.1, _v.z, cw, cw * 0.12, 0, 1, 0, H * 1.3, bx * 1.1, 0, bz * 1.1, pal, ck * 1.15, (seed + 0.53) % 1, false, 0.5);
      set(_w.x, _w.y - 0.1, _w.z, cw, cw * 0.12, 0, 1, 0, H * 1.3, bx * 1.1, 0, bz * 1.1, pal, ck * 1.15, (seed + 0.77) % 1, false, 0.5);
      if (X.mistVeil) set(mx, my - 0.05, mz, fl * 0.9, fl * 0.35, 0, -1, 0, Math.min(2.4, H * 0.8), bx * 0.5, 0.2, bz * 0.5, pal, ck * 0.45, (seed + 0.11) % 1, false, 0.7);
      if (_rp.veil > 0.5) {
        // Schleier: vom Unterliek nach achtern, sinkt leicht, flattert stark
        let dx = -fx, dy = -0.1, dz = -fz;
        const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
        set(mx, my - 0.05, mz, fl * 0.55, fl * 0.08, dx, dy, dz, _rp.veil, awx * 0.03, 0.9, awz * 0.03, pal, ck * 0.8, (seed + 0.41) % 1, false, 0.9);
        if (X.dark) set(mx, my + 0.3, mz, fl * 0.65, fl * 0.12, dx, dy, dz, _rp.veil * 1.1, 0, 1.4, 0, VFX_PAL.abyss, 0.8, (seed + 0.87) % 1, true, 1);
      }
    }
    // ---- Kanonen: pulsierender Glutkern (Lichthof), Flammen- bzw. Energie-Kegel nach achtern
    const M = this.cos.muzzles, rx = Math.cos(st.heading), rz = -Math.sin(st.heading);
    for (let i = 0; i < M.length; i++) {
      const m = M[i];
      m.getWorldPosition(_v);
      const sd = this.sides[i] ?? muzzleSide(m.position.x);
      const pulse = 0.5 + 0.5 * Math.sin(t * AAA_FX.jetHz * 6.283 + i * 1.7) * (0.75 + 0.25 * Math.sin(t * 13.1 + i));
      const me = this.muzzleE[i];
      if (me) me.e.haloK = me.haloK * (0.8 + 0.75 * pulse);
      const len = jetLen(pulse) * X.jet;
      // Richtung: nach außen, nach achtern, etwas steigend (Bug: steigend, der Fahrtwind biegt nach achtern)
      let dx: number, dy: number, dz: number;
      if (sd) { dx = rx * sd * 0.55 - fx * 0.75; dy = 0.28; dz = rz * sd * 0.55 - fz * 0.75; } else { dx = fx * 0.3; dy = 0.75; dz = fz * 0.3; }
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      // zwei Breitenachsen: waagrecht quer und senkrecht dazu
      let ax = -dz, az = dx;
      const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
      const bx = dy * az, by = dz * ax - dx * az, bz = -dy * ax;
      const back = Math.min(1.2, sp * 0.06) * len, k = (0.85 + 0.5 * pulse) * kk;
      const ox = _v.x + dx * 0.12, oy = _v.y + dy * 0.12, oz = _v.z + dz * 0.12;
      const jbx = -fx * back + awx * 0.02, jbz = -fz * back + awz * 0.02;
      const sd0 = (i * 0.379) % 1;
      if (X.jaw) {
        // Drachenmaul: Ober- und Unterkiefer gespreizt, die Zunge dazwischen
        const o2 = 0.22, ux2 = dx + bx * o2, uy2 = dy + by * o2, uz2 = dz + bz * o2, lx = dx - bx * o2, ly = dy - by * o2, lz = dz - bz * o2;
        const l1 = Math.hypot(ux2, uy2, uz2), l2 = Math.hypot(lx, ly, lz);
        ux = ax; uy = 0; uz = az;
        set(ox, oy, oz, AAA_FX.jetW[0] * 0.85, AAA_FX.jetW[1] * 1.5, ux2 / l1, uy2 / l1, uz2 / l1, len * 0.85, jbx, 0.1 * len, jbz, pal, k, sd0, false, 0.22);
        set(ox, oy, oz, AAA_FX.jetW[0] * 0.85, AAA_FX.jetW[1] * 1.5, lx / l2, ly / l2, lz / l2, len * 0.8, jbx, 0.1 * len, jbz, pal, k, (sd0 + 0.5) % 1, false, 0.22);
        ux = bx; uy = by; uz = bz;
        set(ox, oy, oz, AAA_FX.jetW[0] * 0.7, AAA_FX.jetW[1] * 0.6, dx, dy, dz, len * 1.15, jbx, 0.12 * len, jbz, pal, k * 1.2, (sd0 + 0.25) % 1, false, 0.22);
      } else {
        ux = ax; uy = 0; uz = az;
        set(ox, oy, oz, AAA_FX.jetW[0], AAA_FX.jetW[1], dx, dy, dz, len, jbx, 0.12 * len, jbz, pal, k, sd0, false, 0.22);
        ux = bx; uy = by; uz = bz;
        set(ox, oy, oz, AAA_FX.jetW[0], AAA_FX.jetW[1], dx, dy, dz, len * 0.92, jbx, 0.12 * len, jbz, pal, k, (sd0 + 0.5) % 1, false, 0.22);
      }
      // 4.9.8c-13: weiß-heißer Glutkern (kurz, schmal, HDR über die Rampe ins Weiß) und aufsteigende Rauch- und Funkenlinien
      ux = ax; uy = 0; uz = az;
      set(ox, oy, oz, AAA_FX.coreW, 0.015, dx, dy, dz, len * AAA_FX.coreLen, jbx * 0.5, 0.05 * len, jbz * 0.5, pal, k * AAA_FX.coreK, (sd0 + 0.13) % 1, false, 0.1);
      this.sparkAcc += dt * AAA_FX.muzzleSparks * lvl;
      if (this.sparkAcc >= 1) {
        this.sparkAcc -= 1;
        h.spark(ox + dx * len * 0.4, oy + 0.1, oz + dz * len * 0.4, -fx * 0.6 + awx * 0.05, 1.6 + this.r01() * 1.2, -fz * 0.6 + awz * 0.05, 0.9 + this.r01() * 0.5,
          this.coreCol, 1, -0.5);
      }
    }
    this.hullTick(lvl, day, dt, pal, awx, awz);
    // ---- Sturmkrone: Blitze von Rohr zu Rohr
    if (this.def.kind === 'arc' && M.length > 1) {
      this.cArcT -= dt;
      if (this.cArcT <= 0) {
        this.cArcT = AAA_FX.cannonArc[0] + (AAA_FX.cannonArc[1] - AAA_FX.cannonArc[0]) * this.r01();
        cannonPairs(this.sides, _pairs);
        if (_pairs.length) {
          const p = ((this.r01() * (_pairs.length >> 1)) | 0) * 2, a = M[_pairs[p]], b = M[_pairs[p + 1]];
          if (a && b) {
            a.getWorldPosition(_v); b.getWorldPosition(_w);
            const seed = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff);
            const np = arcPath(_v.x, _v.y + 0.1, _v.z, _w.x, _w.y + 0.1, _w.z, seed, 8, _mini);
            V.bolts.bolt(_mini, np, 0.2, 0.13, VFX_PAL.storm, 1.5 * lvl * day, seed, 1);
            this.strike = Math.max(this.strike, 0.5);
          }
        }
      }
    }
    // ---- Königsglut: Kronen-Auren an den Mastspitzen, Gold-Glühwürmchen
    const T = this.cos.tips;
    if (X.crown && T.length > 1) {
      for (let m = 0; m + 1 < T.length; m++) {
        T[m].getWorldPosition(_v);
        for (let j = 0; j < AAA_FX.crown; j++) {
          const a = t * 0.7 + (j * 6.283) / AAA_FX.crown + m, ca = Math.cos(a), sa = Math.sin(a), r = AAA_FX.crownR;
          const dl = Math.hypot(ca * 0.3, 1, sa * 0.3);
          ux = -sa; uy = 0; uz = ca;
          set(_v.x + ca * r, _v.y + 0.05, _v.z + sa * r, 0.42, 0.06, (ca * 0.3) / dl, 1 / dl, (sa * 0.3) / dl, 1.05 + 0.25 * Math.sin(t * 3 + j), 0, 0, 0,
            pal, 1.5 * kk, ((m * 5 + j) * 0.137) % 1, false, 0.08);
        }
      }
    }
    if (this.def.kind === 'embers' && T.length) {
      this.ffAcc += dt * AAA_FX.fireflies * lvl;
      while (this.ffAcc >= 1) {
        this.ffAcc -= 1;
        const o = T[Math.min(T.length - 1, (this.r01() * T.length) | 0)];
        o.getWorldPosition(_v);
        const y = _v.y - 2 - this.r01() * Math.max(2, _v.y - 6);
        h.spark(_v.x + (this.r01() - 0.5) * 7, y, _v.z + (this.r01() - 0.5) * 9, (this.r01() - 0.5) * 0.5 + h.windX * 0.05, (this.r01() - 0.5) * 0.3,
          (this.r01() - 0.5) * 0.5 + h.windZ * 0.05, 2.2 + this.r01() * 1.6, this.coreCol, 1, 0.02);
      }
    }
    // ---- Bugwelle (Höllenfeuer) und Kielwasser (Geisterfeuer) als Flipbooks
    const fb = flipbooks(), bw = this.cos.bowWave;
    if (fb.ready && bw && sp > SHIP_FX.bowMin) {
      bw.getWorldPosition(_w);
      const ck = lvl * day;
      if (this.def.kind === 'flame' && !this.def.mist && !this.def.smoke) {
        this.bowFireAcc += dt * AAA_FX.bowFire * Math.min(1.6, sp / 10) * lvl;
        while (this.bowFireAcc >= 1) {
          this.bowFireAcc -= 1;
          const side = this.r01() < 0.5 ? -1 : 1;
          fb.spawn('fire_roar', _w.x + fz * side * 0.8, _w.y - 0.2, _w.z - fx * side * 0.8, fz * side * 2 - fx * 0.8, 1.2, -fx * side * 2 - fz * 0.8,
            1.6 + this.r01() * 0.8, ck, ck, ck, 0.55, 0.6, this.fopt('add', 1.4, 1.2, 1.2, 0, -1, pal, 1.3, 1));
        }
      }
      if (this.def.mist) {
        this.wakeAcc += dt * AAA_FX.wake * Math.min(1.5, sp / 8) * lvl;
        const L = st.len ?? 30;
        while (this.wakeAcc >= 1) {
          this.wakeAcc -= 1;
          const side = (this.r01() - 0.5) * 2;
          fb.spawn('ghost_wisp', _w.x - fx * L * 0.95 + fz * side * 2.5, Math.max(0.2, _w.y - 0.6), _w.z - fz * L * 0.95 - fx * side * 2.5, -fx * 1.5, 0.25, -fz * 1.5,
            2.6 + this.r01() * 1.4, ck * 0.9, ck * 0.9, ck * 0.9, 1.8 + this.r01(), 0, this.fopt('add', 1.8, 0.2, 0.5, (this.r01() - 0.5) * 0.4, -1, pal, 1, 0.9));
        }
      }
    }
  }

  /**
   * 4.9.8c-13: Rumpf-Akzente – Höllenfeuer, Königsglut und Blutmond: feine Glut-Adern, die abschnittsweise an Bergholz/Schanzkleid-Oberkante
   * entlanglaufen, dazu am Bug-Übergang zur Galionsfigur und die Heck-Seitenkanten hinab; Geisterfeuer: tief hängender Nebel über dem
   * Schanzkleid; Sturmkrone: vereinzelte Blitz-Fäden. Dezent: höchstens eine Ader bzw. ein Faden gleichzeitig je Schiff (Blitz-Pool, +0 Programme).
   */
  private hullTick(lvl: number, day: number, dt: number, pal: number, awx: number, awz: number) {
    const h = host, R = this.cos.rails, Ac = this.cos.accents, n = R.length >> 1;
    if (!h || n < 2 || this.arcDist > AAA_FX.near || lvl <= 0.01) return;
    const kind = this.def.kind, V = aaaVfx(), P = this.vein;
    const at = (o: Object3D, i: number) => { o.getWorldPosition(_v); P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z; };
    if (this.def.mist) {
      // Geisterfeuer: Nebel sinkt über das Schanzkleid und hängt tief am Rumpf (Teilchen der Welt, Deckkraft 0,3)
      this.hullMistAcc += dt * AAA_FX.hullMist * lvl;
      while (this.hullMistAcc >= 1) {
        this.hullMistAcc -= 1;
        const pick = (this.r01() * (R.length + Ac.length)) | 0;
        (pick < R.length ? R[pick] : Ac[pick - R.length]).getWorldPosition(_v);
        h.puff('mist', _v.x, _v.y - 0.35, _v.z, awx * 0.04, awz * 0.04, 1, this.fxCol);
      }
      return;
    }
    if (kind === 'arc') {
      this.hullArcT -= dt;
      if (this.hullArcT > 0) return;
      this.hullArcT = AAA_FX.hullArc[0] + (AAA_FX.hullArc[1] - AAA_FX.hullArc[0]) * this.r01();
      const r = this.r01();
      let a: Object3D, b: Object3D;
      if (r < 0.2 && Ac.length >= 1) { a = Ac[0]; b = R[this.r01() < 0.5 ? n - 1 : 2 * n - 1]; }
      else if (r < 0.4 && Ac.length >= 5) { const sd = this.r01() < 0.5 ? 1 : 2; a = Ac[sd]; b = Ac[sd + 2]; }
      else { const sd = this.r01() < 0.5 ? 0 : n, i = Math.min(n - 2, (this.r01() * (n - 1)) | 0); a = R[sd + i]; b = R[sd + i + 1]; }
      a.getWorldPosition(_v); b.getWorldPosition(_w);
      const seed = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff);
      const np = arcPath(_v.x, _v.y + 0.04, _v.z, _w.x, _w.y + 0.04, _w.z, seed, 6, _mini);
      V.bolts.bolt(_mini, np, 0.06, 0.11, VFX_PAL.storm, 1.1 * lvl * day, seed, 0);
      return;
    }
    if (kind !== 'flame' && kind !== 'embers') return;
    this.veinT -= dt;
    if (this.veinT > 0) return;
    this.veinT = AAA_FX.veinGap[0] + (AAA_FX.veinGap[1] - AAA_FX.veinGap[0]) * this.r01();
    const r = this.r01();
    let np = 0;
    if (r < 0.18 && Ac.length >= 1) {
      // Bug-Übergang: vom vordersten Relingsanker zur Galionsfigur
      at(R[this.r01() < 0.5 ? n - 1 : 2 * n - 1], 0); at(Ac[0], 2);
      P[3] = (P[0] + P[6]) / 2; P[4] = (P[1] + P[7]) / 2 + 0.06; P[5] = (P[2] + P[8]) / 2; np = 3;
    } else if (r < 0.36 && Ac.length >= 5) {
      // Heck-Seitenkante: vom Handlauf die Quartergalerie hinab
      const sd = this.r01() < 0.5 ? 1 : 2;
      at(R[sd === 1 ? 0 : n], 0); at(Ac[sd], 1); at(Ac[sd + 2], 3);
      P[6] = (P[3] + P[9]) / 2; P[7] = (P[4] + P[10]) / 2; P[8] = (P[5] + P[11]) / 2;
      np = 4;
    } else {
      // Bergholz/Schanzkleid-Oberkante: ein laufender Abschnitt über `veinSpan` Anker
      const sd = this.r01() < 0.5 ? 0 : n, span = Math.min(n, AAA_FX.veinSpan), i0 = Math.min(n - span, (this.r01() * (n - span + 1)) | 0);
      for (let j = 0; j < span; j++) at(R[sd + i0 + j], j);
      np = span;
    }
    // feiner Glut-Verlauf: kleine Auslenkung quer (Holzmaserung), kein Zickzack
    for (let j = 1; j + 1 < np; j++) P[j * 3 + 1] += (this.r01() - 0.5) * 0.04;
    V.bolts.bolt(P, np, AAA_FX.veinW, 0.5 + 0.3 * this.r01(), pal, 0.95 * lvl * day, (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff), 0);
  }

  /** 4.9.8c-11/12: 3D-Feuerball (Glut-Schockwelle), Funkenstoß und Rauch-Druckwelle eines Schusses (Flipbooks; ohne Atlas still) */
  private flipShot(x: number, y: number, z: number, dx: number, dz: number) {
    const fb = flipbooks(), h = host;
    if (!fb.ready || !h) return;
    const F = this.flip, night = Math.min(1, h.night), lvl = this.level, k = lvl * (1 + 0.6 * (1 - night)), sl = 0.42 + 0.58 * (1 - night);
    const pal = VFX_PAL[F.pal], spal = VFX_PAL[F.smokePal];
    fb.spawn(F.ball, x + dx * 0.6, y, z + dz * 0.6, dx * 7 - this.drift.x * 0.3, 0.5, dz * 7 - this.drift.z * 0.3, 3.4, k, k, k, 0.7, 0,
      this.fopt('add', 1.7, 1.1, 3.2, 0, 0, pal, 1.6, 1));
    fb.spawn(F.spark, x + dx * 1.1, y, z + dz * 1.1, dx * 4, 0.3, dz * 4, 2.6, k, k, k, 0.55, 0, this.fopt('add', 1.9, 0.4, 2.4, 0, 0, VFX_PAL[F.sparkPal], 1.4, 1));
    // Rauch-Druckwelle: ein Ring aus Ballen läuft quer zur Schussrichtung auseinander, dazu die Wolke nach vorn
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.283, ca = Math.cos(a), sa = Math.sin(a), v = 3.2 + this.r01() * 1.2;
      const vx = -dz * ca * v + dx * 1.5, vy = sa * v * 0.6 + 0.3, vz = dx * ca * v + dz * 1.5;
      fb.spawn('smoke_plume', x + dx * 1.2, y + 0.1, z + dz * 1.2, vx, vy, vz, 1.3, sl, sl, sl, 1.8 + this.r01() * 0.6, 0,
        this.fopt('dark', 2.6, 0.35, 2.2, (this.r01() - 0.5) * 0.6, -1, spal, 0, 0.8 * lvl));
    }
    for (let i = 0; i < 3; i++) {
      const v = 2.5 + i * 1.6 + this.r01();
      fb.spawn('smoke_plume', x + dx * (0.8 + i * 0.6), y + 0.1, z + dz * (0.8 + i * 0.6), dx * v, 0.35 + this.r01() * 0.3, dz * v, 1.6 + i * 0.4, sl, sl, sl, 2.4 + this.r01(), 0,
        this.fopt('dark', 3.2, 0.45, 1.1, (this.r01() - 0.5) * 0.5, -1, spal, 0, 0.9 * lvl));
    }
  }

  /** Dampfstoß und Zischen beim Verlöschen */
  private douse(st: ShipFxState) {
    const h = host;
    // 4.9.8c-9: auch das Trophäenbecken (Feueraltar), die Flammenvorhänge der Segel und jede dritte Glutstelle der Reling zischen zu Dampf aus
    for (const c of this.cos.carriers) {
      c.flame.getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y + 0.3, _v.z, 0, 0, SHIP_FX.steamN, this.coreCol);
    }
    const nf = SHIP_FX.footAt.length;
    for (let i = 1; i < this.cos.feet.length; i += nf) {
      this.cos.feet[i].getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y, _v.z, 0, 0, 4, this.coreCol);
    }
    for (let i = 0; i < this.cos.rails.length; i += 3) {
      this.cos.rails[i].getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y + 0.1, _v.z, 0, 0, 2, this.coreCol);
    }
    // 4.9.8c-8: auch die Mündungen zischen aus (jede zweite, sonst wird der Dampf zur Wand)
    for (let i = 0; i < this.cos.muzzles.length; i += 2) {
      this.cos.muzzles[i].getWorldPosition(_v);
      if (h) h.puff('steam', _v.x, _v.y + 0.1, _v.z, 0, 0, 3, this.coreCol);
    }
    if (Number.isFinite(st.camX) && Math.hypot(this.pos.x - st.camX, this.pos.z - st.camZ) < SHIP_FX.audioOut * 1.6 && bank.ready('fx.hiss')) {
      const z = this.zapPos; z.x = this.pos.x; z.y = this.pos.y; z.z = this.pos.z;
      this.oneOpts.vol = 0.9; this.oneOpts.range = 1.4; this.oneOpts.prio = 2;
      bank.play('fx.hiss', this.oneOpts);
    }
  }

  private particles(st: ShipFxState, lvl: number) {
    const h = host;
    if (!h || lvl <= 0.01 || this.arcDist > SHIP_FX.particleNear) return;
    const D = this.def;
    const wx = h.windX, wz = h.windZ;
    // 4.9.8c-8: Glut in der Bugwelle (Farbe des Effekts; Weltlage, bleibt achteraus zurück)
    const bw = this.cos.bowWave;
    if (bw && st.speed > SHIP_FX.bowMin) {
      this.bowAcc += st.dt * SHIP_FX.bowRate * Math.min(1.6, st.speed / 10) * lvl;
      if (this.bowAcc >= 1) bw.getWorldPosition(_w);
      while (this.bowAcc >= 1) {
        this.bowAcc -= 1;
        const r = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
        const side = r < 0.5 ? -1 : 1, fx = Math.sin(st.heading), fz = Math.cos(st.heading);
        h.spark(_w.x + fz * side * 0.5, _w.y, _w.z - fx * side * 0.5, fz * side * 1.4 - fx * 0.6, 0.9 + r * 0.8, -fx * side * 1.4 - fz * 0.6, 1.1, this.fxCol, 1);
      }
    }
    this.curtainParticles(st, lvl);
    if (D.kind === 'embers') {
      // goldener Schleier: aus den Becken, der Figur und den Topps (Weltlage, zieht von selbst achteraus)
      this.emberAcc += st.dt * SHIP_FX.emberRate * lvl;
      const src = this.cos.carriers.length + this.cos.eyes.length + this.cos.tips.length;
      while (this.emberAcc >= 1 && src > 0) {
        this.emberAcc -= 1;
        const k = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff) % src;
        const nc = this.cos.carriers.length, ne = this.cos.eyes.length;
        const o = k < nc ? this.cos.carriers[k].flame : k < nc + ne ? this.cos.eyes[k - nc] : this.cos.tips[k - nc - ne];
        o.getWorldPosition(_w);
        h.spark(_w.x, _w.y + 0.1, _w.z, wx * 0.5, 1.1, wz * 0.5, 2.2, this.fxCol, 1);
      }
      return;
    }
    if (D.mist || D.smoke) {
      this.puffAcc += st.dt * (D.mist ? SHIP_FX.mistRate : SHIP_FX.smokeRate) * lvl;
      while (this.puffAcc >= 1) {
        this.puffAcc -= 1;
        if (D.mist) {
          const o = this.cos.maw ?? this.cos.carriers.find((c) => c.kind === 'bow')?.flame ?? null;
          if (!o) break;
          o.getWorldPosition(_w);
          h.puff('mist', _w.x, _w.y - 0.6, _w.z, wx * 0.3, wz * 0.3, 1, this.fxCol);
        } else {
          for (const c of this.cos.carriers) {
            if (c.kind === 'trophy') continue;
            c.flame.getWorldPosition(_w);
            h.puff('smoke', _w.x, _w.y + 1.1, _w.z, wx * 0.4, wz * 0.4, 1, this.fxCol);
          }
        }
      }
    }
  }

  /**
   * 4.9.8c-9: Teilchen der Segel-Effekte in Weltlage (ziehen bei Fahrt von selbst achteraus = Kometenschweif): schwarzer Rauch und Aschen-/
   * Funkenschweif der Flammenvorhänge, grüner Nebel des Geisterfeuers, Goldregen der Königsglut, Entladungsfunken der Blitze an den Rahen
   */
  private curtainParticles(st: ShipFxState, lvl: number) {
    const h = host, E = this.cos.edges, ns = Math.floor(E.length / 4);
    if (!h || !ns) return;
    const L = this.look, wx = h.windX, wz = h.windZ, k = lvl * (0.35 + 0.65 * this.sailK);
    const pick = () => { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x7fffffff; };
    const footPt = () => {
      const s = Math.min(ns - 1, Math.floor(pick() * ns)), u = pick();
      E[s * 4].getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w);
      _v.lerp(_w, u);
      return _v;
    };
    if (L.trailSmoke > 0) {
      this.trailAcc += st.dt * SHIP_FX.curtainSmoke * L.trailSmoke * k;
      while (this.trailAcc >= 1) { this.trailAcc -= 1; const p = footPt(); h.puff('smoke', p.x, p.y + 0.9, p.z, wx * 0.45, wz * 0.45, 1, this.fxCol); }
    }
    if (L.ash > 0) {
      this.ashAcc += st.dt * SHIP_FX.curtainAsh * L.ash * k;
      while (this.ashAcc >= 1) { this.ashAcc -= 1; const p = footPt(); h.spark(p.x, p.y + 0.4, p.z, wx * 0.6, 0.7 + pick(), wz * 0.6, 2.2 + pick(), this.fxCol, 1); }
    }
    if (this.def.mist) {
      this.trailAcc += st.dt * SHIP_FX.ghostMist * k;
      while (this.trailAcc >= 1) {
        this.trailAcc -= 1;
        // Geisterkessel: jeder dritte Schwaden quillt aus dem Trophäenbecken
        if (this.trophyObj && pick() < 0.34) { this.trophyObj.getWorldPosition(_v); h.puff('mist', _v.x, _v.y + 0.4, _v.z, wx * 0.2, wz * 0.2, 1, this.fxCol); continue; }
        const p = footPt(); h.puff('mist', p.x, p.y - 0.3, p.z, wx * 0.3, wz * 0.3, 1, this.fxCol);
      }
    }
    if (this.def.kind === 'embers') {
      this.rainAcc += st.dt * SHIP_FX.goldRain * k;
      while (this.rainAcc >= 1) { this.rainAcc -= 1; const p = footPt(); h.spark(p.x, p.y, p.z, wx * 0.25, -0.4 - pick() * 0.6, wz * 0.25, 1.4 + pick() * 0.6, this.coreCol, 1, 3.2); }
    }
  }

  /** 4.9.8c-9: Feuerball aus der Mündung (`Ship.gunFired`): `at`/`vel` = Mündung und Kugelbahn aus dem Seesystem, sonst der Mündungs-Anker */
  fired(side: number, i: number, at?: Vector3 | null, vel?: Vector3 | null) {
    if (!this.armed || this.level <= 0.01 || this.arcDist > SHIP_FX.arcNear) return;
    let x: number, y: number, z: number, dx: number, dz: number;
    if (at && vel) {
      x = at.x; y = at.y; z = at.z;
      const l = Math.hypot(vel.x, vel.z) || 1; dx = vel.x / l; dz = vel.z / l;
    } else {
      const M = this.cos.muzzles, sideOf = (m: Object3D) => (Math.abs(m.position.x) < 0.6 ? 0 : Math.sign(m.position.x));
      let cnt = 0, pick: Object3D | null = null;
      for (const m of M) if (sideOf(m) === side) cnt++;
      if (cnt) { let n = 0; const want = i % cnt; for (const m of M) if (sideOf(m) === side && n++ === want) { pick = m; break; } }
      if (!pick || !pick.parent) return;
      pick.getWorldPosition(_v); x = _v.x; y = _v.y; z = _v.z;
      _w.set(pick.position.x + (side || 0), pick.position.y, pick.position.z + (side ? 0 : 1));
      pick.parent.localToWorld(_w);
      const l = Math.hypot(_w.x - x, _w.z - z) || 1; dx = (_w.x - x) / l; dz = (_w.z - z) / l;
    }
    if (this.ballN >= SHIP_FX.ballMax) {
      // ältesten Ball ersetzen
      let oi = 0, oa = -1;
      for (let b = 0; b < this.ballN; b++) if (this.balls[b * 8 + 6] > oa) { oa = this.balls[b * 8 + 6]; oi = b; }
      this.ballN--; this.balls.copyWithin(oi * 8, this.ballN * 8, this.ballN * 8 + 8);
    }
    const B = this.balls, o = this.ballN++ * 8, sp = SHIP_FX.ballSpeed;
    B[o] = x + dx * 0.4; B[o + 1] = y; B[o + 2] = z + dz * 0.4;
    B[o + 3] = dx * sp - this.drift.x; B[o + 4] = 1.2; B[o + 5] = dz * sp - this.drift.z; B[o + 6] = 0; B[o + 7] = (this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff) % 97;
    this.counts.fired++;
    this.flipShot(x, y, z, dx, dz);
    const h = host;
    if (h) {
      h.spark(x + dx * 0.6, y, z + dz * 0.6, dx * 9, 1.2, dz * 9, 0.9, this.look.plasma ? this.white : this.coreCol, 12, 4);
      if (!this.look.plasma) h.puff('smoke', x + dx * 1.2, y + 0.2, z + dz * 1.2, dx * 2.5, dz * 2.5, 2, this.fxCol);
    }
  }

  private sound(st: ShipFxState, lvl: number) {
    if (!Number.isFinite(st.camX)) return;
    const d = Math.hypot(this.pos.x - st.camX, this.pos.z - st.camZ);
    const L = this.look;
    const loopId: string | null = L.fire > 0 ? 'z.fire' : L.sounds[0] && L.sounds[0] !== 'fx.zap' ? L.sounds[0] : null;
    const loop2Id: string | null = L.fire > 0 && L.sounds[0] ? L.sounds[0] : null;
    if (d > SHIP_FX.audioOut || lvl <= 0.01) { this.stopSound(); return; }
    if (d < SHIP_FX.audioIn) {
      if (!this.loop && loopId) this.loop = startReady(loopId, this.opts);
      if (!this.loop2 && loop2Id) this.loop2 = startReady(loop2Id, this.opts);
    }
    const g = distanceGain(d, 'foot', 1.1) * lvl;
    if (this.loop) { this.loop.setPos(this.pos.x, this.pos.y, this.pos.z, 0.15); this.loop.setGain(g * (L.fire > 0 ? L.fire * 0.8 : 0.9) * (1 + this.strike), 0.2); }
    if (this.loop2) { this.loop2.setPos(this.pos.x, this.pos.y, this.pos.z, 0.15); this.loop2.setGain(g * 0.8, 0.2); }
    this.strike *= Math.exp(-st.dt * 9);
  }

  private stopSound() {
    if (this.loop) { this.loop.fadeStop(0.4); this.loop = null; }
    if (this.loop2) { this.loop2.fadeStop(0.4); this.loop2 = null; }
  }

  /** Lichtbögen als Perlenketten (GlowWriter, vor den Emittern) */
  write(api: GlowApi, _cam: PerspectiveCamera, t: number) {
    if (!this.armed || this.arcDist > SHIP_FX.arcNear || this.level <= 0.01) { this.ballN = 0; this.counts.flames = this.counts.halos = this.counts.balls = 0; return; }
    this.writeExtras(api, t);
    if (!this.links.length) return;
    const n = this.anchors.length;
    for (let i = 0; i < n; i++) { this.anchors[i].getWorldPosition(_v); this.ap[i * 3] = _v.x; this.ap[i * 3 + 1] = _v.y; this.ap[i * 3 + 2] = _v.z; }
    const dt = Math.min(0.1, Math.max(0, this.arcClock));
    this.arcClock = 0;
    const lite = api.quality < 1;
    const budget0 = lite ? SHIP_FX.beadsMax / 3 : SHIP_FX.beadsMax;
    // 1. Takt der Bögen und Zickzack-Lauf, Länge aller brennenden Bögen
    let litLen = 0;
    for (let li = 0; li < this.links.length; li++) {
      const k = this.links[li];
      k.t -= dt;
      if (k.t <= 0) {
        k.on = !k.on;
        k.n++;
        k.t = arcSpan(k.on, hash01(k.seed, k.n), this.storm);
        if (k.on) { this.strike = 1; this.zap(k); }
      }
      if (!k.on) continue;
      k.jit -= dt;
      if (k.jit <= 0 || k.np === 0) {
        k.jit = SHIP_FX.arcJitterS;
        k.seed = (k.seed + 1) | 0;
        const a = k.a * 3, b = k.b * 3, A = this.ap;
        k.np = arcPath(A[a], A[a + 1], A[a + 2], A[b], A[b + 1], A[b + 2], k.seed, SHIP_FX.arcSegs, k.pts);
        // 4.9.8c-12: dicke 3D-Blitze mit Nebenästen (`VfxLightningArcShader`) statt Blitz-Gliedern
        aaaVfx().bolts.bolt(k.pts, k.np, SHIP_FX.arcWidth * 0.62 * (1 + Math.min(3, this.arcDist / 120)), SHIP_FX.arcJitterS * 1.3, VFX_PAL.storm,
          1.6 * this.level, k.seed, lite ? 1 : 2);
      }
      const P = k.pts;
      for (let s = 0; s + 1 < k.np; s++) litLen += Math.hypot(P[s * 3 + 3] - P[s * 3], P[s * 3 + 4] - P[s * 3 + 1], P[s * 3 + 5] - P[s * 3 + 2]);
    }
    if (litLen <= 0) return;
    // 2. Schein um die Glieder: lockere Kette aus Lichthöfen (Abstand aus Entfernung und Budget), je zweite Perle ein weiter Hof
    const step = Math.max(SHIP_FX.beadStep * (lite ? 2 : 1) * (1 + Math.min(2, this.arcDist / 160)), (litLen * 1.5) / budget0);
    const rc = Math.max(0.12, step * 1.05), ro = 0.55 + rc * 1.5;
    let budget = budget0;
    const col = this.fxCol, core = this.coreCol;
    for (let li = 0; li < this.links.length && budget > 0; li++) {
      const k = this.links[li];
      if (!k.on) continue;
      const P = k.pts;
      let bead = 0;
      for (let s = 0; s + 1 < k.np && budget > 0; s++) {
        const x0 = P[s * 3], y0 = P[s * 3 + 1], z0 = P[s * 3 + 2];
        const sx = P[s * 3 + 3] - x0, sy = P[s * 3 + 4] - y0, sz = P[s * 3 + 5] - z0;
        const m = Math.max(1, Math.round(Math.hypot(sx, sy, sz) / step));
        for (let j = 0; j < m && budget > 0; j++, bead++) {
          const u = j / m;
          const x = x0 + sx * u, y = y0 + sy * u, z = z0 + sz * u;
          const fl = 0.75 + 0.25 * hash01(k.seed, bead);
          if (!api.halo(x, y, z, rc, 0.42 * fl * this.level, k.seed + bead, core)) { budget = 0; break; }
          budget--;
          if (bead % 2 === 0 && budget > 0) { if (!api.halo(x, y, z, ro, 0.2 * fl * this.level, k.seed + bead + 0.5, col)) { budget = 0; break; } budget--; }
        }
      }
    }
  }

  /** Überschlag: Entladungsfunken an beiden Enden, Knall an der Mitte des Bogens (nur nah) */
  private zap(k: ArcLink) {
    if (host && this.arcDist < SHIP_FX.particleNear) {
      const A = this.ap;
      for (const e of [k.a * 3, k.b * 3]) host.spark(A[e], A[e + 1], A[e + 2], 0, 1.4, 0, 0.5, this.white, 6, 6);
    }
    if (this.arcDist > SHIP_FX.audioOut * 1.4) return;
    if (!bank.ready('fx.zap')) { registerShipFxSounds(this.look.sounds); return; }
    const a = k.a * 3, b = k.b * 3, A = this.ap, z = this.zapPos;
    z.x = (A[a] + A[b]) / 2; z.y = (A[a + 1] + A[b + 1]) / 2; z.z = (A[a + 2] + A[b + 2]) / 2;
    this.oneOpts.vol = 0.75; this.oneOpts.range = 1.6; this.oneOpts.prio = 1;
    bank.play('fx.zap', this.oneOpts);
  }

  // ---------------------------------------------------------------------------------------------- 4.9.8c-9: gezeichnete Brachial-Effekte

  /** Flammenvorhänge, Glutadern, Feuerbälle, Kondensator, Irrlichter und Lichtbänder (alles Lichthöfe und Zungen des GlowSystems) */
  private writeExtras(api: GlowApi, t: number) {
    const dt = Math.min(0.1, Math.max(0, this.wDt));
    this.wDt = 0;
    this.wT += dt;
    const C = this.counts;
    C.flames = 0; C.halos = 0;
    const lite = api.quality < 1, dayK = 1 + 0.9 * (1 - api.night), near = this.arcDist < SHIP_FX.particleNear;
    const E = this.cos.edges, ns = Math.floor(E.length / 4), ep = this.ep, R = this.cos.rails, rp = this.rp;
    C.edges = ns; C.rails = R.length;
    if (near) {
      for (let i = 0; i < E.length && i * 3 + 2 < ep.length; i++) { E[i].getWorldPosition(_v); ep[i * 3] = _v.x; ep[i * 3 + 1] = _v.y; ep[i * 3 + 2] = _v.z; }
      for (let i = 0; i < R.length && i * 3 + 2 < rp.length; i++) { R[i].getWorldPosition(_v); rp[i * 3] = _v.x; rp[i * 3 + 1] = _v.y; rp[i * 3 + 2] = _v.z; }
      // 4.9.8c-11: mit Flipbooks ersetzt der Pool die Flammenvorhänge (keine Perlenkette aus Zungen und Lichthöfen mehr)
      if (this.look.curtain > 0 && ns && ep.length >= ns * 12 && !this.flipOn) this.writeCurtains(api, ns, lite, dayK, t);
      if (R.length >= 4 && rp.length >= R.length * 3) this.writeRails(api, lite, dayK, t, dt);
      if (this.look.plasma) this.writeCondenser(api, dt, dayK);
      if (this.def.mist) this.writeWisps(api, t, dayK);
      if (this.def.kind === 'embers') this.writeBands(api, t, dayK);
    }
    this.writeBalls(api, dt, dayK, lite);
  }

  /** Flammenvorhang entlang Unterliek und Seitenlieken jedes Segels: Außenflamme + heller Kern, Glut-Risskanten dazwischen */
  private writeCurtains(api: GlowApi, ns: number, lite: boolean, dayK: number, t: number) {
    const P = curtainPlan(ns, this.arcDist, lite, _plan), ep = this.ep, L = this.look, C = this.counts;
    const lvl = this.level, sk = 0.45 + 0.55 * this.sailK, H = SHIP_FX.curtain.h * L.curtain * sk, rc = L.recolor;
    const dx = this.drift.x, dz = this.drift.z, inten = Math.min(1, 0.95 * lvl), col = this.fxCol, core = this.coreCol;
    for (let s = 0; s < ns; s++) {
      const a = s * 12;
      const ax = ep[a], ay = ep[a + 1], az = ep[a + 2], bx = ep[a + 3], by = ep[a + 4], bz = ep[a + 5];
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const w = Math.max(0.3, Math.min(1.25, (len / P.foot) * SHIP_FX.curtain.w));
      for (let j = 0; j < P.foot; j++) {
        const u = (j + 0.5) / P.foot, x = ax + (bx - ax) * u, y = ay + (by - ay) * u, z = az + (bz - az) * u, seed = s * 31 + j * 7;
        const hh = H * (0.75 + 0.3 * Math.sin(t * 3.1 + seed)) * (0.8 + 0.35 * (1 - Math.abs(u - 0.5) * 2));
        if (!api.flame(x, y - 0.06, z, w, hh, inten, seed, col, rc, dx, dz)) return;
        C.flames++;
        if (P.layers > 1) {
          if (!api.flame(x, y - 0.03, z, w * 0.55, hh * 0.6, inten, seed + 3, core, rc, dx, dz)) return;
          C.flames++;
          const u2 = (j + 1) / P.foot;
          if (u2 < 1 && api.halo(ax + (bx - ax) * u2, ay + (by - ay) * u2, az + (bz - az) * u2, 0.17, 0.85 * lvl * dayK * (0.7 + 0.3 * Math.sin(t * 9 + seed)), seed, core)) C.halos++;
        }
      }
      for (let side = 0; side < 2; side++) {
        const c = a + side * 3, m = a + 6 + side * 3;
        for (let j = 0; j < P.side; j++) {
          const u = (j + 0.5) / P.side, x = ep[c] + (ep[m] - ep[c]) * u, y = ep[c + 1] + (ep[m + 1] - ep[c + 1]) * u, z = ep[c + 2] + (ep[m + 2] - ep[c + 2]) * u;
          const seed = s * 31 + 17 + side * 5 + j * 3, hh = H * 0.72 * (1 - u * 0.4) * (0.8 + 0.3 * Math.sin(t * 3.7 + seed));
          if (!api.flame(x, y - 0.05, z, w * 0.8, hh, inten, seed, col, rc, dx, dz)) return;
          C.flames++;
          if (P.layers > 1) { if (!api.flame(x, y - 0.03, z, w * 0.45, hh * 0.6, inten, seed + 3, core, rc, dx, dz)) return; C.flames++; }
        }
      }
    }
  }

  /** Glutadern an Reling, Pfosten und Schanzkleid: Glutpunkte (bei Feuer kleine Zungen), laufender Puls entlang der Reling, Blitze springen */
  private writeRails(api: GlowApi, lite: boolean, dayK: number, t: number, dt: number) {
    const R = this.cos.rails, rp = this.rp, n = R.length >> 1, L = this.look, lvl = this.level, C = this.counts, col = this.fxCol, core = this.coreCol;
    for (let sIdx = 0; sIdx < 2; sIdx++) {
      for (let i = 0; i < n; i++) {
        const o = (sIdx * n + i) * 3, x = rp[o], y = rp[o + 1], z = rp[o + 2], seed = o * 13 + 7;
        const fl = 0.75 + 0.25 * Math.sin(t * 7.3 + seed);
        if (!api.halo(x, y, z, 0.15, 0.85 * lvl * dayK * fl, seed, core)) return;
        C.halos++;
        if (lite) continue;
        if (api.halo(x, y, z, 0.3, 0.1 * lvl * dayK, seed + 1, col)) C.halos++;
        if (!L.plasma && i % 2 === 0 && api.flame(x, y - 0.02, z, 0.13, 0.36 * (0.8 + 0.3 * fl), 0.9 * lvl, seed, col, L.recolor, this.drift.x, this.drift.z)) C.flames++;
        if (i + 1 >= n) continue;
        const q = o + 3;
        for (let b = 0; b < SHIP_FX.railBeads; b++) {
          const u = (b + 1) / (SHIP_FX.railBeads + 1), pk = veinPulse(t, i + u);
          if (!api.halo(x + (rp[q] - x) * u, y + (rp[q + 1] - y) * u, z + (rp[q + 2] - z) * u, 0.11, 0.7 * pk * lvl * dayK, seed + b, L.plasma && pk > 0.85 ? this.white : core)) return;
          C.halos++;
        }
      }
    }
    if (L.plasma && !lite && host && n > 1) {
      this.microT -= dt;
      if (this.microT <= 0) {
        this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff;
        this.microT = 0.08 + 0.12 * hash01(this.rnd, n);
        const sIdx = this.rnd & 1, i = (this.rnd >> 1) % (n - 1), a = (sIdx * n + i) * 3, b = a + 3;
        const np = arcPath(rp[a], rp[a + 1] + 0.05, rp[a + 2], rp[b], rp[b + 1] + 0.05, rp[b + 2], this.rnd, 6, _mini);
        aaaVfx().bolts.bolt(_mini, np, 0.1, 0.09, VFX_PAL.storm, 1.2 * this.level, this.rnd, 0);
      }
    }
  }

  /** Feuerbälle der Mündungen: Kern + weiter Hof, bei Feuer zwei Zungen (bei Blitzen eine Plasmakugel) – steigen und bremsen ab */
  private writeBalls(api: GlowApi, dt: number, dayK: number, lite: boolean) {
    const B = this.balls, life = SHIP_FX.ballLife, L = this.look, C = this.counts;
    let n = this.ballN;
    for (let b = 0; b < n;) {
      const o = b * 8;
      B[o + 6] += dt;
      const k = B[o + 6] / life;
      if (k >= 1) { n--; B.copyWithin(o, n * 8, n * 8 + 8); continue; }
      const drag = Math.max(0, 1 - 1.6 * dt);
      B[o + 3] *= drag; B[o + 5] *= drag; B[o + 4] += 1.5 * dt;
      B[o] += B[o + 3] * dt; B[o + 1] += B[o + 4] * dt; B[o + 2] += B[o + 5] * dt;
      const x = B[o], y = B[o + 1], z = B[o + 2], seed = B[o + 7], r = 0.55 + 1.5 * Math.sqrt(k), f = 1 - k;
      if (api.halo(x, y, z, r * 0.55, 1.3 * f * dayK, seed, L.plasma ? this.white : this.coreCol)) C.halos++;
      if (api.halo(x, y, z, r * 1.7, 0.45 * f * dayK, seed + 1, this.fxCol)) C.halos++;
      if (!L.plasma && !this.flipOn) {
        if (api.flame(x, y - r * 0.5, z, r * 0.95, r * 2, f, seed, this.fxCol, L.recolor, -B[o + 3] * 0.4, -B[o + 5] * 0.4)) C.flames++;
        if (!lite && api.flame(x, y - r * 0.35, z, r * 0.55, r * 1.3, f, seed + 2, this.coreCol, L.recolor, 0, 0)) C.flames++;
      }
      b++;
    }
    this.ballN = n;
    C.balls = n;
  }

  /** Blitz-Kondensator im Trophäenbecken: steter Schein und knisternde Kurz-Bögen nach oben mit Entladungsfunken */
  private writeCondenser(api: GlowApi, dt: number, dayK: number) {
    const o = this.trophyObj;
    if (!o || !host) return;
    o.getWorldPosition(_v);
    if (api.halo(_v.x, _v.y + 0.6, _v.z, 1.1, 0.42 * this.level * dayK, 3.3, this.fxCol)) this.counts.halos++;
    this.condT -= dt;
    if (this.condT > 0) return;
    this.condT = SHIP_FX.condenserS;
    this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff;
    const ang = hash01(this.rnd, 1) * 6.283, up = 1.2 + 1.4 * hash01(this.rnd, 2), side = 0.35 + 0.7 * hash01(this.rnd, 3);
    const ex = _v.x + Math.sin(ang) * side, ey = _v.y + up, ez = _v.z + Math.cos(ang) * side;
    const np = arcPath(_v.x, _v.y + 0.15, _v.z, ex, ey, ez, this.rnd, 6, _mini);
    aaaVfx().bolts.bolt(_mini, np, 0.14, 0.1, VFX_PAL.storm, 1.4 * this.level, this.rnd, api.quality >= 1 ? 1 : 0);
    host.spark(ex, ey, ez, 0, 0.6, 0, 0.4, this.white, 3, 5);
  }

  /** Seelen-Irrlichter: ziehen vom Unterliek durch die Takelage zu den Topps (Kopf + drei Schweifperlen) */
  private writeWisps(api: GlowApi, t: number, dayK: number) {
    const F = this.cos.feet, T = this.cos.tips, nf = SHIP_FX.footAt.length, ns = Math.floor(F.length / nf), tp = this.tp;
    if (!ns || !T.length) return;
    const nt = Math.min(8, T.length), cx = Math.cos(this.heading), cz = -Math.sin(this.heading), lvl = this.level;
    for (let i = 0; i < nt; i++) { T[i].getWorldPosition(_v); tp[i * 3] = _v.x; tp[i * 3 + 1] = _v.y; tp[i * 3 + 2] = _v.z; }
    for (let w = 0; w < SHIP_FX.wisps; w++) {
      const s = (w * 5) % ns, ti = w % nt;
      F[s * nf + 1].getWorldPosition(_w);
      const ph = (t * 0.28 + w / SHIP_FX.wisps) % 1, fade = Math.sin(Math.PI * ph);
      for (let k = 0; k < 4; k++) {
        const p = ph - k * 0.035;
        if (p < 0) break;
        const sw = Math.sin(p * Math.PI * 3 + w * 1.7) * 1.1;
        const x = _w.x + (tp[ti * 3] - _w.x) * p + cx * sw, y = _w.y + (tp[ti * 3 + 1] - _w.y) * p + Math.sin(p * Math.PI) * 0.8, z = _w.z + (tp[ti * 3 + 2] - _w.z) * p + cz * sw;
        if (!api.halo(x, y, z, k ? 0.1 - 0.018 * k : 0.16, (k ? 0.55 - 0.12 * k : 1.05) * lvl * dayK * fade, w * 11 + k, k ? this.fxCol : this.coreCol)) return;
        this.counts.halos++;
      }
    }
  }

  /** Königsglut: Lichtbänder strömen von den Topps und den Unterlieken nach achtern */
  private writeBands(api: GlowApi, t: number, dayK: number) {
    const T = this.cos.tips, F = this.cos.feet, nf = SHIP_FX.footAt.length, lvl = this.level;
    const dl = Math.hypot(this.drift.x, this.drift.z);
    const ax = dl > 1 ? this.drift.x / dl : -Math.sin(this.heading), az = dl > 1 ? this.drift.z / dl : -Math.cos(this.heading);
    const nm = Math.max(0, T.length - 1);
    for (let m = 0; m < nm; m++) {
      T[m].getWorldPosition(_v);
      for (let b = 0; b < SHIP_FX.bands; b++) {
        const d = (b + ((t * 1.4 + m * 0.37) % 1)) * 2.3;
        if (!api.halo(_v.x + ax * d, _v.y - 0.5 - 0.22 * d + 0.3 * Math.sin(t * 2 + b + m), _v.z + az * d, 0.16 + 0.035 * d, 0.6 * (1 - b / SHIP_FX.bands) * lvl * dayK, m * 13 + b, b % 2 ? this.fxCol : this.coreCol)) return;
        this.counts.halos++;
      }
    }
    for (let i = 1; i < F.length; i += nf * 2) {
      F[i].getWorldPosition(_v);
      for (let b = 0; b < 4; b++) {
        const d = (b + ((t * 1.6 + i * 0.21) % 1)) * 1.8;
        if (!api.halo(_v.x + ax * d, _v.y - 0.15 * d, _v.z + az * d, 0.12 + 0.03 * d, 0.5 * (1 - b / 4) * lvl * dayK, i * 7 + b, this.coreCol)) return;
        this.counts.halos++;
      }
    }
  }

  /** Rig abbauen */
  dispose() { this.disarm(); }

  /** Prüfen: Zahlen für QA-Skripte */
  stats() {
    const c = this.counts;
    return {
      armed: this.armed, emitters: this.emitters.length, links: this.links.length, level: this.level, arcDist: this.arcDist, loop: !!this.loop, doused: this.doused,
      flames: c.flames, halos: c.halos, balls: c.balls, edges: c.edges, rails: c.rails, fired: c.fired, trophy: !!this.trophyObj,
      muzzles: this.cos.muzzles.length, ribbonsPool: aaaVfx().ribbons.stats.last, boltsPool: aaaVfx().bolts.stats.alive,
    };
  }
}

/** Schleife starten, sobald ihr Puffer bereit ist (sonst Laden anstoßen) */
function startReady(id: string, o: { vol: number; organic: boolean; pos: { x: number; y: number; z: number }; prio: number }): BankVoice | null {
  if (!bank.ready(id)) {
    // prozedurale Klänge werden angelegt (nie geladen), Aufnahmen geladen
    if (id.startsWith('fx.')) registerShipFxSounds([id as ShipFxSoundId]); else void bank.load(id);
    return null;
  }
  o.vol = 0;
  return bank.start(id, o);
}
