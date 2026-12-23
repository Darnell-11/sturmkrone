// Inseln 6.0 – EIN Instanz-Feld für die Requisiten aller Inseln: Klippen, Bäume, Häuser, Mauern, Fässer. Je Baustein und Detailstufe ein Instanz-Netz
// (je Material ein Teil), das sich alle Inseln teilen. Die Inseln melden nur Daten an (Lage, Drehung, Maßstab); alle paar Bilder wählt das Feld für jede
// Instanz die Detailstufe nach Abstand und lässt weg, was außer Sicht liegt. Sobald das Insel-Kit geladen ist, erscheinen auch früher angemeldete Teile.
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3, Euler, type Camera, type PerspectiveCamera, type Vector3 as V3 } from 'three';
import { NO_MIRROR_LAYER } from '../../render/planarReflection';
import { markShared } from '../../render/dispose';
import { LAMP_STAGE, lampStage } from '../../render/lampPhase';
import { boundsOf, type KindParts, type Kit600, type PropKind } from './kit600';

/** Eine Requisite in Inselkoordinaten */
export interface Prop600 {
  k: PropKind;
  x: number; y: number; z: number;
  yaw: number; pitch?: number; roll?: number;
  s: number; sx?: number; sy?: number; sz?: number;
  /** Farbton (nur Bauteile des Insel-Kits) */
  tint?: [number, number, number];
  /** Farbton der Dachdeckung (ohne Angabe wie `tint`) */
  roof?: [number, number, number];
  /** dreht sich um die eigene z-Achse (Windmühlen-Flügel): Drehzahl bei frischem Wind (rad/s) */
  spin?: number;
}

/** Sichtweite, Schatten und Detailabstände je Baustein */
interface Look { range: number; cast: 0 | 1 | 2 | 3; d0: number; d1: number; mirror: boolean }
const FLORA_RANGE: Record<string, number> = { 'h:farn': 105, 'h:frangipani': 260, 'k:busch_a': 230, 'k:busch_b': 190, 'k:grasbueschel': 95 };
const lookCache = new Map<PropKind, Look>();
export function lookOf(k: PropKind): Look {
  let l = lookCache.get(k);
  if (l) return l;
  const b = boundsOf(k), r = b.r;
  // Sichtweite nach Größe: Kleinteile bis 130 m, Häuser und Bäume bis über 1 km, Klippen immer
  const range = FLORA_RANGE[k] ?? (r < 0.75 ? 120 : r < 1.6 ? 190 : r < 3 ? 340 : r < 5 ? 620 : 2600);
  l = { range, cast: r < 1.2 ? 1 : r < 4 ? 2 : 3, d0: 5 + r * 3.6, d1: 16 + r * 10.5, mirror: r > 3.2 };
  if (k === 'h:kokospalme' || k === 'h:dschungelbaum') { l.range = 1250; l.d0 = 22; l.d1 = 72; l.cast = 2; }
  if (k === 'h:farn') { l.d0 = 9; l.d1 = 30; l.cast = 1; }
  lookCache.set(k, l);
  return l;
}

interface Block { kind: number; n: number; mat: Float32Array; tint: Float32Array | null; roof: Float32Array | null; /** Mitte x, y, z, Radius, Streuung */ c: Float32Array; lod: Uint8Array; spin: Float32Array | null }
interface Owner { ox: number; oz: number; r: number; blocks: Block[] }
interface LodMesh { meshes: InstancedMesh[]; mat: InstancedBufferAttribute; col: InstancedBufferAttribute | null; /** Dachton (nur Bausteine mit Dachdeckung) */ rcol: InstancedBufferAttribute | null; /** 6.0: Helligkeit der Fenster je Haus */ lcol: InstancedBufferAttribute | null; cap: number; n: number; cast: boolean; near: number; min: Vector3; max: Vector3; rad: number }
interface KindRt { k: PropKind; look: Look; r: number; cy: number; lods: (LodMesh | null)[]; total: number }

