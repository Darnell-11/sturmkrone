/**
 * 6.0: Auflage langer Waffen auf dem Rücken. Statt starr parallel zum Brustkorb liegt die Waffe je Bild auf zwei Punkten auf (Schulterblatt und
 * Hüfte bzw. Rückenteil) und folgt so der Neigung des Oberkörpers. Beim Wegstecken werden die Flächen von Kleidung, Haut, Haar und Rückenteil im
 * Umriss der Waffe abgetastet (Ruhelage) und je Feld (Abschnitt × Spur × führender Knochen) der äußerste Punkt behalten; je Bild wandern diese
 * Punkte mit ihren Knochen mit, darüber liegt die kleinste Gerade, die alle frei lässt. Keine Speicheranforderung je Bild.
 */
import { Matrix4, Quaternion, Vector3, type BufferAttribute, type InterleavedBufferAttribute, type Mesh, type Object3D, type SkinnedMesh } from 'three';

export const BACK_LAY = {
  /** Raster des Umrisses (m), Länge der Abschnitte (m), Rand neben und unter der Waffe, aus dem Rockschöße und Unterschenkel unter sie schwingen (m) */
  bin: 0.0125, seg: 0.06, side: 0.22, end: 0.35,
  /** so weit vor dem Socket zählt eine Fläche noch als Rücken (m; schlanke Figuren haben den Rücken bis 10 cm davor) */
  front: 0.2,
  /** Luft zwischen Waffe und Auflage (m); Haar gibt nach */
  gap: 0.003, hairSink: 0.02,
  /** Höhe zwischen den beiden Auflagepunkten im Raum des Sockets (m): Schulterblatt darüber, Hüfte darunter */
  midY: -0.13,
  /** Grenzen der Neigung (Tangens); Nachführung (1/s) beim Ausweichen und beim Zurücksinken */
  leanMin: -0.25, leanMax: 0.4, rise: 90, fall: 22,
} as const;

/** Auflage (rein): Gerade z = a + b·s über n Punkten, bei `mid` so tief wie möglich. `i`/`j` = die beiden Auflagepunkte. */
export interface Rest { a: number; b: number; i: number; j: number }
export function supportLine(s: ArrayLike<number>, h: ArrayLike<number>, n: number, mid: number, out: Rest, min = -Infinity, max = Infinity): Rest {
  let best = -Infinity;
  out.a = 0; out.b = 0; out.i = out.j = -1;
  for (let i = 0; i < n; i++) {
    if (!(s[i] <= mid) || h[i] === -Infinity) continue;
    for (let j = 0; j < n; j++) {
      if (!(s[j] > mid) || h[j] === -Infinity) continue;
      const b = (h[j] - h[i]) / (s[j] - s[i]), v = h[i] + b * (mid - s[i]);
      if (v > best) { best = v; out.a = v - b * mid; out.b = b; out.i = i; out.j = j; }
    }
  }
  if (out.i >= 0 && out.b >= min && out.b <= max) return out;
  // nur auf einer Seite Punkte oder zu steil: mit der Grenz-Neigung auf den höchsten Punkt legen
  out.b = out.i < 0 ? Math.max(0, min) : Math.min(max, Math.max(min, out.b));
  let a = -Infinity;
  for (let i = 0; i < n; i++) if (h[i] - out.b * s[i] > a) { a = h[i] - out.b * s[i]; out.i = out.j = i; }
  out.a = a === -Infinity ? 0 : a;
  return out;
}

