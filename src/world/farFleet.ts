// Schiffe am Horizont (Update 6.0): Konvois, Verbände und Ereignis-Schiffe, die jenseits der Schiffs-Reichweite nur als Daten fahren, stehen als dunstige
// Silhouetten auf der Kimm – Rumpf mit hellem Batterieband, Masten und gebrasste Segel mit Licht- und Schattenseite. Sobald das echte Schiff gebaut ist, meldet der Aufrufer es nicht mehr an und die
// Silhouette weicht ihm am selben Ort. Alle zusammen sind drei Zeichenaufrufe (Rümpfe, helles und beschattetes Tuch) mit dem Programm der Insel-Silhouetten.
// Die Eckpunkte werden fünfmal je Sekunde in feste Felder geschrieben; je Bild entsteht nichts Neues.
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Mesh, type MeshBasicMaterial } from 'three';
import { SHIP_CLASSES } from '../data/ships';
import { markShared } from '../render/dispose';
import { horizonMaterial } from './islandHorizon';
import type { PutPoint } from './farBattle';

export const FAR_FLEET = {
  /** höchstens so viele Silhouetten; Sichtweite (m) */
  max: 24, range: 4300,
  /** Eckpunkte neu schreiben alle … s; Zeitmaß, mit dem eine Silhouette ihrer Daten-Lage folgt (s); Sprung ab … m */
  every: 0.2, follow: 1.6, jump: 260,
  /** Brasswinkel der Rahen: von der Seite stehen die Segel nie auf der Kante */
  brace: 0.62,
  /** Segelbahn (−1 … 1 quer), ab der das Tuch im eigenen Schatten liegt */
  shade: 0.22,
} as const;

type Layer = 'hull' | 'sail' | 'dim';
/** Bauplan der Silhouette einer Klasse (m): Eckpunkte x, y, z und Dreiecke für Rumpf, besonntes Tuch (samt Batterieband) und Tuch im Schatten */
export interface FarShape { hull: Float32Array; hullIdx: Uint16Array; sail: Float32Array; sailIdx: Uint16Array; dim: Float32Array; dimIdx: Uint16Array; top: number }

