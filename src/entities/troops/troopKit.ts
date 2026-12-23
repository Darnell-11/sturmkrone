// Figuren der Massentruppen (Update 6.0): echte Körper, Gesichter, Hände und Uniformen aus dem Figuren-Bestand, in Blender auf wenige Dreiecke gebracht
// (`tools/blender/build_troops600.py`) und mit fertigen Bewegungen versehen (`tools/troops600/`). EIN Paket für alle Soldaten und Überlebenden:
//  · je Typ ein Eckpunkt-Satz mit allen Hüten; Hut, Bewaffnung und Entfernungsstufe sind reine Index-Listen darüber (kein Speicher je Uniform)
//  · Bewegungen als Halbfloat-Tabelle: je Zeile ein Bild, je Knochen drei Bildpunkte (3 × 4-Matrix, Ruhelage → Haltung); der Shader mischt zwei Zeilen
//  · die ersten Zeilen derselben Tabelle tragen die vier Gesichtsformen (Versatz je Kopf-Ecke): vier verschiedene Köpfe ohne Morph-Ziele
//  · Farbkarte (4096 × 1664), Maske (Uniformfarbe, Zier-/Hosenanteil, Metall/Haut) und Relief für alle Teile gemeinsam, auf der Karte blockweise
//    verdichtet (`blockPack.ts`, im Worker beim Laden)
// Geladen wird erst nach dem Hauptmenü (`loadTroopKit`), vorgewärmt mit den Weltfiguren. Keine Morph-Ziele, keine Skelette, nichts je Bild.
import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CompressedTexture, DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, NoColorSpace, RED_GREEN_RGTC2_Format, RGB_S3TC_DXT1_Format, RGBAFormat, Sphere, SRGBColorSpace, Texture, Uint16BufferAttribute, Vector3 } from 'three';
import type { TroopType } from '../../data/troops';
import { markShared } from '../../render/dispose';
import type { PackedLevel } from './blockPack';
import type { BlockJob } from './blockWorker';

export type TroopBody = TroopType | 'ueberlebend';
export type TroopHat = 'dreispitz' | 'kapitaen' | 'zweispitz' | 'helm' | 'kabuto' | 'bandana';
/** Entfernungsstufe: nah (jede Falte), mittel, fern, fernst */
export type TroopLod = 0 | 1 | 2 | 3;
export const TROOP_LODS: readonly TroopLod[] = [0, 1, 2, 3];

/** Eine Bewegung: erste Zeile und Zahl der Zeilen, Dauer (s), Schleife, Weg je Durchlauf (m), Zeitpunkt des Treffers (s) */
export interface TroopClip { z: number; n: number; d: number; loop: boolean; weg: number; schlag: number }

/** Uniform: Rock, Hose, Kopfbedeckung, Zierfarbe (Schild, Bandelier) */
export interface TroopPalette { id: string; cloth: string; pants: string; hat: string; trim: string }

type Leg = [number, number];
interface RawClip { z: number; n: number; d: number; loop?: number; weg?: number; schlag?: number }
interface RawBody { ecken: number; P: Leg; N: Leg; U: Leg; JW: Leg; St: Leg; I: Leg; teile: Record<string, Leg[]> }
/** Fassung des Pakets, die dieser Code liest (`tools/troops600/pack.mjs` schreibt dieselbe Zahl ins Paket); bei jeder Änderung am Aufbau erhöhen */
export const TROOP_PACK = 3;
/** Orte liegen als Ganzzahlen im Paket: ±1 = ±`POS_M` Meter (Schritt 0,06 mm); der Shader nimmt sie mal (`troopShader.ts`) */
export const POS_M = 2;
export interface TroopManifest { fassung: number; knochen: number; zeilen: number; gesichtszeilen: number; statur: number; pose: Leg; bewegung: Record<string, Record<string, RawClip>>; typen: Record<string, RawBody> }

interface Body { attrs: Record<string, BufferAttribute>; index: Uint16Array; teile: Record<string, Leg[]> }

