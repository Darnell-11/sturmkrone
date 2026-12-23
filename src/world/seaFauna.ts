// Meerestiere 6.0 – Regie und Darstellung auf offener See: Buckelwal (Atemzüge, Buckel, Fluke mit ablaufendem Wasser, ferner Gesang), Delfinschule an
// der Bugwelle, Fischschwärme in Lagunen und im flachen Wasser. Modelle: `world/fauna600.ts`, Regeln: `world/seaFaunaRules.ts`, Klang:
// `audio/seaFaunaSound.ts`. Nur vorhandene Gischt-, Dunst- und Schaum-Pools; je Bild entsteht nichts Neues. Läuft im Bildtakt nach den Schiffen.
import { Color, type Object3D, type Texture } from 'three';
import { clamp01, smoothstep } from '../core/mathUtil';
import { FaunaSchwarm, leapHeight, loadFauna, type FaunaKind } from './fauna600';
import { FAUNA_GLOW, FaunaGlow } from './seaFaunaGlow';
import type { PuffOpts } from './smoke';
import { whaleSea } from '../render/wetSkin';
import { calloutVol, dolphinCall, whaleBlow, whaleSong } from '../audio/seaFaunaSound';
import {
  LAGOONS, POD, SHOAL, WHALE, WHALE_DIVE, WHALE_END, bodyPoint, flapAt, podLife, podNear, podSlot, shoalPath, throughWater, waterlineAt, whalePose, whaleRun, whaleStart, type WhalePose,
} from './seaFaunaRules';

export interface SeaFaunaHost {
  scene: Object3D;
  height(x: number, z: number): number;
  /** Abstand zum Ufer (m, an Land ≤ 0) und Wassertiefe (m) */
  shore(x: number, z: number): number;
  depth(x: number, z: number): number;
  /** Schaumring, in leuchtenden Nächten Licht-Fontäne; liefert die Stärke des Leuchtens */
  splash(x: number, z: number, r: number, power?: number): number;
  /** Kielspur in die Spurkarte der See zeichnen: Strecke, halbe Breite, Schaum, Leuchten (je Bild) */
  wake(ax: number, az: number, bx: number, bz: number, r: number, foam: number, glow: number): void;
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, fall: number, floor?: number): void;
  puff(x: number, y: number, z: number, o: PuffOpts): void;
  /** Runder Lichttropfen der Leuchtenden See (`FaunaGlowHost.light`) */
  light(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, k: number, fall: number): void;
  /** Uhr des Schwimm-Shaders, Leuchten der See 0 … 1 */
  clock(): number;
  glow(): number;
  warm(o: Object3D): void;
  upload(t: Texture): void;
}
export interface SeaFaunaCtx {
  ship: { x: number; z: number; heading: number; speed: number; L: number; W: number };
  /** Spielfigur bzw. Schiff, Kamera */
  focus: { x: number; z: number };
  cam: { x: number; y: number; z: number };
  sailing: boolean;
  /** schweres Wetter 0 … 1: im Sturm bleiben Wal und Delfine unten */
  storm: number;
}

interface Dolphin { x: number; z: number; yaw: number; u: number; per: number; jump: number; top: number; air: boolean; side: number; size: number; seed: number; /** Ort der letzten Schleppen-Spur, Takt */ px: number; pz: number; pt: number }
interface Shoal { on: boolean; x: number; z: number; r: number; f: number; seed: number; k: number; out: boolean; scare: number; key: string }
interface Jumper { t: number; x: number; z: number; yaw: number; top: number; size: number }

const rnd = (a: number, b: number) => a + (b - a) * Math.random();
/** Atem in der Leuchtenden See: von unten cyan durchschienen (Farbe über 1 gleicht die dunkle Nacht aus) */
const BREATH = new Color();
const MIST: PuffOpts = { size: 0.3, grow: 3.3, life: 2.7, tone: 0.98, vx: 0, vy: 7.6, vz: 0, spread: 0.62, rise: -0.5, drag: 1.5, alpha: 0.32, wind: 1, jitter: 0.16 };
const HAZE: PuffOpts = { size: 1.1, grow: 4.4, life: 4.4, tone: 0.95, vx: 0, vy: 2.6, vz: 0, spread: 0.7, rise: -0.25, drag: 1.2, alpha: 0.16, wind: 1.1, jitter: 0.5 };
/** Strähnen an der Hinterkante der Fluke */
const STRANDS = 21;
const FISH = SHOAL.max * SHOAL.fish, KINDS: readonly FaunaKind[] = ['delfin', 'wal', 'fisch'];

export class SeaFauna {
  private readonly school: Partial<Record<FaunaKind, FaunaSchwarm>> = {};
  private asked = false;
  private readonly texQueue: Texture[] = [];
  private time = 0;

  // Wal
  private whaleT: number = WHALE.first;
  readonly whale = { on: false, t: 0, x: 0, z: 0, yaw: 0, turn: 0, acc: 0, seam: 0, run: 0, foam: 0, breath: -1, sunk: false, far: 0, pose: { phase: 'weg', y: -14, pitch: 0, arch: 0, run: 0 } as WhalePose };
  /** Wasserlinie des Wals als Rumpf für den Meeres-Shader (Anlegeschaum, Bugwelle, Luftblasen wie an Schiffen); `vis` 0 = unter Wasser */
  readonly whaleHull = { x: 0, z: 0, h: 0, L: 8, W: 2, speed: 0, vis: 0 };
  private songT = 40;
  // Delfine
  private podT: number = POD.first;
  private readonly pod: Dolphin[] = Array.from({ length: POD.max }, () => ({ x: 0, z: 0, yaw: 0, u: 0, per: 2, jump: 0.35, top: 1, air: false, side: 1, size: POD.size, seed: 0, px: 0, pz: 0, pt: 0 }));
  readonly podRun = { n: 0, t: 0, stay: 30, callT: 5 };
  // Fische
  private readonly shoals: Shoal[] = Array.from({ length: SHOAL.max }, () => ({ on: false, x: 0, z: 0, r: 4, f: 0, seed: 0, k: 0, out: false, scare: 0, key: '' }));
  private readonly offs = new Float32Array(FISH * 4);
  private readonly jumpers: Jumper[] = Array.from({ length: SHOAL.jumpers }, () => ({ t: 9, x: 0, z: 0, yaw: 0, top: 0.8, size: 0.6 }));
  private spotT = 0.5;
  private jumpT = 5;
  private rested = true;
  private readonly slot = { along: 0, lat: 0 };
  private readonly pt = { up: 0, ahead: 0 };
  private readonly wl = { hw: 0, up: 0, ahead: 0 };
  private readonly wave = [0, 0, 0, 0, 0];
  private readonly tail = { on: false, x: 0, y: 0, z: 0 };
  private readonly st = { ahead: 0, lat: 0 };
  private readonly way = { x: 0, z: 0, dx: 0, dz: 0 };
  /** Lichttropfen, Lichtkränze und Schleppen in der Leuchtenden See */
  readonly light: FaunaGlow;
  /** Zähler für Tests und die Prüfrunde */
  readonly stats = { whales: 0, blows: 0, flukes: 0, pods: 0, leaps: 0, shoals: 0, jumps: 0 };

