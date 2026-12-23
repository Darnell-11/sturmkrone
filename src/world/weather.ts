import { audio } from '../audio/audio';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  PlaneGeometry,
  PointLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Camera,
  type Scene,
} from 'three';
import { nofogMaterial, withNormal } from '../render/fxUber';
import { resetWetness } from '../render/wetness';
import { NOFOG_PART, RAIN_FALL } from '../render/fxShaderParts';
import { lightningBolt } from './lightningBolt';
import { WEATHER, type WeatherId } from '../data/world';
import {
  blendK, bowWindow, enterState, MOOD_KEYS, newWeatherRun, PARAM_KEYS, stateOf, stateParams, stepRun, WEATHER_STATES,
  type WeatherMood, type WeatherParams as Params, type WeatherStateId,
} from './weatherDirector';

/**
 * 4.9.8a-Polish: Orkan – Regen-Menge ×(1 + `drops`) und Schräge ×(1 + `slant`) bei voller Orkan-Stärke (`p.fury`); die Menge bleibt unter
 * `MAX_DROPS` und dem Budget der Grafikstufe ×(1 + `drops`)
 */
export const ORKAN_RAIN = { drops: 0.9, slant: 1.8 } as const;
/**
 * Update 6.0: Neigung des Regens im Weltraum. `tilt` = größter Winkel gegen das Lot (Grad), `away`/`toward` = größter Anteil vom Betrachter weg
 * bzw. auf ihn zu (m/s). Vorher lag der Orkan-Regen 47° schräg und lief in Blickrichtung davon: von oben gesehen zielten alle Fäden auf einen
 * Punkt im Bild (Sternentunnel) statt zu fallen. Quer zum Blick peitscht er weiter schräg; die Menge ist davon unberührt.
 */
export const RAIN_TILT = { tilt: 28, away: 2.5, toward: 8, ease: 0.9 } as const;
/** Windanteil des Regens (m/s) aus Windstärke, Orkan-Stärke, Windrichtung und Blickrichtung (beide normiert, waagrecht); schreibt in `out` */
export function rainWind(wind: number, fury: number, dirX: number, dirZ: number, viewX: number, viewZ: number, out: { x: number; z: number }) {
  const m = Math.min(10.8 * wind * (1 + ORKAN_RAIN.slant * fury), RAIN_FALL * Math.tan(RAIN_TILT.tilt * Math.PI / 180));
  const along = Math.min(RAIN_TILT.away, Math.max(-RAIN_TILT.toward, (dirX * viewX + dirZ * viewZ) * m)), across = (dirX * viewZ - dirZ * viewX) * m;
  out.x = viewX * along + viewZ * across; out.z = viewZ * along - viewX * across;
  return out;
}
/**
 * 4.9.8a-Hotfix: Regen im Laternenlicht – die vier hellsten echten Lichter (LampPool) hellen Tropfen im Umkreis `r` (m) auf (Bernstein-Schleier
 * um jede Laterne, wie Regen im Scheinwerfer); `gain` = Aufhellung bei voller Lampe. Nur Uniforms im vorhandenen Regen-Teil, kein neues Programm.
 */
export const RAIN_LAMP = { n: 4, r: 7, gain: 1.6 } as const;

// 4.9.8a-Hotfix: 12 000 → 16 000 (die ferne Schicht stieß im Orkan an die Grenze; Startwerte sind ein fester Puffer, kostet 190 KB)
const MAX_DROPS = 16000;

/**
 * Regen in drei Tiefenschichten (alle aus denselben Samen, je Schicht anders verschoben): nah (wenige, dicke, lange Striche mit viel Glanz),
 * mittel (die Hauptmasse) und fern (viele feine, lange, blasse Striche, die zusammen einen Regenvorhang ergeben).
 * `share` = Anteil an `maxDrops`, `len`/`width` in Metern, `alpha` Grunddeckkraft, `fade` = Entfernung (m), ab der die Tropfen vor der Linse einblenden.
 */
const RAIN_LAYERS = [
  // 4.9.8a-Polish: die nahe Schicht feiner und durchsichtiger (vorher 2,2 cm breit bei 0,62 Deckkraft: lasen sich als weiße Stäbe vor der Linse)
  { box: [24, 20, 24], share: 0.34, len: 1.2, width: 0.016, alpha: 0.5, fade: [2.6, 6.5], shift: [0.31, 0.57, 0.83] },
  { box: [70, 40, 70], share: 0.8, len: 1.15, width: 0.014, alpha: 0.48, fade: [2.6, 6.5], shift: [0, 0, 0] },
  { box: [200, 70, 200], share: 1.7, len: 3.6, width: 0.017, alpha: 0.27, fade: [8, 20], shift: [0.67, 0.13, 0.29] },
] as const;

