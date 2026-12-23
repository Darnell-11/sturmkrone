import { cleanCosmetics } from '../../data/shipCosmetics';
import { cleanAdminCosmetics, effectiveCosmetics } from '../../data/adminCosmetics';
import { cleanMegaSave } from '../../data/megaIslands';
import { cleanKaiserSave } from '../../data/kaiserBattle';
import { genderOf, sanitizeLook } from '../../data/characterParts';
import { cleanConquest, cleanUnlocks } from '../../raid/occupation';
import { cleanRaidSave } from '../../raid/raidSave';
import { cleanWardrobe } from '../../gear600/wardrobe';
import { cleanReputation } from '../../data/reputation';
import { ARMOR, WEAPONS } from '../../data/items';
import { AMMO_UNLOCK, cleanEconomy } from '../../data/economy';
import { TIER_DEFS } from '../../data/balanceConfig';
import { rankIndex } from '../../data/ranks';
import { cleanEvolution, legacyUpToEvo } from '../../data/shipEvolution';
import { cleanWorldEvents } from '../../world/worldEventDirector';
import { chartOnLoad } from '../../world/mapDiscovery';
import { SHIP_UPGRADE_MAX } from '../../data/ships';
import { convertLegacy10, isLegacy10, lookFromLegacy, skillsFromLegacy } from './legacy';
import { createSave, defaultProgress, defaultShip, SAVE_VERSION, type SaveData } from './types';
import { cleanRoster, starterRoster } from '../../crew/crewRules';
import { cleanArmada, emptyArmada } from '../../fleet/fleetRules';
import { ARMADA_MAX, NAME_IDEAS } from '../../fleet/fleetData';
import { countOr, isRecord } from '../sanitize';
import { migrateWorldTo21 } from './worldMigration';
import { cleanTalents, mergeFajiPoints, milestonesEarned, poolTotal, techSpentOf } from '../talentRules';
import { TALENT } from '../../data/talentTrees';
import { endgameEarned } from '../../data/gear';
import { cleanInstance, isPrivate, legacyInstance } from '../../story/tutorialInstance';
import { cleanStory, placeStory } from '../../story/storyState';
import { autoFill, awakenGeist, classFromLegacy, cleanClass, fitClass } from '../../data/classes';
import { cleanAllegiance, newAllegiance } from '../../data/allegiance';
import { cleanWarQuests } from '../../story/warQuests';
import { cleanWaypoint } from '../../ui/map/waypoint';

type Migration = (data: Record<string, any>) => Record<string, any>;

