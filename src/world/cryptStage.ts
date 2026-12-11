// Patch 4.9.7a – Charakterwahl in einer kompakten Kathedralen-Krypta (eigenständige Bühne, nie Dateien aus dem Hafenpaket).
// Shader-sauber: die Krypta erbt die `EditorStage` (gleiche fünf Lichter, gleiches Hintergrund-Programm, gleiche Figuren-Programme) und baut
// Boden, Mauern, Pfeiler, Bögen, Fenster, Kerzen und Flammen aus EINER Material-Bauart – genau der des Editor-Bodens (`toon` mit Farb-,
// Normalen-, Rauheits- und Metallkarte, `plain`, doppelseitig, `real`); Steinbilder sind nur andere Karten, Farbe und Leuchten (Uniforms).
// Der Mondschacht und der Staub liegen als CSS/2D über dem Bild (ui/characterSelect.ts) – 0 eigene Programme.
// Licht: kühler Mond von oben durch das Fenster (Hauptlicht mit Schatten), warmes Kerzenflackern als seitliches Kantenlicht, dunkler, leicht
// glänzender Steinboden; die Kamera atmet; Maus ziehen dreht die Figur. `dispose()` gibt alles frei (Figur, Netze, Karten, Schattenkarte).

import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Mesh,
  MeshToonMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  type BufferGeometry,
  type Texture,
  Vector3,
} from 'three';
import { EditorStage, type StageLight } from './editorStage';
import { STAGE_RIG } from '../data/editorStudio';
import { toon, toonShared } from '../render/toon';
import { disposeObject } from '../render/dispose';
import { studioLamp } from '../render/studioLook';

/** vorab angelegt (kein neues Objekt je Bild) */
const _fw = new Vector3();

/** Maße der Krypta (Meter; Figur bei 0/0, Kamera auf +z, Blick nach −z) */
export const CRYPT = {
  floor: 18,
  backZ: -6.2,
  wallH: 8,
  /** Pfeiler: x, z */
  pillars: [[-2.9, 0.6], [2.9, 0.6], [-2.9, -2.4], [2.9, -2.4], [-2.9, -5.2], [2.9, -5.2]] as ReadonlyArray<readonly [number, number]>,
  pillarR: 0.34,
  /** Kerzenständer: x, z, Zahl der Kerzen */
  candles: [[-1.75, -0.95, 5], [1.95, -1.55, 4], [-2.25, -4.2, 3], [2.4, -4.6, 3]] as ReadonlyArray<readonly [number, number, number]>,
  /** Licht: Mond (Farbe, Stärke, Lage), Kerzen (Farbe, Grundstärke) */
  moon: { color: 0xb7c6ff, intensity: 2.6, pos: [0.9, 7.6, 2.0] as const },
  /** 4.9.7a-Polish: Kerzen-Fülllicht etwas näher vor Gesicht und Oberkörper (vorn rechts, Brusthöhe) und einen Hauch kräftiger */
  candle: { color: 0xffa04a, rim: 1.65, lantern: 1.6, lanternPos: [1.3, 1.5, 0.85] as const },
  /** 4.9.7a-Polish: Kamera rückt entlang der Blickachse um diesen Anteil näher an die Figur */
  camPull: 0.12,
  /** Spitzbogen-Fenster der Rückwand: Breite, Kämpferhöhe, Brüstung (Scheitel ≈ 3,6 m: die Figuren-Kamera sieht an der Rückwand bis etwa 4 m) */
  window: { w: 1.3, h: 1.45, sill: 1.2 },
} as const;

/** Bauart aller Krypta-Materialien = die des Editor-Bodens (gleicher Programm-Schlüssel); nur Karten, Farbe und Leuchten unterscheiden sich */
function cryptMat(maps: StoneMaps, color: number, emissive = 0x000000): MeshToonMaterial {
  const D = STAGE_RIG.deck;
  return toon({
    color, map: maps.color, normalMap: maps.normal, roughnessMap: maps.rough, metalnessMap: maps.rough,
    surface: 'plain', side: DoubleSide, roughness: D.rough, metalness: 0, rim: 0, real: 1, relief: 0, cavity: 0, envK: D.envK, unique: true, emissive,
  }) as MeshToonMaterial;
}