/** Helligkeit der Fenster eines Hauses an seinem Ort */
export function windowGlow(night: number, x: number, z: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return lampStage(night, h - Math.floor(h));
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3(), _d = new Vector3(), _sp = new Sphere(), _spin = new Matrix4(), _w = new Matrix4();

export function propMatrix(p: Prop600, out: Matrix4): Matrix4 {
  return out.compose(_p.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(p.pitch ?? 0, p.yaw, p.roll ?? 0, 'YXZ')), _s.set(p.sx ?? p.s, p.sy ?? p.s, p.sz ?? p.s));
}

export class PropField {
  readonly group = new Group();
  private kinds: KindRt[] = [];
  private kindOf = new Map<PropKind, number>();
  private owners = new Map<object, Owner>();
  private kit: Kit600 | null = null;
  private lastPos = new Vector3(1e9, 0, 0);
  private lastDir = new Vector3();
  private dirty = true;
  private frame = 0;
  /** Bild-Faktor der Grafikstufe: Detailabstände und Sichtweite der Kleinteile */
  detail = 1;
  /** Schattenlicht der Laternen (für die sechs Würfelseiten zählen nur nahe Instanzen) */
  private lampCam: Camera | null = null;
  private lampFrustum: unknown = null;
  private lamp = { x: 1e9, y: 0, z: 0, far: 0 };
  /** Drehwinkel der Windmühlen (rad, gemeinsam) */
  private turn = 0;
  readonly stats = { owners: 0, instances: 0, drawn: 0, meshes: 0, tris: 0, ms: 0, passes: 0 };

  constructor() { this.group.name = 'inseln:requisiten'; this.group.matrixAutoUpdate = false; }

  get ready(): boolean { return !!this.kit; }
  setKit(kit: Kit600) { this.kit = kit; this.dirty = true; }
  invalidate() { this.dirty = true; }
  /** Teile einer Art (bewegte Lasten der Kistenträger zeichnen sie in eigenen Instanz-Netzen); null = Bausatz fehlt noch */
  partsOf(k: string): KindParts | null { return this.kit?.parts.get(k) ?? null; }

  /** Requisiten einer Insel anmelden (Inselkoordinaten, Mitte der Insel bei ox/oz) */
  register(owner: object, list: readonly Prop600[], ox: number, oz: number, r: number) {
    this.unregister(owner);
    const by = new Map<PropKind, Prop600[]>();
    for (const p of list) (by.get(p.k) ?? by.set(p.k, []).get(p.k)!).push(p);
    const o: Owner = { ox, oz, r: r * 1.5 + 30, blocks: [] };
    for (const [k, ps] of by) {
      const kind = this.kindIndex(k), rt = this.kinds[kind], n = ps.length;
      const b: Block = { kind, n, mat: new Float32Array(n * 16), tint: null, roof: null, c: new Float32Array(n * 5), lod: new Uint8Array(n).fill(3), spin: null };
      ps.forEach((p, i) => {
        propMatrix(p, _m);
        _m.elements[12] += ox; _m.elements[14] += oz;
        _m.toArray(b.mat, i * 16);
        const s = Math.max(p.sx ?? p.s, p.sy ?? p.s, p.sz ?? p.s);
        _d.set(0, rt.cy, 0).applyMatrix4(_m);
        b.c[i * 5] = _d.x; b.c[i * 5 + 1] = _d.y; b.c[i * 5 + 2] = _d.z; b.c[i * 5 + 3] = rt.r * s;
        // Streuung der Sichtweite: Kleinteile verschwinden nicht als Ring auf einen Schlag
        const h = Math.sin(_d.x * 12.9898 + _d.z * 78.233) * 43758.5453; b.c[i * 5 + 4] = 0.78 + 0.3 * (h - Math.floor(h));
        if (p.tint) { b.tint ??= new Float32Array(n * 3).fill(1); b.tint.set(p.tint, i * 3); }
        const rf = p.roof ?? p.tint;
        if (rf) { b.roof ??= new Float32Array(n * 3).fill(1); b.roof.set(rf, i * 3); }
        if (p.spin) { b.spin ??= new Float32Array(n); b.spin[i] = p.spin; }
      });
      rt.total += n;
      o.blocks.push(b);
      this.stats.instances += n;
    }
    this.owners.set(owner, o);
    this.stats.owners = this.owners.size;
    this.dirty = true;
  }