  constructor(private readonly h: SeaFaunaHost) {
    this.light = new FaunaGlow(h);
    for (let i = 0; i < FISH; i++) {
      // Platz im Schwarm: Nachlauf auf der Bahn, seitlich, Tiefe 0 … 1, Eigenphase (dichter Kern, lockerer Rand)
      const g = (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
      this.offs[i * 4] = ((i % SHOAL.fish) / SHOAL.fish) * 0.95 + Math.random() * 0.08; this.offs[i * 4 + 1] = g * 1.5;
      this.offs[i * 4 + 2] = Math.random(); this.offs[i * 4 + 3] = Math.random() * 6.28;
    }
  }

  /** Modelle holen (nach dem Hauptmenü); Texturen gehen einzeln, je Bild eine, auf die Grafikkarte */
  load(): void {
    if (this.asked) return;
    this.asked = true;
    void (async () => {
      for (const k of KINDS) {
        try {
          const m = await loadFauna(k), s = new FaunaSchwarm(k, m, k === 'wal' ? 1 : k === 'delfin' ? POD.max : FISH + SHOAL.jumpers);
          for (const t of m.textures) this.texQueue.push(t);
          if (k === 'fisch') this.tintFish(s);
          this.h.warm(s.group);
          this.h.scene.add(s.group);
          this.school[k] = s;
        } catch (e) { console.warn('Meerestiere:', k, e); }
      }
    })();
  }
  get ready(): boolean { return KINDS.every((k) => !!this.school[k]) && this.texQueue.length === 0; }

  /** Fische unter Wasser: das Meer verschluckt Rot und legt seine Farbe über den dunklen Rücken, tiefer mehr; Springer behalten ihre Farbe */
  private tintFish(s: FaunaSchwarm) {
    for (let i = 0; i < FISH; i++) { const d = this.offs[i * 4 + 2], k = 0.88 + 0.12 * Math.sin(i * 7.3); s.tint(i, (0.44 - 0.16 * d) * k, (1.15 + 0.75 * d) * k, (1.1 + 0.5 * d) * k); }
  }

  /** Alles verschwindet sofort (Raid, Titelbild, private Instanz) */
  rest() {
    if (this.rested) return;
    this.rested = true;
    this.whale.on = false; this.whaleHull.vis = 0; this.podRun.n = 0;
    this.light.rest();
    for (const s of this.shoals) s.on = false;
    for (const j of this.jumpers) j.t = 9;
    for (const k of KINDS) { const s = this.school[k]; if (s) { s.clear(); s.commit({ x: 0, y: 0, z: 0 }); } }
  }

  frame(dt: number, c: SeaFaunaCtx) {
    if (dt <= 0) return;
    if (!this.asked) this.load();
    const q = this.texQueue.shift();
    if (q) this.h.upload(q);
    this.rested = false;
    this.time += dt;
    whaleSea.uSkRun.value.z = this.h.glow();
    this.light.frame(dt, c.cam);
    this.stepWhale(dt, c);
    this.stepPod(dt, c);
    this.stepShoals(dt, c);
  }

  // ---------- Wal ----------

  /** Begegnung jetzt beginnen (Regie, Prüfrunde); false = kein tiefes Wasser gefunden */
  callWhale(c: SeaFaunaCtx): boolean {
    const w = this.whale, s = c.ship;
    if (!this.school.wal) return false;
    for (let i = 0; i < 10; i++) {
      let x: number, z: number, yaw: number;
      if (c.sailing) {
        const o = whaleStart(s.speed, Math.random() < 0.5 ? -1 : 1, Math.random(), this.st), sh = Math.sin(s.heading), ch = Math.cos(s.heading);
        x = s.x + sh * o.ahead + ch * o.lat; z = s.z + ch * o.ahead - sh * o.lat; yaw = s.heading + rnd(-0.45, 0.45) + (Math.random() < 0.3 ? Math.PI : 0);
      } else {
        // vom Land aus: weiter draußen
        const a = Math.random() * Math.PI * 2, r = rnd(170, 330);
        x = c.focus.x + Math.sin(a) * r; z = c.focus.z + Math.cos(a) * r; yaw = a + Math.PI / 2 + rnd(-0.6, 0.6);
      }
      // quer übers Heck oder zum Ufer hin: die ganze Strecke braucht tiefes Wasser
      const run = WHALE.speed * WHALE_END * 0.8;
      if (this.h.shore(x, z) < WHALE.shore || this.h.shore(x + Math.sin(yaw) * run, z + Math.cos(yaw) * run) < WHALE.shore) continue;
      w.on = true; w.t = 0; w.x = x; w.z = z; w.yaw = yaw; w.turn = rnd(-0.012, 0.012); w.acc = 0; w.seam = 0; w.run = 0; w.foam = 0; w.breath = -1; w.sunk = false;
      this.stats.whales++;
      return true;
    }
    return false;
  }

  private stepWhale(dt: number, c: SeaFaunaCtx) {
    const w = this.whale, herd = this.school.wal, h = this.h;
    this.songT -= dt;
    if (this.songT <= 0) {
      // ferner Gesang: auf stiller, offener See auch ohne Wal in Sicht
      this.songT = rnd(75, 170);
      const open = h.shore(c.focus.x, c.focus.z) > 40;
      if (c.storm < 0.35 && (open || w.on)) whaleSong(w.on ? 0.8 : rnd(0.22, 0.42));
    }
    if (!w.on) {
      if (!herd || c.storm > 0.55) return;
      this.whaleT -= dt;
      if (this.whaleT <= 0) this.whaleT = this.callWhale(c) ? rnd(WHALE.gap[0], WHALE.gap[1]) + WHALE_END : 12;
      if (!w.on) { this.whaleHull.vis = 0; herd.clear(); herd.commit(c.cam); return; }
    }
    if (!herd) return;
    const p = whalePose(w.t += dt, w.pose), S = WHALE.size;
    if (p.phase === 'weg') { w.on = false; this.whaleHull.vis = 0; herd.clear(); herd.commit(c.cam); this.songT = Math.min(this.songT, rnd(3, 6)); return; }
    // ein Schiff kommt zu nah: sofort abtauchen
    if (w.t > WHALE.rise && w.t < WHALE_DIVE && Math.hypot(c.ship.x - w.x, c.ship.z - w.z) < WHALE.shy + c.ship.L * 0.5) w.t = WHALE_DIVE;
    w.yaw += w.turn * dt;
    const sy = Math.sin(w.yaw), cy = Math.cos(w.yaw), v = WHALE.speed * p.run;
    w.x += sy * v * dt; w.z += cy * v * dt;
    // der lange Körper liegt auf dem Mittel zweier Wellenpunkte
    const surf = (h.height(w.x + sy * 4, w.z + cy * 4) + h.height(w.x - sy * 4, w.z - cy * 4)) / 2;
    w.far = Math.hypot(w.x - c.cam.x, w.z - c.cam.z);
    herd.put(0, w.x, surf + p.y, w.z, w.yaw, p.pitch, Math.sin(this.time * 0.4) * 0.05, S, p.arch);
    // Wasserfläche am Körper für die nasse Haut (`render/wetSkin.ts`): Ausgleichsparabel längs, Neigung quer
    {
      const H = this.wave, sea = whaleSea.uSkSea.value, at = whaleSea.uSkSeaO.value, run = whaleSea.uSkRun.value;
      for (let i = 0; i < 5; i++) { const k = (i - 2) * 3; H[i] = h.height(w.x + sy * k, w.z + cy * k); }
      const c2 = (2 * H[0] - H[1] - 2 * H[2] - H[3] + 2 * H[4]) / 14, c1 = (-2 * H[0] - H[1] + H[3] + 2 * H[4]) / 10;
      sea.set((H[0] + H[1] + H[2] + H[3] + H[4]) / 5 - 2 * c2, c1 / 3, (h.height(w.x + cy * 1.5, w.z - sy * 1.5) - h.height(w.x - cy * 1.5, w.z + sy * 1.5)) / 3, c2 / 9);
      at.set(w.x, w.z, sy, cy); run.set(whaleRun(w.t), smoothstep(0.55, 1.15, -p.pitch), h.glow(), S);
    }
    herd.mirror(w.t > WHALE_DIVE + 4.6 && w.t < WHALE_DIVE + 8.4);
    herd.commit(c.cam);
    this.whaleWater(dt, p, surf, sy, cy, v);
  }

  /** Wasser am Wal: Blas aus dem Spritzloch, Schaum am Rücken, ablaufende Schleier an der Hinterkante der Fluke */
  private whaleWater(dt: number, p: WhalePose, surf: number, sy: number, cy: number, v: number) {
    const w = this.whale, h = this.h, S = WHALE.size, o = this.pt, lit = h.glow();
    const n = w.t < WHALE.rise ? -1 : Math.min(WHALE.breaths, Math.floor((w.t - WHALE.rise) / WHALE.breath)), b = (w.t - WHALE.rise) - n * WHALE.breath;
    if (n !== w.breath) {
      w.breath = n;
      if (lit > 0.06) this.light.crown(w.x + sy * 2.5, w.z + cy * 2.5, 2.6, lit * 0.85, 0.75, sy * v, cy * v); else h.splash(w.x + sy * 3, w.z + cy * 3, 3.4, 0.6);
      // Wasser läuft beiderseits vom Rücken ab
      for (let i = 0; i < 10; i++) { const s = i % 2 ? 1 : -1, l = rnd(-4, 4.5); h.jet(w.x + sy * l + cy * s * 1.2, surf + 0.45, w.z + cy * l - sy * s * 1.2, cy * s * rnd(0.6, 1.6) + sy * v, rnd(0.2, 1.1), -sy * s * rnd(0.6, 1.6) + cy * v, rnd(0.7, 1.3), 0.7, 0.5 - 0.38 * lit, 7); }
      if (n >= 0 && n < WHALE.breaths) { this.stats.blows++; whaleBlow(calloutVol(w.far, 420), w.far / 343); }
    }
    if (n >= 0 && n < WHALE.breaths && b < 1.25) {
      // Blas: buschige, gut vier Meter hohe Fontäne, die der Wind auseinanderzieht
      bodyPoint(p, S, WHALE.nose[0], WHALE.nose[1], o);
      const x = w.x + sy * o.ahead, z = w.z + cy * o.ahead, y = surf + Math.max(0.35, o.up + 0.1), k = b < 0.9 ? 1 : (1.25 - b) / 0.35;
      BREATH.setRGB(0.98 - 0.12 * lit, 0.98 + 0.02 * lit, 0.98 + 0.08 * lit); MIST.tone = lit > 0.06 ? BREATH : 0.98;
      MIST.vx = sy * v; MIST.vz = cy * v; HAZE.vx = MIST.vx; HAZE.vz = MIST.vz;
      w.acc += dt * 62 * k;
      while (w.acc >= 1) { w.acc -= 1; h.puff(x, y, z, MIST); if (Math.random() < 0.3) h.puff(x, y + 1.6, z, HAZE); if (Math.random() < 0.4) h.jet(x, y, z, sy * v + rnd(-0.7, 0.7), rnd(5, 7.5), cy * v + rnd(-0.7, 0.7), rnd(0.5, 0.9), 0.9, 0.5 - 0.42 * lit, 9.8);
        // im Blas steigen Lichtkörner mit auf und regnen zurück
        if (lit > 0.06) for (let q = 0; q < 2; q++) { const up = rnd(2.6, 8.6); h.light(x, y, z, sy * v + rnd(-1.1, 1.1), up, cy * v + rnd(-1.1, 1.1), rnd(0.3, 0.85), Math.min(1.5, up / 5.2), lit * rnd(0.3, 0.8), 9.8); } }
    }
    // Wo der Rücken die Oberfläche teilt: der Meeres-Shader legt Anlegeschaum, Bugwelle und Luftblasen um den Körper (`whaleHull`), dazu Schaum in die Spurkarte
    w.foam -= dt;
    let a = -9, e = 9, wide = 0;
    const l = this.wl, hull = this.whaleHull;
    for (let i = 0; i <= 20; i++) { const lz = 0.47 - i * 0.045; if (waterlineAt(p, S, lz, l).hw > 0.05) { if (a < -8) a = lz; e = lz; if (l.hw > wide) wide = l.hw; } }
    hull.vis = 0;
    if (a > -8 && a - e > 0.04) {
      const q = clamp01((a - e) / 0.22), g = 0.5 * lit * q, N = 4;
      waterlineAt(p, S, a, l); const bow = l.ahead; waterlineAt(p, S, e, l); const mid = (bow + l.ahead) / 2;
      hull.x = w.x + sy * mid; hull.z = w.z + cy * mid; hull.h = w.yaw; hull.L = (bow - l.ahead) * 1.04; hull.W = wide * 2; hull.speed = (0.4 + 0.3 * p.run) * q;
      // erst ab gut vier Metern Länge: der Schaumsaum im Meeres-Shader ist in Metern gemessen und bricht an einem kleineren Rumpf mit harter Kante ab
      hull.vis = 0.8 * smoothstep(0.26, 0.5, a - e) * (1 - clamp01((w.far - 260) / 100));
      for (let s = -1; s <= 1; s += 2) {
        let px = 0, pz = 0;
        for (let i = 0; i <= N; i++) {
          waterlineAt(p, S, a + (e - a) * (i / N), l);
          const lat = s * (l.hw + 0.3 + 0.5 * (i / N)), x = w.x + sy * l.ahead + cy * lat, z = w.z + cy * l.ahead - sy * lat;
          if (i) h.wake(px, pz, x, z, 0.95 + 0.6 * (i / N), 0.62 * q * (1 - 0.6 * lit), g);
          px = x; pz = z;
        }
      }
      waterlineAt(p, S, e, l);
      h.wake(w.x + sy * l.ahead, w.z + cy * l.ahead, w.x + sy * (l.ahead - 3.2), w.z + cy * (l.ahead - 3.2), 1.5, 0.8 * q * (1 - 0.6 * lit), g);
      // Gischtsaum: weiche Schleier, die an der Haut anliegen und zum Wasser hin auslaufen, am Bug am dichtesten
      w.seam += dt * 74 * q;
      while (w.seam >= 1) {
        w.seam -= 1;
        const s = Math.random() < 0.5 ? 1 : -1, u = Math.random(); waterlineAt(p, S, a + (e - a) * (0.01 + 0.97 * u * u), l);
        const lat = s * (l.hw + 0.3);
        h.jet(w.x + sy * l.ahead + cy * lat, surf + 0.05, w.z + cy * l.ahead - sy * lat, sy * v * 0.35 + cy * s * rnd(0.2, 0.8), rnd(0.1, 0.55), cy * v * 0.35 - sy * s * rnd(0.2, 0.8), rnd(0.3, 0.75), rnd(0.45, 0.85), 0.5 * q, 3.2, surf - 0.3);
      }
    }
    if (lit > 0.06) this.whaleLight(dt, p, surf, sy, cy, v, a, e, lit);
    if (w.foam <= 0 && p.y > -1.5) { w.foam = 0.4; const l = rnd(-3.4, 3.6), s = Math.random() < 0.5 ? 1 : -1; if (lit < 0.3) h.splash(w.x + sy * l + cy * s * 1.1, w.z + cy * l - sy * s * 1.1, 2.4, 0.55); }
    if (w.t >= WHALE_DIVE) {
      bodyPoint(p, S, WHALE.fluke[0], WHALE.fluke[1], o);
      const flap = flapAt(h.clock(), S, WHALE.fluke[1]), up = o.up + flap * Math.cos(p.pitch), ahead = o.ahead - flap * Math.sin(p.pitch);
      if (up > 0.25) {
        // Wasservorhang an der Hinterkante der Fluke: feste Strähnen, anfangs ein geschlossener Schleier, dann reißt er zu Fäden und Tropfen auf
        const d = w.t - WHALE_DIVE, wet = clamp01(1.25 - (d - 4) * 0.19), x = w.x + sy * ahead, z = w.z + cy * ahead, fall = Math.sqrt((2 * up) / 9.8);
        // das Wasser fliegt mit der Fluke weiter, statt an der alten Stelle in der Luft zu stehen
        const T = this.tail, k = T.on && dt > 0 ? 1 : 0, tx = k * (x - T.x) / Math.max(dt, 1e-3), ty = k * (surf + up - T.y) / Math.max(dt, 1e-3), tz = k * (z - T.z) / Math.max(dt, 1e-3);
        T.on = true; T.x = x; T.y = surf + up; T.z = z;
        w.acc += dt * 105 * wet;
        while (w.acc >= 1) {
          w.acc -= 1;
          const j = Math.floor(Math.random() * STRANDS), str = 0.5 + 0.5 * Math.sin(j * 3.7 + 0.8);
          if (str * 1.25 < 0.9 - wet) continue;
          const lat = (((j + 0.5) / STRANDS) * 2 - 1 + rnd(-0.03, 0.03)) * WHALE.flukeSpan * S, dip = Math.abs(lat) * 0.12;
          h.jet(x + cy * lat, surf + up - dip - 0.1, z - sy * lat, tx + rnd(-0.18, 0.18), Math.min(0.4, ty) + rnd(-1.5, -0.2), tz + rnd(-0.18, 0.18), -rnd(0.5, 0.7 + 0.6 * wet), Math.min(1.1, fall * 0.92 + 0.08), (0.32 + 0.4 * str) * Math.min(1, wet * 1.15) * (1 - 0.9 * lit), 9.8, surf - 0.35);
          // Leuchtende See: Licht perlt aus dem Vorhang und verlischt im Fallen
          if (lit > 0.06) for (let q = 0; q < 6; q++) this.light.rain(x + cy * (lat + rnd(-0.14, 0.14)), surf + up - dip, z - sy * (lat + rnd(-0.14, 0.14)), tx, tz, up - dip, lit * (0.4 + 0.6 * wet) * (0.4 + 0.6 * str));
          if (Math.random() < 0.05) { if (lit > 0.06) this.light.crown(x + cy * lat, z - sy * lat, 0.5, lit * 0.6, 0.25); else h.splash(x + cy * lat, z - sy * lat, 0.9, 0.45); }
        }
        // Fuß der Fluke: der Stiel schiebt einen Schaumkranz vor sich her
        h.wake(x - sy * 0.3, z - cy * 0.3, x + sy * 0.9, z + cy * 0.9, 1.7, 0.85 * (1 - 0.8 * lit), 0.4 * h.glow() * clamp01(1.6 - d * 0.18));
        if (d > 4 && w.foam > 0.5) { w.foam = 0.45; if (lit > 0.06) this.light.crown(x, z, 1.5, lit * 0.7, 0.2); else h.splash(x, z, 2.8, 0.6); }
      } else { this.tail.on = false; if (!w.sunk && w.t - WHALE_DIVE > 9) {
        // die Stelle des Abtauchens bleibt noch lange als Schaumteppich stehen
        w.sunk = true; this.stats.flukes++; const fx = w.x + sy * o.ahead, fz = w.z + cy * o.ahead;
        // (Leuchtende See: ein glatter, dunkler Fußabdruck, um den sich ein Lichtkranz öffnet)
        if (lit > 0.06) { this.light.crown(fx, fz, 1.8, lit * 0.7, 0.8); this.light.print(fx, fz, 3.8, lit); } else h.splash(fx, fz, 4.8, 0.85);
        h.wake(fx - sy, fz - cy, fx + sy, fz + cy, 3.4, 1 - 0.8 * lit, 0);
      } }
    }
  }

  /** Wal in der Leuchtenden See: Lichtkörner laufen über den Rücken ab, der Körper unter Wasser glimmt in seinem Umriss (`a` … `e` = aufgetauchtes Stück, −9 = keins) */
  private whaleLight(dt: number, p: WhalePose, surf: number, sy: number, cy: number, v: number, a: number, e: number, lit: number) {
    const w = this.whale, S = WHALE.size, l = this.wl;
    if (a > -8 && a - e > 0.04) {
      const wet = 0.35 + 0.65 * whaleRun(w.t);
      for (let q = dt * 80 * wet; q > 0; q--) {
        if (q < 1 && Math.random() > q) break;
        const s = Math.random() < 0.5 ? 1 : -1; waterlineAt(p, S, a + (e - a) * Math.random(), l);
        const lat = s * l.hw * rnd(0.75, 1.12), y = rnd(0.05, 0.5) * Math.min(1, l.hw);
        this.light.drip(w.x + sy * l.ahead + cy * lat, surf + y, w.z + cy * l.ahead - sy * lat, sy * v + cy * s * 0.7, 0, cy * v - sy * s * 0.7, y, lit * wet, 0.85);
      }
    }
    // tief unten schwach, dicht unter der Oberfläche hell: man sieht ihn kommen
    const k = lit * clamp01(1.1 + p.y * 0.16) * (w.t < WHALE_DIVE + 5 ? 1 : 0);
    if (k > 0.03) this.light.body(dt, w.x, w.z, sy, cy, S * Math.cos(p.pitch), S * 0.11, sy * v, cy * v, k * (a > -8 ? 0.7 : 0.85), w.t > WHALE_DIVE ? 2.2 : 4.5);
    // unter Wasser: ein dunkler Leib in seinem Lichtsaum, dahinter die Schleppe der Fluke
    if (k > 0.12 && a < -8 && w.t < WHALE_DIVE) {
      const g = 0.3 * lit + 0.5 * k, C = Math.cos(p.pitch) * S;
      for (let s = -1; s <= 1; s += 2) for (let i = 0; i < 3; i++) {
        const u0 = 0.46 - i * 0.29, u1 = u0 - 0.29, l0 = s * S * 0.13 * Math.sin(Math.PI * Math.min(1, 0.12 + (0.46 - u0) * 1.02)), l1 = s * S * 0.13 * Math.sin(Math.PI * Math.min(1, 0.12 + (0.46 - u1) * 1.02));
        this.h.wake(w.x + sy * u0 * C + cy * l0, w.z + cy * u0 * C - sy * l0, w.x + sy * u1 * C + cy * l1, w.z + cy * u1 * C - sy * l1, 0.95, 0, g);
      }
      this.h.wake(w.x - sy * C * 0.44, w.z - cy * C * 0.44, w.x - sy * C * 0.62, w.z - cy * C * 0.62, 1.5, 0, g * 0.9);
    }
  }

  // ---------- Delfine ----------

  /** Schule jetzt zum Bug rufen (Regie, Prüfrunde) */
  callPod(c: SeaFaunaCtx, n: number = POD.min + Math.floor(Math.random() * (POD.max - POD.min + 1))): boolean {
    if (!this.school.delfin) return false;
    const r = this.podRun, side = Math.random() < 0.5 ? -1 : 1;
    r.n = Math.min(POD.max, n); r.t = 0; r.stay = rnd(POD.stay[0], POD.stay[1]); r.callT = rnd(3, 6);
    for (let i = 0; i < r.n; i++) {
      const d = this.pod[i];
      d.pt = 9; d.side = side; d.seed = Math.random() * 6.28; d.u = Math.random() * 2; d.per = rnd(2, 2.8); d.jump = 0.32; d.top = 0.12; d.air = false;
      // das letzte Tier ist ein Kalb und bleibt bei seinem Nachbarn
      d.size = POD.size * (i === r.n - 1 && r.n > POD.min ? 0.62 : rnd(0.92, 1.1));
      this.podTarget(i, 0, c); d.x = this.way.x; d.z = this.way.z; d.yaw = c.ship.heading;
    }
    this.stats.pods++;
    return true;
  }

  private podTarget(i: number, near: number, c: SeaFaunaCtx) {
    const s = c.ship, o = podSlot(i, s.L, s.W, this.slot), d = this.pod[i], t = this.time;
    const al = o.along + Math.sin(t * 0.37 + d.seed) * 1.6 - (1 - near) * (s.L * 0.5 + 34), la = o.lat + Math.sin(t * 0.53 + d.seed * 2) * 0.55 + d.side * (1 - near) * (18 + i * 0.8);
    const sh = Math.sin(s.heading), ch = Math.cos(s.heading);
    this.way.x = s.x + sh * al + ch * la; this.way.z = s.z + ch * al - sh * la;
  }

  private stepPod(dt: number, c: SeaFaunaCtx) {
    const r = this.podRun, herd = this.school.delfin, s = c.ship, h = this.h;
    if (!herd) return;
    if (!r.n) {
      if (c.sailing && s.speed > POD.minSpeed && c.storm < 0.7) {
        this.podT -= dt;
        if (this.podT <= 0) { this.podT = rnd(POD.gap[0], POD.gap[1]); if (h.shore(s.x, s.z) > 24) this.callPod(c); }
      }
      if (!r.n) { herd.clear(); herd.commit(c.cam); return; }
    }
    r.t += dt;
    // Schiff steht, legt an oder läuft ins Flache: sie drehen ab
    if (r.t < POD.arrive + r.stay && (!c.sailing || s.speed < POD.dropSpeed || h.shore(s.x, s.z) < 14)) r.t = Math.max(POD.arrive, POD.arrive + r.stay);
    if (r.t >= podLife(r.stay)) { r.n = 0; herd.clear(); herd.commit(c.cam); return; }
    const lit = h.glow(), near = podNear(r.t, r.stay), vx = Math.sin(s.heading) * s.speed, vz = Math.cos(s.heading) * s.speed, k = 1 - Math.exp(-dt * 2.4);
    r.callT -= dt;
    if (r.callT <= 0) { r.callT = rnd(3, 8); if (near > 0.6) dolphinCall(calloutVol(Math.hypot(s.x - c.cam.x, s.z - c.cam.z), 160)); }
    for (let i = 0; i < r.n; i++) {
      const d = this.pod[i], ox = d.x, oz = d.z;
      this.podTarget(i, near, c);
      d.x += vx * dt; d.z += vz * dt;
      d.x += (this.way.x - d.x) * k; d.z += (this.way.z - d.z) * k;
      const mx = (d.x - ox) / dt, mz = (d.z - oz) / dt, sp = Math.hypot(mx, mz);
      if (sp > 1.5) { const a = Math.atan2(mx, mz); d.yaw += Math.atan2(Math.sin(a - d.yaw), Math.cos(a - d.yaw)) * (1 - Math.exp(-dt * 6)); }
      d.u += dt;
      if (d.u >= d.per) {
        // nächster Takt: Sprung durch die Bugwelle oder nur Luft holen (Rücken und Finne)
        d.u -= d.per;
        const leap = near > 0.5 && Math.random() < 0.62;
        d.jump = leap ? rnd(0.34, 0.44) : 0.3; d.top = leap ? rnd(0.9, 2.1) * (d.size / POD.size) : 0.1; d.per = leap ? rnd(2.1, 2.8) : rnd(1.6, 2.3);
        // Paare springen gern zusammen
        if (leap && i + 1 < r.n && i % 2 === 0 && Math.random() < 0.5) { const e = this.pod[i + 1]; if (!e.air && e.u / e.per > 0.55) { e.u = -0.16; e.jump = d.jump; e.top = d.top * 0.92; e.per = d.per; } }
        if (leap) this.stats.leaps++;
      }
      const wet = h.shore(d.x, d.z) > 5, y = leapHeight(d.u, d.per, d.jump, d.top) - (1 - near) * 0.5, surf = h.height(d.x, d.z);
      if (!wet) { herd.hide(i); d.air = false; continue; }
      const fwd = Math.max(5, sp), slope = (leapHeight(d.u + 0.05, d.per, d.jump, d.top) - leapHeight(d.u, d.per, d.jump, d.top)) / 0.05, above = y > 0.12;
      herd.put(i, d.x, surf + y, d.z, d.yaw, Math.atan2(slope, fwd), Math.sin(this.time * 1.1 + d.seed) * 0.1, d.size, above ? Math.min(0.34, y * 0.17) : 0);
      if (above !== d.air) {
        d.air = above;
        const big = d.top > 0.6 ? 1 : 0.4;
        // in der Leuchtenden See ein Lichtkranz aus Körnern statt des Schaumrings
        if (lit > 0.06) this.light.crown(d.x, d.z, (above ? 0.42 : 0.85) * (0.55 + 0.45 * big) * (d.size / POD.size), lit * (0.55 + 0.45 * big), (above ? 0.55 : 1) * (0.35 + 0.65 * big), mx, mz);
        else h.splash(d.x, d.z, (above ? 0.8 : 1.35) * (0.6 + 0.4 * big), big);
        // Spritzer fliegen mit dem Tier: beim Auftauchen nach vorn hochgerissen, beim Eintauchen als Kranz
        for (let j = 0, n = Math.round((above ? 4 : 7) * big); j < n; j++) {
          const a = Math.random() * 6.28, q = above ? 0.5 : 1.5;
          h.jet(d.x + Math.sin(a) * 0.35, surf + 0.1, d.z + Math.cos(a) * 0.35, mx * (above ? 0.7 : 0.35) + Math.sin(a) * q, rnd(1.6, above ? 3 : 4) * big, mz * (above ? 0.7 : 0.35) + Math.cos(a) * q, rnd(0.24, 0.66), 0.62, 0.7 - 0.45 * lit, 9.8);
        }
      } else if (above && lit < 0.3 && Math.random() < dt * 9) h.jet(d.x, surf + y - 0.25, d.z, mx * 0.8, -0.4, mz * 0.8, 0.26, 0.4, 0.5, 9.8);
      if (lit > 0.06) this.podLight(dt, d, surf, y, slope, fwd, mx, mz, lit);
    }
    for (let i = r.n; i < POD.max; i++) herd.hide(i);
    herd.commit(c.cam);
  }

  /** Delfin in der Leuchtenden See: in der Luft perlt Licht von Rücken und Fluke, unter Wasser glimmt der Körper und zieht eine Schleppe */
  private podLight(dt: number, d: Dolphin, surf: number, y: number, slope: number, fwd: number, mx: number, mz: number, lit: number) {
    const sy = Math.sin(d.yaw), cy = Math.cos(d.yaw), L = d.size;
    if (y > 0.05) {
      const n = Math.hypot(slope, fwd), cp = fwd / n, sp = slope / n, arch = d.air ? Math.min(0.34, y * 0.17) : 0;
      for (let q = dt * FAUNA_GLOW.drip * Math.min(1, d.top); q > 0; q--) {
        if (q < 1 && Math.random() > q) break;
        // gut die Hälfte reißt an der Fluke ab, der Rest läuft über Rücken, Finne und Bauch
        const u = Math.random() < 0.55 ? rnd(-0.5, -0.4) : rnd(-0.36, 0.34), al = u * L, lat = rnd(-0.1, 0.1) * L * (u < -0.4 ? 1.1 : 0.7), px = d.x + sy * al * cp + cy * lat, pz = d.z + cy * al * cp - sy * lat;
        const py = y + al * sp - arch * 4 * u * u * L * 0.25 + rnd(-0.09, 0.05) * L;
        if (py > 0.02) this.light.drip(px, surf + py, pz, mx, slope, mz, py, lit, L / POD.size);
      }
      d.pt = 9;
      return;
    }
    const k = lit * clamp01(1.15 + y * 0.9);
    this.light.body(dt, d.x, d.z, sy, cy, L, L * 0.13, mx, mz, k);
    // Schleppe in der Spurkarte der See: jedes zweite, dritte Bild ein Stück, ohne Lücke
    d.pt += dt;
    if (d.pt > 1) { d.pt = 0; d.px = d.x - sy * L * 0.3; d.pz = d.z - cy * L * 0.3; }
    else if (d.pt > 0.034) {
      // am Körper am hellsten (Nase bis Stiel), dahinter verglimmt die Schleppe in zwei, drei Sekunden
      const x = d.x - sy * L * 0.3, z = d.z - cy * L * 0.3, g = k > 0.08 ? Math.min(1, 0.5 * lit + 0.5 * k) : 0;
      this.h.wake(d.px, d.pz, d.x + sy * L * 0.3, d.z + cy * L * 0.3, 0.4 + 0.05 * L, 0, g); d.px = x; d.pz = z; d.pt = 0;
    }
  }

  // ---------- Fischschwärme ----------

  /** Platz für einen Schwarm: zuerst Lagunen, sonst flaches Wasser in der Nähe */
  private findSpot(c: SeaFaunaCtx): boolean {
    const free = this.shoals.find((s) => !s.on);
    if (!free) return false;
    for (const [id, l] of LAGOONS) {
      if (Math.hypot(l.x - c.focus.x, l.z - c.focus.z) > SHOAL.reach + l.r) continue;
      for (const part of l.r > 15 ? ['a', 'b'] : ['a']) {
        const key = id + part;
        if (this.shoals.some((s) => s.on && s.key === key)) continue;
        const a = part === 'a' ? 0.7 : 3.9, d = l.r > 15 ? l.r * 0.42 : 0;
        this.place(free, l.x + Math.sin(a) * d, l.z + Math.cos(a) * d, Math.max(2.4, l.r * (l.r > 15 ? 0.26 : 0.42)), key);
        return true;
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * 6.28, d = rnd(12, SHOAL.reach * 0.75), x = c.focus.x + Math.sin(a) * d, z = c.focus.z + Math.cos(a) * d, sh = this.h.shore(x, z);
      if (sh < SHOAL.shore[0] || sh > SHOAL.shore[1] || this.h.depth(x, z) < 1) continue;
      if (this.shoals.some((s) => s.on && Math.hypot(s.x - x, s.z - z) < 26)) continue;
      const r = Math.min(4.6, sh * 0.42);
      // die ganze Schleife muss im Wasser liegen
      let ok = true;
      for (let q = 0; q < 6 && ok; q++) ok = this.h.shore(x + Math.sin(q * 1.047) * r * 1.5, z + Math.cos(q * 1.047) * r * 1.5) > 2;
      if (!ok) continue;
      this.place(free, x, z, r, '');
      return true;
    }
    return false;
  }
  private place(s: Shoal, x: number, z: number, r: number, key: string) {
    s.on = true; s.out = false; s.x = x; s.z = z; s.r = r; s.key = key; s.seed = Math.random(); s.f = Math.random() * 6.28; s.k = 0; s.scare = 0;
    this.stats.shoals++;
  }

  private stepShoals(dt: number, c: SeaFaunaCtx) {
    const herd = this.school.fisch, h = this.h, w = this.way;
    if (!herd) return;
    this.spotT -= dt;
    if (this.spotT <= 0) { this.spotT = 0.9; this.findSpot(c); }
    const reachOut = SHOAL.reach + 40, foe = c.sailing ? SHOAL.scare + c.ship.L * 0.5 : SHOAL.scare;
    for (let q = 0; q < SHOAL.max; q++) {
      const s = this.shoals[q], base = q * SHOAL.fish;
      if (!s.on) { for (let i = 0; i < SHOAL.fish; i++) herd.hide(base + i); continue; }
      const dx = s.x - c.focus.x, dz = s.z - c.focus.z, dist = Math.hypot(dx, dz);
      if (dist > reachOut + s.r) s.out = true;
      s.k = clamp01(s.k + (s.out ? -dt : dt) / 2.2);
      if (s.out && s.k <= 0) { s.on = false; continue; }
      s.scare = dist < foe + s.r ? Math.min(1, s.scare + dt * 5) : Math.max(0, s.scare - dt * 0.4);
      s.f += (dt * SHOAL.speed * (1 + 4.5 * s.scare)) / s.r;
      const surf = h.height(s.x, s.z), deep = Math.max(0.5, h.depth(s.x, s.z) * 0.7), spread = 1 + 1.3 * s.scare, tail = 0.32 + 1.5 / s.r;
      for (let i = 0; i < SHOAL.fish; i++) {
        const o = (base + i) * 4, ph = this.offs[o + 3];
        shoalPath(s.f - this.offs[o] * tail * spread, s.r, s.seed, w);
        const l = Math.hypot(w.dx, w.dz) || 1, nx = w.dx / l, nz = w.dz / l, lat = (this.offs[o + 1] + Math.sin(this.time * 0.8 + ph) * 0.22) * spread;
        const x = s.x + w.x + nz * lat, z = s.z + w.z - nx * lat;
        const y = surf - Math.min(deep, SHOAL.depth[0] + (SHOAL.depth[1] - SHOAL.depth[0]) * this.offs[o + 2] + Math.sin(this.time * 0.5 + ph) * 0.1);
        const g = throughWater(c.cam.y, surf, y);
        if (g <= 0 || s.k <= 0.02) { herd.hide(base + i); continue; }
        herd.put(base + i, c.cam.x + (x - c.cam.x) * g, c.cam.y + (y - c.cam.y) * g, c.cam.z + (z - c.cam.z) * g, Math.atan2(nx, nz) + Math.sin(this.time * 1.3 + ph) * 0.12, 0, 0, SHOAL.size * (0.8 + 0.4 * ((ph * 0.6) % 1)) * s.k * g);
      }
    }
    this.stepJumpers(dt, herd);
    herd.shine(h.glow() * 1.4);
    herd.commit(c.cam);
  }

  /** Ab und zu springen ein, zwei Fische eines Schwarms aus dem Wasser */
  private stepJumpers(dt: number, herd: FaunaSchwarm) {
    const h = this.h;
    this.jumpT -= dt;
    if (this.jumpT <= 0) {
      this.jumpT = rnd(3.5, 10);
      const s = this.shoals[Math.floor(Math.random() * SHOAL.max)];
      if (s.on && s.k > 0.9) {
        shoalPath(s.f, s.r, s.seed, this.way);
        const n = Math.random() < 0.4 ? 2 : 1, yaw = Math.atan2(this.way.dx, this.way.dz);
        for (let i = 0, left = n; i < this.jumpers.length && left > 0; i++) {
          const j = this.jumpers[i];
          if (j.t < 1) continue;
          j.t = -0.18 * --left; j.x = s.x + this.way.x + rnd(-0.6, 0.6); j.z = s.z + this.way.z + rnd(-0.6, 0.6); j.yaw = yaw + rnd(-0.3, 0.3); j.top = rnd(0.5, 1.05); j.size = SHOAL.size * rnd(0.9, 1.15);
          this.stats.jumps++;
        }
      }
    }
    for (let i = 0; i < this.jumpers.length; i++) {
      const j = this.jumpers[i], id = FISH + i;
      if (j.t >= 1) { herd.hide(id); continue; }
      const t0 = j.t;
      j.t += dt / 0.92;
      if (j.t < 0) { herd.hide(id); continue; }
      const u = Math.min(1, j.t), x = j.x + Math.sin(j.yaw) * u * 1.9, z = j.z + Math.cos(j.yaw) * u * 1.9, surf = h.height(x, z);
      if ((t0 < 0.1 && j.t >= 0.1) || (t0 < 0.9 && j.t >= 0.9)) {
        const g = h.glow();
        if (g > 0.06) this.light.crown(x, z, 0.24, 0.8 * g, 0.5); else h.splash(x, z, 0.5, 0.7);
        for (let q = 0; q < 3; q++) h.jet(x, surf + 0.05, z, rnd(-0.7, 0.7), rnd(1, 2), rnd(-0.7, 0.7), rnd(0.14, 0.24), 0.45, 0.7, 9.8);
      }
      const y = -0.35 + (j.top + 0.35) * 4 * u * (1 - u), vy = (j.top + 0.35) * 4 * (1 - 2 * u);
      if (y > 0.1 && h.glow() > 0.06 && Math.random() < dt * 16) this.light.drip(x, surf + y, z, Math.sin(j.yaw) * 2.1, vy, Math.cos(j.yaw) * 2.1, y, h.glow(), 0.6);
      herd.put(id, x, surf + y, z, j.yaw, Math.atan2(vy, 2.1), Math.sin(u * 9) * 0.35, j.size);
    }
  }

  dispose() { for (const k of KINDS) this.school[k]?.dispose(); }
}
