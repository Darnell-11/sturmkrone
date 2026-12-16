// Phase 4.6F: Kleidungs- und Haarphysik über Feder-Ketten (springChain.ts) an echten Skelett-Knochen.
// Beim Laden einer Grundfigur (VroidBase) entstehen einmal Ketten-Knochen im Skelett der Vorlage: Mantelschöße und Rocksaum um die Hüfte,
// Umhang-Bahnen am oberen Brustkorb, Haarsträhnen-Bündel am Kopf, Schalenden am Hals und Schärpenbänder an der Hüfte. Jede Figur (Klon)
// erbt diese Knochen; ihre Kleidung bekommt Haut-Gewichte auf die Ketten (einmal je Kleidungs-Satz berechnet und geteilt). Jede Figur
// simuliert nur die Ketten, die sie gerade trägt, und schreibt die Lage in die Knochen – keine neuen Shader, keine Speicheranforderung je Bild.
import { BufferAttribute, BufferGeometry, Matrix4, Object3D, Quaternion, Vector3, type SkinnedMesh } from 'three';
import { CLOTH, CLOTH_WIND, type ChainTuning } from '../../../data/characterRig';
import { SpringChains, type ChainColliders } from './springChain';

export type ChainKind = 'tails' | 'cape' | 'hair' | 'mane' | 'scarf' | 'sash' | 'sleeves';
export const CHAIN_KINDS: ChainKind[] = ['tails', 'cape', 'hair', 'mane', 'scarf', 'sash', 'sleeves'];
const TUNE_OF: Record<ChainKind, keyof typeof CLOTH> = { tails: 'coat', cape: 'cape', hair: 'hair', mane: 'mane', scarf: 'scarf', sash: 'ribbon', sleeves: 'sleeve' };

/** Aufbau einer Kettengruppe in der Vorlage (geteilt von allen Figuren dieser Grundfigur) */
export interface ChainGroupLayout {
  kind: ChainKind;
  anchor: string;
  chains: number;
  links: number;
  /** Ruheform im Raum des Rahmen-Knochens (Punkt 0 = Wurzel) */
  rest: Float32Array;
  /** Knochenname je Kette und Punkt ≥ 1 (chains × links) */
  names: string[];
  /** Kette hat Länge (Haar-Sektoren ohne lange Strähnen ruhen) */
  active: Uint8Array;
  /** Ruheform in Welt der Vorlage (nur Umhang: Spalten beim Umwiegen) */
  world?: Float32Array;
}

/** Hilfsmaße zum Umwiegen von Kleidung auf die Ketten (Welt der Vorlage) */
interface TailMeta { cx: number; cz: number; y0: number; y1: number }
interface CapeMeta { yTop: number; yBot: number }
export interface RibbonGeo { geo: BufferGeometry; count: number }
/** 4.6G: Röhren der leeren Mantelärmel (Körperraum): `capFrom` = erster Punkt der dunklen Innenkappe am Aufschlag, `rimD` = Abstand zum Aufschlag (m, für die Borte) */
export interface SleeveGeo extends RibbonGeo { capFrom: number; rimD: Float32Array }

export interface ClothLayout {
  groups: Partial<Record<ChainKind, ChainGroupLayout>>;
  tails: TailMeta | null;
  cape: CapeMeta | null;
  /** Kopf-Kugel gegen Haarsträhnen (Raum des Kopfknochens): Mitte und Halbmesser */
  headBall: [number, number, number, number];
  /** Bänder für Schal und Schärpe (Lage im Raum des Körpernetzes, Gewichte auf die Ketten) */
  ribbons: Partial<Record<'scarf' | 'sash', RibbonGeo>>;
  /** 4.6G: leere Ärmel des Schultermantels (Röhren an den Ketten `sleeves`, links = Kette 0) */
  sleeves: SleeveGeo | null;
  /** Körpernetz-Matrix der Vorlage (Körperraum → Welt der Vorlage) */
  bodyMatrix: Matrix4;
  /** Index der Rahmen- und Ketten-Knochen im Körperskelett */
  bodyBone: Map<string, number>;
}






