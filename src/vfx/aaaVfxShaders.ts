// 4.9.8c-12 – AAA-Endgame-VFX: die drei (und einzigen) eigenen Effekt-Shader dieses Patches (gezielte Freigabe: höchstens +3 Programme).
//
//  1. `VfxErosionRibbonShader`     – 3D-Bänder und gekrümmte Flammen-Kegel: zwei gegenläufig scrollende Rauschlagen mit Domain-Warping, harte
//     Alpha-Erosion, 3-Stufen-HDR-Rampe (Kern > 1,6 · Mitte · zerfranste Spitze/dunkler Rand), weiches Rand- und Fresnel-Ausblenden,
//     Eckpunkt-Flattern im scheinbaren Fahrtwind (`uWind`, `uShipSpeed`, je Band `aFlow`).
//  2. `VfxTurbulentFlipbookShader` – Flipbook-Teilchen: weiches Überblenden Bild N → N+1, Erosion am Lebensende (gezackte Glut-Fetzen),
//     HDR-Glut über dieselbe Rampe; Rauch mit Licht- und Schattenvolumen (Atlas-Kanal R).
//  3. `VfxLightningArcShader`       – dicke, gezackte 3D-Blitzbänder mit Nebenästen: flackernde Rausch-Verschiebung, weißer HDR-Kern,
//     blau-violette Korona.
//
// Programm-Regeln (sonst entstehen Varianten): alle drei sind `ShaderMaterial` ohne Nebel, ohne Licht, ohne `#define`-Unterschiede; Mischung
// immer vormultipliert (`One, OneMinusSrcAlpha`) – additive Teile schreiben Alpha 0, dunkle Vorhänge/Rauch Alpha > 0, so braucht kein Effekt
// eine zweite Mischung. `toneMapped` bleibt aus (gleicher Programm-Schlüssel mit und ohne Bildpuffer der Nachbearbeitung). Farben, Zeit, Wind
// und das Rauschbild sind GETEILTE Uniform-Objekte (`VFX_U`): ein Wert für alle Materialien, nichts Neues je Bild.
import {
  AddEquation, CustomBlending, DataTexture, DoubleSide, DstAlphaFactor, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor,
  RepeatWrapping, ShaderMaterial, Vector3, type Texture,
} from 'three';
import { markShared } from '../render/dispose';
import { singlePass } from '../render/shaderPool';

// ------------------------------------------------------------------------------------------------ Paletten (linear, HDR)

/** Paletten-Index je Effekt (Uniform-Feld, je Palette Kern/Mitte/Rand) */
export const VFX_PAL = {
  hellfire: 0, ghostfire: 1, storm: 2, royal: 3, blood: 4, smoke: 5, abyss: 6, ember: 7,
  // 6.0 (1.4): Meer, Erde, Pulverdampf, Ruß (Faktor = Szenenlicht), Frost, Warnfarbe der Bodenzeichen
  water: 8, earth: 9, powder: 10, soot: 11, frost: 12, warn: 13, mark: 14,
} as const;
export type VfxPalette = keyof typeof VFX_PAL;
export const VFX_PAL_COUNT = 15;

