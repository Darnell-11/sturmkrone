// Patch 4.9.8a-Final – Wellen auf festem Land, Anlegesperre im Orkan, Orkan rund um die Uhr, Kräfte am Steuer
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataTexture } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { ankerHeight, landCalmMask, LAND_SEAL, setAnkerFine, type AnkerFine } from '../src/world/anker/ankerField';
import { Ocean } from '../src/world/ocean';
import { isWater, LAND_SOLID_Y, playerWaterY } from '../src/data/waterWalk';
import { ORKAN, ORKAN_CAM, ORKAN_DOCK_MSG, ORKAN_HELM, ORKAN_SKY, orkanDockBlocked, WEATHER } from '../src/data/world';
import { SHIP_CLASSES } from '../src/data/ships';
import { maxYawRate } from '../src/naval/shipMotion';
import { ORKAN_AUDIO } from '../src/audio/islandSoundscape';
import { THUNDER } from '../src/audio/audio';

const DIR = join(__dirname, '..', 'public', 'assets', 'world', 'harbor_496d', 'anker');
const src = (f: string) => readFileSync(join(__dirname, '..', 'src', f), 'utf8');
const blank = () => { const t = new DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); t.needsUpdate = true; return t; };
/** Ankerglück liegt bei (0, 160); die Punkte unten sind Inselkoordinaten */
const AX = 0, AZ = 160;

/** Mindestens zehn Landpunkte: Kaikante, Strandübergang, tiefe Gassen, Markt, Unterstadt */
const LAND: [string, number, number][] = [
  ['Kai West', -30, -98], ['Kai Mitte', -6, -100], ['Kai Ost', 38, -99], ['Kaikante Hafengasse', -8.5, -100],
  ['Hafengasse', -10, -90], ['Markt', -20, -68], ['Westgasse', -50, -66], ['Quergasse', -74, -77],
  ['Lagunenweg (Strand)', -80, -93], ['Schmugglergasse', -104, -65], ['Kontorgasse', 22, -75], ['Kaigasse', 61.5, -82],
  ['Gasse (Unterstadt)', -33, -42], ['Hangstraße', 6, -45],
];

