// Handgemachte Regionen: die Bernsteinsee in der Mitte, fünf weitere Meere im Ring bis zum Weltrand.
// Seit 2.9.90 ist der Ring in fünf Kuchenstücke zu je 72° geteilt (data/factions.ts): jedes gehört einer Macht, dazu kommen
// die Marine-Grenzfestungen auf den Grenzlinien und im äußeren Band die Endgame-Festungen.
import { WORLD_SCALE } from './world';
import { BORDER_FORTS, BORDERS, CITADELS, FACTIONS, borderDistance, isExclave, islandOwner, sectorAt, sectorIndexAt, type FactionId, type PowerId } from './factions';
import type { DangerTier } from './balanceConfig';
import { themeIslandDefs } from './openWorld';
import { megaIslandDefs, skerryDefs } from './megaIslands';
import { kaiserIslandDefs } from './kaiserIslands';
import { RINGS, dangerTierAt, outerSeaLevel, ringAt, type RingId } from './worldRings';

export type IslandKind = 'town' | 'harbor' | 'camp' | 'ruin' | 'quiet' | 'treasure' | 'lighthouse' | 'boss' | 'marinefort' | 'citadel';
/** Aussehen der Inseln einer Region */
export type IslandStyle = 'tropisch' | 'nebel' | 'nord' | 'glut' | 'sturm' | 'schlund' | 'festland' | 'klippe' | 'kreide' | 'atoll' | 'weinland';

export interface IslandDef {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  /** Hügelhöhe als Faktor */
  hill: number;
  kind: IslandKind;
  palms: number;
  rocks?: number;
  /** Stufe des Lagers */
  level?: number;
  /** Kurzbeschreibung für Karte und Logbuch */
  info: string;
  /** Name des Bosses (Boss-Inseln) */
  boss?: string;
  /** Region (wird beim Aufbau gesetzt) */
  region?: string;
  /** Eigenes Biom (sonst das der Region): Boden, Pflanzen, Felsen */
  biome?: IslandStyle;
  /** Handgebaute Siedlung und Landform aus data/settlements.ts */
  site?: string;
  /** Lage und Größe sind schon endgültig (neue Länder): nicht mit der Welt skalieren, Größe nicht würfeln */
  placed?: boolean;
  /** Besitzer (data/factions.ts); null = unabhängig (Ankerglück). Wird beim Aufbau gesetzt. */
  factionId?: FactionId | null;
  /** Nummer des Kuchenstücks (0 … 4), in dem die Insel liegt */
  sectorIndex?: number;
  /** Kolonie: gehört einer anderen Macht als dem Kuchenstück, in dem sie liegt */
  exclave?: boolean;
  /** Marine-Anlage: Grenzfestung auf einer Grenzlinie (`border`, mit `borderIndex`) oder das Hauptquartier am Weltrand (`hq`) */
  marine?: 'border' | 'hq';
  borderIndex?: number;
  /** Ring der offenen Welt (1 … 5, data/worldRings.ts) und Gefahrenstufe des Ortes (1 … 5); setzt die Weltdaten beim Laden (4.3B) */
  ring?: RingId;
  dangerTier?: DangerTier;
  /** Unkartierte Geheim-Insel (4.3B): auf keiner Karte, bis sie entdeckt ist (Entdeckungs-System in 4.3D) */
  uncharted?: boolean;
  /** Themen-Insel (4.3B): Besitz laut data/openWorld.ts (null = herrenlos), gilt vor dem Kuchenstück */
  themePower?: PowerId | null;
  /** Mega-Insel (4.3.6, data/megaIslands.ts): Kampf-Bezirke, Kommandant, Spalten mit Brücken */
  mega?: boolean;
  /** Vorgelagerte Schäre, Leuchtturm-Fels oder Riff-Fels einer Mega-Insel: keine Bewohner, keine Gegner */
  skerry?: boolean;
  /** Kaiser-Zitadelle (4.5D, data/kaiserIslands.ts): Seesperre, doppelter Festungsring, Kaiser-Boss; nie eroberbar */
  kaiser?: boolean;
}

