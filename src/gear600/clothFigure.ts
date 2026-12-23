// 6.0 – Stoffgitter an der Hero-Figur: legt die Knoten aus `clothSolve.ts` als Zusatzknochen unter den Elternknoten der Netze, liest je Bild Hüfte, Beine und Arme
// aus und stellt die Knoten. Kein neues Shader-Programm (gleiche Haut-Verformung, nur mehr Knochen), keine Morph-Ziele, keine Speicheranforderung je Bild.
import { Bone, Group, Matrix4, type BufferAttribute, type BufferGeometry, type Object3D } from 'three';
import { ClothSolver, gridPick, pickNodes, type ClothGridData, type Mat12 } from './clothSolve';

/** Knoten des Stoffgitters: seine Lage schreibt allein `FigureCloth` (wer Knochenketten auffrischt, darf sie nicht aus Ort und Drehung überschreiben) */
export class ClothNode extends Bone {
  override matrixAutoUpdate = false;
  override updateMatrix() { /* steht schon in `matrix` */ }
}

/** Ärmel und Hände hängen nie am Gitter */
const ARM = /Arm|Hand|Thumb|Index|Middle|Ring|Little/;

/** Gewichte des Kleids auf das Gitter umstellen (einmal beim Laden, geteilt von allen Figuren): Knoten bekommen die Nummern ab `joints.length` */
export function weighGrid(geo: BufferGeometry, d: ClothGridData, joints: readonly string[]): number {
  const p = geo.attributes.position as BufferAttribute, si = geo.attributes.skinIndex as BufferAttribute, sw = geo.attributes.skinWeight as BufferAttribute;
  const pick = gridPick(), arm = joints.map((n) => ARM.test(n)), j: number[] = [], w: number[] = [], n0 = joints.length;
  let done = 0;
  for (let i = 0; i < p.count; i++) {
    if (pickNodes(d, p.getX(i), p.getY(i), p.getZ(i), pick).k <= 0) continue;
    let a = 0; for (let c = 0; c < 4; c++) if (arm[si.getComponent(i, c)]) a += sw.getComponent(i, c);
    if (a > 0.05) continue;
    j.length = w.length = 0;
    for (let c = 0; c < pick.n; c++) { j.push(n0 + pick.j[c]); w.push(pick.w[c] * pick.k); }
    if (pick.k < 1) for (let c = 0; c < 4; c++) { const g = sw.getComponent(i, c) * (1 - pick.k); if (g > 0) { j.push(si.getComponent(i, c)); w.push(g); } }
    // die vier stärksten behalten
    let sum = 0;
    for (let c = 0; c < 4; c++) { let b = c; for (let k = c + 1; k < w.length; k++) if (w[k] > w[b]) b = k; if (c < w.length) { const x = w[c], y = j[c]; w[c] = w[b]; j[c] = j[b]; w[b] = x; j[b] = y; sum += w[c]; } }
    for (let c = 0; c < 4; c++) { si.setComponent(i, c, c < w.length ? j[c] : 0); sw.setComponent(i, c, c < w.length ? w[c] / sum : 0); }
    done++;
  }
  si.needsUpdate = sw.needsUpdate = true;
  return done;
}

/** Entfernung (m), bis zu der jedes Bild gerechnet wird; dahinter jedes zweite, ab `far` jedes vierte ohne Nachschwingen; Glättung des Lauftempos (1/s), stärkster Wind (m/s) */
export const CLOTH_LOD = { near: 22, far: 48, ease: 5, wind: 7 } as const;

const _m = new Matrix4(), _s = new Matrix4(), _d = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
const put = (o: Mat12, at: number, m: Matrix4) => { const e = m.elements; for (let c = 0; c < 4; c++) { o[at + c * 3] = e[c * 4]; o[at + c * 3 + 1] = e[c * 4 + 1]; o[at + c * 3 + 2] = e[c * 4 + 2]; } };

export class FigureCloth {
  readonly nodes: ClothNode[] = [];
  readonly solver: ClothSolver;
  private readonly group = new Group();
  /** Knochenkette unter `root`, Eltern zuerst: Knochen, Nummer des Elternteils (−1 = root), Lage im Raum von `root` */
  private readonly chain: Object3D[] = [];
  private readonly up: number[] = [];
  private readonly mats: Matrix4[] = [];
  private readonly limb: { at: number; inv: Matrix4 }[];
  private readonly anchor: { at: number; inv: Matrix4 }[];
  private readonly frame: { at: number; inv: Matrix4 };
  private yaw = NaN; private speed = 0; private skip = 0; private rest = 0;

