/**
 * Patch 4.9.8b – Inselleben von Ankerglück als reine Daten (`IslandLifeBlueprint`). Die Engine kennt Ankerglück nicht beim Namen: alles, was
 * hier steht, gilt für jede Insel mit eigenem Blueprint (zweites Beispiel: `outpostLifeBlueprint.ts`). Orte in Inselkoordinaten; Wege,
 * Plätze, Sitze und Türen kommen aus `ankerLifeNav.ts` (gegen die offline gebaute Stadt geprüft in `tests/islandLife.test.ts`).
 */
import type { CarryRoute, FillRoleDef, HeroNpcDef, IslandLifeBlueprint, LifeZone, P2, PatrolLoop, SeatAnchor } from '../life/islandLifeBlueprint';
import { ANKER_CAT_PERCHES, ANKER_CRAB_LINES, ANKER_DOORS, ANKER_GULL_PERCHES, ANKER_HERO_SPOTS, ANKER_NAV_HUBS, ANKER_NAV_PATHS, ANKER_SEATS, ANKER_ZONE_SPOTS } from './ankerLifeNav';

const H = ANKER_HERO_SPOTS;
const hero = (id: string, act: HeroNpcDef['act'], interaction: HeroNpcDef['interaction'], props: string): HeroNpcDef => ({ id, work: H[id].work, shelter: H[id].shelter, act, interaction, props });

/** Je Mechanik genau eine Person (Laden, Aufträge, Anheuern, Schmiede); alle 11 Bewohner aus `TOWN_NPCS` */
const HEROES: HeroNpcDef[] = [
  hero('bodo', 'hammer', 'forge', 'Amboss, Esse, Hammer – Schlag im Takt des 3D-Amboss-Klangs'),
  hero('grete', 'counter', 'shop', 'Waffenständer und Werkbank der Schmiede (Waffenladen)'),
  hero('wirt', 'host', 'hire', 'Schanktisch und Fässer der Taverne (Zimmer, Würfeln)'),
  hero('mara', 'stall', 'shop', 'Gewürzstand am Löwenbrunnen (Proviant)'),
  hero('ilse', 'harbor', 'shop', 'Kai vor dem Hafenamt (Hafenkapitänin, Schiffsausbau)'),
  hero('hinnerk', 'net', 'quest', 'Fischersteg mit Netz und Kisten'),
  hero('ole', 'net', 'dialog', 'Kai West bei den Fischkisten'),
  hero('jasper', 'yard', 'shop', 'Werft am Ost-Kai (Schiffbau)'),
  hero('ilyas', 'shrine', 'shop', 'Faji-Schrein am Domplatz'),
  hero('konrad', 'drill', 'quest', 'Übungspuppen am Piratenplatz'),
  hero('gerstenkorn', 'mayor', 'quest', 'Hangstraße vor dem Gouverneurspalast (Treue, Kriegsrat)'),
];

const Z = ANKER_ZONE_SPOTS;
const zone = (id: string, kind: LifeZone['kind'], more: Partial<LifeZone> = {}): LifeZone => ({ id, kind, spots: Z[id] ?? [], ...more });
const ZONES: LifeZone[] = [
  zone('kai_arbeit', 'work'), zone('steg_arbeit', 'work'),
  zone('markt_kunde', 'stand'), zone('markt_runde', 'talk'),
  zone('gasse', 'stand'), zone('gasse_runde', 'talk'), zone('laternen_runde', 'talk'), zone('piratenplatz', 'talk'), zone('kai_seeleute', 'talk'), zone('bastion', 'stand'),
  zone('taverne', 'stand', { covered: true, indoor: true }), zone('kathedrale', 'stand', { covered: true, indoor: true }), zone('schmiede', 'stand', { covered: true, indoor: true }),
  zone('veranda', 'stand', { covered: true }),
  zone('arkade_w', 'stand', { covered: true }), zone('arkade_amt', 'stand', { covered: true }), zone('arkade_o', 'stand', { covered: true }), zone('arkade_kg', 'stand', { covered: true }),
];