export interface RegionDef {
  id: string;
  name: string;
  /** Mittelpunkt und Radius auf der Weltkarte */
  x: number;
  z: number;
  r: number;
  color: string;
  islands: IslandDef[];
  /** Einleitung beim ersten Besuch */
  desc?: string;
  style?: IslandStyle;
  /** Wetter, das hier vorherrscht */
  weather?: 'klar' | 'bewoelkt' | 'nebel' | 'regen' | 'sturm';
  /** Musikstück auf See */
  song?: 'sea' | 'night' | 'north' | 'ember' | 'storm' | 'abyss';
  /** Empfohlene Stufe */
  level?: number;
  /** Winkelbereich im Ring (Grad, 0 = Norden) */
  arc?: [number, number];
}

export const BERNSTEINSEE: RegionDef = {
  id: 'bernsteinsee',
  name: 'Bernsteinsee',
  // seit 4.5C deckt die Bernsteinsee den ganzen Ring 1 (bis 2 800 m um den Mittelpunkt; Rohwerte ×WORLD_SCALE)
  x: 0, z: 0, r: 1400,
  color: '#E8B33A',
  desc: 'Tropisches Startmeer mit der Hafenstadt Ankerglück.',
  style: 'tropisch', song: 'sea', level: 1,
  islands: [
    { id: 'ankerglueck', name: 'Ankerglück', x: 0, z: 160, r: 200, placed: true, hill: 0.12, kind: 'town', palms: 0, info: 'Hafenhauptstadt der Bernsteinsee: Kai und Markt, Taverne „Zum Schwarzen Anker“, Meister-Schmiede, Kathedrale, Piratenviertel und Festungs-Kap.' },
    { id: 'muschelruh', name: 'Muschelruh', x: -347, z: 53, r: 30, hill: 0.2, kind: 'treasure', palms: 5, info: 'Ruhige Muschelinsel. Man munkelt von vergrabenem Gold.' },
    { id: 'kraehenfels', name: 'Krähenfels', x: 463, z: 376, r: 34, hill: 0.25, kind: 'camp', palms: 3, rocks: 3, level: 1, info: 'Ein Lager von Halsabschneidern hat sich hier eingenistet.' },
    { id: 'moewennest', name: 'Möwennest', x: -234, z: 614, r: 26, hill: 0.3, kind: 'quiet', palms: 4, info: 'Hunderte Möwen nisten auf den Klippen.' },
    { id: 'leuchtfeuer', name: 'Leuchtfeuer', x: 235, z: -209, r: 24, hill: 0.15, kind: 'lighthouse', palms: 2, info: 'Der alte Leuchtturm weist Schiffen den Weg nach Ankerglück.' },
    { id: 'rabenriff', name: 'Rabenriff', x: -714, z: -327, r: 38, hill: 0.22, kind: 'camp', palms: 4, rocks: 2, level: 2, info: 'Schwer bewachtes Lager am Riff.' },
    { id: 'bernsteinbucht', name: 'Bernsteinbucht', x: 773, z: -59, r: 44, hill: 0.18, kind: 'camp', palms: 6, level: 3, info: 'Ein Hauptmann hält die Bucht besetzt.' },
    { id: 'sonnenstrand', name: 'Sonnenstrand', x: 90, z: 839, r: 32, hill: 0.12, kind: 'quiet', palms: 8, info: 'Der schönste Strand der Bernsteinsee. Schildkröten legen hier ihre Eier.' },
    { id: 'sturmzahn', name: 'Sturmzahn', x: -949, z: 581, r: 46, hill: 0.28, kind: 'boss', palms: 3, rocks: 4, level: 5, info: 'Hier herrscht eine Legende der Bernsteinsee.', boss: 'Grimmbart, der Herr von Sturmzahn' },
  ],
};

