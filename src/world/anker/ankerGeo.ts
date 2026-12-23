// Ankerglück 4.9.6e: Bau-Hilfen der Großinsel.
//
// `Batch` sammelt Flächen je Material und Kachel (eine Kachel = ein Netz: die Sichtprüfung der Kamera wirft ganze Viertel weg), immer mit
// Flächen-Normalen und Eckpunktfarbe (Havanna-Palette je Haus über EIN Putz-Material). Die Koordinaten sind Inselkoordinaten: die echten
// Oberflächen (`skRealTex`) projizieren im Objektraum der Stadtgruppe und laufen so nahtlos von Haus zu Haus.
// `Modules` sammelt die Lagen der instanzierten Fassaden-Module (Fenster, Balkon, Arkade, Portal, Schornstein) je Kachel.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Group, type Material } from 'three';
import { lampShadowCull } from '../../render/lampShadowCull';

export type V3 = readonly [number, number, number];
export type RGB = readonly [number, number, number];

interface Buf { pos: number[]; nor: number[]; col: number[]; uv: number[]; idx: number[]; uvs: boolean; hv: number[]; hvs: boolean }

const _c = new Color();
/** Farbe (sRGB-Hex) als lineare Eckpunktfarbe */
export function rgb(hex: string, k = 1): RGB {
  _c.set(hex);
  return [_c.r * k, _c.g * k, _c.b * k];
}

