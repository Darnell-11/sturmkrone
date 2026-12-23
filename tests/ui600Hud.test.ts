// Update 6.0 · HUD nach der Sichtprüfung: klar gefasste Rauchglas-Tafeln, eigene Zeichen je Kraft, Schiffsriss je Klasse, Meldungen und
// Schadenszahlen auf der freien Fläche.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTION_STYLES } from '../src/data/actionStyles';
import { GEIST } from '../src/data/classes';
import { ARENA } from '../src/data/showcaseArena';
import { CONSUMABLES } from '../src/data/items';
import { SHIP_CLASSES } from '../src/data/ships';
import { NUMBER_FAN } from '../src/ui/combatOverlay';
import { STATION_CONTROLS } from '../src/crew/stationInfo';
import { freeSlot, keepClear, noticeAbove, noticeSlot, standIn, type Box } from '../src/ui/freeArea';
import { PLAQUE, PlaqueQueue } from '../src/ui/nautical/plaque';
import { ART_IDS, artId, artSign } from '../src/ui/nautical/artSigns';
import { GOODS_IDS, goodsArt } from '../src/ui/nautical/goods';
import { RISS, shipRiss } from '../src/ui/nautical/shipRiss';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const LEFT: Box = { l: 10, t: 10, r: 320, b: 720 }, W = 1440, H = 900;

describe('6.0: Kräfte-Leiste', () => {
  it('jede Form jedes Stils und jede Geistes-Kraft hat ein eigenes, gezeichnetes Zeichen – nie zwei gleiche in einer Leiste', () => {
    for (const st of Object.values(ACTION_STYLES)) {
      const ids = [...st.skills.map((k) => k.id), ...GEIST.map((g) => g.id)];
      expect(st.skills.length, st.id).toBe(10);
      const signs = ids.map((id) => { expect(artId(id), id).not.toBeNull(); return artSign(id); });
      expect(new Set(signs).size, st.id).toBe(14);
    }
  });
  it('Wille und Königsdruck sind verschieden, keine Kraft ist ein nacktes Kreuz oder ein Schriftzeichen', () => {
    expect(artSign('wille')).not.toBe(artSign('koenig'));
    for (const id of ART_IDS) { const s = artSign(id); expect(s, id).toMatch(/^<svg class="nt-g art"/); expect(s, id).not.toMatch(/<text|undefined|NaN/); }
    expect(artSign('gibtesnicht', '⚓')).toContain('<svg'); expect(artId('saebel.k11')).toBeNull();
  });
  it('Leiste, Handy-Knöpfe und Klassenfenster zeigen dieselben Zeichen', () => {
    for (const f of ['fighterHud', 'touchControls', 'classScreen', 'classShowcase']) expect(read(`src/ui/${f}.ts`), f).toContain('artSign(');
    const g = read('src/core/game.ts'); expect(g).toContain("lock ? '🔒' : k.id,"); expect(g).toContain('this.touch.setArt(a, GEIST[i].id,');
  });
});

