// Seeschlacht am Horizont (Update 6.0). Zwei Quellen: Schüsse echter Schiffe weit weg vom Spieler (`shot`, Haken `farShot` des Seesystems) und Schlachten
// des Kriegs der Mächte, die jenseits der Schiffs-Reichweite nur als Daten laufen (`sites`: Salven werden hier im selben Rhythmus nachgestellt).
// Zu sehen: Mündungsblitze (Punkte der Leuchtraketen-Wolke von `WorldEventView`), Pulverdampf und Brandwolken über dem Kampfplatz, dazu
// Leuchtsignale beider Seiten. Zu hören: Donner, der erst nach seiner Laufzeit (Entfernung ÷ 343 m/s) ankommt; Schüsse einer Salve verschmelzen.
// Alles aus festen Vorräten, je Bild entsteht nichts Neues.
import { distantCannon } from '../fleet/fleetSound';
import type { SmokeSystem } from './smoke';

/** Kampfplatz ohne echte Schiffe: Ort, Farben der Leuchtsignale beider Seiten, Umkreis der Schüsse (m) */
export interface FarSite { id: string; x: number; z: number; a: readonly [number, number, number]; b: readonly [number, number, number]; r: number }
/** Punkt der Leuchtwolke setzen (`WorldEventView.pt`): Ort, Farbe, Größe (m), Mindestgröße je m Abstand, Abstand */
export type PutPoint = (i: number, x: number, y: number, z: number, r: number, g: number, b: number, size: number, dk: number, d: number) => number;

export const FAR_BATTLE = {
  /** Schallgeschwindigkeit (m/s); ab hier (m) übernimmt der verspätete Donner, und so weit trägt er */
  sound: 343, thunderFrom: 420, thunderTo: 4600,
  /** Lautstärke des nächsten und Fenster, in dem Schüsse zu einer Salve verschmelzen (s, m) */
  vol: 0.62, joinT: 0.4, joinR: 220,
  /** Dauer eines Blitzes (s) */
  flash: 0.2,
  /** Pause zwischen zwei Salven eines Kampfplatzes (s) und Schüsse je Salve */
  salvo: [1.4, 4.2] as readonly [number, number], shots: [3, 8] as readonly [number, number],
  maxFlash: 56, maxThunder: 20,
} as const;

/** Lautstärke des Donners nach Entfernung (0 = unhörbar): fällt sanft, trägt aber weit über das Wasser */
export function thunderVol(d: number): number {
  if (d < FAR_BATTLE.thunderFrom || d > FAR_BATTLE.thunderTo) return 0;
  const k = 1 - (d - FAR_BATTLE.thunderFrom) / (FAR_BATTLE.thunderTo - FAR_BATTLE.thunderFrom);
  return FAR_BATTLE.vol * k ** 1.6;
}

interface Thunder { x: number; z: number; born: number; due: number; n: number; vol: number }
interface SiteRun { id: string; /** Kennungen der beiden Rauchfahnen und der Pulverbank */ fire: readonly [string, string]; powder: string; next: number; seen: number; left: number; gap: number; side: number }

export class FarBattle {
  /** Blitze: x, y, z, Alter (s; ≥ `flash` = frei), Stärke */
  private readonly fl = new Float32Array(FAR_BATTLE.maxFlash * 5);
  private flAt = 0;
  private readonly thunder: Thunder[] = Array.from({ length: FAR_BATTLE.maxThunder }, () => ({ x: 0, z: 0, born: 0, due: -1, n: 0, vol: 0 }));
  private readonly runs: SiteRun[] = [];
  private clock = 0;
  private earX = 0;
  private earZ = 0;
  /** Zähler (Prüfungen) */
  readonly stats = { shots: 0, thunder: 0, sites: 0, salvos: 0 };

  constructor(private readonly smoke: SmokeSystem | null, private readonly rnd: () => number = Math.random, private readonly boom: (vol: number, n: number) => void = distantCannon) {
    for (let i = 0; i < FAR_BATTLE.maxFlash; i++) this.fl[i * 5 + 3] = 9;
  }

  /** Ein Schuss in der Ferne: Blitz sofort, Donner nach seiner Laufzeit */
  shot(x: number, y: number, z: number, dx = 0, dz = 0, k = 1) {
    // Schuss eines echten Schiffs (mit Richtung): jeder dritte lässt eine Bank Pulverdampf stehen, die in Schussrichtung quillt und dann mit dem Wind zieht
    if ((dx || dz) && this.stats.shots % 3 === 0) {
      this.smoke?.puff(x + dx * 4, y, z + dz * 4, { n: 3, size: 7, grow: 30, life: 12, tone: 0.8, vx: dx * 9, vy: 0.5, vz: dz * 9, spread: 1.6, rise: 0.16, drag: 1.1, alpha: 0.27, wind: 0.9, jitter: 5, glow: 0.3, floor: 0 });
    }
    this.stats.shots++;
    const f = this.fl, o = this.flAt * 5;
    this.flAt = (this.flAt + 1) % FAR_BATTLE.maxFlash;
    f[o] = x; f[o + 1] = y; f[o + 2] = z; f[o + 3] = 0; f[o + 4] = k;
    const d = Math.hypot(x - this.earX, z - this.earZ), vol = thunderVol(d);
    if (vol <= 0.004) return;
    let free: Thunder | null = null;
    for (const t of this.thunder) {
      if (t.due < 0) { free ??= t; continue; }
      if (this.clock - t.born < FAR_BATTLE.joinT && Math.hypot(t.x - x, t.z - z) < FAR_BATTLE.joinR) { t.n++; t.vol = Math.max(t.vol, vol); return; }
    }
    if (!free) return;
    free.x = x; free.z = z; free.born = this.clock; free.due = this.clock + d / FAR_BATTLE.sound; free.n = 1; free.vol = vol;
  }

