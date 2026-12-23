// Darstellung des lebendigen Meeres (Phase 4.3C): Schaumlinien der Windstraßen, Horizont-Signale der Welt-Ereignisse (goldene Leuchtraketen, schwarze
// Rauchfahnen, kreisende Möwen über Treibgut, Wasserhosen über den Weltbossen). Wandernde Wetterzellen zeichnet seit 6.0 der Himmel (Wolkentürme, Regenvorhang, Nebelbank im Dunst): diese
// Klasse trägt nur ihre Lage in `skyCells` ein (render/atmosphere.ts) – nie wieder Zylinder, Scheiben oder Kugeln über der See.
//
// Alles ist beim Start angelegt und wird nur ein- und ausgeblendet (Objekt-Pools, keine Netze und Materialien zur Laufzeit): so übersetzt der Ladebildschirm
// alle Shader vor (`prewarm`), und das Auftauchen eines Ereignisses kostet kein Bild. Je Bild entstehen keine neuen Objekte (Arbeitsvektoren im Modul).
// Die Daten kommen aus dem reinen `WorldEventState` (world/worldEventDirector.ts); diese Klasse liest sie nur.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, CustomBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh,
  Euler, InstancedBufferAttribute, Matrix4, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, Points, PointsMaterial, Quaternion, SrcAlphaFactor, Vector3, ZeroFactor,
  type Camera, type Scene, type Texture,
} from 'three';
import { FACTIONS, type FactionId } from '../data/factions';
import { FOAM_GLSL, GERSTNER_GLSL } from './ocean';
import type { CurrentLane } from './oceanCurrents';
import type { WorldEvent, WorldEventState } from './worldEventDirector';
import type { SmokeSystem } from './smoke';
import { markShared } from '../render/dispose';
import { createGulls } from './gull';
import { EventPropField } from './eventProps';
import { RAFT, raftField } from './raft600';
import type { DriftRaft } from './life';
import { FarBattle, type FarSite } from './farBattle';
import { FarFleet } from './farFleet';
import { NO_MIRROR_LAYER } from '../render/planarReflection';
import type { HarborAssets } from './harbor496d';
import { CASTAWAY_POSES, CastawayCrowd } from '../entities/troops/troopRender';
import { SKY_CELLS, skyCells } from '../render/atmosphere';
import { DIRECTOR, WRECK, blockadeHulk } from '../data/seaEvents';
import { glowHub, makeEmitter, type GlowEmitter } from '../render/glow';
import { clamp01, smoothstep } from '../core/mathUtil';
import { pointSizeUniform } from '../render/planarReflection';
import { FLARE_BURST, flareSpark, type FlareSpark } from './flareBurst';

/** Uniforms des Ozeans, die die Schaumlinien mitbenutzen (Zeit, Wellenhöhe, Kamera): so liegen sie auf denselben Wellen */
export interface OceanUniformRefs { uTime: { value: number }; uWaveScale: { value: number }; uCamPos: { value: Vector3 }; uFoamN: { value: Texture } }

/** Was die Darstellung je Bild von der Welt braucht */
export interface ViewHost {
  heightAt(x: number, z: number): number;
  /** Tageslicht 0 (Nacht) … 1 */
  light: number;
  /** Blitz-Helligkeit 0 … 1 (Wasserhosen leuchten auf) */
  flash: number;
  /** Dunst: Farbe des Horizonts und Sichtweite (m); ferne Wasserhosen verblassen darin wie Inseln am Horizont */
  fogColor: Color;
  fogFar: number;
  /** 6.0: Schlachten im Krieg der Mächte, die nur als Daten laufen (Blitze, Rauch und Donner am Horizont) */
  farSites?: readonly FarSite[];
  /** 6.0: Schiffe echter Schlachten samt Flagge: alle paar Sekunden ein Leuchtsignal über einem davon */
  signals?: readonly { x: number; z: number; power: FactionId | null; seed: number }[];
  /** 6.0: einzelne Flöße abseits der Ereignisse (`SeaLife.rafts`) */
  drift?: readonly DriftRaft[];
  /** 6.0: Schaumspur in die Spurkarte der See (Strecke, halbe Breite, Schaum) */
  foam?(ax: number, az: number, bx: number, bz: number, r: number, foam: number): void;
}

// Arbeitsobjekte (nichts je Bild neu anlegen)
const _m = new Matrix4();
const _q = new Quaternion();
const _v = new Vector3();
const _spark: FlareSpark = { x: 0, y: 0, z: 0, k: 0, s: 1 };
const _s = new Vector3();
const _e = new Euler(0, 0, 0, 'YXZ');
const NO_SITES: readonly FarSite[] = [];

