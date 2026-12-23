import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, MeshBasicMaterial, Object3D, type Scene, type Texture } from 'three';
import type { IslandDef, IslandStyle } from '../data/regions';
import { FaunaSchwarm, loadFauna } from './fauna600';
import { LAND_BIRD, createLandBirds, type LandBird } from './gull';
import type { ParticleSystem } from './particles';
import { hashId, seeded } from './waves';

// Wiederverwendete Farben (kein neues Objekt pro Bild)
const FIREFLY_COL = new Color(1.3, 2.2, 0.5);
const TMP_COL = new Color();
const MOTE_COL = new Color(0.8, 0.72, 0.42);
const SAND_COL = new Color(0.86, 0.76, 0.56);
const BODY_COL = new Color(), QUILL_COL = new Color();

interface Spot { x: number; y: number; z: number }
interface FIsland { id: string; x: number; z: number; r: number; style: IslandStyle; trees: Spot[]; bushes: Spot[]; edge: (a: number) => number }
interface Crab { isl: FIsland; a: number; d: number; dir: number; moveT: number; waitT: number; run: number; yaw: number; size: number }
interface Turtle { isl: FIsland; a: number; t: number; speed: number; yaw: number; size: number }
interface Bird { isl: FIsland; tree: Spot; ang: number; rad: number; h: number; speed: number; dir: number; ph: number; seed: number }
interface Moth { isl: FIsland; tree: Spot; ang: number; rad: number; h: number; speed: number; ph: number; col: Color }
type Ground = (x: number, z: number) => number;

const MAX_CRABS = 120, MAX_TURTLES = 24, MAX_BIRDS = 140, MAX_MOTHS = 40;
/** Plätze, die gleichzeitig gezeichnet werden, und wie weit man die Tiere sieht (m) */
const SHOW = { crabs: 28, crabR: 60, turtles: 8, turtleR: 180, birds: 26 } as const;
const NEAR = 170;

/** Gefieder je Stil: Körper und Schwungfedern (linear) */
type Plumage = readonly [LandBird, string, string];
const PLUMAGE: Partial<Record<IslandStyle, readonly Plumage[]>> = {
  tropisch: [['papagei', '#B4180F', '#123E9E'], ['papagei', '#1450A8', '#0B2A6A'], ['papagei', '#D89A12', '#1C62B4'], ['papagei', '#2C7E2A', '#8E1E16']],
  nebel: [['kraehe', '#16161B', '#0E0E13'], ['kraehe', '#1C1C22', '#121217']],
  nord: [['kraehe', '#1A1A20', '#101015'], ['kraehe', '#8C8C8E', '#17171C'], ['kraehe', '#4A3B2C', '#241C15']],
  sturm: [['kraehe', '#1A1C22', '#101218']],
};
const MOTH_COLORS = ['#7FE8FF', '#B890FF'];

export interface FaunaHost { warm?: (o: Object3D) => void; upload?: (t: Texture) => void }

/** Falter: zwei Vorder- und zwei Hinterflügel, 45° aufgestellt – über Breite und Höhe der Instanz schlagen sie (x = cos, y = sin des Schlagwinkels) */
function mothGeometry(): BufferGeometry {
  const P: number[] = [], wing = (pts: readonly (readonly [number, number])[], cx: number, cz: number) => {
    for (const sg of [1, -1]) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; P.push(sg * cx, cx, cz, sg * a[0], a[0], a[1], sg * b[0], b[0], b[1]); }
  };
  wing([[0.03, 0.12], [0.16, 0.3], [0.36, 0.44], [0.58, 0.5], [0.72, 0.47], [0.74, 0.36], [0.66, 0.2], [0.5, 0.08], [0.28, 0], [0.03, -0.02]], 0.36, 0.22);
  wing([[0.03, 0], [0.28, 0], [0.48, 0], [0.6, -0.12], [0.6, -0.28], [0.48, -0.42], [0.38, -0.44], [0.33, -0.6], [0.28, -0.46], [0.14, -0.34], [0.03, -0.12]], 0.32, -0.2);
  // Leib
  const R = 6; for (let i = 0; i < R; i++) { const a = (i / R) * Math.PI * 2, b = ((i + 1) / R) * Math.PI * 2, x = (w: number) => Math.cos(w) * 0.035, y = (w: number) => Math.sin(w) * 0.035; P.push(0, 0, 0.3, x(a), y(a), 0.05, x(b), y(b), 0.05, 0, 0, -0.38, x(b), y(b), 0.05, x(a), y(a), 0.05); }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(P, 3)); return g;
}

