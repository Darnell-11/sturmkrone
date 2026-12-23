import { ANKER_NPC } from './ankerIsland';
import { CAMPAIGN_QUESTS } from './campaigns';
import { SIDE_QUESTS } from './sideQuests';
import { STORY_QUESTS } from './storyActs';
// Aufträge: Typen, Einführung und Bewohner. Die drei Akte der Hauptgeschichte stehen in data/storyActs.ts, die Nebenaufträge in data/sideQuests.ts,
// die Feldzüge der Teams in data/campaigns.ts. Neue Aufträge = neuer Eintrag dort, keine Codeänderung nötig.
import type { Faction } from '../core/save/types';
import type { EnemyKind } from './combat';
import type { TutorialAct } from './prologue';

export type QuestStep =
  | { type: 'talk'; npc: string; text: string }
  | { type: 'goto'; island: string; text: string }
  | { type: 'clear'; island: string; text: string }
  | { type: 'kill'; kind?: EnemyKind; count: number; text: string }
  | { type: 'sink'; count: number; text: string }
  | { type: 'board'; count: number; text: string }
  | { type: 'slay'; target: string; text: string }
  | { type: 'treasure'; island: string; text: string }
  | { type: 'rescue'; count: number; text: string }
  /** 4.7A: Handlung der Einführung (Schlagkette, Sturm-Schritt, Ziel erfassen, Talentpunkt, Crew, Steuer, Faji-Kunst …) */
  | { type: 'act'; act: TutorialAct; text: string; count?: number }
  // ---- 4.7E: Rat der Gesandten und Hauptkampagnen der Teams (an die Welt-Simulation gekoppelt) ----
  /** vor dem Rat der Gesandten einem Team die Treue schwören (einmalig, data/allegiance.ts) */
  | { type: 'pledge'; text: string }
  /** Live-Kriegs-Quests des eigenen Teams mit eigenem Beitrag abschließen (optional nur einer Art, story/warQuests.ts) */
  | { type: 'war'; count: number; kind?: string; text: string }
  /** Kommandoschiffe (Flaggschiffe) feindlicher Verbände versenken */
  | { type: 'flagship'; count: number; text: string }
  /** mit dem Team Inseln erobern oder zurückerobern (Invasion, Gegenangriff) */
  | { type: 'liberate'; count: number; text: string }
  /** Stufe erreichen (Story-Schranke der Kampagne; zählt sofort, wenn sie schon erreicht ist) */
  | { type: 'level'; level: number; text: string }
  /** einen Kaiser im fünften Ring besiegen (`kaiser`: eine bestimmte Zitadelle) */
  | { type: 'kaiser'; kaiser?: string; text: string }
  /** so weit hinaus segeln (m vom Weltzentrum): die Unbekannten Äußeren Meere sichten */
  | { type: 'horizon'; dist: number; text: string }
  // ---- 6.0: Schritte der drei Akte, die einen Zustand abfragen (schon Erreichtes zählt sofort, story/questSystem.ts `pollValue`) ----
  /** Dienstakten in der Taverne aufgebrochen (alle Goldzüge des Spielstands) */
  | { type: 'seal'; count: number; text: string }
  /** Offiziere in der Mannschaft */
  | { type: 'officer'; count: number; text: string }
  /** Flottenschiffe neben dem Flaggschiff */
  | { type: 'ship'; count: number; text: string }
  /** Flottenschiffe, die als Begleiter fahren (oder auf Expedition sind) */
  | { type: 'escort'; count: number; text: string }
  /** Expeditionen, die laufen oder schon ein Logbuch haben */
  | { type: 'expedition'; count: number; text: string }
  /** Insel-Überfälle gewonnen (kleine Raids) */
  | { type: 'outpost'; count: number; text: string }
  /** legendäre oder mythische Meisterstücke angelegt (data/gear600) */
  | { type: 'wear'; count: number; text: string }
  /** große Festungen erobert (Raid in drei Schichten) */
  | { type: 'fortress'; count: number; text: string }
  /** über eine eroberte Festung entschieden (plündern oder Flagge hissen) */
  | { type: 'verdict'; text: string }
  // ---- 6.0: Ereignisse ----
  /** mit dem Schiff mitten im leuchtenden Wasser */
  | { type: 'glow'; text: string }
  /** Geisterschiffe versenken oder entern */
  | { type: 'ghost'; count: number; text: string };

