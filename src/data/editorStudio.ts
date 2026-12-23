// Phase 4.6G – Studio des Charakter-Editors als reine Daten (ohne three.js): Kamera-Fokus, Haltungen und Lichtstimmungen.
// Lichtstimmungen wechseln nur Stärken und Farben – die Zahl der Lichter im Studio bleibt fest (kein Neuübersetzen der Shader).

/** Kamera-Fokus: Nahaufnahme, Kopf samt Hut, Oberkörper samt Mantel, ganze Figur; Beine und Rücken für die Anprobe */
export type StageFocus = 'gesicht' | 'kopf' | 'oberkoerper' | 'ganz' | 'beine' | 'ruecken';
/** Haltung auf dem Drehteller */
export type StagePose = 'hafen' | 'kampf' | 'erwachen';
/** Licht im Studio: helle Hafen-Sonne oder Nacht mit Laterne */
export type StageLight = 'sonne' | 'tag' | 'laterne';

/**
 * Kamera je Fokus: Abstand (Anteil der Ganzkörper-Entfernung), Blickhöhe (fest in m oder relativ zur Augenhöhe `fromHead`), Drehung zur Figur
 * und ob die Kamera dem Kopf nachgeht (Nahaufnahmen).
 */
export const STAGE_FOCUS: Record<StageFocus, { zoom: number; y: number; fromHead: number | null; yaw: number; follow: boolean }> = {
  gesicht: { zoom: 0.19, y: 1.58, fromHead: 0, yaw: 0.3, follow: true },
  kopf: { zoom: 0.27, y: 1.62, fromHead: 0.05, yaw: 0.4, follow: true },
  oberkoerper: { zoom: 0.46, y: 1.25, fromHead: -0.38, yaw: 0.55, follow: false },
  ganz: { zoom: 1, y: 0.95, fromHead: null, yaw: 0.5, follow: false },
  beine: { zoom: 0.52, y: 0.55, fromHead: null, yaw: 0.5, follow: false },
  ruecken: { zoom: 0.62, y: 1.1, fromHead: -0.5, yaw: Math.PI + 0.3, follow: false },
};

/**
 * Lichtstimmungen: [Farbe, Stärke] je Licht, Himmelslicht [oben, unten, Stärke], Laterne, Hintergrund, Kantenlicht der Figur, Boden.
 * Block C1: `accent` = leiser Laternen-Akzent bei Abendlicht (zweiter, warmer Glanzpunkt in Augen und auf Metall), `glow` = Nachglühen am
 * Horizont [Farbe, Stärke], `sea` = Wasser unter dem Horizont, `lamps` = ferne Hafenlaternen im Hintergrund, `floor` = Tönung der Decksplanken,
 * `lampGlow` = Glimmen der Hüft-Laterne (0 … 1, Nachtwert des Laternenglases).
 */
export const STAGE_LIGHTING: Record<StageLight, {
  key: [number, number]; back: [number, number]; fill: [number, number]; hemi: [number, number, number]; lantern: number;
  bgTop: number; bgBottom: number; rim: [number, number]; floor: number;
  accent: number; glow: [number, number]; sea: number; lamps: number; lampGlow: number;
}> = {
  // Block C1 – filmisches 3-Punkt-Licht im Abendhafen: Hauptlicht warm-golden (≈ 4 300 K, Weißabgleich der Kamera ≈ 5 200 K – golden, nicht
  // orange) seitlich von vorn, tiefblaues Meeres-Kantenlicht
  // von hinten, zurückhaltendes kühles Fülllicht (1 : 5 – mit 0,28 blieb ein Gesicht auf der Schattenseite beim Drehen der Figur fast schwarz),
  // Dämmerungs-Himmelslicht mit dunklem, warmem Bodenrückstrahl
  sonne: {
    key: [0xffe2c2, 2.5], back: [0x4f7dff, 2.1], fill: [0x93a8cf, 0.5], hemi: [0x8f9cc0, 0x4a3f38, 0.8], lantern: 0, accent: 0.9,
    bgTop: 0x050a16, bgBottom: 0x1a2440, glow: [0xffab5c, 0.3], sea: 0x05080f, lamps: 1, lampGlow: 0.8, rim: [0xffdcb0, 0.3], floor: 0x8e7a5a,
  },
  // Block C2 – Tageslicht an Deck: helles, fast weißes Sonnenlicht von vorn-seitlich, heller Himmel als weiches Fülllicht (Kontrast 1 : 3),
  // kühles Kantenlicht vom Meer; zum Beurteilen von Hautton, Narben, Bemalung und Stoffen. Nur Stärken und Farben – dieselben Lichter.
  tag: {
    key: [0xfff3e0, 2.7], back: [0xa9c8ff, 1.1], fill: [0xc2d3ea, 0.85], hemi: [0xbfd6f2, 0x6e6252, 1.15], lantern: 0, accent: 0,
    bgTop: 0x2f6fb4, bgBottom: 0x9cc3e4, glow: [0xfff1d2, 0.22], sea: 0x163f60, lamps: 0, lampGlow: 0, rim: [0xffffff, 0.22], floor: 0xa48f6e,
  },
  // 6.0 – Kerzenlicht: warmer Kajüten-Schein von vorn (Kerzen und Laterne ≈ 2 000 K), Mondblau nur noch als schmale Kante von hinten
  laterne: {
    key: [0xffb06a, 1.15], back: [0x7f96e8, 1.0], fill: [0xff9c5a, 0.36], hemi: [0x6a4a34, 0x2c1a10, 0.6], lantern: 6.5, accent: 0,
    bgTop: 0x080608, bgBottom: 0x2c1b14, glow: [0xff9440, 0.34], sea: 0x0a0708, lamps: 1.4, lampGlow: 1, rim: [0xffc890, 0.42], floor: 0x8a6846,
  },
};

/**
 * Block C1 – Bühnen-Aufbau (Meter): Lage der drei Lichter und der Laterne, Schattenkarte des Hauptlichts (eng um die Figur: 2048² auf
 * 3,4 × 3,1 m ≈ 1,6 mm je Texel – Hutkrempen beschatten die Augen, Haare Stirn und Nacken), Decksplanken.
 */
export const STAGE_RIG = {
  key: [4.0, 4.3, 3.4] as const,
  back: [-2.6, 2.3, -4.6] as const,
  fill: [-4, 1.5, 3] as const,
  lantern: [1.1, 1.55, 1.2] as const,
  shadow: { size: 2048, left: -1.7, right: 1.7, top: 2.45, bottom: -0.65, near: 3.6, far: 10.4, bias: -0.0005, normalBias: 0.006, radius: 2.2 },
  /** Radius des Decks, UV je Meter (die Decks-Textur wiederholt mit 0,3: schmale Planken wie an Bord), Rauheit (mal Karte ≈ 0,7: feucht-matt, der Abendhimmel
   * spiegelt nur streifend) und Stärke der Umgebungs-Spiegelung */
  deck: { r: 7, uvPerM: 5.2, rough: 0.92, envK: 0.5 },
} as const;