interface StoneMaps { color: Texture; normal: Texture; rough: Texture }

/** kleiner deterministischer Zufall (gleiches Bild bei jedem Öffnen) */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Steinkarten auf der Zeichenfläche (512²): `flags` = große, unregelmäßige Bodenplatten (glatt, leicht glänzend), `ashlar` = Quadermauerwerk.
 * Farbe (sRGB), Normale aus dem Höhenfeld (Fugen tief), Rauheit im G-Kanal (Platten 0,3 – 0,5, Fugen 0,95; B = 0 → kein Metall).
 */
function stoneMaps(kind: 'flags' | 'ashlar', seed: number, repeat: [number, number]): StoneMaps {
  const N = 512, r = rng(seed);
  const hgt = new Float32Array(N * N), col = new Uint8ClampedArray(new ArrayBuffer(N * N * 4)), rou = new Uint8ClampedArray(new ArrayBuffer(N * N * 4));
  // Zellen: Zeilen mit versetzten Steinen
  const rows = kind === 'flags' ? 4 : 8, cells: { y0: number; y1: number; xs: number[]; tone: number[] }[] = [];
  for (let j = 0; j < rows; j++) {
    const y0 = Math.round((j / rows) * N), y1 = Math.round(((j + 1) / rows) * N);
    const xs: number[] = [0], tone: number[] = [];
    let x = (kind === 'ashlar' && j % 2 ? -0.5 : -r() * 0.4) * (N / (kind === 'flags' ? 3 : 4));
    while (x < N) {
      x += (N / (kind === 'flags' ? 3 : 4)) * (0.7 + r() * 0.6);
      xs.push(Math.min(N, Math.max(0, Math.round(x))));
      tone.push(r());
    }
    tone.push(r());
    cells.push({ y0, y1, xs, tone });
  }
  const grout = kind === 'flags' ? 5 : 4;
  for (let y = 0; y < N; y++) {
    const c = cells[Math.min(rows - 1, Math.floor((y / N) * rows))];
    const dy = Math.min(y - c.y0, c.y1 - 1 - y);
    for (let x = 0; x < N; x++) {
      let k = 0;
      while (k < c.xs.length - 1 && x >= c.xs[k + 1]) k++;
      const dx = Math.min(x - c.xs[k], (c.xs[k + 1] ?? N) - 1 - x);
      const d = Math.min(dx, dy);
      const edge = Math.min(1, Math.max(0, (d - 1) / grout));
      const n = (Math.sin(x * 0.11 + y * 0.07 + c.tone[k] * 9) + Math.sin(x * 0.031 - y * 0.043 + c.tone[k] * 4)) * 0.25;
      const speck = r();
      const i = y * N + x;
      hgt[i] = edge * (0.85 + 0.15 * n) - (speck > 0.985 ? 0.12 : 0);
      const base = kind === 'flags' ? 52 + c.tone[k] * 26 : 70 + c.tone[k] * 30;
      const v = edge > 0.02 ? base * (0.88 + 0.12 * n) * (speck > 0.97 ? 0.82 : 1) : base * 0.32;
      col[i * 4] = v * 0.96; col[i * 4 + 1] = v * 0.97; col[i * 4 + 2] = v * 1.02; col[i * 4 + 3] = 255;
      const ro = edge > 0.02 ? (kind === 'flags' ? 0.3 + c.tone[k] * 0.2 : 0.62 + c.tone[k] * 0.2) : 0.96;
      rou[i * 4] = 255; rou[i * 4 + 1] = ro * 255; rou[i * 4 + 2] = 0; rou[i * 4 + 3] = 255;
    }
  }
  const nor = new Uint8ClampedArray(new ArrayBuffer(N * N * 4)), S = 2.4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = (xx: number, yy: number) => hgt[((yy + N) % N) * N + ((xx + N) % N)];
    const nx = (h(x - 1, y) - h(x + 1, y)) * S, ny = (h(x, y - 1) - h(x, y + 1)) * S;
    const l = Math.hypot(nx, ny, 1), i = (y * N + x) * 4;
    nor[i] = (nx / l * 0.5 + 0.5) * 255; nor[i + 1] = (ny / l * 0.5 + 0.5) * 255; nor[i + 2] = (1 / l * 0.5 + 0.5) * 255; nor[i + 3] = 255;
  }
  const tex = (data: Uint8ClampedArray<ArrayBuffer>, srgb: boolean) => {
    const cv = document.createElement('canvas');
    cv.width = N; cv.height = N;
    cv.getContext('2d')!.putImageData(new ImageData(data, N, N), 0, 0);
    const t = new CanvasTexture(cv);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 4;
    if (srgb) t.colorSpace = SRGBColorSpace;
    return t;
  };
  return { color: tex(col, true), normal: tex(nor, false), rough: tex(rou, false) };
}