/** Normal mischen, ohne den Alpha-Kanal zu verändern (er markiert Wasser für Konturen und Schattierung) */
const MIX_KEEP_ALPHA = { blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** Wie frontal eine Fläche zur Kamera steht (0 = Silhouette, 1 = frontal): für weiche Seitenränder von Wolkenwänden und Wirbeln */
const FACE_GLSL = /* glsl */ `
  float skFace() {
    vec3 wn = normalize(mat3(modelMatrix) * normal);
    vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
    return abs(dot(wn, normalize(cameraPosition - wp)));
  }`;
const VORTEX_COL = new Color('#2A2F38');
/** Höhe der Wasserhose (m): bis in die Wolkenbasis */
const VORTEX_TOP = 880;

const MAX_FLARE_PTS = 900;
const FLARE_PERIOD = 7;
/** Möwen je Schwarm; Schwärme zugleich: Treibgut, Trümmerfelder und Schatzwracks (6.0) */
const GULLS_PER = 18;
const MAX_FIELDS = 5;
/** 6.0: brennende Rümpfe der Hafenblockaden und ihre Feuer (Lage im Wrackmodell: längs, hoch, quer – auf der gemessenen Holzoberfläche, das dritte im aufgerissenen Laderaum; Flammenhöhe in m) */
const MAX_HULKS = 2;
const HULK_FIRES: readonly (readonly [number, number, number, number])[] = [[-5.3, 7.5, -0.6, 3.4], [-2.2, 5.5, -1.2, 4.2], [3.9, 2.5, 0.7, 4.4]];
const _hk = { x: 0, z: 0 };
const DRIFT_PER = 5;
const LOGS_PER = 3;
const BARRELS_PER = 6;
const ROCKS_PER = 15;
const MAX_VORTEX = 3;
/** Flöße der Schiffbrüchigen (4.5C) und Personen je Floß */
const MAX_RAFTS = RAFT.max;
const CASTAWAYS_PER = 6;

/** Farben der Leuchtraketen (Werte über 1 leuchten im Bloom): golden (Schatz-Galeone), rot (Notruf), violett und gold im Wechsel (Schmuggler) */
const FLARE_GOLD: readonly [number, number, number] = [2.8, 1.5, 0.2];
const FLARE_RED: readonly [number, number, number] = [3.2, 0.42, 0.22];
const FLARE_VIOLET: readonly [number, number, number] = [2.1, 0.55, 3.1];
/** 6.0: Notraketen eines Havaristen (rot und weiß im Wechsel), Erkennungsraketen der Piratenjäger (weiß und blau), Irrlichter des Geisterschiffs */
const FLARE_WHITE: readonly [number, number, number] = [2.6, 2.6, 2.7];
const FLARE_BLUE: readonly [number, number, number] = [0.5, 1.1, 3.2];
const WISP: readonly [number, number, number] = [0.35, 2.3, 1.55];
/** Signalfeuer in der Farbe der Nation (Kriegs-Nachschub): einmal beim Start ausgerechnet */
const NATION_FLARE: Partial<Record<FactionId, [number, number, number]>> = {};
/** Leuchtsignal in der Farbe einer Nation (fremde Kennungen: weiß) */
export const nationFlare = (id: string | null | undefined): readonly [number, number, number] => (id && NATION_FLARE[id as FactionId]) || FLARE_WHITE;
for (const f of Object.values(FACTIONS)) {
  const c = new Color(f.color);
  const m = Math.max(c.r, c.g, c.b, 0.2);
  NATION_FLARE[f.id] = [(c.r / m) * 2.6 + 0.2, (c.g / m) * 2.6 + 0.2, (c.b / m) * 2.6 + 0.2];
}

/** Weicher runder Lichtfleck (Leuchtraketen) */
function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // Update 6.0: gleißender Punkt mit zartem Hof statt eines gefüllten Flecks
  for (let i = 0; i <= 16; i++) {
    const x = i / 16, a = Math.min(1, Math.exp(-x * x * 90) + 0.2 * Math.exp(-x * x * 14) + 0.05 * (1 - x) * (1 - x)) * (1 - x * x * x);
    r.addColorStop(x, `rgba(255,255,255,${a.toFixed(4)})`);
  }
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return markShared(new CanvasTexture(c));
}

