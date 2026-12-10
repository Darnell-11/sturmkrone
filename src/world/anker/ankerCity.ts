// Ankerglück 4.9.6e: Havanna-Stadt als reine Außen-Architektur.
//
// Jeder Bauplatz (Grundriss-Vieleck aus `layout.json`: Fassadenkette, dann Hofkette rückwärts) wird zu einem Haus mit tiefem Bruchstein-Sockel
// (bis 1,8 m unter den tiefsten Geländepunkt: am Hang schwebt nichts), Wänden mit echten Öffnungen (Laibung, zurückgesetzte Scheibe), Gesimsen,
// Sattel- oder Flachdach mit Überstand bzw. Brüstung. Alles Wiederholte kommt aus fünf instanzierten Modulen: Fenster mit 3D-Läden, Balkon,
// Arkaden-Joch, Portal, Schornstein (`cityModules`). Farben: Havanna-Palette als Eckpunkt- bzw. Instanzfarbe über die Poly-Haven-Sätze.
import { Color, MeshBasicMaterial, type Material } from 'three';
import { pointInPoly } from '../../data/ankerIsland';
import { toon } from '../../render/toon';
import type { Blocker } from '../islandGround';
import { addAnkerFloor } from './ankerField';
import { Batch, Modules, rgb, seededOf, type ModulePart, type RGB, type V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink } from './ankerTown';
import { HARBOR_DIMS, type HarborAsset } from '../harbor496d';
import type { PropPlace } from './ankerHeroes';

type P = readonly [number, number];
type LotL = AnkerLayout['lots'][number];

/**
 * 4.9.6e-1b: verwitterter, wärmerer Putz – jede Farbe 16 % zu einem warmen Umbra gezogen, Blau leicht gedämpft und 6 % dunkler
 * (kein frisch gestrichenes Pastell mehr, sondern sonnengebleichter, salzverkrusteter Kalk)
 */
const UMBRA = rgb('#9C8262');
function aged(c: RGB): RGB {
  const k = 0.16, d = 0.94;
  return [(c[0] * (1 - k) + UMBRA[0] * k) * d * 1.02, (c[1] * (1 - k) + UMBRA[1] * k) * d, (c[2] * (1 - k) + UMBRA[2] * k) * d * 0.93];
}
/** Havanna-Palette (Putz): Ocker, Terrakotta, Kalk, gedecktes Rosa und Blau, dazu Gelb, Mint, Koralle */
export const HAVANNA = ['#D8B26A', '#C98C64', '#E8E0CC', '#D6A596', '#9FB7C6', '#E2C67E', '#AEC6AA', '#DC9A7E', '#E6D2A8', '#C7B08C'].map((h) => aged(rgb(h)));
const KALK = ['#E8E0CC', '#EDE6D6', '#E2D8BE', '#E6D2A8'].map((h) => aged(rgb(h)));
/** Läden, Türen, Balkone */
const HOLZ_FARBEN = ['#3F6E5C', '#2F5F80', '#6E4C30', '#8C322C', '#D6D0BE', '#2E4A3C', '#4A6E8A', '#7A5A3A'].map((h) => rgb(h, 1.9));
const HUETTEN = ['#9A7E60', '#86705A', '#A88E6C', '#7C6A58', '#B09878'].map((h) => rgb(h, 1.35));
/** Dachziegel und Platten bringen ihre Farbe aus der Textur mit: nur Helligkeit und ein Hauch Wärme je Haus */
const ZIEGEL: RGB[] = [[0.46, 0.31, 0.25], [0.42, 0.29, 0.25], [0.5, 0.33, 0.25], [0.44, 0.33, 0.28], [0.38, 0.28, 0.25]];

export interface CityMats { [k: string]: Material }

/** Materialien der Stadt: je Oberfläche EIN Material (Farbe je Haus über Eckpunkt-/Instanzfarbe) */
export function cityMats(): CityMats {
  return {
    putz: toon({ color: '#ffffff', detail: 'plaster', vertexColors: true }),
    stein: toon({ color: '#ffffff', detail: 'stone', vertexColors: true }),
    koralle: toon({ color: '#ffffff', detail: 'stone', vertexColors: true, realKind: 'koralle' }),
    ziegel: toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'ziegel' }),
    terrakotta: toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'terrakotta' }),
    schiefer: toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'schiefer' }),
    holz: toon({ color: '#ffffff', vertexColors: true, realKind: 'balken' }),
    glas: toon({ color: '#18222B', metalness: 0.2, roughness: 0.25 }),
    licht: new MeshBasicMaterial({ color: new Color(2.6, 1.8, 0.7) }),
  };
}

// ---------- die fünf Module ----------

const ARC = { W: 3.2, H: 3.9, R: 1.3, ys: 2.35, dep: 0.55 } as const;

