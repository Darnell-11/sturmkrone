import type { IslandShape } from './ocean';
import { BRIDGE_CLEARANCE, BRIDGE_STEP, frameCoords, frameHeight, makeFrame, setFrame, spanLength, type Anchor, type BridgeDef, type BridgeFrame } from './docking';
import { clamp01 } from '../core/mathUtil';
import { SpatialGrid } from './worldGrid';
import { ROOF, roofHeight, roofWall, type Roof } from './roofFields';
import { lowerHalfAt, type LowerDeck } from '../data/shipSockets';

/** Ein Hügel: Mitte (Welt), Radius und Höhenfaktor (Kuppe = Halbkugel, in der Höhe gestaucht) */
export interface Hill { x: number; z: number; r: number; h: number }

/**
 * Ebene Standfläche unter einem Bau (Welt): rechteckig (hw, hd, yaw) mit weichem Übergang `blend` ins Gelände. Das Gelände steigt oder
 * fällt zur Standfläche hin; innerhalb ist es genau auf Höhe `y` (Mittel der Grundfläche vor dem Einebnen). Kein Haus versinkt mehr im Hang
 * und keines hängt in der Luft; Wege, Zäune und Pflanzen davor folgen dem eingeebneten Gelände.
 */
export interface Pad { x: number; z: number; hw: number; hd: number; yaw: number; blend: number; y: number; r2: number; round?: boolean }

/**
 * Laufdeck (4.4A): begehbare Fläche ÜBER dem Gelände, die nur die Laufhöhe ändert, nicht das Geländenetz – das Deck einer freistehenden Brücke
 * über einer ausgehobenen Spalte. Rechteck (Welt) mit Drehung wie ein Bau (Länge entlang der lokalen z-Achse), Höhe von y0 (Ende −z) bis y1 (Ende +z).
 */
export interface Deck { x: number; z: number; hw: number; hl: number; yaw: number; y0: number; y1: number; r2: number }

/** Deckhöhe an einem Punkt oder −∞ (außerhalb) */
export function deckHeight(d: Deck, x: number, z: number): number {
  const dx = x - d.x, dz = z - d.z;
  if (dx * dx + dz * dz > d.r2) return -Infinity;
  const c = Math.cos(d.yaw), s = Math.sin(d.yaw);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  if (Math.abs(lx) > d.hw || Math.abs(lz) > d.hl) return -Infinity;
  return d.y0 + (d.y1 - d.y0) * ((lz / d.hl) * 0.5 + 0.5);
}

/** Hügelform 0 … 1 (t = Abstand / Radius): weich auslaufend statt Halbkugel – keine Kante am Hügelfuß */
export function hillProfile(t: number): number {
  return t >= 1 ? 0 : Math.pow(1 - t * t, 1.6);
}

/**
 * Begehbare Insel. Sichtbares Gelände und Laufhöhe kommen aus genau diesen Werten (keine Abweichung mehr):
 * flaches Strandplateau bis zur Küstenlinie, danach fällt der Strand gleichmäßig bis 1,25 × Küstenradius ins Meer.
 */
export interface WalkIsland extends IslandShape {
  /** Höhe des Strandplateaus und Fuß der Hügel */
  beachY: number;
  hillY: number;
  /** Küstenlinie: Radius × (1 + Σ a·sin(f·Winkel + p)) */
  coast: { a: number; f: number; p: number }[];
  hills: Hill[];
  /** Breite der Strandböschung als Anteil des Küstenradius (shelfOf) */
  shelf: number;
  /** Hindernisse in Weltkoordinaten: rund (r) oder gedrehter Quader (hw, hd, yaw; r = umschließender Radius) */
  blockers: Blocker[];
  /** Sanftes Bodenrelief (Meter Ausschlag) und Startwert: Wiesen rollen, Sand liegt in Dünen; an der Wasserlinie läuft es auf 0 aus */
  reliefAmp?: number;
  reliefSeed?: number;
  /** Straßen und Wege (Weltkoordinaten): Bewohner spazieren darauf statt quer durch Häuser */
  walkways?: { pts: [number, number][]; w: number }[];
  /** 6.0: Lavaströme, Glutseen (geschlossener Zug) und Glutspalten der Vulkaninseln, Inselkoordinaten, `w` = halbe Breite: die Ortskarte zeichnet sie */
  lava?: { pts: [number, number][]; w: number; pool?: boolean }[];
  /** 6.0: Boden für die Ortskarte (Inselkoordinaten): `turf` = Wiesen-Anteil je Rasterpunkt (über 0 Wiese, Zeile = z), `trails` = Mittellinien der Trampelpfade */
  turf?: { n: number; x0: number; cell: number; v: Int8Array };
  trails?: [number, number][][];
  /** Dicke der Wiesendecke über dem Grundgelände (Inselkoordinaten): wer auf der Wiese steht, steht auf ihr, nicht 15 bis 19 cm darin */
  lift?: (lx: number, lz: number) => number;
  /** Eingeebnete Standflächen (Welt) unter Bauten; Gelände-Mesh wird nach dem Aufbau der Insel nachgeführt */
  pads?: Pad[];
  /**
   * Standfläche anmelden: Mitte (Welt), Breite, Tiefe, Drehung, Übergangsbreite; gibt die Höhe der Fläche zurück (setzt die Welt). `fixedY`: feste Höhe statt
   * des Mittels der Grundfläche (Sohle einer Spalte, 4.3.6).
   */
  addPad?: (x: number, z: number, w: number, d: number, yaw: number, blend?: number, round?: boolean, fixedY?: number) => number;
  /** Laufdecks (Welt): Brücken über ausgehobenen Spalten; zählen nur für die Laufhöhe, nie für das Geländenetz */
  decks?: Deck[];
  /**
   * 4.6H: begehbare Dächer, Wehrgänge und Zinnen der Bauten (Welt, `world/roofFields.ts`). Zählen nur für Läufer mit Höhenhinweis
   * (Spielfigur): Gegner, Kamera und Effekte sehen weiter den Boden.
   */
  roofs?: Roof[];
  /**
   * 4.9.6e: eigenes Höhenfeld der Insel (Inselkoordinaten, Meter; −∞ = offenes Wasser). Ersetzt Plateau, Hügel, Relief, Einebnungen und
   * Wiesendecke: Großinseln mit gebackener Topografie (Ankerglück) liefern Gelände und Laufhöhe aus derselben Tabelle.
   */
  field?: (lx: number, lz: number) => number;
  /** 6.0: dasselbe Höhenfeld ohne die Einebnungen der Bauten (nur während des Aufbaus: Uferhöhen der Brücken und Mauerkronen) */
  fieldRaw?: (lx: number, lz: number) => number;
}

/** 4.9.6e: Küste als Tabelle statt als Sinus-Summe – das Feld hängt an der (leeren) Küstenliste: Faktor je Richtung, `n` Stufen ab −π */
export type CoastLut = WalkIsland['coast'] & { lut?: Float32Array };

/** Küstenfaktor aus einer Tabelle (linear zwischen den Stufen) */
export function coastLutK(L: Float32Array, a: number): number {
  const n = L.length;
  let f = ((a + Math.PI) / (Math.PI * 2)) * n;
  f -= Math.floor(f / n) * n;
  const i = Math.floor(f), t = f - i;
  return L[i] + (L[i + 1 < n ? i + 1 : 0] - L[i]) * t;
}

function vnoise(x: number, z: number, seed: number): number {
  const h = (i: number, j: number) => {
    let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x), j = Math.floor(z);
  let fx = x - i, fz = z - j;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return (h(i, j) * (1 - fx) + h(i + 1, j) * fx) * (1 - fz) + (h(i, j + 1) * (1 - fx) + h(i + 1, j + 1) * fx) * fz;
}

/** Bodenrelief an einem Punkt in Inselkoordinaten (−amp … +amp): große Wellen, mittlere Hügelchen, kleine Buckel */
export function reliefAt(i: WalkIsland, lx: number, lz: number): number {
  const amp = i.reliefAmp ?? 0;
  if (amp <= 0) return 0;
  const sd = i.reliefSeed ?? 1;
  const n = (vnoise(lx / 44, lz / 44, sd) - 0.5) + (vnoise(lx / 15, lz / 15, sd + 3) - 0.5) * 0.55 + (vnoise(lx / 5.2, lz / 5.2, sd + 7) - 0.5) * 0.16;
  return n * 2 * amp;
}

/**
 * Breite der Strandböschung als Anteil des Küstenradius. Bis 2.9.27 überall 25 % – bei kleinen Inseln 7–25 m, beim Festland
 * aber über 70 m: Das Wasser begann erst 30 m hinter der Küste, Stege lagen auf dem Trockenen und Schiffe kamen nicht nah
 * genug heran, um anzulegen. Jetzt höchstens 22 m (kleine Inseln bleiben wie bisher).
 */
export function shelfOf(r: number): number { return Math.min(0.25, 22 / r); }
/** Die Wasserlinie liegt auf der Böschung bei diesem Anteil ihrer Breite (Plateau 1,3 m, Böschung 3 m hinab) */
export const WATERLINE = 1.3 / 3;

/**
 * Kollider eines festen Objekts: Kreis oder gedrehtes Rechteck (Häuser, Mauern, Zäune, Stände, Karren).
 * 4.6H: `top` = Traufe (Welt-y) eines Baus mit Dachfeld – darüber sperrt der Kollider nicht mehr (Läufer mit Höhenhinweis stehen auf dem Dach).
 */
export interface Blocker {
  x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number; top?: number;
  /**
   * 4.7C: niedriges Hindernis (Zaun, Trockenmauer, Fass, Kiste, Heu): Höhe über seinem Boden (m). Beim ersten Gebrauch wird daraus `top`
   * (Weltkoordinate) – wer im Sprung darüber ist, kommt hinüber.
   */
  low?: number;
  /** 4.9.6e: Oberkante für die Kamera (Welt): Bauten der Großinsel kennen ihre Traufe, statt 4,5/9 m zu schätzen */
  camTop?: number;
  /**
   * 4.9.6e-Fix: Radius für die Kamera (m), wenn der sichtbare Körper breiter ist als der Kollider der Füße (Felsblöcke: die Füße stoßen am
   * Fuß des Blocks an, der Fels selbst wölbt sich weiter heraus – die Kamera stand sonst im Fels)
   */
  camR?: number;
  /** 6.0: Name des Bausteins, zu dem der Kollider gehört (`klippe_a`, `haus_b`, `trockenmauer` …) – die Ortskarte zeichnet danach Fels, Mauer oder Haus */
  part?: string;
}

/**
 * Rechteck-Kollider für ein Objekt bei (x, z) mit Drehung yaw (wie rotation.y). Breite w entlang der lokalen x-Achse,
 * Tiefe d entlang z; ox/oz verschieben die Mitte im Objektraum (z. B. Kistenstapel mit Fass daneben).
 */
export function boxBlocker(x: number, z: number, w: number, d: number, yaw: number, ox = 0, oz = 0): Blocker {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return { x: x + ox * c + oz * s, z: z - ox * s + oz * c, r: Math.hypot(w, d) / 2, hw: w / 2, hd: d / 2, yaw };
}

