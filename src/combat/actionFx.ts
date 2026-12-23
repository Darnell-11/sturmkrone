// Effekte der Action-Kampf-Engine (4.6A): Blitz-Nachbilder (Sturm-Schritt, Rotations-Dash, Nachbild-Fäuste) und Leuchtstreifen entlang eines
// Vorstoßes. 4.93A-Fix: zwei Instanz-Netze statt 14 Sprites und 6 Zylinder mit je eigenem Material – ein Zeichenaufruf je Art, die Farbe
// und das Ausblenden stehen in der Instanzfarbe, lebende Teile in festen Feldern (keine Speicheranforderung im Kampf).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, MeshBasicMaterial, Quaternion, Color, Vector3, type DataTexture, type Scene,
} from 'three';
import { GHOST_H, GHOST_W, ghostTexture } from '../graphics/animeVfxForge';
import { markShared } from '../render/dispose';
import { InstancedFxPool } from '../render/instancedFxPool';
import { singlePass } from '../render/shaderPool';
import { whiteTex, type CombatFxCamera } from './fx';

/** Viereck (x ∈ [−0,5, 0,5], y ∈ [−0,5, 0,5]) ohne Normalen, Eckpunktfarbe 1 */
function quad(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(12).fill(1), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeBoundingSphere();
  return markShared(g);
}

