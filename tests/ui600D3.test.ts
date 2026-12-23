// Update 6.0 · Letzter Schliff der Oberfläche: Großbildnisse, Merkbild des Kapitäns, Reiterblende, Antwort auf Zeiger und Tasten, Beutebilder,
// deutsche Zahlen und die Waffenbilder je Güte.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fmtDec, fmtNum } from '../src/core/format';
import type { KeyValueStore } from '../src/core/storage';
import { emptyBoardReport, splitGoods } from '../src/crew/boardPrize';
import { GOODS } from '../src/data/economy';
import { FIGUREHEADS, SHIP_EFFECTS } from '../src/data/shipCosmetics';
import { HERO_WEAPON_IDS } from '../src/entities/character/heroWeapons';
import { FACE_MEMO, FACE_MEMO_KEY, FaceMemo, memoWho } from '../src/ui/faceMemo';
import { glyphSvg } from '../src/ui/itemArt';
import { GOODS_IDS, WARE_IDS, goodsArt } from '../src/ui/nautical/goods';
import { TALL_KEEP, developRows, lookFace, tallFace } from '../src/ui/portraitRenderer';
import { TAB_FADE_MS, fadeSwitched, tabsBefore } from '../src/ui/tabFade';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
const hash = (f: string) => createHash('md5').update(readFileSync(f)).digest('hex');
afterEach(() => { vi.unstubAllGlobals(); });

describe('6.0: Großbildnisse', () => {
  it('eigene Aufnahme mit eigenem Schlüssel, höchstens zwei bleiben im Vorrat', () => {
    const f = lookFace('kapitaen', null), t = tallFace(f);
    expect(TALL_KEEP).toBe(2); expect(t.tall).toBe(true); expect(t.key).not.toBe(f.key); expect(f.tall).toBeUndefined();
  });
  it('in Scheiben entwickelt ist das Bild Punkt für Punkt dasselbe wie am Stück', () => {
    const W = 16, H = 24, src = new Uint16Array(W * H * 4); for (let i = 0; i < src.length; i++) src[i] = (i * 7919) % 0x4400;
    const a = new Uint8ClampedArray(W * H), b = new Uint8ClampedArray(W * H);
    developRows(src, W, H, a, 0, H / 2); for (let y = 0; y < H / 2; y += 5) developRows(src, W, H, b, y, Math.min(H / 2, y + 5));
    expect(Buffer.from(b).equals(Buffer.from(a))).toBe(true); expect(Math.max(...a)).toBeGreaterThan(100);
  });
});

describe('6.0: Merkbild des Kapitäns', () => {
  const url = (n: number) => `data:image/webp;base64,${'A'.repeat(n)}`;
  const shelf = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as KeyValueStore & { m: Map<string, string> }; };
  it('drei Bilder, zusammen unter 50 KB, ein neuer Name auf demselben Platz erbt nichts', () => {
    const s = shelf(), f = new FaceMemo(() => s);
    for (let i = 0; i < 5; i++) expect(f.put(memoWho(i, 'Ada'), 'k', url(14_000))).toBe(true);
    expect(s.m.get(FACE_MEMO_KEY)!.length).toBeLessThan(50 * 1024); expect(FACE_MEMO.keep * FACE_MEMO.one).toBeLessThan(50 * 1024);
    const g = new FaceMemo(() => s); expect(g.get(memoWho(4, 'Ada'))).toBe(url(14_000)); expect(g.get(memoWho(0, 'Ada'))).toBe(''); expect(g.get(memoWho(4, 'Bo'))).toBe('');
  });
  it('voller, gesperrter, fehlender oder verdorbener Speicher bleibt folgenlos', () => {
    const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} } as unknown as KeyValueStore;
    const shut = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('SecurityError'); }, removeItem: () => {} } as unknown as KeyValueStore;
    for (const st of [full, shut, null]) { const f = new FaceMemo(() => st); expect(f.put('0|A', 'k', url(9))).toBe(false); expect(f.get('0|A')).toBe(''); }
    const bad = shelf(); bad.setItem(FACE_MEMO_KEY, JSON.stringify([{ who: '0|A', key: 'k', url: 'javascript:alert(1)' }, { who: '0|A', key: 'k', url: url(90_000) }, 7])); expect(new FaceMemo(() => bad).get('0|A')).toBe('');
    bad.setItem(FACE_MEMO_KEY, '{kaputt'); expect(new FaceMemo(() => bad).get('0|A')).toBe('');
  });
});