/** Punkt im Rechteck-Kollider (mit Rand m)? */
export function inBox(b: Blocker, x: number, z: number, m = 0) {
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  const dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * c - dz * s) <= (b.hw ?? 0) + m && Math.abs(dx * s + dz * c) <= (b.hd ?? 0) + m;
}

/** Küstenfaktor in einer Richtung (Winkel wie atan2(z, x)) */
export function coastK(c: WalkIsland['coast'], a: number): number {
  const L = (c as CoastLut).lut;
  if (L) return coastLutK(L, a);
  let k = 1;
  for (const w of c) k += w.a * Math.sin(w.f * a + w.p);
  return k;
}

/** Größter Küstenfaktor (für grobe Abstandsprüfungen) */
export function coastMax(c: WalkIsland['coast']): number {
  let m = 0;
  for (let i = 0; i < 64; i++) m = Math.max(m, coastK(c, (i / 64) * Math.PI * 2));
  return m;
}

/**
 * Würfelt die Form einer Insel aus: rund, langgezogen, gelappt oder sichelförmig, mit 1–3 Hügeln.
 * rnd liefert Zufall aus dem Inselnamen; simple = Stadt, Häfen, Leuchttürme, Vulkane (Bauten um die Mitte).
 */
export function makeIslandShape(r: number, hill: number, rnd: () => number, simple: boolean): { coast: WalkIsland['coast']; hills: { x: number; z: number; r: number; h: number }[] } {
  const p = () => rnd() * Math.PI * 2;
  const coast: WalkIsland['coast'] = [
    { a: 0.035, f: 3, p: p() }, { a: 0.02, f: 7, p: p() }, { a: 0.01, f: 13, p: p() },
  ];
  if (simple) return { coast, hills: [{ x: 0, z: 0, r: r * 0.75, h: hill }] };
  const type = rnd();
  if (type < 0.3) coast.push({ a: 0.16 + rnd() * 0.12, f: 2, p: p() });                       // langgezogen
  else if (type < 0.55) coast.push({ a: 0.1 + rnd() * 0.06, f: 3, p: p() }, { a: 0.05, f: 5, p: p() }); // gelappt mit Buchten
  else if (type < 0.75) coast.push({ a: 0.16 + rnd() * 0.08, f: 1, p: p() }, { a: 0.08, f: 2, p: p() }); // sichelförmig, eine Seite weit
  else coast.push({ a: 0.05 + rnd() * 0.04, f: 4, p: p() });                                   // fast rund, viele kleine Buchten
  // Hügel: dort, wo die Insel am weitesten reicht, damit sie die Form betonen
  const n = 1 + Math.floor(rnd() * 3);
  const hills: { x: number; z: number; r: number; h: number }[] = [];
  const angles = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).sort((a1, a2) => coastK(coast, a2) - coastK(coast, a1));
  for (let i = 0; i < n; i++) {
    const a = i === 0 ? angles[0] + (rnd() - 0.5) * 0.6 : angles[Math.floor(rnd() * 12)] + (rnd() - 0.5) * 0.8;
    const edge = r * coastK(coast, a);
    const d = edge * (i === 0 ? 0.15 + rnd() * 0.25 : 0.35 + rnd() * 0.25);
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d;
    let hr = r * (i === 0 ? 0.42 + rnd() * 0.2 : 0.2 + rnd() * 0.16);
    // so lange verkleinern, bis der Hügel ganz auf dem Strandplateau liegt
    for (let t = 0; t < 12; t++) {
      let ok = true;
      for (let k = 0; k < 24 && ok; k++) {
        const b = (k / 24) * Math.PI * 2;
        const px = cx + Math.cos(b) * hr, pz = cz + Math.sin(b) * hr;
        if (Math.hypot(px, pz) > r * coastK(coast, Math.atan2(pz, px)) * 0.9) ok = false;
      }
      if (ok) break;
      hr *= 0.88;
    }
    hills.push({ x: cx, z: cz, r: hr, h: hill * (i === 0 ? 0.8 + rnd() * 0.7 : 0.6 + rnd() * 0.9) });
  }
  return { coast, hills };
}

/**
 * Vorgegebene Hügel (Inselkoordinaten) an die Küste anpassen: jeder Hügel wird so weit verkleinert,
 * bis er ganz auf dem Strandplateau liegt (sonst ragte sein Fuß über die Wasserlinie hinaus).
 */
export function fitHills(r: number, coast: WalkIsland['coast'], hills: Hill[]): Hill[] {
  return hills.map((h) => {
    let hr = h.r;
    for (let t = 0; t < 24; t++) {
      let ok = true;
      for (let k = 0; k < 24 && ok; k++) {
        const b = (k / 24) * Math.PI * 2;
        const px = h.x + Math.cos(b) * hr, pz = h.z + Math.sin(b) * hr;
        if (Math.hypot(px, pz) > r * coastK(coast, Math.atan2(pz, px)) * 0.92) ok = false;
      }
      if (ok) break;
      hr *= 0.92;
    }
    return { ...h, r: hr };
  });
}

/** Steg als Strecke a → b mit halber Breite hw; y = Höhe der Bohlen (Oberkante). Begehbar bis zur Spitze, Schiffe legen seitlich an. */
export interface Pier { ax: number; az: number; bx: number; bz: number; hw: number; y: number; /** Kennung (vergibt die Welt nach dem Aufbau: `pier-<n>`) */ id?: string }

/**
 * Etwas Begehbares: Insel, Schiffsdeck oder ihr Verbund (`CompositeGround`). Der Höhenhinweis `y` (Höhe des Läufers) ist optional:
 * Wo mehrere Flächen übereinanderliegen (Gangway über dem Steg), entscheidet er, auf welcher der Läufer steht.
 */
export interface Ground {
  height(x: number, z: number, y?: number): number;
  /**
   * Position außerhalb aller Hindernisse. 4.7C: `free` = freier Läufer (die Spielfigur): keine unsichtbaren Grenzen – Strand, Kaimauer,
   * Stegkante und (im Sprung über der Reling) das Schiffsdeck halten ihn nicht; Wände, Häuser, Felsen und hohe Mauern schon.
   */
  constrain(x: number, z: number, radius?: number, y?: number, free?: boolean): { x: number; z: number };
  /** Nur im Verbund: Lage auf einer Leiter (Anteil t, 0 = Fuß) und ihre Raumlänge, für Läufer, die klettern */
  ladderAt?(id: string, t: number, out: { x: number; y: number; z: number }): boolean;
  ladderLength?(id: string): number;
}

/** Achterdeck mit Treppen (Schiffskoordinaten, Höhen relativ zum Hauptdeck) */
export interface QuarterDeck {
  z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number; flare?: number;
  /** Halbe Breite der Kajütentür in der Vorderwand des Achterkastells (Tür bei x = 0) */
  doorHalf?: number;
  /** Innenraum der Kapitänskajüte unter dem Achterdeck: hintere und vordere Innenkante (z) */
  cabin?: { zA: number; zB: number };
}

/** Vordeck mit zwei geraden Treppen an der Rückwand (z0 = Rückkante, z1 = Spitze) */
export interface ForeDeck { z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number }

/** Dünne feste Wand im Schiffsraum (Mitte, halbe Ausdehnung) */
export interface DeckWall {
  cx: number; cz: number; hx: number; hz: number;
  /** Möbel der Kajüte: nur im Innenraum fest */
  cabin?: boolean;
  /** Vorderwand mit Treppenlücken: immer fest */
  edge?: boolean;
  /** Wand über der Kajütentür: fest nur auf dem Achterdeck (oben), damit man dort nicht durch die Türlücke fällt */
  door?: boolean;
  /** 4.9.8c-1: Luke zum Unterdeck – Treppenwangen (Hauptdeck und Unterdeck), Süll am Lukenende (nur Hauptdeck), ganze Luke für die Deck-Crew */
  hatch?: 'cheek' | 'coaming' | 'back' | 'crew' | 'pillar';
}

/** 4.9.8c-1: Schiffsraum-Lage eines Läufers (x/z im Kursrahmen des Schiffs, y über dem Hauptdeck in Schiffskoordinaten) */
export interface DeckLocal { lx: number; ly: number; lz: number }

// 4.9.8c-1: Rechenplätze der Schiffsraum-Umrechnung (nichts Neues je Aufruf)
const _dl = { lx: 0, lz: 0 };
const _dw = { x: 0, y: 0, z: 0 };
const _dl3: DeckLocal = { lx: 0, ly: 0, lz: 0 };
const _fm = new Float64Array(16);

/**
 * Deck eines Schiffs: Hauptdeck, Achterdeck (nur über die Treppen erreichbar) und die Treppenrampen. Höhe und Kollision folgen
 * dem Modell: Die Vorderwand des Achterkastells ist eine feste Wand mit Öffnungen genau an den Treppen, die Treppen haben
 * seitlich Wangen. Man läuft also wirklich hinauf und hinunter, ohne Sprung oder Verschiebung.
 */
export class DeckGround implements Ground {
  private walls: DeckWall[] = [];
  /**
   * Zone für Läufer OHNE Höhenangabe (Deck-Crew bei der Arbeit): 0 Hauptdeck, 1 Achterdeck (oben), 2 Kapitänskajüte; −1 = noch unbekannt.
   * Läufer MIT Höhenangabe (Spielfigur, Offiziere, Trupps, Gegner) bekommen ihre Zone je Aufruf aus ihrer eigenen Höhe (`zoneOf`): früher
   * teilten sich alle Läufer diesen einen Zustand, und wer übers Hauptdeck oder durch die Kajütentür lief, ließ die Figur oben am Steuerrad in
   * die Kajüte fallen (4.4.1).
   */
  private zone = -1;
  /** Zone der Spielfigur (Kamera, Kajütendach); gesetzt über `notePlayer` */
  private playerZone = 0;

