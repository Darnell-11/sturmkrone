import { BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, SRGBColorSpace, TextureLoader, type Object3D, type Texture } from 'three';
import { gmMounts } from '../entities/ship/gmFitout';
import { peekGoldMaster } from '../entities/ship/goldMasterModel';
import { ensureProps, holdProps, propClone, releaseProps, type ShipPropSet } from '../entities/ship/shipProps';
import { gmGalleryZ, gmUpperX } from '../data/shipGoldMaster';
import type { ShipClass } from '../data/ships';
import { disposeObject } from '../render/dispose';
import { toon } from '../render/toon';

/**
 * 6.0 – Heckzier des Titelschiffs: zwischen den vergoldeten Füllungsrahmen über den Kajütenfenstern sitzt das geschnitzte Kronenwappen (dasselbe
 * Modell wie an Schiffen der Rumpf-Stufe 5), links und rechts davon die Namensbretter „STURM“ und „KRONE“ (Blattgold-Schnitzerei auf dunklem Holz,
 * gebacken von `tools/title600/namensbrett.mjs`). Nur für den Startbildschirm: Rumpf und Segel bleiben unverändert, die Teile hängen am Schiff der
 * Bühne und werden mit ihr abgebaut. Dieselben Material-Schalter wie alle Schiffs-Props (kein neues Programm).
 */
export const BOARD = { x0: 0.905, w: 3.37, y: 8.232, h: 0.83, off: 0.05, cols: 10 } as const;
const CREST = 'prop_stern_gold_crest_t5', TEX = 'assets/world/title600/namensbrett_';

/** Brett auf der gewölbten Heckwand: `side` +1 = im Bild links (Steuerrad voraus), Zeile 0 oder 1 im Blatt */
export function boardGeometry(c: ShipClass, side: 1 | -1, row: 0 | 1): BufferGeometry {
  const B = BOARD, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const z = (x: number, y: number) => gmGalleryZ(c, x / Math.max(1, gmUpperX(c, -c.L / 2, y)), y) - B.off;
  for (let i = 0; i <= B.cols; i++) for (let j = 0; j < 2; j++) {
    // von achtern gesehen läuft die Schrift von +x nach −x
    const u = i / B.cols, x = side > 0 ? B.x0 + B.w * (1 - u) : -B.x0 - B.w * u, y = B.y + (j ? -0.5 : 0.5) * B.h;
    pos.push(x, y, z(x, y));
    uv.push(u, (row + j) / 2);
    col.push(1, 1, 1);
    if (i < B.cols && !j) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class TitleStern {
  readonly root = new Group();
  private set: ShipPropSet | null = null;
  private textures: Texture[] = [];
  private gone = false;

  constructor(private readonly cls: ShipClass) { this.root.name = 'titel:heckzier'; }

  /** Wappen und Schnitzerei laden; false = kein Gold-Master-Schiff oder Datei fehlt (dann bleibt das Heck, wie es ist) */
  async load(): Promise<boolean> {
    const c = this.cls, M = gmMounts(c.id), set = peekGoldMaster(c.id)?.props;
    // die Maße der Bretter gehören zu den Füllungsrahmen der Galeone
    if (!M || !set || c.id !== 'galeone') return false;
    holdProps(set, [CREST]);
    this.set = set;
    const tl = new TextureLoader(), tex = (n: string) => tl.loadAsync(`${TEX}${n}.webp`).then((t) => { t.flipY = false; t.anisotropy = 8; this.textures.push(t); return t; });
    const [ok, albedo, normal, orm] = await Promise.all([ensureProps(set, [CREST]), tex('albedo'), tex('normal'), tex('orm')]);
    if (this.gone) { this.free(); return false; }
    albedo.colorSpace = SRGBColorSpace;
    const mat = toon({
      color: 0xffffff, vertexColors: true, map: albedo, side: DoubleSide, normalMap: normal, normalScale: 1.15, normalFlipY: true,
      roughnessMap: orm, aoMap: orm, aoMapIntensity: 0.85, unique: true, roughness: 0.72, metalness: 0.55,
    });
    for (const [side, row] of [[1, 0], [-1, 1]] as const) {
      const m = new Mesh(boardGeometry(c, side, row), mat);
      m.name = 'titel:namensbrett';
      m.receiveShadow = true;
      m.userData.noOutline = true;
      this.root.add(m);
    }
    const crest = ok ? propClone(set, CREST) : null;
    if (crest) {
      crest.position.set(M.crest.origin[0], M.crest.origin[1], M.crest.origin[2]);
      crest.rotation.set(0, M.crest.yaw, 0);
      crest.scale.setScalar(M.crest.scale);
      crest.traverse((o) => { o.userData.noOutline = true; });
      this.root.add(crest);
    }
    return true;
  }

  /** ans Titelschiff hängen (es kann während des Startbildschirms neu entstehen) */
  mount(ship: Object3D) { if (this.root.children.length && this.root.parent !== ship) ship.add(this.root); }

  private free() {
    for (const t of this.textures) t.dispose();
    this.textures.length = 0;
    if (this.set) releaseProps(this.set, [CREST]);
    this.set = null;
  }
  dispose() {
    this.gone = true;
    disposeObject(this.root);
    this.free();
  }
}
