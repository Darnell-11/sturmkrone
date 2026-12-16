// Die drei Grafikstufen (Patch 4.94A). Werte hier ändern, nicht im Render-Code.
//
// **Ein Shader-Satz für alle Stufen.** Bis 4.9.3e änderte jeder Stufenwechsel die Zahl der Lichter (Schatten-Kaskaden 0 … 4, Laternen 0 … 6), den
// Laternen-Schatten, die Nachbearbeitung (an/aus) und feste Schleifenlängen – jedes beleuchtete Material brauchte je Stufe ein eigenes Programm
// (gemessen: 165 Programme auf einer Stufe, 859 nach zweimaligem Durchschalten aller fünf). Jetzt steht alles, was ein Programm bestimmt, EINMAL in
// `PIPELINE` und gilt für jede Stufe; die Stufen unterscheiden sich nur noch in Werten, die als Uniform, Pixelverhältnis oder Puffergröße wirken.
export const QUALITY_IDS = ['mobile', 'high', 'ultra'] as const;
export type QualityTier = (typeof QUALITY_IDS)[number];

/**
 * Feste Shader-Fassung aller Stufen. Jede Zahl hier steht in Programmtexten oder bestimmt die Lichtzahl der Szene – sie ist darum KEINE
 * Stufen-Einstellung. Wer hier etwas ändert, ändert die Programme aller Stufen gleichzeitig (ein Satz, kein Zuwachs beim Umschalten).
 */
export const PIPELINE = {
  /** Schatten-Kaskaden (je eine gerichtete Lichtquelle); die Kartengröße wählt die Stufe */
  cascades: 3,
  /** Umgebungsverdeckung: Suchrichtungen und Schritte je Richtung (Schleifenlängen im Shader) */
  ao: { dirs: 6, steps: 4 },
  /** Bildschirm-Spiegelungen: Strahlschritte */
  ssrSteps: 20,
  /** Lichtstreuung der Sonne im Bildraum: Proben je Bildpunkt */
  godRaySamples: 90,
  /** Echte Laternenlichter im `LampPool` (immer angelegt und sichtbar; unbenutzte haben Stärke 0) */
  lamps: 6,
  /** Kielwasser-Punkte im Meeres-Shader (Schleifenlänge; die Stufe begrenzt über `uWakeN`) */
  wake: 32,
} as const;

/** Stufen-Werte, die als Uniform in die geteilten Programme gehen (gleicher Programmtext, andere Zahl) */
export interface TierUniforms {
  /** `uQualityTier`: 0 Mobil, 1 Hoch, 2 Kino Ultra */
  tier: number;
  /** `uRimIntensity`: Stärke des zweifarbigen Kantenlichts */
  rim: number;
  /** `uCausticsStrength`: Lichtnetze am Meeresgrund und in der Gezeitenzone */
  caustics: number;
  /** `uGodRayAlpha`: Stärke der Sonnenstrahlen (Bildraum und Lichtkegel) */
  godRays: number;
  /** Kleinwellen-Lagen des Meeres (0,5 eine Lage, 1 drei Lagen) und Lichtstreuung in den Kämmen */
  waterK: number;
  sss: number;
  /** genutzte Kielwasser-Punkte (≤ PIPELINE.wake) und Schiffe mit Wasserverdrängung (≤ 6) */
  wakeN: number;
  hulls: number;
  /** Oktaven der Wolkendecke (3 … 6) */
  cloudOctaves: number;
}

