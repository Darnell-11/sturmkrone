// Patch 4.9.7a-Boot – Boot-Ladebildschirm mit dem offiziellen Key Art. Schutzregeln: schlankes WebP (1920 × 1080, höchstens 260 KB), kein
// Rohbild im Bundle, Vorladen im <head>, kein WebGL, Bewegung nur über transform/opacity, Statuszeile tief unten, sauberes Stoppen nach dem Boot.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bootLoaderHtml } from '../src/ui/loadingScreen';
import { BOKEH_COUNT, EMBER_COUNT, EMBER_TINTS, EMBER_ZONES, emberScale } from '../src/ui/bootEmbers';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const root = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const section = (css: string, from: string, to: string) => css.slice(css.indexOf(from), css.indexOf(to));
const squash = (h: string) => h.replace(/\s+/g, ' ').replace(/> </g, '><').trim();

/** Bildmaße aus dem WebP-Kopf (VP8, VP8L oder VP8X) */
function webpSize(b: Buffer): { w: number; h: number } {
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff) }; }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
}

describe('4.9.7a-Boot · Key Art als Datei', () => {
  const file = new URL('../public/sturmkrone_boot.webp', import.meta.url);

  it('schlankes WebP in 1920 × 1080, höchstens 260 KB', () => {
    expect(existsSync(file)).toBe(true);
    const b = readFileSync(file);
    expect(b.toString('ascii', 0, 4)).toBe('RIFF');
    expect(b.toString('ascii', 8, 12)).toBe('WEBP');
    expect(webpSize(b)).toEqual({ w: 1920, h: 1080 });
    expect(statSync(file).size).toBeLessThanOrEqual(260 * 1024);
  });

  it('kein unkomprimiertes Rohbild im Bundle', () => {
    const raw = readdirSync(new URL('../public/', import.meta.url)).filter((f) => /^sturmkrone_boot_raw/i.test(f));
    expect(raw).toEqual([]);
  });

  it('der Service Worker legt das Key Art für den Start ohne Netz ab', () => {
    expect(root('vite.config.ts')).toMatch(/includeAssets: \[[^\]]*'sturmkrone_boot\.webp'/);
  });
});

