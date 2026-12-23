// Update 6.0 · Porträt-Atelier: zeichnet Brustbilder aus dem echten Figuren-Rig (Kleidung, Hut, Frisur, Bart, Gesicht) über den VORHANDENEN
// Renderer in ein kleines HDR-Ziel und entwickelt sie auf der CPU zu einem 2D-Bild (Belichtung, Filmkurve, Hintergrund).
//
// +0 Shader-Programme: ein Programm hängt an Lichtzahl, Schattenwerfern und Zielpuffer. Das Atelier baut darum KEIN eigenes Licht-Schema,
// sondern stellt für jedes Licht der Spielwelt einen Stellvertreter gleicher Art (gleiche Reihenfolge, gleicher Schattenwurf) in seine Szene und
// zeichnet wie die Welt in ein HalfFloat-Ziel. Nur Farben, Stärken und Lagen sind eigene. Schattenkarten der Welt werden nur gelesen, nie
// neu gezeichnet; das Hauptlicht trägt eine kleine eigene Karte (Hutkrempe über den Augen, Haare auf der Stirn).
// Speicher: Ziel und Schattenkarte leben nur, solange die Warteschlange läuft (`rest()` gibt sie frei).

import {
  Color, DirectionalLight, HalfFloatType, HemisphereLight, NearestFilter, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderTarget,
  type Light, type Material, type Mesh, type Object3D, type WebGLRenderer,
} from 'three';
import type { CharacterLook } from '../data/characterParts';
import type { CharacterAssets } from '../entities/character/assets';
import { Character } from '../entities/character/character';
import { heroMissing } from '../entities/character/heroKit';
import { socketGearReady } from '../gear600/socketGearPool';
import type { ExpressionId } from '../data/characterRig';
import { glowHub } from '../render/glow';
import { enterStudio, leaveStudio } from '../render/studioLook';

/** Kantenlänge des HDR-Ziels und des fertigen Bilds (das Ziel ist doppelt so fein: Kantenglättung beim Verkleinern) */
export const PORTRAIT_RT = 640;
export const PORTRAIT_OUT = 320;
/** Großbildnis im Hochformat 1 : 2 (Kaperbrief, Dossier, Pausenmenü, Gespräch): fertige Breite; das HDR-Ziel ist auch hier doppelt so fein */
export const TALL_W = 560;
/** Ausschnitt des Großbildnisses am Ort des Kopfs (Meter): Breite, Höhe, Abstand der Gesichtsmitte vom oberen Rand – das CSS (`.nt-poster.tall`) rechnet damit */
export const TALL_FRAME = { w: 0.476, h: 0.952, face: 0.262 };
/** Ort der Figur: hoch über der Welt – außerhalb jeder Schattenkarte und jedes Lichthofs */
const AT = new Vector3(0, 2600, 0);

export interface PortraitShot {
  look: CharacterLook;
  /** Farbe des Kantenlichts und des Scheins im Hintergrund (Seltenheit, Macht) */
  tone: string;
  mood?: ExpressionId;
  /** Drehung der Figur (rad; + = Blick nach rechts im Bild) */
  yaw?: number;
  /** 1 = Kopf und Schultern; größer = weiter weg */
  zoom?: number;
  /** Großbildnis 1 : 2 vom Hut bis zur Hüfte */
  tall?: boolean;
}

export interface PortraitHost {
  gl: WebGLRenderer;
  /** Szene der Spielwelt (nur ihre Lichter und ihr Nebel werden gelesen) */
  scene: Scene;
  /** Kamera der Welt (Nah- und Fernebene stecken in den Schattenkaskaden) */
  camera: PerspectiveCamera;
  assets: CharacterAssets;
  /** Ist die Himmelskarte der Welt aktiv? (`leaveStudio`) */
  probeOn: () => boolean;
}

/** Lichter der Welt in Szenen-Reihenfolge (sichtbar samt Eltern) */
function worldLights(scene: Scene): Light[] {
  const out: Light[] = [];
  const walk = (o: Object3D, depth: number) => {
    if (!o.visible) return;
    if ((o as Light).isLight) out.push(o as Light);
    if (depth < 3) for (const c of o.children) walk(c, depth + 1);
  };
  for (const c of scene.children) walk(c, 1);
  return out;
}

