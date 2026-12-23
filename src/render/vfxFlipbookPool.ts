// 4.9.8c-11 – Globaler Flipbook-Pool: animierte Atlanten (4 × 4 Bilder, `tools/blender/build_vfx_flipbooks.py`) als Kamera-Sprites.
// 4.9.8c-12 – auf den `VfxTurbulentFlipbookShader` umgestellt (`src/vfx/aaaVfxShaders.ts`, eines der drei freigegebenen Programme):
//
// Die Atlanten sind DATEN, keine Bilder: R = Hitze (bzw. Licht/Schatten beim Rauch), G = Dichte, B = Erosions-Schwelle (WebP verlustfrei,
// ohne Farbraum-Umrechnung dekodiert). Der Shader färbt über die 3-Stufen-HDR-Rampe der Palette, überblendet Bild N → N+1 und zerfrisst das
// Teilchen am Lebensende mit glühendem Saum. Zwei Zeichenaufrufe, EIN Programm: Rauch (vormultipliert, mit Licht und Schatten) unten,
// Leuchten (Alpha 0 = additiv) darüber – beide mit derselben Mischung `One, OneMinusSrcAlpha`.
//
// Die fünf Dateien werden beim ersten Bedarf geladen (nie im Vorab-Paket) und zu EINEM Atlas zusammengesetzt (80 Zellen à 256 px,
// 2560 × 2048, ≈ 28 MB VRAM mit Mips). Der Atlas lebt global (außerhalb des Schiffs-Pools) und wird nie freigegeben. Keine Speicher-
// anforderung je Bild.
//
// Update 6.0 (1.4): **zweiter Atlas „Gefecht“** (`BATTLE_IDS`, `tools/blender/build_vfx_battle.py`): Wassersäule, Erdfontäne, Feuerlanze, Schaumring,
// Strudel und die Bodenzeichen. Eigene zwei Netze mit einem ZWEITEN Material desselben Shaders (gleicher Quelltext = gleiches Programm, +0). Neu
// je Teilchen: Lage (`mode`: zur Kamera, liegend am Boden, liegend auf den Wellen, aufrecht mit dem Fuß am Wasser), Seitenverhältnis und Zeitkurve
// (`ease`: die Bilder einer Fontäne liegen am Anfang dichter), Standbilder (`still`) für Zeichen und Lichtrisse.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, DataTexture, DynamicDrawUsage, LinearFilter, LinearMipmapLinearFilter, Mesh, NoColorSpace, RGBAFormat,
  type Camera, type Object3D, type ShaderMaterial,
} from 'three';
import { markShared } from './dispose';
import { registerWarm } from './shaderPool';
import { battleMaterial, flipbookMaterial, VFX_PAL } from '../vfx/aaaVfxShaders';

export type FlipbookId = 'fire_roar' | 'smoke_plume' | 'ghost_wisp' | 'lightning_arc' | 'ember_burst';
export const FLIPBOOK_IDS: readonly FlipbookId[] = ['fire_roar', 'smoke_plume', 'ghost_wisp', 'lightning_arc', 'ember_burst'];

/** Atlas „Gefecht“ (6.0) */
export type BattleId = 'water_column' | 'earth_burst' | 'muzzle_jet' | 'water_ring' | 'foam_whirl' | 'ground_signs';
export const BATTLE_IDS: readonly BattleId[] = ['water_column', 'earth_burst', 'muzzle_jet', 'water_ring', 'foam_whirl', 'ground_signs'];
export type SheetId = FlipbookId | BattleId;

/** Zellen der Bodenzeichen (`ground_signs`): Bänder (0, 1, 2, 3, 11, 13) laufen in u um, v = 0 außen … 1 innen */
export const SIGN = { teeth: 0, runes: 1, fill: 2, front: 3, chevron: 4, crack: 5, scorch: 6, corona: 7, star: 8, shield: 9, ember: 10, shock: 11, cross: 12, heal: 13, frost: 14, shadow: 15 } as const;

/** So weit (m) rückt der runde Fuß stehender Bilder höchstens zur Kamera */
const FOOT_NEAR = 7;
/** Lage eines Teilchens: zur Kamera, liegend am Boden, liegend auf den Wellen, aufrecht (Fuß = Ort) */
export const MODE = { cam: 0, flat: 1, sea: 2, up: 3 } as const;

