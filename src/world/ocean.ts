import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshToonMaterial,
  RedFormat,
  RGFormat,
  Vector3,
  Vector4,
  type Texture,
} from 'three';
import { WAVES, WORLD_RADIUS } from '../data/world';
import { PIPELINE, RENDER_LOOK, type TierUniforms } from '../data/qualityTiers';
import { cubeUvDefines, envShared } from '../render/ibl';
import { planarShared } from '../render/planarReflection';
import { toonShared } from '../render/toon';
import { WATER_ALPHA } from '../render/outline';
import { SEA_COLOR_GLSL } from '../data/oceanLook';
import { forgeSet } from '../graphics/pbrMaterialForge';
import { fogUniforms } from '../render/atmosphere';
import { ensureCsm } from '../render/csm';
import { markShared } from '../render/dispose';
import { DRY_EDGE_ON, DRY_GLSL, MAX_DRY, packDryHull, type DryHullSpec } from './dryHull';
/** Weiche Lichtrampe fürs Wasser: keine harten Hell-Dunkel-Bänder auf den Wellen */
const SOFT_RAMP = (() => {
  const n = 32;
  const d = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const t = i / (n - 1); d[i] = Math.round(255 * (0.62 + 0.38 * Math.pow(t, 0.8))); }
  const t = new DataTexture(d, n, 1, RedFormat);
  t.magFilter = t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return markShared(t);
})();

const LIT_KNEE = RENDER_LOOK.litShoulder.knee.toFixed(3);
const LIT_SHOULDER = RENDER_LOOK.litShoulder.shoulder.toFixed(2);
const G = 9.81;
// deckt die ganze Meeresscheibe (seit 4.5C 15 930 m Radius: rund 8 m je Texel; Inseln liegen alle innerhalb von 15 500 m)
const SHORE_SIZE = WORLD_RADIUS * 2.04;
/** 4.9.6e-Fix: leere Landmaske (1 × 1, kein Land) – der Sampler braucht immer eine Textur */
const LAND_NONE = (() => { const t = new DataTexture(new Uint8Array([0]), 1, 1, RedFormat); t.needsUpdate = true; return t; })();
// Auflösung wächst mit der Welt: eine Zelle bleibt rund 5,5 m groß (sonst würden Brandung und Flachwasser grob); seit 4.3B 4096 × 4096 (ein Byte je Zelle)
const SHORE_RES = 4096;
const MAX_WAKE = PIPELINE.wake;
/** Schiffe, deren Rumpfschaum und Bugwelle das Wasser zeichnet (das eigene und die nächsten) */
const MAX_HULL = 6;
/** Wellen laufen mit einem Bruchteil der echten Tiefwasser-Geschwindigkeit: im Spiel wirkt das Meer sonst wie ein reißender Fluss */
const WAVE_SPEED = 0.42;

/**
 * Wellengruppen (4.4.1): die drei langen Wellen laufen in Sätzen – mehrere hohe Wellen hintereinander, dann ruhigeres Wasser – wie echte Dünung.
 * Die Hüllkurve wandert mit der halben Phasengeschwindigkeit (Gruppengeschwindigkeit im Tiefwasser) und gilt gleich auf CPU und GPU.
 * `gk`/`gw` = Wellenzahl und Kreisfrequenz der Hülle, `gp` = Phase, `ga` = Stärke (0 = keine Gruppe).
 */
interface WaveConst { k: number; c: number; dx: number; dz: number; amp: number; h: number; len: number; gk: number; gw: number; gp: number; ga: number }

const GROUP_AMP = [0.34, 0.3, 0.24];

const WAVE_CONST: WaveConst[] = WAVES.map((w, i) => {
  const k = (Math.PI * 2) / w.length;
  const a = (w.dir * Math.PI) / 180;
  const c = Math.sqrt(G / k) * WAVE_SPEED;
  const gk = k / (7 + i * 2);
  return { k, c, dx: Math.cos(a), dz: Math.sin(a), amp: w.amp, h: w.steep / (k * 5), len: w.length, gk, gw: gk * c * 0.5, gp: i * 2.1, ga: GROUP_AMP[i] ?? 0 };
});

/**
 * 4.9.8a-Hotfix: Monsterwellen im Orkan – ab Wellenstärke `from` (über Sturm 2,7) bis `from + span` (Orkan 4,3) werden die `big` langen Wellen
 * um `steep` steiler (Kämme spitzer, Täler breiter) und die Schaumschwelle sinkt um `foam`. CPU (Schiffe) und GPU rechnen dieselben Zahlen.
 */
export const ORKAN_SEA = { from: 3.0, span: 1.3, steep: 0.7, big: 3, foam: 0.07 } as const;

const f = (n: number) => n.toFixed(6);

/** GLSL-Funktion mit fest eingesetzten Wellen – identisch mit der CPU-Version unten. */
export const GERSTNER_GLSL = /* glsl */ `
  uniform float uTime;
  uniform float uWaveScale;
  uniform vec3 uCamPos;
  vec3 skGerstner(vec2 p, out vec3 nrm, out float crest) {
    vec3 disp = vec3(0.0);
    vec3 n = vec3(0.0, 1.0, 0.0);
    crest = 0.0;
    float dist = length(p - uCamPos.xz);
    float hs = min(uWaveScale, 1.0);
    // 4.9.8a-Hotfix: im Orkan (Wellen über 3,0) werden die drei langen Wellen bis 1,7 × steiler (Sturm 2,7 bleibt wie bisher)
    float hsB = hs + ${f(ORKAN_SEA.steep)} * clamp((uWaveScale - ${f(ORKAN_SEA.from)}) / ${f(ORKAN_SEA.span)}, 0.0, 1.0);
    ${WAVE_CONST.map((w, i) => `{
      float fd = 1.0 - smoothstep(${f(w.len * 7)}, ${f(w.len * 16)}, dist);
      ${w.ga > 0 ? `float gE = 1.0 + ${f(w.ga)} * sin(${f(w.gk)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y) - ${f(w.gw)} * uTime + ${f(w.gp)});` : 'float gE = 1.0;'}
      float A = ${f(w.amp)} * uWaveScale * fd * gE;
      float H = ${f(w.h)} * ${i < ORKAN_SEA.big ? 'hsB' : 'hs'} * fd * (0.5 + 0.5 * gE);
      float ph = ${f(w.k)} * (${f(w.dx)} * p.x + ${f(w.dz)} * p.y - ${f(w.c)} * uTime);
      float cf = cos(ph); float sf = sin(ph);
      disp += vec3(${f(w.dx)} * H * cf, A * sf, ${f(w.dz)} * H * cf);
      n.x -= ${f(w.dx * w.k)} * A * cf;
      n.z -= ${f(w.dz * w.k)} * A * cf;
      n.y -= ${f(w.k)} * H * sf;
      crest += ${f(w.k)} * H * sf;
    }`).join('\n')}
    nrm = normalize(n);
    return disp;
  }
`;


/** Wasserverdrängung der Schiffe. Am Rumpf (Bugwulst, Mulden an der Bordwand, kurzer V-Ansatz) rechnet `skHullH` in
 *  Schiffskoordinaten; alles dahinter (Kelvin-Kämme mit Querwellen, Heckmulde) liegt als Spur im Wasser: `skWakeH` folgt
 *  den gespeicherten Spurpunkten und bleibt in Kurven dort, wo das Schiff gefahren ist, statt am Heck zu schwenken.
 *  Läuft im Vertex-Shader (echte Geometrie) und im Fragment-Shader (Normale per Differenz). */
