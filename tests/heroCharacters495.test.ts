// Patch 4.9.5 – Hero-Figuren: Regler-Kodierung, Teile-Katalog, Dateien, Editor-Helfer, Netz- und Spielstand-Felder.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HERO_ITEMS, HERO_KEYS, HERO_SETS, HERO_SLIDERS, SHAPE_NEUTRAL, decodeShape, encodeShape, heroChoices, heroHairColor, heroItem, heroOutfit,
  morphWeights, outfitFiles,
} from '../src/data/heroWear';
import { HATS, HAIR_STYLES, BEARD_STYLES, defaultLook, heroHair, randomLook, sanitizeLook, type CharacterLook } from '../src/data/characterParts';
import { HERO_HAIR_COLORS, heroFixedLook, heroRandomLook, underwearLook } from '../src/ui/editor';
import { APP_ENUM_KEYS } from '../src/net/mmoProtocol';

const ROOT = join(__dirname, '..', 'public', 'assets', 'characters', 'hero495');
const seq = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

describe('4.9.5 Regler (Shape Keys)', () => {
  it('Kodierung hin und zurück, Mitte ist neutral', () => {
    expect(decodeShape(SHAPE_NEUTRAL).every((x) => x === 0)).toBe(true);
    const v = HERO_SLIDERS.map((_, i) => ((i % 7) - 3) / 3);
    const back = decodeShape(encodeShape(v));
    back.forEach((x, i) => expect(Math.abs(x - v[i])).toBeLessThan(1 / 17 + 1e-9));
    expect(decodeShape('zz!').every((x) => Number.isFinite(x))).toBe(true);
    expect(decodeShape(undefined).length).toBe(HERO_SLIDERS.length);
  });
  it('Frau-Regler wirken nur bei der Frau, einseitige Regler links der Mitte schwächer', () => {
    const v = HERO_SLIDERS.map((s) => (s.female ? 1 : 0));
    const code = encodeShape(v);
    const m = morphWeights(code, 'male'), f = morphWeights(code, 'female');
    for (const k of ['waist', 'bust', 'hips'] as const) {
      expect(m[HERO_KEYS.indexOf(k)]).toBe(0);
      expect(f[HERO_KEYS.indexOf(k)]).toBeCloseTo(1, 5);
    }
    const thin = encodeShape(HERO_SLIDERS.map((s) => (s.id === 'gewicht' ? -1 : 0)));
    expect(morphWeights(thin, 'male')[HERO_KEYS.indexOf('thin')]).toBeCloseTo(1, 5);
    // einseitig (ohne `sym`): links der Mitte 60 %
    const lessEars = encodeShape(HERO_SLIDERS.map((s) => (s.id === 'ohren' ? -1 : 0)));
    expect(morphWeights(lessEars, 'male')[HERO_KEYS.indexOf('ears')]).toBeCloseTo(-0.6, 5);
    // 4.9.5b: symmetrische Gesichtsfelder kehren sich voll um (schmaler Kiefer = −1)
    const lessJaw = encodeShape(HERO_SLIDERS.map((s) => (s.id === 'kiefer' ? -1 : 0)));
    expect(morphWeights(lessJaw, 'male')[HERO_KEYS.indexOf('jaw')]).toBeCloseTo(-1, 5);
  });
  it('jeder Regler zeigt auf ein vorhandenes Morph-Ziel', () => {
    for (const s of HERO_SLIDERS) {
      expect(HERO_KEYS).toContain(s.pos);
      if (s.neg) expect(HERO_KEYS).toContain(s.neg);
    }
  });
});

