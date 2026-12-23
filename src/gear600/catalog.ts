// 6.0 – Socket-Ausrüstung: die 18 starren Teile (Kopf, Schultern, Rücken, Gürtel, Waffen) als Daten – vier Sets zu vier Stücken und das kleine
// Admirals-Paar. Rein (kein three.js, kein DOM). Die Stücke laufen durch das vorhandene Ausrüstungs-System: `data/gear.ts` hängt `SOCKET_SETS` an
// `SETS`, Werte und Preise kommen aus `slotBudget`, Besitz und Anlegen aus `core/gearBag.ts`. Aussehen: `src/gear600/attach.ts`.
import type { GearCat } from '../data/equipment';
import type { GearSet } from '../data/gear';
import type { Rarity } from '../data/rarity';
import type { Tier } from '../data/balanceConfig';
import type { CrewRarity } from '../crew/crewTypes';

/** Modell-Kennung = Dateiname in public/assets/gear600/ */
export type SocketModelId =
  | 'gear_hat_sturmkrone_captain' | 'gear_crown_cursed_iron' | 'gear_hat_admiral_bicorne' | 'gear_mask_ghost_corsair' | 'gear_bandana_storm_brass'
  | 'gear_pauldron_royal_epaulette' | 'gear_pauldron_kraken_bone' | 'gear_pauldron_iron_corsair' | 'gear_pauldron_abyss_gold'
  | 'gear_back_navigator_pack' | 'gear_back_crossed_cutlasses' | 'gear_back_soul_lantern' | 'gear_belt_pirate_trophy'
  | 'gear_wpn_sturmkrone_greatsword' | 'gear_wpn_gilded_cutlass' | 'gear_wpn_flintlock_duel' | 'gear_wpn_storm_trident' | 'gear_wpn_boarding_axe';

/** Halterung am Körper (Räume: tools/gear600/pieces.mjs) */
export type SocketKind = 'head' | 'shoulder' | 'back' | 'belt' | 'weapon' | 'pistol';
/** Woher ein Stück kommt (EINE Drop-Tabelle: src/gear600/drops.ts) */
export type SocketDropSource = 'raidboss' | 'raid' | 'entern' | 'truhe' | 'kontor' | 'tiefsee';

export interface SocketPiece {
  /** Stück-Kennung `<set>_<platz>` – dieselbe wie im Ausrüstungs-Katalog, im Spielstand, im Aussehen (`look.extra`) und im Netz */
  id: string;
  model: SocketModelId;
  set: string;
  cat: GearCat;
  kind: SocketKind;
  n: string;
  rarity: CrewRarity;
  /** leise glimmende Runen, Flammen oder Steine (nur Uniform `uSkCore`) */
  glow: number;
  /** Kopfteile, unter denen das offene Haar bleibt (Krone): kein flaches Hut-Haar */
  openHair?: boolean;
  /** Waffen: Darstellungsstile, deren Waffe in der Hand dieses Aussehen annimmt (sonst wird sie als Trophäe getragen) */
  styles?: readonly string[];
  from: readonly SocketDropSource[];
}

const RAR_TIER: Record<CrewRarity, Tier> = { gewoehnlich: 2, selten: 3, episch: 4, legendaer: 5, mythisch: 5 };
/** Güte eines Stücks → Qualitätsstufe (`data/balanceConfig.ts`): Selten 3, Episch 4, Legendär und Mythisch 5 */
export const tierOfRarity = (r: CrewRarity): Tier => RAR_TIER[r];

type Def = Omit<SocketPiece, 'id' | 'set'> & { d: string };
interface SetDef { id: string; n: string; palette: [string, string]; level: number; d: string; source: string; small: GearSet['bonus3']; full: GearSet['bonus3']; pieces: Def[] }

