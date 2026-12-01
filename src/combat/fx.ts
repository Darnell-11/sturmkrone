// Kampfeffekte in der 3D-Szene: Trefferfunken, Schmier-Bögen der Schwerthiebe, Druckringe, Warnkreise, Partikel, Boden-Decals.
// 4.93A-Fix: alle sichtbaren Teile laufen über feste Instanz-Pools (`render/instancedFxPool.ts`) – früher entstand je Treffer ein neues
// Sprite samt geklontem Material, je Schwerthieb ein eigenes ShaderMaterial, je Druckring und Warnkreis ein neues MeshBasicMaterial (und je
// Effekt ein neuer Eintrag im Lebensliste-Array). Jetzt: vier Instanz-Netze mit geteilten Materialien, lebende Effekte in festen Feldern,
// keine Speicheranforderung im Kampf (Zero-GC) und höchstens vier Zeichenaufrufe für alle Kampfeffekte zusammen. Die Materialien teilen
// sich die Programme der Effekt-Schmiede (Textur × Eckpunktfarbe × Instanzfarbe, ein Durchgang); nur die Schmier-Bögen haben ihren
// eigenen Shader (instanziert statt je Hieb neu).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DoubleSide, Euler, MeshBasicMaterial, NormalBlending,
  Quaternion, RGBAFormat, RingGeometry, CircleGeometry, ShaderMaterial, Vector3, InstancedBufferAttribute, DynamicDrawUsage, type Scene,
} from 'three';
import type { FxKind } from '../data/combat';
import type { EmitOpts, ParticleSystem } from '../world/particles';
import { markShared } from '../render/dispose';
import { DecalSystem } from '../render/decals';
import { heatShared } from '../render/heat';
import { InstancedFxPool } from '../render/instancedFxPool';
import { singlePass } from '../render/shaderPool';

// Wiederverwendete Farben (Partikel und Materialien kopieren den Wert)
const TMP_COL = new Color();
const DUST_COL = new Color(0.9, 0.82, 0.65);
const PUFF_COL = new Color(0.92, 0.85, 0.7);

