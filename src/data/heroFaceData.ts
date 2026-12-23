// Patch 4.9.5b – Gesichter der Hero-Figuren: Maße der Grundkörper, gezeichnete Züge (Augen, Brauen, Wimpern, Make-up, Zeichen) und Vorlagen.
// Rein (ohne three.js). Maße im Raum des Körpernetzes (Meter, y oben, −z vorn), vermessen mit tools/hero/face_bake.py (Frontalbild der Körpertextur).
import type { CharacterLook, Gender } from './characterParts';
import { HERO_SLIDERS, decodeShape, encodeShape } from './heroWear';
import { HERO_EYE_TONES, HERO_HAIR_TONES } from './heroPalettes';

/** Vermessene Züge eines Grundkörpers */
export interface HeroFaceGeo {
  /** Ausschnitt des Gesichts-Grundbilds (face_<sex>.webp): x0, y0, Breite, Höhe */
  box: [number, number, number, number];
  /** Lidspalte je Seite: |x| der Mitte, y, halbe Breite, Oberlid, Unterlid; Iris-Radius */
  eye: { x: number; y: number; z: number; half: number; up: number; lo: number; ir: number };
  /** Lippen: Mitte y, halbe Breite, Ober-/Unterkante (y). Block C2.5: `seam` = Lippenspalt in der Mitte, `cx`/`cy` = gemalter Mundwinkel
   *  (aus face_<sex>.webp vermessen; `half`/`y` bleiben für die Stoppeln b1 – b3 unverändert) */
  mouth: { y: number; z: number; half: number; up: number; lo: number; seam: number; cx: number; cy: number };
  /** Brauen (über der Augenmitte, |x|): innerer Ansatz, Bogenspitze, Ende */
  brow: { inX: number; inY: number; peakX: number; peakY: number; outX: number; outY: number };
  /** Lage für die Gesichtsfelder (heroFace.ts) */
  noseTip: [number, number, number];
  chin: [number, number, number];
  jaw: [number, number];
  cheek: [number, number];
  /** Schädelmitte (y, z) */
  skull: [number, number];
}

export const HERO_FACE: Record<Gender, HeroFaceGeo> = {
  male: {
    box: [-0.085, 1.5057, 0.17, 0.2125],
    eye: { x: 0.0345, y: 1.6401, z: -0.0729, half: 0.012, up: 0.0044, lo: 0.0044, ir: 0.0054 },
    mouth: { y: 1.5677, z: -0.0961, half: 0.0167, up: 1.5765, lo: 1.5589, seam: 1.5694, cx: 0.0265, cy: 1.5679 },
    brow: { inX: 0.0135, inY: 0.0095, peakX: 0.037, peakY: 0.0135, outX: 0.0525, outY: 0.0112 },
    noseTip: [0, 1.595, -0.1136], chin: [0, 1.5233, -0.0797], jaw: [0.0617, 1.5467], cheek: [0.055, 1.61], skull: [1.6527, 0.0173],
  },
  female: {
    box: [-0.085, 1.3512, 0.17, 0.2125],
    eye: { x: 0.0335, y: 1.4859, z: -0.0544, half: 0.0126, up: 0.0045, lo: 0.0046, ir: 0.0055 },
    mouth: { y: 1.4244, z: -0.0653, half: 0.0172, up: 1.433, lo: 1.4159, seam: 1.425, cx: 0.0235, cy: 1.4247 },
    brow: { inX: 0.014, inY: 0.0112, peakX: 0.036, peakY: 0.0162, outX: 0.0495, outY: 0.0128 },
    noseTip: [0, 1.4489, -0.0818], chin: [0, 1.3891, -0.0515], jaw: [0.052, 1.4053], cheek: [0.05, 1.46], skull: [1.4982, 0.0257],
  },
};

/**
 * Block C2 – Gesichts-Leinwand je Figur (EINE Zeichenfläche, EINE Textur): links die Bemalung über dem Gesicht (gleiche Frontalprojektion wie das
 * Grundbild, durchscheinend), rechts ein Datenfeld in Viertel-Auflösung (R = Stoppel-Dichte, G = Hals-Tinte) von 13 cm unter dem Kinn bis
 * 10 cm darüber. Maße in Pixeln der Zeichenfläche (Ursprung oben links) bei `size`; kleinere Flächen skalieren alles mit.
 */