export interface QualityConfig {
  label: string;
  description: string;
  /** Höchstes Pixelverhältnis der Stufe (4.94A): Kino Ultra bis 2,0, Hoch bis 1,5, Mobil 1,25 – 1,5 (`mobileDprCap`) */
  dprCap: number;
  /**
   * Schatten: immer `PIPELINE.cascades` Kaskaden (kaskadierte Schattenkarten, nah gestochen scharf, in der Ferne weich auslaufend bis `far` Meter).
   * Die Stufe wählt nur Kartengröße, Reichweite und Takt. `enabled` und `cascades` sind für alle Stufen gleich (Shader-Fassung).
   */
  /** smallRange: kleine Dinge (< 1,6 m: Figuren, Kisten, Pflanzen) werfen nur bis zu dieser Entfernung Schatten */
  /** stride: die nächste Kaskade wird alle `stride` Bilder neu gezeichnet (1 = jedes Bild), die ferneren entsprechend seltener */
  shadows: { enabled: boolean; mapSize: number; soft: boolean; cascades: number; far: number; smallRange: number; stride: number };
  /**
   * Nachbearbeitung: die Kette ist auf jeder Stufe dieselbe (ein Composer, dieselben Programme). `ambientOcclusion`/`ssr` = null und
   * `depthOfField` = false heißen nur: der Hilfsdurchgang wird übersprungen und der Effekt steht auf Stärke 0 – kein anderes Programm.
   */
  post: {
    enabled: boolean;
    bloom: boolean;
    /** 4.9.6a: immer false (PBR-Welt ohne Tusche-Konturen); das Feld bleibt für alte Schlüssel */
    outlines: boolean;
    colorGrading: boolean;
    godRays: boolean;
    depthOfField: boolean;
    /** Umgebungsverdeckung (Kontaktschatten in Ecken und an Übergängen); null = Durchgang aus */
    ambientOcclusion: AoConfig | null;
    /** Hitzeflimmern um Feuer, Explosionen und aufladende Kämpfer */
    heat?: boolean;
    /** Bildschirm-Spiegelungen (Wasser, Pfützen, spiegelnde Böden): Auflösung des Hilfsbilds; null = Durchgang aus */
    ssr?: { scale: number } | null;
  };
  /** Echtzeit-Planar-Spiegelung des Meeres (nur Kino Ultra): Auflösung relativ zum Bild, 0 = aus (dann spiegelt die HDR-Umgebungskarte) */
  planar: number;
  /** Kantenglättung im Post-Effekt-Puffer (0 = aus) */
  multisampling: number;
  /** Bezugs-Sichtweite in Metern für dichtes Wetter (Nebel, Sturm) und für Bewuchs-Sichtweiten */
  viewDistance: number;
  /**
   * Dunstweite bei klarem Wetter (Meter, 4.4.1): bis hierher löst sich alles in Luftperspektive auf (Inseln, Schiffe, Silhouetten). Muss unter der
   * Kamera-Fernebene bleiben (CAMERA_PLANES.far).
   */
  hazeRange: number;
  /** Bis zu dieser Entfernung werden Figuren (Bewohner, Gegner, Crew) gezeichnet */
  figureDistance: number;
  /** Genutzte Laternenlichter, die den nächsten Figuren folgen (≤ PIPELINE.lamps; die übrigen bleiben mit Stärke 0 in der Szene) */
  lamps: number;
  /** Wirft die nächste Laterne Schatten? (nur ein Wert der Schatten-Stärke: das Flag am Licht bleibt fest) */
  lampShadow: boolean;
  /** Multiplikator für Partikelmengen */
  particles: number;
  /** Detailstufe für Geometrie (Wellenauflösung, Wolkenzahl …) */
  detail: number;
  /** Auflösung der gemalten Texturen (1 = Standard, 4 = Ultra) und Texturfilterung; wirkt beim Start (kein Neu-Malen beim Umschalten) */
  textureScale: number;
  anisotropy: number;
  /**
   * Zusatzfaktor nur für die kleinen gemalten Texturen (Basis ≤ 256 px: Rumpfplanken, Pflaster, Erde, Rauch): Kino Ultra malt sie in 2048 px
   * (Basis 256 × textureScale × textureBoost). Große Basen (Deck 1024 px) bleiben bei Basis × textureScale.
   */
  textureBoost: number;
  /**
   * 4.9.8c-1: größte Kantenlänge der Figuren-Karten (Haut, Kleidung, Waffen) in Pixeln, 0 = Originalgröße. Hoch und Mobil verkleinern die
   * 2048²-Karten beim Laden auf 1024² (`render/figureTex.ts`, −1,6 GB Grafikspeicher im Hafen), Kino Ultra behält die volle Größe.
   */
  figureTexMax: number;
  /** Spiegelungen (IBL): Sekunden zwischen zwei Aufnahmen des Himmels (HDR-Umgebungskarte, PMREM) */
  ibl: number;
  /** Stufen-Uniforms der geteilten Programme */
  fx: TierUniforms;
  /** Sparstufe des Leistungs-Wächters (0 = keine), siehe render/watchdog.ts */
  budget?: number;
}

