// Aufstellungen der Startbildschirm-Bühne (6.0) als reine Daten: Keil der Armada, Gefecht im Orkan, Rudel der Leuchtnacht, Festungsinsel.
// Ausgeführt werden sie von `titleStage.ts`, geprüft in `tests/titleStage600.test.ts`.
import type { TitleSceneId } from './titleDirector';

/** Festungsinsel der Morgenrot-Szene */
export const TITLE_ISLAND = { id: 'sturmzahn', x: -1898, z: 1162 } as const;

export type StageShipId = 'fregatte' | 'fregatte2' | 'galeone' | 'gegner';

/** Platz der Schiffe im Keil hinter dem Flaggschiff (Plätze der Spieler-Armada) */
export const WEDGE: readonly { id: StageShipId; slot: number }[] = [{ id: 'fregatte', slot: 0 }, { id: 'fregatte2', slot: 1 }, { id: 'galeone', slot: 2 }];

/** Dichter als im Spiel: die vier Schiffe sollen als ein Verband im Bild stehen (Anteil der Seitenabstände der Armada) */
export const WEDGE_K = 0.86;

/** Liegeplätze der Fregatte: Reede vor Sturmzahn, Reede im Hafenbecken von Ankerglück */
export const ANCHOR = {
  dawn: { x: -2026, z: 1199, heading: 0.62, sails: 0 },
  town: { x: 46, z: 4, heading: -0.7, sails: 0 },
} as const;

/** Gewitterfront der Armada: Richtung neben der Front (rad), Abstand, Halbmesser (m), Stärke */
export const FRONT: readonly (readonly [number, number, number, number])[] = [[-0.52, 2100, 830, 1], [-0.04, 1850, 830, 1], [0.46, 2300, 930, 1]];

/** Dunstbänke über der Festungsinsel am Morgen: Mitte (x, z), Halbmesser (m), Dichte */
export const BANKS: readonly (readonly [number, number, number, number])[] = [[-1956, 1218, 52, 0.85], [-1868, 1186, 74, 1], [-1902, 1098, 66, 0.85]];

/** Gefecht im Orkan (s nach dem Schnitt): Breitseiten beider Schiffe und nahe Fehlschüsse (Lage in Schiffskoordinaten: zur Seite, nach vorn) */
export const DUEL = {
  /** Lage des Gegners: seitlich, voraus (m), Kurs relativ (rad) */
  foe: { side: 58, ahead: 21, turn: -0.22 },
  volleys: [{ t: 0.9, own: true }, { t: 3.1, own: false }, { t: 5.7, own: true }, { t: 8.0, own: false }, { t: 10.4, own: true }, { t: 11.7, own: false }],
  guns: 9,
  misses: [[1.9, 34, -13], [2.5, 48, 10], [4.3, 32, -23], [4.7, 42, 1], [6.8, 44, 16], [7.3, 35, -13], [9.1, 32, -20], [9.6, 39, 2], [11.4, 43, 14], [12.3, 34, -14]] as readonly (readonly [number, number, number])[],
};

/**
 * Wassersäulen eines nahen Fehlschusses (Seeschlacht-Effekt des Spiels, `battleFx().waterColumn`): eine hohe in der Mitte, zwei kleinere kurz darauf
 * daneben – zusammen eine breite, zerfallende Fontäne. [Abstand (m), Winkel (rad), Größe, Verzögerung (s)]
 */
export const GEYSER = [[0, 0, 2, 0], [2.9, 0.7, 1.4, 0.07], [3.6, 3.5, 1.05, 0.13]] as const;
/** Treffer im Rumpf des Gegners bzw. am eigenen: Verzögerung nach der Breitseite (s), Lage längs (Anteil der Länge), Höhe über dem Deck (m) */
export const HITS = [[0.62, -0.18, -0.4], [0.78, 0.12, 0.5], [0.97, 0.3, -0.7]] as const;

