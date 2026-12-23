// Update 6.0 (1.4): kleine Bilder der Effekt-Schmiede (`tools/blender/build_vfx_battle.py`: Rauchballen, Kleinteile) nachladen. Die Werte sind
// Daten (Normalen, Formen), darum ohne Alpha- und Farbraum-Umrechnung. Bis das Bild da ist, zeichnet der Aufrufer seinen gemalten Platzhalter;
// danach wechselt nur die Textur im Uniform – das Programm bleibt.
import { ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture } from 'three';
import { markShared } from './dispose';

const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';

export function loadVfxTexture(file: string, use: (t: Texture) => void) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return;
  new ImageBitmapLoader()
    .setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' } as ImageBitmapOptions)
    .loadAsync(`${base}assets/vfx/${file}`)
    .then((img) => {
      const t = new Texture(img);
      t.flipY = false;
      t.colorSpace = NoColorSpace;
      t.generateMipmaps = true;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.needsUpdate = true;
      use(markShared(t));
    }, () => { /* der gemalte Platzhalter bleibt */ });
}
