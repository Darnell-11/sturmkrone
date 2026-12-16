/**
 * Figuren-Texturen nach Grafikstufe (4.9.8c-1). „Kino Ultra“ lädt Körper, Kleidung, Bart und Waffen in Originalgröße (2048²) – unverändert.
 * „Hoch“ und „Mobil“ verkleinern jede Karte über 1024² beim Laden auf 1024² (`createImageBitmap` mit `resizeQuality: 'high'`) und schließen
 * das große Bild sofort: gemessen belegten die 2048²-Karten im Hafen auf Hoch 2,2 GB Grafikspeicher, ein Viertel davon reicht für die
 * Kamera-Abstände von Hoch. Gesetzt wird der Deckel einmal beim Start (`Game`, vor dem ersten Laden einer Figur); ein Stufenwechsel im
 * Spiel wirkt wie bei den gemalten Texturen erst nach dem Neuladen.
 */
import type { Texture } from 'three';

export const figureTex = {
  /** größte Kantenlänge der Figuren-Karten in Pixeln, 0 = Originalgröße (Ultra) */
  maxSide: 0,
  /** Zähler für Prüfungen: verkleinerte Karten und eingesparte Bytes (RGBA mit Mipmaps) */
  scaled: 0,
  savedBytes: 0,
};

export function setFigureTexMax(px: number) { figureTex.maxSide = Math.max(0, Math.round(px)); }

/** Zielgröße unter dem Deckel (Seitenverhältnis bleibt, Zweierpotenzen bleiben Zweierpotenzen), null = nichts zu tun */
export function cappedSize(w: number, h: number, maxSide = figureTex.maxSide): { w: number; h: number } | null {
  if (!maxSide || (w <= maxSide && h <= maxSide) || w <= 0 || h <= 0) return null;
  const k = maxSide / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

type Src = ImageBitmap | HTMLImageElement | HTMLCanvasElement | OffscreenCanvas;

function sizeOf(src: Src): { w: number; h: number } {
  const im = src as HTMLImageElement;
  return { w: im.naturalWidth || src.width, h: im.naturalHeight || src.height };
}

/**
 * Verkleinert ein geladenes Bild auf den Deckel. Das Original wird geschlossen, wenn es ein ImageBitmap ist (gibt den Speicher sofort frei).
 * Ohne `createImageBitmap` oder bei einem Fehler bleibt das Original (lieber scharf als gar nicht).
 */
export async function capImage<T extends Src>(src: T): Promise<T | ImageBitmap> {
  const { w, h } = sizeOf(src);
  const to = cappedSize(w, h);
  if (!to || typeof createImageBitmap !== 'function') return src;
  try {
    const small = await createImageBitmap(src, {
      resizeWidth: to.w, resizeHeight: to.h, resizeQuality: 'high',
      premultiplyAlpha: 'none', colorSpaceConversion: 'none',
    });
    if (typeof (src as ImageBitmap).close === 'function' && !(src as HTMLImageElement).naturalWidth) (src as ImageBitmap).close();
    figureTex.scaled++;
    figureTex.savedBytes += Math.round((w * h - to.w * to.h) * 4 * 4 / 3);
    return small;
  } catch {
    return src;
  }
}

/**
 * Lädt eine Figuren-Karte als ImageBitmap und verkleinert sie, wenn der Deckel greift (`colorSpaceConversion` 'none' für Daten-Karten,
 * 'default' für Farbkarten – wie das Bildelement des TextureLoaders).
 */
export async function loadFigureBitmap(url: string, srgb: boolean): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const full = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: srgb ? 'default' : 'none' });
  return capImage(full);
}

/** Bild einer schon geladenen Textur (glTF-Karten) unter den Deckel bringen, bevor sie hochgeladen wird */
export async function capTexture(t: Texture | null | undefined): Promise<void> {
  if (!t || !t.image || !figureTex.maxSide) return;
  const img = t.image as Src;
  const out = await capImage(img);
  if (out !== img) { t.image = out; t.needsUpdate = true; closeAfterUpload(t); }
}

/** Nach dem Hochladen die CPU-Kopie freigeben (ImageBitmaps; die Karten sind geteilt und werden nie neu hochgeladen) */
export function closeAfterUpload(t: Texture) {
  t.onUpdate = () => {
    const b = t.image as ImageBitmap | null;
    if (b && typeof b.close === 'function' && !(b as unknown as HTMLImageElement).naturalWidth) b.close();
  };
}

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'] as const;

/** Alle Karten eines geladenen glTF-Baums (Hero-Körper) unter den Deckel bringen; jede Textur nur einmal (ORM teilt sich oft eine) */
export async function capSceneTextures(root: { traverse(cb: (o: unknown) => void): void }): Promise<void> {
  if (!figureTex.maxSide) return;
  const seen = new Set<Texture>();
  root.traverse((o) => {
    const mat = (o as { material?: unknown }).material;
    if (!mat) return;
    for (const m of (Array.isArray(mat) ? mat : [mat]) as Record<string, unknown>[]) {
      for (const k of MAP_KEYS) { const t = m[k] as Texture | null | undefined; if (t && (t as Texture).isTexture) seen.add(t); }
    }
  });
  await Promise.all([...seen].map((t) => capTexture(t)));
}
