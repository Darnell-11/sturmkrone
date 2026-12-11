// Patch 4.9.7a-Polish – Boot-Wappen, Welt-Lader-Panorama, Abstände im Menü und in der Seitenwahl, Krypta-Kamera und Kerzenlicht.
// Schutzregeln: das Panorama bleibt reines SVG/CSS (kein WebGL, keine Weichzeichner-Animation), Ebenen liegen im selben Raster,
// Linien-Verläufe in Nutzer-Koordinaten, die Galeone steht in 16:10 bis 21:9 ganz im Bild, die Krypta bekommt kein neues Licht.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  WL_BOX, WL_H, WL_HORIZON, WL_MOON, WL_SHIP, WL_W, citySvg, cloudSvg, glitterSvg, moonSvg, shipSvg, swellSvg, worldLoaderStage,
} from '../src/ui/worldLoaderArt';
import { aaaCrestSvg } from '../src/ui/aaaEmblem';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const root = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
/** Abschnitt einer CSS-Datei zwischen zwei Kommentar-Überschriften */
const section = (css: string, from: string, to: string) => css.slice(css.indexOf(from), css.indexOf(to));

describe('4.9.7a-Polish · Boot-Lader', () => {
  it('großes Wappen mit Kompassrose, Verlauf in Nutzer-Koordinaten, im index.html eingesetzt', () => {
    const svg = aaaCrestSvg('boot');
    expect(svg).toMatch(/class="aaa-emblem aaa-crest"/);
    expect(svg).toMatch(/<linearGradient id="boot-g" gradientUnits="userSpaceOnUse"/);
    expect(svg).not.toMatch(/gradientUnits="objectBoundingBox"/);
    const html = root('index.html');
    expect(html).toMatch(/<div class="ld-crest">/);
    expect(html).toContain(svg.slice(0, 200));
    // Leiste mit Filigran-Enden in beiden Ladestufen
    expect(html).toMatch(/<div class="aaa-meter ld-meter"><div class="bar aaa-progress"><i><\/i><\/div><\/div>/);
    expect(src('ui/loadingScreen.ts')).toMatch(/aaa-meter ld-meter/);
    expect(src('ui/worldLoadingScreen.ts')).toMatch(/<div class="aaa-meter wl-meter"><div class="aaa-progress"><i><\/i><\/div><\/div>/);
  });

  it('Rauch und Lichtschimmer bewegen sich nur über transform/opacity (läuft weiter, während Shader übersetzt werden)', () => {
    const css = src('ui/css/aaa.css');
    const boot = section(css, '/* ---------- Stufe 1', '/* ---------- Stufe 2');
    expect(boot.length).toBeGreaterThan(400);
    for (const k of ['ld-breathe', 'ld-turn']) {
      const kf = css.match(new RegExp(`@keyframes ${k} \\{([\\s\\S]*?)\\}\\s*\\}`));
      expect(kf, k).toBeTruthy();
      expect(kf![1]).not.toMatch(/filter|width|height|left|top|background/);
    }
  });
});

