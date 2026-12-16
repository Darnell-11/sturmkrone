// Patch 4.9.8a – AAA-3D-Audio und datengesteuertes Insel-Klangbild: Küstenblende landeinwärts, offene See, Innenraum-Dämpfung, Deckel von
// 20 Raumklängen mit Vorrang, Varianten-Rotation, Hauptmenü räumt alles ab, keine Sprachaufnahme und keine Synthese, keine Ladung alter Dateien,
// Klangdateien (ElevenLabs) gemastert und im Budget.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUDIO_SCOPE, AudioSampleBank, BANK, BANK_PRELOAD, MENU_PRELOAD, RETIRED_SOUNDS, SOUND_COOLDOWN_MS, bank, dbToGain, organicVariation, resolveSound, roomCutoffHz, scopeOfSound,
  type AudioManifest,
} from '../src/audio/AudioSampleBank';
import { SFX_CUES, STEP_CUES, SWING_CUES, THUNDER, audio, classSounds } from '../src/audio/audio';
import { IslandSoundscape, NO_PLACE, SOUNDSCAPE, type SoundPlace } from '../src/audio/islandSoundscape';
import { ANKERGLUECK_AUDIO, COAST_FADE, ISLAND_AUDIO, coastCutoff, coastGain, coastNearest, roomAt, type CoastHit } from '../src/data/islandAudio';
import { MOCAP_SFX_PRELOAD } from '../src/data/mocap496b';
import { SABRE_KIT, SABRE_MUSIC, SABRE_SOUNDS } from '../src/data/sabreForms';

const ROOT = join(__dirname, '..');
const AUDIO = join(ROOT, 'public', 'audio');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const json = <T>(p: string): T => JSON.parse(readFileSync(join(AUDIO, p), 'utf8')) as T;
const main = json<AudioManifest>('audio-manifest.json');
const m496 = json<AudioManifest>('496b/manifest.json');
const m498 = json<AudioManifest & { bytes: number; source: string }>('498a/manifest.json');
const m498b = json<AudioManifest>('498b/manifest.json');
const ALL: AudioManifest['sounds'] = { ...main.sounds, ...m496.sounds, ...m498.sounds, ...m498b.sounds };

/** Ankerglück wie im Spiel (Mitte der Insel = Ursprung der Klangbild-Daten) */
const ISL = { id: 'ankerglueck', x: 0, z: 160, r: 200 };
const place = (lx: number, lz: number, o: Partial<SoundPlace> = {}): SoundPlace => ({ ...NO_PLACE, x: ISL.x + lx, y: 1, z: ISL.z + lz, onLand: true, island: { ...ISL }, hour: 12, ...o });
const AMB = { waves: 1, wind: 0.2, rain: 0, gulls: 0.4, creak: 0, harbor: 0, sailwind: 0, bow: 0 };

/** Punkte an Land mit einem bestimmten Abstand zur Wasserlinie (Raster über die Insel) */
function landPoint(dMin: number, dMax: number): [number, number] {
  const P = ANKERGLUECK_AUDIO.coast(), h: CoastHit = { inland: false, d: 0, x: 0, z: 0 };
  for (let z = -190; z <= 190; z += 3) for (let x = -190; x <= 190; x += 3) {
    coastNearest(P, x, z, h);
    if (h.inland && h.d >= dMin && h.d <= dMax) return [x, z];
  }
  throw new Error(`kein Landpunkt mit ${dMin} – ${dMax} m Küstenabstand`);
}

function settle(s: IslandSoundscape, p: SoundPlace, sec = 8, a = AMB) {
  for (let t = 0; t < sec; t += 0.1) s.update(0.1, a, p, false, false);
}

