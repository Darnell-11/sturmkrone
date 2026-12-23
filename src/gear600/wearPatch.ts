import type { CapeLift } from './capeLift';
import type { ClothGridData } from './clothSolve';
import { BufferAttribute, Uint16BufferAttribute, Uint32BufferAttribute, type BufferGeometry } from 'three';

/**
 * 6.0 – Flicken für die Grundkleider: die Meshy-Netze haben Löcher in der äußeren Stofflage. Durch sie sah man auf die dunkle Rückseite der
 * Innenlage (gezackte schwarze Flächen am Mantelschoß) oder auf das verschattete Futter (graue Flecken im Schritt der Stoffhose). Die
 * geschützten GLB bleiben unverändert; `tools/gear600/patch_wear.mjs` schreibt je Stück eine Liste zusätzlicher Dreiecke aus vorhandenen
 * Eckpunkten, die hier beim Laden angehängt wird (gleiche Attribute, gleiches Material, gleiches Programm).
 */
export interface WearPatchPart { n: number; flip: number; v: number[]; c: number[]; t: number[]; ring: number[];
  /** Dreiecke des Netzes, die nur eine andere Stelle der Karte bekommen (verirrte schwarze Striche im hellen Stoff): ihre neuen Ecken stehen am Ende von `t` */
  swap?: number[];
  /** geglättete Eckpunkt-Normalen des ganzen Netzes (int8 × 3, base64): das unruhige Netz schattierte sonst graue Kleckse auf hellen Stoff */
  nor?: string;
  /** einzelne Eckpunkte, deren Normale der eigenen Fläche widerspricht (schwarze Rauten im Rücken des Gehrocks): Nummer und neue Normale (int8 × 3) */
  turn?: { i: number[]; n: number[] };
  /** Rückenfurche der langen Mäntel (`tools/gear600/hollow.mjs`): Eckpunkt, neue Tiefe (0,1 mm), neue Normale (int8 × 3) – die 5 cm tiefe Mulde warf eine schwarze Raute auf sich selbst */
  fill?: { i: number[]; z: number[]; n: number[] };
  /** Hosensäume (`tools/gear600/hem.mjs`): Eckpunkt, neue Lage (0,1 mm), dazu wahlweise je vier Knochen und Gewichte (1/255) – das linke Hosenbein endete hinten 9 cm zu früh */
  hem?: { i: number[]; p: number[]; j?: number[]; w?: number[] };
  /** Kanten, die ohne Zwischenpunkt von Bein zu Bein laufen: neue Punkte `e` (Ecke a, Ecke b, Lage in Promille) und Dreiecke `t` (Nummer oder −1 = neu, drei Ecken); gilt vor allem anderen */
  split?: { e: number[]; t: number[] };
  /** Stoff zwischen den Beinen der Pluderhose rückt zum Schritt hinauf (sonst spannte er sich im Gang wie eine Plane von Wade zu Wade): Eckpunkt, neue Höhe (0,1 mm), je vier Knochen und Gewichte (1/255) */
  move?: { i: number[]; y: number[]; j: number[]; w: number[] };
  /** Stoffgitter langer Kleider (`tools/gear600/cloth_grid.mjs`): Rock und Umhang hängen an Zusatzknochen statt starr an den Oberschenkeln (`clothFigure.ts`) */
  grid?: ClothGridData;
  /** Dreiecke, die wegfallen (gesplitterter Kragen, Riemen, Schnalle des Waffenrocks): Anfang und Anzahl im fertigen Netz, aufsteigend */
  drop?: number[];
  /** sauber gebaute Teile an ihrer Stelle (`tools/gear600/uniform.mjs`) */
  add?: WearAdd }
/** Neue Teile eines Kleids, alles base64: je Punkt vier Quellpunkte des Netzes (`s` uint16) mit Anteilen (`w` uint8, Summe 255) für Gewichte und Formziele,
 *  Lage (`p` int16, 0,1 mm), Normale (`n` int8), Kartenstelle (`uv` uint16, 1/65535), Dreiecke (`t` uint16) */
export interface WearAdd { s: string; w: string; p: string; n: string; uv: string; t: string }
/** Leibchen unter einem offenen Hemd (`tools/gear600/vest.mjs`): Punkte der Leibwäsche des Körpermodells, Hemdpunkt mit ruhigem Stoff, Hautpunkte, die sichtbar bleiben */
export interface WearVest { b: number[]; g: number; bare: number[] }
export interface WearPatch { lift: number; uv: number[]; parts: (WearPatchPart | null)[]; vest?: WearVest;
  /** Futter unter den Rissen (`tools/gear600/lining.mjs`): Eintrag im Futter und neuer Stoffpunkt, je zwei Zahlen */
  lining?: number[];
  /** neu gebauter Umhang (`tools/gear600/cape.mjs`): Hebung der neuen Punkte je Oberteil */
  over?: CapeLift }

