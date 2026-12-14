/**
 * Patch 4.9.8b – zweites Inselleben-Blueprint: ein kleiner Außenposten (Steg, Wachstube, Werkplatz, Schankzelt). Er beweist, dass die Engine
 * ohne Sonderfälle läuft: Haupt-Figuren, Fill-Bevölkerung mit Tagesablauf, Orkan-Räumung, Tierwelt und Klang kommen allein aus diesen Daten
 * (`tests/islandLife.test.ts`). Noch keiner Insel der Welt zugeordnet – eine neue Insel bekommt ihr Leben über `LIFE_BLUEPRINTS`.
 */
import type { FillRoleDef, IslandLifeBlueprint, LifeZone, P2 } from '../life/islandLifeBlueprint';

/** Wege: Steg (Süden) → Platz → Wachstube (Westen), Werkplatz (Osten), Schankzelt (Norden) */
const STEG: P2[] = [[0, -40], [0, -28], [0, -16]];
const RING: P2[] = [[0, -16], [-12, -10], [-14, 2], [-6, 12], [6, 12], [14, 2], [12, -10], [0, -16]];
const ZELT: P2[] = [[-6, 12], [-4, 20], [0, 22]];
const WACHE: P2[] = [[-14, 2], [-22, 2]];
const WERK: P2[] = [[14, 2], [22, 0]];

const ZONES: LifeZone[] = [
  { id: 'steg_arbeit', kind: 'work', spots: [[-1.2, -34, 0], [1.2, -30, Math.PI], [-1.2, -24, 0]] },
  { id: 'platz', kind: 'stand', spots: [[-4, -4, 0.5], [4, -6, -0.5], [0, 4, Math.PI]] },
  { id: 'platz_runde', kind: 'talk', spots: [[-6, 4, 0], [6, 4, 0]] },
  { id: 'zelt', kind: 'stand', spots: [[-2, 21, 0], [2, 21, 0], [0, 23, Math.PI]], covered: true, indoor: true },
  { id: 'wachstube', kind: 'stand', spots: [[-21, 3, 1.57], [-21, 1, 1.57]], covered: true, indoor: true },
  { id: 'vordach', kind: 'stand', spots: [[21, 1.5, -1.57], [21, -1.5, -1.57]], covered: true },
];

const ROLES: FillRoleDef[] = [
  {
    role: 'dock', count: 3, npc: 'buerger', speed: [1.1, 1.4], scale: [0.98, 1.06], hardy: true,
    schedule: {
      morgen: { zones: ['steg_arbeit'], act: 'work', out: 1 },
      mittag: { zones: ['steg_arbeit', 'platz'], act: 'work', out: 1 },
      abend: { zones: ['zelt'], act: 'sit', out: 0.8 },
      nacht: { zones: ['zelt'], act: 'sit', out: 0.2 },
    },
    rain: ['vordach'], orkan: ['zelt'],
  },
  {
    role: 'kunde', count: 3, npc: 'buerger', speed: [0.95, 1.2], scale: [0.92, 1.04],
    schedule: {
      morgen: { zones: ['platz', 'platz_runde'], act: 'stand', out: 1 },
      mittag: { zones: ['platz_runde', 'platz'], act: 'stand', out: 1 },
      abend: { zones: ['platz_runde'], act: 'stand', out: 0.5 },
      nacht: { zones: ['platz'], act: 'stand', out: 0 },
    },
    rain: ['vordach', 'zelt'], orkan: ['zelt', 'wachstube'],
  },
  {
    role: 'seemann', count: 2, npc: 'pirat', speed: [1.05, 1.3], scale: [0.96, 1.08],
    schedule: {
      morgen: { zones: ['steg_arbeit', 'platz'], act: 'stand', out: 1 },
      mittag: { zones: ['platz_runde'], act: 'stand', out: 1 },
      abend: { zones: ['zelt'], act: 'sit', out: 1 },
      nacht: { zones: ['zelt'], act: 'sit', out: 0.7 },
    },
    rain: ['zelt'], orkan: ['zelt'],
  },
  {
    role: 'wache', count: 3, npc: 'marine', speed: [1.0, 1.12], scale: [1.0, 1.06], hardy: true,
    schedule: {
      morgen: { zones: [], act: 'patrol', out: 1 },
      mittag: { zones: [], act: 'patrol', out: 1 },
      abend: { zones: [], act: 'patrol', out: 1 },
      nacht: { zones: [], act: 'patrol', out: 1 },
    },
    rain: ['wachstube'], orkan: ['wachstube'],
  },
  {
    role: 'buerger', count: 2, npc: 'buerger', speed: [0.85, 1.1], scale: [0.9, 1.02],
    schedule: {
      morgen: { zones: ['platz'], act: 'stand', out: 1 },
      mittag: { zones: ['zelt'], act: 'sit', out: 1 },
      abend: { zones: ['platz_runde'], act: 'stand', out: 0.6 },
      nacht: { zones: ['platz'], act: 'stand', out: 0 },
    },
    rain: ['vordach'], orkan: ['zelt'],
  },
];

