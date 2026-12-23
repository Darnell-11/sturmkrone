// Massentruppen (Update 6.0): Paket, Shader-Zusatz und Bewegung je Kopf – alles ohne WebGL
import { readFileSync, statSync } from 'node:fs';
import { DataUtils, MeshDepthMaterial, MeshDistanceMaterial, ShaderChunk, ShaderLib, UniformsUtils } from 'three';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TROOPS, TROOP_TYPES, type TroopType } from '../src/data/troops';
import { ANIM, Fallen, SquadAnim, gaitOf, takeHead, viewOfSquad, type Head, type TroopView } from '../src/entities/troops/troopAnim';
import { TROOP_LODS, hatFor, parseTroopKit, setTroopKit, POS_M, TROOP_PACK, troopGeometry, troopIndex, type TroopKit, type TroopManifest } from '../src/entities/troops/troopKit';
import { TROOP_LOD, TroopRenderer, CastawayCrowd, CASTAWAY_POSES, troopLod, troopMemory } from '../src/entities/troops/troopRender';
import { packImage, packLevel, unpackBc1 } from '../src/entities/troops/blockPack';
import { FACE_ROWS, POSE_W, patchTroop, patchTroopDepth, plainPalette, troopMaterial } from '../src/entities/troops/troopShader';
import { TroopSquad, type TroopWorld } from '../src/entities/troops/squad';
import { Matrix4, Scene, Vector3 } from 'three';

// `TRUPPEN=<ordner>`: ein frisch gepacktes Paket prüfen, bevor es ins Spiel kommt
const DIR = process.env.TRUPPEN ?? 'public/models/troops/';
let kit: TroopKit, man: TroopManifest;
beforeAll(() => {
  const b = readFileSync(`${DIR}truppen.bin`);
  man = JSON.parse(readFileSync(`${DIR}truppen.json`, 'utf8')) as TroopManifest;
  kit = parseTroopKit(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, man);
});
const DT = 1 / 60;
const view = (o: Partial<TroopView> = {}): TroopView => ({ typ: 'schwert', heads: 12, x: 0, y: 0, z: 0, yaw: 0, move: 0, pulse: 0, seed: 0.37, compact: 1, ...o });

