// Bewegung der Massentruppen je Kopf (Update 6.0): reine Rechnung ohne three.js. Der Trupp denkt weiter als EINE Entität (`TroopSquad`); hier bekommt
// jeder Mann seinen eigenen Weg zum Platz in der Aufstellung, seine Gangart, seinen Takt und seinen Hieb. Die Schrittphase hängt am zurückgelegten Weg
// (die Füße rutschen nicht), Hiebe treffen in dem Augenblick, in dem der Trupp Schaden macht (`TroopView.pre`), Gefallene brechen dort zusammen, wo sie
// standen, und der Hintermann rückt auf. Nichts Neues je Bild: Köpfe kommen aus einem Vorrat.
import { TROOPS, type TroopType } from '../../data/troops';
import type { TroopSquad } from './squad';
import type { TroopClip } from './troopKit';

/** Was die Darstellung von einem Trupp braucht (plain Objekt, vom Spiel je Bild gefüllt) */
export interface TroopView {
  typ: TroopType;
  heads: number;
  x: number; y: number; z: number; yaw: number;
  /** Lauftempo 0 … 1, Angriffsimpuls 1 → 0 */
  move: number;
  pulse: number;
  seed: number;
  /** Dichte der Aufstellung (1 normal, kleiner = enger, z. B. im Boot) */
  compact: number;
  /** Sekunden bis zum nächsten Schlag (fehlt oder groß = keiner steht bevor): der Hieb holt vorher aus */
  pre?: number;
  /** Ziel des Trupps: die Männer blicken es an und stehen ihm nicht auf den Füßen */
  foe?: { readonly x: number; readonly z: number } | null;
  /** Der Trupp sitzt im Boot: jeder bleibt auf seinem Platz */
  aboard?: boolean;
}

/** Anzeige-Zustand eines Trupps anlegen bzw. auffrischen (die Lage im Landungsboot setzt der Aufrufer) */
export function viewOfSquad(q: TroopSquad): TroopView { return syncView({ typ: q.typ, heads: 0, x: 0, y: 0, z: 0, yaw: 0, move: 0, pulse: 0, seed: q.seed, compact: 1 }, q); }
export function syncView(v: TroopView, q: TroopSquad): TroopView {
  v.typ = q.typ; v.heads = q.heads; v.seed = q.seed; v.x = q.x; v.y = q.y; v.z = q.z; v.yaw = q.yaw;
  v.move = q.move; v.pulse = q.pulse; v.pre = q.swingIn; v.foe = q.focus; v.compact = q.compact * q.squeeze; v.aboard = q.compact < 1;
  return v;
}

export const ANIM = {
  /** Aufrücken auf den eigenen Platz: Zug (1/s), höchstes Zusatztempo (m/s), Sprung ohne Weg ab (m) */
  pull: 3.5, catchUp: 2.6, snap: 6,
  /** Stehen: Abweichung vom Platz, ab der ein Mann losgeht bzw. anhält (m) */
  start: 0.42, stop: 0.12,
  /** Gangart nach Tempo (m/s) mit Spielraum gegen Hin- und Herschalten */
  walk: 0.25, trot: 2.1, run: 3.2, hyst: 0.18,
  /** Drehen (rad/s), Überblendung zwischen Bewegungen (s) */
  turn: 7.5, blend: 0.17,
  /** Streuung der Hiebe um den Treffer-Zeitpunkt (s), Kampfhaltung nach dem letzten Schlag (s), Mindestabstand zum Ziel (m) */
  spread: 0.1, ready: 5, clear: 1.05,
  /** Wie weit Reih und Glied sich am Kampf beteiligen: Anteil der Köpfe je Schlag */
  share: { schwert: 0.7, musketier: 0.85, schlaeger: 0.75 } as Record<TroopType, number>,
  /** Größe der Männer (Faktor auf 1,78 m) */
  size: [0.96, 1.05] as const,
};

