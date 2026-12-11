// Phase 4.7D.1 / 4.9.7a – der dreistufige Einstieg bei „Neues Spiel“ als reine Daten und Zustandsmaschine (kein DOM, kein three.js, kein Zufall ohne
// Startwert):
//   A  Seitenwahl    Marine (gesperrt, kommt mit einem späteren Story-Update) gegen Piraten (spielbar) – 4.9.7a: geteilte, rauchige Hell-Dunkel-
//                    Komposition mit Wappen, Flaggen und Info-Karten (Philosophie, Stärken, Start-Vorteile); ersetzt den VS-Face-Off
//   B  Aussehen      reiner Aussehens-Editor: Körperbau, Geschlecht, Gesicht, Frisur, Bart, Hut, Kleidung, Mantel – KEINE Klassen- oder Waffenwahl
//   C  Klassenwahl   Vollbild-Showcase aller Klassen und Pfade mit Rolle, Stärken, zehn Formen und animierter Ultimate-Vorschau → „Abenteuer starten“
// Die Darstellung steht in `ui/factionSelect.ts`, `ui/editor.ts`, `ui/classShowcase.ts` mit der Vorschau in der Welt (`SeaWorld.startArena`, 4.91);
// den Ablauf führt `Game.openCreation`.
import { SPECS, SPEC_BLADE, type ClassBase, type SpecId } from './classes';
import type { Faction, FightStyle } from '../core/save/types';

// ---------------------------------------------------------------------------------------------------------------
// Ablauf
// ---------------------------------------------------------------------------------------------------------------

export type CreationStep = 'seite' | 'aussehen' | 'klasse' | 'start';
export const CREATION_STEPS: readonly CreationStep[] = ['seite', 'aussehen', 'klasse'];
export const CREATION_STEP_LABEL: Readonly<Record<Exclude<CreationStep, 'start'>, string>> = {
  seite: 'Wähle deine Seite',
  aussehen: 'Dein Aussehen',
  klasse: 'Klasse, Formen & Ultimate',
};

export type FactionSide = 'marine' | 'pirat';

export interface FactionSideDef {
  id: FactionSide;
  faction: Faction;
  /** große Überschrift der Seite und Untertitel */
  title: string;
  sub: string;
  /** Leitgedanke der Seite (ein Satz) */
  philosophy: string;
  /** Stärken im Spiel (kurz) */
  strengths: readonly string[];
  /** was die Figur zu Beginn mitbringt */
  startPerks: readonly string[];
  /** gesperrt (Story-Update) und Hinweis dazu */
  locked: boolean;
  lockText: string;
  /** Text der Info-Meldung beim Klick auf eine gesperrte Seite */
  lockInfo: string;
  /** Aufforderung auf der Karte (spielbare Seiten) */
  cta: string;
  /** Lichtstimmung der Seite: Mond (kühl) bzw. Fackel (warm) */
  light: 'mond' | 'fackel';
}

export const MARINE_LOCK_TEXT = 'Marine-Pfad — Kommt in einem späteren Story-Update';

export const FACTION_SIDES: Readonly<Record<FactionSide, FactionSideDef>> = {
  marine: {
    id: 'marine', faction: 'marine', title: 'Marine', sub: 'Rekrut der Admiralität',
    philosophy: 'Ordnung ist der einzige Hafen im Sturm. Wer das Gesetz trägt, trägt die Last der Welt.',
    strengths: ['Disziplinierte Breitseiten im Verband', 'Schutz der Handelsrouten und Häfen', 'Rückhalt der sieben Admirale'],
    startPerks: ['Uniform und Dienstsäbel der Admiralität', 'Zugang zu Marine-Häfen und Werften', 'Sold statt Beute'],
    locked: true, lockText: MARINE_LOCK_TEXT,
    lockInfo: 'Der Marine-Pfad ist noch versiegelt. Die Geschichte der sieben Admirale erzählt ein späteres großes Story-Update – bis dahin segelst du unter der schwarzen Flagge.',
    cta: 'Versiegelt', light: 'mond',
  },
  pirat: {
    id: 'pirat', faction: 'pirat', title: 'Piraten', sub: 'Schiffsjunge der Schwarzen Krone',
    philosophy: 'Kein König, kein Gesetz – nur der Wind, die Crew und das Wort, das man gibt.',
    strengths: ['Entern, Rammen und kühne Manöver', 'Freie Wahl der Bündnisse unter den fünf Mächten', 'Beute, Schwarzmärkte und Kopfgelder'],
    startPerks: ['Gewitter-Prolog an Bord der Schwarzen Krone', 'Einführung im Hafen von Ankerglück', 'Ein eigenes Schiff, sobald du es verdienst'],
    locked: false, lockText: '', lockInfo: '',
    cta: 'Als Pirat beginnen', light: 'fackel',
  },
};