const WHITE = new Color(1, 1, 1);
const DRAW_SIZE = new Vector2();
/** 4.9.8a-Fix Blitze: Lebensdauer mit Nachblitzen (s), Anteil im Bild und halber Bogen um die Blickrichtung */
export const BOLT_LIFE = 0.62;
export const BOLT_IN_VIEW = 0.75;
export const BOLT_VIEW_HALF = (40 * Math.PI) / 180;

interface RainLayer { mesh: Mesh; geo: InstancedBufferGeometry; mat: ShaderMaterial; share: number; alpha: number }

/** Licht und Nebel für den Regen (die Umgebung reicht sie je Bild mit) */
export interface RainLook {
  /** Horizontfarbe (Nebelfarbe), der Regen mischt sie in seine Farbe */
  horizon: Color;
  /** Helligkeit 0 (Nacht, Unwetterdunkel) … 1 (Sonne) */
  lit: number;
  /** Stärke des Gegenlichts (Sonne oder Mond sichtbar), 0 … 1 */
  sunK: number;
  /** Richtung zur Lichtquelle (normiert) */
  sunDir: Vector3;
  /** Windrichtung (rad, wohin er weht); fehlt sie, gilt eine feste */
  windDir?: number;
}

/** Wetterzustand mit weichen Übergängen, Regen und Blitzen. */
export class Weather {
  target: WeatherId = 'klar';
  /** Aktuelle (überblendete) Werte */
  readonly p: Params;
  /** Update 6.0: überblendete Stimmung für Himmel und Meer (Wolkenwand, Regenbogen, Lichtfächer, Zirren, Spiegelglätte, Turmhöhe) */
  readonly mood: WeatherMood = { ...WEATHER_STATES.klarheit.mood };
  /** Stimmung der Zustandsmaschine ohne Regie (darüber legt sich `holdMood`) */
  private readonly baseM: WeatherMood = { ...WEATHER_STATES.klarheit.mood };
  private heldM: Partial<WeatherMood> | null = null;
  private moodK = 0;
  private moodOn = false;
  /** Update 6.0: laufende Zustandsmaschine (reine Daten, world/weatherDirector.ts) */
  readonly run = newWeatherRun((Math.random() * 0xffffffff) >>> 0);
  /** Uhrzeit 0 … 24 (setzt die Umgebung): manche Zustände gibt es nur abends oder morgens */
  hour = 12;
  /** Automatischer Wetterwechsel (die Abfolge der Zustandsmaschine) */
  auto = true;
  /** Blitzhelligkeit 0 … 1, klingt schnell ab */
  flash = 0;
  /** 4.9.8a-Final: Ort des letzten Blitzeinschlags (Zähler `bolts`) */
  boltX = 0;
  boltZ = 0;
  /**
   * Lokale Wetterzelle am Spieler (Phase 4.3C, world/weatherCells.ts): Stärke 0 … 1 und die Werte ihres Kerns (Gewitterfront, Nebelbank, Flaute).
   * Sie gilt über dem Wetter-Typ und überblendet wie jede Wetteränderung in rund zwölf Sekunden.
   */
  cell: { k: number; params: Partial<Params> } | null = null;
  /** Update 6.0: Übergang der Zustandsmaschine – Ausgangswerte beim letzten Wechsel, Ziel und der gemischte Stand dazwischen */
  private readonly fromP: Params;
  private readonly toP: Params;
  private readonly baseP: Params;
  private readonly goalP: Params;
  private readonly fromM: WeatherMood = { ...WEATHER_STATES.klarheit.mood };
  /**
   * Wandernde Wetterzellen sind in der offenen Welt aktiv (setzt die Seewelt). Seit 6.0 legen sie sich über die Abfolge der Zustandsmaschine
   * (die Abfolge selbst hält nur `auto = false` an: Raid, Titelbild).
   */
  cellsDrive = false;
  /** Wird bei jedem Blitz aufgerufen (Donner kommt in Meilenstein 8) */
  onLightning: (pos: Vector3) => void = () => {};
  /**
   * 4.9.8a-Fix: Innenraum-Anteil 0 … 1 (geglättet, setzt die Seewelt je Bild aus der Innenraum-Kamera): unter Kathedrale, Taverne, Schmiede,
   * Höhle und Kajüte fällt kein Regen – ab 0,98 sind die Tropfen ganz aus, dazwischen blenden Menge und Deckkraft weich
   */
  indoor = 0;
  /** Zahl der gezeichneten Regentropfen im letzten Bild (Prüfungen: 0 in Innenräumen) */
  dropsDrawn = 0;
  /** 4.9.8a-Polish: Helligkeit des letzten Bilds 0 … 1 (aus `RainLook.lit`; die Regenspritzer folgen ihr) */
  lit = 1;
  /** 4.9.8a-Hotfix: echte Lichter, deren Schein die Tropfen aufhellt (setzt die Seewelt: die Lichter des LampPools) */
  lamps: readonly PointLight[] = [];
  private readonly lampU = Array.from({ length: RAIN_LAMP.n }, () => new Vector4(0, -9999, 0, 0));
  private readonly lampCol = new Color();
  /** Blitze seit dem Start (Prüfungen) */
  bolts = 0;
  /**
   * 4.9.8a-Fix: Blickrichtung der Kamera (Wasserebene, gesetzt in `render`): drei von vier Blitzen schlagen in einem Bogen von ±40° vor der
   * Kamera ein – vorher fiel jeder Blitz in eine zufällige Richtung, vier von fünf außerhalb des Bilds
   */
  private viewX = 0;
  private viewZ = 1;

