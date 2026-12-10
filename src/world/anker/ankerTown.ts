// Ankerglück 4.9.6e: die Hauptstadt-Insel im Spiel.
//
// Vor dem Hauptmenü (`ankerShell`): nur Daten und die grobe Silhouette aus dem Paket – Küste, Stege, Riff- und Felsnadel-Sperren, Wege der Bewohner.
// Nach dem Menü (`ankerBuild`): Hafen-Dateien (Modelle, echte Oberflächen, `terrain.bin`, `layout.json`), dann in Zeitscheiben das feine Gelände,
// die Stadt (ankerCity), die drei begehbaren Bauten (ankerHeroes), Ausstattung (ankerProps) und Leben (ankerLife). Alles hängt in EINER Gruppe
// an der Inselmitte (Inselkoordinaten = Koordinaten des Generators `data/ankerIsland.ts`).
import { AdditiveBlending, Color, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, Vector3, type Material, type Object3D, type Texture } from 'three';
import type { IslandDef } from '../../data/regions';
import { ANKER_LANES, ANKER_REEF, ANKER_SPOTS, type Lot } from '../../data/ankerIsland';
import { harborMaterial, setRealSurfaces, toon } from '../../render/toon';
import { rockForgeKind } from '../../graphics/pbrMaterialForge';
import type { Blocker, Deck, WalkIsland } from '../islandGround';
import type { Roof } from '../roofFields';
import type { GlowPlaced } from '../../render/glow';
import { HARBOR, type HarborAssets } from '../harbor496d';
import { ankerHeight, clearAnkerFloors, fineGround, setAnkerFine, sinkAnkerGround, type AnkerFine } from './ankerField';
import { Batch, splitByColor, Modules, seededOf } from './ankerGeo';
import { ankerCitySteps, cityMats, cityModules, type CityCtx } from './ankerCity';
import { edgeWallSteps, fortSteps } from './ankerFort';
import { heroSteps } from './ankerHeroes';
import { buildProps, floraSteps, propSteps, type PropsCtx } from './ankerProps';
import { buildBoats, buildCloth } from './ankerLife';
import { buildLionFountainWater } from '../fountain';
import { Scatter, type VegChunk } from '../vegetation';
import { ankerCoarseTerrain, ankerTerrainSteps, type AnkerTerrainMats } from './ankerTerrain';

const BASE = `${import.meta.env.BASE_URL}assets/world/harbor_496d/anker/`;

/** Gebackene Stadt-Daten (`layout.json`) */
export interface AnkerLayout {
  lots: (Lot & { poly: [number, number][]; ns: number })[];
  patios: { id: string; name: string; poly: [number, number][] }[];
  floors: Record<string, number>;
}

export interface AnkerTown {
  /** Wurzel an der Inselmitte */
  group: Group;
  /** Fenster und Laternen, die nur nachts leuchten */
  lights: Mesh[];
  /** Faji-Kristall (dreht sich) */
  crystal: Object3D | null;
  /** Schornsteine (Welt): feiner Rauch */
  smoke: Vector3[];
  /** Lichtquellen (Inselkoordinaten) für den Lichthof-Dienst */
  glows: GlowPlaced[];
  /** grobe Silhouette (bis das feine Gelände steht) */
  coarse: Group | null;
  /** Sperren für Schiffe (Welt): Felsnadeln, Riff, Wrack */
  shipBlockers: Blocker[];
  /** feines Gelände und Stadt stehen */
  ready: boolean;
  /** Kamera: Punkt (Inselkoordinaten) in einer Decke über Arkade oder Innenraum? */
  solid: ((lx: number, y: number, lz: number) => boolean) | null;
  /** je Bild: Wind, Flackern, Möwen */
  update: ((dt: number, clock: number, night: number, camX: number, camZ: number) => void) | null;
  /** Zahlen des Aufbaus (Prüfung) */
  stats: Record<string, number>;
  /** 4.9.6e-1c: Haustüren der Stadt (Prüfung) */
  doors?: AnkerDoor[];
  def: IslandDef;
}

