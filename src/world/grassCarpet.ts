// 6.0 – Grasteppich um die Kamera, auf allen Inseln mit Wiese. Die Büschel, die beim Inselbau gesetzt werden, verteilen sich über die ganze Insel; aus Augenhöhe
// blieben davon einzelne Büschel auf einer glatten Fläche. Hier wandert ein festes Raster mit der Kamera: jede Zelle der Welt hat ihr eigenes, immer gleiches
// Stück Wiese (dazu je nach Fleck einen hohen Schopf oder Kraut mit Blüten), gerechnet wird nur, was neu in den Kreis kommt. Nah stehen gebogene Einzelhalme,
// nach außen gröbere Auszüge desselben Büschels, am Rand wächst alles aus dem Boden heraus. Jedes Stück steht im Ton der Wiese an seiner Stelle (`meadowTint`)
// und folgt dem Hang. Gezeichnet mit dem Material des übrigen Grases (kein neuer Shader), in vier Vierteln, damit die Hälfte hinter der Kamera wegfällt.
// Wo keine Wiese wächst, liegt Bodenstreu (`islands600/streu600.ts`): Steinchen in Nestern, Laub und Reisig unter Bäumen, Strandgut am Spülsaum. Am Fuß von Fels
// und Mauern steht beides dichter – dort tritt niemand, dort sammelt es sich: ohne diesen Saum standen Felsen und Häuser wie hingestellt auf dem Boden.
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Sphere, type Camera, type Material, type Mesh, type Object3D } from 'three';
import type { IslandStyle } from '../data/regions';
import { markShared } from '../render/dispose';
import { harborMaterial } from '../render/toon';
import { CARPET_CELL, meadowTint, TUFT, TUFTS, tuftGeo } from './grassCarpetGeo';
import type { Blocker, WalkIsland } from './islandGround';
import { sample600, type Ground600 } from './islands600/form600';
import { NEAR } from './islands600/mats600';
import { STREU, STREUS, streuGeo } from './islands600/streu600';
import { noise, vegSoftMat, type Biome } from './vegetation';

/** Bewuchs je Rasterpunkt, hängt als `userData.turf` am Wiesennetz der Insel: `veg` über 0 = Wiese (Ortskarte), `lawn` Abstand zum Wiesenrand, `wild` Dichte
 *  einzelner Büschel auf offener Erde (beide 0 … 255, `islands600/terrain600.ts`) */
export interface Turf600 { g: Ground600; veg: Int8Array; lawn: Uint8Array; wild: Uint8Array; dry: Uint8Array; style: IslandStyle }

/** Rasterweite (m), Zellen je Seite (gerade), Radius, Beginn des Auslaufens, Grenzen der Stufen nah/mittel, Neurechnungen je Bild */
export const CARPET = { cell: CARPET_CELL, n: 136, r: 40, fade: 27, near: 8, mid: 22, herb: 25, perFrame: 900, maxUp: 34, stein: 9, streu: 27 } as const;
const QUADS = 4, F = 13, FORMS = TUFTS + STREUS;
/** Feste Obergrenze je Viertel und Form (Kreisfläche ÷ Zelle mit Reserve) */
const MAX = [300, 1400, 3700, 1500, 800, 260, 1100, 900, 700];

interface Entry { owner: object; x: number; z: number; r: number; turf: Turf600; walk: WalkIsland; biome: Biome }
export interface CarpetGround { blockersNear(isl: WalkIsland, x: number, z: number): readonly Blocker[] }