describe('6.0: Klassenvorschau beim Öffnen', () => {
  it('öffnet erst, wenn Figur, Säbel und ihre Shader bereit sind, und wartet höchstens einmal je Klick', () => {
    const g = read('src/core/game.ts'), o = g.slice(g.indexOf('  openClassPreview() {'), g.indexOf('  private closeClassPreview('));
    expect(o).toContain('if (!this.previewPass && (!this.previewReady || !vfxMeshesReady() || heroMissing(look)))'); expect(o).toContain('void this.preparePreview(look).then(open, open);');
    expect(o.indexOf('this.preparePreview(look)')).toBeLessThan(o.indexOf('this.menus.hide();'));
    expect(o).toMatch(/if \(!still\(\) \|\| !this\.state\.is\('menu'\)\) \{ assetPool\.leaveScope\('preview:saebel'\); return; \}/);
    const p = g.slice(g.indexOf('  private async preparePreview('), g.indexOf('  /** 4.92: läuft die Klassenvorschau vom Startbildschirm'));
    // Vorwärm-Stufe, Effekte, Kleidung samt Bart und der echte Säbel laufen gleichzeitig; erst danach geht das Fenster auf
    expect(p).toContain('await Promise.all([this.warmExtras, this.world.streamVfx(), figure(), blade()]);');
    expect(p).toContain('await heroMissing(look); await this.world.warmPlayer(warm);'); expect(p).toContain("await streamHeroSabre('preview:saebel');");
    expect(read('src/ui/menus.ts')).toContain("b.textContent = 'Bühne wird vorbereitet …';");
  });
  it('hat eigenes Licht: heller Vormittag, klares Wetter, stehende Uhr – und gibt beides beim Verlassen zurück', () => {
    const w = read('src/world/seaWorld.ts'), a = w.slice(w.indexOf('  startArena('), w.indexOf('  setArenaClass(')), e = w.slice(w.indexOf('  endArena('), w.indexOf('  private arenaActTick('));
    expect(ARENA.hour).toBeGreaterThan(8); expect(ARENA.hour).toBeLessThan(12);
    expect(a).toContain("this.env.setState({ time: ARENA.hour, weather: 'klar' });"); expect(a.indexOf('this.leaveTitle();')).toBeLessThan(a.indexOf('ARENA.hour'));
    expect(e).toMatch(/timeSpeed = 1;\s*this\.env\.weather\.auto = true;\s*if \(title\) this\.titleMood\(\);/);
  });
  it('zeigt Figur und Puppen nebeneinander: die Kamera steht beim Öffnen schräg, die Figur schaut weiter zu den Puppen', () => {
    const w = read('src/world/seaWorld.ts'), l = w.slice(w.indexOf('  private arenaToLand('), w.indexOf('  private arenaToSea('));
    expect(l).toContain('foot.place(fx, fz, a.spot.yaw, this.groundProxy);'); expect(l).toContain('this.footYaw = a.spot.yaw + ARENA.view;');
    expect(Math.abs(ARENA.view)).toBeGreaterThan(0.3); expect(Math.abs(ARENA.view)).toBeLessThan(0.8);
  });
  it('beginnt mit einem harten Schnitt statt der Überblendung quer über die Bucht', () => {
    const w = read('src/world/seaWorld.ts'); expect(w.slice(w.indexOf('  startArena('), w.indexOf('  setArenaClass('))).toContain('this.camCutOnce = true;');
  });
});

describe('6.0: gemalte Vorräte', () => {
  it('jeder Vorrat hat ein eigenes Bild, zusammen unter 200 KB', () => {
    expect([...GOODS_IDS].sort()).toEqual(CONSUMABLES.map((c) => c.id).sort());
    let sum = 0;
    for (const id of GOODS_IDS) { const f = join(__dirname, '..', 'public', 'ui', 'goods', `${id}.webp`); expect(existsSync(f), id).toBe(true); sum += statSync(f).size; expect(goodsArt(id)).toContain(`ui/goods/${id}.webp`); }
    expect(sum).toBeLessThan(200 * 1024); expect(goodsArt('gibtesnicht')).toBe('');
  });
  it('Markt, Seekiste, Schnellleiste und Kompendium zeigen dieselben Bilder', () => {
    const shop = read('src/ui/views/shopView.ts'); expect(shop).toContain('goodsArt(id.slice(5))'); expect(shop).toContain('itemArt(`item:${c.id}`)');
    expect(read('src/ui/inventory.ts')).toContain('itemArt(`item:${b.id}`)'); expect(read('src/ui/views/codexView.ts')).toContain('goodsArt(');
  });
});

