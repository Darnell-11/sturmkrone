// Update 6.0 · Die Hauptgeschichte in drei Akten: „Aufbruch in Ankerglück“, „Das Leuchten der Tiefe“, „Herr der Gezeiten“. Reine Daten.
//
// Roter Faden: Schwarzbart ließ dem Bürgermeister die Karte der zersplitterten Sturmkrone. Fünf Splitter aus Sturmglas liegen auf fünf Meeren, der
// goldene Reif wandert von Festung zu Festung, das Herz ruht im Schlund am Weltrand. Jedes System des Spiels bekommt seinen Platz in dieser Suche:
// Kaperfahrt und Entern, Dienstakten und Offiziere, die eigene Armada, Leuchtnächte und Geisterschiffe, Insel-Überfälle, Meisterstücke,
// Expeditionen, die Belagerung einer Festung und die Wahl zwischen Beute und Flagge.
//
// Die Kapitel k1 … k7 behalten Kennung und Reihenfolge ihrer Schritte (laufende Spielstände zählen mit Schrittnummern): neue Schritte nur ANHÄNGEN.
// Einordnung alter Stände: `placeStory` in story/storyState.ts. Gespräche der Kapitel: data/storyScenes.ts (Schlüssel `<Auftrag>:<Schritt>`).
import type { QuestDef } from './quests';

export type ActNo = 1 | 2 | 3;
export const ACTS: Readonly<Record<ActNo, { roman: string; title: string; line: string }>> = {
  1: { roman: 'I', title: 'Aufbruch in Ankerglück', line: 'Eine Karte, fünf Splitter und ein Schiff, das kaum schwimmt.' },
  2: { roman: 'II', title: 'Das Leuchten der Tiefe', line: 'Etwas fährt durch das blaue Licht, und es kennt deinen Namen.' },
  3: { roman: 'III', title: 'Herr der Gezeiten', line: 'Fünf Flotten suchen dasselbe wie du. Zeit, ihnen zuvorzukommen.' },
};

/** Reihenfolge aller Kapitel der drei Akte (jedes startet von selbst, sobald das vorige erledigt ist) */
export const STORY_CHAIN: readonly string[] = [
  'a1_karte', 'k1', 'a1_prise', 'a1_akten', 'a1_schaluppe', 'k2',
  'a2_leuchten', 'k3', 'a2_ueberfall', 'a2_erbe', 'k4',
  'a3_flotte', 'k5', 'k6', 'a3_festung', 'k7', 'a3_epilog',
];

/** Überfälle, die die Geschichte zuerst vorschlägt (danach jedes andere bereite Ziel) */
export const STORY_OUTPOSTS: readonly string[] = ['seufzerinsel', 'muschelruh', 'moewennest', 'eulenstein', 'palmenkueste', 'sturmklippe'];

/** Merker `schiff` → Name der geschenkten Schaluppe */
export const GIFT_SLOOP: Readonly<Record<string, string>> = { gruenmarkt: 'Grünmarkt', gruss: 'Schwarzbarts Gruß', moewentrotz: 'Möwentrotz' };
/** Merker `erbstueck` → Stück aus Gretes Schmiede (data/gear600) */
export const HEIRLOOM: Readonly<Record<string, string>> = { hut: 's6krone_head', schultern: 's6krone_shoulder', maske: 's6geist_head' };
/** Merker `krone` → Titel hinter dem Namen des Kapitäns */
export const CROWN_TITLE: Readonly<Record<string, string>> = { tragen: 'Träger der Sturmkrone', versenken: 'Hüter der Gezeiten', teilen: 'Stimme der fünf Meere' };

