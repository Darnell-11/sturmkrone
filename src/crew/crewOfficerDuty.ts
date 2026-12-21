// Patch 5.0a-4 · Dienst der fünf Offiziere an Deck: jeder hat eine eigene, wechselnde Runde aus festen Plätzen des `ShipNavGraph`
// (Kanonen, Kiste, Lecks, Steuer, Ausguck, Reling, Luke, Beiboot) und eine Geste je Halt. Rein (kein three.js), in Node testbar.
//   Kanonenmeister  Rundgang entlang der offenen Pforten (Rohr prüfen, Munition an der Kiste), im Gefecht an der Reling der Feuerseite mit
//                   Hand-Signal zur Salve
//   Zimmermann      Spanten im Unterdeck abklopfen, Plankenkiste, Luke und Grätings; bei jedem Leck zuerst in Zone 3
//   Navigator       Achterdeck: Kompass am Nachthaus, Horizont mit dem Fernrohr, Blick in die Segel, Kurs-Zeichen zum Steuer
//   Enter-Hauptmann Rundgang an der Reling, Klinge und Gerät prüfen, im Gefecht an der Reling der Feindseite, beim Entern voran
//   Schiffsarzt     Deck und Niedergang, Pflege-Geste bei Verletzten, im Gefecht Heil-Aura

import type { NavTag } from './shipNavGraph';

/** Geste am Halt: prüfen (bücken/greifen), zeigen/Zeichen geben, ausspähen (Fernrohr), aufschauen (Segel), pflegen, Aura, klopfen */
export type DutyGesture = 'check' | 'signal' | 'scan' | 'lookUp' | 'compass' | 'care' | 'aura' | 'knock' | 'guard';

export interface DutyStep {
  task: 'post' | 'patrol' | 'rail';
  tag: NavTag;
  /** neben dem Platz warten (Kiste, Luke, Pumpe), nicht auf dem Arbeitsknoten */
  near: boolean;
  gesture: DutyGesture;
  /** Werkzeug in der Hand: Fernrohr, Hammer, Entermesser oder nichts */
  tool: 'fernrohr' | 'hammer' | 'entermesser' | null;
  /** Mindest-Verweildauer am Halt (s) */
  hold: number;
}

/** Lage, nach der die Runde gewählt wird */
export type DutyContext = 'hafen' | 'see' | 'sturm' | 'gefecht' | 'leck' | 'entern';

const S = (task: DutyStep['task'], tag: NavTag, gesture: DutyGesture, tool: DutyStep['tool'], hold: number, near = false): DutyStep =>
  ({ task, tag, near, gesture, tool, hold });

/** Runden je Rolle und Lage (die erste passende Lage gewinnt; `see` ist der Rückfall) */
export const OFFICER_DUTY: Record<string, Partial<Record<DutyContext, readonly DutyStep[]>>> = {
  kanonier: {
    hafen: [S('post', 'gun', 'check', null, 9), S('post', 'crate', 'check', null, 6, true), S('post', 'gun', 'check', null, 8)],
    see: [S('post', 'gun', 'check', null, 7), S('post', 'gun', 'signal', null, 6), S('post', 'crate', 'check', null, 5, true), S('post', 'rail', 'scan', null, 6)],
    gefecht: [S('rail', 'rail', 'signal', 'entermesser', 6), S('post', 'gun', 'signal', null, 5)],
    entern: [S('rail', 'rail', 'guard', 'entermesser', 99)],
  },
  zimmermann: {
    hafen: [S('post', 'crate', 'check', 'hammer', 9, true), S('patrol', 'breach', 'knock', 'hammer', 7), S('post', 'launch', 'check', null, 6)],
    see: [S('patrol', 'breach', 'knock', 'hammer', 7), S('post', 'crate', 'check', 'hammer', 6, true), S('post', 'pump', 'check', null, 6, true), S('post', 'below', 'check', null, 5, true)],
    sturm: [S('patrol', 'breach', 'knock', 'hammer', 6), S('post', 'pump', 'check', null, 5, true)],
    gefecht: [S('post', 'crate', 'check', 'hammer', 99, true)],
  },
  navigator: {
    hafen: [S('post', 'helmMate', 'compass', null, 8), S('post', 'lookout', 'scan', 'fernrohr', 7), S('post', 'rail', 'lookUp', null, 6)],
    see: [S('post', 'helmMate', 'compass', null, 6), S('post', 'lookout', 'scan', 'fernrohr', 7), S('post', 'helmMate', 'lookUp', null, 5), S('post', 'helmMate', 'signal', null, 4)],
    sturm: [S('post', 'helmMate', 'lookUp', null, 5), S('post', 'helmMate', 'signal', null, 4), S('post', 'helmMate', 'compass', null, 5)],
    gefecht: [S('post', 'helmMate', 'signal', null, 4), S('post', 'lookout', 'scan', 'fernrohr', 5)],
  },
  enterer: {
    hafen: [S('patrol', 'rail', 'guard', null, 6), S('post', 'idle', 'check', 'entermesser', 6)],
    see: [S('patrol', 'rail', 'scan', null, 5), S('post', 'idle', 'check', 'entermesser', 5), S('patrol', 'rail', 'guard', null, 5)],
    gefecht: [S('rail', 'rail', 'guard', 'entermesser', 99)],
    entern: [S('rail', 'rail', 'guard', 'entermesser', 99)],
  },
  arzt: {
    hafen: [S('post', 'cabinGuard', 'check', null, 8), S('post', 'idle', 'care', null, 6), S('post', 'below', 'check', null, 5, true)],
    see: [S('post', 'idle', 'care', null, 6), S('post', 'below', 'check', null, 5, true), S('post', 'launch', 'check', null, 5), S('post', 'rail', 'scan', null, 5)],
    gefecht: [S('post', 'idle', 'aura', null, 6), S('post', 'below', 'care', null, 5, true)],
    entern: [S('post', 'idle', 'aura', null, 99)],
  },
};

/** Lage-Reihenfolge je Rolle: Entern vor Gefecht vor Leck/Sturm vor Hafen vor See */
export function dutyContext(o: { moored: boolean; storm: number; fight: boolean; leaks: number; boarding: boolean }): DutyContext {
  if (o.boarding) return 'entern';
  if (o.fight) return 'gefecht';
  if (o.leaks > 0) return 'leck';
  if (o.storm > 0.55) return 'sturm';
  if (o.moored) return 'hafen';
  return 'see';
}

/** Runde einer Rolle in einer Lage (fehlt die Lage: Gefecht → See, Entern → Gefecht → See, sonst See) */
export function dutyRound(role: string, ctx: DutyContext): readonly DutyStep[] {
  const t = OFFICER_DUTY[role] ?? OFFICER_DUTY.arzt;
  return t[ctx] ?? (ctx === 'entern' ? t.gefecht : undefined) ?? t.see ?? [];
}

/** Halt Nummer `i` der Runde (zyklisch) */
export function dutyStep(role: string, ctx: DutyContext, i: number): DutyStep {
  const r = dutyRound(role, ctx);
  return r[((i % r.length) + r.length) % r.length];
}