/** Geometrien der fünf Module (Ursprung: unten Mitte der Öffnung in der Wandebene, +z = nach außen) */
export function cityModules(m: CityMats): Record<string, ModulePart[]> {
  const part = (b: Batch, mat: string, cast = true): ModulePart => ({ geo: b.geo(mat)!, mat: mat === 'holz' ? m.holz : m.koralle, tint: mat === 'holz' ? 1 : 2, cast });
  // 1 · Fenster 1,0 × 1,7 m: Steingewände, Sohlbank, zwei aufgeklappte Holzläden mit Querleisten, Sprossenkreuz
  const f = new Batch();
  f.box('stein', 0, -0.12, 0.1, 1.34, 0.12, 0.32);
  f.box('stein', 0, 1.7, 0.05, 1.34, 0.2, 0.16);
  for (const s of [-1, 1]) {
    f.box('stein', s * 0.585, 0, 0.04, 0.17, 1.7, 0.12, 0, 1 | 2 | 16);
    f.box('holz', s * 0.93, 0.02, 0.12, 0.5, 1.66, 0.05, -s * 0.24);
    for (const y of [0.3, 1.25]) f.box('holz', s * 0.94, y, 0.155, 0.46, 0.09, 0.03, -s * 0.24, 16);
  }
  f.box('holz', 0, 0, -0.12, 0.05, 1.7, 0.05, 0, 1 | 2 | 16);
  f.box('holz', 0, 0.95, -0.12, 1.0, 0.05, 0.05, 0, 4 | 8 | 16);
  // 2 · Balkon: Fenstertür 1,1 × 2,4 m, Platte auf Konsolen, Holzgeländer mit Stäben, hohe Läden
  const k = new Batch();
  k.box('stein', 0, -0.14, 0.5, 2.3, 0.14, 1.0);
  for (const x of [-0.92, 0, 0.92]) k.box('stein', x, -0.5, 0.26, 0.15, 0.36, 0.52, 0, 2);
  k.box('stein', 0, 2.4, 0.05, 1.46, 0.2, 0.16);
  for (const s of [-1, 1]) {
    k.box('holz', s * 0.97, 0.02, 0.12, 0.54, 2.36, 0.05, -s * 0.2);
    k.box('holz', s * 1.11, 0.05, 0.52, 0.06, 0.06, 0.94);
    k.box('holz', s * 1.11, 0.95, 0.52, 0.07, 0.07, 0.98);
    k.box('holz', s * 1.11, 0, 0.97, 0.09, 1.02, 0.09, 0, 1);
    for (const z of [0.3, 0.62]) k.box('holz', s * 1.11, 0.1, z, 0.04, 0.86, 0.04, 0, 1 | 2);
  }
  k.box('holz', 0, 0.05, 0.97, 2.2, 0.06, 0.06);
  k.box('holz', 0, 0.95, 0.97, 2.3, 0.07, 0.08);
  for (let i = 1; i < 9; i++) k.box('holz', -1.11 + i * 0.2467, 0.1, 0.97, 0.04, 0.86, 0.04, 0, 1 | 2);
  // 3 · Arkaden-Joch 3,2 × 3,9 m: zwei halbe Pfeiler, Rundbogen, Zwickel bis zur Deckenkante
  const a = new Batch();
  {
    const { W, H, R, ys, dep } = ARC, N = 10, hw = W / 2;
    for (const z of [0, -dep]) {
      const n = z === 0 ? 1 : -1;
      for (const s of [-1, 1]) {
        a.quad('stein', [s * hw, 0, z], [s * R, 0, z], [s * R, ys, z], [s * hw, ys, z], 0, 0, n);
        a.quad('stein', [s * hw, ys, z], [s * R, ys, z], [s * R, H, z], [s * hw, H, z], 0, 0, n);
      }
      for (let i = 0; i < N; i++) {
        const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N);
        const x0 = R * Math.cos(t0), y0 = ys + R * Math.sin(t0), x1 = R * Math.cos(t1), y1 = ys + R * Math.sin(t1);
        a.quad('stein', [x0, y0, z], [x1, y1, z], [x1, H, z], [x0, H, z], 0, 0, n);
      }
    }
    for (let i = 0; i < N; i++) {
      const t0 = Math.PI * (1 - i / N), t1 = Math.PI * (1 - (i + 1) / N), tm = (t0 + t1) / 2;
      a.quad('stein', [R * Math.cos(t0), ys + R * Math.sin(t0), 0], [R * Math.cos(t1), ys + R * Math.sin(t1), 0], [R * Math.cos(t1), ys + R * Math.sin(t1), -dep], [R * Math.cos(t0), ys + R * Math.sin(t0), -dep],
        -Math.cos(tm), -Math.sin(tm), 0);
    }
    for (const s of [-1, 1]) {
      a.quad('stein', [s * R, 0, 0], [s * R, ys, 0], [s * R, ys, -dep], [s * R, 0, -dep], -s, 0, 0);
      a.quad('stein', [s * hw, 0, 0], [s * hw, H, 0], [s * hw, H, -dep], [s * hw, 0, -dep], s, 0, 0);
      // Kämpfer und Sockel des halben Pfeilers
      a.box('stein', s * (hw - 0.17), ys - 0.2, -dep / 2, 0.34, 0.2, dep + 0.14, 0, s > 0 ? 8 : 4);
      a.box('stein', s * (hw - 0.17), 0, -dep / 2, 0.34, 0.3, dep + 0.12, 0, (s > 0 ? 8 : 4) | 1);
    }
  }
  // 4 · Portal 1,5 × 2,7 m: Gewände, Sturz mit Schlussstein, Stufe, zweiflüglige Holztür mit Füllungen
  const p = new Batch();
  for (const s of [-1, 1]) {
    p.box('stein', s * 0.87, 0, 0.06, 0.25, 2.7, 0.2, 0, 1 | 2);
    p.box('holz', s * 0.375, 0, -0.16, 0.74, 2.7, 0.07, 0, 1 | 2 | 16);
    for (const y of [0.2, 1.05, 1.9]) p.box('holz', s * 0.375, y, -0.115, 0.5, 0.62, 0.03, 0, 16);
  }
  p.box('stein', 0, 2.7, 0.07, 2.0, 0.34, 0.22);
  p.box('stein', 0, 2.64, 0.1, 0.3, 0.46, 0.27, 0, 1);
  p.box('stein', 0, -0.16, 0.3, 1.9, 0.16, 0.6);
  // 5 · Schornstein
  const c = new Batch();
  c.box('stein', 0, -0.6, 0, 0.7, 2.1, 0.7, 0, 1 | 2);
  c.box('stein', 0, 1.5, 0, 0.92, 0.13, 0.92);
  c.box('stein', 0, 1.63, 0, 0.42, 0.3, 0.42, 0, 1);
  return {
    fenster: [part(f, 'stein', false), part(f, 'holz')],
    balkon: [part(k, 'stein'), part(k, 'holz')],
    arkade: [part(a, 'stein')],
    portal: [part(p, 'stein', false), part(p, 'holz', false)],
    schornstein: [part(c, 'stein')],
  };
}

// ---------- Hausbau ----------

interface Opening { u0: number; u1: number; v0: number; v1: number; pane: boolean }

interface Style {
  /** Wand im Erdgeschoss / darüber */
  ground: string; wall: string;
  h0: number; hf: number;
  /** Arkade an der Straße bzw. zum Hof */
  arcS?: boolean; arcC?: boolean;
  roof: 'sattel' | 'flach' | 'misch';
  pal: readonly RGB[];
  bay: number;
  /** Fenster nur in jedem n-ten Joch (Lager) */
  sparse?: number;
}