/** Web-Audio-Attrappe mit Panner und Hörer: jeder Knoten nimmt jede Methode und jeden Parameter an */
function fakeCtx() {
  const kinds: string[] = [];
  const param = (): Record<string, unknown> => {
    const p: Record<string, unknown> = { value: 0 };
    for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime']) p[k] = () => p;
    return p;
  };
  const node = (kind: string): unknown => {
    kinds.push(kind);
    const n: Record<string | symbol, unknown> = { connect: (d: unknown) => d, disconnect: () => {}, start: () => {}, stop: () => {}, setPosition: () => {}, setOrientation: () => {} };
    return new Proxy(n, {
      get(t, k) { if (k in t) return t[k]; if (typeof k === 'symbol' || k === 'then') return undefined; t[k] = param(); return t[k]; },
      set(t, k, v) { t[k] = v; return true; },
    });
  };
  const ctx = {
    currentTime: 1, sampleRate: 44100, state: 'running', destination: { maxChannelCount: 2 }, listener: node('AudioListener'),
    createGain: () => node('GainNode'), createDynamicsCompressor: () => node('DynamicsCompressorNode'), createStereoPanner: () => node('StereoPannerNode'),
    createBiquadFilter: () => node('BiquadFilterNode'), createOscillator: () => node('OscillatorNode'), createBufferSource: () => node('AudioBufferSourceNode'),
    createDelay: () => node('DelayNode'), createPanner: () => node('PannerNode'), createWaveShaper: () => node('WaveShaperNode'),
  };
  return { ctx: ctx as unknown as AudioContext, kinds };
}

/** Bank mit Attrappen-Kontext, eigenem Manifest und fertigen Puffern (je Datei wird mitgeschrieben, welche gespielt wurde) */
function liveBank(sounds: AudioManifest['sounds']) {
  const { ctx, kinds } = fakeCtx();
  const b = new AudioSampleBank();
  b.ctx = ctx;
  (b as unknown as { buildGraph(c: AudioContext): void }).buildGraph(ctx);
  b.useManifest({ version: 1, sounds } as unknown as AudioManifest);
  const files: string[] = [];
  const buf = { duration: 3, length: 132300, numberOfChannels: 1 } as unknown as AudioBuffer;
  (b as unknown as { peekFile(f: string): AudioBuffer | null }).peekFile = (f: string) => { files.push(f); return buf; };
  kinds.length = 0;
  return { b, kinds, files };
}
const sfx = (files: string[], o: Partial<AudioManifest['sounds'][string]> = {}) => ({ bus: 'sfx', gainDb: 0, profile: 'foot', loop: false, files, ...o }) as AudioManifest['sounds'][string];

describe('Klangdateien 4.9.8a (ElevenLabs)', () => {
  const rep = JSON.parse(read('scripts/audio/audio-498a-verify.json')) as {
    total: number; budget: number; missing: string[]; remaining: number;
    clips: Record<string, { sid: string; loop: boolean; channels: number; kbps: number; bytes: number; dur: number; leadMs: number; truePeak: number }>;
  };

  it('78 Clips (4.9.8a-Fix: +10), alle Dateien da, zusammen ≤ 2,5 MB; Vorlauf < 15 ms, True Peak ≤ −1 dBTP; Schleifen 6 s mit Überblendung', () => {
    const clips = Object.entries(rep.clips);
    expect(clips).toHaveLength(78);
    expect(rep.missing).toEqual([]);
    expect(rep.total).toBeLessThanOrEqual(2.5 * 1024 * 1024);
    let bytes = 0;
    for (const [name, c] of clips) {
      const f = join(AUDIO, '498a', `${name}.mp3`);
      expect(existsSync(f), f).toBe(true);
      bytes += statSync(f).size;
      expect(c.leadMs, name).toBeLessThan(15);
      expect(c.truePeak, name).toBeLessThanOrEqual(-1);
      // Bitraten: Raumquellen mono 80 kbps (4.9.8a-Fix: harte Einschläge 96), Flächen stereo 96 – 112 kbps, Kanonen 128, Oberfläche 64 kbps
      if (c.channels === 1) expect([64, 80, 96], name).toContain(c.kbps);
      else expect(c.kbps, name).toBeGreaterThanOrEqual(96);
      if (c.sid === 's.cannon') expect(c.kbps, name).toBe(128);
      if (c.loop) expect(c.dur, name).toBeGreaterThanOrEqual(5.5);
    }
    expect(bytes).toBe(rep.total);
    expect(m498.bytes).toBe(rep.total);
    expect(m498.source).toMatch(/ElevenLabs/);
  });

  it('jede Kennung des Manifests hat ihre Dateien; Kanone, Donner, Treffer und Möwen mit Varianten', () => {
    for (const [id, s] of Object.entries(m498.sounds)) {
      expect(s.files.length, id).toBeGreaterThan(0);
      for (const f of s.files) expect(existsSync(join(AUDIO, f)), f).toBe(true);
      expect(['music', 'ambience', 'sfx', 'voice', 'ui']).toContain(s.bus);
    }
    for (const id of ['s.cannon', 'w.thunder', 'k.hit', 'k.parry', 'z.gull', 'z.creak', 'u.coins']) expect(m498.sounds[id].files.length, id).toBeGreaterThanOrEqual(2);
    for (const id of ['z.surf', 'z.fountain', 'z.fire', 'z.tavern', 'z.cathedral', 'z.day', 'z.night', 'w.rain_soft', 'w.rain_heavy', 'w.wind_deep', 's.creak', 's.sea', 's.bow', 's.sailwind']) expect(m498.sounds[id].loop, id).toBe(true);
    // 4.9.8a-Fix: das pfeifende Sturm-Bett ist weg; Böen sind Einzelklänge, Kanonen stereo
    expect(m498.sounds['w.wind_storm']).toBeUndefined();
    expect(m498.sounds['w.gust'].loop).toBe(false);
    expect(m498.sounds['s.cannon'].files).toHaveLength(3);
  });

  it('Mitwirkende nennen ElevenLabs', () => {
    expect(read('src/ui/menus.ts') + read('src/data/credits.ts')).toMatch(/ElevenLabs/);
  });
});

