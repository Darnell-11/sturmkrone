import { BackSide, CustomBlending, DataTexture, DoubleSide, Float32BufferAttribute, FrontSide, NormalBlending, OneFactor, RGBAFormat, ShaderMaterial, UniformsLib, UniformsUtils, ZeroFactor, type BufferGeometry, type ShaderMaterialParameters } from 'three';
import { fogFx, nofogFx } from './fxShaderParts';
import { markShared } from './dispose';

/**
 * 4.9.6a – Materialien der gebündelten Effekt-Shader (Pool C, siehe `fxShaderParts.ts`). Damit alle Materialien einer Familie
 * dasselbe Programm bekommen, gleichen sich hier die Schalter an, die three.js in den Programm-Schlüssel schreibt:
 *  - Nebel-Familie: `fog: true` und `vertexColors: true` für alle (nur die Glut liest `color`),
 *  - jede Geometrie trägt Normalen (`withNormal`: Dummy für Punkte, Partikel, Rauch, Regen),
 *  - Samplers: jedes Material der Nebel-Familie bindet `uMap` (ohne eigene Karte ein weißes 1×1-Bild), damit kein Sampler auf eine
 *    fremde, gerade beschriebene Textur zeigt (WebGL meldet sonst eine Rückkopplung zwischen Bildpuffer und Textur).
 *  - Seite: alle Materialien zeichnen doppelseitig, die gewünschte Seite wählt der Shader über `uSkFront` (0 beide, 1 vorn, 2 hinten;
 *    verworfen wird nur die falsche Seite – additive geschlossene Körper wie der Leuchtturm-Kern bleiben so einfach hell),
 *  - deckende Teile (Glut, Brunnenbecken) mischen über `CustomBlending` 1/0 statt `NormalBlending`: gleiches Bild, aber ohne den
 *    Schalter `OPAQUE` im Schlüssel (die Teile lesen ihn nicht),
 *  - Eckpunktfarben immer RGB (`rgbColors`, Blender liefert RGBA: der Alpha-Kanal wäre ein eigener Schalter).
 * Übrig bleibt je Familie nur Instanz-Netz ja/nein.
 */
let blank: DataTexture | null = null;
function blankTexture(): DataTexture {
  if (blank) return blank;
  blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, RGBAFormat);
  blank.needsUpdate = true;
  return markShared(blank);
}

type U = Record<string, { value: unknown }>;
type P = Omit<ShaderMaterialParameters, 'uniforms' | 'vertexShader' | 'fragmentShader' | 'fog'>;

/** Seiten-Tor vor der Teil-Auswahl (eine Zeile im gemeinsamen `main`) */
function sideGate(frag: string): string {
  const out = frag.replace(/\nvoid main\(\) \{\n/, '\nuniform int uSkFront;\nvoid main() {\n  if (uSkFront == 1 && !gl_FrontFacing) discard;\n  if (uSkFront == 2 && gl_FrontFacing) discard;\n');
  if (out === frag) throw new Error('fxUber: main() nicht gefunden');
  return out;
}
const gated = new Map<string, string>();
const gate = (frag: string) => { let g = gated.get(frag); if (!g) { g = sideGate(frag); gated.set(frag, g); } return g; };

/** Gemeinsame Schalter: Seite als Uniform, deckend über Custom-Mischung */
function uniformize(params: P, u: U): P {
  const side = params.side ?? FrontSide;
  u.uSkFront = { value: side === FrontSide ? 1 : side === BackSide ? 2 : 0 };
  const out: P = { ...params, side: DoubleSide };
  const opaque = !params.transparent && (params.blending ?? NormalBlending) === NormalBlending;
  if (opaque) { out.blending = CustomBlending; out.blendSrc = OneFactor; out.blendDst = ZeroFactor; }
  return out;
}

/** Material eines Teils der Familie ohne Nebel */
export function nofogMaterial(part: number, uniforms: U, params: P): ShaderMaterial {
  const sh = nofogFx();
  const u: U = { ...uniforms, uSkPart: { value: part } };
  return new ShaderMaterial({ ...uniformize(params, u), uniforms: u, vertexShader: sh.vertexShader, fragmentShader: gate(sh.fragmentShader), fog: false, vertexColors: false });
}

/**
 * Material eines Teils der Familie mit Nebel. `uniforms` werden NICHT kopiert (gemeinsame Zeit-/Nacht-Objekte bleiben verbunden); die
 * Nebel-Uniforms kommen als eigene Kopie dazu.
 */
export function fogMaterial(part: number, uniforms: U, params: P): ShaderMaterial {
  const sh = fogFx();
  const u: U = { ...UniformsUtils.clone(UniformsLib.fog), ...uniforms, uSkPart: { value: part } };
  if (!u.uMap) u.uMap = { value: blankTexture() };
  const m = new ShaderMaterial({ ...uniformize(params, u), uniforms: u, vertexShader: sh.vertexShader, fragmentShader: gate(sh.fragmentShader), fog: true, vertexColors: true });
  m.userData.rgbColors = true;
  return m;
}

/** RGBA-Eckpunktfarben (Blender-Export) auf RGB kürzen – einmal je geteilter Geometrie */
export function rgbColors<G extends BufferGeometry>(geo: G): G {
  const c = geo.getAttribute('color');
  if (!c || c.itemSize !== 4) return geo;
  const n = c.count, out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { out[i * 3] = c.getX(i); out[i * 3 + 1] = c.getY(i); out[i * 3 + 2] = c.getZ(i); }
  geo.setAttribute('color', new Float32BufferAttribute(out, 3));
  return geo;
}

/** Dummy-Normalen (0, 0, 1), falls die Geometrie keine hat – gleiche Programm-Schalter wie die Teile mit Normalen */
export function withNormal<G extends BufferGeometry>(geo: G): G {
  if (geo.getAttribute('normal')) return geo;
  const n = new Float32Array(geo.getAttribute('position').count * 3);
  for (let i = 2; i < n.length; i += 3) n[i] = 1;
  geo.setAttribute('normal', new Float32BufferAttribute(n, 3));
  return geo;
}
