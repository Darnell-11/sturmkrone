// Update 6.0 · Nautik-Design: EIN Einstieg für alle Oberflächen. Bausteine (rein) aus ./parts, Klänge, Tooltip, Plakette, Mauszeiger.
// Kurzanleitung mit Beispielen steht im CLAUDE.md-Eintrag „Oberfläche 6.0“.

export * from './parts';
export { nauticalSound, nauticalSoundStats, type NauticalSound } from './sounds';
export { installTooltip, hideTooltip, toggleTooltip, tipPlace } from './tooltip';
export { installPlaque, showPlaque, setPlaqueEnabled, clearPlaque, PlaqueQueue, PLAQUE, type PlaqueOpts } from './plaque';
export { installCursor, setCursorMode, type CursorMode } from './cursor';
export { scene, SCENE_IDS, type SceneId } from './scenes';
export { sign, signId, signText } from './signs';
export { flag, flagUrl } from './flags';
export { castMedal, castPoster, castName, castLook } from './cast';

import { installCursor } from './cursor';
import { installPlaque } from './plaque';
import { installTooltip } from './tooltip';
import { nauticalSound } from './sounds';

/** Klang je Element: Reiter rasten ein, Karten klopfen auf Holz, Urkunden rascheln, alles andere klickt als Messingriegel */
const PRESS = '.nt-btn, .nt-tab, .nt-card, .aaa-surface button, .nt-window button, .nt-window select';
let done = false;

/** Einmal beim Start (main.ts, nach dem Aufbau von #ui) */
export function installNautical(ui: HTMLElement): void {
  if (done) return;
  done = true;
  installCursor();
  installTooltip(ui);
  installPlaque(ui);
  let over: Element | null = null;
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch' || !(e.target instanceof Element)) return;
    const b = e.target.closest(PRESS);
    if (b && b !== over && !(b as HTMLButtonElement).disabled) nauticalSound('hover');
    over = b;
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (!(e.target instanceof Element)) return;
    const b = e.target.closest(PRESS);
    if (!b || (b as HTMLButtonElement).disabled) return;
    nauticalSound(b.closest('.nt-sheet') ? 'vellum' : b.matches('.nt-card') ? 'oak' : 'latch');
  }, { passive: true });
}