describe('4.9.5 Teile-Katalog', () => {
  it('jedes Teil hat seine Dateien (beide Körper, Hut-Frisuren, Karten)', () => {
    for (const it of HERO_ITEMS) {
      const sexes = it.only ? [it.only] : (['male', 'female'] as const);
      for (const sex of sexes) {
        expect(existsSync(join(ROOT, 'wear', `${it.file}_${sex}.glb`)), `${it.file}_${sex}.glb`).toBe(true);
        if (it.slot === 'hair') expect(existsSync(join(ROOT, 'wear', `${it.file}_hat_${sex}.glb`)), `${it.file}_hat_${sex}`).toBe(true);
        if (it.slot !== 'hair' && it.slot !== 'beard') expect(existsSync(join(ROOT, 'wear', `${it.file}_${sex}.json`)), `${it.file}_${sex}.json`).toBe(true);
      }
      if (it.slot === 'beard') expect(existsSync(join(ROOT, 'wear', 'beard_tex.webp'))).toBe(true);
      else for (const c of ['col', 'nrm', 'orm']) expect(existsSync(join(ROOT, 'wear', `${it.tex}_${c}.webp`)), `${it.tex}_${c}`).toBe(true);
    }
    for (const sex of ['male', 'female']) {
      expect(existsSync(join(ROOT, `body_${sex}.glb`))).toBe(true);
      expect(existsSync(join(ROOT, `body_${sex}_marks.json`))).toBe(true);
    }
  });
  it('Starter-Editor: keine Marine-Teile, Umhänge nur auf dem eigenen Platz, Bärte nur beim Mann', () => {
    // Ausnahme 4.9.5b Block B 3A: der Marine-Rock (Archiv-Teil) ist auf Wunsch ein freies Oberteil; Uniform- und Admirals-Teile bleiben draußen.
    // Block C1: die drei Umhänge sind auf Wunsch im Editor – aber nur auf ihrem eigenen Platz `cape`, nie als Oberteil, Hut oder Zubehör.
    const labels = HERO_ITEMS.filter((i) => i.editor && i.slot !== 'cape' && !(i.slot === 'top' && i.id === 'marine')).map((i) => `${i.id} ${i.label}`.toLowerCase());
    for (const l of labels) expect(l).not.toMatch(/marine|uniform|umhang|cape|admiral/);
    for (const i of HERO_ITEMS.filter((x) => x.slot === 'cape')) expect(`${i.id} ${i.label}`.toLowerCase()).not.toMatch(/marine|uniform|admiral/);
    expect(heroChoices('beard', 'female')).toHaveLength(0);
    expect(heroChoices('beard', 'male').length).toBe(5);
    expect(heroChoices('top', 'male').some((i) => i.id === 'konrad')).toBe(false);
  });
  it('drei Starter-Sets mit gültigen Teilen; Hüte und Frisuren gehören zu den gespeicherten Kennungen', () => {
    expect(HERO_SETS.map((s) => s.id)).toEqual(['leinen', 'kette', 'leder']);
    for (const s of HERO_SETS) {
      expect(heroItem('top', s.top)).not.toBeNull();
      expect(heroItem('legs', s.legs)).not.toBeNull();
      expect(heroItem('feet', s.feet)).not.toBeNull();
    }
    // gespeicherte Hut-Kennungen = HATS (sanitizeLook); Kapitänshut und Kronenreif stehen dort als HERO_HATS
    for (const g of ['male', 'female'] as const) for (const h of heroChoices('hat', g)) expect(Object.keys(HATS)).toContain(h.id);
    for (const g of ['male', 'female'] as const) for (const id of ['kapitaen', 'kronenreif']) {
      expect(sanitizeLook({ ...defaultLook('pirat', g), hat: id } as CharacterLook, 'pirat').hat).toBe(id);
    }
    for (const h of heroChoices('hair', 'female')) expect(Object.keys(HAIR_STYLES)).toContain(h.id);
    for (const b of heroChoices('beard', 'male')) expect(Object.keys(BEARD_STYLES)).toContain(b.id);
  });
  // 1:1-Übertragung der Meshy-Modelle (Original-UV, Normal + AO vom 7,6-Mio.-Original gebacken, kein Verschweißen): Spieler-Frisur 30 000 – 55 000
  // Dreiecke Strähnen-Netz plus ~1 000 Kappe (bei 24 000 zerfiel der Flechtzopf zu Splittern)
  it('4.9.5b: Editor zeigt je Grundfigur genau Glatze + 7 realistische Frisuren, keine alten Frisuren mehr', () => {
    const hair = HERO_ITEMS.filter((i) => i.slot === 'hair');
    expect(hair.every((i) => /^[mf]_/.test(i.id) && i.baked)).toBe(true);
    for (const g of ['male', 'female'] as const) {
      const ids = heroChoices('hair', g).map((h) => h.id);
      expect(ids).toHaveLength(7);
      expect(new Set(ids).size).toBe(7);
      expect(new Set(heroChoices('hair', g).map((h) => h.label)).size).toBe(7);
      for (const id of ids) expect(id.startsWith(g === 'male' ? 'm_' : 'f_')).toBe(true);
    }
    expect(Object.keys(HAIR_STYLES).sort()).toEqual(['glatze', ...hair.map((i) => i.id)].sort());
    // keine Dateien alter Frisuren mehr im Auslieferungsordner
    const files = readdirSync(join(ROOT, 'wear')).filter((f) => f.startsWith('hair_'));
    for (const f of files) expect(/^hair_[mf]_[a-z_]+?(_hat)?_(male|female)\.(glb|json)$|^hair_[mf]_[a-z_]+_(col|nrm|orm)\.webp$/.test(f), f).toBe(true);
  });
  it('4.9.5b: alte Frisur-Kennungen und Frisuren des anderen Geschlechts werden übersetzt', () => {
    expect(heroHair('lang', 'female')).toBe('f_side_swept_long');
    expect(heroHair('zopf', 'male')).toBe('m_pirate_braids');
    expect(heroHair('kurz', 'male')).toBe('m_rogue_crop');
    expect(heroHair('glatze', 'female')).toBe('glatze');
    expect(heroHair('unbekannt', 'female')).toBe('f_layered_mid');
    const s = sanitizeLook({ gender: 'female', hair: 'maehne' }, 'pirat');
    expect(s.hair).toBe('f_curly_long');
    expect(sanitizeLook({ hair: 'dutt' }, 'pirat')).toMatchObject({ gender: 'female', hair: 'f_corsair_bun' });
    for (const f of ['pirat', 'marine'] as const) for (const g of ['male', 'female'] as const) {
      expect(heroChoices('hair', g).some((h) => h.id === defaultLook(f, g).hair)).toBe(true);
    }
  });
  it('4.9.5b: realistische Frisuren nur für ihre Grundfigur, 25 000 – 57 000 Dreiecke, Hut-Fassung vorhanden', () => {
    const real = HERO_ITEMS.filter((i) => i.slot === 'hair' && /^[mf]_/.test(i.id));
    expect(real.length).toBe(14);
    for (const it of real) {
      const sex = it.id.startsWith('m_') ? 'male' : 'female';
      expect(it.only, it.id).toBe(sex);
      expect(heroChoices('hair', sex).some((h) => h.id === it.id)).toBe(true);
      expect(heroChoices('hair', sex === 'male' ? 'female' : 'male').some((h) => h.id === it.id)).toBe(false);
      const { tris } = JSON.parse(readFileSync(join(ROOT, 'wear', `${it.file}_${sex}.json`), 'utf8')) as { tris: number };
      expect(tris, it.id).toBeGreaterThanOrEqual(25000);
      expect(tris, it.id).toBeLessThanOrEqual(57000);
      expect(existsSync(join(ROOT, 'wear', `${it.file}_hat_${sex}.glb`)), `${it.id} Hut`).toBe(true);
      // falsches Geschlecht (Wechsel im Editor, Mitspieler-Daten): nie eine fehlende Datei laden, sondern das Gegenstück
      const other = heroOutfit({ ...defaultLook('pirat'), gender: sex === 'male' ? 'female' : 'male', hair: it.id as CharacterLook['hair'] });
      expect(other.hair?.startsWith(sex === 'male' ? 'f_' : 'm_')).toBe(true);
    }
  });
  it('unter einem Hut trägt die Figur die Hut-Frisur', () => {
    const o = heroOutfit({ ...defaultLook('pirat'), top: 'keiner', hat: 'stroh', hair: 'm_wild_mane' });
    const files = outfitFiles(o).map((f) => f.file);
    expect(files).toContain('hat_stroh');
    expect(files).toContain('hair_m_wild_mane_hat');
  });
  it('alte Aussehen ergeben eine vollständige Kleidung ohne Marine-Hüte', () => {
    for (let i = 0; i < 60; i++) {
      const l = randomLook(seq(i + 1), i % 3 ? 'pirat' : 'marine');
      const o = heroOutfit(l);
      expect(o.top).not.toBeNull();
      expect(o.legs).not.toBeNull();
      expect(o.feet).not.toBeNull();
      if (o.hat) expect(['dreispitz', 'bandana', 'stroh']).toContain(o.hat);
      if (l.gender === 'female') expect(o.beard).toBeNull();
    }
  });
  // Block C1: drei Umhänge auf dem eigenen Platz `cape` (Kein Umhang = 'keiner'), je Grundfigur ein eigenes Netz mit Anhebungs-Tabelle je Oberteil
  it('Block C1: drei Umhänge für beide Grundfiguren, eigener Platz, Tabelle für alle sieben Oberteile, im Dreiecks-Budget', () => {
    const capes = HERO_ITEMS.filter((i) => i.slot === 'cape');
    expect(capes.map((c) => c.id)).toEqual(['kapitaen', 'schal', 'schulterpanzer']);
    expect(new Set(capes.map((c) => c.label)).size).toBe(3);
    const tops = HERO_ITEMS.filter((i) => i.slot === 'top' && i.editor).map((i) => i.id).sort();
    expect(tops).toHaveLength(7);
    for (const g of ['male', 'female'] as const) {
      expect(heroChoices('cape', g).map((c) => c.id)).toEqual(['kapitaen', 'schal', 'schulterpanzer']);
      for (const c of capes) {
        const j = JSON.parse(readFileSync(join(ROOT, 'wear', `${c.file}_${g}.json`), 'utf8')) as { cover: string[]; tris: number; over: { tops: string[]; pts: number[][] } };
        // ein Umhang blendet keine Haut aus (er liegt über allem) und bleibt unter 9 500 Dreiecken
        expect(j.cover, `${c.file}_${g}`).toEqual([]);
        expect(j.tris, `${c.file}_${g}`).toBeGreaterThan(3000);
        expect(j.tris, `${c.file}_${g}`).toBeLessThanOrEqual(9500);
        expect([...j.over.tops].sort(), `${c.file}_${g}`).toEqual(tops);
        expect(j.over.pts.length, `${c.file}_${g}`).toBeGreaterThan(500);
        let max = 0;
        for (const p of j.over.pts) {
          expect(p).toHaveLength(6 + j.over.tops.length);
          // Richtung × 1000 = Einheitsvektor; Anhebung in 1/10 mm, ganzzahlig und nie negativ
          expect(Math.abs(Math.hypot(p[3], p[4], p[5]) - 1000)).toBeLessThan(4);
          for (let k = 6; k < p.length; k++) { expect(Number.isInteger(p[k]) && p[k] >= 0).toBe(true); max = Math.max(max, p[k]); }
        }
        // Anhebung über einem Oberteil: höchstens 14 cm (Gehrock-Schoß der Frau 11,8 cm), nie ein Ausreißer – und nie eine leere Tabelle
        expect(max, `${c.file}_${g}`).toBeGreaterThan(100);
        expect(max, `${c.file}_${g}`).toBeLessThan(1400);
      }
    }
    // nur der Kapitänsumhang ist lang (Hüftscheiden hängen darunter steil)
    expect(capes.filter((c) => c.long).map((c) => c.id)).toEqual(['kapitaen']);
  });
  it('Block C1: Umhang im Aussehen – über jedem Oberteil und ohne Oberteil, nie über dem Waffenmeister-Gewand, Unsinn fällt weg', () => {
    const base = { ...defaultLook('pirat'), gender: 'male' as const };
    for (const top of ['keiner', 'leinenhemd', 'kette', 'leder', 'gehrock', 'marine', 'waffenrock', 'robe']) {
      const o = heroOutfit({ ...base, top, cape: 'kapitaen' });
      expect(o.cape, top).toBe('kapitaen');
      expect(outfitFiles(o).map((f) => f.file), top).toContain('cape_kapitaen');
    }
    expect(heroOutfit({ ...base, top: 'leder' }).cape).toBeNull();
    expect(heroOutfit({ ...base, top: 'leder', cape: 'keiner' }).cape).toBeNull();
    expect(heroOutfit({ ...base, top: 'leder', cape: 'gibtsnicht' }).cape).toBeNull();
    expect(heroOutfit({ ...base, top: 'konrad', cape: 'schal' }).cape).toBeNull();
    // Reihenfolge der Dateien: der Umhang kommt nach Händen und vor dem Hut (Zeichen- und Lade-Reihenfolge bleibt fest)
    const files = outfitFiles(heroOutfit({ ...base, top: 'leder', hands: 'stulpen', hat: 'stroh', cape: 'schal' })).map((f) => f.slot);
    expect(files.indexOf('cape')).toBeGreaterThan(files.indexOf('hands'));
    expect(files.indexOf('cape')).toBeLessThan(files.indexOf('hat'));
  });
  it('Block C1: Vorrat der Kombinations-Netze ist begrenzt – ungenutzte fallen weg oder werden weiterverwendet, die Quelle behält ihre Puffer', async () => {
    const { BufferAttribute, BufferGeometry, Matrix4 } = await import('three');
    const { capeOver, DERIVED_KEEP, derivedStats, HeroDress, undressHero } = await import('../src/entities/character/heroKit');
    const source = () => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array([0, 1, 0, 0.1, 1, 0, 0, 1.1, 0]), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(6), 2));
      g.morphAttributes.position = [new BufferAttribute(new Float32Array(9), 3)];
      g.morphTargetsRelative = true;
      g.setIndex([0, 1, 2]);
      return { geo: g, bind: new Matrix4(), canonical: true };
    };
    const cape = source(), src = cape.geo;
    // Tabelle: ein Punkt bei (0, 1, 0), Richtung +z, Anhebung 20 mm über dem Oberteil »a«
    const over = { tops: ['a'], stride: 7, pts: Int32Array.from([0, 10000, 0, 0, 0, 1000, 200]) };
    const first = capeOver('vorrat|a0', cape, over, 'a')!;
    expect(first.attributes.position.getZ(0)).toBeCloseTo(0.02, 5);
    expect(first.attributes.position.getZ(1)).toBeCloseTo(0, 6);
    expect(first.attributes.normal).toBe(src.attributes.normal);
    expect(first.morphAttributes).toBe(src.morphAttributes);
    expect(capeOver('vorrat|a0', cape, over, 'a')).toBe(first);
    for (let i = 1; i < DERIVED_KEEP; i++) capeOver(`vorrat|a${i}`, cape, over, 'a');
    expect(derivedStats().size).toBe(DERIVED_KEEP);
    // sechs andere Quellen: nichts Passendes zum Weiterverwenden, der Vorrat läuft über
    let last = first;
    for (let i = 0; i < 6; i++) last = capeOver(`vorrat|b${i}`, source(), over, 'a')!;
    expect(derivedStats().size).toBe(DERIVED_KEEP + 6);
    // Ausziehen kürzt den Vorrat auf die Grenze (hier trägt niemand etwas): die sechs ältesten fallen, die jüngste bleibt
    undressHero(new HeroDress());
    expect(derivedStats()).toEqual({ size: DERIVED_KEEP, used: 0 });
    expect(capeOver('vorrat|b5', cape, over, 'a')).toBe(last);
    // die gefallene Geometrie hat nur ihre eigene Lage mitgenommen – Normalen, UV, Index und Formschlüssel der Quelle sind unversehrt
    expect(Object.keys(first.attributes)).toEqual(['position']);
    expect(first.index).toBeNull();
    expect(Object.keys(first.morphAttributes)).toEqual([]);
    expect(Object.keys(src.attributes).sort()).toEqual(['normal', 'position', 'uv']);
    expect(src.index?.count).toBe(3);
    expect(src.morphAttributes.position?.length).toBe(1);
    // voller Vorrat: eine neue Kombination derselben Quelle übernimmt das am längsten ungenutzte Netz dieser Quelle (keine neue Geometrie,
    // keine neue Morph-Textur) – nur die Lage ist neu geschrieben
    const oldest = capeOver('vorrat|a6', cape, over, 'a')!;
    const over2 = { tops: ['a'], stride: 7, pts: Int32Array.from([0, 10000, 0, 0, 0, 1000, 500]) };
    const reuse = capeOver('vorrat|neu', cape, over2, 'a')!;
    expect(reuse).toBe(oldest);
    expect(reuse.attributes.position.getZ(0)).toBeCloseTo(0.05, 5);
    expect(reuse.attributes.normal).toBe(src.attributes.normal);
    expect(reuse.index).toBe(src.index);
    expect(derivedStats().size).toBe(DERIVED_KEEP);
    // die verdrängte Kombination entsteht bei Bedarf wieder (mit ihrer eigenen Lage)
    const again = capeOver('vorrat|a0', cape, over, 'a')!;
    expect(again).not.toBe(first);
    expect(again).not.toBe(reuse);
    expect(again.attributes.position.getZ(0)).toBeCloseTo(0.02, 5);
    expect(reuse.attributes.position.getZ(0)).toBeCloseTo(0.05, 5);
    expect(derivedStats().size).toBe(DERIVED_KEEP);
  });
  it('Konrads Gewand verdeckt Hose und Stiefel', () => {
    const o = heroOutfit({ ...defaultLook('pirat'), gender: 'male', top: 'konrad', legs: 'leder', feet: 'seestiefel' });
    expect(o.top).toBe('konrad');
    expect(o.legs).toBeNull();
    expect(o.feet).toBeNull();
  });
});

