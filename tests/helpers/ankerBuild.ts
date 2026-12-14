// Patch 4.9.8a-Rescue – die Stadt Ankerglück offline bauen (wie `ankerTown.ts`, ohne Netze und Browser): gemeinsame Grundlage der Bau-Prüfungen
// `ankerClearance.test.ts` und `ankerWatertight.test.ts`. Reihenfolge wie im Spiel: Stadt → Terrassenmauern → Fort → Hallen → Boden- und
// Treppenmauern → Absenken → Hangmauern → Ausstattung → Laufhöhe festsetzen.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ankerHeight, clearAnkerFloors, fineMask, flattenAnkerRidges, setAnkerFine, settleAnkerGround, sinkAnkerGround, stairKeep } from '../../src/world/anker/ankerField';
import { Batch, Modules, seededOf } from '../../src/world/anker/ankerGeo';
import { ankerCitySteps } from '../../src/world/anker/ankerCity';
import { dropFloatingAprons, edgeWallSteps, fieldStepSteps, floorWallSteps, fortSteps } from '../../src/world/anker/ankerFort';
import { heroSteps } from '../../src/world/anker/ankerHeroes';
import { inCathedral } from '../../src/world/anker/ankerCathedral';
import { propSteps } from '../../src/world/anker/ankerProps';
import { ANKER_CAPE_PAVE, ANKER_PIRATE_ZONE, ANKER_TERRACES, ANKER_TOWN_BASE, pointInPoly } from '../../src/data/ankerIsland';

export const ANKER_DIR = join(__dirname, '..', '..', 'public', 'assets', 'world', 'harbor_496d', 'anker');
type P = [number, number];
export type Lot = { id: string; kind: string; x: number; z: number; w: number; d: number; yaw: number; poly: P[] };
export const runGen = <T>(g: Generator<void, T>): T => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

export interface AnkerBuilt {
  fine: ReturnType<typeof setAnkerFine>;
  sink: any;
  B: Batch;
  lots: Lot[];
  layout: any;
  inLot: (x: number, z: number) => boolean;
  inTownZone: (x: number, z: number) => boolean;
  /** Blocker der Ausstattung (Kisten, Fässer, Poller …) */
  propBlockers: any[];
  /** Einrichtung der drei Hallen (Instanz-Orte, Inselkoordinaten) */
  heroProps: { kind: string; x: number; y: number; z: number; yaw: number; s: number }[];
  /** 4.9.8a-Rescue: Zahl der entfernten schwebenden Fundamentstreifen (`dropFloatingAprons`) */
  aprons: number;
  /** 4.9.8a-Wall-Fix: Zahl der abgesenkten Grat-Punkte (`flattenAnkerRidges`) */
  ridges: number;
  /** 4.9.8a-Wall-Fix: gesenkte Feldpunkte (x, z, vorher cm, nachher cm) */
  ridgeLog: number[];
  /** 4.9.8b: Hindernisse auf den Stegen (Welt, wie `IslandGround.pierBlockers`) */
  pierBlockers: any[];
}

export function buildAnkerOffline(): AnkerBuilt {
  const bin = readFileSync(join(ANKER_DIR, 'terrain.bin'));
  const fine = setAnkerFine(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
  clearAnkerFloors();
  const layout = JSON.parse(readFileSync(join(ANKER_DIR, 'layout.json'), 'utf8'));
  const lots: Lot[] = layout.lots;
  const inP = (poly: readonly (readonly [number, number])[], x: number, z: number) => pointInPoly(poly as P[], x, z);
  const sink: any = { blockers: [], decks: [], roofs: [], glows: [], lights: [], smoke: [], ceilings: [], ox: 0, oz: 160, doors: [], flags: [] };
  const B = new Batch(96), lit = new Batch(96), mod = new Modules(96);
  runGen(ankerCitySteps({ b: B, lit, mod, sink, H: ankerHeight, lots, models: [] } as any));
  const kl = lots.find((l) => l.kind === 'kathedrale')!, kc = Math.cos((kl.yaw * Math.PI) / 180), ks = Math.sin((kl.yaw * Math.PI) / 180);
  const inKath = (x: number, z: number) => inCathedral((x - kl.x) * kc - (z - kl.z) * ks, (x - kl.x) * ks + (z - kl.z) * kc);
  const inLot = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of lots) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inP(l.poly, x, z)) return true; return false; };
  const halls = lots.filter((l) => l.kind === 'taverne' || l.kind === 'schmiede');
  const inHall = (x: number, z: number) => { if (inKath(x, z)) return true; for (const l of halls) if (Math.abs(x - l.x) < l.w + l.d && Math.abs(z - l.z) < l.w + l.d && inP(l.poly, x, z)) return true; return false; };
  runGen(edgeWallSteps(B, sink, ankerHeight, layout.lots, inHall));
  const fort = runGen(fortSteps(B, sink, ankerHeight, layout));
  const hero = runGen(heroSteps(B, new Batch(0), sink, ankerHeight, layout, new Batch(0)));
  const inTownZone = (x: number, z: number) => !pointInPoly(ANKER_CAPE_PAVE, x, z) && (pointInPoly(ANKER_TOWN_BASE, x, z) || pointInPoly(ANKER_PIRATE_ZONE, x, z) || ANKER_TERRACES.some((t) => pointInPoly(t.poly, x, z)) || fineMask(fine, fine.cob, x, z) > 0);
  const ridgeLog: number[] = [];
  const ridges = flattenAnkerRidges(inTownZone, inLot, ((k) => (x: number, z: number) => k(x, z) || inKath(x, z))(stairKeep(sink.stairFeet ?? [])), ridgeLog);
  runGen(floorWallSteps(B, sink, ankerHeight, inLot, inHall));
  sinkAnkerGround(inLot);
  runGen(fieldStepSteps(B, sink, inTownZone, inLot));
  const nb = sink.blockers.length;
  const props: any = runGen(propSteps({ B, G: new Batch(0), sink, H: ankerHeight, layout, rnd: seededOf('ankerglueck:props'), inLot, cannons: fort.cannons, anchor: fort.anchor, lanterns: fort.lanterns, bastion: fort.bastion, places: hero.props } as any));
  const propBlockers = sink.blockers.slice(nb);
  settleAnkerGround();
  const aprons = dropFloatingAprons(B, sink);
  return { fine, sink, B, lots, layout, inLot, inTownZone, propBlockers, heroProps: hero.props, aprons, ridges, ridgeLog, pierBlockers: props?.pierBlockers ?? [] };
}
