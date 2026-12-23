// Update 6.0 · Oberfläche: Designsystem (Bausteine, Zeichen, Tooltip, Titel-Plakette, Windrose), Porträt-Speicher, Ansichten (Kompendium,
// Klassenfenster mit Prüfung und Kosmos, Werft, Vor-Spiel, Charakterwahl) und die Regeln „keine Browser-Bedienteile, keine Schriftzeichen-Bilder“.
import { NODE_SIZE, TREE_CROP, treeLayout } from '../src/ui/classTreeGraph';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { btn, facts, seal, stars, tip, windowBody } from '../src/ui/nautical/parts';
import { SIGN_CHARS, sign, signId, signText, soft } from '../src/ui/nautical/signs';
import { tipPlace } from '../src/ui/nautical/tooltip';
import { PLAQUE, PlaqueQueue } from '../src/ui/nautical/plaque';
import { SCENE_IDS } from '../src/ui/nautical/scenes';
import { castLook, castName, castPoster } from '../src/ui/nautical/cast';
import { TOWN_WOMEN } from '../src/life/castLook';
import { genderOf } from '../src/data/characterParts';
import { officerBio } from '../src/ui/nautical/officerBios';
import { PORTRAIT_BUDGET, PortraitGallery, type PortraitPainter } from '../src/ui/portraitRenderer';
import { TRIM_ARC, TRIM_FULL, windRoseSvg, windTrim } from '../src/ui/windRose';
import { hintHtml } from '../src/ui/hud';
import { LOADING_TIPS } from '../src/data/loadingTips';
import { TOUCH_FOOT, TOUCH_SEA } from '../src/data/touchLayout';
import { codexCard, codexCount, codexTiles } from '../src/ui/views/codexView';
import { creditsView } from '../src/ui/views/frontView';
import { yardCams, yardRail } from '../src/ui/views/yardView';
import { classScreenHtml, newClassUi, starSpot, type ClassView } from '../src/ui/classScreen';
import { artKey } from '../src/ui/inventory';
import { catalog } from '../src/data/catalog';
import { WEAPONS, WEAPON_LINES } from '../src/data/items';
import { emptyClass, autoFill, classFree } from '../src/data/classes';
import { TREE_BY_ID } from '../src/data/talentTrees';
import { KAISER_IDS } from '../src/data/kaiserIslands';
import { OFFICER_BY_ID } from '../src/crew/crewOfficers';
import { QUESTS, TOWN_NPCS, VILLAGE_NPC_BY_ID } from '../src/data/quests';
import { COMMANDER_BY_ID } from '../src/data/campaigns';
import { ACT_LABEL } from '../src/graphics/ultimateCinematics';
import { itemArt, marketView } from '../src/ui/views/shopView';
import { tavernHtml, type CrewScreenCtx } from '../src/ui/crewScreens';
import { starterRoster } from '../src/crew/crewRules';
import { OFFICER_POSTS, SAILOR_SLOTS } from '../src/crew/crewData';
import { bonusRows, SETS, setSteps, tierOfSet } from '../src/data/gear';
import type { Game } from '../src/core/game';
import { buildTrainingDummy } from '../src/world/trainingDummy';
import type { Mesh } from 'three';

const COSMOS = TREE_BY_ID.kosmos.nodes, SKYFALL = 'kosmos.himmelssturz';
const ROOT = join(__dirname, '..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const walk = (d: string): string[] => readdirSync(join(ROOT, d)).flatMap((n) => (statSync(join(ROOT, d, n)).isDirectory() ? walk(`${d}/${n}`) : [`${d}/${n}`]));
const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\u2B00-\u2BFF]/u;

describe('6.0 · Bausteine', () => {
  it('Text wird maskiert, Tooltips laufen über data-tip, nie über title', () => {
    expect(btn('<b>x', 'go', { tip: 'a"b' })).toContain('&lt;b&gt;x');
    expect(btn('x', 'go', { tip: 'Hinweis' })).toContain('data-tip="Hinweis"');
    expect(tip('Text', 'Kopf')).toContain('data-tip-h="Kopf"');
    for (const h of [btn('x', 'go', { tip: 'y' }), seal('crown', { tip: 'z' }), facts([['A', 'B']]), stars(3)]) expect(h).not.toMatch(/\stitle=/);
  });
  it('ein Fenster besteht aus Kopf, Inhalt und Fuß', () => {
    const h = windowBody({ title: 'Probe', body: '<p>i</p>', foot: 'f' });
    expect(h.indexOf('nt-win-head')).toBeLessThan(h.indexOf('nt-win-body'));
    expect(h.indexOf('nt-win-body')).toBeLessThan(h.indexOf('nt-win-foot'));
  });
});

