// Bau eines Außenpostens (6.0, Phase 5.2): zwei Küstentürme mit Geschütz am Ufer und dahinter das Lager der Wache – Palisade mit Tor zum Meer,
// Zelte, Hütte, Feuer, Waffen, Vorräte und die Beutekiste unter dem Sonnensegel. Jeder Ort sieht anders aus: Wachposten (geschlossene Palisade,
// Wachturm, Banner der Macht), Schmugglerbucht (lückenhafter Verhau, Strohhütte, Beiboote, Netze) und Handels-Außenposten (Lagerhütte, Säcke,
// Karren, Marktstand).
//
// Hochwertige Einzelstücke kommen aus dem Hafen-Paket von Ankerglück (`harbor496d.ts`, schon im Speicher) und stehen ausnahmslos als InstancedMesh:
// alle Modelle teilen EIN Programm, einzelne Netze wären ein neues. Pfähle, Zeltbahnen, Turmruinen entstehen hier und sind je Werkstoff EIN Netz.
// Alles hängt an einer Gruppe; Hindernisse, Lichter und Bewuchs trägt der Aufrufer ein und wieder aus. Zufall nur aus der Inselkennung.
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3, type Material,
} from 'three';
import { FACTIONS, type FactionId } from '../data/factions';
import { clothGeometry, clothMaterial, clothTextures, makeClothUniforms, type ClothFlag, type FlagSpec } from '../render/flagCloth';
import type { GlowSpec } from '../render/glow';
import { toon } from '../render/toon';
import { build, colliders, type Built } from '../world/architecture';
import { factionBanner } from '../world/factionArch';
import { HARBOR_DIMS, type HarborAsset, type ModelPart } from '../world/harbor496d';
import { boxBlocker, type Blocker } from '../world/islandGround';
import type { OutpostKind } from './raidCatalog';
import { OUTPOST, type OutpostSpot } from './raidSites';

// ------------------------------------------------------------------ Netz-Sammler (ein Netz je Werkstoff)

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3(), _n = new Vector3();

/** Sammelt Rohre, Flächen und Körper mit Eckpunktfarbe (Grauwert mal Materialfarbe) in ein Netz */
class Bin {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private idx: number[] = [];
  get empty(): boolean { return !this.idx.length; }
  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: number): number {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(c, c * 0.985, c * 0.96);
    return this.pos.length / 3 - 1;
  }
  /** Rohr von a nach b mit Radien r0/r1; `tip` > 0 setzt eine Spitze dieser Länge auf */
  tube(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r0: number, r1: number, seg: number, c0: number, c1: number, tip = 0) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
    // zwei Querachsen
    let ux = Math.abs(dy) > 0.9 ? 1 : 0, uy = Math.abs(dy) > 0.9 ? 0 : 1, uz = 0;
    const d = ux * dx + uy * dy + uz * dz; ux -= d * dx; uy -= d * dy; uz -= d * dz;
    const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
    const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
    const ring = (x: number, y: number, z: number, r: number, c: number, tilt: number): number => {
      const first = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const ox = ux * ca + wx * sa, oy = uy * ca + wy * sa, oz = uz * ca + wz * sa;
        const nx = ox + dx * tilt, ny = oy + dy * tilt, nz = oz + dz * tilt, nl = Math.hypot(nx, ny, nz);
        this.v(x + ox * r, y + oy * r, z + oz * r, nx / nl, ny / nl, nz / nl, c);
      }
      return first;
    };
    const quad = (a: number, b: number) => { for (let i = 0; i < seg; i++) this.idx.push(a + i, a + i + 1, b + i, a + i + 1, b + i + 1, b + i); };
    // Umlaufsinn nach der Drehrichtung der Querachsen
    const a0 = ring(ax, ay, az, r0, c0, 0), a1 = ring(bx, by, bz, r1, c1, 0);
    quad(a0, a1);
    if (tip > 0) {
      const t0 = ring(bx, by, bz, r1, c1 * 1.25, 0.8), t1 = ring(bx + dx * tip, by + dy * tip, bz + dz * tip, r1 * 0.12, c1 * 1.5, 0.8);
      quad(t0, t1);
    } else {
      const c = this.v(bx, by, bz, dx, dy, dz, c1 * 1.15), rim = this.pos.length / 3;
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; this.v(bx + (ux * Math.cos(a) + wx * Math.sin(a)) * r1, by + (uy * Math.cos(a) + wy * Math.sin(a)) * r1, bz + (uz * Math.cos(a) + wz * Math.sin(a)) * r1, dx, dy, dz, c1 * 1.15); }
      for (let i = 0; i < seg; i++) this.idx.push(c, rim + i, rim + i + 1);
    }
  }
  /** Beidseitige Tuch- oder Schalenfläche über ein Raster (u, v je 0 … 1); Normalen aus den Nachbarpunkten */
  sheet(nu: number, nv: number, f: (u: number, v: number, out: Vector3) => void, shade: (u: number, v: number) => number, both = true) {
    const P: number[] = [], N: number[] = [], C: number[] = [];
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, e = 0.01;
      f(u, v, a);
      f(Math.min(1, u + e), v, b); f(Math.max(0, u - e), v, c); b.sub(c);
      f(u, Math.min(1, v + e), c); f(u, Math.max(0, v - e), d); c.sub(d);
      d.crossVectors(b, c);
      if (d.lengthSq() < 1e-12) d.set(0, 1, 0);
      d.normalize();
      P.push(a.x, a.y, a.z); N.push(d.x, d.y, d.z); C.push(shade(u, v));
    }
    for (const s of both ? [1, -1] : [1]) {
      const o = this.pos.length / 3;
      for (let k = 0; k < C.length; k++) this.v(P[k * 3] + N[k * 3] * 0.006 * s, P[k * 3 + 1] + N[k * 3 + 1] * 0.006 * s, P[k * 3 + 2] + N[k * 3 + 2] * 0.006 * s, N[k * 3] * s, N[k * 3 + 1] * s, N[k * 3 + 2] * s, C[k] * (s > 0 ? 1 : 0.72));
      const w = nu + 1;
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        const q = o + j * w + i;
        if (s > 0) this.idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w);
        else this.idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
      }
    }
  }
  /** Quader mit Drehung */
  block(x: number, y: number, z: number, w: number, h: number, d: number, rx: number, ry: number, rz: number, c: number) {
    const g = new BoxGeometry(w, h, d);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1));
    const o = this.pos.length / 3, P = g.attributes.position, N = g.attributes.normal, I = g.index!;
    for (let i = 0; i < P.count; i++) {
      _p.fromBufferAttribute(P, i).applyMatrix4(_m); _n.fromBufferAttribute(N, i).applyQuaternion(_q);
      // Unterkanten dunkler (Erde, Nässe)
      this.v(_p.x, _p.y, _p.z, _n.x, _n.y, _n.z, c * (P.getY(i) < 0 ? 0.78 : 1));
    }
    for (let i = 0; i < I.count; i++) this.idx.push(o + I.getX(i));
    g.dispose();
  }
  mesh(mat: Material, name: string): Mesh {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    const m = new Mesh(g, mat);
    m.name = name; m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    return m;
  }
}

