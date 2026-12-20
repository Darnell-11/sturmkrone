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
  emberRate: 30,
  mistRate: 3.4,
  smokeRate: 1.8,
  particleNear: 260,
  /** Klangschleifen: Start unter … m, Ende über … m */
  audioIn: 95,
  audioOut: 115,
  // ---- 4.9.8c-8: Ganz-Schiff-Effekte (alles Lichthöfe und kleine Zungen des GlowSystems: +0 Programme)
  /** höchstens so viele Mündungen je Schiff (offene, besetzte Pforten; gleichmäßig verteilt) */
  muzzleMax: 20,
  /** Anker am Unterliek je Segel (Anteil der Segelbreite) */
  footAt: [-0.32, 0, 0.32] as const,
  /** Segel gerafft: nur leises Glimmen (Stärke); gesetzt: voll. Lichthof am Unterliek (m) */
  footFurled: 0.22,
  footSize: 0.26,
  /** Tuch-Leuchten (Emissive-Anteil der Effektfarbe): gerafft / gesetzt */
  sailGlow: [0.025, 0.1] as const,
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
  curtainSmoke: 2.2,
  curtainAsh: 26,
  ghostMist: 2.6,
  goldRain: 30,
  /** Seelen-Irrlichter durch die Takelage, Lichtbänder der Königsglut (Perlen je Band) */
  wisps: 7,
  bands: 7,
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
  clew: 6,
  hem: 9,
  smoke: 1.2,
  furled: 0.45,
  /** Kometenschweif je Segel bei voller Fahrt (ab `tailMin` m/s, voll ab `tailFull`) */
  tail: 7,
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
} as const;

/** Flipbook-Aussehen je Effekt: Atlas und Farbe (linear, > 1 leuchtet) für Segelflammen, Schweif, Mündung, Feuerball, Funken */
export interface FlipLook {
  flame: FlipbookId; flameCol: readonly [number, number, number]; flameK: number;
  smoke: number;
  tail: FlipbookId; tailCol: readonly [number, number, number]; tailDark: boolean;
  muzzle: FlipbookId; muzzleCol: readonly [number, number, number];
  ball: FlipbookId; ballCol: readonly [number, number, number];
  spark: FlipbookId; sparkCol: readonly [number, number, number];
}
export const FLIP_LOOK: Readonly<Record<ShipEffectId, FlipLook>> = {
  hellfire: { flame: 'fire_roar', flameCol: [1.5, 1.2, 0.95], flameK: 1, smoke: 1, tail: 'fire_roar', tailCol: [1.5, 0.85, 0.45], tailDark: false,
    muzzle: 'fire_roar', muzzleCol: [1.6, 1.2, 0.9], ball: 'fire_roar', ballCol: [2.2, 1.6, 1.1], spark: 'ember_burst', sparkCol: [2.4, 1.2, 0.4] },
  ghostfire: { flame: 'ghost_wisp', flameCol: [0.45, 1.9, 1.05], flameK: 1.2, smoke: 0, tail: 'ghost_wisp', tailCol: [0.3, 1.35, 0.8], tailDark: false,
    muzzle: 'ghost_wisp', muzzleCol: [0.6, 2.2, 1.3], ball: 'ghost_wisp', ballCol: [0.8, 2.6, 1.6], spark: 'ember_burst', sparkCol: [0.6, 2.2, 1.2] },
  storm_lightning: { flame: 'lightning_arc', flameCol: [1.3, 1.7, 2.8], flameK: 0.95, smoke: 0, tail: 'lightning_arc', tailCol: [0.9, 1.3, 2.4], tailDark: false,
    muzzle: 'lightning_arc', muzzleCol: [1.6, 2.0, 3.0], ball: 'lightning_arc', ballCol: [2.0, 2.4, 3.4], spark: 'ember_burst', sparkCol: [1.6, 2.0, 3.0] },
  royal_embers: { flame: 'fire_roar', flameCol: [1.7, 1.35, 0.6], flameK: 0.8, smoke: 0, tail: 'ember_burst', tailCol: [2.4, 1.8, 0.6], tailDark: false,
    muzzle: 'fire_roar', muzzleCol: [1.8, 1.4, 0.6], ball: 'fire_roar', ballCol: [2.4, 1.9, 0.9], spark: 'ember_burst', sparkCol: [2.6, 2.0, 0.7] },
  bloodmoon_abyss: { flame: 'fire_roar', flameCol: [1.75, 0.32, 0.4], flameK: 1.05, smoke: 1.8, tail: 'smoke_plume', tailCol: [0.5, 0.5, 0.5], tailDark: true,
    muzzle: 'fire_roar', muzzleCol: [1.8, 0.4, 0.45], ball: 'fire_roar', ballCol: [2.4, 0.6, 0.6], spark: 'ember_burst', sparkCol: [2.2, 0.4, 0.4] },
};

