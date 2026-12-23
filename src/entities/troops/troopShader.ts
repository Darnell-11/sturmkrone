// Darstellung der Massentruppen auf der Grafikkarte (Update 6.0): das Figuren-Material der Weltfiguren (`toon({ heroPbr })`: gleiches Licht, gleiche
// Rauheiten für Haut, Tuch, Leder und Stahl) mit einem Zusatz, der jeden Kopf eines `InstancedMesh` aus der Bewegungstabelle beugt und Rock, Hose, Zier
// und Hut in den Farben der Macht einfärbt. EIN Programm für alle Mächte, Typen und Überlebenden (Farben sind Uniforms).
//
// Je Kopf vier Zahlen (`aAnim`): Zeile A + 2, Zeile B + 2, Mischung 0 … 1, Gesicht (ganzer Teil) + Statur (Bruchteil × 0,9). Netze ohne dieses Attribut
// lesen dort 0 oder 1: der Schatten-Zusatz bleibt für sie aus, darum teilen Truppen und alle übrigen Instanz-Netze dieselben Schattenprogramme.
import { Color, MeshDepthMaterial, MeshDistanceMaterial, Vector4, type MeshStandardMaterial, type Texture, type WebGLProgramParametersWithUniforms } from 'three';
import { TROOPS, type TroopType } from '../../data/troops';
import { markShared } from '../../render/dispose';
import { extendToon, toon } from '../../render/toon';
import { WIND_PARS, WIND_VERTEX, windShared } from '../../render/wind';
import type { ClothTintUniforms } from '../../render/clothTintGlsl';
import { POS_M, type TroopKit, type TroopPalette } from './troopKit';

/** Kachel des Kopfes im Bild (Anteil der Kantenlänge) und Versatz je Gesicht: gleiche Zahlen wie in `tools/troops600/teile.py` */
export const FACE_U = 320 / 2048, FACE_V = 240 / 832, FACES = 4;
/** Zeilen je Gesichtsform am Anfang der Bewegungstabelle, Bildpunkte je Zeile (22 Knochen × 3), stärkstes Windgewicht der Rockschöße (m): wie in `packe.py` */
export const FACE_ROWS = 24, POSE_W = 66;
/** Höhe durch Breite des Bildes: Muster im Tuch laufen damit in beide Richtungen gleich fein */
const ATLAS_K = 832 / 2048;
const WIND_M = 0.055;
/** Hautton je Gesicht (der Kopf trägt ihn schon im Bild, Hände und Hals bekommen ihn hier): wie `GESICHTER` in `build_troops600.py` */
export const SKIN_TONES = [[1, 1, 1], [0.7, 0.59, 0.51], [1.08, 0.96, 0.9], [0.9, 0.8, 0.72]] as const;
/** Statur-Bereich, den `aAnim.w` abdeckt (schmal … breit) */
export const BUILD_MIN = -0.35, BUILD_MAX = 1;
/** Größte Verschiebung der Statur-Formen in Metern (`STATUR` in `packe.py`) */
const BUILD_M = 0.06;

const uPose: { value: Texture | null } = { value: null }, uFarbe: { value: Texture | null } = { value: null }, uMaske: { value: Texture | null } = { value: null }, uRelief: { value: Texture | null } = { value: null };

/** Texturen des geladenen Pakets an alle Truppen-Materialien und die Schatten geben */
export function bindTroopKit(k: TroopKit | null) {
  uPose.value = k?.pose ?? null; uFarbe.value = k?.farbe ?? null; uMaske.value = k?.maske ?? null; uRelief.value = k?.relief ?? null;
}

const f = (n: number) => n.toFixed(5), v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;