  constructor(private ship: { entityId?: string; x: number; z: number; heading: number; cls: { L: number }; deckMat?(): { elements: ArrayLike<number> }; seaReady?: boolean; model: { deckY: number; group: { position: { y: number }; matrixWorld: { elements: ArrayLike<number> }; updateMatrixWorld(force?: boolean): void; matrix?: { elements: ArrayLike<number> }; updateMatrix?(): void }; halfWidth(z: number): number; quarter?: QuarterDeck; fore?: ForeDeck | null; blockers?: DeckWall[]; cabinRoof?: { visible: boolean }; lower?: LowerDeck | null; gm?: object | null } }) {
    ship.model.group.updateMatrixWorld(true);
    // feste Aufbauten (Masten, Luke, Fässer, Möbel, Vorderkastell) sind Hindernisse
    for (const b of ship.model.blockers ?? []) this.walls.push(b);
    // 4.9.8c-1: offene Luke mit Treppe ins Unterdeck – Wangen längs der Treppe, Süll am unteren Ende auf dem Hauptdeck, für die Deck-Crew die ganze Luke
    const lo = ship.model.lower;
    if (lo) {
      const st = lo.stair, run = st.zTop - st.zBot, mz = (st.zTop + st.zBot) / 2;
      for (const e of [-1, 1]) this.walls.push({ cx: st.x + e * (st.w / 2 + 0.04), cz: mz, hx: 0.06, hz: run / 2, hatch: 'cheek' });
      this.walls.push({ cx: st.x, cz: st.zBot - 0.04, hx: st.w / 2 + 0.1, hz: 0.07, hatch: 'coaming' });
      // Rückseite der Treppe im Unterdeck (unter dem oberen Ende): sonst stiege man dort von unten auf die Rampe
      this.walls.push({ cx: st.x, cz: st.zTop + 0.04, hx: st.w / 2 + 0.1, hz: 0.07, hatch: 'back' });
      this.walls.push({ cx: st.x, cz: mz, hx: st.w / 2 + 0.1, hz: run / 2 + 0.05, hatch: 'crew' });
      for (const p of lo.pillars ?? []) this.walls.push({ cx: p.x, cz: p.z, hx: p.r, hz: p.r, hatch: 'pillar' });
      for (const b of lo.boxes ?? []) this.walls.push({ cx: b.cx, cz: b.cz, hx: b.hx, hz: b.hz, hatch: 'pillar' });
    }
    const q = ship.model.quarter;
    if (!q) return;
    const big = ship.cls.L;
    // Öffnungen in der Vorderwand: die Treppen und die Kajütentür (ohne die Tür blieb die Kajüte vom Hauptdeck aus unerreichbar;
    // auf dem Achterdeck schließt die Türwand unten die Lücke wieder gegen den Absturz)
    const gaps = [...q.stairX.map((x) => [x - q.stairW / 2, x + q.stairW / 2]), ...(q.cabin ? [[-(q.doorHalf ?? 0.6), q.doorHalf ?? 0.6]] : [])].sort((a, b) => a[0] - b[0]);
    // Vorderwand des Achterkastells mit Öffnungen an den Treppen
    let cur = -big;
    for (const g of gaps) { if (g[0] > cur) this.walls.push({ cx: (cur + g[0]) / 2, cz: q.z1, hx: (g[0] - cur) / 2, hz: 0.07, edge: true }); cur = g[1]; }
    if (big > cur) this.walls.push({ cx: (cur + big) / 2, cz: q.z1, hx: (big - cur) / 2, hz: 0.07, edge: true });
    // Türlücke: auf dem Achterdeck zu (Absturzkante), vom Hauptdeck aus offen
    if (q.cabin) this.walls.push({ cx: 0, cz: q.z1, hx: q.doorHalf ?? 0.6, hz: 0.07, door: true });
    // Wangen der Treppen (bei geschwungenen Treppen als Kette kurzer Stücke entlang der Kurve)
    const fl = q.flare ?? 0;
    for (const sx of q.stairX) {
      for (const e of [-1, 1]) {
        if (fl <= 0) { this.walls.push({ cx: sx + e * (q.stairW / 2 + 0.04), cz: q.z1 + q.stairLen / 2, hx: 0.06, hz: q.stairLen / 2 }); continue; }
        const S = 18;
        let prev: { x: number; z: number } | null = null;
        for (let j = 0; j <= S; j++) {
          const t = j / S, N = this.stairN(sx, t), o = e * (q.stairW / 2 + 0.04);
          const pt = { x: this.stairCx(sx, t) + N.nx * o, z: q.z1 + q.stairLen * (1 - t) + N.nz * o };
          if (prev) this.walls.push({ cx: (pt.x + prev.x) / 2, cz: (pt.z + prev.z) / 2, hx: Math.abs(pt.x - prev.x) / 2 + 0.06, hz: Math.abs(pt.z - prev.z) / 2 + 0.06 });
          prev = pt;
        }
      }
    }
  }

  /** Mittellinie einer Treppe bei t (0 unten … 1 oben); geschwungene Treppen schwingen unten nach außen */
  private stairCx(sx: number, t: number) {
    const f = this.ship.model.quarter?.flare ?? 0;
    return sx + Math.sign(sx) * f * (1 - t) * (1 - t);
  }

  /** Querrichtung (x/z) senkrecht zur Lauflinie bei t; nx ist zugleich der Kosinus der Schräge */
  private stairN(sx: number, t: number) {
    const q = this.ship.model.quarter!;
    const f = q.flare ?? 0;
    const dx = -2 * Math.sign(sx) * f * (1 - t), dz = -q.stairLen, l = Math.hypot(dx, dz);
    return { nx: -dz / l, nz: dx / l };
  }

  /** Weltpunkt (x, z) → Schiffs-x/z auf Höhe des Hauptdecks (mit Nicken und Rollen; neues Objekt wie bisher) */
  private toLocal(x: number, z: number) {
    const o = this.solveAt(x, z, this.ship.model.deckY, _dl);
    return { lx: o.lx, lz: o.lz };
  }

  /** Schiffs-x/z auf Höhe `ly` (Schiffskoordinate, Standard Hauptdeck) → Welt-x/z */
  private toWorld(lx: number, lz: number, ly = this.ship.model.deckY) {
    const o = this.worldAt(lx, ly, lz, _dw);
    return { x: o.x, z: o.z };
  }

  /**
   * 4.9.8c-1: Lage des Rumpfs zum aktuellen LOGIKschritt (Seegang im festen 60-Hz-Takt, `Ship.deckMat`). Bis 4.9.8b las das Deck die Lage des
   * zuletzt gezeichneten Bilds – im Orkan hob die Figur dadurch bei jeder Welle ab oder sank ein. Ohne Seegang (Werkzeuge): die Darstellung.
   * Der Ort (x/z) kommt immer aus dem Schiff, die Drehung (Kurs, Nicken, Rollen) und der Hub aus der Matrix.
   */
  private mat(): ArrayLike<number> {
    const s = this.ship;
    if (s.deckMat && s.seaReady) return s.deckMat().elements;
    // ohne Seegang (Werkzeuge, Prüfungen): wie bis 4.9.8b – Grundriss nur mit dem Kurs, Höhe aus der gezeichneten Lage
    const g = s.model.group.matrixWorld.elements, c = Math.cos(s.heading), sn = Math.sin(s.heading);
    _fm[0] = c; _fm[2] = -sn; _fm[8] = sn; _fm[10] = c; _fm[4] = 0; _fm[6] = 0;
    _fm[1] = g[1]; _fm[5] = g[5]; _fm[9] = g[9]; _fm[13] = g[13];
    return _fm;
  }

  /**
   * 4.9.8c-1: Die Senkrechte durch (x, z) trifft die geneigte Schiffsebene in Schiffshöhe `ly` (absolut, 0 = Rumpfursprung) – Schiffs-x/z
   * exakt mit Nicken und Rollen. Bis 4.9.8b rechnete das Deck x/z nur mit dem Kurs um: bei 0,3 rad Rollen lag die Figur dadurch ~1,1 m
   * seitlich neben ihrer Deckstelle und steckte ~35 cm in den Planken (Deck 3,8 m über dem Drehpunkt · sin · tan).
   */
  private solveAt(x: number, z: number, ly: number, out: { lx: number; lz: number }) {
    const m = this.mat();
    const rx = x - this.ship.x - m[4] * ly, rz = z - this.ship.z - m[6] * ly;
    const det = m[0] * m[10] - m[8] * m[2];
    const k = Math.abs(det) > 1e-6 ? 1 / det : 1;
    out.lx = (rx * m[10] - m[8] * rz) * k;
    out.lz = (m[0] * rz - rx * m[2]) * k;
    return out;
  }

  /** Schiffspunkt (lx, ly absolut, lz) → Welt (Logik) */
  private worldAt(lx: number, ly: number, lz: number, out: { x: number; y: number; z: number }) {
    const m = this.mat();
    out.x = m[0] * lx + m[4] * ly + m[8] * lz + this.ship.x;
    out.y = m[1] * lx + m[5] * ly + m[9] * lz + m[13];
    out.z = m[2] * lx + m[6] * ly + m[10] * lz + this.ship.z;
    return out;
  }

  /** Weltpunkt → Schiffsraum, exakt (die Drehung ist orthonormal: Kehrwert = Transponierte); ly relativ zum Hauptdeck */
  private local3(x: number, y: number, z: number, out: DeckLocal): DeckLocal {
    const m = this.mat();
    const dx = x - this.ship.x, dy = y - m[13], dz = z - this.ship.z;
    out.lx = m[0] * dx + m[1] * dy + m[2] * dz;
    out.ly = m[4] * dx + m[5] * dy + m[6] * dz - this.ship.model.deckY;
    out.lz = m[8] * dx + m[9] * dy + m[10] * dz;
    return out;
  }

  /**
   * Zone eines Läufers aus seiner eigenen Höhe y (zustandslos): im Grundriss des Achterkastells steht er oben, wenn er über der halben
   * Kastellhöhe ist, sonst in der Kajüte (bzw. ohne Kajüte oben); davor und daneben auf dem Hauptdeck. Ohne Höhe: der Zustand der Deck-Crew.
   * 4.9.8c-1: `dly` = Höhe des Läufers über dem Hauptdeck im Schiffsraum (`local3`), nicht mehr die Welthöhe.
   */
  private zoneOf(_lx: number, lz: number, dly: number | undefined): number {
    // 4.9.8c-1: Unterdeck – wer tiefer als die halbe Fallhöhe unter dem Hauptdeck steht, ist in Zone 3 (Treppe ist eine stetige Rampe: kein Springen)
    const lo = this.ship.model.lower;
    if (lo && dly !== undefined && lz >= lo.z0 - 0.3 && lz <= lo.z1 + 0.3 && dly < lo.drop * 0.5) return 3;
    const q = this.ship.model.quarter;
    if (!q) return 0;
    if (dly === undefined) return this.zone < 0 ? (lz <= q.z1 ? 1 : 0) : this.zone;
    if (lz > q.z1 + 0.04 || lz < q.z0 - 0.5) return 0;
    if (!q.cabin) return 1;
    return dly > q.top * 0.5 ? 1 : 2;
  }

  /** Spielfigur: Zone für Kamera und Kajütendach (einmal je Bild aus der Welt) */
  notePlayer(x: number, z: number, y: number) {
    const { lx, lz, ly: d } = this.local3(x, y, z, _dl3);
    let zn = this.zoneOf(lx, lz, d);
    // 4.9.8c-1: Schwelle mit Spiel an der Treppe (Kamera-Raum und Klang wechseln nicht hin und her): hinab ab 60 %, hinauf ab 40 % der Fallhöhe
    const lo = this.ship.model.lower;
    if (lo && lz >= lo.z0 - 0.3 && lz <= lo.z1 + 0.3) {
      if (this.playerZone === 3 && zn !== 3 && d < lo.drop * 0.4) zn = 3;
      else if (this.playerZone !== 3 && zn === 3 && d > lo.drop * 0.6) zn = 0;
    }
    if (zn !== this.playerZone) {
      this.playerZone = zn;
      // 4.9.8c-8: das Kajütendach bleibt sichtbar (flache Schulterkamera im geschlossenen Raum statt Blick von oben durch das offene Dach)
      const roof = this.ship.model.cabinRoof;
      if (roof && !roof.visible) roof.visible = true;
    }
  }