/** Abstands-Faktor der Flipbook-Raten (1 nah, `lodMin` an der Teilchen-Grenze) */
export function flipLod(dist: number): number {
  if (dist <= FLIP_FX.lodNear) return 1;
  const k = (dist - FLIP_FX.lodNear) / Math.max(1, SHIP_FX.particleNear - FLIP_FX.lodNear);
  return Math.max(FLIP_FX.lodMin, 1 - k * (1 - FLIP_FX.lodMin));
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
}

const _v = new Vector3();
const _w = new Vector3();
const _col = new Color();
const _plan = { foot: 0, side: 0, layers: 0 };
const _mini = new Float32Array(7 * 3);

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
  private readonly muzzleE: { e: GlowEmitter; flameK: number }[] = [];
  private readonly flip: FlipLook;
  private readonly fo = flipbookOpts();
  private readonly flipAcc = new Float32Array(6);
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
      this.muzzleE.push({ e, flameK: e.flameK });
    }
    this.footE.length = 0;
    for (const f of this.cos.feet) {
      const e = makeEmitter('torch', 0, 0, 0, { obj: f, size: SHIP_FX.footSize, color: this.fxCol.clone(), owner: this, day: 1, pool: 0 });
      e.drift = this.drift; e.recolor = L.recolor; e.flameK = L.plasma ? 0 : 0.35 * L.flame; e.emberK = 0; e.smokeK = 0; e.haloK = L.haloK * 0.7;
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
    this.sound(st, lvl);
  }

  private r01(): number { this.rnd = (this.rnd * 1103515245 + 12345) & 0x7fffffff; return this.rnd / 0x7fffffff; }

  /**
   * 4.9.8c-11: Flipbook-Effekte je Bild – organische Flammen an Schothörnern und Unterliek (gerefft am gerollten Tuch an der Rah: die Anker
   * hängen am Segel und ziehen mit), Rauch, Kometenschweif hinter den Segeln bei Fahrt, Flämmchen bzw. Blitze an den Mündungen mit Rauch nach
   * achtern entlang der Bordwand. Alles Weltlage (bleibt bei Fahrt zurück), Raten nach Abstand gedrosselt.
   */
  private flipTick(st: ShipFxState, lvl: number) {
    const h = host, fb = flipbooks();
    if (!h) return;
    const F = this.flip, A = this.flipAcc, o = this.fo, dt = st.dt;
    const k = lvl * flipLod(this.arcDist), day = 1 + 0.9 * (1 - Math.min(1, h.night)), ck = k * day;
    const wx = h.windX, wz = h.windZ, fx = Math.sin(st.heading), fz = Math.cos(st.heading), sp = Math.max(0, st.speed);
    const E = this.cos.edges, ns = Math.floor(E.length / 4);
    const sk = FLIP_FX.furled + (1 - FLIP_FX.furled) * this.sailK;
    const fc = F.flameCol;
    if (ns) {
      const sailW = (s: number) => { const p = E[s * 4].parent; return (p?.userData.sw as number | undefined) ?? 6; };
      // Flammen an den Schothörnern (Ecken des Unterlieks)
      A[0] += dt * FLIP_FX.clew * ns * k * sk;
      while (A[0] >= 1) {
        A[0] -= 1;
        const s = Math.min(ns - 1, (this.r01() * ns) | 0), c = this.r01() < 0.5 ? 0 : 1;
        E[s * 4 + c].getWorldPosition(_v);
        const sz = Math.max(1, Math.min(4.2, sailW(s) * 0.21)) * F.flameK * (0.8 + 0.4 * this.r01());
        o.blend = 'add'; o.grow = 1.25; o.lift = 1.4; o.drag = 0.6; o.spin = 0; o.frame = -1;
        fb.spawn(F.flame, _v.x + (this.r01() - 0.5) * 0.3, _v.y - 0.05 + sz * 0.3, _v.z + (this.r01() - 0.5) * 0.3, wx * 0.3, 0.9 + this.r01() * 0.6, wz * 0.3,
          sz, fc[0] * ck, fc[1] * ck, fc[2] * ck, 0.55 + this.r01() * 0.35, 0, o);
      }
      // Flammen entlang des Unterlieks (Saum)
      A[1] += dt * FLIP_FX.hem * ns * k * sk;
      while (A[1] >= 1) {
        A[1] -= 1;
        const s = Math.min(ns - 1, (this.r01() * ns) | 0), u = 0.12 + 0.76 * this.r01();
        E[s * 4].getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w); _v.lerp(_w, u);
        const sz = Math.max(0.8, Math.min(3, sailW(s) * 0.15)) * F.flameK * (0.75 + 0.5 * this.r01());
        o.blend = 'add'; o.grow = 1.2; o.lift = 1.2; o.drag = 0.6; o.spin = 0; o.frame = -1;
        fb.spawn(F.flame, _v.x, _v.y + sz * 0.3, _v.z, wx * 0.3, 0.7 + this.r01() * 0.5, wz * 0.3, sz, fc[0] * ck, fc[1] * ck, fc[2] * ck, 0.5 + this.r01() * 0.3, 0, o);
      }
      // Rauch über dem Saum (abdunkelnd)
      if (F.smoke > 0) {
        A[2] += dt * FLIP_FX.smoke * F.smoke * ns * k * sk;
        while (A[2] >= 1) {
          A[2] -= 1;
          const s = Math.min(ns - 1, (this.r01() * ns) | 0), u = this.r01();
          E[s * 4].getWorldPosition(_v); E[s * 4 + 1].getWorldPosition(_w); _v.lerp(_w, u);
          const sz = Math.max(1.5, Math.min(5, sailW(s) * 0.26));
          const d = FLIP_FX.smokeDark * k;
          o.blend = 'dark'; o.grow = 2.6; o.lift = 0.5; o.drag = 0.45; o.spin = (this.r01() - 0.5) * 0.6; o.frame = -1;
          fb.spawn('smoke_plume', _v.x, _v.y + 0.8, _v.z, wx * 0.5, 0.9, wz * 0.5, sz, d, d, d, 2.2 + this.r01() * 0.8, 0, o);
        }
      }
      // Kometenschweif: hinter Seitenlieken und Schothörnern, gestreckt entlang der Bahn
      const tk = Math.max(0, Math.min(1, (sp - FLIP_FX.tailMin) / (FLIP_FX.tailFull - FLIP_FX.tailMin)));
      if (tk > 0) {
        A[3] += dt * FLIP_FX.tail * ns * k * tk * sk;
        while (A[3] >= 1) {
          A[3] -= 1;
          const s = Math.min(ns - 1, (this.r01() * ns) | 0), c = (this.r01() * 4) | 0;
          E[s * 4 + c].getWorldPosition(_v);
          const sz = Math.max(0.9, Math.min(3.4, sailW(s) * 0.16)) * (0.8 + 0.4 * this.r01());
          const back = sp * (0.25 + 0.15 * this.r01());
          const tc = F.tailCol, dark = F.tailDark, m = dark ? FLIP_FX.smokeDark * k : ck * 0.85;
          o.blend = dark ? 'dark' : 'add'; o.grow = dark ? 2.2 : 1.5; o.lift = dark ? 0.3 : 0.6; o.drag = 0.8; o.spin = 0; o.frame = F.tail === 'ember_burst' ? 6 : -1;
          fb.spawn(F.tail, _v.x, _v.y, _v.z, -fx * back + wx * 0.3, 0.15, -fz * back + wz * 0.3, sz, tc[0] * m, tc[1] * m, tc[2] * m, 0.9 + this.r01() * 0.5, dark ? 0 : 1.4, o);
          if (dark && this.r01() < 0.5) {
            // Blutmond: blutrote Schleier im Rauch
            const fc2 = F.flameCol;
            o.blend = 'add'; o.grow = 1.4; o.lift = 0.6; o.drag = 0.8; o.frame = -1;
            fb.spawn('ghost_wisp', _v.x, _v.y, _v.z, -fx * back, 0.2, -fz * back, sz * 0.9, fc2[0] * ck * 0.6, fc2[1] * ck * 0.6, fc2[2] * ck * 0.6, 1, 1.2, o);
          }
        }
      }
    }
    // Mündungen: Flämmchen bzw. Blitze nach außen, Rauch nach achtern entlang der Bordwand
    const M = this.cos.muzzles;
    if (M.length) {
      const mc = F.muzzleCol, rx = Math.cos(st.heading), rz = -Math.sin(st.heading);
      A[4] += dt * FLIP_FX.muzzle * M.length * k;
      A[5] += dt * FLIP_FX.muzzleSmoke * M.length * k;
      while (A[4] >= 1 || A[5] >= 1) {
        const fire = A[4] >= 1;
        if (fire) A[4] -= 1; else A[5] -= 1;
        const m = M[Math.min(M.length - 1, (this.r01() * M.length) | 0)];
        m.getWorldPosition(_v);
        const sd = Math.abs(m.position.x) < 0.6 ? 0 : Math.sign(m.position.x);
        const ox = sd ? rx * sd : fx, oz = sd ? rz * sd : fz;
        if (fire) {
          const lightning = F.muzzle === 'lightning_arc';
          o.blend = 'add'; o.grow = 1.3; o.lift = lightning ? 0 : 1.1; o.drag = 1.5; o.spin = lightning ? (this.r01() - 0.5) * 4 : 0; o.frame = -1;
          fb.spawn(F.muzzle, _v.x + ox * 0.05, _v.y + 0.05, _v.z + oz * 0.05, ox * 1.1 - fx * 0.3, lightning ? 0 : 0.5, oz * 1.1 - fz * 0.3,
            lightning ? 0.7 : 0.5, mc[0] * ck, mc[1] * ck, mc[2] * ck, lightning ? 0.14 : 0.3 + this.r01() * 0.15, lightning ? 0 : 0.5, o);
        } else {
          const d = FLIP_FX.smokeDark * 0.8 * k;
          o.blend = 'dark'; o.grow = 2.6; o.lift = 0.25; o.drag = 0.35; o.spin = (this.r01() - 0.5) * 0.5; o.frame = -1;
          fb.spawn('smoke_plume', _v.x + ox * 0.15, _v.y + 0.1, _v.z + oz * 0.15, -fx * 0.9 + ox * 0.3 + wx * 0.2, 0.3, -fz * 0.9 + oz * 0.3 + wz * 0.2,
            0.65, d, d, d, 1.6 + this.r01() * 0.6, 0, o);
        }
      }
    }
  }

  /** 4.9.8c-11: Feuerball, Funkenstoß und Rauchwolke eines Schusses (Flipbooks; ohne Atlas still) */
  private flipShot(x: number, y: number, z: number, dx: number, dz: number) {
    const fb = flipbooks(), h = host;
    if (!fb.ready || !h) return;
    const F = this.flip, o = this.fo, day = 1 + 0.9 * (1 - Math.min(1, h.night)), lvl = this.level;
    const bc = F.ballCol, sc = F.sparkCol, k = lvl * day;
    o.blend = 'add'; o.grow = 2.1; o.lift = 1.2; o.drag = 3.2; o.spin = 0; o.frame = -1;
    fb.spawn(F.ball, x + dx * 0.4, y, z + dz * 0.4, dx * 9 - this.drift.x * 0.3, 0.6, dz * 9 - this.drift.z * 0.3, 1.7, bc[0] * k, bc[1] * k, bc[2] * k, 0.42, 0.4, o);
    o.grow = 1.6; o.lift = 0.4; o.drag = 2.4; o.frame = 0;
    fb.spawn(F.spark, x + dx * 0.8, y, z + dz * 0.8, dx * 5, 0.3, dz * 5, 2.6, sc[0] * k, sc[1] * k, sc[2] * k, 0.6, 0, o);
    for (let i = 0; i < 3; i++) {
      const d = FLIP_FX.smokeDark * 1.15 * lvl, v = 2.5 + i * 1.6 + this.r01();
      o.blend = 'dark'; o.grow = 3.2; o.lift = 0.45; o.drag = 1.1; o.spin = (this.r01() - 0.5) * 0.5; o.frame = -1;
      fb.spawn('smoke_plume', x + dx * (0.8 + i * 0.6), y + 0.1, z + dz * (0.8 + i * 0.6), dx * v, 0.35 + this.r01() * 0.3, dz * v, 1.5 + i * 0.35, d, d, d, 2.4 + this.r01(), 0, o);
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
        host?.arc(k.pts, k.np, SHIP_FX.arcWidth * (1 + Math.min(3, this.arcDist / 120)), SHIP_FX.arcJitterS * 1.3, this.fxCol, !lite);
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
        if (api.halo(x, y, z, 0.55, 0.16 * lvl * dayK, seed + 1, col)) C.halos++;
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
        host.arc(_mini, np, 0.08, 0.09, this.fxCol, false);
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
    host.arc(_mini, np, 0.11, 0.1, this.fxCol, api.quality >= 1);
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
        if (!api.halo(x, y, z, k ? 0.17 - 0.03 * k : 0.28, (k ? 0.55 - 0.12 * k : 1.05) * lvl * dayK * fade, w * 11 + k, k ? this.fxCol : this.coreCol)) return;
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
        if (!api.halo(_v.x + ax * d, _v.y - 0.5 - 0.22 * d + 0.3 * Math.sin(t * 2 + b + m), _v.z + az * d, 0.32 + 0.07 * d, 0.6 * (1 - b / SHIP_FX.bands) * lvl * dayK, m * 13 + b, b % 2 ? this.fxCol : this.coreCol)) return;
        this.counts.halos++;
      }
    }
    for (let i = 1; i < F.length; i += nf * 2) {
      F[i].getWorldPosition(_v);
      for (let b = 0; b < 4; b++) {
        const d = (b + ((t * 1.6 + i * 0.21) % 1)) * 1.8;
        if (!api.halo(_v.x + ax * d, _v.y - 0.15 * d, _v.z + az * d, 0.22 + 0.05 * d, 0.5 * (1 - b / 4) * lvl * dayK, i * 7 + b, this.coreCol)) return;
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
