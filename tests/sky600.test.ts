import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Color, Scene, Vector3 } from 'three';
import { migrateSave } from '../src/core/save/migrations';
import { createSave } from '../src/core/save/types';
import { cloudArea, MOON, moonAngle, moonLightK, moonLit, moonName, moonPhase, newSkySample, sampleSky } from '../src/data/skyLook';
import { fogShared, HAZE_GLSL } from '../src/render/atmosphere';
import { buildCoverField, coverBlobs, coverPixels, COVER } from '../src/render/cloudField';
import { newCloudState } from '../src/render/cloudPass';
import { GERSTNER_GLSL, gerstnerCPU } from '../src/world/ocean';
import { createPalette, samplePalette } from '../src/world/timeOfDay';
import { Weather } from '../src/world/weather';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const hsl = (s: ArrayLike<number>, i: number) => new Color(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]).getHSL({ h: 0, s: 0, l: 0 });
const lum = (s: ArrayLike<number>, i: number) => s[i * 3] * 0.2126 + s[i * 3 + 1] * 0.7152 + s[i * 3 + 2] * 0.0722;

describe('Update 6.0: Himmel, Mond und Dunst', () => {
  it('der Himmelsverlauf läuft stetig durch den ganzen Tag (auch über Mitternacht), alle Werte gültig', () => {
    const a = newSkySample(), b = newSkySample();
    sampleSky(0, a);
    for (let h = 0.02; h <= 24.001; h += 0.02) {
      sampleSky(h, b);
      for (let k = 0; k < a.length; k++) { expect(Number.isFinite(b[k]) && b[k] >= 0 && b[k] <= 1.001).toBe(true); expect(Math.abs(b[k] - a[k])).toBeLessThan(0.06); }
      a.set(b);
    }
  });

  it('Morgenrot: Saphir im Zenit, Lavendel, Rosenrot und Pfirsich, Bernstein über der Wasserlinie', () => {
    const s = sampleSky(5.75, newSkySample());
    const zen = hsl(s, 4), low = hsl(s, 0), mid = hsl(s, 2);
    expect(zen.h).toBeGreaterThan(0.56); expect(zen.h).toBeLessThan(0.68);        // Blau
    expect(low.h).toBeGreaterThan(0.03); expect(low.h).toBeLessThan(0.12);        // Bernstein
    expect(mid.h).toBeGreaterThan(0.68);                                          // Lavendel bis Rosa
    expect(lum(s, 0)).toBeGreaterThan(lum(s, 4) * 4);
  });

  it('Abendrot: Purpurviolett oben, Karmin und Koralle, Kupfergold am Horizont', () => {
    const s = sampleSky(18.2, newSkySample());
    const zen = hsl(s, 4), upper = hsl(s, 3), mid = hsl(s, 2), low = hsl(s, 0);
    expect(zen.h).toBeGreaterThan(0.64); expect(zen.h).toBeLessThan(0.78);
    expect(upper.h).toBeGreaterThan(0.76);
    expect(mid.h < 0.05 || mid.h > 0.93).toBe(true);
    expect(low.h).toBeGreaterThan(0.05); expect(low.h).toBeLessThan(0.12); expect(low.s).toBeGreaterThan(0.8);
  });

  it('der Mond wandert in acht Spieltagen durch alle Phasen und bleibt immer sichtbar', () => {
    expect(moonLit(moonPhase(0))).toBeCloseTo(1, 6); expect(moonName(moonPhase(0))).toBe('Vollmond');
    expect(moonLit(moonPhase(MOON.cycle / 2))).toBeCloseTo(MOON.minLit, 6);
    expect(moonPhase(MOON.cycle + 1.25)).toBeCloseTo(moonPhase(1.25), 9);
    let prev = moonLit(moonPhase(0));
    for (let d = 0; d < 16; d += 0.05) { const l = moonLit(moonPhase(d)); expect(l).toBeGreaterThanOrEqual(MOON.minLit - 1e-9); expect(Math.abs(l - prev)).toBeLessThan(0.05); prev = l; expect(moonLightK(moonPhase(d))).toBeGreaterThanOrEqual(MOON.lightMin); }
    // abnehmend und zunehmend beleuchten verschiedene Seiten
    expect(Math.sign(moonAngle(moonPhase(2)))).toBe(-Math.sign(moonAngle(moonPhase(6))));
    expect(new Set(Array.from({ length: 8 }, (_, d) => moonName(moonPhase(d)))).size).toBeGreaterThanOrEqual(5);
  });

  it('der Mond zieht flach: sein Pfad reicht bis an den Horizont', () => {
    const p = createPalette(); let max = 0;
    for (let h = 0; h < 24; h += 0.1) { samplePalette(h, p); max = Math.max(max, p.moonDir.y); }
    // höchster Stand 35 – 45° (vorher in Wahrheit 76°: die Neigung der Bahn zählt mit)
    const deg = Math.asin(max) * 57.2958; expect(deg).toBeGreaterThan(35); expect(deg).toBeLessThan(45);
  });

  it('Bedeckungsfeld ist gleichverteilt: die Schwelle 1 − x lässt genau den Anteil x bedeckt; Sturm schließt den Himmel', () => {
    const f = buildCoverField(128);
    for (const area of [0.15, 0.3, 0.6]) { let n = 0; for (const v of f) if (v / 255 > 1 - area) n++; expect(n / f.length).toBeGreaterThan(area - 0.03); expect(n / f.length).toBeLessThan(area + 0.03); }
    expect(buildCoverField(64)).toEqual(buildCoverField(64));
    // keine Wolkenfetzen: bei Schönwetter stehen wenige große Wolken am Himmel, kein Krümel unter gut 600 m Durchmesser
    const F = buildCoverField();
    for (const area of [0.07, 0.12, 0.2, 0.3]) {
      const b = coverBlobs(F, area), small = coverPixels(600);
      expect(b.length, `Bedeckung ${area}`).toBeLessThan(16);
      expect(b.filter((n) => n < small).reduce((x, y) => x + y, 0) / b.reduce((x, y) => x + y, 0), `Krümel bei ${area}`).toBeLessThan(0.03);
    }
    expect(COVER.tile).toBe(16384);
    expect(cloudArea(0.3, 0)).toBeLessThan(0.3); expect(cloudArea(1, 1)).toBeGreaterThan(1);
  });
});