  /** Höhe über dem Hauptdeck an einer Schiffsposition: Achterdeck und Vordeck oben, Treppen als Rampe, sonst 0 */
  private level(lx: number, lz: number, zone = this.zone): number {
    // 4.9.8c-1: Treppe in der Luke als stetige Rampe vom Hauptdeck (zTop) bis zum Unterdeck (zBot); im Unterdeck der Boden
    const lo = this.ship.model.lower;
    if (lo) {
      const st = lo.stair;
      if (Math.abs(lx - st.x) <= st.w / 2 + 0.08 && lz <= st.zTop && lz >= st.zBot) return lo.drop * (st.zTop - lz) / (st.zTop - st.zBot);
      if (zone === 3) return lo.drop;
    }
    const q = this.ship.model.quarter;
    const f = this.ship.model.fore;
    if (f) {
      if (lz >= f.z0) return f.top;
      if (lz > f.z0 - f.stairLen) for (const sx of f.stairX) if (Math.abs(lx - sx) <= f.stairW / 2 + 0.08) return f.top * (1 - (f.z0 - lz) / f.stairLen);
    }
    if (!q) return 0;
    if (lz <= q.z1) return lz >= q.z0 - 0.5 ? (zone === 2 ? 0 : q.top) : 0;
    if (lz < q.z1 + q.stairLen) {
      const t = 1 - (lz - q.z1) / q.stairLen;
      for (const sx of q.stairX) if (Math.abs(lx - this.stairCx(sx, t)) * this.stairN(sx, t).nx <= q.stairW / 2 + 0.08) return q.top * (1 - (lz - q.z1) / q.stairLen);
    }
    return 0;
  }

  /**
   * Höhe des Decks an einer Weltposition. Folgt der Neigung des Schiffs (Nicken und Rollen im Seegang), nicht nur dem Auf und Ab:
   * sonst schwebt man im Sturm über dem Deck oder steckt in den Planken, besonders auf den Treppen. Ohne Position: Höhe des Hauptdecks.
   */
  height(x?: number, z?: number, y?: number) {
    const m = this.mat(), D = this.ship.model.deckY;
    if (x === undefined || z === undefined) return m[5] * D + m[13];
    // Zone aus der Lage des Läufers im Schiffsraum (mit Höhe exakt, sonst auf dem Hauptdeck)
    let zone: number, l0: number;
    if (y !== undefined) { const p = this.local3(x, y, z, _dl3); zone = this.zoneOf(p.lx, p.lz, p.ly); l0 = p.ly; }
    else { const p = this.solveAt(x, z, D, _dl); zone = this.zoneOf(p.lx, p.lz, undefined); l0 = this.level(p.lx, p.lz, zone); }
    const lev = this.surfaceLevel(x, z, zone, l0);
    return m[1] * _dl.lx + m[5] * (D + lev) + m[9] * _dl.lz + m[13];
  }

  /**
   * 4.9.8c-1: Höhe der begehbaren Fläche einer Zone (über dem Hauptdeck, Schiffsraum), die die Senkrechte durch (x, z) trifft; die Stelle steht
   * danach in `_dl`. Gesucht ist l mit l = g(l) = level(Schnitt der Senkrechten mit der Schiffsebene auf Höhe l), beginnend auf Höhe des Läufers
   * (`l0`: so findet er die Fläche, auf der er steht – unter der Lukentreppe den Boden, nicht die Rampe darüber). Ebene Flächen: zwei
   * Auswertungen; Rampen (Treppen) sind darin affin – die Sekante trifft sie exakt. An Kanten (Lukenrand, Wange), wo keine Fläche passt: die höhere.
   */
  private surfaceLevel(x: number, z: number, zone: number, l0: number): number {
    const D = this.ship.model.deckY;
    const g = (l: number) => { const p = this.solveAt(x, z, D + l, _dl); return this.level(p.lx, p.lz, zone); };
    const g0 = g(l0);
    if (Math.abs(g0 - l0) < 1e-9) return l0;
    const l1 = g0, g1 = g(l1);
    if (Math.abs(g1 - l1) < 1e-9) return l1;
    const b = (g1 - g0) / (l1 - l0);
    if (Math.abs(1 - b) > 1e-6) {
      const ls = (g0 - b * l0) / (1 - b), gs = g(ls);
      if (Math.abs(gs - ls) < 1e-6) return ls;
    }
    const hi = Math.max(g0, g1);
    g(hi);
    return hi;
  }

  /** Ist die Spielfigur in der Kapitänskajüte? (Dach und Reling oben werden dann ausgeblendet, die Kamera rückt näher) */
  get inCabin() { return this.playerZone === 2; }
  /** 4.9.8c-1: Ist die Spielfigur im Unterdeck (Zone 3)? */
  get inLower() { return this.playerZone === 3; }
  /** Zone der Spielfigur: 0 Hauptdeck, 1 Achterdeck, 2 Kajüte, 3 Unterdeck */
  get zoneOfPlayer(): 0 | 1 | 2 | 3 { return this.playerZone as 0 | 1 | 2 | 3; }

  /** Zone wechseln: über die Treppe aufs Achterdeck, durch die Tür in die Kajüte, vorn wieder hinaus aufs Hauptdeck */
  private updateZone(lx: number, lz: number, q: QuarterDeck) {
    const z1 = q.z1;
    const before = this.zone;
    if (this.zone < 0) this.zone = lz <= z1 ? 1 : 0;
    else if (lz > z1 + 0.04) this.zone = 0;
    else if (this.zone === 0 && lz <= z1 - 0.02) this.zone = Math.abs(lx) < (q.doorHalf ?? 0.6) ? 2 : 1;
    void before;
  }

  /** Gilt die Wand gerade? Möbel nur in der Kajüte, Aufbauten des Achterdecks nicht darunter, die Wand über der Tür nur oben */
  private active(w: DeckWall, zone: number, crew = false): boolean {
    // 4.9.8c-1: im Unterdeck gelten nur die Treppenwangen (Bordwand und Schotten begrenzt `constrain`)
    if (w.hatch) return w.hatch === 'cheek' ? zone === 0 || zone === 3 : w.hatch === 'coaming' ? zone === 0 : w.hatch === 'back' || w.hatch === 'pillar' ? zone === 3 : crew;
    if (zone === 3) return false;
    if (w.edge) return true;
    if (w.door) return zone === 1;
    if (w.cabin) return zone === 2;
    const q = this.ship.model.quarter;
    // 4.9.8c-10: Aufbauten des Achterdecks (Kompasshaus, Glocke, Steuerstand …) gelten nur oben – auf dem Hauptdeck versperrte das Kompasshaus
    // der Schaluppe (0,24 m hinter der Vorderwand) sonst die Kajütentür, in der Kajüte lagen sie schon immer nicht im Weg
    if (zone !== 1 && q && w.cz <= q.z1 && w.cz >= q.z0 - 0.5) return false;
    return true;
  }

  /** 5.0a-3: die für die Spielfigur in einer Zone gültigen Wände (neue Liste – nur für Prüfungen wie `world/deckAccess.ts`, nie je Bild) */
  wallsIn(zone: number): DeckWall[] { return this.walls.filter((w) => this.active(w, zone)); }

  /** Kreis (r) aus einer Wand herausschieben, auf der Seite, auf der er gerade ist (die Wände sind dünn, die Schritte klein) */
  private pushWall(w: DeckWall, lx: number, lz: number, r: number) {
    const nx = Math.max(w.cx - w.hx, Math.min(w.cx + w.hx, lx));
    const nz = Math.max(w.cz - w.hz, Math.min(w.cz + w.hz, lz));
    let dx = lx - nx, dz = lz - nz;
    const d = Math.hypot(dx, dz);
    if (d >= r) return { lx, lz };
    if (d > 1e-5) return { lx: nx + (dx / d) * r, lz: nz + (dz / d) * r };
    // Mittelpunkt in der Wand: entlang der kürzesten Achse hinaus
    dx = lx - w.cx; dz = lz - w.cz;
    if (Math.abs(dx) / (w.hx + 1e-6) > Math.abs(dz) / (w.hz + 1e-6)) return { lx: w.cx + Math.sign(dx || 1) * (w.hx + r), lz };
    return { lx, lz: w.cz + Math.sign(dz || 1) * (w.hz + r) };
  }

  constrain(x: number, z: number, radius = 0.35, y?: number, free = false) {
    // 4.7C: die Spielfigur springt über die Reling – über Relingshöhe hält das Deck sie nicht mehr (draußen fällt sie ins Wasser)
    if (free && y !== undefined && y > this.height(x, z, y) + RAIL_HOP) return { x, z };
    const L = this.ship.cls.L, D = this.ship.model.deckY;
    const q = this.ship.model.quarter;
    // 4.9.8c-1: Schiffsraum exakt – mit Höhe über die Kehrmatrix, ohne Höhe (Deck-Crew) auf der Fläche ihrer Zone; zurück auf derselben Höhe
    let lx: number, lz: number, lyAbs: number, zone: number;
    if (y !== undefined) {
      const p = this.local3(x, y, z, _dl3);
      lx = p.lx; lz = p.lz; lyAbs = D + p.ly;
      zone = this.zoneOf(lx, lz, p.ly);
    } else {
      let p = this.solveAt(x, z, D, _dl);
      // ohne Höhenangabe: Zustand der Deck-Crew fortschreiben
      if (q?.cabin) this.updateZone(p.lx, p.lz, q);
      zone = this.zoneOf(p.lx, p.lz, undefined);
      lyAbs = D + this.level(p.lx, p.lz, zone);
      p = this.solveAt(x, z, lyAbs, _dl);
      lx = p.lx; lz = p.lz;
    }
    const crew = y === undefined;
    // 4.9.8c-1: Unterdeck – zwischen den Schotten und innerhalb der Verkleidung, nur die Treppenwangen sind Hindernisse
    const lo = this.ship.model.lower;
    if (zone === 3 && lo) {
      let pz = Math.max(lo.z0 + radius, Math.min(lo.z1 - radius, lz));
      const hw3 = Math.max(0.3, lowerHalfAt(lo, pz) - radius);
      let px = Math.max(-hw3, Math.min(hw3, lx));
      for (let it = 0; it < 2; it++) for (const w of this.walls) { if (!this.active(w, 3)) continue; const o = this.pushWall(w, px, pz, radius); px = o.lx; pz = o.lz; }
      return this.toWorld(px, pz, lyAbs);
    }
    const cab = zone === 2 && !!q?.cabin;
    const zMin = cab ? q!.cabin!.zA + radius : q ? q.z0 + 0.35 + radius : -L / 2 + L * 0.28;
    // bis ganz nach vorn in die Bugspitze (dort wird das Deck schmal)
    const cz = Math.max(zMin, Math.min(L / 2 * 0.93, lz));
    const top = !!q && cz <= q.z1;
    const hw = Math.max(0.3, cab ? this.ship.model.halfWidth(cz) * 0.9 - 0.18 - radius : this.ship.model.halfWidth(cz) * (top ? 0.86 : 0.85) - radius);
    let px = Math.max(-hw, Math.min(hw, lx)), pz = cz;
    for (let it = 0; it < 2; it++) for (const w of this.walls) { if (!this.active(w, zone, crew)) continue; const o = this.pushWall(w, px, pz, radius); px = o.lx; pz = o.lz; }
    // in der Kajüte nie hinter die Heckwand (auch nicht, wenn ein Möbelstück den Punkt herausschiebt)
    if (cab) pz = Math.max(pz, q!.cabin!.zA + radius);
    return this.toWorld(px, pz, lyAbs);
  }

