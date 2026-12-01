import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector3,
  type Object3D,
  type Scene,
} from 'three';

/**
 * Leuchtender Waffenschweif (Mesh-Ribbon): ein Band zwischen Klingenansatz und Klingenspitze, das die letzten
 * Positionen der Klinge nachzeichnet und mit dem Alter verglüht. Zur Spitze hin heller (dort ist der Hieb am schnellsten).
 * Wird bei jedem Bild (nicht nur im Logikschritt) abgetastet – dadurch auch bei schnellen Schlägen glatt.
 */
// 4.93B-1-Overhaul: hochaufgelöst – 32 Stützpunkte × 4 Unterteilungen (vorher 24 × 3): auch Pirouetten und Kreuzschnitte bei 60 fps als
// glatter Lichtbogen statt Polygonzug
const N = 32;          // Stützpunkte entlang des Schweifs
const S = 4;           // Unterteilung je Segment (Catmull-Rom): glatte Bögen auch bei niedriger Bildrate
const M = (N - 1) * S + 1;

/**
 * Aussehen eines Schweifs (dasselbe Shader-Programm für alle – nur Uniform-Werte): Nachglühen (s), Band von `inner` der Klinge bis `outer`
 * über die Spitze hinaus, Schärfe der weißglühenden Schneide (Beginn des Kantenbands 0 … 1) und ihre Weiß-Stärke
 */
export interface TrailLook { maxAge: number; inner: number; outer: number; edge: number; white: number }
/** Standard (alle Waffen): von 28 % der Klinge bis 24 % über die Spitze, weiches Kantenband */
export const TRAIL_DEFAULT: TrailLook = Object.freeze({ maxAge: 0.26, inner: 0.28, outer: 0.24, edge: 0.7, white: 1 });
/**
 * 4.93B-1-Overhaul – Säbel: dynamisches Azur-Weiß-Lichtband an Spitze UND Schneide (ab 6 % der Klinge), rasiermesserscharfe weißglühende
 * Kante, längeres Nachglühen – jeder Schwung, jede Pirouette und jeder Kreuzschnitt steht als scharfer Lichtbogen in der Luft
 */
export const TRAIL_SABRE: TrailLook = Object.freeze({ maxAge: 0.34, inner: 0.06, outer: 0.14, edge: 0.86, white: 1.7 });

const VERT = /* glsl */ `
  attribute float aAge;
  attribute float aSide;
  varying float vAge;
  varying float vSide;
  void main() {
    vAge = aAge;
    vSide = aSide;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uEdge;
  uniform float uWhite;
  varying float vAge;
  varying float vSide;
  void main() {
    float a = clamp(1.0 - vAge, 0.0, 1.0);
    // Schneidenkante (außen) glüht weißheiß, der Körper des Bandes verläuft weich in der Waffenfarbe nach innen; uEdge = Beginn des
    // Kantenbands (Säbel: schmal und scharf), uWhite = Weiß-Stärke der Kante
    float edge = smoothstep(uEdge, 1.0, vSide);
    float body = pow(clamp(vSide, 0.0, 1.0), 1.6);
    vec3 c = mix(uColor * 1.5, vec3(1.0, 0.98, 0.94), clamp(edge * (0.35 + 0.65 * a) * uWhite, 0.0, 1.0));
    float alpha = (body * 0.5 + edge * 0.85) * a * a * uOpacity;
    if (alpha < 0.003) discard;
    gl_FragColor = vec4(c * (1.2 + 2.2 * a * (0.4 + edge * uWhite)), alpha);
  }`;

export class WeaponTrail {
  readonly mesh: Mesh;
  private pos = new Float32Array(M * 2 * 3);
  private age = new Float32Array(M * 2);
  private samples: { b: Vector3; t: Vector3; time: number }[] = [];
  private ctl = new Float32Array(N * 6);
  private ctlAge = new Float32Array(N);
  private head = 0;
  private count = 0;
  private now = 0;
  private wb = new Vector3();
  private wt = new Vector3();
  private wd = new Vector3();
  private mat: ShaderMaterial;
  /** an: Schweif zeichnet neue Punkte; aus: vorhandener Schweif verglüht */
  active = false;
  /** Aussehen (Nachglühen, Bandbreite, Kante) */
  private look: TrailLook = TRAIL_DEFAULT;

