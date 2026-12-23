// Darstellung der Massentruppen (Update 6.0): je Körper vier Entfernungsstufen als `InstancedMesh`, gebeugt auf der Grafikkarte (`troopShader.ts`), Netze
// und Bewegungen aus dem gemeinsamen Paket (`troopKit.ts`), Bewegung je Kopf in `troopAnim.ts`. Kein Skelett, keine Einzel-KI, nichts Neues je Bild.
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Object3D, Sphere, Vector3, type BufferAttribute, type Material } from 'three';
import { TROOP_TYPES, type TroopType } from '../../data/troops';
import { disposeObject } from '../../render/dispose';
import { registerWarmWorld } from '../../render/shaderPool';
import { Fallen, FALLEN, SquadAnim, type Head, type HeadGround, type TroopView } from './troopAnim';
import { hatFor, loadTroopKit, setTroopBlocks, TROOP_LODS, troopGeometry, troopIndex, troopKit, type TroopBody, type TroopKit, type TroopLod, type TroopPalette, type TroopParts } from './troopKit';
import { bindTroopKit, plainPalette, troopMaterial } from './troopShader';
import { LandingBoats, type BoatPose } from './landingBoat';

export type { TroopPalette } from './troopKit';
export type { TroopView } from './troopAnim';
export { formationOffset, syncView, viewOfSquad } from './troopAnim';

/** Höchstzahl Instanzen je Typ (alle Köpfe eines Typs + Gefallene), Standard */
const CAP = 150;
/** Entfernungsstufen: Grenzen in Metern mit Spielraum (ein Mann auf der Grenze springt nicht hin und her); Plätze der nahen Stufen */
export const TROOP_LOD = {
  /** ab hier (m) mittel, fern, fernst */
  mid: 7, far: 17, horizon: 42, hyst: 0.08,
  /** Plätze der vorderen drei Stufen; ist eine voll, zeigt der Nächste die gröbere */
  cap: [24, 90, 150] as readonly number[],
  /** erste Stufe ohne Schatten */
  noShadow: 3,
};
const LODS = TROOP_LODS.length, LAST = LODS - 1;

/** Entfernungsstufe eines Kopfes: `now` = bisherige Stufe */
export function troopLod(d: number, now: number): TroopLod {
  const h = TROOP_LOD.hyst;
  // jede Grenze liegt für den, der schon davor steht, etwas weiter draußen als für den, der von hinten kommt
  if (d < TROOP_LOD.mid * (now < 1 ? 1 + h : 1 - h)) return 0;
  if (d < TROOP_LOD.far * (now < 2 ? 1 + h : 1 - h)) return 1;
  return d < TROOP_LOD.horizon * (now < 3 ? 1 + h : 1 - h) ? 2 : 3;
}

// ---------- Netz-Sätze ----------

interface Range { start: number; count: number }

/**
 * Vier Netze eines Körpers (nah, mittel, fern, fernst) mit Platz für `cap` Köpfe. Die Eckpunkte gehören allen gemeinsam (`troopGeometry`), eigen sind nur die
 * Instanz-Daten. Sätze werden nie freigegeben, sondern gehen nach Gebrauch in einen Vorrat zurück (`release`).
 */
class LodSet {
  readonly mesh: InstancedMesh[] = [];
  private readonly anim: InstancedBufferAttribute[] = [];
  private readonly range: Range[] = [];
  private readonly min = TROOP_LODS.map(() => new Vector3());
  private readonly max = TROOP_LODS.map(() => new Vector3());
  private readonly n = TROOP_LODS.map(() => 0);

  constructor(kit: TroopKit, readonly body: TroopBody, readonly cap: number) {
    for (const lod of TROOP_LODS) {
      const c = Math.min(cap, TROOP_LOD.cap[lod] ?? cap);
      const geo = troopGeometry(kit, body, lod, { hat: null });
      const anim = new InstancedBufferAttribute(new Float32Array(c * 4), 4);
      anim.setUsage(DynamicDrawUsage);
      geo.setAttribute('aAnim', anim);
      const m = new InstancedMesh(geo, undefined as unknown as Material, c);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.instanceColor = new InstancedBufferAttribute(new Float32Array(c * 3).fill(1), 3).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      m.count = 0; m.visible = false;
      m.boundingSphere = new Sphere();
      m.receiveShadow = true;
      m.userData.noOutline = true; m.userData.instanced = true;
      m.name = `truppen_${body}_${lod}`;
      this.mesh.push(m); this.anim.push(anim);
      for (let k = 0; k < 3; k++) this.range.push({ start: 0, count: 0 });
    }
  }

