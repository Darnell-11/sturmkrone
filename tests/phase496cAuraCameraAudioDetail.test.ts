// Patch 4.9.6c Teil 1: Aura und Gewicht (Gangarten, Trägheit, Sprint nur mit gehaltener Ausweich-Taste, aufrechte Lauf-Clips, Stab nicht vor
// dem Gesicht), Kino-Schulterkamera (2,1 – 4,6 m, tiefer, Schritt-Impuls), hörbares Audio (Pfade, Freigabe, Hafen-Schleife, Pegel) und die
// Haar-/Stoff-Feinzeichnung im Figuren-Shader (nur Welt, kein neues Programm).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ActionCombatEngine, createFighter, makeInput, type ActionWorld } from '../src/combat/actionCombatEngine';
import { ACTION_TUNING as T } from '../src/data/actionStyles';
import { MOCAP_GAIT, MOCAP_SFX, MOCAP_SFX_PRELOAD, MOCAP_TUNING, mocapGait, mocapLocoFor, mocapLocoScale, mocapNaturalSpeed } from '../src/data/mocap496b';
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

function runner(gait = { walk: 1.7, jog: 3.4, sprint: 4.8 }) {
  const eng = new ActionCombatEngine(createFighter('foot-496c', 'saebel', 0, 0, 0, 0));
  eng.setGait(gait.walk, gait.jog, gait.sprint);
  const inp = makeInput();
  const step = (n: number) => { for (let i = 0; i < n; i++) eng.step(inp, flat, DT); };
  const speed = () => Math.hypot(eng.f.vx, eng.f.vz);
  return { eng, inp, step, speed, f: eng.f };
}