const STYLES: Record<string, Style> = {
  haus: { ground: 'putz', wall: 'putz', h0: 3.9, hf: 3.5, roof: 'misch', pal: HAVANNA, bay: 2.9 },
  kontor: { ground: 'putz', wall: 'putz', h0: 4.3, hf: 3.6, arcS: true, roof: 'misch', pal: HAVANNA, bay: 3.0 },
  hafenamt: { ground: 'koralle', wall: 'putz', h0: 4.4, hf: 3.7, arcS: true, roof: 'flach', pal: KALK, bay: 3.0 },
  palast: { ground: 'koralle', wall: 'putz', h0: 4.6, hf: 4.2, arcC: true, roof: 'sattel', pal: KALK, bay: 3.1 },
  kloster: { ground: 'putz', wall: 'putz', h0: 4.0, hf: 3.4, arcC: true, roof: 'sattel', pal: KALK, bay: 3.2 },
  kaserne: { ground: 'stein', wall: 'putz', h0: 4.0, hf: 3.6, roof: 'sattel', pal: [rgb('#D8B26A'), rgb('#C7B08C')], bay: 3.1 },
  lager: { ground: 'stein', wall: 'stein', h0: 4.4, hf: 3.4, roof: 'sattel', pal: [rgb('#D8D0BE'), rgb('#CFC6B2')], bay: 3.4, sparse: 2 },
};

export interface CityCtx {
  b: Batch;
  /** Scheiben, die nachts leuchten */
  lit: Batch;
  mod: Modules;
  sink: AnkerSink;
  H: (x: number, z: number) => number;
  lots: LotL[];
  /** 4.9.6e-1b: Modell-Bauten (Piratenhütten 10/12, Prachtfassaden 11/13) als Instanz-Orte */
  models?: PropPlace[];
}

