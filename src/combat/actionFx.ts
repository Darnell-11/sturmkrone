// Effekte der Action-Kampf-Engine (4.6A): Blitz-Nachbilder (Sturm-Schritt, Rotations-Dash, Nachbild-Fäuste) und Leuchtstreifen entlang eines
// Vorstoßes. 4.93A-Fix: zwei Instanz-Netze statt 14 Sprites und 6 Zylinder mit je eigenem Material – ein Zeichenaufruf je Art, die Farbe
// und das Ausblenden stehen in der Instanzfarbe, lebende Teile in festen Feldern (keine Speicheranforderung im Kampf).
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DoubleSide, MeshBasicMaterial, Quaternion, Color, Vector3, type Scene,
} from 'three';
import { markShared } from '../render/dispose';
import { InstancedFxPool } from '../render/instancedFxPool';
import { singlePass } from '../render/shaderPool';
import { whiteTex, type CombatFxCamera } from './fx';

/** Silhouette einer Figur im Sprung-Schritt als weiches Leuchtbild (für die Nachbilder) */
function ghostTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  g.filter = 'blur(3px)';
  g.fillStyle = '#ffffff';
  // Kopf, Rumpf, Arme, Beine – grob, das Nachbild lebt nur Sekundenbruchteile
  g.beginPath(); g.arc(32, 18, 9, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(20, 30); g.lineTo(44, 30); g.lineTo(40, 70); g.lineTo(24, 70); g.closePath(); g.fill();
  g.lineCap = 'round'; g.strokeStyle = '#ffffff';
  g.lineWidth = 7; g.beginPath(); g.moveTo(22, 34); g.lineTo(10, 58); g.moveTo(42, 34); g.lineTo(55, 54); g.stroke();
  g.lineWidth = 9; g.beginPath(); g.moveTo(27, 70); g.lineTo(20, 120); g.moveTo(37, 70); g.lineTo(46, 118); g.stroke();
  return markShared(new CanvasTexture(c));
}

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

/** offener Zylinder (Radius 1, Höhe 1 um die Mitte) ohne Normalen, Eckpunktfarbe 1 */
function tube(): BufferGeometry {
  const src = new CylinderGeometry(1, 1, 1, 8, 1, true);
  const g = new BufferGeometry();
  g.setAttribute('position', src.getAttribute('position'));
  g.setAttribute('uv', src.getAttribute('uv'));
  g.setAttribute('color', new BufferAttribute(new Float32Array(src.getAttribute('position').count * 3).fill(1), 3));
  g.setIndex(src.index);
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
    const add = (map: CanvasTexture | ReturnType<typeof whiteTex>) => singlePass(markShared(new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide, fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending })));
    this.ghostPool = new InstancedFxPool(quad(), add(ghostTexture()), ACTION_FX_CAP.ghosts, 'fx-afterimage', 8);
    this.streakPool = new InstancedFxPool(tube(), add(whiteTex()), ACTION_FX_CAP.streaks, 'fx-streak', 8);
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
      const w = 0.95 * sz * (1 + (1 - k) * 0.25), h = 1.9 * sz * (1 + (1 - k) * 0.08);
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
