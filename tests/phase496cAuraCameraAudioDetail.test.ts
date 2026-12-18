// Patch 4.9.6c Teil 1: Aura und Gewicht (Gangarten, Trägheit, Sprint nur mit gehaltener Ausweich-Taste, aufrechte Lauf-Clips, Stab nicht vor
// dem Gesicht), Kino-Schulterkamera (2,1 – 4,6 m, tiefer, Schritt-Impuls), hörbares Audio (Pfade, Freigabe, Hafen-Schleife, Pegel) und die
// Haar-/Stoff-Feinzeichnung im Figuren-Shader (nur Welt, kein neues Programm).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ActionCombatEngine, createFighter, makeInput, type ActionWorld } from '../src/combat/actionCombatEngine';
import { ACTION_TUNING as T } from '../src/data/actionStyles';
import { MOCAP_GAIT, MOCAP_LOCO_SCALE, MOCAP_SFX, MOCAP_SFX_PRELOAD, mocapGait, mocapLocoFor, mocapLocoScale, mocapNaturalSpeed, mocapStride, strideMax } from '../src/data/mocap496b';
import { CAM_FEEL, CAM_STAGES, FOOT_CAM, ShoulderCamRig } from '../src/graphics/shoulderCamRig';
import { HERO_DETAIL_GATE, HERO_WORLD_MARK, heroDaylight } from '../src/data/lightLook';
import { HOLD_POSE } from '../src/data/characterRig';

const DT = 1 / 60;

/** ebene, leere Welt (keine Ziele) */
const flat: ActionWorld = {
  height: () => 0,
  move: (b, dx, dz) => { b.x += dx; b.z += dz; },
  teleport: (b, x, z) => { b.x = x; b.z = z; return true; },
  targets: () => 0,
  hit: () => 0,
  drag: () => {},
  shoot: () => {},
};

function runner(gait = { walk: 1.7, jog: 2.4, sprint: 5 }) {
  const eng = new ActionCombatEngine(createFighter('foot-496c', 'saebel', 0, 0, 0, 0));
  eng.setGait(gait.walk, gait.jog, gait.sprint);
  const inp = makeInput();
  const step = (n: number) => { for (let i = 0; i < n; i++) eng.step(inp, flat, DT); };
  const speed = () => Math.hypot(eng.f.vx, eng.f.vz);
  return { eng, inp, step, speed, f: eng.f };
}

