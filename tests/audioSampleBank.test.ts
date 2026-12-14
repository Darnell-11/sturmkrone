// Patch 4.93-Audio – AudioSampleBank: Raumklang-Physik, Ober-/Unterdeck, Sidechain, organische Variation, Manifest-Vertrag mit dem Spiel,
// Pegelbericht der Erzeugung (−14 LUFS, 0 ms Vorlauf) und der Silent-Mock (Headless ohne Audio-Hardware).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AudioSampleBank, BANK, BANK_PRELOAD, RANGE_M, VOICE_LINES, airCutoffHz, bank, dbToGain, deckCutoffHz, distanceGain, organicVariation,
  panFor, pickVariant, resolveSound, sidechainTimes, travelDelay, type AudioManifest,
} from '../src/audio/AudioSampleBank';
import { SFX_CUES, STEP_CUES, SWING_CUES, audio, classSounds, weaponForStyle } from '../src/audio/audio';
import { CHARGE_BEATS, CHARGE_END, DIRECTOR_TIMELINES, MANGA, mangaMs } from '../src/graphics/endgameDirector';
import voiceData from '../src/data/voiceLines.json';

const ROOT = join(__dirname, '..');
const AUDIO = join(ROOT, 'public', 'audio');
const MANIFEST = join(AUDIO, 'audio-manifest.json');
const haveManifest = existsSync(MANIFEST);
const manifest = (): AudioManifest => JSON.parse(readFileSync(MANIFEST, 'utf8')) as AudioManifest;
/** 4.9.8a: was die Bank im Spiel kennt – Haupt-Manifest plus die Ergänzungen 496b (eigene Aufnahmen) und 498a (ElevenLabs) */
const merged = (): AudioManifest['sounds'] => {
  const all = { ...manifest().sounds };
  for (const extra of ['496b', '498a', '498b']) Object.assign(all, (JSON.parse(readFileSync(join(AUDIO, extra, 'manifest.json'), 'utf8')) as AudioManifest).sounds);
  return all;
};

describe('Entfernungs-Physik (MMO-Raumklang)', () => {
  it('Reichweiten: Fußkampf 90 m, Breitseiten und Ultimates 650 m; quadratische Dämpfung bis 0 am Rand', () => {
    expect(RANGE_M).toEqual({ foot: 90, naval: 650 });
    for (const p of ['foot', 'naval'] as const) {
      expect(distanceGain(0, p)).toBe(1);
      expect(distanceGain(BANK.nearRef[p], p)).toBe(1);
      expect(distanceGain(RANGE_M[p], p)).toBe(0);
      expect(distanceGain(RANGE_M[p] * 2, p)).toBe(0);
      // quadratisch: auf halbem Weg zwischen Nahbereich und Rand ein Viertel
      const mid = (RANGE_M[p] + BANK.nearRef[p]) / 2;
      expect(distanceGain(mid, p)).toBeCloseTo(0.25, 6);
      let last = 2;
      for (let d = 0; d <= RANGE_M[p]; d += RANGE_M[p] / 40) { const g = distanceGain(d, p); expect(g).toBeLessThanOrEqual(last); last = g; }
    }
    // leise Klänge (Schritte) mit halber Reichweite
    expect(distanceGain(50, 'foot', 0.5)).toBe(0);
    expect(distanceGain(30, 'foot')).toBeGreaterThan(distanceGain(30, 'foot', 0.5));
  });

  it('Luftdämpfung: Tiefpass sinkt mit dem Abstand – ferne Schockwellen grollen tief (650 m ≈ 320 Hz)', () => {
    expect(airCutoffHz(0, 'naval')).toBeCloseTo(BANK.airMaxHz, 3);
    expect(airCutoffHz(650, 'naval')).toBeCloseTo(BANK.airMinHz.naval, 3);
    expect(airCutoffHz(90, 'foot')).toBeCloseTo(BANK.airMinHz.foot, 3);
    expect(airCutoffHz(600, 'naval')).toBeLessThan(500);
    expect(airCutoffHz(300, 'naval')).toBeLessThan(airCutoffHz(100, 'naval'));
  });

  it('Panorama aus der Kamera-Richtung, Laufzeit des Schalls nur über See und erst ab 60 m', () => {
    // Blick nach +z: rechts ist −x (Rechts-Vektor = (−fz, fx))
    expect(panFor(-10, 0, 0, 1)).toBeGreaterThan(0.8);
    expect(panFor(10, 0, 0, 1)).toBeLessThan(-0.8);
    expect(panFor(0, 10, 0, 1)).toBeCloseTo(0, 6);
    expect(panFor(0.1, 0.1, 0, 1)).toBe(0);
    expect(travelDelay(500, 'foot')).toBe(0);
    expect(travelDelay(50, 'naval')).toBe(0);
    expect(travelDelay(343, 'naval')).toBeCloseTo(1, 6);
    expect(travelDelay(5000, 'naval')).toBe(BANK.delayMax);
  });
});

