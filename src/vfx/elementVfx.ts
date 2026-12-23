// Update 6.0 (1.4) – Die fünf Signaturen der Kräfte. Jede Kraft soll man am Umriss erkennen, nicht erst an der Farbe:
//
//   Inferno       (feuer, meteor)               lodernde Zungen, Glutregen, schwarzer Schwarzpulver-Qualm, Brandfleck
//   Sturm         (blitz, sturm)                zackige Entladung aus dem Himmel, Risse aus Licht am Boden, harter kurzer Schlag
//   Frost/Geister (eis, flut, geist)            treibende Schleier, Reifstern am Boden, Wassersäule, kalter Bodennebel
//   Blut/Schatten (schatten, schwerkraft, klinge) gekreuzte Klingenschnitte, dunkle Schleier, die nach innen stürzen, blutroter Rand
//   Königslicht   (licht, koerper)              Strahlenkranz, Heilwelle mit aufsteigenden Lichtfäden, goldene Funken
//   dazu Erde (Erdfontäne, Brocken) und Gift (Giftschwaden).
//
// Gezeichnet wird nur mit vorhandenen Pools: Flipbook-Atlanten, Bodenzeichen, Teilchen, Rauch. Keine eigenen Netze, keine Materialien, nichts
// Neues je Treffer. Reichweiten, Schaden und Zeiten bestimmt weiter der Aufrufer.
import { Color } from 'three';
import type { CataclysmFx } from '../combat/cataclysmFx';
import type { FxKind } from '../data/combat';
import type { Element } from '../data/skills';
import { MODE, SIGN, flipbookOpts, flipbooks, resetOpts, type FlipbookBlend, type SheetId } from '../render/vfxFlipbookPool';
import { aaaVfx } from './aaaVfxPools';
import { VFX_PAL } from './aaaVfxShaders';
import { battleFx } from './battleFx';
import { groundSigns } from './groundSigns';

const O = flipbookOpts();
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;
const COL = new Color(), INK = new Color();

/** Sichel-Netze der Effekt-Schmiede (fliegende Klingen); setzt die Welt zusammen mit dem Effekt-Pool */
let blades: CataclysmFx | null = null;
export function setBladePool(p: CataclysmFx | null) { blades = p; }

/** Palette je Kraft */
export const ELEMENT_PAL: Readonly<Record<Element, number>> = {
  feuer: VFX_PAL.hellfire, meteor: VFX_PAL.hellfire, blitz: VFX_PAL.storm, sturm: VFX_PAL.storm, eis: VFX_PAL.frost, flut: VFX_PAL.frost, geist: VFX_PAL.ghostfire,
  schatten: VFX_PAL.abyss, schwerkraft: VFX_PAL.abyss, klinge: VFX_PAL.blood, licht: VFX_PAL.royal, koerper: VFX_PAL.royal, erde: VFX_PAL.ember, gift: VFX_PAL.ghostfire,
};

const HEX_PAL = new Map<string, number>();
/** nächste Palette zu einer Farbangabe (Trefferfarben der Waffen und Künste); je Farbe einmal gerechnet */
export function palOfHex(hex: string): number {
  const hit = HEX_PAL.get(hex);
  if (hit !== undefined) return hit;
  const n = parseInt(hex.replace('#', ''), 16), r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let p: number = VFX_PAL.royal;
  if (Number.isFinite(n) && d > 0.08) {
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    p = h < 12 || h >= 325 ? VFX_PAL.blood : h < 38 ? VFX_PAL.hellfire : h < 75 ? VFX_PAL.royal : h < 178 ? VFX_PAL.ghostfire : h < 205 ? VFX_PAL.frost : h < 250 ? VFX_PAL.storm : VFX_PAL.abyss;
  }
  HEX_PAL.set(hex, p);
  return p;
}

function put(id: SheetId, blend: FlipbookBlend, mode: number, pal: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, k: number, life: number,
  frame = -1, yaw = 0, grow = 1, delay = 0, wide = 1, spin = 0, drag = 0, lift = 0, stretch = 0, alpha = 1): boolean {
  resetOpts(O);
  O.blend = blend; O.mode = mode; O.pal = pal; O.frame = frame; O.yaw = yaw; O.grow = grow; O.delay = delay; O.wide = wide; O.spin = spin; O.drag = drag; O.lift = lift; O.alpha = alpha;
  return flipbooks().spawn(id, x, y, z, vx, vy, vz, size, k, k, k, life, stretch, O);
}

/** zackiger Blitz vom Himmel (oder aus der Höhe `h`) auf den Ort: zwei versetzte Entladungen, Nachglimmen */
export function skyBolt(x: number, y: number, z: number, h: number, w: number, pal: number = VFX_PAL.storm) {
  for (let i = 0; i < 3; i++) put('lightning_arc', 'add', MODE.up, pal, x + rnd(-0.12, 0.12) * w, y, z + rnd(-0.12, 0.12) * w, 0, 0, 0, h, i ? 1.1 : 2.2, i ? 0.16 : 0.24, -1, Math.random() < 0.5 ? -1 : 1, 1, i * 0.055, (w / h) * rnd(0.7, 1.1));
}

/** drei gekreuzte Klingenschnitte in der Luft (Blut/Schatten) */
export function crossCuts(x: number, y: number, z: number, size: number, pal: number, n = 3) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, TAU), c = Math.cos(a) * 4, s = Math.sin(a) * 4;
    // dunkler Riss, darin die glühende Schneide (gestreckte Glutspur quer durch das Ziel)
    put('ground_signs', 'dark', MODE.cam, VFX_PAL.soot, x, y, z, 0, 0, 0, size * 1.5, 1, 0.3, SIGN.ember, a, 1.25, i * 0.045, 0.8);
    put('ground_signs', 'add', MODE.cam, pal, x + c * 0.01, y + s * 0.01, z, 0, 0, 0, size * 1.4, 1.9, 0.2, SIGN.ember, a, 1.35, i * 0.045, 0.34);
  }
}

/**
 * Einschlag einer Kraft. `s` = Größe (1 ≈ 2 m Umkreis, auf See bis 4), `y` = Höhe des Einschlags, `gy` = Boden, Deck oder Meer darunter.
 * Liefert false, solange die Bilderfolgen noch laden (dann zeigt der Aufrufer nur Funken und Rauch).
 */
