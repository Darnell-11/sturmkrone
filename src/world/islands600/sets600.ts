// Inseln 6.0 – Bausätze: übersetzt die Bauwerksarten der Siedlungsdaten (`StructureType`) in Zusammenstellungen aus dem Insel-Kit und den Hafen-Modellen.
// Rein (Zufall kommt von außen), nur Lagen und Maße – gezeichnet wird über das gemeinsame Instanz-Feld (`props600.ts`). `null` = für diese Art gibt es
// keinen Bausatz, dann baut `architecture.ts` wie bisher (Stege, Felder, Brücken, Statuen).
import type { IslandStyle } from '../../data/regions';
import type { StructureType } from '../../data/settlements';
import type { GlowSpec } from '../../render/glow';
import { KIT, MODEL, boundsOf, hasKit, type PropKind } from './kit600';
import type { HarborAsset } from '../harbor496d';
import type { Ref600, Set600 } from './place600';

type Rnd = () => number;
export type Climate = 'warm' | 'rauh' | 'asche' | 'atoll';
export const climateOf = (s: IslandStyle): Climate => (s === 'glut' ? 'asche' : s === 'atoll' ? 'atoll' : s === 'nord' || s === 'nebel' || s === 'sturm' || s === 'schlund' || s === 'klippe' ? 'rauh' : 'warm');

const TAU = Math.PI * 2;
export const pick = <T,>(rnd: Rnd, a: readonly T[]): T => a[Math.min(a.length - 1, Math.floor(rnd() * a.length))];
const have = (...ids: string[]): string[] => ids.filter(hasKit);
const K = (id: string): PropKind => `k:${id}`;
const H = (id: HarborAsset): PropKind => `h:${id}`;

/** Lichter eines Kit-Bausteins im Objektraum (Laternen, Fackeln, Feuer) */
export function kitGlows(id: string, s = 1, ox = 0, oy = 0, oz = 0, yaw = 0): GlowSpec[] {
  const c = Math.cos(yaw), n = Math.sin(yaw);
  return (KIT[id]?.lamps ?? []).map((l) => {
    const [x, y, z, kind] = l as [number, number, number, string], high = y * s > 9;
    const g: GlowSpec = { kind: kind === 'fire' ? 'fire' : kind === 'torch' ? 'torch' : 'lamp', x: ox + (x * c + z * n) * s, y: oy + y * s, z: oz + (-x * n + z * c) * s, gy: high ? null : 0, size: kind === 'fire' ? (high ? 2.4 : 1.5) * s : kind === 'torch' ? 0.62 : high ? 3.4 : 0.85, pool: kind === 'fire' ? 15 : kind === 'torch' ? 5 : high ? 12 : 6.2 };
    return g;
  });
}
const anchor = (id: string, name: string): [number, number, number] | null => { const a = KIT[id]?.anchors[name]; return Array.isArray(a) && typeof a[0] === 'number' ? (a as [number, number, number]) : null; };

/** ein Kit-Baustein auf eingeebneter Fläche (Fundament bis 2,5 m unter den Boden) */
export function kitSet(id: string, s = 1, o: { tint?: [number, number, number]; margin?: number; round?: boolean; flag?: boolean; /** Größe des Fahnentuchs */ big?: number } = {}): Set600 {
  const m = KIT[id], w = (m.max[0] - m.min[0]) * s, d = (m.max[2] - m.min[2]) * s, cx = ((m.max[0] + m.min[0]) / 2) * s, cz = ((m.max[2] + m.min[2]) / 2) * s, mg = o.margin ?? 0.8;
  const S: Set600 = { refs: [{ k: K(id), x: 0, z: 0, s, tint: o.tint }], pad: o.round ? [Math.max(w, d) + mg, Math.max(w, d) + mg, 0, 0] : [w + mg, d + mg, cx, cz], round: o.round, glows: kitGlows(id, s) };
  const f = anchor(id, 'flagge');
  if (o.flag && f) S.flags = [[f[0] * s, f[1] * s, f[2] * s, o.big ?? 1]];
  return S;
}