const SET_DEFS: SetDef[] = [
  {
    id: 's6krone', n: 'Set der Sturmkrone', level: 60, palette: ['#6E1018', '#E8C25A'],
    d: 'Karmesin, Altgold und schwarzer Stahl: die Tracht derer, die unter der Krone segeln – vom Dreispitz bis zur Runenklinge.',
    source: 'Endbosse der Groß-Raids, geplünderte Festungen und geenterte Kriegsschiffe.',
    small: { hp: 160, atk: 0.05 }, full: { hp: 420, atk: 0.14, crit: 0.05, reduce: 0.05 },
    pieces: [
      { model: 'gear_hat_sturmkrone_captain', cat: 'head', kind: 'head', n: 'Dreispitz der Sturmkrone', rarity: 'legendaer', glow: 0, from: ['raidboss', 'entern'], d: 'Schwarzer Samt mit Goldborte, Karmesinfeder und dem Kronen-Wappen auf der Krempe.' },
      { model: 'gear_pauldron_royal_epaulette', cat: 'shoulder', kind: 'shoulder', n: 'Königliche Epauletten', rarity: 'legendaer', glow: 0, from: ['raidboss', 'raid'], d: 'Getriebenes Gold mit schweren Fransen – auf jedem Deck sofort zu erkennen.' },
      { model: 'gear_back_navigator_pack', cat: 'cloak', kind: 'back', n: 'Seesack des Steuermanns', rarity: 'selten', glow: 0, from: ['entern', 'truhe', 'kontor'], d: 'Leder, Kartenrollen und ein Messingkompass: alles, was ein Navigator zum Überleben braucht.' },
      { model: 'gear_wpn_sturmkrone_greatsword', cat: 'mainhand', kind: 'weapon', n: 'Runenklinge der Sturmkrone', rarity: 'mythisch', glow: 0.8, styles: ['zweihaender', 'langklinge'], from: ['raidboss'], d: 'In der Hohlkehle glimmen Sturmrunen, die Parierstange trägt die Krone.' },
    ],
  },
  {
    id: 's6kraken', n: 'Set des Krakenjägers', level: 45, palette: ['#1F4A50', '#C9A24A'],
    d: 'Bein, Tiefseeleder und Messing: getragen von Seeleuten, die dem Kraken schon einmal ins Auge gesehen haben.',
    source: 'Tiefsee-Expeditionen, Schatztruhen und das Kaper-Münzen-Kontor.',
    small: { hp: 140, faji: 0.08 }, full: { hp: 380, faji: 0.2, atk: 0.1, reduce: 0.04 },
    pieces: [
      { model: 'gear_bandana_storm_brass', cat: 'head', kind: 'head', n: 'Sturmtuch mit Messingplatte', rarity: 'selten', glow: 0, from: ['entern', 'truhe', 'kontor'], d: 'Straff gebundenes Tuch, vorn eine gravierte Messingplatte gegen Splitter.' },
      { model: 'gear_pauldron_kraken_bone', cat: 'shoulder', kind: 'shoulder', n: 'Krakenbein-Schultern', rarity: 'episch', glow: 0, from: ['tiefsee', 'raid'], d: 'Geschnitztes Krakenbein über dunklem Leder, an den Rändern sitzen Saugnäpfe aus Horn.' },
      { model: 'gear_belt_pirate_trophy', cat: 'legs', kind: 'belt', n: 'Trophäengurt', rarity: 'episch', glow: 0, from: ['entern', 'truhe', 'tiefsee'], d: 'Breiter Gurt mit Schädelschnalle, Taschen, Zähnen und Münzen aus sieben Meeren.' },
      { model: 'gear_wpn_storm_trident', cat: 'mainhand', kind: 'weapon', n: 'Dreizack der Sturmtiefe', rarity: 'legendaer', glow: 0.8, styles: ['effekt'], from: ['tiefsee', 'raidboss'], d: 'Zwischen den Zinken sitzt ein Stein aus der Tiefe – er antwortet auf Faji.' },
    ],
  },
  {
    id: 's6kaiser', n: 'Set des Kaisers', level: 70, palette: ['#2A1C3A', '#F2C24A'],
    d: 'Beutestücke gefallener Kaiser: verfluchtes Eisen, Abgrundgold und Waffen, die für einen Thron geschmiedet wurden.',
    source: 'Endbosse der Groß-Raids und Kaiser-Zitadellen, dazu das Kaper-Münzen-Kontor.',
    small: { crit: 0.04, hp: 120 }, full: { crit: 0.1, atk: 0.12, hp: 360, gold: 0.1 },
    pieces: [
      { model: 'gear_crown_cursed_iron', cat: 'head', kind: 'head', n: 'Krone aus verfluchtem Eisen', rarity: 'mythisch', glow: 0.9, openHair: true, from: ['raidboss'], d: 'Schwarzes Eisen, gesplitterte Zacken und Steine, in denen noch ein kaltes Licht wohnt.' },
      { model: 'gear_pauldron_abyss_gold', cat: 'shoulder', kind: 'shoulder', n: 'Schultern aus Abgrundgold', rarity: 'legendaer', glow: 0, from: ['raidboss', 'tiefsee'], d: 'Gold, das zu lange auf dem Meeresgrund lag: dunkel angelaufen, tief graviert.' },
      { model: 'gear_wpn_gilded_cutlass', cat: 'mainhand', kind: 'weapon', n: 'Vergoldetes Entermesser', rarity: 'legendaer', glow: 0, styles: ['saebel', 'doppel'], from: ['entern', 'raidboss', 'kontor'], d: 'Breite Klinge mit Goldätzung, der Korb schließt sich um die ganze Hand.' },
      { model: 'gear_wpn_flintlock_duel', cat: 'offhand', kind: 'pistol', n: 'Duellpistole des Kaisers', rarity: 'episch', glow: 0, from: ['entern', 'truhe', 'kontor'], d: 'Nussbaum, Silber und ein einziger Schuss. Steckt griffbereit im Gürtel.' },
    ],
  },
  {
    id: 's6geist', n: 'Set des Geisterkorsaren', level: 55, palette: ['#22303A', '#6FD8C8'],
    d: 'Rostiges Eisen und kaltes Seelenlicht: wer das ganze Set trägt, wird auf nebligen Meeren für einen Wiedergänger gehalten.',
    source: 'Kleine Überfälle, geenterte Schiffe und Tiefsee-Expeditionen.',
    small: { reduce: 0.03, hp: 140 }, full: { reduce: 0.08, atk: 0.1, crit: 0.05, hp: 380 },
    pieces: [
      { model: 'gear_mask_ghost_corsair', cat: 'head', kind: 'head', n: 'Maske des Geisterkorsaren', rarity: 'legendaer', glow: 0, from: ['raid', 'tiefsee', 'raidboss'], d: 'Eine Schädelmaske aus gebleichtem Holz – dahinter sieht man nur die Augen.' },
      { model: 'gear_pauldron_iron_corsair', cat: 'shoulder', kind: 'shoulder', n: 'Eisenschultern des Korsaren', rarity: 'episch', glow: 0, from: ['raid', 'entern'], d: 'Genietete Eisenplatten, vom Salzwasser gezeichnet und trotzdem nie gebrochen.' },
      { model: 'gear_back_soul_lantern', cat: 'cloak', kind: 'back', n: 'Seelenlaterne', rarity: 'mythisch', glow: 1, from: ['tiefsee', 'raidboss'], d: 'In der Laterne brennt ein grünes Licht, das kein Sturm auslöscht.' },
      { model: 'gear_wpn_boarding_axe', cat: 'mainhand', kind: 'weapon', n: 'Enterbeil', rarity: 'selten', glow: 0, styles: ['saebel', 'doppel'], from: ['entern', 'raid', 'truhe', 'kontor'], d: 'Kurzer Schaft, schweres Blatt, hinten ein Dorn für Taue und Türen.' },
    ],
  },
  {
    id: 's6admiral', n: 'Erbe des Admirals', level: 40, palette: ['#1C2A48', '#E3C06A'],
    d: 'Zwei Erinnerungsstücke an einen Admiral, der lieber selbst enterte: sein Zweispitz und seine gekreuzten Klingen.',
    source: 'Geenterte Marine-Schiffe, Schatztruhen und das Kaper-Münzen-Kontor.',
    small: { atk: 0.04, hp: 100 }, full: { atk: 0.04, hp: 100 },
    pieces: [
      { model: 'gear_hat_admiral_bicorne', cat: 'head', kind: 'head', n: 'Zweispitz des Admirals', rarity: 'episch', glow: 0, from: ['entern', 'truhe', 'kontor', 'raid'], d: 'Nachtblauer Filz mit Goldtresse und Kokarde, tadellos gebürstet.' },
      { model: 'gear_back_crossed_cutlasses', cat: 'cloak', kind: 'back', n: 'Gekreuzte Entermesser', rarity: 'episch', glow: 0, from: ['entern', 'raid', 'truhe'], d: 'Zwei Klingen über Kreuz in Lederscheiden – Zierde auf dem Rücken und Warnung zugleich.' },
    ],
  },
];

