import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Scene,
} from 'three';
import { audio } from '../audio/audio';
import { LOOT_LOOK, type LootDrop } from '../data/loot';
import { RARITIES, RARITY, type Rarity } from '../data/rarity';
import { markShared } from '../render/dispose';
import { toon } from '../render/toon';
import { registerWarmWorld } from '../render/shaderPool';
import type { CombatFx } from './fx';
import { coinPileGeo, cutGemGeo, sackGeo } from './lootGeo';
import { battleFx } from '../vfx/battleFx';
import { smokeMask } from '../world/smoke';
import { glint, palOfHex } from '../vfx/elementVfx';
import { VFX_PAL } from '../vfx/aaaVfxShaders';
import { clamp01 } from '../core/mathUtil';

/**
 * Beute am Boden: eine Lichtsäule in der Farbe der Seltenheit (Höhe und Glanz wachsen mit ihr), darin ein schwebendes
 * Stück (Edelstein, Goldstapel, Proviant) aus Metall-Toon-Material. Nähert sich der Spieler, wird es magnetisch
 * eingesaugt. Alle Netze und Materialien sind geteilt – ein Stück kostet nur seine Objekte.
 */
interface Item {
  g: Group;
  drop: LootDrop;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  t: number;
  bounces: number;
  state: 'fall' | 'idle' | 'magnet';
  pull: number;
  pillar: Mesh; core: Mesh; ring: Mesh; gem: Mesh;
  look: (typeof LOOT_LOOK)[Rarity];
  sparkT: number;
  glintT: number;
  color: string;
  phase: number;
}

interface Assets { pillar: Record<Rarity, Material>; core: Record<Rarity, Material>; ring: Record<Rarity, Material>; gem: Record<Rarity, Material> }

