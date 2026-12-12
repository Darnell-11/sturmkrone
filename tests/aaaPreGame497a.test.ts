// Patch 4.9.7a – AAA-Designsystem, zweistufiges Laden, Hauptmenü, Trailer-Hülle, Seitenwahl, Krypta-Charakterwahl.
// Schutzregeln: eine Quelle der Farben (CSS ↔ TS), 0 Bytes Hafen vor „Welt betreten“, kein Trailer-Video solange die Datei fehlt,
// die Krypta bleibt shader-sauber (erbt die Studio-Bühne, keine Hafen-Dateien) und alles vor dem Spiel wird beim Weltstart abgebaut.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AAA_THEME, UI_THEME } from '../src/ui/uiTheme';
import { INTRO_TRAILER_CONFIG, INTRO_TEST_PARAM, introAutoplay, trailerLength } from '../src/data/introTrailer';
import { LORE_LINES, WORLD_LOAD_STEPS } from '../src/data/worldLore';
import { CREDIT_SECTIONS } from '../src/data/credits';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const body = (code: string, head: string) => {
  const i = code.indexOf(head);
  expect(i, `${head} fehlt`).toBeGreaterThan(-1);
  // bis zur nächsten Methode auf Klassenebene (zwei Leerzeichen Einzug)
  const rest = code.slice(i + head.length);
  const end = rest.search(/\n {2}(?:private |protected |async |get |set |static )?[a-zA-Z]+\(|\n {2}\/\*\*/);
  return rest.slice(0, end < 0 ? undefined : end);
};

describe('4.9.7a · Designsystem: eine Quelle der Farben', () => {
  it('die CSS-Werte `--aaa-*` und der TS-Spiegel AAA_THEME stimmen überein (Obsidian, Glas, Eisen, Altgold, Elfenbein, Schiefer)', () => {
    const css = src('ui/css/aaa.css');
    for (const [k, v] of Object.entries(AAA_THEME)) {
      const m = css.match(new RegExp(`--aaa-${k}:\\s*([^;]+);`));
      expect(m, `--aaa-${k} fehlt`).toBeTruthy();
      expect(m![1].trim().toLowerCase()).toBe(v.toLowerCase());
    }
    expect(AAA_THEME.obsidian).toBe('#0b0e12');
    expect(AAA_THEME.gold).toBe('#c29b57');
    expect(AAA_THEME['gold-dim']).toBe('#8c6d38');
    expect(AAA_THEME.ink).toBe('#eae3d2');
    expect(AAA_THEME['ink-2']).toBe('#98a0aa');
  });

  it('Editor-Skin: die `--skt-*`-Werte in theme.css stimmen mit UI_THEME überein (Editor-Kern unverändert, nur die Haut)', () => {
    const css = src('ui/css/theme.css');
    for (const [k, v] of Object.entries(UI_THEME.color)) {
      const m = css.match(new RegExp(`--skt-${k}:\s*([^;]+);`));
      expect(m, `--skt-${k} fehlt`).toBeTruthy();
      expect(m![1].trim().toLowerCase()).toBe(v.toLowerCase());
    }
  });

  it('Linien-Wappen: Strich-Verläufe in Nutzer-Koordinaten (sonst verschwinden exakt senkrechte/waagrechte Linien – Hüllbox 0 breit)', () => {
    for (const f of ['ui/factionSelect.ts']) {
      const code = src(f);
      const grads = code.match(/<linearGradient [^>]*>/g) ?? [];
      expect(grads.length, f).toBeGreaterThan(0);
      for (const g of grads) expect(g, f).toMatch(/gradientUnits="userSpaceOnUse"/);
    }
    // 4.9.7b-Logo: das Logo ist die freigestellte Krone als Bild (kein Linien-Wappen, kein Medaillon) – keine Verläufe mit Hüllbox-Koordinaten
    expect(src('ui/aaaCrown.ts')).not.toMatch(/gradientUnits="objectBoundingBox"/);
    expect(src('ui/aaaCrown.ts')).toContain('sturmkrone_crown.webp');
    // 4.9.7a-Boot: der Boot-Lader zeigt das Key Art statt eines Linien-Wappens – in index.html steht kein Verlauf mit Hüllbox-Koordinaten
    const boot = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    expect(boot).not.toMatch(/gradientUnits="objectBoundingBox"/);
  });

  it('die Stylesheets des Vor-Spiels sind syntaktisch sauber (kein verirrtes Zeichen vor einem Selektor, Klammern ausgeglichen)', () => {
    for (const f of ['aaa', 'surface', 'theme', 'screens', 'creation', 'editor']) {
      const css = src(`ui/css/${f}.css`).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css, `${f}.css: Klammern`).toSatisfy((t: string) => (t.match(/\{/g) ?? []).length === (t.match(/\}/g) ?? []).length);
      expect(css, `${f}.css: Zeichen vor Selektor`).not.toMatch(/^\s*["'`][.#a-z]/m);
    }
  });

  it('Schriften nur lokal (gebündelte @fontsource-Pakete, keine Web-Schriften aus dem Netz), Designsystem in main.ts eingebunden', () => {
    const css = src('ui/css/aaa.css');
    expect(css).not.toMatch(/@import|fonts\.googleapis|url\(\s*['"]?https?:/);
    expect(src('main.ts')).toMatch(/import '\.\/ui\/css\/aaa\.css';/);
  });

  it('keine Holzrahmen, Spielzeug-Verläufe oder Anime-Glows mehr im Vor-Spiel (alte Titel- und Ladebildschirm-Stile entfernt)', () => {
    const screens = src('ui/css/screens.css');
    expect(screens).not.toMatch(/\.title-card|\.title-menu|\.title-play-row|\.title-crest|\.share-row|\.title-intro/);
    expect(screens).not.toMatch(/\.loading \.ld-title|#2b170d/);
    // die Schwarzblende der Titel-Regie bleibt (cssRules.test.ts prüft die Zeigerregel)
    expect(screens).toMatch(/\.title-fade \{/);
    const aaa = src('ui/css/aaa.css');
    expect(aaa).not.toMatch(/wood|mahagoni|--wood|text-shadow: 0 0 \d+px #fff/i);
  });
});

describe('4.9.7a · zweistufiges Laden: 0 Bytes Hafen vor „Welt betreten“', () => {
  const game = src('core/game.ts');

  it('der Boot bis zum Hauptmenü lädt weder Hafen noch Kino-Effekte noch Raid-Modelle nach', () => {
    const start = body(game, '  async start(');
    expect(start).not.toMatch(/streamDeferred|streamHarborAfter|harborReady|streamHarbor/);
    // die zweite Vorwärm-Stufe bleibt im Hintergrund (Figuren), das Gelände 2K danach
    expect(start).toMatch(/this\.warmExtras = chars\.then/);
  });

  it('der Welt-Ladebildschirm lädt alles: Vorwärmen → Effekte/Raid → Hafen → Welt → Shader, mit echtem Fortschritt', () => {
    const warm = body(game, '  private async awaitWarm(');
    const order = ["step('warm')", "step('deferred')", 'streamDeferred()', "step('harbor')", 'harborReady()'].map((t) => warm.indexOf(t));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(game).toMatch(/world\.harborProgress/);
    expect(game).toMatch(/renderer\.precompile\(this\.world\.scene, this\.world\.camera\)/);
    for (const k of ['warm', 'deferred', 'harbor', 'world', 'shaders', 'ready'] as const) expect(WORLD_LOAD_STEPS[k].length).toBeGreaterThan(5);
  });

  it('„Welt betreten“: erst deckt der Ladebildschirm, dann wird das ganze Vor-Spiel abgebaut, erst danach lädt die Welt', () => {
    const ew = body(game, '  private async enterWorld(');
    const show = ew.indexOf('await wl.show()'), leave = ew.indexOf('this.leavePreGame()'), run = ew.indexOf('await body(');
    expect(show).toBeGreaterThan(-1);
    expect(leave).toBeGreaterThan(show);
    expect(run).toBeGreaterThan(leave);
    const lp = body(game, '  private leavePreGame(');
    for (const t of ['this.sideSelect?.dispose()', 'this.closeCharacterSelect()', 'this.leaveCreationViews()', 'this.menus.hide()', 'this.useWorldView()']) expect(lp).toContain(t);
    const cc = body(game, '  private closeCharacterSelect(');
    expect(cc).toMatch(/st\.dispose\(\)/);
  });

  it('Lore-Zeilen: eigene, kurze deutsche Sätze ohne Doppelungen', () => {
    expect(LORE_LINES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(LORE_LINES).size).toBe(LORE_LINES.length);
    for (const l of LORE_LINES) { expect(l.length).toBeGreaterThan(30); expect(l.length).toBeLessThan(170); }
  });

  it('der Welt-Ladebildschirm hat keinen eigenen WebGL-Kontext (SVG-Szene + 2D-Staub) und zeigt den Fortschritt nur aufsteigend', () => {
    const wl = src('ui/worldLoadingScreen.ts');
    expect(wl).not.toMatch(/WebGLRenderer|getContext\('webgl/);
    expect(wl).toMatch(/Math\.max\(this\.target/);
  });
});

describe('4.9.7a · Hauptmenü und Trailer-Hülle', () => {
  it('Navigation: Weiter/Spielen, Charaktere, Einstellungen, Cinematic-Trailer, Mitwirkende', () => {
    const m = src('ui/menus.ts');
    for (const a of ['data-a="continue"', 'data-a="new"', 'data-a="chars"', 'data-a="settings"', 'data-a="trailer"', 'data-a="credits"']) expect(m).toContain(a);
    // die alte Spielstand-Karte leitet in die Krypta um
    expect(body(m, '  showSlots()')).toMatch(/this\.game\.openCharacterSelect\(\)/);
  });

  it('Trailer: ohne Datei aus (kein Video, keine Anfrage), Prüfung über ?testIntro=1, Letterbox ohne Verzerren, ESC/Leertaste überspringen', () => {
    expect(INTRO_TRAILER_CONFIG).toEqual({ enabled: false, src: 'media/intro_trailer.mp4' });
    expect(INTRO_TEST_PARAM).toBe('testIntro');
    expect(introAutoplay(INTRO_TRAILER_CONFIG, false, false)).toBe(false);
    expect(introAutoplay({ enabled: true, src: 'media/intro_trailer.mp4' }, false, false)).toBe(true);
    expect(introAutoplay({ enabled: true, src: 'media/intro_trailer.mp4' }, true, false)).toBe(false);
    expect(introAutoplay(INTRO_TRAILER_CONFIG, true, true)).toBe(true);
    expect(trailerLength()).toBe('2:42');
    const ui = src('ui/introTrailer.ts');
    expect(ui).toMatch(/preload = 'none'/);
    expect(ui).toMatch(/'Escape'/);
    expect(ui).toMatch(/' '|'Space'/);
    expect(ui).toMatch(/Überspringen/);
    expect(src('ui/css/aaa.css')).toMatch(/\.aaa-trailer video \{[^}]*object-fit: contain/);
    // ohne Freigabe zeigt das Menü nur einen Hinweis – nie ein <video> mit der fehlenden Datei
    expect(src('core/game.ts')).toMatch(/if \(introAutoplay\(INTRO_TRAILER_CONFIG, introSeen\(\), introTestMode\(\)\)\) this\.menus\.showTrailer\(true\);/);
  });

  it('Mitwirkende: Abschnitte mit Einträgen, keine persönlichen Daten', () => {
    expect(CREDIT_SECTIONS.length).toBeGreaterThanOrEqual(5);
    const all = JSON.stringify(CREDIT_SECTIONS);
    expect(all).not.toMatch(/@[a-z0-9.-]+\.[a-z]{2,}/i);
  });
});

describe('4.9.7a · Krypta-Charakterwahl', () => {
  it('die Krypta erbt die Studio-Bühne (gleiche Lichter → keine neuen Programme) und lädt nie Hafen-Dateien', () => {
    const c = src('world/cryptStage.ts');
    expect(c).toMatch(/class CryptStage extends EditorStage/);
    expect(c).not.toMatch(/scene\.fog|new Fog|PointLight\(|SpotLight\(|DirectionalLight\(|ShaderMaterial|RawShaderMaterial/);
    expect(c).not.toMatch(/harbor|Harbor|ankerBuild|loadHarbor|GLTFLoader|fetch\(/);
    // eine Material-Bauart (die des Editor-Bodens): nur Karten, Farbe, Leuchten unterscheiden sich
    expect(c).toMatch(/surface: 'plain', side: DoubleSide, roughness: D\.rough, metalness: 0, rim: 0, real: 1, relief: 0, cavity: 0, envK: D\.envK, unique: true/);
    expect(c).toMatch(/dispose\(\) \{[\s\S]*?this\.own\.tex/);
  });

  it('Oberfläche: schmale Liste mit „Neuer Charakter“, Info-Tafel mit goldenem „Welt betreten“, Ziehen dreht die Figur', () => {
    const ui = src('ui/characterSelect.ts');
    expect(ui).toMatch(/Neuer Charakter/);
    expect(ui).toMatch(/class="aaa-btn gold" type="button" data-c="enter">Welt betreten/);
    expect(ui).toMatch(/this\.host\.rotate\(/);
    expect(ui).toMatch(/ch-shaft/);
    const game = src('core/game.ts');
    expect(game).toMatch(/enter: \(slot\) => \{ if \(this\.saves\.load\(slot\)\.data\) void this\.continueGame\(slot\); \}/);
  });
});