describe('4.9.6c Aura und Gewicht: Gangarten und Abspieltempo', () => {
  it('Spielgefühl-Bänder (Teil 2): Gehen 1,65 – 1,80, Sprint 4,8 – 5,2 m/s; jeder Lauf-Clip mit eigenen Abspielgrenzen (keine Zeitraffer-Beine)', () => {
    expect(T.walk).toBeGreaterThanOrEqual(1.65); expect(T.walk).toBeLessThanOrEqual(1.8);
    // 4.9.6e-Fix: Gehen 1,7, Joggen 3,8 – 4,1, Sprint 6,0 – 6,4 m/s; Abspieltempo = Tempo ÷ natürliches Tempo (schnellere Schrittfolge statt Gleiten)
    expect(T.sprint).toBeGreaterThanOrEqual(6.0); expect(T.sprint).toBeLessThanOrEqual(6.4);
    expect(T.run).toBeGreaterThanOrEqual(3.8); expect(T.run).toBeLessThanOrEqual(4.1);
    expect(MOCAP_LOCO_SCALE['02_walk']).toEqual([0.92, 1.22]);
    // 4.9.8b-Polish: Joggen und Sprint im natürlicheren Takt (höchstens 1,2 / 1,12), das übrige Tempo trägt der längere Schritt (`MOCAP_STRIDE`)
    expect(MOCAP_LOCO_SCALE['03_jog']).toEqual([0.95, 1.2]);
    expect(MOCAP_LOCO_SCALE['04_sprint']).toEqual([1.0, 1.12]);
    for (const lim of Object.values(MOCAP_LOCO_SCALE)) expect(lim![1]).toBeLessThanOrEqual(1.22);
    expect(MOCAP_GAIT.walk).toEqual([1.7, 1.75]);
    expect(MOCAP_GAIT.jog).toEqual([3.95, 4.05]);
    expect(MOCAP_GAIT.sprint).toEqual([6.2, 6.35]);
    for (const female of [false, true]) {
      for (const scale of [1.05, 1.085, 1.12]) {
        const g = mocapGait(female, scale);
        const ids = [['02_walk', g.walk, MOCAP_GAIT.walk], ['03_jog', g.jog, MOCAP_GAIT.jog], ['04_sprint', g.sprint, MOCAP_GAIT.sprint]] as const;
        for (const [id, v, band] of ids) {
          // Abspieltempo in den Grenzen des Clips; Takt × Schrittweite deckt das Tempo genau (Füße rollen ab, kein Gleiten)
          const n = mocapNaturalSpeed(id, female, scale), lim = MOCAP_LOCO_SCALE[id]!;
          const ts = mocapLocoScale(id, v, female, scale), st = mocapStride(id, v, female, scale);
          expect(ts, `${female ? 'w' : 'm'} ${scale} ${id}`).toBeGreaterThanOrEqual(lim[0] - 1e-9);
          expect(ts, `${female ? 'w' : 'm'} ${scale} ${id}`).toBeLessThanOrEqual(lim[1] + 1e-9);
          expect(st).toBeLessThanOrEqual(strideMax(id) + 1e-9);
          if (v >= n * lim[0]) expect(n * ts * st, `${id} Tempo`).toBeCloseTo(v, 6);
          if (id === '02_walk') expect(st).toBe(1);
          const k = v / n;
          // im Band – außerhalb nur, wenn der Clip am Rand läuft (Füße vor Zahl: kurze Schritte, sehr große Statur)
          if (v < band[0] - 1e-9) expect(k).toBeCloseTo(lim[1] * strideMax(id), 9);
          if (v > band[1] + 1e-9) expect(k).toBeCloseTo(lim[0], 9);
          // die Gangart wählt ihren eigenen Clip (Grenzen zwischen den Gangarten der Figur)
          expect(mocapLocoFor(v, id, g)).toBe(id);
          expect(mocapLocoFor(v, null, g)).toBe(id);
        }
      }
    }
    // Spielfigur (männlich, Weltmaß ≈ 1,085): alle drei Gangarten im Band
    const m = mocapGait(false, 1.085);
    expect(m.walk).toBeCloseTo(1.7, 6);
    expect(m.jog).toBeGreaterThanOrEqual(3.8); expect(m.jog).toBeLessThanOrEqual(4.1);
    expect(m.sprint).toBeGreaterThanOrEqual(6.0); expect(m.sprint).toBeLessThanOrEqual(6.4);
    // spürbare Abstufung: Joggen > 2× Gehen, Sprint > 1,5× Joggen
    expect(m.jog / m.walk).toBeGreaterThan(2); expect(m.sprint / m.jog).toBeGreaterThan(1.5);
    expect(mocapLocoScale('02_walk', m.walk, false, 1.085)).toBeLessThanOrEqual(1.05);
    expect(mocapLocoScale('04_sprint', m.sprint, false, 1.085)).toBeGreaterThanOrEqual(1);
    // Standardfigur im Spiel (Weltmaß 1) und weibliche Grundfigur: alle Gangarten erreichen ihr Band innerhalb der Abspielgrenzen
    for (const female of [false, true]) {
      const d = mocapGait(female, 1);
      expect(d.walk, female ? 'w' : 'm').toBeCloseTo(1.7, 6);
      expect(d.jog, female ? 'w' : 'm').toBeCloseTo(3.95, 6);
      expect(d.sprint, female ? 'w' : 'm').toBeCloseTo(6.2, 6);
      for (const [id, v] of [['02_walk', d.walk], ['03_jog', d.jog], ['04_sprint', d.sprint]] as const) {
        // 4.9.8b-Polish: Takt × Schrittweite = Tempo ÷ natürliches Tempo
        expect(mocapLocoScale(id, v, female, 1) * mocapStride(id, v, female, 1)).toBeCloseTo(v / mocapNaturalSpeed(id, female, 1), 9);
      }
    }
  });

  it('Trägheit (Teil 2): Anlaufen 0,30 s, Anhalten aus jeder Gangart 0,28 s, Sprint loslassen 0,25 s – je linear mit fester Dauer', () => {
    expect(T.accelT).toBeGreaterThanOrEqual(0.25); expect(T.accelT).toBeLessThanOrEqual(0.32);
    expect(T.brakeT).toBeGreaterThanOrEqual(0.25); expect(T.brakeT).toBeLessThanOrEqual(0.32);
    expect(T.gaitDownT).toBeGreaterThanOrEqual(0.2); expect(T.gaitDownT).toBeLessThanOrEqual(0.3);
    const timeTo = (r: ReturnType<typeof runner>, ok: () => boolean) => { for (let i = 1; i <= 90; i++) { r.step(1); if (ok()) return i * DT; } return -1; };
    for (const gait of [0, 1, 2]) {
      const r = runner(), want = [1.7, 2.4, 5][gait];
      r.inp.moveX = 0; r.inp.moveZ = 1; r.inp.mag = 1; r.inp.gait = gait;
      const up = timeTo(r, () => r.speed() >= want * 0.98);
      expect(up, `Anlauf ${gait}`).toBeGreaterThanOrEqual(0.25);
      // 4.9.6e-Fix: aus dem Stand in den Sprint länger (× Wurzel aus Tempo-Sprung ÷ Jogg-Tempo, höchstens `accelMax`)
      expect(up, `Anlauf ${gait}`).toBeLessThanOrEqual(gait === 2 ? T.accelT * T.accelMax + 0.02 : 0.32);
      r.step(30);
      expect(r.speed()).toBeCloseTo(want, 3);
      r.inp.moveZ = 0; r.inp.mag = 0;
      const down = timeTo(r, () => r.speed() < 0.05);
      expect(down, `Anhalten ${gait}`).toBeGreaterThanOrEqual(0.25);
      expect(down, `Anhalten ${gait}`).toBeLessThanOrEqual(0.32);
    }
    // Sprint loslassen: zurück zur Grundgangart (Gehen bzw. Joggen) in ≈ 0,25 s
    for (const base of [0, 1]) {
      const r = runner(), want = [1.7, 2.4][base];
      r.inp.moveX = 1; r.inp.moveZ = 0; r.inp.mag = 1; r.inp.gait = 2;
      r.step(60);
      expect(r.speed()).toBeCloseTo(5, 3);
      r.inp.gait = base;
      const back = timeTo(r, () => r.speed() <= want * 1.02);
      expect(back, `Sprint → ${base}`).toBeGreaterThanOrEqual(0.2);
      expect(back, `Sprint → ${base}`).toBeLessThanOrEqual(0.28);
    }
  });

  it('drei Gangarten über die Eingabe: Gehen ist der Standard, Joggen und Sprint wählt die Gangart-Taste', () => {
    const r = runner();
    r.inp.moveX = 1; r.inp.moveZ = 0; r.inp.mag = 1;
    r.step(60);
    expect(r.speed()).toBeCloseTo(1.7, 2);
    r.inp.gait = 1;
    r.step(60);
    expect(r.speed()).toBeCloseTo(2.4, 2);
    r.inp.gait = 2;
    r.step(60);
    expect(r.speed()).toBeCloseTo(5, 2);
    r.inp.gait = 1;
    r.step(60);
    expect(r.speed()).toBeCloseTo(2.4, 2);
    // halbe Auslenkung (Stick) geht immer, gleich welche Gangart
    r.inp.mag = 0.5; r.inp.moveX = 0.5;
    r.step(60);
    expect(r.speed()).toBeLessThan(1.7);
    // die Spielfigur setzt die Gangart aus der Umschalt-Steuerung (Tastatur), der vollen Auslenkung (Stick, Touch) und der gehaltenen
    // Ausweich-Taste (Sprint auf jedem Gerät) – und die Tempi aus der eigenen Schrittlänge
    const pf = readFileSync('src/entities/player/playerFoot.ts', 'utf8');
    expect(pf).toMatch(/gaitLevel\(gc, performance\.now\(\), input\.shiftComboSeq, moving\)/);
    expect(pf).toMatch(/inp\.gait = inp\.mag > 0\.7 && input\.down\('dodge'\) \? GAIT_SPRINT/);
    expect(pf).toMatch(/this\.engine\.setGait\(gt\.walk, gt\.jog, gt\.sprint\)/);
  });

  it('aufrechte Lauf-Clips: das Pack-Skript richtet nur Rumpf und Hals von Gehen, Joggen und Sprint auf (Brust offen, Blick zum Horizont)', () => {
    const src = readFileSync('scripts/mocap496b-pack.mjs', 'utf8');
    const block = src.slice(src.indexOf('const POSE_FIX = {'), src.indexOf('const AXIS ='));
    const keys = ['02_walk', '03_jog', '04_sprint'];
    keys.forEach((id, i) => {
      const a = block.indexOf(`'${id}':`), b = i + 1 < keys.length ? block.indexOf(`'${keys[i + 1]}':`) : block.length;
      expect(block.slice(a, b), id).toMatch(/J_Bip_C_Neck/);
    });
    const jog = block.slice(block.indexOf("'03_jog':"), block.indexOf("'04_sprint':"));
    for (const bone of ['J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest']) expect(jog).toContain(bone);
  });

  it('Magierstab im Spiel nicht vor dem Gesicht: eigene Kampf-Stabhaltung nur unter Mocap (Editor bleibt bei der alten Haltung)', () => {
    const W = HOLD_POSE.staffWar, S = HOLD_POSE.staff;
    expect(W.out).toBeGreaterThan(S.out);
    // Stab zur Seite und vorn, nicht schräg nach innen über den Kopf
    expect(W.dir[0]).toBeGreaterThan(0.5);
    const rig = readFileSync('src/entities/character/rig/characterRig.ts', 'utf8');
    expect(rig).toMatch(/kind === 1 \? this\.mocapK \*/);
    expect(rig).toMatch(/staffSt && s === 1 \? w \* \(1 - this\.mocapK\) : w/);
  });
});

