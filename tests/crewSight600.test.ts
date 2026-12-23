// 6.0: Crew-Figuren weichen der Kamera – ganz oder gar nicht, ohne Flackern, der Gesprächspartner bleibt
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREW_SIGHT, crewInSight, sightFade } from '../src/crew/crewSight';

// Linse 3 m hinter der Spielfigur (Füße im Ursprung), 1,9 m über Deck
const CAM = [0, 1.9, -3] as const, LEAD = { x: 0, y: 0, z: 0 };
const at = (x: number, z: number, hidden = false, lead: typeof LEAD | null = LEAD, y = 0) => crewInSight(hidden, x, y, z, ...CAM, lead);

describe('6.0 Crew steht der Kamera nicht im Weg', () => {
  it('dicht vor der Linse und zwischen Linse und Spielfigur weicht sie, daneben, dahinter und am Steuer bleibt sie', () => {
    expect(at(0.6, -2.6)).toBe(true);
    expect(at(0.1, -1.5)).toBe(true);
    expect(at(1.2, -1.5)).toBe(false);
    expect(at(0.2, 1.5)).toBe(false);
    expect(at(0.1, -0.4)).toBe(false);
    expect(at(0.1, -1.5, false, null)).toBe(false);
  });

  it('wer tiefer steht (Hauptdeck, Treppe) und nichts verdeckt, bleibt sichtbar', () => {
    expect(at(0.1, -1.5, false, LEAD, -2.4)).toBe(false);
  });

  it('Hysterese: an der Schwelle kippt der Zustand nicht hin und her', () => {
    const x = (CREW_SIGHT.line + CREW_SIGHT.lineOff) / 2;
    expect(at(x, -1.2, false)).toBe(false);
    expect(at(x, -1.2, true)).toBe(true);
    expect(at(CREW_SIGHT.lineOff + 0.9, -1.2, true)).toBe(false);
  });

  it('das Ausblenden endet immer ganz sichtbar oder ganz weg', () => {
    let f = 0;
    for (let i = 0; i < 12; i++) f = sightFade(f, true, 1 / 60);
    expect(f).toBe(1);
    for (let i = 0; i < 20; i++) f = sightFade(f, false, 1 / 60);
    expect(f).toBe(0);
  });

  it('das Deck nutzt die Regel; Gesprächspartner sind ausgenommen', () => {
    const src = readFileSync('src/crew/crewDeck.ts', 'utf-8');
    expect(src).toMatch(/sl\.hidden = dc < 9 && !chat && crewInSight\(/);
    expect(src).toContain('ch.setNearFade(sl.fade);');
  });
});