describe('4.9.7a-Boot · Aufbau in index.html', () => {
  const html = root('index.html');
  const boot = html.slice(html.indexOf('<div id="boot-loading"'), html.indexOf('<noscript>'));

  it('Vorladen im <head> mit hoher Priorität, Bild sofort sichtbar eingebunden', () => {
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toMatch(/<link rel="preload" as="image" href="\/sturmkrone_boot\.webp" type="image\/webp" fetchpriority="high">/);
    expect(boot).toMatch(/<img class="ld-art" src="\/sturmkrone_boot\.webp"[^>]*fetchpriority="high"/);
    // Kurz-Stil vor dem Stylesheet ohne Gewicht (`:where`), damit aaa.css ihn immer überschreibt
    expect(head).toMatch(/<style id="boot-style">[^<]*:where\(#boot-loading \.ld-box\)/);
    expect(head.match(/<style id="boot-style">([^<]*)<\/style>/)![1]).not.toMatch(/(^|\})#boot-loading/);
  });

  it('kein Wappen und keine zweite Überschrift „Sturmkrone“ mehr (der Name steht auf der Krone)', () => {
    expect(boot).not.toMatch(/ld-crest|ld-title|ld-sub/);
    // Inline-SVG nur als Zier der Leiste (End-Ornamente, Kompass-Raute)
    const bar = boot.slice(boot.indexOf('<div class="ld-bar"'), boot.indexOf('<div class="ld-row">'));
    expect(boot.replace(bar, '')).not.toMatch(/<svg/);
    expect(bar.match(/<svg class="ld-(orn l|orn r|rose)"/g)?.length).toBe(3);
    expect(boot).toMatch(/aria-label="Sturmkrone wird geladen"/);
  });

  it('index.html und der Ersatz-Aufbau im Skript sind gleich', () => {
    const inner = boot.slice(boot.indexOf('>') + 1, boot.lastIndexOf('</div>'));
    expect(squash(inner)).toBe(squash(bootLoaderHtml('/')));
  });

  it('Kopfzeile, Leiste, Statuszeile mit Prozent und Tipp stehen gemeinsam im unteren Block (in dieser Reihenfolge)', () => {
    const hud = boot.slice(boot.indexOf('<div class="ld-hud">'));
    const at = ['ld-kicker', 'ld-bar', 'ld-phase', 'ld-pct', 'ld-tip'].map((c) => hud.indexOf(c));
    for (const i of at) expect(i).toBeGreaterThan(0);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(hud).toMatch(/<div class="ld-kicker">Sturmkrone wird geladen …<\/div>/);
    // Füllung und Funken-Kopf in der Leiste, Raute auf dem Rahmen
    expect(hud).toMatch(/<div class="ld-track"><svg class="ld-rose"[^]*?<div class="ld-clip"><i class="ld-fill"><\/i><\/div><i class="ld-rail"><b class="ld-spark"><\/b><\/i><\/div>/);
  });

  it('neue Bühnen-Ebenen: Wetterleuchten links/rechts, fünf Lichtkegel, Goldglanz, Meeres-Schimmer – alle in der Kamera-Ebene', () => {
    const cam = boot.slice(boot.indexOf('<div class="ld-cam">'), boot.indexOf('<i class="ld-fog'));
    for (const c of ['ld-flash l', 'ld-flash r', 'ld-glow', 'ld-ray r1', 'ld-ray r5', 'ld-sheen', 'ld-shim']) expect(cam, c).toContain(`class="${c}"`);
  });
});

describe('4.9.7a-Boot · Bühne und Effekte (aaa.css)', () => {
  const css = src('ui/css/aaa.css');
  const boot = section(css, '/* ---------- Stufe 1', '/* ---------- Stufe 2');
  const kf = (name: string) => css.match(new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\}\\s*\\}`))?.[1] ?? '';

  it('16:9-Kasten: bis 16:9 wie cover, im Hochformat höchstens 210 % der Breite, tiefes Schwarz dahinter', () => {
    expect(boot).toMatch(/#boot-loading \{[^}]*background: #040608/);
    // die Grundregeln `.loading` teilt sich der Prolog (`.prologue.loading`, Vorwärm-Ladescreen): sie bleiben wie vor 4.9.7a-Boot
    expect(boot).toMatch(/\.loading \{[^}]*display: grid; place-items: center; text-align: center;[^}]*radial-gradient\(130% 100% at 50% 38%/);
    expect(boot).toMatch(/\.loading::after \{[^}]*z-index: 1;[^}]*rgba\(0, 0, 0, 0\.84\) 100%/);
    expect(readFileSync('src/ui/loadingScreen.ts', 'utf8')).toMatch(/this\.el\.id = 'boot-loading'/);
    expect(boot).toMatch(/\.loading \.ld-box \{[^}]*width: min\(calc\(100vh \* 16 \/ 9\), 210vw\); aspect-ratio: 16 \/ 9/);
    expect(boot).toMatch(/\.loading \.ld-art \{[^}]*object-fit: cover/);
  });

  it('Ultrawide und Hochformat gehen weich ins Schwarz über', () => {
    expect(boot).toMatch(/@media \(min-aspect-ratio: 17\/9\) \{\s*\.loading \.ld-box::after \{ background: linear-gradient\(90deg, #040608 0%/);
    // Hochformat: oben/unten blendet die Kamera-Ebene selbst aus (eine Schicht darüber läge in einer anderen Ebene: an halben Pixeln
    // blitzte die oberste Zeile des Lichtdurchbruchs als helle Linie auf); volles Schwarz über den Ken-Burns-Rand hinaus (5,5 %)
    expect(boot).toMatch(/@media \(max-aspect-ratio: 5\/6\) \{[^@]*\.loading \.ld-cam::after \{[^}]*linear-gradient\(180deg, #040608 0%, #040608 5\.5%/);
    // jeder Rand-Verlauf hält am Bildrand ein Stück volles Schwarz (sonst blitzt an halben Pixeln eine helle Naht auf)
    for (const g of boot.match(/\.ld-box::after \{[^}]*\}/g) ?? []) expect(g).toMatch(/#040608 0%, #040608 [0-9.]+%/);
  });

  it('Ken Burns: 1,00 → 1,055 über 8,5 s, weich auslaufend (gleich ab Start spürbar), nur transform', () => {
    expect(boot).toMatch(/\.loading \.ld-cam \{[^}]*animation: ld-kenburns 8\.5s cubic-bezier\(0\.22, 0\.61, 0\.36, 1\) both/);
    expect(kf('ld-kenburns')).toMatch(/from \{ transform: scale\(1\); \} to \{ transform: scale\(1\.055\);/);
  });

  it('Lichtschein und fünf Lichtkegel in Bildschirm-Mischung, atmend und gegeneinander fächernd, niedrige Deckkraft', () => {
    expect(boot).toMatch(/\.loading \.ld-glow \{[^}]*mix-blend-mode: screen/);
    expect(boot).toMatch(/\.loading \.ld-ray \{[^}]*mix-blend-mode: screen/);
    const rays = boot.match(/\.loading \.ld-ray\.r[1-5] \{[^}]*\}/g) ?? [];
    expect(rays.length).toBe(5);
    for (const r of rays) {
      const a = [...r.matchAll(/rgba\([^)]*,\s*([0-9.]+)\)/g)].map((m) => Number(m[1]));
      expect(Math.max(...a), r).toBeLessThanOrEqual(0.28);
      expect(r).toMatch(/ld-fan-[ab] [0-9.]+s .* ld-pulse [0-9.]+s/);
    }
    // beide Fächer-Richtungen kommen vor
    expect(rays.some((r) => r.includes('ld-fan-a'))).toBe(true);
    expect(rays.some((r) => r.includes('ld-fan-b'))).toBe(true);
  });

  it('Goldglanz alle 3,6 s über Kristallspitzen und Schriftzug: weich und kantenlos (Key Art × weiche Ellipse), warmes screen, keine neue Bilddatei', () => {
    const sheen = section(boot, '.loading .ld-sheen { display: none; }', '/* Wetterleuchten');
    expect(sheen).toMatch(/^\.loading \.ld-sheen \{ display: none; \}/);
    // ohne Helligkeits- UND Verbund-Maske bleibt der Glanz aus (sonst würde er als ungemaskierter Kasten laufen)
    expect(sheen).toMatch(/@supports \(mask-mode: luminance\) and \(mask-composite: intersect\) \{/);
    expect(sheen).toMatch(/\.loading \.ld-sheen::before \{[^}]*animation: ld-sheen 3\.6s/);
    expect(boot.match(/url\(([^)]*)\)/g)).toEqual(['url(/sturmkrone_boot.webp)']);
    const box = sheen.match(/\.loading \.ld-sheen \{\s*display: block;[^}]*\}/)![0];
    expect(box).toMatch(/mix-blend-mode: screen/);
    expect(box).not.toMatch(/color-dodge|multiply|overlay|difference/);

    // Maske 1 = das Key Art (Helligkeit), Maske 2 = weiche Ellipse (Deckkraft), als Schnittmenge verrechnet
    const mm = box.match(/mask-image: url\(\/sturmkrone_boot\.webp\), radial-gradient\(ellipse closest-side at 50% 50%, ([^;]*)\);\s*mask-mode: luminance, alpha; mask-composite: intersect; mask-repeat: no-repeat;/);
    expect(mm, 'zwei Masken mit Schnittmenge').toBeTruthy();
    const ell = [...mm![1].matchAll(/(#000|rgba\(0, 0, 0, ([0-9.]+)\)) ([0-9.]+)%/g)].map((m) => ({ a: m[1] === '#000' ? 1 : Number(m[2]), at: Number(m[3]) }));
    expect(ell.length).toBeGreaterThanOrEqual(8);
    expect(ell[0]).toEqual({ a: 1, at: 0 });
    // an den vier Seiten (100 %) und in den Ecken (dahinter) genau 0: nirgends eine Kasten-Kante; dazwischen ohne Knick abfallend
    expect(ell[ell.length - 1]).toEqual({ a: 0, at: 100 });
    for (let i = 1; i < ell.length; i++) {
      expect(ell[i].a, `Stufe ${i}`).toBeLessThanOrEqual(ell[i - 1].a);
      expect(ell[i].at).toBeGreaterThan(ell[i - 1].at);
      if (ell[i].at > 50 && i < ell.length - 1) expect(ell[i - 1].a - ell[i].a, `Sprung bei ${ell[i].at} %`).toBeLessThanOrEqual(0.2);
    }
    expect(ell.find((e) => e.at >= 90)!.a).toBeLessThanOrEqual(0.1);

    // die Kunst-Maske sitzt deckungsgleich mit dem Bild (Größe = Bild ÷ Container, Lage aus Rand ÷ Restbreite)
    const g = (k: string) => Number(box.match(new RegExp(`${k}: ([0-9.]+)%`))![1]) / 100;
    const [l, w, t, h] = [g('left'), g('width'), g('top'), g('height')];
    const size = box.match(/mask-size: calc\(100% \/ ([0-9.]+)\) calc\(100% \/ ([0-9.]+)\), 100% 100%; mask-position: ([0-9.]+)% ([0-9.]+)%, 0 0;/)!;
    expect(Number(size[1])).toBeCloseTo(w, 3); expect(Number(size[2])).toBeCloseTo(h, 3);
    expect(Number(size[3])).toBeCloseTo((l / (1 - w)) * 100, 2); expect(Number(size[4])).toBeCloseTo((t / (1 - h)) * 100, 2);
    // der Container liegt ganz im Bild (die Ellipse reicht bis an seine Seiten)
    expect(l).toBeGreaterThanOrEqual(0); expect(l + w).toBeLessThanOrEqual(1); expect(t).toBeGreaterThanOrEqual(0); expect(t + h).toBeLessThanOrEqual(1);

    // Streifen: cos²-Fenster, Enden exakt Altgold-Transparent (nie „transparent“ / Schwarz-Transparent), warme Farben
    const band = sheen.match(/\.loading \.ld-sheen::before \{[^}]*background: linear-gradient\(90deg,([^;]*)\);/)![1];
    expect(band).not.toMatch(/transparent|#0|rgba\(0, 0, 0/);
    const st = [...band.matchAll(/rgba\((\d+), (\d+), (\d+), ([0-9.]+)\) ([0-9.]+)%/g)].map((m) => ({ r: +m[1], g: +m[2], b: +m[3], a: Number(m[4]), at: Number(m[5]) }));
    expect(st.length).toBeGreaterThanOrEqual(13);
    expect(st[0]).toEqual({ r: 255, g: 212, b: 128, a: 0, at: 0 });
    expect(st[st.length - 1]).toEqual({ r: 255, g: 212, b: 128, a: 0, at: 100 });
    const mid = st.findIndex((e) => e.at === 50);
    expect(mid).toBeGreaterThan(0);
    for (let i = 0; i < st.length; i++) {
      expect(st[i].r).toBe(255);
      expect(st[i].g).toBeGreaterThanOrEqual(212); expect(st[i].b).toBeGreaterThanOrEqual(128); // nie dunkler/kühler als Altgold
      expect(st[i].g, 'warm: Grün unter Rot').toBeLessThan(st[i].r);
      if (i > 0 && i <= mid) expect(st[i].a).toBeGreaterThan(st[i - 1].a);                  // steigt bis zur Mitte
      expect(st[i].a).toBeCloseTo(st[st.length - 1 - i].a, 3);                                // und fällt spiegelgleich
    }
    expect(st[mid].a).toBeGreaterThanOrEqual(0.6); expect(st[mid].a).toBeLessThanOrEqual(0.85);
    // erste/letzte Stufe: Anstieg flach (Steigung 0 am Rand, kein Anschnitt)
    expect(st[1].a).toBeLessThanOrEqual(0.05);

    // der Streifen startet ganz links außerhalb und endet ganz rechts außerhalb (Container ÷ Streifenbreite + Schrägstellung), danach Ruhe
    const bw = Number(sheen.match(/\.loading \.ld-sheen::before \{[^}]*width: ([0-9.]+)%/)![1]);
    const body = kf('ld-sheen');
    const from = Number(body.match(/0% \{ transform: translateX\((-?[0-9.]+)%\)/)![1]);
    const to = body.match(/([0-9.]+)%, 100% \{ transform: translateX\((-?[0-9.]+)%\)/)!;
    expect(from).toBeLessThanOrEqual(-140);
    expect(Number(to[2])).toBeGreaterThanOrEqual((100 / bw) * 100 + 40);
    expect(Number(to[1])).toBeLessThanOrEqual(72);                                            // mindestens ~1 s Ruhe je 3,6 s
  });

  it('Wetterleuchten: kurz, kühl, höchstens 18 % Deckkraft, links und rechts im Wechsel', () => {
    const peaks = [...kf('ld-flash').matchAll(/opacity: ([0-9.]+)/g)].map((m) => Number(m[1]));
    expect(Math.max(...peaks)).toBeGreaterThanOrEqual(0.12);
    expect(Math.max(...peaks)).toBeLessThanOrEqual(0.18);
    expect(boot).toMatch(/\.loading \.ld-flash\.l \{[^}]*animation: ld-flash 6\.8s/);
    expect(boot).toMatch(/\.loading \.ld-flash\.r \{[^}]*animation: ld-flash 7\.6s linear 2\.8s/);
  });

  it('Nebel: je Flanke zwei Schichten, die gegeneinander treiben', () => {
    for (const side of ['l', 'r']) {
      const a = boot.match(new RegExp(`\\.loading \\.ld-fog\\.${side}::before \\{[^}]*animation: (ld-drift-[ab])`))?.[1];
      const b = boot.match(new RegExp(`\\.loading \\.ld-fog\\.${side}::after \\{[^}]*animation: (ld-drift-[ab])`))?.[1];
      expect(a, side).toBeTruthy(); expect(b, side).toBeTruthy(); expect(a).not.toBe(b);
    }
  });

  it('geschmiedete Leiste: Doppelrahmen in Altgold, 8 px Füllung, Breite min(540px, 76vw), gespiegelte Spitz-Ornamente, Funken-Kopf', () => {
    expect(boot).toMatch(/\.loading \.ld-track \{[^}]*box-sizing: content-box; width: min\(540px, 76vw\); height: 8px;[^}]*border: 1px solid #c29b57;[^}]*0 0 0 3px #7c5e2c/);
    expect(boot).toMatch(/\.loading \.ld-orn\.r \{[^}]*transform: scaleX\(-1\)/);
    expect(boot).toMatch(/\.loading \.ld-fill \{[^}]*transform: translateX\(-100%\);[^}]*linear-gradient\(90deg, #5c4520 0%[^}]*#fff1cc 100%\)/);
    expect(boot).toMatch(/\.loading \.ld-rail \{[^}]*transform: translateX\(-100%\)/);
    expect(boot).toMatch(/\.loading \.ld-spark \{[^}]*right: -15px;[^}]*animation: ld-spark/);
    expect(boot).toMatch(/\.loading \.ld-fill::after \{[^}]*animation: ld-run/);
    // der Schimmer bleibt auf der gefüllten Strecke (die Füllung beschneidet ihn), nie im leeren Teil rechts vom Kopf
    expect(boot).toMatch(/\.loading \.ld-fill \{[^}]*overflow: hidden;/);
    // Füllung und Kopf bekommen im Skript dieselbe Verschiebung: der Kopf sitzt genau an der Fortschrittskante
    const tick = src('ui/loadingScreen.ts');
    expect(tick).toMatch(/const tx = `translateX\(\$\{\(\(this\.shown - 1\) \* 100\)\.toFixed\(3\)\}%\)`;\s*this\.fill\.style\.transform = tx;\s*this\.rail\.style\.transform = tx;/);
  });

  it('alle Bewegungen nur über transform/opacity, kein Weichzeichner, kein Filter', () => {
    for (const k of ['ld-kenburns', 'ld-glow', 'ld-fan-a', 'ld-fan-b', 'ld-pulse', 'ld-sheen', 'ld-flash', 'ld-shimmer', 'ld-swell', 'ld-drift-a', 'ld-drift-b', 'ld-spark', 'ld-run', 'ld-wait']) {
      const body = kf(k);
      expect(body, k).not.toBe('');
      expect(body, k).not.toMatch(/filter|width|height|left|top|background|blur/);
    }
    expect(boot).not.toMatch(/filter\s*:/);
    expect(boot).not.toMatch(/ld-crest|ld-breathe|ld-turn/);
  });

  it('Statuszeile und Leiste tief unten (ab 5 % über dem Rand) auf einer Obsidian-Bühne über die letzten 18 % (bis 0,88 Deckkraft)', () => {
    expect(boot).toMatch(/\.loading \.ld-hud \{[^}]*bottom: max\(5vh,/);
    expect(boot).toMatch(/\.loading \.ld-veil \{[^}]*bottom: 0; height: 18%;[^}]*linear-gradient\(to top, rgba\(4, 6, 8, 0\.88\) 0%[^}]*rgba\(4, 6, 8, 0\) 100%\)/);
  });

  it('reduzierte Bewegung: alle Boot-Animationen stehen', () => {
    const rm = boot.slice(boot.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    for (const c of ['.ld-cam', '.ld-glow', '.ld-ray', '.ld-shim', '.ld-fog::before', '.ld-fog::after', '.ld-flash', '.ld-spark', '.ld-fill::after', '.ld-clip::after']) expect(rm, c).toContain(c);
    expect(rm).toMatch(/\.loading \.ld-sheen \{ display: none; \}/);
    // die Regel für die Leiste des Welt-Laders bleibt wie bisher in dieser Liste (sie stand schon vor 4.9.7a-Boot hier)
    expect(rm).toContain('.aaa-progress > i::before');
  });
});

describe('4.9.7a-Boot · Glut-Fläche und sauberes Stoppen', () => {
  const embers = src('ui/bootEmbers.ts');
  const loader = src('ui/loadingScreen.ts');

  it('2D-Zeichenfläche, kein WebGL, 125 – 140 Teilchen in zwei Ebenen (15 – 20 Bokeh), nie mehr auf großen Bühnen', () => {
    expect(embers).toMatch(/getContext\('2d'\)/);
    expect(embers).not.toMatch(/getContext\(['"](webgl|experimental)|from 'three'/);
    expect(EMBER_COUNT + BOKEH_COUNT).toBeGreaterThanOrEqual(125);
    expect(EMBER_COUNT + BOKEH_COUNT).toBeLessThanOrEqual(140);
    expect(BOKEH_COUNT).toBeGreaterThanOrEqual(15); expect(BOKEH_COUNT).toBeLessThanOrEqual(20);
    expect(emberScale(1920, 1080)).toBe(1);
    expect(emberScale(5120, 2880)).toBe(1);
    expect(emberScale(820, 461)).toBeCloseTo(0.4, 6);
  });

  it('Herkunft rund um die Krone und unter dem Lichtdurchbruch, Gewichte ergeben 1, Farben Altgold bis Glut-Orange', () => {
    expect(EMBER_ZONES.reduce((s, z) => s + z[4], 0)).toBeCloseTo(1, 6);
    for (const [x0, x1, y0, y1] of EMBER_ZONES) {
      expect(x0).toBeGreaterThanOrEqual(0.3); expect(x1).toBeLessThanOrEqual(0.7);
      expect(y0).toBeLessThan(y1); expect(y1).toBeLessThanOrEqual(0.85);
    }
    expect(EMBER_TINTS.length).toBe(3);
    // vom hellen Gold zum dunklen Orange: Grün- und Blauanteil sinken
    for (let i = 1; i < 3; i++) { expect(EMBER_TINTS[i][1]).toBeLessThan(EMBER_TINTS[i - 1][1]); expect(EMBER_TINTS[i][2]).toBeLessThan(EMBER_TINTS[i - 1][2]); }
  });

  it('keine Speicheranforderung je Bild (kein `new`, keine Objekt- oder Listen-Literale in der Bildschleife)', () => {
    const at = embers.indexOf('private readonly tick');
    const tick = embers.slice(at, embers.indexOf('dispose()', at));
    expect(tick.length).toBeGreaterThan(200);
    expect(tick).not.toMatch(/\bnew\b|=\s*\{|=\s*\[|\.map\(|\.filter\(/);
  });

  it('nach dem Ausblenden: Glut-Schleife und Balken-Schleife enden, der Knoten wird entfernt', () => {
    const fin = loader.slice(loader.indexOf('async finish()'));
    expect(fin).toMatch(/cancelAnimationFrame\(this\.raf\); this\.embers\?\.dispose\(\); this\.el\.remove\(\);/);
    expect(embers).toMatch(/dispose\(\) \{\s*this\.alive = false;\s*cancelAnimationFrame\(this\.raf\);/);
    // reduzierte Bewegung: die Glut startet gar nicht erst
    expect(embers).toMatch(/if \(!this\.ctx \|\| reduce\) \{ this\.alive = false; return; \}/);
  });
});
