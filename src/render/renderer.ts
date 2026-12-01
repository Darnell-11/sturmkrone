import { renderPixelRatio, type ResolutionMode } from './resolution';
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CustomBlending,
  DoubleSide,
  HalfFloatType,
  NormalBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PCFShadowMap,
  SrcAlphaFactor,
  WebGLRenderer,
  MathUtils,
  ZeroFactor,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  type Camera,
  type Material,
  type PerspectiveCamera,
  type Scene,
  type SkinnedMesh,
  type WebGLRenderTarget,
  Vector3,
  type Object3D,
} from 'three';
import type { Texture } from 'three';
import {
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  GodRaysEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
  type Effect,
} from 'postprocessing';
import { budgetConfig } from './watchdog';
import { MOBILE_AO_LIMIT, QUALITY_TIERS, RENDER_LOOK, type QualityConfig, type QualityTier } from '../data/qualityTiers';
import { AoEffect, AoPass } from './gtao';
import { HeatEffect, heatShared } from './heat';
import { installAtmosphere } from './atmosphere';
import { ensureCsm } from './csm';
import { baseFov } from './lens';
import { restoreCulledHolders, updateCulledHolders } from './matrixSkip';
import { EdgeEffect, OpaqueEffect, WATER_ALPHA, setHullsVisible } from './outline';
import { GradeEffect } from './grade';
import { SsrEffect, SsrPass } from './ssr';
import { DynamicResolution } from './dynamicResolution';
import { installShaderLogFilter } from './shaderLog';
import { clamp01 } from '../core/mathUtil';
import { PostChainCache } from './postChainCache';
import { markShared } from './dispose';
import { installShaderPool, singlePass, singlePassTree } from './shaderPool';
/** 4.93A-Fix: Gesichts-Kleinteile von Figuren weiter als so viele Meter von der Kamera werden nicht gezeichnet */
export const FACE_DETAIL_RANGE = 24;

export class WebGLUnavailableError extends Error {}

/** Grundstärke der Sonnenstrahlen */
const GOD_WEIGHT = 0.26;

/**
 * Schutz vor „schwarzen Blöcken": Ein einziger ungültiger Bildpunkt (NaN/Unendlich aus irgendeinem Material) würde
 * vom Mipmap-Weichzeichner des Bloom über große Teile des Bildes verschmiert und als schwarzes Flackern sichtbar.
 * Der Helligkeits-Filter des Bloom verwirft solche Werte deshalb und begrenzt die Helligkeit.
 */
function guardBloom(bloom: BloomEffect) {
  const mat = bloom.luminanceMaterial;
  const read = 'vec4 texel=texture2D(inputBuffer,vUv);';
  if (!mat.fragmentShader.includes(read)) {
    if (import.meta.env.DEV) console.warn('Bloom-Schutz: Shader der Bibliothek hat sich geändert, Schutz nicht aktiv');
    return;
  }
  mat.fragmentShader = mat.fragmentShader.replace(read, read + 'if(!(dot(abs(texel.rgb),vec3(1.0))<1.0e6)){texel=vec4(0.0);}texel.rgb=clamp(texel.rgb,0.0,64.0);');
  mat.needsUpdate = true;
}

export class GameRenderer {
  readonly gl: WebGLRenderer;
  tier: QualityTier = 'mid';
  /** Dynamische Auflösung: senkt das Pixelverhältnis bei zu niedriger Bildrate (nie unter 0,75 ×) */
  readonly dynRes = new DynamicResolution();
  /** Handy/Tablet (setzt das Spiel nach der Geräteerkennung): teure Effekte sparsamer */
  mobile = false;
  config: QualityConfig = QUALITY_TIERS.mid;

