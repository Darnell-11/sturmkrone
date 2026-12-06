// Block C2 – Gesichts-Leinwand der Hero-Figuren: ALLE gezeichneten 2D-Details eines Gesichts auf EINER Zeichenfläche (eine Textur je Figur).
//  • links die Bemalung über dem Gesicht (gleiche Frontalprojektion wie das Grundbild, durchscheinend): Hautton-Zonen, Wetterung/Alter (Bräune,
//    Rötung, Flecken, Falten), Tätowierungen, Brauen aus einzelnen Härchen (fünf Stile, Kerbe), Kajal/Kriegsbemalung, Narben
//  • rechts das Datenfeld (deckend): R = Stoppel-Dichte (das Korn entsteht im Shader im Netzraum – 0 Clipping), G = Hals-Tinte,
//    B = Strähnen-Dichte der Leinwand-Bärte (Schnurrbart, Kinnbart: gerichtete Haare im Shader)
// Rein zeichnend (kein three.js): `drawFaceCanvas(ctx, size, spec)` malt aus einer Beschreibung; alles in Metern des Körpernetzes (y oben,
// +x = rechte Seite der Figur), deterministisch (eigener Zufall je Zug). Farben stehen im Wurzel-Raum (der Shader quadriert – dunkle Töne bleiben in
// 8 Bit fein gestuft), vormultipliziert. Die Fläche gehört der Figur (`HeroFace`), wird wiederverwendet und nie je Änderung neu angelegt.
import type { Gender } from '../../data/characterParts';
import { BROW_SHAPES, FACE_ALBEDO, FACE_CAN, FACE_TATTOOS, HERO_FACE, HERO_SKIN_REF, PAINT_COLORS, type FacePaint, type HeroFaceGeo } from '../../data/heroFaceData';

export type FaceCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface FaceSurface { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: FaceCtx }

/** Was die Leinwand zeigt (nur diese Werte lösen ein Neuzeichnen aus – Lidstrich, Lippen, Rouge usw. sind reine Uniforms) */
export interface FaceCanvasSpec {
  sex: Gender;
  /** Hautton (#rrggbb) */
  skin: string;
  /** Brauenfarbe, linear 0 … 1 */
  brow: [number, number, number];
  paint: FacePaint;
  /** Ausdruck −1 freundlich … 1 ernst (kippt die Brauen) */
  expr: number;
  /** getragener 3D-Bart ('' = keiner): weicher Stoppel-Saum darunter */
  beard: string;
}

let factory: ((size: number) => FaceSurface | null) | null = null;
/** Tests: eigene Zeichenfläche (Attrappe) statt OffscreenCanvas; null = Standard */
export function setFaceCanvasFactory(f: ((size: number) => FaceSurface | null) | null) { factory = f; }

/** Zeichenfläche anlegen (OffscreenCanvas, sonst ein Canvas-Element); null, wenn es keine gibt (Tests in Node ohne Attrappe) */
export function newFaceSurface(size: number): FaceSurface | null {
  if (factory) return factory(size);
  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const c = new OffscreenCanvas(size, size);
      const ctx = c.getContext('2d');
      if (ctx) return { canvas: c, ctx };
    }
    if (typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      if (ctx) return { canvas: c, ctx };
    }
  } catch { /* keine Zeichenfläche: das Gesicht bleibt ohne Leinwand */ }
  return null;
}

