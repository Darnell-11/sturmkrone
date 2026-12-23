// Prüf-Helfer: Leinwand-Attrappe für Module, die beim Laden Texturen malen (Fenster, Fahnen). Muss VOR diesen Modulen importiert werden.
// Bilddaten sind echte Felder: früher legte jeder Zugriff auf `.data` 4 MB neu an (44 s für ein einziges Kartenblatt)
const image = (w: number, h: number): unknown => ({ width: Math.max(1, Math.trunc(w) || 1), height: Math.max(1, Math.trunc(h) || 1), data: new Uint8ClampedArray(4 * Math.max(1, Math.trunc(w) || 1) * Math.max(1, Math.trunc(h) || 1)) });
const nothing = (): unknown => new Proxy(function () { /* leer */ } as object, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'width' || k === 'height' || k === 'length' ? 0 : k === 'createImageData' ? (w: number, h: number) => image(w, h) : k === 'getImageData' ? (_x: number, _y: number, w: number, h: number) => image(w, h) : k === 'data' ? new Uint8ClampedArray(4 * 1024 * 1024) : nothing()),
  set: () => true, apply: () => nothing(),
});
const g = globalThis as { document?: unknown };
g.document ??= { createElement: () => { const c = { width: 0, height: 0, style: {}, getContext: () => nothing(), toDataURL: () => 'data:,' }; return c; } };
(globalThis as { window?: unknown }).window ??= globalThis;
export {};