/** MIGRATIONS[n] hebt einen Spielstand von Version n auf n + 1. */
export const MIGRATIONS: Record<number, Migration> = {
  // Meilenstein 1: Tag/Nacht-Schalter wird zu Uhrzeit und Wetter
  1: (d) => {
    const world = { ...(d.world ?? {}) };
    world.time = world.night ? 22 : 9;
    world.weather = 'klar';
    delete world.night;
    return { ...d, version: 2, world };
  },
  // Meilenstein 2: Charakter-Editor 2.0
  2: (d) => {
    const p = { ...(d.player ?? {}) };
    const faction = p.faction === 'marine' ? 'marine' : 'pirat';
    p.look = lookFromLegacy(p.look, faction, p.style);
    return { ...d, version: 3, player: p };
  },
  // Meilenstein 4: Faji-Skillbaum (1.0-Fähigkeiten werden übernommen)
  3: (d) => ({ ...d, version: 4, skills: skillsFromLegacy(d.legacy10, d.player?.level ?? 1) }),
  // Meilenstein 5: eigenes Schiff (Schiffsstufe aus 1.0 übernehmen)
  4: (d) => {
    const tier = countOr(d.legacy10?.tier, 0, 6);
    return { ...d, version: 5, ship: defaultShip(d.player?.faction === 'marine' ? 'marine' : 'pirat', tier) };
  },
  // Meilenstein 6: Ausrüstung, Aufträge, Statistik (Werte aus 1.0 übernehmen)
  5: (d) => {
    const L = d.legacy10 ?? {};
    const progress = { ...defaultProgress(), ...(d.progress ?? {}) };
    if (L.stats) progress.stats = { ...progress.stats, kills: countOr(L.stats.beaten, 0, 1e6), sunk: countOr(L.stats.sunk, 0, 1e6), boarded: countOr(L.stats.boarded, 0, 1e6) };
    return { ...d, version: 6, progress, gear: { weapon: countOr(L.weapon, 0, 5), armor: countOr(L.armor, 0, 4), potions: countOr(L.potions, 3, 10), shrine: 0 } };
  },
  // Meilenstein 7: Crew, Legenden, Schiffsausbauten (aus 1.0 übernehmen)
  6: (d) => {
    const L = d.legacy10 ?? {};
    // 4.9.8c-7: die Crew ist entfernt – die Kennungen werden nur noch mitgeführt (ohne Prüfung gegen eine Crew-Tabelle, ohne Trupp)
    const hired = Array.isArray(L.crew) ? L.crew.filter((c: unknown): c is string => typeof c === 'string' && c.length > 0 && c.length <= 24) : [];
    const legends = isRecord(L.legends) ? Object.keys(L.legends).filter((k) => L.legends[k]) : [];
    const ship = { ...(d.ship ?? {}), up: { can: countOr(L.up?.can, 0, 5), hull: countOr(L.up?.hull, 0, 5), sail: countOr(L.up?.sail, 0, 5) } };
    return { ...d, version: 7, ship, crew: { hired, party: [], loyalty: {} }, legends };
  },
  // 2.0: Talismane
  7: (d) => ({ ...d, version: 8, gear: { ...(d.gear ?? {}), trinkets: [], trinket: null } }),
  // 2.6: Mantel und Stiefel gab es für die Anime-Figuren vorher nicht zur Auswahl – einmal Piratenkleidung anlegen
  8: (d) => {
    const p = d.player ?? {};
    const look = { ...(p.look ?? {}) };
    const marine = p.faction === 'marine';
    if (!look.coat || look.coat === 'keiner') { look.coat = 'lang'; look.coatColor = marine ? '#14284A' : '#7A1F1A'; }
    look.shoes = 'stiefel';
    return { ...d, version: 9, player: { ...p, look } };
  },
  // 2.9.27: Die Welt ist doppelt so weit (vierfache Fläche). Das Schiff bleibt in seinem Meer bei seiner Insel:
  // seine Lage wandert mit der Karte nach außen. Rund um Ankerglück ändert sich nichts (die Stadt blieb an ihrem Platz).
  9: (d) => {
    const world = { ...(d.world ?? {}) };
    const b = world.boat;
    if (b && typeof b.x === 'number' && typeof b.z === 'number' && Math.hypot(b.x, b.z - 160) > 220) {
      world.boat = { ...b, x: b.x * 2, z: b.z * 2 };
    }
    return { ...d, version: 10, world };
  },
  // 11: Plätze für Hände, Beine, Füße und Nebenhand (leer; die Rüstungsstufe bleibt, wie sie ist)
  10: (d) => ({ ...d, version: 11, gear: { ...(d.gear ?? {}), owned: [], worn: {} } }),
  // 12: Ansehen bei den Weltmächten (Marine): Marine-Anwärter beginnen als Freunde (60), Piraten als Gesetzlose (−40)
  11: (d) => ({ ...d, version: 12, progress: { ...(d.progress ?? {}), standing: { ...(d.progress?.standing ?? {}), marine: d.player?.faction === 'marine' ? 60 : -40 } } }),
  // 13: eroberte Festungsinseln (Besatzungs-Timer, Eroberungen) und dauerhafte Freischaltungen aus Raids; nichts Vorhandenes ändert sich
  12: (d) => ({ ...d, version: 13, progress: { ...(d.progress ?? {}), conquest: cleanConquest(d.progress?.conquest), unlocks: cleanUnlocks(d.progress?.unlocks) } }),
  // 14: Fraktions-Ehre, Kopfgeld und Baupläne (Seeschlachten); das Ansehen bei allen Mächten steckt schon in `standing` (fehlende Einträge gelten als 0)
  13: (d) => ({ ...d, version: 14, progress: { ...(d.progress ?? {}), reputation: cleanReputation(d.progress?.reputation) } }),
  // 15: Balance-Umbau (data/balanceConfig.ts): Ausrüstungswerte folgen jetzt allein aus Stufe (Tier 1 … 5) und Platz und werden zur Laufzeit
  // berechnet – alte, zu starke Werte stecken nirgends im Spielstand und sind damit sauber auf die neuen Definitionen abgebildet. Gespeichert
  // sind nur Stufen-Indizes (werden eingegrenzt). Die Boss-Beute ist kein sicherer Wurf mehr: wer schon Eroberungen hat, bekommt dafür je
  // Eroberung ein Siegel und zwei Relikt-Splitter, damit jedes Boss-Stück schmiedbar bleibt.
  14: (d) => {
    const progress = { ...(d.progress ?? {}) };
    const unlocks = cleanUnlocks(progress.unlocks);
    const conquest = cleanConquest(progress.conquest);
    for (const r of Object.values(conquest)) {
      if (r.conquestCount > 0 && r.factionId) {
        unlocks.seals[r.factionId] = Math.min(999, (unlocks.seals[r.factionId] ?? 0) + Math.min(5, r.conquestCount));
        unlocks.shards = Math.min(9999, unlocks.shards + 2 * Math.min(5, r.conquestCount));
      }
    }
    progress.unlocks = unlocks;
    const gear = { ...(d.gear ?? {}) };
    const idx = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
    gear.weapon = idx(gear.weapon, WEAPONS.length - 1);
    gear.armor = idx(gear.armor, ARMOR.length - 1);
    if (gear.weaponEq !== undefined) gear.weaponEq = idx(gear.weaponEq, gear.weapon);
    if (gear.armorEq !== undefined) gear.armorEq = idx(gear.armorEq, gear.armor);
    const ship = d.ship && typeof d.ship === 'object' ? { ...d.ship } : d.ship;
    if (ship && ship.up && typeof ship.up === 'object') ship.up = Object.fromEntries(Object.entries(ship.up).map(([k, v]) => [k, idx(v, SHIP_UPGRADE_MAX)]));
    return { ...d, version: 15, progress, gear, ...(ship ? { ship } : {}) };
  },
  // 16: Ökonomie (Märkte, Fracht, Sold, Fahndungsdruck, Munitions-Freischaltung). Der erste Zahltag liegt eine Periode nach dem Laden (nichts
  // wird rückwirkend abgerechnet); wer schon Spezialmunition benutzt hat, behält sie: sie wird nach Rang freigeschaltet, ohne Ansehens-Prüfung.
  15: (d) => {
    const now = typeof d.meta?.playTime === 'number' && Number.isFinite(d.meta.playTime) ? d.meta.playTime : 0;
    const eco = cleanEconomy(d.progress?.economy, now);
    const fame = typeof d.player?.fame === 'number' ? d.player.fame : 0;
    const rank = rankIndex(fame);
    for (const id of ['kette', 'kartaetsche', 'brand'] as const) {
      const t = AMMO_UNLOCK[id].tier;
      if (!eco.ammo.includes(id) && rank >= TIER_DEFS[t].rankMin) eco.ammo.push(id);
    }
    return { ...d, version: 16, progress: { ...(d.progress ?? {}), economy: eco } };
  },
  // 17: Schiffs-Evolution (data/shipEvolution.ts). Die alten Ausbaustufen `ship.up` (0 … 5) werden auf Rumpf-, Segel- und Kanonen-Stufe 1 … 5
  // abgebildet (`legacyUpToEvo`: die alten Grundwerte sind jetzt Stufe 3, kein Schiff wird schwächer) und gelten für alle gekauften Klassen.
  16: (d) => {
    const ship = isRecord(d.ship) ? { ...d.ship } : {};
    const owned: number[] = Array.isArray(ship.owned) ? ship.owned.filter((x: unknown) => typeof x === 'number' && Number.isFinite(x)) : [typeof ship.tier === 'number' ? ship.tier : 0];
    const evo: Record<string, unknown> = isRecord(ship.evo) ? { ...ship.evo } : {};
    const mapped = legacyUpToEvo(ship.up);
    for (const c of owned) { const k = String(Math.max(0, Math.min(6, Math.floor(c)))); evo[k] = cleanEvolution(evo[k], mapped); }
    delete ship.up;
    ship.evo = evo;
    return { ...d, version: 17, ship };
  },
  // 18: Spieler-Flotte (data/playerFleet.ts). Die Begleitschiffe, die bisher ab Rang 5 und 8 von selbst erschienen, waren nie gespeichert; die Flotte beginnt
  // leer, die Plätze (ab Rang 4) füllt der Spieler mit besessenen Schiffen.
  17: (d) => ({ ...d, version: 18, fleet: { ships: [], order: 'hold' } }),
  // 19: das lebendige Meer (Phase 4.3C): Welt-Ereignisse, Konvois und Wetterzellen beginnen beim nächsten Spielstart neu; dazu (Phase 4.3D) die Weltkarte:
  // bereits besuchte oder eroberte Inseln gelten als entdeckt (world/mapDiscovery.ts `legacyDiscovered`)
  18: (d) => ({ ...d, version: 19, world: { ...(d.world ?? {}), seaEvents: null, chart: chartOnLoad(undefined, d.progress) } }),
  // 20: das Ökosystem der Mächte (Phase 4.5A): Kassen, Verträge, Armadas und Inselbesitz beginnen beim nächsten Spielstart aus den Inseldaten (alle
  // Inseln bei ihren Gründern, Startbeziehungen aus data/nations.ts); Eroberungen des Spielers (Raids) bleiben unberührt in `progress.conquest`
  19: (d) => ({ ...d, version: 20, world: { ...(d.world ?? {}), factionWar: null } }),
  // 21: die erweiterte Welt (Phase 4.5C, 15 600 m Radius, entzerrte Inseln): Schiff, Seekarten-Zonen, Ereignisse, Konvois, Wetterzellen, Armadas,
  // Großschlachten und Kontrollpunkte wandern auf das neue Raster (core/save/worldMigration.ts); entdeckte Inseln, Flotten und Kriegsstände bleiben
  20: (d) => migrateWorldTo21(d),
  // 22: das 18-Baum-Talentsystem (Phase 4.6E). Die Stufe bleibt (über 100 wird sie auf 100 begrenzt und als `legacyLevel` vermerkt); Talentpunkte
  // ergeben sich aus der Stufe, die Meisterschafts-Siegel rückwirkend aus den schon errungenen Erstsiegen (Kaiser, Mega-Kommandanten, Weltbosse,
  // Raids, erste Legende), Kaiser-Relikte und Baupläne aus der Sammlung. Die alten Faji-Punkte und -Fähigkeiten bleiben unberührt.
  21: (d) => {
    const p = { ...(d.player ?? {}) };
    const lv = typeof p.level === 'number' && Number.isFinite(p.level) ? Math.floor(p.level) : 1;
    const legacyLevel = lv > TALENT.levelCap ? lv : undefined;
    if (legacyLevel) { p.level = TALENT.levelCap; p.xp = 0; }
    const talents = cleanTalents(legacyLevel ? { legacyLevel } : {}, talentContext(d, Math.min(lv, TALENT.levelCap)));
    return { ...d, version: 22, player: p, talents };
  },
  // 23: Charakter-Editor 4.6G. Die Fliegerbrille war ein „Hut“ – jetzt eine eigene Brillen-Kategorie (der Kopf bleibt frei für einen Hut);
  // Figuren und Ausrüstung bleiben sonst unverändert (die Staturen heißen nur anders). Endgame-Stücke, die der Stand schon verdient hat
  // (je besiegtem Kaiser ein Stück der Kaiser-Regalia, Kriegsherren-Meilensteine ab Stufe 80, Souverän ab 100, Kosmos nach dem Aufstieg), landen im Beutel.
  22: (d) => {
    const p = { ...(d.player ?? {}) };
    if (isRecord(p.look)) {
      const look: Record<string, unknown> = { ...p.look };
      if (look.hat === 'brille') { look.hat = 'keiner'; look.glasses = 'flieger'; }
      p.look = look;
    }
    const gear = isRecord(d.gear) ? { ...d.gear } : {};
    const loot: string[] = Array.isArray(gear.loot) ? gear.loot.filter((x: unknown): x is string => typeof x === 'string') : [];
    const t = isRecord(d.talents) ? d.talents : {};
    const kaiser = Array.isArray(t.kaiserDefeated) ? t.kaiserDefeated.length : Object.values(kaiserWinsOf(d.world)).filter((w) => w > 0).length;
    const level = typeof p.level === 'number' && Number.isFinite(p.level) ? p.level : 1;
    for (const id of endgameEarned({ level, ascended: !!t.ascended, kaiserDefeated: kaiser })) if (!loot.includes(id)) loot.push(id);
    if (loot.length || Array.isArray(gear.loot)) gear.loot = loot;
    return { ...d, version: 23, player: p, gear };
  },
  23: (d) => {
    // 4.7A: Instanz-Zustand. Bestehende Spielstände starten direkt in der offenen MMO-Welt – kein Prolog, keine Einführung, nichts geht verloren
    const progress = isRecord(d.progress) ? { ...d.progress } : {};
    progress.instance = legacyInstance();
    return { ...d, version: 24, progress };
  },
  24: (d) => {
    // 4.7B: feste Klasse. Sie folgt dem zuletzt geführten Kampfstil bzw. der Erschaffung und der ausgerüsteten Faji-Kunst (classFromLegacy).
    // Die alten Talentbäume und Faji-Techniken werden beim Laden vollständig erstattet; Stufen, Siegel und Bonuspunkte bleiben im Topf und
    // fließen in den neuen Klassenbaum (bis 60, `refill`), der Rest bleibt frei für die Geistes-Faji.
    const p = isRecord(d.player) ? { ...d.player } : {};
    p.cls = { ...classFromLegacy(p), refill: true };
    return { ...d, version: 25, player: p };
  },
  25: (d) => {
    // 4.7E: Team-Treue. Bestehende Stände haben noch kein Team – der Rat der Gesandten wartet in Ankerglück (nichts geht verloren; Ansehen, Ehre und
    // Kriegspunkte bleiben, wie sie sind)
    const progress = isRecord(d.progress) ? { ...d.progress } : {};
    progress.allegiance = newAllegiance();
    return { ...d, version: 26, progress };
  },
  26: (d) => {
    // 4.7E: Live-Kriegs-Quests beginnen leer (sie entstehen aus der laufenden Welt-Simulation); das Ökosystem der Mächte bleibt – Patrouillen, Konvois,
    // Blockaden und Gegenschläge ergänzt `cleanFactionWar` beim Laden mit Standardwerten
    const world = isRecord(d.world) ? { ...d.world } : {};
    world.warQuests = null;
    return { ...d, version: 27, world };
  },
  27: (d) => {
    // 4.9.8c-7: die Crew ist entfernt. Der Einführungs-Schritt „Heuere deine erste kleine Crew an“ (t4, Schritt 1) entfällt – ein laufender t4-Auftrag
    // rückt nach (wer beim Anheuern stand, steht jetzt am Steuer-Schritt; die Schaluppe gibt `TutorialFlow` dort, falls sie noch fehlt). `crew` bleibt
    // unverändert im Stand liegen, das Spiel liest es nicht mehr.
    const progress = isRecord(d.progress) ? { ...d.progress } : {};
    if (Array.isArray(progress.quests)) {
      progress.quests = progress.quests.map((q: unknown) =>
        isRecord(q) && q.id === 't4' && typeof q.step === 'number' && q.step >= 2 ? { ...q, step: q.step - 1, count: 0 } : q);
    }
    return { ...d, version: 28, progress };
  },
  // 29: Etappe 5.0a – die neue Bord-Crew. Gold, Stufe und Schiff bleiben; jeder Stand bekommt einen Starter-Offizier, eine voll besetzte
  // Matrosen-Crew seiner Klasse und zehn Willkommens-Kaperbriefe. Die alte `crew` bleibt unverändert liegen (das Spiel liest sie nicht).
  28: (d) => {
    const tier = isRecord(d.ship) && typeof d.ship.tier === 'number' ? d.ship.tier : 0;
    const created = isRecord(d.meta) && typeof d.meta.created === 'number' ? d.meta.created : 1;
    const t = isRecord(d.meta) && typeof d.meta.playTime === 'number' ? d.meta.playTime : 0;
    return { ...d, version: 29, roster: starterRoster((Math.floor(created) % 2147483647) | 1, tier, t) };
  },
  // 30: Etappe 5.0b – EINE Flotten-Datenquelle. Begleitschiffe der Flotte aus 4.3.1 werden Flottenschiffe der Armada (Klasse, Ausbau, Rumpf, im Dock,
  // ohne Kapitän); ihre Klassen verlassen die Liste der besessenen Flaggschiff-Klassen. Die alte `fleet` und der leere Platzhalter `fleet5` fallen weg.
  29: (d) => armadaFromLegacy(d),
  // 31: Update 6.0 – Kleiderschrank der Socket-Ausrüstung (`gear.wardrobe`, `gear.transmog`) und Raids (`progress.raids`). Nichts ändert sich an Werten,
  // Beutel oder Aussehen; die neuen Felder legen `cleanWardrobe` und `cleanRaidSave` unten leer an. Das Gedächtnis der Geschichte
  // (`progress.story`) entsteht unten mit `placeStory`: laufende Kapitel bleiben, was davor liegt, gilt als erledigt.
  30: (d) => {
    const progress = isRecord(d.progress) ? { ...d.progress } : d.progress;
    if (isRecord(progress)) delete progress.story;
    return { ...d, ...(progress ? { progress } : {}), version: 31 };
  },
};

