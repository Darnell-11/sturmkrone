import { BufferAttribute, BufferGeometry, Color, Euler, InstancedMesh, LatheGeometry, Matrix4, Quaternion, Vector2, Vector3, type Scene } from 'three';
import { toon } from '../render/toon';
import { brokenRock } from '../vfx/brokenRock';

/**
 * Holzsplitter, Planken und Fässer: fliegen bei Treffern davon, klatschen ins Wasser
 * und treiben danach eine Weile auf den Wellen, bevor sie versinken.
 *
 * Update 6.0 (1.4): keine Quader mehr. Planken und Splitter haben zerborstene Enden (`shardGeo`), Fässer Bauch und Reifen (`barrelGeo`), zerschossenes
 * Tuch segelt als gewellte Fetzen (`ragGeo`) herab, und aus der Tiefe tauchen Wrackteile wieder auf (`surface`). Alles mit demselben Material.
 */

interface Piece {
  kind: 0 | 1 | 2 | 3; // 0 = Planke/Splitter, 1 = Fass, 2 = Tuchfetzen, 3 = Gesteinsbrocken
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  rx: number; ry: number; rz: number;
  wx: number; wy: number; wz: number;
  sx: number; sy: number; sz: number;
  life: number;
  floating: boolean;
  bob: number;
  col: number;
  /** Boden am Einschlag (nur Brocken) */
  floor: number;
}

const MAX_PLANKS = 260;
const MAX_BARRELS = 40;
const MAX_RAGS = 90;
const MAX_STONES = 140;
const CAP = [MAX_PLANKS, MAX_BARRELS, MAX_RAGS, MAX_STONES] as const;
/** rohes Holz unter dem Anstrich: frische Bruchflächen sind hell, altes Holz dunkel */
const _raw = new Color();
const RAW = ['#8A6238', '#6B4A2A', '#A47C4C', '#54391F'] as const;

