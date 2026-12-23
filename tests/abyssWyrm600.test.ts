// Update 6.0: der Tiefenschlund (großer Showdown, Kapitel „Die Sturmkrone“) – neue Gestalt, unveränderte Kampfwerte
import { describe, expect, it } from 'vitest';
import { Mesh, Scene, Vector3, type BufferGeometry, type InstancedMesh } from 'three';
import { ABYSS_LAIR, SeaBoss, WYRM, wyrmGirth, type SeaBossHooks } from '../src/naval/seaBoss';
import { RING_KINDS, wyrmEye, wyrmFin, wyrmFrill, wyrmGlint, wyrmJaw, wyrmPalate, wyrmPearls, wyrmRing, wyrmSkull, wyrmSlit, wyrmSteps, wyrmTongue } from '../src/naval/wyrmForm';
import type { Ship } from '../src/entities/ship/ship';

const tris = (g: BufferGeometry) => g.index!.count / 3;
/** Rauminhalt (positiv, wenn die Flächen nach außen zeigen) */
const volume = (g: BufferGeometry) => { const p = g.getAttribute('position'), i = g.index!, a = new Vector3(), b = new Vector3(), c = new Vector3(); let v = 0; for (let k = 0; k < i.count; k += 3) { a.fromBufferAttribute(p, i.getX(k)); b.fromBufferAttribute(p, i.getX(k + 1)); c.fromBufferAttribute(p, i.getX(k + 2)); v += a.dot(b.cross(c)) / 6; } return v; };
const ship = (x: number, z: number) => ({ x, z, heading: 0, speed: 0, cls: { W: 8 } }) as unknown as Ship;
const quiet = (o: Partial<SeaBossHooks> = {}): SeaBossHooks => ({ shake() {}, splash() {}, hitPlayer() {}, roar() {}, ...o });