/** Möwen: Zahl, Kreismitte (fest oder zum Titelschiff), Halbmesser, Höhe (m) und Ton (Gegenlicht macht sie dunkel) je Szene */
export const FLOCK: Readonly<Partial<Record<TitleSceneId, { n: number; x: number; z: number; ship: boolean; r: number; h: number; tone: number }>>> = {
  abendgold: { n: 6, x: 4, z: -10, ship: true, r: 24, h: 25, tone: 0.62 },
  morgenrot: { n: 12, x: -1988, z: 1186, ship: false, r: 34, h: 27, tone: 0.34 },
  armada: { n: 8, x: 8, z: -84, ship: true, r: 34, h: 30, tone: 0.8 },
};
export const FLOCK_MAX = 12;

/**
 * Tiefflug der Leuchtnacht in Schiffskoordinaten (längs nach vorn, quer zur +x-Seite = im Bild links): die Kamera jagt dicht über die glühende
 * Lichtstraße auf das Schiff zu; weil das Schiff einen Bogen fährt, löst sich die Straße dabei nach links aus der Bildmitte. Anfang → Ende.
 */
export const GLOW_PASS = { along: [-94, -70], side: [-9.5, -12.5], y: [2.05, 2.75], dive: 0.5 } as const;
export interface GlowCam { a: number; l: number; y: number }
/** Kamera des Tiefflugs zum Fahrtanteil `e` (0 … 1, schon geglättet); eine Welle lang taucht sie tiefer */
export function glowCam(e: number, o: GlowCam): GlowCam {
  const G = GLOW_PASS;
  o.a = G.along[0] + (G.along[1] - G.along[0]) * e;
  o.l = G.side[0] + (G.side[1] - G.side[0]) * e * e * (1.6 - 0.6 * e);
  o.y = G.y[0] + (G.y[1] - G.y[0]) * e - G.dive * Math.sin(Math.PI * Math.min(1, e * 1.5)) * 0.5;
  return o;
}
/** Kielspur hinter einem Schiff der Bühne: Abschnitte (Zahl, Länge in m), Verbreiterung je Meter, Öffnung der Bugwellen-Arme je Meter */
export const WAKE = { day: { n: 4, len: 26, wide: 0.045, r: 0.4, arm: 0.3, armN: 2, armLen: 44 } } as const;

/**
 * Lichtstraße der Leuchtnacht: das Schiff fährt einen weiten Bogen (`bend` = Krümmung je Meter, + = nach rechts im Bild), hinter dem Ruder verdrillen
 * sich zwei schmale Lichtstränge, laufen auseinander und verglimmen auf die Kamera zu. Jeder Strang: `n` Stücke zu `len` Metern, Abstand `out` von der
 * Kiellinie (Anteil der Breite, dazu `open` je Meter), Schlingern `amp` + `ampK` je Meter auf `wave` Metern, Halbbreite `r` + `rK` je Meter, `fade` =
 * Strecke, auf der es auf ein Drittel verglimmt. `halo` = weicher Schein unter beiden. Je Bild kommt ein Drittel der Stücke dran (`parts`).
 * `hull`/`side` = Widerschein am Heck und an der Bordwand zur Kamera (geliehene Lampen: Stärke, Reichweite, Höhe über Wasser, Abstand)
 */
export const GLOW_ROAD = {
  bend: 0.003, n: 15, len: 6.2, out: 0.15, open: 0.018, amp: 0.2, ampK: 0.009, wave: 30, r: 0.44, rK: 0.0115, fade: 58, glow: 2, foam: 0,
  halo: { n: 6, len: 15.5, r: 2.2, rK: 0.05, glow: 0.15 }, bow: { n: 2, len: 26, open: 0.27, r: 0.5, glow: 0.9 }, parts: 3,
  hull: { lux: 24, dist: 18, y: 0.7, off: 4.4 }, side: { lux: 20, dist: 19, y: 0.6, off: 3.4 },
} as const;
/** Lage der Lichtstraße in Schiffskoordinaten: `d` Meter hinter dem Ruder, Strang `side` (±1, 0 = Mitte), `s` = gefahrene Strecke (die Schlingen bleiben im Wasser stehen) */
export function roadOffset(d: number, side: number, s: number, width: number): number {
  const R = GLOW_ROAD;
  return -0.5 * R.bend * d * d + side * (width * R.out + d * R.open) * Math.cos(((s - d) / R.wave) * Math.PI) + (R.amp + R.ampK * d) * Math.sin((s - d) / (R.wave * 0.37) + side * 1.9);
}

