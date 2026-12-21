// Patch 5.0a-2 · Kontaktschatten der Crew: EIN `InstancedMesh` mit einer flachen Scheibe (weicher Ball aus dem Effekt-Atlas `emberSpark`,
// radiales Alpha) und genau dem Material der dunklen Rauch-Mäntel (`vfxMaterial('emberSpark', 'ink', …)`) – gleiche Attribute (Lage, Farbe,
// UV, keine Normalen) und eine Instanzfarbe wie die Effekt-Pools, also kein neues Shader-Programm. Je Bild: `begin` → `put` je Figur → `end`.
// Die Scheibe liegt in der Deckebene des gezeichneten Rumpfs (auf Treppen in der Rampenebene), 2 cm über den Planken.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Sphere, type Scene } from 'three';
import { vfxMaterial } from '../graphics/animeVfxForge';
import { markShared } from '../render/dispose';

export const CREW_SHADOW = {
  /** Plätze (Figuren an Deck + Reserve) */
  cap: 16,
  /** Radius der Scheibe (m) und Abstand über den Planken */
  r: 0.46,
  lift: 0.02,
  /** Deckkraft-Stufe der Tusche (INK_LEVELS: 1 / 0,72 / 0,46 / 0,22) und Farbe (fast schwarz) */
  level: 2,
  shade: 0.04,
  /** Ausblenden nach Kamera-Abstand (m): auch die Steuer-Kamera großer Schiffe (Leviathan ≈ 110 – 130 m) sieht die Schatten noch – 16 Scheiben kosten nichts */
  fadeFrom: 120,
  fadeTo: 160,
} as const;

let discGeo: BufferGeometry | null = null;
/** flache Scheibe in der XZ-Ebene, UV auf die Atlas-Zelle 1 (weicher Ball) – gleicher Aufbau wie `quadGeo(1)` der Effekt-Pools */
function disc(): BufferGeometry {
  if (discGeo) return discGeo;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5]), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(1), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0.5, 0.5, 1, 0.5, 1, 1, 0.5, 1]), 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.computeBoundingSphere();
  discGeo = markShared(g);
  return g;
}

export class CrewShadows {
  readonly mesh: InstancedMesh;
  private n = 0;
  private cx = 0; private cy = 0; private cz = 0;
  /** Zähler für die Prüfrunde */
  readonly stats = { drawn: 0, frames: 0 };

  constructor(scene: Scene) {
    const C = CREW_SHADOW;
    const m = new InstancedMesh(disc(), vfxMaterial('emberSpark', 'ink', 0, C.level), C.cap);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.instanceColor = new InstancedBufferAttribute(new Float32Array(C.cap * 3).fill(C.shade), 3);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = true;
    m.boundingSphere = new Sphere();
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.noOutline = true;
    m.name = 'crew-contact-shadows';
    // vor den Figuren (sie zeichnen undurchsichtig vorher), unter den Effekt-Mänteln
    m.renderOrder = 4;
    scene.add(m);
    this.mesh = m;
  }

  begin() { this.n = 0; this.cx = 0; this.cy = 0; this.cz = 0; }

  /**
   * Eine Scheibe: Mitte (Welt), Achsen der Scheibe (Welt, normiert: `ax` quer, `az` längs, `ay` Normale) und Größe (0 … 1 = ausgeblendet … voll)
   */
  put(x: number, y: number, z: number, ax: number, ay: number, az: number, nx: number, ny: number, nz: number, bx: number, by: number, bz: number, k: number) {
    if (this.n >= CREW_SHADOW.cap || k <= 0.01) return;
    const r = CREW_SHADOW.r * 2 * k, e = this.mesh.instanceMatrix.array as Float32Array, o = this.n * 16;
    const L = CREW_SHADOW.lift;
    e[o] = ax * r; e[o + 1] = ay * r; e[o + 2] = az * r; e[o + 3] = 0;
    e[o + 4] = nx; e[o + 5] = ny; e[o + 6] = nz; e[o + 7] = 0;
    e[o + 8] = bx * r; e[o + 9] = by * r; e[o + 10] = bz * r; e[o + 11] = 0;
    e[o + 12] = x + nx * L; e[o + 13] = y + ny * L; e[o + 14] = z + nz * L; e[o + 15] = 1;
    this.cx += x; this.cy += y; this.cz += z;
    this.n++;
  }

  end() {
    const m = this.mesh, n = this.n;
    m.count = n;
    m.visible = n > 0;
    this.stats.frames++;
    this.stats.drawn = n;
    if (!n) return;
    // Hüllkugel über alle Scheiben (Bildausschnitt-Prüfung)
    const cx = this.cx / n, cy = this.cy / n, cz = this.cz / n, e = m.instanceMatrix.array as Float32Array;
    let r = 0;
    for (let i = 0; i < n; i++) { const o = i * 16; r = Math.max(r, Math.hypot(e[o + 12] - cx, e[o + 13] - cy, e[o + 14] - cz)); }
    m.boundingSphere!.center.set(cx, cy, cz);
    m.boundingSphere!.radius = r + CREW_SHADOW.r * 2;
    m.instanceMatrix.clearUpdateRanges();
    m.instanceMatrix.addUpdateRange(0, n * 16);
    m.instanceMatrix.needsUpdate = true;
  }

  hide() { this.mesh.count = 0; this.mesh.visible = false; }

  /** Abbau (Geometrie und Material sind geteilt) */
  dispose() { this.mesh.removeFromParent(); this.mesh.dispose(); }
}
