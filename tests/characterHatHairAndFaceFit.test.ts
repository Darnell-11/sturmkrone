// Phase 4.6G.3: Hüte am Schädel statt auf den Haarspitzen (keine kahle Stirn, Innenkappe), neu gebaute „Mehrlagig“-Frisur mit gültigen Normalen
// und starrer Kopf-Verankerung (Mann und Frau), straffe Mantel- und Ärmelphysik mit Gelenkgrenze, Brillen/Monokel/Augenklappe an der
// Pupillenmitte ohne Überschneidung, Drei-Tage-Bart auf der Haut.
import { existsSync, readFileSync } from 'node:fs';
import { DoubleSide, Matrix4, Object3D, Vector3, type Material } from 'three';
import { describe, expect, it } from 'vitest';
import { CLOTH, CLOTH_LEGACY, type ChainTuning } from '../src/data/characterRig';
import { EQUIPMENT } from '../src/data/equipment';
import { SpringChains } from '../src/entities/character/rig/springChain';
import { measureSockets } from '../src/entities/character/rig/characterSockets';
import { GLB_MODELS } from '../src/entities/character/gear/glbGear';
import { finishMat } from '../src/entities/character/gear/kit';

const ROOT = new URL('..', import.meta.url);

/** Pupillen: 4,2 cm neben der Mitte, Hornhaut 1 cm hinter der Gesichtsfläche (Anime-Augen liegen vertieft) */
const PUPIL_L = new Vector3(-0.042, 0.0587, -0.085), PUPIL_R = new Vector3(0.042, 0.0587, -0.085);

// ---------- 2. Mehrlagig: seit 4.6H prozedural (tests/officerAssistsTalentUiAndRoofs.test.ts), Kopf-Verankerung der Modelle ----------

describe('4.6G.3 „Mehrlagig“-Frisur: neu gebaut, gültige Normalen, starr am Kopf (Mann und Frau)', () => {

  it('4.6H: „Mehrlagig“ entsteht im Spiel um den Schädel (kein Blender-Modell mehr), doppelseitig im Material der Grundfrisur', () => {
    const def = EQUIPMENT.find((e) => e.id === 'frisur_mehrlagig')!;
    expect(def.parts).toEqual([{ type: 'hairCut', cut: 'mehrlagig' }]);
    expect(GLB_MODELS as readonly string[]).not.toContain('frisur_mehrlagig');
    expect(existsSync(new URL('public/models/gear/frisur_mehrlagig.glb', ROOT))).toBe(false);
    expect((finishMat('haar', '#3A2618') as Material).side).toBe(DoubleSide);
  });

});

// ---------- 3. Mantel- und Ärmelphysik ----------