describe('Gestalt', () => {
  it('Formen sind sauber: endliche Werte, Flächen nach außen, Farben gesetzt, Dreiecke im Rahmen', () => {
    const all = (fine: boolean) => [['ring', wyrmRing(fine)], ['fin', wyrmFin(fine)], ['skull', wyrmSkull(fine)], ['horns', wyrmSkull(fine, true)], ['frill', wyrmFrill(fine)], ['jaw', wyrmJaw(fine)], ['fangs', wyrmJaw(fine, true)], ['palate', wyrmPalate(fine)], ['tongue', wyrmTongue(fine)]] as const;
    for (const [n, g] of [...all(true), ...all(false), ['eye', wyrmEye()], ['pearls', wyrmPearls()], ['slit', wyrmSlit()], ['glint', wyrmGlint()]] as const) {
      for (const a of ['position', 'normal', 'color']) expect((g.getAttribute(a).array as Float32Array).every(Number.isFinite), `${n} ${a}`).toBe(true);
      if (n !== 'slit' && n !== 'glint' && n !== 'palate' && n !== 'tongue') expect(volume(g), n).toBeGreaterThan(0);
    }
    // volles Netz nur auf den PC-Stufen (Bildkosten im Browser gemessen), das grobe bleibt im alten Rahmen
    const sum = (fine: boolean) => all(fine).reduce((m, [n, g]) => m + tris(g) * (n === 'ring' || n === 'fin' ? WYRM.RINGS : 1), 0);
    expect(sum(true)).toBeLessThan(420_000); expect(sum(false)).toBeLessThan(110_000);
  });
  it('Gaumen und Zunge sind eigene glatte Netze: lückenlos an der Haut, ohne Hautrelief vor der Glut', () => {
    for (const [skin, maw] of [[wyrmSkull(true), wyrmPalate(true)], [wyrmJaw(true), wyrmTongue(true)]] as const) {
      const keys = (g: BufferGeometry) => { const p = g.getAttribute('position'), n = g.getAttribute('normal'), s = new Map<string, string>(); for (let i = 0; i < p.count; i++) s.set([p.getX(i), p.getY(i), p.getZ(i)].map((q) => q.toFixed(4)).join(), [n.getX(i), n.getY(i), n.getZ(i)].map((q) => q.toFixed(3)).join()); return s; };
      const a = keys(skin), b = keys(maw), seam = [...b].filter(([k]) => a.has(k)); expect(tris(maw)).toBeGreaterThan(3000); expect(volume(skin) + volume(maw)).toBeGreaterThan(0);
      // die Naht teilt Punkte UND Normalen: kein Spalt, keine Lichtkante
      expect(seam.length).toBeGreaterThan(100); expect(seam.filter(([k, n]) => a.get(k) !== n).length).toBeLessThan(seam.length * 0.02);
    }
    const head = new SeaBoss(new Scene(), 15).group.children.at(-1)!, mats = new Set<unknown>(); head.traverse((o) => { if (o instanceof Mesh && (o.geometry === wyrmPalate(true) || o.geometry === wyrmTongue(true))) { mats.add(o.material); expect(o.castShadow && o.receiveShadow).toBe(true); } }); expect(mats.size).toBe(1);
  });
  it('die Formen entstehen in vielen kleinen Schritten und liegen danach fertig bereit', () => {
    let n = 0; for (const _ of wyrmSteps(true)) n++;
    expect(n).toBeGreaterThan(40); const a = wyrmSkull(true); expect(wyrmSkull(true)).toBe(a); expect(new SeaBoss(new Scene(), 15).group.children.length).toBe(3 + RING_KINDS);
  });
  it('Augen sitzen in den Lidern: rechts und links gleich, Blick nach vorn außen, die Glut im Tod erlischt', () => {
    const b = new SeaBoss(new Scene(), 15), s = ship(ABYSS_LAIR.x + 70, ABYSS_LAIR.z); const glow: number[] = [];
    for (let i = 0; i < 60 * 9; i++) b.update(1 / 60, () => 0, s, quiet({ glow: (_p, k) => glow.push(k) }));
    expect(Math.max(...glow)).toBeGreaterThan(0.9); expect(Math.min(...glow)).toBe(0); expect(glow.every((k) => k >= 0 && k <= 1.001)).toBe(true);
    b.damage(1e6); glow.length = 0; for (let i = 0; i < 60 * 3; i++) b.update(1 / 60, () => 0, s, quiet({ glow: (_p, k) => glow.push(k) })); expect(Math.max(...glow)).toBe(0);
  });
  it('der Leib ist durchgehend: jeder Ring reicht bis zum nächsten, Kopf und Hals hängen zusammen', () => {
    const b = new SeaBoss(new Scene(), 15), s = ship(ABYSS_LAIR.x + 90, ABYSS_LAIR.z);
    for (let i = 0; i < 60 * 40; i++) {
      b.update(1 / 60, () => 0, s, quiet());
      if (b.up < 0.95 || i % 7) continue;
      const line = (b as unknown as { line: Vector3[] }).line;
      for (let k = 1; k < line.length; k++) expect(line[k].distanceTo(line[k - 1]), `Ring ${k}`).toBeLessThan(6.2);
      expect(line[0].distanceTo(b.headPos)).toBeLessThan(3.5);
      const im = (b as unknown as { rings: InstancedMesh[] }).rings; expect(im.reduce((n, q) => n + q.count, 0)).toBe(WYRM.RINGS);
      for (const q of im) expect((q.instanceMatrix.array as Float32Array).every(Number.isFinite)).toBe(true);
    }
    expect(b.up).toBeGreaterThan(0); expect(wyrmGirth(0)).toBeLessThan(wyrmGirth(WYRM.NECK)); expect(wyrmGirth(WYRM.RINGS - 1)).toBeLessThan(0.6);
  });
});