describe('Ober-/Unterdeck, Sidechain, organische Variation', () => {
  it('Unterdeck: sanfter Tiefpass ~950 Hz auf den Außenklang, oben offen', () => {
    expect(BANK.deckHz).toBe(950);
    expect(deckCutoffHz(0)).toBe(BANK.openHz);
    expect(deckCutoffHz(1)).toBeCloseTo(950, 6);
    expect(deckCutoffHz(0.5)).toBeLessThan(BANK.openHz);
    expect(deckCutoffHz(0.5)).toBeGreaterThan(950);
    expect(BANK.deckQ).toBeLessThan(0.71);
  });

  it('Sidechain: −22 dB in 15 ms; Totenstille am Apex 55 ms (Takt 3), Manga-Tusche 200 – 250 ms', () => {
    expect(BANK.duckDb).toBe(-22);
    expect(BANK.duckAttackMs).toBe(15);
    expect(dbToGain(BANK.duckDb)).toBeCloseTo(0.0794, 3);
    const [t0, low, hold, back] = sidechainTimes(10, 220);
    expect(low - t0).toBeCloseTo(0.015, 9);
    expect(hold - low).toBeCloseTo(0.22, 9);
    expect(back).toBeGreaterThan(hold);
    expect(BANK.apexSilenceMs).toBe(55);
    expect(CHARGE_BEATS[2].silenceMs).toBe(BANK.apexSilenceMs);
    for (const id of ['sturmfaust.u', 'erdspalter.u', 'kosmos.u'] as const) {
      const tl = DIRECTOR_TIMELINES[id];
      expect(tl.apexSilenceMs).toBe(55);
      expect(tl.impactMs).toBeGreaterThanOrEqual(MANGA.minMs);
      expect(tl.impactMs).toBeLessThanOrEqual(MANGA.maxMs);
      expect(tl.impactMs).toBe(mangaMs(tl.manga!));
    }
    expect(CHARGE_END).toBeCloseTo(1.05, 9);
  });

  it('organische Variation: Tonhöhe 0,94 – 1,06, Mikro-Pegel ±0,8 dB; Varianten nie zweimal hintereinander', () => {
    const o = { rate: 0, gain: 0 };
    for (let i = 0; i <= 20; i++) {
      organicVariation(i / 20, 1 - i / 20, o);
      expect(o.rate).toBeGreaterThanOrEqual(0.94 - 1e-9);
      expect(o.rate).toBeLessThanOrEqual(1.06 + 1e-9);
      expect(Math.abs(20 * Math.log10(o.gain))).toBeLessThanOrEqual(0.8 + 1e-9);
    }
    expect(organicVariation(0, 0.5, o).rate).toBeCloseTo(0.94, 9);
    expect(organicVariation(1, 0.5, o).rate).toBeCloseTo(1.06, 9);
    let last = -1;
    for (let i = 0; i < 200; i++) { const v = pickVariant(4, last, (i * 0.618) % 1); expect(v).not.toBe(last); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(4); last = v; }
    expect(pickVariant(1, 0, 0.7)).toBe(0);
  });
});

