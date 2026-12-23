// Update 6.0 · Nebenaufträge: sechzehn kleine Geschichten der Leute von Ankerglück und der Küstendörfer. Die acht alten behalten ihre Kennungen
// (laufende Spielstände), die neuen greifen Figuren der Hauptgeschichte wieder auf. Reine Daten; Gespräche mit Wahl: data/storyScenes.ts.
import type { QuestDef } from './quests';

export const SIDE_QUESTS: QuestDef[] = [
  // ---------- Ankerglück ----------
  {
    id: 'netze', title: 'Verlorene Netze', giver: 'ole',
    intro: 'Der Sturm hat meine Netze geholt, alle drei. Nach Möwennest, sagt Hinnerk, und Hinnerk irrt sich nur beim Wetter und beim Fisch. Bringst du sie mir zurück?',
    outro: 'Meine Netze! Zwei Löcher mehr als vorher, aber es sind meine. Heute Abend gibt es Suppe, und du kriegst die Schale mit dem Fisch drin.',
    steps: [{ type: 'treasure', island: 'moewennest', text: 'Finde die Netze auf Möwennest' }, { type: 'talk', npc: 'ole', text: 'Bring die Netze zu Fischer Ole' }],
    reward: { gold: 120, xp: 80, fame: 10 },
  },
  {
    id: 'muschelgold', title: 'Das Gold von Muschelruh', giver: 'wirt',
    intro: 'Psst. Ein Gast schuldet mir vierzig Krüge und hat mit einer Schatzkarte bezahlt. Ein Kreuz auf Muschelruh. Ich bin zu alt zum Graben, du bist jung genug für Rückenschmerzen: halbe-halbe?',
    outro: 'Vierzig Krüge, bezahlt nach neun Jahren. Ich sollte öfter Karten annehmen.',
    steps: [{ type: 'treasure', island: 'muschelruh', text: 'Grabe den Schatz auf Muschelruh aus' }, { type: 'talk', npc: 'wirt', text: 'Rechne mit Baldo in der Taverne ab' }],
    reward: { gold: 350, xp: 120, fame: 15 },
  },
  {
    id: 'rabenriff', title: 'Das Lager am Rabenriff', giver: 'grete',
    intro: 'Rabenriff. Dort liegt mein Erz, und auf meinem Erz sitzen Leute. Nimm die Leute weg.',
    outro: 'Drei Säcke, alle voll. Gut. Wenn deine Klinge stumpf wird, komm zuerst zu mir und dann erst in Schwierigkeiten.',
    steps: [{ type: 'clear', island: 'rabenriff', text: 'Räume das Lager am Rabenriff' }, { type: 'talk', npc: 'grete', text: 'Kehre zu Grete in die Schmiede zurück' }],
    reward: { gold: 300, xp: 200, fame: 30 },
  },
  {
    id: 'bucht', title: 'Der Hauptmann der Bucht', giver: 'grete', after: 'rabenriff',
    intro: 'Die vom Rabenriff hatten einen Hauptmann. Er sitzt in der Bernsteinbucht und verlangt Zoll für Wasser. Ich habe ihm eine Klinge geschmiedet, damals. Bring sie nicht zurück, bring ihn weg.',
    outro: 'Weg ist er. Die Händler kommen wieder, und die Kohle wird billiger. Sag keinem, dass ich gelächelt habe.',
    steps: [{ type: 'clear', island: 'bernsteinbucht', text: 'Besiege das Lager in der Bernsteinbucht' }, { type: 'talk', npc: 'grete', text: 'Erzähl Grete davon' }],
    reward: { gold: 500, xp: 350, fame: 60, sp: 1 },
  },
  {
    id: 'schiffbruch', title: 'Schiffbrüchige', giver: 'ilse',
    intro: 'Zwei Boote überfällig. Floß oder Trümmer, irgendwo in der Bernsteinsee. Such sie, bevor es kalt wird.',
    outro: 'Zwei Leben. Ich streiche zwei Namen von einer Liste, auf der ich sonst nur welche dazuschreibe. Danke.',
    steps: [{ type: 'rescue', count: 2, text: 'Rette 2 Schiffbrüchige auf See' }, { type: 'talk', npc: 'ilse', text: 'Melde dich bei Ilse' }],
    reward: { gold: 200, xp: 150, fame: 40 },
  },
  {
    id: 'lektion', title: 'Zwölf Schatten', giver: 'konrad', after: 'k1',
    intro: 'Haltung besser, Blick besser, Übung zu wenig. Puppen lehren dich Schläge, Gegner lehren dich Pausen. Zwölf Stück, dann reden wir über das, was dazwischen liegt!',
    outro: 'Du hast beim siebten aufgehört zu zählen, richtig? Gut. Wer zählt, kämpft noch gegen sich selbst. Wegtreten, und iss etwas!',
    steps: [{ type: 'kill', count: 12, text: 'Besiege 12 Gegner im Landkampf' }, { type: 'talk', npc: 'konrad', text: 'Melde dich bei Waffenmeister Konrad' }],
    reward: { gold: 350, xp: 300, fame: 40, sp: 1 },
  },
  {
    id: 'pfeffer', title: 'Pfeffer im Nebel', giver: 'mara', after: 'k2',
    intro: 'Mein Pfeffer! Vier Fässer, frisch vom Schiff, und jetzt sitzen Schmuggler auf der Grauen Klippe und würzen damit ihre Bohnen. Bohnen! Hol ihn zurück, ich mach dir einen Preis, dass dir die Augen tränen.',
    outro: 'Riechst du das? Drei Fässer und ein halbes. Das andere halbe klebt an den Schmugglern, das gönn ich ihnen. Hier, dein Anteil, und nicht reiben, wenn du davon an den Fingern hast!',
    steps: [{ type: 'clear', island: 'graueklippe', text: 'Vertreibe die Schmuggler von der Grauen Klippe' }, { type: 'talk', npc: 'mara', text: 'Bring Mara ihren Pfeffer zurück' }],
    reward: { gold: 700, xp: 420, fame: 40 },
  },
  {
    id: 'boot', title: 'Die Zweite Liebe', giver: 'hinnerk', after: 'k3',
    intro: 'Dieses Logbuch aus dem Nebel … Baldo hat mir die Namen vorgelesen. Einer davon ist meiner. Hauke Treibholz, mein Bruder, ausgelaufen vor dreißig Jahren mit unserem zweiten Boot. Letzter Eintrag: Wolfsklippe. Ich bin zu alt für die Fahrt. Du nicht.',
    outro: 'Die See nimmt, die See gibt. Manchmal braucht sie dreißig Jahre dafür und jemanden mit einem Spaten.',
    steps: [{ type: 'treasure', island: 'wolfsklippe', text: 'Suche auf der Wolfsklippe nach Hauke Treibholz' }, { type: 'talk', npc: 'hinnerk', text: 'Sag Hinnerk, was du gefunden hast' }],
    reward: { gold: 600, xp: 700, fame: 70, sp: 1 },
  },
  {
    id: 'glut', title: 'Klong', giver: 'bodo', after: 'a2_erbe',
    intro: 'Klong! Alle reden von Gretes Meisterstück. Schön, schön. Weißt du, was ich hab? Einen Hammer und Pech! Auf dem Funkenriff liegt Glutkohle, die brennt blau, und genau da hat sich ein Lager breitgemacht. Klong, verstehst du?',
    outro: 'Blau! Sie brennt blau! Jetzt schmiede ich etwas, da fällt Grete vom Amboss. Einen Nagel. Den besten Nagel der Welt. Klong!',
    steps: [{ type: 'clear', island: 'funkenriff', text: 'Räume das Lager auf dem Funkenriff' }, { type: 'talk', npc: 'bodo', text: 'Bring Bodo die blaue Glutkohle' }],
    reward: { gold: 1500, xp: 1500, fame: 120, sp: 1 },
  },
  {
    id: 'steine', title: 'Drei stille Steine', giver: 'ilyas', after: 'a2_erbe',
    intro: 'Drei Steine stehen auf drei Inseln, und keiner von ihnen hat je gesprochen. Setz dich zu jedem. Wenn du wiederkommst, sag mir nicht, was du gehört hast. Sag mir, was du nicht mehr hörst.',
    outro: 'Du bist leiser geworden. Gut. Lärm kann jeder werfen. Die Kraft, die bleibt, wenn der Lärm geht, gehört dir.',
    steps: [
      { type: 'goto', island: 'seufzerinsel', text: 'Besuche den ersten Stein auf der Seufzerinsel' },
      { type: 'goto', island: 'eulenstein', text: 'Besuche den zweiten Stein auf dem Eulenstein' },
      { type: 'goto', island: 'obsidianstrand', text: 'Besuche den dritten Stein am Obsidianstrand' },
      { type: 'talk', npc: 'ilyas', text: 'Kehre zu Meister Ilyas zurück' },
    ],
    reward: { gold: 400, xp: 1800, fame: 60, sp: 2 },
  },
  {
    id: 'kielholz', title: 'Holz, das nicht sinkt', giver: 'jasper', after: 'k5',
    intro: 'Ein Kiel ist wie ein Rückgrat, man merkt erst, dass man keins hat, wenn es knackt. Am Kielbruch liegt ein Wrack aus Sturmeiche, hundert Jahre im Wasser und kein Wurm drin. Grab mir ein Stück davon aus!',
    outro: 'Fühl mal! Wie Eisen, nur freundlicher. Das kommt in deinen Rumpf, und den Rest leg ich mir unters Kopfkissen.',
    steps: [{ type: 'treasure', island: 'kielbruch', text: 'Birg die Sturmeiche am Kielbruch' }, { type: 'talk', npc: 'jasper', text: 'Bring Jasper das Holz in die Werft' }],
    reward: { gold: 2400, xp: 2200, fame: 140, sp: 1 },
  },

  // ---------- Dörfer an den Küsten ----------
  {
    id: 'pluenderer', title: 'Plünderer an der Küste', giver: 'toni',
    intro: 'Schsch, leise! Da sind wieder welche. Plünderer. Gestern hat einer mein Schaf Berta angestarrt, so richtig hungrig. Kannst du fünf von denen verscheuchen? Oder, äh, sechs?',
    outro: 'Hörst du das? Nichts! Nur Schafe! Berta lässt ausrichten, sie steht in deiner Schuld. Glaub ich jedenfalls.',
    steps: [{ type: 'kill', count: 5, text: 'Besiege 5 Gegner an Land' }, { type: 'talk', npc: 'toni', text: 'Berichte Toni in Weidenbrück' }],
    reward: { gold: 220, xp: 160, fame: 25 },
  },
  {
    id: 'ruinen', title: 'Die Säulen im Norden', giver: 'wanda', after: 'k2',
    intro: 'Mein Großvater erzählt vor dem Einschlafen immer dieselbe Geschichte: von Säulen, die im Meer stehen, und einem Tempel darunter. Alle lächeln dann. Fährst du hin und siehst nach, damit einmal jemand nicht lächelt?',
    outro: 'Es gibt ihn. Es gibt ihn wirklich. Ich gehe jetzt hinein und erzähle ihm seine eigene Geschichte zurück. Hier, bitte, nimm das.',
    steps: [
      { type: 'goto', island: 'versunkenertempel', text: 'Erkunde die Ruinen-Insel „Versunkener Tempel“' },
      { type: 'talk', npc: 'wanda', text: 'Berichte Wanda in Weidenbrück' },
    ],
    reward: { gold: 450, xp: 300, fame: 45, sp: 1 },
  },
  {
    id: 'muscheln', title: 'Muscheln für den Markt', giver: 'kiri',
    intro: 'Weißt du, was die Flut heute gesungen hat? Muschelruh, Muschelruh! Da liegt bestimmt was. Mein Boot kommt nur bis zur ersten Welle, dann hat es Angst. Du hast ein richtiges. Guckst du für mich nach?',
    outro: 'So eine große hatte ich noch nie! Die hier behalt ich, die da kriegt Mara, und das hier kriegst du. Gerecht, oder?',
    steps: [{ type: 'goto', island: 'muschelruh', text: 'Erkunde die Insel Muschelruh' }, { type: 'talk', npc: 'kiri', text: 'Kehre zu Kiri zurück' }],
    reward: { gold: 180, xp: 140, fame: 20 },
  },
  {
    id: 'faehre', title: 'Die letzte Fähre', giver: 'fenna', after: 'k1',
    intro: 'Na, Kapitän, schon seekrank vom Stillstehen? Drei Kaperschiffe liegen auf meiner Strecke, und meine Fahrgäste rudern ungern um ihr Leben. Räum sie weg, dann fährst du bei mir umsonst. Also, solange du ruderst.',
    outro: 'Drei Stück, und kein Kratzer an meiner Fähre! Du bist fast so gut wie ich. Nur mit mehr Lärm und mehr Segel.',
    steps: [{ type: 'sink', count: 3, text: 'Versenke 3 Schiffe auf der Fährstrecke' }, { type: 'talk', npc: 'fenna', text: 'Sag Fenna auf Fährholm Bescheid' }],
    reward: { gold: 420, xp: 260, fame: 40 },
  },
  {
    id: 'glocke', title: 'Die Glocke der Schwarzen Krone', giver: 'sven', after: 'k3',
    intro: 'Ein Händler hat sie vom Wrack gezogen, die Glocke der Schwarzen Krone. Am Bärenfels haben sie ihn ausgeraubt. Bring sie her. Frag nicht, warum. Noch nicht.',
    outro: 'Geh jetzt. Nein, warte. Danke.',
    steps: [{ type: 'clear', island: 'baerenfels', text: 'Hol die Glocke aus dem Lager am Bärenfels' }, { type: 'talk', npc: 'sven', text: 'Bring Sven die Glocke auf die Sturmklippe' }],
    reward: { gold: 900, xp: 900, fame: 90, sp: 1 },
  },
];