/** Spitzbogen-Umriss (gotisch): Breite w, Kämpferhöhe h über y0; zwei Kreisbögen (Radius 0,8 · w) treffen sich im Scheitel */
function pointedArch(w: number, h: number, y0 = 0): Shape {
  const hw = w / 2, r = w * 0.8, cx = r - hw, n = 14;
  const s = new Shape();
  s.moveTo(-hw, y0);
  s.lineTo(-hw, y0 + h);
  const ta = Math.acos(-cx / r);
  for (let i = 1; i <= n; i++) { const th = Math.PI + (ta - Math.PI) * (i / n); s.lineTo(cx + r * Math.cos(th), y0 + h + r * Math.sin(th)); }
  const tb = Math.acos(cx / r);
  for (let i = 1; i <= n; i++) { const th = tb * (1 - i / n); s.lineTo(-cx + r * Math.cos(th), y0 + h + r * Math.sin(th)); }
  s.lineTo(hw, y0);
  s.lineTo(-hw, y0);
  return s;
}

/**
 * Mondglas (128 × 256, sRGB): oben bleiches Mondlicht mit Hof, nach unten tiefes Nachtblau, Butzen-Raster aus feinen Bleilinien und leichter
 * Schlierung – als `map` derselben Material-Bauart (kein neues Programm). UV der Extrusion = Meter des Umrisses (Breite w, Höhe hTot).
 */
