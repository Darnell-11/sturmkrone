import {
  BackSide,
  Box3,
  CircleGeometry,
  Color,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshToonMaterial,
  Object3D,
  PerspectiveCamera,
  PointLight,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  SphereGeometry,
  Texture,
  TorusGeometry,
  Vector2,
  Vector3,
  Vector4,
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
import { markShared } from '../render/dispose';
import { FIT, camRise, fitFigure, type FigureExtent, type FreeRect } from '../data/stageFrame';
import type { DeckKit, DeckSet } from './deckSet';

export type { StageFocus, StagePose, StageLight } from '../data/editorStudio';


/** 4.9.5b: Figur ohne Oberteil und ohne Hose (nur Unterwäsche) */
export function undressed(look: CharacterLook): boolean {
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
  protected bgU!: { top: { value: Color }; bottom: { value: Color }; glow: { value: Color }; sea: { value: Color }; lamps: { value: number }; harbour: { value: number }; plate: { value: Texture }; plateU: { value: Vector4 }; plateT: { value: Vector2 }; uT: { value: number } };
  /** 6.0: Achterdeck mit Hafen im Rücken (Charakter-Editor und Inventar, `dress`) */
  private set: DeckSet | null = null;
  private plateK = 0;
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
      lamps: { value: 0 }, harbour: { value: 1 }, plate: { value: blank() }, plateU: { value: new Vector4(0, PLATE.scale, 0, 0) }, plateT: { value: new Vector2(PLATE.tanH, PLATE.tanV) }, uT: { value: 0 },
    };
    // Hintergrund (ein Programm wie zuvor): Abendhimmel mit Dunst und Nachglühen, dunkles Hafenwasser, ferne Laternen als weiche Lichtpunkte
    // samt Widerschein, leichte Vignette um die optische Achse. `harbour` 0 = der schlichte Verlauf (Face-Off).
    // 6.0: mit Achterdeck zeigt er das vorgerenderte, optisch unscharfe Bild des Hafens (`plate`); dasselbe Programm zeichnet Schatten und
    // Lichtschein des Decks (`backdropMat`).
    const bg = new Mesh(new SphereGeometry(40, 32, 16), backdropMat(this.bgU));
    bg.renderOrder = -1000;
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
    // 6.0: Socket-Teile bleiben auch ohne Kleidung sichtbar, solange der Kleiderschrank offen ist oder etwas anprobiert wird
    this.char.showGear(!naked || this.gearBare);
    this.setStyle(style, act === undefined ? this.act : act);
  }

  /** 4.9.5b: Unterwäsche-Zustand blendet Waffen und Laterne aus (Face-Off und Klassen-Vorschau schalten das ab) */
  protected bareUndressed = true;
  /** Block C2: Waffen-Vorschau des Editors – die Waffe liegt auch in Unterwäsche in der Hand bzw. im Holster (die Hüft-Laterne bleibt aus) */
  armBare = false;
  /** 6.0: Kleiderschrank offen bzw. Anprobe – Socket-Teile auch in Unterwäsche zeigen */
  gearBare = false;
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
    // 6.0: auch die Socket-Teile der Bühnen-Figur gehen zurück in den Bereich (`show` legt sie wieder an)
    this.char?.showGear(false);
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
    this.set?.setLight(l);
    if (this.kit) this.bgU.plate.value = this.kit.tex[l];
    studioLamp.night = L.lampGlow;
  }

  /**
   * 6.0: Achterdeck eines Prachtschiffs mit dem Hafen im Rücken aufbauen (Charakter-Editor und Inventar; Klassenvorschau und Face-Off
   * behalten ihre Bühne). Keine neuen Lichter, keine neuen Programme; der Hafen blendet weich ein.
   */
  dress(Set: typeof DeckSet, kit: DeckKit, mirror: boolean) {
    if (this.kit !== kit) {
      this.undress();
      this.kit = kit;
      this.set = new Set(kit, { floor: this.floor, backdrop: backdropMat, decalUniforms: () => ({ ...this.bgU, plate: { value: null }, plateU: { value: new Vector4(-1, 0, 0, 0) } }) });
      this.scene.add(this.set.group);
      this.plateK = 0;
    }
    this.set!.setMirror(mirror);
    this.setLight(this.light);
  }
  undress() {
    this.set?.dispose();
    this.set = null;
    this.kit = null;
    this.plateK = 0;
    this.bgU.plateU.value.x = 0;
    this.bgU.plate.value = blank();
  }
  private kit: DeckKit | null = null;

  /** Effekt-Pools der Welt (ausgeliehen) für Aura und Sturm-Erwachen; null = keine Effekte */
  attachVfx(vfx: AnimeVfxForge | null) { this.vfx = vfx; }

  /** Vorschau-Animation, danach zurück in die Grundhaltung */
  preview(kind: 'attack' | 'roll' | 'heavy') {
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
  zoomBy(d: number) { this.fitted = false; this.zoom = MathUtils.clamp(this.zoom + d, 0.16, 1.3); this.idleTime = 0; }

  /** Kamera-Voreinstellung: gleitet weich zu Zoom, Blickhöhe und Drehung (alte Namen: gesamt = ganz, kopf = gesicht) */
  preset(p: StageFocus | 'gesamt') {
    this.idleTime = 0;
    const f: StageFocus = p === 'gesamt' ? 'ganz' : p;
    this.camFocus = f;
    this.tiltT = 0;
    // Werte in data/editorStudio.ts: Blickhöhe fest (m) oder relativ zur gemessenen Augenhöhe der Figur
    const F = STAGE_FOCUS[f];
    this.fitted = f === 'ganz' || f === 'oberkoerper';
    this.zoom = F.zoom;
    this.lookY = F.fromHead === null ? F.y : this.headY() + F.fromHead;
    this.yawTarget = F.yaw;
  }

  /** Ohne Fahrt an den Zielwerten stehen (erstes Bild einer Bühne) */
  protected settle() { if (this.yawTarget !== null) { this.yaw = this.yawTarget; this.yawTarget = null; } this.snap = true; }
  private snap = false;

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
    if (this.set) {
      this.set.update(dt);
      this.bgU.uT.value += dt;
      this.plateK = Math.min(1, this.plateK + dt * 2.2);
      this.bgU.plateU.value.x = this.plateK * this.plateK * (3 - 2 * this.plateK);
    }
    const c = this.char;
    if (c) {
      if (this.fitted && (this.extT -= dt) <= 0) { this.extT = 0.33; this.measure(); }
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

  /** 6.0: „Ganzkörper“ und „Oberkörper“ passen sich der freien Fläche an, bis der Spieler selbst zoomt */
  private fitted = false;
  private readonly ext: FigureExtent = { top: 1.86, r: 0.45 };
  private extT = 0;
  /** Oberkante aufgesetzter Haut-Netze (Hüte) über der Augenhöhe, je Netz einmal gemessen */
  private readonly hatTop = new WeakMap<SkinnedMesh, number>();

  /** Ausmaß der Figur samt Hut, Schultern und Rückenteil (ohne das, was sie in den Händen hält) – dreimal je Sekunde, Teile laden nach */
  private measure() {
    const c = this.char;
    if (!c) return;
    const eye = this.headY(), o = this.tmpV.setFromMatrixPosition(c.holder.matrixWorld), ox = o.x, oy = o.y, oz = o.z;
    let top = eye - oy + 0.19, r = 0.42;
    const walk = (n: Object3D) => {
      if (!n.visible || n.name === 'J_Bip_R_Hand' || n.name === 'J_Bip_L_Hand') return;
      const m = n as Mesh, sk = n as SkinnedMesh;
      if (sk.isSkinnedMesh) {
        if (n.userData.heroSlot === 'hat') {
          let t = this.hatTop.get(sk);
          if (t === undefined) { sk.computeBoundingBox(); t = sk.boundingBox ? _box.copy(sk.boundingBox).applyMatrix4(sk.matrixWorld).max.y - eye : 0.2; this.hatTop.set(sk, t); }
          top = Math.max(top, eye + t - oy);
        }
      } else if (m.isMesh && m.geometry) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        _box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
        if (Number.isFinite(_box.max.y)) {
          top = Math.max(top, _box.max.y - oy);
          r = Math.max(r, Math.hypot(Math.max(Math.abs(_box.min.x - ox), Math.abs(_box.max.x - ox)), Math.max(Math.abs(_box.min.z - oz), Math.abs(_box.max.z - oz))) * 0.8);
        }
      }
      for (const k of n.children) walk(k);
    };
    walk(c.holder);
    // Atem und Haltung bewegen den Kopf um Millimeter: der Ausschnitt steht still, bis sich wirklich etwas ändert
    if (Math.abs(top - this.ext.top) > 0.025) this.ext.top = Math.min(3.2, top);
    if (Math.abs(r - this.ext.r) > 0.06) this.ext.r = Math.min(1.4, r);
  }

  /** Kamera: im Hochformat steht die Figur im oberen Bereich (unten liegt das Menü); `free` = gemessene freie Fläche des Editors */
  frame(aspect: number, portrait: boolean, panelFraction: number, free: FreeRect | null = null) {
    const cam = this.camera;
    cam.aspect = aspect;
    cam.fov = portrait ? 40 : 30;
    const base = portrait ? 7.4 : 6.6;
    if (free && this.fitted) {
      const up = this.camFocus === 'oberkoerper', top = this.ext.top;
      const f = fitFigure({ fov: cam.fov, aspect, base, free, y0: up ? (this.headY() - 0.07) * FIT.hips : 0, y1: top, r: up ? 0.3 : this.ext.r, fill: up ? FIT.oberkoerper : portrait ? FIT.ganzPortrait : FIT.ganz });
      this.zoom = f.zoom; this.lookY = f.lookY;
      if (this.snap) { this.cz = f.zoom; this.cy = f.lookY; this.snap = false; }
    }
    const dist = base * this.cz;
    const lookY = this.cy;
    // Umkreisen: der Abstand bleibt, die Kamera wandert auf einem Bogen nach oben bzw. unten
    const up = camRise(this.cz) + this.tilt * dist;
    cam.position.set(0, Math.max(0.08, lookY + up), dist * Math.cos(Math.min(0.6, Math.abs(this.tilt)) * 0.5));
    cam.lookAt(0, lookY, 0);
    // Figur nach oben bzw. links schieben, damit das Menü sie nicht verdeckt
    if (free) shiftView(cam, 0.5 - free.x - free.w / 2, 0.5 - free.y - free.h / 2);
    else if (portrait) shiftView(cam, 0, panelFraction * 0.5);
    else shiftView(cam, panelFraction * 0.5, 0);
    cam.updateProjectionMatrix();
  }
}

