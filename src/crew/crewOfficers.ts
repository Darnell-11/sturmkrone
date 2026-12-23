/**
 * Etappe 5.0a – die Offiziere der Taverne „Ankerglück“ (eigene Figuren, eigene Namen). Rein: nur Daten. Aussehen als Hinweise (Haut, Frisur,
 * Haarfarbe, Bart); die Kleidung steigt mit der Seltenheit (`officerLook` in `crew/crewLooks.ts`).
 */
import type { RailArchetype } from './crewData';
import type { CrewRarity, OfficerRole } from './crewTypes';

export interface OfficerDef {
  id: string;
  name: string;
  role: OfficerRole;
  rarity: CrewRarity;
  female: boolean;
  /** Index in SKIN_TONES */
  skin: number;
  hair: string;
  hairColor: string;
  beard: string;
  archetype: RailArchetype;
  /** Signatur-Fähigkeit (nur Mythisch) */
  signature?: { name: string; desc: string };
  quote: string;
}

const O = (id: string, name: string, role: OfficerRole, rarity: CrewRarity, female: boolean, skin: number, hair: string, hairColor: string, beard: string, archetype: RailArchetype, quote: string, signature?: OfficerDef['signature']): OfficerDef =>
  ({ id, name, role, rarity, female, skin, hair, hairColor, beard, archetype, quote, signature });