/** Eckpunkte des Randrings rücken nur diesen Anteil nach außen: die Kante liegt dann unter der äußeren Lage */
const RING_LIFT = 0.3;
/** Eckpunkt-Normale gegen die Fläche des Flickens (umgedreht soll sie nach außen zeigen, also hier ≤ −0,3) */
const SIDE_MAX = -0.3;

/** Mittlere Außenrichtung der Flicken-Dreiecke je angehängtem Eckpunkt */
function faceNormals(pos: BufferAttribute, p: WearPatchPart, n: number): Float32Array {
  const o = new Float32Array(p.v.length * 3);
  for (let k = 0; k < p.t.length; k += 3) {
    const a = p.t[k] + n, b = p.t[k + 1] + n, c = p.t[k + 2] + n;
    const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a), uz = pos.getZ(b) - pos.getZ(a), wx = pos.getX(c) - pos.getX(a), wy = pos.getY(c) - pos.getY(a), wz = pos.getZ(c) - pos.getZ(a);
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (let e = 0; e < 3; e++) { const i = p.t[k + e] * 3; o[i] += x; o[i + 1] += y; o[i + 2] += z; }
  }
  for (let i = 0; i < o.length; i += 3) { const l = Math.hypot(o[i], o[i + 1], o[i + 2]) || 1; o[i] /= l; o[i + 1] /= l; o[i + 2] /= l; }
  return o;
}

const grow = (a: BufferAttribute, v: readonly number[]): BufferAttribute => {
  const s = a.itemSize, n = a.count, Arr = a.array.constructor as new (k: number) => Float32Array;
  const out = new Arr((n + v.length) * s);
  out.set((a.array as Float32Array).subarray(0, n * s));
  for (let i = 0; i < v.length; i++) for (let k = 0; k < s; k++) out[(n + i) * s + k] = a.array[v[i] * s + k];
  return new BufferAttribute(out, s, a.normalized);
};

const bytes = (b: string) => { const s = atob(b), o = new Uint8Array(s.length); for (let i = 0; i < o.length; i++) o[i] = s.charCodeAt(i); return o.buffer; };

/** Neue Teile anhängen: Formziele gemischt aus den Quellpunkten, Knochen-Gewichte ebenso (die vier stärksten bleiben) */
function append(geo: BufferGeometry, a: WearAdd) {
  const s = new Uint16Array(bytes(a.s)), w = new Uint8Array(bytes(a.w)), p = new Int16Array(bytes(a.p)), nn = new Int8Array(bytes(a.n)), uv = new Uint16Array(bytes(a.uv)), t = new Uint16Array(bytes(a.t));
  const m = p.length / 3, first = Array.from({ length: m }, (_, i) => s[i * 4]), at = geo.attributes, n = at.position.count;
  const sum = (i: number, src: BufferAttribute, c: number) => { let v = 0; for (let k = 0; k < 4; k++) if (w[i * 4 + k]) v += src.getComponent(s[i * 4 + k], c) * w[i * 4 + k]; return v / 255; };
  const mix = (src: BufferAttribute) => { const o = grow(src, first); for (let i = 0; i < m; i++) for (let c = 0; c < src.itemSize; c++) o.setComponent(n + i, c, sum(i, src, c)); return o; };
  const old = { ...at } as Record<string, BufferAttribute>, si = old.skinIndex, sw = old.skinWeight;
  for (const name of Object.keys(geo.morphAttributes) as (keyof typeof geo.morphAttributes)[]) geo.morphAttributes[name] = (geo.morphAttributes[name] as BufferAttribute[]).map(mix);
  for (const [name, b] of Object.entries(old)) geo.setAttribute(name, name === 'position' || name === 'normal' || name === 'uv' || name.startsWith('skin') ? grow(b, first) : mix(b));
  const J: number[] = [], W: number[] = [], pos = at.position as BufferAttribute, nor = at.normal as BufferAttribute | undefined, tex = at.uv as BufferAttribute | undefined, ni = at.skinIndex as BufferAttribute | undefined, nw = at.skinWeight as BufferAttribute | undefined;
  for (let i = 0; i < m; i++) {
    pos.setXYZ(n + i, p[i * 3] / 1e4, p[i * 3 + 1] / 1e4, p[i * 3 + 2] / 1e4);
    nor?.setXYZ(n + i, nn[i * 3] / 127, nn[i * 3 + 1] / 127, nn[i * 3 + 2] / 127); tex?.setXY(n + i, uv[i * 2] / 65535, uv[i * 2 + 1] / 65535);
    if (!si || !sw || !ni || !nw) continue;
    J.length = W.length = 0;
    for (let k = 0; k < 4; k++) for (let c = 0; c < 4; c++) { const g = sw.getComponent(s[i * 4 + k], c) * w[i * 4 + k]; if (g <= 0) continue; const b = si.getComponent(s[i * 4 + k], c), q = J.indexOf(b); if (q < 0) { J.push(b); W.push(g); } else W[q] += g; }
    let all = 0;
    for (let c = 0; c < 4; c++) { let b = c; for (let k = c + 1; k < W.length; k++) if (W[k] > W[b]) b = k; if (c < W.length) { const x = W[c], y = J[c]; W[c] = W[b]; J[c] = J[b]; W[b] = x; J[b] = y; all += W[c]; } }
    for (let c = 0; c < 4; c++) { ni.setComponent(n + i, c, c < W.length ? J[c] : 0); nw.setComponent(n + i, c, c < W.length ? W[c] / all : 0); }
  }
  const idx = geo.index!, o = new (n + m > 65535 ? Uint32Array : Uint16Array)(idx.count + t.length); o.set(idx.array as Uint16Array); for (let k = 0; k < t.length; k++) o[idx.count + k] = t[k] + n;
  geo.setIndex(o instanceof Uint32Array ? new Uint32BufferAttribute(o, 1) : new Uint16BufferAttribute(o, 1));
}