export const FLIPBOOK = {
  /** Raster je Datei und Zellen des Laufzeit-Atlas */
  grid: 4,
  frames: 16,
  cols: 10,
  rows: 8,
  cell: 256,
  /** Teilchen je Mischung (Vierecke) */
  cap: 900,
  /** Bildrate je Atlas (aus dem Manifest überschrieben) und Schleife */
  fps: { fire_roar: 24, smoke_plume: 16, ghost_wisp: 14, lightning_arc: 20, ember_burst: 24 } as Record<FlipbookId, number>,
  loop: { fire_roar: true, smoke_plume: true, ghost_wisp: true, lightning_arc: true, ember_burst: false } as Record<FlipbookId, boolean>,
  /** Ein- und Ausblenden (Anteil der Lebenszeit) */
  fadeIn: 0.1,
  fadeOut: 0.12,
  /** Standard-Palette je Atlas (`VFX_PAL`) */
  pal: { fire_roar: VFX_PAL.hellfire, smoke_plume: VFX_PAL.smoke, ghost_wisp: VFX_PAL.ghostfire, lightning_arc: VFX_PAL.storm, ember_burst: VFX_PAL.ember } as Record<FlipbookId, number>,
} as const;

/** Kennwerte je Blatt: Atlas, Platz darin, Bildrate, Schleife, Standbild, Palette, Zeitkurve, Höhe ÷ Breite, Fuß (Anteil unter dem Ort), Ein-/Ausblenden */
interface Sheet { set: 0 | 1; i: number; fps: number; loop: boolean; still: boolean; pal: number; ease: number; aspect: number; foot: number; fi: number; fo: number }
const SHEETS = {} as Record<SheetId, Sheet>;
FLIPBOOK_IDS.forEach((id, i) => { SHEETS[id] = { set: 0, i, fps: FLIPBOOK.fps[id], loop: FLIPBOOK.loop[id], still: false, pal: FLIPBOOK.pal[id], ease: 1, aspect: 1, foot: 0, fi: FLIPBOOK.fadeIn, fo: FLIPBOOK.fadeOut }; });
const battle = (id: BattleId, o: Partial<Sheet>) => { SHEETS[id] = { set: 1, i: BATTLE_IDS.indexOf(id), fps: 0, loop: false, still: false, pal: VFX_PAL.water, ease: 1, aspect: 1, foot: 0, fi: 0.015, fo: 0.18, ...o }; };
battle('water_column', { ease: 1.6, aspect: 1.4, foot: 0.156 });
battle('earth_burst', { ease: 1.6, aspect: 0.85, foot: 0.21, pal: VFX_PAL.earth });
battle('muzzle_jet', { pal: VFX_PAL.hellfire, foot: 0.09, fo: 0.25 });
battle('water_ring', { fi: 0.07, fo: 0.35 });
battle('foam_whirl', { loop: true, fps: 12, fi: 0.18, fo: 0.3 });
battle('ground_signs', { still: true, pal: VFX_PAL.hellfire, fi: 0, fo: 0.45 });
export const sheetOf = (id: SheetId): Readonly<Sheet> => SHEETS[id];

/** Raster des Gefechts-Atlas: 6 Blätter × 16 Zellen (3072 × 2048, ≈ 33 MB mit Mips) */
export const BATTLE = { cols: 12, rows: 8, cap: 900 } as const;

/** Mischung eines Teilchens: additiv (leuchtet) oder abdunkelnd (Rauch) */
export type FlipbookBlend = 'add' | 'dark';

