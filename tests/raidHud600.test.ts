// Raid-Anzeige und Ruhe im Endkampf (Update 6.0): Erledigtes in einer Zeile, Lebensbalken ohne Überdeckung, keine Zufalls-Ereignisse in der Belagerung
import { describe, expect, it, vi } from 'vitest';
import { BAR_GAP, BAR_ROWS, spreadBars, type ScreenBar } from '../src/ui/barSpread';
import { doneLine } from '../src/ui/raidPanel';
import { EVENT, WorldEvents, eventAllowed, type EventGate } from '../src/world/events';

describe('Zonen-Ereignisse schweigen in der Belagerung', () => {
  const calm: EventGate = { island: 'harbor', onFoot: true, down: false, boarding: false, ownDeck: false, campLeft: 0, raid: false, skirmish: false, kaiser: false, level: 20 };
  it('in Ruhe erlaubt; Raid, Überfall und Kaisersturm sperren – auch wenn der Hof leer ist und nur noch der Endboss steht', () => {
    expect(eventAllowed(calm)).toBe(true);
    for (const k of ['raid', 'skirmish', 'kaiser'] as const) expect(eventAllowed({ ...calm, [k]: true }), k).toBe(false);
  });
  it('übrige Sperren bleiben: Lager, Boss- und Ruineninseln, Deck, Entern, am Boden, Stufe 1', () => {
    for (const o of [{ island: null }, { island: 'boss' }, { island: 'ruin' }, { onFoot: false }, { down: true }, { boarding: true }, { ownDeck: true }, { campLeft: 1 }, { level: EVENT.minLevel - 1 }]) expect(eventAllowed({ ...calm, ...o })).toBe(false);
  });
  it('gesperrt erscheint auch nach zehn Minuten kein „Elite-Jäger“', () => {
    const hooks = { banner: vi.fn(), cutin: vi.fn(), message: vi.fn(), gold: vi.fn(), drop: vi.fn() }, spawn = vi.fn();
    const ev = new WorldEvents(hooks as never);
    const ctx = { allowed: eventAllowed({ ...calm, raid: true }), combat: { spawn, enemies: [] } as never, isl: { x: 0, z: 0, r: 100 } as never, level: 20, faction: 'pirat' as never, px: 0, pz: 0 };
    for (let i = 0; i < 600 * 4; i++) ev.update(0.25, ctx);
    expect(hooks.banner).not.toHaveBeenCalled(); expect(hooks.cutin).not.toHaveBeenCalled(); expect(spawn).not.toHaveBeenCalled();
  });
});

describe('Raid-Tafel', () => {
  const st = (label: string, state: 'INTACT' | 'BREACHED') => ({ label, frac: state === 'INTACT' ? 1 : 0, state, required: true });
  const di = (label: string, state: 'offen' | 'aktiv' | 'erobert') => ({ label, state, fallen: 0, total: 5 });
  it('fasst Gefallenes und Erobertes in einer Zeile zusammen', () => {
    expect(doneLine({ structures: [], districts: [], objectives: [] })).toBe('');
    expect(doneLine({ structures: [st('Seetor', 'INTACT')], districts: [di('Hafen', 'aktiv')], objectives: [] })).toBe('');
    expect(doneLine({ structures: [st('Turm Backbord', 'BREACHED'), st('Turm Steuerbord', 'INTACT')], districts: [], objectives: [] })).toBe('Turm Backbord gefallen');
    expect(doneLine({ structures: ['Seetor', 'Mauer 1', 'Mauer 2', 'Batterie 1', 'Batterie 2', 'Tor'].map((l) => st(l, 'BREACHED')), districts: [di('Hafen', 'erobert'), di('Markt', 'erobert'), di('Burg', 'aktiv')], objectives: [] })).toBe('6 Stellungen gefallen · 2 Viertel erobert');
  });
});

describe('Lebensbalken dicht stehender Gegner', () => {
  const bar = (sx: number, sy: number, z: number, w = 66, h = 9): ScreenBar => ({ sx, sy, z, w, h, up: 0 });
  const over = (a: ScreenBar, b: ScreenBar) => a.up >= 0 && b.up >= 0 && Math.abs(a.sx - b.sx) < (a.w + b.w) / 2 && a.sy - a.up - a.h < b.sy - b.up && b.sy - b.up - b.h < a.sy - a.up;
  it('der nächste bleibt am Platz, die dahinter weichen nach oben; keiner überdeckt einen anderen', () => {
    const l = [bar(100, 200, 0.9), bar(110, 203, 0.5), bar(90, 198, 0.7), bar(400, 200, 0.2)], near = l[1], far = l[3];
    spreadBars(l);
    expect(near.up).toBe(0); expect(far.up).toBe(0);
    for (const a of l) for (const b of l) if (a !== b) expect(over(a, b)).toBe(false);
    expect(l.filter((b) => b.up > 0).length).toBe(2);
  });
  it('achtzehn Mann im Pulk: lesbare Reihen, der Rest wird nicht gezeigt', () => {
    let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 40; k++) {
      const l = Array.from({ length: 18 }, () => bar(300 + r() * 160, 200 + r() * 40, r(), r() < 0.2 ? 98 : 66, r() < 0.2 ? 17 : 9));
      spreadBars(l);
      for (let i = 0; i < l.length; i++) for (let j = 0; j < i; j++) expect(over(l[i], l[j])).toBe(false);
      const shown = l.filter((b) => b.up >= 0); expect(shown.length).toBeGreaterThan(5); expect(l[0].up).toBe(0);
      for (const b of shown) expect(b.up).toBeLessThan(BAR_ROWS * (17 + BAR_GAP) * 2.5);
    }
  });
});
