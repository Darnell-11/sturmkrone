import { CylinderGeometry, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import type { ActionStyleId } from '../data/actionStyles';
import type { StyleId } from '../data/animations';
import type { CharacterLook } from '../data/characterParts';
import type { CharacterAssets } from '../entities/character/assets';
import { addOutlines } from '../render/outline';
import { toon } from '../render/toon';
import { EditorStage, shiftView } from './editorStage';

/**
 * Bühne des Inventars: die eigene Figur mit der Waffe in der Hand vor drei Übungspuppen. 6.0: die Vorführung einzelner Techniken (alter
 * Faji-Baum) ruft seit 4.7B niemand mehr auf – ihr Effekt- und Teilchen-System entsteht darum nicht mehr bei jedem Öffnen des Inventars.
 */
export class SkillStage extends EditorStage {
  /** 4.9.5b: die Klassen-Vorschau zeigt die Waffen der Klasse auch in Unterwäsche */
  protected bareUndressed = false;

  constructor() {
    super();
    // Inventar zeigt die Waffe in der Hand (4.6G: der Editor beginnt in der Hafen-Haltung mit der Klinge auf dem Rücken)
    this.pose = 'kampf';
    for (const [x, z] of [[2.6, 0], [4.2, -1.7], [4.2, 1.7]]) {
      const g = new Group();
      const post = new Mesh(new CylinderGeometry(0.07, 0.09, 1.7, 8), toon(0x8a5a2b));
      post.position.y = 0.85;
      const sack = new Mesh(new CylinderGeometry(0.3, 0.33, 0.8, 12), toon(0xd9b98a));
      sack.position.y = 1.1;
      const head = new Mesh(new SphereGeometry(0.22, 12, 10), toon(0xd9b98a));
      head.position.y = 1.7;
      g.add(post, sack, head);
      addOutlines(g);
      g.position.set(x, 0, z);
      this.scene.add(g);
    }
  }

  override show(assets: CharacterAssets, look: CharacterLook, style: StyleId, act?: ActionStyleId | null) {
    super.show(assets, look, style, act);
    if (this.char) { this.char.holder.position.set(-1, 0, 0); this.char.holder.rotation.y = Math.PI / 2; }
  }

  override update(dt: number) {
    if (!this.char) return;
    this.char.holder.position.set(-1, 0, 0);
    this.char.holder.rotation.y = Math.PI / 2;
    this.char.update(dt);
  }

  override frame(aspect: number, portrait: boolean, panelFraction: number) {
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = portrait ? 50 : 38;
    cam.position.set(1.6, 4.4, portrait ? 13.5 : 12.5);
    cam.lookAt(new Vector3(1.6, 1, 0));
    if (portrait) shiftView(cam, 0, panelFraction * 0.52);
    else shiftView(cam, panelFraction * 0.33, 0);
    cam.updateProjectionMatrix();
  }
}