/** Horizont-basierte Umgebungsverdeckung (GTAO-Art), in reduzierter Auflösung berechnet; Richtungen und Schritte stehen in `PIPELINE.ao` */
export interface AoConfig {
  /** Auflösung der Berechnung relativ zum Bild */
  scale: number;
  /** Reichweite in Metern und Stärke */
  radius: number;
  intensity: number;
}

/**
 * Feste Schnittebenen der Spielkamera (Meter): nah 0,1 – nichts wird direkt vor der Kamera abgeschnitten;
 * fern 4800 – alles dahinter liegt im Nebel. Seit 4.3A reicht sie über die Horizont-Stufe der Inseln (HORIZON_LOD bis 4 500 m seit 4.3B, siehe
 * world/worldStreamer.ts): deren Silhouetten stehen nebelfrei am Horizont. Himmel (Kuppel 1000 m, Sonne 900 m, ohne Tiefe) und das Meer
 * bis zum Horizont werden auf die Fernebene gelegt statt abgeschnitten (sky.ts, ocean.ts). Tiefen-Effekte lesen die Werte von der Kamera.
 */
export const CAMERA_PLANES = { near: 0.1, far: 4800 };

/** Gemeinsamer Bild-Look aller Stufen */
export const RENDER_LOOK = {
  /**
   * Belichtung vor dem ACES-Filmic-Tonemapping (4.94A): Grundwert = Tag. Die Tagesphasen und der Sturm stellen sie über `phaseExposure` und
   * `stormExposure` ein: 1,08 am Tag, 1,16 zur goldenen Stunde und im Sturm.
   */
  exposure: 1.08,
  /**
   * Selektiver HDR-Bloom mit hoher Schwelle (4.94A: Schwelle 0,92, Stärke 0,36, Radius 0,52): beleuchtete Flächen bleiben darunter
   * (der Himmel ist auf `skyCap` begrenzt, Segel und Kreide mittags höchstens ~0,9), darüber liegen nur echte Lichtquellen: Sonnenglitzern auf
   * Wellen, Laternenflammen, Mündungsfeuer, Kantenlicht-Spitzen, Klingen-Auren, Sonnen- und Mondscheibe. Geringe Stärke, enger Radius –
   * nichts wird milchig.
   */
  bloom: { threshold: 0.92, smoothing: 0.12, intensity: 0.36, radius: 0.52 },
  /** Höchste Helligkeit des Himmels ohne Sonnen- und Mondscheibe (unter der Bloom-Schwelle) */
  skyCap: 0.86,
  /**
   * Schulter für BELEUCHTETE Flächen (Sand, Kreide, Segel, weiße Kleidung, Schaum): ab `knee` wird die Helligkeit weich gestaucht und nähert sich
   * `knee + 1 / shoulder` (0,883) – immer unter der Bloom-Schwelle. Nur Glanzlichter, Kantenlicht, Leuchten und Lichtquellen liegen darüber;
   * so bleibt der Bloom selektiv und heller Strand brennt weder aus noch wird er milchig (Sichtprüfung 4.94A).
   */
  litShoulder: { knee: 0.74, shoulder: 7 },
  /** dezente Vignette an den Bildrändern */
  vignette: { offset: 0.4, darkness: 0.3 },
  /**
   * Belichtung je Tagesphase als Faktor auf `exposure` (weich gemischt über world/timeOfDay.ts `phaseWeights`): Tag 1,08, goldene Stunde 1,16,
   * Morgengrauen dazwischen, nachts etwas offener für silbriges Mondlicht und tiefe, lesbare Schatten.
   */
  // 4.9.6e-1b: der Tag zieht auf 1,0 (vorher 1,08) – weniger ausgewaschen, mit `DAY_LIGHT_496E` (Environment) tiefere Schatten
  phaseExposure: { morgengrauen: 1.12 / 1.08, mittag: 1.0 / 1.08, goldeneStunde: 1.16 / 1.08, nacht: 1.2 / 1.08 },
  /** Belichtung im Sturm (Faktor auf `exposure`, mit der Wetter-Düsternis eingeblendet): 1,16 */
  stormExposure: 1.16 / 1.08,
};

