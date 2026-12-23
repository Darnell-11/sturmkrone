// 6.0 – Punkte auf der Kleidung: starre Teile an der Hüfte (Laterne, Gürtel, Pistole) hängen am Hüftknochen, der Stoff darüber folgt aber
// auch Wirbelsäule und Oberschenkeln – in Kampfhaltung stand dazwischen bis 8 cm Luft. Beim Anziehen werden in der Bind-Lage Punkte auf der
// Kleidung gesucht und an ihre Knochen gehängt; je Bild liefern sie ihre Lage relativ zur Hüfte. Keine Speicheranforderung je Bild.
import { Matrix4, Vector3, type Bone, type BufferAttribute, type InterleavedBufferAttribute, type Object3D, type SkinnedMesh } from 'three';

import { ClothNode, FigureCloth } from './clothFigure';

type Attr = BufferAttribute | InterleavedBufferAttribute;
/** Stücke, an denen nichts hängt */
const SKIP: ReadonlySet<string> = new Set(['hair', 'beard', 'hands', 'feet', 'cape', 'eyepatch', 'earring']);
/** Laterne: weitester Griff des Hakens, größte Wanderung (m). Gürtel: Strahlen, Grenzen der Weitung */
export const CLOTH_HOLD = { reach: 0.16, follow: 0.06, rays: 12, grow: [0.88, 1.2] } as const;
/** Umriss des Gürtels: Strahlen rundum, halbe Bandhöhe (m), größte Lücke, die straffes Leder über einer Mulde stehen lässt (m) */
export const RIM = { rays: 48, half: 0.045, span: 0.007 } as const;

const _r = new Matrix4(), _inv = new Matrix4(), _v = new Vector3(), _p = new Vector3();
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _c = new Vector3();

/** Nächster Punkt der Strecke a–b zum Ort (x, z) in der Waagrechten: Anteil 0 … 1 */
export function nearestOnSegment(ax: number, az: number, bx: number, bz: number, x: number, z: number): number {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  return l < 1e-12 ? 0 : Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l));
}
/** Schnitt des Strahls vom Ursprung in Richtung (dx, dz) mit der Strecke a–b: Anteil auf der Strecke, −1 = kein Treffer */
export function rayOnSegment(ax: number, az: number, bx: number, bz: number, dx: number, dz: number): number {
  const ex = bx - ax, ez = bz - az, det = dx * ez - dz * ex;
  if (Math.abs(det) < 1e-9) return -1;
  const s = (dz * ax - dx * az) / det, t = (ax * ez - az * ex) / det;
  return s >= 0 && s <= 1 && t > 0 ? s : -1;
}

/** Punkt in einem Dreieck eines Netzes */
interface Pick { m: SkinnedMesh; id: number[]; f: number[]; act: number[] }
interface Track { b: (Bone | null)[]; w: number[]; q: Vector3[]; rest: Vector3; now: Vector3 }

export class ClothTrack {
  readonly points: Track[] = [];
  private readonly bones: Bone[] = [];
  private readonly mats: Matrix4[] = [];

  /** `node` = Kind von `hips`: in seinem Raum stehen alle Punkte (Meter, +Y oben) */
  constructor(readonly worn: readonly SkinnedMesh[], readonly node: Object3D, private readonly hips: Object3D) {}