type RGB = readonly [number, number, number];
/** Kern (heiß, > 1,6 HDR bei den leuchtenden Paletten) · Mittelkörper · zerfranste Spitze / dunkler Rand */
export const VFX_PALETTES: Readonly<Record<VfxPalette, readonly [RGB, RGB, RGB]>> = {
  // Weiß-Gold · Orange-Rot · Glutrot/Ruß
  hellfire: [[2.7, 2.15, 1.35], [1.7, 0.52, 0.07], [0.3, 0.03, 0.008]],
  // Gift-Weiß · Smaragd-Türkis · Dunkelviolett
  ghostfire: [[1.75, 2.7, 2.25], [0.08, 1.3, 0.82], [0.13, 0.02, 0.27]],
  // Blitz-Weiß · Cyan-Blau · Violett
  storm: [[2.6, 2.8, 3.3], [0.32, 0.86, 2.2], [0.26, 0.06, 0.58]],
  // Sonnen-Weiß · Königsgold · Bernstein-Glut
  royal: [[2.9, 2.5, 1.6], [1.8, 1.1, 0.16], [0.42, 0.13, 0.02]],
  // Blut-Rosa · Karmesin · fast Schwarz
  blood: [[2.9, 1.35, 1.5], [1.35, 0.05, 0.12], [0.05, 0.0, 0.015]],
  // Rauch: Licht · Mitte · Schatten (Faktor über die Teilchenfarbe: Nacht dunkler)
  smoke: [[0.66, 0.63, 0.6], [0.3, 0.29, 0.28], [0.06, 0.06, 0.065]],
  // Abgrund: pechschwarz mit Karmesin-Schimmer im Licht
  abyss: [[0.22, 0.03, 0.05], [0.05, 0.008, 0.014], [0.004, 0.0, 0.002]],
  // Glutfunken
  ember: [[3.0, 2.5, 1.6], [2.0, 0.9, 0.2], [0.6, 0.12, 0.02]],
  // Wasser: Schaum im Licht · Schaum im Schatten · Meer hinter dünnen Stellen
  water: [[1.02, 1.08, 1.1], [0.6, 0.73, 0.79], [0.17, 0.29, 0.35]],
  // Erde und Sand
  earth: [[0.66, 0.54, 0.4], [0.34, 0.26, 0.18], [0.075, 0.055, 0.04]],
  // Pulverdampf
  powder: [[0.92, 0.9, 0.86], [0.52, 0.52, 0.54], [0.16, 0.16, 0.18]],
  // Ruß und Teer
  soot: [[0.21, 0.19, 0.18], [0.075, 0.068, 0.066], [0.013, 0.012, 0.014]],
  // Reif: Eisweiß · kaltes Cyan · Tiefblau
  frost: [[2.2, 2.75, 3.0], [0.42, 1.15, 1.6], [0.05, 0.12, 0.3]],
  // Gefahr: Weißglut am Rand · Signalrot-Orange · dunkles Rot
  warn: [[3.0, 2.35, 1.6], [2.1, 0.42, 0.07], [0.55, 0.035, 0.012]],
  // Zielmarken: neutral, die Teilchenfarbe gibt den Ton (Feind, Freund, Gruppe)
  mark: [[2.0, 2.0, 2.0], [1.05, 1.05, 1.05], [0.2, 0.2, 0.2]],
};

/** Rampe auf der CPU (Tests, Vorschau): gleiche Rechnung wie `skRamp` im GLSL */
export function vfxRamp(pal: VfxPalette, h: number, out: [number, number, number] = [0, 0, 0]): [number, number, number] {
  const [c, m, e] = VFX_PALETTES[pal];
  const x = Math.max(0, Math.min(1, h));
  for (let i = 0; i < 3; i++) out[i] = x < 0.5 ? e[i] + (m[i] - e[i]) * x * 2 : m[i] + (c[i] - m[i]) * (x * 2 - 1);
  return out;
}

const PAL_ORDER = (Object.keys(VFX_PAL) as VfxPalette[]).sort((a, b) => VFX_PAL[a] - VFX_PAL[b]);
function palUniform(): Vector3[] {
  const v: Vector3[] = [];
  for (const p of PAL_ORDER) for (const c of VFX_PALETTES[p]) v.push(new Vector3(c[0], c[1], c[2]));
  return v;
}

// ------------------------------------------------------------------------------------------------ Rauschbild

/** kachelbares Wertrauschen (glatt interpoliert) mit `cells` Zellen je Kante, eine Oktave */
function valueNoise(size: number, cells: number, seed: number, out: Float32Array, amp: number) {
  const lat = new Float32Array(cells * cells);
  let s = seed >>> 0;
  for (let i = 0; i < lat.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; lat[i] = s / 4294967296; }
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % cells) * cells, r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % cells, c1 = (x0 + 1) % cells;
      const a = lat[r0 + c0] + (lat[r0 + c1] - lat[r0 + c0]) * sx;
      const b = lat[r1 + c0] + (lat[r1 + c1] - lat[r1 + c0]) * sx;
      out[y * size + x] += (a + (b - a) * sy) * amp;
    }
  }
}

/** Kanalaufbau des Rauschbilds: R/G grob (Warp-Vektor), B mittel, A fein – je zwei Oktaven, kachelbar */
export const NOISE_TEX = { size: 128, cells: [[4, 8], [4, 8], [8, 16], [16, 32]] as const };

let _noise: DataTexture | null = null;
/** geteiltes, kachelbares Rauschbild (128², RGBA, linear, Mips) – einmal angelegt, nie freigegeben */
export function vfxNoiseTexture(): DataTexture {
  if (_noise) return _noise;
  const N = NOISE_TEX.size, data = new Uint8Array(N * N * 4), ch = new Float32Array(N * N);
  NOISE_TEX.cells.forEach(([a, b], c) => {
    ch.fill(0);
    valueNoise(N, a, 0x9e37 + c * 7919, ch, 0.65);
    valueNoise(N, b, 0x51ed + c * 104729, ch, 0.35);
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < ch.length; i++) { lo = Math.min(lo, ch[i]); hi = Math.max(hi, ch[i]); }
    const k = 255 / Math.max(1e-6, hi - lo);
    for (let i = 0; i < ch.length; i++) data[i * 4 + c] = Math.round((ch[i] - lo) * k);
  });
  const t = new DataTexture(data, N, N);
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return (_noise = markShared(t));
}