/** Was der Aufbau nach dem Menü von der Welt braucht */
export interface AnkerHost {
  walk: WalkIsland;
  warm: ((o: Object3D) => Promise<void>) | null;
  upload: ((t: Texture) => void) | null;
  /** Bewuchs-Kacheln der Welt (Wind, Sichtweite) */
  addVeg: (chunks: VegChunk[]) => void;
  /** Hindernisse auf dem Hauptsteg (Poller, Ladung) */
  addPierBlockers: (list: Blocker[]) => void;
  /** Seehöhe (Welt) für die Fischerboote */
  seaHeight: (x: number, z: number) => number;
  /** Lichtquellen der Stadt anmelden */
  addGlows: (list: GlowPlaced[]) => void;
  /** Meer neu vermessen (Küstenabstand) */
  refreshSea: () => void;
}

/** Sammler des Aufbaus: Hindernisse, Laufdecks, Dachfelder und Lichter landen erst am Ende in der Welt */
export interface AnkerSink {
  blockers: Blocker[];
  decks: Deck[];
  roofs: Roof[];
  glows: GlowPlaced[];
  lights: Mesh[];
  smoke: Vector3[];
  /** Decken (Inselkoordinaten): zwischen y0 und y1 fest für die Kamera */
  ceilings: { poly: [number, number][]; y0: number; y1: number }[];
  /** Inselmitte (Welt) */
  ox: number; oz: number;
  /** 4.9.6e-1c: Haustüren (Inselkoordinaten, Schwelle, Außen-Normale, Stufen) für die Prüfung „keine schwebende Tür“ */
  doors?: AnkerDoor[];
  /** 4.9.6e-1c: wehende Flaggen (Mastspitze x, y, z, Richtung des Tuchs) */
  flags?: [number, number, number, number][];
}

/** Tür mit Zugang: Wangentreppen (`side` ±1) laufen an der Fassade entlang, `run` = Länge vom Podest-Mittelpunkt bis zum Treppenfuß */
export interface AnkerDoor { x: number; z: number; y: number; nx: number; nz: number; steps: number; rise: number; kind: string; side?: number; run?: number }

export const ANKER_COLORS = {
  /** Kalkfels des Grats (etwas dunkler als der Strandfels der kleinen Inseln) */
  rock: '#A9A08C',
  /** Dschungelboden */
  jungle: '#66793F',
  stone: '#BDB5A3',
} as const;

/** 4.9.6e-1c – Feinschliff der Böden (`harborMaterial`): Himmelslicht matt, Pflaster mit Farbspiel und nassen Flecken, Innenräume fast ohne Himmel */
export const HARBOR_GROUND = {
  cobble: { env: 0.45, ground: 1, wetRough: 0.2 },
  soft: { env: 0.48 },
  stone: { env: 0.45, grime: 0.5 },
  plank: { env: 0.5 },
  inside: { env: 0.2, peel: 0, grime: 0.25 },
} as const;

function sandMat(): Material {
  return toon({ color: HARBOR.sand, detail: 'sand', slopeRock: rockForgeKind('default'), slopeColor: ANKER_COLORS.rock, forge: 'sand', rim: 0.1, puddles: 0.75, vertexColors: true });
}
function grassMat(): Material {
  return toon({ color: ANKER_COLORS.jungle, detail: 'grass', slopeRock: rockForgeKind('default'), slopeColor: ANKER_COLORS.rock, forge: 'boden', rim: 0.35, puddles: 0.45 });
}

/** Wege der Bewohner (Welt): Gassen ohne Treppen und Pfad */
function walkways(def: IslandDef): { pts: [number, number][]; w: number }[] {
  return ANKER_LANES.filter((l) => !l.trail && !l.stairs).map((l) => ({ pts: l.pts.map((p) => [def.x + p[0], def.z + p[1]] as [number, number]), w: l.hw * 2 }));
}

/** Schiffs-Sperren (Welt): Felsnadeln als Quader, das Riff als Kette, das Wrack */
function shipBlockers(def: IslandDef): Blocker[] {
  const out: Blocker[] = [];
  for (const [x, z, h] of ANKER_SPOTS.stacks) { const r = 3.5 + h * 0.32; out.push({ x: def.x + x, z: def.z + z, r: r * 1.5, hw: r, hd: r, yaw: 0 }); }
  for (let i = 1; i < ANKER_REEF.length; i++) {
    const [ax, az] = ANKER_REEF[i - 1], [bx, bz] = ANKER_REEF[i], len = Math.hypot(bx - ax, bz - az);
    out.push({ x: def.x + (ax + bx) / 2, z: def.z + (az + bz) / 2, r: len / 2 + 6, hw: 5, hd: len / 2 + 2, yaw: Math.atan2(bx - ax, bz - az) });
  }
  const [wx, wz] = ANKER_SPOTS.wrack;
  out.push({ x: def.x + wx, z: def.z + wz, r: 12, hw: 5, hd: 9, yaw: 0.6 });
  return out;
}