let assets: Assets | null = null;
/** Lichtschacht: drei gekreuzte Bahnen, die sich nach oben weiten (Breite 1 am Fuß) – keine Röhre */
function shaftGeo(): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let q = 0; q < 3; q++) {
    const a = (q / 3) * Math.PI, c = Math.cos(a), s = Math.sin(a), b = q * 4;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const w = (u * 2 - 1) * (v ? 1.35 : 0.85); pos.push(c * w, v, s * w); nor.push(0, 1, 0); uv.push(q & 1 ? 1 - u : u, v); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const PILLAR_GEO = markShared(shaftGeo());
const RING_GEO = markShared(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
/** Edelstein erst mit den Materialien (Vorwärm-Stufe): sein Spiegelkabinett rechnet einige Millisekunden */
let gemGeo: BufferGeometry | null = null;
const gemShape = () => (gemGeo ??= markShared(cutGemGeo()));
const GOLD_GEO = markShared(coinPileGeo());
const FOOD_GEO = markShared(sackGeo());
const MAX_ITEMS = 30;
/** Maßstab der Stücke: die Netze sind in Handarbeitsgröße gebaut, am Boden wirkten sie doppelt so groß wie der Kopf der Figur */
const PIECE = 0.68;
const WHITE = new Color(1, 1, 1);
const GLINT_PAL = Object.fromEntries(RARITIES.map((r) => [r, palOfHex(RARITY[r].col)])) as Record<Rarity, number>;
const tmp = new Vector3();
const BACK = { x: 0, z: 0 };

/** weißes Bild mit Deckkraft aus einer Formel (additiv gemischt) */
function paint(w: number, h: number, a: (u: number, v: number) => number): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!, im = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    im.data[o] = im.data[o + 1] = im.data[o + 2] = 255;
    im.data[o + 3] = Math.round(255 * clamp01(a((x + 0.5) / w, 1 - (y + 0.5) / h)));
  }
  g.putImageData(im, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return markShared(t);
}
/** Lichtschacht: ungleich hohe Strahlen um einen hellen Kern, am Rand weich auslaufend (v = 0 am Boden) */
const RAYS = [[0.5, 0.05, 1, 1], [0.34, 0.035, 0.55, 0.62], [0.63, 0.03, 0.6, 0.78], [0.22, 0.03, 0.32, 0.4], [0.76, 0.035, 0.36, 0.5], [0.44, 0.02, 0.7, 0.9], [0.56, 0.018, 0.6, 0.55], [0.87, 0.02, 0.2, 0.28], [0.12, 0.02, 0.2, 0.3]] as const;
function shaft(u: number, v: number): number {
  let s = 0.16 * Math.exp(-(((u - 0.5) / 0.24) ** 2)) * (1 - v) ** 1.4;
  for (const [c, w, k, top] of RAYS) s += k * 0.62 * Math.exp(-(((u - c) / (w * (0.7 + 0.9 * v))) ** 2)) * clamp01(1 - v / top) ** 1.1;
  return s * clamp01(v * 40);
}
/** Zeichen am Boden: Windrose – feiner Doppelreif mit Gradstrichen und achtstrahliger Stern (keine Zacken: die gehören den Gefahrenflächen) */
function mark(u: number, v: number): number {
  const x = u * 2 - 1, y = v * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
  const band = (c: number, w: number) => Math.exp(-(((r - c) / w) ** 2)), tick = (n: number, w: number) => { const q = ((a * n + 0.5) % 1) - 0.5, k = ((q / n) * 6.283 * r) / w; return Math.exp(-(k * k)); };
  const grad = tick(48, 0.007) * clamp01((r - 0.79) * 40) * clamp01((0.85 - r) * 40) * 0.6 + tick(8, 0.012) * clamp01((r - 0.70) * 30) * clamp01((0.87 - r) * 40) * 0.9;
  // Strahlen der Rose: schmale Rauten, vier lange und vier kurze, je eine Hälfte heller (wie auf einer Seekarte)
  const ray = (n: number, off: number, len: number, w: number) => { const q = ((a * n + off + 0.5) % 1) - 0.5, side = (q / n) * 6.283 * r, k = r / len; return k < 1 ? clamp01((w * (k < 0.18 ? k / 0.18 : (1 - k) / 0.82) - Math.abs(side)) * 60) * (side > 0 ? 0.75 : 0.3) : 0; };
  return band(0.87, 0.010) * 0.95 + band(0.78, 0.006) * 0.6 + grad + Math.max(ray(4, 0, 0.72, 0.075), ray(4, 0.5, 0.5, 0.06) * 0.8) + 0.10 * Math.exp(-(((r - 0.82) / 0.09) ** 2)) + 0.24 * Math.exp(-((r / 0.42) ** 2));
}

function build(): Assets {
  const map = paint(96, 160, shaft), sign = paint(256, 256, mark);
  const a: Assets = { pillar: {} as Assets['pillar'], core: {} as Assets['core'], ring: {} as Assets['ring'], gem: {} as Assets['gem'] };
  for (const r of RARITIES) {
    const col = new Color(RARITY[r].col);
    const L = LOOT_LOOK[r];
    const glow = (k: number, m: CanvasTexture) => smokeMask(markShared(new MeshBasicMaterial({ color: col.clone().multiplyScalar(k), map: m, transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false })));
    a.pillar[r] = glow(L.glow * 0.55, map);
    a.core[r] = glow(L.glow * 1.1, map);
    a.ring[r] = glow(L.glow * 0.9, sign);
    // Schliff und Spiegelfelder stehen in den Eckpunktfarben; satter Grundton, damit helle Felder gleißen und dunkle tief bleiben
    // Grundfarbe leicht aufgehellt (helle Felder funkeln fast weiß), die Sättigung der dunklen Felder trägt das Eigenlicht
    // (goldene Steine rücken im Ton zum Gelb: im warmen Licht läse sich ihr Orange als Kupfer)
    if (r === 'legendaer') col.offsetHSL(0.008, 0.08, 0.04);
    a.gem[r] = toon({ color: col.clone().lerp(WHITE, 0.05).multiplyScalar(1.15), vertexColors: true, metalness: 0.1, roughness: 0.07, emissive: col.clone().multiplyScalar(0.06), rim: 1.1 });
  }
  return a;
}

registerWarmWorld(() => { gemShape(); return new Mesh(PILLAR_GEO, (assets ??= build()).pillar[RARITIES[0]]); });

export class LootSystem {
  private items: Item[] = [];
  /** Wird beim Aufheben (oder Einsammeln beim Verlassen) aufgerufen */
  onPickup: (d: LootDrop) => void = () => {};
  private t = 0;

  constructor(private scene: Scene, private fx: CombatFx) {}

  get count() { return this.items.length; }

  /** Beute an einer Stelle fallen lassen (fliegt in einem kleinen Bogen heraus) */
  drop(x: number, y: number, z: number, d: LootDrop, spread = 2.2) {
    assets ??= build();
    if (this.items.length >= MAX_ITEMS) this.collect(this.items[0]);
    const r = d.rarity;
    const look = LOOT_LOOK[r];
    const g = new Group();
    const pillar = new Mesh(PILLAR_GEO, assets.pillar[r]);
    const core = new Mesh(PILLAR_GEO, assets.core[r]);
    const ring = new Mesh(RING_GEO, assets.ring[r]);
    const gem = new Mesh(d.kind === 'gold' ? GOLD_GEO : d.kind === 'proviant' ? FOOD_GEO : gemShape(), d.kind === 'gold' ? goldMat() : d.kind === 'proviant' ? foodMat() : assets.gem[r]);
    pillar.renderOrder = core.renderOrder = ring.renderOrder = 6;
    pillar.frustumCulled = core.frustumCulled = false;
    pillar.scale.set(look.radius, 0.001, look.radius);
    core.scale.set(look.radius * 0.28, 0.001, look.radius * 0.28);
    ring.scale.setScalar(look.radius * 2.2);
    ring.position.y = 0.06;
    gem.castShadow = false;
    gem.scale.setScalar(PIECE);
    g.add(pillar, core, ring, gem);
    g.position.set(x, y, z);
    this.scene.add(g);
    const a = Math.random() * Math.PI * 2;
    const sp = (0.5 + Math.random() * 0.5) * spread;
    this.items.push({
      g, drop: d, x, y, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 6 + Math.random() * 2, t: 0, bounces: 0, state: 'fall', pull: 0,
      pillar, core, ring, gem, look, sparkT: 0, glintT: Math.random(), color: RARITY[r].col, phase: Math.random() * 6.28,
    });
  }

  /**
   * Bewegung, Magnet und Aufheben. pl: Spielfigur (null = niemand in Reichweite, nur Anzeige);
   * ground: Bodenhöhe an einer Stelle.
   */
  update(dt: number, pl: { x: number; y: number; z: number; active: boolean } | null, ground: (x: number, z: number) => number) {
    this.t += dt;
    let n = 0;
    for (const it of this.items) {
      it.t += dt;
      const L = it.look;
      const gem = it.gem;
      if (it.state === 'fall') {
        it.vy -= 24 * dt;
        it.x += it.vx * dt; it.z += it.vz * dt; it.y += it.vy * dt;
        const g = ground(it.x, it.z);
        if (it.y <= g) {
          it.y = g;
          if (it.bounces++ >= 2 || Math.abs(it.vy) < 2) { it.state = 'idle'; it.vx = it.vz = it.vy = 0; }
          else { it.vy = Math.abs(it.vy) * 0.38; it.vx *= 0.5; it.vz *= 0.5; }
        }
      }
      // Säule wächst beim Auftreffen empor
      const grow = clamp01((it.t - 0.15) / 0.6);
      const ease = 1 - (1 - grow) * (1 - grow);
      const pulse = 1 + 0.07 * Math.sin(this.t * 5 + it.phase);
      let fade = 1;
      if (it.state !== 'fall' && pl?.active) {
        const d = Math.hypot(pl.x - it.x, pl.z - it.z);
        if (it.state === 'idle' && it.t > 0.9 && d < L.magnet) it.state = 'magnet';
        if (it.state === 'magnet') {
          // Magnet: wird schneller, je länger er zieht; die Säule schrumpft mit dem Abstand
          it.pull += dt;
          const sp = Math.min(30, 8 + it.pull * 34);
          const k = Math.min(1, (sp * dt) / Math.max(d, 0.001));
          it.x += (pl.x - it.x) * k; it.z += (pl.z - it.z) * k;
          const gy = ground(it.x, it.z);
          it.y += (Math.max(gy, pl.y) - it.y) * Math.min(1, dt * 6);
          fade = Math.min(1, d / L.magnet);
          if (d < 0.9) { this.pickup(it); continue; }
        }
      }
      it.g.position.set(it.x, it.y, it.z);
      // die Lichtsäule steht hinter dem Stück: davor bleichte sie Gold und Steine zu Weiß aus
      battleFx().behind(it.x, it.z, 0.55 + L.radius * 0.6, BACK);
      it.pillar.position.x = it.core.position.x = BACK.x - it.x; it.pillar.position.z = it.core.position.z = BACK.z - it.z;
      it.pillar.scale.set(L.radius * pulse * (0.4 + 0.6 * fade), L.height * ease * fade, L.radius * pulse * (0.4 + 0.6 * fade));
      it.core.scale.set(L.radius * 0.28 * pulse, L.height * ease * fade * 0.9, L.radius * 0.28 * pulse);
      it.ring.rotation.y += dt * (1 + L.glow * 0.4);
      gem.position.y = 1.15 + Math.sin(this.t * 2.2 + it.phase) * 0.14 - (it.state === 'magnet' ? 0.5 * (1 - fade) : 0);
      gem.rotation.y += dt * 2.2;
      // wanderndes Funkeln auf Schliff und Prägung (der Sack funkelt nicht)
      it.glintT -= dt;
      if (it.glintT <= 0 && it.drop.kind !== 'proviant') { it.glintT = (it.drop.kind === 'gold' ? 0.5 : 0.24) + Math.random() * 0.3; glint(it.x, it.y + gem.position.y, it.z, 0.24, 0.15 + Math.random() * 0.17, it.drop.kind === 'gold' ? VFX_PAL.royal : GLINT_PAL[it.drop.rarity]); }
      gem.rotation.x = Math.sin(this.t * 1.3 + it.phase) * 0.3;
      // Funken steigen an der Säule auf (nur seltene Beute): Farbe der Seltenheit
      if (L.sparks > 0 && it.state !== 'fall') {
        it.sparkT -= dt;
        if (it.sparkT <= 0) {
          it.sparkT = 1 / L.sparks;
          this.fx.rise(tmp.set(it.x, it.y + 0.3, it.z), it.color, 1, L.radius * 1.8);
        }
      }
      this.items[n++] = it;
    }
    this.items.length = n;
  }

  /** Stück aus der Liste nehmen und aufheben (nicht innerhalb von update aufrufen: dort räumt die Verdichtung auf) */
  private collect(it: Item) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
    this.pickup(it);
  }

  /** Aufheben: Effekt, Klang, Übergabe an Spielstand und Anzeige */
  private pickup(it: Item) {
    it.g.removeFromParent();
    const r = RARITIES.indexOf(it.drop.rarity);
    const at = new Vector3(it.x, it.y + 1, it.z);
    this.fx.hit(at, 'magic', it.color, r >= 2);
    if (r >= 2) this.fx.shockwave(at.setY(it.y + 0.1), 2 + r, it.color);
    audio.play('shard', 0.6 + r * 0.15);
    this.onPickup(it.drop);
  }

  /** Alles Liegengebliebene einsammeln (beim Verlassen der Insel geht nichts verloren) */
  collectAll() {
    for (const it of [...this.items]) this.collect(it);
  }

  clear() {
    for (const it of this.items) it.g.removeFromParent();
    this.items.length = 0;
  }
}

let gold: Material | null = null, food: Material | null = null;
function goldMat() { return (gold ??= toon({ color: 0xf6ae26, vertexColors: true, spec: 1, metalness: 0.36, roughness: 0.3, forge: 'messing', emissive: 0x331c02 })); }
function foodMat() { return (food ??= toon({ color: 0xa07c4e, vertexColors: true, metalness: 0, roughness: 0.92, emissive: 0x0e0904, rim: 1.1 })); }
