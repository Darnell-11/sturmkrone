// Update 6.0 · Ratschläge auf den Ladebildern (Boot-Lader und Pergament im Welt-Lader). Jeder Satz beschreibt eine Regel, die im Spiel wirklich gilt;
// Tasten stehen nur bei festen Vorgaben im Text, weil Spieler ihre Belegung ändern können.
export interface LoadingTip { head: string; text: string }

export const LOADING_TIPS: readonly LoadingTip[] = [
  { head: 'Schwerer Hieb', text: 'Halte den schweren Angriff gedrückt – aufgeladen trifft er mit voller Wucht.' },
  { head: 'Rolle zur rechten Zeit', text: 'Eine Rolle macht dich kurz unverwundbar. Gedrückt während eines Schlags, folgt sie direkt danach.' },
  { head: 'Breitseite', text: 'Deine Geschütze treffen alles, was im leuchtenden Fächer neben dem Schiff liegt.' },
  { head: 'Enterhaken bereit', text: 'Schwer angeschlagene Schiffe kannst du entern. An Deck entscheidet die Klinge über die Beute.' },
  { head: 'Mann über den Lecks', text: 'Volltreffer unter der Wasserlinie schlagen Lecks. Zimmerleute flicken sie, während die Pumpen lenzen.' },
  { head: 'Ruhe nach dem Gefecht', text: 'Zehn Sekunden nach dem letzten Schuss beginnt die Mannschaft wieder mit der Feld-Reparatur.' },
  { head: 'Alle Mann an die Brassen', text: 'Mehr Hände in der Takelage bringen das Schiff schneller auf Fahrt und durch die Wende.' },
  { head: 'Gute Laune an Bord', text: 'Rum und Proviant halten die Moral hoch. Eine frohe Mannschaft lädt schneller nach und flickt zügiger.' },
  { head: 'Verwundete', text: 'Verwundete erholen sich mit der Zeit. Ein Verband bringt Offiziere sofort wieder auf die Beine.' },
  { head: 'Offiziere', text: 'Ein Offizier wirkt am stärksten auf dem Posten, für den er geboren ist. Manche Paare spornen sich gegenseitig an.' },
  { head: 'Orkan', text: 'Im Sturm sind die Wellen höher – und die Beute fetter.' },
  { head: 'Gerüchte', text: 'In Tavernen hört man von Schätzen, Legenden und Männern, die eine Heuer suchen.' },
  { head: 'Klassenbaum', text: 'Jede Stufe bringt einen Punkt für deinen Klassenbaum. Sechs Knoten weiter wartet die nächste Form.' },
  { head: 'Ansehen', text: 'Jede Macht merkt sich deine Taten. Gutes Ansehen senkt Preise, schlechtes sperrt Häfen.' },
];