describe('6.0 · Zeichen statt Emojis', () => {
  it('jedes Schriftzeichen aus den Spieldaten hat eine Zeichnung', () => {
    const miss = new Map<string, string>();
    for (const f of walk('src/data').filter((x) => x.endsWith('.ts'))) {
      for (const m of read(f).matchAll(/\b(?:icon|crest|glyph): '([^']{1,3})'/g)) if (EMOJI.test(m[1]) && !signId(m[1])) miss.set(m[1], f);
    }
    expect([...miss]).toEqual([]);
  });
  it('sign zeichnet, signText maskiert Text und ersetzt nur bekannte Zeichen', () => {
    for (const c of SIGN_CHARS) expect(sign(c), c).not.toContain('<text');
    const h = signText('⚔ Sieg <b> 3');
    expect(h).toContain('<svg');
    expect(h).toContain('&lt;b&gt; 3');
    expect(h).not.toContain('⚔');
  });
  it('Tastenhinweise werden zu Tastenkappen, Fließtext bleibt Fließtext', () => {
    expect(hintHtml('W: Laufen · Leertaste: Sprung · E: Greifen').match(/<kbd>/g)).toHaveLength(3);
    expect(hintHtml('Setz die Segel und fahr hinaus.')).not.toContain('<kbd>');
  });
});

describe('6.0 · Tooltip und Titel-Plakette', () => {
  it('klappt nach innen auf und bleibt in jedem Bildformat im Bild', () => {
    for (const [W, H] of [[1920, 1080], [3440, 1440], [844, 390], [390, 844]]) {
      for (const r of [{ left: 0, top: 0, right: 40, bottom: 40 }, { left: W - 40, top: H - 40, right: W, bottom: H }, { left: W - 60, top: 20, right: W, bottom: H - 20 }]) {
        const p = tipPlace(r, 280, 90, W, H);
        expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x + 280).toBeLessThanOrEqual(W);
        expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y + 90).toBeLessThanOrEqual(H);
      }
    }
  });
  it('in den Spalten der Spielanzeige steht er neben der Spalte, ohne Platz (Handy hochkant) unter oder über der Tafel', () => {
    const col = { left: 12, right: 330 }, r = { left: 20, right: 320, top: 300, bottom: 340 };
    const p = tipPlace(r, 280, 90, 1920, 1080, 10, col);
    expect(p.side).toBe('rechts'); expect(p.x).toBeGreaterThanOrEqual(col.right + 10);
    const q = tipPlace({ left: 1700, right: 1900, top: 20, bottom: 60 }, 280, 90, 1920, 1080, 10, { left: 1690, right: 1908 });
    expect(q.side).toBe('links'); expect(q.x + 280).toBeLessThanOrEqual(1690 - 10); expect(q.y).toBeGreaterThanOrEqual(10);
    expect(['unten', 'oben']).toContain(tipPlace(r, 280, 90, 390, 844, 10, col).side);
  });
  it('Plaketten kommen nacheinander, Wiederholungen fallen weg, höchstens zwei warten', () => {
    const q = new PlaqueQueue();
    expect(q.push('Ankerglück', '', {}, 0)).toBe(true);
    expect(q.push('Ankerglück', '', {}, 1)).toBe(false);
    expect(q.next(0)?.title).toBe('Ankerglück');
    q.push('A', '', {}, 1); q.push('B', '', {}, 1); q.push('C', '', {}, 1);
    expect(q.wait.map((x) => x.title)).toEqual(['B', 'C']);
    expect(q.next(1)).toBeNull();
    expect(q.next(PLAQUE.dur + 0.3)?.title).toBe('B');
    expect(q.push('Ankerglück', '', { force: true }, 5)).toBe(true);
  });
  it('neue Gewässer, Inseln und Entdeckungen erscheinen als Titel-Plakette, die Einstellung schaltet sie ab', () => {
    const g = read('src/core/game.ts');
    expect(g).toContain("this.sectorBanner.onEnter = (s) => showPlaque(s.name.replace(/^Sektor /, '').split(' · ')[0], s.epithet);");
    expect(g).toContain("showPlaque(def.name, 'Neue Insel entdeckt')");
    expect(g).toContain('setPlaqueEnabled(s.sectorBanner);');
  });
});