/** Streifen: Kai, Markt, Torbögen, Nordmauer, Ostmauer mit Tor, Bastion; `post` = Posten im Orkan (die ersten `orkanGuards` Wachen) */
const hub = (id: string): P2 => ANKER_NAV_HUBS[id];
const PATROLS: PatrolLoop[] = [
  { id: 'kai', pts: [hub('K2'), hub('K5'), hub('K8'), hub('K10'), hub('K8'), hub('K5')], post: Z.arkade_amt[0] },
  { id: 'tor', pts: [hub('O4'), hub('TOR'), hub('KR2'), hub('KR3'), hub('KR2'), hub('TOR')], post: [hub('TOR')[0], hub('TOR')[1], 2.2] },
  { id: 'bastion', pts: [hub('KR3'), hub('B1'), hub('B2'), hub('B3'), hub('B2'), hub('B1')], post: [hub('B2')[0], hub('B2')[1], 3.0] },
  { id: 'markt', pts: [hub('M1'), hub('M2'), hub('M3'), hub('M4')], post: [hub('MN')[0], hub('MN')[1], 0] },
  { id: 'boegen', pts: [hub('H1'), hub('M3'), hub('MW'), hub('W2'), hub('PP2'), hub('W3'), hub('W1'), hub('M2'), hub('MN'), hub('G1'), hub('G2'), hub('M1'), hub('M4'), hub('H2')], post: [hub('G1')[0], hub('G1')[1], 0] },
  { id: 'nordmauer', pts: [hub('DG2'), hub('DG1'), hub('NW2'), hub('NW3'), hub('NW4'), hub('NW3'), hub('NW2'), hub('DG1')], post: [hub('NW3')[0], hub('NW3')[1], 0] },
  { id: 'ostmauer', pts: [hub('HS5'), hub('OG1'), hub('OW2'), hub('OG2'), hub('OG3'), hub('OG2'), hub('OW2'), hub('OG1')], post: [hub('OG1')[0], hub('OG1')[1], 1.5] },
];

const SEATS: SeatAnchor[] = ANKER_SEATS.map(([x, z, y, yaw, kind, zn]) => ({ x, z, y, yaw, kind, zone: zn }));

/**
 * Fill-Bevölkerung: fünf Rollen mit gedeckter Kleidung, eigenen Größen und Gangarten. 4.9.8b-Polish: 40 statt 24 (Kai 8, Markt 11, Seeleute 7,
 * Wachen 7 = eine je Streife samt Nord- und Ostmauer, Bürger 7 in Gassen, Bänken und Kathedrale) – mit den 11 Haupt-Figuren 51 Bewohner. Tagesablauf je Rolle: Zonen, Tätigkeit, Anteil draußen.
 * Regen schickt die Stadt unter die Arkaden, Sturm in die Unterstände, der Orkan in Taverne, Kathedrale und Schmiede (Wachen halten Posten).
 */