/** Zusatzwerte je Ausstoß (wiederverwendbares Objekt, nie neu je Aufruf anlegen) */
export interface FlipbookOpts {
  blend: FlipbookBlend;
  /** Wachstum der Größe über die Lebenszeit (Faktor am Ende) */
  grow: number;
  /** Auftrieb (m/s², nach oben positiv) und Luftwiderstand (1/s) */
  lift: number;
  drag: number;
  /** Drehung (rad) in der Bildebene; bei `stretch` > 0 ignoriert */
  spin: number;
  /** Startbild (0 … 15), −1 = zufällig */
  frame: number;
  /** 4.9.8c-12: Palette (`VFX_PAL`, −1 = Standard des Atlas), Glut des Erosions-Saums, Deckkraft */
  pal: number;
  glow: number;
  alpha: number;
  /** 6.0: Lage (`MODE`), Drehung um die Hochachse (liegend) bzw. Grunddrehung in der Bildebene (rad), Breite ÷ Höhe zusätzlich (1 = Blatt) */
  mode: number;
  yaw: number;
  wide: number;
  /** 6.0: erscheint erst nach so vielen Sekunden (zweiter Ring einer Wassersäule) */
  delay: number;
}
export const flipbookOpts = (): FlipbookOpts => ({ blend: 'add', grow: 1, lift: 0, drag: 0, spin: 0, frame: -1, pal: -1, glow: 1, alpha: 1, mode: 0, yaw: 0, wide: 1, delay: 0 });
/** Ausgangswerte wiederherstellen (ein Objekt für viele Aufrufe) */
export function resetOpts(o: FlipbookOpts): FlipbookOpts {
  o.blend = 'add'; o.grow = 1; o.lift = 0; o.drag = 0; o.spin = 0; o.frame = -1; o.pal = -1; o.glow = 1; o.alpha = 1; o.mode = 0; o.yaw = 0; o.wide = 1; o.delay = 0;
  return o;
}

// Je Teilchen: x y z vx vy vz size r g b life age stretch atlas frame0 grow lift drag spin pal glow alpha | mode yaw wide (6.0)
const PF = 25;
/** zusätzliche Vierecke für Ringe auf den Wellen (je Ring 2 × 2 bis 7 × 7 Felder, damit er sich an die See legt) */
const SEA_QUADS = 480;
/** Felder je Seite eines Rings der Größe `s` (m): höchstens rund 3,5 m je Feld, sonst schneidet die Dünung gerade Kanten in große Schaumflächen */
export const SEA_CELL = 3.5, SEA_GRID_MAX = 7;
export const seaGridOf = (s: number): number => Math.max(2, Math.min(SEA_GRID_MAX, Math.ceil(s / SEA_CELL)));
/** Höhe eines Bogens über den Wellen: große liegen höher (zwischen den Ecken wölbt sich die Dünung), kleine dicht auf dem Wasser – ein Schaumkragen 0,2 m darüber malte sonst über den Fuß der Kiste, die er umspült */
export const seaLiftOf = (s: number, n = seaGridOf(s)): number => Math.min(0.13 + 0.03 * n, 0.02 + 0.015 * s);

class Layer {
  readonly mesh: Mesh;
  readonly geo: BufferGeometry;
  readonly p: Float32Array;
  n = 0;
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly uvB: Float32Array;
  private readonly col: Float32Array;
  private readonly fx: Float32Array;
  readonly cap: number;
  private readonly quads: number;
  private readonly ids: readonly SheetId[];
  private readonly cols: number;
  private readonly rows: number;

