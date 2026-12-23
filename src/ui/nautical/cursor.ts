// Update 6.0 · Mauszeiger: Kompassnadel, Zeigehand auf allem Anklickbaren, Fadenkreuz beim Zielen. Reines CSS (nauticalTheme.css, Bilder in
// ./art); hier nur die Schalter am <html>-Element. Am Handy bleibt alles unsichtbar (Regeln gelten nur bei `pointer: fine`).

export type CursorMode = 'point' | 'aim';
let mode: CursorMode = 'point';

export function installCursor(root: HTMLElement = document.documentElement): void { root.classList.add('nt-cursor'); }
/** Fadenkreuz ein/aus (nur bei Wechsel wird das DOM angefasst: darf je Bild gerufen werden) */
export function setCursorMode(m: CursorMode, root: HTMLElement = document.documentElement): void {
  if (m === mode) return;
  mode = m;
  root.classList.toggle('nt-aim', m === 'aim');
}
