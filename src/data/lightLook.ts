// Patch 4.94A – Licht-Look im Fighter-Stil („Jump Force“): alle Farben und Kurven als reine Daten (ohne three.js), damit sie prüfbar sind und
// nur an EINER Stelle stehen. Die Umgebung (world/environment.ts) schreibt daraus je Bild die geteilten Uniforms der Toon-Materialien
// (render/toon.ts: `toonShared`) – kein Shader-Schalter, kein neues Programm.

/** sRGB-Hex → linear RGB 0 … 1 (wie three.js `Color.set` im linearen Arbeitsfarbraum) */
export function hexLinear(hex: string): readonly [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}

/** Farben des zweifarbigen Kantenlichts und des Schatten-Terminators (Hex wie in der Art Direction, linear umgerechnet) */
export const FIGHTER_HEX = {
  /** warme Sonnenkante am Tag */
  rimDay: '#FFD89B',
  /** Mondkante in der Nacht */
  rimNight: '#9CC8FF',
  /** kühle Ozean-Gegenkante */
  rimOcean: '#38BDF8',
  /** warmes Streulicht unter der Haut an der Hell-Dunkel-Kante */
  terminator: '#FF9A76',
  /** Schiffslaternen an Heck, Deck und Mast */
  lantern: '#FF9E44',
} as const;

export const FIGHTER_LIGHT = {
  rimDay: hexLinear(FIGHTER_HEX.rimDay),
  rimNight: hexLinear(FIGHTER_HEX.rimNight),
  rimOcean: hexLinear(FIGHTER_HEX.rimOcean),
  terminator: hexLinear(FIGHTER_HEX.terminator),
  /** Helligkeit der warmen Kante: knapp über der Bloom-Schwelle (0,92), damit die Spitzen der Kante leuchten, ohne das Bild milchig zu machen */
  rimWarmK: 1.12,
  /** Helligkeit der kühlen Gegenkante (bleibt unter der Schwelle: zeichnet nur die Silhouette) */
  rimCoolK: 0.95,
  /** Stärke des Terminator-Streulichts */
  terminatorK: 0.9,
} as const;

/**
 * 4.9.6b – Figuren im Tageslicht der Welt (Hafen, See, Inseln): die Welt nimmt das Halbkugel-Licht seit 4.9.6a nur zu 22 % (`worldLight.hemiW`),
 * Figuren bekamen es weiter voll – dazu den sonnengetriebenen Stoff-Schimmer und die Himmelsspiegelung. Vor dem hellen, cyanblauen Hafenhimmel
 * wusch das helle Stoffe aus (Hemd blass und satiniert, Falten flach) und legte einen Himmelsschleier auf dunkles Leder. Bei klarem Tageslicht
 * verschiebt die Umgebung deshalb NUR auf Figuren das Gewicht vom Himmel zur Sonne (Uniform `toonShared.heroWorld`, kein neues Programm):
 * weniger Halbkugel-Licht, Stoff-Schimmer und Himmelsspiegelung, etwas mehr Sonne – die Lichtspitzen bleiben, wo sie waren, Schatten und
 * Falten werden tiefer. Nachts, im Sturm und auf den Studio-Bühnen bleibt alles bei 1 (Editor-Look unverändert).
 */
export const HERO_DAYLIGHT = {
  /** Abzug am Halbkugel-/Umgebungslicht der Figuren bei vollem Tageslicht (0,5 → die Hälfte bleibt) */
  amb: 0.5,
  /** Abzug am Stoff-Schimmer (abstehende Fasern) – die harte Mittagssonne zog sonst helle Satin-Bänder über jede Falte */
  sheen: 0.55,
  /** Abzug an der Himmelsspiegelung (IBL) auf Haut, Stoff und Leder (Metall behält seine Spiegelung) */
  env: 0.35,
  /** Zuschlag auf das direkte Licht (Sonne) der Figuren – hält die beleuchtete Seite so hell wie zuvor */
  sun: 0.15,
} as const;

/**
 * Gewichte [Umgebungslicht, Stoff-Schimmer, Himmelsspiegelung, direktes Licht] der Figuren für Sonnen-Sichtbarkeit `sunVis` (0 … 1) und
 * Eintrübung `greyK` (0 klar … 1 Sturmgrau): volles Tageslicht → 1 ∓ Wert aus `HERO_DAYLIGHT`, Nacht und Unwetter → 1.
 */
export function heroDaylight(sunVis: number, greyK: number, out: [number, number, number, number] = [1, 1, 1, 1]): [number, number, number, number] {
  const day = clamp01(sunVis) * (1 - clamp01(greyK));
  out[0] = 1 - HERO_DAYLIGHT.amb * day;
  out[1] = 1 - HERO_DAYLIGHT.sheen * day;
  out[2] = 1 - HERO_DAYLIGHT.env * day;
  out[3] = 1 + HERO_DAYLIGHT.sun * day;
  return out;
}

/**
 * 4.9.6e-1b – Welt im klaren Tageslicht („AAA-Finish“ Ankerglück): weniger Halbkugel- und Himmelslicht, kräftigere Sonne. Stein, Putz und Holz
 * bekommen tiefe, lesbare Schatten statt eines gleichmäßig hellen Schleiers. Nacht, Dämmerung ohne Sonne und Unwetter bleiben bei den
 * Grundwerten (`base`), die Studio-Bühnen nutzen die Welt-Materialien nicht.
 */
