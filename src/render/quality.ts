import { gpuVram, vramAllowsUltra } from '../data/gpuVram';
import { lowerTier, type QualityTier } from '../data/qualityTiers';
import { FrameWindow } from './frameStats';

export interface DeviceInfo {
  mobile: boolean;
  gpu: string;
  dpr: number;
  memoryGb: number | null;
  cores: number | null;
  webgl2: boolean;
}

export function gatherDeviceInfo(gl: WebGLRenderingContext | WebGL2RenderingContext): DeviceInfo {
  let gpu = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { gpu = ''; }
  // nur beim Entwickeln: ?gpu=… simuliert einen anderen (oder verborgenen) Grafikkartennamen
  if (import.meta.env?.DEV) { const o = new URLSearchParams(location.search).get('gpu'); if (o !== null) gpu = o; }
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { mobile?: boolean } };
  const ua = navigator.userAgent;
  const mobile = nav.userAgentData?.mobile
    ?? (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1));
  return {
    mobile,
    gpu,
    dpr: window.devicePixelRatio || 1,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    cores: navigator.hardwareConcurrency || null,
    webgl2: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext,
  };
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i;
const WEAK_MOBILE = /mali-(4\d\d|t\d+)|adreno[^\d]*[2-5]\d\d|powervr|sgx|videocore|mali-g(31|51|52|57)\b/i;
const STRONG_MOBILE = /adreno[^\d]*(7[4-9]\d|8\d\d)|immortalis|mali-g7[1-9]\d|xclipse/i;
const WEAK_DESKTOP = /intel.*(hd graphics|uhd graphics( [56]\d\d)?\b)|gma|radeon\(tm\) r[2-5]/i;
// 4.9.8c-1: „Kino Ultra“ nur nach echtem Grafikspeicher (≥ 12 GB) und Leistung – Tabelle in data/gpuVram.ts.
// Die alte Namensliste hob jede RTX 50x0 (auch die 8-GB-RTX 5060) auf Ultra; nie wieder Stufen nur nach der Modellnummer.
const STRONG_DESKTOP = /rtx\s*[2-9]0[5-9]0|rx\s*[6-9][6-9]\d\d|apple m\d+ (pro|max|ultra)|radeon pro w|arc/i;

/** Macht aus "ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x9A49) Direct3D11 …)" ein lesbares "Intel Iris Xe Graphics". */
export function prettyGpu(raw: string): string {
  let s = raw;
  const angle = /^ANGLE \([^,]+,\s*(.+?)(\s*\(0x[0-9a-f]+\))?\s*(Direct3D|OpenGL|Vulkan|Metal|,|\)\s*$)/i.exec(s);
  if (angle) s = angle[1];
  return s.replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ').trim() || 'unbekannte Grafik';
}

const KNOWN_VENDOR = /nvidia|geforce|rtx|gtx|quadro|radeon|amd|intel|iris|uhd|arc|apple|adreno|mali|powervr|xclipse|immortalis/i;

/**
 * Verbirgt der Browser den echten Namen der Grafikkarte? Firefox meldet z. B. „GeForce GTX 980, or similar“,
 * Brave und Datenschutz-Einstellungen geben gar keinen oder einen erfundenen Namen heraus.
 */
export function gpuMasked(raw: string): boolean {
  return !raw || /or similar|webkit webgl|^mozilla|generic|unknown|disabled/i.test(raw) || !KNOWN_VENDOR.test(raw);
}

/**
 * Stufe aus dem Leistungstest (Millisekunden je Durchgang, siehe benchmarkGpu; RTX 5070 Ti ≈ 0,1 ms). 4.94A, drei Stufen: sehr starke Karten
 * „Kino Ultra“, übliche PC-Karten „Hoch“, alles Schwächere und jedes Handy/Tablet „Mobil Querformat“ (Handys werden heiß und drosseln).
 */
export function tierFromBench(ms: number, mobile: boolean): QualityTier {
  if (mobile) return 'mobile';
  return ms <= 0.14 ? 'ultra' : ms <= 1.6 ? 'high' : 'mobile';
}

const BENCH_WORD: Record<QualityTier, string> = { ultra: 'sehr stark', high: 'gut', mobile: 'schwach' };

