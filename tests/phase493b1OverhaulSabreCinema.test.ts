// 4.93B-1-Overhaul (4.9.3e) – Säbel „Korsaren-Sturmflut“: Staubsauger-Ursachen beseitigt (rauschfreie Klingen, Wind ohne Schleife, kaputter
// Kokoro-Lader), Polyphonie-Schutz, deutsche Anime-Synchro für Finisher, zehn Formen, Konter und Ultimate, Musik-Untermalung, Ganzkörper-
// Biomechanik, Azur-Weiß-Klingenschweif und die „Sturmflut der Hundert Schnitte“ als 5,2-s-Storyboard aus 12 Einstellungen.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DIRECTOR_TIMELINES, MANGA_SEQUENCES, SABRE_CHARGE_BEATS, SABRE_SHOTS, SABRE_ULT, chargeBeatAt, chargeEndOf, mangaMs, sabreGameAfterCharge, sabreGameAfterStrike, sabreShotAt,
} from '../src/graphics/endgameDirector';
import { ULTIMATE_CINEMATICS, UltimateCinematics, cineInStop, cineTiming, makeAnchors, type CineCam } from '../src/graphics/ultimateCinematics';
import { SABRE_ULT_CHARGE, SABRE_ULT_CLICK, SABRE_ULT_CUT_T, SABRE_ULT_DUR, SABRE_ULT_LAG, SABRE_ULT_STRIKE, ULTIMATES } from '../src/data/cataclysms';
import {
  SABRE_COMBO, SABRE_CRY, SABRE_KIT, SABRE_MOTION, SABRE_MUSIC, SABRE_SOUNDS, SABRE_TUNING, SABRE_VOICES, SAEBEL_FORMS, SAEBEL_LIGHT, sabreFormCry, sabreMotionOf,
  strikeCurve, strikeStep,
} from '../src/data/sabreForms';
import { AudioSampleBank, BANK, BLADE_TONE, SYNTH_FALLBACKS, stealIndex } from '../src/audio/AudioSampleBank';
import { KINO_CUES } from '../src/audio/kinoCues';
import { KINO_BLADE } from '../src/audio/kinoDsp';
import { GUST, classSounds } from '../src/audio/audio';
import { TRAIL_DEFAULT, TRAIL_SABRE } from '../src/render/weaponTrail';

const src = (p: string) => readFileSync(`src/${p}`, 'utf8');

/** Attrappe eines AudioContext für die Bank: zählt Knoten und merkt Start/Stopp und Schleifen */
function fakeCtx() {
  const made: { kind: string; loop: boolean; stopAt: number }[] = [];
  const param = () => ({ value: 0, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; }, cancelScheduledValues() { return this; } });
  const node = (kind: string) => {
    const rec = { kind, loop: false, stopAt: -1 };
    made.push(rec);
    return {
      connect() { return this; }, disconnect() {}, gain: param(), pan: param(), frequency: param(), Q: param(), detune: param(), threshold: param(), knee: param(), ratio: param(),
      attack: param(), release: param(), delayTime: param(), playbackRate: param(), curve: null, buffer: null, type: '', onended: null,
      set loop(v: boolean) { rec.loop = v; }, get loop() { return rec.loop; },
      start() {}, stop(t?: number) { rec.stopAt = t ?? 0; },
    };
  };
  const ctx = {
    currentTime: 1, sampleRate: 44100, state: 'running', destination: { maxChannelCount: 2 },
    createGain: () => node('GainNode'), createDynamicsCompressor: () => node('DynamicsCompressorNode'), createStereoPanner: () => node('StereoPannerNode'),
    createBiquadFilter: () => node('BiquadFilterNode'), createOscillator: () => node('OscillatorNode'), createBufferSource: () => node('AudioBufferSourceNode'),
    createDelay: () => node('DelayNode'),
  };
  return { ctx: ctx as unknown as AudioContext, made };
}

function liveBank() {
  const { ctx, made } = fakeCtx();
  const b = new AudioSampleBank();
  b.ctx = ctx;
  (b as unknown as { buildGraph(c: AudioContext): void }).buildGraph(ctx);
  made.length = 0;
  return { b, made, ctx };
}

