// Patch 4.9.5b – Gesichter der Hero-Figuren.
//  • Gesichtsregler als weiche Felder (Gauß-Glocken um vermessene Punkte, keine Kanten): beim Laden für JEDES Hero-Netz gleich gerechnet (Körper,
//    Haar, Bart, Hut, Brille), damit Strähnen, Bart und Brille den Zügen folgen. Ersetzt die zu schwachen, kantigen Gesichtsziele der Dateien und
//    hängt zwei neue an (Gesichtsform, Augenabstand). Alle Netze tragen dann 20 Ziele – ein Programm wie vorher.
//  • Gesichts-Ebene je Figur (FaceUniforms für den Haut-Shader): Augen, Iris-Farbe, Brauen, Wimpern, Make-up, Zeichen, Lidschlag und Blick.
import { BufferAttribute, CanvasTexture, ImageBitmapLoader, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, NoColorSpace, SRGBColorSpace, Texture, Vector3, Vector4, type BufferGeometry, type Color } from 'three';
import type { Gender } from '../../data/characterParts';
import { HERO_FACE, BROW_SHAPES, FACE_CAN, FACE_MARKS, LIP_COLORS, SHADOW_COLORS, defaultPaint, type FacePaint, type HeroFaceGeo } from '../../data/heroFaceData';
import { HERO_FILE_KEYS, HERO_KEYS } from '../../data/heroWear';
import { markShared } from '../../render/dispose';
import type { FaceUniforms } from '../../render/toon';
import { drawFaceCanvas, faceSpecKey, newFaceSurface, type FaceCanvasSpec, type FaceSurface } from './faceCanvas';
import { rngOf } from './rig/faceRig';

const BASE = `${import.meta.env.BASE_URL}assets/characters/hero495/`;

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Gesichtsfelder

const K = Object.fromEntries(HERO_KEYS.map((k, i) => [k, i])) as Record<(typeof HERO_KEYS)[number], number>;
/** Ziele, die hier neu gerechnet werden (die Datei-Fassung wird ersetzt) */
const FIELD_KEYS = ['jaw', 'chin', 'cheek', 'eyeSize', 'eyeTilt', 'browHeight', 'browTilt', 'noseWidth', 'noseProfile', 'lips', 'mouthWidth', 'faceShape', 'eyeSpacing'] as const;

const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (dx: number, dy: number, dz: number, sx: number, sy: number, sz: number) => Math.exp(-0.5 * ((dx / sx) ** 2 + (dy / sy) ** 2 + (dz / sz) ** 2));

/**
 * Verschiebung (m) eines Punkts für ein Ziel bei Gewicht 1. Werte so gewählt, dass ±1 deutlich, aber anatomisch bleibt (Kiefer ±11 mm, Kinn ±9 mm,
 * Augen ±18 %, Gesichtslänge ±12 mm). Alle Glocken laufen weich aus – keine Kanten an Kiefer oder Wangen.
 */
