import { Matrix4, Sphere, Vector3, type Camera, type Frustum, type FrustumArray, type InstancedMesh, type PointLight } from 'three';

/**
 * 4.9.8a-Polish: Würfel-Schatten der Laterne nur aus nahen Instanzen.
 *
 * Das Schattenlicht des `LampPool` (Licht 0) zeichnet nachts – und bei dunklem Sturm- oder Orkanhimmel auch am Tag – in jedem Bild
 * sechs Würfelseiten. three.js prüft dabei nur die Hüllkugel eines Netzes: eine Instanz-Kachel mit Fässern, Kisten, Pollern oder
 * Fassaden-Modulen (bis 80 m groß) berührt den 24-m-Radius der Lampe und wurde mit ALLEN Instanzen gezeichnet. Am Kai waren das
 * 531 Aufrufe und 6,1 Mio. Dreiecke je Bild, 3 bis 5 ms.
 *
 * Statische Instanz-Netze melden sich hier an. Sobald sich die Lampe bewegt, sortiert jede betroffene Kachel ihre nahen Instanzen
 * nach vorn (gleiche Menge, nur die Reihenfolge ändert sich). Im Schattendurchgang genau dieser Lampe zeichnet die Kachel dann nur
 * `k` Instanzen (`onBeforeShadow` setzt `count`, `onAfterShadow` stellt ihn zurück), und die Würfelseiten prüfen statt der ganzen
 * Kachel nur die Hüllkugel dieser `k` Instanzen (`intersectsFrustum` erkennt den Kegel der Lampe an `shadow.getFrustum()`); Kacheln
 * ohne nahe Instanz fallen ganz weg (vorher 78 leere Zeichenaufrufe je Bild). Hauptbild, Sonnenschatten und Spiegelung sehen weiter
 * alles. Es entsteht kein neues Programm, und je Bild wird nichts neu angelegt.
 */
export const LAMP_CULL = Object.freeze({
  /** ab dieser Lampenbewegung (m) wird neu sortiert */
  move: 0.3,
  /** Sicherheitsrand (m) über Reichweite + Instanzradius */
  margin: 0.75,
});

interface Entry {
  im: InstancedMesh;
  /** volle Instanzzahl */
  n: number;
  /** Instanzen für die Lampe (die ersten k) */
  k: number;
  /** Weltmitte (x, y, z) und Radius je Instanz, in derselben Reihenfolge wie die Matrizen */
  pos: Float32Array | null;
  rad: Float32Array | null;
  /** Weltmitte und Radius der ganzen Kachel */
  cx: number; cy: number; cz: number; cr: number;
  /** Hüllkugel der ersten k Instanzen (gilt, sobald `near` gesetzt ist) */
  near: boolean; sx: number; sy: number; sz: number; sr: number;
}

/**
 * Nahe Instanzen nach vorn tauschen (stabil für die schon vorn stehenden: liegt die nahe Menge bereits vorn, tauscht nichts).
 * `mat` 16 Werte je Instanz, `col` 3 Werte je Instanz (oder null), `pos` 3, `rad` 1. Rückgabe: Zahl der nahen Instanzen und ob
 * getauscht wurde.
 */
export function partitionNear(mat: Float32Array, col: Float32Array | null, pos: Float32Array, rad: Float32Array, n: number,
  lx: number, ly: number, lz: number, far: number, margin: number, out: { k: number; swapped: boolean }): void {
  let k = 0, swapped = false;
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3] - lx, dy = pos[i * 3 + 1] - ly, dz = pos[i * 3 + 2] - lz, lim = far + rad[i] + margin;
    if (dx * dx + dy * dy + dz * dz >= lim * lim) continue;
    if (i !== k) {
      swapped = true;
      for (let j = 0; j < 16; j++) { const a = mat[i * 16 + j]; mat[i * 16 + j] = mat[k * 16 + j]; mat[k * 16 + j] = a; }
      if (col) for (let j = 0; j < 3; j++) { const a = col[i * 3 + j]; col[i * 3 + j] = col[k * 3 + j]; col[k * 3 + j] = a; }
      for (let j = 0; j < 3; j++) { const a = pos[i * 3 + j]; pos[i * 3 + j] = pos[k * 3 + j]; pos[k * 3 + j] = a; }
      const r = rad[i]; rad[i] = rad[k]; rad[k] = r;
    }
    k++;
  }
  out.k = k; out.swapped = swapped;
}

const _mw = new Matrix4(), _mi = new Matrix4(), _v = new Vector3(), _sph = new Sphere();
const _part = { k: 0, swapped: false };

/** Hüllkugel der ersten `k` Instanzen (Mitte = Mittel der Mitten, Radius bis zum fernsten Rand) */
export function nearSphere(pos: Float32Array, rad: Float32Array, k: number, out: { x: number; y: number; z: number; r: number }): void {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < k; i++) { x += pos[i * 3]; y += pos[i * 3 + 1]; z += pos[i * 3 + 2]; }
  x /= k || 1; y /= k || 1; z /= k || 1;
  let r = 0;
  for (let i = 0; i < k; i++) r = Math.max(r, Math.hypot(pos[i * 3] - x, pos[i * 3 + 1] - y, pos[i * 3 + 2] - z) + rad[i]);
  out.x = x; out.y = y; out.z = z; out.r = r;
}
const _ns = { x: 0, y: 0, z: 0, r: 0 };

export class LampShadowCull {
  private entries: Entry[] = [];
  private cam: Camera | null = null;
  private frustum: Frustum | null = null;
  private lx = NaN; private ly = NaN; private lz = NaN; private far = 0;
  /** Prüfwerte: Kacheln, die die Lampe berühren, ihre Instanzen gesamt/gezeichnet, Sortierläufe */
  readonly stats = { tiles: 0, total: 0, kept: 0, sorts: 0 };