describe('6.0: Reiterwechsel', () => {
  // kleine Nachbildung: eine Leiste mit zwei Reitern und der Inhalt daneben
  const win = (on: string) => {
    const plays: { k: unknown; o: { duration: number } }[] = [], body = { matches: () => false, animate: (k: unknown, o: { duration: number }) => { plays.push({ k, o }); } }, bar: Record<string, unknown> = { className: 'nt-tabs' };
    bar.matches = (q: string) => q.includes('.nt-tabs'); bar.parentElement = { children: [bar, body] };
    const tabs = ['a', 'b'].map((id) => ({ parentElement: bar, getAttribute: (n: string) => (n === 'data-id' ? id : n === 'aria-selected' ? String(id === on) : null), classList: { contains: () => false } }));
    return { root: { querySelectorAll: () => tabs } as unknown as ParentNode, plays };
  };
  it('der neue Inhalt blendet nur in der Deckkraft ein, höchstens 0,12 s', () => {
    const w = win('b'); expect(fadeSwitched(w.root, tabsBefore(win('a').root)).length).toBe(1);
    expect(w.plays.length).toBe(1); expect(w.plays[0].o.duration).toBe(TAB_FADE_MS); expect(TAB_FADE_MS).toBeLessThanOrEqual(120); expect(w.plays[0].k).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });
  it('Kauf oder Auswahl im selben Reiter blendet nichts, ebenso wer weniger Bewegung wünscht', () => {
    const w = win('a'); expect(fadeSwitched(w.root, tabsBefore(win('a').root))).toEqual([]); expect(w.plays.length).toBe(0);
    vi.stubGlobal('matchMedia', () => ({ matches: true })); const v = win('b'); fadeSwitched(v.root, tabsBefore(win('a').root)); expect(v.plays.length).toBe(0);
  });
});

describe('6.0: Antwort auf Zeiger und Tasten', () => {
  it('Set-Zeilen, Raid-Arten und „Weiter“ antworten; die Datei lädt zuletzt', () => {
    const c = read('src/ui/css/respond.css'), m = [...read('src/main.ts').matchAll(/import '\.\/ui\/css\/(\w+)\.css'/g)].map((x) => x[1]);
    expect(m.at(-1)).toBe('respond');
    for (const q of ['.v-setrow.v-setrow:hover', '.rd-mode.rd-mode:not(.on):hover', 'button.nt-chip:hover', 'button.nt-chip:focus-visible', '.ttl-save:hover .ttl-face']) expect(c, q).toContain(q);
    for (const t of c.matchAll(/(?:transition|--t-med):([^;}]+)/g)) for (const s of t[1].matchAll(/([\d.]+)(m?)s\b/g)) expect(Number(s[1]) * (s[2] ? 1 : 1000), t[0]).toBeLessThanOrEqual(120);
  });
});

describe('6.0: Zeichen der Welt und Fenster', () => {
  it('Auftragszeichen stehen nie über Inventar und Editor und auf Touch-Geräten hinter den Knöpfen', () => {
    const c = read('src/ui/css/respond.css'), t = read('src/ui/css/tokens.css');
    expect(c).toMatch(/html\.in-studio :is\(\.npcm, \.pplates\) \{ visibility: hidden !important; \}/);
    expect(c).toContain('html.touch .npcm { z-index: calc(var(--z-hud) - 1); }');
    expect(read('src/core/game.ts')).toContain("classList.toggle('in-studio'");
    expect(Number(/--z-hud: (\d+)/.exec(t)![1])).toBeGreaterThan(Number(/--z-world: (\d+)/.exec(t)![1]));
  });
});