/** Alle 18 Stücke mit Kennung */
export const SOCKET_PIECES: readonly SocketPiece[] = SET_DEFS.flatMap((s) => s.pieces.map(({ d: _d, ...p }) => ({ ...p, id: `${s.id}_${p.cat}`, set: s.id })));
export const SOCKET_BY_ID: Readonly<Record<string, SocketPiece>> = Object.fromEntries(SOCKET_PIECES.map((p) => [p.id, p]));
export const SOCKET_IDS_ALL: readonly string[] = SOCKET_PIECES.map((p) => p.id);
export const SOCKET_SET_IDS: readonly string[] = SET_DEFS.map((s) => s.id);
/** Bild eines Stücks (192², freigestellt) für Menüs */
export const socketIcon = (id: string): string | null => { const p = SOCKET_BY_ID[id]; return p ? `assets/gear600/${p.model}_icon.webp` : null; };

/** Plätze der Socket-Teile in der Reihenfolge des Kleiderschranks */
export const SOCKET_CATS: readonly GearCat[] = ['head', 'shoulder', 'cloak', 'legs', 'mainhand', 'offhand'];
export const SOCKET_CAT_LABEL: Partial<Record<GearCat, string>> = { head: 'Kopf', shoulder: 'Schultern', cloak: 'Rücken', legs: 'Gürtel', mainhand: 'Waffe', offhand: 'Pistole' };

