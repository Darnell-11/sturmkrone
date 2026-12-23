// Ankerglück 4.9.6e: Havanna-Stadt als reine Außen-Architektur.
//
// Jeder Bauplatz (Grundriss-Vieleck aus `layout.json`: Fassadenkette, dann Hofkette rückwärts) wird zu einem Haus mit tiefem Bruchstein-Sockel
// (bis 1,8 m unter den tiefsten Geländepunkt: am Hang schwebt nichts), Wänden mit echten Öffnungen (Laibung, zurückgesetzte Scheibe), Gesimsen,
// Sattel- oder Flachdach mit Überstand bzw. Brüstung. Alles Wiederholte kommt aus fünf instanzierten Modulen: Fenster mit 3D-Läden, Balkon,
// Arkaden-Joch, Portal, Schornstein (`cityModules`). Farben: Havanna-Palette als Eckpunkt- bzw. Instanzfarbe über die Poly-Haven-Sätze.
import { Color, MeshBasicMaterial, type Material, Vector3 } from 'three';
import { pointInPoly } from '../../data/ankerIsland';
import { harborMaterial, toon, type HarborLook, type RealSurface } from '../../render/toon';
import type { Blocker } from '../islandGround';
import { addAnkerFloor } from './ankerField';
import { Batch, Modules, rgb, seededOf, type ModulePart, type RGB, type V3 } from './ankerGeo';
import type { AnkerLayout, AnkerSink } from './ankerTown';
import { HARBOR_DIMS, type HarborAsset } from '../harbor496d';
import type { PropPlace } from './ankerHeroes';

type P = readonly [number, number];
type LotL = AnkerLayout['lots'][number];

/**
 * 4.9.6e-1b: verwitterter, wärmerer Putz – jede Farbe zu einem warmen Umbra gezogen und etwas dunkler (sonnengebleichter, salzverkrusteter Kalk).
 * 4.9.6e-1c: weniger Ausbleichen (10 % statt 16 %), dafür die sattere, gealterte Havanna-Palette unten
 */
const UMBRA = rgb('#9C8262');
function aged(c: RGB): RGB {
  const k = 0.1, d = 0.95;
  return [(c[0] * (1 - k) + UMBRA[0] * k) * d * 1.02, (c[1] * (1 - k) + UMBRA[1] * k) * d, (c[2] * (1 - k) + UMBRA[2] * k) * d * 0.95];
}
/**
 * Havanna-Palette (Putz), 4.9.6e-1c vertieft: warmes Terrakotta, tiefer Sonnen-Ocker, gealterter Korallenkalk, gedämpftes Kolonialblau, Olivgrün,
 * dazu Altrosa, Senfgelb, Meergrün, Ziegelrot und Sandstein – statt ausgewaschener Pastellblöcke
 */
export const HAVANNA = ['#C8873F', '#B5603E', '#D8C6A2', '#B97A66', '#5E86A0', '#D2A447', '#7F8A4E', '#C9715A', '#6D9884', '#A55A43', '#CDB48A'].map((h) => aged(rgb(h)));
const KALK = ['#DCCFB0', '#E2D6BC', '#D6C7A4', '#D8BE92'].map((h) => aged(rgb(h)));
/** Läden, Türen, Balkone */
const HOLZ_FARBEN = ['#3F6E5C', '#2F5F80', '#6E4C30', '#8C322C', '#D6D0BE', '#2E4A3C', '#4A6E8A', '#7A5A3A'].map((h) => rgb(h, 1.9));
const HUETTEN = ['#9A7E60', '#86705A', '#A88E6C', '#7C6A58', '#B09878'].map((h) => rgb(h, 1.35));
/** Dachziegel und Platten bringen ihre Farbe aus der Textur mit: nur Helligkeit und ein Hauch Wärme je Haus */
const ZIEGEL: RGB[] = [[0.46, 0.31, 0.25], [0.42, 0.29, 0.25], [0.5, 0.33, 0.25], [0.44, 0.33, 0.28], [0.38, 0.28, 0.25]];

export interface CityMats { [k: string]: Material }

/**
 * 4.9.6e-1c – Feinschliff je Oberfläche (eigene Kopien, `harborMaterial`): matte Flächen nehmen nur 0,35 – 0,5 des Himmelslichts (kein
 * Kalkschleier), Putz blättert zum Sockel hin ab (Bruchstein-Satz schimmert durch), Mauerfüße sind bis 1,3 m feucht verschmutzt
 */
export const CITY_LOOK: Record<string, HarborLook> = {
  putz: { env: 0.42, peel: 0.62, grime: 0.85, sat: 1.3 },
  stein: { env: 0.45, grime: 0.7 },
  koralle: { env: 0.45, grime: 0.6 },
  // 4.9.6e-1d: negativer `peel` = Farb- und Altersspiel je Dach (Zweig `uSkHv.y < 0` im Hafen-Shader)
  ziegel: { env: 0.45, peel: -1 }, terrakotta: { env: 0.45, peel: -1 }, schiefer: { env: 0.5, peel: -0.5 },
  holz: { env: 0.4, grime: 0.45 },
};

/** Materialien der Stadt: je Oberfläche EIN Material (Farbe je Haus über Eckpunkt-/Instanzfarbe); `peel` = Bruchstein-Satz für den Putz;
 *  `bounce` (6.0, Inseln): im Schatten sehen die Mauern besonnten Boden statt nur blauen Himmel – Ankerglück bleibt, wie es ist */