describe('6.0: Schiffsriss', () => {
  it('sieben Klassen, sieben Zeichnungen: Länge und Masten nach dem Bauplan, keine Vorsegel, keine kaputten Zahlen', () => {
    expect(RISS.length).toBe(SHIP_CLASSES.length);
    const all = SHIP_CLASSES.map((_, c) => shipRiss(c, { plan: true, posts: 2 }));
    expect(new Set(all).size).toBe(7);
    SHIP_CLASSES.forEach((s, c) => {
      if (c) expect(RISS[c].len).toBeGreaterThan(RISS[c - 1].len);
      const mini = shipRiss(c, { mini: true, sails: 3 }), sails = /<g class="sail">(.*?)<\/g>/.exec(mini)![1].split('<path').length - 1;
      expect(sails, s.id).toBe(s.masts.length * 3); // drei Rahsegel je Mast, sonst nichts
      for (const t of [mini, all[c], shipRiss(c, { sails: 5, guns: 5 })]) expect(t).not.toMatch(/NaN|undefined|Infinity/);
    });
  });
  it('Ausbau ist sichtbar: Royals und Besan ab Segel-Stufe 4, offene Pforten nach der Kanonen-Stufe, Posten-Marken im Riss', () => {
    const n = (s: string, re: RegExp) => (s.match(re) ?? []).length;
    expect(shipRiss(3, { sails: 5 })).not.toBe(shipRiss(3, { sails: 3 })); expect(shipRiss(3, { guns: 5 }).length).toBeGreaterThan(shipRiss(3, { guns: 0 }).length);
    expect(n(shipRiss(6, { plan: true, posts: 5 }), /<text class="post"/g)).toBe(5); expect(shipRiss(2, { title: '<x>' })).toContain('<title>x</title>');
  });
  it('die Klötzchen-Silhouette ist weg', () => { expect(read('src/ui/nauticArt.ts')).not.toContain('shipSilhouette'); for (const f of ['hud', 'crewScreens', 'nautical/ships']) expect(read(`src/ui/${f}.ts`)).toContain('shipRiss('); });
});

describe('6.0: Rauchglas-Tafeln', () => {
  const css = read('src/ui/css/hud.css'), tok = read('src/ui/css/tokens.css');
  it('linke Spalte, Auftrag und Boss: gleichmäßige Fläche mit Haarlinie, so groß wie der Inhalt, keine Masken und keine auslaufenden Schleier', () => {
    const r = /\.hud-tl::before, \.hud-quest::before \{([^}]*)\}/.exec(css)![1];
    expect(r).toContain('inset: 0'); expect(r).toContain('background: var(--smoke-plate)'); expect(r).toContain('box-shadow: var(--smoke-edge)'); expect(r).not.toContain('mask');
    expect(css).not.toMatch(/\.hud-quest::before \{[^}]*mask/); expect(/\.hud-boss::before \{([^}]*)\}/.exec(css)![1]).not.toMatch(/mask|transparent/);
    expect(tok).toMatch(/--smoke-edge: inset 0 0 0 1px rgba\(194, 155, 87/); for (const n of ['--smoke-plate', '--smoke-edge', '--smoke-c', '--plate']) expect(tok.match(new RegExp(`^\\s*${n}:`, 'gm')), n).toHaveLength(1); expect(read('src/ui/css/crew.css')).not.toContain('--od-smoke');
  });
});

