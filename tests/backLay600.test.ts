import { existsSync, statSync } from 'node:fs';
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Skeleton, SkinnedMesh, Uint16BufferAttribute, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BACK_LAY, BackLay, keepBackHull, layKey, supportLine, type Rest } from '../src/gear600/backLay';
import { HOLD_POSE, SHEATH, sheathPose } from '../src/data/characterRig';

const rest = (): Rest => ({ a: 0, b: 0, i: -1, j: -1 });

describe('Auflage langer Rückenwaffen (6.0)', () => {
  it('Stützgerade: liegt auf zwei Punkten auf und lässt alle anderen frei', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 300; n++) {
      const s = Array.from({ length: 10 }, (_, i) => i * 0.1 - 0.4 + rnd() * 0.08), h = s.map(() => rnd() * 0.1), r = supportLine(s, h, 10, 0, rest());
      expect(r.i).toBeGreaterThanOrEqual(0); expect(r.j).toBeGreaterThanOrEqual(0);
      expect(s[r.i]).toBeLessThanOrEqual(0); expect(s[r.j]).toBeGreaterThan(0);
      for (let k = 0; k < 10; k++) expect(r.a + r.b * s[k] - h[k]).toBeGreaterThan(-1e-9);
      for (const k of [r.i, r.j]) expect(Math.abs(r.a + r.b * s[k] - h[k])).toBeLessThan(1e-9);
    }
  });
  it('Stützgerade: die Neigung bleibt in ihren Grenzen, fehlende Punkte stören nicht', () => {
    const r = supportLine([-0.3, 0, 0.5], [0, -Infinity, 0.9], 3, 0, rest(), BACK_LAY.leanMin, BACK_LAY.leanMax);
    expect(r.b).toBeCloseTo(BACK_LAY.leanMax);
    for (const [s, h] of [[-0.3, 0], [0.5, 0.9]]) expect(r.a + r.b * s - h).toBeGreaterThan(-1e-9);
    expect(supportLine([-0.3, 0.2], [-Infinity, -Infinity], 2, 0, rest())).toMatchObject({ a: 0, i: -1 });
  });

  /** Rücken-Attrappe: Brustkorb und Hüfte als zwei Knochen, dazwischen Hohlkreuz; +Z ist vorn, der Rücken liegt bei −Z */
  function figure() {
    const hips = new Bone(), chest = new Bone(); hips.name = 'hips'; chest.name = 'chest'; hips.position.y = 1; chest.position.y = 0.35; hips.add(chest);
    const root = new Group(); root.add(hips); root.updateMatrixWorld(true);
    const pos: number[] = [], si: number[] = [], sw: number[] = [];
    for (let iy = 0; iy <= 60; iy++) for (let ix = 0; ix <= 40; ix++) {
      const y = 0.75 + iy * 0.0125, x = ix * 0.01 - 0.2, w = Math.max(0, Math.min(1, (y - 1.05) / 0.2));
      const z = -0.1 - 0.03 * Math.exp(-(((y - 1.38) / 0.08) ** 2)) - 0.045 * Math.exp(-(((y - 0.92) / 0.09) ** 2));
      pos.push(x, y, z); si.push(0, 1, 0, 0); sw.push(1 - w, w, 0, 0);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(sw, 4));
    const m = new SkinnedMesh(g, new MeshBasicMaterial()); m.userData.heroSlot = 'top';
    root.add(m); m.bind(new Skeleton([hips, chest]), m.matrixWorld);
    const sock = new Group(); sock.position.set(0, -0.05, -0.1); chest.add(sock);
    // Waffe: flacher Stab, 1,5 cm dick, Spitze +Y (wie heroWeapons.ts)
    const wp: number[] = []; for (let i = 0; i <= 60; i++) for (const x of [-0.02, 0.02]) for (const z of [-0.0075, 0.0075]) wp.push(x, i * 0.018 - 0.2, z);
    const wg = new BufferGeometry(); wg.setAttribute('position', new Float32BufferAttribute(wp, 3));
    const weapon = new Group(); weapon.add(new Mesh(wg, new MeshBasicMaterial())); sock.add(weapon);
    const p = sheathPose(0.95, 'r', false, 0.04); weapon.position.set(p.hx, p.hy, p.z); weapon.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), p.rotZ);
    root.updateMatrixWorld(true);
    return { root, hips, chest, m, sock, weapon };
  }
  /** kleinster Abstand Waffe ↔ Stoff oberhalb bzw. unterhalb der Rückenmitte (Socket-Raum) */
  function gaps(f: ReturnType<typeof figure>) {
    f.root.updateMatrixWorld(true);
    const inv = f.sock.matrixWorld.clone().invert(), v = new Vector3(), P = f.m.geometry.attributes.position, back: Vector3[] = [];
    for (let i = 0; i < P.count; i++) { f.m.getVertexPosition(i, v); back.push(v.clone().applyMatrix4(f.m.matrixWorld).applyMatrix4(inv)); }
    const W = (f.weapon.children[0] as Mesh), wp = W.geometry.attributes.position, out = { oben: Infinity, unten: Infinity };
    for (let i = 0; i < wp.count; i++) { v.fromBufferAttribute(wp, i).applyMatrix4(W.matrixWorld).applyMatrix4(inv); const k = v.y > BACK_LAY.midY ? 'oben' : 'unten'; for (const b of back) if (Math.hypot(b.x - v.x, b.y - v.y) < 0.012) out[k] = Math.min(out[k], b.z - v.z); }
    return out;
  }
  it('liegt in Ruhe und über alle Takte eines Laufs an Schulterblatt UND Hüfte an, ohne einzudringen', () => {
    const f = figure(), lay = new BackLay(f.weapon, f.sock, f.chest, [f.m], [], 1);
    const lean: number[] = [];
    for (const rad of [0, 0.1, 0.2, 0.3, 0.2, 0.1, 0, -0.08, 0]) {
      f.chest.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), rad);
      f.root.updateMatrixWorld(true);
      for (let k = 0; k < 60; k++) { lay.update(1 / 60); f.root.updateMatrixWorld(true); }
      const g = gaps(f);
      for (const k of ['oben', 'unten'] as const) { expect(g[k], `${k} bei ${rad}`).toBeGreaterThan(-0.004); expect(g[k], `${k} bei ${rad}`).toBeLessThan(0.012); }
      lean.push(new Vector3(0, 1, 0).applyQuaternion(f.weapon.quaternion).z);
    }
    // beugt sich der Oberkörper vor, bleibt die Klingenspitze an der Hüfte (im Raum des Brustkorbs wandert sie nach vorn, +Z)
    expect(lean[3]).toBeGreaterThan(lean[0] + 0.08);
    expect(f.weapon.quaternion.angleTo(new Quaternion())).toBeGreaterThan(0.1);
  });

  it('Netze ohne den Brustkorb in ihrer Knochenliste zählen mit: ein schwingender Rockschoß schiebt die Klinge weg, statt durchzustechen', () => {
    const f = figure(), leg = new Bone(); leg.name = 'leg'; leg.position.y = -0.05; f.hips.add(leg); f.root.updateMatrixWorld(true);
    const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [], W = 33;
    for (let iy = 0; iy <= 30; iy++) for (let ix = 0; ix < W; ix++) { pos.push(ix * 0.0125 - 0.2, 0.95 - iy * 0.02, -0.14); const w = Math.min(1, iy / 10); si.push(0, 1, 0, 0); sw.push(1 - w, w, 0, 0); if (iy && ix) { const o = iy * W + ix; idx.push(o, o - 1, o - W, o - 1, o - W - 1, o - W); } }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(sw, 4)); g.setIndex(idx);
    const skirt = new SkinnedMesh(g, new MeshBasicMaterial()); skirt.userData.heroSlot = 'legs'; f.root.add(skirt); skirt.bind(new Skeleton([f.hips, leg]), skirt.matrixWorld);
    const lay = new BackLay(f.weapon, f.sock, f.chest, [f.m, skirt], [], 1), v = new Vector3(), inv = new Matrix4(), blade = f.weapon.children[0] as Mesh, wp = blade.geometry.attributes.position;
    let tip = Infinity, far = -Infinity;
    for (let k = 0; k < 240; k++) {
      // Bein schwingt 25° nach hinten und vorn, 1,5 Schritte je Sekunde
      leg.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), 0.44 * Math.sin((k / 60) * Math.PI * 3)); f.root.updateMatrixWorld(true); lay.update(1 / 60); f.root.updateMatrixWorld(true);
      if (k < 30) continue;
      inv.copy(f.sock.matrixWorld).invert();
      const cloth: Vector3[] = []; for (let i = 0; i < pos.length / 3; i++) { skirt.getVertexPosition(i, v); cloth.push(v.clone().applyMatrix4(skirt.matrixWorld).applyMatrix4(inv)); }
      for (let i = 0; i < wp.count; i++) { v.fromBufferAttribute(wp, i).applyMatrix4(blade.matrixWorld).applyMatrix4(inv); for (const b of cloth) if (Math.hypot(b.x - v.x, b.y - v.y) < 0.01) { tip = Math.min(tip, b.z - v.z); far = Math.max(far, b.z - v.z); } }
    }
    expect(lay.from).toContain('legs');
    expect(tip).toBeGreaterThan(-0.02);
  });
  it('Haar ohne Eckpunkte (nach dem Hochladen frei): die gemerkte Rückseite trägt die Waffe weiter', () => {
    const f = figure(), pos: number[] = [], si: number[] = [], sw: number[] = [];
    for (let iy = 0; iy <= 12; iy++) for (let ix = 0; ix <= 30; ix++) for (const z of [-0.2, 0.05]) { pos.push(ix * 0.01 - 0.15, 1.36 + iy * 0.01, z); si.push(1, 0, 0, 0); sw.push(1, 0, 0, 0); }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('skinIndex', new Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(sw, 4));
    keepBackHull(g, new Matrix4());
    const n = (g.userData.back as { p: Float32Array }).p.length / 3; expect(n).toBeGreaterThan(50); expect(n).toBeLessThan(200);
    for (const a of Object.values(g.attributes)) (a as { array: unknown }).array = new Float32Array(0);
    const hair = new SkinnedMesh(g, new MeshBasicMaterial()); hair.userData.heroSlot = 'hair'; f.root.add(hair); hair.bind(new Skeleton([f.hips, f.chest]), hair.matrixWorld);
    const lay = new BackLay(f.weapon, f.sock, f.chest, [f.m, hair], [], 1); lay.update(1 / 60); f.root.updateMatrixWorld(true);
    expect(lay.from).toContain('hair');
    // Haar bis 20 cm hinter der Achse, 2 cm gibt es nach: die Waffe liegt dort außerhalb von 17,5 cm
    const v = new Vector3(), blade = f.weapon.children[0] as Mesh, wp = blade.geometry.attributes.position;
    for (let i = 0; i < wp.count; i++) { v.fromBufferAttribute(wp, i).applyMatrix4(blade.matrixWorld); if (v.y > 1.37 && v.y < 1.47) expect(v.z).toBeLessThan(-0.175); }
  });
  it('gleiche Waffe, Kleidung und Lage: die Vermessung wird wiederverwendet, sonst neu gemacht', () => {
    const f = figure(), k = layKey(f.weapon, [f.m], []);
    expect(layKey(f.weapon, [f.m], [])).toBe(k);
    f.weapon.position.x += 0.02; expect(layKey(f.weapon, [f.m], [])).not.toBe(k); f.weapon.position.x -= 0.02;
    f.m.visible = false; expect(layKey(f.weapon, [f.m], [])).not.toBe(k);
  });

  it('lange Klingen hängen steil genug für die schwingende Hand; die zweite Hand greift direkt unter der ersten', () => {
    expect(SHEATH.longTilt).toBeLessThanOrEqual(0.32);
    const p = sheathPose(1.0, 'r', false, 0.03); expect(Math.abs(p.tipX)).toBeLessThan(0.21);
    expect(HOLD_POSE.two.max).toBeLessThanOrEqual(0.14); expect(HOLD_POSE.two.max).toBeGreaterThan(0.1);
  });
  it('der bereinigte Gehrock liegt als eigener Kartensatz neben der geschützten Urdatei', () => {
    for (const k of ['col', 'nrm', 'orm']) {
      const f = `public/assets/gear600/wear/top_gehrock_${k}.webp`; expect(existsSync(f)).toBe(true);
      expect(statSync(f).size).toBeLessThanOrEqual(statSync(`public/assets/characters/hero495/wear/top_gehrock_${k}.webp`).size);
    }
  });
});