/** Güte → Güte des alten Vier-Stufen-Systems (Läden, Meldungen, Gruppenwürfel); Mythisch zählt dort als Legendär */
const toRarity = (r: CrewRarity): Rarity => (r === 'mythisch' ? 'legendaer' : r);

/** Die Sets für `data/gear.ts`: ab zwei Stücken der kleine, komplett der große Bonus; nie Zufallsbeute, Laden oder Gegner-Kleidung (`endgame`) */
export const SOCKET_SETS: GearSet[] = SET_DEFS.map((s): GearSet => ({
  id: s.id, n: s.n, rarity: 'legendaer', level: s.level, palette: s.palette, d: s.d, source: s.source, endgame: true, socketGear: true, smallAt: 2,
  pieces: Object.fromEntries(s.pieces.map((p) => [p.cat, { n: p.n, parts: [], d: p.d, rarity: toRarity(p.rarity), tier: tierOfRarity(p.rarity), ...(p.rarity === 'mythisch' ? { mythic: true } : {}) }])),
  bonus3: s.small, bonusAll: s.full,
}));

/** Güte eines Stücks (Mythisch eingeschlossen) */
export const socketRarity = (id: string): CrewRarity => SOCKET_BY_ID[id]?.rarity ?? 'gewoehnlich';
