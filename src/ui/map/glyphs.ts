// 6.0 – Zeichensatz der Karten: ein von Hand gezeichneter Satz für Seekarte, Ortskarte, Kompass, Minikarte und Legenden. Orte und Aufgaben sitzen
// als Medaillon in einem Messingreif, Schiffe, Festungen und Kämpfe stehen frei. Jedes Zeichen wird je Größe und Farbe EINMAL in ein kleines Bild
// gezeichnet und danach nur noch gestempelt (scharf auf ganze Bildpunkte gesetzt, nichts Neues je Bild).
import { PARTY_COLORS } from '../../data/partyMarks';
import type { GoodId } from '../../data/economy';
import { mapPalette, type PoiKind } from './mapMarks';

type Ctx = CanvasRenderingContext2D;
/** Pfad (24er-Feld, Mitte 0/0), Füllung, Strich, Strichstärke. `$` = Farbe des Aufrufs */
type Layer = readonly [string, string | null, (string | null)?, number?];
interface Def { /** Medaillon mit Reif in dieser Farbe; fehlt = freistehend */ ring?: string; /** Grund des Medaillons */ bed?: string; col?: string; l: readonly Layer[]; name: string }

const IV = '#f1e6cb', GO = '#e7bd62', INK = '#1a120a', RED = '#d9503c', WOOD = '#b97f3f';
const SHIP = 'M.5-8V1.4H6.4C6-3 4-6.300.5-8ZM-.9-6.200V1.400H-5.800C-5.100-2.200-3.400-4.800-.9-6.200Z', HULL = 'M-7.800 2.600H7.800L5.600 6.800H-5.200Z';
const SKULL = 'M0-6.800C3.900-6.800 6-4.400 6-1.500C6 .6 5 1.900 3.700 2.700V5.600H1.800V4H.7V5.600H-.7V4H-1.800V5.600H-3.700V2.700C-5 1.900-6 .6-6-1.500C-6-4.400-3.900-6.800 0-6.800Z';
const EYES = 'M-4-1.300A1.600 1.600 0 1 1-.8-1.300A1.600 1.600 0 1 1-4-1.300ZM.8-1.300A1.600 1.600 0 1 1 4-1.300A1.600 1.600 0 1 1 .8-1.300ZM0 .4L.9 2.200H-.9Z';
const FORT = 'M-8.500 7.500V-5.500H-6.800V-3.700H-5.100V-5.500H-3.400V-1H3.400V-5.500H5.100V-3.700H6.800V-5.500H8.500V7.500H1.900V3.800C1.900 1.100-1.900 1.100-1.900 3.800V7.500Z';
const CITA = 'M-9.500 7.800V-2.300L-7.300-6.200L-5.100-2.300V-.2H-2.700V-4.800L0-10L2.700-4.800V-.2H5.100V-2.300L7.300-6.200L9.500-2.300V7.800H1.900V4C1.900 1.300-1.900 1.300-1.900 4V7.800Z';

