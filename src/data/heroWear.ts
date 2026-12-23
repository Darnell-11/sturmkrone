// Patch 4.9.5 – Katalog der Hero-Figuren: Grundkörper (Mann 1,76 m, Frau 1,60 m), Schieberegler (Shape Keys), Frisuren, Bärte, Kleidung und Zubehör.
// Rein (ohne three.js): Daten, die Zuordnung alter Aussehen-Felder auf die neuen Teile und die Kodierung der Schieberegler für Spielstand und Netz.
// Modelle: public/assets/characters/hero495/ (body_<sex>.glb) und wear/<teil>_<sex>.glb, Karten wear/<textur>_{col,nrm,orm}.webp.
import { SOCKET_BY_ID } from '../gear600/catalog';
import { FEMALE_HAIR, HAIR_STYLES, MALE_HAIR, heroHair, type CharacterLook, type Gender } from './characterParts';

/**
 * Reihenfolge der Morph-Ziele in allen Hero-Netzen (Körper und Kleidung teilen sie: Kleidung folgt dem Körper). Die ersten 18 stehen in den Dateien;
 * 4.9.5b: die Gesichtsziele (jaw … mouthWidth außer ears) und die zwei neuen (faceShape, eyeSpacing) rechnet `heroFace.ts` beim Laden als weiche
 * Felder neu – für Körper, Haar, Bart, Hut und Brille gleich, damit alles am Gesicht mitgeht.
 */
export const HERO_KEYS = [
  'weight', 'thin', 'muscle', 'waist', 'bust', 'hips', 'jaw', 'chin', 'cheek', 'eyeSize', 'eyeTilt', 'browHeight', 'browTilt', 'noseWidth', 'noseProfile', 'ears',
  'lips', 'mouthWidth', 'faceShape', 'eyeSpacing',
] as const;
/** Ziele, die in den Dateien stehen (die übrigen hängt `heroFace.ts` an) */
export const HERO_FILE_KEYS = 18;
export type HeroKey = (typeof HERO_KEYS)[number];


/**
 * Schieberegler des Editors. `keys` = Morph-Ziele je Richtung (negativ, positiv); ein Ziel ohne Gegenstück bleibt bei negativen Werten 0.
 * `female` = nur für die Frau (Taille, Oberweite, Hüfte/Gesäß).
 */
/**
 * `sym` (4.9.5b): Gesichtsfeld, das sich nach beiden Seiten gleich stark umkehrt (weiche Felder aus heroFace.ts); ohne `sym` gilt links der Mitte 60 %.
 * `lo`/`hi`: Beschriftung der Enden (Ausgabe neben dem Regler). Die Reihenfolge ist die der Kodierung (Spielstand) – angezeigt wird nach `HERO_SLIDER_ORDER`.
 */
