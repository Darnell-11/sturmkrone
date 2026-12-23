// Update 6.0 (1.4) – Glühende Bodenzeichen: jede Gefahrenfläche (Boss-Angriffe, Mörser, Leviathan) und jede Wirkfläche der eigenen Seite.
//
// Früher waren das flache rote Scheiben mit einer Haarlinie. Jetzt liest man die Gefahr an der FORM, nicht nur an der Farbe (auch bei Rot-Grün-Schwäche):
// ein weißglühender Rand mit Zacken, die nach INNEN zeigen, auf einem dunklen Rußsaum (hebt sich von hellem Sand wie von schwarzem Wasser ab), darunter
// die aufgeheizte Fläche mit Glutadern, und eine Feuerfront, die bis zum Einschlag vom Mittelpunkt an den Rand läuft: erreicht sie die Zacken, schlägt es
// ein. Flächen der eigenen Seite tragen statt der Zacken ein Runenband.
//
// Technik: EIN Netz mit vorab angelegten Puffern, gezeichnet mit dem zweiten Material des Flipbook-Shaders (`battleMaterial`, Atlas „Gefecht“, Zellen
// `SIGN`) – kein neues Programm, ein Zeichenaufruf für alle Zeichen, nichts Neues je Bild. Die Zeichen legen sich ans Gelände bzw. an die Wellen: ein
// 9 × 9-Höhengitter je Zeichen, an Land einmal beim Öffnen gelesen, auf See je Bild.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Object3D } from 'three';
import { markShared } from '../render/dispose';
import { BATTLE, BATTLE_IDS, FLIPBOOK, SIGN, flipbooks } from '../render/vfxFlipbookPool';
import { battleMaterial, VFX_PAL } from './aaaVfxShaders';
import { battleFx } from './battleFx';

export type SignShape = 'circle' | 'ring' | 'line' | 'cone' | 'wave' | 'aura' | 'mark';
export interface WaveOpts {
  /** Bandzelle aus `SIGN` (Standard: Druckwelle), Palette, Deckkraft */
  cell?: number; pal?: number; a?: number;
  delay?: number; spin?: number;
  /** stürzt nach innen statt auszulaufen */
  inward?: boolean;
}
const NO_WAVE: WaveOpts = {};
export interface SignOpts {
  /** Ring: innerer Radius · Linie: Breite · Kegel: Öffnungswinkel (rad) */
  inner?: number; width?: number; arc?: number;
  /** läuft von selbst ab (s); ohne Angabe führt der Aufrufer `k` und schließt selbst */
  time?: number;
  /** liegt auf den Wellen */
  sea?: boolean;
  /** Fläche der eigenen Seite: Runenband statt Zacken, Gold statt Signalrot */
  friend?: boolean;
  /** Palette (`VFX_PAL`), Standard `warn` bzw. `royal` */
  pal?: number;
}

const GRID = 9;
export const SIGN_CAP = { signs: 80, waves: 32, quads: 8192 } as const;

export class GroundSign {
  on = false;
  shape: SignShape = 'circle';
  x = 0; y = 0; z = 0; yaw = 0; size = 1; inner = 0; width = 2; arc = 2;
  sea = false; friend = false; pal = 0;
  /** Fortschritt bis zum Einschlag 0 … 1 */
  k = 0;
  /** eigene Uhr (s), Restzeit bei selbst ablaufenden Zeichen */
  t = 0; time = 0;
  /** Ausblenden nach dem Schließen (s) */
  out = 0;
  /** Welle/Aura: Bandzelle, Deckkraft, Drehung (rad/s), nach innen */
  cell = 0; amp = 1; spin = 0; inward = false;
  /** Zielmarke: Farbton */
  r = 1; g = 1; b = 1;
  /** Aura: wandert mit (Höhen werden gestaffelt nachgelesen) */
  tick = 0;
  readonly h = new Float32Array(GRID * GRID);
}

const MARK_OPTS: SignOpts = { sea: false, pal: VFX_PAL.mark };
const FADE_IN = 0.12, FADE_OUT = 0.16;
/** Zacken je Meter: ein Bandstück deckt etwa das 1,7-Fache seiner Breite */
const TILE_K = 1.7;
/** Breite des Rands (m) nach der Größe der Fläche */
export const rimWidth = (size: number): number => Math.min(2.4, Math.max(0.42, size * 0.17));