  constructor(readonly mat: ShaderMaterial, name: string, order: number, readonly smoke: boolean, readonly set: 0 | 1 = 0) {
    const parts = set ? BATTLE.cap : FLIPBOOK.cap, cap = parts + (set ? SEA_QUADS : 0);
    this.p = new Float32Array(parts * PF);
    this.ids = set ? BATTLE_IDS : FLIPBOOK_IDS;
    this.cols = set ? BATTLE.cols : FLIPBOOK.cols; this.rows = set ? BATTLE.rows : FLIPBOOK.rows;
    this.cap = parts; this.quads = cap;
    const geo = new BufferGeometry();
    this.pos = new Float32Array(cap * 12);
    this.uv = new Float32Array(cap * 8);
    this.uvB = new Float32Array(cap * 8);
    this.col = new Float32Array(cap * 16);
    this.fx = new Float32Array(cap * 16);
    const idx = new Uint16Array(cap * 6);
    for (let i = 0; i < cap; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3; }
    geo.setIndex(new BufferAttribute(idx, 1));
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('uv', new BufferAttribute(this.uv, 2).setUsage(DynamicDrawUsage));
    geo.setAttribute('aUvB', new BufferAttribute(this.uvB, 2).setUsage(DynamicDrawUsage));
    geo.setAttribute('aCol', new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage));
    geo.setAttribute('aFx', new BufferAttribute(this.fx, 4).setUsage(DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    const mesh = new Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.name = name;
    mesh.userData.noOutline = true;
    markShared(geo);
    this.mesh = mesh;
  }

  /** Vierecke für die Kamera schreiben (rx/ry/rz = Kamera-Rechts, ux/uy/uz = Kamera-Oben, fx/fy/fz = Blick) */
  write(rx: number, ry: number, rz: number, ux: number, uy: number, uz: number, fx: number, fy: number, fz: number, ex: number, ey: number, ez: number, sea: SeaHeight | null) {
    const P = this.p, pos = this.pos, uv = this.uv, uvB = this.uvB, n = this.n;
    const F = FLIPBOOK.frames;
    // aufrecht: Mitte zwischen „oben im Bild“ und „oben in der Welt“ (von schräg oben kippt eine Säule nicht flach, bleibt aber lesbar hoch)
    let wx = ux, wy = uy + 1, wz = uz; { const l = Math.hypot(wx, wy, wz) || 1; wx /= l; wy /= l; wz /= l; }
    let qn = 0;
    for (let i = 0; i < n && qn < this.quads; i++) {
      const o = i * PF;
      const x = P[o], y = P[o + 1], z = P[o + 2];
      const life = P[o + 10], age = P[o + 11], k = age / life;
      if (age < 0) continue;
      const at = P[o + 13] | 0, S = SHEETS[this.ids[at]], mode = P[o + 22];
      const s = P[o + 6] * (1 + (P[o + 15] - 1) * (S.still ? Math.sqrt(k) : k));
      // Hüllkurve: einblenden, halten, ausblenden
      const env = Math.min(1, S.fi > 0 ? k / S.fi : 1) * Math.min(1, (1 - k) / S.fo);
      const ca = env * P[o + 21];
      // Bild: Schleife, einmal durch (mit der Zeitkurve des Blatts) oder Standbild; Überblendung zum nächsten Bild (4.9.8c-12)
      const f0 = P[o + 14];
      let ff = S.still ? f0 : S.loop ? (f0 + age * S.fps) % F : Math.min(F - 1.001, (S.ease === 1 ? k : Math.pow(k, 1 / S.ease)) * F);
      if (!(ff >= 0)) ff = 0;
      const fa = ff | 0, mix = S.still ? 0 : ff - fa, fb = S.still ? fa : S.loop ? (fa + 1) % F : Math.min(F - 1, fa + 1);
      const ga = at * F + fa, gb = at * F + fb;
      let hx = s * 0.5 * P[o + 24], hy = s * 0.5 * S.aspect;
      if (mode === MODE.sea || mode === MODE.flat) {
        const c = Math.cos(P[o + 23] + P[o + 18] * age), si = Math.sin(P[o + 23] + P[o + 18] * age);
        const ax = c * hx, az = -si * hx, bx = si * hy, bz = c * hy;
        let N = seaGridOf(s);
        while (N > 2 && this.full(qn + N * N)) N--;
        if (mode === MODE.sea && sea && !this.full(qn + 4)) {
          // N × N Felder, jede Ecke auf der Welle; große Flächen liegen etwas höher (zwischen den Ecken wölbt sich die Dünung)
          const M = N + 1, up = seaLiftOf(s, N), st = 1 / N;
          for (let v = 0; v < M; v++) for (let u = 0; u < M; u++) {
            const U = 2 * u * st - 1, V = 2 * v * st - 1, X = x + ax * U + bx * V, Z = z + az * U + bz * V, g = (v * M + u) * 3;
            GRID[g] = X; GRID[g + 1] = sea(X, Z) + up; GRID[g + 2] = Z;
          }
          for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) {
            const q = qn * 12;
            for (let e = 0; e < 4; e++) {
              const cu = e === 1 || e === 2 ? 1 : 0, cv = e >= 2 ? 1 : 0, g = ((v + cv) * M + u + cu) * 3, w = q + e * 3;
              pos[w] = GRID[g]; pos[w + 1] = GRID[g + 1]; pos[w + 2] = GRID[g + 2];
            }
            this.cell(ga, uv, qn * 8, u * st, v * st, st);
            this.cell(gb, uvB, qn * 8, u * st, v * st, st);
            this.paint(qn, o, ca, mix, k);
            qn++;
          }
          continue;
        }
        const q = qn * 12;
        pos[q] = x - ax - bx; pos[q + 1] = y; pos[q + 2] = z - az - bz;
        pos[q + 3] = x + ax - bx; pos[q + 4] = y; pos[q + 5] = z + az - bz;
        pos[q + 6] = x + ax + bx; pos[q + 7] = y; pos[q + 8] = z + az + bz;
        pos[q + 9] = x - ax + bx; pos[q + 10] = y; pos[q + 11] = z - az + bz;
      } else {
        // Achsen: gestreckt entlang der Bewegung in der Bildebene, sonst gedreht
        let ax: number, ay: number, az: number, bx: number, by: number, bz: number;
        const st = P[o + 12];
        let cx = x, cy = y, cz = z;
        if (mode === MODE.up) {
          // Rechts = Kamera-Rechts, Oben fast senkrecht; der Fuß des Bilds liegt auf dem Ort
          ax = P[o + 23] < 0 ? -rx : rx; ay = 0; az = P[o + 23] < 0 ? -rz : rz; bx = wx; by = wy; bz = wz;
          const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
          const up = hy * (1 - 2 * S.foot); cx += bx * up; cy += by * up; cz += bz * up;
          if (S.foot > 0.12) {
            // Runder Fuß: die Unterkante des Bilds liegt unter Wasser bzw. Boden und würde gerade abgeschnitten. Sie rückt auf ihrem Sehstrahl so weit zur
            // Kamera, bis sie über der Fläche steht – im Bild bleibt sie am selben Fleck, die Oberkante bleibt am Ort (das Bild lehnt sich nach hinten)
            const low = 2 * hy * (S.foot - 0.07) + 0.45, tx = ex - x, ty = ey - y, tz = ez - z, tl = Math.hypot(tx, ty, tz) || 1;
            const near = Math.min(FOOT_NEAR, tl * low / (Math.max(0.5, ty) + low)) / tl;
            cx += tx * near * 0.5; cy += ty * near * 0.5; cz += tz * near * 0.5;
            const q = near * 0.5 / hy; bx -= tx * q; by -= ty * q; bz -= tz * q;
          }
        } else if (st > 0) {
          const vx = P[o + 3], vy = P[o + 4], vz = P[o + 5];
          // Bewegung in die Bildebene projizieren
          const d = vx * fx + vy * fy + vz * fz;
          let px = vx - fx * d, py = vy - fy * d, pz = vz - fz * d;
          const pl = Math.hypot(px, py, pz);
          if (pl > 1e-3) {
            px /= pl; py /= pl; pz /= pl;
            // „oben“ des Bilds = Bewegung, „rechts“ = Kreuz mit der Blickrichtung
            bx = px; by = py; bz = pz;
            ax = py * fz - pz * fy; ay = pz * fx - px * fz; az = px * fy - py * fx;
            if (S.foot > 0) {
              // Strahl mit Fuß (Feuerlanze): beginnt am Ort, von vorn gesehen verkürzt er sich zur Rosette
              const vl = Math.hypot(vx, vy, vz) || 1, seen = Math.max(0.42, pl / vl); hy *= seen;
              const up = hy * (1 - 2 * S.foot); cx += bx * up; cy += by * up; cz += bz * up;
            } else hy *= 1 + st * Math.min(pl, 30) * 0.08;
          } else { ax = rx; ay = ry; az = rz; bx = ux; by = uy; bz = uz; }
        } else {
          const sp = P[o + 23] + P[o + 18] * age, c = Math.cos(sp), si = Math.sin(sp);
          ax = rx * c + ux * si; ay = ry * c + uy * si; az = rz * c + uz * si;
          bx = ux * c - rx * si; by = uy * c - ry * si; bz = uz * c - rz * si;
        }
        const q = qn * 12;
        const Ax = ax * hx, Ay = ay * hx, Az = az * hx, Bx = bx * hy, By = by * hy, Bz = bz * hy;
        pos[q] = cx - Ax - Bx; pos[q + 1] = cy - Ay - By; pos[q + 2] = cz - Az - Bz;
        pos[q + 3] = cx + Ax - Bx; pos[q + 4] = cy + Ay - By; pos[q + 5] = cz + Az - Bz;
        pos[q + 6] = cx + Ax + Bx; pos[q + 7] = cy + Ay + By; pos[q + 8] = cz + Az + Bz;
        pos[q + 9] = cx - Ax + Bx; pos[q + 10] = cy - Ay + By; pos[q + 11] = cz - Az + Bz;
      }
      this.cell(ga, uv, qn * 8, 0, 0, 1);
      this.cell(gb, uvB, qn * 8, 0, 0, 1);
      this.paint(qn, o, ca, mix, k);
      qn++;
    }
    const g = this.geo;
    if (qn > 0) {
      for (const [key, w] of ATTRS) {
        const a = g.attributes[key] as BufferAttribute;
        a.clearUpdateRanges(); a.addUpdateRange(0, qn * w); a.needsUpdate = true;
      }
    }
    g.setDrawRange(0, qn * 6);
    this.mesh.visible = qn > 0;
  }

