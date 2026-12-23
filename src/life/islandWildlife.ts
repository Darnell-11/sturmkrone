/**
 * Patch 4.9.8b – Tierwelt einer belebten Insel, rein aus dem Blueprint (`WildlifeDef`): Möwen über Hafen, Kai, Kathedrale und Mauern (sitzen auf
 * echten Kanten, fliegen bei Annäherung auf), Fischschwärme unter Wasser am Steg, Hunde, Katzen und Krabben.
 *
 * Darstellung nur über Instanz-Netze mit vorhandenen Materialien: Möwen mit dem Möwen-Material (`createGulls`), Hund, Katze und Krabbe seit 6.0 aus
 * Blender (`cityAnimals600.ts`: Fell je Bildpunkt, ein Kartenblatt), Hafenfische als Schwarm der Meerestiere (`fauna600.ts`) – kein neues Programm.
 * Die Modelle kommen nach dem Hauptmenü (`load`); bis dahin fehlen nur ihre Netze, die Tiere selbst leben schon.
 * Nichts Neues je Bild: alle Zustände liegen in vorab angelegten Feldern, Matrizen über ein modulweites `Object3D`.
 */
import { Object3D, type InstancedMesh, type Material, type Scene, type Texture, type Vector3 } from 'three';
import { createGulls } from '../world/gull';
import { FaunaSchwarm, loadFauna } from '../world/fauna600';
import { CAT_HIPS, CAT_TAIL, cityInstances, DOG_NECK, loadCityAnimals } from './cityAnimals600';
import type { IslandLifeBlueprint, P2 } from './islandLifeBlueprint';
import type { LifeNav } from './lifeNav';
import { FAUNA, faunaState, type FaunaState } from './lifeRules';
import { hashN, weatherMode } from './npcSchedule';

/** Boden und Wasser der Welt (Weltkoordinaten) */
export interface WildlifeHost {
  height(x: number, z: number, y?: number): number;
  water(x: number, z: number): number;
  /** Steht dort eine Wand, Kiste oder anderes festes Hindernis (Kreis mit Radius r)? */
  blocked?(x: number, z: number, r: number, y: number): boolean;
  /** Netze vor dem ersten Zeigen übersetzen und Karten einzeln hochladen (nach dem Hauptmenü) */
  warm?(o: Object3D): void;
  upload?(t: Texture): void;
}

/** 4.9.8b-Polish: Hüftgelenke der vier Hundebeine im Körperraum (vorn links, vorn rechts, hinten links, hinten rechts) */
export const DOG_HIPS: readonly (readonly [number, number, number])[] = [[0.085, 0.45, 0.22], [-0.085, 0.45, 0.22], [0.085, 0.45, -0.22], [-0.085, 0.45, -0.22]];
/**
 * 4.9.8b-Polish – Trab: diagonale Beinpaare schwingen gleich (vorn links + hinten rechts, vorn rechts + hinten links), die Paare gegenläufig.
 * `phase` in rad (läuft mit der zurückgelegten Strecke), `k` 0 … 1 (Stand → Trab). Rein, getestet.
 */
export function dogLegAngles(phase: number, k: number, out: number[]): number[] {
  const a = Math.sin(phase) * FAUNA.dogTrot.swing * k;
  out[0] = a; out[3] = a; out[1] = -a; out[2] = -a;
  return out;
}
/**
 * 4.9.8b-Polish – Katzen-Schwanz aus drei Gliedern: in Ruhe eine liegende S-Kurve (Gierwinkel je Glied wechseln das Vorzeichen) mit langsamer
 * Welle, beim Traben ein angehobenes Fragezeichen. `yaw`/`pitch` je Glied relativ zum Körper (rad). Rein, getestet.
 */
export function catTailPose(t: number, moving: boolean, phase: number, yaw: number[], pitch: number[]): void {
  const T = FAUNA.catTail, w = Math.sin(t * 1.3 + phase) * T.wave, k = moving ? 0.35 : 1;
  let acc = 0;
  for (let i = 0; i < T.segs; i++) {
    acc += T.bend[i] * k * (1 + (i === 0 ? w : -w * 0.6)) + (i === T.segs - 1 ? w * 0.8 : 0);
    yaw[i] = acc;
    pitch[i] = moving ? [0.55, 0.3, -0.35][i] : [-0.22, 0, 0.04][i];
  }
}
/** Bewohner, denen die Hunde ausweichen (`TownFolk` erfüllt das von selbst) */
export interface FolkSpot { readonly x: number; readonly z: number; readonly shown: boolean }
/** 6.0: Hund als liegende Kapsel: Schnauze und Hinterteil auf der Längsachse (m), Halbmesser samt Beinen einer stehenden Person, höchstes Ausweichtempo */
export const DOG_BODY = { nose: 0.62, tail: -0.38, r: 0.5, step: 1.5 } as const;
/**
 * 6.0: Schritt, mit dem ein Hund an (x, z) mit Blick `yaw` einer Person an (px, pz) aus dem Weg geht: quer und längs weg von der nächsten Stelle seiner
 * Längsachse; liegt sie genau mittig, nach rechts. Rein, getestet; `out` = Verschiebung in Metern, Rückgabe = Überlappung (0 = frei).
 */
export function dogClear(x: number, z: number, yaw: number, px: number, pz: number, out: { x: number; z: number }): number {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), dx = px - x, dz = pz - z, s = Math.max(DOG_BODY.tail, Math.min(DOG_BODY.nose, dx * fx + dz * fz));
  let nx = fx * s - dx, nz = fz * s - dz;
  const d = Math.hypot(nx, nz), over = DOG_BODY.r - d;
  out.x = 0; out.z = 0;
  if (over <= 0) return 0;
  // steht die Person fast auf der Längsachse, wäre „weg“ nur rückwärts: seitlich ausweichen
  const side = nx * fz - nz * fx, k = 1 - Math.min(1, Math.abs(side) / 0.2), sg = side < -0.01 ? -1 : 1;
  if (d > 1e-4) { nx /= d; nz /= d; } else { nx = 0; nz = 0; }
  nx += fz * sg * k; nz -= fx * sg * k;
  const l = Math.hypot(nx, nz) || 1;
  out.x = (nx / l) * over; out.z = (nz / l) * over;
  return over;
}
const _clear = { x: 0, z: 0 };
/** Felltöne der Hunde und Katzen (Faktoren auf die Karte) */
const DOG_COATS = [[1, 1, 1], [0.62, 0.55, 0.52], [1.22, 1.1, 0.92]] as const, CAT_COATS = [[1, 1, 1], [1.75, 1.05, 0.62], [0.5, 0.5, 0.54], [1.2, 1.12, 1.02]] as const;
const D = new Object3D();
const wrap = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));
const turn = (cur: number, want: number, max: number) => { const d = wrap(want - cur); return cur + (d > max ? max : d < -max ? -max : d); };