// ------------------------------------------------------------------------------------------------ geteilte Uniforms

/** Ein Satz für alle drei Shader (Objekte geteilt: Zeit, Wind und Fahrt einmal je Bild setzen) */
export const VFX_U = {
  uTime: { value: 0 },
  /** wahrer Wind (m/s, Welt) und Fahrt des Spielerschiffs (m/s) – Flattern der Bänder */
  uWind: { value: new Vector3() },
  uShipSpeed: { value: 0 },
  uPal: { value: palUniform() },
  uNoise: { value: null as Texture | null },
};
function shared() {
  if (!VFX_U.uNoise.value) VFX_U.uNoise.value = vfxNoiseTexture();
  return VFX_U;
}

// ------------------------------------------------------------------------------------------------ GLSL

const RAMP_GLSL = /* glsl */ `
uniform vec3 uPal[${VFX_PAL_COUNT * 3}];
vec3 skRamp(float h, float pf) {
  int p = int(pf + 0.5) * 3;
  vec3 c = uPal[p], m = uPal[p + 1], e = uPal[p + 2];
  float x = clamp(h, 0.0, 1.0);
  return x < 0.5 ? mix(e, m, x * 2.0) : mix(m, c, x * 2.0 - 1.0);
}`;

/** 1. Erosions-Band (Vorhänge, Schleier, Kanonen-Kegel) */
export const RIBBON_VERT = /* glsl */ `
uniform float uTime;
uniform vec3 uWind;
uniform float uShipSpeed;
attribute vec4 aFx;    // Palette, Stärke, Zufall, Art (0 leuchtend, 1 dunkler Vorhang)
attribute vec4 aFlow;  // Schleppe (Richtung · Länge, m) und Flatter-Stärke
attribute vec2 aDim;   // Breite und Höhe des Bands (m) für gleichmäßiges Rauschen
varying vec2 vUv;
varying vec4 vFx;
varying vec2 vDim;
varying float vFres;
void main() {
  vec3 p = position;
  float h = uv.y;
  // Flattern im scheinbaren Fahrtwind: wächst zur Spitze, läuft als Welle das Band hinauf, stärker bei Fahrt
  float sp = clamp(uShipSpeed / 12.0, 0.0, 1.0);
  float ph = aFx.z * 6.2831 + uTime * (3.3 + 2.2 * sp) + uv.x * 4.7 - h * 5.3;
  vec3 tr = aFlow.xyz;
  vec3 side = cross(normal, vec3(0.0, 1.0, 0.0));
  float sl = length(side);
  side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
  float amp = aFlow.w * h * h * (0.55 + 0.6 * sp);
  p += (normal * sin(ph) * 0.42 + side * sin(ph * 0.63 + 1.7) * 0.22 + tr * 0.06 * sin(ph * 1.31)) * amp;
  p += uWind * (0.018 * h * h * aFlow.w);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 n = normalize(normalMatrix * normal);
  vFres = abs(dot(n, normalize(-mv.xyz)));
  vUv = uv;
  vFx = aFx;
  vDim = aDim;
  gl_Position = projectionMatrix * mv;
}`;

