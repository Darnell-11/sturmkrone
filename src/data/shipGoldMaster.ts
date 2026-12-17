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
import { deckHeightOf, mastHeightOf, rakeAt, sheerAt } from '../entities/ship/bowRig';
import { hullFnsOf, hullSideX, keelDraftOf, widthWith, HULL_VARIANTS, WALES } from '../entities/ship/hullMath';
import { HULL_WALL, SOCKET_COUNTS, STAIR_RUN, holeSockets, type HoleSocket, type LowerDeck, type SocketPlan } from './shipSockets';
import type { ShipClass } from './ships';

/** Klassen mit Gold-Master-Modell (Etappe 2: nur die Fregatte; Etappe 5 trägt die übrigen nach) */
export const GOLD_MASTER_IDS: readonly string[] = ['fregatte'];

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
  /** Spill (Ankerwinde) auf dem Hauptdeck */
  capstanZ: number;
  /** Stückpforten je Seite (z) und welche davon eine Kanone tragen (Index in die Kanonen 0 … can−1, −1 = keine) */
  ports: readonly { z: number; gun: number }[];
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
}

export const GOLD_MASTER: Readonly<Record<string, GoldMasterParams>> = {
  fregatte: {
    bulwarkT: 0.35, railH: 1.12,
    qStairX: 2.325, qStairW: 1.25, doorHalf: 0.8,
    fStairX: 1.3, fStairW: 1.1,
    lowerFloorY: 0.78, lowerCeil: -0.32, lowerLiner: 0.38,
    hatchX: 0, hatchW: 1.3, hatchZTop: -0.2,
    grating: { z0: 3.5, z1: 5.9, hx: 0.9 },
    capstanZ: 2.6,
    ports: [
      { z: -8.95, gun: -1 }, { z: -5.0, gun: -1 }, { z: -1.9, gun: 0 }, { z: 2.55, gun: 1 },
      { z: 3.95, gun: 2 }, { z: 5.35, gun: 3 }, { z: 6.75, gun: 4 }, { z: 11.5, gun: -1 },
    ],
    port: { w: 0.62, h: 0.56, sill: 0.3 },
    entry: { z: -3.3, half: 1.0 },
    frameStep: 2.4, frameOff: 1.2,
    rakeDeg: [4, 4.5, 5],
    deadeyes: [{ c: -0.3, step: 0.62 }, { c: -0.35, step: 0.62 }, { c: -0.3, step: 0.55 }],
    damage: { pumpX: 1.7, pumpZ: 0, crateZ: -7.2, crateSide: -1 },
  },
};

/** Achterdeck, Back und Unterdeck im Format von `ShipModel` */
export interface GmQuarter { z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number; flare: number; doorHalf: number; cabin: { zA: number; zB: number } }
export interface GmFore { z0: number; z1: number; top: number; stairX: number[]; stairW: number; stairLen: number }
export interface GmBlocker { cx: number; cz: number; hx: number; hz: number; cabin?: boolean; id: string }
export interface GmPort { i: number; z: number; gun: number; y: number; x: number }
export interface GmMast { z: number; h: number; rake: number; footY: number; pivotY: number; topY: number; deadeyes: number[]; chanY: number; chanX: number }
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
  frames: number[];
  beams: number[];
  blockers: GmBlocker[];
  /** Befestigungspunkte (Schiffsraum) */
  points: {
    helm: V3; binnacle: V3; bell: V3; capstan: V3;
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
    pump: { base: V3; pivot: V3; stand: V3; scupper: V3; leverLen: number };
    crate: { base: V3; hx: number; hz: number; h: number; stand: V3 };
  };
}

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

