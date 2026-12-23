// Update 6.0 · Folgen der Antworten: was eine Wahl im Gespräch sofort bewirkt (Moral, Ruhm, Gold, Matrosen, Kaperbriefe) und was sie später
// auslöst. Reine Daten. Jede Antwort zahlt genau einmal je Spielstand (`pickOnce`): wer ein Gespräch abbricht und neu beginnt, darf anders
// antworten, bekommt aber keinen zweiten Lohn. Spätere Rückbezüge stehen in den Szenen selbst (`when: { pick }`, data/storyScenes.ts).
import { STORY_PICKS, type StoryKey, type StoryState } from './storyState';

export interface PickEffect {
  gold?: number;
  fame?: number;
  /** Moral der Mannschaft (0 … 100) */
  morale?: number;
  letters?: number;
  rum?: number;
  /** freie Matrosen-Plätze des Flaggschiffs füllen */
  crew?: true;
  /** Zeile unter dem Gespräch */
  note: string;
}

/** Schlüssel `<Merker>:<Wert>`. `festung` und `krone` fehlen: dort sind der Raid bzw. das Geschenk die Folge. */
export const PICK_EFFECTS: Readonly<Record<string, PickEffect>> = {
  'motiv:schwur': { morale: 8, note: 'Deine Leute rücken zusammen: Moral +8' },
  'motiv:freiheit': { rum: 1, note: 'Gerstenkorn schenkt dir den Rest vom Rum: +1 Rum' },
  'motiv:ruhm': { fame: 25, note: 'Die ersten Strophen entstehen: Ruhm +25' },
  'ilse:eilig': { fame: 10, note: 'Ilse merkt sich deinen Eifer: Ruhm +10' },
  'ilse:ruhig': { morale: 5, note: 'Eine ruhige Hand am Ruder: Moral +5' },
  'gefangene:frei': { fame: 40, note: 'Man erzählt sich von deiner Milde: Ruhm +40' },
  'gefangene:geld': { gold: 300, note: 'Die Reederei zahlt: +300 Gold' },
  'gefangene:crew': { crew: true, morale: 4, note: 'Wer bleiben wollte, steht jetzt an deinen Tauen: Matrosen aufgefüllt, Moral +4' },
  'fuehrung:fuersorge': { morale: 12, note: 'Die Mannschaft vertraut dir: Moral +12' },
  'fuehrung:strenge': { fame: 30, note: 'Dein Schiff gilt als eines, auf dem jeder Handgriff sitzt: Ruhm +30' },
  'fuehrung:zuversicht': { morale: 8, rum: 1, note: 'Heute Abend wird angestoßen: Moral +8, +1 Rum' },
  'schiff:gruenmarkt': { morale: 4, note: 'Der Name steht am Heck, und keiner lacht: Moral +4' },
  'schiff:gruss': { fame: 10, note: 'Den Namen kennt man in jedem Hafen: Ruhm +10' },
  'schiff:moewentrotz': { gold: 80, note: 'Lotblei legt die Farbe obendrauf: +80 Gold' },
  'baldo:spott': { gold: 60, note: 'Der ganze Tisch lacht und zahlt die Runde: +60 Gold' },
  'baldo:ernst': { rum: 2, note: 'Baldo packt dir etwas gegen kalte Hände ein: +2 Rum' },
  'furcht:ehrlich': { morale: 14, note: 'Keiner ist mehr allein mit seiner Angst: Moral +14' },
  'furcht:scherz': { morale: 9, note: 'Das Lachen reicht bis in den Ausguck: Moral +9' },
  'furcht:befehl': { fame: 25, morale: -3, note: 'Alle Posten besetzt, niemand sagt ein Wort: Ruhm +25, Moral −3' },
  'erbstueck:hut': { note: '' },
  'erbstueck:schultern': { note: '' },
  'erbstueck:maske': { note: '' },
  'abschied:ernst': { fame: 40, note: 'Der Hafen hat es gehört: Ruhm +40' },
  'abschied:fest': { morale: 15, note: 'Deine Leute wollen den Wein auch: Moral +15' },
  'glocke:schiff': { morale: 10, note: 'Die Glocke hängt am Besanmast: Moral +10' },
  'glocke:sven': { fame: 30, note: 'Auf der Sturmklippe läutet jetzt eine Glocke: Ruhm +30' },
  'boot:wahrheit': { fame: 20, note: 'Hinnerk erzählt es weiter, Wort für Wort: Ruhm +20' },
  'boot:trost': { morale: 6, note: 'Deine Leute haben zugehört: Moral +6' },
  'schatz:teilen': { letters: 1, note: 'Baldos Lesezeichen: +1 Kaperbrief' },
  'schatz:behalten': { gold: 150, note: 'Baldos Hälfte bleibt bei dir: +150 Gold' },
};

/** Antwort merken; liefert die Folge genau beim ersten Mal (sonst null) */
export function pickOnce(st: StoryState, key: StoryKey, value: string): PickEffect | null {
  if (!(STORY_PICKS[key] as readonly string[]).includes(value)) return null;
  const first = st.picks[key] === undefined;
  st.picks[key] = value;
  return first ? PICK_EFFECTS[`${key}:${value}`] ?? null : null;
}

/** Festungs-Entscheidung im Showdown (Kapitel k7): verbündete Schiffe bzw. härtere Geschütze */
export const FESTUNG = { allies: 2, cannonK: 1.12 } as const;
/** Krone tragen: Kaperbriefe; Krone teilen: Ansehen bei allen Mächten; Krone versenken: Kaper-Münzen und eine Bucht, die jede klare Nacht leuchtet */
export const CROWN = { letters: 10, standing: 10, coins: 200 } as const;
/** Ersatz, wenn ein Geschenk keinen Platz mehr hat (volle Armada, alle Erbstücke schon gefunden) */
export const GIFT_FALLBACK = { sloopGold: 4000, heirloomLetters: 4 } as const;
/** Leuchtendes Wasser der Geschichte: offene See nordwestlich von Ankerglück, auf halbem Weg zum Nebelarchipel */
export const STORY_GLOW = { x: 330, z: 760, r: 300 } as const;