/** Schaumbänder der Strömungen: je Band ein Streifen mit 9 Punkten quer, die Wellen rechnet der Vertex-Shader wie das Meer */
function laneGeometry(lanes: readonly CurrentLane[]): BufferGeometry {
  const ACROSS = 8;
  let rows = 0;
  for (const l of lanes) rows += l.pts.length / 2;
  const pos = new Float32Array(rows * (ACROSS + 1) * 3);
  const flow = new Float32Array(rows * (ACROSS + 1) * 3);
  const idx: number[] = [];
  let v = 0;
  for (const l of lanes) {
    const n = l.pts.length / 2;
    const base = v;
    for (let k = 0; k < n; k++) {
      const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
      let tx = l.pts[b * 2] - l.pts[a * 2], tz = l.pts[b * 2 + 1] - l.pts[a * 2 + 1];
      const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const nx = tz, nz = -tx;
      for (let j = 0; j <= ACROSS; j++) {
        const acr = (j / ACROSS) * 2 - 1;
        pos[v * 3] = l.pts[k * 2] + nx * acr * l.width * 0.5;
        pos[v * 3 + 1] = 0;
        pos[v * 3 + 2] = l.pts[k * 2 + 1] + nz * acr * l.width * 0.5;
        flow[v * 3] = l.s[k]; flow[v * 3 + 1] = acr; flow[v * 3 + 2] = l.length;
        v++;
      }
    }
    for (let k = 0; k + 1 < n; k++) for (let j = 0; j < ACROSS; j++) {
      const i0 = base + k * (ACROSS + 1) + j, i1 = i0 + 1, i2 = i0 + ACROSS + 1, i3 = i2 + 1;
      idx.push(i0, i2, i1, i1, i2, i3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aFlow', new BufferAttribute(flow, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export class WorldEventView {
  readonly root = new Group();
  private readonly lanesMesh: Mesh | null = null;
  private readonly laneU = { uLight: { value: new Color(1, 1, 1) }, uOpacity: { value: 1 } };
  /** 6.0: Schlachten am Horizont (Blitze, Rauch, verspäteter Donner) */
  readonly far: FarBattle;
  /** 6.0: Silhouetten der Schiffe, die jenseits der Schiffs-Reichweite nur als Daten fahren */
  readonly fleet = new FarFleet();
  /** 6.0: Kisten, Treibholz, Wracks und Riffe aus dem Hafen-Satz */
  readonly props = new EventPropField();
  /** Licht auf dem Schaum (Tageszeit, Mond); die Umgebung schreibt es je Bild */
  get laneLight(): Color { return this.laneU.uLight.value; }

  // Leuchtraketen: eine Punktwolke für alle (ein Zeichenaufruf)
  private readonly flarePts: Points;
  private readonly flarePos: Float32Array;
  private readonly flareCol: Float32Array;
  private readonly flareSize: Float32Array;

  // Möwen (dasselbe Modell wie über den Inseln)
  private readonly gulls: InstancedMesh;
  private readonly gullFlap: InstancedBufferAttribute;

  // Flöße der Schiffbrüchigen und die Personen darauf (4.5C)
  /** 6.0: Flöße (Modell aus Blender, lädt nach dem Hauptmenü) */
  readonly rafts = raftField();
  /** je Haltung (stehend-winkend, sitzend, kniend) ein Netz */
  private readonly castaways = new CastawayCrowd(MAX_RAFTS * CASTAWAYS_PER);

  // Wasserhosen
  private readonly vortices: Mesh[] = [];
  private readonly vortexU = { uTime: { value: 0 }, uFlash: { value: 0 } };

  private prewarming = false;
  private time = 0;
  /** 6.0: Flammen auf den brennenden Rümpfen der Blockaden (fest angemeldet, `on` schaltet) */
  private readonly hulkFires: GlowEmitter[] = [];

  constructor(scene: Scene, lanes: readonly CurrentLane[], ocean: OceanUniformRefs, private readonly smoke: SmokeSystem | null) {
    this.root.name = 'seaEvents';
    scene.add(this.root);
    this.root.add(this.props.root);
    this.far = new FarBattle(smoke);
    this.root.add(this.fleet.root);
    for (let i = 0; i < MAX_HULKS; i++) for (const f of HULK_FIRES) this.hulkFires.push(glowHub.add(makeEmitter('fire', 0, -50, 0, { size: f[3], glint: true, on: 0, owner: this })));

    // ---- Schaumlinien der Windstraßen ----
    if (lanes.length) {
      const mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: DoubleSide, fog: false, ...MIX_KEEP_ALPHA });
      const lu = this.laneU;
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = ocean.uTime; sh.uniforms.uWaveScale = ocean.uWaveScale; sh.uniforms.uCamPos = ocean.uCamPos; sh.uniforms.uFoamN = ocean.uFoamN;
        sh.uniforms.uLight = lu.uLight; sh.uniforms.uOpacity = lu.uOpacity;
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            attribute vec3 aFlow;
            varying vec3 vFlow;
            varying vec3 vW;
            ${GERSTNER_GLSL}`)
          .replace('#include <begin_vertex>', `
            vec3 skN; float skC;
            vec3 transformed = position + skGerstner(position.xz, skN, skC);
            vFlow = aFlow;
            vW = transformed;`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            ${GERSTNER_GLSL}
            uniform mat4 projectionMatrix;
            uniform sampler2D uFoamN;
            ${FOAM_GLSL}
            uniform vec3 uLight;
            uniform float uOpacity;
            varying vec3 vFlow;
            varying vec3 vW;
            float fHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
            float fNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(fHash(i), fHash(i + vec2(1, 0)), f.x), mix(fHash(i + vec2(0, 1)), fHash(i + vec2(1, 1)), f.x), f.y); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {
              // Schaumfäden: dünn, geschwungen, unregelmäßig aufgerissen und mit der Strömung treibend (keine gleichmäßigen Striche)
              float acr = vFlow.y;
              float sAl = vFlow.x;
              float lines = 0.0;
              for (int i = 0; i < 6; i++) {
                float fi = float(i);
                float off = -0.75 + fi * 0.3 + 0.1 * sin(sAl * 0.0063 + fi * 2.1) + 0.04 * sin(sAl * 0.031 + fi * 4.3);
                float w = 0.02 + 0.03 * fNoise(vec2(sAl * 0.02, fi * 3.1));
                float line = 1.0 - smoothstep(0.0, w, abs(acr - off)); line *= line;
                float n = fNoise(vec2((sAl - uTime * (4.5 + fi * 0.7)) / 24.0, fi * 7.7)) * 0.7 + fNoise(vec2((sAl - uTime * 5.0) / 7.0, fi * 2.3)) * 0.3;
                lines += line * smoothstep(0.4, 0.95, n);
              }
              lines = min(lines, 1.0);
              float edge = 1.0 - smoothstep(0.7, 1.0, abs(acr));
              float ends = smoothstep(0.0, 160.0, vFlow.x) * smoothstep(0.0, 160.0, vFlow.z - vFlow.x);
              float dist = length(vW.xz - uCamPos.xz);
              float far = 1.0 - smoothstep(420.0, 1100.0, dist);
              float pre = lines * 0.42 * edge * ends * far * uOpacity;
              if (pre < 0.004) discard;
              // Das Band ist viel gröber als die Wellen: seine Dreiecke tauchten unter die Kämme, der Schaum endete dort mit einem harten Bogen und die
              // Adern zogen sich in die Länge. Darum sucht jeder Bildpunkt auf seiner Sehlinie die wirkliche Wasseroberfläche (drei Schritte) und
              // nimmt Muster und Tiefe von dort. Flach geschaut verdecken nähere Kämme ihn wie jedes Wasser.
              vec3 skRd = normalize(vW - cameraPosition), skP = vW, skNn; float skCn; vec2 skO = vec2(0.0);
              for (int i = 0; i < 3; i++) {
                vec3 skG = skGerstner(skP.xz - skO, skNn, skCn);
                skO = skG.xz;
                skP += skRd * clamp((skG.y - skP.y) / min(skRd.y, -0.05), -12.0, 12.0);
              }
              float skDp = length(skP - cameraPosition);
              vec4 skCl = projectionMatrix * (viewMatrix * vec4(cameraPosition + skRd * max(skDp - 0.4 - skDp * 0.012, 0.2), 1.0));
              gl_FragDepth = clamp(skCl.z / skCl.w * 0.5 + 0.5, 0.0, 1.0);
              // dieselbe Schaumspitze aus Blasen wie im Kielwasser (vorher eigenes, stark verwirbeltes Rauschen: es zog glatte Schlieren)
              skLodC = max(log2(max(skDp * 0.012 / sqrt(max(-skRd.y, 0.05)), 1e-3)), 0.0);
              float tt = 0.86 - lines * 0.5;
              float a = pre * 1.9 * mix(smoothstep(tt, tt + 0.42, skLace(skP.xz * 1.15 - vec2(uTime * 0.2, 0.0))), 0.3, smoothstep(50.0, 260.0, dist));
              if (a < 0.004) discard;
              diffuseColor = vec4(vec3(0.9, 0.97, 1.0) * uLight, a);
            }`);
      };
      const mesh = new Mesh(laneGeometry(lanes), mat);
      mesh.name = 'currentFoam';
      mesh.renderOrder = 2;
      mesh.userData.noOutline = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.lanesMesh = mesh;
    }

    // ---- Leuchtraketen (Punkte, Größe je Punkt über `aSize`) ----
    {
      const g = new BufferGeometry();
      this.flarePos = new Float32Array(MAX_FLARE_PTS * 3);
      this.flareCol = new Float32Array(MAX_FLARE_PTS * 3);
      this.flareSize = new Float32Array(MAX_FLARE_PTS);
      g.setAttribute('position', new BufferAttribute(this.flarePos, 3).setUsage(DynamicDrawUsage));
      g.setAttribute('color', new BufferAttribute(this.flareCol, 3).setUsage(DynamicDrawUsage));
      g.setAttribute('aSize', new BufferAttribute(this.flareSize, 1).setUsage(DynamicDrawUsage));
      g.setDrawRange(0, 0);
      const mat = new PointsMaterial({ size: 1, sizeAttenuation: true, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false, ...MIX_KEEP_ALPHA, blendDst: OneFactor });
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSize;');
        pointSizeUniform(sh, 'size * aSize');
      };
      this.flarePts = new Points(g, mat);
      this.flarePts.frustumCulled = false;
      this.flarePts.renderOrder = 7;
      this.flarePts.userData.noOutline = true;
      this.root.add(this.flarePts);
    }

    // ---- Möwen ----
    {
      const g = createGulls(MAX_FIELDS * GULLS_PER);
      this.gulls = g.mesh; this.gullFlap = g.flap;
      this.gulls.instanceMatrix.setUsage(DynamicDrawUsage);
      this.gulls.count = 0;
      this.gulls.userData.noOutline = true;
      this.root.add(this.gulls);
    }
    // ---- Flöße der Schiffbrüchigen und die Leute darauf (6.0: Figuren, Bewegungen und Programm der Massentruppen, `CastawayCrowd`) ----
    this.root.add(this.rafts.root, this.castaways.root);

    // ---- Wasserhose über einem Weltboss: schlanker Rüssel, der oben in den Wolkenturm der Zelle übergeht (Update 6.0: weiche Ränder, Dunst) ----
    {
      const g = new CylinderGeometry(1, 1, 1, 40, 26, true);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const h = p.getY(i) + 0.5;
        // Fuß mit Gischtkragen, enge Taille, oben weit in die Wolke geöffnet
        const r = 13 + 34 * Math.exp(-h * 26) + 150 * Math.pow(h, 3.2);
        p.setXYZ(i, p.getX(i) * r + Math.sin(h * 5.2) * 26 * h, h * VORTEX_TOP, p.getZ(i) * r + Math.cos(h * 4.1) * 20 * h);
      }
      g.computeVertexNormals();
      const vu = this.vortexU;
      const mat = new MeshBasicMaterial({ color: '#2A2F38', transparent: true, depthWrite: false, side: DoubleSide, fog: false, ...MIX_KEEP_ALPHA });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = vu.uTime; sh.uniforms.uFlash = vu.uFlash;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nvarying vec2 vSp;\nvarying float vFace;\n${FACE_GLSL}`).replace('#include <uv_vertex>', '#include <uv_vertex>\nvSp = uv;\nvFace = skFace();');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform float uTime, uFlash;
            varying vec2 vSp;
            varying float vFace;
            float wHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
            float wNoise(vec2 p, float wrap) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); float x0 = mod(i.x, wrap), x1 = mod(i.x + 1.0, wrap);
              return mix(mix(wHash(vec2(x0, i.y)), wHash(vec2(x1, i.y)), f.x), mix(wHash(vec2(x0, i.y + 1.0)), wHash(vec2(x1, i.y + 1.0)), f.x), f.y); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {
              // Schlieren laufen als Schraube nach oben; das Rauschen schließt am Umfang nahtlos
              float h = vSp.y;
              float n = wNoise(vec2(vSp.x * 10.0 + h * 9.0 - uTime * 1.1, h * 11.0 - uTime * 0.5), 10.0) * 0.62 + wNoise(vec2(vSp.x * 24.0 + h * 26.0 - uTime * 2.6, h * 25.0 - uTime * 1.3), 24.0) * 0.38;
              float body = smoothstep(0.12, 0.8, vFace);
              float a = (0.4 + 0.6 * smoothstep(0.25, 0.75, n)) * body * (1.0 - smoothstep(0.62, 1.0, h)) * smoothstep(0.0, 0.015, h);
              // heller Gischtkragen am Fuß, nach oben die Farbe der Wolke
              float foot = exp(-h * 22.0);
              diffuseColor.rgb = mix(diffuseColor.rgb * (0.8 + 0.5 * n), diffuseColor.rgb * 2.4 + 0.05, foot * 0.7);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.8, 1.0), uFlash * 0.6);
              diffuseColor.a *= a;
            }`);
      };
      for (let i = 0; i < MAX_VORTEX; i++) {
        const m = new Mesh(g, mat);
        m.renderOrder = 5;
        m.userData.noOutline = true;
        m.frustumCulled = false;
        this.vortices.push(m);
        this.root.add(m);
      }
    }
  }

  /** Beim Laden alles sichtbar halten, damit der Ladebildschirm alle Shader vorübersetzt (danach blendet `update` aus, was nicht gebraucht wird) */
  prewarm(on: boolean, at?: Vector3) {
    this.prewarming = on;
    if (!on) return;
    const x = at?.x ?? 0, z = at?.z ?? 0;
    for (const o of this.vortices) { o.visible = true; o.position.set(x, -2000, z); }
    _m.makeTranslation(x, -2000, z);
    { const im = this.gulls; im.count = 1; im.visible = true; im.setMatrixAt(0, _m); im.instanceMatrix.needsUpdate = true; }
    this.props.prewarm(true, _m);
    this.flarePts.geometry.setDrawRange(0, 1);
    this.flarePos.set([x, -2000, z]); this.flareSize[0] = 1;
    if (this.lanesMesh) this.lanesMesh.visible = true;
  }

  /**
   * Ein Bild zeichnen: Signale und Wände an die Ereignisse und Zellen setzen. `frameDt` = Echtzeit des Bildes, `cam` für Abstände (Signale wachsen mit dem
   * Abstand, damit sie am Horizont sichtbar bleiben), `crateHidden` = schon geborgene Kisten (Kennung) bis zum nächsten Abgleich.
   */
  update(frameDt: number, state: WorldEventState, camera: Camera, host: ViewHost, showLanes: boolean) {
    if (this.prewarming) return;
    this.time += frameDt;
    const t = this.time;
    const cam = camera.position;
    this.vortexU.uTime.value = t;
    this.vortexU.uFlash.value = host.flash;
    if (this.lanesMesh) this.lanesMesh.visible = showLanes;

    let nFlare = 0, nGull = 0, nVortex = 0, nCell = 0, fields = 0, nRaft = 0;
    this.castaways.begin();
    this.props.begin(); this.rafts.begin();
    // 6.0: Schlachten am Horizont zuerst (ihre Blitze sollen nie an der Punktzahl scheitern)
    const sites = host.farSites ?? NO_SITES;
    this.far.step(frameDt, cam.x, cam.z, sites);
    nFlare = this.far.draw(nFlare, cam.x, cam.z, this.put);
    this.fleet.frame(frameDt, host.light, host.fogColor);
    // am Tag wirft eine ferne Leuchtkugel keinen Schein aufs Wasser (im Spiegelbild stand sie als rosa Fleck vor dem Bug), nachts schon
    this.flarePts.layers.set(host.light > 0.5 ? NO_MIRROR_LAYER : 0);
    nFlare = this.fleet.lanterns(nFlare, 1 - host.light, cam.x, cam.z, this.put);
    for (const s of sites) {
      const alt = Math.floor((t + s.x) / 14) % 2 === 0;
      nFlare = this.flare(s.x + (alt ? 90 : -90), s.z + (alt ? -60 : 60), s.x * 0.01, t, Math.hypot(s.x - cam.x, s.z - cam.z), nFlare, alt ? s.a : s.b, 14, 110);
    }
    if (host.signals?.length) {
      // echte Schlachten: das Signal steigt reihum über einem der Schiffe auf
      const k = Math.floor(t / 14) % host.signals.length, s = host.signals[k], d = Math.hypot(s.x - cam.x, s.z - cam.z);
      if (d > 300) nFlare = this.flare(s.x, s.z, 0, t, d, nFlare, (s.power && NATION_FLARE[s.power]) || FLARE_WHITE, 14, 105);
    }
    let nHulk = 0;
    for (const ev of state.events) {
      if (ev.phase === 'beendet') continue;
      const d = Math.hypot(ev.x - cam.x, ev.z - cam.z);
      if (d > DIRECTOR.beaconRange) continue;
      switch (ev.kind) {
        case 'schatzgaleone': {
          const g = ev.ships.find((s) => s.role === 'galeone' && !s.down);
          nFlare = this.flare(g ? g.x : ev.x, g ? g.z : ev.z, ev.createdAt, t, d, nFlare, FLARE_GOLD, FLARE_PERIOD, 175);
          break;
        }
        case 'schiffbruch': {
          // an Bord (Eskorte) gibt es kein Floß und keine Fackeln mehr
          if (ev.rescue) break;
          nFlare = this.flare(ev.x, ev.z, ev.createdAt, t, d, nFlare, FLARE_RED, 9, 120);
          if (d < 1600 && nRaft < MAX_RAFTS) this.raft(ev, t, host, nRaft++, d);
          break;
        }
        case 'schmuggler': {
          if (ev.busted) break;
          const s = ev.ships.find((x) => x.role === 'schmuggler' && !x.down);
          // abwechselnd violett und gold, wie es unter Schmugglern Brauch ist
          const alt = Math.floor((t + ev.createdAt) / 8) % 2 === 0;
          nFlare = this.flare(s ? s.x : ev.x, s ? s.z : ev.z, ev.createdAt * 0.7, t, d, nFlare, alt ? FLARE_VIOLET : FLARE_GOLD, 8, 150);
          break;
        }
        case 'nachschub': {
          const fr = ev.ships.find((x) => x.role === 'frachter' && !x.down);
          nFlare = this.flare(fr ? fr.x : ev.x, fr ? fr.z : ev.z, ev.createdAt * 1.3, t, d, nFlare, (ev.power && NATION_FLARE[ev.power]) || FLARE_GOLD, 11, 140);
          break;
        }
        case 'schatzjagd': if (ev.site && d < 3600) this.smoke?.plume(ev.id, ev.site.x, 12, ev.site.z, 'lager', state.t - ev.createdAt > 20); break; // die Säule beginnt über den Kuppen (die Geländehöhe ist hier nicht bekannt)
        case 'blockade': if (nHulk < MAX_HULKS) this.hulk(ev, t, host, nHulk++, state.t - ev.createdAt > 20, cam); break;
        case 'treibgut':
          if (fields < MAX_FIELDS && d < 2600) { nGull = this.swarm(ev, t, nGull, d, 0); this.flotsam(ev, t, host, d); fields++; }
          break;
        // ---- 6.0 ----
        case 'schatzwrack':
          if (fields < MAX_FIELDS && d < 3000) { nGull = this.swarm(ev, t, nGull, d, 1); this.flotsam(ev, t, host, d); this.wreck(ev, d); fields++; }
          break;
        case 'sturmbergung': {
          const h = ev.ships[0], alt = Math.floor((t + ev.createdAt) / 8) % 2 === 0;
          if (h && !h.down) nFlare = this.flare(h.x, h.z, ev.createdAt * 0.9, t, d, nFlare, alt ? FLARE_RED : FLARE_WHITE, 8, 130);
          break;
        }
        case 'piratenjaeger': {
          const l = ev.ships.find((x) => !x.down), alt = Math.floor((t + ev.createdAt) / 18) % 2 === 0;
          if (l) nFlare = this.flare(l.x, l.z, ev.createdAt * 0.6, t, d, nFlare, alt ? FLARE_WHITE : FLARE_BLUE, 18, 120);
          break;
        }
        case 'geisterschiff': {
          const g = ev.ships[0];
          if (g && !g.down) nFlare = this.wisps(g.x, g.z, t, d, nFlare, host);
          break;
        }
        case 'weltboss':
          if (nVortex < MAX_VORTEX) {
            const m = this.vortices[nVortex++];
            m.visible = true;
            const b = ev.ships[0];
            m.position.set(b ? b.x : ev.x, 0, b ? b.z : ev.z);
            m.rotation.y = -t * 0.12;
            const near = smoothstep(120, 420, d);
            const vm = m.material as MeshBasicMaterial;
            vm.opacity = 0.85 * near;
            // Dunst: in der Ferne verblasst der Wirbel zur Farbe des Horizonts (bleibt aber als dunkle Säule erkennbar)
            vm.color.copy(VORTEX_COL).multiplyScalar(0.25 + 0.75 * clamp01(host.light)).lerp(host.fogColor, 0.15 + 0.7 * smoothstep(host.fogFar * 0.2, host.fogFar * 1.6, d));
          }
          break;
      }
    }
    // Wetterzellen: nur Lage und Stärke für Himmel und Dunst (Ein- und Ausblenden mit der Zelle)
    for (const c of state.cells) {
      if (nCell >= SKY_CELLS || c.kind === 'flaute') continue;
      const d = Math.hypot(c.x - cam.x, c.z - cam.z);
      if (d - c.r > DIRECTOR.beaconRange) continue;
      const o = skyCells[nCell++];
      o.kind = c.kind === 'gewitter' ? 'gewitter' : 'nebel';
      o.x = c.x; o.z = c.z; o.r = c.r;
      o.k = (c.bossEventId ? Math.min(1, c.age / 60) : clamp01(Math.min(c.age, c.life - c.age) / 60)) * (1 - smoothstep(DIRECTOR.beaconRange * 0.75, DIRECTOR.beaconRange, d - c.r));
    }
    for (let i = nVortex; i < MAX_VORTEX; i++) this.vortices[i].visible = false;
    for (let i = nCell; i < SKY_CELLS; i++) skyCells[i].k = 0;
    const pg = this.flarePts.geometry;
    pg.setDrawRange(0, nFlare);
    if (nFlare) { pg.attributes.position.needsUpdate = true; pg.attributes.color.needsUpdate = true; pg.attributes.aSize.needsUpdate = true; }
    this.flarePts.visible = nFlare > 0;
    if (host.drift) for (const f of host.drift) { const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (d < 1200 && nRaft < MAX_RAFTS) this.raft(f, t, host, nRaft++, d); }
    for (let i = nHulk * HULK_FIRES.length; i < this.hulkFires.length; i++) { this.hulkFires[i].on = 0; this.hulkFires[i].y = -50; }
    this.gulls.count = nGull; this.rafts.end();
    this.castaways.end();
    this.gulls.visible = nGull > 0;
    if (nGull) { this.gulls.instanceMatrix.needsUpdate = true; this.gullFlap.needsUpdate = true; }
    this.props.end();
  }

  /** 6.0: der Hafen-Satz ist geladen: Kisten, Treibholz, Wrack und Riff bekommen ihre Modelle */
  setKit(models: HarborAssets['models']) { this.props.setKit(models); }

  /**
   * Punkt der Leuchtraketen setzen. `size` = Größe in der Nähe (m), `dk` = Anteil des Abstands, der die Größe in der Ferne bestimmt: so bleibt das
   * Signal am Horizont etwa gleich groß auf dem Bildschirm (ein Stern von rund 30 Bildpunkten bis 4 km).
   */
  private readonly put = (i: number, x: number, y: number, z: number, r: number, g: number, b: number, size: number, dk: number, d: number) => this.pt(i, x, y, z, r, g, b, size, dk, d);
  private pt(i: number, x: number, y: number, z: number, r: number, g: number, b: number, size: number, dk: number, d: number): number {
    if (i >= MAX_FLARE_PTS) return i;
    this.flarePos[i * 3] = x; this.flarePos[i * 3 + 1] = y; this.flarePos[i * 3 + 2] = z;
    this.flareCol[i * 3] = r; this.flareCol[i * 3 + 1] = g; this.flareCol[i * 3 + 2] = b;
    this.flareSize[i] = Math.max(size, d * dk);
    return i + 1;
  }

  /**
   * Leuchtrakete über (x, z): alle `period` Sekunden steigt eine auf, zerplatzt und hängt als Stern am Himmel. `col` = Farbe (Werte über 1 leuchten),
   * `top` = Gipfelhöhe (m). Golden über der Schatz-Galeone, rot als Notruf der Schiffbrüchigen, violett-golden beim Schmuggler, in Nationsfarbe über dem
   * Kriegs-Nachschub (4.5C).
   */
  private flare(x: number, z: number, seedT: number, t: number, d: number, n: number, col: readonly [number, number, number], period: number, top: number): number {
    const seed = (seedT * 13.7) % period;
    const ph = (t + seed) % period;
    const rise = 2.6;
    const [cr, cg, cb] = col;
    // Farben über 1: die Nachbearbeitung lässt sie leuchten (Bloom), das Verhältnis hält sie golden statt weiß
    if (ph < rise) {
      // Rakete mit Funkenschweif
      const k = ph / rise, y = 12 + (top - 12) * (1 - (1 - k) * (1 - k));
      n = this.pt(n, x, y, z, cr, cg, cb, 10, 0.045, d);
      for (let j = 1; j <= 9; j++) { const f = 1 - j * 0.07; n = this.pt(n, x + Math.sin(j * 2.1 + t * 9) * 0.6, y - j * (4 + d * 0.004), z + Math.cos(j * 1.7 + t * 7) * 0.6, cr * f * 0.86, cg * f * 0.8, cb * f * 0.75, 7 - j * 0.5, 0.032 - j * 0.0022, d); }
    } else {
      // Zerplatzt: Stern mit Kranz, der langsam sinkt und verglüht
      const k = (ph - rise) / (period - rise);
      const fade = 1 - k * 0.8;
      const y = top - k * 30;
      n = this.pt(n, x, y, z, cr * 0.93 * fade + 0.6, cg * 0.97 * fade + 0.3, cb * fade + 0.2, 26 + 12 * (1 - k), 0.075 * (0.7 + 0.3 * fade), d);
      // Funkenkugel statt waagerechtem Ring (der stand von der Seite als Klötzchenreihe am Himmel); in der Ferne wächst sie mit dem Abstand mit
      const far = Math.max(1, d / 1500), tail = d > 2400 ? 1 : d > 1300 ? 2 : FLARE_BURST.tail;
      for (let j = 0; j < FLARE_BURST.sparks; j++) for (let i = 0; i < tail; i++) {
        const p = flareSpark(j, i, k, t, _spark), b = p.k * (0.35 + 0.65 * fade);
        if (b < 0.02) continue;
        n = this.pt(n, x + p.x * far, y + p.y * far, z + p.z * far, cr * 0.9 * b, cg * 0.9 * b, cb * 0.92 * b, 6.5 * p.s, 0.0115 * p.s, d);
      }
    }
    return n;
  }

  /** Floß der Schiffbrüchigen auf den Wellen: es nickt und krängt mit der See, die Leute sitzen, knien und winken darauf (4.5C, modelliert seit 6.0) */
  private raft(ev: Pick<WorldEvent, 'x' | 'z' | 'heading' | 'survivors'>, t: number, host: ViewHost, k: number, d: number) {
    const x = ev.x, z = ev.z, hd = (ev.heading ?? 0) + Math.sin(t * 0.11 + k) * 0.12, fx = Math.sin(hd), fz = Math.cos(hd);
    const hf = host.heightAt(x + fx * 2, z + fz * 2), hb = host.heightAt(x - fx * 2, z - fz * 2), hl = host.heightAt(x + fz * 1.6, z - fx * 1.6), hr = host.heightAt(x - fz * 1.6, z + fx * 1.6);
    _q.setFromEuler(_e.set(-Math.atan2(hf - hb, 4) * 0.8, hd, Math.atan2(hl - hr, 3.2) * 0.8));
    _m.compose(_v.set(x, (hf + hb + hl + hr) * 0.25 + 0.02, z), _q, _s.set(1, 1, 1));
    this.rafts.put(_m, d);
    if (d < 130 && host.foam) {
      // die See schwappt an die Stämme: Schaumsaum rundum, auf der Seite, die gerade eintaucht, stärker
      for (let e = 0; e < 4; e++) {
        const s = e % 2 ? 1 : -1, end = e < 2, wet = clamp01(0.62 + s * (end ? hf - hb : hl - hr) * 0.9);
        const al = end ? s * 2.5 : -2.3, ar = end ? -1.6 : s * 1.9, bl = end ? s * 2.5 : 2.3, br = end ? 1.6 : s * 1.9;
        host.foam(x + fx * al + fz * ar, z + fz * al - fx * ar, x + fx * bl + fz * br, z + fz * bl - fx * br, 0.34, wet * 0.8);
      }
    }
    // gerettetes Wasserfass und eine Proviantkiste (Hafen-Satz) auf dem Heck
    this.props.put('fass', _m2.compose(_v.set(-1.12, RAFT.deck, -1.62), _q2.setFromEuler(_e.set(0, 0.6, 0)), _s.setScalar(0.62)).premultiply(_m));
    this.props.put('kiste', _m2.compose(_v.set(-0.5, RAFT.deck, -1.66), _q2.setFromEuler(_e.set(0, 0.25 + k, 0)), _s.setScalar(0.52)).premultiply(_m));
    const n = Math.min(CASTAWAYS_PER, ev.survivors ?? 3);
    for (let j = 0; j < n; j++) {
      // einer steht am Bug und winkt, die anderen sitzen und knien auf den Stämmen, einer liegt erschöpft; Atem, Winken und Schwanken stecken in den Bewegungen
      const [lx, lz, yaw, pose] = SEATS[j];
      _m2.compose(_v.set(lx, RAFT.deck, lz), _q2.setFromEuler(_e.set(0, yaw + (pose === 0 ? Math.sin(t * 0.35 + k) * 0.3 : 0), 0)), _s.set(1, 1, 1)).premultiply(_m);
      this.castaways.put(k * CASTAWAYS_PER + j, CASTAWAY_POSES[pose], _m2, t);
    }
  }

  /** 6.0: Irrlichter um das Geisterschiff: grüne Lichter steigen von der See auf, umkreisen die Masten und vergehen */
  private wisps(x: number, z: number, t: number, d: number, n: number, host: ViewHost): number {
    const [r, g, b] = WISP;
    for (let j = 0; j < 13; j++) {
      const life = 7 + (j % 4) * 1.7, ph = ((t + j * 3.77) % life) / life, a = j * 2.4 + t * (0.16 + (j % 3) * 0.05) * (j % 2 ? 1 : -1), rad = 9 + ((j * 7) % 5) * 5 + ph * 6;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad, k = Math.sin(ph * Math.PI) * (0.75 + 0.25 * Math.sin(t * 5 + j * 1.9));
      const y = (d < 700 ? host.heightAt(px, pz) : 0) + 1.5 + ph * ph * 26 + Math.sin(t * 1.3 + j) * 1.2;
      n = this.pt(n, px, y, pz, r * k, g * k, b * k, 3.4 + (j % 3), 0.011, d);
      n = this.pt(n, px, y, pz, r * k * 0.22, g * k * 0.2, b * k * 0.22, 14 + (j % 3) * 3, 0.03, d);
    }
    return n;
  }

  /** 6.0: brennender Rumpf vor dem blockierten Hafen: Flammen auf dem Deck, darüber EINE zusammenhängende schwarze Rauchfahne */
  private hulk(ev: WorldEvent, t: number, host: ViewHost, k: number, standing: boolean, cam: Vector3) {
    const p = blockadeHulk(ev, _hk), d = Math.hypot(p.x - cam.x, p.z - cam.z);
    if (d > DIRECTOR.beaconRange) return;
    const hd = (ev.x * 0.013 + ev.z * 0.007) % 6.28, near = d < 1400, h = near ? host.heightAt(p.x, p.z) : 0;
    // ohne Führung in der Dünung: träge gegen die See, vorn tiefer
    _q.setFromEuler(_e.set(0.1 + Math.sin(t * 0.31 + k) * 0.012, hd, -0.13 + Math.sin(t * 0.43 + k * 2) * 0.02));
    _m.compose(_v.set(p.x, h * 0.6 - 3.3, p.z), _q, _s.set(1, 1, 1));
    this.props.put('wrack', _m);
    for (let j = 0; j < HULK_FIRES.length; j++) {
      const f = HULK_FIRES[j], e = this.hulkFires[k * HULK_FIRES.length + j];
      if (!e) continue;
      _v.set(f[0], f[1], f[2]).applyMatrix4(_m);
      e.x = _v.x; e.y = _v.y; e.z = _v.z; e.on = 1;
    }
    _v.set(-3, 7.5, 0).applyMatrix4(_m);
    this.smoke?.plume(ev.id, _v.x, _v.y, _v.z, 'brand', standing);
  }

  /**
   * Möwenschwarm über einer Fundstelle: zwei gegenläufige Kreise, jede Möwe gleitet mit Schräglage und schlägt in Schüben. Aus der Ferne wächst der
   * Schwarm, damit er als kreisende Wolke heller Punkte zu erkennen bleibt. `wreck` = 1: ein Teil sitzt auf dem Wrack.
   */
  private swarm(ev: WorldEvent, t: number, nG: number, d: number, wreck: number): number {
    const seed = (ev.createdAt * 0.017 + ev.x * 0.003) % 6.28, k = Math.min(6, Math.max(1.15, d / 330));
    const flap = this.gullFlap.array as Float32Array;
    for (let j = 0; j < GULLS_PER; j++) {
      const ring = j % 2, dir = ring ? 1 : -1, sp = dir * (0.2 + ((j * 13) % 7) * 0.012), a = t * sp + j * 0.83 + seed;
      const r = 24 + ring * 17 + Math.sin(j * 1.9 + t * 0.13) * 8;
      const burst = clamp01(Math.sin(t * 0.55 + j * 2.3) * 1.6);
      _q.setFromEuler(_e.set(-0.04 - burst * 0.07, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), dir * -0.42));
      _m.compose(_v.set(ev.x + Math.cos(a) * r, 15 + wreck * 6 + ring * 11 + Math.sin(t * 0.4 + j) * 3.5 + ((j * 5) % 4) * 2, ev.z + Math.sin(a) * r), _q, _s.setScalar(k));
      this.gulls.setMatrixAt(nG, _m);
      flap[nG * 2] = t * (7.5 + (j % 3)) + j * 1.7; flap[nG * 2 + 1] = burst;
      nG++;
    }
    return nG;
  }

  /** 6.0: das Schatzwrack: gebrochenes Schiff mit Schlagseite, halb gesunken auf einem Riff aus Felsen (deterministisch aus der Lage) */
  private wreck(ev: WorldEvent, d: number) {
    const hd = ev.heading ?? 0, seed = Math.abs(ev.x * 0.37 + ev.z * 0.11);
    _q.setFromEuler(_e.set(-0.13, hd, 0.2));
    this.props.put('wrack', _m.compose(_v.set(ev.x, -2.6, ev.z), _q, _s.set(1, 1, 1)));
    if (d > 2200) return;
    for (let j = 0; j < ROCKS_PER; j++) {
      const h = (seed + j * 0.618) % 1, h2 = (seed * 1.7 + j * 0.377) % 1, a = (j / ROCKS_PER) * 6.283 + h * 0.5;
      // ein Kranz unter dem Rumpf, dazu einzelne Klippen, die höher herausragen
      const tall = j % 5 === 2, r = (tall ? WRECK.reefR - 1.5 : 5 + 7 * h2), s = (tall ? 2.1 : 1.5) + h * 1.1;
      _q.setFromEuler(_e.set(h * 0.7 - 0.35, h2 * 6.28, (h2 - 0.5) * 0.7));
      this.props.put('fels', _m.compose(_v.set(ev.x + Math.cos(a) * r, -s * (tall ? 0.75 : 1.5) - 0.2, ev.z + Math.sin(a) * r), _q, _s.set(s, s * (tall ? 1.15 : 0.9), s)));
    }
  }

  /** Treibgut: Balken, Stämme und Fässer treiben auf den Wellen, dazwischen bergbare Kisten (Schatzkarten liegen in einer eisernen Truhe) */
  private flotsam(ev: WorldEvent, t: number, host: ViewHost, d: number) {
    if (d > 1500) return;
    const seed = (ev.createdAt * 0.017 + ev.x * 0.0031) % 6.28, near = ev.kind === 'schatzwrack' ? WRECK.reefR + 9 : ev.battle ? 5 : 10, span = ev.battle ? 34 : 56, P = this.props;
    const float = (x: number, z: number, dy: number, rx: number, ry: number, rz: number, s: number) => {
      _q.setFromEuler(_e.set(rx + Math.sin(t * 0.9 + x) * 0.06, ry + Math.sin(t * 0.17 + z) * 0.25, rz + Math.sin(t * 0.7 + z) * 0.08));
      return _m.compose(_v.set(x, host.heightAt(x, z) + dy + Math.sin(t * 1.3 + x) * 0.05, z), _q, _s.setScalar(s));
    };
    for (let j = 0; j < DRIFT_PER; j++) {
      const a = seed * 3 + j * 2.4, r = near + ((j * 37) % span);
      P.put('treibholz', float(ev.x + Math.cos(a) * r, ev.z + Math.sin(a) * r, -0.42, 0.05, a * 1.7, 0.04, 0.8 + (j % 3) * 0.2));
    }
    for (let j = 0; j < LOGS_PER; j++) {
      const a = seed * 2 + j * 2.1 + 0.9, r = near + 4 + ((j * 23) % span);
      P.put('baumstamm', float(ev.x + Math.cos(a) * r, ev.z + Math.sin(a) * r, -0.72, 0, a * 2.3, 0, 0.9));
    }
    for (let j = 0; j < BARRELS_PER; j++) {
      const a = seed * 5 + j * 1.31, r = near + 2 + ((j * 53) % span), up = j % 3 === 0;
      P.put('fass', float(ev.x + Math.cos(a) * r, ev.z + Math.sin(a) * r, up ? -0.55 : 0.02, up ? 0.2 : Math.PI / 2, a, 0.1, 1.05));
    }
    for (const c of ev.crates ?? []) {
      if (c.taken) continue;
      const chest = c.kind === 'karte';
      P.put(chest ? 'eisentruhe' : 'kiste', float(c.x, c.z, chest ? -0.22 : -0.3, 0.12, (c.x * 0.3 + c.z * 0.7) % 6.28, 0.1, chest ? 1.45 : 1.35));
    }
  }
}

/** Plätze auf dem Floß: x, z, Blickrichtung (rad), Haltung (Nummer in `CASTAWAY_POSES`: 0 winkend, 1 sitzend, 2 kniend, 4 liegend) */
const SEATS: readonly (readonly [number, number, number, number])[] = [[-0.55, 1.35, 0.1, 0], [-1.1, -0.55, 0.5, 1], [1.05, 0.95, -0.35, 2], [0.1, -1.05, 0.05, 4], [-1.05, 0.55, 1.1, 2], [1.2, -0.7, -0.7, 1]];
const _m2 = new Matrix4();
const _q2 = new Quaternion();
