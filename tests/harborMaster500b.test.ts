// Etappe 5.0b · Hafenmeister im Holzstand am Hauptsteg: Platz ohne Clipping (gegen die offline gebaute Stadt), Verhalten (schreiben, aufschauen,
// zeigen), Ausstattung ohne neue Textur/Material und ohne Eingriff in die Kollisions-Parität, Verdrahtung [E] → Flotte & Werft.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { hauptFrame } from '../src/data/ankerIsland';
import { HARBOR_BOOTH, HARBOR_MASTER, boothClearance, harborMasterPose, harborMasterStep } from '../src/fleet/harborMasterSpot';
import { NPC_CLIPS, FORBIDDEN_EMOTES } from '../src/life/lifeRules';
import { buildAnkerOffline, type AnkerBuilt } from './helpers/ankerBuild';

const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

let A: AnkerBuilt;
beforeAll(() => { A = buildAnkerOffline(); }, 180000);

type Blk = { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number };
/** Abstand eines Punkts zur Form eines Blockers (Kreis oder gedrehter Kasten wie in `ankerColliderParity`), negativ = innen */
function blockDist(b: Blk, x: number, z: number): number {
  const px = x - b.x, pz = z - b.z;
  if (b.hw === undefined || b.hd === undefined) return Math.hypot(px, pz) - b.r;
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  const lx = Math.abs(px * c - pz * s) - b.hw, lz = Math.abs(px * s + pz * c) - b.hd;
  return lx > 0 || lz > 0 ? Math.hypot(Math.max(lx, 0), Math.max(lz, 0)) : Math.max(lx, lz);
}

describe('Hafenmeister: Platz hinter dem Tresen', () => {
  it('steht im Stand: Abstand zu Rück-, Seitenwänden, Tresen und Pult größer als der Körper (kein Clipping)', () => {
    const m = HARBOR_MASTER, b = HARBOR_BOOTH;
    expect(m.u).toBeGreaterThan(b.u0);
    expect(m.u).toBeLessThan(b.u1);
    expect(m.o).toBeGreaterThan(b.board.o1);
    expect(m.o).toBeLessThan(b.oB);
    expect(boothClearance(m.u, m.o, m.bodyR)).toBeGreaterThan(0.05);
    // vorgebeugt beim Schreiben (bis 0,35 m nach vorn) bleibt er hinter dem Tresenbrett
    expect(m.o - 0.35 - m.bodyR * 0.5).toBeGreaterThan(b.board.o1 - 0.05);
  });

  it('kein Hindernis der gebauten Stadt (Wände, Pult, Truhe, Stegpoller) liegt im Körper der Figur', () => {
    const p = harborMasterPose(), x = p.x + A.sink.ox, z = p.z + A.sink.oz;
    const all: Blk[] = [...A.sink.blockers, ...A.pierBlockers, ...A.propBlockers];
    let nearest = Infinity;
    for (const b of all) {
      if (Math.abs(b.x - x) > 12 || Math.abs(b.z - z) > 12) continue;
      nearest = Math.min(nearest, blockDist(b, x, z));
    }
    expect(nearest).toBeGreaterThan(HARBOR_MASTER.bodyR);
  });

  it('der Platz zum Reden liegt vor dem Tresen, frei begehbar, und der Hafenmeister blickt zur Gasse (−o)', () => {
    const p = harborMasterPose(), F = hauptFrame();
    const cx = p.cx + A.sink.ox, cz = p.cz + A.sink.oz;
    const all: Blk[] = [...A.sink.blockers, ...A.pierBlockers, ...A.propBlockers];
    for (const b of all) if (Math.abs(b.x - cx) < 12 && Math.abs(b.z - cz) < 12) expect(blockDist(b, cx, cz)).toBeGreaterThan(0.25);
    // Blickrichtung (sin yaw, cos yaw) zeigt nach −o = (uz, −ux)
    expect(Math.sin(p.yaw)).toBeCloseTo(F.uz, 6);
    expect(Math.cos(p.yaw)).toBeCloseTo(-F.ux, 6);
    expect(Math.hypot(p.cx - p.x, p.cz - p.z)).toBeLessThan(HARBOR_MASTER.talkR + 0.5);
  });
});