export function elementImpact(el: Element, x: number, y: number, z: number, gy: number, s: number): boolean {
  const f = flipbooks(), G = groundSigns(), pal = ELEMENT_PAL[el];
  if (!f.battleReady) { f.ensureBattle(); return false; }
  switch (el) {
    case 'feuer': case 'meteor': {
      const m = el === 'meteor' ? 1.25 : 1;
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.8 * s, z, 0, 0, 0, 4.6 * s * m, 1.5, 0.13, SIGN.star, rnd(0, TAU), 1.4);
      const n = Math.round(4 + 2 * s);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd(-0.3, 0.3), d = rnd(0.2, 1) * s;
        put('fire_roar', 'add', MODE.cam, pal, x + Math.cos(a) * d, y + 0.7 * s, z + Math.sin(a) * d, Math.cos(a) * 1.4 * s, rnd(1.6, 3.2) * s * 0.7, Math.sin(a) * 1.4 * s, rnd(1.5, 2.3) * s * m, 1.25, rnd(0.5, 0.8), -1, a, 1.45, rnd(0, 0.1), 0.85, rnd(-0.8, 0.8), 1.4, 1.6);
      }
      put('ember_burst', 'add', MODE.cam, pal, x, y + 0.8 * s, z, 0, 1, 0, 3.6 * s * m, 1.2, 0.75, -1, 0, 1.5);
      G.wave(x, gy, z, 2.6 * s * m, 0.5, { cell: SIGN.shock, pal, a: 0.9 });
      break;
    }
    case 'blitz': {
      const n = Math.max(1, Math.round(s * 0.9));
      for (let i = 0; i < n; i++) skyBolt(x + rnd(-1, 1) * s * (i ? 0.8 : 0.1), gy, z + rnd(-1, 1) * s * (i ? 0.8 : 0.1), 20 + 4 * s, 3.2 + s);
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.5 * s, z, 0, 0, 0, 5 * s, 1.6, 0.14, SIGN.corona, rnd(0, TAU), 1.2);
      put('ground_signs', 'add', MODE.flat, pal, x, gy + 0.14, z, 0, 0, 0, 3.6 * s, 1.5, 0.5, SIGN.crack, rnd(0, TAU), 1.5);
      for (let i = 0; i < 3; i++) put('lightning_arc', 'add', MODE.cam, pal, x + rnd(-1, 1) * s, y + rnd(0.2, 1.2) * s, z + rnd(-1, 1) * s, 0, 0, 0, rnd(1.6, 2.6) * s, 1.2, 0.2, -1, rnd(0, TAU), 1.1, 0.06 + i * 0.07);
      G.wave(x, gy, z, 2.4 * s, 0.3, { cell: SIGN.front, pal, a: 1 });
      break;
    }
    case 'sturm': {
      // drei Böen: gegenläufige Schleier aus dem Boden, dazwischen Entladungen
      for (let i = 0; i < 3; i++) {
        G.wave(x, gy, z, (2.2 + i * 0.7) * s, 0.55 + i * 0.1, { cell: SIGN.heal, pal, a: 0.75, delay: i * 0.1, spin: i % 2 ? -2.4 : 2.4 });
        const a = i * 2.1 + rnd(0, 1);
        put('lightning_arc', 'add', MODE.cam, pal, x + Math.cos(a) * s, y + (0.5 + i * 0.7) * s, z + Math.sin(a) * s, 0, 2.5, 0, 2 * s, 1, 0.24, -1, a, 1.2, i * 0.08);
      }
      for (let i = 0; i < 5; i++) { const a = i * 1.257 + rnd(0, 0.5), v = 4 * s; put('ghost_wisp', 'add', MODE.cam, pal, x + Math.cos(a) * 0.6 * s, y + 0.6 * s, z + Math.sin(a) * 0.6 * s, -Math.sin(a) * v, 1.6 * s, Math.cos(a) * v, 1.7 * s, 0.7, 0.6, -1, a, 1.6, 0, 0.8, 2.2, 1.6, 0, 1); }
      break;
    }
    case 'eis': {
      put('ground_signs', 'add', MODE.flat, pal, x, gy + 0.13, z, 0, 0, 0, 2.6 * s, 1.15, 1.5, SIGN.frost, rnd(0, 1.05), 2.1);
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.7 * s, z, 0, 0, 0, 3.4 * s, 1.1, 0.16, SIGN.star, rnd(0, TAU), 1.3);
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-0.3, 0.3); put('ghost_wisp', 'add', MODE.cam, pal, x + Math.cos(a) * 0.7 * s, y + 0.5 * s, z + Math.sin(a) * 0.7 * s, Math.cos(a) * 1.6 * s, rnd(0.3, 1), Math.sin(a) * 1.6 * s, rnd(1.6, 2.4) * s, 0.6, rnd(0.8, 1.2), -1, a, 1.6, rnd(0, 0.12), 1, rnd(-0.6, 0.6), 1.2); }
      G.wave(x, gy, z, 2.8 * s, 0.6, { cell: SIGN.front, pal, a: 0.7 });
      break;
    }
    case 'geist': {
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.8 * s, z, 0, 0, 0, 3.8 * s, 1, 0.2, SIGN.corona, rnd(0, TAU), 1.3);
      for (let i = 0; i < 7; i++) { const a = i * 0.898 + rnd(-0.2, 0.2), d = 0.9 * s; put('ghost_wisp', 'add', MODE.cam, pal, x + Math.cos(a) * d, y + 0.2 * s, z + Math.sin(a) * d, -Math.sin(a) * 2.2 * s, rnd(1.6, 2.8) * s * 0.7, Math.cos(a) * 2.2 * s, rnd(1.5, 2.3) * s, 0.85, rnd(0.8, 1.25), -1, 0, 1.5, i * 0.045, 0.8, 0, 0.9, 0.6, 1); }
      G.wave(x, gy, z, 2.8 * s, 0.7, { cell: SIGN.runes, pal, a: 0.8, spin: 0.8 });
      break;
    }
    case 'flut': {
      battleFx().waterColumn(x, z, 0.32 * s + 0.12, gy);
      if (s > 1.2) for (let i = 0; i < 4; i++) { const a = i * 1.57 + rnd(0, 0.8); battleFx().waterColumn(x + Math.cos(a) * 1.5 * s, z + Math.sin(a) * 1.5 * s, 0.14 * s, gy); }
      G.wave(x, gy, z, 3.4 * s, 0.7, { cell: SIGN.front, pal, a: 0.7 });
      break;
    }
    case 'schatten': case 'schwerkraft': {
      // dunkle Schleier stürzen nach innen, dann reißt der Kern auf
      put('ground_signs', 'dark', MODE.flat, VFX_PAL.abyss, x, gy + 0.12, z, 0, 0, 0, 5 * s, 0.7, 0.9, SIGN.shadow, rnd(0, TAU), 0.75, 0, 1, -1.2);
      for (let i = 0; i < 7; i++) { const a = i * 0.898 + rnd(-0.2, 0.2), d = 2.6 * s, v = 4.6 * s; put('ghost_wisp', i % 2 ? 'dark' : 'add', MODE.cam, i % 2 ? VFX_PAL.soot : pal, x + Math.cos(a) * d, y + rnd(0.2, 1.4) * s, z + Math.sin(a) * d, -Math.cos(a) * v, 0, -Math.sin(a) * v, 2 * s, i % 2 ? 0.5 : 0.9, 0.5, -1, a, 0.5, 0, 0.8, 1.5, 0, 0, 1); }
      crossCuts(x, y + 0.9 * s, z, 2.6 * s, VFX_PAL.blood, el === 'schatten' ? 3 : 1);
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.9 * s, z, 0, 0, 0, 4.6 * s, 1.4, 0.2, SIGN.star, rnd(0, TAU), 1.4, 0.38);
      G.wave(x, gy, z, 3 * s, 0.42, { cell: SIGN.front, pal, a: 0.9, inward: true });
      break;
    }
    case 'klinge': {
      crossCuts(x, y + 1.1 * Math.min(1.5, s), z, 2.4 * s, pal, 3);
      put('ground_signs', 'add', MODE.cam, pal, x, y + 1.1 * Math.min(1.5, s), z, 0, 0, 0, 2.6 * s, 1.6, 0.12, SIGN.star, rnd(0, TAU), 1.4);
      break;
    }
    case 'licht': {
      put('ground_signs', 'add', MODE.cam, pal, x, y + 1.1 * s, z, 0, 0, 0, 4.4 * s, 1.1, 0.35, SIGN.corona, rnd(0, TAU), 1.25);
      // Lichtfäden aus der Höhe statt eines Leuchtrohrs
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-0.2, 0.2), d = rnd(0.2, 1.1) * s; put('ground_signs', 'add', MODE.up, pal, x + Math.cos(a) * d, gy - 0.4, z + Math.sin(a) * d, 0, 0, 0, rnd(7, 12) * (0.7 + 0.3 * s), 0.9, rnd(0.45, 0.75), SIGN.ember, 1, 1.1, i * 0.05, 0.16 * s); }
      G.wave(x, gy, z, 2.4 * s, 0.6, { cell: SIGN.heal, pal, a: 1 });
      G.wave(x, gy, z, 3.4 * s, 0.75, { cell: SIGN.heal, pal, a: 0.8, delay: 0.16 });
      break;
    }
    case 'koerper': {
      put('ground_signs', 'add', MODE.cam, pal, x, y + 0.8 * s, z, 0, 0, 0, 3.6 * s, 1.5, 0.13, SIGN.star, rnd(0, TAU), 1.5);
      G.wave(x, gy, z, 3.2 * s, 0.42, { cell: SIGN.shock, pal, a: 1 });
      battleFx().dustWave(x, gy, z, 2.2 * s);
      break;
    }
    case 'erde': {
      battleFx().landHit(x, gy, z, 0.7 * s, 1, false);
      break;
    }
    case 'gift': {
      for (let i = 0; i < 6; i++) { const a = i * 1.047 + rnd(-0.3, 0.3); put('ghost_wisp', 'add', MODE.cam, pal, x + Math.cos(a) * 0.9 * s, y + 0.4 * s, z + Math.sin(a) * 0.9 * s, Math.cos(a) * 0.7, rnd(0.4, 1.1), Math.sin(a) * 0.7, rnd(1.6, 2.4) * s, 0.6, rnd(0.9, 1.5), -1, a, 1.5, rnd(0, 0.2)); }
      put('ground_signs', 'dark', MODE.flat, pal, x, gy + 0.12, z, 0, 0, 0, 3.4 * s, 0.6, 1.6, SIGN.shadow, rnd(0, TAU), 1.25);
      break;
    }
  }
  return true;
}

