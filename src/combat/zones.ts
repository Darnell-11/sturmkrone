import { CylinderGeometry, Group, LatheGeometry, Mesh, TorusGeometry, Vector2, type BufferGeometry, type Scene } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ZoneSpec } from '../data/combat';
import { sharedGeo } from '../render/geoCache';
import type { Enemy } from '../entities/enemy';
import { markShared } from '../render/dispose';
import { toon } from '../render/toon';
import { VFX_PAL } from '../vfx/aaaVfxShaders';
import { zoneGlow } from '../vfx/elementVfx';
import { groundSigns, type GroundSign, type SignOpts } from '../vfx/groundSigns';
import { barrelGeo } from '../world/debris';

/**
 * Warnflächen der Boss-Angriffe (Kreis, Ring, Linie, Kegel). Beim Einschlag werden alle Spieler in der Fläche getroffen; wer vorher herauslief,
 * nicht. Seit 6.0 zeichnet sie `vfx/groundSigns.ts`: Zackenrand auf Ruß, Glutadern und eine Feuerfront, die beim Einschlag am Rand ankommt –
 * lesbar an der Form, nicht nur am Rot. Hier bleiben Regel, Zeit und die festen Requisiten (Fass, Granate, Kette); Rune und Signal sind Effekte.
 */
export interface WarnZone {
  spec: ZoneSpec;
  x: number; z: number; y: number;
  /** Richtung (rotation.y), schon inklusive spec.turn */
  yaw: number;
  t: number; max: number;
  dmg: number; knock: number;
  from: Enemy;
  /** Angriffsnummer des Gegners beim Ausholen: ändert sie sich (Angriff abgebrochen), verfällt die Fläche */
  seq: number;
  /** Requisit (Fass, Granate, Kette) oder null; das Zeichen am Boden */
  group: Group | null;
  sign: GroundSign | null;
  /** Restzeit bis zum nächsten Glimmen */
  glow: number;
  /** Bleibt bestehen, auch wenn der Gegner schon den nächsten Angriff begonnen hat (Streuflächen, Fässer, Ketten) – verfällt nur bei Tod, Break und Phasenwechsel */
  sticky: boolean;
  /** Trifft unabhängig von den anderen Flächen desselben Angriffs (jede Streufläche für sich) */
  solo: boolean;
  /** Bild am Boden (Fass, Granate, Rune, Ketten, Signal) und seine Art */
  prop: Mesh | null;
  propKind: ZoneSpec['prop'] | null;
}

const TAU = Math.PI * 2;

// ---------- Requisiten der Flächen (geteilte Netze und Materialien, nie freigeben) ----------
const PROP_MATS = new Map<string, ReturnType<typeof toon>>();
function propMat(kind: string): ReturnType<typeof toon> {
  let m = PROP_MATS.get(kind);
  if (m) return m;
  m = markShared(kind === 'fass' ? toon({ color: 0x7a4a26, spec: 0.3 }) : kind === 'granate' ? toon({ color: 0x2a2a30, spec: 0.6, emissive: 0x7a1408 }) : toon({ color: 0x5a6a80, spec: 0.8, emissive: 0x16304a }));
  PROP_MATS.set(kind, m);
  return m;
}
/** Eisenbombe: zwei verschraubte Halbschalen mit Naht, Zündhals und Lunte */
function bombGeo(): BufferGeometry {
  const p: [number, number][] = [[0, -0.5], [0.2, -0.47], [0.36, -0.36], [0.47, -0.2], [0.51, -0.07], [0.57, -0.06], [0.57, 0.06], [0.51, 0.07], [0.47, 0.2], [0.36, 0.36], [0.22, 0.45], [0.22, 0.52], [0.16, 0.52], [0.13, 0.62], [0, 0.62]];
  const list: BufferGeometry[] = [new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), 14).toNonIndexed()];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; list.push(new CylinderGeometry(0.05, 0.05, 0.18, 6).translate(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55).toNonIndexed()); }
  list.push(new CylinderGeometry(0.025, 0.035, 0.22, 5).rotateZ(0.5).translate(-0.05, 0.7, 0).toNonIndexed());
  return mergeGeometries(list, false) ?? list[0];
}
/** Kettenkranz: ovale Glieder, abwechselnd liegend und stehend */
function chainGeo(): BufferGeometry {
  const n = 22, list: BufferGeometry[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, g = new TorusGeometry(0.1, 0.028, 5, 10).scale(1.55, 1, 1);
    if (i % 2) g.rotateX(Math.PI / 2);
    list.push(g.rotateY(-a - Math.PI / 2).translate(Math.cos(a) * 0.85, 0.02 * (i % 2), Math.sin(a) * 0.85));
  }
  return mergeGeometries(list, false) ?? list[0];
}
function propMesh(kind: 'fass' | 'granate' | 'kette'): Mesh {
  const m = new Mesh(kind === 'fass' ? sharedGeo('zprop:fass', barrelGeo) : kind === 'granate' ? sharedGeo('zprop:granate', bombGeo) : sharedGeo('zprop:kette', chainGeo), propMat(kind));
  m.userData.noOutline = true;
  return m;
}
/** wiederverwendete Optionen der Bodenzeichen */
const SO: SignOpts = {};