export class PortraitStudio {
  private readonly scene = new Scene();
  private readonly cam = new PerspectiveCamera(20, 1, 0.1, 100);
  private readonly chars: Partial<Record<'male' | 'female', Character>> = {};
  private lights: Light[] = [];
  private lightKey = '';
  private keyShadow: DirectionalLight | null = null;
  private rt: WebGLRenderTarget | null = null;
  private buf: Uint16Array | null = null;
  private readonly head = new Vector3();
  /** Wer gerade angezogen und in Haltung steht: das Großbildnis nach dem Medaillon derselben Figur kostet kein zweites Umkleiden */
  private readonly posed: Partial<Record<'male' | 'female', string>> = {};
  /** schwache Geräte (Handy) bekommen das Großbildnis in 400 × 800 */
  private readonly tallW = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 400 : TALL_W;
  /** Zähler für Prüfungen */
  readonly stats = { shots: 0, lastMs: 0, maxMs: 0 };

  constructor(private readonly host: PortraitHost) {}

  /** Alles Nötige laden (Körper, Kleidung, Frisur) */
  load(look: CharacterLook): Promise<void> { return Promise.all([heroMissing(look), socketGearReady(look.extra)]).then(() => undefined); }

  /** Alle Socket-Teile geladen? (fragt den Bestand nur ab; fehlt etwas, lädt es weiter und das Porträt wird später erneuert) */
  whole(look: CharacterLook): boolean { return socketGearReady(look.extra) === null; }

  /** Figur anziehen und in Haltung bringen (eigener Schritt: das Anziehen kostet am meisten) */
  pose(shot: PortraitShot): boolean {
    const sex = shot.look.gender === 'female' ? 'female' : 'male';
    let c = this.chars[sex];
    const who = JSON.stringify([shot.look, shot.mood, shot.yaw]);
    if (c?.holder.visible && this.posed[sex] === who && this.whole(shot.look)) return true;
    this.posed[sex] = who;
    if (!c) {
      c = new Character(this.host.assets, shot.look, false, true);
      c.setGearDetail(false);
      c.showLamp(false);
      glowHub.removeOwner(c);
      Character.lamped.delete(c);
      c.holder.position.copy(AT);
      this.scene.add(c.holder);
      this.chars[sex] = c;
    } else { c.showGear(true); c.setLook(shot.look); }
    for (const k of ['male', 'female'] as const) { const o = this.chars[k]; if (o) o.holder.visible = k === sex; }
    c.play('idle', { fade: 0.01 });
    c.setMood(shot.mood ?? 'hafen');
    c.setReady(0);
    c.holder.rotation.y = shot.yaw ?? 0.42;
    // Haltung, Haar und Stoff setzen sich; danach darf gerade kein Lidschlag laufen
    Character.setViewer(null);
    for (let i = 0; i < 14; i++) c.update(1 / 24);
    for (let i = 0; i < 12 && this.blinking(c); i++) c.update(1 / 24);
    c.holder.updateMatrixWorld(true);
    return true;
  }

  private blinking(c: Character): boolean {
    const f = (c.rigX as unknown as { face?: { blink?: { value?: number; k?: number } } } | undefined)?.face;
    const v = f?.blink?.value ?? f?.blink?.k ?? 0;
    return v > 0.02;
  }