describe('6.0: Beute und Waren', () => {
  it('jede Ware und jedes Beutestück hat ein eigenes Bild', () => {
    const ids = [...GOODS_IDS, ...WARE_IDS]; expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) { expect(existsSync(`public/ui/goods/${id}.webp`), id).toBe(true); expect(goodsArt(id)).toContain(`${id}.webp`); }
    expect(new Set(ids.map((id) => hash(`public/ui/goods/${id}.webp`))).size).toBe(ids.length);
    for (const g of GOODS) expect(goodsArt(g.id), g.id).not.toBe('');
  });
  it('der Bericht der Prise behält die Kennung der Ware', () => {
    const r = splitGoods([{ good: 'gewuerze', name: 'Gewürze', units: 6 }, { good: 'tuch', name: 'Tuch', units: 3 }, { good: 'schiesspulver', name: 'Schießpulver', units: 4 }], emptyBoardReport());
    expect([...r.goods, ...r.ammo].map((g) => g.id)).toEqual(['gewuerze', 'tuch', 'schiesspulver']);
  });
  it('alle Gegenstandsbilder zusammen höchstens 4,1 MB (samt 36 Flaggen der Werft), je Waffe sechs verschiedene Stücke', () => {
    let n = 0; for (const d of ['public/ui/items/', 'public/ui/goods/']) for (const f of readdirSync(d)) n += statSync(d + f).size;
    expect(n).toBeLessThanOrEqual(4_100_000);
    for (const w of HERO_WEAPON_IDS) expect(new Set([0, 1, 2, 3, 4, 5].map((t) => hash(`public/ui/items/${w}_${t}.webp`))).size, w).toBe(6);
  });
});

describe('6.0: Vektorzeichen', () => {
  it('jedes Zeichen hat eigene Verlaufs-Kennungen und verweist nur auf sich selbst (gleiche Kennungen in einem ausgeblendeten Fenster ließen Flächen leer)', () => {
    const ids = (h: string, re: RegExp) => [...h.matchAll(re)].map((m) => m[1]);
    const A = glyphSvg('amulet', '#8899aa'), B = glyphSvg('amulet', '#8899aa'), G = glyphSvg('flask', '#d7ae52');
    const da = ids(A, /id="([^"]+)"/g), db = ids(B, /id="([^"]+)"/g), dg = ids(G, /id="([^"]+)"/g);
    expect(new Set([...da, ...db, ...dg]).size).toBe(da.length + db.length + dg.length); expect(da.length).toBe(2); expect(dg.length).toBe(1);
    for (const [h, d] of [[A, da], [B, db], [G, dg]] as const) for (const r of ids(h, /url\(#([^)]+)\)/g)) expect(d).toContain(r);
  });
});

describe('6.0: Texte', () => {
  it('Zahlen stehen in deutscher Schreibweise', () => { expect(fmtDec(4.6)).toBe('4,6'); expect(fmtDec(21)).toBe('21'); expect(fmtNum(1.25, 2)).toBe('1,25'); expect(read('src/ui/views/yardView.ts')).toContain('<b>${fmtDec(v)}</b>'); });
  it('Sperrtexte der Zier sind ganze Sätze', () => { for (const d of [...Object.values(FIGUREHEADS), ...Object.values(SHIP_EFFECTS)]) expect(d.source, d.name).toMatch(/^Beute (vo[nm]|aus) \S/); });
});

describe('6.0: Anzeige am Handy', () => {
  it('schaltet die Bedienart um, setzt sich der Chat sofort neu; Meldungen prüfen beim Öffnen eines Fensters ihren Platz', () => {
    expect(read('src/core/game.ts')).toMatch(/if \(was !== show && this\.mmo\) this\.dockSocial\(/);
    expect(read('src/ui/menus.ts')).toContain('recheck'); expect(read('src/ui/hud.ts')).toMatch(/recheck\(/);
  });
});
