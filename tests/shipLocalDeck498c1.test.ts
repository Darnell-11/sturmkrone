// 4.9.8c-1: Schiffsraum als einzige Wahrheit an Bord – exakte Deckhöhe bei starker Krängung, Zonen 0–3 mit Luke und Treppe, Schwelle mit Spiel
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Euler, Matrix4, Quaternion, Scene, Vector3 } from 'three';
import { DeckGround, type DeckLocal } from '../src/world/islandGround';
import { lowerDeckLayout, lowerDeckFloorOf } from '../src/data/shipSockets';
import { deckHeightOf } from '../src/entities/ship/bowRig';
import { SHIP_CLASSES } from '../src/data/ships';
import { SeaSpray, sprayShelterK } from '../src/world/seaSpray';

const FREG = SHIP_CLASSES.find((c) => c.id === 'fregatte')!;
const D = deckHeightOf(FREG);

/** Prüf-Schiff im Format von `Ship` (Fregatte, Achterkastell mit Kajüte, Luke mit Treppe bei z 4 → Unterdeck) */
function testShip() {
  const M = new Matrix4();
  const roof = { visible: true };
  const s = {
    entityId: 'ship-P', x: 120, z: -40, heading: 0.9, cls: { L: FREG.L },
    seaReady: true,
    pose: { y: -0.25, p: 0, r: 0 },
    deckMat() {
      M.compose(new Vector3(this.x, this.pose.y, this.z), new Quaternion().setFromEuler(new Euler(this.pose.p, this.heading, this.pose.r, 'YXZ')), new Vector3(1, 1, 1));
      return M;
    },
    model: {
      deckY: D,
      group: { position: { y: 0 }, matrixWorld: { elements: new Matrix4().elements }, updateMatrixWorld() { /* nicht gebraucht */ } },
      halfWidth: () => 4.6,
      blockers: [] as { cx: number; cz: number; hx: number; hz: number }[],
      quarter: { z0: -18, z1: -11, top: 2.4, stairX: [-3, 3], stairW: 1.2, stairLen: 3, doorHalf: 0.6, cabin: { zA: -17, zB: -11.4 } },
      cabinRoof: roof,
      lower: lowerDeckLayout(FREG, 0, 4),
    },
  };
  return s;
}

const P = new Vector3();
/** Weltpunkt eines Schiffspunkts (lx, ly über Hauptdeck, lz) mit der Lage des Schiffs */
function worldOf(s: ReturnType<typeof testShip>, lx: number, ly: number, lz: number) { return P.set(lx, D + ly, lz).applyMatrix4(s.deckMat()); }