export const GLYPH: Readonly<Record<PoiKind, Def>> = {
  quest: { name: 'Auftrag', ring: GO, l: [['M-2-7H2L1 1.600H-1ZM-1.800 4.700A1.800 1.800 0 1 1 1.800 4.700A1.800 1.800 0 1 1-1.800 4.700Z', '#ffd569']] },
  turnin: { name: 'Auftrag abgeben', ring: GO, l: [['M-3.900-3.200C-3.900-6.300-1.900-7.300.1-7.300C2.600-7.300 4.200-5.800 4.200-3.700C4.200-.9 1.300-.5 1.200 2.100H-1.300C-1.300-1.300 1.500-1.500 1.500-3.600C1.500-4.500.9-5.100 0-5.100C-1.100-5.100-1.600-4.300-1.600-3.200ZM-1.700 5.200A1.700 1.700 0 1 1 1.700 5.200A1.700 1.700 0 1 1-1.700 5.200Z', '#ffd569']] },
  npc: { name: 'Bewohner', ring: '#a48a5a', l: [['M-2.900-3.400A2.900 2.900 0 1 1 2.900-3.400A2.900 2.900 0 1 1-2.900-3.400ZM-5.600 6.200C-5.400 1.700-2.800.6 0 .6S5.400 1.700 5.600 6.200Z', IV]] },
  harbormaster: { name: 'Hafenmeister', ring: '#7fd0a0', l: [['M0-3.600V6M-3.200-1.600H3.200M-5.800 1.900C-5.200 4.800-2.600 6.300 0 6.300S5.200 4.800 5.800 1.900', null, GO, 1.7], ['M-1.500-5.200A1.500 1.500 0 1 1 1.500-5.200A1.500 1.500 0 1 1-1.500-5.200', null, GO, 1.300], ['M-7.200 3.200L-5.900.2L-3.800 2.600ZM7.200 3.200L5.900.2L3.800 2.600Z', GO]] },
  tavern: { name: 'Taverne', ring: GO, l: [['M2.200-1.300H4.500C5.900-1.300 5.900 3.300 4.500 3.300H2.200', null, IV, 1.400], ['M-5-3H2.400V5.900H-5Z', WOOD, INK, .7], ['M-2.600-2V5.600M0-2V5.600', null, INK, .7], ['M-5.600-3C-6.200-5.400-3.900-6.200-3.200-5.300C-2.600-7.200.4-7 .6-5.400C2.200-6.200 3.700-4.800 2.900-3C1.900-1.700.7-2.600.2-2.700C-.6-1.100-2.200-1.700-2.500-2.500C-3.700-1.500-5-1.900-5.600-3Z', IV]] },
  smith: { name: 'Schmiede', ring: '#c98a5a', l: [['M-6.700-.9H3C3.500.5 5 .6 6.700.6C5.300 2.200 3.100 2.200 1.900 2.700L2.600 4.700H4.200V6.400H-4.200V4.700H-2.600L-1.900 2.700C-4.200 2.300-6.100 1.300-6.700-.9Z', '#c9ccd0'], ['M-5.600-2.800L1.200-5', null, WOOD, 1.500], ['M.3-7.600L4.300-6.300L3.100-2.900L-.8-4.200Z', '#e6e8ea']] },
  trader: { name: 'Händler', ring: GO, l: [['M0-6.500V5.600M-5.200-4.300H5.200', null, GO, 1.300], ['M-3.400 5.200H3.400V6.600H-3.400Z', GO], ['M-5.200-4.300L-7.400.8M-5.200-4.300L-3 .8M5.200-4.300L3 .8M5.200-4.300L7.400.8', null, IV, .7], ['M-7.900.8H-2.500C-2.800 3.300-7.600 3.300-7.900.8ZM2.500.8H7.900C7.600 3.300 2.800 3.300 2.500.8Z', IV]] },
  shrine: { name: 'Faji-Kristall', ring: '#7ecfd8', l: [['M-4.700 5.800L-6.300.8L-4.300-1.600L-2.600 5.800ZM4.700 5.800L6.300 1.600L4.500-.4L2.600 5.800Z', '#6fb9c6'], ['M0-7.400L3.400-2.600L2.200 5.900H-2.200L-3.400-2.600Z', '#c5f2f2'], ['M0-7.400L-.8-1.800L-2.200 5.900M-.8-1.800L3.400-2.600', null, '#4f99a8', .7]] },
  yard: { name: 'Werft', ring: '#7fd0a0', l: [['M0-7V7M-7 0H7M-4.950-4.950L4.950 4.950M4.950-4.950L-4.950 4.950', null, WOOD, 1.300], ['M-4.400 0A4.400 4.400 0 1 1 4.400 0A4.400 4.400 0 1 1-4.400 0', null, GO, 1.500], ['M-1.500 0A1.500 1.500 0 1 1 1.500 0A1.500 1.500 0 1 1-1.500 0', IV]] },
  ship: { name: 'Eigenes Schiff', ring: '#7fd0a0', l: [[SHIP, IV], [HULL, WOOD, INK, .5], ['M-.2-8.400V2.600', null, WOOD, 1], ['M-.2-8.400L-3.400-7.300L-.2-6.300Z', '#5fd39a']] },
  pier: { name: 'Anleger', ring: '#7fb4c8', l: [['M-3.200-5.600H3.200C4.500-5.600 4.500-3.200 3.200-3.200H2.300V4.600H-2.300V-3.200H-3.200C-4.500-3.200-4.500-5.600-3.200-5.600Z', '#c7cbd0'], ['M-6 4.600H6V6.200H-6Z', WOOD], ['M-6.200 1.800C-3.600.2 3-.6 2.600 1.400C2.200 3-2.800 1.200-2.600-.4', null, '#ead6a2', 1.200]] },
  chest: { name: 'Schatz', ring: GO, l: [['M-6.300-.6C-6.300-4.400-4.700-5.600-3-5.600H3C4.700-5.600 6.300-4.400 6.300-.6Z', '#a86a30'], ['M-6.300.3H6.300V5.700H-6.300Z', WOOD], ['M-4.100-5.300V5.700M4.100-5.300V5.700', null, GO, 1.200], ['M-1.500-1.400H1.500V2.200H-1.500Z', '#ffd569']] },
  gate: { name: 'Festungstor', ring: RED, l: [['M-6.300 6.300V-3.800H-4.600V-5.700H-2.700V-3.800H-.9V-5.700H.9V-3.800H2.700V-5.700H4.600V-3.800H6.300V6.300H2.800V2.200C2.800-1.300-2.800-1.300-2.800 2.200V6.300Z', '#d8cbb0'], ['M-1.300.4V6.300M0-.1V6.300M1.300.4V6.300M-2.600 3H2.600', null, '#8a6a3e', .8]] },
  battery: { name: 'Küstenbatterie', ring: RED, l: [['M-6.800.1L4.800-5L6.500-1.600L-5 3.600Z', '#c9ccd0'], ['M-4.400 3.300A3 3 0 1 1 1.600 3.300A3 3 0 1 1-4.400 3.300', WOOD, INK, .7], ['M-1.400.4V6.200M-4.300 3.300H1.500', null, INK, .8], ['M4 4.600A1.700 1.700 0 1 1 7.400 4.600A1.700 1.700 0 1 1 4 4.600Z', '#c9ccd0']] },
  raid: { name: 'Überfall', ring: RED, bed: '#3a120d', l: [[SKULL, IV], [EYES, '#3a120d']] },
  boss: { name: 'Boss', ring: '#e0604a', bed: '#3a120d', l: [['M-5.300 0C-5.300-3.500-3.100-4.900 0-4.900S5.300-3.500 5.300 0C5.300 1.900 4.500 3 3.300 3.700V6.300H1.600V4.900H.6V6.300H-.6V4.900H-1.600V6.300H-3.300V3.700C-4.500 3-5.300 1.900-5.300 0Z', IV], ['M-3.600.2A1.400 1.400 0 1 1-.8.2A1.400 1.400 0 1 1-3.600.2ZM.8.2A1.400 1.400 0 1 1 3.600.2A1.400 1.400 0 1 1 .8.2Z', '#3a120d'], ['M-4.300-4.300L-4.900-8L-2.200-6.300L0-9L2.200-6.300L4.900-8L4.300-4.300Z', GO, INK, .5]] },
  flotsam: { name: 'Treibgut', ring: '#b09a6a', l: [['M-3.700-5.800H3.700C5.300-2 5.300 2 3.700 5.800H-3.700C-5.300 2-5.300-2-3.700-5.800Z', WOOD, INK, .5], ['M-4.700-3H4.700M-4.700 3H4.700', null, '#c9ccd0', 1.200], ['M-1.300-5.600V5.600M1.300-5.600V5.600', null, '#7a4f22', .7]] },
  worldboss: { name: 'Seeungeheuer', ring: '#e0604a', bed: '#3a120d', l: [['M-3.300 1.200C-3.900 4-6.300 2.600-6.700 5.200M-1.300 1.800C-1.200 4.200-3.200 4.600-2.700 6.800M3.300 1.200C3.900 4 6.300 2.600 6.700 5.200M1.300 1.800C1.200 4.200 3.200 4.600 2.700 6.800', null, '#f0a08a', 1.600], ['M-3.900 1.800C-6-4.400-2.300-7.600 0-7.600S6-4.400 3.900 1.800C2 3-2 3-3.900 1.800Z', '#f0a08a'], ['M-2.900-.4L-.6.5L-2.600 1.400ZM2.900-.4L.6.5L2.600 1.400Z', '#3a120d']] },
  blockade: { name: 'Hafenblockade', ring: RED, l: [['M-6.600-1.200C-6.600-3.300-1.800-3.300-1.800-1.200V1.200C-1.800 3.300-6.600 3.300-6.600 1.200ZM1.800-1.200C1.800-3.300 6.600-3.300 6.600-1.200V1.200C6.600 3.300 1.800 3.300 1.800 1.200Z', null, '#d5d8dc', 1.700], ['M-3.400 0H3.400', null, '#d5d8dc', 1.900]] },
  castaway: { name: 'Schiffbrüchige', ring: '#f09a7a', l: [['M-4.700 0A4.700 4.700 0 1 1 4.700 0A4.700 4.700 0 1 1-4.700 0', null, IV, 3.200], ['M-1.700-4.400A4.700 4.700 0 0 1 1.700-4.400M-1.700 4.400A4.700 4.700 0 0 0 1.700 4.400M-4.400-1.700A4.700 4.700 0 0 0-4.400 1.700M4.400-1.700A4.700 4.700 0 0 1 4.400 1.700', null, RED, 3.200]] },
  smuggler: { name: 'Schmuggler', ring: '#b99ae0', l: [['M-2.500-4.300C-2.500-7.600 2.500-7.600 2.500-4.300', null, IV, 1], ['M-3.300-4.400H3.300L4-2.600H-4ZM-3.900 4.400H3.900V6.200H-3.900Z', '#c9ccd0'], ['M-3.200-2.600H3.200L3.600 4.400H-3.600Z', '#4a3a66'], ['M0-1.800C1.900.2 2.100 1.500 1.500 2.900C.9 4-.9 4-1.500 2.900C-2 1.500-.9 1 0-1.800Z', '#ffcf6a']] },
  hunt: { name: 'Schatzkarte', ring: GO, bed: '#d8c08c', l: [['M-6.300-3.200C-4.200-6-2-4.200-2.800-1.600', null, '#6b4a22', 1], ['M-3-1L5 5.200M5-1L-3 5.200', null, '#b0301e', 2.400]] },
  supply: { name: 'Nachschub', ring: '#c9a35a', l: [['M-5.600-4.800H5.600V5.600H-5.600Z', WOOD, INK, .5], ['M-5.600-2.200H5.600M-5.600 3H5.600M-5-4.400L5 5.200', null, '#7a4f22', 1.100], ['M-5.600-4.800H5.600V5.600H-5.600Z', null, '#e0b46a', 1]] },
  wreck: { name: 'Schatzwrack', ring: GO, l: [['M-4.600 2.600L-1.600-7.200', null, '#8a6234', 1.400], ['M-2.200-6.600C1.400-6.200 3.400-4 3.200-1.200L1 -2.200L.2 .4L-3.400-1.400Z', IV], ['M-7.600.4L-1.800 2.200L-3 6.400L-6 5.400ZM.8 2.600L3.400 1.600L7.400-1.200L6.800 4L2.600 6.400L1.600 5Z', WOOD, INK, .5], ['M-7.400 7.200C-5.600 6-4 8-2.200 6.900S1.200 6 3 7.100S6.200 7.600 7.400 6.600', null, '#9cc4c4', 1.100], ['M2.400-.2A1.300 1.300 0 1 1 5-.2A1.300 1.300 0 1 1 2.400-.2Z', '#ffd569', INK, .4]] },
  ghost: { name: 'Geisterschiff', ring: '#6fe0b4', bed: '#0c2824', l: [[SHIP, '#c8f7e2'], ['M1.500-4.600L4.400-1.800M-4.600-1.600L-1.800-.2M2.400-1.400L5.200.8', null, '#2f6a58', .9], [HULL, '#4f9c84'], ['M-.2-8.600V2.600', null, '#9fe8cc', .9], ['M-6.600 4.300H6M-5.600-6.200A.9.9 0 1 1-3.800-6.200A.9.9 0 1 1-5.600-6.200', null, '#d8fff0', .7]] },
  distress: { name: 'Havarist im Sturm', ring: '#ff8f5a', l: [['M-8 1.200L6.800 4.200L3.800 7.200L-5.400 5.600Z', WOOD, INK, .5], ['M-2.800 2.200L-1.400-3.200M-1.400-3.200L-5.600-4.800', null, '#8a6234', 1.500], ['M3.400-9L4.300-6.200L7.100-5.300L4.300-4.400L3.400-1.600L2.500-4.400L-.3-5.300L2.500-6.200Z', '#ffc46a'], ['M3-1.200C2.600.4 2 1.600.8 2.600', null, '#ff8f5a', 1]] },
  hunters: { name: 'Piratenjäger', ring: '#7f9fd8', l: [[SHIP, '#dfe6f2'], [HULL, '#5a4a3a', INK, .5], ['M-.2-8.600V2.600', null, '#5a4a3a', 1], ['M-.2-8.600L4-7.600L-.2-6.400Z', RED], ['M1.300-1.600H5.600M-4.800-1H-1.300', null, RED, 1.200]] },
  warquest: { name: 'Kriegs-Einsatz', col: '#d9503c', l: [['M0-8.600C2.600-6.800 5-6 7.200-5.800C7.200.8 4.700 5.600 0 8.300C-4.700 5.600-7.200.8-7.200-5.800C-5-6-2.600-6.800 0-8.600Z', '$', GO, 1.400], ['M0-5.800V4.600M-2.600 1.800H2.600', null, IV, 1.700], ['M-1.400 4.600H1.400', null, IV, 1.600], ['M-10-4.600C-11.200-2-11.200 1-10 3.600M10-4.600C11.200-2 11.200 1 10 3.600', null, GO, 1.200]] },
  target: { name: 'Auftragsziel', col: GO, l: [['M-8.200 0A8.200 8.200 0 1 1 8.200 0A8.200 8.200 0 1 1-8.200 0', 'rgba(26,18,10,.55)', '$', 1.600], ['M0-10.200L2.100-2.100L10.200 0L2.100 2.100L0 10.200L-2.100 2.100L-10.200 0L-2.100-2.100Z', '#ffe39a'], ['M0-10.200V10.200L-2.100 2.100L-10.200 0L10.200 0L2.100-2.100Z', 'rgba(150,96,24,.55)']] },
  waypoint: { name: 'Eigener Wegpunkt', col: '#6fc6f5', l: [['M-6.500 9.200A4.200 1.700 0 1 1 1.900 9.200A4.200 1.700 0 1 1-6.500 9.200', 'rgba(111,198,245,.35)', '$', 1], ['M-2.300 9.200V-9.600', null, '#e8dcc0', 1.900], ['M-1.600-9.200C2-10.400 4-6.900 9.200-7.900C7.400-5.300 7.400-3.900 9.200-1.500C4-.5 2-3.800-1.600-2.600Z', '$'], ['M-3.500-9.900A1.200 1.200 0 1 1-1.100-9.900A1.200 1.200 0 1 1-3.500-9.900', GO]] },
  enemy: { name: 'Feind', col: RED, l: [['M0-6L5 0L0 6L-5 0Z', '$'], ['M0-6L-5 0L0 0Z', 'rgba(255,255,255,.35)']] },
  fort: { name: 'Grenzfestung', col: '#cfd8e6', l: [[FORT, '$'], ['M-8.500 2.400H-1.900M1.900 2.400H8.500M-6-1.500V1M6-1.500V1', null, 'rgba(26,18,10,.55)', .9]] },
  citadel: { name: 'Zitadelle', col: '#e8dcc0', l: [[CITA, '$'], ['M-9.500 3.200H-1.900M1.900 3.200H9.500M0-3.400V-1.400M-7.300-1.400V.6M7.300-1.400V.6', null, 'rgba(26,18,10,.55)', .9]] },
  kaiser: { name: 'Kaiser-Zitadelle', col: '#cbb0f0', l: [['M-9 10.200V2L-7-1.200L-5 2V3.600H-2.600V0L0-4L2.600 0V3.600H5V2L7-1.200L9 2V10.200H1.800V7.200C1.800 5-1.800 5-1.800 7.200V10.200Z', '$'], ['M-4.600-5.200L-5.400-10.200L-2.500-8L0-11.200L2.500-8L5.400-10.200L4.600-5.200Z', GO]] },
  alarm: { name: 'Alarm', col: '#ff7a48', l: [['M0-8.600L9.200 7.200H-9.200Z', '$'], ['M-1.300-3.600H1.300L.8 2H-.8ZM-1.100 4.600A1.100 1.100 0 1 1 1.100 4.600A1.100 1.100 0 1 1-1.100 4.600Z', INK]] },
  battle: { name: 'Seeschlacht', l: [['M-8.200-8.800L5 4.400M8.200-8.800L-5 4.400', null, IV, 2.500], ['M-8.200-8.800L5 4.400M8.200-8.800L-5 4.400', null, 'rgba(120,130,140,.7)', .7], ['M1.300 6.600L7 .9M-1.300 6.600L-7 .9', null, GO, 2], ['M4.600 4L8 7.600M-4.600 4L-8 7.600', null, WOOD, 2.300], ['M7.200 8.200A1.200 1.200 0 1 1 9.600 8.200A1.200 1.200 0 1 1 7.200 8.200ZM-9.600 8.200A1.200 1.200 0 1 1-7.200 8.200A1.200 1.200 0 1 1-9.600 8.200Z', GO]] },
  galeone: { name: 'Schatzgaleone', l: [[SHIP, '#ffd977'], [HULL, '#a8702c', INK, .5], ['M-7-.4H-5.600M5.700 4.700H-4.500', null, GO, .9], ['M-.2-10V2.600', null, WOOD, 1.100], ['M-.2-10L-3.800-8.800L-.2-7.600Z', RED]] },
  convoy: { name: 'Handelskonvoi', col: '#efe2bf', l: [[SHIP, '$'], ['M1-3.200H5.300M-4.700-1.700H-1.200', null, 'rgba(26,18,10,.35)', .7], [HULL, '#8a6234', INK, .5], ['M-.2-9.400V2.600', null, '#8a6234', 1.100], ['M-.2-9.400L3.600-8.500L-.2-7.500Z', '#5fa8c8']] },
  party: { name: 'Gruppenmitglied', col: PARTY_COLORS.turquoise, l: [['M-8.600 0A8.600 8.600 0 1 1 8.600 0A8.600 8.600 0 1 1-8.600 0', 'rgba(8,26,24,.6)', '$', 1.700], ['M0-7.400L4.600 5L0 2.600L-4.600 5Z', '$']] },
  isle: { name: 'Insel', col: '#d9cba4', l: [['M-9.500 4.200C-7.600.8-5.400.4-4-1.600C-2.600-4-1-5.400.2-5.400C1.700-5.400 2.500-2.700 4.200-1.700C6-.6 8 .9 9.500 4.200Z', '$'], ['M.2-5.400C.6-3-.4-1-.2 1.200C1.600 1.800 4 2.600 9.500 4.200C8 .9 6-.6 4.200-1.700C2.500-2.700 1.700-5.400.2-5.400Z', 'rgba(60,40,16,.4)'], ['M-9.800 6.800C-7.800 5.700-6.600 7.900-4.600 6.800S-1.400 5.700.4 6.800S3.800 7.900 5.600 6.800S8.600 5.900 9.800 6.600', null, '#9cc4c4', 1.100]] },
};

