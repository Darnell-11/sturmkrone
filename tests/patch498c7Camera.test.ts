// Patch 4.9.8c-7 · Black-Flag-Kamera: WASD strikt aus der waagerechten Kamera-Gierung, weicher Drehpunkt auf Treppen, starre Mitnahme an Deck,
// asymmetrischer Arm (heran sofort, zurück 0,25 – 0,30 s), Innenraum 1,8 – 2,1 m, Figur halbdurchsichtig unter 0,7 m.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cameraNearFade, FOOT_ARM, NEAR_FADE } from '../src/graphics/cameraRig';
import { CAM_STAGES, FOOT_CAM, INTERIOR_CAM, PIVOT_SMOOTH, PivotSmoother, walkYawOf } from '../src/graphics/shoulderCamRig';

const world = readFileSync('src/world/seaWorld.ts', 'utf8');
const foot = readFileSync('src/entities/player/playerFoot.ts', 'utf8');

/** Laufrichtung (Welt, x/z) aus Kamera-Gierung und Eingabe – dieselbe Basis wie `PlayerFoot.update` */
function moveDir(camYaw: number, mx: number, my: number): [number, number] {
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw), rx = -Math.cos(camYaw), rz = Math.sin(camYaw);
  const dx = fx * my + rx * mx, dz = fz * my + rz * mx, l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
}

