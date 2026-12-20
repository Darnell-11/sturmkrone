// 4.9.8c-12 – Pools der AAA-Endgame-VFX: Erosions-Bänder (Vorhänge, Schleier, Kanonen-Kegel, Kronen) und 3D-Blitze.
//
// Beide Pools sind „Sofort-Netze“: Wer zeichnen will, schreibt je Bild seine Bänder (`ribbon`) bzw. stößt Blitze mit Lebenszeit aus (`bolt`);
// `update` (einmal je gezeichnetem Bild in `SeaWorld.render`, NACH den Schiffen) lädt die Puffer hoch und beginnt das nächste Bild. Ein
// Zeichenaufruf je Pool, ein Programm je Pool (`VfxErosionRibbonShader`, `VfxLightningArcShader`), keine Speicheranforderung je Bild.
import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Camera, type Object3D, type ShaderMaterial,
} from 'three';
import { markShared } from '../render/dispose';
import { registerWarm } from '../render/shaderPool';
import { lightningMaterial, ribbonMaterial, VFX_U, VFX_PAL, type VfxPalette } from './aaaVfxShaders';

/** Grenzen und Raster der Pools */
export const AAA_VFX = {
  /** Bänder je Bild (alle Schiffe zusammen) und Raster eines Bands (Spalten × Zeilen) */
  ribbonCap: 260,
  segU: 4,
  segV: 7,
  /** gleichzeitige Blitze (Stamm + Äste zählen einzeln), Punkte je Blitz */
  boltCap: 140,
  boltPts: 16,
} as const;

/** Wiederverwendbare Beschreibung eines Bands (nie je Aufruf neu anlegen) */
export interface RibbonSpec {
  /** Fußpunkt (Mitte) */
  px: number; py: number; pz: number;
  /** Breitenachse (Einheitsvektor) und Breite am Fuß / an der Spitze (m) */
  ux: number; uy: number; uz: number; w0: number; w1: number;
  /** Wuchsrichtung (Einheitsvektor) und Länge (m) */
  dx: number; dy: number; dz: number; len: number;
  /** Biegung: Versatz der Spitze (m, wächst quadratisch zur Spitze) – Fahrtwind, Schleppe */
  bx: number; by: number; bz: number;
  /** Palette, Stärke (HDR-Faktor), Zufall 0 … 1, dunkler Vorhang, Flattern (m an der Spitze) */
  pal: number; k: number; seed: number; dark: boolean; flutter: number;
}
export const ribbonSpec = (): RibbonSpec => ({
  px: 0, py: 0, pz: 0, ux: 1, uy: 0, uz: 0, w0: 1, w1: 1, dx: 0, dy: 1, dz: 0, len: 1, bx: 0, by: 0, bz: 0,
  pal: VFX_PAL.hellfire, k: 1, seed: 0, dark: false, flutter: 0.3,
});

const CU = AAA_VFX.segU + 1, CV = AAA_VFX.segV + 1, VPR = CU * CV, IPR = AAA_VFX.segU * AAA_VFX.segV * 6;

/** Erosions-Bänder */
export class RibbonPool {
  readonly mesh: Mesh;
  readonly geo: BufferGeometry;
  n = 0;
  /** Prüfungen: Bänder des letzten Bilds, Höchstwert, verworfene */
  readonly stats = { last: 0, peak: 0, dropped: 0, dark: 0 };
  private darkN = 0;
  private readonly pos: Float32Array;
  private readonly nrm: Float32Array;
  private readonly fx: Float32Array;
  private readonly flow: Float32Array;
  private readonly dim: Float32Array;

