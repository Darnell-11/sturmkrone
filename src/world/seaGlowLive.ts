import { Color, type Vector3 } from 'three';
import type { Ship } from '../entities/ship/ship';
import { clamp01 } from '../core/mathUtil';
import { glowChime, glowSwell } from '../audio/seaGlowSound';
import { TRACE_SIZE } from '../render/seaTrace';
import type { Environment } from './environment';
import type { ParticleSystem } from './particles';
import { BIOLUM, type BiolumNews } from './biolum';
import type { WeatherStateId } from './weatherDirector';

/**
 * Update 6.0 (1.2/1.3): verbindet Schiffe, Einschläge und Tiere mit der Wasseroberfläche. Jede Spur läuft über das Gedächtnis des Meeres
 * (`render/seaTrace.ts`): am Tag feiner Schaum hinter jedem Schiff und Ringe um Einschläge, in leuchtenden Nächten zusätzlich das Glimmen der
 * Biolumineszenz (Regeln in `world/biolum.ts`). Dazu: Gischt nimmt das Licht der Tageszeit an (nachts nie mehr weiß), Lichtfunken steigen über dem
 * leuchtenden Wasser auf, unter dem Bug fliehen leuchtende Fischschwärme. Nur vorhandene Teilchen-Pools, nichts Neues je Bild.
 */

export interface SeaGlowHost {
  env: Environment;
  spray: ParticleSystem;
  sparks: ParticleSystem;
  /** Schiffe in der Nähe: eigenes zuerst, dann die übrigen (`null` beendet die Liste) */
  ship(i: number): Ship | null;
  /** Ort der Spielfigur bzw. des Schiffs */
  focus(): Vector3;
  /** Freies Spiel auf See: Wetter darf sich nach den Leuchtnächten richten */
  free(): boolean;
  news(n: BiolumNews): void;
}

/** Schiffe mit eigener Spur, Ringe um Einschläge, Lichtschatten unter Wasser */
const SHIPS = 7, RINGS = 10, FISH = 8, RING_S = 2.1;
export const SEA_GLOW = {
  /** Licht der Gischt: Mondnacht und dunkelste Nacht, Leuchtfarbe (bleibt unter der Bloom-Schwelle) */
  moon: 0x8fa6cc, glow: 0x35c4e6,
  /** Aufsteigende Lichtfunken je Sekunde bei voller Stärke, Umkreis (m) */
  motes: 16, moteR: 46,
  /** Würfe je Sekunde für Gischt an den Wellenfronten (rund jeder vierte trifft), Laufrichtung der Hauptdünung (`WAVES[1]`, 20°) */
  lips: 90, swell: { x: Math.cos(20 / 57.29578), z: Math.sin(20 / 57.29578) },
  /** Fischschwärme: Paare je Sekunde bei voller Stärke */
  fish: 1.5,
} as const;
/** Wetter, in dem das Meer in einer Leuchtnacht ruhig genug ist */
const CALM: readonly WeatherStateId[] = ['klarheit', 'flaute', 'passat'];

interface Track { x: number; z: number; /** Weg seit dem letzten Wirbel (m) */ n: number; side: number }

export class SeaGlowLive {
  private readonly tracks = new WeakMap<Ship, Track>();
  private readonly ring = Array.from({ length: RINGS }, () => ({ x: 0, z: 0, r: 0, foam: 0, glow: 0, t: 9 }));
  private readonly fish = Array.from({ length: FISH }, () => ({ x: 0, z: 0, a: 0, v: 0, turn: 0, k: 0, t: 9, life: 1 }));
  private nextRing = 0;
  private nextFish = 0;
  private moteAcc = 0;
  private fishAcc = 0;
  private chimeT = 4;
  private calmed = -99;
  private readonly tint = new Color(1, 1, 1);
  private readonly tmp = new Color();
  private readonly moon = new Color(SEA_GLOW.moon);
  private readonly glow = new Color(SEA_GLOW.glow);
  private readonly mote = new Color();
  private readonly front = { x: 0, k: 0, z: 0, w: 0 };
  private lipAcc = 0;
  /** Zähler für Prüfungen */
  readonly stats = { rings: 0, motes: 0, fish: 0 };

  constructor(private readonly h: SeaGlowHost) {
    const b = h.env.biolum;
    b.onSplash = (x, z, r, k) => this.fountain(x, z, r, k);
    b.onEvent = (n) => { if (n.kind === 'start') glowSwell(); h.news(n); };
    h.spray.tint = this.tint;
    h.spray.lit = h.sparks;
  }

