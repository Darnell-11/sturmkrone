import { Color, DirectionalLight, Fog, HemisphereLight, Vector3, type PerspectiveCamera, type Scene } from 'three';
import { DAY_MINUTES, ORKAN, ORKAN_SKY, WEATHER_IDS, type WeatherId } from '../data/world';
import { CAMERA_PLANES, PIPELINE, RENDER_LOOK, type QualityConfig } from '../data/qualityTiers';
import { OCEAN_TINT } from '../data/oceanLook';
import { atmosphereAt, createAtmoState, type Rgb3 } from './regionAtmosphere';
import { DAY_PHASES, phaseWeights, type DayPhase } from './timeOfDay';
import { forEachToon, toonShared, worldLight } from '../render/toon';
import { csmShared, ensureCsm } from '../render/csm';
import { fogShared } from '../render/atmosphere';
import { aoShared } from '../render/gtao';
import { windShared } from '../render/wind';
import { updateWetness } from '../render/wetness';
import { envShared } from '../render/ibl';
import { CSM } from 'three/examples/jsm/csm/CSM.js';
import type { Material, Mesh } from 'three';
import { Ocean, type IslandShape } from './ocean';
import { Sky } from './sky';
import { createPalette, samplePalette } from './timeOfDay';
import { Weather, type RainLook } from './weather';
import { lampLight } from '../render/lamps';
import { WorldEdge } from './worldEdge';
import { deckWetTarget, FIGHTER_LIGHT, godRayStrength, HERO_WORLD_MARK, heroDaylight, stormOf, worldDaylight, worldTint } from '../data/lightLook';
import { godRayShared } from '../render/renderer';
import { wetShared } from '../render/wetness';
import { noMirror } from '../render/planarReflection';
import { smokeShared } from './smoke';

/** Rückstrahl von hellem Sand und flachem Türkiswasser: Schatten bleiben frisch statt braun oder schwarz */
const BOUNCE = new Color('#c9d6a8');

export interface EnvState { time: number; weather: WeatherId }

