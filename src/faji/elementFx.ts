import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Object3D,
  type Scene,
} from 'three';
import type { CombatFx } from '../combat/fx';
import type { CataclysmFx } from '../combat/cataclysmFx';
import { ELEMENT_COLORS, type Element } from '../data/skills';
import { toon } from '../render/toon';
import { disposeObject } from '../render/dispose';
import { q, sharedGeo } from '../render/geoCache';
import type { ParticleSystem } from '../world/particles';
import type { SmokeSystem } from '../world/smoke';
import { keepIf } from '../core/arrays';

/** Rauch der Welt (setzt die Seewelt); in der Skillbaum-Vorschau gibt es keinen */
let worldSmoke: SmokeSystem | null = null;
export function setElementSmoke(s: SmokeSystem | null) { worldSmoke = s; }

/**
 * 4.93A-Fix: Effekt-Pool der Welt (`CataclysmFx`, Instanz-Netze). Hängt er in derselben Szene, zeichnet `impact` alle Formen (Flammenzungen,
 * Eissplitter, Blitzsäulen, Felsen, Böenringe, Leere, Lichtsäule, Blasen, Flutsäule, Kuppel, Klingenstern) über ihn: keine eigenen Netze,
 * Geometrien oder Materialien je Einschlag mehr. Ohne Pool (Skillbaum-Vorschau ohne geliehene Pools) bleibt die alte Form.
 */
let worldPool: CataclysmFx | null = null;
export function setElementPool(p: CataclysmFx | null) { worldPool = p; }

// wiederverwendete Werte des gepoolten Wegs (ohne Speicheranforderung je Einschlag)
const GROUND = new Vector3();
const FIRE_CORE = new Color(2.2, 1.5, 0.35);
const ICE_COL = new Color(0.75, 1.4, 1.8);
const STONE_COL = new Color('#7A6448');
const PC = new Color();
const PC2 = new Color();

interface Live { obj: Object3D; t: number; max: number; step(k: number, o: Object3D): void }