const B = BACK_LAY.bin, NS = 168, NL = 33, L0 = (NL - 1) / 2, NB = NS >> 1, LANES = 9, DL = 5;
/** Spur quer über die Waffe (−1 … 1 = ihre halbe Breite) */
const laneOf = (l: number, half: number) => { const k = Math.floor((l / half + 1) * 0.5 * DL); return k < 0 ? 0 : k >= DL ? DL - 1 : k; };
/** Unterarm und Hand schieben die Waffe nicht vom Rücken */
const SKIP_BONE = /LowerArm|Hand|Thumb|Index|Middle|Ring|Little/;
const _m = new Matrix4(), _r = new Matrix4(), _a = new Matrix4(), _inv = new Matrix4(), _v = new Vector3(), _p = new Vector3(), _axis = new Vector3(), _q = new Quaternion();
/** Umriss der Waffe: Dicke zum Körper hin je Feld (−1 = keine Waffe) */
const thick = new Float32Array(NS * NL);
type Attr = BufferAttribute | InterleavedBufferAttribute;
/** Punkte eines Dreiecks im Raster der Waffe (Abstand höchstens `step`), `f(u, v)` = baryzentrische Lage */
function fillTri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, step: number, f: (u: number, v: number) => void) {
  const n = Math.min(96, Math.max(1, Math.ceil(Math.max(Math.hypot(bx - ax, by - ay), Math.hypot(cx - ax, cy - ay), Math.hypot(cx - bx, cy - by)) / step)));
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) f(i / n, j / n);
}
function tris(g: Mesh['geometry'], f: (a: number, b: number, c: number) => void) {
  const I = g.index, n = I ? I.count : g.attributes.position.count;
  for (let i = 0; i + 2 < n; i += 3) if (I) f(I.getX(i), I.getX(i + 1), I.getX(i + 2)); else f(i, i + 1, i + 2);
}
/** Rückseite eines Netzes als grobe Punktwolke (je Feld 2 cm der hinterste Eckpunkt) */
export interface BackHull { p: Float32Array; si: Uint16Array; sw: Float32Array }
/**
 * Frisuren geben ihre Eckpunkte nach dem Hochladen frei (heroKit `freeAfterUpload`): ihre Rückseite bleibt als Punktwolke an der Geometrie
 * (`userData.back`, wenige KB), damit lange Waffen auch später auf dem Haar statt darin liegen. `bind` = Bind-Lage des Netzes (+Z vorn).
 */
export function keepBackHull(geo: Mesh['geometry'], bind: Matrix4) {
  const p = geo.attributes.position as Attr, si = geo.attributes.skinIndex as Attr, sw = geo.attributes.skinWeight as Attr, C = 0.02;
  if (!p || !si || !sw || geo.userData.back) return;
  const cell = new Map<number, number>(), depth = new Map<number, number>();
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i).applyMatrix4(bind);
    const k = Math.round(_v.y / C) * 1024 + Math.round(_v.x / C) + 512, d = depth.get(k);
    if (d === undefined || _v.z < d) { depth.set(k, _v.z); cell.set(k, i); }
  }
  const list = [...cell.values()], h: BackHull = { p: new Float32Array(list.length * 3), si: new Uint16Array(list.length * 4), sw: new Float32Array(list.length * 4) };
  list.forEach((i, j) => { _v.fromBufferAttribute(p, i).toArray(h.p, j * 3); for (let q = 0; q < 4; q++) { h.si[j * 4 + q] = si.getComponent(i, q); h.sw[j * 4 + q] = sw.getComponent(i, q); } });
  geo.userData.back = h;
}
/** Punkte eines Netzes: Lage entlang (s) und quer (l) zur Waffe, dazu die Höhe z im Socket-Raum */
let buf = new Float32Array(0);
/** Gewinner eines Feldes beim Vermessen: Netz (−1 = Rückenteil), Dreieck, Lage darin */
interface Hit { v: number; mesh: number; a: number; b: number; c: number; u: number; w: number; x: number; y: number; z: number }

/** Kennung einer Vermessung: gleiche Waffe, Kleidung, Statur und Lage = kein neues Vermessen */
export function layKey(obj: Object3D, meshes: readonly SkinnedMesh[], pieces: readonly Mesh[]): string {
  let k = `${obj.id}`;
  obj.traverseVisible((o) => { if ((o as Mesh).isMesh) k += `,${(o as Mesh).geometry.id}`; });
  for (const p of pieces) k += `;${p.id}:${p.geometry.id}`;
  let sum = 0;
  for (const m of meshes) { k += m.visible ? `|${m.id}` : '|-'; const f = m.morphTargetInfluences; if (f) for (let i = 0; i < f.length; i++) sum += f[i] * (i + 1); }
  const p = obj.position, q = obj.quaternion;
  for (const n of [sum, p.x, p.y, p.z, q.x, q.y, q.z, q.w, obj.scale.x]) k += `/${n.toFixed(3)}`;
  return k;
}