  constructor(scene: Scene, private base: Object3D, private tip: Object3D, color: Color | string, look: TrailLook = TRAIL_DEFAULT) {
    this.look = look;
    for (let i = 0; i < N; i++) this.samples.push({ b: new Vector3(), t: new Vector3(), time: -1 });
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(35048));
    geo.setAttribute('aAge', new BufferAttribute(this.age, 1).setUsage(35048));
    const side = new Float32Array(M * 2);
    for (let i = 0; i < M; i++) { side[i * 2] = 0; side[i * 2 + 1] = 1; }
    geo.setAttribute('aSide', new BufferAttribute(side, 1));
    const idx: number[] = [];
    for (let i = 0; i < M - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.mat = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: 1 }, uEdge: { value: look.edge }, uWhite: { value: look.white } },
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    });
    this.mesh = new Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.userData.noOutline = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  setColor(c: Color | string) { (this.mat.uniforms.uColor.value as Color).set(c); }

  /** 4.93B-1-Overhaul: Aussehen wechseln (Säbel: Azur-Weiß, scharfe Kante) – gleiches Programm, nur Uniform-Werte */
  setLook(look: TrailLook) {
    if (look === this.look) return;
    this.look = look;
    this.mat.uniforms.uEdge.value = look.edge;
    this.mat.uniforms.uWhite.value = look.white;
  }

  /** Bei jedem Bild aufrufen (nach dem Ausrichten der Figur); dt = Echtzeit */
  update(dt: number) {
    this.now += dt;
    if (this.active) {
      this.base.getWorldPosition(this.wb);
      this.tip.getWorldPosition(this.wt);
      // Band über die Klinge hinaus verlängern (Länge der Klinge: Ansatz → Spitze)
      this.wd.copy(this.wt).sub(this.wb);
      this.wt.addScaledVector(this.wd, this.look.outer);
      this.wb.addScaledVector(this.wd, this.look.inner);
      const last = this.samples[(this.head + N - 1) % N];
      // nur neue Stützpunkte bei echter Bewegung (ruhige Klinge zeichnet nichts)
      if (this.count === 0 || last.t.distanceToSquared(this.wt) > 0.0004) {
        const s = this.samples[this.head];
        s.b.copy(this.wb); s.t.copy(this.wt); s.time = this.now;
        this.head = (this.head + 1) % N;
        this.count = Math.min(N, this.count + 1);
      }
    }
    // Stützpunkte von alt nach neu in Arbeitsfelder (der neueste klebt an der Klinge), dann Catmull-Rom-Unterteilung
    let live = 0;
    const last = this.samples[(this.head + N - 1) % N];
    for (let k = 0; k < N; k++) {
      const s = this.samples[(this.head - this.count + k + N * 2) % N];
      const valid = k < this.count && s.time >= 0;
      const a = valid ? (this.now - s.time) / this.look.maxAge : 2;
      if (a < 1) live++;
      const src = valid ? s : last;
      const o = k * 6;
      this.ctl[o] = src.b.x; this.ctl[o + 1] = src.b.y; this.ctl[o + 2] = src.b.z;
      this.ctl[o + 3] = src.t.x; this.ctl[o + 4] = src.t.y; this.ctl[o + 5] = src.t.z;
      this.ctlAge[k] = Math.min(2, a);
    }
    if (this.active && this.count > 0) {
      const i = Math.min(this.count, N) - 1, o = i * 6;
      this.ctl[o] = this.wb.x; this.ctl[o + 1] = this.wb.y; this.ctl[o + 2] = this.wb.z;
      this.ctl[o + 3] = this.wt.x; this.ctl[o + 4] = this.wt.y; this.ctl[o + 5] = this.wt.z;
      this.ctlAge[i] = 0;
    }
    for (let k = 0; k < N - 1; k++) {
      const i0 = Math.max(0, k - 1), i2 = k + 1, i3 = Math.min(N - 1, k + 2);
      for (let u = 0; u < S; u++) {
        const t = u / S, t2 = t * t, t3 = t2 * t;
        const o = (k * S + u) * 6;
        for (let c = 0; c < 6; c++) {
          const p0 = this.ctl[i0 * 6 + c], p1 = this.ctl[k * 6 + c], p2 = this.ctl[i2 * 6 + c], p3 = this.ctl[i3 * 6 + c];
          this.pos[o + c] = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
        }
        const ag = this.ctlAge[k] + (this.ctlAge[i2] - this.ctlAge[k]) * t;
        this.age[(k * S + u) * 2] = this.age[(k * S + u) * 2 + 1] = ag;
      }
    }
    {
      const o = (M - 1) * 6;
      for (let c = 0; c < 6; c++) this.pos[o + c] = this.ctl[(N - 1) * 6 + c];
      this.age[(M - 1) * 2] = this.age[(M - 1) * 2 + 1] = this.ctlAge[N - 1];
    }
    this.mesh.visible = live > 1;
    if (!this.mesh.visible && !this.active) this.count = 0;
    const g = this.mesh.geometry;
    (g.attributes.position as BufferAttribute).needsUpdate = true;
    (g.attributes.aAge as BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}