/** Haltung eines Eckpunkts: drei Knochen, je drei Tabellenwerte, zwei gemischte Zeilen */
export const TROOP_POSE_GLSL = /* glsl */ `
#define trPos (position * ${f(POS_M)}) // Orte in Metern (im Puffer Ganzzahlen, ±1 = ±${POS_M} m)
attribute vec4 aAnim;
attribute vec4 aJW;
attribute vec4 aSt;
uniform sampler2D uTrPose;
void trBone(float j, float w, ivec2 z, float m, inout vec4 a, inout vec4 b, inout vec4 c) {
  if (w <= 0.0) return;
  int x = int(j) * 3;
  vec4 p = texelFetch(uTrPose, ivec2(x, z.x), 0), q = texelFetch(uTrPose, ivec2(x + 1, z.x), 0), r = texelFetch(uTrPose, ivec2(x + 2, z.x), 0);
  if (m > 0.0) {
    p = mix(p, texelFetch(uTrPose, ivec2(x, z.y), 0), m); q = mix(q, texelFetch(uTrPose, ivec2(x + 1, z.y), 0), m); r = mix(r, texelFetch(uTrPose, ivec2(x + 2, z.y), 0), m);
  }
  a += p * w; b += q * w; c += r * w;
}
void trPose(out vec4 a, out vec4 b, out vec4 c) {
  vec3 jw = aJW.xyz, j = floor(jw / 2048.0), w = jw - j * 2048.0;
  w /= max(w.x + w.y + w.z, 1.0);
  ivec2 z = ivec2(aAnim.xy + 0.5) - 2;
  a = b = c = vec4(0.0);
  trBone(j.x, w.x, z, aAnim.z, a, b, c); trBone(j.y, w.y, z, aAnim.z, a, b, c); trBone(j.z, w.z, z, aAnim.z, a, b, c);
}
// Ruhelage: Statur, Gesichtsform (Kopf-Ecken); Bart und Zopf eines anderen Gesichts fallen in einem Punkt zusammen
// aJW.w = 1 Hut + 2 Haut + 4 × (Gesicht + 1) + 32 × (Nummer der Kopf-Ecke + 1)
vec3 trRest(vec3 p) {
  float face = floor(aAnim.w), k = floor(aJW.w / 32.0) - 1.0, only = floor(mod(aJW.w, 32.0) / 4.0) - 1.0;
  p += aSt.xyz * ${f(BUILD_M)} * mix(${f(BUILD_MIN)}, ${f(BUILD_MAX)}, fract(aAnim.w) / 0.9);
  if (k >= 0.0) { float r = floor(k / ${f(POSE_W)}); p += texelFetch(uTrPose, ivec2(k - r * ${f(POSE_W)} + 0.5, face * ${f(FACE_ROWS)} + r + 0.5), 0).xyz; }
  return only >= 0.0 && only != face ? vec3(0.0, 1.55, 0.0) : p;
}
`;

const FRAG_PARS = /* glsl */ `
varying vec4 vTr; // Bildlage, Hut (4) + Haut (2) + Höhe in der Ruhelage (0 … 1 m), Gesicht + eigener Ton je Mann
uniform sampler2D uTrRel;
float trMetal = 0.0; float trRough = 0.9; vec2 trN = vec2(0.0);
float trH(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Wertrauschen mit Steigung (x Wert 0 … 1, yz Ableitung)
vec3 trNoise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f), d = 6.0 * f * (1.0 - f);
  float a = trH(i), b = trH(i + vec2(1.0, 0.0)), c = trH(i + vec2(0.0, 1.0)), e = trH(i + vec2(1.0, 1.0)), k = a - b - c + e;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, d * (vec2(b - a, c - a) + k * u.yx));
}
`;

