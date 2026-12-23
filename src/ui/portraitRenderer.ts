// Update 6.0 · Porträts aus dem echten 3D-Rig für alle Fenster: Offiziere, Matrosen, Stadtleute, Spielfigur, Bosse.
//
// Ablauf: Die Oberfläche fragt `portraitUrl(gesicht)` – ist das Bild noch nicht entwickelt, kommt '' zurück, das Medaillon zeigt einen Scherenschnitt
// und das Gesicht wandert in die Warteschlange. `portraits.pump()` läuft einmal je Bild im Spiel und macht je Aufruf höchstens EINEN Schritt (laden ·
// anziehen · aufnehmen · entwickeln); mitten im Gefecht ruht sie. Fertige Bilder setzen sich selbst in alle Medaillons mit `data-portrait` ein.
// Gezeichnet wird in `graphics/portraitStudio.ts` über den vorhandenen Renderer mit den Figuren-Programmen der Welt (+0 Programme).
// Speicher: nur fertig gepackte Bilder (WebP, 320 × 320), höchstens `PORTRAIT_BUDGET`; Zeichenflächen und Ziele gehen nach getaner Arbeit frei.
// Großbildnisse (`tallFace`, 1 : 2, 560 × 1120): eigene Aufnahme für alles, was höher als ein Medaillon ist; höchstens `TALL_KEEP` zugleich im Vorrat.
// Entwickelt wird in Scheiben von `SLICE_MS` je Bild, deshalb stockt beim Öffnen eines Fensters nichts.

import type { CharacterLook } from '../data/characterParts';
import type { OfficerDef } from '../crew/crewOfficers';
import { officerLook, sailorLook } from '../crew/crewLooks';
import { RARITY_INFO } from '../crew/crewData';
import type { CrewRarity, Sailor } from '../crew/crewTypes';
import type { PortraitShot } from '../graphics/portraitStudio';

/** Obergrenze des Bild-Vorrats (Bytes der gepackten Bilder) */
export const PORTRAIT_BUDGET = 2 * 1024 * 1024;
/** So viele Großbildnisse bleiben höchstens im Vorrat (das älteste geht) */
export const TALL_KEEP = 2;
/** Rechenzeit je Bild beim Entwickeln (ms) */
const SLICE_MS = 3;

/** Ein Gesicht: Kennung (gleiche Kennung = gleiches Bild), Aussehen auf Abruf, Farbe des Kantenlichts */
export interface Face {
  key: string;
  look: () => CharacterLook | null;
  tone: string;
  mood?: PortraitShot['mood'];
  yaw?: number;
  zoom?: number;
  /** Hochformat 1 : 2 statt Medaillon */
  tall?: boolean;
}

/** Zeichner hinter der Warteschlange (das Spiel hängt das Atelier ein; Tests eine Attrappe) */
export interface PortraitPainter {
  load(look: CharacterLook): Promise<void>;
  /** Sind alle Teile des Aussehens da? `false` = die Wartezeit lief ab, das Bild zeigt die Figur ohne einzelne Stücke */
  whole?(look: CharacterLook): boolean;
  pose(shot: PortraitShot): boolean;
  shoot(shot: PortraitShot): Promise<Uint16Array | null>;
  rest(): void;
}

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Blickrichtung je Gesicht: mal links, mal rechts, nie frontal wie ein Passbild */
const turn = (key: string): number => { const h = hash(key); return (h & 1 ? 1 : -1) * (0.3 + ((h >>> 3) % 100) / 100 * 0.22); };

// ---------------------------------------------------------------- Entwickeln (rein, ohne DOM)

let HALF: Float32Array | null = null;
/** Halbe Genauigkeit → Zahl (Tabelle, 256 KB, nur während entwickelt wird) */
function halfTable(): Float32Array {
  if (HALF) return HALF;
  const t = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const s = i & 0x8000 ? -1 : 1, e = (i >> 10) & 31, m = i & 1023;
    t[i] = e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? 0 : s * 65504) : s * (1 + m / 1024) * 2 ** (e - 15);
  }
  return (HALF = t);
}
const srgb = new Uint8ClampedArray(4097);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; srgb[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); }

