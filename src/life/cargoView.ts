/**
 * 6.0 – Darstellung aller Lasten der Kistenträger: je Art und Detailstufe ein Instanz-Netz mit den Teilen des Insel-Bausatzes (gleiche Geometrie,
 * gleiches Material, gleiche Puffer-Merkmale wie `propField`: kein neues Shader-Programm). Getragene Lasten hängen am Halter ihres Trägers (Lage
 * aus `CharacterRig.carry`), abgestellte stehen auf ihrem Platz. Je Bild nach `Character.present` aufgerufen; legt nichts an.
 */
import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Sphere, Vector3 } from 'three';
import { markShared } from '../render/dispose';
import { NO_MIRROR_LAYER } from '../render/planarReflection';
import type { KindParts } from '../world/islands600/kit600';
import type { CargoKind } from './islandLifeBlueprint';
import { CARGO_DIM, type Porters } from './porters';

const KINDS: readonly CargoKind[] = ['kiste', 'fass'];
const CAP = 12;
/** Detailwechsel und Sichtweite der Lasten (m) */
const NEAR = 16, FAR = 170;

interface Lod { meshes: InstancedMesh[]; mat: InstancedBufferAttribute; n: number }

const _m = new Matrix4(), _l = new Matrix4(), _p = new Vector3(), _q = new Quaternion(), _s = new Vector3(), _y = new Vector3(0, 1, 0);

export class CargoView {
  readonly group = new Group();
  private lods: Lod[][] = [];
  readonly stats = { drawn: 0, held: 0 };

  constructor() { this.group.name = 'traegerlasten'; this.group.matrixAutoUpdate = false; }

  get ready() { return this.lods.length > 0; }

  /** Bausatz ist geladen: Netze einmal anlegen */
  setParts(of: (k: string) => KindParts | null) {
    if (this.ready) return;
    const got = KINDS.map((k) => of(`h:${k}`));
    if (got.some((g) => !g)) return;
    this.lods = got.map((kp, ki) => [0, 1].map((l) => {
      const mat = new InstancedBufferAttribute(new Float32Array(CAP * 16), 16).setUsage(DynamicDrawUsage);
      const col = kp!.color ? new InstancedBufferAttribute(new Float32Array(CAP * 3).fill(1), 3) : null;
      const meshes = kp!.lods[Math.min(l, kp!.lods.length - 1)].map((part) => {
        const im = new InstancedMesh(part.geo, part.mat, 0);
        im.instanceMatrix = mat;
        im.instanceColor = col;
        im.boundingSphere = new Sphere();
        im.name = `last:${KINDS[ki]}|${l}`;
        im.castShadow = l === 0; im.receiveShadow = true;
        im.matrixAutoUpdate = false;
        im.userData.noOutline = true; im.userData.instanced = true;
        im.layers.set(NO_MIRROR_LAYER);
        im.visible = false;
        markShared(part.geo);
        this.group.add(im);
        return im;
      });
      return { meshes, mat, n: 0 };
    }));
  }

  /** `sets`: Träger-Abläufe, die gerade leben (Ankerglück, geliehenes Hafenleben) */
  update(sets: readonly (Porters | null)[], cam: Vector3) {
    if (!this.ready) return;
    for (const k of this.lods) for (const L of k) L.n = 0;
    let held = 0, drawn = 0;
    for (const set of sets) {
      if (!set) continue;
      for (const it of set.items) {
        const d = CARGO_DIM[it.kind], c = it.by?.char.rigX?.carry;
        if (it.by && c) {
          const h = it.by.char.holder;
          if (!h.visible) continue;
          h.updateMatrix();
          const hs = h.scale.y || 1;
          _l.compose(_p.set(c.x, c.y - d.hh / hs, c.z), _q.setFromAxisAngle(_y, c.yaw), _s.setScalar(d.s / hs));
          _m.multiplyMatrices(h.matrix, _l);
          held++;
        } else _m.compose(_p.set(it.x, it.y, it.z), _q.setFromAxisAngle(_y, it.yaw), _s.setScalar(d.s));
        const e = _m.elements, r = Math.hypot(e[12] - cam.x, e[13] - cam.y, e[14] - cam.z);
        if (r > FAR) continue;
        const L = this.lods[KINDS.indexOf(it.kind)][r < NEAR ? 0 : 1];
        if (L.n >= CAP) continue;
        _m.toArray(L.mat.array as Float32Array, L.n * 16);
        const sp = L.meshes[0].boundingSphere!;
        if (L.n === 0) { sp.center.set(e[12], e[13], e[14]); sp.radius = 0.8; } else { const w = sp.center.distanceTo(_p.set(e[12], e[13], e[14])); if (w + 0.8 > sp.radius) sp.radius = w + 0.8; }
        L.n++; drawn++;
      }
    }
    this.stats.held = held; this.stats.drawn = drawn;
    for (const k of this.lods) for (const L of k) {
      if (L.n) { L.mat.clearUpdateRanges(); L.mat.addUpdateRange(0, L.n * 16); L.mat.needsUpdate = true; }
      for (const im of L.meshes) { im.count = L.n; im.visible = L.n > 0; if (im !== L.meshes[0]) im.boundingSphere!.copy(L.meshes[0].boundingSphere!); }
    }
  }
}