export class BackLay {
  /** höchster Stützpunkt je Abschnitt (2,5 cm): Lage entlang der Waffe und Höhe über dem Rücken samt Dicke der Waffe */
  readonly s = new Float32Array(NB);
  readonly h = new Float32Array(NB);
  readonly rest: Rest = { a: 0, b: 0, i: -1, j: -1 };
  /** woher der Stützpunkt kommt (Prüfungen): Platz der Kleidung bzw. „teil“ */
  readonly from: string[] = new Array<string>(NB).fill('');
  /** halbe Breite der Waffe je Abschnitt, Dicke je Abschnitt und Spur */
  private readonly half = new Float32Array(NB).fill(-1);
  private readonly deep = new Float32Array(NB * DL);
  private s0 = 0; private s1 = 0;
  private count = 0;
  private slot: string[] = [];
  private sink = new Float32Array(0);
  /** je Punkt vier Knochen (Nummer in `bones`), Gewichte und Lagen im Knochenraum */
  private bi = new Int16Array(0);
  private w = new Float32Array(0);
  private q = new Float32Array(0);
  private readonly bones: Object3D[] = [];
  private readonly mats: Matrix4[] = [];
  /** Knochen der Stützpunkte samt Eltern bis zur Hüfte, Eltern zuerst (die Welt-Lagen sind sonst vom vorigen Bild) */
  private readonly chain: Object3D[] = [];
  /** Lage des Sockets am Brustkorb */
  private readonly rel = new Matrix4();
  private readonly flatP: Vector3;
  private readonly flatQ: Quaternion;
  private readonly dx: number; private readonly dy: number; private readonly mid: number;
  /** Höhe der Waffe an ihren beiden Enden (geglättet) und Neigung daraus */
  private z0 = 0; private z1 = 0; private b = 0; private fresh = true;
  /** Netze der Figur beim Vermessen (neu angezogen = neu vermessen) */
  readonly worn: readonly SkinnedMesh[];

  /** `down` = Richtung der Waffe (±Y im eigenen Raum), die auf dem Rücken nach unten zeigt */
  constructor(private readonly obj: Object3D, private readonly sock: Object3D, private readonly chest: Object3D, meshes: readonly SkinnedMesh[], pieces: readonly Mesh[], down: 1 | -1, readonly key = '') {
    this.worn = meshes;
    this.flatP = obj.position.clone();
    this.flatQ = obj.quaternion.clone();
    _v.set(0, down, 0).applyQuaternion(this.flatQ);
    const l = Math.hypot(_v.x, _v.y) || 1;
    this.dx = _v.x / l; this.dy = _v.y / l;
    this.mid = (BACK_LAY.midY - this.flatP.y) / (Math.abs(this.dy) < 0.2 ? -0.2 : this.dy);
    this.measure(pieces);
    const seen = new Set<Object3D>(), add = (b: Object3D) => { if (seen.has(b)) return; seen.add(b); const p = b.parent; if (p && (p as { isBone?: boolean }).isBone) add(p); this.chain.push(b); };
    add(chest);
    for (const b of this.bones) add(b);
  }

  /** dieselbe Vermessung wieder verwenden: die Waffe legt sich im nächsten Bild ohne Nachziehen auf */
  again() { this.fresh = true; return this; }

