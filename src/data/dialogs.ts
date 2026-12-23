// Gespräche: je Person eine Liste von Themen (Auswahl im Hauptmenü des Gesprächs) und Knoten mit Antworten.
// Neues Gespräch = neuer Eintrag hier. Aufträge, Laden und Begrüßung kommen aus data/quests.ts (TownNpcDef) und story/dialog.ts, die Szenen der
// Hauptgeschichte aus data/storyScenes.ts. 6.0: Themen kennen den Stand der Geschichte (`when`), Knoten tragen eine Miene.
import type { StoryCond } from '../story/storyState';
import type { ExpressionId } from './characterRig';

export interface DChoice {
  /** Text der Antwort */
  t: string;
  /** Knoten, zu dem sie führt; 'menu' = zurück zur Auswahl, 'bye' = Gespräch beenden */
  to: string;
}

export interface DNode {
  /** Zeilen der Person, nacheinander angezeigt (höchstens drei kurze Sätze je Zeile) */
  text: string[];
  mood?: ExpressionId;
  /** Antworten; fehlen sie, geht es zurück zur Auswahl */
  choices?: DChoice[];
}

export interface DTopic {
  t: string;
  to: string;
  /** nur, solange die Bedingung gilt */
  when?: StoryCond;
}

export interface NpcTalk {
  /** Themen im Hauptmenü des Gesprächs: Text und Startknoten */
  topics: DTopic[];
  nodes: Record<string, DNode>;
}