/** Unterdeck-Verkleidung (Innenkante der Wegerung zwischen den Spanten) bei (z, y) */
export function gmCeilingX(c: Pick<ShipClass, 'id' | 'L' | 'W' | 'decks'>, z: number, y: number): number {
  const D = deckHeightOf(c);
  return hullSideX(c, D, hullFnsOf(c.id), z, y) - HULL_WALL - 0.25;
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

/** Einzug der Bordwand über der Deckskante (m je m Höhe): Kastell fast senkrecht, Kuhl leicht eingezogen, Bug ausfallend */
export function gmTumble(c: ShipClass, z: number): number {
  const lay = gmZones(c);
  const t = 0.012 + (0.03 - 0.012) * sstep(lay.qz1 - 0.4, lay.qz1 + 1.2, z);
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

/** 4.9.8c-3: Lecks-Sockel einer Klasse – Gold-Master nach Spanten-Plan, sonst die gleichmäßige Verteilung (`holeSockets`) */
export function damageSocketsOf(c: ShipClass): HoleSocket[] {
  return holeSockets(c, gmSocketPlan(c));
}

/** Bauplan einer Klasse (null = kein Gold-Master) */
export function goldMasterLayout(c: ShipClass): GoldMasterLayout | null {
  const p = GOLD_MASTER[c.id];
  if (!p || !GOLD_MASTER_IDS.includes(c.id)) return null;
  const D = deckHeightOf(c), hk = Math.pow(Math.max(1, c.L / 24), 0.6), fn = hullFnsOf(c.id);
  const hw = (z: number) => gmHalfWidth(c, z);
  // ---- Achterdeck und Kajüte (gleiche Zahlen wie der alte Rumpfbau: Kajüte, Kamera und Trocken-Maske bleiben gleich) ----
  const castleH = Math.max(2.55, (1.2 + c.decks * 0.5) * hk);
  const sternLen = c.L * 0.22;
  const castleZ0 = -c.L / 2 + c.L * 0.02, castleZ1 = castleZ0 + sternLen;
  const top = castleH + 0.14;
  const quarter: GmQuarter = {
    z0: r3(castleZ0), z1: r3(castleZ1), top: r3(top), stairX: [-p.qStairX, p.qStairX], stairW: p.qStairW, stairLen: r3(top / 0.58), flare: 0,
    doorHalf: p.doorHalf, cabin: { zA: r3(castleZ0 + 0.16), zB: r3(castleZ1 - 0.16) },
  };
  // ---- Back ----
  const foreT0 = 0.46;
  const f0 = foreT0 * c.L / 2, fh = 0.9 + c.decks * 0.2, topF = fh + 0.12;
  const bowZ = c.L / 2 + rakeAt(1, c.L), bowTop = D + sheerAt(1, c.L);
  const fore: GmFore = { z0: r3(f0), z1: r3(c.L / 2 + rakeAt(1, c.L)), top: r3(topF), stairX: [-p.fStairX, p.fStairX], stairW: p.fStairW, stairLen: r3(topF / 0.58) };
  // ---- Unterdeck ----
  const drop = p.lowerFloorY - D;
  const z0 = r3(-c.L * 0.36), z1 = r3(c.L * 0.3);
  const half: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const z = z0 + (i / 16) * (z1 - z0);
    let w = Infinity;
    for (let k = 0; k <= 6; k++) w = Math.min(w, hullSideX(c, D, fn, z, p.lowerFloorY + (k / 6) * (D + p.lowerCeil - p.lowerFloorY)));
    half.push(r3(Math.max(0.4, w - HULL_WALL - p.lowerLiner)));
  }
  const run = Math.abs(drop) * STAIR_RUN;
  const masts: GmMast[] = c.masts.map((mz, mi) => {
    const z = mz * c.L, h = mastHeightOf(c, mi), dz = p.deadeyes[mi] ?? { c: -0.3, step: 0.6 };
    const deadeyes = [-2, -1, 0, 1, 2].map((k) => r3(z + dz.c + k * dz.step)).sort((a, b) => b - a);
    const chanY = D + sheerAt((z + dz.c) / (c.L / 2), c.L) + 0.62;
    return {
      z: r3(z), h: r3(h), rake: (p.rakeDeg[mi] ?? 4) * Math.PI / 180, footY: r3(p.lowerFloorY), pivotY: r3(D + h * 0.64), topY: r3(D + h),
      deadeyes, chanY: r3(chanY), chanX: r3(gmOuterTop(c, z + dz.c) + 0.5),
    };
  });
  const pillars = masts.filter((m) => m.z > z0 + 0.3 && m.z < z1 - 0.3).map((m) => ({ x: 0, z: m.z, r: 0.3 }));

  // ---- Stückpforten ----
  const portY = D + p.port.sill + p.port.h / 2;
  const ports: GmPort[] = p.ports.map((q, i) => ({ i, z: q.z, gun: q.gun, y: r3(portY), x: r3(gmOuterTop(c, q.z)) }));
  // ---- Spanten (Unterdeck) und Decksbalken ----
  const frames: number[] = [], beams: number[] = [];
  for (let z = Math.ceil((z0 - p.frameOff) / p.frameStep) * p.frameStep + p.frameOff; z <= z1 + 1e-6; z += p.frameStep) frames.push(r3(z));
  for (let z = Math.ceil((z0 - p.frameOff) / (p.frameStep / 2)) * (p.frameStep / 2) + p.frameOff; z <= z1 + 1e-6; z += p.frameStep / 2) beams.push(r3(z));
  // ---- Aufbauten an Deck (Blocker) ----
  const blockers: GmBlocker[] = [];
  const mr = 0.45;
  for (const m of masts) {
    if (m.z > castleZ1 && m.z < f0) blockers.push({ id: `mast${m.z}`, cx: 0, cz: m.z, hx: mr, hz: mr });
  }
  // Nagelbank um den Großmast (Belegnägel), Spill, Kanonen an den offenen Pforten
  const main = masts[Math.min(1, masts.length - 1)];
  blockers.push({ id: 'fiferail', cx: 0, cz: r3(main.z + 0.05), hx: 0.95, hz: 0.62 });
  blockers.push({ id: 'capstan', cx: 0, cz: p.capstanZ, hx: 0.55, hz: 0.55 });
  for (const q of ports) {
    if (q.gun < 0) continue;
    const inner = gmBulwarkInner(c, q.z);
    for (const s of [-1, 1]) blockers.push({ id: `gun${q.gun}${s > 0 ? 'L' : 'R'}`, cx: r3(s * (inner - 0.78)), cz: q.z, hx: 0.78, hz: 0.45 });
  }
  // 4.9.8c-3: Lenzpumpe (Stock, Gabel und Schwengel nach achtern) – der Griff bleibt frei, dort steht der Pumpende
  const dm = p.damage, leverLen = 1.45;
  blockers.push({ id: 'pump', cx: dm.pumpX, cz: dm.pumpZ, hx: 0.3, hz: 0.3 });
  const scupperX = gmOuterTop(c, dm.pumpZ);
  const crateHx = 0.36, crateHz = 0.62;
  const crateX = r3(dm.crateSide * (gmCeilingX(c, dm.crateZ, p.lowerFloorY + 0.3) - 0.06 - crateHx));
  const damage: GoldMasterLayout['damage'] = {
    pump: {
      base: [dm.pumpX, r3(D), dm.pumpZ], pivot: [dm.pumpX, r3(D + 1.08), dm.pumpZ], stand: [dm.pumpX, r3(D), r3(dm.pumpZ - leverLen - 0.35)],
      scupper: [r3(scupperX + 0.04), r3(D + 0.06), dm.pumpZ], leverLen,
    },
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
    capstan: [0, r3(D), p.capstanZ],
    sternLamps: [[0, r3(yT + 0.85), r3(gmGalleryZ(c, 0, yT) - 0.3)], ...[-1, 1].map((sd) => [r3(sd * 2.45), r3(yT + 0.7), r3(gmGalleryZ(c, (sd * 2.45) / xsT, yT) - 0.3)] as V3)],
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
  return {
    id: c.id, L: c.L, W: c.W, D: r3(D), hk: r3(hk), draft: r3(keelDraftOf(c)), deckY: r3(D), castleH: r3(castleH), foreH: r3(fh),
    quarter, fore, lower, ports, port: { ...p.port }, entry: { ...p.entry }, masts, frames, beams, blockers, points,
    bow: { z: r3(bowZ), top: r3(bowTop) }, stern: { z: r3(sternZ), bulge: r3(bulge), transomZ: r3(-c.L / 2) }, sockets, damage,
  };
}
