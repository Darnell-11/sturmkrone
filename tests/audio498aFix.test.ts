// Patch 4.9.8a-Fix – Insel gegen Wasser (Brandung nur an der Wasserlinie), Hochsee-Klangbild an Bord, Gewitter, pfeiffreier Wind mit seltenen Böen,
// UI-Ausklang auf exakt 0, Pegel-Staffelung (Kanonen/Donner ≈ −9 LUFS, Betten ≈ −23 LUFS), stilles Vorwärmen aller Welt-Klänge, keine Glocken
// auf Kampf-Fähigkeiten, kein Regen in Innenräumen, Kanonen-Einschläge an Land ohne Wasser.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BANK, BANK_PRELOAD, MENU_PRELOAD, RETIRED_SOUNDS, bank, resolveSound, type AudioManifest } from '../src/audio/AudioSampleBank';
import { BELL_SOUNDS, SFX_CUES, STEP_CUES, SWING_CUES, classSounds } from '../src/audio/audio';
import { IslandSoundscape, NO_PLACE, SOUNDSCAPE, type SoundPlace } from '../src/audio/islandSoundscape';
import { ANKERGLUECK_AUDIO, ISLAND_AUDIO, coastNearest, type CoastHit } from '../src/data/islandAudio';
import { MOCAP_SFX_PRELOAD } from '../src/data/mocap496b';
import { SABRE_SOUNDS } from '../src/data/sabreForms';
import { BOLT_IN_VIEW, BOLT_LIFE, BOLT_VIEW_HALF, Weather } from '../src/world/weather';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const m498 = JSON.parse(read('public/audio/498a/manifest.json')) as AudioManifest & { patch: string };
const rep = JSON.parse(read('scripts/audio/audio-498a-verify.json')) as {
  fixRemaining: number; fixSpentReal: number;
  clips: Record<string, { sid: string; loop: boolean; lufsI: number; lufsMmax: number; truePeak: number; kbps: number; tailZero?: boolean; group: string }>;
};

const ISL = { id: 'ankerglueck', x: 0, z: 160, r: 200 };
const at = (lx: number, lz: number, onLand: boolean): SoundPlace => ({ ...NO_PLACE, x: ISL.x + lx, y: 1, z: ISL.z + lz, onLand, island: { ...ISL }, hour: 12 });
const AMB = { waves: 1, wind: 0.2, rain: 0, gulls: 0.4, creak: 0, harbor: 1, sailwind: 0, bow: 0 };

/** Punkt an Land (inland) bzw. im Wasser (vor der Küste) mit einem Abstand zur Wasserlinie */
function coastPoint(inland: boolean, dMin: number, dMax: number): [number, number] {
  const P = ANKERGLUECK_AUDIO.coast(), h: CoastHit = { inland: false, d: 0, x: 0, z: 0 };
  for (let z = -330; z <= 330; z += 3) for (let x = -330; x <= 330; x += 3) {
    if (Math.hypot(x, z) > ISL.r + 150) continue;
    coastNearest(P, x, z, h);
    if (h.inland === inland && h.d >= dMin && h.d <= dMax) return [x, z];
  }
  throw new Error(`kein Punkt (${inland ? 'Land' : 'Wasser'}) mit ${dMin} – ${dMax} m Küstenabstand`);
}

function settle(s: IslandSoundscape, p: SoundPlace, sec = 8, a = AMB) {
  for (let t = 0; t < sec; t += 0.1) s.update(0.1, a, p, false, false);
}