  private composer: EffectComposer | null = null;
  /** 4.7E: eine Pipeline je Grafikstufe – Bühnenwechsel hängen nur Szene, Kamera, Lichtquelle und Fokus um (keine neuen Shader) */
  readonly postCache = new PostChainCache<EffectComposer>();
  /** Ersatz-Lichtquelle der Lichtstrahlen für Bühnen ohne Sonne (Strahlen-Gewicht 0) */
  private stageSun: Mesh | null = null;
  private scene: Scene | null = null;
  private camera: Camera | null = null;
  private listeners: ((c: QualityConfig, tier: QualityTier) => void)[] = [];
  private sun: Mesh | null = null;
  private focus: Vector3 | null = null;
  private godRays: GodRaysEffect | null = null;
  private dof: DepthOfFieldEffect | null = null;
  private heat: HeatEffect | null = null;
  private grade: GradeEffect | null = null;
  /** Tiefenunschärfe: weich nachgeführter Fokuspunkt und optionales Ziel (erfasster Gegner) */
  private dofFocus = new Vector3();
  private dofRange = 60;
  dofTarget: Vector3 | null = null;
  /** 4.6I: Schärfe springt sofort auf das Ziel (Kino-Regie der Ultimates: Hand, Welle, Einschlag wechseln in Zehntelsekunden) */
  dofSnap = false;
  private time = 0;

  /**
   * @param antialias Kantenglättung im Bildpuffer: nur für Stufen ohne Nachbearbeitung (Niedrig, Mittel, 4.4C) – mit Nachbearbeitung glättet der
   * Effekt-Puffer (multisampling) und ein geglätteter Bildpuffer kostete nur Speicher (bei 4K über 100 MB). Die Wahl gilt ab dem Start: der
   * Browser legt sie beim Anlegen des Zeichenkontexts fest.
   */
  constructor(private canvas: HTMLCanvasElement, antialias = false) {
    try {
      this.gl = new WebGLRenderer({ canvas, antialias, stencil: false, powerPreference: 'high-performance' });
    } catch {
      throw new WebGLUnavailableError();
    }
    installShaderLogFilter();
    // 4.93A-Fix: gemeinsamer Shader-Pool (ein Durchgang für durchscheinende doppelseitige Materialien, Schatten ohne Instanzfarben)
    installShaderPool();
    // Im veröffentlichten Spiel keine Shader-Prüfung beim ersten Gebrauch eines Programms (getProgramInfoLog wartet auf den Treiber: beim Tausch einer
    // frisch gestreamten Insel bis 13 ms am Stück). In der Entwicklung bleibt sie an.
    this.gl.debug.checkShaderErrors = !!import.meta.env?.DEV;
    // Atmosphärischer Nebel ersetzt den linearen Nebel, bevor der erste Shader übersetzt wird
    installAtmosphere();
    // ACES Filmic mit ausgewogener Belichtung (gilt auch für den Tonemapping-Effekt der Nachbearbeitung)
    this.gl.toneMapping = ACESFilmicToneMapping;
    this.gl.toneMappingExposure = RENDER_LOOK.exposure;
    addEventListener('resize', () => this.resize());
    screen.orientation?.addEventListener?.('change', () => setTimeout(() => this.resize(), 120));
  }

  /** Szene und Kamera setzen (Bühnenwechsel): die Nachbearbeitung wird umgehängt, nicht neu gebaut (4.7E) */
  setView(scene: Scene, camera: Camera) {
    this.scene = scene;
    this.camera = camera;
    this.rebuildComposer();
  }

  /** Wird nach jedem Stufenwechsel aufgerufen (Welt passt Schatten, Sichtweite, Partikel an). */
  onQualityChange(l: (c: QualityConfig, tier: QualityTier) => void) { this.listeners.push(l); }

  /** Sparstufe des Leistungs-Wächters (0 … 3) */
  budget = 0;

  /** Sparstufe wechseln: gleiche Grafikstufe, aber weniger Schatten-, AO- und Vegetationslast */
  setBudget(level: number) {
    if (level === this.budget) return;
    this.budget = level;
    this.applyQuality(this.tier, true);
  }