  /** Uniform, Hut, Teile und Schatten einstellen (nur Zeiger, keine neuen Daten) */
  dress(kit: TroopKit, mat: Material, parts: TroopParts, shadows: boolean) {
    this.mesh.forEach((m, lod) => {
      m.material = mat;
      m.geometry.setIndex(troopIndex(kit, this.body, lod as TroopLod, parts));
      // ferne Männer werfen keinen Schatten: er wäre kleiner als ein Bildpunkt der Schattenkarte
      m.castShadow = shadows && lod < TROOP_LOD.noShadow;
    });
  }

  begin() { for (let l = 0; l < LODS; l++) { this.n[l] = 0; this.min[l].setScalar(Infinity); this.max[l].setScalar(-Infinity); } }

  /** Einen Kopf eintragen; ist die gewünschte Stufe voll, rückt er in die gröbere. `p` = Überschlag um die Querachse mit Drehpunkt-Höhe `pv` */
  put(lod: number, x: number, y: number, z: number, yaw: number, size: number, a: number, b: number, m: number, face: number, build: number, tone: number, p = 0, pv = 0) {
    while (lod < LODS && this.n[lod] >= this.mesh[lod].instanceMatrix.count) lod++;
    if (lod > LAST) return;
    const i = this.n[lod]++, M = this.mesh[lod].instanceMatrix.array as Float32Array, o = i * 16;
    const c = Math.cos(yaw) * size, s = Math.sin(yaw) * size;
    if (p === 0) {
      M[o] = c; M[o + 1] = 0; M[o + 2] = -s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = size; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = s; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z;
    } else {
      // erst um die Querachse der Figur, dann in die Blickrichtung; der Drehpunkt (Körpermitte) bleibt auf der Flugbahn
      const cp = Math.cos(p), sp = Math.sin(p);
      M[o] = c; M[o + 1] = 0; M[o + 2] = -s; M[o + 3] = 0;
      M[o + 4] = s * sp; M[o + 5] = size * cp; M[o + 6] = c * sp; M[o + 7] = 0;
      M[o + 8] = s * cp; M[o + 9] = -size * sp; M[o + 10] = c * cp; M[o + 11] = 0;
      M[o + 12] = x - M[o + 4] * pv; M[o + 13] = y + pv * size - M[o + 5] * pv; M[o + 14] = z - M[o + 6] * pv;
    }
    M[o + 15] = 1;
    this.traits(lod, i, x, y, z, a, b, m, face, build, tone);
  }

  /** Einen Menschen mit freier Lage eintragen (Floß auf den Wellen: es nickt und krängt) */
  putAt(lod: number, at: Matrix4, a: number, b: number, m: number, face: number, build: number, tone: number) {
    while (lod < LODS && this.n[lod] >= this.mesh[lod].instanceMatrix.count) lod++;
    if (lod > LAST) return;
    const i = this.n[lod]++, e = at.elements;
    at.toArray(this.mesh[lod].instanceMatrix.array as Float32Array, i * 16);
    this.traits(lod, i, e[12], e[13], e[14], a, b, m, face, build, tone);
  }

  private traits(lod: number, i: number, x: number, y: number, z: number, a: number, b: number, m: number, face: number, build: number, tone: number) {
    const A = this.anim[lod].array as Float32Array, q = i * 4;
    A[q] = a + 2; A[q + 1] = b + 2; A[q + 2] = m; A[q + 3] = face + build * 0.9;
    const C = this.mesh[lod].instanceColor!.array as Float32Array, r = i * 3;
    C[r] = tone; C[r + 1] = tone; C[r + 2] = tone;
    const lo = this.min[lod], hi = this.max[lod];
    if (x < lo.x) lo.x = x; if (y < lo.y) lo.y = y; if (z < lo.z) lo.z = z;
    if (x > hi.x) hi.x = x; if (y > hi.y) hi.y = y; if (z > hi.z) hi.z = z;
  }