const len = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const mix = (a: P, b: P, t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const toward = (a: P, b: P, d: number): [number, number] => { const l = len(a, b) || 1; return [a[0] + ((b[0] - a[0]) / l) * d, a[1] + ((b[1] - a[1]) / l) * d]; };

/** Außen-Normale der Kante a → b eines Vielecks mit Umlaufsinn `sg` */
function outN(a: P, b: P, sg: number): [number, number] {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return [(dz / l) * sg, (-dx / l) * sg];
}
function areaSign(poly: readonly P[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s > 0 ? 1 : -1;
}

/** Wandstück a → b zwischen yA und yB mit Öffnungen (Laibung 0,22 m, Scheibe zurückgesetzt); nachts leuchtet ein Teil der Scheiben */
export function wall(c: CityCtx, mat: string, a: P, b: P, nx: number, nz: number, yA: number, yB: number, opens: Opening[], rnd?: () => number): void {
  const B = c.b, L = len(a, b), ux = (b[0] - a[0]) / (L || 1), uz = (b[1] - a[1]) / (L || 1);
  const Pt = (u: number, y: number, d = 0): V3 => [a[0] + ux * u - nx * d, y, a[1] + uz * u - nz * d];
  const full = (u0: number, u1: number, y0: number, y1: number) => { if (u1 - u0 > 0.01 && y1 - y0 > 0.01) B.quad(mat, Pt(u0, y0), Pt(u1, y0), Pt(u1, y1), Pt(u0, y1), nx, 0, nz); };
  let u = 0;
  opens.sort((p, q) => p.u0 - q.u0);
  for (const o of opens) {
    const d = 0.22;
    full(u, o.u0, yA, yB);
    full(o.u0, o.u1, yA, o.v0);
    full(o.u0, o.u1, o.v1, yB);
    B.quad(mat, Pt(o.u0, o.v0), Pt(o.u0, o.v1), Pt(o.u0, o.v1, d), Pt(o.u0, o.v0, d), ux, 0, uz);
    B.quad(mat, Pt(o.u1, o.v0), Pt(o.u1, o.v1), Pt(o.u1, o.v1, d), Pt(o.u1, o.v0, d), -ux, 0, -uz);
    B.quad(mat, Pt(o.u0, o.v0), Pt(o.u1, o.v0), Pt(o.u1, o.v0, d), Pt(o.u0, o.v0, d), 0, 1, 0);
    B.quad(mat, Pt(o.u0, o.v1), Pt(o.u1, o.v1), Pt(o.u1, o.v1, d), Pt(o.u0, o.v1, d), 0, -1, 0);
    if (o.pane) {
      B.quad('glas', Pt(o.u0, o.v0, d), Pt(o.u1, o.v0, d), Pt(o.u1, o.v1, d), Pt(o.u0, o.v1, d), nx, 0, nz);
      if (rnd && rnd() < 0.36) c.lit.quad('licht', Pt(o.u0, o.v0, d - 0.03), Pt(o.u1, o.v0, d - 0.03), Pt(o.u1, o.v1, d - 0.03), Pt(o.u0, o.v1, d - 0.03), nx, 0, nz);
    } else B.quad('glas', Pt(o.u0, o.v0, d + 0.25), Pt(o.u1, o.v0, d + 0.25), Pt(o.u1, o.v1, d + 0.25), Pt(o.u0, o.v1, d + 0.25), nx, 0, nz);
    u = o.u1;
  }
  full(u, L, yA, yB);
}

/** Vorspringendes Band (Gesims, Sockelkante) entlang a → b: Stirn, Ober- und Unterseite */
export function band(B: Batch, mat: string, a: P, b: P, nx: number, nz: number, yA: number, yB: number, out: number): void {
  const p = (q: P, y: number, o: number): V3 => [q[0] + nx * o, y, q[1] + nz * o];
  B.quad(mat, p(a, yA, out), p(b, yA, out), p(b, yB, out), p(a, yB, out), nx, 0, nz);
  B.quad(mat, p(a, yB, 0), p(b, yB, 0), p(b, yB, out), p(a, yB, out), 0, 1, 0);
  B.quad(mat, p(a, yA, 0), p(b, yA, 0), p(b, yA, out), p(a, yA, out), 0, -1, 0);
}

/** Kollider einer Wand (0,8 m dick, innen an der Linie) in Weltkoordinaten */
export function wallBlocker(sink: AnkerSink, a: P, b: P, nx: number, nz: number, top?: number, thick = 0.8): Blocker {
  const L = len(a, b), ux = (b[0] - a[0]) / (L || 1), uz = (b[1] - a[1]) / (L || 1);
  const bl: Blocker & { camTop?: number } = {
    x: sink.ox + (a[0] + b[0]) / 2 - nx * thick / 2, z: sink.oz + (a[1] + b[1]) / 2 - nz * thick / 2,
    r: Math.hypot(L + 0.2, thick) / 2, hw: (L + 0.2) / 2, hd: thick / 2, yaw: Math.atan2(-uz, ux),
  };
  if (top !== undefined) bl.camTop = top;
  sink.blockers.push(bl);
  return bl;
}

function building(c: CityCtx, l: LotL): void {
  const st = STYLES[l.kind];
  if (!st) return;
  const { b: B, mod, H, sink } = c;
  const rnd = seededOf(l.id);
  const poly = l.poly, ns = l.ns ?? 2, n = poly.length, sg = areaSign(poly);
  const S: P[] = poly.slice(0, ns), C: P[] = [];
  for (let i = 0; i < ns; i++) C.push(poly[n - 1 - i] ?? poly[n - 1]);
  // Bodenhöhe: höchster Straßenpunkt vor der Fassade; Sockel bis unter den tiefsten Punkt ringsum
  let y0 = -Infinity, yMin = Infinity;
  for (let i = 0; i < n; i++) {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg);
    for (let t = 0; t <= 1.001; t += 0.25) {
      const m = mix(a, q, t), h = H(m[0] + nx * 0.6, m[1] + nz * 0.6);
      if (!Number.isFinite(h)) continue;
      yMin = Math.min(yMin, h);
      if (i < ns - 1) y0 = Math.max(y0, h);
    }
  }
  if (!Number.isFinite(y0)) y0 = yMin;
  y0 += 0.12;
  const nf = Math.max(1, l.floors), y1 = y0 + st.h0 + (nf - 1) * st.hf;
  const col = st.pal[Math.floor(rnd() * st.pal.length)], wood = HOLZ_FARBEN[Math.floor(rnd() * HOLZ_FARBEN.length)];
  const stone: RGB = [0.54 + rnd() * 0.06, 0.5 + rnd() * 0.05, 0.43 + rnd() * 0.05];
  const flat = st.roof === 'flach' || (st.roof === 'misch' && (l.type === 2 || l.type === 4));
  const frame: RGB = [0.74, 0.71, 0.63];
  const free = (a: P, q: P, nx: number, nz: number) => {
    const m = mix(a, q, 0.5), px = m[0] + nx * 1.1, pz = m[1] + nz * 1.1;
    for (const o of c.lots) if (o !== l && pointInPoly(o.poly, px, pz)) return false;
    return true;
  };
  const tintOf = (mat: string) => (mat === 'putz' ? col : stone);

  // ---- Wände je Kante ----
  for (let i = 0; i < n; i++) {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg), L = len(a, q);
    if (L < 0.4) continue;
    const street = i < ns - 1, court = i >= ns && i < n - 1, side = !street && !court;
    const open = side ? free(a, q, nx, nz) : true;
    const arc = (street && st.arcS) || (court && st.arcC);
    const yaw = Math.atan2(nx, nz);
    // Sockel (Bruchstein, 10 cm vor der Wand, bis 0,55 m über den Boden)
    B.tint(stone, 0.9);
    band(B, 'stein', a, q, nx, nz, yMin - 1.8, y0 + (arc ? 0 : 0.55), 0.1);
    // Erdgeschoss: bei Arkaden 2,4 m zurückgesetzt
    const rec = arc ? Math.min(2.4, l.d * 0.3) : 0;
    const ga: P = rec ? [a[0] - nx * rec, a[1] - nz * rec] : a, gq: P = rec ? [q[0] - nx * rec, q[1] - nz * rec] : q;
    const nb = Math.max(1, Math.round(L / st.bay)), bw = L / nb;
    const doorBay = street ? Math.floor(nb / 2) : -1;
    const opens: Opening[] = [];
    const gy = (u: number, o = 0.5) => H(a[0] + ((q[0] - a[0]) * u) / L + nx * o, a[1] + ((q[1] - a[1]) * u) / L + nz * o);
    if (open && (!side || L > 5)) for (let k = 0; k < nb; k++) {
      const u = (k + 0.5) * bw, ground = gy(u);
      if (side && k % 2) continue;
      if (k === doorBay) {
        const big = l.kind === 'lager' ? 1.45 : l.kind === 'palast' ? 1.25 : 1;
        if (bw < 1.9 * big) continue;
        opens.push({ u0: u - 0.75 * big, u1: u + 0.75 * big, v0: y0, v1: y0 + 2.7 * big, pane: false });
        mod.put('portal', a[0] + ((q[0] - a[0]) * u) / L - nx * rec, y0, a[1] + ((q[1] - a[1]) * u) / L - nz * rec, yaw, big, big, big, wood, frame);
      } else if (!st.sparse && bw >= 1.7 && ground < y0 + 0.5) {
        const sy = st.h0 > 4.2 ? 1.2 : 1.1;
        opens.push({ u0: u - 0.5, u1: u + 0.5, v0: y0 + 1.0, v1: y0 + 1.0 + 1.7 * sy, pane: true });
        mod.put('fenster', a[0] + ((q[0] - a[0]) * u) / L - nx * rec, y0 + 1.0, a[1] + ((q[1] - a[1]) * u) / L - nz * rec, yaw, 1, sy, 1, wood, frame);
      }
    }
    B.tint(tintOf(st.ground));
    wall(c, st.ground, ga, gq, nx, nz, y0, y0 + st.h0, opens, rnd);
    wallBlocker(sink, ga, gq, nx, nz, y1);
    if (arc) {
      // Arkade: Joche an der Bauflucht, Decke dahinter, Pfeiler als kleine Hindernisse
      const na = Math.max(1, Math.round(L / ARC.W)), aw = L / na;
      for (let k = 0; k < na; k++) {
        const m = mix(a, q, (k + 0.5) / na);
        mod.put('arkade', m[0], y0, m[1], yaw, aw / ARC.W, st.h0 / ARC.H, 1, wood, st.ground === 'putz' ? col : stone);
      }
      for (let k = 0; k <= na; k++) { const m = mix(a, q, k / na); sink.blockers.push({ x: sink.ox + m[0] - nx * 0.28, z: sink.oz + m[1] - nz * 0.28, r: 0.36 }); }
      // Boden der Arkade (Terrakotta-Platten) auf Hausniveau: Laufhöhe und Netz gleich
      // 4.9.6e-1b: bis über die Sockel-Schwelle (10 cm vor der Bauflucht), sonst steht man zwischen den Pfeilern in der Schwelle
      addAnkerFloor([[a[0] + nx * 0.12, a[1] + nz * 0.12], [q[0] + nx * 0.12, q[1] + nz * 0.12], [gq[0], gq[1]], [ga[0], ga[1]]], y0);
      B.tint(ZIEGEL[1], 0.9);
      B.quad('terrakotta', [a[0], y0, a[1]], [q[0], y0, q[1]], [gq[0], y0, gq[1]], [ga[0], y0, ga[1]], 0, 1, 0);
      B.tint(col, 0.82);
      B.quad('putz', [a[0], y0 + st.h0, a[1]], [q[0], y0 + st.h0, q[1]], [gq[0], y0 + st.h0, gq[1]], [ga[0], y0 + st.h0, ga[1]], 0, -1, 0);
      // Seitenwände der Arkade (geschlossen, wenn kein Arkaden-Nachbar anschließt)
      for (const [e0, e1, dir] of [[a, ga, -1], [q, gq, 1]] as const) {
        const ux = ((q[0] - a[0]) / L) * dir, uz = ((q[1] - a[1]) / L) * dir, px = (e0[0] + e1[0]) / 2 + ux * 1.0, pz = (e0[1] + e1[1]) / 2 + uz * 1.0;
        const nb2 = c.lots.find((o) => o !== l && pointInPoly(o.poly, px, pz));
        if (nb2 && !(STYLES[nb2.kind]?.arcS && street)) {
          B.tint(tintOf(st.ground));
          B.quad(st.ground, [e0[0], y0, e0[1]], [e1[0], y0, e1[1]], [e1[0], y0 + st.h0, e1[1]], [e0[0], y0 + st.h0, e0[1]], -ux, 0, -uz);
        }
      }
      sink.ceilings.push({ poly: [[a[0], a[1]], [q[0], q[1]], [gq[0], gq[1]], [ga[0], ga[1]]], y0: y0 + st.h0 - 0.3, y1 });
    }
    // Obergeschosse
    for (let f = 1; f < nf; f++) {
      const yf = y0 + st.h0 + (f - 1) * st.hf, ops: Opening[] = [];
      if (open && (!side || L > 5)) for (let k = 0; k < nb; k++) {
        if (bw < 1.7 || (side && k % 2) || (st.sparse && (k + f) % st.sparse)) continue;
        const u = (k + 0.5) * bw, px = a[0] + ((q[0] - a[0]) * u) / L, pz = a[1] + ((q[1] - a[1]) * u) / L;
        if (gy(u, 0.8) > yf + 0.4) continue;
        const pat = l.type % 5;
        const balc = street && bw >= 2.5 && !st.sparse && (l.kind === 'palast' ? f === 1 : pat === 1 ? k === doorBay : pat === 2 ? f === 1 : pat === 3 ? (k + f) % 2 === 0 : pat === 4 ? f === nf - 1 && k % 2 === 0 : false);
        if (balc) {
          ops.push({ u0: u - 0.55, u1: u + 0.55, v0: yf + 0.05, v1: yf + 2.45, pane: true });
          mod.put('balkon', px, yf + 0.05, pz, yaw, 1, 1, 1, wood, frame);
        } else {
          const sy = l.kind === 'kloster' ? 0.8 : 1;
          ops.push({ u0: u - 0.5, u1: u + 0.5, v0: yf + 0.95, v1: yf + 0.95 + 1.7 * sy, pane: true });
          mod.put('fenster', px, yf + 0.95, pz, yaw, 1, sy, 1, wood, frame);
        }
      }
      B.tint(tintOf(st.wall));
      wall(c, st.wall, a, q, nx, nz, yf, yf + st.hf, ops, rnd);
      if (!side || open) { B.tint(frame); band(B, 'koralle', a, q, nx, nz, yf - 0.1, yf + 0.08, 0.07); }
    }
    // Traufgesims
    if (!side || open) { B.tint(frame); band(B, 'koralle', a, q, nx, nz, y1 - 0.22, y1, flat ? 0.16 : 0.1); }
    if (flat) {
      // Brüstung der Dachterrasse
      B.tint(col);
      const pa: P = [a[0] - nx * 0.3, a[1] - nz * 0.3], pq: P = [q[0] - nx * 0.3, q[1] - nz * 0.3];
      B.quad('putz', [a[0], y1, a[1]], [q[0], y1, q[1]], [q[0], y1 + 0.95, q[1]], [a[0], y1 + 0.95, a[1]], nx, 0, nz);
      B.quad('putz', [pa[0], y1, pa[1]], [pq[0], y1, pq[1]], [pq[0], y1 + 0.95, pq[1]], [pa[0], y1 + 0.95, pa[1]], -nx, 0, -nz);
      B.tint(frame);
      B.quad('koralle', [a[0] + nx * 0.06, y1 + 0.95, a[1] + nz * 0.06], [q[0] + nx * 0.06, y1 + 0.95, q[1] + nz * 0.06], [pq[0] - nx * 0.06, y1 + 0.95, pq[1] - nz * 0.06], [pa[0] - nx * 0.06, y1 + 0.95, pa[1] - nz * 0.06], 0, 1, 0);
    }
  }
  // Kamera-Sperre im Inneren
  {
    const ux = (S[ns - 1][0] - S[0][0]), uz = (S[ns - 1][1] - S[0][1]), yaw = Math.atan2(-uz, ux);
    const bl: Blocker & { camTop?: number } = { x: sink.ox + l.x, z: sink.oz + l.z, r: Math.hypot(l.w - 1.4, l.d - 1.4) / 2, hw: Math.max(0.5, l.w / 2 - 0.9), hd: Math.max(0.5, l.d / 2 - 0.9), yaw, camTop: y1 + 1.5 };
    sink.blockers.push(bl);
  }

  // ---- Dach ----
  if (flat) {
    B.tint(ZIEGEL[Math.floor(rnd() * ZIEGEL.length)], 0.95);
    for (let i = 0; i < ns - 1; i++) B.quad('terrakotta', [S[i][0], y1 + 0.02, S[i][1]], [S[i + 1][0], y1 + 0.02, S[i + 1][1]], [C[i + 1][0], y1 + 0.02, C[i + 1][1]], [C[i][0], y1 + 0.02, C[i][1]], 0, 1, 0);
  } else {
    const ov = 0.55, tan = 0.46;
    let half = 0;
    for (let i = 0; i < ns; i++) half += len(S[i], C[i]) / 2;
    half /= ns;
    const rise = Math.min(3.4, Math.max(1.2, half * tan)), yr = y1 + rise, ye = y1 - ov * tan;
    const Sx = S.map((s, i) => toward(s, C[i], -ov)), Cx = C.map((q, i) => toward(q, S[i], -ov)), R = S.map((s, i) => mix(s, C[i], 0.5));
    // Giebel-Überstand an freien Enden
    const e0 = free(poly[n - 1], poly[0], ...outN(poly[n - 1], poly[0], sg)) ? 0.3 : 0, e1 = free(poly[ns - 1], poly[ns], ...outN(poly[ns - 1], poly[ns], sg)) ? 0.3 : 0;
    const ext = (arr: [number, number][]) => {
      if (ns < 2) return;
      const d0 = toward(S[0], S[1], -e0), d1 = toward(S[ns - 1], S[ns - 2], -e1);
      arr[0] = [arr[0][0] + d0[0] - S[0][0], arr[0][1] + d0[1] - S[0][1]];
      arr[ns - 1] = [arr[ns - 1][0] + d1[0] - S[ns - 1][0], arr[ns - 1][1] + d1[1] - S[ns - 1][1]];
    };
    ext(Sx); ext(Cx); ext(R);
    const tile = ZIEGEL[Math.floor(rnd() * ZIEGEL.length)];
    for (let i = 0; i < ns - 1; i++) {
      B.tint(tile);
      B.quad('ziegel', [Sx[i][0], ye, Sx[i][1]], [Sx[i + 1][0], ye, Sx[i + 1][1]], [R[i + 1][0], yr, R[i + 1][1]], [R[i][0], yr, R[i][1]], 0, 1, 0);
      B.quad('ziegel', [Cx[i][0], ye, Cx[i][1]], [Cx[i + 1][0], ye, Cx[i + 1][1]], [R[i + 1][0], yr, R[i + 1][1]], [R[i][0], yr, R[i][1]], 0, 1, 0);
      // Untersicht der Traufe (Holz) und Firstziegel
      B.tint(rgb('#7A5A3E', 1.8));
      B.quad('holz', [Sx[i][0], ye - 0.03, Sx[i][1]], [Sx[i + 1][0], ye - 0.03, Sx[i + 1][1]], [S[i + 1][0], y1 - 0.03, S[i + 1][1]], [S[i][0], y1 - 0.03, S[i][1]], 0, -1, 0);
      B.quad('holz', [Cx[i][0], ye - 0.03, Cx[i][1]], [Cx[i + 1][0], ye - 0.03, Cx[i + 1][1]], [C[i + 1][0], y1 - 0.03, C[i + 1][1]], [C[i][0], y1 - 0.03, C[i][1]], 0, -1, 0);
      B.tint(tile, 0.85);
      const rl = len(R[i], R[i + 1]), rm = mix(R[i], R[i + 1], 0.5);
      B.box('ziegel', rm[0], yr - 0.06, rm[1], rl, 0.16, 0.3, Math.atan2(-(R[i + 1][1] - R[i][1]), R[i + 1][0] - R[i][0]), 1);
    }
    // Giebeldreiecke (Wandmaterial)
    B.tint(tintOf(st.wall));
    for (const i of [0, ns - 1]) {
      const [gx, gz] = i === 0 ? outN(poly[n - 1], poly[0], sg) : outN(poly[ns - 1], poly[ns], sg);
      const r0 = mix(S[i], C[i], 0.5);
      B.tri(st.wall, [S[i][0], y1, S[i][1]], [C[i][0], y1, C[i][1]], [r0[0], yr - 0.05, r0[1]], gx, 0, gz);
    }
    // Schornstein
    if (rnd() < 0.7 && ns >= 2) {
      const t = 0.25 + rnd() * 0.5, m0 = mix(R[0], R[ns - 1], t), s0 = mix(S[0], S[ns - 1], t), p = mix(m0, s0, 0.35);
      mod.put('schornstein', p[0], yr - rise * 0.35, p[1], Math.atan2(S[ns - 1][0] - S[0][0], S[ns - 1][1] - S[0][1]), 1, 1, 1, wood, [col[0] * 0.95, col[1] * 0.95, col[2] * 0.95]);
    }
  }
}