/** Punkte auf Kanten einfügen (`WearPatchPart.split`) */
function divide(geo: BufferGeometry, s: NonNullable<WearPatchPart['split']>) {
  const m = s.e.length / 3, from = Array.from({ length: m }, (_, k) => s.e[k * 3]);
  const mix = (a: BufferAttribute, blend: boolean) => {
    const o = grow(a, from), n = a.count;
    if (blend) for (let k = 0; k < m; k++) for (let c = 0; c < a.itemSize; c++) { const f = s.e[k * 3 + 2] / 1000; o.setComponent(n + k, c, a.getComponent(s.e[k * 3], c) * (1 - f) + a.getComponent(s.e[k * 3 + 1], c) * f); }
    return o;
  };
  for (const [name, a] of Object.entries(geo.attributes)) geo.setAttribute(name, mix(a as BufferAttribute, !name.startsWith('skin')));
  for (const name of Object.keys(geo.morphAttributes) as (keyof typeof geo.morphAttributes)[]) geo.morphAttributes[name] = (geo.morphAttributes[name] as BufferAttribute[]).map((a) => mix(a, true));
  const idx = Array.from(geo.index!.array);
  for (let k = 0; k < s.t.length; k += 4) if (s.t[k] < 0) idx.push(s.t[k + 1], s.t[k + 2], s.t[k + 3]); else for (let c = 0; c < 3; c++) idx[s.t[k] * 3 + c] = s.t[k + 1 + c];
  geo.setIndex(idx);
}

