/**
 * Achterdeck der Editor-Bühne (6.0): Heckreling mit Balustern, Hecklaternen, Wanten, Flagge, Ladung, Kompass-Einlage und der Hafen im Rücken.
 * Vorhandene Schiffs-Modelle und eigene Bauteile auf EINEM Kartensatz (`tools/gear600/stage.mjs`), Maße in `gear600/deckLayout.ts`.
 * **+0 Programme:** alle Netze tragen das Material der Decksplanken (nur Karten, Farbe, Leuchten = Uniforms), Schatten und Lichtschein auf den
 * Planken zeichnet das Programm des Hintergrunds (`EditorStage`, gleiche Quelle), keine neuen Lichter. Geladen auf Abruf (Bereich
 * `editor:stage`), beim Schließen des Editors frei.
 */
import { BackSide, BufferGeometry, CircleGeometry, CustomBlending, DataTexture, DoubleSide, Group, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MirroredRepeatWrapping, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Shape, ShapeGeometry, ShaderMaterial, Texture, Vector3, type MeshToonMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assetPool, geometryBytes } from '../core/assetStreamingPool';
import { preload } from '../core/preload';
import { STAGE_RIG, type StageLight } from '../data/editorStudio';
import { DECK, DECK_PIECES, DECK_SCOPE, lanternSpots, railAt, railSegments, type DeckPiece } from '../gear600/deckLayout';
import { toon } from '../render/toon';

const BASE = `${import.meta.env.BASE_URL}assets/gear600/stage/`;
const NAMES = ['fix', 'balustrade', 'barrels', 'coil', 'lantern', 'lampglass', 'globe', 'spyglass', 'flag', 'mirror', 'mirrorglass'] as const;
type PartName = (typeof NAMES)[number];
/** Kartengröße: [Datei, Farbraum sRGB, Mip-Stufen] */
const MAPS = { col: ['deck_col', true, true], nrm: ['deck_nrm', false, true], orm: ['deck_orm', false, true], cCol: ['compass_col', true, true], cNrm: ['compass_nrm', false, true], cOrm: ['compass_orm', false, true], shade: ['shade', false, false], sonne: ['plate_sonne', false, false], tag: ['plate_tag', false, false], laterne: ['plate_laterne', false, false] } as const;
type MapName = keyof typeof MAPS;

export interface DeckKit { geo: Record<PartName, BufferGeometry>; tex: Record<MapName, Texture>; bytes: number }

/** Leuchten der Hecklaternen je Lichtstimmung [Farbe, Stärke], Lichtschein auf den Planken, Tönung der Aufbauten, Spiegelung */
export const DECK_LIGHT: Record<StageLight, { lamp: [number, number]; pool: number; shade: number; tint: number; env: number }> = {
  sonne: { lamp: [0xffb45e, 2.6], pool: 0.075, shade: 0.8, tint: 0xffffff, env: 0.6 },
  tag: { lamp: [0xffe9c8, 0.12], pool: 0, shade: 0.62, tint: 0xffffff, env: 0.55 },
  laterne: { lamp: [0xffa548, 3.4], pool: 0.16, shade: 0.86, tint: 0xf2e2d2, env: 0.5 },
};

const MIP = 4 / 3;
async function texture(name: MapName, half: boolean): Promise<{ t: Texture; bytes: number }> {
  const [file, srgb, mip] = MAPS[name], res = await fetch(`${BASE}${file}.webp`);
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  const opt: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  let b = await createImageBitmap(await res.blob(), opt);
  if (half && b.width > 512) { const s = await createImageBitmap(b, { ...opt, resizeWidth: b.width >> 1, resizeHeight: b.height >> 1, resizeQuality: 'high' }); b.close(); b = s; }
  const t = new Texture(b as unknown as HTMLImageElement);
  t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = file.startsWith('plate') ? MirroredRepeatWrapping : RepeatWrapping;
  t.generateMipmaps = mip; t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter; t.magFilter = LinearFilter; t.anisotropy = mip ? 8 : 1;
  t.needsUpdate = true;
  t.onUpdate = () => b.close();
  return { t, bytes: b.width * b.height * 4 * (mip ? MIP : 1) };
}