/** 29 → 30: alte Flotte (4.3.1) in die Armada umwandeln */
function armadaFromLegacy(d: Record<string, any>): Record<string, any> {
  const a = emptyArmada();
  const ship = isRecord(d.ship) ? { ...d.ship } : null;
  const flag = ship && typeof ship.tier === 'number' ? ship.tier : 0;
  const recs = isRecord(d.fleet) && Array.isArray(d.fleet.ships) ? d.fleet.ships : [];
  const moved = new Set<number>();
  for (const r of recs) {
    if (!isRecord(r) || typeof r.shipClass !== 'number' || a.ships.length >= ARMADA_MAX) continue;
    const cls = Math.max(0, Math.min(6, Math.floor(r.shipClass)));
    if (cls === flag || moved.has(cls)) continue;
    moved.add(cls);
    a.ships.push({
      uid: `f${(a.seq++).toString(36)}`, name: NAME_IDEAS[a.ships.length % NAME_IDEAS.length], cls, evo: cleanEvolution(r.evo),
      hp: typeof r.hp === 'number' && Number.isFinite(r.hp) ? Math.max(0.05, Math.min(1, r.hp)) : 1, status: 'dock', slot: -1,
    });
  }
  if (ship && Array.isArray(ship.owned) && moved.size) ship.owned = ship.owned.filter((c: unknown) => c === flag || !moved.has(c as number));
  const out: Record<string, any> = { ...d, version: 30, armada: a };
  if (ship) out.ship = ship;
  delete out.fleet;
  delete out.fleet5;
  return out;
}

