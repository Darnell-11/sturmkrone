// 4.9.8c-11 – Globaler Flipbook-Pool: animierte Blender-Atlanten (4 × 4 Bilder, `tools/blender/build_vfx_flipbooks.py`) als Kamera-Sprites.
//
// Zwei Zeichenaufrufe für alles: ein additives Netz (Feuer, Geist, Blitz, Funken) und ein abdunkelndes Netz (Rauch). Jedes Netz ist ein
// `InstancedMesh` mit genau EINER Instanz (Einheitsmatrix, weiße Instanzfarbe), dessen Geometrie die Teilchen als Vierecke trägt (Lage, UV
// der Atlaszelle, Eckpunktfarbe mit 3 Kanälen) – Material und Attribute entsprechen den Instanz-Effekten (`fx-hitstar`): dasselbe
// Programm, +0 Shader-Programme. Mischung über `CustomBlending` (kein Programm-Merkmal): additiv `One/One`, Rauch `Zero/OneMinusSrcColor`
// (dunkelt um die Dichte ab, Ausblenden über die Farbe gegen Schwarz – das ist bei beiden Mischungen „unsichtbar“).
//
// Die fünf Atlanten (je 1024² WebP mit sauberem Alpha) werden beim ersten Bedarf geladen (nie im Vorab-Paket) und auf einer Leinwand über
// Schwarz zu EINEM Atlas zusammengesetzt (80 Zellen à 192 px, 1920 × 1536 = 15,7 MB VRAM mit Mips): vormultipliert, damit beide Mischungen
// ohne Alpha auskommen. Der Atlas lebt global (außerhalb des Schiffs-Pools) und wird nie freigegeben. Keine Speicheranforderung je Bild.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshBasicMaterial, OneFactor, OneMinusSrcColorFactor, SRGBColorSpace, ZeroFactor,
  AddEquation, type Camera, type Object3D,
} from 'three';
import { markShared } from './dispose';
import { singlePass } from './shaderPool';

export type FlipbookId = 'fire_roar' | 'smoke_plume' | 'ghost_wisp' | 'lightning_arc' | 'ember_burst';
export const FLIPBOOK_IDS: readonly FlipbookId[] = ['fire_roar', 'smoke_plume', 'ghost_wisp', 'lightning_arc', 'ember_burst'];

export const FLIPBOOK = {
  /** Raster je Datei und Zellen des Laufzeit-Atlas */
  grid: 4,
  frames: 16,
  cols: 10,
  rows: 8,
  cell: 192,
  /** Teilchen je Mischung (Vierecke) */
  cap: 900,
  /** Bildrate je Atlas (aus dem Manifest überschrieben) und Schleife */
  fps: { fire_roar: 24, smoke_plume: 16, ghost_wisp: 14, lightning_arc: 20, ember_burst: 24 } as Record<FlipbookId, number>,
  loop: { fire_roar: true, smoke_plume: true, ghost_wisp: true, lightning_arc: true, ember_burst: false } as Record<FlipbookId, boolean>,
  /** Ein- und Ausblenden (Anteil der Lebenszeit) */
  fadeIn: 0.12,
  fadeOut: 0.35,
} as const;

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
}
export const flipbookOpts = (): FlipbookOpts => ({ blend: 'add', grow: 1, lift: 0, drag: 0, spin: 0, frame: -1 });

// Je Teilchen: x y z vx vy vz size r g b life age stretch atlas frame0 grow lift drag spin
const PF = 19;
const _m = new Matrix4();

class Layer {
  readonly mesh: InstancedMesh;
  readonly geo: BufferGeometry;
  readonly p: Float32Array;
  n = 0;
  private readonly pos: Float32Array;
  private readonly uv: Float32Array;
  private readonly col: Float32Array;

