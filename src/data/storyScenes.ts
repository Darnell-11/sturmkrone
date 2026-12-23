// Update 6.0 · Gespräche der drei Akte als reine Daten: Schlüssel `<Auftrag>:<Schrittnummer>` eines Schritts `talk`. Eine Szene besteht aus Knoten;
// jeder Knoten hat Zeilen (eine Tafel je Zeile, höchstens drei kurze Sätze) und Antworten. Der Schritt gilt erst mit einem Knoten `end` als erledigt –
// wer das Gespräch vorher verlässt, findet es beim nächsten Mal von vorn. Der Ablauf steht in story/dialog.ts (SceneSession), die Regie der
// Kamera in graphics/talkCam.ts.
//
// Stimmen: Gerstenkorn förmlich, „offiziell … unter uns“. Ilse knapp, Hauptsätze. Baldo erzählt und rechnet in Krügen. Grete eisenhart, nie zwei
// Worte, wenn eins reicht. Lotblei zählt Punkte und Zeilen. Ilyas antwortet mit Bildern. Hinnerk spricht von der See wie von einer alten Bekannten.
import type { OfficerRole } from '../crew/crewTypes';
import type { StoryCond, StoryGift, StoryKey } from '../story/storyState';
import type { ExpressionId } from './characterRig';

/** Gesprächspartner, die keine Bewohner der Tabellen in data/quests.ts sind */
export const HARBOR_MASTER_ID = 'hafenmeister';
export const OFFICER_ID = 'offizier';

export interface SceneCond extends StoryCond { role?: OfficerRole }
export interface SceneLine {
  /** Text einer Tafel; Platzhalter {name}, {offizier}, {schiff}, {festung} */
  t: string;
  /** Miene des Sprechers */
  mood?: ExpressionId;
  /** Neigung zu Gesten (0 … 1) */
  g?: number;
  /** nur, wenn die Bedingung gilt */
  when?: SceneCond;
}
/** Was eine Antwort im Spiel bewirkt, über den Merker hinaus */
export type SceneDo = 'abend';
export interface SceneChoice {
  /** Text der Antwort; die Spielfigur spricht ihn im Gegenschuss */
  t: string;
  to: string;
  set?: readonly [StoryKey, string];
  do?: SceneDo;
  mood?: ExpressionId;
  when?: SceneCond;
}
export interface SceneNode {
  lines: SceneLine[];
  choices?: SceneChoice[];
  /** ohne Antwort weiter zu diesem Knoten */
  next?: string;
  /** Geschenk der Geschichte, sobald der Knoten beginnt */
  gift?: StoryGift;
  /** Schluss: der Schritt ist damit erledigt */
  end?: true;
}
export interface StoryScene { start: string; nodes: Record<string, SceneNode> }

const L = (t: string, mood?: ExpressionId, g?: number, when?: SceneCond): SceneLine => ({ t, mood, g, when });

