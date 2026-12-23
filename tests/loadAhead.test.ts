import { describe, expect, it } from 'vitest';
import { loadAhead } from '../src/core/loadAhead';

const keys = Array.from({ length: 30 }, (_, i) => `t${i}`);
/** Server-Attrappe: jede Antwort dauert ihre eigene Zeit, gezählt wird, was zugleich unterwegs ist */
function server(bad: readonly string[] = [], sync = false) {
  const s = { now: 0, peak: 0, asked: [] as string[], load: (k: string): Promise<string> => {
    s.asked.push(k); s.peak = Math.max(s.peak, ++s.now);
    if (sync && bad.includes(k)) { s.now--; throw new Error(k); }
    return new Promise((ok, no) => setTimeout(() => { s.now--; if (bad.includes(k)) no(new Error(k)); else ok(`<${k}>`); }, 1 + (Number(k.slice(1)) * 7) % 5));
  } };
  return s;
}
const all = async (s: ReturnType<typeof server>, n: number, work = async () => {}) => {
  const get = loadAhead(keys, s.load, n), out: string[] = [];
  for (const k of keys) { try { out.push(await get(k)); } catch (e) { out.push(`!${(e as Error).message}`); } await work(); }
  return out;
};

describe('Laden mit Vorausgriff', () => {
  it('liefert jede Datei genau einmal und in der Reihenfolge der Liste', async () => {
    const s = server();
    expect(await all(s, 8)).toEqual(keys.map((k) => `<${k}>`));
    expect(s.asked).toEqual(keys);
  });
  it('hat höchstens n Anfragen zugleich unterwegs, auch bei langsamer Verarbeitung', async () => {
    for (const n of [1, 3, 8]) { const s = server(); await all(s, n, () => new Promise((r) => setTimeout(r, 1))); expect(s.peak).toBeLessThanOrEqual(n); if (n > 1) expect(s.peak).toBeGreaterThan(1); }
  });
  it('startet die nächsten, während die erste verarbeitet wird, und nicht die ganze Liste', async () => {
    const s = server(), get = loadAhead(keys, s.load, 4);
    await get('t0');
    expect(s.asked).toEqual(['t0', 't1', 't2', 't3', 't4']);
  });
  it('ein fehlender Teil reißt die anderen nicht mit, auch wenn er früher scheitert als er gebraucht wird', async () => {
    for (const sync of [false, true]) {
      const lost: unknown[] = [], note = (e: unknown) => lost.push(e);
      process.on('unhandledRejection', note);
      const out = await all(server(['t4', 't5', 't29'], sync), 8, () => new Promise((r) => setTimeout(r, 3)));
      await new Promise((r) => setTimeout(r, 5));
      process.off('unhandledRejection', note);
      expect(out).toEqual(keys.map((k) => (['t4', 't5', 't29'].includes(k) ? `!${k}` : `<${k}>`)));
      expect(lost).toEqual([]);
    }
  });
  it('lädt auch Übersprungenes und Fremdes richtig', async () => {
    const s = server(), get = loadAhead(keys, s.load, 3);
    expect(await get('t5')).toBe('<t5>'); expect(await get('t99')).toBe('<t99>'); expect(await get('t5')).toBe('<t5>');
  });
});