  private full(q: number): boolean { return q >= this.quads; }

  /** Farbe, Deckkraft und Effektwerte eines Vierecks (4 Ecken) */
  private paint(q: number, o: number, ca: number, mix: number, k: number) {
    const P = this.p, col = this.col, fxa = this.fx, c = q * 16;
    for (let v = 0; v < 4; v++) {
      col[c + v * 4] = P[o + 7]; col[c + v * 4 + 1] = P[o + 8]; col[c + v * 4 + 2] = P[o + 9]; col[c + v * 4 + 3] = ca;
      fxa[c + v * 4] = mix; fxa[c + v * 4 + 1] = k; fxa[c + v * 4 + 2] = P[o + 19]; fxa[c + v * 4 + 3] = this.smoke ? -1 : P[o + 20];
    }
  }

  /** UV einer Atlaszelle (oder eines Teilfelds `du, dv, part`) in ein Viereck schreiben (4 Ecken) */
  private cell(g: number, out: Float32Array, t: number, du: number, dv: number, part: number) {
    const cw = 1 / this.cols, ch = 1 / this.rows, gc = g % this.cols, gr = (g / this.cols) | 0;
    const u0 = (gc + du) * cw, u1 = u0 + cw * part, v0 = 1 - (gr + 1) * ch + dv * ch, v1 = v0 + ch * part;
    out[t] = u0; out[t + 1] = v0; out[t + 2] = u1; out[t + 3] = v0; out[t + 4] = u1; out[t + 5] = v1; out[t + 6] = u0; out[t + 7] = v1;
  }
}