export class GroundSigns {
  readonly mesh: Mesh;
  readonly signs: GroundSign[] = Array.from({ length: SIGN_CAP.signs }, () => new GroundSign());
  /** Boden (m, Weltkoordinaten; NaN = keiner) und Meereshöhe */
  ground: ((x: number, z: number, y: number) => number) | null = null;
  sea: ((x: number, z: number) => number) | null = null;
  readonly stats = { opened: 0, waves: 0, dropped: 0, quads: 0, alive: 0 };
  private nWave = 0;
  private readonly geo = new BufferGeometry();
  private readonly pos = new Float32Array(SIGN_CAP.quads * 12);
  private readonly uv = new Float32Array(SIGN_CAP.quads * 8);
  private readonly col = new Float32Array(SIGN_CAP.quads * 16);
  private readonly fx = new Float32Array(SIGN_CAP.quads * 16);
  private q = 0;
  // laufendes Zeichen
  private s!: GroundSign;
  private cos = 1; private sin = 0; private hx = 1; private hz = 1; private cz = 0; private lift = 0;
  // Pinsel
  private pal = 0; private dark = false; private r = 1; private g = 1; private b = 1; private a = 1; private cell = 0;
  /** Ausschnitt der Bandzelle quer (0 außen … 1 innen) */
  private v0 = 0; private v1 = 1;

