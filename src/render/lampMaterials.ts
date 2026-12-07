import { DoubleSide } from 'three';
import { markShared } from './dispose';
import { fogMaterial } from './fxUber';
import { FOG_PART } from './fxShaderParts';

/**
 * Gemeinsame Materialien der Licht-Modelle (public/models/light, world/laterne.glb):
 *  - Laternenglas: durchscheinend mit Fresnel-Rand (Himmelsspiegelung am Rand, tagsüber matt, nachts von innen glühend). Echte
 *    Transmission (MeshPhysicalMaterial) rendert die ganze Szene ein zweites Mal – für eine Handy-Bildrate zu teuer; dieses Glas
 *    liefert denselben Eindruck mit einem Durchgang und lässt sich mit Instanzen und allen Schiffen teilen.
 *  - Kohle und Glut: Eckpunktfarbe aus Blender (Rot-Kanal = Hitze) wird zu Schwarzkörper-Farben von dunkelrot bis gelbweiß; die Nester
 *    pulsieren langsam gegeneinander, wie glimmende Glut.
 * Zeit und Nachtwert setzt das GlowSystem jedes Bild (`lampFx`).
 */
export const lampFx = {
  uTime: { value: 0 },
  /** Abend und Nacht 0 … 1 (Laternen glühen) */
  uNight: { value: 0 },
};

// 4.9.6a: Glas, Glut und Laternenkern sind Teile des gebündelten Effekt-Shaders mit Nebel (`fxShaderParts.ts`); Zeit und Nachtwert
// bleiben die gemeinsamen Objekte aus `lampFx` (keine Kopien: `fogMaterial` übernimmt die Uniform-Objekte unverändert)

/** Laternenglas (alle Laternen teilen es) */
export const lanternGlass = markShared(fogMaterial(FOG_PART.glass, { uTime: lampFx.uTime, uNight: lampFx.uNight }, {
  transparent: true,
  depthWrite: false,
  side: DoubleSide,
}));
lanternGlass.userData.glow = true;

/** Glut und Kohlenester (Eckpunktfarbe = Hitze) */
export const coalMaterial = markShared(fogMaterial(FOG_PART.coal, { uTime: lampFx.uTime, uNight: lampFx.uNight, uNightK: { value: 0 } }, {}));
coalMaterial.userData.glow = true;

/**
 * Flammenkern in Laternen (Straßen-, Wege- und Hafenlaternen): wie die Glut, aber nur ab der Dämmerung hell. Am Tag ist die Laterne aus
 * (Kern auf 10 %), nachts brennt sie voll. Feuerstellen, Feuerkörbe und Fackeln behalten die Glut (`coalMaterial`): sie brennen auch am Tag.
 */
export const lanternCoal = markShared(fogMaterial(FOG_PART.coal, { uTime: lampFx.uTime, uNight: lampFx.uNight, uNightK: { value: 1 } }, {}));
lanternCoal.userData.glow = true;