export interface QuestDef {
  id: string;
  title: string;
  /** Wer den Auftrag vergibt (NPC-ID) */
  giver: string;
  main?: boolean;
  /** Nur für eine Fraktion */
  faction?: Faction;
  /** Erst nach diesem Auftrag verfügbar */
  after?: string;
  /** Startet von selbst, sobald „after“ erledigt ist (Hauptgeschichte) */
  auto?: boolean;
  /** Wird nie im Gespräch angeboten (Prolog startet mit dem neuen Spiel) */
  noOffer?: boolean;
  /** 4.7E: nur für dieses Team (Hauptkampagne, data/campaigns.ts) */
  team?: string;
  /** 4.7E: Kapitelnummer der Hauptkampagne (1 … 7) */
  campaign?: number;
  /** 6.0: Akt der Hauptgeschichte (data/storyActs.ts) */
  act?: 1 | 2 | 3;
  /** 6.0: Kapitel beginnt mitten in einem Gespräch oder schließt direkt an: nur ein Banner, keine Story-Tafel */
  quiet?: boolean;
  intro: Record<Faction, string> | string;
  outro: string;
  steps: QuestStep[];
  /** `letters`: Kaperbriefe für die Dienstakten der Taverne */
  reward: { gold: number; xp: number; fame: number; sp?: number; letters?: number };
}

/**
 * Entfallene Aufträge – laufende Einträge alter Spielstände gelten als erledigt: 4.9 die alte Schaluppen-Startquest „Kapitel 0: Leinen los“,
 * 4.9.8c-7 die persönlichen Aufträge der entfernten Crew (Auftraggeber waren die Crewmitglieder).
 */
export const RETIRED_CREW_QUESTS: readonly string[] = [
  'c_cat', 'c_cook', 'c_nav', 'c_gun', 'c_carp', 'c_look', 'c_arzt', 'c_musik', 'c_helm', 'c_kiko', 'c_schmied', 'c_ram', 'c_lehrer', 'c_esra', 'c_bruno', 'c_tomo',
];
export const RETIRED_QUESTS: readonly string[] = ['k0', ...RETIRED_CREW_QUESTS];

/**
 * 4.9: Entfallene Aufträge aus einem Spielstand räumen (laufend → erledigt), damit keine Auftragszeichen mehr bei ihren Gebern erscheinen.
 * Liefert true, wenn sich etwas geändert hat. Rein, auf jedem Stand mehrfach aufrufbar.
 */
export function retireQuests(p: { quests: { id: string }[]; done: string[]; flags: Record<string, unknown> }): boolean {
  let changed = false;
  for (const id of RETIRED_QUESTS) {
    const i = p.quests.findIndex((q) => q.id === id);
    if (i >= 0) { p.quests.splice(i, 1); changed = true; }
    if (i >= 0 && !p.done.includes(id)) p.done.push(id);
    if (p.flags.tracked === id) { delete p.flags.tracked; changed = true; }
  }
  return changed;
}