// ---------- Kleinteile ----------

/** Stapel aus Kisten, Fässern und Säcken um einen Punkt (Objektraum), 2 – 3 m breit */
export function cargo(rnd: Rnd, ox = 0, oz = 0, rich = 1): Ref600[] {
  const out: Ref600[] = [], a0 = rnd() * TAU;
  const put = (k: PropKind, x: number, z: number, s: number, y = 0, yaw = rnd() * TAU, extra: Partial<Ref600> = {}) => out.push({ k, x: ox + x * Math.cos(a0) + z * Math.sin(a0), z: oz - x * Math.sin(a0) + z * Math.cos(a0), y, yaw: yaw + a0, s, ...extra });
  const s1 = 0.95 + rnd() * 0.15, y1 = 0.12 * (rnd() - 0.5);
  put(H('kiste'), 0, 0, s1, 0, y1);
  if (rnd() < 0.75) put(H('kiste'), s1 * 0.98, 0.06, 0.92, 0, 0.1 * (rnd() - 0.5));
  if (rnd() < 0.6 * rich) put(H('kiste'), s1 * 0.45, 0.02, 0.85, s1 * 0.9, 0.35 + rnd() * 0.4, { free: true });
  if (rnd() < 0.8) put(H('fass'), -0.98, 0.12, 0.95 + rnd() * 0.1);
  if (rnd() < 0.55) put(H('fass'), -0.72, -0.95, 0.95 + rnd() * 0.1);
  if (rnd() < 0.5) put(H('getreidesaecke'), 0.4, 1.02, 0.95 + rnd() * 0.2);
  return out;
}
/** Achshöhe eines liegenden Fasses: halber Bauch, minimal eingedrückt */
const LYING = boundsOf('h:fass').w / 2 - 0.015;
export function barrels(rnd: Rnd): Ref600[] {
  const s = 1 + rnd() * 0.08, out: Ref600[] = [
    { k: H('fass'), x: -0.5, z: 0, yaw: rnd() * TAU, s }, { k: H('fass'), x: 0.46, z: 0.12, yaw: rnd() * TAU, s: 0.97 }, { k: H('fass'), x: -0.05, z: -0.82, yaw: rnd() * TAU, s: 1.02 },
  ];
  // eins liegt auf der Seite davor (halber Durchmesser über dem Boden)
  if (rnd() < 0.6) out.push({ k: H('fass'), x: 1.35, z: 0.9, y: LYING * 0.95, own: 0.3, yaw: 0.4 + rnd(), pitch: Math.PI / 2, s: 0.95 });
  return out;
}

const HOUSE_WARM = () => [...have('haus_a', 'haus_b', 'haus_c')].map(K);
const HOUSE_COLD = () => [...have('haus_nord_a', 'haus_nord_b')].map(K);
/** Wandtöne: gekalkt, Sand, Ocker, blasses Rosa (warm) bzw. Rauchgrau, Rotbraun, Teerschwarz (rau) */
const TINT_WARM: [number, number, number][] = [[1.04, 1.02, 0.98], [1.0, 0.93, 0.8], [1.06, 0.88, 0.68], [1.05, 0.9, 0.84], [0.9, 0.97, 0.98]];
const TINT_COLD: [number, number, number][] = [[0.92, 0.92, 0.94], [1.02, 0.84, 0.74], [0.74, 0.74, 0.78], [0.96, 0.9, 0.78]];
const TINT_ASH: [number, number, number][] = [[0.62, 0.57, 0.55], [0.7, 0.58, 0.5], [0.52, 0.5, 0.52]];
export const houseTint = (rnd: Rnd, c: Climate): [number, number, number] => pick(rnd, c === 'asche' ? TINT_ASH : c === 'rauh' ? TINT_COLD : TINT_WARM);