describe('Küstenblende landeinwärts (Ankerglück)', () => {
  it('0 – 18 m voll, bis 65 m leiser und dumpfer (18 kHz → 1,2 kHz), dahinter still – stetig und fallend', () => {
    expect(COAST_FADE).toMatchObject({ full: 18, zero: 65, hzNear: 18000, hzFar: 1200 });
    expect(coastGain(0)).toBe(1);
    expect(coastGain(18)).toBe(1);
    expect(coastGain(65)).toBe(0);
    expect(coastGain(120)).toBe(0);
    expect(coastCutoff(0)).toBe(18000);
    expect(coastCutoff(65)).toBeCloseTo(1200, 0);
    let g = 1, f = 18000;
    for (let d = 0; d <= 80; d += 0.5) {
      expect(coastGain(d)).toBeLessThanOrEqual(g + 1e-9);
      expect(coastCutoff(d)).toBeLessThanOrEqual(f + 1e-6);
      expect(Math.abs(coastGain(d) - g)).toBeLessThan(0.06);
      g = coastGain(d); f = coastCutoff(d);
    }
  });

  it('am Wasser volle Brandung von der Küste, 40 m drinnen leiser, weit drinnen still mit Tag-Bett; auf See volle See', () => {
    const s = new IslandSoundscape();
    const [nx, nz] = landPoint(2, 10);
    settle(s, place(nx, nz));
    expect(s.probe.inland).toBe(true);
    expect(s.probe.gain).toBe(1);
    expect(s.probe.landK).toBeGreaterThan(0.99);
    expect(s.probe.seaGain).toBeLessThan(0.01);
    const [mx, mz] = landPoint(38, 44);
    settle(s, place(mx, mz));
    expect(s.probe.gain).toBeGreaterThan(0.05);
    expect(s.probe.gain).toBeLessThan(0.7);
    expect(s.probe.cutoff).toBeLessThan(9000);
    const [fx, fz] = landPoint(70, 200);
    settle(s, place(fx, fz));
    expect(s.probe.gain).toBe(0);
    // auf offener See (bzw. an Deck): keine Küsten-Suche, die See-Brandung voll
    const q = s.stats.coastQueries;
    settle(s, { ...NO_PLACE, x: 3000, z: 3000, hour: 12 });
    expect(s.stats.coastQueries).toBe(q);
    expect(s.probe.landK).toBeLessThan(0.01);
    expect(s.probe.seaGain).toBeGreaterThan(0.99);
  });

  it('kein Sprung: der Küstenpunkt gleitet (dt gedeckelt), die Küsten-Suche läuft höchstens alle 0,1 s', () => {
    const s = new IslandSoundscape();
    const [ax, az] = landPoint(4, 8);
    settle(s, place(ax, az), 4);
    const d0 = s.probe.dist;
    const q = s.stats.coastQueries;
    // ein riesiger Zeitschritt (Tab zurück) springt nicht: höchstens dtMax
    const [bx, bz] = landPoint(50, 60);
    s.update(5, AMB, place(bx, bz), false, false);
    expect(s.probe.dist - d0).toBeLessThan(55 * (1 - Math.exp(-SOUNDSCAPE.dtMax * SOUNDSCAPE.coastRate)) + 1);
    for (let i = 0; i < 10; i++) s.update(1 / 60, AMB, place(bx, bz), false, false);
    expect(s.stats.coastQueries - q).toBeLessThanOrEqual(3);
  });
});

