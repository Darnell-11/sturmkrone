// Kampfeffekte in der 3D-Szene: Trefferrisse, Schmier-Bögen der Schwerthiebe, Druckwellen, Warnzeichen, Partikel, Boden-Decals.
// Update 6.0 (1.4): Sterne, Ringe und Scheiben aus glatten Grundformen gibt es nicht mehr. Treffer zeichnet `vfx/elementVfx.ts` (Bilderfolgen im
// gemeinsamen Atlas), Druckwellen und Warnflächen `vfx/groundSigns.ts` (Zackenrand und Feuerfront auf dem Gelände). Hier bleibt der Schmier-Bogen:
// ein Instanz-Netz mit eigenem Shader, jetzt als geschärfte Sichel mit Pinselfasern. Nichts Neues je Treffer (Zero-GC).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Euler,
  Quaternion, RGBAFormat, ShaderMaterial, Vector3, InstancedBufferAttribute, DynamicDrawUsage, type Scene,
} from 'three';
import type { FxKind } from '../data/combat';
import type { EmitOpts, ParticleSystem } from '../world/particles';
import { markShared } from '../render/dispose';
import { DecalSystem } from '../render/decals';
import { heatShared } from '../render/heat';
import { InstancedFxPool } from '../render/instancedFxPool';
import { singlePass } from '../render/shaderPool';
import { SIGN, flipbooks } from '../render/vfxFlipbookPool';
import { VFX_PAL } from '../vfx/aaaVfxShaders';
import { battleFx } from '../vfx/battleFx';
import { hitFlash, palOfHex } from '../vfx/elementVfx';
import { groundSigns, type SignOpts, type WaveOpts } from '../vfx/groundSigns';

// Wiederverwendete Farben (Partikel und Materialien kopieren den Wert)
const TMP_COL = new Color();
const DUST_COL = new Color(0.9, 0.82, 0.65);
const PUFF_COL = new Color(0.92, 0.85, 0.7);

let WHITE_TEX: DataTexture | null = null;
/** 1×1 weiße Textur: einfarbige Ringe und Kreise teilen so das Programm der Effekt-Schmiede (Textur × Eckpunktfarbe × Instanzfarbe) */
export function whiteTex(): DataTexture {
  if (WHITE_TEX) return WHITE_TEX;
  const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
  t.needsUpdate = true;
  WHITE_TEX = markShared(t);
  return WHITE_TEX;
}

/**
 * Schmier-Bogen als Streifen: x = Anteil entlang des Bogens (0 … 1), y = Anteil quer (0 innen … 1 außen). Der Vertex-Shader biegt ihn je
 * Instanz zum Ring-Ausschnitt (Bogenweite `aArc.x`, Radien 0,45 … 1,05; Reichweite steckt in der Instanz-Matrix).
 */
function smearStripGeo(seg = 32): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) for (let r = 0; r <= 1; r++) { pos.push(i / seg, r, 0); uv.push(i / seg, r); }
  for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  // Hüllkugel des gebogenen Rings (Radius 1,05 um den Ursprung), nicht des Streifens
  g.computeBoundingSphere();
  g.boundingSphere!.center.set(0, 0, 0);
  g.boundingSphere!.radius = 1.06;
  return markShared(g);
}

const SMEAR_VERT = /* glsl */ `
  attribute vec3 aArc;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vProg;
  varying float vAlpha;
  void main(){
    vUv = uv;
    vProg = aArc.y; vAlpha = aArc.z;
    #ifdef USE_INSTANCING_COLOR
    vCol = instanceColor;
    #else
    vCol = vec3(1.0);
    #endif
    float ang = (position.x - 0.5) * aArc.x;
    float rad = mix(0.45, 1.05, position.y);
    vec4 p = vec4(cos(ang) * rad, sin(ang) * rad, 0.0, 1.0);
    #ifdef USE_INSTANCING
    p = instanceMatrix * p;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }`;