/** Insel im Ring: Winkel (Grad, 0 = Norden) und Abstand vom Weltmittelpunkt */
function ring(id: string, name: string, deg: number, dist: number, r: number, kind: IslandKind, info: string, o: Partial<IslandDef> = {}): IslandDef {
  const a = (deg * Math.PI) / 180;
  return { id, name, x: Math.round(Math.sin(a) * dist), z: Math.round(Math.cos(a) * dist), r, hill: 0.2, kind, palms: 4, info, ...o };
}

export const NEBELARCHIPEL: RegionDef = {
  id: 'nebel', name: 'Nebelarchipel', x: 0, z: 1843, r: 640, color: '#9FB4A8', arc: [-36, 36],
  desc: 'Ewiger Nebel, versunkene Ruinen – und nachts segeln hier Geisterschiffe.',
  style: 'nebel', weather: 'nebel', song: 'night', level: 4,
  islands: [
    ring('nebelhafen', 'Nebelhafen', -10, 1489, 40, 'harbor', 'Ein Fischerdorf auf Stelzen. Laternen gegen den Nebel.', { hill: 0.12, palms: 3 }),
    ring('graueklippe', 'Graue Klippe', 16, 1729, 34, 'camp', 'Schmuggler verstecken sich im Nebel.', { level: 5, rocks: 3 }),
    ring('versunkenertempel', 'Versunkener Tempel', -24, 1907, 38, 'ruin', 'Uralte Säulen ragen aus dem Wasser. Faji-Wirker hüten etwas.', { level: 6, rocks: 4 }),
    ring('seufzerinsel', 'Seufzerinsel', 28, 2046, 28, 'quiet', 'Der Wind seufzt hier wie ein Mensch.'),
    ring('geisterriff', 'Geisterriff', 2, 2211, 44, 'boss', 'Ein Wrack auf dem Riff. Sein Kapitän ist nie gegangen.', { level: 7, rocks: 5, boss: 'Kapitän Moderherz' }),
  ],
};

export const NORDWACHT: RegionDef = {
  id: 'nord', name: 'Nordwacht', x: 1754, z: 572, r: 640, color: '#7FA8C8', arc: [36, 108],
  desc: 'Kühle Kiefernküsten unter der großen Seefestung.',
  style: 'nord', weather: 'bewoelkt', song: 'north', level: 6,
  islands: [
    ring('kiefernhafen', 'Kiefernhafen', 62, 1489, 38, 'harbor', 'Holzfäller und Walfänger. Es riecht nach Harz.', { hill: 0.15 }),
    ring('eulenstein', 'Eulenstein', 90, 1603, 26, 'quiet', 'Nachts rufen hier Hunderte Eulen.'),
    ring('baerenfels', 'Bärenfels', 56, 1983, 34, 'camp', 'Ein Lager in den Felsen. Bärenfelle über den Zelten.', { level: 7, rocks: 3 }),
    ring('wolfsklippe', 'Wolfsklippe', 74, 2198, 30, 'treasure', 'Ein Leuchtfeuer aus Knochen. Hier soll Beute vergraben sein.'),
    ring('festungnordwacht', 'Festung Nordwacht', 84, 1869, 52, 'boss', 'Die mächtigste Seefestung der Welt.', { level: 9, rocks: 2, boss: 'Kommandant Eisenfaust' }),
  ],
};