describe('Truppen-Paket', () => {
  it('gehört zu diesem Code: gleiche Fassung, vier Gesichtsformen am Anfang der Tabelle', () => {
    expect(man.fassung).toBe(TROOP_PACK); expect(man.gesichtszeilen).toBe(FACE_ROWS); expect(man.knochen * 3).toBe(POSE_W);
    const first = Math.min(...Object.values(man.bewegung).flatMap((b) => Object.values(b).map((c) => c.z))); expect(first).toBe(4 * FACE_ROWS);
    // jede Kopf-Ecke findet ihren Platz in den Zeilen, und die vier Köpfe sind verschieden
    for (const t of [...TROOP_TYPES, 'ueberlebend'] as const) { const w = kit.bodies[t].attrs.aJW.array as Uint16Array; let top = 0; for (let i = 3; i < w.length; i += 4) top = Math.max(top, w[i] >> 5); expect(top).toBeGreaterThan(500); expect(top).toBeLessThanOrEqual(POSE_W * FACE_ROWS); }
    const half = kit.pose.image.data as unknown as Uint16Array, sums = [0, 1, 2, 3].map((g) => { let s = 0; for (let i = 0; i < POSE_W * FACE_ROWS; i++) for (let k = 0; k < 3; k++) s += Math.abs(DataUtils.fromHalfFloat(half[(g * POSE_W * FACE_ROWS + i) * 4 + k])); return s; });
    for (const s of sums) expect(s).toBeGreaterThan(0.1); expect(new Set(sums.map((s) => s.toFixed(3))).size).toBe(4);
  });
  it('bleibt klein: Download unter 6,5 MB, Netze und Bewegungen unter 4 MB, keine Morph-Ziele', () => {
    const d = ['truppen.bin', 'truppen.json', 'truppen_farbe.webp', 'truppen_maske.webp', 'truppen_relief.webp'].reduce((s, f) => s + statSync(DIR + f).size, 0);
    expect(d).toBeLessThan(6.5e6);
    expect(kit.bytes.netze + kit.bytes.bewegung).toBeLessThan(4e6);
    expect(troopGeometry(kit, 'schwert', 0, { hat: 'dreispitz' }).morphAttributes).toEqual({});
  });
  it('Orte in Metern: Männer sind 1,7 … 1,95 m groß, Waffen und Arme bleiben im Zahlenbereich', () => {
    for (const b of ['schwert', 'musketier', 'schlaeger', 'ueberlebend'] as const) {
      const g = troopGeometry(kit, b, 0, { hat: b === 'ueberlebend' ? 'bandana' : 'kabuto', weapon: false }), p = g.getAttribute('position'), ix = g.index!; let lo = 9, hi = -9;
      for (let i = 0; i < ix.count; i++) { const y = p.getY(ix.getX(i)) * POS_M; lo = Math.min(lo, y); hi = Math.max(hi, y); }
      expect(lo, b).toBeGreaterThan(-0.05); expect(lo, b).toBeLessThan(0.03); expect(hi, b).toBeGreaterThan(1.7); expect(hi, b).toBeLessThan(1.98); expect(g.boundingSphere!.radius).toBeGreaterThan(1.2);
    }
  });
  it('vier echte Stufen je Körper: nah volle Uniform (über 9 000 Dreiecke), fernst unter 1 300', () => {
    for (const b of ['schwert', 'musketier', 'schlaeger', 'ueberlebend'] as const) {
      const n = TROOP_LODS.map((l) => troopIndex(kit, b, l, { hat: b === 'ueberlebend' ? 'bandana' : 'dreispitz' }).count / 3);
      expect(n[0], b).toBeGreaterThan(9000); expect(n[0], b).toBeLessThan(24000);
      expect(n[1], b).toBeLessThan(n[0] * 0.45); expect(n[2], b).toBeLessThan(n[1] * 0.55); expect(n[3], b).toBeLessThan(1300); expect(n[3], b).toBeGreaterThan(400);
    }
  });
  it('jede Kopfbedeckung jeder Macht gibt es in jedem Körper und jeder Stufe; Schilde und Waffen lassen sich weglassen', () => {
    for (const t of TROOP_TYPES) {
      for (const id of [undefined, 'england', 'frankreich', 'deutschland', 'niederlande', 'kurogane', 'marine', 'admiralitaet', 'freibeuter']) for (const l of TROOP_LODS) expect(man.typen[t].teile[`hut_${hatFor(t, id)}`]?.[l]?.[1], `${t} ${id} ${l}`).toBeGreaterThan(30);
      expect(troopIndex(kit, t, 0, { hat: null, weapon: false }).count).toBeLessThan(troopIndex(kit, t, 0, { hat: null }).count);
    }
    expect(troopIndex(kit, 'schwert', 0, { hat: null, shield: false }).count).toBeLessThan(troopIndex(kit, 'schwert', 0, { hat: null }).count);
    expect(hatFor('schwert', 'kurogane')).toBe('kabuto'); expect(hatFor('musketier', 'frankreich')).toBe('zweispitz'); expect(hatFor('schlaeger', 'england')).toBe('helm');
  });
  it('alle Bewegungen vorhanden, Zeilen liegen in der Tabelle, Gangarten sind Schleifen mit gemessenem Weg', () => {
    for (const t of TROOP_TYPES) {
      const c = kit.clips[t];
      for (const n of ['ruhe', 'bereit', 'gehen', 'traben', 'laufen', 'treffer', 'angriff1', 'tod_a', 'tod_b', 'tod_c', 'flug']) { expect(c[n], `${t} ${n}`).toBeTruthy(); expect(c[n].z + c[n].n).toBeLessThanOrEqual(kit.rows); }
      for (const n of ['gehen', 'traben', 'laufen']) { expect(c[n].loop).toBe(true); expect(c[n].weg).toBeGreaterThan(1); }
      expect(c.angriff1.schlag).toBeGreaterThan(0.2); expect(c.angriff1.schlag).toBeLessThan(c.angriff1.d);
      expect(c.gehen.weg / c.gehen.d).toBeLessThan(c.traben.weg / c.traben.d); expect(c.traben.weg / c.traben.d).toBeLessThan(c.laufen.weg / c.laufen.d);
    }
    for (const p of CASTAWAY_POSES) expect(kit.clips.ueberlebend[p].loop, p).toBe(true);
  });
});

