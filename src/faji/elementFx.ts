// Einschlag einer Kraft: Bilderfolgen, Bodenwellen und Funken je Element. Die Formensprache selbst (fünf Signaturen) steht in `vfx/elementVfx.ts`;
// hier kommen Bodenspuren, Teilchen, Rauch, Brocken und die Wucht (Kamera, Trefferpause) dazu.
import { Color, Vector3, type Scene } from 'three';
import type { CombatFx } from '../combat/fx';
import type { CataclysmFx } from '../combat/cataclysmFx';
import { ELEMENT_COLORS, type Element } from '../data/skills';
import { q } from '../render/geoCache';
import type { ParticleSystem } from '../world/particles';
import type { SmokeSystem } from '../world/smoke';
import { elementImpact, setBladePool } from '../vfx/elementVfx';

/** Rauch der Welt (setzt die Seewelt) */
let worldSmoke: SmokeSystem | null = null;
export function setElementSmoke(s: SmokeSystem | null) { worldSmoke = s; }

/** Effekt-Pool der Welt (`CataclysmFx`, Instanz-Netze): feste Brocken der Einschläge (Eissplitter, Felsen) */
let worldPool: CataclysmFx | null = null;
export function setElementPool(p: CataclysmFx | null) { worldPool = p; setBladePool(p); }

const ICE_COL = new Color(0.75, 1.4, 1.8);
const STONE_COL = new Color('#7A6448');
const PC = new Color();
const AT = new Vector3();
const HSL = { h: 0, s: 0, l: 0 };
const VIVID = new Color();
/** Elementfarbe mit voller Sättigung (helle Effekte behalten ihren Farbton); wiederverwendeter Wert – Empfänger kopieren ihn */
function vivid(el: Element, k: number): Color {
  const c = VIVID.set(ELEMENT_COLORS[el]);
  c.getHSL(HSL);
  if (HSL.s > 0.15) c.setHSL(HSL.h, Math.min(1, HSL.s * 1.2 + 0.15), Math.min(0.5, HSL.l));
  return c.multiplyScalar(k);
}
/** Punkt p um dy angehoben – in einen wiederverwendeten Vektor (Empfänger kopieren die Werte) */
function at(p: Vector3, dy: number) { return AT.set(p.x, p.y + dy, p.z); }

export class ElementFx {
  /** Einschläge insgesamt und davon ohne Bilderfolge, weil der Atlas noch lud (Prüfungen) */
  readonly stats = { impacts: 0, bare: 0 };

  /** `sea` gesetzt: Kräfte auf See – Bodenwellen laufen auf dem Wasser, keine Bodenspuren */
  constructor(private scene: Scene, private fx: CombatFx, private particles: ParticleSystem, private hooks: { shake(a: number): void; hitstop(t: number): void; speedlines(s: number): void }, private sea: ((x: number, z: number) => number) | null = null) {}

  private smoke(p: Vector3, opts: Parameters<SmokeSystem['puff']>[3]) {
    if (worldSmoke && worldSmoke.mesh.parent === this.scene) worldSmoke.puff(p.x, p.y, p.z, opts);
  }

  private sparks(p: Vector3, el: Element, n: number, speed: number, up: number, gravity = 6, life = 0.9) {
    this.particles.emit(n, p.x, p.y, p.z, { speed, up, life, color: vivid(el, 1.9), gravity, spread: 0.6 });
  }

  /** `k` = Wucht: 0,4 bei einem einzelnen Treffer, bis 2,5 bei Ultimates */
  impact(p: Vector3, el: Element, k: number) {
    const s = q(Math.max(0.4, k), 0.25), gy = this.sea ? this.sea(p.x, p.z) : p.y;
    this.stats.impacts++;
    if (!this.sea) this.traces(p, el, s);
    if (!elementImpact(el, p.x, p.y, p.z, gy, s)) this.stats.bare++;
    this.bits(p, el, s);
    // Wucht: Kamera, Trefferpause, Speedlines – je stärker die Fähigkeit, desto mehr
    if (k >= 1) this.hooks.shake(Math.min(1, 0.2 + k * 0.25));
    if (k >= 1.6) { this.hooks.hitstop(0.06 + k * 0.03); this.hooks.speedlines(Math.min(1, k * 0.4)); }
  }

  /** Spuren am Boden und Hitzeflimmern */
  private traces(p: Vector3, el: Element, s: number) {
    switch (el) {
      case 'feuer': this.fx.burn(p, 2.6 * s); this.fx.heat(p, 3.5 * s, 0.9, 1.6); if (s > 1) this.fx.crack(p, 3 * s); break;
      case 'meteor': this.fx.burn(p, 4 * s); this.fx.heat(p, 5 * s, 1, 2.2); this.fx.crack(p, 5 * s); break;
      case 'blitz': this.fx.burn(p, 1.6 * s); this.fx.heat(p, 2 * s, 0.5, 0.5); break;
      case 'eis': this.fx.frost(p, 3.4 * s); break;
      case 'gift': this.fx.burn(p, 2.4 * s, '#9cff7a'); break;
      case 'koerper': this.fx.heat(p, 2.5 * s, 0.35, 0.5); this.fx.crack(p, 3.5 * s); break;
      case 'erde': this.fx.crack(p, 3.5 * s); break;
      default: break;
    }
  }