type Rgb = [number, number, number];
/** Handschrift einer Insel: welche Haustypen sie baut, Wandtöne und Dachdeckung. Aus Gründermacht und Kennung, damit keine zwei Häfen gleich aussehen */
export interface HouseLook { kits: string[]; models: HarborAsset[]; kitK: number; walls: Rgb[]; roofs: Rgb[]; slate: Rgb[] }
/** Ziegel: Faktoren auf das Terrakottarot (gebrannt, Schiefergrau, Ocker, Dunkelrot, Tannenbraun, bemoost) */
/** Bausteine des Ostreichs (dunkles Holz, nachtblaue Schwungdächer): Stadthaus und Uferhaus, Speicher statt Kontor, Turmtempel statt Kapelle */
const OST = ['haus_ost_a', 'haus_ost_b'];
export const isOst = (L?: HouseLook): boolean => !!L && L.kits[0]?.startsWith('haus_ost') === true;
const TILE = { rot: [1, 1, 1], schiefer: [0.5, 0.9, 1.22], ocker: [1.08, 1.32, 1.22], dunkel: [0.7, 0.62, 0.64], braun: [0.66, 0.84, 0.82], moos: [0.62, 1.06, 0.8], nacht: [0.32, 0.56, 0.76], marine: [0.42, 0.88, 1.5] } satisfies Record<string, Rgb>;
/** Nachtblau, Tuschgrau, Moosgrün */
const OST_ROOF: Rgb[] = [[1, 1, 1], [0.86, 0.72, 0.6], [0.8, 0.98, 0.72]];
/** Schindeln und Schiefer: Faktoren auf das Grau */
const SLATE: Rgb[] = [[1, 1, 1], [1.28, 0.98, 0.78], [0.82, 1.02, 0.82], [0.66, 0.68, 0.76], [1.3, 0.82, 0.68]];
const FACTION_LOOK: Record<string, { walls: Rgb[]; roofs: Rgb[] }> = {
  england: { walls: [[1.06, 1.05, 1.02], [0.98, 0.84, 0.74], [0.9, 0.95, 0.99]], roofs: [TILE.schiefer, TILE.dunkel] },
  niederlande: { walls: [[1.05, 0.92, 0.7], [1.06, 1.04, 1.0], [0.84, 0.95, 1.02]], roofs: [TILE.rot, TILE.braun] },
  deutschland: { walls: [[1.02, 0.97, 0.88], [0.98, 0.84, 0.7], [0.88, 0.9, 0.86]], roofs: [TILE.braun, TILE.dunkel] },
  frankreich: { walls: [[1.08, 1.0, 0.86], [1.06, 0.86, 0.82], [0.98, 1.0, 0.9]], roofs: [TILE.schiefer, TILE.ocker] },
  kurogane: { walls: [[0.98, 0.97, 0.93], [0.7, 0.63, 0.58], [0.88, 0.82, 0.72]], roofs: [TILE.nacht, TILE.schiefer] },
  marine: { walls: [[1.08, 1.08, 1.08], [0.94, 0.98, 1.04]], roofs: [TILE.marine, TILE.schiefer] },
};
const FREE: { walls: Rgb[]; roofs: Rgb[] }[] = [
  { walls: TINT_WARM, roofs: [TILE.rot, TILE.ocker] }, { walls: [[1.0, 0.9, 0.72], [1.06, 1.0, 0.9]], roofs: [TILE.moos, TILE.braun] }, { walls: [[1.04, 0.84, 0.78], [1.06, 1.05, 1.02]], roofs: [TILE.dunkel, TILE.rot] },
];
export function houseLook(id: string, fid: string | null, c: Climate): HouseLook {
  let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  const n = (k: number, m: number) => Math.floor(h / k) % m, L = (fid && FACTION_LOOK[fid]) || FREE[n(7, 3)], turn = <T,>(a: T[], k: number): T[] => a.map((_, i) => a[(i + k) % a.length]);
  if (fid === 'kurogane') { const kits = have(...OST); if (kits.length) return { kits: turn(kits, n(3, 2)), kitK: 1, models: ['blockhuette'], walls: [[1, 1, 1], [0.9, 0.88, 0.86], [1.04, 0.98, 0.9]], roofs: turn(OST_ROOF, n(23, 3)), slate: turn(OST_ROOF, n(23, 3)) }; }
  const warm = turn(HOUSE_WARM().map((k) => k.slice(2)), n(3, 3)), cold = turn(HOUSE_COLD().map((k) => k.slice(2)), n(5, 2)), rau = c === 'rauh' || c === 'asche';
  return {
    // zwei bis drei Haustypen je Ort, der erste häufiger
    kits: rau ? [...cold, ...(c === 'rauh' ? warm.slice(0, 1) : [])] : warm.slice(0, 2), kitK: 0.5 + 0.12 * n(11, 4),
    models: c === 'atoll' ? ['strohhuette', 'strohhuette', 'blockhuette'] : rau ? ['blockhuette'] : n(13, 2) ? ['toskanahaus', 'kolonialhaus', 'toskanahaus'] : ['kolonialhaus', 'toskanahaus', 'kolonialhaus'],
    walls: c === 'asche' ? TINT_ASH : turn(c === 'rauh' ? [...L.walls.map((w) => [w[0] * 0.88, w[1] * 0.88, w[2] * 0.9] as Rgb), TINT_COLD[n(17, 4)]] : L.walls, n(19, 3)),
    roofs: c === 'asche' ? [TILE.nacht, TILE.dunkel] : turn(L.roofs, n(23, 2)), slate: turn(SLATE, n(29, SLATE.length)).slice(0, 2),
  };
}
/** Dach eines Bausteins einfärben (Ziegel bzw. Schindeln) */
const roofed = (S: Set600, id: string, rnd: Rnd, L?: HouseLook): Set600 => { if (L) S.refs[0].roof = rnd() < 0.72 ? (id.startsWith('haus_nord') ? L.slate : L.roofs)[0] : (id.startsWith('haus_nord') ? L.slate : L.roofs)[1]; return S; };