/** fliegende Kraft: Kopf und Schweif aus kurzlebigen Bildern; `acc` = Restzeit des Aufrufers (Rückgabe: neuer Rest) */
export function elementComet(el: Element, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, dt: number, acc: number): number {
  const pal = ELEMENT_PAL[el], hot = el === 'feuer' || el === 'meteor', id: SheetId = hot ? 'fire_roar' : el === 'blitz' || el === 'sturm' ? 'lightning_arc' : 'ghost_wisp';
  let a = acc + dt;
  const step = 0.028;
  while (a >= step) {
    a -= step;
    const q = a, X = x - vx * q, Y = y - vy * q, Z = z - vz * q;
    if (hot) put('fire_roar', 'dark', MODE.cam, VFX_PAL.soot, X, Y, Z, vx * 0.15, vy * 0.15 + 0.6, vz * 0.15, r * 3.2, 0.5, 0.75, -1, rnd(0, TAU), 1.7, 0.05, 1, 0, 1, 0, 0, 0.7);
    put(id, 'add', MODE.cam, pal, X, Y, Z, vx * 0.45, vy * 0.45, vz * 0.45, r * 3, 0.8, 0.2, -1, 0, 0.45, 0, 0.8, 0, 0, 0, 1);
    put('ground_signs', 'add', MODE.cam, pal, X, Y, Z, vx * 0.9, vy * 0.9, vz * 0.9, r * 3.4, 0.8, 0.07, SIGN.star, rnd(0, TAU), 0.8);
  }
  return a;
}

const PTS = new Float32Array(16 * 3);
let seed = 1;
/** Entladung zwischen zwei Punkten (Kettenblitz): verzweigter 3D-Blitz und Aufleuchten am Ziel */
export function arcBolt(ax: number, ay: number, az: number, bx: number, by: number, bz: number, width: number, life: number, pal: number = VFX_PAL.storm) {
  const n = 11, L = Math.hypot(bx - ax, by - ay, bz - az), j = Math.min(1.6, 0.1 * L + 0.12);
  for (let c = 0; c < 2; c++) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), w = i === 0 || i === n - 1 ? 0 : j * (c ? 1.5 : 1);
      PTS[i * 3] = ax + (bx - ax) * t + rnd(-w, w); PTS[i * 3 + 1] = ay + (by - ay) * t + rnd(-w, w) * 0.8; PTS[i * 3 + 2] = az + (bz - az) * t + rnd(-w, w);
    }
    aaaVfx().bolts.bolt(PTS, n, width * (c ? 0.55 : 1), life * (c ? 0.7 : 1), pal, c ? 1.2 : 2, (seed = (seed * 31 + 7) % 9973), c ? 0 : 2);
  }
  put('ground_signs', 'add', MODE.cam, pal, bx, by, bz, 0, 0, 0, 2.4 * width / 0.18, 1.5, 0.14, SIGN.star, rnd(0, TAU), 1.3);
}

/** Treffer: gezackter Lichtriss, je nach Art mit Schnitt (Klinge), Druckstern (schwer) oder Strahlenkranz (Kraft) */
export function hitFlash(kind: FxKind, x: number, y: number, z: number, size: number, pal: number, big: boolean): boolean {
  const a = rnd(0, TAU), life = big ? 0.17 : 0.13;
  if (!put('ground_signs', 'add', MODE.cam, pal, x, y, z, 0, 0, 0, size * 1.75, big ? 1.9 : 1.6, life, SIGN.star, a, 1.35)) return false;
  if (kind === 'slash' || kind === 'spin' || kind === 'stab' || (kind === 'heavy' && big)) put('ground_signs', 'add', MODE.cam, pal, x, y, z, 0, 0, 0, size * 2.3, 1.7, life * 1.25, SIGN.ember, a + 0.8, 1.3, 0, 0.3);
  if (kind === 'magic') put('ground_signs', 'add', MODE.cam, pal, x, y, z, 0, 0, 0, size * 1.6, 0.7, life * 1.5, SIGN.corona, a, 1.3);
  if (kind === 'punch' || kind === 'heavy') put('ember_burst', 'add', MODE.cam, pal, x, y, z, 0, 0.5, 0, size * (big ? 1.5 : 1.1), 0.9, 0.34, -1, a, 1.4);
  return true;
}

/** fliegende Klingenwelle: dunkler Mantel, glühende Sichel, weiße Schneide und ein kurzes Nachbild; Rückgabe: Restzeit des Aufrufers */
export function flyingBlade(hex: string, x: number, y: number, z: number, vx: number, vz: number, R: number, roll: number, dt: number, acc: number): number {
  const p = blades;
  let a = acc + dt;
  const step = 0.03;
  if (!p) return 0;
  while (a >= step) {
    a -= step;
    const yaw = Math.atan2(vx, vz), b = p.brush, X = x - vx * a, Z = z - vz * a, pit = Math.abs(roll) > 1 ? 0 : -0.32;
    COL.set(hex);
    INK.copy(COL).multiplyScalar(0.12);
    b.reset().at(X, y, Z).vel(vx, 0, vz).rot(yaw, pit, roll).size(R * 1.1, 1, R * 1.1).span(0.085).col(INK, 1).fade(0, 0.25); p.emit('sickleInk');
    b.reset().at(X, y, Z).vel(vx, 0, vz).rot(yaw, pit, roll).size(R, 1, R).span(0.075).col(COL, 1.5).fade(0, 0.5); p.emit('sickle');
    COL.setRGB(1.5, 1.5, 1.5);
    b.reset().at(X, y, Z).vel(vx, 0, vz).rot(yaw, pit, roll).size(R * 0.99, 1, R * 0.8).span(0.06).col(COL, 0.8).fade(0, 0.5); p.emit('sickle');
    COL.set(hex);
    b.reset().at(X, y, Z).vel(vx * 0.12, 0, vz * 0.12).rot(yaw, pit, roll).size(R * 0.96, 1, R * 0.96, R * 1.04, 1, R * 0.7).span(0.26).col(COL, 0.4).fade(0, 0.9); p.emit('sickle');
  }
  return a;
}

/** Spur eines Sturmschritts: gestreckte Schleier bzw. Flammen entlang des Wegs, die nacheinander verglimmen */
export function dashTrail(el: Element, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const pal = ELEMENT_PAL[el], L = Math.hypot(bx - ax, bz - az), n = Math.max(3, Math.min(10, Math.round(L * 0.9))), dx = (bx - ax) / (L || 1), dz = (bz - az) / (L || 1);
  const id: SheetId = el === 'feuer' || el === 'meteor' ? 'fire_roar' : el === 'blitz' || el === 'sturm' ? 'lightning_arc' : 'ghost_wisp';
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t + 0.9;
    put(id, 'add', MODE.cam, pal, x, y + rnd(-0.3, 0.3), z, dx * 3, 0, dz * 3, 1.5, 0.95, 0.28 + 0.03 * i, -1, 0, 1.3, (n - i) * 0.008, 0.8, 0, 1.5, 0, 1.2);
    put('ground_signs', 'add', MODE.cam, pal, x, y, z, dx * 2, 0, dz * 2, 1.9, 1.2, 0.2 + 0.015 * i, SIGN.ember, 0, 0.8, 0, 0.32, 0, 0, 0, 1.6);
  }
}

/** Sog: Schleier stürzen in einen dunklen, gezackten Kern (statt schwarzer Kugel mit Ring); Rückgabe: Restzeit des Aufrufers */
export function vortex(el: Element, x: number, y: number, z: number, r: number, dt: number, acc: number): number {
  const pal = ELEMENT_PAL[el];
  let a = acc + dt;
  while (a >= 0.035) {
    a -= 0.035;
    const t = rnd(0, TAU), d = rnd(0.55, 1) * r, v = d * 3.2, c = Math.cos(t), s = Math.sin(t);
    put('ghost_wisp', 'add', MODE.cam, pal, x + c * d, y + rnd(-0.5, 0.9), z + s * d, -c * v - s * v * 0.5, 0, -s * v + c * v * 0.5, 0.45 * r, 0.8, 0.3, -1, 0, 0.3, 0, 0.7, 0, 0, 0, 1.4);
    put('ghost_wisp', 'dark', MODE.cam, VFX_PAL.soot, x, y, z, 0, 0, 0, 2.4, 0.4, 0.2, -1, t, 0.6, 0, 1, 3);
    put('ground_signs', 'add', MODE.cam, pal, x, y, z, 0, 0, 0, 2.1, 0.6, 0.1, SIGN.crack, t, 0.5);
  }
  return a;
}