  constructor() {
    const n = SIGN_CAP.quads, g = this.geo;
    const idx = new Uint16Array(n * 6);
    for (let i = 0; i < n; i++) { const v = i * 4, o = i * 6; idx[o] = v; idx[o + 1] = v + 1; idx[o + 2] = v + 2; idx[o + 3] = v; idx[o + 4] = v + 2; idx[o + 5] = v + 3; }
    const put = (key: string, arr: Float32Array, w: number) => { const at = new BufferAttribute(arr, w); at.setUsage(DynamicDrawUsage); g.setAttribute(key, at); };
    put('position', this.pos, 3); put('uv', this.uv, 2); put('aCol', this.col, 4); put('aFx', this.fx, 4);
    // Bild N und N + 1 sind bei Standbildern gleich: derselbe Puffer
    g.setAttribute('aUvB', g.getAttribute('uv'));
    g.setIndex(new BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mesh = new Mesh(markShared(g), battleMaterial());
    this.mesh.name = 'fx-ground-signs';
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6;
    this.mesh.userData.noOutline = true;
  }

  attach(parent: Object3D) { if (this.mesh.parent !== parent) parent.add(this.mesh); }

  /** Zeichen öffnen; null, wenn alle Plätze belegt sind (dann zeichnet der Aufrufer nichts – die Regel wirkt trotzdem) */
  open(shape: SignShape, x: number, y: number, z: number, yaw: number, size: number, o: SignOpts | null = null): GroundSign | null {
    flipbooks().ensureBattle();
    const s = this.signs.find((q) => !q.on);
    if (!s) { this.stats.dropped++; return null; }
    s.on = true; s.shape = shape; s.x = x; s.y = y; s.z = z; s.yaw = yaw; s.size = Math.max(0.05, size);
    s.inner = o?.inner ?? 0; s.width = o?.width ?? 2; s.arc = o?.arc ?? 2; s.sea = !!o?.sea; s.friend = !!o?.friend;
    s.pal = o?.pal ?? (s.friend ? VFX_PAL.royal : VFX_PAL.warn);
    s.k = 0; s.t = 0; s.time = o?.time ?? 0; s.out = 0; s.tick = 0;
    if (shape !== 'wave') { this.frame(s); this.sample(s); }
    this.stats.opened++;
    return s;
  }

  /**
   * Boden- oder Meereswelle, die einmal ausläuft (Druckwelle, Heilwelle, Frostrand): ein Band aus dem Atlas auf dem Gelände. Wellen dürfen nur
   * einen Teil der Plätze belegen – Gefahrenzeichen haben immer Vorrang.
   */
  wave(x: number, y: number, z: number, r: number, time: number, o: WaveOpts = NO_WAVE): boolean {
    if (this.nWave >= SIGN_CAP.waves || !(r > 0.1)) { this.stats.dropped++; return false; }
    const s = this.open('wave', x, y, z, Math.random() * 6.283, r, null);
    if (!s) return false;
    s.sea = y < 1.2 && !battleFx().land(x, z);
    this.frame(s); this.sample(s);
    s.time = time; s.t = -(o.delay ?? 0); s.cell = o.cell ?? SIGN.shock; s.amp = o.a ?? 1; s.spin = o.spin ?? 0; s.inward = !!o.inward; s.pal = o.pal ?? VFX_PAL.royal;
    this.nWave++;
    this.stats.waves++;
    return true;
  }

  /** Wirkkreis, der mit einer Figur wandert (Hauptmann-Aura): nur ein dünnes, drehendes Runenband */
  aura(x: number, y: number, z: number, r: number, pal: number): GroundSign | null {
    const s = this.open('aura', x, y, z, 0, r, null);
    if (s) { s.pal = pal; s.spin = 0.18; s.amp = 0.7; }
    return s;
  }
  /**
   * Zielmarke (angewähltes Ziel, Ziel der Breitseite, Gruppenmitglied): feiner Doppelring mit vier Winkeln, die auf das Ziel zeigen. Der Aufrufer
   * ruft sie je Bild mit seinem Platz auf (`s` = Rückgabe des letzten Aufrufs, null = noch keine) und schließt sie mit `close`.
   */
  mark(s: GroundSign | null, x: number, y: number, z: number, r: number, sea: boolean, col: { r: number; g: number; b: number }, amp: number, spin = 0.3): GroundSign | null {
    if (!s?.on || s.shape !== 'mark') { MARK_OPTS.sea = sea; s = this.open('mark', x, y, z, 0, r, MARK_OPTS); if (!s) return null; }
    s.x = x; s.y = y; s.z = z; s.size = Math.max(0.2, r); s.sea = sea; s.amp = amp; s.spin = spin; s.out = 0;
    s.r = col.r; s.g = col.g; s.b = col.b;
    return s;
  }
  move(s: GroundSign | null | undefined, x: number, y: number, z: number) { if (s?.on) { s.x = x; s.y = y; s.z = z; } }

  /** Zeichen schließen (kurzes Ausblenden) */
  close(s: GroundSign | null | undefined) { if (s?.on && !s.out) s.out = FADE_OUT; }
  clear() { for (const s of this.signs) s.on = false; this.nWave = 0; this.mesh.visible = false; }

  /** Rahmen des Zeichens: Halbmaße und Mitte des Höhengitters in eigenen Koordinaten (x quer, z voraus) */
  private frame(s: GroundSign) {
    this.s = s; this.cos = Math.cos(s.yaw); this.sin = Math.sin(s.yaw);
    if (s.shape === 'line') { this.hx = s.width * 0.5 + 0.1; this.hz = s.size * 0.5 + 0.1; this.cz = s.size * 0.5; }
    else { this.hx = this.hz = s.size + 0.1; this.cz = 0; }
    this.lift = s.sea ? 0.22 : 0.07 + Math.min(0.3, s.size * 0.012);
  }

  private sample(s: GroundSign) {
    const lim = 0.6 + s.size * 0.4;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const lx = (i / (GRID - 1) * 2 - 1) * this.hx, lz = (j / (GRID - 1) * 2 - 1) * this.hz + this.cz;
      const X = s.x + lx * this.cos + lz * this.sin, Z = s.z - lx * this.sin + lz * this.cos;
      let h = s.sea ? this.sea?.(X, Z) ?? s.y : this.ground?.(X, Z, s.y + 0.8) ?? s.y;
      if (!Number.isFinite(h)) h = s.y;
      // Kanten: das Zeichen klettert keine Mauer hoch und fällt keine Klippe hinunter
      // (Zielmarken stehen auch auf Decks, Stegen und Mauern: liegt der Boden dort tiefer, bleibt die Marke auf der Höhe des Ziels)
      s.h[j * GRID + i] = s.sea ? h : s.shape === 'mark' ? (Math.abs(h - s.y) > 0.5 ? s.y : h) : Math.min(s.y + lim, Math.max(s.y - lim, h));
    }
  }