  /** Alle Strecken, in denen die Kleidung die Höhen `ys` schneidet (Bind-Lage): Enden im Raum des Knotens, Anteile an den Ecken, `h` = welche Höhe */
  slice(ys: readonly number[], cb: (ax: number, az: number, bx: number, bz: number, A: number[], B: number[], pick: (f: number[]) => Pick, slot: string, h: number) => void) {
    this.node.updateMatrix();
    const inv = new Matrix4().copy(this.node.matrix).invert(), P = [new Vector3(), new Vector3(), new Vector3()];
    for (const m of this.worn) {
      const g = m.geometry, p = g.attributes.position as Attr | undefined, sk = m.skeleton, slot = String(m.userData.heroSlot ?? 'haut'), hi = sk?.bones.indexOf(this.hips as Bone) ?? -1;
      if (!m.visible || !p || hi < 0 || SKIP.has(slot) || !g.attributes.skinIndex || !p.count) continue;
      _r.copy(inv).multiply(sk.boneInverses[hi]).multiply(m.bindMatrix);
      const act = active(m), I = g.index, n = I ? I.count : p.count, X = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) point(m, act, i, _v).applyMatrix4(_r).toArray(X, i * 3);
      for (let i = 0; i + 2 < n; i += 3) for (let h = 0; h < ys.length; h++) {
        const i0 = I ? I.getX(i) : i, i1 = I ? I.getX(i + 1) : i + 1, i2 = I ? I.getX(i + 2) : i + 2, y = ys[h];
        if (Math.min(X[i0 * 3 + 1], X[i1 * 3 + 1], X[i2 * 3 + 1]) > y || Math.max(X[i0 * 3 + 1], X[i1 * 3 + 1], X[i2 * 3 + 1]) < y) continue;
        const id = [i0, i1, i2];
        for (let k = 0; k < 3; k++) P[k].fromArray(X, id[k] * 3);
        const cut: number[][] = [];
        for (let k = 0; k < 3 && cut.length < 2; k++) {
          const a = P[k], b = P[(k + 1) % 3];
          if ((a.y - y) * (b.y - y) > 0 || Math.abs(b.y - a.y) < 1e-9) continue;
          const s = (y - a.y) / (b.y - a.y), f = [0, 0, 0];
          f[k] = 1 - s; f[(k + 1) % 3] = s;
          cut.push(f);
        }
        if (cut.length < 2) continue;
        const [A, B] = cut, at = (f: number[], c: 'x' | 'z') => P[0][c] * f[0] + P[1][c] * f[1] + P[2][c] * f[2];
        cb(at(A, 'x'), at(A, 'z'), at(B, 'x'), at(B, 'z'), A, B, (f) => ({ m, id, f, act }), slot, h);
      }
    }
  }

  /** Punkt an seine (höchstens vier) Knochen hängen; `rest` = Lage in der Bind-Haltung */
  hold({ m, id, f, act }: Pick, rest: Vector3) {
    const si = m.geometry.attributes.skinIndex as Attr, sw = m.geometry.attributes.skinWeight as Attr, w = new Map<number, number>(), t: Track = { b: [], w: [], q: [], rest: rest.clone(), now: rest.clone() };
    for (let k = 0; k < 3; k++) for (let c = 0; c < 4; c++) { const g = sw.getComponent(id[k], c) * f[k], b = si.getComponent(id[k], c); if (g > 0 && this.below(m.skeleton.bones[b])) w.set(b, (w.get(b) ?? 0) + g); }
    _p.set(0, 0, 0);
    for (let k = 0; k < 3; k++) _p.addScaledVector(point(m, act, id[k], _v), f[k]);
    _p.applyMatrix4(m.bindMatrix);
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, e) => s + e[1], 0);
    for (const [b, g] of top) {
      const bone = m.skeleton.bones[b];
      if (!this.bones.includes(bone)) { this.bones.push(bone); this.mats.push(new Matrix4()); }
      t.b.push(bone); t.w.push(g / sum); t.q.push(new Vector3().copy(_p).applyMatrix4(m.skeleton.boneInverses[b]));
    }
    this.points.push(t);
  }
  private below(b: Object3D | null | undefined): boolean { if (b instanceof ClothNode) return true; for (let o = b ?? null; o; o = o.parent) if (o === this.hips) return true; return false; }

  /** Lage aller Punkte im aktuellen Bild (nach dem Rig), relativ zur Hüfte */
  update() {
    _inv.copy(this.node.matrix).invert();
    for (let i = 0; i < this.bones.length; i++) {
      const M = this.mats[i].identity(), node = this.bones[i];
      if (node instanceof ClothNode) { FigureCloth.relTo(node, this.hips, M).premultiply(_inv); continue; }
      for (let o: Object3D | null = this.bones[i]; o && o !== this.hips; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
      M.premultiply(_inv);
    }
    for (const t of this.points) {
      t.now.set(0, 0, 0);
      for (let c = 0; c < t.b.length; c++) t.now.addScaledVector(_v.copy(t.q[c]).applyMatrix4(this.mats[this.bones.indexOf(t.b[c]!)]), t.w[c]);
    }
  }
}

