// Update 6.0 · Aussehen der namentlichen Figuren als reine Rechnung (ohne three.js): Stadtleute aus dem Insel-Blueprint, Hafenmeister, Raid-Bosse.
// Die Welt (IslandLife, HarborMasterNpc) und die Porträts der Oberfläche (`ui/nautical/cast.ts`) nutzen dieselben Funktionen – das Gesicht im
// Dialog ist das Gesicht, das am Marktstand steht.

import { defaultLook, genderOf, randomLook, type CharacterLook, type NpcRole } from '../data/characterParts';
import { gearFromSet } from '../data/gear';
import { applyFactionUniform } from '../data/factionLook';
import type { FactionId } from '../data/factions';
import { wearFace } from './castFaces';
import { npcHair } from './lifeRules';
import { hashN } from './npcSchedule';

export function strHash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
/** kleiner deterministischer Zufall für das Aussehen */
export function lcg(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export const townSeed = (bpSeed: number, id: string): number => hashN(bpSeed, strHash(id), 13);
/** Namentliche Frauen der Städte: Grundfigur und Name müssen zusammenpassen (Grete ist Waffenschmiedin, Theodor Bürgermeister) */
export const TOWN_WOMEN = new Set(['ilse', 'grete', 'mara', 'wanda', 'kiri', 'fenna']);
/**
 * 6.0 Geschichte: Hauptfiguren, deren Gewand zu ihrem Amt gehört, tragen es fest (Gesichtszüge: castFaces.ts, alles Übrige aus dem Startwert). Nur Stücke, die
 * die Stadt ohnehin lädt: keine zusätzliche Datei im Hafen.
 */
const TOWN_DRESS: Record<string, Partial<CharacterLook>> = {
  // Bürgermeister: Amtsrock in Bordeaux, Schnallenschuhe, Brille, zurückgekämmtes graues Haar
  gerstenkorn: {
    body: 'kraeftig', skin: '#E8BE96', hair: 'm_noble_slickback' as CharacterLook['hair'], hairColor: '#8C8A88', beard: 'keiner', top: 'gehrock', legs: 'stoffhose', feet: 'lederschuh', hands: 'keiner',
    coat: 'lang', coatColor: '#5E1F2A', outfitColor: '#D8C8A8', pantsColor: '#2A2420', shoesColor: '#1E1612', accentColor: '#C9A24A', hat: 'keiner', glasses: 'rund', scar: false, eyepatch: false, earring: false,
  },
  // alter Fischer: verblichenes Leinenhemd, Seestiefel, grauer Bart
  hinnerk: {
    skin: '#C68A5E', hair: 'm_rogue_crop' as CharacterLook['hair'], hairColor: '#A8A49C', beard: 'vollbart', top: 'leinenhemd', legs: 'stoffhose', feet: 'seestiefel', hands: 'keiner',
    coat: 'keiner', outfit: 'hemd', outfitColor: '#6F8794', pantsColor: '#4A3A2C', hat: 'keiner', scar: false, eyepatch: false,
  },
  ole: { top: 'leinenhemd', legs: 'stoffhose', feet: 'seestiefel', hands: 'keiner', outfit: 'hemd', outfitColor: '#B79A4E', scar: false },
  // Wirt: kahler Schädel, mächtiger dunkler Schnurrbart (gezeichnet, keine Datei), Hemd mit Lederriemen
  wirt: { skin: '#DDA77F', hair: 'glatze', hairColor: '#4E3222', beard: 'schnurrbart', scar: false, eyepatch: false, earring: true },
  // Hüter des Schreins: ergrauter Kinnbart zu den Seilzöpfen
  ilyas: { beard: 'kinnbart', scar: false, eyepatch: false },
  // Schiffbaumeister und Hammerschmied: Stoppeln zeichnet die Gesichts-Leinwand
  jasper: { beard: 'keiner' }, bodo: { beard: 'keiner', scar: false },
};
/**
 * 6.0: Tuchfarben der Haupt-Figuren (Haupt- und Zierfarbe). Rock und Leinenhemd tragen mehrere von ihnen; im Gespräch stehen sie sich nah
 * gegenüber und müssen auf den ersten Blick zu unterscheiden sein. Nur Uniform-Werte (render/clothTintGlsl.ts): keine Datei, kein Programm.
 */
export const TOWN_CLOTH: Readonly<Record<string, readonly [main: string, trim: string]>> = {
  gerstenkorn: ['#5E1F2A', '#7E5E34'], hafenmeister: ['#24466E', '#93805A'], ilse: ['#23514C', '#8E7A56'], jasper: ['#4A4F56', '#B5762E'], mara: ['#A8702E', '#2F4F5E'],
  wirt: ['#7E5A36', '#3A241A'], ilyas: ['#46567A', '#C9B27A'], grete: ['#6B6259', '#4A2A1E'], bodo: ['#7A2E26', '#2B2420'], hinnerk: ['#6F8794', '#3F4E56'], ole: ['#B79A4E', '#5A4326'],
};
/** Grauer Bart: das Bart-Tuch streut viel heller als Haar; mit der Haarfarbe selbst wirkte er in der Sonne wie Rasierschaum. Eisengrau wie bei den Offizieren (crewLooks.ts) */
const GREY_BEARD: Readonly<Record<string, string>> = { '#6E6A66': '#4C4742', '#8C8A88': '#5C5650', '#A8A49C': '#7F7971' };
/**
 * 6.0: Arbeitskleidung der übrigen Bewohner und Seeleute: Hemd, Zierfläche (Schärpe, Säume), Hose. Vorher trugen alle dasselbe weiße Leinen; in einer
 * Plauderrunde standen Drillinge. Gewaschene, matte Stoffe; benachbarte Einträge unterscheiden sich in Ton und Helligkeit.
 */
export const FOLK_CLOTH: readonly (readonly [shirt: string, trim: string, legs: string])[] = [
  ['#CDBB98', '#7A2E26', '#4A4238'], ['#5F7280', '#B08A4A', '#8C7F6A'], ['#9A7440', '#3A4A52', '#4E4A46'], ['#7C8464', '#5A2E22', '#B7AA8E'],
  ['#8E4B36', '#2F3A44', '#6B5E4C'], ['#B9BDB8', '#35506B', '#3E4650'], ['#6A5442', '#A8702E', '#A3967C'], ['#3F5560', '#C2AE84', '#5E5140'], ['#B08C5C', '#4B5A3E', '#38322C'],
];
export function folkCloth(look: CharacterLook, seed: number, index: number): CharacterLook {
  // die Zählnummer trennt Nachbarn einer Runde sicher, der Startwert mischt die Häfen untereinander
  const c = FOLK_CLOTH[(index * 4 + (seed % 3)) % FOLK_CLOTH.length];
  look.clothA = c[0]; look.clothB = c[1]; look.clothLegs = c[2];
  return look;
}
const inCloth = (look: CharacterLook, id: string): CharacterLook => {
  const c = TOWN_CLOTH[id], grey = GREY_BEARD[look.hairColor];
  if (grey && look.beard !== 'keiner') look.beardColor = grey;
  if (c) { look.clothA = c[0]; look.clothB = c[1]; }
  return wearFace(look, id);
};
/** Haupt-Figur der Stadt (gleicher Startwert = gleiches Gesicht). Würfelt der Startwert die falsche Grundfigur, gilt der nächste passende Wurf */
export function townLook(bpSeed: number, id: string, role: NpcRole): CharacterLook {
  const seed = townSeed(bpSeed, id), want = TOWN_WOMEN.has(id) ? 'female' : 'male';
  let look = randomLook(lcg(seed), role);
  for (let i = 1; i < 40 && genderOf(look) !== want; i++) look = randomLook(lcg(seed + i * 7919), role);
  look.hairColor = npcHair(seed);
  return inCloth(Object.assign(look, TOWN_DRESS[id]), id);
}
/** 4.9.5: Waffenmeister Konrad trägt sein eigenes Gewand (Oberteil, Hose und Stiefel in einem Netz, heroWear.ts) */
export const konradDress = (look: CharacterLook): CharacterLook => ({ ...look, gender: 'male', top: 'konrad', legs: 'keiner', feet: 'keiner', hands: 'keiner', hat: 'keiner' });

/** Hafenmeister: ein älterer Seebär im langen Rock mit Dreispitz und grauem Vollbart */
export function harborMasterLook(): CharacterLook {
  const l = defaultLook('pirat');
  l.gender = 'male'; l.body = 'kraeftig'; l.height = 1.0;
  l.skin = '#DDA77F'; l.hair = 'm_rogue_crop' as CharacterLook['hair']; l.hairColor = '#8C8A88'; l.beard = 'vollbart';
  l.outfit = 'weste'; l.outfitColor = '#D8C8A8'; l.accentColor = '#8A6A3A'; l.pantsColor = '#2A2420';
  l.coat = 'lang'; l.coatColor = '#1F3A5A'; l.hat = 'dreispitz'; l.hatColor = '#1E1A20';
  l.shoes = 'stiefel'; l.shoesColor = '#2A1C12';
  l.scar = false; l.eyepatch = false; l.earring = true; l.scarf = false;
  return inCloth(l, 'hafenmeister');
}

/** Boss einer Macht für Bilder: Uniform, eigenes Set, festes Gesicht aus der Kennung (im Kampf würfelt `Enemy` das Gesicht unter dem Helm) */
export function bossLook(id: string, power: FactionId, kit?: string): CharacterLook {
  const rnd = lcg(strHash(id)), look = randomLook(rnd, power === 'marine' ? 'offizier' : 'pirat');
  look.coat = 'kapitaen';
  applyFactionUniform(look, power, 'boss', rnd);
  if (kit) look.extra = [...(look.extra ?? []), ...gearFromSet(kit, 'boss', rnd)];
  return look;
}

/** 6.0 Geschichte: benannte Dorfleute (Wanda, Toni, Kiri, Sven, Fenna) – dasselbe Gesicht im Dorf, im Gespräch und im Logbuch */
export const villagerLook = (id: string, role: NpcRole): CharacterLook => townLook(strHash('dorf'), id, role);

const COMMANDER_WOMEN = new Set(['en_ashcombe', 'nl_hoorn', 'de_brandt', 'fr_duvernay', 'ku_tsuyu']);
/** Kommandantinnen und Kommandanten der Feldzüge (Bildnis im Logbuch): Rock und Dreispitz in den Farben ihrer Macht */
export function commanderLook(id: string, power: FactionId): CharacterLook {
  const rnd = lcg(strHash(`kommando:${id}`)), look = randomLook(rnd, 'offizier');
  applyFactionUniform(look, power, 'elite', rnd);
  look.gender = COMMANDER_WOMEN.has(id) ? 'female' : 'male';
  if (look.gender === 'female') look.beard = 'keiner';
  look.coat = 'kapitaen'; look.hat = 'dreispitz'; look.eyepatch = false; look.extra = [];
  return look;
}

const LEGEND_WOMEN = new Set(['p2', 'p3', 'p5', 'p7', 'p10', 'm2', 'm4', 'm6', 'm8']);
/** Legende der Rangliste (Steckbrief): festes Gesicht aus der Kennung, Kapitänsrock in ihrer Farbe; Marine-Legenden in Uniform */
export function legendLook(id: string, color: string, marine: boolean): CharacterLook {
  const rnd = lcg(strHash(`legende:${id}`)), look = randomLook(rnd, marine ? 'offizier' : 'pirat');
  look.gender = LEGEND_WOMEN.has(id) ? 'female' : 'male';
  if (look.gender === 'female') look.beard = 'keiner';
  look.coat = 'kapitaen'; look.coatColor = color; look.hat = 'dreispitz'; look.hatColor = marine ? '#1c2740' : '#171216';
  if (marine) { applyFactionUniform(look, 'marine', 'elite', rnd); look.coat = 'kapitaen'; }
  return look;
}
const ENVOY_WOMEN = new Set<FactionId>(['england', 'frankreich', 'kurogane']);
/** Gesandte und Gesandter im Rat: Festrock in den Farben ihrer Macht, ohne Helm */
export function envoyLook(power: FactionId): CharacterLook {
  const rnd = lcg(strHash(`gesandt:${power}`)), look = randomLook(rnd, 'buerger');
  applyFactionUniform(look, power, 'elite', rnd);
  look.gender = ENVOY_WOMEN.has(power) ? 'female' : 'male';
  if (look.gender === 'female') look.beard = 'keiner';
  look.coat = 'kapitaen'; look.hat = 'keiner'; look.eyepatch = false; look.scar = false; look.extra = [];
  return look;
}