/** Hafen-Modelle ohne eigenes Fundament stehen auf einem Steinsockel (`k:sockel_<id>`, in `kit600.ts` erzeugt) */
/** Fenster, Läden, Hintertür und Ranken für die kahlen Rückseiten der Putzhäuser (gleicher Ursprung wie das Haus) */
const BACK: Partial<Record<HarborAsset, string>> = { kolonialhaus: 'rueck_kolonial', toskanahaus: 'rueck_toskana' };
function modelHouse(id: HarborAsset, s: number): Set600 {
  const w = MODEL[id]!.wall!;
  const back = BACK[id];
  return { refs: [{ k: H(id), x: 0, z: 0, y: 0.1, s }, { k: K(`sockel_${id}`), x: 0, z: 0, s, free: true }, ...(back && hasKit(back) ? [{ k: K(back), x: 0, z: 0, y: 0.1, s, free: true }] : [])], pad: [w[0] * s + 1, w[1] * s + 1, w[2] * s, w[3] * s] };
}

/** Wohnhaus mit Vorplatz: Fässer, Kisten, Topfpflanze, Karren oder Holzstapel an der Wand (jedes Haus anders) */
export function house(rnd: Rnd, c: Climate, big = false, L: HouseLook = houseLook('', null, c)): Set600 {
  const kit = L.kits, s = 0.94 + rnd() * 0.14;
  const models = L.models, useKit = kit.length > 0 && rnd() < (L.kitK === 1 ? 1 : c === 'atoll' ? 0.2 : c === 'warm' ? L.kitK * (big ? 0.7 : 1) : 0.85);
  let S: Set600, w: number, d: number;
  if (useKit) {
    const v = rnd(), id = kit[v < 0.5 ? 0 : v < 0.85 ? 1 % kit.length : 2 % kit.length], m = KIT[id];
    S = roofed(kitSet(id, s, { tint: pick(rnd, L.walls) }), id, rnd, L); w = (m.max[0] - m.min[0]) * s; d = (m.max[2] - m.min[2]) * s;
  } else {
    const id = pick(rnd, models), m = MODEL[id]!;
    const sc = (id === 'blockhuette' ? 1.12 : id === 'strohhuette' ? 0.92 : 0.96) * s;
    S = modelHouse(id, sc); w = m.wall![0] * sc; d = m.wall![1] * sc;
    // Laterne neben der Tür, warmes Licht aus dem Haus
    (S.glows ??= []).push({ kind: 'lamp', x: 1.35, y: 2.35, z: d / 2 + 0.25, gy: 0, size: 0.7, pool: 5.5 });
  }
  yardAt(rnd, S, w, d, c);
  return S;
}