const _box = new Box3();

/** Uniforms des Hintergrund-Programms (Verlauf, Abendhafen, Hafenbild, Deckschatten) */
type BackdropU = Record<string, { value: unknown }>;

/** Hafenbild: halbe Öffnung (Tangens) waagerecht/senkrecht und Helligkeit des hellsten Punkts – dieselben Zahlen wie in `tools/gear600/plates.py` */
export const PLATE = { tanH: 0.975466, tanV: 0.487733, scale: 6 } as const;
let blankTex: DataTexture | null = null;
const blank = (): Texture => { if (!blankTex) { blankTex = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blankTex.needsUpdate = true; markShared(blankTex); } return blankTex; };

/** Das EINE Hintergrund-Programm der Bühnen (alle Verwendungen teilen Quelle, Seite und `transparent` = gleicher Schlüssel) */
function backdropMat(u: BackdropU): ShaderMaterial {
  return new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      uniforms: u,
      vertexShader: 'varying vec3 vP; varying vec3 vV; varying vec3 vD; varying vec2 vU; void main(){ vP = normalize(position); vU = uv; vD = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition; vec4 mv = modelViewMatrix * vec4(position,1.0); vV = mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 top, bottom, glow, sea; uniform float lamps, harbour; varying vec3 vP; varying vec3 vV;
        uniform sampler2D plate; uniform vec4 plateU; uniform vec2 plateT; uniform float uT; varying vec3 vD; varying vec2 vU;
        void main(){
          // Achterdeck (6.0): Schatten der Aufbauten (Rot) und warmer Schein der Hecklaternen (Grün) auf den Planken, vormultipliziert
          if (plateU.x < -0.5) {
            vec3 q = texture2D(plate, vU).rgb;
            gl_FragColor = vec4(vec3(1.0, 0.56, 0.24) * q.g * q.g * plateU.z, q.r * plateU.y);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }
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
            // Hafen im Rücken des Achterdecks: vorgerendertes, optisch unscharfes Bild (als vierte Wurzel abgelegt), das Wasser schimmert leise; dem festen
            // Blick entsprechend unendlich fern
            if (plateU.x > 0.0) {
              vec2 q = vec2(vD.x, vD.y) / max(-vD.z, 1e-3);
              q.x += step(q.y, 0.0) * sin(q.y * 460.0 + uT * 1.3) * sin(q.x * 90.0 - uT * 0.7) * 0.0016;
              vec3 p = texture2D(plate, 0.5 + 0.5 * vec2(q.x, -q.y) / plateT).rgb;
              p *= p; p *= p * plateU.y;
              // gegen Stufen in dunklen Himmeln
              p += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.004 * sqrt(max(p, vec3(1e-4)));
              c = mix(c, max(p, 0.0), plateU.x);
            }
            // Vignette um die optische Achse (nur der Hintergrund: die Figur bleibt klar)
            float va = length(vV.xy) / max(-vV.z, 1e-3);
            c *= 1.0 - 0.34 * smoothstep(0.14, 0.62, va);
          }
          gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
  });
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