/** Elementfarbe mit voller Sättigung – helle Effekte sollen ihren Farbton behalten statt weiß auszubrennen */
const HSL = { h: 0, s: 0, l: 0 };
const VIVID = new Color();
/** Achtung: liefert einen wiederverwendeten Farbwert – Empfänger kopieren ihn (Materialien, Partikel) */
function vivid(el: Element, k: number): Color {
  const c = VIVID.set(ELEMENT_COLORS[el]);
  c.getHSL(HSL);
  if (HSL.s > 0.15) c.setHSL(HSL.h, Math.min(1, HSL.s * 1.2 + 0.15), Math.min(0.5, HSL.l));
  return c.multiplyScalar(k);
}
const glowMat = (el: Element, k = 2.6, opacity = 1) => new MeshBasicMaterial({ color: vivid(el, k * 0.7), transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
/** Deckende Farbschicht (nicht additiv) – gibt Flammen, Gift und Schatten Körper auf hellem Grund */
const bodyMat = (el: Element, opacity = 0.85) => new MeshBasicMaterial({ color: vivid(el, 1.15), transparent: true, opacity, depthWrite: false, side: DoubleSide });

/** Gezackter Blitz als Band */
function jagged(a: Vector3, b: Vector3, color: Color, width: number): Mesh {
  const g = zigzagGeometry(a, b, 10, 1.6, 0.8, 1.6, width, AX_X, AX_Z);
  return new Mesh(g, new MeshBasicMaterial({ color: TMP_COL.copy(color).multiplyScalar(4), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
}

// Wiederverwendete Rechenobjekte: Effekte entstehen ohne Wegwerf-Vektoren
const AX_X = new Vector3(1, 0, 0), AX_Z = new Vector3(0, 0, 1);
const ZP = Array.from({ length: 12 }, () => new Vector3());
const ZA = new Vector3(), ZB = new Vector3(), ZS = new Vector3();
const TMP_COL = new Color();
const VOID_COL = new Color(0.05, 0.0, 0.1);
const FLOOD_COL = new Color(0.7, 1.1, 1.6);
const AT = new Vector3(), AT2 = new Vector3();

/**
 * Zickzack-Band von a nach b (n Abschnitte, zufällig versetzt um jx/jy/jz), als zwei gekreuzte Streifen.
 * Streifen 1 steht quer zu crossA, Streifen 2 quer zu crossB (crossB = null: senkrecht nach oben).
 * Schreibt direkt in das Puffer-Array – ohne Zwischenobjekte.
 */
export function zigzagGeometry(a: Vector3, b: Vector3, n: number, jx: number, jy: number, jz: number, width: number, crossA: Vector3, crossB: Vector3 | null): BufferGeometry {
  const pts = ZP;
  pts[0].copy(a);
  for (let i = 1; i < n; i++) {
    const p = pts[i].copy(a).lerp(b, i / n);
    p.x += (Math.random() - 0.5) * jx; p.y += (Math.random() - 0.5) * jy; p.z += (Math.random() - 0.5) * jz;
  }
  pts[n].copy(b);
  const out = new Float32Array(n * 2 * 6 * 3);
  let o = 0;
  const put = (v: Vector3) => { out[o++] = v.x; out[o++] = v.y; out[o++] = v.z; };
  for (let i = 0; i < n; i++) {
    const p0 = pts[i], p1 = pts[i + 1];
    for (let k = 0; k < 2; k++) {
      const cross = k === 0 ? crossA : crossB;
      const off = cross ? ZS.subVectors(p1, p0).cross(cross).normalize().multiplyScalar(width) : ZS.set(0, width, 0);
      put(ZA.copy(p0).sub(off)); put(ZA.copy(p0).add(off)); put(ZB.copy(p1).sub(off));
      put(ZA.copy(p0).add(off)); put(ZB.copy(p1).add(off)); put(ZB.copy(p1).sub(off));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(out, 3));
  return g;
}

/** Punkt p um dy angehoben – in einen wiederverwendeten Vektor (Empfänger kopieren die Werte) */
function at(p: Vector3, dy: number) { return AT.set(p.x, p.y + dy, p.z); }

/**
 * Eigene Effektsprache je Element (Form, Farbe, Bewegung) – zusätzlich zu Partikeln und Druckwelle.
 * k = Wucht: 0,4 bei einem einzelnen Treffer, bis 2,5 bei Ultimates.
 */
export class ElementFx {
  private live: Live[] = [];

  constructor(private scene: Scene, private fx: CombatFx, private particles: ParticleSystem, private hooks: { shake(a: number): void; hitstop(t: number): void; speedlines(s: number): void }) {}

  private add(obj: Object3D, max: number, step: Live['step']) {
    this.scene.add(obj);
    this.live.push({ obj, t: 0, max, step });
    step(0, obj);
  }

  private smoke(p: Vector3, opts: Parameters<SmokeSystem['puff']>[3]) {
    if (worldSmoke && worldSmoke.mesh.parent === this.scene) worldSmoke.puff(p.x, p.y, p.z, opts);
  }

  private sparks(p: Vector3, el: Element, n: number, speed: number, up: number, gravity = 6, life = 0.9) {
    this.particles.emit(n, p.x, p.y, p.z, { speed, up, life, color: vivid(el, 1.9), gravity, spread: 0.6 });
  }

  impact(p: Vector3, el: Element, k: number) {
    // Wucht auf ein Raster: Effekte gleicher Stärke teilen sich ihre Netze
    const s = q(Math.max(0.4, k), 0.25);
    const ground = GROUND.copy(p);
    const c = PC2.set(ELEMENT_COLORS[el]);
    // Spuren am Boden und Hitzeflimmern je Element (zweite Stufe des Einschlags)
    switch (el) {
      case 'feuer': this.fx.burn(ground, 2.6 * s); this.fx.heat(ground, 3.5 * s, 0.9, 1.6); break;
      case 'meteor': this.fx.burn(ground, 4 * s); this.fx.heat(ground, 5 * s, 1, 2.2); break;
      case 'blitz': this.fx.burn(ground, 1.6 * s); this.fx.heat(ground, 2 * s, 0.5, 0.5); break;
      case 'eis': this.fx.frost(ground, 3.4 * s); break;
      case 'gift': this.fx.burn(ground, 2.4 * s, '#9cff7a'); break;
      case 'licht': case 'geist': this.fx.sigil(ground, 3.2 * s, el === 'licht' ? '#FFE9A0' : '#FFD166', 1.4); break;
      case 'schatten': case 'schwerkraft': this.fx.sigil(ground, 3 * s, '#B07CFF', 1.4); break;
      case 'koerper': this.fx.heat(ground, 2.5 * s, 0.35, 0.5); break;
      default: break;
    }
    // 4.93A-Fix: Formen über den Effekt-Pool der Welt (Instanz-Netze) – dann ist der alte Netz-Weg unten nicht nötig
    if (worldPool && worldPool.group.parent === this.scene) {
      this.pooledShapes(worldPool, p, el, s, ground);
      if (k >= 1) this.hooks.shake(Math.min(1, 0.2 + k * 0.25));
      if (k >= 1.6) { this.hooks.hitstop(0.06 + k * 0.03); this.hooks.speedlines(Math.min(1, k * 0.4)); }
      return;
    }
    switch (el) {
      case 'feuer': {
        for (let i = 0; i < Math.round(4 + s * 3); i++) {
          const a = Math.random() * Math.PI * 2, d = Math.random() * 1.2 * s;
          const h = q((1.2 + Math.random() * 1.6) * s, 0.3);
          // Flammenzunge: tieforange Hülle + heißer gelber Kern
          const flame = new Mesh(sharedGeo(`flame:${s}:${h}`, () => new ConeGeometry(0.38 * s, h, 7, 1, true)), bodyMat('feuer', 0.8));
          const core = new Mesh(sharedGeo(`flameCore:${s}:${h}`, () => new ConeGeometry(0.2 * s, h * 0.7, 6, 1, true)), new MeshBasicMaterial({ color: new Color(2.2, 1.5, 0.35), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
          core.position.y = -h * 0.12;
          flame.add(core);
          flame.position.set(p.x + Math.cos(a) * d, p.y + h / 2, p.z + Math.sin(a) * d);
          this.add(flame, 0.55 + Math.random() * 0.3, (t, o) => {
            o.scale.set(1 - t * 0.6, 0.3 + Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) * (1 - t * 0.5), 1 - t * 0.6);
            o.rotation.y += 0.15;
            ((o as Mesh).material as MeshBasicMaterial).opacity = 0.8 * (1 - t);
            ((core as Mesh).material as MeshBasicMaterial).opacity = 1 - t;
            o.position.y += 0.02;
          });
        }
        this.sparks(at(p, 0.5), 'feuer', Math.round(18 * s), 3 * s, 7, -3, 1.2);
        this.smoke(at(p, 1), { n: Math.round(2 + s * 2), size: 0.8 * s, grow: 4 * s, life: 2.5, tone: 0.2, vy: 2.5, spread: 0.8, rise: 1.2, alpha: 0.6, glow: 0.9 });
        if (s > 1) this.fx.crack(ground, 3 * s);
        break;
      }
      case 'eis': {
        for (let i = 0; i < Math.round(5 + s * 4); i++) {
          const a = (i / (5 + s * 4)) * Math.PI * 2 + Math.random() * 0.4, d = (0.6 + Math.random() * 1.6) * s;
          // Höhe gerundet: wenige gemeinsame Netze statt eines neuen je Splitter (sonst wächst der Speicher bei jedem Eistreffer)
          const h = q((1 + Math.random() * 1.8) * s, 0.3);
          const shard = new Mesh(sharedGeo(`shard:${s}:${h}`, () => new ConeGeometry(0.3 * s, h, 5)), new MeshBasicMaterial({ color: new Color(0.75, 1.4, 1.8) }));
          shard.position.set(p.x + Math.cos(a) * d, p.y, p.z + Math.sin(a) * d);
          shard.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5);
          const y0 = p.y - h * 0.5;
          this.add(shard, 1.3, (t, o) => { o.position.y = y0 + Math.min(1, t * 10) * h * 0.55 - Math.max(0, t - 0.75) * h * 2; });
        }
        this.sparks(at(p, 0.6), 'eis', Math.round(20 * s), 3.5 * s, 4, 4);
        this.smoke(at(p, 0.4), { n: Math.round(2 + s * 2), size: 1 * s, grow: 4.5 * s, life: 2, tone: 1.1, spread: 1.2, rise: 0.1, alpha: 0.45 });
        this.fx.shockwave(ground, 2.5 * s, '#CFF6FF');
        break;
      }
      case 'blitz': {
        for (let i = 0; i < Math.round(1 + s * 1.5); i++) {
          const ox = (Math.random() - 0.5) * 2 * s, oz = (Math.random() - 0.5) * 2 * s;
          const bolt = jagged(AT.set(p.x + ox, p.y + 22, p.z + oz), AT2.set(p.x + ox * 0.3, p.y, p.z + oz * 0.3), c, 0.12 + 0.06 * s);
          this.add(bolt, 0.22, (t, o) => { ((o as Mesh).material as MeshBasicMaterial).opacity = t < 0.5 ? 1 : (1 - t) * 2; });
        }
        const flash = new Mesh(sharedGeo(`flash:${s}`, () => new SphereGeometry(1.4 * s, 12, 10)), glowMat('blitz', 4));
        flash.position.copy(p).setY(p.y + 0.8);
        this.add(flash, 0.18, (t, o) => { o.scale.setScalar(0.4 + t * 1.4); ((o as Mesh).material as MeshBasicMaterial).opacity = 1 - t; });
        this.sparks(at(p, 0.5), 'blitz', Math.round(24 * s), 8 * s, 4, 10, 0.4);
        this.fx.shockwave(ground, 2 * s, '#F8F8B0');
        break;
      }
      case 'erde': {
        const stone = toon({ color: '#7A6448', flatShading: true });
        for (let i = 0; i < Math.round(4 + s * 3); i++) {
          const a = Math.random() * Math.PI * 2, d = (0.8 + Math.random() * 1.8) * s;
          const r = q((0.35 + Math.random() * 0.45) * s, 0.1);
          const rock = new Mesh(sharedGeo(`rock:${r}`, () => new DodecahedronGeometry(r, 0)), stone);
          const y0 = p.y - r;
          rock.position.set(p.x + Math.cos(a) * d, y0, p.z + Math.sin(a) * d);
          rock.rotation.set(Math.random(), Math.random(), Math.random());
          rock.scale.y = 1.6;
          this.add(rock, 1.4, (t, o) => { o.position.y = y0 + Math.min(1, t * 9) * r * 1.6 - Math.max(0, t - 0.8) * r * 4; });
        }
        this.fx.crack(ground, 3.5 * s);
        this.smoke(at(p, 0.5), { n: Math.round(3 + s * 2), size: 1 * s, grow: 5 * s, life: 2.2, tone: new Color(0.62, 0.52, 0.38), vy: 1, spread: 2, rise: 0.2, alpha: 0.6 });
        this.sparks(at(p, 0.3), 'erde', Math.round(14 * s), 4 * s, 6, 14);
        break;
      }
      case 'sturm': {
        for (let i = 0; i < 3; i++) {
          const ring = new Mesh(sharedGeo(`gust:${s}`, () => new TorusGeometry(1.2 * s, 0.08 * s, 6, 32)), glowMat('sturm', 2.2));
          ring.rotation.x = Math.PI / 2;
          ring.position.copy(p);
          const delay = i * 0.12;
          this.add(ring, 0.9, (t, o) => { const q = Math.max(0, t - delay); o.position.y = p.y + q * 5 * s; o.scale.setScalar(0.4 + q * 1.6); o.rotation.z += 0.3; ((o as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * (q > 0 ? 1 : 0); });
        }
        this.smoke(at(p, 0.5), { n: Math.round(2 + s), size: 0.6 * s, grow: 3.5 * s, life: 1.2, tone: 1, vx: 0, vy: 3, spread: 3, rise: 1, alpha: 0.35 });
        this.sparks(at(p, 1), 'sturm', Math.round(16 * s), 6 * s, 3, 1, 0.8);
        break;
      }
      case 'schatten': case 'schwerkraft': {
        const core = new Mesh(sharedGeo(`void:${s}`, () => new SphereGeometry(0.8 * s, 16, 12)), new MeshBasicMaterial({ color: VOID_COL }));
        core.position.copy(p).setY(p.y + 1);
        this.add(core, 0.7, (t, o) => { o.scale.setScalar(t < 0.6 ? 0.3 + t * 1.6 : (1 - t) * 3.2); });
        const ring = new Mesh(sharedGeo('ring85', () => new RingGeometry(0.85, 1, 48)), glowMat(el, 2.8));
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(ground).setY(ground.y + 0.1);
        // nach innen stürzender Ring (Sog)
        this.add(ring, 0.6, (t, o) => { o.scale.setScalar((1 - t) * 4 * s + 0.2); ((o as Mesh).material as MeshBasicMaterial).opacity = 0.4 + t * 0.6; });
        this.smoke(at(p, 0.8), { n: Math.round(3 + s * 2), size: 0.8 * s, grow: 4 * s, life: 1.8, tone: new Color(0.3, 0.18, 0.42), spread: 1.4, rise: 0.4, alpha: 0.7, glow: 0.3 });
        break;
      }
      case 'licht': case 'geist': {
        const pillar = new Mesh(sharedGeo(`pillar:${s}`, () => new CylinderGeometry(0.9 * s, 1.1 * s, 26, 16, 1, true)), glowMat(el, 3, 0.9));
        pillar.position.copy(p).setY(p.y + 13);
        this.add(pillar, 0.6, (t, o) => { o.scale.set(Math.max(0.05, 1 - t) * (t < 0.15 ? t / 0.15 : 1), 1, Math.max(0.05, 1 - t) * (t < 0.15 ? t / 0.15 : 1)); ((o as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * 0.9; });
        for (let i = 0; i < 2; i++) {
          const ring = new Mesh(sharedGeo('ring90', () => new RingGeometry(0.9, 1, 48)), glowMat(el, 3));
          ring.rotation.x = -Math.PI / 2;
          ring.position.copy(ground).setY(ground.y + 0.1 + i * 0.6);
          this.add(ring, 0.7, (t, o) => { o.scale.setScalar(0.5 + t * 4 * s); o.position.y += 0.03; ((o as Mesh).material as MeshBasicMaterial).opacity = 1 - t; });
        }
        this.sparks(at(p, 1.5), el, Math.round(24 * s), 2.5 * s, 6, -1, 1.4);
        break;
      }
      case 'gift': {
        this.smoke(at(p, 0.6), { n: Math.round(4 + s * 3), size: 1 * s, grow: 4.5 * s, life: 3, tone: new Color(0.5, 0.9, 0.3), spread: 1.6, rise: 0.15, alpha: 0.55, glow: 0.2 });
        for (let i = 0; i < Math.round(6 * s); i++) {
          const br = q(0.15 + Math.random() * 0.15);
          const bub = new Mesh(sharedGeo(`bubble:${br}`, () => new SphereGeometry(br, 8, 6)), bodyMat('gift', 0.8));
          const a = Math.random() * Math.PI * 2, d = Math.random() * 1.6 * s;
          bub.position.set(p.x + Math.cos(a) * d, p.y + 0.2, p.z + Math.sin(a) * d);
          this.add(bub, 1 + Math.random() * 0.6, (t, o) => { o.position.y += 0.02; o.scale.setScalar(0.5 + t); ((o as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * 0.8; });
        }
        break;
      }
      case 'flut': {
        const col = new Mesh(sharedGeo(`flood:${s}`, () => new CylinderGeometry(0.8 * s, 1.4 * s, 6 * s, 16, 1, true)), new MeshBasicMaterial({ color: FLOOD_COL, transparent: true, opacity: 0.6, depthWrite: false, side: DoubleSide }));
        col.position.copy(p).setY(p.y + 3 * s);
        this.add(col, 0.8, (t, o) => { o.scale.set(1 + t * 0.6, Math.sin(Math.min(1, t * 2.5) * Math.PI * 0.5) * (1 - t * 0.7), 1 + t * 0.6); ((o as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * 0.6; });
        this.particles.emit(Math.round(30 * s), p.x, p.y + 0.5, p.z, { speed: 4 * s, up: 9 * s, life: 1.2, color: new Color(0.9, 1, 1.1), gravity: 14, spread: 0.8 });
        this.fx.shockwave(ground, 3.5 * s, '#9FD8FF');
        break;
      }
      case 'meteor': case 'koerper': {
        const fire = el === 'meteor';
        const dome = new Mesh(sharedGeo('dome', () => new SphereGeometry(1, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2)), glowMat(el, fire ? 3.2 : 2.2, 0.9));
        dome.position.copy(ground);
        this.add(dome, fire ? 0.6 : 0.35, (t, o) => { o.scale.setScalar((0.5 + t * 3.2) * s); ((o as Mesh).material as MeshBasicMaterial).opacity = (1 - t) * 0.9; });
        this.fx.crack(ground, (fire ? 5 : 3.5) * s);
        if (fire) {
          this.smoke(at(p, 1.2), { n: Math.round(4 + s * 3), size: 1.4 * s, grow: 7 * s, life: 4, tone: 0.18, vy: 4, spread: 2, rise: 1.4, alpha: 0.7, glow: 1 });
          this.sparks(at(p, 0.6), 'meteor', Math.round(40 * s), 7 * s, 9, 8, 1.3);
        } else {
          this.smoke(at(p, 0.3), { n: Math.round(2 + s * 2), size: 0.8 * s, grow: 4 * s, life: 1.6, tone: 0.75, spread: 2.5, rise: 0.2, alpha: 0.5 });
          this.sparks(at(p, 0.5), 'koerper', Math.round(18 * s), 6 * s, 4);
        }
        break;
      }
      case 'klinge': {
        for (let i = 0; i < 2; i++) this.fx.smear(at(p, 1.1), Math.random() * Math.PI * 2, 0.6 + i * 0.6, 2.2 * s, 1.4, ELEMENT_COLORS.klinge, i === 1);
        const star = new Mesh(sharedGeo(`star:${s}`, () => new OctahedronGeometry(0.6 * s, 0)), glowMat('klinge', 3.5));
        star.position.copy(p).setY(p.y + 1.1);
        this.add(star, 0.25, (t, o) => { o.scale.set(0.2 + t * 3, 0.2 + t * 0.4, 0.2 + t * 0.4); o.rotation.y += 0.4; ((o as Mesh).material as MeshBasicMaterial).opacity = 1 - t; });
        break;
      }
    }
    // Wucht: Kamera, Trefferpause, Speedlines – je stärker die Fähigkeit, desto mehr
    if (k >= 1) this.hooks.shake(Math.min(1, 0.2 + k * 0.25));
    if (k >= 1.6) { this.hooks.hitstop(0.06 + k * 0.03); this.hooks.speedlines(Math.min(1, k * 0.4)); }
  }

  /** Zähler des gepoolten Wegs (Prüfungen) */
  readonly poolStats = { impacts: 0, emits: 0 };

  /**
   * 4.93A-Fix: dieselben Formen wie der alte Netz-Weg, als Teile des Effekt-Pools (Größenverlauf, Bahn, Ein- und Ausblenden über den Pinsel)
   * – samt Funken, Rauch, Druckwelle und Rissen wie bisher.
   */
  private pooledShapes(fx: CataclysmFx, p: Vector3, el: Element, s: number, ground: Vector3) {
    const b = fx.brush;
    const e0 = fx.emitted;
    const rnd = Math.random;
    switch (el) {
      case 'feuer': {
        const body = PC.copy(vivid('feuer', 1.15));
        for (let i = 0; i < Math.round(4 + s * 3); i++) {
          const a = rnd() * Math.PI * 2, d = rnd() * 1.2 * s, h = (1.2 + rnd() * 1.6) * s, life = 0.55 + rnd() * 0.3;
          const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
          // Flammenzunge: tieforange Hülle + heißer gelber Kern, schießt auf und verjüngt sich
          b.reset().at(x, p.y, z).rot(rnd() * 6).spin(9).size(0.38 * s, h * 0.3, 0.38 * s, 0.15 * s, h, 0.15 * s).span(life).col(body, 1.6).fade(0.06, 0.55);
          fx.emit('column');
          b.reset().at(x, p.y, z).rot(rnd() * 6).spin(-12).size(0.2 * s, h * 0.2, 0.2 * s, 0.06 * s, h * 0.75, 0.06 * s).span(life * 0.9).col(FIRE_CORE, 1).fade(0.04, 0.5);
          fx.emit('column');
        }
        this.sparks(at(p, 0.5), 'feuer', Math.round(18 * s), 3 * s, 7, -3, 1.2);
        this.smoke(at(p, 1), { n: Math.round(2 + s * 2), size: 0.8 * s, grow: 4 * s, life: 2.5, tone: 0.2, vy: 2.5, spread: 0.8, rise: 1.2, alpha: 0.6, glow: 0.9 });
        if (s > 1) this.fx.crack(ground, 3 * s);
        break;
      }
      case 'eis': {
        const n = Math.round(5 + s * 4);
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + rnd() * 0.4, d = (0.6 + rnd() * 1.6) * s, h = (1 + rnd() * 1.8) * s;
          // Splitter bricht schräg aus dem Boden, steht und zerfällt
          b.reset().at(p.x + Math.cos(a) * d, p.y - h * 0.15, p.z + Math.sin(a) * d).rot(a, 0.5, 0).size(0.3 * s, h * 0.15, 0.3 * s, 0.3 * s, h, 0.3 * s).span(1.3).col(ICE_COL, 1.3).fade(0.02, 0.25);
          fx.emit('shard');
        }
        this.sparks(at(p, 0.6), 'eis', Math.round(20 * s), 3.5 * s, 4, 4);
        this.smoke(at(p, 0.4), { n: Math.round(2 + s * 2), size: 1 * s, grow: 4.5 * s, life: 2, tone: 1.1, spread: 1.2, rise: 0.1, alpha: 0.45 });
        this.fx.shockwave(ground, 2.5 * s, '#CFF6FF');
        break;
      }
      case 'blitz': {
        const glow = PC.copy(vivid('blitz', 2.8));
        for (let i = 0; i < Math.round(1 + s * 1.5); i++) {
          const ox = (rnd() - 0.5) * 2 * s, oz = (rnd() - 0.5) * 2 * s;
          // Blitzsäule aus dem Himmel: dünner weißglühender Kern in einer Hülle der Elementfarbe
          b.reset().at(p.x + ox * 0.3, p.y, p.z + oz * 0.3).size(0.08 + 0.04 * s, 22, 0.08 + 0.04 * s).span(0.22).col(glow, 2.4).fade(0, 0.5);
          b.flicker = 0.4;
          fx.emit('column');
          b.reset().at(p.x + ox * 0.3, p.y, p.z + oz * 0.3).size(0.25 + 0.1 * s, 22, 0.25 + 0.1 * s).span(0.2).col(glow, 1.1).fade(0, 0.5);
          fx.emit('column');
        }
        b.reset().at(p.x, p.y + 0.8, p.z).size(0.56 * s, 0.56 * s, 0.56 * s, 2.5 * s, 2.5 * s, 2.5 * s).span(0.18).col(glow, 2.2).fade(0, 0.9);
        fx.emit('orb');
        this.sparks(at(p, 0.5), 'blitz', Math.round(24 * s), 8 * s, 4, 10, 0.4);
        this.fx.shockwave(ground, 2 * s, '#F8F8B0');
        break;
      }
      case 'erde': {
        for (let i = 0; i < Math.round(4 + s * 3); i++) {
          const a = rnd() * Math.PI * 2, d = (0.8 + rnd() * 1.8) * s, r = (0.35 + rnd() * 0.45) * s;
          // Fels schießt hoch und fällt zurück (Wurfbahn statt Heben und Senken)
          b.reset().at(p.x + Math.cos(a) * d, p.y - r * 0.4, p.z + Math.sin(a) * d).rot(rnd() * 6, rnd() * 6, rnd() * 6).spin(rnd() * 3, rnd() * 3).vel(0, Math.sqrt(64 * r), 0).size(r, r * 1.6, r).span(1.4).col(STONE_COL, 1).fade(0.02, 0.15);
          b.grav = 20;
          b.ease = 0;
          fx.emit('rock');
        }
        this.fx.crack(ground, 3.5 * s);
        this.smoke(at(p, 0.5), { n: Math.round(3 + s * 2), size: 1 * s, grow: 5 * s, life: 2.2, tone: PC.setRGB(0.62, 0.52, 0.38), vy: 1, spread: 2, rise: 0.2, alpha: 0.6 });
        this.sparks(at(p, 0.3), 'erde', Math.round(14 * s), 4 * s, 6, 14);
        break;
      }
      case 'sturm': {
        const glow = PC.copy(vivid('sturm', 2.2 * 0.7));
        // drei Böenringe steigen auf und weiten sich
        for (let i = 0; i < 3; i++) {
          b.reset().at(p.x, p.y, p.z).rot(rnd() * 6).spin(18).vel(0, 5 * s / 0.9, 0).size(0.5 * s, 1, 0.5 * s, 2.4 * s, 1, 2.4 * s).span(0.9 - i * 0.12, i * 0.12).col(glow, 1.4).fade(0.05, 0.6);
          fx.emit('ring');
        }
        this.smoke(at(p, 0.5), { n: Math.round(2 + s), size: 0.6 * s, grow: 3.5 * s, life: 1.2, tone: 1, vx: 0, vy: 3, spread: 3, rise: 1, alpha: 0.35 });
        this.sparks(at(p, 1), 'sturm', Math.round(16 * s), 6 * s, 3, 1, 0.8);
        break;
      }
      case 'schatten': case 'schwerkraft': {
        // Leere wächst, dann fällt sie in sich zusammen; ein Ring stürzt nach innen (Sog)
        b.reset().at(p.x, p.y + 1, p.z).size(0.24 * s, 0.24 * s, 0.24 * s, 1.2 * s, 1.2 * s, 1.2 * s).span(0.42).col(VOID_COL, 1).fade(0.05, 0);
        fx.emit('void');
        b.reset().at(p.x, p.y + 1, p.z).size(1.2 * s, 1.2 * s, 1.2 * s, 0.05, 0.05, 0.05).span(0.28, 0.42).col(VOID_COL, 1).fade(0, 0.1);
        b.ease = 0;
        fx.emit('void');
        b.reset().at(ground.x, ground.y + 0.1, ground.z).rot(rnd() * 6).size(4 * s, 1, 4 * s, 0.2, 1, 0.2).span(0.6).col(PC.copy(vivid(el, 2.8 * 0.7)), 1.6).fade(0.4, 0.05);
        b.ease = 0;
        fx.emit('shock');
        this.smoke(at(p, 0.8), { n: Math.round(3 + s * 2), size: 0.8 * s, grow: 4 * s, life: 1.8, tone: PC2.setRGB(0.3, 0.18, 0.42), spread: 1.4, rise: 0.4, alpha: 0.7, glow: 0.3 });
        break;
      }
      case 'licht': case 'geist': {
        const glow = PC.copy(vivid(el, 3 * 0.7));
        // Lichtsäule: blendet schlagartig auf und schnürt sich ein; zwei Ringe laufen am Boden aus
        b.reset().at(p.x, p.y, p.z).size(0.1 * s, 26, 0.1 * s, 1 * s, 26, 1 * s).span(0.12).col(glow, 1.6).fade(0, 0);
        fx.emit('column');
        b.reset().at(p.x, p.y, p.z).size(1 * s, 26, 1 * s, 0.05, 26, 0.05).span(0.48, 0.12).col(glow, 1.6).fade(0, 0.8);
        b.ease = 0;
        fx.emit('column');
        for (let i = 0; i < 2; i++) {
          b.reset().at(ground.x, ground.y + 0.1 + i * 0.6, ground.z).rot(rnd() * 6).vel(0, 1.8, 0).size(0.5, 1, 0.5, 0.5 + 4 * s, 1, 0.5 + 4 * s).span(0.7).col(glow, 1.8).fade(0.02, 0.9);
          fx.emit('ring');
        }
        this.sparks(at(p, 1.5), el, Math.round(24 * s), 2.5 * s, 6, -1, 1.4);
        break;
      }
      case 'gift': {
        this.smoke(at(p, 0.6), { n: Math.round(4 + s * 3), size: 1 * s, grow: 4.5 * s, life: 3, tone: PC.setRGB(0.5, 0.9, 0.3), spread: 1.6, rise: 0.15, alpha: 0.55, glow: 0.2 });
        const body = PC2.copy(vivid('gift', 1.15));
        for (let i = 0; i < Math.round(6 * s); i++) {
          const br = 0.15 + rnd() * 0.15, a = rnd() * Math.PI * 2, d = rnd() * 1.6 * s, life = 1 + rnd() * 0.6;
          b.reset().at(p.x + Math.cos(a) * d, p.y + 0.2, p.z + Math.sin(a) * d).vel(0, 1.2, 0).size(br * 0.5, br * 0.5, br * 0.5, br * 1.5, br * 1.5, br * 1.5).span(life).col(body, 1).fade(0.05, 0.8);
          b.ease = 0;
          fx.emit('orb');
        }
        break;
      }
      case 'flut': {
        // Flutsäule bricht auf und sackt zusammen
        b.reset().at(p.x, p.y, p.z).rot(rnd() * 6).size(0.8 * s, 0.6 * s, 0.8 * s, 2.2 * s, 6 * s, 2.2 * s).span(0.8).col(FLOOD_COL, 1).fade(0.02, 0.6);
        fx.emit('splash');
        this.particles.emit(Math.round(30 * s), p.x, p.y + 0.5, p.z, { speed: 4 * s, up: 9 * s, life: 1.2, color: PC.setRGB(0.9, 1, 1.1), gravity: 14, spread: 0.8 });
        this.fx.shockwave(ground, 3.5 * s, '#9FD8FF');
        break;
      }
      case 'meteor': case 'koerper': {
        const fire = el === 'meteor';
        b.reset().at(ground.x, ground.y, ground.z).size(0.5 * s, 0.25 * s, 0.5 * s, 3.7 * s, 1.85 * s, 3.7 * s).span(fire ? 0.6 : 0.35).col(PC.copy(vivid(el, (fire ? 3.2 : 2.2) * 0.7)), 1.3).fade(0.02, 0.9);
        fx.emit('orb');
        this.fx.crack(ground, (fire ? 5 : 3.5) * s);
        if (fire) {
          this.smoke(at(p, 1.2), { n: Math.round(4 + s * 3), size: 1.4 * s, grow: 7 * s, life: 4, tone: 0.18, vy: 4, spread: 2, rise: 1.4, alpha: 0.7, glow: 1 });
          this.sparks(at(p, 0.6), 'meteor', Math.round(40 * s), 7 * s, 9, 8, 1.3);
        } else {
          this.smoke(at(p, 0.3), { n: Math.round(2 + s * 2), size: 0.8 * s, grow: 4 * s, life: 1.6, tone: 0.75, spread: 2.5, rise: 0.2, alpha: 0.5 });
          this.sparks(at(p, 0.5), 'koerper', Math.round(18 * s), 6 * s, 4);
        }
        break;
      }
      case 'klinge': {
        for (let i = 0; i < 2; i++) this.fx.smear(at(p, 1.1), rnd() * Math.PI * 2, 0.6 + i * 0.6, 2.2 * s, 1.4, ELEMENT_COLORS.klinge, i === 1);
        b.reset().at(p.x, p.y + 1.1, p.z).rot(rnd() * 6).spin(24).size(0.2 * s, 0.2 * s, 0.2 * s, 3 * s, 0.6 * s, 0.6 * s).span(0.25).col(PC.copy(vivid('klinge', 3.5 * 0.7)), 1.6).fade(0, 0.9);
        fx.emit('glass');
        break;
      }
      default: break;
    }
    this.poolStats.impacts++;
    this.poolStats.emits += fx.emitted - e0;
  }

  update(dt: number) {
    for (const l of this.live) {
      l.t += dt;
      const k = Math.min(1, l.t / l.max);
      l.step(k, l.obj);
      if (l.t >= l.max) {
        // eigene Netze und Materialien freigeben – geteilte (Effekt-Netze, Toon-Materialien) bleiben
        disposeObject(l.obj);
      }
    }
    keepIf(this.live, (l) => l.t < l.max);
  }
}
