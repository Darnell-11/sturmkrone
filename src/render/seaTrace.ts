import {
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RGFormat,
  Scene,
  ShaderMaterial,
  Vector4,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

/**
 * Update 6.0 (1.3): Gedächtnis der Wasseroberfläche. Eine kleine Karte (Draufsicht, 384 m rund um die Kamera, 0,5 m je Bildpunkt) merkt sich, wo
 * eben noch etwas durchs Wasser fuhr oder einschlug: Kanal R = Schaum, Kanal G = Leuchten der Biolumineszenz. Beides zieht mit der Kamera weiter,
 * läuft langsam auseinander und verblasst. Der Ozean-Shader (world/ocean.ts) liest die Karte: gebogene Kielspuren hinter JEDEM Schiff, am Tag
 * als Spitzenschaum, in den Leuchtnächten 40 – 60 m lang glimmend; dazu Einschlagringe und Delfin-Spuren.
 *
 * Ein Programm, ein Zeichenaufruf je Bild; höchstens `TRACE_SPLATS` Spuren je Bild (überzählige warten nicht, sie fallen weg).
 */
export const TRACE_SIZE = 384;
export const TRACE_RES = 768;
export const TRACE_SPLATS = 32;
/** Abklingen je Sekunde: Schaum löst sich in gut 8 s auf, das Leuchten verglimmt über 8 – 10 s (bei voller Fahrt 60 m und mehr) */
export const TRACE_FADE = { foam: 0.24, glow: 0.25 } as const;

const FRAG = /* glsl */ `
  uniform sampler2D uPrev;
  uniform vec4 uMove;   // Versatz der alten Karte (uv), Abklingfaktor Schaum, Abklingfaktor Leuchten
  uniform vec4 uBox;    // Ecke x, z (m), Kantenlänge (m), Verlaufen je Bild
  uniform vec4 uA[${TRACE_SPLATS}];
  uniform vec4 uB[${TRACE_SPLATS}];
  uniform float uN;
  void main() {
    vec2 uv = gl_FragCoord.xy / ${TRACE_RES.toFixed(1)};
    vec2 pu = uv + uMove.xy;
    vec2 v = vec2(0.0);
    vec2 e = abs(pu - 0.5);
    if (max(e.x, e.y) < 0.4985) {
      float t = ${(1 / TRACE_RES).toExponential(6)};
      vec2 c = textureLod(uPrev, pu, 0.0).rg;
      vec2 s = textureLod(uPrev, pu + vec2(t, 0.0), 0.0).rg + textureLod(uPrev, pu - vec2(t, 0.0), 0.0).rg + textureLod(uPrev, pu + vec2(0.0, t), 0.0).rg + textureLod(uPrev, pu - vec2(0.0, t), 0.0).rg;
      v = max(mix(c, s * 0.25, uBox.w) * uMove.zw - 0.0006, vec2(0.0));
    }
    vec2 p = uBox.xy + uv * uBox.z;
    for (int i = 0; i < ${TRACE_SPLATS}; i++) {
      if (float(i) >= uN) break;
      vec4 a = uA[i], b = uB[i];
      vec2 ab = a.zw - a.xy, d0 = p - a.xy;
      float h = clamp(dot(d0, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
      float d = length(d0 - ab * h) / max(b.x, 1e-3);
      if (d >= 1.0) continue;
      float k = 1.0 - smoothstep(0.25, 1.0, d);
      k = mix(k, smoothstep(0.35, 0.72, d) * (1.0 - smoothstep(0.72, 1.0, d)), b.w);
      v = max(v, k * b.yz);
    }
    gl_FragColor = vec4(v, 0.0, 1.0);
  }
`;

export class SeaTrace {
  /** Für den Ozean-Shader: Karte und Rahmen (Ecke x, z, 1 / Kantenlänge, an) */
  readonly u = { uTrace: { value: null as unknown as WebGLRenderTarget['texture'] }, uTraceBox: { value: new Vector4(0, 0, 1 / TRACE_SIZE, 0) } };
  private readonly rt: WebGLRenderTarget[];
  private cur = 0;
  private n = 0;
  private x0 = NaN;
  private z0 = NaN;
  private idle = 0;
  private readonly scene = new Scene();
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly material: ShaderMaterial;
  /** Zähler für Prüfungen */
  readonly stats = { frames: 0, splats: 0, dropped: 0 };

  constructor() {
    const mk = () => new WebGLRenderTarget(TRACE_RES, TRACE_RES, { format: RGFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    this.rt = [mk(), mk()];
    this.u.uTrace.value = this.rt[0].texture;
    this.material = new ShaderMaterial({
      name: 'sk-spur',
      uniforms: {
        uPrev: { value: null }, uMove: { value: new Vector4(0, 0, 1, 1) }, uBox: { value: new Vector4() }, uN: { value: 0 },
        uA: { value: Array.from({ length: TRACE_SPLATS }, () => new Vector4()) }, uB: { value: Array.from({ length: TRACE_SPLATS }, () => new Vector4()) },
      },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, blending: NoBlending, fog: false,
    });
    const q = new Mesh(new PlaneGeometry(2, 2), this.material);
    q.frustumCulled = false;
    this.scene.add(q);
  }

  /** Spur von (ax, az) nach (bx, bz): Halbbreite r (m), Schaum und Leuchten 0 … 1, `ring` 1 = Ring statt Fläche */
  add(ax: number, az: number, bx: number, bz: number, r: number, foam: number, glow: number, ring = 0): void {
    if (this.n >= TRACE_SPLATS) { this.stats.dropped++; return; }
    // außerhalb der Karte: nichts eintragen (ferne Schiffe brauchen keine Plätze)
    if (Math.abs(bx - this.x0 - TRACE_SIZE / 2) > TRACE_SIZE / 2 + r || Math.abs(bz - this.z0 - TRACE_SIZE / 2) > TRACE_SIZE / 2 + r) return;
    const u = this.material.uniforms;
    (u.uA.value as Vector4[])[this.n].set(ax, az, bx, bz);
    (u.uB.value as Vector4[])[this.n].set(r, foam, glow, ring);
    this.n++;
    this.stats.splats++;
  }

  async compile(gl: WebGLRenderer): Promise<void> {
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(this.rt[1]);
    const p = gl.compileAsync(this.scene, this.cam);
    gl.setRenderTarget(prev);
    try { await p; } catch { /* wird beim ersten Zeichnen übersetzt */ }
  }

  /** Je Bild vor dem Hauptbild: Karte zur Kamera schieben, verblassen lassen, neue Spuren eintragen */
  update(gl: WebGLRenderer, dt: number, camX: number, camZ: number): void {
    const cell = TRACE_SIZE / TRACE_RES;
    const x = Math.round((camX - TRACE_SIZE / 2) / cell) * cell, z = Math.round((camZ - TRACE_SIZE / 2) / cell) * cell;
    const first = !(Math.abs(x - this.x0) < TRACE_SIZE && Math.abs(z - this.z0) < TRACE_SIZE);
    // Ruhe: seit 20 s keine Spur mehr – nichts zeichnen (die Karte ist leer)
    if (this.n > 0) this.idle = 0; else this.idle += dt;
    if (this.idle > 20 && !first) {
      this.x0 = x; this.z0 = z;
      this.u.uTraceBox.value.w = 0;
      return;
    }
    const u = this.material.uniforms, d = Math.min(0.1, Math.max(0, dt)), was = this.u.uTraceBox.value.w > 0 && !first;
    u.uPrev.value = this.rt[this.cur].texture;
    // ohne gültige Vergangenheit (Sprung, lange Ruhe) beginnt die Karte leer
    if (was) (u.uMove.value as Vector4).set((x - this.x0) / TRACE_SIZE, (z - this.z0) / TRACE_SIZE, Math.exp(-TRACE_FADE.foam * d), Math.exp(-TRACE_FADE.glow * d));
    else (u.uMove.value as Vector4).set(9, 9, 0, 0);
    (u.uBox.value as Vector4).set(x, z, TRACE_SIZE, Math.min(0.3, d * 2.6));
    u.uN.value = this.n;
    const to = 1 - this.cur, prevRt = gl.getRenderTarget(), ac = gl.autoClear;
    gl.autoClear = false;
    gl.setRenderTarget(this.rt[to]);
    gl.render(this.scene, this.cam);
    gl.setRenderTarget(prevRt);
    gl.autoClear = ac;
    this.cur = to; this.x0 = x; this.z0 = z; this.n = 0;
    this.u.uTrace.value = this.rt[to].texture;
    this.u.uTraceBox.value.set(x, z, 1 / TRACE_SIZE, 1);
    this.stats.frames++;
  }

  dispose() { for (const t of this.rt) t.dispose(); this.material.dispose(); }
}
