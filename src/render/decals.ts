import { AdditiveBlending, BufferAttribute, Color, DataTexture, Mesh, MeshBasicMaterial, NormalBlending, PlaneGeometry, SRGBColorSpace, type Scene, type Texture } from 'three';
import { markShared } from './dispose';
import { loadVfxTexture } from './vfxTex';

/**
 * Boden-Decals: aufgebrochener Boden, Brandflecken, Reif und magische Siegel, die sich an das Gelände schmiegen
 * und nach einigen Sekunden langsam verblassen. Feste Anzahl wiederverwendeter Netze (kein Speicherwachstum).
 *
 * Update 6.0 (1.4): die vier Bilder liegen gerechnet in EINEM Blatt (`public/assets/vfx/ground_decals.webp`, `ground_decals` in
 * `tools/blender/build_vfx_battle.py`) statt als gemalte Striche. Das Netz ist eine Scheibe, gedreht wird nur ihr Ausschnitt im Blatt: alle Plätze
 * teilen eine Textur, und ein drehendes Siegel fragt den Boden nicht neu ab. Bruch, Ruß und Reif nehmen das Licht der Szene an (`light`), das
 * Siegel leuchtet selbst.
 */
export type DecalKind = 'crack' | 'burn' | 'frost' | 'sigil';
/** Zelle je Art im Blatt: Spalte, Zeile (0 = oben) */
export const DECAL_CELL: Readonly<Record<DecalKind, readonly [number, number]>> = { crack: [0, 0], burn: [1, 0], frost: [0, 1], sigil: [1, 1] };

const GRID = 8;
const N = GRID + 1;
const MAX = 28;
/** Halbmesser des Ausschnitts in der Zelle (knapp unter ½: Mipmaps greifen nicht in die Nachbarzelle) */
const REACH = 0.494;
/** Eckpunkte der Scheibe (x, z je Punkt, Halbmesser ½): das Quadratraster auf den Kreis gelegt, innen gleich dicht wie außen */
const DISC = (() => {
  const d = new Float32Array(N * N * 2);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = (i / GRID) * 2 - 1, v = (j / GRID) * 2 - 1, k = (j * N + i) * 2;
    d[k] = u * Math.sqrt(1 - (v * v) / 2) * 0.5; d[k + 1] = v * Math.sqrt(1 - (u * u) / 2) * 0.5;
  }
  return d;
})();

interface Slot {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  kind: DecalKind;
  x: number; y: number; z: number; size: number; rot: number; spin: number;
  t: number; life: number; fade: number; alpha: number; held: boolean;
  /** Tönung des Auftrags (ohne Szenenlicht) */
  tint: Color;
}

/** Griff auf ein Decal (z. B. Auflade-Siegel, das der Figur folgt) */
export type DecalHandle = Slot;

export class DecalSystem {
  /** Bodenhöhe (setzt die Welt); ohne: flach auf der Höhe des Einschlags */
  ground: ((x: number, z: number) => number) | null = null;
  /** Szenenlicht auf Bruch, Ruß und Reif (setzt `CombatFx` je Schritt) */
  readonly light = new Color(1, 1, 1);
  private slots: Slot[] = [];
  private map: Texture | null = null;
  private next = 0;

  constructor(private scene: Scene) {}

  /** Das Blatt lädt beim ersten Bedarf (Vorwärmen im Hintergrund). Bis dahin bleibt die Spur durchsichtig, das Material hat aber schon ein Bild: kein zweites Programm */
  private sheet(): Texture {
    if (this.map) return this.map;
    const blank = markShared(new DataTexture(new Uint8Array(4), 1, 1));
    blank.colorSpace = SRGBColorSpace;
    blank.needsUpdate = true;
    loadVfxTexture('ground_decals.webp', (t) => {
      t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      this.map = t;
      for (const s of this.slots) s.mat.map = t;
    });
    return (this.map = blank);
  }