let fine: AnkerFine;
let ocean: Ocean;
let calm: Uint8Array;
beforeAll(() => {
  const bin = readFileSync(join(DIR, 'terrain.bin'));
  fine = setAnkerFine(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  calm = landCalmMask(fine);
  ocean = new Ocean();
  ocean.uniforms.uWaterN.value = blank();
  const core = new Uint8Array(fine.nx * fine.nz);
  ocean.setLandMask(core, fine.nx, fine.nz, AX + fine.x0 - 0.5, AZ + fine.z0 - 0.5, calm);
});

describe('4.9.8a-Final: Wellen auf festem Land', () => {
  it('die Dämpfung ist 1 über Land und fällt vor der Küste über LAND_SEAL.ramp auf 0', () => {
    let land = 0, open = 0;
    for (let i = 0; i < fine.nx * fine.nz; i++) {
      if (fine.h[i] > LAND_SEAL.land * 100) { expect(calm[i]).toBe(255); land++; } else if (calm[i] === 0) open++;
    }
    expect(land).toBeGreaterThan(1000);
    expect(open).toBeGreaterThan(1000);
  });

  it('an ≥ 10 Landpunkten: Orkan-Wellen über mehrere Zyklen ohne Wirkung (Wasser 0, Figur nie angehoben)', () => {
    expect(LAND.length).toBeGreaterThanOrEqual(10);
    const wave = WEATHER.orkan.waves;
    for (const [name, lx, lz] of LAND) {
      const x = AX + lx, z = AZ + lz, g = ankerHeight(lx, lz);
      expect(g, name).toBeGreaterThan(LAND_SOLID_Y);
      expect(ocean.landCalm(x, z), name).toBe(0);
      // 60 s Orkan in Viertelsekunden: mehrere volle Wellenzyklen (Perioden 4 – 14 s)
      for (let t = 0; t <= 60; t += 0.25) {
        expect(Math.abs(ocean.heightAt(x, z, t, wave)), name).toBeLessThan(1e-9);
        const wy = playerWaterY(g, ocean.heightAt(x, z, t, wave));
        expect(Number.isNaN(wy), name).toBe(true);
        expect(isWater(g, wy), name).toBe(false);
      }
    }
  });

  it('auch ohne Dämpfung (Kai-Kante, höchster Kamm) zählt die Welle auf festem Grund nicht', () => {
    for (let t = 0; t < 30; t += 0.5) expect(Number.isNaN(playerWaterY(1.3, 4.3 + Math.sin(t)))).toBe(true);
    expect(playerWaterY(-1.5, 0.8)).toBe(0.8);
    expect(playerWaterY(Number.NaN, 0.8)).toBe(0.8);
  });

  it('das Hafenbecken vor den Stegen tobt ungedämpft (Dämpfung 1, Wellen wie auf offener See)', () => {
    const bare = new Ocean();
    bare.uniforms.uWaterN.value = blank();
    const x = AX - 6, z = AZ - 130;
    expect(ankerHeight(-6, -130)).toBeLessThan(0);
    expect(ocean.landCalm(x, z)).toBe(1);
    let peak = 0;
    for (let t = 0; t < 30; t += 0.25) {
      const h = ocean.heightAt(x, z, t, WEATHER.orkan.waves);
      expect(h).toBeCloseTo(bare.heightAt(x, z, t, WEATHER.orkan.waves), 9);
      peak = Math.max(peak, Math.abs(h));
    }
    expect(peak).toBeGreaterThan(1.5);
  });

  it('Shader und CPU dämpfen mit demselben Kanal (G der Landmaske)', () => {
    const o = src('world/ocean.ts');
    expect(o).toMatch(/skCalm = 1\.0 - texture2D\(uLandMask, skLv\)\.g/);
    expect(o).toMatch(/o\.y \* this\.landCalm\(x, z\)/);
    expect(src('world/seaWorld.ts')).toMatch(/playerWaterY\(this\.groundProxy\.height\(f\.x, f\.z, f\.y\), this\.env\.heightAt\(f\.x, f\.z\)\)/);
  });
});

describe('4.9.8a-Final: Anlegen im Orkan', () => {
  it('Anlegen ist nur im Orkan gesperrt, mit Meldung', () => {
    expect(orkanDockBlocked(WEATHER.orkan.fury)).toBe(true);
    for (const id of ['klar', 'bewoelkt', 'nebel', 'regen', 'sturm'] as const) expect(orkanDockBlocked(WEATHER[id].fury)).toBe(false);
    expect(ORKAN_DOCK_MSG).toContain('Anlegen im Orkan unmöglich');
    const w = src('world/seaWorld.ts');
    expect(w).toMatch(/if \(this\.dockLocked\(\)\) \{[\s\S]{0,140}this\.onMessage\(ORKAN_DOCK_MSG\)/);
  });

  it('Ablegen bleibt erlaubt (der Ablege-Weg fragt die Sperre nie)', () => {
    const w = src('world/seaWorld.ts');
    const i = w.indexOf('  castOff() {');
    expect(i).toBeGreaterThan(0);
    expect(w.slice(i, i + 400)).not.toMatch(/dockLocked|orkanDockBlocked/);
    expect(src('world/dockingSystem.ts')).not.toMatch(/dockLocked|orkanDockBlocked/);
  });
});

describe('4.9.8a-Final: Orkan rund um die Uhr, Steuer, Klang', () => {
  it('Sturmhimmel in #05080d … #101720, Licht trüb, Nebel dicht', () => {
    const lum = (c: number) => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
    for (const c of [ORKAN_SKY.zenith, ORKAN_SKY.horizon, ORKAN_SKY.cloudShade]) {
      expect(lum(c)).toBeGreaterThanOrEqual(lum(0x05080d));
      expect(lum(c)).toBeLessThanOrEqual(lum(0x101720));
    }
    expect(ORKAN_SKY.sunI).toBeLessThan(0.5);
    expect(ORKAN_SKY.fogFar).toBeLessThan(400);
    const e = src('world/environment.ts');
    // Sonne, Mond, Sterne und Abendrot gehen im Orkan ganz aus (alle Uhrzeiten), Lichtstrahlen ebenso
    expect(e).toMatch(/su\.uSunVis\.value \*= off; su\.uMoonVis\.value \*= off; su\.uStars\.value \*= off/);
    expect(e).toMatch(/\* \(1 - fk\);/);
  });

  it('der Sturm (ohne Orkan) bleibt unverändert', () => {
    expect(WEATHER.sturm).toMatchObject({ waves: 2.7, light: 0.36, cloudDark: 0.88, fury: 0, lightning: 8 });
  });

  it('Steuer: Gier-Stöße bleiben unter einem Drittel der Drehrate jedes Schiffs (Gegenlenken hält den Kurs)', () => {
    // der Stoß ist ein Anteil der eigenen Drehrate (`yawK` · maxYawRate): unter einem Drittel für jede Klasse und jedes Tempo
    expect(ORKAN_HELM.yawK).toBeGreaterThan(0.15);
    expect(ORKAN_HELM.yawK).toBeLessThan(1 / 3);
    for (const c of SHIP_CLASSES) expect(maxYawRate(c.L, 1 - ORKAN_HELM.rudder, 1, 1, 8), c.id).toBeGreaterThan(0);
    expect(src('entities/ship/ship.ts')).toMatch(/H\.yawK \* yawMax \* k \* g \* dt/);
    expect(ORKAN_HELM.rudder).toBeGreaterThan(0);
    expect(ORKAN_HELM.rudder).toBeLessThan(0.5);
    // nur das eigene Schiff, nur ohne Raid/Prolog
    expect(src('world/seaWorld.ts')).toMatch(/s\.orkanHelm = this\.raid \|\| this\.prologue \? 0 : this\.env\.weather\.p\.fury;/);
  });

  it('Kamera-Stöße dezent, Klang voller, Donner schwerer', () => {
    expect(ORKAN_CAM.slam).toBeLessThan(0.5);
    expect(ORKAN_CAM.bolt).toBeLessThan(0.5);
    expect(ORKAN_AUDIO.wind).toBeGreaterThan(0.3);
    expect(ORKAN_AUDIO.rain).toBeGreaterThan(0.22);
    expect(ORKAN_AUDIO.creak).toBeGreaterThan(0);
    expect(THUNDER.orkanVol).toBeGreaterThan(0.22);
    expect(ORKAN.dockLock).toBeGreaterThan(0);
    expect(ORKAN.dockLock).toBeLessThan(1);
  });
});