/** Farbe, Uniform und Oberfläche je Bildpunkt */
const FRAG_COLOR = /* glsl */ `
{
  vec3 trC = texture2D(uSkFaceTex, vTr.xy).rgb, trM = texture2D(uSkFaceCan, vTr.xy).rgb;
  vec2 trR = texture2D(uTrRel, vTr.xy).xy;
  // Haut nur auf Teilen, die welche haben: sonst läge am Rand jedes Knopfes ein Hauch davon (der Wert liegt zwischen Tuch und Metall)
  float trHat = step(4.0, vTr.z), trOwn = step(2.0, vTr.z - 4.0 * trHat), trH0 = vTr.z - 4.0 * trHat - 2.0 * trOwn, trSkin = trOwn * smoothstep(0.12, 0.28, trM.b);
  int trFace = int(vTr.w);
  if (vTr.y > ${f(FACE_V)}) trC *= mix(vec3(1.0), trFace == 0 ? ${v3(SKIN_TONES[0])} : trFace == 1 ? ${v3(SKIN_TONES[1])} : trFace == 2 ? ${v3(SKIN_TONES[2])} : ${v3(SKIN_TONES[3])}, trSkin);
  // Kanten der Masken schärfen: Revers, Borten und Knöpfe bleiben auch aus der Nähe klar (das Bild der Masken ist halb so fein wie die Farbe)
  float trA = smoothstep(0.36, 0.64, trM.r), trP = smoothstep(0.36, 0.64, 1.0 - 2.0 * trM.g), trZ = smoothstep(0.36, 0.64, 2.0 * trM.g - 1.0);
  // nach Anteilen mischen: an der Kante zweier gefärbter Stoffe bleibt kein ungefärbter (weißer) Rest stehen
  float trU = trA + trP + trZ;
  vec3 trT = 2.0 * ((trHat > 0.5 ? uSkClB.rgb : uSkClA.rgb) * trA + uSkClTA.rgb * trP + uSkClTB.rgb * trZ) / max(trU, 1.0) + vec3(max(1.0 - trU, 0.0));
  diffuseColor.rgb *= trC * trT;
  trMetal = smoothstep(0.55, 0.85, trM.b); trN = trR * 2.0 - 1.0;
  float trCloth = max(max(trA, trP), trZ);
  // Getragenes Tuch: gefärbte Wolle ist nie reinbunt, jede Uniform hat ihren eigenen Ton, und von den Stiefeln aufwärts sitzt der Staub des Marsches.
  // Die Zierfarbe bleibt kräftig: gebrochenes Orange an Umschlägen und Schilden sah aus wie Haut
  float trG = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), trS = fract(vTr.w);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(trG) * vec3(1.05, 1.0, 0.93), trCloth * (0.34 + 0.16 * trS) * (1.0 - 0.72 * trZ)) * (1.0 - trCloth * 0.22 * (1.0 - trS));
  // Feine Knitter und Walkflor im Tuch, Schrammen im Stahl: gerechnet, nur solange die Struktur größer ist als ein Bildpunkt (große Falten sind gebacken)
  vec2 trQ = vec2(1.0, ${f(ATLAS_K)}), trU = (vTr.xy + floor(trS * 16.0) * 0.137) * trQ, trF = fwidth(vTr.xy) * trQ;
  float trW = max(trF.x, trF.y), trWool = 0.5, trFold = 0.6;
  if (trW * 320.0 < 0.8 && trSkin < 0.5) {
    float k2 = 1.0 - smoothstep(0.3, 0.8, trW * 320.0), k3 = 1.0 - smoothstep(0.35, 0.9, trW * 1900.0);
    vec3 n2 = trNoise(trU * 320.0), n3 = k3 > 0.0 ? trNoise(trU * 1900.0) : vec3(0.5, 0.0, 0.0);
    float r2 = 1.0 - abs(2.0 * n2.x - 1.0);
    trFold = mix(0.6, r2, k2); trWool = mix(0.5, n3.x, k3);
    vec2 g = n3.yz * (0.06 * k3) - sign(2.0 * n2.x - 1.0) * n2.yz * (0.035 * k2);
    trN += g * mix(0.25, 1.0, trCloth) * (1.0 - 0.7 * trMetal);
  }
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.88 + 0.12 * trFold) * (0.88 + 0.24 * trWool), max(trCloth, 0.35 * (1.0 - trMetal)) * step(trSkin, 0.5));
  // Stahl: matt gebürstet, dunkler in den Schrammen, ohne den Himmel wie ein Spiegel zu zeigen
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.75, 0.63) * (0.72 + 0.4 * trFold), trMetal);
  float trD = (1.0 - smoothstep(0.02, 0.62, trH0)) * (0.55 + 0.45 * trC.g) * (1.0 - trMetal) * (0.7 + 0.6 * trWool);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.165, 0.11), 0.24 * trD);
  uSkSurf = trSkin > 0.5 ? 1 : trMetal > 0.5 ? 4 : trCloth > 0.4 ? 2 : 3;
  uSkForgeOn = uSkSurf == 2 ? 1.0 : 0.0;
  uSkRelief = uSkSurf == 2 ? 0.55 : uSkSurf == 1 ? 0.3 : 0.5;
  uSkCavity = uSkSurf == 1 ? 0.05 : 0.2;
  trRough = uSkSurf == 1 ? 0.55 : uSkSurf == 2 ? 0.94 : uSkSurf == 3 ? 0.68 - 0.1 * trWool : 0.66 - 0.16 * trFold;
}
`;