function fieldAt(key: (typeof FIELD_KEYS)[number], f: HeroFaceGeo, x: number, y: number, z: number, out: [number, number, number]) {
  out[0] = out[1] = out[2] = 0;
  const sx = x < 0 ? -1 : 1, ax = Math.abs(x);
  const e = f.eye;
  // vorn im Gesicht (vor der Schädelmitte), weich
  const front = sstep(f.skull[1] - 0.012, f.skull[1] - 0.05, z);
  switch (key) {
    case 'jaw': {
      const w = gauss(ax - f.jaw[0], y - f.jaw[1], z - (f.skull[1] - 0.035), 0.032, 0.03, 0.06) * sstep(e.y - 0.012, e.y - 0.045, y);
      out[0] = sx * 0.011 * w; out[1] = -0.0015 * w;
      break;
    }
    case 'chin': {
      const w = gauss(x, y - (f.chin[1] + 0.006), z - f.chin[2], 0.021, 0.019, 0.035);
      out[1] = -0.0065 * w; out[2] = -0.0075 * w;
      break;
    }
    case 'cheek': {
      const w = gauss(ax - f.cheek[0], y - f.cheek[1], z - (e.z + 0.012), 0.022, 0.017, 0.03) * front;
      out[0] = sx * 0.0042 * w; out[1] = 0.0016 * w; out[2] = -0.0045 * w;
      break;
    }
    case 'eyeSize': {
      const w = gauss(ax - e.x, y - e.y, z - e.z, 0.0165, 0.0115, 0.02) * front;
      out[0] = (x - sx * e.x) * 0.18 * w; out[1] = (y - e.y) * 0.18 * w;
      break;
    }
    case 'eyeTilt': {
      // um die Augenmitte gedreht, außen hoch (≈ 9°)
      const w = gauss(ax - e.x, y - e.y, z - e.z, 0.0155, 0.011, 0.02) * front;
      const dx = x - sx * e.x, dy = y - e.y, th = 0.16 * sx;
      out[0] = -th * dy * w; out[1] = th * dx * w;
      break;
    }
    case 'eyeSpacing': {
      const w = gauss(ax - e.x, y - e.y, z - e.z, 0.019, 0.014, 0.022) * front;
      out[0] = sx * 0.0042 * w;
      break;
    }
    case 'browHeight': {
      const w = gauss(ax - 0.033, y - (e.y + 0.013), z - e.z, 0.026, 0.0095, 0.026) * front * sstep(e.y + 0.002, e.y + 0.0095, y);
      out[1] = 0.0048 * w;
      break;
    }
    case 'browTilt': {
      // Ausdruck: + ernst (innerer Ansatz tiefer, leicht zur Mitte), − freundlich (innen höher, außen etwas tiefer)
      const m = front * sstep(e.y + 0.0015, e.y + 0.008, y);
      const wi = gauss(ax - 0.016, y - (e.y + 0.012), z - e.z, 0.011, 0.0095, 0.022) * m;
      const wo = gauss(ax - 0.046, y - (e.y + 0.013), z - e.z, 0.012, 0.0095, 0.022) * m;
      out[0] = -sx * 0.0011 * wi; out[1] = -0.0036 * wi + 0.0013 * wo;
      break;
    }
    case 'noseWidth': {
      const w = gauss(x, y - (f.noseTip[1] + 0.003), z - (f.noseTip[2] + 0.012), 0.016, 0.012, 0.02);
      out[0] = x * 0.34 * w;
      break;
    }
    case 'noseProfile': {
      const w = gauss(x, y - (f.noseTip[1] + 0.011), z - f.noseTip[2], 0.0085, 0.021, 0.022) * front;
      out[1] = 0.0012 * w; out[2] = -0.0055 * w;
      break;
    }
    case 'lips': {
      const w = gauss(x, y - f.mouth.y, z - f.mouth.z, 0.018, 0.0085, 0.016);
      out[1] = (y - f.mouth.y) * 0.3 * w; out[2] = -0.0024 * w;
      break;
    }
    case 'mouthWidth': {
      const w = gauss(x, y - f.mouth.y, z - f.mouth.z, 0.022, 0.0095, 0.02);
      out[0] = x * 0.2 * w;
      break;
    }
    case 'faceShape': {
      // + lang und schmal, − rund und breit: Untergesicht dehnt sich nach unten (Hals geht weich mit), Mittelgesicht wird schmaler
      const yc = f.chin[1];
      const t = y > yc ? sstep(e.y - 0.008, yc, y) : sstep(yc - 0.055, yc, y);
      const fr = sstep(f.skull[1] + 0.02, f.skull[1] - 0.04, z);
      out[1] = -0.012 * t * fr;
      const wn = gauss(x, y - (e.y - 0.032), z - (f.skull[1] - 0.04), 0.07, 0.045, 0.09) * fr;
      out[0] = -x * 0.075 * wn;
      break;
    }
  }
}

function isIdentity(m: Matrix4) {
  const e = m.elements;
  for (let i = 0; i < 16; i++) if (Math.abs(e[i] - (i % 5 === 0 ? 1 : 0)) > 1e-5) return false;
  return true;
}

/** Grenzen der Felder (Punkte außerhalb bekommen nichts – spart Rechenzeit bei Kleidung) */
function nearFace(f: HeroFaceGeo, y: number, z: number) {
  return y > f.chin[1] - 0.09 && y < f.eye.y + 0.07 && z < f.skull[1] + 0.06;
}

/**
 * Gesichtsfelder in eine Hero-Geometrie schreiben: ersetzt die Datei-Ziele der Gesichtsregler (außer Ohren) und hängt die neuen an. Einmal je
 * (geteilter) Geometrie; Geometrien ohne die 18 Datei-Ziele bleiben unverändert. Lage im Raum des Körpernetzes (gleiche Bindung wie der Körper).
 */