export interface HeroSlider { id: string; label: string; group: 'koerper' | 'gesicht'; neg: HeroKey | null; pos: HeroKey; female?: boolean; sym?: boolean; lo?: string; hi?: string }
export const HERO_SLIDERS: readonly HeroSlider[] = [
  { id: 'gewicht', label: 'Gewicht', group: 'koerper', neg: 'thin', pos: 'weight' },
  { id: 'statur', label: 'Muskeln', group: 'koerper', neg: null, pos: 'muscle' },
  { id: 'taille', label: 'Taille', group: 'koerper', neg: null, pos: 'waist', female: true },
  { id: 'oberweite', label: 'Oberweite', group: 'koerper', neg: null, pos: 'bust', female: true },
  { id: 'huefte', label: 'Hüfte', group: 'koerper', neg: null, pos: 'hips', female: true },
  { id: 'kiefer', label: 'Kieferbreite', group: 'gesicht', neg: null, pos: 'jaw', sym: true, lo: 'schmal', hi: 'breit' },
  { id: 'kinn', label: 'Kinn', group: 'gesicht', neg: null, pos: 'chin', sym: true, lo: 'zurück', hi: 'markant' },
  { id: 'wangen', label: 'Wangenknochen', group: 'gesicht', neg: null, pos: 'cheek', sym: true, lo: 'flach', hi: 'hoch' },
  { id: 'augen', label: 'Augengröße', group: 'gesicht', neg: null, pos: 'eyeSize', sym: true, lo: 'klein', hi: 'groß' },
  { id: 'augenwinkel', label: 'Augenform', group: 'gesicht', neg: null, pos: 'eyeTilt', sym: true, lo: 'hängend', hi: 'mandelförmig' },
  { id: 'brauen', label: 'Brauenhöhe', group: 'gesicht', neg: null, pos: 'browHeight', sym: true, lo: 'tief', hi: 'hoch' },
  { id: 'brauenwinkel', label: 'Ausdruck', group: 'gesicht', neg: null, pos: 'browTilt', sym: true, lo: 'freundlich', hi: 'ernst' },
  { id: 'nase', label: 'Nasenbreite', group: 'gesicht', neg: null, pos: 'noseWidth', sym: true, lo: 'schmal', hi: 'breit' },
  { id: 'nasenruecken', label: 'Nasenrücken', group: 'gesicht', neg: null, pos: 'noseProfile', sym: true, lo: 'klein', hi: 'kräftig' },
  { id: 'ohren', label: 'Ohren', group: 'gesicht', neg: null, pos: 'ears' },
  { id: 'lippen', label: 'Lippen', group: 'gesicht', neg: null, pos: 'lips', sym: true, lo: 'schmal', hi: 'voll' },
  { id: 'mund', label: 'Mundbreite', group: 'gesicht', neg: null, pos: 'mouthWidth', sym: true, lo: 'schmal', hi: 'breit' },
  // 4.9.5b: neue Regler (hinten angehängt – ältere Kodierungen bleiben gültig)
  { id: 'gesichtsform', label: 'Gesichtsform', group: 'gesicht', neg: null, pos: 'faceShape', sym: true, lo: 'rund', hi: 'lang' },
  { id: 'augenabstand', label: 'Augenabstand', group: 'gesicht', neg: null, pos: 'eyeSpacing', sym: true, lo: 'eng', hi: 'weit' },
];

/** Stufen eines Schiebereglers im Spielstand/Netz: ein Zeichen je Regler, 0 … 34 (17 = Mitte) */
const CODE = '0123456789abcdefghijklmnopqrstuvwxy';
const MID = 17;
/** Neutrale Kodierung (alle Regler in der Mitte) */
export const SHAPE_NEUTRAL = CODE[MID].repeat(HERO_SLIDERS.length);

/** Regler-Werte (−1 … 1) aus der Kodierung; unbekannte Zeichen und fehlende Stellen = 0 */
export function decodeShape(code: string | undefined): number[] {
  const out = new Array<number>(HERO_SLIDERS.length).fill(0);
  if (typeof code !== 'string') return out;
  for (let i = 0; i < out.length && i < code.length; i++) {
    const k = CODE.indexOf(code[i]);
    if (k >= 0) out[i] = (k - MID) / MID;
  }
  return out;
}

/** Regler-Werte (−1 … 1) → Kodierung (gerundet auf 35 Stufen) */
export function encodeShape(v: readonly number[]): string {
  let s = '';
  for (let i = 0; i < HERO_SLIDERS.length; i++) {
    const x = Math.max(-1, Math.min(1, Number.isFinite(v[i]) ? v[i] : 0));
    s += CODE[Math.round(x * MID) + MID];
  }
  return s;
}

/** Gewichte der Morph-Ziele aus den Reglern (Frau-Regler zählen beim Mann nicht) */
export function morphWeights(code: string | undefined, gender: Gender, out: number[] = new Array<number>(HERO_KEYS.length)): number[] {
  out.fill(0);
  const v = decodeShape(code);
  HERO_SLIDERS.forEach((s, i) => {
    if (s.female && gender !== 'female') return;
    const x = v[i];
    if (x >= 0) out[HERO_KEYS.indexOf(s.pos)] = x;
    else if (s.neg) out[HERO_KEYS.indexOf(s.neg)] = -x;
    // einseitige Regler: links der Mitte schwächer als die Grundform (Morph-Ziele lassen sich linear umkehren); Gesichtsfelder voll
    else out[HERO_KEYS.indexOf(s.pos)] = x * (s.sym ? 1 : 0.6);
  });
  return out;
}