  /** Stellvertreter-Lichter (nur neu, wenn sich Zahl oder Art der Weltlichter geändert hat) */
  private rig(tone: string) {
    const src = worldLights(this.host.scene);
    const key = src.map((l) => `${l.type}${l.castShadow ? 's' : ''}`).join('|');
    if (key !== this.lightKey) {
      for (const l of this.lights) l.removeFromParent();
      this.keyShadow?.shadow.map?.dispose();
      this.keyShadow = null;
      this.lights = [];
      this.lightKey = key;
      for (const s of src) {
        let l: Light;
        if ((s as DirectionalLight).isDirectionalLight) {
          l = new DirectionalLight(0xffffff, 0);
          if (s.castShadow) {
            // alle Kaskaden zeigen auf EINE eigene Schattenkarte; gezeichnet wird sie einmal je Porträt
            if (!this.keyShadow) {
              const k = l as DirectionalLight, sh = k.shadow;
              sh.mapSize.set(1024, 1024);
              const sc = sh.camera;
              sc.left = -0.75; sc.right = 0.75; sc.top = 0.75; sc.bottom = -0.75; sc.near = 0.5; sc.far = 6;
              sh.bias = -0.0006; sh.normalBias = 0.006; sh.radius = 2;
              sh.autoUpdate = false;
              this.keyShadow = k;
            } else (l as DirectionalLight).shadow = this.keyShadow.shadow;
            l.castShadow = true;
          }
          this.scene.add((l as DirectionalLight).target);
        } else if ((s as PointLight).isPointLight) {
          l = new PointLight(0xffffff, 0, 0, 2);
          if (s.castShadow) { l.castShadow = true; (l as PointLight).shadow = (s as PointLight).shadow; }
        } else if ((s as HemisphereLight).isHemisphereLight) l = new HemisphereLight(0xffffff, 0x222222, 0);
        else { l = s.clone(false) as Light; l.intensity = 0; }
        this.lights.push(l);
        this.scene.add(l);
      }
    }
    // Farben, Stärken, Lagen: warmes Hauptlicht von links oben, kühles Kantenlicht, zweite Kante in der Farbe der Seltenheit
    const h = this.head;
    let point = 0, dir = 0;
    for (const l of this.lights) {
      if ((l as DirectionalLight).isDirectionalLight) {
        const d = l as DirectionalLight;
        d.target.position.copy(h); d.target.updateMatrixWorld();
        if (d.castShadow) { d.color.setHex(0xffd2a0); d.intensity = 2.15; d.position.set(h.x - 1.75, h.y + 1.25, h.z + 1.55); }
        else if (dir++ === 0 && !this.keyShadow) { d.color.setHex(0xffd2a0); d.intensity = 2.15; d.position.set(h.x - 1.75, h.y + 1.25, h.z + 1.55); }
        else d.intensity = 0;
      } else if ((l as PointLight).isPointLight) {
        const p = l as PointLight, i = p.castShadow ? -1 : point++;
        p.distance = 0; p.decay = 2;
        if (i === 0) { p.color.set(tone); p.intensity = 5.2; p.position.set(h.x + 0.85, h.y + 0.35, h.z - 0.85); }
        else if (i === 1) { p.color.setHex(0x86a8ff); p.intensity = 3.4; p.position.set(h.x - 0.95, h.y + 0.5, h.z - 0.8); }
        else if (i === 2) { p.color.setHex(0xffc890); p.intensity = 0.7; p.position.set(h.x + 1.1, h.y - 0.35, h.z + 1.6); }
        else p.intensity = 0;
      } else if ((l as HemisphereLight).isHemisphereLight) {
        const m = l as HemisphereLight;
        m.color.setHex(0xa8b4cc); m.groundColor.setHex(0x4a3524); m.intensity = 0.42;
      }
    }
  }