describe('6.0 · Windrose', () => {
  it('Achterwind füllt die Segel, der Bogen endet genau bei der Grenze', () => {
    expect(windTrim(0).k).toBeCloseTo(1); expect(windTrim(0).best).toBe(true);
    expect(windTrim(Math.PI).k).toBeCloseTo(0); expect(windTrim(Math.PI).best).toBe(false);
    expect(windTrim(TRIM_ARC).k).toBeCloseTo(TRIM_FULL); expect(windTrim(TRIM_ARC + 0.02).best).toBe(false);
    expect(windTrim(-TRIM_ARC).best).toBe(true);
    expect(windRoseSvg()).toContain('nav-arrow');
  });
});

describe('6.0 · Porträts', () => {
  const face = (key: string) => ({ key, look: () => ({}) as never, tone: '#fff' });
  it('das Budget hält: die am längsten nicht gesehenen Bilder fallen zuerst heraus', () => {
    expect(PORTRAIT_BUDGET).toBeLessThanOrEqual(2 * 1024 * 1024);
    const g = new PortraitGallery(100);
    g.store('a', 'u:a', 40); g.store('b', 'u:b', 40);
    expect(g.url(face('a'))).toBe('u:a');
    g.store('c', 'u:c', 40);
    expect(g.has('b')).toBe(false); expect(g.has('a')).toBe(true);
    expect(g.stats.bytes).toBeLessThanOrEqual(100);
  });
  it('im Gefecht beginnt kein neues Bild', () => {
    const g = new PortraitGallery(); let loads = 0;
    g.attach({ load: () => { loads++; return Promise.resolve(); }, pose: () => true, shoot: () => Promise.resolve(null), rest: () => {} } as unknown as PortraitPainter);
    expect(g.url(face('x'))).toBe('');
    for (let i = 0; i < 30; i++) g.pump(true);
    expect(loads).toBe(0);
    g.pump(false);
    expect(loads).toBe(1);
  });
  it('fehlte beim Zeichnen noch ein Stück, kommt das Bild in Ruhe höchstens zweimal nach', async () => {
    const g = new PortraitGallery(); let loads = 0;
    g.attach({ load: () => { loads++; return Promise.resolve(); }, whole: () => false, pose: () => false, shoot: () => Promise.resolve(null), rest: () => {} } as unknown as PortraitPainter);
    g.url(face('krone'));
    for (let i = 0; i < 40; i++) { g.pump(false); await Promise.resolve(); await Promise.resolve(); }
    expect(loads).toBe(3);
  });
  it('jeder Offizier hat eine Lebensgeschichte, jede Auftragsperson Name und Aussehen', () => {
    for (const d of Object.values(OFFICER_BY_ID)) expect(officerBio(d).length, d.id).toBeGreaterThan(40);
    for (const n of TOWN_NPCS) {
      expect(castName(n.id), n.id).toBe(n.name); expect(castLook(n.id), n.id).toBeTruthy();
      expect(genderOf(castLook(n.id)!), n.name).toBe(TOWN_WOMEN.has(n.id) ? 'female' : 'male');
      // Berufsbezeichnungen auf „-in“/„-frau“ gehören zu Frauen: neue Figuren dürfen in TOWN_WOMEN nicht vergessen werden
      expect(/(erin|frau|Bäuerin|meisterin|schmiedin|Händlerin|kapitänin)( |$)/.test(n.title), n.title).toBe(TOWN_WOMEN.has(n.id));
    }
    for (const n of Object.values(VILLAGE_NPC_BY_ID)) {
      expect(castName(n.id), n.id).toBe(n.name);
      expect(genderOf(castLook(n.id)!), n.name).toBe(TOWN_WOMEN.has(n.id) ? 'female' : 'male');
      expect(/(erin|frau|Bäuerin)( |$)/.test(n.title), n.title).toBe(TOWN_WOMEN.has(n.id));
    }
    // 6.0 Geschichte: wer einen Auftrag vergibt (auch die Kommandanten der Feldzüge und der Hafenmeister), hat Name, Gesicht und Bildnis
    for (const q of QUESTS) {
      expect(castName(q.giver).length, `${q.id}: ${q.giver}`).toBeGreaterThan(3);
      const l = castLook(q.giver);
      expect(l, `${q.id}: ${q.giver}`).toBeTruthy();
      expect(castPoster(q.giver)).toContain('data-portrait="');
      const c = COMMANDER_BY_ID[q.giver];
      if (c) expect(genderOf(l!), c.name).toBe(/(in|Direktorin) /.test(c.name.split(' ')[0] + ' ') ? 'female' : 'male');
    }
  });
});

