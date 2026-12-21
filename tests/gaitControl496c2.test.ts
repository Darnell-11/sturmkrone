// Patch 4.9.6c Teil 2: drei Gangarten über Umschalt – Tippen wechselt die Grundgangart (Gehen ↔ Joggen), Halten sprintet, Loslassen kehrt
// zur Grundgangart zurück; Umschalt als Vorsatz einer Kombination ändert nichts; Dash (X) und Sprung (Leertaste) liegen auf eigenen Tasten.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAIT_JOG, GAIT_SPRINT, GAIT_TAP_MS, GAIT_WALK, gaitDown, gaitLevel, gaitUp, newGaitControl } from '../src/core/input/gaitControl';
import { ACTION_IDS, DEFAULT_KEYS, DEFAULT_PAD } from '../src/data/actions';

describe('4.9.6c Teil 2: Gangart-Zustandsmaschine', () => {
  it('Standard ist Gehen; kurzes Tippen (< 180 ms) im Laufen wechselt zu Joggen und zurück', () => {
    expect(GAIT_TAP_MS).toBe(180);
    const s = newGaitControl();
    expect(gaitLevel(s, 0, 0, true)).toBe(GAIT_WALK);
    gaitDown(s, 1000, 0, true);
    expect(gaitLevel(s, 1050, 0, true)).toBe(GAIT_WALK);
    gaitUp(s, 1120, 0);
    expect(s.base).toBe(1);
    expect(gaitLevel(s, 1130, 0, true)).toBe(GAIT_JOG);
    gaitDown(s, 2000, 0, true);
    gaitUp(s, 2090, 0);
    expect(gaitLevel(s, 2100, 0, true)).toBe(GAIT_WALK);
  });

  it('die Grundgangart bleibt nach dem Anhalten erhalten; Tippen im Stand wechselt sie ebenso', () => {
    const s = newGaitControl();
    gaitDown(s, 0, 0, true);
    gaitUp(s, 100, 0);
    // stehen bleiben (keine Auslenkung) und später weiterlaufen: weiter Joggen
    expect(gaitLevel(s, 5000, 0, false)).toBe(GAIT_JOG);
    expect(gaitLevel(s, 9000, 0, true)).toBe(GAIT_JOG);
    // im Stand getippt, ohne loszulaufen: wechselt zurück zu Gehen
    gaitDown(s, 10000, 0, false);
    gaitUp(s, 10100, 0);
    expect(s.base).toBe(0);
    expect(gaitLevel(s, 12000, 0, true)).toBe(GAIT_WALK);
  });

  it('Halten (≥ 180 ms) sprintet; Loslassen kehrt zur Grundgangart zurück, ohne sie zu wechseln', () => {
    for (const base of [0, 1] as const) {
      const s = newGaitControl(base);
      gaitDown(s, 0, 0, true);
      expect(gaitLevel(s, 100, 0, true)).toBe(base);
      expect(gaitLevel(s, GAIT_TAP_MS, 0, true)).toBe(GAIT_SPRINT);
      expect(gaitLevel(s, 3000, 0, true)).toBe(GAIT_SPRINT);
      // kurz stehen bleiben, während Umschalt gehalten bleibt: weiter Sprint-Bereitschaft
      expect(gaitLevel(s, 3100, 0, false)).toBe(GAIT_SPRINT);
      gaitUp(s, 3200, 0);
      expect(s.base).toBe(base);
      expect(gaitLevel(s, 3210, 0, true)).toBe(base);
    }
  });

  it('Umschalt vor WASD: im Stand gedrückt, dann losgelaufen – der Sprint beginnt sofort (kein Wechsel beim Loslassen)', () => {
    const s = newGaitControl();
    gaitDown(s, 0, 0, false);
    expect(gaitLevel(s, 20, 0, false)).toBe(GAIT_WALK);
    expect(gaitLevel(s, 40, 0, true)).toBe(GAIT_SPRINT);
    gaitUp(s, 120, 0);
    expect(s.base).toBe(0);
    expect(gaitLevel(s, 130, 0, true)).toBe(GAIT_WALK);
  });

  it('Umschalt als Vorsatz (Umschalt + 1 … 5, Umschalt + Tab): weder Sprint noch Wechsel', () => {
    const s = newGaitControl();
    gaitDown(s, 0, 4, true);
    // die Kombination zählt den Zähler hoch, solange Umschalt gehalten wird
    expect(gaitLevel(s, 400, 5, true)).toBe(GAIT_WALK);
    gaitUp(s, 450, 5);
    expect(s.base).toBe(0);
    // kurzes Umschalt + Taste ändert ebenfalls nichts
    gaitDown(s, 1000, 5, true);
    gaitUp(s, 1080, 6);
    expect(s.base).toBe(0);
    expect(s.held).toBe(false);
  });

  it('doppeltes Drücken oder Loslassen (zwei Umschalt-Tasten, Fokusverlust) bringt den Zustand nicht durcheinander', () => {
    const s = newGaitControl();
    gaitUp(s, 10, 0);
    expect(s.base).toBe(0);
    gaitDown(s, 100, 0, true);
    gaitDown(s, 150, 0, true);
    expect(s.downAt).toBe(100);
    // ein Tippen = genau ein Wechsel, auch wenn das Loslassen doppelt ankommt
    gaitUp(s, 160, 0);
    gaitUp(s, 170, 0);
    expect(s.base).toBe(1);
    expect(gaitLevel(s, 300, 0, true)).toBe(GAIT_JOG);
  });
});

