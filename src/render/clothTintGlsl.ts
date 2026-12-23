/**
 * 6.0 Schicht 1 – zwei Farben je Grund-Outfit (Haupt- und Zierfarbe) auf den unveränderten Kleidungs-Texturen: der Shader trennt je Bildpunkt die
 * Hauptfläche (Stoffbahn, Leder) von der Zierfläche (Schärpe, Futter, Säume) nach der gemessenen Farbrichtung (`data/heroClothTint.ts`) und
 * färbt sie um; die Helligkeit der Textur (Falten, Nähte, Abnutzung) bleibt. Gold, Knöpfe und Haut liegen außerhalb der Farbabstände und
 * bleiben unberührt. Nur Uniforms, beide Figuren-Wege (Editor-Toon und Welt-PBR) nutzen denselben Text: kein eigenes Programm.
 */
import { Color, Vector4 } from 'three';
import type { ClothRegion } from '../data/heroClothTint';

/**
 * Uniform-Werte eines Materials: a/b = Farbrichtung + Kehrwert der mittleren Helligkeit (fehlt eine Fläche, zeigt ihre Richtung weit weg: neunfache
 * Gegenrichtung-Länge, dann greift keine ihrer Schwellen), ta/tb = Zielfarbe (linear) + Stärke, e/k = Anfang und Kehrwert der Breite der drei
 * weichen Schwellen der Hauptfläche (Farbabstand, Mindest-, Höchsthelligkeit), je w = Kontrast (fein, grob). Alles, was je Stück fest ist, rechnet
 * die CPU: der Baustein steckt in jedem Figuren-Programm und verlängert dort die Übersetzung beim Kaltstart
 */
export interface ClothTintUniforms { a: Vector4; b: Vector4; ta: Vector4; tb: Vector4; e: Vector4; k: Vector4 }

/** Aus – geteilt von allen Figuren-Materialien ohne Umfärbung */
export const NO_CLOTH_TINT: ClothTintUniforms = { a: new Vector4(1, 0, 0, 1), b: new Vector4(9, 0, 0, 1), ta: new Vector4(0, 0, 0, 0), tb: new Vector4(0, 0, 0, 0), e: new Vector4(0, -9, 9, 0.8), k: new Vector4(1, 1, 1, 0.45) };

const c0 = /* @__PURE__ */ new Color();

/**
 * Werte für ein Kleidungsstück: `null` = nichts umzufärben. Eine Wunschfarbe, die ein Stück nicht hat (z. B. keine Zierfläche), bleibt ohne
 * Wirkung auf dieses Stück.
 */
export function clothTintOf(region: ClothRegion | undefined, main: string | undefined, trim: string | undefined): ClothTintUniforms | null {
  if (!region) return null;
  const on = (r: ClothRegion['a'], hex: string | undefined) => {
    if (!r || !hex) return new Vector4(0, 0, 0, 0);
    c0.set(hex);
    // gefärbtes Tuch statt Lack: ein Viertel zur eigenen Helligkeit hin entsättigt und etwas dunkler als die Farbkarte
    const L = c0.r * 0.2126 + c0.g * 0.7152 + c0.b * 0.0722, mix = (v: number) => (v + (L - v) * 0.24) * 0.8;
    return new Vector4(mix(c0.r), mix(c0.g), mix(c0.b), 1);
  };
  const ta = on(region.a, main), tb = on(region.b, trim);
  if (ta.w + tb.w <= 0) return null;
  const dir = (r: ClothRegion['a'], other: ClothRegion['a']) => (r ? new Vector4(r[0], r[1], r[2], 1 / Math.max(r[3], 1e-3)) : new Vector4(other![0] * 9, other![1] * 9, other![2] * 9, 1));
  const { lo, hi, tol, g } = region;
  return {
    a: dir(region.a, region.b), b: dir(region.b, region.a), ta, tb,
    // ohne Mindesthelligkeit (lo 0) liegt die Schwelle weit unter jedem Wert
    e: new Vector4(tol * 0.75, lo > 0 ? lo - 0.16 : -9, hi, Math.min(0.8, g * 1.6)), k: new Vector4(1 / (tol * 0.6), 5, 4 / hi, g * 0.55),
  };
}

