// Update 6.0 · Wohin führt der verfolgte Auftrag? EINE Tabelle für alle Schrittarten: Kompass, Minikarte, Insel- und Weltkarte, Leuchtsäule und
// Auftragszeile fragen dieselbe Funktion. Rein (kein three.js): die Lage der Dinge kommt über `GoalWorld`. Bewegte Ziele (Geisterschiff, Beute,
// Figuren, das eigene Schiff) werden bei jeder Abfrage frisch gelesen, die Marke wandert also mit. Der eigene Wegpunkt des Spielers
// (ui/map/waypoint.ts) ist ein getrenntes Feld und wird hier nie angefasst.
import type { QuestStep } from '../data/quests';
import { HARBOR_MASTER_ID, OFFICER_ID } from '../data/storyScenes';

export interface GoalSpot { x: number; z: number; name?: string; /** Radius des Orts (Insel, Gebiet) */ r?: number }
export interface StoryGoal {
  x: number;
  z: number;
  /** Beschriftung der Marke („Baldo Kessel“, „Geisterschiff“); fehlt sie, gilt der Titel des Auftrags */
  name?: string;
  /** so nah am Ziel ist es erreicht: die Marke verschwindet (0 = nie, der Schritt endet mit der Ankunft) */
  reach: number;
  /** Radius des Orts für die Leuchtsäule */
  r: number;
}

/** Was die Ziel-Rechnung von der Welt weiß (jede Methode darf `null` liefern: dann greift der nächste sinnvolle Ort) */
export interface GoalWorld {
  pos: { x: number; z: number };
  island(id: string): GoalSpot | null;
  /** Bewohner der Stadt (echte Lage der Figur) oder der Dörfer (ihre Insel) */
  npc(id: string): GoalSpot | null;
  /** Holzstand des Hafenmeisters am Hauptsteg */
  harborMaster(): GoalSpot | null;
  /** das eigene Schiff (Kartentisch, Offizier an Deck) */
  ownShip(): GoalSpot | null;
  /** Offizier an Deck, der gerade spricht */
  officer(): GoalSpot | null;
  nearestFoe(): GoalSpot | null;
  nearestCamp(): GoalSpot | null;
  castaway(): GoalSpot | null;
  /** leuchtendes Wasser: das nächste Gebiet oder der Platz der Geschichte */
  glow(): GoalSpot | null;
  /** Geisterschiff auf See */
  ghost(): GoalSpot | null;
  /** nächster bereiter Insel-Überfall (die der Geschichte zuerst) */
  outpost(): GoalSpot | null;
  /** nächste offene Festung */
  fortress(): GoalSpot | null;
  /** Festung, über die noch zu entscheiden ist */
  verdict(): GoalSpot | null;
  lair(): GoalSpot;
  tutorial(act: string): GoalSpot | null;
  war(kind: 'war' | 'liberate' | 'flagship'): GoalSpot | null;
}

/** Heimatgewässer der Geisterschiffe (Region `nebel`) – so weit draußen, wie sie erscheinen */
export const GHOST_WATERS = { island: 'nebelhafen', name: 'Nebelarchipel' } as const;

const HOME = 'ankerglueck';
const goal = (s: GoalSpot | null, name?: string, reach = 0): StoryGoal | null => (s ? { x: s.x, z: s.z, name: name ?? s.name, reach, r: s.r ?? 12 } : null);

/** Ziel eines Schritts; `null` nur, wenn die Welt den Ort wirklich nicht kennt (kein Kriegseinsatz, kein Schiffbrüchiger in Sicht) */
export function goalOf(step: QuestStep, w: GoalWorld): StoryGoal | null {
  const home = () => w.island(HOME);
  switch (step.type) {
    case 'talk': {
      if (step.npc === HARBOR_MASTER_ID) return goal(w.harborMaster() ?? home(), undefined, 2.6);
      // solange der Offizier unter Deck ist, wartet er am Kartentisch (dort beginnt dasselbe Gespräch)
      if (step.npc === OFFICER_ID) return goal(w.officer(), undefined, 2.2) ?? goal(w.ownShip(), 'Kartentisch in deiner Kajüte', 4);
      return goal(w.npc(step.npc) ?? home(), undefined, 2.4);
    }
    case 'goto': return goal(w.island(step.island));
    case 'clear': case 'treasure': { const s = w.island(step.island); return goal(s, undefined, s?.r ?? 0); }
    case 'sink': case 'board': return goal(w.nearestFoe());
    case 'rescue': return goal(w.castaway(), 'Schiffbrüchige');
    case 'slay': return goal(w.lair(), 'Schlund');
    case 'kill': { const s = w.nearestCamp(); return goal(s, undefined, s?.r ?? 0); }
    case 'act': return goal(w.tutorial(step.act));
    case 'pledge': return goal(w.npc('gerstenkorn') ?? home());
    case 'war': return goal(w.war('war'));
    case 'liberate': return goal(w.war('liberate'));
    case 'flagship': return goal(w.war('flagship'));
    case 'kaiser': return step.kaiser ? goal(w.island(step.kaiser)) : null;
    case 'horizon': {
      const d = Math.hypot(w.pos.x, w.pos.z) || 1, k = (step.dist + 300) / d;
      return { x: w.pos.x * k, z: w.pos.z * k, reach: 0, r: 12 };
    }
    case 'level': return null;
    // Dienstakten liegen auf Baldos Tisch; wer mehr Offiziere braucht, bricht dort weitere Siegel
    case 'seal': case 'officer': return goal(w.npc('wirt') ?? home(), 'Dienstakten im Schwarzen Anker', 2.4);
    case 'ship': return goal(w.harborMaster() ?? home(), undefined, 2.6);
    case 'escort': case 'expedition': return goal(w.ownShip() ?? home(), 'Kartentisch in deiner Kajüte', 4);
    // das Erbstück legt man im Ausrüstungsfenster an; bis dahin zeigt die Marke, wer es geschmiedet hat
    case 'wear': return goal(w.npc('grete') ?? home(), undefined, 2.4);
    case 'glow': return goal(w.glow(), 'Leuchtendes Wasser');
    case 'ghost': return goal(w.ghost(), 'Geisterschiff') ?? goal(w.island(GHOST_WATERS.island), GHOST_WATERS.name);
    case 'outpost': { const s = w.outpost(); return goal(s, undefined, s?.r ?? 0); }
    case 'fortress': { const s = w.fortress(); return goal(s, undefined, s?.r ?? 0); }
    case 'verdict': return goal(w.verdict() ?? w.fortress());
  }
}

/** Ist die Spielfigur angekommen? Dann übernehmen Kontext-Taste, Feindzeichen und Grabstelle, die Marke verschwindet. */
export const goalReached = (g: StoryGoal, pos: { x: number; z: number }): boolean => g.reach > 0 && Math.hypot(g.x - pos.x, g.z - pos.z) < g.reach;

/** Ankündigung nach einem Gespräch: wie weit und wohin („Nebelhafen, 1,2 sm nach Norden“) */
const WIND = ['Norden', 'Nordwesten', 'Westen', 'Südwesten', 'Süden', 'Südosten', 'Osten', 'Nordosten'] as const;
/** Himmelsrichtung eines Ziels (+z = Norden, −x = Osten wie auf den Karten) */
export const headingWord = (dx: number, dz: number): string => WIND[(Math.round(Math.atan2(dx, dz) / (Math.PI / 4)) + 8) % 8];