export const GLUTRING: RegionDef = {
  id: 'glut', name: 'Glutring', x: 1081, z: -1525, r: 640, color: '#E8643A', arc: [108, 180],
  desc: 'Vulkaninseln, Aschewolken und die Schmiedestadt Glutheim. Hier wohnt das Feuer-Faji.',
  style: 'glut', weather: 'bewoelkt', song: 'ember', level: 8,
  islands: [
    ring('glutheim', 'Glutheim', 136, 1501, 42, 'harbor', 'Schmiedestadt am Fuß des Vulkans. Die Essen glühen Tag und Nacht.', { hill: 0.14 }),
    ring('ascheinsel', 'Ascheinsel', 126, 1818, 34, 'camp', 'Unter grauer Asche liegt ein Räuberlager.', { level: 9, rocks: 3 }),
    ring('glutberg', 'Glutberg', 152, 1907, 50, 'boss', 'Ein feuerspeiender Berg. Auf dem Gipfel wartet die Flammenwirkerin.', { level: 11, hill: 0.45, rocks: 4, boss: 'Ignara, die Flammenwirkerin' }),
    ring('funkenriff', 'Funkenriff', 164, 2160, 32, 'camp', 'Glühende Felsen, fauchende Quellen und ein Piratennest.', { level: 10, rocks: 4 }),
    ring('obsidianstrand', 'Obsidianstrand', 142, 2274, 26, 'treasure', 'Schwarzer Glassand. Man munkelt von Schätzen.'),
  ],
};

export const STURMGUERTEL: RegionDef = {
  id: 'sturm', name: 'Sturmgürtel', x: -1081, z: -1525, r: 640, color: '#6A7AA8', arc: [180, 252],
  desc: 'Hier tobt der Sturm ohne Ende. Nur die stärksten Legenden segeln diese Wellen.',
  style: 'sturm', weather: 'sturm', song: 'storm', level: 10,
  islands: [
    ring('donnerbucht', 'Donnerbucht', 208, 1514, 38, 'harbor', 'Eine geschützte Bucht im Auge des Sturms.', { hill: 0.14 }),
    ring('gischtzahn', 'Gischtzahn', 226, 1805, 36, 'camp', 'Felszähne, an denen Schiffe zerschellen. Und Plünderer warten.', { level: 11, rocks: 5 }),
    ring('seemannsgrab', 'Seemannsgrab', 198, 1983, 32, 'ruin', 'Ein Friedhof gesunkener Schiffe. Etwas regt sich darin.', { level: 12, rocks: 3 }),
    ring('blitzspitze', 'Blitzspitze', 216, 2109, 46, 'boss', 'Ein Felsturm, in den ständig Blitze schlagen.', { level: 13, hill: 0.4, rocks: 5, boss: 'Voltar, der Blitzrufer' }),
    ring('kielbruch', 'Kielbruch', 236, 2261, 26, 'treasure', 'Gestrandete Kiele wie Walknochen. Und eine Truhe darunter.'),
  ],
};

export const SCHLUNDRIFF: RegionDef = {
  id: 'schlund', name: 'Schlundriff am Weltrand', x: -1653, z: 572, r: 660, color: '#4A3A7A', arc: [252, 324],
  desc: 'Das letzte Meer vor dem Abgrund. Tief unten schläft der Tiefenschlund – und oben glänzt die Sturmkrone.',
  style: 'schlund', weather: 'nebel', song: 'abyss', level: 13,
  islands: [
    ring('letzterhafen', 'Letzter Hafen', 282, 1463, 36, 'harbor', 'Der letzte Hafen vor dem Weltrand. Wer weitersegelt, kommt selten zurück.', { hill: 0.12 }),
    ring('korallenkranz', 'Korallenkranz', 298, 1780, 34, 'camp', 'Leuchtende Korallen und finstere Gestalten.', { level: 13, rocks: 3 }),
    ring('tiefentor', 'Tiefentor', 274, 2033, 38, 'ruin', 'Ein Tor aus Kristall. Dahinter beginnt die Tiefe.', { level: 14, rocks: 4 }),
    ring('schlundkrone', 'Schlundkrone', 290, 2274, 48, 'boss', 'Auf dieser Insel ruht die Sturmkrone – bewacht vom Hüter der Tiefe.', { level: 15, hill: 0.35, rocks: 5, boss: 'Der Hüter der Tiefe' }),
  ],
};

export const REGIONS: RegionDef[] = [BERNSTEINSEE, NEBELARCHIPEL, NORDWACHT, GLUTRING, STURMGUERTEL, SCHLUNDRIFF];