/** Liegt ein Punkt (Spieler mit Radius r) in der Fläche? Reine Rechnung, ohne Grafik. */
export function zoneContains(z: { spec: ZoneSpec; x: number; z: number; yaw: number }, px: number, pz: number, r: number): boolean {
  const s = z.spec;
  const dx = px - z.x, dz = pz - z.z;
  const d = Math.hypot(dx, dz);
  switch (s.shape) {
    case 'circle': return d <= s.size + r;
    case 'ring': return d <= s.size + r && d >= (s.inner ?? 0) - r;
    case 'line': {
      const c = Math.cos(z.yaw), sn = Math.sin(z.yaw);
      const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
      return lz >= -r && lz <= s.size + r && Math.abs(lx) <= (s.width ?? 2) / 2 + r;
    }
    case 'cone': {
      if (d > s.size + r) return false;
      if (d < 0.8) return true;
      const diff = Math.abs(((Math.atan2(dx, dz) - z.yaw + Math.PI * 3) % TAU) - Math.PI);
      return diff <= (s.arc ?? 2) / 2 + r / Math.max(d, 1);
    }
  }
}

export class ZoneSystem {
  readonly zones: WarnZone[] = [];
  constructor(private scene: Scene) {}

  spawn(from: Enemy, spec: ZoneSpec, x: number, z: number, y: number, yaw: number, time: number, dmg: number, knock: number, seq: number, opts: { sticky?: boolean; solo?: boolean } = {}) {
    SO.inner = spec.inner ?? 0; SO.width = spec.width ?? 2; SO.arc = spec.arc ?? 2; SO.time = 0; SO.sea = false; SO.friend = false;
    SO.pal = spec.prop === 'rune' ? VFX_PAL.abyss : VFX_PAL.warn;
    const sign = groundSigns().open(spec.shape, x, y, z, yaw, spec.size, SO);
    // Requisit: Fässer und Granaten fallen aus der Höhe, Ketten ziehen sich drehend zu
    let prop: Mesh | null = null, group: Group | null = null;
    const kind = spec.prop ?? null;
    if (kind === 'fass' || kind === 'granate' || kind === 'kette') {
      prop = propMesh(kind);
      if (kind === 'kette') prop.scale.setScalar(Math.max(1, spec.size * 0.9));
      group = new Group();
      group.position.set(x, y + 0.09, z);
      group.add(prop);
      this.scene.add(group);
    }
    this.zones.push({ spec, x, z, y, yaw, t: time, max: time, dmg, knock, from, seq, group, sign, glow: 0, sticky: !!opts.sticky, solo: !!opts.solo, prop, propKind: kind });
  }

  /** validate false: Angriff abgebrochen (Fläche verschwindet ohne Schaden); boom: Einschlag */
  update(dt: number, validate: (z: WarnZone) => boolean, boom: (z: WarnZone) => void) {
    let n = 0;
    for (const z of this.zones) {
      z.t -= dt;
      const ok = validate(z);
      if (ok && z.t <= 0) boom(z);
      if (!ok || z.t <= 0) { this.release(z); continue; }
      if (z.sign) z.sign.k = 1 - z.t / z.max;
      if (z.propKind) this.animateProp(z, dt);
      this.zones[n++] = z;
    }
    this.zones.length = n;
  }

  /** Fass und Granate fallen herab und landen kurz vor dem Einschlag; Ketten drehen sich; Rune und Signal sind reine Effekte */
  private animateProp(z: WarnZone, dt: number) {
    const k = 1 - z.t / z.max, p = z.prop;
    let y = z.y;
    if (p && (z.propKind === 'fass' || z.propKind === 'granate')) {
      const drop = Math.max(0, z.t - 0.45) * 7;
      p.position.set(0, 0.5 + drop, 0);
      p.rotation.x += dt * (z.propKind === 'fass' ? 5 : 3) * (drop > 0 ? 1 : 0);
      p.scale.setScalar(z.t < 0.45 ? 1 + 0.12 * Math.sin(z.t * 40) : 1);
      y += 0.5 + drop;
    } else if (p) {
      p.rotation.y += dt * 1.5; p.scale.setScalar(Math.max(0.4, z.spec.size * 0.9) * (0.4 + 0.6 * k)); p.position.y = 0.1;
    }
    z.glow = zoneGlow(z.propKind!, z.x, y, z.z, z.propKind === 'signal' ? 0 : z.spec.size * 0.85, k, dt, z.glow);
  }

  private release(z: WarnZone) {
    z.group?.removeFromParent();
    groundSigns().close(z.sign);
    z.sign = null;
  }

  clear() {
    for (const z of this.zones) this.release(z);
    this.zones.length = 0;
  }
}