const GREY = new Color(0x8a96a4);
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

  /** Uhrzeit 0 … 24 */
  time = 9;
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
  /** 4.9.8a-Polish: gestufte Sonnenrichtung der Schattenkarten (siehe `updateCsm`) */
  private csmDir = new Vector3();

  constructor(private scene: Scene) {
    scene.fog = new Fog(0xbfe8ff, 100, 520);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    scene.add(this.sun, this.sun.target, this.hemi, this.ocean.mesh);
    this.sky = new Sky(scene);
    // 4.94A: Meer, Himmel, Sonne und Wolken fehlen im Planar-Spiegelbild (der Himmel spiegelt aus der HDR-Umgebungskarte)
    noMirror(this.ocean.mesh); noMirror(this.sky.dome); noMirror(this.sky.sunMesh); noMirror(this.sky.clouds);
    this.weather = new Weather(scene);
    this.edge = new WorldEdge(scene, this.sky.cloudU.uMap.value);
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
    this.sky.setCloudCount(Math.round(36 * c.detail + 12) + (c.detail >= 1 ? 30 : 0));
    this.weather.setMaxDrops(Math.round(2600 * c.particles));
    this.sky.cloudU.uRange.value = Math.min(2200, Math.max(1100, c.hazeRange * 0.5));
    this.sky.skyU.uCloudQ.value = c.fx.cloudOctaves;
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
    this.csmCam.cam = null;
  }

  /** Jedes Bild: Kaskaden der Kamera folgen lassen, Sonnenlicht übernehmen */
  private updateCsm(camera: PerspectiveCamera, lightDir: Vector3) {
    if (this.csmWant && !this.csm) this.createCsm(camera);
    const csm = this.csm;
    if (!csm) return;
    const k = this.csmCam;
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
  getState(): EnvState { return { time: this.time, weather: this.weather.savedTarget }; }

  setState(s: Partial<EnvState>) {
    if (typeof s.time === 'number' && isFinite(s.time)) this.time = ((s.time % 24) + 24) % 24;
    if (s.weather && WEATHER_IDS.includes(s.weather)) this.weather.setWeather(s.weather, true);
  }

  heightAt(x: number, z: number) { return this.ocean.heightAt(x, z, this.clock, this.ocean.uniforms.uWaveScale.value); }

  /** Logik (feste Schritte) */
  update(dt: number, focus: Vector3) {
    this.clock += dt;
    this.time = (this.time + (dt * this.timeSpeed * 24) / (DAY_MINUTES * 60)) % 24;
    this.focus.copy(focus);
    this.weather.update(dt, focus);
    // Nässe und Pfützen folgen dem Regen (trocknen in der Sonne schneller)
    // 4.9.8a-Polish: im Orkan werden Straßen und Dächer schneller ganz nass
    // 4.9.8a-Hotfix: bei klarem Zielwetter trocknet alles in gut zwei Sekunden (Klar = 0 % Nässe)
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
    su.uZenith.value.copy(zenith);
    su.uHorizon.value.copy(horizon);
    su.uSunDir.value.copy(pal.sunDir);
    su.uSunCol.value.copy(pal.light);
    su.uMoonDir.value.copy(pal.moonDir);
    su.uGlow.value.copy(pal.light).multiplyScalar(0.35 * pal.sunVis * (1 - greyK));
    su.uStars.value = pal.stars * (1 - w.clouds * 0.6);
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
    cu.uTime.value = this.clock;
    cu.uCover.value = w.clouds;
    cu.uDark.value = w.cloudDark;
    cu.uLit.value.copy(pal.cloudLit);
    cu.uShade.value.copy(pal.cloudShade);
    // 4.7D: Regie-Licht färbt auch die gemalten Wolken (das Abendrot verschwindet hinter der Sturmfront)
    if (gr.k > 0) { cu.uLit.value.lerp(gr.horizon, gr.k * 0.85); cu.uShade.value.lerp(gr.zenith, gr.k * 0.85); }
    cu.uHorizon.value.copy(horizon);
    cu.uFlash.value = flash;
    // Ascheschein von unten: nachts und in der Dämmerung kräftiger, am hellen Tag nur ein warmer Hauch
    cu.uAshGlow.value.setRGB(at.glow[0], at.glow[1], at.glow[2]).multiplyScalar(at.glowK * (0.3 + 0.7 * (1 - pal.sunVis)) * (0.6 + 0.4 * gloom));
    cu.uWind.value.set(2 + 10 * w.wind, 1 + 3 * w.wind);
    if (fk > 0) {
      // Orkan: fast schwarze, schnell ziehende Sturmwolken ohne helle Ränder, kein Ascheschein
      cu.uLit.value.lerp(this.tmpTint.setHex(ORKAN_SKY.cloudLit), fk);
      cu.uShade.value.lerp(this.tmpTint.setHex(ORKAN_SKY.cloudShade), fk);
      cu.uDark.value += (ORKAN_SKY.cloudDark - cu.uDark.value) * fk;
      cu.uAshGlow.value.multiplyScalar(1 - fk);
      cu.uWind.value.multiplyScalar(1 + ORKAN_SKY.cloudWind * fk);
    }
    // Wolkendecke: 1 Rauscheinheit ≈ 3,3 km; sie zieht mit dem Wind (etwas schneller als die gemalten Wolken) und bleibt über dem Meer stehen
    su.uCloudOff.value.set((camera.position.x + cu.uWind.value.x * this.clock * 1.6) / 3270, (camera.position.z + cu.uWind.value.y * this.clock * 1.6) / 3270);
    // Rauch wird wie die Wolken beleuchtet (Abendrot, Nacht, Sturm), Blitze hellen ihn auf
    smokeShared.uLit.value.copy(pal.cloudLit).multiplyScalar(0.55 + 0.45 * gloom).lerp(horizon, 0.15).addScalar(flash * 0.5);
    smokeShared.uShade.value.copy(pal.cloudShade).multiplyScalar(0.5 + 0.4 * gloom).addScalar(flash * 0.3);

    const fog = this.scene.fog as Fog;
    fog.color.copy(horizon);
    this.tintKeepLum(fog.color, at.fog, at.fogK);
    {
      // Nebel 4.4.1: bei klarem Wetter weite Luftperspektive (Dunst bis `hazeRange`, die Nähe bleibt klar), mit sinkender Sicht wechselt die
      // Form zu echtem Nebel (dicht ab der Kamera, exponentiell). `fog.near` trägt die Form 0 … 1 (siehe render/atmosphere.ts).
      const vis = w.visibility;
      const shape = Math.min(1, Math.max(0, (1 - vis) / 0.55));
      const dense = this.viewDistance * vis * 1.5;
      const open = Math.pow(1 - shape, 1.5);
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
      cu.uOpacity.value = 1 - 0.75 * sh * sh;
    }

    // Licht
    const light = w.light;
    this.sun.color.copy(pal.light);
    this.tintKeepLum(this.sun.color, at.light, at.lightK);
    this.sun.intensity = pal.lightI * light * light * Math.max(pal.sunVis, pal.moonVis * 0.9 + 0.1) * pal.lightK * at.lightMul + flash * 2;
    this.hemi.color.copy(pal.ambientSky).lerp(GREY, greyK * 0.5);
    // Streulicht vom hellen Sand und vom Gras: Wände im Schatten bleiben lesbar statt schwarz (Tag stark, Nacht gar nicht)
    this.hemi.groundColor.copy(pal.ambientGround).lerp(BOUNCE, 0.34 * light);
    // Lavaglut färbt das Licht von unten (Kurogane-Schlund, Glutring)
    if (at.glowK > 0) this.hemi.groundColor.lerp(this.tmpTint.setRGB(at.glow[0], at.glow[1], at.glow[2]), at.glowK * 0.3);
    // 4.9.8a-Polish: nachts weniger Himmels-Fülllicht (−20 %, außerhalb der Prolog-Regie): Laternen und Feuer zeichnen wieder Lichtinseln,
    // statt dass der Mond jede Mauer gleichmäßig aufhellt; Belichtung und Mondkante bleiben, die Gassen sind weiter lesbar
    const nightFill = 1 - NIGHT_FILL_CUT * (1 - pal.sunVis) * (1 - gr.k);
    this.hemi.intensity = pal.ambientI * (0.3 + 0.7 * light) * nightFill + flash * 1.5;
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
    fogShared.skFogHaze.value = Math.max(pal.sunVis * (1 - greyK * 0.8) * 0.6, pal.moonVis * (1 - greyK) * 0.22);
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
    ou.uSpecK.value = Math.max(pal.sunVis, pal.moonVis * 0.9) * (1 - greyK) * (1 - fk);
    ou.uWindDir.value = this.windDir;
    ou.uWindK.value = w.wind;
    ou.uRain.value = w.rain;
    this.ocean.follow(camera.position.x, camera.position.z, camera.position);

    this.sky.follow(camera.position, pal.sunDir, pal.sunVis * (1 - greyK * 0.95) * this.discVis);
    {
      // Regen nimmt Nebelfarbe und Licht auf: tags hell, nachts und im Unwetter dunkel, vor Sonne oder Mond glänzt er auf
      const rl = this.rainLook;
      rl.horizon.copy(horizon);
      rl.lit = Math.min(1, 0.3 + 0.7 * Math.max(pal.sunVis * light, pal.moonVis * 0.55));
      rl.sunK = Math.max(pal.sunVis * (1 - greyK * 0.7), pal.moonVis * 0.6 * (1 - greyK * 0.8));
      rl.sunDir.copy(pal.sunVis > 0.1 ? pal.sunDir : pal.moonDir);
      this.weather.render(this.clock, camera, rl);
    }
    this.edge.setWaterColors(ou.uShallow.value, ou.uDeep.value);
    this.edge.render(this.clock, focus, camera.position, pal.sunDir, pal.sunVis, 1 - greyK, cu.uLit.value, cu.uShade.value);
  }

  /** Name der Tageszeit für Anzeigen */
  get timeName() { return this.palette.name; }
}