  /** Lokale Deckposition (z: Anteil der Länge) in Weltkoordinaten */
  /** Abstand zur Reling (für „Angeln“ an der Bordwand) */
  railDistance(x: number, z: number) {
    const { lx, lz } = this.toLocal(x, z);
    return this.ship.model.halfWidth(lz) * 0.95 - Math.abs(lx);
  }

  /** Auf dem Achterdeck (oben)? */
  onQuarter(x: number, z: number, y?: number) {
    const q = this.ship.model.quarter;
    if (!q) return false;
    if (y === undefined) { const { lz } = this.toLocal(x, z); return this.playerZone !== 2 && lz <= q.z1 && lz >= q.z0 - 0.5; }
    const p = this.local3(x, y, z, _dl3);
    return this.zoneOf(p.lx, p.lz, p.ly) !== 2 && p.lz <= q.z1 && p.lz >= q.z0 - 0.5;
  }

  /** Abstand eines Weltpunkts zum Steuerplatz (Schiffskoordinate z, x = 0) in der Ebene */
  distTo(x: number, z: number, lx0: number, lz0: number) {
    const { lx, lz } = this.toLocal(x, z);
    return Math.hypot(lx - lx0, lz - lz0);
  }

  spot(fx: number, fz: number) {
    const L = this.ship.cls.L;
    const q = this.ship.model.quarter;
    const zStart = q ? q.z1 + q.stairLen + 0.8 : -L / 2 + L * 0.28;
    // vor dem Treppenfuß des Vordecks enden
    const zEnd = this.ship.model.fore ? this.ship.model.fore.z0 - this.ship.model.fore.stairLen - 0.8 : L / 2 - L * 0.12;
    const lz = zStart + (fz * 0.5 + 0.5) * Math.max(2, zEnd - zStart);
    return this.toWorld(fx * this.ship.model.halfWidth(lz) * 0.7, lz);
  }

  /** Kennung des Schiffs (leer, wenn es keine hat) */
  get shipId(): string { return this.ship.entityId ?? ''; }

  /** Liegt ein Weltpunkt im Rumpfgrundriss (Bordwand innen, Bug- und Hecklinie)? Entscheidet im Verbund, ob das Deck zuständig ist */
  inHull(x: number, z: number, y?: number): boolean {
    // 4.9.8c-1: mit Höhe im Schiffsraum des Läufers (geneigt: auf dem Achterdeck liegt der Grundriss bis ~0,75 m seitlich versetzt)
    let lx: number, lz: number;
    if (y !== undefined) { const p = this.local3(x, y, z, _dl3); lx = p.lx; lz = p.lz; }
    else { const p = this.solveAt(x, z, this.ship.model.deckY, _dl); lx = p.lx; lz = p.lz; }
    const half = this.ship.cls.L / 2 * 0.97;
    return Math.abs(lz) <= half && Math.abs(lx) <= this.ship.model.halfWidth(lz);
  }

  /** Halbe begehbare Breite des Hauptdecks bei Schiffs-z (wie `constrain`, für Radius `r`) */
  walkHalf(lz: number, r = 0.35): number { return Math.max(0.3, this.ship.model.halfWidth(lz) * 0.85 - r); }

  /**
   * Ankerpunkt am Deck ohne Allokation: Schiffskoordinaten (lx, lz) und Höhe `dy` über dem Hauptdeck → Welt (x, y, z). Folgt der Lage
   * der Schiffsmatrix (Nicken und Rollen), die Brücke liegt also jederzeit bündig an der bewegten Bordwand.
   */
  anchorInto(lx: number, lz: number, dy: number, out: { x: number; y: number; z: number }) {
    return this.worldAt(lx, this.ship.model.deckY + dy, lz, out);
  }

  /** Punkt in Schiffskoordinaten in die Welt */
  world(lx: number, lz: number) { return this.toWorld(lx, lz); }

  // ---------- 4.9.8c-1: Schiffsraum als einzige Wahrheit an Bord ----------

  /** Zone eines Läufers mit Höhe y an (x, z): 0 Hauptdeck, 1 Achterdeck, 2 Kajüte, 3 Unterdeck */
  zoneAt(x: number, z: number, y: number): number { const p = this.local3(x, y, z, _dl3); return this.zoneOf(p.lx, p.lz, p.ly); }

  /** Weltpunkt (Logik) → Schiffsraum: x/z/y im Rumpfrahmen (mit Kurs, Nicken und Rollen), ly relativ zum Hauptdeck */
  localOf(x: number, z: number, y: number, out: DeckLocal): DeckLocal { return this.local3(x, y, z, out); }

  /** Schiffsraum → Weltpunkt (Logik), Gegenstück zu `localOf` */
  worldOf(lx: number, ly: number, lz: number, out: { x: number; y: number; z: number }) {
    return this.worldAt(lx, this.ship.model.deckY + ly, lz, out);
  }

  /** Höhe der begehbaren Fläche über dem Hauptdeck (Schiffskoordinaten) an (lx, lz) in einer Zone – Treppen als Rampe */
  surfaceAt(lx: number, lz: number, zone: number): number { return this.level(lx, lz, zone); }

  /** Hauptdeck-Höhe im Schiffsraum (Ursprung des Rumpfs = 0) */
  get deckY(): number { return this.ship.model.deckY; }

  /** Das Schiff dieses Decks (Vergleich über die Identität, etwa in der Kamera-Welt) */
  get host(): object { return this.ship; }

  /**
   * Lage des Rumpfs im GEZEICHNETEN Bild (Darstellung: Seegang mit dem Anteil `alpha`, Untergang, Rückstoß). Die Schiffsgruppe hängt direkt an der
   * Szene: ihre lokale Matrix ist die Weltmatrix (nur sie wird aufgefrischt, nicht die Hunderte Kinder).
   */
  drawnMatrix(): ArrayLike<number> {
    const g = this.ship.model.group;
    if (g.updateMatrix && g.matrix) { g.updateMatrix(); return g.matrix.elements; }
    return g.matrixWorld.elements;
  }

  /** Schiffsraum (ly über dem Hauptdeck) → Welt mit einer Rumpfmatrix `m` (z. B. `drawnMatrix()`): die Figur steht exakt auf den gezeichneten Planken */
  pointWith(m: ArrayLike<number>, lx: number, ly: number, lz: number, out: { x: number; y: number; z: number }) {
    const Y = this.ship.model.deckY + ly;
    out.x = m[0] * lx + m[4] * Y + m[8] * lz + m[12];
    out.y = m[1] * lx + m[5] * Y + m[9] * lz + m[13];
    out.z = m[2] * lx + m[6] * Y + m[10] * lz + m[14];
    return out;
  }

  /** Welt → Schiffsraum mit einer Rumpfmatrix `m` (Gegenstück zu `pointWith`; Drehung orthonormal) */
  localWith(m: ArrayLike<number>, x: number, y: number, z: number, out: DeckLocal): DeckLocal {
    const dx = x - m[12], dy = y - m[13], dz = z - m[14];
    out.lx = m[0] * dx + m[1] * dy + m[2] * dz;
    out.ly = m[4] * dx + m[5] * dy + m[6] * dz - this.ship.model.deckY;
    out.lz = m[8] * dx + m[9] * dy + m[10] * dz;
    return out;
  }

  /**
   * Raum der Kamera in der Kajüte (Zone 2) und im Unterdeck (Zone 3), Schiffskoordinaten relativ zum Hauptdeck: Längsgrenzen, halbe Breite an z,
   * Boden und Decke (Kajüte ohne Decke: das Dach ist ausgeblendet). null = kein Innenraum.
   */
  /** Unterdeck des Schiffs unter diesem Boden (Treppe, Boden, Decke) oder null */
  get lowerDeck(): LowerDeck | null { return this.ship.model.lower ?? null; }

  roomOf(zone: number, lz: number, out: { z0: number; z1: number; half: number; floor: number; ceil: number }): typeof out | null {
    const lo = this.ship.model.lower, q = this.ship.model.quarter;
    if (zone === 3 && lo) {
      out.z0 = lo.z0 + 0.15; out.z1 = lo.z1 - 0.15;
      // 4.9.8c-2: im Gold-Master-Rumpf ist `half` die Innenkante der Wegerung, die Spanten ragen 13 cm weiter herein – die Kamera bleibt 26 cm
      // davor (Nahebene 0,1 m); der Prüfrumpf hält seine alte Zugabe
      out.half = Math.max(0.3, lowerHalfAt(lo, Math.max(lo.z0, Math.min(lo.z1, lz))) + (this.ship.model.gm ? -0.26 : 0.15));
      out.floor = lo.drop + 0.25; out.ceil = lo.ceil - 0.15;
      return out;
    }
    if (zone === 2 && q?.cabin) {
      // 4.9.8c-2: 18 cm vor der Stirnwand (die Ecken der Nahebene reichen 14,5 cm weit; mit 10 cm schnitten sie die Wand an)
      out.z0 = q.cabin.zA + 0.2; out.z1 = q.cabin.zB - 0.18;
      out.half = Math.max(0.3, this.ship.model.halfWidth(Math.max(q.cabin.zA, Math.min(q.cabin.zB, lz))) * 0.9 - 0.35);
      out.floor = 0.25; out.ceil = Infinity;
      return out;
    }
    return null;
  }
}

/** Umkreis einer Insel im Raster: so weit reicht ihr Gelände höchstens (`islandHeight` gibt darüber −∞ zurück) */
export const ISLAND_BOUND_K = 1.9;
/** Prüfpunkte eines Schiffs entlang der Länge: Bug, Mitte, Heck */
const SHIP_PROBES = [0.44, 0, -0.44];

/**
 * Raster der Hindernisse einer Insel für das Herausschieben (4.5D): Kaiser-Zitadellen haben weit über tausend Kollider (Mauerringe, Grabenränder);
 * ab `BLOCKER_GRID_MIN` prüft `constrain` nur die Hindernisse seiner 16-m-Zelle. Jedes Hindernis steht in allen Zellen, die sein Umkreis plus Rand berührt.
 */
const BLOCKER_GRID_MIN = 320;
const BLOCKER_CELL = 16;
const BLOCKER_MARGIN = 3;
const NO_BLOCKERS: readonly Blocker[] = [];
const blockerKey = (ix: number, iz: number): number => (ix + 4096) * 8192 + (iz + 4096);
interface BlockerGrid { n: number; first: Blocker | undefined; cells: Map<number, Blocker[]> }
function buildBlockerGrid(list: readonly Blocker[]): BlockerGrid {
  const cells = new Map<number, Blocker[]>();
  for (const b of list) {
    const rr = b.r + BLOCKER_MARGIN;
    const x0 = Math.floor((b.x - rr) / BLOCKER_CELL), x1 = Math.floor((b.x + rr) / BLOCKER_CELL);
    const z0 = Math.floor((b.z - rr) / BLOCKER_CELL), z1 = Math.floor((b.z + rr) / BLOCKER_CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = blockerKey(i, j);
      const c = cells.get(k);
      if (c) c.push(b); else cells.set(k, [b]);
    }
  }
  return { n: list.length, first: list[0], cells };
}