describe('4.9.7a-Polish · Welt-Lader als Panorama', () => {
  const stage = worldLoaderStage();

  it('vier Tiefen-Ebenen: Sturmhimmel mit Mond, Ankerglück, spiegelndes Meer, Galeone; dazu Nebel in drei Tiefen', () => {
    for (const c of ['wl-moon', 'wl-clouds', 'wl-city', 'wl-glit a', 'wl-glit b', 'wl-ship', 'wl-swell', 'wl-haze', 'wl-mist', 'wl-wisp']) {
      expect(stage, c).toContain(`class="wl-l ${c}"`.replace('wl-l wl-haze', 'wl-fogl wl-haze').replace('wl-l wl-mist', 'wl-fogl wl-mist').replace('wl-l wl-wisp', 'wl-fogl wl-wisp'));
    }
    // Ankerglück: Kathedrale mit Zwillingstürmen und Kuppel, Bastion, Palmen, warme Fenster, Spiegelung
    const city = citySvg();
    expect(city).toMatch(/fill="#f2b46a"/);
    expect(city).toMatch(/scale\(1 -1\)/);
    expect(city.match(/stroke-width="5" fill="none" stroke-linecap="round"/g)?.length).toBeGreaterThanOrEqual(4);
    expect(moonSvg()).toMatch(/r="44"/);
  });

  it('gleiches Bild bei jedem Laden (feste Startwerte) und einmal erzeugt', () => {
    expect(cloudSvg()).toBe(cloudSvg());
    expect(citySvg()).toBe(citySvg());
    expect(shipSvg()).toBe(shipSvg());
    expect(glitterSvg(31)).not.toBe(glitterSvg(57));
    expect(worldLoaderStage()).toBe(stage);
  });

  it('leichtgewichtig: Markup unter 200 KB, keine Bilddatei, kein Skript, kein Weichzeichner-Filter im SVG', () => {
    expect(stage.length).toBeLessThan(200_000);
    expect(stage).not.toMatch(/<image|<script|href="(?!#)|<filter|feGaussianBlur/);
  });

  it('jede Kennung ist im Dokument eindeutig (alle Ebenen stehen im selben HTML)', () => {
    const ids = [...stage.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
    for (const m of stage.matchAll(/url\(#([^)]+)\)|href="#([^"]+)"/g)) expect(ids, m[0]).toContain(m[1] ?? m[2]);
  });

  it('Verläufe auf Linien (stroke) stehen in Nutzer-Koordinaten (sonst verschwinden waagrechte Linien)', () => {
    const userSpace = new Set([...stage.matchAll(/<(?:linear|radial)Gradient id="([^"]+)" gradientUnits="userSpaceOnUse"/g)].map((m) => m[1]));
    const stroked = [...stage.matchAll(/stroke="url\(#([^)]+)\)"/g)].map((m) => m[1]);
    expect(stroked.length).toBeGreaterThan(0);
    for (const id of stroked) expect(userSpace.has(id), id).toBe(true);
  });

  it('Bildaufteilung: Galeone ganz im Bild von 16:10 bis 21:9, Mond über dem Horizont, Glitzerbahn unter dem Mond', () => {
    // sichtbarer Ausschnitt des Rasters 2560 × 1080 bei `cover` (Mitte bündig): 16:10 zeigt x 415 … 2145
    const visible = (aspect: number) => { const w = Math.min(WL_W, WL_H * aspect); return [WL_W / 2 - w / 2, WL_W / 2 + w / 2]; };
    const [l, r] = visible(16 / 10);
    const sternFlag = WL_SHIP.stern + 96 * WL_SHIP.scale, jibBoom = WL_SHIP.stern - 716 * WL_SHIP.scale;
    expect(sternFlag).toBeLessThan(r);
    expect(jibBoom).toBeGreaterThan(l);
    expect(WL_MOON.y + WL_MOON.r).toBeLessThan(WL_HORIZON - 200);
    expect(WL_BOX.glitter[0]).toBeLessThan(WL_MOON.x);
    expect(WL_BOX.glitter[0] + WL_BOX.glitter[2]).toBeGreaterThan(WL_MOON.x);
  });

  it('keine Vorsegel an der Galeone (Bugspriet nur mit Stagen), Bug zeigt auf Ankerglück', () => {
    const code = src('ui/worldLoaderArt.ts');
    expect(code).not.toMatch(/Klüver(?!baum)|Fock|jib\b/i);
    expect(shipSvg()).toMatch(/scale\(-0\.9 0\.9\)/);
  });

  it('CSS: Bühne im festen Raster, Ebenen bewegen sich nur über transform/opacity, kein animierter Weichzeichner', () => {
    const css = src('ui/css/aaa.css');
    const wl = section(css, '/* ---------- Stufe 2', '/* ---------- Hauptmenü');
    expect(wl).toMatch(/--u: max\(calc\(100vw \/ 2560\), calc\(100vh \/ 1080\)\)/);
    expect(wl).not.toMatch(/filter:\s*blur/);
    for (const m of wl.matchAll(/@keyframes (wl-[a-z]+) \{([\s\S]*?)\}\s*\}/g)) expect(m[2], m[1]).not.toMatch(/filter|left|top|width|height|background/);
    expect(wl).toMatch(/\.aaa-wload > \* \{ pointer-events: none !important; \}/);
    expect(wl).toMatch(/prefers-reduced-motion/);
  });

  it('Lader: echter Fortschritt und Lore bleiben; kein WebGL; Staub und warme Funken als 2D-Fläche', () => {
    const wl = src('ui/worldLoadingScreen.ts');
    expect(wl).toMatch(/worldLoaderStage\(\)/);
    expect(wl).toMatch(/new AaaMotes\(fx, \{ count: 20, rgb: \[242, 182, 110\]/);
    expect(wl).toMatch(/this\.sparks\.dispose\(\)/);
    expect(wl).not.toMatch(/WebGLRenderer|getContext\('webgl/);
    expect(wl).toMatch(/Math\.max\(this\.target/);
  });
});

describe('4.9.7a-Polish · Abstände, Lesbarkeit, Krypta', () => {
  const css = src('ui/css/aaa.css');

  it('Hauptmenü: mehr Luft über „STURMKRONE“ (+32 px) und eine präsentere Wortmarke', () => {
    expect(css).toMatch(/\.aaa-main \{[^}]*padding: max\(4\.2rem, env\(safe-area-inset-top/);
    expect(css).toMatch(/\.aaa-wordmark \{ margin: 0; font: 400 2\.35rem/);
    // schmale Bildschirme behalten den knappen Abstand
    expect(css).toMatch(/@media \(max-width: 720px\), \(max-height: 560px\) \{\s*\.aaa-main \{ padding: max\(1\.2rem/);
  });

  it('Seitenwahl: Titel tiefer (+33 px), die andere Karte bleibt lesbar und tritt trotzdem klar zurück', () => {
    expect(css).toMatch(/\.aaa-side \.sd-top \{ position: absolute; left: 0; right: 0; top: max\(4\.1rem/);
    const dim = css.match(/\.aaa-side\.focus-marine \.sd-card\.pirat, \.aaa-side\.focus-pirat \.sd-card\.marine \{ opacity: ([\d.]+);/);
    expect(dim).toBeTruthy();
    const o = Number(dim![1]);
    expect(o).toBeGreaterThanOrEqual(0.55);
    expect(o).toBeLessThanOrEqual(0.72);
    // Fokus bleibt sichtbar: Goldrand und Anheben nur an der gewählten Karte
    expect(css).toMatch(/\.aaa-side\.focus-marine \.sd-card\.marine, \.aaa-side\.focus-pirat \.sd-card\.pirat \{ border-color: var\(--aaa-line\); transform: translateY\(-4px\); \}/);
  });

  it('Krypta: Kamera 10–15 % näher entlang der Blickachse, Kerzen-Fülllicht vorn – kein neues Licht, nichts Neues je Bild', () => {
    const c = src('world/cryptStage.ts');
    const pull = Number(c.match(/camPull: ([\d.]+),/)![1]);
    expect(pull).toBeGreaterThanOrEqual(0.1);
    expect(pull).toBeLessThanOrEqual(0.15);
    expect(c).toMatch(/this\.lantern\.position\.set\(\.\.\.C\.candle\.lanternPos\)/);
    expect(c).not.toMatch(/PointLight\(|SpotLight\(|DirectionalLight\(|AmbientLight\(|HemisphereLight\(/);
    const frame = c.slice(c.indexOf('override frame('), c.indexOf('showFigure('));
    expect(frame).not.toMatch(/new [A-Z]/);
    expect(c).toMatch(/const _fw = new Vector3\(\);/);
  });

  it('Editor und Einstellungen bleiben unberührt (keine Polish-Regeln dort)', () => {
    expect(src('ui/css/aaa.css')).not.toMatch(/\.editor|\.settings|\.screen\.set/);
  });
});