  end() {
    for (let l = 0; l < LODS; l++) {
      const m = this.mesh[l], n = this.n[l];
      m.count = n; m.visible = n > 0;
      if (!n) continue;
      const lo = this.min[l], hi = this.max[l];
      // Mitte auf Brusthöhe, 1,7 m Zuschlag für Waffen, Arme und Überschläge
      m.boundingSphere!.center.set((lo.x + hi.x) / 2, (lo.y + hi.y) / 2 + 0.9, (lo.z + hi.z) / 2);
      m.boundingSphere!.radius = Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) / 2 + 1.7;
      this.upload(m.instanceMatrix, n * 16, l * 3); this.upload(m.instanceColor!, n * 3, l * 3 + 1); this.upload(this.anim[l], n * 4, l * 3 + 2);
    }
  }

  /** Nur die belegten Plätze hochladen */
  private upload(a: BufferAttribute, count: number, k: number) {
    const r = this.range[k];
    r.start = 0; r.count = count;
    a.updateRanges.length = 0; a.updateRanges.push(r);
    a.needsUpdate = true;
  }

  get drawn(): number { let c = 0; for (const n of this.n) c += n; return c; }
  get calls(): number { let c = 0; for (const m of this.mesh) if (m.visible) c++; return c; }
  /** Gezeichnete Dreiecke (ohne Schatten) */
  get triangles(): number { let t = 0; for (const m of this.mesh) if (m.visible) t += (m.geometry.index!.count / 3) * m.count; return t; }
}

const spareSets = new Map<string, LodSet[]>();
/** Alle je angelegten Sätze (Speicher-Angabe der Prüfungen) */
const allSets: LodSet[] = [];
function takeSet(kit: TroopKit, body: TroopBody, cap: number): LodSet {
  const hit = spareSets.get(`${body}:${cap}`)?.pop();
  if (hit) return hit;
  const s = new LodSet(kit, body, cap);
  allSets.push(s);
  return s;
}
function releaseSet(s: LodSet) {
  for (const m of s.mesh) { m.removeFromParent(); m.count = 0; m.visible = false; }
  const key = `${s.body}:${s.cap}`, l = spareSets.get(key);
  if (l) l.push(s); else spareSets.set(key, [s]);
}

/** Speicher der Massentruppen in Bytes: gemeinsames Paket (Netze, Bewegungen, Bilder) und Instanz-Daten aller Sätze */
export function troopMemory() {
  const k = troopKit();
  let inst = 0;
  for (const s of allSets) for (const m of s.mesh) inst += m.instanceMatrix.array.byteLength + m.instanceColor!.array.byteLength + (m.geometry.getAttribute('aAnim') as BufferAttribute).array.byteLength;
  return { netze: k?.bytes.netze ?? 0, bewegung: k?.bytes.bewegung ?? 0, bilder: k?.bytes.bilder ?? 0, instanzen: inst, saetze: allSets.length };
}

let bound: TroopKit | null = null;
/** Paket, sobald es da ist (stößt das Laden an und reicht die Texturen weiter) */
function readyKit(): TroopKit | null {
  const k = troopKit();
  if (!k) { void loadTroopKit(); return null; }
  if (bound !== k) { bound = k; bindTroopKit(k); }
  return k;
}
/** Vor dem Spielstart: Paket laden (Bilder blockweise verdichtet, wenn die Karte beide Formate kennt) und Texturen anschließen */
export async function prepareTroops(gl?: { extensions: { has(n: string): boolean } }): Promise<void> {
  if (gl) setTroopBlocks((n) => gl.extensions.has(n));
  await loadTroopKit();
  readyKit();
}

// Das Programm der Massentruppen steht vor dem ersten Verband (sonst entstand es mitten im Anmarsch)
registerWarmWorld(() => {
  const k = readyKit();
  if (!k) return new Object3D();
  const m = new InstancedMesh(troopGeometry(k, 'schwert', LAST as TroopLod, { hat: 'dreispitz' }), troopMaterial(plainPalette('schwert')), 1);
  m.geometry.setAttribute('aAnim', new InstancedBufferAttribute(new Float32Array([2, 2, 0, 0]), 4));
  m.instanceColor = new InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
  m.setMatrixAt(0, new Matrix4()); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.userData.noOutline = true; m.userData.instanced = true;
  return m;
});

// ---------- Truppen ----------

/** Quelle einer Wucht (TroopSquad nach `fling`): Richtung und Stärke, wird beim Abholen geleert */
export interface FlingSource { flingX: number; flingZ: number; flingP: number; /** Fallhöhe unter dem eigenen Stand (m): über Bord geht es bis ins Meer */ deep?: number }

const _eye = new Vector3();
const _down: Head[] = [];

export class TroopRenderer {
  /** Kamera-Ort der Welt: bestimmt die Entfernungsstufen (setzt die Seewelt je Bild) */
  static readonly eye = new Vector3();
  private sets: Record<TroopType, LodSet> | null = null;
  private readonly squads = new Map<TroopView, SquadAnim>();
  private readonly fallen: Fallen[] = Array.from({ length: FALLEN.max }, () => new Fallen());
  private fallenAt = 0;
  private stamp = 0;
  private boats: LandingBoats | null = null;
  readonly root = new Group();
  private readonly cap: number;
  private readonly palette: TroopPalette | undefined;
  private readonly ground: HeadGround | null;
  private readonly shield: boolean;