describe('4.9.8c-7 Kamera · entkoppeltes Laufen', () => {
  it('WASD folgt nur der Wunsch-Gierung der Kamera (Stufen-Seitwinkel eingerechnet), nie Zoom, Arm, Schulter oder Neigung', () => {
    expect(walkYawOf(1, 0, false)).toBe(1);
    expect(walkYawOf(1, CAM_STAGES.deckBattle.yawOffset, false)).toBeCloseTo(1 + CAM_STAGES.deckBattle.yawOffset, 12);
    expect(walkYawOf(1, 0.5, true)).toBe(1);
    expect(walkYawOf(Number.NaN, 0.5, false)).toBe(0);
    expect(walkYawOf(1, Number.NaN, false)).toBe(1);
    // W läuft von der Kamera weg: Kamera steht bei −(sin, cos)·d hinter der Figur
    for (const yaw of [0, 0.7, -2.4, 3.1]) {
      const [dx, dz] = moveDir(walkYawOf(yaw, 0, false), 0, 1);
      expect(dx).toBeCloseTo(Math.sin(yaw), 9);
      expect(dz).toBeCloseTo(Math.cos(yaw), 9);
      // D steht senkrecht dazu (rechts), gleiches Tempo
      const [sx, sz] = moveDir(walkYawOf(yaw, 0, false), 1, 0);
      expect(dx * sx + dz * sz).toBeCloseTo(0, 9);
    }
    // die Welt übergibt die Lauf-Gierung, nicht die Figuren-Gierung
    expect(world).toMatch(/f\.update\(dt, input, this\.walkYaw\(\), this\.groundProxy/);
    expect(world).toMatch(/walkYawOf\(this\.footYaw, this\.camRig\.yawOffset, !!this\.deckGround\?\.inCabin\)/);
    // Mitschwenken nur nahe der Blickrichtung (seitliches Laufen dreht die Kamera nicht: kein Kreislauf bei gehaltenem A/D)
    expect(world).toMatch(/f\.yaw - this\.walkYaw\(\) \+ Math\.PI/);
    expect(world).toMatch(/Math\.abs\(diff\) < 0\.6\) this\.footYaw \+=/);
    // die Figur rechnet ihre Laufrichtung nur aus dieser Gierung
    expect(foot).toMatch(/const fx = Math\.sin\(camYaw\), fz = Math\.cos\(camYaw\);/);
  });

  it('Treppen: Drehpunkt gleitet weich nach (Stufe bleibt hart), große Sprünge setzen zurück, im Stand 0 cm Drift', () => {
    const p = new PivotSmoother();
    // Stufe 0,3 m hinauf: die Kamera steht zuerst 0,3 m tiefer und holt in ≈ 0,3 s auf
    expect(p.step(0.3, 1 / 60)).toBeLessThan(0);
    let t = 1 / 60;
    while (p.lag < -0.03 && t < 2) { p.step(0, 1 / 60); t += 1 / 60; }
    expect(t).toBeGreaterThan(0.12);
    expect(t).toBeLessThan(0.45);
    // im Stand: nach einer Sekunde exakt 0 (keine Drift)
    for (let i = 0; i < 60; i++) p.step(0, 1 / 60);
    expect(p.lag).toBe(0);
    // gleichmäßiges Treppensteigen (0,8 m/s senkrecht): kleiner, fester Nachlauf
    for (let i = 0; i < 120; i++) p.step(0.8 / 60, 1 / 60);
    expect(p.lag).toBeLessThan(-0.05);
    expect(p.lag).toBeGreaterThan(-0.15);
    // Versatz gedeckelt, Teleport/Leiter setzt zurück, NaN-fest
    for (let i = 0; i < 10; i++) p.step(1.2, 1 / 60);
    expect(p.lag).toBeGreaterThanOrEqual(-PIVOT_SMOOTH.max);
    expect(p.step(5, 1 / 60)).toBe(0);
    expect(p.step(Number.NaN, 1 / 60)).toBe(0);
    // die Welt zieht die Bewegung des Decks ab und nutzt den geglätteten Drehpunkt für Linse, Arm-Anker und Blickpunkt
    expect(world).toMatch(/ownDy = a\.y - this\.pivotPrevY/);
    expect(world).toMatch(/pyC \+ hgt \+ Math\.sin\(fPitch\) \* distF/);
    expect(world).toMatch(/this\.camAnchor\.set\(px \+ rx \* 0\.5, pyC \+ Math\.min\(hgt, 1\.6\)/);
    // 4.9.8c-8: auch in der Kajüte auf Augenhöhe (flacher Schulterblick)
    expect(world).toMatch(/cam\.lookAt\([^\n]*pyC \+ FOOT_CAM\.lookY/);
  });

  it('an Deck 0 cm Rutschen: die Linse fährt Seitenlage UND Hub des Decks voll mit', () => {
    expect(world).toMatch(/this\.footWant\.x \+= px - a\.x; this\.footWant\.y \+= py - a\.y; this\.footWant\.z \+= pz - a\.z;/);
    expect(world).not.toMatch(/\(py - a\.y\) \* 0\.8/);
  });

  it('Rahmen, Kollision und Nahblende nach Vorgabe', () => {
    for (const st of ['explore', 'melee', 'deckBattle'] as const) {
      expect(CAM_STAGES[st].dist).toBeGreaterThanOrEqual(2.8);
      expect(CAM_STAGES[st].dist).toBeLessThanOrEqual(3.3);
      expect(CAM_STAGES[st].side).toBeGreaterThanOrEqual(0.25);
      expect(CAM_STAGES[st].side).toBeLessThanOrEqual(0.32);
    }
    expect(INTERIOR_CAM.dist).toBeGreaterThanOrEqual(1.8);
    expect(INTERIOR_CAM.dist).toBeLessThanOrEqual(2.1);
    expect(FOOT_CAM.lookY).toBeGreaterThanOrEqual(1.4);
    // 4.9.8c-8: nie ruckartig heran – erst ein Sprung über 1 m (echte Wand) greift sofort, sonst zieht der Arm gedämpft ein
    expect(FOOT_ARM.jumpIn).toBeGreaterThanOrEqual(1);
    expect(FOOT_ARM.pullIn).toBeLessThanOrEqual(20);
    // zurück: kritisch gedämpft, 95 % in 0,25 – 0,30 s ((1 + u)·e^(−u) = 0,05 bei u ≈ 4,74)
    const t95 = 4.744 / FOOT_ARM.easeOut;
    expect(t95).toBeGreaterThanOrEqual(0.25);
    expect(t95).toBeLessThanOrEqual(0.3);
    // halbdurchsichtig ab 0,7 m, ganz weg erst knapp vor dem Kopf
    expect(NEAR_FADE.start).toBe(0.7);
    expect(cameraNearFade(0.71)).toBe(0);
    const half = cameraNearFade(0.5);
    expect(half).toBeGreaterThan(0.3);
    expect(half).toBeLessThan(0.7);
    // Unterdeck und Kapitänskajüte zählen als Innenraum
    expect(world).toMatch(/\|\| \(!!rdg && rd\.zone === 3\) \|\| inCab;/);
  });

  it('Kajüte: ihr Raum ist für die Kamera frei, auch unter hohen Achterkastellen (Linienschiff, Leviathan)', () => {
    // vorher war das ganze Kastell fest – mit 5,45 m Kastellhöhe klappte die Kamera auf 0,3 m über die Figur zusammen
    expect(world).toMatch(/cabFree = !!room && lz >= room\.z0 && lz <= room\.z1 && Math\.abs\(lx\) <= room\.half/);
    expect(world).toMatch(/if \(q && !cabFree && lz >= q\.z0 - 0\.3/);
    // 4.9.8c-8: flacher Schulterblick (Neigung ≤ 0,22 rad) unter dem stehenden Dach: Linse ~2 m vom Kopf, keine Nahblende
    expect(INTERIOR_CAM.pitchMax).toBeLessThanOrEqual(0.25);
    const pitch = INTERIOR_CAM.pitchMax, d = INTERIOR_CAM.dist, toHead = Math.hypot(d * Math.cos(pitch), 1.4 + d * Math.sin(pitch) - 1.45);
    expect(toHead).toBeGreaterThanOrEqual(1.8);
    expect(toHead).toBeLessThanOrEqual(2.1);
    expect(cameraNearFade(toHead)).toBe(0);
  });
});
