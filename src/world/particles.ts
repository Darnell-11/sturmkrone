import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  type Scene,
  type Texture,
} from 'three';
import { markShared } from '../render/dispose';
import { fogMaterial, withNormal } from '../render/fxUber';
import { FOG_PART } from '../render/fxShaderParts';
import { loadVfxTexture } from '../render/vfxTex';

const BASE_MAX = 1600;

let shapeTexture: CanvasTexture | null = null;
/**
 * Update 6.0 (1.4): Platzhalter, bis `particle_atlas.webp` da ist (2 × 2: Glutstrich, Tropfen-Traube, Staubflocke, Splitter; gerechnet von
 * `tools/blender/build_vfx_battle.py`). Der runde Punkt, aus dem früher Gischt, Funken und Staub bestanden, ist damit weg.
 */
function shapes(): CanvasTexture {
  if (shapeTexture) return shapeTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blot = (x: number, y: number, rx: number, ry: number, a: number) => {
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(235,235,235,${a})`); gr.addColorStop(1, 'rgba(235,235,235,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
  };
  blot(32, 22, 9, 16, 1); blot(31, 40, 4, 20, 0.8);
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, d = rnd() * 22, r = 1 + rnd() * 3; blot(96 + Math.cos(a) * d, 32 + Math.sin(a) * d, r, r * 1.8, 0.95); }
  for (let i = 0; i < 12; i++) { const a = rnd() * 6.283, d = rnd() * 14; blot(32 + Math.cos(a) * d, 96 + Math.sin(a) * d, 7 + rnd() * 6, 6 + rnd() * 5, 0.5); }
  for (let i = 0; i < 12; i++) { const a = rnd() * 6.283, d = rnd() * 18, L = 4 + rnd() * 9; g.save(); g.translate(96 + Math.cos(a) * d, 96 + Math.sin(a) * d); g.rotate(rnd() * 3.1); g.fillStyle = 'rgba(215,215,215,1)'; g.beginPath(); g.moveTo(-L, 0); g.lineTo(0, 1.6); g.lineTo(L, 0); g.lineTo(0, -1.6); g.fill(); g.restore(); }
  return (shapeTexture = markShared(new CanvasTexture(c)));
}

/** alle Teilchensysteme teilen das gerechnete Bild (einmal geladen) */
const waiting: ((t: Texture) => void)[] = [];
let atlas: Texture | null = null;
function useAtlas(use: (t: Texture) => void) {
  if (atlas) { use(atlas); return; }
  if (waiting.push(use) === 1) loadVfxTexture('particle_atlas.webp', (t) => { atlas = t; for (const f of waiting.splice(0)) f(t); });
}

/*
 * Die Grafikkarte rechnet jedes Teilchen selbst: aus Startpunkt, Startgeschwindigkeit, Startzeit, Lebensdauer
 * und Schwerkraft ergibt sich die Position zu jedem Zeitpunkt geschlossen (Luftwiderstand 0,25^t waagrecht).
 * Der Prozessor schreibt nur beim Ausstoßen die Startwerte der neuen Teilchen – keine Schleife pro Bild.
 */
// 4.9.6a: der Partikel-Shader ist ein Teil des gebündelten Effekt-Shaders mit Nebel (`render/fxShaderParts.ts`); additiv/Staub über `uAdd`

export interface EmitOpts { speed: number; up: number; life: number; color: Color; gravity?: number; spread?: number;
  /** Größenfaktor (Tröpfchen < 1) und zusätzliche Anfangsgeschwindigkeit, z. B. seitlich vom Rumpf weg */
  size?: number; vx?: number; vz?: number;
  /** Farbe trägt das Umgebungslicht schon (kein `tint`) */
  lit?: boolean }

/** Wiederverwendete Angaben für `ParticleSystem.light` */
const LIGHT: EmitOpts = { speed: 0, up: 0, life: 1, color: new Color(), gravity: 0, spread: 0, size: -1, lit: true };

/**
 * GPU-instanziertes Partikelsystem (Gischt, Funken, Staub, Trefferfunken, Magie).
 * Jedes Teilchen altert sichtbar: Funken (additiv) schrumpfen und verglühen,
 * Staub und Gischt quellen auf und werden durchsichtig.
 */
export class ParticleSystem {
  readonly mesh: Mesh;
  private geo: InstancedBufferGeometry;
  private p0: InstancedBufferAttribute;
  private v0: InstancedBufferAttribute;
  private tt: InstancedBufferAttribute;
  private col: InstancedBufferAttribute;
  private mat: ShaderMaterial;
  private next = 0;
  private max: number;
  private time = 0;
  private dirtyFrom = -1;
  private dirtyTo = -1;
  private wrapped = false;
  scale = 1;
  /** Umgebungslicht für unbeleuchtete Farben (Gischt: Tag weiß, Mondnacht blaugrau; `world/seaGlowLive.ts` schreibt es je Bild), `null` = aus */
  tint: Color | null = null;
  /** Leuchtende See: ein Teil der Tropfen fliegt als Lichttropfen im additiven Pool (`lit`), `litK` 0 … 1 (schreibt `world/seaGlowLive.ts` je Bild) */
  lit: ParticleSystem | null = null;
  litK = 0;

  constructor(scene: Scene, additive = false, size = 0.7, kind: 'nass' | 'trocken' = 'trocken') {
    const M = this.max = BASE_MAX;
    const base = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const mk = (n: number) => { const a = new InstancedBufferAttribute(new Float32Array(M * n), n); a.setUsage(35048 /* DynamicDrawUsage */); return a; };
    this.p0 = mk(3); this.v0 = mk(3); this.tt = mk(4); this.col = mk(3);
    // noch nie ausgestoßene Plätze gelten als längst vergangen
    const T = this.tt.array as Float32Array;
    for (let i = 0; i < M; i++) T[i * 4] = -1e6;
    geo.setAttribute('iP0', this.p0);
    geo.setAttribute('iV0', this.v0);
    geo.setAttribute('iT', this.tt);
    geo.setAttribute('iCol', this.col);
    geo.instanceCount = 0;
    this.geo = geo;
    // Größenkurve wie bisher: Funken schrumpfen, Staub quillt auf (Punktgröße → Weltgröße umgerechnet) – im Shader über `uAdd`
    withNormal(geo);
    this.mat = fogMaterial(FOG_PART.particle, { uTime: { value: 0 }, uSize: { value: size * 0.55 }, uMap: { value: null }, uAdd: { value: additive ? 1 : 0 }, uKind: { value: kind === 'nass' ? 0 : 1 } }, {
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.mat.uniforms.uMap.value = shapes();
    useAtlas((t) => { this.mat.uniforms.uMap.value = t; });
    this.mesh = new Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 8 : 6;
    this.mesh.userData.noOutline = true;
    this.mesh.layers.set(1); // nicht im Planar-Spiegelbild des Meeres (NO_MIRROR_LAYER)
    scene.add(this.mesh);
  }

  emit(count: number, x: number, y: number, z: number, opts: EmitOpts) {
    let n = Math.max(1, Math.round(count * this.scale));
    if (this.lit && this.litK > 0.04 && !opts.lit) {
      const L = this.lit, k = this.litK, big = Math.min(1.6, 0.45 + 1.5 * (opts.size ?? 1)), sd = opts.spread ?? 0.3;
      for (let i = Math.round(n * (1 + 1.6 * k)); i > 0; i--) {
        const a = Math.random() * Math.PI * 2, s = opts.speed * (0.4 + Math.random() * 0.8), r = Math.random(), q = r * r * r;
        L.light(x + (Math.random() - 0.5) * sd, y, z + (Math.random() - 0.5) * sd, Math.cos(a) * s + (opts.vx ?? 0) * (0.5 + Math.random()), opts.up * (0.45 + Math.random() * 0.8), Math.sin(a) * s + (opts.vz ?? 0) * (0.5 + Math.random()),
          (0.24 + 0.95 * q) * big, opts.life * (0.7 + Math.random() * 0.7), k * (0.35 + 0.6 * Math.random()), opts.gravity ?? 14);
      }
      n = Math.round(n * (1 - k));
      if (n < 1) return;
    }
    const limit = Math.max(1, Math.round(this.max * Math.min(1, this.scale)));
    const P = this.p0.array as Float32Array, V = this.v0.array as Float32Array, T = this.tt.array as Float32Array, C = this.col.array as Float32Array;
    const sp = opts.spread ?? 0.3, tn = opts.lit ? null : this.tint, cr = opts.color.r * (tn ? tn.r : 1), cg = opts.color.g * (tn ? tn.g : 1), cb = opts.color.b * (tn ? tn.b : 1);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % limit;
      if (this.next === 0) this.wrapped = true;
      const a = Math.random() * Math.PI * 2;
      const s = opts.speed * (0.4 + Math.random() * 0.6);
      P[i * 3] = x + (Math.random() - 0.5) * sp;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z + (Math.random() - 0.5) * sp;
      V[i * 3] = Math.cos(a) * s + (opts.vx ?? 0) * (0.6 + Math.random() * 0.8);
      V[i * 3 + 1] = opts.up * (0.6 + Math.random() * 0.6);
      V[i * 3 + 2] = Math.sin(a) * s + (opts.vz ?? 0) * (0.6 + Math.random() * 0.8);
      T[i * 4] = this.time;
      T[i * 4 + 1] = opts.life * (0.6 + Math.random() * 0.6);
      T[i * 4 + 2] = opts.gravity ?? 14;
      T[i * 4 + 3] = opts.size ?? 0;
      C[i * 3] = cr; C[i * 3 + 1] = cg; C[i * 3 + 2] = cb;
      if (this.dirtyFrom < 0 || i < this.dirtyFrom) this.dirtyFrom = i;
      if (i > this.dirtyTo) this.dirtyTo = i;
      if (i + 1 > this.geo.instanceCount) this.geo.instanceCount = i + 1;
    }
  }

  /**
   * 6.0: ein runder Lichttropfen der Leuchtenden See (nur im additiven Pool): genau an diesem Ort und mit dieser Geschwindigkeit, `size` 1 ≈ 18 cm samt
   * Hof, `k` = Helligkeit 0 … 1 auf der Farbbahn Saphir → Cyan → Weiß-Cyan. Bei gedrosselten Teilchen (Grafikstufe) entstehen entsprechend weniger.
   */
  light(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, k: number, fall: number) {
    if (k <= 0.02 || (this.scale < 1 && Math.random() > this.scale)) return;
    const n0 = this.next, b = Math.min(1, k), T = this.tt.array as Float32Array, V = this.v0.array as Float32Array;
    LIGHT.color.setRGB(0.02 + 0.3 * b * b * b, 0.1 + 0.95 * b * b, 0.3 + 0.85 * b); LIGHT.size = -size;
    this.emit(1, x, y, z, LIGHT);
    V[n0 * 3] = vx; V[n0 * 3 + 1] = vy; V[n0 * 3 + 2] = vz; T[n0 * 4 + 1] = life; T[n0 * 4 + 2] = fall;
  }

  /** Fester Logikschritt: nur die Uhr läuft, den Rest rechnet die Grafikkarte */
  update(dt: number) {
    this.time += dt;
    this.mat.uniforms.uTime.value = this.time;
    if (this.dirtyFrom < 0) return;
    // nur die neu beschriebenen Plätze hochladen
    const from = this.wrapped ? 0 : this.dirtyFrom, to = this.wrapped ? this.geo.instanceCount - 1 : this.dirtyTo;
    for (const [a, n] of [[this.p0, 3], [this.v0, 3], [this.tt, 4], [this.col, 3]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(from * n, (to - from + 1) * n);
      a.needsUpdate = true;
    }
    this.dirtyFrom = this.dirtyTo = -1;
    this.wrapped = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geo.dispose();
    this.mat.dispose();
  }
}