/** Kleinteile rund ums Haus: an der Wand, nie vor der Tür (+z, Mitte) */
function yardAt(rnd: Rnd, S: Set600, w: number, d: number, c: Climate) {
  const sd = rnd() < 0.5 ? -1 : 1, hw = w / 2, hd = d / 2, own = 0.4;
  const add = (k: PropKind, x: number, z: number, s = 1, o: Partial<Ref600> = {}) => S.refs.push({ k, x, z, s, yaw: rnd() * TAU, own, ...o });
  if (rnd() < 0.85) { add(H('fass'), sd * (hw - 0.6), hd + 0.62, 0.95); if (rnd() < 0.6) add(H('fass'), sd * (hw - 1.55), hd + 0.72, 0.9); }
  if (rnd() < 0.7) add(H('kiste'), -sd * (hw - 0.7), hd + 0.68, 0.95, { yaw: 0.2 * (rnd() - 0.5) });
  if (rnd() < 0.5) add(H('getreidesaecke'), -sd * (hw - 1.85), hd + 0.75, 1);
  if (rnd() < 0.55) S.refs.push({ k: c === 'rauh' || c === 'asche' ? H('baumstamm') : H('karren'), x: sd * (hw + 1.6), z: -hd * 0.25, yaw: Math.PI / 2 + 0.25 * (rnd() - 0.5), s: c === 'rauh' || c === 'asche' ? 0.8 : 0.85, own: 0.9 });
  if (c === 'warm' || c === 'atoll') {
    if (rnd() < 0.7) add(H('frangipani'), -sd * (hw + 1.7), hd * (rnd() - 0.3), 0.62 + rnd() * 0.3, { own: 0.3 });
    for (let i = 0; i < 3; i++) if (rnd() < 0.7) add(H('farn'), (rnd() < 0.5 ? -1 : 1) * (hw + 0.55), hd * (rnd() * 2 - 1), 0.55 + rnd() * 0.35, { own: 0.25 });
  } else for (let i = 0; i < 2; i++) if (rnd() < 0.6 && hasKit('busch_b')) add(K('busch_b'), (rnd() < 0.5 ? -1 : 1) * (hw + 0.7), hd * (rnd() * 2 - 1), 0.6 + rnd() * 0.35, { own: 0.25 });
}

const STANDS: HarborAsset[] = ['gewuerzstand', 'keramikstand', 'fleischerstand'];