/**
 * Leben auf und an den Inseln (Update 6.0: Tiere aus der Werkstatt statt Kugeln und Quader): Krabben huschen seitwärts über den Strand, Meeresschildkröten
 * kriechen zwischen Strand und Wasser, Papageien und Krähen kreisen über den Kronen, im Schlundriff leuchtende Falter; nachts tanzen Glühwürmchen
 * über den Büschen (springende Fische und Schwärme: `world/seaFauna.ts`). Berechnet wird nur in der Nähe der Spielfigur, gezeichnet nur Belegtes.
 */
export class IslandFauna {
  private islands: FIsland[] = [];
  private crabs: Crab[] = [];
  private turtles: Turtle[] = [];
  private birds: Record<LandBird, Bird[]> = { papagei: [], kraehe: [] };
  private moths: Moth[] = [];
  private crabHerd: FaunaSchwarm | null = null;
  private turtleHerd: FaunaSchwarm | null = null;
  private readonly flocks: Record<LandBird, ReturnType<typeof createLandBirds>>;
  private readonly mothMesh: InstancedMesh;
  private readonly dummy = new Object3D();
  private asked = false;
  private t = 0;
  private moteT = 0;
  spray: ParticleSystem | null = null;
  sparks: ParticleSystem | null = null;
  /** Zähler für Prüfungen (gezeichnete Tiere je Art) */
  readonly counts = { crabs: 0, turtles: 0, birds: 0, moths: 0 };

