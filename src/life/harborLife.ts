/**
 * 6.0 – Leben in jedem freundlichen Hafen: ruht Ankerglück (`lifePause`, weiter als 400 m vor seiner Küste), arbeiten seine Fill-Bewohner im
 * nächsten Hafen weiter. Keine neue Figur, kein neuer Speicher, keine neuen Shader; der Bauplan entsteht einmal je Steg aus den Bauten der Insel
 * (`harborBlueprint.ts`, in Teilschritten) und läuft durch dieselbe Engine (`IslandLife`). Gesetzt und gelöst wird außerhalb der
 * Figuren-Sichtweite: niemand erscheint oder verschwindet vor den Augen des Spielers.
 */
import type { CharacterAssets } from '../entities/character/assets';
import type { IslandGround } from '../world/islandGround';
import { harborPlanSteps, type HarborPlan, type HarborProp } from './harborBlueprint';
import { harborScene } from './harborScene';
import { IslandLife } from './islandLife';
import type { Porters } from './porters';
import type { TownFolk } from './townFolk';

export const HARBOR_LIFE = {
  /** ab hier wird geplant (m zur Hafenmitte), Rechenzeit je Schritt (ms) unterwegs und nah */
  plan: 900, ms: 1.1, near: 240, msNear: 4,
  /** Aufstellen (mindestens, sonst Figuren-Sichtweite + Zugabe), Lösen erst weiter weg (Hysterese) */
  set: 240, extra: 70, keep: 80,
  /** Baupläne im Speicher, Prüftakt (s), Ruhe nach einem Kampf (s) */
  cache: 8, every: 0.5, alarm: 25,
} as const;

export interface HarborSlot { id: string; x: number; z: number; piers: readonly { ax: number; az: number; bx: number; bz: number; hw: number; y: number }[] }
export interface HarborLifeHost {
  assets: CharacterAssets;
  ground: IslandGround;
  /** Häfen, in denen Leute leben dürfen (fest, beim Start) */
  slots: readonly HarborSlot[];
  /** Bauten der Insel, sobald sie steht (sonst null) */
  props(id: string): readonly HarborProp[] | null;
  blockers(id: string): readonly { x: number; z: number; r: number; hw?: number; hd?: number; yaw?: number }[];
  /** herrscht dort gerade Frieden (keine Belagerung, kein Außenposten, kein Raid)? */
  calm(id: string): boolean;
  /** Feinde im Umkreis der Hafenmitte? */
  foes(x: number, z: number, r: number): boolean;
  /** Standplätze der Leute (Weltkoordinaten): dort ist das Gras platt getreten; leer = Hafen verlassen */
  tread?(spots: readonly { x: number; z: number; r: number }[]): void;
}

interface Site { key: string; slot: HarborSlot; pier: number; x: number; z: number }
interface Plan { site: Site; it: Generator<void, HarborPlan | null> | null; plan: HarborPlan | null; life: IslandLife | null; done: boolean; used: number }

export class HarborLife {
  private readonly sites: Site[] = [];
  private readonly plans = new Map<string, Plan>();
  private cur: Plan | null = null;
  private at: Plan | null = null;
  private t = 0;
  private alarmT = 0;
  private clock = 0;
  readonly stats = { plans: 0, planMs: 0, worst: 0, adopts: 0, releases: 0 };

  constructor(private host: HarborLifeHost) {
    for (const slot of host.slots) slot.piers.forEach((p, i) => {
      const a = Math.hypot(p.ax - slot.x, p.az - slot.z) < Math.hypot(p.bx - slot.x, p.bz - slot.z);
      this.sites.push({ key: `${slot.id}#${i}`, slot, pier: i, x: a ? p.ax : p.bx, z: a ? p.az : p.bz });
    });
  }

  /** Insel, auf der gerade Leute sind (null = keine) */
  get island(): string | null { return this.at?.site.slot.id ?? null; }
  get life(): IslandLife | null { return this.at?.life ?? null; }
  get porters(): Porters | null { return this.at?.life?.porters ?? null; }
  /** Lage des belebten Hafens (Prüfungen) */
  get site() { return this.at ? { key: this.at.site.key, x: this.at.site.x, z: this.at.site.z } : null; }

  /** Leute zurückgeben (Ankerglück erwacht, Raid, Titelbild) */
  release() {
    if (!this.at) return;
    this.at.life!.release();
    this.at = null;
    this.host.tread?.([]);
    this.stats.releases++;
  }

