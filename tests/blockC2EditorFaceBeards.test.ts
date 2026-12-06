// Block C2 (Abschluss): zwölf Gesichts-Vorlagen, Wiederverwendung der Gesichts-Leinwand (kein Leck), alte Spielstände, Mehrspieler-Abgleich,
// Leinwand-Bärte (Schnurrbart, Kinnbart) ohne 3D-Datei, unveränderte Topologie beider Grundfiguren und das Nachladen des Editors.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Color } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { defaultLook, sanitizeLook, type CharacterLook } from '../src/data/characterParts';
import {
  FACE_PRESETS, PAINT_FIELDS, PAINT_LEGACY_FIELDS, STUBBLE_STYLES, applyFacePreset, decodePaint, defaultPaint, encodePaint, fullPaint, hasFaceCanvas,
} from '../src/data/heroFaceData';
import { CANVAS_BEARDS, HERO_SLIDERS, heroOutfit, outfitFiles } from '../src/data/heroWear';
import { drawFaceCanvas, setFaceCanvasFactory, type FaceCanvasSpec, type FaceSurface } from '../src/entities/character/faceCanvas';
import { FACE_REDRAW_GAP_MS, HeroFace, faceCanvasStats, setFaceClock } from '../src/entities/character/heroFace';
import { APP_ENUM_KEYS, cleanAppearance } from '../src/net/mmoProtocol';
import { migrateSave } from '../src/core/save/migrations';
import { createSave } from '../src/core/save/types';
import { EDITOR_FRAME, editorStageShift, heroFixedLook, styleIdOf, underwearLook } from '../src/ui/editorLooks';