export const OFFICER_DEFS: readonly OfficerDef[] = [
  // Gewöhnlich (Bronze)
  O('bram', 'Bram Rußfinger', 'kanonier', 'gewoehnlich', false, 3, 'm_rogue_crop', '#3A2618', 'stoppeln', 'inferno', 'Erst zielen, dann fluchen.'),
  O('gesa', 'Gesa Lunte', 'kanonier', 'gewoehnlich', true, 1, 'f_corsair_bun', '#5A3A22', 'keiner', 'inferno', 'Eine Lunte brennt nie zweimal.'),
  O('tjark', 'Tjark Sternkiek', 'navigator', 'gewoehnlich', false, 2, 'm_corsair_waves', '#8A5A2E', 'keiner', 'sturm', 'Der Polarstern lügt nicht.'),
  O('merle', 'Merle Windrose', 'navigator', 'gewoehnlich', true, 4, 'f_corsair_ponytail', '#1E1A18', 'keiner', 'sturm', 'Wind von achtern, Käpt’n!'),
  O('hinnerk', 'Hinnerk Spund', 'zimmermann', 'gewoehnlich', false, 5, 'glatze', '#3A2618', 'vollbart', 'koenigslicht', 'Ein Nagel zur rechten Zeit …'),
  O('ilka', 'Ilka Hobel', 'zimmermann', 'gewoehnlich', true, 2, 'f_layered_mid', '#A8442A', 'keiner', 'koenigslicht', 'Holz atmet. Man muss nur zuhören.'),
  O('knut', 'Knut Grimmhaken', 'enterer', 'gewoehnlich', false, 6, 'm_pirate_braids', '#1E1A18', 'kinnbart', 'blut', 'Rüber und rein!'),
  O('rona', 'Rona Klingsporn', 'enterer', 'gewoehnlich', true, 3, 'f_long_braid', '#3A2618', 'keiner', 'blut', 'Ich zähle die Haken, nicht die Feinde.'),
  O('jasper', 'Jasper Kräuterbeutel', 'arzt', 'gewoehnlich', false, 1, 'm_curly_medium', '#5A3A22', 'schnurrbart', 'geister', 'Beißen Sie auf das Holz.'),
  O('thea', 'Thea Salbe', 'arzt', 'gewoehnlich', true, 0, 'f_side_swept_long', '#C9A26B', 'keiner', 'geister', 'Stillhalten, dann tut’s halb so weh.'),
  // Selten (Saphir)
  O('magnus', 'Magnus Donnerrohr', 'kanonier', 'selten', false, 4, 'm_wild_mane', '#3A2618', 'vollbart', 'inferno', 'Laden, ausrennen, Feuer!'),
  O('linnea', 'Linnea Brandschuss', 'kanonier', 'selten', true, 2, 'f_pirate_braidwaves', '#A8442A', 'keiner', 'inferno', 'Ich treffe, was ich sehe.'),
  O('edvard', 'Edvard Kimmling', 'navigator', 'selten', false, 1, 'm_noble_slickback', '#C9A26B', 'kinnbart', 'sturm', 'Die Kimm verrät jede Böe.'),
  O('svea', 'Svea Nordlicht', 'navigator', 'selten', true, 0, 'f_curly_long', '#F0E6C8', 'keiner', 'sturm', 'Das Meer hat Straßen. Ich kenne sie.'),
  O('ansgar', 'Ansgar Eichenspant', 'zimmermann', 'selten', false, 3, 'm_pirate_halfup', '#5A3A22', 'koteletten', 'koenigslicht', 'Eiche hält. Immer.'),
  O('hilde', 'Hilde Teerpinsel', 'zimmermann', 'selten', true, 5, 'f_corsair_bun', '#1E1A18', 'keiner', 'koenigslicht', 'Teer, Werg, fertig.'),
  O('rasmus', 'Rasmus Wellenbrecher', 'enterer', 'selten', false, 7, 'm_rogue_crop', '#1E1A18', 'stoppeln', 'blut', 'Haken fest – und los!'),
  O('kaja', 'Kaja Sturmhaken', 'enterer', 'selten', true, 4, 'f_long_braid', '#3A2618', 'keiner', 'blut', 'Ihr Deck ist bald unser Deck.'),
  O('fennrich', 'Doktor Fennrich', 'arzt', 'selten', false, 0, 'm_noble_slickback', '#8C8A88', 'schnurrbart', 'geister', 'Diagnose: Pech. Behandlung: Rum.'),
  O('ylva', 'Ylva Mohnblatt', 'arzt', 'selten', true, 1, 'f_layered_mid', '#5A3A22', 'keiner', 'geister', 'Atmen. Ein, aus.'),
  // Episch (Amethyst)
  O('gunnar', 'Gunnar Feuerlunge', 'kanonier', 'episch', false, 2, 'm_wild_mane', '#A8442A', 'vollbart', 'inferno', 'Mehr Pulver! Noch mehr!'),
  O('esme', 'Esme Pulverkrone', 'kanonier', 'episch', true, 6, 'f_curly_long', '#1E1A18', 'keiner', 'inferno', 'Jede Kugel hat einen Namen.'),
  O('corvin', 'Corvin Nebelweiser', 'navigator', 'episch', false, 1, 'm_corsair_waves', '#1E1A18', 'kinnbart', 'geister', 'Im Nebel bin ich zu Hause.'),
  O('alva', 'Alva Gezeitenblick', 'navigator', 'episch', true, 3, 'f_side_swept_long', '#8A5A2E', 'keiner', 'sturm', 'Die Flut kommt in elf Minuten.'),
  O('bodo_k', 'Bodo Kielmeister', 'zimmermann', 'episch', false, 4, 'glatze', '#3A2618', 'vollbart', 'koenigslicht', 'Kein Leck überlebt meinen Hammer.'),
  O('runa', 'Runa Spantenherz', 'zimmermann', 'episch', true, 2, 'f_pirate_braidwaves', '#5A3A22', 'keiner', 'koenigslicht', 'Das Schiff ist ein Lebewesen.'),
  O('darian', 'Darian Schwarzhaken', 'enterer', 'episch', false, 5, 'm_pirate_braids', '#1E1A18', 'vollbart', 'blut', 'Schatten zuerst, Stahl danach.'),
  O('mira', 'Mira Säbelwind', 'enterer', 'episch', true, 1, 'f_corsair_ponytail', '#A8442A', 'keiner', 'sturm', 'Schneller als ihr Bootsmann.'),
  O('orlin', 'Orlin Bitterwurz', 'arzt', 'episch', false, 7, 'm_curly_medium', '#1E1A18', 'stoppeln', 'geister', 'Bitter heilt.'),
  O('selma', 'Selma Heilhand', 'arzt', 'episch', true, 3, 'f_corsair_bun', '#C9A26B', 'keiner', 'koenigslicht', 'Ich lasse niemanden zurück.'),
  // Legendär (Königsgold)
  O('kassandra', 'Kassandra Bronzezahn', 'kanonier', 'legendaer', true, 4, 'f_pirate_braidwaves', '#1E1A18', 'keiner', 'inferno', 'Drei Breitseiten, ein Wrack.'),
  O('lorcan', 'Lorcan der Kartenseher', 'navigator', 'legendaer', false, 0, 'm_noble_slickback', '#F0E6C8', 'kinnbart', 'sturm', 'Jede Karte ist ein Versprechen.'),
  O('ingrid', 'Ingrid Plankenwacht', 'zimmermann', 'legendaer', true, 2, 'f_long_braid', '#8A5A2E', 'keiner', 'koenigslicht', 'Solange ich atme, sinkt sie nicht.'),
  O('thorvald', 'Thorvald Eisenreling', 'enterer', 'legendaer', false, 3, 'm_wild_mane', '#C9A26B', 'vollbart', 'blut', 'Die Reling ist meine Festung.'),
  O('saphira', 'Saphira Wundenbann', 'arzt', 'legendaer', true, 5, 'f_side_swept_long', '#1E1A18', 'keiner', 'geister', 'Der Tod wartet heute vergeblich.'),
  // Mythisch (Sturmkrone-Karmesin)
  O('eisenbart', 'Eisenbart der Aschebringer', 'kanonier', 'mythisch', false, 4, 'm_wild_mane', '#3A2618', 'vollbart', 'inferno', 'Asche zu Asche, Pulver zu Pulver.',
    { name: 'Überladene Salve', desc: 'Jede 3. Breitseite wird zur Brand- und Splitter-Salve (+60 % Schaden), +20 % Nachladetempo.' }),
  O('sera', 'Sera die Sturmjägerin', 'navigator', 'mythisch', true, 2, 'f_corsair_ponytail', '#C8CCD8', 'keiner', 'sturm', 'Ich jage den Sturm – nicht umgekehrt.',
    { name: 'Sturmjagd', desc: '+18 % Höchstfahrt, halber Fahrtverlust gegen den Wind, −25 % Orkanschaden.' }),
  O('torben', 'Meister Torben', 'zimmermann', 'mythisch', false, 1, 'm_pirate_halfup', '#8C8A88', 'vollbart', 'koenigslicht', 'Ein Schiff stirbt nur, wenn ich es erlaube.',
    { name: 'Meisterhand', desc: 'Doppeltes Flicktempo im Unterdeck, −50 % Planken, langsame Rumpf-Regeneration.' }),
  O('vex', 'Vex Blutklinge', 'enterer', 'mythisch', true, 6, 'f_long_braid', '#1E1A18', 'keiner', 'blut', 'Ein Haken, ein Hieb, ein Schiff.',
    { name: 'Blutwelle', desc: 'Nahkampf-Ansturm an der Reling, −40 % Matrosen-Verluste.' }),
  O('kaelis', 'Kaelis der Gezeitenrufer', 'arzt', 'mythisch', false, 5, 'm_corsair_waves', '#1E1A18', 'kinnbart', 'geister', 'Die Gezeiten heilen, die Gezeiten richten.',
    { name: 'Gezeitenruf', desc: 'Heilende Wellen, Äther-Salven auf Feinde, halbe Verwundungszeit und Heilkosten.' }),
];