/** Piraten-Holzhütte: Bohlenwände auf Bruchstein-Sockel, Eckpfosten, weit überstehendes Schindeldach, schiefe Läden, Vordach auf Pfosten */
function hut(c: CityCtx, l: LotL): void {
  const { b: B, mod, H, sink } = c;
  const rnd = seededOf(l.id);
  const poly = l.poly, n = poly.length, ns = l.ns ?? 2, sg = areaSign(poly);
  const S: P[] = poly.slice(0, ns), C: P[] = [];
  for (let i = 0; i < ns; i++) C.push(poly[n - 1 - i] ?? poly[n - 1]);
  let y0 = -Infinity, yMin = Infinity;
  for (let i = 0; i < n; i++) {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg);
    for (let t = 0; t <= 1.001; t += 0.25) { const m = mix(a, q, t), h = H(m[0] + nx * 0.6, m[1] + nz * 0.6); if (Number.isFinite(h)) { yMin = Math.min(yMin, h); y0 = Math.max(y0, h); } }
  }
  y0 += 0.35;
  const nf = Math.max(1, l.floors), h0 = 3.3, hf = 2.9, y1 = y0 + h0 + (nf - 1) * hf;
  const col = HUETTEN[Math.floor(rnd() * HUETTEN.length)], wood = HOLZ_FARBEN[Math.floor(rnd() * HOLZ_FARBEN.length)], dark: RGB = [col[0] * 0.6, col[1] * 0.58, col[2] * 0.55];
  for (let i = 0; i < n; i++) {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg), L = len(a, q), yaw = Math.atan2(nx, nz);
    if (L < 0.4) continue;
    const street = i < ns - 1;
    B.tint([0.86, 0.84, 0.8]);
    band(B, 'stein', a, q, nx, nz, yMin - 1.8, y0, 0.14);
    const nb = Math.max(1, Math.round(L / 3.2)), bw = L / nb, ops: Opening[] = [];
    for (let k = 0; k < nb; k++) {
      const u = (k + 0.5) * bw, px = a[0] + ((q[0] - a[0]) * u) / L, pz = a[1] + ((q[1] - a[1]) * u) / L;
      if (street && k === Math.floor(nb / 2)) {
        ops.push({ u0: u - 0.6, u1: u + 0.6, v0: y0, v1: y0 + 2.3, pane: false });
        B.tint(wood, 0.8);
        B.box('holz', px - nx * 0.12, y0, pz - nz * 0.12, 1.2, 2.3, 0.07, yaw);
      } else if (bw > 2 && (street || k % 2 === 0)) {
        ops.push({ u0: u - 0.5, u1: u + 0.5, v0: y0 + 1.1, v1: y0 + 1.1 + 1.19, pane: true });
        mod.put('fenster', px, y0 + 1.1, pz, yaw + (rnd() - 0.5) * 0.02, 1, 0.7, 1, wood, dark);
      }
    }
    B.tint(col, 0.9 + rnd() * 0.2);
    wall(c, 'holz', a, q, nx, nz, y0, y0 + h0, ops, rnd);
    for (let f = 1; f < nf; f++) {
      const yf = y0 + h0 + (f - 1) * hf, o2: Opening[] = [];
      for (let k = 0; k < nb; k++) if (bw > 2 && (k + f) % 2 === 0) {
        const u = (k + 0.5) * bw;
        o2.push({ u0: u - 0.5, u1: u + 0.5, v0: yf + 0.9, v1: yf + 0.9 + 1.19, pane: true });
        mod.put('fenster', a[0] + ((q[0] - a[0]) * u) / L, yf + 0.9, a[1] + ((q[1] - a[1]) * u) / L, yaw, 1, 0.7, 1, wood, dark);
      }
      B.tint(col, 0.85 + rnd() * 0.2);
      wall(c, 'holz', a, q, nx, nz, yf, yf + hf, o2, rnd);
      // Balkenlage zwischen den Geschossen
      B.tint(dark);
      band(B, 'holz', a, q, nx, nz, yf - 0.12, yf + 0.1, 0.1);
    }
    // Eckpfosten
    B.tint(dark);
    B.box('holz', a[0], yMin - 0.3, a[1], 0.3, y1 - yMin + 0.3, 0.3, yaw, 1 | 2);
    wallBlocker(sink, a, q, nx, nz, y1);
  }
  {
    const ux = S[ns - 1][0] - S[0][0], uz = S[ns - 1][1] - S[0][1];
    const bl: Blocker & { camTop?: number } = { x: sink.ox + l.x, z: sink.oz + l.z, r: Math.hypot(l.w - 1.4, l.d - 1.4) / 2, hw: Math.max(0.5, l.w / 2 - 0.9), hd: Math.max(0.5, l.d / 2 - 0.9), yaw: Math.atan2(-uz, ux), camTop: y1 + 1.5 };
    sink.blockers.push(bl);
  }
  // Schindeldach mit weitem Überstand
  const ov = 0.9, tan = 0.62;
  let half = 0;
  for (let i = 0; i < ns; i++) half += len(S[i], C[i]) / 2;
  half /= ns;
  const rise = Math.min(3.2, half * tan), yr = y1 + rise, ye = y1 - ov * tan;
  const Sx = S.map((s, i) => toward(s, C[i], -ov)), Cx = C.map((q, i) => toward(q, S[i], -ov)), R = S.map((s, i) => mix(s, C[i], 0.5));
  for (const arr of [Sx, Cx, R]) {
    const d0 = toward(S[0], S[ns - 1], -0.6), d1 = toward(S[ns - 1], S[0], -0.6);
    arr[0] = [arr[0][0] + d0[0] - S[0][0], arr[0][1] + d0[1] - S[0][1]];
    arr[ns - 1] = [arr[ns - 1][0] + d1[0] - S[ns - 1][0], arr[ns - 1][1] + d1[1] - S[ns - 1][1]];
  }
  const sh: RGB = [0.62 + rnd() * 0.16, 0.52 + rnd() * 0.12, 0.42 + rnd() * 0.1];
  for (let i = 0; i < ns - 1; i++) {
    B.tint(sh, 0.95);
    B.quad('schiefer', [Sx[i][0], ye, Sx[i][1]], [Sx[i + 1][0], ye, Sx[i + 1][1]], [R[i + 1][0], yr, R[i + 1][1]], [R[i][0], yr, R[i][1]], 0, 1, 0);
    B.quad('schiefer', [Cx[i][0], ye, Cx[i][1]], [Cx[i + 1][0], ye, Cx[i + 1][1]], [R[i + 1][0], yr, R[i + 1][1]], [R[i][0], yr, R[i][1]], 0, 1, 0);
    B.tint(dark);
    B.quad('holz', [Sx[i][0], ye - 0.04, Sx[i][1]], [Sx[i + 1][0], ye - 0.04, Sx[i + 1][1]], [R[i + 1][0], yr - 0.04, R[i + 1][1]], [R[i][0], yr - 0.04, R[i][1]], 0, -1, 0);
    B.quad('holz', [Cx[i][0], ye - 0.04, Cx[i][1]], [Cx[i + 1][0], ye - 0.04, Cx[i + 1][1]], [R[i + 1][0], yr - 0.04, R[i + 1][1]], [R[i][0], yr - 0.04, R[i][1]], 0, -1, 0);
  }
  B.tint(col, 0.9);
  for (const i of [0, ns - 1]) {
    const [gx, gz] = i === 0 ? outN(poly[n - 1], poly[0], sg) : outN(poly[ns - 1], poly[ns], sg);
    const r0 = mix(S[i], C[i], 0.5);
    B.tri('holz', [S[i][0], y1, S[i][1]], [C[i][0], y1, C[i][1]], [r0[0], yr - 0.05, r0[1]], gx, 0, gz);
  }
}

