import { describe, expect, it } from 'vitest';
import { QUALITY_TIERS } from '../src/data/qualityTiers';
import { cappedSize, capImage, figureTex, setFigureTexMax } from '../src/render/figureTex';

// 4.9.8c-1: Figuren-Karten 2048² → 1024² nur auf Hoch und Mobil, Kino Ultra unverändert
describe('Figuren-Texturen nach Grafikstufe', () => {
  it('Hoch und Mobil deckeln bei 1024², Ultra lädt in voller Größe', () => {
    expect(QUALITY_TIERS.high.figureTexMax).toBe(1024);
    expect(QUALITY_TIERS.mobile.figureTexMax).toBe(1024);
    expect(QUALITY_TIERS.ultra.figureTexMax).toBe(0);
  });

  it('rechnet die Zielgröße und lässt kleine Karten und Ultra in Ruhe', () => {
    expect(cappedSize(2048, 2048, 1024)).toEqual({ w: 1024, h: 1024 });
    expect(cappedSize(2048, 1024, 1024)).toEqual({ w: 1024, h: 512 });
    expect(cappedSize(1024, 1024, 1024)).toBeNull();
    expect(cappedSize(256, 256, 1024)).toBeNull();
    expect(cappedSize(2048, 2048, 0)).toBeNull();
  });

  it('ohne createImageBitmap (Node, alte Browser) bleibt das Original', async () => {
    setFigureTexMax(1024);
    const fake = { width: 2048, height: 2048, close() { throw new Error('darf nicht geschlossen werden'); } } as unknown as ImageBitmap;
    expect(await capImage(fake)).toBe(fake);
    expect(figureTex.scaled).toBe(0);
    setFigureTexMax(0);
  });
});