function hullGlsl(wakeN: number): string { return /* glsl */ `
  uniform float uWakeN;
  uniform vec4 uHull[${MAX_HULL}];
  uniform vec4 uHullD[${MAX_HULL}];
  uniform vec4 uWake[${MAX_WAKE}];
  uniform vec4 uWakeD[${MAX_WAKE}];
  float skHullH(vec2 p) {
    float H = 0.0;
    for (int i = 0; i < ${MAX_HULL}; i++) {
      vec4 hd = uHullD[i];
      if (hd.w <= 0.0 || hd.z < 0.02) continue;
      vec4 hh = uHull[i];
      bool trail = hh.w > 0.5;
      vec2 dp = p - hh.xy;
      vec2 f = vec2(sin(hh.z), cos(hh.z));
      float lz = dot(dp, f);
      float lx = dot(dp, vec2(f.y, -f.x));
      float hl = hd.x * 0.5, hw = hd.y * 0.5, sp = hd.z;
      if (lz < -hl * 2.6 || lz > hl * 2.0 || abs(lx) > hw * 4.0 + hl * 1.4) continue;
      float amp = clamp(hd.y * 0.12, 0.2, 1.0) * sp * hd.w;
      float ax = abs(lx);
      float behind = hl - lz;
      // Bugwulst: das Wasser staut sich vor dem Steven
      float ahead = max(lz - hl, 0.0);
      float bow = exp(-(ahead * ahead) / (hw * hw * 0.9 + 0.3) - (lx * lx) / (hw * hw * 1.6 + 0.3));
      // Der Wulst gehört vor den Steven: ohne diesen Faktor lief er (ahead = 0) als Band entlang der ganzen Mittellinie nach hinten und brach hinter dem Schiff
      // an der Grenze der Rumpf-Schleife hart ab (der Buckel mit scharfer Kante im Kielwasser). Jetzt steigt er erst ab der Schiffsmitte weich zum Bug an.
      H += amp * 1.25 * bow * smoothstep(hl * 0.35, hl * 1.0, lz) * (1.0 - smoothstep(hl * 0.5, hl * 1.2, ahead));
      // Mulde an der Bordwand (Wasser wird zur Seite gedrückt)
      float sideT = exp(-pow((ax - hw * 1.15) / (hw * 0.55 + 0.2), 2.0));
      H -= amp * 0.55 * sideT * smoothstep(-hl * 1.1, hl * 0.2, lz) * (1.0 - smoothstep(hl * 0.8, hl * 1.1, lz));
      if (behind > 0.0) {
        float rx = hw * 0.7 + behind * 0.34;
        float wdt = 0.7 + behind * 0.08 + hw * 0.15;
        float rid = exp(-pow((ax - rx) / wdt, 2.0));
        float osc = 0.62 + 0.38 * cos(behind * (6.2831853 / (hd.x * (0.28 + 0.25 * sp))));
        float dec = smoothstep(0.0, hl * 0.35, behind) / (1.0 + behind / (hl * 1.6));
        // Schiffe mit Spur: der V-Ansatz endet am Heck, den Rest zeichnet die Spur im Wasser
        float cut = 1.0 - smoothstep(hl * 1.7, hl * 2.4, behind);
        H += amp * 0.95 * rid * osc * dec * cut;
        if (false) {
          float lam = hd.x * (0.55 + 0.55 * sp);
          float tr = cos(6.2831853 * (behind - hl * 1.6) / lam);
          float lat = exp(-pow(ax / (hw * 2.6 + behind * 0.22), 2.0));
          H += amp * 0.4 * tr * lat * smoothstep(hl * 1.8, hl * 2.6, behind) / (1.0 + behind / (hl * 2.0)) * (1.0 - smoothstep(hl * 4.5, hl * 6.5, behind));
          float sternD = max(-lz - hl, 0.0);
          float chan = exp(-(lx * lx) / (hw * hw * 1.3 + 0.2));
          H -= amp * 0.42 * chan * smoothstep(0.0, hl * 0.4, sternD) * (1.0 - smoothstep(hl * 1.5, hl * 4.5, sternD)) * step(0.0, -lz - hl * 0.8);
        }
      }
    }
    return H;
  }
  /** Spur im Wasser: Höhe aus den gespeicherten Heckpunkten (Weltposition, Richtung, Halbbreite, Tempo) */
  /** Nächster Punkt auf dem Spurzug: seitlicher Abstand zur gefahrenen Bahn, Alter, Halbbreite, Tempo (m/s) und Stärke an dieser
   *  Stelle. Die Spur ist in Weltkoordinaten gespeichert und biegt sich darum in Kurven mit dem Fahrweg. */
  void skWakeFind(vec2 p, out float bs, out float bage, out float bhw, out float bspd, out float bstr) {
    float best = 1e9;
    float endK = 1.0;
    float idxK = 1.0;
    bs = 0.0; bage = 0.0; bhw = 0.0; bspd = 0.0; bstr = 0.0;
    for (int i = 0; i < ${wakeN}; i++) {
      // die Stufe begrenzt die genutzten Spurpunkte über ein Uniform (gleiches Programm auf jeder Stufe)
      if (float(i) >= uWakeN) break;
      vec4 w = uWake[i];
      if (w.w <= 0.0) continue;
      vec2 d0 = p - w.xy;
      if (dot(d0, d0) > 6400.0) continue;
      vec4 w2 = (float(i) + 1.0 < uWakeN) ? uWake[i + 1] : vec4(0.0);
      bool two = w2.w > 0.0;
      vec4 d1 = uWakeD[i];
      vec4 d2 = two ? uWakeD[i + 1] : d1;
      vec2 ab = (two ? w2.xy : w.xy) - w.xy;
      float tt = clamp(dot(d0, ab) / max(dot(ab, ab), 1e-3), 0.0, 1.0);
      vec2 q = w.xy + ab * tt;
      vec2 e = p - q;
      float dq = dot(e, e);
      if (dq < best) {
        best = dq;
        vec2 dir = mix(d1.xy, d2.xy, tt);
        dir /= max(length(dir), 1e-3);
        bs = dot(e, vec2(dir.y, -dir.x));
        bage = mix(w.z, two ? w2.z : w.z, tt);
        bhw = mix(d1.z, d2.z, tt);
        bspd = mix(d1.w, d2.w, tt);
        bstr = mix(w.w, two ? w2.w : w.w, tt);
        // An den Enden der Spur (Heck und ältester Punkt) läuft sie weich aus, statt mit einer geraden Kante abzuschneiden
        float beyond = (!two || (tt <= 0.0 && i == 0)) ? abs(dot(e, dir)) : 0.0;
        endK = 1.0 - smoothstep(0.0, 4.0 + bhw * 1.5, beyond);
        // die letzten Spurpunkte des Feldes blenden aus (sonst endet die Spur bei Tempo mit einer hellen Querlinie, bevor das Alter sie auflöst)
        idxK = 1.0 - smoothstep(uWakeN - 10.0, uWakeN - 2.0, float(i) + tt);
      }
    }
    bstr *= endK * idxK;
  }
  // Ozean-Teilung (4.6B, Erdspalter-Ultimate): ein Graben entlang der Strecke a → b (uTrench), Halbbreite uTrenchD.x, Tiefe uTrenchD.y,
  // weicher Rand uTrenchD.z. Das verdrängte Wasser türmt sich an den Rändern zu Wällen auf; die Enden laufen spitz zu.
  // CPU-Zwilling: trenchCPU (gleiche Zahlen), damit Schiffe und Treibgut mit absinken.
  uniform vec4 uTrench;
  uniform vec4 uTrenchD;
  float skTrench(vec2 p) {
    if (uTrenchD.y <= 0.0) return 0.0;
    vec2 a = uTrench.xy, ab = uTrench.zw - uTrench.xy;
    float u = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
    float d = length(p - a - ab * u);
    float endK = smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.9, 1.0, u));
    float hw = uTrenchD.x * (0.4 + 0.6 * endK);
    float k = 1.0 - smoothstep(hw, hw + uTrenchD.z, d);
    float wall = smoothstep(hw, hw + uTrenchD.z * 0.7, d) * (1.0 - smoothstep(hw + uTrenchD.z * 0.7, hw + uTrenchD.z * 2.4, d));
    return uTrenchD.y * endK * (0.22 * wall - k);
  }
  // Die Spur selbst verformt das Wasser nicht: an den Grenzen zwischen Spurabschnitten springt eine Höhe und erzeugt Haarlinien.
  float skDispH(vec2 p) { return skHullH(p) + skTrench(p); }
`; }

/** Graben der Ozean-Teilung (wie `skTrench` im Shader): negative Höhe im Graben, kleine Wälle am Rand */
export function trenchCPU(x: number, z: number, t: { ax: number; az: number; bx: number; bz: number; hw: number; depth: number; soft: number }): number {
  if (!(t.depth > 0)) return 0;
  const abx = t.bx - t.ax, abz = t.bz - t.az;
  const u = Math.min(1, Math.max(0, ((x - t.ax) * abx + (z - t.az) * abz) / Math.max(abx * abx + abz * abz, 1e-4)));
  const d = Math.hypot(x - t.ax - abx * u, z - t.az - abz * u);
  const ss = (e0: number, e1: number, v: number) => { const k = Math.min(1, Math.max(0, (v - e0) / (e1 - e0))); return k * k * (3 - 2 * k); };
  const endK = ss(0, 0.1, u) * (1 - ss(0.9, 1, u));
  const hw = t.hw * (0.4 + 0.6 * endK);
  const k = 1 - ss(hw, hw + t.soft, d);
  const wall = ss(hw, hw + t.soft * 0.7, d) * (1 - ss(hw + t.soft * 0.7, hw + t.soft * 2.4, d));
  return t.depth * endK * (0.22 * wall - k);
}

/** CPU-Zwilling von `skGerstner` (Verschiebung des Gitterpunkts x/z, Höhe y); seit 4.9.8c-1 exportiert für die Seegang-Prüfung */
export function gerstnerCPU(x: number, z: number, t: number, scale: number, out: { x: number; y: number; z: number }) {
  const hs = Math.min(scale, 1);
  const hsB = hs + ORKAN_SEA.steep * Math.min(1, Math.max(0, (scale - ORKAN_SEA.from) / ORKAN_SEA.span));
  out.x = 0; out.y = 0; out.z = 0;
  for (let i = 0; i < WAVE_CONST.length; i++) {
    const w = WAVE_CONST[i];
    const gE = w.ga > 0 ? 1 + w.ga * Math.sin(w.gk * (w.dx * x + w.dz * z) - w.gw * t + w.gp) : 1;
    const ph = w.k * (w.dx * x + w.dz * z - w.c * t);
    const cf = Math.cos(ph);
    const hk = w.h * (i < ORKAN_SEA.big ? hsB : hs) * (0.5 + 0.5 * gE);
    out.x += w.dx * hk * cf;
    out.z += w.dz * hk * cf;
    out.y += w.amp * scale * gE * Math.sin(ph);
  }
}