  /** Aufnahme: ein Bild in das HDR-Ziel, dann Pixel ohne Stillstand lesen (Zaun statt Warten) */
  async shoot(shot: PortraitShot): Promise<Uint16Array | null> {
    const { gl } = this.host;
    const sex = shot.look.gender === 'female' ? 'female' : 'male';
    const c = this.chars[sex], bone = c?.bones.head;
    if (!c || !bone) return null;
    const t0 = performance.now();
    this.head.setFromMatrixPosition(bone.matrixWorld);
    this.head.y += 0.02;
    this.rig(shot.tone);
    const z = shot.zoom ?? 1, h = this.head;
    // leichte Untersicht: Kopf und Schultern füllen das Medaillon, Hut und Haar bleiben im Bild
    this.cam.near = this.host.camera.near; this.cam.far = this.host.camera.far;
    const W = shot.tall ? this.tallW * 2 : PORTRAIT_RT, H = shot.tall ? W * 2 : W;
    this.cam.aspect = W / H;
    if (shot.tall) {
      const mid = h.y + 0.055 + TALL_FRAME.face - TALL_FRAME.h / 2;
      this.cam.position.set(h.x, mid + 0.05, h.z + TALL_FRAME.h / 2 / Math.tan((10 * Math.PI) / 180));
      this.cam.lookAt(h.x, mid, h.z);
    } else {
      this.cam.position.set(h.x, h.y + 0.03, h.z + 1.62 * z);
      this.cam.lookAt(h.x, h.y + 0.055, h.z);
    }
    this.cam.layers.mask = this.host.camera.layers.mask;
    this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    this.scene.fog = this.host.scene.fog;
    this.scene.environment = this.host.scene.environment;
    if (!this.rt) this.rt = new WebGLRenderTarget(W, H, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true });
    else if (this.rt.width !== W || this.rt.height !== H) this.rt.setSize(W, H);
    if (this.buf?.length !== W * H * 4) this.buf = new Uint16Array(W * H * 4);
    const prevRt = gl.getRenderTarget(), prevClear = gl.getClearColor(tmpC), prevAlpha = gl.getClearAlpha(), prevAuto = gl.autoClear;
    // Schattenkarten der Welt nicht anfassen: nur die eigene Karte wird gezeichnet
    const frozen: { autoUpdate: boolean; needsUpdate: boolean }[] = [], was: [boolean, boolean][] = [];
    for (const l of this.lights) {
      const s = (l as PointLight).shadow as unknown as { autoUpdate: boolean; needsUpdate: boolean } | undefined;
      if (!s || !l.castShadow || s === (this.keyShadow?.shadow as unknown)) continue;
      frozen.push(s); was.push([s.autoUpdate, s.needsUpdate]);
      s.autoUpdate = false; s.needsUpdate = false;
    }
    if (this.keyShadow) this.keyShadow.shadow.needsUpdate = true;
    // Bärte stehen im harten Studiolicht zu hell (schwarzes Haar kippte ins Oliv): nur für diese Aufnahme abdunkeln und wärmen, dann zurück
    const beards: Color[] = [], beardWas: Color[] = [];
    c.holder.traverse((o) => {
      const m = (o as Mesh).material as (Material & { color?: Color }) | Material[] | undefined;
      if (!m || Array.isArray(m) || !m.userData.heroBeard || !m.color || beards.includes(m.color)) return;
      beards.push(m.color); beardWas.push(m.color.clone());
      const k = studioBeard(m.color.r * 0.3 + m.color.g * 0.59 + m.color.b * 0.11);
      m.color.setRGB(m.color.r * k, m.color.g * k * 0.9, m.color.b * k * 0.82);
    });
    enterStudio(gl);
    try {
      gl.autoClear = true;
      gl.setClearColor(0x000000, 0);
      gl.setRenderTarget(this.rt);
      gl.render(this.scene, this.cam);
    } finally {
      beards.forEach((col, i) => col.copy(beardWas[i]));
      leaveStudio(this.host.probeOn());
      frozen.forEach((s, i) => { s.autoUpdate = was[i][0]; s.needsUpdate = was[i][1]; });
      gl.setRenderTarget(prevRt);
      gl.setClearColor(prevClear, prevAlpha);
      gl.autoClear = prevAuto;
    }
    this.stats.shots++;
    this.stats.lastMs = performance.now() - t0;
    this.stats.maxMs = Math.max(this.stats.maxMs, this.stats.lastMs);
    await gl.readRenderTargetPixelsAsync(this.rt, 0, 0, W, H, this.buf!);
    return this.buf;
  }

  /** Warteschlange leer: Ziel, Schattenkarte und Lesepuffer freigeben (die beiden Figuren bleiben angezogen stehen, unsichtbar für die Welt) */
  rest() {
    this.rt?.dispose(); this.rt = null; this.buf = null;
    // Socket-Teile zurückgeben: der gemeinsame Bestand zählt nur, was jemand trägt
    for (const k of ['male', 'female'] as const) { this.chars[k]?.showGear(false); delete this.posed[k]; }
    const m = this.keyShadow?.shadow;
    if (m?.map) { m.map.dispose(); (m as unknown as { map: WebGLRenderTarget | null }).map = null; }
  }

  dispose() {
    this.rest();
    for (const k of ['male', 'female'] as const) { const c = this.chars[k]; if (c) { c.holder.removeFromParent(); c.dispose(); } delete this.chars[k]; }
    for (const l of this.lights) l.removeFromParent();
    this.lights = []; this.lightKey = ''; this.keyShadow = null;
  }
}
const tmpC = new Color();
/** Helligkeit eines Barts im Porträt (lineare Leuchtdichte der Bartfarbe → Faktor): dunkle Bärte deutlich tiefer, weiße eine Spur */
export const studioBeard = (lum: number): number => 0.4 + 0.42 * Math.min(1, Math.max(0, (lum - 0.03) / 0.3));