/** Netz aus Dreiecken mit eigenen Eckpunkten (harte Kanten: jedes Dreieck bekommt seine Normale) */
function facets(tri: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(tri), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array((tri.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

/** Planke im Einheitswürfel mit zerborstenen Enden: je drei Zacken verschiedener Länge, die Fasern stehen auch in der Dicke versetzt */
export function shardGeo(): BufferGeometry {
  const t: number[] = [];
  // Umriss oben und unten (x quer, z längs), gegen den Uhrzeigersinn von oben gesehen
  const top: [number, number][] = [[-0.5, -0.3], [-0.34, -0.5], [-0.2, -0.33], [0.02, -0.46], [0.16, -0.26], [0.36, -0.4], [0.5, -0.22], [0.5, 0.3], [0.3, 0.5], [0.14, 0.31], [-0.04, 0.43], [-0.22, 0.24], [-0.38, 0.38], [-0.5, 0.2]];
  const bot: [number, number][] = top.map(([x, z], i) => [x * 0.96, z * (i % 2 ? 0.86 : 1.04)]);
  const tri = (a: number[], b: number[], c: number[]) => { t.push(...a, ...b, ...c); };
  const T = (i: number) => [top[i % top.length][0], 0.5, top[i % top.length][1]], B = (i: number) => [bot[i % bot.length][0], -0.5, bot[i % bot.length][1]];
  // Deckflächen: Fächer von zwei Mittelpunkten (die Zacken sind einspringend), Seiten als Streifen
  const mid = (i: number): [number, number] => (i >= 6 && i < 13 ? [0, 0.1] : [0, -0.1]);
  for (let i = 0; i < top.length; i++) {
    const m = mid(i), M = [m[0], 0.5, m[1]], N = [m[0], -0.5, m[1]];
    tri(M, T(i + 1), T(i)); tri(N, B(i), B(i + 1));
    tri(T(i), T(i + 1), B(i + 1)); tri(T(i), B(i + 1), B(i));
  }
  for (const [y, s] of [[0.5, 1], [-0.5, -1]] as const) { const a = [0, y, 0.1], b = [0, y, -0.1]; for (const e of [6, 13]) { const p = y > 0 ? T(e) : B(e); if ((e === 6) === (s > 0)) tri(a, p, b); else tri(a, b, p); } }
  return facets(t);
}

/** Brocken im Einheitsmaß: gebrochener Stein mit Bruchflächen, scharfen Graten und hellen, abgestoßenen Kanten (`vfx/brokenRock`) */
export function stoneGeo(): BufferGeometry {
  const r = brokenRock(1977, 15, 0.7, 1);
  for (let i = 0; i < r.pos.length; i += 3) { r.pos[i] *= 0.6; r.pos[i + 1] *= 0.46; r.pos[i + 2] *= 0.52; }
  const g = facets(r.pos);
  g.setAttribute('color', new BufferAttribute(new Float32Array(r.shade.flatMap((l) => [l, l, l])), 3));
  return g;
}

/** Fass: Dauben mit Bauch, vier Reifen, versenkte Böden */
export function barrelGeo(): BufferGeometry {
  const p: [number, number][] = [[0, -0.48], [0.31, -0.48], [0.31, -0.55], [0.35, -0.55], [0.375, -0.5], [0.4, -0.5], [0.41, -0.41], [0.385, -0.41], [0.42, -0.22], [0.445, -0.22], [0.455, -0.13], [0.43, -0.13], [0.435, 0], [0.43, 0.13], [0.455, 0.13], [0.445, 0.22], [0.42, 0.22], [0.385, 0.41], [0.41, 0.41], [0.4, 0.5], [0.375, 0.5], [0.35, 0.55], [0.31, 0.55], [0.31, 0.48], [0, 0.48]];
  return new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), 12);
}

/** Beutekiste: Bretterwände hinter einem vorstehenden Rahmen, Deckel mit Leisten (1,2 × 0,9 × 1,2 m) */
export function crateGeo(): BufferGeometry {
  const t: number[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const X = [x - w / 2, x + w / 2], Y = [y - h / 2, y + h / 2], Z = [z - d / 2, z + d / 2];
    const quad = (a: number[], b: number[], c: number[], e: number[]) => { t.push(...a, ...b, ...c, ...a, ...c, ...e); };
    quad([X[1], Y[0], Z[1]], [X[1], Y[0], Z[0]], [X[1], Y[1], Z[0]], [X[1], Y[1], Z[1]]); quad([X[0], Y[0], Z[0]], [X[0], Y[0], Z[1]], [X[0], Y[1], Z[1]], [X[0], Y[1], Z[0]]);
    quad([X[0], Y[1], Z[1]], [X[1], Y[1], Z[1]], [X[1], Y[1], Z[0]], [X[0], Y[1], Z[0]]); quad([X[0], Y[0], Z[0]], [X[1], Y[0], Z[0]], [X[1], Y[0], Z[1]], [X[0], Y[0], Z[1]]);
    quad([X[0], Y[0], Z[1]], [X[1], Y[0], Z[1]], [X[1], Y[1], Z[1]], [X[0], Y[1], Z[1]]); quad([X[1], Y[0], Z[0]], [X[0], Y[0], Z[0]], [X[0], Y[1], Z[0]], [X[1], Y[1], Z[0]]);
  };
  // Bretter mit Fugen: je Wand drei, im Wechsel leicht versetzt
  for (let i = 0; i < 3; i++) {
    const y = -0.27 + i * 0.27, o = i % 2 ? 0.012 : 0;
    for (const s of [-1, 1]) { box(0, y, s * (0.52 + o), 1.06, 0.245, 0.05); box(s * (0.52 + o), y, 0, 0.05, 0.245, 1.06); }
  }
  for (let i = 0; i < 4; i++) box(-0.42 + i * 0.28, 0.42, 0, 0.255, 0.05, 1.12);
  box(0, -0.42, 0, 1.1, 0.05, 1.1);
  // Rahmen: Eckpfosten, Gurte, Deckelleisten
  for (const x of [-1, 1]) for (const z of [-1, 1]) box(x * 0.54, 0, z * 0.54, 0.13, 0.9, 0.13);
  for (const y of [-0.38, 0.38]) for (const s of [-1, 1]) { box(0, y, s * 0.565, 0.96, 0.12, 0.07); box(s * 0.565, y, 0, 0.07, 0.12, 0.96); }
  for (const s of [-1, 1]) box(0, 0.465, s * 0.34, 1.16, 0.05, 0.12);
  return facets(t);
}

/** Tuchfetzen im Einheitsmaß: gewellt, ausgefranst, von beiden Seiten geschlossen (kein doppelseitiges Material nötig) */
export function ragGeo(): BufferGeometry {
  const N = 6, t: number[] = [];
  // jede Kante reißt für sich: unregelmäßiger Umriss, zu einem Ende hin schmaler, gerollt
  const h = (k: number) => { const v = Math.sin(k * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
  const at = (i: number, j: number, s: number) => {
    const u = i / N, v = j / N, w = 0.62 + 0.38 * v;
    const x = (-0.5 * (0.5 + 0.5 * h(j)) * (1 - u) + 0.5 * (0.45 + 0.55 * h(j + 9)) * u) * w;
    const z = -0.5 * (0.45 + 0.55 * h(i + 20)) * (1 - v) + 0.5 * (0.6 + 0.4 * h(i + 31)) * v;
    return [x, 0.2 * Math.sin(z * 5.2 + 0.6) + 0.09 * Math.cos(x * 8 + z * 3) + s * 0.004, z];
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    for (const s of [1, -1]) {
      const a = at(i, j, s), b = at(i + 1, j, s), c = at(i + 1, j + 1, s), d = at(i, j + 1, s);
      if (s > 0) t.push(...a, ...c, ...b, ...a, ...d, ...c); else t.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  return facets(t);
}

export class DebrisSystem {
  /** Licht, das der sonnige Boden auf die Unterseite fliegender Brocken wirft (ohne es sind die Schattenflächen nachtblau); folgt der Tageszeit */
  bounce(r: number, g: number, b: number) { (this.stones.material as unknown as { emissive: Color }).emissive.setRGB(0.045 * r, 0.036 * g, 0.022 * b); }
  private planks: InstancedMesh;
  private barrels: InstancedMesh;
  private rags: InstancedMesh;
  private stones: InstancedMesh;
  private pieces: Piece[] = [];
  private m = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private p = new Vector3();
  private s = new Vector3();
  private c = new Color();
  scale = 1;
  /** Kleiner Spritzer, wenn ein Stück ins Wasser fällt */
  onSplash: (x: number, z: number, big: boolean) => void = () => {};
  /**
   * 4.9.8c-3: Rumpf des eigenen Schiffs – Stücke unter Deck innerhalb des Rumpfs schiebt der Haken nach außen (schreibt `out`, liefert true).
   * Sonst trieben Treffer-Splitter auf Meereshöhe mitten im Unterdeck des Gold-Masters (dunkle Striche über dem Boden).
   */
  hull: ((x: number, y: number, z: number, out: { x: number; z: number }) => boolean) | null = null;
  private out = { x: 0, z: 0 };

  constructor(scene: Scene) {
    this.planks = new InstancedMesh(shardGeo(), toon('#FFFFFF'), MAX_PLANKS);
    this.barrels = new InstancedMesh(barrelGeo(), toon('#FFFFFF'), MAX_BARRELS);
    this.rags = new InstancedMesh(ragGeo(), toon('#FFFFFF'), MAX_RAGS);
    this.stones = new InstancedMesh(stoneGeo(), toon({ color: '#FFFFFF', vertexColors: true, forge: 'fels_kalk', forgeScale: 1.3, emissive: 0x010101 }), MAX_STONES);
    for (const im of [this.planks, this.barrels, this.rags, this.stones]) {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = true;
      im.userData.noOutline = true;
      scene.add(im);
    }
  }

  /** Splitter bei einem Treffer: kleine Stücke in Richtung (dx, dz); `paint` = Anteil mit der Farbe, der Rest ist rohes Holz (Stein: 1) */
  splinters(x: number, y: number, z: number, dx: number, dz: number, n: number, color: string, paint = 1) {
    const count = Math.round(n * Math.min(1.3, this.scale));
    for (let i = 0; i < count; i++) {
      const sp = 4 + Math.random() * 8;
      this.add(0, x, y, z,
        dx * sp + (Math.random() - 0.5) * 6, 3 + Math.random() * 7, dz * sp + (Math.random() - 0.5) * 6,
        0.09 + Math.random() * 0.15, 0.04 + Math.random() * 0.06, 0.45 + Math.random() * 0.95, 9 + Math.random() * 6, paint < 1 ? this.wood(color, paint) : color);
    }
  }

  /**
   * 6.0: Erdschollen und Gesteinsbrocken eines Einschlags: viele kleine, wenige große, taumelnd und schwer (fallen schnell), schlagen einmal auf und
   * bleiben kurz liegen. `floor` = Bodenhöhe am Einschlag; ohne sie (Treffer hoch in der Mauer) fallen sie bis unter das Gelände.
   */
  rocks(x: number, y: number, z: number, dx: number, dz: number, n: number, color: string | number, k = 1, floor = -1e3) {
    const count = Math.max(1, Math.round(n * Math.min(1.3, this.scale)));
    for (let i = 0; i < count; i++) {
      const u = Math.random(), s = (0.07 + 0.34 * u * u * u) * k, a = Math.random() * 6.283, sp = (1.2 + Math.random() * 4.6) * (1.25 - u * 0.5) * Math.sqrt(k);
      this.add(3, x + Math.cos(a) * 0.3 * k, y + 0.15, z + Math.sin(a) * 0.3 * k,
        Math.cos(a) * sp + dx * 5, (5 + Math.random() * 7.5) * (1.15 - u * 0.4) * Math.sqrt(k), Math.sin(a) * sp + dz * 5,
        s * (0.8 + Math.random() * 0.5), s * (0.6 + Math.random() * 0.5), s * (0.9 + Math.random() * 0.6), 2.4 + Math.random() * 1.6, color, floor + s * 0.2);
    }
  }

  /** Bruchstücke zeigen meist rohes Holz, nur ein Teil trägt noch den Anstrich */
  private wood(paint: string, share: number): string {
    const raw = RAW[(Math.random() * RAW.length) | 0];
    if (Math.random() >= share) return raw;
    // helle Anstriche verwittern zum Holz hin: reines Weiß läse sich auf dem Wasser wie Pappe
    const c = this.c.set(paint), l = c.r * 0.21 + c.g * 0.72 + c.b * 0.07;
    return l > 0.16 ? `#${c.lerp(_raw.set(raw), 0.45).multiplyScalar(Math.min(1, 0.26 / l)).getHexString()}` : paint;
  }

  /** 6.0: Tuchfetzen aus einem zerschossenen Segel: reißen in Schussrichtung weg, bremsen in der Luft und segeln flatternd herab */
  shreds(x: number, y: number, z: number, dx: number, dz: number, n: number, color: string) {
    const count = Math.max(1, Math.round(n * Math.min(1.3, this.scale)));
    for (let i = 0; i < count; i++) {
      const sp = 1.5 + Math.random() * 4.5, q = 0.2 + Math.random() * Math.random() * 0.85;
      this.add(2, x + (Math.random() - 0.5) * 1.4, y + (Math.random() - 0.5) * 1.6, z + (Math.random() - 0.5) * 1.4,
        dx * sp + (Math.random() - 0.5) * 6, 0.5 + Math.random() * 4, dz * sp + (Math.random() - 0.5) * 6,
        q * (0.4 + Math.random() * 0.8), q, q * (0.9 + Math.random() * 1.1), 9 + Math.random() * 6, color);
    }
  }

  /** 6.0: nach dem Untergang schießen Planken und Fässer aus der Tiefe wieder hoch und treiben davon */
  surface(x: number, z: number, len: number, width: number, heading: number, color: string) {
    const n = Math.round((4 + len * 0.16) * Math.min(1.2, this.scale)), fx = Math.sin(heading), fz = Math.cos(heading);
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * len * 0.5, s = (Math.random() - 0.5) * width, px = x + fx * a + fz * s, pz = z + fz * a - fx * s, barrel = Math.random() < 0.22;
      const vx = (Math.random() - 0.5) * 3, vz = (Math.random() - 0.5) * 3, vy = 6.5 + Math.random() * 3;
      if (barrel) this.add(1, px, -1.6, pz, vx, vy, vz, 1, 1, 1, 30 + Math.random() * 12, '#7A4F28');
      else this.add(0, px, -1.6, pz, vx, vy, vz, 0.22 + Math.random() * 0.2, 0.07 + Math.random() * 0.1, 1.2 + Math.random() * 2.6, 26 + Math.random() * 12, this.wood(color, 0.45));
    }
  }

  /** Wrackteile eines sinkenden Schiffs: Planken, Balken und Fässer */
  wreck(x: number, z: number, len: number, width: number, heading: number, color: string) {
    const n = Math.round((10 + len * 0.7) * Math.min(1.3, this.scale));
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (let i = 0; i < n; i++) {
      const along = (Math.random() - 0.5) * len * 0.9, side = (Math.random() - 0.5) * width;
      const px = x + fx * along + fz * side, pz = z + fz * along - fx * side;
      const big = Math.random() < 0.25;
      this.add(0, px, 1 + Math.random() * 2, pz,
        (Math.random() - 0.5) * 7, 2 + Math.random() * 6, (Math.random() - 0.5) * 7,
        big ? 0.35 : 0.18 + Math.random() * 0.1, big ? 0.3 : 0.07, big ? 2.5 + Math.random() * 2.5 : 0.9 + Math.random() * 1.4, 26 + Math.random() * 14, this.wood(color, 0.55));
    }
    const nb = 2 + Math.floor(len / 14);
    for (let i = 0; i < nb; i++) {
      this.add(1, x + (Math.random() - 0.5) * width, 1.5, z + (Math.random() - 0.5) * len * 0.6,
        (Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5, 1, 1, 1, 32 + Math.random() * 12, '#8A5A2B');
    }
  }

  private add(kind: 0 | 1 | 2 | 3, x: number, y: number, z: number, vx: number, vy: number, vz: number, sx: number, sy: number, sz: number, life: number, color: string | number, floor = 0) {
    const list = this.pieces.filter((p) => p.kind === kind);
    const cap = CAP[kind];
    if (list.length >= cap) {
      // ältestes Stück gleicher Art ersetzen
      const old = list.reduce((a, b) => (a.life < b.life ? a : b));
      this.pieces.splice(this.pieces.indexOf(old), 1);
    }
    // leichte Farbabweichung je Stück
    const col = this.c.set(color).multiplyScalar(0.75 + Math.random() * 0.35).getHex();
    this.pieces.push({
      kind, x, y, z, vx, vy, vz,
      rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6,
      wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 10, wz: (Math.random() - 0.5) * 14,
      sx, sy, sz, life, floating: false, bob: Math.random() * 10, col, floor,
    });
  }

  update(dt: number, heightAt: (x: number, z: number) => number, wind: { x: number; z: number }) {
    let ip = 0, ib = 0, ir = 0, is = 0;
    const keep: Piece[] = [];
    for (const p of this.pieces) {
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.kind === 3) { if (is < MAX_STONES && this.stepRock(p, dt)) { this.stones.setMatrixAt(is, this.m); this.stones.setColorAt(is, this.c.setHex(p.col)); is++; keep.push(p); } continue; }
      const wy = heightAt(p.x, p.z);
      if (!p.floating) {
        p.vy -= 9.8 * dt;
        if (p.kind === 2) {
          // Tuch: bremst sofort, schaukelt beim Sinken seitwärts und kippt dabei
          const k = Math.exp(-2.6 * dt);
          p.bob += dt;
          p.vx = p.vx * k + (wind.x * 0.5 + Math.cos(p.bob * 3.1) * 2.2) * dt; p.vz = p.vz * k + (wind.z * 0.5 + Math.sin(p.bob * 2.6) * 2.2) * dt;
          if (p.vy < -1.5) p.vy = -1.5;
          p.wx *= k; p.wz *= k; p.wy *= k;
          p.rx += (Math.sin(p.bob * 3.1) * 0.7 - Math.sin(p.rx)) * dt * 2.5; p.rz += (Math.cos(p.bob * 2.6) * 0.7 - Math.sin(p.rz)) * dt * 2.5;
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
        if (p.y < wy && p.vy < 0) {
          p.floating = true;
          if (p.vy < -5 && p.kind !== 2) this.onSplash(p.x, p.z, p.kind === 1 || p.sz > 2);
          p.vx *= 0.25; p.vz *= 0.25;
          // flach auf dem Wasser liegen
          p.rx = p.kind === 1 ? Math.PI / 2 : 0; p.rz = 0;
          if (p.kind === 2 || p.sx < 0.15) p.life = Math.min(p.life, 4 + Math.random() * 3);
        }
      } else {
        p.bob += dt;
        p.vx = p.vx * Math.exp(-0.4 * dt) + wind.x * 0.04 * dt;
        p.vz = p.vz * Math.exp(-0.4 * dt) + wind.z * 0.04 * dt;
        p.x += p.vx * dt; p.z += p.vz * dt;
        p.ry += p.wy * 0.05 * dt;
        const sinkK = p.life < 2.5 ? (2.5 - p.life) * 0.5 : 0;
        p.y = wy + (p.kind === 1 ? 0.05 : 0.02) - sinkK;
        // auf den Wellen kippeln
        const tilt = Math.sin(p.bob * 1.7) * 0.12;
        this.e.set((p.kind === 1 ? Math.PI / 2 : 0) + tilt, p.ry, Math.cos(p.bob * 1.3) * 0.1);
      }
      if (this.hull && this.hull(p.x, p.y, p.z, this.out)) { p.x = this.out.x; p.z = this.out.z; p.vx *= -0.3; p.vz *= -0.3; }
      if (!p.floating) this.e.set(p.rx, p.ry, p.rz);
      this.q.setFromEuler(this.e);
      this.p.set(p.x, p.y, p.z);
      // nasses Tuch liegt flach auf den Wellen
      this.s.set(p.sx, p.kind === 2 && p.floating ? p.sy * 0.35 : p.sy, p.sz);
      this.m.compose(this.p, this.q, this.s);
      this.c.setHex(p.col);
      if (p.kind === 0) { if (ip < MAX_PLANKS) { this.planks.setMatrixAt(ip, this.m); this.planks.setColorAt(ip, this.c); ip++; } }
      else if (p.kind === 2) { if (ir < MAX_RAGS) { this.rags.setMatrixAt(ir, this.m); this.rags.setColorAt(ir, this.c); ir++; } }
      else if (ib < MAX_BARRELS) { this.barrels.setMatrixAt(ib, this.m); this.barrels.setColorAt(ib, this.c); ib++; }
      keep.push(p);
    }
    this.pieces = keep;
    this.planks.count = ip;
    this.barrels.count = ib;
    this.rags.count = ir;
    if (is || this.stones.count) { this.stones.instanceMatrix.needsUpdate = true; if (this.stones.instanceColor) this.stones.instanceColor.needsUpdate = true; }
    this.stones.count = is;
    if (ir) { this.rags.instanceMatrix.needsUpdate = true; if (this.rags.instanceColor) this.rags.instanceColor.needsUpdate = true; }
    this.planks.instanceMatrix.needsUpdate = true;
    this.barrels.instanceMatrix.needsUpdate = true;
    if (this.planks.instanceColor) this.planks.instanceColor.needsUpdate = true;
    if (this.barrels.instanceColor) this.barrels.instanceColor.needsUpdate = true;
  }

  /** Brocken: schwerer Fall, ein Aufprall mit Restsprung, dann liegen und im Boden verschwinden; schreibt `m`, false = weg */
  private stepRock(p: Piece, dt: number): boolean {
    if (!p.floating) {
      p.vy -= 17 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
      if (p.floor < -900 && p.y < 0) { if (p.sx > 0.16) this.onSplash(p.x, p.z, false); return false; }
      if (p.y < p.floor && p.vy < 0) {
        p.y = p.floor; p.vx *= 0.42; p.vz *= 0.42; p.wx *= 0.45; p.wy *= 0.45; p.wz *= 0.45;
        if (p.vy > -3) { p.floating = true; p.life = Math.min(p.life, 0.9 + p.sx * 4); } else p.vy *= -0.24;
      }
    }
    const k = Math.min(1, p.life / 0.5);
    this.q.setFromEuler(this.e.set(p.rx, p.ry, p.rz));
    this.m.compose(this.p.set(p.x, p.y - (1 - k) * p.sy * 0.6, p.z), this.q, this.s.set(p.sx * k, p.sy * k, p.sz * k));
    return true;
  }

  clear() { this.stones.count = 0; this.pieces = []; this.planks.count = 0; this.barrels.count = 0; this.rags.count = 0; }

  /** Sog (Schwarzes Loch, 4.6B): Trümmer im Umkreis r zum Punkt ziehen, sie heben sich dabei aus dem Wasser und trudeln */
  pull(cx: number, cy: number, cz: number, r: number, step: number) {
    for (const p of this.pieces) {
      const dx = cx - p.x, dy = cy - p.y, dz = cz - p.z;
      const d = Math.hypot(dx, dz);
      if (d > r || d < 0.3) continue;
      const k = Math.min(1, step / d);
      p.floating = false;
      p.x += dx * k; p.z += dz * k; p.y += dy * k * 0.6;
      p.vx = dx * 0.5; p.vz = dz * 0.5; p.vy = Math.max(p.vy, 2);
      p.wx += 0.5; p.wz += 0.3;
      if (d < 1.5) p.life = Math.min(p.life, 0.2);
    }
  }
}