/** Gebackenes Relief (Falten, Knöpfe, Gesichtszüge) über die Bildableitungen, ohne Tangenten im Netz; flacher, je kleiner die Figur im Bild steht */
const FRAG_NORMAL = /* glsl */ `
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
  vec2 s0 = dFdx(vTr.xy), s1 = dFdy(vTr.xy);
  vec3 c1 = cross(q1, normal), c0 = cross(normal, q0);
  vec3 tT = c1 * s0.x + c0 * s1.x, tB = c1 * s0.y + c0 * s1.y;
  float tD = max(dot(tT, tT), dot(tB, tB));
  if (tD > 0.0) {
    float tS = inversesqrt(tD);
    normal = normalize(tT * (trN.x * tS) + tB * (trN.y * tS) + normal * sqrt(max(1.0 - dot(trN, trN), 0.1)));
  }
}
`;

/** `replace` mit Absicherung: ändert sich das Figuren-Material, meldet der Test die fehlende Stelle statt still ein falsches Bild zu zeigen */
function swap(src: string, from: string, to: string): string {
  if (!src.includes(from)) { console.error(`Truppen-Material: Stelle „${from}“ fehlt`); return src; }
  return src.replace(from, to);
}

/** Zusatz zum Figuren-Material (`patchHero`): Beugen, Färben, Relief */
export function patchTroop(shader: Pick<WebGLProgramParametersWithUniforms, 'uniforms' | 'vertexShader' | 'fragmentShader'>) {
  shader.uniforms.uTrPose = uPose; shader.uniforms.uSkFaceTex = uFarbe; shader.uniforms.uSkFaceCan = uMaske; shader.uniforms.uTrRel = uRelief;
  shader.uniforms.uSkTime = windShared.uSkTime; shader.uniforms.uSkWindDir = windShared.uSkWindDir; shader.uniforms.uSkWindK = windShared.uSkWindK;
  let v = shader.vertexShader;
  v = swap(v, '#include <common>', `#include <common>\n${TROOP_POSE_GLSL}${WIND_PARS}varying vec4 vTr;`);
  v = swap(v, '#include <skinnormal_vertex>', `#include <skinnormal_vertex>
vec4 trA, trB, trC;
trPose(trA, trB, trC);
objectNormal = normalize(vec3(dot(trA.xyz, objectNormal), dot(trB.xyz, objectNormal), dot(trC.xyz, objectNormal)));`);
  v = swap(v, '#include <morphtarget_vertex>', `#include <morphtarget_vertex>
{ vec4 trQ = vec4(trRest(trPos), 1.0); transformed = vec3(dot(trA, trQ), dot(trB, trQ), dot(trC, trQ)); }
vTr = vec4(uv, mod(aJW.w, 2.0) * 4.0 + step(2.0, mod(aJW.w, 4.0)) * 2.0 + clamp(trPos.y, 0.0, 0.999), floor(aAnim.w) + 0.002 + 0.996 * fract(aAnim.w * 7.31));
float trWind = max(aSt.w, 0.0) * ${f(WIND_M)};
if (uv.x < ${f(FACE_U)} && uv.y < ${f(FACE_V)}) vTr.x += floor(aAnim.w) * ${f(FACE_U)};
${WIND_VERTEX.split('aWind').join('trWind')}`);
  // auch das Figuren-Material rechnet in Metern (Stoffmuster im Objektraum)
  shader.vertexShader = v.replace(/\bposition\b/g, 'trPos').replace('#define trPos (trPos', '#define trPos (position');
  let g = shader.fragmentShader;
  // je Bildpunkt gewählt statt je Material: aus den Uniforms werden gleichnamige Variablen
  g = swap(g, 'uniform int uSkSurf;', 'int uSkSurf = 2;');
  g = swap(g, 'uniform float uSkForgeOn;', 'float uSkForgeOn = 1.0;');
  g = swap(g, 'uniform float uSkRelief;', 'float uSkRelief = 0.5;');
  g = swap(g, 'uniform float uSkCavity;', 'float uSkCavity = 0.2;');
  g = swap(g, '#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${FRAG_PARS}`);
  g = swap(g, '#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`);
  g = swap(g, '#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = trRough;');
  g = swap(g, '#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = 0.82 * trMetal;');
  g = swap(g, '#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`);
  shader.fragmentShader = g;
}

/** Schatten: Tiefe der Sonne und Abstand der Laterne beugen Instanzen mit `aAnim` genauso (alle anderen bleiben, wie sie sind) */
export function patchTroopDepth(shader: Pick<WebGLProgramParametersWithUniforms, 'uniforms' | 'vertexShader'>) {
  shader.uniforms.uTrPose = uPose;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n#ifdef USE_INSTANCING\n${TROOP_POSE_GLSL}\n#endif`)
    .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
#ifdef USE_INSTANCING
if (aAnim.x > 1.5) { vec4 trA, trB, trC, trQ = vec4(trRest(trPos), 1.0); trPose(trA, trB, trC); transformed = vec3(dot(trA, trQ), dot(trB, trQ), dot(trC, trQ)); }
#endif`);
}

let depthOn = false;
/**
 * Den Schatten-Zusatz an die beiden eingebauten Schattenmaterialien hängen: einmal, bevor das erste Schattenprogramm entsteht (beim Anlegen des
 * Renderers). Über den Prototyp, weil three.js seine Schattenmaterialien nicht herausgibt; ein eigenes `customDepthMaterial` je Netz kostete zwei
 * zusätzliche Programme.
 */
export function installTroopShadows() {
  if (depthOn) return;
  depthOn = true;
  (MeshDepthMaterial.prototype as MeshDepthMaterial).onBeforeCompile = patchTroopDepth as MeshDepthMaterial['onBeforeCompile'];
  (MeshDistanceMaterial.prototype as MeshDistanceMaterial).onBeforeCompile = patchTroopDepth as MeshDistanceMaterial['onBeforeCompile'];
}

const mats = new Map<string, MeshStandardMaterial>();
const c = new Color();
const lin = (hex: string, w = 0) => { c.set(hex); return new Vector4(c.r, c.g, c.b, w); };

/** Material einer Uniform (geteilt, nie freigegeben) */
export function troopMaterial(p: TroopPalette): MeshStandardMaterial {
  const key = `${p.cloth}${p.pants}${p.hat}${p.trim}`;
  const hit = mats.get(key);
  if (hit) return hit;
  const tint: ClothTintUniforms = { a: lin(p.cloth), b: lin(p.hat), ta: lin(p.pants), tb: lin(p.trim), e: new Vector4(), k: new Vector4() };
  const m = toon({ color: 0xffffff, surface: 'cloth', heroPbr: true, unique: true, rim: 0.7, tint }) as MeshStandardMaterial;
  extendToon(m, 'tr1', patchTroop as Parameters<typeof extendToon>[2]);
  mats.set(key, markShared(m));
  return m;
}

/** Farben eines Trupps ohne Weltmacht (Söldner, Freibeuter) */
export const plainPalette = (typ: TroopType): TroopPalette => ({ id: '', cloth: TROOPS[typ].cloth, pants: TROOPS[typ].pants, hat: TROOPS[typ].hat, trim: '#C2A268' });

// beim Laden des Moduls: vor dem ersten gezeichneten Schatten (Programmzahl unverändert, nur der Text der Schattenprogramme ist länger)
installTroopShadows();
