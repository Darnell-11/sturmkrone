import { describe, expect, it, vi } from 'vitest';
import { PLAYABLE_RADIUS, WEATHER } from '../src/data/world';
import { SEA_REGIONS } from '../src/ui/map/mapLinks';
import { areaK, Biolum, BIOLUM, deepArea, glowAreas, glowNightK, glowWeatherK, isGlowNight, nextGlowNight, nightOf, type BiolumNews } from '../src/world/biolum';

const CLEAR = WEATHER.klar;
/** Ein Spieltag je `day` in Schritten von sechs Spielminuten durchlaufen */
const live = (b: Biolum, from: number, to: number, x: number, z: number, w = CLEAR, each?: (d: number, h: number) => void) => {
  for (let d = from; d < to; d++) for (let h = 0; h < 24; h += 0.1) { b.update(0.1, d, h, x, z, w); each?.(d, h); }
};

describe('Update 6.0: Biolumineszenz „Die Leuchtende See“', () => {
  it('leuchtet alle zwei bis drei Spielnächte, die erste schon am zweiten Abend', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const n: number[] = []; for (let d = 0; d < 300; d++) if (isGlowNight(d, seed)) n.push(d);
      expect(n[0]).toBe(1);
      for (let i = 1; i < n.length; i++) { const gap = n[i] - n[i - 1]; expect(gap).toBeGreaterThanOrEqual(2); expect(gap).toBeLessThanOrEqual(3); }
      expect(nextGlowNight(2, seed)).toBe(n[1]);
    }
    expect(isGlowNight(-1, 1)).toBe(false);
  });

  it('Gebiete sind weit, deterministisch, verteilt – und eines liegt immer im Heimatgewässer', () => {
    const home = { x: 40, z: 300 };
    for (let night = 1; night < 60; night += 3) {
      const a = glowAreas(night, 6007, home);
      expect(a).toEqual(glowAreas(night, 6007, home));
      expect(a).toHaveLength(BIOLUM.areas);
      const d0 = Math.hypot(a[0].x - home.x, a[0].z - home.z);
      expect(d0).toBeGreaterThanOrEqual(BIOLUM.homeMin); expect(d0).toBeLessThanOrEqual(BIOLUM.homeMax);
      for (const q of a) {
        expect(q.r).toBeGreaterThanOrEqual(BIOLUM.rMin); expect(q.r).toBeLessThanOrEqual(BIOLUM.rMax);
        expect(Math.hypot(q.x, q.z)).toBeLessThan(PLAYABLE_RADIUS); expect(q.name.length).toBeGreaterThan(3);
      }
      // nie alle auf einer Seite der Welt
      expect(Math.min(...a.slice(1).map((q) => q.x)) * Math.max(...a.slice(1).map((q) => q.x)) < 0 || Math.min(...a.slice(1).map((q) => q.z)) * Math.max(...a.slice(1).map((q) => q.z)) < 0).toBe(true);
    }
    expect(glowAreas(1, 1)).not.toEqual(glowAreas(1, 2));
  });

  it('nur nachts und weich: mittags dunkel, nach Mitternacht gehört die Stunde zur Nacht des Vortags', () => {
    expect(glowNightK(12)).toBe(0); expect(glowNightK(18.5)).toBe(0); expect(glowNightK(22)).toBe(1); expect(glowNightK(2)).toBe(1); expect(glowNightK(6)).toBe(0);
    let p = glowNightK(0); for (let h = 0; h < 24; h += 0.05) { const k = glowNightK(h); expect(Math.abs(k - p)).toBeLessThan(0.09); p = k; }
    expect(nightOf(4, 23)).toBe(4); expect(nightOf(5, 3)).toBe(4);
  });

  it('das Wetter dämpft: klare Nacht voll, Regen schwach, Orkan aus', () => {
    expect(glowWeatherK(CLEAR)).toBeGreaterThan(0.95);
    expect(glowWeatherK(WEATHER.regen)).toBeLessThan(0.35);
    expect(glowWeatherK(WEATHER.orkan)).toBe(0);
  });

  it('meldet Beginn und Ende einmal je Leuchtnacht am Ort des Spielers und kündigt die Gebiete ab Mittag an', () => {
    const b = new Biolum(6007), at = glowAreas(1, 6007)[0], news: BiolumNews[] = [];
    b.onEvent = (n) => news.push(n);
    let announced = false, max = 0;
    live(b, 0, 3, at.x, at.z, CLEAR, (d, h) => {
      if (d === 1 && h > 12.2 && h < 18) { announced ||= b.areas().length === BIOLUM.areas + 1 && b.areas()[0].k === 0; }
      if (d === 0 || (d === 1 && h > 6 && h < 19)) expect(b.event).toBe(0);
      max = Math.max(max, b.event);
    });
    expect(announced).toBe(true); expect(max).toBeGreaterThan(0.9);
    expect(news.map((n) => n.kind)).toEqual(['start', 'ende']);
    expect(news[0]).toMatchObject({ name: 'DIE LEUCHTENDE SEE', night: 1, forced: false });
    expect(b.areas().filter((a) => a.name !== BIOLUM.deep.name)).toHaveLength(0);
  });

  it('die Flüsternde Tiefsee leuchtet öfter als jedes andere Wasser – genau dort, wo die Weltkarte sie zeigt', () => {
    const map = SEA_REGIONS.find((r) => r.id === 'tiefsee')!, d = deepArea(1, 6007)!;
    expect(d).toMatchObject({ x: map.x, z: map.z, r: map.r, name: map.name, gain: 1 });
    let n = 0, big = 0; for (let i = 0; i < 400; i++) { const a = deepArea(i, 6007); if (a) n++; if (isGlowNight(i, 6007)) { big++; expect(a).not.toBeNull(); } }
    expect(n / 400).toBeGreaterThan(0.72); expect(n).toBeGreaterThan(big * 1.6);
    const quiet = Array.from({ length: 30 }, (_, i) => i).find((i) => !isGlowNight(i, 6007) && deepArea(i, 6007))!;
    const b = new Biolum(6007); b.update(1, quiet, 23, map.x, map.z, CLEAR);
    expect(b.event).toBeGreaterThan(0.6); expect(b.event).toBeLessThan(0.8); expect(b.areas()).toHaveLength(1);
    b.update(1, quiet, 23, 0, 0, CLEAR); expect(b.event).toBe(0);
  });

  it('Grundleuchten: in jeder klaren Nacht ein Hauch, weit unter dem Ereignis', () => {
    const b = new Biolum(6007);
    b.update(1, 0, 23, 0, 0, CLEAR);
    expect(b.event).toBe(0); expect(b.k).toBeGreaterThan(0.2); expect(b.k).toBeLessThanOrEqual(BIOLUM.ambient);
    b.update(1, 0, 23, 0, 0, WEATHER.orkan); expect(b.k).toBe(0);
    b.update(1, 0, 13, 0, 0, CLEAR); expect(b.k).toBe(0);
  });

  it('Admin und Regie: `trigger` leuchtet sofort um die Stelle, endet nach seiner Zeit; `hold` hält das Titelbild fest; `reset` räumt auf', () => {
    const b = new Biolum(6007), news: BiolumNews[] = []; b.onEvent = (n) => news.push(n);
    b.trigger(5000, -3000, 10); b.update(0.1, 0, 23, 5000, -3000, WEATHER.regen);
    expect(b.event).toBeGreaterThan(0.8); expect(b.areas()).toHaveLength(1); expect(news[0].forced).toBe(true);
    expect(b.at(5000 + BIOLUM.forcedR + 10, -3000)).toBe(b.ambient);
    for (let i = 0; i < 120; i++) b.update(0.1, 0, 23, 5000, -3000, CLEAR);
    expect(b.event).toBe(0); expect(news.map((n) => n.kind)).toEqual(['start', 'ende']);
    b.hold = 0.7; b.update(0.1, 0, 12, 0, 0, CLEAR);
    expect(b.k).toBe(0.7); expect(b.at(9999, 0)).toBe(0.7); expect(news).toHaveLength(2);
    b.hold = null; b.trigger(0, 0); b.update(0.1, 0, 23, 0, 0, CLEAR); b.reset(); expect(b.k).toBe(0); expect(b.event).toBe(0);
  });

  it('Spritzer leuchten nur, wo das Meer leuchtet', () => {
    const b = new Biolum(6007), s = vi.fn(); b.onSplash = s;
    b.update(0.1, 0, 12, 0, 0, CLEAR); expect(b.splash(0, 0, 2)).toBe(0); expect(s).not.toHaveBeenCalled();
    b.trigger(0, 0); b.update(0.1, 0, 23, 0, 0, CLEAR);
    expect(b.splash(10, 0, 2, 0.5)).toBeCloseTo(b.at(10, 0) * 0.5, 6); expect(s).toHaveBeenCalledTimes(1);
  });

  it('weicher Rand der Gebiete', () => {
    const a = { x: 0, z: 0, r: 2000 };
    expect(areaK(a, 0, 0)).toBe(1); expect(areaK(a, 1300, 0)).toBe(1); expect(areaK(a, 1700, 0)).toBeGreaterThan(0.2); expect(areaK(a, 1700, 0)).toBeLessThan(0.8); expect(areaK(a, 2000, 0)).toBe(0);
  });
});
