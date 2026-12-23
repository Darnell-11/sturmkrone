import {
  CanvasTexture,
  Color,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
} from 'three';
import type { IslandDef } from '../data/regions';
import type { ParticleSystem } from './particles';
import { markShared } from '../render/dispose';
import { createGulls } from './gull';
import { clamp01 } from '../core/mathUtil';
import { BOTTLE, bottleField } from './bottle600';

const GULLS = 28;

interface Floater { x: number; z: number; kind: 'raft' | 'bottle'; t: number }
/** Treibendes Floß (gezeichnet von `worldEventView.ts` mit dem modellierten Floß und seinen Leuten) */
export interface DriftRaft { x: number; z: number; heading: number; survivors: number }

/** Brutplatz: über einem Hafenbecken oder rund um eine Insel ohne Steg */
export interface Roost { x: number; z: number; r: number; harbor: boolean }
/** Möwen: Umkreis (m), in dem sie um den Spieler brüten; Abstand, ab dem ein Platz verwaist; höchstens so viele je Platz; Takt der Umsiedlung (s) */
export const ROOST = { near: 1700, leave: 1900, max: 9, tick: 0.3 } as const;
/** 6.0 – Brutplätze aller Inseln außer Ankerglück (dort lebt die eigene Tierwelt): am Steg über dem Hafenbecken, sonst rund um die Insel */
export function gullRoosts(islands: readonly { x: number; z: number; r: number; kind: string }[], piers: readonly { ax: number; az: number; bx: number; bz: number }[]): Roost[] {
  const out: Roost[] = [];
  for (const i of islands) {
    if (i.kind === 'camp' || i.kind === 'town') continue;
    let best: Roost | null = null, bd = Infinity;
    for (const p of piers) {
      const da = Math.hypot(p.ax - i.x, p.az - i.z), db = Math.hypot(p.bx - i.x, p.bz - i.z), d = Math.min(da, db);
      if (d > i.r * 1.7 + 40 || d >= bd) continue;
      // über dem Wasser neben dem seeseitigen Ende
      bd = d; const k = db > da ? 0.72 : 0.28;
      best = { x: p.ax + (p.bx - p.ax) * k, z: p.az + (p.bz - p.az) * k, r: 34, harbor: true };
    }
    out.push(best ?? { x: i.x, z: i.z, r: i.r, harbor: false });
  }
  return out;
}
/** Platz für eine heimatlose Möwe: nah am Spieler und noch nicht überlaufen (−1 = keiner in Reichweite) */
export function pickRoost(roosts: readonly Roost[], count: ArrayLike<number>, x: number, z: number): number {
  let at = -1, bs = Infinity;
  for (let i = 0; i < roosts.length; i++) {
    const d = Math.hypot(roosts[i].x - x, roosts[i].z - z) - roosts[i].r;
    if (d > ROOST.near || count[i] >= ROOST.max) continue;
    const s = d + count[i] * 190;
    if (s < bs) { bs = s; at = i; }
  }
  return at;
}
const GULL_SPRAY = new Color(0.95, 0.98, 1);
export interface DigSpot { island: string; x: number; z: number; marker: Mesh }

/**
 * Eine Möwe mit eigenem Verhalten (statt fester Formation neben dem Schiff):
 *  - orbit: kreist über ihrer Insel (Aufwind), ab und zu ein Sturzflug auf einen Fisch (dive)
 *  - escort: begleitet ein fahrendes Schiff (nur bei Fahrt: vorn, seitlich oder hinterm Heck, wechselnd), nach einiger Zeit dreht sie ab
 *  - sit: das Schiff liegt still, einzelne Möwen landen im Wasser daneben (Flügel angelegt, wippt) und starten wieder
 *  - climb: Start aus dem Wasser oder nach dem Sturzflug (kräftiger Flügelschlag)
 */
interface Gull {
  cx: number; cz: number; r: number; h: number; dir: number; ph: number; fl: number;
  x: number; y: number; z: number; yaw: number; roll: number; pitch: number; spd: number;
  mode: "orbit" | "escort" | "sit" | "dive" | "climb"; timer: number; ahead: number; side: number; tidy: number; homeX?: number; homeZ?: number; /** 6.0: Nummer des Brutplatzes */ roost: number;
}