export const STORY_SCENES: Readonly<Record<string, StoryScene>> = {
  // ================================================================== Akt I
  'a1_karte:0': {
    start: 'tuer',
    nodes: {
      tuer: {
        lines: [
          L('Offiziell ist die Sitzung geschlossen. Unter uns: Sie fängt gerade erst an.', 'gespraech', 0.5),
          L('Vor drei Wochen lag die Schwarze Krone nachts in meiner Bucht. Schwarzbart kam allein an Land und gab mir dieses Pergament.', 'grimmig', 0.7),
          L('„Gib es dem, den die See zurückgibt“, sagte er. Ich hielt das für den Rum. Dann hat Hinnerk dich aus dem Sand gezogen.', 'erstaunt', 0.6),
        ],
        choices: [
          { t: 'Was zeigt die Karte?', to: 'karte' },
          { t: 'Schwarzbart wusste, dass er stirbt.', to: 'wusste', mood: 'schmerz' },
        ],
      },
      wusste: {
        lines: [L('Ein Mann wie er schreibt sein Testament nicht mit Tinte. Er schreibt es mit den Leuten, die übrig bleiben.', 'schmerz', 0.3)],
        next: 'karte',
      },
      karte: {
        lines: [
          L('Die Sturmkrone, {name}. Zersprungen in fünf Splitter aus Sturmglas, verstreut über fünf Meere.', 'erstaunt', 0.8),
          L('Wer sie zusammensetzt, dem gehorcht die See. Das wissen leider auch die fünf Gesandten, die eben meinen Wein getrunken haben.', 'grimmig', 0.7),
          L('Wozu willst du sie? Ich frage als Bürgermeister. Und als jemand, der nachts schlecht schläft.', 'gespraech', 0.3),
        ],
        choices: [
          { t: 'Für die, die auf Grünmarkt geblieben sind.', to: 'schwur', set: ['motiv', 'schwur'], mood: 'entschlossen' },
          { t: 'Damit sie keinem der fünf gehört.', to: 'freiheit', set: ['motiv', 'freiheit'], mood: 'grimmig' },
          { t: 'Damit jeder Hafen meinen Namen kennt.', to: 'ruhm', set: ['motiv', 'ruhm'], mood: 'hochmut' },
        ],
      },
      schwur: { lines: [L('Dann trag ihn leise, diesen Schwur. Laute Schwüre hört man bis in die Hauptstädte.', 'schmerz', 0.2)], next: 'ilse' },
      freiheit: { lines: [L('Das ist der erste vernünftige Satz, den ich heute höre. Und der gefährlichste.', 'erstaunt', 0.4)], next: 'ilse' },
      ruhm: { lines: [L('Wenigstens bist du ehrlich. Aber unterschreib nichts, ohne es mir vorher zu zeigen.', 'jubel', 0.6)], next: 'ilse' },
      ilse: {
        lines: [L('Offiziell weiß ich von nichts. Unter uns: Zeig die Karte Ilse am Hafenamt. Sie liest Küstenlinien wie andere Leute Liebesbriefe.', 'gespraech', 0.6)],
        end: true,
      },
    },
  },
  'a1_karte:1': {
    start: 'zeig',
    nodes: {
      zeig: {
        lines: [
          L('Zeig her.', 'kampf', 0.2),
          L('Alte Hand. Drückt zu fest auf. So hat nur einer gezeichnet.', 'schmerz', 0.3),
          L('Erstes Kreuz: Sturmzahn. Dort sitzt Grimmbart. Grimmbart frisst Anfänger.', 'grimmig', 0.7),
        ],
        choices: [
          { t: 'Dann los. Morgen sind wir dort.', to: 'eilig', set: ['ilse', 'eilig'], mood: 'entschlossen' },
          { t: 'Was muss ich vorher können?', to: 'ruhig', set: ['ilse', 'ruhig'], mood: 'gespraech' },
        ],
      },
      eilig: { lines: [L('Nein. Morgen lernst du, wo vorn ist. Mut habe ich genug aus dem Wasser gezogen.', 'grimmig', 0.5)], next: 'weg' },
      ruhig: { lines: [L('Gute Frage. Die meisten stellen sie erst auf dem Grund.', 'hafen', 0.3)], next: 'weg' },
      weg: {
        lines: [
          L('Zuerst das Leuchtfeuer, von dort siehst du die ganze Bucht. Dann das Lager auf Krähenfels. Dann zwei Schiffe, die hier zu lange kreuzen.', 'kampf', 0.8),
          L('Danach reden wir über Grimmbart.', 'gespraech', 0.2),
        ],
        end: true,
      },
    },
  },
  'k1:3': {
    start: 'zurueck',
    nodes: {
      zurueck: {
        lines: [
          L('Leuchtfeuer, Krähenfels, zwei Rümpfe. In der Reihenfolge, in der ich es gesagt habe. Das kommt selten vor.', 'hafen', 0.4, { pick: ['ilse', 'ruhig'] }),
          L('Du lebst noch. Ich hatte zwei Kupfer dagegen gesetzt.', 'hafen', 0.4, { pick: ['ilse', 'eilig'] }),
          L('Leuchtfeuer, Krähenfels, zwei Rümpfe. Saubere Arbeit.', 'hafen', 0.4, { unset: 'ilse' }),
          L('Auf Krähenfels lag Post. Grimmbart kauft Sturmglas. Jedes Stück, Gewicht in Gold.', 'kampf', 0.6),
        ],
        choices: [
          { t: 'Er sucht also auch.', to: 'auch', mood: 'erstaunt' },
          { t: 'Wer verkauft ihm das Glas?', to: 'wer' },
        ],
      },
      auch: { lines: [L('Jeder sucht. Die meisten wissen nur nicht, wonach.', 'grimmig', 0.3)], next: 'entern' },
      wer: { lines: [L('Das steht in Frachtlisten. Frachtlisten liegen in Kajüten, nicht auf dem Meeresgrund.', 'gespraech', 0.5)], next: 'entern' },
      entern: {
        lines: [
          L('Ein Wrack redet nicht. Das nächste Schiff nimmst du, solange es schwimmt: lahmschießen, längsseits gehen, entern.', 'kampf', 0.8),
          L('Die Papiere bringst du Baldo in die Taverne. Er liest zwischen den Zeilen. Bei Rechnungen auch.', 'hafen', 0.3),
        ],
        end: true,
      },
    },
  },
  'a1_prise:1': {
    start: 'papiere',
    nodes: {
      papiere: {
        lines: [
          L('Da kommt sie ja, meine Unterhaltung für heute Abend! Leg die Papiere auf den Tresen, aber weg vom Bier.', 'jubel', 0.9),
          L('Mehl, Taue, Mehl, und dann drei Zeilen geschwärzt. Für geschwärzte Zeilen zahle ich zwei Krüge. Je Zeile!', 'erstaunt', 0.7),
          L('Draußen stehen übrigens elf Seeleute von deiner Prise und tropfen mir die Schwelle voll. Was soll aus ihnen werden?', 'gespraech', 0.6),
        ],
        choices: [
          { t: 'Gib ihnen zu essen und lass sie gehen.', to: 'frei', set: ['gefangene', 'frei'], mood: 'hafen' },
          { t: 'Ihre Reederei soll für sie zahlen.', to: 'geld', set: ['gefangene', 'geld'], mood: 'hochmut' },
          { t: 'Wer bleiben will, heuert bei mir an.', to: 'crew', set: ['gefangene', 'crew'], mood: 'gespraech' },
        ],
      },
      frei: { lines: [L('Elf Suppen, macht drei Krüge, geht aufs Haus. Leute, die man satt laufen lässt, reden gut über einen.', 'hafen', 0.6)], next: 'briefe' },
      geld: { lines: [L('Kaufmännisch gedacht! Dreihundert Gold, ich nehme nur die Suppe raus. Aber merk dir ihre Gesichter, sie merken sich deins.', 'hochmut', 0.7)], next: 'briefe' },
      crew: { lines: [L('Sieben nicken schon, vier überlegen noch. Für eine trockene Koje macht so mancher seinen Frieden.', 'erstaunt', 0.6)], next: 'briefe' },
      briefe: {
        lines: [
          L('Und jetzt das Beste, das hebe ich mir immer auf: Unter der Fracht lagen gesiegelte Kaperbriefe. Die lassen sich umschreiben. Auf dich!', 'jubel', 0.9),
          L('Drüben am Tisch liegen meine Dienstakten. Hinter jedem Siegel steckt jemand, der ein Schiff sucht. Brich eins auf.', 'gespraech', 0.8),
        ],
        end: true,
      },
    },
  },
  'a1_akten:1': {
    start: 'gruss',
    nodes: {
      gruss: {
        lines: [
          L('Kapitän. Auf ein Wort, bevor wir ablegen.', 'gespraech', 0.3),
          L('Die Kanonen sind älter als ich, aber sie halten. Ich halte auch.', 'hafen', 0.5, { role: 'kanonier' }),
          L('Ich habe eure Karte gesehen. Wer die gezeichnet hat, wollte, dass man sie zu Ende segelt.', 'erstaunt', 0.6, { role: 'navigator' }),
          L('Ich habe an den Rumpf geklopft. Er hat geantwortet. Nichts Schlimmes.', 'hafen', 0.5, { role: 'zimmermann' }),
          L('Die Haken sind geschärft. Die Leute noch nicht. Das kommt.', 'hochmut', 0.6, { role: 'enterer' }),
          L('Zwei mit Husten, einer mit Heimweh. Gegen den Husten habe ich etwas.', 'gespraech', 0.4, { role: 'arzt' }),
          L('Unter Deck fragen sie, was das hier für ein Schiff wird. Was soll ich ihnen sagen?', 'gespraech', 0.5),
        ],
        choices: [
          { t: 'Eins, das jeden wieder nach Hause bringt.', to: 'fuersorge', set: ['fuehrung', 'fuersorge'], mood: 'hafen' },
          { t: 'Eins, auf dem jeder Handgriff sitzt.', to: 'strenge', set: ['fuehrung', 'strenge'], mood: 'kampf' },
          { t: 'Eins, mit dem sie noch als Großeltern angeben.', to: 'zuversicht', set: ['fuehrung', 'zuversicht'], mood: 'jubel' },
        ],
      },
      fuersorge: { lines: [L('Das hat ihnen lange keiner mehr versprochen. Ich werde dich daran erinnern, wenn es brennt.', 'hafen', 0.4)], next: 'lotblei' },
      strenge: { lines: [L('Klare Worte. Manche werden fluchen, alle werden schneller laden.', 'kampf', 0.4)], next: 'lotblei' },
      zuversicht: { lines: [L('Das nagle ich über die Kombüse! Darunter lässt sich arbeiten.', 'jubel', 0.7)], next: 'lotblei' },
      lotblei: {
        lines: [L('Eins noch: Im Holzstand am Hauptsteg sitzt Lotblei, der Hafenmeister. Er hat nach uns gefragt. Er fragt nur, wenn er etwas loswerden will.', 'gespraech', 0.6)],
        end: true,
      },
    },
  },
  'a1_schaluppe:0': {
    start: 'zeile',
    nodes: {
      zeile: {
        lines: [
          L('Einen Augenblick, Zeile vierzehn … so. {name}: Ein Schiff, kein Anker zu viel, Liegegeld offen.', 'kampf', 0.3),
          L('Punkt eins: In Dock drei liegt eine Schaluppe. Punkt zwei: Sie hat keinen Eigner. Punkt drei: Sie verdirbt mir die Bilanz.', 'grimmig', 0.8),
        ],
        choices: [
          { t: 'Was willst du dafür haben?', to: 'preis' },
          { t: 'Wem hat sie gehört?', to: 'wem' },
        ],
      },
      preis: { lines: [L('Eine Unterschrift: hier, hier und hier. Bezahlt wurde sie schon, von der Schwarzen Krone. Als Beiboot bestellt, nie abgeholt.', 'schmerz', 0.5)], next: 'name' },
      wem: { lines: [L('Der Schwarzen Krone. Als Beiboot bestellt, bezahlt, nie abgeholt. Ich führe Buch, {name}, auch über Tote.', 'schmerz', 0.3)], next: 'name' },
      name: {
        lines: [L('Ein Schiff ohne Namen kann ich nicht austragen. Was schreibe ich in die Spalte?', 'gespraech', 0.4)],
        choices: [
          { t: '„Grünmarkt“.', to: 'gruenmarkt', set: ['schiff', 'gruenmarkt'], mood: 'schmerz' },
          { t: '„Schwarzbarts Gruß“.', to: 'gruss', set: ['schiff', 'gruss'], mood: 'entschlossen' },
          { t: '„Möwentrotz“.', to: 'moewentrotz', set: ['schiff', 'moewentrotz'], mood: 'jubel' },
        ],
      },
      gruenmarkt: { gift: 'schaluppe', lines: [L('Grünmarkt. So heißt nun also wieder etwas. Das trage ich gern ein.', 'schmerz', 0.3)], next: 'dock' },
      gruss: { gift: 'schaluppe', lines: [L('Das werden fünf Admirale ungern lesen. Ich nehme die Schönschrift.', 'hochmut', 0.4)], next: 'dock' },
      moewentrotz: { gift: 'schaluppe', lines: [L('Möwentrotz. Vermerk: Eigner hat Humor. Dafür gibt es keine Spalte, ich ziehe eine.', 'erstaunt', 0.5)], next: 'dock' },
      dock: {
        lines: [
          L('Eine Schaluppe: Rumpf eins, Segel eins, Kanonen eins. Am Kartentisch gibst du ihr Kapitän und Leute, dann fährt sie dir nach.', 'gespraech', 0.8),
          L('Und bring sie in einem Stück zurück. Streichungen sehen so unordentlich aus.', 'grimmig', 0.3),
        ],
        end: true,
      },
    },
  },
  'k2:1': {
    start: 'splitter',
    nodes: {
      splitter: {
        lines: [
          L('Die Fenster habe ich offiziell wegen der Zugluft geschlossen. Leg ihn auf den Tisch.', 'gespraech', 0.4),
          L('Er ist warm. Ilse sagt, Glas wird nicht warm. Ilse hat ihn auch noch nicht angefasst.', 'erstaunt', 0.6),
        ],
        choices: [
          { t: 'Was wollte Grimmbart damit?', to: 'grimm' },
          { t: 'Er summt, sobald ich nach Norden sehe.', to: 'norden', mood: 'erstaunt' },
        ],
      },
      grimm: { lines: [L('Herrschen, vermutlich. Das wollen sie alle, bis sie merken, wie viele Akten daran hängen.', 'grimmig', 0.5)], next: 'danach' },
      norden: { lines: [L('Im Norden liegt das Nebelarchipel. Von dort bekomme ich nicht einmal Beschwerden, und das ist kein gutes Zeichen.', 'schmerz', 0.4)], next: 'danach' },
      danach: {
        lines: [
          L('Grünmarkt hätte das gern gesehen. Ich schreibe es den Familien, die es noch gibt.', 'schmerz', 0.2, { pick: ['motiv', 'schwur'] }),
          L('Einer von fünfen ist sicher vor ihnen. Vier Gesandte haben heute nach dir gefragt. Ich war nicht zu Hause.', 'hafen', 0.5, { pick: ['motiv', 'freiheit'] }),
          L('Auf dem Markt singen sie schon von dir. Drei Strophen, zwei davon reimen sich.', 'jubel', 0.6, { pick: ['motiv', 'ruhm'] }),
          L('Geh heute Abend zu Baldo. Seine Gäste reden von einem Licht im Wasser, und ich hätte gern, dass es Unsinn ist.', 'grimmig', 0.5),
        ],
        end: true,
      },
    },
  },

  // ================================================================== Akt II
  'a2_leuchten:0': {
    start: 'licht',
    nodes: {
      licht: {
        lines: [
          L('Rück näher. Für diese Geschichte nehme ich kein Geld, und das sollte dir Sorgen machen.', 'kampf', 0.5),
          L('Drei Fischer, drei Nächte, dieselben Worte: Das Meer leuchtet. Blau, von unten, als hätte jemand den Mond versenkt.', 'erstaunt', 0.9),
          L('Und mittendrin ein Schiff. Segel gesetzt, Laternen an, keine Hand am Ruder.', 'schmerz', 0.6),
        ],
        choices: [
          { t: 'Wie viele Krüge hatten deine Fischer?', to: 'spott', set: ['baldo', 'spott'], mood: 'jubel' },
          { t: 'Wo haben sie es gesehen?', to: 'ernst', set: ['baldo', 'ernst'], mood: 'kampf' },
        ],
      },
      spott: { lines: [L('Keinen. Das ist es ja! Einer von ihnen trinkt seit gestern nur noch Milch.', 'grimmig', 0.7)], next: 'nacht' },
      ernst: { lines: [L('Erst hier vor der Bucht, dann immer weiter nördlich. Als wollte es, dass ihm jemand nachfährt.', 'schmerz', 0.6)], next: 'nacht' },
      nacht: {
        lines: [L('Das Licht kommt nur bei Nacht. Sieh es dir an, und dann sag mir, dass ich alt werde.', 'gespraech', 0.5)],
        choices: [
          { t: 'Weck mich, wenn die Laternen brennen.', to: 'warten', do: 'abend', mood: 'erschoepft' },
          { t: 'Ich finde die Nacht auch allein.', to: 'los', mood: 'entschlossen' },
        ],
      },
      warten: { lines: [L('Bank am Ofen, Decke ist frei. Macht einen halben Krug, zahlbar, wenn du zurückkommst.', 'hafen', 0.5)], end: true },
      los: { lines: [L('Wie du willst. Sie kommt auch ohne dich, das hat sie noch nie vergessen.', 'gespraech', 0.4)], end: true },
    },
  },
  'a2_leuchten:2': {
    start: 'wache',
    nodes: {
      wache: {
        lines: [
          L('Kapitän, die Wache flüstert. Sie sagen, das Licht folgt uns.', 'erstaunt', 0.4),
          L('Ich hätte gern etwas, worauf ich zielen kann.', 'kampf', 0.5, { role: 'kanonier' }),
          L('Der Kompass steht still. Ein unruhiger wäre mir lieber.', 'schmerz', 0.5, { role: 'navigator' }),
          L('Der Rumpf ist dicht. Ich habe zweimal nachgesehen, nur um etwas zu tun zu haben.', 'erschoepft', 0.5, { role: 'zimmermann' }),
          L('Ich habe alles geentert, was schwimmt. Das da draußen schwimmt nicht. Es gleitet.', 'grimmig', 0.6, { role: 'enterer' }),
          L('Fünf Leute mit kaltem Schweiß, und keiner davon ist krank.', 'schmerz', 0.4, { role: 'arzt' }),
          L('Im Norden stand ein Segel, mitten im Blau. Dann war es fort. Was sage ich der Mannschaft?', 'gespraech', 0.5),
        ],
        choices: [
          { t: 'Dass ich mich auch fürchte. Und trotzdem fahre.', to: 'ehrlich', set: ['furcht', 'ehrlich'], mood: 'schmerz' },
          { t: 'Dass das Schiff wohl Angst hat, so allein.', to: 'scherz', set: ['furcht', 'scherz'], mood: 'jubel' },
          { t: 'Dass jeder auf seinen Posten geht.', to: 'befehl', set: ['furcht', 'befehl'], mood: 'kampf' },
        ],
      },
      ehrlich: { lines: [L('Das sage ich ihnen genau so. Es wird leichter, wenn einer es zugibt.', 'hafen', 0.3)], next: 'kurs' },
      scherz: { lines: [L('Das gebe ich weiter. Einer hat schon gelacht, ich habe es gehört!', 'jubel', 0.6)], next: 'kurs' },
      befehl: { lines: [L('Aye. Hände, die arbeiten, zittern nicht.', 'kampf', 0.3)], next: 'kurs' },
      kurs: {
        lines: [
          L('Du hast ihnen versprochen, dass jeder nach Hause kommt. Heute Nacht sagen sie es sich gegenseitig vor.', 'hafen', 0.3, { pick: ['fuehrung', 'fuersorge'] }),
          L('Die Geschütze sind in halber Zeit klar. Geflucht wurde trotzdem, sogar gründlicher als sonst.', 'kampf', 0.5, { pick: ['fuehrung', 'strenge'] }),
          L('Dein Satz hängt noch über der Kombüse. Heute Abend standen sie davor wie vor einem Altar.', 'hafen', 0.4, { pick: ['fuehrung', 'zuversicht'] }),
          L('Das Segel stand Richtung Nebelarchipel. Wenn wir es stellen wollen, dann dort.', 'entschlossen', 0.6),
        ],
        end: true,
      },
    },
  },
  'a2_ueberfall:1': {
    start: 'tisch',
    nodes: {
      tisch: {
        lines: [
          L('Auf den Amboss damit. Nicht das Gold. Den Rest.', 'kampf', 0.4),
          L('Dreihundert Jahre unter Muscheln, kein Fleck Rost. Das hat jemand geschmiedet, der besser war als ich. Das sage ich nicht oft.', 'erstaunt', 0.6),
        ],
        choices: [
          { t: 'Kannst du etwas daraus machen?', to: 'kann' },
          { t: 'Niemand ist besser als du.', to: 'lob', mood: 'jubel' },
        ],
      },
      lob: { lines: [L('Heb dir das für Leute auf, die es nötig haben.', 'hafen', 0.2)], next: 'kann' },
      kann: {
        lines: [
          L('Machen kann ich alles. Aber im Stahl stehen Zeichen, und ich schlage nicht auf Worte, die ich nicht lesen kann.', 'grimmig', 0.6),
          L('Geh zum Schrein und frag Ilyas. Er soll sich kurz fassen. Er wird es nicht tun.', 'hafen', 0.4),
        ],
        end: true,
      },
    },
  },
  'a2_erbe:0': {
    start: 'stahl',
    nodes: {
      stahl: {
        lines: [
          L('Du bringst mir Stahl und willst ein Wort. Gut. Sei still und hör, was er sagt.', 'gespraech', 0.3),
          L('Er nennt drei Namen: einen, der befahl, einen, der trug, und einen, den niemand mehr sah.', 'erstaunt', 0.5),
        ],
        choices: [
          { t: 'Welcher davon bin ich?', to: 'welcher', mood: 'erstaunt' },
          { t: 'Und was heißt das für den Schmiedehammer?', to: 'hammer' },
        ],
      },
      welcher: { lines: [L('Der Fluss fragt nicht, welcher Krug er ist. Er füllt den, den man ihm hinhält.', 'hafen', 0.4)], next: 'wahl' },
      hammer: { lines: [L('Drei Meister, drei Stücke: ein Hut, ein Paar Schultern, eine Maske. Der Stahl reicht für eines.', 'gespraech', 0.5)], next: 'wahl' },
      wahl: { lines: [L('Sag Grete, die Zeichen sind wach. Und wähle, bevor sie den Hammer hebt. Danach wählt der Hammer.', 'gespraech', 0.4)], end: true },
    },
  },
  'a2_erbe:1': {
    start: 'stueck',
    nodes: {
      stueck: {
        lines: [L('Und? Nein, sag nicht, was er gesagt hat. Sag, welches Stück.', 'kampf', 0.4)],
        choices: [
          { t: 'Den Dreispitz dessen, der befahl.', to: 'hut', set: ['erbstueck', 'hut'], mood: 'hochmut' },
          { t: 'Die Epauletten dessen, der trug.', to: 'schultern', set: ['erbstueck', 'schultern'], mood: 'entschlossen' },
          { t: 'Die Maske dessen, den niemand sah.', to: 'maske', set: ['erbstueck', 'maske'], mood: 'grimmig' },
        ],
      },
      hut: { gift: 'erbstueck', lines: [L('Dann halt den Kopf hoch. Fällt der Hut, war der Kopf vorher schon unten.', 'kampf', 0.4)], next: 'fertig' },
      schultern: { gift: 'erbstueck', lines: [L('Schwer. Soll es auch sein. Wer nichts trägt, dem glaubt keiner.', 'kampf', 0.4)], next: 'fertig' },
      maske: { gift: 'erbstueck', lines: [L('Dann sieht keiner mehr dein Gesicht. Sorg dafür, dass man sich den Rest merkt.', 'grimmig', 0.4)], next: 'fertig' },
      fertig: { lines: [L('Fertig. Noch warm. Leg es an, bevor ich es mir anders überlege.', 'hafen', 0.4)], end: true },
    },
  },
  'k4:3': {
    start: 'drei',
    nodes: {
      drei: {
        lines: [
          L('Drei Splitter. Offiziell bin ich erleichtert. Unter uns: Heute Nacht habe ich eine Kommode vor die Tür geschoben.', 'schmerz', 0.6),
          L('Übrigens erzählen elf Seeleute in jedem Hafen, du hättest ihnen Suppe gegeben. Die Gesandten finden das beunruhigend.', 'hafen', 0.6, { pick: ['gefangene', 'frei'] }),
          L('Übrigens hat sich eine Reederei über ein Lösegeld beschwert. Ich habe den Brief abgelegt. Sehr tief.', 'hafen', 0.6, { pick: ['gefangene', 'geld'] }),
          L('Übrigens tragen Leute deine Farben, die einmal deine Gefangenen waren. So etwas spricht sich herum.', 'hafen', 0.6, { pick: ['gefangene', 'crew'] }),
          L('Eisenfaust war Offizier der Marine. Wenn selbst die Marine ihre Leute an die Krone verliert, wird es eng auf See.', 'grimmig', 0.5),
        ],
        choices: [
          { t: 'Er sagte, die Krone macht mich zum Ziel.', to: 'ziel', mood: 'grimmig' },
          { t: 'Was verschweigst du mir?', to: 'schweigen', mood: 'kampf' },
        ],
      },
      ziel: { lines: [L('Da hat er recht. Ein Ziel hat aber einen Vorteil: Es weiß, woher die Schüsse kommen.', 'gespraech', 0.5)], next: 'flotte' },
      schweigen: { lines: [L('Genug, um schlecht zu schlafen. Frag mich wieder, wenn du alle fünf hast. Dann bin ich dir die Antwort schuldig.', 'schmerz', 0.2)], next: 'flotte' },
      flotte: {
        lines: [L('Zwei Splitter fehlen, einer im Feuer, einer im Sturm, und davor kreuzen fünf Flotten. Geh zu Lotblei. Du brauchst selbst eine.', 'gespraech', 0.7)],
        end: true,
      },
    },
  },

  // ================================================================== Akt III
  'a3_flotte:0': {
    start: 'rechnung',
    nodes: {
      rechnung: {
        lines: [
          L('Zeile zweihundertsieben: ein Kapitän, fünf Feinde. Diese Rechnung geht nicht auf.', 'grimmig', 0.4),
          L('Punkt eins: drei Offiziere. Punkt zwei: zwei Schiffe neben deinem eigenen. Punkt drei: Eines davon verdient Geld, statt es zu verschießen.', 'kampf', 0.9),
        ],
        choices: [
          { t: 'Du meinst eine Expedition.', to: 'expedition', mood: 'gespraech' },
          { t: 'Und wenn ich lieber allein fahre?', to: 'allein', mood: 'hochmut' },
        ],
      },
      expedition: { lines: [L('Du kennst das Wort! Route wählen, Kapitän einteilen, losschicken. Das Logbuch kommt zu mir, in dreifacher Ausfertigung.', 'jubel', 0.8)], next: 'los' },
      allein: { lines: [L('Dann streiche ich dich schon einmal aus. Mit Bleistift. Aus Höflichkeit.', 'grimmig', 0.3)], next: 'los' },
      los: {
        lines: [
          L('Am Steg erzählt man, du hättest vor allen zugegeben, dass du dich fürchtest. Seither habe ich mehr Bewerber als Kojen. Ich verstehe es nicht, ich notiere es nur.', 'erstaunt', 0.4, { pick: ['furcht', 'ehrlich'] }),
          L('Dein Witz über das ängstliche Schiff steht inzwischen an der Hafenmauer. Mit Schreibfehler. Ich habe ihn berichtigt.', 'hochmut', 0.5, { pick: ['furcht', 'scherz'] }),
          L('Deine Leute grüßen neuerdings im Gleichschritt. Das ist sehr ordentlich. Es ist mir fast unheimlich.', 'erstaunt', 0.3, { pick: ['furcht', 'befehl'] }),
          L('Die „Grünmarkt“ führe ich übrigens auf der ersten Seite. Reine Ordnungsliebe.', 'schmerz', 0.2, { pick: ['schiff', 'gruenmarkt'] }),
          L('Zwei Admirale haben nach dem Eigner von „Schwarzbarts Gruß“ gefragt. Ich habe ihnen ein Formular gegeben.', 'hochmut', 0.4, { pick: ['schiff', 'gruss'] }),
          L('Auf der „Möwentrotz“ brütet übrigens eine Möwe. Ich habe sie als Gast eingetragen.', 'jubel', 0.4, { pick: ['schiff', 'moewentrotz'] }),
          L('Die Werft kennt jede Klasse, der Kartentisch jede Route. Komm wieder, wenn die Zeile stimmt.', 'gespraech', 0.6),
        ],
        end: true,
      },
    },
  },
  'a3_flotte:4': {
    start: 'zaehlen',
    nodes: {
      zaehlen: {
        lines: [
          L('Zeile zweihundertacht. Moment. Ich zähle noch einmal.', 'kampf', 0.3),
          L('Drei Offiziere, zwei Schiffe, eine Expedition. Es geht auf.', 'erstaunt', 0.6),
          L('Weißt du, wie selten etwas aufgeht? Dreißig Jahre Hafenbücher, und am Ende stand immer ein Strich und ein Name.', 'schmerz', 0.4),
        ],
        choices: [
          { t: 'Dann schreib diesmal keinen Strich.', to: 'strich', mood: 'entschlossen' },
          { t: 'Wessen Name stand zuletzt dort?', to: 'name' },
        ],
      },
      strich: { lines: [L('Ich schreibe es mit Tinte. Ich nehme sonst nie Tinte.', 'jubel', 0.4)], next: 'kurs' },
      name: { lines: [L('Schwarzbarts. Er schuldete mir elf Goldstücke Liegegeld. Ich habe sie bezahlt.', 'schmerz', 0.2)], next: 'kurs' },
      kurs: { lines: [L('Erst der Glutring, dann der Sturmgürtel. Ilse hat die Kurse gezeichnet. Und bring sie zurück, hörst du mich, alle.', 'gespraech', 0.6)], end: true },
    },
  },
  'k6:3': {
    start: 'sturm',
    nodes: {
      sturm: {
        lines: [
          L('Der Sturm ist weg. Hundert Jahre, und du löschst ihn wie eine Laterne.', 'erstaunt', 0.4),
          L('Leg sie zusammen.', 'kampf', 0.3),
          L('Nichts. Sie stoßen sich ab. Fünf Teile, und in der Mitte fehlt, was sie hält.', 'grimmig', 0.6),
        ],
        choices: [
          { t: 'Eine Krone braucht einen Reif.', to: 'reif', mood: 'erstaunt' },
          { t: 'Du hast das gewusst.', to: 'gewusst', mood: 'grimmig' },
        ],
      },
      reif: { lines: [L('Gold, so breit wie mein Daumen. Auf Schwarzbarts Karte steht er nicht. Und Schwarzbart hat nie etwas vergessen.', 'kampf', 0.6)], next: 'theodor' },
      gewusst: { lines: [L('Befürchtet. Das ist dasselbe, nur mit weniger Schlaf.', 'schmerz', 0.3)], next: 'theodor' },
      theodor: {
        lines: [
          L('Am ersten Tag wolltest du sofort los. Heute hast du gewartet, bis ich fertig war. Ich sehe so etwas.', 'hafen', 0.3, { pick: ['ilse', 'eilig'] }),
          L('Am ersten Tag hast du gefragt, was du können musst. Das hier war die Antwort.', 'hafen', 0.3, { pick: ['ilse', 'ruhig'] }),
          L('Theodor weiß, wo der Reif ist. Er weiß es die ganze Zeit. Geh ins Rathaus und sei nicht zu höflich.', 'grimmig', 0.6),
        ],
        end: true,
      },
    },
  },
  'a3_festung:0': {
    start: 'gestaendnis',
    nodes: {
      gestaendnis: {
        lines: [
          L('Du hast alle fünf. Dann ist heute der Tag, vor dem ich mich gedrückt habe.', 'schmerz', 0.2),
          L('Der Reif lag dreißig Jahre in diesem Haus. Unter den Steuerbüchern, da sieht niemand nach.', 'schmerz', 0.4),
          L('Vor acht Jahren kam eine Flotte und wollte Ankerglück. Ich gab ihnen den Reif, und sie drehten ab.', 'grimmig', 0.4),
        ],
        choices: [
          { t: 'Du hast die Stadt gerettet.', to: 'gerettet', mood: 'hafen' },
          { t: 'Du hast mich fünf Splitter lang belogen.', to: 'belogen', mood: 'grimmig' },
        ],
      },
      gerettet: { lines: [L('Offiziell, ja. Unter uns: Ich habe eine Stadt gegen fünf Meere getauscht und es Verwaltung genannt.', 'schmerz', 0.3)], next: 'festung' },
      belogen: { lines: [L('Ja. Ohne Umschweife: ja. Ich hatte Angst, du hörst auf, bevor du stark genug bist, meinen Fehler gutzumachen.', 'schmerz', 0.3)], next: 'festung' },
      festung: {
        lines: [
          L('Seither wandert er von Festung zu Festung. Sie bringen ihn immer dorthin, wo sie dich erwarten. Such dir also eine aus.', 'kampf', 0.6),
          L('Drei Mauern: Batterien auf See, Truppen am Strand, ein Kommandant im Hof. Brich alle drei.', 'grimmig', 0.8),
          L('Danach steht da eine Festung ohne Herrn. Ob du sie plünderst oder deine Flagge hisst, danach fragt dich niemand. Außer dir selbst.', 'gespraech', 0.4),
        ],
        end: true,
      },
    },
  },
  'a3_festung:3': {
    start: 'reif',
    nodes: {
      reif: {
        lines: [
          L('Da ist er. Kleiner, als ich ihn in Erinnerung hatte. Ich war wohl auch einmal kleiner.', 'erstaunt', 0.3),
          L('Und über {festung} weht deine Flagge. Die Fischer dort zahlen lieber dir als einem Admiral. Ich wollte es erst nicht glauben.', 'hafen', 0.6, { pick: ['festung', 'flagge'] }),
          L('Und {festung} ist leer bis auf die Türangeln. Dein Kiel liegt tief. Ein paar Leute dort schlafen heute ohne Dach.', 'grimmig', 0.4, { pick: ['festung', 'beute'] }),
        ],
        choices: [
          { t: 'Jemand muss dort für Ordnung sorgen.', to: 'splitter', when: { pick: ['festung', 'flagge'] }, mood: 'gespraech' },
          { t: 'Gold baut Flotten. Dächer bauen sie selbst.', to: 'splitter', when: { pick: ['festung', 'beute'] }, mood: 'hochmut' },
          { t: 'Setz ihn zusammen.', to: 'splitter', mood: 'entschlossen' },
        ],
      },
      splitter: {
        lines: [
          L('Halt die Splitter daran. Siehst du? Sie springen von selbst hinein, wie Fische in ein Netz, das sie kennen.', 'erstaunt', 0.7),
          L('In der Mitte bleibt ein Loch. Das Herz der Krone. Und der Reif zeigt hin: nach Osten, zum Schlund, wo die Welt aufhört.', 'grimmig', 0.7),
          L('Deine Garnison schickt dir Schiffe mit, sobald du hinausfährst. Sie haben abgestimmt. Einstimmig.', 'hafen', 0.5, { pick: ['festung', 'flagge'] }),
          L('Jasper hat mit deiner Beute die Geschütze neu gefüttert. Er sagt, sie treffen jetzt härter, als ihnen guttut.', 'gespraech', 0.5, { pick: ['festung', 'beute'] }),
        ],
        choices: [
          { t: 'Komme ich nicht zurück, gehört die Flotte der Stadt.', to: 'ernst', set: ['abschied', 'ernst'], mood: 'schmerz' },
          { t: 'Stell den Wein kalt. Ich komme zurück.', to: 'fest', set: ['abschied', 'fest'], mood: 'entschlossen' },
        ],
      },
      ernst: { lines: [L('Das nehme ich nicht zu Protokoll. Du hörst mich, {name}? Kein Protokoll.', 'schmerz', 0.4)], end: true },
      fest: { lines: [L('Den guten. Ich wusste doch, wofür ich ihn vor den Gesandten versteckt habe.', 'jubel', 0.5)], end: true },
    },
  },
  'a3_epilog:0': {
    start: 'heim',
    nodes: {
      heim: {
        lines: [
          L('Offiziell … ach, zum Kuckuck mit offiziell. Du lebst!', 'jubel', 0.9),
          L('Der Wein steht seit Tagen kalt. Ich habe jeden Abend nachgesehen, ob er noch da ist. Und ob du es bist.', 'hafen', 0.5, { pick: ['abschied', 'fest'] }),
          L('Ich habe nichts aufgeschrieben. Keine Zeile. Ich wusste, dass du kommst, und geschlafen habe ich trotzdem nicht.', 'schmerz', 0.4, { pick: ['abschied', 'ernst'] }),
          L('Auf Grünmarkt stehen Kerzen in den Ruinen. Für jedes Haus eine. Und eine für Schwarzbart.', 'schmerz', 0.3, { pick: ['motiv', 'schwur'] }),
          L('Im Ratssaal sitzen fünf Gesandte und schweigen. Keiner weiß, wem er jetzt drohen soll.', 'hochmut', 0.5, { pick: ['motiv', 'freiheit'] }),
          L('Das Lied über dich hat jetzt neunzehn Strophen. In der letzten bist du drei Meter groß.', 'jubel', 0.7, { pick: ['motiv', 'ruhm'] }),
          L('Da liegt sie also. Könige haben für sie gemordet, und jetzt gehört sie dir. Was soll mit ihr geschehen?', 'erstaunt', 0.6),
        ],
        choices: [
          { t: 'Ich trage sie. Jemand muss den Sturm halten.', to: 'tragen', set: ['krone', 'tragen'], mood: 'entschlossen' },
          { t: 'Sie geht in die Tiefe. Niemand soll sie tragen.', to: 'versenken', set: ['krone', 'versenken'], mood: 'hafen' },
          { t: 'Ein Splitter für jede Macht. Zusammen oder gar nicht.', to: 'teilen', set: ['krone', 'teilen'], mood: 'gespraech' },
        ],
      },
      tragen: {
        gift: 'krone',
        lines: [
          L('Dann verneige ich mich. Nur heute, gewöhn dich nicht daran.', 'erstaunt', 0.6),
          L('Und wenn sie dir je zu schwer wird: Meine Tür geht nach innen auf.', 'hafen', 0.3),
        ],
        next: 'fest',
      },
      versenken: {
        gift: 'krone',
        lines: [
          L('Dreißig Jahre Angst, und du wirfst sie über Bord wie einen gesprungenen Krug.', 'erstaunt', 0.7),
          L('Sieh aus dem Fenster. Das Wasser leuchtet. Ich glaube, es sagt danke.', 'hafen', 0.3),
        ],
        next: 'fest',
      },
      teilen: {
        gift: 'krone',
        lines: [
          L('Fünf Mächte, die einander brauchen. Das ist entweder der Frieden oder der längste Streit der Geschichte.', 'erstaunt', 0.7),
          L('Ich setze ein Protokoll auf. Diesmal ein ehrliches.', 'hafen', 0.4),
        ],
        next: 'fest',
      },
      fest: {
        lines: [
          L('Unten steht halb Ankerglück. Baldo zapft, und Grete tut, als hätte sie etwas im Auge.', 'jubel', 0.7),
          L('Geh zu ihnen, {name}. Die See wartet bis morgen. Sie hat noch nie jemanden verpasst.', 'hafen', 0.4),
        ],
        end: true,
      },
    },
  },

  // ================================================================== Nebenaufträge mit Wahl
  'muschelgold:1': {
    start: 'kiste',
    nodes: {
      kiste: {
        lines: [
          L('Und? Und? Sag nicht, es war eine Kiste voller Sand.', 'erstaunt', 0.7),
          L('Gold! Der Halunke hat gar nicht gelogen, er hat nur nicht bezahlt.', 'jubel', 0.9),
        ],
        choices: [
          { t: 'Halbe-halbe, wie abgemacht.', to: 'teilen', set: ['schatz', 'teilen'], mood: 'hafen' },
          { t: 'Deine Hälfte ist jetzt mein neues Segeltuch.', to: 'behalten', set: ['schatz', 'behalten'], mood: 'hochmut' },
        ],
      },
      teilen: { lines: [L('Abgemacht ist abgemacht! Dafür lege ich dir einen Kaperbrief dazu, den hat hier mal einer als Lesezeichen benutzt.', 'jubel', 0.7)], end: true },
      behalten: { lines: [L('So, so. Dann schreibe ich das an. Ich habe ein langes Gedächtnis und eine sehr harte Kreide.', 'grimmig', 0.5)], end: true },
    },
  },
  'glocke:1': {
    start: 'glocke',
    nodes: {
      glocke: {
        lines: [
          L('Stell sie dahin. Dreimal schlagen hieß: alle an Deck.', 'schmerz', 0.2),
          L('Ich war an Bord. Vor dem Ende bin ich gegangen. Schwarzbart hat mich nicht gehalten, er hat mir Zwieback mitgegeben.', 'schmerz', 0.3),
        ],
        choices: [
          { t: 'Warum bist du gegangen?', to: 'warum' },
          { t: 'Er hätte dich verstanden.', to: 'verstand', mood: 'schmerz' },
        ],
      },
      warum: { lines: [L('Weil ich müde war. Mehr ist da nicht. Man wird nicht feige, man wird müde.', 'erschoepft', 0.2)], next: 'wohin' },
      verstand: { lines: [L('Hat er. Das ist ja das Schlimme.', 'schmerz', 0.1)], next: 'wohin' },
      wohin: {
        lines: [L('Eine Glocke gehört auf ein Schiff. Oder dorthin, wo sie einer hört. Was meinst du?', 'gespraech', 0.3)],
        choices: [
          { t: 'Sie fährt mit mir.', to: 'schiff', set: ['glocke', 'schiff'], mood: 'entschlossen' },
          { t: 'Sie bleibt hier bei dir.', to: 'sven', set: ['glocke', 'sven'], mood: 'hafen' },
        ],
      },
      schiff: { lines: [L('Dann schlag sie einmal im Jahr. Für die, die nicht mehr an Deck gekommen sind.', 'hafen', 0.2)], end: true },
      sven: { lines: [L('Dann läute ich sie, wenn Sturm kommt. Vielleicht findet so einer heim, der müde ist.', 'hafen', 0.3)], end: true },
    },
  },
  'boot:1': {
    start: 'schild',
    nodes: {
      schild: {
        lines: [
          L('Das Namensschild. „Zweite Liebe“. Hauke hat es selbst gemalt, siehst du, das L ist schief.', 'schmerz', 0.3),
          L('Dreißig Jahre sage ich: Die See nimmt, die See gibt. Jetzt sag du mir, was sie genommen hat.', 'schmerz', 0.2),
        ],
        choices: [
          { t: 'Er lebte dort zwei Jahre. Und wartete auf ein Segel.', to: 'wahrheit', set: ['boot', 'wahrheit'], mood: 'schmerz' },
          { t: 'Es war der Sturm, Hinnerk. Es ging schnell.', to: 'trost', set: ['boot', 'trost'], mood: 'hafen' },
        ],
      },
      wahrheit: { lines: [L('Zwei Jahre … dann hat er gefischt. Und den Möwen Namen gegeben, ganz bestimmt. Danke, das ist mehr, als die See je gesagt hat.', 'schmerz', 0.3)], end: true },
      trost: { lines: [L('Du lügst schlecht, {name}. Aber du lügst freundlich. Das nehme ich mit nach Hause.', 'hafen', 0.3)], end: true },
    },
  },
};

