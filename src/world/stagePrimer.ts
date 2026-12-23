// Vorladen eines schon fertigen Szenen-Teils auf die Grafikkarte (6.0, Startbildschirm): erst die Texturen, je Bild eine, dann die Eckpunkt-Puffer
// in Portionen. three.js lädt beides sonst im ersten Bild, das die Teile zeigt – beim Hafen von Ankerglück 75 Texturen und 112 MB auf einmal,
// dazu die Leute der Stadt (je Figur eigene Kleidung und Morph-Texturen).
import { Group, InstancedMesh, Mesh, Sphere, type BufferGeometry, type Material, type Object3D, type Texture } from 'three';

/** Eckpunktdaten je Bild (Byte) */
export const PRIME_BYTES = 2_500_000;
/** so viele Bilder wartet das Vorladen höchstens auf eine gerade ausgeblendete Wurzel (dichter Nebel der laufenden Szene) */
const PATIENCE = 1200;
/** so viele Bilder wartet es insgesamt auf Figuren, deren Kleidung noch lädt */
const LATE_MAX = 2400;
/** so viele Netze einer versteckten Figur je Bild: beim ersten Zeichnen baut three.js je Netz seine Morph-Textur (rund 5 ms) */
const SLICE = 2;
/** Nach einem teuren Hochladen ruht das Vorladen das Mehrfache dieser Zeit (ms): das Titelbild läuft daneben flüssig weiter */
const REST = { from: 3, times: 3, most: 180 };
/** So tief unter dem Meer wird eine Figur einmal gezeichnet, damit ihre Daten hochgeladen sind, bevor man sie sieht (m) */
const DEEP = 900;

export interface PrimeUpload {
  ready(t: Texture): boolean;
  upload(t: Texture): boolean;
  /** Uniforms eines schon übersetzten Materials (Schmiede- und Detail-Texturen hängen nur dort, nicht in den Feldern des Materials) */
  uniforms?(m: Material): Record<string, { value: unknown }> | undefined;
}

const bytesOf = (o: Mesh): number => {
  const g = o.geometry as BufferGeometry;
  let n = (g.index?.array as ArrayBufferView | undefined)?.byteLength ?? 0;
  for (const k in g.attributes) n += (g.attributes[k].array as ArrayBufferView | undefined)?.byteLength ?? 0;
  const im = o as InstancedMesh;
  return n + (im.isInstancedMesh ? im.instanceMatrix.array.byteLength : 0);
};

/** sichtbar bis zur Wurzel (ihre eigene Sichtbarkeit schaltet die Welt je Bild) */
const shown = (o: Object3D | null, root: Object3D): boolean => { for (; o && o !== root; o = o.parent) if (!o.visible) return false; return true; };

/** So weit hinter der Fernebene stehen die Stellvertreter (m) */
const BAY = 60000;
/**
 * Stellvertreter aller gezeigten Netze eines noch versteckten Welt-Teils: dieselbe Geometrie, dasselbe Material, dieselben Instanz-Puffer, weit hinter
 * der Fernebene. Der Vorlader zeichnet sie einmal; danach liegt der Teil auf der Grafikkarte, ohne dass man ihn vorher aufblitzen sieht. Die
 * Stellvertreter besitzen nichts: abhängen genügt, nie freigeben (sonst gehen die Puffer der echten Netze mit).
 */
export function stageBay(part: Object3D): Group {
  const bay = emptyBay();
  part.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh && !(o as { isSkinnedMesh?: boolean }).isSkinnedMesh && shown(o, part)) bay.add(standIn(m));
  });
  return bay;
}
function emptyBay(): Group {
  const bay = new Group();
  bay.name = 'titel:vorrat';
  bay.position.set(0, -400, BAY);
  return bay;
}
function standIn(m: Mesh): Mesh {
  const im = m as InstancedMesh;
  let p: Mesh;
  if (im.isInstancedMesh) {
    const q = new InstancedMesh(im.geometry, im.material, 0);
    q.instanceMatrix = im.instanceMatrix; q.instanceColor = im.instanceColor; q.count = im.count; q.boundingSphere = im.boundingSphere ?? new Sphere();
    p = q;
  } else p = new Mesh(m.geometry, m.material);
  p.castShadow = m.castShadow; p.receiveShadow = m.receiveShadow; p.renderOrder = m.renderOrder; p.layers.mask = m.layers.mask;
  p.matrixAutoUpdate = false; p.userData.noOutline = true;
  return p;
}