/** Waren der Kontore als kleine Stiche (Überschuss und Bedarf an den Häfen) */
export const GOOD_GLYPH: Readonly<Record<GoodId, Def>> = {
  kanonenstahl: { name: 'Kanonenstahl', l: [['M-8 5L-5.500-.5H1.500L4 5ZM-2.500-1.500L0-6.500H6L8.500-1.500Z', '#c3cad2', INK, .8]] },
  hartholz: { name: 'Hartholz', l: [['M-8-3.500H4.500V3.500H-8Z', WOOD, INK, .8], ['M1.500 0A3 3.500 0 1 1 7.500 0A3 3.500 0 1 1 1.500 0', '#e2b674', INK, .8], ['M-6-1H0M-7 1.300H-1', null, '#6b4a22', .9]] },
  werkzeuge: { name: 'Werkzeuge', l: [['M-1 0V8.500', null, WOOD, 2.600], ['M-6.500-7H4.500L7-4.500L4.500-2H-6.500Z', '#c3cad2', INK, .7]] },
  schwefel: { name: 'Schwefel', l: [['M-8 6.500L-3.500-2L-.5 1.500L3-5.500L8 6.500Z', '#e9cf45', INK, .8], ['M-3.500-2L-2 3M3-5.500L2.500 1', null, '#9c7f16', .9]] },
  obsidian: { name: 'Obsidian', l: [['M-1-8L5.500-2.500L4 6.500L-3.500 7.500L-6-1.500Z', '#5d4b80', '#b9a4e4', 1], ['M-1-8L0 1L4 6.500M0 1L-6-1.500', null, '#b9a4e4', .8]] },
  schmiedekohle: { name: 'Schmiedekohle', l: [['M-8 5.500L-6-1L-1.500-2.500L1 1L3-5L7.500-1.500L8 5.500Z', '#4a4540', '#a79c8c', 1], ['M-3 3.500L-1 1.500M4 2.500L5.500 0', null, '#ff9a4a', 1.200]] },
  gewuerze: { name: 'Gewürze', l: [['M5.500-5C7 1-1.500 7-8 6C-3 4-1.500-1 .5-4.500Z', '#e0503a', INK, .7], ['M3-4.700C3-7 4.500-8 6.500-8', null, '#8fc06a', 1.700]] },
  stoffe: { name: 'Stoffe', l: [['M-7.500-4.500H5C7.500-4.500 7.500 0 5 0H-7.500Z', '#d9c9a6', INK, .8], ['M-7.500.8H5C7.500.8 7.500 5.500 5 5.500H-7.500Z', '#b8704e', INK, .8]] },
  tuch: { name: 'Tuch', l: [['M-5.500-7.500H5.500V-5H-5.500ZM-5.500 5H5.500V7.500H-5.500Z', WOOD, INK, .7], ['M-4-5H4V5H-4Z', '#8fb0d8', INK, .7], ['M-4-2.500L4-.5M-4 .5L4 2.500', null, '#4a6a94', .9]] },
  tee: { name: 'Tee', l: [['M-7-1.500H4.500C4.500 7-7 7-7-1.500Z', '#e9e0c8', INK, .8], ['M4.500-.5C8.500-1 8 4 3.500 3.500', null, '#e9e0c8', 1.500], ['M-3.500-3.500C-5-5.500-2-6-3.500-8M.5-3.500C-1-5.500 2-6 .5-8', null, '#9ccf8a', 1.300]] },
  wein: { name: 'Wein', l: [['M-4.500-8H4.500C5 0 2.500 1.500 .8 2V6H3.500V8H-3.500V6H-.8V2C-2.500 1.500-5 0-4.500-8Z', '#e6dcc6', INK, .7], ['M-4.300-4.500H4.300C4-.5 2 .6 0 .6S-4-.5-4.300-4.500Z', '#a8283e']] },
  seide: { name: 'Seide', l: [['M0-1L-7.500-6V4ZM0-1L7.500-6V4Z', '#e58ab0', INK, .8], ['M-1 0L-4 8M1 0L4 8', null, '#e58ab0', 2.200], ['M-1.800-1A1.800 1.800 0 1 1 1.800-1A1.800 1.800 0 1 1-1.800-1Z', '#f7cfe0', INK, .6]] },
  marineausruestung: { name: 'Marine-Ausrüstung', l: [['M0-4.500V7.500M-4-2.500H4M-7 2C-6 6-3 7.500 0 7.500S6 6 7 2', null, '#a9c8ea', 1.900], ['M-2-6A2 2 0 1 1 2-6A2 2 0 1 1-2-6', null, '#a9c8ea', 1.500]] },
  fechtklingen: { name: 'Fechtklingen', l: [['M7-8L-3 3', null, '#dfe5ea', 2], ['M-6.500-.5L.5 6.500', null, GO, 1.900], ['M-3.500 3.500L-7 7', null, WOOD, 2.400]] },
  luxusgueter: { name: 'Luxusgüter', l: [['M-4.500-6H4.500L8-1.500L0 7.500L-8-1.500Z', '#8fdcef', INK, .8], ['M-8-1.500H8M-2.500-1.500L0 7.500L2.500-1.500L0-6Z', null, '#e8fbff', .9]] },
  schiesspulver: { name: 'Schießpulver', l: [['M-4.500-4H4.500C6-1 6 3.500 4.500 7H-4.500C-6 3.500-6-1-4.500-4Z', '#7a5836', INK, .8], ['M-5.300-.5H5.300M-5.300 3.700H5.300', null, '#c3cad2', 1.200], ['M0-4C0-7 3-6 3.500-8.500', null, '#ffb04a', 1.700]] },
  waffenkisten: { name: 'Waffenkisten', l: [['M-8-3.500H8V6H-8Z', WOOD, INK, .8], ['M-8-.5H8', null, '#6b4a22', 1], ['M-5-7.500L5 4.500M5-7.500L-5 4.500', null, '#d6dde2', 1.700]] },
  medizin: { name: 'Medizin', l: [['M-2.500-8H2.500V-4.500C6-3 6.500 0 6.500 2.500C6.500 6 4 7.500 0 7.500S-6.500 6-6.500 2.500C-6.500 0-6-3-2.500-4.500Z', '#a9d8b8', INK, .8], ['M0-1.500V5.500M-3.500 2H3.500', null, '#c23a2e', 2.200]] },
};
const defOf = (kind: PoiKind | GoodId): Def => GLYPH[kind as PoiKind] ?? GOOD_GLYPH[kind as GoodId];