/** Kleinster GLB-Leser: Lage-Puffer und Dreiecke des einzigen Primitivs */
function glbMesh(path: string): { P: Float32Array; T: Uint32Array } {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const bin = 20 + jl + 8;
  const prim = j.meshes[0].primitives[0];
  const view = (i: number) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView]; return { a, o: bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) }; };
  const p = view(prim.attributes.POSITION);
  const P = new Float32Array(b.buffer.slice(b.byteOffset + p.o, b.byteOffset + p.o + p.a.count * 12));
  const t = view(prim.indices);
  const T = t.a.componentType === 5125
    ? new Uint32Array(b.buffer.slice(b.byteOffset + t.o, b.byteOffset + t.o + t.a.count * 4))
    : Uint32Array.from(new Uint16Array(b.buffer.slice(b.byteOffset + t.o, b.byteOffset + t.o + t.a.count * 2)));
  return { P, T };
}

/**
 * Block B 4.9.5b: Pilot-Teile entstehen 1:1 vom Meshy-Rohmodell (tools/blender/hero495/wearraw.py),
 * je Geschlecht eigenständig und Draco-gepackt – die Regeln der alten Nachbearbeitung (fix495.py:
 * gleiche Netze für Mann und Frau, Lochfüller, Futter unter Rissen) gelten für sie nicht mehr.
 */