/** Siege je Kaiser aus `world.kaiser` */
function kaiserWinsOf(world: unknown): Record<string, number> {
  const k = isRecord(world) && isRecord(world.kaiser) ? world.kaiser : {};
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(k)) if (isRecord(v) && typeof v.wins === 'number' && Number.isFinite(v.wins)) out[id] = Math.max(0, Math.floor(v.wins));
  return out;
}

/** Was das Säubern der Talente über den übrigen Stand wissen muss (rückwirkende Siegel, Kaiser, Relikte) */
function talentContext(d: Record<string, any>, level: number) {
  const kaiserWins = kaiserWinsOf(d.world);
  const flags = isRecord(d.progress?.flags) ? d.progress.flags : {};
  // ein Sieg steht auch in den Merkern (`kaiser_<id>`), falls die Ruhezeiten schon verfallen sind
  for (const k of Object.keys(flags)) if (k.startsWith('kaiser_') && flags[k]) { const id = k.slice(7); kaiserWins[id] = Math.max(1, kaiserWins[id] ?? 0); }
  const sea = isRecord(d.world?.seaEvents) ? d.world.seaEvents : {};
  const bossKills: Record<string, number> = {};
  if (isRecord(sea.bossKills)) for (const [k, v] of Object.entries(sea.bossKills)) if (typeof v === 'number') bossKills[k] = v;
  const legends = Array.isArray(d.legends) ? d.legends.filter((x: unknown): x is string => typeof x === 'string') : [];
  const relicIds = Array.isArray(d.progress?.unlocks?.kaiserRelics) ? d.progress.unlocks.kaiserRelics.filter((x: unknown): x is string => typeof x === 'string') : [];
  return { level, kaiserWins, relicIds, milestones: milestonesEarned({ flags, kaiserWins, bossKills, legends }) };
}

