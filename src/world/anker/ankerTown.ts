// Ankerglück 4.9.6e: die Hauptstadt-Insel im Spiel.
//
// Vor dem Hauptmenü (`ankerShell`): nur Daten und die grobe Silhouette aus dem Paket – Küste, Stege, Riff- und Felsnadel-Sperren, Wege der Bewohner.
// Nach dem Menü (`ankerBuild`): Hafen-Dateien (Modelle, echte Oberflächen, `terrain.bin`, `layout.json`), dann in Zeitscheiben das feine Gelände,
// die Stadt (ankerCity), die drei begehbaren Bauten (ankerHeroes), Ausstattung (ankerProps) und Leben (ankerLife). Alles hängt in EINER Gruppe
// an der Inselmitte (Inselkoordinaten = Koordinaten des Generators `data/ankerIsland.ts`).
import { stagePanes } from '../../render/lampPhase';
import { fajiCrystal } from '../fajiCrystal';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, OctahedronGeometry, Vector2, Vector3, type Material, type Object3D, type Texture } from 'three';
import type { IslandDef } from '../../data/regions';
import { ANKER_CAPE_PAVE, ANKER_LANES, ANKER_PIER_1E, ANKER_PIRATE_ZONE, ANKER_REEF, ANKER_SPOTS, ANKER_TERRACES, ANKER_TOWN_BASE, hauptFrame, pointInPoly, type Lot } from '../../data/ankerIsland';
import { harborMaterial, setRealSurfaces, toon } from '../../render/toon';
import { lampFx } from '../../render/lampMaterials';
import { rockForgeKind } from '../../graphics/pbrMaterialForge';
import type { Blocker, Deck, WalkIsland } from '../islandGround';
import type { Roof } from '../roofFields';
import type { GlowPlaced } from '../../render/glow';
import { HARBOR, type HarborAssets } from '../harbor496d';
import { ankerFloorAt, ankerHeight, clearAnkerFloors, fineGround, fineMask, flattenAnkerRidgeSteps, landCalmMask, setAnkerFine, settleAnkerGround, sinkAnkerGround, stairHeight, stairKeep, type AnkerFine } from './ankerField';
import { Batch, splitByColor, Modules, seededOf } from './ankerGeo';
import { ankerCitySteps, cityMats, cityModules, type CityCtx } from './ankerCity';
import { dropFloatingAprons, edgeWallSteps, fieldStepSteps, floorWallSteps, fortSteps } from './ankerFort';
import { heroSteps } from './ankerHeroes';
import { inCathedral } from './ankerCathedral';
import { buildPropsSteps, floraSteps, propSteps, type PropsCtx } from './ankerProps';
import { buildBoats, buildCloth } from './ankerLife';
import { buildLionFountainWater } from '../fountain';
import { Scatter, type VegChunk } from '../vegetation';
import { ankerCoarseTerrain, ankerTerrainSteps, type AnkerTerrainMats } from './ankerTerrain';
import { shadowBand, showLimit } from '../../render/lodBand';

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
  /** 4.9.6e-Fix: steht ein Punkt (Inselkoordinaten, Fußhöhe) in einem Innenraum (Decke mit `room` darüber)? – Innenraum-Profil der Kamera */
  room?: (lx: number, y: number, lz: number) => boolean;
  /** je Bild: Wind, Flackern, Möwen */
  update: ((dt: number, clock: number, night: number, camX: number, camZ: number) => void) | null;
  /** Zahlen des Aufbaus (Prüfung) */
  stats: Record<string, number>;
  /** 4.9.6e-1c: Haustüren der Stadt (Prüfung) */
  doors?: AnkerDoor[];
  /** 4.9.6e-Fix: Linien der Stützmauern (Inselkoordinaten) für die Gelände-Prüfung */
  edges?: [number, number, number, number][];
  /** 4.9.6e-Fix: Herkunft der Laufhöhe an einer Stelle (Prüfung): Bauboden, Mauerstreifen, Treppe oder Gelände */
  probe?: (lx: number, lz: number) => 'floor' | 'deck' | 'wall' | 'stair' | 'field';
  def: IslandDef;
}