  constructor(readonly mat: MeshBasicMaterial, name: string, order: number) {
    const cap = FLIPBOOK.cap;
    this.p = new Float32Array(cap * PF);
    const geo = new BufferGeometry();
    this.pos = new Float32Array(cap * 12);
    this.uv = new Float32Array(cap * 8);
    this.col = new Float32Array(cap * 12);
    const idx = new Uint16Array(cap * 6);
    for (let i = 0; i < cap; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3; }
    geo.setIndex(new BufferAttribute(idx, 1));
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    geo.setAttribute('uv', new BufferAttribute(this.uv, 2).setUsage(DynamicDrawUsage));
    geo.setAttribute('color', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    this.geo = geo;
    const mesh = new InstancedMesh(geo, mat, 1);
    mesh.setMatrixAt(0, _m.identity());
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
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

  /** Vierecke für die Kamera schreiben (rx/ry/rz = Kamera-Rechts, ux/uy/uz = Kamera-Oben) */
  write(rx: number, ry: number, rz: number, ux: number, uy: number, uz: number, fx: number, fy: number, fz: number) {
    const P = this.p, pos = this.pos, uv = this.uv, col = this.col, n = this.n;
    const cw = 1 / FLIPBOOK.cols, ch = 1 / FLIPBOOK.rows;
    for (let i = 0; i < n; i++) {
      const o = i * PF;
      const x = P[o], y = P[o + 1], z = P[o + 2];
      const life = P[o + 10], age = P[o + 11], k = age / life;
      const s = P[o + 6] * (1 + (P[o + 15] - 1) * k);
      // Hüllkurve: einblenden, halten, ausblenden
      const env = Math.min(1, k / FLIPBOOK.fadeIn) * Math.min(1, (1 - k) / FLIPBOOK.fadeOut);
      const cr = P[o + 7] * env, cg = P[o + 8] * env, cb = P[o + 9] * env;
      // Achsen: gestreckt entlang der Bewegung in der Bildebene, sonst gedreht
      let ax: number, ay: number, az: number, bx: number, by: number, bz: number;
      const st = P[o + 12];
      let hx = s * 0.5, hy = s * 0.5;
      if (st > 0) {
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
          hy *= 1 + st * Math.min(pl, 30) * 0.08;
        } else { ax = rx; ay = ry; az = rz; bx = ux; by = uy; bz = uz; }
      } else {
        const sp = P[o + 18] * age, c = Math.cos(sp), si = Math.sin(sp);
        ax = rx * c + ux * si; ay = ry * c + uy * si; az = rz * c + uz * si;
        bx = ux * c - rx * si; by = uy * c - ry * si; bz = uz * c - rz * si;
      }
      const q = i * 12;
      const Ax = ax * hx, Ay = ay * hx, Az = az * hx, Bx = bx * hy, By = by * hy, Bz = bz * hy;
      pos[q] = x - Ax - Bx; pos[q + 1] = y - Ay - By; pos[q + 2] = z - Az - Bz;
      pos[q + 3] = x + Ax - Bx; pos[q + 4] = y + Ay - By; pos[q + 5] = z + Az - Bz;
      pos[q + 6] = x + Ax + Bx; pos[q + 7] = y + Ay + By; pos[q + 8] = z + Az + Bz;
      pos[q + 9] = x - Ax + Bx; pos[q + 10] = y - Ay + By; pos[q + 11] = z - Az + Bz;
      for (let v = 0; v < 4; v++) { col[q + v * 3] = cr; col[q + v * 3 + 1] = cg; col[q + v * 3 + 2] = cb; }
      // Bild: Schleife oder einmal durch
      const at = P[o + 13] | 0, f0 = P[o + 14];
      const id = FLIPBOOK_IDS[at];
      const fr = FLIPBOOK.loop[id] ? ((f0 + age * FLIPBOOK.fps[id]) | 0) % FLIPBOOK.frames : Math.min(FLIPBOOK.frames - 1, (k * FLIPBOOK.frames) | 0);
      const g = at * FLIPBOOK.frames + fr, gc = g % FLIPBOOK.cols, gr = (g / FLIPBOOK.cols) | 0;
      const u0 = gc * cw, u1 = u0 + cw, v1 = 1 - gr * ch, v0 = v1 - ch;
      const t = i * 8;
      uv[t] = u0; uv[t + 1] = v0; uv[t + 2] = u1; uv[t + 3] = v0; uv[t + 4] = u1; uv[t + 5] = v1; uv[t + 6] = u0; uv[t + 7] = v1;
    }
    const g = this.geo;
    const pa = g.attributes.position as BufferAttribute, ua = g.attributes.uv as BufferAttribute, ca = g.attributes.color as BufferAttribute;
    if (n > 0) {
      pa.clearUpdateRanges(); pa.addUpdateRange(0, n * 12); pa.needsUpdate = true;
      ua.clearUpdateRanges(); ua.addUpdateRange(0, n * 8); ua.needsUpdate = true;
      ca.clearUpdateRanges(); ca.addUpdateRange(0, n * 12); ca.needsUpdate = true;
    }
    g.setDrawRange(0, n * 6);
    this.mesh.visible = n > 0;
  }
}

type LoadState = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * Platzhalter bis zum Atlas: 1 × 1 Schwarz (additiv unsichtbar, beim Rauch keine Abdunkelung). Ohne ihn übersetzte das Vorwärmen eine eigene
 * Variante ohne Textur (+1 Programm, gemessen 4.9.8c-11); mit ihm teilt der Pool von Anfang an das Programm der Instanz-Effekte.
 */
let _blank: DataTexture | null = null;
function blankMap(): DataTexture {
  if (_blank) return _blank;
  const t = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return (_blank = markShared(t));
}

/** Laufzeit-Atlas: 5 Dateien → eine Leinwand (vormultipliert über Schwarz) */
async function buildAtlas(base: string): Promise<CanvasTexture> {
  const C = FLIPBOOK.cell, cv = document.createElement('canvas');
  cv.width = C * FLIPBOOK.cols; cv.height = C * FLIPBOOK.rows;
  const cx = cv.getContext('2d', { alpha: false })!;
  cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
  const bitmaps = await Promise.all(FLIPBOOK_IDS.map(async (id) => {
    const r = await fetch(`${base}assets/vfx/vfx_flipbook_${id}.webp`);
    if (!r.ok) throw new Error(`Flipbook ${id}: ${r.status}`);
    return createImageBitmap(await r.blob(), { premultiplyAlpha: 'none' });
  }));
  bitmaps.forEach((bm, a) => {
    const src = bm.width / FLIPBOOK.grid;
    for (let f = 0; f < FLIPBOOK.frames; f++) {
      const g = a * FLIPBOOK.frames + f;
      cx.drawImage(bm, (f % FLIPBOOK.grid) * src, ((f / FLIPBOOK.grid) | 0) * src, src, src, (g % FLIPBOOK.cols) * C, ((g / FLIPBOOK.cols) | 0) * C, C, C);
    }
    bm.close();
  });
  const tex = new CanvasTexture(cv);
  tex.colorSpace = SRGBColorSpace;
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
export class VfxFlipbookPool {
  readonly add: Layer;
  readonly dark: Layer;
  private state: LoadState = 'idle';
  private parent: Object3D | null = null;
  private seed = 0x2545f491;
  /** Prüfungen: ausgestoßene Teilchen je Atlas, Laufzeit des letzten `update` (ms) */
  readonly stats = { spawned: [0, 0, 0, 0, 0], dropped: 0, ms: 0, alive: 0 };

  constructor(private readonly base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/') {
    const mk = (src: typeof OneFactor | typeof ZeroFactor, dst: typeof OneFactor | typeof OneMinusSrcColorFactor) => {
      const m = new MeshBasicMaterial({ map: blankMap(), vertexColors: true, side: DoubleSide, fog: false, transparent: true, depthWrite: false, blending: CustomBlending });
      m.blendEquation = AddEquation; m.blendSrc = src; m.blendDst = dst;
      return singlePass(markShared(m));
    };
    this.add = new Layer(mk(OneFactor, OneFactor), 'fx-flipbook-add', 11);
    this.dark = new Layer(mk(ZeroFactor, OneMinusSrcColorFactor), 'fx-flipbook-dark', 10);
  }

  get ready(): boolean { return this.state === 'ready'; }
  get loadState(): LoadState { return this.state; }

  /** Netze in die Szene hängen (einmal) und das Laden anstoßen */
  attach(parent: Object3D) {
    if (this.parent === parent) return;
    this.parent = parent;
    parent.add(this.dark.mesh, this.add.mesh);
  }

  /** Atlas laden (einmal; Fehler lassen den Pool still) */
  ensure() {
    if (this.state !== 'idle' || typeof document === 'undefined') return;
    this.state = 'loading';
    buildAtlas(this.base).then((tex) => {
      // gleiche Programm-Merkmale wie der Platzhalter: kein `needsUpdate` nötig, nur die Textur wechselt
      this.add.mat.map = tex; this.dark.mat.map = tex;
      this.state = 'ready';
    }, () => { this.state = 'failed'; });
  }

  private rnd(): number { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }

  /** Ein Teilchen: Lage/Geschwindigkeit (m, m/s Welt), Größe (m), Farbe (linear, > 1 = Leuchten), Lebenszeit (s), Streckung entlang der Bahn */
  spawn(atlas: FlipbookId, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, r: number, g: number, b: number,
    life: number, stretch = 0, o?: FlipbookOpts): boolean {
    if (this.state !== 'ready') { this.ensure(); this.stats.dropped++; return false; }
    const L = o && o.blend === 'dark' ? this.dark : this.add;
    if (L.n >= FLIPBOOK.cap) { this.stats.dropped++; return false; }
    const a = FLIPBOOK_IDS.indexOf(atlas);
    const P = L.p, q = L.n++ * PF;
    P[q] = x; P[q + 1] = y; P[q + 2] = z; P[q + 3] = vx; P[q + 4] = vy; P[q + 5] = vz; P[q + 6] = size;
    P[q + 7] = r; P[q + 8] = g; P[q + 9] = b; P[q + 10] = Math.max(0.05, life); P[q + 11] = 0; P[q + 12] = stretch; P[q + 13] = a;
    P[q + 14] = o && o.frame >= 0 ? o.frame : (this.rnd() * FLIPBOOK.frames) | 0;
    P[q + 15] = o ? o.grow : 1; P[q + 16] = o ? o.lift : 0; P[q + 17] = o ? o.drag : 0; P[q + 18] = o ? o.spin : 0;
    this.stats.spawned[a]++;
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
    const e = cam.matrixWorld.elements;
    // Kamera-Achsen: rechts = Spalte 0, oben = Spalte 1, Blick = −Spalte 2
    this.add.write(e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10]);
    this.dark.write(e[0], e[1], e[2], e[4], e[5], e[6], -e[8], -e[9], -e[10]);
    this.stats.alive = this.add.n + this.dark.n;
    this.stats.ms = performance.now() - t0;
  }

  /** alles verwerfen (Szenenwechsel) */
  clear() { this.add.n = 0; this.dark.n = 0; this.add.mesh.visible = false; this.dark.mesh.visible = false; }
}

let pool: VfxFlipbookPool | null = null;
/** der globale Pool (lebt mit der Seite) */
export function flipbooks(): VfxFlipbookPool { return (pool ??= new VfxFlipbookPool()); }
/** nur für Tests: vorhandenen Pool lesen, ohne einen anzulegen */
export function flipbooksIfAny(): VfxFlipbookPool | null { return pool; }