/** Haut-Bezugston der Hero-Körper: Hautfarbe ÷ Bezugston = Tönung der Hauttextur (heroKit) */
export const HERO_SKIN_REF = '#D8A585';
/**
 * Mittlere Farbe der Gesichts-Grundbilder auf Wangenhöhe (linear, gemessen an `face_<sex>.webp`): Tönung × dieser Wert = die Hautfarbe, die im
 * Gesicht wirklich auf dem Bildschirm steht. Die Gesichts-Leinwand mischt ihre Hauttöne (Rötung, Falten, Narben) relativ dazu.
 */
export const FACE_ALBEDO: Record<Gender, readonly [number, number, number]> = { male: [0.505, 0.269, 0.191], female: [0.458, 0.236, 0.16] };

export const FACE_CAN = {
  size: 1024,
  face: { x: 0, y: 0, w: 768, h: 960 },
  data: { x: 776, y: 16, w: 240, h: 325 },
  /** Datenfeld im Netzraum: x0, Breite, Tiefe unter dem Kinn, Höhe (m) */
  dataX0: -0.085, dataW: 0.17, dataBelow: 0.13, dataH: 0.23,
} as const;

/** Natürliche Augenfarben (Editor; Block C2: benannte Töne in data/heroPalettes.ts) */
export const HERO_EYE_COLORS: readonly string[] = HERO_EYE_TONES.map((t) => t.hex);

/** Brauenformen: Bogenhöhe (× Grundbogen), Lage der Bogenspitze (0 innen … 1 außen), Dicke innen/außen (m), Kantenschärfe */
export const BROW_SHAPES = [
  { id: 'gerade', label: 'Natürlich', arch: 0.35, peak: 0.55, thIn: 0.0042, thOut: 0.002, edge: 0.6 },
  { id: 'bogen', label: 'Geschwungen', arch: 1.0, peak: 0.66, thIn: 0.0036, thOut: 0.0014, edge: 0.75 },
  { id: 'buschig', label: 'Buschig', arch: 0.5, peak: 0.6, thIn: 0.0058, thOut: 0.003, edge: 0.4 },
  { id: 'schmal', label: 'Schmal', arch: 0.85, peak: 0.64, thIn: 0.0025, thOut: 0.001, edge: 0.85 },
  { id: 'markant', label: 'Markant', arch: 0.8, peak: 0.72, thIn: 0.005, thOut: 0.0018, edge: 0.7 },
] as const;

/** Lidschatten- und Lippenfarben */
export const SHADOW_COLORS = ['#4A4448', '#6B4A3A', '#8A6A3E', '#5E3A4E', '#2F4E6B', '#4A5A3A', '#8A3A2A', '#B08A3E'] as const;
export const LIP_COLORS = ['#B8706A', '#C97F86', '#8E3A4E', '#A8282A', '#D0644A', '#7A4A3A', '#6A2E40', '#D9A396'] as const;

/** Narben und Tätowierungen (Index 1 … 8; 0 = keine). `tattoo`: Tinte statt heller Narbe */
export const FACE_MARKS = [
  { id: 'keine', label: 'Keine', tattoo: false },
  { id: 'klinge', label: 'Klingennarbe', tattoo: false },
  { id: 'wange', label: 'Wangennarbe', tattoo: false },
  { id: 'kinn', label: 'Kinnkerbe', tattoo: false },
  { id: 'brand', label: 'Brandnarbe', tattoo: false },
  { id: 'wellen', label: 'Wellen-Tätowierung', tattoo: true },
  { id: 'sterne', label: 'Sternbild-Tätowierung', tattoo: true },
  { id: 'kompass', label: 'Stirnzeichen', tattoo: true },
  { id: 'kinnlinien', label: 'Kinnlinien', tattoo: true },
] as const;

/** Block C2 – Stoppeln auf der Haut (Gesichts-Leinwand, Datenfeld R; kein Netz, 0 Clipping) */
export const STUBBLE_STYLES = [
  { id: 'keine', label: 'Glatt rasiert' },
  { id: 'dreitage', label: '3-Tage-Stoppeln' },
  { id: 'korsar', label: 'Korsaren-Stoppeln' },
  { id: 'anker', label: 'Anker-Bart' },
] as const;