/** Kartensatz und Netze holen (geteilt über den Pool); `upload` lädt eine Karte auf die Grafikkarte – je Bild eine, damit nichts stockt */
export function loadDeckKit(half: boolean, upload?: (t: Texture) => void): Promise<DeckKit> {
  return assetPool.get<DeckKit>('editor:deck', async () => {
    const names = Object.keys(MAPS) as MapName[];
    const [glb, ...maps] = await Promise.all([preload.loadGltf(`${BASE}deck.glb`), ...names.map((n) => texture(n, half))]);
    const geo = {} as Record<PartName, BufferGeometry>;
    glb.scene.updateMatrixWorld(true);
    glb.scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) geo[(m.name || m.parent?.name) as PartName] = m.geometry; });
    for (const n of NAMES) if (!geo[n]) throw new Error(`Bühne: Netz „${n}“ fehlt`);
    const tex = {} as Record<MapName, Texture>;
    names.forEach((n, i) => (tex[n] = maps[i].t));
    if (upload) for (const n of names) { upload(tex[n]); await new Promise((r) => requestAnimationFrame(r)); }
    return { geo, tex, bytes: maps.reduce((s, m) => s + m.bytes, 0) + NAMES.reduce((s, n) => s + geometryBytes(geo[n] as never) * 2, 0) };
  }, { scope: DECK_SCOPE, bytes: (k) => k.bytes, dispose: (k) => { for (const t of Object.values(k.tex)) t.dispose(); for (const g of Object.values(k.geo)) g.dispose(); } });
}

/** Umriss des Decks: Heckbogen, Seiten, vorn offen */
function deckShape(): ShapeGeometry {
  const s = new Shape(), n = 24, e = DECK.n * DECK.seg, front = 9;
  const w = railAt(e, 0.13).x;
  s.moveTo(-w, -front);
  for (let i = -n; i <= n; i++) { const p = railAt((i / n) * e, 0.13); s.lineTo(p.x, -p.z); }
  s.lineTo(w, -front);
  const g = new ShapeGeometry(s, 1);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, k = STAGE_RIG.deck.uvPerM;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * k, p.getZ(i) * k);
  return g;
}

/** Drehpunkt der Flagge: Mitte ihres Lieks am Stock */
const FLAG_PIVOT = [railAt(DECK.staff.at * DECK.seg).x, 2.4] as const;
const Y = new Vector3(0, 1, 0);
const pose = (g: BufferGeometry, x: number, y: number, z: number, ry: number, s = 1) => g.clone().applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(Y, ry), new Vector3(s, s, s)));
const merged = (list: BufferGeometry[]): BufferGeometry => { const g = mergeGeometries(list, false) as BufferGeometry; for (const x of list) x.dispose(); return g; };

/** Was die Bühne dem Set leiht: Boden (Netz, Material), Programm des Hintergrunds */
export interface DeckHost { floor: Mesh; backdrop(uniforms: Record<string, { value: unknown }>): ShaderMaterial; decalUniforms(): Record<string, { value: unknown }> }

export class DeckSet {
  readonly group = new Group();
  private readonly mats: MeshToonMaterial[] = [];
  private readonly geos: BufferGeometry[] = [];
  private readonly dots: Texture[] = [];
  private readonly deck: MeshToonMaterial;
  private readonly lamp: MeshToonMaterial;
  private readonly glass: MeshToonMaterial;
  private readonly cargo: Mesh;
  private readonly mirror: Group = new Group();
  private readonly flag: Mesh;
  private readonly shadeMat: ShaderMaterial;
  private readonly shadeU: Record<string, { value: unknown }>;
  private readonly oldFloor: BufferGeometry;
  private t = 0;

