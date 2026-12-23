// Raid-Katalog (6.0, Phase 5.2): alle Orte, die sich überfallen oder belagern lassen, mit Totenkopfstufe, Beute-Vorschau, Zustand und Zugang.
// Reine Daten und Regeln ohne three.js – die Seekarte und der Raid-Planer am Kartentisch fragen dieselben Funktionen.
//
// Zwei Größen: kleine Überfälle (5 – 8 Minuten, spontan ansegelbar: Schmugglerbuchten, Wachposten, Handels-Außenposten) und Groß-Raids
// (15 – 25 Minuten: die sechs Festungsinseln und die fünf Kaiser-Zitadellen, in drei Phasen Seeblockade → Sturm → Endboss).
import { DANGER, dangerOfLevel, type DangerTier } from '../data/balanceConfig';
import { CITADELS, FACTIONS, type FactionId, type PowerId } from '../data/factions';
import { KAISER_LEVEL, KAISER_SPECS } from '../data/kaiserIslands';
import type { CrewRarity } from '../crew/crewTypes';
import { isOccupied, remaining, type ConquestRecord } from './occupation';
import { raidAccess } from './raidRules';

export type RaidSize = 'ueberfall' | 'gross';
export type OutpostKind = 'schmuggler' | 'wachposten' | 'handel';
export type GrossKind = 'festung' | 'kaiser';
export type RaidKind = OutpostKind | GrossKind;
export type Skulls = 1 | 2 | 3 | 4 | 5;

export interface RaidEntry {
  /** Kennung des Raids = Kennung der Insel (je Insel ein Ort) */
  id: string;
  islandId: string;
  size: RaidSize;
  kind: RaidKind;
  /** Name des Außenpostens bzw. der Festung */
  name: string;
  /** Macht, die den Ort hält (null = Freibeuter) */
  factionId: FactionId | null;
  /** Kampfstufe der Verteidiger und Totenkopfstufe */
  level: number;
  skulls: Skulls;
  /** Wach-Hauptmann bzw. Endboss */
  captain: string;
  /** Dauer in Minuten von … bis */
  minutes: [number, number];
  info: string;
}

export const KIND_LABEL: Record<RaidKind, string> = { schmuggler: 'Schmugglerbucht', wachposten: 'Wachposten', handel: 'Handels-Außenposten', festung: 'Festung', kaiser: 'Kaiser-Bastion' };
export const SKULL_WORD: Record<Skulls, string> = { 1: 'Leicht', 2: 'Fordernd', 3: 'Schwer', 4: 'Sehr schwer', 5: 'Tödlich' };

/** Kampfstufe eines Überfalls je Gefahrenstufe des Ortes */
const SMALL_LEVEL: Record<DangerTier, number> = { 1: 3, 2: 7, 3: 11, 4: 16, 5: 21 };
const SMALL_SKULLS: Record<DangerTier, Skulls> = { 1: 1, 2: 1, 3: 2, 4: 3, 5: 3 };

const S = (islandId: string, tier: DangerTier, kind: OutpostKind, factionId: PowerId | null, name: string, captain: string, info: string): RaidEntry => ({
  id: islandId, islandId, size: 'ueberfall', kind, name, factionId, level: SMALL_LEVEL[tier], skulls: SMALL_SKULLS[tier], captain, minutes: [5, 8], info,
});