  applyQuality(tier: QualityTier, keepBudget = false) {
    this.tier = tier;
    if (!keepBudget) this.budget = 0;
    this.config = budgetConfig(QUALITY_TIERS[tier], this.budget);
    const c = this.config;
    const sm = this.gl.shadowMap;
    const enabledBefore = sm.enabled;
    sm.enabled = c.shadows.enabled;
    // Seit three r186 gibt es nur noch PCFShadowMap; die Weichheit steuert light.shadow.radius (siehe Welt).
    sm.type = PCFShadowMap;
    // Shader müssen neu übersetzt werden, wenn sich Schatten an- oder ausschalten
    if (enabledBefore !== sm.enabled && this.scene) {
      this.scene.traverse((o: any) => {
        const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
        for (const m of mats) m.needsUpdate = true;
      });
    }
    this.rebuildComposer();
    this.dynRes.reset(this.basePixelRatio());
    this.resize();
    for (const l of this.listeners) l(c, tier);
  }

  /** Lichtquelle für Sonnenstrahlen und Fokuspunkt für Tiefenunschärfe – 4.7E: nur umhängen (keine neue Pipeline, keine neuen Shader) */
  setEffectSources(sun: Mesh | null, focus: Vector3 | null) {
    this.sun = sun;
    this.focus = focus;
    if (this.godRays) this.godRays.lightSource = sun ?? this.stageSunMesh();
    if (focus) this.dofFocus.copy(focus);
  }