  private height(lx: number, lz: number): number {
    const u = Math.min(GRID - 1.001, Math.max(0, (lx / this.hx * 0.5 + 0.5) * (GRID - 1))), v = Math.min(GRID - 1.001, Math.max(0, ((lz - this.cz) / this.hz * 0.5 + 0.5) * (GRID - 1)));
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, h = this.s.h, o = j * GRID + i;
    return (h[o] * (1 - fu) + h[o + 1] * fu) * (1 - fv) + (h[o + GRID] * (1 - fu) + h[o + GRID + 1] * fu) * fv;
  }

  private brush(cell: number, dark: boolean, r: number, g: number, b: number, a: number, pal: number) {
    this.cell = cell; this.dark = dark; this.r = r; this.g = g; this.b = b; this.a = a; this.pal = pal;
  }

  /** Eckpunkt eines Vierecks (eigene Koordinaten; u, v in der Zelle 0 … 1) */
  private vert(e: number, lx: number, lz: number, u: number, v: number, a: number) {
    const s = this.s, p = this.q * 12 + e * 3, t = this.q * 8 + e * 2, c = this.q * 16 + e * 4;
    this.pos[p] = s.x + lx * this.cos + lz * this.sin; this.pos[p + 1] = this.height(lx, lz) + this.lift; this.pos[p + 2] = s.z - lx * this.sin + lz * this.cos;
    const G = SIGN_BASE + this.cell, gc = G % BATTLE.cols, gr = (G / BATTLE.cols) | 0;
    this.uv[t] = (gc + CELL_LO + u * CELL_W) / BATTLE.cols; this.uv[t + 1] = 1 - (gr + 1 - CELL_LO - (this.v0 + v * (this.v1 - this.v0)) * CELL_W) / BATTLE.rows;
    this.col[c] = this.r; this.col[c + 1] = this.g; this.col[c + 2] = this.b; this.col[c + 3] = this.a * a;
    this.fx[c] = 0; this.fx[c + 1] = 0; this.fx[c + 2] = this.pal; this.fx[c + 3] = this.dark ? -1 : 1;
  }

  /** Band um den Mittelpunkt: r0 innen, r1 außen, Winkel a0 … a1 (0 = voraus), `n` Bandstücke, `rows` Reihen quer; Deckkraft innen/außen */
  private arcBand(r0: number, r1: number, a0: number, a1: number, n: number, rows: number, ai = 1, ao = 1) {
    const sub = Math.max(1, Math.min(4, Math.ceil(Math.abs(a1 - a0) / n / 0.14)));
    for (let j = 0; j < rows; j++) {
      const f0 = j / rows, f1 = (j + 1) / rows, q0 = r0 + (r1 - r0) * f0, q1 = r0 + (r1 - r0) * f1, A0 = ai + (ao - ai) * f0, A1 = ai + (ao - ai) * f1;
      for (let i = 0; i < n; i++) {
        if (this.q >= SIGN_CAP.quads) return;
        // jedes Bandstück in Teile unter 8°: sonst sieht man dem Kreis die Ecken an
        for (let m = 0; m < sub; m++) {
          if (this.q >= SIGN_CAP.quads) return;
          const u0 = m / sub, u1 = (m + 1) / sub, b0 = a0 + (a1 - a0) * ((i + u0) / n), b1 = a0 + (a1 - a0) * ((i + u1) / n);
          const s0 = Math.sin(b0), c0 = Math.cos(b0), s1 = Math.sin(b1), c1 = Math.cos(b1);
          this.vert(0, s0 * q1, c0 * q1, u0, 1 - f1, A1); this.vert(1, s1 * q1, c1 * q1, u1, 1 - f1, A1);
          this.vert(2, s1 * q0, c1 * q0, u1, 1 - f0, A0); this.vert(3, s0 * q0, c0 * q0, u0, 1 - f0, A0);
          this.q++;
        }
      }
    }
  }