/** Fester Zufall je Weltzelle (0 … 1) */
export function cellRnd(i: number, j: number, s: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Zähler und Höhenbereich je Netz bzw. Viertel (wiederverwendet: beim Gehen wird mehrmals je Sekunde geschrieben) */
const cnt = new Int32Array(QUADS * FORMS), lo = new Float32Array(QUADS), hi = new Float32Array(QUADS), tint = new Float32Array(3);
const biomeOf = (s: IslandStyle): Biome => (s === 'nebel' ? 'nord' : s === 'sturm' || s === 'schlund' ? 'klippe' : s) as Biome;
/** Abstand zur Außenkante eines Hindernisses (m, unter 0 innen) */
const gapTo = (b: Blocker, x: number, z: number): number => {
  const dx = x - b.x, dz = z - b.z;
  if (b.hw === undefined || b.hd === undefined) return Math.hypot(dx, dz) - b.r;
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), u = Math.abs(dx * c - dz * s) - b.hw, v = Math.abs(dx * s + dz * c) - b.hd;
  return u > 0 && v > 0 ? Math.hypot(u, v) : Math.max(u, v);
};
/** Art des Hindernisses für die Streu: 1 Baum (Laub darunter), 2 Kleinteil (Fass, Kiste), 0 Fels, Mauer, Haus */
const kinds = new Map<string, number>();
const kindOf = (b: Blocker): number => {
  const p = b.part ?? ''; let k = kinds.get(p);
  if (k === undefined) { k = /tanne|kiefer|zypresse|baum|palme|frangipani/.test(p) ? 1 : 0; kinds.set(p, k); }
  return k || (b.r < 0.45 ? 2 : 0);
};
/** Zellen des Kreises von innen nach außen: nach einer Landung steht zuerst das Gras um die Figur */
const RING = (() => {
  const H = CARPET.n / 2 - 1, R = CARPET.r / CARPET.cell + 1, a: number[] = [];
  for (let j = -H; j <= H; j++) for (let i = -H; i <= H; i++) if (i * i + j * j <= R * R) a.push(i + H + (j + H) * CARPET.n);
  a.sort((p, q) => { const f = (v: number): number => (v % CARPET.n - H) ** 2 + (Math.floor(v / CARPET.n) - H) ** 2; return f(p) - f(q); });
  const o = new Int16Array(a.length * 2); a.forEach((v, k) => { o[k * 2] = (v % CARPET.n) - H; o[k * 2 + 1] = Math.floor(v / CARPET.n) - H; });
  return o;
})();
const NONE = 0x7fffffff, wrap = (v: number): number => ((v % CARPET.n) + CARPET.n) % CARPET.n;

export class GrassCarpet {
  readonly group = new Group();
  private list: Entry[] = [];
  /** Festgetretene Plätze (Lager der Überfälle): dort wächst nichts */
  private bare: { owner: object; x: number; z: number; r: number }[] = [];
  /** Platt getretene Stellen, an denen die Leute eines Hafens stehen (Weltkoordinaten): der Schopf bleibt weg, kurzes Gras steht noch vereinzelt */
  private trod: readonly { x: number; z: number; r: number }[] = [];
  private meshes: InstancedMesh[] = [];
  private mat: Material | null = null;
  /** dasselbe Programm mit der Fels-Nahkachel: Steinchen bekommen Korn statt glatter Farbe */
  private matStein: Material | null = null;
  private style: IslandStyle | null = null;
  private cur: Entry | null = null;
  private ci = NaN; private cj = NaN; private wx = NaN; private wz = NaN; private wd = 0;
  private todo = false; private stale = true;
  private id = new Int32Array(CARPET.n * CARPET.n * 2).fill(NONE);
  /** je Rasterplatz zwei Einträge (Wiese, Schopf oder Kraut): x, y, z, cos·s, sin·s, sy, Hang x, Hang z, r, g, b, Form, Zufall (s = 0: leer) */
  private d = new Float32Array(CARPET.n * CARPET.n * 2 * F);
  /** Messhilfe */
  readonly stats = { cells: 0, drawn: 0, writes: 0 };