describe('4.9.6c Teil 2: Tasten ohne Konflikt', () => {
  it('Umschalt gehört der Gangart; Dash auf X, Sprung auf Leertaste – keine Standardtaste doppelt mit der Gangart', () => {
    expect(ACTION_IDS).toContain('gait');
    expect(DEFAULT_KEYS.gait).toEqual(['ShiftLeft', 'ShiftRight']);
    expect(DEFAULT_KEYS.dodge).toEqual(['KeyX']);
    expect(DEFAULT_KEYS.jump).toContain('Space');
    for (const a of ACTION_IDS) {
      if (a === 'gait') continue;
      for (const k of DEFAULT_KEYS[a]) expect(DEFAULT_KEYS.gait, `${a}: ${k}`).not.toContain(k);
    }
    // Umschalt-Kombinationen bleiben eigene Belegungen (Formen 6 – 10, Geistes-Faji am Steuer)
    expect(DEFAULT_KEYS.art6).toContain('Shift+Digit1');
    // Gamepad: kein Knopf für die Gangart (halbe/volle Auslenkung, B gehalten = Sprint)
    expect(DEFAULT_PAD.gait).toEqual([]);
  });

  it('Eingabe: Gangart-Kanten mit Kombinations-Zähler, Umschalt wartet nur als Kombinations-Vorsatz; auf See gibt Umschalt Schub', () => {
    const inp = readFileSync('src/core/input/input.ts', 'utf8');
    expect(inp).toMatch(/const deferrable = \(a: ActionId\) => a === 'dodge' \|\| a === 'gait'/);
    expect(inp).toMatch(/this\.gaitAcc\.push\(performance\.now\(\), this\.comboSeq\)/);
    expect(inp).toMatch(/this\.gaitAcc\.push\(-performance\.now\(\), this\.comboSeq\)/);
    // Umschalt + Taste (Formen 6 – 10), Umschalt + Tab und seit 5.0a-2 Umschalt + F1 – F5 (−1 Matrose) zählen als Kombination
    expect(inp.match(/this\.comboSeq\+\+/g)?.length).toBe(3);
    const sea = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(sea).toMatch(/input\.pressed\('dodge'\) \|\| input\.pressed\('jump'\) \|\| input\.pressed\('gait'\)/);
    // Hinweise nennen die neue Belegung
    expect(readFileSync('src/core/game.ts', 'utf8')).toMatch(/\$\{k\('gait'\)\}: Gehen\/Joggen \(halten: Sprint\)/);
    expect(readFileSync('src/data/quests.ts', 'utf8')).toContain('Sturm-Schritt aus (X)');
    expect(readFileSync('src/data/prologue.ts', 'utf8')).not.toContain('Umschalt (oder die Ausweich-Taste)');
  });
});