const paths = new Map<string, Path2D>();
const pathOf = (d: string): Path2D => { let p = paths.get(d); if (!p) { p = new Path2D(d); paths.set(d, p); } return p; };
const canPath = typeof Path2D !== 'undefined';

/** Zeichen frei zeichnen (Mitte im Ursprung, Feld 24 × 24) */
export function paintGlyph(g: Ctx, kind: PoiKind | GoodId, col?: string): void {
  const d = defOf(kind), tint = col ?? d.col ?? IV, C = (c: string) => (c === '$' ? (kind === 'enemy' && mapPalette.colorblind ? '#ff9a1a' : tint) : c);
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (d.ring) {
    const ring = col ?? d.ring;
    g.beginPath(); g.arc(0, .7, 11.200, 0, 6.2832); g.fillStyle = 'rgba(6,4,2,.55)'; g.fill();
    g.beginPath(); g.arc(0, 0, 10.300, 0, 6.2832);
    const bed = g.createRadialGradient(-3, -4, 1, 0, 0, 11), b = d.bed ?? '#2b2015'; bed.addColorStop(0, d.bed ? b : '#46341f'); bed.addColorStop(1, b); g.fillStyle = bed; g.fill();
    g.lineWidth = 2.700; g.strokeStyle = INK; g.stroke();
    g.lineWidth = 1.700; g.strokeStyle = ring; g.stroke();
    g.beginPath(); g.arc(0, 0, 10.300, -2.7, -.9); g.lineWidth = .7; g.strokeStyle = 'rgba(255,248,224,.75)'; g.stroke();
    if (!canPath) return;
    g.save(); g.scale(.92, .92);
    for (const [p, f, s, w] of d.l) { const q = pathOf(p); if (f) { g.fillStyle = C(f); g.fill(q); } if (s) { g.strokeStyle = C(s); g.lineWidth = w ?? 1; g.stroke(q); } }
    g.restore();
    return;
  }
  if (!canPath) { g.beginPath(); g.arc(0, 0, 8, 0, 6.2832); g.fillStyle = tint; g.fill(); return; }
  // freistehend: erst ein dunkler Saum um alle Teile, damit das Zeichen auf hellem und dunklem Papier steht
  g.strokeStyle = INK;
  for (const [p, f, s, w] of d.l) { g.lineWidth = (s ? w ?? 1 : 0) + (f || s ? 2.300 : 0); g.stroke(pathOf(p)); }
  for (const [p, f, s, w] of d.l) { const q = pathOf(p); if (f) { g.fillStyle = C(f); g.fill(q); } if (s) { g.strokeStyle = C(s); g.lineWidth = w ?? 1; g.stroke(q); } }
}