/** Kennung einer Beschreibung: gleiche Kennung = gleiches Bild (kein Neuzeichnen) */
export function faceSpecKey(s: FaceCanvasSpec): string {
  const p = s.paint, q = (x: number) => Math.round(x * 34), b = s.brow;
  return [
    s.sex, s.skin.toLowerCase(), Math.round(b[0] * 255), Math.round(b[1] * 255), Math.round(b[2] * 255), Math.round(p.browShape), q(p.browThick), Math.round(p.browCut),
    Math.round(p.stubble), Math.round(p.scar), Math.round(p.markSide), Math.round(p.warpaint), Math.round(p.paintCol), Math.round(p.tattoo), q(p.weather),
    Math.round(s.expr * 25), s.beard,
  ].join('|');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Helfer

type RGB = readonly [number, number, number];
const c01 = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sstep = (a: number, b: number, x: number) => { const t = c01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;

function hexLin(h: string): [number, number, number] {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(h) ? h.slice(1) : '808080', 16);
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
}
/** Leinwand-Farbe aus linearem RGB (Wurzel-Raum) */
function css(c: RGB, a = 1): string {
  return `rgba(${Math.round(Math.sqrt(c01(c[0])) * 255)},${Math.round(Math.sqrt(c01(c[1])) * 255)},${Math.round(Math.sqrt(c01(c[2])) * 255)},${c01(a).toFixed(3)})`;
}
const mul = (c: RGB, m: RGB): RGB => [c[0] * m[0], c[1] * m[1], c[2] * m[2]];
const REF = hexLin(HERO_SKIN_REF);
/**
 * Hautfarbe, wie sie im Gesicht wirklich steht (linear): Tönung der Hauttextur (wie im Material: Hautton ÷ Bezugston, höchstens 1,15) × mittlere
 * Farbe des Gesichts-Grundbilds. Alle Hauttöne der Leinwand (Rötung, Falten, Narben) sind Vielfache davon – so passen sie zu jedem Hautton.
 */
export function faceSkin(sex: Gender, skinHex: string): [number, number, number] {
  const s = hexLin(skinHex), a = FACE_ALBEDO[sex];
  return [Math.min(1.15, s[0] / REF[0]) * a[0], Math.min(1.15, s[1] / REF[1]) * a[1], Math.min(1.15, s[2] / REF[2]) * a[2]];
}

/** kleiner, fester Zufall (mulberry32) */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** weicher Fleck (Ellipse, zur Kante aus) */
function blob(ctx: FaceCtx, x: number, y: number, rx: number, ry: number, c: RGB, a: number) {
  if (a <= 0.003) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, css(c, a));
  g.addColorStop(0.5, css(c, a * 0.62));
  g.addColorStop(1, css(c, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** aktuellen Pfad ziehen: Breite w (m), nie dünner als 0,8 Pixel (dann entsprechend blasser) */
function stroke(ctx: FaceCtx, w: number, px: number, style: string, a = 1) {
  const min = 0.8 * px;
  ctx.lineWidth = Math.max(w, min);
  ctx.globalAlpha = c01(a * Math.min(1, w / min));
  ctx.strokeStyle = style;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Linienzug durch Punkte (x0, y0, x1, y1, …) als Pfad */
function poly(ctx: FaceCtx, pts: readonly number[], close = false) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  if (close) ctx.closePath();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Haut

/** dezenter Haut-Charakter: warme Wangen und Nase, etwas kühlere Partie unter den Augen (immer, sehr leise) */
function skinBase(ctx: FaceCtx, f: HeroFaceGeo, skin: RGB) {
  const e = f.eye;
  for (const sx of [-1, 1]) {
    blob(ctx, sx * (f.cheek[0] - 0.012), f.cheek[1] - 0.012, 0.03, 0.024, mul(skin, [1.1, 0.74, 0.68]), 0.15);
    blob(ctx, sx * e.x, e.y - 0.0095, 0.016, 0.0065, mul(skin, [0.74, 0.66, 0.74]), 0.11);
  }
  blob(ctx, 0, f.noseTip[1] + 0.004, 0.015, 0.014, mul(skin, [1.1, 0.72, 0.66]), 0.12);
  blob(ctx, 0, f.chin[1] + 0.012, 0.02, 0.013, mul(skin, [1.06, 0.8, 0.74]), 0.07);
}

/** Falte: weiche dunkle Furche in drei Breiten (Hof, Linie, Kern) */
function wrinkle(ctx: FaceCtx, px: number, skin: RGB, a: number, w: number, path: () => void) {
  if (a <= 0.01) return;
  const dark = css(mul(skin, [0.52, 0.38, 0.34]));
  path(); stroke(ctx, w * 3.4, px, dark, a * 0.2);
  path(); stroke(ctx, w * 1.7, px, dark, a * 0.45);
  path(); stroke(ctx, w * 0.75, px, css(mul(skin, [0.36, 0.25, 0.22])), a * 0.8);
}

/** Wetterung und Alter (0 jung und glatt … 1 wettergegerbt): Sonnenbräune, gerötete Wangen und Nase, Flecken, feine Falten */
function weathering(ctx: FaceCtx, f: HeroFaceGeo, skin: RGB, w: number, px: number, female: boolean) {
  const e = f.eye, m = f.mouth;
  blob(ctx, 0, e.y - 0.014, 0.07, 0.07, mul(skin, [0.8, 0.68, 0.58]), 0.24 * w);
  // müde, dunklere Partie unter den Augen
  for (const sx of [-1, 1]) blob(ctx, sx * e.x, e.y - 0.0105, 0.017, 0.0075, mul(skin, [0.62, 0.5, 0.5]), 0.3 * w);
  for (const sx of [-1, 1]) blob(ctx, sx * (f.cheek[0] - 0.01), f.cheek[1] - 0.012, 0.027, 0.021, mul(skin, [1.04, 0.6, 0.52]), 0.26 * w);
  blob(ctx, 0, f.noseTip[1] + 0.005, 0.014, 0.016, mul(skin, [1.05, 0.58, 0.5]), 0.28 * w);
  // Sonnen- und Altersflecken (nie auf Augen und Lippen)
  const r = rng(female ? 0x51ed7 : 0x51ed0);
  const n = Math.round(54 * w);
  const spot = mul(skin, [0.56, 0.41, 0.32]);
  for (let i = 0; i < n; i++) {
    const x = (r() * 2 - 1) * 0.058, y = e.y - 0.052 + r() * 0.1, rr = 0.00045 + r() * 0.00075, a = (0.22 + 0.3 * r()) * sstep(0, 0.6, w);
    if (Math.abs(Math.abs(x) - e.x) < e.half + 0.004 && Math.abs(y - e.y) < 0.009) continue;
    if (Math.abs(x) < m.half + 0.002 && y < m.up + 0.002 && y > m.lo - 0.002) continue;
    blob(ctx, x, y, rr, rr * (0.7 + 0.5 * r()), spot, a);
  }
  // Falten ab mittlerer Wetterung
  const a = 0.78 * sstep(0.12, 0.95, w);
  if (a <= 0.01) return;
  const lw = 0.00056;
  for (const sx of [-1, 1]) {
    const cx = sx * (e.x + e.half + 0.0025);
    // Krähenfüße
    for (let i = -1; i <= 1; i++) {
      const an = i * 0.44 - 0.08, len = 0.0062 + 0.0018 * (1 - Math.abs(i));
      wrinkle(ctx, px, skin, a * (i === 0 ? 1 : 0.8), lw, () => { ctx.beginPath(); ctx.moveTo(cx, e.y + i * 0.0011); ctx.quadraticCurveTo(cx + sx * len * 0.5, e.y + i * 0.0011 + Math.sin(an) * len * 0.35, cx + sx * Math.cos(an) * len, e.y + Math.sin(an) * len); });
    }
    // Linie unter dem Auge
    wrinkle(ctx, px, skin, a * 0.75, lw, () => { ctx.beginPath(); ctx.moveTo(sx * (e.x - 0.0095), e.y - 0.0072); ctx.quadraticCurveTo(sx * e.x, e.y - 0.0112, sx * (e.x + 0.0115), e.y - 0.0068); });
    // Nasen-Lippen-Falte und Mundwinkel
    wrinkle(ctx, px, skin, a, lw * 1.25, () => { ctx.beginPath(); ctx.moveTo(sx * 0.0142, f.noseTip[1] + 0.0015); ctx.quadraticCurveTo(sx * 0.0255, m.y + 0.011, sx * (m.half + 0.0075), m.y - 0.005); });
    wrinkle(ctx, px, skin, a * 0.7, lw, () => { ctx.beginPath(); ctx.moveTo(sx * (m.half + 0.003), m.y - 0.003); ctx.quadraticCurveTo(sx * (m.half + 0.0055), m.y - 0.008, sx * (m.half + 0.0045), m.y - 0.0125); });
    // Zornesfalte
    wrinkle(ctx, px, skin, a * 0.7, lw, () => { ctx.beginPath(); ctx.moveTo(sx * 0.0042, e.y + 0.0085); ctx.quadraticCurveTo(sx * 0.0052, e.y + 0.0135, sx * 0.0038, e.y + 0.0185); });
  }
  // Stirnfalten
  for (let i = 0; i < 3; i++) {
    const y = e.y + 0.0265 + i * 0.0072, half = 0.037 - i * 0.004;
    wrinkle(ctx, px, skin, a * (0.95 - i * 0.14), lw * 1.1, () => { ctx.beginPath(); ctx.moveTo(-half, y - 0.0006); ctx.bezierCurveTo(-half * 0.4, y + 0.0016, half * 0.4, y - 0.0012, half, y + 0.0004); });
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Brauen

/** Wuchs je Brauenstil auf der Leinwand: Dicke, Dichte, Haarlänge, Unordnung (Streuung der Richtung, Überstand über den Rand) */
const BROW_DRAW: Record<string, { th: number; dens: number; len: number; mess: number }> = {
  gerade: { th: 1, dens: 1, len: 1, mess: 1 },
  bogen: { th: 0.95, dens: 1.05, len: 0.9, mess: 0.7 },
  buschig: { th: 1.3, dens: 1.15, len: 1.45, mess: 2.2 },
  schmal: { th: 0.8, dens: 1.1, len: 0.75, mess: 0.5 },
  markant: { th: 1.15, dens: 1.3, len: 1.05, mess: 0.8 },
};

/** Brauen aus Härchen: gleiche Kurve wie die gemalten Brauen im Shader (Ansatz, Bogenspitze, Ende; Ausdruck kippt), Wuchs innen steil, außen flach */
function brows(ctx: FaceCtx, f: HeroFaceGeo, s: FaceCanvasSpec, px: number) {
  const p = s.paint, e = f.eye, b = f.brow;
  const bs = BROW_SHAPES[Math.max(0, Math.min(BROW_SHAPES.length - 1, Math.round(p.browShape)))];
  const D = BROW_DRAW[bs.id] ?? BROW_DRAW.gerade;
  // gezeichnete Brauen brauchen mehr Fläche als die gemalten des Shaders, um aus Spielentfernung gleich kräftig zu wirken
  // Frauenbrauen: schmaler und lichter (dieselben Stile, feinerer Wuchs), sonst wirken sie auf dem kleineren Gesicht aufgemalt
  const fem = s.sex === 'female';
  // Block C2.5: Frauenbrauen feiner (Band 1,02 → 0,9, Härchen dünner, Unterlage lichter)
  const thick = (0.6 + 0.8 * p.browThick) * (fem ? 0.9 : 1.35) * mix(1, D.th, fem ? 0.6 : 1);
  const thIn = bs.thIn * thick, thOut = bs.thOut * thick;
  const dens = (0.6 + 0.4 * p.browThick) * mix(1, D.dens, fem ? 0.5 : 1) * (fem ? 0.82 : 1);
  const pk = Math.max(0.05, Math.min(0.95, bs.peak));
  const expr = Math.max(-1, Math.min(1, s.expr));
  const yIn = b.inY - expr * 0.0026, yOut = b.outY + expr * 0.0006;
  const archH = (b.peakY - mix(b.inY, b.outY, pk)) * bs.arch;
  const edgePow = mix(1, 0.6, bs.edge);
  const yMid = (u: number) => {
    const uc = c01(u);
    const prof = Math.pow(Math.max(uc < pk ? Math.sin((1.5708 * uc) / pk) : Math.cos((1.5708 * (uc - pk)) / (1 - pk)), 1e-4), edgePow);
    return e.y + mix(yIn, yOut, uc) + archH * prof;
  };
  const th = (u: number) => mix(thIn, thOut, sstep(0.05, 1, c01(u))) * sstep(-0.06, 0.07, u) * (1 - 0.75 * sstep(0.78, 1.04, u));
  const ang = (u: number) => mix(1.25, 0.28, sstep(0, 0.28, u)) - 0.25 * sstep(0.7, 1, u);
  const xOf = (u: number) => b.inX + u * (b.outX - b.inX);
  const col = css(s.brow), colLight: RGB = [s.brow[0] * 1.35 + 0.004, s.brow[1] * 1.3 + 0.003, s.brow[2] * 1.25 + 0.002];
  const light = css(colLight);
  const hairs = Math.round((fem ? 520 : 760) * (0.55 + 0.6 * p.browThick) * D.dens * Math.sqrt((bs.thIn * D.th) / 0.004));
  for (const sx of [-1, 1]) {
    const r = rng(0xb20e + (sx > 0 ? 17 : 0) + Math.round(p.browShape) * 101);
    // Unterlage: weiches Band (hält die Braue auch aus der Ferne zusammen)
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) { const u = -0.03 + (1.08 * i) / 28; const x = sx * xOf(u), y = yMid(u) + th(u) * 0.42; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    for (let i = 28; i >= 0; i--) { const u = -0.03 + (1.08 * i) / 28; ctx.lineTo(sx * xOf(u), yMid(u) - th(u) * 0.46); }
    ctx.closePath();
    ctx.fillStyle = css(s.brow, Math.min(fem ? 0.4 : 0.72, 0.5 * dens));
    ctx.fill();
    // Härchen: Wurzel im Band (zur Unterkante hin dichter), Spitze in Wuchsrichtung
    for (let i = 0; i < hairs; i++) {
      const u = -0.03 + 1.07 * r(), t = r(), jit = r(), pick = r();
      const tu = th(u);
      if (pick > tu / Math.max(thIn, 1e-5) + 0.12) continue;
      const a = ang(u) + (jit - 0.5) * 0.42 * (fem ? Math.min(D.mess, 1.3) : D.mess);
      const y0 = yMid(u) + (t * t * 0.95 - 0.47) * tu, x0 = xOf(u);
      const top = yMid(u) + tu * 0.5 + 0.0005 * D.mess;
      let len = (0.002 + 0.0024 * r()) * (0.8 + 0.5 * (1 - c01(u))) * (fem ? Math.min(D.len, 1.15) * 0.85 : D.len);
      const sa = Math.sin(a);
      if (sa > 0.05) len = Math.min(len, Math.max(0.0005, (top - y0) / sa));
      ctx.beginPath();
      ctx.moveTo(sx * x0, y0);
      ctx.lineTo(sx * (x0 + Math.cos(a) * len), y0 + sa * len);
      stroke(ctx, fem ? 0.00016 + 0.0001 * jit : 0.00021 + 0.00013 * jit, px, pick < 0.14 ? light : col, Math.min(1, (0.55 + 0.45 * jit) * dens));
    }
    // Kerbe (alter Schnitt): ein schräger Streifen ohne Haar, darin eine blasse Narbenlinie
    const cut = Math.round(p.browCut);
    if ((cut === 1 && sx < 0) || (cut === 2 && sx > 0)) {
      const u = 0.63, x = sx * xOf(u), y = yMid(u), t = th(u) + 0.0026;
      const notch = () => { ctx.beginPath(); ctx.moveTo(x - sx * 0.0011, y - t * 0.62); ctx.lineTo(x + sx * 0.0011, y + t * 0.62); };
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      notch();
      ctx.lineCap = 'butt';
      stroke(ctx, 0.0015, px, '#000', 1);
      ctx.restore();
      notch();
      stroke(ctx, 0.0005, px, css(mul(faceSkin(s.sex, s.skin), [1.3, 1.12, 1.08])), 0.5);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Narben, Bemalung, Tätowierungen

/**
 * Narbe entlang eines Linienzugs: unregelmäßig breite Fläche mit auslaufenden Enden – geröteter Hof, Schattenkante an einer Seite, blasses,
 * leicht rosiges Narbengewebe (kein umrandeter Strich)
 */
function scarLine(ctx: FaceCtx, px: number, skin: RGB, pts: readonly number[], w: number, seed: number) {
  const r = rng(seed);
  // Mittellinie fein unterteilen und leicht verwackeln
  const cx: number[] = [], cy: number[] = [];
  const n = pts.length / 2;
  for (let i = 0; i < n - 1; i++) {
    const x0 = pts[i * 2], y0 = pts[i * 2 + 1], x1 = pts[i * 2 + 2], y1 = pts[i * 2 + 3];
    const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1e-6;
    for (let k = 0; k < 6; k++) {
      const t = k / 6, j = (i === 0 && k === 0) ? 0 : (r() - 0.5) * 0.0009;
      cx.push(x0 + dx * t - (dy / l) * j); cy.push(y0 + dy * t + (dx / l) * j);
    }
  }
  cx.push(pts[pts.length - 2]); cy.push(pts[pts.length - 1]);
  const m = cx.length;
  // halbe Breite je Punkt: zu den Enden spitz, dazwischen unruhig
  const hw: number[] = [];
  for (let i = 0; i < m; i++) { const t = i / (m - 1); hw.push(0.5 * w * (0.12 + 0.88 * Math.pow(Math.sin(Math.PI * t), 0.6)) * (0.8 + 0.4 * r())); }
  const shape = (k: number, ox: number, oy: number) => {
    ctx.beginPath();
    for (let pass = 0; pass < 2; pass++) for (let q = 0; q < m; q++) {
      const i = pass ? m - 1 - q : q, a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
      const tx = cx[b] - cx[a], ty = cy[b] - cy[a], l = Math.hypot(tx, ty) || 1e-6, s = pass ? -1 : 1;
      const x = cx[i] - (ty / l) * hw[i] * k * s + ox, y = cy[i] + (tx / l) * hw[i] * k * s + oy;
      if (pass === 0 && q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  const pale: RGB = [Math.min(1, skin[0] * 1.22 + 0.06), Math.min(1, skin[1] * 1.3 + 0.075), Math.min(1, skin[2] * 1.36 + 0.08)];
  const red = css(mul(skin, [1.0, 0.64, 0.6]));
  ctx.globalAlpha = 0.16; ctx.fillStyle = red; shape(4.2, 0, 0); ctx.fill();
  ctx.globalAlpha = 0.24; shape(2.6, 0, 0); ctx.fill();
  // Schattenkante: die Narbe liegt leicht vertieft
  ctx.globalAlpha = 0.5; ctx.fillStyle = css(mul(skin, [0.5, 0.34, 0.32])); shape(1.3, w * 0.16, -w * 0.2); ctx.fill();
  ctx.globalAlpha = 0.9; ctx.fillStyle = css(pale); shape(1, 0, 0); ctx.fill();
  ctx.globalAlpha = 0.35; ctx.fillStyle = css([Math.min(1, pale[0] * 1.12), Math.min(1, pale[1] * 1.12), Math.min(1, pale[2] * 1.12)]); shape(0.45, -w * 0.06, w * 0.08); ctx.fill();
  ctx.globalAlpha = 1;
  void px;
}

function scar(ctx: FaceCtx, f: HeroFaceGeo, skin: RGB, kind: number, sd: number, px: number) {
  const e = f.eye, m = f.mouth;
  if (kind === 1) {
    // senkrecht über Stirn, Braue und Auge bis auf die Wange (das Auge selbst zeichnet der Shader darüber)
    scarLine(ctx, px, skin, [sd * (e.x + 0.0035), e.y + 0.034, sd * (e.x + 0.0005), e.y + 0.014, sd * (e.x - 0.0015), e.y - 0.006, sd * (e.x + 0.002), e.y - 0.022, sd * (e.x + 0.0045), e.y - 0.035], 0.0024, 0x5ca1);
  } else if (kind === 2) {
    scarLine(ctx, px, skin, [sd * 0.059, f.cheek[1] + 0.008, sd * 0.045, f.cheek[1] - 0.01, sd * 0.03, f.cheek[1] - 0.034], 0.0026, 0x5ca2);
    // kurze Quernarben (genäht)
    for (let i = 0; i < 4; i++) {
      const t = 0.18 + i * 0.21, x = mix(0.059, 0.03, t), y = f.cheek[1] + mix(0.008, -0.034, t);
      poly(ctx, [sd * (x - 0.0026), y - 0.0017, sd * (x + 0.0026), y + 0.0017]);
      stroke(ctx, 0.0005, px, css(mul(skin, [0.55, 0.36, 0.33])), 0.45);
    }
  } else if (kind === 3) {
    // schräger Hieb über den Nasenrücken bis auf die Wange
    scarLine(ctx, px, skin, [-sd * 0.017, f.noseTip[1] + 0.031, -sd * 0.004, f.noseTip[1] + 0.0245, sd * 0.009, f.noseTip[1] + 0.019, sd * 0.021, f.noseTip[1] + 0.0105], 0.0021, 0x5ca3);
  } else if (kind === 4) {
    scarLine(ctx, px, skin, [sd * 0.0062, m.up + 0.013, sd * 0.0085, m.y + 0.001, sd * 0.0108, m.lo - 0.012], 0.002, 0x5ca4);
  }
}

/** Pinselstrich mit rauer Kante: mehrere versetzte Züge */
function brush(ctx: FaceCtx, px: number, c: RGB, a: number, w: number, seed: number, path: (jx: number, jy: number) => void) {
  const r = rng(seed);
  path(0, 0); stroke(ctx, w, px, css(c), a * 0.78);
  for (let i = 0; i < 3; i++) { path((r() - 0.5) * w * 0.3, (r() - 0.5) * w * 0.3); stroke(ctx, w * (0.45 + 0.3 * r()), px, css(c), a * 0.45); }
}

function warPaint(ctx: FaceCtx, f: HeroFaceGeo, kind: number, c: RGB, sd: number, px: number) {
  const e = f.eye, m = f.mouth;
  if (kind === 1) {
    // Piraten-Kajal: verschmierte Kohle rund um die Augen, unten kräftiger, mit kurzen Laufspuren
    for (const sx of [-1, 1]) {
      blob(ctx, sx * e.x, e.y - 0.0012, 0.0205, 0.0098, c, 0.88);
      blob(ctx, sx * (e.x + 0.001), e.y - 0.0052, 0.0165, 0.0062, c, 0.5);
      const r = rng(0xca7a + (sx > 0 ? 3 : 0));
      for (let i = 0; i < 3; i++) {
        const x = sx * (e.x - 0.007 + i * 0.006 + (r() - 0.5) * 0.002), y0 = e.y - 0.0065, len = 0.004 + r() * 0.0055;
        poly(ctx, [x, y0, x + sx * 0.0004, y0 - len]);
        stroke(ctx, 0.0011, px, css(c), 0.3);
      }
    }
  } else if (kind === 2) {
    // Augenband von Schläfe zu Schläfe
    const r = rng(0xba2d);
    ctx.beginPath();
    const N = 22;
    for (let i = 0; i <= N; i++) { const x = -0.09 + (0.18 * i) / N, y = e.y + 0.0102 + (r() - 0.5) * 0.0016 - 0.0022 * Math.abs(x / 0.09); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    for (let i = N; i >= 0; i--) { const x = -0.09 + (0.18 * i) / N; ctx.lineTo(x, e.y - 0.0118 + (r() - 0.5) * 0.002 + 0.002 * Math.abs(x / 0.09)); }
    ctx.closePath();
    ctx.fillStyle = css(c, 0.84);
    ctx.fill();
    // trockener Pinsel: feine helle Schlieren
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 7; i++) { const y = e.y - 0.0095 + r() * 0.018, x0 = -0.085 + r() * 0.09; poly(ctx, [x0, y, x0 + 0.03 + r() * 0.05, y + (r() - 0.5) * 0.0012]); stroke(ctx, 0.0005 + r() * 0.0005, px, '#000', 0.3); }
    ctx.restore();
  } else if (kind === 3) {
    // drei Fingerstriche je Wange
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
      brush(ctx, px, c, 0.9, 0.0034, 0x57e1 + i * 7 + (sx > 0 ? 50 : 0), (jx, jy) => poly(ctx, [sx * (0.02 + i * 0.0105) + jx, e.y - 0.0145 - i * 0.0018 + jy, sx * (0.0315 + i * 0.0125) + jx, e.y - 0.0395 - i * 0.003 + jy]));
    }
  } else if (kind === 4) {
    // Sturmzeichen: Strich senkrecht durch ein Auge, drei Punkte unter dem anderen, ein Strich am Kinn
    brush(ctx, px, c, 0.9, 0.0048, 0x57a1, (jx, jy) => poly(ctx, [sd * (e.x + 0.001) + jx, e.y + 0.036 + jy, sd * (e.x - 0.0005) + jx, e.y + jy, sd * (e.x + 0.0015) + jx, e.y - 0.04 + jy]));
    for (let i = 0; i < 3; i++) blob(ctx, -sd * (e.x - 0.006 + i * 0.006), e.y - 0.0125 - (i === 1 ? 0.0012 : 0), 0.0022, 0.0022, c, 0.95);
    brush(ctx, px, c, 0.9, 0.0042, 0x57a2, (jx, jy) => poly(ctx, [jx, m.lo - 0.0045 + jy, jx, f.chin[1] + 0.006 + jy]));
  }
}

/** Anker als Pfad (Höhe h, Mitte x/y) */
function anchorPath(ctx: FaceCtx, x: number, y: number, h: number) {
  const r = h * 0.1, top = y + h * 0.5, bot = y - h * 0.5;
  ctx.beginPath();
  ctx.moveTo(x + r, top - r); ctx.arc(x, top - r, r, 0, TAU);
  ctx.moveTo(x, top - 2 * r); ctx.lineTo(x, bot);
  ctx.moveTo(x - h * 0.2, y + h * 0.22); ctx.lineTo(x + h * 0.2, y + h * 0.22);
  ctx.moveTo(x - h * 0.33, y - h * 0.18); ctx.quadraticCurveTo(x - h * 0.29, bot, x, bot); ctx.quadraticCurveTo(x + h * 0.29, bot, x + h * 0.33, y - h * 0.18);
  ctx.moveTo(x - h * 0.42, y - h * 0.25); ctx.lineTo(x - h * 0.33, y - h * 0.12); ctx.lineTo(x - h * 0.24, y - h * 0.26);
  ctx.moveTo(x + h * 0.42, y - h * 0.25); ctx.lineTo(x + h * 0.33, y - h * 0.12); ctx.lineTo(x + h * 0.24, y - h * 0.26);
}

/** Kompassrose als Pfad (Radius r): Ring, vier lange und vier kurze Strahlen */
function compassPath(ctx: FaceCtx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r * 0.6, y); ctx.arc(x, y, r * 0.6, 0, TAU);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, dx = Math.cos(a), dy = Math.sin(a), qx = -dy, qy = dx, s = i === 1 ? 1.18 : 1;
    ctx.moveTo(x + dx * r * s, y + dy * r * s);
    ctx.lineTo(x + dx * r * 0.2 + qx * r * 0.15, y + dy * r * 0.2 + qy * r * 0.15);
    ctx.lineTo(x + dx * r * 0.2 - qx * r * 0.15, y + dy * r * 0.2 - qy * r * 0.15);
    ctx.closePath();
    const b = a + Math.PI / 4;
    ctx.moveTo(x + Math.cos(b) * r * 0.26, y + Math.sin(b) * r * 0.26); ctx.lineTo(x + Math.cos(b) * r * 0.72, y + Math.sin(b) * r * 0.72);
  }
}

/** Wellenlinie von (x0, y0) nach (x1, y1) mit n Bögen */
function wavePath(ctx: FaceCtx, x0: number, y0: number, x1: number, y1: number, amp: number, n: number) {
  const dx = (x1 - x0) / n, dy = (y1 - y0) / n, l = Math.hypot(dx, dy) || 1e-6, nx = -dy / l, ny = dx / l;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  for (let i = 0; i < n; i++) { const s = i % 2 ? -1 : 1; ctx.quadraticCurveTo(x0 + dx * (i + 0.5) + nx * amp * s, y0 + dy * (i + 0.5) + ny * amp * s, x0 + dx * (i + 1), y0 + dy * (i + 1)); }
}

/** Dreizack als Pfad (Höhe h, Mitte x/y, Spitzen oben) */
function tridentPath(ctx: FaceCtx, x: number, y: number, h: number) {
  const top = y + h * 0.5, bot = y - h * 0.5, w = h * 0.24, fork = y + h * 0.08;
  ctx.beginPath();
  ctx.moveTo(x, bot); ctx.lineTo(x, top);
  ctx.moveTo(x - w, top - h * 0.1); ctx.quadraticCurveTo(x - w, fork, x, fork); ctx.quadraticCurveTo(x + w, fork, x + w, top - h * 0.1);
  ctx.moveTo(x - w * 0.62, fork - h * 0.09); ctx.lineTo(x + w * 0.62, fork - h * 0.09);
  for (const s of [-1, 0, 1]) { const tx = x + s * w, ty = s === 0 ? top : top - h * 0.1; ctx.moveTo(tx - h * 0.05, ty - h * 0.08); ctx.lineTo(tx, ty); ctx.lineTo(tx + h * 0.05, ty - h * 0.08); }
}

const INK: RGB = [0.018, 0.032, 0.048];
/** Tinte unter der Haut: weicher Hof, satter Kern */
function ink(ctx: FaceCtx, px: number, w: number, path: () => void) {
  path(); stroke(ctx, w * 2.3, px, css(INK), 0.22);
  path(); stroke(ctx, w, px, css(INK), 0.86);
}

function faceTattoo(ctx: FaceCtx, f: HeroFaceGeo, kind: number, sd: number, px: number) {
  const e = f.eye, m = f.mouth;
  if (kind === 1) ink(ctx, px, 0.00085, () => anchorPath(ctx, sd * 0.0405, e.y - 0.032, 0.017));
  else if (kind === 2) ink(ctx, px, 0.0007, () => compassPath(ctx, 0, e.y + 0.0345, 0.0085));
  else if (kind === 3) {
    for (let i = 0; i < 3; i++) ink(ctx, px, 0.00085, () => wavePath(ctx, sd * (e.x + e.half + 0.004 + i * 0.0012), e.y + 0.003 - i * 0.0052, sd * (0.071 - i * 0.002), e.y - 0.021 - i * 0.0066, 0.0017, 5));
  } else if (kind === 4) ink(ctx, px, 0.00085, () => tridentPath(ctx, sd * 0.04, e.y - 0.0325, 0.021));
  else if (kind === 5) {
    for (let i = 0; i < 3; i++) blob(ctx, sd * (e.x + 0.0085 + i * 0.0021), e.y - 0.0112 - i * 0.0052, 0.0013, 0.0013, INK, 0.92);
    ink(ctx, px, 0.001, () => poly(ctx, [0, m.lo - 0.0055, 0, m.lo - 0.0155]));
    ink(ctx, px, 0.0008, () => poly(ctx, [-0.0045, m.lo - 0.0085, -0.0045, m.lo - 0.0135]));
    ink(ctx, px, 0.0008, () => poly(ctx, [0.0045, m.lo - 0.0085, 0.0045, m.lo - 0.0135]));
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Datenfeld: Stoppeln (R) und Hals-Tinte (G)

/**
 * Weiche Fläche im Datenfeld: der Pfad wird außerhalb der Fläche gezeichnet, sein Schatten (weichgezeichnet) fällt hinein. `add` = Dichte dazu
 * (Rot), sonst weg (Schwarz). `sx` = Pixel je Meter, `size` = Kantenlänge der Fläche.
 */
function soft(ctx: FaceCtx, size: number, sx: number, blurM: number, a: number, add: boolean, path: () => void, lineW = 0, blue = false) {
  const off = size * 2;
  ctx.save();
  // Blau (Strähnen-Dichte) kommt additiv dazu: Rot (Stoppeln) darunter bleibt erhalten
  if (blue) ctx.globalCompositeOperation = 'lighter';
  ctx.shadowColor = blue ? `rgba(0,0,255,${c01(a).toFixed(3)})` : add ? `rgba(255,0,0,${c01(a).toFixed(3)})` : `rgba(0,0,0,${c01(a).toFixed(3)})`;
  ctx.shadowBlur = blurM * sx;
  ctx.shadowOffsetX = off;
  ctx.shadowOffsetY = 0;
  ctx.translate(-off / sx, 0);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  path();
  if (lineW > 0) { ctx.lineWidth = lineW; ctx.stroke(); } else ctx.fill();
  ctx.restore();
}

/** Bartfläche: obere Grenze `up` von der Mitte nach außen (x, y …), unten bis zur Halslinie */
function beardArea(ctx: FaceCtx, up: readonly number[], neckY: number) {
  ctx.moveTo(-0.092, neckY);
  for (let i = up.length - 2; i >= 0; i -= 2) ctx.lineTo(-up[i], up[i + 1]);
  for (let i = 0; i < up.length; i += 2) ctx.lineTo(up[i], up[i + 1]);
  ctx.lineTo(0.092, neckY);
  ctx.closePath();
}

function stubble(ctx: FaceCtx, f: HeroFaceGeo, size: number, sx: number, style: number, beard: string) {
  const e = f.eye, m = f.mouth, cy = f.chin[1], nt = f.noseTip[1];
  // Oberkante von der Mitte nach außen: unter der Nase, um den Mundwinkel, in weichem Bogen über die Wange zur Kotelette
  const light = [0, nt - 0.0105, 0.012, nt - 0.0105, 0.021, m.up + 0.004, 0.031, m.y + 0.006, 0.046, m.y + 0.012, 0.064, m.y + 0.03, 0.092, m.y + 0.046];
  const heavy = [0, nt - 0.0095, 0.012, nt - 0.0095, 0.02, m.up + 0.0065, 0.029, m.y + 0.011, 0.04, m.y + 0.0165, 0.051, m.y + 0.0235, 0.061, m.y + 0.033, 0.07, m.y + 0.046, 0.078, m.y + 0.06, 0.092, Math.min(e.y - 0.006, m.y + 0.074)];
  const jaw = [0, m.lo - 0.004, 0.02, m.lo - 0.003, 0.034, m.y + 0.001, 0.05, m.y + 0.008, 0.07, m.y + 0.03, 0.092, m.y + 0.05];
  const lips = () => ctx.ellipse(0, m.y, m.half + 0.002, (m.up - m.lo) / 2 + 0.0012, 0, 0, TAU);
  const chin = () => ctx.ellipse(0, (m.lo + cy) / 2 + 0.002, 0.027, 0.021, 0, 0, TAU);
  const lip = () => ctx.ellipse(0, (nt - 0.0105 + m.up) / 2, 0.022, 0.0062, 0, 0, TAU);
  // Schnurrbart: Band über der Oberlippe, an den Mundwinkeln nach unten gezogen
  const moustache = () => poly2(ctx, [
    0, m.up + 0.0098, m.half * 0.55, m.up + 0.0092, m.half + 0.0035, m.up + 0.0035, m.half + 0.0075, m.y - 0.0035, m.half + 0.0085, m.lo - 0.004,
    m.half + 0.0035, m.lo - 0.003, m.half + 0.002, m.y - 0.0005, m.half * 0.7, m.up + 0.0012, 0, m.up + 0.0016,
    -m.half * 0.7, m.up + 0.0012, -(m.half + 0.002), m.y - 0.0005, -(m.half + 0.0035), m.lo - 0.003, -(m.half + 0.0085), m.lo - 0.004,
    -(m.half + 0.0075), m.y - 0.0035, -(m.half + 0.0035), m.up + 0.0035, -m.half * 0.55, m.up + 0.0092]);
  if (style === 1) {
    soft(ctx, size, sx, 0.0055, 0.6, true, () => beardArea(ctx, light, cy - 0.05));
    soft(ctx, size, sx, 0.004, 0.28, true, chin);
    soft(ctx, size, sx, 0.0025, 0.28, true, lip);
  } else if (style === 2) {
    // dichter Schatten: Wangen weich auslaufend, Kiefer, Kinn und Oberlippe satt
    soft(ctx, size, sx, 0.0085, 0.62, true, () => beardArea(ctx, heavy, cy - 0.072));
    soft(ctx, size, sx, 0.005, 0.38, true, () => beardArea(ctx, jaw, cy - 0.066));
    soft(ctx, size, sx, 0.004, 0.3, true, chin);
    soft(ctx, size, sx, 0.0025, 0.4, true, lip);
  } else if (style === 3) {
    // Anker-Bart: Schnurrbart, Fliege unter der Unterlippe und spitzer Kinnbart, der dem Kinn folgt; die Wangen bleiben glatt
    soft(ctx, size, sx, 0.0016, 0.98, true, moustache);
    soft(ctx, size, sx, 0.0015, 0.98, true, () => poly2(ctx, [-0.0052, m.lo - 0.0012, 0.0052, m.lo - 0.0012, 0.0036, m.lo - 0.0085, 0, m.lo - 0.012, -0.0036, m.lo - 0.0085]));
    soft(ctx, size, sx, 0.002, 0.98, true, () => poly2(ctx, [
      -0.0235, cy + 0.0165, -0.016, cy + 0.0125, -0.007, cy + 0.0142, 0, cy + 0.0168, 0.007, cy + 0.0142, 0.016, cy + 0.0125, 0.0235, cy + 0.0165,
      0.0215, cy + 0.003, 0.014, cy - 0.006, 0, cy - 0.0105, -0.014, cy - 0.006, -0.0215, cy + 0.003]));
    // feiner Schatten drumherum (nachgewachsen)
    soft(ctx, size, sx, 0.005, 0.2, true, () => beardArea(ctx, light, cy - 0.045));
  }
  // weicher Saum unter 3D-Bärten: das Netz läuft in Stoppeln aus statt hart auf der Haut zu enden
  if (beard === 'vollbart') {
    // Block C2 Feinschliff: das Netz liegt jetzt eng am Kiefer – darunter ein Stoppel-Übergang, der an Wange und Hals über ~1,5 cm ausläuft
    // Block C2.5: die Oberkante folgt der (weicheren) Wangenlinie des Netzes statt bis auf Augenhöhe vor das Ohr zu reichen (dort lag in der
    // Profil-Ansicht ein heller Stoppel-Kasten); zwei Lagen mit breiterem Auslauf, die äußere ganz leise
    const vbl = [0, nt - 0.0095, 0.012, nt - 0.0095, 0.02, m.up + 0.0065, 0.029, m.y + 0.011, 0.04, m.y + 0.0165, 0.051, m.y + 0.0245,
      0.061, m.y + 0.0315, 0.07, m.y + 0.035, 0.078, m.y + 0.0375, 0.092, m.y + 0.039];
    soft(ctx, size, sx, 0.007, 0.56, true, () => beardArea(ctx, vbl, cy - 0.052));
    // äußere Lage 6 mm über die Netzkante hinaus: unter den letzten einzelnen Haaren liegt ein Hauch Schatten statt glatter Haut
    const vbl2 = vbl.map((v, i) => (i % 2 && vbl[i - 1] >= 0.04 ? v + 0.006 : v));
    soft(ctx, size, sx, 0.02, 0.26, true, () => beardArea(ctx, vbl2, cy - 0.04));
  }
  else if (beard === 'kinnbart' || beard === 'schnurrbart') strandBeard(ctx, f, size, sx, beard);
  else if (beard === 'koteletten') { for (const s of [-1, 1]) soft(ctx, size, sx, 0.0035, 0.55, true, () => ctx.rect(s > 0 ? 0.06 : -0.092, m.y + 0.004, 0.032, e.y - 0.006 - (m.y + 0.004))); }
  else if (beard === 'stoppeln') soft(ctx, size, sx, 0.005, 0.4, true, () => beardArea(ctx, light, cy - 0.05));
  // Lippen frei
  if (style > 0 || beard === 'vollbart' || beard === 'stoppeln') soft(ctx, size, sx, 0.0011, 1, false, lips);
}

/** glatter geschlossener Umriss durch Stützpunkte (x, y …): Mittelpunkte der Kanten als Ankerpunkte, Stützpunkte als Kontrollpunkte */
function smooth2(ctx: FaceCtx, pts: readonly number[]) {
  const n = pts.length / 2, X = (i: number) => pts[((i % n) + n) % n * 2], Y = (i: number) => pts[((i % n) + n) % n * 2 + 1];
  ctx.moveTo((X(-1) + X(0)) / 2, (Y(-1) + Y(0)) / 2);
  for (let i = 0; i < n; i++) ctx.quadraticCurveTo(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2);
  ctx.closePath();
}

/** Spiegelt eine rechte Hälfte (x ≥ 0, von oben-Mitte im Uhrzeigersinn bis unten-Mitte) zu einem geschlossenen Umriss */
function mirrored(half: readonly number[]): number[] {
  const out = half.slice();
  for (let i = half.length - 2; i >= 0; i -= 2) if (Math.abs(half[i]) > 1e-6) out.push(-half[i], half[i + 1]);
  return out;
}

/**
 * Block C2 Feinschliff – Schnurrbart und Kinnbart als dichte Strähnen-Fläche (Blau im Datenfeld). Das Haar selbst (fein gestrichelt, gerichtet:
 * über dem Mund schräg nach außen und unten, darunter zur Kinnspitze) entsteht im Gesichts-Shader; die Leinwand gibt Umriss und Dichte, die
 * Ränder laufen weich in einzelne Haare aus. Darunter ein leichter Stoppel-Schatten (Rot) als Wurzelzone.
 */
function strandBeard(ctx: FaceCtx, f: HeroFaceGeo, size: number, sx: number, beard: string) {
  const m = f.mouth, cy = f.chin[1], nt = f.noseTip[1];
  const top = nt - 0.0086;
  // Block C2.5: Lippen-Umriss aus den gemalten Maßen (face_male.webp): Ober- und Unterlippe als Parabel-Linse vom Mundwinkel (cx, cy) bis
  // zur Mitte (up / lo) – der Bart liegt auf dieser Kontur statt auf dem alten, zu schmalen Rechteck (Mundwinkel ±16,7 statt ±26,5 mm)
  const cx = m.cx, wy = m.cy;
  const lipU = (x: number) => wy + (m.up - wy) * Math.max(0, 1 - (x / cx) ** 2);
  const lipL = (x: number) => wy - (wy - m.lo) * Math.max(0, 1 - (x / cx) ** 2);
  // Piraten-Schnurrbart: voll über der Oberlippe (Philtrum-Kerbe oben), die Unterkante folgt der Oberlippe und hängt 1 mm darüber, die Spitzen
  // liegen AUSSERHALB der echten Mundwinkel und laufen abwärts aus
  const mous = mirrored([
    0, top - 0.0014, 0.0045, top, 0.0115, top - 0.0006, 0.019, m.up + 0.0058, cx + 0.0006, m.up + 0.002, cx + 0.0046, wy + 0.0008,
    cx + 0.006, wy - 0.0052, cx + 0.0058, wy - 0.0098, cx + 0.0036, wy - 0.0052, cx + 0.0008, wy + 0.0002, 0.0215, lipU(0.0215) - 0.0008, 0.012, lipU(0.012) - 0.001,
    0.005, lipU(0.005) - 0.0011, 0, m.up - 0.0012]);
  const lipPts: number[] = [];
  const LN = 8;
  for (let i = 0; i <= LN; i++) { const x = (cx + 0.0008) * (i / LN); lipPts.push(x, lipU(x * cx / (cx + 0.0008)) + 0.0002); }
  for (let i = LN - 1; i >= 1; i--) { const x = (cx + 0.0008) * (i / LN); lipPts.push(x, lipL(x * cx / (cx + 0.0008)) - 0.0002); }
  lipPts.push(0, m.lo - 0.0002);
  // lipPts läuft oben-Mitte → Winkel → unten (rechte Hälfte, Uhrzeigersinn)
  const lips = () => poly2(ctx, mirrored(lipPts));
  if (beard === 'schnurrbart') {
    soft(ctx, size, sx, 0.004, 0.3, true, () => smooth2(ctx, mous));
    soft(ctx, size, sx, 0.0026, 0.95, true, () => smooth2(ctx, mous), 0, true);
    soft(ctx, size, sx, 0.0028, 0.3, true, () => ctx.ellipse(0, (top + m.up) / 2, 0.013, 0.004, 0, 0, TAU), 0, true);
  } else {
    // Korsaren-Kinnbart: Schnurrbart (kürzere Spitzen) über Bänder AUSSEN an den Mundwinkeln in einen vollen, spitz zulaufenden Kinnbart;
    // unter der Unterlippe bleibt ein schmaler Hautstreifen (Unterlippe frei)
    const goat = mirrored([
      0, m.lo - 0.0024, 0.0075, lipL(0.0075) - 0.0026, 0.016, lipL(0.016) - 0.0018, cx - 0.0008, wy - 0.0016, cx + 0.0016, wy + 0.0032,
      cx + 0.0046, wy + 0.0006, cx + 0.0058, m.lo - 0.0058, 0.0244, cy + 0.0108, 0.017, cy + 0.0012, 0.0078, cy - 0.0052, 0, cy - 0.0088]);
    const mous2 = mirrored([
      0, top - 0.0014, 0.0045, top, 0.0115, top - 0.0006, 0.019, m.up + 0.0058, cx + 0.001, m.up + 0.0022, cx + 0.0044, wy + 0.0006,
      cx + 0.0036, wy - 0.0024, cx + 0.0006, wy + 0.0002, 0.0215, lipU(0.0215) - 0.0008, 0.012, lipU(0.012) - 0.001,
      0.005, lipU(0.005) - 0.0011, 0, m.up - 0.0012]);
    soft(ctx, size, sx, 0.0045, 0.3, true, () => { smooth2(ctx, goat); smooth2(ctx, mous2); });
    soft(ctx, size, sx, 0.0026, 0.95, true, () => smooth2(ctx, mous2), 0, true);
    soft(ctx, size, sx, 0.0032, 0.9, true, () => smooth2(ctx, goat), 0, true);
    soft(ctx, size, sx, 0.003, 0.25, true, () => ctx.ellipse(0, (m.lo + cy) / 2 - 0.003, 0.013, 0.011, 0, 0, TAU), 0, true);
  }
  // Lippen frei (alle Kanäle), entlang der echten Lippenkontur
  soft(ctx, size, sx, 0.0009, 1, false, lips);
}

/** geschlossener Linienzug als Teilpfad (ohne beginPath) */
function poly2(ctx: FaceCtx, pts: readonly number[]) {
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

function neckTattoo(ctx: FaceCtx, f: HeroFaceGeo, kind: number, sd: number, px: number) {
  const cy = f.chin[1];
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = 'rgb(0,255,0)';
  const w = Math.max(0.0014, 1.25 * px);
  if (kind === 6) { anchorPath(ctx, sd * 0.021, cy - 0.057, 0.03); stroke(ctx, w, px, g, 0.92); }
  else if (kind === 7) { compassPath(ctx, sd * 0.022, cy - 0.057, 0.0135); stroke(ctx, w * 0.9, px, g, 0.92); }
  else if (kind === 8) for (let i = 0; i < 3; i++) { wavePath(ctx, -0.052, cy - 0.047 - i * 0.0085, 0.052, cy - 0.047 - i * 0.0085, 0.0024, 9); stroke(ctx, w, px, g, 0.92); }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------------------------------------------------------------

/** Die ganze Leinwand aus einer Beschreibung zeichnen (Fläche `size` × `size`; alles wird überschrieben) */
export function drawFaceCanvas(ctx: FaceCtx, size: number, s: FaceCanvasSpec): void {
  const f = HERO_FACE[s.sex], p = s.paint, k = size / FACE_CAN.size;
  const skin = faceSkin(s.sex, s.skin);
  const sd = p.markSide > 0.5 ? 1 : -1;
  const tat = Math.round(p.tattoo);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'rgba(0,0,0,0)';
  ctx.clearRect(0, 0, size, size);

  // ---------- Gesicht (durchscheinend) ----------
  const F = FACE_CAN.face, S = (F.w * k) / f.box[2], px = 1 / S;
  ctx.save();
  ctx.beginPath();
  ctx.rect(F.x * k, F.y * k, F.w * k, F.h * k);
  ctx.clip();
  ctx.setTransform(S, 0, 0, -S, F.x * k - f.box[0] * S, (F.y + F.h) * k + f.box[1] * S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  skinBase(ctx, f, skin);
  if (p.weather > 0.02) weathering(ctx, f, skin, p.weather, px, s.sex === 'female');
  if (tat > 0 && !FACE_TATTOOS[tat]?.neck) faceTattoo(ctx, f, tat, sd, px);
  brows(ctx, f, s, px);
  const wp = Math.round(p.warpaint);
  if (wp > 0) warPaint(ctx, f, wp, hexLin(PAINT_COLORS[Math.round(p.paintCol)]?.hex ?? PAINT_COLORS[0].hex), sd, px);
  const sc = Math.round(p.scar);
  if (sc > 0) scar(ctx, f, skin, sc, sd, px);
  ctx.restore();

  // ---------- Datenfeld (deckend): R = Stoppeln, G = Hals-Tinte, B = Strähnen ----------
  const D = FACE_CAN.data;
  ctx.save();
  ctx.beginPath();
  ctx.rect(D.x * k, D.y * k, D.w * k, D.h * k);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(D.x * k, D.y * k, D.w * k, D.h * k);
  const Sx = (D.w * k) / FACE_CAN.dataW, Sy = (D.h * k) / FACE_CAN.dataH;
  ctx.setTransform(Sx, 0, 0, -Sy, D.x * k - FACE_CAN.dataX0 * Sx, (D.y + D.h) * k + (f.chin[1] - FACE_CAN.dataBelow) * Sy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const st = Math.round(p.stubble);
  if (s.sex === 'male' && (st > 0 || s.beard)) stubble(ctx, f, size, Sx, st, s.beard);
  if (tat > 0 && FACE_TATTOOS[tat]?.neck) neckTattoo(ctx, f, tat, sd, 1 / Sx);
  ctx.restore();
}