export function clothTintUniforms(t: ClothTintUniforms | null | undefined): Record<string, { value: Vector4 }> {
  const u = t ?? NO_CLOTH_TINT;
  return { uSkClA: { value: u.a }, uSkClB: { value: u.b }, uSkClTA: { value: u.ta }, uSkClTB: { value: u.tb }, uSkClE: { value: u.e }, uSkClK: { value: u.k } };
}

export const CLOTH_TINT_PARS_GLSL = /* glsl */ `
uniform vec4 uSkClA;
uniform vec4 uSkClB;
uniform vec4 uSkClTA;
uniform vec4 uSkClTB;
uniform vec4 uSkClE;
uniform vec4 uSkClK;
`;

/**
 * Direkt nach der Farbkarte, vor Gesicht und Feinrelief. Bewusst ohne innere Verzweigungen und mit gebündelten Schwellen und Potenzen (ein `vec4`
 * statt acht Einzelrechnungen, ein Texturzugriff statt zweier): gleiches Bild, kürzere Übersetzung.
 */
export const CLOTH_TINT_FRAG_GLSL = /* glsl */ `
  if (uSkClTA.w + uSkClTB.w > 0.0) {
    vec3 skCq = sqrt(max(diffuseColor.rgb, vec3(1e-6))), skCn = normalize(skCq), skAB = uSkClB.xyz - uSkClA.xyz, skCd = skCn - uSkClA.xyz;
    float skCm = max(skCq.r, max(skCq.g, skCq.b)), skCa = length(skCd), skCb = distance(skCn, uSkClB.xyz);
    // Schwellen der Hauptfläche: Farbabstand, Mindest- und Höchsthelligkeit; w = Seite (0 Hauptfläche, 1 Zierfläche)
    vec4 skT = clamp(vec4((vec3(skCa, skCm, skCm) - uSkClE.xyz) * uSkClK.xyz, (skCa - skCb) * 10.0 + 0.5), 0.0, 1.0); skT *= skT * (3.0 - 2.0 * skT);
    // Naht zwischen beiden Flächen: Mischtöne der Textur-Filterung (Rosa zwischen Weiß und Rot) gehören zu beiden – sonst bliebe ein heller Saum
    float skSt = clamp(dot(skCd, skAB) / dot(skAB, skAB), 0.0, 1.0);
    vec3 skU = clamp((vec3(skCb, length(skCd - skAB * skSt), skSt) - vec3(0.24, 0.045, 0.1)) * vec3(5.5556, 18.182, 6.6667), 0.0, 1.0); skU *= skU * (3.0 - 2.0 * skU);
    float skSm = (1.0 - skU.y) * skU.z;
    vec2 skW = max(vec2((1.0 - skT.x) * skT.y * (1.0 - skT.z), 1.0 - skU.x), skSm) * vec2(1.0 - skT.w, skT.w) * vec2(uSkClTA.w, uSkClTB.w);
    const vec3 skY = vec3(0.2126, 0.7152, 0.0722);
    float skCl = dot(diffuseColor.rgb, skY), skCf = skCl;
    // Falten und Nähte: Helligkeit im Verhältnis zum Mittel der Fläche, in zwei Bändern (die grobe Lage liefert die 256er- und 128er-Stufe der
    // Karte): Feines (Nähte, Kniffe, Webung unter etwa 1 cm) bleibt deutlich, großflächige Wolken aus Schmutz und Abnutzung treten zurück –
    // mitgefärbt wirkten sie wie ein Tarnmuster. Nach oben enger begrenzt als nach unten: helle Scheuerstellen (Leder) fielen gefärbt als Flecken
    // auf, dunkle Nähte sollen bleiben
    #ifdef USE_MAP
      skCf = dot(textureLod(map, vMapUv, max(log2(float(textureSize(map, 0).x)) - 8.0, 0.0) + 0.5).rgb, skY);
    #endif
    vec3 skP = log2(clamp(vec3(skCl / max(skCf, 1e-4), skCf * uSkClA.w, skCl * uSkClB.w), vec3(0.35, 0.05, 0.05), vec3(1.25, 1.7, 2.6))) * vec3(uSkClE.w, uSkClK.w, 0.7);
    vec2 skTk = exp2(vec2(skP.x + skP.y, skP.z));
    diffuseColor.rgb = mix(mix(diffuseColor.rgb, uSkClTA.rgb * skTk.x, skW.x), uSkClTB.rgb * skTk.y, skW.y);
  }
`;