/** Einzeln versteckte Wurzeln (Leute der Stadt, Crew der Bühne): je Wurzel erst die Programme, dann ihre Texturen, dann ein Bild tief unter dem Meer */
export interface PrimeHidden {
  roots: readonly Object3D[];
  warm(o: Object3D): void;
  /** vollständig? Wessen Kleidung noch lädt, kommt später an die Reihe – sonst lüde sie erst im ersten Bild der Szene hoch */
  ready?(o: Object3D): boolean;
}

export class StagePrimer {
  private readonly tex: Texture[] = [];
  private readonly mesh: { m: Mesh; root: Object3D }[] = [];
  /** Netze, die in diesem Bild ohne Sichttest gezeichnet werden (danach gilt der Sichttest wieder) */
  private readonly open: Mesh[] = [];
  private readonly seen = new Set<unknown>();
  private readonly hidden: Object3D[];
  /** als Nächstes zu zeigende versteckte Wurzel; `deep` = sie wird in diesem Bild gezeichnet */
  private cur: Object3D | null = null;
  private deep: Object3D | null = null;
  private deepY = 0; private deepOn = false;
  /** Netze der laufenden Figur, deren Geometrie noch nie gezeichnet wurde */
  private readonly row: Mesh[] = [];
  private listed = false;
  private wait = 0;
  /** Bilder, die auf unfertige Figuren gewartet wurde */
  private late0 = 0;
  private until = 0;
  readonly stats = { tex: 0, meshes: 0, frames: 0, mb: 0, hidden: 0, aside: 0 };
  /** Stellvertreter ausgeblendeter Wurzeln (nur in dem Bild in der Szene, das sie zeichnet) */
  private bay: Group | null = null;

  constructor(roots: readonly Object3D[], private readonly up: PrimeUpload | null, private readonly offstage: PrimeHidden | null = null, private readonly now: () => number = () => performance.now(),
    /** Szene für Stellvertreter: ohne sie wartet das Vorladen, bis die Welt eine ausgeblendete Wurzel wieder zeigt */
    private readonly scene: Object3D | null = null) {
    for (const r of roots) this.collect(r, true);
    this.hidden = offstage ? offstage.roots.slice() : [];
  }

  /** wird in diesem Bild etwas ohne Sichttest gezeichnet? (dann sollen auch die Schattenkarten es einmal sehen) */
  get busy(): boolean { return this.open.length > 0 || !!this.deep; }

  private take(v: unknown) {
    const t = v as Texture | null, seen = this.seen;
    // nur Bildtexturen, die three.js selbst hochlädt (Fassung > 0), nie Zielpuffer
    if (!t || !t.isTexture || !t.image || t.version < 1 || (t as { isRenderTargetTexture?: boolean }).isRenderTargetTexture || seen.has(t)) return;
    seen.add(t); this.tex.push(t);
  }