/** fester Zufall je Kennung (FNV + LCG): Bauten ziehen ihren Zufall nur aus ihrer Kennung */
export function seededOf(id: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

/** Materialien mit Fußpunkt-Verschattung (Mauerwerk, Putz, Holz; Innen-Varianten mit „I“) */
const AO_MATS: ReadonlySet<string> = new Set(['stein', 'putz', 'koralle', 'holz', 'terrakotta', 'steinI', 'putzI', 'holzI', 'koralleI', 'terrakottaI', 'tavPutzI', 'tavHolzI', 'tavSteinI']);
/** Höhe der Fußpunkt-Verschattung (m); 4.9.6e-1c: 1,3 m, Wände werden dort und bei 0,45 m geteilt (scharfer Sockel statt Verlauf über die ganze Wand) */
const AO_FOOT = 1.3;

export class Batch {
  private bufs = new Map<string, Buf>();
  r = 1; g = 1; b = 1;
  /**
   * 4.9.6e-1b – Fußpunkt-Verschattung: liefert die Geländehöhe (lokal), dann werden Wand-Eckpunkte (|n.y| < 0,55) bis 1,2 m über dem
   * Gelände dunkler (Spritzwasser, Schmutz, fehlendes Himmelslicht am Mauerfuß). Nur Materialien aus `aoMats`.
   */
  ground: ((x: number, z: number) => number) | null = null;
  aoMats: ReadonlySet<string> = AO_MATS;
  /** 4.9.6e-1c: Wert des Attributs `aSkHv` für Flächen ohne Fußpunkt (Böden: Nässe 0 … 1 je Ort); null = 0 */
  hvAt: ((x: number, z: number) => number) | null = null;
  /** `tile` 0 = alles in ein Netz je Material */
  constructor(private tile = 0) {}
  /** 4.9.8a-Rescue: Stand aller Puffer (Eckpunktzahl je Schlüssel) – mit `collapse` lassen sich die dazwischen gebauten Flächen später entfernen */
  snap(): Map<string, number> { const m = new Map<string, number>(); for (const [k, b] of this.bufs) m.set(k, b.pos.length / 3); return m; }
  /** Flächen zwischen zwei Ständen unsichtbar machen: alle ihre Eckpunkte fallen auf einen Punkt (Dreiecke ohne Fläche, Indizes bleiben) */
  collapse(from: Map<string, number>, to: Map<string, number>): void {
    for (const [k, n1] of to) {
      const b = this.bufs.get(k), n0 = from.get(k) ?? 0;
      if (!b || n1 <= n0) continue;
      const x = b.pos[n0 * 3], y = b.pos[n0 * 3 + 1], z = b.pos[n0 * 3 + 2];
      for (let i = n0; i < n1; i++) { b.pos[i * 3] = x; b.pos[i * 3 + 1] = y; b.pos[i * 3 + 2] = z; }
    }
  }
  tint(c: RGB, k = 1): this { this.r = c[0] * k; this.g = c[1] * k; this.b = c[2] * k; return this; }
  private buf(mat: string, x: number, z: number): Buf {
    const key = this.tile ? `${mat}|${Math.floor(x / this.tile)}:${Math.floor(z / this.tile)}` : mat;
    let b = this.bufs.get(key);
    if (!b) { b = { pos: [], nor: [], col: [], uv: [], idx: [], uvs: false, hv: [], hvs: false }; this.bufs.set(key, b); }
    return b;
  }
  /** Viereck a → b → c → d (umlaufend); (nx, ny, nz) ist die gewünschte Außenseite und bestimmt die Windung */
  quad(mat: string, a: V3, b: V3, c: V3, d: V3, nx: number, ny: number, nz: number, uv?: readonly number[]): void {
    // 4.9.6e-1c: senkrechte Wandstücke (a, b unten, d über a, c über b) am Mauerfuß teilen – der Sockel-Schmutz endet bei 1,3 m
    if (this.ground && !uv && Math.abs(ny) < 0.55 && this.aoMats.has(mat) && Math.abs(a[1] - b[1]) < 0.01 && Math.abs(c[1] - d[1]) < 0.01 && d[1] - a[1] > 0.3) {
      const gm = this.ground((a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
      if (Number.isFinite(gm)) for (const cut of [gm + 0.45, gm + AO_FOOT]) if (cut > a[1] + 0.05 && cut < d[1] - 0.05) {
        const t = (cut - a[1]) / (d[1] - a[1]);
        const e: V3 = [a[0] + (d[0] - a[0]) * t, cut, a[2] + (d[2] - a[2]) * t], f: V3 = [b[0] + (c[0] - b[0]) * t, cut, b[2] + (c[2] - b[2]) * t];
        this.quad(mat, a, b, f, e, nx, ny, nz);
        this.quad(mat, e, f, c, d, nx, ny, nz);
        return;
      }
    }
    const B = this.buf(mat, a[0], a[2]);
    // Flächen-Normale aus den Diagonalen (auch für leicht windschiefe Vierecke)
    const e1x = c[0] - a[0], e1y = c[1] - a[1], e1z = c[2] - a[2], e2x = d[0] - b[0], e2y = d[1] - b[1], e2z = d[2] - b[2];
    let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l; fy /= l; fz /= l;
    const flip = fx * nx + fy * ny + fz * nz < 0;
    if (flip) { fx = -fx; fy = -fy; fz = -fz; }
    const i0 = B.pos.length / 3;
    B.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    if (this.ground && Math.abs(fy) < 0.55 && this.aoMats.has(mat)) {
      for (const q of [a, b, c, d]) {
        const t = this.footT(q), k = 0.78 + 0.22 * t * t * (3 - 2 * t);
        B.nor.push(fx, fy, fz); B.col.push(this.r * k, this.g * k, this.b * k * 0.98);
        B.hv.push(1 - t); if (t < 1) B.hvs = true;
      }
    } else for (const q of [a, b, c, d]) {
      B.nor.push(fx, fy, fz); B.col.push(this.r, this.g, this.b);
      const h = this.hvAt ? this.hvAt(q[0], q[2]) : 0;
      B.hv.push(h); if (h) B.hvs = true;
    }
    if (uv) { B.uv.push(...uv); B.uvs = true; } else B.uv.push(0, 0, 0, 0, 0, 0, 0, 0);
    if (flip) B.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2); else B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  /** Höhe eines Eckpunkts über dem Gelände als Anteil von `AO_FOOT` (0 am Boden, 1 ab 1,3 m); Verschattung 0,78 → 1, Schmutz im Shader */
  private footT(q: V3): number {
    const g = this.ground!(q[0], q[2]);
    if (!Number.isFinite(g)) return 1;
    return Math.min(1, Math.max(0, (q[1] - g) / AO_FOOT));
  }
  tri(mat: string, a: V3, b: V3, c: V3, nx: number, ny: number, nz: number): void {
    const B = this.buf(mat, a[0], a[2]);
    const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2], e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
    let fx = e1y * e2z - e1z * e2y, fy = e1z * e2x - e1x * e2z, fz = e1x * e2y - e1y * e2x;
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l; fy /= l; fz /= l;
    const flip = fx * nx + fy * ny + fz * nz < 0;
    if (flip) { fx = -fx; fy = -fy; fz = -fz; }
    const i0 = B.pos.length / 3;
    B.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (let k = 0; k < 3; k++) { B.nor.push(fx, fy, fz); B.col.push(this.r, this.g, this.b); B.uv.push(0, 0); B.hv.push(0); }
    if (flip) B.idx.push(i0, i0 + 2, i0 + 1); else B.idx.push(i0, i0 + 1, i0 + 2);
  }
  /**
   * 4.9.6e-Fix – Dreieck mit eigener Farbe und Normale je Eckpunkt, Vorderseite nach oben: Auflagen auf dem Gelände (Sand-Rand der Bohlen),
   * die am Rand in Farbe und Schattierung des Grunds übergehen
   */
  triC(mat: string, a: V3, b: V3, c: V3, ca: RGB, cb: RGB, cc: RGB, na: V3, nb: V3, nc: V3): void {
    const B = this.buf(mat, a[0], a[2]);
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const i0 = B.pos.length / 3;
    B.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (const [q, col] of [[na, ca], [nb, cb], [nc, cc]] as const) { B.nor.push(q[0], q[1], q[2]); B.col.push(col[0], col[1], col[2]); B.uv.push(0, 0); B.hv.push(0); }
    if (up < 0) B.idx.push(i0, i0 + 2, i0 + 1); else B.idx.push(i0, i0 + 1, i0 + 2);
  }
  /**
   * Quader: (x, y, z) = Mitte der Grundfläche, Maße sx × sy × sz, Drehung um y (wie `rotation.y`), dazu Neigung um die lokale x-Achse (`pitch`).
   * `skip`: Bitmaske weggelassener Seiten (1 unten, 2 oben, 4 −x, 8 +x, 16 −z, 32 +z).
   */
  box(mat: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, skip = 0, pitch = 0): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const P = (lx: number, ly: number, lz: number): V3 => {
      const y2 = ly * cp - lz * sp, z2 = ly * sp + lz * cp;
      return [x + lx * c + z2 * s, y + y2, z - lx * s + z2 * c];
    };
    const N = (lx: number, ly: number, lz: number): V3 => { const y2 = ly * cp - lz * sp, z2 = ly * sp + lz * cp; return [lx * c + z2 * s, y2, -lx * s + z2 * c]; };
    const hx = sx / 2, hz = sz / 2;
    const v = [P(-hx, 0, -hz), P(hx, 0, -hz), P(hx, 0, hz), P(-hx, 0, hz), P(-hx, sy, -hz), P(hx, sy, -hz), P(hx, sy, hz), P(-hx, sy, hz)];
    const face = (bit: number, i: number, j: number, k: number, m: number, n: V3) => { if (!(skip & bit)) this.quad(mat, v[i], v[j], v[k], v[m], n[0], n[1], n[2]); };
    face(1, 0, 1, 2, 3, N(0, -1, 0));
    face(2, 4, 5, 6, 7, N(0, 1, 0));
    face(4, 0, 3, 7, 4, N(-1, 0, 0));
    face(8, 1, 2, 6, 5, N(1, 0, 0));
    face(16, 0, 1, 5, 4, N(0, 0, -1));
    face(32, 3, 2, 6, 7, N(0, 0, 1));
  }
  /** Rundstab/Säule als n-Eck (Mitte unten), optional verjüngt */
  column(mat: string, x: number, y: number, z: number, r0: number, r1: number, h: number, n = 8, caps = false): void {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      const p = (a: number, r: number, yy: number): V3 => [x + Math.cos(a) * r, yy, z + Math.sin(a) * r];
      this.quad(mat, p(a0, r0, y), p(a1, r0, y), p(a1, r1, y + h), p(a0, r1, y + h), Math.cos(am), 0, Math.sin(am));
      if (caps) this.tri(mat, [x, y + h, z], p(a0, r1, y + h), p(a1, r1, y + h), 0, 1, 0);
    }
  }
  /**
   * 4.9.8b-Polish – offene Oberseite eines Pflanzkübels (n-Eck, Mitte bei x/z): Randkrone (Ring von `rOut` bis `rOut − wall` auf `yTop`), innere
   * Steinkante (Wand nach innen, `sink` + 1 cm tief) und die Erde `sink` unter der Randkrone. Ersetzt den geschlossenen Deckel, auf dem die Erde
   * bündig (Z-Fighting) oder darüber lag. Der Mantel darunter bleibt `column(…, caps = false)`.
   */
  planterTop(rim: string, soil: string, x: number, yTop: number, z: number, rOut: number, n: number, wall: number, sink: number, rimC: RGB, soilC: RGB): void {
    const rIn = rOut - wall, yS = yTop - sink;
    const p = (a: number, r: number, yy: number): V3 => [x + Math.cos(a) * r, yy, z + Math.sin(a) * r];
    const r0 = this.r, g0 = this.g, b0 = this.b;
    this.tint(rimC);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
      this.quad(rim, p(a0, rOut, yTop), p(a1, rOut, yTop), p(a1, rIn, yTop), p(a0, rIn, yTop), 0, 1, 0);
      this.quad(rim, p(a0, rIn, yTop), p(a1, rIn, yTop), p(a1, rIn, yS - 0.01), p(a0, rIn, yS - 0.01), -Math.cos(am), 0, -Math.sin(am));
    }
    this.tint(soilC);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      this.tri(soil, [x, yS, z], p(a0, rIn, yS), p(a1, rIn, yS), 0, 1, 0);
    }
    this.r = r0; this.g = g0; this.b = b0;
  }
  /** fertige Geometrie eines Materials (nur ohne Kacheln sinnvoll) */
  geo(mat: string): BufferGeometry | null {
    const b = this.bufs.get(mat);
    return b ? toGeo(b) : null;
  }
  get keys(): string[] { return [...this.bufs.keys()]; }
  /** Netze je Material und Kachel an die Gruppe hängen; `mats` ordnet den Material-Namen zu */
  /** 4.9.6e-1d: Puffer eines Materials an ein anderes hängen (weniger Zeichenaufrufe; nur ohne Kachelung sinnvoll) */
  mergeInto(from: string, to: string): void {
    const a = this.bufs.get(from);
    if (!a) return;
    const b = this.bufs.get(to);
    if (!b) { this.bufs.delete(from); this.bufs.set(to, a); return; }
    const off = b.pos.length / 3;
    for (const k of ['pos', 'nor', 'col', 'uv', 'hv'] as const) { const src = a[k], dst = b[k]; for (let i = 0; i < src.length; i++) dst.push(src[i]); }
    for (const i of a.idx) b.idx.push(i + off);
    b.uvs ||= a.uvs; b.hvs ||= a.hvs;
    this.bufs.delete(from);
  }
  build(parent: Group, mats: Record<string, Material>, opts: { cast?: (mat: string) => boolean; name?: string } = {}): Mesh[] { return drain(this.buildSteps(parent, mats, opts)); }
  /** 6.0: dasselbe Netz für Netz (Zeitscheiben) */
  *buildSteps(parent: Group, mats: Record<string, Material>, opts: { cast?: (mat: string) => boolean; name?: string } = {}): Generator<void, Mesh[]> {
    const out: Mesh[] = [];
    for (const [key, b] of this.bufs) {
      const mat = key.split('|')[0];
      const m = mats[mat];
      if (!m || !b.idx.length) continue;
      const mesh = new Mesh(toGeo(b), m);
      mesh.name = `${opts.name ?? 'anker'}:${key}`;
      mesh.castShadow = opts.cast ? opts.cast(mat) : true;
      mesh.receiveShadow = true;
      mesh.userData.noOutline = true;
      mesh.matrixAutoUpdate = false;
      parent.add(mesh);
      out.push(mesh);
      yield;
    }
    this.bufs.clear();
    return out;
  }
  get triangles(): number { let n = 0; for (const b of this.bufs.values()) n += b.idx.length / 3; return n; }
}