  register(owner: object, root: Object3D, x: number, z: number, r: number, walk: WalkIsland): void {
    const m = root.children.find((o) => o.userData.turf) as Mesh | undefined;
    if (!m) return;
    const turf = m.userData.turf as Turf600;
    this.list.push({ owner, x, z, r: r * 1.35, turf, walk, biome: biomeOf(turf.style) });
    this.reset();
  }
  unregister(owner: object): void {
    const i = this.list.findIndex((e) => e.owner === owner);
    if (i >= 0) { if (this.cur === this.list[i]) this.cur = null; this.list.splice(i, 1); this.reset(); }
  }
  /** Kreis ohne Gras (r = 0: wieder freigeben) */
  keepClear(owner: object, x: number, z: number, r: number): void {
    const i = this.bare.findIndex((q) => q.owner === owner);
    if (i >= 0) this.bare.splice(i, 1);
    if (r > 0) this.bare.push({ owner, x, z, r });
    this.reset();
  }
  /** 6.0: Standplätze des belebten Hafens (leer = keine); gesetzt außerhalb der Sichtweite des Teppichs */
  tread(spots: readonly { x: number; z: number; r: number }[]): void {
    if (!spots.length && !this.trod.length) return;
    this.trod = spots;
    this.reset();
  }
  /** Boden hat sich geändert (Insel kam, ging oder wurde geräumt): alles neu setzen */
  reset(): void { this.id.fill(NONE); this.todo = true; }

  private build(e: Entry): void {
    this.style = e.turf.style;
    // dieselben Lichtwerte wie der Boden darunter, gleiches Programm wie der übrige Bewuchs
    if (!this.mat) {
      // der Teppich dünnt selbst aus und ist nur knöchelhoch: Wert 2 schaltet das Ausdünnen des Bewuchses ab und lässt die Halme bis vor die Linse stehen
      const own = (look: Parameters<typeof harborMaterial>[1]): Material => { const m = harborMaterial(vegSoftMat(), look), base = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { base.call(m, sh, r); sh.uniforms.uSkThin = { value: 2 }; }; return markShared(m); };
      this.mat = own({ env: 0.48, grime: -0.6 });
      this.matStein = own({ env: 0.6, grime: -0.5, near: { tex: NEAR.erde, k: 0.8 } });
    }
    const first = !this.meshes.length;
    for (let q = 0; q < QUADS; q++) for (let v = 0; v < FORMS; v++) {
      const geo = v < TUFTS ? tuftGeo(e.turf.style, e.biome, v) : streuGeo(e.turf.style, v);
      if (!first) { this.meshes[q * FORMS + v].geometry = geo; continue; }
      const m = new InstancedMesh(geo, v === STREU.stein || v === STREU.steinfern ? this.matStein! : this.mat, MAX[v]);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.instanceColor = new InstancedBufferAttribute(new Float32Array(MAX[v] * 3), 3); m.instanceColor.setUsage(DynamicDrawUsage);
      m.name = 'grasteppich'; m.count = 0; m.castShadow = false; m.receiveShadow = true; m.boundingSphere = new Sphere(); m.matrixAutoUpdate = false;
      m.userData.noOutline = true; m.userData.instanced = true; m.layers.set(1);
      const a = m.instanceMatrix.array as Float32Array; for (let i = 15; i < a.length; i += 16) a[i] = 1;
      this.meshes.push(m); this.group.add(m);
    }
  }