  /** Netz-Punkte in den Socket-Raum rechnen (`buf`) */
  private load(p: Attr, m: Matrix4) {
    if (buf.length < p.count * 3) buf = new Float32Array(p.count * 3);
    const e = m.elements, { dx, dy } = this, P = this.flatP;
    const raw = (p as BufferAttribute).isBufferAttribute && !p.normalized && p.itemSize === 3 ? (p as BufferAttribute).array : null;
    for (let i = 0, o = 0, n = p.count; i < n; i++, o += 3) {
      const x = raw ? raw[o] : p.getX(i), y = raw ? raw[o + 1] : p.getY(i), z = raw ? raw[o + 2] : p.getZ(i);
      const X = e[0] * x + e[4] * y + e[8] * z + e[12] - P.x, Y = e[1] * x + e[5] * y + e[9] * z + e[13] - P.y;
      buf[o] = X * dx + Y * dy; buf[o + 1] = X * dy - Y * dx; buf[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }

  private measure(pieces: readonly Mesh[]) {
    const { obj, sock, chest, half, deep, dx, dy } = this, P = this.flatP;
    sock.updateWorldMatrix(true, false);
    obj.updateMatrixWorld(true);
    _inv.copy(sock.matrixWorld).invert();
    this.rel.copy(chest.matrixWorld).invert().multiply(sock.matrixWorld);
    // 1 Umriss und Dicke der Waffe
    let s0 = Infinity, s1 = -Infinity;
    const parts: Mesh[] = [];
    obj.traverseVisible((o) => { const m = o as Mesh; if (m.isMesh && m.geometry?.attributes.position && !(m as Partial<SkinnedMesh>).isSkinnedMesh) parts.push(m); });
    for (const m of parts) { const p = m.geometry.attributes.position as Attr; this.load(p, _m.multiplyMatrices(_inv, m.matrixWorld)); for (let i = 0; i < p.count; i++) { const s = buf[i * 3]; if (s < s0) s0 = s; if (s > s1) s1 = s; } }
    if (!(s1 > s0)) return;
    this.s0 = s0; this.s1 = s1;
    thick.fill(-1);
    for (const m of parts) {
      this.load(m.geometry.attributes.position as Attr, _m.multiplyMatrices(_inv, m.matrixWorld));
      tris(m.geometry, (a, b, c) => {
        a *= 3; b *= 3; c *= 3;
        fillTri(buf[a], buf[a + 1], buf[b], buf[b + 1], buf[c], buf[c + 1], B * 0.8, (u, v) => {
          const k = 1 - u - v, si = Math.floor((buf[a] * k + buf[b] * u + buf[c] * v - s0) / B), li = Math.round((buf[a + 1] * k + buf[b + 1] * u + buf[c + 1] * v) / B) + L0;
          if (si < 0 || si >= NS || li < 0 || li >= NL) return;
          const z = buf[a + 2] * k + buf[b + 2] * u + buf[c + 2] * v - P.z, o = si * NL + li;
          if (z > thick[o]) thick[o] = Math.max(0, z);
        });
      });
    }
    // Nachbar-Abschnitte mitnehmen: der Stoff liegt nie genau unter seinem Feld
    const near = (f: (k: number, l: number, t: number) => void) => { for (let i = 0; i < NS; i++) for (let l = 0; l < NL; l++) { const t = thick[i * NL + l]; if (t >= 0) for (let k = Math.max(0, (i - 1) >> 1); k <= Math.min(NB - 1, (i + 1) >> 1); k++) f(k, (l - L0) * B, t); } };
    near((k, l) => { half[k] = Math.max(half[k], Math.abs(l) + B / 2); });
    near((k, l, t) => { const o = k * DL + laneOf(l, half[k]); deep[o] = Math.max(deep[o], t); });
    let wide = 0;
    for (let k = 0; k < NB; k++) wide = Math.max(wide, half[k]);
    wide += BACK_LAY.side;
    // 2 äußerster Punkt je Feld (Abschnitt × Spur × führender Knochen)
    const hits = new Map<number, Hit>(), len = s1 - s0, segs = Math.max(4, Math.ceil(len / BACK_LAY.seg)), kMax = Math.min(NB - 1, Math.floor(len / (2 * B)));
    const test = (s: number, l: number, z: number, sink: number, bone: number, mesh: number, a: number, b: number, c: number, u: number, v: number) => {
      if (s < s0 || s > s1 + BACK_LAY.end) return;
      const k = Math.min(kMax, Math.max(0, Math.floor((s - s0) / (2 * B))));
      if (half[k] < 0) return;
      const over = Math.abs(l) - half[k];
      if (over > BACK_LAY.side) return;
      const lane = Math.min(LANES - 1, Math.max(0, Math.floor(((l + half[k] + BACK_LAY.side) / (2 * (half[k] + BACK_LAY.side))) * LANES)));
      const id = (Math.floor(((s - s0) / len) * segs + 32) * LANES + lane) * 512 + bone, t = deep[k * DL + laneOf(l, half[k])] - z - sink, h = hits.get(id);
      if (h && t <= h.v) return;
      const o = h ?? { v: 0, mesh, a, b, c, u, w: v, x: 0, y: 0, z: 0 };
      o.v = t; o.mesh = mesh; o.a = a; o.b = b; o.c = c; o.u = u; o.w = v;
      o.x = P.x + s * dx + l * dy; o.y = P.y + s * dy - l * dx; o.z = z;
      if (!h) hits.set(id, o);
    };
    const far = (a: number, b: number, c: number, m: number) => Math.min(buf[a], buf[b], buf[c]) > s1 + BACK_LAY.end + m || Math.max(buf[a], buf[b], buf[c]) < s0 - m || Math.min(buf[a + 1], buf[b + 1], buf[c + 1]) > wide + m || Math.max(buf[a + 1], buf[b + 1], buf[c + 1]) < -wide - m || Math.min(buf[a + 2], buf[b + 2], buf[c + 2]) > BACK_LAY.front + m;
    // Rückenteile (starr am Brustkorb)
    for (const m of pieces) {
      m.updateWorldMatrix(true, false);
      this.load(m.geometry.attributes.position as Attr, _m.multiplyMatrices(_inv, m.matrixWorld));
      tris(m.geometry, (a, b, c) => {
        a *= 3; b *= 3; c *= 3;
        if (far(a, b, c, 0)) return;
        fillTri(buf[a], buf[a + 1], buf[b], buf[b + 1], buf[c], buf[c + 1], B, (u, v) => { const k = 1 - u - v; test(buf[a] * k + buf[b] * u + buf[c] * v, buf[a + 1] * k + buf[b + 1] * u + buf[c + 1] * v, buf[a + 2] * k + buf[b + 2] * u + buf[c + 2] * v, 0, 511, -1, 0, 0, 0, 0, 0); });
      });
    }
    // Kleidung, Haut und Haar in der Ruhelage der Knochen; Netze ohne den Brustkorb in ihrer Knochenliste (Hosen, Rockteile) hängen über einen
    // gemeinsamen Knochen an einem Netz, das ihn hat
    const relInv = new Matrix4().copy(this.rel).invert(), P3 = [new Vector3(), new Vector3(), new Vector3()], S3 = [new Vector3(), new Vector3(), new Vector3()];
    const refs = this.worn.filter((m) => m.skeleton.bones.indexOf(chest as never) >= 0);
    const shared = new Map<Object3D, number>(), acts: number[][] = [];
    const point = (m: SkinnedMesh, act: number[], i: number, o: Vector3) => {
      const g = m.geometry, p = g.attributes.position as Attr, mp = g.morphAttributes.position, inf = m.morphTargetInfluences;
      o.fromBufferAttribute(p, i);
      for (const k of act) { _v.fromBufferAttribute(mp![k] as Attr, i); if (!g.morphTargetsRelative) { _v.x -= p.getX(i); _v.y -= p.getY(i); _v.z -= p.getZ(i); } o.addScaledVector(_v, inf![k]); }
      return o;
    };
    this.worn.forEach((m, mi) => {
      const g = m.geometry, p = g.attributes.position as Attr, si = g.attributes.skinIndex as Attr, sw = g.attributes.skinWeight as Attr, act: number[] = acts[mi] = [];
      if (!m.visible || !p || !si || !sw) return;
      const sk = m.skeleton, ci = sk.bones.indexOf(chest as never);
      if (ci >= 0) _r.copy(sk.boneInverses[ci]);
      else {
        let done = false;
        for (const o of refs) {
          const k = sk.bones.findIndex((b) => o.skeleton.bones.includes(b));
          if (k < 0) continue;
          const j = o.skeleton.bones.indexOf(sk.bones[k]);
          _r.copy(o.skeleton.boneInverses[o.skeleton.bones.indexOf(chest as never)]).multiply(_a.copy(o.skeleton.boneInverses[j]).invert()).multiply(sk.boneInverses[k]);
          done = true;
          break;
        }
        if (!done) return;
      }
      _r.premultiply(relInv).multiply(m.bindMatrix);
      if (!g.userData.back) this.load(p, _r);
      const inf = m.morphTargetInfluences, mp = g.morphAttributes.position;
      if (inf && mp) for (let k = 0; k < Math.min(inf.length, mp.length); k++) if (Math.abs(inf[k]) > 0.01) act.push(k);
      const sink = m.userData.heroSlot === 'hair' ? BACK_LAY.hairSink : 0, margin = act.length ? 0.05 : 0;
      // führender Knochen je Netz-Nummer (gemeinsam über alle Netze gezählt), −1 = zählt nicht
      const hull = g.userData.back as BackHull | undefined;
      const lead = sk.bones.map((b) => { if (!b || SKIP_BONE.test(b.name)) return -1; let n = shared.get(b); if (n === undefined) { n = shared.size; shared.set(b, n); } return Math.min(510, n); });
      if (hull) {
        for (let i = 0; i < hull.p.length / 3; i++) {
          let best = 0, bone = -1;
          for (let q = 0; q < 4; q++) if (hull.sw[i * 4 + q] > best) { best = hull.sw[i * 4 + q]; bone = lead[hull.si[i * 4 + q]] ?? -1; }
          _p.fromArray(hull.p, i * 3).applyMatrix4(_r);
          if (bone >= 0 && _p.z <= BACK_LAY.front) test((_p.x - P.x) * dx + (_p.y - P.y) * dy, (_p.x - P.x) * dy - (_p.y - P.y) * dx, _p.z, sink, bone, mi, i, -1, -1, 0, 0);
        }
        return;
      }
      tris(g, (a, b, c) => {
        if (far(a * 3, b * 3, c * 3, margin)) return;
        let best = 0, bone = -1;
        for (let q = 0; q < 4; q++) { const w = sw.getComponent(a, q); if (w > best) { best = w; bone = lead[si.getComponent(a, q)] ?? -1; } }
        if (bone < 0) return;
        const id0 = a, id1 = b, id2 = c;
        if (act.length) for (let n = 0; n < 3; n++) {
          point(m, act, n === 0 ? id0 : n === 1 ? id1 : id2, _p).applyMatrix4(_r);
          S3[n].set((_p.x - P.x) * dx + (_p.y - P.y) * dy, (_p.x - P.x) * dy - (_p.y - P.y) * dx, _p.z);
        } else for (let n = 0; n < 3; n++) S3[n].fromArray(buf, (n === 0 ? id0 : n === 1 ? id1 : id2) * 3);
        const [A, C, D] = S3;
        fillTri(A.x, A.y, C.x, C.y, D.x, D.y, B, (u, v) => { const k = 1 - u - v; test(A.x * k + C.x * u + D.x * v, A.y * k + C.y * u + D.y * v, A.z * k + C.z * u + D.z * v, sink, bone, mi, id0, id1, id2, u, v); });
      });
    });
    // 3 Gewinner an ihre Knochen hängen
    const n = this.count = hits.size, bw = new Map<number, number>(), num = new Map<Object3D, number>();
    this.slot = new Array<string>(n).fill('teil');
    this.sink = new Float32Array(n);
    this.bi = new Int16Array(n * 4).fill(-1);
    this.w = new Float32Array(n * 4);
    this.q = new Float32Array(n * 12);
    const boneNo = (b: Object3D) => { let k = num.get(b); if (k === undefined) { k = this.bones.length; num.set(b, k); this.bones.push(b); this.mats.push(new Matrix4()); } return k; };
    let j = 0;
    for (const h of hits.values()) {
      if (h.mesh < 0) {
        _p.set(h.x, h.y, h.z).applyMatrix4(this.rel);
        this.bi[j * 4] = boneNo(chest); this.w[j * 4] = 1; _p.toArray(this.q, j * 12);
        j++;
        continue;
      }
      const m = this.worn[h.mesh], hull = h.b < 0 ? m.geometry.userData.back as BackHull : null, id = [h.a, h.b, h.c], f = [1 - h.u - h.w, h.u, h.w];
      this.slot[j] = String(m.userData.heroSlot ?? 'haut');
      this.sink[j] = this.slot[j] === 'hair' ? BACK_LAY.hairSink : 0;
      bw.clear();
      if (hull) {
        for (let q = 0; q < 4; q++) { const w = hull.sw[h.a * 4 + q], x = hull.si[h.a * 4 + q]; if (w > 0) bw.set(x, (bw.get(x) ?? 0) + w); }
        _p.fromArray(hull.p, h.a * 3).applyMatrix4(m.bindMatrix);
      } else {
        const si = m.geometry.attributes.skinIndex as Attr, sw = m.geometry.attributes.skinWeight as Attr;
        for (let k = 0; k < 3; k++) if (f[k] > 0) for (let q = 0; q < 4; q++) { const w = sw.getComponent(id[k], q) * f[k]; if (w > 0) { const x = si.getComponent(id[k], q); bw.set(x, (bw.get(x) ?? 0) + w); } }
        for (let k = 0; k < 3; k++) point(m, acts[h.mesh], id[k], P3[k]);
        _p.set(0, 0, 0).addScaledVector(P3[0], f[0]).addScaledVector(P3[1], f[1]).addScaledVector(P3[2], f[2]).applyMatrix4(m.bindMatrix);
      }
      const top = [...bw].sort((x, y) => y[1] - x[1]);
      let sum = 0;
      for (let q = 0; q < Math.min(4, top.length); q++) if (m.skeleton.bones[top[q][0]]) sum += top[q][1];
      for (let q = 0; q < Math.min(4, top.length); q++) {
        const b = m.skeleton.bones[top[q][0]];
        if (!b) continue;
        this.bi[j * 4 + q] = boneNo(b); this.w[j * 4 + q] = top[q][1] / sum;
        _v.copy(_p).applyMatrix4(m.skeleton.boneInverses[top[q][0]]).toArray(this.q, j * 12 + q * 3);
      }
      j++;
    }
  }

  /** Waffe je Bild auflegen (nach dem Rig; frischt die Lage der beteiligten Knochen auf, der gemeinsame Ort der Figur kürzt sich heraus) */
  update(dt: number) {
    const { obj, dx, dy, s, h, s0, s1, half, bi, w, q, bones, mats } = this, P = this.flatP;
    for (const b of this.chain) { b.updateMatrix(); if (b.parent) b.matrixWorld.multiplyMatrices(b.parent.matrixWorld, b.matrix); }
    _inv.multiplyMatrices(this.chest.matrixWorld, this.rel).invert();
    for (let k = 0; k < bones.length; k++) mats[k].multiplyMatrices(_inv, bones[k].matrixWorld);
    h.fill(-Infinity);
    for (let j = 0; j < this.count; j++) {
      let x = 0, y = 0, z = 0;
      for (let k = j * 4; k < j * 4 + 4; k++) {
        const n = bi[k], g = w[k];
        if (n < 0) continue;
        const e = mats[n].elements, a = q[k * 3], b = q[k * 3 + 1], c = q[k * 3 + 2];
        x += g * (e[0] * a + e[4] * b + e[8] * c + e[12]); y += g * (e[1] * a + e[5] * b + e[9] * c + e[13]); z += g * (e[2] * a + e[6] * b + e[10] * c + e[14]);
      }
      x -= P.x; y -= P.y;
      const t = x * dx + y * dy, k = Math.floor((t - s0) / (2 * B));
      if (k < 0 || k >= NB || half[k] < 0) continue;
      // Stoff neben der Waffe zählt erst, wenn er unter sie schwingt (sanft: je cm daneben 1 cm tiefer)
      const l = x * dy - y * dx, over = Math.abs(l) - half[k], v = this.deep[k * DL + laneOf(l, half[k])] - z - this.sink[j] - (over > 0 ? over : 0);
      if (v > h[k]) { h[k] = v; s[k] = t; this.from[k] = this.slot[j]; }
    }
    const r = supportLine(s, h, NB, this.mid, this.rest, BACK_LAY.leanMin, BACK_LAY.leanMax);
    if (r.i < 0) return;
    // beide Enden für sich nachführen: beim Ausweichen fast sofort, beim Zurücksinken etwas träger
    const t0 = r.a + r.b * s0, t1 = r.a + r.b * s1;
    if (this.fresh) { this.z0 = t0; this.z1 = t1; this.fresh = false; } else {
      this.z0 += (t0 - this.z0) * (1 - Math.exp(-(t0 > this.z0 ? BACK_LAY.rise : BACK_LAY.fall) * dt));
      this.z1 += (t1 - this.z1) * (1 - Math.exp(-(t1 > this.z1 ? BACK_LAY.rise : BACK_LAY.fall) * dt));
    }
    this.b = (this.z1 - this.z0) / (s1 - s0);
    obj.position.set(P.x, P.y, -(this.z0 - this.b * s0 + BACK_LAY.gap));
    // Drehung um die Querachse der Waffe: die Spitze kippt vom Körper weg (−Z)
    obj.quaternion.copy(this.flatQ).premultiply(_q.setFromAxisAngle(_axis.set(-dy, dx, 0), Math.atan(this.b)));
  }
}