describe('5,2-s-Storyboard „Sturmflut der Hundert Schnitte“', () => {
  it('12 lückenlose Einstellungen in drei Akten (0 – 1,65 – 3,45 – 5,2 s), vier wechselnde Kamerawinkel für die sieben Schnitte', () => {
    expect(SABRE_SHOTS).toHaveLength(12);
    expect(SABRE_SHOTS[0].from).toBe(0);
    expect(SABRE_SHOTS[11].to).toBeCloseTo(SABRE_ULT.total, 6);
    expect(SABRE_ULT.total).toBe(5.2);
    for (let i = 1; i < 12; i++) expect(SABRE_SHOTS[i].from).toBeCloseTo(SABRE_SHOTS[i - 1].to, 6);
    expect(SABRE_SHOTS.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(SABRE_SHOTS.filter((s) => s.act === 0).at(-1)!.to).toBeCloseTo(1.65, 6);
    expect(SABRE_SHOTS.filter((s) => s.act === 1).at(-1)!.to).toBeCloseTo(SABRE_ULT.strike, 6);
    // Einstellungen 5 – 9: alle sieben Schnitte, vier Winkel
    const cutShots = SABRE_SHOTS.filter((s) => s.angle);
    expect(cutShots.map((s) => s.n)).toEqual([5, 6, 7, 8, 9]);
    expect(new Set(cutShots.map((s) => s.angle))).toEqual(new Set(['bladePass', 'birdEye', 'lowSky', 'diagTrack']));
    expect(cutShots.flatMap((s) => s.cuts ?? [])).toEqual([0, 1, 2, 3, 4, 5, 6]);
    for (const sh of cutShots) for (const i of sh.cuts!) { expect(SABRE_ULT.cuts[i]).toBeGreaterThanOrEqual(sh.from); expect(SABRE_ULT.cuts[i]).toBeLessThan(sh.to); }
    expect(sabreShotAt(0.3).id).toBe('heroLow');
    expect(sabreShotAt(1.3).id).toBe('tsubaZoom');
    expect(sabreShotAt(3.3).id).toBe('gridHold');
    expect(sabreShotAt(4.5).id).toBe('slowLand');
  });

  it('Akt I: Takte 0,55 / 1,10 / 1,65 s, 140 ms Totenstille vor dem Blitz-Antritt, Daumen-Klick davor', () => {
    expect(SABRE_CHARGE_BEATS.map((b) => b.to)).toEqual([0.55, 1.1, 1.65]);
    expect(chargeEndOf(SABRE_CHARGE_BEATS)).toBe(1.65);
    expect(SABRE_CHARGE_BEATS[1].orbitDeg).toBe(180);
    expect(SABRE_CHARGE_BEATS[2].silenceMs).toBe(140);
    expect(SABRE_ULT.silence[1] - SABRE_ULT.silence[0]).toBeCloseTo(0.14, 6);
    expect(SABRE_ULT.silence[1]).toBeCloseTo(SABRE_ULT.vanish, 6);
    expect(SABRE_ULT.drawClick).toBeGreaterThan(1.1);
    expect(SABRE_ULT.drawClick).toBeLessThan(SABRE_ULT.silence[0]);
    expect(chargeBeatAt(0.6, SABRE_CHARGE_BEATS)).toBe(1);
    expect(chargeBeatAt(1.2, SABRE_CHARGE_BEATS)).toBe(2);
    expect(chargeBeatAt(1.7, SABRE_CHARGE_BEATS)).toBe(-1);
    const tl = DIRECTOR_TIMELINES['saebel.u'];
    expect(tl.t1).toBe(1.65);
    expect(tl.t2).toBe(SABRE_ULT.strike);
    expect(tl.total).toBe(5.2);
    expect(tl.apexSilenceMs).toBe(140);
  });

  it('Akt II: Schnitte mit 0,045 s Mikro-Hit-Stop bei 0,02× – die Engine trifft genau auf den Schnitten der Regie', () => {
    expect(SABRE_ULT.microStop).toBe(0.045);
    expect(SABRE_ULT.microScale).toBe(0.02);
    for (const c of SABRE_ULT.cuts) { expect(c).toBeGreaterThanOrEqual(1.85); expect(c).toBeLessThan(3.15); }
    // Spielzeit nach Akt I: jeder Schnitt kostet 0,045 × 0,98 s
    expect(sabreGameAfterCharge(SABRE_ULT.cuts[0])).toBeCloseTo(SABRE_ULT.cuts[0] - 1.65, 6);
    expect(sabreGameAfterCharge(SABRE_ULT.cuts[3])).toBeCloseTo(SABRE_ULT.cuts[3] - 1.65 - 3 * 0.045 * 0.98, 6);
    expect(sabreGameAfterCharge(SABRE_ULT.strike)).toBeCloseTo(1.8 - 7 * 0.045 * 0.98, 6);
    expect(SABRE_ULT_CUT_T).toHaveLength(7);
    for (let i = 0; i < 7; i++) expect(SABRE_ULT_CUT_T[i]).toBeCloseTo(sabreGameAfterCharge(SABRE_ULT.cuts[i]), 3);
    expect(SABRE_ULT_STRIKE + SABRE_ULT_LAG).toBeCloseTo(sabreGameAfterCharge(SABRE_ULT.strike), 3);
    // die Regie: im Stopp das Zeitmaß 0,02, sonst Echtzeit (die Stopps zahlen die Spielzeit genau zurück)
    const def = ULTIMATE_CINEMATICS.sevenSeas;
    const tm = cineTiming(def, ULTIMATES.saebel!.ultimate!);
    expect(tm.s2).toBeCloseTo(1, 2);
    expect(tm.s1).toBeCloseTo(SABRE_ULT_CHARGE / 1.65, 6);
    expect(cineInStop(def, SABRE_ULT.cuts[2] - 1.65 + 0.02)).toBe(true);
    expect(cineInStop(def, SABRE_ULT.cuts[2] - 1.65 + 0.06)).toBe(false);
  });

  it('Akt III: Manga 4 × 90 ms bei 0,02×, Landung in 0,30× Zeitlupe bis zum Klick, 0,65 s Rückstecken, Landung 8,5 m hinter dem Ziel', () => {
    const q = MANGA_SEQUENCES['saebel.u'];
    expect(q.beats.map((b) => b.ms)).toEqual([90, 90, 90, 90]);
    expect(q.beats.map((b) => b.cut)).toEqual(['diagL', 'diagR', 'horiz', 'cross']);
    expect(SABRE_ULT.manga[1] - SABRE_ULT.manga[0]).toBeCloseTo(mangaMs(q) / 1000, 6);
    expect(SABRE_ULT.slow).toBe(0.3);
    expect(SABRE_ULT.sheathDur).toBe(0.65);
    expect(SABRE_ULT.landBehind).toBe(8.5);
    expect(SABRE_ULT_CLICK).toBeCloseTo(0.36 * 0.02 + (SABRE_ULT.click - SABRE_ULT.manga[1]) * 0.3, 4);
    expect(sabreGameAfterStrike(SABRE_ULT.click)).toBeCloseTo(SABRE_ULT_CLICK, 4);
    // die Wunden brechen zur Klick-Zeit auf (verzögerter Treffer der Engine), der Angriff endet danach
    const ult = ULTIMATES.saebel!;
    const wound = ult.hits.find((h) => h.delayTo);
    expect(wound!.delayTo).toBeCloseTo(SABRE_ULT_STRIKE + SABRE_ULT_LAG + SABRE_ULT_CLICK, 4);
    expect(SABRE_ULT_DUR).toBeGreaterThan(SABRE_ULT_STRIKE + SABRE_ULT_LAG + SABRE_ULT_CLICK);
    // die Zeitlupe hält bis zum Klick
    const def = ULTIMATE_CINEMATICS.sevenSeas;
    expect(def.slow3[0]).toBe(0.3);
    expect(def.kino!.slowHold! * def.dur[2] + def.dur[0] + def.dur[1]).toBeCloseTo(SABRE_ULT.click, 3);
  });

  it('Kamera: 42° mit 15° Dutch-Tilt schräg von unten, 36° am Griff, Halb-Profil 46° bei der Landung; Teleobjektiv am Steuerrad', () => {
    const cine = new UltimateCinematics();
    cine.start('sevenSeas', ULTIMATES.saebel!.ultimate!);
    const a = makeAnchors();
    a.yaw = 0; a.feet.y = 0; a.chest.y = 1.3; a.head.y = 1.7; a.hand.y = 1.0; a.hand.x = 0.14; a.hand.z = 0.2;
    a.impact.z = 9; a.impact.y = 0; a.origin.y = 0;
    const cam: CineCam = { px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 50, roll: 0 };
    cine.keyPose(0, 0.5 / 1.65, a, cam);
    expect(cam.fov).toBeCloseTo(42, 0);
    expect(Math.abs(cam.roll)).toBeCloseTo((15 * Math.PI) / 180, 2);
    expect(cam.py).toBeLessThan(a.head.y);
    cine.keyPose(0, 1.64 / 1.65, a, cam);
    expect(cam.fov).toBeCloseTo(36, 0);
    cine.keyPose(2, 0.9, a, cam);
    expect(cam.fov).toBe(46);
    // Akt II am Steuerrad: das Teleobjektiv rückt weit weg und schließt das Sichtfeld (nie unter 24°)
    const near: CineCam = { ...cam };
    cine.keyPose(1, 0.3, a, near);
    a.tele = true; a.scale = 4;
    const far: CineCam = { ...cam };
    cine.keyPose(1, 0.3, a, far);
    const dNear = Math.hypot(near.px - a.impact.x, near.pz - a.impact.z), dFar = Math.hypot(far.px - a.impact.x, far.pz - a.impact.z);
    expect(dFar).toBeGreaterThan(dNear * 4);
    expect(far.fov).toBeLessThan(near.fov * 0.6);
    expect(far.fov).toBeGreaterThanOrEqual(24);
  });

  it('Mitspieler: Verdunkelung, Gitter, Teleport-Blitze, Rückstecken und Detonation – ohne fremde Kamera und ohne Vollbild-Frame', () => {
    const fx = src('world/kinoFx.ts');
    expect(fx).toMatch(/private remoteFlurry[\s\S]*U\.vanish[\s\S]*U\.cuts[\s\S]*U\.grid[\s\S]*tl\.t2[\s\S]*U\.click/);
    const live = src('world/mmoLive.ts');
    expect(live).toMatch(/ch\.iaiReady\(\)/);
    expect(live).toMatch(/U\.diveH/);
    const stage = src('world/remoteActionStage.ts');
    expect(stage).not.toMatch(/impactBeats|impactFor\(/);
  });
});

describe('Staubsauger-Ursachen beseitigt', () => {
  it('rauschfreie Klingen-Rückfälle: nur Oszillatoren, Luftschneide 3 400 → 360 Hz in 85 ms (Hochpass 340 Hz), Sing 2 450 / 4 200 / 6 900 Hz, 85-Hz-Punch', () => {
    expect(BLADE_TONE.whipFrom).toBe(3400); expect(BLADE_TONE.whipTo).toBe(360); expect(BLADE_TONE.whipMs).toBe(85); expect(BLADE_TONE.whipHp).toBe(340);
    expect(BLADE_TONE.sing).toEqual([2450, 4200, 6900]);
    expect(BLADE_TONE.singAttackMs).toBe(14);
    expect(BLADE_TONE.punchHz).toBe(85);
    for (const id of SABRE_SOUNDS) {
      const r = SYNTH_FALLBACKS[id];
      expect(r, id).toBeTruthy();
      for (const l of r.layers) expect(['whip', 'sing', 'punch', 'clink'], id).toContain(l.k);
    }
    expect(SYNTH_FALLBACKS.sabre_combo_1.layers[0]).toMatchObject({ k: 'whip', f0: 3400, f1: 360, dur: 0.085 });
    // die Synthese legt keine einzige Pufferquelle an (kein Rauschen, keine Schleife)
    const { b, made } = liveBank();
    for (const id of SABRE_SOUNDS) b.synth(id, { vol: 1 });
    expect(made.filter((m) => m.kind === 'AudioBufferSourceNode')).toHaveLength(0);
    expect(made.some((m) => m.loop)).toBe(false);
    expect(made.filter((m) => m.kind === 'OscillatorNode').length).toBeGreaterThan(20);
    expect(src('audio/AudioSampleBank.ts')).not.toMatch(/noiseBuf|createBufferSource\(\);\s*src\.buffer = this\.noise/);
  });

  it('Polyphonie-Schutz: höchstens zwei gleiche Einmal-Klänge zugleich, der älteste weicht mit 35 ms Ausblendung', () => {
    expect(BANK.maxPerSound).toBe(2);
    expect(BANK.stealFadeMs).toBe(35);
    expect(stealIndex([0, 0.1], [1, 1], 0.2)).toBe(0);
    expect(stealIndex([0.1], [1], 0.2)).toBe(-1);
    expect(stealIndex([0, 0.1], [0.15, 1], 0.2)).toBe(-1);
    // geplante Klänge zählen erst ab ihrem Start: vier zukünftige Schnitte stehlen sich nicht gegenseitig
    expect(stealIndex([2, 3], [2.5, 3.5], 1)).toBe(-1);
    const { b, made } = liveBank();
    for (let i = 0; i < 5; i++) b.synth('sabre_combo_1', { vol: 1 });
    expect(b.stats.stealFades).toBe(3);
    expect(b.sounding('sabre_combo_1')).toBeLessThanOrEqual(2);
    expect(b.sounding('sabre_combo_1', 1.04)).toBe(2);
    expect(b.stats.peakSame).toBeLessThanOrEqual(2);
    // die gestohlenen Stimmen stoppen 35 ms nach dem Start der neuen
    const stops = made.filter((m) => m.kind === 'OscillatorNode' && m.stopAt > 0 && m.stopAt < 1.1).map((m) => m.stopAt);
    expect(stops.length).toBeGreaterThan(0);
    for (const s of stops) expect(s).toBeCloseTo(1 + 0.035 + 0.002, 3);
  });

  it('Kino-Klangschicht: Klingen-Rezepte rein tonal (kein Rausch-Sog, keine Rausch-Peitsche, kein Gischt-Rauschen)', () => {
    expect(KINO_BLADE.whipFrom).toBe(3400); expect(KINO_BLADE.whipTo).toBe(360); expect(KINO_BLADE.sing).toEqual([2450, 4200, 6900]);
    for (const [id, c] of Object.entries(KINO_CUES)) {
      if (!id.startsWith('saebel.')) { expect(c.tonal, id).toBeFalsy(); continue; }
      expect(c.tonal, id).toBe(true);
      expect(c.chargeGain, id).toBe(0);
      expect(c.whipFrom, id).toBe(3400);
      expect(c.subFrom, id).toBe(85);
      expect(c.after, id).not.toBe('water');
    }
  });

  it('Wind ohne Schleife: einzelne Böen nur bei echtem Wind, im Menü und in der Klassenvorschau still', () => {
    expect(GUST.from).toBeGreaterThan(0.2);
    const au = src('audio/audio.ts');
    expect(au).not.toMatch(/bank\.start\('amb\.wind'/);
    expect(au).not.toMatch(/loopNoise\('bandpass', 700/);
    expect(au).toMatch(/bank\.play\('amb\.gust'/);
    const game = src('core/game.ts');
    expect(game).toMatch(/setAmbience\(\{ waves: 0\.45, wind: 0,/);
  });

  it('Sprachaufnahmen: der Kokoro-Lader schreibt die Weight-Norm-Schlüssel um und prüft streng; der Build bricht bei Nicht-Sprache ab', () => {
    const tts = readFileSync('scripts/audio/voice_tts.py', 'utf8');
    expect(tts).toMatch(/parametrizations\.weight\.original0', '\.weight_g'/);
    expect(tts).toMatch(/parametrizations\.weight\.original1', '\.weight_v'/);
    expect(tts).toMatch(/def speech_check/);
    expect(readFileSync('scripts/audio/build_audio_bank.py', 'utf8')).toMatch(/speech_check\(a, sr\)/);
    expect(readFileSync('scripts/audio/audio_master.py', 'utf8')).toMatch(/def trim_voice_tail/);
  });
});

describe('Deutsche Anime-Synchro und Musik-Untermalung', () => {
  const lines = (JSON.parse(readFileSync('src/data/voiceLines.json', 'utf8')) as { lines: { id: string; speaker: string; text: string }[] }).lines;
  const text = (id: string) => lines.find((l) => l.id === id)?.text;

  it('13 Rufe: Finisher, zehn Formen, Konter, Ultimate – im Wortlaut der Vorgabe', () => {
    expect(SABRE_VOICES).toHaveLength(13);
    expect(text(SABRE_CRY.finisher)).toBe('Durchbruch!');
    expect(text(sabreFormCry(1))).toBe('Erste Form — Kreuzschnitt-Welle!');
    expect(text(sabreFormCry(4))).toBe('Vierte Form — Sturmschritt-Stich!');
    expect(text(sabreFormCry(7))).toBe('Siebte Form — Gezeiten-Parade!');
    expect(text(sabreFormCry(10))).toBe('Zehnte Form — Zehnfach-Korsaren-Tanz!');
    expect(text(SABRE_CRY.counter)).toBe('Zu langsam!');
    expect(text(SABRE_CRY.ult)).toBe('Sturmflut der Hundert Schnitte!');
    for (const id of SABRE_VOICES) expect(lines.find((l) => l.id === id)?.speaker, id).toBe('held');
    // die Klasse und die Vorschau laden alle Rufe und die Musik
    const cs = classSounds('saebel');
    for (const id of SABRE_VOICES) expect(cs).toContain(`voice.${id}`);
    expect(cs).toContain(SABRE_MUSIC);
    expect(SABRE_KIT.voices).toBe(SABRE_VOICES);
    expect(src('world/seaWorld.ts')).toMatch(/if \(scope === 'preview:saebel'\) void audio\.bank\.prefetchNow\(SABRE_KIT_AUDIO, scope\)/);
  });

  const man = existsSync('public/audio/audio-manifest.json') ? JSON.parse(readFileSync('public/audio/audio-manifest.json', 'utf8')) as { sounds: Record<string, { files: string[]; bus: string; loop: boolean; variantKey?: string[] }> } : null;
  it.runIf(!!man)('Manifest: jede Säbel-Stimme als Martin und Victoria, die Musik auf dem Musik-Bus, alles gemastert (−14 LUFS, 0 ms Vorlauf)', () => {
    const verify = JSON.parse(readFileSync('scripts/audio/audio-verify.json', 'utf8')) as { files: { file: string; lufs: number; leadMs: number; ok: boolean }[] };
    const rep = new Map(verify.files.map((f) => [f.file, f]));
    for (const id of SABRE_VOICES) {
      const s = man!.sounds[`voice.${id}`];
      expect(s, id).toBeTruthy();
      expect(s.variantKey, id).toEqual(['m', 'w']);
      for (const f of s.files) { const r = rep.get(f)!; expect(r?.ok, f).toBe(true); expect(Math.abs(r.lufs + 14), f).toBeLessThanOrEqual(0.5); expect(r.leadMs, f).toBeLessThanOrEqual(0.05); }
    }
    const mus = man!.sounds[SABRE_MUSIC];
    expect(mus.bus).toBe('music');
    expect(mus.loop).toBe(false);
    expect(rep.get(mus.files[0])?.ok).toBe(true);
  });

  it('Klang-Choreografie des Ultimates: Musik, Stimme, Daumen-Klick, Stahl-Ton in der Stille, sieben Schnitte, Klick und Wunden', () => {
    const au = src('audio/audio.ts');
    // Musik-Untermalung und Rufe laufen über `startCounted` (gezählt wie `play`, eine Stelle für die Zähler)
    expect(au).toMatch(/bank\.startCounted\(SABRE_MUSIC, mo\)/);
    expect(au).toMatch(/this\.cryVoice = bank\.startCounted\(sid, o\);/);
    expect(au).not.toMatch(/bank\.stats\.byId\[/);
    expect(au).toMatch(/bank\.pierceTone\(at3/);
    expect(au).toMatch(/'sabre_draw', \{ at: pos, profile, when: t0 \+ SABRE_ULT\.drawClick/);
    expect(au).toMatch(/SABRE_ULT\.cuts\.length/);
    expect(au).toMatch(/'sabre_sheath_click', \{ at: pos, profile, when: t0 \+ SABRE_ULT\.click/);
    expect(au).toMatch(/this\.heroCry\(sabreFormCry\(tl\.slot\)/);
    expect(src('world/seaWorld.ts')).toMatch(/audio\.heroCry\(SABRE_CRY\.counter/);
    expect(src('world/seaWorld.ts')).toMatch(/audio\.heroCry\(SABRE_CRY\.finisher/);
  });
});

describe('Biomechanik, Klingen-Schweif und Trefferwucht', () => {
  it('alle sechs Kombo-Stufen und zehn Formen haben eine Ganzkörper-Bewegung mit Torsion, Knie-Federung und Schritt-Vorstoß', () => {
    for (const m of SAEBEL_LIGHT) expect(sabreMotionOf(m.id), m.id).toBeTruthy();
    for (const f of SAEBEL_FORMS) expect(sabreMotionOf(f.id), f.id).toBeTruthy();
    expect(Object.keys(SABRE_MOTION)).toHaveLength(16);
    for (const [id, m] of Object.entries(SABRE_MOTION)) {
      expect(m.wind, id).toBeLessThan(m.hit);
      // Ausholen gegen den Schlag: die Schulter holt in die Gegenrichtung aus (Torsion)
      expect(Math.sign(m.chest[0]), id).toBe(-Math.sign(m.chest[1]));
      expect(Math.max(m.sink[0], m.sink[1]), id).toBeGreaterThan(0.04);
      expect(m.step, id).toBeGreaterThan(0.05);
    }
  });

  it('Hüllkurve: weich ins Ausholen, beschleunigt in den Schlag, Nachschwung, Rückkehr in die Fechthaltung', () => {
    const w = 0.3, h = 0.5;
    expect(strikeCurve(0, w, h, -0.3, 0.5)).toBeCloseTo(0, 9);
    expect(strikeCurve(w, w, h, -0.3, 0.5)).toBeCloseTo(-0.3, 6);
    expect(strikeCurve(h, w, h, -0.3, 0.5)).toBeCloseTo(0.5, 6);
    // beschleunigt: zur Hälfte des Schlags erst ein Achtel des Wegs
    expect(strikeCurve((w + h) / 2, w, h, 0, 1)).toBeCloseTo(0.125, 6);
    // Nachschwung über den Schlag hinaus, dann zurück
    expect(strikeCurve(h + 0.1, w, h, 0, 1)).toBeGreaterThan(1);
    expect(Math.abs(strikeCurve(1, w, h, 0, 1))).toBeLessThan(1e-6);
    const m = SABRE_MOTION['saebel.l6'];
    expect(strikeStep(m.hit, m)).toBeCloseTo(m.step, 6);
    expect(src('entities/character/rig/characterRig.ts')).toMatch(/private strikeLayer\(\)[\s\S]*I\.hips, AX_Y[\s\S]*I\.chest, AX_Y[\s\S]*I\.spine, AX_X[\s\S]*strikeFwd/);
  });

  it('Treffer: 0,035 – 0,055 s Hit-Stop je Kettenschlag, Metall-Funken und Gischt je Treffer', () => {
    for (const m of SAEBEL_LIGHT) for (const h of m.hits) { expect(h.hitstop, m.id).toBeGreaterThanOrEqual(0.035); expect(h.hitstop, m.id).toBeLessThanOrEqual(0.055); }
    for (const s of SABRE_COMBO) { expect(s.hitStop).toBeGreaterThanOrEqual(SABRE_TUNING.microStop[0]); expect(s.hitStop).toBeLessThanOrEqual(SABRE_TUNING.microStop[1]); }
    expect(SABRE_TUNING.microStop).toEqual([0.035, 0.055]);
    expect(src('world/seaWorld.ts')).toMatch(/isSabreStyle\(this\.foot\?\.fighter\.style\)\) this\.cataclysm\.kino\.sabreHit\(/);
    expect(src('world/kinoFx.ts')).toMatch(/sabreHit\(x: number[\s\S]{0,400}'spark'[\s\S]{0,400}'drop'/);
  });

  it('Klingen-Schweif: hochaufgelöstes Azur-Weiß-Band an Spitze und Schneide, schärfere Kante, gleiches Shader-Programm', () => {
    expect(TRAIL_SABRE.inner).toBeLessThan(TRAIL_DEFAULT.inner);
    expect(TRAIL_SABRE.edge).toBeGreaterThan(TRAIL_DEFAULT.edge);
    expect(TRAIL_SABRE.maxAge).toBeGreaterThan(TRAIL_DEFAULT.maxAge);
    const wt = src('render/weaponTrail.ts');
    expect(wt).toMatch(/const N = 32;/);
    expect(wt).toMatch(/const S = 4;/);
    expect(wt).toMatch(/uniform float uEdge;/);
    expect(src('entities/player/playerFoot.ts')).toMatch(/sabre \? TRAIL_SABRE : undefined/);
  });
});

describe('Bild-Feinschliff und Spielkamera der Vorschau', () => {
  it('stehendes Gitter: sieben schmale Azur-Linien (Funken-Grundform) statt langlebiger 7-Bogen-Netze – auch beim Mitspieler', () => {
    const k = src('world/kinoFx.ts');
    expect(k).toMatch(/gridLine\(cx: number, y: number, cz: number, yaw: number, tilt: number, len: number, w: number, life: number, k: number/);
    expect(k).toMatch(/this\.fx\.emit\('spark'\);/);
    // gleißend nur im Schnitt (0,22 s), danach die Linie bis nach dem Klick
    expect(k).toMatch(/this\.flurryArcs\(c\.cx, cy \+ 1\.3 \* k, c\.cz, yaw, -0\.25, \(i - 3\) \* 0\.32, R \* 0\.8, 0\.22, 0, 1\.6\);\s*\/\/[^\n]*\n\s*this\.gridLine\(c\.cx/);
    expect(k).toMatch(/this\.flurryArcs\(tx, gy \+ 1\.3 \* k, tz, a, -0\.25, \(i - 3\) \* 0\.32, R \* 0\.8, 0\.22, 0, 1\.6\);\s*this\.gridLine\(tx/);
    expect(k).not.toMatch(/R \* 0\.62, \(C - at\) \+ 0\.3/);
    expect(k).not.toMatch(/R \* 0\.8, Math\.max\(0\.3, U\.click - at \+ 0\.25\)\)/);
    // X-Kreuzschnitt: das große Bögen-Netz nur als kurzer Azur-Blitz (in der 0,3×-Zeitlupe stand es sonst als Lichtwand vor der Landung)
    expect(k.match(/R \* 1\.2, 0\.12, 0, 1\.6, 0, 0, true\)/g)?.length).toBe(2);
    expect(k).not.toMatch(/R \* 1\.35, 0\.55/);
    expect(k).toMatch(/PAL_SABRE\.ink, \{ life: 0\.12, sparks: 14, k: 2\.4 \}\);/);
  });

  it('Sturmgrau-Blau: die Licht-Stimmung „sturm“ folgt der Verdunkelung der eigenen und fremden Sturmflut, ohne Sichtweite und Nebelform zu ändern', () => {
    const w = src('world/seaWorld.ts');
    expect(w).toMatch(/private stormGradeFrame\(frameDt: number, inMenu: boolean\)/);
    expect(w).toMatch(/if \(this\.prologueRunning\) \{ if \(this\.stormOwn\) this\.env\.grade\.discHide = 0; this\.stormK = 0; this\.stormOwn = false; return; \}/);
    expect(w).toMatch(/this\.kino\.tl\?\.id === 'saebel\.u' \? Math\.min\(1, this\.darkK \/ 0\.82\)/);
    expect(w).toMatch(/gr\.fogFar = 0; gr\.fogShape = -1;/);
    expect(w).toMatch(/this\.cataclysm\.update\(frameDt \* gameK, frameDt\);\s*\}\s*this\.stormGradeFrame\(frameDt, inMenu\);/);
    // Sonne, Mond und Sterne verschwinden hinter der Front (die Untersicht blickte direkt in den Mond: Bloom-Wolke über dem Gesicht)
    expect(w).toMatch(/gr\.discHide = 2\.5;/);
    expect(src('world/environment.ts')).toMatch(/const hide = 1 - Math\.min\(1, gr\.k \* gr\.discHide\);\s*su\.uSunVis\.value \*= hide; su\.uMoonVis\.value \*= hide; su\.uStars\.value \*= hide;/);
    // auch die Sonnenscheibe (eigenes Netz, Quelle der Lichtstrahlen) verschwindet; kein Wolken-Riss mit Leuchtring, der Himmel kippt rasch
    expect(src('world/environment.ts')).toMatch(/this\.sky\.follow\(camera\.position, pal\.sunDir, pal\.sunVis \* \(1 - greyK \* 0\.95\) \* this\.discVis\);/);
    const cd = src('world/cataclysmDirector.ts');
    expect(cd).toMatch(/if \(c\.kind !== 'sevenSeas'\) this\.rift = Math\.max\(this\.rift, smooth\(u \* 1\.6\)\);/);
    expect(cd).toMatch(/this\.casts\.some\(\(c\) => c\.on && c\.kind !== 'sevenSeas'\) \? 1 : 0;/);
    expect(cd).toMatch(/this\.charge\.on && this\.charge\.kind === 'sevenSeas' \? 12 : 5/);
    const r = src('world/remoteActionStage.ts');
    expect(r).toMatch(/if \(c\.action === 'saebel\.u'\) \{ const s = remoteDark\(near, 1\) \* env; if \(s > storm\) storm = s; \}/);
  });

  it('Kamera über dem Gras: Untersicht, Gitter-Einstellung und Klingen-Vorbeiflug bleiben über 1,25 m', () => {
    const c = src('graphics/ultimateCinematics.ts');
    for (const name of ['cutLow', 'gridHold']) {
      const m = c.match(new RegExp(String.raw`  ${name}: S\(K\('impact', [\d.]+, [\d.-]+, ([\d.]+),[^)]*\), K\('impact', [\d.]+, [\d.-]+, ([\d.]+),`));
      expect(m, name).not.toBeNull();
      expect(+m![1]).toBeGreaterThanOrEqual(1.25);
      expect(+m![2]).toBeGreaterThanOrEqual(1.25);
    }
    // Vorbeiflug knapp außerhalb der Schnitt-Sichel (0,95 R), über dem Gras
    expect(c).toMatch(/K\('impact', 9\.5, a \+ 0\.3, 1\.5, 'impact', 1\.2, 50\), K\('impact', 8\.6, a \+ 0\.72, 1\.35,/);
    // weicher Bewuchs schrumpft direkt an der Kamera weg (gleiches Programm: nur `cameraPosition`)
    expect(src('world/vegetation.ts')).toMatch(/\* smoothstep\(1\.2, 2\.6, skCamD\); \}/);
  });

  it('Klassen-Vorschau an Land: echte Spielkamera (frei laufen, rechte Maustaste dreht, Mausrad zoomt), keine feste Arena-Kamera mehr', () => {
    const w = src('world/seaWorld.ts');
    expect(w).not.toMatch(/landCameraPose/);
    expect(src('data/showcaseArena.ts')).not.toMatch(/landCameraPose|landSide|landUp|landFov/);
    expect(w).toMatch(/if \(!this\.cine\.active && a\.sea\) \{/);
    expect(w).toMatch(/if \(mv\.x \|\| mv\.y \|\| ld\.x \|\| ld\.y\) a\.idleT = 0;/);
    expect(src('core/input/input.ts')).toMatch(/\(e\.buttons & 2\) && \(this\.gameplayActive \|\| this\.arenaLook\)/);
    const g = src('core/game.ts');
    expect(g).toMatch(/this\.input\.arenaLook = true;\s*this\.world\.startArena/);
    expect(g).toMatch(/this\.arenaOn = false; this\.input\.arenaLook = false;/);
    expect(src('ui/classShowcase.ts')).toMatch(/<p class="sc-hint">/);
    expect(src('ui/css/creation.css')).toMatch(/\.showcase\.sea \.sc-hint, html\.touch \.sc-hint \{ display: none; \}/);
  });
});