export const QUESTS: QuestDef[] = [
  // ---------- 4.7A: Einführung „Ankerglück“ (private Instanz, Stufe 1 → 3) – startet nach dem Gewitter-Prolog ----------
  {
    id: 't1', title: 'Einführung: Gestrandet', giver: 'hinnerk', main: true, noOffer: true,
    intro: 'Du wachst im nassen Sand auf. Grünmarkt, die Schwarze Krone, Schwarzbarts letzter Schrei – alles fort. Am Pier winkt ein alter Fischer.',
    outro: 'Bei allen Fischen, du lebst! Die See hat dich ausgespuckt wie Treibholz, in Leinen, ohne Waffe, ohne einen Kupferling. Von der Schwarzen Krone, sagst du? Dann hast du Glück, dass du atmest. Hör zu, Treibgut: Ohne Klinge kommst du hier nicht weit. Geh ins Dorf zu Bodo, dem Hammerschmied, und sag ihm, Hinnerk schickt dich.',
    steps: [{ type: 'talk', npc: 'hinnerk', text: 'Sprich mit dem Fischer Hinnerk am Pier' }],
    reward: { gold: 0, xp: 0, fame: 0 },
  },
  {
    id: 't2', title: 'Einführung: Die erste Ausrüstung', giver: 'bodo', main: true, auto: true, after: 't1',
    intro: 'Hinnerk schickt dich zum Hammerschmied ins Dorf.',
    outro: 'Klong! Von der Schwarzen Krone? Dann brauchst du Ausrüstung, und zwar keine von der Stange. Tritt zurück, gleich fliegen Funken! So. Frisch vom Amboss, noch warm, genau für deine Hand. Jetzt lern, damit umzugehen: Waffenmeister Konrad wartet bei den Übungspuppen.',
    steps: [{ type: 'talk', npc: 'bodo', text: 'Geh ins Dorf zum Hammerschmied Bodo' }],
    reward: { gold: 0, xp: 0, fame: 0 },
  },
  {
    id: 't3', title: 'Einführung: Grundlagen des Kampfes', giver: 'konrad', main: true, auto: true, after: 't2',
    intro: 'Bodo hat dir deine Klassen-Ausrüstung gegeben. Waffenmeister Konrad soll dir zeigen, wie man kämpft.',
    outro: 'Stillgestanden! Nicht schlecht für Hände, die gestern noch Deckplanken geschrubbt haben. Klinge hast du, Haltung kommt. Jetzt fehlt das Schiff: Hafenkapitänin Ilse hat da etwas, sagen wir, Erfahrenes.',
    steps: [
      { type: 'talk', npc: 'konrad', text: 'Melde dich bei Waffenmeister Konrad an den Übungspuppen' },
      // 4.9: Faji-Wirker üben statt der Nahkampf-Kombo eine Element-Salve aus der Ferne (core/tutorialFlow.ts `salvoDone`)
      { type: 'act', act: 'combo', text: 'Übungspuppe: Klassen-Kombo mit 5 Treffern – als Faji-Wirker eine Element-Salve aus der Ferne (Linksklick / J)' },
      { type: 'act', act: 'dash', text: 'Weiche mit dem Sturm-Schritt aus (X)' },
      { type: 'act', act: 'target', text: 'Erfasse ein Ziel mit Tab oder Mausklick' },
      { type: 'act', act: 'talent', text: 'Du bist Stufe 2: setze deinen ersten Punkt im Sternbild-Klassenbaum (Taste N)' },
    ],
    reward: { gold: 0, xp: 0, fame: 5 },
  },
  {
    id: 't4', title: 'Einführung: Die ranzige Schaluppe', giver: 'ilse', main: true, auto: true, after: 't3',
    intro: 'Der Waffenmeister schickt dich zur Hafenkapitänin: Ohne Schiff bleibt man in Ankerglück ein Landratte.',
    outro: 'Spähboot versenkt. Gut. Dann taugt die alte Schaluppe noch was, und du auch. Der Bürgermeister will dich sehen. Beeil dich: Seit heute früh stehen Kurogane-Segel vor der Bucht.',
    steps: [
      { type: 'talk', npc: 'ilse', text: 'Hol dir bei Hafenkapitänin Ilse dein erstes Schiff' },
      { type: 'act', act: 'helm', text: 'Geh an Bord deiner Schaluppe und übernimm das Steuer' },
      { type: 'sink', count: 1, text: 'Küstengefecht: versenke das Kurogane-Spähboot vor der Bucht' },
    ],
    reward: { gold: 0, xp: 0, fame: 10 },
  },
  {
    id: 't5', title: 'Einführung: Der Kurogane-Überfall', giver: 'gerstenkorn', main: true, auto: true, after: 't4',
    intro: 'Die Hafenkapitänin schickt dich zum Bürgermeister von Ankerglück, doch vor der Bucht tauchen schwarze Kurogane-Segel auf.',
    outro: 'Du hast Ankerglück gerettet, mit einer Kunst, die du heute Morgen noch nicht kanntest. Offiziell steht die Stadt in deiner Schuld, Kapitän. Nimm dieses Gold und ordentliche Seemannskleidung. Unter uns: Bleib in der Nähe. Es sind fünf Gesandte unterwegs, und keiner von ihnen kommt wegen der Fischsuppe.',
    steps: [
      { type: 'talk', npc: 'gerstenkorn', text: 'Melde dich bei Bürgermeister Gerstenkorn' },
      { type: 'act', act: 'faji', text: 'Berühre den Faji-Kristall: Stufe 3 – deine Geistes-Faji erwacht (Faji-Wirker wählen Element oder Priester)' },
      { type: 'act', act: 'art', text: 'Setze deine neue Kraft im Kampf ein: Geistes-Faji (Q)' },
      { type: 'act', act: 'raid', text: 'Wehre den Kurogane-Stoßtrupp im Hafen ab' },
      { type: 'talk', npc: 'gerstenkorn', text: 'Kehre zum Bürgermeister zurück' },
    ],
    reward: { gold: 150, xp: 0, fame: 25 },
  },
  {
    // 4.7E: der Rat der Gesandten – einmalige, dauerhafte Team-Wahl; danach beginnt die Hauptkampagne des Teams.
    // 4.9: folgt direkt auf die Einführung (die alte Schaluppen-Startquest „Kapitel 0: Leinen los“ bei Ilse ist entfallen)
    id: 'rat', title: 'Der Rat der Gesandten', giver: 'gerstenkorn', main: true, auto: true, after: 't5', noOffer: true,
    intro: 'Die Kunde von deinem Sieg über den Kurogane-Stoßtrupp ist bis in die Hauptstädte gedrungen. Im Ratssaal von Ankerglück warten die Gesandten der fünf Mächte. Jede will dich in ihren Reihen, und Treue schwört man nur einmal.',
    outro: 'Der Rat erhebt sich. Dein Schwur ist gesprochen, deine Flagge gesetzt. Als die Gesandten gegangen sind, hält Gerstenkorn dich am Ärmel fest.',
    steps: [
      { type: 'talk', npc: 'gerstenkorn', text: 'Sprich mit Bürgermeister Gerstenkorn, er führt dich in den Ratssaal' },
      { type: 'pledge', text: 'Tritt vor den Rat der Gesandten und schwöre einem der fünf Teams die Treue (einmalig)' },
    ],
    reward: { gold: 250, xp: 300, fame: 30, sp: 1 },
  },
];