  constructor(mat: ShaderMaterial = ribbonMaterial()) {
    const cap = AAA_VFX.ribbonCap, nv = cap * VPR;
    this.pos = new Float32Array(nv * 3);
    this.nrm = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    this.fx = new Float32Array(nv * 4);
    this.flow = new Float32Array(nv * 4);
    this.dim = new Float32Array(nv * 2);
    const idx = new Uint16Array(cap * IPR);
    for (let r = 0; r < cap; r++) {
      const b = r * VPR;
      for (let j = 0; j < CV; j++) for (let i = 0; i < CU; i++) { const v = b + j * CU + i; uv[v * 2] = i / AAA_VFX.segU; uv[v * 2 + 1] = j / AAA_VFX.segV; }
      let o = r * IPR;
      for (let j = 0; j < AAA_VFX.segV; j++) for (let i = 0; i < AAA_VFX.segU; i++) {
        const a = b + j * CU + i, c = a + CU;
        idx[o++] = a; idx[o++] = a + 1; idx[o++] = c; idx[o++] = a + 1; idx[o++] = c + 1; idx[o++] = c;
      }
    }
    const g = new BufferGeometry();
    g.setIndex(new BufferAttribute(idx, 1));
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('normal', new BufferAttribute(this.nrm, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setAttribute('aFx', new BufferAttribute(this.fx, 4).setUsage(DynamicDrawUsage));
    g.setAttribute('aFlow', new BufferAttribute(this.flow, 4).setUsage(DynamicDrawUsage));
    g.setAttribute('aDim', new BufferAttribute(this.dim, 2).setUsage(DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = markShared(g);
    const m = new Mesh(g, mat);
    m.name = 'fx-aaa-ribbons';
    m.frustumCulled = false;
    m.renderOrder = 12;
    m.castShadow = false; m.receiveShadow = false;
    m.visible = false;
    m.userData.noOutline = true;
    this.mesh = m;
  }

  /** ein Band für dieses Bild; dunkle Vorhänge kommen zuerst in den Puffer (sie sollen hinter dem Leuchten liegen) */
  ribbon(s: RibbonSpec): boolean {
    if (this.n >= AAA_VFX.ribbonCap || !(s.len > 0.01)) { if (this.n >= AAA_VFX.ribbonCap) this.stats.dropped++; return false; }
    let slot = this.n;
    if (s.dark && this.darkN < this.n) {
      // erstes leuchtendes Band ans Ende verschieben, das dunkle auf seinen Platz
      this.move(this.darkN, this.n);
      slot = this.darkN;
    }
    if (s.dark) this.darkN++;
    this.n++;
    this.write(slot, s);
    return true;
  }

  private move(from: number, to: number) {
    const a = from * VPR, b = to * VPR;
    this.pos.copyWithin(b * 3, a * 3, (a + VPR) * 3);
    this.nrm.copyWithin(b * 3, a * 3, (a + VPR) * 3);
    this.fx.copyWithin(b * 4, a * 4, (a + VPR) * 4);
    this.flow.copyWithin(b * 4, a * 4, (a + VPR) * 4);
    this.dim.copyWithin(b * 2, a * 2, (a + VPR) * 2);
  }

  private write(slot: number, s: RibbonSpec) {
    const P = this.pos, N = this.nrm, F = this.fx, L = this.flow, D = this.dim;
    // Normale = Breite × Wuchs (für das Fresnel-Ausblenden; doppelseitig, das Vorzeichen spielt keine Rolle)
    let nx = s.uy * s.dz - s.uz * s.dy, ny = s.uz * s.dx - s.ux * s.dz, nz = s.ux * s.dy - s.uy * s.dx;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const bl = Math.hypot(s.bx, s.by, s.bz), tx = bl > 1e-4 ? s.bx / bl : 0, ty = bl > 1e-4 ? s.by / bl : 0, tz = bl > 1e-4 ? s.bz / bl : 0;
    const base = slot * VPR, dark = s.dark ? 1 : 0, wAvg = (s.w0 + s.w1) * 0.5;
    for (let j = 0; j < CV; j++) {
      const v = j / AAA_VFX.segV, w = s.w0 + (s.w1 - s.w0) * v, l = s.len * v, b2 = v * v;
      const cx = s.px + s.dx * l + s.bx * b2, cy = s.py + s.dy * l + s.by * b2, cz = s.pz + s.dz * l + s.bz * b2;
      for (let i = 0; i < CU; i++) {
        const u = i / AAA_VFX.segU - 0.5, q = base + j * CU + i;
        P[q * 3] = cx + s.ux * u * w; P[q * 3 + 1] = cy + s.uy * u * w; P[q * 3 + 2] = cz + s.uz * u * w;
        N[q * 3] = nx; N[q * 3 + 1] = ny; N[q * 3 + 2] = nz;
        F[q * 4] = s.pal; F[q * 4 + 1] = s.k; F[q * 4 + 2] = s.seed; F[q * 4 + 3] = dark;
        L[q * 4] = tx; L[q * 4 + 1] = ty; L[q * 4 + 2] = tz; L[q * 4 + 3] = s.flutter;
        D[q * 2] = wAvg; D[q * 2 + 1] = s.len;
      }
    }
  }

  /** hochladen und das nächste Bild beginnen */
  flush() {
    const n = this.n, g = this.geo;
    if (n > 0) {
      const nv = n * VPR;
      for (const [k, w] of [['position', 3], ['normal', 3], ['aFx', 4], ['aFlow', 4], ['aDim', 2]] as const) {
        const a = g.attributes[k] as BufferAttribute;
        a.clearUpdateRanges(); a.addUpdateRange(0, nv * w); a.needsUpdate = true;
      }
    }
    g.setDrawRange(0, n * IPR);
    this.mesh.visible = n > 0;
    this.stats.last = n; this.stats.dark = this.darkN;
    if (n > this.stats.peak) this.stats.peak = n;
    this.n = 0; this.darkN = 0;
  }

  clear() { this.n = 0; this.darkN = 0; this.mesh.visible = false; }
}

// ------------------------------------------------------------------------------------------------ Blitze

const BP = AAA_VFX.boltPts;
// Kopf je Blitz: n, Breite, Lebenszeit, Alter, Palette, Stärke, Zufall
const BH = 7;

/** fester Zufall 0 … 1 */
function h01(a: number, b: number): number {
  let h = Math.imul((a | 0) ^ 0x27d4eb2d, 0x85ebca6b) ^ Math.imul((b | 0) + 0x165667b1, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/**
 * Nebenast eines Blitzes: zweigt bei Punkt `i` des Stamms ab, läuft schräg vom Stamm weg (Länge `len`), gezackt (`out`: `n` Punkte).
 * Rein und deterministisch (Tests).
 */
export function boltBranch(pts: Float32Array, np: number, i: number, len: number, seed: number, n: number, out: Float32Array): number {
  const a = Math.max(0, Math.min(np - 2, i)), x0 = pts[a * 3], y0 = pts[a * 3 + 1], z0 = pts[a * 3 + 2];
  let tx = pts[a * 3 + 3] - x0, ty = pts[a * 3 + 4] - y0, tz = pts[a * 3 + 5] - z0;
  const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
  // Abweichung: zufällige Querrichtung, dazu nach unten (Blitze fallen)
  let qx = h01(seed, 1) - 0.5, qy = -0.35 - 0.4 * h01(seed, 2), qz = h01(seed, 3) - 0.5;
  const d = qx * tx + qy * ty + qz * tz; qx -= tx * d; qy -= ty * d; qz -= tz * d;
  const ql = Math.hypot(qx, qy, qz) || 1; qx /= ql; qy /= ql; qz /= ql;
  const dx = tx * 0.55 + qx * 0.85, dy = ty * 0.55 + qy * 0.85, dz = tz * 0.55 + qz * 0.85;
  const m = Math.max(2, Math.min(n, BP));
  for (let k = 0; k < m; k++) {
    const t = k / (m - 1), j = (1 - t * 0.3) * len * 0.14 * (k ? 1 : 0);
    out[k * 3] = x0 + dx * len * t + (h01(seed, k * 3 + 10) - 0.5) * 2 * j;
    out[k * 3 + 1] = y0 + dy * len * t + (h01(seed, k * 3 + 11) - 0.5) * 2 * j;
    out[k * 3 + 2] = z0 + dz * len * t + (h01(seed, k * 3 + 12) - 0.5) * 2 * j;
  }
  return m;
}

/** 3D-Blitze (Stamm + Nebenäste), zur Kamera gedrehte Bänder */
export class BoltPool {
  readonly mesh: Mesh;
  readonly geo: BufferGeometry;
  n = 0;
  readonly stats = { alive: 0, spawned: 0, dropped: 0, peak: 0 };
  private readonly head = new Float32Array(AAA_VFX.boltCap * BH);
  private readonly pts = new Float32Array(AAA_VFX.boltCap * BP * 3);
  private readonly pos: Float32Array;
  private readonly side: Float32Array;
  private readonly uv: Float32Array;
  private readonly fx: Float32Array;
  private readonly idx: Uint16Array;
  private readonly br = new Float32Array(BP * 3);

  constructor(mat: ShaderMaterial = lightningMaterial()) {
    const nv = AAA_VFX.boltCap * BP * 2;
    this.pos = new Float32Array(nv * 3);
    this.side = new Float32Array(nv * 3);
    this.uv = new Float32Array(nv * 2);
    this.fx = new Float32Array(nv * 4);
    this.idx = new Uint16Array(AAA_VFX.boltCap * (BP - 1) * 6);
    const g = new BufferGeometry();
    g.setIndex(new BufferAttribute(this.idx, 1).setUsage(DynamicDrawUsage));
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aSide', new BufferAttribute(this.side, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('uv', new BufferAttribute(this.uv, 2).setUsage(DynamicDrawUsage));
    g.setAttribute('aFx', new BufferAttribute(this.fx, 4).setUsage(DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.geo = markShared(g);
    const m = new Mesh(g, mat);
    m.name = 'fx-aaa-bolts';
    m.frustumCulled = false;
    m.renderOrder = 13;
    m.castShadow = false; m.receiveShadow = false;
    m.visible = false;
    m.userData.noOutline = true;
    this.mesh = m;
  }

  private push(src: Float32Array, np: number, width: number, life: number, pal: number, k: number, seed: number): boolean {
    if (this.n >= AAA_VFX.boltCap) { this.stats.dropped++; return false; }
    const b = this.n++, H = this.head, m = Math.min(np, BP);
    H[b * BH] = m; H[b * BH + 1] = width; H[b * BH + 2] = Math.max(0.02, life); H[b * BH + 3] = 0; H[b * BH + 4] = pal; H[b * BH + 5] = k; H[b * BH + 6] = seed;
    this.pts.set(src.subarray(0, m * 3), b * BP * 3);
    this.stats.spawned++;
    return true;
  }

  /**
   * Blitz entlang eines Zickzack-Pfads (`pts`, `np` Punkte, Welt): dicker Stamm plus `branches` Nebenäste (halbe Breite). Lebenszeit in s.
   */
  bolt(pts: Float32Array, np: number, width: number, life: number, pal: VfxPalette | number, k: number, seed: number, branches = 2): void {
    const p = typeof pal === 'number' ? pal : VFX_PAL[pal];
    if (np < 2 || !this.push(pts, np, width, life, p, k, seed)) return;
    let len = 0;
    for (let i = 0; i + 1 < np; i++) len += Math.hypot(pts[i * 3 + 3] - pts[i * 3], pts[i * 3 + 4] - pts[i * 3 + 1], pts[i * 3 + 5] - pts[i * 3 + 2]);
    for (let b = 0; b < branches; b++) {
      const i = 1 + Math.floor(h01(seed, 40 + b) * Math.max(1, np - 3));
      const m = boltBranch(pts, np, i, len * (0.18 + 0.2 * h01(seed, 50 + b)), seed * 7 + b * 131, 6, this.br);
      this.push(this.br, m, width * 0.45, life * 0.8, p, k * 0.8, seed + b + 1);
    }
  }

  /** altern, zur Kamera drehen, hochladen */
  flush(dt: number, cam: Camera) {
    const H = this.head;
    let n = this.n;
    for (let b = 0; b < n;) {
      H[b * BH + 3] += dt;
      if (H[b * BH + 3] >= H[b * BH + 2]) {
        n--;
        if (b !== n) { H.copyWithin(b * BH, n * BH, n * BH + BH); this.pts.copyWithin(b * BP * 3, n * BP * 3, n * BP * 3 + BP * 3); }
        continue;
      }
      b++;
    }
    this.n = n;
    const e = cam.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14];
    const P = this.pos, S = this.side, U = this.uv, F = this.fx, I = this.idx, Q = this.pts;
    let v = 0, ii = 0;
    for (let b = 0; b < n; b++) {
      const m = H[b * BH] | 0, w = H[b * BH + 1], age = H[b * BH + 3] / H[b * BH + 2];
      // Aufblitzen, Halten, schnelles Verlöschen
      const env = Math.min(1, age * 12) * (1 - age * age);
      let len = 0;
      const o = b * BP * 3;
      for (let i = 0; i + 1 < m; i++) len += Math.hypot(Q[o + i * 3 + 3] - Q[o + i * 3], Q[o + i * 3 + 4] - Q[o + i * 3 + 1], Q[o + i * 3 + 5] - Q[o + i * 3 + 2]);
      const v0 = v;
      let along = 0;
      for (let i = 0; i < m; i++) {
        const p = o + i * 3, a = o + Math.max(0, i - 1) * 3, c = o + Math.min(m - 1, i + 1) * 3;
        const tx = Q[c] - Q[a], ty = Q[c + 1] - Q[a + 1], tz = Q[c + 2] - Q[a + 2];
        const vx = Q[p] - cx, vy = Q[p + 1] - cy, vz = Q[p + 2] - cz;
        let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
        const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
        // dicker in der Mitte, die Enden laufen spitz aus
        const tw = w * (0.55 + 0.45 * Math.sin(Math.PI * (m > 1 ? i / (m - 1) : 0.5)));
        if (i > 0) along += Math.hypot(Q[p] - Q[p - 3], Q[p + 1] - Q[p - 2], Q[p + 2] - Q[p - 1]);
        const ux = len > 0 ? along / len : 0;
        for (let s = -1; s <= 1; s += 2) {
          P[v * 3] = Q[p] + sx * tw * s; P[v * 3 + 1] = Q[p + 1] + sy * tw * s; P[v * 3 + 2] = Q[p + 2] + sz * tw * s;
          S[v * 3] = sx; S[v * 3 + 1] = sy; S[v * 3 + 2] = sz;
          U[v * 2] = ux; U[v * 2 + 1] = s;
          F[v * 4] = H[b * BH + 4]; F[v * 4 + 1] = H[b * BH + 5] * env; F[v * 4 + 2] = H[b * BH + 6] * 0.0137 % 1; F[v * 4 + 3] = len;
          v++;
        }
      }
      for (let i = 0; i + 1 < m; i++) {
        const a = v0 + i * 2;
        I[ii++] = a; I[ii++] = a + 1; I[ii++] = a + 2; I[ii++] = a + 1; I[ii++] = a + 3; I[ii++] = a + 2;
      }
    }
    const g = this.geo;
    if (v > 0) {
      for (const [k, w] of [['position', 3], ['aSide', 3], ['uv', 2], ['aFx', 4]] as const) {
        const at = g.attributes[k] as BufferAttribute;
        at.clearUpdateRanges(); at.addUpdateRange(0, v * w); at.needsUpdate = true;
      }
      const ia = g.index as BufferAttribute;
      ia.clearUpdateRanges(); ia.addUpdateRange(0, ii); ia.needsUpdate = true;
    }
    g.setDrawRange(0, ii);
    this.mesh.visible = ii > 0;
    this.stats.alive = n;
    if (n > this.stats.peak) this.stats.peak = n;
  }

  clear() { this.n = 0; this.mesh.visible = false; }
}

// ------------------------------------------------------------------------------------------------ Verbund

/** Vorwärm-Stellvertreter (teilen das Material, eigene Mini-Geometrie mit allen Attributen; `parent == null` bis zum Vorwärmen) */
function proxy(mat: ShaderMaterial, attrs: readonly (readonly [string, number])[], name: string): Mesh {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  for (const [k, w] of attrs) g.setAttribute(k, new BufferAttribute(new Float32Array(3 * w), w));
  const m = new Mesh(markShared(g), mat);
  m.name = name;
  m.frustumCulled = false;
  return m;
}

export class AaaVfx {
  readonly ribbons = new RibbonPool();
  readonly bolts = new BoltPool();
  private parent: Object3D | null = null;
  private warmed = false;
  readonly stats = { ms: 0 };

  /** Netze in die Szene hängen und die Programme zum Vorwärmen anmelden (einmal) */
  attach(parent: Object3D) {
    if (!this.warmed) {
      this.warmed = true;
      registerWarm(proxy(this.ribbons.mesh.material as ShaderMaterial, [['normal', 3], ['uv', 2], ['aFx', 4], ['aFlow', 4], ['aDim', 2]], 'warm-aaa-ribbon'));
      registerWarm(proxy(this.bolts.mesh.material as ShaderMaterial, [['aSide', 3], ['uv', 2], ['aFx', 4]], 'warm-aaa-bolt'));
    }
    if (this.parent === parent) return;
    this.parent = parent;
    parent.add(this.ribbons.mesh, this.bolts.mesh);
  }

  /** je gezeichnetem Bild (nach den Schiffen): Zeit, Wind, Fahrt, Hochladen */
  update(dt: number, cam: Camera, windX: number, windZ: number, shipSpeed: number) {
    const t0 = performance.now();
    const d = Math.min(0.1, Math.max(0, dt));
    VFX_U.uTime.value = (VFX_U.uTime.value + d) % 3600;
    VFX_U.uWind.value.set(Number.isFinite(windX) ? windX : 0, 0, Number.isFinite(windZ) ? windZ : 0);
    VFX_U.uShipSpeed.value = Number.isFinite(shipSpeed) ? Math.max(0, shipSpeed) : 0;
    this.ribbons.flush();
    this.bolts.flush(d, cam);
    this.stats.ms = performance.now() - t0;
  }

  clear() { this.ribbons.clear(); this.bolts.clear(); }
}

let _aaa: AaaVfx | null = null;
/** der globale Verbund (lebt mit der Seite) */
export function aaaVfx(): AaaVfx { return (_aaa ??= new AaaVfx()); }
export function aaaVfxIfAny(): AaaVfx | null { return _aaa; }