describe('Silent-Mock (Headless ohne Audio-Hardware): Verdrahtung ohne Klang', () => {
  it('ohne Web Audio läuft die Bank stumm weiter, zählt Aufrufe und wirft nie', () => {
    const b = new AudioSampleBank();
    expect(b.ensureContext()).toBeNull();
    expect(b.silent).toBe(true);
    expect(b.stats.mode).toBe('stumm');
    expect(b.play('blade.saber')).toBe(true);
    // 4.9.8a: Sprachaufnahmen sind stillgelegt – nie gespielt, nur gezählt
    expect(b.play('voice.cry_sturmflut')).toBe(true);
    expect(b.stats.voBlocked).toBe(1);
    expect(() => { b.sidechain(0, 55); b.deadSilence(0, 55); b.setInterior(1); b.setMix({ master: 1, music: 1, sfx: 1, ambient: 1, voice: 1 }, true); }).not.toThrow();
    expect(b.stats.plays).toBe(1);
    // 4.9.8a: gezählt unter dem Nachfolger (die alte 4.93-Klinge spielt die ElevenLabs-Aufnahme)
    expect(b.stats.byId['k.swing_light']).toBe(1);
    expect(b.stats.byId['blade.saber']).toBeUndefined();
    expect(b.stats.ducks).toBe(1);
    expect(b.stats.silences).toBe(1);
    expect(b.interior).toBe(1);
    expect(b.stats.interiorChanges).toBe(1);
    // vor dem Hauptmenü: kein Manifest, kein Netz
    return b.ensureManifest().then((m) => expect(m).toBeNull());
  });

  it('die Klang-Engine im Silent-Mock: Hiebe nach Waffe, Schritte nach Untergrund, Ultimate mit Takten, Totenstille und Einschlag', () => {
    bank.ensureContext();
    expect(bank.silent).toBe(true);
    const before = { ...bank.stats.byId };
    const n = (id: string) => (bank.stats.byId[id] ?? 0) - (before[id] ?? 0);
    audio.weapon = 'grossschwert';
    audio.play('swing', 1, { x: 1, z: 1 });
    audio.play('swing', 1, { x: 1, z: 1 }, 'dolch');
    audio.surface = 'holz';
    // 4.9.8a: Schritte erst nach „Welt betreten“
    audio.play('step');
    expect(n('p496.step_wood')).toBe(0);
    audio.enterWorld();
    audio.play('step');
    audio.stopWorld();
    audio.play('boom', 1, { x: 300, z: 0 });
    audio.play('broadside', 1, { x: 300, z: 0 });
    expect(n('k.swing_heavy')).toBe(1);
    expect(n('k.swing_light')).toBe(1);
    expect(n('p496.step_wood')).toBe(1);
    // Kanone und Breitseite: dieselbe Aufnahme (die Breitseite staffelt sie mit Klang dreimal)
    expect(n('s.cannon')).toBe(2);
    const ducks = bank.stats.ducks, sil = bank.stats.silences;
    const tl = DIRECTOR_TIMELINES['kosmos.u'];
    audio.kinoBegin('kosmos.u', { t1: tl.t1, t2: tl.t2, total: tl.total, silenceMs: tl.silenceMs, apexMs: tl.apexSilenceMs }, undefined, false, 1, false);
    audio.kinoImpact('kosmos.u', -1, undefined, false, 1);
    expect(n('ult.beat1')).toBe(1);
    expect(n('ult.subpunch')).toBe(1);
    // 4.9.8a-Fix: Wucht-Schicht statt Klingen-Glocke (kein „Ding-Dong“ beim Ultimate)
    expect(n('k.cutin')).toBe(1);
    expect(n('ult.ring')).toBe(0);
    expect(bank.stats.ducks - ducks).toBe(2);
    expect(bank.stats.silences - sil).toBe(1);
    audio.power('feuer', 1);
    audio.power('licht', 1);
    expect(n('magic.element')).toBe(1);
    // 4.9.8a-Fix: der Licht-Impuls ersetzt den Lichtrunen-Glockenschlag
    expect(n('k.cast_light')).toBe(1);
    expect(n('magic.lightrune')).toBe(0);
  });
});