  /** statisches Instanz-Netz anmelden (Matrizen ändern sich nach dem Bau nicht mehr; die Reihenfolge darf sich ändern) */
  register(im: InstancedMesh) {
    if (im.userData.lampCull) return;
    im.userData.lampCull = true;
    const e: Entry = { im, n: im.count, k: im.count, pos: null, rad: null, cx: 0, cy: 0, cz: 0, cr: 0, near: false, sx: 0, sy: 0, sz: 0, sr: 0 };
    this.entries.push(e);
    this.far = -1; // beim nächsten `update` neu sortieren, auch wenn die Lampe steht
    // die vorhandenen Haken bleiben vorgeschaltet: `installShaderPool` nimmt dort Instanzfarbe und Farbtextur aus dem Schattendurchgang
    // (ohne sie entstanden zwei neue Schattenprogramme mit Instanzfarbe). Ohne eigene Haken am Netz gilt der Prototyp zur Laufzeit,
    // dann ist die Reihenfolge von Anmeldung und `installShaderPool` gleichgültig.
    const own = Object.prototype.hasOwnProperty.call(im, 'onBeforeShadow');
    const before = own ? im.onBeforeShadow : null, after = own ? im.onAfterShadow : null;
    const proto = Object.getPrototypeOf(im) as InstancedMesh, self = this;
    im.onBeforeShadow = function (r, s, c, shadowCamera, g, d, gr) {
      (before ?? proto.onBeforeShadow).call(this, r, s, c, shadowCamera, g, d, gr);
      if (shadowCamera === self.cam) im.count = e.k;
    };
    im.onAfterShadow = function (r, s, c, shadowCamera, g, d, gr) {
      if (shadowCamera === self.cam) im.count = e.n;
      (after ?? proto.onAfterShadow).call(this, r, s, c, shadowCamera, g, d, gr);
    };
    // Würfelseiten der Lampe: nur die nahen Instanzen zählen (sonst die gewohnte Prüfung der ganzen Kachel)
    im.intersectsFrustum = (f: Frustum | FrustumArray) => {
      if (f !== this.frustum || !e.near) return f.intersectsObject(im);
      if (e.k === 0) return false;
      _sph.center.set(e.sx, e.sy, e.sz); _sph.radius = e.sr;
      return (f as Frustum).intersectsSphere(_sph);
    };
    im.addEventListener('dispose', () => { const i = this.entries.indexOf(e); if (i >= 0) this.entries.splice(i, 1); });
  }

  get size(): number { return this.entries.length; }

  /** Weltmitten und Radien einmal erfassen (die Netze sind statisch; die Weltlage steht erst nach dem Einhängen fest) */
  private capture(e: Entry) {
    const im = e.im, n = e.n, g = im.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere!.center, r0 = g.boundingSphere!.radius;
    im.updateWorldMatrix(true, false);
    const pos = new Float32Array(n * 3), rad = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      _mi.fromArray(im.instanceMatrix.array, i * 16);
      _mw.multiplyMatrices(im.matrixWorld, _mi);
      _v.copy(c).applyMatrix4(_mw);
      pos[i * 3] = _v.x; pos[i * 3 + 1] = _v.y; pos[i * 3 + 2] = _v.z;
      rad[i] = r0 * _mw.getMaxScaleOnAxis();
    }
    if (!im.boundingSphere) im.computeBoundingSphere();
    _v.copy(im.boundingSphere!.center).applyMatrix4(im.matrixWorld);
    e.cx = _v.x; e.cy = _v.y; e.cz = _v.z; e.cr = im.boundingSphere!.radius * im.matrixWorld.getMaxScaleOnAxis();
    e.pos = pos; e.rad = rad;
  }

  /** jedes Bild nach `LampPool.update`: Licht 0 (das Schattenlicht) des Pools */
  update(light: PointLight | null) {
    if (!light || !light.castShadow) return;
    this.cam = light.shadow.camera;
    this.frustum = light.shadow.getFrustum();
    const far = light.distance || light.shadow.camera.far;
    const p = light.position, m = LAMP_CULL.move;
    if (far === this.far && (p.x - this.lx) ** 2 + (p.y - this.ly) ** 2 + (p.z - this.lz) ** 2 < m * m) return;
    this.lx = p.x; this.ly = p.y; this.lz = p.z; this.far = far;
    const st = this.stats;
    st.tiles = 0; st.total = 0; st.kept = 0; st.sorts++;
    for (const e of this.entries) {
      const im = e.im;
      if (im.count !== e.n) { e.n = im.count; e.pos = null; }
      if (!e.pos) this.capture(e);
      const dx = e.cx - p.x, dy = e.cy - p.y, dz = e.cz - p.z, lim = far + e.cr + LAMP_CULL.margin;
      if (dx * dx + dy * dy + dz * dz >= lim * lim) { e.k = 0; e.near = true; continue; }
      const col = im.instanceColor ? (im.instanceColor.array as Float32Array) : null;
      partitionNear(im.instanceMatrix.array as Float32Array, col, e.pos!, e.rad!, e.n, p.x, p.y, p.z, far, LAMP_CULL.margin, _part);
      if (_part.swapped) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      e.k = _part.k;
      nearSphere(e.pos!, e.rad!, e.k, _ns);
      e.sx = _ns.x; e.sy = _ns.y; e.sz = _ns.z; e.sr = _ns.r; e.near = true;
      st.tiles++; st.total += e.n; st.kept += e.k;
    }
  }
}

/** gemeinsame Instanz für die Seewelt (Ankerglück-Requisiten und -Module melden sich beim Bau an) */
export const lampShadowCull = new LampShadowCull();