/** Höhe der See (Welle) an einem Ort */
export type SeaHeight = (x: number, z: number) => number;
const GRID = new Float32Array((SEA_GRID_MAX + 1) ** 2 * 3);

const ATTRS = [['position', 12], ['uv', 8], ['aUvB', 8], ['aCol', 16], ['aFx', 16]] as const;

type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

/** Laufzeit-Atlas: Dateien → eine Leinwand (Datenkanäle, ohne Farbraum- und Alpha-Umrechnung) */
async function buildAtlas(base: string, ids: readonly SheetId[], cols: number, rows: number): Promise<CanvasTexture> {
  const C = FLIPBOOK.cell, cv = document.createElement('canvas');
  cv.width = C * cols; cv.height = C * rows;
  const cx = cv.getContext('2d', { alpha: false })!;
  cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  const bitmaps = await Promise.all(ids.map(async (id) => {
    const r = await fetch(`${base}assets/vfx/vfx_flipbook_${id}.webp`);
    if (!r.ok) throw new Error(`Flipbook ${id}: ${r.status}`);
    return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  }));
  bitmaps.forEach((bm, a) => {
    const src = bm.width / FLIPBOOK.grid;
    for (let f = 0; f < FLIPBOOK.frames; f++) {
      const g = a * FLIPBOOK.frames + f;
      cx.drawImage(bm, (f % FLIPBOOK.grid) * src, ((f / FLIPBOOK.grid) | 0) * src, src, src, (g % cols) * C, ((g / cols) | 0) * C, C, C);
    }
    bm.close();
  });
  const tex = new CanvasTexture(cv);
  tex.colorSpace = NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  tex.userData.staticCanvas = true;
  return markShared(tex);
}

/**
 * Der Pool: `spawn` legt ein Teilchen an (nichts Neues), `update(dt, cam)` je gezeichnetem Bild bewegt, altert und schreibt die Vierecke.
 * Bevor der Atlas geladen ist, verwirft `spawn` still (und stößt das Laden an).
 */
