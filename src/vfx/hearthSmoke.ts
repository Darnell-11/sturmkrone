// Update 6.0 (1.4) – Rauch aus den Schornsteinen der Städte und Siedlungen.
//
// Jede Fahne ist geschlossen: die nächsten brennenden Schornsteine stoßen so dicht aus, dass die Ballen schon an der Mündung ineinanderliegen, die
// ferneren seltener und größer. Ein Umlauf über alle Schornsteine sucht laufend die nächsten Plätze (`HEARTH.near.n` + `HEARTH.far.n`); mehr als rund
// 600 kleine Ballen leben nie zugleich. Welche Herde brennen, hängt am Ort und an der Tageszeit: morgens und abends wird gekocht. Nichts Neues je
// Aufruf, kein eigenes Programm (Rauchballen aus `world/smoke.ts`).
import { Color } from 'three';
import type { PuffOpts, SmokeSystem } from '../world/smoke';

export const HEARTH = {
  /** nah: Plätze, Reichweite (m), Abstand zweier Ballen (s) */
  near: { n: 8, d: 150, every: 0.19 },
  /** fern: Plätze, Reichweite (m), Abstand zweier Ballen (s) */
  far: { n: 22, d: 420, every: 0.6 },
  /** Schornsteine, die je Schritt angesehen werden */
  scan: 48,
} as const;

interface Spot { readonly x: number; readonly y: number; readonly z: number }

/** fester Wert 0 … 1 je Schornstein */
export function hearthSeed(p: Spot): number { const v = Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453; return v - Math.floor(v); }
/** Anteil brennender Herde nach der Uhr (0 … 24) */
export function hearthShare(hour: number): number {
  const bump = (h: number, w: number) => Math.exp(-(((hour - h + 36) % 24 - 12) ** 2) / (2 * w * w));
  return Math.min(0.95, 0.42 + 0.45 * bump(7, 1.4) + 0.53 * bump(19, 2.2));
}

const SLOTS = HEARTH.near.n + HEARTH.far.n;
const slots = (): Slot[] => Array.from({ length: SLOTS }, () => ({ p: null, d: 0 }));
interface Slot { p: Spot | null; d: number }

export class HearthSmoke {
  /** brennende Plätze, nach Abstand geordnet */
  private cur = slots();
  /** Plätze des laufenden Umlaufs */
  private nxt = slots();
  private n = 0;
  private j = 0;
  private t = 0;
  private readonly tone = new Color();
  private readonly o = { n: 1, size: 0.5, grow: 3.4, life: 7.5, tone: this.tone, vx: 0, vy: 1.5, vz: 0, spread: 0.1, rise: 0.42, drag: 0.9, alpha: 0.5, glow: 0, wind: 0.72, jitter: 0.08 } satisfies PuffOpts;

  /** brennende Schornsteine in Reichweite */
  get lit(): number { let k = 0; for (const s of this.cur) if (s.p) k++; return k; }

  private pick(lists: readonly (readonly Spot[])[], k: number): Spot | null {
    for (const l of lists) { if (k < l.length) return l[k]; k -= l.length; }
    return null;
  }

  /** nach Abstand einsortieren; der fernste fällt heraus */
  private note(p: Spot, d: number) {
    const L = this.nxt;
    if (this.n >= SLOTS && d >= L[SLOTS - 1].d) return;
    let i = Math.min(this.n, SLOTS - 1);
    const s = L[i];
    for (; i > 0 && L[i - 1].d > d; i--) L[i] = L[i - 1];
    L[i] = s; s.p = p; s.d = d;
    if (this.n < SLOTS) this.n++;
  }

  /** je Logikschritt: alle Listen, Ort des Betrachters, Uhrzeit */
  update(dt: number, lists: readonly (readonly Spot[])[], px: number, pz: number, hour: number, smoke: Pick<SmokeSystem, 'puff'>) {
    let n = 0;
    for (const l of lists) n += l.length;
    if (!n && !this.cur[0].p) return;
    const share = hearthShare(hour);
    for (let g = Math.min(HEARTH.scan, n); g > 0; g--) {
      const p = this.pick(lists, this.j++);
      if (p && hearthSeed(p) <= share) { const d = Math.hypot(p.x - px, p.z - pz); if (d <= HEARTH.far.d) this.note(p, d); }
      if (this.j >= n) break;
    }
    if (this.j >= n) {
      // Umlauf fertig: Listen tauschen, die alte leeren
      const a = this.cur; this.cur = this.nxt; this.nxt = a;
      for (const s of a) s.p = null;
      this.n = 0; this.j = 0;
    }
    const t0 = this.t;
    this.t += dt;
    for (let i = 0; i < SLOTS; i++) {
      const p = this.cur[i].p;
      if (!p) break;
      const near = i < HEARTH.near.n && this.cur[i].d <= HEARTH.near.d, every = near ? HEARTH.near.every : HEARTH.far.every, s = hearthSeed(p);
      // eigener Takt je Schornstein, versetzt um seinen festen Wert
      if (Math.floor(this.t / every + s) === Math.floor(t0 / every + s)) continue;
      const o = this.o, c = (s * 7.31) % 1, soot = c > 0.84;
      // trockenes Holz raucht hell und warmgrau, jeder sechste Herd (Tran, nasses Holz) rußt
      if (soot) this.tone.setRGB(0.3, 0.27, 0.24); else this.tone.setRGB(1.02, 0.98, 0.93).multiplyScalar(0.82 + 0.3 * c);
      o.size = near ? 0.4 : 0.8; o.grow = (near ? 3.4 : 5) * (0.8 + 0.5 * c); o.life = 6 + 3 * c; o.alpha = soot ? 0.46 : 0.42;
      smoke.puff(p.x, p.y, p.z, o);
    }
  }
}