// 6.0: die Hauptgeschichte in drei Akten, danach die Nebenaufträge
QUESTS.push(...STORY_QUESTS, ...SIDE_QUESTS);

// 4.7E: die sieben Kapitel jedes der fünf Feldzüge (nur für das eigene Team sichtbar und startbar)
QUESTS.push(...CAMPAIGN_QUESTS);

/** Dorfbewohner der handgebauten Länder (Schlüssel = Insel-ID): sprechen, Aufträge vergeben; Plätze wählt die Welt */
export const VILLAGE_NPCS: Record<string, TownNpcDef[]> = {
  gruenmark: [
    { id: 'wanda', name: 'Wanda Kornblum', role: 'buerger', title: 'Bäuerin in Weidenbrück', x: 0, z: 0, yaw: 0, greet: ['Guten Tag! Frisch gemähtes Heu und kalte Milch, nimm dir, was du brauchst.', 'Hier draußen ist es still. Das mag ich.'] },
    { id: 'toni', name: 'Toni Hirtenstab', role: 'buerger', title: 'Schäfer', x: 0, z: 0, yaw: 0, greet: ['Schsch! Du verschreckst die Schafe. Na gut, einen Gruß bekommst du trotzdem. Einen leisen.', 'Hast du das gehört? Nein? Dann war es nur der Wind. Oder?'] },
  ],
  palmenkueste: [
    { id: 'kiri', name: 'Kiri Muschelsang', role: 'fischer', title: 'Strandsammlerin', x: 0, z: 0, yaw: 0, greet: ['Salzwind und Sonne! Was braucht man mehr? Na gut: Muscheln.', 'Hör mal, die Brandung klingt heute anders. Sie kichert.'] },
  ],
  sturmklippe: [
    { id: 'sven', name: 'Sven Windfang', role: 'fischer', title: 'Einsiedler der Klippe', x: 0, z: 0, yaw: 0, greet: ['Wer kommt da? Ach. Ein Mensch. Selten geworden.', 'Wenn die Möwen schreien, kommt Sturm. Wenn sie schweigen, ist er da.'] },
  ],
  faehrholm: [
    { id: 'fenna', name: 'Fenna Ruderblatt', role: 'fischer', title: 'Fährfrau', x: 0, z: 0, yaw: 0, greet: ['Willkommen auf Fährholm! Wohin soll es gehen? Und kannst du rudern oder nur gut aussehen?', 'Das Wasser ist heute freundlich. Heute.'] },
  ],
};