  /**
   * 4.9.8c-7: erzwungenes Wetter des Admin-Menüs („24-h-Orkan“): Restzeit in Sekunden Spielzeit und das Wetter, das danach (oder beim Speichern)
   * gilt. Solange es läuft, merkt sich `setWeather` den Wunsch nur vor (Regionen, Rasten), Wetterzellen wirken nicht.
   */
  private forcedLeft = 0;
  private afterForce: WeatherId = 'klar';
  private boltTimer = 5;
  /** Gehaltene Werte (siehe `hold`) */
  private held: Partial<Params> | null = null;
  private layers: RainLayer[] = [];
  /** Aufsummierte Fallzeit und Winddrift: ändert sich der Wind, treibt der Regen sanft mit statt zu springen */
  private fall = 0;
  private readonly drift = new Vector3();
  private readonly rainTo = { x: 0, z: 0 };
  private readonly rainV = { x: 0, z: 0 };
  private rainOn = false;
  private lastT = -1;
  private readonly tint = new Color();
  private maxDrops = 3000;
  private bolt: Mesh;
  private boltLife = 0;
  /** Nachblitze: die Entladung flackert 2 – 3 Mal nach (Zeiten in s ab dem Einschlag) */
  private reStrobe = [0, 0, 0];

  constructor(scene: Scene) {
    const z = { ...WEATHER.klar } as Params & { label?: string; weight?: number };
    delete z.label; delete z.weight;
    this.p = { ...z }; this.fromP = { ...z }; this.toP = { ...z }; this.baseP = { ...z }; this.goalP = { ...z };

    // Instanzierte Regentropfen: ein Quad je Tropfen (zur Kamera gedrehter Streifen), Bahn rechnet die Grafikkarte
    const seeds = new Float32Array(MAX_DROPS * 3);
    for (let i = 0; i < MAX_DROPS; i++) seeds.set([Math.random(), Math.random(), Math.random()], i * 3);
    const quad = new PlaneGeometry(1, 1);
    const seedAttr = new InstancedBufferAttribute(seeds, 3);
    for (const L of RAIN_LAYERS) {
      const geo = new InstancedBufferGeometry();
      geo.index = quad.index;
      geo.setAttribute('position', quad.getAttribute('position'));
      geo.setAttribute('uv', quad.getAttribute('uv'));
      geo.setAttribute('aSeed3', seedAttr);
      withNormal(geo);
      geo.instanceCount = 0;
      // 4.9.6a: Teil des gebündelten Effekt-Shaders ohne Nebel (`render/fxShaderParts.ts`, Attribut `aSeed3`)
      const mat = nofogMaterial(NOFOG_PART.rain, {
        uFall: { value: 0 },
        uTime: { value: 0 },
        uDrift: { value: new Vector3() },
        uCenter: { value: new Vector3() },
        uBox: { value: new Vector3(L.box[0], L.box[1], L.box[2]) },
        uShift: { value: new Vector3(L.shift[0], L.shift[1], L.shift[2]) },
        uWind: { value: new Vector3(6, 0, 2) },
        uAlpha: { value: 0 },
        uColor: { value: new Color(0.75, 0.82, 0.95) },
        uLen: { value: L.len },
        uWidth: { value: L.width },
        uPxH: { value: 2 / 1080 },
        uFade: { value: new Vector3(L.fade[0], L.fade[1], 0) },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSunK: { value: 0 },
        uRainLamp: { value: this.lampU },
        uRainLampCol: { value: this.lampCol },
      }, {
        transparent: true,
        // der Streifen dreht sich zur Kamera, seine Wicklung hängt aber von der Fallrichtung ab: beide Seiten zeichnen
        side: DoubleSide,
        depthWrite: false,
      });
      const mesh = new Mesh(geo, mat);
      mesh.renderOrder = 6;
      mesh.userData.noOutline = true;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.layers.set(1); // nicht im Planar-Spiegelbild des Meeres (NO_MIRROR_LAYER)
      // Bildhöhe des gerade gezeichneten Ziels: daraus folgt die Mindestbreite der Fäden (jede Auflösung, Trailer, Vorschau)
      mesh.onBeforeRender = (gl) => { mat.uniforms.uPxH.value = 2 / Math.max(64, gl.getRenderTarget()?.height ?? gl.getDrawingBufferSize(DRAW_SIZE).y); };
      scene.add(mesh);
      this.layers.push({ mesh, geo, mat, share: L.share, alpha: L.alpha });
    }

    // mit Lage-Feld: ohne kompiliert das Vorwärmen ein anderes Programm als der erste echte Blitz
    this.bolt = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new MeshBasicMaterial({ color: new Color(9, 9, 12), transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    scene.add(this.bolt);
  }

  /** Zustand des Wetters (Update 6.0) und sein Name für Anzeigen */
  get state(): WeatherStateId { return this.run.state; }
  get label(): string { return WEATHER_STATES[this.run.state].label; }
  /** Fortschritt des laufenden Übergangs 0 … 1 */
  get transition(): number { return blendK(this.run); }
  /** Regenbogen 0 … 1 nach Zustand und Zeitfenster (Sonnenstand rechnet die Umgebung dazu) */
  get bowK(): number { return this.mood.bow * (this.bowHeld ?? bowWindow(this.run)); }
  /** Regie (Titelbild): Regenbogen fest halten (0 … 1), `null` = Zeitfenster des Aufklarens */
  bowHeld: number | null = null;

  /** Gezielt in einen Zustand wechseln (Titelszenen, Admin, Ereignisse); `blend` = Dauer des Übergangs in s (0 = sofort, Standard des Zustands) */
  setState(id: WeatherStateId, blend?: number) {
    if (this.forcedLeft > 0) { this.afterForce = WEATHER_STATES[id].id; return; }
    this.go(id, blend);
    if (blend === 0) this.settle();
  }
  private go(id: WeatherStateId, blend?: number) {
    Object.assign(this.fromP, this.baseP); Object.assign(this.fromM, this.baseM);
    enterState(this.run, id, blend ?? WEATHER_STATES[id].blend);
    stateParams(id, this.toP);
    this.target = WEATHER_STATES[id].id;
  }
  /** Übergang der Zustandsmaschine auf dem Stand ihrer Uhr (Werte und Stimmung) */
  private mix() {
    const k = blendK(this.run), a = this.fromP, b = this.toP, o = this.baseP, ma = this.fromM, mb = WEATHER_STATES[this.run.state].mood, m = this.baseM;
    for (const key of PARAM_KEYS) o[key] = a[key] + (b[key] - a[key]) * k;
    for (const key of MOOD_KEYS) m[key] = ma[key] + (mb[key] - ma[key]) * k;
    // gehaltene Stimmung der Regie darüber (blendet ein und nach der Freigabe wieder aus)
    const h = this.heldM, q = this.moodK * this.moodK * (3 - 2 * this.moodK);
    for (const key of MOOD_KEYS) { const v = h?.[key]; this.mood[key] = v === undefined ? m[key] : m[key] + (v - m[key]) * q; }
  }
  /** Alles sofort auf den Zielstand */
  private settle() {
    this.run.t = Math.max(this.run.t, this.run.blend);
    this.mix();
    Object.assign(this.p, this.goalOf());
    if (this.isClear()) resetWetness();
  }

  setWeather(id: WeatherId, instant = false) {
    if (this.forcedLeft > 0) { this.afterForce = id; return; }
    this.go(stateOf(id), instant ? 0 : undefined);
    // 4.9.8a-Hotfix: ein harter Wechsel auf klares Wetter nimmt auch Nässe und Pfützen mit
    if (instant) this.settle();
  }

  /**
   * 4.9.8c-7: Wetter für `seconds` Sekunden Spielzeit erzwingen (Admin-Menü: „24-h-Orkan“); `seconds` ≤ 0 beendet es sofort. Danach gilt wieder das
   * Wetter, das vorher eingestellt war oder während der Zeit gewünscht wurde.
   */
  force(id: WeatherId, seconds: number, instant = false) {
    if (seconds <= 0) { if (this.forcedLeft > 0) this.endForce(); return; }
    if (this.forcedLeft <= 0) this.afterForce = this.target;
    this.forcedLeft = seconds;
    this.go(stateOf(id), instant ? 0 : undefined);
    if (instant) this.settle();
  }

  /** Restzeit des erzwungenen Wetters in Sekunden (0 = keines) */
  get forcedSeconds(): number { return this.forcedLeft; }

  /** Wetter für den Spielstand: das eingestellte, nie das erzwungene des Admin-Menüs */
  get savedTarget(): WeatherId { return this.forcedLeft > 0 ? this.afterForce : this.target; }

  private endForce() {
    this.forcedLeft = 0;
    this.go(stateOf(this.afterForce));
  }

  /**
   * 4.9.8a-Hotfix: Zielwetter „Klar“ ohne Regen (keine Regenzelle, kein Sturmrand, keine gehaltenen Regenwerte) – dann ist die Welt trocken
   * (`updateWetness(…, clear)`), auch nach einem Orkan
   */
  isClear(): boolean {
    // Update 6.0: beim Aufklaren glänzt die Welt noch tropfnass und trocknet langsam in der Sonne
    if (this.target !== 'klar' || this.run.state === 'aufklaren' || this.edgeStorm > 0.02) return false;
    if (this.held && (this.held.rain ?? 0) > 0.02) return false;
    const c = this.held || this.forcedLeft > 0 ? null : this.cell;
    return !(c && c.k > 0.02 && (c.params.rain ?? 0) > 0.02);
  }

  /** Eigene Werte, die über dem Wetter-Typ stehen (Titelbild: Abendhimmel, Sturmfront ohne zufällige Blitze); `null` gibt das Wetter wieder frei */
  hold(values: Partial<Params> | null, instant = false) {
    // 4.9.8a-Polish: gehaltene Werte (Titelbild, Prolog) sind nie Orkan, auch wenn der Wetter-Typ darunter noch Orkan ist (Menü nach einem
    // Orkan: Gischt, Wellen und Klang blendeten sonst mit)
    this.held = values ? { fury: 0, ...values } : null;
    if (instant) Object.assign(this.p, this.goalOf());
  }

  /**
   * Update 6.0: Stimmung von Himmel und Meer festhalten (Titelszenen, Zwischenbilder) – wie `hold`, nur für `WeatherMood`: genannte Werte gelten
   * über dem Zustand (`deck` = tiefe Sturmdecke, `bank` = Wolkenwand in Luv, `tower`, `rays`, `cirrus` …), `null` gibt sie frei. Blendet in
   * rund fünf Sekunden, mit `instant` sofort.
   */
  holdMood(values: Partial<WeatherMood> | null, instant = false) {
    if (values) this.heldM = { ...values };
    this.moodOn = !!values;
    if (instant) { this.moodK = values ? 1 : 0; if (!values) this.heldM = null; }
    this.mix();
  }

  /**
   * Update 6.0: Wetterleuchten – eine Entladung tief in den Wolken an dieser Stelle, ohne sichtbaren Kanal: sie reißt die Türme und Rollen von innen
   * auf und flackert zwei-, dreimal nach. `k` = Stärke (1 = kräftig). Kein Donner, kein Kamerastoß.
   */
  glowAt(x: number, z: number, k = 1) {
    this.glowX = x; this.glowZ = z; this.glowK = k; this.glowT = 0;
    this.glowB = 0.1 + Math.random() * 0.09; this.glowC = 0.27 + Math.random() * 0.16;
    this.sheets++;
  }
  /** Ort und Helligkeit des laufenden Wetterleuchtens (0 = aus) */
  glowX = 0;
  glowZ = 0;
  glow = 0;
  /** Wetterleuchten seit dem Start (Prüfungen) */
  sheets = 0;
  private glowK = 0;
  private glowT = 9;
  private glowB = 0.14;
  private glowC = 0.33;
  private sheetTimer = 4;
  private windX = 0;
  private windZ = 1;
  private stepGlow(dt: number, focus: Vector3) {
    // Von selbst: in der dunklen Wand in Luv, unter der Sturmdecke und bei Gewitter leuchtet es fern in den Wolken auf (der sichtbare Blitz bleibt selten)
    const hot = Math.max(this.mood.bank * 0.8, this.mood.deck * 0.9, Math.min(1, this.p.lightning * 0.7));
    if (hot > 0.3 && !this.held && this.auto) {
      this.sheetTimer -= dt * hot;
      if (this.sheetTimer <= 0) {
        this.sheetTimer = 3 + Math.random() * 7;
        const up = Math.atan2(-this.windX, -this.windZ), wall = this.mood.bank > this.mood.deck;
        const a = wall ? up + (Math.random() - 0.5) * 1.5 : Math.random() * Math.PI * 2, d = 2600 + Math.random() * 3600;
        this.glowAt(focus.x + Math.sin(a) * d, focus.z + Math.cos(a) * d, 0.55 + Math.random() * 0.5);
      }
    }
    if (this.glowT > 1.2) { this.glow = 0; return; }
    const t = this.glowT, q = (t0: number, a: number, r: number) => (t < t0 ? 0 : a * Math.min(1, (t - t0) / 0.02) * Math.exp(-(t - t0) * r));
    this.glow = this.glowK * Math.max(q(0, 0.75, 11), q(this.glowB, 1, 7), q(this.glowC, 0.6, 5));
    this.glowT += dt;
  }

  /**
   * Sturmsee am Weltrand (Phase 4.3A), Anteil 0 … 1: zieht das Wetter zu den Werten des Sturms hin (Gewitterwolken, Seegang, Wind, Blitze,
   * Regen, schlechte Sicht). Gilt über Wetter-Typ und gehaltenen Werten und überblendet wie jede Wetteränderung in rund zwölf Sekunden.
   */
  edgeStorm = 0;

  /** Zielwerte: Vorgabe des Wetter-Typs, darüber die gehaltenen Werte (ohne neue Objekte je Schritt) */
  private goalOf(): Params {
    const goal = Object.assign(this.goalP, this.baseP);
    if (this.held) Object.assign(goal, this.held);
    const c = this.held || this.forcedLeft > 0 ? null : this.cell;
    if (c && c.k > 0.001) for (const key of PARAM_KEYS) { const v = c.params[key]; if (v !== undefined) goal[key] += (v - goal[key]) * c.k; }
    const k = this.edgeStorm;
    if (k > 0.001) { const st = WEATHER.sturm; for (const key of PARAM_KEYS) goal[key] += (st[key] - goal[key]) * k; }
    return goal;
  }

  setMaxDrops(n: number) { this.maxDrops = Math.min(MAX_DROPS, n); }


  /** Logik (feste Schritte) */
  update(dt: number, focus: Vector3) {
    // Update 6.0: die Zustandsmaschine läuft in der offenen Welt von selbst (unter den Wetterzellen), sonst nur auf Zuruf
    if (stepRun(this.run, dt, this.hour, this.auto && this.forcedLeft <= 0 && !this.held)) {
      Object.assign(this.fromP, this.baseP); Object.assign(this.fromM, this.baseM);
      stateParams(this.run.state, this.toP);
      this.target = WEATHER_STATES[this.run.state].id;
    }
    if (this.moodOn ? this.moodK < 1 : this.moodK > 0) {
      this.moodK = Math.min(1, Math.max(0, this.moodK + (this.moodOn ? dt : -dt) / 5));
      if (this.moodK <= 0) this.heldM = null;
    }
    this.mix();
    this.stepGlow(dt, focus);
    const goal = this.goalOf();
    // Zellen, Sturmrand und gehaltene Werte ziehen in rund zwölf Sekunden nach, der Zustand selbst folgt seiner eigenen, weichen Kurve
    const k = Math.min(1, dt / (this.held || (this.cell && this.cell.k > 0.001) || this.edgeStorm > 0.001 ? 12 : 5));
    for (const key of PARAM_KEYS) this.p[key] += (goal[key] - this.p[key]) * k;

    if (this.forcedLeft > 0) {
      this.forcedLeft -= dt;
      if (this.forcedLeft <= 0) this.endForce();
    }

    if (this.p.lightning > 0.3) {
      this.boltTimer -= dt;
      if (this.boltTimer <= 0) {
        this.boltTimer = (60 / this.p.lightning) * (0.4 + Math.random() * 1.2);
        this.strike(focus);
      }
    }
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.boltLife > 0) {
      const age = BOLT_LIFE - this.boltLife;
      this.boltLife -= dt;
      // Hauptschlag, dann 2 – 3 Nachblitze (Kanal brennt neu) und ein weiches Verglimmen
      let op = this.boltLife < 0.14 ? Math.max(0, this.boltLife / 0.14) : 0.55;
      if (age < 0.08) op = 1;
      for (const t of this.reStrobe) if (t > 0 && age >= t && age < t + 0.06) { op = 1; this.flash = Math.max(this.flash, 0.75); }
      (this.bolt.material as MeshBasicMaterial).opacity = op;
      if (this.boltLife <= 0) this.bolt.visible = false;
    }
  }

  /** Blitz in sicherer Entfernung vom Spieler – meist im Bild (±40° um die Blickrichtung), sonst irgendwo rundum */
  private strike(focus: Vector3) {
    const view = Math.atan2(this.viewZ, this.viewX);
    const a = Math.random() < BOLT_IN_VIEW ? view + (Math.random() * 2 - 1) * BOLT_VIEW_HALF : Math.random() * Math.PI * 2;
    const d = 160 + Math.random() * 380;
    this.strikeAt(focus, focus.x + Math.cos(a) * d, focus.z + Math.sin(a) * d);
  }

  /** Blitz an einem bestimmten Ort (das Titelbild lässt ihn vor der Kamera einschlagen); `focus` bestimmt nur, wie das Band zum Betrachter steht */
  strikeAt(focus: Vector3, x: number, z: number) {
    // 4.9.8a-Final: letzter Einschlag (die Seewelt lässt die Kamera bei nahen Blitzen im Orkan kurz zittern)
    this.boltX = x; this.boltZ = z;
    const base = new Vector3(x, 0, z);
    // Update 6.0 (B3, mit Agent B): feiner, verästelter Kanal wie im Startbildschirm (`lightningBolt.ts`) statt des breiten Bands. Die Breite wächst mit der
    // Entfernung (überall wenige Bildpunkte, den Hof macht der Bloom), oben läuft er spitz in die Wolken aus. 4.9.8a-Hotfix: im Orkan kräftiger
    const fk = 1 + 0.45 * MathUtils.clamp(this.p.fury, 0, 1);
    const shape = lightningBolt(focus, x, z, { top: 300 + Math.random() * 120, width: 0.0022 * fk, fade: true });
    this.bolt.geometry.dispose();
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(shape.positions, 3));
    g.setIndex(new BufferAttribute(shape.index, 1));
    this.bolt.geometry = g;
    this.bolt.visible = true;
    this.boltLife = BOLT_LIFE;
    this.reStrobe[0] = 0.13 + Math.random() * 0.05;
    this.reStrobe[1] = 0.26 + Math.random() * 0.08;
    // 4.9.8a-Hotfix: im Orkan flackert jede Entladung dreimal nach (sonst jede zweite)
    this.reStrobe[2] = Math.random() < 0.5 + 0.5 * MathUtils.clamp(this.p.fury, 0, 1) ? 0.42 + Math.random() * 0.06 : 0;
    this.bolts++;
    this.flash = 1;
    // 4.9.8a: Donner aus der Richtung des Einschlags mit der Laufzeit des Schalls (343 m/s), nah dazu das Krachen; im Menü still
    audio.lightning(x, z, MathUtils.clamp(this.p.fury, 0, 1));
    this.onLightning(base);
  }