const PILOT_1TO1 = new Set([
  'top_leder', 'legs_schaerpe', 'feet_seestiefel', 'hat_dreispitz',
  // Schritt 3A: alle übrigen Teile der bestehenden Plätze plus die sechs neuen Archiv-Teile
  'top_leinenhemd', 'top_kette', 'top_gehrock', 'top_marine', 'top_robe', 'top_waffenrock',
  'legs_kette', 'legs_leder', 'legs_stoffhose', 'legs_beinschienen',
  'feet_sandale', 'feet_kettenstiefel', 'feet_lederschuh', 'feet_stulpen',
  'hands_bandagen', 'hands_stulpen',
  'hat_bandana', 'hat_stroh', 'hat_kapitaen', 'hat_kronenreif',
]);
const legacy = (stem: string) => !PILOT_1TO1.has(stem);

describe('4.9.5b Pilot-Teile 1:1 vom Rohmodell (wearraw.py)', () => {
  it('je Geschlecht ein eigenes, Draco-gepacktes Netz mit Haut-Maske', () => {
    for (const stem of PILOT_1TO1) {
      const size: number[] = [];
      for (const sex of ['male', 'female']) {
        const b = readFileSync(join(ROOT, 'wear', `${stem}_${sex}.glb`));
        const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
        expect(j.extensionsUsed ?? [], `${stem}_${sex}`).toContain('KHR_draco_mesh_compression');
        const prim = j.meshes[0].primitives[0];
        expect(Object.keys(prim.targets?.[0] ?? {}), `${stem}_${sex} Morphs`).toContain('POSITION');
        size.push(j.accessors[prim.attributes.POSITION].count);
        if (!stem.startsWith('hat_')) {
          const side = JSON.parse(readFileSync(join(ROOT, 'wear', `${stem}_${sex}.json`), 'utf8')) as { cover: number[] };
          expect(side.cover.length, `${stem}_${sex} cover`).toBeGreaterThan(500);
        }
      }
      // Eigenständigkeit je Geschlecht sichert run_full (lädt das Rohmodell für jedes Geschlecht neu);
      // gleiche Punktzahlen sind möglich (dasselbe Rohnetz auf dasselbe Dreiecksziel reduziert)
      expect(Math.min(...size), stem).toBeGreaterThan(1000);
    }
  });
});