export const RIBBON_FRAG = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
${RAMP_GLSL}
varying vec2 vUv;
varying vec4 vFx;
varying vec2 vDim;
varying float vFres;
void main() {
  float seed = vFx.z;
  // Lage in Metern (schmale Bänder bekommen mindestens eine Zungenbreite)
  vec2 q = vUv * max(vDim, vec2(1.6, 0.3));
  // Domain-Warping aus der groben Lage, dann zwei gegenläufig scrollende Lagen: gestreckte Flammenzungen (steigen) und feines Gegenrauschen
  vec2 w = texture2D(uNoise, q * 0.12 + vec2(seed, -uTime * 0.23)).rg - 0.5;
  // 4.9.8c-13: seidige Schleier – feinere, schärfere Lagen (hochfrequente Fäden längs des Bands) statt grober Zungen
  float n1 = texture2D(uNoise, vec2(q.x * 0.95, q.y * 0.3) + w * 0.45 + vec2(seed * 1.7 + uTime * 0.04, -uTime * 0.85)).b;
  float n2 = texture2D(uNoise, q * vec2(1.6, 0.9) - w * 0.3 + vec2(-seed * 0.3 - uTime * 0.19, -uTime * 1.6 + 0.37)).a;
  float n3 = texture2D(uNoise, vec2(q.x * 3.1, q.y * 0.55) + vec2(seed * 2.3, -uTime * 1.25)).b;
  float n = n1 * 0.45 + n2 * 0.3 + n3 * 0.25;
  float h = vUv.y;
  // schmal zulaufend: die Breite schrumpft zur Spitze hin auf ein Viertel
  float cx = abs(vUv.x - 0.5) * 2.0;
  float hw = 0.62 * (1.0 - 0.75 * h);
  float side = 1.0 - smoothstep(hw, hw + 0.38, cx);
  float body = pow(max(1.0 - h, 0.0), 1.25) * side;
  // scharfe Erosion, aber lange weiche Alpha-Ausläufe (nach oben und an den Rändern)
  float d = body * 1.3 - (1.0 - n) * 1.15 + 0.04;
  float a = smoothstep(0.0, 0.3, d);
  float heat = clamp(d * 1.1 + (1.0 - h) * 0.12, 0.0, 1.0);
  vec3 col = skRamp(heat, vFx.x) * vFx.y;
  float k = a * smoothstep(0.03, 0.32, vFres) * smoothstep(0.0, 0.05, h) * side;
  if (vFx.w > 0.5) {
    // dunkler Vorhang: deckt vormultipliert ab, glimmt am Rand in der Mittelfarbe
    float dk = k * (0.55 + 0.4 * n);
    float rim = 1.0 - smoothstep(0.0, 0.2, d);
    gl_FragColor = vec4(col * dk * 0.6 + skRamp(0.5, vFx.x) * rim * k * 0.35, dk);
  } else {
    gl_FragColor = vec4(col * k, 0.0);
  }
}`;

/** 2. Turbulentes Flipbook (Atlas-Kanäle: R Hitze/Licht, G Dichte, B Erosions-Schwelle) */
export const FLIPBOOK_VERT = /* glsl */ `
attribute vec2 aUvB;
attribute vec4 aCol;   // Farbe (Faktor auf die Rampe) und Deckkraft
attribute vec4 aFx;    // Überblendung N → N+1, Lebensanteil, Palette, Glut (< 0: Rauch)
varying vec2 vUv;
varying vec2 vUvB;
varying vec4 vCol;
varying vec4 vFx;
void main() {
  vUv = uv;
  vUvB = aUvB;
  vCol = aCol;
  vFx = aFx;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const FLIPBOOK_FRAG = /* glsl */ `
uniform sampler2D uAtlas;
${RAMP_GLSL}
varying vec2 vUv;
varying vec2 vUvB;
varying vec4 vCol;
varying vec4 vFx;
void main() {
  vec3 s = mix(texture2D(uAtlas, vUv).rgb, texture2D(uAtlas, vUvB).rgb, vFx.x);
  float heat = s.r, dens = s.g, ero = s.b;
  // Erosion ab 55 % der Lebenszeit: die Schwelle steigt, dünne Stellen zerfallen zuerst; am Schnitt ein Glut-Saum
  float th = smoothstep(0.55, 1.0, vFx.y) * 1.02;
  // Leuchtendes reißt hart auf (Glut), Staub, Rauch und Wasser lösen sich weich: sonst stehen sie wie ausgeschnittene Watte im Bild
  float keep = vFx.w < 0.0 ? smoothstep(th - 0.02, th + 0.1 + 0.55 * min(th * 2.0, 1.0), ero) * (1.0 - 0.45 * smoothstep(0.62, 1.0, vFx.y)) : smoothstep(th, th + 0.1, ero);
  float rim = th > 0.001 ? (1.0 - smoothstep(th + 0.02, th + 0.11, ero)) * smoothstep(th - 0.06, th + 0.02, ero) : 0.0;
  float a = dens * keep * vCol.a;
  vec3 c = skRamp(heat, vFx.z) * vCol.rgb;
  if (vFx.w < 0.0) {
    gl_FragColor = vec4(c * a, a);
  } else {
    vec3 glow = skRamp(0.62, vFx.z) * vCol.rgb * rim * dens * vFx.w * 2.2;
    gl_FragColor = vec4(c * a + glow * vCol.a, 0.0);
  }
}`;

/** 3. Blitzband (Kamera-zugewandt auf der CPU, Flackern und Zucken im Shader) */
export const LIGHTNING_VERT = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
attribute vec3 aSide;  // Querrichtung des Bands (zur Kamera gedreht)
attribute vec4 aFx;    // Palette, Stärke, Zufall, Bandlänge (m)
varying vec2 vUv;
varying vec4 vFx;
void main() {
  // flackernde Rausch-Verschiebung quer zum Band (an den Enden fest)
  float env = sin(clamp(uv.x, 0.0, 1.0) * 3.14159);
  float j = texture2D(uNoise, vec2(uv.x * aFx.w * 0.09 + aFx.z, uTime * 2.7 + aFx.z * 3.1)).b - 0.5;
  vec3 p = position + aSide * j * 0.9 * env * min(1.0, aFx.w * 0.06);
  vUv = uv;
  vFx = aFx;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

export const LIGHTNING_FRAG = /* glsl */ `
uniform float uTime;
uniform sampler2D uNoise;
${RAMP_GLSL}
varying vec2 vUv;
varying vec4 vFx;
void main() {
  float v = vUv.y;
  float fl = texture2D(uNoise, vec2(vUv.x * vFx.w * 0.21 + vFx.z, -uTime * 9.0 + vFx.z)).a;
  float core = exp(-v * v * 30.0);
  float cor = exp(-v * v * 3.2) * (1.0 - smoothstep(0.82, 1.0, abs(v)));
  float k = (0.55 + 0.9 * fl) * vFx.y;
  int p = int(vFx.x + 0.5) * 3;
  vec3 col = uPal[p] * core * 1.35 + uPal[p + 1] * cor * 0.62 + uPal[p + 2] * cor * cor * 0.9;
  gl_FragColor = vec4(col * k, 0.0);
}`;

// ------------------------------------------------------------------------------------------------ Materialien

function base(name: string, vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>): ShaderMaterial {
  const m = new ShaderMaterial({
    name, vertexShader, fragmentShader, uniforms, side: DoubleSide, transparent: true, depthWrite: false, depthTest: true, fog: false,
    lights: false, toneMapped: false, blending: CustomBlending,
  });
  m.blendEquation = AddEquation; m.blendSrc = OneFactor; m.blendDst = OneMinusSrcAlphaFactor;
  // Deckung auf den Alpha-Kanal schlagen wie der Rauch (`world/smoke.ts` smokeMask): keine Umgebungsverdeckung auf Säulen, Erde und Ruß
  m.blendSrcAlpha = DstAlphaFactor; m.blendDstAlpha = OneFactor;
  m.premultipliedAlpha = false;
  m.userData.vfx12 = name;
  return singlePass(markShared(m));
}

let _ribbon: ShaderMaterial | null = null;
/** `VfxErosionRibbonShader` (ein Material für alle Bänder) */
export function ribbonMaterial(): ShaderMaterial {
  if (_ribbon) return _ribbon;
  const U = shared();
  return (_ribbon = base('VfxErosionRibbonShader', RIBBON_VERT, RIBBON_FRAG, { uTime: U.uTime, uWind: U.uWind, uShipSpeed: U.uShipSpeed, uPal: U.uPal, uNoise: U.uNoise }));
}

/** `VfxTurbulentFlipbookShader`: die eine Stelle, an der dieser Shader entsteht (jeder Atlas bekommt sein Material, alle teilen das Programm) */
function flipbookBase(): ShaderMaterial {
  const U = shared(), m = base('VfxTurbulentFlipbookShader', FLIPBOOK_VERT, FLIPBOOK_FRAG, { uAtlas: { value: U.uNoise.value }, uPal: U.uPal });
  return m;
}

let _flip: ShaderMaterial | null = null;
/** `VfxTurbulentFlipbookShader` (ein Material, beide Schichten des Flipbook-Pools) */
export function flipbookMaterial(): ShaderMaterial {
  return (_flip ??= flipbookBase());
}

let _battle: ShaderMaterial | null = null;
/** 6.0: zweites Material desselben Shaders für den Gefechts-Atlas und die Bodenzeichen (gleicher Quelltext, gleiche Schalter = gleiches Programm) */
export function battleMaterial(): ShaderMaterial {
  return (_battle ??= flipbookBase());
}

let _bolt: ShaderMaterial | null = null;
/** `VfxLightningArcShader` */
export function lightningMaterial(): ShaderMaterial {
  if (_bolt) return _bolt;
  const U = shared();
  return (_bolt = base('VfxLightningArcShader', LIGHTNING_VERT, LIGHTNING_FRAG, { uTime: U.uTime, uPal: U.uPal, uNoise: U.uNoise }));
}

/** die Namen der drei Programme (Prüfungen) */
export const AAA_VFX_SHADERS = ['VfxErosionRibbonShader', 'VfxTurbulentFlipbookShader', 'VfxLightningArcShader'] as const;