export function applyFaceFields(geo: BufferGeometry, sex: Gender, toBody: Matrix4 | null = null) {
  const ud = geo.userData as { heroFace?: boolean };
  if (ud.heroFace) return;
  const list = geo.morphAttributes.position as BufferAttribute[] | undefined;
  if (!list || list.length !== HERO_FILE_KEYS) return;
  ud.heroFace = true;
  const f = HERO_FACE[sex];
  const pos = geo.attributes.position as BufferAttribute;
  const n = pos.count;
  const arrs = new Map<number, Float32Array>();
  for (const key of FIELD_KEYS) arrs.set(K[key], new Float32Array(n * 3));
  const o: [number, number, number] = [0, 0, 0];
  // Teile mit anderer Bindung als der Körper: Punkt in den Körperraum, Verschiebung zurück in den Raum des Teils
  const M = toBody && !isIdentity(toBody) ? toBody : null;
  const back = M ? new Matrix3().setFromMatrix4(M).invert() : null;
  const p = new Vector3(), d = new Vector3();
  for (let i = 0; i < n; i++) {
    p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    if (M) p.applyMatrix4(M);
    const x = p.x, y = p.y, z = p.z;
    if (!nearFace(f, y, z)) continue;
    for (const key of FIELD_KEYS) {
      fieldAt(key, f, x, y, z, o);
      if (o[0] === 0 && o[1] === 0 && o[2] === 0) continue;
      if (back) { d.set(o[0], o[1], o[2]).applyMatrix3(back); o[0] = d.x; o[1] = d.y; o[2] = d.z; }
      const a = arrs.get(K[key])!;
      a[i * 3] = o[0]; a[i * 3 + 1] = o[1]; a[i * 3 + 2] = o[2];
    }
  }
  const next = list.slice();
  for (const [k, a] of arrs) {
    const attr = new BufferAttribute(a, 3);
    if (k < next.length) next[k] = attr; else next[k] = attr;
  }
  geo.morphAttributes.position = next;
  geo.morphTargetsRelative = true;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Gesichts-Grundbild

const faceTex = new Map<Gender, Promise<Texture | null>>();
const faceDone = new Map<Gender, Texture | null>();

/** Gesichts-Grundbild eines Körpers (RGB = Haut ohne gemalte Augen/Brauen in sRGB, A = Lippenmaske), ohne Vormultiplizieren */
export function loadFaceTex(sex: Gender): Promise<Texture | null> {
  let p = faceTex.get(sex);
  if (!p) {
    p = new ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' } as ImageBitmapOptions)
      .loadAsync(`${BASE}face_${sex}.webp`)
      .then((bmp) => {
        const t = new Texture(bmp as unknown as HTMLImageElement);
        t.flipY = false;
        t.colorSpace = SRGBColorSpace;
        t.premultiplyAlpha = false;
        t.generateMipmaps = true;
        t.minFilter = LinearMipmapLinearFilter;
        t.magFilter = LinearFilter;
        t.anisotropy = heroAniso;
        t.needsUpdate = true;
        return markShared(t);
      })
      .catch((e) => { console.warn('Gesichts-Grundbild fehlt', e); return null; })
      .then((t) => { faceDone.set(sex, t); return t; });
    faceTex.set(sex, p);
  }
  return p;
}
export function faceTexReady(sex: Gender): Texture | null | undefined { return faceDone.get(sex); }

/** 4.9.5b: anisotrope Filterung der Hero-Karten (Höchstwert der Grafikkarte, vom Spiel gesetzt) */
let heroAniso = 8;
export function setHeroAnisotropy(a: number) { heroAniso = Math.max(1, a); }
export function heroAnisotropy() { return heroAniso; }

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Gesichts-Ebene je Figur

/** Uniforms der Gesichts-Ebene (aus = alle Figuren ohne Hero-Gesicht) */
export function newFaceUniforms(): FaceUniforms {
  return {
    on: { value: 0 }, tex: { value: null }, box: { value: new Vector4(0, 0, 1, 1) }, eyeC: { value: new Vector4() }, eyeShape: { value: new Vector4(0.012, 0.0044, 0.0044, 0) },
    iris: { value: new Vector4(0.3, 0.2, 0.12, 0.0054) }, gaze: { value: new Vector4(0, 0, 0, 0.36) }, brow: { value: new Vector4() }, browTh: { value: new Vector4() },
    browIn: { value: new Vector4() }, browOut: { value: new Vector4() }, browCol: { value: new Vector4(0.1, 0.07, 0.05, 0.5) },
    shadow: { value: new Vector4() }, lip: { value: new Vector4() }, mouth: { value: new Vector4() }, paint: { value: new Vector4() }, mark: { value: new Vector4() },
    can: { value: null }, eye2: { value: new Vector4(0.001, 0.4, 0, 0) }, stub: { value: new Vector4(0.05, 0.04, 0.035, 0) }, face2: { value: new Vector4(1, 1.5, 0, 0) },
  };
}

const hex = (h: string, out: [number, number, number]) => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(h) ? h.slice(1) : '808080', 16);
  // sRGB → linear (der Shader rechnet linear)
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  out[0] = lin((n >> 16) & 255); out[1] = lin((n >> 8) & 255); out[2] = lin(n & 255);
  return out;
};
const tmp: [number, number, number] = [0, 0, 0];