  private collect(r: Object3D, meshes: boolean) {
    const { seen, up } = this;
    r.traverse((o) => {
      const m = o as Mesh;
      if (!m.geometry || !m.material) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material as Material]) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        for (const k in mat) this.take((mat as unknown as Record<string, unknown>)[k]);
        const U = up?.uniforms?.(mat);
        for (const k in U) { const v = U[k]?.value; if (Array.isArray(v)) for (const x of v) this.take(x); else this.take(v); }
      }
      // dauerhaft Verborgenes (Vorratsnetze, Umschalt-Stufen) lädt erst, wenn es wirklich erscheint; ein einzeln übergebenes Netz (Bewuchs-Kachel,
      // ihre Sichtweite schaltet die Welt je Bild) bringt nur seine Texturen mit
      if (meshes && m.isMesh && m !== r && m.frustumCulled && shown(m, r)) this.mesh.push({ m, root: r });
    });
  }

  private settle() {
    for (const m of this.open) m.frustumCulled = true;
    this.open.length = 0;
    if (this.bay) { this.bay.removeFromParent(); this.bay = null; }
    const d = this.deep;
    if (d) {
      d.visible = this.deepOn; d.userData.priming = false;
      if (d.position.y === this.deepY - DEEP) d.position.y = this.deepY; // (sonst hat die Welt die Figur inzwischen selbst gesetzt)
      this.deep = null;
    }
  }

  /** ein Bild weiter; true = alles liegt auf der Grafikkarte */
  step(): boolean {
    this.settle();
    this.stats.frames++;
    const t0 = this.now();
    if (t0 < this.until) return false;
    while (this.up && this.tex.length) {
      const t = this.tex.pop()!;
      if (this.up.ready(t) || !this.up.upload(t)) continue;
      this.stats.tex++;
      const ms = this.now() - t0;
      if (ms > REST.from) this.until = t0 + ms + Math.min(REST.most, ms * REST.times);
      return false;
    }
    let left = PRIME_BYTES;
    while (this.mesh.length && left > 0) {
      const { m, root } = this.mesh[this.mesh.length - 1];
      if (!root.visible && !this.scene) {
        if (++this.wait > PATIENCE) { this.mesh.length = 0; break; }
        return false;
      }
      this.mesh.pop();
      const n = bytesOf(m);
      if (root.visible) this.show(m); else this.showAside(m);
      this.stats.meshes++; this.stats.mb += n / 1e6;
      left -= n;
    }
    if (this.mesh.length || this.open.length) return false;
    if (this.cur) {
      const r = this.cur, { seen, row } = this;
      if (!this.listed) {
        this.listed = true;
        r.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.frustumCulled && shown(m, r) && !seen.has(m.geometry)) { seen.add(m.geometry); row.push(m); } });
      }
      for (let k = 0; k < SLICE && row.length; k++) this.show(row.pop()!);
      if (this.open.length) { this.deep = r; this.deepOn = r.visible; this.deepY = r.position.y; }
      if (!row.length) { this.cur = null; this.listed = false; this.stats.hidden++; }
      return false;
    }
    const next = this.hidden.pop();
    if (!next) return true;
    if (this.offstage!.ready && !this.offstage!.ready(next) && ++this.late0 <= LATE_MAX) { this.hidden.unshift(next); return false; }
    this.offstage!.warm(next);
    this.collect(next, false);
    this.cur = next;
    return false;
  }

  private show(m: Mesh) {
    const im = m as InstancedMesh;
    if (im.isInstancedMesh) { if (!im.boundingSphere) im.computeBoundingSphere(); } else if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    m.frustumCulled = false;
    this.open.push(m);
  }

  /**
   * Die Welt blendet aus, was jenseits der Nebelweite liegt: im Orkan der dritten Szene wäre das ganz Ankerglück, und wer dort auf die vierte
   * klickte, wartete minutenlang. Ein Stellvertreter hinter der Fernebene lädt dieselben Puffer, ohne dass die Stadt im Bild steht.
   */
  private showAside(m: Mesh) {
    if ((m as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    if (!this.bay) { this.bay = emptyBay(); this.scene!.add(this.bay); }
    const p = standIn(m);
    this.bay.add(p);
    this.bay.updateMatrixWorld(true);
    this.show(p);
    this.stats.aside++;
  }

  /** nach dem Ausblenden der Welt, direkt vor dem Zeichnen: die versteckte Wurzel dieses Bilds tief unter dem Meer zeigen */
  late() {
    const d = this.deep;
    if (!d) return;
    d.visible = true;
    d.userData.priming = true; // (sonst blendet `updateCulledHolders` sie als „außerhalb des Bilds“ aus und nichts wird hochgeladen)
    d.position.y = this.deepY - DEEP;
  }

  /** abbrechen: der Sichttest gilt wieder überall */
  stop() {
    this.settle();
    this.cur = null; this.row.length = 0; this.listed = false;
    this.tex.length = this.mesh.length = this.hidden.length = 0;
  }
}