/** Ergebnis eines Klicks auf eine Seite */
export interface SidePick { ok: boolean; faction: Faction | null; message: string }

/** Seite wählen: gesperrte Seiten zeigen nur ihre Info-Meldung und starten nichts */
export function pickSide(side: FactionSide): SidePick {
  const d = FACTION_SIDES[side];
  if (d.locked) return { ok: false, faction: null, message: d.lockInfo };
  return { ok: true, faction: d.faction, message: '' };
}

/** Kampfstil und Klinge der Erschaffung zu einer gewählten Spezialisierung (Faust/Faji: der Pfad wird in der Einführung endgültig) */
export function creationOfSpec(spec: SpecId): { style: FightStyle; blade: string; base: ClassBase } {
  const base = SPECS[spec].base;
  if (base === 'faust') return { style: 'faust', blade: 'saebel', base };
  if (base === 'faji') return { style: 'effekt', blade: 'saebel', base };
  return { style: 'schwert', blade: SPEC_BLADE[spec] ?? 'saebel', base };
}

/** Zustand des Einstiegs (JSON-tauglich) */
export interface CreationState {
  step: CreationStep;
  faction: Faction | null;
  /** zuletzt gewählte Spezialisierung im Showcase (Vorschau) */
  spec: SpecId;
  /** Meldung der letzten Aktion (gesperrte Seite) */
  message: string;
  /** Klicks auf gesperrte Seiten (Prüfungen) */
  lockedClicks: number;
  /**
   * 4.92: Klassenvorschau vom Startbildschirm – dieselbe Bühne, aber kein Spielbeginn: `start` legt nie eine Klasse fest, „Zurück“ führt
   * zum Hauptmenü (kein Aussehens-Editor), kein Spielstand entsteht oder ändert sich.
   */
  preview?: boolean;
}

export const newCreation = (): CreationState => ({ step: 'seite', faction: null, spec: 'saebel', message: '', lockedClicks: 0 });

/** 4.92: Ablauf der Klassenvorschau vom Startbildschirm – gleich in der Klassenwahl, ohne Spielbeginn */
export function previewCreation(spec: SpecId = 'saebel'): CreationState {
  return { step: 'klasse', faction: 'pirat', spec: SPECS[spec] ? spec : 'saebel', message: '', lockedClicks: 0, preview: true };
}

/**
 * Zustandsmaschine des Einstiegs. Jede Aktion liefert, ob sie gilt (false = nichts passiert). Nur die Piraten-Seite führt weiter; der
 * Aussehens-Editor führt zur Klassenwahl, die Klassenwahl zurück in den Editor oder zum Start.
 */
export class CreationFlow {
  readonly state: CreationState;
  constructor(state?: CreationState) { this.state = state ?? newCreation(); }

  get step(): CreationStep { return this.state.step; }

  /** Stufe A: Seite wählen */
  pick(side: FactionSide): SidePick {
    const st = this.state;
    if (st.step !== 'seite') return { ok: false, faction: null, message: '' };
    const r = pickSide(side);
    st.message = r.message;
    if (!r.ok) { st.lockedClicks++; return r; }
    st.faction = r.faction;
    st.step = 'aussehen';
    return r;
  }

  /** Stufe B → C: „Weiter zur Klassenwahl“ */
  toClasses(): boolean {
    if (this.state.step !== 'aussehen') return false;
    this.state.step = 'klasse';
    return true;
  }

  /** Stufe C: eine Klasse ansehen */
  preview(spec: SpecId): boolean {
    if (this.state.step !== 'klasse' || !SPECS[spec]) return false;
    this.state.spec = spec;
    return true;
  }

  /** zurück: C → B, B → A (A → abgebrochen: false); 4.92: die Klassenvorschau endet (zurück zum Hauptmenü) */
  back(): boolean {
    const st = this.state;
    if (st.preview) { st.step = 'start'; return false; }
    if (st.step === 'klasse') { st.step = 'aussehen'; return true; }
    if (st.step === 'aussehen') { st.step = 'seite'; st.faction = null; return true; }
    return false;
  }

  /** Stufe C: „Abenteuer starten“ – Kampfstil und Klinge der gewählten Klasse */
  start(): { faction: Faction; style: FightStyle; blade: string; base: ClassBase; spec: SpecId } | null {
    const st = this.state;
    // 4.92: in der Klassenvorschau beginnt nie ein Spiel und keine Klasse wird festgelegt
    if (st.preview || st.step !== 'klasse' || !st.faction) return null;
    st.step = 'start';
    return { faction: st.faction, spec: st.spec, ...creationOfSpec(st.spec) };
  }
}
