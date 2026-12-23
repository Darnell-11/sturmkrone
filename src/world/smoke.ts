import {
  AddEquation,
  AdditiveBlending,
  CanvasTexture,
  Color,
  CustomBlending,
  DstAlphaFactor,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector2,
  type Material,
  type Scene,
} from 'three';
import { detailCanvas } from '../render/texDetail';
import { markShared } from '../render/dispose';
import { fogMaterial, withNormal } from '../render/fxUber';
import { FOG_PART } from '../render/fxShaderParts';
import { fogShared } from '../render/atmosphere';
import { loadVfxTexture } from '../render/vfxTex';

/**
 * Pulverdampf, Rauchsäulen und Nebelschwaden als weiche, sich drehende Wolken-Billboards.
 * Anders als die Punkt-Partikel quellen sie zu großen Schwaden auf, treiben mit dem Wind
 * und werden wie die Wolken je nach Tageszeit und Wetter beleuchtet.
 */

/** Gemeinsame Beleuchtung – die Umgebung setzt sie jeden Frame (Farben der Wolken) */
export const smokeShared = {
  uLit: { value: new Color(1, 1, 1) },
  uShade: { value: new Color(0.6, 0.66, 0.78) },
};

let puffTex: CanvasTexture | null = null;
/**
 * Platzhalter, bis `smoke_volume.webp` da ist (Update 6.0): 2 × 2 Ballen mit denselben Kanälen wie das gerechnete Bild – Normale (RG), Licht (B),
 * Dichte (A). Das eigentliche Bild kommt aus `tools/blender/build_vfx_battle.py` (vier gerechnete Volumen mit Eigenschatten).
 */
function puffTexture(): CanvasTexture {
  if (puffTex) return puffTex;
  const s = 128;
  const { c, g } = detailCanvas(s, s);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let k = 0; k < 4; k++) {
    const mx = (k % 2) * 64 + 32, my = (k >> 1) * 64 + 32;
    for (let i = 0; i < 12; i++) {
      const a = rnd() * Math.PI * 2, d = rnd() * 13, r = 6 + rnd() * 9, x = mx + Math.cos(a) * d, y = my + Math.sin(a) * d;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const nx = Math.round(128 + Math.cos(a) * d * 5), ny = Math.round(128 - Math.sin(a) * d * 5);
      gr.addColorStop(0, `rgba(${nx},${ny},210,0.6)`);
      gr.addColorStop(1, `rgba(${nx},${ny},180,0)`);
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }
  puffTex = markShared(new CanvasTexture(c));
  return puffTex;
}

// 4.9.6a: der Rauch-Shader ist ein Teil des gebündelten Effekt-Shaders mit Nebel (`render/fxShaderParts.ts`)

export interface PuffOpts {
  /** Anzahl Wolken */
  n?: number;
  /** Startgröße und Endgröße (Meter) */
  size: number;
  grow: number;
  life: number;
  /** Helligkeit 0 (schwarz) … 1 (weiß) oder Farbe */
  tone?: number | Color;
  /** Anfangsgeschwindigkeit (Richtung) und Streuung */
  vx?: number; vy?: number; vz?: number;
  spread?: number;
  /** Auftrieb (m/s²) und Luftwiderstand */
  rise?: number;
  drag?: number;
  alpha?: number;
  /** Glut von unten 0 … 1 (klingt mit dem Alter ab) */
  glow?: number;
  /** Wie stark der Wind die Wolke mitnimmt */
  wind?: number;
  /** Zufällige Startposition (Radius) */
  jitter?: number;
  /** Höhe von Boden oder Wasser unter der Wolke (Weltmaß, bis 47 m darunter): dort läuft sie weich aus statt mit gerader Kante; fehlt = frei in der Luft */
  floor?: number;
  /** Schon so viele Sekunden alt beim Ausstoßen (eine Fahne, die beim ersten Blick bereits steht) */
  age?: number;
}

/**
 * 6.0 – Rauchfahnen: viele weiche Ballen dicht hintereinander aus EINEM Herd. Einzelne dichte Ballen in großem Abstand standen über der See wie dunkle
 * Scheiben; hier liegt der nächste Ballen immer tief im vorigen (Abstand unter einem Drittel der Breite), jeder für sich ist zu dünn für eine
 * erkennbare Kante. `core` = jeder wievielte ein kleinerer, dichterer Ballen ist (Struktur im Inneren).
 */