  private slot(): Slot {
    if (this.slots.length < MAX) {
      const geo = new PlaneGeometry(1, 1, GRID, GRID);
      const mat = new MeshBasicMaterial({ map: this.sheet(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
      const mesh = new Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      mesh.userData.noOutline = true;
      mesh.visible = false;
      this.scene.add(mesh);
      const s: Slot = { mesh, mat, kind: 'crack', x: 0, y: 0, z: 0, size: 1, rot: 0, spin: 0, t: 0, life: 1, fade: 1, alpha: 1, held: false, tint: new Color(1, 1, 1) };
      this.slots.push(s);
      return s;
    }
    // ältestes freies (nicht festgehaltenes) Decal wiederverwenden
    for (let k = 0; k < MAX; k++) {
      const s = this.slots[(this.next + k) % MAX];
      if (!s.held) { this.next = (this.next + k + 1) % MAX; return s; }
    }
    return this.slots[0];
  }

  /** Decal setzen. color tönt (Siegel: Leuchtfarbe), life in Sekunden, fade = Ausblenddauer am Ende */
  spawn(kind: DecalKind, x: number, y: number, z: number, size: number, color: Color | string = '#ffffff', life = 6, fade = 2.5): DecalHandle {
    const s = this.slot();
    s.kind = kind; s.x = x; s.y = y; s.z = z; s.size = size; s.rot = Math.random() * Math.PI * 2;
    s.spin = kind === 'sigil' ? 0.6 : 0; s.t = 0; s.life = life; s.fade = Math.min(fade, life); s.alpha = 1; s.held = false;
    s.tint.set(color);
    s.mat.blending = kind === 'sigil' ? AdditiveBlending : NormalBlending;
    s.mat.opacity = 0;
    this.paint(s);
    this.conform(s);
    this.turn(s);
    s.mesh.visible = true;
    return s;
  }

  /** Festgehaltenes Decal verschieben (folgt z. B. der aufladenden Figur) */
  move(h: DecalHandle, x: number, y: number, z: number, size = h.size) {
    h.x = x; h.y = y; h.z = z; h.size = size;
    this.conform(h);
  }

  /** Decal halten (verblasst nicht von selbst) oder loslassen (blendet in `fade` Sekunden aus) */
  hold(h: DecalHandle, on: boolean, fade = 0.4) {
    h.held = on;
    if (!on) { h.fade = fade; h.life = h.t + fade; }
  }

  /** Eckpunkte auf das Gelände legen (leicht darüber, damit nichts flimmert); das Netz liegt in Weltkoordinaten */
  private conform(s: Slot) {
    const pos = s.mesh.geometry.attributes.position as BufferAttribute;
    for (let k = 0; k < N * N; k++) {
      const wx = s.x + DISC[k * 2] * s.size, wz = s.z + DISC[k * 2 + 1] * s.size, gy = this.ground ? this.ground(wx, wz) : NaN;
      pos.setXYZ(k, wx, (Number.isFinite(gy) ? gy : s.y) + 0.04, wz);
    }
    pos.needsUpdate = true;
  }

  /** Ausschnitt im Blatt nach der Drehung `rot` */
  private turn(s: Slot) {
    const uv = s.mesh.geometry.attributes.uv as BufferAttribute, [cc, cr] = DECAL_CELL[s.kind], c = Math.cos(s.rot) * REACH, i = Math.sin(s.rot) * REACH;
    const u0 = (cc + 0.5) * 0.5, v0 = 1 - (cr + 0.5) * 0.5;
    for (let k = 0; k < N * N; k++) { const x = DISC[k * 2], z = DISC[k * 2 + 1]; uv.setXY(k, u0 + x * c - z * i, v0 - x * i - z * c); }
    uv.needsUpdate = true;
  }

  private paint(s: Slot) {
    s.mat.color.copy(s.tint);
    if (s.kind !== 'sigil') s.mat.color.multiply(this.light);
  }

  update(dt: number) {
    for (const s of this.slots) {
      if (!s.mesh.visible) continue;
      s.t += dt;
      if (!s.held && s.t >= s.life) { s.mesh.visible = false; continue; }
      const fadeIn = Math.min(1, s.t / 0.12);
      const fadeOut = s.held ? 1 : Math.min(1, (s.life - s.t) / Math.max(0.01, s.fade));
      s.mat.opacity = fadeIn * fadeOut * s.alpha;
      this.paint(s);
      if (s.spin) { s.rot += s.spin * dt; this.turn(s); }
    }
  }

  dispose() {
    for (const s of this.slots) {
      s.mesh.removeFromParent();
      s.mesh.geometry.dispose();
      s.mat.dispose();
    }
    this.slots = [];
  }
}
