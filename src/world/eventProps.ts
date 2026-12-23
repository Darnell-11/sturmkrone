// Echte Modelle für die Ereignisse auf See (Update 6.0): Treibgut, Kisten, Truhen, Wracks und Riffe kommen aus dem Hafen-Satz (`harbor496d`), der ohnehin
// geladen ist – hier nur als Instanzen mit denselben Netzen und Materialien (kein weiterer Speicher, kein weiteres Programm). Die Netze entstehen
// einmal, sobald der Satz da ist (`setKit`); je Bild werden nur Matrizen geschrieben. Netze und Materialien gehören dem Hafen: nie freigeben.
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type Matrix4 } from 'three';
import type { HarborAsset, HarborAssets } from './harbor496d';

export type EventProp = 'wrack' | 'fels' | 'treibholz' | 'baumstamm' | 'fass' | 'kiste' | 'eisentruhe';
/** Höchstzahl Instanzen je Modell */
const CAP: Record<EventProp, number> = { wrack: 4, fels: 34, treibholz: 26, baumstamm: 16, fass: 34, kiste: 44, eisentruhe: 8 };
export const EVENT_PROPS = Object.keys(CAP) as EventProp[];

interface Batch { meshes: InstancedMesh[]; mat: InstancedBufferAttribute; n: number; cap: number }

export class EventPropField {
  readonly root = new Group();
  private readonly batches = new Map<EventProp, Batch>();
  get ready(): boolean { return this.batches.size > 0; }

  constructor() { this.root.name = 'ereignis-modelle'; }

  /** Hafen-Satz ist geladen: Netze anlegen (einmal) */
  setKit(models: HarborAssets['models']) {
    if (this.ready) return;
    for (const k of EVENT_PROPS) {
      const parts = models.get(k as HarborAsset);
      if (!parts?.length) continue;
      const cap = CAP[k], mat = new InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
      const meshes = parts.map((p) => {
        const im = new InstancedMesh(p.geo, p.mat, 0);
        im.instanceMatrix = mat;
        im.name = `ereignis:${k}`;
        im.frustumCulled = false;
        im.castShadow = k === 'wrack' || k === 'fels';
        im.receiveShadow = true;
        im.userData.noOutline = true;
        im.visible = false;
        this.root.add(im);
        return im;
      });
      this.batches.set(k, { meshes, mat, n: 0, cap });
    }
  }

  begin() { for (const b of this.batches.values()) b.n = 0; }

  /** Eine Instanz setzen; liefert false, wenn der Platz erschöpft oder der Satz noch nicht da ist */
  put(k: EventProp, m: Matrix4): boolean {
    const b = this.batches.get(k);
    if (!b || b.n >= b.cap) return false;
    m.toArray(b.mat.array, b.n++ * 16);
    return true;
  }

  end() {
    for (const b of this.batches.values()) {
      for (const im of b.meshes) { im.count = b.n; im.visible = b.n > 0; }
      if (b.n) { b.mat.clearUpdateRanges(); b.mat.addUpdateRange(0, b.n * 16); b.mat.needsUpdate = true; }
    }
  }

  /** Ladebildschirm: je Modell eine Instanz tief unter dem Meer zeigen (Programme und Texturen) */
  prewarm(on: boolean, m: Matrix4) {
    this.begin();
    if (on) for (const k of this.batches.keys()) this.put(k, m);
    this.end();
  }

  /** Anzahl je Modell (Prüfungen) */
  counts(): Record<string, number> { const o: Record<string, number> = {}; for (const [k, b] of this.batches) o[k] = b.n; return o; }
}