/** Geschoss einer Kraft oder Muskete: Kopf, gestreckter Leuchtstreif und Schweif in der Palette der Farbe */
export function boltTrail(pal: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, dt: number, acc: number): number {
  let a = acc + dt;
  while (a >= 0.026) {
    a -= 0.026;
    const X = x - vx * a, Y = y - vy * a, Z = z - vz * a, big = r > 0.45;
    put('ground_signs', 'add', MODE.cam, pal, X, Y, Z, vx, vy, vz, r * 3.4, 1.5, 0.05, SIGN.ember, 0, 1, 0, 0.5, 0, 0, 0, 0.9);
    put('ground_signs', 'add', MODE.cam, pal, X, Y, Z, vx, vy, vz, r * 3, 1.3, 0.05, SIGN.star, rnd(0, TAU), 1);
    if (big) put('ghost_wisp', 'add', MODE.cam, pal, X, Y, Z, vx * 0.3, vy * 0.3, vz * 0.3, r * 2.6, 0.75, 0.22, -1, 0, 0.4, 0, 0.9, 0, 0, 0, 1);
  }
  return a;
}

/** Dorn, der aus dem Boden bricht: Eissplitter bzw. Fels aus der Effekt-Schmiede, dazu die Bruchwolke am Fuß */
export function groundSpike(el: Element, x: number, y: number, z: number, yaw: number) {
  const p = blades, ice = el === 'eis';
  if (p) {
    const b = p.brush;
    for (let i = 0; i < 3; i++) {
      const a = yaw + rnd(-1.2, 1.2), d = i ? rnd(0.25, 0.6) : 0, h = i ? rnd(0.8, 1.4) : rnd(1.8, 2.5), w = i ? 0.3 : 0.5;
      COL.setRGB(ice ? 0.75 : 0.42, ice ? 1.4 : 0.33, ice ? 1.8 : 0.24);
      b.reset().at(x + Math.sin(a) * d, y - 0.25, z + Math.cos(a) * d).rot(a, 0.12 + rnd(0, 0.4), 0).size(w * 0.6, h * 0.2, w * 0.6, w, h, w).span(1.0 + rnd(0, 0.25), i * 0.02).col(COL, 1).fade(0.03, 0.2);
      p.emit(ice ? 'shard' : 'rock');
    }
  }
  put('earth_burst', 'dark', MODE.up, ice ? VFX_PAL.frost : VFX_PAL.earth, x, y - 0.1, z, 0, 0, 0, 1.9, 0.9, 0.55, -1, 0, 1.15);
}

/** Kraft, die übers Wasser zum Ziel läuft: Gischtflossen und Schleier der Palette schießen nacheinander aus dem Meer (statt eines glatten Lichtbands) */
export function seaRush(pal: number, ax: number, az: number, bx: number, bz: number, big: boolean) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(4, Math.min(14, Math.round(d / 9))), nx = -(bz - az) / (d || 1), nz = (bx - ax) / (d || 1), H = big ? 6.5 : 4, W = big ? 3.4 : 1.6, sea = groundSigns().sea;
  for (let i = 1; i <= n; i++) {
    const t = i / n, w = rnd(-W, W), x = ax + (bx - ax) * t + nx * w, z = az + (bz - az) * t + nz * w, y = sea ? sea(x, z) : 0.3, k = 0.65 + 0.35 * t, dl = t * 0.38;
    put('water_column', 'dark', MODE.up, VFX_PAL.water, x, y - 0.2, z, 0, 0, 0, H * k, 0.85, 0.9, -1, i % 2 ? 1 : -1, 1.05, dl);
    put('ghost_wisp', 'add', MODE.up, pal, x + nx * w * 0.4, y, z + nz * w * 0.4, 0, 1, 0, H * k * 0.95, 1.1, 0.5, -1, i % 2 ? -1 : 1, 1.2, dl, 0.8);
    if (big) put('water_ring', 'dark', MODE.sea, VFX_PAL.water, x, y, z, 0, 0, 0, 3, 0.8, 1.1, -1, rnd(0, TAU), 2.1, dl);
  }
}

/** Leuchten der Boss-Flächen: Zündschnur an Fass und Granate, aufsteigende Schleier der Rune, Glimmen der Kette, Leuchtfeuer mit rotem Rauch (Signal) */
export function zoneGlow(kind: 'fass' | 'granate' | 'rune' | 'kette' | 'signal', x: number, y: number, z: number, size: number, k: number, dt: number, acc: number): number {
  let a = acc + dt;
  const step = kind === 'signal' ? 0.07 : 0.05;
  while (a >= step) {
    a -= step;
    const t = rnd(0, TAU), r = Math.sqrt(Math.random()) * size, X = x + Math.cos(t) * r, Z = z + Math.sin(t) * r;
    if (kind === 'fass' || kind === 'granate') {
      put('fire_roar', 'add', MODE.cam, VFX_PAL.hellfire, x, y + 0.55, z, 0, 1.6, 0, 0.6 + 0.5 * k, 1.2, 0.2, -1, t, 1.3);
      put('ground_signs', 'add', MODE.cam, VFX_PAL.hellfire, x, y + 0.5, z, 0, 0, 0, 0.9 + 0.9 * k, 1.4, 0.07, SIGN.star, t, 1.2);
    } else if (kind === 'rune') {
      put('ghost_wisp', 'add', MODE.up, VFX_PAL.abyss, X, y, Z, 0, 1.2, 0, 1.2 + 1.4 * k, 0.75, 0.55, -1, Math.random() < 0.5 ? 1 : -1, 1.3, 0, 0.7);
    } else if (kind === 'kette') {
      put('ghost_wisp', 'add', MODE.up, VFX_PAL.frost, x + Math.cos(t) * size, y, z + Math.sin(t) * size, 0, 0.7, 0, 1 + 0.8 * k, 0.6, 0.5, -1, 1, 1.2, 0, 0.8);
    } else {
      put('fire_roar', 'add', MODE.up, VFX_PAL.blood, x, y - 0.1, z, 0, 0.6, 0, 1.7, 1.3, 0.3, -1, Math.random() < 0.5 ? 1 : -1, 1.2);
      put('smoke_plume', 'dark', MODE.cam, VFX_PAL.blood, x + rnd(-0.15, 0.15), y + 1.4, z + rnd(-0.15, 0.15), 0.8, 7.5, 0.4, 1.3, 0.9, 1.9, -1, t, 3, 0, 1, rnd(-0.8, 0.8), 0.35, 0.6, 0, 0.8);
      put('ground_signs', 'add', MODE.cam, VFX_PAL.blood, x, y + 0.8, z, 0, 0, 0, 3.2, 0.8, 0.1, SIGN.corona, t, 1.1);
    }
  }
  return a;
}

/** Geisterschiff taucht auf bzw. löst sich auf: Schleier steigen rund um den Rumpf aus dem Wasser, grünes Glimmen läuft über die Wellen */
export function ghostVeil(x: number, z: number, heading: number, len: number, wide: number) {
  const fx = Math.sin(heading), fz = Math.cos(heading), n = 14;
  groundSigns().wave(x, 0, z, len * 0.75, 1.8, { cell: SIGN.runes, pal: VFX_PAL.ghostfire, a: 0.7 });
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.2, 0.2), l = Math.cos(a) * len * 0.52, w = Math.sin(a) * wide * 0.8, X = x + fx * l + fz * w, Z = z + fz * l - fx * w;
    put('ghost_wisp', 'add', MODE.up, VFX_PAL.ghostfire, X, 0.3, Z, 0, rnd(2, 4.5), 0, rnd(6, 11), 0.8, rnd(1.6, 2.8), -1, i % 2 ? 1 : -1, 1.5, rnd(0, 0.9), rnd(0.6, 0.9));
    if (i % 2 === 0) put('smoke_plume', 'dark', MODE.up, VFX_PAL.powder, X, 0.2, Z, 0, 1.2, 0, rnd(7, 12), 0.6, 3, -1, i % 4 ? 1 : -1, 1.4, rnd(0, 0.6), 1.6, 0, 0, 0, 0, 0.5);
  }
}

