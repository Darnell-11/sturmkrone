// 4.9.6d – Hafen-Umbau Ankerglück (echte Oberflächen, Meshy-Modelle aus dem Pool, Küste)
//
// Aufstellung beim Stadtbau (vor dem Hauptmenü, ohne Datei): `layoutHarbor496d` legt Orte und Kollider fest – Fässer, Kisten und Poller auf
// dem Steg (eigene Steg-Hindernisse, `IslandGround.pierBlockers`), Kisten und Kanonen am Kai, Küstenfelsen und Klippen in der Bucht, ein halb
// versunkenes Wrack am Buchtrand, Treibholz, Stämme und Wurzeln am Strand, der Ziehbrunnen neben der Schmiede. Löwenbrunnen und Schmiede setzt
// `buildTown` selbst (sie ersetzen den alten Brunnen und die alte Schmiede am selben Ort). Deterministisch mit eigenem Zufall – die
// Zufallsfolge der Stadt bleibt unberührt.
//
// Darstellung nach dem Hauptmenü: `loadHarbor496d` lädt die 12 Modelle (headless gebaut von tools/blender/harbor496d/build_harbor496d.py:
// reduziert, gebacken, Meter-Maßstab, Drehpunkt unten mittig, Vorderseite +z) und die Poly-Haven-Oberflächen (scripts/textures/
// build_harbor_textures.py) über den AssetStreamingPool; `applyHarbor496d` hängt alles als Instanz-Netze an die Stadt (ein Programm für alle
// Modelle), blendet die alten Platzhalter aus, tauscht Steg- und Pflaster-Material (gleiche Karten-Belegung = gleiche Programme) und meldet die
// echten Oberflächen der Bauten an (`setRealSurfaces`: nur Uniforms). Das Wasser des Löwenbrunnens baut `buildLionFountainWater` (world/fountain.ts,
// gleicher Effekt-Shader wie der alte Brunnen: kein neues Programm). Nichts davon liegt im Vorab-Paket des Service Workers.

import {
  Color, Euler, Group, InstancedMesh, Matrix4, NoColorSpace, Quaternion, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3,
  type BufferGeometry, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type Texture,
} from 'three';
import { preload } from '../core/preload';
import { assetPool, geometryBytes } from '../core/assetStreamingPool';
import { cloneToon, setRealSurfaces, toon, type RealKind, type RealSurface } from '../render/toon';
import { buildLionFountainWater } from './fountain';
import { boxBlocker, type Blocker, type WalkIsland } from './islandGround';

const BASE = `${import.meta.env.BASE_URL}assets/world/harbor_496d/`;

export type HarborAsset = 'brunnen' | 'fels' | 'wrack' | 'treibholz' | 'baumstamm' | 'wurzel' | 'schmiede' | 'fass' | 'kiste' | 'kanone' | 'poller' | 'fontaene';
export const HARBOR_ASSETS: readonly HarborAsset[] = ['brunnen', 'fels', 'wrack', 'treibholz', 'baumstamm', 'wurzel', 'schmiede', 'fass', 'kiste', 'kanone', 'poller', 'fontaene'];

/** Maße der Modelle in Metern: Breite (x), Tiefe (z), Höhe (Blender-Bericht qa_tmp/496d/assets/report.json; Drehpunkt unten mittig) */
export const HARBOR_DIMS: Record<HarborAsset, readonly [number, number, number]> = {
  brunnen: [2.43, 1.65, 2.6], fels: [3.21, 3.22, 3.0], wrack: [30, 13.38, 19.93], treibholz: [3.14, 3.2, 1.78], baumstamm: [3.8, 2.5, 1.84],
  wurzel: [2.6, 1.77, 1.62], schmiede: [9.07, 10.03, 6.2], fass: [0.875, 0.875, 1.0], kiste: [0.94, 0.94, 0.9], kanone: [2.42, 1.27, 1.3], poller: [1.32, 1.2, 1.6],
  fontaene: [4.4, 4.4, 3.84],
};