describe('Brandung nur an der Wasserlinie (Bug 1 und 2)', () => {
  it('landeinwärts ab 65 m: Strand-Brandung UND Hafen-Bett (Aufnahme mit Wellen) exakt 0', () => {
    const s = new IslandSoundscape();
    const [x, z] = coastPoint(true, 70, 200);
    settle(s, at(x, z, true));
    expect(s.probe.dist).toBeGreaterThan(65);
    expect(s.probe.surf).toBe(0);
    expect(s.probe.harbor).toBe(0);
    expect(s.probe.seaGain).toBeLessThan(0.01);
  });

  it('auf dem Wasser ab 65 m vor der Küste und auf offener See: keine Strand-Brandung, dafür offenes Meer', () => {
    const s = new IslandSoundscape();
    const [x, z] = coastPoint(false, 75, 140);
    settle(s, at(x, z, false));
    expect(s.probe.inland).toBe(false);
    expect(s.probe.dist).toBeGreaterThan(65);
    expect(s.probe.surf).toBe(0);
    expect(s.probe.harbor).toBe(0);
    expect(s.probe.seaGain).toBeGreaterThan(0.99);
    settle(s, { ...NO_PLACE, x: 4000, z: 4000, hour: 12 });
    expect(s.probe.surf).toBe(0);
    expect(s.probe.harbor).toBe(0);
    expect(s.probe.seaGain).toBeGreaterThan(0.99);
    expect(read('src/audio/islandSoundscape.ts')).not.toMatch(/this\.bed\('\w+', 'z\.surf'/);
  });

  it('an der Küste vom Wasser aus: Brandung voll bis 18 m, dazwischen leiser – von Land und von See dieselbe Blende', () => {
    const s = new IslandSoundscape();
    const [x, z] = coastPoint(false, 3, 12);
    settle(s, at(x, z, false));
    expect(s.probe.gain).toBe(1);
    expect(s.probe.surf).toBe(1);
    const [mx, mz] = coastPoint(false, 38, 46);
    settle(s, at(mx, mz, false));
    expect(s.probe.surf).toBeGreaterThan(0.05);
    expect(s.probe.surf).toBeLessThan(0.7);
    // offenes Meer nahe der Küste gedämpft (die Brandung übernimmt)
    settle(s, at(x, z, false));
    expect(s.probe.seaGain).toBeCloseTo(1 - SOUNDSCAPE.seaNearCoast, 2);
  });

  it('die Seewelt meldet die Insel bis r + 160 m (Küste vom Wasser aus); das Hafen-Bett hängt an der Küstenblende', () => {
    const sw = read('src/world/seaWorld.ts');
    expect(sw).toMatch(/if \(best && bd < 160\)/);
    expect(read('src/audio/islandSoundscape.ts')).toMatch(/const harbor = \(a\.harbor \?\? 0\) \* cg;/);
  });
});

describe('Hochsee-Klangbild an Bord (Bug 2)', () => {
  it('Bugwelle nach Fahrt (Pegel und Helligkeit), Wind in den Segeln, Holz knarrt; an Land schweigt es', () => {
    const s = new IslandSoundscape();
    const sea = { ...NO_PLACE, x: 4000, z: 4000, hour: 12 };
    settle(s, sea, 4, { ...AMB, bow: 0.2, sailwind: 0.3, creak: 0.5 });
    const slow = { bow: s.probe.bow, hz: s.probe.bowHz, sail: s.probe.sail };
    settle(s, sea, 4, { ...AMB, bow: 1, sailwind: 0.9, creak: 0.9 });
    expect(s.probe.bow).toBeGreaterThan(slow.bow * 3);
    expect(s.probe.bowHz).toBeGreaterThan(slow.hz * 3);
    expect(s.probe.sail).toBeGreaterThan(slow.sail);
    expect(s.probe.bow).toBeGreaterThan(0.8);
    const [x, z] = coastPoint(true, 70, 200);
    settle(s, at(x, z, true), 8, { ...AMB, bow: 1, sailwind: 1 });
    expect(s.probe.bow).toBeLessThan(0.01);
    expect(s.probe.sail).toBeLessThan(0.01);
    const sc = read('src/audio/islandSoundscape.ts');
    for (const id of ['s.sea', 's.bow', 's.sailwind', 's.creak']) expect(sc).toContain(`'${id}'`);
    for (const id of ['s.sea', 's.bow', 's.sailwind']) expect(m498.sounds[id].loop, id).toBe(true);
  });
});

describe('Wind ohne Pfeifen, seltene Böen (Bug 4)', () => {
  it('Grundbett w.wind_deep; Böen nur bei Wind, mit 12 – 30 s Pause, Tonhöhe 0,8 – 1,2', () => {
    expect(SOUNDSCAPE.gustEvery).toEqual([12, 30]);
    expect(SOUNDSCAPE.gustRate).toEqual([0.8, 1.2]);
    expect(RETIRED_SOUNDS['w.wind_storm']).toBe('w.wind_deep');
    expect(m498.sounds['w.wind_storm']).toBeUndefined();
    bank.ensureContext();
    const sea = { ...NO_PLACE, x: 4000, z: 4000, hour: 12 };
    const calm = new IslandSoundscape();
    settle(calm, sea, 120, { ...AMB, wind: 0.2 });
    expect(calm.stats.gusts).toBe(0);
    const storm = new IslandSoundscape();
    settle(storm, sea, 300, { ...AMB, wind: 1 });
    // 300 s mit Pausen von 12 – 30 s: höchstens 25, mindestens 9 Böen
    expect(storm.stats.gusts).toBeGreaterThanOrEqual(9);
    expect(storm.stats.gusts).toBeLessThanOrEqual(25);
  });
});

describe('Gewitter (Bug 3)', () => {
  it('Blitze fallen meist ins Bild, leben mit Nachblitzen länger; Donner auf dem Effekt-Bus', () => {
    expect(BOLT_IN_VIEW).toBeGreaterThanOrEqual(0.7);
    expect(BOLT_VIEW_HALF).toBeLessThanOrEqual((45 * Math.PI) / 180);
    expect(BOLT_LIFE).toBeGreaterThan(0.5);
    const scene = new Scene(), w = new Weather(scene);
    w.auto = false;
    const cam = new PerspectiveCamera();
    cam.position.set(0, 2, 0);
    cam.lookAt(100, 2, 0);
    cam.updateMatrixWorld(true);
    w.render(1, cam);
    const focus = new Vector3();
    let inView = 0;
    const bolt = scene.children.find((c) => (c as { material?: { blending?: number } }).material?.blending === 2)!;
    for (let i = 0; i < 200; i++) {
      (w as unknown as { strike(f: Vector3): void }).strike(focus);
      const pos = (bolt as unknown as { geometry: { getAttribute(n: string): { getX(i: number): number; getZ(i: number): number } } }).geometry.getAttribute('position');
      const ang = Math.atan2(pos.getZ(0), pos.getX(0));
      if (Math.abs(ang) <= BOLT_VIEW_HALF + 0.02) inView++;
    }
    expect(w.bolts).toBe(200);
    expect(inView / 200).toBeGreaterThan(0.65);
    expect(m498.sounds['w.thunder'].bus).toBe('sfx');
    expect(m498.sounds['w.strike'].bus).toBe('sfx');
    const au = read('src/audio/audio.ts');
    expect(au).toMatch(/bank\.playWhenReady\('w\.thunder', o, 1500\)/);
  });
});

describe('Kein Regen in Innenräumen', () => {
  it('Innenraum-Anteil ≥ 0,98: 0 Tropfen; dazwischen weniger; draußen voll', () => {
    const scene = new Scene(), w = new Weather(scene);
    w.auto = false;
    w.setMaxDrops(6000);
    w.setWeather('sturm', true);
    const cam = new PerspectiveCamera();
    w.render(1, cam);
    const out = w.dropsDrawn;
    expect(out).toBeGreaterThan(1000);
    w.indoor = 0.5;
    w.render(1.1, cam);
    expect(w.dropsDrawn).toBeLessThan(out * 0.6);
    w.indoor = 1;
    w.render(1.2, cam);
    expect(w.dropsDrawn).toBe(0);
    expect(scene.children.filter((c) => c.visible && c.renderOrder === 6)).toHaveLength(0);
    expect(read('src/world/seaWorld.ts')).toMatch(/env\.weather\.indoor = this\.mode === 'foot' && !inMenu \? \(this\.deckGround\?\.inCabin \? 1 : Math\.max\(this\.roomK\.value, lowK\)\) : 0;/);
  });
});

describe('Kanonen auf Land: kein Wasser (Bug 1)', () => {
  it('jede Kugel prüft Boden, Dach und Steg VOR der Wasserhöhe; an Land Erde/Stein, auf Stegen Holz', () => {
    const nv = read('src/naval/naval.ts');
    // Darstellungs-Kugeln (Mitspieler-Salven) zuerst Land, dann Wasser
    expect(nv).toMatch(/if \(b\.fake\) \{[\s\S]{0,200}?if \(b\.life > 0 && this\.landImpact\(p\)\) b\.life = 0;\s*if \(b\.life > 0 && p\.y < this\.env\.heightAt\(p\.x, p\.z\)\) \{\s*b\.life = 0;\s*audio\.play\('splash', 0\.8, p\);/);
    expect(nv).toMatch(/if \(b\.life > 0 && this\.landImpact\(p\)\) b\.life = 0;\s*if \(b\.life > 0 && p\.y < this\.env\.heightAt\(p\.x, p\.z\)\) \{\s*b\.life = 0;\s*audio\.play\('splash', 0\.9, p\);/);
    expect(nv).toMatch(/private landImpact\(p: Vector3\): boolean \{[\s\S]*?audio\.play\('landhit', 1, p\)/);
    expect(nv).toMatch(/private landImpact[\s\S]*?audio\.play\('woodImpact', 0\.9, p\)/);
    expect(SFX_CUES.landhit.id).toBe('s.landhit');
    expect(m498.sounds['s.landhit']).toBeTruthy();
  });
});

describe('Keine Glocken auf Kampf-Fähigkeiten (Bug 6)', () => {
  it('kein Kampf-Auslöser, keine Klinge und keine Klasse führt auf eine glockige Aufnahme – auch nicht über alte Kennungen', () => {
    const bells = new Set(BELL_SOUNDS);
    const bad: string[] = [];
    for (const [n, c] of Object.entries(SFX_CUES)) {
      if (n === 'bell') continue; // Hafen-/Ereignisglocke der Welt (Alarm, Rat, Aufträge) – nie im Kampf
      for (const id of [c.id, c.also].filter(Boolean) as string[]) if (bells.has(id) || bells.has(resolveSound(id) ?? '')) bad.push(`${n}: ${id}`);
    }
    for (const [n, c] of Object.entries(SWING_CUES)) if (bells.has(resolveSound(c.id) ?? '')) bad.push(`swing ${n}`);
    for (const st of ['saebel', 'doppel', 'langklinge', 'zweihaender', 'sturmfaust', 'erdspalter', 'feuer', 'eis', 'priester']) {
      for (const id of classSounds(st)) if (bells.has(resolveSound(id) ?? '')) bad.push(`${st}: ${id}`);
    }
    expect(bad).toEqual([]);
    expect(SFX_CUES.cutin.id).toBe('k.cutin');
    expect(SFX_CUES.impactCrack.also).toBe('k.cutin');
    for (const n of ['sunChoir', 'moonChime', 'choirBell'] as const) expect(SFX_CUES[n].id).toBe('k.cast_light');
    expect(RETIRED_SOUNDS['ult.ring']).toBe('k.cutin');
    expect(RETIRED_SOUNDS['magic.lightrune']).toBe('k.cast_light');
    // im Quelltext spielt niemand mehr die Glocken direkt
    const au = read('src/audio/audio.ts');
    expect(au).not.toMatch(/(play|put)\('(ult\.ring|magic\.lightrune|sabre_ult_slash_burst)'/);
    // 4.9.8c-7: die Truppenbefehle (Horn beim Befehl) sind mit der Crew entfernt
    expect(read('src/core/game.ts')).not.toMatch(/orderTroops/);
  });
});

describe('Stilles Vorwärmen nach „Welt betreten“ (Bug 5)', () => {
  it('jeder Welt-Klang (Effekte, Klingen, Schritte, Betten, Punktquellen, alle 4.9.8a-Kennungen) wird vorgewärmt; das Menü lädt nur Klicks', () => {
    const warm = new Set([...BANK_PRELOAD, ...MOCAP_SFX_PRELOAD].map((id) => resolveSound(id)));
    const need = new Set<string>();
    for (const c of Object.values(SFX_CUES)) { need.add(c.id); if (c.also) need.add(c.also); }
    for (const c of Object.values(SWING_CUES)) need.add(c.id);
    for (const id of Object.values(STEP_CUES)) need.add(id);
    for (const man of Object.values(ISLAND_AUDIO)) {
      for (const e of man.emitters) need.add(e.sound);
      for (const r of man.rooms) if (r.bed) need.add(r.bed);
      need.add(man.day.sound); need.add(man.night.sound);
    }
    for (const id of Object.keys(m498.sounds)) need.add(id);
    for (const id of ['amb.hull', 'w.gust', 's.sea', 's.bow', 's.sailwind', 'w.wind_deep']) need.add(id);
    const missing = [...need].map((id) => resolveSound(id)).filter((id): id is string => !!id && !SABRE_SOUNDS.includes(id) && !warm.has(id));
    expect(missing).toEqual([]);
    for (const id of MENU_PRELOAD) expect(id.startsWith('u.'), id).toBe(true);
    expect(BANK_PRELOAD).not.toContain('w.wind_storm');
    // Schleifen starten erst mit entschlüsseltem Puffer (kein stummer Versuch)
    expect(read('src/audio/islandSoundscape.ts')).toMatch(/if \(!bank\.ready\(id\)\) \{ void bank\.load\(id\); return null; \}/);
  });
});

describe('Mastering 4.9.8a-Fix (Bug 5)', () => {
  const clips = Object.entries(rep.clips);
  it('UI-Klicks enden in exakter Stille (−∞ dB), alle UI-Dateien', () => {
    const ui = clips.filter(([, c]) => c.sid.startsWith('u.'));
    expect(ui.length).toBeGreaterThan(10);
    for (const [n, c] of ui) expect(c.tailZero, n).toBe(true);
  });

  it('Pegel-Staffelung: Kanonen/Blitz/Donner ≈ −9 LUFS, Betten ≈ −23 LUFS, Abstand ≥ 12 LU; Kanonen stereo 128 kbps', () => {
    const heavy = clips.filter(([, c]) => ['s.cannon', 'w.thunder', 'w.strike'].includes(c.sid));
    expect(heavy.length).toBe(8);
    for (const [n, c] of heavy) {
      expect(c.lufsMmax, n).toBeGreaterThanOrEqual(-10.5);
      expect(c.truePeak, n).toBeLessThanOrEqual(-1);
    }
    for (const [n, c] of clips.filter(([, c]) => c.sid === 's.cannon')) expect(c.kbps, n).toBe(128);
    const beds = clips.filter(([, c]) => ['w.wind_deep', 's.sea', 's.bow', 's.sailwind', 'z.surf', 'z.night', 'z.day', 'w.rain_soft'].includes(c.sid));
    for (const [n, c] of beds) {
      expect(c.lufsI, n).toBeLessThanOrEqual(-21.5);
      expect(c.lufsI, n).toBeGreaterThanOrEqual(-25.5);
    }
    const loudBed = Math.max(...beds.map(([, c]) => c.lufsI)), softHeavy = Math.min(...heavy.map(([, c]) => c.lufsMmax));
    expect(softHeavy - loudBed).toBeGreaterThanOrEqual(12);
    // der Bank-Begrenzer fängt nur Übersteuerung (−2 dB, 20:1, ohne Knie) – kein Glattbügeln schwerer Treffer mehr
    expect(BANK.limiter).toMatchObject({ threshold: -2, knee: 0, ratio: 20 });
    expect(m498.patch).toBe('4.9.8a-fix');
  });

  it('Credits: der Fix blieb unter 1 500, über 4 000 frei', () => {
    expect(rep.fixSpentReal).toBeLessThanOrEqual(1500);
    expect(rep.fixRemaining).toBeGreaterThan(4000);
  });
});