const woodMat = (color = '#7A5836') => toon({ color, vertexColors: true, forge: 'fachwerk' });
const canvasMat = (color: string) => toon({ color, vertexColors: true, forge: 'segeltuch' });
const stoneMat = (color: string) => toon({ color, vertexColors: true, detail: 'stone', forge: 'mauerwerk' });

// ------------------------------------------------------------------ Bauplan

export interface OutpostLight extends GlowSpec { /** Weltkoordinaten */ wx: number; wy: number; wz: number; gyw: number }
export interface OutpostTower {
  x: number; z: number; y: number;
  /** Treffer-Zylinder: Radius und Höhe über dem Boden */
  r: number; h: number;
  /** Mündung des Geschützes (Welt) */
  muzzle: Vector3;
  intact: Object3D[];
  ruin: Object3D;
  foot: Blocker;
  ship: Blocker;
}
export interface OutpostBuild {
  group: Group;
  /** Hindernisse des Lagers für Läufer (Welt); die Türme tragen ihre eigenen */
  blockers: Blocker[];
  towers: OutpostTower[];
  chest: { x: number; y: number; z: number; yaw: number };
  /** Tor zum Meer und Mitte des Hofs (Welt) */
  gate: { x: number; z: number };
  yard: { x: number; z: number };
  /** Plätze, an denen Wellen antreten (Welt): Hütte, Zelte, hinteres Tor */
  posts: { x: number; z: number }[];
  lights: OutpostLight[];
  fire: { x: number; y: number; z: number };
  flag: ClothFlag | null;
  /** Netz des Flaggentuchs (Austausch gegen die Flagge des Siegers) */
  flagMesh: Mesh | null;
}

export interface OutpostPlan {
  spot: OutpostSpot;
  /** Inselmitte (Welt) */
  ox: number; oz: number;
  kind: OutpostKind;
  holder: FactionId | null;
  seed: number;
  /** Laufhöhe in Weltkoordinaten */
  height(x: number, z: number): number;
  /** Modelle des Hafen-Pakets (null: noch nicht geladen – dann ohne diese Stücke) */
  models: ReadonlyMap<HarborAsset, ModelPart[]> | null;
}

/** Mehr oder bessere Einzelstücke (Insel-Bausatz): liefert ein Bauer Modellteile zu einer dieser Rollen, ersetzen sie das Hafenmodell */
export type OutpostRole = 'zelt' | 'wachturm';
let kitHook: ((role: OutpostRole) => { parts: ModelPart[]; w: number; d: number; h: number; yaw: number } | null) | null = null;
export function registerOutpostKit(fn: typeof kitHook): void { kitHook = fn; }