/** Zahlen des Umbaus (Maßstäbe, Abstände, Tönungen) */
export const HARBOR = {
  /** Schmiede: 92 % der Modellgröße (8,3 × 9,2 × 5,7 m) – passt in den Platz der alten Schmiede zwischen Ringstraße und Häusern */
  forgeScale: 0.92,
  /** Glut der Esse im Modellraum (gemessen an den glühenden Texeln der Farbkarte, glTF-Achsen) */
  forgeHearth: [0.18, 1.06, -1.82] as const,
  /** Ziehbrunnen: 125 % (3,0 × 2,1 × 3,25 m) und sein Kollider; steht seit dem Löwenbrunnen am Platzrand vor der Schmiede – Wunschorte relativ zur
   *  Stadtmitte, um jeden wird im Umkreis von 4 m der erste freie Ort gesucht (keine Wand, keine Straße) */
  wellScale: 1.25,
  wellR: 1.75,
  wellSpots: [[24, 10], [22, -5], [-18, 6], [16, -10]] as const,
  /** Löwenbrunnen in der Platzmitte: Kollider (Achteck 4,4 m, Eckpfosten bis 2,38 m – mit dem Figurenradius dicht) */
  fountainR: 2.3,
  /** Kanonen-Rohr zeigt im Modell nach −x: Drehung, damit es aufs Meer (−z der Stadt) zeigt */
  cannonYaw: -Math.PI / 2,
  /** Steg: Höhe der Bohlen, halbe Breite */
  pierY: 1.65, pierHw: 2.5,
  /** Wiese (Decke, Hang) und Strand der Hafeninsel: gedecktes Oliv statt Neon-Grün, warmer Sand statt fast Weiß */
  meadow: '#7E8650', meadow2: '#747C48', sand: '#E2D2AC',
  /** Tönung (Endmittel der Farbe, linear) für Steg-Bohlen und Pflaster */
  plankTint: '#958069', cobbleTint: '#9C9486',
  /** Rauheit wie 4.9.6c-3 (trockenes Holz und Pflaster matt): Ziel-Mittel ÷ Mittel der Rauheitskarte */
  plankRough: 0.82,
  /** Pflaster wie `COBBLE_ROUGH` in town.ts (0,84) */
  cobbleRough: 0.84,
  /** Relieftiefe (m) der Projektions-Sätze an Bauten */
  depth: { stein: 0.03, putz: 0.004, ziegel: 0.025, schiefer: 0.012, balken: 0.006 } as Record<RealKind, number>,
} as const;

export interface HarborPlace { kind: HarborAsset; x: number; y: number; z: number; yaw: number; s: number; roll: number; pitch: number }

export interface HarborLayout {
  places: HarborPlace[];
  /** Hindernisse auf dem Steg und am Wrack (die Welt trägt sie in `IslandGround.pierBlockers` ein: gelten auch über dem Wasser) */
  pierBlockers: Blocker[];
  /** Wrack als Hindernis für Schiffe (`IslandGround.shipBlockers`) */
  shipBlockers: Blocker[];
  /** alte Platzhalter (Schmiede, Brunnen, Steg-Kisten): bleiben stehen, bis die Modelle da sind */
  old: Object3D[];
  /** Material der Steg-Bohlen und die Pflaster-Materialien (Straßen, Platz) zum Tauschen */
  plank: Material | null;
  cobbles: Material[];
  /** Kollider des alten Brunnens (schrumpft beim Tausch auf den Löwenbrunnen) */
  fountainBlocker: Blocker | null;
  /** Rauch der Esse und Glut-Kugel (wandern beim Tausch zum Schornstein bzw. in die Esse) */
  smoke: Vector3 | null;
  glow: Object3D | null;
}

export interface HarborSite {
  cx: number; cz: number; r: number;
  /** Höhe des Geländes (Welt, ohne Ersatzwert: über dem Meer negativ) */
  seabed: (x: number, z: number) => number;
  walk: WalkIsland;
  /** Abstand eines Stadtpunkts (relativ zur Mitte) zur nächsten Straße (Rand) */
  streetDist: (x: number, z: number) => number;
}

