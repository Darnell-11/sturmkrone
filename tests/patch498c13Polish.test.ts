// 4.9.8c-13 „allerletzter Schiffs-Perfektions-Patch“: Deck-Säuberung aller 7 Klassen, Meshy-Achterdeck-Bausteine, Alt-Schiffe aus der
// Laufzeit, veredelte Effekte (seidige Schleier, schlanke Mündungszungen, Rumpf-Akzente) – Audits ohne WebGL (Quelltext, Daten, Dateien).
import { readFileSync, existsSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHIP_MODULES } from '../src/entities/ship/shipModules';
import { AAA_FX, AAA_LOOK, FLIP_FX, SHIP_FX, jetLen } from '../src/entities/ship/shipEffects';
import { SHIP_EFFECT_IDS } from '../src/data/shipCosmetics';
import { SHIP_CLASSES, TITLE_SHIP } from '../src/data/ships';
import { hasGoldMaster } from '../src/data/shipGoldMaster';

const src = (p: string) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
/** Quelltext ohne Kommentare (damit Erklärungen wie „keine Tori mehr“ nicht mitzählen) */
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/** Ausschnitt eines Quelltexts zwischen zwei Markierungen */
function slice(text: string, from: string, to: string): string {
  const a = text.indexOf(from);
  expect(a, `Markierung fehlt: ${from}`).toBeGreaterThanOrEqual(0);
  const b = text.indexOf(to, a + from.length);
  expect(b, `Ende fehlt: ${to}`).toBeGreaterThan(a);
  return text.slice(a, b);
}