  /**
   * Schenkel eines Kegels von der Spitze (0, 0) nach (ex, ez), Band nach innen. Es endet an der Winkelhalbierenden und am Außenbogen: früher lagen die
   * Bänder als Rechtecke übereinander und standen an der Spitze und am Bogen über die Fläche hinaus. `ai` = Deckkraft an der inneren Kante.
   */
  private leg(ex: number, ez: number, R: number, half: number, w: number, n: number, side: number, ai: number) {
    const ux = ex / R, uz = ez / R, nx = -uz * side, nz = ux * side, tan = half < 1.55 ? Math.tan(half) : 1e3;
    for (let i = 0; i < n; i++) {
      if (this.q >= SIGN_CAP.quads) return;
      for (let e = 0; e < 4; e++) {
        // Ecken wie `strip`: 0/1 außen auf dem Schenkel, 2/3 innen; die Kachel läuft von außen nach innen gleich herum
        const far = e === 1 || e === 2, inn = e > 1, f = (i + (far ? 1 : 0)) / n, t = (side < 0 ? 1 - f : f) * R;
        let d = 0, tt = t;
        if (inn) { d = Math.min(w, t * tan); if (t * t + d * d > R * R) { tt = Math.sqrt(Math.max(0, R * R - d * d)); } }
        this.vert(e, ux * tt + nx * d, uz * tt + nz * d, far ? 1 : 0, d / w, inn ? 1 - (1 - ai) * (d / w) : 1);
      }
      this.q++;
    }
  }

  /** gerades Band von (ax, az) nach (bx, bz); innen = links davon um `w` versetzt */
  private strip(ax: number, az: number, bx: number, bz: number, w: number, n: number, a = 1) {
    const l = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / l * w, nz = (bx - ax) / l * w;
    for (let i = 0; i < n; i++) {
      if (this.q >= SIGN_CAP.quads) return;
      const f0 = i / n, f1 = (i + 1) / n, x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1;
      this.vert(0, x0, z0, 0, 0, a); this.vert(1, x1, z1, 1, 0, a); this.vert(2, x1 + nx, z1 + nz, 1, 1, a); this.vert(3, x0 + nx, z0 + nz, 0, 1, a);
      this.q++;
    }
  }

  /**
   * Gefahrenfläche: Feinde glühen tief rot (Grün und Blau gedämpft), damit die Fläche auch auf hellem Sand unter der Mittagssonne steht –
   * die helle Glut allein verschwand dort. Eigene Zeichen behalten ihre Klassenfarbe.
   */
  private heatFill(s: GroundSign, a: number) {
    const q = 0.46 + 0.34 * s.k, g = s.friend ? q : q * 0.42;
    this.brush(SIGN.fill, true, q, g, g, a * (s.friend ? 0.2 + 0.12 * s.k : 0.86 + 0.14 * s.k), s.pal);
  }