describe('4.6G.3 Mäntel, Umhänge und leere Ärmel: schweres Tuch statt „nasser Schwamm“', () => {
  const frame = (x: number, y: number, z: number) => new Matrix4().makeTranslation(x, y, z).elements;
  const chain = (t: ChainTuning) => {
    const c = new SpringChains(1, 3, t);
    for (let i = 0; i <= 3; i++) c.setRest(0, i, 0, -0.5 * (i / 3), -0.1);
    c.finishRest();
    return c;
  };
  const tip = (c: SpringChains) => c.pos[3 * 3 + 2];
  /** Gehen, dann stehen bleiben: Nachschwappen (m) und Zeit bis zur Ruhe (s) */
  const stop = (t: ChainTuning) => {
    const c = chain(t);
    let z = 0;
    for (let i = 0; i < 90; i++) { z += 1.6 / 60; c.step(frame(0, 2, z), 1 / 60); }
    let over = 0, settle = 0;
    for (let i = 0; i < 300; i++) {
      c.step(frame(0, 2, z), 1 / 60);
      const d = tip(c) - (z - 0.1);
      over = Math.max(over, d);
      if (Math.abs(d) > 0.01) settle = i / 60;
    }
    return { over, settle };
  };
  const legacy = (k: keyof typeof CLOTH_LEGACY): ChainTuning => ({ ...CLOTH[k], ...CLOTH_LEGACY[k], maxBend: 0, stretch: 1.04 });

  it('Steifigkeit und Dämpfung deutlich erhöht (Dämpfungsgrad = 1 − damping), Figur nimmt den Stoff mehr mit', () => {
    for (const k of ['coat', 'cape', 'sleeve', 'kilt'] as const) {
      const n = CLOTH[k], o = CLOTH_LEGACY[k];
      expect(n.stiffness, k).toBeGreaterThanOrEqual(o.stiffness * 2);
      expect(1 - n.damping, k).toBeGreaterThanOrEqual((1 - o.damping) * 2.5);
      expect(n.inertia, k).toBeLessThan(o.inertia);
      expect(n.maxBend, k).toBeGreaterThan(0.5);
      expect(n.maxBend, k).toBeLessThanOrEqual(1.1);
    }
  });

  it('Anhalten: kaum Nachschwappen, nach gut 0,3 s in Ruhe (vorher über eine Sekunde)', () => {
    for (const k of ['coat', 'cape', 'sleeve'] as const) {
      const a = stop(legacy(k)), b = stop(CLOTH[k]);
      expect(b.over, k).toBeLessThan(a.over * 0.35);
      expect(b.settle, k).toBeLessThan(0.35);
      expect(a.settle, k).toBeGreaterThan(0.9);
    }
  });

  it('Wind und Sprint treiben den Stoff weiter kraftvoll; kein Glied schwenkt über seine Gelenkgrenze', () => {
    for (const k of ['coat', 'cape', 'sleeve'] as const) {
      const dev = (t: ChainTuning, w: number) => { const c = chain(t); c.wind.x = w; for (let i = 0; i < 300; i++) c.step(frame(0, 2, 0), 1 / 60); return { x: c.pos[9], bend: c.maxBendSeen }; };
      const trail = (t: ChainTuning) => { const c = chain(t); let z = 0; for (let i = 0; i < 120; i++) { z += 7 / 60; c.step(frame(0, 2, z), 1 / 60); } return z - tip(c); };
      const storm = dev(CLOTH[k], 9);
      expect(storm.x, k).toBeGreaterThan(dev(legacy(k), 9).x * 0.7);
      expect(storm.bend, k).toBeLessThanOrEqual(CLOTH[k].maxBend + 0.02);
      // die Figur nimmt den Stoff bewusst mehr mit (kleinere Trägheit): drei Viertel des alten Nachwehens bleiben
      expect(trail(CLOTH[k]), k).toBeGreaterThan(trail(legacy(k)) * 0.75);
      // Sturmböe von vorn: das Glied klappt nie über seine Grenze hinaus nach oben
      const c = chain(CLOTH[k]);
      c.wind.z = -30;
      for (let i = 0; i < 200; i++) { c.kick(0, 6, -6); c.step(frame(0, 2, 0), 1 / 60); }
      expect(c.maxBendSeen, k).toBeLessThanOrEqual(CLOTH[k].maxBend + 0.02);
      expect(c.resets).toBe(0);
    }
  });
});

// ---------- 4. Brillen, Monokel, Augenklappe ----------

describe('4.6G.3 Brillen und Monokel genau auf der Pupillenmitte, Augenklappe ohne Überschneidung', () => {

  it('Augen-Sockets sitzen auf den Pupillen', () => {
    const T = new Object3D();
    const head = new Object3D(); head.name = 'J_Bip_C_Head';
    const eL = new Object3D(); eL.name = 'J_Adj_L_FaceEye'; eL.position.set(-0.0217, 0.0625, -0.031);
    const eR = new Object3D(); eR.name = 'J_Adj_R_FaceEye'; eR.position.set(0.0217, 0.0625, -0.031);
    head.add(eL, eR); T.add(head);
    const m = measureSockets(T, null, [], null, { l: PUPIL_L, r: PUPIL_R });
    expect(m.at.eyeLeft!.pos[0]).toBeCloseTo(PUPIL_L.x, 6);
    expect(m.at.eyeLeft!.pos[1]).toBeCloseTo(PUPIL_L.y, 6);
    expect(m.at.eyeRight!.pos[0]).toBeCloseTo(PUPIL_R.x, 6);
  });
});

// ---------- 5. Drei-Tage-Bart ----------

// Quelltext-Prüfung: der Haarglanz ist ein weiches Seidenband (kein harter, gezackter weißer Streifen)
describe('4.6G.3 weicher Haarglanz', () => {
  it('Lichtband breit und weich, kaum gezackt', () => {
    const toon = readFileSync(new URL('src/render/toon.ts', ROOT), 'utf8');
    expect(toon).not.toMatch(/skB1 = pow\(sqrt\(max\(1\.0 - skD1 \* skD1, 1e-4\)\), 260\.0\)/);
    const m = toon.match(/skB1 = pow\(sqrt\(max\(1\.0 - skD1 \* skD1, 1e-4\)\), ([\d.]+)\)/);
    expect(m).toBeTruthy();
    expect(Number(m![1])).toBeLessThanOrEqual(90);
    expect(toon).toMatch(/skJit \* 0\.07/);
  });
});