describe('6.0 · Kompendium', () => {
  it('Fächer nach Gruppen, Blatt mit Werten und Herkunft, keine nackte Liste', () => {
    const all = catalog();
    const h = codexTiles(all, all[0].id, null);
    expect(h.match(/<button[^>]*class="cx-tile[ "]/g)).toHaveLength(all.length);
    expect(codexCard(all[0], null)).toContain(all[0].name.replace(/&/g, '&amp;'));
    expect(codexCount(3, 10)).toBe('3 von 10 Stücken');
  });
  it('Inventar-Stücke zeigen dieselben Zeichnungen: jeder Waffenrang hat einen Eintrag', () => {
    const ids = new Set(catalog().map((e) => e.id));
    for (let i = 0; i < 6; i++) expect(ids.has(artKey({ key: 'waffe', art: `weapon:schwert:${i}` })), `weapon:schwert:${i}`).toBe(true);
  });
});

describe('6.0 · Klassenfenster: Prüfung der Kaiser, Aufstieg und Kosmos', () => {
  const view = (o: Partial<ClassView> = {}): ClassView => {
    const c = emptyClass('schwert', 'saebel'); autoFill(c, 12);
    return { cls: c, level: 34, xp: 0, xpNeed: 100, pool: 20, free: classFree(c, 20), keys: { forms: Array(10).fill('1'), ult: 'V', geist: ['Q', 'R', 'T', 'G'] }, canChoose: true, ...o };
  };
  const rows = [{ label: 'Stufe 100', ok: true, have: 'Stufe 100' }];
  it('vor dem fünften Kaiser nur der Fortschritt – kein Wort von Stufe 101, Aufstieg oder Kosmos', () => {
    const h = classScreenHtml(view({ trial: { beaten: KAISER_IDS.slice(0, 2), rows: null, ascended: false } }), newClassUi());
    expect(h).toContain('Prüfung der fünf Kaiser'); expect(h).toContain('2/5');
    // Koordinaten der Zeichnung zählen nicht: geprüft wird, was der Spieler lesen kann (Text und Tooltips)
    const seen = [h.replace(/<[^>]*>/g, ' '), ...[...h.matchAll(/(?:data-tip(?:-h)?|aria-label)="([^"]*)"/g)].map((m) => m[1])].join(' ');
    expect(/\b101\b|Aufstieg|Kosmos/.exec(seen)).toBeNull();
    expect(h.includes('data-a="ascend"')).toBe(false);
  });
  it('nach allen fünf erscheinen die Bedingungen und der Knopf; er löst erst im zweiten Schritt aus', () => {
    const t = { beaten: [...KAISER_IDS], rows, ascended: false } as unknown as ClassView['trial'];
    expect(classScreenHtml(view({ trial: t }), newClassUi())).toMatch(/data-a="ascend"[\s\S]*Aufstieg wagen/);
    expect(classScreenHtml(view({ trial: t }), { ...newClassUi(), rise: true })).toContain('Jetzt aufsteigen');
    const zu = { ...t!, rows: [{ label: 'Stufe 100', ok: false, have: 'Stufe 34' }] } as ClassView['trial'];
    expect(classScreenHtml(view({ trial: zu }), newClassUi())).toMatch(/<button[^>]*data-a="ascend"[^>]*disabled/);
    expect(read('src/ui/menus.ts')).toContain('performAscension()');
  });
  it('Himmelskarte: der Himmelssturz in der Mitte, kein Stern liegt auf einem anderen', () => {
    expect(starSpot(SKYFALL)).toEqual({ x: 0, y: 0 });
    const p = COSMOS.map((n) => starSpot(n.id));
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) expect(Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y)).toBeGreaterThan(36);
    const block = Object.fromEntries(COSMOS.map((n) => [n.id, null]));
    const h = classScreenHtml(view({ cosmos: { free: 5, total: 5, lit: [], block, ult: 'stil' } }), { ...newClassUi(), tab: 'kosmos' });
    expect(h.match(/data-a="star"/g)).toHaveLength(COSMOS.length);
  });
});

