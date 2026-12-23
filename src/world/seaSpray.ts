import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  type Scene,
} from 'three';
import { fogUniforms } from '../render/atmosphere';
import { markShared } from '../render/dispose';

/**
 * Gischtfahnen auf rauer See (4.4B): bei Sturm und starkem Seegang reißt der Wind Gischt von den hohen Wellenkämmen und trägt sie als
 * weiche Schleier davon. Keine runden Partikel (das sah aus wie weiße Kugelhaufen), sondern große, ausgefranste, halbdurchsichtige Bahnen,
 * die sich in Flugrichtung strecken, beim Davonwehen wachsen und ausdünnen.
 *
 * Ein Zeichenaufruf für alle (instanziert, Lage und Bewegung je Instanz als Attribut, Ausrichtung zur Kamera im Shader), alle Felder fest
 * angelegt – im Spiel entsteht nichts Neues. Licht und Farbe setzt `SeaWorld` je Bild (Horizont, Sonne).
 */
const MAX = 240;
/** Bodenhöhe für Gischt auf See: weit unter jeder Welle (kein Ausblenden) */
const SEA_FLOOR = -1e4;
/** Fallbeschleunigung verwehter Schleier und die Grenze, ab der ein Schleier als Strahl gilt (m/s²) */
const DRIFT = 2.4, JET = 5;

/**
 * 4.9.8a-Rescue: Gischt nah an der Kamera. Im Orkan fliegt die Bug-Gischt quer über das Deck und damit durch die Kamera – ein bis zu 8 m
 * großer Schleier 2 m vor der Linse füllte das halbe Bild als weißer Fleck. Auf der CPU (kein Shader-Wechsel): unter `fade0` m Abstand
 * unsichtbar, ab `fade1` m voll, dazwischen weich; die Größe höchstens `sizeK` × Abstand (der Schleier deckt nie mehr als einen schmalen
 * Bildwinkel). Ferne Gischt und die Regendichte bleiben unverändert.
 */
export const SPRAY_NEAR = { fade0: 4, fade1: 10, sizeK: 0.3 } as const;
/** Deckkraft-Faktor nach Abstand zur Kamera (0 … 1, weich) */
export function sprayNearK(d: number): number {
  const k = Math.min(1, Math.max(0, (d - SPRAY_NEAR.fade0) / (SPRAY_NEAR.fade1 - SPRAY_NEAR.fade0)));
  return k * k * (3 - 2 * k);
}
/** Größte Schleiergröße (m) im Abstand d zur Kamera */
export function sprayMaxSize(d: number): number { return d * SPRAY_NEAR.sizeK; }

/**
 * 4.9.8a-Wall-Fix: aus der seitlichen Schiffs-Kamera (~38 m) wirkten große Schleier als harte, fleckige weiße Scheiben ums Schiff. Große
 * Schleier sind dünner Nebel: ab `thin` m Größe sinkt die Deckkraft mit √(thin / Größe) (eine 7,8-m-Fahne hat ~58 %), kleine bleiben wie sie
 * sind. Dazu läuft der Umriss im Shader ohne Plateau weich aus, und das Rauschen dünnt nur aus statt den Rand hart abzuschneiden.
 */
export const SPRAY_SOFT = { thin: 2.6 } as const;
/** Deckkraft-Faktor im geschlossenen Raum (`shelter` 0 … 1 → 1 … 0; ab 0,98 ganz aus) */
export function sprayShelterK(shelter: number): number { return shelter >= 0.98 ? 0 : 1 - Math.min(1, Math.max(0, shelter)); }
/** Deckkraft-Faktor nach Schleiergröße (0 … 1) */
export function sprayThinK(size: number): number { return size <= SPRAY_SOFT.thin ? 1 : Math.sqrt(SPRAY_SOFT.thin / size); }