/** Zufallswert 0 … 1 aus zwei Zahlen (stabil: kein Flackern, keine Zuweisung) */
export function hash(a: number, i: number): number {
  const s = Math.sin(a * 91.7 + i * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

const _off = { lat: 0, fwd: 0, row: 0 };
/** Platz von Kopf `i` in einem Trupp aus `n` Köpfen: Reihen quer zur Blickrichtung (Reihe 0 vorn) */
export function formationOffset(i: number, n: number, spacing: number, seed: number, out = _off) {
  const cols = Math.max(1, Math.round(Math.sqrt(n * 1.7)));
  const rows = Math.ceil(n / cols);
  const row = Math.floor(i / cols), col = i % cols;
  const rn = row < rows - 1 ? cols : n - cols * (rows - 1);
  out.lat = (col - (rn - 1) / 2) * spacing + (hash(seed, i) - 0.5) * spacing * 0.22;
  out.fwd = ((rows - 1) / 2 - row) * spacing * 0.85 + (hash(seed, i + 500) - 0.5) * spacing * 0.2;
  out.row = row;
  return out;
}

const wrap = (a: number) => { a = (a + Math.PI) % (Math.PI * 2); return a < 0 ? a + Math.PI : a - Math.PI; };

/** Ein Mann: Lage, Bewegung und unveränderliche Merkmale. Zeilen `a`/`b` mit Mischung `m` liest der Shader */
export class Head {
  x = 0; y = 0; z = 0; yaw = 0; sp = 0;
  /** Zeilen der Bewegungstabelle und Mischung (Ergebnis von `rows`) */
  a = 0; b = 0; m = 0;
  clip: TroopClip | null = null;
  t = 0;
  /** eingefrorene Zeile der vorigen Bewegung, Fortschritt der Überblendung 0 … 1 */
  from = 0; mix = 1;
  gait = 0; act = false; moving = false; back = false; beat = -1; quiet = 0;
  gy = NaN; gt = 0;
  /** Merkmale: Gesicht 0 … 3, Statur 0 … 1, Größe, Helligkeit des Tuchs, Takt */
  face = 0; build = 0; size = 1; tone = 1; phase = 0;
  lod = 3;

  /** Bewegung wechseln: die aktuelle Haltung blendet in `ANIM.blend` Sekunden über */
  play(c: TroopClip, t: number) {
    if (this.clip) { this.from = this.m > 0.5 ? this.b : this.a; this.mix = 0; } else this.mix = 1;
    this.clip = c; this.t = t;
  }

  /** Zeilen und Mischung für den Zeitpunkt `t` */
  rows(dt: number) {
    const c = this.clip;
    if (!c) return;
    let u: number;
    if (c.loop) { u = ((this.t / c.d) % 1) * c.n; if (u < 0) u += c.n; } else u = Math.max(0, Math.min(1, this.t / c.d)) * (c.n - 1);
    const i = Math.min(c.n - 1, Math.floor(u)), k = u - i, j = c.loop ? (i + 1) % c.n : Math.min(c.n - 1, i + 1);
    if (this.mix < 1) {
      this.mix = Math.min(1, this.mix + dt / ANIM.blend);
      const e = this.mix;
      this.a = this.from; this.b = c.z + (k > 0.5 ? j : i); this.m = e * e * (3 - 2 * e);
      if (this.mix < 1) return;
    }
    this.a = c.z + i; this.b = c.z + j; this.m = k;
  }
}

export type TroopClips = Record<string, TroopClip>;
/** Bodenhöhe unter einem Kopf (`y` = Höhenhinweis); fehlt sie, stehen alle auf der Höhe des Trupps */
export type HeadGround = (x: number, z: number, y: number) => number;

/** Vorrat an Köpfen (auch für Gefallene) */
const spare: Head[] = [];
export function takeHead(): Head {
  const h = spare.pop() ?? new Head();
  h.clip = null; h.t = 0; h.mix = 1; h.m = 0; h.act = false; h.moving = false; h.back = false; h.beat = -1; h.gait = 0; h.sp = 0; h.gy = NaN; h.lod = 3; h.quiet = 0;
  return h;
}
export function giveHead(h: Head) { if (spare.length < 400) spare.push(h); }

/** Gangart nach Tempo: 0 stehen, 1 gehen, 2 traben, 3 laufen */
export function gaitOf(sp: number, now: number): number {
  const h = ANIM.hyst;
  if (now === 3) return sp < ANIM.run - h ? (sp < ANIM.trot - h ? 1 : 2) : 3;
  if (now === 2) return sp > ANIM.run + h ? 3 : sp < ANIM.trot - h ? 1 : 2;
  if (now === 1) return sp > ANIM.trot + h ? (sp > ANIM.run + h ? 3 : 2) : 1;
  return sp > ANIM.run ? 3 : sp > ANIM.trot ? 2 : 1;
}
const GAIT = ['bereit', 'gehen', 'traben', 'laufen'] as const;

/** Alle Männer eines Trupps */
export class SquadAnim {
  readonly heads: Head[] = [];
  private px = NaN; private pz = 0;
  private vx = 0; private vz = 0;
  private pulse = 0;
  private beat = 0;
  /** Sekunden seit dem letzten Schlag oder Alarm */
  private calm = 99;
  private born = 0;
  /** Laufnummer des letzten Bildes, in dem der Trupp gemeldet war (Darstellung) */
  stamp = 0;

  constructor(readonly seed: number) {}

  private add(v: TroopView, n: number): Head {
    const h = takeHead(), i = this.born++, s = this.seed;
    h.face = Math.min(3, Math.floor(hash(s, i + 41) * 4)); h.build = hash(s, i + 73); h.size = ANIM.size[0] + hash(s, i + 19) * (ANIM.size[1] - ANIM.size[0]);
    h.tone = 0.9 + hash(s, i + 77) * 0.2; h.phase = hash(s, i + 7);
    this.slot(this.heads.length, n, v);
    h.x = _s.x; h.y = v.y; h.z = _s.z; h.yaw = v.yaw;
    this.heads.push(h);
    return h;
  }

  /** Platz von Kopf `i` in der Welt */
  private slot(i: number, n: number, v: TroopView) {
    const o = formationOffset(i, n, TROOPS[v.typ].spacing * v.compact, v.seed), cs = Math.cos(v.yaw), sn = Math.sin(v.yaw);
    _s.x = v.x + o.lat * cs + o.fwd * sn; _s.z = v.z - o.lat * sn + o.fwd * cs; _s.row = o.row;
    const f = v.foe;
    if (f && !TROOPS[v.typ].ranged) {
      let dx = _s.x - f.x, dz = _s.z - f.z, d = Math.hypot(dx, dz);
      if (d < ANIM.clear) {
        if (d < 0.05) { const a = hash(v.seed, i + 11) * 6.283; dx = Math.sin(a); dz = Math.cos(a); d = 1; }
        _s.x = f.x + (dx / d) * ANIM.clear; _s.z = f.z + (dz / d) * ANIM.clear;
      }
    }
  }

  /** Ein Bild: Männer an ihre Plätze führen, Gangart und Hiebe wählen */
  step(v: TroopView, dt: number, clips: TroopClips, ground: HeadGround | null) {
    const H = this.heads, n = v.heads;
    while (H.length > n) giveHead(H.pop()!);
    const jump = !(Math.hypot(v.x - this.px, v.z - this.pz) < ANIM.snap);
    const fresh = H.length;
    while (H.length < n) this.add(v, n);
    if (dt > 0) {
      const k = jump ? 1 : 1 - Math.exp(-dt * 14), qx = jump ? 0 : (v.x - this.px) / dt, qz = jump ? 0 : (v.z - this.pz) / dt;
      this.vx += (qx - this.vx) * k; this.vz += (qz - this.vz) * k;
      this.px = v.x; this.pz = v.z;
    }
    const aboard = !!v.aboard, sv = Math.hypot(this.vx, this.vz), pre = v.pre ?? 99;
    if (v.pulse > this.pulse + 0.4) { this.beat++; this.calm = 0; if (v.pre === undefined) this.strike(v, clips, -1); }
    this.pulse = v.pulse;
    this.calm = v.foe ? Math.min(this.calm, 1) : this.calm + dt;
    const ready = this.calm < ANIM.ready, rate = 1 - Math.exp(-dt * ANIM.pull);
    if (pre < 1.4 && !aboard) this.strike(v, clips, pre);
    for (let i = 0; i < n; i++) {
      const h = H[i];
      this.slot(i, n, v);
      if (jump || i >= fresh || aboard) {
        h.x = _s.x; h.z = _s.z; h.y = v.y; h.sp = 0; h.moving = false; h.gy = NaN;
        h.yaw = v.yaw + (h.phase - 0.5) * 0.3;
      } else if (dt > 0) {
        const ex = _s.x - h.x, ez = _s.z - h.z, e = Math.hypot(ex, ez);
        if (h.moving ? e < ANIM.stop && sv < 0.15 : e > ANIM.start || sv > 0.3) h.moving = !h.moving;
        let mx = 0, mz = 0;
        if (h.moving) {
          // erst der Marsch des Trupps, dazu der eigene Weg zum Platz
          let cx = (ex * rate) / dt, cz = (ez * rate) / dt;
          const c = Math.hypot(cx, cz), top = ANIM.catchUp + sv * 0.35;
          if (c > top) { cx *= top / c; cz *= top / c; }
          mx = this.vx + cx; mz = this.vz + cz;
          // im Hieb bleibt der Mann stehen, bis er vorbei ist
          if (h.act && sv < 1) { mx *= 0.15; mz *= 0.15; }
          h.x += mx * dt; h.z += mz * dt;
        }
        const sp = Math.hypot(mx, mz);
        h.sp += (sp - h.sp) * Math.min(1, dt * 12);
        // Blick: im Gehen dorthin, wohin die Füße gehen (rückwärts bleibt der Blick am Gegner), sonst zum Ziel bzw. in Marschrichtung
        let want = v.yaw + (h.phase - 0.5) * 0.3;
        if (v.foe) { const fx = v.foe.x - h.x, fz = v.foe.z - h.z; if (fx * fx + fz * fz > 0.04) want = Math.atan2(fx, fz) + (h.phase - 0.5) * 0.12; }
        if (sp > 0.35) {
          const go = Math.atan2(mx, mz), d = wrap(go - want);
          h.back = Math.abs(d) > (h.back ? 1.75 : 2.05);
          want = h.back ? wrap(go + Math.PI) : go;
        }
        const d = wrap(want - h.yaw), lim = ANIM.turn * dt;
        h.yaw = wrap(h.yaw + Math.max(-lim, Math.min(lim, d * Math.min(1, dt * 11))));
        this.height(h, v, dt, ground);
      }
      this.pose(h, i, clips, ready, dt, aboard);
      h.rows(dt);
    }
  }

  /** Bodenhöhe gestaffelt nachfragen (rund fünfmal je Sekunde und Mann) und weich folgen */
  private height(h: Head, v: TroopView, dt: number, ground: HeadGround | null) {
    let y = v.y;
    if (ground) {
      h.gt -= dt;
      if (h.gt <= 0 || h.gy !== h.gy) { h.gt = 0.16 + h.phase * 0.1; const g = ground(h.x, h.z, h.y); h.gy = Number.isFinite(g) && Math.abs(g - v.y) < 1.6 ? g : v.y; }
      y = h.gy;
    }
    const dy = y - h.y;
    h.y = Math.abs(dy) > 1.8 ? y : h.y + dy * Math.min(1, dt * 10);
  }

  private pose(h: Head, i: number, clips: TroopClips, ready: boolean, dt: number, aboard: boolean) {
    const c = h.clip;
    if (h.act && c) {
      h.t += dt;
      // ausgeholt und getroffen: wer weiter muss, bricht den Rest der Bewegung ab
      const over = h.t >= c.d - ANIM.blend * 0.8 || (h.sp > 1.3 && h.t > c.schlag + 0.12);
      if (!over) return;
      h.act = false; h.gait = -1;
    }
    const g = aboard || h.sp < ANIM.walk * (h.gait > 0 ? 0.7 : 1) ? 0 : gaitOf(h.sp, Math.max(0, h.gait));
    if (g > 0) {
      const w = clips[GAIT[g]];
      if (g !== h.gait || c !== w) {
        // die Schrittphase bleibt beim Wechsel der Gangart erhalten
        const u = c && c.weg > 0 && h.gait > 0 ? h.t / c.d : h.phase;
        h.play(w, u * w.d); h.gait = g;
      }
      const s = (h.sp * dt) / (w.weg * h.size) * w.d;
      h.t += h.back ? -s : s;
      if (h.t < 0) h.t += w.d; else if (h.t > w.d) h.t -= w.d;
      return;
    }
    // Stehen: Kampfhaltung, nach einer Weile ohne Gegner das ruhige Stehen (jeder zu seiner Zeit)
    h.quiet = ready ? 0 : h.quiet + dt;
    const w = clips[h.quiet > h.phase * 2.5 ? 'ruhe' : 'bereit'] ?? clips.bereit;
    if (h.gait !== 0 || c !== w) { h.play(w, ((h.phase + i * 0.37) % 1) * w.d); h.gait = 0; }
    h.t = (h.t + dt * (0.92 + h.phase * 0.16)) % w.d;
  }

  /** Hieb oder Schuss vorbereiten: jeder Mann holt so aus, dass er kurz um den Schaden des Trupps herum trifft. `pre` < 0: der Schlag ist jetzt */
  private strike(v: TroopView, clips: TroopClips, pre: number) {
    const H = this.heads, r = TROOPS[v.typ].ranged, share = ANIM.share[v.typ];
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      if (h.act || h.beat === this.beat || h.sp > 1.6) continue;
      if (hash(this.beat * 0.37 + this.seed, i + 3) > share) { h.beat = this.beat; continue; }
      if (!r && v.foe && Math.hypot(v.foe.x - h.x, v.foe.z - h.z) > 3.4) { h.beat = this.beat; continue; }
      const c = clips.angriff2 && hash(this.beat * 0.71 + this.seed, i + 9) > 0.5 ? clips.angriff2 : clips.angriff1;
      const at = c.schlag + (h.phase - 0.5) * 2 * ANIM.spread;
      if (pre > at) continue;
      h.beat = this.beat; h.act = true;
      h.play(c, pre < 0 ? Math.max(0, c.schlag - 0.12 - h.phase * 0.1) : Math.max(0, at - pre));
    }
  }

  /**
   * `k` Männer fallen: zuerst die, die dem Gegner am nächsten stehen; der letzte Mann der Aufstellung rückt in die Lücke. Zwei Nachbarn zucken.
   * `out` nimmt die Gefallenen auf (Lage, Merkmale und laufende Bewegung); wer sie übernimmt, gibt sie mit `giveHead` zurück.
   */
  fall(v: TroopView, k: number, clips: TroopClips, out: Head[]) {
    const H = this.heads, f = v.foe, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
    this.calm = 0;
    let lx = v.x, lz = v.z;
    for (let j = 0; j < k && H.length; j++) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < H.length; i++) {
        const h = H[i], d = (f ? Math.hypot(h.x - f.x, h.z - f.z) : -((h.x - v.x) * sn + (h.z - v.z) * cs)) + hash(this.seed + this.born, i + j * 31) * 1.2;
        if (d < bd) { bd = d; best = i; }
      }
      const h = H[best], last = H.pop()!;
      if (best < H.length) H[best] = last;
      lx = h.x; lz = h.z;
      out.push(h);
    }
    let n = 2;
    for (const h of H) { if (n <= 0) break; if (!h.act && Math.hypot(h.x - lx, h.z - lz) < 1.9) { h.act = true; h.play(clips.treffer, 0.03 + h.phase * 0.08); n--; } }
  }

  clear() { while (this.heads.length) giveHead(this.heads.pop()!); }
}
const _s = { x: 0, z: 0, row: 0 };