describe('Innenräume, Punktquellen, Stimmen-Deckel', () => {
  it('Taverne/Kathedrale: Außenklang auf 800 Hz und −14 dB in ≈ 0,4 s; die Kathedrale hat ihr eigenes Bett', () => {
    expect(BANK.roomHz).toBe(800);
    expect(20 * Math.log10(BANK.roomTrim)).toBeCloseTo(-14, 0);
    expect(3 * BANK.roomTau).toBeCloseTo(0.4, 1);
    expect(roomCutoffHz(1)).toBeCloseTo(800, 6);
    expect(roomCutoffHz(0)).toBe(BANK.openHz);
    const tav = ANKERGLUECK_AUDIO.rooms.find((r) => r.id === 'taverne')!;
    const cat = ANKERGLUECK_AUDIO.rooms.find((r) => r.id === 'kathedrale')!;
    expect(roomAt(ANKERGLUECK_AUDIO, tav.x, tav.z)?.id).toBe('taverne');
    expect(cat.bed).toBe('z.cathedral');
    bank.ensureContext();
    const s = new IslandSoundscape();
    settle(s, place(tav.x, tav.z, { inRoom: true }), 1);
    expect(s.probe.room).toBe('taverne');
    expect(bank.room).toBe(1);
    settle(s, place(cat.x, cat.z, { inRoom: true }), 1);
    expect(s.probe.room).toBe('kathedrale');
    settle(s, place(cat.x, cat.z + 60), 1);
    expect(bank.room).toBe(0);
  });

  it('Punktquellen der Insel liegen auf der Insel, ihre Klänge stehen im Manifest; Einzelklänge laufen nur in Hörweite und nie in der Pause', () => {
    for (const man of Object.values(ISLAND_AUDIO)) {
      for (const e of man.emitters) {
        expect(Math.hypot(e.x, e.z), e.id).toBeLessThan(ISL.r + 20);
        expect(ALL[resolveSound(e.sound) ?? ''], `${e.id}: ${e.sound}`).toBeTruthy();
      }
      for (const r of man.rooms) if (r.bed) expect(ALL[r.bed], r.id).toBeTruthy();
      expect(ALL[man.day.sound] && ALL[man.night.sound]).toBeTruthy();
    }
    bank.ensureContext();
    const anvil = ANKERGLUECK_AUDIO.emitters.find((e) => e.id === 'amboss')!;
    const s = new IslandSoundscape();
    const p = place(anvil.x + 3, anvil.z + 3);
    for (let i = 0; i < 100; i++) s.update(0.1, AMB, p, true, false);
    expect(s.stats.oneShots).toBe(0);
    settle(s, p, 10);
    expect(s.timers).toBeGreaterThan(0);
    // 4.9.8b: der Amboss schlägt nicht mehr nach Zufallstakt, sondern genau im Takt der Hammer-Animation des Schmieds (`syncHit`)
    const wx = ISL.x + anvil.x, wz = ISL.z + anvil.z, before = s.stats.oneShots;
    expect(s.syncHit(wx, 2, wz)).toBe(true);
    expect(s.stats.oneShots).toBe(before + 1);
    expect(s.syncHit(wx + 30, 2, wz)).toBe(false);
    // nachts schweigt die Schmiede (Lebens-Pegel Hammer 0, weich überblendet)
    s.life.hammer = 0;
    settle(s, { ...p, hour: 23 }, 30);
    expect(s.syncHit(wx, 2, wz)).toBe(false);
  });

  it('höchstens 20 Raumklänge zugleich: es weicht die älteste Einmal-Stimme mit gleichem oder kleinerem Vorrang; kleiner Vorrang wird abgewiesen', () => {
    expect(BANK.max3d).toBe(20);
    const sounds: AudioManifest['sounds'] = {};
    for (let i = 0; i < 30; i++) sounds[`t${i}`] = sfx([`t${i}.mp3`]);
    const { b } = liveBank(sounds);
    for (let i = 0; i < 30; i++) b.play(`t${i}`, { pos: { x: i, y: 0, z: 5 }, prio: 2, organic: false });
    expect(b.stats.peak3d).toBeLessThanOrEqual(20);
    expect(b.stats.peak3d).toBe(20);
    // alles mit Vorrang 2 belegt: ein Klang mit Vorrang 0 (Schritte anderer) kommt nicht durch
    const capped = b.stats.capped3d;
    expect(b.play('t0', { pos: { x: 0, y: 0, z: 5 }, prio: 0, organic: false, cooldownMs: 0 })).toBe(true);
    expect(b.stats.capped3d).toBe(capped + 1);
  });

  it('Varianten rotieren (nie dieselbe Datei zweimal hintereinander), Tonhöhe ±6 %, Pegel ±0,5 dB', () => {
    const { b, files } = liveBank({ hit: sfx(['a.mp3', 'b.mp3', 'c.mp3']) });
    for (let i = 0; i < 40; i++) b.play('hit', { cooldownMs: 0 });
    expect(files).toHaveLength(40);
    for (let i = 1; i < files.length; i++) expect(files[i]).not.toBe(files[i - 1]);
    expect(new Set(files).size).toBe(3);
    const o = { rate: 1, gain: 1 };
    organicVariation(0, 0, o); expect(o.rate).toBeCloseTo(0.94, 6); expect(o.gain).toBeCloseTo(dbToGain(-BANK.gainVarDb), 6);
    organicVariation(1, 1, o); expect(o.rate).toBeCloseTo(1.06, 6);
    expect(BANK.gainVarDb).toBe(0.5);
    // Treffer-Salven und Möwen haben einen Mindestabstand
    expect(SOUND_COOLDOWN_MS['k.hit']).toBeGreaterThan(0);
    expect(SOUND_COOLDOWN_MS['z.gull']).toBeGreaterThanOrEqual(500);
  });
});