/** Block C2 – Narben (gezeichnet auf der Gesichts-Leinwand; Seite = `markSide`) */
export const FACE_SCARS = [
  { id: 'keine', label: 'Keine' },
  { id: 'auge', label: 'Augen-Narbe' },
  { id: 'wange', label: 'Wangen-Narbe' },
  { id: 'nase', label: 'Nasen-Narbe' },
  { id: 'lippe', label: 'Lippen-Narbe' },
] as const;

/** Block C2 – Piraten-Kajal und Kriegsbemalung */
export const WAR_PAINTS = [
  { id: 'keine', label: 'Keine' },
  { id: 'kajal', label: 'Piraten-Kajal' },
  { id: 'band', label: 'Augenband' },
  { id: 'streifen', label: 'Kriegsstreifen' },
  { id: 'sturm', label: 'Sturmzeichen' },
] as const;
export const PAINT_COLORS = [
  { id: 'kohle', label: 'Kohle', hex: '#1B1B1D' },
  { id: 'blutrot', label: 'Blutrot', hex: '#7A1A16' },
  { id: 'tiefblau', label: 'Tiefblau', hex: '#16304E' },
  { id: 'asche', label: 'Asche', hex: '#C9C6BD' },
] as const;

/** Block C2 – maritime Tätowierungen: Gesicht (Leinwand) und Hals (Datenfeld G; `neck`) */
export const FACE_TATTOOS = [
  { id: 'keine', label: 'Keine', neck: false },
  { id: 'anker', label: 'Anker (Wange)', neck: false },
  { id: 'kompass', label: 'Kompassrose (Stirn)', neck: false },
  { id: 'wellen', label: 'Wellen (Schläfe)', neck: false },
  { id: 'dreizack', label: 'Dreizack (Wange)', neck: false },
  { id: 'punkte', label: 'Seefahrer-Punkte', neck: false },
  { id: 'hals_anker', label: 'Anker (Hals)', neck: true },
  { id: 'hals_kompass', label: 'Kompassrose (Hals)', neck: true },
  { id: 'hals_wellen', label: 'Wellenband (Hals)', neck: true },
] as const;

/** Block C2 – Milchauge (trübe Iris) und Kerbe in der Braue */
export const BLIND_EYES = [{ id: 'keins', label: 'Keins' }, { id: 'links', label: 'Linkes Auge' }, { id: 'rechts', label: 'Rechtes Auge' }] as const;
export const BROW_CUTS = [{ id: 'keine', label: 'Keine' }, { id: 'links', label: 'Linke Braue' }, { id: 'rechts', label: 'Rechte Braue' }] as const;

/**
 * Gesichts-Bemalung im Aussehen (`look.facePaint`): ein Zeichen je Feld wie die Regler (0 … 34). `u` = Anteil 0 … 1, `e` = Auswahl (Index).
 * Felder hinten anhängen – ältere Kodierungen bleiben gültig.
 */
export const PAINT_FIELDS = [
  { id: 'browShape', kind: 'e', max: BROW_SHAPES.length - 1 },
  { id: 'browThick', kind: 'u' },
  { id: 'lashes', kind: 'u' },
  { id: 'liner', kind: 'u' },
  { id: 'shadowCol', kind: 'e', max: SHADOW_COLORS.length - 1 },
  { id: 'shadow', kind: 'u' },
  { id: 'lipCol', kind: 'e', max: LIP_COLORS.length - 1 },
  { id: 'lip', kind: 'u' },
  { id: 'blush', kind: 'u' },
  { id: 'freckles', kind: 'u' },
  { id: 'mark', kind: 'e', max: FACE_MARKS.length - 1 },
  { id: 'markSide', kind: 'e', max: 1 },
  // Block C2 – Felder 13 … 21 (ältere Programme lesen nur die ersten zwölf Zeichen): Stoppeln, Narbe, Bemalung, Tätowierung, Wetterung,
  // Milchauge, Brauen-Kerbe, eigene Bartfarbe (0 = wie das Haar, sonst Platz + 1 in HERO_HAIR_TONES)
  { id: 'stubble', kind: 'e', max: STUBBLE_STYLES.length - 1 },
  { id: 'scar', kind: 'e', max: FACE_SCARS.length - 1 },
  { id: 'warpaint', kind: 'e', max: WAR_PAINTS.length - 1 },
  { id: 'paintCol', kind: 'e', max: PAINT_COLORS.length - 1 },
  { id: 'tattoo', kind: 'e', max: FACE_TATTOOS.length - 1 },
  { id: 'weather', kind: 'u' },
  { id: 'blind', kind: 'e', max: BLIND_EYES.length - 1 },
  { id: 'browCut', kind: 'e', max: BROW_CUTS.length - 1 },
  { id: 'beardCol', kind: 'e', max: HERO_HAIR_TONES.length },
] as const;
/** Zahl der Felder bis 4.9.5b Block C1 (kürzere Kodierungen = Gesicht ohne Leinwand) */
export const PAINT_LEGACY_FIELDS = 12;
export type PaintId = (typeof PAINT_FIELDS)[number]['id'];
export type FacePaint = Record<PaintId, number>;