/** Was der Aufbau nach dem Menü von der Welt braucht */
export interface AnkerHost {
  walk: WalkIsland;
  /** 4.9.6e-Fix: Maske des Inselkerns an das Meer (keine Wasserfläche unter festem Land) */
  landMask?: (data: Uint8Array, w: number, h: number, x0: number, z0: number, calm?: Uint8Array) => void;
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
  /** 4.9.7a: Baufortschritt 0 … 1 für den Welt-Ladebildschirm (echte Bauabschnitte, nicht geschätzt) */
  progress?: (k: number) => void;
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
  /** Decken über Arkaden und Innenräumen (Kamera); `room` = Innenraum mit eigener Kamera (Kathedrale, Taverne, Schmiede, Schmugglerhöhle) */
  ceilings: { poly: [number, number][]; y0: number; y1: number; room?: boolean; cut?: [number, number][][] }[];
  /** Inselmitte (Welt) */
  ox: number; oz: number;
  /** 4.9.6e-1c: Haustüren (Inselkoordinaten, Schwelle, Außen-Normale, Stufen) für die Prüfung „keine schwebende Tür“ */
  doors?: AnkerDoor[];
  /** 4.9.6e-1c: wehende Flaggen (Mastspitze x, y, z, Richtung des Tuchs) */
  flags?: [number, number, number, number][];
  /** 4.9.6e-1e: Sonnensegel mit festen Ecken (je vier Punkte x, y, z im Umlauf) und Wimpelketten zwischen zwei Punkten (x, y, z) */
  sails?: [number, number, number][][];
  pennants?: [[number, number, number], [number, number, number]][];
  /** 4.9.6e-Fix: Linien der Stützmauern (Inselkoordinaten ax, az, bx, bz) – senkrechte Stufen, für die Gelände-Prüfung */
  edges?: [number, number, number, number][];
  /** 4.9.8a-Hotfix: Grundrisse der Stützmauern (Bänder, Mauer, Brüstung; Inselkoordinaten) für die Bau-Prüfung `ankerAudit` */
  retains?: RetainFoot[];
  /** 4.9.8a-Hotfix: Grundrisse der Haustreppen (Podest, Stufen, Wangen, Geländer) – Stützmauern halten Abstand */
  stairFeet?: StairFoot[];
}