describe('4.9.5 Nachbearbeitung (tools/blender/hero495/fix495.py)', () => {
  it('Dreispitz und Bandana sitzen vorn über der Braue (Augen frei)', () => {
    for (const sex of ['male', 'female'] as const) {
      const mk = JSON.parse(readFileSync(join(ROOT, `body_${sex}_marks.json`), 'utf8'));
      const [cx, , cz] = mk.skull.c as number[];
      const [rx, , rz] = mk.skull.r as number[];
      for (const hat of ['hat_dreispitz', 'hat_bandana'].filter(legacy)) {
        const { P } = glbMesh(join(ROOT, 'wear', `${hat}_${sex}.glb`));
        let low = Infinity;
        for (let i = 0; i < P.length; i += 3) {
          const q = Math.hypot((P[i] - cx) / rx, (P[i + 2] - cz) / rz);
          if (q < 1.25 && P[i + 2] < cz - 0.5 * rz) low = Math.min(low, P[i + 1]);
        }
        expect(low, `${hat}_${sex}`).toBeGreaterThan(mk.brow);
      }
    }
  });
  it('Frau-Teile der Starter-Sets ohne Zacken aus der Übertragung (keine Kante > 2,5 × länger als beim Mann und > 3 cm)', () => {
    const k = 160 / 176;
    for (const stem of ['top_leinenhemd', 'legs_schaerpe', 'top_kette', 'legs_kette', 'top_leder', 'legs_leder', 'hands_stulpen', 'hands_bandagen'].filter(legacy)) {
      const m = glbMesh(join(ROOT, 'wear', `${stem}_male.glb`)), f = glbMesh(join(ROOT, 'wear', `${stem}_female.glb`));
      expect(f.P.length).toBe(m.P.length);
      let worst = 0;
      for (let t = 0; t < f.T.length; t += 3) {
        for (const [a, b] of [[f.T[t], f.T[t + 1]], [f.T[t + 1], f.T[t + 2]], [f.T[t + 2], f.T[t]]]) {
          if (a === b) continue;
          const lf = Math.hypot(f.P[a * 3] - f.P[b * 3], f.P[a * 3 + 1] - f.P[b * 3 + 1], f.P[a * 3 + 2] - f.P[b * 3 + 2]);
          const lm = Math.hypot(m.P[a * 3] - m.P[b * 3], m.P[a * 3 + 1] - m.P[b * 3 + 1], m.P[a * 3 + 2] - m.P[b * 3 + 2]);
          if (lf > 0.03 && lf > 2.5 * k * Math.max(lm, 1e-4)) worst = Math.max(worst, lf);
        }
      }
      expect(worst, stem).toBe(0);
    }
  });
  it('keine Saum-Kappen des Lochfüllers mehr (waagrechte Fächer aus großen Dreiecken) in Westen und Hemden', () => {
    for (const stem of ['top_leinenhemd', 'top_kette', 'top_leder'].filter(legacy)) {
      for (const sex of ['male', 'female']) {
        const { P, T } = glbMesh(join(ROOT, 'wear', `${stem}_${sex}.glb`));
        let flat = 0;
        for (let t = 0; t < T.length; t += 3) {
          const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3];
          if (a === b || b === c || a === c) continue;
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
          const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          const area = Math.hypot(nx, ny, nz) / 2;
          if (area >= 15e-4 && Math.abs(ny) / (2 * area) > 0.85) flat += area;
        }
        // Kappen hatten 300 – 1 300 cm²; ein einzelnes flaches Dreieck am Armloch der Lederweste (15 cm²) ist echtes Netz
        expect(flat, `${stem}_${sex}`).toBeLessThan(20e-4);
      }
    }
  });
  it('Hosen tragen Futter unter ihren Rissen (gültige Punkte, 4 mm Anhebung, Haut darunter abgedeckt)', () => {
    for (const stem of ['legs_schaerpe', 'legs_kette', 'legs_leder', 'legs_stoffhose', 'legs_beinschienen'].filter(legacy)) {
      for (const sex of ['male', 'female']) {
        const j = JSON.parse(readFileSync(join(ROOT, 'wear', `${stem}_${sex}.json`), 'utf8')) as { cover: number[]; lining: number[][] };
        const skin = glbMesh(join(ROOT, `body_${sex}.glb`)).P.length / 3;
        const garm = glbMesh(join(ROOT, 'wear', `${stem}_${sex}.glb`)).P.length / 3;
        expect(j.lining.length, `${stem}_${sex}`).toBeGreaterThan(100);
        const seen = new Set<number>();
        for (const [b, g, dx, dy, dz] of j.lining) {
          expect(b).toBeLessThan(skin);
          expect(g).toBeLessThan(garm);
          expect(Math.abs(Math.hypot(dx, dy, dz) - 40)).toBeLessThan(2);
          expect(seen.has(b)).toBe(false);
          seen.add(b);
        }
      }
    }
  });
  it('Futter-Netz: Attribute und Morph-Ziele wie die Kleidung (gleiches Programm), nur Dreiecke ganz im Futter', async () => {
    const { BufferAttribute, BufferGeometry } = await import('three');
    const { liningGeometry } = await import('../src/entities/character/heroKit');
    const skin = new BufferGeometry();
    skin.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
    skin.setAttribute('normal', new BufferAttribute(new Float32Array(12).fill(0).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    skin.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2));
    skin.setAttribute('skinIndex', new BufferAttribute(new Uint16Array([0, 1, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0]), 4));
    skin.setAttribute('skinWeight', new BufferAttribute(new Float32Array([0.5, 0.5, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]), 4));
    skin.morphAttributes.position = HERO_KEYS.map(() => new BufferAttribute(new Float32Array(12).fill(0.01), 3));
    skin.morphTargetsRelative = true;
    skin.setIndex([0, 1, 2, 1, 3, 2]);
    const garment = new BufferGeometry();
    garment.setAttribute('position', new BufferAttribute(new Float32Array(6), 3));
    garment.setAttribute('uv', new BufferAttribute(new Float32Array([0.25, 0.5, 0.75, 0.5]), 2));
    const geo = liningGeometry(skin, garment, Int32Array.from([0, 0, 0, 0, 40, 1, 1, 0, 0, 40, 2, 1, 0, 0, 40]))!;
    expect(geo).not.toBeNull();
    expect(Object.keys(geo.attributes).sort()).toEqual(['normal', 'position', 'skinIndex', 'skinWeight', 'uv']);
    expect(geo.morphAttributes.position?.length).toBe(HERO_KEYS.length);
    expect(geo.morphAttributes.normal).toBeUndefined();
    expect(geo.morphTargetsRelative).toBe(true);
    expect(Array.from(geo.index!.array)).toEqual([0, 1, 2]);           // das zweite Dreieck hat eine Ecke außerhalb
    expect(geo.attributes.position.getZ(0)).toBeCloseTo(0.004, 6);
    expect(geo.attributes.uv.getX(1)).toBeCloseTo(0.75, 6);
    expect(geo.attributes.skinWeight.getX(0)).toBeCloseTo(0.5, 6);
  });
});