  private drawCircle(s: GroundSign, a: number, hot: number, spin: number) {
    const full = s.shape !== 'cone', half = full ? Math.PI : s.arc / 2, a0 = -half, a1 = half, R = s.size, I = s.shape === 'ring' ? s.inner : 0;
    const w = Math.min(rimWidth(R), (R - I) * 0.45), pal = s.pal, rim = s.friend ? SIGN.runes : SIGN.teeth;
    const tiles = (r: number, tw: number) => Math.max(full ? 14 : 5, Math.min(56, Math.round(((a1 - a0) * r) / (tw * TILE_K))));
    // aufgeheizte Fläche mit Glutadern (deckend gemischt: färbt hellen Sand wie dunkles Wasser)
    this.heatFill(s, a);
    const nf = Math.max(full ? 14 : 5, Math.min(28, Math.round((a1 - a0) * 3.2)));
    this.arcBand(I > 0 ? I : R * 0.02, R, a0, a1, nf, I > 0 ? 1 : 2);
    // dunkles Band unter dem Rand: helle Zacken stehen auch auf Sand in der Mittagssonne
    const n = tiles(R, w);
    this.brush(SIGN.fill, true, 0.7, 0.7, 0.7, a * 0.62, VFX_PAL.soot);
    this.arcBand(R - w * 1.2, R + w * 0.16, a0, a1, nf, 1, 0.4, 1);
    if (I > 0.3) this.arcBand(I + w * 1.2, I - w * 0.16, a0, a1, nf, 1, 0.4, 1);
    // Rußsaum der Zacken
    this.brush(rim, true, 1, 1, 1, a * 0.9, VFX_PAL.soot);
    const off = full ? spin : 0;
    this.arcBand(R - w * 1.12, R + w * 0.1, a0 + off, a1 + off, n, 1);
    // Rand
    this.brush(rim, false, hot, hot, hot, a, pal);
    this.arcBand(R - w, R, a0 + off, a1 + off, n, 1);
    if (I > 0.3) {
      // innere Kante des Rings: Zacken zeigen in die Gefahr, also nach außen
      const ni = tiles(I, w);
      this.brush(rim, true, 1, 1, 1, a * 0.9, VFX_PAL.soot);
      this.arcBand(I + w * 1.05, I - w * 0.1, a0 - off, a1 - off, ni, 1);
      this.brush(rim, false, hot, hot, hot, a, pal);
      this.arcBand(I + w, I, a0 - off, a1 - off, ni, 1);
    }
    if (!full) {
      // Schenkel des Kegels
      for (const e of [-1, 1]) {
        const ex = Math.sin(half * e) * R, ez = Math.cos(half * e) * R, m = Math.max(3, Math.round(R / (w * TILE_K)));
        for (let pass = 0; pass < 2; pass++) {
          if (pass) this.brush(rim, false, hot, hot, hot, a, pal); else this.brush(SIGN.fill, true, 0.7, 0.7, 0.7, a * 0.62, VFX_PAL.soot);
          this.leg(ex, ez, R, half, pass ? w : w * 1.2, m, e, pass ? 1 : 0);
        }
      }
    }
    // Front bis zum Einschlag: vom Mittelpunkt (bzw. vom inneren Rand) an die Zacken
    const f = I + (R - w * 0.6 - I) * s.k, fw = Math.min(f - I * 0.98, Math.max(w * 1.6, R * 0.34));
    if (f > 0.1 && fw > 0.05) {
      this.brush(SIGN.front, false, 1 + s.k * 0.8, 1 + s.k * 0.8, 1 + s.k * 0.8, a * (0.55 + 0.45 * s.k), pal);
      this.arcBand(Math.max(0.02, f - fw), f, a0 - off * 0.5, a1 - off * 0.5, tiles(Math.max(f, R * 0.4), fw * 0.8), 1);
    }
    // große Flächen: gegenläufiges Runenband
    if (!s.friend && R > 3.2 && full && I < R * 0.4) {
      this.brush(SIGN.runes, false, 0.6, 0.6, 0.6, a * 0.7, pal);
      const rr = R * 0.66, rw = w * 0.85;
      this.arcBand(rr - rw, rr, a0 - spin * 1.6, a1 - spin * 1.6, tiles(rr, rw), 1);
    }
  }

  /** Welle: das Band läuft mit abnehmendem Tempo aus (oder stürzt nach innen) und verlöscht */
  private drawWave(s: GroundSign) {
    const k = Math.min(1, s.t / s.time), e = 1 - (1 - k) * (1 - k) * (1 - k), R = s.size, r = s.inward ? R * (1 - k * k) + 0.05 : R * (0.12 + 0.88 * e);
    const w = Math.min(r * 0.9, Math.max(0.35, R * 0.34) * (0.6 + 0.4 * (1 - k))), fade = Math.min(1, k / 0.06) * (s.inward ? Math.min(1, k * 3) : Math.pow(1 - k, 1.2)) * s.amp;
    const n = Math.max(12, Math.min(48, Math.round((6.283 * r) / (w * TILE_K)))), a = s.t * s.spin;
    if (w < 0.03 || fade < 0.01) return;
    this.brush(s.cell, true, 0.55, 0.55, 0.55, fade * 0.45, s.pal);
    this.arcBand(r - w, r, a, a + 6.283, n, 1);
    this.brush(s.cell, false, 1.5, 1.5, 1.5, fade, s.pal);
    this.arcBand(r - w, r, a, a + 6.283, n, 1);
  }

