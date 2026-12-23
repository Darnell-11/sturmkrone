// Update 6.0 (1.4) – Effekt-Baukasten der Seeschlacht und der Beschießung: EIN Ort für alles, was Kanonen anrichten.
//
//   Mündung        drei Schichten: weißer Feuerkern (Lichtriss, 0,07 s), sattes Orange (Feuerlanze entlang der Schussrichtung), dichter Pulverdampf,
//                  der aus der Pforte schießt, sich staut und mit dem Wind abzieht
//   Wassereinschlag Säule von 9 bis 14 m aus der Bilderserie `water_column` (Körper, Krone, Zusammenfall), Schaumring auf den Wellen, zweiter Ring
//                  beim Zusammenfall, Tropfentrauben, Sprühnebel
//   Rumpftreffer   Lichtriss, Glutball, brennende Splitter, dunkler Rauch in Schussrichtung
//   Segeltreffer   Tuchfetzen und Fasern, kein Feuer (außer Brandkugeln)
//   Brand          Flammen an festen Brandherden, schwere Rußsäule mit Glut von unten
//   Untergang      Luftblasen, Strudel, letzte Fontäne, auftauchende Wrackteile
//   Land           Erdfontäne, Staubpilz, Brocken, Brandfleck
//
// Alles kommt aus vorhandenen Pools (Flipbook-Atlanten, Rauchballen, Teilchen, Trümmer): kein neues Programm, nichts Neues je Treffer. Der Rauch
// teilt sich ein Kontingent (`SMOKE_RATE`): in einer großen Schlacht werden die Ballen weniger und dafür größer, statt das Bild zuzukleistern –
// Gegner bleiben hinter dem Dampf erkennbar. Fremde Schüsse jenseits von `FAR` bekommen nur Blitz und eine Wolke.
import { Color, type Camera, type Fog } from 'three';
import type { DebrisSystem } from '../world/debris';
import type { ParticleSystem } from '../world/particles';
import { smokeShared, type PuffOpts, type SmokeSystem } from '../world/smoke';
import { MODE, SIGN, flipbookOpts, flipbooks, resetOpts, type FlipbookOpts, type SheetId } from '../render/vfxFlipbookPool';
import { VFX_PAL } from './aaaVfxShaders';

export interface BattleFxHost {
  spray: ParticleSystem; sparks: ParticleSystem; dust: ParticleSystem;
  smoke: SmokeSystem; debris: DebrisSystem;
  sea(x: number, z: number): number;
  /** liegt der Ort auf einer Insel? */
  land(x: number, z: number): boolean;
  /** Bodenhöhe an Land (Höhenhinweis `y`: auf einer Brücke oder darunter) */
  ground?(x: number, z: number, y: number): number;
  /** Brandfleck (`crater` = Einschlagkrater mit Rissen) am Boden, nur an Land */
  scorch?(x: number, y: number, z: number, size: number, crater?: boolean): void;
  /** Farbe des Bodens (linear): heller Sand am Strand, dunkle Erde unter der Wiese; `false` = unbekannt */
  soil?(x: number, z: number, out: Color): boolean;
}
/** Was der Baukasten von einem Schiff wissen muss */
export interface FxShip {
  x: number; z: number; heading: number; speed: number; entityId: string;
  cls: { L: number; W: number }; look: { hull: string; sail: string };
  model: { deckY: number; group: { position: { y: number } } };
}

export const BATTLE_FX = {
  /** Rauchballen je Sekunde (Nachschub) und Vorrat */
  smokeRate: 64, smokeBank: 44,
  /** ab hier (m zur Kamera) die sparsame Fassung, ab hier gar nichts Feines mehr */
  far: 260, gone: 1500,
  /** Höhe der Wassersäule (m) */
  column: [9, 14] as const,
} as const;