export type HeroSlot = 'top' | 'legs' | 'feet' | 'hands' | 'cape' | 'hat' | 'hair' | 'beard' | 'acc';
export type HeroSurface = 'cloth' | 'leather' | 'steel' | 'hair';

/** Ein Teil aus wear/: Dateistamm `<file>_<sex>.glb`, Karten `<tex>_{col,nrm,orm}.webp` */
export interface HeroItem {
  id: string;
  slot: HeroSlot;
  label: string;
  file: string;
  tex: string;
  surface: HeroSurface;
  /** nur für diese Grundfigur vorhanden (Bärte) */
  only?: Gender;
  /** verdeckt zusätzlich diese Plätze (ganzes Gewand) */
  covers?: HeroSlot[];
  /** im Starter-Editor wählbar (alles außer NPC-Gewändern) */
  editor: boolean;
  /** 4.9.5b: Frisur mit gebackenem Strähnen-Relief vom Meshy-Original (leiseres prozedurales Relief, weicher Glanz) */
  baked?: boolean;
  /** 4.9.5b Block B 3A: oben offener Hut (Kronenreif) – die Frisur bleibt ungestaucht (keine Hut-Frisur `hair_<id>_hat`) */
  keepHair?: boolean;
  /** Block C1: langer Umhang (reicht hinten bis zur Wade) – Hüftscheiden hängen darunter steil, sonst stächen ihre Spitzen durch die Bahn */
  long?: boolean;
}

const BEARD_LABEL: Record<string, string> = { stoppeln: 'Drei-Tage-Bart', schnurrbart: 'Schnurrbart', kinnbart: 'Kinnbart', koteletten: 'Koteletten', vollbart: 'Gepflegter Vollbart' };

const item = (slot: HeroSlot, id: string, label: string, surface: HeroSurface, extra: Partial<HeroItem> = {}): HeroItem => ({
  id, slot, label, surface, file: `${slot}_${id}`, tex: `${slot}_${id}`, editor: true, ...extra,
});

/**
 * Alle Teile. Keine Marine-Uniformen im Starter-Editor (Nutzer-Vorgabe 4.9.5); die sechs Beute-Sets aus dem Archiv kommen später.
 * Block C1: drei Umhänge auf dem eigenen Platz `cape` (über jedem Oberteil, „Kein Umhang“ = 'keiner').
 * Waffenmeister Konrad trägt sein eigenes Gewand (Oberteil, Hose und Stiefel in einem Netz).
 */