/** Ersatz bei fehlendem Gefechts-Atlas: 1 × 1 weiß */
function whiteAtlas(): DataTexture { const t = markShared(new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat)); t.needsUpdate = true; return t; }

export class VfxFlipbookPool {
  readonly add: Layer;
  readonly dark: Layer;
  /** 6.0: Gefechts-Atlas (Leuchten, Abdunkeln) – eigenes Material, gleiches Programm */
  readonly addB: Layer;
  readonly darkB: Layer;
  private readonly states: [LoadState, LoadState] = ['idle', 'idle'];
  private get state(): LoadState { return this.states[0]; }
  private set state(v: LoadState) { this.states[0] = v; }
  /** Wellenhöhe (setzt die Seewelt): Ringe und Strudel legen sich an die See */
  sea: SeaHeight | null = null;
  private parent: Object3D | null = null;
  private warm = false;
  private seed = 0x2545f491;
  /** Prüfungen: ausgestoßene Teilchen je Atlas, Laufzeit des letzten `update` (ms) */
  readonly stats = { spawned: [0, 0, 0, 0, 0], battle: [0, 0, 0, 0, 0, 0], dropped: 0, ms: 0, alive: 0 };

  constructor(private readonly base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') {
    // ein Material, ein Programm für beide Schichten (Rauch unterscheidet sich nur über `aFx.w` < 0)
    const m = flipbookMaterial();
    this.add = new Layer(m, 'fx-flipbook-add', 11, false);
    this.dark = new Layer(m, 'fx-flipbook-dark', 10, true);
    const b = battleMaterial();
    this.addB = new Layer(b, 'fx-battle-add', 11, false, 1);
    this.darkB = new Layer(b, 'fx-battle-dark', 10, true, 1);
  }

  get ready(): boolean { return this.state === 'ready'; }
  get loadState(): LoadState { return this.state; }
  /** Gefechts-Atlas bereit */
  get battleReady(): boolean { return this.states[1] === 'ready'; }
  /** Bodenzeichen dürfen zeichnen: Atlas bereit – oder endgültig ausgefallen (dann als schlichte helle Bänder: eine Warnung darf nie unsichtbar sein) */
  get battleShown(): boolean { return this.states[1] === 'ready' || this.states[1] === 'failed'; }

  /** Netze in die Szene hängen (einmal) und das Laden anstoßen */
  attach(parent: Object3D) {
    if (!this.warm) {
      // Vorwärmen: Stellvertreter mit allen Attributen (die Schichten sind bis zum ersten Teilchen unsichtbar)
      this.warm = true;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
      for (const [k, w] of [['uv', 2], ['aUvB', 2], ['aCol', 4], ['aFx', 4]] as const) g.setAttribute(k, new BufferAttribute(new Float32Array(3 * w), w));
      const px = new Mesh(markShared(g), this.add.mat);
      px.name = 'warm-aaa-flipbook'; px.frustumCulled = false;
      registerWarm(px);
    }
    if (this.parent === parent) return;
    this.parent = parent;
    parent.add(this.dark.mesh, this.add.mesh, this.darkB.mesh, this.addB.mesh);
  }

  /** Atlas laden (einmal; Fehler lassen den Pool still) */
  ensure() { this.load(0); }
  /** Gefechts-Atlas laden (Seewelt nach dem Hauptmenü, sonst beim ersten Ausstoß) */
  ensureBattle(): Promise<void> { this.load(1); return this.battleP; }
  private battleP: Promise<void> = Promise.resolve();

  private load(set: 0 | 1) {
    if (this.states[set] !== 'idle' || typeof document === 'undefined') return;
    this.states[set] = 'loading';
    const p = buildAtlas(this.base, set ? BATTLE_IDS : FLIPBOOK_IDS, set ? BATTLE.cols : FLIPBOOK.cols, set ? BATTLE.rows : FLIPBOOK.rows).then((tex) => {
      // nur die Textur wechselt (Uniform), das Programm bleibt
      (set ? this.addB : this.add).mat.uniforms.uAtlas.value = tex;
      this.states[set] = 'ready';
    }, () => { this.states[set] = 'failed'; if (set) this.addB.mat.uniforms.uAtlas.value = whiteAtlas(); });
    if (set) this.battleP = p;
  }

  private rnd(): number { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }

