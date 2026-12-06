// Block C2: schlanke Helfer rund um den Charakter-Editor, die das Spiel schon VOR dem Öffnen braucht (Aussehen alter Stände, Unterwäsche,
// Kampfstil, Rahmen der Bühne). Der Editor selbst (`ui/editor.ts` samt Theme-Bausteinen und Editor-Daten) wird erst beim Öffnen geladen
// (dynamischer Import in `Game.openEditor`) – darum gehört hierher nichts, was den Editor oder seine Daten importiert. Rein (Tests).
import type { StyleId } from '../data/animations';
import type { CharacterLook } from '../data/characterParts';
import type { FightStyle } from '../core/save/types';
import { heroOutfit } from '../data/heroWear';

/** 4.9.5: Aussehen aus der Zeit vor 4.9.5 (ohne `top`): abgeleitete Kleidung, Frisur und Hut als feste Wahl eintragen. Rein (Tests). */
export function heroFixedLook(look: CharacterLook): CharacterLook {
  if (look.top !== undefined) return look;
  const o = heroOutfit(look);
  return {
    ...look, top: o.top ?? 'keiner', legs: o.legs ?? 'keiner', feet: o.feet ?? 'keiner', hands: o.hands ?? 'keiner',
    hair: (o.hair ?? 'glatze') as CharacterLook['hair'], hat: (o.hat ?? 'keiner') as CharacterLook['hat'],
  };
}

/** 4.9.5: Aussehen in Unterwäsche (Start des Editors bei einer neuen Figur) */
export function underwearLook(look: CharacterLook): CharacterLook {
  return { ...look, top: 'keiner', legs: 'keiner', feet: 'keiner', hands: 'keiner', cape: 'keiner', hat: 'keiner', glasses: 'keine', eyepatch: false, earring: false };
}

export function styleIdOf(style: FightStyle, blade: string): StyleId {
  if (style === 'faust') return 'faust';
  if (style === 'effekt') return 'effekt';
  return (['saebel', 'langklinge', 'zweihaender', 'doppel'].includes(blade) ? blade : 'saebel') as StyleId;
}

/**
 * Maße des Editor-Rahmens (px): Breite des Options-Felds = clamp(min, vw·Anteil, max), Obergrenze des zentrierten Rahmens auf sehr breiten
 * Bildschirmen (21:9, 32:9). Dieselben Zahlen stehen in ui/css/editor.css (Test gleicht ab).
 */
export const EDITOR_FRAME = { panelMin: 380, panelVw: 0.3, panelMax: 480, maxWidth: 1840, portraitBelow: 700, portraitPanel: 0.5 } as const;

/**
 * Wie die Bühne die Figur verschieben muss, damit das Options-Feld sie nicht verdeckt. Querformat: Feld rechts im zentrierten Rahmen – die
 * freie Fläche ist um die halbe Feldbreite nach links versetzt (unabhängig von der Rahmenbreite). Hochformat: unten liegen Bühnenleiste, Feld
 * und Aktionen. Rein (Game ruft es je Bild).
 */
export function editorStageShift(vw: number, vh: number): { portrait: boolean; fraction: number } {
  const portrait = vh > vw || vw < EDITOR_FRAME.portraitBelow;
  if (portrait) return { portrait, fraction: EDITOR_FRAME.portraitPanel };
  const frame = Math.min(vw, EDITOR_FRAME.maxWidth);
  const panel = Math.max(EDITOR_FRAME.panelMin, Math.min(EDITOR_FRAME.panelMax, frame * EDITOR_FRAME.panelVw));
  return { portrait, fraction: panel / Math.max(1, vw) };
}