describe('6.0 · Werft, Vor-Spiel, Ladebilder', () => {
  it('die Werft führt alle Bereiche in einem Fenster, die Kamera bleibt wählbar', () => {
    expect(yardRail('look', 2).match(/data-a="tab"/g)).toHaveLength(6);
    expect(yardCams([['all', 'Ganzes Schiff']], 'all')).toContain('aria-pressed="true"');
  });
  it('Mitwirkende nennt jedes Werk auf dem Pergament', () => {
    const h = creditsView();
    expect(h).toContain('nt-sheet'); expect(h).toContain('three.js'); expect(h).toContain('data-a="back"');
  });
  it('die Ratschläge sind kurz, eindeutig und ohne Schriftzeichen-Bilder', () => {
    expect(LOADING_TIPS.length).toBeGreaterThanOrEqual(12);
    expect(new Set(LOADING_TIPS.map((t) => t.head)).size).toBe(LOADING_TIPS.length);
    for (const t of LOADING_TIPS) { expect(t.text.length).toBeLessThan(150); expect(`${t.head}${t.text}`).not.toMatch(EMOJI); }
  });
  it('alle Szenenbilder liegen bereit und bleiben klein', () => {
    let sum = 0;
    for (const id of SCENE_IDS) { const f = join(ROOT, `public/ui/scenes/${id}.webp`); expect(existsSync(f), id).toBe(true); sum += statSync(f).size; }
    expect(sum).toBeLessThan(1.6 * 1024 * 1024);
  });
  it('Akt-Namen der Klassenvorschau stehen im Tooltip', () => { expect(Object.values(ACT_LABEL).length).toBe(3); expect(read('src/ui/classShowcase.ts')).toContain('data-tip="${esc(ACT_LABEL[a])}"'); });
});