export function cityMats(peel?: RealSurface, bounce = false): CityMats {
  const hv = (k: string, m: Material) => harborMaterial(m, { ...CITY_LOOK[k], ...(bounce ? { grime: CITY_LOOK[k]?.grime ? 1 + CITY_LOOK[k].grime! : -0.45 } : {}), ...(k === 'putz' && peel ? { peelTex: peel.color, peelGain: peel.gain, peelSize: peel.size } : { peel: Math.min(0, CITY_LOOK[k]?.peel ?? 0) }) });
  return {
    putz: hv('putz', toon({ color: '#ffffff', detail: 'plaster', vertexColors: true })),
    stein: hv('stein', toon({ color: '#ffffff', detail: 'stone', vertexColors: true })),
    koralle: hv('koralle', toon({ color: '#ffffff', detail: 'stone', vertexColors: true, realKind: 'koralle' })),
    ziegel: hv('ziegel', toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'ziegel' })),
    terrakotta: hv('terrakotta', toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'terrakotta' })),
    schiefer: hv('schiefer', toon({ color: '#ffffff', detail: 'tile', vertexColors: true, realKind: 'schiefer' })),
    holz: hv('holz', toon({ color: '#ffffff', vertexColors: true, realKind: 'balken' })),
    // 4.9.6e-1c: Markisen-Tuch, Blumen und Blätter (Farbe aus der Geometrie bzw. Instanz; gleiches Programm wie die übrigen Module)
    tuch: harborMaterial(toon({ color: '#ffffff', vertexColors: true, roughness: 0.92 }), { env: 0.5 }),
    glas: toon({ color: '#18222B', metalness: 0.2, roughness: 0.25 }),
    // 4.9.8a-Hotfix: erleuchtete Fenster in warmem Bernstein (vorher 1/0,69/0,27 über der Bloom-Schwelle: blass gelb-weiße Scheiben)
    licht: new MeshBasicMaterial({ color: new Color(2.3, 1.05, 0.3) }),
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
  // 2 · Balkon: Fenstertür 1,1 × 2,4 m, Platte auf Konsolen, Holzgeländer mit Stäben, hohe Läden (zweimal: „balkonb“ trägt Blumen und Tuch)
  const balcony = (k: Batch) => {
  k.box('stein', 0, -0.14, 0.5, 2.3, 0.14, 1.0);
  // 4.9.6e-1c: schräge Stützkonsolen (Stein) unter der Platte statt kurzer Klötze
  for (const x of [-0.92, 0.92]) {
    k.box('stein', x, -0.62, 0.11, 0.16, 0.5, 0.22, 0, 2);
    k.box('stein', x, -0.66, 0.06, 0.12, 0.13, 1.02, 0, 0, -0.86);
  }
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
  };
  const k = new Batch(), k2 = new Batch();
  balcony(k); balcony(k2);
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
  // 4.9.6e-1c: Rundbogen über dem Sturz (Keilsteine) mit dunklem Oberlicht und Sprossenfächer – der Eingang liest sich als Kolonial-Bogen
  const pa = new Batch();
  {
    const cy = 3.04, r0 = 0.62, r1 = 0.86, N = 9;
    for (let i = 0; i < N; i++) {
      const t0 = Math.PI * (i / N), t1 = Math.PI * ((i + 1) / N), tm = (t0 + t1) / 2;
      const P = (t: number, r: number, z: number): V3 => [Math.cos(t) * r, cy + Math.sin(t) * r, z];
      p.quad('stein', P(t0, r0, 0.12), P(t1, r0, 0.12), P(t1, r1, 0.12), P(t0, r1, 0.12), 0, 0, 1);
      p.quad('stein', P(t0, r1, 0.12), P(t1, r1, 0.12), P(t1, r1, 0.0), P(t0, r1, 0.0), Math.cos(tm), Math.sin(tm), 0);
      p.quad('stein', P(t0, r0, 0.12), P(t1, r0, 0.12), P(t1, r0, 0.0), P(t0, r0, 0.0), -Math.cos(tm), -Math.sin(tm), 0);
      pa.tint([0.05, 0.06, 0.07]);
      pa.tri('tuch', [0, cy, 0.02], P(t1, r0, 0.02), P(t0, r0, 0.02), 0, 0, 1);
    }
    p.box('stein', 0, cy + r0 - 0.02, 0.06, 0.2, r1 - r0 + 0.1, 0.16);
    for (const t of [Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) p.box('holz', Math.cos(t) * 0.3, cy + Math.sin(t) * 0.3 - 0.3, 0.04, 0.035, 0.62, 0.03, 0, 0, 0);
  }
  // 4.9.6e-1c · Blumenkästen und Tuch über dem Geländer (Variante „balkonb“), Farben aus der Geometrie
  const fl = new Batch();
  for (const s0 of [-1, 1]) {
    fl.tint(rgb('#A0583A', 1.4)); fl.box('tuch', s0 * 0.62, 0.98, 1.06, 0.78, 0.2, 0.2);
    for (let j = 0; j < 5; j++) {
      const x = s0 * 0.62 + (j - 2) * 0.15;
      fl.tint(rgb(j % 2 ? '#4E6B2E' : '#5D7A34', 1.3)); fl.box('tuch', x, 1.15, 1.06 + ((j % 3) - 1) * 0.04, 0.2, 0.22 + (j % 2) * 0.08, 0.18, j * 0.7);
      fl.tint(rgb(['#C8334A', '#E6D2C8', '#D45A8A', '#E8A33A'][(j + (s0 > 0 ? 1 : 0)) % 4], 1.25)); fl.box('tuch', x + 0.03, 1.33 + (j % 2) * 0.08, 1.08, 0.11, 0.09, 0.11, j);
    }
  }
  // ein Tuch hängt über dem Geländer (gefaltet, leicht schräg)
  fl.tint(rgb('#B8A47E', 1.25)); fl.quad('tuch', [-0.2, 1.0, 1.03], [0.35, 1.0, 1.03], [0.4, 0.35, 1.07], [-0.24, 0.42, 1.07], 0, 0, 1);
  fl.quad('tuch', [-0.2, 1.0, 0.95], [0.35, 1.0, 0.95], [0.35, 0.62, 0.92], [-0.2, 0.66, 0.92], 0, 0, -1);
  // 4.9.6e-1c · Sparren unter der Traufe: Ursprung = Wandkrone (Traufe), +z nach außen, Oberkante folgt der Traufuntersicht (Neigung 0,46)
  const sp = new Batch(), ph = Math.atan(0.46);
  sp.box('holz', 0, -0.05 - 0.12 * Math.cos(ph) - 0.2 * 0.46, 0.2 - 0.12 * Math.sin(ph), 0.1, 0.12, 0.95, 0, 0, ph);
  // 4.9.6e-1c · Eckquader (Einheitswürfel, Mitte unten), Markise (gestreiftes Tuch auf zwei Eisenarmen)
  const qd = new Batch();
  qd.box('stein', 0, 0, 0, 1, 1, 1, 0, 1);
  const mk = new Batch(), mkm = new Batch();
  {
    const N = 7, w = 1.5, out = 1.05, drop = 0.48;
    for (let i = 0; i < N; i++) {
      const x0 = -w / 2 + (i * w) / N, x1 = x0 + w / N;
      mk.tint(i % 2 ? [0.95, 0.92, 0.86] : [1, 1, 1]);
      mk.quad('tuch', [x0, 0, 0.02], [x1, 0, 0.02], [x1, -drop, out], [x0, -drop, out], 0, 0.9, 0.42);
      mk.quad('tuch', [x0, 0, 0.0], [x1, 0, 0.0], [x1, -drop, out - 0.02], [x0, -drop, out - 0.02], 0, -0.9, -0.42);
      // Volant mit Bogenkante
      mk.quad('tuch', [x0, -drop, out], [x1, -drop, out], [x1, -drop - 0.2, out + 0.01], [x0, -drop - 0.26, out + 0.01], 0, 0, 1);
      mk.quad('tuch', [x0, -drop, out - 0.015], [x1, -drop, out - 0.015], [x1, -drop - 0.2, out - 0.005], [x0, -drop - 0.26, out - 0.005], 0, 0, -1);
    }
    mkm.tint([0.16, 0.15, 0.15]);
    for (const sx of [-1, 1]) mkm.box('stein', sx * 0.7, -drop * 0.5 - 0.02, out * 0.5, 0.035, 0.035, Math.hypot(out, drop) + 0.04, 0, 0, Math.atan2(drop, out) - Math.PI / 2 + Math.PI / 2);
  }
  // 5 · Schornstein
  const c = new Batch();
  c.box('stein', 0, -0.6, 0, 0.7, 2.1, 0.7, 0, 1 | 2);
  c.box('stein', 0, 1.5, 0, 0.92, 0.13, 0.92);
  c.box('stein', 0, 1.63, 0, 0.42, 0.3, 0.42, 0, 1);
  return {
    fenster: [part(f, 'stein', false), part(f, 'holz')],
    balkon: [part(k, 'stein'), part(k, 'holz')],
    arkade: [part(a, 'stein')],
    portal: [part(p, 'stein', false), part(p, 'holz', false), { geo: pa.geo('tuch')!, mat: m.tuch, tint: 0, cast: false }],
    balkonb: [part(k2, 'stein'), part(k2, 'holz'), { geo: fl.geo('tuch')!, mat: m.tuch, tint: 0 }],
    sparren: [part(sp, 'holz')],
    quader: [part(qd, 'stein')],
    markise: [{ geo: mk.geo('tuch')!, mat: m.tuch, tint: 1 }, { geo: mkm.geo('stein')!, mat: m.koralle, tint: 0, cast: false }],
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

/** 4.9.8a-Hotfix: Anschluss eines Bands an seinen Enden (Gehrung an Außenecken, Fase bei spitzen Ecken) */
export interface BandJoin {
  /** Außenkante am Anfang um s0 entlang der Kante verschoben (negativ = über den Anfang hinaus), am Ende um s1 (positiv = über das Ende hinaus) */
  s0?: number; s1?: number;
  /** Ende stößt an ein Nachbarband gleicher Höhe (keine Stirnfläche nötig) */
  join0?: boolean; join1?: boolean;
  /** spitze Ecke: Fase vom eigenen Außenpunkt am Ende bis zu diesem Außenpunkt des Nachbarbands */
  bevel?: P | null;
}

/**
 * Vorspringendes Band (Gesims, Sockelkante) entlang a → b: Stirn, Ober- und Unterseite. 4.9.8a-Hotfix: an Außenecken auf Gehrung
 * (`cornerJoin`: beide Bänder enden an derselben Linie von der Hausecke zum gemeinsamen Außenpunkt), an freien Enden mit Stirnfläche –
 * vorher endeten die Bänder rechtwinklig an der Hausecke, und an jeder Außenecke klaffte ein senkrechter Spalt von 10 – 16 cm
 */
export function band(B: Batch, mat: string, a: P, b: P, nx: number, nz: number, yA: number, yB: number, out: number, j?: BandJoin): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ex = (b[0] - a[0]) / L, ez = (b[1] - a[1]) / L;
  const s0 = j?.s0 ?? 0, s1 = j?.s1 ?? 0;
  const A0: P = [a[0] + ex * s0 + nx * out, a[1] + ez * s0 + nz * out], A1: P = [b[0] + ex * s1 + nx * out, b[1] + ez * s1 + nz * out];
  const v = (q: P, y: number): V3 => [q[0], y, q[1]];
  B.quad(mat, v(A0, yA), v(A1, yA), v(A1, yB), v(A0, yB), nx, 0, nz);
  B.quad(mat, v(a, yB), v(b, yB), v(A1, yB), v(A0, yB), 0, 1, 0);
  B.quad(mat, v(a, yA), v(b, yA), v(A1, yA), v(A0, yA), 0, -1, 0);
  if (!j?.join0) B.quad(mat, v(a, yA), v(A0, yA), v(A0, yB), v(a, yB), -ex, 0, -ez);
  if (!j?.join1) B.quad(mat, v(A1, yA), v(b, yA), v(b, yB), v(A1, yB), ex, 0, ez);
  const P2 = j?.bevel;
  if (P2) {
    const fx = A1[0] + P2[0] - 2 * b[0], fz = A1[1] + P2[1] - 2 * b[1];
    B.quad(mat, v(A1, yA), v(P2, yA), v(P2, yB), v(A1, yB), fx, 0, fz);
    B.tri(mat, v(b, yB), v(A1, yB), v(P2, yB), 0, 1, 0);
    B.tri(mat, v(b, yA), v(A1, yA), v(P2, yA), 0, -1, 0);
  }
}

/**
 * 4.9.8a-Hotfix: Gehrung zweier Bänder an der Ecke q zwischen Kante A (Richtung e, Außennormale n, Vorsprung oa) und der folgenden Kante B
 * (Außennormale m, Vorsprung ob). `tA` verlängert A über q hinaus, `tB` B rückwärts über q hinaus, bis sich beide Stirnflächen im
 * gemeinsamen Außenpunkt treffen. Spitze Ecken (Gehrung länger als 2,5 × Vorsprung) enden früher und schließen mit einer Fase (`bevel`).
 * `null` an Innenecken und fast geraden Stößen (dort überlappen die Bänder bzw. stoßen bündig)
 */
export function cornerJoin(ex: number, ez: number, nx: number, nz: number, mx: number, mz: number, oa: number, ob: number): { tA: number; tB: number; bevel: boolean } | null {
  const em = ex * mx + ez * mz;
  if (em < 0.05) return null;
  const nm = nx * mx + nz * mz, lim = 2.5 * Math.max(oa, ob);
  let tA = (ob - oa * nm) / em, tB = (oa - ob * nm) / em;
  const bevel = tA > lim || tB > lim;
  if (bevel) { tA = Math.min(tA, lim); tB = Math.min(tB, lim); }
  return { tA, tB, bevel };
}

/** 4.9.8a-Hotfix: Anschlüsse eines Bands an Kante i eines Rings (Nachbarkanten über `has`, Vorsprung je Kante über `outOf`) */
export function ringJoin(E: readonly { a: P; q: P; ex: number; ez: number; nx: number; nz: number; L: number }[], i: number, outOf: (k: number) => number, has: (k: number) => boolean, same: (k: number) => boolean = () => true): BandJoin {
  const n = E.length, h = (i + n - 1) % n, k = (i + 1) % n, A = E[i], o = outOf(i), J: BandJoin = {};
  if (E[h].L >= 0.4 && has(h)) {
    const H = E[h], c = cornerJoin(H.ex, H.ez, H.nx, H.nz, A.nx, A.nz, outOf(h), o);
    if (c) { J.s0 = -c.tB; J.join0 = same(h); }
  }
  if (E[k].L >= 0.4 && has(k)) {
    const K = E[k], c = cornerJoin(A.ex, A.ez, A.nx, A.nz, K.nx, K.nz, o, outOf(k));
    if (c) {
      J.s1 = c.tA; J.join1 = same(k);
      if (c.bevel) J.bevel = [A.q[0] - K.ex * c.tB + K.nx * outOf(k), A.q[1] - K.ez * c.tB + K.nz * outOf(k)];
    }
  }
  return J;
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

/**
 * 4.9.6e-1c – Tür-Schwelle: liegt die Gasse vor einer Haustür tiefer als die Schwelle (> `DOOR.ok`), entsteht ein begehbares Steinpodest mit
 * Stufen (Steigung ≤ 0,19 m, 0,32 m Auftritt), Steinwangen, ab drei Stufen Holzgeländer und bei hohem Sockel eine Kellerluke daneben. Jede
 * Tür landet in `sink.doors` (Prüfung „0 schwebende Türen“ läuft im Spiel über die echte Laufhöhe).
 */
/** 4.9.6e-1c: Markisentuch (Terrakotta, Ocker, Kalk, Kolonialblau, Oliv, Bordeaux) und Schmiedeeisen */
const AWNING: RGB[] = ['#B5603E', '#C8973F', '#D9CDB0', '#4E7590', '#6F7B45', '#8A3A36'].map((h) => rgb(h, 1.15));
const IRON: RGB = [0.13, 0.12, 0.12];
/** geschweifter Giebel: Mittelteil mit Volutenschwüngen über der Brüstung (Putz, Gesimskante, Front + Rückseite + Deckleiste) */
function curvedGable(B: Batch, m: P, u: P, nx: number, nz: number, yb: number, w: number, col: RGB, frame: RGB): void {
  const N = 16, h = 1.25, prof = (t: number) => {
    // t ∈ [-1, 1]: Schwung (S-Kurve) zum Scheitel, oben flache Kappe
    const x = Math.abs(t);
    if (x > 0.32) { const k = (1 - x) / 0.68; return h * (0.18 + 0.62 * (0.5 - 0.5 * Math.cos(Math.PI * k))); }
    return h * (0.86 + 0.14 * Math.cos((x / 0.32) * Math.PI * 0.5));
  };
  const at = (t: number, dz: number, y: number): V3 => [m[0] + u[0] * t * (w / 2) + nx * dz, y, m[1] + u[1] * t * (w / 2) + nz * dz];
  for (let i = 0; i < N; i++) {
    const t0 = -1 + (2 * i) / N, t1 = -1 + (2 * (i + 1)) / N, y0 = yb + prof(t0), y1 = yb + prof(t1);
    B.tint(col);
    B.quad('putz', at(t0, 0.02, yb), at(t1, 0.02, yb), at(t1, 0.02, y1), at(t0, 0.02, y0), nx, 0, nz);
    B.quad('putz', at(t1, -0.26, yb), at(t0, -0.26, yb), at(t0, -0.26, y0), at(t1, -0.26, y1), -nx, 0, -nz);
    B.tint(frame);
    const dy = y1 - y0, dl = (2 * w) / (2 * N), ln = Math.hypot(dy, dl) || 1;
    B.quad('koralle', at(t0, 0.07, y0 + 0.02), at(t1, 0.07, y1 + 0.02), at(t1, -0.31, y1 + 0.02), at(t0, -0.31, y0 + 0.02), (-u[0] * dy) / ln, dl / ln, (-u[1] * dy) / ln);
  }
  // kleine Nische mit dunklem Rund im Scheitel (Glockenöffnung)
  B.tint([0.1, 0.1, 0.11]);
  const r = 0.22, cy = yb + h * 0.62;
  for (let k = 0; k < 8; k++) {
    const a0 = (k / 8) * Math.PI * 2, a1 = ((k + 1) / 8) * Math.PI * 2;
    B.tri('stein', at(0, 0.03, cy), at((Math.cos(a0) * r * 2) / w, 0.03, cy + Math.sin(a0) * r), at((Math.cos(a1) * r * 2) / w, 0.03, cy + Math.sin(a1) * r), nx, 0, nz);
  }
}

export const DOOR = { ok: 0.22, rise: 0.19, tread: 0.32, landing: 0.75, maxSteps: 16, maxRun: 2.1, sideDepth: 1.15, cellarAbove: 2.2 } as const;
/** Podest und Stufen vor einer Tür bis in die Gasse; `dry` = nur prüfen, ob die Tür so erreichbar wird (nichts bauen). Ergebnis: erreichbar? */
export function doorStairs(c: CityCtx, x: number, z: number, nx: number, nz: number, sill: number, width: number, kind: string, dry = false): boolean {
  const { b: B, H, sink } = c, tx = nz, tz = -nx, yaw = Math.atan2(nx, nz);
  const at = (o: number, u = 0): [number, number] => [x + nx * o + tx * u, z + nz * o + tz * u];
  const gAt = (o: number) => { let g = Infinity; for (const u of [-width / 2, 0, width / 2]) { const [px, pz] = at(o, u), h = H(px, pz); if (Number.isFinite(h)) g = Math.min(g, h); } return Number.isFinite(g) ? g : sill; };
  const gMid = (o: number) => { let g = Infinity; for (const u of [-width / 4, 0, width / 4]) { const [px, pz] = at(o, u), h = H(px, pz); if (Number.isFinite(h)) g = Math.min(g, h); } return Number.isFinite(g) ? g : sill; };
  let n = 0, r = 0;
  const g0 = Math.min(gMid(0.3), gMid(0.6), gMid(DOOR.landing + 0.3));
  if (sill - g0 > DOOR.ok) {
    // Stufen nach außen abschreiten: jede höchstens DOOR.rise tiefer und dem Boden folgend, bis der Boden des nächsten Abschnitts in Stufenreichweite liegt
    const tops: number[] = [];
    let lv = sill, done = false;
    for (let i = 0; i <= DOOR.maxSteps; i++) {
      // Laufhöhe in der Mitte der Treppe (die Blöcke reichen an den Rändern ohnehin bis unter den tiefsten Boden)
      const o0 = DOOR.landing + i * DOOR.tread, lo = Math.min(gMid(o0 + 0.04), gMid(o0 + DOOR.tread * 0.5), gMid(o0 + DOOR.tread + 0.25));
      if (lv - lo <= DOOR.rise) { done = true; break; }
      lv = Math.max(lv - DOOR.rise, lo + 0.02); tops.push(lv);
    }
    n = tops.length;
    const yEnd = n ? tops[n - 1] : sill;
    r = n ? (sill - yEnd) / n : 0;
    // längere Treppen versperrten die Gasse: dann eine Wangentreppe an der Fassade entlang (Podest vor der Tür, Lauf seitlich)
    if (!done || DOOR.landing + n * DOOR.tread > DOOR.maxRun) {
      const k = sideStairs(c, x, z, nx, nz, sill, width, dry);
      if (k) { if (!dry) sink.doors?.push({ x, z, y: sill, nx, nz, steps: k.n, rise: k.r, kind: kind + ':seite', side: k.sd, run: k.run }); return true; }
    }
    if (dry) return done;
    const wd = width + 0.3, stone: RGB = STAIR_STONE;
    // 4.9.8a-Hotfix: Grundriss (Podest, Stufen, Wangen) für den Abstand der Stützmauern
    { const e = DOOR.landing + n * DOOR.tread, w2 = wd / 2 + 0.26; (sink.stairFeet ??= []).push({ poly: [at(-0.12, -w2), at(-0.12, w2), at(e, w2), at(e, -w2)], kind: 'tuer', rail: n >= 3 }); }
    const box = (o0: number, o1: number, top: number, w: number, u = 0, mat = 'stein') => {
      const [cx, cz] = at((o0 + o1) / 2, u), bot = Math.min(gAt(o0), gAt(o1)) - 0.4;
      B.box(mat, cx, bot, cz, w, top - bot, o1 - o0, yaw);
    };
    // Podest vor der Tür, dann die Stufen nach außen
    B.tint(stone, 1.05);
    box(-0.12, DOOR.landing, sill, wd);
    const quad = (o0: number, o1: number): [number, number][] => [at(o0, -wd / 2), at(o0, wd / 2), at(o1, wd / 2), at(o1, -wd / 2)];
    addAnkerFloor(quad(-0.12, DOOR.landing), sill);
    // Wangen sind begehbar (niedrige Mauer): ihre Oberkante ist Laufboden, sonst sänke man beim Daraufsteigen ein
    const cheek = (o0: number, o1: number, u: number, top: number) => { box(o0, o1, top, 0.24, u); addAnkerFloor([at(o0, u - 0.12), at(o0, u + 0.12), at(o1, u + 0.12), at(o1, u - 0.12)], top); };
    for (let i = 1; i <= n; i++) {
      const o0 = DOOR.landing + (i - 1) * DOOR.tread, o1 = o0 + DOOR.tread, top = tops[i - 1];
      B.tint(stone, 0.98 + (i % 2) * 0.05);
      box(o0, o1, top, wd);
      addAnkerFloor(quad(o0, o1), top);
    }
    // Steinwangen (je Stufe ein Block, 0,25 m über dem Tritt) und ihre Hindernisse
    const end = DOOR.landing + n * DOOR.tread;
    B.tint(stone, 0.9);
    for (const sd of [-1, 1]) {
      cheek(-0.12, DOOR.landing, sd * (wd / 2 + 0.12), sill + 0.28);
      for (let i = 1; i <= n; i++) { const o0 = DOOR.landing + (i - 1) * DOOR.tread; cheek(o0, o0 + DOOR.tread, sd * (wd / 2 + 0.12), tops[i - 1] + 0.28); }
      const [bx, bz] = at(end / 2, sd * (wd / 2 + 0.12));
      sink.blockers.push({ x: sink.ox + bx, z: sink.oz + bz, r: end / 2 + 0.15, hw: 0.14, hd: end / 2, yaw: Math.atan2(-tz, tx), low: 0.62 } as Blocker);
    }
    // Holzgeländer auf den Wangen ab drei Stufen
    if (n >= 3) {
      B.tint(rgb('#5A4030', 1.6));
      for (const sd of [-1, 1]) {
        const u = sd * (wd / 2 + 0.12);
        for (const [o, y] of [[0.3, sill + 0.28], [end - 0.15, yEnd + 0.28]] as const) { const [px, pz] = at(o, u); B.box('holz', px, y, pz, 0.08, 0.9, 0.08, yaw); }
        const [p0x, p0z] = at(0.3, u), [p1x, p1z] = at(end - 0.15, u), y0r = sill + 1.15, y1r = yEnd + 1.15;
        const L = Math.hypot(p1x - p0x, p1z - p0z), pitch = Math.atan2(y0r - y1r, L);
        B.box('holz', (p0x + p1x) / 2, (y0r + y1r) / 2 - 0.04, (p0z + p1z) / 2, 0.07, 0.07, Math.hypot(L, y0r - y1r), yaw, 0, pitch);
      }
    }
    // Kellerluke im Sockel neben dem Podest
    if (sill - g0 > 0.6) {
      const [kx, kz] = at(0.13, wd / 2 + 1.0), gk = H(kx, kz);
      if (Number.isFinite(gk) && sill - gk > 0.55) {
        B.tint(rgb('#4A3626', 1.5));
        B.box('holz', kx, gk + 0.06, kz, 0.95, Math.min(0.62, sill - gk - 0.1), 0.06, yaw);
        B.tint([0.2, 0.2, 0.21]);
        B.box('stein', kx, gk + 0.06 + Math.min(0.62, sill - gk - 0.1) * 0.5, kz + nz * 0.04, 0.5, 0.04, 0.04, yaw);
      }
    }
  }
  if (!dry) sink.doors?.push({ x, z, y: sill, nx, nz, steps: n, rise: r, kind });
  return true;
}

const STAIR_STONE: RGB = [0.4, 0.38, 0.34];
/** Wangentreppe parallel zur Fassade: Podest vor der Tür, Lauf zur Seite mit dem höheren Gassenboden, Geländer an der Außenkante */
function sideStairs(c: CityCtx, x: number, z: number, nx: number, nz: number, sill: number, width: number, dry = false): { n: number; r: number; sd: number; run: number } | null {
  const { b: B, H, sink } = c, tx = nz, tz = -nx, yaw = Math.atan2(nx, nz), wd = width + 0.3, D = DOOR.sideDepth, T = DOOR.tread, R = DOOR.rise;
  const at = (o: number, u: number): [number, number] => [x + nx * o + tx * u, z + nz * o + tz * u];
  // Boden über einem Abschnitt der Laufbahn (min und max über Tiefe und Länge)
  const seg = (sd: number, u0: number, u1: number): [number, number] => {
    let lo = Infinity, hi = -Infinity;
    for (const o of [0.3, 0.65, D - 0.05]) for (const k of [0, 0.5, 1]) { const [px, pz] = at(o, sd * (u0 + (u1 - u0) * k)), h = H(px, pz); if (Number.isFinite(h)) { lo = Math.min(lo, h); hi = Math.max(hi, h); } }
    return Number.isFinite(lo) ? [lo, hi] : [sill, sill];
  };
  const gU = (u: number) => { let g = Infinity; for (const o of [0.3, 0.65, D - 0.05]) { const [px, pz] = at(o, u), h = H(px, pz); if (Number.isFinite(h)) g = Math.min(g, h); } return Number.isFinite(g) ? g : sill; };
  const blocked = (sd: number, u: number) => { const [px, pz] = at(D / 2, sd * u); return c.lots.some((o) => pointInPoly(o.poly, px, pz)); };
  // Laufbahn seitlich abschreiten: Stufen gehen höchstens R tiefer und folgen dem Boden; fertig, sobald der Boden des nächsten Abschnitts in Stufenreichweite liegt.
  // flat = Terrasse auf Schwellenhöhe (Gasse steigt seitlich bis zur Schwelle)
  const march = (sd: number, flat: boolean): number[] | null => {
    const tops: number[] = []; let L = sill;
    for (let i = 0; i <= DOOR.maxSteps; i++) {
      const u0 = wd / 2 + i * T, [lo, hi] = seg(sd, u0 + 0.04, u0 + T + 0.25);
      if (blocked(sd, u0 + T * 0.5)) return null;
      if (L - lo <= R && hi - L <= R) return tops;
      if (hi - L > R) return null;
      L = flat ? sill : Math.max(L - R, lo + 0.02); tops.push(L);
    }
    return null;
  };
  let best: { sd: number; tops: number[] } | null = null;
  for (const flat of [false, true]) for (const sd of [1, -1]) { const t = march(sd, flat); if (t && (!best || t.length < best.tops.length)) best = { sd, tops: t }; }
  if (!best) return null;
  const { sd, tops } = best, n = tops.length;
  if (dry) return { n, r: 0, sd, run: wd / 2 + n * T };
  // 4.9.8a-Hotfix: Grundriss (Podest, Lauf, Außenwange mit Geländer) für den Abstand der Stützmauern
  {
    const ua = -sd * (wd / 2 + 0.22), ub = sd * (wd / 2 + n * T), u0 = Math.min(ua, ub), u1 = Math.max(ua, ub);
    (sink.stairFeet ??= []).push({ poly: [at(-0.12, u0), at(-0.12, u1), at(D + 0.3, u1), at(D + 0.3, u0)], kind: 'seite', rail: n >= 3 });
  }
  const box = (u0: number, u1: number, o0: number, o1: number, top: number) => {
    const [cx, cz] = at((o0 + o1) / 2, (u0 + u1) / 2), bot = Math.min(gU(u0), gU(u1), top) - 0.4;
    B.box('stein', cx, bot, cz, Math.abs(u1 - u0), top - bot, o1 - o0, yaw);
  };
  const quad = (u0: number, u1: number, o0: number, o1: number): [number, number][] => [at(o0, u0), at(o0, u1), at(o1, u1), at(o1, u0)];
  B.tint(STAIR_STONE, 1.05);
  box(-wd / 2, wd / 2, -0.12, D, sill);
  addAnkerFloor(quad(-wd / 2, wd / 2, -0.12, D), sill);
  for (let i = 1; i <= n; i++) {
    const u0 = sd * (wd / 2 + (i - 1) * T), u1 = sd * (wd / 2 + i * T), top = tops[i - 1];
    B.tint(STAIR_STONE, 0.96 + (i % 2) * 0.06);
    box(Math.min(u0, u1), Math.max(u0, u1), -0.12, D, top);
    addAnkerFloor(quad(Math.min(u0, u1), Math.max(u0, u1), -0.12, D), top);
  }
  // Außenwange (Stein) vom Podest bis zum Fuß, Holzgeländer ab drei Stufen
  const uEnd = sd * (wd / 2 + n * T), uStart = -sd * wd / 2, Lw = Math.abs(uEnd - uStart), yEnd = n ? tops[n - 1] : sill;
  B.tint(STAIR_STONE, 0.86);
  for (let i = 0; i <= n; i++) {
    const u0 = i === 0 ? uStart : sd * (wd / 2 + (i - 1) * T), u1 = i === 0 ? sd * wd / 2 : sd * (wd / 2 + i * T);
    const ct = (i === 0 ? sill : tops[i - 1]) + 0.26;
    box(Math.min(u0, u1), Math.max(u0, u1), D, D + 0.22, ct);
    addAnkerFloor(quad(Math.min(u0, u1), Math.max(u0, u1), D, D + 0.22), ct);
  }
  {
    const e0 = Math.min(uStart, uStart - sd * 0.22), e1 = Math.max(uStart, uStart - sd * 0.22);
    box(e0, e1, -0.12, D + 0.22, sill + 0.26);
    addAnkerFloor(quad(e0, e1, -0.12, D + 0.22), sill + 0.26);
  }
  if (n >= 3 && sill - yEnd > 0.4) {
    B.tint(rgb('#4A3626', 1.5));
    const post = (u: number, y: number) => { const [px, pz] = at(D + 0.11, u); B.box('holz', px, y, pz, 0.08, 0.95, 0.08, yaw); };
    post(uStart + sd * 0.1, sill + 0.26); post(sd * wd / 2, sill + 0.26); post(uEnd - sd * 0.12, yEnd + 0.26);
    const [p0x, p0z] = at(D + 0.11, sd * wd / 2), [p1x, p1z] = at(D + 0.11, uEnd - sd * 0.12), y0r = sill + 1.18, y1r = yEnd + 1.18;
    const Lr = Math.hypot(p1x - p0x, p1z - p0z), ya = Math.atan2(-(p1z - p0z), p1x - p0x);
    B.box('holz', (p0x + p1x) / 2, (y0r + y1r) / 2 - 0.035, (p0z + p1z) / 2, 0.07, 0.07, Math.hypot(Lr, y0r - y1r), Math.atan2(p1x - p0x, p1z - p0z), 0, Math.atan2(y0r - y1r, Lr));
    const [q0x, q0z] = at(D + 0.11, uStart + sd * 0.1);
    B.box('holz', (q0x + p0x) / 2, y0r - 0.035, (q0z + p0z) / 2, Math.hypot(p0x - q0x, p0z - q0z), 0.07, 0.07, ya);
  }
  const [bx, bz] = at(D + 0.11, (uStart + uEnd) / 2);
  sink.blockers.push({ x: sink.ox + bx, z: sink.oz + bz, r: Lw / 2 + 0.2, hw: Lw / 2, hd: 0.13, yaw: Math.atan2(-tz, tx), low: 0.62 } as Blocker);
  return { n, r: n ? (sill - yEnd) / n : 0, sd, run: wd / 2 + n * T };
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
  // 4.9.8a-Hotfix: Art jeder Kante vorab (Nachbarkante für die Eckverlängerung von Sockel und Gesimsen)
  const edgeOf = (i: number) => {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg), L = len(a, q);
    const street = i < ns - 1, court = i >= ns && i < n - 1, side = !street && !court;
    const open = side ? free(a, q, nx, nz) : true;
    return { a, q, nx, nz, L, ex: (q[0] - a[0]) / (L || 1), ez: (q[1] - a[1]) / (L || 1), street, court, side, open, arc: !!((street && st.arcS) || (court && st.arcC)), cornice: !side || open };
  };
  const E = Array.from({ length: n }, (_, i) => edgeOf(i));
  const plOut = (j: number) => (E[j].arc ? 0.12 : 0.1), cornice = (j: number) => E[j].cornice;
  // 4.9.6e-Fix: Arkaden-Flächen (aus dem Kamera-Körper des Hauses ausgespart)
  const cuts: [number, number][][] = [];
  for (let i = 0; i < n; i++) {
    const { a, q, nx, nz, L, street, court, side, open } = E[i];
    if (L < 0.4) continue;
    const arc = (street && st.arcS) || (court && st.arcC);
    const yaw = Math.atan2(nx, nz);
    // Sockel (Bruchstein, 10 cm vor der Wand, bis 0,55 m über den Boden)
    B.tint(stone, 0.9);
    // 4.9.6e-Fix2: unter einer Arkade so tief wie der Arkadenboden vorsteht (0,12 m) – sonst schwebt man am Bordstein 12 cm über dem Pflaster
    band(B, 'stein', a, q, nx, nz, yMin - 1.8, y0 + (arc ? 0 : 0.55), arc ? 0.12 : 0.1, ringJoin(E, i, plOut, () => true, (k) => E[k].arc === E[i].arc));
    // Erdgeschoss: bei Arkaden 2,4 m zurückgesetzt
    const rec = arc ? Math.min(2.4, l.d * 0.3) : 0;
    const ga: P = rec ? [a[0] - nx * rec, a[1] - nz * rec] : a, gq: P = rec ? [q[0] - nx * rec, q[1] - nz * rec] : q;
    const nb = Math.max(1, Math.round(L / st.bay)), bw = L / nb;
    // 4.9.6e-1c: am Hang wandert die Tür in das Joch mit dem höchsten Gassenboden (Erdgeschoss auf Straßenhöhe statt Riesentreppe)
    let doorBay = street ? Math.floor(nb / 2) : -1;
    if (street && nb > 1) {
      const gAt = (k: number) => { const u = (k + 0.5) * (L / nb), h = H(a[0] + ((q[0] - a[0]) * u) / L + nx * 1.2, a[1] + ((q[1] - a[1]) * u) / L + nz * 1.2); return Number.isFinite(h) ? h : -Infinity; };
      if (y0 - gAt(doorBay) > 0.8) { let best = doorBay; for (let k = 0; k < nb; k++) if (gAt(k) > gAt(best) + 0.05) best = k; doorBay = best; }
    }
    const opens: Opening[] = [];
    const gy = (u: number, o = 0.5) => H(a[0] + ((q[0] - a[0]) * u) / L + nx * o, a[1] + ((q[1] - a[1]) * u) / L + nz * o);
    // 4.9.6e-1c: Tür nur dort, wo sie erreichbar wird – Erdgeschoss-Schwelle, sonst ebenerdig ins Souterrain (Tür im Sockel); geht beides nicht, bleibt das Joch ein Fenster
    const big0 = l.kind === 'lager' ? 1.45 : l.kind === 'palast' ? 1.25 : 1;
    const doorAt = (k: number): number | null => {
      const u = (k + 0.5) * bw, px = a[0] + ((q[0] - a[0]) * u) / L, pz = a[1] + ((q[1] - a[1]) * u) / L;
      if (bw < 1.9 * big0) return null;
      let gd = Infinity, gt = -Infinity;
      for (const o of [0.4, 0.9, 1.4]) for (const w of [-0.6, 0, 0.6]) { const h = gy(u + w, o); if (Number.isFinite(h)) { gd = Math.min(gd, h); if (o < 1) gt = Math.max(gt, h); } }
      if (!(Number.isFinite(gd) && y0 - gd > DOOR.cellarAbove) && doorStairs(c, px, pz, nx, nz, y0, 1.5 * big0, l.kind, true)) return y0;
      const yc = Math.min(y0, gt + 0.03);
      if (Number.isFinite(gt) && y0 - yc > 0.5 && doorStairs(c, px + nx * 0.1, pz + nz * 0.1, nx, nz, yc, 1.5 * big0, l.kind, true)) return yc;
      return null;
    };
    let doorY = y0;
    if (doorBay >= 0 && !rec) {
      const order = [doorBay, ...Array.from({ length: nb }, (_, k) => k).filter((k) => k !== doorBay).sort((i, j) => (gy((j + 0.5) * bw, 1.2) || -1e9) - (gy((i + 0.5) * bw, 1.2) || -1e9))];
      doorBay = -1;
      for (const k of order) { const y = doorAt(k); if (y !== null) { doorBay = k; doorY = y; break; } }
    }
    if (open && (!side || L > 5)) for (let k = 0; k < nb; k++) {
      const u = (k + 0.5) * bw, ground = gy(u);
      if (side && k % 2) continue;
      if (k === doorBay) {
        const big = big0;
        if (bw < 1.9 * big) continue;
        // Souterrain-Tür (im Bruchsteinsockel), wenn doorAt die Erdgeschoss-Schwelle verworfen hat
        const cellar = !rec && doorY < y0 - 0.01, yd = doorY;
        if (!cellar) opens.push({ u0: u - 0.75 * big, u1: u + 0.75 * big, v0: y0, v1: y0 + 2.7 * big, pane: false });
        mod.put('portal', a[0] + ((q[0] - a[0]) * u) / L - nx * rec + (cellar ? nx * 0.1 : 0), yd, a[1] + ((q[1] - a[1]) * u) / L - nz * rec + (cellar ? nz * 0.1 : 0), yaw, big, big, big, wood, frame);
        // hinter einer Arkade liegt die Tür auf dem Arkadenboden (gleiche Höhe); sonst Podest und Stufen bis in die Gasse
        if (!rec) doorStairs(c, a[0] + ((q[0] - a[0]) * u) / L + (cellar ? nx * 0.1 : 0), a[1] + ((q[1] - a[1]) * u) / L + (cellar ? nz * 0.1 : 0), nx, nz, yd, 1.5 * big, l.kind + (cellar ? ':souterrain' : ''));
        else sink.doors?.push({ x: a[0] + ((q[0] - a[0]) * u) / L - nx * rec, z: a[1] + ((q[1] - a[1]) * u) / L - nz * rec, y: y0, nx, nz, steps: 0, rise: 0, kind: l.kind + ':arkade' });
      } else if (!st.sparse && bw >= 1.7 && ground < y0 + 0.5) {
        const sy = st.h0 > 4.2 ? 1.2 : 1.1;
        opens.push({ u0: u - 0.5, u1: u + 0.5, v0: y0 + 1.0, v1: y0 + 1.0 + 1.7 * sy, pane: true });
        mod.put('fenster', a[0] + ((q[0] - a[0]) * u) / L - nx * rec, y0 + 1.0, a[1] + ((q[1] - a[1]) * u) / L - nz * rec, yaw, 1, sy, 1, wood, frame);
        // 4.9.6e-1c: Markisen über Laden-Fenstern an der Gasse (gestreiftes Tuch auf Eisenarmen)
        if (street && !rec && rnd() < 0.34) mod.put('markise', a[0] + ((q[0] - a[0]) * u) / L + nx * 0.04, y0 + 1.0 + 1.7 * sy + 0.32, a[1] + ((q[1] - a[1]) * u) / L + nz * 0.04, yaw, 1, 1, 1, AWNING[Math.floor(rnd() * AWNING.length)], frame);
      }
    }
    B.tint(tintOf(st.ground));
    wall(c, st.ground, ga, gq, nx, nz, y0, y0 + st.h0, opens, rnd);
    // 4.9.6e-Fix2: die Seitenwand neben einer Straßen-Arkade ist im Arkadenbereich nur so dick wie die sichtbare Wand – dahinter liegt der
    // begehbare Arkadengang (der volle 0,8-m-Block stand dort als unsichtbare Wand am Ende der Arkade)
    const recS = side && st.arcS && ns > 1 ? Math.min(2.4, l.d * 0.3) : 0;
    if (recS > 0 && L > recS + 0.3) {
      const atA = i === ns - 1, cut = mix(a, q, atA ? recS / L : 1 - recS / L);
      wallBlocker(sink, a, cut, nx, nz, y1, atA ? 0.22 : 0.8);
      wallBlocker(sink, cut, q, nx, nz, y1, atA ? 0.8 : 0.22);
    } else wallBlocker(sink, ga, gq, nx, nz, y1);
    if (arc) {
      // Arkade: Joche an der Bauflucht, Decke dahinter, Pfeiler als kleine Hindernisse
      const na = Math.max(1, Math.round(L / ARC.W)), aw = L / na;
      for (let k = 0; k < na; k++) {
        const m = mix(a, q, (k + 0.5) / na);
        mod.put('arkade', m[0], y0, m[1], yaw, aw / ARC.W, st.h0 / ARC.H, 1, wood, st.ground === 'putz' ? col : stone);
      }
      // 4.9.6e-Fix2: Endpfeiler benachbarter Arkaden stehen auf derselben Stelle – nur einmal eintragen
      for (let k = 0; k <= na; k++) {
        const m = mix(a, q, k / na), bx = sink.ox + m[0] - nx * 0.28, bz = sink.oz + m[1] - nz * 0.28, nb = sink.blockers.length;
        let dup = false;
        if (k === 0 || k === na) for (let j = Math.max(0, nb - 400); j < nb && !dup; j++) { const o = sink.blockers[j]; dup = o.r === 0.36 && o.hw === undefined && Math.abs(o.x - bx) < 0.05 && Math.abs(o.z - bz) < 0.05; }
        if (!dup) sink.blockers.push({ x: bx, z: bz, r: 0.36 });
      }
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
      cuts.push([[a[0], a[1]], [q[0], q[1]], [gq[0], gq[1]], [ga[0], ga[1]]]);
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
          // 4.9.6e-1c: jeder zweite Balkon mit Schmiedeeisen-Geländer, Blumenkästen und Tuch
          if (rnd() < 0.55) mod.put('balkonb', px, yf + 0.05, pz, yaw, 1, 1, 1, IRON, frame);
          else mod.put('balkon', px, yf + 0.05, pz, yaw, 1, 1, 1, wood, frame);
        } else {
          const sy = l.kind === 'kloster' ? 0.8 : 1;
          ops.push({ u0: u - 0.5, u1: u + 0.5, v0: yf + 0.95, v1: yf + 0.95 + 1.7 * sy, pane: true });
          mod.put('fenster', px, yf + 0.95, pz, yaw, 1, sy, 1, wood, frame);
        }
      }
      B.tint(tintOf(st.wall));
      wall(c, st.wall, a, q, nx, nz, yf, yf + st.hf, ops, rnd);
      // 4.9.6e-1c: kräftigere Geschossgesimse (Platte + Wulst darunter)
      if (!side || open) {
        B.tint(frame); band(B, 'koralle', a, q, nx, nz, yf - 0.06, yf + 0.1, 0.15, ringJoin(E, i, () => 0.15, cornice));
        B.tint(frame, 0.88); band(B, 'koralle', a, q, nx, nz, yf - 0.16, yf - 0.06, 0.08, ringJoin(E, i, () => 0.08, cornice));
      }
    }
    // Traufgesims
    if (!side || open) { B.tint(frame); band(B, 'koralle', a, q, nx, nz, y1 - 0.22, y1, flat ? 0.16 : 0.1, ringJoin(E, i, () => (flat ? 0.16 : 0.1), cornice)); }
    // 4.9.6e-1c: sichtbare Sparrenköpfe unter der tiefen Traufe (Gasse und Hof)
    if (!flat && (street || court)) for (let u = 0.32; u < L - 0.2; u += 0.62) {
      mod.put('sparren', a[0] + ((q[0] - a[0]) * u) / L, y1, a[1] + ((q[1] - a[1]) * u) / L, yaw, 1, 1, 1, rgb('#6A4C34', 1.7), frame);
    }
    // 4.9.6e-1c: geschweifter Kolonialgiebel über der Brüstung (Flachdach, Gassenseite, jedes zweite Haus)
    if (flat && street && L > 5.2 && st.wall === 'putz' && rnd() < 0.55) curvedGable(B, mix(a, q, 0.5), [(q[0] - a[0]) / L, (q[1] - a[1]) / L], nx, nz, y1 + 0.95, Math.min(4.2, L * 0.45), col, frame);
    // 4.9.6e-1c: Eckquader aus Naturstein an freien Gassenecken von Putzhäusern
    if (street && st.wall === 'putz') for (const [cp, dir, ok] of [[a, 1, i === 0], [q, -1, i === ns - 2]] as const) {
      if (!ok) continue;
      const ux = ((q[0] - a[0]) / L) * dir, uz = ((q[1] - a[1]) / L) * dir;
      if (!free(cp, [cp[0] - ux, cp[1] - uz], -ux, -uz)) continue;
      const qyaw = Math.atan2(nx, nz);
      for (let y = y0 + (arc ? st.h0 : 0.55), k = 0; y < y1 - 0.3; y += 0.3, k++) {
        const w = k % 2 ? 0.42 : 0.68;
        mod.put('quader', cp[0] + ux * (w / 2 - 0.05) - nx * 0.25, y, cp[1] + uz * (w / 2 - 0.05) - nz * 0.25, qyaw, w, 0.27, 0.6, wood, [stone[0] * 1.08, stone[1] * 1.06, stone[2] * 1.02]);
      }
    }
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
  // Kamera-Sperre im Inneren – 4.9.6e-Fix: der genaue Grundriss ohne Arkaden statt eines Kastens um die Bauplatz-Mitte (der Kasten ragte bei
  // Arkaden und schiefen Bauplätzen bis zu 6 m über die Wand hinaus in Gassen und Laubengänge: unsichtbare Wand für Figur und Kamera).
  // Nur die Kamera fragt ihn; die Figur stößt an den Wänden an (`wallBlocker` je Kante)
  sink.ceilings.push({ poly: poly.map((p) => [p[0], p[1]] as [number, number]), y0: yMin - 3, y1: y1 + 1.5, cut: cuts.length ? cuts : undefined });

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
      // 6.0 (1.4): Mündung für den Herdrauch (`vfx/hearthSmoke.ts`)
      c.sink.smoke.push(new Vector3(c.sink.ox + p[0], yr - rise * 0.35 + 1.85, c.sink.oz + p[1]));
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
  const HE = Array.from({ length: n }, (_, i) => { const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg), L = len(a, q); return { a, q, nx, nz, L, ex: (q[0] - a[0]) / (L || 1), ez: (q[1] - a[1]) / (L || 1) }; });
  for (let i = 0; i < n; i++) {
    const a = poly[i], q = poly[(i + 1) % n], [nx, nz] = outN(a, q, sg), L = len(a, q), yaw = Math.atan2(nx, nz);
    if (L < 0.4) continue;
    const street = i < ns - 1;
    B.tint([0.86, 0.84, 0.8]);
    // 4.9.8a-Hotfix: an Außenecken auf Gehrung (siehe `cornerJoin`)
    band(B, 'stein', a, q, nx, nz, yMin - 1.8, y0, 0.14, ringJoin(HE, i, () => 0.14, () => true));
    const nb = Math.max(1, Math.round(L / 3.2)), bw = L / nb, ops: Opening[] = [];
    for (let k = 0; k < nb; k++) {
      const u = (k + 0.5) * bw, px = a[0] + ((q[0] - a[0]) * u) / L, pz = a[1] + ((q[1] - a[1]) * u) / L;
      if (street && k === Math.floor(nb / 2)) {
        ops.push({ u0: u - 0.6, u1: u + 0.6, v0: y0, v1: y0 + 2.3, pane: false });
        B.tint(wood, 0.8);
        B.box('holz', px - nx * 0.12, y0, pz - nz * 0.12, 1.2, 2.3, 0.07, yaw);
        doorStairs(c, px + nx * 0.14, pz + nz * 0.14, nx, nz, y0, 1.2, 'huette');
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
      band(B, 'holz', a, q, nx, nz, yf - 0.12, yf + 0.1, 0.1, ringJoin(HE, i, () => 0.1, () => true));
    }
    // Eckpfosten
    B.tint(dark);
    B.box('holz', a[0], yMin - 0.3, a[1], 0.3, y1 - yMin + 0.3, 0.3, yaw, 1 | 2);
    wallBlocker(sink, a, q, nx, nz, y1);
  }
  // Kamera-Sperre im Inneren: genauer Grundriss (4.9.6e-Fix, siehe `building`)
  sink.ceilings.push({ poly: poly.map((p) => [p[0], p[1]] as [number, number]), y0: yMin - 3, y1: y1 + 1.5 });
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
  // 4.9.6e-1c: Tür in der Mitte der Modell-Front (Modell +z); die Hütte steht nie tiefer als der Boden vor ihrer Tür (keine versunkene Schwelle)
  const fx = Math.sin(yaw), fz = Math.cos(yaw), half = (D0 * s) / 2, dx = cx + fx * half, dz = cz + fz * half;
  let gF = -Infinity;
  for (const o of [0.35, 0.8]) for (const w of [-0.5, 0, 0.5]) { const h = H(dx + fx * o + fz * w, dz + fz * o - fx * w); if (Number.isFinite(h)) gF = Math.max(gF, h); }
  const y = hut ? Math.max(yMin + (y0 - yMin) * 0.35, gF + 0.02) : y0 + 0.04;
  c.models?.push({ kind, x: cx, y, z: cz, yaw, s });
  // Podest und Stufen, wenn die Gasse tiefer liegt
  doorStairs(c, dx, dz, fx, fz, y, hut ? 1.3 : 1.7, kind);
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