describe('6.0: freie Fläche', () => {
  const at = { x: 0, y: 0 };
  it('Schadenszahlen rücken an den Rand der linken Spalte, bleiben ganz im Bild und werden sonst nicht bewegt', () => {
    keepClear(270, 640, 30, 18, W, H, [LEFT], at); expect(at.x - 30).toBeGreaterThanOrEqual(LEFT.r); expect(at.y).toBe(640);
    keepClear(800, 400, 30, 18, W, H, [LEFT], at); expect(at).toEqual({ x: 800, y: 400 });
    keepClear(1438, 895, 30, 18, W, H, [], at); expect(at.x + 30).toBeLessThanOrEqual(W); expect(at.y + 18).toBeLessThanOrEqual(H);
  });
  it('zwischen zwei Tafeln landet die Zahl in keiner von beiden', () => {
    const chat: Box = { l: 10, t: 730, r: 330, b: 890 };
    for (const [x, y] of [[60, 725], [300, 760], [15, 15], [310, 715]]) {
      keepClear(x, y, 30, 18, W, H, [LEFT, chat], at);
      for (const q of [LEFT, chat]) expect(at.x + 30 <= q.l || at.x - 30 >= q.r || at.y + 18 <= q.t || at.y - 18 >= q.b, `${x}/${y}`).toBe(true);
    }
  });
  it('Fächer: gleichzeitige Treffer an einer Stelle berühren sich nicht (vierstellige Zahlen)', () => {
    const hw = 10 + 4 * 9, hh = 17;
    for (let a = 0; a < NUMBER_FAN.length; a++) for (let b = a + 1; b < NUMBER_FAN.length; b++) {
      const dx = Math.abs(NUMBER_FAN[a][0] - NUMBER_FAN[b][0]), dy = Math.abs(NUMBER_FAN[a][1] - NUMBER_FAN[b][1]);
      expect(dx >= 2 * hw || dy >= 2 * hh, `${a}/${b}`).toBe(true);
    }
  });
  it('mehrere Treffer hinter derselben Tafel stapeln sich an der Kante, statt aufeinander zu liegen', () => {
    const all: Box[] = [LEFT];
    for (const [x, y] of [[270, 640], [262, 632], [280, 648], [255, 641], [300, 636]]) {
      expect(keepClear(x, y, 30, 18, W, H, all, at)).toBe(true);
      const b = { l: at.x - 30, r: at.x + 30, t: at.y - 18, b: at.y + 18 };
      for (const q of all) expect(b.r <= q.l || b.l >= q.r || b.b <= q.t || b.t >= q.b).toBe(true);
      expect(Math.abs(at.y - y)).toBeLessThan(120); all.push(b);
    }
    expect(keepClear(800, 400, 30, 18, W, H, all, at)).toBe(false);
  });
  it('Meldungen: freier Platz bleibt, unter Fenstern geht es weiter, ohne Platz wird gewartet', () => {
    const war: Box = { l: 528, t: 80, r: 912, b: 190 }, card: Box = { l: 510, t: 245, r: 930, b: 655 };
    expect(noticeSlot(185, 600, 60, 720, [], 760)).toBe(185);
    expect(noticeSlot(185, 600, 60, 720, [war, card], 760)).toBe(665); // unter beiden Fenstern
    expect(noticeSlot(185, 600, 60, 720, [war, card], 700)).toBeNull(); // Leisten im Weg: warten
    expect(noticeSlot(185, 600, 40, 720, [war], 760)).toBe(200); // Luft zum Banner
    expect(noticeSlot(190, 600, 55, 720, [war, card], 760)).toBe(665); // ohne Luft dazwischen lieber darunter
  });
  it('im Menü ohne Fußleiste steht die Meldung über den Knöpfen, nie auf ihnen; reicht der Platz nicht, wartet sie', () => {
    const a: Box = { l: 587, t: 825, r: 703, b: 869 }, b: Box = { l: 719, t: 825, r: 852, b: 869 };
    expect(noticeAbove(882, 40, 420, 1020, [], 360)).toBe(842);
    expect(noticeAbove(882, 40, 420, 1020, [a, b], 360)).toBe(777); // 8 px über der Knopfreihe
    expect(noticeAbove(882, 40, 420, 580, [a, b], 360)).toBe(842); // daneben ist frei
    expect(noticeAbove(882, 40, 420, 1020, [a, b, { l: 400, t: 300, r: 1100, b: 800 }], 360)).toBeNull();
  });
  it('während der Zeremonie der Kaperbriefe warten Meldungen und altern nicht', () => {
    const h = read('src/ui/hud.ts');
    expect(h).toContain("document.querySelector('.seal-reveal')"); expect(read('src/ui/ceremony.ts')).toContain('class="seal-reveal ');
    expect(h).toMatch(/if \(Hud\.ceremony\(\)\) return false;\s*if \(win\)/); expect(h).toContain('for (const w of this.waiting) w.at = now; return;');
  });
  it('das HUD fragt die Fenster ab und lässt Meldungen warten', () => {
    const h = read('src/ui/hud.ts');
    for (const s of ['.inspect', '.hud-invite', '.hud-partywarn', '.loot-rolls', '.dlgx-main']) expect(/MID = '([^']*)'/.exec(h)![1]).toContain(s);
    expect(h).toContain('this.waiting.push('); expect(read('src/core/game.ts')).toContain('this.overlay.blocks = () => this.hud.blocks();');
  });
});