/**
 * Geometrie nach ihrer Eckpunktfarbe zerlegen (jedes Dreieck des Baukastens ist einfarbig): je Farbe eine Geometrie mit Lage und Normale
 * (die Normalen-Spur zählt in three.js zum Programm-Schlüssel) – für Leuchtendes ohne Eckpunktfarben: Farbe im Material = vorhandenes
 * Grundprogramm statt eines eigenen Programms mit Eckpunktfarben
 */
export function splitByColor(geo: BufferGeometry): { rgb: [number, number, number]; geo: BufferGeometry }[] {
  const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), col = geo.getAttribute('color'), idx = geo.getIndex();
  const groups = new Map<string, { rgb: [number, number, number]; p: number[]; n: number[] }>();
  const n = idx ? idx.count : pos.count;
  for (let i = 0; i < n; i += 3) {
    const a = idx ? idx.getX(i) : i, r = col.getX(a), g = col.getY(a), b = col.getZ(a);
    const key = `${Math.round(r * 512)},${Math.round(g * 512)},${Math.round(b * 512)}`;
    let G = groups.get(key);
    if (!G) groups.set(key, (G = { rgb: [r, g, b], p: [], n: [] }));
    for (let k = 0; k < 3; k++) { const v = idx ? idx.getX(i + k) : i + k; G.p.push(pos.getX(v), pos.getY(v), pos.getZ(v)); G.n.push(nor.getX(v), nor.getY(v), nor.getZ(v)); }
  }
  const out: { rgb: [number, number, number]; geo: BufferGeometry }[] = [];
  for (const G of groups.values()) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(G.p), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(G.n), 3));
    g.computeBoundingSphere();
    out.push({ rgb: G.rgb, geo: g });
  }
  return out;
}