/** Flicken anhängen (verändert `geo`); false = passt nicht zum Netz (andere Eckpunktzahl), dann bleibt alles, wie es war */
export function patchWear(geo: BufferGeometry, patch: WearPatch): boolean {
  const p = patch.parts.find((q) => q?.n === (geo.attributes.position?.count ?? 0));
  if (!p || !geo.index || !(p.v.length || p.turn || p.add)) return false;
  for (const a of Object.values(geo.attributes)) if (!(a as BufferAttribute).isBufferAttribute) return false;
  if (p.split) divide(geo, p.split);
  const n = geo.attributes.position.count, idx = geo.index;
  if (p.nor && geo.attributes.normal) {
    const b = atob(p.nor), a = geo.attributes.normal as BufferAttribute, i8 = (i: number) => (((b.charCodeAt(i) + 128) & 255) - 128) / 127;
    if (b.length === n * 3) for (let i = 0; i < n; i++) a.setXYZ(i, i8(i * 3), i8(i * 3 + 1), i8(i * 3 + 2));
  }
  if (p.turn && geo.attributes.normal) for (let k = 0; k < p.turn.i.length; k++) (geo.attributes.normal as BufferAttribute).setXYZ(p.turn.i[k], p.turn.n[k * 3] / 127, p.turn.n[k * 3 + 1] / 127, p.turn.n[k * 3 + 2] / 127);
  if (!p.v.length && !p.add) return true; // Umhänge und Hüte tragen nur gerichtete Normalen (der Kapitänsumhang ist neu gebaut: `drop` und `add`)
  const mv = p.move, at0 = geo.attributes, si = at0.skinIndex as BufferAttribute | undefined, sw = at0.skinWeight as BufferAttribute | undefined;
  if (mv) for (let k = 0; k < mv.i.length; k++) {
    const i = mv.i[k], q = k * 4;
    (at0.position as BufferAttribute).setY(i, mv.y[k] / 1e4);
    si?.setXYZW(i, mv.j[q], mv.j[q + 1], mv.j[q + 2], mv.j[q + 3]); sw?.setXYZW(i, mv.w[q] / 255, mv.w[q + 1] / 255, mv.w[q + 2] / 255, mv.w[q + 3] / 255);
  }
  const hm = p.hem;
  if (hm) for (let k = 0; k < hm.i.length; k++) {
    const i = hm.i[k], q = k * 4;
    (at0.position as BufferAttribute).setXYZ(i, hm.p[k * 3] / 1e4, hm.p[k * 3 + 1] / 1e4, hm.p[k * 3 + 2] / 1e4);
    if (hm.j && hm.w) { si?.setXYZW(i, hm.j[q], hm.j[q + 1], hm.j[q + 2], hm.j[q + 3]); sw?.setXYZW(i, hm.w[q] / 255, hm.w[q + 1] / 255, hm.w[q + 2] / 255, hm.w[q + 3] / 255); }
  }
  if (p.fill) for (let k = 0; k < p.fill.i.length; k++) {
    (at0.position as BufferAttribute).setZ(p.fill.i[k], p.fill.z[k] / 1e4);
    (at0.normal as BufferAttribute | undefined)?.setXYZ(p.fill.i[k], p.fill.n[k * 3] / 127, p.fill.n[k * 3 + 1] / 127, p.fill.n[k * 3 + 2] / 127);
  }
  for (const [name, a] of Object.entries(geo.attributes)) geo.setAttribute(name, grow(a as BufferAttribute, p.v));
  for (const name of Object.keys(geo.morphAttributes) as (keyof typeof geo.morphAttributes)[]) {
    geo.morphAttributes[name] = (geo.morphAttributes[name] as BufferAttribute[]).map((a) => grow(a, p.v));
  }
  const pos = geo.attributes.position as BufferAttribute, nor = geo.attributes.normal as BufferAttribute | undefined, uv = geo.attributes.uv as BufferAttribute | undefined;
  const ring = new Set(p.ring), side = nor ? faceNormals(pos, p, n) : null;
  for (let i = 0; i < p.v.length; i++) {
    const at = n + i, c = p.c[i] * 2;
    uv?.setXY(at, patch.uv[c], patch.uv[c + 1]);
    if (!nor) continue;
    if (i >= p.flip) {
      // geschlossenes Loch: verkehrte Eckpunkt-Normale am Rand (dunkler Splitter auf der Lederhose) – dann gilt ebenfalls die Fläche
      if (side && nor.getX(at) * side[i * 3] + nor.getY(at) * side[i * 3 + 1] + nor.getZ(at) * side[i * 3 + 2] < -SIDE_MAX) nor.setXYZ(at, side[i * 3], side[i * 3 + 1], side[i * 3 + 2]);
      continue;
    }
    // Rückseite der Innenlage wird zur Vorderseite: Normale umdrehen, eine Spur nach außen
    let x = nor.getX(at), y = nor.getY(at), z = nor.getZ(at); const l = patch.lift * (ring.has(i) ? RING_LIFT : 1);
    // einzelne Eckpunkte der Netze tragen eine verkehrte Normale: dort rückte der Flicken hinter das Loch – dann gilt die Fläche selbst
    if (side && x * side[i * 3] + y * side[i * 3 + 1] + z * side[i * 3 + 2] > SIDE_MAX) { x = -side[i * 3]; y = -side[i * 3 + 1]; z = -side[i * 3 + 2]; }
    pos.setXYZ(at, pos.getX(at) - x * l, pos.getY(at) - y * l, pos.getZ(at) - z * l);
    nor.setXYZ(at, -x, -y, -z);
  }
  const swap = p.swap ?? [], add = p.t.length - swap.length * 3;
  const all = new (n + p.v.length > 65535 ? Uint32Array : Uint16Array)(idx.count + add);
  for (let i = 0; i < idx.count; i++) all[i] = idx.getX(i);
  for (let i = 0; i < add; i++) all[idx.count + i] = p.t[i] + n;
  for (let k = 0; k < swap.length; k++) for (let e = 0; e < 3; e++) { const at = swap[k] * 3 + e, q = p.t[add + k * 3 + e]; if (all[at] === p.v[q]) all[at] = q + n; }
  let use = all.length;
  if (p.drop) { // von hinten nach vorn, damit die Nummern stimmen
    for (let k = p.drop.length - 2; k >= 0; k -= 2) { const from = p.drop[k] * 3, len = p.drop[k + 1] * 3; all.copyWithin(from, from + len, use); use -= len; }
  }
  const left = all.subarray(0, use);
  geo.setIndex(left instanceof Uint32Array ? new Uint32BufferAttribute(left, 1) : new Uint16BufferAttribute(left, 1));
  if (p.add) append(geo, p.add);
  return true;
}