const SMEAR_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vProg;
  varying float vAlpha;
  float skH(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  void main(){
    // UV begrenzen: am Innenrand entstehen durch Rundung winzige negative Werte, und pow(negativ, 2.4)
    // ergibt NaN – das hat die Nachbearbeitung (Bloom) übers ganze Bild verschmiert (schwarzer Bildschirm)
    vec2 uv = clamp(vUv, 0.0, 1.0);
    float d = vProg - uv.x;   // Abstand hinter der Klingenspitze (Anteil des Bogens)
    if (d < 0.0) discard;
    float t = clamp(d / 0.58, 0.0, 1.0);
    // Update 6.0: Sichel mit zwei Spitzen – vorn sofort voll, nach hinten läuft die Innenkante zur Außenkante
    float ends = smoothstep(0.0, 0.10, uv.x) * smoothstep(1.0, 0.94, uv.x);
    float inner = mix(0.985, mix(0.34, 0.95, pow(max(t, 1e-4), 0.75)), smoothstep(0.0, 0.07, d) * ends);
    // Pinselfasern: jede reißt an anderer Stelle ab
    float s = uv.y * 26.0, i = floor(s), f = fract(s);
    float fib = mix(skH(i), skH(i + 1.0), f * f * (3.0 - 2.0 * f));
    float tear = 1.0 - smoothstep(0.34 + 0.62 * fib - 0.10, 0.34 + 0.62 * fib, t);
    float cutE = 1.0 - smoothstep(0.962, 0.985, uv.y);
    float body = smoothstep(inner, inner + 0.10 + 0.25 * (1.0 - t), uv.y) * cutE * mix(1.0, tear * (0.55 + 0.45 * fib), smoothstep(0.86, 0.72, uv.y) * smoothstep(0.02, 0.25, t));
    // weißglühende Schneide: haarfein an der Außenkante, an der Spitze breit
    float edge = smoothstep(0.90 - 0.06 * (1.0 - t), 0.955, uv.y) * cutE * (1.0 - smoothstep(0.55, 1.0, t)) * ends;
    float head = (1.0 - smoothstep(0.0, 0.10, d)) * body;
    vec3 c = vCol * (0.75 + 0.7 * uv.y) * body + mix(vCol, vec3(1.0), 0.85) * (edge * 1.5 + head * 0.9);
    float a = clamp((body * (0.85 - 0.55 * t) + edge + head * 0.5) * vAlpha, 0.0, 1.0);
    gl_FragColor = vec4(c * 1.45, a);
  }`;

/** Größe der festen Felder je Effektart */
export const COMBAT_FX_CAP = { smears: 32 } as const;

// Felder je lebendem Effekt (Struktur aus Feldern statt Objekten: kein neues Objekt je Treffer)
const MF = 14; // Bogen: x y z yaw tilt range arc r g b life max flip front

const _q = new Quaternion();
const _qz = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
const _e = new Euler(0, 0, 0, 'YXZ');
const _v = new Vector3();
/** wiederverwendete Partikel-Optionen (der Partikel-Pool liest sie sofort) */
const EO: EmitOpts = { speed: 0, up: 0, life: 0, color: new Color(), gravity: 0, spread: 0.3 };
const eo = (speed: number, up: number, life: number, color: Color, gravity: number, spread: number): EmitOpts => {
  EO.speed = speed; EO.up = up; EO.life = life; EO.color = color; EO.gravity = gravity; EO.spread = spread; EO.size = undefined; EO.vx = undefined; EO.vz = undefined;
  return EO;
};

/** wiederverwendete Optionen der Bodenwellen und Warnzeichen */
const WO: WaveOpts = { cell: 0, pal: 0, a: 1, delay: 0, spin: 0 };
const TO: SignOpts = { time: 0, friend: false, pal: 0 };

/** Kamera für die Ausrichtung der Kampfeffekte (Lage und Drehung, je Bild gelesen) */
export interface CombatFxCamera { readonly position: Vector3; readonly quaternion: Quaternion }

/** Alle Kampfeffekte in der 3D-Szene. Menge richtet sich nach der Grafikstufe. */
export class CombatFx {
  scale = 1;

  /** Boden-Decals (Risse, Brandflecken, Frost, Siegel) – die Welt setzt die Bodenhöhe */
  readonly decals: DecalSystem;

  private readonly smearPool: InstancedFxPool;
  private readonly smearArc: InstancedBufferAttribute;
  private readonly smears = new Float32Array(COMBAT_FX_CAP.smears * MF);
  private nSmear = 0;
  /** Zähler (Prüfungen): erzeugte Effekte je Art */
  readonly stats = { hits: 0, smears: 0, waves: 0, tele: 0 };

  constructor(private scene: Scene, private sparks: ParticleSystem, private dust: ParticleSystem) {
    this.decals = new DecalSystem(scene);
    const smearMat = singlePass(markShared(new ShaderMaterial({
      vertexShader: SMEAR_VERT, fragmentShader: SMEAR_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    })));
    const strip = smearStripGeo();
    this.smearPool = new InstancedFxPool(strip, smearMat, COMBAT_FX_CAP.smears, 'fx-smear', 9);
    this.smearArc = new InstancedBufferAttribute(new Float32Array(COMBAT_FX_CAP.smears * 3), 3);
    this.smearArc.setUsage(DynamicDrawUsage);
    strip.setAttribute('aArc', this.smearArc);
    scene.add(this.smearPool.mesh);
  }

  /** Brandfleck mit kurzer Glut (Feuer, Meteore, Blitzeinschläge) */
  burn(pos: Vector3, size: number, tint = '#ffffff') { this.decals.spawn('burn', pos.x, pos.y, pos.z, size, tint, 7, 3); }
  /** Reifschicht (Eis) */
  frost(pos: Vector3, size: number) { this.decals.spawn('frost', pos.x, pos.y, pos.z, size, '#cfefff', 6, 2.5); }
  /** Leuchtendes magisches Siegel am Boden */
  sigil(pos: Vector3, size: number, color: string, life = 1.6) { return this.decals.spawn('sigil', pos.x, pos.y, pos.z, size, TMP_COL.set(color).multiplyScalar(1.6), life, Math.min(0.8, life * 0.5)); }
  /** Hitzeflimmern um einen Punkt (Bildverzerrung, nur auf höheren Grafikstufen sichtbar) */
  heat(pos: Vector3, radius: number, strength: number, life: number) { return heatShared.add(pos.x, pos.y, pos.z, radius, strength, life); }
  /** Aufsteigende Leuchtpunkte (Auflade-Aura) */
  rise(pos: Vector3, color: string, n = 2, radius = 0.8) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      this.sparks.emit(1, pos.x + Math.cos(a) * r, pos.y + 0.1, pos.z + Math.sin(a) * r, eo(0.2, 2.6, 0.9, TMP_COL.set(color).multiplyScalar(2.2), -1.5, 0.1));
    }
  }

  /** Platz in einem festen Feld: frei → hinten anhängen, voll → das älteste (kleinster Rest-Anteil) ersetzen */
  private slot(arr: Float32Array, n: number, cap: number, F: number, lifeAt: number): number {
    if (n < cap) return n;
    let best = 0, bu = Infinity;
    for (let i = 0; i < cap; i++) { const u = arr[i * F + lifeAt] / Math.max(1e-4, arr[i * F + lifeAt + 1]); if (u < bu) { bu = u; best = i; } }
    return best;
  }

  /** Treffer am Trefferpunkt: gezackter Lichtriss in der Palette der Farbe (Schnitt, Druckstern oder Strahlenkranz je nach Art), dazu Funken */
  hit(pos: Vector3, kind: FxKind, color: string, big = false) {
    this.stats.hits++;
    hitFlash(kind, pos.x, pos.y, pos.z, big ? 2.6 : kind === 'punch' ? 1.4 : 1.7, palOfHex(color), big);
    this.sparks.emit(big ? 22 : 12, pos.x, pos.y, pos.z, eo(big ? 11 : 8, 4, 0.35, TMP_COL.set(color).multiplyScalar(1.6), 12, 0.2));
  }

  /**
   * Schmier-Bogen eines Schwerthiebs. `front` = Schwerthieb des Spielers: der Bogen liegt immer VOR der Figur (Mitte in Blickrichtung) und
   * `flip` spiegelt nur die Laufrichtung (false: von rechts nach links, true: von links nach rechts). Ohne `front` (Fähigkeiten, alte Aufrufe)
   * dreht `flip` den Bogen um 180 Grad: der ungedrehte Bogen liegt hinter der Figur – früher wechselte der Spieler bei jedem Hieb zwischen
   * vorn und hinten.
   */
  smear(origin: Vector3, yaw: number, tilt: number, range: number, arc: number, color: string, flip = false, front = false) {
    const i = this.slot(this.smears, this.nSmear, COMBAT_FX_CAP.smears, MF, 10);
    if (i === this.nSmear) this.nSmear++;
    const c = TMP_COL.set(color), s = this.smears, o = i * MF;
    s[o] = origin.x; s[o + 1] = origin.y; s[o + 2] = origin.z; s[o + 3] = yaw; s[o + 4] = tilt; s[o + 5] = range; s[o + 6] = Math.min(arc, Math.PI * 1.9);
    s[o + 7] = c.r; s[o + 8] = c.g; s[o + 9] = c.b; s[o + 10] = 0.2; s[o + 11] = 0.2; s[o + 12] = flip ? 1 : 0; s[o + 13] = front ? 1 : 0;
    this.stats.smears++;
  }

  /** Schockwelle am Boden: zerrissene Druckfront in der Farbe des Schlags, darunter Staub (an Land) bzw. ein Schaumring (auf dem Wasser) */
  shockwave(pos: Vector3, radius: number, color = '#ffffff') {
    this.stats.waves++;
    const wet = pos.y < 1.2 && !battleFx().land(pos.x, pos.z);
    WO.cell = SIGN.shock; WO.pal = palOfHex(color); WO.a = 1; WO.delay = 0; WO.spin = 0;
    groundSigns().wave(pos.x, pos.y, pos.z, radius, 0.45, WO);
    // Refraktion: die Druckwelle verzerrt kurz das Bild (nur Grafikstufen mit Hitzeeffekt)
    if (radius >= 2.2) heatShared.add(pos.x, pos.y + 0.6, pos.z, radius * 0.9, Math.min(0.7, 0.25 + radius * 0.06), 0.5);
    if (wet) {
      WO.pal = VFX_PAL.water; WO.a = 0.8; WO.delay = 0.06;
      groundSigns().wave(pos.x, pos.y, pos.z, radius * 1.15, 0.8, WO);
      return;
    }
    if (radius >= 3) battleFx().dustWave(pos.x, pos.y, pos.z, radius * 0.7);
    this.dust.emit(Math.round((radius >= 3 ? 14 : 26) * this.scale), pos.x, pos.y + 0.2, pos.z, eo(radius * 2.2, 1.5, 0.8, DUST_COL, 2, 0.6));
  }

  /** Bodenriss nach schweren Schlägen: Decal, das sich ans Gelände legt und nach einigen Sekunden verblasst */
  crack(pos: Vector3, size: number) {
    // riesige Risse wirkten wie Spinnweben: Größe deckeln, damit die Spalten kräftig bleiben
    this.decals.spawn('crack', pos.x, pos.y, pos.z, Math.min(size, 8), '#ffffff', 4.5, 2);
  }

  /** Warnzeichen für Flächenangriffe: Zackenrand und Feuerfront, die beim Einschlag am Rand ankommt; `friend` = Wirkfläche der eigenen Seite */
  telegraph(pos: Vector3, radius: number, time: number, color = '#FF3A2A', friend = false) {
    TO.time = Math.max(0.05, time); TO.friend = friend; TO.pal = friend ? palOfHex(color) : VFX_PAL.warn;
    if (groundSigns().open('circle', pos.x, pos.y, pos.z, 0, radius, TO)) this.stats.tele++;
  }

  /** Farbige Partikel (Brand, Gift) */
  puffColor(pos: Vector3, color: string) {
    this.sparks.emit(1, pos.x + (Math.random() - 0.5) * 0.6, pos.y + Math.random(), pos.z + (Math.random() - 0.5) * 0.6, eo(0.4, 2.5, 0.6, TMP_COL.set(color).multiplyScalar(2.2), -1, 0.1));
  }

  /** Staubwolke (Rolle, Landung) */
  puff(pos: Vector3, n = 8) {
    this.dust.emit(Math.round(n * this.scale), pos.x, pos.y + 0.15, pos.z, eo(2, 1, 0.6, PUFF_COL, 1, 0.5));
  }

  /** Lebende Effekte (Prüfungen) */
  get alive(): number { return this.nSmear; }

  update(dt: number) {
    battleFx().daylight(this.decals.light);
    this.decals.update(dt);
    this.updateSmears(dt);
  }

  /** Abgelaufene Einträge eines Felds nach vorn zusammenschieben (an Ort und Stelle) */
  private static compact(arr: Float32Array, n: number, F: number, lifeAt: number): number {
    let w = 0;
    for (let i = 0; i < n; i++) {
      if (arr[i * F + lifeAt] <= 0) continue;
      if (w !== i) arr.copyWithin(w * F, i * F, i * F + F);
      w++;
    }
    return w;
  }

  private updateSmears(dt: number) {
    const s = this.smears, P = this.smearPool, arcA = this.smearArc.array as Float32Array;
    for (let i = 0; i < this.nSmear; i++) s[i * MF + 10] -= dt;
    this.nSmear = CombatFx.compact(s, this.nSmear, MF, 10);
    P.begin();
    for (let i = 0; i < this.nSmear; i++) {
      const o = i * MF, k = Math.max(0, s[o + 10] / s[o + 11]);
      const flip = s[o + 12] > 0.5, front = s[o + 13] > 0.5;
      // Ebene: waagrecht (tilt 0) bis senkrecht (π/2), Bogen öffnet nach vorn (wie früher: YXZ-Euler, danach rotateZ(π/2))
      _e.set(-Math.PI / 2 + s[o + 4], s[o + 3], front || flip ? Math.PI : 0, 'YXZ');
      _q.setFromEuler(_e).multiply(_qz);
      const r = Math.max(0.05, s[o + 5]);
      const slot = P.putTRS(s[o], s[o + 1], s[o + 2], _q, front && flip ? -r : r, r, r, s[o + 7], s[o + 8], s[o + 9]);
      if (slot < 0) break;
      arcA[slot * 3] = s[o + 6];
      arcA[slot * 3 + 1] = Math.min(1.6, (1 - k) * 2.6);
      arcA[slot * 3 + 2] = Math.min(1, k * 2.2);
    }
    P.end();
    if (P.n) { this.smearArc.clearUpdateRanges(); this.smearArc.addUpdateRange(0, P.n * 3); this.smearArc.needsUpdate = true; }
  }

  /**
   * Für das Vorwärmen der Shader: je Pool ein unsichtbar kleines Teil weit unter dem Meer (die Programme entstehen vor dem ersten Treffer).
   * Im nächsten Bild läuft es aus.
   */
  prewarm(x: number, z: number) {
    _v.set(x, -2000, z);
    this.smear(_v, 0, 0, 0.01, 1, '#000000');
    flipbooks().ensureBattle();
    this.update(0.001);
  }

  /** Alles sofort beenden (Szenenwechsel) */
  clear() {
    this.nSmear = 0;
    this.smearPool.clear();
  }

  dispose() {
    this.smearPool.dispose();
    void this.scene;
  }
}