  /** Ersatz-Lichtquelle (Bühnen ohne Sonne): klein, weit unter dem Meer; die Strahlen haben dort das Gewicht 0 */
  private stageSunMesh(): Mesh {
    if (!this.stageSun) {
      this.stageSun = new Mesh(markShared(new SphereGeometry(1, 6, 4)), markShared(new MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false })));
      this.stageSun.position.set(0, -5000, 0);
      this.stageSun.name = 'buehnen-sonne';
    }
    return this.stageSun;
  }

  /**
   * Bild-Pipeline. Der Kern ist auf jeder Stufe derselbe und besteht nur aus Standard-Durchgängen:
   *
   *   RenderPass (Szene, HDR)  →  Bloom (Mipmap-Weichzeichner im Unreal-Stil, hohe Schwelle)  →  ACES-Filmic-Tonemapping
   *
   * Auf Hoch/Maximal/Ultra kommen davor zwei Hilfsbilder in reduzierter Auflösung (Umgebungsverdeckung, Spiegelungen)
   * und die Tiefenunschärfe dazu. Alles Übrige (Konturen, Farbkorrektur, Vignette, Hitzeflimmern) rechnet im selben
   * Abschluss-Durchgang wie Bloom und Tonemapping mit – es gibt keine weiteren Vollbild-Durchgänge.
   * Alle eigenen Shader folgen den Regeln in depthGlsl.ts (feste Schleifen, keine Ableitungen in Schleifen).
   */
  private rebuildComposer() {
    const c = this.config;
    // Niedrig/Mittel: Konturen als Inverted Hull, Hoch/Maximal: Kantenerkennung als Post-Effekt
    setHullsVisible(!c.post.outlines);
    // Wasser-Markierung im Alpha nur mit Post-Effekten, die das Bild am Ende wieder undurchsichtig machen
    WATER_ALPHA.value = 1;
    const samples = Math.min(c.multisampling, this.gl.capabilities.maxSamples ?? 0);
    const ready = c.post.enabled && !!this.scene && !!this.camera;
    if (ready) WATER_ALPHA.value = 0;
    // 4.7E: eine Pipeline je Grafikstufe; ein Bühnenwechsel hängt nur Szene, Kamera, Lichtquelle und Fokus um
    this.composer = this.postCache.use(
      { enabled: ready, tier: this.tier, budget: this.budget, mobile: this.mobile, samples },
      () => this.buildComposer(samples),
      (comp) => this.retargetComposer(comp),
      (comp) => { comp.dispose(); this.heat = null; this.godRays = null; this.dof = null; this.grade = null; this.bloom = null; },
    );
  }

  /** Bestehende Pipeline auf die aktuelle Szene und Kamera umhängen (alle Durchgänge und Effekte; die Programme bleiben dieselben) */
  private retargetComposer(comp: EffectComposer) {
    if (!this.scene || !this.camera) return;
    comp.setMainScene(this.scene);
    comp.setMainCamera(this.camera);
    if (this.godRays) this.godRays.lightSource = this.sun ?? this.stageSunMesh();
    if (this.focus) this.dofFocus.copy(this.focus);
  }

  /** Neue Pipeline (nur beim Wechsel der Grafikstufe oder Sparstufe) */
  private buildComposer(samples: number): EffectComposer {
    const c = this.config;
    this.heat = null;
    this.godRays = null;
    this.dof = null;
    this.grade = null;
    this.bloom = null;
    const cam = this.camera as PerspectiveCamera;
    const composer = new EffectComposer(this.gl, { frameBufferType: HalfFloatType, multisampling: samples });

    // 1. Szene
    composer.addPass(new RenderPass(this.scene!, cam));

    // 2. Hilfsbilder in reduzierter Auflösung (lesen Tiefe und Wasser-Markierung, verändern das Bild selbst nicht)
    const aoBase = c.post.ambientOcclusion;
    const aoCfg = aoBase && this.mobile
      ? { ...aoBase, dirs: Math.min(aoBase.dirs, MOBILE_AO_LIMIT.dirs), steps: Math.min(aoBase.steps, MOBILE_AO_LIMIT.steps), scale: Math.min(aoBase.scale, MOBILE_AO_LIMIT.scale) }
      : aoBase;
    const aoPass = aoCfg ? new AoPass(cam, aoCfg) : null;
    if (aoPass) composer.addPass(aoPass);
    // Bildschirm-Spiegelungen (am Handy zu teuer)
    const ssrPass = c.post.ssr && !this.mobile ? new SsrPass(cam, c.post.ssr) : null;
    if (ssrPass) composer.addPass(ssrPass);

    // 3. Tiefenunschärfe (braucht als Weichzeichner einen eigenen Durchgang); 4.7E: unabhängig vom Fokus der Bühne (sonst eine zweite Pipeline je Bühne)
    if (c.post.depthOfField && !(this.mobile && this.tier === 'high')) {
      // Nur der ferne Hintergrund wird weich: Vordergrund und alles bis zur Figur bleiben scharf.
      // (Vorher wurde in beide Richtungen unscharf gezeichnet, mit festem Bereich von 40 m – das traf Wellen,
      // Schiffsteile und Rauch vor der Figur.)
      const dof = new DepthOfFieldEffect(cam, { focusDistance: 25, focusRange: 120, bokehScale: 1.3, resolutionScale: c.detail > 1.4 ? 1 : 0.5 });
      // Fokus gleitet weich zum Ziel (Spielfigur oder erfasster Gegner)
      if (this.focus) this.dofFocus.copy(this.focus);
      dof.target = this.dofFocus;
      const coc = dof.cocMaterial;
      coc.fragmentShader = coc.fragmentShader.replace('magnitude*vec2(step(signedDistance,0.0),step(0.0,signedDistance))', 'magnitude*vec2(0.0,step(0.0,signedDistance))');
      coc.needsUpdate = true;
      this.dof = dof;
      composer.addPass(new EffectPass(cam, dof));
    }

    // 4. Abschluss: ein einziger Durchgang für alles Übrige
    const effects: Effect[] = [];
    // Hitzeflimmern verschiebt nur die Leseposition dieses Durchgangs (früher ein eigener Vollbild-Durchgang am Ende)
    if (c.post.heat) {
      this.heat = new HeatEffect();
      effects.push(this.heat);
    }
    if (aoPass && aoCfg) effects.push(new AoEffect(aoPass, aoCfg.intensity));
    if (ssrPass) effects.push(new SsrEffect(ssrPass));
    if (c.post.godRays) {
      // Lichtstreuung (Crepuscular Rays): Strahlen entstehen nur, wo die Sonne zwischen Kronen, Masten und Häusern hindurchscheint;
      // 4.7E: auch auf Bühnen ohne Sonne im selben Abschluss-Durchgang (Ersatz-Lichtquelle, Gewicht 0) – derselbe Shader auf jeder Bühne
      this.godRays = new GodRaysEffect(cam, this.sun ?? this.stageSunMesh(), { density: 0.96, decay: 0.935, weight: GOD_WEIGHT, exposure: 0.5, samples: c.detail > 1.4 ? 120 : c.detail > 1 ? 90 : 60, clampMax: 1, resolutionScale: 0.5, blur: true });
      effects.push(this.godRays);
    }
    if (c.post.bloom) {
      // Bloom im Stil von Unreal (Mipmap-Weichzeichnen) mit hoher Schwelle: nur echte Lichtquellen und Magie leuchten
      const b = RENDER_LOOK.bloom;
      const bloom = new BloomEffect({ intensity: b.intensity, luminanceThreshold: b.threshold, luminanceSmoothing: b.smoothing, mipmapBlur: true, radius: b.radius });
      guardBloom(bloom);
      bloom.intensity = b.intensity * this.bloomK;
      this.bloom = bloom;
      effects.push(bloom);
    }
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
    if (c.post.outlines) effects.push(new EdgeEffect({ thickness: Math.max(1, this.pixelRatio()), fadeFar: 320 }));
    if (c.post.colorGrading) {
      // ernster, düsterer Anime-Look: kühle Schatten, warme Lichter, ruhigere Farben, dezente Vignette
      this.grade = new GradeEffect();
      effects.push(this.grade);
      effects.push(new VignetteEffect(RENDER_LOOK.vignette));
    }
    // Immer zuletzt: fertiges Bild undurchsichtig (sonst schwarze Flächen auf Samsung-Handys)
    effects.push(new OpaqueEffect());
    composer.addPass(new EffectPass(cam, ...effects));
    return composer;
  }

  /** Pixelverhältnis inklusive dynamischer Auflösung (Untergrenze 0,75 bzw. das der Stufe, falls kleiner) */
  pixelRatio(): number {
    const base = this.basePixelRatio();
    return Math.max(Math.min(base, DynamicResolution.FLOOR), base * this.dynRes.scale);
  }

  /** Dynamische Auflösung zurück auf 100 % (Einstellung ausgeschaltet) */
  resetDynamicResolution() {
    if (this.dynRes.scale === 1) return;
    this.dynRes.reset(this.basePixelRatio());
    this.resize();
  }

  /**
   * 4.6J: Einstellung „Auflösung / Bildschärfe“ – unabhängig von der Grafikstufe (render/resolution.ts). Ändern über `setResolution`, das die
   * Zeichenfläche sofort neu anlegt.
   */
  resolution: ResolutionMode = 'auto';

  setResolution(mode: ResolutionMode) {
    if (mode === this.resolution) return;
    this.resolution = mode;
    this.dynRes.reset(this.basePixelRatio());
    this.resize();
  }

  /** Pixelverhältnis aus der Auflösungs-Einstellung (4.6J: die Grafikstufe hat keinen Einfluss mehr), höchstens 4K-Pixel */
  basePixelRatio(): number {
    return renderPixelRatio(this.resolution, innerWidth, innerHeight, window.devicePixelRatio || 1);
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.gl.setPixelRatio(this.pixelRatio());
    this.gl.setSize(w, h, false);
    this.composer?.setSize(w, h, false);
    const cam = this.camera as any;
    if (cam?.isPerspectiveCamera) {
      cam.aspect = w / h;
      // Im Hochformat etwas weiter, damit das Schiff ins Bild passt
      cam.fov = baseFov(w, h);
      cam.updateProjectionMatrix();
    }
  }

  /** Tatsächliche Renderauflösung (für die Anzeige im Menü) */
  drawSize(): { w: number; h: number } {
    return { w: this.canvas.width, h: this.canvas.height };
  }

  private maskT = 0;
  /**
   * Transparente Effekte (Gischt, Funken, Ringe) dürfen den Alpha-Kanal nicht verändern:
   * Alpha 0 markiert Wasser, sonst zeichnen Konturen und Umgebungsverdeckung dunkle Höfe um jeden Schaum.
   */
  /**
   * Schatten-Detailstufe: kleine Dinge (Figuren, Kisten, Blumen) werfen nur in der Nähe Schatten –
   * weiter weg ist der Schatten ohnehin kaum sichtbar, kostet aber in jeder Kaskade einen Zeichenaufruf.
   * Unbeleuchtete Leucht-Materialien (Laternen, Effekte) werfen nie Schatten.
   */
  private shadowLod(m: Mesh, cam: Vector3, range: number) {
    const ud = m.userData as { skCast?: boolean; skR?: number; faceDetail?: boolean };
    // 4.93A-Fix: Gesichts-Kleinteile (Augen, Brauen, Wimpern, Mund) ferner Figuren ausblenden – auf über 24 m nur wenige Pixel, aber je
    // Teil ein Zeichenaufruf (gemessen: 10 Teile × 11 Figuren in der Weitwinkel-Einstellung des Himmelssturzes). Lage über den Elternknoten:
    // ein verborgenes Netz führt seine eigene Weltmatrix nicht nach (matrixSkip).
    if (ud.faceDetail && m.parent) {
      const pe = m.parent.matrixWorld.elements;
      const fx = pe[12] - cam.x, fy = pe[13] - cam.y, fz = pe[14] - cam.z;
      const near = fx * fx + fy * fy + fz * fz < FACE_DETAIL_RANGE * FACE_DETAIL_RANGE;
      if (m.visible !== near) m.visible = near;
    }
    if (ud.skCast === undefined) {
      const mat = m.material as Material & { isMeshBasicMaterial?: boolean };
      ud.skCast = m.castShadow && !(mat && !Array.isArray(mat) && mat.isMeshBasicMaterial);
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const e = m.matrixWorld.elements;
      const sc = Math.sqrt(Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
      ud.skR = (m.geometry.boundingSphere?.radius ?? 0) * sc;
    }
    if (!ud.skCast) { if (m.castShadow) m.castShadow = false; return; }
    const r = ud.skR ?? 0;
    if (r >= 1.6 || range <= 0) { if (!m.castShadow) m.castShadow = true; return; }
    const e = m.matrixWorld.elements;
    const dx = e[12] - cam.x, dy = e[13] - cam.y, dz = e[14] - cam.z;
    const near = dx * dx + dy * dy + dz * dz < (range + r) * (range + r);
    if (m.castShadow !== near) m.castShadow = near;
  }

  private keepWaterMask(scene: Scene) {
    const cam = this.camera?.position;
    const range = this.config.shadows.smallRange;
    scene.traverse((o) => {
      if ((o as Mesh).isMesh && cam) this.shadowLod(o as Mesh, cam, range);
      const m = (o as Mesh).material as Material | Material[] | undefined;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        // Sicherheitsnetz: neu hinzugekommene beleuchtete Materialien zählen die Schatten-Kaskaden als ein Licht
        if (ensureCsm(mat)) mat.needsUpdate = true;
        // Durchscheinende Gesichtsteile (Wimpern, Augen, Glanz) sind flache Karten ohne Tiefenschreiben: three.js zeichnete sie in zwei Durchgängen
        // (Rück-, dann Vorderseite) und stieß dabei je Teil, Durchgang und Bild die Programmsuche an (needsUpdate); ein Durchgang sieht gleich aus
        if (mat.transparent && !mat.depthWrite && mat.side === DoubleSide && (o as SkinnedMesh).isSkinnedMesh) mat.forceSinglePass = true;
        // 4.93A-Fix: dasselbe für alle durchscheinenden doppelseitigen Materialien (Segel beim Überblenden, Bühnen, Effekte) – ein Programm statt zwei
        if (mat.transparent && mat.side === DoubleSide && !mat.forceSinglePass) singlePass(mat);
        if (!mat.transparent || mat.userData.maskKept) continue;
        mat.userData.maskKept = true;
        const additive = mat.blending === AdditiveBlending;
        if (mat.blending !== NormalBlending && !additive) continue;
        mat.blending = CustomBlending;
        mat.blendSrc = SrcAlphaFactor;
        mat.blendDst = additive ? OneFactor : OneMinusSrcAlphaFactor;
        mat.blendSrcAlpha = ZeroFactor;
        mat.blendDstAlpha = OneFactor;
        mat.needsUpdate = true;
      }
    });
  }

  /** 4.6J: Bloom-Effekt (nur mit Nachbearbeitung) und sein Faktor (Akt-2-Bildregelung der Ultimates) */
  private bloom: BloomEffect | null = null;
  private bloomK = 1;
  /** Bloom-Stärke relativ zum Grundwert (`RENDER_LOOK.bloom.intensity`); nur ein Uniform, kein neues Programm */
  setBloomK(k: number) {
    if (k === this.bloomK) return;
    this.bloomK = k;
    if (this.bloom) this.bloom.intensity = RENDER_LOOK.bloom.intensity * k;
  }

  /** Belichtung relativ zum Grundwert (Tagesphase, 4.4C): wirkt in beiden Wegen, mit und ohne Nachbearbeitung */
  setExposure(k: number) {
    this.gl.toneMappingExposure = RENDER_LOOK.exposure * k;
  }

  /** Stimmung für die Farbkorrektur: Nacht (Mondlicht-Blau) und goldene Stunde (warme Lichter), je 0 … 1 */
  setMood(night: number, gold: number) {
    const u = this.grade?.uniforms;
    if (!u) return;
    u.get('uNight')!.value = night;
    u.get('uGold')!.value = gold;
  }

  render(dt: number) {
    if (!this.scene || !this.camera) return;
    // Sonnenstrahlen nur bei höherer Sonne: tief stehend werfen Schiffe sonst riesige Streifen übers Meer
    if (this.godRays) {
      let k = 0;
      if (this.sun) {
        const cp = this.camera.position, sp = this.sun.position;
        const elev = (sp.y - cp.y) / (Math.hypot(sp.x - cp.x, sp.y - cp.y, sp.z - cp.z) || 1);
        // ab etwa 6° Sonnenhöhe einblenden (auch Abendlicht), sehr tief wären es Streifen übers ganze Meer
        k = clamp01((elev - 0.1) / 0.25);
      }
      // Bühnen ohne Sonne (Face-Off, Editor, Showcase): Strahlen aus, ohne den Durchgang zu wechseln
      this.godRays.godRaysMaterial.uniforms.weight.value = GOD_WEIGHT * k;
    }
    // Schärfebereich wächst mit dem Kameraabstand: zu Fuß ist die Stadt dahinter leicht weich, auf See erst der Horizont
    if (this.dof && this.focus) {
      // Ziel: erfasster Gegner (Lock-on) oder die Spielfigur; Fokus und Schärfebereich gleiten weich nach
      const want = this.dofTarget ?? this.focus;
      const k = this.dofSnap ? 1 : Math.min(1, dt * 6);
      this.dofFocus.lerp(want, k);
      const d = this.camera.position.distanceTo(this.dofFocus);
      // Nahaufnahme (Kamera nah an der Figur, z. B. zu Fuß oder beim Lock-on): Hintergrund deutlich weicher;
      // weit weg (auf See): nur der Horizont wird weich
      const close = clamp01((14 - d) / 10);
      const range = MathUtils.lerp(Math.max(70, d * 7), Math.max(11, d * 3.2), Math.max(close * 0.8, this.dofTarget ? 0.6 : 0));
      this.dofRange += (range - this.dofRange) * k;
      this.dof.cocMaterial.focusRange = this.dofRange;
      this.dof.bokehScale = MathUtils.lerp(0.9, 1.35, close); // dezent: Tiefenschärfe war zu stark, die Stadt hinter der Figur verschwamm
    }
    this.time += dt;
    heatShared.update(dt);
    this.heat?.updateSources(this.camera, this.time);
    this.maskT -= dt;
    if (this.maskT <= 0) { this.maskT = 0.25; this.keepWaterMask(this.scene); }
    // Figuren außerhalb des Bilds tragen veraltete Knochen und werden für dieses Bild gar nicht gezeichnet (siehe matrixSkip.ts)
    updateCulledHolders(this.camera);
    try {
      if (this.composer) this.composer.render(dt);
      else {
        // Ohne Nachbearbeitung selbst löschen (der Composer schaltet autoClear ab – sonst bleiben alte Bilder stehen)
        this.gl.autoClear = true;
        this.gl.render(this.scene, this.camera);
      }
    } finally {
      restoreCulledHolders();
    }
    this.pinPrograms();
  }

  /**
   * Neues Objekt vor seinem ersten Auftritt vorbereiten: seine Shader-Programme werden mit den Lichtern der Szene parallel übersetzt
   * (compileAsync). Ohne das übersetzt der erste Bildaufbau, in dem die Kamera es zeigt, alle neuen Programme am Stück (starker Ruckler beim
   * Schwenk zu frisch erschienenen Gegnern).
   */
  warmObject(o: Object3D) {
    void this.warmObjectAsync(o);
  }

  /**
   * Eine Textur jetzt auf die Grafikkarte laden, falls sie es noch nicht ist (true = hochgeladen). Neue Schiffe laden ihre gemalten Segel und Rümpfe
   * (bis 4096², 35 – 200 ms je Stück) so Bild für Bild hoch, statt alles im ersten Bild, in dem sie erscheinen.
   */
  uploadTexture(t: Texture): boolean {
    if (!t.image || this.textureReady(t)) return false;
    this.gl.initTexture(t);
    return true;
  }

  /** Liegt die Textur in ihrer jetzigen Fassung schon auf der Grafikkarte? */
  textureReady(t: Texture): boolean {
    return (this.gl.properties.get(t) as { __version?: number }).__version === t.version;
  }

  /** Wie `warmObject`, mit einem Versprechen, das erfüllt ist, sobald alle Programme bereitstehen (Streaming: der Tausch einer Insel wartet darauf) */
  warmObjectAsync(o: Object3D): Promise<void> {
    if (!this.scene || !this.camera) return Promise.resolve();
    singlePassTree(o);
    const rt = (this.composer as unknown as { inputBuffer?: WebGLRenderTarget } | null)?.inputBuffer ?? null;
    const prev = this.gl.getRenderTarget();
    try {
      if (rt) this.gl.setRenderTarget(rt);
      return this.gl.compileAsync(o, this.camera, this.scene).then(() => {}, () => {});
    } finally { this.gl.setRenderTarget(prev); }
  }

  /**
   * Programme der Szene parallel vorübersetzen (compileAsync), und zwar mit dem Zielpuffer der Nachbearbeitung als Ziel:
   * ein Programm hängt vom Farbraum des Ziels ab. Ohne diesen Puffer übersetzte compileAsync für den Bildschirm, und das erste echte
   * Bild musste alles noch einmal übersetzen (am Stück, mehrere Sekunden bis über eine Viertelminute beim allerersten Start).
   */
  async precompile(scene: Scene, camera: Camera) {
    singlePassTree(scene);
    const prev = this.gl.getRenderTarget();
    const rt = (this.composer as unknown as { inputBuffer?: WebGLRenderTarget } | null)?.inputBuffer ?? null;
    try {
      if (rt) this.gl.setRenderTarget(rt);
      await this.gl.compileAsync(scene, camera);
      // Auch die Vollbild-Durchgänge (Bloom, Tiefenunschärfe, Umgebungsverdeckung, Spiegelungen, Farbkorrektur …): jeder hat eigene Szene
      // und Kamera mit einem Vollbild-Netz; sie übersetzen sonst erst beim ersten Bild und zwar nacheinander
      const passes = (this.composer as unknown as { passes?: { scene?: Scene; camera?: Camera }[] } | null)?.passes ?? [];
      for (const p of passes) {
        if (!p.scene || !p.camera || p.scene === scene) continue;
        try { await this.gl.compileAsync(p.scene, p.camera); } catch { /* wird beim ersten Bild übersetzt */ }
      }
    } catch {
      try { this.gl.compile(scene, camera); } catch { /* wird beim ersten Bild übersetzt */ }
    } finally {
      this.gl.setRenderTarget(prev);
    }
  }

  /**
   * Übersetzte Shader-Programme dauerhaft behalten. three.js gibt ein Programm frei, sobald kein Material es mehr nutzt
   * (zum Beispiel wenn der letzte Gegner einer Art verschwindet) und übersetzt es beim nächsten Auftauchen neu – das kostete
   * je Programm 50 bis 150 ms Stillstand beim Spawn von Gegnern und Schiffen. Ein zusätzlicher Verweis hält es am Leben
   * (rund 300 Programme, das ist wenig Speicher).
   */
  private pinPrograms() {
    const list = this.gl.info.programs as unknown as { usedTimes: number; pinned?: boolean }[] | null;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.pinned) { p.pinned = true; p.usedTimes++; }
    }
  }
}