const VERT_PARS = /* glsl */ `
  attribute vec4 aP;    // Mitte (xyz) und Größe (m); negativ = Vorhang aus feinen Wasserfäden
  attribute vec4 aV;    // Flugrichtung (xyz, m/s) und Deckkraft
  attribute float aSeed;
  attribute float aFloor; // Bodenhöhe unter dem Schleier (Welt-y; auf See weit darunter)
  varying vec2 vSprUv;
  varying float vSprA;
  varying float vSprSeed;
  varying float vSprH;
  varying float vSprT;
`;
const VERT_MAIN = /* glsl */ `
  vSprUv = uv;
  vSprA = aV.w;
  vSprSeed = aSeed;
  vec4 mvPosition = viewMatrix * vec4(aP.xyz, 1.0);
  // in Flugrichtung gestreckt (Bildebene), quer dazu schmaler: eine Fahne statt eines Balls
  vec2 vv = (viewMatrix * vec4(aV.xyz, 0.0)).xy;
  float sp = length(vv);
  // Update 6.0: fliegt die Gischt auf die Kamera zu, bleibt in der Bildebene nur ihr Steigen übrig – sie stand dann als senkrechte weiße Kapsel
  // über dem Wasser. Dann liegt die Fahne quer über dem Kamm (waagrecht)
  vec2 dir = normalize(mix(vec2(vv.x < 0.0 ? -1.0 : 1.0, 0.0), vv / max(sp, 1e-3), smoothstep(0.45, 0.85, sp / max(length(aV.xyz), 1e-3))) + vec2(1e-4, 0.0));
  vec2 perp = vec2(-dir.y, dir.x);
  // 4.9.8a-Wall-Fix: höchstens 2,4-fach gestreckt (vorher 3,2: quer übers Deck fliegende Schleier wurden von der Seite zu langen weißen Strichen)
  float stretch = 1.0 + min(sp * 0.16, 1.4);
  // Update 6.0: ablaufendes Wasser (Fluke, Rücken des Wals): ein Fleck trägt ein Bündel feiner Fäden in Fallrichtung
  vSprT = aP.w < 0.0 ? 1.0 : 0.0;
  float sz = abs(aP.w);
  vec2 off = dir * position.x * sz * stretch + perp * position.y * sz * mix(0.62, 0.95, vSprT);
  mvPosition.xy += off;
  // 4.9.8a-Hotfix: Höhe dieser Ecke über dem Boden in Weltkoordinaten (Bildebenen-Versatz zurück in die Welt: Zeilen der Kameradrehung)
  vSprH = aP.y + viewMatrix[1][0] * off.x + viewMatrix[1][1] * off.y - aFloor;
  gl_Position = projectionMatrix * mvPosition;
`;
const FRAG_PARS = /* glsl */ `
  varying vec2 vSprUv;
  varying float vSprA;
  varying float vSprSeed;
  varying float vSprH;
  varying float vSprT;
  float sprH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float sprN(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(sprH(i), sprH(i + vec2(1.0, 0.0)), f.x), mix(sprH(i + vec2(0.0, 1.0)), sprH(i + vec2(1.0, 1.0)), f.x), f.y); }
`;
const FRAG_ALPHA = /* glsl */ `
  {
    // weicher, zur Fahne gestreckter Fleck mit ausgefranstem Rand und Löchern (Gischt ist Nebel aus Tröpfchen, keine Fläche)
    vec2 q = vSprUv * 2.0 - 1.0;
    float r = length(q * vec2(1.0, 1.25));
    // 4.9.8a-Wall-Fix: ohne Plateau, quadratisch weich zum Rand (vorher volle Deckkraft bis r = 0,25: aus 38 m harte Scheiben)
    float body = 1.0 - smoothstep(0.0, 1.0, r);
    body *= body;
    vec2 np = vSprUv * vec2(3.2, 2.2) + vSprSeed * 17.0;
    float n = sprN(np) * 0.55 + sprN(np * 2.3 + 4.1) * 0.3 + sprN(np * 5.1 + 9.7) * 0.15;
    // 4.9.8a-Wall-Fix: das Rauschen dünnt nur aus (Dichte 0,3 … 1) statt den Umriss als Schwelle hart zu schneiden
    // 4.9.8a-Hotfix: über dem Boden weich auslaufen (Gischtschleier in den Gassen schnitten sonst mit harter Kante in das Pflaster)
    float a = body * mix(0.3, 1.0, smoothstep(0.2, 0.8, n)) * vSprA * smoothstep(0.0, 0.9, vSprH);
    if (vSprT > 0.5) {
      // Wasserfäden: Bündel verschiedener Stärke, die sich im Fallen wiegen, zusammenlaufen und zum unteren Ende hin zu Tropfen aufreißen; dazwischen
      // hängt ein dünner Schleier. Gleich breite, gleich ferne Fäden sahen wie ein Kamm aus
      float fx = vSprUv.x, dn = 1.0 - fx;
      float cr = vSprUv.y * 4.6 + vSprSeed * 91.0 + 0.55 * (sprN(vec2(fx * 1.9 + vSprSeed * 13.0, vSprUv.y * 2.3)) - 0.5);
      float cl = sprN(vec2(cr, fx * 0.7 + vSprSeed * 23.0)), fi = sprN(vec2(cr * 3.7 + 5.0, fx * 2.1 + vSprSeed * 11.0));
      float bd = sprN(vec2(cr * 5.3 + 9.0, fx * 15.0 + vSprSeed * 47.0));
      float th = cl * 0.5 + fi * 0.36 + mix(0.07, bd * 0.34 - 0.08, smoothstep(0.35, 0.9, fx));
      float ends = smoothstep(1.0, 0.25, abs(q.x)), rim = smoothstep(1.0, 0.3, abs(q.y));
      a = (smoothstep(0.52, 0.80, th) * (0.55 + 0.45 * fi) + 0.16 * smoothstep(0.2, 0.7, cl) * dn) * ends * rim * vSprA * smoothstep(0.0, 0.6 + 0.8 * fi, vSprH); // jeder Faden endet auf eigener Höhe, sonst schneidet das Wasser das Bündel gerade ab
    }
    if (a < 0.01) discard;
    diffuseColor.a *= a;
  }
`;

