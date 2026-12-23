import { renderPixelRatio, type ResolutionMode } from './resolution';
import { installMorphDataRelease } from './morphMemory';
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
import { PIPELINE, QUALITY_TIERS, RENDER_LOOK, mobileDprCap, type QualityConfig, type QualityTier } from '../data/qualityTiers';
import { AoEffect, AoPass } from './gtao';
import { HeatEffect, heatShared } from './heat';
import { installAtmosphere } from './atmosphere';
import { ensureCsm } from './csm';
import { baseFov } from './lens';
import { hideHoldersForMirror, restoreCulledHolders, restoreMirrorHolders, updateCulledHolders } from './matrixSkip';
import { NO_MIRROR_LAYER, PlanarReflection, planarShared } from './planarReflection';
import { OpaqueEffect, WATER_ALPHA } from './outline';
import { GradeEffect } from './grade';
import { SsrEffect, SsrPass } from './ssr';
import { DynamicResolution } from './dynamicResolution';
import { installShaderLogFilter } from './shaderLog';
import { clamp01 } from '../core/mathUtil';
import { patchPortraitDof, PORTRAIT_DOF, portraitBlend } from './portraitDof';
import { PostChainCache } from './postChainCache';
import { installShadowMapScrub, markShared } from './dispose';
import { installShaderPool, singlePass, singlePassTree } from './shaderPool';
import { shadowBand } from './lodBand';
/** 4.93A-Fix: Gesichts-Kleinteile von Figuren weiter als so viele Meter von der Kamera werden nicht gezeichnet */
export const FACE_DETAIL_RANGE = 24;

export class WebGLUnavailableError extends Error {}

/** 4.94A: Netze mit kleinerer Hüllkugel (Meter) spiegeln sich nicht im Meer */
export const MIRROR_MIN_R = 2.4;

/** Grundstärke der Sonnenstrahlen */
const GOD_WEIGHT = 0.26;
const _talk = new Vector3();