/** 4.6H: Raster der Dachfelder einer Insel (16-m-Zellen; Kaiser-Zitadellen tragen hunderte Mauerstücke) */
const NO_ROOFS: readonly Roof[] = [];
interface RoofGrid { n: number; first: Roof | undefined; cells: Map<number, Roof[]> }
function buildRoofGrid(list: readonly Roof[]): RoofGrid {
  const cells = new Map<number, Roof[]>();
  for (const r of list) {
    const rr = r.r + 1;
    const x0 = Math.floor((r.x - rr) / BLOCKER_CELL), x1 = Math.floor((r.x + rr) / BLOCKER_CELL);
    const z0 = Math.floor((r.z - rr) / BLOCKER_CELL), z1 = Math.floor((r.z + rr) / BLOCKER_CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const k = blockerKey(i, j);
      const c = cells.get(k);
      if (c) c.push(r); else cells.set(k, [r]);
    }
  }
  return { n: list.length, first: list[0], cells };
}

export class IslandGround implements Ground {
  readonly islands: WalkIsland[] = [];
  /** Stege (Weltkoordinaten): begehbar auch über dem Wasser, die Bohlen liegen auf pier.y */
  piers: Pier[] = [];
  /** Feste Hindernisse nur für Schiffe (Seetor und Mauern der Raid-Instanz): gedrehte Quader in Weltkoordinaten; leer = nichts zu prüfen */
  shipBlockers: Blocker[] = [];
  /**
   * 4.9.6d: Hindernisse auf Stegen (Fässer, Kisten, Poller, Kanonen; Kreise mit `top`). Stege reichen über die Küste hinaus, wo die
   * Insel-Hindernisse nicht mehr gelten; diese hier gelten immer (auch für die freie Spielfigur). Nach Änderungen `touchPierBlockers()`.
   */
  pierBlockers: Blocker[] = [];
  private pbBox = { x0: 0, z0: 0, x1: 0, z1: 0, n: -1 };
  touchPierBlockers(): void { this.pbBox.n = -1; }

  // ---------- Broadphase (Phase 4.3A): Raster aus 750-m-Zellen für Inseln und Stege ----------

  private islandGrid = new SpatialGrid();
  private gridN = -1;
  private gridFirst: WalkIsland | undefined;
  private gridLast: WalkIsland | undefined;
  private pierGrid = new SpatialGrid();
  private pierRef: Pier[] | null = null;
  private pierN = -1;
  private pierVer = 0;
  private pierBuiltVer = -1;
  /** Arbeitslisten je Aufrufer (verschachtelte Abfragen überschreiben einander nie) */
  private qAt: number[] = [];
  private qPush: number[] = [];
  private qClr: number[] = [];
  private qHeight: number[] = [];
  private qPier: number[] = [];
  private qPierExt: number[] = [];
  private qNear: number[] = [];

  /** Inselliste hat sich geändert (Raid-Wechsel, direkte Zugriffe auf `islands`): Raster beim nächsten Zugriff neu aufbauen */
  reindex(): void { this.gridN = -1; }

  /** Stegliste hat sich geändert (Inhalt ersetzt, ohne dass sich Länge oder Liste ändern) */
  touchPiers(): void { this.pierVer++; }

  private ensureGrid(): void {
    const a = this.islands;
    if (this.gridN === a.length && this.gridFirst === a[0] && this.gridLast === a[a.length - 1]) return;
    const g = this.islandGrid;
    g.clear();
    for (const i of a) g.add(i.x, i.z, i.r * ISLAND_BOUND_K);
    this.gridN = a.length; this.gridFirst = a[0]; this.gridLast = a[a.length - 1];
  }

  private ensurePierGrid(): void {
    const a = this.piers;
    if (this.pierRef === a && this.pierN === a.length && this.pierBuiltVer === this.pierVer) return;
    const g = this.pierGrid;
    g.clear();
    for (const p of a) g.add((p.ax + p.bx) / 2, (p.az + p.bz) / 2, Math.hypot(p.bx - p.ax, p.bz - p.az) / 2 + p.hw);
    this.pierRef = a; this.pierN = a.length; this.pierBuiltVer = this.pierVer;
  }

  /** Größter Küstenradius aller Inseln (für Suchradien „Mitte näher als k · r“) */
  get maxIslandR(): number { this.ensureGrid(); return this.islandGrid.maxR / ISLAND_BOUND_K; }

  /**
   * Broadphase: die Inseln, deren Umkreis (1,9 × Küstenradius) die Suchscheibe (x, z, queryRadius) berührt, in der Reihenfolge von `islands`.
   * Je Bild sind das 0 bis 3 Inseln statt der ganzen Karte. Mit `out` allokiert die Abfrage nichts; ohne `out` entsteht eine neue Liste.
   */
  getNearbyIslands(x: number, z: number, queryRadius: number, out: WalkIsland[] = []): WalkIsland[] {
    this.ensureGrid();
    const q = this.qNear;
    const n = this.islandGrid.query(x, z, queryRadius, q);
    out.length = n;
    for (let k = 0; k < n; k++) out[k] = this.islands[q[k]];
    return out;
  }

  /** Stege, deren Länge samt halber Breite die Suchscheibe berührt (Reihenfolge von `piers`), in `out` */
  getNearbyPiers(x: number, z: number, queryRadius: number, out: Pier[] = []): Pier[] {
    this.ensurePierGrid();
    const q = this.qPierExt;
    const n = this.pierGrid.query(x, z, queryRadius, q);
    out.length = n;
    for (let k = 0; k < n; k++) out[k] = this.piers[q[k]];
    return out;
  }

  /** Nächster Steg zu einem Punkt: Parameter t (0 … 1 entlang), Abstand quer zur Mitte (lat) und Länge */
  pierNear(x: number, z: number, margin: number): { p: Pier; t: number; lat: number; len: number; cx: number; cz: number } | null {
    let best: { p: Pier; t: number; lat: number; len: number; cx: number; cz: number } | null = null;
    if (!this.piers.length) return null;
    this.ensurePierGrid();
    const q = this.qPier;
    const nq = this.pierGrid.query(x, z, margin, q);
    for (let qi = 0; qi < nq; qi++) {
      const p = this.piers[q[qi]];
      const vx = p.bx - p.ax, vz = p.bz - p.az;
      const len = Math.hypot(vx, vz) || 1;
      const t = ((x - p.ax) * vx + (z - p.az) * vz) / (len * len);
      if (t < -margin / len || t > 1 + margin / len) continue;
      const tc = clamp01(t);
      const cx = p.ax + vx * tc, cz = p.az + vz * tc;
      const lat = Math.hypot(x - cx, z - cz);
      if (lat > p.hw + margin) continue;
      if (!best || lat < best.lat) best = { p, t: tc, lat, len, cx, cz };
    }
    return best;
  }

  add(i: WalkIsland) { this.islands.push(i); }

  /** Küstenradius einer Insel in Richtung eines Punktes */
  edge(i: WalkIsland, x: number, z: number): number { return i.r * coastK(i.coast, Math.atan2(z - i.z, x - i.x)); }

  /** Insel, auf oder an der ein Punkt liegt (folgt der echten Küstenlinie) */
  islandAt(x: number, z: number, margin = 0): WalkIsland | null {
    this.ensureGrid();
    const q = this.qAt;
    const nq = this.islandGrid.query(x, z, margin, q);
    for (let qi = 0; qi < nq; qi++) {
      const i = this.islands[q[qi]];
      const d = Math.hypot(x - i.x, z - i.z);
      if (d > i.r * 1.5 + margin) continue;
      if (d < this.edge(i, x, z) + margin) return i;
    }
    return null;
  }

  /**
   * Schiff aus allen Inseln heraushalten: Bug, Mitte und Heck werden geprüft (vorher nur die Mitte – lange Schiffe
   * lagen mit dem Bug auf dem Strand). Der Strand reicht als Böschung noch gut 10 % über die Küstenlinie hinaus.
   */
  pushShip(x: number, z: number, heading: number, L: number, W: number): { x: number; z: number; hit: boolean } {
    let hit = false;
    const fx = Math.sin(heading), fz = Math.cos(heading);
    this.ensureGrid();
    const q = this.qPush;
    for (let pk = 0; pk < SHIP_PROBES.length; pk++) {
      const k = SHIP_PROBES[pk];
      const px = x + fx * L * k, pz = z + fz * L * k;
      const nq = this.islandGrid.query(px, pz, W, q);
      for (let qi = 0; qi < nq; qi++) {
        const i = this.islands[q[qi]];
        const d = Math.hypot(px - i.x, pz - i.z);
        if (d > i.r * 1.9 + W) continue;
        const a = Math.atan2(pz - i.z, px - i.x);
        const e = i.r * coastK(i.coast, a);
        // knapp vor der Wasserlinie halten (vorher fest 11 % des Radius: beim Festland 30–37 m vor dem Strand)
        const lim = e * (1 + i.shelf * WATERLINE) + W * 0.5 + 1.2;
        if (d >= lim) continue;
        x += Math.cos(a) * (lim - d);
        z += Math.sin(a) * (lim - d);
        hit = true;
      }
      // Seetor und Mauern: aus dem Quader auf der Seite mit der kleinsten Eindringtiefe herausschieben
      for (const b of this.shipBlockers) {
        const dx = px - b.x, dz = pz - b.z;
        if (dx * dx + dz * dz > (b.r + W + 2) ** 2) continue;
        const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        const hw = (b.hw ?? 0) + W * 0.5 + 1, hd = (b.hd ?? 0) + W * 0.5 + 1;
        if (Math.abs(lx) >= hw || Math.abs(lz) >= hd) continue;
        let nx = lx, nz = lz;
        if (hw - Math.abs(lx) < hd - Math.abs(lz)) nx = (lx < 0 ? -1 : 1) * hw; else nz = (lz < 0 ? -1 : 1) * hd;
        x += b.x + nx * c + nz * s - px;
        z += b.z - nx * s + nz * c - pz;
        hit = true;
      }
    }
    return { x, z, hit };
  }

  /**
   * Abstand (m) eines Schiffspunkts zur Kontaktgrenze der nächsten Insel, genau so, wie `pushShip` sie sieht (Küste samt Strandböschung plus halbe Breite):
   * positiv = frei, null oder negativ = Grundberührung. Es gibt keine Tiefenkarte; die Böschung der Insel ist die einzige „flache“ Zone. Inseln
   * weiter als `reach` entfernt zählen nicht (Ergebnis höchstens `reach`), damit die KI-Fühler schnell bleiben. Keine Zuweisungen.
   */
  shipClearance(x: number, z: number, W: number, reach = 400): number {
    let best = reach;
    this.ensureGrid();
    const q = this.qClr;
    const nq = this.islandGrid.query(x, z, W + reach, q);
    for (let qi = 0; qi < nq; qi++) {
      const i = this.islands[q[qi]];
      const d = Math.hypot(x - i.x, z - i.z);
      if (d > i.r * 1.9 + W + reach) continue;
      const a = Math.atan2(z - i.z, x - i.x);
      const lim = i.r * coastK(i.coast, a) * (1 + i.shelf * WATERLINE) + W * 0.5 + 1.2;
      const c = d - lim;
      if (c < best) best = c;
    }
    return best;
  }

