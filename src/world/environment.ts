import { Color, DirectionalLight, Fog, HemisphereLight, Vector3, type PerspectiveCamera, type Scene } from 'three';
import { DAY_MINUTES, ORKAN, ORKAN_SKY, WEATHER_IDS, WORLD_RADIUS, type WeatherId } from '../data/world';
import { CLOUD_LAYER, cloudArea, cloudSpeed, moonAngle, moonLightK, moonPhase } from '../data/skyLook';
import { newCloudState } from '../render/cloudPass';
import { CAMERA_PLANES, PIPELINE, RENDER_LOOK, type QualityConfig } from '../data/qualityTiers';
import { OCEAN_TINT } from '../data/oceanLook';
import { atmosphereAt, createAtmoState, type Rgb3 } from './regionAtmosphere';
import { DAY_PHASES, phaseWeights, type DayPhase } from './timeOfDay';
import { forEachToon, toonShared, worldLight } from '../render/toon';
import { csmShared, ensureCsm, faceSplits } from '../render/csm';
import { installShadowCull } from '../render/shadowCull';
import { FOG_BANKS, fogShared, SKY_CELLS, skyCells } from '../render/atmosphere';
import { aoShared } from '../render/gtao';
import { windShared } from '../render/wind';
import { updateWetness } from '../render/wetness';
import { envShared } from '../render/ibl';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import type { Material, Mesh, ShaderMaterial, WebGLRenderer } from 'three';
import { BIO_AREAS, Ocean, type IslandShape } from './ocean';
import { Biolum } from './biolum';
import { DISC, Sky } from './sky';
import { createPalette, samplePalette } from './timeOfDay';
import { Weather, type RainLook } from './weather';
import { lampLight } from '../render/lamps';
import { WorldEdge } from './worldEdge';
import { deckWetTarget, FIGHTER_LIGHT, godRayStrength, HERO_WORLD_MARK, heroDaylight, stormOf, worldDaylight, worldTint } from '../data/lightLook';
import { godRayShared } from '../render/renderer';
import { wetShared } from '../render/wetness';
import { noMirror } from '../render/planarReflection';
import { smokeShared } from './smoke';
import { smoothstep } from '../core/mathUtil';

/** Rückstrahl von hellem Sand und flachem Türkiswasser: Schatten bleiben frisch statt braun oder schwarz */
const BOUNCE = new Color('#c9d6a8');

export interface EnvState { time: number; weather: WeatherId; /** Spieltag seit Beginn (Mondphase, Update 6.0); fehlt in alten Ständen = 0 */ day?: number }

const GREY = new Color(0x8a96a4);
/** 6.0: Aufhelllicht der Gesichter im Gespräch (lineare Farbe bei klarem Tag bzw. Nacht) und Dauer des Ein- und Ausklingens (s) */
export const FACE_FILL = { day: [0.15, 0.142, 0.138], night: [0.045, 0.043, 0.042], sec: 0.85, rim: [0.34, 0.31, 0.27], side: [0.12, 0.17, 0.25] } as const;
/** 4.9.8a-Polish: Stufe der Sonnenrichtung für die Schattenkarten (Radiant, 0,2°) */
export const CSM_DIR_STEP = 0.0035;
/** 4.9.8a-Polish: Nacht-Fülllicht: Himmelslicht −20 %, Himmels-Spiegelung −15 % (bei vollem Mondlicht, Dämmerung anteilig) */
export const NIGHT_FILL_CUT = 0.2;
export const NIGHT_ENV_CUT = 0.15;

/** Himmel, Licht, Meer, Tageszeit, Wetter und Weltrand in einem. */
export class Environment {
  readonly sun = new DirectionalLight(0xffffff, 2.5);
  readonly hemi = new HemisphereLight(0xffffff, 0x334455, 1);
  readonly ocean = new Ocean();
  readonly sky: Sky;
  readonly weather: Weather;
  readonly edge: WorldEdge;
  readonly palette = createPalette();
  /** Update 6.0 (1.3): Biolumineszenz – Regeln der Leuchtnächte (world/biolum.ts); die Umgebung gibt sie an den Meeres-Shader weiter */
  readonly biolum = new Biolum();

  /** Uhrzeit 0 … 24 */
  time = 9;
  /** Update 6.0: Spieltag (zählt um Mitternacht hoch) – daran hängt die Mondphase */
  day = 0;
  /** Regie (Titelbild): feste Mondphase 0 … 1 (0 = Vollmond, 0,5 = schmalste Sichel), `null` = nach dem Spieltag */
  moonHold: number | null = null;
  /** 1 = normaler Tagesablauf, 0 = angehalten, > 1 = Zeitraffer */
  timeSpeed = 1;
  /** Gesamtlaufzeit für Wellen und Animationen */
  clock = 0;
  /** Windrichtung (Bogenmaß, wohin der Wind weht) – dreht langsam */
  windDir = 0.6;
  /** Sturmsee am Weltrand (4.3A): Stärke 0 … 1 und die Richtung nach innen (Bogenmaß, wie `windDir`): der Wind dreht dorthin */
  edgeWind = 0;
  edgeWindDir = 0;

  private viewDistance = 520;
  private hazeRange = 2200;
  /** Größte Texturgröße der Grafikkarte (setzt das Spiel) */
  maxTex = 4096;
  private shadowExtent = 40;
  /** Takt der Schatten-Kaskaden (aus der Stufe): 1 = die nächste jedes Bild, 2 = jedes zweite; die ferneren entsprechend seltener */
  private csmStride = 1;
  private tmpCol = new Color();
  private tmpZenith = new Color();
  /** Regions-Atmosphäre am Fokus (4.4C, wird je Bild überschrieben) */
  readonly atmo = createAtmoState();
  private tmpTint = new Color();
  /** 4.9.6b: Arbeitsfeld der Figuren-Tageslicht-Gewichte (nichts Neues je Bild) */
  private heroDay: [number, number, number, number] = [1, 1, 1, 1];
  /** 6.0 Gespräch: Aufhelllicht auf den Gesichtern (0 … 1) */
  private faceFill = 0;
  readonly faceLook = FACE_FILL;
  /** Anteil des Aufhelllichts am Ort des Gesprächs (unter einem Dach weniger, `TalkLights.fill`) */
  faceRoom = 1;
  private worldTintV: [number, number, number, number, number, number] = [1, 1, 1, 1, 1, 1];
  private worldDay: [number, number, number] = [0, 0, 0];
  /** Anteile der vier Tagesphasen (4.4C, je Bild überschrieben) */
  readonly phases: Record<DayPhase, number> = { morgengrauen: 0, mittag: 0, goldeneStunde: 0, nacht: 0 };
  /** Belichtung relativ zu RENDER_LOOK.exposure (Tagesphase): Mittag etwas knapper (Kreide, Segel), Nacht etwas offener */
  exposureK = 1;
  /**
   * 4.7D: Regie-Licht des Prologs (Licht-Dramaturgie): zieht Himmel, Nebel, Sonnen- und Himmelslicht, Meer und Belichtung zur Stimmung der
   * Szene (goldene Abendstunde, eiskaltes Gewitterblau, Sieben-Farben-Spektrum, Unterwasser-Licht). Nur Farben und Uniforms – kein neues
   * Programm. `k` = 0 schaltet es ab.
   */
  readonly grade = {
    k: 0, horizon: new Color(), zenith: new Color(), fog: new Color(), light: new Color(1, 1, 1), lightK: 1, amb: new Color(1, 1, 1), ambK: 1,
    sea: new Color(), seaK: 0, fogFar: 0, fogShape: -1, exposure: 1,
    /** 4.93B-1-Overhaul: wie rasch die Stimmung Sonne, Mond, Sterne und Sonnenhof verschluckt (Sichtbarkeit × (1 − min(1, k · discHide)); 0 = nie) */
    discHide: 0,
    /** 6.0: Glanz von Sonne und Mond auf dem Meer (Faktor; 1 = wie im Spiel) – die Leuchtnacht des Titels hält den Mondpfad schmal und silbern */
    glint: 1,
  };
  /** 4.93B-1-Overhaul: Sichtbarkeit von Sonne, Mond und Sternen nach `grade.discHide` (je Bild) – auch für die Sonnenscheibe (`Sky.follow`) */
  private discVis = 1;