export interface PlumeDef { rate: number; size: number; grow: number; life: number; tone: number; vy: number; rise: number; drag: number; alpha: number; wind: number; jitter: number; glow: number; core: number; /** Herd über offener See: dicht am Wasser läuft der Rauch weich aus */ sea: boolean }
export type PlumeKind = 'brand' | 'schlacht' | 'dampf' | 'lager';
export const PLUMES: Readonly<Record<PlumeKind, PlumeDef>> = {
  /** brennender Rumpf: schwarz und breit, steht über 130 m hoch (Hafenblockade) */
  brand: { rate: 4.2, size: 6.5, grow: 44, life: 32, tone: 0.075, vy: 7.5, rise: 1, drag: 0.27, alpha: 0.31, wind: 1.35, jitter: 2.4, glow: 0.75, core: 3, sea: true },
  /** schwer getroffenes Schiff einer Seeschlacht, weithin sichtbar */
  schlacht: { rate: 3.2, size: 4.5, grow: 32, life: 24, tone: 0.13, vy: 6, rise: 1, drag: 0.3, alpha: 0.29, wind: 1.35, jitter: 1.8, glow: 0.45, core: 3, sea: true },
  /** Pulverdampf über einem Kampfplatz: flache, helle Bank, die mit dem Wind zieht */
  dampf: { rate: 1.3, size: 17, grow: 50, life: 20, tone: 0.72, vy: 0.5, rise: 0.05, drag: 0.35, alpha: 0.2, wind: 0.8, jitter: 24, glow: 0, core: 99, sea: true },
  /** Lagerfeuer der Schatzjäger: dünn und hell */
  lager: { rate: 2.8, size: 1.8, grow: 13, life: 19, tone: 0.6, vy: 3.6, rise: 0.8, drag: 0.32, alpha: 0.25, wind: 0.8, jitter: 0.5, glow: 0.12, core: 4, sea: false },
};
/** Fahnen gleichzeitig */
const PLUME_SLOTS = 20;
interface Plume { id: string; last: number; n: number }

/**
 * Deckung auf den Alpha-Kanal des Szenenbilds schlagen (Welt 1 → 1 + Deckung, Wasser und Himmel bleiben 0): die Umgebungsverdeckung (`render/gtao.ts`)
 * rechnet aus der Tiefe und kennt keinen Rauch – sie zeichnete Fugen, Beschläge und Mauersteine wie ein Röntgenbild auf die Wolke davor.
 */
export function smokeMask<M extends Material>(m: M): M {
  // Licht (additiv, Deckung im Alpha des Bilds) meldet sie genauso: sonst dunkelte die Verdeckung von Speichen und Fugen die Lichtsäule davor ab
  if (m.blending === AdditiveBlending) { m.blending = CustomBlending; m.blendEquation = AddEquation; m.blendSrc = SrcAlphaFactor; m.blendDst = OneFactor; }
  else if (m.blending === NormalBlending) { m.blending = CustomBlending; m.blendEquation = AddEquation; m.blendSrc = SrcAlphaFactor; m.blendDst = OneMinusSrcAlphaFactor; }
  m.blendSrcAlpha = DstAlphaFactor;
  m.blendDstAlpha = OneFactor;
  m.userData.maskKept = true; // `Renderer.keepWaterMask` lässt es so
  return m;
}

const BASE_MAX = 2000;

export class SmokeSystem {
  readonly mesh: Mesh;
  private max: number;
  private next = 0;
  private time = 0;
  private p0: InstancedBufferAttribute;
  private v0: InstancedBufferAttribute;
  private iA: InstancedBufferAttribute;
  private iB: InstancedBufferAttribute;
  private iC: InstancedBufferAttribute;
  private iCol: InstancedBufferAttribute;
  private geo: InstancedBufferGeometry;
  private mat: ShaderMaterial;
  private dirtyFrom = -1;
  private dirtyTo = -1;
  /** Windvektor (m/s) – setzt die Welt */
  wind = { x: 0, z: 0 };
  /** Mengenfaktor nach Grafikstufe */
  scale = 1;
  private tmpCol = new Color();