  /** Ein Bild: Ohr und Auge bei (x, z); `sites` = Kampfplätze ohne echte Schiffe */
  step(dt: number, x: number, z: number, sites: readonly FarSite[]) {
    this.clock += dt;
    this.earX = x; this.earZ = z;
    for (let i = 0; i < FAR_BATTLE.maxFlash; i++) if (this.fl[i * 5 + 3] < 9) this.fl[i * 5 + 3] += dt;
    for (const t of this.thunder) {
      if (t.due < 0 || this.clock < t.due) continue;
      t.due = -1;
      this.stats.thunder++;
      this.boom(t.vol, t.n > 4 ? 3 : t.n > 1 ? 2 : 1);
    }
    this.stats.sites = sites.length;
    for (const s of sites) {
      let r = this.runs.find((q) => q.id === s.id);
      if (!r) { r = { id: s.id, fire: [`${s.id}/a`, `${s.id}/b`], powder: `${s.id}/p`, next: this.clock + this.rnd() * 2, seen: 0, left: 0, gap: 0, side: 1 }; this.runs.push(r); }
      r.seen = this.clock;
      if (this.clock >= r.next) {
        if (r.left <= 0) { // neue Salve eines der Schiffe
          const S = FAR_BATTLE.shots;
          r.left = S[0] + Math.floor(this.rnd() * (S[1] - S[0] + 1));
          r.side = this.rnd() < 0.5 ? -1 : 1;
          r.gap = this.rnd();
          this.stats.salvos++;
        }
        // die Schüsse einer Breitseite blitzen von vorn nach achtern auf
        const a = r.gap * Math.PI * 2, q = 0.35 + 0.65 * ((r.gap * 7.3) % 1), cx = s.x + Math.cos(a) * s.r * q, cz = s.z + Math.sin(a) * s.r * q, h = a * 1.7 + r.side, o = (r.left - 4) * 4.5;
        this.shot(cx + Math.cos(h) * o, 4.5, cz + Math.sin(h) * o, 0, 0, 0.8 + this.rnd() * 0.5);
        r.left--;
        const G = FAR_BATTLE.salvo;
        r.next = this.clock + (r.left > 0 ? 0.05 + this.rnd() * 0.06 : G[0] + this.rnd() * (G[1] - G[0]));
        if (r.left === 0) this.powder(cx, cz);
      }
      this.fires(s, r);
    }
    for (let i = this.runs.length - 1; i >= 0; i--) if (this.clock - this.runs[i].seen > 20) this.runs.splice(i, 1);
  }

  /** Pulverdampf einer Salve: mehrere weiche Ballen längs der Rümpfe, die zu einer flachen Bank verschmelzen und mit dem Wind ziehen – nie einzelne dichte Bälle */
  private powder(x: number, z: number) {
    this.smoke?.puff(x, 6, z, { n: 7, size: 15, grow: 46, life: 16, tone: 0.6, vy: 0.5, spread: 2.2, rise: 0.12, drag: 0.8, alpha: 0.29, wind: 0.9, jitter: 24, glow: 0.3, floor: 0 });
  }

  /** Brennende Schiffe: eine schwere und eine leichte Rauchfahne an zwei festen Stellen, vom Wind geneigt; dazwischen steht der Pulverdampf des Kampfes */
  private fires(s: FarSite, r: SiteRun) {
    const sm = this.smoke;
    if (!sm) return;
    for (let k = 0; k < 2; k++) {
      const a = (s.x * 0.013 + s.z * 0.007 + k * 2.4) % 6.28;
      sm.plume(r.fire[k], s.x + Math.cos(a) * s.r * 0.6, k ? 5 : 6, s.z + Math.sin(a) * s.r * 0.6, k ? 'schlacht' : 'brand', true);
    }
    sm.plume(r.powder, s.x, 7, s.z, 'dampf', true);
  }

  /** Blitze in die Punktwolke schreiben; `n` = nächster freier Platz */
  draw(n: number, camX: number, camZ: number, put: PutPoint): number {
    const f = this.fl;
    for (let i = 0; i < FAR_BATTLE.maxFlash; i++) {
      const t = f[i * 5 + 3];
      if (t >= FAR_BATTLE.flash) continue;
      const x = f[i * 5], z = f[i * 5 + 2], k = f[i * 5 + 4] * (1 - t / FAR_BATTLE.flash), d = Math.hypot(x - camX, z - camZ);
      // weißgelber Kern und orangefarbener Hof, der auf dem Dampf liegt
      n = put(n, x, f[i * 5 + 1] + 1, z, 3.6 * k, 2.5 * k, 1.1 * k, 9, 0.016, d);
      n = put(n, x, f[i * 5 + 1] + 3, z, 1.5 * k, 0.55 * k, 0.12 * k, 26, 0.042, d);
    }
    return n;
  }
}