  /**
   * Etwas schlägt ins Wasser (Kanonenkugel, Delfin, Sprung): Schaumring, und wo das Meer leuchtet, eine Licht-Fontäne. `r` = Halbmesser in m,
   * `power` 0 … 1. Liefert die Stärke des Leuchtens (0 = dunkel).
   */
  splash(x: number, z: number, r: number, power = 1): number {
    const k = this.h.env.biolum.splash(x, z, r, power);
    if (k <= 0.03) this.addRing(x, z, r, 0.75 * power, 0);
    return k;
  }

  private addRing(x: number, z: number, r: number, foam: number, glow: number) {
    const g = this.ring[this.nextRing];
    this.nextRing = (this.nextRing + 1) % RINGS;
    g.x = x; g.z = z; g.r = r; g.foam = foam; g.glow = glow; g.t = 0;
    this.stats.rings++;
  }

  private fountain(x: number, z: number, r: number, k: number) {
    this.addRing(x, z, r, 0.6, k);
    const y = this.h.env.heightAt(x, z) + 0.15, n = Math.round((3 + 5 * r) * (0.3 + 0.7 * k));
    this.mote.copy(this.glow).multiplyScalar(0.35 + 0.75 * k);
    this.h.sparks.emit(n, x, y, z, { speed: 0.7 + r * 0.7, up: 2 + r * 1.9, life: 0.8 + 0.14 * r, color: this.mote, gravity: 9.5, spread: r * 0.5, size: 0.55 });
  }

  /** Fester Logikschritt: in einer Leuchtnacht beruhigt sich das Wetter am Abend (nur im freien Wetterlauf, nie gegen Regie, Raid oder Admin) */
  step() {
    const e = this.h.env, w = e.weather, b = e.biolum, H = e.time;
    if (H < 18.8 || H > 20 || !w.auto || w.forcedSeconds > 0 || this.calmed === e.day || !this.h.free()) return;
    if (!b.tonight(e.day, H)) return;
    this.calmed = e.day;
    if (!CALM.includes(w.state)) w.setState('klarheit');
  }

  /** Je Bild, nachdem alle Schiffe ihre Lage dieses Bildes haben */
  frame(dt: number) {
    if (dt <= 0) return;
    const h = this.h, e = h.env, b = e.biolum, T = e.ocean.trace;
    this.light(b.k, b.event);
    h.spray.litK = Math.min(1, 0.35 * b.k + 0.75 * b.event);
    const reach = TRACE_SIZE * 0.5;
    const f = h.focus();
    for (let i = 0, used = 0; used < SHIPS; i++) {
      const s = h.ship(i);
      if (!s) break;
      if (!s.alive || !s.model?.group.visible) continue;
      const q = s.hullFx;
      if (Math.abs(q.x - f.x) > reach || Math.abs(q.z - f.z) > reach) continue;
      used++;
      this.trail(s, b.at(q.x, q.z));
    }
    // Ringe laufen auseinander und verblassen
    for (const g of this.ring) {
      if (g.t >= RING_S) continue;
      g.t += dt;
      const u = Math.min(1, g.t / RING_S), a = (1 - u) * (1 - u), rr = g.r * (0.55 + 1.9 * Math.sqrt(u));
      T.add(g.x, g.z, g.x, g.z, rr, g.foam * a, g.glow * a, 1);
      if (u < 0.22) T.add(g.x, g.z, g.x, g.z, g.r * 0.8, g.foam, g.glow, 0);
    }
    this.shoals(dt, b.event, f);
    if (b.event > 0.08) {
      // Lichtfunken lösen sich vom Wasser und steigen langsam auf
      this.moteAcc += dt * SEA_GLOW.motes * b.event;
      while (this.moteAcc >= 1) {
        this.moteAcc -= 1;
        const a = Math.random() * Math.PI * 2, r = 5 + Math.sqrt(Math.random()) * SEA_GLOW.moteR, x = f.x + Math.sin(a) * r, z = f.z + Math.cos(a) * r;
        if (e.ocean.shoreDist(x, z) < 1) continue;
        this.mote.copy(this.glow).multiplyScalar((0.35 + 0.65 * Math.random()) * b.event);
        h.sparks.emit(1, x, e.heightAt(x, z) + 0.1, z, { speed: 0.35, up: 0.7, life: 4.2, color: this.mote, gravity: -0.06, spread: 0.6, size: 0.42 });
        this.stats.motes++;
      }
      this.lips(dt, b.event);
      this.chimeT -= dt;
      if (this.chimeT <= 0) { this.chimeT = 3.5 + Math.random() * 6; if (b.event > 0.4) glowChime(Math.random(), b.event); }
    }
  }

