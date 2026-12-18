import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { SHIP_CLASSES } from '../src/data/ships';
import { GM_KEEL, gmKeelAir, gmKeelDepth } from '../src/data/berthPlan';
import { keelDraftOf } from '../src/entities/ship/hullMath';
import { seaBankAt, seaDepthAt, seaHash, seaNoise, visibleSeaDepth } from '../src/data/oceanLook';

const fregatte = SHIP_CLASSES.find((c) => c.id === 'fregatte')!;

describe('4.9.8c-2 Gold-Master am Steg: Kiel gegen den sichtbaren Hafenboden', () => {
  it('CPU-Zwilling des Hafenbodens: dieselben Zeilen wie im Meeres-Shader (Hash, Rauschen, Sandbänke, Tiefe)', () => {
    const o = readFileSync('src/world/ocean.ts', 'utf8');
    expect(o).toContain('float skHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }');
    expect(o).toContain('vec2 i = floor(p); vec2 fr = fract(p); fr = fr * fr * (3.0 - 2.0 * fr);');
    expect(o).toContain('float skSb = skNoise(vSkW.xz * 0.021 + 5.3) * 0.62 + skNoise(vSkW.xz * 0.057 - 2.1) * 0.38;');
    expect(o).toContain('float skBank = smoothstep(0.52, 0.74, skSb) * smoothstep(10.0, 45.0, sd) * (1.0 - smoothstep(60.0, 215.0, sd));');
    expect(o).toContain('float skZ = max(0.1 + sd * 0.042 + smoothstep(52.0, 235.0, sd) * 24.0 - skBank * (1.1 + sd * 0.028), 0.08);');
    // Wertebereiche und Zusammensetzung
    for (let i = 0; i < 200; i++) {
      const x = (i * 37.3) % 911 - 455, z = (i * 71.9) % 733 - 366, sd = (i * 13) % 256;
      const h = seaHash(x, z), n = seaNoise(x * 0.021, z * 0.021), b = seaBankAt(x, z, sd);
      expect(h).toBeGreaterThanOrEqual(0); expect(h).toBeLessThan(1);
      expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(1);
      expect(b).toBeGreaterThanOrEqual(0); expect(b).toBeLessThanOrEqual(1);
      expect(visibleSeaDepth(x, z, sd)).toBeCloseTo(seaDepthAt(sd, b), 12);
    }
    // Sandbänke nur zwischen 10 und 215 m Küstenabstand
    expect(seaBankAt(12.3, 45.6, 5)).toBe(0);
    expect(seaBankAt(12.3, 45.6, 230)).toBe(0);
  });

  it('Kieltiefe = Rumpflinie + Kielbalken (gemessen am Modell −1,643 m); Luft unter dem flachen Kiel', () => {
    expect(gmKeelDepth(fregatte)).toBeCloseTo(keelDraftOf(fregatte) + 0.26, 9);
    expect(gmKeelDepth(fregatte)).toBeCloseTo(1.643, 2);
    expect(GM_KEEL.air).toBeGreaterThanOrEqual(0.39 + 0.5);
    // flacher Boden 3 m: überall gleich
    const pose = { x: 10, z: -20, heading: Math.PI };
    expect(gmKeelAir(pose, fregatte, () => 3)).toBeCloseTo(3 - gmKeelDepth(fregatte), 9);
    // Böschung längs z: das flache Ende entscheidet – bis zur Hacke (0,95 · L/2 = 18,05 m; das Modell hat volle Kieltiefe bis z −17,3)
    expect(GM_KEEL.flat * fregatte.L / 2).toBeGreaterThan(17.33);
    const slope = (_x: number, z: number) => 1 + Math.max(0, z + 20) * 0.2;
    const a0 = gmKeelAir({ x: 0, z: 0, heading: 0 }, fregatte, slope);
    expect(a0).toBeCloseTo(1 + (20 - 18.05) * 0.2 - gmKeelDepth(fregatte), 6);
    // Böschung quer: die Seitenlinien (2 m neben dem Kiel) zählen mit voller Kieltiefe
    const across = (x: number) => 4 - Math.max(0, x) * 0.5;
    expect(gmKeelAir({ x: 0, z: 0, heading: 0 }, fregatte, across)).toBeCloseTo(4 - 2 * 0.5 - gmKeelDepth(fregatte), 6);
    // Bug in die andere Richtung: dieselbe Kiellinie, dieselbe Luft
    expect(gmKeelAir({ x: 0, z: 0, heading: Math.PI }, fregatte, slope)).toBeCloseTo(a0, 6);
  });

  it('Liegeplatz-Suche: Gold-Master längsseits mit Kielprüfung, alle anderen Schiffe unverändert (Gangway an der Spitze)', () => {
    const d = readFileSync('src/world/dockingSystem.ts', 'utf8');
    expect(d).toContain('const depth = s.model.entry && this.host.floorDepth ? this.host.floorDepth : null;');
    // 4.9.8c-5: Bug an der Spitze bzw. `bowOverhang` darüber hinaus; volle Luft `GM_KEEL.air`, knapper bis `GM_KEEL.min` nur mit Umweg-Kosten
    expect(d).toContain('let cost = depth ? Math.abs(u - (len - L / 2 + bowOverhang(L))) : Math.abs(top - (len - 4)) + 0.15 * Math.abs(u - (len - 4));');
    expect(d).toContain('if (air < GM_KEEL.min) continue;');
    expect(d).toContain('if (air < GM_KEEL.air) { cost += GM_KEEL.minCost; if (cost >= bestCost) continue; }');
    expect(GM_KEEL.min).toBeGreaterThanOrEqual(0.5 + 0.3);
    expect(d).toMatch(/\|\$\{s\.model\.entry \? 'gm' : ''\}`/);
    const w = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(w).toContain('floorDepth: (x, z) => visibleSeaDepth(x, z, this.env.ocean.shoreDist(x, z)),');
  });

  it('Gangway: auf der Brücke gilt die Brücke (kein Deckshöhen-Sprung an der Pforte), die Figur fährt mit der Planke mit', () => {
    const w = readFileSync('src/world/seaWorld.ts', 'utf8');
    // der Schiffsraum gibt die Figur frei, solange eine Brücke unter ihr liegt (sonst 0,5 m Fallen/Springen an der Bordwand)
    expect(w).toContain('const br = climbing ? null : this.composite.bridgeUnder(f.x, f.z, f.y, this.bridgeSL);');
    expect(w).toContain('if (br) { r.on = false; r.flip = 0; r.deck = null; return; }');
    // Mitfahren: gleicher Anteil der (gestreckten) Planke, gleiche Querlage, Höhe der Planke – vor dem Fuß-Schritt
    expect(w).toMatch(/this\.carryDeck\(\);[\s\S]{0,200}this\.carryBridge\(\);[\s\S]{0,800}f\.update\(dt, input/);
    expect(w).toContain('const fr = b.f, s = h.t * fr.len;');
    expect(w).toContain('f.y = frameHeight(fr, s);');
    const ig = readFileSync('src/world/islandGround.ts', 'utf8');
    expect(ig).toContain('bridgeUnder(x: number, z: number, y: number, out: { s: number; l: number }): BridgeRt | null {');
    // Watwege tragen nicht mit (ihr Boden ist das Gelände)
    expect(w).toContain("bh.b = br && br.def.kind !== 'wade' && f.fighter.grounded ? br : null;");
  });

  it('Unterdeck-Laterne: das Kajütenlicht folgt der Figur in Zone 3 (feste Lichtzahl, kein neues Licht, Rückkehr erst wenn erloschen)', () => {
    const w = readFileSync('src/world/seaWorld.ts', 'utf8');
    expect(w).not.toContain('new PointLight');
    expect(w).toContain('const LOW_DECK_LAMP = { below: 0.75, aft: 4, fore: 1.8, follow: 2.5, intensity: 5 } as const;');
    expect(w).toContain('low = !!lo && !inCab && this.rider.on && this.rider.zone === 3;');
    expect(w).toContain('else if (cabLight.intensity < 0.05 && cabLight.position.y !== home.y) cabLight.position.copy(home);');
    expect(w).toContain('cabLight.intensity += ((inCab ? 4.5 : low ? LOW_DECK_LAMP.intensity : 0) - cabLight.intensity) * Math.min(1, frameDt * 6);');
    // Achterdeck: Oberlicht als mattes Rauchglas mit Messinggraten, Truhen mit Messingbändern (vorhandene Materialien, kein neues Programm)
    const b = readFileSync('src/entities/ship/shipBuilder.ts', 'utf8');
    expect(b).toContain("const skyGlass = toon({ color: '#18282B', roughness: 0.8 });");
    expect(b).toContain("const chestMat = toon({ color: '#8A5A34', map: planksTex });");
    expect(b).toMatch(/rib\.quaternion\.setFromUnitVectors\(_ribZ, _ribDir\.set/);
  });
});
