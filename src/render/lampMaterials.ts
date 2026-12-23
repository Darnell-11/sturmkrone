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
  /** 6.0: ungekürzter Nachtwert 0 … 1 für die Reihenfolge der Laternen (`lampPhase.ts`) */
  uDusk: { value: 0 },
};

// 4.9.6a: Glas, Glut und Laternenkern sind Teile des gebündelten Effekt-Shaders mit Nebel (`fxShaderParts.ts`); Zeit und Nachtwert
// bleiben die gemeinsamen Objekte aus `lampFx` (keine Kopien: `fogMaterial` übernimmt die Uniform-Objekte unverändert)

/** Laternenglas (alle Laternen teilen es) */
const glass = (stage: number) => {
  const m = markShared(fogMaterial(FOG_PART.glass, { uTime: lampFx.uTime, uNight: lampFx.uNight, uDusk: lampFx.uDusk, uStage: { value: stage } }, {
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  }));
  m.userData.glow = true;
  return m;
};
export const lanternGlass = glass(0);
/** 6.0: dasselbe Glas an festen Laternen (Straßen, Stege, Häfen): jede geht an ihrem Ort mit eigener Schwelle an (gleiches Programm) */
export const lanternGlassLand = glass(1);

/** Glut und Kohlenester (Eckpunktfarbe = Hitze) */
export const coalMaterial = markShared(fogMaterial(FOG_PART.coal, { uTime: lampFx.uTime, uNight: lampFx.uNight, uDusk: lampFx.uDusk, uNightK: { value: 0 } }, {}));
coalMaterial.userData.glow = true;

/**
 * Flammenkern in Laternen (Straßen-, Wege- und Hafenlaternen): wie die Glut, aber nur ab der Dämmerung hell. Am Tag ist die Laterne aus
 * (Kern auf 10 %), nachts brennt sie voll. Feuerstellen, Feuerkörbe und Fackeln behalten die Glut (`coalMaterial`): sie brennen auch am Tag.
 */
export const lanternCoal = markShared(fogMaterial(FOG_PART.coal, { uTime: lampFx.uTime, uNight: lampFx.uNight, uDusk: lampFx.uDusk, uNightK: { value: 1 } }, {}));
lanternCoal.userData.glow = true;

/**
 * 6.0: Heckfenster der Gold-Master-Schiffe – statt einer leuchtenden Fläche ein gerechneter Innenraum hinter jeder Scheibe (`windowPart.ts`;
 * Raumdaten je Scheibe aus `paneRooms` in `goldMasterModel.ts`). Dasselbe Programm wie Glut, Rauch und Partikel.
 */
export const cabinWindow = markShared(fogMaterial(FOG_PART.window, { uTime: lampFx.uTime, uNight: lampFx.uNight, uGhost: { value: 0 } }, {}));
cabinWindow.userData.glow = true;
/** Dieselben Fenster am Geisterschiff: Geisterfeuer im Raum, der Kapitän geht weiter auf und ab (gleiches Programm) */
export const ghostWindow = markShared(fogMaterial(FOG_PART.window, { uTime: lampFx.uTime, uNight: lampFx.uNight, uGhost: { value: 1 } }, {}));
ghostWindow.userData.glow = true;