  /** An der Lippe der brechenden Fronten nahe der Kamera reißt der Wind Lichttropfen ab (Stelle würfeln, entlang der Dünung auf die Lippe schieben) */
  private lips(dt: number, k: number) {
    const e = this.h.env, O = e.ocean, c = O.uniforms.uCamPos.value, o = this.front, D = SEA_GLOW.swell;
    this.lipAcc = Math.min(12, this.lipAcc + dt * SEA_GLOW.lips * k);
    while (this.lipAcc >= 1) {
      this.lipAcc -= 1;
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 56;
      let x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
      O.frontAt(x, z, o);
      if (o.k < 0.25) continue;
      x -= D.x * o.x; z -= D.z * o.x;
      O.frontAt(x, z, o);
      if (o.k < 0.3 || Math.abs(o.x) > 0.6 || O.shoreDist(x, z) < 20) continue;
      const y = e.heightAt(x, z) + o.k * (0.34 + 0.42 * o.w), g = k * o.k * o.z;
      for (let i = 1 + Math.floor(Math.random() * 3); i > 0; i--) {
        const s = Math.random(), v = 1.6 + 2 * Math.random(), q = (Math.random() - 0.5) * 1.4;
        this.h.sparks.light(x + (Math.random() - 0.5) * 0.7, y, z + (Math.random() - 0.5) * 0.7, D.x * v - D.z * q, 0.9 + 2.2 * Math.random() * (0.5 + o.w), D.z * v + D.x * q, 0.2 + 0.75 * s * s * s, 0.5 + 0.6 * Math.random(), g * (0.35 + 0.6 * Math.random()), 7);
      }
    }
  }

  /** Kielspur eines Schiffs: Schaum am Heck, zwei Flankenwellen am Bug, dazu das Leuchten (50 – 60 m bei voller Fahrt, folgt jeder Kurve) */
  private trail(s: Ship, glow: number) {
    const q = s.hullFx, sh = Math.sin(q.h), ch = Math.cos(q.h), L = s.cls.L, W = s.cls.W, sp = q.speed, T = this.h.env.ocean.trace;
    const x = q.x - sh * L * 0.46, z = q.z - ch * L * 0.46;
    let t = this.tracks.get(s);
    if (!t) { t = { x, z, n: 0, side: 1 }; this.tracks.set(s, t); return; }
    const d = Math.hypot(x - t.x, z - t.z), ax = t.x, az = t.z;
    t.x = x; t.z = z;
    // Stillstand oder Sprung (Teleport, Werft): keine Spur
    if (d < 0.004 || d > 14 || sp < 0.04) return;
    const k = Math.min(1, sp * 1.15), g = glow * (0.35 + 0.65 * k);
    T.add(ax, az, x, z, W * 0.5, 0.42 * k, 0.4 * g);
    // Ruderschwall: schmaler, heller Kern
    T.add(ax, az, x, z, W * 0.2, 0.74 * k, g);
    // Wirbel lösen sich abwechselnd links und rechts vom Ruder und bleiben in der Spur stehen
    t.n += d;
    if (g > 0.05 && t.n > W * 0.62) {
      t.n = 0; t.side = -t.side;
      const r = W * (0.2 + 0.16 * Math.random()), o = t.side * W * (0.2 + 0.22 * Math.random());
      T.add(x + ch * o, z - sh * o, x + ch * o + sh * r * 0.6, z - sh * o + ch * r * 0.6, r, 0, 0.95 * g, 1);
    }
    const bx = q.x + sh * L * 0.4, bz = q.z + ch * L * 0.4, off = W * 0.4;
    T.add(bx + ch * off, bz - sh * off, bx - sh * L * 0.2 + ch * off * 1.35, bz - ch * L * 0.2 - sh * off * 1.35, 0.5 + W * 0.07, 0.5 * k, 0.55 * g);
    T.add(bx - ch * off, bz + sh * off, bx - sh * L * 0.2 - ch * off * 1.35, bz - ch * L * 0.2 + sh * off * 1.35, 0.5 + W * 0.07, 0.5 * k, 0.55 * g);
  }