describe('4.9.6c Kino-Schulterkamera', () => {
  it('4.9.8c-7: Abstand hart 2,4 – 5,0 m bei jedem Zoom, jeder Zielerfassung und jedem Stoß; Standard 2,8 – 3,3 m, Linse auf Brust-/Schulterhöhe', () => {
    expect(FOOT_CAM.minDist).toBe(2.4);
    expect(FOOT_CAM.maxDist).toBe(5.0);
    for (const st of ['explore', 'melee', 'deckBattle'] as const) {
      expect(CAM_STAGES[st].dist).toBeGreaterThanOrEqual(2.8);
      expect(CAM_STAGES[st].dist).toBeLessThanOrEqual(3.3);
      expect(CAM_STAGES[st].side).toBeGreaterThanOrEqual(0.25);
      expect(CAM_STAGES[st].side).toBeLessThanOrEqual(0.32);
    }
    for (const st of ['explore', 'melee'] as const) {
      // Brust-/Schulterhöhe
      expect(CAM_STAGES[st].height).toBeGreaterThanOrEqual(1.35);
      expect(CAM_STAGES[st].height).toBeLessThanOrEqual(1.5);
    }
    const rig = new ShoulderCamRig();
    for (const st of ['explore', 'melee', 'deckBattle'] as const) {
      rig.setStage(st);
      for (let i = 0; i < 60; i++) rig.update(0.05);
      for (const z of [0.01, 0.3, 0.66, 1, 1.42, 3, 50, NaN]) for (const ex of [0, 3.5, -5]) {
        const d = rig.distFor(z, ex);
        expect(d).toBeGreaterThanOrEqual(2.4);
        expect(d).toBeLessThanOrEqual(5.0);
      }
      rig.punch(1);
      expect(rig.distFor(0.66)).toBeGreaterThanOrEqual(2.4);
      for (let i = 0; i < 30; i++) rig.update(0.05);
    }
    // Blick leicht zum Horizont: flacher Grundwinkel der Fußkamera
    expect(FOOT_CAM.pitch).toBeLessThanOrEqual(0.12);
    // Blickpunkt auf Brust-/Schulterhöhe (1,5 – 1,62 m), Linse knapp darunter: leichte heroische Untersicht von 1,5 – 6°
    for (const st of ['explore', 'melee'] as const) {
      const S = CAM_STAGES[st], eye = S.height + Math.sin(Math.max(FOOT_CAM.pitch, S.pitchMin)) * S.dist;
      const look = FOOT_CAM.lookY + (S.height - 1.3) * 0.6;
      expect(look, st).toBeGreaterThanOrEqual(1.5);
      expect(look, st).toBeLessThanOrEqual(1.62);
      expect(eye, st).toBeGreaterThanOrEqual(1.3);
      expect(eye, st).toBeLessThanOrEqual(1.5);
      expect(eye, st).toBeLessThan(look);
      const up = Math.atan2(look - eye, S.dist);
      expect(up, st).toBeGreaterThan(0.025);
      expect(up, st).toBeLessThan(0.105);
    }
    expect(CAM_FEEL.sprintFrom).toBeLessThan(T.sprint);
    expect(CAM_FEEL.sprintFull).toBeLessThanOrEqual(6.0);
    expect(CAM_FEEL.sprintFov).toBeGreaterThanOrEqual(4);
    expect(CAM_FEEL.sprintFov).toBeLessThanOrEqual(7);
  });

  it('Schritt-Impuls: ganz leise Absenkung (≤ 2,4 cm), kritisch gedämpft zurück, nie am Steuerrad', () => {
    const rig = new ShoulderCamRig();
    rig.setStage('explore');
    rig.step(4.8);
    let min = 0;
    for (let i = 0; i < 60; i++) { rig.update(1 / 60); min = Math.min(min, rig.bobY); expect(rig.bobY).toBeLessThanOrEqual(0); }
    expect(min).toBeLessThan(-0.004);
    expect(min).toBeGreaterThanOrEqual(-FOOT_CAM.stepDip * 1.5);
    expect(Math.abs(rig.bobY)).toBeLessThan(0.001);
    // langsames Gehen: schwächer
    const slow = new ShoulderCamRig();
    slow.setStage('explore');
    slow.step(1.7);
    let minS = 0;
    for (let i = 0; i < 60; i++) { slow.update(1 / 60); minS = Math.min(minS, slow.bobY); }
    expect(minS).toBeGreaterThan(min);
    const helm = new ShoulderCamRig();
    helm.setStage('helm');
    helm.step(5);
    helm.update(1 / 60);
    expect(helm.bobY).toBe(0);
    const sea = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(sea).toMatch(/rig\.step\(this\.player\.stepSpeed\)/);
    expect(sea).toMatch(/cam\.position\.y \+= rig\.bobY/);
  });
});