  /**
   * `parent`: die Szene (Weltkoordinaten) oder die Schiffsgruppe (Schiffskoordinaten, für die Deck-Anzeige).
   * `opts.palette`: Uniform einer Weltmacht (Verteidiger, Wachen); `opts.cap`: Platz für mehr Köpfe je Typ (Raid-Verbände);
   * `opts.ground`: Bodenhöhe je Mann (sonst stehen alle auf der Höhe ihres Trupps); `opts.shield` = false: ohne Schilde (Schiffsvolk).
   */
  constructor(parent: Object3D, private readonly shadows = true, opts: { palette?: TroopPalette; cap?: number; ground?: HeadGround; shield?: boolean } = {}) {
    this.root.name = 'truppen';
    this.cap = opts.cap ?? CAP;
    this.palette = opts.palette;
    this.ground = opts.ground ?? null;
    this.shield = opts.shield !== false;
    parent.add(this.root);
    this.build();
  }

  /** Netze anlegen, sobald das Paket geladen ist */
  private build(): boolean {
    if (this.sets) return true;
    const k = readyKit();
    if (!k) return false;
    const s = {} as Record<TroopType, LodSet>;
    for (const typ of TROOP_TYPES) {
      s[typ] = takeSet(k, typ, this.cap);
      s[typ].dress(k, troopMaterial(this.palette ?? plainPalette(typ)), { hat: hatFor(typ, this.palette?.id), shield: this.shield }, this.shadows);
      for (const m of s[typ].mesh) this.root.add(m);
    }
    this.sets = s;
    return true;
  }

  set visible(v: boolean) { this.root.visible = v; }

  private sum(f: (s: LodSet) => number): number { let n = 0; if (this.sets) for (const typ of TROOP_TYPES) n += f(this.sets[typ]); return n; }
  /** Instanzen der Köpfe aktuell gezeichnet (für Prüfungen) */
  get drawn(): number { return this.sum((s) => s.drawn); }
  /** Zeichenaufrufe dieser Darstellung (je Typ und Entfernungsstufe mit Köpfen einer) */
  get drawCalls(): number { return this.root.visible ? this.sum((s) => s.calls) : 0; }
  /** Gezeichnete Dreiecke ohne Schatten */
  get triangles(): number { return this.root.visible ? this.sum((s) => s.triangles) : 0; }

  private squadOf(v: TroopView): SquadAnim {
    let s = this.squads.get(v);
    if (!s) { s = new SquadAnim(v.seed); this.squads.set(v, s); }
    return s;
  }

  /**
   * `k` Köpfe eines Trupps sind gefallen: sie brechen an Ort und Stelle zusammen und bleiben einige Sekunden liegen. Mit `src` (Wucht eines
   * Flächen-Finishers) fliegen sie vorher im Bogen davon und überschlagen sich; die Wucht der Quelle ist damit abgeholt.
   */
  fall(v: TroopView, k: number, src: FlingSource | null = null) {
    const kit = troopKit();
    if (kit) {
      const s = this.squadOf(v), p = src ? src.flingP : 0;
      if (!s.heads.length) s.step({ ...v, heads: v.heads + k }, 0, kit.clips[v.typ], null);
      s.fall(v, k, kit.clips[v.typ], _down);
      for (const h of _down) {
        const c = this.fallen[this.fallenAt++ % this.fallen.length];
        c.clear();
        c.start(h, v.typ, kit.clips[v.typ], p, src?.flingX ?? 0, src?.flingZ ?? 0, src?.deep ?? 0);
      }
      _down.length = 0;
    }
    if (src) src.flingP = 0;
  }

  /** Alle Köpfe schreiben. `t` = Spielzeit (s), `dt` = Bildzeit */
  update(views: readonly TroopView[], t: number, dt: number) {
    void t;
    if (!this.build()) return;
    const sets = this.sets!, kit = troopKit()!;
    _eye.copy(TroopRenderer.eye);
    if (this.root.parent?.parent) this.root.worldToLocal(_eye);
    for (const typ of TROOP_TYPES) sets[typ].begin();
    this.stamp++;
    for (const v of views) {
      const s = this.squadOf(v);
      s.stamp = this.stamp;
      if (v.heads <= 0) { s.clear(); continue; }
      s.step(v, dt, kit.clips[v.typ], this.ground);
      for (const h of s.heads) this.write(sets[v.typ], h, 0, 0);
    }
    for (const c of this.fallen) if (c.h && c.step(dt)) this.write(sets[c.typ], c.h!, c.pitch, c.pivot);
    for (const typ of TROOP_TYPES) sets[typ].end();
    // Trupps, die nicht mehr gemeldet werden, geben ihre Köpfe zurück
    if (this.squads.size > views.length) for (const [v, s] of this.squads) if (s.stamp !== this.stamp) { s.clear(); this.squads.delete(v); }
  }