export const outpostPresetBlueprint: IslandLifeBlueprint = {
  id: 'aussenposten',
  seed: 0x0a55e7,
  heroNpcs: [
    { id: 'posten_kommandant', work: [-20, 2, 1.57], shelter: [-21, 2, 1.57], act: 'mayor', interaction: 'quest', props: 'Kartentisch der Wachstube' },
    { id: 'posten_haendler', work: [20, 0, -1.57], shelter: [21, 0, -1.57], act: 'stall', interaction: 'shop', props: 'Kistenstand unter dem Vordach' },
    { id: 'posten_wirtin', work: [0, 21, Math.PI], shelter: [0, 21, Math.PI], act: 'host', interaction: 'hire', props: 'Schankbrett im Zelt' },
  ],
  fillPopulation: {
    roles: ROLES, zones: ZONES,
    patrolLoops: [
      { id: 'ring', pts: RING.slice(0, -1), post: [-21, 2, 1.57] },
      { id: 'steg', pts: [[0, -16], [0, -28], [0, -40], [0, -28]], post: [21, 0, -1.57] },
    ],
    shelters: ['zelt', 'wachstube', 'vordach'],
    seatAnchors: [
      { x: -2.5, z: 20, y: 0.45, yaw: 0, kind: 'bank', zone: 'zelt' },
      { x: -1.5, z: 20, y: 0.45, yaw: 0, kind: 'bank', zone: 'zelt' },
      { x: 1.5, z: 20, y: 0.45, yaw: 0, kind: 'bank', zone: 'zelt' },
      { x: 2.5, z: 20, y: 0.45, yaw: 0, kind: 'bank', zone: 'zelt' },
      { x: 0, z: 24, y: 0.45, yaw: Math.PI, kind: 'hocker', zone: 'zelt' },
    ],
    doors: [{ x: -24, z: 4, yaw: -1.57 }, { x: 24, z: -2, yaw: 1.57 }],
    orkanGuards: 1,
  },
  nav: { paths: [{ id: 'steg', pts: STEG }, { id: 'ring', pts: RING }, { id: 'zelt', pts: ZELT }, { id: 'wache', pts: WACHE }, { id: 'werk', pts: WERK }] },
  wildlife: {
    gullPerches: [{ x: -1.5, y: 1.4, z: -38, yaw: 0 }, { x: 1.5, y: 1.4, z: -38, yaw: Math.PI }, { x: 22, y: 3.2, z: 0, yaw: 1 }],
    gullZones: [{ x: 0, z: -40, r: 18, y: 12 }],
    fishZones: [{ x: -6, z: -36, r: 3.5, depth: 1.0 }],
    dogZones: [{ spots: [[-4, -6, 0.3], [6, 6, 2]], shelter: [21, 1.5, -1.57] }],
    catZones: [{ spots: [[-2, -30, 0.9, 0], [3, 22, 0.8, 2]], shelter: [0, 22, 0] }],
    crabZones: [{ pts: [[-10, -30], [-4, -32]] }],
  },
  audio: { market: { x: 0, z: 0, r: 16 }, tavern: { x: 0, z: 21, r: 6 } },
};
