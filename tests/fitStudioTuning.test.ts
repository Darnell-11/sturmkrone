// Fit-Studio (4.9.5b): Vertrag zwischen dem Blender-Addon (schreibt src/data/heroHandTuned.ts und hand_tuned.json) und dem Spiel.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { FREE_HAND, HAND_TUNED, WEAPON_TUNE, weaponTune, type FingerTune, type PlaceTune } from '../src/data/heroHandTuned';
import { HERO_WEAPON_IDS } from '../src/entities/character/heroWeapons';

const finite = (v: number[]) => v.every((x) => Number.isFinite(x));
const place = (t: PlaceTune | undefined, maxP: number) => {
  if (!t) return;
  expect(t.p).toHaveLength(3); expect(t.r).toHaveLength(3);
  expect(finite([...t.p, ...t.r])).toBe(true);
  for (const x of t.p) expect(Math.abs(x)).toBeLessThanOrEqual(maxP);
  for (const x of t.r) expect(Math.abs(x)).toBeLessThanOrEqual(180);
};
const fingers = (f: FingerTune | null | undefined) => {
  if (!f) return;
  expect(finite([...f.curl, f.thumb, f.spread, ...f.wrist])).toBe(true);
  for (const x of f.curl) expect(x).toBeGreaterThanOrEqual(-30), expect(x).toBeLessThanOrEqual(120);
  expect(Math.abs(f.thumb)).toBeLessThanOrEqual(120);
  expect(Math.abs(f.spread)).toBeLessThanOrEqual(45);
  for (const x of f.wrist) expect(Math.abs(x)).toBeLessThanOrEqual(90);
};

describe('Fit-Studio: Waffen- und Fingerwerte', () => {
  it('die Datei trägt die Marken, zwischen die das Addon schreibt', () => {
    const src = readFileSync('src/data/heroHandTuned.ts', 'utf8');
    expect(src).toContain('// FIT-STUDIO:BEGIN');
    expect(src).toContain('// FIT-STUDIO:END');
    expect(src.indexOf('// FIT-STUDIO:BEGIN')).toBeLessThan(src.indexOf('// FIT-STUDIO:END'));
  });

  it('nur bekannte Waffen, alle Werte in sinnvollen Grenzen', () => {
    for (const [id, t] of Object.entries(WEAPON_TUNE)) {
      expect(HERO_WEAPON_IDS as readonly string[]).toContain(id);
      if (t.s !== undefined) { expect(t.s).toBeGreaterThanOrEqual(0.5); expect(t.s).toBeLessThanOrEqual(1.6); }
      place(t.hand?.r, 0.25); place(t.hand?.l, 0.25); place(t.holster, 0.3); place(t.scab, 0.3);
      if (t.lamp) { expect(finite(t.lamp)).toBe(true); for (const x of t.lamp) expect(Math.abs(x)).toBeLessThanOrEqual(0.3); }
      fingers(t.fingers?.r); fingers(t.fingers?.l);
    }
    fingers(FREE_HAND);
  });

  it('ohne Eintrag gibt es keine Werte (Spiel unverändert)', () => {
    expect(weaponTune(null)).toBeNull();
    expect(weaponTune('w_gibt_es_nicht')).toBeNull();
  });

  it('die Liste der Handarbeit stimmt mit hand_tuned.json überein (Schutz vor automatischen Läufen)', () => {
    const json = JSON.parse(readFileSync('tools/blender/hero495/hand_tuned.json', 'utf8')) as { teile: Record<string, unknown> };
    const inJson = Object.keys(json.teile).filter((k) => k.startsWith('w_')).sort();
    const inTs = HAND_TUNED.filter((k) => k.startsWith('w_')).slice().sort();
    expect(inTs).toEqual(inJson);
    expect(new Set(HAND_TUNED).size).toBe(HAND_TUNED.length);
  });
});