export const TALKS: Record<string, NpcTalk> = {
  ilse: {
    topics: [
      { t: 'Wie steht es um die Bernsteinsee?', to: 'see', when: { before: 'k4' } },
      { t: 'Was weißt du über die Sturmkrone?', to: 'krone', when: { before: 'k7' } },
      { t: 'Kanntest du Schwarzbart?', to: 'bart', when: { done: 'a1_karte' } },
    ],
    nodes: {
      see: { text: ['Unruhig. Plünderer an den Riffen, Kriegsschiffe an den Häfen. Dazwischen Händler, die um ihr Leben rudern.'], mood: 'grimmig', choices: [{ t: 'Wo ist es am schlimmsten?', to: 'see2' }, { t: 'Das reicht mir.', to: 'menu' }] },
      see2: { text: ['Rabenriff und Bernsteinbucht. Grete drüben hat Ärger damit. Frag sie, bevor sie selbst hinfährt.'], mood: 'kampf' },
      krone: { text: ['Ein Märchen, sagen die einen. Der Ursprung allen Fajis, sagen die anderen.', 'Ich sage: Wer sie sucht, braucht ein gutes Schiff. Und bessere Freunde.'], mood: 'gespraech', choices: [{ t: 'Und du? Glaubst du daran?', to: 'krone2' }, { t: 'Verstehe.', to: 'menu' }] },
      krone2: { text: ['Vierzig Jahre Hafen. Ich glaube an das, was ins Wasser fällt und nicht wieder auftaucht. Bei der Krone war das oft.'], mood: 'schmerz' },
      bart: { text: ['Er legte immer zu schnell an. Jedes Mal eine Planke. Jedes Mal hat er sie bezahlt.'], mood: 'hafen', choices: [{ t: 'Du vermisst ihn.', to: 'bart2' }, { t: 'Ich passe auf deinen Steg auf.', to: 'bart3' }] },
      bart2: { text: ['Ich vermisse die Planken. Nächste Frage.'], mood: 'schmerz' },
      bart3: { text: ['Das hat er auch gesagt.'], mood: 'hafen' },
    },
  },
  wirt: {
    topics: [
      { t: 'Gibt es Gerüchte?', to: 'geruecht', when: { before: 'a2_leuchten' } },
      { t: 'Fährt das Geisterschiff noch?', to: 'geist', when: { done: 'a2_leuchten' } },
      { t: 'Wer sitzt da in der Ecke?', to: 'ecke', when: { done: 'a1_prise' } },
    ],
    nodes: {
      geruecht: { text: ['Gerüchte? Der da hinten schwört, im Nebel fahre ein Schiff ohne Mannschaft. Er hat es beim zweiten Krug erzählt, nicht beim achten!'], mood: 'erstaunt', choices: [{ t: 'Wo war das?', to: 'geruecht2' }, { t: 'Betrunkenes Gerede.', to: 'geruecht3' }] },
      geruecht2: { text: ['Weit im Norden, wo der Nebel dicker ist als meine Suppe. Und meine Suppe ist sehr dick, da steht der Löffel.'], mood: 'gespraech' },
      geruecht3: { text: ['Kann sein. Aber er hat bar bezahlt. Das tun nur Leute, die wirklich Angst haben.'], mood: 'grimmig' },
      geist: { text: ['Eins hast du versenkt. Der Nebel hat aber mehr davon, sagen die Fischer. Nachts, zwischen neun und fünf, und immer Laternen an.'], mood: 'kampf', choices: [{ t: 'Was haben sie an Bord?', to: 'geist2' }, { t: 'Dann putze ich meine Kanonen.', to: 'menu' }] },
      geist2: { text: ['Alte Siegel und alten Kummer. Für das eine zahlen Sammler, für das andere zahle ich zwei Krüge.'], mood: 'gespraech' },
      ecke: { text: ['Leute ohne Schiff. Köchinnen, Kanoniere, einer behauptet, er sei Arzt. Ihre Akten liegen bei mir unter Siegel.'], mood: 'gespraech', choices: [{ t: 'Warum unter Siegel?', to: 'ecke2' }, { t: 'Zeig mir die Akten später.', to: 'menu' }] },
      ecke2: { text: ['Weil jeder eine zweite Chance verdient. Und weil ein Siegel zwei Krüge teurer aussieht.'], mood: 'jubel' },
    },
  },
  grete: {
    topics: [
      { t: 'Warum bist du Schmiedin geworden?', to: 'warum' },
      { t: 'Was hältst du von Bodo?', to: 'bodo' },
    ],
    nodes: {
      warum: { text: ['Mein Vater hat Anker geschmiedet. Ich wollte etwas, das schneidet.'], mood: 'grimmig', choices: [{ t: 'Und? Zufrieden?', to: 'warum2' }, { t: 'Passt zu dir.', to: 'menu' }] },
      warum2: { text: ['Wenn das Eisen singt, beim Abschrecken: ja. Schöneres habe ich nie gehört.'], mood: 'hafen' },
      bodo: { text: ['Laut. Unordentlich. Hämmert, als schulde ihm der Amboss Geld.'], mood: 'grimmig', choices: [{ t: 'Also ein guter Schmied?', to: 'bodo2' }, { t: 'Ich sage ihm nichts.', to: 'menu' }] },
      bodo2: { text: ['Der zweitbeste. Sag ihm das, und du kaufst deine Nägel woanders.'], mood: 'hafen' },
    },
  },
  mara: {
    topics: [{ t: 'Was empfiehlst du?', to: 'tipp' }],
    nodes: {
      tipp: { text: ['Zwieback hält ewig, Honig noch länger, und beides zusammen hält dich! Nimm mehr mit, als du denkst. Die See ist größer als jeder Einkaufszettel.'], mood: 'jubel', choices: [{ t: 'Und was isst du selbst?', to: 'tipp2' }, { t: 'Verstanden.', to: 'menu' }] },
      tipp2: { text: ['Oles Fischsuppe. Mit meinem Pfeffer, sonst schmeckt sie nach Ole.'], mood: 'gespraech' },
    },
  },
  ilyas: {
    topics: [{ t: 'Was ist Faji eigentlich?', to: 'faji' }],
    nodes: {
      faji: { text: ['Keine Waffe. Es ist die Art, wie du die Welt ansiehst, und wie sie zurückschaut.'], mood: 'gespraech', choices: [{ t: 'Und woher kommt es?', to: 'faji2' }, { t: 'Das klingt schwer.', to: 'faji3' }] },
      faji2: { text: ['Aus der Tiefe, sagen die Alten. Als die Krone noch ganz war, atmete die See durch sie. Seit sie zerbrach, atmet sie durch uns.'], mood: 'erstaunt' },
      faji3: { text: ['Atmen ist auch schwer, wenn man darüber nachdenkt.'], mood: 'hafen' },
    },
  },
  jasper: {
    topics: [{ t: 'Wie wird ein Schiff besser?', to: 'schiff' }],
    nodes: {
      schiff: { text: ['Erst der Rumpf, dann die Kanonen, zuletzt die Segel! Umgekehrt fährst du schneller. Zum Grund.'], mood: 'jubel', choices: [{ t: 'Welches war dein bestes?', to: 'schiff2' }, { t: 'Gute Reihenfolge.', to: 'menu' }] },
      schiff2: { text: ['Das nächste! Das ist wie mit Pfannkuchen, der erste klebt immer am Boden.'], mood: 'jubel' },
    },
  },
  hinnerk: {
    topics: [{ t: 'Wie hast du mich gefunden?', to: 'fund' }],
    nodes: {
      fund: { text: ['Ich wollte Treibholz holen. Du lagst daneben und hast gehustet. Holz hustet nicht.'], mood: 'hafen', choices: [{ t: 'Danke, Hinnerk.', to: 'fund2' }, { t: 'Hast du noch jemanden gesehen?', to: 'fund3' }] },
      fund2: { text: ['Bedank dich bei der Flut. Die hatte es eilig, dich loszuwerden.'], mood: 'jubel' },
      fund3: { text: ['Nein. Nur einen Hut, schwarz, mit einer Feder. Den hat sie wieder mitgenommen. Den wollte sie behalten.'], mood: 'schmerz' },
    },
  },
  bodo: {
    topics: [{ t: 'Woran arbeitest du?', to: 'werk' }],
    nodes: {
      werk: { text: ['Klong! An einem Nagel. Lach nicht! Ohne Nagel kein Brett, ohne Brett kein Schiff, ohne Schiff kein Kapitän. Klong!'], mood: 'entschlossen', choices: [{ t: 'Also hängt alles an dir?', to: 'werk2' }, { t: 'Ich lache nicht.', to: 'menu' }] },
      werk2: { text: ['Endlich sagt es mal einer! Klong! Sag es bitte auch Grete, aber sag es laut!'], mood: 'jubel' },
    },
  },
  konrad: {
    topics: [{ t: 'Hast du noch einen Rat?', to: 'rat' }],
    nodes: {
      rat: { text: ['Drei! Erstens: Atmen! Zweitens: Ausweichen kostet weniger als Heilen! Drittens habe ich vergessen, also atmen!'], mood: 'kampf', choices: [{ t: 'Wo hast du gedient?', to: 'rat2' }, { t: 'Jawohl!', to: 'menu' }] },
      rat2: { text: ['Überall, wo es laut war. Darum rede ich so. Nachts, wenn es still ist, übe ich das Flüstern.'], mood: 'schmerz' },
    },
  },
  gerstenkorn: {
    topics: [
      { t: 'Wer sind die fünf Gesandten?', to: 'fuenf', when: { before: 'k7' } },
      { t: 'Wie regiert man eine Stadt wie diese?', to: 'stadt' },
    ],
    nodes: {
      fuenf: { text: ['Offiziell geschätzte Gäste. Unter uns: Fünf Leute, die sich gegenseitig in den Tee schauen, bevor sie trinken.'], mood: 'hochmut', choices: [{ t: 'Und wem traust du?', to: 'fuenf2' }, { t: 'Ich werde vorsichtig sein.', to: 'menu' }] },
      fuenf2: { text: ['Dem Tee. Den koche ich selbst.'], mood: 'hafen' },
      stadt: { text: ['Man hört zu, nickt und vergisst das Richtige. Neun von zehn Streitfällen sterben in meiner Ablage eines friedlichen Todes.'], mood: 'gespraech' },
    },
  },
  ole: {
    topics: [{ t: 'Beißen die Fische?', to: 'fisch' }],
    nodes: {
      fisch: { text: ['Heute? Schlecht. Seit am Riff die falschen Leute liegen, traut sich kein Schwarm mehr in die Bucht.'], mood: 'schmerz', choices: [{ t: 'Ich kümmere mich darum.', to: 'fisch2' }, { t: 'Pech.', to: 'menu' }] },
      fisch2: { text: ['Du? Na, wenn du sie vertreibst, bekommst du den ersten Fang. Versprochen. Den zweiten auch, der erste ist meistens klein.'], mood: 'hafen' },
    },
  },
  wanda: {
    topics: [{ t: 'Wie ist das Leben in Weidenbrück?', to: 'leben' }],
    nodes: {
      leben: { text: ['Still. Die Felder geben, was sie geben, und abends sitzen wir alle an einem Tisch. Manchmal bringt ein Schiff Neuigkeiten.'], mood: 'hafen', choices: [{ t: 'Welche Neuigkeiten?', to: 'neu' }, { t: 'Klingt friedlich.', to: 'menu' }] },
      neu: { text: ['Von Säulen im Meer, weit im Norden. Mein Großvater richtet sich dann im Bett auf und sagt: Da war ich!'], mood: 'gespraech' },
    },
  },
  toni: {
    topics: [{ t: 'Alles in Ordnung bei den Schafen?', to: 'schafe' }],
    nodes: {
      schafe: { text: ['Schsch! Die Schafe schon. Aber gestern Nacht hat es geknackt. Zweimal!'], mood: 'erstaunt', choices: [{ t: 'Vielleicht ein Ast?', to: 'schafe2' }, { t: 'Pass auf dich auf.', to: 'menu' }] },
      schafe2: { text: ['Ein Ast. Ja. Ein Ast mit Stiefeln und einem Säbel.'], mood: 'schmerz' },
    },
  },
  kiri: {
    topics: [{ t: 'Was machst du hier am Strand?', to: 'strand' }],
    nodes: {
      strand: { text: ['Muscheln fragen! Die schönen gehen an Mara, die klugen behalte ich. Die hier zum Beispiel weiß, wann Flut ist.'], mood: 'jubel', choices: [{ t: 'Und was weiß sie über mich?', to: 'strand2' }, { t: 'Grüß sie von mir.', to: 'menu' }] },
      strand2: { text: ['Sie sagt … rausch. Das heißt entweder „Glück“ oder „Welle“.'], mood: 'erstaunt' },
    },
  },
  sven: {
    topics: [{ t: 'Warum lebt hier jemand?', to: 'klippe' }],
    nodes: {
      klippe: { text: ['Weil hier niemand fragt.', 'Bis heute.'], mood: 'grimmig', choices: [{ t: 'Du warst auf einem Schiff.', to: 'klippe2' }, { t: 'Dann frage ich nicht weiter.', to: 'menu' }] },
      klippe2: { text: ['Auf einem schwarzen. Lange her. Geh jetzt, der Wind dreht.'], mood: 'schmerz' },
    },
  },
  fenna: {
    topics: [{ t: 'Fährst du Leute übers Wasser?', to: 'faehre' }],
    nodes: {
      faehre: { text: ['Jeden, der bezahlt. Und jeden, der gut lügt, warum er nicht bezahlen kann.'], mood: 'jubel', choices: [{ t: 'Welche war die beste Lüge?', to: 'faehre2' }, { t: 'Ich habe selbst ein Schiff.', to: 'faehre3' }] },
      faehre2: { text: ['Einer sagte, er sei ein Prinz und sein Geld sei noch schwimmen. Am nächsten Tag kam es tatsächlich angeschwommen.'], mood: 'gespraech' },
      faehre3: { text: ['Das sehe ich. Schönes Ding. Wer lenkt es, wenn du gerade gut aussiehst?'], mood: 'hochmut' },
    },
  },
};