  private evaluate(o: number, i: number, j: number, e: Entry, ground: CarpetGround): void {
    const d = this.d, o2 = o + F; d[o + 3] = d[o + 4] = d[o2 + 3] = d[o2 + 4] = 0;
    const S = CARPET.cell, x = (i + 0.3 + cellRnd(i, j, 1) * 0.4) * S, z = (j + 0.3 + cellRnd(i, j, 2) * 0.4) * S, lx = x - e.x, lz = z - e.z, { g, lawn, wild, dry } = e.turf;
    const u = (lx - g.x0) / g.cell, w = (lz - g.x0) / g.cell, a = Math.floor(u), b = Math.floor(w);
    if (a < 1 || b < 1 || a >= g.n - 2 || b >= g.n - 2) return;
    const k = b * g.n + a, fu = u - a, fw = w - b, at = (v: Uint8Array): number => ((v[k] * (1 - fu) + v[k + 1] * fu) * (1 - fw) + (v[k + g.n] * (1 - fu) + v[k + g.n + 1] * fu) * fw) / 255;
    // am Rand lichtet sich die Wiese über gut einen Meter, auf der Erde dahinter stehen noch einzelne Büschel
    const rnd = cellRnd(i, j, 3), edge = Math.min(1, Math.max(0, (at(lawn) - 0.16) / 0.5)), lone = rnd >= edge * 1.25;
    for (const q of this.trod) { const dx = x - q.x, dz = z - q.z; if (Math.abs(dx) < q.r && Math.abs(dz) < q.r && Math.hypot(dx, dz) / q.r < 0.55 + rnd * 0.45) return; }
    for (const q of this.bare) { const dd = Math.hypot(x - q.x, z - q.z) / q.r; if (dd < 0.7 || dd < 0.7 + rnd * 0.4) return; }
    const y = sample600(g, lx, lz);
    if (!(y > 0.7)) return;
    // Nähe zu Fels, Mauer und Haus (Saum, rund ein Meter) und zu Bäumen (Laub, bis 4,5 m)
    let rand = 9, baum = 9;
    for (const q of ground.blockersNear(e.walk, x, z)) {
      if (Math.abs(x - q.x) > q.r + 4.5 || Math.abs(z - q.z) > q.r + 4.5) continue;
      const t = kindOf(q), dd = gapTo(q, x, z);
      if (dd < (t === 0 ? 0.03 : 0.12)) return;
      if (t === 1) baum = Math.min(baum, dd); else if (t === 0) rand = Math.min(rand, dd);
    }
    // Streuung der Lage: nah an Stein und Stamm nur so weit, wie Platz ist
    const room = Math.max(0, Math.min(rand, baum) - 0.02) * 1.4;
    const saum = Math.max(0, 1 - rand / 1.15), wd = at(wild), horst = Math.min(1, Math.max(0, (noise(x / 2.4 + 17, z / 2.4, 95) - 0.36) / 0.3)), grow = cellRnd(i, j, 15) < wd * (0.08 + 0.7 * horst) + saum * Math.min(1, wd * 3) * 0.55;
    const y1 = sample600(g, lx + 0.4, lz), y2 = sample600(g, lx, lz + 0.4), lim = (v: number): number => (Number.isFinite(v) ? Math.max(-0.75, Math.min(0.75, (v - y) / 0.4)) : 0), gx = lim(y1), gz = lim(y2);
    // Flecken: höhere und kürzere Wiese wechseln weich; am ausgefransten Rand und auf Erdstellen kleiner und lückiger
    const patch = noise(x / 6.5, z / 6.5, 77) * 0.62 + noise(x / 2.3 + 9, z / 2.3, 78) * 0.38, soil = meadowTint(x, z, lx, lz, tint, 0);
    // Streu auf offenem Boden und im Saum; auf Wegen (kein Wildwuchs, höher als der Strand) liegen nur einzelne Steine
    if (lone || edge < 0.55 || saum > 0.35) {
      const sn = noise(x / 3.3 + 5, z / 3.3, 91) * 0.6 + noise(x / 1.1, z / 1.1 + 3, 92) * 0.4, steep = Math.min(1, Math.hypot(gx, gz)), beach = Math.min(1, Math.max(0, (2.7 - y) / 1.1)) * (1 - at(dry)), path = lone && wd < 0.02 && beach === 0 ? 1 : 0, open = lone ? 1 : 0.45;
      const pS = (0.07 + 0.95 * Math.min(1, Math.max(0, (sn - 0.5) / 0.2)) * (1 - path * 0.75) + saum * 0.6 + steep * 0.4) * open * (1 - beach * 0.55) * (1 - Math.min(1, Math.max(0, (steep - 0.5) / 0.2))), pL = (0.05 + 0.85 * Math.max(0, 1 - baum / 4.5) + saum * 0.3 + 0.35 * Math.max(0, noise(x / 5 + 40, z / 5, 93) - 0.6)) * (1 - beach) * (1 - path * 0.7) * open, wrack = Math.max(0, 1 - Math.abs(y - 1.25 - (noise(x / 7, z / 7, 94) - 0.5) * 0.7) / 0.42);
      const a1 = cellRnd(i, j, 17), a2 = cellRnd(i, j, 18), pq = Math.min(0.3, room), px = x + (cellRnd(i, j, 19) - 0.5) * pq, pz = z + (cellRnd(i, j, 20) - 0.5) * pq, py = y + gx * (px - x) + gz * (pz - z), yaw = cellRnd(i, j, 21) * 6.2832, s = 0.72 + cellRnd(i, j, 22) * 0.62, t = 0.84 + cellRnd(i, j, 23) * 0.32;
      if (a1 < pS) this.put(o2, px, py, pz, yaw, s, s, gx, gz, t, 1, STREU.steinfern, a2);
      else if (beach > 0.05 && a1 < pS + 0.03 + 0.7 * wrack * Math.min(1, Math.max(0, (sn - 0.44) / 0.16))) this.put(o2, px, py, pz, yaw, 0.85 + s * 0.2, 1, gx, gz, t, 1, STREU.strand, a2);
      else if (a1 > 1 - pL) this.put(o2, px, py, pz, yaw, 0.85 + s * 0.2, 1, gx, gz, t, 1, STREU.laub, a2);
    }
    if (lone && !grow) return;
    if (lone) {
      const s = 0.45 + rnd * 0.55, h = 0.4 + cellRnd(i, j, 8) * 0.55, herb = cellRnd(i, j, 16) < 0.22;
      tint[0] *= 1.12; tint[2] *= 0.9;
      // einzeln stehende Büschel: Lage über die ganze Zelle gestreut, in Horsten statt im Raster
      const q = Math.min(0.5, room), X = x + (cellRnd(i, j, 24) - 0.5) * q, Z = z + (cellRnd(i, j, 25) - 0.5) * q;
      this.put(o, X, y + gx * (X - x) + gz * (Z - z) - 0.015, Z, rnd * 6.2832 * 7, s, herb ? s : h, gx, gz, 0.9 + cellRnd(i, j, 6) * 0.2, herb ? 0.5 : 0.12, herb ? TUFT.kraut : TUFT.schopf, cellRnd(i, j, 9));
      return;
    }
    if (soil > 0.35 && cellRnd(i, j, 11) < (soil - 0.35) * 0.3) return;
    const fit = 0.62 + 0.38 * edge, yaw = cellRnd(i, j, 5) * 6.2832, s = 1 + cellRnd(i, j, 4) * 0.16, t = 0.94 + cellRnd(i, j, 6) * 0.12;
    this.put(o, x, y - 0.012, z, yaw, s, fit * (0.62 + patch * 0.95) * (1 - soil * 0.42), gx, gz, t, 0, 0, cellRnd(i, j, 9));
    // dazu hohe Schöpfe in Gruppen oder Klee und Blüten in Nestern
    const t10 = cellRnd(i, j, 10), nest = noise(x / 4.2 + 31, z / 4.2, 81);
    const tall = t10 < Math.max(0.03, (patch - 0.44) * 0.9, saum * 0.5) * edge, herb = !tall && t10 > 1 - Math.max(0.035, (nest - 0.52) * 1.5, soil * 0.3) * edge;
    if ((!tall && !herb) || d[o2 + 3] !== 0 || d[o2 + 4] !== 0) return;
    const q = Math.min(0.36, room), X = x + (cellRnd(i, j, 12) - 0.5) * q, Z = z + (cellRnd(i, j, 13) - 0.5) * q;
    if (tall) this.put(o2, X, y + gx * (X - x) + gz * (Z - z) - 0.02, Z, yaw + 2, 0.8 + cellRnd(i, j, 7) * 0.5, fit * (0.75 + cellRnd(i, j, 8) * 0.5), gx, gz, t, 0.15, TUFT.schopf, cellRnd(i, j, 14));
    else this.put(o2, X, y + gx * (X - x) + gz * (Z - z) - 0.012, Z, yaw + 2, 0.85 + cellRnd(i, j, 7) * 0.3, 0.85 + cellRnd(i, j, 8) * 0.4, gx, gz, t, 0.7, TUFT.kraut, cellRnd(i, j, 14));
  }
  /** Eintrag schreiben; `own` = wie weit die Form bei ihren eigenen Farben bleibt (Blüten) */
  private put(o: number, x: number, y: number, z: number, yaw: number, s: number, sy: number, gx: number, gz: number, t: number, own: number, form: number, rnd: number): void {
    const d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = Math.cos(yaw) * s; d[o + 4] = Math.sin(yaw) * s; d[o + 5] = sy; d[o + 6] = gx; d[o + 7] = gz;
    for (let q = 0; q < 3; q++) d[o + 8 + q] = (tint[q] + (1 - tint[q]) * own) * t;
    d[o + 11] = form; d[o + 12] = rnd;
  }