const ROLES: FillRoleDef[] = [
  {
    role: 'dock', count: 6, npc: 'buerger', speed: [1.15, 1.45], scale: [0.98, 1.08], hardy: true,
    schedule: {
      morgen: { zones: ['kai_arbeit', 'kai_arbeit', 'steg_arbeit'], act: 'work', out: 0.95 },
      mittag: { zones: ['steg_arbeit', 'kai_arbeit', 'kai_arbeit'], act: 'work', out: 0.95 },
      abend: { zones: ['taverne', 'stegbar'], act: 'sit', out: 0.5 },
      nacht: { zones: ['taverne'], act: 'sit', out: 0.08 },
    },
    rain: ['arkade_w', 'arkade_amt', 'arkade_o'], orkan: ['taverne', 'schmiede'],
  },
  {
    role: 'kunde', count: 11, npc: 'buerger', speed: [0.95, 1.25], scale: [0.92, 1.04],
    schedule: {
      morgen: { zones: ['markt_kunde', 'markt_runde', 'markt_kunde'], act: 'stand', out: 0.85 },
      mittag: { zones: ['markt_runde', 'markt_kunde', 'markt_kunde', 'gasse'], act: 'stand', out: 0.94 },
      abend: { zones: ['laternen_runde'], act: 'stand', out: 0.6 },
      nacht: { zones: ['gasse'], act: 'stand', out: 0 },
    },
    rain: ['arkade_w', 'arkade_amt', 'veranda', 'arkade_o'], orkan: ['kathedrale', 'taverne'],
  },
  {
    role: 'seemann', count: 7, npc: 'pirat', speed: [1.05, 1.35], scale: [0.96, 1.08],
    schedule: {
      morgen: { zones: ['kai_seeleute', 'bastion', 'piratenplatz'], act: 'stand', out: 0.7 },
      mittag: { zones: ['kai_seeleute', 'piratenplatz', 'bastion', 'gasse_runde'], act: 'stand', out: 0.85 },
      abend: { zones: ['taverne', 'stegbar'], act: 'sit', out: 0.95 },
      nacht: { zones: ['taverne'], act: 'sit', out: 0.6 },
    },
    rain: ['veranda', 'arkade_w', 'taverne'], orkan: ['taverne'],
  },
  {
    role: 'wache', count: 7, npc: 'marine', speed: [1.0, 1.15], scale: [1.0, 1.07], hardy: true,
    schedule: {
      morgen: { zones: [], act: 'patrol', out: 1 },
      mittag: { zones: [], act: 'patrol', out: 1 },
      abend: { zones: [], act: 'patrol', out: 1 },
      nacht: { zones: [], act: 'patrol', out: 0.85 },
    },
    rain: ['arkade_amt', 'arkade_w'], orkan: ['schmiede', 'arkade_amt'],
  },
  {
    role: 'buerger', count: 7, npc: 'buerger', speed: [0.85, 1.15], scale: [0.9, 1.02],
    schedule: {
      morgen: { zones: ['gasse', 'markt_runde'], act: 'stand', out: 0.7 },
      mittag: { zones: ['bank', 'gasse_runde', 'veranda'], act: 'sit', out: 0.9 },
      abend: { zones: ['kathedrale', 'laternen_runde'], act: 'sit', out: 0.5 },
      nacht: { zones: ['gasse'], act: 'stand', out: 0 },
    },
    rain: ['arkade_w', 'arkade_amt', 'arkade_o', 'veranda'], orkan: ['kathedrale', 'schmiede', 'taverne'],
  },
  {
    // 6.0: zwei der acht Kai-Leute tragen Kisten und Fässer zwischen Kai und Hauptsteg (am Ende der Liste: Aussehen aller anderen bleibt)
    role: 'dock', count: 2, npc: 'buerger', speed: [1.15, 1.35], scale: [0.98, 1.06], hardy: true,
    schedule: {
      morgen: { zones: ['kai_arbeit'], act: 'carry', out: 1 },
      mittag: { zones: ['kai_arbeit'], act: 'carry', out: 1 },
      abend: { zones: ['taverne', 'stegbar'], act: 'sit', out: 0.6 },
      nacht: { zones: ['taverne'], act: 'sit', out: 0 },
    },
    rain: ['arkade_w', 'arkade_amt', 'arkade_o'], orkan: ['taverne', 'schmiede'],
  },
];