  /** Funken, Rauch und feste Brocken */
  private bits(p: Vector3, el: Element, s: number) {
    const rnd = Math.random, pool = worldPool && worldPool.group.parent === this.scene ? worldPool : null;
    switch (el) {
      case 'feuer':
        this.sparks(at(p, 0.5), 'feuer', Math.round(18 * s), 3 * s, 7, -3, 1.2);
        this.smoke(at(p, 1), { n: Math.round(2 + s * 1.5), size: 0.8 * s, grow: 4 * s, life: 2.5, tone: 0.2, vy: 2.5, spread: 0.8, rise: 1.2, alpha: 0.6, glow: 0.9 });
        break;
      case 'meteor':
        this.smoke(at(p, 1.2), { n: Math.round(3 + s * 2), size: 1.4 * s, grow: 7 * s, life: 4, tone: 0.18, vy: 4, spread: 2, rise: 1.4, alpha: 0.7, glow: 1 });
        this.sparks(at(p, 0.6), 'meteor', Math.round(40 * s), 7 * s, 9, 8, 1.3);
        break;
      case 'eis':
        if (pool) {
          const b = pool.brush, n = Math.round(5 + s * 4);
          for (let i = 0; i < n; i++) {
            // Splitter bricht schräg aus dem Boden, steht und zerfällt
            const a = (i / n) * Math.PI * 2 + rnd() * 0.4, d = (0.5 + rnd() * 1.4) * s, h = (0.9 + rnd() * 1.7) * s;
            b.reset().at(p.x + Math.cos(a) * d, p.y - h * 0.15, p.z + Math.sin(a) * d).rot(Math.PI / 2 - a, 0.35 + rnd() * 0.35, 0).size(0.4 * s, h * 0.15, 0.4 * s, 0.4 * s, h, 0.4 * s).span(1.1 + rnd() * 0.4).col(ICE_COL, 1).fade(0.02, 0.25);
            pool.emit('shard');
          }
        }
        this.sparks(at(p, 0.6), 'eis', Math.round(20 * s), 3.5 * s, 4, 4);
        this.smoke(at(p, 0.4), { n: Math.round(2 + s * 2), size: 1 * s, grow: 4.5 * s, life: 2, tone: 1.1, spread: 1.2, rise: 0.1, alpha: 0.4 });
        break;
      case 'blitz': this.sparks(at(p, 0.5), 'blitz', Math.round(24 * s), 8 * s, 4, 10, 0.4); break;
      case 'erde':
        if (pool) {
          const b = pool.brush;
          for (let i = 0; i < Math.round(4 + s * 3); i++) {
            // Fels schießt hoch und fällt zurück
            const a = rnd() * Math.PI * 2, d = (0.8 + rnd() * 1.8) * s, r = (0.3 + rnd() * 0.4) * s;
            b.reset().at(p.x + Math.cos(a) * d, p.y - r * 0.4, p.z + Math.sin(a) * d).rot(rnd() * 6, rnd() * 6, rnd() * 6).spin(rnd() * 3, rnd() * 3).vel(Math.cos(a) * 1.4, Math.sqrt(64 * r), Math.sin(a) * 1.4).size(r, r * 1.6, r).span(1.4).col(STONE_COL, 1).fade(0.02, 0.15);
            b.grav = 20; b.ease = 0;
            pool.emit('rock');
          }
        }
        this.sparks(at(p, 0.3), 'erde', Math.round(14 * s), 4 * s, 6, 14);
        break;
      case 'sturm':
        this.smoke(at(p, 0.5), { n: Math.round(2 + s), size: 0.6 * s, grow: 3.5 * s, life: 1.2, tone: 1, vx: 0, vy: 3, spread: 3, rise: 1, alpha: 0.3 });
        this.sparks(at(p, 1), 'sturm', Math.round(16 * s), 6 * s, 3, 1, 0.8);
        break;
      case 'schatten': case 'schwerkraft':
        this.smoke(at(p, 0.8), { n: Math.round(2 + s * 2), size: 0.8 * s, grow: 4 * s, life: 1.8, tone: PC.setRGB(0.3, 0.18, 0.42), spread: 1.4, rise: 0.4, alpha: 0.6, glow: 0.3 });
        this.sparks(at(p, 0.8), el, Math.round(10 * s), 3 * s, 3, -1, 0.9);
        break;
      case 'licht': this.sparks(at(p, 0.4), 'licht', Math.round(22 * s), 1.8 * s, 5, -1.5, 1.5); break;
      case 'geist': this.sparks(at(p, 0.6), 'geist', Math.round(18 * s), 2.5 * s, 5, -1, 1.4); break;
      case 'gift':
        this.smoke(at(p, 0.6), { n: Math.round(3 + s * 2), size: 1 * s, grow: 4.5 * s, life: 3, tone: PC.setRGB(0.5, 0.9, 0.3), spread: 1.6, rise: 0.15, alpha: 0.5, glow: 0.2 });
        this.sparks(at(p, 0.3), 'gift', Math.round(12 * s), 1.4 * s, 3, -0.6, 1.3);
        break;
      case 'koerper': this.sparks(at(p, 0.5), 'koerper', Math.round(18 * s), 6 * s, 4); break;
      case 'klinge': this.sparks(at(p, 1), 'klinge', Math.round(14 * s), 7 * s, 3, 9, 0.4); break;
      case 'flut': break; // Tropfen kommen aus der Wassersäule
    }
  }
}