const CODE = '0123456789abcdefghijklmnopqrstuvwxy';
const TOP = CODE.length - 1;

/** Grundwerte der Felder aus Block C2 (nichts gezeichnet) */
const PAINT_C2 = { stubble: 0, scar: 0, warpaint: 0, paintCol: 0, tattoo: 0, weather: 0, blind: 0, browCut: 0, beardCol: 0 } as const;

/** Grundwerte je Geschlecht (ohne gespeicherte Bemalung) */
export function defaultPaint(g: Gender): FacePaint {
  return g === 'female'
    ? { browShape: 1, browThick: 0.45, lashes: 0.75, liner: 0.2, shadowCol: 1, shadow: 0.15, lipCol: 0, lip: 0.25, blush: 0.15, freckles: 0, mark: 0, markSide: 0, ...PAINT_C2 }
    : { browShape: 0, browThick: 0.55, lashes: 0.4, liner: 0, shadowCol: 0, shadow: 0, lipCol: 0, lip: 0, blush: 0, freckles: 0, mark: 0, markSide: 0, ...PAINT_C2 };
}

export function decodePaint(code: string | undefined, g: Gender): FacePaint {
  const p = defaultPaint(g);
  if (typeof code !== 'string') return p;
  PAINT_FIELDS.forEach((f, i) => {
    const k = CODE.indexOf(code[i] ?? '');
    if (k < 0) return;
    p[f.id] = f.kind === 'e' ? Math.min(f.max, k) : k / TOP;
  });
  return p;
}

export function encodePaint(p: Partial<FacePaint>, g: Gender): string {
  const d = defaultPaint(g);
  return PAINT_FIELDS.map((f) => {
    const v = p[f.id] ?? d[f.id];
    const k = f.kind === 'e' ? Math.max(0, Math.min(f.max, Math.round(v))) : Math.round(Math.max(0, Math.min(1, v)) * TOP);
    return CODE[k];
  }).join('');
}

/**
 * Block C2: trägt das Aussehen die Gesichts-Leinwand? Nur Kodierungen mit den Feldern aus Block C2 (länger als zwölf Zeichen) – ältere Stände,
 * Stadtleute und Gegner behalten ihr Gesicht ohne Leinwand unverändert (und brauchen keine eigene Textur).
 */
export function hasFaceCanvas(look: Pick<CharacterLook, 'facePaint'>): boolean {
  return typeof look.facePaint === 'string' && look.facePaint.length > PAINT_LEGACY_FIELDS;
}

/** Block C2: Bemalung eines Aussehens in voller Länge (alle Felder) – der Editor arbeitet nur mit dieser Fassung */
export function fullPaint(look: Pick<CharacterLook, 'facePaint' | 'gender'>): string {
  const g: Gender = look.gender === 'female' ? 'female' : 'male';
  return encodePaint(decodePaint(look.facePaint, g), g);
}

/** Block C2: eigene Bartfarbe eines Aussehens (null = wie das Haar) */
export function beardHexOf(look: Pick<CharacterLook, 'facePaint' | 'gender' | 'beardColor'>): string | null {
  if (look.beardColor) return look.beardColor;
  const k = Math.round(paintOf(look).beardCol);
  return k > 0 ? HERO_HAIR_TONES[k - 1]?.hex ?? null : null;
}