export const STORY_QUESTS: QuestDef[] = [
  // ------------------------------------------------------------------ Akt I · Aufbruch in Ankerglück
  {
    id: 'a1_karte', act: 1, title: 'Die zersplitterte Krone', giver: 'gerstenkorn', main: true, auto: true, after: 'rat', noOffer: true,
    intro: 'Die Gesandten sind gegangen, im Ratssaal brennen noch die Kerzen. Bürgermeister Gerstenkorn schließt die Tür und zieht ein Pergament aus dem Ärmel, das er dem Rat verschwiegen hat.',
    outro: 'Fünf Kreuze auf altem Pergament. Das erste liegt auf Sturmzahn.',
    steps: [
      { type: 'talk', npc: 'gerstenkorn', text: 'Sprich mit Bürgermeister Gerstenkorn unter vier Augen' },
      { type: 'talk', npc: 'ilse', text: 'Zeig Hafenkapitänin Ilse die Karte' },
    ],
    reward: { gold: 100, xp: 120, fame: 20 },
  },
  {
    id: 'k1', act: 1, title: 'Salz im Blut', giver: 'ilse', main: true, auto: true, after: 'a1_karte', noOffer: true, quiet: true,
    intro: 'Vor Grimmbart kommt das Handwerk. Ilse schickt dich zum Leuchtfeuer, dann gegen das Lager auf Krähenfels.',
    outro: 'Auf Krähenfels lag Post: Grimmbart zahlt für jedes Stück Sturmglas.',
    steps: [
      { type: 'goto', island: 'leuchtfeuer', text: 'Segle zum Leuchtfeuer' },
      { type: 'clear', island: 'kraehenfels', text: 'Räume das Lager auf Krähenfels' },
      { type: 'sink', count: 2, text: 'Versenke 2 feindliche Schiffe' },
      { type: 'talk', npc: 'ilse', text: 'Berichte Hafenkapitänin Ilse' },
    ],
    reward: { gold: 400, xp: 250, fame: 60, sp: 1 },
  },
  {
    id: 'a1_prise', act: 1, title: 'Die erste Prise', giver: 'ilse', main: true, auto: true, after: 'k1', noOffer: true, quiet: true,
    intro: 'Ein Wrack redet nicht. Nimm dir ein Schiff, solange es noch schwimmt, und bring Baldo die Papiere aus der Kajüte.',
    outro: 'Zwischen den Frachtlisten lagen gesiegelte Kaperbriefe.',
    steps: [
      { type: 'board', count: 1, text: 'Kaperfahrt: Schieß ein Schiff kampfunfähig und entere es' },
      { type: 'talk', npc: 'wirt', text: 'Bring die Schiffspapiere zu Baldo in die Taverne' },
    ],
    reward: { gold: 500, xp: 300, fame: 60, letters: 1 },
  },
  {
    id: 'a1_akten', act: 1, title: 'Akten im Schwarzen Anker', giver: 'wirt', main: true, auto: true, after: 'a1_prise', noOffer: true, quiet: true,
    intro: 'Auf Baldos Tisch liegen versiegelte Dienstakten. Hinter jedem Siegel steht jemand, der ein Schiff sucht.',
    outro: 'Zwei Offiziere auf einer Schaluppe. Es wird eng, und es fühlt sich zum ersten Mal nach einer Mannschaft an.',
    steps: [
      { type: 'seal', count: 1, text: 'Brich an Baldos Tisch das Siegel einer Dienstakte' },
      { type: 'talk', npc: 'offizier', text: 'Sprich an Deck mit deinem Offizier' },
    ],
    reward: { gold: 300, xp: 200, fame: 40, letters: 2 },
  },
  {
    id: 'a1_schaluppe', act: 1, title: 'Zwei Masten am Horizont', giver: 'hafenmeister', main: true, auto: true, after: 'a1_akten', noOffer: true, quiet: true,
    intro: 'Im Holzstand am Hauptsteg führt Hafenmeister Lotblei Buch über alles, was schwimmt. In Dock drei liegt ein Schiff, das niemand haben will.',
    outro: 'Am Morgen liegt neben deinem Schiff ein zweites, und es hört auf dein Horn.',
    steps: [
      { type: 'talk', npc: 'hafenmeister', text: 'Sprich mit Hafenmeister Lotblei am Hauptsteg' },
      { type: 'escort', count: 1, text: 'Kartentisch: Gib dem Schiff einen Kapitän und nimm es als Begleiter mit' },
    ],
    reward: { gold: 500, xp: 350, fame: 60 },
  },
  {
    id: 'k2', act: 1, title: 'Die Legende von Sturmzahn', giver: 'ilse', main: true, auto: true, after: 'a1_schaluppe', noOffer: true,
    intro: 'Zwei Schiffe, eine Mannschaft, ein Kreuz auf der Karte. Auf Sturmzahn wartet Grimmbart, und er trägt den ersten Splitter der Krone um den Hals.',
    outro: 'Der erste Splitter ist warm wie ein Herzschlag.',
    steps: [
      { type: 'clear', island: 'sturmzahn', text: 'Besiege die Legende auf Sturmzahn' },
      { type: 'talk', npc: 'gerstenkorn', text: 'Bring Bürgermeister Gerstenkorn den ersten Splitter' },
    ],
    reward: { gold: 1200, xp: 800, fame: 250, sp: 2, letters: 2 },
  },

  // ------------------------------------------------------------------ Akt II · Das Leuchten der Tiefe
  {
    id: 'a2_leuchten', act: 2, title: 'Das Leuchten der Tiefe', giver: 'wirt', main: true, auto: true, after: 'k2', noOffer: true,
    intro: 'Im Schwarzen Anker wird seit Tagen nur noch geflüstert. Das Meer leuchte nachts, sagen sie, und mitten im Licht fahre ein Schiff ohne Steuermann.',
    outro: 'Das Geisterschiff sinkt ohne einen Laut. Zurück bleibt eine Laterne auf dem Wasser, und sie treibt gegen den Wind nach Norden, tiefer in den Nebel.',
    steps: [
      { type: 'talk', npc: 'wirt', text: 'Hör dir in der Taverne die Gerüchte an' },
      { type: 'glow', text: 'Segle nachts hinaus und finde das leuchtende Wasser' },
      { type: 'talk', npc: 'offizier', text: 'Sprich an Deck mit deinem Offizier' },
      { type: 'ghost', count: 1, text: 'Stelle das Geisterschiff im Nebelarchipel' },
    ],
    reward: { gold: 1500, xp: 900, fame: 150, sp: 1, letters: 2 },
  },
  {
    id: 'k3', act: 2, title: 'Stimmen im Nebel', giver: 'wirt', main: true, auto: true, after: 'a2_leuchten', noOffer: true,
    intro: 'Die Laterne treibt nach Nebelhafen, als wollte sie heim. Dort, so erzählen die Fischer, ruft nachts ein Kapitän nach seinem verlorenen Schatz. Vielleicht weiß er, was aus dem zweiten Splitter wurde.',
    outro: 'Moderherz zerfällt zu Nebel. „Fünf Splitter“, flüstert er, „und ich habe nur einen gehütet.“ In seinem Wrack liegt der zweite, dazu ein Logbuch voller Namen, und nicht alle davon sind tot.',
    steps: [
      { type: 'goto', island: 'nebelhafen', text: 'Segle ins Nebelarchipel nach Nebelhafen' },
      { type: 'clear', island: 'versunkenertempel', text: 'Erkunde die Ruinen des Versunkenen Tempels und besiege ihre Hüter' },
      { type: 'clear', island: 'geisterriff', text: 'Stelle Kapitän Moderherz am Geisterriff' },
    ],
    reward: { gold: 1800, xp: 1400, fame: 400, sp: 2 },
  },
  {
    id: 'a2_ueberfall', act: 2, title: 'Feuer am Strand', giver: 'grete', main: true, auto: true, after: 'k3', noOffer: true,
    intro: 'Moderherz führte Buch über die Lebenden: Schmuggler und Wachposten, die ihm Sturmglas und alten Stahl abkauften. Ihre Lager liegen an Stränden, die auf keiner ehrlichen Karte stehen. Zeit für einen Besuch.',
    outro: 'Unter der Beute lag Stahl, der seit dreihundert Jahren nicht rostet.',
    steps: [
      { type: 'outpost', count: 2, text: 'Gewinne 2 Insel-Überfälle auf Schmuggler, Wachposten oder Handelslager' },
      { type: 'talk', npc: 'grete', text: 'Bring die Beute zu Grete in die Schmiede' },
    ],
    reward: { gold: 2200, xp: 1300, fame: 250, sp: 1, letters: 3 },
  },
  {
    id: 'a2_erbe', act: 2, title: 'Das Erbe der Meister', giver: 'grete', main: true, auto: true, after: 'a2_ueberfall', noOffer: true, quiet: true,
    intro: 'Auf dem alten Stahl schlafen Zeichen. Meister Ilyas kann sie wecken, Grete kann daraus etwas machen.',
    outro: 'Wer dieses Stück trägt, trägt die Namen aller, die es vor ihm trugen.',
    steps: [
      { type: 'talk', npc: 'ilyas', text: 'Frag Meister Ilyas am Schrein nach den Zeichen' },
      { type: 'talk', npc: 'grete', text: 'Lass Grete das Erbstück vollenden' },
      { type: 'wear', count: 1, text: 'Lege dein legendäres Erbstück an (Ausrüstung)' },
    ],
    reward: { gold: 1800, xp: 1000, fame: 200, sp: 1 },
  },
  {
    id: 'k4', act: 2, title: 'Die Festung Nordwacht', giver: 'ilse', main: true, auto: true, after: 'a2_erbe', noOffer: true,
    intro: {
      pirat: 'Dein Erbstück spricht sich herum. In der Festung Nordwacht sammelt Kommandant Eisenfaust Schiffe, um dir zuvorzukommen, und er hütet den dritten Splitter. Versenk ihm die Flotte, dann klopf an sein Tor.',
      marine: 'Kommandant Eisenfaust hat sich mit der Festung Nordwacht von der Admiralität losgesagt. Er hütet den dritten Splitter und will die übrigen für sich. Holen Sie ihn, bevor er die Meere in Brand steckt.',
    },
    outro: 'Eisenfaust liegt auf den Zinnen und lacht. „Du glaubst, die Krone macht dich frei? Sie macht dich zum Ziel.“',
    steps: [
      { type: 'goto', island: 'kiefernhafen', text: 'Segle nach Kiefernhafen in der Nordwacht' },
      { type: 'sink', count: 4, text: 'Versenke 4 Schiffe der Nordflotte' },
      { type: 'clear', island: 'festungnordwacht', text: 'Erstürme die Festung Nordwacht' },
      { type: 'talk', npc: 'gerstenkorn', text: 'Leg Bürgermeister Gerstenkorn die drei Splitter vor' },
    ],
    reward: { gold: 2600, xp: 2200, fame: 600, sp: 2 },
  },

  // ------------------------------------------------------------------ Akt III · Herr der Gezeiten
  {
    id: 'a3_flotte', act: 3, title: 'Herr der Gezeiten', giver: 'hafenmeister', main: true, auto: true, after: 'k4', noOffer: true,
    intro: 'Zwei Splitter fehlen noch, einer liegt im Feuer, einer im Sturm. Fünf Admirale haben dasselbe ausgerechnet. Mit zwei Schiffen kommst du dort nicht an.',
    outro: 'Zum ersten Mal reicht deine Flotte von einer Seite des Fensters bis zur anderen.',
    steps: [
      { type: 'talk', npc: 'hafenmeister', text: 'Sprich mit Hafenmeister Lotblei über deine Flotte' },
      { type: 'officer', count: 3, text: 'Führe mindestens 3 Offiziere in der Mannschaft' },
      { type: 'ship', count: 2, text: 'Besitze 2 Flottenschiffe neben deinem Flaggschiff' },
      { type: 'expedition', count: 1, text: 'Schick vom Kartentisch aus ein Schiff auf Expedition' },
      { type: 'talk', npc: 'hafenmeister', text: 'Melde Hafenmeister Lotblei deine Flotte' },
    ],
    reward: { gold: 3000, xp: 2000, fame: 400, sp: 2, letters: 5 },
  },
  {
    id: 'k5', act: 3, title: 'Das Herz des Feuers', giver: 'ilse', main: true, auto: true, after: 'a3_flotte', noOffer: true,
    intro: 'In der Schmiedestadt Glutheim erzählt man von Ignara, die auf dem Gipfel des Glutbergs den vierten Splitter bewacht. Wer ihn will, muss durch ihr Feuer gehen, und vielleicht erwacht dabei etwas in dir.',
    outro: 'Als Ignara fällt, schießt eine Säule aus Licht in den Himmel. Der vierte Splitter brennt sich warm in deine Hand, und tief in dir regt sich ein Faji, das du nicht kanntest.',
    steps: [
      { type: 'goto', island: 'glutheim', text: 'Segle nach Glutheim im Glutring' },
      { type: 'clear', island: 'ascheinsel', text: 'Räume das Lager auf der Ascheinsel' },
      { type: 'clear', island: 'glutberg', text: 'Besiege Ignara auf dem Glutberg' },
    ],
    reward: { gold: 3400, xp: 3000, fame: 800, sp: 3 },
  },
  {
    id: 'k6', act: 3, title: 'Im Auge des Sturms', giver: 'ilse', main: true, auto: true, after: 'k5', noOffer: true,
    intro: 'Der letzte Splitter liegt im Sturmgürtel bei Voltar, dem Blitzrufer. Er hält den Sturm am Leben, der seit hundert Jahren den Weg zum Weltrand versperrt. Rüste dein Schiff gut aus.',
    outro: 'Der Sturm verstummt zum ersten Mal seit hundert Jahren. Fünf Splitter summen in einem Ton, und doch fügen sie sich nicht zusammen.',
    steps: [
      { type: 'goto', island: 'donnerbucht', text: 'Kämpf dich durch den Sturm nach Donnerbucht' },
      { type: 'clear', island: 'seemannsgrab', text: 'Durchquere das Seemannsgrab' },
      { type: 'clear', island: 'blitzspitze', text: 'Bezwinge Voltar auf der Blitzspitze' },
      { type: 'talk', npc: 'ilse', text: 'Zeig Hafenkapitänin Ilse die fünf Splitter' },
    ],
    reward: { gold: 4200, xp: 4000, fame: 1100, sp: 3 },
  },
  {
    id: 'a3_festung', act: 3, title: 'Der Reif der Krone', giver: 'gerstenkorn', main: true, auto: true, after: 'k6', noOffer: true, quiet: true,
    intro: 'Eine Krone ohne Reif ist nur eine Handvoll Scherben. Gerstenkorn weiß mehr darüber, als er zugegeben hat.',
    outro: 'Der Reif schließt sich um die Splitter und zeigt nach Osten, zum Schlund.',
    steps: [
      { type: 'talk', npc: 'gerstenkorn', text: 'Stell Bürgermeister Gerstenkorn zur Rede' },
      { type: 'fortress', count: 1, text: 'Erobere eine große Festung: Batterien, Strand, Kommandant' },
      { type: 'verdict', text: 'Entscheide über die Festung: plündern oder deine Flagge hissen' },
      { type: 'talk', npc: 'gerstenkorn', text: 'Bring Bürgermeister Gerstenkorn den Kronreif' },
    ],
    reward: { gold: 6000, xp: 6000, fame: 1200, sp: 3, letters: 5 },
  },
  {
    id: 'k7', act: 3, title: 'Die Sturmkrone', giver: 'gerstenkorn', main: true, auto: true, after: 'a3_festung', noOffer: true,
    intro: 'Der Reif weist zum Schlundriff am Weltrand. Dort, wo das Meer in die Tiefe stürzt, ruht das Herz der Krone, bewacht vom Tiefenschlund, einem Ungeheuer, älter als jedes Schiff.',
    outro: 'Die Splitter fügen sich in den Reif, das Herz beginnt zu schlagen. Die Sturmkrone liegt in deinen Händen. Sie ist leichter, als du dachtest, und schwerer.',
    steps: [
      { type: 'goto', island: 'letzterhafen', text: 'Segle zum Letzten Hafen am Weltrand' },
      { type: 'clear', island: 'tiefentor', text: 'Öffne das Tiefentor' },
      { type: 'slay', target: 'tiefenschlund', text: 'Besiege den Tiefenschlund auf See' },
      { type: 'clear', island: 'schlundkrone', text: 'Bezwinge den Hüter der Tiefe' },
    ],
    reward: { gold: 8000, xp: 8000, fame: 2500, sp: 5 },
  },
  {
    id: 'a3_epilog', act: 3, title: 'Was die Krone wiegt', giver: 'gerstenkorn', main: true, auto: true, after: 'k7', noOffer: true, quiet: true,
    intro: 'In Ankerglück brennt jedes Fenster. Der Bürgermeister wartet auf dich, und auf eine Antwort.',
    outro: 'Die See ist weit, und niemand hat sie zu Ende gezeichnet.',
    steps: [{ type: 'talk', npc: 'gerstenkorn', text: 'Kehre heim und sprich mit Bürgermeister Gerstenkorn' }],
    reward: { gold: 2000, xp: 1500, fame: 300, sp: 1 },
  },
];