/** `uGodRayAlpha`: gemeinsame Stärke aller Sonnenstrahlen (Bildraum-Streuung und Lichtkegel); die Welt setzt sie je Bild aus Sonnenstand und Wetter */
/** `low` (6.0): Strahlen im Bildraum auch bei tiefer Sonne, nur für die Morgenrot-Szene des Startbildschirms (im Spiel 0: dort lägen Streifen übers Meer) */
export const godRayShared = { uGodRayAlpha: { value: 1 }, low: 0 };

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
  tier: QualityTier = 'high';
  /** Dynamische Auflösung: senkt das Pixelverhältnis bei zu niedriger Bildrate (nie unter 0,75 ×) */
  readonly dynRes = new DynamicResolution();
  /** Handy/Tablet (setzt das Spiel nach der Geräteerkennung): teure Effekte sparsamer */
  mobile = false;
  config: QualityConfig = QUALITY_TIERS.high;
  /** Arbeitsspeicher des Geräts in GB (setzt das Spiel; bestimmt den Pixel-Deckel der Stufe „Mobil Querformat“) */
  memoryGb: number | null = null;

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
  // 4.94A: Bausteine der EINEN Pipeline – die Stufe stellt an ihnen nur Größen, Stärken und an/aus (kein Neubau, kein neues Programm)
  private aoPass: AoPass | null = null;
  private aoEffect: AoEffect | null = null;
  private ssrPass: SsrPass | null = null;
  private ssrEffect: SsrEffect | null = null;
  private dofPass: EffectPass | null = null;
  /** Planar-Spiegelung des Meeres (Kino Ultra): nur in der Szene der Seewelt (`setPlanarScene`) */
  private planar: PlanarReflection | null = null;
  private planarScene: Scene | null = null;
  /** Anteil der Planar-Spiegelung 0 … 1 (weich ein- und ausgeblendet) */
  private planarK = 0;
  /** Tiefenunschärfe: weich nachgeführter Fokuspunkt und optionales Ziel (erfasster Gegner) */
  private dofFocus = new Vector3();
  private dofRange = 60;
  dofTarget: Vector3 | null = null;
  /** 4.6I: Schärfe springt sofort auf das Ziel (Kino-Regie der Ultimates: Hand, Welle, Einschlag wechseln in Zehntelsekunden) */
  dofSnap = false;
  /** 6.0: Gespräch – enger Schärfebereich um das Gesicht, sanft weicher Hintergrund (0 … 1) */
  dofPortrait = 0;
  readonly portrait = PORTRAIT_DOF;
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
    // 4.9.8b-MemOpt: Morph-Texturen geben ihre CPU-Kopie nach dem Hochladen ab (−264 MB JS-Heap im Hafen)
    installMorphDataRelease();
    // 4.93A-Fix: gemeinsamer Shader-Pool (ein Durchgang für durchscheinende doppelseitige Materialien, Schatten ohne Instanzfarben)
    installShaderPool();
    // 4.9.8c-6 Leck-Sweep: kein Schattenwerfer hält eine freigegebene Farbtextur im Uniform des Tiefen-Materials fest
    installShadowMapScrub();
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
    // 4.9.5b: Zeichenpuffer und Kamera folgen der tatsächlichen Canvas-Größe (keine CSS-Streckung, auch wenn sich nur das Element ändert)
    if (typeof ResizeObserver === 'function') {
      let lw = 0, lh = 0;
      new ResizeObserver(() => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (w > 0 && h > 0 && (w !== lw || h !== lh)) { lw = w; lh = h; this.resize(); }
      }).observe(canvas);
    }
  }

  /** 4.9.5b: CSS-Größe der Zeichenfläche (Fallback: Fenster) – Grundlage für Puffergröße und Seitenverhältnis aller Kameras */
  viewWidth(): number { return this.canvas.clientWidth || innerWidth; }
  viewHeight(): number { return this.canvas.clientHeight || innerHeight; }
  viewAspect(): number { return this.viewWidth() / Math.max(1, this.viewHeight()); }

  /** Szene und Kamera setzen (Bühnenwechsel): die Nachbearbeitung wird umgehängt, nicht neu gebaut (4.7E) */
  setView(scene: Scene, camera: Camera) {
    this.scene = scene;
    this.camera = camera;
    // 4.94A: Spielkameras sehen auch die Ebene der Dinge, die im Spiegelbild des Meeres fehlen (Meer, Himmel, Regen, Gischt, Gras)
    camera.layers.enable(NO_MIRROR_LAYER);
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

  /**
   * Grafikstufe anwenden. 4.94A: alle drei Stufen teilen dieselbe Shader-Fassung (`PIPELINE`) – ein Wechsel stellt nur Uniforms,
   * Pixelverhältnis und Puffergrößen um. Kein `needsUpdate` an Materialien, keine neue Pipeline, kein neues Programm.
   */
  applyQuality(tier: QualityTier, keepBudget = false) {
    this.tier = tier;
    if (!keepBudget) this.budget = 0;
    this.config = budgetConfig(QUALITY_TIERS[tier], this.budget);
    const c = this.config;
    const sm = this.gl.shadowMap;
    // Schatten sind auf jeder Stufe an (seit three r186 gibt es nur noch PCFShadowMap; die Weichheit steuert light.shadow.radius, siehe Welt)
    sm.enabled = true;
    sm.type = PCFShadowMap;
    this.rebuildComposer();
    this.configureComposer();
    this.dynRes.reset(this.basePixelRatio());
    this.resize();
    for (const l of this.listeners) l(c, tier);
  }

  /** Szene mit Meer anmelden: nur dort läuft die Planar-Spiegelung (Bühnen wie Editor und Face-Off haben kein Meer) */
  setPlanarScene(scene: Scene | null, level = 0) {
    this.planarScene = scene;
    this.planarLevel = level;
    if (this.planar) this.planar.level = level;
  }
  private planarLevel = 0;
  /**
   * Darf der Spiegel-Durchgang laufen? Er zeichnet keine Schatten neu und braucht darum fertige Schattenkarten: im allerersten Bild und im Bild
   * nach einer geänderten Kartengröße gibt es sie noch nicht (ein Schatten-Sampler ohne Tiefenkarte ist ein WebGL-Fehler). Setzt das Spiel.
   */
  planarGate: (() => boolean) | null = null;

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
    // Wasser-Markierung im Alpha nur mit Post-Effekten, die das Bild am Ende wieder undurchsichtig machen
    WATER_ALPHA.value = 1;
    const ready = !!this.scene && !!this.camera;
    if (ready) WATER_ALPHA.value = 0;
    // 4.94A: EINE Pipeline für alle Stufen und Sparstufen (fester Schlüssel); ein Bühnenwechsel hängt nur Szene, Kamera, Lichtquelle und Fokus um
    this.composer = this.postCache.use(
      { enabled: ready, tier: 'pipeline', budget: 0, mobile: false, samples: 0 },
      () => this.buildComposer(),
      (comp) => this.retargetComposer(comp),
      (comp) => { comp.dispose(); this.heat = null; this.godRays = null; this.dof = null; this.grade = null; this.bloom = null; this.aoPass = null; this.aoEffect = null; this.ssrPass = null; this.ssrEffect = null; this.dofPass = null; },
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

  /**
   * Die Pipeline (entsteht genau einmal). Welche Durchgänge und Effekte es gibt und wie ihre Programme aussehen, hängt an keiner Stufe mehr:
   * Schleifenlängen kommen aus `PIPELINE`, alles Übrige stellt `configureComposer` als Größe, Stärke oder an/aus ein.
   */
  private buildComposer(): EffectComposer {
    const cam = this.camera as PerspectiveCamera;
    const samples = Math.min(this.config.multisampling, this.gl.capabilities.maxSamples ?? 0);
    const composer = new EffectComposer(this.gl, { frameBufferType: HalfFloatType, multisampling: samples });

    // 1. Szene
    composer.addPass(new RenderPass(this.scene!, cam));

    // 2. Hilfsbilder in reduzierter Auflösung (lesen Tiefe und Wasser-Markierung, verändern das Bild selbst nicht)
    this.aoPass = new AoPass(cam);
    composer.addPass(this.aoPass);
    this.ssrPass = new SsrPass(cam);
    composer.addPass(this.ssrPass);

    // 3. Tiefenunschärfe (braucht als Weichzeichner einen eigenen Durchgang)
    {
      // Nur der ferne Hintergrund wird weich: Vordergrund und alles bis zur Figur bleiben scharf (6.0: im Gespräch auch die Schulter vorn, `portraitDof.ts`).
      const dof = new DepthOfFieldEffect(cam, { focusDistance: 25, focusRange: 120, bokehScale: 1.3, resolutionScale: 0.5 });
      // Fokus gleitet weich zum Ziel (Spielfigur oder erfasster Gegner)
      if (this.focus) this.dofFocus.copy(this.focus);
      dof.target = this.dofFocus;
      patchPortraitDof(dof);
      this.dof = dof;
      this.dofPass = new EffectPass(cam, dof);
      composer.addPass(this.dofPass);
    }

    // 4. Abschluss: ein einziger Durchgang für alles Übrige
    const effects: Effect[] = [];
    // Hitzeflimmern verschiebt nur die Leseposition dieses Durchgangs
    this.heat = new HeatEffect();
    effects.push(this.heat);
    this.aoEffect = new AoEffect(this.aoPass, 0);
    effects.push(this.aoEffect);
    this.ssrEffect = new SsrEffect(this.ssrPass);
    effects.push(this.ssrEffect);
    // Lichtstreuung (Crepuscular Rays): Strahlen entstehen nur, wo die Sonne zwischen Kronen, Masten und Häusern hindurchscheint;
    // auch auf Bühnen ohne Sonne im selben Abschluss-Durchgang (Ersatz-Lichtquelle, Gewicht 0) – derselbe Shader auf jeder Bühne
    this.godRays = new GodRaysEffect(cam, this.sun ?? this.stageSunMesh(), { density: 0.96, decay: 0.935, weight: GOD_WEIGHT, exposure: 0.5, samples: PIPELINE.godRaySamples, clampMax: 1, resolutionScale: 0.5, blur: true });
    effects.push(this.godRays);
    {
      // Selektiver HDR-Bloom (Mipmap-Weichzeichnen) mit hoher Schwelle: nur echte Lichtquellen und Magie leuchten
      const b = RENDER_LOOK.bloom;
      const bloom = new BloomEffect({ intensity: b.intensity, luminanceThreshold: b.threshold, luminanceSmoothing: b.smoothing, mipmapBlur: true, radius: b.radius });
      guardBloom(bloom);
      bloom.intensity = b.intensity * this.bloomK;
      this.bloom = bloom;
      effects.push(bloom);
    }
    effects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
    // ernster, düsterer Anime-Look: kühle Schatten, warme Lichter, ruhigere Farben, dezente Vignette
    this.grade = new GradeEffect();
    effects.push(this.grade);
    effects.push(new VignetteEffect(RENDER_LOOK.vignette));
    // Immer zuletzt: fertiges Bild undurchsichtig (sonst schwarze Flächen auf Samsung-Handys)
    effects.push(new OpaqueEffect());
    composer.addPass(new EffectPass(cam, ...effects));
    return composer;
  }

  /**
   * Stufe und Sparstufe an der bestehenden Pipeline einstellen: Kantenglättung und Größe der Hilfsbilder (Puffer), Stärken (Uniforms) und
   * welche Hilfsdurchgänge laufen. Kein Programm ändert sich. Danach `resize` (setzt die Puffergrößen).
   */
  private configureComposer() {
    const comp = this.composer;
    if (!comp) return;
    const c = this.config;
    const samples = Math.min(c.multisampling, this.gl.capabilities.maxSamples ?? 0);
    if (comp.multisampling !== samples) comp.multisampling = samples;
    const ao = c.post.ambientOcclusion;
    this.aoPass?.configure(ao);
    this.aoEffect?.setBase(ao ? ao.intensity : 0);
    const ssr = c.post.ssr ?? null;
    this.ssrPass?.configure(ssr);
    this.ssrEffect?.setStrength(ssr ? 1 : 0);
    if (this.dofPass) this.dofPass.enabled = c.post.depthOfField;
    if (this.dof) this.dof.resolution.scale = c.detail > 1.4 ? 1 : 0.5;
    // Sonnenstrahlen im Bildraum: Stärke über `fx.godRays` (siehe render), Hilfsbild auf Mobil kleiner
    if (this.godRays) this.godRays.resolution.scale = c.fx.tier <= 0 ? 0.35 : 0.5;
    // Planar-Spiegelung: Puffer nur auf Stufen, die sie nutzen
    if (c.planar > 0) {
      // jedes zweite Bild neu (die Bildkoordinaten bleiben über die mitgespeicherte Matrix an der Welt verankert): halbe Kosten, kein sichtbarer Verzug
      if (!this.planar) { this.planar = new PlanarReflection(); this.planar.level = this.planarLevel; this.planar.every = 2; }
    } else {
      this.planar?.shrink();
      this.planarK = 0;
      planarShared.uUsePlanarReflection.value = 0;
    }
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

  /** Pixel-Deckel der Stufe (4.94A): Kino Ultra 2,0, Hoch 1,5, Mobil Querformat 1,25 – 1,5 nach Arbeitsspeicher */
  dprCap(): number {
    return this.tier === 'mobile' ? mobileDprCap(this.memoryGb) : this.config.dprCap;
  }

  /** Pixelverhältnis aus der Auflösungs-Einstellung, gedeckelt durch die Stufe (4.94A), höchstens 4K-Pixel */
  basePixelRatio(): number {
    return Math.min(renderPixelRatio(this.resolution, this.viewWidth(), this.viewHeight(), window.devicePixelRatio || 1), this.dprCap());
  }

  resize() {
    const w = this.viewWidth();
    const h = this.viewHeight();
    this.gl.setPixelRatio(this.pixelRatio());
    this.gl.setSize(w, h, false);
    this.composer?.setSize(w, h, false);
    if (this.planar && this.config.planar > 0) this.planar.setSize(this.canvas.width, this.canvas.height, this.config.planar);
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
    const ud = m.userData as { skCast?: boolean; skR?: number; faceDetail?: boolean; skOwn?: boolean };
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
      // 4.9.8a-Hotfix: wieder die Kugel EINER Form um den Ursprung des Netzes (Stand vor 4.9.8a-Polish). Die Polish-Fassung nahm bei
      // Instanz-Netzen die Hüllkugel ALLER Instanzen (64 – 81 m Radius): in Ankerglück warfen damit alle Quader, Sparren, Fensterrahmen
      // und Balkone der Stadt überall Schatten (gemessen 8 600 – 9 300 statt 2 965 Schatten-Instanzen, in jeder Kaskade). Das Flackern an
      // der Grenze, das sie beheben sollte, verhindert die Hysterese unten (`shadowBand`)
      ud.skR = (m.geometry.boundingSphere?.radius ?? 0) * sc;
    }
    // 4.94A: Kleinteile (Hüllkugel unter MIRROR_MIN_R: Kisten, Fässer, Geländer, Geschütze, Laub) fehlen im halb aufgelösten Planar-Spiegelbild
    // des Meeres – dort wären sie wenige Bildpunkte groß, kosteten aber je Teil einen Zeichenaufruf (gemessen: der Spiegel-Durchgang
    // 4,7 ms → siehe CHANGELOG). Rümpfe, Segel, Masten, Bauten und Gelände bleiben. Nur Netze, die noch auf der Grundebene liegen.
    if (m.layers.mask === 1 && (ud.skR ?? 0) < MIRROR_MIN_R && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) m.layers.set(NO_MIRROR_LAYER);
    // 4.9.8a-Polish: Netze mit eigener Schatten-Regel (`userData.skOwn`, Requisiten der Stadt) nie hier umschalten – zwei Schalter mit
    // verschiedenen Reichweiten ließen ihren Schatten im Takt der beiden Prüfungen an- und ausgehen
    if (ud.skOwn) return;
    if (!ud.skCast) { if (m.castShadow) m.castShadow = false; return; }
    const r = ud.skR ?? 0;
    if (r >= 1.6 || range <= 0) { if (!m.castShadow) m.castShadow = true; return; }
    const e = m.matrixWorld.elements;
    const dx = e[12] - cam.x, dy = e[13] - cam.y, dz = e[14] - cam.z, d2 = dx * dx + dy * dy + dz * dz;
    // 4.9.8a-Polish: Hysterese – an erst innerhalb der Reichweite, aus erst 15 % + 3 m dahinter (ohne Band flackerte der Schatten, sobald
    // die Kamera an der Grenze pendelte: Kamerafeder zu Fuß, Wellengang auf See)
    const near = shadowBand(d2, range + r, m.castShadow);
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
  setMood(night: number, gold: number, lift = 0) {
    const u = this.grade?.uniforms;
    if (!u) return;
    u.get('uNight')!.value = night;
    u.get('uGold')!.value = gold;
    u.get('uLift')!.value = lift;
  }

  /** Nur rechnen, nicht zeichnen (6.0, Kaltstart): Kamera, Licht und Detailstufen des Startbilds stehen fest, bevor das erste Programm in Auftrag geht */
  mute = false;

  render(dt: number) {
    if (!this.scene || !this.camera || this.mute) return;
    // Sonnenstrahlen nur bei höherer Sonne: tief stehend werfen Schiffe sonst riesige Streifen übers Meer
    if (this.godRays) {
      let k = 0;
      if (this.sun) {
        const cp = this.camera.position, sp = this.sun.position;
        const elev = (sp.y - cp.y) / (Math.hypot(sp.x - cp.x, sp.y - cp.y, sp.z - cp.z) || 1);
        // ab etwa 6° Sonnenhöhe einblenden (auch Abendlicht), sehr tief wären es Streifen übers ganze Meer
        k = Math.max(clamp01((elev - 0.1) / 0.25), godRayShared.low * clamp01(elev / 0.04));
      }
      // Bühnen ohne Sonne (Face-Off, Editor, Showcase): Strahlen aus, ohne den Durchgang zu wechseln
      this.godRays.godRaysMaterial.uniforms.weight.value = GOD_WEIGHT * k * this.config.fx.godRays * godRayShared.uGodRayAlpha.value;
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
      const pk = this.dofPortrait;
      const range = MathUtils.lerp(MathUtils.lerp(Math.max(70, d * 7), Math.max(11, d * 3.2), Math.max(close * 0.8, this.dofTarget ? 0.6 : 0)), Math.max(PORTRAIT_DOF.min, d * PORTRAIT_DOF.k), pk);
      this.dofRange += (range - this.dofRange) * k;
      this.dof.cocMaterial.focusRange = this.dofRange;
      // Seitenlage des Gesichts im Blickraum: im Gespräch wird auch die Hausecke neben der Figur weich
      const side = pk > 0 ? _talk.copy(this.dofFocus).applyMatrix4(this.camera.matrixWorldInverse) : null, slope = side && side.z < -0.1 ? side.x / side.z : 0;
      this.dof.bokehScale = portraitBlend(this.dof, pk, MathUtils.lerp(0.9, 1.35, close), slope); // dezent: Tiefenschärfe war zu stark, die Stadt hinter der Figur verschwamm
      this.aoEffect?.fadeBehind(d, PORTRAIT_DOF.zone, PORTRAIT_DOF.zone + 0.4, PORTRAIT_DOF.ao * pk);
      if (side) { const w = this.camera.projectionMatrix.elements[0]; this.aoEffect?.fadeBeside(0.5 - 0.5 * slope * w, 2 / w, PORTRAIT_DOF.side); }
      // die Nah-Spiegelung des Wassers kommt ebenfalls nach der Unschärfe ins Bild: im Gespräch blendet sie aus
      this.ssrEffect?.setStrength(this.config.post.ssr ? 1 - pk : 0);
    }
    this.time += dt;
    heatShared.update(dt);
    this.heat?.updateSources(this.camera, this.time);
    this.maskT -= dt;
    if (this.maskT <= 0) { this.maskT = 0.25; this.keepWaterMask(this.scene); }
    // 4.94A: Planar-Spiegelung des Meeres (nur Kino Ultra, nur in der Seewelt) – vor dem Hauptbild, mit denselben Programmen
    {
      let on = false;
      if (this.planar && this.config.planar > 0 && this.scene === this.planarScene && (this.camera as PerspectiveCamera).isPerspectiveCamera && (!this.planarGate || this.planarGate())) {
        on = this.planar.render(this.gl, this.scene, this.camera as PerspectiveCamera, hideHoldersForMirror, restoreMirrorHolders);
      }
      this.planarK += ((on ? 1 : 0) - this.planarK) * Math.min(1, dt * 4);
      planarShared.uUsePlanarReflection.value = this.planarK < 0.004 ? 0 : this.planarK;
    }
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
  async precompile(scene: Scene, camera: Camera, only?: readonly Object3D[]) {
    singlePassTree(scene);
    const prev = this.gl.getRenderTarget();
    const rt = (this.composer as unknown as { inputBuffer?: WebGLRenderTarget } | null)?.inputBuffer ?? null;
    // 6.0 – Kaltstart: ALLE Aufträge in einem Zug absetzen und erst danach warten (vorher wartete jeder Durchgang auf den vorigen: die Übersetzer der
    // Grafikkarte standen derweil still). `only` = nur diese Objekte der Szene (Startbild), mit den Lichtern der ganzen Szene
    const jobs: Promise<unknown>[] = [];
    const root = only ? ({ traverse: (f: (o: Object3D) => void) => { for (const o of only) f(o); }, traverseVisible: () => {} } as unknown as Object3D) : scene;
    try {
      if (rt) this.gl.setRenderTarget(rt);
      jobs.push(this.gl.compileAsync(root, camera, scene).catch(() => {}));
      // Auch die Vollbild-Durchgänge (Bloom, Tiefenunschärfe, Umgebungsverdeckung, Spiegelungen, Farbkorrektur …): jeder hat eigene Szene
      // und Kamera mit einem Vollbild-Netz; sie übersetzen sonst erst beim ersten Bild und zwar nacheinander.
      // 4.9.6a: Ziel JE Durchgang neu setzen – nach jedem `await` hat das laufende Bild das Ziel zurückgesetzt (Bildschirm), und die Durchgänge
      // entstanden ein zweites Mal im Bildschirm-Farbraum mit Tonemapping (GTAO, GTAO-Weichzeichner, Tiefenunschärfe: drei unbenutzte Programme).
      // Der letzte Durchgang zeichnet auf den Bildschirm, alle anderen in Puffer.
      const passes = (this.composer as unknown as { passes?: { scene?: Scene; camera?: Camera; renderToScreen?: boolean }[] } | null)?.passes ?? [];
      for (const p of passes) {
        if (!p.scene || !p.camera || p.scene === scene) continue;
        this.gl.setRenderTarget(p.renderToScreen ? null : rt);
        try { jobs.push(this.gl.compileAsync(p.scene, p.camera).catch(() => {})); } catch { /* wird beim ersten Bild übersetzt */ }
      }
    } catch {
      try { this.gl.compile(scene, camera); } catch { /* wird beim ersten Bild übersetzt */ }
    } finally {
      this.gl.setRenderTarget(prev);
    }
    // sofort festhalten: das Streaming gibt gleich danach ferne Inseln frei, ihre Programme bleiben
    this.pinPrograms();
    await Promise.all(jobs);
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