export const VILLAGE_NPC_BY_ID: Record<string, TownNpcDef> = Object.fromEntries(Object.values(VILLAGE_NPCS).flat().map((n) => [n.id, n]));
export const QUEST_BY_ID: Record<string, QuestDef> = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

// ---------- Bewohner von Ankerglück ----------

export type ShopKind = 'smith' | 'market' | 'shrine' | 'shipyard' | 'tavern' | 'harbor';

export interface TownNpcDef {
  id: string;
  name: string;
  role: 'haendler' | 'schmied' | 'wirt' | 'fischer' | 'koch' | 'buerger';
  title: string;
  shop?: ShopKind;
  /** Position auf der Stadtinsel relativ zum Mittelpunkt */
  x: number;
  z: number;
  yaw: number;
  greet: string[];
}

export const TOWN_NPCS: TownNpcDef[] = [
  { id: 'ilse', name: 'Ilse Tauwerk', role: 'haendler', title: 'Hafenkapitänin', shop: 'harbor', x: ANKER_NPC.ilse[0], z: ANKER_NPC.ilse[1], yaw: ANKER_NPC.ilse[2], greet: ['Ankerglück. Anlegen links, ablegen rechts. Was brauchst du?', 'Wind aus Nordost. Gutes Segelwetter. Also warum stehst du hier?'] },
  { id: 'wirt', name: 'Baldo Kessel', role: 'wirt', title: 'Wirt der Taverne „Zum Schwarzen Anker“', shop: 'tavern', x: ANKER_NPC.wirt[0], z: ANKER_NPC.wirt[1], yaw: ANKER_NPC.wirt[2], greet: ['Setz dich! Ein Krug Ingwerbier und ein Bett für die Nacht, macht zusammen einen guten Morgen.', 'Die besten Geschichten hört man hier drinnen. Die schlimmsten auch, die kosten einen halben Krug weniger.'] },
  { id: 'grete', name: 'Grete Amboss', role: 'schmied', title: 'Waffenschmiedin', shop: 'smith', x: ANKER_NPC.grete[0], z: ANKER_NPC.grete[1], yaw: ANKER_NPC.grete[2], greet: ['Zehn Minuten und Kohle. Dann schneidet das Ding Wolken.', 'Stumpfe Klingen sind gefährlicher als scharfe. Für dich.'] },
  { id: 'mara', name: 'Mara Pfeffer', role: 'haendler', title: 'Händlerin am Markt', shop: 'market', x: ANKER_NPC.mara[0], z: ANKER_NPC.mara[1], yaw: ANKER_NPC.mara[2], greet: ['Frischer Proviant! Getrockneter Fisch, Zwieback, Bernsteinhonig! Anfassen kostet nichts, abbeißen schon!', 'Wer satt ist, kämpft besser. Wer meinen Pfeffer isst, kämpft schneller.'] },
  { id: 'ilyas', name: 'Meister Ilyas', role: 'buerger', title: 'Hüter des Faji-Schreins', shop: 'shrine', x: ANKER_NPC.ilyas[0], z: ANKER_NPC.ilyas[1], yaw: ANKER_NPC.ilyas[2], greet: ['Faji folgt nicht dem Muskel, sondern dem Willen.', 'Der Schrein spürt, was in dir schläft. Er weckt es nicht. Das musst du tun.'] },
  { id: 'jasper', name: 'Jasper Zahnrad', role: 'schmied', title: 'Schiffbaumeister der Werft', shop: 'shipyard', x: ANKER_NPC.jasper[0], z: ANKER_NPC.jasper[1], yaw: ANKER_NPC.jasper[2], greet: ['Jedes Loch stopfe ich! Auch die im Plan.', 'Ein gutes Schiff ist wie ein guter Freund: Es lässt dich nicht absaufen.'] },
  // 4.7A: Bewohner der Einführung (bleiben danach in Ankerglück)
  { id: 'hinnerk', name: 'Hinnerk Treibholz', role: 'fischer', title: 'Fischer am Pier', x: ANKER_NPC.hinnerk[0], z: ANKER_NPC.hinnerk[1], yaw: ANKER_NPC.hinnerk[2], greet: ['Die See nimmt, die See gibt. Heute hat sie dich gegeben.', 'Treibholz und Netze. Mehr braucht ein alter Mann nicht.'] },
  { id: 'bodo', name: 'Bodo Hammerschlag', role: 'schmied', title: 'Hammerschmied', x: ANKER_NPC.bodo[0], z: ANKER_NPC.bodo[1], yaw: ANKER_NPC.bodo[2], greet: ['Klong! Klong! Was? Ach, du bist es. Gute Klinge, die du da trägst.', 'Feuer, Hammer, Geduld. Klong! Mehr Geheimnisse hat das Schmieden nicht.'] },
  { id: 'konrad', name: 'Konrad Klingenstein', role: 'buerger', title: 'Waffenmeister', x: ANKER_NPC.konrad[0], z: ANKER_NPC.konrad[1], yaw: ANKER_NPC.konrad[2], greet: ['Schultern locker, Füße fest! Und nie den Gegner aus den Augen lassen!', 'Die Puppen schlagen nicht zurück. Die Kurogane schon.'] },
  { id: 'gerstenkorn', name: 'Theodor Gerstenkorn', role: 'buerger', title: 'Bürgermeister von Ankerglück', x: ANKER_NPC.gerstenkorn[0], z: ANKER_NPC.gerstenkorn[1], yaw: ANKER_NPC.gerstenkorn[2], greet: ['Ankerglück grüßt dich, Kapitän! Offiziell fast Kapitän. Unter uns: ganz.', 'Eine friedliche Stadt braucht wache Augen. Und gelegentlich eine scharfe Klinge.'] },
  { id: 'ole', name: 'Ole Kiemer', role: 'fischer', title: 'Fischer', x: ANKER_NPC.ole[0], z: ANKER_NPC.ole[1], yaw: ANKER_NPC.ole[2], greet: ['Die Möwen fliegen tief. Das heißt Fisch. Oder Regen.', 'Früher war die See ruhiger. Glaube ich.'] },
];