  /** Farbe in Richtung einer Tönung verschieben, ohne ihre Helligkeit zu ändern (nachts bleibt dunkel, mittags hell) */
  private tintKeepLum(c: Color, rgb: Rgb3, k: number) {
    if (k <= 0) return;
    const L0 = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    const Lt = rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    const s = Lt > 1e-5 ? L0 / Lt : 0;
    c.lerp(this.tmpTint.setRGB(rgb[0] * s, rgb[1] * s, rgb[2] * s), Math.min(1, k));
  }
  private tmpGrey = new Color();
  private readonly fogHue: [number, number, number] = [0, 0, 0];
  /** Update 6.0: Eingaben des Wolken-Durchgangs (render/cloudPass.ts), je Bild gefüllt */
  readonly cloudState = newCloudState();
  /** Durchlass der Sonne 0 … 1 (Wolke vor der Scheibe), geglättet: Licht, Glitzern und Strahlen atmen mit den ziehenden Wolken */
  sunClear = 1;
  private jump = { time: -99, day: 0, state: '', x: 0, z: 0, warm: 0 };
  private cloudsReady = false;
  private cloudsStarted = false;
  /** Licht und Nebel für den Regen (je Bild neu gefüllt, ohne neue Objekte) */
  private rainLook: RainLook = { horizon: new Color(), lit: 1, sunK: 0, sunDir: new Vector3(0, 1, 0) };
  private focus = new Vector3();
  /** Kaskadierte Schatten (ab Stufe Hoch); null = eine Schattenkarte um die Figur */
  private csm: CSM | null = null;
  private csmFrame = 0;
  /** 4.93A-Fix: läuft gerade die Kino-Regie eines Ultimates (setzt die Welt je Bild) – ferne Kaskaden zeichnen dann seltener */
  csmCinematic = false;
  private csmWant: { cascades: number; mapSize: number; far: number; soft: boolean } | null = null;
  private csmCam = { cam: null as PerspectiveCamera | null, fov: 0, aspect: 0, near: 0, far: 0 };
  private csmFace = false;
  /** 4.9.8a-Polish: gestufte Sonnenrichtung der Schattenkarten (siehe `updateCsm`) */
  private csmDir = new Vector3();