/** Vor dem Menü: Gruppe, grobe Silhouette, Wege und Schiffs-Sperren (keine Datei) */
export function ankerShell(def: IslandDef, walk: WalkIsland): AnkerTown {
  const group = new Group();
  group.name = 'ankerglueck';
  group.position.set(def.x, 0, def.z);
  const coarse = ankerCoarseTerrain(sandMat(), grassMat());
  group.add(coarse);
  group.updateMatrixWorld(true);
  walk.walkways = walkways(def);
  return { group, lights: [], crystal: null, smoke: [], glows: [], coarse, shipBlockers: shipBlockers(def), ready: false, solid: null, update: null, stats: {}, def };
}

/** Sichtweite der Fassaden-Module (m) */
const MODULE_RANGE = 240;
function inPoly(P: readonly (readonly [number, number])[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const zi = P[i][1], zj = P[j][1];
    if (zi > z !== zj > z && x < ((P[j][0] - P[i][0]) * (z - zi)) / (zj - zi) + P[i][0]) c = !c;
  }
  return c;
}

const slice = () => new Promise<void>((r) => setTimeout(r, 0));
/** Generator in Zeitscheiben abarbeiten (höchstens `ms` am Stück, dann ein Bild Luft) */
export async function runSteps<T>(it: Generator<void, T>, ms = 5): Promise<T> {
  let t = performance.now();
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
    if (performance.now() - t > ms) { await slice(); t = performance.now(); }
  }
}

/** Dateien der Insel (nach dem Menü) */
export async function loadAnkerData(): Promise<{ fine: AnkerFine; layout: AnkerLayout; bytes: number }> {
  const [tb, lj] = await Promise.all([fetch(`${BASE}terrain.bin`).then((r) => { if (!r.ok) throw new Error('terrain.bin fehlt'); return r.arrayBuffer(); }), fetch(`${BASE}layout.json`).then((r) => r.text())]);
  return { fine: setAnkerFine(tb), layout: JSON.parse(lj) as AnkerLayout, bytes: tb.byteLength + lj.length };
}