  /** Ein Teilchen: Lage/Geschwindigkeit (m, m/s Welt), Größe (m), Farbfaktor auf die Rampe (linear, 1 = Palette), Lebenszeit (s), Streckung entlang der Bahn */
  spawn(atlas: SheetId, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, r: number, g: number, b: number,
    life: number, stretch = 0, o?: FlipbookOpts): boolean {
    const S = SHEETS[atlas];
    if (this.states[S.set] !== 'ready') { this.load(S.set); this.stats.dropped++; return false; }
    const dk = !!o && o.blend === 'dark', L = S.set ? (dk ? this.darkB : this.addB) : dk ? this.dark : this.add;
    if (L.n >= L.cap) { this.stats.dropped++; return false; }
    const a = S.i;
    const P = L.p, q = L.n++ * PF;
    P[q] = x; P[q + 1] = y; P[q + 2] = z; P[q + 3] = vx; P[q + 4] = vy; P[q + 5] = vz; P[q + 6] = size;
    P[q + 7] = r; P[q + 8] = g; P[q + 9] = b; P[q + 10] = Math.max(0.05, life); P[q + 11] = o ? -o.delay : 0; P[q + 12] = stretch; P[q + 13] = a;
    P[q + 14] = o && o.frame >= 0 ? o.frame : (this.rnd() * FLIPBOOK.frames) | 0;
    P[q + 15] = o ? o.grow : 1; P[q + 16] = o ? o.lift : 0; P[q + 17] = o ? o.drag : 0; P[q + 18] = o ? o.spin : 0;
    P[q + 19] = o && o.pal >= 0 ? o.pal : S.pal; P[q + 20] = o ? o.glow : 1; P[q + 21] = o ? o.alpha : 1;
    P[q + 22] = o ? o.mode : 0; P[q + 23] = o ? o.yaw : 0; P[q + 24] = o ? o.wide : 1;
    if (S.set) this.stats.battle[a]++; else this.stats.spawned[a]++;
    return true;
  }

  private step(L: Layer, dt: number) {
    const P = L.p;
    let n = L.n;
    for (let i = 0; i < n;) {
      const o = i * PF;
      P[o + 11] += dt;
      if (P[o + 11] >= P[o + 10]) {
        n--;
        if (i !== n) P.copyWithin(o, n * PF, n * PF + PF);
        continue;
      }
      if (P[o + 11] < 0) { i++; continue; }
      const dr = Math.exp(-P[o + 17] * dt);
      P[o + 3] *= dr; P[o + 5] *= dr; P[o + 4] = P[o + 4] * dr + P[o + 16] * dt;
      P[o] += P[o + 3] * dt; P[o + 1] += P[o + 4] * dt; P[o + 2] += P[o + 5] * dt;
      i++;
    }
    L.n = n;
  }

  /** je gezeichnetem Bild (Echtzeit) */
  update(dt: number, cam: Camera) {
    const t0 = performance.now();
    const d = Math.min(0.1, Math.max(0, dt));
    this.step(this.add, d);
    this.step(this.dark, d);
    this.step(this.addB, d);
    this.step(this.darkB, d);
    const e = cam.matrixWorld.elements;
    // Kamera-Achsen: rechts = Spalte 0, oben = Spalte 1, Blick = −Spalte 2
    for (let i = 0; i < 4; i++) {
      const L = i === 0 ? this.add : i === 1 ? this.dark : i === 2 ? this.addB : this.darkB;
      if (L.n > 0 || L.mesh.visible) L.write(e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10], e[12], e[13], e[14], this.sea);
    }
    this.stats.alive = this.add.n + this.dark.n + this.addB.n + this.darkB.n;
    this.stats.ms = performance.now() - t0;
  }

  /** alles verwerfen (Szenenwechsel) */
  clear() { for (const L of [this.add, this.dark, this.addB, this.darkB]) { L.n = 0; L.mesh.visible = false; } }
}

let pool: VfxFlipbookPool | null = null;
/** der globale Pool (lebt mit der Seite) */
export function flipbooks(): VfxFlipbookPool { return (pool ??= new VfxFlipbookPool()); }
/** nur für Tests: vorhandenen Pool lesen, ohne einen anzulegen */
export function flipbooksIfAny(): VfxFlipbookPool | null { return pool; }