  constructor(private readonly kit: DeckKit, private readonly host: DeckHost) {
    const { geo, tex } = kit;
    this.group.name = 'editor-deck';
    // Bauart der Decksplanken (gleicher Programm-Schlüssel, vgl. `EditorStage.floorMat` und `cryptMat`)
    const mat = (map: Texture, normalMap: Texture, orm: Texture, color = 0xffffff, emissive = 0x000000, envK = 0.6, rough = 1, metalness = 1) => {
      const m = toon({ color, map, normalMap, normalFlipY: true, roughnessMap: orm, metalnessMap: orm, surface: 'plain', side: DoubleSide, roughness: rough, metalness, rim: 0, real: 1, relief: 0, cavity: 0, envK, unique: true, emissive }) as MeshToonMaterial;
      this.mats.push(m);
      return m;
    };
    this.deck = mat(tex.col, tex.nrm, tex.orm);
    this.lamp = mat(tex.col, tex.nrm, tex.orm, 0xffffff, 0xffffff);
    const inlay = mat(tex.cCol, tex.cNrm, tex.cOrm);
    // Spiegelglas: zeigt den unscharfen Hafen der Bühne; Relief und Rauheit als 1 × 1-Karten (gleiche Bauart wie die übrigen)
    const dot = (r: number, g: number, b: number) => { const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; this.dots.push(t); return t; };
    this.glass = mat(tex.sonne, dot(128, 128, 255), dot(255, 255, 255), 0xcfd8e2, 0x000000, 1, 0.08, 0);
    const put = (g: BufferGeometry, m: MeshToonMaterial, parent: Group = this.group, own = true) => {
      if (own) this.geos.push(g);
      const x = new Mesh(g, m);
      x.receiveShadow = true;
      parent.add(x);
      return x;
    };
    const place = (p: DeckPiece) => pose(geo[p.m as PartName], p.x, p.y, p.z, p.ry, p.s ?? 1);
    // feste Aufbauten in einem Netz: Handlauf, Pfosten, Wanten, Balustraden, Laternen, Kleinteile
    put(merged([geo.fix.clone(), ...railSegments().map((p) => pose(geo.balustrade, p.x, 0, p.z, p.ry)), ...lanternSpots().map((p) => pose(geo.lantern, p.x, p.y, p.z, p.ry)), ...DECK_PIECES.filter((p) => !p.when).map(place)]), this.deck);
    put(merged(lanternSpots().map((p) => pose(geo.lampglass, p.x, p.y, p.z, p.ry))), this.lamp);
    this.cargo = put(merged(DECK_PIECES.filter((p) => p.when === 'plain').map(place)), this.deck);
    const M = DECK_PIECES.find((p) => p.when === 'mirror')!;
    put(place(M), this.deck, this.mirror);
    put(pose(geo.mirrorglass, M.x, M.y, M.z, M.ry), this.glass, this.mirror);
    this.group.add(this.mirror);
    this.flag = put(geo.flag, this.deck, this.group, false);
    // Kompass-Einlage: 2 mm über den Planken, Norden zeigt nach achtern
    const cg = new CircleGeometry(DECK.compass, 96);
    cg.rotateX(-Math.PI / 2);
    const cp = cg.attributes.position, cu = cg.attributes.uv, q = 507 / 1024 / DECK.compass;
    for (let i = 0; i < cp.count; i++) cu.setXY(i, 0.5 + cp.getX(i) * q, 0.5 + cp.getZ(i) * q);
    put(cg, inlay).position.y = 0.002;
    // Schatten der Aufbauten und Lichtschein der Laternen auf den Planken
    const [x0, z0, x1, z1] = DECK.shade, sg = new PlaneGeometry(x1 - x0, z1 - z0);
    sg.rotateX(Math.PI / 2);
    const sp = sg.attributes.position, su = sg.attributes.uv;
    for (let i = 0; i < sp.count; i++) su.setXY(i, (sp.getX(i) + (x1 - x0) / 2) / (x1 - x0), (sp.getZ(i) + (z1 - z0) / 2) / (z1 - z0));
    this.geos.push(sg);
    this.shadeU = host.decalUniforms();
    this.shadeU.plate.value = tex.shade;
    this.shadeMat = host.backdrop(this.shadeU);
    this.shadeMat.side = BackSide;
    this.shadeMat.blending = CustomBlending;
    this.shadeMat.blendSrc = OneFactor;
    this.shadeMat.blendDst = OneMinusSrcAlphaFactor;
    const shade = new Mesh(sg, this.shadeMat);
    shade.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
    shade.renderOrder = -900;
    this.group.add(shade);
    this.oldFloor = host.floor.geometry;
    host.floor.geometry = deckShape();
    this.setMirror(false);
  }

  /** Kapitänsspiegel statt Ladung (Editor aus der Kajüte geöffnet) */
  setMirror(on: boolean) { this.mirror.visible = on; this.cargo.visible = !on; }

  setLight(l: StageLight) {
    const D = DECK_LIGHT[l];
    this.deck.color.setHex(D.tint);
    this.lamp.emissive.setHex(D.lamp[0]);
    this.lamp.emissiveIntensity = D.lamp[1];
    (this.shadeU.plateU.value as { set(x: number, y: number, z: number, w: number): void }).set(-1, D.shade, D.pool, 0);
    this.glass.map = this.kit.tex[l];
  }

  /** leises Schwingen der Flagge um ihren Stock */
  update(dt: number) {
    this.t += dt;
    const a = Math.sin(this.t * 0.9) * 0.012 + Math.sin(this.t * 0.53 + 1) * 0.007, s = Math.sin(a), c = Math.cos(a), [px, py] = FLAG_PIVOT;
    this.flag.rotation.z = a;
    this.flag.position.set(px - (c * px - s * py), py - (s * px + c * py), 0);
  }

  /** Bühne wieder leer (Netze und Materialien des Sets frei; Kartensatz und Vorlagen gehören dem Pool) */
  dispose() {
    this.group.removeFromParent();
    this.host.floor.geometry.dispose();
    this.host.floor.geometry = this.oldFloor;
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.dots) t.dispose();
    this.shadeMat.dispose();
  }
}