describe('4.9.6c Aura und Gewicht: Gangarten und Abspieltempo', () => {
  it('Spielgefühl-Bänder: Gehen 1,6 – 1,8, Joggen 3,1 – 3,5, Sprint 4,6 – 5,0 m/s; Clips laufen mit 0,90 – 1,03× (keine Zeitraffer-Beine)', () => {
    expect(T.walk).toBeGreaterThanOrEqual(1.6); expect(T.walk).toBeLessThanOrEqual(1.8);
    expect(T.run).toBeGreaterThanOrEqual(3.1); expect(T.run).toBeLessThanOrEqual(3.5);
    expect(T.sprint).toBeGreaterThanOrEqual(4.6); expect(T.sprint).toBeLessThanOrEqual(5.0);
    expect(MOCAP_TUNING.minScale).toBe(0.9);
    expect(MOCAP_TUNING.maxScale).toBe(1.03);
    for (const female of [false, true]) {
      for (const scale of [1.05, 1.085, 1.12]) {
        const g = mocapGait(female, scale);
        const ids = [['02_walk', g.walk, MOCAP_GAIT.walk], ['03_jog', g.jog, MOCAP_GAIT.jog], ['04_sprint', g.sprint, MOCAP_GAIT.sprint]] as const;
        for (const [id, v, band] of ids) {
          // Abspieltempo bei diesem Tempo: nie über 1,03× und nie unter 0,90×, Füße rollen ab
          const k = v / mocapNaturalSpeed(id, female, scale);
          expect(k, `${female ? 'w' : 'm'} ${scale} ${id}`).toBeGreaterThanOrEqual(0.9 - 1e-9);
          expect(k, `${female ? 'w' : 'm'} ${scale} ${id}`).toBeLessThanOrEqual(1.03 + 1e-9);
          expect(mocapLocoScale(id, v, female, scale)).toBeCloseTo(k, 9);
          // im Band – nur wenn das Band die Füße rutschen ließe (sehr kleine oder große Statur), gewinnt das Abspieltempo (höchstens 6 % daneben)
          expect(v).toBeLessThanOrEqual(band[1] * 1.06);
          expect(v).toBeGreaterThan(band[0] * 0.94);
          if (scale === 1.085 && !female) { expect(v).toBeGreaterThanOrEqual(band[0]); expect(v).toBeLessThanOrEqual(band[1] + 1e-9); }
          // die Gangart wählt ihren eigenen Clip (Hysterese der Lauf-Stufen)
          expect(mocapLocoFor(v, id)).toBe(id);
          expect(mocapLocoFor(v, null)).toBe(id);
        }
      }
    }
    // Spielfigur (männlich, Weltmaß ≈ 1,085): alle drei im Band und bei ≈ 0,96× bzw. am Rand des Bands
    const m = mocapGait(false, 1.085);
    expect(m.walk).toBeGreaterThanOrEqual(1.6);
    expect(m.jog).toBeGreaterThanOrEqual(3.1);
    expect(m.sprint).toBeGreaterThanOrEqual(4.6);
  });

  it('Trägheit: Anlaufen und Abbremsen dauern 0,25 – 0,35 s', () => {
    expect(T.accelT).toBeGreaterThanOrEqual(0.25); expect(T.accelT).toBeLessThanOrEqual(0.35);
    expect(T.brakeT).toBeGreaterThanOrEqual(0.25); expect(T.brakeT).toBeLessThanOrEqual(0.35);
    const r = runner();
    r.inp.moveX = 0; r.inp.moveZ = 1; r.inp.mag = 1;
    let up = -1;
    for (let i = 1; i <= 60; i++) { r.step(1); if (up < 0 && r.speed() >= 3.4 * 0.98) up = i * DT; }
    expect(up).toBeGreaterThanOrEqual(0.22);
    expect(up).toBeLessThanOrEqual(0.36);
    expect(r.speed()).toBeCloseTo(3.4, 3);
    r.inp.moveZ = 0; r.inp.mag = 0;
    let down = -1;
    for (let i = 1; i <= 60; i++) { r.step(1); if (down < 0 && r.speed() < 0.05) down = i * DT; }
    expect(down).toBeGreaterThanOrEqual(0.22);
    expect(down).toBeLessThanOrEqual(0.36);
  });

  it('Sprint nur mit gehaltener Ausweich-Taste; Joggen ist der Standard', () => {
    const r = runner();
    r.inp.moveX = 1; r.inp.moveZ = 0; r.inp.mag = 1;
    r.step(90);
    expect(r.speed()).toBeCloseTo(3.4, 2);
    r.inp.sprint = true;
    r.step(90);
    expect(r.speed()).toBeCloseTo(4.8, 2);
    r.inp.sprint = false;
    r.step(90);
    expect(r.speed()).toBeCloseTo(3.4, 2);
    // die Spielfigur setzt den Sprint aus der gehaltenen Ausweich-Taste und die Gangart aus der eigenen Schrittlänge
    const pf = readFileSync('src/entities/player/playerFoot.ts', 'utf8');
    expect(pf).toMatch(/inp\.sprint = inp\.mag > 0\.7 && input\.down\('dodge'\)/);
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
  it('Abstand hart 2,1 – 4,6 m bei jedem Zoom, jeder Zielerfassung und jedem Stoß; Standard 3,1 – 3,4 m, tiefer', () => {
    expect(FOOT_CAM.minDist).toBe(2.1);
    expect(FOOT_CAM.maxDist).toBe(4.6);
    for (const st of ['explore', 'melee'] as const) {
      expect(CAM_STAGES[st].dist).toBeGreaterThanOrEqual(3.1);
      expect(CAM_STAGES[st].dist).toBeLessThanOrEqual(3.4);
      // nahe Schulter-/Brusthöhe
      expect(CAM_STAGES[st].height).toBeLessThanOrEqual(1.45);
    }
    expect(CAM_STAGES.deckBattle.dist).toBeLessThanOrEqual(FOOT_CAM.maxDist);
    const rig = new ShoulderCamRig();
    for (const st of ['explore', 'melee', 'deckBattle'] as const) {
      rig.setStage(st);
      for (let i = 0; i < 60; i++) rig.update(0.05);
      for (const z of [0.01, 0.3, 0.66, 1, 1.42, 3, 50, NaN]) for (const ex of [0, 3.5, -5]) {
        const d = rig.distFor(z, ex);
        expect(d).toBeGreaterThanOrEqual(2.1);
        expect(d).toBeLessThanOrEqual(4.6);
      }
      rig.punch(1);
      expect(rig.distFor(0.66)).toBeGreaterThanOrEqual(2.1);
      for (let i = 0; i < 30; i++) rig.update(0.05);
    }
    // Blick leicht zum Horizont: flacher Grundwinkel der Fußkamera
    expect(FOOT_CAM.pitch).toBeLessThanOrEqual(0.12);
    // Linse im Stand auf Schulterhöhe (≈ 1,45 – 1,75 m über den Füßen), Blickpunkt darunter: Horizont knapp über der Bildmitte
    for (const st of ['explore', 'melee'] as const) {
      const S = CAM_STAGES[st], eye = S.height + Math.sin(Math.max(FOOT_CAM.pitch, S.pitchMin)) * S.dist;
      expect(eye, st).toBeGreaterThanOrEqual(1.45);
      expect(eye, st).toBeLessThanOrEqual(1.75);
      const look = FOOT_CAM.lookY + (S.height - 1.42) * 0.6;
      expect(eye - look, st).toBeGreaterThan(0);
      expect(Math.atan2(eye - look, S.dist), st).toBeLessThan(0.12);
    }
    expect(CAM_FEEL.sprintFrom).toBeLessThan(T.sprint);
    expect(CAM_FEEL.sprintFull).toBeLessThanOrEqual(5.0);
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
    expect(bankSrc).toMatch(/this\.url\('496b\/manifest\.json'\)/);
    for (const f of ['src/audio/AudioSampleBank.ts', 'src/audio/audio.ts', 'src/audio/musicDirector.ts', 'src/core/game.ts']) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/['"`]\/audio\//);
    }
  });

  it('Freigabe beim ersten Zeigen oder Tastendruck; die Hafen-Schleife startet mit Wiederholung', () => {
    expect(bankSrc).toMatch(/for \(const ev of \['pointerdown', 'keydown', 'touchend'\]\)/);
    expect(bankSrc).toMatch(/c\.resume\(\)/);
    const au = readFileSync('src/audio/audio.ts', 'utf8');
    expect(au).toMatch(/this\.bedT = this\.beds\.waves && this\.beds\.hull && \(this\.beds\.harbor \|\| !\(\(a\.harbor \?\? 0\) > 0\.01\)\) \? 1\.5 : 0\.4/);
    expect(au).toMatch(/bank\.start\(MOCAP_SFX\.ambience/);
    // Vorladen direkt nach dem Vorwärmen (Hafen-Schleife, Schritte, Dash, Hiebe, Treffer)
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

  it('drei Zusätze, alle hinter der Welt-Kennung, ohne neue Karten, #define-Flags oder Schlüssel-Anteile', () => {
    const gate = `uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}`;
    expect(src.split('uHeroWorld.w > ${HERO_DETAIL_GATE.toFixed(4)}').length - 1).toBe(3);
    expect(gate).toBe('uHeroWorld.w > 1.0005');
    const seg = (from: string, len: number) => src.slice(src.indexOf(from), src.indexOf(from) + len);
    const cloth = seg('4.9.6c – Stoff-Web und Leder-Körnung', 3200);
    const strand = seg('4.9.6c – nur in der Welt: feine anisotrope Strähnen-Glanzlinie', 900);
    const blue = seg('4.9.6c – kein blaues Aufleuchten der Haare', 1100);
    for (const s of [cloth, strand, blue]) {
      expect(s.length).toBeGreaterThan(200);
      expect(s).not.toMatch(/#define|#ifdef|texture2D|uniform /);
    }
    // nur Figuren (SK_CHAR-Zweig) und nur die gemeinten Oberflächen
    expect(cloth).toMatch(/skSurf == 2 \|\| skSurf == 3/);
    expect(blue).toMatch(/skSurf == 5/);
    expect(src).not.toMatch(/progKey[^\n]*(HERO_DETAIL|heroDetail)/);
    // Anti-Flimmern: beide Lagen blenden nach der Bildpunktgröße aus
    expect(cloth).toMatch(/smoothstep\(0\.008, 0\.02, skFp\)/);
    expect(cloth).toMatch(/smoothstep\(0\.0016, 0\.0036, skFp\)/);
  });
});
