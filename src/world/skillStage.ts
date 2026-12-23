import type { CharacterAssets } from '../entities/character/assets';
import type { ActionStyleId } from '../data/actionStyles';
import type { StyleId } from '../data/animations';
import type { CharacterLook } from '../data/characterParts';
import { EditorStage } from './editorStage';

/**
 * Bühne des Inventars. 6.0: dieselbe Bühne wie im Charakter-Editor (Achterdeck mit dem Hafen im Rücken, gleiches Licht, gleiche Programme);
 * die Figur steht ruhig zwischen ihren Ausrüstungsplätzen, die Waffe an Hüfte oder Rücken, und füllt 0,75 der freien Höhe (`InventoryScreen.free`).
 * Sie dreht sich mit der Maus oder dem Finger und trägt den Schein des gewählten Stücks.
 */
export class SkillStage extends EditorStage {
  /** 4.9.5b: die Waffe bleibt auch in Unterwäsche an der Figur */
  protected bareUndressed = false;

  constructor() {
    super();
    this.autoSpin = false;
  }

  override show(assets: CharacterAssets, look: CharacterLook, style: StyleId, act?: ActionStyleId | null) {
    const first = !this.char;
    super.show(assets, look, style, act);
    this.char?.holder.position.set(0, 0, 0);
    if (first) { this.preset('ganz'); this.settle(); }
  }
}
