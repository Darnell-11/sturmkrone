// 4.9.7b: Prüfungen des AAA-HUDs – ein Kartensystem, keine Holz-/Pergament-Altlasten, neues Emblem, Sicherheitszone für Ultra-Wide
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const files = (dir: string, ext: string): string[] => readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile() && d.name.endsWith(ext))
  .map((d) => relative(ROOT, join(d.parentPath, d.name)).split(sep).join('/'));
const CSS = files('src/ui/css', '.css');
const UI_TS = files('src', '.ts');

describe('4.9.7b · Altlasten (Holz, Pergament, Messing)', () => {
  it('kein CSS nutzt die alten Holz-/Pergament-/Tau-/Messing-Tokens', () => {
    for (const f of CSS) expect(read(f), f).not.toMatch(/var\(--(wood|tex-|parch|rope|brass|mahog)/);
  });

  it('die alten Klassen (.parchment, .worldmap, .wood*) sind gelöscht – weder als Regel noch im Markup', () => {
    for (const f of CSS) expect(read(f), f).not.toMatch(/\.(parchment|worldmap|wood[a-z-]*)\b/);
    for (const f of UI_TS) expect(read(f), f).not.toMatch(/class="[^"]*\b(parchment|worldmap)\b/);
  });

  it('keine Messing-/Holz-Klassen mehr im Markup oder in den Stilen (Hauptknopf heißt .gilt)', () => {
    for (const f of CSS) expect(read(f), f).not.toMatch(/\.(brass|c-brass|wood[a-z-]*|parchment)\b|aimbrass/);
    for (const f of UI_TS.filter((p) => p.startsWith('src/ui/') || p === 'src/data/touchLayout.ts')) expect(read(f), f).not.toMatch(/\bbrass\b/);
  });

  it('tokens.css kennt keine Holz-Tokens mehr', () => {
    expect(read('src/ui/css/tokens.css')).not.toMatch(/--(wood|tex-|parch|rope|brass|mahog)[a-z0-9-]*\s*:/);
  });

  it('gelöschte Dateien bleiben gelöscht', () => {
    for (const f of ['src/ui/logoSvg.ts', 'scripts/build-logo.mjs', 'pwa-assets.config.ts', 'src/ui/talentScreen.ts', 'src/ui/skillTree.ts', 'src/ui/skillIcons.ts']) expect(existsSync(join(ROOT, f)), f).toBe(false);
  });
});

describe('4.9.7b · genau ein Kartensystem', () => {
  it('eine Zeichenlogik: Minikarte und Weltkarte holen Inselbild, Farben und Spielerpfeil aus ui/seaChart.ts', () => {
    const mini = read('src/ui/minimap.ts'), world = read('src/ui/worldMapDraw.ts');
    expect(mini).toMatch(/from '\.\/seaChart'/);
    expect(world).toMatch(/from '\.\/seaChart'/);
    for (const src of [mini, world]) {
      expect(src).toContain('chartIsland');
      expect(src).toContain('chartPlayer');
      // keine eigenen Inselfarben-Tabellen mehr
      expect(src).not.toMatch(/KIND_(COLOR|FILL)\s*[:=]/);
    }
    // nur seaChart zeichnet Inseln
    const painters = UI_TS.filter((f) => /export function chartIsland\b|function drawIsland\b/.test(read(f)));
    expect(painters).toEqual(['src/ui/seaChart.ts']);
  });

  it('keine zweite Karte: kein Logbuch-/Regionskarten-Fenster, keine Modi „region“/„world“, keine doppelte Umrechnung', () => {
    expect(read('src/ui/menus.ts')).not.toMatch(/showMap\s*\(/);
    expect(read('src/ui/minimap.ts')).not.toMatch(/export function drawMap\b|'region'|worldToScreen\b|screenToWorld\b/);
    const transforms = UI_TS.filter((f) => /export (const|function) (worldToScreen|screenToWorld)/.test(read(f)));
    expect(transforms).toEqual(['src/ui/mapView.ts']);
  });

  it('eine Datenquelle: beide Karten nutzen Game.chartIslands()', () => {
    const g = read('src/core/game.ts');
    expect(g).toMatch(/drawMiniMap\([^)]*this\.chartIslands\(\)/);
    expect(g).toMatch(/islands: this\.chartIslands\(\)/);
  });

  it('der Nebel der Weltkarte nutzt den Startradius der Regel', () => {
    expect(read('src/ui/worldMapDraw.ts')).toContain('DISCOVERY.startRadius');
  });
});

describe('4.9.7b · Emblem und Sicherheitszone', () => {
  it('neues Emblem: Tab-Icon, Pause, Hauptmenü, Trailer; Datei ≤ 40 KB', () => {
    const html = read('index.html');
    expect(html).toContain('favicon_sturmkrone.png');
    expect(html).toContain('apple_touch_sturmkrone.png');
    expect(statSync(join(ROOT, 'public/sturmkrone_emblem.webp')).size).toBeLessThanOrEqual(40 * 1024);
    const menus = read('src/ui/menus.ts');
    expect(menus).toMatch(/pause-brand">\$\{aaaEmblem\('pause'\)\}/);
    expect(menus).toMatch(/aaa-brand">\$\{aaaEmblem\(\)\}/);
    expect(read('src/ui/introTrailer.ts')).toMatch(/aaaEmblem\('tr-emblem'\)/);
  });

  it('HUD: mittige Sicherheitszone 2 200 – 2 400 px, schlanke Tafeln ohne Weichzeichner', () => {
    const max = Number(/--hud-safe-max:\s*(\d+)px/.exec(read('src/ui/css/tokens.css'))?.[1]);
    expect(max).toBeGreaterThanOrEqual(2200);
    expect(max).toBeLessThanOrEqual(2400);
    const hud = read('src/ui/css/hud.css');
    expect(hud).toMatch(/\.hud \{[^}]*margin-inline: auto/);
    // 16:9 und 21:9 an den Rändern, erst ab 12:5 (32:9) begrenzt
    expect(hud).toMatch(/@media \(min-aspect-ratio: 12\/5\) \{ \.hud \{ max-width: var\(--hud-safe-max\); \} \}/);
    expect(hud).not.toMatch(/backdrop-filter/);
    expect(read('src/ui/css/tokens.css')).toMatch(/--glass: rgba\(11, 14, 18, 0\.8\)/);
  });

  it('Schiffstafel nimmt den Zeiger an (Erklärung beim Überfahren/Antippen), Chat auf See über dem Steuerkompass', () => {
    // `.hud` schaltet den Zeiger ab; ohne eigene Freigabe kam `pointerenter`/`click` an der Tafel nie an
    expect(read('src/ui/css/hud.css')).toMatch(/\.hud-ship \{[^}]*pointer-events: auto/);
    const social = read('src/ui/css/social.css');
    expect(social).toMatch(/\.hud-bl\.with-chat \{[^}]*flex-direction: column/);
    expect(social).toMatch(/\.hud-bl\.with-chat \.hud-chat \{[^}]*order: -1/);
  });
});