  /** Leuchtende Fischschwärme: unter dem Rumpf (oder nahe der Figur) schießen kurze Lichtfäden davon und verlöschen */
  private shoals(dt: number, k: number, f: Vector3) {
    const T = this.h.env.ocean.trace;
    if (k > 0.15) {
      const s = this.h.ship(0), sp = s && s.alive ? s.hullFx.speed : 0;
      this.fishAcc += dt * SEA_GLOW.fish * k * (0.35 + sp);
      while (this.fishAcc >= 1) {
        this.fishAcc -= 1;
        const near = s && Math.hypot(s.hullFx.x - f.x, s.hullFx.z - f.z) < 40 ? s : null, side = Math.random() < 0.5 ? -1 : 1, h = near ? near.hullFx.h : Math.random() * Math.PI * 2;
        const L = near ? near.cls.L : 6, W = near ? near.cls.W : 8, al = L * (0.05 + Math.random() * 0.5), lat = side * (W * 0.5 + 0.8 + Math.random() * 2);
        const cx = near ? near.hullFx.x : f.x, cz = near ? near.hullFx.z : f.z;
        const x = cx + Math.sin(h) * al + Math.cos(h) * lat, z = cz + Math.cos(h) * al - Math.sin(h) * lat;
        if (this.h.env.ocean.shoreDist(x, z) < 3) continue;
        // ein Schwarm: zwei, drei Fische fächern auf
        const n = 2 + (Math.random() < 0.5 ? 1 : 0), a0 = h + side * (0.5 + Math.random() * 0.8);
        for (let i = 0; i < n; i++) {
          const q = this.fish[this.nextFish];
          this.nextFish = (this.nextFish + 1) % FISH;
          const o = i - (n - 1) / 2;
          q.x = x + Math.cos(a0) * o * 0.9 + (Math.random() - 0.5) * 0.4; q.z = z - Math.sin(a0) * o * 0.9 + (Math.random() - 0.5) * 0.4;
          q.a = a0 + o * 0.3; q.turn = o * 0.08 + (Math.random() - 0.5) * 0.12;
          q.v = 6 + Math.random() * 5 + sp * 6; q.k = k * (0.5 + 0.35 * Math.random()); q.t = 0; q.life = 0.9 + Math.random() * 0.7;
        }
        this.stats.fish += n;
      }
    }
    for (const q of this.fish) {
      if (q.t >= q.life) continue;
      q.t += dt;
      const u = Math.min(1, q.t / q.life), v = q.v * (1 - u * u), ax = q.x, az = q.z;
      q.a += q.turn * dt + Math.sin(q.t * 15) * dt * 0.8;
      q.x += Math.sin(q.a) * v * dt; q.z += Math.cos(q.a) * v * dt;
      T.add(ax, az, q.x, q.z, 0.5, 0, q.k * 0.8 * (1 - u) * Math.min(1, q.t * 8));
    }
  }

  /** Licht der Gischt: am Tag die Farbe der Sonne, nachts Mondlicht, über leuchtendem Wasser ein Hauch Cyan */
  private light(k: number, event: number) {
    const e = this.h.env, p = e.palette, w = e.weather.p, day = p.sunVis, c = this.tint;
    const m = Math.max(p.light.r, p.light.g, p.light.b, 1e-3);
    c.setRGB(p.light.r / m, p.light.g / m, p.light.b / m).lerp(this.tmp.setRGB(1, 1, 1), 0.45).multiplyScalar(1 - 0.3 * clamp01(w.grey));
    const night = this.tmp.copy(this.moon).multiplyScalar((0.34 + 0.5 * e.moonLight) * (1 - 0.45 * clamp01(w.cloudDark)));
    c.lerp(night, 1 - day);
    // Orkan: rund um die Uhr dunkel – Schaumfäden und Gischt leuchten nicht aus sich heraus, erst der Blitz zeigt sie
    c.multiplyScalar(1 - 0.7 * clamp01(w.fury) * (1 - clamp01(e.weather.flash)));
    if (k > 0.01) c.lerp(this.glow, clamp01(0.4 * k + 0.45 * event));
  }
}

/** Regie, Admin und Titelbild: Nachtstunde, in der die Leuchtende See am schönsten ist */
export const BIOLUM_HOUR = 22.2;
export const BIOLUM_FORCED_S = BIOLUM.forcedS;