  private nearest(x: number, z: number): { s: Site; d: number } | null {
    let s: Site | null = null, d: number = HARBOR_LIFE.plan;
    for (const q of this.sites) { const e = Math.hypot(q.x - x, q.z - z); if (e < d) { d = e; s = q; } }
    return s ? { s, d } : null;
  }

  private planFor(s: Site): Plan {
    let p = this.plans.get(s.key);
    if (!p) {
      p = { site: s, it: null, plan: null, life: null, done: false, used: 0 };
      this.plans.set(s.key, p);
      if (this.plans.size > HARBOR_LIFE.cache) {
        let old: Plan | null = null;
        for (const q of this.plans.values()) if (q !== p && q !== this.at && (!old || q.used < old.used)) old = q;
        if (old) this.plans.delete(old.site.key);
      }
    }
    p.used = this.clock;
    return p;
  }

  /** Teilschritte des Bauplans */
  private work(p: Plan, ms: number) {
    const h = this.host, S = p.site.slot, t0 = performance.now();
    if (!p.it && !p.plan) {
      const props = h.props(S.id);
      if (!props) return;
      p.it = harborPlanSteps(harborScene(S, props, S.piers[p.site.pier], h.blockers(S.id), h.ground));
    }
    while (p.it && performance.now() - t0 < ms) {
      const r = p.it.next();
      if (r.done) { p.it = null; p.plan = r.value; if (!p.plan) p.done = true; this.stats.plans++; return; }
    }
    if (p.plan && !p.life && !p.it) {
      p.life = new IslandLife(p.plan.bp, S.x, S.z, { assets: h.assets, ground: h.ground, add: () => {}, outline: false });
      p.life.porch = true;
      p.done = true;
    }
    const used = performance.now() - t0;
    this.stats.planMs += used;
    if (used > this.stats.worst) this.stats.worst = used;
  }

  /**
   * Ein Logikschritt. `free` = Ankerglück ruht und niemand sonst braucht die Leute; `share` = Anteil der Leute je Grafikstufe (0 … 1)
   */
  update(dt: number, x: number, z: number, free: boolean, pool: readonly { f: TownFolk; role: string }[], dist: number, share: number, hour: number, weather: string, fury: number) {
    this.clock += dt;
    if (!free) { this.release(); return; }
    this.t -= dt;
    const set = Math.max(HARBOR_LIFE.set, dist + HARBOR_LIFE.extra);
    if (this.t <= 0) {
      this.t = HARBOR_LIFE.every;
      const n = this.nearest(x, z);
      this.cur = n && this.host.calm(n.s.slot.id) ? this.planFor(n.s) : null;
      if (this.at) {
        const a = this.at.site, d = Math.hypot(a.x - x, a.z - z);
        // näherer Hafen: erst wechseln, wenn der alte außer Sicht ist
        if (!this.host.calm(a.slot.id) || d > set + HARBOR_LIFE.keep || (this.cur && this.cur !== this.at && d > dist + 25)) this.release();
      }
      if (this.at) {
        const a = this.at.site;
        if (this.host.foes(a.x, a.z, 42)) this.alarmT = HARBOR_LIFE.alarm; else this.alarmT -= HARBOR_LIFE.every;
        this.at.life!.alarm = this.alarmT > 0;
      }
    }
    const c = this.cur;
    if (!c || this.at) return;
    const d = Math.hypot(c.site.x - x, c.site.z - z);
    if (!c.done) this.work(c, d < HARBOR_LIFE.near ? HARBOR_LIFE.msNear : HARBOR_LIFE.ms);
    if (c.done && c.life && d < set) {
      this.alarmT = 0;
      c.life.adopt(pool, hour, weather, fury, Math.max(6, Math.round(c.life.roster.length * share)));
      this.at = c;
      this.stats.adopts++;
      const S = c.site.slot, spots: { x: number; z: number; r: number }[] = [];
      for (const z of c.plan!.bp.fillPopulation.zones) if (z.kind === 'talk' || z.kind === 'stand') for (const p of z.spots) spots.push({ x: S.x + p[0], z: S.z + p[1], r: z.kind === 'talk' ? 2.1 : 1.2 });
      this.host.tread?.(spots);
    }
  }
}
