// Patch 4.9.7a – Zeilen des Welt-Ladebildschirms (Stufe 2): Seemannsweisheiten und Lore der Sturmkrone-Welt, eigene Texte. Rein (Daten).

export const LORE_LINES: readonly string[] = [
  'Wer in Ankerglück an Land geht, lässt seinen Namen am Steg und holt ihn erst wieder ab, wenn er ihn verdient hat.',
  'Die Alten sagen, der Sturm habe eine Krone – und wer sie trägt, dem gehorcht jede Welle zwischen den fünf Mächten.',
  'Ein Kapitän ist nur so stark wie die Crew, die nachts an Deck bleibt, wenn alle anderen schlafen.',
  'Die Laternen am Hafen brennen nie aus. Man sagt, sie zählen die Schiffe, die nicht zurückkehren.',
  'Auf hoher See gibt es kein Gesetz – nur Wind, Pulver und das Wort, das man gibt.',
  'Faji ist kein Zauber. Es ist der Wille, der lauter wird als der Sturm.',
  'Hinter dem fünften Ring schweigen die Karten. Dort beginnen die Gewässer der Kaiser.',
  'Gold vergeht, Holz verrottet. Was bleibt, ist der Ruf, den der Wind von Hafen zu Hafen trägt.',
  'Die Marine nennt es Ordnung. Die Freibeuter nennen es Ketten. Das Meer nennt es gar nichts.',
  'Kein Schiff ist zu klein für einen großen Kapitän – nur zu langsam für einen dummen.',
  'Wer die Strömungen kennt, braucht keinen Wind. Wer den Wind kennt, braucht kein Glück.',
  'In der Kathedrale von Ankerglück brennt für jede verlorene Seele eine Kerze. Es sind viele.',
  'Ein Säbel zieht man einmal. Ein zweites Mal zieht ihn nur, wer beim ersten Mal gezögert hat.',
  'Leinen los heißt nicht Abschied. Es heißt: Wir sehen uns am Horizont.',
];

/** Statuszeilen der Ladeabschnitte (echte Arbeit, in dieser Reihenfolge) */
export const WORLD_LOAD_STEPS = {
  warm: 'Gegner und Effekte werden vorbereitet',
  deferred: 'Kino-Effekte und Legenden werden geladen',
  harbor: 'Ankerglück wird aufgebaut',
  world: 'Die Welt erwacht',
  shaders: 'Licht und Schatten werden gesetzt',
  ready: 'Leinen los',
} as const;