  /** Darstellung (jeder Frame); `look` = Licht und Nebel der Umgebung (ohne: neutrales Bläulichweiß) */
  render(time: number, camera: Camera, look?: RainLook) {
    // Blickrichtung für die Blitz-Wahl (ohne neue Objekte: Spalte 2 der Kameramatrix zeigt nach hinten)
    const me = camera.matrixWorld.elements, vx = -me[8], vz = -me[10], vl = Math.hypot(vx, vz);
    if (vl > 1e-3) { this.viewX = vx / vl; this.viewZ = vz / vl; }
    // 4.9.8a-Fix: drinnen kein Regen (Menge und Deckkraft blenden mit dem Innenraum-Anteil, ab 0,98 ganz aus)
    const inK = MathUtils.clamp(this.indoor, 0, 1);
    const rainK = MathUtils.clamp(this.p.rain, 0, 1) * (inK >= 0.98 ? 0 : 1 - inK);
    const fury = MathUtils.clamp(this.p.fury, 0, 1);
    // (der Orkan-Zuschlag endet, wo die ferne Schicht ihr Maximum erreicht; ohne Orkan bleibt die Menge wie bisher)
    const budget = fury > 0 ? Math.max(this.maxDrops, Math.min(MAX_DROPS / 1.7, this.maxDrops * (1 + ORKAN_RAIN.drops * fury))) : this.maxDrops;
    const total = Math.round(budget * rainK);
    const visible = total > 10;
    const dt = this.lastT < 0 ? 0 : MathUtils.clamp(time - this.lastT, 0, 0.1);
    this.lastT = time;
    // Farbe: Horizont (Nebel) mit Licht gemischt, nachts dunkel statt grellweiß, Blitze hellen auf
    const lit = look ? look.lit : 1;
    this.lit = lit;
    const flash = this.flash;
    if (look) this.tint.copy(look.horizon).lerp(WHITE, 0.45 + 0.2 * lit).multiplyScalar(0.28 + 0.72 * lit);
    else this.tint.setRGB(0.75, 0.82, 0.95);
    this.tint.addScalar(flash * (0.55 + 0.35 * MathUtils.clamp(this.p.fury, 0, 1)));
    // Update 6.0: der Regen fällt mit dem echten Wind, aber sichtbar von oben nach unten (`rainWind`); dreht sich der Blick, schwenkt er träge nach
    const wd = look?.windDir ?? 1.19;
    this.windX = Math.sin(wd); this.windZ = Math.cos(wd);
    const rw = rainWind(this.p.wind, fury, Math.sin(wd), Math.cos(wd), this.viewX, this.viewZ, this.rainTo);
    const ek = this.rainOn ? 1 - Math.exp(-dt / RAIN_TILT.ease) : 1;
    this.rainOn = visible;
    this.rainV.x += (rw.x - this.rainV.x) * ek; this.rainV.z += (rw.z - this.rainV.z) * ek;
    const windX = this.rainV.x, windZ = this.rainV.z;
    if (visible) {
      this.fall += dt;
      this.drift.x += windX * dt; this.drift.z += windZ * dt;
      // Zähler bleiben unbegrenzt (eine Stunde Dauerregen sind ~10^5 m, Float32 löst dort noch auf 1 cm auf); ein Rücksetzen würde den Regen springen lassen
    }
    let drawn = 0;
    for (const L of this.layers) {
      L.mesh.visible = visible;
      if (!visible) continue;
      L.geo.instanceCount = Math.min(MAX_DROPS, Math.round(total * L.share));
      drawn += L.geo.instanceCount;
      const u = L.mat.uniforms;
      u.uFall.value = this.fall;
      u.uTime.value = time;
      u.uDrift.value.copy(this.drift);
      u.uCenter.value.copy(camera.position);
      u.uWind.value.set(windX, 0, windZ);
      // Update 6.0: die ersten Tropfen sind fein und durchsichtig (einzelne volle Striche lasen sich als weiße Kapseln); ab Regen 0,35 und im
      // Orkan gilt die volle Deckkraft wie bisher – die Menge bleibt immer unangetastet
      const onset = fury > 0 ? 1 : 0.22 + 0.78 * MathUtils.smoothstep(rainK, 0.02, 0.35);
      u.uAlpha.value = L.alpha * (0.75 + 0.35 * rainK) * onset * (1 + flash * (0.8 + 0.7 * fury));
      u.uColor.value.copy(this.tint);
      if (look) { u.uSunDir.value.copy(look.sunDir); u.uSunK.value = look.sunK; }
    }
    this.dropsDrawn = drawn;
    if (visible) this.feedLamps(fury);
  }