/** Block C2 – was die Gesichts-Leinwand außer der Bemalung braucht (fehlt es, bleibt das Gesicht wie bis 4.9.5: gemalte Brauen, keine Textur) */
export interface FaceExtra {
  /** Hautton (#rrggbb) */
  skin: string;
  /** getragener 3D-Bart ('' = keiner) */
  beard: string;
  /** ohne Frisur: kein Haaransatz-Schatten auf der Stirn */
  bald: boolean;
  /** Leinwand an (Aussehen aus dem Editor ab Block C2) */
  canvas: boolean;
  /** eigene Bartfarbe (linear), sonst die Haarfarbe */
  beardCol: Color | null;
}

/**
 * Zähler der Gesichts-Leinwände (Tests und Messung): `created` = je angelegte Zeichenfläche samt Textur, `live` = gerade vorhandene, `draws` =
 * Zeichenläufe. Eine Figur legt höchstens EINE Fläche an und zeichnet sie nur neu – nie je Änderung eine neue.
 */
export const faceCanvasStats = { created: 0, live: 0, draws: 0 };
/** Mindestabstand zweier Zeichenläufe einer Figur (ms): Regler-Ziehen zeichnet höchstens ~11-mal je Sekunde, der letzte Stand kommt immer an */
export const FACE_REDRAW_GAP_MS = 90;
let faceClock: () => number = () => performance.now();
/** Tests: eigene Uhr (ms); null = Wanduhr */
export function setFaceClock(f: (() => number) | null) { faceClock = f ?? (() => performance.now()); }

/** Gesichts-Ebene einer Figur: Aussehen setzen, Lidschlag und Blick führen */
export class HeroFace {
  readonly u = newFaceUniforms();
  private sex: Gender = 'male';
  private rnd: () => number;
  private gx = 0; private gy = 0; private tx = 0; private ty = 0; private gT = 0;
  // Block C2 – Gesichts-Leinwand: eine Zeichenfläche und eine Textur, beide wiederverwendet
  private surf: FaceSurface | null = null;
  private canTex: CanvasTexture | null = null;
  private res = 512;
  private readonly spec: FaceCanvasSpec = { sex: 'male', skin: '#E8BE96', brow: [0.1, 0.07, 0.05], paint: defaultPaint('male'), expr: 0, beard: '' };
  private want = '';
  private drawn = '';
  private nextAt = 0;
  private noSurface = false;
  constructor(seed: number) { this.rnd = rngOf(seed * 13 + 5); }

  /** Kantenlänge der Leinwand (512 Standard, 1024 für die Bühnen- und die Spielfigur); wirkt beim nächsten Zeichnen */
  setRes(px: number) {
    const r = px >= FACE_CAN.size ? FACE_CAN.size : 512;
    if (r === this.res) return;
    this.res = r;
    const had = !!this.canTex;
    // andere Größe = neuer Texturspeicher: die alte Fläche geht, die neue entsteht beim nächsten Zeichnen (einmal je Figur)
    this.dropCanvas();
    if (had || this.want) { this.drawn = ''; this.nextAt = 0; this.pump(); }
  }

  /** Leinwand wirklich vorhanden (für Tests und Messung) */
  get hasCanvas() { return !!this.canTex; }

