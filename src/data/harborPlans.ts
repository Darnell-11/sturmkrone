// Hafenfronten: zu jedem Hafen-Baustein mehrere Grundrisse (rein). Der Steg liegt immer an derselben Stelle (Liegeplätze, Blueprint, Schnellreise hängen
// daran); Speicher, Häuser, Kräne, Markt, Zollturm und Boote stehen je Grundriss anders und können gespiegelt sein. Welche Insel welchen Grundriss bekommt,
// folgt aus ihrem Platz in der Inselliste: zwei benachbarte Einträge haben nie dieselbe Front.
import type { StructureDef, StructureType } from './settlements';

type Row = [StructureType | 'haus', number, number, number?, number?];
/** Straßenachse: vom Steg (x = 0) landeinwärts frei halten; Haustür = +z, gedreht um `yaw` Grad (90 = nach +x) */
const HAFEN: Row[][] = [
  // Speicherhof: zwei Speicher im Winkel, gegenüber eine Häuserzeile
  [['lagerhaus', 13, -7, -6], ['lagerhaus', 19, -23, -90], ['haus', -13, -11, 72], ['haus', -15, -24, 62], ['kran', 6, 5], ['kisten', 9.5, 3.5, 20], ['kisten', 5, -15, 60], ['faesser', 14, 4], ['marktstand', -5.5, -17, 90],
    ['laterne', -2.8, 8], ['laterne', 3.2, -10], ['laterne', -7.5, -6], ['boot', -11, 7, 70], ['brunnen', 3, -30]],
  // Fischerbucht: Boote und Netze vorn, Häuser im Bogen, Räucherfeuer
  [['haus', -12, -4, 26], ['haus', -22, -13, 48], ['haus', 12, -9, -20], ['lagerhaus', 15, -25, -38], ['boot', -7, 9, 85], ['boot', -14, 8, 66], ['boot', 9, 9, 104], ['netz', -19, 4, 28], ['netz', 14, 5, -22], ['netz', 6, 3, 8],
    ['feuer', -5, -9], ['marktstand', 6, -16, -30], ['laterne', 3, 8], ['laterne', -4, -14], ['faesser', 19, 1], ['kisten', -3.5, 3, 30]],
  // Zollhafen: Turm am Kai, langer Speicher quer dazu, Häuser im Rücken
  [['steinturm', 11, -4], ['lagerhaus', -13, -11, 90], ['haus', 18, -19, -48], ['haus', 7, -27, -10], ['haus', -9, -29, 24], ['kran', -6.5, 5], ['fahne', 5, 6], ['kisten', -11, 4, 15], ['faesser', 5.5, 0.5], ['marktstand', 5, -13, -90],
    ['laterne', 3, 9], ['laterne', -3, -20], ['laterne', 10, -14]],
  // Kaigasse: enge Straße landeinwärts, Häuser mit den Türen zur Gasse
  [['haus', -10, -5, 90], ['haus', -10, -16.5, 90], ['lagerhaus', -12, -30, 90], ['haus', 10, -9, -90], ['haus', 10.5, -21, -90], ['kran', 6.5, 4.5], ['boot', -9, 8, 78], ['faesser', 5, -14.5], ['kisten', -4.5, 3, 10],
    ['laterne', -3.2, 7], ['laterne', 3.2, -4], ['laterne', -3.2, -11], ['laterne', 3.2, -26], ['brunnen', 8, -31]],
  // Marktplatz: Stände um den Brunnen, Kapelle, Gasthaus am Kopf
  [['brunnen', 4, -14], ['marktstand', -7, -9, 75], ['marktstand', -8, -16, 100], ['marktstand', 11, -13, -80], ['marktstand', 9, -20, -130], ['kapelle', -19, -19, 52], ['gasthaus', 2.5, -32], ['lagerhaus', 18, -4, -14], ['haus', 19, -26, -52],
    ['kran', 7.5, 5.5], ['laterne', -3, 7], ['laterne', 4, -7], ['laterne', -12, -24], ['kisten', -6.5, 2, 30], ['faesser', -10, 0]],
  // Umschlagplatz: zwei Kräne, Stapel, Scheune und Lagerhaus hintereinander, Wachturm
  [['kran', -6, 5], ['kran', 6.5, 4], ['lagerhaus', -15, -7, 8], ['scheune', -17, -21, 14], ['wachturm', 12, -5], ['holzhuette', 16, -15, -62], ['haus', 12, -27, -34], ['kisten', -9, 2.5, 10], ['kisten', 10, 2, 40], ['kisten', 6, -9, -15],
    ['faesser', -4.8, -8], ['faesser', 16, 3], ['laterne', 3, 8], ['laterne', -5, -14], ['zaun', 21, -9, 90, 10], ['boot', 17, 8, 112]],
];
/** Kontor mit zwei Stegen (x = −6 und 10) */
const KONTOR: Row[][] = [
  [['lagerhaus', -18, -8, 14], ['lagerhaus', -2, -11, 0], ['lagerhaus', 14, -14, -12], ['steinturm', 26, -5], ['haus', -24, -25, 58], ['haus', -12, -34, 22], ['haus', 4, -36, 0], ['haus', 20, -30, -36], ['kran', -1, 4], ['kran', 15, 3],
    ['marktstand', -6, -23, 20], ['marktstand', 3, -24], ['marktstand', 11, -24, -20], ['brunnen', 2, -29], ['laterne', -3, 8], ['laterne', 6, 8], ['laterne', -14, -20], ['laterne', 18, -22], ['kisten', 6, 3.5, 10], ['faesser', -12, 3]],
  // Speicherhof: drei Speicher um einen Innenhof, offen zur See
  [['lagerhaus', -18, -15, 90], ['lagerhaus', 2, -31, 0], ['lagerhaus', 22, -15, -90], ['brunnen', 2, -15], ['marktstand', -6, -10, 90], ['marktstand', 10, -10, -90], ['marktstand', -6, -17, 90], ['haus', -22, -33, 40], ['haus', 24, -33, -42],
    ['kran', 2, 4], ['kran', 16, 4], ['kisten', -11, 3, 20], ['kisten', 9, -20, 45], ['faesser', -3, -3], ['laterne', -4, 9], ['laterne', 7, 9], ['laterne', -8, -23], ['laterne', 12, -23]],
  // Zollkai: Turm zwischen den Stegen, Häuserzeile rechts, Speicher links hintereinander
  [['steinturm', 2, -5], ['lagerhaus', -17, -8, 10], ['lagerhaus', -20, -23, 24], ['haus', 16, -6, -6], ['haus', 25, -16, -40], ['haus', 14, -21, -14], ['haus', -4, -34, 10], ['kapelle', 9, -36, -8], ['kran', -11, 4.5], ['kran', 6.5, 4],
    ['marktstand', -4, -17, 30], ['marktstand', 3, -19], ['fahne', 5.5, 3], ['laterne', -3, 8], ['laterne', 13, 7], ['laterne', 6, -14], ['laterne', -10, -29], ['kisten', -8, -2, 15], ['faesser', 11, 1.5], ['boot', 21, 7, 100]],
];
/** Werft mit zwei Stegen (x = −8 und 9) */
const WERFT: Row[][] = [
  [['kran', -3, 4], ['kran', 4.5, 3], ['lagerhaus', -14, -12, 34], ['holzhuette', 14, -9, -36], ['holzhuette', 18, -20, -58], ['boot', 0.5, -5, 4], ['boot', 6, -11, 24], ['netz', 14, 4, -15], ['kisten', -5, -4, 12], ['faesser', 9, -3], ['laterne', 1, 8], ['laterne', 5, -18], ['zaun', -4, -24, 0, 14]],
  [['kran', -13, 3], ['kran', 0, 4], ['kran', 14, 3], ['scheune', 13, -15, -22], ['lagerhaus', -10, -19, 12], ['boot', -3, -6, 80], ['boot', -14, -5, 60], ['holzhuette', 22, -5, -60], ['kisten', 5, -3, 30], ['kisten', 7.5, -6, -10], ['faesser', -6, 1.5], ['laterne', 2, 8], ['laterne', 4, -11]],
  [['kran', 1, 4], ['lagerhaus', 15, -11, -30], ['steinturm', -15, -8], ['haus', -4, -21, 8], ['boot', 3, -6, 95], ['boot', -15, 6, 74], ['boot', 15, 6, 106], ['netz', -4, -7, 20], ['kisten', 5.5, 0.5, 15], ['faesser', -6, -2], ['laterne', -2, 8], ['laterne', 7, -15], ['holzhuette', 22, -24, -44]],
];
/** Hütten, Boote und Netze (Perlentaucher, Schwarzmarkt): ein Steg bei x = 0 */
const PERLEN: Row[][] = [
  [['stelzenhuette', -13, -5, 40], ['stelzenhuette', -20, -15, 66], ['stelzenhuette', 9, -14, -30], ['stelzenhuette', 19, -5, -62], ['boot', -7, 9, 84], ['boot', 8, 9, 98], ['boot', -15, 8, 62], ['netz', 14, 5, -20], ['netz', 5, -4, 60], ['marktstand', -5, -15, 80], ['feuer', -3, -8], ['laterne', 3, 7], ['laterne', -9, -11]],
  [['stelzenhuette', 11, -2, -20], ['stelzenhuette', 14, -14, -64], ['stelzenhuette', 2, -21, -4], ['stelzenhuette', -12, -12, 52], ['boot', -9, 8, 70], ['boot', -16, 5, 48], ['boot', 6, 10, 92], ['netz', -6, 2, 14], ['netz', -20, -3, 64], ['netz', 20, 3, -30], ['marktstand', 5, -9, -40], ['feuer', -4, -13], ['laterne', -3, 7], ['laterne', 7, -17]],
];
const SCHWARZ: Row[][] = [
  [['stelzenhuette', -12, -9, 62], ['stelzenhuette', 14, -3, -18], ['stelzenhuette', 7, -20, -24], ['marktstand', 5, -9, -60], ['marktstand', -5, -17, 40], ['marktstand', 1, -14], ['feuer', -2, -7], ['boot', 9, 9, 96], ['boot', -9, 8, 72], ['boot', -16, 4, 50], ['netz', 18, 6, -26], ['kisten', -5.5, 3, 20], ['kisten', 9, -14, 50], ['faesser', -14, 0], ['faesser', 13, -12], ['laterne', 3, 7], ['laterne', -7, -11]],
  [['stelzenhuette', -9, -3, 12], ['stelzenhuette', -17, -14, 56], ['stelzenhuette', 12, -15, -52], ['wachturm', 11, -2], ['marktstand', -5, -13, 70], ['marktstand', 6, -8, -30], ['marktstand', 4, -19, -10], ['feuer', 0, -11], ['boot', -11, 9, 76], ['boot', 16, 7, 118], ['netz', 5, 3, 10], ['kisten', 7, 5, 30], ['kisten', -12, -8, 0], ['faesser', -4, 4], ['laterne', -3, 8], ['laterne', 8, -12]],
];
/** Mole (Stege x = −6 und 11) mit Mauer nur auf einer Seite */
const MOLE: Row[][] = [
  [['zinnenmauer', -28, -9, 0, 11], ['zinnenmauer', -17.5, -9, 0, 11], ['zinnenturm', -37, -9], ['steinturm', 19, -7], ['kran', 2, 3], ['lagerhaus', -3, -23, 8], ['lagerhaus', 17, -24, -24], ['haus', 30, -14, -50], ['kisten', -16, -2, 10], ['faesser', 6, -8], ['laterne', -3, 6], ['laterne', 8, 6], ['laterne', 8, -16], ['boot', 20, 5, 100]],
  [['zinnenmauer', 22, -9, 0, 11], ['zinnenmauer', 32, -9, 0, 9], ['zinnenturm', 39, -9], ['lagerhaus', -16, -10, 22], ['haus', -26, -23, 50], ['haus', -11, -27, 16], ['scheune', 6, -23, -6], ['kran', 2, 4], ['kran', 16, 2], ['kisten', -12, 1, 30], ['faesser', 5, -5], ['laterne', -3, 7], ['laterne', 8, 7], ['laterne', -4, -16], ['fahne', 3, -13]],
];
const PLANS: Partial<Record<string, Row[][]>> = { hafen: HAFEN, kontor: KONTOR, werft: WERFT, perlen: PERLEN, schwarzmarkt: SCHWARZ, mole: MOLE };
/** Mitte der Stege: um diese Achse wird gespiegelt */
const AXIS: Partial<Record<string, number>> = { kontor: 2, werft: 0.5, mole: 2.5 };

/** Wie viele verschiedene Fronten ein Baustein hat (mit Spiegelung) */
export const harborFronts = (theme: string): number => (PLANS[theme]?.length ?? 0) * 2;

/**
 * Front eines Hafen-Bausteins: Stege aus dem Grundplan, alles Übrige aus dem Grundriss Nr. `n`. `home` = Haustyp des Bioms. Andere Bausteine bleiben.
 */
export function harborFront(theme: string, items: StructureDef[], home: StructureType, n: number): StructureDef[] {
  const P = PLANS[theme];
  if (!P) return items;
  const plan = P[n % P.length], m = Math.floor(n / P.length) % 2 ? -1 : 1, ax = AXIS[theme] ?? 0;
  return [
    ...items.filter((q) => q.t === 'steg'),
    ...plan.map(([t, x, z, yaw = 0, len]): StructureDef => ({ t: t === 'haus' ? home : t, x: ax + (x - ax) * m, z, yaw: yaw * m, ...(len !== undefined ? { len } : {}) })),
  ];
}