  /**
   * 4.9.8a-Hotfix: die vier hellsten Lichter (Lage, Stärke 0 … 1 × Orkan-Stärke) und ihre mittlere Farbe in die Regen-Uniforms (nichts Neues
   * je Bild). Nur im Orkan: Regen und Sturm sehen aus wie bisher (`fury` 0 setzt alle Stärken auf 0).
   */
  private feedLamps(fury: number) {
    const U = this.lampU, src = this.lamps;
    let n = 0, cr = 0, cg = 0, cb = 0, cw = 0;
    for (let i = 0; i < src.length; i++) {
      const l = src[i], k = Math.min(1, l.intensity / 2) * fury;
      if (k < 0.03) continue;
      // die schwächste belegte Stelle ersetzen, solange alle vier voll sind
      let j = n < U.length ? n++ : -1;
      if (j < 0) { let m = 0; for (let q = 1; q < U.length; q++) if (U[q].w < U[m].w) m = q; if (U[m].w >= k) continue; j = m; }
      U[j].set(l.position.x, l.position.y, l.position.z, k);
      cr += l.color.r * k; cg += l.color.g * k; cb += l.color.b * k; cw += k;
    }
    for (let j = n; j < U.length; j++) U[j].set(0, -9999, 0, 0);
    if (cw > 0) this.lampCol.setRGB(cr / cw, cg / cw, cb / cw).multiplyScalar(RAIN_LAMP.gain);
    else this.lampCol.setRGB(0, 0, 0);
  }
}