/** Kleine Überfälle. Der Zustand der Welt entscheidet, wer dort Wache steht: hält das eigene Team die Insel, haben Freibeuter den Posten besetzt. */
export const SMALL_RAIDS: readonly RaidEntry[] = [
  S('muschelruh', 1, 'schmuggler', null, 'Muschelkeller', 'Der Lahme Jost', 'Unter den Dünen lagern Fässer, die auf keiner Zollliste stehen.'),
  S('moewennest', 1, 'wachposten', 'england', 'Signalwache Möwennest', 'Sergeant Pike', 'Ein Signalmast, zwei Türme und eine Wache, die lieber Karten spielt.'),
  S('palmenkueste', 1, 'handel', 'niederlande', 'Zuckerlager Palmenküste', 'Faktor Brandt', 'Säcke bis unters Dach und eine Kompaniewache, die sie zählt.'),
  S('sturmklippe', 1, 'wachposten', 'niederlande', 'Klippenwache', 'Korporal van Dorn', 'Von hier sieht man jedes Segel. Man sieht auch, wenn sie brennen.'),
  S('seufzerinsel', 2, 'schmuggler', null, 'Seufzerkai', 'Die Graue Witwe', 'Wer hier anlegt, stellt keine Fragen und löscht das Licht.'),
  S('eulenstein', 2, 'wachposten', 'deutschland', 'Eulenwacht', 'Feldwebel Krähwinkel', 'Granit, Drill und zwei Geschütze, die jeden Morgen geputzt werden.'),
  S('wolfsklippe', 2, 'schmuggler', null, 'Wolfsgrube', 'Isegrim Holt', 'Beutegut dreier Mächte, bewacht von Leuten ohne Flagge.'),
  S('kohlenstieg', 2, 'handel', 'deutschland', 'Kohlenkontor', 'Rentmeister Stolz', 'Schmiedekohle für die Werften, Soldgeld für die Wache.'),
  S('aschezahn', 2, 'wachposten', 'kurogane', 'Aschewacht', 'Wachmeister Sorin', 'Rote Laternen über schwarzem Sand. Sie sehen dich zuerst.'),
  S('obsidianstrand', 2, 'schmuggler', null, 'Glasbucht', 'Messer-Mika', 'Obsidian schneidet Taue, Netze und Kehlen gleich gut.'),
  S('segelmacherhof', 2, 'handel', 'niederlande', 'Tuchspeicher', 'Prokurist de Wit', 'Segeltuch für eine ganze Flotte liegt hier trocken und teuer.'),
  S('clairvin', 2, 'wachposten', 'frankreich', 'Posten Clair-Vin', 'Lieutenant Moreau', 'Eine elegante Wache mit gutem Wein und schlechter Laune.'),
  S('kreideklippe', 3, 'wachposten', 'england', 'Kreidebatterie', 'Captain Harrow', 'Die Türme decken die Fahrrinne, der Hof deckt die Türme.'),
  S('nebelriff', 3, 'schmuggler', null, 'Nebelversteck', 'Der Leise Finn', 'Man hört die Ruder, bevor man das Lager sieht.'),
  S('zinnfels', 3, 'handel', 'england', 'Zinnkammer', 'Agent Whitlock', 'Zinnbarren, Lohnkisten und eine sehr nervöse Wache.'),
  S('eisenfels', 3, 'wachposten', 'deutschland', 'Eisenschanze', 'Hauptmann Rehberg', 'Schilde aus eigenem Erz, Geschütze aus eigenem Guss.'),
  S('schattenbucht', 3, 'schmuggler', null, 'Schattenmarkt', 'Kobra-Ines', 'Hier wird verkauft, was anderswo vermisst wird.'),
  S('zimtinsel', 3, 'handel', 'niederlande', 'Zimtfaktorei', 'Oberfaktor Claes', 'Der Duft lockt Händler an, die Kisten locken alle anderen an.'),
  S('korallenbucht', 3, 'schmuggler', null, 'Korallengrotte', 'Der Rote Baptiste', 'Eine Bucht wie gemalt, wären da nicht die Musketen.'),
  S('goldkueste', 4, 'handel', 'niederlande', 'Goldwaage Oranje', 'Schatzmeister ter Horst', 'Hier wird gewogen, was die Kompanie ein Jahr lang verdient.'),
  S('bakenriff', 4, 'wachposten', 'deutschland', 'Bakenschanze', 'Major Falkenrath', 'Drei Geschützwälle, ein Hof und ein Major, der nicht schläft.'),
  S('ferroir', 4, 'wachposten', 'frankreich', 'Redoute Ferroir', 'Commandant Lacroix', 'Schwarzes Eisen, weiße Handschuhe, präzise Salven.'),
  S('sturmhorn', 5, 'wachposten', 'england', 'Sturmhorn-Schanze', 'Colonel Ashdown', 'Am Rand der Karte stehen die Besten, weil hier niemand Hilfe holt.'),
  S('perlenhorn', 5, 'handel', 'niederlande', 'Perlenkammer', 'Kommissar van Rhee', 'Perlen in Fässern. Wer sie holt, hat sie verdient.'),
];