/** Alle Häuser der Stadt (ohne Taverne, Schmiede, Kathedrale, Bastion, Wachturm) in Teilschritten */
/**
 * 4.9.6e-1b – Welche Bauplätze ein Meshy-Bau übernimmt: die Hütten der Piratengassen (ph*) abwechselnd Blockhütte und Strohhütte, dazu
 * Prachtfassaden (Kolonialbau, Toskana-Haus) auf einfachen Reihenhaus-Plätzen, deren Fassadenlänge zum Modell passt (Maßstab 0,9 – 1,1),
 * mindestens 28 m auseinander. Rein aus den Daten (deterministisch).
 */
export const MODEL_LOT = { hutFront: 1.0, keep: 28, perKind: 4 } as const;
const FRONT_WALL: Partial<Record<HarborAsset, number>> = { kolonialhaus: 2.55, toskanahaus: 2.62 };
export function modelLots(lots: readonly LotL[]): Map<string, HarborAsset> {
  const out = new Map<string, HarborAsset>();
  let k = 0;
  for (const l of lots) if (l.kind === 'huette' && l.id.startsWith('ph')) out.set(l.id, k++ % 2 ? 'strohhuette' : 'blockhuette');
  const taken: P[] = [];
  const count: Partial<Record<HarborAsset, number>> = {};
  const cands = lots.filter((l) => l.kind === 'haus' && (l.ns ?? 2) === 2 && l.poly.length === 4).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const l of cands) {
    const L = len(l.poly[0], l.poly[1]);
    for (const kind of (k++ % 2 ? ['toskanahaus', 'kolonialhaus'] : ['kolonialhaus', 'toskanahaus']) as HarborAsset[]) {
      const [W, D] = HARBOR_DIMS[kind], s = L / W;
      if (s < 0.9 || s > 1.1 || l.d < D * s * 0.8 || (count[kind] ?? 0) >= MODEL_LOT.perKind) continue;
      if (taken.some((t) => Math.hypot(t[0] - l.x, t[1] - l.z) < MODEL_LOT.keep)) continue;
      out.set(l.id, kind);
      taken.push([l.x, l.z]);
      count[kind] = (count[kind] ?? 0) + 1;
      break;
    }
  }
  return out;
}