/**
 * Filmkurve (ACES wie im Spielbild) auf Halbfloat-Pixel, dabei 2 × 2 → 1 verkleinert (das ist die Kantenglättung). `src` steht auf dem Kopf (WebGL),
 * `out` ist RGBA 8 Bit mit W/2 × H/2, oben beginnend. Rechnet nur die Zeilen y0 … y1 des fertigen Bilds: so passt die Arbeit in Scheiben.
 */
export function developRows(src: Uint16Array, W: number, H: number, out: Uint8ClampedArray, y0: number, y1: number, exposure = 1.02): void {
  const F = halfTable(), w = W >> 1, k = exposure / 0.6;
  for (let y = y0; y < y1; y++) {
    const rowA = (H - 1 - 2 * y) * W * 4, rowB = rowA - W * 4;
    for (let x = 0, o = y * w * 4; x < w; x++, o += 4) {
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let q = 0; q < 4; q++) {
        const i = (q < 2 ? rowA : rowB) + (2 * x + (q & 1)) * 4;
        if (F[src[i + 3]] < 0.2) continue;
        const r0 = F[src[i]] * k, g0 = F[src[i + 1]] * k, b0 = F[src[i + 2]] * k;
        const r = 0.59719 * r0 + 0.35458 * g0 + 0.04823 * b0, g = 0.076 * r0 + 0.90834 * g0 + 0.01566 * b0, b = 0.0284 * r0 + 0.13383 * g0 + 0.83777 * b0;
        const r1 = (r * (r + 0.0245786) - 0.000090537) / (r * (0.983729 * r + 0.432951) + 0.238081);
        const g1 = (g * (g + 0.0245786) - 0.000090537) / (g * (0.983729 * g + 0.432951) + 0.238081);
        const b1 = (b * (b + 0.0245786) - 0.000090537) / (b * (0.983729 * b + 0.432951) + 0.238081);
        const R = 1.60475 * r1 - 0.53108 * g1 - 0.07367 * b1, G = -0.10208 * r1 + 1.10813 * g1 - 0.00605 * b1, B = -0.00327 * r1 - 0.07276 * g1 + 1.07602 * b1;
        sr += srgb[R <= 0 ? 0 : R >= 1 ? 4096 : (R * 4096) | 0];
        sg += srgb[G <= 0 ? 0 : G >= 1 ? 4096 : (G * 4096) | 0];
        sb += srgb[B <= 0 ? 0 : B >= 1 ? 4096 : (B * 4096) | 0];
        n++;
      }
      if (n) { out[o] = sr / n; out[o + 1] = sg / n; out[o + 2] = sb / n; out[o + 3] = n * 63.75; } else out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
    }
  }
}

// ---------------------------------------------------------------- Vorrat und Warteschlange

interface Shot { url: string; bytes: number; tall: boolean }
type Step = 'idle' | 'load' | 'pose' | 'shoot' | 'wait' | 'print' | 'pack';

export class PortraitGallery {
  private readonly shots = new Map<string, Shot>();
  /** offene Wünsche; der jüngste kommt zuerst dran (das eben geöffnete Fenster) */
  private readonly want = new Map<string, Face>();
  /** Bilder, denen beim Zeichnen noch ein Stück fehlte: sie kommen in Ruhe noch einmal dran (höchstens zweimal) */
  private readonly late = new Map<string, Face>();
  private readonly tries = new Map<string, number>();
  private painter: PortraitPainter | null = null;
  private cur: { face: Face; shot: PortraitShot; pix: Uint16Array | null; dev: Uint8ClampedArray<ArrayBuffer> | null; row: number } | null = null;
  private step: Step = 'idle';
  private quietT = 0;
  private work: HTMLCanvasElement | null = null;
  private out: HTMLCanvasElement | null = null;
  readonly stats = { painted: 0, failed: 0, bytes: 0, evicted: 0, printMs: 0, sliceMs: 0 };