  /** Je Bild nach der Kamera. `detail` = Sichtweite der Grafikstufe (0,4 … 1,25), `on` = zu Fuß oder nah am Boden */
  update(cam: Camera, ground: CarpetGround, detail: number, on: boolean): void {
    const p = cam.position;
    let e: Entry | null = null, best = Infinity;
    if (on && detail > 0.3) for (const q of this.list) { const dd = Math.hypot(p.x - q.x, p.z - q.z) - q.r; if (dd < CARPET.r && dd < best) { best = dd; e = q; } }
    if (e) { const y = sample600(e.turf.g, p.x - e.x, p.z - e.z); if (p.y - Math.max(0, Number.isFinite(y) ? y : 0) > CARPET.maxUp) e = null; }
    if (!e) { if (this.group.visible) { this.group.visible = false; this.stale = true; } return; }
    this.group.visible = true;
    if (this.cur !== e) { this.cur = e; this.reset(); this.stale = true; }
    if (this.style !== e.turf.style) { this.build(e); this.stale = true; }
    const S = CARPET.cell, ci = Math.floor(p.x / S), cj = Math.floor(p.z / S), dt = Math.min(1, detail);
    if (ci === this.ci && cj === this.cj && !this.todo && !this.stale && dt === this.wd) return;
    this.ci = ci; this.cj = cj;
    const id = this.id;
    let left: number = CARPET.perFrame, open = false, fresh = false;
    for (let q = 0; q < RING.length; q += 2) {
      // Weltzelle → Rasterplatz (umlaufend, damit beim Gehen nur Ränder neu gerechnet werden)
      const i = ci + RING[q], j = cj + RING[q + 1], k = wrap(j) * CARPET.n + wrap(i);
      if (id[k * 2] === i && id[k * 2 + 1] === j) continue;
      if (left-- <= 0) { open = true; break; }
      id[k * 2] = i; id[k * 2 + 1] = j; this.evaluate(k * 2 * F, i, j, e, ground); this.stats.cells++; fresh = true;
    }
    this.todo = open;
    // Neu geschrieben wird erst nach einem guten Schritt: dazwischen kommen nur Zellen am Rand dazu, wo ohnehin alles auf null geschrumpft ist
    const far = !(Math.hypot(p.x - this.wx, p.z - this.wz) < 0.9);
    if (far || this.stale || dt !== this.wd || (fresh && (open || !Number.isFinite(this.wx) || this.late))) this.write(p.x, p.z, dt);
    this.late = open; this.stale = false;
  }
  private late = false;