/**
 * Röhre je Ärmel-Kette (Körperraum), 4.6G.2: ein leerer, schlaff hängender Stoffärmel – oben eine runde Schulterkappe, darunter eine flach
 * gedrückte, konisch zum Aufschlag verjüngte Röhre mit weichen Falten (quer laufende Wellen, die nach unten zunehmen), am Aufschlag ein leicht
 * ausgestellter Saum und eine nach innen versetzte, dunkle Kappe (die leere Öffnung). Gewichte wie bei den Bändern: Rahmen bzw. Kettenknochen.
 */
export function sleeveGeo(g: ChainGroupLayout, anchor: Object3D, body: SkinnedMesh, rTop: number, rCuff: number): SleeveGeo {
  const sk = body.skeleton;
  const idx = (name: string) => Math.max(0, sk.bones.findIndex((b) => b.name === name));
  const ai = idx(anchor.name);
  const RS = 16, rowsPer = g.links * 3 + 1, DOME = 3;
  // je Ärmel: Spitze der Kappe, DOME Kuppelringe, rowsPer Röhrenringe; danach die Innenkappen am Aufschlag
  const perSleeve = 1 + (DOME + rowsPer) * RS;
  const ringN = g.chains * perSleeve, capN = g.chains * (RS + 1);
  const n = ringN + capN;
  const pos = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), rimD = new Float32Array(n);
  const toBody = body.matrixWorld.clone().invert();
  const P = new Vector3(), A = new Vector3(), B = new Vector3(), T = new Vector3(), N1 = new Vector3(), N2 = new Vector3(), Q = new Vector3();
  const T0 = new Vector3(), P0 = new Vector3(), N10 = new Vector3(), N20 = new Vector3();
  const tri: number[] = [];
  const len = g.links > 0 ? (() => { let L = 0; for (let i = 0; i < g.links; i++) { const o = i * 3; L += Math.hypot(g.rest[o + 3] - g.rest[o], g.rest[o + 4] - g.rest[o + 1], g.rest[o + 5] - g.rest[o + 2]); } return L; })() : 0.5;
  // Radius entlang (u = 0 Schulter … 1 Aufschlag): oben voll, verjüngt sich konisch, am Saum leicht ausgestellt
  const radAt = (u: number) => (rTop + (rCuff * 0.68 - rTop) * Math.pow(u, 0.85)) * (1 + 0.16 * Math.max(0, (u - 0.9) / 0.1) ** 2);
  const ringOf = (c: number, r: number) => c * perSleeve + 1 + r * RS;
  for (let c = 0; c < g.chains; c++) {
    const side = c === 0 ? 1 : -1;
    const tip = c * perSleeve;
    let lastK = 0, lastF = 0;
    const frame = (s: number) => {
      const k = Math.min(g.links - 1, Math.floor(s)), f = s - k;
      const o0 = (c * (g.links + 1) + k) * 3, o1 = o0 + 3;
      A.set(g.rest[o0], g.rest[o0 + 1], g.rest[o0 + 2]).applyMatrix4(anchor.matrixWorld);
      B.set(g.rest[o1], g.rest[o1 + 1], g.rest[o1 + 2]).applyMatrix4(anchor.matrixWorld);
      P.copy(A).lerp(B, f);
      T.copy(B).sub(A).normalize();
      // Ring quer zur Kette: N1 ≈ seitlich (x der Figur), N2 = vorn/hinten
      N1.set(1, 0, 0).addScaledVector(T, -T.x).normalize();
      N2.crossVectors(T, N1).normalize();
      return { k, f };
    };
    const weights = (j: number, k: number, f: number) => {
      const b0 = k === 0 ? ai : idx(g.names[c * g.links + k - 1]);
      const b1 = idx(g.names[c * g.links + k]);
      si[j * 4] = b0; sw[j * 4] = 1 - f; si[j * 4 + 1] = b1; sw[j * 4 + 1] = f;
    };
    // Schulterkappe: Halbkugel über dem ersten Ring (Spitze oben), sitzt am Rahmen der Schulter
    frame(0);
    T0.copy(T); P0.copy(P); N10.copy(N1); N20.copy(N2);
    const r0 = radAt(0);
    Q.copy(P0).addScaledVector(T0, -r0 * 0.85).applyMatrix4(toBody).toArray(pos, tip * 3);
    si[tip * 4] = ai; sw[tip * 4] = 1; rimD[tip] = len;
    for (let d = 0; d < DOME; d++) {
      const a = ((d + 1) / (DOME + 1)) * (Math.PI / 2);
      const rr = r0 * Math.sin(a), up = r0 * 0.85 * Math.cos(a);
      for (let e = 0; e < RS; e++) {
        const ang = (e / RS) * Math.PI * 2;
        const j = ringOf(c, d) + e;
        Q.copy(P0).addScaledVector(T0, -up).addScaledVector(N10, Math.cos(ang) * rr * 0.95 * side).addScaledVector(N20, Math.sin(ang) * rr * 0.58);
        Q.applyMatrix4(toBody).toArray(pos, j * 3);
        si[j * 4] = ai; sw[j * 4] = 1; rimD[j] = len;
      }
    }
    for (let r = 0; r < rowsPer; r++) {
      const s = (r / (rowsPer - 1)) * g.links;
      const { k, f } = frame(s);
      const u = r / (rowsPer - 1);
      const rad = radAt(u);
      // leerer Stoff liegt flach (vorn/hinten gedrückt); weiche Falten: quer laufende Wellen, nach unten stärker und gegeneinander versetzt
      const fold = 0.08 * Math.min(1, u * 2.2);
      const flat = 0.58 + 0.12 * u;
      for (let e = 0; e < RS; e++) {
        const ang = (e / RS) * Math.PI * 2;
        const j = ringOf(c, DOME + r) + e;
        const wob = 1 + fold * Math.sin(ang * 3 + u * 11 + c) + fold * 0.5 * Math.sin(ang * 5 - u * 17);
        Q.copy(P).addScaledVector(N1, Math.cos(ang) * rad * 0.95 * wob * side).addScaledVector(N2, Math.sin(ang) * rad * flat * wob);
        Q.applyMatrix4(toBody).toArray(pos, j * 3);
        weights(j, k, f);
        rimD[j] = (1 - u) * len;
      }
      lastK = k; lastF = f;
    }
    // Dreiecke: Spitze → erster Kuppelring, dann Ring an Ring bis zum Aufschlag (Umlaufsinn nach außen, Seite gespiegelt)
    const f0 = ringOf(c, 0);
    for (let e = 0; e < RS; e++) { const e1 = (e + 1) % RS; if (side > 0) tri.push(tip, f0 + e1, f0 + e); else tri.push(tip, f0 + e, f0 + e1); }
    for (let r = 1; r < rowsPer + DOME; r++) {
      const a0 = ringOf(c, r - 1), b0 = ringOf(c, r);
      for (let e = 0; e < RS; e++) {
        const e1 = (e + 1) % RS;
        if (side > 0) tri.push(a0 + e, a0 + e1, b0 + e, a0 + e1, b0 + e1, b0 + e);
        else tri.push(a0 + e, b0 + e, a0 + e1, a0 + e1, b0 + e, b0 + e1);
      }
    }
    // Kappe 2,5 cm innen am Aufschlag: Mitte und Ring, dunkel (Character färbt sie), Normalen zum Aufschlag hin
    const cb = ringN + c * (RS + 1);
    const lastRing = ringOf(c, DOME + rowsPer - 1);
    const o0 = (c * (g.links + 1) + lastK) * 3, o1 = o0 + 3;
    A.set(g.rest[o0], g.rest[o0 + 1], g.rest[o0 + 2]).applyMatrix4(anchor.matrixWorld);
    B.set(g.rest[o1], g.rest[o1 + 1], g.rest[o1 + 2]).applyMatrix4(anchor.matrixWorld);
    T.copy(B).sub(A).normalize();
    P.copy(A).lerp(B, lastF);
    for (let e = 0; e <= RS; e++) {
      const j = cb + e;
      if (e === RS) Q.copy(P).addScaledVector(T, -0.025);
      else {
        Q.fromArray(pos, (lastRing + e) * 3).applyMatrix4(body.matrixWorld).addScaledVector(T, -0.025);
        // Kappe minimal enger als die Röhre (liegt innen, nie davor)
        Q.lerp(P.clone().addScaledVector(T, -0.025), 0.08);
      }
      Q.applyMatrix4(toBody).toArray(pos, j * 3);
      const b1 = idx(g.names[c * g.links + g.links - 1]);
      si[j * 4] = b1; sw[j * 4] = 1;
      rimD[j] = len;
    }
    for (let e = 0; e < RS; e++) {
      const e1 = (e + 1) % RS;
      if (side > 0) tri.push(cb + RS, cb + e1, cb + e); else tri.push(cb + RS, cb + e, cb + e1);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('skinIndex', new BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new BufferAttribute(sw, 4));
  geo.setAttribute('rimD', new BufferAttribute(rimD, 1));
  geo.setIndex(tri);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (geo.boundingSphere) geo.boundingSphere.radius *= 1.8;
  return { geo, count: n, capFrom: ringN, rimD };
}







// ---------- Simulation je Figur ----------

interface Group {
  lay: ChainGroupLayout;
  sim: SpringChains;
  anchor: Object3D;
  bones: (Object3D | null)[];
  /** Ruherichtung je Punkt ≥ 1 (Rahmenraum, Einheitsvektor) */
  dirs: Float32Array;
  on: boolean;
}

const _inv = new Matrix4(), _rot = new Matrix4();
const _qa = new Quaternion(), _qai = new Quaternion(), _qs = new Quaternion();
const _p = new Vector3(), _d = new Vector3(), _r = new Vector3();

/** Ketten einer Figur: simuliert, was sie trägt, und schreibt die Lage in die Knochen */
export class ClothRig {
  readonly groups: Partial<Record<ChainKind, Group>> = {};
  /** gemeinsame Kollisionskörper (Beine, Rumpf, Kopf, Boden) – das Rig füllt sie je Schritt */
  readonly colliders: ChainColliders;
  private t = 0;
  private gustPh = Math.random() * 6.28;

  constructor(root: Object3D, lay: ClothLayout, colliders: ChainColliders) {
    this.colliders = colliders;
    for (const kind of CHAIN_KINDS) {
      const gl = lay.groups[kind];
      if (!gl) continue;
      const anchor = root.getObjectByName(gl.anchor);
      if (!anchor) continue;
      const tune: ChainTuning = CLOTH[TUNE_OF[kind]];
      const sim = new SpringChains(gl.chains, gl.links, tune, colliders);
      for (let k = 0; k < gl.rest.length / 3; k++) sim.setRest(Math.floor(k / (gl.links + 1)), k % (gl.links + 1), gl.rest[k * 3], gl.rest[k * 3 + 1], gl.rest[k * 3 + 2]);
      sim.finishRest();
      for (let c = 0; c < gl.chains; c++) if (!gl.active[c]) sim.active[c] = 0;
      const bones = gl.names.map((n) => anchor.getObjectByName(n) ?? null);
      const dirs = new Float32Array(gl.chains * gl.links * 3);
      for (let c = 0; c < gl.chains; c++) for (let i = 1; i <= gl.links; i++) {
        const o = (c * (gl.links + 1) + i) * 3;
        const a = i < gl.links ? o : o - 3, b = a + 3;
        _d.set(gl.rest[b] - gl.rest[a], gl.rest[b + 1] - gl.rest[a + 1], gl.rest[b + 2] - gl.rest[a + 2]);
        if (_d.lengthSq() < 1e-10) _d.set(0, -1, 0);
        _d.normalize().toArray(dirs, (c * gl.links + i - 1) * 3);
      }
      this.groups[kind] = { lay: gl, sim, anchor, bones, dirs, on: false };
    }
  }

  /** Welche Ketten schwingen (nicht getragene ruhen in ihrer Ruhelage) */
  setWorn(kind: ChainKind, on: boolean) {
    const g = this.groups[kind];
    if (!g || g.on === on) return;
    g.on = on;
    g.sim.reset();
    if (!on) this.restPose(g);
  }

  isOn(kind: ChainKind) { return !!this.groups[kind]?.on; }

  private restPose(g: Group) {
    const L = g.lay.links;
    for (let c = 0; c < g.lay.chains; c++) for (let i = 1; i <= L; i++) {
      const b = g.bones[c * L + i - 1];
      if (!b) continue;
      const o = (c * (L + 1) + i) * 3;
      b.position.set(g.lay.rest[o], g.lay.rest[o + 1], g.lay.rest[o + 2]);
      b.quaternion.identity();
    }
  }

  /** Alle getragenen Ketten in die Ruheform (nach Teleports durch das Laden, Aussehen-Wechsel) */
  snap() { for (const k of CHAIN_KINDS) { const g = this.groups[k]; if (g) g.sim.reset(); } }

  /** Stoß (m/s) auf alle getragenen Ketten */
  kick(vx: number, vy: number, vz: number) { for (const k of CHAIN_KINDS) { const g = this.groups[k]; if (g?.on) g.sim.kick(vx, vy, vz); } }

  /** Druckwelle (Welt) */
  blast(x: number, y: number, z: number, radius: number, strength: number) { for (const k of CHAIN_KINDS) { const g = this.groups[k]; if (g?.on) g.sim.blast(x, y, z, radius, strength); } }

  /**
   * Schritt: Wind (Welt, m/s), danach die Knochen schreiben. Erwartet aktuelle Weltmatrizen der Rahmen-Knochen.
   */
  update(dt: number, windX: number, windZ: number) {
    this.t += dt;
    const gust = 1 + CLOTH_WIND.gust * Math.sin(this.t * CLOTH_WIND.gustRate * 6.283 + this.gustPh) * Math.sin(this.t * 0.37 + this.gustPh * 2);
    const wl = Math.hypot(windX, windZ);
    const k = wl > CLOTH_WIND.max ? CLOTH_WIND.max / wl : 1;
    for (const kind of CHAIN_KINDS) {
      const g = this.groups[kind];
      if (!g?.on) continue;
      const sim = g.sim;
      sim.wind.x = windX * k * gust; sim.wind.y = 0; sim.wind.z = windZ * k * gust;
      sim.step(g.anchor.matrixWorld.elements, dt);
      this.write(g);
    }
  }

  /** Lage der Kettenpunkte in die Knochen (Raum des Rahmens): Ort = Punkt, Drehung = Schwenk der Ruherichtung auf die aktuelle Richtung */
  private write(g: Group) {
    const A = g.anchor, L = g.lay.links, N = L + 1, P = g.sim.pos;
    _inv.copy(A.matrixWorld).invert();
    _rot.extractRotation(A.matrixWorld);
    _qa.setFromRotationMatrix(_rot);
    _qai.copy(_qa).invert();
    for (let c = 0; c < g.lay.chains; c++) {
      for (let i = 1; i <= L; i++) {
        const b = g.bones[c * L + i - 1];
        if (!b) continue;
        const o = (c * N + i) * 3;
        const a = i < L ? o : o - 3, e = a + 3;
        _d.set(P[e] - P[a], P[e + 1] - P[a + 1], P[e + 2] - P[a + 2]);
        const dl = _d.length();
        _p.set(P[o], P[o + 1], P[o + 2]).applyMatrix4(_inv);
        b.position.copy(_p);
        if (dl < 1e-6) { b.quaternion.identity(); continue; }
        _d.multiplyScalar(1 / dl);
        const q = (c * L + i - 1) * 3;
        _r.set(g.dirs[q], g.dirs[q + 1], g.dirs[q + 2]).applyQuaternion(_qa);
        _qs.setFromUnitVectors(_r, _d);
        // lokal = A⁻¹ · Schwenk · A
        b.quaternion.copy(_qai).multiply(_qs).multiply(_qa);
      }
    }
  }
}