interface Gull { mode: 0 | 1 | 2 | 3; up: number; zone: number; perch: number; x: number; y: number; z: number; yaw: number; roll: number; pitch: number; spd: number; ph: number; fl: number; vis: number; dir: number; t: number; seed: number }
const G_FLY = 0, G_LAND = 1, G_SIT = 2, G_UP = 3;

interface Walker { x: number; y: number; z: number; yaw: number; path: Float32Array; pi: number; pn: number; t: number; spot: number; head: number; home: number; seed: number; hop: number; perchY: number; flee: number; gait: number; trot: number; lx: number; lz: number; on: number; amp: number }
const _legs = [0, 0, 0, 0], _ty = [0, 0, 0], _tp = [0, 0, 0];

/**
 * Die Tierwelt einer Insel. `ox`/`oz` = Inselmitte in der Welt (Blueprint-Koordinaten sind Inselkoordinaten).
 * `update` je Bild mit Uhrzeit, Wetter, Spielfigur (zu Fuß oder null), ihrem Tempo, Schiff (Rumpf über den Fischen) und Kamera.
 */
export class IslandWildlife {
  readonly group: Object3D[] = [];
  private readonly gullMesh: InstancedMesh;
  private readonly gullFlap: Float32Array;
  private readonly gullAttr: { needsUpdate: boolean };
  private readonly gulls: Gull[] = [];
  private readonly perchTaken: Int16Array;
  private fish: FaunaSchwarm | null = null;
  private crabs: FaunaSchwarm | null = null;
  private readonly fishSt: Float32Array;
  private readonly fishOff: Float32Array;
  private readonly dogs: Walker[] = [];
  private readonly cats: Walker[] = [];
  /** Netze aus Blender (null, bis `load` fertig ist); Beine: vorn und hinten je ein Netz, je Tier links und rechts */
  private m: Record<'dogBody' | 'dogHead' | 'dogLegF' | 'dogLegH' | 'catLie' | 'catWalk' | 'catLegF' | 'catLegH' | 'catTail', InstancedMesh> | null = null;
  private asked = false;
  private readonly crabSt: Float32Array;
  private readonly st: FaunaState = { gullsFly: 1, gullsShown: 1, gullHeight: 1, fishDepth: 1, dogsShelter: false, catsShelter: false, crabs: true };
  private crabK = 1;
  private t = 0;
  /** Zähler für Prüfungen (sichtbare Tiere je Art) */
  readonly counts = { gullsFlying: 0, gullsPerched: 0, gullsShown: 0, fish: 0, fishMinDepth: 99, dogs: 0, cats: 0, crabs: 0, dogsSheltered: 0, catsSheltered: 0 };

  constructor(private readonly bp: IslandLifeBlueprint, private readonly ox: number, private readonly oz: number, private readonly nav: LifeNav, private readonly host: WildlifeHost, private readonly scene: Scene) {
    const W = bp.wildlife;
    // Möwen
    const swarm = createGulls(FAUNA.gulls);
    this.gullMesh = swarm.mesh; this.gullMesh.userData.noOutline = true;
    this.gullFlap = swarm.flap.array as Float32Array; this.gullAttr = swarm.flap;
    scene.add(this.gullMesh); this.group.push(this.gullMesh);
    this.perchTaken = new Int16Array(W.gullPerches.length).fill(-1);
    for (let i = 0; i < FAUNA.gulls; i++) {
      const s = hashN(bp.seed, 0x6011, i), zone = s % Math.max(1, W.gullZones.length), z = W.gullZones[zone];
      const a = ((s >>> 8) % 628) / 100;
      this.gulls.push({ mode: G_FLY, up: 0, zone, perch: -1, x: ox + z.x + Math.cos(a) * z.r, y: z.y, z: oz + z.z + Math.sin(a) * z.r, yaw: a + Math.PI / 2, roll: 0, pitch: 0, spd: FAUNA.gullSpeed, ph: (s >>> 4) % 7, fl: 0.6, vis: 1, dir: s & 1 ? 1 : -1, t: ((s >>> 12) % 100) / 10, seed: s });
    }
    // Fische: je Schwarm feste Bahnen (Radius, Winkel, Tempo) plus Fluchtversatz
    const nf = W.fishZones.length * FAUNA.fishPer;
    this.fishSt = new Float32Array(nf * 4);
    this.fishOff = new Float32Array(nf * 2);
    for (let i = 0; i < nf; i++) {
      const s = hashN(bp.seed, 0xf15, i);
      this.fishSt[i * 4] = 0.35 + ((s % 100) / 100) * 0.65; this.fishSt[i * 4 + 1] = ((s >>> 8) % 628) / 100;
      this.fishSt[i * 4 + 2] = (0.5 + ((s >>> 16) % 100) / 120) * (s & 1 ? 1 : -1); this.fishSt[i * 4 + 3] = ((s >>> 20) % 100) / 100;
    }
    // Hunde und Katzen
    const walker = (x: number, z: number, yaw: number, home: number, seed: number, perchY = 0): Walker => ({ x, y: perchY, z, yaw, path: new Float32Array(160), pi: 0, pn: 0, t: 2 + (seed % 9), spot: 0, head: 0, home, seed, hop: 0, perchY, flee: 0, gait: (seed % 628) / 100, trot: 0, lx: x, lz: z, on: 0, amp: 0 });
    const gy = (x: number, z: number) => { const h = host.height(x, z); return Number.isFinite(h) ? h : 1; };
    W.dogZones.forEach((dz, i) => { const s = dz.spots[0]; this.dogs.push(walker(ox + s[0], oz + s[1], s[2], i, hashN(bp.seed, 0xd06, i), gy(ox + s[0], oz + s[1]))); });
    W.catZones.forEach((cz, i) => { const s = cz.spots[0]; if (!s) return; const fx = ox + (s[4] ?? s[0]), fz = oz + (s[5] ?? s[1]), c = walker(fx, fz, s[3], i, hashN(bp.seed, 0xca7, i), gy(fx, fz)); c.hop = 1; this.cats.push(c); });
    // Krabben: Lage auf der Linie (0 … 1), Tempo, Pause
    const nc = W.crabZones.length * FAUNA.crabsPer;
    this.crabSt = new Float32Array(nc * 4);
    for (let i = 0; i < nc; i++) { const s = hashN(bp.seed, 0xc4ab, i); this.crabSt[i * 4] = ((s % 1000) / 1000); this.crabSt[i * 4 + 2] = (s >>> 10) % 3; }
  }