const seeded = (seed: number) => { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

interface Prop { kind: HarborAsset; x: number; z: number; yaw: number; s: number; dy?: number; pitch?: number; roll?: number; solid?: boolean }

/** Außenposten bauen, in Teilschritten (jeder unter rund 2 ms) */
export function* buildOutpostSteps(p: OutpostPlan): Generator<void, OutpostBuild> {
  const { spot, kind, holder } = p;
  const rnd = seeded(p.seed ^ 0x5b17), cx = p.ox + spot.x, cz = p.oz + spot.z;
  const sy = Math.sin(spot.yaw), cy = Math.cos(spot.yaw);
  // Lagerraum: +z zum Meer, +x nach rechts (vom Lager aufs Meer gesehen links); Gruppe steht unrotiert in der Lagermitte
  const lx = (x: number, z: number) => x * cy + z * sy, lz = (x: number, z: number) => -x * sy + z * cy;
  const hAt = (x: number, z: number) => { const h = p.height(cx + lx(x, z), cz + lz(x, z)); return Number.isFinite(h) ? h : 0; };
  const group = new Group();
  group.name = `aussenposten:${kind}`;
  group.position.set(cx, 0, cz);
  const blockers: Blocker[] = [], lights: OutpostLight[] = [];
  const wood = new Bin(), canvas = new Bin(), trim = new Bin();
  const cloth = holder ? FACTIONS[holder].fort.cloth : '#4A1E1C';
  const wx = (x: number, z: number) => cx + lx(x, z), wz = (x: number, z: number) => cz + lz(x, z);
  const tube = (b: Bin, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, n: number, c0: number, c1: number, tip = 0) =>
    b.tube(lx(x0, z0), y0, lz(x0, z0), lx(x1, z1), y1, lz(x1, z1), r0, r1, n, c0, c1, tip);
  const light = (g: GlowSpec, x: number, z: number, base: number) => {
    lights.push({ ...g, wx: wx(x, z), wy: base + g.y, wz: wz(x, z), gyw: hAt(x, z) });
  };

  // ---------- Palisade ----------
  const R = OUTPOST.r - 0.6;
  /** Öffnungen als Winkel um die Lagermitte (0 = +z, zum Meer) mit halber Breite in Metern */
  const gaps: [number, number][] = kind === 'schmuggler' ? [[0, 5.5], [1.45, 3.4], [2.5, 2.6], [-1.9, 4.2], [-2.75, 1.8]] : kind === 'handel' ? [[0, 3.4], [2.35, 2.4], [-1.55, 4.6]] : [[0, 2.9], [2.55, 1.9]];
  const open = (a: number) => gaps.some(([g, w]) => Math.abs(Math.atan2(Math.sin(a - g), Math.cos(a - g))) * R < w);
  {
    const step = 0.43, n = Math.round((Math.PI * 2 * R) / step);
    let run: number[] = [];
    const flush = () => {
      if (run.length >= 3) {
        // Querriegel an der Innenseite, je sechs Pfähle ein Stück; dazu ein Quader als Hindernis
        for (let i = 0; i < run.length - 1; i += 6) {
          const a = run[i], b = run[Math.min(run.length - 1, i + 6)], ri = R - 0.24;
          const ax = Math.sin(a) * ri, az = Math.cos(a) * ri, bx = Math.sin(b) * ri, bz = Math.cos(b) * ri;
          const ha = hAt(ax, az), hb = hAt(bx, bz);
          for (const k of [0.75, 1.75]) tube(wood, ax, ha + k, az, bx, hb + k + (rnd() - 0.5) * 0.12, bz, 0.075, 0.07, 6, 0.78, 0.8);
          const mx = (Math.sin(a) + Math.sin(b)) * 0.5 * R, mz = (Math.cos(a) + Math.cos(b)) * 0.5 * R, len = Math.hypot(bx - ax, bz - az) * 1.03 + 0.3;
          const bl = boxBlocker(wx(mx, mz), wz(mx, mz), len, 0.5, spot.yaw + (a + b) / 2);
          bl.low = 2.5; bl.part = 'palisade';
          blockers.push(bl);
        }
      }
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI * 2;
      if (i === n || open(a)) { flush(); continue; }
      run.push(a);
      const r = R + (rnd() - 0.5) * 0.09, x = Math.sin(a) * r, z = Math.cos(a) * r, h0 = hAt(x, z);
      const H = (kind === 'schmuggler' ? 1.7 : 2.35) + rnd() * 0.45, lean = (rnd() - 0.5) * (kind === 'schmuggler' ? 0.34 : 0.1), c = 0.72 + rnd() * 0.34;
      tube(wood, x, h0 - 0.5, z, x + lean * Math.cos(a), h0 + H - 0.38, z - lean * Math.sin(a), 0.185 + rnd() * 0.03, 0.165, 7, c * 0.55, c, 0.38);
      if (i % 40 === 39) yield;
    }
  }
  yield;

  // ---------- Tor: zwei starke Pfosten, Querbalken, Fackeln, Banner ----------
  const gw = gaps[0][1];
  for (const s of [-1, 1]) {
    const x = s * (gw + 0.1), z = Math.sqrt(R * R - x * x), h0 = hAt(x, z), H = kind === 'schmuggler' ? 3.1 : 4.3;
    tube(wood, x, h0 - 0.7, z, x, h0 + H, z, 0.29, 0.24, 9, 0.6, 0.95);
    for (const k of [0.9, 2.1]) tube(trim, x, h0 + k, z, x, h0 + k + 0.13, z, 0.315, 0.315, 10, 0.55, 0.6);
    blockers.push({ x: wx(x, z), z: wz(x, z), r: 0.34 });
    // Fackel am Pfosten
    const fy = h0 + 2.35;
    tube(wood, x, fy - 0.45, z + 0.28, x, fy + 0.15, z + 0.5, 0.035, 0.055, 6, 0.6, 0.5);
    light({ kind: 'torch', x: 0, y: 0.18, z: 0, size: 0.62, pool: 5.5 }, x, z + 0.52, fy);
  }
  if (kind !== 'schmuggler') {
    const z = Math.sqrt(R * R - gw * gw), hL = hAt(-gw - 0.1, z), hR = hAt(gw + 0.1, z);
    tube(wood, -gw - 0.9, hL + 3.75, z, gw + 0.9, hR + 3.75, z, 0.17, 0.16, 8, 0.8, 0.86);
    tube(wood, -gw - 0.6, hL + 3.2, z, gw + 0.6, hR + 3.2, z, 0.1, 0.1, 7, 0.7, 0.76);
    // zwei schräge Streben
    for (const s of [-1, 1]) tube(wood, s * (gw + 0.1), (s < 0 ? hL : hR) + 2.4, z, s * (gw - 0.95), (s < 0 ? hL : hR) + 3.65, z, 0.08, 0.08, 6, 0.7, 0.8);
  }
  if (holder) for (const s of [-1, 1]) {
    const x = s * (gw + 3), z = R + 0.95, b = factionBanner(holder, 0.62), h0 = hAt(x, z);
    b.g.position.set(lx(x, z), h0 - 0.1, lz(x, z)); b.g.rotation.y = spot.yaw;
    group.add(b.g);
    blockers.push(...colliders(b, wx(x, z), wz(x, z), spot.yaw));
  }
  yield;

  // ---------- Zelte ----------
  const kitTent = kitHook?.('zelt') ?? null;
  const props: Prop[] = [];
  const kitPlaces: { x: number; z: number; yaw: number }[] = [];
  const tents: [number, number, number][] = kind === 'schmuggler' ? [[8.6, -5.4, -1.1], [10.2, 1.4, -1.6]] : kind === 'handel' ? [[9.4, -5.2, -1.05]] : [[8.2, -7.6, -0.75], [10.4, -1.6, -1.45]];
  for (const [x, z, yaw] of tents) {
    if (kitTent) { kitPlaces.push({ x, z, yaw }); blockers.push({ ...boxBlocker(wx(x, z), wz(x, z), kitTent.w * 0.86, kitTent.d * 0.86, spot.yaw + yaw), part: 'zelt_lager' }); continue; }
    tent(canvas, wood, x, z, yaw, rnd, tube, lx, lz, hAt);
    blockers.push({ ...boxBlocker(wx(x, z), wz(x, z), 2.7, 4.1, spot.yaw + yaw), part: 'zelt_lager' });
    yield;
  }

  // ---------- Beutekiste unter dem Sonnensegel ----------
  const chX = 1.2, chZ = -R + 3.2, chH = hAt(chX, chZ);
  {
    // Bohlenpodest
    for (let i = 0; i < 9; i++) wood.block(lx(chX - 1.75 + i * 0.44, chZ), chH + 0.1, lz(chX - 1.75 + i * 0.44, chZ), 0.41, 0.12, 2.7 + rnd() * 0.12, (rnd() - 0.5) * 0.02, spot.yaw + (rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.02, 0.8 + rnd() * 0.3);
    const px = 2.1, pz = 1.6, hv = 2.75, hh = 2.25;
    const posts: [number, number, number][] = [[-px, -pz, hh], [px, -pz, hh], [-px, pz, hv], [px, pz, hv]];
    for (const [ox, oz, h] of posts) { const h0 = hAt(chX + ox, chZ + oz); tube(wood, chX + ox, h0 - 0.4, chZ + oz, chX + ox, chH + h, chZ + oz, 0.075, 0.06, 7, 0.6, 0.9); blockers.push({ x: wx(chX + ox, chZ + oz), z: wz(chX + ox, chZ + oz), r: 0.14 }); }
    // Tuch: hängt zwischen den Stangen durch, vorn ein Fransensaum
    trim.sheet(14, 10, (u, v, o) => {
      const x = (u - 0.5) * 2 * (px + 0.18), z = (v - 0.5) * 2 * (pz + 0.15), sag = 0.34 * Math.sin(Math.PI * u) * (0.55 + 0.45 * Math.sin(Math.PI * v));
      const hem = v > 0.93 ? (v - 0.93) * 3.6 * (0.7 + 0.3 * Math.abs(Math.sin(u * Math.PI * 7))) : 0;
      const y = chH + hh + (hv - hh) * v - sag - hem;
      o.set(lx(chX + x, chZ + z), y, lz(chX + x, chZ + z));
    }, (u, v) => (Math.floor(u * 7) % 2 ? 1 : 0.62) * (v > 0.93 ? 0.85 : 1));
    props.push({ kind: holder ? 'prunktruhe' : 'eisentruhe', x: chX, z: chZ, yaw: 0, s: 1.25, dy: 0.16, solid: true });
    light({ kind: 'lamp', x: 0, y: 0, z: 0, size: 0.8, pool: 5 }, chX + px - 0.2, chZ + pz - 0.1, chH + hv - 0.55);
  }
  yield;

  // ---------- Lagerfeuer, Flaggenmast ----------
  const fX = -1.4, fZ = 2.6;
  const camp = build('feuer', rnd);
  const fH = hAt(fX, fZ);
  camp.g.position.set(lx(fX, fZ), fH, lz(fX, fZ)); camp.g.rotation.y = spot.yaw + 0.6;
  group.add(camp.g);
  blockers.push(...colliders(camp, wx(fX, fZ), wz(fX, fZ), spot.yaw + 0.6));
  for (const g of camp.glows ?? []) light(g, fX, fZ, fH);
  const mX = -4.4, mZ = -R + 2.6, mH = hAt(mX, mZ), mast = 9.4;
  tube(wood, mX, mH - 0.8, mZ, mX, mH + mast, mZ, 0.17, 0.09, 9, 0.7, 1);
  tube(trim, mX, mH + mast, mZ, mX, mH + mast + 0.16, mZ, 0.14, 0.14, 10, 1.2, 1.2);
  blockers.push({ x: wx(mX, mZ), z: wz(mX, mZ), r: 0.24 });
  const flagMesh = outpostFlag(holder ? { flag: 'totenkopf', color: FACTIONS[holder].fort.cloth, power: holder } : { flag: 'totenkopf', color: '#241A1C' });
  flagMesh.mesh.position.set(0.1, 0, 0);
  const pivot = new Group();
  pivot.position.set(lx(mX, mZ), mH + mast - 0.95, lz(mX, mZ));
  pivot.add(flagMesh.mesh);
  group.add(pivot);
  yield;

  // ---------- Einzelstücke je Art ----------
  const put = (k: HarborAsset, x: number, z: number, yaw: number, s = 1, o: Partial<Prop> = {}) => props.push({ kind: k, x, z, yaw, s, solid: true, ...o });
  const pile = (x: number, z: number, n: number, k: 'fass' | 'kiste') => {
    for (let i = 0; i < n; i++) { const a = rnd() * 6.28; const ox = (i % 3 - 1) * 0.98 + (rnd() - 0.5) * 0.12, oz = Math.floor(i / 3) * 0.98; if (i < 6) put(k, x + ox, z + oz, a, 0.95 + rnd() * 0.12); }
    if (n >= 3) put(k, x - 0.45, z + 0.2, rnd() * 6, 0.92, { dy: k === 'fass' ? 0.98 : 0.88, solid: false });
  };
  if (kind === 'schmuggler') {
    put('strohhuette', -7.4, -6.2, 0.75, 0.72);
    put('ruderboot', -4.5, R + 5.2, 0.5, 1); put('ruderboot', 6.6, R + 4.4, -0.35, 1);
    pile(-10.2, 1.2, 5, 'fass'); pile(4.6, -9.2, 4, 'kiste'); pile(-3.6, 9.6, 3, 'fass');
    put('tisch', 4.4, 3.4, 0.3, 1); put('hocker', 5.6, 4.1, 1, 1); put('hocker', 3.4, 4.3, 2, 1);
    put('krug', 4.3, 3.3, 0, 1.4, { dy: 0.77, solid: false });
    put('galgen', 7.2, 9.3, -0.5, 0.86);
    place('netz', -10.4, 5.4, 1.2);
  } else if (kind === 'handel') {
    put('blockhuette', -7.4, -6, 0.75, 0.92);
    put('gewuerzstand', 5.9, 5.2, -2.3, 1);
    put('karren', -8.6, 3.6, 0.5, 1); put('getreidesaecke', -10.8, 0.6, 0.3, 1.2); put('getreidesaecke', -10.1, -0.8, 1.7, 1.2); put('getreidesaecke', -10.5, -0.1, 2.3, 1.05, { dy: 0.5, solid: false });
    pile(4.8, -9.4, 6, 'kiste'); pile(9.8, 1.2, 5, 'fass'); pile(-4.4, 9.6, 4, 'kiste');
    put('anschlagbrett', 5.4, R - 2.3, 2.9, 1);
  } else {
    put('blockhuette', -7.6, -6, 0.75, 0.92);
    put('waffenstaender', -10.6, 1.2, 1.5, 1); put('waffenstaender', -10.2, 3.9, 1.25, 1);
    put('kanone', 6.1, R - 2.2, Math.PI / 2, 1);
    pile(4.7, -9.4, 5, 'kiste'); pile(-4.6, 9.8, 4, 'fass'); pile(9.6, 4.6, 3, 'kiste');
    put('anschlagbrett', -5.6, 6.4, 2.4, 1);
    put('tisch', 5.2, 0.4, 0.2, 1); put('hocker', 6.4, 0.9, 1, 1); put('hocker', 4.2, 1.2, 2, 1);
  }
  // Wachturm der Machtposten: rechts hinter dem Tor
  if (kind !== 'schmuggler') {
    const x = 9.6, z = 8.6, t = build('wachturm', rnd, 0, holder), h0 = Math.min(hAt(x - 1.5, z - 1.5), hAt(x + 1.5, z + 1.5), hAt(x, z));
    t.g.position.set(lx(x, z), h0, lz(x, z)); t.g.rotation.y = spot.yaw;
    group.add(t.g);
    blockers.push(...colliders(t, wx(x, z), wz(x, z), spot.yaw));
    for (const g of t.glows ?? []) { const c = Math.cos(0), s = Math.sin(0); light(g, x + g.x * c + g.z * s, z - g.x * s + g.z * c, h0); }
  }
  yield;

  function place(t: 'netz' | 'laterne', x: number, z: number, yaw: number) {
    const b: Built = build(t, rnd), h0 = hAt(x, z);
    b.g.position.set(lx(x, z), h0, lz(x, z)); b.g.rotation.y = spot.yaw + yaw;
    group.add(b.g);
    blockers.push(...colliders(b, wx(x, z), wz(x, z), spot.yaw + yaw));
    for (const g of b.glows ?? []) light(g, x + g.x * Math.cos(yaw) + g.z * Math.sin(yaw), z - g.x * Math.sin(yaw) + g.z * Math.cos(yaw), h0);
  }
  place('laterne', -5.1, -1.6, 0.4);
  place('laterne', 6.9, -4.1, 2.6);
  yield;

  // ---------- Küstentürme ----------
  const towers: OutpostTower[] = [];
  const stoneCol = holder ? FACTIONS[holder].fort.stone : '#8C8478';
  for (let i = 0; i < 2; i++) {
    const t = spot.towers[i], tx = p.ox + t.x, tz = p.oz + t.z, h = p.height(tx, tz), y = Number.isFinite(h) ? h : 1;
    const out = Math.atan2(t.x, t.z), k = 1.08;
    const b = build('zinnenturm', rnd, 0, holder);
    b.g.scale.setScalar(k);
    b.g.position.set(tx - cx, y, tz - cz); b.g.rotation.y = out;
    b.g.updateMatrixWorld(true);
    group.add(b.g);
    const top = 9.6 * k;
    // Fundament bis unter die Wasserlinie, dazu ein paar Uferblöcke
    const f = new Bin();
    f.tube(tx - cx, y - 5, tz - cz, tx - cx, y + 0.55, tz - cz, 4.75, 4.35, 22, 0.55, 0.9);
    for (let j = 0; j < 9; j++) { const a = out + (rnd() - 0.5) * 2.6, d = 5 + rnd() * 1.6, s = 0.7 + rnd() * 0.9; f.block(tx - cx + Math.sin(a) * d, y - 0.9 + rnd() * 0.4, tz - cz + Math.cos(a) * d, s * 1.5, s, s * 1.2, rnd() * 0.5, rnd() * 6, rnd() * 0.4, 0.55 + rnd() * 0.3); }
    const base = f.mesh(stoneMat(stoneCol), 'turm-fundament');
    group.add(base);
    // Trümmer: aufgerissener Stumpf mit gezacktem Rand, Schutt und Balken davor
    const ru = new Bin(), rw = new Bin();
    const jag = Array.from({ length: 19 }, () => 1 + rnd() * 3.4); jag[18] = jag[0];
    // die Bresche zeigt zum Meer
    const jagAt = (u: number) => { const q = u * 18, a = Math.floor(q), fr = q - a, s = fr * fr * (3 - 2 * fr); return (jag[a] * (1 - s) + jag[Math.min(18, a + 1)] * s) * (0.35 + 0.65 * Math.min(1, Math.abs(((u + 0.5) % 1) - 0.5) * 4.2)); };
    for (const [r, inw] of [[3.55, false], [2.75, true]] as const) ru.sheet(54, 5, (u, v, o) => { const a = out + (inw ? -1 : 1) * u * Math.PI * 2; const hh = jagAt(inw ? 1 - u : u); o.set(tx - cx + Math.sin(a) * r, y - 0.3 + (hh + 0.3) * v, tz - cz + Math.cos(a) * r); }, (_u, v) => 0.5 + 0.35 * v, false);
    ru.sheet(54, 1, (u, v, o) => { const a = out + u * Math.PI * 2, r = 3.55 - 0.8 * v; o.set(tx - cx + Math.sin(a) * r, y + jagAt(u), tz - cz + Math.cos(a) * r); }, () => 0.95, false);
    for (let j = 0; j < 30; j++) { const a = out + (rnd() - 0.5) * (j < 20 ? 2.4 : 6), d = j < 20 ? 1 + rnd() * 5.6 : rnd() * 2.6, s = 0.35 + rnd() * 0.75; ru.block(tx - cx + Math.sin(a) * d, y + (j < 20 ? 0.1 + rnd() * 0.5 * Math.max(0, 1 - d / 5) * 3 : 0.4 + rnd() * 0.7), tz - cz + Math.cos(a) * d, s * 1.5, s * 0.85, s * 1.1, rnd() * 3, rnd() * 6, rnd() * 3, 0.42 + rnd() * 0.45); }
    for (let j = 0; j < 5; j++) { const a = out + (rnd() - 0.5) * 2, d = 1 + rnd() * 2.6; rw.tube(tx - cx + Math.sin(a) * d, y + 0.2, tz - cz + Math.cos(a) * d, tx - cx + Math.sin(a + 0.3) * (d + 2.4), y + 0.5 + rnd() * 2.2, tz - cz + Math.cos(a + 0.3) * (d + 2.4), 0.13, 0.11, 6, 0.28, 0.22); }
    const ruin = new Group();
    ruin.add(ru.mesh(stoneMat(stoneCol), 'turm-ruine'), rw.mesh(woodMat(), 'turm-balken'));
    ruin.visible = false;
    group.add(ruin);
    props.push({ kind: 'kanone', x: 0, z: 0, yaw: out + Math.PI / 2, s: 1.35, dy: top, solid: false });
    const r = 4.1;
    towers.push({
      x: tx, z: tz, y, r, h: top + 1.4, muzzle: new Vector3(tx + Math.sin(out) * 2.3, y + top + 1.1, tz + Math.cos(out) * 2.3), intact: [b.g], ruin,
      foot: { x: tx, z: tz, r, part: 'turm_kueste' }, ship: { x: tx, z: tz, r: r + 0.6 },
    });
    yield;
  }

  // ---------- Netze und Instanzen ----------
  group.add(wood.mesh(woodMat(), 'lager-holz'));
  if (!canvas.empty) group.add(canvas.mesh(canvasMat(kind === 'schmuggler' ? '#8A7A62' : '#D6C6A2'), 'lager-zelte'));
  group.add(trim.mesh(canvasMat(cloth), 'lager-tuch'));
  yield;
  if (p.models) {
    const cannon = props.filter((q) => q.kind === 'kanone' && q.dy === towers[0].h - 1.4);
    const bins = new Map<string, Prop[]>();
    for (const q of props) { const key = cannon.includes(q) ? `turm${cannon.indexOf(q)}` : q.kind; (bins.get(key) ?? bins.set(key, []).get(key)!).push(q); }
    for (const [key, list] of bins) {
      const at = key.startsWith('turm') ? +key.slice(4) : -1;
      for (const part of p.models.get(list[0].kind) ?? []) {
        const im = new InstancedMesh(part.geo, part.mat, list.length);
        list.forEach((q, i) => {
          const tower = at >= 0 ? towers[at] : null;
          const x = tower ? tower.x - cx : lx(q.x, q.z), z = tower ? tower.z - cz : lz(q.x, q.z), y = tower ? tower.y + q.dy! : groundOf(q) + (q.dy ?? 0);
          _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(q.pitch ?? 0, tower ? q.yaw : spot.yaw + q.yaw, q.roll ?? 0)), _s.set(q.s, q.s, q.s));
          im.setMatrixAt(i, _m);
        });
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.castShadow = im.receiveShadow = true;
        im.userData.noOutline = true; im.userData.lentGeo = true;
        im.matrixAutoUpdate = false;
        im.name = `aussenposten:${key}`;
        group.add(im);
        if (at >= 0) towers[at].intact.push(im);
      }
      yield;
    }
    for (const q of props) {
      if (!q.solid) continue;
      const [w, d, h] = HARBOR_DIMS[q.kind], bl = boxBlocker(wx(q.x, q.z), wz(q.x, q.z), w * q.s * 0.84, d * q.s * 0.84, spot.yaw + q.yaw);
      if (h * q.s < 1.5) bl.low = h * q.s;
      bl.part = q.kind; // die Ortskarte zeichnet das Lager nach den Namen seiner Bauteile
      blockers.push(bl);
    }
    if (kitTent && kitPlaces.length) for (const part of kitTent.parts) {
      const im = new InstancedMesh(part.geo, part.mat, kitPlaces.length);
      kitPlaces.forEach((q, i) => { _m.compose(_p.set(lx(q.x, q.z), hAt(q.x, q.z) - 0.05, lz(q.x, q.z)), _q.setFromEuler(_e.set(0, spot.yaw + q.yaw + kitTent.yaw, 0)), _s.set(1, 1, 1)); im.setMatrixAt(i, _m); });
      im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = im.receiveShadow = true; im.matrixAutoUpdate = false; im.userData.lentGeo = true;
      group.add(im);
    }
  }
  /** Standhöhe eines Stücks: die niedrigste Stelle unter seiner Grundfläche (nichts schwebt), große Bauten höchstens 20 cm im Boden */
  function groundOf(q: Prop): number {
    const [w, d] = HARBOR_DIMS[q.kind], c = Math.cos(q.yaw), s = Math.sin(q.yaw), a = w * q.s * 0.4, b = d * q.s * 0.4, mid = hAt(q.x, q.z);
    let lo = mid;
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) lo = Math.min(lo, hAt(q.x + i * a * c + j * b * s, q.z - i * a * s + j * b * c));
    return Math.max(lo, mid - 0.2);
  }
  group.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).receiveShadow = true; });

  return {
    group, blockers, towers, lights,
    chest: { x: wx(chX, chZ), y: chH + 0.16, z: wz(chX, chZ), yaw: spot.yaw },
    gate: { x: wx(0, R), z: wz(0, R) },
    yard: { x: wx(0, -0.6), z: wz(0, -0.6) },
    posts: [[-4.6, -3], [6.2, -5.6], [7.6, 1.4], [-6.8, 5.2], [2.2, -6.4]].map(([x, z]) => ({ x: wx(x, z), z: wz(x, z) })),
    fire: { x: wx(fX, fZ), y: fH + 0.35, z: wz(fX, fZ) },
    flag: flagMesh, flagMesh: flagMesh.mesh,
  };
}