  /** `bones`/`ibm`: Knochen des Kleids und ihre Umkehr-Matrizen, `root`: Elternknoten der Netze */
  constructor(d: ClothGridData, joints: readonly string[], bones: readonly Bone[], ibm: readonly Matrix4[], private readonly root: Object3D) {
    this.solver = new ClothSolver(d);
    const link = (name: string) => { const k = joints.indexOf(name); return { at: this.reach(bones[k]), inv: ibm[k] ?? new Matrix4() }; };
    this.limb = d.limbs.map(link); this.anchor = d.anchor.map(link); this.frame = link(d.frame);
    this.group.name = 'stoffgitter'; this.group.matrixAutoUpdate = false;
    for (let i = 0; i < this.solver.count; i++) { const b = new ClothNode(); b.name = `stoff${i}`; this.nodes.push(b); this.group.add(b); }
    root.add(this.group);
    this.solve(0);
  }

  private reach(b: Object3D | null | undefined): number {
    if (!b || b === this.root) return -1;
    const had = this.chain.indexOf(b);
    if (had >= 0) return had;
    const up = this.reach(b.parent);
    this.up.push(up); this.mats.push(new Matrix4());
    return this.chain.push(b) - 1;
  }

  /** `mps` = Lauftempo der Figur (m/s), Wind in Welt (m/s), `dist` = Entfernung zum Betrachter (m) */
  update(dt: number, mps: number, windX: number, windZ: number, dist: number) {
    if (!(dt > 0)) return;
    this.rest += dt;
    const every = dist < CLOTH_LOD.near ? 1 : dist < CLOTH_LOD.far ? 2 : 4;
    if (++this.skip < every) return;
    this.skip = 0;
    const h = this.rest, s = this.solver;
    this.rest = 0;
    this.root.updateWorldMatrix(true, false);
    const e = this.root.matrixWorld.elements, k = Math.hypot(e[8], e[9], e[10]) || 1, yaw = Math.atan2(e[8], e[10]);
    this.speed += (mps - this.speed) * Math.min(1, h * CLOTH_LOD.ease);
    if (every < 4) {
      // Eigenbewegung: Lauf nach vorn (die Figur schaut nach −Z) und Drehung um die Hochachse
      let turn = Number.isNaN(this.yaw) ? 0 : this.yaw - yaw;
      if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
      if (Math.abs(turn) > 0.6) turn = 0;
      const c = Math.cos(turn), n = Math.sin(turn);
      _d[0] = c; _d[2] = -n; _d[6] = n; _d[8] = c; _d[11] = (this.speed * h) / k;
      s.shift(_d);
      const w = Math.hypot(windX, windZ), q = (w > CLOTH_LOD.wind ? CLOTH_LOD.wind / w : 1) / k;
      s.windX = (windX * e[0] + windZ * e[2]) * q; s.windZ = (windX * e[8] + windZ * e[10]) * q;
    }
    this.yaw = yaw;
    this.solve(every < 4 ? h : 0);
  }

  /** Rock (hängt an der Hüfte); sonst Umhang */
  get skirt() { return this.solver.d.frame === 'J_Bip_C_Hips'; }

  /** über einem anderen Kleid mit Stoffgitter (Umhang über dem Rock) */
  over(o: FigureCloth) { this.solver.over(o.solver); }

  reset() { this.solver.reset(); this.yaw = NaN; }

  private solve(dt: number) {
    const s = this.solver, { chain, up, mats } = this;
    for (let i = 0; i < chain.length; i++) { const o = chain[i]; o.updateMatrix(); if (up[i] < 0) mats[i].copy(o.matrix); else mats[i].multiplyMatrices(mats[up[i]], o.matrix); }
    for (let i = 0; i < this.limb.length; i++) this.skin(this.limb[i], s.limbM, i * 12);
    for (let i = 0; i < this.anchor.length; i++) this.skin(this.anchor[i], s.anchorM, i * 12);
    this.skin(this.frame, s.frameM, 0);
    s.step(dt);
    const N = s.node;
    for (let i = 0; i < this.nodes.length; i++) {
      const b = this.nodes[i], m = b.matrix.elements, q = i * 12;
      for (let c = 0; c < 4; c++) { m[c * 4] = N[q + c * 3]; m[c * 4 + 1] = N[q + c * 3 + 1]; m[c * 4 + 2] = N[q + c * 3 + 2]; }
      b.matrixWorldNeedsUpdate = true;
    }
  }
  private skin(l: { at: number; inv: Matrix4 }, o: Mat12, at: number) { put(o, at, l.at < 0 ? l.inv : _s.multiplyMatrices(this.mats[l.at], l.inv)); }

  /** Lage eines Knotens relativ zu einem Knochen (Prüfpunkte auf dem Stoff, `clothTrack.ts`) */
  static relTo(node: ClothNode, hips: Object3D, o: Matrix4): Matrix4 {
    const root = node.parent?.parent; _m.identity();
    for (let p: Object3D | null = hips; p && p !== root; p = p.parent) { p.updateMatrix(); _m.premultiply(p.matrix); }
    return o.copy(_m).invert().multiply(node.matrix);
  }

  dispose() { this.group.removeFromParent(); }
}
