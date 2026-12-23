import { Effect } from 'postprocessing';
import { Uniform } from 'three';

/**
 * Filmische Farbkorrektur für den Karibik-Look:
 * Schatten frisch und türkisblau, Lichter sonnig-golden, Farben kräftig und lebendig, mäßiger Kontrast.
 * Update 6.0: weiche Lichter-Schulter (nichts brennt weiß oder in Neonfarben aus), satte Tiefen (der alte Schwarzwert lag bei gut 30 von 255 und
 * legte nachts einen grauen Schleier über Meer und Wolken).
 * Der Alpha-Kanal bleibt unangetastet (er markiert Wasser für Konturen und Schattierung).
 */
const FRAG = /* glsl */ `
  uniform float uStrength;
  uniform float uSat;
  uniform float uContrast;
  uniform float uNight;
  uniform float uGold;
  uniform float uLift;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 c = inputColor.rgb;
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Update 6.0: Tageslicht füllt die Schatten – unter freiem Himmel ist keine Bordwand schwarz (Himmelsblau von oben, nur in den tiefsten Tönen)
    float skLf = uLift * exp(-l * 26.0);
    c = c * (1.0 + 1.45 * skLf) + vec3(0.0011, 0.0016, 0.0023) * skLf;
    // Teiltonung: Schatten Richtung Türkisblau, Lichter Richtung sonniges Gold
    vec3 shadowTone = vec3(0.9, 0.99, 1.04);
    vec3 lightTone = vec3(1.04, 1.0, 0.94);
    vec3 graded = c * mix(shadowTone, lightTone, smoothstep(0.05, 0.75, l));
    // Nacht: Mondlicht-Look – Schatten und Mitteltöne ins Blau-Türkis, ein kleiner Aufheller, damit nichts absäuft
    graded *= mix(vec3(1.0), vec3(0.84, 0.97, 1.18), uNight * (1.0 - smoothstep(0.1, 0.85, l)));
    graded += uNight * vec3(0.0012, 0.0030, 0.0085) * (1.0 - l);
    // Update 6.0: im Mondlicht verliert Grün seine Farbe zuerst (Dämmerungssehen) – ferne Inseln leuchten nachts nicht mehr giftgrün; Laternengold,
    // Blau und helle grüne Lichter bleiben unberührt
    float skGk = clamp((graded.g - max(graded.r, graded.b)) / max(graded.g, 1e-4), 0.0, 1.0);
    graded = mix(graded, vec3(dot(graded, vec3(0.2126, 0.7152, 0.0722))) * vec3(0.5, 0.8, 1.15), uNight * smoothstep(0.02, 0.3, skGk) * 0.88 * (1.0 - smoothstep(0.2, 0.5, l)));
    // Goldene Stunde: Lichter bernsteinfarben, Schatten leicht violett
    graded *= mix(vec3(1.0), vec3(1.10, 0.98, 0.82), uGold * smoothstep(0.12, 0.8, l));
    graded *= mix(vec3(1.0), vec3(0.94, 0.9, 1.06), uGold * (1.0 - smoothstep(0.0, 0.4, l)) * 0.7);
    // Sättigung: kräftige Farben behalten etwas mehr, Mitteltöne werden ruhiger
    float lg = dot(graded, vec3(0.2126, 0.7152, 0.0722));
    graded = mix(vec3(lg), graded, uSat);
    // S-Kurve für Kontrast, Tiefen leicht angehoben (kein absolutes Schwarz – Anime bleibt lesbar)
    graded = clamp(graded, 0.0, 1.0);
    graded = mix(graded, graded * graded * (3.0 - 2.0 * graded), uContrast);
    // Update 6.0: Lichter-Schulter – das hellste Farbband läuft weich aus; sehr satte, helle Farben geben dabei etwas Sättigung ab statt zu grellen
    float hm = max(graded.r, max(graded.g, graded.b)), hn = min(graded.r, min(graded.g, graded.b));
    graded = mix(graded, vec3(dot(graded, vec3(0.2126, 0.7152, 0.0722))), 0.22 * smoothstep(0.45, 0.95, hm - hn));
    vec3 over = max(graded - 0.84, vec3(0.0));
    graded = min(graded, vec3(0.84)) + 0.17 * (1.0 - exp(-over / 0.17));
    graded = graded * 0.99 + 0.0055;
    outputColor = vec4(mix(c, graded, uStrength), inputColor.a);
  }`;

export class GradeEffect extends Effect {
  constructor(strength = 1, saturation = 1.1, contrast = 0.2) {
    super('GradeEffect', FRAG, {
      uniforms: new Map<string, Uniform>([
        ['uStrength', new Uniform(strength)],
        ['uSat', new Uniform(saturation)],
        ['uContrast', new Uniform(contrast)],
        ['uNight', new Uniform(0)],
        ['uGold', new Uniform(0)],
        ['uLift', new Uniform(0)],
      ]),
    });
  }
}