function canvasTex(size: number, draw: (ctx: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  // einmal gemalt, von allen Treffern geteilt – nie freigeben
  return markShared(new CanvasTexture(c));
}

let SPARK_TEX: CanvasTexture | null = null;
/** Anime-Trefferstern: spitze Strahlen und heller Kern (einmal gemalt, sobald das erste Kampfeffekt-System entsteht) */
function sparkTex(): CanvasTexture {
  if (SPARK_TEX) return SPARK_TEX;
  SPARK_TEX = canvasTex(128, (ctx, s) => {
    ctx.translate(s / 2, s / 2);
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 10; i++) {
      const long = i % 2 === 0 ? s * 0.48 : s * 0.3;
      ctx.save();
      ctx.rotate((i / 10) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(0, -long);
      ctx.lineTo(s * 0.045, 0);
      ctx.lineTo(-s * 0.045, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 0.22);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, s * 0.22, 0, Math.PI * 2); ctx.fill();
  });
  return SPARK_TEX;
}

let WHITE_TEX: DataTexture | null = null;
/** 1×1 weiße Textur: einfarbige Ringe und Kreise teilen so das Programm der Effekt-Schmiede (Textur × Eckpunktfarbe × Instanzfarbe) */
export function whiteTex(): DataTexture {
  if (WHITE_TEX) return WHITE_TEX;
  const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
  t.needsUpdate = true;
  WHITE_TEX = markShared(t);
  return WHITE_TEX;
}

/** Geometrie ohne Normalen, mit Eckpunktfarbe 1 (gleiche Attribut-Ausstattung wie die Grundformen der Effekt-Schmiede) */
function fxGeo(src: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', src.getAttribute('position'));
  g.setAttribute('uv', src.getAttribute('uv'));
  const n = src.getAttribute('position').count;
  g.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  if (src.index) g.setIndex(src.index);
  g.computeBoundingSphere();
  return markShared(g);
}

/** Viereck x, y ∈ [−0,5, 0,5] für Sterne */
function quadGeo(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(1), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return markShared(g);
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
  void main(){
    // UV begrenzen: am Innenrand entstehen durch Rundung winzige negative Werte, und pow(negativ, 2.4)
    // ergibt NaN – das hat die Nachbearbeitung (Bloom) übers ganze Bild verschmiert (schwarzer Bildschirm)
    vec2 uv = clamp(vUv, 0.0, 1.0);
    float a = uv.x;           // 0 = Anfang, 1 = Ende des Bogens
    float d = vProg - a;
    if (d < 0.0) discard;
    float trail = 1.0 - smoothstep(0.0, 0.5, d);
    // Sichel: außen (Klingenspitze) hell und scharf, nach innen weich auslaufend
    float body = pow(max(uv.y, 1e-4), 2.4) * (1.0 - smoothstep(0.93, 1.0, uv.y));
    float rim = smoothstep(0.82, 0.93, uv.y) * (1.0 - smoothstep(0.93, 1.0, uv.y));
    vec3 c = mix(vCol, vec3(1.0), rim);
    gl_FragColor = vec4(c * 1.25, clamp((body * 0.8 + rim * 0.6) * trail * vAlpha, 0.0, 1.0));
  }`;

/** Größe der festen Felder je Effektart */
export const COMBAT_FX_CAP = { stars: 96, smears: 32, waves: 32, tele: 32 } as const;

// Felder je lebendem Effekt (Struktur aus Feldern statt Objekten: kein neues Objekt je Treffer)
const SF = 11; // Stern: x y z size life max rot r g b weiß
const MF = 14; // Bogen: x y z yaw tilt range arc r g b life max flip front
const WF = 9;  // Ring: x y z radius r g b life max
const TF = 9;  // Warnkreis: x y z radius r g b life max

const _q = new Quaternion();
const _qz = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
const _qx = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
const _e = new Euler(0, 0, 0, 'YXZ');
const _r = new Vector3();
const _u = new Vector3();
const _f = new Vector3();
const _v = new Vector3();
/** wiederverwendete Partikel-Optionen (der Partikel-Pool liest sie sofort) */
const EO: EmitOpts = { speed: 0, up: 0, life: 0, color: new Color(), gravity: 0, spread: 0.3 };
const eo = (speed: number, up: number, life: number, color: Color, gravity: number, spread: number): EmitOpts => {
  EO.speed = speed; EO.up = up; EO.life = life; EO.color = color; EO.gravity = gravity; EO.spread = spread; EO.size = undefined; EO.vx = undefined; EO.vz = undefined;
  return EO;
};

/** Kamera für die Ausrichtung der Sterne (Lage und Drehung, je Bild gelesen) */
export interface CombatFxCamera { readonly position: Vector3; readonly quaternion: Quaternion }

/** Alle Kampfeffekte in der 3D-Szene. Menge richtet sich nach der Grafikstufe. */
export class CombatFx {
  scale = 1;
  /** Kamera der Szene (Sterne drehen sich zu ihr); ohne Kamera stehen sie in der XY-Ebene */
  cam: CombatFxCamera | null = null;

  /** Boden-Decals (Risse, Brandflecken, Frost, Siegel) – die Welt setzt die Bodenhöhe */
  readonly decals: DecalSystem;

  private readonly starPool: InstancedFxPool;
  private readonly smearPool: InstancedFxPool;
  private readonly wavePool: InstancedFxPool;
  private readonly ringPool: InstancedFxPool;
  private readonly fillPool: InstancedFxPool;
  private readonly smearArc: InstancedBufferAttribute;
  private readonly stars = new Float32Array(COMBAT_FX_CAP.stars * SF);
  private readonly smears = new Float32Array(COMBAT_FX_CAP.smears * MF);
  private readonly waves = new Float32Array(COMBAT_FX_CAP.waves * WF);
  private readonly teles = new Float32Array(COMBAT_FX_CAP.tele * TF);
  private nStar = 0; private nSmear = 0; private nWave = 0; private nTele = 0;
  /** Zähler (Prüfungen): erzeugte Effekte je Art */
  readonly stats = { stars: 0, smears: 0, waves: 0, tele: 0 };

  constructor(private scene: Scene, private sparks: ParticleSystem, private dust: ParticleSystem) {
    this.decals = new DecalSystem(scene);
    const add = (map: CanvasTexture | DataTexture) => singlePass(markShared(new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide, fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending })));
    const norm = (opacity: number) => singlePass(markShared(new MeshBasicMaterial({ map: whiteTex(), vertexColors: true, side: DoubleSide, fog: false, transparent: true, depthWrite: false, blending: NormalBlending, opacity })));
    this.starPool = new InstancedFxPool(quadGeo(), add(sparkTex()), COMBAT_FX_CAP.stars, 'fx-hitstar', 10);
    this.wavePool = new InstancedFxPool(fxGeo(new RingGeometry(0.8, 1, 48)), add(whiteTex()), COMBAT_FX_CAP.waves, 'fx-wave', 9);
    this.ringPool = new InstancedFxPool(fxGeo(new RingGeometry(0.92, 1, 48)), norm(0.9), COMBAT_FX_CAP.tele, 'fx-tele', 9);
    this.fillPool = new InstancedFxPool(fxGeo(new CircleGeometry(1, 48)), norm(0.25), COMBAT_FX_CAP.tele, 'fx-telefill', 9);
    const smearMat = singlePass(markShared(new ShaderMaterial({
      vertexShader: SMEAR_VERT, fragmentShader: SMEAR_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide,
    })));
    const strip = smearStripGeo();
    this.smearPool = new InstancedFxPool(strip, smearMat, COMBAT_FX_CAP.smears, 'fx-smear', 9);
    this.smearArc = new InstancedBufferAttribute(new Float32Array(COMBAT_FX_CAP.smears * 3), 3);
    this.smearArc.setUsage(DynamicDrawUsage);
    strip.setAttribute('aArc', this.smearArc);
    for (const p of [this.starPool, this.smearPool, this.wavePool, this.ringPool, this.fillPool]) scene.add(p.mesh);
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

  private addStar(x: number, y: number, z: number, size: number, life: number, rot: number, r: number, g: number, b: number) {
    const i = this.slot(this.stars, this.nStar, COMBAT_FX_CAP.stars, SF, 4);
    if (i === this.nStar) this.nStar++;
    const s = this.stars, o = i * SF;
    s[o] = x; s[o + 1] = y; s[o + 2] = z; s[o + 3] = size; s[o + 4] = life; s[o + 5] = life; s[o + 6] = rot; s[o + 7] = r; s[o + 8] = g; s[o + 9] = b; s[o + 10] = 0;
    this.stats.stars++;
  }

  /** Trefferfunke am Trefferpunkt: farbiger Stern, darüber ein weißer, um 45° gedreht (mehr Punch), dazu Funken */
  hit(pos: Vector3, kind: FxKind, color: string, big = false) {
    const c = TMP_COL.set(color);
    const k = kind === 'magic' ? 3 : 2.2;
    const size = big ? 3.2 : kind === 'punch' ? 1.6 : 2.0;
    const rot = Math.random() * Math.PI;
    this.addStar(pos.x, pos.y, pos.z, size, 0.16, rot, c.r * k, c.g * k, c.b * k);
    this.addStar(pos.x, pos.y, pos.z, size * 0.6, 0.1, rot + Math.PI / 4, 3, 3, 3);
    this.sparks.emit(big ? 22 : 12, pos.x, pos.y, pos.z, eo(big ? 11 : 8, 4, 0.35, c.multiplyScalar(1.6), 12, 0.2));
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

  /** Schockwelle am Boden */
  shockwave(pos: Vector3, radius: number, color = '#ffffff') {
    const i = this.slot(this.waves, this.nWave, COMBAT_FX_CAP.waves, WF, 7);
    if (i === this.nWave) this.nWave++;
    const c = TMP_COL.set(color), s = this.waves, o = i * WF;
    s[o] = pos.x; s[o + 1] = pos.y + 0.08; s[o + 2] = pos.z; s[o + 3] = radius; s[o + 4] = c.r * 2; s[o + 5] = c.g * 2; s[o + 6] = c.b * 2; s[o + 7] = 0.45; s[o + 8] = 0.45;
    this.stats.waves++;
    // Refraktion: die Druckwelle verzerrt kurz das Bild (nur Grafikstufen mit Hitzeeffekt)
    if (radius >= 2.2) heatShared.add(pos.x, pos.y + 0.6, pos.z, radius * 0.9, Math.min(0.7, 0.25 + radius * 0.06), 0.5);
    this.dust.emit(Math.round(26 * this.scale), pos.x, pos.y + 0.2, pos.z, eo(radius * 2.2, 1.5, 0.8, DUST_COL, 2, 0.6));
  }

  /** Bodenriss nach schweren Schlägen: Decal, das sich ans Gelände legt und nach einigen Sekunden verblasst */
  crack(pos: Vector3, size: number) {
    // riesige Risse wirkten wie Spinnweben: Größe deckeln, damit die Spalten kräftig bleiben
    this.decals.spawn('crack', pos.x, pos.y, pos.z, Math.min(size, 8), '#ffffff', 4.5, 2);
  }

  /** Warnkreis für Flächenangriffe; füllt sich bis zum Einschlag */
  telegraph(pos: Vector3, radius: number, time: number, color = '#FF3A2A') {
    const i = this.slot(this.teles, this.nTele, COMBAT_FX_CAP.tele, TF, 7);
    if (i === this.nTele) this.nTele++;
    const c = TMP_COL.set(color), s = this.teles, o = i * TF;
    s[o] = pos.x; s[o + 1] = pos.y; s[o + 2] = pos.z; s[o + 3] = radius; s[o + 4] = c.r; s[o + 5] = c.g; s[o + 6] = c.b; s[o + 7] = Math.max(0.05, time); s[o + 8] = Math.max(0.05, time);
    this.stats.tele++;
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
  get alive(): number { return this.nStar + this.nSmear + this.nWave + this.nTele; }

  update(dt: number) {
    this.decals.update(dt);
    this.updateStars(dt);
    this.updateSmears(dt);
    this.updateWaves(dt);
    this.updateTele(dt);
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

  private updateStars(dt: number) {
    const s = this.stars, P = this.starPool;
    for (let i = 0; i < this.nStar; i++) s[i * SF + 4] -= dt;
    this.nStar = CombatFx.compact(s, this.nStar, SF, 4);
    P.begin();
    if (this.nStar) {
      // Kamera-Achsen einmal je Bild (rechts, oben, vorn)
      const cam = this.cam;
      if (cam) { _r.set(1, 0, 0).applyQuaternion(cam.quaternion); _u.set(0, 1, 0).applyQuaternion(cam.quaternion); _f.set(0, 0, 1).applyQuaternion(cam.quaternion); }
      else { _r.set(1, 0, 0); _u.set(0, 1, 0); _f.set(0, 0, 1); }
      for (let i = 0; i < this.nStar; i++) {
        const o = i * SF, k = Math.max(0, s[o + 4] / s[o + 5]);
        const sz = s[o + 3] * (0.4 + (1 - k) * 0.9);
        const ca = Math.cos(s[o + 6]) * sz, sa = Math.sin(s[o + 6]) * sz;
        // Viereck in der Bildebene, um `rot` gedreht; additiv: Ausblenden über die Farbe
        P.putAxes(
          _r.x * ca + _u.x * sa, _r.y * ca + _u.y * sa, _r.z * ca + _u.z * sa,
          -_r.x * sa + _u.x * ca, -_r.y * sa + _u.y * ca, -_r.z * sa + _u.z * ca,
          _f.x * sz, _f.y * sz, _f.z * sz,
          s[o], s[o + 1], s[o + 2], s[o + 7] * k, s[o + 8] * k, s[o + 9] * k,
        );
      }
    }
    P.end();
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

  private updateWaves(dt: number) {
    const s = this.waves, P = this.wavePool;
    for (let i = 0; i < this.nWave; i++) s[i * WF + 7] -= dt;
    this.nWave = CombatFx.compact(s, this.nWave, WF, 7);
    P.begin();
    for (let i = 0; i < this.nWave; i++) {
      const o = i * WF, k = Math.max(0, s[o + 7] / s[o + 8]);
      const sc = 0.5 + (1 - k) * s[o + 3];
      P.putTRS(s[o], s[o + 1], s[o + 2], _qx, sc, sc, sc, s[o + 4] * k, s[o + 5] * k, s[o + 6] * k);
    }
    P.end();
  }

  private updateTele(dt: number) {
    const s = this.teles, R = this.ringPool, F = this.fillPool;
    for (let i = 0; i < this.nTele; i++) s[i * TF + 7] -= dt;
    this.nTele = CombatFx.compact(s, this.nTele, TF, 7);
    R.begin(); F.begin();
    for (let i = 0; i < this.nTele; i++) {
      const o = i * TF, life = s[o + 7], k = Math.max(0, life / s[o + 8]);
      const rad = s[o + 3];
      // Ring pulsiert (früher über die Deckkraft 0,5 … 0,9, jetzt über die Helligkeit), die Füllung wächst bis zum Einschlag
      const pulse = (0.5 + 0.4 * Math.sin(life * 30)) / 0.9 * 1.5;
      R.putTRS(s[o], s[o + 1] + 0.06, s[o + 2], _qx, rad, rad, rad, s[o + 4] * pulse, s[o + 5] * pulse, s[o + 6] * pulse);
      const f = Math.max(0.01, (1 - k)) * rad;
      F.putTRS(s[o], s[o + 1] + 0.05, s[o + 2], _qx, f, f, f, s[o + 4], s[o + 5], s[o + 6]);
    }
    R.end(); F.end();
  }

  /**
   * Für das Vorwärmen der Shader: je Pool ein unsichtbar kleines Teil weit unter dem Meer (die Programme entstehen vor dem ersten Treffer).
   * Im nächsten Bild läuft es aus.
   */
  prewarm(x: number, z: number) {
    _v.set(x, -2000, z);
    this.addStar(_v.x, _v.y, _v.z, 0.01, 0.05, 0, 0, 0, 0);
    this.smear(_v, 0, 0, 0.01, 1, '#000000');
    this.shockwave(_v, 0.01, '#000000');
    this.telegraph(_v, 0.01, 0.05, '#000000');
    this.update(0.001);
  }

  /** Alles sofort beenden (Szenenwechsel) */
  clear() {
    this.nStar = this.nSmear = this.nWave = this.nTele = 0;
    for (const p of [this.starPool, this.smearPool, this.wavePool, this.ringPool, this.fillPool]) p.clear();
  }

  dispose() {
    for (const p of [this.starPool, this.smearPool, this.wavePool, this.ringPool, this.fillPool]) p.dispose();
    void this.scene;
  }
}