  /** Modelle holen (einmal, nach dem Hauptmenü); Karten gehen einzeln hoch, die Netze werden vor dem Zeigen übersetzt */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    void (async () => {
      try {
        const [m, f, kr] = await Promise.all([loadCityAnimals(), loadFauna('fisch'), loadFauna('krabbe')]), W = this.bp.wildlife;
        for (const t of [...m.textures, ...kr.textures]) { this.host.upload?.(t); await new Promise((r) => setTimeout(r, 60)); }
        const nd = this.dogs.length, nc = this.cats.length, dog = (i: number) => DOG_COATS[i % DOG_COATS.length], cat = (i: number) => CAT_COATS[i % CAT_COATS.length];
        const set = {
          dogBody: cityInstances(m, 'hund_rumpf', nd, true, dog), dogHead: cityInstances(m, 'hund_kopf', nd, true, dog),
          dogLegF: cityInstances(m, 'hund_bein_v', nd * 2, true, (i) => dog(i >> 1)), dogLegH: cityInstances(m, 'hund_bein_h', nd * 2, true, (i) => dog(i >> 1)),
          catLie: cityInstances(m, 'katze_liegt', nc, true, cat), catWalk: cityInstances(m, 'katze_laeuft', nc, true, cat),
          catLegF: cityInstances(m, 'katze_bein_v', nc * 2, false, (i) => cat(i >> 1)), catLegH: cityInstances(m, 'katze_bein_h', nc * 2, false, (i) => cat(i >> 1)),
          catTail: cityInstances(m, 'katze_schwanz', nc * FAUNA.catTail.segs * CAT_TAIL.sub, false, (i) => cat(Math.floor(i / (FAUNA.catTail.segs * CAT_TAIL.sub)))),
        };
        const fish = new FaunaSchwarm('fisch', f, W.fishZones.length * FAUNA.fishPer), crabs = new FaunaSchwarm('krabbe', kr, Math.max(1, W.crabZones.length * FAUNA.crabsPer), true), g = new Object3D();
        // wie die Fischschwärme der Lagunen: das Meer verschluckt Rot
        for (let i = 0; i < fish.cap; i++) { const k = 0.88 + 0.12 * Math.sin(i * 7.3); fish.tint(i, 0.4 * k, 1.35 * k, 1.25 * k); }
        for (const im of Object.values(set)) g.add(im);
        g.add(fish.group, crabs.group);
        this.host.warm?.(g);
        for (const im of Object.values(set)) { im.visible = false; this.scene.add(im); this.group.push(im); }
        this.scene.add(fish.group, crabs.group); this.group.push(fish.group, crabs.group);
        this.m = set; this.fish = fish; this.crabs = crabs;
      } catch (e) { console.warn('Stadttiere:', e); }
    })();
  }

  update(dt: number, hour: number, weatherId: string, fury: number, player: Vector3 | null, pSpeed: number, hull: { x: number; z: number } | null, cam: Vector3) {
    // fern: nichts rechnen (die Netze bleiben stehen; über 260 m sieht man die Tiere nicht)
    const far = Math.hypot(cam.x - this.ox, cam.z - this.oz) > 420;
    for (const m of this.group) m.visible = !far;
    if (far) return;
    this.t += dt;
    const st = faunaState(hour, weatherMode(weatherId, fury), this.st);
    const c = this.counts;
    c.gullsFlying = c.gullsPerched = c.gullsShown = c.fish = c.dogs = c.cats = c.crabs = c.dogsSheltered = c.catsSheltered = 0; c.fishMinDepth = 99;
    this.updateGulls(dt, st, player);
    this.updateFish(dt, st, player, hull);
    this.fish?.commit(cam);
    this.seen = Infinity; this.updateDogs(dt, st, player, cam); this.show(this.seen, 'dogBody', 'dogHead', 'dogLegF', 'dogLegH');
    this.seen = Infinity; this.updateCats(dt, st, player, pSpeed, cam); this.show(this.seen, 'catLie', 'catWalk', 'catLegF', 'catLegH', 'catTail');
    this.updateCrabs(dt, st, player, cam);
  }

  /** Kleinste Entfernung (Quadrat) eines Tiers der Art zur Kamera im laufenden Bild; darüber hinaus wird die Art nicht gezeichnet */
  private seen = Infinity;
  private near(x: number, z: number, cam: Vector3) { const d = (x - cam.x) ** 2 + (z - cam.z) ** 2; if (d < this.seen) this.seen = d; }
  private show(d2: number, ...part: (keyof NonNullable<IslandWildlife['m']>)[]) {
    if (!this.m) return;
    const r = part[0] === 'catLie' ? 90 : 170;
    for (const p of part) { const im = this.m[p]; im.visible = d2 < r * r; if (im.visible) im.instanceMatrix.needsUpdate = true; }
  }

  // ---------- Möwen ----------
  private updateGulls(dt: number, st: FaunaState, player: Vector3 | null) {
    const W = this.bp.wildlife, P = W.gullPerches, fa = this.gullFlap, n = this.gulls.length;
    const shown = Math.round(n * st.gullsShown), flyN = Math.round(shown * st.gullsFly);
    for (let i = 0; i < n; i++) {
      const g = this.gulls[i];
      g.t -= dt;
      const want = i < shown ? 1 : 0;
      g.vis += Math.max(-dt * 0.6, Math.min(dt * 0.6, want - g.vis));
      // sitzen sollen: die über der Flugzahl (nachts alle), auf einem freien Sitzplatz
      const shouldSit = i >= flyN && want > 0;
      if (g.mode === G_FLY && shouldSit && g.t <= 0 && P.length) {
        let best = -1, bd = Infinity;
        for (let k = 0; k < P.length; k++) {
          if (this.perchTaken[k] >= 0) continue;
          const p = P[k], d = (this.ox + p.x - g.x) ** 2 + (this.oz + p.z - g.z) ** 2 + ((i * 37 + k * 11) % 13) * 40;
          if (player && Math.hypot(this.ox + p.x - player.x, this.oz + p.z - player.z) < FAUNA.gullFlee * 2) continue;
          if (d < bd) { bd = d; best = k; }
        }
        if (best >= 0) { g.mode = G_LAND; g.perch = best; this.perchTaken[best] = i; }
      }
      if ((g.mode === G_SIT || g.mode === G_LAND) && (!shouldSit || want === 0)) this.leavePerch(g, i, 4 + (i % 3));
      // Annäherung: auffliegen
      if (g.mode === G_SIT && player && Math.hypot(player.x - g.x, player.z - g.z) < FAUNA.gullFlee && Math.abs(player.y - g.y) < 4) this.leavePerch(g, i, 12 + (i % 5) * 2);
      let tx: number, ty: number, tz: number, wantSpd = FAUNA.gullSpeed + (i % 4) * 0.4, rate = 1.4;
      if (g.mode === G_SIT) {
        const p = P[g.perch];
        // 6.0: steht auf den Füßen; die Flügel legen sich in einem Zug an
        const sk = Math.min(1, dt * 6); g.x += (this.ox + p.x - g.x) * sk; g.z += (this.oz + p.z - g.z) * sk; g.y += (p.y - g.y) * sk; g.pitch *= 1 - sk; g.roll *= 1 - sk; g.fl = Math.max(-1, g.fl - dt * 2.6);
        g.yaw = turn(g.yaw, p.yaw + Math.sin(this.t * 0.3 + i) * 0.35, 2.5 * dt);
        fa[i * 2] = g.ph; fa[i * 2 + 1] = g.fl;
        this.placeGull(i, g); c_count(this.counts, 'gullsPerched', g.vis);
        continue;
      }
      if (g.mode === G_LAND) {
        const p = P[g.perch];
        tx = this.ox + p.x; tz = this.oz + p.z;
        const d = Math.hypot(tx - g.x, tz - g.z);
        ty = p.y + Math.min(6, d * 0.35);
        wantSpd = Math.max(1.8, Math.min(8, d * 0.6)); rate = 2.6;
        if (d < 0.5 && Math.abs(g.y - p.y) < 0.6) { g.mode = G_SIT; }
      } else {
        // Kreis über der Zone (Aufwind), Fischschwarm in der Nähe zieht die Bahn tiefer; im Sturm flach
        const z = W.gullZones[g.zone];
        const cx = this.ox + z.x, cz = this.oz + z.z;
        const a = Math.atan2(g.z - cz, g.x - cx) + g.dir * 0.5;
        const r = z.r * (0.85 + 0.2 * Math.sin(this.t * 0.17 + i));
        tx = cx + Math.cos(a) * r; tz = cz + Math.sin(a) * r;
        const wy = this.host.water(g.x, g.z);
        ty = Math.max(wy + 3, wy + (z.y + Math.sin(this.t * 0.6 + i) * 2) * st.gullHeight);
        if (g.mode === G_UP) { g.up -= dt; ty += 3; rate = 1; if (g.up <= 0) g.mode = G_FLY; }
        // die Unsichtbaren ziehen davon (hoch und weg), statt zu verschwinden, wo man hinsieht – ganz ausgeblendet warten sie geparkt
        // knapp außerhalb ihres Kreises (sonst flogen sie im 24-h-Orkan Kilometer weit und kamen danach erst nach Minuten zurück)
        if (want === 0) {
          if (g.vis < 0.02) {
            const pa = (g.seed % 628) / 100;
            g.x = cx + Math.cos(pa) * (z.r + 60); g.z = cz + Math.sin(pa) * (z.r + 60); g.y = z.y + 25; g.yaw = pa + Math.PI; g.mode = G_FLY;
            fa[i * 2] = g.ph; fa[i * 2 + 1] = 0;
            this.placeGull(i, g);
            continue;
          }
          ty += 20; tx = g.x + Math.sin(g.yaw) * 30; tz = g.z + Math.cos(g.yaw) * 30;
        }
      }
      const wantYaw = Math.atan2(tx - g.x, tz - g.z), diff = wrap(wantYaw - g.yaw);
      g.yaw += Math.max(-rate * dt, Math.min(rate * dt, diff));
      // Schräglage in der Kurve (Banking)
      g.roll += (-Math.max(-1, Math.min(1, diff)) * 0.7 - g.roll) * Math.min(1, dt * 2.4);
      g.spd += (wantSpd - g.spd) * Math.min(1, dt * 1.2);
      const vy = Math.max(-5, Math.min(4, (ty - g.y) * 0.8));
      g.y += vy * dt;
      g.x += Math.sin(g.yaw) * g.spd * dt; g.z += Math.cos(g.yaw) * g.spd * dt;
      g.pitch += (Math.atan2(vy, Math.max(g.spd, 1)) - g.pitch) * Math.min(1, dt * 3);
      // Flügel: asynchrones Schlagen und Gleiten (eigene Phase je Möwe), beim Steigen und Landen kräftig
      const cyc = Math.sin(this.t * 0.4 + g.seed % 7 + i * 1.3);
      const wantFl = Math.min(1, (g.mode !== G_FLY ? 0.7 : 0.1) + 0.9 * Math.max(0, Math.min(1, (cyc + 0.15) / 0.6)) + Math.max(0, vy) * 0.2);
      if (g.fl < 0) g.fl = Math.min(0, g.fl + dt * 5); else g.fl += (wantFl - g.fl) * Math.min(1, dt * 2.5);
      g.ph += dt * (7.5 + (i % 4) * 0.8) * (0.35 + 0.65 * g.fl);
      fa[i * 2] = g.ph; fa[i * 2 + 1] = g.fl;
      this.placeGull(i, g); c_count(this.counts, 'gullsFlying', g.vis);
    }
    this.counts.gullsShown = shown;
    this.gullMesh.instanceMatrix.needsUpdate = true;
    this.gullAttr.needsUpdate = true;
  }

  private leavePerch(g: Gull, i: number, t: number) {
    if (g.perch >= 0 && this.perchTaken[g.perch] === i) this.perchTaken[g.perch] = -1;
    // erst steil hoch (1,6 s), danach frühestens nach t Sekunden wieder landen
    g.perch = -1; g.mode = G_UP; g.up = 1.6; g.t = t; g.spd = Math.max(g.spd, 3);
  }

  private placeGull(i: number, g: Gull) {
    D.position.set(g.x, g.y, g.z);
    D.rotation.set(-g.pitch, g.yaw, g.roll, 'YXZ');
    D.scale.setScalar(0.85 * g.vis + 1e-4);
    D.updateMatrix();
    this.gullMesh.setMatrixAt(i, D.matrix);
  }

  // ---------- Fische ----------
  private updateFish(dt: number, st: FaunaState, player: Vector3 | null, hull: { x: number; z: number } | null) {
    const W = this.bp.wildlife, S = this.fishSt, O = this.fishOff;
    const swimmer = player && player.y < this.host.water(player.x, player.z) + 0.2 ? player : null;
    let k = 0;
    for (let zi = 0; zi < W.fishZones.length; zi++) {
      const z = W.fishZones[zi], cx = this.ox + z.x + Math.sin(this.t * 0.07 + zi) * z.r * 0.3, cz = this.oz + z.z + Math.cos(this.t * 0.06 + zi * 2) * z.r * 0.3;
      for (let f = 0; f < FAUNA.fishPer; f++, k++) {
        const r = S[k * 4] * z.r * 0.6, a = S[k * 4 + 1] + this.t * S[k * 4 + 2] * 0.6;
        let x = cx + Math.cos(a) * r + O[k * 2], zz = cz + Math.sin(a) * r + O[k * 2 + 1];
        // Flucht vor Rumpf oder Schwimmer: weg vom Störer, danach langsam zurück in den Schwarm
        for (const th of [hull, swimmer]) {
          if (!th) continue;
          const dx = x - th.x, dz = zz - th.z, d = Math.hypot(dx, dz);
          if (d < FAUNA.fishFlee && d > 1e-3) { const push = (FAUNA.fishFlee - d) * 3.2 * dt; O[k * 2] += (dx / d) * push; O[k * 2 + 1] += (dz / d) * push; }
        }
        O[k * 2] *= 1 - Math.min(1, dt * 0.35); O[k * 2 + 1] *= 1 - Math.min(1, dt * 0.35);
        x = cx + Math.cos(a) * r + O[k * 2]; zz = cz + Math.sin(a) * r + O[k * 2 + 1];
        const wy = this.host.water(x, zz);
        let y = wy - z.depth * st.fishDepth - S[k * 4 + 3] * 0.4;
        const bed = this.host.height(x, zz);
        if (Number.isFinite(bed) && bed < wy) y = Math.max(y, bed + 0.12);
        y = Math.min(y, wy - FAUNA.fishMinDepth);
        // unter festem Boden (Steg-Pfahl, Ufer): nicht zeichnen
        const under = !(Number.isFinite(bed) && bed > wy - FAUNA.fishMinDepth - 0.1);
        // Blick in Schwimmrichtung (Tangente der Kreisbahn), Schwanzschlag als kleines Pendeln
        const sg = S[k * 4 + 2] > 0 ? 1 : -1, yaw = Math.atan2(-Math.sin(a) * sg, Math.cos(a) * sg);
        if (under) this.fish?.put(k, x, y, zz, yaw, 0, 0, 0.24 + S[k * 4 + 3] * 0.12); else this.fish?.hide(k);
        if (under) { this.counts.fish++; this.counts.fishMinDepth = Math.min(this.counts.fishMinDepth, wy - y); }
      }
    }
  }

  // ---------- Hunde ----------
  /** Bewohner der Insel (setzt die Seewelt): Hunde stehen und laufen nie durch sie hindurch */
  folk: readonly FolkSpot[] = [];
  /** 6.0: Platz machen: weicht Bewohnern und der Spielfigur aus, im Lauf wie im Stand; steht jemand auf seinem Platz, sucht er sich bald den nächsten */
  private dogRoom(d: Walker, dt: number, player: Vector3 | null) {
    let mx = 0, mz = 0, over = 0;
    const F = this.folk;
    for (let i = player ? -1 : 0; i < F.length; i++) {
      const px = i < 0 ? player!.x : F[i].x, pz = i < 0 ? player!.z : F[i].z;
      if (i >= 0 && !F[i].shown) continue;
      if (Math.abs(px - d.x) > 1.3 || Math.abs(pz - d.z) > 1.3) continue;
      const o = dogClear(d.x, d.z, d.yaw, px, pz, _clear);
      if (o > 0) { mx += _clear.x; mz += _clear.z; over = Math.max(over, o); }
    }
    if (over <= 0.01) return;
    const l = Math.hypot(mx, mz);
    if (l < 1e-4) return;
    const s = Math.min(l, DOG_BODY.step * dt) / l, x = d.x + mx * s, z = d.z + mz * s;
    const gy = this.host.height(x, z, d.y + 0.3);
    // nie ins Wasser, von einer Mauer oder in ein Hindernis
    if (!Number.isFinite(gy) || Math.abs(gy - d.y) > 0.35 || this.host.blocked?.(x, z, 0.24, d.y)) { d.yaw += (d.seed & 1 ? 1 : -1) * 1.6 * dt; d.t -= dt * 6; return; }
    d.x = x; d.z = z; d.y = gy;
    if (d.pn === 0) d.t -= dt * 4;
  }

  private updateDogs(dt: number, st: FaunaState, player: Vector3 | null, cam: Vector3) {
    const W = this.bp.wildlife, m = this.m;
    this.dogs.forEach((d, i) => {
      const zone = W.dogZones[d.home];
      d.t -= dt;
      const target = st.dogsShelter ? zone.shelter : zone.spots[d.spot % zone.spots.length];
      const tx = this.ox + target[0], tz = this.oz + target[1];
      // neues Ziel: Platzwechsel ab und zu, Unterstand bei Regen
      if (d.pn === 0 && Math.hypot(tx - d.x, tz - d.z) > 0.6) this.route(d, tx, tz);
      else if (d.pn === 0 && !st.dogsShelter && d.t <= 0) { d.spot = (d.spot + 1 + (d.seed >>> (i + 3)) % 2) % zone.spots.length; d.t = 25 + (d.seed % 30); }
      const x0 = d.x, z0 = d.z;
      const moving = this.walk(d, dt, 1.5, target[2]);
      this.dogRoom(d, dt, player);
      // Trab: Phase läuft mit der Strecke (kein Gleiten), Ein-/Ausblenden über `trot`
      d.gait += Math.hypot(d.x - x0, d.z - z0) * FAUNA.dogTrot.stepsPerM * Math.PI;
      d.trot += ((moving ? 1 : 0) - d.trot) * Math.min(1, dt * 6);
      // Kopf: zur Spielfigur, wenn sie nah ist (höchstens 60°), sonst schnuppern
      let hw = Math.sin(this.t * 0.5 + i) * 0.25;
      if (player) {
        const dx = player.x - d.x, dz = player.z - d.z, rel = wrap(Math.atan2(dx, dz) - d.yaw);
        if (Math.hypot(dx, dz) < FAUNA.dogLook && Math.abs(rel) < 1.6) hw = Math.max(-1.05, Math.min(1.05, rel));
      }
      d.head += (hw - d.head) * Math.min(1, dt * 3);
      // Körper hebt sich zweimal je Schrittfolge (jedes diagonale Paar stößt ab), im Stand nur Atmen
      const bob = Math.abs(Math.cos(d.gait)) * 0.025 * d.trot + Math.sin(this.t * 1.6 + i) * 0.006 * (1 - d.trot);
      D.position.set(d.x, d.y + bob, d.z); D.rotation.set(0, d.yaw, 0); D.scale.setScalar(1); D.updateMatrix(); m?.dogBody.setMatrixAt(i, D.matrix); this.near(d.x, d.z, cam);
      const sy = Math.sin(d.yaw), cy = Math.cos(d.yaw);
      dogLegAngles(d.gait, d.trot, _legs);
      for (let l = 0; l < 4; l++) {
        const [hx, hy, hz] = DOG_HIPS[l];
        D.position.set(d.x + hx * cy + hz * sy, d.y + bob + hy, d.z - hx * sy + hz * cy);
        D.rotation.set(_legs[l], d.yaw, 0, 'YXZ'); D.updateMatrix(); (l < 2 ? m?.dogLegF : m?.dogLegH)?.setMatrixAt(i * 2 + (l & 1), D.matrix);
      }
      D.rotation.order = 'XYZ';
      D.position.set(d.x + sy * DOG_NECK[1], d.y + DOG_NECK[0] + bob, d.z + cy * DOG_NECK[1]); D.rotation.set(moving ? 0.08 : -0.04 + Math.sin(this.t * 0.31 + i * 2) * 0.1, d.yaw + d.head, 0, 'YXZ'); D.updateMatrix(); m?.dogHead.setMatrixAt(i, D.matrix); D.rotation.order = 'XYZ';
      this.counts.dogs++;
      if (st.dogsShelter && Math.hypot(tx - d.x, tz - d.z) < 0.8) this.counts.dogsSheltered++;
    });
  }

  // ---------- Katzen ----------
  private updateCats(dt: number, st: FaunaState, player: Vector3 | null, pSpeed: number, cam: Vector3) {
    const W = this.bp.wildlife, m = this.m;
    this.cats.forEach((c, i) => {
      const zone = W.catZones[c.home];
      c.t -= dt;
      const nS = zone.spots.length, sh = st.catsShelter, up1 = c.hop >= 1;
      // Sprint dicht vorbei: abspringen und zum nächsten Platz traben (übers Wegenetz, nie blind durch Mauern oder ins Wasser)
      if (player && pSpeed > 4.2 && c.flee <= 0 && Math.hypot(player.x - c.x, player.z - c.z) < FAUNA.catFlee) { c.flee = 9; c.spot = (c.spot + 1) % nS; c.t = 40 + (c.seed % 40); }
      if (c.flee > 0) c.flee -= dt;
      else if (up1 && !sh && c.t <= 0) { c.spot = (c.spot + 1) % nS; c.t = 40 + (c.seed % 40); }
      // `on` = Platz, auf dem sie sitzt oder zu dem sie springt; gelaufen wird nur am Boden, zwischen den Absprungpunkten
      const P = zone.spots[c.on % nS], px0 = this.ox + P[0], pz0 = this.oz + P[1];
      const T = zone.spots[c.spot % nS], tx = this.ox + (sh ? zone.shelter[0] : T[4] ?? T[0]), tz = this.oz + (sh ? zone.shelter[1] : T[5] ?? T[1]);
      const here = Math.hypot(tx - c.x, tz - c.z) < 0.5, wantUp = !sh && c.on === c.spot % nS && c.pn === 0 && here;
      const face = Math.atan2(px0 - c.x, pz0 - c.z);
      let moving = false, busy = true;
      if (c.hop > 0 || wantUp) {
        if (wantUp && up1) { c.yaw = turn(c.yaw, P[3], 1.2 * dt); busy = false; }
        else if (c.hop <= 0 || up1) {
          // vor dem Sprung: aufstehen, zum Platz bzw. zum Absprungpunkt drehen
          const f = up1 ? face + Math.PI : face;
          c.yaw = turn(c.yaw, f, 3.4 * dt);
          if (Math.abs(wrap(f - c.yaw)) < 0.15 && c.trot > 0.95) c.hop = up1 ? 0.999 : 0.001;
        } else c.hop = wantUp ? Math.min(1, c.hop + dt / 0.5) : Math.max(0, c.hop - dt / 0.46);
      } else {
        c.on = c.spot % nS;
        if (c.pn === 0 && !here) this.route(c, tx, tz, 0);
        moving = this.walk(c, dt, c.flee > 5 ? 2.2 : 1.1, sh ? zone.shelter[2] : Math.atan2(this.ox + T[0] - c.x, this.oz + T[1] - c.z));
        busy = moving;
      }
      // Sprungbahn: erst hoch, dann hinüber (hinab dieselbe Bahn rückwärts); der Körper kippt mit der Bahn
      const h = c.hop, k = h * h * (3 - 2 * h), air = h > 0 && h < 1, lift = Math.sin(Math.min(1, k * 1.25) * Math.PI * 0.5), over = Math.max(0, (k - 0.22) / 0.78);
      const cx = c.x + (px0 - c.x) * over, cz = c.z + (pz0 - c.z) * over, cy = c.y + (P[2] - c.y) * lift + (air ? Math.sin(Math.PI * k) * 0.14 : 0);
      const pitch = air ? (wantUp ? -0.95 * Math.cos(Math.min(1, k * 1.1) * Math.PI * 0.62) : 0.75 * Math.sin(Math.PI * Math.min(1, (1 - k) * 1.15))) * Math.min(1, k * 4, (1 - k) * 4) : 0;
      // Aufstehen und Hinlegen (`trot` 0 liegt … 1 steht): bis zur Mitte streckt sich der liegende Körper, danach richtet sich der laufende auf
      const step = Math.hypot(c.x - c.lx, c.z - c.lz); c.lx = c.x; c.lz = c.z;
      if (step < 1) c.gait += step * 15;
      c.trot += ((busy ? 1 : 0) - c.trot) * Math.min(1, dt * 7);
      c.amp += ((moving ? 1 : 0) - c.amp) * Math.min(1, dt * 8);
      const up = c.trot > 0.4, rise = up ? (c.trot - 0.4) / 0.6 : c.trot / 0.4, sink = up ? (1 - rise) * 0.07 : 0, bob = Math.abs(Math.cos(c.gait)) * 0.008 * c.amp, base = cy - sink + bob;
      D.position.set(cx, cy, cz); D.rotation.set(0, c.yaw, 0); D.scale.set(1, 1 + 0.22 * rise + Math.sin(this.t * 1.9 + i) * 0.012, 1); if (up) D.scale.setScalar(0); D.updateMatrix(); m?.catLie.setMatrixAt(i, D.matrix);
      D.position.y = base; D.rotation.set(pitch, c.yaw, 0, 'YXZ'); D.scale.setScalar(up ? 1 : 0); D.updateMatrix(); m?.catWalk.setMatrixAt(i, D.matrix); this.near(cx, cz, cam);
      dogLegAngles(c.gait, c.amp * 1.05, _legs);
      // im Sprung greifen die Vorderläufe voraus, die Hinterläufe strecken sich nach
      if (air) { const s = Math.sin(Math.PI * h); _legs[0] = _legs[1] = -0.95 * s; _legs[2] = _legs[3] = (wantUp ? 1 : 0.55) * s; }
      const csy = Math.sin(c.yaw), ccy = Math.cos(c.yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
      for (let l = 0; l < 4; l++) {
        const [hx, hy, hz] = CAT_HIPS[l], fy = hy * cp - hz * sp, fz = hy * sp + hz * cp;
        D.position.set(cx + hx * ccy + fz * csy, base + fy, cz - hx * csy + fz * ccy);
        D.rotation.set(pitch + _legs[l], c.yaw, 0, 'YXZ'); D.scale.set(up ? 1 : 0, up ? Math.max(0.4, (hy - sink) / hy) : 0, up ? 1 : 0); D.updateMatrix(); (l < 2 ? m?.catLegF : m?.catLegH)?.setMatrixAt(i * 2 + (l & 1), D.matrix);
      }
      // 4.9.8b-Polish: Schwanz aus drei Gliedern – liegende S-Kurve mit Welle (Ruhe), angehobenes Fragezeichen (Traben); die Spitze zuckt
      const flick = busy ? 0 : (Math.sin(this.t * 7.1 + i) > 0.85 ? 0.35 : 0);
      catTailPose(this.t, up, i * 2.1, _ty, _tp);
      // 6.0: je Glied der Haltung drei kurze Stücke, Winkel dazwischen weich – ein Bogen statt drei gerader Stäbe; zur Spitze hin dünner
      const Q = CAT_TAIL.sub, L = CAT_TAIL.seg / Q, S = FAUNA.catTail.segs, n = S * Q, root = up ? CAT_TAIL.walk : CAT_TAIL.lie;
      _ty[S - 1] += flick;
      const rz = root[0] * sp - root[1] * cp;
      let px = cx + csy * rz, py = base + root[0] * cp + root[1] * sp, pz = cz + ccy * rz;
      for (let q = 0; q < n; q++) {
        const u = Math.min(S - 1, Math.max(0, (q + 0.5) / Q - 0.5)), a = Math.min(S - 2, u | 0), w = u - a, ya = c.yaw + _ty[a] + (_ty[a + 1] - _ty[a]) * w, pa = _tp[a] + (_tp[a + 1] - _tp[a]) * w + pitch * 0.7, dk = 1.08 - 0.045 * q;
        D.position.set(px, py, pz); D.rotation.set(pa, ya, 0, 'YXZ'); D.scale.set(dk, dk, 1); D.updateMatrix(); m?.catTail.setMatrixAt(i * n + q, D.matrix);
        px -= L * Math.cos(pa) * Math.sin(ya); py += L * Math.sin(pa); pz -= L * Math.cos(pa) * Math.cos(ya);
      }
      D.rotation.order = 'XYZ'; D.scale.setScalar(1);
      this.counts.cats++;
      if (sh && Math.hypot(tx - c.x, tz - c.z) < 0.8) this.counts.catsSheltered++;
    });
  }

  /** Weg übers Wegenetz der Insel (direkt, wenn kurz) */
  private route(w: Walker, tx: number, tz: number, direct = 4) {
    if (Math.hypot(tx - w.x, tz - w.z) < direct) { w.path[0] = tx; w.path[1] = tz; w.pn = 1; w.pi = 0; return; }
    const n = this.nav.path(w.x - this.ox, w.z - this.oz, tx - this.ox, tz - this.oz, w.path);
    for (let i = 0; i < n; i++) { w.path[i * 2] += this.ox; w.path[i * 2 + 1] += this.oz; }
    w.pn = n; w.pi = 0;
  }

  /** ein Schritt auf dem Weg; true = unterwegs. Am Ziel dreht sich das Tier in die Blickrichtung des Platzes */
  private walk(w: Walker, dt: number, speed: number, yaw: number): boolean {
    if (w.pi >= w.pn) {
      w.pn = 0;
      w.yaw = turn(w.yaw, yaw, 1.2 * dt);
      const gy = this.host.height(w.x, w.z, w.y + 0.3);
      if (Number.isFinite(gy)) w.y = gy;
      return false;
    }
    const tx = w.path[w.pi * 2], tz = w.path[w.pi * 2 + 1], dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz);
    if (d < 0.35) { w.pi++; return true; }
    w.yaw = turn(w.yaw, Math.atan2(dx, dz), 3 * dt);
    const s = Math.min(d, speed * dt * Math.max(0.2, Math.cos(wrap(Math.atan2(dx, dz) - w.yaw))));
    w.x += Math.sin(w.yaw) * s; w.z += Math.cos(w.yaw) * s;
    const gy = this.host.height(w.x, w.z, w.y + 0.3);
    if (Number.isFinite(gy)) w.y = gy;
    return true;
  }

  // ---------- Krabben ----------
  private updateCrabs(dt: number, st: FaunaState, player: Vector3 | null, cam: Vector3) {
    const W = this.bp.wildlife, S = this.crabSt, H = this.crabs;
    if (!H) return;
    // im Unwetter graben sie sich ein (sinken weich in den Sand), danach kommen sie zurück
    this.crabK += ((st.crabs ? 1 : 0) - this.crabK) * Math.min(1, dt * 0.8);
    let k = 0;
    for (const zone of W.crabZones) {
      const pts = zone.pts, n = pts.length;
      for (let c = 0; c < FAUNA.crabsPer; c++, k++) {
        if (n < 2) { H.hide(k); continue; }
        // Seitwärts-Huschen: kurze Läufe, dann Pause; vor der Spielfigur schnell weg
        S[k * 4 + 2] -= dt;
        let v = 0;
        const [x0, z0, ang] = this.alongLine(pts, S[k * 4]);
        if (player && Math.hypot(player.x - x0, player.z - z0) < FAUNA.crabFlee) {
          const [x1, z1] = this.alongLine(pts, Math.min(1, S[k * 4] + 0.01));
          v = ((x1 - x0) * (x0 - player.x) + (z1 - z0) * (z0 - player.z)) > 0 ? 1.6 : -1.6;
        } else if (S[k * 4 + 2] < 0) {
          if (S[k * 4 + 2] < -0.7) S[k * 4 + 2] = 1 + ((k * 7 + Math.floor(this.t)) % 5) * 0.5;
          else v = (k + Math.floor(this.t / 3)) % 2 ? 0.7 : -0.7;
        }
        const len = this.lineLen(pts);
        S[k * 4] = Math.max(0.01, Math.min(0.99, S[k * 4] + (v * dt) / Math.max(1, len)));
        const [x, z] = this.alongLine(pts, S[k * 4]);
        const gy = this.host.height(x, z);
        const ok = Number.isFinite(gy);
        // quer zur Laufrichtung: Krabben laufen seitwärts; die vierte Zahl des Platzes hält, wie sehr die Beine gerade trippeln
        S[k * 4 + 3] += ((v ? 1 : 0) - S[k * 4 + 3]) * Math.min(1, dt * 12);
        if (ok && this.crabK > 0.02 && Math.hypot(x - cam.x, z - cam.z) < 55) H.put(k, x, gy - 0.004 - (1 - this.crabK) * 0.12, z, ang + Math.PI / 2 + Math.sin(this.t * 0.7 + k) * 0.2, 0, 0, 0.32 + (k % 3) * 0.05, 0.4 * S[k * 4 + 3]);
        else H.hide(k);
        if (ok && this.crabK > 0.5) this.counts.crabs++;
      }
    }
    H.commit(cam);
  }

  private lineLen(pts: readonly P2[]): number {
    let L = 0;
    for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return L;
  }

  private readonly lt: [number, number, number] = [0, 0, 0];
  /** Punkt bei Anteil u der Linie (Welt) und Richtung des Abschnitts – Ergebnis gilt bis zum nächsten Aufruf */
  private alongLine(pts: readonly P2[], u: number): [number, number, number] {
    const L = this.lineLen(pts) * u;
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], s = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (acc + s >= L || i === pts.length - 1) {
        const f = s > 0 ? Math.min(1, (L - acc) / s) : 0;
        this.lt[0] = this.ox + a[0] + (b[0] - a[0]) * f; this.lt[1] = this.oz + a[1] + (b[1] - a[1]) * f; this.lt[2] = Math.atan2(b[0] - a[0], b[1] - a[1]);
        return this.lt;
      }
      acc += s;
    }
    this.lt[0] = this.ox + pts[0][0]; this.lt[1] = this.oz + pts[0][1]; this.lt[2] = 0;
    return this.lt;
  }

  dispose() {
    for (const m of this.group) { m.removeFromParent(); (m as InstancedMesh).dispose?.(); }
    this.fish?.dispose(); this.fish = null; this.crabs?.dispose(); this.crabs = null; this.m = null;
    this.gullMesh.geometry.dispose();
    (this.gullMesh.material as Material).dispose();
  }
}

function c_count(c: IslandWildlife['counts'], k: 'gullsFlying' | 'gullsPerched', vis: number) { if (vis > 0.5) c[k]++; }