/** Standbilder der Pläne: Farbe des Steins bzw. der Bronze */
const STATUE: Record<string, Rgb> = { koenig: [1.06, 1.04, 0.98], koenigin: [1.08, 1.06, 1.02], krieger: [0.78, 0.58, 0.36], kaiser: [0.6, 0.76, 0.7], waechter: [0.74, 0.78, 0.66] };
/** Bausatz einer Bauwerksart; `null` = entsteht nicht aus Bausteinen (Steg, Feld, Brücke). `v` = Bauart aus dem Plan */
export function set600(t: StructureType, rnd: Rnd, len: number | undefined, style: IslandStyle, L?: HouseLook, v = ''): Set600 | null {
  const c = climateOf(style), ash = c === 'asche', rau = c === 'rauh', ost = isOst(L);
  switch (t) {
    case 'holzhuette': { const id: HarborAsset = rau || ash || rnd() < 0.35 ? 'blockhuette' : 'strohhuette', s = (id === 'blockhuette' ? 1.02 : 0.8) * (0.94 + rnd() * 0.12), S = modelHouse(id, s), w = MODEL[id]!.wall!; S.glows = [{ kind: 'lamp', x: 1.1, y: 2.1, z: (w[1] * s) / 2 + 0.25, gy: 0, size: 0.65, pool: 5 }]; yardAt(rnd, S, w[0] * s, w[1] * s, c); return S; }
    case 'stelzenhuette': { const s = 0.84 + rnd() * 0.12, S = modelHouse('strohhuette', s), w = MODEL.strohhuette!.wall!; S.glows = [{ kind: 'lamp', x: 1.1, y: 2.1, z: (w[1] * s) / 2 + 0.25, gy: 0, size: 0.65, pool: 5 }]; yardAt(rnd, S, w[0] * s, w[1] * s, 'atoll'); return S; }
    case 'steinhaus': case 'fachwerkhaus': case 'kolonialhaus': return house(rnd, t === 'kolonialhaus' && !ash ? (c === 'atoll' ? 'warm' : c) : c, false, L);
    case 'gasthaus': return house(rnd, c, true, L);
    case 'scheune': case 'lagerhaus': {
      const id = isOst(L) && hasKit('speicher_ost') ? 'speicher_ost' : 'kontor';
      if (!hasKit(id)) return house(rnd, c, true, L);
      const s = id === 'kontor' ? (t === 'scheune' ? 0.76 : 0.84 + rnd() * 0.08) : t === 'scheune' ? 0.9 : 1 + rnd() * 0.12, S = roofed(kitSet(id, s, { tint: L ? pick(rnd, L.walls) : houseTint(rnd, c) }), id, rnd, L), m = KIT[id], hw = (m.max[0] - m.min[0]) * s * 0.5, hd = m.max[2] * s;
      for (const q of cargo(rnd, (rnd() < 0.5 ? -1 : 1) * (hw - 2.2), hd + 1.1)) S.refs.push({ ...q });
      if (rnd() < 0.6) S.refs.push({ k: H('karren'), x: (rnd() < 0.5 ? -1 : 1) * (hw + 1.7), z: 0, yaw: Math.PI / 2, s: 0.95, own: 1 });
      return S;
    }
    case 'kapelle': return isOst(L) && hasKit('pagode600') ? kitSet('pagode600', 0.8, { margin: 1.4 }) : hasKit('kapelle') ? roofed(kitSet('kapelle', 0.95, { tint: L ? L.walls[0] : rau || ash ? houseTint(rnd, c) : undefined }), 'kapelle', rnd, L) : null;
    case 'marktstand': { const S: Set600 = { refs: [{ k: H(pick(rnd, STANDS)), x: 0, z: 0, s: 1 }], pad: [3.6, 2.6, 0, 0], glows: [{ kind: 'lamp', x: 0.9, y: 2.0, z: 0.7, gy: 0, size: 0.6, pool: 4.6 }] }; if (rnd() < 0.7) S.refs.push({ k: H('getreidesaecke'), x: 1.9, z: 0.5, yaw: rnd() * TAU, s: 1, own: 0.4 }); if (rnd() < 0.6) S.refs.push({ k: H('kiste'), x: -2.0, z: 0.4, yaw: rnd(), s: 0.85, own: 0.4 }, { k: H('fass'), x: -2.1, z: -0.6, yaw: rnd(), s: 0.85, own: 0.4 }); return S; }
    case 'kran': return hasKit('hafenkran') ? { ...kitSet('hafenkran', 0.95), refs: [{ k: K('hafenkran'), x: 0, z: 0, s: 0.95 }, ...cargo(rnd, 2.9, -0.6)] } : null;
    case 'wachturm': return hasKit('wachturm_holz') ? kitSet('wachturm_holz', 1, { round: true }) : null;
    case 'steinturm': return hasKit('mauerturm') && (ash || rnd() < 0.5) ? kitSet('mauerturm', 0.8, { round: true, tint: ash ? [0.5, 0.47, 0.47] : undefined }) : hasKit('zollturm') ? kitSet('zollturm', 0.8, { tint: ash ? [0.55, 0.5, 0.5] : undefined }) : null;
    case 'zinnenturm': return ost && hasKit('turm_ost') ? kitSet('turm_ost', 0.92, { margin: 0.6 }) : hasKit('mauerturm') ? kitSet('mauerturm', 1, { round: true, tint: ash ? [0.5, 0.47, 0.47] : undefined }) : null;
    case 'torhaus': return ost && hasKit('torburg_ost') ? kitSet('torburg_ost', 1, { margin: 1.2, flag: true, big: 0.9 }) : kitSet('seetor', 0.86, { tint: ash ? [0.5, 0.47, 0.47] : undefined, margin: 1.4 });
    case 'zinnenmauer': return ost && hasKit('mauer_ost') ? kitSet('mauer_ost', 1, { margin: 0 }) : seawall(0.51, ash);
    // Hochburgen der Kaiser: Eisenschwarz auf den rauen und verbrannten Inseln, sonst heller Kreidestein
    case 'bergfried': if (v === 'zitadelle' && hasKit('zitadelle600')) return kitSet('zitadelle600', 1.12, { margin: 1, flag: true, big: 2.2, tint: ash || rau ? [0.5, 0.51, 0.55] : [1.12, 1.1, 1.05] });
      if (v === 'domfeste' && hasKit('domfeste')) return kitSet('domfeste', 1.25, { margin: 1, flag: true, big: 1.9 });
      return ash ? kitSet('eisenfort', 0.9, { round: true }) : { ...kitSet('palast', 0.9, { flag: true, tint: rau ? [0.82, 0.84, 0.88] : undefined }) };
    case 'leuchtturm': return kitSet('leuchtturm', 1, { round: true, margin: 2 });
    case 'ruine': { const p = have('krypta', 'leuchtturm_ruine', 'ruine_tempel'); return p.length ? kitSet(pick(rnd, p), 0.8, { tint: ash ? [0.6, 0.55, 0.54] : undefined }) : null; }
    case 'ruinenbogen': return hasKit('ruine_bogenreihe') ? kitSet('ruine_bogenreihe', 0.62, { tint: ash ? [0.6, 0.55, 0.54] : undefined }) : null;
    case 'saeulen': return hasKit('saeulen') ? kitSet('saeulen', 1, { tint: ash ? [0.6, 0.55, 0.54] : undefined }) : null;
    case 'zaun': return row('holzzaun', len ?? 8, rnd);
    case 'mauer': return row('trockenmauer', len ?? 8, rnd, ash ? [0.6, 0.55, 0.54] : undefined);
    case 'kisten': return { refs: cargo(rnd), foot: 1.5 };
    case 'fass': return { refs: [{ k: H('fass'), x: 0, z: 0, yaw: rnd() * TAU, s: 1 }], foot: 0.4 };
    case 'faesser': return { refs: barrels(rnd), foot: 1.2 };
    case 'brunnen': return { refs: [{ k: H('brunnen'), x: 0, z: 0, s: 1.05 }], pad: [4, 3.4, 0, 0] };
    case 'laterne': return hasKit('laternenmast') ? { refs: [{ k: K('laternenmast'), x: 0, z: 0, s: 1 }], foot: 0.3, glows: kitGlows('laternenmast') } : null;
    case 'boot': return { refs: [{ k: H('ruderboot'), x: 0, z: 0, s: 1.05, roll: 0.1, y: -0.05 }], foot: 1.2 };
    case 'netz': return hasKit('netzgestell') ? { refs: [{ k: K('netzgestell'), x: 0, z: 0, s: 0.95 }], foot: 1.4 } : null;
    case 'heu': return { refs: [{ k: H('getreidesaecke'), x: 0, z: 0, yaw: rnd() * TAU, s: 1.25 }, { k: H('karren'), x: 1.9, z: 0.6, yaw: rnd() * TAU, s: 0.85, own: 0.9 }], foot: 0.7 };
    case 'feuer': return campfire(rnd);
    case 'fahne': return kitSet('fahnenmast', 0.68, { round: true, margin: 0.4, flag: true, big: 0.8 });
    case 'pagode': return v === 'tenshu' && hasKit('tenshu600') ? kitSet('tenshu600', 1.2, { margin: 1, flag: true, big: 1.6 }) : hasKit('pagode600') ? kitSet('pagode600', 1, { margin: 1.6 }) : roofed(kitSet('kontor', 1, { tint: [0.62, 0.5, 0.44] }), 'kontor', rnd, L);
    case 'statue': {
      const tint = STATUE[v] ?? STATUE.waechter, base = hasKit('denkmal600');
      return { refs: [...(base ? [{ k: K('denkmal600'), x: 0, z: 0, s: 1, tint }] : []), { k: H('engel'), x: 0, y: base ? 2.2 : 0, z: 0, s: 1.55, tint, free: base }], pad: [4.2, 4.2, 0, 0], glows: v === 'kaiser' ? [{ kind: 'lamp', x: 0, y: (base ? 2.2 : 0) + 3.95, z: 0, gy: null, size: 0.9, pool: 0 }] : undefined };
    }
    default: return null;
  }
}