export interface TroopKit {
  /** Bewegungstabelle (Breite = Knochen × 3, Höhe = Bilder) */
  pose: DataTexture; rows: number;
  farbe: Texture | null; maske: Texture | null; relief: Texture | null;
  statur: number;
  clips: Record<TroopBody, Record<string, TroopClip>>;
  bodies: Record<TroopBody, Body>;
  /** Bytes auf der Grafikkarte: Netze, Bewegungen, Bilder (mit Mipmaps) */
  bytes: { netze: number; bewegung: number; bilder: number };
}

/** Kopfbedeckung je Truppe und Macht (`undefined` = Trupps ohne Weltmacht) */
export function hatFor(typ: TroopType, id?: string): TroopHat {
  if (id === 'kurogane') return 'kabuto';
  if (typ === 'schlaeger') return 'helm';
  switch (id) {
    case 'england': return 'dreispitz';
    case 'marine': case 'admiralitaet': return 'kapitaen';
    case 'frankreich': return 'zweispitz';
    case 'deutschland': return typ === 'musketier' ? 'helm' : 'dreispitz';
    default: return typ === 'musketier' ? 'dreispitz' : 'bandana';
  }
}

const BODIES: readonly TroopBody[] = ['schwert', 'musketier', 'schlaeger', 'ueberlebend'];

/** Paket zerlegen (rein, ohne Dokument: Tests lesen dieselben Dateien) */
export function parseTroopKit(bin: ArrayBuffer, m: TroopManifest): TroopKit {
  const cut = (T: { new (b: ArrayBuffer, o: number, n: number): Int16Array | Uint16Array | Int8Array; BYTES_PER_ELEMENT: number }, [o, n]: Leg) => new T(bin, o, n / T.BYTES_PER_ELEMENT);
  const bodies = {} as Record<TroopBody, Body>;
  let netze = 0;
  for (const b of BODIES) {
    const r = m.typen[b];
    bodies[b] = {
      attrs: {
        position: new BufferAttribute(cut(Int16Array, r.P), 4, true), normal: new BufferAttribute(cut(Int8Array, r.N), 4, true), uv: new BufferAttribute(cut(Uint16Array, r.U), 2, true),
        aJW: new BufferAttribute(cut(Uint16Array, r.JW), 4), aSt: new BufferAttribute(cut(Int8Array, r.St), 4, true),
      },
      index: cut(Uint16Array, r.I) as Uint16Array, teile: r.teile,
    };
    netze += r.P[1] + r.N[1] + r.U[1] + r.JW[1] + r.St[1];
  }
  const w = m.knochen * 3, half = cut(Uint16Array, m.pose) as Uint16Array;
  const pose = new DataTexture(half as unknown as Uint16Array<ArrayBuffer>, w, m.zeilen, RGBAFormat, HalfFloatType);
  pose.minFilter = pose.magFilter = NearestFilter; pose.generateMipmaps = false; pose.colorSpace = NoColorSpace; pose.needsUpdate = true;
  markShared(pose);
  const clips = {} as TroopKit['clips'];
  for (const b of BODIES) {
    clips[b] = {};
    for (const [n, c] of Object.entries({ ...m.bewegung.alle, ...m.bewegung[b] })) clips[b][n] = { z: c.z, n: c.n, d: c.d, loop: !!c.loop, weg: c.weg ?? 0, schlag: c.schlag ?? 0 };
  }
  return { pose, rows: m.zeilen, farbe: null, maske: null, relief: null, statur: m.statur, clips, bodies, bytes: { netze, bewegung: half.byteLength, bilder: 0 } };
}

/** Welche Teile eine Darstellung zeigt */
export interface TroopParts { hat: TroopHat | null; shield?: boolean; weapon?: boolean }