// ---------- Gefallene ----------

/** Liegen, bis sie einsinken, und Dauer des Einsinkens (s) */
export const FALLEN = { life: 4.6, sink: 1, depth: 0.5, gravity: 20, max: 28 };
const DEATHS = ['tod_a', 'tod_b', 'tod_c'] as const;

/** Ein Gefallener: bricht zusammen oder fliegt im Bogen, überschlägt sich ganze Male und bleibt liegen */
export class Fallen {
  h: Head | null = null;
  typ: TroopType = 'schwert';
  /** Zeit seit dem Fall bzw. seit dem Aufschlag, Flugdauer (0 = ohne Flug) */
  t = 0; fly = 0; flown = 0;
  vx = 0; vy = 0; vz = 0; gy = 0;
  /** Überschlag um die Querachse (rad), Höhe des Drehpunkts (m) */
  pitch = 0; pivot = 0;
  private turns = 0;
  private end: TroopClip | null = null;

  start(h: Head, typ: TroopType, clips: TroopClips, power: number, dirX: number, dirZ: number, deep = 0) {
    this.h = h; this.typ = typ; this.t = 0; this.pitch = 0; this.pivot = 0; this.flown = 0; this.gy = (h.gy === h.gy ? h.gy : h.y) - deep; this.vx = this.vy = this.vz = 0;
    const r = hash(h.phase * 7.3, h.build * 91);
    const end = clips[DEATHS[Math.min(2, Math.floor(r * 3))]];
    this.end = end;
    if (power > 0) {
      const k = hash(h.phase * 3.1, 211), sp = power * (0.55 + 0.6 * k), a = (h.build - 0.5) * 0.9, ca = Math.cos(a), sa = Math.sin(a);
      this.vx = (dirX * ca - dirZ * sa) * sp; this.vz = (dirX * sa + dirZ * ca) * sp; this.vy = 4 + power * 0.45 + k * 3;
      this.fly = (this.vy + Math.sqrt(this.vy * this.vy + 2 * FALLEN.gravity * Math.max(0, h.y - this.gy))) / FALLEN.gravity;
      this.turns = Math.max(1, Math.round(this.fly * 1.25));
      // Rücken voran in Flugrichtung
      h.yaw = Math.atan2(-this.vx, -this.vz);
      h.play(clips.flug, r * 0.4);
    } else { this.fly = 0; h.play(end, 0); }
  }