/** Zeichenfläche als Attrappe: schreibt jeden Befehl und jede gesetzte Eigenschaft mit (Zahlen gerundet, damit Kennungen stabil sind) */
function recorder() {
  const log: string[] = [];
  const fmt = (v: unknown) => (typeof v === 'number' ? (Math.round(v * 1e4) / 1e4).toString() : typeof v === 'string' ? v : typeof v);
  const grad = { addColorStop: (o: number, c: string) => log.push(`stop ${fmt(o)} ${c}`) };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'createRadialGradient' || k === 'createLinearGradient') return (...a: unknown[]) => { log.push(`${k} ${a.map(fmt).join(' ')}`); return grad; };
      return (...a: unknown[]) => { log.push(`${k} ${a.map(fmt).join(' ')}`); };
    },
    set(t, k: string, v) { t[k] = v; log.push(`${k}=${fmt(v)}`); return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

function spec(over: Omit<Partial<FaceCanvasSpec>, 'paint'> & { paint?: Partial<FaceCanvasSpec['paint']> } = {}): FaceCanvasSpec {
  const sex = over.sex ?? 'male';
  return { sex, skin: '#d8a585', brow: [0.1, 0.07, 0.05], expr: 0, beard: '', ...over, paint: { ...defaultPaint(sex), ...(over.paint ?? {}) } };
}

const canvasLook = (beard: string, extra: Partial<CharacterLook> = {}): CharacterLook =>
  ({ ...defaultLook('pirat'), gender: 'male', beard: beard as CharacterLook['beard'], facePaint: encodePaint(defaultPaint('male'), 'male'), ...extra });

describe('Block C2: zwölf Gesichts-Vorlagen', () => {
  const faceSliders = new Set(HERO_SLIDERS.filter((s) => s.group === 'gesicht').map((s) => s.id));
  for (const g of ['male', 'female'] as const) {
    it(`${g}: sechs eindeutige, gültige und sichtbar verschiedene Vorlagen`, () => {
      const list = FACE_PRESETS[g];
      expect(list.length).toBe(6);
      expect(new Set(list.map((p) => p.id)).size).toBe(6);
      expect(new Set(list.map((p) => p.label)).size).toBe(6);
      const looks = list.map((p) => {
        for (const [k, v] of Object.entries(p.shape)) { expect(faceSliders.has(k), `${p.id}: Regler ${k}`).toBe(true); expect(Math.abs(v)).toBeLessThanOrEqual(1); }
        expect(p.eye).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(p.skin).toMatch(/^#[0-9A-Fa-f]{6}$/);
        const l = { ...defaultLook('pirat'), gender: g } as CharacterLook;
        applyFacePreset(l, p);
        expect(hasFaceCanvas(l), p.id).toBe(true);
        expect(l.facePaint!.length).toBe(PAINT_FIELDS.length);
        // Hin und zurück: die Bemalung der Vorlage überlebt die Kodierung
        const back = decodePaint(l.facePaint, g);
        for (const [k, v] of Object.entries(p.paint)) expect(back[k as keyof typeof back], `${p.id}.${k}`).toBeCloseTo(v as number, 1);
        // Frauen tragen nie Stoppeln
        if (g === 'female') expect(back.stubble).toBe(0);
        return `${l.shape}|${l.facePaint}|${l.skin}|${l.eyeColor}`;
      });
      expect(new Set(looks).size).toBe(6);
    });
  }
});

describe('Block C2: Gesichts-Leinwand wird wiederverwendet (kein Leck)', () => {
  let now = 0;
  afterEach(() => { setFaceCanvasFactory(null); setFaceClock(null); });

  it('eine Fläche je Figur, gedrosseltes Neuzeichnen, Abbau gibt alles frei', () => {
    let made = 0;
    setFaceCanvasFactory((size) => { made++; const r = recorder(); return { canvas: { width: size, height: size } as unknown as OffscreenCanvas, ctx: r.ctx } as FaceSurface; });
    setFaceClock(() => now);
    const live0 = faceCanvasStats.live, created0 = faceCanvasStats.created, draws0 = faceCanvasStats.draws;
    const f = new HeroFace(3);
    const hair = new Color(0.2, 0.12, 0.08);
    const extra = { canvas: true, skin: '#d8a585', beard: '', beardCol: null, bald: false };
    // 120 Änderungen wie beim Ziehen eines Reglers (alle 16 ms): eine Fläche, höchstens ~1 Zug je 90 ms
    for (let i = 0; i < 120; i++) {
      now = i * 16;
      f.set('male', '#7a5a2e', hair, { ...defaultPaint('male'), weather: (i % 35) / 34, stubble: i % 4 }, 0, extra);
      f.update(1 / 60, 0);
    }
    expect(made).toBe(1);
    expect(faceCanvasStats.created - created0).toBe(1);
    expect(faceCanvasStats.live - live0).toBe(1);
    const draws = faceCanvasStats.draws - draws0;
    expect(draws).toBeGreaterThan(5);
    expect(draws).toBeLessThanOrEqual(Math.ceil((120 * 16) / FACE_REDRAW_GAP_MS) + 1);
    // der letzte Stand kommt nach der Ruhezeit an
    now += FACE_REDRAW_GAP_MS + 1;
    f.update(1 / 60, 0);
    expect(f.hasCanvas).toBe(true);
    // Aussehen ohne Leinwand (altes Gesicht) gibt die Fläche frei, Abbau ebenso; wiederholtes Abbauen zählt nicht doppelt
    f.set('male', '#7a5a2e', hair, defaultPaint('male'), 0);
    expect(f.hasCanvas).toBe(false);
    expect(faceCanvasStats.live).toBe(live0);
    f.set('male', '#7a5a2e', hair, defaultPaint('male'), 0, extra);
    expect(faceCanvasStats.live).toBe(live0 + 1);
    f.dispose(); f.dispose();
    expect(faceCanvasStats.live).toBe(live0);
  });

  it('100 Figuren auf- und abgebaut: keine Fläche bleibt übrig', () => {
    setFaceCanvasFactory((size) => ({ canvas: { width: size, height: size } as unknown as OffscreenCanvas, ctx: recorder().ctx } as FaceSurface));
    setFaceClock(() => now);
    const live0 = faceCanvasStats.live;
    for (let i = 0; i < 100; i++) {
      const f = new HeroFace(i);
      f.set(i % 2 ? 'female' : 'male', '#4a6e96', new Color(0.3, 0.2, 0.1), defaultPaint(i % 2 ? 'female' : 'male'), 0, { canvas: true, skin: '#f0c8a8', beard: '', beardCol: null, bald: false });
      f.dispose();
    }
    expect(faceCanvasStats.live).toBe(live0);
  });
});

describe('Block C2: alte Spielstände und Mehrspieler', () => {
  it('alte 12-stellige Bemalung bleibt ohne Leinwand und ohne Änderung', () => {
    const old = encodePaint(defaultPaint('male'), 'male').slice(0, PAINT_LEGACY_FIELDS);
    const l = { ...defaultLook('pirat'), facePaint: old } as CharacterLook;
    expect(hasFaceCanvas(l)).toBe(false);
    // der Editor ergänzt die neuen Felder mit Grundwerten (nichts gezeichnet)
    const full = fullPaint(l);
    expect(full.length).toBe(PAINT_FIELDS.length);
    expect(full.startsWith(old)).toBe(true);
    const p = decodePaint(full, 'male');
    expect([p.stubble, p.scar, p.warpaint, p.tattoo, p.weather, p.blind, p.browCut, p.beardCol]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    // ein alter Stand mit Vollbart und ohne Leinwand trägt weiter den 3D-Bart
    expect(outfitFiles(heroOutfit({ ...l, beard: 'schnurrbart' })).some((f) => f.slot === 'beard')).toBe(true);
    // fehlende Bemalung = Grundwerte
    expect(decodePaint(undefined, 'female')).toEqual(defaultPaint('female'));
  });

  it('Spielstand mit Block-C2-Aussehen übersteht das Laden unverändert', () => {
    const s = createSave('Rauk', 'pirat', '4.9.5');
    const look = canvasLook('kinnbart', { shape: 'qwfnofrvdsereuhhhsh' });
    look.facePaint = encodePaint({ ...defaultPaint('male'), stubble: 2, scar: 3, tattoo: 1, weather: 0.6, beardCol: 4 }, 'male');
    s.player.look = look;
    const r = migrateSave(JSON.parse(JSON.stringify(s)), '4.9.5');
    expect(r.ok).toBe(true);
    const back = r.ok ? r.data.player.look : null;
    expect(back?.facePaint).toBe(look.facePaint);
    expect(back?.beard).toBe('kinnbart');
    expect(back?.shape).toBe(look.shape);
    // ältere Figuren ohne `top` bekommen ihre feste Kleidung, das Gesicht bleibt
    const fixed = heroFixedLook({ ...look, top: undefined });
    expect(fixed.facePaint).toBe(look.facePaint);
    expect(underwearLook(look).facePaint).toBe(look.facePaint);
  });

  it('Mehrspieler: Bemalung, Form und Leinwand-Bart kommen beim Mitspieler an', () => {
    expect(APP_ENUM_KEYS).toContain('facePaint');
    expect(APP_ENUM_KEYS).toContain('shape');
    expect(APP_ENUM_KEYS).toContain('beard');
    const look = canvasLook('schnurrbart', { shape: 'qwfnofrvdsereuhhhsh' });
    look.facePaint = encodePaint({ ...defaultPaint('male'), stubble: 3, beardCol: 7, blind: 2 }, 'male');
    const net = cleanAppearance(JSON.parse(JSON.stringify({ look, extra: [], dye: [] })));
    expect(net).not.toBeNull();
    const seen = sanitizeLook(net!.look, 'pirat');
    expect(seen.facePaint).toBe(look.facePaint);
    expect(seen.shape).toBe(look.shape);
    expect(seen.beard).toBe('schnurrbart');
    // gleiche Wahl beim Mitspieler: Leinwand-Bart ohne 3D-Datei
    expect(heroOutfit(seen).beardFlat).toBe(true);
    // Unsinn von außen wird verworfen
    const bad = sanitizeLook(cleanAppearance({ look: { ...look, facePaint: '<script>' } })!.look, 'pirat');
    expect(bad.facePaint === undefined || /^[0-9a-y]{1,24}$/.test(bad.facePaint)).toBe(true);
  });
});

describe('Block C2: Bärte', () => {
  it('Schnurrbart und Kinnbart kommen mit Leinwand von der Gesichts-Leinwand (keine 3D-Datei), der Vollbart bleibt 3D', () => {
    expect([...CANVAS_BEARDS].sort()).toEqual(['kinnbart', 'schnurrbart']);
    for (const b of CANVAS_BEARDS) {
      const o = heroOutfit(canvasLook(b));
      expect(o.beard).toBe(b);
      expect(o.beardFlat).toBe(true);
      expect(outfitFiles(o).some((f) => f.slot === 'beard'), b).toBe(false);
    }
    const v = heroOutfit(canvasLook('vollbart'));
    expect(v.beardFlat).toBe(false);
    expect(outfitFiles(v).find((f) => f.slot === 'beard')?.file).toBe('beard_vollbart');
    // Frauen tragen keinen Bart
    expect(heroOutfit({ ...canvasLook('kinnbart'), gender: 'female' }).beard).toBeNull();
  });

  it('die Leinwand-Regel des Outfits ist dieselbe wie die der Gesichts-Leinwand', () => {
    for (const fp of [undefined, '', 'abc', 'x'.repeat(PAINT_LEGACY_FIELDS), 'x'.repeat(PAINT_LEGACY_FIELDS + 1), encodePaint(defaultPaint('male'), 'male')]) {
      const l = { ...canvasLook('kinnbart'), facePaint: fp };
      expect(heroOutfit(l).beardFlat, String(fp)).toBe(hasFaceCanvas(l));
    }
  });

  it('Strähnen-Kanal (Blau) nur für Leinwand-Bärte; obere Reihe b0–b3 zeichnet keine Strähnen', () => {
    const blue = (beard: string, stubble = 0) => {
      const r = recorder();
      drawFaceCanvas(r.ctx, 512, spec({ beard, paint: { stubble } }));
      return r.log.filter((l) => l.startsWith('shadowColor=rgba(0,0,255')).length;
    };
    expect(blue('schnurrbart')).toBeGreaterThan(0);
    expect(blue('kinnbart')).toBeGreaterThan(blue('schnurrbart'));
    for (let s = 0; s < STUBBLE_STYLES.length; s++) expect(blue('', s), STUBBLE_STYLES[s].id).toBe(0);
    expect(blue('vollbart', 2)).toBe(0);
  });

  it('obere Bart-Reihe b0–b3 zeichnet bit-gleich wie freigegeben', () => {
    const h = createHash('sha1');
    for (let s = 0; s < STUBBLE_STYLES.length; s++) {
      const r = recorder();
      drawFaceCanvas(r.ctx, 512, spec({ paint: { stubble: s, weather: 0.3 } }));
      h.update(r.log.join('\n'));
    }
    expect(h.digest('hex').slice(0, 16)).toBe(B0_B3_HASH);
  });

  it('Bartfarbe: satte Töne werden entsättigt und abgedunkelt (kein greller Orange-Schwamm), Grautöne bleiben', async () => {
    const { beardTone, boostHue } = await import('../src/entities/character/heroKit');
    const sat = (c: Color) => { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b); return mx > 0 ? (mx - mn) / mx : 0; };
    for (const hex of ['#B5461E', '#8A3A1A', '#C8702A', '#3A2618', '#7A7A7A', '#EAD8B0', '#000000']) {
      const src = new Color(hex), out = beardTone(src.clone()), lift = boostHue(src.clone(), 1.6, 0.02);
      for (const v of [out.r, out.g, out.b]) { expect(Number.isFinite(v), hex).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
      // gegenüber der reinen Aufhellung nie satter (Schwarz bekommt absichtlich einen tiefbraunen Boden), nie heller
      if (Math.max(lift.r, lift.g, lift.b) > 0.1) expect(sat(out), hex).toBeLessThanOrEqual(sat(lift) + 0.04);
      expect(Math.max(out.r, out.g, out.b), hex).toBeLessThanOrEqual(Math.max(lift.r, lift.g, lift.b) + 0.013);
    }
    // Kupferrot: deutlich stumpfer als die reine Aufhellung; Grau bleibt grau
    const red = new Color('#B5461E'), r1 = beardTone(red.clone()), r0 = boostHue(red.clone(), 1.6, 0.02);
    expect(sat(r1)).toBeLessThan(sat(r0) * 0.9);
    expect(sat(beardTone(new Color('#7A7A7A')))).toBeLessThan(0.05);
  });
});

/** freigegebener Stand der oberen Bart-Reihe (Zeichenbefehle für Stoppel-Stil 0 … 3) */
const B0_B3_HASH = '4b4e446524efa701';

describe('Block C2: Grundfiguren bleiben Fit-Studio-kompatibel', () => {
  /** Ecken-, Index- und Morph-Aufbau eines Körpernetzes; Prüfsumme über alles außer Lage und Normale (Lid-Feinschliff ändert nur diese) */
  function topo(file: string) {
    const b = readFileSync(file), jl = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + jl).toString()), bin = b.subarray(20 + jl + 8);
    return j.meshes[0].primitives.map((p: { attributes: Record<string, number>; indices: number; targets?: unknown[] }) => {
      const pa = j.accessors[p.attributes.POSITION], bv = j.bufferViews[pa.bufferView], stride = bv.byteStride ?? 12;
      const rest = createHash('sha1'), idx = createHash('sha1');
      for (let i = 0; i < pa.count; i++) { const o = (bv.byteOffset ?? 0) + (pa.byteOffset ?? 0) + i * stride; rest.update(bin.subarray(o + 24, o + stride)); }
      const ia = j.accessors[p.indices], ib = j.bufferViews[ia.bufferView], io = (ib.byteOffset ?? 0) + (ia.byteOffset ?? 0);
      idx.update(bin.subarray(io, io + ia.count * (ia.componentType === 5125 ? 4 : 2)));
      return [pa.count, ia.count, (p.targets ?? []).length, rest.digest('hex').slice(0, 16), idx.digest('hex').slice(0, 16)].join(':');
    });
  }
  it('Frau: gleiche Eckenzahl und -reihenfolge, gleiche UV, Gewichte, Indizes und Morph-Ziele', () => {
    expect(topo('public/assets/characters/hero495/body_female.glb')).toEqual([
      '18882:70521:18:d3195eb88ca215ea:0c8fc8e1033bc7b3', '14586:35010:18:87df6ae749c212ba:e42f2a6f8dd919ed', '13288:32721:18:c37a48c1e030558f:ccc70dbdc5670235',
    ]);
  });
  it('Mann: unverändert', () => {
    expect(topo('public/assets/characters/hero495/body_male.glb')).toEqual([
      '21494:80709:18:3f8ed89f0a0a8264:3880bdbd18739256', '20924:58503:18:b10a3ca4694a3668:ca20533a741eb4b9',
    ]);
  });
});

describe('Block C2: Editor lädt erst beim Öffnen', () => {
  it('das Spiel bindet den Editor nur als Typ und über einen dynamischen Import ein', () => {
    const src = readFileSync('src/core/game.ts', 'utf8');
    const statics = [...src.matchAll(/^import\s+(type\s+)?[^;]*from '\.\.\/ui\/editor';/gm)];
    expect(statics.length).toBe(1);
    expect(statics[0][1]).toBeTruthy();
    expect(src).toContain("import('../ui/editor')");
    // auch die schlanken Helfer ziehen den Editor nicht hinein
    expect(readFileSync('src/ui/editorLooks.ts', 'utf8')).not.toMatch(/from '\.\/(editor|uiTheme)'/);
  });
  it('Rahmen-Maße des Editors stimmen mit editor.css überein, Bühnen-Versatz bleibt im Rahmen', () => {
    const css = readFileSync('src/ui/css/editor.css', 'utf8');
    for (const v of [EDITOR_FRAME.panelMin, EDITOR_FRAME.panelMax, EDITOR_FRAME.maxWidth]) expect(css, String(v)).toContain(`${v}px`);
    for (const [w, h] of [[1920, 1080], [3840, 1080], [5120, 1440], [1366, 768], [390, 844], [2560, 1080]]) {
      const s = editorStageShift(w, h);
      expect(s.fraction).toBeGreaterThan(0);
      expect(s.fraction).toBeLessThan(0.6);
      expect(s.portrait).toBe(h > w || w < EDITOR_FRAME.portraitBelow);
    }
    expect(styleIdOf('faust', 'saebel')).toBe('faust');
    expect(styleIdOf('schwert', 'unbekannt')).toBe('saebel');
  });
});
