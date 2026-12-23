// Ufer der Spalten (Kanäle, Klüfte, Meeresarme, Lavagräben): die Wände zeigen zum Wasser, die Lava kennt ihre Lage im Strom.
// Bis 6.0 lag die Vorderseite landeinwärts: die ferne Wand fehlte im Bild (darunter sah man das Meer), die nahe stand als dunkles Band über dem Rand.
import { describe, expect, it } from 'vitest';
import { Mesh, Ray, Vector3 } from 'three';
import { SITES } from '../src/data/settlements';
import { FOG_PART } from '../src/render/fxShaderParts';
import { coastK } from '../src/world/islandGround';
import { pointAt, polyLength, riftHalf } from '../src/world/riftMath';
import { allIslands, buildIsland } from './helpers/build600';

const near = (pts: readonly (readonly [number, number])[], x: number, z: number): [number, number] => {
  let best = Infinity, bx = 0, bz = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [cx, cz] = pts[i], dx = cx - ax, dz = cz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; }
  }
  return [bx, bz];
};

describe('Ufer der Spalten', () => {
  for (const id of ['kuroganeschlund', 'chateausoleil', 'sturmkroneruinen']) it(`${id}: jede steile Fläche schaut zum Wasser, jede flache nach oben`, () => {
    const def = allIslands().find((d) => d.id === id)!, rifts = SITES[def.site!].rifts!, B = buildIsland(def);
    let walls = 0, wrong = 0, flat = 0, down = 0;
    B.group.traverse((m) => {
      if (!(m instanceof Mesh) || !/^insel:spalt(ufer|mauer)$/.test(m.name)) return;
      const P = m.geometry.getAttribute('position'), I = m.geometry.getIndex()!, a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
      for (let i = 0; i < I.count; i += 3) {
        a.fromBufferAttribute(P, I.getX(i)); b.fromBufferAttribute(P, I.getX(i + 1)); c.fromBufferAttribute(P, I.getX(i + 2));
        n.copy(b).sub(a).cross(c.clone().sub(a)); if (n.length() < 1e-5) continue; n.normalize();
        const x = (a.x + b.x + c.x) / 3, z = (a.z + b.z + c.z) / 3;
        if (Math.abs(n.y) > 0.75) { flat++; if (n.y < 0) down++; continue; }
        if (Math.abs(n.y) > 0.35) continue;
        let bd = Infinity, vx = 0, vz = 0; for (const r of rifts) { const [px, pz] = near(r.pts, x, z), d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; vx = px - x; vz = pz - z; } }
        walls++; if (n.x * vx + n.z * vz < 0) wrong++;
      }
    });
    expect(walls).toBeGreaterThan(200);
    // an den runden Enden eines Beckens schaut ein Teil der Wand schräg an der Mittellinie vorbei
    expect(wrong / walls).toBeLessThan(0.06);
    expect(down / Math.max(1, flat)).toBeLessThan(0.06);
  });

  // Brückenköpfe, Häuser und Straßen ebnen den Rand nach dem Bau der Spalte ein: die Lippe muss an der ENDhöhe des Geländes sitzen.
  // Vorher klaffte neben den Brücken ein Schlitz bis 0,8 m, durch den man unter der Insel das Meer sah (weißes Dreieck in der Wiese)
  for (const id of ['kronenklippe', 'webersund', 'muskatbucht', 'kuroganeschlund']) it(`${id}: zwischen Uferwand und Bodenkante klafft kein Schlitz`, () => {
    const def = allIslands().find((d) => d.id === id)!, B = buildIsland(def), cells = new Map<string, number[]>(), tri: number[] = [], ray = new Ray(), hit = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), p = { x: 0, z: 0, dx: 0, dz: 0 };
    B.group.traverse((m) => {
      if (!(m instanceof Mesh) || !/^insel:(grund|wiese|spaltufer|spaltmauer)$/.test(m.name)) return;
      const P = m.geometry.getAttribute('position'), I = m.geometry.getIndex()!;
      for (let i = 0; i < I.count; i += 3) {
        const k = tri.length / 9, x = [0, 1, 2].map((e) => P.getX(I.getX(i + e))), z = [0, 1, 2].map((e) => P.getZ(I.getX(i + e)));
        for (let e = 0; e < 3; e++) tri.push(x[e], P.getY(I.getX(i + e)), z[e]);
        for (let u = Math.floor(Math.min(...x) / 4); u <= Math.floor(Math.max(...x) / 4); u++) for (let v = Math.floor(Math.min(...z) / 4); v <= Math.floor(Math.max(...z) / 4); v++) { const key = `${u},${v}`, l = cells.get(key); if (l) l.push(k); else cells.set(key, [k]); }
      }
    });
    const T = Array.from({ length: 45 }, (_, i) => i * 0.1); // (dicht genug: der Strahl streift manche Rasterzelle nur an der Ecke)
    /** Abstand bis zur ersten Fläche waagrecht landeinwärts */
    const wall = (x: number, y: number, z: number, ux: number, uz: number): number => {
      ray.origin.set(x, y, z); ray.direction.set(ux, 0, uz).normalize(); let best = Infinity;
      for (const key of new Set(T.map((t) => `${Math.floor((x + ux * t) / 4)},${Math.floor((z + uz * t) / 4)}`))) for (const k of cells.get(key) ?? []) {
        a.fromArray(tri, k * 9); b.fromArray(tri, k * 9 + 3); c.fromArray(tri, k * 9 + 6);
        if (ray.intersectTriangle(a, b, c, false, hit)) best = Math.min(best, hit.distanceTo(ray.origin));
      }
      return best;
    };
    let n = 0; const open: string[] = [];
    for (const r of SITES[def.site!].rifts!) {
      const total = polyLength(r.pts);
      for (let s = 2; s < total - 2; s += 0.5) for (const side of [-1, 1]) {
        pointAt(r.pts, s, p); const ux = -p.dz * side, uz = p.dx * side, h = riftHalf(r, s, total, side), X = p.x + ux * (h + 1.6), Z = p.z + uz * (h + 1.6), y = B.walk.field!(X, Z); // (Gelände ohne Laufdeck der Brücken)
        if (h < 1 || !(y > 0.6) || Math.hypot(X, Z) > def.r * coastK(B.walk.coast, Math.atan2(Z, X)) * 0.94) continue;
        // (Start vor den Felsvorsprüngen der Wand)
        const o = Math.min(2.2, h); n++; for (const d of [0.15, 0.4]) if (wall(p.x + ux * (h - o), y - d, p.z + uz * (h - o), ux, uz) > o + 2) { open.push(`${X.toFixed(0)}, ${Z.toFixed(0)} (${d} m unter ${y.toFixed(1)} m)`); break; }
      }
    }
    expect(n).toBeGreaterThan(300);
    expect(open).toEqual([]);
  });
  it('Lava: Lage im Strom je Eckpunkt, Teil der gebündelten Effekt-Familie', () => {
    const def = allIslands().find((d) => d.id === 'kuroganeschlund')!, B = buildIsland(def), list: Mesh[] = [];
    B.group.traverse((m) => { if (m instanceof Mesh && /^insel:lava/.test(m.name)) list.push(m); });
    expect(list.length).toBeGreaterThan(0);
    for (const m of list) {
      expect((m.material as unknown as { uniforms: { uSkPart: { value: number } } }).uniforms.uSkPart.value).toBe(FOG_PART.lava);
      expect(m.geometry.getAttribute('normal')).toBeTruthy();
      const c = m.geometry.getAttribute('color'); let mid = 0;
      for (let i = 0; i < c.count; i++) { const v = c.getZ(i); expect(Number.isFinite(c.getX(i)) && Number.isFinite(c.getY(i)) && v >= 0 && v <= 3).toBe(true); if (v > 0.95) mid++; }
      expect(mid).toBeGreaterThan(0);
    }
  });
});