/**
 * 6.0: Trophäen-Offiziere – je Posten einer, legendär, nur über Raid-Meilensteine (`raid/raidSave.ts`). Bewusst NICHT in `OFFICER_DEFS`: Taverne,
 * Wunschliste und Kaper-Münzen-Laden würfeln nur aus der Tabelle oben.
 */
export const TROPHY_OFFICERS: readonly OfficerDef[] = [
  O('philippa', 'Philippa Bastionsfall', 'kanonier', 'legendaer', true, 1, 'f_pirate_braidwaves', '#A8442A', 'keiner', 'inferno', 'Mauern sind nur Holz, das länger braucht.'),
  O('ingmar', 'Ingmar Riffleser', 'navigator', 'legendaer', false, 2, 'm_corsair_waves', '#8C8A88', 'vollbart', 'sturm', 'Jede Festung hat eine Fahrrinne. Man muss sie nur überleben.'),
  O('balduin', 'Balduin Flaggenmast', 'zimmermann', 'legendaer', false, 5, 'm_pirate_halfup', '#3A2618', 'kinnbart', 'koenigslicht', 'Wo ich einen Mast setze, da bleibt er stehen.'),
  O('wulfgar', 'Wulfgar Torbrecher', 'enterer', 'legendaer', false, 3, 'm_pirate_braids', '#A8442A', 'vollbart', 'blut', 'Anklopfen ist für Leute ohne Axt.'),
  O('oda', 'Doktor Oda Lazarus', 'arzt', 'legendaer', true, 4, 'f_corsair_bun', '#F0E6C8', 'keiner', 'geister', 'Mir ist noch niemand liegen geblieben.'),
];
export const isTrophyOfficer = (id: string): boolean => TROPHY_OFFICERS.some((d) => d.id === id);

export const OFFICER_BY_ID: Readonly<Record<string, OfficerDef>> = Object.fromEntries([...OFFICER_DEFS, ...TROPHY_OFFICERS].map((d) => [d.id, d]));
export const officerDef = (id: string): OfficerDef | null => OFFICER_BY_ID[id] ?? null;
/** Starter-Offizier jedes Spielstands */
export const STARTER_OFFICER = 'tjark';