/** Bildmaße einer WebP-Datei (VP8, VP8L, VP8X) */
function webpSize(b: Buffer): [number, number] {
  const fmt = b.toString('ascii', 12, 16);
  if (fmt === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  if (fmt === 'VP8L') { const v = b.readUInt32LE(21); return [1 + (v & 0x3fff), 1 + ((v >> 14) & 0x3fff)]; }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}

/** Texturen einer GLB-Datei: Maße aller eingebetteten Bilder */
function glbImages(path: string): [number, number][] {
  const buf = readFileSync(path);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as { images?: { bufferView: number; mimeType: string }[]; bufferViews: { byteOffset?: number; byteLength: number }[] };
  const binStart = 20 + jsonLen + 8;
  return (json.images ?? []).map((im) => {
    expect(im.mimeType).toBe('image/webp');
    const bv = json.bufferViews[im.bufferView];
    return webpSize(buf.subarray(binStart + (bv.byteOffset ?? 0), binStart + (bv.byteOffset ?? 0) + bv.byteLength));
  });
}

describe('4.9.8c-13 – Deck-Säuberung (alle 7 Klassen)', () => {
  const sb = code('src/entities/ship/shipBuilder.ts');

  it('keine Torus-Donuts mehr in der Gold-Master-Ausstattung; Taurollen kommen als Meshy-Baustein', () => {
    expect(code('src/entities/ship/gmFitout.ts')).not.toMatch(/TorusGeometry/);
    // Taurolle: mit Gold-Master (`GL`) der Baustein `coil`, die Tori nur im Zweig ohne GL
    const coil = slice(sb, 'const coil = ', '\n    };');
    expect(coil).toMatch(/if \(GL\)[\s\S]*deckMod\('coil'/);
    // Flaggenstock-Bänder und Kompassrose ohne Torus
    expect(sb).toMatch(/RingGeometry/);
  });

  it('Oberlicht, Fernrohr und Fracht als Meshy-Bausteine statt Pyramide, Stäbchen-Fernrohr, Zylinder-Fässern und Klotz-Truhe', () => {
    for (const k of ['skylight', 'spyglass', 'cargo']) expect(sb, k).toMatch(new RegExp(`deckMod\\('${k}'`));
    expect(SHIP_MODULES.skylight).toBe('kit_skylight_ornate');
    expect(SHIP_MODULES.spyglass).toBe('kit_spyglass_pedestal');
    expect(SHIP_MODULES.cargo).toBe('kit_cargo_barrels_chest');
    // die Bausteine landen als Instanz-Netze am Achterdeck (gleiches Material wie die Hafen-Modelle: +0 Programme)
    expect(sb).toMatch(/placeModules\(topGroup, gmAsset\.modules, deckMods, evo\.hullTier\)/);
  });

  it('kein Kartentisch, keine Achterdeck-Karronaden und keine Primitiv-Tonnen auf Gold-Master-Großschiffen', () => {
    const big = slice(sb, 'if (c.L >= 46 && GL)', '} else');
    expect(big).not.toMatch(/carronade|karronade|Karronade/i);
    expect(big).not.toMatch(/CylinderGeometry|cyl\(/);
    expect(big).not.toMatch(/table|Tisch/i);
    expect(big).toMatch(/coil\(/);
  });

  it('gedrechselte Balustrade am Achterdeck-Treppenabgang (Vasen-Docke statt Holzstab)', () => {
    const py = src('tools/blender/gmship_decks.py');
    const rail = slice(py, 'def stair_rail', '\ndef ');
    expect(rail).toMatch(/lathe\(mb, \[\(0\.03, 0\.0\), \(0\.046, hb \* 0\.34\), \(0\.019, hb \* 0\.74\), \(0\.032, hb\)\], 6/);
    expect(rail).toMatch(/Z_VARNISH/);
  });

  it('Meshy-Bausteine: kompakte 512-px-WebP (zusammen ≤ 6 MB VRAM), beide Stufen vorhanden', () => {
    let vram = 0;
    for (const id of ['kit_skylight_ornate', 'kit_spyglass_pedestal', 'kit_cargo_barrels_chest']) {
      for (const tier of ['high', 'ultra']) {
        const p = `public/assets/ships/props/${id}_${tier}.glb`;
        expect(existsSync(p), p).toBe(true);
        expect(statSync(p).size, p).toBeLessThan(200 * 1024);
        const imgs = glbImages(p);
        expect(imgs.length, p).toBeGreaterThanOrEqual(2);
        for (const [w, h] of imgs) { expect(w, p).toBeLessThanOrEqual(512); expect(h, p).toBeLessThanOrEqual(512); }
        if (tier === 'ultra') for (const [w, h] of imgs) vram += w * h * 4 * 1.34;
      }
    }
    expect(vram / 1048576).toBeLessThanOrEqual(6);
  });

  it('Meshy-Buchung ≤ 75 Credits, nur Monats-Credits (dauerhafte 775 unberührt)', () => {
    const md = src('tools/ships/credits_498c13.md');
    const rows = md.split('\n').filter((l) => /^\| \d+ \|/.test(l));
    const sum = rows.reduce((s, l) => s + Number(l.split('|')[6].trim()), 0);
    expect(rows.length).toBe(6);
    expect(sum).toBe(54);
    expect(sum).toBeLessThanOrEqual(75);
    expect(md).toMatch(/dauerhaft 775/);
  });
});

describe('4.9.8c-13 – Alt-Schiffsmodelle aus der Laufzeit', () => {
  it('alle sieben Klassen sind Gold-Master; das Titelschiff ist die Galeone', () => {
    for (const c of SHIP_CLASSES) expect(hasGoldMaster(c.id), c.id).toBe(true);
    expect(SHIP_CLASSES[TITLE_SHIP.tier].id).toBe('galeone');
  });

  it('kein Vorab-Laden alter Schiffsmodelle (Steuerräder, Drachen-Galion, alte Galionsfiguren); Titel-Galeone vor dem Spiel', () => {
    const m = code('src/main.ts');
    expect(m).not.toMatch(/loadFigureheads/);
    expect(m).toMatch(/loadWorldProps\(\[\.\.\.WORLD_PROPS\]\)/);
    expect(m).toMatch(/preloadGoldMaster\(SHIP_CLASSES\[TITLE_SHIP\.tier\]\.id\)/);
  });

  it('das erste Schiff der Seewelt ist das Titelschiff (kein prozeduraler Platzhalter der Klasse 0)', () => {
    const sw = code('src/world/seaWorld.ts');
    expect(sw).toMatch(/this\.ship = new Ship\(this\.scene, TITLE_SHIP\.tier, TITLE_SHIP\.look/);
    expect(sw).not.toMatch(/this\.ship = new Ship\(this\.scene, 0,/);
  });

  it('Spawns warten auf das Gold-Master-Modell: Bau in Teilschritten, KI-Spawns, Werft-Vorschau, Kaiser-Flotte, Spielstart', () => {
    expect(code('src/entities/ship/ship.ts')).toMatch(/while \(Ship\.syncSpawn === 0 && !Ship\.spawnReady\(tier, evo, own\)/);
    const nav = code('src/naval/naval.ts');
    expect((nav.match(/Ship\.spawnReady\(/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(nav).toMatch(/private gmTier\(/);
    const sw = code('src/world/seaWorld.ts');
    expect(sw).toMatch(/if \(!Ship\.spawnReady\(tier, evo, true\)\) \{ this\.yardWant/);
    expect(sw).toMatch(/async readyOwnShip\(/);
    expect(code('src/world/kaiserLive.ts')).toMatch(/KAISER_GUARD_TIERS\.every\(\(t\) => Ship\.spawnReady\(t\)\)/);
    const g = code('src/core/game.ts');
    expect((g.match(/await this\.world\.readyOwnShip\(/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('Vorwärmen nur mit geladenen Gold-Master-Schiffen; Sicherheitsnetz verbirgt jedes Alt-Modell', () => {
    expect(code('src/core/warmup.ts')).toMatch(/if \(!gmWarm\(cls\)\) continue;/);
    const ship = code('src/entities/ship/ship.ts');
    expect(ship).toMatch(/private guardLegacy\(\)/);
    expect(ship).toMatch(/static readonly legacy = \{ spawns: 0, hidden: 0, last: '' \}/);
  });
});

describe('4.9.8c-13 – Effekte: dezent und edel', () => {
  it('Segel-Teilchen um 25 – 35 % gesenkt (gegenüber 4.9.8c-12)', () => {
    const was = { clew: 10, hem: 16, smoke: 1.6, tail: 7, emberRate: 30, mistRate: 3.4, smokeRate: 1.8, curtainAsh: 110, goldRain: 30, ghostMist: 2.6 };
    const now = { clew: FLIP_FX.clew, hem: FLIP_FX.hem, smoke: FLIP_FX.smoke, tail: FLIP_FX.tail, emberRate: SHIP_FX.emberRate, mistRate: SHIP_FX.mistRate,
      smokeRate: SHIP_FX.smokeRate, curtainAsh: SHIP_FX.curtainAsh, goldRain: SHIP_FX.goldRain, ghostMist: SHIP_FX.ghostMist };
    for (const k of Object.keys(was) as (keyof typeof was)[]) {
      const cut = 1 - now[k] / was[k];
      expect(cut, k).toBeGreaterThanOrEqual(0.25);
      expect(cut, k).toBeLessThanOrEqual(0.35);
    }
  });

  it('keine großen runden Scheiben: schmale, gestreckte Zungen; Rauch und Nebel 0,18 – 0,35 Deckkraft', () => {
    expect(FLIP_FX.clewMax).toBeLessThanOrEqual(1.6);
    expect(FLIP_FX.hemMax).toBeLessThanOrEqual(1.2);
    expect(FLIP_FX.stretch).toBeGreaterThanOrEqual(1.2);
    expect(FLIP_FX.smokeAlpha[0]).toBeCloseTo(0.18, 6);
    expect(FLIP_FX.smokeAlpha[1]).toBeCloseTo(0.35, 6);
    expect(FLIP_FX.threads).toBeGreaterThan(0);
    expect(FLIP_FX.tailMax).toBeLessThanOrEqual(1.2);
    expect(FLIP_FX.tailStretch).toBeGreaterThanOrEqual(2.5);
    // Schweife nur an den unteren Ecken (Schothörner), nicht an allen vier Segelecken
    expect(code('src/entities/ship/shipEffects.ts')).not.toMatch(/c = \(this\.r01\(\) \* 4\) \| 0/);
    // die Vorhänge sind Schleier (1,1 – 2,4 m) statt Tücher über die ganze Segelbreite
    expect(AAA_FX.curtainH[1]).toBeLessThanOrEqual(2.4);
    const fx = code('src/entities/ship/shipEffects.ts');
    expect(fx).not.toMatch(/fl \* 1\.04, fl \* 0\.9/);
  });

  it('Kanonen: schlanke Zungen 1,5 – 2,2 m nach achtern mit weiß-heißem Kern und Rauch-/Funkenlinien, bei allen 5 Effekten', () => {
    expect(jetLen(0)).toBeCloseTo(1.5, 6);
    expect(jetLen(1)).toBeCloseTo(2.2, 6);
    expect(AAA_FX.jetW[0]).toBeLessThanOrEqual(0.3);
    expect(AAA_FX.coreK).toBeGreaterThan(1.5);
    expect(AAA_FX.muzzleSparks).toBeGreaterThan(0);
    for (const id of SHIP_EFFECT_IDS) expect(AAA_LOOK[id].jet, id).toBeGreaterThan(0.8);
  });

  it('Rumpf-Akzente: Glut-Adern (Höllenfeuer, Königsglut, Blutmond), tiefer Nebel (Geisterfeuer), Blitz-Fäden (Sturmkrone)', () => {
    const fx = code('src/entities/ship/shipEffects.ts');
    const hull = slice(fx, 'private hullTick(', '\n  }\n');
    expect(hull).toMatch(/this\.def\.mist/);
    expect(hull).toMatch(/puff\('mist'/);
    expect(hull).toMatch(/kind === 'arc'/);
    expect(hull).toMatch(/kind !== 'flame' && kind !== 'embers'/);
    expect(hull).toMatch(/bolts\.bolt\(/);
    // Anker: Bug-Übergang und Heck-Seitenkanten
    expect(code('src/entities/ship/shipBuilder.ts')).toMatch(/fx_accent/);
    expect(AAA_FX.veinGap[0]).toBeGreaterThanOrEqual(0.2);
  });

  it('die drei Effekt-Shader nutzen keine reservierten GLSL-Wörter (sonst übersetzt das Programm nicht und die Schleier fehlen)', async () => {
    const S = await import('../src/vfx/aaaVfxShaders');
    const RESERVED = ['half', 'fixed', 'input', 'output', 'filter', 'sample', 'common', 'partition', 'active', 'superp', 'namespace', 'using', 'cast', 'union', 'enum', 'typedef', 'template', 'this', 'packed', 'goto', 'inline', 'noinline', 'volatile', 'public', 'static', 'extern', 'external', 'interface', 'long', 'short', 'double', 'unsigned', 'hvec2', 'hvec3', 'hvec4', 'dvec2', 'dvec3', 'dvec4', 'fvec2', 'fvec3', 'fvec4', 'sizeof', 'class', 'asm'];
    for (const k of ['RIBBON_FRAG', 'RIBBON_VERT', 'FLIPBOOK_FRAG', 'FLIPBOOK_VERT', 'LIGHTNING_FRAG', 'LIGHTNING_VERT'] as const) {
      const glsl = String((S as Record<string, unknown>)[k] ?? '').replace(/\/\/.*$/gm, '');
      for (const w of RESERVED) expect(new RegExp(`\\b${w}\\b`).test(glsl), `${k}: ${w}`).toBe(false);
    }
  });

  it('+0 Shader-Programme: weiter genau drei AAA-Effekt-Shader', () => {
    const sh = code('src/vfx/aaaVfxShaders.ts');
    expect((sh.match(/= base\('/g) ?? []).length).toBe(3);
  });
});