/** Laterne liegt auf dem Stoff: Höhen unter dem Haken und seitliche Plätze der Stoffpunkte (m), Halbmesser der Laterne, größte Neigung (rad), Tempo (1/s) */
export const LAMP_REST = { ys: [0.24, 0.33, 0.42], ts: [-0.12, -0.06, 0, 0.06, 0.12], r: 0.062, wide: 0.1, near: 0.17, far: 0.5, max: 1.15, rate: 14 } as const;
/** Neigung nach außen, mit der die Laterne einen Stoffpunkt nur berührt: `out` nach außen, `side` seitlich, `down` unter der Öse (m) */
export function lampLean(out: number, side: number, down: number): number {
  const k = side / LAMP_REST.wide;
  if (k <= -1 || k >= 1) return 0;
  const e = out + LAMP_REST.r * Math.sqrt(1 - k * k), l = Math.hypot(e, down);
  return e <= 0 || down <= 0 || l < LAMP_REST.near || l > LAMP_REST.far ? 0 : Math.min(LAMP_REST.max, Math.atan2(e, down));
}

/** Haken der Laterne: der nächste Punkt der Kleidung zur Laternen-Achse (x, z) auf Höhe y */
export class HipHook {
  readonly track: ClothTrack;
  readonly at = new Vector3();
  dist = Infinity;
  /** Platz der Kleidung, an der der Haken greift (Prüfungen) */
  slot = '';
  /** Wanderung des Punkts gegenüber der Ruhelage (m, gedeckelt) */
  readonly move = new Vector3();
  /** Neigung der Laterne nach außen (rad), damit sie auf dem Stoff liegt, statt darin zu verschwinden (weite Robe in Kampfhaltung) */
  lean = 0;
  private ox = 0; private oz = 0;
  constructor(readonly worn: readonly SkinnedMesh[], node: Object3D, hips: Object3D, x: number, y: number, z: number) {
    this.track = new ClothTrack(worn, node, hips);
    let best: Pick | null = null;
    this.track.slice([y], (ax, az, bx, bz, A, B, pick, slot) => {
      const s = nearestOnSegment(ax, az, bx, bz, x, z), px = ax + (bx - ax) * s, pz = az + (bz - az) * s, d = Math.hypot(px - x, pz - z);
      if (d >= this.dist || d > CLOTH_HOLD.reach) return;
      this.dist = d; this.at.set(px, y, pz); this.slot = slot;
      best = pick(A.map((a, k) => a * (1 - s) + B[k] * s));
    });
    if (!best) return;
    this.track.hold(best, this.at);
    // Stoff neben der Laterne: je Höhe und seitlichem Platz der äußerste Punkt
    const l = this.dist || 1, ox = this.ox = (x - this.at.x) / l, oz = this.oz = (z - this.at.z) / l, { ys, ts } = LAMP_REST;
    const far = new Float32Array(ys.length * ts.length).fill(-0.2), got: (Pick | null)[] = Array.from(far, () => null), pos = got.map(() => new Vector3());
    this.track.slice(ys.map((d) => y - d), (ax, az, bx, bz, A, B, pick, _slot, h) => {
      const at = (ax - x) * -oz + (az - z) * ox, bt = (bx - x) * -oz + (bz - z) * ox;
      for (let k = 0; k < ts.length; k++) {
        const s = Math.abs(bt - at) < 1e-9 ? -1 : (ts[k] - at) / (bt - at), i = h * ts.length + k;
        if (s < 0 || s > 1) continue;
        const px = ax + (bx - ax) * s, pz = az + (bz - az) * s, o = (px - x) * ox + (pz - z) * oz;
        if (o <= far[i]) continue;
        far[i] = o; pos[i].set(px, y - ys[h], pz); got[i] = pick(A.map((a, c) => a * (1 - s) + B[c] * s));
      }
    });
    got.forEach((g, i) => { if (g) this.track.hold(g, pos[i]); });
  }
  /** `axis` = Achse der Laterne an der Öse (Raum des Knotens) */
  update(axis: Vector3, dt: number) {
    const P = this.track.points, t = P[0];
    if (!t) return;
    this.track.update();
    this.move.copy(t.now).sub(t.rest).clampLength(0, CLOTH_HOLD.follow);
    const x = axis.x + this.move.x, y = axis.y + this.move.y, z = axis.z + this.move.z;
    let want = 0;
    for (let i = 1; i < P.length; i++) {
      const n = P[i].now, dx = n.x - x, dz = n.z - z;
      want = Math.max(want, lampLean(dx * this.ox + dz * this.oz, dx * -this.oz + dz * this.ox, y - n.y));
    }
    this.lean += (want - this.lean) * Math.min(1, dt * LAMP_REST.rate);
  }
}