describe('Update 6.0: keine schwebenden Nebelkörper mehr über offener See', () => {
  it('Dunst, Nebelbänke und Wolkenwand sind ohne Wetterzelle neutral (Materialien ohne Uniforms lesen 0)', () => {
    expect(fogShared.skFogWarm.value.length()).toBe(0); expect(fogShared.skFogCool.value.length()).toBe(0); expect(fogShared.skFogBk.value.length()).toBe(0);
    for (const b of fogShared.skBank.value) expect(b.w).toBe(0);
    for (const c of newCloudState().cells) expect(c.w).toBe(0);
    // three.js: `new Vector4()` hat w = 1 – Stärke-Plätze dürfen nie so beginnen
    expect(src('world/ocean.ts')).toContain('uBioA: { value: Array.from({ length: BIO_AREAS }, () => new Vector4(0, 0, 1, 0)) }');
    // Potenzen im Dunst nur mit Untergrenze (NaN-Schutz)
    for (const m of HAZE_GLSL.matchAll(/pow\(\s*([a-z]+)/g)) expect(m[1]).toBe('max');
  });

  it('die alten Nebel-Netze sind aus der Laufzeit: keine Rand-Sprites, keine Nebelscheiben, keine Wandplatten der Wetterzellen', () => {
    expect(src('world/worldEdge.ts')).not.toMatch(/new Sprite|SpriteMaterial/);
    const view = src('world/worldEventView.ts');
    expect(view).not.toMatch(/fogDisc|fogBlob|cloudWall|stormWall|new SphereGeometry\([^)]*\)[^;]*[Nn]ebel/);
  });

  it('Wetterwechsel im Spiel: 30 bis 60 Sekunden, stetig, der Admin-Orkan steht nie im Spielstand', () => {
    const w = new Weather(new Scene()), at = new Vector3(); w.auto = false;
    w.setWeather('klar', true);
    const x0 = w.p.waves; w.setState('schauer');
    let prev = x0, t = 0;
    for (; t < 90 && w.transition < 1; t += 1 / 60) { w.update(1 / 60, at); expect(Math.abs(w.p.waves - prev)).toBeLessThan(0.01); prev = w.p.waves; }
    expect(t).toBeGreaterThanOrEqual(30); expect(t).toBeLessThanOrEqual(60);
    expect(w.p.rain).toBeGreaterThan(0.6);
    w.force('orkan', 3600, true); w.update(1 / 60, at);
    expect(w.p.fury).toBeGreaterThan(0.9); expect(w.savedTarget).toBe('regen');
    w.setState('klarheit'); expect(w.target).toBe('orkan'); expect(w.savedTarget).toBe('klar');
  });
});