  constructor(private readonly budget = PORTRAIT_BUDGET) {}

  attach(p: PortraitPainter | null) { this.painter = p; }
  get pending(): number { return this.want.size + (this.cur ? 1 : 0); }
  has(key: string): boolean { return this.shots.has(key); }
  /** Fertiges Bild oder '' – ohne eines zu bestellen */
  peek(key: string): string { return this.shots.get(key)?.url ?? ''; }

  /** Bildadresse oder '' (dann ist das Bild bestellt) */
  url(f: Face): string {
    const hit = this.shots.get(f.key);
    if (hit) { this.shots.delete(f.key); this.shots.set(f.key, hit); return hit.url; }
    if (this.cur?.face.key !== f.key) {
      this.want.delete(f.key); this.want.set(f.key, f);
      // wer durch die Akten blättert, wartet nicht auf die Großbildnisse, an denen er schon vorbei ist
      if (f.tall) { const old = [...this.want.values()].filter((x) => x.tall); for (let i = 0; i < old.length - TALL_KEEP; i++) this.want.delete(old[i].key); }
    }
    return '';
  }

  /** Einmal je gezeichnetem Bild; `busy` = Gefecht oder Kino: dann wird nichts Neues begonnen */
  pump(busy: boolean) {
    const p = this.painter;
    if (!p) return;
    if (this.step === 'wait' || this.step === 'load') return;
    if (this.step === 'idle') {
      if (!busy && !this.want.size && this.late.size) for (const [k, f] of this.late) { this.late.delete(k); this.want.set(k, f); break; }
      if (busy || !this.want.size) { if (!this.want.size && this.quietT < 240 && ++this.quietT === 240) this.rest(); return; }
      this.quietT = 0;
      const all = [...this.want.values()], face = all.findLast((x) => x.tall) ?? all[all.length - 1];
      this.want.delete(face.key);
      const look = face.look();
      if (!look) { this.stats.failed++; return; }
      this.cur = { face, pix: null, dev: null, row: 0, shot: { look, tone: face.tone, mood: face.mood, yaw: face.yaw ?? turn(face.key), zoom: face.zoom, tall: face.tall } };
      this.step = 'load';
      p.load(look).then(() => {
        this.step = 'pose';
        const n = this.tries.get(face.key) ?? 0;
        if (n < 2 && p.whole && !p.whole(look)) { this.tries.set(face.key, n + 1); this.late.set(face.key, face); }
      }, () => this.fail());
      return;
    }
    const c = this.cur;
    if (!c) { this.step = 'idle'; return; }
    try {
      if (this.step === 'pose') { if (p.pose(c.shot)) this.step = 'shoot'; else this.fail(); }
      else if (this.step === 'shoot') {
        this.step = 'wait';
        p.shoot(c.shot).then((px) => { if (px) { c.pix = px; this.step = 'print'; } else this.fail(); }, () => this.fail());
      } else if (this.step === 'print') { if (this.develop()) this.step = 'pack'; }
      else if (this.step === 'pack') { this.step = 'wait'; this.pack(c.face, c.dev!); }
    } catch (e) { console.warn('Porträt fehlgeschlagen', c.face.key, e); this.fail(); }
  }

  private fail() { this.stats.failed++; this.cur = null; this.step = 'idle'; }

  /** Eine Scheibe entwickeln; `true` = alle Zeilen fertig */
  private develop(): boolean {
    const c = this.cur!, pix = c.pix!, t0 = performance.now(), W = Math.round(Math.sqrt(pix.length / (c.face.tall ? 8 : 4))), H = c.face.tall ? W * 2 : W, h = H >> 1;
    c.dev ??= new Uint8ClampedArray((W >> 1) * h * 4);
    do { const n = Math.min(h, c.row + 8); developRows(pix, W, H, c.dev, c.row, n); c.row = n; } while (c.row < h && performance.now() - t0 < SLICE_MS);
    this.stats.sliceMs = Math.max(this.stats.sliceMs, performance.now() - t0);
    return c.row >= h;
  }