export type MigrationResult =
  | { ok: true; data: SaveData; migratedFrom: number | 'legacy10' | null }
  | { ok: false; error: string };

/** Ergänzt fehlende Felder mit Standardwerten, ohne vorhandene Werte zu überschreiben. */
function fillDefaults<T extends Record<string, any>>(value: unknown, defaults: T): T {
  if (!isRecord(value)) return defaults;
  const out: Record<string, any> = { ...value };
  for (const [k, d] of Object.entries(defaults as Record<string, any>)) {
    if (isRecord(d)) out[k] = fillDefaults(value[k], d);
    else if (out[k] === undefined || (d !== null && typeof out[k] !== typeof d)) out[k] = d;
  }
  return out as T;
}

export function migrateSave(raw: unknown, gameVersion: string): MigrationResult {
  if (isLegacy10(raw)) return { ok: true, data: convertLegacy10(raw, gameVersion), migratedFrom: 'legacy10' };
  if (!isRecord(raw)) return { ok: false, error: 'Die Datei enthält keinen Spielstand.' };
  if (typeof raw.version !== 'number') return { ok: false, error: 'Unbekanntes Spielstand-Format.' };
  if (raw.version > SAVE_VERSION) {
    return { ok: false, error: 'Dieser Spielstand stammt aus einer neueren Version von Sturmkrone. Bitte lade die Seite neu, um das Update zu holen.' };
  }
  const from = raw.version;
  let data: Record<string, any> = raw;
  while (data.version < SAVE_VERSION) {
    const m = MIGRATIONS[data.version];
    if (!m) return { ok: false, error: `Für Version ${data.version} fehlt eine Migration.` };
    data = m(data);
  }
  const defaults = createSave('', isRecord(data.player) && data.player.faction === 'marine' ? 'marine' : 'pirat', gameVersion, 0);
  // 4.6G.2: Geschlecht aus dem Stand selbst, bevor die Standardwerte fehlende Felder füllen (sonst wäre jeder alte Stand „männlich“ – auch eine
  // Figur mit langer Grundfrisur, die bis 4.6G die weibliche Grundfigur trug)
  const gender = genderOf(isRecord(data.player) && isRecord(data.player.look) ? data.player.look : null);
  // 4.6H: ob die alten Faji-Punkte schon im gemeinsamen Topf sind und welche Bonuspunkte der Stand trägt, steht nur im Stand selbst – die
  // Standardwerte eines neuen Spiels tragen „übernommen“ und den Startpunkt (ein Stand aus 4.6G bekäme sonst seine Techniken doppelt berechnet)
  const rawTal = isRecord(data.talents) ? data.talents : null;
  const rawMerged = rawTal?.fajiMerged === true;
  const rawBonus = rawTal && typeof rawTal.bonus === 'number' ? rawTal.bonus : 0;
  // 4.7A: die Instanz steht nur im Stand selbst – die Standardwerte eines neuen Spiels tragen den Prolog (ein Stand ohne Feld gilt als offene Welt)
  const rawInstance = isRecord(data.progress) ? data.progress.instance : undefined;
  // 4.7E: Treue ebenso nur aus dem Stand selbst (die Standardwerte tragen „kein Team“; ein gewähltes Team bleibt für immer)
  const rawAllegiance = isRecord(data.progress) ? data.progress.allegiance : undefined;
  // 6.0: Gedächtnis der Geschichte nur aus dem Stand selbst (fehlt es, wird der Stand in die drei Akte eingeordnet)
  const rawStory = isRecord(data.progress) ? data.progress.story : undefined;
  // 5.0a: die Crew nur aus dem Stand selbst (die Standardwerte tragen eine neue Startbesetzung)
  const rawRoster = data.roster;
  // 5.0b: die Armada ebenso nur aus dem Stand selbst
  const rawArmada = data.armada;
  const filled = fillDefaults(data, defaults) as SaveData;
  filled.progress.instance = cleanInstance(rawInstance);
  filled.roster = cleanRoster(rawRoster, typeof filled.ship.tier === 'number' ? filled.ship.tier : 0, filled.meta.playTime, (Math.floor(filled.meta.created) % 2147483647) | 1);
  filled.armada = cleanArmada(rawArmada, filled.roster, Date.now());
  delete (filled as unknown as Record<string, unknown>).fleet;
  delete (filled as unknown as Record<string, unknown>).fleet5;
  filled.progress.allegiance = cleanAllegiance(rawAllegiance);
  if (isRecord(rawStory)) filled.progress.story = cleanStory(rawStory); else placeStory(filled.progress);
  // 4.7E: Live-Kriegs-Quests säubern (fremd oder kaputt: leer)
  filled.world.warQuests = filled.world.warQuests ? cleanWarQuests(filled.world.warQuests) : null;
  if (filled.player.faction !== 'pirat' && filled.player.faction !== 'marine') filled.player.faction = 'pirat';
  filled.player.look = sanitizeLook({ ...filled.player.look, gender }, filled.player.faction);
  // 6.0: Spieltag (Mondphase, Leuchtnächte) – ganze Zahl ab 0
  filled.world.day = Number.isFinite(filled.world.day) ? Math.min(99999, Math.max(0, Math.floor(filled.world.day as number))) : 0;
  // Lebendiges Meer: fremde oder kaputte Daten fallen weg (dann beginnt es neu)
  filled.world.seaEvents = cleanWorldEvents(filled.world.seaEvents);
  // Weltkarte: gespeicherte Entdeckungen säubern; was der Stand schon weiß (besucht, erobert), gilt immer als entdeckt – auch bei frühen Ständen der Version 19
  filled.world.chart = chartOnLoad(filled.world.chart, filled.progress);
  // 6.0: eigener Wegpunkt der Karte (fehlt oder kaputt = keiner)
  filled.world.waypoint = cleanWaypoint(filled.world.waypoint);
  // Mega-Inseln (4.4A): Ruhezeiten säubern (fehlt das Feld in älteren Ständen, bleibt es leer: alles bereit)
  filled.world.mega = cleanMegaSave(filled.world.mega);
  // Kaiser-Zitadellen (4.5D): Ruhezeiten und Siege säubern (fehlt das Feld, stehen alle fünf in voller Stärke)
  filled.world.kaiser = cleanKaiserSave(filled.world.kaiser);
  // 6.0: Kleiderschrank der Socket-Ausrüstung säubern (Besessenes ist immer freigeschaltet)
  cleanWardrobe(filled.gear);
  // 6.0: Überfälle, Kajüten-Kasse und Trophäen-Offiziere säubern (fehlt das Feld: leer)
  filled.progress.raids = cleanRaidSave(filled.progress.raids, (Math.floor(filled.meta.created) % 2147483647) | 1);
  // Ökosystem der Mächte (4.5A): nur die Form prüfen; den Inhalt säubert das Spiel beim Laden mit Register und Inseldaten (`cleanFactionWar`)
  const fw = filled.world.factionWar as unknown;
  filled.world.factionWar = fw && typeof fw === 'object' && (fw as { v?: unknown }).v === 1 ? (fw as SaveData['world']['factionWar']) : null;
  // 4.9.8c-6: Endgame-Kosmetik säubern (fehlt = nichts besessen); was das Aussehen trägt, ohne es zu besitzen, wird abgelegt.
  // 4.9.8c-7: Admin-Freischaltungen stehen getrennt (`progress.adminCosmetics`) und zählen beim Aussehen mit
  const adminCos = cleanAdminCosmetics(filled.progress.adminCosmetics);
  if (adminCos) filled.progress.adminCosmetics = adminCos; else delete filled.progress.adminCosmetics;
  filled.ship.cosmetics = cleanCosmetics(filled.ship.cosmetics);
  cleanCosmetics(effectiveCosmetics(filled.ship.cosmetics, adminCos), filled.ship.look);
  // Talente (4.6E): säubern, Siegel und Kaiser-Stand ergänzen; Stufe 101 nur mit vollzogenem Aufstieg, sonst höchstens 100
  const lvl = Math.max(1, Math.min(TALENT.ascendedLevel, Math.floor(Number.isFinite(filled.player.level) ? filled.player.level : 1)));
  // 4.6H: Faji-Techniken (früher Taste K) säubern: nur bekannte, Ränge begrenzt, F-Plätze nur mit gelernten Techniken
  const learned: Record<string, number> = {};
  for (const [id, r] of Object.entries(isRecord(filled.skills?.learned) ? filled.skills.learned : {})) {
    if (typeof r !== 'number' || !Number.isFinite(r) || r <= 0) continue;
    learned[id] = Math.floor(r);
  }
  filled.skills.learned = learned;
  filled.talents = cleanTalents({ ...(isRecord(filled.talents) ? filled.talents : {}), fajiMerged: rawMerged, bonus: rawBonus }, { ...talentContext(filled as unknown as Record<string, any>, lvl), techSpent: techSpentOf(learned) });
  // 4.6H: ein gemeinsamer Punktetopf für N und K – alte Faji-Punkte (frei und gebunden) werden einmalig zu Bonus-Talentpunkten (Version bleibt 23)
  mergeFajiPoints(filled.talents, filled.skills);
  // 4.7B: Klasse säubern; ein Stand aus Version 24 oder älter bekommt seine alten Bäume und Techniken erstattet und den Klassenbaum gefüllt
  {
    const rawCls = (filled.player as unknown as Record<string, unknown>).cls;
    const refill = isRecord(rawCls) && rawCls.refill === true;
    const cls = cleanClass(rawCls, classFromLegacy(filled.player));
    if (refill) {
      filled.talents.nodes = {};
      filled.talents.evo = {};
      filled.talents.ult = 'stil';
      filled.skills.learned = {};
      filled.skills.slots = [null, null, null];
      // wer die Einführung hinter sich hat, hat die Geistes-Faji am Kristall erweckt
      if (!isPrivate(filled.progress.instance)) awakenGeist(cls);
    }
    const lvl2 = Math.max(1, Math.min(TALENT.ascendedLevel, Math.floor(Number.isFinite(filled.player.level) ? filled.player.level : 1)));
    const pool = poolTotal(filled.talents, lvl2);
    if (refill) autoFill(cls, pool);
    fitClass(cls, pool);
    filled.player.cls = cls;
  }
  filled.player.level = filled.talents.ascended ? TALENT.ascendedLevel : Math.min(TALENT.levelCap, lvl);
  if (filled.player.level >= TALENT.levelCap) filled.player.xp = 0;
  return { ok: true, data: filled, migratedFrom: from === SAVE_VERSION ? null : from };
}