  constructor(private readonly scene: Scene) {
    this.flocks = { papagei: createLandBirds('papagei', SHOW.birds), kraehe: createLandBirds('kraehe', SHOW.birds) };
    this.mothMesh = new InstancedMesh(mothGeometry(), new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide }), MAX_MOTHS);
    // Farben von Anfang an: sonst wechselte das Programm beim ersten Falter mitten im Spiel
    this.mothMesh.setColorAt(0, TMP_COL.set(0xffffff));
    for (const m of [this.flocks.papagei.mesh, this.flocks.kraehe.mesh, this.mothMesh]) {
      m.count = 0; m.visible = false; m.frustumCulled = false; m.userData.noOutline = true;
      scene.add(m);
    }
  }

  /** Krabbe und Schildkröte holen (einmal, nach dem Hauptmenü); Karten gehen einzeln hoch, die Netze werden vor dem Zeigen übersetzt */
  load(h: FaunaHost): void {
    if (this.asked) return;
    this.asked = true;
    void (async () => {
      try {
        const [c, t] = await Promise.all([loadFauna('krabbe'), loadFauna('schildkroete')]);
        for (const x of [...c.textures, ...t.textures]) { h.upload?.(x); await new Promise((r) => setTimeout(r, 60)); }
        const crabs = new FaunaSchwarm('krabbe', c, SHOW.crabs, true), turtles = new FaunaSchwarm('schildkroete', t, SHOW.turtles, true);
        for (const s of [crabs, turtles]) { h.warm?.(s.group); this.scene.add(s.group); }
        this.crabHerd = crabs; this.turtleHerd = turtles;
      } catch (e) { console.warn('Inseltiere:', e); }
    })();
  }

  addIsland(def: IslandDef, x: number, z: number, r: number, trees: Spot[], bushes: Spot[], style: IslandStyle, edge: (a: number) => number = () => r) {
    const rnd = seeded(hashId(def.id) ^ 0x51ed27);
    const isl: FIsland = { id: def.id, x, z, r, style, trees, bushes, edge };
    this.islands.push(isl);
    const crabs = style === 'glut' || style === 'schlund' ? 0 : style === 'nord' || style === 'sturm' ? 2 : 3 + Math.floor(rnd() * 4);
    for (let i = 0; i < crabs && this.crabs.length < MAX_CRABS; i++) this.crabs.push({ isl, a: rnd() * Math.PI * 2, d: 0.9 + rnd() * 0.08, dir: rnd() < 0.5 ? 1 : -1, moveT: 0, waitT: rnd() * 3, run: 0, yaw: rnd() * 0.8 - 0.4, size: 0.32 + rnd() * 0.16 });
    const turtles = style === 'tropisch' && (def.kind === 'quiet' || def.kind === 'treasure') ? 2 + Math.floor(rnd() * 2) : 0;
    for (let i = 0; i < turtles && this.turtles.length < MAX_TURTLES; i++) this.turtles.push({ isl, a: rnd() * Math.PI * 2, t: rnd() * 40, speed: 0.022 + rnd() * 0.014, yaw: 0, size: 1.1 + rnd() * 0.35 });
    if (!trees.length) return;
    const pick = () => trees[Math.floor(rnd() * trees.length)];
    if (style === 'schlund') {
      for (let i = Math.min(trees.length + 2, 8); i > 0 && this.moths.length < MAX_MOTHS; i--) this.moths.push({ isl, tree: pick(), ang: rnd() * 6.28, rad: 1.5 + rnd() * 3.5, h: 1.4 + rnd() * 3, speed: (0.5 + rnd() * 0.6) * (rnd() < 0.5 ? 1 : -1), ph: rnd() * 6.28, col: new Color(MOTH_COLORS[Math.floor(rnd() * 2)]).multiplyScalar(2.5) });
      return;
    }
    const pl = PLUMAGE[style];
    if (!pl) return;
    // Papageien fliegen zu zweit, Krähen in lockeren Trupps
    const n = Math.min(trees.length + 1, style === 'tropisch' ? 6 : 5);
    let last: Bird | null = null;
    for (let i = 0; i < n && this.birds.papagei.length + this.birds.kraehe.length < MAX_BIRDS; i++) {
      const p = Math.floor(rnd() * pl.length), kind = pl[p][0], dir = rnd() < 0.5 ? 1 : -1, pair: Bird | null = kind === 'papagei' && i % 2 ? last : null;
      const b: Bird = pair ? { ...pair, ang: pair.ang - 0.16 * pair.dir, h: pair.h + 0.5, ph: rnd() * 6.28 } : { isl, tree: pick(), ang: rnd() * 6.28, rad: 11 + rnd() * 12, h: 10 + rnd() * 7, speed: (kind === 'papagei' ? 7.5 : 6) + rnd() * 1.5, dir, ph: rnd() * 6.28, seed: p };
      this.birds[kind].push(b); last = b;
    }
  }

  /** Tiere einer Insel abziehen (die Insel wird abgebaut: Streaming); `addIsland` setzt sie beim nächsten Aufbau wieder ein */
  removeIsland(id: string) {
    const isl = this.islands.find((i) => i.id === id);
    if (!isl) return;
    this.islands = this.islands.filter((i) => i !== isl);
    this.crabs = this.crabs.filter((c) => c.isl !== isl);
    this.turtles = this.turtles.filter((c) => c.isl !== isl);
    this.birds.papagei = this.birds.papagei.filter((c) => c.isl !== isl); this.birds.kraehe = this.birds.kraehe.filter((c) => c.isl !== isl);
    this.moths = this.moths.filter((c) => c.isl !== isl);
  }

  /** Hanglage an einem Ort: Neigung längs und quer zum Kurs (Bogenmaß) */
  private tilt(ground: Ground, x: number, z: number, yaw: number, r: number, out: { pitch: number; roll: number }) {
    const s = Math.sin(yaw) * r, c = Math.cos(yaw) * r, f = ground(x + s, z + c) - ground(x - s, z - c), q = ground(x + c, z - s) - ground(x - c, z + s), lim = (v: number) => Number.isFinite(v) ? Math.max(-0.6, Math.min(0.6, Math.atan(v / (2 * r)))) : 0;
    out.pitch = lim(f); out.roll = lim(q);
  }
  private readonly slope = { pitch: 0, roll: 0 };
  /** Welcher Vogel trägt gerade welchen Platz? Das Gefieder wird nur beim Wechsel neu geschrieben */
  private readonly worn: Record<LandBird, (Bird | null)[]> = { papagei: [], kraehe: [] };
  private wear(kind: LandBird, i: number, b: Bird) {
    if (this.worn[kind][i] === b) return;
    this.worn[kind][i] = b;
    const pl = PLUMAGE[b.isl.style]?.[b.seed];
    if (pl) this.flocks[kind].dress(i, BODY_COL.set(pl[1]), QUILL_COL.set(pl[2]));
  }

  update(dt: number, px: number, pz: number, night: number, ground: Ground, water: Ground, cam: { x: number; y: number; z: number }) {
    this.t += dt;
    const near = (i: FIsland) => Math.hypot(i.x - px, i.z - pz) < NEAR + i.r;
    const d = this.dummy, C = this.counts, sl = this.slope;
    C.crabs = C.turtles = C.birds = C.moths = 0;

    // Krabben: kurze Seitwärts-Sprints, Pause, flüchten vor der Spielfigur
    const H = this.crabHerd;
    if (H) {
      for (const c of this.crabs) {
        if (!near(c.isl)) continue;
        const cd = c.isl.edge(c.a) * c.d, wx = c.isl.x + Math.cos(c.a) * cd, wz = c.isl.z + Math.sin(c.a) * cd;
        if (Math.hypot(wx - cam.x, wz - cam.z) > SHOW.crabR || C.crabs >= SHOW.crabs) continue;
        const scared = Math.hypot(wx - px, wz - pz) < 3.5;
        if (c.moveT > 0) { c.moveT -= dt; c.a += (c.dir * (scared ? 2.6 : 0.9) * c.run / cd) * dt; }
        else if ((c.waitT -= dt) <= 0 || scared) {
          c.moveT = 0.4 + Math.random() * 0.9; c.waitT = 1 + Math.random() * 4;
          if (Math.random() < 0.4 || scared) c.dir = scared ? (Math.sin(Math.atan2(wz - pz, wx - px) - c.a) > 0 ? 1 : -1) : -c.dir;
        }
        c.run += ((c.moveT > 0 ? 1 : 0) - c.run) * Math.min(1, dt * 12);
        const y = ground(wx, wz), yaw = Math.atan2(Math.cos(c.a), Math.sin(c.a)) + c.yaw;
        if (!Number.isFinite(y)) continue;
        this.tilt(ground, wx, wz, yaw, 0.2, sl);
        H.put(C.crabs++, wx, y - 0.004, wz, yaw, sl.pitch, sl.roll, c.size, 0.4 * c.run);
      }
      for (let i = C.crabs; i < SHOW.crabs; i++) H.hide(i);
      H.commit(cam);
    }

    // Meeresschildkröten: kriechen langsam zwischen Strand und Wasser hin und her; im Wasser schlagen die Flossen frei, an Land schieben sie
    const T = this.turtleHerd;
    if (T) {
      for (const tt of this.turtles) {
        if (!near(tt.isl) || C.turtles >= SHOW.turtles) continue;
        tt.t += dt * tt.speed;
        const k = (Math.sin(tt.t) + 1) / 2, dd = tt.isl.edge(tt.a) * (0.9 + k * 0.17), wx = tt.isl.x + Math.cos(tt.a) * dd, wz = tt.isl.z + Math.sin(tt.a) * dd; // 0 = an Land, 1 = im Wasser
        if (Math.hypot(wx - cam.x, wz - cam.z) > SHOW.turtleR) continue;
        const g = ground(wx, wz), gy = Number.isFinite(g) ? g : -9, afloat = water(wx, wz) - tt.size * 0.05, swim = Math.max(0, Math.min(1, (afloat - gy) / 0.25)), want = Math.atan2(Math.cos(tt.a), Math.sin(tt.a)) + (Math.cos(tt.t) > 0 ? 0 : Math.PI);
        // an der Umkehr dreht sie sich in Ruhe um
        const dy = Math.atan2(Math.sin(want - tt.yaw), Math.cos(want - tt.yaw)); tt.yaw = tt.yaw === 0 ? want : tt.yaw + Math.max(-dt * 0.35, Math.min(dt * 0.35, dy));
        this.tilt(ground, wx, wz, tt.yaw, 0.4, sl);
        const crawl = (1 - swim) * Math.sin(this.t * 1.7 + tt.a * 5);
        T.put(C.turtles++, wx, Math.max(gy + tt.size * 0.072, afloat), wz, tt.yaw, sl.pitch * (1 - swim) + crawl * 0.02, sl.roll * (1 - swim) + crawl * 0.03, tt.size, 0.4 * (1 - swim));
      }
      for (let i = C.turtles; i < SHOW.turtles; i++) T.hide(i);
      T.commit(cam);
    }

    // Papageien und Krähen kreisen über den Kronen, in der Kurve geneigt; nachts sitzen sie im Laub
    const awake = Math.max(0, Math.min(1, (0.86 - night) / 0.2));
    for (const kind of ['papagei', 'kraehe'] as const) {
      const F = this.flocks[kind], fa = F.flap.array as Float32Array, S = LAND_BIRD[kind].scale;
      let n = 0;
      if (awake > 0) for (const b of this.birds[kind]) {
        if (!near(b.isl) || n >= SHOW.birds) continue;
        const wob = Math.sin(this.t * 0.31 + b.seed + b.rad), rad = b.rad * (1 + 0.22 * wob), a = b.ang += (b.dir * b.speed / rad) * dt;
        const x = b.tree.x + Math.cos(a) * rad, z = b.tree.z + Math.sin(a) * rad * 0.8, climb = Math.cos(this.t * 0.5 + b.rad * 3) * 0.7;
        d.position.set(x, b.tree.y + b.h * (0.55 + 0.45 * awake) + Math.sin(this.t * 0.5 + b.rad * 3) * 1.4, z);
        d.rotation.set(-climb / b.speed, Math.atan2(-Math.sin(a) * b.dir, Math.cos(a) * 0.8 * b.dir), b.dir * Math.min(0.6, (b.speed * b.speed) / (rad * 9.8)), 'YXZ');
        d.scale.setScalar(S * awake); d.updateMatrix(); F.mesh.setMatrixAt(n, d.matrix);
        // Papageien schlagen schnell und stetig, Krähen rudern und gleiten zwischendurch
        b.ph = (b.ph + dt * (kind === 'papagei' ? 24 : 15)) % 6.2831853;
        fa[n * 2] = b.ph; fa[n * 2 + 1] = kind === 'papagei' ? 0.72 : 0.12 + 0.6 * Math.max(0, Math.min(1, 0.6 + 1.6 * Math.sin(this.t * 0.8 + b.rad)));
        this.wear(kind, n, b); n++;
      }
      F.mesh.count = n; F.mesh.visible = n > 0; C.birds += n;
      if (n) { F.mesh.instanceMatrix.needsUpdate = true; F.flap.needsUpdate = true; }
    }

    // Falter im Schlundriff tanzen dicht über dem Boden; nachts leuchten sie heller
    let n = 0;
    for (const b of this.moths) {
      if (!near(b.isl) || n >= MAX_MOTHS) continue;
      b.ang += (b.speed / b.rad) * dt;
      const flit = Math.sin(this.t * 2.3 + b.ph) * 0.35, a = 0.15 + 1.15 * (0.5 + 0.5 * Math.sin(this.t * 13 + b.ph)), s = 0.17;
      d.position.set(b.tree.x + Math.cos(b.ang + flit * 0.3) * b.rad, b.tree.y + b.h + Math.sin(this.t * 1.1 + b.ph) * 0.5 + flit * 0.3, b.tree.z + Math.sin(b.ang + flit * 0.3) * b.rad);
      d.rotation.set(-0.35, Math.atan2(-Math.sin(b.ang) * b.speed, Math.cos(b.ang) * b.speed) + flit, 0, 'YXZ');
      d.scale.set(s * Math.cos(a), s * Math.sin(a) + 0.004, s); d.updateMatrix(); this.mothMesh.setMatrixAt(n, d.matrix);
      this.mothMesh.setColorAt(n++, TMP_COL.copy(b.col).multiplyScalar(0.6 + night * 0.8));
    }
    C.moths = n; this.mothMesh.count = n; this.mothMesh.visible = n > 0;
    if (n) { this.mothMesh.instanceMatrix.needsUpdate = true; if (this.mothMesh.instanceColor) this.mothMesh.instanceColor.needsUpdate = true; }

    // Tagsüber: Blütenstaub und Staubkörner im Sonnenlicht über dem Land, Windfahnen aus Sand an den Stränden
    if (night < 0.35 && this.sparks && this.spray && this.islands.some((i) => Math.hypot(i.x - px, i.z - pz) < i.r * 1.05)) {
      const wa = 0.7 + Math.sin(this.t * 0.07) * 0.5;
      const wx = Math.cos(wa), wz = Math.sin(wa);
      this.moteT += dt;
      if (this.moteT > 0.12) {
        this.moteT = 0;
        for (let k = 0; k < 2; k++) {
          const x = px + (Math.random() - 0.5) * 44, z = pz + (Math.random() - 0.5) * 44;
          const g = ground(x, z);
          if (!(g > 0.9)) continue; // nur über Land
          this.sparks.emit(1, x, g + 0.8 + Math.random() * 2.6, z, { speed: 0.25, up: 0.08, life: 5, color: MOTE_COL, gravity: -0.01, spread: 0.2, size: 0.55, vx: wx * 0.7, vz: wz * 0.7 });
        }
        // Sandfahnen: flache, schnelle Streifen auf dem Strand (Höhe knapp über dem Wasser)
        if (Math.random() < 0.55) {
          const x = px + (Math.random() - 0.5) * 50, z = pz + (Math.random() - 0.5) * 50;
          const g = ground(x, z);
          if (g > 1.0 && g < 1.7 && Math.hypot(x - px, z - pz) > 3) this.spray.emit(2, x, g + 0.05, z, { speed: 0.25, up: 0.18, life: 1.7, color: SAND_COL, gravity: 0.15, spread: 0.6, size: 0.4, vx: wx * 3.6, vz: wz * 3.6 });
        }
      }
    }
    // Glühwürmchen über den Büschen (nachts)
    if (night > 0.45 && this.sparks) {
      for (const i of this.islands) {
        if (!i.bushes.length || Math.hypot(i.x - px, i.z - pz) > 120 + i.r) continue;
        if (Math.random() < dt * Math.min(6, i.bushes.length) * night) {
          const b = i.bushes[Math.floor(Math.random() * i.bushes.length)];
          this.sparks.emit(1, b.x + (Math.random() - 0.5) * 2, b.y + 0.6 + Math.random(), b.z + (Math.random() - 0.5) * 2, { speed: 0.25, up: 0.25, life: 3, color: FIREFLY_COL, gravity: -0.05, spread: 0.6 });
        }
      }
    }
  }
}