/** Spektral-Breitseite: grüne Geisterflammen schlagen entlang der feuernden Seite aus den Pforten (nx, nz = Schussrichtung) */
export function ghostBroadside(x: number, y: number, z: number, nx: number, nz: number) {
  put('muzzle_jet', 'add', MODE.cam, VFX_PAL.ghostfire, x, y, z, nx * 3, 0.4, nz * 3, rnd(6, 8), 1.25, 0.34, -1, 0, 1.4, rnd(0, 0.12), 0.8, 0, 0, 0, 1);
  put('ghost_wisp', 'add', MODE.up, VFX_PAL.ghostfire, x + nx * 2, y - 1.5, z + nz * 2, nx * 5, 1.4, nz * 5, rnd(4, 6), 0.8, 1.3, -1, Math.random() < 0.5 ? 1 : -1, 1.6, 0.06, 0.8, 0, 1.2);
}

const HIND = { x: 0, z: 0 };
/** Funkeln: ein Lichtriss wandert über Schliff oder Prägung eines Beutestücks (`r` = Halbmesser des Stücks) */
export function glint(x: number, y: number, z: number, r: number, size: number, pal: number) {
  const a = rnd(0, TAU), q = Math.sqrt(Math.random()) * r;
  battleFx().behind(x, z, -r, HIND);
  const dx = HIND.x - x, dz = HIND.z - z, l = Math.hypot(dx, dz) || 1;
  resetOpts(O); O.blend = 'add'; O.mode = MODE.cam; O.pal = pal; O.frame = SIGN.corona; O.yaw = a; O.spin = 2.4; O.grow = 0.5; O.alpha = 1; O.glow = 0;
  flipbooks().spawn('ground_signs', HIND.x - (dz / l) * Math.cos(a) * q, y + Math.sin(a) * q * 0.7, HIND.z + (dx / l) * Math.cos(a) * q, 0, 0, 0, size, 1.5, 1.5, 1.5, rnd(0.16, 0.3), 0, O);
}

/** weicher Hof um ein leuchtendes Stück auf See: Lichtfleck auf den Wellen und ein breiter, blasser Kranz dahinter – kein Strahl, keine Schleier */
export function seaHalo(x: number, y: number, z: number, dt: number, acc: number, s: number, pal: number = VFX_PAL.mark): number {
  let a = acc + dt;
  while (a >= 0.2) {
    a -= 0.2;
    battleFx().behind(x, z, 0.9 * s, HIND);
    resetOpts(O); O.blend = 'add'; O.mode = MODE.sea; O.pal = pal; O.frame = SIGN.corona; O.yaw = rnd(0, TAU); O.spin = 0.4; O.grow = 1.1; O.alpha = 0.34; O.glow = 0;
    flipbooks().spawn('ground_signs', x, 0, z, 0, 0, 0, rnd(6.4, 7.6) * s, 0.42, 0.2, 0.75, 0.9, 0, O);
    resetOpts(O); O.blend = 'add'; O.mode = MODE.cam; O.pal = pal; O.frame = SIGN.corona; O.yaw = rnd(0, TAU); O.spin = -0.3; O.grow = 1.1; O.alpha = 0.3; O.glow = 0;
    flipbooks().spawn('ground_signs', HIND.x, y, HIND.z, 0, 0, 0, rnd(3.6, 4.4) * s, 0.42, 0.2, 0.75, 0.9, 0, O);
  }
  return a;
}

/** Schein eines Faji-Kristalls: Strahlenkranz und Lichthof stehen hinter ihm, violette Schleier steigen rings um den Fuß auf – die Facetten bleiben frei */
export function crystalGlow(x: number, y: number, z: number, dt: number, acc: number, s = 1): number {
  let a = acc + dt;
  while (a >= 0.16) {
    a -= 0.16;
    const t = rnd(0, TAU);
    battleFx().behind(x, z, 1.5 * s, HIND);
    resetOpts(O); O.blend = 'add'; O.mode = MODE.cam; O.pal = VFX_PAL.mark; O.frame = SIGN.corona; O.yaw = t; O.grow = 1.12; O.alpha = 0.55;
    flipbooks().spawn('ground_signs', HIND.x, y + 0.2 * s, HIND.z, 0, 0, 0, rnd(4.6, 5.8) * s, 0.4, 0.15, 0.72, 0.6, 0, O);
    // Schleier nur auf der abgewandten Hälfte des Kranzes
    const far = Math.atan2(HIND.x - x, HIND.z - z) + rnd(-1.5, 1.5);
    resetOpts(O); O.blend = 'add'; O.mode = MODE.up; O.pal = VFX_PAL.mark; O.yaw = Math.random() < 0.5 ? 1 : -1; O.grow = 1.5; O.wide = 0.5; O.alpha = 0.55;
    flipbooks().spawn('ghost_wisp', x + Math.sin(far) * 1.25 * s, y - 1.7 * s, z + Math.cos(far) * 1.25 * s, 0, 0.8, 0, rnd(1.3, 2) * s, 0.45, 0.22, 1.05, 0.95, 0, O);
  }
  return a;
}

// ---------- Formen und Geistes-Kräfte der Klassen ----------

/** Handschrift einer Klassen-Kraft: Signatur (Umriss) und Palette (Farbe der Klasse) */
export interface Handwriting { readonly sig: Element | 'wind' | 'sonne'; readonly pal: number }
const HANDS = new Map<string, Handwriting>();
/**
 * Signatur zu einem Effekt-Namen der Kampfdaten (`feuer`, `mond`, `klinge` …) und der Farbe der Klasse. Der Priester nutzt die Daten der
 * Sonnen-Kunst, erkannt wird er am grünen Akzent: Heilwellen statt Sonnenflammen.
 */
export function handOf(el: string, hex: string, accent = ''): Handwriting {
  const key = el + hex + accent, hit = HANDS.get(key);
  if (hit) return hit;
  const own = palOfHex(hex);
  let h: Handwriting;
  switch (el) {
    case 'feuer': h = { sig: 'feuer', pal: VFX_PAL.hellfire }; break;
    case 'sonne': h = palOfHex(accent || hex) === VFX_PAL.ghostfire || own !== VFX_PAL.royal ? { sig: 'licht', pal: VFX_PAL.royal } : { sig: 'sonne', pal: VFX_PAL.royal }; break;
    case 'blitz': h = { sig: 'blitz', pal: VFX_PAL.storm }; break;
    case 'eis': h = { sig: 'eis', pal: VFX_PAL.frost }; break;
    case 'wasser': h = { sig: 'flut', pal: VFX_PAL.frost }; break;
    case 'wind': h = { sig: 'wind', pal: VFX_PAL.ghostfire }; break;
    case 'schwarzloch': case 'void': h = { sig: 'schwerkraft', pal: VFX_PAL.abyss }; break;
    case 'mond': h = { sig: 'schatten', pal: own === VFX_PAL.royal ? VFX_PAL.abyss : own }; break;
    case 'erde': h = { sig: 'erde', pal: VFX_PAL.ember }; break;
    case 'koenig': h = { sig: 'koerper', pal: VFX_PAL.royal }; break;
    case 'faji': h = { sig: 'geist', pal: own }; break;
    default: h = { sig: 'klinge', pal: own };
  }
  HANDS.set(key, h);
  return h;
}