  private write(set: LodSet, h: Head, pitch: number, pivot: number) {
    h.lod = troopLod(Math.hypot(h.x - _eye.x, h.y + 1 - _eye.y, h.z - _eye.z), h.lod);
    set.put(h.lod, h.x, h.y, h.z, h.yaw, h.size, h.a, h.b, h.m, h.face, h.build, h.tone, pitch, pivot);
  }

  /** Landungsboot Nr. `i` setzen (`y` = Wasserlinie, in den Koordinaten der Darstellung); null = ausblenden */
  boat(i: number, pose: BoatPose | null, t: number) {
    if (!pose && !this.boats) return;
    (this.boats ??= new LandingBoats(this.root)).set(i, pose, t);
  }

  clearCorpses() { for (const c of this.fallen) c.clear(); }

  dispose() {
    this.root.removeFromParent();
    if (this.sets) for (const typ of TROOP_TYPES) releaseSet(this.sets[typ]);
    this.sets = null;
    for (const s of this.squads.values()) s.clear();
    this.squads.clear();
    this.clearCorpses();
    this.boats?.dispose();
    this.boats = null;
    disposeObject(this.root);
  }
}

// ---------- Schiffbrüchige ----------

export const CASTAWAY_POSES = ['winkend', 'sitzend', 'kniend', 'treibend', 'liegend'] as const;
export type CastawayPose = typeof CASTAWAY_POSES[number];
const CASTAWAY_CLOTH: TroopPalette = { id: 'schiffbruch', cloth: '#CFC4AC', pants: '#4C4238', hat: '#8E2F24', trim: '#8A6A24' };

/**
 * Überlebende auf Flößen und im Wasser: dieselben Körper und dasselbe Programm wie die Truppen, eigene Bewegungen (`CASTAWAY_POSES`). Je Bild `begin`,
 * für jeden Menschen `put`, dann `end`. Zwei Netz-Sätze: mit Kopftuch und barhäuptig.
 */
export class CastawayCrowd {
  readonly root = new Group();
  private sets: LodSet[] | null = null;
  private readonly lods: Uint8Array;

  constructor(private readonly cap: number) { this.root.name = 'schiffbruechige'; this.lods = new Uint8Array(cap).fill(LAST); }

  begin(): boolean {
    if (!this.sets) {
      const k = readyKit();
      if (!k) return false;
      this.sets = [null, 'bandana' as const].map((hat) => { const s = takeSet(k, 'ueberlebend', this.cap); s.dress(k, troopMaterial(CASTAWAY_CLOTH), { hat }, true); for (const m of s.mesh) this.root.add(m); return s; });
    }
    for (const s of this.sets) s.begin();
    return true;
  }

  /** `who` = Nummer des Menschen (Gesicht, Statur, Kopftuch), `at` = Lage (Fußpunkt, Blick +z), `t` = Spielzeit */
  put(who: number, pose: CastawayPose, at: Matrix4, t: number) {
    const k = troopKit();
    if (!k || !this.sets) return;
    const c = k.clips.ueberlebend[pose], r = Math.abs(Math.sin(who * 127.1 + 3.7)), u = ((((t / c.d + r * 7) % 1) + 1) % 1) * c.n, i = Math.floor(u) % c.n, id = who % this.cap;
    const e = at.elements, lod = troopLod(Math.hypot(e[12] - TroopRenderer.eye.x, e[13] + 1 - TroopRenderer.eye.y, e[14] - TroopRenderer.eye.z), this.lods[id]);
    this.lods[id] = lod;
    this.sets[who % 3 === 1 ? 1 : 0].putAt(lod, at, c.z + i, c.z + ((i + 1) % c.n), u - Math.floor(u), Math.floor(r * 41) % 4, (r * 17) % 1, 0.88 + r * 0.2);
  }

  end() { if (this.sets) for (const s of this.sets) s.end(); }

  dispose() { this.root.removeFromParent(); if (this.sets) for (const s of this.sets) releaseSet(s); this.sets = null; }
}