/** Polargitter: dicht um die Kamera, nach außen gröber. */
function buildGrid(segs: number): BufferGeometry {
  const inner = 1.2;
  const outer = 6000;
  const ratio = 1 + (Math.PI * 2) / segs;
  const rings = Math.ceil(Math.log(outer / inner) / Math.log(ratio));
  const pos = new Float32Array((1 + rings * segs) * 3);
  let r = inner;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2 + (i % 2) * (Math.PI / segs);
      const o = (1 + i * segs + j) * 3;
      pos[o] = Math.cos(a) * r;
      pos[o + 2] = Math.sin(a) * r;
    }
    r *= ratio;
  }
  const idx: number[] = [];
  for (let j = 0; j < segs; j++) idx.push(0, 1 + ((j + 1) % segs), 1 + j);
  for (let i = 0; i < rings - 1; i++) {
    const a0 = 1 + i * segs;
    const b0 = 1 + (i + 1) * segs;
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

export interface IslandShape { x: number; z: number; r: number; /** Küstenlinie wie in islandGround (sonst Kreis) */ coast?: { a: number; f: number; p: number }[]; base?: number; /** 4.9.6e: eigener Küstenabstand in Metern (Inselkoordinaten, 0 an Land) statt der Strahl-Rechnung */ shore?: (lx: number, lz: number) => number }

export class Ocean {
  readonly mesh: Mesh;
  readonly uniforms = {
    uTime: { value: 0 },
    uWaveScale: { value: 1 },
    uCamPos: { value: new Vector3() },
    uOrigin: { value: new Vector3() },
    uShore: { value: null as DataTexture | null },
    /** 4.9.6e-Fix: Maske des Inselkerns (1 = festes Land weit über dem Wasser, dort wird keine Wasserfläche gezeichnet) und ihr Rahmen (x0, z0, 1/Breite, 1/Tiefe) */
    uLandMask: { value: LAND_NONE as DataTexture },
    uLandBox: { value: new Vector4(0, 0, 0, 0) },
    uShoreSize: { value: SHORE_SIZE },
    uWorldR: { value: WORLD_RADIUS },
    uDeep: { value: new Color(0x0b6a96) },
    /** Mitteltiefes Wasser (Azur) und heller Sand des Meeresgrunds (derselbe Ton wie der Inselstrand) */
    uMid: { value: new Color(0x0e93c9) },
    uSand: { value: new Color(0xf3e5c2) },
    uShallow: { value: new Color(0x33c4d2) },
    /** Strandlagune (Smaragd-Türkis) und offene See (Kobalt), 4.4C: setzt Environment je Bild aus den Tageszeit-Farben */
    uLagoon: { value: new Color(0x2ad6b4) },
    uAbyss: { value: new Color(0x0b3d8a) },
    /** Kleinwellen aus der Schmiede (Satz `wasser`, 1024 px): Normalkarte und Stärke nach Grafikstufe (0 aus, 0,5 eine Lage, 1 zwei Lagen) */
    uWaterN: { value: null as Texture | null },
    uWaterK: { value: 1 },
    /** Lichtstreuung durch dünne Wellenkämme im Gegenlicht (Stärke je Stufe) */
    uSss: { value: 1 },
    /** 4.94A – Stufen-Uniforms (gleiches Programm auf jeder Stufe): Stufe 0 … 2, Stärke der Lichtnetze, genutzte Kielwasser-Punkte */
    uQualityTier: { value: 1 },
    uCausticsStrength: { value: 1 },
    uWakeN: { value: MAX_WAKE as number },
    /** HDR-Umgebungskarte des Himmels (PMREM, render/ibl.ts) und ihr Schalter; Planar-Spiegelung (render/planarReflection.ts) */
    uSkEnv: envShared.map,
    uEnvOn: toonShared.envOn,
    uPlanar: planarShared.uPlanar,
    uPlanarVP: planarShared.uPlanarVP,
    uUsePlanarReflection: planarShared.uUsePlanarReflection,
    uFoam: { value: new Color(0xffffff) },
    uZenith: { value: new Color(0x2a7fd6) },
    uHorizon: { value: new Color(0xbfe8ff) },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uSunCol: { value: new Color(1, 1, 1) },
    uSpecK: { value: 1 },
    /** Windrichtung (wie heading) und Stärke 0 … 1 für Schaumstreifen */
    uWindDir: { value: 0 },
    uWindK: { value: 0.3 },
    /** Mikro-Wellen und Glitzern (nach Grafikstufe) */
    uDetail: { value: 1 },
    /** 0 = Wasser im Alpha markieren (nur mit Post-Effekten), 1 = undurchsichtig */
    uWaterAlpha: WATER_ALPHA,
    /** Regenstärke 0 … 1: Tropfen schlagen Ringwellen ins Wasser (Normalen) */
    uRain: { value: 0 },
    uWake: { value: Array.from({ length: MAX_WAKE }, () => new Vector4()) },
    /** Spurpunkte: Richtung x, z, Halbbreite, Tempo in m/s */
    uWakeD: { value: Array.from({ length: MAX_WAKE }, () => new Vector4()) },
    /** Rümpfe: x, z, Kurs, 0 und Länge, Breite, Tempo 0 … 1, Sichtbarkeit */
    uHull: { value: Array.from({ length: MAX_HULL }, () => new Vector4()) },
    uHullD: { value: Array.from({ length: MAX_HULL }, () => new Vector4()) },
    /** Ozean-Teilung (4.6B): Strecke a (x, z) → b (z, w) und Halbbreite, Tiefe, weicher Rand (Tiefe 0 = aus) */
    uTrench: { value: new Vector4() },
    uTrenchD: { value: new Vector4() },
    /** 4.9.8c-1: trockene Rümpfe – inverse Rumpfmatrix (Maße in der vierten Zeile) und Grundriss (e, p, s, an); siehe `world/dryHull.ts` */
    uDry: { value: Array.from({ length: MAX_DRY }, () => new Matrix4()) },
    uDryS: { value: Array.from({ length: MAX_DRY }, () => new Vector4()) },
    /** 4.9.8c-2: 1 = Kamera steht im trockenen Inneren eines Rumpfs (Unterdeck): Maske prüft auch den kameranahen Rand jedes Pixels */
    uDryNear: { value: 0 },
  };
  /** Zustand der Ozean-Teilung (CPU-Zwilling der Uniforms) */
  readonly trench = { ax: 0, az: 0, bx: 0, bz: 0, hw: 0, depth: 0, soft: 6 };
  /** Graben setzen (Tiefe 0 = aus); wirkt im Shader und in `heightAt` */
  setTrench(ax: number, az: number, bx: number, bz: number, hw: number, depth: number, soft = 6) {
    const t = this.trench;
    t.ax = ax; t.az = az; t.bx = bx; t.bz = bz; t.hw = hw; t.depth = Math.max(0, depth); t.soft = soft;
    this.uniforms.uTrench.value.set(ax, az, bx, bz);
    this.uniforms.uTrenchD.value.set(hw, t.depth, soft, 0);
  }
  private material: MeshToonMaterial;
  private wakeCount = MAX_WAKE;
  private gridSegs = 96;
  /** Schiffe mit Wasserverdrängung je Grafikstufe (Handys rechnen weniger) */
  private hullMax = MAX_HULL;
  private tmp = { x: 0, y: 0, z: 0 };

  constructor() {
    this.material = this.makeMaterial();
    this.mesh = new Mesh(buildGrid(96), this.material);
    this.mesh.frustumCulled = false;
    // Wasser bekommt keine Schatten: sonst wandern riesige dunkle Flecken über die Wellen
    this.mesh.receiveShadow = false;
    this.mesh.renderOrder = 0;
    this.setIslands([]);
  }

  private makeMaterial(): MeshToonMaterial {
    const mat = new MeshToonMaterial({ color: 0xffffff, gradientMap: SOFT_RAMP });
    const u = this.uniforms;
    const wakeN = this.wakeCount;
    mat.onBeforeCompile = (shader) => {
      fogUniforms(shader);
      // Normalkarte der Kleinwellen erst beim Übersetzen holen (dann steht der Satz aus dem Start schon bereit)
      if (!u.uWaterN.value) u.uWaterN.value = forgeSet('wasser').normal;
      Object.assign(shader.uniforms, u);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uOrigin;
          uniform sampler2D uShore;
          uniform float uShoreSize;
          uniform sampler2D uLandMask;
          uniform vec4 uLandBox;
          varying vec3 vSkW;
          // 4.9.8c-2: Weltlage für die Trocken-Maske mit Schwerpunkt-Interpolation (bei Kantenglättung liegt sie im abgedeckten Teil des Pixels)
          centroid varying vec3 vSkWc;
          varying float vCrest;
          ${GERSTNER_GLSL}
          ${hullGlsl(wakeN)}`)
        .replace('#include <beginnormal_vertex>', `
          vec2 skP = position.xz + uOrigin.xz;
          vec3 skN; float skCrest;
          vec3 skDisp = skGerstner(skP, skN, skCrest);
          vec3 objectNormal = skN;`)
        .replace('#include <begin_vertex>', `
          // Im Flachwasser vor der Küste werden die Wellen flacher (sonst stechen Kämme durch den Strand)
          float skShoreD = texture2D(uShore, skP / uShoreSize + 0.5).r * 255.0;
          // 4.9.8a-Final: über und dicht vor festem Land (Ankerglück: Straßen, Plätze, Kaimauern) keine Wellen – Kanal G der Landmaske
          // (1 = Land, fällt über LAND_SEAL.ramp m ins Becken ab); gleiche Rechnung auf der CPU in \`Ocean.landCalm\`
          float skCalm = 1.0;
          if (uLandBox.z > 0.0) {
            vec2 skLv = (skP - uLandBox.xy) * uLandBox.zw;
            if (skLv.x > 0.0 && skLv.y > 0.0 && skLv.x < 1.0 && skLv.y < 1.0) skCalm = 1.0 - texture2D(uLandMask, skLv).g;
          }
          vec3 transformed = position + skDisp * (0.2 + 0.8 * smoothstep(2.0, 40.0, skShoreD)) * skCalm;
          transformed.y += skDispH(skP);
          vCrest = skCrest;
          vSkW = transformed + uOrigin;
          vSkWc = vSkW;`)
        // Das Meer reicht bis zum Horizont: Punkte jenseits der Kamera-Fernebene werden knapp davor gelegt statt abgeschnitten
        .replace('#include <project_vertex>', `#include <project_vertex>
          gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999999);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `${cubeUvDefines()}#include <common>
          #define WAKE_N ${wakeN}
          #define HULL_N ${MAX_HULL}
          ${GERSTNER_GLSL}
          uniform sampler2D uShore;
          uniform float uShoreSize;
          uniform float uWorldR;
          uniform float uDryNear;
          uniform sampler2D uLandMask;
          uniform vec4 uLandBox;
          uniform vec3 uDeep, uMid, uSand, uShallow, uFoam, uZenith, uHorizon, uSunDir, uSunCol, uLagoon, uAbyss;
          uniform float uSpecK, uWindDir, uWindK, uDetail, uWaterAlpha, uRain, uWaterK, uSss;
          uniform float uQualityTier, uCausticsStrength, uEnvOn, uUsePlanarReflection;
          uniform sampler2D uWaterN;
          uniform sampler2D uSkEnv;
          uniform sampler2D uPlanar;
          uniform mat4 uPlanarVP;
          ${hullGlsl(wakeN)}
          ${DRY_GLSL}
          varying vec3 vSkW;
          centroid varying vec3 vSkWc;
          varying float vCrest;
          #include <cube_uv_reflection_fragment>
          vec2 skOsc(float a, float b) { return vec2(sin(uTime * a), cos(uTime * b)) * 2.0; }
          float skHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
          float skNoise(vec2 p) {
            vec2 i = floor(p); vec2 fr = fract(p); fr = fr * fr * (3.0 - 2.0 * fr);
            return mix(mix(skHash(i), skHash(i + vec2(1, 0)), fr.x), mix(skHash(i + vec2(0, 1)), skHash(i + vec2(1, 1)), fr.x), fr.y);
          }
          // Regentropfen als Wellen IN der Wasseroberfläche: je Zelle (Kantenlänge cs, Meter) ein Tropfen an zufälliger Stelle, dessen
          // Ringwelle (Wellenpaket der Breite ~0,11 · rm, wandert bis zum Radius rm, dabei abklingend) die Normale kippt. Das verformt
          // Spiegelung, Sonnenglanz und Licht wie echtes Wasser; geprüft werden nur die vier nächsten Zellen (Ringe bleiben unter 0,5 Zellen)
          vec2 skRainRipples(vec2 p, float cs, float rm, float seed, float dens) {
            vec2 q = p / cs;
            vec2 c0 = floor(q);
            vec2 f = fract(q);
            vec2 sg = vec2(f.x < 0.5 ? -1.0 : 1.0, f.y < 0.5 ? -1.0 : 1.0);
            vec2 g = vec2(0.0);
            for (int n = 0; n < 4; n++) {
              vec2 cell = c0 + vec2(mod(float(n), 2.0), floor(float(n) * 0.5)) * sg;
              float h4 = skHash(cell - seed + 5.3);
              if (h4 > dens) continue;
              float h1 = skHash(cell + seed);
              float h2 = skHash(cell * 1.7 + seed + 3.1);
              float h3 = skHash(cell + seed + 9.7);
              vec2 dv = (q - (cell + vec2(0.2 + 0.6 * h1, 0.2 + 0.6 * h2))) * cs;
              float t = fract(uTime / (0.8 + 0.8 * h3) + h3 * 7.0);
              float d = length(dv);
              float w = rm * 0.11;
              float x = d - t * rm;
              float env = exp(-(x * x) / (w * w)) * (1.0 - t) * (1.0 - t);
              // zweite, kleinere Welle läuft hinterher (wie bei einem echten Aufprall)
              float x2 = d - t * rm * 0.62;
              float env2 = exp(-(x2 * x2) / (w * w * 1.4)) * (1.0 - t) * (1.0 - t) * smoothstep(0.08, 0.3, t) * 0.55;
              float k = 6.2831853 / (w * 2.7);
              float s = sin(k * x) * env + sin(k * x2) * env2;
              g += (dv / max(d, 1e-3)) * s;
            }
            return g;
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          // Wellen-Normale und Kamm pro Pixel: keine Keile und Kanten vom groben Gitter
          // 4.9.8c-2: Pixel-Ausdehnung der Wasserfläche (vor jedem Verwerfen: Ableitungen nur in gleichförmigem Ablauf)
          vec3 skDx = dFdx(vSkW), skDy = dFdy(vSkW);
          vec3 skFw = abs(skDx) + abs(skDy);
          vec3 skNf; float skCrestF;
          vec3 skD = skGerstner(vSkW.xz, skNf, skCrestF);
          float skRad = length(vSkW.xz);
          if (skRad > uWorldR) discard;
          // 4.9.6e-Fix: unter dem Inselkern keine Wasserfläche (durch Lücken im Gelände sah man sonst blaue Dreiecke)
          if (uLandBox.z > 0.0) {
            vec2 skLq = (vSkW.xz - uLandBox.xy) * uLandBox.zw;
            if (skLq.x > 0.0 && skLq.y > 0.0 && skLq.x < 1.0 && skLq.y < 1.0 && texture2D(uLandMask, skLq).r > 0.5) discard;
          }
          // 4.9.8c-1: im Inneren trockener Rümpfe kein Wasser (Schiffsraum über die inverse Rumpfmatrix, Maske innerhalb der Bordwand)
          // 4.9.8c-2: geprüft wird an der Schwerpunkt-Lage – bei Kantenglättung rechnet die GPU ein teilweise abgedecktes Pixel sonst an der
          // Pixelmitte, die außerhalb des Dreiecks (hinter der Bordwand, außerhalb der Maske) liegen kann, und schreibt die Farbe in die eine Probe,
          // die an der Wegerung vorbei auf das Wasser im Raum sieht
          if (skDry(vSkWc)) discard;
          // Kamera im Rumpf (Unterdeck, Kajüte): der ganze Pixel-Fußabdruck darf den trockenen Raum nicht berühren (bei streifendem Blick reicht ein
          // Pixel über Meter – eine Probe sieht Wasser im Raum, die Schwerpunkt-Lage liegt jenseits der Bordwand), dazu der kameranahe Rand
          if (uDryNear > 0.5 && (skDryFoot(vSkWc, skDx, skDy) || skDry(vSkWc + normalize(cameraPosition - vSkWc) * min(length(skFw), 0.6)))) discard;
          // ebenso Dreiecke, deren Ebene dicht an der Kamera vorbeiläuft (Kamera auf Wasserhöhe: streng von der Kante gesehen, Tiefe und Lage der
          // hauchdünnen Splitter sind ungenau – einzelne Proben landeten sonst vor der Wegerung); Normale der Dreiecksebene aus den Ableitungen
          if (uDryNear > 0.5) { vec3 skNe = cross(skDx, skDy); if (abs(dot(skNe, cameraPosition - vSkW)) < ${DRY_EDGE_ON.toFixed(3)} * length(skNe)) discard; }
          float camD = distance(vSkW.xz, cameraPosition.xz);
          // Mikro-Wellen: feines, wanderndes Kräuseln bricht die glatte Fläche auf (Licht, Spiegelung, Glitzern)
          if (uDetail > 0.0) {
            vec2 rp = vSkW.xz;
            // Spektrum kleiner Windwellen (10 Oktaven, 7 m … 0,5 m): spitze Kämme, laufen mit echter
            // Tiefwasser-Geschwindigkeit in Windrichtung (± 70°) – kreuzen sich wie auf offener See
            vec2 rn = vec2(0.0);
            float wk = 0.75 + 0.6 * uWindK;
            // 4.4C: nur noch die acht längeren Windwellen werden gerechnet (Mittel sechs); alles Feinere kommt aus der Normalkarte der Schmiede
            for (int i = 0; i < 8; i++) {
              float fi = float(i);
              if (fi > 3.0 + 10.0 * (uDetail - 0.5)) break;
              // Goldener Winkel: die Wellen kommen aus allen Richtungen (kein gemeinsames Fließen), Windrichtung bevorzugt
              float ang = uWindDir + fi * 2.39996;
              float wgt = 0.3 + 0.7 * (0.5 + 0.5 * cos(ang - uWindDir));
              float len = 9.0 * pow(0.84, fi * 0.62 * 1.6);
              float k = 6.2831853 / len;
              vec2 d = vec2(sin(ang), cos(ang));
              float ph = k * dot(d, rp) - sqrt(9.81 * k) * uTime * 0.3 + fi * 1.7;
              float sh = exp(0.5 * (sin(ph) - 1.0));
              float fd = 1.0 - smoothstep(len * 10.0, len * 38.0, camD);
              rn -= d * (sh * cos(ph) * 0.032 * wgt * fd * (0.45 + 0.55 * smoothstep(0.0, 8.0, fi)));
            }
            // etwas Rauschen dazu, damit kein Muster sichtbar wird
            vec2 t1 = skOsc(0.23, 0.19) * 1.1;
            float e = 0.35;
            float r0 = skNoise(rp * 0.9 + t1);
            float rx = skNoise((rp + vec2(e, 0.0)) * 0.9 + t1);
            float rz = skNoise((rp + vec2(0.0, e)) * 0.9 + t1);
            rn += vec2(r0 - rx, r0 - rz) * 0.25 * (1.0 - smoothstep(20.0, 120.0, camD));
            skNf = normalize(skNf + vec3(rn.x, 0.0, rn.y) * uDetail * wk);
            // Kapillar- und Windwellen aus der Schmiede (4.4C): zwei Größen gegeneinander verschoben (9 m und 21 m je Kachel, die zweite gedreht),
            // mit dem Wind laufend; in der Ferne ausgeblendet (die Mipmaps glätten vorher schon)
            if (uWaterK > 0.0) {
              vec2 skWd = vec2(sin(uWindDir), cos(uWindDir));
              // 4.6J: Kachel-Brechung – eine langsame, gedrehte Verwirbelung verschiebt die Lesestelle (die Kacheln stehen nie mehr im Raster
              // nebeneinander), die kleinen Lagen blenden früher aus, eine dritte große Lage (61,7 m, gedreht) trägt die Mitte
              vec2 skWarp = vec2(sin(dot(rp, vec2(0.0213, 0.0137)) + uTime * 0.07), sin(dot(rp, vec2(-0.0151, 0.0197)) - uTime * 0.06)) * 2.6;
              vec2 rq = rp + skWarp;
              float skWf = 1.0 - smoothstep(40.0, 330.0, camD);
              vec2 skG = (texture2D(uWaterN, rq / 9.0 + skWd * (uTime * 0.05)).xy * 2.0 - 1.0) * 0.6 * (1.0 - smoothstep(30.0, 220.0, camD));
              if (uWaterK > 0.6) {
                vec2 skU2 = mat2(0.8, -0.6, 0.6, 0.8) * rq / 21.0 - skWd * (uTime * 0.022) + vec2(uTime * 0.009, 0.0);
                skG += mat2(0.8, 0.6, -0.6, 0.8) * (texture2D(uWaterN, skU2).xy * 2.0 - 1.0) * 0.45;
                vec2 skU3 = mat2(0.921, -0.391, 0.391, 0.921) * rq / 61.7 - skWd * (uTime * 0.011) + vec2(0.0, uTime * 0.004);
                skG += mat2(0.921, 0.391, -0.391, 0.921) * (texture2D(uWaterN, skU3).xy * 2.0 - 1.0) * 0.35 * smoothstep(20.0, 160.0, camD);
              }
              skNf = normalize(skNf + vec3(skG.x, 0.0, skG.y) * uWaterK * (0.42 + 0.3 * uWindK) * mix(skWf, 1.0 - smoothstep(160.0, 700.0, camD), 0.45));
            }
          }
          // Ferne See (4.4.1, 4.6J): wo die Gerstner-Wellen ausgeblendet sind, trägt ein Spektrum langer Windwellen die Wellenstruktur bis zum
          // Horizont. Bis 4.6I waren es zwei Wertrauschen-Felder auf einem Quadratraster (Zellen 20 m und 71 m): von oben und aus der Höhe lag
          // darüber ein regelmäßiges Kästchenmuster wie auf einem Rechenblock. Jetzt: bis zu 12 gerichtete Wellenzüge (goldener Winkel,
          // Wellenlängen 190 … 16 m ohne gemeinsames Raster) mit spitzen Kämmen, verwirbelten Phasen und großflächigen Wellengruppen; Züge,
          // die kürzer als gut vier Bildpunkte wären, blenden aus (kein Flimmern und kein Moiré am Horizont).
          {
            float fk = smoothstep(60.0, 560.0, camD);
            if (fk > 0.0) {
              vec2 fp = vSkW.xz;
              vec2 fwarp = vec2(sin(dot(fp, vec2(0.0061, 0.0043)) + uTime * 0.05), sin(dot(fp, vec2(-0.0039, 0.0057)) - uTime * 0.04)) * 21.0;
              // Fußabdruck eines Bildpunkts auf dem Wasser (m): wächst mit Abstand und flachem Blick
              float graze = max(abs(cameraPosition.y - vSkW.y) / max(camD, 1.0), 0.035);
              float foot = camD * 0.0011 / graze;
              vec2 fg = vec2(0.0);
              float nW = 7.0 + 5.0 * clamp(uDetail, 0.0, 1.0);
              for (int i = 0; i < 12; i++) {
                float fi = float(i);
                if (fi >= nW) break;
                float ang = uWindDir + fi * 2.39996 + 0.37;
                vec2 d = vec2(sin(ang), cos(ang));
                float len = 190.0 * pow(0.8, fi) * (1.0 + 0.09 * sin(fi * 2.3));
                float k = 6.2831853 / len;
                float wgt = 0.4 + 0.6 * (0.5 + 0.5 * cos(ang - uWindDir));
                float ph = k * dot(d, fp + fwarp * (0.35 + 0.65 * fract(fi * 0.618))) - sqrt(9.81 * k) * uTime * 0.32 + fi * 2.1;
                float sh = exp(0.65 * (sin(ph) - 1.0));
                float aa = smoothstep(2.5, 5.0, len / max(foot, 1e-3));
                fg -= d * (sh * cos(ph) * wgt * aa * (0.13 + 0.05 * fi / nW));
              }
              // Wellengruppen: großflächig, gedreht, langsam (heben und senken die Struktur, ohne Raster)
              float fgrp = 0.62 + 0.38 * sin(dot(fp, vec2(0.0021, -0.0033)) + uTime * 0.03) * sin(dot(fp, vec2(0.0029, 0.0017)) - uTime * 0.021);
              skNf = normalize(skNf + vec3(fg.x, 0.0, fg.y) * fk * fgrp * (0.5 + 0.22 * min(uWaveScale, 2.0)));
            }
          }
          // Regen: Tropfen schlagen Ringwellen ins Wasser (drei Größen: große seltene, mittlere, feines Nieseln nah an der Kamera)
          float skRainI = 0.0;
          if (uRain > 0.02 && uDetail > 0.0) {
            float dens = clamp(uRain * 1.3 - 0.08, 0.0, 1.0);
            vec2 rg = skRainRipples(vSkW.xz, 1.5, 0.7, 1.0, dens) * (1.0 - smoothstep(40.0, 100.0, camD));
            rg += skRainRipples(vSkW.xz, 3.3, 1.45, 7.0, dens * 0.8) * (1.0 - smoothstep(80.0, 190.0, camD)) * 0.85;
            rg += skRainRipples(vSkW.xz, 0.7, 0.34, 13.0, dens) * (1.0 - smoothstep(14.0, 40.0, camD)) * 0.75;
            skRainI = min(length(rg), 1.5);
            skNf = normalize(skNf + vec3(rg.x, 0.0, rg.y) * (0.42 + 0.3 * uRain));
          }
          // Schiffsverdrängung: Normale aus der Verdrängungshöhe, Brechschaum auf den steilen Kämmen
          float skHg = 0.0;
          if (uDetail > 0.0) {
            float he = 0.45;
            float h0 = skDispH(vSkW.xz);
            float hx = skDispH(vSkW.xz + vec2(he, 0.0));
            float hz = skDispH(vSkW.xz + vec2(0.0, he));
            vec2 gr = vec2(hx - h0, hz - h0) / he;
            skNf = normalize(skNf + vec3(-gr.x, 0.0, -gr.y) * 1.4);
            skHg = length(gr);
            skD.y += h0;
          }
          float sd = texture2D(uShore, vSkW.xz / uShoreSize + 0.5).r * 255.0;
          // Wassertiefe (Meter) aus dem Küstenabstand: flache Lagune am Strand, dazu Sandbänke und Riffflecken, dann der Abfall in die offene See
          float skSb = skNoise(vSkW.xz * 0.021 + 5.3) * 0.62 + skNoise(vSkW.xz * 0.057 - 2.1) * 0.38;
          float skBank = smoothstep(0.52, 0.74, skSb) * smoothstep(10.0, 45.0, sd) * (1.0 - smoothstep(60.0, 215.0, sd));
          float skZ = max(0.1 + sd * 0.042 + smoothstep(52.0, 235.0, sd) * 24.0 - skBank * (1.1 + sd * 0.028), 0.08);
          float shallow = 1.0 - smoothstep(0.0, 3.2, skZ);
          // Wassersäule (4.4C, data/oceanLook.ts): Smaragd-Lagune → Türkis (bis ~6 m) → Azur → Tiefblau → Kobalt der offenen See. Wellenberge etwas heller.
${SEA_COLOR_GLSL}
          // 4.6J: Höhen-Aufhellung der Wellenberge nur in der Nähe – aus der Höhe gesehen zeichneten die drei sich kreuzenden langen
          // Dünungen (170, 110, 64 m) sonst ein regelmäßiges Rautenraster heller und dunkler Flecken ins Meer
          float skHgtK = 1.0 - smoothstep(140.0, 520.0, camD);
          skWater *= mix(1.0, 0.94 + 0.14 * smoothstep(-0.8, 1.6, skD.y), skHgtK);
          // Ozean-Teilung: nur am Grund des Grabens schimmert nasser Meeresboden durch – die steilen Wände bleiben Wasser (4.7D)
          float skTw = uTrenchD.y > 0.0 ? clamp(-skTrench(vSkW.xz) / uTrenchD.y, 0.0, 1.0) : 0.0;
          if (skTw > 0.0) skWater = mix(skWater, vec3(0.34, 0.29, 0.21), smoothstep(0.86, 0.98, skTw) * 0.85);
          // Meeresgrund: heller Sand scheint durch das klare Wasser, Rot wird zuerst verschluckt (daher türkis);
          // Lichtnetze (Kaustiken) wandern darüber. Mit der Tiefe verschwindet der Grund.
          // 4.94A: tanzende Sonnenlicht-Netze. Die Lesestelle wird von der Wellen-Normale gebrochen (das Netz wandert und atmet mit jeder
          // Welle), zwei Netzgrößen laufen gegeneinander; scharfe, helle Fäden statt weicher Flecken. Stärke je Stufe (uCausticsStrength).
          float caust = 0.0;
          float skCFade = (1.0 - smoothstep(70.0, 260.0, camD)) * uSpecK * uCausticsStrength;
          if (skCFade > 0.003 && skZ < 9.0) {
            vec2 skCp = (vSkW.xz + skNf.xz * (0.9 + 0.5 * skZ)) * 0.5;
            float skC1 = abs(skNoise(skCp + skOsc(0.3, 0.25)) - skNoise(skCp * 1.73 - skOsc(0.21, 0.27)));
            float skC2 = abs(skNoise(skCp * 2.3 + skOsc(0.27, 0.33) + 7.0) - skNoise(skCp * 3.9 - skOsc(0.18, 0.24)));
            caust = pow(max(1.0 - clamp(skC1 * 2.7, 0.0, 1.0), 1e-4), 11.0) * 1.15 + pow(max(1.0 - clamp(skC2 * 3.1, 0.0, 1.0), 1e-4), 11.0) * 0.72;
            // feinstes Geflecht nur ab „Hoch“ und nur nah (dritte, kleine Netzgröße)
            if (uQualityTier > 0.5 && camD < 60.0) {
              float skC3 = abs(skNoise(skCp * 5.3 - skOsc(0.36, 0.31) + 3.0) - skNoise(skCp * 8.1 + skOsc(0.29, 0.22)));
              caust += pow(max(1.0 - clamp(skC3 * 3.4, 0.0, 1.0), 1e-4), 8.0) * 0.4 * (1.0 - smoothstep(25.0, 60.0, camD));
            }
          }
          vec3 skAbs = exp(-vec3(0.62, 0.11, 0.05) * skZ * 1.7);
          vec3 skBed = uSand * (0.74 + 0.2 * skNoise(vSkW.xz * 0.8 + 3.0) + caust * 1.35 * skCFade) * skAbs;
          float skVis = exp(-skZ * 0.55);
          vec3 skBase = mix(skWater, skBed * 0.95 + skWater * 0.2, clamp(skVis * 1.05, 0.0, 1.0));
          // Großflächige Farbfelder: Strömungen und Plankton färben das Meer mal türkisgrün, mal tiefblau (langsam, ohne Wandern)
          {
            // 4.6J: gedrehte Bereiche (achsparalleles Wertrauschen zeichnete aus der Höhe ein Raster ins Meer)
            vec2 skPq = mat2(0.866, -0.5, 0.5, 0.866) * vSkW.xz;
            vec2 skPr = mat2(0.6, 0.8, -0.8, 0.6) * vSkW.xz;
            float pt = skNoise(skPq * 0.0035 + skOsc(0.01, 0.013) * 0.3) * 0.65 + skNoise(skPr * 0.012 - skOsc(0.02, 0.017) * 0.3) * 0.35;
            skBase = mix(skBase, skBase * vec3(0.8, 1.1, 1.12) + vec3(0.0, 0.015, 0.02), smoothstep(0.4, 0.78, pt) * 0.55 * (1.0 - shallow));
            skBase = mix(skBase, skBase * vec3(0.88, 0.94, 1.12), (1.0 - smoothstep(0.15, 0.55, pt)) * 0.35 * (1.0 - shallow));
          }
          // Gischt auf Wellenkämmen, aufgebrochen durch Rauschen
          float nz = skNoise(vSkW.xz * 0.35 + skOsc(0.17, 0.13)) * 0.6 + skNoise(vSkW.xz * 1.3 - skOsc(0.2, 0.23)) * 0.4;
          // 4.9.8a-Hotfix: im Orkan brechen mehr Kämme zu Schaumkronen (erst über Sturm-Wellen 3,0)
          float crestT = 0.57 - 0.06 * clamp(uWaveScale - 1.0, 0.0, 2.0) - 0.04 * uWindK - 0.06 - ${f(ORKAN_SEA.foam)} * clamp((uWaveScale - ${f(ORKAN_SEA.from)}) / ${f(ORKAN_SEA.span)}, 0.0, 1.0);
          // Wellengruppen: Kämme türmen sich in langen Böen auf und fallen wieder zusammen (Schaumneigung schwankt mit)
          float grp = skNoise(mat2(0.8, -0.6, 0.6, 0.8) * vSkW.xz * 0.011 + vec2(uTime * 0.035, -uTime * 0.02)) * 0.65 + skNoise(mat2(0.28, 0.96, -0.96, 0.28) * vSkW.xz * 0.03 - uTime * 0.05) * 0.35;
          crestT -= (grp - 0.5) * 0.22;
          float crestAll = skCrestF;
          // Schaumschleppe hinter dem Kamm: dort, wo eben noch ein Kamm lief (in Laufrichtung der Hauptwelle)
          if (uDetail > 0.7) {
            vec3 nT; float cT1, cT2;
            skGerstner(vSkW.xz + vec2(${f(WAVE_CONST[1].dx)}, ${f(WAVE_CONST[1].dz)}) * 2.2, nT, cT1);
            skGerstner(vSkW.xz + vec2(${f(WAVE_CONST[1].dx)}, ${f(WAVE_CONST[1].dz)}) * 4.6, nT, cT2);
            crestAll = max(skCrestF, max(cT1 - 0.06, cT2 - 0.14) * 0.9);
          }
          float skFoam = smoothstep(crestT, crestT + 0.2, crestAll + (nz - 0.5) * 0.18);
          // Schaumkronen als zerfasernde Spitze mit Löchern statt flacher weißer Flecken
          float lace2 = skNoise(vSkW.xz * 3.3 + skOsc(0.3, 0.2)) * 0.6 + skNoise(vSkW.xz * 8.0 - skOsc(0.22, 0.26)) * 0.4;
          // Schaumplatten in Fäden aufbrechen: langgezogene Strähnen quer zur Laufrichtung plus feine Löcher
          float strand = skNoise(vec2(dot(vSkW.xz, vec2(${f(WAVE_CONST[1].dz)}, -${f(WAVE_CONST[1].dx)})) * 1.7, dot(vSkW.xz, vec2(${f(WAVE_CONST[1].dx)}, ${f(WAVE_CONST[1].dz)})) * 0.32 + sin(uTime * 0.2) * 2.0));
          skFoam *= smoothstep(0.34, 0.66, lace2 * 0.65 + strand * 0.45 + skFoam * 0.08) * 0.9;
          // Brandungsringe und Küstenlinie
          // anrollende Brandungswellen: schmale, aufgerissene Schaumlinien, die zur Küste hin dichter werden
          // (Karibik: breite Brandungszone, mehrere Wellenzüge laufen auf den Strand, dazu ein Schaumteppich, der den Sand hinauf- und herunterläuft)
          // Seegang (4.4C): bei hohen Wellen läuft die Brandung schneller, breiter und weiter hinaus (Klippen und Schären im Sturm)
          float skSurfK = clamp((uWaveScale - 0.9) / 1.6, 0.0, 1.0);
          float skSurf = sd * 0.3 - uTime * (0.55 + 0.3 * skSurfK) + nz * 1.5;
          float bands = smoothstep(0.82 - 0.1 * skSurfK, 0.985, sin(skSurf * 3.14159)) * (1.0 - smoothstep(5.0, 38.0 + 30.0 * skSurfK, sd));
          float coast = 1.0 - smoothstep(0.0, 5.5 + 4.0 * skSurfK, sd + (nz - 0.5) * 3.5);
          // blasiger Küstenschaum: dichte Kante, nach außen zerfasernde Spitze statt glatter Fläche
          float bub = skNoise(vSkW.xz * 2.2 + skOsc(0.25, 0.18)) * 0.6 + skNoise(vSkW.xz * 5.5 - skOsc(0.31, 0.22)) * 0.4;
          float coastFoam = coast * smoothstep(0.52 - coast * 0.5, 0.66 - coast * 0.45, bub);
          float wash = (1.0 - smoothstep(0.0, 9.0 + 8.0 * skSurfK, sd + (nz - 0.5) * 6.0)) * (0.5 + 0.5 * sin(uTime * (0.85 + 0.4 * skSurfK) + nz * 7.0));
          float washFoam = wash * smoothstep(0.4, 0.68, bub);
          skFoam = max(skFoam, max(max(bands * smoothstep(0.32, 0.58, bub) * 0.85, coastFoam * 0.96), washFoam * 0.7));
          // Schaumstreifen in Windrichtung (je stärker der Wind, desto mehr), wie auf echter offener See
          {
            vec2 wd = vec2(sin(uWindDir), cos(uWindDir));
            vec2 wp = vec2(dot(vSkW.xz, vec2(wd.y, -wd.x)), dot(vSkW.xz, wd));
            float lines = smoothstep(0.72, 0.94, skNoise(vec2(wp.x * 0.45, wp.y * 0.025 + sin(uTime * 0.17) * 3.0)));
            float skPatch = smoothstep(0.5, 0.85, skNoise(vSkW.xz * 0.012 + uTime * 0.01));
            float sk = lines * skPatch * smoothstep(0.25, 0.9, uWindK) * (1.0 - smoothstep(120.0, 600.0, camD)) * (1.0 - shallow);
            skFoam = max(skFoam, sk * 0.45);
          }
          // Strömung zum Weltrand
          float edgeK = smoothstep(uWorldR - 140.0, uWorldR, skRad);
          float ang = atan(vSkW.z, vSkW.x);
          float streak = smoothstep(0.6, 1.0, skNoise(vec2(ang * 260.0, skRad * 0.08 - uTime * 2.4)));
          skFoam = max(skFoam, edgeK * max(streak, smoothstep(uWorldR - 18.0, uWorldR, skRad)));
          // Kielwasser in Spurkoordinaten (seitlicher Abstand s zur gefahrenen Bahn, Alter): der Schaum liegt im Wasser, wo das
          // Schiff gefahren ist, biegt sich in Kurven mit dem Fahrweg, wird mit der Zeit breiter, dünner und zerfasert
          float skWk = 0.0;
          {
            float ws, wage, whw, wspd, wstr;
            skWakeFind(vSkW.xz, ws, wage, whw, wspd, wstr);
            if (wstr > 0.0) {
              float ax = abs(ws);
              float w0 = whw * 0.45 + wage * 0.4;
              float core = 1.0 - smoothstep(w0 * 0.3, w0 * 1.5, ax);
              float life = wstr * (1.0 - smoothstep(0.4, 4.2, wage)) * smoothstep(0.0, 0.25, wage);
              float lace = skNoise(vSkW.xz * 1.5 + vec2(0.0, uTime * 0.1)) * 0.5 + skNoise(vSkW.xz * 4.2 - uTime * 0.1) * 0.35 + skNoise(vSkW.xz * 10.0) * 0.15;
              float thr = 0.57 + (1.0 - core) * 0.32 + wage * 0.07;
              skFoam = max(skFoam, smoothstep(thr, thr + 0.16, lace + core * 0.24) * core * life * 0.75);
              skWk = (1.0 - smoothstep(0.0, w0 * 3.0, ax)) * life;
            }
          }
          float skAer = skWk * 0.8;
          // Rumpfschaum und Bugwelle: das Wasser selbst schäumt um den Rumpf (kein aufgesetztes Netz). Alles läuft in
          // Schiffskoordinaten: u = −1 Heck … +1 Bug, e = Abstand zur Bordwand. Echter Schaum ist nicht weiß und glatt:
          // er besteht aus Strähnen entlang der Strömung, Bläschen und dünnen Stellen, und färbt das Wasser rundum heller (Luftblasen).
          for (int i = 0; i < HULL_N; i++) {
            vec4 hd = uHullD[i];
            if (hd.w <= 0.0) continue;
            vec4 h = uHull[i];
            vec2 dp = vSkW.xz - h.xy;
            vec2 f = vec2(sin(h.z), cos(h.z));
            float lz = dot(dp, f);
            float lx = dot(dp, vec2(f.y, -f.x));
            float hl = hd.x * 0.5, hw = hd.y * 0.5;
            if (abs(lz) > hl * 2.0 || abs(lx) > hw * 2.5 + hl * 0.7) continue;
            float u = lz / hl;
            float prof = u >= 0.0 ? pow(max(0.0, 1.0 - pow(u, 2.3)), 0.6) : 0.78 + 0.22 * pow(max(0.0, 1.0 - pow(-u, 3.0)), 0.5);
            float sp = hd.z;
            // Strömung: Muster wandert am Rumpf entlang nach hinten
            vec2 fl = vec2(lx, lz + uTime * (0.6 + sp * 2.2));
            float streak = skNoise(vec2(fl.x * 3.0, fl.y * 0.55)) * 0.6 + skNoise(vec2(fl.x * 6.5, fl.y * 1.3) + 3.0) * 0.4;
            float bub = skNoise(fl * 5.0 + 11.0) * 0.5 + skNoise(fl * 12.0) * 0.5;
            float skPch = 0.45 + 0.55 * skNoise(fl * 0.4 + 5.0);
            float lace2 = streak * 0.55 + bub * 0.45;
            // ausgefranster Rand statt glatter Kante
            float e = abs(lx) - prof * hw + (skNoise(fl * 1.2) - 0.5) * (0.5 + sp * 0.9);
            // 1) Anlegeschaum an der Bordwand, am Bug am breitesten, mit Tempo mehr
            float along = smoothstep(-1.0, -0.25, u) * (1.0 - smoothstep(0.9, 1.15, u));
            float bowK = smoothstep(0.0, 1.0, u);
            float band = (1.0 - smoothstep(0.0, 0.35 + sp * (0.6 + bowK * 1.2), e)) * smoothstep(-0.7, 0.0, e);
            float hullFoam = smoothstep(0.4, 0.8, lace2 * 0.85 + band * skPch * 0.6) * band * along * (0.25 + 0.65 * sp);
            // 2) Bugwelle: zwei Schaumkämme laufen V-förmig vom Steven nach hinten (Kelvin-Winkel etwa 20 Grad)
            float behind = hl - lz;
            float ridge = abs(lx) - (hw * 0.55 + max(behind, 0.0) * 0.36) + (skNoise(fl * 0.9) - 0.5) * 0.8;
            float vk = smoothstep(-0.2, 1.0, behind) * (1.0 - smoothstep(hl * 0.3, hl * 1.5, behind));
            float rd = 1.0 - smoothstep(0.0, 0.45 + sp * 0.9, abs(ridge));
            float bowWave = smoothstep(0.42, 0.8, lace2 * 0.9 + rd * 0.45) * rd * vk * sp * skPch * (h.w > 0.5 ? 0.35 : 0.7);
            // 3) Gischtwulst unmittelbar vor dem Steven
            float ahead = length(vec2(lx * 0.8, max(0.0, lz - hl)));
            float sr = 1.0 - smoothstep(0.0, 1.1 + sp * 1.4, ahead);
            float bowSplash = smoothstep(0.45, 0.8, lace2 * 0.9 + sr * 0.4) * sr * step(hl * 0.7, lz) * sp;
            skFoam = max(skFoam, max(max(hullFoam, bowWave * 0.85), bowSplash * 0.8) * hd.w * 0.88);
            // Luftblasen färben das Wasser um Rumpf und Bugwellen heller und türkis (unter dem Schaum, weich auslaufend)
            float aer = (1.0 - smoothstep(0.0, 1.8 + sp * 2.4, e)) * along * (0.2 + 0.8 * sp) + rd * vk * sp * 0.7 + sr * sp * 0.6;
            skAer = max(skAer, aer * skPch * hd.w);
          }
          {
            // brechender Schaum auf den steilen Verdrängungskämmen, in Fäden aufgerissen – nicht auf den Wänden der Ozean-Teilung (4.7D: dort
            // wurde die ganze, 38 m hohe Wand zu Schaum und wirkte im Spektrum-Licht wie eine Sandklippe)
            float skWall = smoothstep(0.03, 0.2, skTw) * (1.0 - smoothstep(0.86, 0.98, skTw));
            float brk = smoothstep(0.5, 1.15, skHg) * (1.0 - smoothstep(0.03, 0.2, skTw));
            float lc = skNoise(vSkW.xz * 2.4 + skOsc(0.33, 0.2)) * 0.55 + skNoise(vSkW.xz * 6.5 - skOsc(0.25, 0.29)) * 0.45;
            skFoam = max(skFoam, smoothstep(0.5, 0.78, lc + brk * 0.4) * brk * 0.8);
            skAer = max(skAer, brk * 0.6);
            if (skWall > 0.0) {
              // die Wasserwände: dunkles, glattes Wasser, an dem Schaumfäden herabrinnen (Rauschen längs des Grabens und über die Höhe)
              vec2 tdir = normalize(uTrench.zw - uTrench.xy + vec2(1e-4, 0.0));
              float along = dot(vSkW.xz, tdir);
              float rill = smoothstep(0.64, 0.9, skNoise(vec2(along * 0.85, vSkW.y * 0.06 + uTime * 1.4)) * 0.7 + skNoise(vec2(along * 2.6, vSkW.y * 0.2 + uTime * 2.2)) * 0.3);
              skFoam = max(skFoam, rill * 0.5 * skWall);
              skBase = mix(skBase, skBase * 0.7, skWall * 0.5);
            }
          }
          skBase = mix(skBase, skBase * 1.5 + vec3(0.03, 0.1, 0.11), clamp(skAer, 0.0, 1.0) * 0.55);
          skFoam = clamp(skFoam, 0.0, 1.0);
          diffuseColor.rgb = mix(skBase, uFoam, skFoam * 0.92);`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          normal = normalize((viewMatrix * vec4(skNf, 0.0)).xyz);`)
        .replace('#include <opaque_fragment>', `
          {
            // Wasser streut wenig Licht zurück: der diffuse Anteil bleibt gedämpft (Schaum ausgenommen),
            // die Helligkeit kommt aus Himmelsspiegelung, Sonnenglanz und Licht im Wasserkörper
            outgoingLight *= mix(0.6, 1.0, skFoam);
            // 4.94A – Schulter für das beleuchtete Wasser und den Schaum (RENDER_LOOK.litShoulder): bleibt unter der Bloom-Schwelle; darüber
            // liegen nur Sonnenglitzern, Glanz und Spiegelungen, die danach dazukommen
            {
              float skL0 = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
              if (skL0 > ${LIT_KNEE}) { float skX = skL0 - ${LIT_KNEE}; outgoingLight *= (${LIT_KNEE} + skX / (1.0 + skX * ${LIT_SHOULDER})) / skL0; }
            }
            vec3 Nw = normalize(inverseTransformDirection(normal, viewMatrix));
            vec3 Vw = normalize(cameraPosition - vSkW);
            float nv = clamp(dot(Nw, Vw), 1e-3, 1.0);
            // Fresnel aus geglätteter Normale: flach geschaut kippt sonst jede Kräuselung zwischen dunkel und gleißend (Seidenstreifen)
            float nvF = clamp(dot(normalize(mix(Nw, vec3(0.0, 1.0, 0.0), 0.5)), Vw), 1e-3, 1.0);
            // Fresnel (Schlick, Wasser F0 = 0,02): flach geschaut spiegelt das Meer den Himmel fast vollständig
            float fr = 0.02 + 0.98 * pow(max(1.0 - nvF, 1e-4), 5.0);
            fr = clamp(fr * 1.15, 0.0, 1.0) * (1.0 - skFoam);
            vec3 R = reflect(-Vw, Nw);
            R.y = abs(R.y);
            float sdot = max(dot(R, uSunDir), 1e-4);
            // Himmelsspiegelung: Horizontverlauf, Aufhellung am Horizont, warmer Schein um die Sonne (Streuung in der Luft)
            vec3 skyC = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.55));
            skyC = mix(skyC, uHorizon * 1.12, (1.0 - clamp(R.y * 3.0, 0.0, 1.0)) * 0.35);
            skyC += uSunCol * (pow(sdot, 6.0) * 0.28 + pow(sdot, 40.0) * 0.5) * uSpecK;
            // 4.94A – HDR-Umgebungskarte (PMREM aus dem Himmel, render/ibl.ts): Wolken, Abendrot und Sonnenhof spiegeln sich im Wasser;
            // die Sonnenscheibe selbst bleibt dem Glanz unten überlassen (begrenzt), rauer mit Wind und Entfernung
            if (uEnvOn > 0.5) {
              float skEr = clamp(0.06 + 0.1 * uWindK + 0.3 * smoothstep(60.0, 900.0, camD), 0.04, 0.6);
              vec3 skEnvC = min(textureCubeUV(uSkEnv, R, skEr).rgb, vec3(1.7));
              skyC = mix(skyC, skEnvC + uSunCol * pow(sdot, 40.0) * 0.3 * uSpecK, 0.72);
            }
            // 4.94A – Echtzeit-Planar-Spiegelung (Kino Ultra): Schiffe, Laternen und Klippen aus dem gespiegelten Bild; die Wellen-Normale
            // verzieht die Lesestelle. Alpha ≥ 0,5 = Geometrie (ersetzt den Himmel), darunter nur Leuchten (addiert). Bei schwerer See
            // (hohe Wellen, die Ebene stimmt dann nicht mehr) weich zurück zur Umgebungskarte.
            if (uUsePlanarReflection > 0.003) {
              vec4 skPc = uPlanarVP * vec4(vSkW.x, 0.0, vSkW.z, 1.0);
              if (skPc.w > 0.01) {
                vec2 skPuv = skPc.xy / skPc.w + Nw.xz * (0.045 / (1.0 + camD * 0.012));
                vec4 skPr = texture2D(uPlanar, clamp(skPuv, 0.002, 0.998));
                float skPm = smoothstep(0.3, 0.6, skPr.a);
                float skPk = uUsePlanarReflection * (1.0 - smoothstep(1.5, 2.6, uWaveScale)) * (1.0 - smoothstep(500.0, 1100.0, camD));
                skyC = mix(skyC, skPr.rgb, skPm * skPk) + skPr.rgb * (1.0 - skPm) * skPk;
              }
            }
            outgoingLight = mix(outgoingLight, skyC, fr * 0.78);
            // Sonnenglanz: GGX-Spiegelung an den Wellenfacetten. Rauer mit Wind, Entfernung und Seegang, damit
            // die Glitzerbahn zum Horizont hin breit und weich wird (kein Flimmern) und nah an der Kamera funkelt
            float rough = clamp(0.055 + 0.05 * uWindK + 0.02 * clamp(uWaveScale - 1.0, 0.0, 2.0) + 0.03 * uRain + 0.22 * smoothstep(40.0, 1400.0, camD), 0.04, 0.5);
            float a2 = rough * rough;
            vec3 Hh = normalize(uSunDir + Vw);
            float nh = clamp(dot(Nw, Hh), 0.0, 1.0);
            float dd = nh * nh * (a2 - 1.0) + 1.0;
            float D = a2 / (3.14159265 * dd * dd + 1e-5);
            float vh = clamp(dot(Vw, Hh), 0.0, 1.0);
            float Fh = 0.02 + 0.98 * pow(max(1.0 - vh, 1e-4), 5.0);
            float nl = clamp(dot(Nw, uSunDir), 0.0, 1.0);
            float spec = D * Fh * nl / (4.0 * max(nv, 0.12) * max(vh * vh, 0.1));
            outgoingLight += uSunCol * min(spec, 60.0) * 1.25 * uSpecK * (1.0 - skFoam);
            // Sonnenbahn: breiter, warmer Glanz bis zum Horizont
            float sheen = pow(sdot, 18.0);
            outgoingLight += uSunCol * sheen * 0.2 * uSpecK * (1.0 - skFoam);
            // Regenringe: die gekippten Flanken spiegeln helleren Himmel (bei bedecktem Himmel trägt das den Ring), kleine Aufprallpunkte glitzern
            {
              float ri = smoothstep(0.08, 0.9, skRainI);
              outgoingLight += (max(uHorizon * 0.55, vec3(0.09, 0.12, 0.19)) + uSunCol * 0.1 * uSpecK) * ri * (0.25 + 0.75 * nvF) * (1.0 - skFoam) * (0.6 + 0.8 * uRain);
              outgoingLight *= 1.0 - 0.07 * uRain * (1.0 - ri);
            }
            // feines Funkeln: winzige Facetten nah an der Kamera blitzen auf, wenn sie die Sonne treffen
            {
              vec2 sp2 = vSkW.xz * 5.5;
              vec2 tn = vec2(skNoise(sp2 + skOsc(0.9, 0.7)), skNoise(sp2 * 1.3 - skOsc(0.8, 1.0))) - 0.5;
              vec3 Nt = normalize(Nw + vec3(tn.x, 0.0, tn.y) * 0.5);
              float ts = pow(max(dot(reflect(-Vw, Nt), uSunDir), 1e-4), 700.0);
              outgoingLight += uSunCol * ts * 7.0 * uSpecK * uDetail * (1.0 - skFoam) * (1.0 - smoothstep(30.0, 260.0, camD));
              // zweite, feinere Funkelschicht (Sonnenreflexe auf sanften tropischen Wellen)
              vec2 sp3 = vSkW.xz * 12.0;
              vec2 tn2 = vec2(skNoise(sp3 + skOsc(1.1, 0.8)), skNoise(sp3 * 1.2 - skOsc(0.9, 1.2))) - 0.5;
              vec3 Nt2 = normalize(Nw + vec3(tn2.x, 0.0, tn2.y) * 0.7);
              float ts2 = pow(max(dot(reflect(-Vw, Nt2), uSunDir), 1e-4), 1100.0);
              outgoingLight += uSunCol * ts2 * 6.0 * uSpecK * uDetail * (1.0 - skFoam) * (1.0 - smoothstep(20.0, 150.0, camD));
            }
            // Licht im Wasserkörper: gegen die Sonne leuchten dünne Wellenkämme grün-türkis, die Wellenflanken zur Sonne werden heller
            float back = pow(clamp(dot(Vw, -uSunDir) * 0.5 + 0.5, 1e-4, 1.0), 3.0);
            float thin = clamp(skCrestF * 1.6 + 0.2, 0.0, 1.0) * smoothstep(-0.4, 1.6, skD.y);
            float face = clamp(1.0 - abs(Nw.y), 0.0, 1.0);
            // smaragdgrüne Lichtdurchlässigkeit hoher, dünner Kämme (4.4C: ab Hoch, uSss)
            // 4.94A: türkises Durchscheinen (Karibik-Türkis #2DD4BF) statt Smaragdgrün
            vec3 sssCol = mix(uShallow, vec3(0.027, 0.658, 0.52), 0.6) * 1.25;
            float skHigh = smoothstep(0.2, 1.6, skD.y);
            outgoingLight += sssCol * back * (thin * (0.6 + 0.45 * skHigh) + face * 0.45) * 0.75 * uSpecK * (1.0 - skFoam) * uSss;
            // Wasserkörper je nach Blickwinkel: steil hinabgeschaut dunkler und tiefer, mit Aufhellung durch Streulicht
            outgoingLight += mix(uDeep, uShallow, 0.35) * nl * 0.18 * uSpecK * (1.0 - skFoam) * nv;
            // Wellentäler etwas dunkler – mehr Tiefe zwischen den Wellen
            outgoingLight *= mix(1.0, mix(0.84, 1.06, smoothstep(-1.4, 1.2, skD.y)), skHgtK);
            // Ferne Wasserflächen gehen in die Horizontfarbe über
            float far = smoothstep(180.0, 1600.0, camD);
            outgoingLight = mix(outgoingLight, uHorizon * 0.82, far * 0.3);
            // Sicherheitsnetz für Handy-Grafikchips: ungültige oder riesige Werte würden vom Leuchteffekt
            // als große schwarze Flecken über das Bild verschmiert
            if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = skBase * 0.7;
            outgoingLight = clamp(outgoingLight, 0.0, 24.0);
          }
          #include <opaque_fragment>
          // Alpha 0 markiert Wasser: Kantenerkennung und Umgebungsverdeckung lassen es aus (nur mit Post-Effekten,
          // die das Bild danach wieder undurchsichtig machen – sonst wäre das Wasser auf manchen Handys durchsichtig)
          gl_FragColor.a = uWaterAlpha;`);
    };
    mat.customProgramCacheKey = () => `sk-ocean34-${wakeN}`;
    // Kaskaden-Schatten: auch ein neu gebautes Wassermaterial zählt alle Kaskaden als ein Licht
    ensureCsm(mat);
    return mat;
  }

  /**
   * Stufe anwenden (4.94A): nur Uniforms und die Gitterauflösung – das Material und sein Programm bleiben auf jeder Stufe dieselben
   * (bis 4.9.3e entstand je Stufe ein neues Wassermaterial mit eigener Kielwasser-Schleife).
   */
  setDetail(detail: number, fx: TierUniforms) {
    const u = this.uniforms;
    u.uDetail.value = Math.min(1, Math.max(0.5, detail));
    u.uWaterK.value = fx.waterK;
    u.uSss.value = fx.sss;
    u.uQualityTier.value = fx.tier;
    u.uCausticsStrength.value = fx.caustics;
    u.uWakeN.value = Math.max(4, Math.min(MAX_WAKE, fx.wakeN));
    this.hullMax = Math.max(1, Math.min(MAX_HULL, fx.hulls));
    const segs = Math.max(48, Math.round(160 * detail));
    if (segs !== this.gridSegs) {
      this.gridSegs = segs;
      this.mesh.geometry.dispose();
      this.mesh.geometry = buildGrid(segs);
    }
  }

  /** 4.9.6e-Fix: Maske des Inselkerns setzen (Zeilen = z, Spalten = x; Welt-Ursprung der ersten Zelle, Zellgröße 1 m) */
  setLandMask(data: Uint8Array, w: number, h: number, x0: number, z0: number, calm?: Uint8Array): void {
    // 4.9.8a-Final: zweiter Kanal = Wellen-Dämpfung über Land und davor (R bleibt der Inselkern zum Verwerfen)
    const rg = new Uint8Array(w * h * 2);
    for (let i = 0; i < w * h; i++) { rg[i * 2] = data[i]; rg[i * 2 + 1] = calm ? calm[i] : data[i]; }
    const tex = new DataTexture(rg, w, h, RGFormat);
    tex.magFilter = tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    this.calm = { d: calm ?? data, w, h, x0, z0 };
    const old = this.uniforms.uLandMask.value;
    if (old !== LAND_NONE) old.dispose();
    this.uniforms.uLandMask.value = tex;
    this.uniforms.uLandBox.value.set(x0, z0, 1 / w, 1 / h);
  }

  /** Abstandsfeld zu den Inseln für Flachwasser und Brandung */
  setIslands(list: IslandShape[]) {
    const data = new Uint8Array(SHORE_RES * SHORE_RES).fill(255);
    const cell = SHORE_SIZE / SHORE_RES;
    for (const s of list) {
      const reach = s.r + 255;
      const i0 = Math.max(0, Math.floor((s.x - reach) / cell + SHORE_RES / 2));
      const i1 = Math.min(SHORE_RES - 1, Math.ceil((s.x + reach) / cell + SHORE_RES / 2));
      const j0 = Math.max(0, Math.floor((s.z - reach) / cell + SHORE_RES / 2));
      const j1 = Math.min(SHORE_RES - 1, Math.ceil((s.z + reach) / cell + SHORE_RES / 2));
      for (let j = j0; j <= j1; j++) {
        const z = (j + 0.5 - SHORE_RES / 2) * cell;
        for (let i = i0; i <= i1; i++) {
          const x = (i + 0.5 - SHORE_RES / 2) * cell;
          // Abstand zur echten Küstenlinie (nicht zu einem Kreis) – sonst liegen breite Schaumringe auf dem Wasser
          let edge = s.r;
          if (s.coast && s.base) {
            const a = Math.atan2(z - s.z, x - s.x), L = (s.coast as { lut?: Float32Array }).lut;
            let k = 1;
            if (L) { const n = L.length; let f = ((a + Math.PI) / (Math.PI * 2)) * n; f -= Math.floor(f / n) * n; const i0 = Math.floor(f); k = L[i0] + (L[i0 + 1 < n ? i0 + 1 : 0] - L[i0]) * (f - i0); }
            else for (const w of s.coast) k += w.a * Math.sin(w.f * a + w.p);
            edge = s.base * k;
          }
          // 4.9.6e: Inseln mit eigenem Abstandsfeld (zerklüftete Küste, Riffe, Lagune) liefern den Küstenabstand selbst
          const d = s.shore ? s.shore(x - s.x, z - s.z) : Math.max(0, Math.hypot(x - s.x, z - s.z) - edge);
          const k = j * SHORE_RES + i;
          if (d < data[k]) data[k] = Math.min(255, Math.round(d));
        }
      }
    }
    this.shoreData = data;
    const tex = new DataTexture(data, SHORE_RES, SHORE_RES, RedFormat);
    tex.magFilter = tex.minFilter = LinearFilter;
    tex.needsUpdate = true;
    this.uniforms.uShore.value?.dispose();
    this.uniforms.uShore.value = tex;
  }

  private shoreData: Uint8Array | null = null;
  /** Abstand zur nächsten Küste in Metern (0 … 255, 255 = offene See) – dasselbe Feld, das der Shader liest (Brandungsgischt, 4.4C) */
  shoreDist(x: number, z: number): number {
    const d = this.shoreData;
    if (!d) return 255;
    const i = Math.floor(x / (SHORE_SIZE / SHORE_RES) + SHORE_RES / 2), j = Math.floor(z / (SHORE_SIZE / SHORE_RES) + SHORE_RES / 2);
    if (i < 0 || j < 0 || i >= SHORE_RES || j >= SHORE_RES) return 255;
    return d[j * SHORE_RES + i];
  }

  /** Kielwasser-Punkte: x, z, Alter in s, Stärke 0 … 1 */
  setWake(points: { x: number; z: number; age: number; strength: number; dx: number; dz: number; hw: number; spd: number }[]) {
    const arr = this.uniforms.uWake.value, dat = this.uniforms.uWakeD.value;
    for (let i = 0; i < MAX_WAKE; i++) {
      const p = points[i];
      if (p && i < this.uniforms.uWakeN.value) { arr[i].set(p.x, p.z, p.age, p.strength); dat[i].set(p.dx, p.dz, p.hw, p.spd); }
      else { arr[i].set(0, 0, 0, 0); dat[i].set(0, 0, 0, 0); }
    }
  }

  /** Schiffe, um die das Wasser schäumt (die ersten MAX_HULL zählen); Tempo 0 … 1, vis blendet weit entfernte aus */
  setHulls(list: { x: number; z: number; h: number; L: number; W: number; speed: number; vis: number; trail?: boolean }[]) {
    const a = this.uniforms.uHull.value, d = this.uniforms.uHullD.value;
    for (let i = 0; i < MAX_HULL; i++) {
      const s = i < this.hullMax ? list[i] : undefined;
      if (s) { a[i].set(s.x, s.z, s.h, s.trail ? 1 : 0); d[i].set(s.L, s.W, s.speed, s.vis); } else d[i].set(0, 0, 0, 0);
    }
  }

  /**
   * 4.9.8c-1: trockene Rümpfe (höchstens `MAX_DRY`, die ersten zählen): je Eintrag die GEZEICHNETE Rumpfmatrix (Welt, spaltenweise) und die Maße.
   * Nichts Neues je Bild: die Uniform-Felder werden überschrieben.
   */
  setDryHulls(list: readonly { m: ArrayLike<number>; spec: DryHullSpec }[], n = list.length, camInside = false) {
    this.uniforms.uDryNear.value = camInside ? 1 : 0;
    const M = this.uniforms.uDry.value, S = this.uniforms.uDryS.value, sc = this.dryScratch;
    for (let i = 0; i < MAX_DRY; i++) {
      if (i < n && list[i]) {
        packDryHull(list[i].m, list[i].spec, M[i].elements, sc);
        S[i].set(sc[0], sc[1], sc[2], sc[3]);
      } else S[i].set(0, 0, 0, 0);
    }
  }
  private readonly dryScratch = [0, 0, 0, 0];
  /** 4.9.8c-2: nur das Innen-Merkmal (Kamera im trockenen Rumpf) nachführen, die Rümpfe bleiben */
  setDryNear(camInside: boolean) { this.uniforms.uDryNear.value = camInside ? 1 : 0; }

  private calm: { d: Uint8Array; w: number; h: number; x0: number; z0: number } | null = null;
  /** 4.9.8a-Final: Wellenfaktor 0 … 1 an einer Weltposition (0 über festem Land, steigt vor Kai und Strand auf 1) – wie im Shader (bilinear) */
  landCalm(x: number, z: number): number {
    const c = this.calm;
    if (!c) return 1;
    const fx = x - c.x0 - 0.5, fz = z - c.z0 - 0.5, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= c.w - 1 || j >= c.h - 1) return 1;
    const u = fx - i, v = fz - j, d = c.d, w = c.w;
    const g = (d[j * w + i] * (1 - u) + d[j * w + i + 1] * u) * (1 - v) + (d[(j + 1) * w + i] * (1 - u) + d[(j + 1) * w + i + 1] * u) * v;
    return 1 - g / 255;
  }

  /** Wasserhöhe an einer Weltposition (für Schiffe, Bojen, Treibgut) */
  heightAt(x: number, z: number, t = this.uniforms.uTime.value, scale = this.uniforms.uWaveScale.value): number {
    // Gerstner verschiebt Punkte seitlich – Ausgangspunkt iterativ zurückrechnen
    let px = x, pz = z;
    const o = this.tmp;
    for (let i = 0; i < 3; i++) {
      gerstnerCPU(px, pz, t, scale, o);
      px -= px + o.x - x;
      pz -= pz + o.z - z;
    }
    gerstnerCPU(px, pz, t, scale, o);
    // 4.9.8a-Final: über Land und dicht davor gedämpft wie im Shader (den Flachwasser-Faktor des Shaders rechnet die CPU wie bisher nicht mit)
    const y = this.calm ? o.y * this.landCalm(x, z) : o.y;
    return this.trench.depth > 0 ? y + trenchCPU(x, z, this.trench) : y;
  }

  /** Jeden Frame: Gitter zur Kamera mitführen */
  follow(camX: number, camZ: number, camPos: Vector3) {
    const sx = Math.round(camX / 2) * 2;
    const sz = Math.round(camZ / 2) * 2;
    this.mesh.position.set(sx, 0, sz);
    this.uniforms.uOrigin.value.set(sx, 0, sz);
    this.uniforms.uCamPos.value.copy(camPos);
  }
}