export const HERO_ITEMS: readonly HeroItem[] = [
  // Oberteile
  item('top', 'leinenhemd', 'Leinenhemd', 'cloth'),
  item('top', 'kette', 'Kettenhemd', 'steel'),
  item('top', 'leder', 'Lederwams', 'leather'),
  item('top', 'gehrock', 'Gehrock', 'cloth'),
  // 4.9.5b Block B 3A: drei lange Röcke aus dem Archiv
  item('top', 'marine', 'Marine-Rock', 'cloth'),
  item('top', 'waffenrock', 'Waffenrock', 'cloth'),
  item('top', 'robe', 'Robe', 'cloth'),
  { id: 'konrad', slot: 'top', label: 'Waffenmeister-Gewand', surface: 'leather', file: 'npc_konrad', tex: 'npc_konrad', covers: ['legs', 'feet'], editor: false, only: 'male' },
  // Hosen
  item('legs', 'schaerpe', 'Leinenhose mit Schärpe', 'cloth'),
  item('legs', 'kette', 'Kettenhose', 'steel'),
  item('legs', 'leder', 'Lederhose', 'leather'),
  item('legs', 'stoffhose', 'Segeltuchhose', 'cloth'),
  item('legs', 'beinschienen', 'Hose mit Beinschienen', 'leather'),
  // Schuhe
  item('feet', 'sandale', 'Sandalen', 'leather'),
  item('feet', 'kettenstiefel', 'Kettenstiefel', 'steel'),
  item('feet', 'lederschuh', 'Lederschuhe', 'leather'),
  item('feet', 'seestiefel', 'Seestiefel', 'leather'),
  item('feet', 'stulpen', 'Stulpenstiefel', 'leather'),
  // Hände
  item('hands', 'bandagen', 'Armbandagen', 'cloth'),
  item('hands', 'stulpen', 'Lederstulpen', 'leather'),
  // Block C1: Umhänge / Schulterstücke (eigener Platz, liegen über dem Oberteil)
  item('cape', 'kapitaen', 'Kapitänsumhang', 'cloth', { long: true }),
  item('cape', 'schal', 'Schulterschal', 'cloth'),
  item('cape', 'schulterpanzer', 'Schulterpanzer', 'steel'),
  // Hüte (mit eigener Hut-Frisur `hair_<id>_hat`)
  item('hat', 'dreispitz', 'Piratenhut', 'leather'),
  item('hat', 'bandana', 'Kopftuch', 'cloth'),
  item('hat', 'stroh', 'Strohhut', 'cloth'),
  item('hat', 'kapitaen', 'Kapitänshut', 'leather'),
  item('hat', 'kronenreif', 'Kronenreif', 'steel', { keepHair: true }),
  // Frisuren (färbbar). 4.9.5b: nur noch realistische Frisuren je Grundfigur (Meshy-7.1, gebackenes Relief, eine Material-Signatur);
  // Namen und Reihenfolge aus HAIR_STYLES (characterParts.ts), Grundfigur aus dem Präfix
  ...[...MALE_HAIR, ...FEMALE_HAIR].filter((h) => h !== 'glatze').map((h) => item('hair', h, HAIR_STYLES[h], 'hair', { only: h.startsWith('f_') ? 'female' : 'male', baked: true })),
  // Bärte (nur Mann; Strähnen-Textur `beard_tex`)
  ...(['stoppeln', 'schnurrbart', 'kinnbart', 'koteletten', 'vollbart'] as const).map((b) => ({ id: b, slot: 'beard' as const, label: BEARD_LABEL[b], surface: 'hair' as const, file: `beard_${b}`, tex: 'beard_tex', only: 'male' as const, editor: true })),
  // Zubehör (ein gemeinsamer Atlas `acc`)
  { id: 'brille', slot: 'acc', label: 'Brille', surface: 'steel', file: 'acc_brille', tex: 'acc', editor: true },
  { id: 'augenklappe', slot: 'acc', label: 'Augenklappe', surface: 'leather', file: 'acc_augenklappe', tex: 'acc', editor: true },
  { id: 'ohrring', slot: 'acc', label: 'Ohrring', surface: 'steel', file: 'acc_ohrring', tex: 'acc', editor: true },
  { id: 'ohrringe', slot: 'acc', label: 'Ohrringe', surface: 'steel', file: 'acc_ohrringe', tex: 'acc', editor: true },
];

const BY = new Map<string, HeroItem>(HERO_ITEMS.map((i) => [`${i.slot}:${i.id}`, i]));
/** Teil nach Platz und Kennung (null = keins / unbekannt) */
export function heroItem(slot: HeroSlot, id: string | undefined | null): HeroItem | null {
  return id ? BY.get(`${slot}:${id}`) ?? null : null;
}
/** Teile eines Platzes für den Editor (ohne NPC-Gewänder; Bärte nur beim Mann) */
export function heroChoices(slot: HeroSlot, gender: Gender): HeroItem[] {
  return HERO_ITEMS.filter((i) => i.slot === slot && i.editor && (!i.only || i.only === gender));
}

/** Die drei Starter-Sets */
export interface HeroSet { id: string; label: string; top: string; legs: string; feet: string }
export const HERO_SETS: readonly HeroSet[] = [
  { id: 'leinen', label: 'Leinen', top: 'leinenhemd', legs: 'schaerpe', feet: 'sandale' },
  { id: 'kette', label: 'Leichte Kette', top: 'kette', legs: 'kette', feet: 'kettenstiefel' },
  { id: 'leder', label: 'Leder', top: 'leder', legs: 'leder', feet: 'lederschuh' },
];

/** Hut der neuen Figur aus der alten Hut-Kennung: nur Piratenhut, Kopftuch und Strohhut (keine Marine-Mützen) */
const HAT_MAP: Record<string, string | null> = {
  keiner: null, dreispitz: 'dreispitz', zweispitz: 'dreispitz', bandana: 'bandana', muetze: 'bandana', kochmuetze: 'bandana', suedwester: 'dreispitz',
  marine: 'dreispitz', helm: null, stroh: 'stroh', kapitaen: 'kapitaen', kronenreif: 'kronenreif',
};