// ---------- Stempel ----------

type Sprite = HTMLCanvasElement | OffscreenCanvas;
/** Zeichen → Farbe → Größe in Bildpunkten → Bild */
const sprites = new Map<PoiKind | GoodId, Map<string, Map<number, Sprite>>>();
let spriteCount = 0;
/** Bild eines Zeichens in genau `px` Bildpunkten Kantenlänge (Feld 28 × 28: Platz für Saum und Funkwellen) */
export function glyphSprite(kind: PoiKind | GoodId, px: number, col?: string): Sprite | null {
  let a = sprites.get(kind); if (!a) sprites.set(kind, (a = new Map()));
  const ck = (col ?? '') + (kind === 'enemy' && mapPalette.colorblind ? '!' : '');
  let b = a.get(ck); if (!b) a.set(ck, (b = new Map()));
  let c = b.get(px);
  if (c) return c;
  if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(px, px); else if (typeof document !== 'undefined') { c = document.createElement('canvas'); c.width = c.height = px; } else return null;
  // stufenloses Zoomen darf den Vorrat nicht aufblähen
  if (++spriteCount > 700) { sprites.clear(); spriteCount = 0; }
  const g = (c as HTMLCanvasElement).getContext('2d') as Ctx | null;
  if (!g) return null;
  g.translate(px / 2, px / 2); g.scale(px / 28, px / 28);
  paintGlyph(g, kind, col);
  b.set(px, c);
  return c;
}