describe('Shader-Zusatz', () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const lib = () => ({ uniforms: UniformsUtils.clone(ShaderLib.standard.uniforms), vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader, defines: {} });
  it('alle Ankerstellen des Figuren-Materials greifen, ein Schlüssel für alle Mächte', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a = troopMaterial(plainPalette('schwert')), b = troopMaterial({ id: 'x', cloth: '#112233', pants: '#445566', hat: '#778899', trim: '#aabbcc' });
    expect(a).not.toBe(b);
    expect(a.customProgramCacheKey()).toBe(b.customProgramCacheKey());
    const sh = lib();
    a.onBeforeCompile(sh as never, null as never);
    expect(err.mock.calls).toEqual([]);
    expect(sh.vertexShader).toContain('trPose(trA, trB, trC)');
    // Orte in Metern: der verkleinerte Puffer kommt nur an einer Stelle vor
    expect(sh.vertexShader.match(/\bposition\b/g)!.length).toBe(1); expect(sh.vertexShader).toContain(`#define trPos (position * ${POS_M.toFixed(5)})`);
    expect(sh.fragmentShader).toContain('roughnessFactor = trRough');
    expect(sh.fragmentShader).not.toMatch(/uniform (int|float) uSk(Surf|ForgeOn|Relief|Cavity);/);
    for (const u of ['uSkTime', 'uSkWindDir', 'uSkWindK', 'uTrPose']) expect(sh.vertexShader.split(new RegExp(`uniform \\w+ ${u};`)).length, u).toBe(2);
    expect(sh.fragmentShader.split('uniform sampler2D uSkFaceTex;').length).toBe(2);
  });
  it('fehlt eine Stelle, meldet es der Zusatz', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    patchTroop({ uniforms: {}, vertexShader: 'void main() {}', fragmentShader: 'void main() {}' } as never);
    expect(err).toHaveBeenCalled();
  });
  it('Schatten: Sonne und Laterne beugen mit, Netze ohne Truppen-Daten bleiben unberührt (kein eigenes Programm)', () => {
    for (const M of [MeshDepthMaterial, MeshDistanceMaterial]) { const m = new M(); expect(m.onBeforeCompile).toBe(patchTroopDepth); expect(m.clone().customProgramCacheKey()).toBe(new M().customProgramCacheKey()); }
    for (const s of ['depth', 'distance'] as const) {
      const sh = { uniforms: {} as Record<string, unknown>, vertexShader: ShaderLib[s].vertexShader };
      patchTroopDepth(sh as never);
      expect(sh.vertexShader).toContain('if (aAnim.x > 1.5)'); expect(sh.uniforms.uTrPose).toBeTruthy();
    }
    expect(ShaderChunk.morphtarget_vertex).toBeTruthy();
  });
});