/**
 * Gürtelring: zwölf Punkte rund um die Taille; je Bild die Lage des Gürtels (`matrix`: Mitte, Weite, Neigung, Drehung) als beste
 * Anpassung an den Stoff. In der Ruhelage ist sie die Einheit.
 */
export class BeltRing {
  readonly track: ClothTrack;
  readonly matrix = new Matrix4();
  readonly ok: boolean;
  /** Umriss, an dem straffes Leder anliegt: Halbmesser je Richtung an Unter- und Oberkante (null = keine Kleidung gefunden) */
  readonly rim: [Float32Array, Float32Array] | null = null;
  /** Ausgleichsgewichte je Punkt für Mitte, X- und Z-Achse */
  private readonly k: [number, number, number][] = [];
  constructor(readonly worn: readonly SkinnedMesh[], node: Object3D, hips: Object3D, half: number = RIM.half) {
    this.track = new ClothTrack(worn, node, hips);
    const R = RIM.rays, out = [new Float32Array(R), new Float32Array(R), new Float32Array(R)];
    const N = CLOTH_HOLD.rays, best = new Array<{ r: number; p: Pick; at: Vector3 } | null>(N).fill(null);
    this.track.slice([-half, 0, half], (ax, az, bx, bz, A, B, pick, _slot, h) => {
      for (let i = 0; i < R; i++) {
        const a = (i / R) * Math.PI * 2, s = rayOnSegment(ax, az, bx, bz, Math.sin(a), Math.cos(a));
        if (s >= 0) { const r = Math.hypot(ax + (bx - ax) * s, az + (bz - az) * s); if (r < 0.3 && r > out[h][i]) out[h][i] = r; }
      }
      if (h !== 1) return;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a), s = rayOnSegment(ax, az, bx, bz, dx, dz);
        if (s < 0) continue;
        const x = ax + (bx - ax) * s, z = az + (bz - az) * s, r = Math.hypot(x, z);
        if (r > (best[i]?.r ?? 0) && r < 0.3) best[i] = { r, p: pick(A.map((q, k) => q * (1 - s) + B[k] * s)), at: new Vector3(x, 0, z) };
      }
    });
    const list = best.filter((b) => b !== null);
    this.ok = list.length >= 6;
    if (!this.ok) return;
    this.rim = rimOf(out);
    for (const b of list) this.track.hold(b.p, b.at);
    // kleinste Quadrate: P ≈ c + X·u + Z·w über die Ruhe-Orte (u, w)
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const { at } of list) { const v = [1, at.x, at.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i][j] += v[i] * v[j]; }
    const inv = inverse3(m);
    for (const { at } of list) { const v = [1, at.x, at.z]; this.k.push(inv.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]) as [number, number, number]); }
  }
  update(): Matrix4 {
    if (!this.ok) return this.matrix;
    this.track.update();
    _c.set(0, 0, 0); _x.set(0, 0, 0); _z.set(0, 0, 0);
    this.track.points.forEach(addFit, this.k);
    const lx = _x.length(), lz = _z.length(), [g0, g1] = CLOTH_HOLD.grow;
    _y.crossVectors(_z, _x).normalize();
    _x.multiplyScalar(Math.min(g1, Math.max(g0, lx)) / lx); _z.multiplyScalar(Math.min(g1, Math.max(g0, lz)) / lz);
    return this.matrix.makeBasis(_x, _y, _z).setPosition(_c);
  }
}
/**
 * Umriss straffen Leders über der Kleidung: Mulden bis `span` überspannt es (konvexe Hülle), tieferen folgt es. `rows` = Halbmesser je Richtung
 * unten, mitten, oben; das Band ist ein Kegel und liegt auch in der Mitte nirgends unter dem Stoff.
 */