/** Festungsmauer aus dem Insel-Kit: Länge = 12 m × `sx`, Außenseite +Z */
export function seawall(sx: number, ash = false): Set600 {
  return { refs: [{ k: K('seemauer'), x: 0, z: 0, s: 1, sx, tint: ash ? [0.5, 0.47, 0.47] : undefined }], pad: [12 * sx, 4.6, 0, -0.2] };
}

/** Reihe aus gleichen Modulen entlang X (Zaun, Trockenmauer): jedes Stück steht für sich auf dem Boden */
function row(id: string, len: number, rnd: Rnd, tint?: [number, number, number]): Set600 | null {
  if (!hasKit(id)) return null;
  const L = KIT[id].max[0] - KIT[id].min[0], n = Math.max(1, Math.round(len / L)), sx = len / n / L, refs: Ref600[] = [];
  for (let i = 0; i < n; i++) { const flip = rnd() < 0.5; refs.push({ k: K(id), x: -len / 2 + (i + 0.5) * (len / n), z: 0, s: 1, sx, yaw: flip ? Math.PI : 0, own: 1.4, tint }); }
  return { refs };
}

/** Feuerstelle mit Sitzstämmen */
export function campfire(rnd: Rnd, big = false): Set600 {
  const s = big ? 1.5 : 1.05, refs: Ref600[] = [{ k: H('feuerstelle'), x: 0, z: 0, s, yaw: rnd() * TAU }], n = big ? 4 : 2, a0 = rnd() * TAU;
  for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU + (rnd() - 0.5) * 0.4, d = big ? 3.1 : 2.2; refs.push({ k: H('baumstamm'), x: Math.sin(a) * d, z: Math.cos(a) * d, yaw: a + (rnd() - 0.5) * 0.3, s: 0.52, sy: 0.4, own: 0.7 }); }
  return { refs, foot: 0.9, fire: [0, 0.35, 0], glows: [{ kind: 'fire', x: 0, y: 0.32 * s, z: 0, gy: 0, size: 1.15 * s, pool: 10 * s }] };
}