/** Lichtfäden, die aus dem Boden in die Höhe schießen (statt eines glatten Leuchtrohrs) */
function threads(n: number, pal: number, x: number, gy: number, z: number, r: number, h: number, k: number, life: number, dark = false) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.3, 0.3), d = rnd(0.25, 1) * r, H = h * rnd(0.55, 1);
    if (dark) put('ground_signs', 'dark', MODE.up, VFX_PAL.soot, x + Math.cos(a) * d, gy - 0.4, z + Math.sin(a) * d, 0, 0, 0, H, 0.6, life * 1.1, SIGN.ember, 1, 1.1, i * 0.02, 0.16);
    put('ground_signs', 'add', MODE.up, pal, x + Math.cos(a) * d, gy - 0.4, z + Math.sin(a) * d, 0, 2, 0, H, k, life * rnd(0.7, 1.1), SIGN.ember, i % 2 ? 1 : -1, 1.15, i * 0.02, 0.09);
  }
}
/** Schleier, die um einen Ort kreisen und dabei steigen (`v` < 0: sie stürzen nach innen) */
function veils(n: number, pal: number, x: number, y: number, z: number, r: number, size: number, turn: number, up: number, pull: number, k: number, life: number, id: SheetId = 'ghost_wisp', dark = false) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rnd(-0.25, 0.25), c = Math.cos(a), s = Math.sin(a), d = r * rnd(0.8, 1.1);
    put(id, dark ? 'dark' : 'add', MODE.cam, pal, x + c * d, y + rnd(0, 0.7) * size, z + s * d, -s * turn - c * pull, up * rnd(0.6, 1.2), c * turn - s * pull, size * rnd(0.75, 1.15), k, life * rnd(0.8, 1.15), -1, a, 1.35, i * 0.025, 0.8, 0, 0.6, 0, dark ? 0 : 0.5);
  }
}

/** Akt 1 einer Form: die Kraft sammelt sich um die Figur. `h` = Höhe der Säule (m, 0 = keine), `s` = Maßstab (See 1,6), `tier` 1 … 3. Rückgabe wie `elementImpact` */
export function formRise(w: Handwriting, x: number, y: number, z: number, h: number, s: number, tier: number): boolean {
  const f = flipbooks(), G = groundSigns();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  const H = Math.max(3, Math.min(14, h)) * (s > 1 ? 1.3 : 1), r = (0.75 + 0.2 * tier) * s;
  G.wave(x, y, z, (1.7 + 0.8 * tier) * s, 0.5, { cell: w.sig === 'licht' ? SIGN.heal : w.sig === 'eis' ? SIGN.front : SIGN.runes, pal: w.pal, a: 0.85, spin: 1.6, inward: w.sig === 'schatten' || w.sig === 'schwerkraft' });
  switch (w.sig) {
    case 'feuer': case 'sonne':
      for (let i = 0; i < 4 + 2 * tier; i++) { const a = i * 2.4, d = r * rnd(0.6, 1.1); put('fire_roar', 'add', MODE.up, w.sig === 'sonne' ? VFX_PAL.royal : w.pal, x + Math.cos(a) * d, y - 0.15, z + Math.sin(a) * d, 0, 0.8, 0, (1.5 + 0.5 * tier) * s * rnd(0.8, 1.25), 1.1, rnd(0.45, 0.7), -1, i % 2 ? 1 : -1, 1.4, i * 0.03, 0.75); }
      if (w.sig === 'sonne') threads(3 + tier, w.pal, x, y, z, r, H, 1, 0.6); else veils(2 + tier, VFX_PAL.soot, x, y + 1.6 * s, z, r * 0.6, 1.5 * s, 0.5, 2.4 * s, 0, 0.5, 1, 'smoke_plume', true);
      put('ember_burst', 'add', MODE.cam, w.pal, x, y + 0.9 * s, z, 0, 1.4, 0, 3 * s, 0.9, 0.7, -1, 0, 1.4);
      break;
    case 'blitz':
      for (let i = 0; i < tier; i++) skyBolt(x + (i ? rnd(-1.4, 1.4) * s : 0), y, z + (i ? rnd(-1.4, 1.4) * s : 0), H * 1.3, 1.6 * s, w.pal);
      for (let i = 0; i < 3 + tier; i++) { const a = i * 1.9; put('lightning_arc', 'add', MODE.cam, w.pal, x + Math.cos(a) * r, y + rnd(0.3, 2) * s, z + Math.sin(a) * r, 0, 1.5, 0, 1.5 * s, 1, 0.2, -1, a, 1.15, i * 0.05); }
      put('ground_signs', 'add', MODE.flat, w.pal, x, y + 0.14, z, 0, 0, 0, 2.2 * r, 1.1, 0.45, SIGN.crack, rnd(0, TAU), 1.4);
      break;
    case 'eis':
      put('ground_signs', 'add', MODE.flat, w.pal, x, y + 0.13, z, 0, 0, 0, 2 * r, 0.9, 1.1, SIGN.frost, rnd(0, 1.05), 1.7);
      veils(5 + tier, w.pal, x, y + 0.2, z, r * 1.3, 1.7 * s, 2.4 * s, 1.8 * s, 0.4, 0.75, 0.8);
      break;
    case 'flut':
      for (let i = 0; i < 3 + tier; i++) { const a = i * 2.1, d = r * 1.15; put('water_column', 'dark', MODE.up, VFX_PAL.water, x + Math.cos(a) * d, y - 0.15, z + Math.sin(a) * d, 0, 0, 0, (1.8 + 0.7 * tier) * s * rnd(0.8, 1.2), 0.9, 0.85, -1, i % 2 ? 1 : -1, 1.05, i * 0.05); }
      veils(4 + tier, w.pal, x, y + 0.3, z, r * 1.2, 1.6 * s, 3 * s, 2 * s, 0, 0.8, 0.6);
      break;
    case 'schatten': case 'schwerkraft':
      put('ground_signs', 'dark', MODE.flat, VFX_PAL.abyss, x, y + 0.12, z, 0, 0, 0, 3 * r, 0.65, 0.7, SIGN.shadow, rnd(0, TAU), 0.8);
      veils(4 + tier, VFX_PAL.soot, x, y + 0.6 * s, z, r * 2.2, 1.7 * s, 1.2 * s, 0.7 * s, 3.4 * s, 0.6, 0.6, 'ghost_wisp', true);
      veils(4 + tier, w.pal, x, y + 0.6 * s, z, r * 2.1, 1.5 * s, 1.6 * s, 0.8 * s, 3.4 * s, 0.9, 0.55);
      threads(2 + tier, w.pal, x, y, z, r, H * 0.8, 0.9, 0.5, true);
      break;
    case 'wind': case 'sturm': case 'geist': case 'gift':
      veils(6 + 2 * tier, w.pal, x, y + 0.2, z, r * 1.2, 1.5 * s, 4.4 * s, 2.6 * s, 0, 0.75, 0.65);
      threads(2 + tier, w.pal, x, y, z, r * 1.2, H * 0.7, 0.6, 0.5);
      break;
    case 'erde':
      put('ground_signs', 'dark', MODE.flat, VFX_PAL.soot, x, y + 0.12, z, 0, 0, 0, 2.6 * r, 0.8, 1.1, SIGN.crack, rnd(0, TAU), 1.25);
      put('ground_signs', 'add', MODE.flat, w.pal, x, y + 0.13, z, 0, 0, 0, 2.5 * r, 1.2, 0.8, SIGN.crack, rnd(0, TAU), 1.25);
      for (let i = 0; i < 3 + tier; i++) { const a = i * 1.7; put('earth_burst', 'dark', MODE.up, VFX_PAL.earth, x + Math.cos(a) * r * 1.2, y + 0.1, z + Math.sin(a) * r * 1.2, 0, 0, 0, 1.5 * s, 0.95, 0.6, -1, i % 2 ? 1 : -1, 1.1, i * 0.05); }
      break;
    default: // Klinge, Körper, Licht
      threads(4 + 2 * tier, w.pal, x, y, z, r, H, w.sig === 'klinge' ? 1.1 : 0.9, 0.55, w.sig === 'klinge');
      if (w.sig === 'licht') G.wave(x, y, z, (2.6 + tier) * s, 0.7, { cell: SIGN.heal, pal: w.pal, a: 0.7, delay: 0.14 });
      else put('ground_signs', 'add', MODE.cam, w.pal, x, y + 1.2 * s, z, 0, 0, 0, 2.4 * s, 1.2, 0.14, SIGN.star, rnd(0, TAU), 1.4);
  }
  return true;
}

