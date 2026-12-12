// Patch 4.9.6b: echtes Motion-Capture der Spielfigur – Bündel (nur Drehspuren der 24 J_Bip-Knochen + Hüft-Höhe), Lauf-Stufen und Schritt-Marken,
// Anime-Takt der Angriffe und Trefferpause, eigene Klänge (Manifest, Größen, Schleife) und die Schutzregeln (Editor/NPCs bleiben KayKit).
import { readFileSync, statSync, readdirSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { HERO_SKELETON } from '../src/data/heroSkeleton';
import {
  ANIME_TIMING, MOCAP_CLIP_TRUE, MOCAP_FILE, MOCAP_IDS, MOCAP_LOCO, MOCAP_LOCO_SCALE, MOCAP_SFX, MOCAP_TUNING, MOCAP_WINDOW, animeRate, animeWarp, mcName, mocapAttackOf,
  mocapCombatIdle, mocapHitstop, mocapLocoFor, mocapLocoScale, mocapMarks, mocapNaturalSpeed, mocapStepsBetween, mocapSwingSfx, stepVariation,
} from '../src/data/mocap496b';
import { MOCAP_BUNDLE_BYTES, MOCAP_MARKS } from '../src/data/mocap496bMarks';

const GLB = `public/${MOCAP_FILE}`;

/** glb-JSON-Teil lesen */
function glbJson(file: string) {
  const b = readFileSync(file);
  const jl = b.readUInt32LE(12);
  return { j: JSON.parse(b.subarray(20, 20 + jl).toString()), bin: b.subarray(20 + jl + 8), size: b.length };
}

/** Float-Werte eines Accessors */
function floats(g: ReturnType<typeof glbJson>, idx: number): Float32Array {
  const a = g.j.accessors[idx], bv = g.j.bufferViews[a.bufferView];
  const n = a.count * ({ SCALAR: 1, VEC3: 3, VEC4: 4 } as Record<string, number>)[a.type];
  const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  return new Float32Array(g.bin.buffer.slice(g.bin.byteOffset + off, g.bin.byteOffset + off + n * 4));
}

describe('4.9.6b Mocap-Bündel', () => {
  const g = glbJson(GLB);
  const names = g.j.nodes.map((n: { name: string }) => n.name) as string[];

  it('ist schlank (< 2,5 MB zusammen mit den Klängen) und ohne Netz, Haut oder Textur', () => {
    expect(g.size).toBe(MOCAP_BUNDLE_BYTES);
    expect(g.j.meshes ?? []).toHaveLength(0);
    expect(g.j.skins ?? []).toHaveLength(0);
    expect(g.j.images ?? []).toHaveLength(0);
    let audio = 0;
    for (const f of readdirSync('public/audio/496b')) audio += statSync(`public/audio/496b/${f}`).size;
    expect(g.size + audio).toBeLessThan(2.5 * 1024 * 1024);
  });

  it('enthält alle Clips für beide Grundfiguren', () => {
    const anims = (g.j.animations as { name: string }[]).map((a) => a.name);
    for (const id of MOCAP_IDS) for (const sex of ['male', 'female']) expect(anims).toContain(`${sex}/${id}`);
  });

  it('nur Drehspuren der 24 J_Bip-Knochen und die Hüft-Höhe (X/Z fest), keine Skalen- und Morph-Spuren', () => {
    const bones = HERO_SKELETON.male.map((j) => j.name).filter((n) => n.startsWith('J_Bip'));
    expect(bones).toHaveLength(24);
    for (const a of g.j.animations as { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { input: number; output: number }[] }[]) {
      const rot = a.channels.filter((c) => c.target.path === 'rotation').map((c) => names[c.target.node]);
      const tr = a.channels.filter((c) => c.target.path === 'translation');
      expect(a.channels.every((c) => c.target.path === 'rotation' || c.target.path === 'translation')).toBe(true);
      expect(new Set(rot).size).toBe(24);
      expect(rot.every((n) => /^J_Bip_(C|L|R)_/.test(n))).toBe(true);
      expect(rot.every((n) => bones.includes(n))).toBe(true);
      expect(tr).toHaveLength(1);
      expect(names[tr[0].target.node]).toBe('J_Bip_C_Hips');
      const v = floats(g, a.samplers[tr[0].sampler].output);
      for (let i = 3; i < v.length; i += 3) { expect(v[i]).toBeCloseTo(v[0], 5); expect(v[i + 2]).toBeCloseTo(v[2], 5); }
    }
  });
});

describe('4.9.6b Lauf-Stufen und Schritte', () => {
  it('Gehen < Joggen < Sprint (gemessenes Fuß-Gleiten) für beide Grundfiguren', () => {
    for (const f of [false, true]) {
      const w = mocapNaturalSpeed('02_walk', f), j = mocapNaturalSpeed('03_jog', f), s = mocapNaturalSpeed('04_sprint', f);
      expect(w).toBeGreaterThan(1); expect(w).toBeLessThan(j); expect(j).toBeLessThan(s);
    }
  });

  it('Stufenwahl mit Hysterese, Abspieltempo begrenzt', () => {
    expect(mocapLocoFor(1.4, null)).toBe('02_walk');
    expect(mocapLocoFor(3.2, null)).toBe('03_jog');
    expect(mocapLocoFor(6.2, null)).toBe('04_sprint');
    expect(mocapLocoFor(2.8, '03_jog')).toBe('03_jog');
    expect(mocapLocoFor(2.0, '02_walk')).toBe('02_walk');
    expect(mocapLocoFor(5.0, '04_sprint')).toBe('04_sprint');
    // 4.9.6e-Fix: Stufen-Grenzen zwischen den Gangarten (Gehen 1,7, Joggen 3,95, Sprint 6,2 m/s)
    expect(mocapLocoFor(4.9, '04_sprint')).toBe('04_sprint');
    expect(mocapLocoFor(4.3, '04_sprint')).toBe('03_jog');
    expect(mocapLocoFor(3.0, '02_walk')).toBe('03_jog');
    expect(mocapLocoFor(2.2, '02_walk')).toBe('02_walk');
    expect(mocapLocoFor(1.9, '03_jog')).toBe('02_walk');
    // mit den Gangarten der Figur liegen die Grenzen zwischen ihnen (die weibliche Figur joggt mit ≈ 2,2 m/s)
    const gw = { walk: 1.52, jog: 2.22, sprint: 4.8 };
    expect(mocapLocoFor(gw.jog, '02_walk', gw)).toBe('03_jog');
    expect(mocapLocoFor(gw.walk, '03_jog', gw)).toBe('02_walk');
    expect(mocapLocoFor(gw.sprint, '03_jog', gw)).toBe('04_sprint');
    expect(mocapLocoFor(gw.jog, '04_sprint', gw)).toBe('03_jog');
    expect(mocapLocoFor(3.5, '03_jog')).toBe('03_jog');
    expect(mocapLocoFor(1.8, null)).toBe('02_walk');
    for (const v of [0.3, 2, 9]) {
      const k = mocapLocoScale('03_jog', v, false);
      // 4.9.6e-Fix: Joggen spielt höchstens bis zu seiner Grenze (`MOCAP_LOCO_SCALE`), nie schneller
      expect(k).toBeGreaterThanOrEqual(MOCAP_TUNING.minScale); expect(k).toBeLessThanOrEqual(MOCAP_LOCO_SCALE['03_jog']![1]);
    }
    // bei natürlichem Tempo spielt der Clip mit 1× (keine rutschenden Füße)
    expect(mocapLocoScale('02_walk', mocapNaturalSpeed('02_walk', false), false)).toBeCloseTo(1, 6);
  });

  it('frame-genaue Fußaufsätze: ein Umlauf ergibt links und rechts, Schleifen-Naht und Sprünge zählen richtig', () => {
    for (const id of ['02_walk', '03_jog', '04_sprint'] as const) {
      const m = mocapMarks(id, false);
      expect(m.steps?.map((s) => s.foot).sort()).toEqual(['L', 'R']);
      const all: string[] = [];
      const dt = 1 / 60;
      for (let t = 0; t < m.dur * 3 - 1e-9; t += dt) all.push(...mocapStepsBetween(id, false, t, t + dt));
      expect(all).toHaveLength(6);
      // über die Naht
      const last = m.steps![m.steps!.length - 1].t, first = m.steps![0].t;
      expect(mocapStepsBetween(id, false, last - 0.001, m.dur + first + 0.001)).toEqual([m.steps![m.steps!.length - 1].foot, m.steps![0].foot]);
      // Neustart/Sprung: nichts nachholen
      expect(mocapStepsBetween(id, false, 0, m.dur * 2)).toEqual([]);
    }
    expect([...MOCAP_LOCO]).toEqual([mcName('02_walk'), mcName('03_jog'), mcName('04_sprint')]);
  });

  it('Fenster für Sprung, Dash und Vault liegen im Clip', () => {
    for (const w of Object.values(MOCAP_WINDOW)) { expect(w[0]).toBeGreaterThanOrEqual(0); expect(w[1]).toBeLessThanOrEqual(1); expect(w[1]).toBeGreaterThan(w[0]); }
    expect(MOCAP_WINDOW.jumpUp[1]).toBeLessThanOrEqual(MOCAP_WINDOW.jumpFall[0]);
    expect(MOCAP_WINDOW.jumpFall[1]).toBeLessThanOrEqual(MOCAP_WINDOW.jumpLand[0]);
  });
});

describe('4.9.6b Kampfhaltung 08 (Haltungs-Korrektur im Pack-Skript)', () => {
  // Klingen-Achse und Griff im Raum von J_Bip_R_Hand, im Spiel gemessen (Säbel in der Handhalterung, je Grundfigur; über den Clip konstant)
  const BLADE: Record<'male' | 'female', { dir: [number, number, number]; grip: [number, number, number] }> = {
    male: { dir: [0.6686, 0.0308, 0.743], grip: [0, 0.0675, 0] },
    female: { dir: [0.6492, 0.0308, 0.76], grip: [0, 0.0655, 0] },
  };
  const g = glbJson(GLB);
  const names = g.j.nodes.map((n: { name: string }) => n.name) as string[];

  it('die Klinge steht flach vor der Brust (≤ 40° Steigung), die Spitze unter dem Kopf und seitlich außen – in jedem Bild', () => {
    for (const sex of ['male', 'female'] as const) {
      const J = HERO_SKELETON[sex];
      const at = new Map(J.map((x, i) => [x.name, i]));
      const a = (g.j.animations as { name: string; channels: { sampler: number; target: { node: number; path: string } }[]; samplers: { output: number }[] }[])
        .find((x) => x.name === `${sex}/08_combat_idle_1h`)!;
      const tr: Record<string, Float32Array> = {};
      for (const c of a.channels) tr[`${names[c.target.node]}.${c.target.path}`] = floats(g, a.samplers[c.sampler].output);
      const n = tr['J_Bip_C_Hips.rotation'].length / 4;
      const dir = new Vector3(), grip = new Vector3(), head = new Vector3(), q = new Quaternion();
      for (let f = 0; f < n; f++) {
        // Vorwärtskinematik aus den Drehspuren (Armatur-Raum: +X rechts der Figur, +Y oben, −Z vorn)
        const M: Matrix4[] = [];
        const world = (i: number): Matrix4 => {
          if (M[i]) return M[i];
          const x = J[i], r = tr[`${x.name}.rotation`];
          const tt = tr[`${x.name}.translation`], t = tt ? new Vector3().fromArray(tt, f * 3) : new Vector3(...x.t);
          const m = new Matrix4().compose(t, r ? new Quaternion().fromArray(r, f * 4) : new Quaternion(...x.r), new Vector3(...x.s));
          return (M[i] = x.parent < 0 ? m : new Matrix4().multiplyMatrices(world(x.parent), m));
        };
        const H = world(at.get('J_Bip_R_Hand')!);
        head.setFromMatrixPosition(world(at.get('J_Bip_C_Head')!));
        q.setFromRotationMatrix(new Matrix4().extractRotation(H));
        dir.set(...BLADE[sex].dir).applyQuaternion(q).normalize();
        grip.set(...BLADE[sex].grip).applyQuaternion(q).add(new Vector3().setFromMatrixPosition(H));
        const tip = grip.clone().addScaledVector(dir, 0.65);
        // vorher: 64° Steigung, Spitze 18 – 24 cm über dem Kopfknochen und nur 13 – 18 cm neben dem Kopf
        expect((Math.asin(dir.y) * 180) / Math.PI).toBeLessThan(40);
        expect(tip.y).toBeLessThan(head.y);
        expect(tip.x - head.x).toBeGreaterThan(0.3);
        expect(-dir.z).toBeGreaterThan(0.6);
      }
    }
  });

  it('Clip 08: nur der rechte Arm ist korrigiert; 4.9.6c-3 richtet nur Oberkörper und Arme der Stand-/Lauf-Clips 01 – 04 auf, nie Beine', () => {
    const src = readFileSync('scripts/mocap496b-pack.mjs', 'utf8');
    const block = src.slice(src.indexOf('const POSE_FIX = {'), src.indexOf('const AXIS ='));
    expect(Object.keys(MOCAP_MARKS)).toContain('08_combat_idle_1h');
    expect(block.match(/'\d\d_[a-z0-9_]+':/g)).toEqual(["'08_combat_idle_1h':", "'01_idle_hero':", "'02_walk':", "'03_jog':", "'04_sprint':"]);
    const b08 = block.slice(block.indexOf("'08_combat_idle_1h':"), block.indexOf("'01_idle_hero':"));
    expect([...b08.matchAll(/bone: '(J_Bip_[A-Za-z_]+)'/g)].map((m) => m[1])).toEqual(['J_Bip_R_UpperArm', 'J_Bip_R_LowerArm', 'J_Bip_R_Hand']);
    const loco = block.slice(block.indexOf("'01_idle_hero':"));
    const upper = /^J_Bip_(C_(Spine|Chest|UpperChest|Neck|Head)|[LR]_(Shoulder|UpperArm|LowerArm))$/;
    for (const m of loco.matchAll(/bone: '(J_Bip_[A-Za-z_]+)'/g)) expect(m[1]).toMatch(upper);
  });

  it('4.9.6c-3: nur die Stand-/Lauf-Clips 01 – 04 behalten Brustkorb, Hals und Schlüsselbeine aus dem Clip (Kampf-Clips 08 – 13 nie)', () => {
    expect([...MOCAP_CLIP_TRUE].sort()).toEqual(['01_idle_hero', '02_walk', '03_jog', '04_sprint']);
    for (const id of MOCAP_IDS) if (/^(0[89]|1[0-3])_/.test(id)) expect(MOCAP_CLIP_TRUE.has(id)).toBe(false);
  });
});

describe('4.9.6b Anime-Takt und Trefferpause', () => {
  const uHit: [number, number] = [0.42, 0.56];

  it('Zuordnung der Angriffe: Einhand-Kette 10/11, Zweihand 12, Magie 13, Fäuste bleiben', () => {
    expect(mocapAttackOf('Melee_1H_Attack_Slice_Horizontal', 0)).toBe('10_attack_1h_a');
    expect(mocapAttackOf('Melee_1H_Attack_Slice_Horizontal', 1)).toBe('11_attack_1h_b');
    expect(mocapAttackOf('Melee_Dualwield_Attack_Chop', 2)).toBe('10_attack_1h_a');
    expect(mocapAttackOf('Melee_2H_Attack_Chop', 0)).toBe('12_attack_2h_heavy');
    expect(mocapAttackOf('Melee_1H_Attack_Jump_Chop', 0)).toBe('12_attack_2h_heavy');
    expect(mocapAttackOf('Ranged_Magic_Shoot', 0)).toBe('13_attack_magic');
    expect(mocapAttackOf('Melee_Unarmed_Attack_Punch_A', 0)).toBeNull();
    expect(mocapAttackOf('Melee_2H_Attack_Spinning', 0)).toBeNull();
    expect(mocapCombatIdle(false)).toBe('08_combat_idle_1h');
    expect(mocapCombatIdle(true)).toBe('09_combat_idle_2h');
  });

  it('der Clip-Schwung fällt genau auf das Trefferfenster der Engine, Verlauf steigt monoton', () => {
    for (const id of ['10_attack_1h_a', '11_attack_1h_b', '12_attack_2h_heavy', '13_attack_magic'] as const) {
      for (const f of [false, true]) {
        const sw = mocapMarks(id, f).swing!;
        expect(animeWarp(uHit[0], uHit, sw)).toBeCloseTo(sw[0], 6);
        expect(animeWarp(uHit[1], uHit, sw)).toBeCloseTo(sw[1], 6);
        expect(animeWarp(0, uHit, sw)).toBeCloseTo(Math.max(0, sw[0] - ANIME_TIMING.lead), 6);
        expect(animeWarp(1, uHit, sw)).toBeCloseTo(Math.min(1, sw[1] + ANIME_TIMING.tail), 6);
        let prev = -1;
        for (let u = 0; u <= 1.0001; u += 0.01) { const k = animeWarp(u, uHit, sw); expect(k).toBeGreaterThanOrEqual(prev - 1e-9); prev = k; }
      }
    }
  });

  it('Tempo-Kurve: gespanntes Ausholen beschleunigt, der Hieb ist der schnellste Abschnitt, das Auslaufen bremst', () => {
    const sw: [number, number] = [0.38, 0.44];
    const early = animeRate(0.05, uHit, sw), late = animeRate(uHit[0] - 0.02, uHit, sw);
    const strike = animeRate((uHit[0] + uHit[1]) / 2, uHit, sw);
    const out0 = animeRate(uHit[1] + 0.02, uHit, sw), out1 = animeRate(0.98, uHit, sw);
    expect(late).toBeGreaterThan(early);
    expect(out0).toBeGreaterThan(out1);
    // Verhältnis Ausholen-Beginn zu Mitte des Ausholens ≈ windup ÷ Mittel(windup, strike)
    const k = ANIME_TIMING.windup / ((ANIME_TIMING.windup + ANIME_TIMING.strike) / 2);
    // Ausholen als Kurve f(s) = k·s + (1 − k)·s² mit Anfangstempo k = windup ÷ Mittel(windup, strike): f'(s) ÷ f'(½) = k + 2(1 − k)s
    expect(early / animeRate(uHit[0] / 2, uHit, sw)).toBeCloseTo(k + 2 * (1 - k) * (0.05 / uHit[0]), 2);
    expect(ANIME_TIMING.windup).toBeCloseTo(0.85, 6);
    expect(ANIME_TIMING.strike).toBeGreaterThanOrEqual(1.45);
    expect(ANIME_TIMING.strike).toBeLessThanOrEqual(1.6);
    expect(strike).toBeGreaterThan(0);
  });

  it('Trefferpause 45 – 70 ms, schwere Treffer am oberen Rand', () => {
    for (const raw of [0, 0.02, 0.05, 0.1, 0.5]) {
      const t = mocapHitstop(raw, false);
      expect(t).toBeGreaterThanOrEqual(0.045); expect(t).toBeLessThanOrEqual(0.07);
    }
    expect(mocapHitstop(0.02, true)).toBe(0.07);
    expect(mocapHitstop(0.05, false)).toBeCloseTo(0.05, 6);
  });
});

describe('4.9.6b Klänge', () => {
  const man = JSON.parse(readFileSync('public/audio/496b/manifest.json', 'utf8')) as { sounds: Record<string, { files: string[]; loop: boolean; loopStart?: number; loopEnd?: number; dur: number[]; bus: string }> };
  const ids = [MOCAP_SFX.ambience, ...Object.values(MOCAP_SFX.step), MOCAP_SFX.dash, MOCAP_SFX.swingLight, MOCAP_SFX.swingHeavy, MOCAP_SFX.hitHeavy, MOCAP_SFX.magic];

  it('jede Kennung hat eine MP3 im Ergänzungs-Manifest (Pfade relativ zu public/audio)', () => {
    for (const id of ids) {
      const s = man.sounds[id];
      expect(s, id).toBeTruthy();
      for (const f of s.files) { expect(f.endsWith('.mp3')).toBe(true); expect(statSync(`public/audio/${f}`).size).toBeGreaterThan(1000); }
    }
  });

  it('Hafen-Atmosphäre: nahtlose Schleife mit Wickelrand, im Atmosphären-Bus', () => {
    const a = man.sounds[MOCAP_SFX.ambience];
    expect(a.loop).toBe(true);
    expect(a.bus).toBe('ambience');
    expect(a.loopStart!).toBeGreaterThan(0.1);
    expect(a.loopEnd! - a.loopStart!).toBeGreaterThan(20);
    expect(a.loopEnd!).toBeLessThan(a.dur[0]);
  });

  it('Stille vorn gekürzt, Lautheit angeglichen, Spitze unter 0 dBTP (Bericht des Erzeugers)', () => {
    const rep = JSON.parse(readFileSync('scripts/audio/audio-496b-verify.json', 'utf8')) as Record<string, { lufsOut: number; truePeakOut: number; cutLeadS: number }>;
    for (const id of ids) {
      expect(rep[id].truePeakOut).toBeLessThan(-0.5);
      if (rep[id].lufsOut > -60 && !id.includes('ambience') && !id.includes('step')) expect(Math.abs(rep[id].lufsOut + 14)).toBeLessThan(2.5);
    }
    expect(rep[MOCAP_SFX.swingLight].cutLeadS).toBeGreaterThan(0.1);
  });

  it('Auslöser: Hieb-Klang je Clip, Schritt-Variation in Tonhöhe und Pegel', () => {
    expect(mocapSwingSfx('10_attack_1h_a')).toBe(MOCAP_SFX.swingLight);
    expect(mocapSwingSfx('12_attack_2h_heavy')).toBe(MOCAP_SFX.swingHeavy);
    expect(mocapSwingSfx('13_attack_magic')).toBe(MOCAP_SFX.magic);
    const lo = stepVariation(0, 0), hi = stepVariation(1, 1);
    expect(lo.rate).toBeLessThan(1); expect(hi.rate).toBeGreaterThan(1);
    expect(hi.vol).toBeGreaterThan(lo.vol);
  });

  it('die Audio-Bank führt das Ergänzungs-Manifest zusammen und spielt Schleifen zwischen loopStart und loopEnd; Schritte wählen den Untergrund', () => {
    const bank = readFileSync('src/audio/AudioSampleBank.ts', 'utf8');
    expect(bank).toMatch(/496b\/manifest\.json/);
    expect(bank).toMatch(/src\.loopStart = loopAt/);
    const au = readFileSync('src/audio/audio.ts', 'utf8');
    // 4.9.8a: Schritte über STEP_CUES (= die eigenen Aufnahmen je Untergrund), die Hafen-Schleife spielt das Insel-Klangbild
    expect(au).toMatch(/STEP_CUES\[this\.surface\]/);
    expect(au).toMatch(/holz: MOCAP_SFX\.step\.holz, sand: MOCAP_SFX\.step\.sand, stein: MOCAP_SFX\.step\.stein/);
    expect(readFileSync('src/audio/islandSoundscape.ts', 'utf8')).toMatch(/MOCAP_SFX\.ambience/);
  });
});

describe('4.9.6b Kamera', () => {
  it('Sichtfeld-Kick: Sprint weich bis +4°, Dash +7° und rasch abklingend, zusammen nie über +8°; im Sprint etwas träger', async () => {
    const { CAM_FEEL, ShoulderCamRig } = await import('../src/graphics/shoulderCamRig');
    const rig = new ShoulderCamRig();
    rig.setStage('melee');
    for (let i = 0; i < 40; i++) rig.update(0.05, 1, false, 0, 8);
    expect(rig.kickFov).toBeCloseTo(CAM_FEEL.sprintFov, 1);
    expect(rig.followRate).toBeLessThan(CAM_FEEL.follow);
    rig.dash();
    expect(rig.kickFov).toBeLessThanOrEqual(CAM_FEEL.fovCap);
    for (let i = 0; i < 20; i++) rig.update(0.05, 0, false, 0, 0);
    expect(rig.dashK).toBeLessThan(0.01);
    rig.setStage('helm');
    rig.dash();
    expect(rig.dashK).toBeLessThan(0.01);
  });
});

describe('4.9.6b Schutzregeln', () => {
  it('nur die Spielfigur trägt Mocap – Editor, Vorschau und NPCs bleiben bei KayKit (C2.5-Posen)', () => {
    const files = ['src/entities/player/playerFoot.ts', 'src/ui/editor.ts', 'src/world/showcaseStage.ts', 'src/world/editorStage.ts'];
    const hits = files.filter((f) => { try { return /setMocap\(true\)/.test(readFileSync(f, 'utf8')); } catch { return false; } });
    expect(hits).toEqual(['src/entities/player/playerFoot.ts']);
    expect(readFileSync('src/entities/character/character.ts', 'utf8')).toMatch(/mocapOn = false;/);
  });

  it('Bündel und Klänge laden erst nach dem Hauptmenü und nie im Vorab-Paket', () => {
    const vc = readFileSync('vite.config.ts', 'utf8');
    expect(vc).toMatch(/\*\*\/assets\/characters\/\*\*/);
    expect(vc).toMatch(/\*\*\/audio\/\*\*/);
    expect(readFileSync('src/entities/character/assets.ts', 'utf8')).toMatch(/loadMocap\(this\.hero\)/);
  });

  it('Marken passen zum Bündel (Dauer je Clip)', () => {
    for (const id of MOCAP_IDS) expect(MOCAP_MARKS[id].dur).toBeGreaterThan(0.4);
  });
});