/** 6.0: Strecken der Kistenträger (Kai Ost und West ↔ Hauptsteg; Plätze gegen die offline gebaute Stadt geprüft in `tests/harborLife600.test.ts`) */
const CARRY: CarryRoute[] = [
  { id: 'ost', a: { at: [26.35, -99.95, 0], slots: [[25.84, -99.36, -0.72], [26.86, -99.36, 0.72]] }, b: { at: [-1.65, -146.95, 1.6], slots: [[-1.05, -146.45, 0.88], [-1.08, -147.48, 2.32]] }, loads: ['kiste', 'fass', 'kiste'] },
  { id: 'west', a: { at: [-33, -102, 0], slots: [[-33.51, -101.41, -0.72], [-32.49, -101.41, 0.72]] }, b: { at: [-5.35, -134, -1.6], slots: [[-5.92, -134.53, -2.32], [-5.95, -133.5, -0.88]] }, loads: ['fass', 'kiste', 'fass'] },
];

export const ANKER_LIFE: IslandLifeBlueprint = {
  id: 'ankerglueck',
  seed: 0x4a1b98b,
  heroNpcs: HEROES,
  fillPopulation: {
    roles: ROLES, zones: ZONES, patrolLoops: PATROLS,
    shelters: ['taverne', 'kathedrale', 'schmiede', 'veranda', 'arkade_w', 'arkade_amt', 'arkade_o', 'arkade_kg'],
    seatAnchors: SEATS,
    doors: ANKER_DOORS.map(([x, z, yaw]) => ({ x, z, yaw })),
    orkanGuards: 3,
    carry: CARRY,
  },
  nav: { paths: ANKER_NAV_PATHS },
  wildlife: {
    gullPerches: ANKER_GULL_PERCHES.map(([x, y, z], i) => ({ x, y, z, yaw: (i * 2.39996) % (Math.PI * 2) })),
    gullZones: [
      { x: -2, z: -135, r: 34, y: 13 }, { x: -8, z: -104, r: 30, y: 10 }, { x: -54, z: 14, r: 18, y: 34 },
      { x: 0, z: 34, r: 36, y: 22 }, { x: 96, z: -100, r: 22, y: 20 },
    ],
    fishZones: [
      { x: -22, z: -120, r: 4.5, depth: 1.15 }, { x: 10, z: -124, r: 5, depth: 1.3 }, { x: -30, z: -115, r: 4, depth: 1.15 },
      { x: 22, z: -116, r: 4.5, depth: 1.1 }, { x: -40, z: -124, r: 4.5, depth: 1.2 },
    ],
    dogZones: [
      { spots: [[-14, -99.2, 0.4], [4, -98.4, -2.2], [-24, -100, 1.8]], shelter: Z.arkade_amt[1] },
      { spots: [[-27.5, -55, 0.6], [-12, -63, 2.6], [-30.6, -68.6, -1.4]], shelter: Z.veranda[0] },
      { spots: [[-34.5, -44.5, 0.9], [-62.8, -55.8, 2]], shelter: Z.veranda[2] },
    ],
    catZones: [
      { spots: ANKER_CAT_PERCHES.filter(([x, , z]) => z < -95 && x < 10).map(([x, y, z, fx, fz], i) => [x, z, y, i * 1.7, fx, fz]), shelter: Z.arkade_w[2] },
      { spots: ANKER_CAT_PERCHES.filter(([x, , z]) => z > -95 && x < -15).map(([x, y, z, fx, fz], i) => [x, z, y, i * 1.3, fx, fz]), shelter: Z.veranda[1] },
      { spots: ANKER_CAT_PERCHES.filter(([x, , z]) => z > -95 && x >= -15).map(([x, y, z, fx, fz], i) => [x, z, y, i * 2.1, fx, fz]), shelter: Z.arkade_amt[2] },
      { spots: ANKER_CAT_PERCHES.filter(([x, , z]) => z < -95 && x >= 10).map(([x, y, z, fx, fz], i) => [x, z, y, i * 0.9, fx, fz]), shelter: Z.arkade_o[1] },
    ],
    crabZones: ANKER_CRAB_LINES.map((pts) => ({ pts })),
  },
  audio: { market: { x: -16, z: -66, r: 34 }, tavern: { x: -40, z: -47, r: 9 } },
};