/** 4.9.8a-Hotfix: Grundriss eines Stützmauer-Stücks (Umriss aller Teile), Höhen, offene Enden */
export interface RetainFoot { poly: (readonly [number, number])[]; line: (readonly [number, number])[]; top: number; low: number; first: boolean; last: boolean; len: number; src: string; cap?: number; apron?: boolean; coping?: boolean; par?: boolean; sea?: boolean; cut?: boolean; ramp?: boolean }
/** 4.9.8a-Hotfix: Grundriss einer Treppe (Haustür oder Gasse) samt Wangen und Geländer */
export interface StairFoot { poly: [number, number][]; kind: 'tuer' | 'seite' | 'gasse'; rail: boolean }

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
  /** 4.9.6e-Fix: Wiesendecke als Tropenboden (Gras, Erde, Moos in Flecken, ausgefranster weicher Rand in Sand; `ground` < 0 schaltet den Zweig) */
  jungle: { env: 0.48, ground: -1 },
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
  // 4.9.6e-1e: Steg-Plattformen und Dalben am Hauptsteg (Schiffe gleiten daran ab, statt hindurchzufahren)
  const F = hauptFrame(), yawU = Math.atan2(F.ux, F.uz);
  for (const q of [ANKER_PIER_1E.zoll, ANKER_PIER_1E.bar]) {
    const [cx, cz] = F.at((q.u0 + q.u1) / 2, (q.o0 + q.o1) / 2), hw = Math.abs(q.o1 - q.o0) / 2, hd = (q.u1 - q.u0) / 2;
    out.push({ x: def.x + cx, z: def.z + cz, r: Math.hypot(hw, hd), hw, hd, yaw: yawU });
  }
  for (const [u, o] of ANKER_PIER_1E.dolphins) { const [x, z] = F.at(u, o); out.push({ x: def.x + x, z: def.z + z, r: 1.2, hw: 0.7, hd: 0.7, yaw: yawU }); }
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
  const prog = host.progress ?? (() => {});
  prog(0.05);
  const def = town.def;
  const sink: AnkerSink = { blockers: [], decks: [], roofs: [], glows: [], lights: [], smoke: [], ceilings: [], ox: def.x, oz: def.z, doors: [], flags: [] };
  // 4.9.6e-1c: Natursteinpflaster mit Farbspiel und nassen Flecken (aSkHv), mattes Himmelslicht
  const cobble = harborMaterial(a.cobble, HARBOR_GROUND.cobble);
  cobble.polygonOffset = true; cobble.polygonOffsetFactor = -2; cobble.polygonOffsetUnits = -4;
  setRealSurfaces(a.surfaces);
  // 4.9.6e-Fix: die Wiesendecke läuft am Rand bis 1,5 mm an den Grund heran – fester Tiefenversatz gegen Flimmern (Zustand, kein neues Programm);
  // nur `units`, kein neigungsabhängiger `factor`: der schob die Decke bei flachem Blick zentimeterweit nach vorn, und die Umgebungsverdeckung
  // zeichnete die Stufe als dunkle Linie
  const grassDeck = harborMaterial(grassMat(), HARBOR_GROUND.jungle);
  grassDeck.polygonOffset = true; grassDeck.polygonOffsetFactor = 0; grassDeck.polygonOffsetUnits = -4;
  const mats: AnkerTerrainMats = {
    sand: harborMaterial(sandMat(), HARBOR_GROUND.soft), grass: grassDeck, cobble, cobSize: 3,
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
  prog(0.3);
  // 4.9.6e-1d: die Kathedrale ist größer als ihr Bauplatz (Freitreppe, Seitenschiffe, Apsis) – auch dort keine Ausstattung
  const kl = layout.lots.find((l) => l.kind === 'kathedrale'), kc = kl ? Math.cos((kl.yaw * Math.PI) / 180) : 1, ks = kl ? Math.sin((kl.yaw * Math.PI) / 180) : 0;
  const inKath = (x: number, z: number) => !!kl && inCathedral((x - kl.x) * kc - (z - kl.z) * ks, (x - kl.x) * ks + (z - kl.z) * kc);
  const inLot = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of layout.lots) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inPoly(l.poly, x, z)) return true; return false; };
  // 4.9.6e-Fix: Stützmauern auch vor gewöhnlichen Häusern (sonst blieb vor der Fassade ein schräger Pflasterkeil); nur die begehbaren Hallen bleiben frei
  const halls = layout.lots.filter((l) => l.kind === 'taverne' || l.kind === 'schmiede');
  const inHall = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of halls) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inPoly(l.poly, x, z)) return true; return false; };
  await runSteps(edgeWallSteps(ctx.b, sink, ankerHeight, layout.lots, inHall));
  const fort = await runSteps(fortSteps(ctx.b, sink, ankerHeight, layout));
  prog(0.38);
  // Taverne, Schmiede, Kathedrale (begehbar); Leuchtflächen und Lichtstrahlen in eigenen Netzen
  const glass = new Batch(0);
  // 4.9.6e-1d: die Kathedrale sammelt ihre Flächen in einem eigenen Batch ohne Kacheln (ein Netz je Material für den ganzen Bau)
  const kath = new Batch(0);
  kath.ground = ctx.b.ground;
  const hero = await runSteps(heroSteps(ctx.b, glass, sink, ankerHeight, layout, kath));
  kath.ground = null;
  prog(0.5);
  // Ausstattung: Stege, Markt, Kai, Bastion, Lagune, Felsen, Höhle; Bewuchs
  // Arkaden, Innenräume und Wehrgänge stehen: Gelände darunter absenken (die Patios folgen in `propSteps`)
  // 4.9.6e-Fix: Stützmauern um in den Hang geschnittene Böden und Treppen, danach nur noch darunter absenken (außen deckt ein Bau oder die Mauer)
  // 4.9.6e-Fix: was danach im Stadtgebiet noch steiler als 45 % ist, bekommt eine Stützmauer (Ränder der Hallenböden, Kappen, Stadtrand)
  // (dazu jede gepflasterte Kante außerhalb, etwa der Ostkai am Kap-Steg: dort lief das Pflaster sonst schräg ins Meer)
  const inTownZone = (x: number, z: number) => !pointInPoly(ANKER_CAPE_PAVE, x, z) && (pointInPoly(ANKER_TOWN_BASE, x, z) || pointInPoly(ANKER_PIRATE_ZONE, x, z) || ANKER_TERRACES.some((t) => pointInPoly(t.poly, x, z)) || fineMask(fine, fine.cob, x, z) > 0);
  // 4.9.8a-Wall-Fix: schmale Grate und Sockel-Randpunkte bündig senken, bevor Böden und Hangkanten ihre Mauern bekommen
  const keepStairs = stairKeep(sink.stairFeet ?? []);
  await runSteps(flattenAnkerRidgeSteps(inTownZone, inLot, (x, z) => keepStairs(x, z) || inKath(x, z)));
  await runSteps(floorWallSteps(ctx.b, sink, ankerHeight, inLot, inHall));
  sinkAnkerGround(inLot);
  await runSteps(fieldStepSteps(ctx.b, sink, inTownZone, inLot));
  prog(0.6);
  const pc: PropsCtx = { B: ctx.b, G: glass, sink, H: ankerHeight, layout, rnd: seededOf('ankerglueck:props'), inLot, cannons: fort.cannons, anchor: fort.anchor, lanterns: fort.lanterns, bastion: fort.bastion, places: hero.props };
  const props = await runSteps(propSteps(pc));
  prog(0.7);
  // 4.9.6e-Fix: alle Böden stehen und sind abgesenkt – ab jetzt folgt die Laufhöhe auch dem sichtbaren Gelände über Bodenrändern
  settleAnkerGround();
  // 4.9.8a-Rescue: die nachträgliche Prüfung der Mauerstücke (`pruneRetains`, Final) ist entfernt – sie nahm Mauern weg, ließ deren
  // Zellen aber offen (türkise Löcher); geschlossen hält das Gelände jetzt der Baugrund (`ankerTerrainSteps`). Geblieben ist nur ihr
  // harmloser Teil: Fundamentstreifen über einem später gebauten, tieferen Boden (Patio) gehen weg, die Mauer reicht bis unter den Boden
  dropFloatingAprons(ctx.b, sink);
  ctx.b.ground = null;
  const veg = new Scatter();
  await runSteps(floraSteps(veg, { ...pc, rnd: seededOf('ankerglueck:flora') }));
  prog(0.78);
  // 4.9.6e-Fix: Inselkern für das Meer – Land, das mit allen Nachbarn im Umkreis von 2 m über 0,8 m liegt (Küstensaum, Lagune und Strand bleiben Wasser)
  if (host.landMask) {
    const { nx, nz, h } = fine, m = new Uint8Array(nx * nz), lim = 80;
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) {
      let ok = true;
      for (let dj = -2; dj <= 2 && ok; dj++) for (let di = -2; di <= 2 && ok; di++) ok = h[(j + dj) * nx + i + di] > lim;
      if (ok) m[j * nx + i] = 255;
    }
    host.landMask(m, nx, nz, def.x + fine.x0 - 0.5, def.z + fine.z0 - 0.5, landCalmMask(fine));
  }
  // Geländenetz erst jetzt: es zeigt das abgesenkte Feld (Laufhöhe und Netz bleiben eins)
  root.add(await runSteps(ankerTerrainSteps(fine, mats)));
  prog(0.86);
  await slice();
  const cloth = buildCloth(root, ctx.b, sink, ankerHeight, seededOf('ankerglueck:tuch'));
  // Innenräume: dieselben Oberflächen mit warmem Grundlicht (Laternen- und Kerzenschein; Uniform, kein neues Programm)
  // Innenräume: warmer Grundton, fast kein Himmelslicht (4.9.6e-1c: 0,2 – Kamin, Kerzen und Laternen tragen den Raum auch mittags)
  const warmOf = (m: Material, r: number, g: number, b: number): Material => { const c = harborMaterial(m as never, HARBOR_GROUND.inside) as Material & { emissive: Color }; c.emissive = new Color(r, g, b); return c; };
  const all: Record<string, Material> = {
    ...cm, putzI: warmOf(cm.putz, 0.15, 0.095, 0.045), steinI: warmOf(cm.stein, 0.07, 0.045, 0.02), holzI: warmOf(cm.holz, 0.08, 0.05, 0.022),
    terrakottaI: warmOf(cm.terrakotta, 0.07, 0.042, 0.02), koralleI: warmOf(cm.koralle, 0.07, 0.045, 0.022), planke: harborMaterial(a.plank, HARBOR_GROUND.plank), pflaster: cobbleR,
  };
  // 4.9.6e-Fix: Sand-Rand der Bohlen im Piratenviertel – derselbe Grund-Sand wie das Geländenetz (gleiche Projektion, gleiches Programm), 1 cm
  // über dem Grund und unter den Bohlen (ohne Tiefenversatz, der deckte bei flachem Blick die Bohlen zu); die Farben am Rand übernimmt `groundTintAt`
  {
    all.sandRand = harborMaterial(sandMat(), HARBOR_GROUND.soft);
  }
  // 4.9.6e-1d (Tavernen-Fix): die Schankstube hat eigene Kopien – OHNE das Tages-Eigenleuchten der übrigen Innenräume (×2,4 legte eine
  // flache Beige-Schicht über Boden, Teppich und Wände): gedämpfter Ocker-Putz, dunkles Holz mit mehr Himmelslicht an den Kanten,
  // dunkle geölte Dielen aus der Steg-Oberfläche (Fugen, Normalen ×1,5), Teppich-Tuch. Licht tragen Kamin, Kronleuchter und Tresenlampe
  // (brennen auch am Tag, `GlowPlaced.day`) und die Sonnenstreifen der Fenster
  {
    const tav = (m: Material, look: { env: number; grime?: number }, e: [number, number, number]): Material => { const c = harborMaterial(m as never, { peel: 0, grime: 0.2, ...look }) as Material & { emissive: Color }; c.emissive = new Color(e[0], e[1], e[2]); return c; };
    all.tavPutzI = tav(cm.putz, { env: 0.12, grime: 0.3 }, [0.036, 0.023, 0.011]);
    all.tavSteinI = tav(cm.stein, { env: 0.16 }, [0.03, 0.02, 0.01]);
    all.tavHolzI = tav(cm.holz, { env: 0.34, grime: 0.1 }, [0.03, 0.019, 0.009]);
    all.tavTeppichI = tav(cm.tuch, { env: 0.22, grime: 0 }, [0.012, 0.006, 0.004]);
    const dl = harborMaterial(a.plank, { env: 0.22 }) as Material & { color: Color; normalScale: Vector2; roughness: number };
    dl.color.multiplyScalar(0.5).multiply(new Color(1.0, 0.86, 0.74));
    dl.normalScale.multiplyScalar(1.5);
    dl.roughness *= 0.82;
    all.tavDieleI = dl;
  }
  await slice();
  const built = await runSteps(ctx.b.buildSteps(root, all, { cast: (m) => m !== 'glas' && m !== 'sandRand' && !m.endsWith('I') }));
  // 4.9.6e-1d: Decken werfen jetzt Schatten (kein Sonnenkeil auf den Dielen) – bei Tag trägt warmes Streulicht von Fenstern und Tür
  // den Raum (Eigenleuchten ×2,4, nachts ×1: dann übernehmen Kamin, Kerzen und Laternen); ein Wert je Material, nichts Neues je Bild
  const innerMats = new Set(['putzI', 'steinI', 'holzI', 'terrakottaI', 'koralleI'].map((k) => all[k] as Material & { emissiveIntensity: number }));
  for (const m of built) {
    const mat = m.material as Material & { emissiveIntensity: number };
    if (innerMats.has(mat)) m.onBeforeRender = () => { mat.emissiveIntensity = 1 + 1.4 * Math.max(0, 1 - lampFx.uNight.value * 1.15); };
  }
  // Kathedrale: kühler Stein und Gewölbe (wenig Himmelslicht, Schatten der Seitenschiffe bleiben dunkel), polierter Marmor, dunkles Holz,
  // Altgold (metallisch: volle Spiegelung), Grünspan-Kupfer der Kuppel. Alles Kopien vorhandener Stadt-Materialien (gleiche Programme)
  const tune = <M extends Material>(m: M, o: { rough?: number; metal?: number; emi?: [number, number, number] }): M => {
    const t = m as unknown as { roughness: number; metalness: number; emissive: Color };
    if (o.rough !== undefined) t.roughness = o.rough;
    if (o.metal !== undefined) t.metalness = o.metal;
    if (o.emi) t.emissive = new Color(o.emi[0], o.emi[1], o.emi[2]);
    return m;
  };
  const kathMats: Record<string, Material> = {
    ...all,
    kathSI: tune(harborMaterial(cm.koralle as never, { env: 0.2, grime: 0.35 }), { emi: [0.018, 0.02, 0.026] }),
    kathPI: tune(harborMaterial(cm.putz as never, { env: 0.17, peel: 0, grime: 0.15 }), { emi: [0.02, 0.021, 0.026] }),
    // 4.9.6e-Fix: polierter Marmor als echte Oberfläche (2K-Satz `marmor`: Maserung, Kratzer, matte Laufspuren; eigenes Grundmaterial, denn Kopien
    // teilen die Uniforms ihres Grundmaterials – über `cm.tuch` bekämen Gold, Patina und Markisen sonst Marmor), Läufer mit Flor-Satz `gewebe`
    marmorI: tune(harborMaterial(toon({ color: '#ffffff', vertexColors: true, roughness: 0.92, realKind: 'marmor' }), { env: 0.34 }), { rough: 0.24, emi: [0.01, 0.01, 0.012] }),
    kathTeppichI: tune(harborMaterial(toon({ color: '#ffffff', vertexColors: true, roughness: 0.92, realKind: 'gewebe' }), { env: 0.24, peel: 0, grime: 0 }), { emi: [0.014, 0.007, 0.005] }),
    holzKI: tune(harborMaterial(cm.holz as never, { env: 0.18, grime: 0.2 }), { emi: [0.012, 0.007, 0.004] }),
    goldI: tune(harborMaterial(cm.tuch as never, { env: 1 }), { rough: 0.3, metal: 0.95, emi: [0.05, 0.032, 0.008] }),
    gold: tune(harborMaterial(cm.tuch as never, { env: 1 }), { rough: 0.4, metal: 0.9 }),
    patina: tune(harborMaterial(cm.tuch as never, { env: 0.5 }), { rough: 0.6, metal: 0.1 }),
  };
  // 4.9.6e-1d: Kleinteile in verwandte Materialien (13 → 10 Netze): Sprossen zur Innenwand, Holz zum Innenholz, Turmkuppeln zum Ziegel
  kath.mergeInto('steinI', 'kathSI');
  kath.mergeInto('holz', 'holzKI');
  kath.mergeInto('terrakotta', 'ziegel');
  // 4.9.6e-1d: Gewölbe/Kuppeln (kathPI, Innenseite = Rückseite zum Licht) werfen Schatten – die einseitigen Dächer tun es nicht, sonst schiene die Sonne hinein
  await runSteps(kath.buildSteps(root, kathMats, { cast: (m) => m === 'kathPI' || (m !== 'glas' && !m.endsWith('I')), name: 'anker:kathedrale' }));
  // Goldstaub in den Lichtstrahlen: ein Punkte-Netz, das langsam schwebt (Bewegung über die Objektmatrix, nichts Neues je Bild)
  if (hero.dust?.length) {
    // 4.9.6e-1d: winzige Achtflächner im Lichtstrahl-Material (dasselbe Programm wie die Strahlen; Punkte mit Textur kosteten ein eigenes)
    const oct = new OctahedronGeometry(0.011, 0), op = oct.attributes.position, on = oct.attributes.normal, per = op.count;
    const pos = new Float32Array(hero.dust.length * per * 3), nor = new Float32Array(pos.length);
    hero.dust.forEach((p, i) => { for (let k = 0; k < per; k++) { const o = (i * per + k) * 3; pos.set([p[0] + op.getX(k), p[1] + op.getY(k), p[2] + op.getZ(k)], o); nor.set([on.getX(k), on.getY(k), on.getZ(k)], o); } });
    oct.dispose();
    // Normalen-Spur wie bei den Strahlen-Netzen (ohne sie wählt three.js ein eigenes Programm)
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.computeBoundingSphere();
    const dc = new Color(1.5, 1.15, 0.6).multiplyScalar(0.75), dm = new MeshBasicMaterial({ color: dc.clone(), transparent: true, blending: AdditiveBlending, depthWrite: false });
    const dust = new Mesh(g, dm);
    dust.name = 'anker:goldstaub'; dust.userData.noOutline = true; dust.renderOrder = 5; dust.matrixAutoUpdate = false; dust.castShadow = false; dust.receiveShadow = false;
    dust.onBeforeRender = () => {
      const t = performance.now() * 0.001;
      dm.color.copy(dc).multiplyScalar(Math.max(0, 1 - lampFx.uNight.value * 1.15));
      dust.position.set(Math.sin(t * 0.11) * 0.25, Math.sin(t * 0.07) * 0.35 + ((t * 0.04) % 1) * 0.12, Math.cos(t * 0.09) * 0.25);
      dust.updateMatrix();
      dust.updateMatrixWorld();
    };
    root.add(dust);
  }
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
      // 4.9.6e-1d: Sonnenstrahlen und Lichtflecken nur bei Tag (Nachtwert der Laternen; je Netz ein Farbwert, nichts Neues je Bild)
      if (kind === 'strahl') { m.renderOrder = 4; const mc = (m.material as MeshBasicMaterial).color; m.onBeforeRender = () => { mc.copy(col).multiplyScalar(Math.max(0, 1 - lampFx.uNight.value * 1.15)); }; }
      root.add(m);
    }
    src.dispose();
  }
  await slice();
  const propMeshes = await runSteps(buildPropsSteps(root, a.models, [...hero.props, ...(ctx.models ?? [])]));
  // 4.9.6e-1d: weiche Kontaktschatten unter Türtreppen und neuer Ausstattung: drei gestapelte Achtecke je Fleck (Rand 16 %, Mitte ~40 %),
  // je Lage ein zusammengefasstes Netz ohne Textur (dasselbe Grundprogramm wie die Lichtstrahlen; eine Fleck-Textur kostete ein eigenes)
  if (props.ao.length) {
    for (const [li, k] of [1, 0.7, 0.42].entries()) {
      const pos = new Float32Array(props.ao.length * 8 * 9);
      let o = 0;
      for (const [x, y, z, aw, ad, yaw] of props.ao) {
        const c = Math.cos(yaw), sn = Math.sin(yaw), yy = y + 0.025;
        const P = (a: number): [number, number, number] => { const u = Math.cos(a) * aw * k, v = Math.sin(a) * ad * k; return [x + u * c + v * sn, yy, z - u * sn + v * c]; };
        for (let j = 0; j < 8; j++) {
          const p0 = P((j / 8) * Math.PI * 2), p1 = P(((j + 1) / 8) * Math.PI * 2);
          pos.set([x, yy, z, p1[0], p1[1], p1[2], p0[0], p0[1], p0[2]], o); o += 9;
        }
      }
      const nor = new Float32Array(pos.length);
      for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(nor, 3));
      g.computeBoundingSphere();
      const m = new Mesh(g, new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 - li }));
      m.name = 'anker:kontaktschatten'; m.userData.noOutline = true; m.castShadow = false; m.receiveShadow = false; m.renderOrder = 1; m.matrixAutoUpdate = false;
      root.add(m);
    }
  }
  // 4.9.6e-1e: das blaue Ruderboot am Hauptsteg (West, an Dalbe und Leiter vertäut), Längsachse entlang des Stegs
  await slice();
  const HF = hauptFrame(), rowAt = HF.at(ANKER_PIER_1E.boat[0], ANKER_PIER_1E.boat[1]);
  const boats = buildBoats(root, a.models, def.x, def.z, seededOf('ankerglueck:boote'), [[rowAt[0], rowAt[1], Math.atan2(-HF.uz, HF.ux)]]);
  // Wasser des Löwenbrunnens, Faji-Kristall
  const water = buildLionFountainWater();
  water.position.set(props.fountain[0], props.fountain[1], props.fountain[2]);
  // 4.9.6e-1c: Wasser wächst mit dem Stein (×1,45) – Bögen, Schleier und Becken bleiben deckungsgleich
  water.scale.setScalar(HARBOR.fountain.scale);
  water.updateMatrix();
  root.add(water);
  const crystal = fajiCrystal(); crystal.scale.setScalar(0.8);
  crystal.position.set(props.crystal[0], props.crystal[1], props.crystal[2]);
  root.add(crystal);
  town.crystal = crystal;
  void cloth;
  for (const m of ctx.lit.build(root, cm, { cast: () => false, name: 'anker:licht' })) { m.visible = false; m.userData.panes = stagePanes(m.geometry); sink.lights.push(m); }
  await slice();
  const mods = await runSteps(ctx.mod.buildSteps(root, cityModules(cm)));
  town.stats = { ...ctx.mod.count, module: mods.length, props: hero.props.length, propNetze: propMeshes.length, bewuchs: veg.count };
  town.doors = sink.doors;
  town.edges = sink.edges ?? [];
  town.probe = (lx, lz) => { const F = ankerFloorAt(lx, lz); if (F) return F.wall ? 'wall' : F.sink ? 'floor' : 'deck'; const st = stairHeight(lx, lz); return st === st ? 'stair' : 'field'; };
  for (const t of a.textures) host.upload?.(t);
  town.group.add(root);
  host.addVeg(veg.build(town.group));
  town.group.updateMatrixWorld(true);
  // 6.0: versteckt, bis alle Programme bereitstehen (sonst wartet das erste Bild auf sie)
  root.visible = false;
  prog(0.9);
  await slice();
  if (host.warm) await host.warm(root);
  root.visible = true;
  prog(0.98);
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
  // 4.9.6e-Fix: Rahmen je Decke vorab (seit die Häuser ihren Grundriss als Kamera-Körper melden, sind es gut 200 Flächen je Abfrage)
  const cbox = new Float32Array(ceil.length * 4);
  ceil.forEach((c, k) => { let a = Infinity, b = -Infinity, d = Infinity, e = -Infinity; for (const p of c.poly) { a = Math.min(a, p[0]); b = Math.max(b, p[0]); d = Math.min(d, p[1]); e = Math.max(e, p[1]); } cbox.set([a, b, d, e], k * 4); });
  town.solid = (lx, y, lz) => {
    for (let k = 0; k < ceil.length; k++) {
      const c = ceil[k], o = k * 4;
      if (!(y > c.y0 && y < c.y1) || lx < cbox[o] || lx > cbox[o + 1] || lz < cbox[o + 2] || lz > cbox[o + 3] || !inPoly(c.poly, lx, lz)) continue;
      if (c.cut && c.cut.some((q) => inPoly(q, lx, lz))) continue;
      return true;
    }
    return false;
  };
  const rooms = ceil.filter((c) => c.room);
  town.room = (lx, y, lz) => {
    for (let k = 0; k < rooms.length; k++) { const c = rooms[k]; if (c.y0 > y + 1.2 && c.y0 < y + 30 && inPoly(c.poly, lx, lz)) return true; }
    return false;
  };
  // Module nur in der Nähe zeichnen (Fenster, Balkone, Portale sind aus der Ferne kleiner als ein Bildpunkt)
  const modC = mods.map((m) => ({ m, x: def.x + m.boundingSphere!.center.x, z: def.z + m.boundingSphere!.center.z, r: m.boundingSphere!.radius }));
  const propC = propMeshes.filter((q) => q.near > 0).map((q) => ({ m: q.mesh, near: q.near, shade: q.shade, lo: q.lo ?? null, lodR: q.lodRange ?? 0, x: def.x + q.mesh.boundingSphere!.center.x, z: def.z + q.mesh.boundingSphere!.center.z, r: q.mesh.boundingSphere!.radius }));
  // 4.9.8a-Polish: der Schattenwurf dieser Netze gehört allein der Stadt (Reichweite je Art). Vorher schaltete ihn `Renderer.shadowLod` mit
  // seiner eigenen Reichweite alle 0,25 s zurück – Kisten, Fässer, Karren und Treibholz blinkten im Hafen etwa alle 8 Bilder
  // (nur Arten mit eigener Schattenweite; ohne sie bleibt `shadowLod` für Nah- und Fern-Netz zuständig)
  for (const q of propC) if (q.shade) { q.m.userData.skOwn = true; if (q.lo) q.lo.userData.skOwn = true; }
  let tick = 0;
  town.update = (_dt, clock, _night, cx, cz) => {
    boats(clock, host.seaHeight);
    if (tick++ % 12) return;
    for (let k = 0; k < modC.length; k++) { const q = modC[k], dx = q.x - cx, dz = q.z - cz, lim = MODULE_RANGE + q.r; q.m.visible = dx * dx + dz * dz < lim * lim; }
    for (let k = 0; k < propC.length; k++) {
      const q = propC[k], dx = q.x - cx, dz = q.z - cz, d2 = dx * dx + dz * dz, on = q.near + q.r;
      const lim = showLimit(on, q.m.visible || !!q.lo?.visible), vis = d2 < lim * lim;
      // 4.9.6e-Fix2: Schatten nur in der Nähe (Felsen, Fässer, Kisten …), ändert kein Programm; 4.9.8a-Polish: mit Hysterese (`lodBand.ts`)
      // – an der Grenze blinkte der Schatten im Takt der Kamera
      const cast = !q.shade || shadowBand(d2, q.shade + q.r, (q.lo ?? q.m).castShadow);
      if (q.lo) {
        // Fern-Stufe: nah das volle Netz, sonst das vereinfachte (gleiches Material)
        const nearK = d2 < (q.lodR + q.r) * (q.lodR + q.r);
        q.m.visible = vis && nearK; q.lo.visible = vis && !nearK; if (q.shade) q.lo.castShadow = cast;
      } else q.m.visible = vis;
      if (q.shade) q.m.castShadow = cast;
    }
  };
  town.ready = true;
  prog(1);
}