describe('Hauptmenü, Pause, Welt betreten', () => {
  it('Rückkehr ins Hauptmenü: 0 Stimmen der Welt, 0 Zähler; Musik und Oberfläche bleiben', () => {
    const { b } = liveBank({ wave: sfx(['w.mp3'], { bus: 'ambience', loop: true }), click: sfx(['c.mp3'], { bus: 'ui' }), boom: sfx(['b.mp3']) });
    b.start('wave', { vol: 1 });
    b.play('boom', { pos: { x: 4, y: 0, z: 4 } });
    b.play('click');
    b.setRoom(1);
    b.setWorldPaused(true);
    expect(b.stats.voices).toBe(3);
    expect(b.stopWorld()).toBe(2);
    expect(b.stats.voices).toBe(1);
    expect(b.room).toBe(0);
    expect(b.pausedWorld).toBe(false);
    bank.ensureContext();
    const s = new IslandSoundscape();
    const anvil = ANKERGLUECK_AUDIO.emitters.find((e) => e.id === 'amboss')!;
    settle(s, place(anvil.x + 2, anvil.z), 6);
    expect(s.timers).toBeGreaterThan(0);
    s.stop();
    expect(s.timers).toBe(0);
    expect(s.active).toBe(0);
  });

  it('Klänge liegen in eigenen Pool-Bereichen (nie verdrängt): Oberfläche bleibt, die Welt fällt beim Hauptmenü', () => {
    expect(scopeOfSound('u.click')).toBe(AUDIO_SCOPE.ui);
    for (const id of ['z.surf', 'k.hit', 'p496.step_wood', 's.cannon']) expect(scopeOfSound(id)).toBe(AUDIO_SCOPE.world);
    const bs = read('src/audio/AudioSampleBank.ts');
    // kein Klang landet mehr im verdrängbaren Bereich 'lru' (über dem Pool-Budget warf der Pool jeden frisch entschlüsselten Klang sofort hinaus)
    expect(bs).not.toMatch(/scope = 'lru'|scope \?\? 'lru'/);
    expect(bs).toMatch(/stopWorld\(\): number \{[\s\S]*?this\.releaseScope\(AUDIO_SCOPE\.world\);[\s\S]*?return n;/);
    // Schritte erst in der Welt (die Figuren der Titelbühne laufen stumm)
    expect(read('src/audio/audio.ts')).toMatch(/if \(name === 'step' && !this\.worldOn\) return;/);
  });

  it('vor „Welt betreten“ kein Insel-, Wetter- oder Kampfklang: das Menü lädt nur Oberflächen-Klicks, die Welt-Schicht ruht, Blitze schweigen', () => {
    for (const id of MENU_PRELOAD) expect(id.startsWith('u.'), id).toBe(true);
    const game = read('src/core/game.ts');
    expect(game).toMatch(/audio\.bank\.prefetch\(MENU_PRELOAD\)/);
    // die Welt-Ladung steht nur in `worldAudio` (gerufen hinter dem Welt-Ladebildschirm und im Spiel)
    expect(game.match(/prefetch\(\[\.\.\.BANK_PRELOAD/g)).toHaveLength(1);
    expect(game).toMatch(/private worldAudio\(\) \{\s*if \(audio\.inWorld\) return;\s*audio\.enterWorld\(\);\s*audio\.bank\.prefetch\(\[\.\.\.BANK_PRELOAD, \.\.\.MOCAP_SFX_PRELOAD\]\)/);
    expect(game).toMatch(/this\.leavePreGame\(\);\s*\/\/[^\n]*\n\s*this\.worldAudio\(\);/);
    expect(game).toMatch(/quitToMenu\(\) \{[^}]*audio\.stopWorld\(\)/);
    expect(game).not.toMatch(/HARBOR_AMB/);
    // nichts aus der Welt im Menü-Vorladen
    for (const id of MENU_PRELOAD) expect([...BANK_PRELOAD, ...MOCAP_SFX_PRELOAD].filter((x) => !x.startsWith('u.'))).not.toContain(id);
    bank.ensureContext();
    expect(bank.silent).toBe(true);
    audio.stopWorld();
    expect(audio.inWorld).toBe(false);
    const n0 = bank.stats.byId['w.thunder'] ?? 0;
    audio.lightning(10, 10);
    expect(bank.stats.byId['w.thunder'] ?? 0).toBe(n0);
    audio.enterWorld();
    audio.setEars(0, 0, 0);
    const s0 = bank.stats.byId['w.strike'] ?? 0;
    audio.lightning(120, 0);
    audio.lightning(2000, 0);
    expect((bank.stats.byId['w.thunder'] ?? 0) - n0).toBe(2);
    // nur der nahe Blitz kracht
    expect((bank.stats.byId['w.strike'] ?? 0) - s0).toBe(1);
    expect(THUNDER.sound).toBe(343);
    audio.stopWorld();
    expect(audio.inWorld).toBe(false);
  });

  it('ESC-Pause und verborgener Tab senken die Welt klickfrei ab (Zeitkonstanten), die Musik bleibt', () => {
    expect(BANK.pauseTau).toBeGreaterThan(0.02);
    expect(BANK.resumeTau).toBeGreaterThan(0.02);
    const game = read('src/core/game.ts');
    expect(game).toMatch(/pause\(\) \{[^}]*this\.audioPaused = true/);
    expect(game).toMatch(/audio\.setWorldPaused\(this\.audioPaused\)/);
    expect(game).toMatch(/visibilitychange[\s\S]{0,200}this\.pause\(\)/);
    const bs = read('src/audio/AudioSampleBank.ts');
    expect(bs).toMatch(/for \(const n of \[this\.wAmb, this\.wSfx\]\) \{ n\.gain\.cancelScheduledValues\(t\); n\.gain\.setTargetAtTime\(v, t, tau\); \}/);
  });
});

describe('Keine Sprachaufnahmen, keine Synthese, keine alten Dateien', () => {
  it('Sprachzeilen, Kampfrufe, Crew-Rufe und Grüße spielen nichts – Dialoge laufen über Text', () => {
    bank.ensureContext();
    const vo0 = bank.stats.voBlocked, plays0 = bank.stats.plays;
    expect(audio.voiceLine('konrad_training_1')).not.toBe('');
    expect(audio.heroCry('cry_sturmflut')).not.toBe('');
    audio.crewCall('crew_breitseite');
    audio.heroShout('combo', 1);
    expect(audio.npcLine('bodo', 'Moin!')).toBe(false);
    expect(bank.stats.plays).toBe(plays0);
    expect(bank.stats.voBlocked).toBe(vo0);
    // jede Sprach-Kennung ist stillgelegt
    expect(bank.play('voice.konrad_training_1')).toBe(true);
    expect(bank.stats.voBlocked).toBe(vo0 + 1);
    expect(Object.keys(bank.stats.byId).some((k) => k.startsWith('voice.'))).toBe(false);
  });

  it('keine Effekt-Synthese mehr: Oszillatoren nur noch in der prozeduralen Musik; Bank und Insel-Klangbild ohne Oszillator', () => {
    const au = read('src/audio/audio.ts');
    const music = au.indexOf('// ---------- Orchester-Bausteine');
    expect(music).toBeGreaterThan(0);
    const before = au.slice(0, music);
    const flute = before.indexOf('  private flute(');
    expect(before.slice(0, flute)).not.toMatch(/createOscillator|createWaveShaper|noiseBuf\b.*loop = true/);
    for (const f of ['src/audio/AudioSampleBank.ts', 'src/audio/islandSoundscape.ts', 'src/data/islandAudio.ts']) expect(read(f), f).not.toMatch(/createOscillator/);
    expect(existsSync(join(ROOT, 'src/audio/kinoDsp.ts'))).toBe(false);
    expect(au).not.toMatch(/playOrSynth|synth\(|pierceTone|animeVoice|playVoice|thunderVoice/);
    // jeder Effekt der Engine hat eine Aufnahme
    for (const [n, c] of Object.entries(SFX_CUES)) expect(ALL[resolveSound(c.id) ?? ''], `${n}: ${c.id}`).toBeTruthy();
  });

  it('0 Ladungen alter oder stillgelegter Dateien: nichts, was das Spiel spielen kann, führt auf eine abgelöste 4.93-Datei oder eine Sprachaufnahme', () => {
    // 4.9.8b-MemOpt: die abgelösten 4.93-Kennungen sind samt ihren 67 Dateien aus Manifest und Platte entfernt; die 56 Sprachaufnahmen bleiben
    for (const id of Object.keys(RETIRED_SOUNDS)) expect(main.sounds[id], id).toBeUndefined();
    const retiredFiles = new Set<string>();
    for (const [id, s] of Object.entries(main.sounds)) if (id.startsWith('voice.')) for (const f of s.files) retiredFiles.add(f);
    expect(retiredFiles.size).toBe(56);
    const used = new Set<string>([...BANK_PRELOAD, ...MENU_PRELOAD, ...MOCAP_SFX_PRELOAD, ...Object.values(STEP_CUES), ...SABRE_SOUNDS, SABRE_MUSIC]);
    for (const c of Object.values(SFX_CUES)) { used.add(c.id); if (c.also) used.add(c.also); }
    for (const c of Object.values(SWING_CUES)) used.add(c.id);
    for (const st of ['saebel', 'doppel', 'langklinge', 'zweihaender', 'sturmfaust', 'erdspalter', 'feuer', 'eis', 'priester']) for (const id of classSounds(st)) used.add(id);
    for (const man of Object.values(ISLAND_AUDIO)) {
      for (const e of man.emitters) used.add(e.sound);
      for (const r of man.rooms) if (r.bed) used.add(r.bed);
      used.add(man.day.sound); used.add(man.night.sound);
    }
    for (const id of ['z.surf', 'w.wind_deep', 'w.gust', 's.sea', 's.bow', 's.sailwind', 'w.rain_soft', 'w.rain_heavy', 's.creak', 'w.thunder', 'w.strike', 'amb.hull']) used.add(id);
    for (const id0 of used) {
      expect(id0.startsWith('voice.'), id0).toBe(false);
      const id = resolveSound(id0);
      if (!id) continue;
      expect(RETIRED_SOUNDS[id], id).toBeUndefined();
      for (const f of ALL[id]?.files ?? []) expect(retiredFiles.has(f), `${id0} → ${f}`).toBe(false);
    }
    // das Säbel-Kit lädt keine Sprachzeilen mehr
    expect(read('src/world/seaWorld.ts')).not.toMatch(/SABRE_KIT\.voices\.map/);
    expect(SABRE_KIT.voices.length).toBeGreaterThan(0);
    // die Sprachaufnahmen bleiben unangetastet auf der Platte (geschützt)
    for (const f of retiredFiles) expect(existsSync(join(AUDIO, f)), f).toBe(true);
  });
});