/** Nach dem Menü: feines Gelände und Stadt bauen, grobe Silhouette ablösen */
export async function ankerBuild(town: AnkerTown, a: HarborAssets, host: AnkerHost): Promise<void> {
  clearAnkerFloors();
  const { fine, layout } = await loadAnkerData();
  const def = town.def;
  const sink: AnkerSink = { blockers: [], decks: [], roofs: [], glows: [], lights: [], smoke: [], ceilings: [], ox: def.x, oz: def.z, doors: [], flags: [] };
  // 4.9.6e-1c: Natursteinpflaster mit Farbspiel und nassen Flecken (aSkHv), mattes Himmelslicht
  const cobble = harborMaterial(a.cobble, HARBOR_GROUND.cobble);
  cobble.polygonOffset = true; cobble.polygonOffsetFactor = -2; cobble.polygonOffsetUnits = -4;
  setRealSurfaces(a.surfaces);
  const mats: AnkerTerrainMats = {
    sand: harborMaterial(sandMat(), HARBOR_GROUND.soft), grass: harborMaterial(grassMat(), HARBOR_GROUND.soft), cobble, cobSize: 3,
    stone: harborMaterial(toon({ color: ANKER_COLORS.stone, detail: 'stone' }), HARBOR_GROUND.stone),
  };
  // Platzpflaster (radial um den Löwenbrunnen, Treppen-Podeste): eigene Kopie mit stärkerem Versatz über dem Geländepflaster
  const cobbleR = harborMaterial(a.cobble, HARBOR_GROUND.cobble);
  cobbleR.polygonOffset = true; cobbleR.polygonOffsetFactor = -4; cobbleR.polygonOffsetUnits = -8;
  const root = new Group();
  root.name = 'anker:stadt';
  // Stadt: Häuser, Kontore, Hütten (Flächen je Material und Kachel, Module instanziert)
  const cm = cityMats(a.surfaces.stein);
  const ctx: CityCtx = { b: new Batch(96), lit: new Batch(96), mod: new Modules(96), sink, H: ankerHeight, lots: layout.lots, models: [] };
  // 4.9.6e-1b: Mauerfuß-Verschattung gegen das (noch nicht abgesenkte) feine Gelände
  ctx.b.ground = (x, z) => fineGround(fine, x, z);
  await runSteps(ankerCitySteps(ctx));
  const inLot = (x: number, z: number) => { for (const l of layout.lots) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inPoly(l.poly, x, z)) return true; return false; };
  await runSteps(edgeWallSteps(ctx.b, sink, ankerHeight, layout.lots, inLot));
  const fort = await runSteps(fortSteps(ctx.b, sink, ankerHeight, layout));
  // Taverne, Schmiede, Kathedrale (begehbar); Leuchtflächen und Lichtstrahlen in eigenen Netzen
  const glass = new Batch(0);
  const hero = await runSteps(heroSteps(ctx.b, glass, sink, ankerHeight, layout));
  // Ausstattung: Stege, Markt, Kai, Bastion, Lagune, Felsen, Höhle; Bewuchs
  // Arkaden, Innenräume und Wehrgänge stehen: Gelände darunter absenken (die Patios folgen in `propSteps`)
  sinkAnkerGround();
  const pc: PropsCtx = { B: ctx.b, G: glass, sink, H: ankerHeight, layout, rnd: seededOf('ankerglueck:props'), inLot, cannons: fort.cannons, anchor: fort.anchor, lanterns: fort.lanterns, bastion: fort.bastion, places: hero.props };
  const props = await runSteps(propSteps(pc));
  ctx.b.ground = null;
  const veg = new Scatter();
  await runSteps(floraSteps(veg, { ...pc, rnd: seededOf('ankerglueck:flora') }));
  // Geländenetz erst jetzt: es zeigt das abgesenkte Feld (Laufhöhe und Netz bleiben eins)
  root.add(await runSteps(ankerTerrainSteps(fine, mats)));
  const cloth = buildCloth(root, ctx.b, sink, ankerHeight, seededOf('ankerglueck:tuch'));
  // Innenräume: dieselben Oberflächen mit warmem Grundlicht (Laternen- und Kerzenschein; Uniform, kein neues Programm)
  // Innenräume: warmer Grundton, fast kein Himmelslicht (4.9.6e-1c: 0,2 – Kamin, Kerzen und Laternen tragen den Raum auch mittags)
  const warmOf = (m: Material, r: number, g: number, b: number): Material => { const c = harborMaterial(m as never, HARBOR_GROUND.inside) as Material & { emissive: Color }; c.emissive = new Color(r, g, b); return c; };
  const all: Record<string, Material> = {
    ...cm, putzI: warmOf(cm.putz, 0.15, 0.095, 0.045), steinI: warmOf(cm.stein, 0.07, 0.045, 0.02), holzI: warmOf(cm.holz, 0.06, 0.038, 0.016),
    terrakottaI: warmOf(cm.terrakotta, 0.07, 0.042, 0.02), koralleI: warmOf(cm.koralle, 0.07, 0.045, 0.022), planke: harborMaterial(a.plank, HARBOR_GROUND.plank), pflaster: cobbleR,
  };
  ctx.b.build(root, all, { cast: (m) => m !== 'glas' && !m.endsWith('I') });
  // Leuchtendes: Buntglas, Laternenkerne, Kerzen (immer sichtbar, über der Bloom-Schwelle) und additive Lichtstrahlen. Farbe im Material
  // statt je Eckpunkt: so laufen beide über die vorhandenen Grundprogramme (mit Eckpunktfarben wären es zwei eigene – three.js trennt
  // zusätzlich nach „deckend“); je Farbe ein kleines Netz mit eigener Hüllkugel
  for (const kind of ['licht', 'strahl'] as const) {
    const src = glass.geo(kind);
    if (!src) continue;
    for (const part of splitByColor(src)) {
      const col = new Color(part.rgb[0], part.rgb[1], part.rgb[2]);
      const m = new Mesh(part.geo, kind === 'licht' ? new MeshBasicMaterial({ color: col }) : new MeshBasicMaterial({ color: col, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      m.name = `anker:glut:${kind}`; m.castShadow = false; m.receiveShadow = false; m.userData.noOutline = true; m.matrixAutoUpdate = false;
      if (kind === 'strahl') m.renderOrder = 4;
      root.add(m);
    }
    src.dispose();
  }
  const propMeshes = buildProps(root, a.models, [...hero.props, ...(ctx.models ?? [])]);
  const boats = buildBoats(root, a.models, def.x, def.z, seededOf('ankerglueck:boote'));
  // Wasser des Löwenbrunnens, Faji-Kristall
  const water = buildLionFountainWater();
  water.position.set(props.fountain[0], props.fountain[1], props.fountain[2]);
  // 4.9.6e-1c: Wasser wächst mit dem Stein (×1,45) – Bögen, Schleier und Becken bleiben deckungsgleich
  water.scale.setScalar(HARBOR.fountain.scale);
  water.updateMatrix();
  root.add(water);
  const crystal = new Mesh(new OctahedronGeometry(1.1, 0), new MeshBasicMaterial({ color: new Color(1.8, 1.0, 3.2) }));
  crystal.position.set(props.crystal[0], props.crystal[1], props.crystal[2]);
  crystal.userData.noOutline = true;
  root.add(crystal);
  town.crystal = crystal;
  void cloth;
  for (const m of ctx.lit.build(root, cm, { cast: () => false, name: 'anker:licht' })) { m.visible = false; sink.lights.push(m); }
  const mods = ctx.mod.build(root, cityModules(cm));
  town.stats = { ...ctx.mod.count, module: mods.length, props: hero.props.length, propNetze: propMeshes.length, bewuchs: veg.count };
  town.doors = sink.doors;
  for (const t of a.textures) host.upload?.(t);
  town.group.add(root);
  host.addVeg(veg.build(town.group));
  town.group.updateMatrixWorld(true);
  if (host.warm) await host.warm(root);
  // Tausch: grobe Silhouette weg, Daten in die Welt
  if (town.coarse) { town.coarse.visible = false; town.coarse.traverse((o) => { const m = o as Mesh; if (m.isMesh) m.geometry.dispose(); }); town.coarse.removeFromParent(); town.coarse = null; }
  host.walk.blockers.push(...sink.blockers);
  host.addPierBlockers(props.pierBlockers);
  host.walk.decks = sink.decks;
  host.walk.roofs = sink.roofs;
  town.lights.push(...sink.lights);
  town.smoke.push(...sink.smoke);
  town.glows.push(...sink.glows);
  host.addGlows(sink.glows);
  // Kamera: Decken über Arkaden und Innenräumen
  const ceil = sink.ceilings;
  town.solid = (lx, y, lz) => {
    for (let k = 0; k < ceil.length; k++) { const c = ceil[k]; if (y > c.y0 && y < c.y1 && inPoly(c.poly, lx, lz)) return true; }
    return false;
  };
  // Module nur in der Nähe zeichnen (Fenster, Balkone, Portale sind aus der Ferne kleiner als ein Bildpunkt)
  const modC = mods.map((m) => ({ m, x: def.x + m.boundingSphere!.center.x, z: def.z + m.boundingSphere!.center.z, r: m.boundingSphere!.radius }));
  const propC = propMeshes.filter((q) => q.near > 0).map((q) => ({ m: q.mesh, near: q.near, x: def.x + q.mesh.boundingSphere!.center.x, z: def.z + q.mesh.boundingSphere!.center.z, r: q.mesh.boundingSphere!.radius }));
  let tick = 0;
  town.update = (_dt, clock, _night, cx, cz) => {
    boats(clock, host.seaHeight);
    if (tick++ % 12) return;
    for (let k = 0; k < modC.length; k++) { const q = modC[k], dx = q.x - cx, dz = q.z - cz, lim = MODULE_RANGE + q.r; q.m.visible = dx * dx + dz * dz < lim * lim; }
    for (let k = 0; k < propC.length; k++) { const q = propC[k], dx = q.x - cx, dz = q.z - cz, lim = q.near + q.r; q.m.visible = dx * dx + dz * dz < lim * lim; }
  };
  town.ready = true;
}