/** Schnittspur (Halbbreite 1, Höhe 1 um die Mitte) ohne Normalen: vier gekreuzte Klingen, beidseitig spitz, vorn am hellsten, der Rand läuft auf null */
function slashGeo(): BufferGeometry {
  const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
  const row = [[-0.5, 0, 0], [-0.2, 0.55, 0.35], [0.22, 1, 1], [0.4, 0.62, 1.5], [0.5, 0, 0.4]];
  for (let q = 0; q < 4; q++) {
    const a = (q / 4) * Math.PI, c = Math.cos(a), s = Math.sin(a), b = pos.length / 3, k = q ? 0.6 : 1;
    for (const [y, w, l] of row) for (const e of [-1, 0, 1]) {
      pos.push(c * w * e * k, y, s * w * e * k);
      const v = e ? 0 : l;
      col.push(v, v, v); uv.push(e * 0.5 + 0.5, y + 0.5);
    }
    for (let r = 0; r < row.length - 1; r++) for (let e = 0; e < 2; e++) { const i = b + r * 3 + e; idx.push(i, i + 1, i + 3, i + 1, i + 4, i + 3); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return markShared(g);
}

export const ACTION_FX_CAP = { ghosts: 14, streaks: 6 } as const;
const GF = 11; // Nachbild: x y z size life max r g b – –
const SF = 13; // Streifen: x y z qx qy qz qw width len life max (Farbe getrennt)

const UP = new Vector3(0, 1, 0);
const _d = new Vector3();
const _q = new Quaternion();
const _r = new Vector3();
const _u = new Vector3();
const _f = new Vector3();
const TMP = new Color();

export class ActionFx {
  /** Menge nach Grafikstufe (Handy: weniger Nachbilder) */
  scale = 1;
  /** Kamera der Szene (die Nachbilder drehen sich zu ihr, wie früher die Sprites) */
  cam: CombatFxCamera | null = null;
  private readonly ghostPool: InstancedFxPool;
  private readonly streakPool: InstancedFxPool;
  private readonly ghosts = new Float32Array(ACTION_FX_CAP.ghosts * GF);
  private readonly streaks = new Float32Array(ACTION_FX_CAP.streaks * SF);
  private readonly streakCol = new Float32Array(ACTION_FX_CAP.streaks * 3);
  private gi = 0;
  private si = 0;

  constructor(private scene: Scene) {
    const add = (map: DataTexture) => singlePass(markShared(new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide, fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending })));
    this.ghostPool = new InstancedFxPool(quad(), add(ghostTexture()), ACTION_FX_CAP.ghosts, 'fx-afterimage', 8);
    this.streakPool = new InstancedFxPool(slashGeo(), add(whiteTex()), ACTION_FX_CAP.streaks, 'fx-streak', 8);
    scene.add(this.ghostPool.mesh, this.streakPool.mesh);
  }

  /** Blitz-Nachbild an einer Stelle (Figur steht dort mit den Füßen auf `y`) */
  afterimage(x: number, y: number, z: number, color: string, life = 0.36, size = 1) {
    if (this.scale < 0.5 && (this.gi & 1)) { this.gi++; return; }
    const i = this.gi++ % ACTION_FX_CAP.ghosts, g = this.ghosts, o = i * GF;
    TMP.set(color).multiplyScalar(1.6);
    g[o] = x; g[o + 1] = y + 0.95 * size; g[o + 2] = z; g[o + 3] = size; g[o + 4] = life; g[o + 5] = life;
    g[o + 6] = TMP.r; g[o + 7] = TMP.g; g[o + 8] = TMP.b;
  }

  /** Leuchtstreifen von A nach B (Zieh-Schnitt, Sturm-Schritt) */
  streak(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string, width = 0.14, life = 0.3) {
    _d.set(x1 - x0, y1 - y0, z1 - z0);
    const len = _d.length();
    if (len < 0.3) return;
    const i = this.si++ % ACTION_FX_CAP.streaks, s = this.streaks, o = i * SF;
    _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
    s[o] = (x0 + x1) / 2; s[o + 1] = (y0 + y1) / 2; s[o + 2] = (z0 + z1) / 2;
    s[o + 3] = _q.x; s[o + 4] = _q.y; s[o + 5] = _q.z; s[o + 6] = _q.w;
    s[o + 7] = width; s[o + 8] = len; s[o + 9] = life; s[o + 10] = life;
    TMP.set(color).multiplyScalar(2.2);
    this.streakCol[i * 3] = TMP.r; this.streakCol[i * 3 + 1] = TMP.g; this.streakCol[i * 3 + 2] = TMP.b;
  }

  /**
   * 4.93B-1-Overhaul: alle Nachbilder und Leuchtstreifen sofort beenden – beim Start einer Kino-Endgame-Ultimate (das Nachbild des Erwachens
   * stand sonst als 2,3 m hohes additives Leuchtbild direkt vor der Nahaufnahme und blieb in der Zeitlupe von Akt I über 2 s stehen)
   */
  clear() {
    for (let i = 0; i < ACTION_FX_CAP.ghosts; i++) this.ghosts[i * GF + 4] = 0;
    for (let i = 0; i < ACTION_FX_CAP.streaks; i++) this.streaks[i * SF + 9] = 0;
  }

  update(dt: number) {
    const G = this.ghostPool, S = this.streakPool, g = this.ghosts, s = this.streaks;
    G.begin();
    const cam = this.cam;
    if (cam) { _r.set(1, 0, 0).applyQuaternion(cam.quaternion); _u.set(0, 1, 0).applyQuaternion(cam.quaternion); _f.set(0, 0, 1).applyQuaternion(cam.quaternion); }
    else { _r.set(1, 0, 0); _u.set(0, 1, 0); _f.set(0, 0, 1); }
    for (let i = 0; i < ACTION_FX_CAP.ghosts; i++) {
      const o = i * GF;
      if (g[o + 4] <= 0) continue;
      g[o + 4] -= dt;
      if (g[o + 4] <= 0) continue;
      const k = g[o + 4] / g[o + 5], a = 0.85 * k * k, sz = g[o + 3];
      const w = GHOST_W * sz * (1 + (1 - k) * 0.35), h = GHOST_H * sz * (1 + (1 - k) * 0.05);
      G.putAxes(_r.x * w, _r.y * w, _r.z * w, _u.x * h, _u.y * h, _u.z * h, _f.x, _f.y, _f.z, g[o], g[o + 1], g[o + 2], g[o + 6] * a, g[o + 7] * a, g[o + 8] * a);
    }
    G.end();
    S.begin();
    for (let i = 0; i < ACTION_FX_CAP.streaks; i++) {
      const o = i * SF;
      if (s[o + 9] <= 0) continue;
      s[o + 9] -= dt;
      if (s[o + 9] <= 0) continue;
      const k = s[o + 9] / s[o + 10];
      // Breite schrumpft wie früher (je Bild × (0,86 + 0,1 k)), Deckkraft 0,9 k über die Farbe
      s[o + 7] = Math.max(0.02, s[o + 7] * (0.86 + 0.1 * k));
      _q.set(s[o + 3], s[o + 4], s[o + 5], s[o + 6]);
      const c = 0.9 * k;
      S.putTRS(s[o], s[o + 1], s[o + 2], _q, s[o + 7], s[o + 8], s[o + 7], this.streakCol[i * 3] * c, this.streakCol[i * 3 + 1] * c, this.streakCol[i * 3 + 2] * c);
    }
    S.end();
  }

  dispose() {
    this.ghostPool.dispose();
    this.streakPool.dispose();
    void this.scene;
  }
}