  unregister(owner: object) {
    const o = this.owners.get(owner);
    if (!o) return;
    for (const b of o.blocks) { this.kinds[b.kind].total -= b.n; this.stats.instances -= b.n; }
    this.owners.delete(owner);
    this.stats.owners = this.owners.size;
    this.dirty = true;
  }

  private kindIndex(k: PropKind): number {
    let i = this.kindOf.get(k);
    if (i !== undefined) return i;
    const b = boundsOf(k);
    i = this.kinds.length;
    this.kinds.push({ k, look: lookOf(k), r: b.r, cy: b.cy, lods: [null, null, null], total: 0 });
    this.kindOf.set(k, i);
    return i;
  }

  /** Instanz-Netze einer Stufe (wachsen mit; das Material entscheidet, ob eine Instanzfarbe gebraucht wird: gleiches Programm wie Ankerglück) */
  private lodMesh(rt: KindRt, l: number, need: number): LodMesh | null {
    let L = rt.lods[l];
    if (L && L.cap >= need) return L;
    const kp = this.kit?.parts.get(rt.k);
    if (!kp) return null;
    const cap = Math.max(4, Math.ceil(need * 1.5 / 4) * 4);
    if (L) { for (const m of L.meshes) { this.group.remove(m); m.dispose(); } }
    const mat = new InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(DynamicDrawUsage);
    const col = kp.color ? new InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(DynamicDrawUsage) : null;
    const rcol = kp.color && kp.lods[l].some((q) => q.roof) ? new InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3).setUsage(DynamicDrawUsage) : null;
    const lcol = kp.lods[l].some((q) => q.lit) ? new InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(DynamicDrawUsage) : null;
    const cast = l < rt.look.cast;
    L = { meshes: [], mat, col, rcol, lcol, cap, n: 0, cast, near: 0, min: new Vector3(), max: new Vector3(), rad: 0 };
    const LL = L;
    for (const part of kp.lods[l]) {
      const im = new InstancedMesh(part.geo, part.mat, 0);
      im.instanceMatrix = mat;
      im.instanceColor = part.lit && lcol ? lcol : part.roof && rcol ? rcol : col;
      im.userData.lit = part.lit === true;
      im.boundingSphere = new Sphere();
      im.name = `insel:${rt.k}|${l}`;
      const light = (part.mat as { isMeshBasicMaterial?: boolean }).isMeshBasicMaterial === true;
      im.castShadow = cast && !light; im.receiveShadow = !light;
      im.matrixAutoUpdate = false;
      im.userData.noOutline = true; im.userData.instanced = true;
      if (!rt.look.mirror) im.layers.set(NO_MIRROR_LAYER);
      if (im.castShadow) this.lampHooks(im, LL);
      markShared(part.geo);
      L.meshes.push(im);
      this.group.add(im);
    }
    rt.lods[l] = L;
    return L;
  }

  /** Würfel-Schatten der Laterne: nur die Instanzen nahe der Lampe (sie stehen vorn im Puffer) */
  private lampHooks(im: InstancedMesh, L: LodMesh) {
    const self = this, proto = Object.getPrototypeOf(im) as InstancedMesh;
    im.onBeforeShadow = function (r, s, c, sc, g, d, gr) { proto.onBeforeShadow.call(this, r, s, c, sc, g, d, gr); if (sc === self.lampCam) im.count = L.near; };
    im.onAfterShadow = function (r, s, c, sc, g, d, gr) { if (sc === self.lampCam) im.count = L.n; proto.onAfterShadow.call(this, r, s, c, sc, g, d, gr); };
    im.intersectsFrustum = (f) => (f === self.lampFrustum && L.near === 0 ? false : f.intersectsObject(im));
  }

  /** 6.0: Nachtwert 0 … 1 – Haus für Haus gehen die Fenster an; neu gerechnet wird nur, wenn er sich merklich bewegt hat */
  setNight(night: number) {
    const lo = LAMP_STAGE.first, hi = lo + LAMP_STAGE.spread + LAMP_STAGE.glow, n = Math.min(hi, Math.max(lo, night));
    if (Math.abs(n - this.night) < 0.012 && !((n === lo || n === hi) && n !== this.night)) return;
    this.night = n; this.dirty = true;
  }
  private night: number = LAMP_STAGE.first;

  /** Schattenlicht der Laternen (je Bild, vor `update`) */
  setLamp(l: { position: V3; distance: number; castShadow: boolean; shadow: { camera: Camera; getFrustum(): unknown } } | null) {
    if (!l || !l.castShadow) { this.lampCam = null; return; }
    this.lampCam = l.shadow.camera; this.lampFrustum = l.shadow.getFrustum();
    const p = l.position;
    if (Math.abs(p.x - this.lamp.x) + Math.abs(p.z - this.lamp.z) > 1.5 || l.distance !== this.lamp.far) { this.lamp.x = p.x; this.lamp.y = p.y; this.lamp.z = p.z; this.lamp.far = l.distance; this.dirty = true; }
  }

  /** Je Bild: Auswahl nachführen, wenn sich die Kamera genug bewegt hat. `wind` 0 … 1 dreht die Mühlen */
  update(cam: PerspectiveCamera, dt: number, wind: number) {
    this.frame++;
    this.turn += dt * (0.12 + wind * 0.9);
    if (!this.kit || !this.group.visible) return;
    cam.getWorldDirection(_d);
    const p = cam.position, moved = (p.x - this.lastPos.x) ** 2 + (p.y - this.lastPos.y) ** 2 + (p.z - this.lastPos.z) ** 2;
    const spinning = this.spinning && (this.frame & 1) === 0;
    if (this.dirty || moved > 9 || _d.dot(this.lastDir) < 0.9962) this.select(cam, _d);
    else if (spinning) this.spinOnly();
  }
  private spinning = false;

  private select(cam: PerspectiveCamera, dir: Vector3) {
    const t0 = performance.now(), p = cam.position;
    this.lastPos.copy(p); this.lastDir.copy(dir); this.dirty = false; this.spinning = false;
    // Sichtkegel um das ganze Bild, dazu Spielraum für Drehung und Versatz bis zur nächsten Auswahl
    const tv = Math.tan((cam.fov * Math.PI) / 360), half = Math.min(1.5, Math.atan(Math.hypot(tv, tv * cam.aspect)) + 0.13), cH = Math.cos(half), sH = Math.sin(half);
    const K = this.detail, L = this.lamp, lampOn = !!this.lampCam;
    const need = this.need;
    need.length = this.kinds.length * 3; need.fill(0);
    for (const o of this.owners.values()) {
      const odx = o.ox - p.x, odz = o.oz - p.z, od = Math.hypot(odx, odz);
      const seen = od < o.r + 90 || odx * dir.x + odz * dir.z - p.y * dir.y > -o.r;
      for (const b of o.blocks) {
        const rt = this.kinds[b.kind], lk = rt.look, c = b.c, lod = b.lod, small = rt.r < 5 ? Math.min(1.15, 0.55 + 0.45 * K) : 1;
        for (let i = 0, q = 0; i < b.n; i++, q += 5) {
          const dx = c[q] - p.x, dy = c[q + 1] - p.y, dz = c[q + 2] - p.z, r = c[q + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz), e = d - r;
          let l = 3;
          if (seen && e < lk.range * c[q + 4] * small) {
            // im Bild (Abstand zum Kegelmantel) oder nah genug für den Schatten
            const a = dx * dir.x + dy * dir.y + dz * dir.z, side = Math.sqrt(Math.max(0, d * d - a * a));
            if (e < 26 || side * cH - a * sH < r + 4 || (e < 95 && r > 2)) {
              const s = r / rt.r, h = lod[i] < 3 ? 1.09 : 1, h0 = lod[i] <= 0 ? h : 1, h1 = lod[i] <= 1 ? h : 1;
              l = d < lk.d0 * s * K * h0 ? 0 : d < lk.d1 * s * K * h1 ? 1 : 2;
            }
          }
          lod[i] = l;
          if (l < 3) need[b.kind * 3 + l]++;
        }
      }
    }
    let drawn = 0, meshes = 0;
    for (let k = 0; k < this.kinds.length; k++) for (let l = 0; l < 3; l++) {
      const rt = this.kinds[k], n = need[k * 3 + l], M = n ? this.lodMesh(rt, l, n) : rt.lods[l];
      if (!M) continue;
      M.n = 0; M.near = 0; M.rad = 0; M.min.set(1e9, 1e9, 1e9); M.max.set(-1e9, -1e9, -1e9);
    }
    // zwei Durchgänge: zuerst, was die Laterne beschattet, damit es vorn im Puffer steht
    for (let pass = lampOn ? 0 : 1; pass < 2; pass++) for (const o of this.owners.values()) for (const b of o.blocks) {
      const rt = this.kinds[b.kind], c = b.c;
      for (let i = 0, q = 0; i < b.n; i++, q += 5) {
        const l = b.lod[i];
        if (l > 2) continue;
        const M = rt.lods[l];
        if (!M) continue;
        const near = lampOn && M.cast && (c[q] - L.x) ** 2 + (c[q + 1] - L.y) ** 2 + (c[q + 2] - L.z) ** 2 < (L.far + c[q + 3] + 1.5) ** 2;
        if (lampOn && near !== (pass === 0)) continue;
        const at = M.n++;
        if (near) M.near = M.n;
        const A = M.mat.array as Float32Array, so = i * 16, to = at * 16;
        for (let e = 0; e < 16; e++) A[to + e] = b.mat[so + e];
        if (b.spin && b.spin[i]) { this.spinning = true; this.spin(A, to, b.spin[i]); }
        if (M.col) { const C = M.col.array as Float32Array; if (b.tint) { C[at * 3] = b.tint[i * 3]; C[at * 3 + 1] = b.tint[i * 3 + 1]; C[at * 3 + 2] = b.tint[i * 3 + 2]; } else { C[at * 3] = C[at * 3 + 1] = C[at * 3 + 2] = 1; } }
        if (M.lcol) { const C = M.lcol.array as Float32Array, v = windowGlow(this.night, b.mat[so + 12], b.mat[so + 14]); C[at * 3] = 0.012 + 0.988 * v; C[at * 3 + 1] = 0.03 + 0.97 * v * (0.86 + 0.2 * c[q + 4]); C[at * 3 + 2] = 0.12 + 0.88 * v; }
        if (M.rcol) { const C = M.rcol.array as Float32Array, T = b.roof; for (let e = 0; e < 3; e++) C[at * 3 + e] = T ? T[i * 3 + e] : 1; }
        const x = c[q], y = c[q + 1], z = c[q + 2];
        if (x < M.min.x) M.min.x = x; if (y < M.min.y) M.min.y = y; if (z < M.min.z) M.min.z = z;
        if (x > M.max.x) M.max.x = x; if (y > M.max.y) M.max.y = y; if (z > M.max.z) M.max.z = z;
        if (c[q + 3] > M.rad) M.rad = c[q + 3];
      }
    }
    let tris = 0;
    for (const rt of this.kinds) for (const M of rt.lods) {
      if (!M) continue;
      const on = M.n > 0;
      if (on) {
        M.mat.clearUpdateRanges(); M.mat.addUpdateRange(0, M.n * 16); M.mat.needsUpdate = true;
        if (M.col) { M.col.clearUpdateRanges(); M.col.addUpdateRange(0, M.n * 3); M.col.needsUpdate = true; }
        if (M.lcol) { M.lcol.clearUpdateRanges(); M.lcol.addUpdateRange(0, M.n * 3); M.lcol.needsUpdate = true; }
        if (M.rcol) { M.rcol.clearUpdateRanges(); M.rcol.addUpdateRange(0, M.n * 3); M.rcol.needsUpdate = true; }
        _sp.center.addVectors(M.min, M.max).multiplyScalar(0.5); _sp.radius = M.min.distanceTo(M.max) * 0.5 + M.rad;
        drawn += M.n;
      }
      for (const im of M.meshes) { im.count = M.n; im.visible = on && (!im.userData.lit || this.night > LAMP_STAGE.first); if (im.visible) { im.boundingSphere!.copy(_sp); meshes++; tris += ((im.geometry.index?.count ?? im.geometry.attributes.position.count) / 3) * M.n; } }
    }
    const st = this.stats;
    st.drawn = drawn; st.meshes = meshes; st.tris = tris; st.ms = performance.now() - t0; st.passes++;
  }
  private need: number[] = [];

  private spin(A: Float32Array, at: number, speed: number) {
    _w.fromArray(A, at).multiply(_spin.makeRotationZ(this.turn * speed));
    _w.toArray(A, at);
  }
  /** nur die drehenden Teile nachführen (Mühlenflügel) */
  private spinOnly() {
    for (const o of this.owners.values()) for (const b of o.blocks) {
      if (!b.spin) continue;
      const rt = this.kinds[b.kind], cnt = [0, 0, 0];
      // Reihenfolge wie in `select`; Flügel stehen nie im Laternenlicht vorn (ihre Netze werfen dort keinen eigenen Durchgang um)
      for (let i = 0; i < b.n; i++) { const l = b.lod[i]; if (l < 3) cnt[l]++; }
      if (cnt[0] + cnt[1] + cnt[2] === 0) continue;
      this.spinKinds.add(rt);
    }
    for (const rt of this.spinKinds) this.respin(rt);
    this.spinKinds.clear();
  }
  private spinKinds = new Set<KindRt>();
  private respin(rt: KindRt) {
    const L = this.lamp, lampOn = !!this.lampCam;
    const at = [0, 0, 0];
    for (let pass = lampOn ? 0 : 1; pass < 2; pass++) for (const o of this.owners.values()) for (const b of o.blocks) {
      if (this.kinds[b.kind] !== rt) continue;
      for (let i = 0, q = 0; i < b.n; i++, q += 5) {
        const l = b.lod[i], M = l < 3 ? rt.lods[l] : null;
        if (!M) continue;
        const near = lampOn && M.cast && (b.c[q] - L.x) ** 2 + (b.c[q + 1] - L.y) ** 2 + (b.c[q + 2] - L.z) ** 2 < (L.far + b.c[q + 3] + 1.5) ** 2;
        if (lampOn && near !== (pass === 0)) continue;
        const to = at[l]++ * 16, A = M.mat.array as Float32Array;
        if (to >= M.n * 16) continue;
        for (let e = 0; e < 16; e++) A[to + e] = b.mat[i * 16 + e];
        if (b.spin?.[i]) this.spin(A, to, b.spin[i]);
        M.mat.needsUpdate = true;
      }
    }
  }

  dispose() { for (const rt of this.kinds) for (const L of rt.lods) if (L) for (const m of L.meshes) { this.group.remove(m); m.dispose(); } this.kinds.length = 0; this.kindOf.clear(); this.owners.clear(); }
}

/** gemeinsames Feld der Seewelt */
export const propField = new PropField();