describe('6.0 · Hausregeln der Oberfläche', () => {
  // Karten (D2), Raid-Tafel (F) und Editor (E) prüfen ihre eigenen Tests
  const MINE = walk('src/ui').filter((f) => f.endsWith('.ts') && !/\/map\/|mapView|minimap|raidScreens|raidPanel|editor|socketGearUi|uiTheme|worldMap/.test(f));
  it('keine Browser-Tooltips, keine Auswahllisten des Browsers', () => {
    for (const f of MINE) { const s = read(f); expect(s, f).not.toMatch(/ title="\$?\{?[^"]/); expect(s, f).not.toMatch(/<select[\s>]/); }
  });
  it('eigene Rollbalken und eigener Mauszeiger gelten überall, fremde title-Texte wandern in den Tooltip', () => {
    const css = walk('src/ui/css').filter((f) => f.endsWith('.css')).map(read).join('\n');
    expect(css).toMatch(/::-webkit-scrollbar-thumb/); expect(css).toMatch(/nt-cursor/);
    expect(read('src/ui/nautical/tooltip.ts')).toContain("t.removeAttribute('title')");
  });
  it('große Schirme: die Grundschrift wächst mit, bis 1080 Zeilen bleibt sie bei 16 px; am Steuer deckelt die Bildhöhe das HUD', () => {
    const m = /font-size: calc\(clamp\((\d+)px, (\d+)px \+ ([\d.]+)vmin, (\d+)px\)/.exec(read('src/ui/css/base.css'))!;
    const size = (h: number) => Math.min(Math.max(+m[1], +m[2] + (+m[3] * h) / 100), +m[4]);
    expect(size(720)).toBe(16); expect(size(1080)).toBeCloseTo(16, 1); expect(size(1440)).toBeCloseTo(19, 0); expect(size(2160)).toBeLessThanOrEqual(24);
    expect(read('src/ui/css/hud.css')).toMatch(/hud-ship:not\(\[hidden\]\)\)[^}]*font-size: min\(calc\(1rem \* var\(--hud-scale\)\), [\d.]+vh\)/);
  });
  it('jede Rüstungsstufe hat ihr eigenes Bild', () => {
    const armor = catalog().filter((e) => e.group === 'Rüstungsstufen');
    expect(armor.length).toBe(5); expect(new Set(armor.map((e) => itemArt(e.id))).size).toBe(5);
  });
  it('Kopfbedeckungen und besondere Waffen zeigen, was sie sind: Tuch, Mütze, Hut, Helm, Brille, Krone, Pistole', () => {
    const g = (name: string) => catalog().find((e) => e.name === name)?.glyph;
    expect([g('Seidenkopftuch'), g('Wollmütze'), g('Kapitänshut'), g('Eisenhelm'), g('Fliegerbrille')]).toEqual(['hat_tuch', 'hat_muetze', 'hat_dreispitz', 'helm', 'hat_brille']);
    expect([g('Kaiserkrone'), g('Steinschlosspistole des Admirals'), g('Hellebarde des Gouverneurs'), g('Parierdolch')]).toEqual(['hat_krone', 'pistol', 'halberd', 'dagger']);
    for (const e of catalog()) expect(itemArt(e.id), e.id).toMatch(/<svg|<img/);
  });
  it('lange Zusammensetzungen trennen am Wortteil, Kurzes bleibt ganz, Fremdes wird maskiert', () => {
    expect(soft('Arbeitshandschuhe')).toBe('Arbeits&shy;handschuhe'); expect(soft('Steinschlosspistole des Admirals')).toBe('Steinschloss&shy;pistole des Admirals');
    expect(soft('Admiralsepauletten')).toBe('Admirals&shy;epauletten'); expect(soft('Eisenhelm')).toBe('Eisenhelm'); expect(soft('<b>&')).toBe('&lt;b&gt;&amp;');
  });
  it('Touch: jeder Handgriff hat ein Sinnbild, große Knöpfe tragen den Namen in der Fläche, keine Trennstriche in der Aufschrift', () => {
    const src = read('src/ui/touchControls.ts'), named = new Set([...src.slice(src.indexOf('const ART'), src.indexOf('const artOf')).matchAll(/(\w+): (?:SIDE|DASH|CROSS|JUMP|sign|artSign)/g)].map((m) => m[1]));
    for (const b of [...TOUCH_SEA, ...TOUCH_FOOT]) if (!/^art\d|formPage|attack|heavy/.test(b.action)) expect(named.has(b.action), b.action).toBe(true);
    expect(src).toContain("const flat = (label: string) => label.replace(/-\\n/g, '')");
  });
  it('Fenster laufen weich aus: Blende nur an echten Rollflächen, Kiste mit leeren Fächern, nichtssagende Werte fehlen', () => {
    const css = (f: string) => readFileSync(`src/ui/css/${f}.css`, 'utf8');
    expect(css('nauticalTheme')).toMatch(/@supports \(animation-timeline: scroll\(self\)\) \{\s*:is\(\.nt-win-body, \.cx-list/);
    expect(css('nauticalTheme'), 'ohne Überlauf keine Blende').toMatch(/@property --nt-fb \{[^}]*initial-value: 0px/);
    expect(css('codex')).toMatch(/min-width: 1500px\)[^\n]*\.cx-list \.cx-tiles \{ grid-template-columns: repeat\(6,/);
    expect(readFileSync('src/ui/inventory.ts', 'utf8')).toMatch(/v\.className = 'iv-void'; v\.setAttribute\('aria-hidden', 'true'\)/);
    for (const l of Object.values(WEAPON_LINES)) { expect(l.stat(WEAPONS[0], 0)).toMatch(/^Grund/); expect(l.stat(WEAPONS[3], 3)).toMatch(/^\+25 /); }
    const card = codexCard(catalog().find((e) => e.id === 'weapon:schwert:0')!, null);
    expect(card).toContain('Grundschaden'); expect(card).not.toMatch(/keins|>\+?0</);
  });
  it('Klassenbaum: der Ausschnitt fasst jeden Knoten samt Zähler, rechts steht die Summe der Stärkungen', () => {
    for (const n of treeLayout().nodes) { expect(n.x - NODE_SIZE.ult / 2).toBeGreaterThan(TREE_CROP.x); expect(n.x + NODE_SIZE.ult / 2).toBeLessThan(TREE_CROP.x + TREE_CROP.w); }
    const src = read('src/ui/classScreen.ts'); expect(src).toContain('viewBox="${TREE_CROP.x} 0 ${TREE_CROP.w} ${TREE_H}"'); expect(src).toContain('sum = classBuffs(v.cls)');
  });
  it('Expeditionen: jede Route hat eine eigene Seekarte mit Küsten, Kurs und Lotungen', () => {
    const src = read('src/ui/armadaScreens.ts'), land = [...src.matchAll(/land: '([^']+)'/g)].map((m) => m[1]), way = [...src.matchAll(/way: '([^']+)'/g)].map((m) => m[1]);
    expect(new Set(land).size).toBe(3); expect(new Set(way).size).toBe(3); for (const l of land) expect((l.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
  it('Taverne: jeder Wunsch-Offizier zeigt seine Fähigkeit, die Musterung die Plätze aller sieben Klassen', () => {
    const roster = starterRoster(7, 2, 0), costs = { silver1: 350, silver10: 3500, gold1: 1, gold10: 10, hire: 120, heal: 0, renew: 0, renewOne: 156, rum: 720, medKit: 90 };
    const c = { cmd: { roster, costs: () => costs, crew: { officers: [], sailors: [] } }, gold: 5e5, tier: 2, t: 0, harbor: true, shipName: 'Korvette' } as unknown as CrewScreenCtx;
    for (const id of ['eisenbart', 'sera', 'torben', 'vex', 'kaelis']) {
      const d = OFFICER_BY_ID[id]; roster.pity.wish = id; const h = tavernHtml(c, '', null, 'eisenbart', 'ruf');
      expect(h, id).toContain(`<div class="tv-sig"><span class="nt-kicker">Einzigartige Fähigkeit</span><b>${d.signature!.name}</b>`); expect(/tv-sig">[\s\S]*?<\/div>/.exec(h)![0]).not.toMatch(/\d %/);
    }
    const m = tavernHtml(c, '', null, 'eisenbart', 'musterung'), li = [...m.matchAll(/<li class="(on|past)?"><b>[\s\S]*?<span class="sh-art[\s\S]*?<\/li>/g)];
    expect(li).toHaveLength(7); expect(li.findIndex((x) => x[1] === 'on')).toBe(2);
    li.forEach((x, i) => { expect(x[0]).toContain(`${SAILOR_SLOTS[i]} Matrosen`); expect(x[0]).toContain(`${OFFICER_POSTS[i]} ${OFFICER_POSTS[i] === 1 ? 'Offizier<' : 'Offiziere<'}`); });
  });
  it('Markt: jedes käufliche Rüstungsset nennt alle Bonusstufen, erreichte leuchten', () => {
    for (const set of SETS.filter((x) => !x.raid && !x.endgame && tierOfSet(x) <= 3)) {
      const st = setSteps(set), loot = Object.keys(set.pieces).slice(0, st[0].n).map((p) => `${set.id}_${p}`);
      const g = { playerGold: 1, saveData: { gear: { potions: 0, loot, heads: [], owned: [] }, player: { level: 60 } }, input: { keyLabel: (x: string) => x, getKeyBindings: () => ({}) }, gateText: () => '', priceAt: (x: number) => x, bagMax: () => 1 } as unknown as Game;
      const h = /<section class="v-setbonus">[\s\S]*?<\/section>/.exec(marketView(g, 'sets', set.id, ''))![0], li = [...h.matchAll(/<li class="(on)?">/g)];
      expect(li.map((x) => x[1] === 'on'), set.id).toEqual(st.map((s) => s.n <= loot.length));
      for (const s of st) for (const r of bonusRows(s.bonus)) expect(h, set.id).toContain(`<strong>${r.value}</strong> ${r.label}`);
    }
  });
  it('Übungspuppe: verschmolzene Teile, Standfläche am Boden, Geometrie wird geteilt', () => {
    const a = buildTrainingDummy(), b = buildTrainingDummy(), ms: Mesh[] = [], mb: Mesh[] = [];
    a.traverse((o) => { if ((o as Mesh).isMesh) ms.push(o as Mesh); }); b.traverse((o) => { if ((o as Mesh).isMesh) mb.push(o as Mesh); });
    expect(ms.length).toBeLessThanOrEqual(8); expect(ms.map((m) => m.geometry)).toEqual(mb.map((m) => m.geometry));
    let lo = 9, hi = -9, tris = 0;
    for (const m of ms) { m.geometry.computeBoundingBox(); lo = Math.min(lo, m.geometry.boundingBox!.min.y); hi = Math.max(hi, m.geometry.boundingBox!.max.y); tris += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; }
    expect(lo).toBeGreaterThan(-0.05); expect(lo).toBeLessThan(0.05); expect(hi).toBeLessThan(2.4); expect(tris).toBeLessThan(12000);
  });
});