  /** Ein Bild; `false` = verschwunden (der Kopf geht an den Vorrat zurück) */
  step(dt: number): boolean {
    const h = this.h, end = this.end;
    if (!h || !end) return false;
    if (this.flown < this.fly) {
      this.flown = Math.min(this.fly, this.flown + dt);
      const u = this.flown / this.fly;
      h.x += this.vx * dt; h.z += this.vz * dt;
      this.vy -= FALLEN.gravity * dt; h.y = Math.max(this.gy, h.y + this.vy * dt);
      this.pitch = -Math.PI * 2 * this.turns * u; this.pivot = 0.95 - 0.75 * u;
      if (u > 0.6 && h.clip !== end) h.play(end, end.d); else h.t += dt;
      if (u >= 1) { h.y = this.gy; this.pitch = 0; this.pivot = 0; if (h.clip !== end) h.play(end, end.d); }
      h.rows(dt);
      return true;
    }
    this.t += dt;
    if (this.t > FALLEN.life + FALLEN.sink) { giveHead(h); this.h = null; return false; }
    // nach dem Aufschlag noch ein Stück rutschen
    if (this.fly > 0 && this.t < 0.5) { const k = Math.exp(-9 * this.t) * dt; h.x += this.vx * k; h.z += this.vz * k; }
    if (this.t > FALLEN.life) h.y = this.gy - ((this.t - FALLEN.life) / FALLEN.sink) ** 2 * FALLEN.depth;
    h.t = Math.min(end.d, h.t + dt);
    h.rows(dt);
    return true;
  }

  clear() { if (this.h) giveHead(this.h); this.h = null; }
}