/** Mobil Querformat: Pixelverhältnis 1,25 auf Geräten mit wenig Arbeitsspeicher (≤ 4 GB), sonst 1,5 */
export function mobileDprCap(memoryGb: number | null): number {
  return memoryGb !== null && memoryGb <= 4 ? 1.25 : 1.5;
}

const POST_ALL = { enabled: true, bloom: true, outlines: false, colorGrading: true, godRays: true, heat: true } as const;

export const QUALITY_TIERS: Record<QualityTier, QualityConfig> = {
  mobile: {
    label: 'Mobil Querformat',
    description: 'Für Handys und Tablets im Querformat und für schwache Rechner. Pixelverhältnis höchstens 1,25 – 1,5, kompakte Schattenkarten (512 px), HDR-Himmelsspiegelung auf dem Wasser, weniger Gischt- und Effekt-Teilchen, sparsamer Speicher (unter 900 MB).',
    dprCap: 1.5,
    shadows: { enabled: true, mapSize: 512, soft: false, cascades: PIPELINE.cascades, far: 110, smallRange: 30, stride: 2 },
    post: { ...POST_ALL, depthOfField: false, ambientOcclusion: { scale: 0.4, radius: 1, intensity: 0.8 }, ssr: null },
    planar: 0,
    multisampling: 2,
    viewDistance: 560,
    hazeRange: 2200,
    figureDistance: 78,
    lamps: 3,
    lampShadow: false,
    particles: 0.5,
    detail: 0.75,
    textureScale: 1,
    anisotropy: 4,
    textureBoost: 1,
    figureTexMax: 1024,
    ibl: 20,
    fx: { tier: 0, rim: 0.85, caustics: 0.7, godRays: 0.6, waterK: 0.5, sss: 0.7, wakeN: 14, hulls: 3, cloudOctaves: 4 },
  },
  high: {
    label: 'Hoch',
    description: 'Für Standard-PCs. Pixelverhältnis bis 2,0, HDR-Himmelsspiegelung auf dem Wasser, Schattenkarten 1024 px, Kontaktschatten, Bildschirm-Spiegelungen, ausgewogene Sonnenstrahlen und Teilchendichte.',
    // 4.9.8a-Hotfix: am PC volle Pixeldichte des Bildschirms (min(DPR, 2)) wie Kino Ultra – vorher 1,5 (auf 4K-Bildschirmen mit 200 %
    // Skalierung hochgezogen und weich)
    dprCap: 2,
    shadows: { enabled: true, mapSize: 1024, soft: true, cascades: PIPELINE.cascades, far: 220, smallRange: 45, stride: 1 },
    post: { ...POST_ALL, depthOfField: true, ambientOcclusion: { scale: 0.5, radius: 1.1, intensity: 0.85 }, ssr: { scale: 0.5 } },
    planar: 0,
    multisampling: 4,
    viewDistance: 800,
    hazeRange: 3300,
    figureDistance: 112,
    // 4.9.8a-Hotfix: alle sechs Lichter des Pools (kostet im Shader nichts: die Lichtzahl ist auf jeder Stufe gleich)
    lamps: 6,
    lampShadow: true,
    particles: 1,
    detail: 1,
    textureScale: 2,
    anisotropy: 8,
    textureBoost: 1,
    figureTexMax: 1024,
    ibl: 8,
    fx: { tier: 1, rim: 1, caustics: 1, godRays: 0.8, waterK: 1, sss: 1, wakeN: 24, hulls: 6, cloudOctaves: 5 },
  },
  ultra: {
    label: 'Kino Ultra',
    description: 'Für sehr starke PCs (RTX-5070-Ti-Klasse). Volle Auflösung (Pixelverhältnis bis 2,0), Echtzeit-Planar-Spiegelung der Schiffe, Laternen und Klippen auf dem Wasser, feinste Wellen und Lichtnetze, volle Sonnenstrahlen, Schattenkarten 2048 px, dichteste Gischt.',
    dprCap: 2,
    shadows: { enabled: true, mapSize: 2048, soft: true, cascades: PIPELINE.cascades, far: 380, smallRange: 90, stride: 1 },
    post: { ...POST_ALL, depthOfField: true, ambientOcclusion: { scale: 0.75, radius: 1.35, intensity: 1 }, ssr: { scale: 0.6 } },
    planar: 0.5,
    multisampling: 4,
    viewDistance: 960,
    hazeRange: 4300,
    figureDistance: 220,
    lamps: 6,
    lampShadow: true,
    particles: 2,
    detail: 1.6,
    textureScale: 4,
    anisotropy: 16,
    textureBoost: 2,
    figureTexMax: 0,
    ibl: 4,
    fx: { tier: 2, rim: 1.15, caustics: 1.25, godRays: 1, waterK: 1, sss: 1.15, wakeN: PIPELINE.wake, hulls: 6, cloudOctaves: 6 },
  },
};