const FLAG_L = 3.1, FLAG_H = 1.9;
/** Großes Tuch am Mast: weht im Shader wie die Schiffsflaggen */
export function outpostFlag(spec: FlagSpec): ClothFlag {
  const u = makeClothUniforms(FLAG_L, FLAG_H), mat = clothMaterial(clothTextures(spec), u);
  const mesh = new Mesh(clothGeometry({ len: FLAG_L, height: FLAG_H, taper: 0.12, swallow: 0.1 }), mat);
  mesh.rotation.y = Math.PI / 2;
  mesh.userData.noOutline = true; mesh.receiveShadow = true;
  return { mesh, u, mat, ang: 0, ph: Math.random() * 6 } as ClothFlag;
}

type TubeFn = (b: Bin, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, n: number, c0: number, c1: number, tip?: number) => void;

/** Offizierszelt aus Segeltuch: durchhängender First, gespannte Bahnen mit Falten, zurückgeschlagene Klappen, Spannleinen und Heringe */
function tent(canvas: Bin, wood: Bin, tx: number, tz: number, yaw: number, rnd: () => number, tube: TubeFn, lx: (x: number, z: number) => number, lz: (x: number, z: number) => number, hAt: (x: number, z: number) => number) {
  const W = 1.62, H = 2.35 + rnd() * 0.15, L = 2.05, c = Math.cos(yaw), s = Math.sin(yaw), f0 = rnd() * 6;
  const X = (x: number, z: number) => tx + x * c + z * s, Z = (x: number, z: number) => tz - x * s + z * c;
  const y0 = hAt(tx, tz) - 0.06;
  const put = (o: Vector3, x: number, y: number, z: number) => o.set(lx(X(x, z), Z(x, z)), y0 + y, lz(X(x, z), Z(x, z)));
  const ridge = (z: number) => H - 0.16 * (1 - (z / L) ** 2);
  // zwei Dachbahnen: First bis Boden, leicht nach innen durchhängend, am Saum ausgestellt
  for (const sd of [-1, 1]) canvas.sheet(16, 9, (u, v, o) => {
    const z = (u - 0.5) * 2 * L * sd, t = v, fold = Math.sin(u * 21 + f0) * 0.022 * t * (1 - t) * 4;
    const x = sd * (W * Math.pow(t, 1.12) + (t > 0.9 ? (t - 0.9) * 1.1 : 0)), y = ridge(z) * (1 - t) - 0.13 * Math.sin(Math.PI * t) + fold;
    put(o, x, Math.max(-0.05, y), z);
  }, (u, v) => (0.98 - 0.22 * v) * (Math.abs(((u * 4) % 1) - 0.5) > 0.47 ? 0.72 : 1) * (v > 0.94 ? 0.6 : 1));
  // Rückwand
  canvas.sheet(8, 6, (u, v, o) => { const w = W * Math.pow(v, 1.12), x = (0.5 - u) * 2 * w; put(o, x, ridge(-L) * (1 - v), -L + 0.05 + 0.1 * Math.sin(Math.PI * u) * v); }, (_u, v) => 0.86 - 0.2 * v);
  // Klappen: seitlich zurückgeschlagen
  for (const sd of [-1, 1]) canvas.sheet(5, 7, (u, v, o) => { const w = W * Math.pow(v, 1.12); put(o, sd * w * (1 - u * 0.42), ridge(L) * (1 - v), L + Math.sin(u * Math.PI * 0.75) * 0.42 * v); }, (u, v) => 0.9 - 0.25 * v - 0.12 * u);
  // Innenboden: dunkle Matte
  canvas.sheet(2, 2, (u, v, o) => put(o, (u - 0.5) * W * 1.7, 0.09, (v - 0.5) * L * 1.9), () => 0.3, false);
  const T = (x0: number, a: number, z0: number, x1: number, b: number, z1: number, r0: number, r1: number, n: number, c0: number, c1: number) => tube(wood, X(x0, z0), y0 + a, Z(x0, z0), X(x1, z1), y0 + b, Z(x1, z1), r0, r1, n, c0, c1);
  T(0, 0, L - 0.02, 0, H + 0.24, L - 0.02, 0.055, 0.045, 7, 0.7, 0.95);
  T(0, 0, -L + 0.02, 0, H + 0.24, -L + 0.02, 0.055, 0.045, 7, 0.7, 0.95);
  T(0, H - 0.03, -L - 0.3, 0, H - 0.03, L + 0.3, 0.05, 0.05, 7, 0.85, 0.85);
  for (const sd of [-1, 1]) for (const z of [-L * 0.92, 0, L * 0.92]) {
    const px = sd * (W + 0.95), g = hAt(X(px, z), Z(px, z)) - y0;
    T(sd * W * 0.52, H * 0.46, z, px, g + 0.16, z, 0.011, 0.011, 4, 1.2, 1.2);
    T(px + sd * 0.05, g - 0.15, z, px - sd * 0.03, g + 0.24, z, 0.032, 0.026, 5, 0.7, 0.9);
  }
}

/** Alles freigeben, was dem Posten gehört: geliehene Modell-Netze behalten Geometrie und Material, nur ihr Instanz-Puffer verschwindet */
export function releaseInstances(root: Object3D): void {
  const lent: InstancedMesh[] = [];
  root.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh && o.userData.lentGeo) lent.push(o as InstancedMesh); });
  for (const m of lent) { m.removeFromParent(); m.dispose(); }
}
