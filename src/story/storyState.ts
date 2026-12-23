// Update 6.0 · Gedächtnis der Geschichte (`progress.story`): was der Spieler in Gesprächen entschieden hat, welche Geschenke der Geschichte schon
// übergeben sind und welche Kapitel beim Einordnen alter Spielstände übersprungen wurden. Reine, JSON-taugliche Daten und Regeln (ohne three.js).
import { STORY_CHAIN } from '../data/storyActs';

/** Merker der Gespräche und ihre erlaubten Werte (Unbekanntes fällt beim Laden weg) */
export const STORY_PICKS = {
  /** Akt I: wozu die Krone (Gerstenkorn) */
  motiv: ['schwur', 'freiheit', 'ruhm'],
  /** Akt I: wie man Ilse antwortet */
  ilse: ['eilig', 'ruhig'],
  /** Akt I: die Gefangenen der ersten Prise (Baldo) */
  gefangene: ['frei', 'geld', 'crew'],
  /** Akt I: Ton gegenüber den Offizieren */
  fuehrung: ['fuersorge', 'strenge', 'zuversicht'],
  /** Akt I: Name der geschenkten Schaluppe */
  schiff: ['gruenmarkt', 'gruss', 'moewentrotz'],
  /** Akt II: Antwort an Baldo über das Geisterschiff */
  baldo: ['spott', 'ernst'],
  /** Akt II: was die Mannschaft in der leuchtenden Nacht hört */
  furcht: ['ehrlich', 'scherz', 'befehl'],
  /** Akt II: das Erbstück aus Gretes Schmiede */
  erbstueck: ['hut', 'schultern', 'maske'],
  /** Akt III: Festung geplündert oder Flagge gehisst (setzt der Raid, nicht das Gespräch) */
  festung: ['flagge', 'beute'],
  /** Akt III: Abschied vor der letzten Fahrt */
  abschied: ['ernst', 'fest'],
  /** Akt III: was mit der Sturmkrone geschieht */
  krone: ['tragen', 'versenken', 'teilen'],
  /** Nebenauftrag: Glocke der Schwarzen Krone */
  glocke: ['schiff', 'sven'],
  /** Nebenauftrag: Hinnerks zweites Boot */
  boot: ['wahrheit', 'trost'],
  /** Nebenauftrag: Baldos Schatzkarte */
  schatz: ['teilen', 'behalten'],
} as const;
export type StoryKey = keyof typeof STORY_PICKS;

/** Geschenke der Geschichte (jedes genau einmal je Spielstand) */
export type StoryGift = 'schaluppe' | 'erbstueck' | 'krone';

export interface StoryState {
  v: 1;
  picks: Partial<Record<StoryKey, string>>;
  gifts: string[];
  /** Kapitel, die beim Einordnen eines alten Stands als erledigt gelten (ohne Lohn) */
  skipped: string[];
  /** Rückblick für eingeordnete Stände steht noch aus */
  recap: boolean;
}

export const emptyStory = (): StoryState => ({ v: 1, picks: {}, gifts: [], skipped: [], recap: false });

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const strings = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length < 40))].slice(0, max) : []);

/** Fremdes oder kaputtes Feld säubern */
export function cleanStory(raw: unknown): StoryState {
  const out = emptyStory();
  if (!isRec(raw)) return out;
  if (isRec(raw.picks)) {
    for (const k of Object.keys(STORY_PICKS) as StoryKey[]) {
      const v = raw.picks[k];
      if (typeof v === 'string' && (STORY_PICKS[k] as readonly string[]).includes(v)) out.picks[k] = v;
    }
  }
  out.gifts = strings(raw.gifts, 12);
  out.skipped = strings(raw.skipped, 40);
  out.recap = raw.recap === true;
  return out;
}

// ---------- Bedingungen für Zeilen, Antworten und Begrüßungen ----------

export interface StoryCond {
  /** dieser Auftrag ist erledigt */
  done?: string;
  /** dieser Auftrag ist noch nicht erledigt */
  before?: string;
  /** Merker trägt diesen Wert */
  pick?: readonly [StoryKey, string];
  /** Merker ist noch nicht gesetzt (eingeordnete alte Stände) */
  unset?: StoryKey;
  /** Rolle des Offiziers, der gerade spricht */
  role?: string;
}
/** Was Gespräche über den Stand wissen */
export interface StoryFacts { done(id: string): boolean; pick(key: StoryKey): string | undefined; role?: string }

export function condOk(c: StoryCond | undefined, f: StoryFacts): boolean {
  if (!c) return true;
  if (c.done && !f.done(c.done)) return false;
  if (c.before && f.done(c.before)) return false;
  if (c.pick && f.pick(c.pick[0]) !== c.pick[1]) return false;
  if (c.unset && f.pick(c.unset) !== undefined) return false;
  if (c.role && f.role !== c.role) return false;
  return true;
}

export const storyFacts = (p: { done: readonly string[]; story?: StoryState }): StoryFacts => ({
  done: (id) => p.done.includes(id),
  pick: (k) => p.story?.picks[k],
});

/** Platzhalter `{name}`, `{schiff}` … einsetzen; Unbekanntes bleibt stehen (ein Test sucht danach) */
export const fillText = (t: string, vars: Readonly<Record<string, string>>): string => t.replace(/\{([a-z]+)\}/g, (m, k: string) => vars[k] ?? m);

// ---------- Alte Spielstände einordnen ----------

interface PlaceProgress { quests: { id: string; step: number; count: number }[]; done: string[]; story?: StoryState }

/** Schritt-Nummern von Kapitel 2 bis 5.0b (Entern, Sturmzahn, Rückkehr) → jetzt (Sturmzahn, Rückkehr) */
const K2_OLD_STEPS = 3;

/**
 * Einen Stand von vor Update 6.0 (ohne `progress.story`) in die drei Akte einordnen. Das weiteste erledigte oder laufende Kapitel bestimmt den Ort:
 * alles davor gilt als erledigt (ohne Lohn, denn den gab es dafür nie), das laufende Kapitel läuft an derselben Stelle weiter, alles danach folgt
 * von selbst. Nichts Erledigtes wird wieder geöffnet, kein Lohn zweimal gezahlt. Rein, verändert `p`.
 */
export function placeStory(p: PlaceProgress): StoryState {
  const st = emptyStory();
  p.story = st;
  // Kapitel 2 begann früher mit dem Entern: das ist jetzt ein eigenes Kapitel
  const k2 = p.quests.find((q) => q.id === 'k2');
  if (k2 && !p.done.includes('k2')) {
    if (k2.step <= 0) {
      p.quests = p.quests.filter((q) => q !== k2);
      if (!p.done.includes('a1_prise') && !p.quests.some((q) => q.id === 'a1_prise')) p.quests.push({ id: 'a1_prise', step: 0, count: 0 });
    } else k2.step = Math.min(K2_OLD_STEPS, k2.step) - 1;
  }
  let at = -1;
  STORY_CHAIN.forEach((id, i) => { if (p.done.includes(id) || p.quests.some((q) => q.id === id)) at = i; });
  if (at < 0) return st;
  for (let i = 0; i < at; i++) {
    const id = STORY_CHAIN[i];
    if (p.done.includes(id) || p.quests.some((q) => q.id === id)) continue;
    p.done.push(id);
    st.skipped.push(id);
  }
  st.recap = st.skipped.length > 0;
  return st;
}