describe('4.9.8c-1 Schiffsraum an Bord', () => {
  it('Unterdeck der Fregatte: Boden 1,57 m über Wasser, 2,25 m Kopfhöhe, Treppe ≈ 35°', () => {
    const lo = lowerDeckLayout(FREG, 0, 4);
    expect(lowerDeckFloorOf(FREG)).toBeCloseTo(D - 2.25, 6);
    expect(lo.drop).toBeCloseTo(-2.25, 3);
    const run = lo.stair.zTop - lo.stair.zBot;
    expect(Math.atan2(2.25, run) * 180 / Math.PI).toBeGreaterThan(30);
    expect(Math.atan2(2.25, run) * 180 / Math.PI).toBeLessThan(40);
    for (const h of lo.half) expect(h).toBeGreaterThan(0.4);
  });

  it('0,0 cm Abheben/Einsinken: Deckhöhe exakt auf der geneigten Fläche (Rollen 0,32 rad, Stampfen 0,12 rad), alle Zonen', () => {
    const s = testShip();
    s.pose = { y: 1.7, p: 0.12, r: 0.32 };
    const dg = new DeckGround(s);
    const lo = s.model.lower;
    let worst = 0;
    // Hauptdeck, Achterdeck (oben), Kajüte, Unterdeck
    const cases: [number, number, number][] = [];
    for (let lx = -4; lx <= 4; lx += 1) for (let lz = -6; lz <= 16; lz += 2.2) if (Math.abs(lx) > 0.7 || lz < lo.stair.zBot - 0.2 || lz > lo.stair.zTop + 0.2) cases.push([lx, 0, lz]);
    for (let lx = -4; lx <= 4; lx += 2) cases.push([lx, 2.4, -14]);
    for (let lx = -3; lx <= 3; lx += 1.5) cases.push([lx, 0, -14]);
    for (let lx = -2; lx <= 2; lx += 1) for (let lz = lo.z0 + 1; lz <= lo.z1 - 1; lz += 3) if (Math.abs(lx) > 0.7 || lz > 4.2 || lz < lo.stair.zBot - 0.2) cases.push([lx, lo.drop, lz]);
    for (const [lx, ly, lz] of cases) {
      const w = worldOf(s, lx, ly, lz);
      const h = dg.height(w.x, w.z, w.y + 0.02);
      worst = Math.max(worst, Math.abs(h - w.y));
    }
    expect(cases.length).toBeGreaterThan(80);
    expect(worst).toBeLessThan(1e-9);
  });

  it('Schiffsraum hin und zurück ist exakt (localOf ↔ worldOf)', () => {
    const s = testShip();
    s.pose = { y: -0.6, p: -0.15, r: -0.38 };
    const dg = new DeckGround(s);
    const out: DeckLocal = { lx: 0, ly: 0, lz: 0 }, w = { x: 0, y: 0, z: 0 };
    for (const [lx, ly, lz] of [[3, 0, 5], [-2.5, -2.25, -3], [1, 2.4, -15], [0, 0.9, 12]]) {
      dg.worldOf(lx, ly, lz, w);
      dg.localOf(w.x, w.z, w.y, out);
      expect(out.lx).toBeCloseTo(lx, 10); expect(out.ly).toBeCloseTo(ly, 10); expect(out.lz).toBeCloseTo(lz, 10);
    }
  });

  it('Weg Zone 0 → Treppe → Zone 3 → zurück → Zone 2 bei ≥ 0,3 rad Rollen: kein Abheben, kein Einsinken, kein Treppen-Glitch', () => {
    const s = testShip();
    const dg = new DeckGround(s);
    const lo = s.model.lower, st = lo.stair;
    // Wegpunkte im Schiffsraum (lx, lz); die Höhe kommt allein aus dem Deck
    const path: [number, number][] = [[0, 10], [0, st.zTop + 0.3], [0, st.zBot - 0.1], [0, st.zBot - 2.5], [0, st.zBot - 0.1], [0, st.zTop + 0.3], [1.5, st.zTop + 0.3], [1.5, 0], [0, -9], [0, -13]];
    const seen: number[] = [];
    let worst = 0, maxJump = 0, maxRoll = 0, steps = 0;
    let y = Number.NaN, prevLy = Number.NaN;
    const loc: DeckLocal = { lx: 0, ly: 0, lz: 0 };
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, az] = path[i], [bx, bz] = path[i + 1];
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (1.6 / 60));
      for (let k = 0; k <= n; k++, steps++) {
        const t = steps / 60;
        // Orkan-Seegang: Rollen ±0,34 rad (Periode 7 s), Stampfen ±0,14, Hub ±2,1 m
        s.pose = { y: -0.25 + 2.1 * Math.sin(t * 0.9), p: 0.14 * Math.sin(t * 1.3 + 1), r: 0.34 * Math.sin(t * 0.9 + 0.4) };
        maxRoll = Math.max(maxRoll, Math.abs(s.pose.r));
        const lx = ax + (bx - ax) * (k / n), lz = az + (bz - az) * (k / n);
        // Weltlage des Läufers aus der vorigen Höhe (wie die Spielfigur: Höhe als Hinweis) – erst der Schiffsraum, dann die Welt
        const lyHint = Number.isFinite(prevLy) ? prevLy : 0;
        const wp = worldOf(s, lx, lyHint, lz);
        const h = dg.height(wp.x, wp.z, Number.isFinite(y) ? wp.y : undefined);
        y = h;
        dg.localOf(wp.x, wp.z, y, loc);
        dg.notePlayer(wp.x, wp.z, y);
        const zone = dg.zoneOfPlayer;
        if (seen[seen.length - 1] !== zone) seen.push(zone);
        // Soll: die begehbare Fläche dieser Zone genau unter dem Läufer
        const want = dg.surfaceAt(loc.lx, loc.lz, zone);
        worst = Math.max(worst, Math.abs(loc.ly - want));
        if (Number.isFinite(prevLy)) maxJump = Math.max(maxJump, Math.abs(loc.ly - prevLy));
        prevLy = loc.ly;
      }
    }
    expect(maxRoll).toBeGreaterThanOrEqual(0.3);
    expect(seen).toEqual([0, 3, 0, 2]);
    // Abweichung von der Fläche: 0,0 cm (ebene Flächen und Treppenrampen exakt)
    expect(worst).toBeLessThan(1e-6);
    // kein Treppen-Glitch: je Schritt (1,6 m/s) höchstens die Steigung der Treppe, nie ein Sprung
    expect(maxJump).toBeLessThan(0.04);
  });

  it('Schwelle mit Spiel: an der halben Treppe flackert die Zone nicht', () => {
    const s = testShip();
    const dg = new DeckGround(s);
    const st = s.model.lower.stair;
    const zMid = (st.zTop + st.zBot) / 2;
    let flips = 0, last = -1;
    for (let i = 0; i < 400; i++) {
      // Hin und her um die Mitte der Treppe (± 6 cm Fallhöhe)
      const lz = zMid + Math.sin(i * 0.4) * 0.1;
      const lev = s.model.lower.drop * (st.zTop - lz) / (st.zTop - st.zBot);
      const w = worldOf(s, 0, lev, lz);
      dg.notePlayer(w.x, w.z, w.y);
      if (last >= 0 && dg.zoneOfPlayer !== last) flips++;
      last = dg.zoneOfPlayer;
    }
    expect(flips).toBeLessThanOrEqual(1);
  });

  it('Unterdeck: Bordwand und Schotten halten den Läufer, nur Treppenwangen sind Hindernisse; Deck-Crew umgeht die Luke', () => {
    const s = testShip();
    const dg = new DeckGround(s);
    const lo = s.model.lower;
    // weit über die Bordwand hinaus gedrückt (Unterdeck): bleibt innen
    const w = worldOf(s, 9, lo.drop, 0);
    const c = dg.constrain(w.x, w.z, 0.35, w.y + 0.01);
    const loc: DeckLocal = { lx: 0, ly: 0, lz: 0 };
    dg.localOf(c.x, c.z, w.y, loc);
    expect(Math.abs(loc.lx)).toBeLessThan(5);
    // Deck-Crew (ohne Höhe) steht nie in der Luke
    const hz = (lo.stair.zTop + lo.stair.zBot) / 2;
    const top = worldOf(s, 0, 0, hz);
    const cc = dg.constrain(top.x, top.z, 0.35);
    dg.localOf(cc.x, cc.z, top.y, loc);
    expect(Math.abs(loc.lx) > lo.stair.w / 2 || loc.lz > lo.stair.zTop || loc.lz < lo.stair.zBot).toBe(true);
  });

  it('Seewelt: am Boden gilt die Zonenfläche im Schiffsraum, unter Deck fällt kein Regen', () => {
    const src = readFileSync(new URL('../src/world/seaWorld.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/r\.grounded && dg === d\) \{ const sl = d\.surfaceAt\(L\.lx, L\.lz, r\.zone\)/);
    expect(src).toMatch(/lowDeckK\.step\(this\.mode === 'foot' && this\.rider\.on && this\.rider\.zone === 3/);
    expect(src).toMatch(/Math\.max\(this\.roomK\.value, lowK\)/);
    // … und keine Gischt: die Orkan-Deckschleier fliegen unter der Planke quer durch den Raum
    // (4.9.8c-2: ebenso in der Kajüte – die Fenster der Heckgalerie liegen im Gischtschleier)
    expect(src).toMatch(/this\.seaSpray\.update\(frameDt, this\.camera\.position, this\.mode === 'foot' && this\.deckGround\?\.inCabin \? 1 : this\.lowDeckK\.value\)/);
    expect(sprayShelterK(0)).toBe(1);
    expect(sprayShelterK(0.5)).toBeCloseTo(0.5, 9);
    expect(sprayShelterK(0.98)).toBe(0);
    expect(sprayShelterK(1)).toBe(0);
    const sp = new SeaSpray(new Scene());
    sp.emit(0, 2, 0, 3, 0, 1);
    sp.update(0.2, { x: 0, y: 2, z: 30 }, 0);
    const aV = sp.mesh.geometry.getAttribute('aV') as unknown as { array: Float32Array };
    expect(aV.array[3]).toBeGreaterThan(0.05);
    sp.update(0.05, { x: 0, y: 2, z: 30 }, 1);
    expect(aV.array[3]).toBe(0);
  });
});
