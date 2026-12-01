// 4.93A-Fix – Gesteuertes Instanz-Netz für Kampf-Effekte (Trefferfunken, Schmier-Bögen, Druckringe, Warnkreise, Geschosse, Nachbilder):
// ein `InstancedMesh` je Art mit fester Größe statt eines neuen Sprites/Netzes samt Material je Treffer. Der Besitzer schreibt je Bild alle
// lebenden Teile mit `begin` → `put…` → `end`; dabei entsteht nichts Neues (Zero-GC). Die Hüllkugel der lebenden Teile wird beim
// Schreiben mitgeführt (`end` setzt `boundingSphere`, `frustumCulled` bleibt an): liegt alles außerhalb des Bilds, kostet das Netz keinen
// Zeichenaufruf. `computeBoundingSphere()` rechnet sie bei Bedarf genau aus den Instanz-Matrizen nach (three.js).
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Sphere, type BufferGeometry, type Material, type Quaternion } from 'three';

export class InstancedFxPool {
  readonly mesh: InstancedMesh;
  readonly cap: number;
  /** in diesem Bild geschriebene Teile */
  n = 0;
  /** Radius der Geometrie um den Ursprung (Hüllkugel + Versatz ihrer Mitte) */
  private readonly geoR: number;
  private x0 = 0; private y0 = 0; private z0 = 0; private x1 = 0; private y1 = 0; private z1 = 0;
  private readonly m: Float32Array;
  private readonly c: Float32Array;
  /** Zeichnungen, die die Bildprüfung übersprang (Prüfungen) */
  culled = 0;

  constructor(geo: BufferGeometry, mat: Material, cap: number, name: string, renderOrder = 8) {
    this.cap = cap;
    const mesh = new InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = true;
    mesh.boundingSphere = new Sphere();
    mesh.renderOrder = renderOrder;
    mesh.userData.noOutline = true;
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.mesh = mesh;
    this.m = mesh.instanceMatrix.array as Float32Array;
    this.c = mesh.instanceColor.array as Float32Array;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const bs = geo.boundingSphere!;
    this.geoR = bs.radius + bs.center.length();
  }

  /** Bild beginnen: alle Teile verworfen */
  begin() {
    this.n = 0;
    this.x0 = this.y0 = this.z0 = Infinity;
    this.x1 = this.y1 = this.z1 = -Infinity;
  }

  /** Platz für ein weiteres Teil? */
  get full(): boolean { return this.n >= this.cap; }

  private grow(x: number, y: number, z: number, s: number) {
    const r = this.geoR * s;
    if (x - r < this.x0) this.x0 = x - r; if (x + r > this.x1) this.x1 = x + r;
    if (y - r < this.y0) this.y0 = y - r; if (y + r > this.y1) this.y1 = y + r;
    if (z - r < this.z0) this.z0 = z - r; if (z + r > this.z1) this.z1 = z + r;
  }

  /** Teil aus Lage, Drehung (Quaternion) und Größe schreiben; Farbe (r, g, b) = Instanzfarbe (Leuchten und Ausblenden) */
  putTRS(x: number, y: number, z: number, q: Quaternion, sx: number, sy: number, sz: number, r: number, g: number, b: number): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++, e = this.m, o = i * 16;
    const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
    const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
    const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
    e[o] = (1 - (yy + zz)) * sx; e[o + 1] = (xy + wz) * sx; e[o + 2] = (xz - wy) * sx; e[o + 3] = 0;
    e[o + 4] = (xy - wz) * sy; e[o + 5] = (1 - (xx + zz)) * sy; e[o + 6] = (yz + wx) * sy; e[o + 7] = 0;
    e[o + 8] = (xz + wy) * sz; e[o + 9] = (yz - wx) * sz; e[o + 10] = (1 - (xx + yy)) * sz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    const c = this.c, oc = i * 3;
    c[oc] = r; c[oc + 1] = g; c[oc + 2] = b;
    this.grow(x, y, z, Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz)));
    return i;
  }

  /**
   * Teil aus drei Achsen (Spalten der Drehung, bereits mit der Größe multipliziert) und Lage schreiben – für Teile, die sich nach der Kamera
   * oder einer Flugrichtung ausrichten (ohne Quaternion-Umweg).
   */
  putAxes(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, x: number, y: number, z: number, r: number, g: number, b: number): number {
    if (this.n >= this.cap) return -1;
    const i = this.n++, e = this.m, o = i * 16;
    e[o] = ax; e[o + 1] = ay; e[o + 2] = az; e[o + 3] = 0;
    e[o + 4] = bx; e[o + 5] = by; e[o + 6] = bz; e[o + 7] = 0;
    e[o + 8] = cx; e[o + 9] = cy; e[o + 10] = cz; e[o + 11] = 0;
    e[o + 12] = x; e[o + 13] = y; e[o + 14] = z; e[o + 15] = 1;
    const c = this.c, oc = i * 3;
    c[oc] = r; c[oc + 1] = g; c[oc + 2] = b;
    const s = Math.sqrt(Math.max(ax * ax + ay * ay + az * az, bx * bx + by * by + bz * bz, cx * cx + cy * cy + cz * cz));
    this.grow(x, y, z, s);
    return i;
  }

  /** Bild abschließen: Zahl, Hochlade-Bereiche und Hüllkugel der lebenden Teile */
  end() {
    const mesh = this.mesh, n = this.n;
    mesh.count = n;
    mesh.visible = n > 0;
    if (!n) return;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, n * 16);
    mesh.instanceMatrix.needsUpdate = true;
    const ic = mesh.instanceColor!;
    ic.clearUpdateRanges();
    ic.addUpdateRange(0, n * 3);
    ic.needsUpdate = true;
    const s = mesh.boundingSphere!;
    s.center.set((this.x0 + this.x1) * 0.5, (this.y0 + this.y1) * 0.5, (this.z0 + this.z1) * 0.5);
    const dx = this.x1 - this.x0, dy = this.y1 - this.y0, dz = this.z1 - this.z0;
    s.radius = 0.5 * Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /** Hüllkugel genau aus den Instanz-Matrizen nachrechnen (three.js; selten – `end` führt sie bereits mit) */
  computeBoundingSphere() { this.mesh.computeBoundingSphere(); }

  /** Alles ausblenden (Szenenwechsel) */
  clear() { this.n = 0; this.mesh.count = 0; this.mesh.visible = false; }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.dispose();
  }
}