  /** Figur vor den Hintergrund setzen, packen, in die Medaillons einsetzen */
  private pack(f: Face, dev: Uint8ClampedArray<ArrayBuffer>) {
    const t0 = performance.now(), O = Math.round(Math.sqrt(dev.length / (f.tall ? 8 : 4))), V = f.tall ? O * 2 : O;
    const w = (this.work ??= document.createElement('canvas')), o = (this.out ??= document.createElement('canvas'));
    for (const x of [w, o]) if (x.width !== O || x.height !== V) { x.width = O; x.height = V; }
    const oc = o.getContext('2d')!;
    w.getContext('2d')!.putImageData(new ImageData(dev, O, V), 0, 0);
    paintBackdrop(oc, O, V, f.tone);
    oc.drawImage(w, 0, 0);
    // Randabfall: Schultern (im Hochformat die Hüfte) versinken unten im Dunkel, das Gesicht bleibt hell
    const v = oc.createLinearGradient(0, V * 0.66, 0, V);
    v.addColorStop(0, 'rgba(8,6,4,0)'); v.addColorStop(1, 'rgba(8,6,4,0.62)');
    oc.fillStyle = v; oc.fillRect(0, 0, O, V);
    this.stats.printMs = performance.now() - t0;
    o.toBlob((b) => {
      if (!b) { this.fail(); return; }
      this.store(f.key, URL.createObjectURL(b), b.size, !!f.tall);
      this.onPrint?.(f, o);
      this.cur = null; this.step = 'idle';
    }, 'image/webp', 0.88);
  }
  /** Fertig entwickelt: die Fläche trägt das Bild noch (Merkbild des Hauptmenüs, `ui/faceMemo.ts`) */
  onPrint: ((f: Face, canvas: HTMLCanvasElement) => void) | null = null;

  /** (für Tests offen) fertiges Bild ablegen, Budget halten, wartende Medaillons füllen */
  store(key: string, url: string, bytes: number, tall = false) {
    const old = this.shots.get(key);
    if (old) { this.stats.bytes -= old.bytes; revoke(old.url); this.shots.delete(key); }
    this.shots.set(key, { url, bytes, tall });
    this.stats.painted++; this.stats.bytes += bytes;
    if (tall) { const big = [...this.shots].filter(([, s]) => s.tall); for (let i = 0; i < big.length - TALL_KEEP; i++) this.drop(big[i][0], big[i][1]); }
    for (const [k, s] of this.shots) {
      if (this.stats.bytes <= this.budget || k === key) break;
      this.drop(k, s);
    }
    if (typeof document === 'undefined') return;
    for (const m of document.querySelectorAll<HTMLElement>('[data-portrait]')) if (m.dataset.portrait === key) mount(m, url);
  }

  private drop(k: string, s: Shot) { this.shots.delete(k); this.stats.bytes -= s.bytes; this.stats.evicted++; revoke(s.url); }

  /** Nach getaner Arbeit: Ziele, Tabellen und Zeichenflächen freigeben */
  private rest() {
    this.painter?.rest();
    HALF = null;
    if (this.work) { this.work.width = this.work.height = 0; this.work = null; }
    if (this.out) { this.out.width = this.out.height = 0; this.out = null; }
  }
}

const revoke = (u: string) => { if (u.startsWith('blob:') && typeof URL !== 'undefined') URL.revokeObjectURL(u); };