const BIG_SKULLS = (level: number): Skulls => (level <= 18 ? 3 : level < KAISER_LEVEL ? 4 : 5);

/** Groß-Raids: die sechs Festungsinseln (Belagerung in einer eigenen Instanz) und die fünf Kaiser-Zitadellen (offene Welt) */
export const BIG_RAIDS: readonly RaidEntry[] = [
  ...CITADELS.map((c): RaidEntry => ({
    id: c.id, islandId: c.id, size: 'gross', kind: 'festung', name: c.name, factionId: c.factionId, level: c.level, skulls: BIG_SKULLS(c.level), captain: c.boss, minutes: [15, 20], info: c.info,
  })),
  ...KAISER_SPECS.map((k): RaidEntry => ({
    id: k.id, islandId: k.id, size: 'gross', kind: 'kaiser', name: k.name, factionId: k.power, level: KAISER_LEVEL, skulls: 5, captain: k.boss.name, minutes: [20, 25], info: k.info,
  })),
];

export const RAID_CATALOG: readonly RaidEntry[] = [...SMALL_RAIDS, ...BIG_RAIDS];
export const RAID_BY_ID: Readonly<Record<string, RaidEntry>> = Object.fromEntries(RAID_CATALOG.map((r) => [r.id, r]));
export const raidEntry = (islandId: string): RaidEntry | null => RAID_BY_ID[islandId] ?? null;
export const isOutpost = (islandId: string): boolean => RAID_BY_ID[islandId]?.size === 'ueberfall';

// ---------- Zustand und Zugang ----------

/** Was der Spielstand über Raids weiß (Ausschnitt; `RaidSave` in `raidSave.ts` erfüllt ihn) */
export interface RaidWorldInfo {
  /** Spielzeit in Sekunden (`meta.playTime`) */
  now: number;
  /** Stufe des Kapitäns */
  level: number;
  discovered(islandId: string): boolean;
  /** Besitzer der Insel in der Welt (null = herrenlos) */
  owner(islandId: string): FactionId | null;
  /** Eigenes Team und mit ihm verbündete Mächte */
  friendly(f: FactionId): boolean;
  marineStanding: number;
  conquest(islandId: string): ConquestRecord | null;
  /** Kaiser-Zitadelle: Rest der Ruhezeit in Sekunden (0 = bereit) */
  kaiserRest(islandId: string): number;
  /** Kleiner Überfall: bereit ab dieser Spielzeit, Zahl der Siege */
  small(islandId: string): { readyAt: number; wins: number };
  /** Hier läuft gerade ein Raid */
  active: string | null;
}

export type RaidStatus = 'bereit' | 'laeuft' | 'ruhe' | 'besetzt' | 'gesperrt' | 'unentdeckt';
export interface RaidView {
  entry: RaidEntry;
  status: RaidStatus;
  /** Kurzer Satz zum Zustand („Bereit“, „Wache verstärkt sich noch 12 min“) */
  text: string;
  /** Rest der Ruhezeit bzw. Besatzung (s) */
  rest: number;
  /** Wer dort Wache steht (null = Freibeuter) */
  holder: FactionId | null;
  wins: number;
  /** Stufe des Kapitäns liegt klar darunter */
  risky: boolean;
}

const minText = (s: number): string => `${Math.max(1, Math.ceil(s / 60))} min`;

/** Wer hält den Außenposten? Der heutige Besitzer der Insel – außer er ist ein Freund: dann haben Freibeuter ihn besetzt */
export function holderOf(e: RaidEntry, w: Pick<RaidWorldInfo, 'owner' | 'friendly'>): FactionId | null {
  if (e.size === 'gross') return e.factionId;
  if (e.kind === 'schmuggler') return null;
  const f = w.owner(e.islandId) ?? e.factionId;
  return f && !w.friendly(f) ? f : null;
}