/** Fester Zufall (LCG) des Hafen-Umbaus */
function rand(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * Orte und Kollider des Umbaus (Weltkoordinaten). Prüft gegen alle Hindernisse, die die Stadt bis hierher eingetragen hat, gegen Straßen und
 * gegeneinander; was keinen Platz findet, entfällt (kein Ding steht in einer Wand oder auf einer Straße).
 */
export function layoutHarbor496d(site: HarborSite, out: HarborLayout): void {
  const { cx, cz, r, seabed, walk } = site;
  const rnd = rand(4960);
  const used: [number, number, number][] = [];
  const put = (kind: HarborAsset, x: number, y: number, z: number, yaw: number, s: number, roll = 0, pitch = 0) => {
    out.places.push({ kind, x, y, z, yaw, s, roll, pitch });
  };
  /** frei für einen Kreis (rr) auf Land: keine Hindernisse, keine Straße, nichts schon Gestelltes */
  const free = (x: number, z: number, rr: number, street = true) => {
    for (const b of walk.blockers) if (Math.hypot(x - b.x, z - b.z) < b.r + rr + 0.35) return false;
    for (const [ux, uz, ur] of used) if (Math.hypot(x - ux, z - uz) < ur + rr + 0.3) return false;
    if (street && site.streetDist(x - cx, z - cz) < rr + 0.5) return false;
    return true;
  };
  /** tiefster Bodenpunkt unter einer Grundfläche (nichts schwebt am Hang) */
  const floor = (x: number, z: number, rr: number) => {
    let m = seabed(x, z);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; m = Math.min(m, seabed(x + Math.cos(a) * rr, z + Math.sin(a) * rr)); }
    return m;
  };

  // ---- Ziehbrunnen: neben der offenen Front der Schmiede (Platzmitte gehört dem Löwenbrunnen), erster freier Ort ----
  well: for (const [ax, az] of HARBOR.wellSpots) {
    for (let d = 0; d <= 4; d++) {
      for (let k = 0; k < (d ? 8 : 1); k++) {
        const lx = ax + Math.cos((k * Math.PI) / 4) * d, lz = az + Math.sin((k * Math.PI) / 4) * d;
        const x = cx + lx, z = cz + lz, rr = HARBOR.wellR;
        if (!free(x, z, rr)) continue;
        const y = floor(x, z, 1.2);
        if (y < 0.3) continue;
        put('brunnen', x, y, z, Math.atan2(-lx, -lz), HARBOR.wellScale);
        walk.blockers.push({ x, z, r: rr });
        used.push([x, z, rr]);
        break well;
      }
    }
  }

  // ---- Steg: Poller an den Kanten, Kisten- und Fass-Gruppen (Steg nach Süden, Bohlen auf 1,65 m, 80 m lang, siehe buildTown).
  // Die letzten 14 m vor der Spitze bleiben frei: dort setzt die Gangway eines anlegenden Schiffs auf (`searchBerth`: Landestelle 4 m vor der Spitze)
  const py = HARBOR.pierY, pz0 = cz - r + 5;
  for (let i = 0; i < 5; i++) {
    const side = i % 2 ? -1 : 1;
    const x = cx + side * (HARBOR.pierHw - 0.55), z = pz0 - 14 - i * 12;
    put('poller', x, py, z, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0.85);
    out.pierBlockers.push({ x, z, r: 0.5, top: py + 1.6 * 0.85 });
  }
  const cluster = (x: number, y: number, z: number, yaw: number, pier: boolean) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const [ax, az] = at(0, -0.55), [bx, bz] = at(0, 0.55), [fx, fz] = at(0.15, 1.6);
    put('kiste', ax, y, az, yaw + 0.08, 1.05);
    put('kiste', bx, y, bz, yaw - 0.1, 1.0);
    put('kiste', (ax + bx) / 2, y + 0.9 * 1.02, (az + bz) / 2, yaw + 0.45, 0.95);
    put('fass', fx, y, fz, rnd() * 6.28, 1.0);
    // zwei Kreise (Kistenstapel, Fass) statt eines großen: der Weg daneben bleibt breit
    const k1: Blocker = { x: (ax + bx) / 2, z: (az + bz) / 2, r: 0.95, top: y + 1.85 };
    const k2: Blocker = { x: fx, z: fz, r: 0.5, top: y + 1.0 };
    if (pier) out.pierBlockers.push(k1, k2); else walk.blockers.push(k1, k2);
    used.push([(ax + fx) / 2, (az + fz) / 2, 1.5]);
  };
  cluster(cx - 1.45, py, pz0 - 8, 0.05, true);
  cluster(cx + 1.45, py, pz0 - 31, -0.08, true);
  cluster(cx - 1.45, py, pz0 - 45, 0.1, true);
  for (const [dx, dz] of [[1.6, -57], [1.45, -58.2], [-1.6, -56]] as const) {
    put('fass', cx + dx, py, pz0 + dz, rnd() * 6.28, 1.0);
    out.pierBlockers.push({ x: cx + dx, z: pz0 + dz, r: 0.48, top: py + 1.0 });
  }

  // ---- Kai: Kisten und Fässer am Stegfuß, Kanonen vor der Hafenmauer (zeigen aufs Meer) ----
  for (const [lx, lz, yaw] of [[-5.5, -r + 9.5, 0.2], [6.2, -r + 10.5, -0.3], [-16, -r + 4.5, 0.6], [17.5, -r + 5, -0.5]] as const) {
    const x = cx + lx, z = cz + lz;
    if (!free(x, z, 2.2)) continue;
    const y = floor(x, z, 1.3);
    if (y < 0.3) continue;
    cluster(x, y, z, yaw, false);
  }
  for (const lx of [-15, -21.5, 15.5, 22]) {
    const x = cx + lx, z = cz - r + 11.5;
    if (!free(x, z, 1.5)) continue;
    const y = floor(x, z, 1.0);
    if (y < 0.3) continue;
    put('kanone', x, y, z, HARBOR.cannonYaw + Math.PI / 2 + (rnd() - 0.5) * 0.12, 1.0);
    walk.blockers.push({ x, z, r: 1.2, low: 1.3 });
    used.push([x, z, 1.3]);
  }

  // ---- Küste: Uferlinie auf Strahlen in Richtung der Bucht (Steg zeigt nach −z) ----
  interface Shore { th: number; x: number; z: number; dx: number; dz: number; d: number }
  const shore: Shore[] = [];
  for (let th = -1.5; th <= 1.5; th += 0.04) {
    const dx = Math.sin(th), dz = -Math.cos(th);
    let d = r * 0.6;
    while (d < r * 1.4 && seabed(cx + dx * d, cz + dz * d) > 0.2) d += 0.75;
    if (d >= r * 1.4 || d <= r * 0.6) continue;
    const x = cx + dx * d, z = cz + dz * d;
    // Steg und Kai bleiben frei
    if (Math.abs(x - cx) < 20 && z < cz) continue;
    shore.push({ th, x, z, dx, dz, d });
  }
  const at = (th: number) => shore.reduce((b, s) => (Math.abs(s.th - th) < Math.abs(b.th - th) ? s : b), shore[0]);
  if (shore.length < 8) return;

  // Wrack: am östlichen Buchtrand, halb versunken im Flachwasser, längs der Küste mit etwas Schlagseite
  {
    const s = at(0.62), k = 0.88;
    const x = s.x + s.dx * 9, z = s.z + s.dz * 9;
    const y = Math.min(seabed(x, z), -1.2) - 2.4;
    // Länge des Modells liegt auf x: längs der Küste (Tangente der Uferlinie)
    const yaw = Math.atan2(s.dx, s.dz) + 0.35;
    put('wrack', x, y, z, yaw, k, 0.26, -0.09);
    used.push([x, z, 14]);
    const L = HARBOR_DIMS.wrack[0] * k, B = HARBOR_DIMS.wrack[1] * k;
    const ux = Math.cos(yaw), uz = -Math.sin(yaw);
    for (const f of [-0.36, -0.12, 0.12, 0.36]) out.pierBlockers.push({ x: x + ux * f * L, z: z + uz * f * L, r: B * 0.3 });
    out.shipBlockers.push(boxBlocker(x, z, L * 0.9, B * 0.7, yaw));
  }

  // Felsen: Gruppen entlang der Uferlinie, an den Flanken der Bucht große Klippen
  const rockAt = (x: number, z: number, s: number, sink: number) => {
    const g = seabed(x, z);
    const y = g - HARBOR_DIMS.fels[2] * s * sink;
    put('fels', x, y, z, rnd() * 6.28, s, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3);
    used.push([x, z, 1.5 * s]);
    if (g > -1.2) walk.blockers.push({ x, z, r: 1.25 * s });
  };
  for (const th of [-1.32, -1.16, 1.18, 1.36]) {
    const s = at(th);
    const k = 1.9 + rnd() * 0.7;
    const x = s.x + s.dx * (1 + rnd() * 3), z = s.z + s.dz * (1 + rnd() * 3);
    if (!free(x, z, 1.5 * k, false)) continue;
    rockAt(x, z, k, 0.28);
  }
  for (const th of [-1.0, -0.82, -0.64, -0.46, -0.32, 0.3, 0.44, 0.86, 1.0]) {
    const s = at(th);
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const k = 0.4 + rnd() * 0.85;
      const along = (rnd() - 0.5) * 7, out2 = -1.5 + rnd() * 5;
      const x = s.x - s.dz * along + s.dx * out2, z = s.z + s.dx * along + s.dz * out2;
      if (!free(x, z, 1.4 * k, false)) continue;
      rockAt(x, z, k, 0.3);
    }
  }

  // Strandgut oberhalb der Wasserlinie: Treibholz, Stämme, Wurzeln
  const beach: [HarborAsset, number, number, number][] = [
    ['treibholz', -0.9, 0.95, 0.8], ['treibholz', -0.55, 1.0, 0.6], ['treibholz', 0.55, 0.9, 0.8], ['treibholz', 1.1, 1.05, 0.6],
    ['baumstamm', -0.72, 0.9, 1.0], ['baumstamm', 0.98, 0.85, 1.0], ['wurzel', -1.08, 1.0, 1.1], ['wurzel', 0.38, 0.95, 1.1], ['wurzel', 0.78, 1.0, 1.1],
  ];
  for (const [kind, th, k, low] of beach) {
    const s = at(th);
    for (let tries = 0; tries < 5; tries++) {
      const back = 2.5 + rnd() * 5, along = (rnd() - 0.5) * 6;
      const x = s.x - s.dx * back - s.dz * along, z = s.z - s.dz * back + s.dx * along;
      const g = seabed(x, z);
      const rr = Math.max(HARBOR_DIMS[kind][0], HARBOR_DIMS[kind][1]) * 0.42 * k;
      if (g < 0.15 || g > 2.2 || !free(x, z, rr)) continue;
      put(kind, x, floor(x, z, rr * 0.6) - 0.08, z, rnd() * 6.28, k * (0.9 + rnd() * 0.2));
      walk.blockers.push({ x, z, r: rr * 0.8, low });
      used.push([x, z, rr]);
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// Laden (nach dem Hauptmenü)
// ---------------------------------------------------------------------------------------------------------------------------------------

interface ModelPart { geo: BufferGeometry; mat: Material }
interface SetInfo { size: number; gain: number; rough: number; uv: boolean }
export interface HarborAssets {
  models: Map<HarborAsset, ModelPart[]>;
  surfaces: Partial<Record<RealKind, RealSurface>>;
  plank: Material;
  cobble: Material;
  textures: Texture[];
  /** Kamin der Schmiede im Modellraum (Mitte der höchsten Eckpunkte abseits des Firsts) */
  chimney: Vector3;
  bytes: number;
}

const texLoader = new TextureLoader();
async function tex(name: string, color: boolean): Promise<Texture> {
  const t = await texLoader.loadAsync(`${BASE}tex/${name}.webp`);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Modell als Teile (Geometrie in Modellraum, Material als Welt-Material über `toon`) */
async function model(id: HarborAsset): Promise<ModelPart[]> {
  const g = await preload.loader.loadAsync(`${BASE}${id}.glb`);
  g.scene.updateMatrixWorld(true);
  const parts: ModelPart[] = [];
  g.scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    const src = m.material as MeshStandardMaterial;
    const mat = toon({
      color: '#ffffff', map: src.map, normalMap: src.normalMap, normalScale: Math.abs(src.normalScale?.x ?? 1), normalFlipY: (src.normalScale?.y ?? 1) < 0,
      roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, roughness: 1, metalness: src.metalnessMap ? 1 : 0,
    });
    parts.push({ geo, mat });
  });
  return parts;
}

/** Kamin: höchste Eckpunkte abseits des Firsts (|x| > 1 m) – Rauch steigt dort auf */
function chimneyOf(parts: ModelPart[]): Vector3 {
  let top = 0;
  for (const p of parts) { p.geo.computeBoundingBox(); top = Math.max(top, p.geo.boundingBox!.max.y); }
  const c = new Vector3();
  let n = 0;
  for (const p of parts) {
    const a = p.geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const y = a.getY(i), x = a.getX(i);
      if (y > top * 0.9 && Math.abs(x) > 1) { c.x += x; c.y += y; c.z += a.getZ(i); n++; }
    }
  }
  return n ? c.multiplyScalar(1 / n) : new Vector3(2, top, -2);
}