/** Möwen, Schiffbrüchige, Flaschenpost und Grabstellen (Wal, Delfine und Fischschwärme: `world/seaFauna.ts`). */
export class SeaLife {
  private gulls: InstancedMesh;
  private gullFlap: import('three').InstancedBufferAttribute;
  private gullData: Gull[] = [];
  private gullJoinT = 2;
  /** 6.0: ein Tier durchbricht die Oberfläche (Halbmesser in m) */
  onSplash: ((x: number, z: number, r: number) => void) | null = null;
  private floaters: Floater[] = [];
  /** 6.0: treibende Flöße (Lage; gezeichnet von der Ereignis-Darstellung) */
  readonly rafts: DriftRaft[] = [];
  /** 6.0: Flaschenpost (Modell nach dem Hauptmenü) */
  readonly bottles = bottleField();
  private readonly roosts: Roost[];
  private readonly roostN: Uint8Array;
  private roostT = 0;
  digs: DigSpot[] = [];
  private dummy = new Object3D();
  private t = 0;
  /** 4.9.8b: Wetter-Tor der Möwen (Anteil sichtbar, Höhenfaktor; Orkan 0, Sturm wenige und tief) – setzt die Seewelt aus `faunaState` */
  readonly gate = { shown: 1, height: 1 };
  private readonly gullVis = new Float32Array(GULLS).fill(1);

  constructor(private scene: Scene, islands: IslandDef[], private spray: ParticleSystem, piers: readonly { ax: number; az: number; bx: number; bz: number }[] = [], at: { x: number; z: number } = { x: 0, z: 0 }) {
    // Möwen: kleines Modell mit schlagenden Flügeln (Flügelschlag auf der Grafikkarte)
    const swarm = createGulls(GULLS);
    this.gulls = swarm.mesh;
    this.gullFlap = swarm.flap;
    scene.add(this.gulls, this.bottles.root);
    // 6.0: Möwen brüten an den Häfen und Inseln um den Spieler und ziehen mit ihm um (vorher saßen sie fest an den ersten 28 Inseln der Liste)
    this.roosts = gullRoosts(islands, piers);
    this.roostN = new Uint8Array(this.roosts.length);
    for (let i = 0; i < GULLS; i++) {
      const at0 = Math.max(0, pickRoost(this.roosts, this.roostN, at.x, at.z));
      const d: Gull = {
        cx: 0, cz: 0, r: 40, h: 12, dir: Math.random() < 0.5 ? -1 : 1, ph: Math.random() * 6.28, fl: 0.5,
        x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0, spd: 6 + Math.random() * 3,
        mode: 'orbit', timer: 0, ahead: 0, side: 0, tidy: Math.random(), roost: at0,
      };
      this.roostN[at0]++;
      this.settle(d, this.roosts[at0]);
      this.gullData.push(d);
    }
    // Startstellung gleich setzen: Instanzmatrizen beginnen als Einheitsmatrix. Ohne das säßen alle Möwen im Startbildschirm
    // (vor dem ersten `update`) als weißer Klumpen übereinander am Weltursprung
    const fa = this.gullFlap.array as Float32Array;
    this.gullData.forEach((d, i) => { fa[i * 2] = d.ph; fa[i * 2 + 1] = d.fl; this.placeGull(i, d); });
    this.gulls.instanceMatrix.needsUpdate = true;
    this.gullFlap.needsUpdate = true;

    // Fischerboote: seit 4.9.6e instanzierte Segel-Fischerboote der Hafenstadt (world/anker/ankerLife.ts)
  }