describe('Bewegung je Kopf', () => {
  const clips = (t: TroopType) => kit.clips[t];
  it('Gangart nach Tempo, mit Spielraum', () => {
    expect(gaitOf(1.2, 0)).toBe(1); expect(gaitOf(2.6, 0)).toBe(2); expect(gaitOf(4, 0)).toBe(3);
    expect(gaitOf(ANIM.run + 0.05, 2)).toBe(2); expect(gaitOf(ANIM.run - 0.05, 3)).toBe(3); expect(gaitOf(1.5, 3)).toBe(1);
  });
  it('die Schrittphase folgt dem Weg: ein Durchlauf je `weg` Meter, die Füße rutschen nicht', () => {
    const v = view({ heads: 1 }), s = new SquadAnim(0.4), c = clips('schwert');
    for (let i = 0; i < 90; i++) { v.z += 1.5 * DT; s.step(v, DT, c, null); }
    const h = s.heads[0]; expect(h.clip).toBe(c.gehen);
    let ph = 0, last = h.t, way = 0, z = h.z;
    for (let i = 0; i < 300; i++) { v.z += 1.5 * DT; s.step(v, DT, c, null); let d = h.t - last; if (d < 0) d += c.gehen.d; ph += d; last = h.t; way += h.z - z; z = h.z; }
    expect(ph / c.gehen.d).toBeCloseTo(way / (c.gehen.weg * h.size), 1);
    expect(h.yaw).toBeCloseTo(0, 1);
  });
  it('steht der Trupp, kommen alle zur Ruhe – jeder in seinem Takt; nach dem Marsch rückt jeder auf seinen Platz', () => {
    const v = view(), s = new SquadAnim(0.4), c = clips('schwert');
    for (let i = 0; i < 240; i++) { v.x += 3.6 * DT; v.yaw = Math.PI / 2; s.step(v, DT, c, null); }
    expect(new Set(s.heads.map((h) => h.clip)).has(c.laufen) || new Set(s.heads.map((h) => h.clip)).has(c.traben)).toBe(true);
    for (let i = 0; i < 900; i++) s.step(v, DT, c, null);
    for (const h of s.heads) { expect(h.moving).toBe(false); expect(h.clip).toBe(c.ruhe); expect(Math.hypot(h.x - v.x, h.z - v.z)).toBeLessThan(4); }
    expect(new Set(s.heads.map((h) => Math.round(h.t * 10))).size).toBeGreaterThan(8);
  });
  it('Hiebe treffen in dem Augenblick, in dem der Trupp Schaden macht', () => {
    const v = view({ foe: { x: 0, z: 2.2 }, pre: 1.1 }), s = new SquadAnim(0.4), c = clips('schwert');
    for (let i = 0; i < 66; i++) { v.pre = Math.max(0, v.pre! - DT); s.step(v, DT, c, null); }
    const act = s.heads.filter((h) => h.act);
    expect(act.length).toBeGreaterThan(3);
    for (const h of act) expect(Math.abs(h.t - h.clip!.schlag)).toBeLessThanOrEqual(ANIM.spread + 0.03);
    // jeder Mann höchstens ein Hieb je Schlag
    for (let i = 0; i < 20; i++) { v.pre = 1; v.pulse = i ? v.pulse * 0.9 : 1; s.step(v, DT, c, null); }
    expect(s.heads.filter((h) => h.act).length).toBeLessThanOrEqual(act.length);
  });
  it('Nahkämpfer stehen ihrem Ziel nicht auf den Füßen und blicken es an', () => {
    const foe = { x: 0.4, z: 0.8 }, v = view({ foe, heads: 18 }), s = new SquadAnim(0.4), c = clips('schwert');
    for (let i = 0; i < 600; i++) s.step(v, DT, c, null);
    for (const h of s.heads) {
      const dx = foe.x - h.x, dz = foe.z - h.z;
      expect(Math.hypot(dx, dz)).toBeGreaterThan(ANIM.clear - ANIM.start - 0.02);
      expect(Math.cos(Math.atan2(dx, dz) - h.yaw)).toBeGreaterThan(0.9);
    }
  });
  it('Verluste: die Vordersten fallen, der Letzte rückt auf, Nachbarn zucken; niemand springt', () => {
    const v = view({ foe: { x: 0, z: 6 } }), s = new SquadAnim(0.4), c = clips('schwert'), out: Head[] = [];
    for (let i = 0; i < 200; i++) s.step(v, DT, c, null);
    const mean = s.heads.reduce((a, h) => a + h.z, 0) / 12;
    v.heads = 9; s.fall(v, 3, c, out);
    expect(out.length).toBe(3); expect(out.reduce((a, h) => a + h.z, 0) / 3).toBeGreaterThan(mean);
    expect(s.heads.length).toBe(9); expect(s.heads.some((h) => h.clip === c.treffer)).toBe(true);
    for (let i = 0; i < 300; i++) { const p = s.heads.map((h) => [h.x, h.z]); s.step(v, DT, c, null); s.heads.forEach((h, k) => expect(Math.hypot(h.x - p[k][0], h.z - p[k][1])).toBeLessThan(ANIM.catchUp * DT * 1.3)); }
  });
  it('Gefallene: brechen am Platz zusammen; Weggeschleuderte überschlagen sich, landen liegend am Boden und verschwinden', () => {
    const c = clips('musketier');
    for (const p of [0, 9]) {
      const h = takeHead(); h.x = 1; h.y = 3; h.z = 2; h.gy = 3; h.phase = 0.4; h.build = 0.7;
      const f = new Fallen(); f.start(h, 'musketier', c, p, 1, 0);
      let t = 0, top = 0, still = 0;
      while (f.step(DT) && t < 30) { t += DT; top = Math.max(top, h.y); if (f.flown >= f.fly) { expect(f.pitch).toBe(0); if (++still === 60) expect(h.y).toBeCloseTo(3, 3); } }
      expect(t).toBeLessThan(9); expect(f.h).toBeNull();
      if (p) expect(top).toBeGreaterThan(4); else expect(Math.hypot(h.x - 1, h.z - 2)).toBeLessThan(0.01);
    }
  });
  it('im Boot bleibt jeder auf seinem Platz; ein Sprung der ganzen Aufstellung setzt alle neu', () => {
    const v = view({ aboard: true, compact: 0.45, heads: 4 }), s = new SquadAnim(0.4), c = clips('schwert');
    for (let i = 0; i < 60; i++) { v.x += 5 * DT; s.step(v, DT, c, null); }
    for (const h of s.heads) expect(Math.hypot(h.x - v.x, h.z - v.z)).toBeLessThan(1.1);
    v.aboard = false; v.x += 200; s.step(v, DT, c, null);
    for (const h of s.heads) expect(Math.hypot(h.x - v.x, h.z - v.z)).toBeLessThan(2);
  });
});