  constructor(scene: Scene) {
    const M = this.max = BASE_MAX;
    const base = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const mk = (n: number) => { const a = new InstancedBufferAttribute(new Float32Array(M * n), n); a.setUsage(35048 /* DynamicDrawUsage */); return a; };
    this.p0 = mk(3); this.v0 = mk(3); this.iA = mk(4); this.iB = mk(4); this.iC = mk(4); this.iCol = mk(3);
    const A = this.iA.array as Float32Array;
    for (let i = 0; i < M; i++) { A[i * 4] = -1e6; A[i * 4 + 1] = 1; }
    geo.setAttribute('iP0', this.p0);
    geo.setAttribute('iV0', this.v0);
    geo.setAttribute('iA', this.iA);
    geo.setAttribute('iB', this.iB);
    geo.setAttribute('iC', this.iC);
    geo.setAttribute('iCol', this.iCol);
    geo.instanceCount = 0;
    this.geo = geo;

    withNormal(geo);
    const mat = fogMaterial(FOG_PART.smoke, { uMap: { value: puffTexture() }, uTime: { value: 0 }, uClear: { value: -1e9 }, uWind: { value: new Vector2() }, uLit: smokeShared.uLit, uShade: smokeShared.uShade, uPuffSun: fogShared.skFogSunDir }, {
      transparent: true,
      depthWrite: false,
    });
    smokeMask(mat);
    this.mat = mat;
    loadVfxTexture('smoke_volume.webp', (t) => { mat.uniforms.uMap.value = t; });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.userData.noOutline = true;
    this.mesh.layers.set(1); // nicht im Planar-Spiegelbild des Meeres (NO_MIRROR_LAYER)
    scene.add(this.mesh);
  }

  /** 6.0: Helligkeit neuer Schwaden 0 … 1, 0 = keine (die Regie des Orkan-Gefechts am Startbildschirm; im Spiel immer 1) */
  dim = 1;