/** Akt 3 einer Form: gezackter Kernblitz und der Einschlag in der Handschrift der Klasse, `R` = Radius der Druckwellen */
export function formStrike(w: Handwriting, x: number, y: number, z: number, gy: number, R: number, s: number, tier: number): boolean {
  const f = flipbooks(), G = groundSigns();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  const cy = gy + 1.1 * s;
  put('ground_signs', 'add', MODE.cam, w.pal, x, cy, z, 0, 0, 0, (2.6 + tier) * s, 1.8, 0.16, SIGN.star, rnd(0, TAU), 1.45);
  put('ground_signs', 'add', MODE.cam, w.pal, x, cy, z, 0, 0, 0, (2.2 + 0.7 * tier) * s, 0.8, 0.26, SIGN.corona, rnd(0, TAU), 1.3, 0.04);
  G.wave(x, gy, z, R, 0.42 + 0.05 * tier, { cell: SIGN.shock, pal: w.pal, a: 1 });
  if (w.sig === 'wind') {
    // Bö: Schleier jagen im Kreis nach außen, die Luft reißt in feinen Fäden
    veils(8 + 2 * tier, w.pal, x, gy + 0.4 * s, z, 0.9 * s, 1.9 * s, 7 * s, 1.4 * s, -4.5 * s, 0.85, 0.6);
    for (let i = 0; i < 2 + tier; i++) G.wave(x, gy, z, R * (0.45 + 0.2 * i), 0.5, { cell: SIGN.heal, pal: w.pal, a: 0.7, delay: i * 0.07, spin: 4 });
    return true;
  }
  if (w.sig === 'sonne') {
    for (let i = 0; i < 6 + tier; i++) { const a = (i / (6 + tier)) * TAU, d = 0.9 * s; put('fire_roar', 'add', MODE.cam, VFX_PAL.royal, x + Math.cos(a) * d, gy + 0.9 * s, z + Math.sin(a) * d, Math.cos(a) * 4 * s, 1.6 * s, Math.sin(a) * 4 * s, 1.7 * s, 1.1, 0.5, -1, a, 1.5, 0.02, 0.85, 0, 1.5); }
    return elementImpact('licht', x, y, z, gy, (0.6 + 0.2 * tier) * s);
  }
  if (w.sig === 'klinge') {
    crossCuts(x, cy, z, (2 + 0.7 * tier) * s, w.pal, 2 + tier);
    battleFx().dustWave(x, gy, z, R * 0.45);
    return true;
  }
  if (w.sig === 'schatten') {
    // Mondsichel, Schattenklinge: Schnitte in der Farbe der Klasse, dunkle Schleier stürzen nach
    crossCuts(x, cy, z, (2.2 + 0.7 * tier) * s, w.pal, 2 + tier);
    veils(4 + tier, VFX_PAL.soot, x, gy + 0.5 * s, z, 2.4 * s, 1.9 * s, 1.5 * s, 0.6 * s, 4 * s, 0.6, 0.55, 'ghost_wisp', true);
    veils(4 + tier, w.pal, x, gy + 0.5 * s, z, 2.3 * s, 1.7 * s, 2 * s, 0.8 * s, 4 * s, 0.9, 0.5);
    G.wave(x, gy, z, R * 0.7, 0.4, { cell: SIGN.front, pal: w.pal, a: 0.8, inward: true });
    return true;
  }
  return elementImpact(w.sig, x, y, z, gy, (0.6 + 0.25 * tier) * s);
}

/** Handschriften der Faustkämpfer: Sturmfaust = Blitz und Wind, Erdspalter = Erde und Glut */
export const FIST_HAND: Readonly<Record<'sturmfaust' | 'erdspalter', Handwriting>> = { sturmfaust: { sig: 'blitz', pal: VFX_PAL.storm }, erdspalter: { sig: 'erde', pal: VFX_PAL.ember } };

/**
 * Luftdruck-Kuppel um einen Ort (Windmühlen-Parade): Windschleier jagen auf drei Breitenkreisen einer Halbkugel um die Figur, dünne Entladungen springen
 * dazwischen, am Boden läuft der Staub mit. Nur die Schale leuchtet – die Figur bleibt in der Mitte zu sehen (kein weißer Ball).
 */
export function galeDome(pal: number, x: number, y: number, z: number, R: number, s: number, life: number): boolean {
  const f = flipbooks(), G = groundSigns();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  const rounds = Math.max(2, Math.min(4, Math.round(life / 0.14)));
  for (let t = 0; t < rounds; t++) for (let j = 0; j < 3; j++) {
    const lat = 0.1 + j * 0.48, c = R * Math.cos(lat), h = R * Math.sin(lat) + 0.3 * s, n = 7 - j * 2, v = 8.5 * s * Math.cos(lat);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + t * 0.55 + j * 0.4 + rnd(-0.2, 0.2), ca = Math.cos(a), sa = Math.sin(a);
      put('ghost_wisp', 'add', MODE.cam, pal, x + ca * c, y + h, z + sa * c, -sa * v, 0.2 * s, ca * v, (1.45 - j * 0.15) * s * rnd(0.85, 1.2), 0.42, 0.27, -1, a, 1.25, t * 0.13 + i * 0.008, 0.62, 0, 1, 0, 0.9);
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.35 + rnd(0, 0.6), lat = rnd(0.15, 1.1), c = R * Math.cos(lat);
    put('lightning_arc', 'add', MODE.cam, pal, x + Math.cos(a) * c, y + R * Math.sin(lat) + 0.3 * s, z + Math.sin(a) * c, 0, 0, 0, rnd(1.1, 1.8) * s, 0.9, 0.16, -1, rnd(0, TAU), 1.1, i * 0.07);
  }
  G.wave(x, y, z, R * 1.2, Math.max(0.35, life), { cell: SIGN.runes, pal, a: 0.75, spin: 5 });
  G.wave(x, y, z, R * 1.45, 0.45, { cell: SIGN.front, pal, a: 0.6 });
  battleFx().dustWave(x, y, z, R * 0.8);
  return true;
}

/**
 * Druckwelle, die vor einer Faust herfliegt (Mach-Kegel): glühender Strich in der Achse, Druckstern an der Spitze, dahinter öffnen sich Windschleier
 * (Sturm: mit Entladungen, Erde: mit Flammenzungen und Ruß) auf drei Ringen zu einem Kegel. (dx, dy, dz) = Richtung (Länge 1), `v` = Tempo in m/s.
 */
export function fistLance(w: Handwriting, x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number, len: number, v: number, life: number, delay: number): boolean {
  const f = flipbooks();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  const erd = w.sig === 'erde', V = Math.max(1.5, v), st = Math.min(1.1, (0.32 * len) / r);
  // zwei Achsen quer zur Flugbahn
  const flat = Math.abs(dy) > 0.9, l = flat ? Math.hypot(dy, dz) || 1 : Math.hypot(dx, dz) || 1;
  const ux = flat ? 0 : -dz / l, uy = flat ? dz / l : 0, uz = flat ? -dy / l : dx / l;
  const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
  for (let j = 0; j < 3; j++) {
    const n = 2 + j * 2, back = len * (0.08 + 0.3 * j), rad = r * (0.2 + 0.36 * j), t0 = rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = t0 + (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), ox = ux * c + wx * s, oy = uy * c + wy * s, oz = uz * c + wz * s, o = 0.05 * V + 0.5;
      const X = x - dx * back + ox * rad, Y = y - dy * back + oy * rad, Z = z - dz * back + oz * rad, q = V * (1 - 0.07 * j), size = r * rnd(0.95, 1.3);
      put(erd && i % 2 ? 'fire_roar' : 'ghost_wisp', 'add', MODE.cam, w.pal, X, Y, Z, dx * q + ox * o, dy * q + oy * o, dz * q + oz * o, size, 0.95 - 0.15 * j, life * rnd(0.85, 1.15), -1, 0, 1.4, delay + j * 0.012, 0.62, 0, 0, 0, st, 0.9);
      if (erd && j === 2 && i % 2) put('fire_roar', 'dark', MODE.cam, VFX_PAL.soot, X, Y, Z, dx * q * 0.4, dy * q * 0.4 + 0.4, dz * q * 0.4, size * 1.2, 0.45, life * 1.6, -1, a, 1.6, delay + 0.03, 1, 0, 1.4, 0, 0, 0.55);
    }
  }
  if (!erd) for (let i = 0; i < 3; i++) put('lightning_arc', 'add', MODE.cam, w.pal, x - dx * len * 0.3, y - dy * len * 0.3, z - dz * len * 0.3, dx * V, dy * V, dz * V, r * rnd(1.3, 1.8), 1.3, life * 0.6, -1, 0, 1.15, delay + i * life * 0.28, 0.7, 0, 0, 0, st);
  put('ground_signs', 'add', MODE.cam, w.pal, x - dx * len * 0.25, y - dy * len * 0.25, z - dz * len * 0.25, dx * V, dy * V, dz * V, r * 1.9, 1.6, life, SIGN.ember, 0, 0.9, delay, 0.34, 0, 0, 0, st * 1.2);
  put('ground_signs', 'add', MODE.cam, w.pal, x, y, z, dx * V, dy * V, dz * V, r * 1.9, 1.3, life * 0.8, SIGN.star, rnd(0, TAU), 0.8, delay);
  return true;
}