/** Zeichen stempeln: Mitte (x, y) in Zeichenflächen-Einheiten, `k` = 1 entspricht 24 Punkten; `dpr` = Bildpunkte je Einheit der Fläche */
export function drawPoi(ctx: Ctx, x: number, y: number, kind: PoiKind | GoodId, k = 1, col?: string, dpr = 1): void {
  const px = Math.max(8, Math.round(28 * k * dpr)), s = glyphSprite(kind, px, col), w = px / dpr;
  if (!s) { ctx.save(); ctx.translate(x, y); ctx.scale(k, k); paintGlyph(ctx, kind, col); ctx.restore(); return; }
  // Kante auf ganze Bildpunkte: kein verwaschener Rand
  ctx.drawImage(s as CanvasImageSource, Math.round((x - w / 2) * dpr) / dpr, Math.round((y - w / 2) * dpr) / dpr, w, w);
}

/** Zeichen als Datenadresse für HTML (Legende, Listen) – je Art und Farbe einmal */
const urls = new Map<string, string>();
export function glyphUrl(kind: PoiKind | GoodId, col?: string): string {
  const key = kind + (col ?? '');
  let u = urls.get(key);
  if (u === undefined) {
    u = '';
    if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = c.height = 56; const g = c.getContext('2d'); if (g) { g.translate(28, 28); g.scale(2, 2); paintGlyph(g, kind, col); u = c.toDataURL('image/png'); } }
    urls.set(key, u);
  }
  return u;
}
export const glyphImg = (kind: PoiKind | GoodId, col?: string): string => `<img class="mapg" src="${glyphUrl(kind, col)}" alt="" width="22" height="22" draggable="false">`;
export const glyphName = (kind: PoiKind | GoodId): string => defOf(kind).name;