const indexCache = new Map<string, BufferAttribute>();
/** Index-Liste eines Körpers mit Hut in einer Entfernungsstufe (geteilt, einmal gebaut) */
export function troopIndex(kit: TroopKit, body: TroopBody, lod: TroopLod, p: TroopParts): BufferAttribute {
  const key = `${body}:${lod}:${p.hat ?? '-'}:${p.shield === false ? 0 : 1}${p.weapon === false ? 0 : 1}`;
  const hit = indexCache.get(key);
  if (hit) return hit;
  const b = kit.bodies[body], spans: Leg[] = [];
  let n = 0;
  for (const [name, st] of Object.entries(b.teile)) {
    if (name.startsWith('hut_') && name !== `hut_${p.hat}`) continue;
    if ((name === 'schild' && p.shield === false) || (name === 'waffe' && p.weapon === false)) continue;
    // fehlt dem Paket eine Stufe (älterer Stand im Offline-Speicher), gilt die gröbste vorhandene – nie ein Absturz mitten im Bild
    const leg = st[lod] ?? st[st.length - 1];
    if (!leg) continue;
    spans.push(leg); n += leg[1];
  }
  const out = new Uint16Array(n);
  let o = 0;
  for (const [a, k] of spans) { out.set(b.index.subarray(a, a + k), o); o += k; }
  const attr = new Uint16BufferAttribute(out, 1);
  indexCache.set(key, attr);
  return attr;
}

/**
 * Netz eines Körpers (Eckpunkte geteilt mit allen anderen). NIE freigeben: `dispose()` würde die gemeinsamen Puffer der Grafikkarte löschen –
 * darum mit `markShared`; die Darstellung hält solche Netze in einem Vorrat (`troopRender.ts`).
 */
export function troopGeometry(kit: TroopKit, body: TroopBody, lod: TroopLod, p: TroopParts): BufferGeometry {
  const g = new BufferGeometry();
  for (const [k, a] of Object.entries(kit.bodies[body].attrs)) g.setAttribute(k, a);
  g.setIndex(troopIndex(kit, body, lod, p));
  g.boundingSphere = new Sphere(new Vector3(0, 0.95, 0), 1.6); // in Metern (die Orte im Puffer sind verkleinert)
  return markShared(g);
}

let kit: TroopKit | null = null;
let loading: Promise<TroopKit | null> | null = null;
/** Fertiges Paket oder `null`, solange es lädt */
export const troopKit = (): TroopKit | null => kit;
/** Paket setzen (Laden, Tests) */
export function setTroopKit(k: TroopKit | null) { kit = k; if (!k) { loading = null; indexCache.clear(); } }

/** Kann die Grafikkarte blockweise verdichtete Bilder lesen? Jeder PC kann es, viele Handys nicht. Fragt sonst niemand vorher, hilft eine Probe-Leinwand */
let blocks: boolean | null = null;
export function setTroopBlocks(has: (name: string) => boolean): boolean {
  return (blocks = ['WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb', 'EXT_texture_compression_rgtc'].every(has));
}
function blocksOk(): boolean {
  if (blocks !== null) return blocks;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
  const g = new OffscreenCanvas(1, 1).getContext('webgl2');
  if (!g) return false;
  const have = g.getSupportedExtensions() ?? [];
  g.getExtension('WEBGL_lose_context')?.loseContext();
  return setTroopBlocks((n) => have.includes(n));
}

type Bild = 'farbe' | 'maske' | 'relief';
const BILDER: Record<Bild, { art: BlockJob['art']; srgb: boolean }> = { farbe: { art: 'bc1', srgb: true }, maske: { art: 'bc1', srgb: false }, relief: { art: 'bc5', srgb: false } };
const urlOf = (n: Bild) => new URL(`${import.meta.env.BASE_URL}models/troops/truppen_${n}.webp?v=${TROOP_PACK}`, location.href).href;

function finish(t: Texture, srgb: boolean): Texture {
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.needsUpdate = true;
  return markShared(t);
}