describe('4.9.5 Haarfarbe', () => {
  it('kein reines Weiß, kein Grün', () => {
    for (const c of [...HERO_HAIR_COLORS, heroHairColor('#ffffff'), heroHairColor('#00ff00'), heroHairColor('#3F7A6A')]) {
      const n = parseInt(c.slice(1), 16);
      const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
      expect(Math.max(r, g, b)).toBeLessThanOrEqual(214);
      expect(g).toBeLessThanOrEqual((r + b) / 2 + 12.5);
    }
  });
});

describe('4.9.5 Editor', () => {
  it('neue Figur beginnt in Unterwäsche', () => {
    const l = underwearLook(defaultLook('pirat'));
    const o = heroOutfit(l);
    expect([o.top, o.legs, o.feet, o.hands, o.hat, o.cape]).toEqual([null, null, null, null, null, null]);
    expect(o.acc).toEqual([]);
  });
  it('Zufallsfigur: Starter-Set, Frauen ohne Bart, gültige Teile', () => {
    for (let i = 0; i < 40; i++) {
      const g = i % 2 ? 'female' : 'male';
      const l = heroRandomLook(seq(i * 31 + 7), g, 'pirat');
      expect(l.gender).toBe(g);
      expect(HERO_SETS.some((s) => s.top === l.top && s.legs === l.legs && s.feet === l.feet)).toBe(true);
      if (g === 'female') expect(l.beard).toBe('keiner');
      // Block C1: Zufallsfiguren tragen keinen Umhang
      expect(l.cape).toBe('keiner');
      const o = heroOutfit(l);
      expect(o.hair === null || heroItem('hair', o.hair)).toBeTruthy();
      expect(decodeShape(l.shape).every((x) => Math.abs(x) <= 0.5)).toBe(true);
    }
  });
  it('alte Spielstände bekommen ihre abgeleitete Kleidung als feste Wahl', () => {
    const old = randomLook(seq(99), 'pirat');
    delete (old as Partial<CharacterLook>).top;
    const fixed = heroFixedLook(old);
    expect(fixed.top).toBeDefined();
    const a = heroOutfit(old), b = heroOutfit(fixed);
    expect(b.top).toBe(a.top);
    expect(b.legs).toBe(a.legs);
    expect(b.feet).toBe(a.feet);
    expect(b.hair).toBe(a.hair);
  });
});