/** Bilder der Story-Tafeln (public/ui/scenes/story_<id>.webp): eigene Aufnahmen aus der laufenden Welt */
export const STORY_ART_IDS = ['ankerglueck', 'bucht', 'leuchtsee', 'gefecht', 'bastion', 'deck', 'armada', 'ruinen', 'feuer', 'schlund'] as const;
export type StoryArtId = (typeof STORY_ART_IDS)[number];
/** Bild zu jedem Kapitel (stille Kapitel zeigen keine Tafel, tragen aber eines für den Rückblick) */
export const CHAPTER_ART: Readonly<Record<string, StoryArtId>> = {
  a1_karte: 'ankerglueck', k1: 'bucht', a1_prise: 'gefecht', a1_akten: 'ankerglueck', a1_schaluppe: 'bucht', k2: 'bucht',
  a2_leuchten: 'leuchtsee', k3: 'ruinen', a2_ueberfall: 'deck', a2_erbe: 'deck', k4: 'bastion',
  a3_flotte: 'armada', k5: 'feuer', k6: 'gefecht', a3_festung: 'bastion', k7: 'schlund', a3_epilog: 'ankerglueck',
};
/** Bild des Abspanns je Entscheidung */
export const ENDING_ART: Readonly<Record<string, StoryArtId>> = { tragen: 'armada', versenken: 'leuchtsee', teilen: 'ankerglueck' };