describe('Darstellung', () => {
  it('Stufen wechseln mit Spielraum', () => {
    expect(troopLod(5, 2)).toBe(0); expect(troopLod(TROOP_LOD.mid, 0)).toBe(0); expect(troopLod(TROOP_LOD.mid, 1)).toBe(1); expect(troopLod(TROOP_LOD.far, 1)).toBe(1); expect(troopLod(TROOP_LOD.far, 2)).toBe(2); expect(troopLod(TROOP_LOD.horizon, 2)).toBe(2); expect(troopLod(TROOP_LOD.horizon, 3)).toBe(3); expect(troopLod(200, 0)).toBe(3);
  });
  it('zeichnet jeden Kopf genau einmal, leere Stufen gar nicht, ferne ohne Schatten; gibt Netz-Sätze zurück statt neue anzulegen', () => {
    setTroopKit(kit);
    try {
      const scene = new Scene(); TroopRenderer.eye.set(0, 2, 0);
      const r = new TroopRenderer(scene, true, { cap: 200 });
      const vs = [view({ z: 12, heads: 18 }), view({ z: 29, heads: 18, seed: 0.2 }), view({ z: 90, heads: 18, seed: 0.8, typ: 'musketier' })];
      for (let i = 0; i < 5; i++) r.update(vs, i * DT, DT);
      expect(r.drawn).toBe(54); expect(r.drawCalls).toBe(3);
      const on = r.root.children.filter((m) => m.visible); expect(on.length).toBe(3);
      expect(on.filter((m) => m.castShadow).length).toBe(2);
      const each = ([[1, 'schwert'], [2, 'schwert'], [3, 'musketier']] as const).reduce((a, [l, t]) => a + troopIndex(kit, t, l, { hat: hatFor(t) }).count / 3, 0);
      expect(r.triangles).toBe(18 * each);
      // dicht vor der Kamera: höchstens so viele volle Uniformen, wie es Plätze gibt, der Rest in der nächsten Stufe
      const near = [view({ z: 0, heads: 18 }), view({ z: 0, x: 1, heads: 18, seed: 0.6 })]; r.update(near, 1, DT);
      expect(r.drawn).toBe(36); expect((r.root.children.find((m) => m.name === 'truppen_schwert_0') as unknown as { count: number }).count).toBe(TROOP_LOD.cap[0]);
      for (let i = 0; i < 5; i++) r.update(vs, 2 + i * DT, DT);
      r.fall(vs[0], 2, { flingX: 0, flingZ: 1, flingP: 9 }); vs[0].heads = 16; r.update(vs, 1, DT); expect(r.drawn).toBe(54);
      const sets = troopMemory().saetze;
      r.dispose(); expect(scene.children.length).toBe(0);
      const r2 = new TroopRenderer(scene, true, { cap: 200 }); r2.update(vs, 0, DT); expect(troopMemory().saetze).toBe(sets); r2.dispose();
    } finally { setTroopKit(null); }
  });
  it('Paket samt Bildern und neun vollen Netz-Sätzen bleibt unter 12 MB', () => {
    setTroopKit(kit);
    try {
      const m = troopMemory();
      // Bilder blockweise verdichtet: Farbe 4 Bit, Maske 4 Bit, Relief 8 Bit je Bildpunkt, dazu ein Drittel für die kleineren Bildstufen
      const bilder = (4096 * 1664 / 2 + 2048 * 832 / 2 + 2048 * 832) * 4 / 3, plaetze = TROOP_LOD.cap.reduce((a, c) => a + c, 150);
      expect(m.netze + m.bewegung + bilder + 9 * plaetze * (64 + 12 + 16)).toBeLessThan(12e6);
    } finally { setTroopKit(null); }
  });
  it('Überlebende: ein Mensch je Eintrag, mit und ohne Kopftuch', () => {
    setTroopKit(kit);
    try {
      TroopRenderer.eye.set(0, 2, 0);
      const c = new CastawayCrowd(24); expect(c.begin()).toBe(true);
      for (let i = 0; i < 6; i++) c.put(i, CASTAWAY_POSES[i % 5], new Matrix4().setPosition(new Vector3(i, 0, 5)), 1.3);
      c.end();
      expect(c.root.children.reduce((s, m) => s + (m.visible ? (m as unknown as { count: number }).count : 0), 0)).toBe(6);
      c.dispose();
    } finally { setTroopKit(null); }
  });
  it('der Trupp meldet, wann er zuschlägt – und nur, wenn ein Ziel in Reichweite ist', () => {
    const foe = { x: 0, z: 30, radius: 0.5, alive: true };
    const w: TroopWorld = { enemies: () => [foe], hit: () => { hits.push(t); }, ground: { height: () => 0, constrain: (x, z) => ({ x, z }) }, nav: () => null };
    const q = new TroopSquad('schwert', 8, 5, 'p1' as never, 0.4), hits: number[] = [], seen: number[] = [];
    q.place(0, 0, 0, w.ground); let t = 0;
    expect(viewOfSquad(q).pre).toBe(99);
    for (let i = 0; i < 1200 && hits.length < 3; i++) { const pre = q.swingIn; t += DT; const n = hits.length; q.update(DT, { x: 0, z: 0, yaw: 0 }, w, []); if (hits.length > n) seen.push(pre); }
    expect(hits.length).toBe(3); expect(hits[1] - hits[0]).toBeGreaterThan(TROOPS.schwert.cd * 0.85);
    // unmittelbar vor dem zweiten und dritten Schlag stand die Uhr fast auf null
    for (const p of seen.slice(1)) expect(p).toBeLessThan(0.03);
  });
});