export interface Detected { tier: QualityTier; reason: string; software?: boolean; measured?: boolean; /** Grafikspeicher laut Tabelle (data/gpuVram.ts) */ vramGb?: number }

/**
 * Wählt beim ersten Start eine passende Grafikstufe. Ist der Name der Grafikkarte verborgen oder unbekannt,
 * entscheidet ein kurzer Leistungstest (bench = Millisekunden je Durchgang).
 */
export function detectTier(info: DeviceInfo, bench: number | null = null): Detected {
  const gpu = prettyGpu(info.gpu);
  if (!info.webgl2) return { tier: 'mobile', reason: 'Älteres WebGL – Stufe Mobil Querformat' };
  if (SOFTWARE.test(info.gpu)) return { tier: 'mobile', reason: `Keine Grafikkarte in Benutzung – im Browser ist die Hardwarebeschleunigung aus (${gpu})`, software: true };
  // Erkennung über den Leistungstest, wenn der Name nichts taugt oder in keiner Liste steht
  const listed = info.mobile
    ? WEAK_MOBILE.test(info.gpu) || STRONG_MOBILE.test(info.gpu)
    : gpuVram(info.gpu) !== null || STRONG_DESKTOP.test(info.gpu) || WEAK_DESKTOP.test(info.gpu);
  if (bench !== null && (gpuMasked(info.gpu) || !listed)) {
    // eine Messung über 60 ms je Durchgang heißt: Software-Grafik, auch wenn der Name etwas anderes sagt
    if (bench > 60) return { tier: 'mobile', reason: 'Keine Grafikkarte in Benutzung – im Browser ist die Hardwarebeschleunigung aus', software: true };
    const tier = tierFromBench(bench, info.mobile);
    const name = gpuMasked(info.gpu) ? 'Grafikkarte (Name vom Browser verborgen)' : gpu;
    return { tier, reason: `${info.mobile ? 'Handy/Tablet' : 'PC'} mit ${name} – gemessen: ${BENCH_WORD[tier]}`, measured: true };
  }

  let tier: QualityTier;
  const vram = info.mobile ? null : gpuVram(info.gpu);
  if (info.mobile) {
    // jedes Handy und Tablet: „Mobil Querformat“ (Pixel-Deckel, kompakte Schatten, sparsamer Speicher)
    tier = 'mobile';
  } else {
    if (vramAllowsUltra(vram)) tier = 'ultra';
    else if (!vram && WEAK_DESKTOP.test(info.gpu)) tier = 'mobile';
    else tier = 'high';
  }
  if (info.cores !== null && info.cores <= 2) tier = lowerTier(tier) ?? tier;
  return { tier, reason: `${info.mobile ? 'Handy/Tablet' : 'PC'} mit ${gpu}${vram ? ` (${vram.gb} GB)` : ''}`, vramGb: vram?.gb };
}

/** Braucht diese Erkennung den Leistungstest? (Name verborgen, unbekannt oder nicht in den Listen) */
export function needsBench(info: DeviceInfo): boolean {
  if (!info.webgl2 || SOFTWARE.test(info.gpu)) return false;
  if (gpuMasked(info.gpu)) return true;
  return info.mobile
    ? !(WEAK_MOBILE.test(info.gpu) || STRONG_MOBILE.test(info.gpu))
    : !(gpuVram(info.gpu) !== null || STRONG_DESKTOP.test(info.gpu) || WEAK_DESKTOP.test(info.gpu));
}

/**
 * Beobachtet die Bildrate im Spiel. Bleibt sie über lange Zeit unter ~40 fps, schlägt sie eine niedrigere Stufe vor (nur bei „Automatisch“).
 * 4.94A: nicht voreilig – drei aufeinanderfolgende Messfenster von 8 s (statt zwei von 6 s) und 12 s Schonfrist nach jedem Wechsel.
 */
export class AutoQuality {
  private warmup = 0;
  private warmFor = 12;
  private win = new FrameWindow();
  /** aufeinanderfolgende zu langsame Messfenster (8 s): erst das dritte senkt die Stufe */
  private bad = 0;
  static readonly WINDOW_S = 8;
  static readonly BAD_WINDOWS = 3;
  static readonly LOW_FPS = 40;

  reset(grace = 12) { this.warmFor = grace; this.warmup = 0; this.win.reset(); this.bad = 0; }