describe('4.9.5 Spielstand und Netz', () => {
  it('sanitizeLook behält die neuen Felder und verwirft Unsinn', () => {
    const l = { ...defaultLook('pirat'), top: 'leder', legs: 'kette', feet: 'sandale', hands: 'stulpen', shape: encodeShape(HERO_SLIDERS.map(() => 0.5)) };
    const s = sanitizeLook(l, 'pirat');
    expect([s.top, s.legs, s.feet, s.hands, s.shape]).toEqual([l.top, l.legs, l.feet, l.hands, l.shape]);
    const bad = sanitizeLook({ ...defaultLook('pirat'), top: '<script>', shape: 'ZZ!!' } as unknown as CharacterLook, 'pirat');
    expect(bad.top).toBeUndefined();
    expect(bad.shape).toBeUndefined();
    // Block C1: der Umhang bleibt im Spielstand erhalten, alte Stände ohne Feld tragen keinen
    expect(sanitizeLook({ ...l, cape: 'schulterpanzer' }, 'pirat').cape).toBe('schulterpanzer');
    expect(sanitizeLook({ ...l, cape: 'DROP TABLE' } as unknown as CharacterLook, 'pirat').cape).toBeUndefined();
    expect(heroOutfit(sanitizeLook(l, 'pirat')).cape).toBeNull();
  });
  it('das Aussehen im Netz trägt Kleidung, Umhang und Regler', () => {
    for (const k of ['top', 'legs', 'feet', 'hands', 'cape', 'shape']) expect(APP_ENUM_KEYS as readonly string[]).toContain(k);
  });
  it('Figuren und Ausrüstung stehen nicht im Vorab-Paket des Service Workers', () => {
    const cfg = readFileSync(join(__dirname, '..', 'vite.config.ts'), 'utf8');
    expect(cfg).toContain("'**/assets/characters/**'");
    expect(cfg).toContain("'**/models/gear/**'");
  });
});