  /** Punkt aus einer Insel hinausschieben (Schiffe laufen nicht auf) */
  pushOut(i: WalkIsland, x: number, z: number, margin: number): { x: number; z: number } {
    const a = Math.atan2(z - i.z, x - i.x);
    const e = i.r * coastK(i.coast, a) + margin;
    return { x: i.x + Math.cos(a) * e, z: i.z + Math.sin(a) * e };
  }

  /** Höhe einer einzelnen Insel (Weltkoordinaten); −∞ außerhalb. Gleiche Rechnung für Gelände-Mesh und Laufhöhe. */
  islandHeight(i: WalkIsland, x: number, z: number, withLift = true, withPads = true, withDecks = withLift && withPads): number {
    const d = Math.hypot(x - i.x, z - i.z);
    if (d > i.r * 1.9) return -Infinity;
    if (withDecks && i.decks) {
      // Brückendeck über der Spalte: die Laufhöhe ist das Deck, wo es höher liegt als der Boden darunter
      for (let k = 0; k < i.decks.length; k++) {
        const y = deckHeight(i.decks[k], x, z);
        if (y > -Infinity) return Math.max(y, this.islandHeight(i, x, z, withLift, withPads, false));
      }
    }
    if (i.field) return !withPads && i.fieldRaw ? i.fieldRaw(x - i.x, z - i.z) : i.field(x - i.x, z - i.z);
    const e = this.edge(i, x, z);
    if (d > e * (1 + i.shelf)) return -Infinity;
    // Plateau bis zur Küste, dann gleichmäßig 3 m über die Böschung hinab (wie das Strand-Mesh)
    let y = d <= e ? i.beachY : i.beachY - ((d - e) / (e * i.shelf)) * 3;
    for (const h of i.hills) {
      const dh = Math.hypot(x - h.x, z - h.z);
      if (dh < h.r) y = Math.max(y, i.hillY + hillProfile(dh / h.r) * h.r * h.h);
    }
    // Relief: überall im Inland, zur Wasserlinie hin auslaufend (Stege, Strand und Brandung bleiben, wie sie sind)
    if (d < e) {
      const t = d / e;
      const fade = 1 - clamp01((t - 0.78) / 0.2);
      y += reliefAt(i, x - i.x, z - i.z) * fade * fade * (3 - 2 * fade) ;
    }
    if (withPads && i.pads && d < e) {
      // von hinten nach vorn: früher angemeldete Flächen gewinnen (ein Haus behält seinen Boden, wenn später ein Nachbar einebnet)
      for (let k = i.pads.length - 1; k >= 0; k--) {
        const p = i.pads[k];
        const dx = x - p.x, dz = z - p.z;
        if (dx * dx + dz * dz > p.r2) continue;
        let sd: number;
        if (p.round) sd = Math.max(0, Math.hypot(dx, dz) - p.hw);
        else {
          const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
          const lx = Math.abs(dx * c - dz * sn) - p.hw, lz = Math.abs(dx * sn + dz * c) - p.hd;
          sd = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
        }
        if (sd >= p.blend) continue;
        const t = 1 - sd / p.blend, w = t * t * (3 - 2 * t);
        y += (p.y - y) * w;
      }
    }
    if (withLift && i.lift) y += i.lift(x - i.x, z - i.z);
    return y;
  }

  /**
   * Bodenhöhe an einem Punkt (−∞ wenn kein Land) – identisch mit dem sichtbaren Gelände. 4.6H: mit Höhenhinweis `y` (Füße des Läufers) zählen
   * auch Dächer, Wehrgänge und Zinnen, deren Oberkante höchstens `ROOF.step` über den Füßen liegt (sonst steht er darunter).
   */
  height(x: number, z: number, y?: number): number {
    let best = -Infinity;
    this.ensureGrid();
    const q = this.qHeight;
    const nq = this.islandGrid.query(x, z, 0, q);
    for (let qi = 0; qi < nq; qi++) {
      const isl = this.islands[q[qi]];
      const h = this.islandHeight(isl, x, z);
      if (h > best) best = h;
      if (y !== undefined && isl.roofs?.length) {
        const rs = this.roofsNear(isl, x, z);
        for (let k = 0; k < rs.length; k++) {
          const rh = roofHeight(rs[k], x, z);
          if (rh === rh && rh <= y + ROOF.step && rh > best) best = rh;
        }
      }
    }
    // Stege: Bohlen auf ihrer Höhe (auch dort, wo kein Land mehr ist)
    if (this.piers.length) {
      const pn = this.pierNear(x, z, 0);
      if (pn && pn.lat <= pn.p.hw) best = Math.max(best, pn.p.y);
    }
    return best;
  }

  private blockerGrids = new WeakMap<WalkIsland, BlockerGrid>();

  /** Hindernisse, die bei (x, z) in Frage kommen: alle (kleine Inseln) oder die der Rasterzelle (Kaiser-Zitadellen, Mega-Inseln) */
  blockersNear(isl: WalkIsland, x: number, z: number): readonly Blocker[] {
    const bl = isl.blockers;
    if (bl.length < BLOCKER_GRID_MIN) return bl;
    let g = this.blockerGrids.get(isl);
    if (!g || g.n !== bl.length || g.first !== bl[0]) { g = buildBlockerGrid(bl); this.blockerGrids.set(isl, g); }
    return g.cells.get(blockerKey(Math.floor(x / BLOCKER_CELL), Math.floor(z / BLOCKER_CELL))) ?? NO_BLOCKERS;
  }

  private roofGrids = new WeakMap<WalkIsland, RoofGrid>();

  /** 4.6H: Dachfelder, die bei (x, z) in Frage kommen (Raster ab 24 Stück) */
  roofsNear(isl: WalkIsland, x: number, z: number): readonly Roof[] {
    const rl = isl.roofs;
    if (!rl || !rl.length) return NO_ROOFS;
    if (rl.length < 24) return rl;
    let g = this.roofGrids.get(isl);
    if (!g || g.n !== rl.length || g.first !== rl[0]) { g = buildRoofGrid(rl); this.roofGrids.set(isl, g); }
    return g.cells.get(blockerKey(Math.floor(x / BLOCKER_CELL), Math.floor(z / BLOCKER_CELL))) ?? NO_ROOFS;
  }

  /**
   * Bewegung auf der Insel halten und um Hindernisse herumschieben. 4.6H: mit Höhenhinweis `y` sperren Bauten nur unterhalb ihrer Traufe
   * (`Blocker.top`); wer auf einem Dach steht, stößt dort an Schornsteine, Zinnen und höhere Dachteile (`roofWall`).
   */
  constrain(x: number, z: number, radius = 0.35, y?: number, free = false): { x: number; z: number } {
    if (this.pierBlockers.length && this.nearPierBlockers(x, z, radius)) {
      for (let k = 0; k < this.pierBlockers.length; k++) {
        const b = this.pierBlockers[k];
        if (y !== undefined && b.top !== undefined && y >= b.top - ROOF.step) continue;
        const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), min = b.r + radius;
        if (d < min && d > 0.0001) { x = b.x + (dx / d) * min; z = b.z + (dz / d) * min; }
      }
    }
    const isl = this.islandAt(x, z, 4);
    // Wer auf einem Steg steht, bleibt auf den Bohlen (quer begrenzt, an der Spitze gestoppt) – 4.7C: außer der Spielfigur (sie läuft ins Wasser)
    const pn = this.piers.length && !free ? this.pierNear(x, z, 1.0) : null;
    if (!isl) {
      if (!pn) return { x, z };
      return this.clampToPier(pn, x, z, radius);
    }
    // bis zu drei Durchgänge: wer aus einem Objekt geschoben wird, kann im Nachbarobjekt landen (Haus mit Kisten davor)
    for (let pass = 0; pass < 3; pass++) {
    const x0 = x, z0 = z;
    const near = this.blockersNear(isl, x, z);
    for (let bi = 0; bi < near.length; bi++) {
      const b = near[bi];
      // 4.7C: niedrige Hindernisse bekommen beim ersten Gebrauch ihre Oberkante (Boden + Höhe)
      if (b.top === undefined && b.low !== undefined) b.top = this.islandHeight(isl, b.x, b.z) + b.low;
      // auf Traufhöhe oder darüber: die Wand liegt unter den Füßen
      if (y !== undefined && b.top !== undefined && y >= b.top - ROOF.step) continue;
      const dx = x - b.x, dz = z - b.z;
      if (b.hw !== undefined) {
        // Rechteck: nächsten Randpunkt suchen und um den Figurenradius herausschieben
        if (dx * dx + dz * dz > (b.r + radius) ** 2) continue;
        const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
        let lx = dx * c - dz * s, lz = dx * s + dz * c;
        const hw = b.hw, hd = b.hd ?? 0;
        const qx = Math.max(-hw, Math.min(hw, lx)), qz = Math.max(-hd, Math.min(hd, lz));
        const ex = lx - qx, ez = lz - qz, e = Math.hypot(ex, ez);
        if (e >= radius) continue;
        if (e > 1e-4) { lx = qx + (ex / e) * radius; lz = qz + (ez / e) * radius; }
        else if (hw - Math.abs(lx) < hd - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * (hw + radius);
        else lz = (lz < 0 ? -1 : 1) * (hd + radius);
        x = b.x + lx * c + lz * s; z = b.z - lx * s + lz * c;
        continue;
      }
      const d = Math.hypot(dx, dz);
      const min = b.r + radius;
      if (d < min && d > 0.0001) { x = b.x + (dx / d) * min; z = b.z + (dz / d) * min; }
    }
    if (x === x0 && z === z0) break;
    }
    // 4.6H: auf einem Dach (Füße mindestens auf Traufhöhe) sind höhere Teile Wände: Schornstein, Zinne, First eines Nachbarbaus
    if (y !== undefined && isl.roofs?.length) {
      const rs = this.roofsNear(isl, x, z);
      for (let k = 0; k < rs.length; k++) {
        const r = rs[k];
        if (y < r.eave - ROOF.step) continue;
        if (roofWall(r, x, z, y, _rw)) { x = _rw.x; z = _rw.z; }
      }
    }
    // bis an die Wasserlinie, nicht weiter (vorher bis 102 % des Radius – dort lag der Boden schon tief unter dem Strand)
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.hypot(dx, dz);
    const max = this.edge(isl, x, z) * (1 + isl.shelf * 0.16);
    if (d > max) {
      // 4.7C: keine unsichtbare Wand am Strand – die Spielfigur läuft ins Meer (Wasserlauf, `PlayerFoot`)
      if (free) return { x, z };
      // jenseits der Wasserlinie nur auf einem Steg weitergehen
      const pn2 = this.piers.length ? this.pierNear(x, z, 1.0) : null;
      if (pn2) return this.clampToPier(pn2, x, z, radius);
      x = isl.x + (dx / d) * max; z = isl.z + (dz / d) * max;
    }
    return { x, z };
  }

  /** Liegt (x, z) im Umkreis der Steg-Hindernisse? (Hüllrechteck, neu berechnet nach `touchPierBlockers` oder geänderter Zahl) */
  private nearPierBlockers(x: number, z: number, radius: number): boolean {
    const bb = this.pbBox, list = this.pierBlockers;
    if (bb.n !== list.length) {
      bb.x0 = bb.z0 = Infinity; bb.x1 = bb.z1 = -Infinity;
      for (const b of list) { bb.x0 = Math.min(bb.x0, b.x - b.r); bb.z0 = Math.min(bb.z0, b.z - b.r); bb.x1 = Math.max(bb.x1, b.x + b.r); bb.z1 = Math.max(bb.z1, b.z + b.r); }
      bb.n = list.length;
    }
    return x > bb.x0 - radius && x < bb.x1 + radius && z > bb.z0 - radius && z < bb.z1 + radius;
  }