  /**
   * true = Stufe senken. Die Stufe bleibt dann für die Sitzung gesenkt, deshalb gilt der strengste Maßstab der drei Wächter: zwei
   * aufeinanderfolgende Fenster von 6 s unter ~42 fps, gemessen ohne die langsamsten 4 % der Bilder (Ruckler durch Shader-Übersetzung,
   * Nachladen oder Speicherbereinigung zählen nicht), und nicht in den ersten 8 s nach Start, Szenenwechsel oder Stufenwechsel.
   */
  sample(frameDt: number): boolean {
    // Sehr lange Frames kommen von gedrosselten Hintergrund-Tabs, nicht von zu hoher Grafiklast
    if (frameDt <= 0 || frameDt > 0.2 || (typeof document !== 'undefined' && document.hidden)) return false;
    this.warmup += frameDt;
    if (this.warmup < this.warmFor) return false; // Shader-Kompilierung und Laden abwarten
    this.win.push(frameDt);
    if (this.win.acc < AutoQuality.WINDOW_S) return false;
    const fps = this.win.fps();
    this.win.reset();
    if (fps < AutoQuality.LOW_FPS) {
      if (++this.bad >= AutoQuality.BAD_WINDOWS) { this.bad = 0; this.warmup = 0; this.warmFor = 12; return true; }
    } else this.bad = 0;
    return false;
  }
}

/**
 * Kurzer Leistungstest der Grafikkarte (~0,1–0,3 s): rechnet einen aufwendigen Shader über eine 1024×1024-Fläche
 * und misst die Zeit. Liefert Millisekunden je Durchgang (kleiner = schneller) oder null, wenn der Test nicht geht.
 * Wird gebraucht, wenn der Browser den Namen der Grafikkarte verbirgt (Firefox, Brave, Datenschutz-Einstellungen).
 */
export function benchmarkGpu(gl: WebGL2RenderingContext): number | null {
  try {
    const vs = `#version 300 es
      in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
    const fs = `#version 300 es
      precision highp float; uniform float uT; out vec4 o;
      void main(){
        vec2 q = gl_FragCoord.xy * 0.013 + uT;
        float a = 0.0;
        for (int i = 0; i < 128; i++) { q = vec2(sin(q.y * 1.7 + a), cos(q.x * 1.3 - a)) * 1.1 + q.yx * 0.3; a += dot(q, q) * 0.01; }
        o = vec4(fract(a), q, 1.0);
      }`;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    const v = sh(gl.VERTEX_SHADER, vs), f = sh(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(prog, v); gl.attachShader(prog, f); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const size = 1024;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(prog);
    gl.viewport(0, 0, size, size);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const uT = gl.getUniformLocation(prog, 'uT');
    const px = new Uint8Array(4);
    const run = (n: number) => { for (let i = 0; i < n; i++) { gl.uniform1f(uT, i * 0.37); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    run(1); // Aufwärmen (Shader fertig übersetzen)
    let n = 1, ms = 0;
    // so lange verdoppeln, bis die Messung lang genug für eine verlässliche Zeit ist; sehr langsame
    // (Software-)Grafik bricht nach dem ersten Durchgang ab, damit der Start nicht hängt
    for (;;) {
      const t0 = performance.now();
      run(n);
      ms = performance.now() - t0;
      if (ms > 30 || n >= 128) break;
      n *= 2;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    gl.deleteVertexArray(vao); gl.deleteBuffer(buf); gl.deleteFramebuffer(fb); gl.deleteTexture(tex);
    gl.deleteProgram(prog); gl.deleteShader(v); gl.deleteShader(f);
    return ms / n;
  } catch {
    return null;
  }
}

/**
 * Prüft, ob der Browser WebGPU anbietet (ein Grafikadapter lässt sich anfordern).
 * Das Spiel schaltet bewusst NICHT auf den three.js-WebGPURenderer um: Nachbearbeitung (postprocessing/pmndrs),
 * die Toon-Shader-Erweiterungen (onBeforeCompile), Kaskadenschatten, Spiegelungen, Ozean und Partikel sind
 * WebGL-Shader und müssten alle in TSL neu geschrieben werden – ein halber Wechsel sähe schlechter aus und liefe
 * langsamer. Das Ergebnis wird nur im Grafikmenü angezeigt.
 */
export async function detectWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown | null> } }).gpu;
    if (!gpu) return false;
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}