export class SeaSpray {
  readonly mesh: Mesh;
  /** Licht der Gischt (Horizont und Sonne, setzt SeaWorld je Bild) */
  readonly color: Color;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly aP: InstancedBufferAttribute;
  private readonly aV: InstancedBufferAttribute;
  private readonly age = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);
  private readonly size0 = new Float32Array(MAX);
  private readonly alpha0 = new Float32Array(MAX);
  private readonly floorY = new Float32Array(MAX).fill(SEA_FLOOR);
  /** Fallbeschleunigung (m/s²); über `JET` ist der Schleier Teil einer Wassersäule und bleibt bis kurz vor dem Ende dicht */
  private readonly fall = new Float32Array(MAX).fill(DRIFT);
  private readonly aFloor: InstancedBufferAttribute;
  private next = 0;
  /** Deckkraft der vom Wind abgerissenen Fahnen (Startbildschirm); Wassersäulen (`jet`) bleiben unberührt */
  dim = 1;
  /** Anteil der Grafikstufe (Teilchenfaktor) */
  scale = 1;

  constructor(scene: Scene) {
    const quad = new PlaneGeometry(1, 1);
    const geo = new InstancedBufferGeometry();
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    geo.setAttribute('uv', quad.getAttribute('uv'));
    this.p = new Float32Array(MAX * 4);
    this.v = new Float32Array(MAX * 4);
    this.aP = new InstancedBufferAttribute(this.p, 4).setUsage(DynamicDrawUsage);
    this.aV = new InstancedBufferAttribute(this.v, 4).setUsage(DynamicDrawUsage);
    const seed = new Float32Array(MAX);
    for (let i = 0; i < MAX; i++) seed[i] = (i * 0.618034) % 1;
    geo.setAttribute('aP', this.aP);
    geo.setAttribute('aV', this.aV);
    geo.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1));
    this.aFloor = new InstancedBufferAttribute(this.floorY, 1).setUsage(DynamicDrawUsage);
    geo.setAttribute('aFloor', this.aFloor);
    geo.instanceCount = MAX;
    const mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: NormalBlending, fog: true });
    this.color = mat.color;
    mat.onBeforeCompile = (sh) => {
      fogUniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <project_vertex>', VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n' + FRAG_ALPHA);
    };
    mat.customProgramCacheKey = () => 'sk-seaspray1';
    this.mesh = new Mesh(geo, markShared(mat));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'seaSpray';
    this.mesh.layers.set(1); // nicht im Planar-Spiegelbild des Meeres (NO_MIRROR_LAYER)
    scene.add(this.mesh);
  }

  /**
   * Eine Gischtfahne von einem Wellenkamm (x, y, z) mit Windgeschwindigkeit (wx, wz); `floor` = Boden darunter (an Land: weiches Auslaufen),
   * `alphaK` = Deckkraft-Faktor (Schleier in den Gassen sind dünner: vor Hauswänden spiegelt sie sonst die nasse Straße als milchige Fläche
   * mit den harten Umrissen der Wand); `sizeK` = Größe (kleine Schleier, die zusammen eine Fahne über dem Kamm bilden)
   */
  emit(x: number, y: number, z: number, wx: number, wz: number, rough: number, floor = SEA_FLOOR, alphaK = 1, sizeK = 1) {
    const i = this.next;
    if (this.floorY[i] !== floor) { this.floorY[i] = floor; this.aFloor.needsUpdate = true; }
    this.next = (this.next + 1) % MAX;
    const r = Math.random();
    this.p[i * 4] = x; this.p[i * 4 + 1] = y; this.p[i * 4 + 2] = z;
    this.v[i * 4] = wx * (0.8 + 0.4 * r); this.v[i * 4 + 1] = 1.2 + 2.2 * rough * Math.random(); this.v[i * 4 + 2] = wz * (0.8 + 0.4 * r);
    this.age[i] = 0;
    this.life[i] = 1.6 + 1.4 * Math.random();
    this.size0[i] = (1.6 + 2.6 * rough * (0.6 + 0.4 * Math.random())) * sizeK;
    this.alpha0[i] = (0.5 + 0.35 * rough) * alphaK * this.dim;
    this.fall[i] = DRIFT;
  }

  /** Ein Schleier einer Wassersäule (Kugeleinschlag): eigene Geschwindigkeit, Größe, Dauer, Deckkraft und Fallbeschleunigung; `floor` = Höhe, zu der er weich ausläuft; negative Größe = Vorhang aus feinen Wasserfäden */
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, alpha: number, fall: number, floor = SEA_FLOOR) {
    const i = this.next, k = i * 4;
    if (this.floorY[i] !== floor) { this.floorY[i] = floor; this.aFloor.needsUpdate = true; }
    this.next = (this.next + 1) % MAX;
    this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z;
    this.v[k] = vx; this.v[k + 1] = vy; this.v[k + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.size0[i] = size; this.alpha0[i] = alpha; this.fall[i] = fall;
  }

  /**
   * Je Bild: fliegen lassen, wachsen, ausdünnen; `cam` = Kameraort (4.9.8a-Rescue: nahe Schleier blenden aus und bleiben klein);
   * `shelter` = 0 … 1 geschlossener Raum um die Kamera (4.9.8c-1: im Unterdeck flogen die Deck-Schleier quer durch den Raum – dort keine Gischt,
   * wie kein Regen). Nur die Deckkraft auf der CPU, kein Shader-Wechsel.
   */
  update(dt: number, cam?: { readonly x: number; readonly y: number; readonly z: number }, shelter = 0) {
    const p = this.p, v = this.v;
    const drag = Math.exp(-dt * 0.6);
    const keep = sprayShelterK(shelter);
    // 4.9.8c-2: ganz geschützt (Unterdeck, Kajüte) zeichnet die Gischt gar nicht – unsichtbare Schleier mit Deckkraft 0 veränderten über die
    // Bildnachbearbeitung noch einzelne Pixel (Sichtbarkeit wechseln kostet kein Programm)
    this.mesh.visible = keep > 0;
    for (let i = 0; i < MAX; i++) {
      const L = this.life[i];
      if (L <= 0) continue;
      const a = (this.age[i] += dt);
      if (a >= L) { this.life[i] = 0; v[i * 4 + 3] = 0; p[i * 4 + 3] = 0; continue; }
      const t = a / L;
      v[i * 4 + 1] -= this.fall[i] * dt;
      v[i * 4] *= drag; v[i * 4 + 2] *= drag;
      p[i * 4] += v[i * 4] * dt; p[i * 4 + 1] += v[i * 4 + 1] * dt; p[i * 4 + 2] += v[i * 4 + 2] * dt;
      const thread = this.size0[i] < 0;
      let size = thread ? -this.size0[i] * (0.8 + 0.5 * t) : this.size0[i] * (0.55 + 1.3 * t);
      // schnell sichtbar, langsam ausdünnend
      let alpha = this.alpha0[i] * (this.fall[i] > JET ? Math.min(1, t * 14) * (1 - t * t) : Math.min(1, t * 7) * (1 - t) * (1 - t));
      // 4.9.8a-Wall-Fix: große Schleier sind dünner (nach der Kamera-Deckelung unten noch einmal: dann zählt die gezeichnete Größe)
      if (cam) {
        const d = Math.hypot(p[i * 4] - cam.x, p[i * 4 + 1] - cam.y, p[i * 4 + 2] - cam.z);
        alpha *= sprayNearK(d);
        size = Math.min(size, sprayMaxSize(d));
      }
      alpha *= sprayThinK(size) * keep;
      p[i * 4 + 3] = thread ? -size : size;
      v[i * 4 + 3] = alpha;
    }
    this.aP.needsUpdate = true;
    this.aV.needsUpdate = true;
  }
}