  /** Wolken ausstoßen: nur die Startwerte werden geschrieben */
  puff(x: number, y: number, z: number, o: PuffOpts) {
    if (this.dim <= 0) return;
    const count = Math.max(1, Math.round((o.n ?? 1) * Math.min(1.4, this.scale)));
    const tone = o.tone ?? 0.85;
    const col = typeof tone === 'number' ? this.tmpCol.setRGB(tone, tone, tone) : this.tmpCol.copy(tone);
    if (this.dim !== 1) col.multiplyScalar(this.dim);
    const sp = o.spread ?? 0.5;
    const jit = o.jitter ?? 0;
    const P = this.p0.array as Float32Array, V = this.v0.array as Float32Array, A = this.iA.array as Float32Array;
    const B = this.iB.array as Float32Array, C = this.iC.array as Float32Array, K = this.iCol.array as Float32Array;
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2, d = Math.random() * jit;
      P[i * 3] = x + Math.cos(a) * d;
      P[i * 3 + 1] = y + (Math.random() - 0.5) * jit * 0.5;
      P[i * 3 + 2] = z + Math.sin(a) * d;
      V[i * 3] = (o.vx ?? 0) * (0.7 + Math.random() * 0.5) + (Math.random() - 0.5) * sp * 2;
      V[i * 3 + 1] = (o.vy ?? 0) * (0.7 + Math.random() * 0.5) + (Math.random() - 0.5) * sp;
      V[i * 3 + 2] = (o.vz ?? 0) * (0.7 + Math.random() * 0.5) + (Math.random() - 0.5) * sp * 2;
      A[i * 4] = this.time - (o.age ?? 0);
      A[i * 4 + 1] = o.life * (0.75 + Math.random() * 0.5);
      A[i * 4 + 2] = o.size * (0.8 + Math.random() * 0.4);
      A[i * 4 + 3] = o.grow * (0.8 + Math.random() * 0.45);
      B[i * 4] = Math.random() * Math.PI * 2;
      B[i * 4 + 1] = (Math.random() - 0.5) * 0.6;
      B[i * 4 + 2] = (o.alpha ?? 0.8) * (0.8 + Math.random() * 0.3);
      B[i * 4 + 3] = o.glow ?? 0;
      C[i * 4] = o.rise ?? 0.6;
      C[i * 4 + 1] = o.drag ?? 1.4;
      C[i * 4 + 2] = o.wind ?? 0.6;
      // welcher der vier Ballen; Nachkomma = Höhe über dem Boden (0 = keiner bekannt)
      const lift = o.floor === undefined ? 0 : 0.01 + Math.min(0.94, Math.max(0, P[i * 3 + 1] - o.floor) / 50);
      C[i * 4 + 3] = ((Math.random() * 4) | 0) + lift;
      const v = 0.92 + Math.random() * 0.12;
      K[i * 3] = col.r * v; K[i * 3 + 1] = col.g * v; K[i * 3 + 2] = col.b * v;
      if (this.dirtyFrom < 0 || i < this.dirtyFrom) this.dirtyFrom = i;
      if (i > this.dirtyTo) this.dirtyTo = i;
      if (i + 1 > this.geo.instanceCount) this.geo.instanceCount = i + 1;
    }
  }

  private readonly plumes: Plume[] = Array.from({ length: PLUME_SLOTS }, () => ({ id: '', last: -1e6, n: 0 }));
  private readonly plumeO: PuffOpts = { size: 1, grow: 1, life: 1, n: 1 };

  /**
   * Rauchfahne am Ort (x, y, z) weiterführen: je Bild oder in beliebigen Abständen unter einer Sekunde rufen, `id` hält ihren Takt. `standing` = beim
   * ersten Mal steht sie schon in voller Höhe (sie brannte, bevor man hinsah), sonst wächst sie aus dem Herd.
   */
  plume(id: string, x: number, y: number, z: number, kind: PlumeKind, standing = false) {
    if (this.dim <= 0) return;
    const d = PLUMES[kind], t = this.time;
    let p: Plume | null = null, old = this.plumes[0];
    for (const q of this.plumes) { if (q.id === id) { p = q; break; } if (q.last < old.last) old = q; }
    if (!p || t - p.last > d.life * 0.5 || t < p.last) {
      p ??= old;
      p.id = id; p.last = standing ? t - d.life * 0.96 : t; p.n = 0;
    }
    // unter der Sparstufe weniger, dafür dichtere Ballen (nie einzelne)
    const k = Math.max(0.6, Math.min(1, this.scale)), step = 1 / (d.rate * k);
    // nach einer Lücke (Pause, Laden) nicht mehr Ballen, als die Fahne je hat
    for (let g = Math.ceil(d.life / step); g > 0 && p.last + step <= t; g--) {
      p.last += step; p.n++;
      const core = p.n % d.core === 0, o = this.plumeO, age = t - p.last;
      o.size = d.size * (core ? 0.62 : 1); o.grow = d.grow * (core ? 0.6 : 1); o.life = d.life * (core ? 0.72 : 1); o.tone = d.tone * (core ? 0.8 : 1); o.vy = d.vy; o.spread = d.vy * 0.09;
      o.rise = d.rise; o.drag = d.drag; o.alpha = Math.min(0.62, (d.alpha * (core ? 1.6 : 1)) / k); o.glow = core ? d.glow : d.glow * 0.5; o.wind = d.wind; o.jitter = d.jitter; o.age = age; o.floor = d.sea ? 0 : undefined;
      if (age < o.life * 0.95) this.puff(x, y, z, o);
    }
  }

  /** Fester Logikschritt: Uhr und Wind, den Rest rechnet die Grafikkarte */
  update(dt: number) {
    this.time += dt;
    const u = this.mat.uniforms;
    u.uTime.value = this.time;
    u.uWind.value.set(this.wind.x, this.wind.z);
    if (this.dirtyFrom < 0) return;
    const from = this.dirtyFrom, to = this.dirtyTo;
    for (const [a, n] of [[this.p0, 3], [this.v0, 3], [this.iA, 4], [this.iB, 4], [this.iC, 4], [this.iCol, 3]] as const) {
      a.clearUpdateRanges();
      a.addUpdateRange(from * n, (to - from + 1) * n);
      a.needsUpdate = true;
    }
    this.dirtyFrom = this.dirtyTo = -1;
  }

  /** Alle Wolken auf einmal entfernen */
  clear() { this.mat.uniforms.uClear.value = this.time + 1e-4; }
}