describe('Bilder blockweise verdichten (Worker-Rechnung)', () => {
  const bild = (w: number, h: number, f: (x: number, y: number) => number[]) => { const o = new Uint8Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o.set([...f(x, y), 255], (y * w + x) * 4); return o; };
  const fehler = (a: Uint8Array, b: Uint8Array) => { let s = 0, m = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const d = Math.abs(a[i] - b[i]); s += d * d; m = Math.max(m, d); } return { rms: Math.sqrt(s / (a.length * 0.75)), m }; };
  it('eine Farbe bleibt eine Farbe, Verläufe und Kanten bleiben ohne sichtbare Stufen', () => {
    for (const c of [[0, 0, 0], [255, 255, 255], [180, 32, 42], [27, 46, 92]]) { const s = bild(8, 8, () => c); expect(fehler(s, unpackBc1(packLevel(s, 8, 8, 'bc1'), 8, 8)).m).toBeLessThanOrEqual(5); }
    const v = bild(64, 64, (x, y) => [60 + x * 2, 40 + y, 90 + x]); expect(fehler(v, unpackBc1(packLevel(v, 64, 64, 'bc1'), 64, 64)).rms).toBeLessThan(4);
    const k = bild(16, 16, (x) => (x < 6 ? [200, 30, 30] : [240, 236, 220])); expect(fehler(k, unpackBc1(packLevel(k, 16, 16, 'bc1'), 16, 16)).rms).toBeLessThan(4);
  });
  it('alle kleineren Bildstufen bis 1 × 1, Größe wie gerechnet; Relief je Kanal mit acht Stufen', () => {
    const s = bild(64, 32, (x, y) => [x * 4, y * 8, 0]), l = packImage(s, 64, 32, 'bc1', true);
    expect(l.map((m) => `${m.width}x${m.height}`)).toEqual(['64x32', '32x16', '16x8', '8x4', '4x2', '2x1', '1x1']); expect(l.map((m) => m.data.length)).toEqual([1024, 256, 64, 16, 8, 8, 8]);
    const r = packLevel(s, 64, 32, 'bc5'); expect(r.length).toBe(2048);
    // erster Block, Kanal 0: Endpunkte sind größter und kleinster Wert
    expect([r[0], r[1]]).toEqual([12, 0]); expect([r[8], r[9]]).toEqual([24, 0]);
  });
});