export function rimOf(rows: readonly Float32Array[]): [Float32Array, Float32Array] | null {
  const taut = rows.map(tautRow);
  if (taut.some((r) => !r)) return null;
  const [a, m, b] = taut as Float32Array[];
  for (let i = 0; i < a.length; i++) { const up = Math.max(0, m[i] - (a[i] + b[i]) / 2); a[i] += up; b[i] += up; }
  return [a, b];
}
function tautRow(src: Float32Array): Float32Array | null {
  const n = src.length, r = Float32Array.from(src);
  if (r.reduce((s, v) => s + (v > 0 ? 1 : 0), 0) < n * 0.6) return null;
  for (let i = 0; i < n; i++) if (!(src[i] > 0)) { let p = 1, q = 1; while (!(src[(i - p + n) % n] > 0)) p++; while (!(src[(i + q) % n] > 0)) q++; r[i] = (src[(i - p + n) % n] * q + src[(i + q) % n] * p) / (p + q); }
  const w = (Math.PI * 2) / n, hull = Float32Array.from(r);
  // konvexe Hülle in Polarform: jede Sehne zwischen zwei Richtungen (weniger als eine halbe Drehung) hebt, was darunter liegt
  for (let i = 0; i < n; i++) for (let d = 2; d < n / 2; d++) {
    const A = r[i], B = r[(i + d) % n], s = A * B * Math.sin(d * w);
    for (let k = 1; k < d; k++) { const j = (i + k) % n, c = s / (A * Math.sin(k * w) + B * Math.sin((d - k) * w)); if (c > hull[j]) hull[j] = c; }
  }
  const o = new Float32Array(n), t = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.min(hull[i], r[i] + RIM.span);
  // zweimal glätten, nie unter den Stoff
  for (let pass = 0; pass < 2; pass++) { for (let i = 0; i < n; i++) t[i] = Math.max(r[i], (o[(i + n - 1) % n] + 2 * o[i] + o[(i + 1) % n]) / 4); o.set(t); }
  return o;
}
function addFit(this: [number, number, number][], t: Track, i: number) { const k = this[i]; _c.addScaledVector(t.now, k[0]); _x.addScaledVector(t.now, k[1]); _z.addScaledVector(t.now, k[2]); }
function inverse3(m: number[][]): number[][] {
  const [a, b, c] = m, C = (p: number, q: number, r: number, s: number) => p * s - q * r;
  const det = a[0] * C(b[1], b[2], c[1], c[2]) - a[1] * C(b[0], b[2], c[0], c[2]) + a[2] * C(b[0], b[1], c[0], c[1]);
  return [
    [C(b[1], b[2], c[1], c[2]), -C(a[1], a[2], c[1], c[2]), C(a[1], a[2], b[1], b[2])],
    [-C(b[0], b[2], c[0], c[2]), C(a[0], a[2], c[0], c[2]), -C(a[0], a[2], b[0], b[2])],
    [C(b[0], b[1], c[0], c[1]), -C(a[0], a[1], c[0], c[1]), C(a[0], a[1], b[0], b[1])],
  ].map((r) => r.map((v) => v / det));
}

/** Morph-Ziele mit spürbarem Gewicht */
function active(m: SkinnedMesh): number[] {
  const inf = m.morphTargetInfluences, mp = m.geometry.morphAttributes.position, out: number[] = [];
  if (inf && mp) for (let k = 0; k < Math.min(inf.length, mp.length); k++) if (Math.abs(inf[k]) > 0.01) out.push(k);
  return out;
}
function point(m: SkinnedMesh, act: readonly number[], i: number, o: Vector3): Vector3 {
  const g = m.geometry, p = g.attributes.position as Attr;
  o.fromBufferAttribute(p, i);
  for (const k of act) { const a = g.morphAttributes.position![k] as Attr, w = m.morphTargetInfluences![k], R = g.morphTargetsRelative; o.x += w * (a.getX(i) - (R ? 0 : p.getX(i))); o.y += w * (a.getY(i) - (R ? 0 : p.getY(i))); o.z += w * (a.getZ(i) - (R ? 0 : p.getZ(i))); }
  return o;
}