  /**
   * Aussehen übernehmen (Geschlecht, Augenfarbe, Haarfarbe für Brauen, Bemalung; expr = Ausdruck −1 freundlich … 1 ernst). Mit `extra.canvas`
   * kommen Brauen, Narben, Bemalung, Tätowierungen, Wetterung und Stoppeln von der Gesichts-Leinwand.
   */
  set(sex: Gender, eyeHex: string, hair: Color, p: FacePaint, expr: number, extra?: FaceExtra) {
    this.sex = sex;
    const f = HERO_FACE[sex], u = this.u, e = f.eye;
    const t = faceDone.get(sex) ?? null;
    u.tex.value = t;
    u.on.value = t ? 1 : 0;
    u.box.value.set(f.box[0], f.box[1], 1 / f.box[2], 1 / f.box[3]);
    u.eyeC.value.set(-e.x, e.y, e.x, e.y);
    u.eyeShape.value.set(e.half, e.up, e.lo, 0);
    // Block C2: Auge der Frau 1,6 mm, des Mannes 1,0 mm hinter der Lidkante; Wimpern-/Oberlidschatten bei der Frau deutlicher
    u.eye2.value.x = sex === 'female' ? 0.0016 : 0.001;
    u.eye2.value.y = sex === 'female' ? 1 : 0.45;
    u.face2.value.y = f.chin[1];
    u.face2.value.w = f.skull[1] - 0.03;
    hex(eyeHex, tmp);
    u.iris.value.set(tmp[0], tmp[1], tmp[2], e.ir);
    const bs = BROW_SHAPES[Math.max(0, Math.min(BROW_SHAPES.length - 1, Math.round(p.browShape)))];
    const thick = 0.6 + 0.8 * p.browThick;
    u.brow.value.set(bs.arch, bs.peak, bs.edge, 0.55 + 0.45 * p.browThick);
    u.browTh.value.set(bs.thIn * thick, bs.thOut * thick, sex === 'female' ? 1 : 0, Math.max(-1, Math.min(1, expr)));
    u.browIn.value.set(f.brow.inX, f.brow.inY, f.brow.peakX, f.brow.peakY);
    u.browOut.value.set(f.brow.outX, f.brow.outY, 0, 0);
    // Block C2.5: echter Lippenspalt und gemalte Mundwinkel (vorher Mundmitte und eine zu schmale halbe Breite – Mundwinkel-Schatten lag 1 cm innen)
    u.mouth.value.set(f.mouth.seam, f.mouth.cx, f.mouth.up, f.mouth.lo);
    // Brauen und Wimpern: Haarfarbe, dunkler und satter (helles Haar bekommt sichtbare Brauen)
    const L = hair.r * 0.3 + hair.g * 0.59 + hair.b * 0.11;
    const k = L > 0.35 ? 0.42 : L > 0.12 ? 0.62 : 0.85;
    u.browCol.value.set(hair.r * k, hair.g * k * 0.95, hair.b * k * 0.9, p.lashes);
    hex(SHADOW_COLORS[Math.round(p.shadowCol)] ?? SHADOW_COLORS[0], tmp);
    u.shadow.value.set(tmp[0], tmp[1], tmp[2], p.shadow);
    hex(LIP_COLORS[Math.round(p.lipCol)] ?? LIP_COLORS[0], tmp);
    u.lip.value.set(tmp[0], tmp[1], tmp[2], p.lip);
    u.paint.value.set(p.liner, p.blush, p.freckles, sex === 'female' ? 0.5 : 0.2);
    const m = Math.round(p.mark);
    u.mark.value.set(m, p.markSide > 0.5 ? 1 : -1, m > 0 ? 1 : 0, FACE_MARKS[m]?.tattoo ? 1 : 0);
    // ---------- Block C2 ----------
    u.face2.value.x = extra?.bald ? 0 : 1;
    // Milchauge: 1 = linkes Auge der Figur (−x), 2 = rechtes (+x)
    const blind = Math.round(p.blind);
    u.eye2.value.z = blind === 1 ? -1 : blind === 2 ? 1 : 0;
    if (!extra || !extra.canvas) {
      this.want = '';
      this.dropCanvas();
      u.stub.value.w = 0;
      return;
    }
    // Stoppeln in der Bartfarbe (wie die Brauen dunkler und satter als das Haar)
    const bc = extra.beardCol ?? hair;
    const Lb = bc.r * 0.3 + bc.g * 0.59 + bc.b * 0.11;
    const kb = Lb > 0.35 ? 0.4 : Lb > 0.12 ? 0.58 : 0.8;
    u.stub.value.set(bc.r * kb, bc.g * kb * 0.95, bc.b * kb * 0.9, sex === 'male' && (Math.round(p.stubble) > 0 || extra.beard !== '') ? 1 : 0);
    const s = this.spec;
    s.sex = sex;
    s.skin = extra.skin;
    s.brow[0] = hair.r * k; s.brow[1] = hair.g * k * 0.95; s.brow[2] = hair.b * k * 0.9;
    Object.assign(s.paint, p);
    s.expr = Math.max(-1, Math.min(1, expr));
    s.beard = sex === 'male' ? extra.beard : '';
    this.want = `${faceSpecKey(s)}|${this.res}`;
    this.pump();
  }