/** Szene eines Schritts (null: gewöhnliches Gespräch mit Begrüßung und Abgabe) */
export const sceneOf = (quest: string, step: number): StoryScene | null => STORY_SCENES[`${quest}:${step}`] ?? null;

// ---------- Begrüßungen, die sich an die Geschichte erinnern (die letzte passende gilt, sonst die Sätze aus data/quests.ts) ----------

export interface MemoryGreeting { t: string; when: StoryCond }
export const MEMORY_GREETINGS: Readonly<Record<string, readonly MemoryGreeting[]>> = {
  gerstenkorn: [
    { t: 'Offiziell suchst du Schmuggler. Unter uns: Was macht die Karte?', when: { done: 'a1_karte', before: 'k2' } },
    { t: 'Ein Splitter liegt in meiner Schublade, zwischen Hundesteuer und Hochzeiten. Da sucht ihn keiner.', when: { done: 'k2', before: 'k4' } },
    { t: 'Drei Splitter. Die Kommode steht noch vor der Tür, falls du fragst.', when: { done: 'k4', before: 'k6' } },
    { t: 'Der Reif ist wieder da, wo er hingehört. Ich schlafe seitdem ohne Kommode.', when: { done: 'a3_festung', before: 'k7' } },
    { t: 'Offiziell müsste ich mich verneigen. Unter uns: Mein Rücken lässt grüßen.', when: { pick: ['krone', 'tragen'] } },
    { t: 'Das Wasser hat heute Nacht wieder geleuchtet. Ich habe es nicht zu Protokoll genommen. Ich habe nur zugesehen.', when: { pick: ['krone', 'versenken'] } },
    { t: 'Fünf Splitter, fünf Mächte, dreizehn Sitzungen. Sie streiten wunderbar. Kein einziger Schuss.', when: { pick: ['krone', 'teilen'] } },
  ],
  ilse: [
    { t: 'Karte trocken? Klinge scharf? Dann steh nicht herum.', when: { done: 'a1_karte', before: 'k2' } },
    { t: 'Nebel im Norden. Lampen putzen, Mund halten, hinhören.', when: { done: 'k2', before: 'k4' } },
    { t: 'Feuer, dann Sturm. In der Reihenfolge.', when: { done: 'k4', before: 'k6' } },
    { t: 'Kein Sturm mehr am Gürtel. Die Möwen sind verwirrt. Ich auch.', when: { done: 'k6', before: 'k7' } },
    { t: 'Du bist wieder da. Gut. Mehr sage ich dazu nicht.', when: { done: 'k7' } },
  ],
  wirt: [
    { t: 'Setz dich! Seit deiner Prise will jeder hier ein Kaperheld sein. Bis zur dritten Runde jedenfalls.', when: { done: 'a1_prise', before: 'k2' } },
    { t: 'Halbe-halbe-Kapitän! Der Platz am Ofen ist deiner, solange ich stehe.', when: { pick: ['schatz', 'teilen'] } },
    { t: 'Ah, mein teuerstes Segeltuch. Die Kreide steht noch, falls du fragst.', when: { pick: ['schatz', 'behalten'] } },
    { t: 'Die Fischer fahren wieder hinaus. Das Licht macht ihnen keine Angst mehr, sagen sie. Bei drei Krügen glaube ich ihnen.', when: { done: 'a2_leuchten', before: 'k7' } },
    { t: 'Der Milchtrinker ist zurück beim Bier. Über seine Krüge lachst du mir aber nicht mehr, ja?', when: { done: 'a2_leuchten', before: 'k7', pick: ['baldo', 'spott'] } },
    { t: 'Du hast mir geglaubt, als alle anderen gelacht haben. Das vergisst ein Wirt nicht. Setz dich!', when: { done: 'a2_leuchten', before: 'k7', pick: ['baldo', 'ernst'] } },
    { t: 'Das Lied! Kennst du die siebzehnte Strophe? Die habe ich gedichtet, sie reimt sich fast.', when: { done: 'a3_epilog' } },
  ],
  grete: [
    { t: 'Sitzt das Erbstück? Wenn es drückt, liegt es an dir.', when: { done: 'a2_erbe' } },
    { t: 'Ich hatte etwas im Auge. An dem Abend. Merk dir das.', when: { done: 'a3_epilog' } },
  ],
  ilyas: [
    { t: 'Der Stahl trägt dich gut. Oder du ihn. Beides ist richtig.', when: { done: 'a2_erbe' } },
    { t: 'Du klingst leiser als früher. Der Schrein hört dich dafür besser.', when: { done: 'steine' } },
  ],
  hinnerk: [
    { t: 'Na, Treibgut? Aus dem Sand gezogen und schon mit Karte unterwegs. Die See hat Geschmack.', when: { done: 'a1_karte', before: 'k7' } },
    { t: 'Das Schild hängt über meiner Tür. Hauke hätte gesagt, es hängt schief. Es hängt auch schief.', when: { done: 'boot' } },
  ],
  bodo: [{ t: 'Klong! Siehst du den blauen Nagel da oben? Grete war dreimal hier und hat so getan, als sucht sie eine Zange.', when: { done: 'glut' } }],
  konrad: [{ t: 'Schultern locker! … Sind sie ja. Na dann, weitermachen.', when: { done: 'lektion' } }],
  mara: [{ t: 'Pfefferheld! Alles frisch, alles scharf, und für dich extra zerstoßen.', when: { done: 'pfeffer' } }],
  jasper: [{ t: 'Na, wie fährt sich Sturmeiche? Wie ein Rückgrat mit Segeln, sag ich doch.', when: { done: 'kielholz' } }],
  sven: [
    { t: 'Du trägst ihre Glocke. Ich habe sie gehört, bei Nordwind. Vielleicht.', when: { pick: ['glocke', 'schiff'] } },
    { t: 'Drei Schläge, gestern. Ein Kutter hat heimgefunden. Mehr will ich nicht.', when: { pick: ['glocke', 'sven'] } },
  ],
  fenna: [{ t: 'Freie Fahrt für die zweitbeste Hand am Ruder! Die beste bin ich.', when: { done: 'faehre' } }],
  toni: [{ t: 'Schsch! Alles gut, Berta schläft. Seit dir schläft sie durch.', when: { done: 'pluenderer' } }],
  wanda: [{ t: 'Großvater erzählt jetzt eine neue Geschichte. Von dir. Er macht dich darin etwas älter.', when: { done: 'ruinen' } }],
  kiri: [{ t: 'Hör mal! Die große Muschel sagt deinen Namen. Oder „Fisch“, das klingt ähnlich.', when: { done: 'muscheln' } }],
};