const drain = <T>(it: Generator<void, T>): T => { for (;;) { const r = it.next(); if (r.done) return r.value; } };

function toGeo(b: Buf): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(b.col), 3));
  if (b.uvs) g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2));
  if (b.hvs) g.setAttribute('aSkHv', new BufferAttribute(new Float32Array(b.hv), 1));
  g.setIndex(new BufferAttribute(b.pos.length / 3 > 65535 ? new Uint32Array(b.idx) : new Uint16Array(b.idx), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ---------- instanzierte Module ----------

export interface ModulePart { geo: BufferGeometry; mat: Material; /** Instanzfarbe: 1 = Holzfarbe (Läden, Türen, Geländer), 2 = Stein-/Putzfarbe, 0 = Weiß (Farbe aus der Geometrie) */ tint: 0 | 1 | 2; cast?: boolean }

const _m = new Matrix4(), _q = new Quaternion(), _p = new Vector3(), _s = new Vector3(), _up = new Vector3(0, 1, 0), _col = new Color();

export class Modules {
  private lists = new Map<string, number[]>();
  count: Record<string, number> = {};
  constructor(private tile = 96) {}
  /** Modul setzen: Lage (Inselkoordinaten), Drehung um y, Maßstab (x, y, z), Farbe */
  put(kind: string, x: number, y: number, z: number, yaw: number, sx = 1, sy = sx, sz = sx, col: RGB = [1, 1, 1], col2: RGB = [1, 1, 1]): void {
    const key = `${kind}|${Math.floor(x / this.tile)}:${Math.floor(z / this.tile)}`;
    let l = this.lists.get(key);
    if (!l) { l = []; this.lists.set(key, l); }
    l.push(x, y, z, yaw, sx, sy, sz, col[0], col[1], col[2], col2[0], col2[1], col2[2]);
    this.count[kind] = (this.count[kind] ?? 0) + 1;
  }
  build(parent: Group, parts: Record<string, ModulePart[]>, name = 'anker:modul'): InstancedMesh[] { return drain(this.buildSteps(parent, parts, name)); }
  *buildSteps(parent: Group, parts: Record<string, ModulePart[]>, name = 'anker:modul'): Generator<void, InstancedMesh[]> {
    const out: InstancedMesh[] = [];
    for (const [key, l] of this.lists) {
      const kind = key.split('|')[0], n = l.length / 13;
      for (const part of parts[kind] ?? []) {
        const im = new InstancedMesh(part.geo, part.mat, n);
        for (let i = 0; i < n; i++) {
          const o = i * 13, k = part.tint === 1 ? 7 : 10;
          _q.setFromAxisAngle(_up, l[o + 3]);
          _m.compose(_p.set(l[o], l[o + 1], l[o + 2]), _q, _s.set(l[o + 4], l[o + 5], l[o + 6]));
          im.setMatrixAt(i, _m);
          im.setColorAt(i, part.tint === 0 ? _col.setRGB(1, 1, 1) : _col.setRGB(l[o + k], l[o + k + 1], l[o + k + 2]));
        }
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = part.cast ?? true;
        im.receiveShadow = true;
        im.userData.noOutline = true;
        im.matrixAutoUpdate = false;
        im.name = `${name}:${key}`;
        parent.add(im);
        // 4.9.8a-Polish: im Würfel-Schatten der Laterne nur die nahen Module (`render/lampShadowCull.ts`)
        if (im.castShadow) lampShadowCull.register(im);
        out.push(im);
      }
      yield;
    }
    this.lists.clear();
    return out;
  }
}