/** Bilder im Worker verdichten lassen: Farbe und die beiden anderen laufen nebeneinander */
function packed(names: Bild[]): Promise<Record<string, PackedLevel[]>> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./blockWorker.ts', import.meta.url), { type: 'module' }), out: Record<string, PackedLevel[]> = {};
    const stop = (e?: unknown) => { w.terminate(); if (e) reject(e as Error); else resolve(out); };
    w.onerror = (e) => { e.preventDefault?.(); stop(new Error('Truppen-Bilder: Worker')); };
    w.onmessage = (e: MessageEvent<{ name?: string; levels?: PackedLevel[]; done?: boolean; fehler?: string }>) => {
      const d = e.data;
      if (d.fehler) stop(new Error(d.fehler)); else if (d.done) stop(); else if (d.name && d.levels) out[d.name] = d.levels;
    };
    w.postMessage(names.map((n): BlockJob => ({ name: n, url: urlOf(n), ...BILDER[n] })));
  });
}

/** Rückfall ohne Blockformate: halb so große Bilder, unverdichtet */
async function plain(n: Bild): Promise<Texture> {
  const r = await fetch(urlOf(n));
  if (!r.ok) throw new Error(`truppen_${n}: ${r.status}`);
  const b = await r.blob(), o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } as const, full = await createImageBitmap(b, o);
  const half = await createImageBitmap(full, { ...o, resizeWidth: full.width >> 1, resizeHeight: full.height >> 1, resizeQuality: 'high' });
  full.close();
  const t = new Texture(half);
  t.flipY = false; t.generateMipmaps = true;
  return finish(t, BILDER[n].srgb);
}

async function images(): Promise<{ tex: Record<Bild, Texture>; bytes: number }> {
  if (blocksOk()) {
    try {
      const [a, b] = await Promise.all([packed(['farbe']), packed(['maske', 'relief'])]), all = { ...a, ...b }, tex = {} as Record<Bild, Texture>;
      let bytes = 0;
      for (const n of Object.keys(BILDER) as Bild[]) {
        const l = all[n];
        for (const m of l) bytes += m.data.byteLength;
        tex[n] = finish(new CompressedTexture(l as never, l[0].width, l[0].height, BILDER[n].art === 'bc1' ? RGB_S3TC_DXT1_Format : RED_GREEN_RGTC2_Format), BILDER[n].srgb);
      }
      return { tex, bytes };
    } catch (e) { console.warn('Truppen-Bilder unverdichtet', e); }
  }
  const [farbe, maske, relief] = await Promise.all([plain('farbe'), plain('maske'), plain('relief')]), tex = { farbe, maske, relief };
  return { tex, bytes: Object.values(tex).reduce((s, t) => { const i = t.image as { width: number; height: number }; return s + Math.round(i.width * i.height * 4 * 4 / 3); }, 0) };
}

/** Paket laden (einmal je Seite; schlägt es fehl, versucht es der nächste Aufruf erneut) */
export function loadTroopKit(): Promise<TroopKit | null> {
  if (kit) return Promise.resolve(kit);
  return (loading ??= (async () => {
    const root = `${import.meta.env.BASE_URL}models/troops/`;
    try {
      const [bin, m, img] = await Promise.all([
        fetch(`${root}truppen.bin?v=${TROOP_PACK}`).then((r) => { if (!r.ok) throw new Error(`truppen.bin: ${r.status}`); return r.arrayBuffer(); }),
        fetch(`${root}truppen.json?v=${TROOP_PACK}`).then((r) => { if (!r.ok) throw new Error(`truppen.json: ${r.status}`); return r.json() as Promise<TroopManifest>; }),
        images(),
      ]);
      if (m.fassung !== TROOP_PACK) throw new Error(`Fassung ${m.fassung}, erwartet ${TROOP_PACK}`);
      const k = parseTroopKit(bin, m);
      k.farbe = img.tex.farbe; k.maske = img.tex.maske; k.relief = img.tex.relief; k.bytes.bilder = img.bytes;
      kit = k;
      return k;
    } catch (e) {
      console.warn('Truppen-Paket nicht geladen', e);
      loading = null;
      return null;
    }
  })());
}