  /** Punkt auf die Bohlen eines Stegs setzen: quer höchstens bis zum Rand, längs bis zur Spitze */
  private clampToPier(pn: { p: Pier; t: number; lat: number; len: number; cx: number; cz: number }, x: number, z: number, radius: number): { x: number; z: number } {
    const p = pn.p;
    const vx = (p.bx - p.ax) / pn.len, vz = (p.bz - p.az) / pn.len;
    // Längs- und Querkoordinate
    let u = (x - p.ax) * vx + (z - p.az) * vz;
    let l = (x - p.ax) * -vz + (z - p.az) * vx;
    const lim = Math.max(0.2, p.hw - Math.min(radius, 0.5) * 0.6);
    l = Math.max(-lim, Math.min(lim, l));
    u = Math.min(pn.len - 0.35, u);
    return { x: p.ax + vx * u - vz * l, z: p.az + vz * u + vx * l };
  }
}

/** 4.7C: so hoch über Deck bzw. Planke (m) sind die Füße über der Reling – darüber hält das Deck die Spielfigur nicht mehr */
export const RAIL_HOP = 0.6;

/** Laufende Brücke im Verbund: Beschreibung (Daten), aktuelle Lage und ob man darauf geht (Leitern: nur Klettern) */
export interface BridgeRt { def: BridgeDef; f: BridgeFrame; walk: boolean; ok: boolean }

const _a = { x: 0, y: 0, z: 0 };
const _b = { x: 0, y: 0, z: 0 };
const _rw = { x: 0, z: 0 };
const _sl = { s: 0, l: 0 };

/**
 * Gemeinsamer Boden: Insel mit Stegen (`IslandGround`), bis zu zwei aktive Schiffsdecks (eigenes und geentertes Schiff) und die aktiven
 * Brücken dazwischen (Gangway, Enterplanken, Leitern, Watweg zum Ufer). Eine gemeinsame `constrain`/`height`-Pipeline:
 *  1. Läufer MIT Höhenhinweis `y`: steht er auf einer Brücke (Grundriss im Streifen und Höhe innerhalb der Stufenhöhe), gilt die Brücke;
 *     sonst das Deck, in dessen Rumpf er steht, sonst Insel/Steg. Unter einer Brücke ist die Fläche gesperrt, solange die lichte Höhe
 *     unter `BRIDGE_CLEARANCE` liegt (man geht nicht quer in die Rampe).
 *  2. Aufrufer OHNE Hinweis (Gegner, Kamera, Effekte): das Deck, in dessen Rumpf der Punkt liegt, sonst Insel/Steg.
 * Brücken hängen an Ankern (fest in der Welt oder am Deck eines Schiffs); `update()` rechnet ihre Lage je Logikbild neu, ohne Allokation:
 * die bewegte Deckshöhe an der Bordwand (aus der Schiffsmatrix) und die feste Steg-/Uferhöhe ergeben die Neigung, die Brücke liegt bündig.
 */
export class CompositeGround implements Ground {
  readonly bridges: BridgeRt[] = [];
  private decks: DeckGround[] = [];

  constructor(readonly island: IslandGround) {}

  // ---------- Verwaltung ----------

  /** Aktive Decks setzen (höchstens zwei: eigenes Schiff und geentertes Schiff) */
  setDecks(...d: (DeckGround | null | undefined)[]) {
    this.decks.length = 0;
    for (const x of d) if (x && this.decks.length < 2) this.decks.push(x);
  }
  get deckCount() { return this.decks.length; }
  deckOf(shipId: string): DeckGround | null { for (const d of this.decks) if (d.shipId === shipId) return d; return null; }

  /** Brücke eintragen (ersetzt eine mit gleicher Kennung); `walk` = begehbar (Gangway, Planke, Watweg) */
  addBridge(def: BridgeDef, walk = def.kind !== 'ladder'): BridgeRt {
    this.removeBridge(def.id);
    const rt: BridgeRt = { def, f: makeFrame(), walk, ok: false };
    this.bridges.push(rt);
    this.resolve(rt);
    return rt;
  }
  removeBridge(id: string) {
    const i = this.bridges.findIndex((b) => b.def.id === id);
    if (i >= 0) this.bridges.splice(i, 1);
  }
  clearBridges() { this.bridges.length = 0; }
  bridge(id: string): BridgeRt | null { for (const b of this.bridges) if (b.def.id === id) return b; return null; }

  /** Anker in Weltkoordinaten; false, wenn das Deck nicht (mehr) aktiv ist */
  private anchor(a: Anchor, out: { x: number; y: number; z: number }): boolean {
    if (a.ref === 'world') { out.x = a.x; out.y = a.y; out.z = a.z; return true; }
    const d = this.deckOf(a.shipId);
    if (!d) return false;
    d.anchorInto(a.lx, a.lz, a.dy, out);
    return true;
  }

  private resolve(b: BridgeRt) {
    b.ok = this.anchor(b.def.a, _a) && this.anchor(b.def.b, _b);
    if (b.ok) setFrame(b.f, _a.x, _a.y, _a.z, _b.x, _b.y, _b.z);
  }

  /** Je Logikbild: Lage aller Brücken aus den Ankern (feste Steghöhe ↔ bewegte Deckshöhe) neu berechnen */
  update() { for (const b of this.bridges) this.resolve(b); }

  /** Lage auf einer Leiter (Anteil t, 0 = unten/Anfang) – für Kletter-Läufer */
  ladderAt(id: string, t: number, out: { x: number; y: number; z: number }): boolean {
    const b = this.bridge(id);
    if (!b || !b.ok) return false;
    const k = clamp01(t);
    out.x = b.f.ax + (b.f.bx - b.f.ax) * k;
    out.z = b.f.az + (b.f.bz - b.f.az) * k;
    out.y = b.f.ay + (b.f.by - b.f.ay) * k;
    return true;
  }
  ladderLength(id: string): number { const b = this.bridge(id); return b && b.ok ? spanLength(b.f) : 0; }

  // ---------- Boden ----------

  /** Höhe des Watwegs: Gelände unter Wasser, mindestens 0,5 m unter der Wasserlinie */
  private wadeH(x: number, z: number): number {
    const h = this.island.height(x, z);
    return Number.isFinite(h) ? Math.max(-0.5, h) : -0.5;
  }

  private bridgeH(b: BridgeRt, s: number, x: number, z: number): number {
    return b.def.kind === 'wade' ? this.wadeH(x, z) : frameHeight(b.f, s);
  }

  /** Brücke, auf der ein Läufer mit Höhe y an (x, z) steht (nächste in der Höhe); füllt `_sl` mit s und l */
  private pickBridge(x: number, z: number, y: number): BridgeRt | null {
    let best: BridgeRt | null = null, bd = Infinity, bs = 0, bl = 0;
    for (const b of this.bridges) {
      if (!b.walk || !b.ok || b.def.out < 0.98) continue;
      frameCoords(b.f, x, z, _sl);
      if (_sl.s < 0 || _sl.s > b.f.len || Math.abs(_sl.l) > b.def.hw + 0.12) continue;
      const dy = Math.abs(this.bridgeH(b, _sl.s, x, z) - y);
      const lim = b.def.kind === 'wade' ? 1.3 : BRIDGE_STEP;
      if (dy <= lim && dy < bd) { bd = dy; best = b; bs = _sl.s; bl = _sl.l; }
    }
    _sl.s = bs; _sl.l = bl;
    return best;
  }

  private deckAt(x: number, z: number, y?: number): DeckGround | null {
    for (const d of this.decks) if (d.inHull(x, z, y)) return d;
    return null;
  }

  /** Deck, in dessen Rumpfgrundriss ein Punkt liegt (null auf Insel, Steg und Brücke); mit Höhe im Schiffsraum des Läufers */
  deckAtPoint(x: number, z: number, y?: number): DeckGround | null { return this.decks.length ? this.deckAt(x, z, y) : null; }

  /** Steht ein Läufer mit Höhe y auf einer begehbaren Brücke? */
  onBridge(x: number, z: number, y: number): boolean { return this.bridges.length > 0 && this.pickBridge(x, z, y) !== null; }
  /** 4.9.8c-2: Brücke unter einem Läufer mit Höhe y, Längs- (s) und Querlage (l) in `out`; null ohne Brücke */
  bridgeUnder(x: number, z: number, y: number, out: { s: number; l: number }): BridgeRt | null {
    if (!this.bridges.length) return null;
    const b = this.pickBridge(x, z, y);
    if (b) { out.s = _sl.s; out.l = _sl.l; }
    return b;
  }

  height(x: number, z: number, y?: number): number {
    if (y !== undefined && this.bridges.length) {
      const b = this.pickBridge(x, z, y);
      if (b) return this.bridgeH(b, _sl.s, x, z);
    }
    const d = this.decks.length ? this.deckAt(x, z, y) : null;
    return d ? d.height(x, z, y) : this.island.height(x, z, y);
  }

  constrain(x: number, z: number, radius = 0.35, y?: number, free = false): { x: number; z: number } {
    if (y !== undefined && this.bridges.length) {
      const b = this.pickBridge(x, z, y);
      if (b) {
        const s = _sl.s;
        let l = _sl.l;
        const f = b.f, def = b.def;
        // Geländer nur zwischen den freien Enden; Enden über Deck/Steg lassen seitlich frei. 4.7C: im Sprung über das Geländer hinweg frei
        if (s >= def.freeA && s <= f.len - def.freeB && !(free && y > this.bridgeH(b, s, x, z) + RAIL_HOP)) {
          const lim = Math.max(0.25, def.hw - Math.min(radius, 0.45) * 0.7);
          l = Math.max(-lim, Math.min(lim, l));
        }
        return { x: f.ax + f.ux * s - f.uz * l, z: f.az + f.uz * s + f.ux * l };
      }
      // unter einer Rampe: gesperrt, solange die lichte Höhe zu klein ist (nicht quer in die Gangway laufen)
      for (const bb of this.bridges) {
        if (!bb.walk || !bb.ok || bb.def.kind === 'wade') continue;
        frameCoords(bb.f, x, z, _sl);
        if (_sl.s < 0 || _sl.s > bb.f.len || Math.abs(_sl.l) > bb.def.hw + radius) continue;
        const clear = frameHeight(bb.f, _sl.s) - y;
        if (clear > BRIDGE_STEP && clear < BRIDGE_CLEARANCE) {
          const edge = (bb.def.hw + radius + 0.03) * (_sl.l >= 0 ? 1 : -1);
          x = bb.f.ax + bb.f.ux * _sl.s - bb.f.uz * edge;
          z = bb.f.az + bb.f.uz * _sl.s + bb.f.ux * edge;
          break;
        }
      }
    }
    const d = this.decks.length ? this.deckAt(x, z, y) : null;
    return d ? d.constrain(x, z, radius, y, free) : this.island.constrain(x, z, radius, y, free);
  }
}