describe('Wasserkontakt', () => {
  it('wo der Leib durch die Oberfläche bricht, schäumt das Meer: wenige Spuren je Takt, nur am Leib, nie abgetaucht', () => {
    const b = new SeaBoss(new Scene(), 15), s = ship(ABYSS_LAIR.x + 90, ABYSS_LAIR.z), per: number[] = [];
    let n = 0, far = 0;
    const foam = (ax: number, az: number, bx: number, bz: number, r: number, k: number) => {
      n++; expect([ax, az, bx, bz, r, k].every(Number.isFinite)).toBe(true); expect(k).toBeGreaterThan(0); expect(k).toBeLessThanOrEqual(1); expect(r).toBeLessThan(6);
      far = Math.max(far, Math.hypot(bx - ax, bz - az));
    };
    b.update(1 / 60, () => 0, s, quiet({ foam })); expect(n).toBe(0);
    for (let i = 0; i < 60 * 12; i++) { n = 0; b.update(1 / 60, () => 0, s, quiet({ foam })); if (b.up > 0.9 && n) per.push(n); }
    // Schleier und Wasserfäden: endlich, klein, höchstens ein paar Dutzend zugleich in der Luft (der Vorrat der Gischt ist geteilt)
    let jets = 0, threads = 0, air = 0;
    const jet = (...v: number[]) => { jets++; if (v[6] < 0) threads++; air += v[7]; expect(v.every(Number.isFinite)).toBe(true); expect(Math.abs(v[6])).toBeLessThan(2.6); expect(v[8]).toBeLessThanOrEqual(0.6); };
    for (let i = 0; i < 60 * 10; i++) b.update(1 / 60, () => 0, s, quiet({ jet }));
    expect(threads).toBeGreaterThan(20); expect(jets).toBeGreaterThan(threads); expect(air / 10).toBeLessThan(140);
    expect(per.length).toBeGreaterThan(60); expect(Math.max(...per)).toBeLessThanOrEqual(9); expect(Math.min(...per)).toBeGreaterThan(1); expect(far).toBeLessThan(22);
  });
});

describe('Kampf wie bisher', () => {
  it('Leben 600 je Stufe, speit 3 (unter 40 % Leben 5) Kugeln zu 22 Schaden, nichts wird nachgelegt', () => {
    const scene = new Scene(), b = new SeaBoss(scene, 15), s = ship(ABYSS_LAIR.x + 70, ABYSS_LAIR.z), hits: number[] = [];
    expect(b.maxHp).toBe(9000);
    const flying = () => (b as unknown as { lobs: { life: number }[] }).lobs.filter((l) => l.life > 0).length;
    let most = 0, n = 0; const kids = scene.children.length; scene.traverse((o) => { if (o instanceof Mesh) n++; });
    for (let i = 0; i < 60 * 12; i++) { b.update(1 / 60, () => 0, s, quiet({ hitPlayer: (d) => hits.push(d) })); most = Math.max(most, flying()); }
    expect(most).toBe(3); expect(hits.length).toBeGreaterThan(0); expect(new Set(hits)).toEqual(new Set([22]));
    b.damage(6000); most = 0;
    for (let i = 0; i < 60 * 25; i++) { b.update(1 / 60, () => 0, s, quiet()); most = Math.max(most, flying()); }
    expect(most).toBeGreaterThanOrEqual(5); expect(most).toBeLessThanOrEqual(WYRM.LOBS);
    let m = 0; scene.traverse((o) => { if (o instanceof Mesh) m++; }); expect([scene.children.length, m]).toEqual([kids, n]);
    b.dispose(); expect(scene.children.filter((o) => o.type !== 'Group' && o.parent === scene).length).toBeLessThanOrEqual(WYRM.LOBS);
  });
  it('trifft, was aus dem Wasser ragt, nicht den abgetauchten Leib; tot bleibt tot', () => {
    const b = new SeaBoss(new Scene(), 15), s = ship(ABYSS_LAIR.x + 70, ABYSS_LAIR.z);
    expect(b.hitTest(b.headPos.clone())).toBe(false);
    for (let i = 0; i < 60 * 6; i++) b.update(1 / 60, () => 0, s, quiet());
    expect(b.hitTest(b.headPos.clone())).toBe(true); expect(b.hitTest(b.headPos.clone().setY(60))).toBe(false);
    b.damage(1e6); expect(b.alive).toBe(false); expect(b.hitTest(b.headPos.clone())).toBe(false);
    for (let i = 0; i < 60 * 8; i++) b.update(1 / 60, () => 0, s, quiet());
    expect(b.up).toBeLessThan(0.1);
  });
});