/** Alles des Hafen-Umbaus laden (einmal, gehalten: Ankerglück ist angeheftet). `lite`: Steg und Pflaster in 1K */
export function loadHarbor496d(lite: boolean): Promise<HarborAssets> {
  return assetPool.get('harbor496d', async () => {
    const sets = await (await fetch(`${BASE}tex/sets.json`)).json() as Record<string, SetInfo>;
    const sfx = lite ? '_1k' : '';
    const [models, surf, uvTex] = await Promise.all([
      Promise.all(HARBOR_ASSETS.map(async (id) => [id, await model(id)] as const)),
      Promise.all((['stein', 'putz', 'ziegel', 'schiefer', 'balken'] as RealKind[]).map(async (k) => [k, await tex(`${k}_c`, true), await tex(`${k}_m`, false)] as const)),
      Promise.all([tex(`planken_c${sfx}`, true), tex(`planken_n${sfx}`, false), tex('planken_m', false), tex(`pflaster_c${sfx}`, true), tex(`pflaster_n${sfx}`, false), tex('pflaster_m', false)]),
    ]);
    const surfaces: Partial<Record<RealKind, RealSurface>> = {};
    const textures: Texture[] = [...uvTex];
    for (const [k, c, m] of surf) {
      const si = sets[k];
      surfaces[k] = { color: c, ormh: m, size: si.size, gain: si.gain, rough: si.rough, depth: HARBOR.depth[k] };
      textures.push(c, m);
    }
    // Steg: Bohlen quer über den Steg (Texturkoordinaten des Decks: 1 Einheit = 4 m quer, 2,56 m längs, siehe `deckUV`)
    const [pc, pn, pm, cc, cn, cm] = uvTex;
    const sp = sets.planken, sc = sets.pflaster;
    for (const t of [pc, pn, pm]) t.repeat.set(4 / sp.size, 2.56 / sp.size);
    // Pflaster: Straßen und Platz haben 1 Einheit = 3 m
    for (const t of [cc, cn, cm]) t.repeat.set(3 / sc.size, 3 / sc.size);
    const plank = toon({
      color: new Color(HARBOR.plankTint).multiplyScalar(sp.gain), map: pc, puddles: 0.6, normalMap: pn, normalScale: 1,
      aoMap: pm, aoMapIntensity: 1, roughnessMap: pm, roughness: HARBOR.plankRough / sp.rough,
    });
    const cobble = toon({
      color: new Color(HARBOR.cobbleTint).multiplyScalar(sc.gain), map: cc, side: 2, puddles: 1, normalMap: cn, normalScale: 1.1,
      aoMap: cm, aoMapIntensity: 1, roughnessMap: cm, roughness: HARBOR.cobbleRough / sc.rough,
    });
    const map = new Map<HarborAsset, ModelPart[]>(models);
    let bytes = 0;
    for (const parts of map.values()) for (const p of parts) bytes += geometryBytes(p.geo as never);
    for (const t of textures) { const im = t.image as { width?: number; height?: number }; bytes += (im.width ?? 0) * (im.height ?? 0) * 4 * 1.33; }
    return { models: map, surfaces, plank, cobble, textures, chimney: chimneyOf(map.get('schmiede') ?? []), bytes };
  }, { scope: 'harbor', pin: true, bytes: (a) => a.bytes });
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// Einbau in die Stadt
// ---------------------------------------------------------------------------------------------------------------------------------------

export interface HarborHost {
  /** Programme vorübersetzen (Renderer.warmObjectAsync) */
  warm: ((o: Object3D) => Promise<void>) | null;
  /** Textur jetzt hochladen (Renderer.uploadTexture) */
  upload: ((t: Texture) => void) | null;
}

const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(0, 0, 0, 'YXZ'), _p = new Vector3(), _s = new Vector3();

/**
 * Modelle als Instanz-Netze an die Stadt hängen (alle in EINEM Programm: gleiche Karten-Belegung, immer instanziert), Platzhalter ausblenden,
 * Steg und Pflaster tauschen, echte Oberflächen anmelden. Gibt die neue Gruppe zurück (gehört zur Stadt, wird nie abgebaut).
 */
export async function applyHarbor496d(townGroup: Group, lay: HarborLayout, a: HarborAssets, host: HarborHost): Promise<Group> {
  const g = new Group();
  g.name = 'hafen496d';
  const byKind = new Map<HarborAsset, HarborPlace[]>();
  for (const p of lay.places) (byKind.get(p.kind) ?? byKind.set(p.kind, []).get(p.kind)!).push(p);
  for (const [kind, list] of byKind) {
    for (const part of a.models.get(kind) ?? []) {
      const im = new InstancedMesh(part.geo, part.mat, list.length);
      list.forEach((p, i) => {
        _e.set(p.pitch, p.yaw, p.roll);
        _q.setFromEuler(_e);
        _m.compose(_p.set(p.x, p.y, p.z), _q, _s.setScalar(p.s));
        im.setMatrixAt(i, _m);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = true;
      im.receiveShadow = true;
      im.userData.noOutline = true;
      im.name = `hafen496d:${kind}`;
      g.add(im);
    }
  }
  // Wasser des Löwenbrunnens (gleiche Lage wie das Modell)
  const fp = lay.places.find((p) => p.kind === 'fontaene');
  if (fp) {
    const w = buildLionFountainWater();
    w.position.set(fp.x, fp.y, fp.z);
    w.rotation.y = fp.yaw;
    w.scale.setScalar(fp.s);
    g.add(w);
  }
  for (const t of a.textures) host.upload?.(t);
  townGroup.add(g);
  g.updateMatrixWorld(true);
  if (host.warm) await host.warm(g);
  // Platzhalter aus, Kollider des alten Brunnens auf den Löwenbrunnen
  for (const o of lay.old) o.visible = false;
  if (lay.fountainBlocker) lay.fountainBlocker.r = HARBOR.fountainR;
  // Glut in die Esse, Rauch an den Kamin der Schmiede
  const forge = lay.places.find((p) => p.kind === 'schmiede');
  if (forge) {
    const c = Math.cos(forge.yaw), s = Math.sin(forge.yaw);
    const loc = (lx: number, ly: number, lz: number, v: Vector3) => v.set(forge.x + (lx * c + lz * s) * forge.s, forge.y + ly * forge.s, forge.z + (-lx * s + lz * c) * forge.s);
    if (lay.glow) {
      // die Glut hing als Kind an der alten Schmiede (deren Lage und Drehung): in die Stadtgruppe umhängen, dann in die Esse setzen
      townGroup.updateMatrixWorld(true);
      townGroup.attach(lay.glow);
      const [hx, hy, hz] = HARBOR.forgeHearth;
      townGroup.worldToLocal(loc(hx, hy, hz, lay.glow.position));
      lay.glow.scale.setScalar(0.45);
      lay.glow.updateMatrixWorld(true);
    }
    if (lay.smoke) loc(a.chimney.x, a.chimney.y + 0.3, a.chimney.z, lay.smoke);
  }
  // Steg-Bohlen und Pflaster: Netze der Stadt mit dem alten Material bekommen das neue (Tiefenverschiebung je Pflasterfläche bleibt)
  const cob = new Map<Material, Material>();
  townGroup.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    if (lay.plank && m.material === lay.plank) m.material = a.plank;
    else if (lay.cobbles.includes(m.material)) {
      const old = m.material;
      let nm = cob.get(old);
      if (!nm) {
        nm = cloneToon(a.cobble);
        nm.polygonOffset = old.polygonOffset; nm.polygonOffsetFactor = old.polygonOffsetFactor; nm.polygonOffsetUnits = old.polygonOffsetUnits;
        cob.set(old, nm);
      }
      m.material = nm;
    }
  });
  setRealSurfaces(a.surfaces);
  return g;
}
