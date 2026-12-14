// Patch 4.9.8b-Polish – Laufhaltung, Schrittweite statt Zeitraffer, feste Füße im Stand, Zweihand-Wache, Haut- und Stoffoberflächen.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FOOT_PIN, GAIT_LEAN, RUN_POSTURE } from '../src/data/characterRig';
import { MOCAP_LOCO_SCALE, MOCAP_STRIDE, mocapAttackOf, mocapGait, mocapLocoFor, mocapLocoScale, mocapNaturalSpeed, mocapStride } from '../src/data/mocap496b';
import { SURFACE_DETAIL, detailTexel, type DetailKind } from '../src/entities/character/heroSurfaceDetail';

const SRC = join(__dirname, '..', 'src');
const read = (p: string) => readFileSync(join(SRC, p), 'utf8');

describe('Teil 1 – Bewegung des Helden', () => {
  it('Vorlage: Joggen 7 – 10°, Sprint 12 – 16°; kein fester Nacken-Zurück mehr (Kopf geregelt waagrecht)', () => {
    expect(GAIT_LEAN.jogDeg).toBeGreaterThanOrEqual(7); expect(GAIT_LEAN.jogDeg).toBeLessThanOrEqual(10);
    expect(GAIT_LEAN.sprintDeg).toBeGreaterThanOrEqual(12); expect(GAIT_LEAN.sprintDeg).toBeLessThanOrEqual(16);
    expect(GAIT_LEAN.neckBack).toBe(0);
    expect(RUN_POSTURE.headSplit[0] + RUN_POSTURE.headSplit[1]).toBeCloseTo(1, 9);
    expect(RUN_POSTURE.maxHead).toBeLessThanOrEqual(0.4);
  });

  it('Gehen bleibt Gold-Referenz: Abspielgrenzen und Schrittweite unverändert', () => {
    expect(MOCAP_LOCO_SCALE['02_walk']).toEqual([0.92, 1.22]);
    expect(MOCAP_STRIDE['02_walk']).toBeUndefined();
    for (const female of [false, true]) {
      const g = mocapGait(female, 1);
      expect(mocapStride('02_walk', g.walk, female, 1)).toBe(1);
    }
  });

  it('Joggen und Sprint im natürlichen Takt: Arme 1:1 zum Schritt, höchstens 1,2× / 1,12× Abspieltempo, Tempo bleibt 3,95 / 6,2 m/s', () => {
    for (const female of [false, true]) {
      const g = mocapGait(female, 1);
      expect(g.jog).toBeCloseTo(3.95, 6); expect(g.sprint).toBeCloseTo(6.2, 6);
      for (const [id, v] of [['03_jog', g.jog], ['04_sprint', g.sprint]] as const) {
        const ts = mocapLocoScale(id, v, female, 1), st = mocapStride(id, v, female, 1);
        expect(ts).toBeLessThanOrEqual(id === '03_jog' ? 1.2 : 1.12);
        expect(st).toBeGreaterThanOrEqual(1); expect(st).toBeLessThanOrEqual(MOCAP_STRIDE[id]!);
        expect(mocapNaturalSpeed(id, female, 1) * ts * st).toBeCloseTo(v, 6);
        // Schritte je Minute: Joggen unter 200 (vorher 233), Sprint unter 270 (vorher 300)
        const spm = (id === '03_jog' ? 2 / 0.733 : 2 / 0.533) * ts * 60;
        expect(spm, id).toBeLessThan(id === '03_jog' ? 200 : 270);
      }
    }
  });

  it('feste Füße im ruhigen Stand: eingeblendet, beim Losgehen schnell weg; Hüfte trägt die Verlagerung', () => {
    expect(FOOT_PIN.out).toBeGreaterThan(FOOT_PIN.in);
    expect(FOOT_PIN.maxSpeed).toBeLessThan(0.3);
    const rig = read('entities/character/rig/characterRig.ts');
    expect(rig).toContain('this.pinHip');
    expect(rig).toContain('private strideLayer(');
    const ch = read('entities/character/character.ts');
    expect(ch).toMatch(/PIN_CLIP = \/\^\(mc:01_idle_hero/);
  });
});

describe('Teil 2 – Zweihandwaffen', () => {
  it('Wache gilt auch unter Mocap ganz (nicht mehr × rigKeep), Griffpunkt nie im Rumpf, Ellbogen-Pol wandert nach außen', () => {
    const rig = read('entities/character/rig/characterRig.ts');
    expect(rig).toContain("this.guardW += ((gs && !this.busy && this.grounded ? 1 : 0) - this.guardW)");
    expect(rig).toContain('this.torsoOut(_hT, TORSO_R * this.torsoS)');
    expect(rig).toMatch(/dep = this.armDepth\(ua, la, hn\)/);
    expect(rig).toContain("if (dep > 0) this.elbowSweep(ua, la, hn, slot, L, dep)");
  });
});

describe('Teil 4 – Haut- und Stoffoberflächen ohne neue Shader', () => {
  const kinds: DetailKind[] = ['skin', 'cloth'];
  it('geteilte Detail-Texturen zusammen unter 0,3 MB (mit Mip-Stufen)', () => {
    let bytes = 0;
    for (const k of kinds) bytes += SURFACE_DETAIL[k].size ** 2 * 4 * (4 / 3);
    expect(bytes).toBeLessThan(0.3 * 1024 * 1024);
  });

  it.each(kinds)('%s: nahtlos kachelbar, Rauheit im Zielband', (k) => {
    const n = SURFACE_DETAIL[k].size, o = { h: 0, r: 0, ao: 0 }, o2 = { h: 0, r: 0, ao: 0 };
    let sum = 0, cnt = 0, seam = 0;
    for (let y = 0; y < n; y += 3) for (let x = 0; x < n; x += 3) { detailTexel(k, x / n, y / n, o); sum += o.r; cnt++; }
    for (let i = 0; i < n; i++) {
      detailTexel(k, 0, i / n, o); detailTexel(k, 1, i / n, o2); seam = Math.max(seam, Math.abs(o.h - o2.h));
      detailTexel(k, i / n, 0, o); detailTexel(k, i / n, 1, o2); seam = Math.max(seam, Math.abs(o.h - o2.h));
    }
    expect(seam).toBeLessThan(1e-6);
    const mean = sum / cnt;
    const band = k === 'skin' ? [0.66, 0.78] : [0.86, 0.95];
    expect(mean).toBeGreaterThanOrEqual(band[0]); expect(mean).toBeLessThanOrEqual(band[1]);
  });

  it('Werte am Figuren-Material: Haut-Spiegelung 0,35 – 0,45, Stoff 0,20 – 0,30, Stahl-Metall 0,75 – 0,88; nur Uniforms', () => {
    const kit = read('entities/character/heroKit.ts');
    const env = /HERO_ENV[^=]*= \{ skin: ([\d.]+), cloth: ([\d.]+), leather: ([\d.]+) \}/.exec(kit)!;
    expect(+env[1]).toBeGreaterThanOrEqual(0.35); expect(+env[1]).toBeLessThanOrEqual(0.45);
    expect(+env[2]).toBeGreaterThanOrEqual(0.2); expect(+env[2]).toBeLessThanOrEqual(0.3);
    expect(kit).toMatch(/steel: \{ r: 0\.8, m: 0\.8[0-8] \}/);
    // Haut-Rauheit: Faktor × Karten-Median 0,53 im Band 0,66 – 0,78
    const sk = +/skin: \{ r: ([\d.]+), m: 0 \}/.exec(kit)![1];
    expect(sk * 0.53).toBeGreaterThanOrEqual(0.66); expect(sk * 0.53).toBeLessThanOrEqual(0.78);
    expect(read('entities/character/heroSurfaceDetail.ts')).not.toMatch(/ShaderMaterial|onBeforeCompile|MeshPhysicalMaterial/);
  });
});

describe('Teil 5 – Pflanzkübel', () => {
  it('Erde liegt ≥ 4 cm unter der Randkrone, innere Steinkante reicht bis unter die Erde (kein Z-Fighting)', async () => {
    const { Batch } = await import('../src/world/anker/ankerGeo');
    const { PLANTER } = await import('../src/world/anker/ankerProps');
    for (const [top, r, n] of [[PLANTER.fountainTop, 0.55, 8], [PLANTER.bedTop, 0.98, 10], [PLANTER.patioTop, 0.95, 8]] as const) {
      const B = new Batch(0);
      B.planterTop('rand', 'erde', 0, top, 0, r, n, PLANTER.wall, PLANTER.sink, [1, 1, 1], [0.3, 0.2, 0.1]);
      const soil = B.geo('erde')!.getAttribute('position'), rim = B.geo('rand')!.getAttribute('position');
      let ySoil = -1e9, rimTop = -1e9, rimLow = 1e9;
      for (let i = 0; i < soil.count; i++) ySoil = Math.max(ySoil, soil.getY(i));
      for (let i = 0; i < rim.count; i++) { rimTop = Math.max(rimTop, rim.getY(i)); rimLow = Math.min(rimLow, rim.getY(i)); }
      expect(Math.abs(rimTop - ySoil)).toBeGreaterThanOrEqual(0.04);
      expect(rimTop).toBeCloseTo(top, 5);
      expect(rimLow).toBeLessThan(ySoil);
    }
  });

  it('alle Baum-Kübel nutzen die offene Oberseite, kein geschlossener Deckel mehr, Bäume stehen in der Erde', () => {
    const s = read('world/anker/ankerProps.ts');
    expect((s.match(/planterTop\(/g) ?? []).length).toBe(3);
    // alte flache Erdscheiben (Höhe 0,02 / 0,04 mit Deckel) gibt es nicht mehr
    expect(s).not.toMatch(/column\('(stein|koralle)', [^;]*, 0\.0[24], (8|10), true\)/);
    expect((s.match(/'frangipani', [^;]*PLANTER\.(fountainTop|bedTop|patioTop) - PLANTER\.sink/g) ?? []).length).toBe(3);
  });
});

describe('Teil 6 – Tierwelt', () => {
  it('Anzahlen: 3 Hunde, 4 Katzen, 16 Möwen, 12 Krabben, 35 Fische; Fische ≥ 1,0 m tief, Möwen fliegen bei 4 m auf und fehlen im Orkan', async () => {
    const { ANKER_LIFE } = await import('../src/data/ankerLifeBlueprint');
    const { FAUNA, faunaState } = await import('../src/life/lifeRules');
    const W = ANKER_LIFE.wildlife;
    expect(W.dogZones.length).toBe(3);
    expect(W.catZones.filter((c) => c.spots.length).length).toBe(4);
    expect(FAUNA.gulls).toBe(16);
    expect(W.crabZones.length * FAUNA.crabsPer).toBe(12);
    expect(W.fishZones.length * FAUNA.fishPer).toBe(35);
    expect(FAUNA.fishMinDepth).toBeGreaterThanOrEqual(1);
    for (const f of W.fishZones) expect(f.depth).toBeGreaterThanOrEqual(1);
    expect(FAUNA.gullFlee).toBe(4);
    const st = faunaState(13, 'orkan', {} as any);
    expect(st.gullsShown).toBe(0);
  });

  it('Hunde traben diagonal: vorn links = hinten rechts, vorn rechts = hinten links, Paare gegenläufig; im Stand still', async () => {
    const { dogLegAngles, DOG_HIPS } = await import('../src/life/islandWildlife');
    expect(DOG_HIPS.length).toBe(4);
    const o = [0, 0, 0, 0];
    for (let p = 0.1; p < 6.3; p += 0.7) {
      dogLegAngles(p, 1, o);
      expect(o[0]).toBeCloseTo(o[3], 9); expect(o[1]).toBeCloseTo(o[2], 9); expect(o[0]).toBeCloseTo(-o[1], 9);
    }
    dogLegAngles(1.2, 0, o);
    expect(o.every((a) => Math.abs(a) < 1e-12)).toBe(true);
  });

  it('Katzen-Schwanz in Ruhe als S: die Krümmung wechselt das Vorzeichen', async () => {
    const { catTailPose } = await import('../src/life/islandWildlife');
    const y = [0, 0, 0], p = [0, 0, 0];
    for (let t = 0; t < 20; t += 1.7) {
      catTailPose(t, false, 0, y, p);
      const d1 = y[1] - y[0], d0 = y[0];
      expect(Math.sign(d0)).not.toBe(Math.sign(d1));
      expect(Math.sign(y[2] - y[1])).not.toBe(Math.sign(d1));
    }
  });
});

describe('Teil 2b – welche Klassenwaffen zweihändig geführt werden', () => {
  it('alle 15 Klassenwaffen geprüft: zweihändig sind genau Großschwert und Langschwert (Axt, Hammer, Speer, Muskete gibt es nicht; Stäbe einhändig)', () => {
    const hw = read('entities/character/heroWeapons.ts');
    const ids = /HERO_WEAPON_IDS[^=]*= \[([^\]]+)\]/.exec(hw)![1].match(/'w_\w+'/g)!;
    expect(ids.length).toBe(15);
    expect(ids.some((i) => /axt|hammer|speer|hellebarde|muskete/.test(i))).toBe(false);
    expect(hw).toContain("if ((id === 'w_grossschwert' || id === 'w_langschwert') && typeof M.pommelY === 'number') g.userData.twoHand");
  });
});

describe('4.9.8b-Polish Teil 3b · Orkan-Eile mit dem Jog', () => {
  it('eiliges Tempo liegt über der Schwelle Gehen → Joggen (sonst Geh-Clip am Takt-Deckel, die Füße gleiten)', () => {
    const src = readFileSync(join(__dirname, '../src/life/townFolk.ts'), 'utf8');
    const hurry = Number(/hurry: ([0-9.]+),/.exec(src)?.[1]);
    expect(src).toContain('this.char.gait(_gait).jog * FOLK.hurry');
    for (const female of [false, true]) for (const sc of [0.92, 1, 1.085, 1.15]) {
      const g = mocapGait(female, sc), v = g.jog * hurry;
      expect(mocapLocoFor(v, '02_walk', g)).toBe('03_jog');
      // nicht so schnell, dass es in den Sprint kippt
      expect(mocapLocoFor(v, '03_jog', g)).toBe('03_jog');
    }
  });
});

describe('4.9.8b-Polish Teil 2b · Zweihandwaffen nie mit Einhand-Mocap', () => {
  it('Langklinge und Großschwert: Einhand-Hiebe werden zum Zweihand-Hieb, ohne Zweihänder bleibt die 10/11-Kombo', () => {
    for (const clip of ['Melee_1H_Attack_Slice_Horizontal', 'Melee_1H_Attack_Chop']) {
      for (const n of [0, 1, 2]) expect(mocapAttackOf(clip, n, true)).toBe('12_attack_2h_heavy');
      expect(mocapAttackOf(clip, 0)).toBe('10_attack_1h_a');
      expect(mocapAttackOf(clip, 1)).toBe('11_attack_1h_b');
    }
    const src = readFileSync(join(__dirname, '../src/entities/player/playerFoot.ts'), 'utf8');
    expect(src).toContain("mocapAttackOf(mv.clip, this.comboN, vis === 'zweihaender' || vis === 'langklinge')");
  });
});
