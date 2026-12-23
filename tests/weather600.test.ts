import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { WEATHER, WEATHER_IDS, type WeatherDef } from '../src/data/world';
import {
  blendK, bowWindow, enterState, newWeatherRun, nextState, PARAM_KEYS, stateOf, stateParams, stepRun, WEATHER_STATES, WEATHER_STATE_IDS,
  type WeatherParams, type WeatherStateId,
} from '../src/world/weatherDirector';
import { Weather } from '../src/world/weather';

const params = (id: WeatherStateId): WeatherParams => {
  const z = { ...WEATHER.klar } as Partial<WeatherDef>; delete z.label; delete z.weight;
  return stateParams(id, z as WeatherParams);
};
/** `n` Zustandswechsel einer Welt mit festem Startwert zur Stunde `hour` */
const chain = (seed: number, n: number, hour: number | ((k: number) => number)) => {
  const run = newWeatherRun(seed), out: WeatherStateId[] = [];
  for (let k = 0; k < n; k++) { enterState(run, nextState(run, typeof hour === 'number' ? hour : hour(k))); out.push(run.state); }
  return out;
};

describe('Update 6.0: Wetter als weiche Zustandsmaschine', () => {
  it('kennt die sieben Zustände des Himmels und gehört zu genau einer alten Wetterart', () => {
    const seven: WeatherStateId[] = ['klarheit', 'passat', 'flaute', 'boe', 'schauer', 'orkan', 'aufklaren'];
    for (const id of seven) expect(WEATHER_STATE_IDS).toContain(id);
    for (const id of WEATHER_STATE_IDS) expect(WEATHER_IDS).toContain(WEATHER_STATES[id].id);
    // jede alte Wetterart (Spielstände, Admin, Raids) hat einen Zustand mit genau ihren Werten
    for (const id of WEATHER_IDS) expect(WEATHER_STATES[stateOf(id)].id).toBe(id);
    for (const k of PARAM_KEYS) { expect(params('klarheit')[k]).toBe(WEATHER.klar[k]); expect(params('orkan')[k]).toBe(WEATHER.orkan[k]); }
  });

  it('jeder Übergang dauert 30 bis 60 Sekunden und beginnt und endet ohne Ruck', () => {
    for (const id of WEATHER_STATE_IDS) {
      const d = WEATHER_STATES[id];
      expect(d.blend, id).toBeGreaterThanOrEqual(30); expect(d.blend, id).toBeLessThanOrEqual(60);
      expect(d.hold[1]).toBeGreaterThan(d.hold[0]); expect(d.hold[0]).toBeGreaterThanOrEqual(60);
      const run = newWeatherRun(3); enterState(run, id);
      let prev = blendK(run), max = 0;
      expect(prev).toBe(0);
      for (let t = 0; t < d.blend; t += 0.25) { run.t += 0.25; const k = blendK(run); expect(k).toBeGreaterThanOrEqual(prev); max = Math.max(max, k - prev); prev = k; }
      expect(prev).toBeCloseTo(1, 6);
      // nie mehr als 1 % je Viertelsekunde × 1,6: weich, nirgends ein Sprung
      expect(max).toBeLessThan(0.017);
    }
  });

  it('Abfolgen sind sinnvoll: nach Regen und Orkan klart es auf, ein Orkan kommt nur aus dem Sturm', () => {
    expect(WEATHER_STATES.orkan.next.map((o) => o.to)).toEqual(['aufklaren']);
    for (const id of WEATHER_STATE_IDS) if (id !== 'sturm') expect(WEATHER_STATES[id].next.some((o) => o.to === 'orkan'), id).toBe(false);
    for (let s = 1; s <= 12; s++) {
      const c = chain(s * 7919, 400, 12);
      for (let i = 1; i < c.length; i++) {
        expect(c[i]).not.toBe(c[i - 1]);
        if (c[i] === 'orkan') expect(c[i - 1]).toBe('sturm');
        if (c[i] === 'aufklaren') expect(['schauer', 'orkan', 'sturm']).toContain(c[i - 1]);
        // die Flaute gehört dem Abend, der Nebel dem Morgen
        expect(['flaute', 'nebel']).not.toContain(c[i]);
      }
      expect(c.filter((x) => x === 'orkan').length).toBeLessThan(20);
    }
    const all = new Set(chain(5, 3000, (k) => (k * 1.7) % 24));
    for (const id of WEATHER_STATE_IDS) expect(all, id).toContain(id);
  });

  it('schönes Wetter überwiegt: über zwei Drittel der Zeit ohne Regen und Sturm', () => {
    let wet = 0, sum = 0;
    for (let s = 1; s < 9; s++) {
      const run = newWeatherRun(s * 104729);
      for (let t = 0; t < 40000; t += 5) { stepRun(run, 5, (t / 75) % 24, true); sum++; if (['schauer', 'sturm', 'orkan'].includes(run.state)) wet++; }
    }
    expect(wet / sum).toBeLessThan(0.33);
    expect(wet / sum).toBeGreaterThan(0.05);
  });

  it('gleicher Startwert ergibt dieselbe Folge; der Zustand übersteht JSON', () => {
    expect(chain(42, 60, 15)).toEqual(chain(42, 60, 15));
    expect(chain(42, 60, 15)).not.toEqual(chain(43, 60, 15));
    const a = newWeatherRun(9); for (let i = 0; i < 700; i++) stepRun(a, 1, 12, true);
    const b = JSON.parse(JSON.stringify(a)) as typeof a;
    for (let i = 0; i < 900; i++) { stepRun(a, 1, 12, true); stepRun(b, 1, 12, true); }
    expect(b).toEqual(a);
    // ohne Automatik (Raid, Titelbild) bleibt der Zustand stehen
    const c = newWeatherRun(9), n = c.n; for (let i = 0; i < 900; i++) stepRun(c, 1, 12, false);
    expect(c.n).toBe(n);
  });

  it('jeder Zustand hat sein eigenes Gesicht: Flaute glatt, Böe mit Wand, Schauer mit Regen, Orkan am wildesten', () => {
    const p = Object.fromEntries(WEATHER_STATE_IDS.map((id) => [id, params(id)])) as Record<WeatherStateId, WeatherParams>;
    expect(p.flaute.waves).toBeLessThan(0.6); expect(p.flaute.wind).toBeLessThan(0.1); expect(WEATHER_STATES.flaute.mood.glass).toBe(1);
    expect(WEATHER_STATES.boe.mood.bank).toBe(1); expect(p.boe.wind).toBeGreaterThan(p.passat.wind); expect(p.boe.rain).toBe(0);
    expect(p.schauer.rain).toBeGreaterThan(0.7); expect(p.schauer.fury).toBe(0);
    for (const id of WEATHER_STATE_IDS) if (id !== 'orkan') { expect(p.orkan.waves, id).toBeGreaterThan(p[id].waves); expect(p[id].fury, id).toBe(0); }
    expect(p.orkan.fury).toBe(1);
  });

  it('der Regenbogen steht nur im Aufklaren, gut eine Minute, und blendet weich', () => {
    const run = newWeatherRun(1);
    for (const id of WEATHER_STATE_IDS) if (id !== 'aufklaren') { enterState(run, id); run.t = 60; expect(bowWindow(run), id).toBe(0); }
    enterState(run, 'aufklaren');
    let on = 0, prev = 0;
    expect(bowWindow(run)).toBe(0);
    for (let t = 0; t < 200; t += 0.5) { run.t = t; const k = bowWindow(run); if (k > 0.5) on += 0.5; expect(Math.abs(k - prev)).toBeLessThan(0.08); prev = k; }
    expect(on).toBeGreaterThan(60); expect(on).toBeLessThan(110); expect(prev).toBe(0);
  });

  it('Regie: `holdMood` legt die Sturmdecke über jeden Zustand, blendet weich ein und aus und gibt den Zustand unverändert frei', () => {
    const w = new Weather(new Scene()), at = new Vector3(); w.auto = false;
    w.setState('boe', 0); expect(w.mood.deck).toBe(0); expect(w.mood.bank).toBe(1);
    w.holdMood({ deck: 1, tower: 2.4 });
    let prev = 0, max = 0;
    for (let i = 0; i < 400; i++) { w.update(1 / 60, at); expect(w.mood.deck).toBeGreaterThanOrEqual(prev); max = Math.max(max, w.mood.deck - prev); prev = w.mood.deck; }
    expect(prev).toBe(1); expect(max).toBeLessThan(0.01); expect(w.mood.tower).toBeCloseTo(2.4, 6); expect(w.mood.bank).toBe(1);
    // ein Wechsel des Zustands unter der Regie: genannte Werte bleiben, die übrigen folgen dem neuen Zustand
    w.setState('klarheit', 0); expect(w.mood.deck).toBe(1); expect(w.mood.bank).toBe(0);
    w.holdMood(null);
    for (let i = 0; i < 400; i++) w.update(1 / 60, at);
    expect(w.mood).toEqual(WEATHER_STATES.klarheit.mood);
    w.holdMood({ deck: 0.4 }, true); expect(w.mood.deck).toBeCloseTo(0.4, 6); w.holdMood(null, true); expect(w.mood.deck).toBe(0);
  });

  it('Wetterleuchten: flackert ohne Blitzkanal und Donner nach und erlischt; unter der Sturmdecke kommt es von selbst, bei Klarheit nie', () => {
    const w = new Weather(new Scene()), at = new Vector3(); w.auto = false;
    w.glowAt(1000, 2000, 0.8); let top = 0, end = 0;
    for (let i = 0; i < 90; i++) { w.update(1 / 60, at); top = Math.max(top, w.glow); end = w.glow; }
    expect(top).toBeGreaterThan(0.5); expect(top).toBeLessThanOrEqual(0.8); expect(end).toBe(0); expect(w.bolts).toBe(0); expect(w.flash).toBe(0);
    const count = (id: WeatherStateId) => { const q = new Weather(new Scene()); q.setState(id, 0); q.run.until = 1e9; for (let i = 0; i < 3600; i++) q.update(1 / 60, at); return q.sheets; };
    expect(count('klarheit')).toBe(0); expect(count('orkan')).toBeGreaterThan(3); expect(count('boe')).toBeGreaterThan(2);
  });
});
