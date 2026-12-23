// 6.0 – Worker der Kartenblätter: zeichnet auf OffscreenCanvas neben dem Spiel und reicht fertige Blätter als ImageBitmap herüber (ohne Kopie).
// Zwischen den Häppchen kommen neue Aufträge herein, damit beim Zoomen nie ein veralteter Ausschnitt zu Ende gemalt wird.
import { MapPainter, type PaintMsg } from './mapPaint';

const post = (m: unknown, transfer: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, transfer);
const painter = new MapPainter(false, (p) => {
  const img = (p.img as OffscreenCanvas).transferToImageBitmap();
  post({ ...p, img }, [img]);
});
const { port1, port2 } = new MessageChannel();
let on = false, fonts: Promise<unknown> | null = null;
const kick = (): void => { if (!on && painter.busy) { on = true; port2.postMessage(0); } };
port1.onmessage = () => {
  on = false;
  try { painter.step(8); } catch (e) { post({ error: String(e) }); return; }
  kick();
};

async function loadFonts(fell: string, text: string): Promise<void> {
  const set = (self as unknown as { fonts?: FontFaceSet }).fonts;
  if (!set || typeof FontFace === 'undefined') return;
  const f = [new FontFace('IM Fell English SC', `url(${fell})`, { weight: '400' }), new FontFace('Alegreya Sans', `url(${text})`, { weight: '700' })];
  await Promise.all(f.map(async (x) => { set.add(await x.load()); }));
}

self.onmessage = (e: MessageEvent<PaintMsg>) => {
  const m = e.data;
  if (m.t === 'fonts') { fonts = loadFonts(m.fell, m.text).catch(() => undefined); return; }
  painter.take(m);
  // Erst schreiben, wenn die Schriften da sind – sonst stünde die Kartusche in der Ersatzschrift
  if (fonts) void fonts.then(() => { fonts = null; kick(); }); else kick();
};