/** Was eine Figur trägt (Kennungen je Platz, null = nichts) */
export interface HeroOutfit {
  top: string | null; legs: string | null; feet: string | null; hands: string | null; cape: string | null; hat: string | null; hair: string | null; beard: string | null; acc: string[];
  /** 6.0: ein Kopfteil der Socket-Ausrüstung sitzt auf dem Kopf – das Haar liegt flach wie unter einem Hut (nicht unter der offenen Krone) */
  flatHair?: boolean;
  /** Block C2: der Bart entsteht nur auf der Gesichts-Leinwand (fein gestrichelte Strähnen, kein 3D-Netz, keine Datei) */
  beardFlat?: boolean;
}

/**
 * Block C2 Feinschliff: Schnurrbart und Kinnbart zeichnet die Gesichts-Leinwand als dichte, gerichtete Strähnen (wie die Korsaren-/Anker-Stoppeln,
 * nur voller) – sobald die Figur eine Leinwand hat (Aussehen aus dem neuen Editor). Alte Stände und NPCs ohne Leinwand behalten das 3D-Netz.
 */
export const CANVAS_BEARDS: readonly string[] = ['schnurrbart', 'kinnbart'];
/** gleiche Regel wie `hasFaceCanvas` (heroFaceData.ts; dort nicht importierbar: heroFaceData importiert diese Datei) – ein Test hält beide gleich */
function canvasLook(look: Pick<CharacterLook, 'facePaint'>): boolean {
  return typeof look.facePaint === 'string' && look.facePaint.length > 12;
}

/** kleiner, deterministischer Streuwert aus einer Farbe (Zufallsfiguren bekommen so verschiedene Hosen, ohne neues Feld) */
function pick<T>(seed: string, list: readonly T[]): T {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return list[(h >>> 0) % list.length];
}

/**
 * Outfit aus dem Aussehen. Neue Felder (`top`, `legs`, `feet`, `hands`) gelten, wenn gesetzt ('keiner' = Unterwäsche); sonst leitet sich die
 * Kleidung aus den alten Feldern ab (Spielstände vor 4.9.5, Zufallsfiguren, Gegner): Mantel → Gehrock, Uniform/Jacke → Lederwams usw.
 */
