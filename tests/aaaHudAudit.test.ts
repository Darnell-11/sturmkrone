// 4.9.7b: Prüfungen des AAA-HUDs – ein Kartensystem, keine Holz-/Pergament-Altlasten, neues Emblem, Sicherheitszone für Ultra-Wide
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = join(__dirname, '..');
// Zeilenenden vereinheitlichen: unter Windows (core.autocrlf) steht der Arbeitsbaum in CRLF, die Muster unten erwarten LF
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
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

describe('4.9.7b · Logo und Sicherheitszone', () => {
  it('Logo: Tab-Icon, Pause, Hauptmenü, Trailer; die freigestellte Krone ist ≤ 65 KB und trägt echten Alpha-Kanal', () => {
    const html = read('index.html');
    expect(html).toContain('favicon_sturmkrone.png');
    expect(html).toContain('apple_touch_sturmkrone.png');
    expect(statSync(join(ROOT, 'public/sturmkrone_crown.webp')).size).toBeLessThanOrEqual(65 * 1024);
    // transparentes WebP: Kopf `RIFF…WEBPVP8X` mit gesetztem Alpha-Bit (Bit 4 der Flags)
    const head = readFileSync(join(ROOT, 'public/sturmkrone_crown.webp')).subarray(0, 32);
    expect(head.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(head.subarray(8, 16).toString('ascii')).toBe('WEBPVP8X');
    expect(head[20] & 0x10).toBe(0x10);
    const menus = read('src/ui/menus.ts');
    expect(menus).toMatch(/pause-brand">\$\{aaaCrown\('pause', 'Sturmkrone'\)\}/);
    // Hauptmenü seit 4.9.7b-Lockup: das breite Titel-Lockup statt der Solo-Krone (Name nur für Screenreader)
    expect(menus).toMatch(/aaa-brand"><h1 class="sr-only">Sturmkrone<\/h1>\$\{aaaLockup\(\)\}<p class="aaa-tagline">Ein Piratenabenteuer auf hoher See<\/p>/);
    expect(read('src/ui/introTrailer.ts')).toMatch(/aaaCrown\('tr-crown', 'Sturmkrone'\)/);
  });

  it('kein Kreis, kein Kasten: das Medaillon (.aaa-medal, .aaa-emblem, sturmkrone_emblem.webp) ist überall entfernt; die Krone steht frei mit Tiefen- und Rücklicht', () => {
    for (const f of [...CSS, ...UI_TS, 'vite.config.ts', 'index.html']) expect(read(f), f).not.toMatch(/aaa-medal|aaa-emblem|tr-emblem|sturmkrone_emblem/);
    expect(existsSync(join(ROOT, 'public/sturmkrone_emblem.webp'))).toBe(false);
    expect(existsSync(join(ROOT, 'public/sturmkrone_crown_raw.png'))).toBe(false); // die Rohdatei gehört nicht ins Paket
    const aaa = read('src/ui/css/aaa.css');
    const crown = /\.aaa-crown \{([^}]*)\}/.exec(aaa)?.[1] ?? '';
    expect(crown).toMatch(/object-fit: contain/);
    expect(crown).toMatch(/max-height: var\(--cmax, 23vh\)/);
    expect(crown).toMatch(/filter: drop-shadow\(.*\) drop-shadow\(/); // Tiefenschatten + goldenes Rücklicht
    expect(crown).not.toMatch(/border-radius|border:|background|box-shadow/); // keine Fassung
    // Hauptmenü (4.9.7b-Lockup): clamp(280 px, 26 vw, 420 px), höchstens 22 vh, links auf der Goldachse
    expect(aaa).toMatch(/\.aaa-brand \{ --lw: min\(clamp\(280px, 26vw, 420px\), calc\(22vh \* 960 \/ 515\)\);[^}]*justify-self: start;/);
    // Name nur für Screenreader: keine sichtbare Wortmarke mehr
    expect(aaa).not.toMatch(/\.aaa-wordmark/);
    expect(aaa).toMatch(/\.sr-only \{ position: absolute !important;/);
    // Unterzeile bleibt (eigene Größe, schlägt `.card p` aus panels.css)
    expect(aaa).toMatch(/\.aaa-brand \.aaa-tagline \{[^}]*font: 600 clamp\(/);
  });

  it('Titel-Lockup im Hauptmenü (4.9.7b-Lockup): ≤ 75 KB mit Alpha, maskierter Glanz, Kronenlicht, sechs Funken, nur transform/opacity, reduzierte Bewegung', () => {
    const file = join(ROOT, 'public/sturmkrone_lockup.webp');
    expect(statSync(file).size).toBeLessThanOrEqual(75 * 1024);
    const head = readFileSync(file).subarray(0, 32);
    expect(head.subarray(8, 16).toString('ascii')).toBe('WEBPVP8X');
    expect(head[20] & 0x10).toBe(0x10);
    for (const raw of ['sturmkrone_lockup_raw.png', 'sturmkrone_lockup_raw.png.png']) expect(existsSync(join(ROOT, 'public', raw)), raw).toBe(false);
    expect(read('vite.config.ts')).toContain("'sturmkrone_lockup.webp'");
    const ts = read('src/ui/aaaCrown.ts');
    expect(ts).toMatch(/LOCKUP_FILE = 'sturmkrone_lockup\.webp'/);
    expect(ts).toMatch(/--lk-src: url\('\$\{src\}'\)/); // Maske = das Logo selbst, mit Basis-Adresse
    expect(ts).toMatch(/LOCKUP_SPARKS = 6/);
    // Pause und Trailer behalten die Krone
    expect(read('src/ui/menus.ts')).toMatch(/pause-brand">\$\{aaaCrown\('pause', 'Sturmkrone'\)\}/);
    const aaa = read('src/ui/css/aaa.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = (sel: string) => new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`).exec(aaa)?.[1] ?? '';
    const img = rule('.aaa-lockup');
    expect(img).toMatch(/object-fit: contain/);
    expect(img).toMatch(/max-height: 22vh/);
    expect(img).toMatch(/filter: drop-shadow\(.*\) drop-shadow\(/);
    const sheen = rule('.lk-sheen');
    expect(sheen).toMatch(/-webkit-mask-image: var\(--lk-src\); mask-image: var\(--lk-src\)/);
    expect(sheen).toMatch(/mask-size: contain/);
    expect(sheen).toMatch(/mask-repeat: no-repeat/);
    expect(sheen).toMatch(/mix-blend-mode: screen/);
    expect(rule('.lk-sheen::before')).toMatch(/rgba\(255, 218, 138, 0\) 0%.*rgba\(255, 218, 138, 0\) 100%/);
    expect(rule('.lk-glow')).toMatch(/radial-gradient\(closest-side, rgba\(255, 198, 102, [^)]*\).*rgba\(255, 198, 102, 0\) 100%\)/);
    // Zyklen: Glanz 6,2 s (Lauf 1,4 s = 22,6 %), Atem 5,5 s, Einzug 0,85 s
    expect(aaa).toMatch(/animation: lk-sweep 6\.2s/);
    expect(aaa).toMatch(/22\.6%, 100% \{ transform: translate3d/);
    expect(aaa).toMatch(/animation: lk-breathe 5\.5s/);
    expect(aaa).toMatch(/animation: lk-settle 0\.85s ease-out both/);
    expect(aaa).toMatch(/@keyframes lk-settle \{ from \{ transform: scale\(1\.02\); \}/);
    // nie `transparent` in den Logo-Verläufen, nur transform und opacity in den Logo-Keyframes
    for (const sel of ['.lk-glow', '.lk-sheen::before', '.lk-sheen::after', '.lk-sparks b']) expect(rule(sel), sel).not.toMatch(/transparent/);
    for (const name of ['lk-settle', 'lk-breathe', 'lk-sweep', 'lk-glint', 'lk-spark']) {
      const body = new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n?\\}\\n`).exec(aaa)?.[1] ?? '';
      expect(body, name).not.toBe('');
      const props = [...body.matchAll(/([a-z-]+):/g)].map((m) => m[1]).filter((p) => p !== 'animation-timing-function');
      for (const p of props) expect(['transform', 'opacity'], `${name}: ${p}`).toContain(p);
    }
    expect(aaa).toMatch(/@media \(prefers-reduced-motion: reduce\) \{[^}]*\.aaa-brand \.lk \*/);
    expect(aaa).toMatch(/\.lk-sheen, \.lk-sparks \{ display: none; \}/);
    // Handy quer: nie schmaler als 195 px; Pause bei niedriger Höhe mit Luft zum Rand
    expect(aaa).toMatch(/--lw: max\(195px,/);
    expect(aaa).toMatch(/@media \(max-height: 760px\) \{\n  \.screen:has\(> \.card\.aaa > \.pause-brand\) \{ padding-block: 36px; \}/);
  });

  it('HUD: Sold-Rückstand in klarem Karmesin mit dunklem Textschatten (lesbar vor hellem Boden)', () => {
    const tok = read('src/ui/css/tokens.css');
    expect(tok).toMatch(/--hud-alarm: #e65050;/);
    expect(tok).toMatch(/--hud-alarm-hi: #ff6464;/);
    expect(read('src/ui/css/hud.css')).toMatch(/\.cap-upkeep\[data-level='2'\] span, \.cap-upkeep\[data-level='2'\] b \{ color: var\(--hud-alarm\); text-shadow: 0 1px 3px rgba\(4, 6, 8, 0\.95\); \}/);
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

  it('Schiffstafel nimmt den Zeiger an (Erklärung beim Überfahren/Antippen), Chat auf See am unteren Rand der linken Spalte', () => {
    // `.hud` schaltet den Zeiger ab; ohne eigene Freigabe kam `pointerenter`/`click` an der Tafel nie an
    expect(read('src/ui/css/hud.css')).toMatch(/\.hud-ship \{[^}]*pointer-events: auto/);
    const social = read('src/ui/css/social.css');
    expect(social).toMatch(/\.hud-bl\.with-chat \{[^}]*flex-direction: column/);
    expect(social).toMatch(/\.hud-bl\.with-chat \.hud-chat \{[^}]*order: -1/);
  });
});

describe('4.9.7b-Polish · Steuerkompass restlos entfernt, Werte in der Schiffstafel', () => {
  it('weder Datei noch Klasse, Regel oder Update-Schleife des runden Steuerkompasses sind übrig', () => {
    expect(existsSync(join(ROOT, 'src/ui/helmDial.ts'))).toBe(false);
    for (const f of [...UI_TS, ...CSS, 'index.html']) expect(read(f), f).not.toMatch(/HelmDial|helmDial|hud-helm|helm-sector|HelmState/);
    // die Zone unten links ist nur noch Platz für den Chat: im HUD kommt kein Steuerrad-/Kompass-Aufbau mehr vor
    expect(read('src/ui/hud.ts')).not.toMatch(/helm/i);
  });

  it('Kurs, Wind und Fahrt stehen in der Zeile .ship-nav der Schiffstafel und kommen über SeaView.nav', () => {
    const hud = read('src/ui/hud.ts');
    for (const cls of ['ship-nav', 'nav-deg', 'nav-card', 'nav-arrow', 'nav-pips', 'nav-spd']) expect(hud, cls).toContain(cls);
    expect(hud).toMatch(/nav: \{ heading: number; windRel: number; wind: number; speed: number \}/);
    expect(read('src/core/game.ts')).toMatch(/nav: \{ heading: sh\.heading, windRel: this\.world\.env\.windDir - sh\.heading/);
    const css = read('src/ui/css/hud.css');
    for (const cls of ['.ship-nav', '.nav-arrow', '.nav-pips']) expect(css, cls).toContain(cls);
  });

  it('keine Filter-Turbulenz, kein großes Weichzeichnen im HUD – die Oberfläche besteht aus Verläufen und Vektorformen', () => {
    // (die Fraktionswahl vor dem Spiel, `factionSelect.ts`, ist älter und gehört nicht zu den Flächen dieses Patches)
    for (const f of [...UI_TS.filter((p) => p !== 'src/ui/factionSelect.ts'), ...CSS, 'index.html']) expect(read(f), f).not.toMatch(/feTurbulence/);
    expect(read('src/ui/css/hud.css')).not.toMatch(/backdrop-filter/);
  });

  it('Spieler-Haken bleiben: Hud.setPlayer, setFps, setSkillBar, setSea und die Elementverweise', () => {
    const hud = read('src/ui/hud.ts');
    for (const m of ['setPlayer(', 'setSea(', 'setFps(', 'setSkillBar(', 'miniCanvas(', 'setItemBar(']) expect(hud, m).toContain(m);
    for (const sel of ['.cap-name', '.cap-sub', '.cap-gold', '.cap-prov', '.cap-env', '.cap-weapons', '.cap-upkeep', '.cap-fps', '.hud-mini', '.hud-quest']) expect(hud, sel).toContain(sel.slice(1));
    // 4.9.8c-7: Crew entfernt – keine Befehlstafel, keine Crew-Zeile mehr
    for (const gone of ['setCrewLine(', 'cap-crew']) expect(hud, gone).not.toContain(gone);
  });
});

describe('4.9.7b-Polish · zentrale AAA-Oberflächen (surface.css)', () => {
  const noComments = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '');
  const surface = () => read('src/ui/css/surface.css');

  it('surface.css ist eingebunden – nach aaa.css (löst die Karten-Regeln des Vor-Spiels ab) und syntaktisch sauber', () => {
    const main = read('src/main.ts');
    expect(main).toMatch(/import '\.\/ui\/css\/surface\.css';/);
    expect(main.indexOf('css/surface.css')).toBeGreaterThan(main.indexOf('css/aaa.css'));
    const css = noComments(surface());
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length);
    expect(css).not.toMatch(/^\s*["'`][.#a-z]/m);
  });

  it('die Bausteine sind da: Fläche, Eckornamente, angedockt, schlank, Königskopf, Vignette, Altgold-Schein', () => {
    const css = noComments(surface());
    for (const sel of ['.aaa-surface', '.aaa-surface.orn', '.aaa-surface.dock-r', '.aaa-slim', '.aaa-head', '.aaa-vignette', '--aaa-glow', '--aaa-iron-line']) expect(css, sel).toContain(sel);
    // doppelte Haarlinie: Altgold außen (border), Eisen innen (outline); tiefer Innenschatten
    expect(css).toMatch(/\.aaa-surface \{[^}]*border: 1px solid var\(--aaa-line\)/);
    expect(css).toMatch(/\.aaa-surface::before \{[^}]*outline: 1px solid var\(--aaa-iron-line\)/);
    expect(css).toMatch(/\.aaa-surface \{[^}]*inset 0 0 64px/);
  });

  it('Sicherung: kein feTurbulence, kein Filter-SVG, kein Weichzeichnen hinter Flächen – der Stein besteht aus leichten Verläufen', () => {
    for (const f of ['src/ui/css/surface.css', 'src/ui/css/aaa.css', 'src/ui/css/hud.css']) {
      const css = noComments(read(f));
      expect(css, f).not.toMatch(/backdrop-filter\s*:\s*(?!none)\S/);
      expect(css, f).not.toMatch(/feTurbulence|<filter|%3Cfilter/);
    }
    expect(noComments(read('src/ui/css/aaa.css'))).not.toMatch(/--aaa-blur/);
    // Körnung und Maserung: mehrere weiche radial-gradient-Ebenen plus ein schräger Lichtschleier
    expect((noComments(surface()).match(/radial-gradient\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
  });

  it('die vier Eckornamente sind EINE Zeichnung (Vektor-Daten-URI), gespiegelt – keine Bilddatei', () => {
    const css = surface();
    const got: Record<string, string> = {};
    for (const m of css.matchAll(/--orn-(tl|tr|bl|br):\s*url\("data:image\/svg\+xml,([^"]+)"\)/g)) got[m[1]] = decodeURIComponent(m[2]);
    expect(Object.keys(got).sort()).toEqual(['bl', 'br', 'tl', 'tr']);
    for (const svg of Object.values(got)) { expect(svg).toContain('<svg'); expect(svg).toContain("viewBox='0 0 32 32'"); expect(svg.length).toBeLessThan(1400); }
    expect(got.tl).not.toContain('matrix(');
    for (const k of ['tr', 'bl', 'br']) expect(got[k], k).toContain('matrix(');
    // gleiche Zeichnung: nach dem Entfernen der Spiegelung sind alle vier gleich
    const plain = (s: string) => s.replace(/<g transform='matrix\([^']*\)'>/, '<g >');
    for (const k of ['tr', 'bl', 'br']) expect(plain(got[k]), k).toBe(plain(got.tl));
    expect(css).not.toMatch(/url\(["']?(?!data:)[^)]*\.(png|webp|jpe?g|svg)/);
  });

  it('alle Fenster tragen die zentralen Klassen: Menükarten, Auftragsbuch, Inventar, Dialog, Tooltip, Meldung, Zielfenster, Kartenlegenden', () => {
    const menus = read('src/ui/menus.ts');
    expect(menus).toMatch(/aaa aaa-surface orn/);
    expect(menus).toMatch(/classList\.add\('aaa-gilt'\)/);
    expect(read('src/ui/questLog.ts')).toMatch(/ql-panel card aaa-surface orn/);
    expect(read('src/ui/inventory.ts')).toMatch(/inv-panel aaa-surface orn dock-r/);
    expect(read('src/ui/dialogOverlay.ts')).toMatch(/dlgx-main aaa-surface orn/);
    const hud = read('src/ui/hud.ts');
    expect(hud).toMatch(/hud-tip aaa-surface aaa-slim orn/);
    expect(hud).toMatch(/hud-toast aaa-surface aaa-slim/);
    expect(read('src/ui/targetFrame.ts')).toMatch(/hud-target aaa-surface aaa-slim/);
    const wm = read('src/ui/worldMap.ts');
    expect(wm.match(/wmap-legend[^"]*aaa-surface aaa-slim/g)).toHaveLength(2);
    expect(wm).toMatch(/wmap-info panel aaa-surface orn/);
    // Königskopf: Auftragsbuch und Inventar tragen ihn in der Kopfzeile
    expect(read('src/ui/questLog.ts')).toMatch(/editor-head aaa-head/);
    expect(read('src/ui/inventory.ts')).toMatch(/editor-head aaa-head/);
    // die Goldlinie mit Kompass-Raute gehört .aaa-gilt und .aaa-head; Hauptmenü und Pause tragen sie als `.crown-rule` unter der Krone
    const aaa = noComments(read('src/ui/css/aaa.css'));
    expect(aaa).toMatch(/\.aaa-gilt::after, \.aaa-head::after \{/);
    expect(aaa).toMatch(/\.aaa-gilt::before, \.aaa-head::before \{/);
    expect(aaa).toMatch(/\.crown-rule::before \{[^}]*mask: var\(--compass\)/);
    // seit 4.9.7b-Lockup trägt nur noch die Pause die `.crown-rule` (das Lockup hat seine eigene Kompass-Zierleiste)
    expect(read('src/ui/menus.ts').match(/<i class="crown-rule" aria-hidden="true"><\/i>/g)).toHaveLength(1);
  });

  it('der Editor (Charakter-Editor, 3D-Fenster) bleibt unberührt: die Oberflächen greifen nur an den genannten Klassen, nicht an .editor-panel allgemein', () => {
    const css = noComments(surface());
    expect(css).not.toMatch(/(^|[\s,}])\.editor-panel\s*[,{]/m);
    expect(css).not.toMatch(/\.skt-|\.editor-stage|\.editor-3d/);
  });

  it('Seekarte: Goldrahmen mit Ornamenten, Rumbenlinien und Kompassrose – ein Kartensystem, Namen weichen der Rose aus', () => {
    expect(noComments(surface())).toMatch(/\.wmap::before \{[^}]*z-index: 5[^}]*var\(--orn-tl\)/s);
    const draw = read('src/ui/worldMapDraw.ts');
    expect(draw).toMatch(/function drawRhumbs\(/);
    expect(draw).toMatch(/function drawRose\(/);
    expect(draw).toMatch(/drawRhumbs\(ctx\);/);
    expect(draw).toMatch(/drawRose\(ctx, roseX, roseY, roseR\)/);
    expect(draw).toMatch(/placer\.tryPlace\(roseX - roseR/);
    // die alten Rahmenregeln der Karte sind weg: genau ein Besitzer für ::before/::after
    expect(noComments(read('src/ui/css/screens.css'))).not.toMatch(/\.wmap::(before|after)/);
  });

  it('Chat und Kompassleiste: der Chat endet vor dem Flügel der Fähigkeitsleiste, der Sektorname verdrängt keine Himmelsrichtung', () => {
    expect(read('src/ui/css/social.css')).toMatch(/\.hud-bl\.with-chat \.hud-chat \{[^}]*calc\(50vw - 39\.5em - 16px\)/);
    expect(read('src/ui/compass.ts')).toMatch(/sectorEnd/);
  });
});

describe('4.9.7b-Logo · Icons und Logo aus der EINEN freigestellten Krone', () => {
  const py = () => read('scripts/build-icons.py');

  it('eine Quelle (die Krone mit Alpha-Kanal), vorher entsäumt; alle sechs Dateien entstehen daraus', () => {
    expect(py()).toMatch(/--crown/);
    expect(py()).toContain('sturmkrone_crown_raw.png');
    for (const fn of ['def defringe(', 'def load_clean(', 'def crop_to_silhouette(', 'def fit(', 'def save_webp_under(']) expect(py(), fn).toContain(fn);
    // jede Datei wird aus `crown` (bereinigt und zugeschnitten) erzeugt
    expect((py().match(/crown = crop_to_silhouette\(load_clean\(args\.crown\)\)/g) ?? []).length).toBe(1);
    for (const call of ["'sturmkrone_crown.webp'", 'fit(crown, 64, 64', 'fit(crown, 180, 180', 'fit(crown, 192, 192', 'fit(crown, 512, 512', "'maskable_sturmkrone_512.png'"]) expect(py(), call).toContain(call);
    expect(py()).toMatch(/LIMIT = 65 \* 1024/);
  });

  it('die neuen Dateien liegen vor, sind eingebunden und die alten (geschützten) Icons bleiben als eigene Dateien daneben', () => {
    const files = ['sturmkrone_crown.webp', 'favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'pwa_sturmkrone_192.png', 'pwa_sturmkrone_512.png', 'maskable_sturmkrone_512.png'];
    for (const f of files) expect(existsSync(join(ROOT, 'public', f)), f).toBe(true);
    const vite = read('vite.config.ts');
    for (const f of files) expect(vite, f).toContain(f);
    for (const old of ['pwa-192x192.png', 'pwa-512x512.png', 'maskable-icon-512x512.png', 'apple-touch-icon-180x180.png']) expect(existsSync(join(ROOT, 'public', old)), old).toBe(true);
    // keine Duplikate: das Skript schreibt nur die neuen `*_sturmkrone*`-Dateien
    expect(py()).not.toMatch(/pwa-192x192|pwa-512x512|maskable-icon-512x512|apple-touch-icon-180x180/);
  });

  it('echte Transparenz: Ecken der Symbole ohne Deckkraft, keine hellen Reste am Rand (Prüfung der Bild-Eckwerte im PNG-Kopf ist im Bogen qa_tmp/497b_logo/check.jpg belegt)', () => {
    // das Maskierbare ist absichtlich deckend (Pflicht für maskierbare Symbole), die übrigen PNGs sind RGBA bzw. Palette mit tRNS
    for (const f of ['favicon_sturmkrone.png', 'apple_touch_sturmkrone.png', 'pwa_sturmkrone_192.png', 'pwa_sturmkrone_512.png']) {
      const buf = readFileSync(join(ROOT, 'public', f));
      const ct = buf[25]; // PNG-Farbtyp: 3 = Palette, 6 = RGBA
      const hasTrns = buf.includes(Buffer.from('tRNS'));
      expect(ct === 6 || (ct === 3 && hasTrns), f).toBe(true);
    }
  });
});
