// Patch 4.9.8b-MemOpt: Grafikspeicher, JS-Heap und Altlasten – die Regeln, die der Patch festschreibt.
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DataArrayTexture, FloatType, HalfFloatType } from 'three';
import { FLAG_MAX_SIDE, SAIL_MAX_SIDE } from '../src/render/texDetail';
import { installMorphDataRelease, morphDataStats } from '../src/render/morphMemory';
import { GLB_MODELS, ON_DEMAND_MODELS, SABRE_KIT_MODELS, START_MODELS } from '../src/entities/character/gear/glbGear';
import { LIFE_PAUSE, lifePauseNext } from '../src/life/lifeRules';
import { RETIRED_SOUNDS } from '../src/audio/AudioSampleBank';

const ROOT = resolve(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('GELB 1 + 2: Deckel für Tuchflaggen und Segel', () => {
  it('Flaggen höchstens 2048, Segel höchstens 1024 Bildpunkte an der langen Seite – über detailCanvas, nicht mehr über die Grafikstufe', () => {
    expect(FLAG_MAX_SIDE).toBe(2048);
    expect(SAIL_MAX_SIDE).toBe(1024);
    const flag = read('src/render/flagCloth.ts');
    expect(flag.match(/detailCanvas\(TEX_W, TEX_H, FLAG_MAX_SIDE\)/g)?.length).toBe(2);
    expect(read('src/render/textures.ts')).toMatch(/detailCanvas\(W, H, SAIL_MAX_SIDE\)/);
    expect(read('src/render/texDetail.ts')).toMatch(/Math\.min\(maxSide, MAX_SIDE\) \/ Math\.max\(w, h\)/);
  });
});

describe('GELB 3: Morph-Daten und geteilte Körper-Zuschnitte', () => {
  it('Morph-Texturen geben ihre Float-Rohdaten nach dem Hochladen frei; eigene onUpdate-Haken und keepData bleiben unberührt', () => {
    installMorphDataRelease();
    const before = morphDataStats().count;
    const t = new DataArrayTexture(new Float32Array(4 * 8 * 8 * 3), 8, 8, 3);
    t.type = FloatType;
    expect(typeof t.onUpdate).toBe('function');
    t.onUpdate!(t);
    expect((t.image as { data: Float32Array }).data.length).toBe(0);
    expect(morphDataStats().count).toBe(before + 1);
    // eigener Haken: wird gespeichert und statt der Freigabe gerufen
    let mine = 0;
    const o = new DataArrayTexture(new Float32Array(16), 2, 2, 1);
    o.type = FloatType;
    o.onUpdate = () => { mine++; };
    o.onUpdate!(o);
    expect(mine).toBe(1);
    expect((o.image as { data: Float32Array }).data.length).toBe(16);
    // keepData und Nicht-Float-Texturen behalten ihre Daten
    const k = new DataArrayTexture(new Float32Array(16), 2, 2, 1);
    k.type = FloatType; k.userData.keepData = true;
    k.onUpdate!(k);
    expect((k.image as { data: Float32Array }).data.length).toBe(16);
    const h = new DataArrayTexture(new Uint16Array(16), 2, 2, 1);
    h.type = HalfFloatType;
    h.onUpdate!(h);
    expect((h.image as { data: Uint16Array }).data.length).toBe(16);
    // Render-Ziele ohne Daten: nichts zu tun
    const r = new DataArrayTexture(null, 4, 4, 2);
    r.type = FloatType;
    expect(() => r.onUpdate!(r)).not.toThrow();
    expect(read('src/render/renderer.ts')).toMatch(/installMorphDataRelease\(\);/);
  });

  it('gleiche Zuschnitte des Körpers teilen eine Geometrie (vollständiger Masken-Vergleich, Freigabe mit dem letzten Nutzer)', () => {
    const kit = read('src/entities/character/heroKit.ts');
    expect(kit).toMatch(/return all \? p\.geo : sharedCompact\(p\.geo, keep\);/);
    expect(kit).toMatch(/releaseCut\(g\)/);
    expect(kit).toMatch(/function sameMask\(a: Uint8Array, b: Uint8Array\)/);
    // keine direkte Freigabe geteilter Zuschnitte mehr
    expect(kit).not.toMatch(/body\?\.parts\.some\(\(p\) => p\.geo === g\)\)\) g\.dispose\(\)/);
  });
});

describe('GELB 6: fast einfarbige Karten', () => {
  it('kein Austausch – nach der strengen Regel (Abweichung ≤ 3) qualifiziert keine Normal- oder ORM-Karte; es gibt keinen Ersatz-Lader', () => {
    expect(existsSync(join(ROOT, 'src/render/flatMaps.ts'))).toBe(false);
    expect(read('src/entities/character/heroKit.ts')).not.toMatch(/flatMap|uniformMap/i);
  });
});