function moonGlass(w: number, hTot: number): Texture {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const g = cv.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#c9d6f2'); sky.addColorStop(0.28, '#7f97c6'); sky.addColorStop(0.62, '#33466e'); sky.addColorStop(1, '#141d30');
  g.fillStyle = sky; g.fillRect(0, 0, 128, 256);
  const moon = g.createRadialGradient(44, 52, 2, 44, 52, 70);
  moon.addColorStop(0, 'rgba(240,244,255,0.85)'); moon.addColorStop(0.25, 'rgba(206,220,250,0.35)'); moon.addColorStop(1, 'rgba(206,220,250,0)');
  g.fillStyle = moon; g.fillRect(0, 0, 128, 256);
  const r = rng(77);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '10,16,30'},${0.04 + r() * 0.05})`; g.fillRect(r() * 128, r() * 256, 1 + r() * 6, 1 + r() * 14); }
  // Butzen-Raster (Rauten) aus dunklen Bleilinien
  g.strokeStyle = 'rgba(8,10,16,0.55)'; g.lineWidth = 1.4;
  for (let k = -256; k < 384; k += 22) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 128, 256); g.stroke();
    g.beginPath(); g.moveTo(k + 128, 0); g.lineTo(k, 256); g.stroke();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  // u = x / w + 0,5 (x von −w/2 bis w/2), v = y / hTot
  t.repeat.set(1 / w, 1 / hTot);
  t.offset.set(0.5, 0);
  return t;
}

export class CryptStage extends EditorStage {
  private readonly own: { geos: BufferGeometry[]; mats: MeshToonMaterial[]; tex: Texture[] } = { geos: [], mats: [], tex: [] };
  private readonly flames: Mesh[] = [];
  private t = 0;
  private built = false;

  constructor() {
    super();
    // Editor-Boden (rundes Deck) gegen die Krypta tauschen; Hintergrund: schlichter, fast schwarzer Verlauf (kein Hafen, keine Laternen)
    this.floor.removeFromParent();
    this.bgU.harbour.value = 0;
    this.autoSpin = false;
    this.yaw = 0.42;
    this.build();
    this.built = true;
    this.setLight('laterne');
    this.preset('ganz');
  }

  private keep<T extends BufferGeometry>(g: T): T { this.own.geos.push(g); return g; }
  private mat(m: MeshToonMaterial): MeshToonMaterial { this.own.mats.push(m); return m; }
  private put(geo: BufferGeometry, mat: MeshToonMaterial, x: number, y: number, z: number): Mesh {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  private build() {
    const C = CRYPT;
    const flags = stoneMaps('flags', 7, [C.floor / 2.2, C.floor / 2.2]);
    const ashlar = stoneMaps('ashlar', 19, [3, 2.4]);
    const ashlarP = stoneMaps('ashlar', 23, [1, 3]);
    this.own.tex.push(flags.color, flags.normal, flags.rough, ashlar.color, ashlar.normal, ashlar.rough, ashlarP.color, ashlarP.normal, ashlarP.rough);
    const floorM = this.mat(cryptMat(flags, 0x8a8f99));
    const wallM = this.mat(cryptMat(ashlar, 0x6a6e76));
    const wallFar = this.mat(cryptMat(ashlar, 0x3e4148));
    const pillarM = this.mat(cryptMat(ashlarP, 0x767a83));
    const trimM = this.mat(cryptMat(ashlarP, 0x55585f));
    const Wn = C.window, archR = Wn.w * 0.8, archCx = archR - Wn.w / 2, archTop = Wn.h + Math.sqrt(archR * archR - archCx * archCx);
    const glassTex = moonGlass(Wn.w, archTop);
    this.own.tex.push(glassTex);
    const glassM = this.mat(cryptMat({ color: glassTex, normal: ashlarP.normal, rough: ashlarP.rough }, 0xffffff, 0x3a5078));
    const leadM = this.mat(cryptMat(ashlarP, 0x0a0b0d));
    const waxM = this.mat(cryptMat(ashlarP, 0xd8cfb8, 0x2a1a08));
    const ironM = this.mat(cryptMat(ashlarP, 0x23262b));
    const flameM = this.mat(cryptMat(ashlarP, 0xffc27a, 0xffa24a));
    flameM.emissiveIntensity = 2.4;
    glassM.emissiveIntensity = 0.55;

    // Boden
    const fg = this.keep(new PlaneGeometry(C.floor, C.floor));
    fg.rotateX(-Math.PI / 2);
    this.put(fg, floorM, 0, 0, -2);
    // Rückwand mit Fensteröffnung (Spitzbogen) und Seitenwände
    const W = 9.6, H = C.wallH;
    const back = new Shape();
    back.moveTo(-W / 2, 0); back.lineTo(W / 2, 0); back.lineTo(W / 2, H); back.lineTo(-W / 2, H); back.lineTo(-W / 2, 0);
    back.holes.push(pointedArch(Wn.w, Wn.h, Wn.sill));
    const bg = this.keep(new ExtrudeGeometry(back, { depth: 0.6, bevelEnabled: false }));
    this.put(bg, wallM, 0, 0, C.backZ - 0.6);
    for (const sx of [-1, 1]) {
      const sg = this.keep(new BoxGeometry(0.6, H, 14));
      this.put(sg, wallFar, sx * 4.9, H / 2, -1.2);
    }
    // Fenster: Mondglas in der Laibung, davor Stab- und Maßwerk (Mittelpfosten bis in den Scheitel, zwei Seitenpfosten, Kämpfer-Riegel, Ring)
    const gg = this.keep(new ExtrudeGeometry(pointedArch(Wn.w, Wn.h), { depth: 0.04, bevelEnabled: false }));
    this.put(gg, glassM, 0, Wn.sill, C.backZ - 0.42);
    const zf = C.backZ - 0.32, mull = this.keep(new BoxGeometry(0.075, 1, 0.09));
    this.put(mull, leadM, 0, Wn.sill + archTop / 2, zf).scale.set(1, archTop, 1);
    for (const sx of [-1, 1]) {
      const x = sx * Wn.w * 0.26, top = Wn.h + Math.sqrt(archR * archR - (Math.abs(x) + archCx) ** 2) - 0.04;
      this.put(mull, leadM, x, Wn.sill + top / 2, zf).scale.set(0.8, top, 1);
    }
    const tr = this.keep(new BoxGeometry(Wn.w, 0.07, 0.09));
    for (const y of [Wn.h * 0.48, Wn.h]) this.put(tr, leadM, 0, Wn.sill + y, zf);
    const rose = this.keep(new TorusGeometry(Wn.w * 0.17, 0.032, 6, 28));
    this.put(rose, leadM, 0, Wn.sill + Wn.h + (archTop - Wn.h) * 0.42, zf);
    // Gewände: Steinrahmen um die Öffnung (Umriss mit Loch), 8 cm vor der Wand
    const frameShape = pointedArch(Wn.w + 0.34, Wn.h + 0.1, -0.17);
    frameShape.holes.push(pointedArch(Wn.w, Wn.h, 0));
    const frameGeo = this.keep(new ExtrudeGeometry(frameShape, { depth: 0.08, bevelEnabled: false }));
    this.put(frameGeo, trimM, 0, Wn.sill, C.backZ);
    // Pfeiler mit Sockel und Kapitell, Bögen längs der Seitenschiffe und ein Gurtbogen über dem Chor
    const pg = this.keep(new CylinderGeometry(C.pillarR, C.pillarR * 1.06, H, 16, 1));
    const base = this.keep(new BoxGeometry(C.pillarR * 2.6, 0.42, C.pillarR * 2.6));
    const cap = this.keep(new BoxGeometry(C.pillarR * 2.8, 0.36, C.pillarR * 2.8));
    for (const [x, z] of C.pillars) {
      const far = z < -4;
      this.put(pg, far ? trimM : pillarM, x, H / 2, z);
      this.put(base, trimM, x, 0.21, z);
      this.put(cap, trimM, x, 4.9, z);
    }
    const arch = this.keep(new TorusGeometry(1.5, 0.22, 8, 24, Math.PI));
    for (const sx of [-1, 1]) {
      for (const zc of [-0.9, -3.8]) {
        const a = this.put(arch, trimM, sx * 2.9, 5.08, zc);
        a.rotation.y = Math.PI / 2;
      }
    }
    const span = this.keep(new TorusGeometry(2.9, 0.26, 8, 32, Math.PI));
    this.put(span, trimM, 0, 5.08, -5.2);
    // Kerzenständer: eiserner Fuß, Teller, Wachskerzen, Flammen (leuchtend, flackern über die Lage)
    const stem = this.keep(new CylinderGeometry(0.035, 0.06, 1.0, 8));
    const dish = this.keep(new CylinderGeometry(0.28, 0.22, 0.05, 14));
    const wax = this.keep(new CylinderGeometry(0.035, 0.035, 1, 10));
    const flame = this.keep(new SphereGeometry(0.03, 10, 8));
    const R = rng(41);
    for (const [x, z, n] of C.candles) {
      this.put(stem, ironM, x, 0.5, z);
      this.put(dish, ironM, x, 1.02, z);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.5, rr = n > 1 ? 0.12 + R() * 0.06 : 0;
        const h = 0.14 + R() * 0.2, cx = x + Math.cos(a) * rr, cz = z + Math.sin(a) * rr;
        this.put(wax, waxM, cx, 1.045 + h / 2, cz).scale.set(1, h, 1);
        const f = this.put(flame, flameM, cx, 1.045 + h + 0.045, cz);
        f.scale.set(1, 2.1, 1);
        f.receiveShadow = false;
        f.userData.ph = R() * 10;
        this.flames.push(f);
      }
    }
    // Kerzen am Boden vor dem Chor
    for (let i = 0; i < 7; i++) {
      const x = -1.4 + i * 0.47 + (R() - 0.5) * 0.18, z = C.backZ + 0.55 + (R() - 0.5) * 0.3, h = 0.12 + R() * 0.28;
      this.put(wax, waxM, x, h / 2, z).scale.set(1.4, h, 1.4);
      const f = this.put(flame, flameM, x, h + 0.05, z);
      f.scale.set(1.2, 2.2, 1.2);
      f.receiveShadow = false;
      f.userData.ph = R() * 10;
      this.flames.push(f);
    }
  }

  /** Licht der Krypta (gleiche Lichter wie das Studio, nur Farben, Stärken und Lagen) – die Stimmung des Editors gilt hier nicht */
  override setLight(l: StageLight) {
    super.setLight(l);
    if (!this.built) return;
    const C = CRYPT;
    this.key.color.setHex(C.moon.color); this.key.intensity = C.moon.intensity;
    this.key.position.set(...C.moon.pos);
    this.back.color.setHex(C.candle.color); this.back.intensity = C.candle.rim;
    this.back.position.set(-3.4, 1.9, -1.8);
    this.fill.color.setHex(0x5b6c92); this.fill.intensity = 0.32;
    this.hemi.color.setHex(0x2c3446); this.hemi.groundColor.setHex(0x120e0b); this.hemi.intensity = 0.42;
    this.lantern.color.setHex(C.candle.color); this.lantern.intensity = C.candle.lantern;
    this.lantern.position.set(...C.candle.lanternPos);
    this.bgU.top.value.setHex(0x05070a); this.bgU.bottom.value.setHex(0x0b0e12);
    this.bgU.lamps.value = 0;
    studioLamp.night = 0.9;
  }

  /** Kamera atmet, Kerzen flackern (Lichtstärke und Flammengröße), Kantenlicht kühl */
  override update(dt: number) {
    super.update(dt);
    this.t += dt;
    const t = this.t, C = CRYPT;
    const fl = 0.86 + 0.08 * Math.sin(t * 7.3) + 0.05 * Math.sin(t * 13.1 + 1.7) + 0.03 * Math.sin(t * 23.7);
    this.back.intensity = C.candle.rim * fl;
    this.lantern.intensity = C.candle.lantern * (0.9 + 0.1 * Math.sin(t * 9.1 + 0.6) + 0.04 * Math.sin(t * 17.3));
    for (const f of this.flames) {
      const ph = f.userData.ph as number;
      f.scale.y = 2.1 + 0.35 * Math.sin(t * 11 + ph) + 0.2 * Math.sin(t * 19 + ph * 1.7);
    }
    toonShared.rimColor.value.setHex(0xa9bcff);
    toonShared.rimStrength.value = 0.34;
  }

  override frame(aspect: number, portrait: boolean, _panelFraction: number) {
    super.frame(aspect, portrait, portrait ? 0.34 : 0);
    const cam = this.camera, t = this.t;
    // näher heran: entlang der Blickachse bis zur Figurenachse (x = 0, z = 0) – Blickrichtung und Bildausschnitt bleiben gleich
    _fw.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (_fw.z < -1e-3) cam.position.addScaledVector(_fw, (cam.position.z / -_fw.z) * CRYPT.camPull);
    cam.position.x += Math.sin(t * 0.37) * 0.045 + Math.sin(t * 0.91) * 0.012;
    cam.position.y += Math.sin(t * 0.53 + 1.1) * 0.03;
  }

  /** Figur zeigen/verbergen (freier Platz „Neuer Charakter“) */
  showFigure(on: boolean) {
    if (this.char) this.char.holder.visible = on;
  }

  /** alles freigeben: Figur, eigene Netze, Materialien, Karten, Bühnen-Geometrie, Schattenkarte */
  dispose() {
    this.releaseKit();
    this.attachVfx(null);
    const c = this.char;
    if (c) { c.holder.removeFromParent(); c.dispose(); this.char = null; }
    for (const ch of [...this.scene.children]) {
      if (!(ch instanceof Mesh)) continue;
      ch.removeFromParent();
      disposeObject(ch);
    }
    for (const g of this.own.geos) g.dispose();
    for (const m of this.own.mats) m.dispose();
    for (const t of this.own.tex) t.dispose();
    this.own.geos.length = this.own.mats.length = this.own.tex.length = 0;
    this.flames.length = 0;
    this.floor.geometry.dispose();
    this.floorMat.dispose();
    this.ring.geometry.dispose();
    (this.ring.material as MeshToonMaterial).dispose();
    this.key.dispose();
  }
}