  private drawAura(s: GroundSign, a: number) {
    const R = s.size * (0.99 + 0.01 * Math.sin(s.t * 3)), w = Math.min(0.85, Math.max(0.4, R * 0.09)), n = Math.max(20, Math.min(72, Math.round((6.283 * R) / (w * TILE_K)))), q = s.t * s.spin;
    this.brush(SIGN.runes, true, 0.35, 0.35, 0.35, a * 0.5, s.pal);
    this.arcBand(R - w * 1.1, R + w * 0.1, q, q + 6.283, n, 1);
    this.brush(SIGN.runes, false, 0.9, 0.9, 0.9, a * s.amp, s.pal);
    this.arcBand(R - w, R, q, q + 6.283, n, 1);
  }

  /** Zielmarke: Doppellinie (äußerer Teil der Randzelle) über einem Hauch Ruß, dazu vier Winkel nach innen */
  private drawMark(s: GroundSign, a: number) {
    const R = s.size * (1 + 0.03 * Math.sin(s.t * 3.2)), w = Math.min(1.3, Math.max(0.2, R * 0.07)), n = Math.max(18, Math.min(56, Math.round(R * 4))), q = s.t * s.spin, k = a * s.amp;
    this.v0 = 0; this.v1 = 0.26;
    this.brush(SIGN.teeth, true, 1, 1, 1, k * 0.5, VFX_PAL.soot);
    this.arcBand(R - w * 1.06, R + w * 0.1, q, q + 6.283, n, 1);
    this.brush(SIGN.teeth, false, s.r, s.g, s.b, k, VFX_PAL.mark);
    this.arcBand(R - w, R, q, q + 6.283, n, 1);
    const cs = Math.min(3.2, Math.max(0.24, R * 0.19)), r1 = R - w * 0.55, r0 = r1 - cs, hw = cs * 0.6;
    this.v0 = 0; this.v1 = 0.5;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) this.brush(SIGN.chevron, false, s.r, s.g, s.b, k, VFX_PAL.mark); else this.brush(SIGN.chevron, true, 1, 1, 1, k * 0.6, VFX_PAL.soot);
      for (let i = 0; i < 4 && this.q < SIGN_CAP.quads; i++) {
        const b = q + (i + 0.5) * 1.5708, sn = Math.sin(b), cn = Math.cos(b);
        this.vert(0, sn * r1 + cn * hw, cn * r1 - sn * hw, 0, 0, 1); this.vert(1, sn * r1 - cn * hw, cn * r1 + sn * hw, 1, 0, 1);
        this.vert(2, sn * r0 - cn * hw, cn * r0 + sn * hw, 1, 1, 1); this.vert(3, sn * r0 + cn * hw, cn * r0 - sn * hw, 0, 1, 1);
        this.q++;
      }
    }
    this.v0 = 0; this.v1 = 1;
  }

  private drawLine(s: GroundSign, a: number, hot: number) {
    const W = s.width / 2, L = s.size, w = Math.min(rimWidth(s.width * 1.2), s.width * 0.4), pal = s.pal, rim = s.friend ? SIGN.runes : SIGN.teeth;
    const nl = Math.max(4, Math.min(40, Math.round(L / (w * TILE_K)))), nw = Math.max(1, Math.round(s.width / (w * TILE_K)));
    this.heatFill(s, a);
    this.strip(-W, 0, -W, L, -s.width, Math.max(3, Math.round(L / Math.max(1.5, s.width))));
    this.brush(SIGN.fill, true, 0.7, 0.7, 0.7, a * 0.62, VFX_PAL.soot);
    { const e = w * 0.16, m = Math.max(3, nl >> 1); this.strip(-W - e, L + e, -W - e, -e, w * 1.25, m); this.strip(W + e, -e, W + e, L + e, w * 1.25, m); this.strip(W, L + e, -W, L + e, w * 1.25, Math.max(1, nw >> 1)); }
    for (let pass = 0; pass < 2; pass++) {
      if (pass) this.brush(rim, false, hot, hot, hot, a, pal); else this.brush(rim, true, 1, 1, 1, a * 0.9, VFX_PAL.soot);
      this.strip(-W, L, -W, 0, w, nl); this.strip(W, 0, W, L, w, nl); this.strip(W, L, -W, L, w, nw);
    }
    // Pfeile in Stoßrichtung, laufen mit
    const cs = Math.max(0.8, s.width * 0.55), step = cs * 1.15, go = (s.t * 3.2) % step;
    this.brush(SIGN.chevron, false, 0.75, 0.75, 0.75, a * 0.6, pal);
    for (let z = go; z + cs < L && this.q < SIGN_CAP.quads; z += step) {
      const e = Math.min(1, z / cs, (L - z - cs) / cs + 0.2);
      this.vert(0, -cs / 2, z, 0, 0, e); this.vert(1, cs / 2, z, 1, 0, e); this.vert(2, cs / 2, z + cs, 1, 1, e); this.vert(3, -cs / 2, z + cs, 0, 1, e);
      this.q++;
    }
    const f = L * s.k, fw = Math.min(f, Math.max(1.2, s.width * 0.7));
    if (fw > 0.05) { this.brush(SIGN.front, false, 1 + s.k * 0.8, 1 + s.k * 0.8, 1 + s.k * 0.8, a, pal); this.strip(W, f, -W, f, fw, Math.max(1, Math.round(s.width / fw))); }
  }

  /** je gezeichnetem Bild (Spielzeit) */
  update(dt: number) {
    this.q = 0;
    let alive = 0;
    for (const s of this.signs) {
      if (!s.on) continue;
      s.t += dt;
      if (s.shape === 'wave') {
        if (s.t >= s.time) { s.on = false; this.nWave--; continue; }
        alive++;
        if (s.t <= 0) continue;
        this.frame(s);
        if (s.sea) this.sample(s);
        this.drawWave(s);
        continue;
      }
      if (s.time > 0) { s.k = Math.min(1, s.t / s.time); if (s.t >= s.time && !s.out) s.out = FADE_OUT; }
      if (s.out > 0) { s.out -= dt; if (s.out <= 0) { s.on = false; continue; } }
      alive++;
      this.frame(s);
      if (s.shape === 'mark' ? s.tick++ % (s.sea ? 2 : 5) === 0 : s.sea || (s.shape === 'aura' && s.tick++ % 8 === 0)) this.sample(s);
      const a = Math.min(1, s.t / FADE_IN) * (s.out > 0 ? s.out / FADE_OUT : 1);
      // Rand atmet; in den letzten 30 % schlägt er schneller und heller
      const late = Math.max(0, (s.k - 0.7) / 0.3), hot = 1.15 + 0.25 * Math.sin(s.t * 7) + late * (0.7 + 0.55 * Math.sin(s.t * 26));
      if (s.shape === 'mark') this.drawMark(s, a);
      else if (s.shape === 'aura') this.drawAura(s, a);
      else if (s.shape === 'line') this.drawLine(s, a, hot); else this.drawCircle(s, a, hot, s.t * 0.22);
    }
    this.stats.quads = this.q; this.stats.alive = alive;
    const on = this.q > 0 && flipbooks().battleShown;
    this.mesh.visible = on;
    if (!on) return;
    this.geo.setDrawRange(0, this.q * 6);
    for (const [key, w] of KEYS) { const at = this.geo.getAttribute(key) as BufferAttribute; at.clearUpdateRanges(); at.addUpdateRange(0, this.q * w); at.needsUpdate = true; }
  }
}

const KEYS: readonly [string, number][] = [['position', 12], ['uv', 8], ['aCol', 16], ['aFx', 16]];
/** erste Zelle der Bodenzeichen im Atlas, Rand und Breite des Nutzfelds einer Zelle (18 von 256 Punkten Rand) */
const SIGN_BASE = BATTLE_IDS.indexOf('ground_signs') * FLIPBOOK.frames;
const CELL_LO = 18 / 256, CELL_W = 220 / 256;

let one: GroundSigns | null = null;
/** die Bodenzeichen der Welt (leben mit der Seite) */
export function groundSigns(): GroundSigns { return (one ??= new GroundSigns()); }