export function heroOutfit(look: CharacterLook): HeroOutfit {
  const g: Gender = look.gender === 'female' ? 'female' : 'male';
  const legacy = look.top === undefined;
  let top: string | null, legs: string | null, feet: string | null, hands: string | null;
  if (!legacy) {
    top = look.top === 'keiner' ? null : look.top ?? null;
    legs = look.legs === 'keiner' ? null : look.legs ?? null;
    feet = look.feet === 'keiner' ? null : look.feet ?? null;
    hands = look.hands === 'keiner' ? null : look.hands ?? null;
  } else {
    const coat = look.coat === 'lang' || look.coat === 'kapitaen' || look.coat === 'kurz';
    top = coat ? 'gehrock' : look.outfit === 'uniform' || look.outfit === 'jacke' ? 'leder' : look.outfit === 'tunika' ? 'kette' : 'leinenhemd';
    legs = look.outfit === 'tunika' ? 'kette' : pick(look.pantsColor + look.outfitColor, ['schaerpe', 'stoffhose', 'stoffhose', 'leder', 'beinschienen'] as const);
    feet = look.shoes === 'sandalen' ? 'sandale' : look.shoes === 'schuhe' ? 'lederschuh' : 'seestiefel';
    hands = look.gloves ? 'stulpen' : null;
  }
  const t = heroItem('top', top);
  if (t?.only && t.only !== g) top = 'leinenhemd';
  const covered = heroItem('top', top)?.covers ?? [];
  if (covered.includes('legs')) legs = null;
  if (covered.includes('feet')) feet = null;
  // 6.0: Socket-Ausrüstung – Kopfteile ersetzen den Hut, Schulterteile den Schulterpanzer, Rückenteile den langen Umhang (Null-Clipping)
  const gear = (look.extra ?? []).map((id) => SOCKET_BY_ID[id]).filter((p) => !!p);
  const headGear = gear.find((p) => p.kind === 'head') ?? null, mask = headGear?.model === 'gear_mask_ghost_corsair';
  const hat = headGear ? null : HAT_MAP[look.hat] ?? null;
  // Glatze = keine Frisur; 4.9.5b: Frisuren gibt es nur für ihre Grundfigur, alte Kennungen übersetzt `heroHair`
  const hh = heroHair(look.hair, g);
  const hair = hh === 'glatze' ? null : hh;
  const beard = g === 'male' && look.beard && look.beard !== 'keiner' && !mask ? look.beard : null;
  const acc: string[] = [];
  if (look.glasses && look.glasses !== 'keine' && !mask) acc.push('brille');
  if (look.eyepatch && !mask) acc.push('augenklappe');
  // Block C1: beide Grundfiguren tragen `acc_ohrring` – bis Block B bekam die Frau das Paar `acc_ohrringe`, ihr von Hand im Fit-Studio
  // nachgestellter `acc_ohrring_female` wurde im Spiel nie gezeigt. Fit-Studio und Spiel zeigen jetzt dasselbe Modell.
  if (look.earring) acc.push('ohrring');
  // Block C1: Umhang – eigener Platz, unabhängig vom Oberteil (alte Stände ohne Feld: keiner); nicht über dem Waffenmeister-Gewand
  const cape = look.cape && look.cape !== 'keiner' && !heroItem('top', top)?.covers
    && !(look.cape === 'kapitaen' && gear.some((p) => p.kind === 'back')) && !(look.cape === 'schulterpanzer' && gear.some((p) => p.kind === 'shoulder')) ? look.cape : null;
  return {
    top: heroItem('top', top) ? top : null, legs: heroItem('legs', legs) ? legs : null, feet: heroItem('feet', feet) ? feet : null,
    hands: heroItem('hands', hands) ? hands : null, cape: heroItem('cape', cape) ? cape : null, hat: heroItem('hat', hat) ? hat : null, hair: hair && heroItem('hair', hair) ? hair : null,
    beard: beard && heroItem('beard', beard) ? beard : null, acc,
    beardFlat: !!beard && CANVAS_BEARDS.includes(beard) && canvasLook(look),
    ...(headGear && !headGear.openHair ? { flatHair: true } : {}),
  };
}

/** Dateistämme (ohne `_<sex>.glb`), die ein Outfit braucht – in fester Reihenfolge; die Frisur unter einem Hut ist `hair_<id>_hat` */
export function outfitFiles(o: HeroOutfit): { slot: HeroSlot; item: HeroItem; file: string }[] {
  const out: { slot: HeroSlot; item: HeroItem; file: string }[] = [];
  const add = (slot: HeroSlot, id: string | null) => {
    const it = heroItem(slot, id);
    if (!it) return;
    // ein oben offener Hut (Kronenreif) sitzt auf der normalen Frisur
    const flat = slot === 'hair' && (!!o.flatHair || (!!o.hat && !heroItem('hat', o.hat)?.keepHair));
    out.push({ slot, item: it, file: flat ? `${it.file}_hat` : it.file });
  };
  add('top', o.top); add('legs', o.legs); add('feet', o.feet); add('hands', o.hands); add('cape', o.cape); add('hat', o.hat); add('hair', o.hair);
  if (!o.beardFlat) add('beard', o.beard);
  for (const a of o.acc) add('acc', a);
  return out;
}

/** Haarfarben der neuen Figuren: färbbar, aber kein reines Weiß und kein Grün (Nutzer-Vorgabe) */
export function heroHairColor(hex: string): string {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '3a2618', 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  // Grünstich: Grün auf das Mittel von Rot und Blau senken (Grünblau wird Blaugrau)
  const rb = (r + b) / 2;
  if (g > rb + 12) g = Math.round(rb + 12);
  // reines Weiß: auf Silbergrau begrenzen
  const mx = Math.max(r, g, b);
  if (mx > 214) { const k = 214 / mx; r = Math.round(r * k); g = Math.round(g * k); b = Math.round(b * k); }
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}