/** Bauplatz mit einem Meshy-Bau: Front zur Gasse (Modell +z), Bruchstein-Sockel bis unter das Gelände, Kollision als Kasten */
function modelHouse(c: CityCtx, l: LotL, kind: HarborAsset): void {
  const { b: B, H, sink } = c, rnd = seededOf(l.id + ':modell');
  const poly = l.poly, n = poly.length, sg = areaSign(poly), a = poly[0], q = poly[1], [nx, nz] = outN(a, q, sg), L = len(a, q);
  const [W0, D0, Hm] = HARBOR_DIMS[kind];
  const hut = kind === 'blockhuette' || kind === 'strohhuette';
  // Hütten: die Ausrichtung wählen, in der das Modell größer in den Platz passt (die lange Strohhütte steht mit dem Giebel zur Gasse)
  const s0 = Math.min(L / W0, l.d / D0), s1 = Math.min(L / D0, l.d / W0), turn = hut && s1 > s0 * 1.05;
  const W = turn ? D0 : W0, D = turn ? W0 : D0;
  const s = hut ? Math.min(1.05, Math.max(0.65, (turn ? s1 : s0) * MODEL_LOT.hutFront)) : L / W;
  let y0 = -Infinity, yMin = Infinity;
  for (let i = 0; i < n; i++) {
    const p0 = poly[i], p1 = poly[(i + 1) % n];
    for (let t = 0; t <= 1.001; t += 0.25) { const m = mix(p0, p1, t), h = H(m[0], m[1]); if (Number.isFinite(h)) { yMin = Math.min(yMin, h); y0 = Math.max(y0, h); } }
  }
  if (!Number.isFinite(y0)) return;
  // Hütten stehen mittig im Platz und etwas schief, Fassaden bündig an der Gasse
  const m = mix(a, q, 0.5), fw = FRONT_WALL[kind] ?? 0;
  const cx = hut ? l.x : m[0] - nx * fw * s, cz = hut ? l.z : m[1] - nz * fw * s;
  const yaw = Math.atan2(nx, nz) + (turn ? Math.PI / 2 : 0) + (hut ? (rnd() - 0.5) * 0.22 : 0);
  const y = hut ? yMin + (y0 - yMin) * 0.35 : y0 + 0.04;
  c.models?.push({ kind, x: cx, y, z: cz, yaw, s });
  // Sockel aus Bruchstein (deckt Hang und Kante; nichts schwebt)
  B.tint([0.5, 0.47, 0.42]);
  // Sockel und Kollision im Rahmen der Gasse (Breite entlang der Gasse, Tiefe in den Platz), unabhängig von der Modell-Drehung
  const fy = yaw - (turn ? Math.PI / 2 : 0);
  B.box('stein', cx, yMin - 1.6, cz, W * s * (hut ? 0.82 : 0.9), y - yMin + 1.62, D * s * (hut ? 0.74 : 0.86), fy, 1);
  const hw = (W * s) / 2 - (hut ? 0.55 : 0.4), hd = (D * s) / 2 - (hut ? 0.5 : 0.35);
  sink.blockers.push({ x: sink.ox + cx, z: sink.oz + cz, r: Math.hypot(hw, hd), hw, hd, yaw: fy, camTop: y + Hm * s } as Blocker);
}

export function* ankerCitySteps(c: CityCtx): Generator<void, void> {
  const swap = modelLots(c.lots);
  for (const l of c.lots) {
    const mk = c.models ? swap.get(l.id) : undefined;
    if (mk) modelHouse(c, l, mk);
    else if (l.kind === 'huette') hut(c, l);
    else if (STYLES[l.kind]) building(c, l);
    yield;
  }
}