export function raidView(e: RaidEntry, w: RaidWorldInfo): RaidView {
  const c = w.conquest(e.islandId), small = e.size === 'ueberfall' ? w.small(e.islandId) : null;
  const v: RaidView = { entry: e, status: 'bereit', text: 'Bereit zum Angriff', rest: 0, holder: holderOf(e, w), wins: small ? small.wins : c?.conquestCount ?? 0, risky: w.level + 3 < e.level };
  if (w.active === e.islandId) { v.status = 'laeuft'; v.text = 'Der Angriff läuft'; return v; }
  if (!w.discovered(e.islandId)) { v.status = 'unentdeckt'; v.text = 'Noch nicht entdeckt'; return v; }
  if (small) {
    if (small.readyAt > w.now) { v.status = 'ruhe'; v.rest = small.readyAt - w.now; v.text = `Geplündert – neue Wache in ${minText(v.rest)}`; }
    return v;
  }
  if (e.kind === 'kaiser') {
    const rest = w.kaiserRest(e.islandId);
    if (rest > 0) { v.status = 'ruhe'; v.rest = rest; v.text = `Der Thron ist leer – Rückkehr des Kaisers in ${minText(rest)}`; }
    else if (e.factionId && w.friendly(e.factionId)) v.text = 'Deine eigene Seite – ein Angriff gilt trotzdem dem Kaiser';
    return v;
  }
  if (c && isOccupied(c, w.now)) { v.status = 'besetzt'; v.rest = remaining(c, w.now); v.text = `Unter deiner Flagge, noch ${minText(v.rest)}`; return v; }
  if (c?.plunderedUntil && c.plunderedUntil > w.now) { v.status = 'ruhe'; v.rest = c.plunderedUntil - w.now; v.text = `Geplündert – die Besatzung kehrt in ${minText(v.rest)} zurück`; return v; }
  const a = raidAccess(e.factionId ?? 'england', { marineStanding: w.marineStanding });
  if (!a.allowed) { v.status = 'gesperrt'; v.text = a.reason; }
  return v;
}

/** Kann von hier aus begonnen werden? */
export const raidOpen = (v: RaidView): boolean => v.status === 'bereit';

/** Sortierung für Planer und Karte: laufend, bereit (passende Stufe zuerst), besetzt, Ruhezeit, gesperrt, unentdeckt */
export function raidOrder(a: RaidView, b: RaidView, level: number): number {
  const O: Record<RaidStatus, number> = { laeuft: 0, bereit: 1, besetzt: 2, ruhe: 3, gesperrt: 4, unentdeckt: 5 };
  const over = (v: RaidView) => (v.entry.level > level + 3 ? 100 + v.entry.level : Math.abs(level - v.entry.level));
  return O[a.status] - O[b.status] || over(a) - over(b) || a.entry.name.localeCompare(b.entry.name, 'de');
}

// ---------- Beute-Vorschau ----------

/** Beute-Zahlen: kleine Truhe; Groß-Raid „Komplett plündern“ (Jackpot) und „Flagge hissen“ */
export const SPOILS = {
  small: {
    gold: (level: number): number => 480 + 72 * level,
    /** Wiederholung */
    repeat: 0.65,
    xp: (level: number): number => 220 + 46 * level,
    wood: [4, 9] as [number, number], supplies: [2, 4] as [number, number],
    /** Kaperbrief: beim ersten Sieg sicher, danach mit dieser Chance */
    letterAgain: 0.22,
    /** Schmuck: Chance und Tabelle je Totenkopf */
    trinket: { 1: 0.55, 2: 0.7, 3: 0.85, 4: 1, 5: 1 } as Record<Skulls, number>,
    table: { 1: [['gewoehnlich', 0.45], ['selten', 0.47], ['episch', 0.08]], 2: [['selten', 0.72], ['episch', 0.26], ['legendaer', 0.02]], 3: [['selten', 0.42], ['episch', 0.5], ['legendaer', 0.08]], 4: [['episch', 0.85], ['legendaer', 0.15]], 5: [['episch', 0.8], ['legendaer', 0.2]] } as Record<Skulls, [CrewRarity, number][]>,
    /** Ausrüstungsstück mit Sockeln */
    gear: { 1: 0.06, 2: 0.14, 3: 0.24, 4: 0.3, 5: 0.35 } as Record<Skulls, number>,
  },
  big: {
    /** Jackpot beim Plündern (zusätzlich zum Siegeslohn) */
    gold: (level: number): number => 3200 + 330 * level,
    /** Beim Hissen der Flagge gibt es nur diesen Anteil sofort, der Rest kommt als Tribut */
    flagGold: 0.25,
    letters: [3, 5] as [number, number],
    flagLetters: 1,
    /** Schmuck und Ausrüstung beim Plündern: beide sicher, nie unter Episch */
    table: { 3: [['episch', 0.76], ['legendaer', 0.21], ['mythisch', 0.03]], 4: [['episch', 0.66], ['legendaer', 0.28], ['mythisch', 0.06]], 5: [['episch', 0.45], ['legendaer', 0.41], ['mythisch', 0.14]] } as Record<3 | 4 | 5, [CrewRarity, number][]>,
    trinkets: 1, gear: 1,
  },
} as const;