/** Bemalung eines Aussehens (fehlt sie: Grundwerte des Geschlechts) */
export function paintOf(look: Pick<CharacterLook, 'facePaint' | 'gender'>): FacePaint {
  return decodePaint(look.facePaint, look.gender === 'female' ? 'female' : 'male');
}

/** Gesichts-Vorlage: Regler (Kennung → −1 … 1), Augenfarbe, Hautton und Bemalung */
export interface FacePreset { id: string; label: string; shape: Record<string, number>; eye: string; skin: string; paint: Partial<FacePaint> }

/**
 * Block C2 – zwölf Archetypen (sechs je Grundfigur): deutliche Gesichtszüge über die echten Regler, dazu Brauen, Augen, Hautton und dezenter
 * Haut-Charakter (Wetterung, Stoppeln, Narbe, Bemalung). Auf einem Übersichtsbogen sofort zu unterscheiden.
 */
export const FACE_PRESETS: Record<Gender, readonly FacePreset[]> = {
  male: [
    { id: 'freibeuter', label: 'Freibeuter', eye: '#7A5A2E', skin: '#DDA77F',
      shape: { kiefer: 0.65, kinn: 0.45, wangen: 0.3, gesichtsform: 0.1, brauen: -0.25, brauenwinkel: 0.3, nasenruecken: 0.4, nase: 0.15 },
      paint: { browShape: 4, browThick: 0.65, stubble: 1, weather: 0.35 } },
    { id: 'korsar', label: 'Korsar', eye: '#A87A3A', skin: '#B87C52',
      shape: { gesichtsform: 0.65, wangen: 0.8, kiefer: -0.1, kinn: 0.6, augen: -0.25, augenwinkel: 0.65, nase: -0.2, nasenruecken: 0.75, brauenwinkel: 0.6, brauen: -0.15 },
      paint: { browShape: 3, browThick: 0.55, stubble: 2, warpaint: 1, paintCol: 0, scar: 2, markSide: 0, weather: 0.3 } },
    { id: 'offizier', label: 'Offizier', eye: '#4A6E96', skin: '#F0C8A8',
      shape: { gesichtsform: 0.25, kiefer: 0.4, kinn: 0.3, wangen: 0.45, nase: -0.35, nasenruecken: 0.3, brauen: 0.2, brauenwinkel: 0.15, lippen: -0.3, mund: -0.15 },
      paint: { browShape: 0, browThick: 0.5, weather: 0.08 } },
    { id: 'seebaer', label: 'Seebär', eye: '#8FB4CC', skin: '#C68A5E',
      shape: { gesichtsform: -0.6, kiefer: 0.95, kinn: 0.2, wangen: -0.2, nase: 0.8, nasenruecken: 0.5, augen: -0.4, brauen: -0.5, brauenwinkel: 0.35, lippen: -0.2, mund: 0.4, ohren: 0.5 },
      paint: { browShape: 2, browThick: 0.9, stubble: 2, weather: 0.9, scar: 3, markSide: 1 } },
    { id: 'adliger', label: 'Adliger', eye: '#2F5E9A', skin: '#F7DCC6',
      shape: { gesichtsform: 0.8, kiefer: -0.55, kinn: -0.15, wangen: 0.65, augen: 0.2, augenwinkel: 0.25, nase: -0.6, nasenruecken: 0.55, brauen: 0.45, brauenwinkel: -0.1, lippen: 0.25, mund: -0.35 },
      paint: { browShape: 1, browThick: 0.4 } },
    { id: 'geheimnis', label: 'Geheimnisvoller', eye: '#2E7D55', skin: '#8D5A3B',
      shape: { gesichtsform: 0.3, wangen: 0.85, kiefer: 0.15, kinn: 0.35, augen: -0.15, augenwinkel: 0.9, augenabstand: 0.35, brauen: -0.2, brauenwinkel: 0.25, nase: -0.1, lippen: 0.35, mund: -0.1 },
      paint: { browShape: 3, browThick: 0.45, scar: 1, markSide: 0, blind: 1, tattoo: 3, weather: 0.2 } },
  ],
  female: [
    { id: 'freibeuterin', label: 'Freibeuterin', eye: '#7A5A2E', skin: '#DDA77F',
      shape: { kiefer: 0.3, kinn: 0.35, wangen: 0.5, gesichtsform: 0.1, augenwinkel: 0.35, brauenwinkel: 0.3, nasenruecken: 0.2, lippen: 0.2 },
      paint: { browShape: 4, browThick: 0.5, lashes: 0.7, liner: 0.25, shadow: 0, lip: 0.3, lipCol: 5, freckles: 0.35, weather: 0.25 } },
    { id: 'korsarin', label: 'Korsarin', eye: '#A87A3A', skin: '#B87C52',
      shape: { gesichtsform: 0.5, wangen: 0.85, kiefer: -0.15, kinn: 0.45, augen: -0.1, augenwinkel: 0.85, nase: -0.3, nasenruecken: 0.4, brauenwinkel: 0.5, lippen: 0.45 },
      paint: { browShape: 3, browThick: 0.45, lashes: 0.85, liner: 0.8, shadow: 0.5, shadowCol: 0, lip: 0.6, lipCol: 2, warpaint: 1, paintCol: 0, scar: 2, markSide: 0 } },
    { id: 'offizierin', label: 'Offizierin', eye: '#4A6E96', skin: '#F0C8A8',
      shape: { gesichtsform: 0.2, kiefer: 0.15, kinn: 0.2, wangen: 0.4, augen: 0.1, nase: -0.4, brauen: 0.25, lippen: -0.15, mund: -0.2 },
      paint: { browShape: 0, browThick: 0.4, lashes: 0.7, liner: 0.3, shadow: 0.1, lip: 0.35, lipCol: 0, blush: 0.15 } },
    { id: 'seebaerin', label: 'Seebärin', eye: '#8FB4CC', skin: '#C68A5E',
      shape: { gesichtsform: -0.6, kiefer: 0.7, wangen: -0.1, nase: 0.6, augen: -0.3, brauen: -0.4, brauenwinkel: 0.2, mund: 0.45, lippen: -0.1 },
      paint: { browShape: 2, browThick: 0.7, lashes: 0.4, liner: 0, shadow: 0, lip: 0, freckles: 0.5, weather: 0.8 } },
    { id: 'adlige', label: 'Adlige', eye: '#2F5E9A', skin: '#F7DCC6',
      shape: { gesichtsform: 0.65, kiefer: -0.6, kinn: -0.1, wangen: 0.7, augen: 0.45, augenwinkel: 0.3, nase: -0.65, nasenruecken: 0.3, brauen: 0.5, lippen: 0.6, mund: -0.3 },
      paint: { browShape: 1, browThick: 0.35, lashes: 0.9, liner: 0.45, shadow: 0.35, shadowCol: 3, lip: 0.7, lipCol: 3, blush: 0.35 } },
    { id: 'geheimnisvolle', label: 'Geheimnisvolle', eye: '#2E7D55', skin: '#8D5A3B',
      shape: { gesichtsform: 0.25, wangen: 0.9, kinn: 0.25, augen: 0.15, augenwinkel: 1.0, augenabstand: 0.3, brauenwinkel: 0.2, nase: -0.2, lippen: 0.5 },
      paint: { browShape: 3, browThick: 0.4, lashes: 0.85, liner: 0.7, shadow: 0.6, shadowCol: 4, lip: 0.5, lipCol: 6, tattoo: 3, markSide: 1 } },
  ],
};

/** Vorlage anwenden: Gesichtsregler (Körperregler bleiben), Augenfarbe, Hautton, Bemalung */
export function applyFacePreset(look: CharacterLook, p: FacePreset) {
  const g: Gender = look.gender === 'female' ? 'female' : 'male';
  const v = decodeShape(look.shape);
  HERO_SLIDERS.forEach((s, i) => { if (s.group === 'gesicht') v[i] = p.shape[s.id] ?? 0; });
  look.shape = encodeShape(v);
  look.eyeColor = p.eye;
  look.skin = p.skin;
  look.facePaint = encodePaint({ ...defaultPaint(g), ...p.paint }, g);
}
