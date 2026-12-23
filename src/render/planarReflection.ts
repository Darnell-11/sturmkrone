// Patch 4.94A – Echtzeit-Planar-Spiegelung des Meeres (nur Stufe „Kino Ultra“).
//
// Die Szene wird ein zweites Mal aus einer an der Wasserlinie gespiegelten Kamera in ein Bild halber Auflösung gezeichnet (Schiffe, Laternen,
// Inselklippen, Bauten); der Meeres-Shader liest es über `planarShared` und blendet über `uUsePlanarReflection` zwischen diesem Bild und der
// HDR-Umgebungskarte – derselbe Programmtext auf jeder Stufe, auf „Hoch“ und „Mobil“ steht der Wert auf 0 und das Bild wird nie gezeichnet.
//
// Kein neues Shader-Programm: das Ziel ist ein gewöhnlicher HDR-Puffer wie der Eingang der Nachbearbeitung (gleicher Farbraum, kein Tonemapping),
// die Lichter der Szene bleiben dieselben, und statt einer Schnittebene (die jedes Material neu übersetzen würde) schneidet eine schiefe
// Nah-Ebene in der Projektionsmatrix alles unter der Wasserlinie weg. Schatten werden in diesem Durchgang nicht neu gezeichnet.
// Nichts Neues je Bild (alle Hilfsgrößen sind vorab angelegt).
import { Color, HalfFloatType, LinearFilter, Matrix4, PerspectiveCamera, Plane, RGBAFormat, Vector4, Vector3, WebGLRenderTarget, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three';

/** Geteilte Uniforms des Meeres-Shaders */
export const planarShared = {
  /** Spiegelbild (HDR, Alpha ≥ 0,5 = Geometrie, 0 = leer: dort spiegelt der Himmel aus der Umgebungskarte) */
  uPlanar: { value: null as Texture | null },
  /** Weltpunkt auf der Wasserebene → Bildkoordinate der Spiegelkamera (0 … 1 nach der Teilung durch w) */
  uPlanarVP: { value: new Matrix4() },
  /** 0 = HDR-Umgebungskarte, 1 = Planar-Spiegelung (weich eingeblendet) */
  uUsePlanarReflection: { value: 0 },
};

/**
 * Update 6.0: Größe von `Points` im laufenden Durchgang. three.js rechnet `gl_PointSize` immer in Bildpunkten der Leinwand; im kleineren Spiegelbild
 * wurde jeder Punkt dadurch um den Kehrwert des Anteils zu groß (Leuchtkugeln und Leuchtfeuer standen als breite Blöcke im Wasser).
 * 1 im Hauptbild, Anteil der Puffergröße im Spiegelbild. Punkt-Materialien binden ihn mit `pointSizeUniform` ein.
 */
export const pointTarget = { value: 1 };
/** `gl_PointSize` eines Punkt-Materials an die Puffergröße binden; `expr` = Größe im Shader. Kein neues Programm (nur eine Uniform). */
export function pointSizeUniform(sh: { uniforms: Record<string, { value: unknown }>; vertexShader: string }, expr = 'size') {
  sh.uniforms.uPtK = pointTarget;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPtK;').replace('gl_PointSize = size;', `gl_PointSize = ${expr} * uPtK;`);
}

/** Zähler für Prüfungen */
export const planarStats = { renders: 0, skipped: 0, width: 0, height: 0 };

/**
 * Zeichen-Ebene für alles, was im Spiegelbild fehlen soll: das Meer selbst, Himmel und Wolken (die kommen aus der Umgebungskarte), Regen,
 * Gischt, Teilchen, Gras und Blumen. Die Spielkameras sehen die Ebenen 0 und 1 (`GameRenderer.setView` schaltet sie ein), die Spiegelkamera nur
 * die Ebene 0 – kein Ein- und Ausblenden je Bild, keine Liste, die mit gestreamten Inseln wächst. Lichter bleiben auf Ebene 0 (gleiche
 * Lichtzahl in beiden Durchgängen, also dieselben Programme).
 */
export const NO_MIRROR_LAYER = 1;

/** Objekt (nicht seine Kinder) aus dem Spiegelbild nehmen */
export function noMirror<T extends Object3D>(o: T): T {
  o.layers.set(NO_MIRROR_LAYER);
  return o;
}


const clearPrev = new Color();
const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class PlanarReflection {
  readonly target: WebGLRenderTarget;
  readonly camera = new PerspectiveCamera();
  /** Höhe der Spiegelebene (ruhige Wasserlinie) */
  level = 0;
  /** Sichtweite des Spiegelbilds in Metern (Inseln und Schiffe dahinter spiegeln nur noch als Himmel) */
  far = 1400;
  /** nur jedes n-te Bild neu zeichnen (1 = jedes Bild) */
  every = 1;
  private frame = 0;
  private ptK = 1;
  private readonly pos = new Vector3();
  private readonly look = new Vector3();
  private readonly up = new Vector3();
  private readonly plane = new Plane();
  private readonly clip = new Vector4();
  private readonly q = new Vector4();

  constructor() {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true, stencilBuffer: false });
    this.target.texture.name = 'PlanarReflection';
    this.target.texture.generateMipmaps = false;
    // nur Ebene 0: alles auf NO_MIRROR_LAYER fehlt im Spiegelbild
    this.camera.layers.set(0);
    planarShared.uPlanar.value = this.target.texture;
  }

  /** Puffergröße aus der Bildgröße (Pixel) und dem Anteil der Stufe */
  setSize(width: number, height: number, scale: number) {
    this.ptK = Math.min(1, scale);
    const w = Math.max(4, Math.round(width * scale)), h = Math.max(4, Math.round(height * scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    planarStats.width = w; planarStats.height = h;
  }

  /** Speicher des Puffers freigeben, solange die Stufe keine Planar-Spiegelung nutzt (das Objekt bleibt, die Textur bleibt gebunden) */
  shrink() { this.setSize(4, 4, 1); }

  /**
   * Spiegelbild zeichnen. Liefert false, wenn die Kamera zu nah an oder unter der Wasserlinie steht (dann gilt die Umgebungskarte).
   * `hideExtra` blendet weitere Objekte aus (Figuren-Halter), `restoreExtra` stellt sie zurück.
   */
  render(gl: WebGLRenderer, scene: Scene, main: PerspectiveCamera, hideExtra?: () => void, restoreExtra?: () => void): boolean {
    main.updateMatrixWorld();
    const me = main.matrixWorld.elements;
    const camY = me[13];
    if (camY < this.level + 0.35) { planarStats.skipped++; return false; }
    if (this.every > 1 && this.frame++ % this.every !== 0) return true;
    const h = this.level;
    // Spiegelkamera: Lage, Blickpunkt und Hochachse an der Ebene y = h gespiegelt (eine echte Drehung, keine gespiegelte Händigkeit)
    this.pos.set(me[12], mirrorY(camY, h), me[14]);
    this.look.set(me[12] - me[8], mirrorY(camY - me[9], h), me[14] - me[10]);
    this.up.set(me[4], -me[5], me[6]);
    const cam = this.camera;
    cam.position.copy(this.pos);
    cam.up.copy(this.up);
    cam.lookAt(this.look);
    cam.near = main.near;
    cam.far = Math.min(main.far, this.far);
    cam.fov = main.fov;
    cam.aspect = main.aspect;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // Weltpunkt → Texturkoordinate (vor der schiefen Nah-Ebene: die ändert nur die Tiefe)
    planarShared.uPlanarVP.value.copy(BIAS).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    // Schiefe Nah-Ebene (Lengyel): alles unter der Wasserlinie fällt weg, ohne Schnittebenen in den Materialien
    this.plane.normal.set(0, 1, 0);
    this.plane.constant = -(h + 0.02);
    this.plane.applyMatrix4(cam.matrixWorldInverse);
    const pm = cam.projectionMatrix.elements;
    const c = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const q = this.q;
    q.x = (Math.sign(c.x) + pm[8]) / pm[0];
    q.y = (Math.sign(c.y) + pm[9]) / pm[5];
    q.z = -1;
    q.w = (1 + pm[10]) / pm[14];
    c.multiplyScalar(2 / c.dot(q));
    pm[2] = c.x; pm[6] = c.y; pm[10] = c.z + 1 - 0.003; pm[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    hideExtra?.();
    const prevTarget = gl.getRenderTarget();
    const prevAuto = gl.autoClear;
    const prevShadowAuto = gl.shadowMap.autoUpdate;
    const prevShadowNeeds = gl.shadowMap.needsUpdate;
    gl.getClearColor(clearPrev);
    const prevAlpha = gl.getClearAlpha();
    try {
      gl.shadowMap.autoUpdate = false;
      gl.shadowMap.needsUpdate = false;
      gl.setRenderTarget(this.target);
      gl.setClearColor(0x000000, 0);
      gl.autoClear = false;
      gl.clear(true, true, false);
      pointTarget.value = this.ptK;
      gl.render(scene, cam);
    } finally {
      pointTarget.value = 1;
      gl.autoClear = prevAuto;
      gl.setClearColor(clearPrev, prevAlpha);
      gl.setRenderTarget(prevTarget);
      gl.shadowMap.autoUpdate = prevShadowAuto;
      gl.shadowMap.needsUpdate = prevShadowNeeds;
      restoreExtra?.();
    }
    planarStats.renders++;
    return true;
  }

  dispose() {
    this.target.dispose();
    if (planarShared.uPlanar.value === this.target.texture) planarShared.uPlanar.value = null;
  }
}

/** Spiegelpunkt einer Höhe an der Ebene y = `level` (rein; die Kamera-Rechnung oben nutzt genau diese Spiegelung für Lage und Blickpunkt) */
export function mirrorY(y: number, level: number): number {
  return 2 * level - y;
}