export interface LootLine { icon: 'gold' | 'xp' | 'holz' | 'nachschub' | 'brief' | 'schmuck' | 'ausruestung' | 'siegel' | 'tribut' | 'offizier'; text: string; rarity?: CrewRarity }

const f0 = (n: number): string => Math.round(n).toLocaleString('de-DE');
const pct = (n: number): string => `${Math.round(n * 100)} %`;

/** Beute-Vorschau eines Ortes (für Karte und Planer) */
export function lootPreview(e: RaidEntry, wins = 0): LootLine[] {
  if (e.size === 'ueberfall') {
    const k = wins > 0 ? SPOILS.small.repeat : 1, best = SPOILS.small.table[e.skulls].at(-1)![0];
    return [
      { icon: 'gold', text: `rund ${f0(Math.round((SPOILS.small.gold(e.level) * k) / 50) * 50)} Gold` },
      { icon: 'holz', text: `${SPOILS.small.wood.join('–')} Hartholz` },
      { icon: 'nachschub', text: `${SPOILS.small.supplies.join('–')} Nachschub` },
      { icon: 'brief', text: wins > 0 ? `Goldener Kaperbrief (${pct(SPOILS.small.letterAgain)})` : 'Goldener Kaperbrief (erster Sieg sicher)', rarity: 'legendaer' },
      { icon: 'schmuck', text: `Offiziers-Schmuck (${pct(SPOILS.small.trinket[e.skulls])})`, rarity: best },
      { icon: 'ausruestung', text: `Ausrüstung mit Sockeln (${pct(SPOILS.small.gear[e.skulls])})`, rarity: 'episch' },
    ];
  }
  const s = e.skulls as 3 | 4 | 5;
  return [
    { icon: 'gold', text: `Plündern: rund ${f0(Math.round(SPOILS.big.gold(e.level) / 100) * 100)} Gold` },
    { icon: 'brief', text: `Plündern: ${SPOILS.big.letters.join('–')} Goldene Kaperbriefe`, rarity: 'legendaer' },
    { icon: 'schmuck', text: 'Plündern: Schmuck, Episch oder besser', rarity: SPOILS.big.table[s].at(-1)![0] },
    { icon: 'ausruestung', text: 'Plündern: Ausrüstung mit Sockeln, Episch oder besser', rarity: SPOILS.big.table[s].at(-1)![0] },
    ...(e.kind === 'festung' ? [{ icon: 'tribut' as const, text: 'Flagge hissen: laufender Tribut an Gold, Holz und Nachschub' }] : []),
    { icon: 'siegel', text: e.kind === 'kaiser' ? 'Kaiser-Siegel und Relikte' : 'Boss-Siegel und Trophäen-Rüstung', rarity: 'legendaer' },
  ];
}

/** Empfehlung der Kampfstufe für Anzeige: Gefahrenname des Ortes */
export const dangerName = (e: RaidEntry): string => DANGER[dangerOfLevel(e.level)].name;
export const holderName = (f: FactionId | null): string => (f ? FACTIONS[f].name : 'Freibeuter');
/** „englischer Wachposten“, „Wachposten der Marine“, „Schmugglerbucht der Freibeuter“ (Herkunft über das Adjektiv, nie „Xs“) */
export const outpostWord = (k: RaidKind, f: FactionId | null): string => {
  if (!f) return `${KIND_LABEL[k]} der Freibeuter`;
  if (f === 'marine') return `${KIND_LABEL[k]} der Marine`;
  return `${FACTIONS[f].adjective}${k === 'wachposten' || k === 'handel' ? 'er' : 'e'} ${KIND_LABEL[k]}`;
};