  /** Möwe an ihrem Brutplatz auf die Kreisbahn setzen */
  private settle(d: Gull, h: Roost | undefined) {
    if (!h) return;
    const a = Math.random() * Math.PI * 2, r = h.harbor ? h.r * (0.6 + Math.random() * 1.1) : h.r * (0.6 + Math.random() * 0.7);
    d.cx = h.x; d.cz = h.z; d.r = r; d.h = 10 + Math.random() * 15;
    d.x = h.x + Math.cos(a) * r; d.z = h.z + Math.sin(a) * r; d.y = d.h; d.yaw = d.dir > 0 ? -a : Math.PI - a;
    d.mode = 'orbit'; d.homeX = d.homeZ = undefined;
  }
  /** Verwaiste Möwen siedeln zur nächsten Insel um den Spieler um: höchstens eine je Takt, sie wächst am neuen Platz weich ein */
  private rehome(dt: number, x: number, z: number) {
    if ((this.roostT -= dt) > 0 || !this.roosts.length) return;
    this.roostT = ROOST.tick;
    let far = -1, fd: number = ROOST.leave;
    for (let i = 0; i < this.gullData.length; i++) {
      const g = this.gullData[i], h = this.roosts[g.roost];
      if (g.mode === 'escort' || g.mode === 'sit') continue;
      const d = Math.min(Math.hypot(g.x - x, g.z - z), Math.hypot(h.x - x, h.z - z) - h.r);
      if (d > fd) { fd = d; far = i; }
    }
    if (far < 0) return;
    const at = pickRoost(this.roosts, this.roostN, x, z);
    if (at < 0) return;
    const g = this.gullData[far];
    this.roostN[g.roost]--; this.roostN[at]++; g.roost = at;
    this.settle(g, this.roosts[at]);
    this.gullVis[far] = 0;
  }

  /** Schiffbrüchiger auf einem Floß oder eine Flaschenpost */
  spawnFloater(kind: 'raft' | 'bottle', x: number, z: number) {
    if (kind === 'raft') {
      this.rafts.push({ x, z, heading: (x * 0.013 + z * 0.007) % (Math.PI * 2), survivors: 2 });
      this.floaters.push({ x, z, kind, t: 0 });
      return;
    }
    this.floaters.push({ x, z, kind, t: Math.random() * 10 });
  }