describe('6.0: Spielanzeige ohne Überdeckungen', () => {
  const hit = (a: Box, b: Box, gap = 0) => a.l < b.r + gap && a.r > b.l - gap && a.t < b.b + gap && a.b > b.t - gap;
  it('Beutefenster und Plakette: nächster freier Platz mit Luft zu jeder Tafel, sonst keiner', () => {
    const area: Box = { l: 0, t: 0, r: 1280, b: 720 };
    const krieg: Box = { l: 420, t: 60, r: 860, b: 190 }, boss: Box = { l: 360, t: 200, r: 920, b: 260 }, karte: Box = { l: 1080, t: 10, r: 1270, b: 200 };
    const p = freeSlot(300, 160, area, [LEFT, krieg, boss, karte], { x: 900, y: 80 })!;
    const q = { l: p.x, t: p.y, r: p.x + 300, b: p.y + 160 };
    for (const b of [LEFT, krieg, boss, karte]) expect(hit(q, b, 7)).toBe(false);
    expect(q.l >= 0 && q.t >= 0 && q.r <= 1280 && q.b <= 720).toBe(true);
    // Wunschlage frei: nichts wandert
    expect(freeSlot(300, 160, area, [LEFT], { x: 700, y: 300 })).toEqual({ x: 700, y: 300 });
    // alles belegt oder zu groß
    expect(freeSlot(300, 160, area, [area], { x: 700, y: 300 })).toBeNull();
    expect(freeSlot(1400, 160, area, [], { x: 0, y: 0 })).toBeNull();
  });
  it('Handy ohne freien Fleck: die Meldung löst den Kompass ab, die Plakette die Auftragstafel – nie auf eine Nachbartafel', () => {
    const kompass: Box = { l: 27, t: 8, r: 363, b: 66 }, tafel: Box = { l: 10, t: 71, r: 191, b: 445 }, marke: Box = { l: 140, t: 50, r: 250, b: 62 };
    expect(standIn(40, kompass, [kompass, marke, tafel])).toBe(17);
    expect(standIn(56, kompass, [kompass, marke, tafel])).toBe(9);
    expect(standIn(66, kompass, [kompass, marke, tafel])).toBeNull();
    const auftrag: Box = { l: 199, t: 210, r: 380, b: 319 }, leiste: Box = { l: 310, t: 321, r: 380, b: 535 };
    expect(standIn(80, auftrag, [auftrag, tafel, leiste])).toBeCloseTo(224.5);
    expect(standIn(130, auftrag, [auftrag, tafel, leiste])).toBeNull();
  });
  it('Plakette ohne Platz wartet, rückt nach vorn und verfällt nach vierzehn Sekunden', () => {
    const q = new PlaqueQueue(); q.push('Ankerglück', 'Freihafen', {}, 0); q.push('Eisenfjord', '', {}, 0.1);
    const it0 = q.next(0.2)!; q.back(it0, 0.3);
    expect(q.next(0.4)?.title).toBe('Ankerglück');
    q.back(it0, PLAQUE.stale + 1); expect(q.wait.map((w) => w.title)).toEqual(['Eisenfjord']);
  });
  it('jede Tafel mit Erklärung am Rand legt ihren Tooltip neben die Spalte; die Leiste der Crew spricht deutsch', () => {
    const s = read('src/ui/hud.ts');
    for (const c of ['hud-tl', 'hud-mapbox', 'hud-orders']) expect(s, c).toMatch(new RegExp(`class="${c}" data-tip-out`));
    expect(STATION_CONTROLS).not.toMatch(/LMB|RMB|Dbl|Presets/);
    expect(STATION_CONTROLS).toContain('Rechtsklick −1');
  });
  it('Meldungen liegen am Handy nie auf Fenstertext: in Menüs warten sie bis zum Schließen', () => {
    expect(read('src/ui/hud.ts')).toMatch(/private held\(now: number\): boolean \{\s*return this\.holdInMenus && now - this\.inputAt > 900/);
  });
  it('der Fenstertitel kommt erst zurück, wenn die Meldung ausgeblendet ist; eine geleerte Meldung zeigt keine leere Plakette', () => {
    const s = read('src/ui/hud.ts'), css = read('src/ui/css/hud.css');
    const ms = +s.match(/private headBack\(\) \{\s*if \(this\.headEl\) window\.setTimeout\([^\n]*, (\d+)\);/)![1];
    const fade = +css.match(/\.hud-toast \{[^}]*transition: opacity ([\d.]+)s/)![1] * 1000;
    expect(ms).toBeGreaterThan(fade);
    expect(css).toMatch(/\.hud-toast:empty \{ visibility: hidden; transition: none; \}/);
  });
  it('Ortsplakette und Meldung vertreiben sich nicht: beide zählen ab dem ersten Bild, eine sitzende Plakette bleibt stehen', () => {
    const s = read('src/ui/hud.ts'), p = read('src/ui/nautical/plaque.ts');
    expect(s).toContain("!!e.closest('.nt-plaque, .hud-notice > .on') || e.checkVisibility(");
    expect(s).toMatch(/if \(e\.dataset\.seat && this\.plaqueClear\(e, blocks\)\) return true;/);
    expect(s).toContain("[[this.questEl, 'auftrag'], [strip, 'kompass']]");
    expect(s, 'die Meldung nimmt nie den Platz, an dem die Plakette steht').toContain('c === this.seat) return false;');
    expect(s).toContain('plaqueHost.done = () => this.unseat();');
    expect(s, 'der ausgeklappte Chat zählt als belegt').toContain('.chat-pill, .chat-box, .boss-name');
    expect(p).toMatch(/setInterval\(\(\) => \{ if \(el\.isConnected\) refitPlaque\(\)/);
    expect(p, 'zu früh verdrängt: sie kommt noch einmal').toMatch(/now\(\) - shown\.t > PLAQUE\.read\) return;\s*queue\.back\(/);
    expect(PLAQUE.read).toBeLessThan(PLAQUE.dur / 2);
    expect(read('src/ui/css/hud.css')).toContain(':is(.hud-quest, .compass).yield { opacity: 0; }');
  });
  it('Handy hochkant mit Browserleiste: der ausgeklappte Chat verbirgt Crew-Leiste und Willenskraft', () => {
    expect(read('src/ui/css/hud.css')).toContain("html.touch .hud:has(.hud-chat[data-expanded='1']) :is(.hud-orders, .fhud) { visibility: hidden; }");
  });
  it('Handy: Menüeinträge sind hoch wie quer mindestens 40 px hoch', () => {
    expect(read('src/ui/css/title.css').match(/\.aaa-nav-item:not\(\.first\) \{ min-height: 2\.5rem;/g)).toHaveLength(2);
  });
  it('die Bildnisse der Taverne sind bestellt, bevor jemand die Tür öffnet', () => {
    expect(read('src/core/game.ts')).toContain('warmTavern(');
    expect(read('src/ui/menus.ts')).toMatch(/warmTavern\(step: number\): number/);
  });
});