/**
 * Die Welt wächst mit WORLD_SCALE: Regionen und Inseln rücken vom Weltmittelpunkt aus auseinander, die Anordnung
 * (wer liegt neben wem, welche Insel in welchem Meer) bleibt erhalten. Ankerglück bleibt als Heimathafen an seinem Platz –
 * Startpunkt, Steg und Stadtplan hängen daran.
 */
for (const r of REGIONS) {
  r.x *= WORLD_SCALE; r.z *= WORLD_SCALE; r.r *= WORLD_SCALE;
  for (const i of r.islands) if (i.kind !== 'town') { i.x *= WORLD_SCALE; i.z *= WORLD_SCALE; }
}

/**
 * Neue Länder im frei gewordenen Meer der Bernsteinsee (Lage in fertigen Weltkoordinaten):
 * das Festland Grünmark südlich von Ankerglück und drei Inseln mit eigenem Biom. Form, Bauten und Bewuchs: data/settlements.ts.
 */
BERNSTEINSEE.islands.push(
  { id: 'gruenmark', name: 'Grünmark', x: -56, z: -906, r: 270, hill: 0.1, kind: 'quiet', palms: 0, rocks: 0, biome: 'festland', site: 'gruenmark', placed: true, info: 'Das Festland der Bernsteinsee: Weiden, Laubwälder, das Dorf Weidenbrück und ein alter Wachturm auf dem Hügel.' },
  { id: 'palmenkueste', name: 'Palmenküste', x: 1081, z: -1351, r: 105, hill: 0.1, kind: 'quiet', palms: 0, rocks: 0, biome: 'tropisch', site: 'palmenkueste', placed: true, info: 'Weißer Sand, schiefe Palmen und ein Fischerdorf aus Holzhütten auf Stelzen.' },
  { id: 'sturmklippe', name: 'Sturmklippe', x: -1372, z: -1616, r: 95, hill: 0.22, kind: 'quiet', palms: 0, rocks: 0, biome: 'klippe', site: 'sturmklippe', placed: true, info: 'Schwarze Basaltsäulen im Wind. Zwischen den Ruinen einer alten Warte hält ein einsamer Turm Ausschau.' },
  { id: 'faehrholm', name: 'Fährholm', x: -711, z: -369, r: 68, hill: 0.12, kind: 'quiet', palms: 0, rocks: 0, biome: 'festland', site: 'faehrholm', placed: true, info: 'Ein Hirtenhof zwischen Steinmauern und Zäunen. Von hier setzt die Fähre zum Festland über.' },
);

/**
 * Äußeres Band (seit 2.9.90): Marine-Grenzfestungen genau auf den fünf Grenzlinien zwischen den Kuchenstücken, ganz hinten am Rand
 * jedes Kuchenstücks eine riesige Festungsinsel der Macht (Endgame) und, ebenfalls am Rand, das Marine-Hauptquartier Weißwacht.
 * Alles in fertigen Weltkoordinaten (`placed`); die Einträge stehen in data/factions.ts (BORDER_FORTS, CITADELS).
 */