describe('Teil 1: Altlasten', () => {
  it('Rüstungs-, Kleidungs- und Boss-Modelle laden nur auf Abruf; die Dateien bleiben im Repo', () => {
    for (const n of START_MODELS) expect(n.startsWith('w_'), n).toBe(true);
    expect(ON_DEMAND_MODELS.length).toBe(32);
    for (const n of ON_DEMAND_MODELS) {
      expect(START_MODELS).not.toContain(n);
      const f = n.startsWith('bosses/') ? `public/models/${n}.glb` : `public/models/gear/${n}.glb`;
      expect(existsSync(join(ROOT, f)), f).toBe(true);
    }
    expect(new Set([...START_MODELS, ...ON_DEMAND_MODELS, ...SABRE_KIT_MODELS]).size).toBe(GLB_MODELS.length);
    expect(read('src/world/seaWorld.ts')).not.toMatch(/BOSS_MODELS/);
  });

  it('VRoid-Pfad, Baustein-Builder, Basis-Kopie und abgelöste Klänge sind gelöscht; Stimmen bleiben', () => {
    expect(existsSync(join(ROOT, 'public/assets/characters/vroid'))).toBe(false);
    expect(existsSync(join(ROOT, 'public/libs/basis'))).toBe(false);
    expect(existsSync(join(ROOT, 'public/libs/draco/draco_decoder.wasm'))).toBe(true);
    expect(existsSync(join(ROOT, 'src/entities/character/builder.ts'))).toBe(false);
    expect(read('src/entities/character/vroid.ts')).not.toMatch(/export class VroidBase|export async function loadVroid/);
    expect(read('src/entities/character/character.ts')).not.toMatch(/initVroid|equipVroid|applyVroidLook/);
    const man = JSON.parse(read('public/audio/audio-manifest.json')) as { sounds: Record<string, { files: string[] }> };
    for (const id of Object.keys(RETIRED_SOUNDS)) expect(man.sounds[id], id).toBeUndefined();
    const sfx = readdirSync(join(ROOT, 'public/audio/sfx'));
    for (const f of ['amb_waves_1.ogg', 'blade_hit_1.ogg', 'ship_cannon_1.ogg', 'step_wood_1.ogg', 'ult_ring_1.ogg']) expect(sfx).not.toContain(f);
    // Kit-Vertrag des Säbels bleibt (wird nicht gespielt, steht aber im Vertrag)
    expect(sfx).toContain('sabre_ult_slash_burst_1.ogg');
    expect(readdirSync(join(ROOT, 'public/audio/voice')).filter((f) => f.endsWith('.ogg')).length).toBe(56);
  });

  it('Vorab-Paket des Service Workers ohne die gebündelten Draco- und Basis-Kopien; KTX2 nutzt den gebündelten Transcoder', () => {
    const vc = read('vite.config.ts');
    expect(vc).toMatch(/'\*\*\/assets\/draco_\*'/);
    expect(vc).toMatch(/'\*\*\/assets\/basis_transcoder-\*'/);
    expect(read('src/core/preload.ts')).not.toMatch(/setTranscoderPath/);
  });
});

describe('See-Pause des Hafenlebens', () => {
  it('ab mehr als 400 m vor der Küste ruht das Leben, ab 380 m läuft es wieder (Spanne gegen Flattern)', () => {
    expect(LIFE_PAUSE).toEqual({ out: 400, back: 380 });
    expect(lifePauseNext(false, 399)).toBe(false);
    expect(lifePauseNext(false, 400)).toBe(false);
    expect(lifePauseNext(false, 400.1)).toBe(true);
    expect(lifePauseNext(true, 390)).toBe(true);
    expect(lifePauseNext(true, 380.1)).toBe(true);
    expect(lifePauseNext(true, 380)).toBe(false);
    expect(lifePauseNext(true, -50)).toBe(false);
  });

  it('die Wiederaufnahme plant nach der Weltzeit (deterministisch, sofort am Ziel) und bleibt angeheftet', () => {
    const life = read('src/life/islandLife.ts');
    expect(life).toMatch(/resume\(hour: number, weatherId: string, fury: number\) \{\s+this\.weather = weatherMode\(weatherId, fury\);\s+this\.key = '';\s+this\.replan\(hour, true\);/);
    const sw = read('src/world/seaWorld.ts');
    expect(sw).toMatch(/this\.townLife!\.resume\(this\.env\.time/);
    expect(sw).toMatch(/if \(!paused\) this\.wildlife\?\.update/);
  });
});