  /** Zeichnen, wenn sich das Bild geändert hat und die Ruhezeit um ist (sonst holt `update` es nach) */
  private pump() {
    if (!this.want || this.want === this.drawn || this.noSurface) return;
    const now = faceClock();
    if (this.canTex && now < this.nextAt) return;
    if (!this.surf) {
      this.surf = newFaceSurface(this.res);
      if (!this.surf) { this.noSurface = true; return; }
      faceCanvasStats.created++;
      faceCanvasStats.live++;
    }
    drawFaceCanvas(this.surf.ctx, this.res, this.spec);
    faceCanvasStats.draws++;
    if (!this.canTex) {
      const t = new CanvasTexture(this.surf.canvas as HTMLCanvasElement);
      t.colorSpace = NoColorSpace;
      t.premultiplyAlpha = true;
      t.generateMipmaps = true;
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.anisotropy = Math.min(4, heroAniso);
      this.canTex = t;
    }
    this.canTex.needsUpdate = true;
    this.drawn = this.want;
    this.nextAt = now + FACE_REDRAW_GAP_MS;
    const u = this.u;
    u.can.value = this.canTex;
    u.eye2.value.w = 1;
    u.face2.value.z = 1;
  }

  /** Leinwand und Textur freigeben (Figur ohne Leinwand-Aussehen, andere Größe, Abbau) */
  private dropCanvas() {
    const u = this.u;
    u.can.value = null;
    u.eye2.value.w = 0;
    u.face2.value.z = 0;
    this.drawn = '';
    if (this.canTex) { this.canTex.dispose(); this.canTex = null; }
    if (this.surf) {
      // Speicher der Zeichenfläche sofort zurückgeben (nicht erst mit der Speicherbereinigung)
      this.surf.canvas.width = 0; this.surf.canvas.height = 0;
      this.surf = null;
      faceCanvasStats.live--;
    }
  }

  /** Abbau der Figur: Leinwand und Textur freigeben */
  dispose() {
    this.want = '';
    this.dropCanvas();
  }

  /** Grundbild nachträglich geladen */
  refreshTex() {
    const t = faceDone.get(this.sex) ?? null;
    this.u.tex.value = t;
    this.u.on.value = t ? 1 : 0;
  }

  /**
   * Je Bild: Lidschlag (0 offen … 1 zu, aus der Mimik der Figur) und Blick – kleine, ruhige Blicksprünge (Sakkaden) um die Mitte, mit weichem
   * Nachziehen. `lookX/lookY` (−1 … 1) lenken den Blick zusätzlich (z. B. zur Kamera).
   */
  update(dt: number, blink: number, lookX = 0, lookY = 0) {
    if (this.want !== this.drawn) this.pump();
    this.gT -= dt;
    if (this.gT <= 0) {
      const r = this.rnd;
      this.gT = 0.7 + r() * 2.4;
      this.tx = (r() - 0.5) * 0.0026; this.ty = (r() - 0.5) * 0.0012;
      if (r() < 0.35) { this.tx = 0; this.ty = 0; }
    }
    const kx = 1 - Math.exp(-dt * 26);
    const wantX = this.tx + lookX * 0.0024, wantY = this.ty + lookY * 0.0014;
    this.gx += (wantX - this.gx) * kx; this.gy += (wantY - this.gy) * kx;
    const g = this.u.gaze.value;
    g.x = this.gx; g.y = this.gy; g.z = Math.max(0, Math.min(1, blink));
  }
}