describe('4.9.6c Audio für GitHub Pages', () => {
  const bankSrc = readFileSync('src/audio/AudioSampleBank.ts', 'utf8');

  it('alle Klangdateien und Manifeste über import.meta.env.BASE_URL, nie über /audio an der Wurzel', () => {
    expect(bankSrc).toMatch(/env\?\.BASE_URL \?\? '\/'/);
    expect(bankSrc).toMatch(/return `\$\{base\}audio\/\$\{file\}`/);
    // 4.9.8a: Ergänzungs-Manifeste 496b und 498a über dieselbe Adresse (this.url)
    expect(bankSrc).toMatch(/fetch\(this\.url\(file\)\)/);
    expect(bankSrc).toMatch(/extra\(m, '496b\/manifest\.json'\), extra\(m, '498a\/manifest\.json'\)/);
    for (const f of ['src/audio/AudioSampleBank.ts', 'src/audio/audio.ts', 'src/audio/musicDirector.ts', 'src/core/game.ts']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/['"`]\/audio\//);
    }
  });

  it('Freigabe beim ersten Zeigen oder Tastendruck; die Hafen-Schleife startet mit Wiederholung', () => {
    expect(bankSrc).toMatch(/for \(const ev of \['pointerdown', 'keydown', 'touchend'\]\)/);
    expect(bankSrc).toMatch(/c\.resume\(\)/);
    // 4.9.8a: die Hafen-Schleife ist ein Bett des Insel-Klangbilds (Start mit Wiederholung, nur in der Welt)
    const sc = readFileSync('src/audio/islandSoundscape.ts', 'utf8');
    expect(sc).toMatch(/this\.bed\('harbor', MOCAP_SFX\.ambience/);
    // 4.9.8a-Fix: die Schleife startet erst mit entschlüsseltem Puffer (kein stummer Erst-Auslöser), sonst lädt sie und versucht es erneut
    expect(sc).toMatch(/b\.v = startLoaded\(id, \{/);
    expect(sc).toMatch(/if \(!bank\.ready\(id\)\) \{ void bank\.load\(id\); return null; \}/);
    // Vorladen nach „Welt betreten“ (Hafen-Schleife, Schritte, Dash, Hiebe, Treffer) – im Hauptmenü nur die Oberflächen-Klicks
    for (const id of [MOCAP_SFX.ambience, MOCAP_SFX.step.holz, MOCAP_SFX.step.stein, MOCAP_SFX.step.sand, MOCAP_SFX.dash, MOCAP_SFX.hitHeavy]) expect(MOCAP_SFX_PRELOAD).toContain(id);
    expect(readFileSync('src/core/game.ts', 'utf8')).toMatch(/prefetch\(\[\.\.\.BANK_PRELOAD, \.\.\.MOCAP_SFX_PRELOAD\]\)/);
  });

  it('Pegel angehoben: Hafen-Atmosphäre, Schritte, Dash, Hiebe und schwerer Treffer deutlich hörbar, Schleife bleibt nahtlos', () => {
    const man = JSON.parse(readFileSync('public/audio/496b/manifest.json', 'utf8')) as { patch: string; sounds: Record<string, { gainDb: number; loop: boolean; loopStart?: number; loopEnd?: number }> };
    expect(man.patch).toBe('4.9.6c');
    const s = man.sounds;
    expect(s['p496.ambience_harbor'].gainDb).toBeGreaterThanOrEqual(-6);
    expect(s['p496.ambience_harbor'].loop).toBe(true);
    expect(s['p496.ambience_harbor'].loopEnd! - s['p496.ambience_harbor'].loopStart!).toBeGreaterThan(20);
    for (const id of ['p496.step_wood', 'p496.step_stone', 'p496.step_sand']) expect(s[id].gainDb, id).toBeGreaterThanOrEqual(-10);
    for (const id of ['p496.sfx_dash', 'p496.sfx_sword_light', 'p496.sfx_sword_heavy', 'p496.sfx_hit_heavy']) expect(s[id].gainDb, id).toBeGreaterThanOrEqual(-7);
    // nie über 0 dB (die Dateien liegen bei −14 bzw. −20 LUFS, der Kompressor fängt Spitzen)
    for (const [id, v] of Object.entries(s)) expect(v.gainDb, id).toBeLessThanOrEqual(0);
    // Erzeuger-Skript und Manifest stimmen überein
    const py = readFileSync('scripts/audio/build_496b_audio.py', 'utf8');
    for (const id of Object.keys(s)) expect(py, id).toContain(`'${id}': ('${id.slice(5)}', `);
    for (const [id, v] of Object.entries(s)) {
      const line = py.slice(py.indexOf(`'${id}': (`), py.indexOf('\n', py.indexOf(`'${id}': (`)));
      expect(line.split(', ')[3], id).toBe(String(v.gainDb));
    }
  });
});

describe('4.9.6c Haar- und Stoff-Feinzeichnung (nur Welt, kein neues Programm)', () => {
  const src = readFileSync('src/render/toon.ts', 'utf8');

  it('Welt-Kennung über uHeroWorld.w: Bühnen halten 1, die Welt legt einen unsichtbaren Hauch darauf', () => {
    expect(HERO_WORLD_MARK).toBeGreaterThan(0);
    expect(HERO_WORLD_MARK).toBeLessThanOrEqual(0.002);
    expect(HERO_DETAIL_GATE).toBeGreaterThan(1);
    expect(HERO_DETAIL_GATE).toBeLessThan(1 + HERO_WORLD_MARK);
    // Nacht in der Welt (Tageslicht-Gewicht 1) liegt noch über der Schwelle, die Bühne (genau 1) darunter
    expect(heroDaylight(0, 0)[3] + HERO_WORLD_MARK).toBeGreaterThan(HERO_DETAIL_GATE);
    expect(readFileSync('src/world/environment.ts', 'utf8')).toMatch(/heroWorld\.value\.set\(hd\[0\], hd\[1\], hd\[2\], hd\[3\] \+ HERO_WORLD_MARK\)/);
    expect(readFileSync('src/render/studioLook.ts', 'utf8')).toMatch(/heroWorld\.value\.set\(1, 1, 1, 1\)/);
  });

  it('4.9.6c-2: zwei Zusätze hinter der Welt-Kennung (Toon-Weltfiguren vor dem ersten Spielstart), das Stoff-/Leder-Rauschen ist entfernt', () => {
    const gate = `uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}`;
    expect(src.split('uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}').length - 1).toBe(2);
    expect(gate).toBe('uHeroWorld.w > 1.0005');
    // Teil 2: echtes PBR statt prozeduralem Rauschen – der Block aus Teil 1 ist weg
    expect(src).not.toMatch(/Stoff-Web und Leder-Körnung/);
    expect(src).not.toMatch(/skKc|skKm/);
    const seg = (from: string, len: number) => src.slice(src.indexOf(from), src.indexOf(from) + len);
    const strand = seg('4.9.6c – nur in der Welt: feine anisotrope Strähnen-Glanzlinie', 900);
    const blue = seg('4.9.6c – kein blaues Aufleuchten der Haare', 1100);
    for (const s of [strand, blue]) {
      expect(s.length).toBeGreaterThan(200);
      expect(s).not.toMatch(/#define|#ifdef|texture2D|uniform /);
    }
    expect(blue).toMatch(/skSurf == 5/);
    expect(src).not.toMatch(/progKey[^\n]*(HERO_DETAIL|heroDetail)/);
  });
});