describe('Vertrag Spiel ↔ Manifest (scripts/audio/build_audio_bank.py)', () => {
  it('Waffen der Klassen und ihre Klänge', () => {
    expect(weaponForStyle('saebel')).toBe('saebel');
    expect(weaponForStyle('langklinge')).toBe('langschwert');
    expect(weaponForStyle('zweihaender')).toBe('grossschwert');
    expect(weaponForStyle('doppel')).toBe('dolch');
    expect(weaponForStyle('sturmfaust')).toBe('faust');
    expect(weaponForStyle('priester')).toBe('licht');
    expect(weaponForStyle('feuer')).toBe('faji');
    expect(classSounds('erdspalter')).toContain('ult.erdspalter');
    expect(classSounds('sturmfaust')).toContain('ult.himmelssturz');
  });

  it.runIf(haveManifest)('jede Klang-Kennung, die das Spiel spielt, steht im Manifest; jede Datei ist da (Ogg, 44,1 kHz Vorbis)', () => {
    const m = manifest();
    expect(m.sampleRate).toBe(44100);
    expect(m.targetLufs).toBe(-14);
    expect(m.truePeakDb).toBe(-1);
    expect(m.codec).toBe('vorbis');
    const used = new Set<string>([...BANK_PRELOAD, ...Object.values(STEP_CUES)]);
    for (const c of Object.values(SFX_CUES)) { used.add(c!.id); if (c!.also) used.add(c!.also); }
    for (const c of Object.values(SWING_CUES)) used.add(c.id);
    for (const st of ['saebel', 'doppel', 'langklinge', 'zweihaender', 'sturmfaust', 'erdspalter', 'feuer', 'priester']) for (const id of classSounds(st)) used.add(id);
    for (const id of ['ult.beat1', 'ult.beat2', 'ult.beat3', 'ult.subpunch', 'ult.ring', 'ult.erdspalter', 'ult.himmelssturz', 'fist.shockwave', 'fist.finisher',
      'ship.mastbreak', 'ship.nail', 'ship.bucket', 'ship.grapple', 'ship.rope', 'amb.gust', 'amb.waves', 'amb.gull', 'amb.hull', 'amb.creak', 'magic.element', 'magic.lightrune']) used.add(id);
    // 4.9.8a: jede Kennung (über ihren Nachfolger) steht im zusammengeführten Manifest, die Datei liegt da
    const all = merged();
    for (const id0 of used) {
      const id = resolveSound(id0);
      if (!id) continue;
      expect(all[id], id0).toBeTruthy();
      for (const f of all[id].files) expect(existsSync(join(AUDIO, f)), f).toBe(true);
    }
    for (const [id, s] of Object.entries(m.sounds)) {
      expect(s.files.length, id).toBeGreaterThan(0);
      expect(['music', 'ambience', 'sfx', 'voice', 'ui']).toContain(s.bus);
      expect(['foot', 'naval']).toContain(s.profile);
      for (const f of s.files) {
        const p = join(AUDIO, f);
        expect(existsSync(p), p).toBe(true);
        expect(readFileSync(p).subarray(0, 4).toString('latin1')).toBe('OggS');
      }
    }
    // Schleifen: Wellen und Rumpf-Grollen – 4.93B-1-Overhaul: der Wind ist KEINE Schleife mehr (Dauer-Rauschen, „Staubsauger“), nur einzelne Böen
    for (const id of ['amb.waves', 'amb.hull']) expect(m.sounds[id].loop, id).toBe(true);
    expect(m.sounds['amb.wind'], 'amb.wind').toBeUndefined();
    expect(m.sounds['amb.gust'].loop).toBe(false);
    // keine Schleife auf Kampf-, Klingen- oder Wind-Klängen
    for (const [id, s] of Object.entries(m.sounds)) if (/^(blade|sabre|fist|ult|amb\.gust|sea)/.test(id)) expect(s.loop, id).toBe(false);
    // Basis-Slots Phase 1 (Klingen & Magie) und die Nahkampf-, See- und Crew-Klänge mit Varianten (organische Variation)
    for (const id of ['blade.saber', 'blade.parry', 'blade.longsword', 'blade.greatsword', 'blade.dagger', 'magic.element', 'magic.lightrune', 'fist.impact', 'ship.cannon', 'ship.nail', 'step.wood', 'step.sand']) {
      expect(m.sounds[id].files.length, id).toBeGreaterThanOrEqual(2);
    }
  });

  it.runIf(haveManifest)('jede Sprachaufnahme aus voiceLines.json ist erzeugt (Held m/w, Crew m/w, Konrad) – Texte aus einer Quelle', () => {
    const m = manifest();
    const data = voiceData as { speakers: Record<string, { voices: Record<string, string> }>; lines: { id: string; speaker: string; text: string }[] };
    expect(VOICE_LINES.length).toBe(data.lines.length);
    for (const l of data.lines) {
      const s = m.sounds[`voice.${l.id}`];
      expect(s, l.id).toBeTruthy();
      expect(s.bus).toBe('voice');
      expect(s.text).toBe(l.text);
      expect([...(s.variantKey ?? [])].sort(), l.id).toEqual(Object.keys(data.speakers[l.speaker].voices).sort());
    }
    // Pflicht-Zeilen des Patches
    const txt = data.lines.map((l) => l.text);
    for (const t of ['Weltenbrecher – Erdspalter!', 'Himmelssturz!', 'Breitseite bereit!', 'Wasser im Unterdeck!', 'Enterhaken los!']) expect(txt).toContain(t);
    expect(data.lines.filter((l) => l.speaker === 'konrad').length).toBe(4);
    expect(String(m.pipeline.voice && (m.pipeline.voice as { engine?: string }).engine)).toBe('kokoro');
  });

  it.runIf(existsSync(join(ROOT, 'scripts', 'audio', 'audio-verify.json')))('Pegelbericht: alle Ogg-Dateien −14 LUFS (±0,5), 0 ms Vorlauf-Stille, 44,1 kHz Vorbis, True Peak ≤ −1 dBTP', () => {
    const rep = JSON.parse(readFileSync(join(ROOT, 'scripts', 'audio', 'audio-verify.json'), 'utf8')) as { summary: { files: number; failed: number }; files: { file: string; ok: boolean; lufs: number; leadMs: number; rate: number; codec: string; truePeak: number }[] };
    const ogg = ['sfx', 'music', 'voice'].flatMap((d) => (existsSync(join(AUDIO, d)) ? readdirSync(join(AUDIO, d)).filter((f) => f.endsWith('.ogg')).map((f) => `${d}/${f}`) : []));
    expect(rep.summary.failed).toBe(0);
    expect(rep.files.map((f) => f.file).sort()).toEqual(ogg.sort());
    for (const f of rep.files) {
      expect(f.ok, f.file).toBe(true);
      expect(Math.abs(f.lufs + 14), f.file).toBeLessThanOrEqual(0.5);
      expect(f.leadMs, f.file).toBeLessThanOrEqual(1);
      expect(f.rate).toBe(44100);
      expect(f.codec).toBe('vorbis');
      expect(f.truePeak, f.file).toBeLessThanOrEqual(-0.95);
    }
    // kompakt: alles zusammen unter 40 MB
    expect(ogg.reduce((a, f) => a + statSync(join(AUDIO, f)).size, 0)).toBeLessThan(40 * 1024 * 1024);
  });

  it('kein Audio-Download vor dem Hauptmenü: das Manifest steht nicht im Vorab-Paket des Service Workers, die Bank lädt erst nach arm()', () => {
    const vite = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    expect(vite).toMatch(/globIgnores: \[[^\]]*'\*\*\/audio\/\*\*'/);
    const game = readFileSync(join(ROOT, 'src', 'core', 'game.ts'), 'utf8');
    const arm = game.indexOf('audio.bank.arm()'), menu = game.indexOf('this.menus.showMain();');
    expect(arm).toBeGreaterThan(menu);
    expect(arm - menu).toBeLessThan(600);
    const b = new AudioSampleBank();
    expect(b.isArmed).toBe(false);
    // es gibt genau einen AudioContext-Besitzer im Spiel: die Bank
    const src = readFileSync(join(ROOT, 'src', 'audio', 'audio.ts'), 'utf8');
    expect(src).not.toMatch(/new AC\(|createPanner\(/);
  });
});