/** Rückblick für eingeordnete Spielstände: was die Suche bis zu diesem Akt ergeben hat */
export const RECAP: Readonly<Record<ActNo, string>> = {
  1: 'Schwarzbart hinterließ eine Karte mit fünf Kreuzen. An jedem liegt ein Splitter der Sturmkrone, und Gerstenkorn hat sie dir in die Hand gedrückt.',
  2: 'Grimmbart ist gefallen, der erste Splitter liegt warm in deiner Kajüte. Vier fehlen noch, und nachts leuchtet das Meer, als wüsste es davon.',
  3: 'Drei Splitter haben ihren Weg zu dir gefunden, aus Sturmzahn, aus dem Nebel und von den Zinnen der Nordwacht. Was noch fehlt, liegt in Feuer und Sturm.',
};
/** Rückblick nach dem Showdown */
export const RECAP_END = 'Der Tiefenschlund ist besiegt, die Sturmkrone liegt in deinen Händen. In Ankerglück brennen alle Fenster, und der Bürgermeister wartet auf eine Antwort.';

/** Abspann nach der Entscheidung über die Krone (Merker `krone`) */
export const ENDINGS: Readonly<Record<string, { title: string; text: string }>> = {
  tragen: {
    title: 'Träger der Sturmkrone',
    text: 'Von Ankerglück bis zum Weltrand kennt man jetzt einen Namen mehr: {name}. Wo dein Segel auftaucht, senken Kapitäne die Flagge, und mancher schwört im Stillen, dir die Krone eines Tages abzunehmen.\nSollen sie kommen. Die See ist weit, und niemand hat sie zu Ende gezeichnet.',
  },
  versenken: {
    title: 'Hüter der Gezeiten',
    text: 'Es gab kein Fest und keine Salve, nur einen Ring auf dem Wasser, der immer weiter wurde. Seit jener Nacht leuchtet das Meer vor Ankerglück, und die Fischer nicken, wenn {name} vorüberfährt.\nWer nach der Krone fragt, bekommt eine Antwort: Sie ist dort, wo sie hingehört.',
  },
  teilen: {
    title: 'Stimme der fünf Meere',
    text: 'Fünf Splitter reisten auf fünf Schiffen in fünf Himmelsrichtungen, und jeder Admiral nahm seinen mit unruhiger Hand. Keiner von ihnen kann die Krone allein tragen, und keiner vergisst, wer das so wollte: {name}.\nDie Kriege enden nicht über Nacht. Aber zum ersten Mal reden die Mächte miteinander.',
  },
};

const ACT_OF: Readonly<Record<string, ActNo>> = Object.fromEntries(STORY_QUESTS.map((q) => [q.id, q.act!]));
export const actOf = (id: string): ActNo | null => ACT_OF[id] ?? null;
/** Nummer des Kapitels innerhalb seines Akts (1 …) */
export function chapterNo(id: string): number {
  const a = ACT_OF[id];
  return a ? STORY_CHAIN.filter((x) => ACT_OF[x] === a).indexOf(id) + 1 : 0;
}
/** „Akt II · Kapitel 3“ (leer für alles außerhalb der drei Akte) */
export function chapterLabel(id: string): string {
  const a = ACT_OF[id];
  return a ? `Akt ${ACTS[a].roman} · Kapitel ${chapterNo(id)}` : '';
}
/** Beginnt mit diesem Kapitel ein neuer Akt? */
export const opensAct = (id: string): ActNo | null => (chapterNo(id) === 1 ? ACT_OF[id] : null);
