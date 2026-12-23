import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalog } from '../src/data/catalog';
import { ROUTES } from '../src/fleet/fleetData';
import { FIGUREHEAD_IDS, SHIP_EFFECT_IDS } from '../src/data/shipCosmetics';
import { WEAPONS } from '../src/data/items';
import { FLAGS, type FlagId } from '../src/data/ships';
import { HERO_WEAPON_IDS } from '../src/entities/character/heroWeapons';
import { GOODS_IDS } from '../src/ui/nautical/goods';
import { FLAG_CLOTHS, flagPic, itemPic, picFile, setOwnWeapon } from '../src/ui/nautical/itemPics';
import { longWord } from '../src/ui/nautical/parts';
import { soft } from '../src/ui/nautical/signs';

// Update 6.0 · Gegenstandsbilder (public/ui/items): jedes Kompendium-Stück, jede Zier und jedes Siegel hat sein eigenes Bild
const DIR = 'public/ui/items/', has = (f: string) => existsSync(`${DIR}${f}.webp`);
describe('Gegenstandsbilder', () => {
  it('jeder Eintrag des Kompendiums hat ein Bild', () => {
    // Schiffe und Fraktions-Segel zeichnet das Spiel selbst (Riss und Flagge)
    const miss = catalog().filter((e) => !/^(ship|sail):/.test(e.id)).filter((e) => (e.id.startsWith('item:') ? !(GOODS_IDS as readonly string[]).includes(e.id.slice(5)) : !has(picFile(e.id)))).map((e) => e.id);
    expect(miss).toEqual([]);
  });
  it('sieben Galionsfiguren (geschnitzt und in Gold) und fünf Effekte samt „Keine“ und „Aus“ haben je ein eigenes Bild', () => {
    const files = ['fig_keine', 'fx_aus', ...FIGUREHEAD_IDS.flatMap((id) => [`fig_${id}`, `fig_${id}_gold`]), ...SHIP_EFFECT_IDS.map((id) => `fx_${id}`)];
    expect(files.filter((f) => !has(f))).toEqual([]);
    // Inhalt vergleichen, nicht die Dateigröße: zwei verschiedene Bilder dürfen zufällig gleich viele Bytes haben
    expect(new Set(files.map((f) => createHash('sha1').update(readFileSync(`${DIR}${f}.webp`)).digest('hex'))).size).toBe(files.length);
  });
  it('jede Route hat ihr Wachssiegel, jede Klassenwaffe sechs Güten', () => {
    expect(ROUTES.filter((r) => !has(`siegel_${r.id}`))).toEqual([]);
    expect(HERO_WEAPON_IDS.flatMap((w) => WEAPONS.map((_, i) => `${w}_${i}`)).filter((f) => !has(f))).toEqual([]);
  });
  it('jede Flagge hat auf jeder Tuchfarbe der Werft ihr eigenes Bild', () => {
    const src = (id: FlagId, c: string) => /items\/(\w+)\.webp/.exec(flagPic(id, c))![1], all = (Object.keys(FLAGS) as FlagId[]).flatMap((id) => FLAG_CLOTHS.map((c) => src(id, c)));
    expect(all.filter((x) => !has(x))).toEqual([]); expect(new Set(all).size).toBe(36);
    expect(src('krone', '#a8322a')).toBe('flagtuch_krone_1'); expect(src('stern', '#123456')).toBe('flagtuch_stern_0');
  });
  it('die Schmiede zeigt die Waffe der eigenen Klasse', () => {
    setOwnWeapon('zweihaender', 'zweihaender'); expect(picFile('weapon:schwert:3')).toBe('w_grossschwert_3'); expect(picFile('weapon:faust:1')).toBe('w_schlagring_1');
    setOwnWeapon('mond', 'effekt'); expect(picFile('weapon:effekt:5')).toBe('w_mond_5');
    setOwnWeapon('saebel', 'saebel'); expect(picFile('weapon:schwert:0')).toBe('w_saebel_0'); expect(picFile('set:ritter_head')).toBe('set_ritter_head');
    expect(itemPic('fx_aus')).toContain('loading="lazy"');
  });
  it('die Bilder bleiben leicht', () => {
    const sizes = readdirSync(DIR).map((f) => statSync(DIR + f).size); expect(Math.max(...sizes)).toBeLessThan(30_000); expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(4.5e6);
  });
  it('lange Namen verkleinern ihre Schrift statt mitten im Wort zu brechen', () => { expect(longWord('Himmelsschneide')).toBe(15); expect(longWord('Der Rum')).toBe(6); });
});

describe('6.0: Eigennamen stehen ganz da', () => {
  const css = (f: string) => readFileSync(join(__dirname, '..', 'src/ui/css', f), 'utf8');
  it('der längste Wortteil bestimmt die Schrift, weiche Trennstellen zählen mit', () => {
    expect(longWord('Eisenbart der Aschebringer')).toBe('Aschebringer'.length);
    for (const n of ['Admiralsepauletten', 'Steinschlosspistole', 'Arbeitshandschuhe']) {
      expect(soft(n).includes('\u00AD') || soft(n).includes('&shy;'), n).toBe(true);
      expect(longWord(n), n).toBeLessThan(n.length);
    }
  });
  it('Namen werden umbrochen statt mit Auslassungspunkten gekürzt', () => {
    const NAMES = /\.(lr-name|iv-tx b|q-title|q-step|cap-name|st-cap b|ex-ship b|fm-ship b|v-item h4|cx-name|nt-poster figcaption|tv-guests figcaption|hb-deed)\b/;
    for (const f of ['social.css', 'inventory.css', 'hud.css', 'crew.css', 'views.css', 'codex.css', 'logbook.css']) {
      for (const m of css(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (NAMES.test(m[1])) expect(/text-overflow:\s*ellipsis/.test(m[2]), `${f}: ${m[1].trim()}`).toBe(false);
    }
  });
});