  /** Grabstelle (rotes X) auf einer Insel */
  addDig(island: IslandDef, groundAt: (x: number, z: number) => number) {
    if (this.digs.some((d) => d.island === island.id)) return;
    const a = (island.x * 13 + island.z * 7) % (Math.PI * 2);
    const x = island.x + Math.cos(a) * island.r * 0.55, z = island.z + Math.sin(a) * island.r * 0.55;
    const marker = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ color: new Color(2.2, 0.3, 0.2), transparent: true, depthWrite: false, map: xTexture() }));
    marker.rotation.x = -Math.PI / 2;
    marker.position.set(x, groundAt(x, z) + 0.08, z);
    this.scene.add(marker);
    this.digs.push({ island: island.id, x, z, marker });
  }

  removeDig(d: DigSpot) {
    d.marker.removeFromParent();
    this.digs = this.digs.filter((x) => x !== d);
  }

  /** Floß/Flasche in Reichweite des Schiffs: einsammeln */
  collect(x: number, z: number, range: number): Floater['kind'][] {
    const got: Floater['kind'][] = [];
    this.floaters = this.floaters.filter((f) => {
      if (Math.hypot(f.x - x, f.z - z) < range) {
        got.push(f.kind);
        if (f.kind === 'raft') { const i = this.rafts.findIndex((r) => r.x === f.x && r.z === f.z); if (i >= 0) this.rafts.splice(i, 1); }
        return false;
      }
      return true;
    });
    return got;
  }

  count(kind: Floater['kind']) { return this.floaters.filter((f) => f.kind === kind).length; }

  nearest(kind: Floater['kind'], x: number, z: number) {
    let best: { x: number; z: number } | null = null, bd = Infinity;
    for (const f of this.floaters) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (f.kind === kind && d < bd) { bd = d; best = { x: f.x, z: f.z }; }
    }
    return best;
  }

  private stillT = 0;
  private updateGulls(dt: number, heightAt: (x: number, z: number) => number, ship: { x: number; z: number; heading: number; speed: number }, sailing: boolean) {
    const fa = this.gullFlap.array as Float32Array;
    const fast = sailing && ship.speed > 3.5;
    this.stillT = sailing && ship.speed < 1.5 ? this.stillT + dt : 0;
    const sh = Math.sin(ship.heading), ch = Math.cos(ship.heading);
    // Begleiter anwerben: je schneller das Schiff, desto mehr; sie kommen aus der Nähe (kein Aufpoppen aus dem Nichts)
    this.rehome(dt, ship.x, ship.z);
    this.gullJoinT -= dt;
    if (this.gullJoinT <= 0) {
      this.gullJoinT = 1.5 + Math.random() * 2.5;
      if (fast) {
        const want = Math.min(5, 1 + Math.floor(ship.speed / 6));
        let have = 0;
        for (const g of this.gullData) if (g.mode === 'escort') have++;
        if (have < want) {
          let best: Gull | null = null, bd = 260 * 260;
          for (const g of this.gullData) {
            if (g.mode !== 'orbit') continue;
            const d = (g.x - ship.x) ** 2 + (g.z - ship.z) ** 2;
            if (d < bd) { bd = d; best = g; }
          }
          if (best) {
            best.mode = 'escort';
            best.timer = 25 + Math.random() * 55;
            // mal vorn, mal seitlich, oft hinter dem Heck (dort gibt es Futter)
            best.ahead = (Math.random() < 0.45 ? -1 : 1) * (4 + Math.random() * 16);
            best.side = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 10);
          }
        }
      } else if (this.stillT > 5) {
        // Schiff liegt still: ein bis drei Möwen aus der Nähe landen daneben
        let sitting = 0;
        for (const g of this.gullData) if (g.mode === 'sit') sitting++;
        if (sitting < 3 && Math.random() < 0.6) {
          let best: Gull | null = null, bd = 260 * 260;
          for (const g of this.gullData) {
            if (g.mode !== 'orbit' && g.mode !== 'escort') continue;
            const d = (g.x - ship.x) ** 2 + (g.z - ship.z) ** 2;
            if (d < bd) { bd = d; best = g; }
          }
          if (best) {
            best.mode = 'sit';
            const a = Math.random() * Math.PI * 2, rr = 5 + Math.random() * 9;
            // Landepunkt im Wasser neben dem Schiff (Weltkoordinate); cx/cz sind im Sitzen der Landepunkt, die Heimat merkt sich homeX/homeZ
            best.homeX = best.homeX ?? best.cx; best.homeZ = best.homeZ ?? best.cz;
            best.cx = ship.x + Math.cos(a) * rr; best.cz = ship.z + Math.sin(a) * rr;
            best.timer = 12 + Math.random() * 28;
          }
        }
      }
    }
    this.gullData.forEach((d, i) => {
      d.timer -= dt;
      // ---- Ziel und Wunschtempo je Verhalten ----
      let tx: number, tz: number, ty: number, wantSpd: number, rate = 1.3, flapBase = 0, flapBoost = 0;
      const wy = heightAt(d.x, d.z);
      if (d.mode !== 'sit' && d.homeX !== undefined) { d.cx = d.homeX; d.cz = d.homeZ!; d.homeX = undefined; d.homeZ = undefined; }
      if (d.mode === 'escort') {
        if ((!fast && this.stillT > 2) || !sailing || d.timer <= 0) { d.mode = 'orbit'; d.timer = 0; }
        tx = ship.x + sh * d.ahead + ch * d.side; tz = ship.z + ch * d.ahead - sh * d.side;
        ty = 6 + (i % 4) * 1.6 + Math.sin(this.t * 0.5 + i) * 1.8;
        const dist = Math.hypot(tx - d.x, tz - d.z);
        wantSpd = Math.max(6, ship.speed * 1.02 + Math.min(10, dist * 0.45));
        rate = 1.9;
        flapBase = 0.3;
      } else if (d.mode === 'sit') {
        if (fast && d.timer > 0.5 + (i % 5) * 0.6) d.timer = 0.5 + (i % 5) * 0.6;
        if (d.timer <= 0) { d.mode = 'climb'; d.timer = 3 + Math.random() * 2; }
        tx = d.cx; tz = d.cz; ty = wy + 0.12;
        const dist = Math.hypot(tx - d.x, tz - d.z);
        if (dist < 1.6 && d.y < wy + 0.5) {
          // gelandet: auf dem Wasser, Flügel angelegt (aFlap.y < 0), wippt mit den Wellen
          // 6.0: der Rumpf schwimmt halb eingetaucht (Ursprung der sitzenden Möwe = Füße), die Flügel legen sich in einem Zug an
          d.spd = 0; d.y += (wy - 0.115 + Math.sin(this.t * 1.3 + i) * 0.02 - d.y) * Math.min(1, dt * 5); d.pitch *= 0.9; d.roll *= 0.9; d.fl = Math.max(-1, d.fl - dt * 2.6);
          d.yaw += Math.sin(this.t * 0.2 + i * 3) * 0.2 * dt;
          fa[i * 2] = d.ph; fa[i * 2 + 1] = d.fl;
          this.placeGull(i, d);
          return;
        }
        // Landeanflug: flach hinunter, Tempo nimmt ab, Flügel breit (bremsen)
        wantSpd = Math.max(2.2, Math.min(9, dist * 0.5));
        ty = dist > 14 ? 5 : wy + 0.25 + dist * 0.2;
        flapBase = 0.55;
      } else if (d.mode === 'dive') {
        tx = d.x + Math.sin(d.yaw) * 10; tz = d.z + Math.cos(d.yaw) * 10; ty = wy + 0.15;
        wantSpd = 15; rate = 0.6;
        if (d.y < wy + 0.6) {
          this.spray.emit(5, d.x, wy + 0.1, d.z, { speed: 0.9, up: 3.2, life: 0.6, color: GULL_SPRAY, gravity: 11, spread: 0.6, size: 0.3 });
          this.onSplash?.(d.x, d.z, 0.7);
          d.mode = 'climb'; d.timer = 2.5 + Math.random();
        }
      } else if (d.mode === 'climb') {
        tx = d.x + Math.sin(d.yaw) * 20; tz = d.z + Math.cos(d.yaw) * 20; ty = Math.max(d.h * 0.6, wy + 9);
        wantSpd = 9; flapBoost = 1; rate = 0.9;
        if (d.timer <= 0) d.mode = 'orbit';
      } else {
        // orbit: Kreis um die Heimatinsel in Aufwind-Wellen, Ziel liegt auf dem Kreis ein Stück voraus
        const homeA = Math.atan2(d.z - d.cz, d.x - d.cx);
        const r = d.r * (1 + 0.15 * Math.sin(this.t * 0.2 + i));
        const a2 = homeA + d.dir * 0.45;
        tx = d.cx + Math.cos(a2) * r; tz = d.cz + Math.sin(a2) * r;
        ty = d.h + Math.sin(this.t * 0.7 + i) * 2.2;
        wantSpd = 6.5 + (i % 5) * 0.7 + (d.tidy - 0.5) * 2;
        // fern von der Insel (kommt von einer Begleitung zurück): gerade heimwärts
        const hd = Math.hypot(d.x - d.cx, d.z - d.cz);
        if (hd > d.r * 1.8) { tx = d.cx; tz = d.cz; wantSpd = 10; rate = 0.8; }
        // gelegentlich Sturzflug auf einen Fisch, wenn sie über offenem Wasser sind
        if (hd > d.r * 0.7 && Math.random() < dt / 170 && d.y < d.h + 3) { d.mode = 'dive'; d.timer = 4; }
      }
      // 4.9.8b: im Sturm flach über dem Wasser
      if (d.mode !== 'sit') ty = wy + (ty - wy) * this.gate.height;
      // ---- Steuern, Bewegen ----
      const want = Math.atan2(tx - d.x, tz - d.z);
      const diff = ((want - d.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      d.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff));
      d.roll += ((-Math.max(-1, Math.min(1, diff)) * 0.6) - d.roll) * Math.min(1, dt * 2.2);
      d.spd += (wantSpd - d.spd) * Math.min(1, dt * 1.1);
      const vy = Math.max(-7, Math.min(4.5, (ty - d.y) * 0.7));
      d.y += vy * dt;
      d.x += Math.sin(d.yaw) * d.spd * dt; d.z += Math.cos(d.yaw) * d.spd * dt;
      d.pitch += (Math.atan2(vy, Math.max(d.spd, 1)) - d.pitch) * Math.min(1, dt * 3);
      // Flügel: Gleiten und Schlagen im Wechsel, beim Steigen kräftig; Begleiter schlagen mehr, Landende bremsen mit breiten Flügeln
      const cyc = Math.sin(this.t * 0.35 + d.ph + i * 1.7);
      let wantFl = 0.12 + 0.88 * clamp01((cyc + 0.2) / 0.6) + Math.max(0, vy) * 0.25;
      wantFl = Math.min(1, Math.max(flapBase, wantFl) + flapBoost);
      if (d.fl < 0) d.fl = Math.min(0, d.fl + dt * 5); else d.fl += (wantFl - d.fl) * Math.min(1, dt * 2.5);
      d.ph += dt * (7 + (i % 4) * 0.9) * (0.35 + 0.65 * d.fl);
      fa[i * 2] = d.ph;
      fa[i * 2 + 1] = d.fl;
      this.placeGull(i, d);
    });
    this.gulls.instanceMatrix.needsUpdate = true;
    this.gullFlap.needsUpdate = true;
  }

  private placeGull(i: number, d: Gull) {
    this.dummy.position.set(d.x, d.y, d.z);
    this.dummy.rotation.set(-d.pitch, d.yaw, d.roll, 'YXZ');
    // 4.9.8b: Wetter-Tor – überzählige Möwen schrumpfen weich weg (Orkan: keine), kommen ebenso zurück
    const want = i < Math.round(GULLS * this.gate.shown) ? 1 : 0, v = this.gullVis;
    v[i] += Math.max(-0.02, Math.min(0.02, want - v[i]));
    this.dummy.scale.setScalar((0.9 + d.tidy * 0.2) * v[i]);
    this.dummy.updateMatrix();
    this.gulls.setMatrixAt(i, this.dummy.matrix);
  }

  update(dt: number, heightAt: (x: number, z: number) => number, ship: { x: number; z: number; heading: number; speed: number }, sailing: boolean) {
    this.t += dt;
    this.updateGulls(dt, heightAt, ship, sailing);

    // Flaschenpost dümpelt mit der See: nickt, rollt, dreht sich langsam (gezeichnet mit dem gebackenen Glas, `bottle600.ts`)
    this.bottles.begin();
    for (const f of this.floaters) {
      f.t += dt;
      if (f.kind !== 'bottle' || Math.hypot(f.x - ship.x, f.z - ship.z) > 420) continue;
      const a = f.t * 0.09, hx = heightAt(f.x + 0.6, f.z) - heightAt(f.x - 0.6, f.z), hz = heightAt(f.x, f.z + 0.6) - heightAt(f.x, f.z - 0.6);
      this.dummy.position.set(f.x, heightAt(f.x, f.z) + 0.02 + Math.sin(f.t * 1.9) * 0.015, f.z);
      this.dummy.rotation.set(Math.atan2(hz, 1.2) + Math.sin(f.t * 1.4) * 0.07, a, -Math.atan2(hx, 1.2) + BOTTLE.tilt + Math.cos(f.t * 1.1) * 0.08, 'XZY');
      this.dummy.scale.setScalar(0.78); this.dummy.updateMatrix(); this.dummy.rotation.order = 'XYZ';
      this.bottles.put(this.dummy.matrix, 0);
    }
    this.bottles.end();
    for (const d of this.digs) d.marker.rotation.z += dt * 0.6;
  }
}

let X_TEX: CanvasTexture | null = null;
function xTexture() {
  if (X_TEX) return X_TEX;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.lineWidth = 12;
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(12, 12); g.lineTo(52, 52); g.moveTo(52, 12); g.lineTo(12, 52); g.stroke();
  X_TEX = markShared(new CanvasTexture(c));
  return X_TEX;
}