/** Silhouette aus Länge, Breite und Mastlagen der Klasse (rein, einmal je Klasse) */
export function farShape(tier: number): FarShape {
  const c = SHIP_CLASSES[Math.max(0, Math.min(SHIP_CLASSES.length - 1, tier))], L = c.L, W = c.W;
  const deck = 1.1 + W * 0.3, castle = W * 0.32, top = 6 + L * 0.76;
  const h: number[] = [], hi: number[] = [], s: number[] = [], si: number[] = [], d: number[] = [], di: number[] = [];
  // Rumpf: fünf Spanten von Bug bis Heck
  const st: [number, number, number][] = [[0.5, 0.03, deck + 1.3], [0.34, 0.36, deck + 0.4], [0, 0.5, deck], [-0.24, 0.48, deck + castle * 0.55], [-0.5, 0.36, deck + castle]];
  for (const [z, w, y] of st) h.push(-w * W, y, z * L, w * W, y, z * L, -w * W * 0.75, -1.6, z * L * 0.94, w * W * 0.75, -1.6, z * L * 0.94);
  for (let k = 0; k < st.length - 1; k++) {
    const a = k * 4, b = a + 4;
    hi.push(a, a + 2, b, b, a + 2, b + 2, a + 1, b + 1, a + 3, b + 1, b + 3, a + 3, a, b, a + 1, a + 1, b, b + 1);
  }
  // Batterieband beiderseits, knapp vor der Bordwand
  for (const side of [-1, 1]) {
    const v = s.length / 3;
    for (const [z, w, y] of st) { const x = side * (w * W * 0.96 + 0.12), lo = deck * 0.42; s.push(x, lo, z * L * 0.985, x, lo + Math.min(1.1, (y - lo) * 0.42), z * L * 0.985); }
    for (let k = 0; k < st.length - 1; k++) { const a = v + k * 2; si.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
  const e = (st.length - 1) * 4;
  hi.push(e, e + 2, e + 1, e + 1, e + 2, e + 3);
  const quad = (o: number[], oi: number[], p: number[]) => { const n = o.length / 3; o.push(...p); oi.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); };
  // Bugspriet und Masten (gekreuzte Streifen)
  quad(h, hi, [0, deck + 0.4, L * 0.44, 0, deck + 1.3, L * 0.44, 0, deck + L * 0.13, L * 0.7, 0, deck + L * 0.13 + 0.5, L * 0.7]);
  const cb = Math.cos(FAR_FLEET.brace), sb = Math.sin(FAR_FLEET.brace), n = c.masts.length;
  c.masts.forEach((m, i) => {
    const z = m * L, H = top * (n < 3 ? 1 : i === n - 1 ? 0.8 : i === 0 ? 0.92 : 1), r = 0.2 + W * 0.02;
    quad(h, hi, [-r, deck, z, r, deck, z, -r * 0.5, H, z, r * 0.5, H, z]);
    quad(h, hi, [0, deck, z - r, 0, deck, z + r, 0, H, z - r * 0.5, 0, H, z + r * 0.5]);
    // drei Rahsegel, nach oben schmaler, in der Mitte nach vorn gebauscht
    for (const [y0, y1, w0, w1] of [[0.24, 0.5, 1.02, 0.92], [0.53, 0.76, 0.86, 0.7], [0.79, 0.96, 0.62, 0.46]] as const) {
      // zwei Bahnen: die Luvseite im Licht, die Leeseite im Schatten des eigenen Bauchs
      for (const [o, oi, u0, u1] of [[s, si, -1, FAR_FLEET.shade], [d, di, FAR_FLEET.shade, 1]] as const) {
        const v = o.length / 3;
        for (let q = 0; q < 3; q++) {
          const u = q / 2, w = (w0 + (w1 - w0) * u) * W * 0.95, y = deck + (y0 + (y1 - y0) * u) * (H - deck);
          for (const c of [u0, u1]) { const b = ((q === 1 ? 0.13 : 0.02) + 0.1 * (1 - c * c)) * W; o.push(c * w * cb + b * sb, y, z - c * w * sb + b * cb); }
        }
        oi.push(v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 2, v + 3, v + 4, v + 4, v + 3, v + 5);
      }
    }
  });
  return { hull: new Float32Array(h), hullIdx: new Uint16Array(hi), sail: new Float32Array(s), sailIdx: new Uint16Array(si), dim: new Float32Array(d), dimIdx: new Uint16Array(di), top };
}

interface FarShip { key: string; on: boolean; seen: boolean; x: number; z: number; h: number; tx: number; tz: number; th: number; tier: number; sails: boolean }

interface FarNet { mesh: Mesh; pos: Float32Array; idx: Uint16Array; mat: MeshBasicMaterial }

const HULL = new Color(0.13, 0.1, 0.075), CLOTH = new Color(0.5, 0.45, 0.36), CLOTH_DIM = new Color(0.23, 0.22, 0.2), NIGHT = new Color(0.02, 0.03, 0.06);

export class FarFleet {
  readonly root = new Group();
  private readonly list: FarShip[] = Array.from({ length: FAR_FLEET.max }, () => ({ key: '', on: false, seen: false, x: 0, z: 0, h: 0, tx: 0, tz: 0, th: 0, tier: 0, sails: true }));
  private readonly shapes: FarShape[];
  private readonly hull: FarNet;
  private readonly sail: FarNet;
  private readonly dim: FarNet;
  private t = 0;
  private dirty = false;
  /** Zähler (Prüfungen): Silhouetten, die gerade stehen */
  count = 0;

  constructor() {
    this.root.name = 'farFleet';
    this.shapes = SHIP_CLASSES.map((_, i) => farShape(i));
    const make = (k: Layer): FarNet => {
      const nv = Math.max(...this.shapes.map((s) => s[k].length)) * FAR_FLEET.max, ni = Math.max(...this.shapes.map((s) => s[`${k}Idx`].length)) * FAR_FLEET.max;
      const g = markShared(new BufferGeometry()), pos = new Float32Array(nv), idx = new Uint16Array(ni), mat = horizonMaterial();
      g.setAttribute('position', new BufferAttribute(pos, 3).setUsage(DynamicDrawUsage));
      g.setIndex(new BufferAttribute(idx, 1).setUsage(DynamicDrawUsage));
      g.setDrawRange(0, 0);
      const mesh = new Mesh(g, mat);
      mesh.userData.noOutline = true; mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.visible = false;
      this.root.add(mesh);
      return { mesh, pos, idx, mat };
    };
    this.hull = make('hull'); this.sail = make('sail'); this.dim = make('dim');
  }

  /** Neue Bestandsaufnahme (einmal je Sekunde): danach `add` für jedes Schiff ohne echtes Modell, zum Schluss `end` */
  begin() { for (const q of this.list) q.seen = false; }

  add(key: string, x: number, z: number, heading: number, tier: number, sails = true) {
    let free: FarShip | null = null;
    for (const q of this.list) {
      if (q.on && q.key === key) { q.seen = true; q.tx = x; q.tz = z; q.th = heading; q.sails = sails; return; }
      if (!q.on) free ??= q;
    }
    if (!free) return;
    free.key = key; free.on = free.seen = true; free.x = free.tx = x; free.z = free.tz = z; free.h = free.th = heading; free.tier = tier; free.sails = sails;
    this.dirty = true;
  }

  end() { for (const q of this.list) if (q.on && !q.seen) { q.on = false; q.key = ''; this.dirty = true; } }

  /** Ein Bild: `light` 0 … 1 (Tageslicht), `fog` = Farbe des Dunstes */
  frame(dt: number, light: number, fog: Color) {
    this.hull.mat.color.copy(HULL).multiplyScalar(0.25 + 0.75 * light).lerp(fog, 0.16).lerp(NIGHT, 0.55 * (1 - light));
    this.sail.mat.color.copy(CLOTH).multiplyScalar(0.12 + 0.88 * light).lerp(fog, 0.1).lerp(NIGHT, 0.5 * (1 - light));
    this.dim.mat.color.copy(CLOTH_DIM).multiplyScalar(0.12 + 0.88 * light).lerp(fog, 0.12).lerp(NIGHT, 0.5 * (1 - light));
    this.t -= dt;
    if (this.t > 0 && !this.dirty) return;
    const step = this.dirty ? 0 : FAR_FLEET.every - this.t;
    this.t = FAR_FLEET.every; this.dirty = false;
    this.write(step);
  }

  private write(dt: number) {
    const k = 1 - Math.exp(-dt / FAR_FLEET.follow);
    let n = 0;
    for (const q of this.list) {
      if (!q.on) continue;
      n++;
      if (Math.hypot(q.tx - q.x, q.tz - q.z) > FAR_FLEET.jump) { q.x = q.tx; q.z = q.tz; q.h = q.th; }
      q.x += (q.tx - q.x) * k; q.z += (q.tz - q.z) * k; q.h += Math.atan2(Math.sin(q.th - q.h), Math.cos(q.th - q.h)) * k;
    }
    this.count = n;
    this.fill(this.hull, 'hull'); this.fill(this.sail, 'sail'); this.fill(this.dim, 'dim');
  }

  /** Eine Schicht aller Silhouetten in ihre festen Felder schreiben */
  private fill(o: FarNet, k: Layer) {
    let v = 0, i = 0;
    for (const q of this.list) {
      if (!q.on || (k !== 'hull' && !q.sails)) continue;
      const F = this.shapes[q.tier] ?? this.shapes[0], P = k === 'hull' ? F.hull : k === 'sail' ? F.sail : F.dim, I = k === 'hull' ? F.hullIdx : k === 'sail' ? F.sailIdx : F.dimIdx, sh = Math.sin(q.h), ch = Math.cos(q.h);
      for (let j = 0; j < I.length; j++) o.idx[i++] = I[j] + v;
      for (let j = 0; j < P.length; j += 3) { const x = P[j], z = P[j + 2], a = v++ * 3; o.pos[a] = q.x + x * ch + z * sh; o.pos[a + 1] = P[j + 1]; o.pos[a + 2] = q.z - x * sh + z * ch; }
    }
    const g = o.mesh.geometry;
    o.mesh.visible = i > 0;
    g.setDrawRange(0, i);
    if (i > 0) { g.getAttribute('position').needsUpdate = true; g.getIndex()!.needsUpdate = true; }
  }

  /** Hecklaternen bei Nacht als warme Punkte (Leuchtwolke von `WorldEventView`); `n` = nächster freier Platz */
  lanterns(n: number, night: number, camX: number, camZ: number, put: PutPoint): number {
    if (night < 0.2) return n;
    for (const q of this.list) {
      if (!q.on) continue;
      const c = SHIP_CLASSES[q.tier] ?? SHIP_CLASSES[0], x = q.x - Math.sin(q.h) * c.L * 0.5, z = q.z - Math.cos(q.h) * c.L * 0.5;
      n = put(n, x, 2.4 + c.W * 0.7, z, 1.7 * night, 0.95 * night, 0.38 * night, 1.6, 0.0042, Math.hypot(x - camX, z - camZ));
    }
    return n;
  }
}