/** Pulverdampf: warmes Hellgrau – dunkler als der Dunst über der Kimm, sonst löst sich die Wolke vor hellem Himmel auf */
const SMOKE_TONE = new Color(0.8, 0.785, 0.75);
const POWDER = { n: 1, size: 1.5, grow: 8, life: 6, tone: SMOKE_TONE, vx: 0, vy: 0, vz: 0, spread: 1, rise: 0.3, drag: 1.6, alpha: 0.6, glow: 0, wind: 0.9, jitter: 0.5 } satisfies PuffOpts;
const _p: Required<Omit<PuffOpts, 'tone'>> & { tone: number | Color } = { ...POWDER, floor: 0, age: 0 };
const FLASH = new Color(4.6, 2.3, 0.62), EMBER = new Color(3.6, 1.35, 0.3), FOAM = new Color(0.9, 0.96, 1), SPRAY = new Color(1.5, 1.62, 1.72), WOOD = new Color(0.27, 0.165, 0.085), DUST = new Color(0.47, 0.38, 0.27), SOILC = new Color(0.5, 0.4, 0.28), CLOTH = new Color(), STONEC = new Color(), DUSTC = new Color(), MORTAR = new Color('#B9A47E');
const EO = { speed: 0, up: 0, life: 0, color: FLASH, gravity: 0, spread: 0, size: undefined as number | undefined, vx: undefined as number | undefined, vz: undefined as number | undefined };
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class BattleFx {
  private h: BattleFxHost | null = null;
  private readonly o: FlipbookOpts = flipbookOpts();
  /** Szenenlicht auf Wasser, Rauch und Erde (die Flipbooks kennen kein Licht) */
  private lr = 1; private lg = 1; private lb = 1;
  private cx = 0; private cz = 0;
  private fr = 0.6; private fg = 0.65; private fb = 0.7; private ff = 0; private fd = 4000;
  private bank: number = BATTLE_FX.smokeBank;
  /** Farbe nach Licht und Dunst (Ergebnis von `tint`) */
  private r = 1; private g = 1; private b = 1;
  /** Untergänge: letzter Zeitpunkt je Schiff (Einmal-Auslöser) */
  private readonly sunk = new WeakMap<object, number>();
  readonly stats = { muzzle: 0, column: 0, hull: 0, sail: 0, land: 0, sink: 0, puffs: 0, saved: 0 };

  bind(h: BattleFxHost) { this.h = h; }
  /** Insel unter dem Ort (ohne Welt: ja) */
  land(x: number, z: number): boolean { return this.h ? this.h.land(x, z) : true; }

  /** je Bild: Kamera, Szenenlicht, Dunst, Rauch-Kontingent */
  update(dt: number, cam: Camera, fog: Fog | null) {
    const e = cam.matrixWorld.elements;
    this.cx = e[12]; this.cz = e[14];
    const L = smokeShared.uLit.value, S = smokeShared.uShade.value;
    // vier Teile Licht, ein Teil Schatten; nachts bleibt ein Rest, damit Säulen und Rauch vor dem Meer stehen
    this.lr = Math.min(1.08, Math.max(0.045, S.r * 0.25 + L.r * 0.8)); this.lg = Math.min(1.08, Math.max(0.055, S.g * 0.25 + L.g * 0.8)); this.lb = Math.min(1.1, Math.max(0.075, S.b * 0.25 + L.b * 0.8));
    if (fog) { this.fr = fog.color.r; this.fg = fog.color.g; this.fb = fog.color.b; this.ff = fog.near; this.fd = fog.far; }
    this.bank = Math.min(BATTLE_FX.smokeBank, this.bank + dt * BATTLE_FX.smokeRate);
    this.h?.debris.bounce(this.lr, this.lg, this.lb);
  }

  /** Punkt `m` Meter hinter einem Ort (von der Kamera aus gesehen): ein Schein steht hinter seinem Gegenstand statt davor */
  behind(x: number, z: number, m: number, out: { x: number; z: number }) { const d = this.dist(x, z) || 1; out.x = x + ((x - this.cx) / d) * m; out.z = z + ((z - this.cz) / d) * m; }

  /** Erdfarbe am Einschlag: die Rampe `earth` ist feuchte Erde, heller Sand zieht sie zu seiner eigenen Farbe */
  private earth(d: number, x: number, z: number, tone: number) {
    this.lit(d, 0.42, tone);
    if (!this.soil(x, z, SOILC)) { SOILC.setRGB(0.5, 0.4, 0.28); return; }
    const f = this.fogAt(d), q = (c: number, e: number) => (0.22 + 0.78 * Math.min(1.5, c / e)) * (1 - f) + f;
    this.r *= q(SOILC.r, 0.54); this.g *= q(SOILC.g, 0.61); this.b *= q(SOILC.b, 0.52);
  }

  /** Bodenfarbe, kräftiger als der Grundton: der Sand der Inseln bekommt seine Wärme erst aus der Körnung, Staub ohne sie wirkte wie Mehl */
  private soil(x: number, z: number, out: Color): boolean {
    if (!this.h?.soil?.(x, z, out)) return false;
    const l = Math.max(1e-3, out.r * 0.2126 + out.g * 0.7152 + out.b * 0.0722), w = 0.9 * Math.min(0.62, l);
    out.setRGB(w * Math.pow(out.r / l, 1.5) * 1.03, w * Math.pow(out.g / l, 1.5), w * Math.pow(out.b / l, 2.1));
    return true;
  }

  /** Farbe des aufgewirbelten Bodens im Licht der Tageszeit (für unbeleuchtete Staubballen) */
  dustTone(x: number, z: number, out: Color): boolean {
    if (!this.soil(x, z, out)) return false;
    // das Wolkenlicht ist kühler als die Sonne auf dem Sand: ohne Ausgleich wirkt heller Staub grünlich
    out.r *= this.lr * 1.34; out.g *= this.lg * 1.06; out.b *= this.lb;
    return true;
  }

  /** Szenenlicht (wie auf Wasser, Rauch und Erde) für Bodenspuren */
  daylight(out: Color): Color { return out.setRGB(this.lr, this.lg, this.lb); }

  private dist(x: number, z: number): number { return Math.hypot(x - this.cx, z - this.cz); }

  /** Dunst an einem Ort: gleiche Kurve wie der Nebel der Welt (`render/atmosphere.ts`) */
  private fogAt(d: number): number {
    const t = d / Math.max(1, this.fd), s = Math.min(1, Math.max(0, this.ff)), t4 = t * t * t * t;
    return 1 - Math.exp(-(t * (0.62 + 1.88 * s) + t4 * (3.8 - 2.6 * s)));
  }

  /** beleuchtete Farbe (Wasser, Erde, Rauch) im Dunst; `mean` = mittlere Helligkeit der Rampe */
  private lit(d: number, mean: number, k = 1) {
    const f = this.fogAt(d);
    this.r = this.lr * k * (1 - f) + (this.fr / mean) * f; this.g = this.lg * k * (1 - f) + (this.fg / mean) * f; this.b = this.lb * k * (1 - f) + (this.fb / mean) * f;
  }
  /** leuchtende Farbe (Feuer) im Dunst */
  private hot(d: number, k = 1) { const f = this.fogAt(d), q = k * Math.pow(1 - f, 1.4); this.r = this.g = this.b = q; }

  /** Schaumkragen um Treibgut (`size` m): die Welle bricht am Holz, der Saum deckt die Schnittlinie zwischen Kiste und Wasser */
  collar(x: number, z: number, size: number) {
    const d = this.dist(x, z); if (!this.h || d > 160) return;
    this.lit(d, 0.72);
    const o = this.opt('dark', MODE.sea); o.frame = -1; o.yaw = rnd(0, 6.28); o.spin = rnd(-0.3, 0.3); o.grow = 1.4; o.alpha = 0.7;
    this.put('foam_whirl', x + rnd(-0.12, 0.12), 0, z + rnd(-0.12, 0.12), 0, 0, 0, size * rnd(0.92, 1.1), 1.5);
  }
  private opt(blend: 'add' | 'dark', mode: number): FlipbookOpts { const o = resetOpts(this.o); o.blend = blend; o.mode = mode; o.frame = 0; return o; }
  private put(id: SheetId, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, stretch = 0) {
    flipbooks().spawn(id, x, y, z, vx, vy, vz, size, this.r, this.g, this.b, life, stretch, this.o);
  }

  /** Rauch aus dem Kontingent: fehlt es, kommen weniger, größere Ballen */
  private puff(x: number, y: number, z: number, n: number) {
    const h = this.h!;
    let m = n;
    if (this.bank < n) { m = Math.max(1, Math.floor(this.bank)); this.stats.saved += n - m; if (this.bank < 1 && Math.random() < 0.5) return; _p.size *= 1.25; _p.grow *= 1.15; }
    this.bank = Math.max(0, this.bank - m); this.stats.puffs += m;
    _p.n = m;
    // weicher Auslauf an Boden oder Wasser
    _p.floor = Math.min(y, h.land(x, z) ? h.ground?.(x, z, y) ?? y - 0.8 : h.sea(x, z));
    h.smoke.puff(x, y, z, _p);
  }

  private emit(sys: ParticleSystem, n: number, x: number, y: number, z: number, speed: number, up: number, life: number, color: Color, gravity: number, spread: number, size?: number, vx?: number, vz?: number) {
    EO.speed = speed; EO.up = up; EO.life = life; EO.color = color; EO.gravity = gravity; EO.spread = spread; EO.size = size; EO.vx = vx; EO.vz = vz;
    sys.emit(n, x, y, z, EO);
  }

  // ------------------------------------------------------------------ Mündung

  /** Mörser hinter einer Mauer: Feuerstoß steil nach oben, dicke Pulversäule in Wurfrichtung */
  mortar(x: number, y: number, z: number, ux: number, uz: number) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone) return;
    this.hot(d, 1.35);
    this.flash(x, y + 0.8, z, 8, 0.13, this.r, this.g, this.b, VFX_PAL.hellfire, SIGN.corona);
    for (let j = 0; j < 3; j++) {
      this.hot(d, 1.35);
      const o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 1.7; o.drag = 3; o.glow = 1.4; o.pal = VFX_PAL.hellfire; o.yaw = rnd(-0.4, 0.4);
      this.put('fire_roar', x + ux * j * 0.6, y + 0.8 + j * 1.5, z + uz * j * 0.6, ux * 5, 9, uz * 5, 2.6 - 0.4 * j, 0.32 + 0.05 * j);
    }
    for (let j = 0; j < 4; j++) {
      Object.assign(_p, POWDER); _p.size = 1.5 + 0.3 * j; _p.grow = 7; _p.life = 5 + j * 0.5; _p.tone = 0.84; _p.vx = ux * (4 + j); _p.vy = 7 + j * 3; _p.vz = uz * (4 + j); _p.spread = 0.8; _p.rise = 0.7; _p.drag = 1.5; _p.alpha = 0.64; _p.glow = j ? 0.3 : 1.2; _p.jitter = 0.5;
      this.puff(x + ux, y + 1 + j * 0.8, z + uz, 1);
    }
    if (d < BATTLE_FX.gone * 0.4) this.emit(h.sparks, 18, x, y + 0.6, z, 3.5, 14, 1.2, EMBER, 11, 0.4, 1.1, ux * 4, uz * 4);
  }

  /** Schuss: `k` 1 = Schiffskanone, 0,45 = Drehbasse; (dx, dz) waagrechte Schussrichtung */
  muzzle(x: number, y: number, z: number, dx: number, dz: number, k = 1, own = false) {
    const h = this.h;
    if (!h) return;
    this.stats.muzzle++;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone) return;
    const near = d < BATTLE_FX.far || own;
    this.hot(d);
    // 1. weißer Feuerkern
    let o = this.opt('add', MODE.cam); o.frame = SIGN.corona; o.yaw = rnd(0, 6.28); o.grow = 1.5; o.glow = 0;
    this.r *= 1.5; this.g *= 1.35; this.b *= 1.1;
    this.put('ground_signs', x + dx * 0.7 * k, y, z + dz * 0.7 * k, 0, 0, 0, (near ? 3 : 4.4) * k, 0.085);
    // 2. Feuerlanze
    this.hot(d, 1.25);
    o = this.opt('add', MODE.cam); o.wide = 0.78; o.grow = 1.25; o.pal = VFX_PAL.hellfire; o.glow = 1.4;
    this.put('muzzle_jet', x, y, z, dx * 2, 0.15, dz * 2, rnd(5.2, 6.4) * k, 0.2, 1);
    if (!near) {
      Object.assign(_p, POWDER); _p.size = 2.4 * k; _p.grow = 9 * k; _p.life = 6; _p.vx = dx * 8; _p.vy = 0.5; _p.vz = dz * 8; _p.alpha = 0.78; _p.glow = 0.5;
      this.puff(x + dx * 1.4, y, z + dz * 1.4, 1);
      return;
    }
    this.emit(h.sparks, Math.round(9 * k), x + dx * 0.8, y, z + dz * 0.8, 3.4, 1.4, 0.5, FLASH, 5, 0.25, undefined, dx * 15 * k, dz * 15 * k);
    // 3. Pulverdampf: gestaffelter Schub – der letzte Ballen steht vor der Pforte, der erste schießt voraus. So liegt eine Bank in Schussrichtung,
    //    die der Wind als Ganzes abzieht, statt eines runden Knäuels
    //    (geht der Vorrat zur Neige: ein einziger, größerer Ballen je Rohr)
    const full = k > 0.7 ? 5 : 2, n = this.bank < 8 ? 1 : full;
    this.stats.saved += full - n;
    for (let j = 0; j < n; j++) {
      const q = n > 1 ? j / (n - 1) : 0.55, v = (2.5 + 15 * q) * k;
      Object.assign(_p, POWDER); _p.size = (1.3 + 0.7 * q) * k; _p.grow = (6.4 + 2.8 * q) * k; _p.life = rnd(7, 8.6) * (1 - 0.3 * q) * (0.5 + 0.5 * k);
      _p.vx = dx * v + rnd(-0.7, 0.7); _p.vy = 0.5 - 0.2 * q; _p.vz = dz * v + rnd(-0.7, 0.7); _p.spread = 0.5 * k; _p.rise = 0.34 - 0.14 * q; _p.drag = 1.7; _p.alpha = 1.05 - 0.2 * q; _p.glow = q < 0.5 ? 1.3 : 0.5; _p.jitter = 0.25 * k;
      if (n === 1) { _p.size *= 1.4; _p.grow *= 1.35; }
      this.puff(x + dx * (0.9 + 1.4 * q) * k, y, z + dz * (0.9 + 1.4 * q) * k, 1);
    }
  }

  // ------------------------------------------------------------------ Wasser

  /** Einschlag im Wasser: `k` 1 = Kanonenkugel (9 – 14 m), 0,3 = Drehbasse, 1,9 = Mörser; `base` = Höhe, falls nicht auf den Wellen (Flutkräfte an Land) */
  waterColumn(x: number, z: number, k = 1, base?: number) {
    const h = this.h;
    if (!h) return;
    this.stats.column++;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone) return;
    const y = base ?? h.sea(x, z), flat = base !== undefined && base > h.sea(x, z) + 0.6, H = rnd(BATTLE_FX.column[0], BATTLE_FX.column[1]) * k, life = 1.5 + 0.35 * Math.sqrt(k);
    // erst die Ringe auf den Wellen (der zweite beim Zusammenfall): sie liegen im Bild hinter dem Fuß der Säule, nie als Teller davor
    this.lit(d, 0.72, 1.3);
    let o = this.opt('dark', flat ? MODE.flat : MODE.sea); o.yaw = rnd(0, 6.28); o.grow = 2.6; o.alpha = 0.8;
    this.put('water_ring', x, y + (flat ? 0.12 : 0), z, 0, 0, 0, 3.6 * k + 1, 3);
    const fine = d < BATTLE_FX.far * 1.6;
    if (fine) {
      o.delay = life * 0.62; o.grow = 2.2; o.alpha = 0.7; o.yaw = rnd(0, 6.28);
      this.put('water_ring', x, y + (flat ? 0.12 : 0), z, 0, 0, 0, 4.4 * k + 1, 3.2);
    }
    // Säule: Blattbreite = Höhe ÷ 1,4 (die Krone füllt das Blatt); die Sonnenseite steht heller als der Himmel über der Kimm
    this.lit(d, 0.72, 1.42);
    o = this.opt('dark', MODE.up); o.yaw = Math.random() < 0.5 ? -1 : 1; o.grow = 1.06; o.alpha = 0.97; o.wide = rnd(1, 1.3);
    this.put('water_column', x, y - 0.15, z, 0, 0, 0, H / 1.4, life);
    if (!fine) return;
    // Tropfentrauben: hoch aus der Krone und flach aus dem Kranz
    this.emit(h.spray, Math.round(12 + 7 * k), x, y + 0.4, z, 1.8 * k + 0.6, 12 * Math.sqrt(k), 1.5, FOAM, 9.8, 0.9 * k, 0.5);
    this.emit(h.spray, Math.round(10 + 7 * k), x, y + 0.2, z, 4.8 * Math.sqrt(k), 4.6, 1, FOAM, 9.8, 1.1 * k, 0.45);
    // Gischtfahne: feiner Nebel bleibt in der Säule, fällt mit ihr zusammen und zieht mit dem Wind davon
    const m = k > 0.6 && d < BATTLE_FX.far ? 3 : 1;
    for (let j = 0; j < m; j++) {
      const q = m > 1 ? j / (m - 1) : 0.4;
      Object.assign(_p, POWDER); _p.size = (0.9 + 0.3 * q) * k; _p.grow = (4.4 + 1.6 * q) * k; _p.life = 2.4 + 1.2 * q; _p.tone = SPRAY; _p.vy = (1.2 + 4.6 * q) * Math.sqrt(k); _p.spread = 0.8; _p.rise = -0.5 - 0.5 * (1 - q); _p.drag = 1.5; _p.alpha = 0.27 - 0.06 * q; _p.wind = 1.1; _p.jitter = 0.4 * k;
      this.puff(x, y + (0.2 + 0.7 * q) * k, z, 1);
    }
  }

  // ------------------------------------------------------------------ Treffer am Schiff

  /** Treffer am Rumpf: (dx, dz) Flugrichtung der Kugel */
  hullHit(x: number, y: number, z: number, dx: number, dz: number, hull: string, brand = false, k = 1) {
    const h = this.h;
    if (!h) return;
    this.stats.hull++;
    const d = this.dist(x, z), near = d < BATTLE_FX.far;
    if (d > BATTLE_FX.gone) return;
    // Lichtriss und Glutball an der Bordwand (etwas zur Kamera hin, sonst steckt er im Holz)
    const cx = (this.cx - x) / (d || 1), cz = (this.cz - z) / (d || 1), X = x + cx * 0.6 - dx * 0.5, Z = z + cz * 0.6 - dz * 0.5;
    this.hot(d, 1.2);
    let o = this.opt('add', MODE.cam); o.frame = SIGN.corona; o.yaw = rnd(0, 6.28); o.grow = 1.4; o.glow = 0; o.pal = VFX_PAL.hellfire;
    this.put('ground_signs', X, y, Z, 0, 0, 0, 2.7 * k, 0.09);
    // die Bresche speit zurück: kurze Feuerlanze gegen die Flugrichtung, zwei zerrissene Flammen statt eines runden Balls
    o = this.opt('add', MODE.cam); o.wide = 0.9; o.grow = 1.3; o.pal = VFX_PAL.hellfire; o.glow = 1.2;
    this.put('muzzle_jet', X, y, Z, -dx * 2, 0.5, -dz * 2, 2.5 * k, 0.16, 1);
    this.hot(d, brand ? 1.5 : 1.05);
    o = this.opt('add', MODE.cam); o.frame = -1; o.drag = 3; o.lift = 1.8; o.glow = 1.4; o.pal = VFX_PAL.hellfire;
    for (let j = 0; j < 2; j++) { o.grow = 2 - 0.4 * j; o.spin = rnd(-1.4, 1.4); o.yaw = rnd(-0.7, 0.7); o.wide = rnd(0.55, 0.85); this.put('fire_roar', X + rnd(-0.35, 0.35), y + 0.3 * j, Z + rnd(-0.35, 0.35), -dx * (1 + 2 * j), 1.6 + j, -dz * (1 + 2 * j), (1.5 - 0.35 * j) * k, (brand ? 0.85 : 0.36) + 0.08 * j); }
    o.wide = 1;
    // Glut leckt noch kurz am zersplitterten Holz: schmale Zungen in ungleicher Größe, kein geschlossener Ball
    if (near) for (let j = 0; j < 3; j++) {
      this.hot(d, 0.9); o = this.opt('add', MODE.cam); o.frame = -1; o.drag = 2.4; o.lift = 2.2; o.glow = 1.1; o.pal = VFX_PAL.ember; o.grow = 1.5; o.yaw = rnd(-0.9, 0.9); o.spin = rnd(-0.8, 0.8); o.wide = rnd(0.4, 0.7); o.delay = 0.05 + 0.06 * j;
      this.put('fire_roar', X + rnd(-0.8, 0.8) * k, y + rnd(-0.35, 0.5) * k, Z + rnd(-0.8, 0.8) * k, -dx * rnd(0.6, 2.2), rnd(0.6, 2), -dz * rnd(0.6, 2.2), rnd(0.7, 1.25) * k, rnd(0.34, 0.6));
    }
    // Splitter: grobe Stücke fliegen mit der Kugel, feine spritzen zurück; ein Teil brennt
    h.debris.splinters(X, y, Z, dx * 0.4, dz * 0.4, near ? 7 : 3, hull, 0.4);
    if (near) h.debris.splinters(X, y + 0.2, Z, -dx, -dz, 9, hull, 0.25);
    if (near) {
      // brennende Späne: Glutspuren in hohem Bogen, zurück aus der Bresche
      for (let j = 0; j < 6; j++) {
        const a = rnd(0, 6.28), v = rnd(3, 8);
        this.hot(d, rnd(1.3, 2));
        o = this.opt('add', MODE.cam); o.frame = SIGN.ember; o.pal = VFX_PAL.hellfire; o.wide = 0.3; o.lift = -13; o.drag = 0.25; o.glow = 1; o.grow = 0.7;
        this.put('ground_signs', X, y, Z, Math.cos(a) * v - dx * 5, rnd(4, 9.5), Math.sin(a) * v - dz * 5, rnd(0.8, 1.35) * k, rnd(0.6, 1.05), 1);
      }
      this.emit(h.dust, 16, X, y, Z, 5.5, 5.5, 1.1, WOOD, 13, 0.4, 0.8, -dx * 4, -dz * 4);
      this.emit(h.sparks, brand ? 18 : 12, X, y, Z, 5, 5.5, 1.25, EMBER, 9.5, 0.35, 1.05, -dx * 2.5, -dz * 2.5);
    }
    Object.assign(_p, POWDER); _p.size = 0.95 * k; _p.grow = 3.8 * k; _p.life = rnd(1.9, 2.6); _p.tone = brand ? 0.12 : 0.34; _p.vx = -dx * 3.4; _p.vy = 1.4; _p.vz = -dz * 3.4; _p.spread = 0.8; _p.rise = 1.1; _p.alpha = brand ? 0.72 : 0.5; _p.glow = brand ? 1.4 : 0.8; _p.jitter = 0.5;
    this.puff(X, y, Z, near ? 2 : 1);
  }

  /** Treffer im Tuch: Fetzen und Fasern; Brandkugeln setzen es in Flammen */
  sailHit(x: number, y: number, z: number, dx: number, dz: number, sail: string, brand = false) {
    const h = this.h;
    if (!h) return;
    this.stats.sail++;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone) return;
    const near = d < BATTLE_FX.far;
    h.debris.shreds(x, y, z, dx, dz, near ? 12 : 4, sail);
    CLOTH.set(sail).lerp(FOAM, 0.35).multiplyScalar(0.8);
    if (near) this.emit(h.dust, 14, x, y, z, 2.6, 1.8, 1.6, CLOTH, 1.6, 0.6, 0.75, dx * 3, dz * 3);
    if (brand) {
      this.hot(d, 1.4);
      const o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 2; o.lift = 2.5; o.drag = 2; o.spin = rnd(-1, 1); o.glow = 1.4; o.pal = VFX_PAL.hellfire;
      this.put('fire_roar', x, y, z, dx, 1.5, dz, 2, 0.95);
      this.emit(h.sparks, 14, x, y, z, 3, 3, 1.3, EMBER, 4, 0.6);
    }
    Object.assign(_p, POWDER); _p.size = 0.8; _p.grow = 3.2; _p.life = 1.8; _p.tone = brand ? 0.2 : 0.95; _p.vx = dx * 4; _p.vz = dz * 4; _p.spread = 0.5; _p.rise = 0.3; _p.alpha = brand ? 0.65 : 0.35; _p.glow = brand ? 1.2 : 0; _p.jitter = 0.3;
    this.puff(x + dx, y, z + dz, 1);
  }

  /** Größe einer Kugel (Netz: 60 cm): nah wie Eisen aus dem Rohr (18 cm), fern größer, damit man die Flugbahn noch lesen kann */
  ballScale(x: number, z: number): number { const d = this.dist(x, z); return d < 12 ? 0.3 : Math.min(1.5, 0.3 + (d - 12) * 0.0125); }

  /** Rauchfahne einer fliegenden Kugel */
  ballTrail(x: number, y: number, z: number, vx: number, vy: number, vz: number, brand: boolean) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.far * 1.5) return;
    if (brand) {
      this.hot(d, 1.4);
      const o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 0.5; o.glow = 1; o.pal = VFX_PAL.hellfire;
      this.put('fire_roar', x, y, z, vx * 0.35, vy * 0.35, vz * 0.35, 1.25, 0.28);
      this.emit(h.sparks, 2, x, y, z, 0.6, 0.4, 0.6, EMBER, 5, 0.12);
    }
    Object.assign(_p, POWDER); _p.size = 0.34; _p.grow = 1.3; _p.life = 1.1; _p.tone = brand ? 0.25 : 0.92; _p.spread = 0.12; _p.rise = 0.2; _p.alpha = 0.34; _p.wind = 0.5; _p.glow = brand ? 1.2 : 0; _p.jitter = 0; _p.floor = y - 40;
    h.smoke.puff(x, y, z, _p);
  }

  // ------------------------------------------------------------------ Brand und Untergang

  /** fester Brandherd eines Schiffs (Anteil der Länge −0,5 … 0,5, quer −0,5 … 0,5) */
  private static site(id: string, i: number, out: { l: number; w: number }) {
    let n = 7 + i * 131; for (let c = 0; c < id.length; c++) n = (n * 31 + id.charCodeAt(c)) | 0;
    out.l = (((n >>> 3) % 97) / 97 - 0.5) * 0.3 + ((i % 3) - 1) * 0.24; out.w = (((n >>> 11) % 89) / 89 - 0.5) * 0.5;
  }

  /** Feuer an Deck: `heat` 0 … 1 (0,3 = schwelt, 1 = das ganze Deck brennt); je Logikschritt */
  burning(s: FxShip, dt: number, heat: number) {
    const h = this.h;
    if (!h || heat <= 0) return;
    const d = this.dist(s.x, s.z);
    if (d > BATTLE_FX.gone) return;
    const sites = heat > 0.75 ? 4 : heat > 0.4 ? 3 : 1, L = s.cls.L, W = s.cls.W, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    const deck = s.model.group.position.y + s.model.deckY, vx = fx * s.speed, vz = fz * s.speed, big = 0.55 + 0.5 * heat + L * 0.012;
    const lod = d < BATTLE_FX.far ? 1 : 0.45;
    for (let i = 0; i < sites; i++) {
      BattleFx.site(s.entityId, i, SITE);
      const x = s.x + fx * SITE.l * L + fz * SITE.w * W, z = s.z + fz * SITE.l * L - fx * SITE.w * W;
      if (Math.random() < dt * 9 * lod) {
        this.hot(d, 0.95 + 0.35 * Math.random());
        const o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 0.55; o.lift = 1.4; o.drag = 0.4; o.yaw = rnd(-0.35, 0.35); o.pal = VFX_PAL.hellfire; o.glow = 1.5; o.wide = 0.85;
        const q = big * rnd(1.9, 3.1);
        this.put('fire_roar', x + rnd(-0.6, 0.6) * big, deck + q * 0.32, z + rnd(-0.6, 0.6) * big, vx, 1.7 + heat, vz, q, rnd(0.5, 0.85));
      }
      if (Math.random() < dt * 7 * heat * lod) this.emit(h.sparks, 2, x, deck + 1, z, 1.2, 5.5, 1.5, EMBER, -1.6, 0.9 * big, 0.9, vx, vz);
    }
    if (Math.random() < dt * (3 + 6 * heat) * (0.5 + 0.5 * lod)) {
      BattleFx.site(s.entityId, (Math.random() * sites) | 0, SITE);
      const x = s.x + fx * SITE.l * L + fz * SITE.w * W, z = s.z + fz * SITE.l * L - fx * SITE.w * W;
      Object.assign(_p, POWDER); _p.size = 1.5 * big; _p.grow = (7 + 6 * heat) * big; _p.life = 7 + 3 * heat; _p.tone = CLOTH.setRGB(1.12, 1, 0.9).multiplyScalar(0.3 - 0.21 * heat); _p.vx = vx * 0.6; _p.vy = 3; _p.vz = vz * 0.6; _p.spread = 0.6; _p.rise = 1.7; _p.drag = 0.8; _p.alpha = 0.34 + 0.2 * heat; _p.glow = 0.9 * heat; _p.wind = 1.05; _p.jitter = 0.7 * big;
      this.puff(x, deck + 1.6 * big, z, 1);
    }
  }

  /** Schwelender Schaden ohne offenes Feuer */
  smoulder(s: FxShip, dt: number, k: number) {
    // 6.0: eine Stelle, bei schwererem Schaden eine zweite; dicht hintereinander und dünn, damit ein Rauchfaden entsteht und keine Kette aus Bällen
    // Größe und Lebensdauer wachsen mit Schiff und Schaden: ein Jäger mit einem Drittel Rumpf zieht eine Fahne von gut zehn Metern Höhe
    if (!this.h || Math.random() > dt * (3 + k * 2.6)) return;
    if (this.dist(s.x, s.z) > BATTLE_FX.gone) return;
    const big = 0.5 + s.cls.L * 0.018;
    BattleFx.site(s.entityId, k > 0.5 && Math.random() < 0.4 ? 1 : 0, SITE);
    const fx = Math.sin(s.heading), fz = Math.cos(s.heading), x = s.x + fx * SITE.l * s.cls.L + fz * SITE.w * s.cls.W, z = s.z + fz * SITE.l * s.cls.L - fx * SITE.w * s.cls.W;
    Object.assign(_p, POWDER); _p.size = 1.2 * big; _p.grow = (6 + 6 * k) * big; _p.life = 6 + 4 * k; _p.tone = 0.5 - 0.3 * k; _p.vx = fx * s.speed * 0.6; _p.vy = 2.2; _p.vz = fz * s.speed * 0.6; _p.spread = 0.3; _p.rise = 1.3; _p.drag = 0.8; _p.alpha = 0.29 + 0.11 * k; _p.wind = 1; _p.jitter = 0.4;
    this.puff(x, s.model.group.position.y + s.model.deckY + 0.5, z, 1);
  }

  /** Untergang, je Logikschritt: `t` Sekunden seit dem Kentern */
  sinking(s: FxShip, dt: number, t: number) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(s.x, s.z), t0 = this.sunk.get(s) ?? 0, L = s.cls.L, W = s.cls.W, fx = Math.sin(s.heading), fz = Math.cos(s.heading);
    this.sunk.set(s, t);
    if (d > BATTLE_FX.gone) return;
    const at = (q: number) => t0 < q && t >= q;
    if (at(0.2)) this.stats.sink++;
    const lod = d < BATTLE_FX.far ? 1 : 0.4;
    // Feuer und Ruß, solange das Deck über Wasser steht; wo es eintaucht, zischt Dampf
    const deck = s.model.group.position.y + s.model.deckY;
    if (deck > 0.4) this.burning(s, dt, Math.min(1, 0.55 + deck * 0.05));
    if (t < 7 && Math.random() < dt * 5 * lod) {
      const q = rnd(-0.45, 0.45) * L, w = (Math.random() < 0.5 ? -0.5 : 0.5) * W, x = s.x + fx * q + fz * w, z = s.z + fz * q - fx * w;
      Object.assign(_p, POWDER); _p.size = 1.2; _p.grow = 5; _p.life = 2.6; _p.tone = 1; _p.vy = 2.2; _p.spread = 0.8; _p.rise = 0.6; _p.alpha = 0.26; _p.wind = 0.9; _p.jitter = 0.8;
      this.puff(x, h.sea(x, z) + 0.3, z, 1);
    }
    // Luft aus dem Rumpf: aufbrechende Blasenfelder und kleine Fontänen
    if (Math.random() < dt * (4 + 6 * Math.min(1, t / 4)) * lod) {
      const r = 1 - Math.min(0.55, t * 0.05), q = rnd(-0.5, 0.5) * L * r, w = rnd(-0.6, 0.6) * W, x = s.x + fx * q + fz * w, z = s.z + fz * q - fx * w, y = h.sea(x, z);
      this.lit(d, 0.72);
      const o = this.opt('dark', MODE.sea); o.yaw = rnd(0, 6.28); o.grow = 1.7; o.alpha = 0.85;
      this.put('water_ring', x, y, z, 0, 0, 0, rnd(1.6, 3.4), 1.1);
      if (Math.random() < 0.55) { const u = this.opt('dark', MODE.up); u.yaw = Math.random() < 0.5 ? -1 : 1; u.alpha = 0.9; this.put('water_column', x, y - 0.1, z, 0, 0, 0, rnd(1.1, 2.4), 0.95); }
      this.emit(h.spray, 7, x, y + 0.1, z, 1.5, 3.6, 0.6, FOAM, 9.8, 0.6, 0.2);
    }
    // Strudel: zieht sich über dem Wrack zusammen
    for (const q of WHIRL) if (at(q)) {
      // erst der dunkle Trichter, darüber der drehende Schaum
      this.r = this.g = this.b = 0.6;
      let o = this.opt('dark', MODE.sea); o.frame = SIGN.corona; o.pal = VFX_PAL.soot; o.yaw = rnd(0, 6.28); o.spin = -1.2; o.grow = 0.9; o.alpha = 0.6;
      this.put('ground_signs', s.x, 0, s.z, 0, 0, 0, L * (0.4 + q * 0.04), 3.6);
      this.lit(d, 0.72, 1.25);
      o = this.opt('dark', MODE.sea); o.frame = -1; o.yaw = rnd(0, 6.28); o.spin = -0.9 - q * 0.09; o.grow = 0.84; o.alpha = 1;
      this.put('foam_whirl', s.x, 0, s.z, 0, 0, 0, L * (0.8 + q * 0.07), 3.8);
    }
    // der letzte Stoß Luft und die Trümmer, die wieder hochkommen
    if (at(5.4)) {
      this.waterColumn(s.x, s.z, 0.75 + L * 0.018);
      this.waterColumn(s.x + fx * L * 0.22, s.z + fz * L * 0.22, 0.5);
      this.waterColumn(s.x - fx * L * 0.24, s.z - fz * L * 0.24, 0.45);
    }
    for (const q of SURFACE) if (at(q)) {
      h.debris.surface(s.x, s.z, L, W, s.heading, s.look.hull);
      const x = s.x + rnd(-0.3, 0.3) * L, z = s.z + rnd(-0.3, 0.3) * L;
      this.waterColumn(x, z, 0.32);
    }
  }

  // ------------------------------------------------------------------ Land

  /** Einschlag an Land: `k` 1 = Kanonenkugel, 2 = Bombardement (mit Feuerball und Staubpilz); `fire` false = reine Erdkraft */
  landHit(x: number, y: number, z: number, k = 1, tone = 1, fire = true) {
    const h = this.h;
    if (!h) return;
    this.stats.land++;
    const d = this.dist(x, z), near = d < BATTLE_FX.far;
    if (d > BATTLE_FX.gone) return;
    const big = k > 1.5 && fire, H = rnd(4.6, 6.2) * k;
    // Krater zuerst, dann der Feuerkern im Boden (er wird von der Erde verdeckt), davor die Fontäne in der Farbe des Bodens
    h.scorch?.(x, y, z, (big ? 2.4 : 3.1) * k, true);
    this.hot(d, 1.1);
    let o = this.opt('add', MODE.cam); o.frame = SIGN.corona; o.yaw = rnd(0, 6.28); o.glow = 0; o.pal = VFX_PAL.hellfire; o.grow = 1.4;
    if (fire) {
      this.put('ground_signs', x, y + 0.5 * k, z, 0, 0, 0, 2.6 * k, 0.09);
      if (!big) { o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 1.7; o.drag = 3; o.lift = 2; o.wide = 0.8; o.yaw = rnd(-0.6, 0.6); o.glow = 1.3; o.pal = VFX_PAL.hellfire; this.put('fire_roar', x, y + 0.5 * k, z, 0, 2.2, 0, 1.3 * k, 0.3); }
    }
    this.earth(d, x, z, tone);
    o = this.opt('dark', MODE.up); o.yaw = Math.random() < 0.5 ? -1 : 1; o.grow = 1.08; o.wide = 0.95;
    this.put('earth_burst', x, y + 0.14, z, 0, 0, 0, H / 0.85, 1.15 + 0.35 * k);
    if (big) {
      this.fireball(x, y, z, k, d);
      // Staubpilz: Stiel, dann der Hut, der sich darüber ausrollt
      for (let j = 0; j < 3; j++) {
        Object.assign(_p, POWDER); _p.size = (0.8 + j * 0.25) * k; _p.grow = (2.4 + j * 0.9) * k; _p.life = 3.4 + j * 0.8; _p.tone = j ? CLOTH.copy(SOILC).multiplyScalar(0.55) : 0.12; _p.vy = 5 + j * 3.4; _p.spread = 0.5; _p.rise = 0.9; _p.drag = 1.5; _p.alpha = 0.72; _p.glow = 1.2 - j * 0.3; _p.wind = 0.55; _p.jitter = 0.3 * k;
        this.puff(x, y + 0.8 * k + j * 0.7 * k, z, 1);
      }
      for (let j = 0; j < 4; j++) {
        const a = j * 1.57 + 0.4;
        Object.assign(_p, POWDER); _p.size = 1.1 * k; _p.grow = 4 * k; _p.life = 5; _p.tone = CLOTH.copy(SOILC).multiplyScalar(0.5); _p.vx = Math.cos(a) * 3.2; _p.vy = 9.5; _p.vz = Math.sin(a) * 3.2; _p.spread = 0.5; _p.rise = 0.7; _p.drag = 1.5; _p.alpha = 0.62; _p.glow = 0.7; _p.wind = 0.55; _p.jitter = 0.2 * k;
        this.puff(x, y + 1.6 * k, z, 1);
      }
      h.scorch?.(x, y, z, 3.6 * k);
    } else {
      Object.assign(_p, POWDER); _p.size = 1.3; _p.grow = 5; _p.life = 3; _p.tone = CLOTH.copy(SOILC).multiplyScalar(0.95); _p.vy = 2.2; _p.spread = 1; _p.rise = 0.2; _p.drag = 2; _p.alpha = 0.27; _p.wind = 0.8;
      this.puff(x, y + 0.8, z, near ? 2 : 1);
    }
    if (!near) return;
    // Schollen und Steine fliegen als echte Brocken, dazwischen rieselt heller Sand; Glut
    h.debris.rocks(x, y, z, 0, 0, Math.round(22 * Math.min(2, k)), CLOTH.copy(SOILC).multiplyScalar(0.92).getHex(), Math.min(2, Math.sqrt(k)), y);
    this.emit(h.dust, Math.round(10 * k), x, y + 0.2, z, 4 * Math.sqrt(k), 8 * Math.sqrt(k), 1.1, CLOTH.copy(SOILC).multiplyScalar(0.9), 15, 0.5 * k, 0.45);
    if (fire) this.emit(h.sparks, Math.round(8 * k), x, y + 0.3, z, 5, 6, 0.9, EMBER, 11, 0.4 * k);
    this.dustWave(x, y, z, 2.6 * k, tone);
  }

  /** Kugel in Mauerwerk: Lichtriss, Steinstaub schießt heraus, Brocken und Funken; `k` 1 = Treffer, 1,6 = Bresche */
  wallHit(x: number, y: number, z: number, dx: number, dz: number, stone: string, k = 1) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(x, z), near = d < BATTLE_FX.far;
    if (d > BATTLE_FX.gone) return;
    const X = x - dx * 0.6, Z = z - dz * 0.6;
    this.hot(d, 1.15);
    this.flash(X, y, Z, 4.6 * k, 0.11, this.r, this.g, this.b, VFX_PAL.hellfire);
    this.hot(d, 1);
    let o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 1.7; o.drag = 3; o.glow = 1.2; o.pal = VFX_PAL.hellfire; o.yaw = rnd(0, 6.28);
    this.put('fire_roar', X, y, Z, -dx * 2, 1, -dz * 2, 1.7 * k, 0.32);
    const tone = this.rubble(stone);
    this.lit(d, 0.5, 1.15); this.r *= tone.r * 1.25; this.g *= tone.g * 1.25; this.b *= tone.b * 1.25;
    o = this.opt('dark', MODE.cam); o.yaw = rnd(-0.5, 0.5); o.grow = 1.3; o.pal = VFX_PAL.powder; o.alpha = 0.9;
    this.put('earth_burst', X, y - 0.4, Z, -dx * 3, 0.5, -dz * 3, 3.4 * k, 0.9);
    h.debris.rocks(x - dx * 0.4, y, z - dz * 0.4, -dx, -dz, near ? Math.round(12 * k) : 4, STONEC.getHex(), 1.15 * k);
    if (near) {
      CLOTH.copy(STONEC).multiplyScalar(0.48);
      this.emit(h.dust, Math.round(14 * k), X, y, Z, 5, 5, 1.3, CLOTH, 14, 0.4 * k, 1, -dx * 4, -dz * 4);
      this.emit(h.sparks, Math.round(9 * k), X, y, Z, 5, 4, 0.8, EMBER, 11, 0.3, 0.95, -dx * 3, -dz * 3);
    }
    Object.assign(_p, POWDER); _p.size = 1.2 * k; _p.grow = 5.4 * k; _p.life = 3.4; _p.tone = tone; _p.vx = -dx * 3; _p.vy = 0.8; _p.vz = -dz * 3; _p.spread = 0.8; _p.rise = 0.2; _p.drag = 1.8; _p.alpha = 0.66; _p.jitter = 0.4 * k;
    this.puff(X, y, Z, near ? 2 : 1);
  }

  /** Bauwerk stürzt ein: Glutball im Inneren, Staub quillt am Fuß heraus und steigt als Wolke, Brocken fliegen */
  collapse(x: number, y: number, z: number, w: number, height: number, stone: string) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone * 1.6) return;
    const k = Math.max(1.2, Math.min(3, w / 6));
    this.explode(x, y + height * 0.4, z, k);
    const tone = this.rubble(stone);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + rnd(0, 1);
      this.lit(d, 0.42, 1.1); this.r *= tone.r * 1.25; this.g *= tone.g * 1.25; this.b *= tone.b * 1.25;
      const o = this.opt('dark', MODE.up); o.pal = VFX_PAL.powder; o.yaw = i & 1 ? 1 : -1; o.grow = 1.2; o.delay = i * 0.07; // Steinmehl, keine Erde o.wide = rnd(1.1, 1.5);
      this.put('earth_burst', x + Math.cos(a) * w * 0.4, y - 0.2, z + Math.sin(a) * w * 0.4, 0, 0, 0, (4 + height * 0.3) * rnd(0.8, 1.1), 1.8);
    }
    // Staubwalze: steht vom ersten Bild an rings um den Fuß (dahinter sackt die Mauer weg), rollt flach nach außen und bleibt lange liegen
    const ring = Math.round(Math.max(10, Math.min(16, w * 1.1)));
    for (let j = 0; j < ring; j++) {
      const a = (j / ring) * 6.283 + rnd(-0.15, 0.15), v = rnd(4.5, 8);
      Object.assign(_p, POWDER); _p.size = Math.max(3, w * 0.24); _p.grow = _p.size * rnd(1.9, 2.5); _p.life = rnd(6.5, 9); _p.tone = tone; _p.vx = Math.cos(a) * v; _p.vy = rnd(0.5, 1.3); _p.vz = Math.sin(a) * v; _p.spread = 0.6; _p.rise = 0.12; _p.drag = 1.1; _p.alpha = 0.92; _p.wind = 0.45; _p.jitter = w * 0.06; _p.age = 0.25;
      this.puff(x + Math.cos(a) * w * 0.46, y + _p.size * 0.35, z + Math.sin(a) * w * 0.46, 1);
    }
    // darüber quillt der Schutt auf: untere Ballen dicht, obere kleiner und dünner, alle hängen mit der Walze zusammen
    for (let j = 0; j < 8; j++) {
      const q = j / 7, a = j * 2.4;
      Object.assign(_p, POWDER); _p.size = Math.max(2.6, w * (0.27 - 0.1 * q)); _p.grow = _p.size * 2.1; _p.life = 7 - 2 * q; _p.tone = tone; _p.vx = Math.cos(a) * 1.8; _p.vy = 1 + 3.4 * q; _p.vz = Math.sin(a) * 1.8; _p.spread = 0.7; _p.rise = 0.3; _p.drag = 1.2; _p.alpha = 0.92 - 0.25 * q; _p.wind = 0.6; _p.jitter = w * 0.12; _p.age = 0.2; _p.glow = q > 0.5 ? 0.5 : 0;
      this.puff(x, y + height * (0.12 + 0.6 * q), z, 1);
    }
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.6; h.debris.rocks(x + Math.cos(a) * w * 0.25, y + height * (0.35 + 0.15 * i), z + Math.sin(a) * w * 0.25, Math.cos(a) * 0.5, Math.sin(a) * 0.5, 12, STONEC.getHex(), 1.5 + 0.4 * k, y); }
    if (d < BATTLE_FX.far * 1.6) {
      CLOTH.copy(STONEC).multiplyScalar(0.48);
      this.emit(h.dust, 46, x, y + height * 0.5, z, 9, 10, 2, CLOTH, 14, w * 0.3, 1.25);
      this.emit(h.sparks, 34, x, y + height * 0.5, z, 9, 9, 1.6, EMBER, 11, w * 0.2, 1.1);
    }
  }

  /** Bruchfarbe eines Mauersteins (innen wärmer als die Wetterseite) nach `STONEC`; zurück kommt der Ton seines Staubs */
  private rubble(stone: string): Color {
    STONEC.set(stone).lerp(MORTAR, 0.5);
    const l = Math.max(0.05, STONEC.r * 0.3 + STONEC.g * 0.6 + STONEC.b * 0.1);
    DUSTC.copy(STONEC).multiplyScalar(0.7 / l).lerp(SMOKE_TONE, 0.08);
    DUSTC.r *= 1.08; DUSTC.b *= 0.86; // Steinmehl: das Himmelslicht färbt Wolken blau, Kalkstaub bleibt warm
    STONEC.r = Math.min(1, STONEC.r * 1.35); STONEC.g = Math.min(1, STONEC.g * 1.26); STONEC.b = Math.min(1, STONEC.b * 1.08); // frische Bruchflächen sind heller als die Wetterseite
    return DUSTC;
  }

  /** Glutball aus vier ineinander steigenden Flammen */
  private fireball(x: number, y: number, z: number, k: number, d: number) {
    for (let j = 0; j < 4; j++) {
      const a = j * 1.57 + rnd(0, 1);
      this.hot(d, 1.35);
      const o = this.opt('add', MODE.cam); o.frame = -1; o.grow = 1.9; o.lift = 2.2; o.drag = 2.4; o.spin = rnd(-1, 1); o.yaw = a; o.glow = 1.5; o.pal = VFX_PAL.hellfire;
      this.put('fire_roar', x + Math.cos(a) * 0.5 * k, y + 0.8 * k + j * 0.35, z + Math.sin(a) * 0.5 * k, Math.cos(a) * 3, 3.6 + j, Math.sin(a) * 3, 1.5 * k, 0.5 + j * 0.07);
    }
  }

  /** Sprenggranate an Deck oder an einer Mauer: Lichtriss, Glutball, Ruß und Funken (keine Erde) */
  explode(x: number, y: number, z: number, k = 1) {
    const h = this.h;
    if (!h) return;
    const d = this.dist(x, z);
    if (d > BATTLE_FX.gone) return;
    this.hot(d, 1.3);
    this.flash(x, y + 0.6 * k, z, 6 * k, 0.12, this.r, this.g, this.b, VFX_PAL.hellfire);
    this.fireball(x, y, z, k, d);
    // der Rand reißt auf: Feuerzungen in alle Richtungen statt eines geschlossenen Rings
    for (let j = 0; j < 5; j++) {
      const a = j * 1.2566 + rnd(-0.4, 0.4), v = rnd(2.4, 5) * k;
      this.hot(d, 1.05); const o = this.opt('add', MODE.cam); o.frame = -1; o.drag = 2.6; o.lift = 1.6; o.grow = 1.6; o.glow = 1.2; o.pal = VFX_PAL.hellfire; o.yaw = rnd(-1.2, 1.2); o.spin = rnd(-0.8, 0.8); o.wide = rnd(0.5, 0.8); o.delay = 0.03 * j;
      this.put('fire_roar', x + Math.cos(a) * 0.7 * k, y + rnd(0.3, 1.5) * k, z + Math.sin(a) * 0.7 * k, Math.cos(a) * v, rnd(1, 3.4) * k, Math.sin(a) * v, rnd(1.3, 2.1) * k, rnd(0.4, 0.66));
    }
    for (let j = 0; j < 3; j++) {
      Object.assign(_p, POWDER); _p.size = (1 + 0.3 * j) * k; _p.grow = 4.4 * k; _p.life = 3 + j * 0.7; _p.tone = 0.22 + 0.06 * j; _p.vy = 3.4 + j * 2; _p.spread = 0.7; _p.rise = 0.9; _p.alpha = 0.72; _p.glow = 1.2 - 0.3 * j; _p.wind = 0.6; _p.jitter = 0.3 * k;
      this.puff(x, y + 0.8 * k + 0.6 * j, z, 1);
    }
    if (d < BATTLE_FX.far) this.emit(h.sparks, Math.round(16 * k), x, y + 0.5, z, 6, 7, 1.3, EMBER, 10, 0.4 * k, 1.05);
  }

  /** Front einer großen Ringwelle (Leviathan): ein Kranz aus brechenden Kämmen beim Halbmesser `r`; je Schritt der Welle rufen */
  surge(x: number, z: number, r: number, k: number) {
    const h = this.h;
    if (!h || r < 1) return;
    const n = Math.max(6, Math.min(36, Math.round((r * 6.283) / 11))), off = rnd(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = off + ((i + rnd(-0.3, 0.3)) / n) * 6.283, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r, d = this.dist(X, Z);
      if (d > 420 || h.land(X, Z)) continue;
      const y = h.sea(X, Z);
      this.lit(d, 0.72);
      let o = this.opt('dark', MODE.up); o.yaw = Math.random() < 0.5 ? -1 : 1; o.wide = rnd(1.7, 2.6); o.alpha = 0.55 + 0.4 * k; o.grow = 1.1;
      this.put('water_column', X, y - 0.3, Z, Math.sin(a) * 26, 0, Math.cos(a) * 26, rnd(2, 3.6) * (0.5 + 0.6 * k), 0.85);
      if (i % 2) continue;
      o = this.opt('dark', MODE.sea); o.yaw = rnd(0, 6.28); o.grow = 1.7; o.alpha = 0.7 * k + 0.15;
      this.put('water_ring', X, y, Z, Math.sin(a) * 14, 0, Math.cos(a) * 14, rnd(6, 10), 1.1);
      if (d < 160) this.emit(h.spray, 3, X, y + 0.5, Z, 1.6, 4.5, 0.9, FOAM, 9.8, 1.2, 0.8, Math.sin(a) * 18, Math.cos(a) * 18);
    }
  }

  /** flache Staubwelle, die über den Boden läuft (schwere Landungen, Einschläge) */
  dustWave(x: number, y: number, z: number, r: number, tone = 1) {
    if (!this.h) return;
    const n = 6, d = this.dist(x, z);
    if (d > BATTLE_FX.far) return;
    const wet = !this.h.land(x, z) && y < this.h.sea(x, z) + 0.7; // auf dem Wasser stäubt Gischt, kein Sand
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd(0, 0.7), v = r * 2.3;
      Object.assign(_p, POWDER); _p.size = 0.35 * r; _p.grow = 0.8 * r; _p.life = 1.25; _p.tone = wet ? 1 : this.soil(x, z, CLOTH) ? CLOTH.multiplyScalar(0.85 * tone) : CLOTH.copy(DUST).multiplyScalar(1.35 * tone); _p.vx = Math.cos(a) * v; _p.vy = 0.5; _p.vz = Math.sin(a) * v; _p.spread = 0.3; _p.rise = 0.15; _p.drag = 2.8; _p.alpha = 0.3; _p.wind = 0.3; _p.jitter = 0.1;
      _p.floor = y; _p.n = 1;
      this.h.smoke.puff(x + Math.cos(a) * r * 0.25, y + 0.3, z + Math.sin(a) * r * 0.25, _p);
    }
  }

  /** Lichtriss eines Treffers (Klinge, Kugel, Faust): gezackter Stern statt der gelben Comic-Sterne; `cell` aus `SIGN` */
  flash(x: number, y: number, z: number, size: number, life: number, r: number, g: number, b: number, pal: number, cell: number = SIGN.star, yaw = rnd(0, 6.28), grow = 1.3): boolean {
    const o = this.opt('add', MODE.cam); o.frame = cell; o.yaw = yaw; o.grow = grow; o.glow = 0; o.pal = pal;
    return flipbooks().spawn('ground_signs', x, y, z, 0, 0, 0, size, r, g, b, life, 0, o);
  }
}

const SITE = { l: 0, w: 0 };
const WHIRL = [1.4, 3.2, 5, 6.8, 8.6] as const;
const SURFACE = [6.2, 7.4] as const;

let one: BattleFx | null = null;
/** der Effekt-Baukasten der Seeschlacht (lebt mit der Seite) */
export function battleFx(): BattleFx { return (one ??= new BattleFx()); }