  private write(px: number, pz: number, detail: number): void {
    const d = this.d, n = CARPET.n * CARPET.n * 2, k = 0.45 + 0.55 * detail, R = CARPET.r * k, F0 = CARPET.fade * k, N0 = CARPET.near * k, M0 = CARPET.mid * k, H0 = CARPET.herb * k, S0 = CARPET.stein * k, L0 = CARPET.streu * k;
    this.wx = px; this.wz = pz; this.wd = detail;
    cnt.fill(0); lo.fill(1e9); hi.fill(-1e9);
    for (let e = 0; e < n; e++) {
      const o = e * F, c = d[o + 3], s = d[o + 4];
      if (c === 0 && s === 0) continue;
      const dx = d[o] - px, dz = d[o + 2] - pz, r2 = dx * dx + dz * dz;
      if (r2 > R * R) continue;
      const r = Math.sqrt(r2), rnd = d[o + 12];
      let v = d[o + 11], f = r < F0 ? 1 : 1 - (r - F0) / (R - F0);
      if (v === TUFT.kraut) f = Math.min(f, (H0 - r) / 5); else if (v >= TUFTS) f = Math.min(f, (L0 - r) / 7);
      // nach außen lichtet sich der Teppich, jedes Stück schrumpft über eine eigene kurze Strecke in den Boden: keine Kante
      f = Math.min(1, f * 1.7 - rnd * 0.7);
      if (f <= 0.02 || rnd > 0.4 + 0.6 * detail) continue;
      if (v === 0) { const rr = r + (rnd - 0.5) * 3; v = rr < N0 ? TUFT.nah : rr < M0 ? TUFT.mittel : TUFT.fern; }
      else if (v === STREU.steinfern && r + rnd * 2 < S0) v = STREU.stein;
      const q = (dx > 0 ? 1 : 0) + (dz > 0 ? 2 : 0), w = q * FORMS + v, i = cnt[w];
      if (i >= MAX[v]) continue;
      cnt[w] = i + 1;
      const m = this.meshes[w], a = m.instanceMatrix.array as Float32Array, t = i * 16, sy = d[o + 5] * f, gx = d[o + 6], gz = d[o + 7], C = c * (0.6 + 0.4 * f), Q = s * (0.6 + 0.4 * f);
      // Scherung statt Drehung: die Wurzeln liegen auf dem Hang, die Halme (und ihre Normalen) folgen der Bodennormale
      a[t] = C; a[t + 1] = gx * C - gz * Q; a[t + 2] = -Q; a[t + 4] = -gx * sy; a[t + 5] = sy; a[t + 6] = -gz * sy; a[t + 8] = Q; a[t + 9] = gx * Q + gz * C; a[t + 10] = C;
      a[t + 12] = d[o]; a[t + 13] = d[o + 1]; a[t + 14] = d[o + 2];
      const col = m.instanceColor!.array as Float32Array; col[i * 3] = d[o + 8]; col[i * 3 + 1] = d[o + 9]; col[i * 3 + 2] = d[o + 10];
      if (d[o + 1] < lo[q]) lo[q] = d[o + 1]; if (d[o + 1] > hi[q]) hi[q] = d[o + 1];
    }
    let sum = 0;
    for (let q = 0; q < QUADS; q++) for (let v = 0; v < FORMS; v++) {
      const w = q * FORMS + v, m = this.meshes[w], c = cnt[w]; m.count = c; m.visible = c > 0; sum += c;
      if (!c) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, c * 16); m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.clearUpdateRanges(); m.instanceColor!.addUpdateRange(0, c * 3); m.instanceColor!.needsUpdate = true;
      const h = (v === 0 ? N0 + 1.5 : v === 1 ? M0 + 1.5 : v === STREU.stein ? S0 + 1 : v >= TUFTS ? L0 : R) / 2, B = m.boundingSphere!; B.center.set(px + (q & 1 ? h : -h), (lo[q] + hi[q]) / 2 + 0.4, pz + (q & 2 ? h : -h)); B.radius = Math.hypot(h, h, (hi[q] - lo[q]) / 2 + 1) + 1;
    }
    this.stats.drawn = sum; this.stats.writes++;
  }
}

export const grassCarpet = new GrassCarpet();