describe('Hafenmeister: Verhalten', () => {
  it('schreibt, solange niemand näher als 5 m ist; schaut auf, wenn die Spielfigur kommt; zeigt einmal einladend und wartet dann', () => {
    expect(harborMasterStep('write', 8, 0, 0).mood).toBe('write');
    expect(harborMasterStep('write', 4.5, 0, 5).mood).toBe('look');
    const g = harborMasterStep('look', 3, 0, 0);
    expect(g.mood).toBe('gesture');
    expect(g.startGesture).toBe(true);
    // während der Geste bleibt es bei der Geste
    expect(harborMasterStep('gesture', 3, 1.2, 20)).toEqual({ mood: 'gesture', startGesture: false });
    // danach Wartezeit: kein zweites Winken sofort
    expect(harborMasterStep('gesture', 3, 0, 20).mood).toBe('look');
    expect(harborMasterStep('look', 9, 0, 20).mood).toBe('write');
    expect(HARBOR_MASTER.lookR).toBe(5);
  });

  it('nutzt nur erlaubte Bewohner-Clips (Schreiben, Ruhe, Geste) – kein gesperrtes Emote', () => {
    const s = src('src/world/harborMaster.ts');
    const clips = [...s.matchAll(/(?:WRITE|LOOK|POINT) = '([^']+)'/g)].map((m) => m[1]);
    expect(clips.length).toBeGreaterThanOrEqual(3);
    for (const c of clips) {
      expect((NPC_CLIPS as readonly string[]).includes(c), c).toBe(true);
      expect((FORBIDDEN_EMOTES as readonly string[]).includes(c), c).toBe(false);
    }
    // gleiche Figuren-Technik wie die Bewohner: Character, keine eigenen Shader, keine Morph-Ziele, keine Texturen
    expect(s).toMatch(/new Character\(/);
    expect(s).not.toMatch(/ShaderMaterial|onBeforeCompile|morphTargets|TextureLoader|new CanvasTexture/);
  });
});

describe('Hafenmeister: Stand-Ausstattung und Verdrahtung', () => {
  it('Schild, Register, Seekarten und Kompass entstehen im Holz-Batch (keine neue Textur, kein neues Material)', () => {
    const s = src('src/world/anker/ankerProps.ts').replace(/\r\n/g, '\n');
    const i = s.indexOf('5.0b: Ausstattung des Hafenmeisters'), block = s.slice(i, s.indexOf('\n    }\n', i) + 6);
    expect(i).toBeGreaterThan(0);
    expect(block).toMatch(/HAFENMEISTER/);
    const mats = new Set([...block.matchAll(/(?:bx|B\.column|B\.quad)\('([a-z]+)'/g)].map((m) => m[1]));
    expect([...mats]).toEqual(['holz']);
    expect(block).not.toMatch(/new \w*Texture|new \w*Material|loadGltf|putF\(/);
  });

  it('[E] am Tresen öffnet Flotte & Werft (Kamera auf den Stand), Symbol auf Karte und Kompass', () => {
    const w = src('src/world/seaWorld.ts'), g = src('src/core/game.ts'), mm = src('src/ui/map/glyphs.ts');
    expect(w).toMatch(/this\.contextLabel = HARBOR_MASTER\.prompt/);
    expect(HARBOR_MASTER.prompt).toBe('Hafenmeister — Flotte & Werft');
    expect(w).toMatch(/harborFocus\(true\); this\.harborT = 0\.45/);
    expect(g).toMatch(/onHarborMaster = \(\) => this\.openHarborMaster\('buy'\)/);
    expect(g).toMatch(/kind: 'harbormaster'/);
    expect(mm).toMatch(/^\s*harbormaster: \{/m);
  });
});