/** Abendlicher Hauptsteg: Leute der Bühne [z am Anfang, m/s längs (+ = zur Stadt), Abstand zur Stegmitte, Blick (rad, nur im Stand)] */
export const PIER = {
  /** Stegmitte (x bei z = 54 und z = −18), Höhe der Planken */
  x54: -6, x18: -2, y: 1.65,
  folk: [[43.5, 0, -1.75, 1.5], [15.5, 1.22, 0.95, 0], [48, -1.12, -0.35, 0], [21, 1.05, -1.2, 0], [58, -1.2, 1.5, 0]],
} as const;
export const pierX = (z: number): number => PIER.x18 + ((z + 18) / 72) * (PIER.x54 - PIER.x18);

/**
 * Delfine der Leuchtnacht: Startversatz in der Runde (0 … 1), Versatz quer und in der Tiefe (m), Periode (s), Anteil in der Luft, Sprunghöhe, Länge (m).
 * Zwei Paare springen im Wechsel, je Runde ein großer, ruhiger Bogen: das Tier kommt links aus der Tiefe, steigt über schwarzem Wasser zwischen
 * Menü und Schiff auf (schräg von der Seite gesehen, der Blick wandert zum Heck) und taucht vor der Lichtstraße wieder ein.
 */
export const POD = [
  [0.02, 1.2, 0, 3.7, 0.5, 2.6, 3.6], [0.12, 0.8, 4.5, 3.7, 0.5, 2.2, 3.3], [0.52, 3.4, -0.6, 3.7, 0.5, 2.7, 3.7], [0.63, 3, 3.6, 3.7, 0.5, 2.1, 3.2],
] as const;
/** Bahn des Rudels vor der Kamera: Tiefe (m) und Lage quer zur Blickachse (m, + = links) am Anfang und Ende einer Runde */
export const POD_PATH = { depth: [23, 11.5], side: [11.5, -2], rise: 0.32, vary: 0.9, sink: 1.5 } as const;
export interface PodSpot { a: number; l: number; y: number; u: number }
/** Höhe eines Delfins über dem Wasser (`leapHeight`) wird hereingereicht: Ort eines Tiers in Schiffskoordinaten zur Szenenzeit `t` (`cam` = Kamera dieses Augenblicks) */
export function podSpot(i: number, t: number, cam: GlowCam, leap: (t: number, per: number, jump: number, top: number) => number, o: PodSpot): PodSpot {
  const [off, side, deep, per, jump, top] = POD[i], P = POD_PATH;
  // `rise` = Rundenanteil, bei dem das Tier auftaucht; jede Runde liegt ein wenig anders (`vary`), sonst wiederholte sich das Bild
  const w = t / per + off, n = Math.floor(w), u = w - n;
  const d = P.depth[0] + (P.depth[1] - P.depth[0]) * u + deep + P.vary * Math.sin(n * 2.1 + i * 1.7);
  o.u = u;
  o.a = cam.a + d;
  // quer zur Blickachse Kamera → Schiff (die Achse läuft vom Kamerastand auf die Schiffsmitte zu)
  o.l = cam.l * (1 - d / Math.max(20, -cam.a)) + P.side[0] + (P.side[1] - P.side[0]) * u + side + P.vary * Math.cos(n * 2.9 + i * 0.8);
  // die Runde beginnt und endet unter Wasser: dort springt das Tier an den Anfang zurück
  o.y = leap((u + 1 - P.rise) * per, per, jump, top);
  // unter Wasser weich bis `sink` Meter tiefer als im Spiel: eine herausragende Rückenflosse las sich im dunklen Vordergrund als schwarzer Splitter
  const ph = (u + 1 - P.rise) % 1;
  if (ph > jump) { const q = Math.sin((Math.PI * (ph - jump)) / (1 - jump)); o.y -= P.sink * q * q; }
  return o;
}