export function lowerTier(t: QualityTier): QualityTier | null {
  const i = QUALITY_IDS.indexOf(t);
  return i > 0 ? QUALITY_IDS[i - 1] : null;
}

/** Alte Stufennamen (bis 4.9.3e: low/mid/high/max/ultra) auf die drei Stufen abbilden; unbekannt → null */
export function migrateTier(v: unknown): QualityTier | null {
  if (typeof v !== 'string') return null;
  if ((QUALITY_IDS as readonly string[]).includes(v)) return v as QualityTier;
  if (v === 'low' || v === 'mid') return 'mobile';
  if (v === 'max') return 'ultra';
  return null;
}

/**
 * Was eine Grafikstufe steuert (rein, für Anzeige und Prüfung): Pixel-Deckel, Schatten (Kartengröße × Kaskaden, Reichweite), Umgebungsverdeckung,
 * Wasser-Spiegelungen (1 HDR-Himmelskarte, 2 zusätzlich Bildschirm-Spiegelungen, 3 zusätzlich Echtzeit-Planar-Spiegelung), Sichtweite von
 * Bewuchs und Figuren (m) und die Entfernung, bis zu der Stoff, Haare und Ketten jedes Bild simuliert werden (m; Rig-Detailstufe „voll“).
 */
export interface TierFeatures { dprCap: number; shadowTexels: number; shadowFar: number; bloom: boolean; ao: number; waterReflections: 1 | 2 | 3; vegetation: number; figures: number; cloth: number }

export function tierFeatures(tier: QualityTier): TierFeatures {
  const c = QUALITY_TIERS[tier];
  const ao = c.post.ambientOcclusion;
  // Rig: volle Stoff-Simulation bis 22 m × Detailfaktor (Figuren-Sichtweite / 112, gedeckelt wie Character.setRigDetail)
  const rig = Math.max(0.45, Math.min(1.3, c.figureDistance / 112));
  return {
    dprCap: c.dprCap,
    shadowTexels: c.shadows.mapSize * c.shadows.cascades,
    shadowFar: c.shadows.far,
    bloom: c.post.bloom,
    ao: ao ? PIPELINE.ao.dirs * PIPELINE.ao.steps * ao.scale : 0,
    waterReflections: c.planar > 0 ? 3 : c.post.ssr ? 2 : 1,
    vegetation: c.viewDistance,
    figures: c.figureDistance,
    cloth: Math.round(22 * rig * 10) / 10,
  };
}

/**
 * Programm-Schlüssel einer Stufe (rein, für Tests): alles, was Shader-Programme bestimmt. Für alle Stufen und alle Sparstufen identisch –
 * genau das sichert, dass ein Stufenwechsel kein einziges Programm neu übersetzt.
 */
export function permutationKey(c: QualityConfig): string {
  const p = c.post;
  return [
    c.shadows.enabled ? 1 : 0, c.shadows.cascades, p.enabled ? 1 : 0, p.bloom ? 1 : 0, p.outlines ? 1 : 0, p.colorGrading ? 1 : 0, p.godRays ? 1 : 0, p.heat ? 1 : 0,
    PIPELINE.ao.dirs, PIPELINE.ao.steps, PIPELINE.ssrSteps, PIPELINE.godRaySamples, PIPELINE.lamps, PIPELINE.wake,
  ].join('|');
}