/** Bild in ein wartendes Medaillon (oder jedes Element mit `data-portrait`) setzen und weich einblenden */
function mount(host: HTMLElement, url: string) {
  const spot = host.querySelector<HTMLElement>('.mp') ?? host;
  const im = document.createElement('img');
  im.src = url; im.alt = ''; im.draggable = false; im.className = 'fresh';
  // nur einmal einblenden: sonst liefe die Animation bei jedem Zeigen des HUD (nach jedem Fenster) von vorn
  im.addEventListener?.('animationend', () => im.classList.remove('fresh'), { once: true });
  // Steht schon ein Bild da (Merkbild im Hauptmenü, kleines Bild unter dem Großbildnis), legt sich das neue weich darüber und das alte geht erst danach
  if (spot.querySelector?.('img')) {
    const done = () => { im.classList.remove('fresh'); if (im.parentNode === spot) spot.replaceChildren(im); }, lay = () => { spot.append(im); setTimeout(done, 700); };
    im.addEventListener('animationend', done, { once: true });
    im.decode().then(lay, lay);
    return;
  }
  spot.replaceChildren(im);
}

/** Hintergrund: Kerzenschein in der Farbe der Seltenheit über Rauchholz, feine Seekarten-Kreise */
function paintBackdrop(c: CanvasRenderingContext2D, W: number, H: number, tone: string) {
  const S = W * (H > W ? 1.2 : 1), mx = W * 0.5, my = H > W ? W * 0.55 : W * 0.4, rx = W * 0.72, ry = H > W ? W * 0.36 : W * 0.24;
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#0d0a08'; c.fillRect(0, 0, W, H);
  const g = c.createRadialGradient(mx, my, S * 0.05, mx, my + S * 0.06, S * 0.66);
  g.addColorStop(0, tone); g.addColorStop(1, '#0d0a08');
  c.globalAlpha = 0.42; c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.globalAlpha = 0.1; c.strokeStyle = '#f1d590'; c.lineWidth = W / 260;
  for (let i = 1; i <= 4; i++) { c.beginPath(); c.arc(rx, ry, i * S * 0.15, 0, Math.PI * 2); c.stroke(); }
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; c.beginPath(); c.moveTo(rx, ry); c.lineTo(rx + S * Math.cos(a), ry + S * Math.sin(a)); c.stroke(); }
  c.globalAlpha = 1;
}

// ---------------------------------------------------------------- Gesichter

export const portraits = new PortraitGallery();

const MOOD: Record<CrewRarity, PortraitShot['mood']> = { gewoehnlich: 'hafen', selten: 'hafen', episch: 'entschlossen', legendaer: 'entschlossen', mythisch: 'kampf' };
export const officerFace = (d: OfficerDef): Face => ({ key: `off:${d.id}`, look: () => officerLook(d), tone: RARITY_INFO[d.rarity].glow, mood: MOOD[d.rarity] });
export const sailorFace = (s: Sailor): Face => ({ key: `sea:${s.seed}:${s.outfit}:${s.hat}:${s.female ? 'f' : 'm'}`, look: () => sailorLook(s), tone: '#b98a4e' });
/** Figur mit eigenem Aussehen (Spielfigur, Stadtleute, Bosse): die Kennung trägt eine Prüfsumme des Aussehens, neue Kleidung ergibt ein neues Bild */
export const lookFace = (id: string, look: CharacterLook | null, tone = '#e0b07a', mood: PortraitShot['mood'] = 'hafen'): Face =>
  ({ key: `${id}#${look ? hash(JSON.stringify(look)).toString(36) : 'x'}`, look: () => look, tone, mood });

/** Dasselbe Gesicht als Großbildnis (gleiche Blickrichtung wie im Medaillon) */
export const tallFace = (f: Face): Face => ({ ...f, key: `${f.key}@hoch`, yaw: f.yaw ?? turn(f.key), tall: true });

export const portraitUrl = (f: Face): string => portraits.url(f);
/** `img` und `key` für `medal({ …facePic(gesicht) })` */
export const facePic = (f: Face): { img: string; key: string } => ({ img: portraits.url(f), key: f.key });