const polar = (deg: number, dist: number) => ({ x: Math.round(Math.sin((deg * Math.PI) / 180) * dist), z: Math.round(Math.cos((deg * Math.PI) / 180) * dist) });
const regionOfPoint = (x: number, z: number): RegionDef => {
  const d = (Math.atan2(x, z) * 180) / Math.PI;
  const deg = d >= 324 ? d - 360 : d < -36 ? d + 360 : d;
  return REGIONS.find((r) => r.arc && deg >= r.arc[0] && deg < r.arc[1]) ?? NEBELARCHIPEL;
};
for (const f of BORDER_FORTS) {
  const b = BORDERS[f.borderIndex];
  const p = polar(b.deg, f.radius);
  regionOfPoint(p.x, p.z).islands.push({
    id: f.id, name: f.name, ...p, r: f.r, hill: 0.3, kind: 'marinefort', palms: 0, rocks: 4, level: f.level, biome: 'klippe', placed: true,
    marine: 'border', borderIndex: f.borderIndex, info: f.info,
  });
}
for (const c of CITADELS) {
  const p = polar(c.deg, c.dist);
  const hq = c.factionId === 'marine';
  regionOfPoint(p.x, p.z).islands.push({
    id: c.id, name: c.name, ...p, r: c.r, hill: hq ? 0.16 : 0.22, kind: hq ? 'marinefort' : 'citadel', palms: 0, rocks: hq ? 3 : 5, level: c.level, boss: c.boss, placed: true,
    biome: c.factionId === 'deutschland' ? 'nord' : c.factionId === 'kurogane' ? 'glut' : 'festland',
    marine: hq ? 'hq' : undefined, info: c.info,
  });
}
// Die 24 Themen-Inseln der offenen Welt (Phase 4.3B, data/openWorld.ts): je Kuchenstück vier, dazu vier unkartierte; fertige Weltkoordinaten
for (const d of themeIslandDefs()) regionOfPoint(d.x, d.z).islands.push(d);
// Die sechs Mega-Inseln (4.3.6, data/megaIslands.ts) und ihre vorgelagerten Schären, Leuchtturm-Felsen und Riff-Passagen
for (const d of [...megaIslandDefs(), ...skerryDefs()]) regionOfPoint(d.x, d.z).islands.push(d);
// Die fünf Kaiser-Zitadellen (4.5D, data/kaiserIslands.ts) auf den reservierten Bauplätzen in Ring 5
for (const d of kaiserIslandDefs()) regionOfPoint(d.x, d.z).islands.push(d);
for (const r of REGIONS) {
  for (const i of r.islands) {
    i.region = r.id;
    // Besitz: Marine-Anlagen gehören der Marine, Themen-Inseln laut data/openWorld.ts, alle anderen laut data/factions.ts (Ankerglück bleibt unabhängig)
    i.factionId = i.marine ? 'marine' : CITADELS.find((c) => c.id === i.id)?.factionId ?? (i.themePower !== undefined ? i.themePower : islandOwner(i.id, r.id));
    i.ring = ringAt(i.x, i.z).ring;
    // Gefahr des Ortes, außer eine Insel legt ihre eigene fest (4.5D: Sturmkrone-Ruinen Stufe 4, Kaiser-Inseln Stufe 5)
    i.dangerTier = i.dangerTier ?? dangerTierAt(i.x, i.z);
    i.sectorIndex = sectorIndexAt(i.x, i.z);
    i.exclave = isExclave(i.factionId, i.x, i.z);
  }
}

/**
 * Inseln deutlich größer und unterschiedlicher als in 1.0: der Faktor wird aus dem Namen gewürfelt
 * (gleich bei jedem Start). Danach werden zu enge Nachbarn verkleinert, damit sich nichts überschneidet.
 */
const SIZE_BY_KIND: Record<IslandKind, [number, number]> = {
  town: [1.15, 1.15], harbor: [1.35, 1.5], lighthouse: [1.4, 1.6], camp: [1.4, 2.1],
  ruin: [1.5, 2.1], boss: [1.6, 2.2], quiet: [1.2, 2.3], treasure: [1.1, 1.9],
  // Marine-Festungen und Endgame-Inseln sind `placed` (feste Größe); die Werte stehen nur der Vollständigkeit halber da
  marinefort: [1, 1], citadel: [1, 1],
};
function nameHash(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
/** Platzbedarf einer Insel inklusive Küstenausbuchtungen und Brandung */
export const ISLAND_REACH = 1.45;
{
  const all = REGIONS.flatMap((r) => r.islands);
  // Mit der größeren Welt wachsen auch die alten Inseln ein Stück mit (die Stadt behält ihren Stadtplan)
  const grow = 1 + (WORLD_SCALE - 1) * 0.25;
  for (const i of all) {
    if (i.placed) continue;
    const [lo, hi] = SIZE_BY_KIND[i.kind];
    i.r = Math.round(i.r * (lo + nameHash(i.id) * (hi - lo)) * (i.kind === 'town' ? 1 : grow));
  }
  for (let pass = 0; pass < 6; pass++) {
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
      const A = all[a], B = all[b];
      const need = (A.r + B.r) * ISLAND_REACH + 50;
      const d = Math.hypot(A.x - B.x, A.z - B.z);
      if (d >= need) continue;
      const k = Math.max(0.6, (d - 50) / ((A.r + B.r) * ISLAND_REACH));
      if (A.kind !== 'town' && !A.placed) A.r = Math.round(A.r * k);
      if (B.kind !== 'town' && !B.placed) B.r = Math.round(B.r * k);
    }
  }
}

