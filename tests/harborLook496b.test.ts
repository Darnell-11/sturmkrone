// Patch 4.9.6b, Hafen-Korrekturen: (1) Standardfigur ohne Kopftuch mit von Hand eingepasster Frisur, (2) Figuren im Tageslicht der Welt
// (Hafen-Sonne) – weniger Halbkugel-Licht, Stoff-Schimmer und Himmelsspiegelung, etwas mehr Sonne, damit Falten und der Kontrast von hellem
// Stoff und dunklem Leder lesbar bleiben. Ohne neue Shader-Programme: eine geteilte Uniform (uHeroWorld); Nacht, Sturm und alle
// Studio-Bühnen (Editor, Face-Off, Vorschau) bleiben exakt bei 1.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HARBOR_HAIR, defaultLook, harborStandardLook } from '../src/data/characterParts';
import { heroOutfit } from '../src/data/heroWear';
import { HERO_DAYLIGHT, heroDaylight } from '../src/data/lightLook';
import { toonShared } from '../src/render/toon';

describe('4.9.6b Standardfigur im Hafen', () => {
  const tuned = Object.keys(JSON.parse(readFileSync('tools/blender/hero495/hand_tuned.json', 'utf8')).teile as Record<string, unknown>);

  it('trägt keine Kopfbedeckung, sondern eine von Hand eingepasste Frisur (beide Grundfiguren)', () => {
    for (const g of ['male', 'female'] as const) {
      const look = harborStandardLook(g);
      const o = heroOutfit(look);
      expect(look.gender).toBe(g);
      expect(o.hat).toBeNull();
      expect(o.hair).toBe(HARBOR_HAIR[g]);
      expect(tuned).toContain(`hair_${HARBOR_HAIR[g]}_${g}`);
      expect([o.top, o.legs, o.feet, o.hands, o.cape, o.beard]).toEqual(['leinenhemd', 'leder', 'lederschuh', null, null, null]);
      // nur hand_tuned-Zubehör (Ohrring)
      for (const a of o.acc) expect(tuned).toContain(`acc_${a}_${g}`);
    }
  });

  it('Titel-Figur und Vorschau ohne Spielstand nutzen sie; Editor-Start und Standard-Aussehen bleiben unverändert', () => {
    const game = readFileSync('src/core/game.ts', 'utf8');
    expect(game).toMatch(/setCharactersSteps\(this\.assets, harborStandardLook\(\)/);
    expect(game).toMatch(/this\.world\.playerLook \?\? harborStandardLook\(\)/);
    expect(game).not.toMatch(/randomLook\(Math\.random, 'pirat'\)/);
    expect(game).toMatch(/look: underwearLook\(createSave\('Fynn', 'pirat', GAME_VERSION\)\.player\.look\)/);
    expect(defaultLook('pirat').hat).toBe('dreispitz');
  });
});

describe('4.9.6b Figuren im Hafenlicht', () => {
  it('volles Tageslicht dämpft Umgebung, Schimmer und Spiegelung und hebt die Sonne leicht an', () => {
    const [amb, sheen, env, sun] = heroDaylight(1, 0);
    expect(amb).toBeCloseTo(1 - HERO_DAYLIGHT.amb, 6);
    expect(sheen).toBeCloseTo(1 - HERO_DAYLIGHT.sheen, 6);
    expect(env).toBeCloseTo(1 - HERO_DAYLIGHT.env, 6);
    expect(sun).toBeCloseTo(1 + HERO_DAYLIGHT.sun, 6);
    // Grenzen: Figuren dürfen nie stumpf oder ausgebrannt werden
    expect(amb).toBeGreaterThanOrEqual(0.4);
    expect(sheen).toBeGreaterThanOrEqual(0.4);
    expect(env).toBeGreaterThanOrEqual(0.6);
    expect(sun).toBeLessThanOrEqual(1.2);
  });

  it('Nacht, verdeckte Sonne und Sturm bleiben genau beim alten Licht', () => {
    expect(heroDaylight(0, 0)).toEqual([1, 1, 1, 1]);
    expect(heroDaylight(1, 1)).toEqual([1, 1, 1, 1]);
    expect(heroDaylight(-0.3, 0)).toEqual([1, 1, 1, 1]);
    const half = heroDaylight(0.5, 0);
    expect(half[0]).toBeCloseTo(1 - HERO_DAYLIGHT.amb * 0.5, 6);
    expect(half[3]).toBeCloseTo(1 + HERO_DAYLIGHT.sun * 0.5, 6);
  });

  it('schreibt in ein vorhandenes Feld (keine Speicheranforderung je Bild)', () => {
    const out: [number, number, number, number] = [0, 0, 0, 0];
    expect(heroDaylight(1, 0, out)).toBe(out);
  });

  it('geteilte Uniform beginnt bei 1, die Studio-Bühnen halten sie bei 1 und geben den Weltwert zurück', () => {
    expect(toonShared.heroWorld.value.toArray()).toEqual([1, 1, 1, 1]);
    const studio = readFileSync('src/render/studioLook.ts', 'utf8');
    expect(studio).toMatch(/heroWorld\.value\.set\(1, 1, 1, 1\)/);
    expect(studio).toMatch(/heroWorld\.value\.set\(s\.heroWorld\[0\]/);
    expect(readFileSync('src/world/environment.ts', 'utf8')).toMatch(/heroDaylight\(pal\.sunVis, greyK/);
  });

  it('nur Figuren-Shader nutzen die Uniform – Metall behält seine Spiegelung, kein neuer Schlüssel', () => {
    const src = readFileSync('src/render/toon.ts', 'utf8');
    expect(src.match(/\* uHeroWorld\.x;/g)).toHaveLength(1);
    expect(src.match(/\* uHeroWorld\.y;/g)).toHaveLength(2);
    expect(src.match(/mix\(uHeroWorld\.z, 1\.0, skMetal\)/g)).toHaveLength(2);
    expect(src).toMatch(/#ifdef SK_CHAR\s+vec3 skDC = directLight\.color \* uHeroWorld\.w;/);
    // deklariert nur im Figuren-Zweig, kein Teil des Programm-Schlüssels
    expect(src).toMatch(/uniform vec3 uHeroFront;\\nuniform vec4 uHeroWorld;/);
    expect(src).not.toMatch(/progKey[^\n]*heroWorld/i);
  });
});