export const WORLD_DAYLIGHT = {
  base: { hemi: 0.22, ibl: 0.44, sun: 1.6 },
  day: { hemi: 0.15, ibl: 0.33, sun: 1.95 },
} as const;

/** [Halbkugel, Himmelskarte, Sonne] der Welt-Materialien für Sonnen-Sichtbarkeit und Eintrübung (stetig) */
export function worldDaylight(sunVis: number, greyK: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const day = clamp01(sunVis) * (1 - clamp01(greyK));
  const b = WORLD_DAYLIGHT.base, d = WORLD_DAYLIGHT.day;
  out[0] = b.hemi + (d.hemi - b.hemi) * day;
  out[1] = b.ibl + (d.ibl - b.ibl) * day;
  out[2] = b.sun + (d.sun - b.sun) * day;
  return out;
}

/**
 * 4.9.6e-1c – Warm/Kalt-Tageslicht der Welt (Karibik): die Sonne wird goldener, das Himmels-/Umgebungslicht in den Schatten kühler und etwas
 * schwächer (Faktoren auf die Lichtfarbe, linear; Helligkeit der Sonne ≈ 1, Himmel ≈ 0,9). Nacht, Dämmerung ohne Sonne und Unwetter: Weiß.
 */
export const WORLD_TINT = {
  sun: [1.1, 0.98, 0.8] as const,
  sky: [0.88, 0.95, 1.08] as const,
} as const;

/** Faktoren [Sonne r,g,b, Himmel r,g,b] für Sonnen-Sichtbarkeit und Eintrübung (stetig, wie `worldDaylight`) */
export function worldTint(sunVis: number, greyK: number, out: [number, number, number, number, number, number] = [1, 1, 1, 1, 1, 1]): [number, number, number, number, number, number] {
  const day = clamp01(sunVis) * (1 - clamp01(greyK));
  for (let i = 0; i < 3; i++) {
    out[i] = 1 + (WORLD_TINT.sun[i] - 1) * day;
    out[3 + i] = 1 + (WORLD_TINT.sky[i] - 1) * day;
  }
  return out;
}

/**
 * 4.9.6c – Welt-Kennung der Figuren-Feinzeichnung: die Umgebung legt diesen Hauch auf `uHeroWorld.w` (0,1 % mehr direktes Licht, unsichtbar),
 * die Studio-Bühnen (Editor, Face-Off, Klassen-Vorschau) halten genau 1. Der Figuren-Shader schaltet Strähnen-Glanzlinie, Blau-Sperre im Haar,
 * Stoff-Web und Leder-Körnung nur ein, wenn `uHeroWorld.w` über `HERO_DETAIL_GATE` liegt – kein neues Programm, kein `#define`, Editor-Look
 * bit-gleich.
 */
export const HERO_WORLD_MARK = 0.001;
/** Schwelle im Shader (zwischen 1 = Bühne und 1 + `HERO_WORLD_MARK` = Welt bei Nacht) */
export const HERO_DETAIL_GATE = 1.0005;

/** Farbe der Schiffslaternen als Zahl (für three.js-Lichter) */
export const LANTERN_LIGHT = parseInt(FIGHTER_HEX.lantern.slice(1), 16);

/** Rauheit der Eichenplanken: trocken und nass (Deck-Nässe 0 → 1) */
export const DECK_ROUGH = { dry: 0.78, wet: 0.22 } as const;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Rauheit der Planken bei Deck-Nässe `wet` (0 … 1) – dieselbe Kurve wie im Shader (`r · mix(1, wet/dry, Nässe)`) */
export function deckRoughness(wet: number): number {
  return DECK_ROUGH.dry * (1 + (DECK_ROUGH.wet / DECK_ROUGH.dry - 1) * clamp01(wet));
}

/**
 * Ziel der Deck-Nässe aus Seegang (`waves`: 1 = ruhige Dünung, > 2 = Sturm), Wind (0 … 1) und Regen-Nässe (0 … 1): Gischt kommt erst bei
 * bewegter See über die Reling, im Sturm sind die Planken ganz nass; Regen macht sie unabhängig vom Seegang nass.
 */
export function deckWetTarget(waves: number, wind: number, rainWet: number): number {
  const sea = clamp01((waves - 1.05) / 1.1) * (0.6 + 0.4 * clamp01(wind * 1.4));
  return clamp01(Math.max(sea, rainWet));
}

/** Sturm-Anteil 0 … 1 aus Bewölkungs-Grau und Lichtmenge des Wetters (für die Belichtung 1,16 im Sturm) */
export function stormOf(grey: number, light: number): number {
  return clamp01(grey * 1.1) * clamp01((1 - light) * 2.2);
}

/**
 * `uGodRayAlpha`: Stärke der Sonnenstrahlen aus Sonnen-Sichtbarkeit, Bewölkungs-Grau, Anteil der goldenen Stunde und Wolkendecke. Strahlen
 * brauchen Sonne UND Lücken: bei klarem Himmel schwach, bei aufgerissener Bewölkung (Decke 0,35 – 0,7) am stärksten, unter geschlossener
 * Decke und nachts keine. Zur goldenen Stunde bis 1,6-fach (warme Lichtkurve).
 */
export function godRayStrength(sunVis: number, grey: number, golden: number, cover: number): number {
  const gaps = 0.45 + 0.55 * Math.sin(Math.PI * clamp01((cover - 0.05) / 0.9));
  return clamp01(sunVis) * (1 - clamp01(grey) * 0.9) * gaps * (1 + 0.6 * clamp01(golden));
}