/** In welcher Region liegt ein Punkt? */
export function regionAt(x: number, z: number): RegionDef {
  if (Math.hypot(x - BERNSTEINSEE.x, z - BERNSTEINSEE.z) < BERNSTEINSEE.r) return BERNSTEINSEE;
  let deg = (Math.atan2(x, z) * 180) / Math.PI;
  if (deg > 324) deg -= 360;
  if (deg < -36) deg += 360;
  return REGIONS.find((r) => r.arc && deg >= r.arc[0] && deg < r.arc[1]) ?? BERNSTEINSEE;
}

/**
 * Stärke der Schiffe auf offener See an einem Punkt.
 * Bernsteinsee: 1 vor Ankerglück bis 4 am Rand. Äußere Meere: Stufe der Region, nach außen bis +2; im äußeren Band
 * (hinter den Grenzfestungen, ab 3420 m) steigt sie weiter bis +4 an den Endgame-Festungen.
 */
export function seaLevelAt(x: number, z: number): number {
  const reg = regionAt(x, z);
  if (reg === BERNSTEINSEE) {
    const home = BERNSTEINSEE.islands[0];
    return Math.max(1, Math.min(4, 1 + Math.floor(Math.hypot(x - home.x, z - home.z) / (260 * WORLD_SCALE))));
  }
  // die alten Ringmeere liegen seit 4.5C um den Faktor 1,267 weiter draußen (data/worldSpread.ts): Stufen-Schritte entsprechend weiter
  const out = Math.max(0, Math.min(4, Math.floor((Math.hypot(x, z) - 2926) / 710)));
  // Ab Ring 3 (6 600 m, seit 4.5C) wächst die Stufe mit dem Abstand weiter bis 22 am Außenrand von Ring 4 und 26 an der Sturm-Barriere; nie unter der Stufe des alten Meeres
  return Math.max((reg.level ?? 1) + out, Math.hypot(x, z) >= RINGS[2].from ? outerSeaLevel(Math.hypot(x, z)) : 0);
}

/** Wo man gerade segelt, für Kompass, Steuerkompass und die Sektor-Einblendung */
export interface SectorLabel { key: string; name: string; color: string; epithet: string }

/** Sektor unter einem Punkt: Macht des Kuchenstücks, „Grenze · Marine“ an den Grenzlinien, in der Bernsteinsee neutral */
export function sectorLabel(x: number, z: number): SectorLabel {
  if (regionAt(x, z) === BERNSTEINSEE) return { key: 'bernstein', name: 'Bernsteinsee · neutral', color: '#E8B33A', epithet: 'Das freie Meer der Händler und Schmuggler' };
  if (borderDistance(x, z).dist < 260 && Math.hypot(x, z) > RINGS[1].from) return { key: 'grenze', name: 'Grenze · Marine', color: FACTIONS.marine.color, epithet: 'Wachwasser der Marine zwischen zwei Mächten' };
  const f = FACTIONS[sectorAt(x, z).factionId];
  return { key: f.id, name: `Sektor ${f.name}`, color: f.color, epithet: f.epithet };
}
