// Web Worker: Bilder der Massentruppen laden, auspacken und für die Grafikkarte verdichten (`blockPack.ts`). Eine Antwort je Bild, danach `done`.
import { packImage } from './blockPack';

export interface BlockJob { name: string; url: string; art: 'bc1' | 'bc5'; srgb: boolean }

const post = (m: unknown, t: Transferable[] = []) => (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(m, t);

self.onmessage = async (e: MessageEvent<BlockJob[]>) => {
  try {
    for (const j of e.data) {
      const r = await fetch(j.url);
      if (!r.ok) throw new Error(`${j.url}: ${r.status}`);
      const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bmp, 0, 0);
      bmp.close();
      const levels = packImage(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, j.art, j.srgb);
      post({ name: j.name, levels }, levels.map((l) => l.data.buffer as ArrayBuffer));
    }
    post({ done: true });
  } catch (x) { post({ fehler: String(x) }); }
};