  constructor(private scene: Scene) {
    scene.fog = new Fog(0xbfe8ff, 100, 520);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun, this.sun.target, this.hemi, this.ocean.mesh);
    this.sky = new Sky(scene);
    this.ocean.uniforms.uCover.value = this.sky.clouds.cover;
    this.ocean.uniforms.uStarRot.value = this.sky.skyU.uStarRot.value;
    // 4.94A: Meer, Himmel, Sonne und Wolken fehlen im Planar-Spiegelbild (der Himmel spiegelt aus der HDR-Umgebungskarte)
    noMirror(this.ocean.mesh); noMirror(this.sky.dome); noMirror(this.sky.sunMesh);
    // Update 6.0: die Himmelssonde (render/ibl.ts) ruft das je Bild vor dem Hauptbild auf
    (this.sky.dome.material as ShaderMaterial).userData.prepare = (gl: WebGLRenderer, dt: number) => this.prepareSky(gl, dt);
    this.weather = new Weather(scene);
    this.edge = new WorldEdge(scene);
  }

  get sunMesh() { return this.sky.sunMesh; }

  applyQuality(c: QualityConfig) {
    this.viewDistance = c.viewDistance;
    this.hazeRange = c.hazeRange;
    this.setupCsm(c);
    // Die Kaskaden-Lichter tragen Licht und Schatten der Sonne auf JEDER Stufe (4.94A): die Sonne selbst bleibt unsichtbar und ohne Schatten –
    // sie zählt nie als Licht, die Lichtzahl der Szene ist fest.
    this.sun.castShadow = false;
    this.sun.visible = false;

    this.ocean.setDetail(c.detail, c.fx);
    this.weather.setMaxDrops(Math.round(2600 * c.particles));
    this.sky.skyU.uCloudQ.value = c.fx.cloudOctaves;
    this.sky.clouds.setDetail(c.fx.cloudOctaves);
    this.fx.rim = c.fx.rim;
    this.fx.caustics = c.fx.caustics;
    this.fx.godRays = c.fx.godRays;
    this.fx.tier = c.fx.tier;
  }

  /** Stufen-Stärken der geteilten Uniforms (Kantenlicht, Lichtnetze, Sonnenstrahlen); `render` schreibt sie je Bild mit Tageszeit und Wetter */
  readonly fx = { rim: 1, caustics: 1, godRays: 1, tier: 1 };

  /**
   * Kaskaden an die Stufe anpassen. 4.94A: die ZAHL der Kaskaden ist fest (`PIPELINE.cascades`, Teil der Shader-Fassung) – beim ersten Aufruf
   * bekommen alle beleuchteten Materialien einmal ihre Schalter, danach ändert ein Stufenwechsel nur noch Kartengröße, Reichweite, Weichheit
   * und Takt. Kein Material wird je wieder neu übersetzt.
   */
  private setupCsm(c: QualityConfig) {
    const want = { cascades: PIPELINE.cascades, mapSize: Math.min(c.shadows.mapSize, this.maxTex), far: c.shadows.far, soft: c.shadows.soft };
    const prev = this.csmWant;
    this.csmWant = want;
    this.csmStride = Math.max(1, c.shadows.stride);
    if (!prev) {
      csmShared.cascades = want.cascades;
      const fix = (m: Material) => { if (ensureCsm(m)) m.needsUpdate = true; };
      forEachToon(fix);
      this.scene.traverse((o) => {
        const m = (o as Mesh).material as Material | Material[] | undefined;
        if (m) for (const x of Array.isArray(m) ? m : [m]) fix(x);
      });
      return;
    }
    const csm = this.csm;
    if (!csm) return;
    if (prev.mapSize !== want.mapSize) {
      // nur die Karten in neuer Größe (Puffer): die Lichter bleiben dieselben, das nächste Bild zeichnet alle Kaskaden neu
      for (const l of csm.lights) {
        l.shadow.mapSize.set(want.mapSize, want.mapSize);
        l.shadow.map?.dispose();
        (l.shadow as unknown as { map: unknown }).map = null;
      }
    }
    csm.maxFar = want.far;
    // Ausschnitte, Weichheit und Normalen-Versatz je Kaskade im nächsten Bild neu rechnen
    this.csmCam.cam = null;
  }

  /** Stehen alle Schattenkarten der Kaskaden? (Der Spiegel-Durchgang des Meeres zeichnet keine Schatten neu und braucht fertige Karten.) */
  get shadowsReady(): boolean {
    const csm = this.csm;
    if (!csm) return false;
    for (let i = 0; i < csm.lights.length; i++) if (!csm.lights[i].shadow.map) return false;
    return true;
  }

  /** Kaskaden sofort anlegen (nicht erst im ersten Bild): ihre Lichter ändern die Shader aller beleuchteten Materialien, die vorher übersetzt sein müssen */
  ensureCsm(camera: PerspectiveCamera) {
    if (this.csmWant && !this.csm) this.createCsm(camera);
  }

  private createCsm(camera: PerspectiveCamera) {
    const w = this.csmWant!;
    const csm = new CSM({
      camera, parent: this.scene, cascades: w.cascades, maxFar: w.far, mode: 'practical',
      shadowMapSize: w.mapSize, shadowBias: -0.00012, lightDirection: new Vector3(0, -1, 0),
      lightIntensity: 1, lightNear: 1, lightFar: 1000, lightMargin: 250,
    });
    csm.fade = true;
    this.csm = csm;
    // 6.0: Figuren und Kleinteile nur in den Kaskaden zeichnen, deren Abschnitt ihr Schatten trifft
    installShadowCull(csm.lights, () => csm.camera);
    this.csmCam.cam = null;
  }

  /** Jedes Bild: Kaskaden der Kamera folgen lassen, Sonnenlicht übernehmen */
  private updateCsm(camera: PerspectiveCamera, lightDir: Vector3) {
    if (this.csmWant && !this.csm) this.createCsm(camera);
    const csm = this.csm;
    if (!csm) return;
    const k = this.csmCam;
    // 6.0: im Gespräch endet die nächste Kaskade kurz hinter den Köpfen (`FACE_SHADOW`) – die Stufen 1 und 2 teilen sich den Rest der Reichweite
    const face = this.faceFill > 0.02;
    if (face !== this.csmFace) {
      this.csmFace = face; k.cam = null;
      csm.mode = face ? 'custom' : 'practical';
      csm.customSplitsCallback = faceSplits;
    }
    if (k.cam !== camera || k.fov !== camera.fov || k.aspect !== camera.aspect || k.near !== camera.near || k.far !== camera.far) {
      k.cam = camera; k.fov = camera.fov; k.aspect = camera.aspect; k.near = camera.near; k.far = camera.far;
      csm.camera = camera;
      csm.updateFrustums();
      // Weichheit je Kaskade: nah knackig, in der Ferne weich auslaufend; Normalen-Versatz passend zur Texelgröße
      csm.lights.forEach((l, i) => {
        const cam = l.shadow.camera;
        const texel = (cam.right - cam.left) / this.csmWant!.mapSize;
        l.shadow.normalBias = texel * 1.6;
        l.shadow.radius = this.csmWant!.soft ? 1.4 + i * 1.3 : 1;
      });
    }
    // 4.9.8a-Polish: Sonnenrichtung für die Schattenkarten in Stufen von 0,2° – jede kleinste Drehung des Lichts dreht das Texelraster der
    // Kaskaden mit; dünne Palmwedel und Äste fielen dabei Bild für Bild zwischen zwei Texeln hin und her (Schatten blinkten)
    if (this.csmDir.lengthSq() === 0 || this.csmDir.angleTo(lightDir) > CSM_DIR_STEP) this.csmDir.copy(lightDir);
    csm.lightDirection.copy(this.csmDir).negate();
    for (const l of csm.lights) { l.color.copy(this.sun.color); l.intensity = this.sun.intensity; }
    camera.updateMatrixWorld();
    csm.update();
    // Kaskaden gestaffelt zeichnen: die nächste jedes Bild, die zweite jedes zweite, die weiteren jedes dritte (versetzt). Die fernen Kaskaden
    // decken große Flächen mit grobem Raster ab, da fällt das nicht auf; die Schattenkarten kosteten auf Maximal rund 8 ms von 20 je Bild.
    this.csmFrame++;
    // 4.93A-Fix: während der Kino-Regie eines Ultimates (schnelle Weitwinkel-Einstellungen, Effekte bestimmen das Bild) zeichnen die fernen
    // Kaskaden noch seltener (zweite jedes dritte, weitere jedes vierte Bild)
    const cine = this.csmCinematic;
    const base = this.csmStride;
    for (let i = 0; i < csm.lights.length; i++) {
      const l = csm.lights[i];
      l.shadow.autoUpdate = false;
      // Takt der Stufe (Mobil und Sparstufen: halber Takt) mal Staffelung der Kaskaden
      const every = base * (i === 0 ? 1 : i === 1 ? (cine ? 3 : 2) : cine ? 4 : 3);
      if (every === 1 || (this.csmFrame + i) % every === 0 || !l.shadow.map) l.shadow.needsUpdate = true;
    }
    const u = csmShared.uniforms;
    (csm as unknown as { _getExtendedBreaks(t: unknown[]): void })._getExtendedBreaks(u.CSM_cascades.value);
    u.cameraNear.value = camera.near;
    u.shadowFar.value = Math.min(camera.far, csm.maxFar);
  }

  setIslands(list: IslandShape[]) { this.ocean.setIslands(list); }

  /** Zustand für den Spielstand (ein erzwungenes Admin-Wetter landet nie darin) */
  getState(): EnvState { return { time: this.time, weather: this.weather.savedTarget, day: this.day }; }

  setState(s: Partial<EnvState>) {
    if (typeof s.time === 'number' && isFinite(s.time)) this.time = ((s.time % 24) + 24) % 24;
    if (typeof s.day === 'number' && isFinite(s.day)) { this.day = Math.max(0, Math.floor(s.day)) % 100000; this.biolum.reset(); }
    if (s.weather && WEATHER_IDS.includes(s.weather)) this.weather.setWeather(s.weather, true);
  }

  /** Mondlicht 0 … 1 (Stand und Phase) */
  get moonLight(): number { return this.palette.moonVis * moonLightK(this.moon); }
  /** Mondphase 0 … 1 (0 = Vollmond, 0,5 = schmalste Sichel; läuft stetig, eine Nacht gehört zu einem Tag) */
  get moon(): number { return this.moonHold ?? moonPhase(this.day + (this.time < 12 ? -1 : 0) + ((this.time + 12) % 24) / 24); }

  /**
   * Update 6.0: Wolken-Panorama weiterrechnen (eine Kachel je Bild). Nach einem Sprung in Uhrzeit, Wetter oder Ort entsteht der Himmel am Stück
   * neu; `true` meldet das der Himmelssonde (sonst spiegelten Meer und Metall noch den alten Himmel).
   */
  private prepareSky(gl: WebGLRenderer, dt: number): boolean {
    const C = this.sky.clouds, j = this.jump;
    if (!this.cloudsReady) {
      // das Programm entsteht parallel hinter dem Ladebildschirm; bis dahin ist der Himmel wolkenlos
      if (!this.cloudsStarted) { this.cloudsStarted = true; void Promise.all([C.compile(gl), this.ocean.trace.compile(gl)]).then(() => { this.cloudsReady = true; }); }
      return false;
    }
    this.ocean.trace.update(gl, dt, this.cloudState.camX, this.cloudState.camZ);
    let dh = Math.abs(this.time - j.time); if (dh > 12) dh = 24 - dh;
    const dx = this.cloudState.camX - j.x, dz = this.cloudState.camZ - j.z, run = this.weather.run;
    const cut = dh > 0.12 || (run.blend === 0 && j.state !== run.state + run.n) || dx * dx + dz * dz > 640000;
    j.time = this.time; j.state = run.state + run.n; j.x = this.cloudState.camX; j.z = this.cloudState.camZ;
    if (cut) { C.refresh(); j.warm = 3; }
    C.update(gl, dt, this.cloudState);
    // die Karte erst aufnehmen, wenn Licht und Farben des Sprungs in den Uniforms stehen (nächstes Bild)
    if (j.warm > 0) { j.warm--; if (j.warm === 1) C.refresh(); return true; }
    return false;
  }

  heightAt(x: number, z: number) { return this.ocean.heightAt(x, z, this.clock, this.ocean.uniforms.uWaveScale.value); }

  /** Logik (feste Schritte) */
  /**
   * 6.0 Gespräch: die Kamera bringt ein weiches Aufhelllicht mit (nur Werte, kein neues Licht) – im Hausschatten am Mittag war das Gesicht des
   * Gegenübers sonst kaum zu erkennen. Läuft in jedem Schritt des Gesprächs; danach klingt es in `update` wieder aus.
   */
  talkLight(dt: number) { this.faceFill = Math.min(1, this.faceFill + dt / FACE_FILL.sec); }

  update(dt: number, focus: Vector3) {
    this.clock += dt;
    if (this.faceFill > 0) this.faceFill = Math.max(0, this.faceFill - dt / FACE_FILL.sec);
    const t1 = this.time + (dt * this.timeSpeed * 24) / (DAY_MINUTES * 60);
    if (t1 >= 24) this.day++;
    this.time = t1 % 24;
    this.weather.hour = this.time;
    this.focus.copy(focus);
    this.weather.update(dt, focus);
    // Nässe und Pfützen folgen dem Regen (trocknen in der Sonne schneller)
    // 4.9.8a-Polish: im Orkan werden Straßen und Dächer schneller ganz nass
    // 4.9.8a-Hotfix: bei klarem Zielwetter trocknet alles in gut zwei Sekunden (Klar = 0 % Nässe)
    this.biolum.update(dt, this.day, this.time, focus.x, focus.z, this.weather.p);
    updateWetness(dt, this.weather.p.rain * (1 + ORKAN.wet * this.weather.p.fury), this.palette.sunVis * (1 - this.weather.p.grey * 0.6), this.weather.isClear(), 1 + ORKAN.puddle * this.weather.p.fury);
    this.windDir += Math.sin(this.clock * 0.004) * dt * 0.01 * (1 + this.weather.p.wind * 3);
    // Sturmsee am Weltrand: der Wind dreht nach innen und trägt Schiffe zurück ins Spielgebiet (Gegenwind nach außen, Rückenwind nach innen)
    if (this.edgeWind > 0.001) {
      let d = this.edgeWindDir - this.windDir;
      d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
      this.windDir += d * Math.min(1, dt * 0.7 * this.edgeWind);
    }
    // Wellenhöhe folgt dem Wetter (in der Logik, damit Schiffe und Darstellung übereinstimmen)
    this.ocean.uniforms.uWaveScale.value = this.weather.p.waves;
    // 4.94A – Deck-Nässe (uDeckWetness): Seegang, Wind und Regen machen die Planken nass, in ruhiger Sonne trocknen sie langsam
    {
      const want = deckWetTarget(this.weather.p.waves, this.weather.p.wind, wetShared.uWet.value);
      const u = toonShared.deckWet;
      u.value += (want - u.value) * Math.min(1, dt * (want > u.value ? 0.12 : 0.025));
    }
    this.ocean.uniforms.uTime.value = this.clock;
  }

  /** Darstellung (jeder Frame) */
  render(camera: PerspectiveCamera, focus: Vector3) {
    const pal = samplePalette(this.time, this.palette);
    const w = this.weather.p;
    // 4.9.8a-Final: im Orkan ist jede Uhrzeit gleich düster – das Bild rechnet mit Tageslicht-Sicht (keine Nacht-Aufhellung der Figuren und
    // Mauern, die um 18:30 und 0:00 heller wirkte als mittags); Sonne, Mond, Sterne und Abendrot schaltet der Orkan weiter unten ganz ab
    const fk = Math.min(1, Math.max(0, w.fury)), sunVis0 = pal.sunVis;
    if (fk > 0) { pal.sunVis += (1 - pal.sunVis) * fk; pal.moonVis *= 1 - fk; pal.stars *= 1 - fk; }
    // 4.9.8a-Hotfix: im Orkan reißen Blitze Himmel, Gassen und Regen heller auf
    const flash = this.weather.flash * (1 + ORKAN.flash * this.weather.p.fury);

    // Update 6.0: Mondphase – Sichelnächte sind dunkler, Vollmondnächte hell und silbern
    const moonP = this.moon, moonK = moonLightK(moonP);
    // Wolke vor der Sonne (oder dem Mond): derselbe Marsch-Schwellwert wie am Himmel, entlang der Lichtrichtung in der Wolkenhöhe
    const mood = this.weather.mood, area = Math.min(1.25, cloudArea(w.clouds, w.cloudDark) + 0.12 * mood.bank + 0.3 * mood.deck);
    {
      const L = pal.sunVis > 0.1 ? pal.sunDir : pal.moonDir, D = 1400 / Math.max(0.12, L.y);
      const cov = this.sky.clouds.coverAt(camera.position.x + L.x * D, camera.position.z + L.z * D, area);
      // tief stehende Sonne schaut unter den Wolken durch; dichte Decke dunkelt schon das Wetter ab
      const want = 1 - 0.72 * cov * Math.min(1, Math.max(0, (L.y - 0.1) / 0.25)) * (1 - w.grey);
      this.sunClear += (want - this.sunClear) * 0.02;
    }

    // Wetter graut Himmel und Nebel ein
    const greyK = w.grey;
    const gloom = 0.35 + 0.65 * w.light; // Sturm: deutlich dunkler
    const g2 = gloom * gloom;
    const mixK = Math.min(1, greyK * 1.15);
    const grey = this.tmpGrey;
    const horizon = this.tmpCol.copy(pal.horizon).lerp(grey.copy(GREY).multiplyScalar((0.4 + 0.6 * pal.ambientI) * g2), mixK);
    const zenith = this.tmpZenith.copy(pal.zenith).lerp(grey.copy(GREY).multiplyScalar((0.25 + 0.55 * pal.ambientI) * g2 * 0.75), mixK);
    // Regions-Atmosphäre (4.4C): Stimmung des Sektors und naher Brennpunkte – nur Uniforms und Farben, keine neuen Shader
    const at = atmosphereAt(focus.x, focus.z, this.atmo);
    this.tintKeepLum(horizon, at.sky, at.skyK);
    this.tintKeepLum(zenith, at.sky, at.skyK * 0.55);
    // Tagesphasen und Belichtung (Gewichte aus der Uhrzeit, stetig)
    phaseWeights(this.time, this.phases);
    {
      let e = 0;
      for (const p of DAY_PHASES) e += this.phases[p] * RENDER_LOOK.phaseExposure[p];
      // 4.94A: im Sturm zieht die Belichtung auf 1,16 (wie zur goldenen Stunde), damit das düstere Bild lesbar bleibt
      const storm = stormOf(greyK, w.light);
      this.exposureK = e + (RENDER_LOOK.stormExposure - e) * storm;
    }

    const gr = this.grade;
    if (gr.k > 0) { horizon.lerp(gr.horizon, gr.k); zenith.lerp(gr.zenith, gr.k); }
    // 4.9.8a-Final: Orkan rund um die Uhr – pechschwarzer Sturmhimmel statt Abendrot, Tagblau oder Mondnacht (Farben aus ORKAN_SKY)
    if (fk > 0) { horizon.lerp(this.tmpTint.setHex(ORKAN_SKY.horizon), fk); zenith.lerp(this.tmpTint.setHex(ORKAN_SKY.zenith), fk); }
    const su = this.sky.skyU;
    this.fillSky(horizon, zenith, mixK, g2, fk);
    su.uZenith.value.copy(zenith);
    su.uHorizon.value.copy(horizon);
    su.uSunDir.value.copy(pal.sunDir);
    su.uSunCol.value.copy(pal.light);
    su.uMoonDir.value.copy(pal.moonDir);
    // Glutband nur bei tiefer Sonne (mittags wusch es den Horizont unter der Sonne aus)
    const lowSun = 1 - Math.min(1, Math.max(0, (pal.sunDir.y - 0.12) / 0.4));
    su.uGlow.value.copy(pal.light).multiplyScalar((0.06 + 0.32 * lowSun) * pal.sunVis * (1 - greyK));
    su.uStars.value = pal.stars * (1.15 - 0.4 * moonK) * (1 - w.cloudDark * 0.6);
    {
      const w0 = moonAngle(moonP), sn = Math.sin(w0);
      // Licht auf dem Mond: die Sichel öffnet sich schräg nach unten zur Sonne
      su.uMoonL.value.set(sn * 0.9, -Math.abs(sn) * 0.43, Math.cos(w0), 0.35 + 0.65 * moonK);
      // Sternhimmel dreht sich in einer Spielnacht um die geneigte Polachse
      const a = (this.time / 24) * Math.PI * 2, c0 = Math.cos(a), s0 = Math.sin(a), px = 0, py = 0.56, pz = -0.828, q = 1 - c0;
      su.uStarRot.value.set(c0 + px * px * q, px * py * q - pz * s0, px * pz * q + py * s0, py * px * q + pz * s0, c0 + py * py * q, py * pz * q - px * s0, pz * px * q - py * s0, pz * py * q + px * s0, c0 + pz * pz * q);
    }
    su.uDiscK.value = 1 + DISC.low * (1 - Math.min(1, Math.max(0, ((pal.sunVis > 0.1 ? pal.sunDir.y : pal.moonDir.y) - 0.02) / 0.34)));
    su.uCirrus.value = mood.cirrus * (1 - greyK * 0.9) * (1 - fk);
    su.uHazeH.value = 34 - 16 * greyK - 8 * (1 - w.visibility);
    su.uGodK.value = mood.rays * pal.sunVis * (1 - greyK * 0.8) * (0.55 + 0.6 * lowSun) * this.fx.godRays * (1 - fk);
    {
      // Regenbogen: nur gegenüber einer tiefen, sichtbaren Sonne (unter 42° Höhe steht er über dem Horizont)
      const el = Math.asin(Math.min(1, Math.max(-1, pal.sunDir.y))) * 57.3;
      su.uBow.value = this.weather.bowK * pal.sunVis * Math.min(1, Math.max(0, (40 - el) / 8)) * Math.min(1, Math.max(0, (el - 1) / 4)) * (1 - fk);
    }
    {
      // Wetterleuchten: der letzte Blitz erhellt die Türme in seiner Richtung
      const bx = this.weather.boltX - camera.position.x, bz = this.weather.boltZ - camera.position.z, bl = Math.hypot(bx, bz) || 1;
      su.uBolt.value.set((bx / bl) * 0.97, 0.24, (bz / bl) * 0.97, flash);
      const gx = this.weather.glowX - camera.position.x, gz = this.weather.glowZ - camera.position.z, gl = Math.hypot(gx, gz) || 1, e = 0.1 + 0.16 * mood.deck;
      su.uGlow2.value.set(gx / gl, e, gz / gl, this.weather.glow);
    }
    su.uTime.value = this.clock;
    su.uFlash.value = flash * 0.6;
    su.uSunVis.value = pal.sunVis * (1 - greyK * 0.9);
    su.uMoonVis.value = pal.moonVis * (1 - greyK);
    this.discVis = 1;
    if (gr.k > 0 && gr.discHide > 0) {
      // die Sturmfront verschluckt Sonne, Mond und Sterne (nur Uniforms; die Sonnenscheibe folgt über `Sky.follow`)
      const hide = 1 - Math.min(1, gr.k * gr.discHide);
      su.uSunVis.value *= hide; su.uMoonVis.value *= hide; su.uStars.value *= hide; su.uGlow.value.multiplyScalar(hide);
      this.discVis = hide;
    }
    if (fk > 0) {
      // Orkan: Sonnenscheibe, Sonnenglanz, Mond und Sterne ganz aus
      const off = 1 - fk;
      su.uSunVis.value *= off; su.uMoonVis.value *= off; su.uStars.value *= off; su.uGlow.value.multiplyScalar(off);
      this.discVis *= off;
    }
    su.uGrey.value = greyK;

    const cu = this.sky.cloudU;
    cu.uDark.value = w.cloudDark;
    cu.uLit.value.copy(pal.cloudLit).multiplyScalar(pal.sunVis + (1 - pal.sunVis) * moonK);
    cu.uShade.value.copy(pal.cloudShade).lerp(grey.copy(GREY).multiplyScalar((0.2 + 0.5 * pal.ambientI) * g2), greyK * 0.7);
    // 4.7D: Regie-Licht färbt auch die gemalten Wolken (das Abendrot verschwindet hinter der Sturmfront)
    if (gr.k > 0) { cu.uLit.value.lerp(gr.horizon, gr.k * 0.85); cu.uShade.value.lerp(gr.zenith, gr.k * 0.85); }
    // Ascheschein von unten: nachts und in der Dämmerung kräftiger, am hellen Tag nur ein warmer Hauch
    cu.uAshGlow.value.setRGB(at.glow[0], at.glow[1], at.glow[2]).multiplyScalar(at.glowK * (0.3 + 0.7 * (1 - pal.sunVis)) * (0.6 + 0.4 * gloom));
    // Wolkenzug in m/s mit dem Wind (Schatten auf dem Meer und Lichtkegel ziehen gleich schnell)
    {
      const v = cloudSpeed(w.wind, 0);
      cu.uWind.value.set(Math.sin(this.windDir) * v, Math.cos(this.windDir) * v);
    }
    if (fk > 0) {
      // Orkan: fast schwarze, schnell ziehende Sturmwolken ohne helle Ränder, kein Ascheschein
      cu.uLit.value.lerp(this.tmpTint.setHex(ORKAN_SKY.cloudLit), fk);
      cu.uShade.value.lerp(this.tmpTint.setHex(ORKAN_SKY.cloudShade), fk);
      cu.uDark.value += (ORKAN_SKY.cloudDark - cu.uDark.value) * fk;
      cu.uAshGlow.value.multiplyScalar(1 - fk);
      cu.uWind.value.multiplyScalar(1 + ORKAN_SKY.cloudWind * fk);
    }
    {
      // Eingaben des Wolken-Marschs: Licht der Sonne (auch knapp unter dem Horizont: sie leuchtet die Bäuche an) oder des Monds
      const cs = this.cloudState, L = pal.sunVis > 0.04 ? pal.sunDir : pal.moonDir;
      cs.light.copy(L); if (cs.light.y < 0.015) cs.light.y = 0.015; cs.light.normalize();
      cs.area = area; cs.height = mood.tower * 1000 + 300 * fk; cs.density = 0.016 + 0.012 * w.cloudDark;
      cs.camX = camera.position.x; cs.camZ = camera.position.z; cs.windX = cu.uWind.value.x; cs.windZ = cu.uWind.value.y;
      // die Wand zieht aus Luv herauf
      cs.deck = mood.deck; su.uDeckK.value.set(mood.deck, 1.15 + 38 * fk);
      cs.bank = mood.bank * (1 - fk); cs.bankX = -Math.sin(this.windDir); cs.bankZ = -Math.cos(this.windDir);
      this.fillCells(camera, horizon, g2 * (0.25 + 0.75 * pal.sunVis) + 0.06 * moonK, flash + this.weather.glow * 0.35);
    }
    // Rauch wird wie die Wolken beleuchtet (Abendrot, Nacht, Sturm), Blitze hellen ihn auf
    smokeShared.uLit.value.copy(pal.cloudLit).multiplyScalar(0.55 + 0.45 * gloom).lerp(horizon, 0.15).addScalar(flash * 0.5);
    smokeShared.uShade.value.copy(pal.cloudShade).multiplyScalar(0.5 + 0.4 * gloom).addScalar(flash * 0.3);

    const fog = this.scene.fog as Fog;
    fog.color.copy(horizon);
    this.tintKeepLum(fog.color, at.fog, at.fogK);
    let fogShape = 0;
    {
      // Nebel 4.4.1: bei klarem Wetter weite Luftperspektive (Dunst bis `hazeRange`, die Nähe bleibt klar), mit sinkender Sicht wechselt die
      // Form zu echtem Nebel (dicht ab der Kamera, exponentiell). `fog.near` trägt die Form 0 … 1 (siehe render/atmosphere.ts).
      const vis = w.visibility;
      const shape = Math.min(1, Math.max(0, (1 - vis) / 0.55));
      const dense = this.viewDistance * vis * 1.5;
      const open = Math.pow(1 - shape, 1.5);
      fogShape = shape * (1 - fk) * (1 - gr.k);
      // Update 6.0: dichter Nebel trägt die Farbe der Tageszeit (warm im Morgen- und Abendrot, blau in der Nacht) statt eines festen Graus
      if (fogShape > 0) { this.fogHue[0] = pal.horizon.r; this.fogHue[1] = pal.horizon.g; this.fogHue[2] = pal.horizon.b; this.tintKeepLum(fog.color, this.fogHue, 0.62 * fogShape); }
      // große Schiffe: die Kamera steht weit hinten und hoch; ihr Abstand zählt nicht als Nebelstrecke
      const camD = camera.position.distanceTo(focus);
      fog.far = Math.min(CAMERA_PLANES.far * 0.97, (dense + (this.hazeRange - dense) * open) * at.haze + camD * 0.9);
      fog.near = shape;
      // 4.7D: Regie-Licht – Nebelfarbe, Sichtweite und Nebelform der Szene (Unterwasser: dichtes Tiefblau)
      if (gr.k > 0) {
        fog.color.lerp(gr.fog, gr.k);
        if (gr.fogFar > 0) fog.far += (gr.fogFar - fog.far) * gr.k;
        if (gr.fogShape >= 0) fog.near += (gr.fogShape - fog.near) * gr.k;
      }
      if (fk > 0) {
        // Orkan: dichter, dunkler Nebel in der Farbe des Sturmhimmels, Sicht stark verkürzt (zu jeder Uhrzeit gleich)
        fog.color.lerp(this.tmpTint.setHex(ORKAN_SKY.horizon), fk);
        fog.far += (Math.min(fog.far, ORKAN_SKY.fogFar + camD * 0.9) - fog.far) * fk;
        fog.near += (ORKAN_SKY.fogShape - fog.near) * fk;
      }
      // echter Nebel: Himmel eingrauen, gemalte Wolken verblassen
      const sh = fog.near;
      su.uFogK.value = sh * sh * 0.85;
    }
    su.uFogCol.value.copy(fog.color);
    {
      // Dunst je Himmelsrichtung: warme Sonnenseite, kühle Gegenseite – als Differenz zur Nebelfarbe (render/atmosphere.ts)
      const A = su.uSkyA.value[0], B = su.uSkyB.value[0], k = (1 - fk) * (1 - gr.k), kf = k * (1 + 1.6 * fogShape), d = fogShared;
      d.skFogWarm.value.set((A.r - horizon.r) * kf, (A.g - horizon.g) * kf, (A.b - horizon.b) * kf);
      d.skFogCool.value.set((B.r - horizon.r) * kf, (B.g - horizon.g) * kf, (B.b - horizon.b) * kf);
      const sl = Math.hypot(pal.sunDir.x, pal.sunDir.z) || 1;
      d.skFogAz.value.set(pal.sunDir.x / sl, smoothstep(0.08, 0.3, w.cloudDark) * k, pal.sunDir.z / sl);
      d.skFogBk.value.set(this.cloudState.bankX, this.cloudState.bankZ, this.cloudState.bank);
    }

    // Licht
    const light = w.light;
    this.sun.color.copy(pal.light);
    this.tintKeepLum(this.sun.color, at.light, at.lightK);
    this.sun.intensity = pal.lightI * light * light * Math.max(pal.sunVis, (pal.moonVis * 0.9 + 0.1) * moonK) * pal.lightK * at.lightMul * (0.3 + 0.7 * this.sunClear) + flash * 2;
    this.hemi.color.copy(pal.ambientSky).lerp(GREY, greyK * 0.5);
    // Streulicht vom hellen Sand und vom Gras: Wände im Schatten bleiben lesbar statt schwarz (Tag stark, Nacht gar nicht).
    // Update 6.0: der grasgrüne Anteil hing nur am Wetter und schien auch nachts – ferne Inseln leuchteten giftgrün. Jetzt folgt die FARBE der
    // Sonne, die Helligkeit bleibt (Gassen und Decks nachts so lesbar wie bisher)
    {
      const c = this.hemi.groundColor.copy(pal.ambientGround), t = this.tmpTint.copy(c).lerp(BOUNCE, 0.34 * light);
      const lum = 0.2126 * t.r + 0.7152 * t.g + 0.0722 * t.b;
      c.lerp(BOUNCE, 0.34 * light * Math.min(1, pal.sunVis * 1.4));
      c.multiplyScalar(Math.min(6, lum / Math.max(1e-4, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b)));
    }
    // Lavaglut färbt das Licht von unten (Kurogane-Schlund, Glutring)
    if (at.glowK > 0) this.hemi.groundColor.lerp(this.tmpTint.setRGB(at.glow[0], at.glow[1], at.glow[2]), at.glowK * 0.3);
    // 4.9.8a-Polish: nachts weniger Himmels-Fülllicht (−20 %, außerhalb der Prolog-Regie): Laternen und Feuer zeichnen wieder Lichtinseln,
    // statt dass der Mond jede Mauer gleichmäßig aufhellt; Belichtung und Mondkante bleiben, die Gassen sind weiter lesbar
    const nightFill = 1 - NIGHT_FILL_CUT * (1 - pal.sunVis) * (1 - gr.k);
    this.hemi.intensity = pal.ambientI * (0.3 + 0.7 * light) * nightFill + flash * 1.5 + this.weather.glow * 0.16;
    if (gr.k > 0) {
      this.sun.color.lerp(gr.light, gr.k);
      this.sun.intensity *= 1 + (gr.lightK - 1) * gr.k;
      this.hemi.color.lerp(gr.amb, gr.k);
      this.hemi.intensity *= 1 + (gr.ambK - 1) * gr.k;
      this.exposureK *= 1 + (gr.exposure - 1) * gr.k;
    }
    if (fk > 0) {
      // Orkan: trübes Minimum an Sonnen- und Himmelslicht zu jeder Uhrzeit (nachts nur um `dayK` dunkler); nur Blitze reißen es auf
      const day = 1 - ORKAN_SKY.dayK * (1 - sunVis0), fl = flash;
      this.sun.color.lerp(this.tmpTint.setHex(ORKAN_SKY.sun), fk);
      this.sun.intensity += (ORKAN_SKY.sunI * day + fl * 2.6 - this.sun.intensity) * fk;
      this.hemi.color.lerp(this.tmpTint.setHex(ORKAN_SKY.hemiSky), fk);
      this.hemi.groundColor.lerp(this.tmpTint.setHex(ORKAN_SKY.hemiGround), fk);
      this.hemi.intensity += (ORKAN_SKY.hemiI * day + fl * 1.8 - this.hemi.intensity) * fk;
      this.exposureK += (ORKAN_SKY.exposure - this.exposureK) * fk;
    }
    this.sun.position.copy(focus).addScaledVector(pal.lightDir, 200);
    this.sun.target.position.copy(focus);
    // Schattenkarte am Texel-Raster ausrichten, damit Schatten beim Fahren nicht flimmern
    const texel = (this.shadowExtent * 2) / Math.max(1, this.sun.shadow.mapSize.x);
    this.sun.target.position.x = Math.round(this.sun.target.position.x / texel) * texel;
    this.sun.target.position.z = Math.round(this.sun.target.position.z / texel) * texel;
    this.sun.position.x = this.sun.target.position.x + pal.lightDir.x * 200;
    this.sun.position.z = this.sun.target.position.z + pal.lightDir.z * 200;
    this.updateCsm(camera, pal.lightDir);

    // Wind für Pflanzen: Zeit, Richtung (wohin er weht) und Stärke nach Wetter
    windShared.uSkTime.value = this.clock;
    windShared.uSkWindDir.value.set(Math.sin(this.windDir), Math.cos(this.windDir));
    // 4.9.8a-Polish: im Orkan biegen sich Palmen, Bäume und Wimpel deutlich stärker
    windShared.uSkWindK.value = 0.3 + w.wind * 1.1 + w.fury * ORKAN.plantWind;
    // Atmosphäre: Dunst nimmt in Sonnenrichtung die Lichtfarbe auf (nachts und bei Sturm kaum)
    fogShared.skFogSunDir.value.copy(pal.lightDir).normalize();
    fogShared.skFogSunCol.value.copy(pal.light).multiplyScalar(0.9 + 0.3 * pal.sunVis);
    {
      // Licht für die Hüftlaternen: Sonne oder Mond samt Wetter, dazu das Himmelslicht der Umgebung
      lampLight.sunDir.value.copy(pal.lightDir).normalize();
      lampLight.sunCol.value.copy(pal.light).multiplyScalar((0.15 + 0.85 * Math.max(pal.sunVis, pal.moonVis * 0.45)) * (1 - greyK * 0.55) * (0.6 + 0.4 * light));
      lampLight.amb.value.copy(this.hemi.color).multiplyScalar(Math.min(0.95, Math.max(0.16, this.hemi.intensity * 0.55)));
    }
    fogShared.skFogHaze.value = Math.max(pal.sunVis * (1 - greyK * 0.8) * 0.6, pal.moonVis * (1 - greyK) * 0.22) + 0.3 * fogShape * Math.max(pal.sunVis, pal.moonVis * 0.25 * moonK);
    {
      // Bodennebel dichter in der Dämmerung, nachts und im Unwetter; die Nebelfarbe folgt dem Horizont (golden, tiefblau, graublau)
      const hh = this.time;
      const twi = Math.max(0, 1 - Math.min(Math.abs(hh - 18.6), Math.abs(hh - 6.4)) / 1.8);
      fogShared.skFogGround.value = Math.min(1, 0.08 + twi * 0.45 + (1 - pal.sunVis) * 0.25 + greyK * 0.5);
      // 4.94A: Kontaktschatten auch nachts und im Laternenlicht kräftig (unter Füßen, Fässern und Aufbauten – nichts schwebt)
      aoShared.boost = 0.95 + 0.35 * pal.noon + greyK * 0.1 + 0.28 * (1 - pal.sunVis);
    }
    // Spiegelungen: Ersatz-Himmelsverlauf (ohne Umgebungskarte) und Stärke nach Helligkeit
    toonShared.envLow.value.copy(horizon).multiplyScalar(0.8);
    toonShared.envHigh.value.copy(zenith);
    envShared.intensity.value = (0.55 + 0.45 * light) * (1 - NIGHT_ENV_CUT * (1 - pal.sunVis) * (1 - gr.k));
    if (fk > 0) {
      // Orkan: dunkle Umgebungsspiegelung – Meer, Dächer und Pflaster glänzen dunkel-metallisch statt himmelblau
      toonShared.envLow.value.lerp(this.tmpTint.setHex(ORKAN_SKY.envLow), fk);
      toonShared.envHigh.value.lerp(this.tmpTint.setHex(ORKAN_SKY.envHigh), fk);
      envShared.intensity.value *= 1 - (1 - ORKAN_SKY.env) * fk + flash * 0.4 * fk;
    }

    toonShared.rimColor.value.copy(pal.rim);
    // 4.94A – Fighter-Licht (nur Uniforms): warme Kante Sonne → Mond, kühle Ozean-Gegenkante, Terminator, Lichtnetze, Sonnenstrahlen
    {
      const F = FIGHTER_LIGHT;
      const nightK = 1 - pal.sunVis;
      const lightK = Math.max(pal.sunVis, pal.moonVis * 0.8) * (1 - greyK * 0.4);
      toonShared.rimWarm.value.setRGB(F.rimDay[0], F.rimDay[1], F.rimDay[2]).lerp(this.tmpTint.setRGB(F.rimNight[0], F.rimNight[1], F.rimNight[2]), nightK)
        .multiplyScalar(F.rimWarmK * (0.45 + 0.55 * lightK));
      toonShared.rimCool.value.setRGB(F.rimOcean[0], F.rimOcean[1], F.rimOcean[2]).multiplyScalar(F.rimCoolK * (0.6 + 0.4 * nightK) * (1 - greyK * 0.3));
      toonShared.rimIntensity.value = this.fx.rim;
      toonShared.terminator.value.setRGB(F.terminator[0], F.terminator[1], F.terminator[2]).multiplyScalar(F.terminatorK * (0.4 + 0.6 * pal.sunVis));
      toonShared.caustics.value = this.fx.caustics * pal.sunVis * (1 - greyK) * (0.35 + 0.65 * light);
      godRayShared.uGodRayAlpha.value = godRayStrength(pal.sunVis, greyK, this.phases.goldeneStunde + this.phases.morgengrauen * 0.6, w.clouds) * (1 - fk);
    }
    // Schattenfarbe: tags kühles Blau, im Abendrot Violett, nachts tiefes Blau
    {
      const h = this.time;
      const dusk = Math.max(0, 1 - Math.min(Math.abs(h - 18.6), Math.abs(h - 6.4)) / 1.6);
      const night = h < 5.5 || h > 20 ? 1 : 0;
      // tags frisches Türkisblau (tropische Schatten), im Abendrot warm-rosa, nachts tiefes Blau
      toonShared.shadowTint.value.setRGB(0.8 + dusk * 0.14 - night * 0.08, 0.92 - dusk * 0.14, 1.06 + night * 0.1);
    }
    toonShared.shadowTint.value.multiplyScalar(1 - 0.08 * pal.noon);
    toonShared.rimStrength.value = 0.55 * (1 - greyK * 0.6) * (0.35 + 0.65 * pal.sunVis);
    // Heroisches Kantenlicht der Figuren (4.4A): tags zurückhaltend, nachts und im Unwetter kräftig, damit Silhouetten nie im Dunkel versinken
    {
      const dark = 1 - pal.sunVis;
      toonShared.heroRim.value.copy(pal.rim).multiplyScalar(0.3 + 0.55 * dark + 0.3 * greyK);
      toonShared.heroFill.value.setRGB(0.32, 0.44, 0.66).multiplyScalar(0.1 + 0.32 * dark + 0.18 * greyK);
      // Block C1 – weiche Aufhellung realistischer Figuren von der Kamera her (Himmels- und Wasser-Rückstrahl): leise am Tag, kräftiger im
      // Gegenlicht der goldenen Stunde, in der Dämmerung und nachts (dort mit Mondblau), damit Gesicht und Kleidung nie im Dunkel versinken
      const gold = this.phases.goldeneStunde + this.phases.morgengrauen * 0.6;
      toonShared.heroFront.value.copy(horizon).lerp(zenith, 0.45).multiplyScalar(0.07 + 0.1 * dark + 0.12 * gold + 0.05 * greyK);
      toonShared.heroFront.value.r += 0.014 * dark; toonShared.heroFront.value.g += 0.02 * dark; toonShared.heroFront.value.b += 0.034 * dark;
      // Block C2 – Nacht (Sonne unter dem Horizont, klarer Himmel): dezentes warmes Fülllicht wie von der Hüftlaterne auf Gesicht und Kleidung,
      // dazu ein kühles Mond-Kantenlicht von der Seite – die Figur löst sich vom Nachtblau, ohne angestrahlt zu wirken
      const moonK = dark * pal.moonVis * (1 - greyK * 0.6);
      toonShared.heroFront.value.r += 0.055 * moonK; toonShared.heroFront.value.g += 0.036 * moonK; toonShared.heroFront.value.b += 0.016 * moonK;
      toonShared.heroFill.value.r += 0.1 * moonK; toonShared.heroFill.value.g += 0.15 * moonK; toonShared.heroFill.value.b += 0.24 * moonK;
      // 6.0 – Aufhelllicht des Gesprächs (`talkLight`), bei klarem Tag kräftiger als abends und nachts (dort steht die Belichtung schon höher)
      if (this.faceFill > 0) {
        const a = FACE_FILL.day, b = FACE_FILL.night, k = pal.sunVis * (1 - 0.45 * Math.min(1, gold)), f = this.faceFill * this.faceRoom, v = toonShared.heroFront.value;
        v.r += (b[0] + (a[0] - b[0]) * k) * f; v.g += (b[1] + (a[1] - b[1]) * k) * f; v.b += (b[2] + (a[2] - b[2]) * k) * f;
        // Haar- und Schulterkante wie im Film: warm auf der einen, kühl auf der anderen Seite (nur Figuren, kein Licht auf der Umgebung)
        const rr = toonShared.heroRim.value, rf = toonShared.heroFill.value, R = FACE_FILL.rim, F = FACE_FILL.side;
        rr.r += R[0] * f; rr.g += R[1] * f; rr.b += R[2] * f; rf.r += F[0] * f; rf.g += F[1] * f; rf.b += F[2] * f;
      }
      // 4.9.6b – klares Tageslicht: Figuren nehmen weniger Halbkugel-Licht, Stoff-Schimmer und Himmelsspiegelung (Falten und Leder lesbar)
      const hd = heroDaylight(pal.sunVis, greyK, this.heroDay);
      // 4.9.6c: + HERO_WORLD_MARK = Welt-Kennung (Haar- und Stoff-Feinzeichnung nur in der Welt, nie auf den Bühnen)
      toonShared.heroWorld.value.set(hd[0], hd[1], hd[2], hd[3] + HERO_WORLD_MARK);
      // 4.9.6e-1b – Welt-Materialien bei Tag: weniger Himmelslicht, kräftigere Sonne (tiefere Schatten auf Stein, Putz, Holz)
      const wd = worldDaylight(pal.sunVis, greyK, this.worldDay);
      worldLight.hemiW.value = wd[0]; worldLight.iblW.value = wd[1]; worldLight.sunW.value = wd[2];
      // 4.9.6e-1c – goldene Sonne gegen kühle Himmelsschatten (nur Welt-Materialien)
      const wt = worldTint(pal.sunVis, greyK, this.worldTintV);
      worldLight.sunTint.value.setRGB(wt[0], wt[1], wt[2]);
      worldLight.skyTint.value.setRGB(wt[3], wt[4], wt[5]);
    }

    // Meer
    const ou = this.ocean.uniforms;
    ou.uDeep.value.copy(pal.seaDeep).lerp(this.tmpGrey.copy(GREY).multiplyScalar(0.3), greyK * 0.5);
    ou.uShallow.value.copy(pal.seaShallow).lerp(this.tmpGrey.copy(GREY).multiplyScalar(0.55), greyK * 0.4);
    ou.uMid.value.copy(pal.seaMid).lerp(this.tmpGrey.copy(GREY).multiplyScalar(0.42), greyK * 0.45);
    ou.uDeep.value.multiplyScalar(0.55 + 0.45 * gloom);
    ou.uMid.value.multiplyScalar(0.55 + 0.45 * gloom);
    ou.uShallow.value.multiplyScalar(0.55 + 0.45 * gloom);
    // Regions-Tönung des Meeres (tief am stärksten), dann Lagune (Smaragd) und offene See (Kobalt) aus den Tagesfarben (4.4C)
    this.tintKeepLum(ou.uDeep.value, at.sea, at.seaK);
    this.tintKeepLum(ou.uMid.value, at.sea, at.seaK * 0.6);
    this.tintKeepLum(ou.uShallow.value, at.sea, at.seaK * 0.3);
    ou.uLagoon.value.copy(ou.uShallow.value);
    this.tintKeepLum(ou.uLagoon.value, OCEAN_TINT.lagoon.rgb as unknown as Rgb3, OCEAN_TINT.lagoon.k * (0.4 + 0.6 * pal.sunVis));
    ou.uLagoon.value.multiplyScalar(1.06);
    ou.uAbyss.value.copy(ou.uDeep.value);
    this.tintKeepLum(ou.uAbyss.value, OCEAN_TINT.abyss.rgb as unknown as Rgb3, OCEAN_TINT.abyss.k);
    ou.uAbyss.value.multiplyScalar(0.8);
    if (gr.k > 0 && gr.seaK > 0) {
      const sk = gr.k * gr.seaK;
      ou.uDeep.value.lerp(gr.sea, sk); ou.uMid.value.lerp(gr.sea, sk * 0.8); ou.uShallow.value.lerp(gr.sea, sk * 0.6);
      ou.uLagoon.value.lerp(gr.sea, sk * 0.6); ou.uAbyss.value.lerp(gr.sea, sk);
    }
    if (fk > 0) {
      // 4.9.8a-Final: Orkan – dunkle, schiefergraue Monsterwellen zu jeder Uhrzeit (nur Farben, die Gischt bleibt hell)
      const sea = this.tmpTint.setHex(ORKAN_SKY.sea), k = ORKAN_SKY.seaK * fk;
      ou.uDeep.value.lerp(sea, k); ou.uMid.value.lerp(sea, k * 0.9); ou.uShallow.value.lerp(sea, k * 0.75);
      ou.uLagoon.value.lerp(sea, k * 0.75); ou.uAbyss.value.lerp(sea, k);
    }
    // 4.9.8b-Polish: Schaumkronen im Orkan tiefdunkel blaugrau und gegen das trübe Licht angehoben (sonst ist das Meer zwischen den Blitzen tot)
    ou.uFoam.value.setRGB(1, 1, 1);
    if (fk > 0) ou.uFoam.value.lerp(this.tmpTint.setHex(ORKAN_SKY.crest), fk).multiplyScalar((1 + (ORKAN_SKY.crestK - 1) * fk) * (1 + ORKAN_SKY.crestFlash * Math.min(1, flash) * fk));
    ou.uZenith.value.copy(zenith);
    ou.uHorizon.value.copy(horizon);
    ou.uSunDir.value.copy(pal.sunVis > 0.1 ? pal.sunDir : pal.moonDir);
    ou.uSunCol.value.copy(pal.light);
    ou.uSpecK.value = Math.max(pal.sunVis, pal.moonVis * 0.5 * moonK) * (1 - greyK) * (1 - fk) * this.sunClear * (1 + (gr.glint - 1) * gr.k);
    ou.uWindDir.value = this.windDir;
    ou.uWindK.value = w.wind;
    ou.uRain.value = w.rain;
    // Update 6.0: Durchscheinen nur mit Sonne (nachts ein Hauch Mond), Glätte der Flaute, Wolkenschatten, Biolumineszenz
    ou.uSunK.value = pal.sunVis * Math.min(1, 0.35 + pal.sunDir.y * 2.4) + 0.07 * (1 - pal.sunVis) * pal.moonVis * moonK;
    {
      // Orkan: Restlicht der Wolkendecke auf den Wellenrücken (im Blitz kurz heller); Laternenglanz auf nahen Wellen in Nacht und Orkan
      const s = ou.uStorm.value, lit = fk * (1 + 1.6 * Math.min(1, flash)), S = ORKAN_SKY.seaLit;
      s.set(S[0] * lit, S[1] * lit, S[2] * lit, Math.max(fk * ORKAN_SKY.seaLamp, (1 - pal.sunVis) * 0.5));
    }
    // Leuchtende See: seidenglattes Wasser zwischen den Kämmen, Sterne spiegeln sich, der Mondglanz tritt zurück
    const sea = this.biolum.event * (1 - pal.sunVis) * (1 - fk);
    ou.uGlass.value = Math.max(mood.glass, 0.82 * sea) * (1 - fk) * (1 - Math.min(1, Math.max(0, w.waves - 1)));
    ou.uStars.value = su.uStars.value * (1 - greyK) * ou.uGlass.value;
    ou.uSpecK.value *= 1 - 0.86 * sea;
    worldLight.bio.value.set(0.3 * sea, 3.0 * sea, 3.7 * sea, sea > 0.01 ? 0.24 : 0);
    {
      const L = pal.sunDir, D = CLOUD_LAYER.base / Math.max(0.14, L.y);
      this.sky.clouds.coverOrigin(ou.uCloudSh.value, 1 - area);
      // nur bei sichtbarer Sonne und einer Decke mit Lücken; tief stehende Sonne: lange, weiche Schatten verlieren sich
      const k = 0.5 * pal.sunVis * (1 - greyK) * (1 - fk) * Math.min(1, Math.max(0, (L.y - 0.08) / 0.2)) * Math.min(1, area / 0.22) * Math.min(1, Math.max(0, (1.02 - area) / 0.3));
      // die Sonne dimmt schon das ganze Bild, wenn eine Wolke über der Kamera steht (sunClear): hier herausgerechnet
      ou.uCloudSd.value.set(L.x * D, L.z * D, k, 1 / (0.3 + 0.7 * this.sunClear));
    }
    {
      const B = this.biolum, A = ou.uBioA.value, list = B.areas();
      let n = 0, top = 0;
      if (B.hold !== null) { if (B.hold > 0) { A[0].set(camera.position.x, camera.position.z, 6000, B.hold); n = 1; top = B.hold; } }
      else for (let i = 0; i < list.length && n < BIO_AREAS; i++) {
        const a = list[i];
        if (a.k <= 0.002 || Math.hypot(a.x - camera.position.x, a.z - camera.position.z) > a.r + 5200) continue;
        A[n++].set(a.x, a.z, a.r, a.k); if (a.k > top) top = a.k;
      }
      for (; n < BIO_AREAS; n++) A[n].w = 0;
      ou.uBio.value.set(B.ambient, top, this.clock % 4000, B.boost);
    }
    this.ocean.follow(camera.position.x, camera.position.z, camera.position);

    this.sky.follow(camera.position, pal.sunDir, pal.sunVis * (1 - greyK * 0.95) * this.discVis);
    {
      // Regen nimmt Nebelfarbe und Licht auf: tags hell, nachts und im Unwetter dunkel, vor Sonne oder Mond glänzt er auf
      const rl = this.rainLook;
      rl.horizon.copy(horizon);
      rl.lit = Math.min(1, 0.3 + 0.7 * Math.max(pal.sunVis * light, pal.moonVis * 0.55));
      rl.sunK = Math.max(pal.sunVis * (1 - greyK * 0.7), pal.moonVis * 0.6 * (1 - greyK * 0.8));
      rl.sunDir.copy(pal.sunVis > 0.1 ? pal.sunDir : pal.moonDir);
      rl.windDir = this.windDir;
      this.weather.render(this.clock, camera, rl);
    }
    this.edge.setWaterColors(ou.uShallow.value, ou.uDeep.value);
    this.edge.render(this.clock, focus, camera.position, pal.sunDir, pal.sunVis, 1 - greyK);
  }

  /**
   * Update 6.0: Farbverlauf des Himmels je Höhe, für Sonnen- und Gegenseite: Wetter graut ein, die Region tönt, Regie-Licht und Orkan übernehmen –
   * dieselben Schritte wie für `horizon`/`zenith`, nur je Stütze.
   */
  private fillSky(horizon: Color, zenith: Color, mixK: number, g2: number, fk: number) {
    const pal = this.palette, S = pal.sky, U = this.sky.skyU, at = this.atmo, gr = this.grade, c = this.tmpTint2;
    for (let i = 0; i < 5; i++) {
      const v = i / 4, gv = (0.4 + 0.6 * pal.ambientI) * g2 * (1 - v) + (0.25 + 0.55 * pal.ambientI) * g2 * 0.75 * v;
      for (let side = 0; side < 2; side++) {
        const o = (side ? U.uSkyB : U.uSkyA).value[i], q = side * 15 + i * 3;
        o.setRGB(S[q], S[q + 1], S[q + 2]).lerp(c.copy(GREY).multiplyScalar(gv), mixK);
        this.tintKeepLum(o, at.sky, at.skyK * (1 - 0.45 * v));
        if (gr.k > 0) o.lerp(c.copy(gr.horizon).lerp(gr.zenith, Math.min(1, v * 1.25)), gr.k);
        if (fk > 0) o.lerp(c.copy(horizon).lerp(zenith, v), fk);
      }
    }
  }
  private tmpTint2 = new Color();

  /**
   * Update 6.0 (1.1): Wetterzellen in der Ferne – Gewitter als Wolkentürme im Himmel mit weichem Regenvorhang, Nebelbänke als flaches Volumen im
   * Dunst. Wer hineinfährt, bekommt die Wirkung über `Weather.cell`; das ferne Bild blendet dabei aus.
   */
  private fillCells(camera: PerspectiveCamera, horizon: Color, lit: number, flash: number) {
    const T = this.cloudState.cells, B = fogShared.skBank.value, C = fogShared.skBankC.value;
    // Trübe Luft davor (Regen, Nebel): ein ferner Vorhang verschwindet im selben Dunst wie die Inseln – sonst steht er als dunkler Kasten über
    // einer hellen Kimm. Bei klarer Sicht (Nebelweite über 3 km) bleibt er stehen.
    const air = (this.scene.fog as Fog).far, murk = 1 - Math.min(1, Math.max(0, (air - 1100) / 1900));
    const seen = (d: number) => 1 - murk * (1 - Math.exp(-d / Math.max(200, air * 0.5)));
    let t = 0, b = 0;
    for (let i = 0; i < SKY_CELLS; i++) {
      const s = skyCells[i];
      if (s.k <= 0.002) continue;
      const dx = s.x - camera.position.x, dz = s.z - camera.position.z, d = Math.hypot(dx, dz), out = Math.min(1, Math.max(0, (d - s.r * 0.35) / (s.r * 0.75)));
      // je weiter weg, desto mehr nimmt der Vorhang die Farbe des Horizonts an
      const far = 1 - Math.exp(-d / 5200);
      if (s.kind === 'gewitter') {
        if (t < 4) T[t++].set(dx, dz, s.r * 1.55, s.k);
        if (b < FOG_BANKS) {
          B[b].set(s.x, s.z, s.r * 0.95, (2.7 / s.r) * s.k * out * seen(d));
          // Farbe des Regens: der Ton des Wolkenschattens (abends Violett statt Braun), in der Ferne der Himmel genau dieser Richtung
          const g = 0.085 * lit + 0.25 * flash, sh = this.palette.cloudShade, sm = Math.max(sh.r, sh.g, sh.b, 1e-3), sun = this.palette.sunDir;
          const az = 0.5 + 0.5 * (dx * sun.x + dz * sun.z) / Math.max(1, d * Math.hypot(sun.x, sun.z)), warm = az * az * az, wa = this.sky.skyU.uSkyA.value[0], co = this.sky.skyU.uSkyB.value[0];
          const q = far * 0.8, tr = g * (0.4 + 0.6 * sh.r / sm), tg = g * (0.4 + 0.6 * sh.g / sm), tb = g * (0.5 + 0.7 * sh.b / sm);
          C[b++].set(tr + (co.r + (wa.r - co.r) * warm - tr) * q, tg + (co.g + (wa.g - co.g) * warm - tg) * q, tb + (co.b + (wa.b - co.b) * warm - tb) * q, 900);
        }
      } else if (b < FOG_BANKS) {
        B[b].set(s.x, s.z, s.r * 1.25, (2.6 / s.r) * s.k * out);
        C[b++].set(horizon.r * 1.02, horizon.g * 1.02, horizon.b * 1.03, 62);
      }
    }
    // Aufziehende Böe: unter der dunklen Wolkenwand in Luv hängt ein Regenschleier über der Kimm. Er steht VOR den fernen Silhouetten (die Insel
    // im Schauer verschwindet im Grau, statt hell vor dunklem Himmel zu stehen). Seine Farbe liegt knapp unter der der Wand: er deckt gut vier
    // Fünftel, war er heller, standen die Berge als blasse türkise Schatten vor ihr
    const wall = this.cloudState.bank;
    if (wall > 0.02 && b < FOG_BANKS) {
      const g = 0.069 * lit + 0.12 * flash;
      B[b].set(camera.position.x + this.cloudState.bankX * 3500, camera.position.z + this.cloudState.bankZ * 3500, 2700, 0.00068 * wall * seen(1900));
      C[b++].set(g * 0.9 + horizon.r * 0.07, g * 0.99 + horizon.g * 0.07, g * 1.14 + horizon.b * 0.09, 760);
    }
    // Weltrand: über der Abbruchkante steht der Dunst des Wasserfalls (weiche Bank statt schwebender Wolkenbilder)
    const rc = Math.hypot(camera.position.x, camera.position.z), ek = Math.min(1, Math.max(0, (rc - (WORLD_RADIUS - 1050)) / 800));
    if (ek > 0.01 && b < FOG_BANKS) {
      const q = (WORLD_RADIUS + 420) / Math.max(1, rc);
      B[b].set(camera.position.x * q, camera.position.z * q, 1500, 0.0021 * ek);
      C[b++].set(horizon.r * 1.04, horizon.g * 1.05, horizon.b * 1.06, 150);
    }
    for (; t < 4; t++) T[t].w = 0;
    for (; b < FOG_BANKS; b++) B[b].w = 0;
  }

  /** Name der Tageszeit für Anzeigen */
  get timeName() { return this.palette.name; }
}