/** Nachbild eines Vorstoßes: Kopf, Brust, Hüfte und Beine aus Windschleiern, die in der Luft zerreißen (`dx`, `dz` = Laufrichtung, Länge 1) */
export function windShade(pal: number, x: number, y: number, z: number, dx: number, dz: number, life: number, k = 1): boolean {
  const f = flipbooks();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  for (let i = 0; i < 5; i++) {
    const side = i === 3 ? 0.14 : i === 4 ? -0.14 : 0, h = i === 0 ? 1.68 : i === 1 ? 1.32 : i === 2 ? 0.98 : 0.48, size = i === 0 ? 0.46 : i < 3 ? 0.98 : 1.05;
    put('ghost_wisp', 'add', MODE.cam, pal, x - dz * side, y + h, z + dx * side, -dx * rnd(0.4, 1.2), rnd(0, 0.3), -dz * rnd(0.4, 1.2), size, k * (i ? 0.62 : 0.8), life * rnd(0.85, 1.15), -1, rnd(-0.25, 0.25), 1.25, 0, i === 0 ? 0.85 : i < 3 ? 0.62 : 0.36, 0, 1, 0, 0, 0.85);
  }
  return true;
}

/** Die Kuppel zerplatzt: Schleier fliegen strahlenförmig davon, ein Druckring läuft über den Boden */
export function galeBurst(pal: number, x: number, gy: number, z: number, R: number, s: number): boolean {
  const f = flipbooks(), G = groundSigns();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 9; i++) {
    const a = ((i + j * 0.5) / 9) * TAU + rnd(-0.15, 0.15), ca = Math.cos(a), sa = Math.sin(a), v = (j ? 7 : 11) * s;
    put('ghost_wisp', 'add', MODE.cam, pal, x + ca * R * 0.25, gy + (0.5 + j * 0.9) * s, z + sa * R * 0.25, ca * v, (0.4 + j * 1.6) * s, sa * v, rnd(1.4, 2) * s, 0.55, rnd(0.35, 0.5), -1, a, 1.5, j * 0.03, 0.6, 0, 2.2, 0, 0.8);
  }
  G.wave(x, gy, z, R, 0.4, { cell: SIGN.shock, pal, a: 1 });
  G.wave(x, gy, z, R * 0.7, 0.45, { cell: SIGN.heal, pal, a: 0.7, delay: 0.06, spin: 4 });
  battleFx().dustWave(x, gy, z, R * 0.55);
  return true;
}

/** Einzelner Ausbruch entlang einer Klingenwelle oder im Kreis (`k` ≈ 0,7 … 1,3): klein, viele je Schlag */
export function formSpot(w: Handwriting, x: number, y: number, z: number, k: number, delay: number): boolean {
  const f = flipbooks();
  if (!f.battleReady) { f.ensureBattle(); return false; }
  const a = rnd(0, TAU), side = a > Math.PI ? 1 : -1;
  switch (w.sig) {
    case 'feuer': case 'sonne': case 'meteor':
      put('fire_roar', 'add', MODE.up, w.sig === 'sonne' ? VFX_PAL.royal : w.pal, x, y - 0.15, z, 0, 0.6, 0, 2.1 * k * rnd(0.8, 1.25), 1.15, rnd(0.45, 0.65), -1, side, 1.35, delay, 0.75);
      put('ember_burst', 'add', MODE.cam, w.pal, x, y + 0.5, z, 0, 1.2, 0, 1.6 * k, 0.8, 0.5, -1, a, 1.4, delay);
      break;
    case 'blitz':
      put('lightning_arc', 'add', MODE.up, w.pal, x, y, z, 0, 0, 0, 6.5 * k, 1.7, 0.2, -1, side, 1, delay, rnd(0.2, 0.32));
      put('ground_signs', 'add', MODE.flat, w.pal, x, y + 0.13, z, 0, 0, 0, 1.7 * k, 1.2, 0.35, SIGN.crack, a, 1.4, delay);
      break;
    case 'eis':
      put('ground_signs', 'add', MODE.flat, w.pal, x, y + 0.12, z, 0, 0, 0, 1.5 * k, 0.8, 0.9, SIGN.frost, a, 1.5, delay);
      put('ghost_wisp', 'add', MODE.up, w.pal, x, y, z, 0, 0.5, 0, 1.8 * k, 0.6, 0.6, -1, side, 1.3, delay);
      break;
    case 'flut':
      put('water_column', 'dark', MODE.up, VFX_PAL.water, x, y - 0.12, z, 0, 0, 0, 2.6 * k * rnd(0.8, 1.2), 0.95, 0.8, -1, side, 1.05, delay);
      break;
    case 'wind': case 'sturm': case 'geist': case 'gift':
      for (let i = 0; i < 2; i++) { const t = a + i * Math.PI, c = Math.cos(t), s = Math.sin(t); put('ghost_wisp', 'add', MODE.cam, w.pal, x + c * 0.5 * k, y + 0.5, z + s * 0.5 * k, -s * 4, 1.8, c * 4, 1.7 * k, 0.7, 0.45, -1, t, 1.3, delay, 0.8, 0, 1, 0, 0.8); }
      break;
    case 'schatten': case 'schwerkraft':
      put('ghost_wisp', 'dark', MODE.cam, VFX_PAL.soot, x, y + 0.6 * k, z, 0, 1, 0, 1.9 * k, 0.6, 0.5, -1, a, 0.8, delay);
      crossCuts(x, y + 0.9 * k, z, 1.7 * k, w.pal, 1);
      break;
    case 'erde':
      put('earth_burst', 'dark', MODE.up, VFX_PAL.earth, x, y + 0.1, z, 0, 0, 0, 2.2 * k * rnd(0.8, 1.2), 1, 0.7, -1, side, 1.1, delay);
      break;
    default:
      put('ground_signs', 'add', MODE.cam, w.pal, x, y + 0.6 * k, z, 0, 0, 0, 1.7 * k, 1.3, 0.13, SIGN.star, a, 1.35, delay);
      put('ground_signs', 'add', MODE.up, w.pal, x, y - 0.2, z, 0, 1.5, 0, 3 * k * rnd(0.7, 1.2), 0.9, 0.3, SIGN.ember, side, 1.2, delay, 0.1);
  }
  return true;
}

/** Mündung eines Kampf-Geschosses oder Ansatz einer Klingenwelle: gezackter Lichtriss in der Palette (statt eines weißen Balls) */
export function formFlash(w: Handwriting, x: number, y: number, z: number, size: number): boolean {
  if (!put('ground_signs', 'add', MODE.cam, w.pal, x, y, z, 0, 0, 0, size, 1.7, 0.1, SIGN.star, rnd(0, TAU), 1.4)) return false;
  put('ground_signs', 'add', MODE.cam, w.pal, x, y, z, 0, 0, 0, size * 0.9, 0.7, 0.18, SIGN.corona, rnd(0, TAU), 1.2);
  return true;
}

/** Lichtstrahl aus dem Himmel (Segen, Königsdruck): Bündel feiner Lichtfäden statt eines glatten Rohrs, Lichtriss am Fuß */
export function lightShaft(hex: string, x: number, y: number, z: number, h: number, w: number): boolean {
  const f = flipbooks(), pal = palOfHex(hex);
  if (!f.battleReady) { f.ensureBattle(); return false; }
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, d = w * 0.45 * Math.sqrt(i / 7);
    put('ground_signs', 'add', MODE.up, pal, x + Math.cos(a) * d, y - 0.5, z + Math.sin(a) * d, 0, 0, 0, h * rnd(0.7, 1), i ? 0.8 : 1.2, rnd(0.8, 1.1), SIGN.ember, i % 2 ? 1 : -1, 1.05, i * 0.03, 0.05 + 0.02 * rnd(0, 1));
  }
  put('ground_signs', 'add', MODE.cam, pal, x, y + 1, z, 0, 0, 0, 2.2 * w, 1.1, 0.4, SIGN.corona, rnd(0, TAU), 1.3);
  return true;
}
