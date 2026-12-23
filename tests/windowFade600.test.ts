// 6.0: Fenster und HUD gehen weich auf und zu, ohne dem Spiel Tasten oder Klicks wegzunehmen
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const src = (f: string) => readFileSync(`src/ui/${f}`, 'utf-8');

describe('6.0 Fenster-Blende', () => {
  it('Fenster und HUD blenden über die Deckkraft, `display` wechselt erst danach', () => {
    expect(src('css/screens.css')).toMatch(/\.screen \{ transition: opacity 0\.17s ease-out, display 0\.17s allow-discrete; \}/);
    expect(src('css/screens.css')).toMatch(/@starting-style \{ \.screen \{ opacity: 0; \}/);
    expect(src('css/hud.css')).toMatch(/\.hud \{ transition: opacity 0\.35s ease-out, display 0\.17s allow-discrete; \}/);
  });
  it('ein schließendes Fenster nimmt nichts mehr an', () => {
    expect(src('css/screens.css')).toMatch(/\.screen\[hidden\] \{ opacity: 0; pointer-events: none !important; \}/);
    expect(src('css/hud.css')).toMatch(/\.hud\[hidden\] \{[^}]*pointer-events: none !important; \}/);
    expect(src('menus.ts')).toMatch(/this\.screen\.hidden = true;\s*this\.screen\.inert = true;/);
    expect(src('menus.ts')).toMatch(/this\.screen\.hidden = false;\s*this\.screen\.inert = false;/);
  });
  it('Gesichter blenden nur beim ersten Mal ein', () => {
    expect(src('portraitRenderer.ts')).toMatch(/addEventListener\?\.\('animationend', \(\) => im\.classList\.remove\('fresh'\)/);
  });
});
