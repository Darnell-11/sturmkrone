import { DataArrayTexture, FloatType } from 'three';

/**
 * 4.9.8b-MemOpt – Morph-Textur-Daten nach dem Hochladen freigeben.
 *
 * three.js legt je Geometrie mit Morph-Zielen eine `DataArrayTexture` (RGBA32F, Eckpunkte × Ziele) an (`WebGLMorphtargets`) und behält das
 * Float32Array danach für immer in `image.data`. Gemessen im Hafen (1f509dc, nach 60 s): 264 MB des JS-Heaps (ArrayBuffer-Speicher) waren
 * genau diese Kopien – die Grafikkarte hat die Daten längst. Die Morph-Texturen sind intern (nicht erreichbar); der einzige saubere Haken ist
 * `Texture.onUpdate` (läuft nach jedem Hochladen). Jede `Texture` setzt im Konstruktor `this.onUpdate = null`: ein Zugriff-Paar auf dem
 * Prototyp von `DataArrayTexture` setzt dafür die Freigabe als Standard, ein eigener Wert hat weiter Vorrang.
 *
 * Freigegeben wird nur, was nie wieder hochgeladen wird: Fließkomma-Array-Texturen ohne `userData.keepData` (das Projekt legt selbst keine
 * `DataArrayTexture` an; ein erneutes `needsUpdate` wäre ein Fehler). Grenze: geht der WebGL-Kontext verloren, fehlen die Daten (wie bei den
 * Frisuren, siehe `freeAfterUpload` in `heroKit.ts`).
 */
const EMPTY = new Float32Array(0);
let installed = false;
let freedBytes = 0;
let freedCount = 0;

function freeMorphData(this: void, t: DataArrayTexture) {
  if (t.type !== FloatType || t.userData.keepData) return;
  const img = t.image as { data: ArrayBufferView | null } | undefined;
  const d = img?.data;
  if (!d || !(d instanceof Float32Array) || d.length === 0) return;
  freedBytes += d.byteLength;
  freedCount++;
  img!.data = EMPTY;
}

export function installMorphDataRelease() {
  if (installed) return;
  installed = true;
  const own = new WeakMap<object, ((t: DataArrayTexture) => void) | null>();
  Object.defineProperty(DataArrayTexture.prototype, 'onUpdate', {
    configurable: true,
    get(this: DataArrayTexture) { return own.get(this) ?? freeMorphData; },
    set(this: DataArrayTexture, v: ((t: DataArrayTexture) => void) | null) { own.set(this, v); },
  });
}

/** Für Prüfungen: wie viele Morph-Texturen ihre CPU-Kopie abgegeben haben */
export function morphDataStats(): { count: number; mb: number } {
  return { count: freedCount, mb: +(freedBytes / 1048576).toFixed(1) };
}
