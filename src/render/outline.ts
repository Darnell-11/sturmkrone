import { Color, type Object3D } from 'three';
import { BlendFunction, Effect } from 'postprocessing';

export const INK = new Color(0x1b1410);

/**
 * Alpha, das das Wasser schreibt. 0 markiert Wasser für Kantenerkennung und Umgebungsverdeckung – aber nur, solange
 * Post-Effekte laufen, die das Bild danach wieder undurchsichtig machen (OpaqueEffect). Ohne Post-Effekte bleibt es 1:
 * manche Handys (z. B. Samsung) zeigen sonst den Seitenhintergrund durch das Wasser (schwarze Flächen).
 */
export const WATER_ALPHA = { value: 1 };

/**
 * Letzter Schritt der Post-Effekte: macht das fertige Bild vollständig undurchsichtig. Samsung-Browser und manche
 * Android-Grafiktreiber beachten sonst das Alpha im Bild und lassen den dunklen Seitenhintergrund durchscheinen.
 */
export class OpaqueEffect extends Effect {
  constructor() {
    super('OpaqueEffect', /* glsl */ `
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(inputColor.rgb, 1.0);
      }`, { blendFunction: BlendFunction.SET });
  }
}

// ---------- Tusche-Konturen (bis 4.9.5b) ----------
// 4.9.6a (Anti-Toon-PBR-Welt): Die Welt trägt keine Tusche-Konturen mehr. Die Inverted-Hull-Netze waren auf jeder Stufe unsichtbar
// (die Kantenerkennung lief als Post-Effekt), kosteten aber je Welt-Netz ein zweites Netz (gut 650 im Hafen) und zwei Programme.
// Die Aufrufe bleiben als leere Hülle bestehen, damit Bauteile, die eine Kontur anfordern, unverändert bleiben.

/** Früher: Tusche-Kontur für alle Meshes unter root. Seit 4.9.6a ohne Wirkung (PBR-Welt ohne Konturen). */
export function addOutlines(_root: Object3D, _width = 1) { /* 4.9.6a: keine Konturen */ }

/** Teilschritt-Fassung von `addOutlines` (Streaming); seit 4.9.6a ohne Wirkung. */
// eslint-disable-next-line require-yield
export function* addOutlinesSteps(_root: Object3D, _width = 1): Generator<void> { /* 4.9.6a: keine Konturen */ }