describe('Update 6.0: Meer', () => {
  it('Wellen im Shader und auf der CPU sind dieselben (Flaute bis Orkan)', () => {
    // der erzeugte Shader-Text wird als JavaScript gerechnet: jede Änderung an nur einer Seite fällt auf
    const body = GERSTNER_GLSL.slice(GERSTNER_GLSL.indexOf('float hs ='), GERSTNER_GLSL.indexOf('nrm = normalize'))
      .replace(/disp \+= vec3\((.*?), (A \* sf), (.*?)\);/g, 'D.x += $1; D.y += $2; D.z += $3;').replace(/\bfloat /g, 'let ').replace(/\/\/.*$/gm, '');
    const run = new Function('p', 'uTime', 'uWaveScale', `const D = { x: 0, y: 0, z: 0 }, n = { x: 0, y: 1, z: 0 }, dist = 0; let crest = 0;
      const { sin, cos, min, max } = Math, clamp = (v, a, b) => min(b, max(a, v)), smoothstep = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
      ${body}
      return D;`) as (p: { x: number; y: number }, t: number, s: number) => { x: number; y: number; z: number };
    const o = { x: 0, y: 0, z: 0 };
    for (const s of [0.42, 1, 1.62, 2.7, 4.3]) for (let i = 0; i < 40; i++) {
      const x = Math.sin(i * 12.9) * 400, z = Math.cos(i * 7.7) * 400, t = i * 3.1;
      gerstnerCPU(x, z, t, s, o); const g = run({ x, y: z }, t, s);
      expect(g.x).toBeCloseTo(o.x, 1); expect(g.y).toBeCloseTo(o.y, 1); expect(g.z).toBeCloseTo(o.z, 1);
    }
  });

  it('neue Schaum- und Leuchtrechnung ohne NaN-Fallen: jede Potenz hat eine Untergrenze', () => {
    const s = src('world/ocean.ts'), part = s.slice(s.indexOf('float skFz = 1.0;'), s.indexOf('diffuseColor.rgb = mix(skBase, uFoam'));
    expect(part.length).toBeGreaterThan(2000);
    for (const m of part.matchAll(/pow\((\w+)/g)) expect(m[1]).toBe('max');
  });
});

describe('Update 6.0: Spieltag im Spielstand', () => {
  it('beginnt bei 0, fehlt er (alte Stände), wird er ergänzt, Unsinn wird bereinigt', () => {
    const s = createSave('Fynn', 'pirat', '6.0');
    expect(s.world.day).toBe(0);
    const load = (day: unknown) => { const o = JSON.parse(JSON.stringify(s)); if (day === undefined) delete o.world.day; else o.world.day = day; const r = migrateSave(o, '6.0'); if (!r.ok) throw new Error(r.error); return r.data.world.day; };
    expect(load(undefined)).toBe(0); expect(load(17)).toBe(17); expect(load(3.7)).toBe(3); expect(load(-4)).toBe(0); expect(load('x')).toBe(0); expect(load(1e12)).toBe(99999);
  });
});
