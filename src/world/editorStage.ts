import {
  BackSide,
  CircleGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshToonMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { StyleId } from '../data/animations';
import { ROLES, STYLE_ANIMS } from '../data/animations';
import type { CharacterLook } from '../data/characterParts';
import { ACTION_STYLES, actionStyleOf } from '../data/actionStyles';
import type { CharacterAssets } from '../entities/character/assets';
import { Character } from '../entities/character/character';
import { weaponsFor } from '../entities/character/weapons';
import { holdHeroWeapon, heroWeaponOf } from '../entities/character/heroWeapons';
import type { ActionStyleId } from '../data/actionStyles';
import { GearAura } from '../graphics/gearAura';
import type { AnimeVfxForge } from '../graphics/animeVfxForge';
import { STAGE_FOCUS, STAGE_LIGHTING, STAGE_RIG, type StageFocus, type StageLight, type StagePose } from '../data/editorStudio';
import { shipDeckKit } from '../entities/ship/shipBuilder';
import { toon, toonShared } from '../render/toon';
import { studioLamp } from '../render/studioLook';
import { heroOutfit } from '../data/heroWear';

export type { StageFocus, StagePose, StageLight } from '../data/editorStudio';


/** 4.9.5b: Figur ohne Oberteil und ohne Hose (nur Unterwäsche) */
function undressed(look: CharacterLook): boolean {
  const o = heroOutfit(look);
  return !o.top && !o.legs;
}

/**
 * Studio für den Charakter-Editor. Block C1: die Figur steht auf den feuchten Planken eines Achterdecks im Abendhafen (dunkles Wasser, Dunst,
 * Nachglühen am Horizont, ferne Laternen), filmisches 3-Punkt-Licht mit enger 2048²-Schattenkarte.
 */
export class EditorStage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(32, 1, 0.1, 100);
  readonly focus = new Vector3(0, 1.0, 0);
  char: Character | null = null;
  yaw = 0.5;
  /** Zielwerte der Kamera; die sichtbaren (cz, cy) gleiten dorthin */
  zoom = 1;
  private lookY = 0.95;
  private cz = 1;
  private cy = 0.95;
  /** senkrechtes Umkreisen (Ziehen nach oben/unten): Höhe der Kamera über der Blickhöhe, Anteil des Abstands */
  private tilt = 0;
  private tiltT = 0;
  private yawTarget: number | null = null;
  private idleTime = 0;
  autoSpin = true;
  private style: StyleId = 'saebel';
  /** Schein hinter der Figur in der Farbe der Seltenheit des gezeigten Stücks */
  protected aura = new PointLight(0xffffff, 0, 6, 1.6);
  protected ring!: Mesh;
  /** 4.7D.1: Boden des Drehtellers (Face-Off und Klassen-Showcase blenden ihn aus bzw. ersetzen ihn) */
  protected floor!: Mesh;
  /** 4.6G: Laterne für die Nachtstimmung (immer da, nur die Stärke wechselt) */
  protected lantern = new PointLight(0xffb060, 0, 7, 1.8);
  protected key!: DirectionalLight;
  protected back!: DirectionalLight;
  protected fill!: DirectionalLight;
  protected hemi!: HemisphereLight;
  /** Hintergrund: Verlauf oben/unten; Block C1: `harbour` 1 = Abendhafen (Nachglühen `glow`, Wasser `sea`, ferne Laternen `lamps`), 0 = schlichter Verlauf */
  protected bgU!: { top: { value: Color }; bottom: { value: Color }; glow: { value: Color }; sea: { value: Color }; lamps: { value: number }; harbour: { value: number } };
  protected floorMat!: MeshToonMaterial;
  private camFocus: StageFocus = 'ganz';
  /** 4.6G: Haltung, Licht, Aura der Endgame-Ausrüstung, geliehene Effekt-Pools */
  pose: StagePose = 'hafen';
  light: StageLight = 'sonne';
  readonly gearAura = new GearAura();
  protected vfx: AnimeVfxForge | null = null;
  private fxT = 0;
  private gustT = 0;
  private readonly tmpC = new Color();
  private readonly tmpV = new Vector3();
  /** Leuchtfarbe des Kampfstils (beim Stilwechsel umgerechnet) */
  private readonly accent = new Color('#7FD8FF');

  constructor() {
    this.bgU = {
      top: { value: new Color(0x0d1624) }, bottom: { value: new Color(0x4a5568) }, glow: { value: new Color(0, 0, 0) }, sea: { value: new Color(0x070b14) },
      lamps: { value: 0 }, harbour: { value: 1 },
    };
    // Hintergrund (ein Programm wie zuvor): Abendhimmel mit Dunst und Nachglühen, dunkles Hafenwasser, ferne Laternen als weiche Lichtpunkte
    // samt Widerschein, leichte Vignette um die optische Achse. `harbour` 0 = der schlichte Verlauf (Face-Off).
    const bg = new Mesh(new SphereGeometry(40, 32, 16), new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: this.bgU,
      vertexShader: 'varying vec3 vP; varying vec3 vV; void main(){ vP = normalize(position); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 top, bottom, glow, sea; uniform float lamps, harbour; varying vec3 vP; varying vec3 vV;
        void main(){
          vec3 d = normalize(vP);
          vec3 c = mix(bottom, top, smoothstep(-0.3, 0.6, d.y));
          if (harbour > 0.5) {
            c = mix(bottom, top, sqrt(smoothstep(-0.02, 0.7, d.y)));
            // Nachglühen: schmales Band am Horizont, rechts (zur Seite des Hauptlichts) am stärksten
            float hl = max(length(d.xz), 1e-4);
            float side = max((d.x * 0.62 - d.z * 0.78) / hl, 0.0);
            // (nur ±3° hoch – darüber bleibt der Himmel tiefblau; ein Hauch Dunst trägt die Wärme ein Stück höher)
            c += glow * (exp(-d.y * d.y / 0.0032) * 0.85 + exp(-d.y * d.y / 0.03) * 0.07) * (0.12 + 0.88 * side * side * side);
            // Wasser: dunkel, zum Horizont hin Dunst und ein Rest Abendlicht
            c = mix(c, mix(c * 0.5, sea, 1.0 - smoothstep(-0.16, 0.0, d.y)), 1.0 - step(0.0, d.y));
            // ferne Hafenlaternen knapp über dem Horizont: kleine, unscharfe Lichtscheiben links und rechts der Figur (nie hinter dem Kopf),
            // darunter ihr langgezogener Widerschein im Wasser
            float a = atan(d.x, max(-d.z, 1e-4));
            for (int i = 0; i < 5; i++) {
              float fi = float(i);
              float ax = fi < 2.5 ? -0.52 + fi * 0.165 : 0.17 + (fi - 3.0) * 0.19;
              vec2 lp = vec2(ax + sin(fi * 2.4) * 0.02, 0.022 + 0.014 * sin(fi * 1.7 + 1.0));
              vec2 dd = vec2(a - lp.x, d.y - lp.y);
              float rd = 0.006 + 0.0035 * fract(fi * 0.618 + 0.3), dl = length(dd);
              float g = (1.0 - smoothstep(rd * 0.8, rd * 1.12, dl)) * 0.27 + exp(-dl * dl / 0.0022) * 0.035;
              float gr = exp(-dd.x * dd.x / 0.00035) * exp(-max(-d.y, 0.0) / 0.05) * (1.0 - step(0.0, d.y)) * 0.1;
              c += vec3(1.0, 0.62, 0.3) * (g + gr) * lamps * (0.7 + 0.3 * sin(fi * 5.1 + 0.6)) * step(0.0, -d.z);
            }
            // Vignette um die optische Achse (nur der Hintergrund: die Figur bleibt klar)
            float va = length(vV.xy) / max(-vV.z, 1e-3);
            c *= 1.0 - 0.34 * smoothstep(0.14, 0.62, va);
          }
          gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }));
    this.scene.add(bg);
    // Block C1 – Decksplanken: starres Netz mit einem PBR-Material in der Bauart der Hero-Waffen (gleiches Programm, kein neues), Karten des
    // Schiffsdecks (geteilt, kein neuer Upload); feucht-matt (der Abendhimmel spiegelt nur streifend), fängt den Schlagschatten der Figur
    const D = STAGE_RIG.deck, deck = shipDeckKit();
    this.floorMat = toon({
      color: 0x8e7a5a, map: deck.tex, normalMap: deck.pbr.normalMap ?? null, roughnessMap: deck.pbr.roughnessMap ?? null, metalnessMap: deck.pbr.roughnessMap ?? null,
      surface: 'plain', side: DoubleSide, roughness: D.rough, metalness: 0, rim: 0, real: 1, relief: 0, cavity: 0, envK: D.envK, unique: true,
    }) as MeshToonMaterial;
    const fg = new CircleGeometry(D.r, 72);
    fg.rotateX(-Math.PI / 2);
    {
      const p = fg.attributes.position, uv = fg.attributes.uv;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * D.uvPerM, p.getZ(i) * D.uvPerM);
    }
    const floor = new Mesh(fg, this.floorMat);
    floor.receiveShadow = true;
    this.floor = floor;
    // der goldene Ring des alten Drehtellers bleibt nur als Farbträger für `setAura` (nicht mehr in der Szene: kein Programm)
    const rim = new Mesh(new TorusGeometry(1.6, 0.03, 8, 72), toon({ color: 0xe3b04b, spec: 0.8, unique: true }));
    this.ring = rim;
    this.aura.position.set(-1.2, 1.4, -1.6);
    // Laterne vorn links in Brusthöhe: warmes Licht von der Seite, wie im nächtlichen Hafen
    this.lantern.position.set(...STAGE_RIG.lantern);
    this.scene.add(floor, this.aura, this.lantern);

    // Hauptlicht: seitlich von vorn, 39° hoch. Enge 2048²-Schattenkarte um die Figur (≈ 1,6 mm je Texel) mit kleinem Versatz – die Figur
    // beschattet sich selbst gestochen (Hutkrempe über den Augen, Haare auf Stirn und Nacken, Kragen, Arme), ohne Schatten-Akne
    const S = STAGE_RIG.shadow;
    const key = new DirectionalLight(0xffe2c2, 2.5);
    key.position.set(...STAGE_RIG.key);
    key.castShadow = true;
    key.shadow.mapSize.set(S.size, S.size);
    key.shadow.bias = S.bias;
    key.shadow.normalBias = S.normalBias;
    key.shadow.radius = S.radius;
    const sc = key.shadow.camera;
    sc.left = S.left; sc.right = S.right; sc.top = S.top; sc.bottom = S.bottom; sc.near = S.near; sc.far = S.far;
    // Kantenlicht von hinten (tiefes Meeresblau) und zurückhaltendes Fülllicht von der Gegenseite
    const back = new DirectionalLight(0x4f7dff, 2.1);
    back.position.set(...STAGE_RIG.back);
    const fill = new DirectionalLight(0x93a8cf, 0.5);
    fill.position.set(...STAGE_RIG.fill);
    const hemi = new HemisphereLight(0x8f9cc0, 0x4a3f38, 0.8);
    this.key = key; this.back = back; this.fill = fill; this.hemi = hemi;
    this.scene.add(key, back, fill, hemi);
    this.setLight(this.light);
  }

  /** Figur anzeigen (neu oder aktualisiert); `act` = Action-Stil (Spezialisierung) für die Meshy-Waffe, fehlt: Standard des Stils */
  show(assets: CharacterAssets, look: CharacterLook, style: StyleId, act?: ActionStyleId | null) {
    if (!this.char) {
      this.char = new Character(assets, look, true, true, true);
      this.scene.add(this.char.holder);
    } else this.char.setLook(look);
    // 4.9.5b: im Aussehens-Editor ohne Oberteil und Hose (Unterwäsche) weder Waffen noch Hüft-Laterne
    const naked = this.bareUndressed && undressed(look);
    this.bare = naked && !this.armBare;
    this.char.showLamp(!naked);
    this.setStyle(style, act === undefined ? this.act : act);
  }

  /** 4.9.5b: Unterwäsche-Zustand blendet Waffen und Laterne aus (Face-Off und Klassen-Vorschau schalten das ab) */
  protected bareUndressed = true;
  /** Block C2: Waffen-Vorschau des Editors – die Waffe liegt auch in Unterwäsche in der Hand bzw. im Holster (die Hüft-Laterne bleibt aus) */
  armBare = false;
  private bare = false;
  private act: ActionStyleId | null = null;

  setStyle(style: StyleId, act: ActionStyleId | null = this.act) {
    this.style = style;
    this.act = act;
    if (!this.char) return;
    // 4.9.5b, Block B: Meshy-Waffe der Spezialisierung auf Abruf (0 Bytes vor dem Hauptmenü; Bereich `hw:editor`); bis sie da ist, hält die
    // Figur einen leeren Platzhalter und tauscht ihn selbst (`onHeroWeaponLoaded`)
    holdHeroWeapon('editor', this.bare ? null : heroWeaponOf(style, act));
    this.kitHeld = !this.bare;
    const w = this.bare ? null : weaponsFor(style, { blade: '#C9D2DA', act }, true);
    this.char.hold('r', w ? w.right : null);
    this.char.hold('l', w ? w.left : null);
    this.applyPose(true);
  }

  private kitHeld = false;
  /** Bereich der Bühnen-Waffe verlassen (Editor zu): der Pool gibt frei, was sonst niemand braucht */
  releaseKit() {
    if (!this.kitHeld) return;
    this.kitHeld = false;
    holdHeroWeapon('editor', null);
  }

  /** Grundhaltung der gewählten Pose (Clip, Waffen, Ausdruck, Bereitschaft) */
  private idleClip(): string {
    return this.pose === 'hafen' ? ROLES.idle.clip : STYLE_ANIMS[this.style].idle.clip;
  }

  /** 4.6G: Haltung wechseln – Hafen (Klinge auf dem Rücken, lockerer Stand), Kampfbereitschaft, Sturm-Erwachen (Leuchten, Wind, Aura) */
  setPose(p: StagePose) {
    if (p === this.pose) return;
    this.pose = p;
    this.applyPose(false);
  }

  private applyPose(styleChange: boolean) {
    const c = this.char;
    if (!c) return;
    const accent = ACTION_STYLES[actionStyleOf(this.style)]?.accent ?? '#7FD8FF';
    this.accent.set(accent);
    c.sheathe(this.pose === 'hafen');
    c.setReady(this.pose === 'hafen' ? 0 : 1);
    // Block C2.5: Säbel in Kampfbereitschaft in der Fechthaltung (wie im Spiel mit gezogener Klinge)
    c.setFence(this.pose === 'kampf' && this.style === 'saebel' ? 1 : 0);
    c.setMood(this.pose === 'hafen' ? 'hafen' : this.pose === 'kampf' ? 'kampf' : 'entschlossen');
    c.setGlowColor(accent);
    c.playClip(this.idleClip(), { loop: true, fade: styleChange ? 0.2 : 0.35 });
    if (this.pose === 'erwachen') {
      // Druckwelle durch Mantel und Haar, dann bleibt ein Sturmwind
      this.tmpV.setFromMatrixPosition(c.holder.matrixWorld);
      c.kick(0, 2.5, 0);
      Character.blastAll(this.tmpV.x, this.tmpV.y + 0.2, this.tmpV.z - 0.8, 3, 6);
      this.burstAwaken(accent);
    }
  }

  /** 4.6G: Lichtstimmung (nur Stärken und Farben) */
  setLight(l: StageLight) {
    this.light = l;
    const L = STAGE_LIGHTING[l];
    this.key.color.setHex(L.key[0]); this.key.intensity = L.key[1];
    this.back.color.setHex(L.back[0]); this.back.intensity = L.back[1];
    this.fill.color.setHex(L.fill[0]); this.fill.intensity = L.fill[1];
    this.hemi.color.setHex(L.hemi[0]); this.hemi.groundColor.setHex(L.hemi[1]); this.hemi.intensity = L.hemi[2];
    this.lantern.intensity = L.lantern + L.accent;
    this.bgU.top.value.setHex(L.bgTop); this.bgU.bottom.value.setHex(L.bgBottom);
    this.bgU.glow.value.setHex(L.glow[0]).multiplyScalar(L.glow[1]);
    this.bgU.sea.value.setHex(L.sea);
    this.bgU.lamps.value = L.lamps;
    this.floorMat.color.setHex(L.floor);
    studioLamp.night = L.lampGlow;
  }

  /** Effekt-Pools der Welt (ausgeliehen) für Aura und Sturm-Erwachen; null = keine Effekte */
  attachVfx(vfx: AnimeVfxForge | null) { this.vfx = vfx; }

  /** Vorschau-Animation, danach zurück in die Grundhaltung */
  preview(kind: 'cheer' | 'attack' | 'wave' | 'roll' | 'heavy') {
    const c = this.char;
    if (!c) return;
    // Angriffe mit der Klinge in der Hand, danach zurück in die gewählte Haltung (Hafen: wieder auf den Rücken)
    const armed = kind === 'attack' || kind === 'heavy';
    if (armed) c.sheathe(false);
    const back = () => { if (armed) c.sheathe(this.pose === 'hafen'); c.playClip(this.idleClip(), { loop: true, fade: 0.3 }); };
    if (kind === 'attack') {
      const combo = STYLE_ANIMS[this.style].combo;
      let i = 0;
      const next = () => {
        if (i >= combo.length) { back(); return; }
        const s = combo[i++];
        c.playClip(s.clip, { loop: false, speed: s.speed, fade: 0.08, restart: true, onDone: next });
      };
      next();
    } else if (kind === 'heavy') {
      const h = STYLE_ANIMS[this.style].heavy;
      c.playClip(h.clip, { loop: false, speed: h.speed, restart: true, onDone: back });
    } else {
      c.play(kind, { loop: false, restart: true, onDone: back });
    }
  }

  rotate(dx: number, dy = 0) {
    this.yaw += dx * 0.01;
    // senkrecht: ein Stück über und unter die Figur (ganz von oben oder unten wirkt sie verzerrt)
    this.tiltT = MathUtils.clamp(this.tiltT - dy * 0.004, -0.25, 0.7);
    this.idleTime = 0; this.yawTarget = null;
  }
  zoomBy(d: number) { this.zoom = MathUtils.clamp(this.zoom + d, 0.16, 1.3); this.idleTime = 0; }

  /** Kamera-Voreinstellung: gleitet weich zu Zoom, Blickhöhe und Drehung (alte Namen: gesamt = ganz, kopf = gesicht) */
  preset(p: StageFocus | 'gesamt') {
    this.idleTime = 0;
    const f: StageFocus = p === 'gesamt' ? 'ganz' : p;
    this.camFocus = f;
    this.tiltT = 0;
    // Werte in data/editorStudio.ts: Blickhöhe fest (m) oder relativ zur gemessenen Augenhöhe der Figur
    const F = STAGE_FOCUS[f];
    this.zoom = F.zoom;
    this.lookY = F.fromHead === null ? F.y : this.headY() + F.fromHead;
    this.yawTarget = F.yaw;
  }

  /** Augenhöhe der Figur (Größe, Statur und Grundfigur verschieden) */
  private headY(): number {
    const h = this.char?.bones.head;
    if (!h) return 1.58;
    h.updateWorldMatrix(true, false);
    return this.tmpV.setFromMatrixPosition(h.matrixWorld).y + 0.07;
  }

  /** Schein in der Farbe eines Stücks (Seltenheit); null = aus */
  setAura(color: string | null) {
    this.auraTarget = color ? 3.2 : 0;
    if (color) { this.aura.color.set(color); (this.ring.material as MeshToonMaterial).color.set(color); } else (this.ring.material as MeshToonMaterial).color.set(0xe3b04b);
  }
  private auraTarget = 0;

  /** Sturm-Erwachen: aufsteigende Spirale, Funkenkranz und Druckring in der Farbe des Kampfstils */
  private burstAwaken(accent: string) {
    const v = this.vfx, c = this.char;
    if (!v || !c) return;
    const p = this.tmpV.setFromMatrixPosition(c.holder.matrixWorld);
    const col = this.tmpC.set(accent);
    v.spiral(p.x, p.y, p.z, 0.9, 2.4, col, 0.9, 3, 7);
    v.pressureRing(p.x, p.y + 0.05, p.z, 0, false, 1.4, col, 0.5);
    v.burst('spark', p.x, p.y + 1.1, p.z, 18, 3.5, col, { up: 2.2, size: 0.12, spread: 0.6 });
  }

  update(dt: number) {
    this.idleTime += dt;
    // Kamera gleitet zu den Zielwerten (unabhängig von der Bildrate)
    const k = 1 - Math.exp(-dt * 7);
    // Nahaufnahmen folgen dem Kopf (Atem, Blick, Größe)
    const FF = STAGE_FOCUS[this.camFocus];
    if (FF.follow && FF.fromHead !== null && this.char) this.lookY = this.headY() + FF.fromHead;
    this.cz += (this.zoom - this.cz) * k;
    this.cy += (this.lookY - this.cy) * k;
    this.tilt += (this.tiltT - this.tilt) * k;
    if (this.yawTarget !== null) {
      let d = (this.yawTarget - this.yaw) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
      this.yaw += d * k;
      if (Math.abs(d) < 0.01) this.yawTarget = null;
    } else if (this.autoSpin && this.idleTime > 4) this.yaw += dt * 0.25;
    this.aura.intensity += (this.auraTarget - this.aura.intensity) * k;
    const c = this.char;
    if (c) {
      c.holder.rotation.y = this.yaw;
      // 4.6F: im Studio immer volle Detailstufe (Atem, Blick, Stoff, Haar)
      Character.setViewer(null);
      // 4.6G: Sturmwind im Erwachen (Böen von vorn), sonst eine leichte Brise
      this.gustT += dt;
      const g = this.pose === 'erwachen' ? 5.5 + 2.5 * Math.sin(this.gustT * 1.7) : 0.6;
      Character.setWind(Math.sin(this.yaw) * -g * 0.3, -Math.cos(this.yaw) * g);
      c.update(dt);
    }
    // 4.6G: Effekte im Studio (geliehene Pools): Aura der Endgame-Ausrüstung und das Leuchten des Erwachens
    const fight = this.pose === 'hafen' ? 0 : 1;
    toonShared.gearGlow.value = GearAura.glowFor(this.gearAura.level, this.pose === 'erwachen' ? 1 : fight * 0.5);
    if (this.vfx && c) {
      this.vfx.fx.update(dt);
      this.gearAura.update(dt, c, this.vfx, this.pose === 'erwachen' ? 1 : fight * 0.5);
      if (this.pose === 'erwachen') {
        this.fxT -= dt;
        if (this.fxT <= 0) {
          this.fxT = 0.09;
          const p = this.tmpV.setFromMatrixPosition(c.holder.matrixWorld);
          const a = Math.random() * Math.PI * 2, r = 0.45 + Math.random() * 0.35;
          const col = this.accent;
          this.vfx.burst('spark', p.x + Math.sin(a) * r, p.y + 0.1 + Math.random() * 1.6, p.z + Math.cos(a) * r, 1, 0.6, col, { up: 2.4, size: 0.09, life: 0.55 });
          if (Math.random() < 0.25) this.vfx.burst('ember', p.x + Math.sin(a) * r * 0.6, p.y + 0.05, p.z + Math.cos(a) * r * 0.6, 1, 0.4, col, { up: 1.6, size: 0.1, life: 1.1 });
        }
      }
    }
    const L = STAGE_LIGHTING[this.light];
    toonShared.rimColor.value.setHex(L.rim[0]);
    toonShared.rimStrength.value = L.rim[1];
  }

  /** Kamera: im Hochformat steht die Figur im oberen Bereich (unten liegt das Menü) */
  frame(aspect: number, portrait: boolean, panelFraction: number) {
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = portrait ? 40 : 30;
    const dist = (portrait ? 7.4 : 6.6) * this.cz;
    const lookY = this.cy;
    // Umkreisen: der Abstand bleibt, die Kamera wandert auf einem Bogen nach oben bzw. unten
    const up = 0.35 * Math.min(1, this.cz + 0.2) + this.tilt * dist;
    cam.position.set(0, Math.max(0.08, lookY + up), dist * Math.cos(Math.min(0.6, Math.abs(this.tilt)) * 0.5));
    cam.lookAt(0, lookY, 0);
    // Figur nach oben bzw. links schieben, damit das Menü sie nicht verdeckt
    if (portrait) shiftView(cam, 0, panelFraction * 0.5);
    else shiftView(cam, panelFraction * 0.5, 0);
    cam.updateProjectionMatrix();
  }
}

/**
 * 4.9.5b: Bildausschnitt verschieben, ohne das Seitenverhältnis zu verbiegen. `setViewOffset` setzt `camera.aspect` auf
 * Gesamtbreite / Gesamthöhe – mit 1000 × 1000 wurde jede Bühne quadratisch gerechnet und auf breiten Fenstern in die Breite gezogen.
 * `fx`, `fy` = Verschiebung als Anteil der Bildbreite bzw. -höhe (positiv: Inhalt nach links bzw. oben).
 */
export function shiftView(cam: PerspectiveCamera, fx: number, fy: number) {
  const asp = Math.max(0.05, cam.aspect), W = 1000 * asp;
  cam.setViewOffset(W, 1000, fx * W, fy * 1000, W, 1000);
}
