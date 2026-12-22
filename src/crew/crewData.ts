/**
 * Etappe 5.0a – Crew: alle Zahlen, Namen und Tabellen der Bord-Crew (Offiziere, Matrosen, Schmuck, Taverne). Rein (kein three.js, kein DOM,
 * kein Math.random): Regeln in `crew/crewRules.ts`, Spielstand-Form in `crew/crewTypes.ts`.
 */
import type { CrewRarity, OfficerRole, TrinketSlot, TrinketStat } from './crewTypes';

/** Reihenfolge der Seltenheiten (aufsteigend) */
export const CREW_RARITIES: readonly CrewRarity[] = ['gewoehnlich', 'selten', 'episch', 'legendaer', 'mythisch'];
export const rarityRank = (r: CrewRarity): number => CREW_RARITIES.indexOf(r);

/**
 * Seltenheiten: Name, Siegelfarbe (Wachs), Stufen-Deckel, Inhalt. Farben: Bronze, Saphir, Amethyst, Königsgold, Sturmkrone-Karmesin.
 * `skills` = aktive Fähigkeiten, `synergy` = Posten-Synergie-Punkte (je Punkt +3 % auf alle Posten), `aura` = Schiffs-Aura.
 */
export const RARITY_INFO: Record<CrewRarity, { label: string; wax: string; glow: string; cap: number; skills: number; synergy: number; aura: boolean; coins: number; trinket: number }> = {
  gewoehnlich: { label: 'Gewöhnlich', wax: '#9A6A3C', glow: '#E0B07A', cap: 30, skills: 0, synergy: 0, aura: false, coins: 25, trinket: 3 },
  selten: { label: 'Selten', wax: '#2F5FA8', glow: '#8FB8F0', cap: 40, skills: 1, synergy: 0, aura: false, coins: 60, trinket: 5 },
  episch: { label: 'Episch', wax: '#6A3FA0', glow: '#C29BF0', cap: 50, skills: 2, synergy: 1, aura: false, coins: 150, trinket: 8 },
  legendaer: { label: 'Legendär', wax: '#C8A040', glow: '#FFE6A0', cap: 50, skills: 2, synergy: 2, aura: true, coins: 350, trinket: 12 },
  mythisch: { label: 'Mythisch', wax: '#A3162A', glow: '#FF6A4A', cap: 50, skills: 2, synergy: 2, aura: true, coins: 750, trinket: 16 },
};

/** Posten (Rollen) der Offiziere */
export const ROLE_INFO: Record<OfficerRole, { label: string; short: string; stat: string }> = {
  kanonier: { label: 'Kanonenmeister', short: 'Kanonen', stat: 'Nachladetempo' },
  navigator: { label: 'Navigator', short: 'Navigation', stat: 'Höchstfahrt' },
  zimmermann: { label: 'Schiffszimmermann', short: 'Zimmerei', stat: 'Flicktempo' },
  enterer: { label: 'Enter-Hauptmann', short: 'Entern', stat: 'weniger Matrosen-Verluste' },
  arzt: { label: 'Schiffsarzt', short: 'Heilkunde', stat: 'kürzere Verwundung' },
};
export const OFFICER_ROLES: readonly OfficerRole[] = ['kanonier', 'navigator', 'zimmermann', 'enterer', 'arzt'];

/** Grundbonus je Posten und Seltenheit (Anteil, 0,1 = 10 %) auf Stufe 1, ★1 */
export const ROLE_BASE: Record<OfficerRole, Record<CrewRarity, number>> = {
  kanonier: { gewoehnlich: 0.04, selten: 0.07, episch: 0.1, legendaer: 0.14, mythisch: 0.2 },
  navigator: { gewoehnlich: 0.02, selten: 0.035, episch: 0.05, legendaer: 0.07, mythisch: 0.18 },
  zimmermann: { gewoehnlich: 0.08, selten: 0.14, episch: 0.2, legendaer: 0.28, mythisch: 1 },
  enterer: { gewoehnlich: 0.08, selten: 0.12, episch: 0.18, legendaer: 0.25, mythisch: 0.4 },
  arzt: { gewoehnlich: 0.1, selten: 0.15, episch: 0.2, legendaer: 0.3, mythisch: 0.5 },
};
/** Wachstum: +1,2 % des Grundbonus je Stufe, +8 % je Stern über ★1 */
export const OFFICER_GROWTH = { perLevel: 0.012, perStar: 0.08, maxStars: 5 } as const;
/** Erfahrung bis zur nächsten Stufe */
export const officerXpFor = (level: number): number => 60 + 30 * level;

/** Offiziers-Posten und Matrosen je Schiffsklasse (Index = `ship.tier`: Schaluppe … Leviathan) */
export const OFFICER_POSTS: readonly number[] = [1, 2, 2, 3, 4, 4, 5];
export const SAILOR_SLOTS: readonly number[] = [2, 4, 5, 6, 7, 8, 10];
/** Besatzung (Plätze für Spieler und KI) = 1 Kapitän + Offiziere + Matrosen */
export const crewSizeOf = (tier: number): number => 1 + OFFICER_POSTS[clampTier(tier)] + SAILOR_SLOTS[clampTier(tier)];
export const clampTier = (t: number): number => Math.max(0, Math.min(6, Math.floor(Number.isFinite(t) ? t : 0)));
/** Höchstens so viele KI-Figuren an Bord (Leviathan: 5 Offiziere + 10 Matrosen) */
export const MAX_CREW_FIGURES = 15;
/** Spieler an Bord (Spielfigur + Mitspieler) */
export const MAX_PLAYERS_ABOARD = 8;

/** Aktive Fähigkeiten (laufen von selbst im Gefecht, Abklingzeit in Sekunden; Reichweite der Reling-Effekte < 90 m) */
export interface OfficerSkillDef { id: string; name: string; role: OfficerRole; cd: number; desc: string }
export const OFFICER_SKILLS: Record<string, OfficerSkillDef> = {
  kartaetschen_ruf: { id: 'kartaetschen_ruf', name: 'Kartätschen-Ruf', role: 'kanonier', cd: 28, desc: 'Reling-Salve auf das nächste Feindschiff (unter 90 m).' },
  pulverdampf: { id: 'pulverdampf', name: 'Pulverdampf', role: 'kanonier', cd: 40, desc: 'Nächste Breitseite 25 % schneller nachgeladen.' },
  boe_fangen: { id: 'boe_fangen', name: 'Böe fangen', role: 'navigator', cd: 45, desc: '6 s lang +10 % Fahrt.' },
  kreuzschlag: { id: 'kreuzschlag', name: 'Kreuzschlag', role: 'navigator', cd: 50, desc: '5 s lang kaum Fahrtverlust gegen den Wind.' },
  notflicken: { id: 'notflicken', name: 'Notflicken', role: 'zimmermann', cd: 35, desc: 'Schließt das schlimmste Leck sofort zur Hälfte.' },
  lenzkette: { id: 'lenzkette', name: 'Lenzkette', role: 'zimmermann', cd: 40, desc: 'Senkt die Bilge um 15 Punkte.' },
  enterhieb: { id: 'enterhieb', name: 'Enterhieb', role: 'enterer', cd: 30, desc: 'Reling-Ansturm: Klingen-Welle auf das nächste Feindschiff.' },
  schildwall: { id: 'schildwall', name: 'Schildwall', role: 'enterer', cd: 55, desc: '10 s lang halbe Matrosen-Verluste.' },
  feldscher: { id: 'feldscher', name: 'Feldscher', role: 'arzt', cd: 45, desc: 'Heilt einen verwundeten Matrosen an Bord.' },
  stille_wasser: { id: 'stille_wasser', name: 'Stille Wasser', role: 'arzt', cd: 60, desc: '+8 Moral und 3 % Rumpf.' },
};
export const SKILLS_OF_ROLE: Record<OfficerRole, [string, string]> = {
  kanonier: ['kartaetschen_ruf', 'pulverdampf'],
  navigator: ['boe_fangen', 'kreuzschlag'],
  zimmermann: ['notflicken', 'lenzkette'],
  enterer: ['enterhieb', 'schildwall'],
  arzt: ['feldscher', 'stille_wasser'],
};
/** Passiver Perk der Gewöhnlichen */
export const ROLE_PERK: Record<OfficerRole, string> = {
  kanonier: 'Zündschnur-Routine: 2 % weniger Streuung',
  navigator: 'Wetterauge: Böen früher erkannt',
  zimmermann: 'Werkzeugkiste: 5 % weniger Planken',
  enterer: 'Entermesser geschliffen',
  arzt: 'Verbandszeug: Heilung 10 % billiger',
};

/** Fünf Reling-Archetypen (für die 15 Spielklassen und die Mythischen); Farben für die geteilten VFX-Pools */
export type RailArchetype = 'inferno' | 'sturm' | 'geister' | 'blut' | 'koenigslicht';
export const RAIL_ARCHETYPES: Record<RailArchetype, { label: string; core: string; ink: string; spark: string }> = {
  inferno: { label: 'Inferno · Schwarzpulver', core: '#FF8A3A', ink: '#2A1208', spark: '#FFD27A' },
  sturm: { label: 'Sturm · Blitz', core: '#9FD8FF', ink: '#0E1A2E', spark: '#E8F6FF' },
  geister: { label: 'Geister · Frost', core: '#8CFFE6', ink: '#08201C', spark: '#D8FFF6' },
  blut: { label: 'Blut · Schatten', core: '#E0283A', ink: '#1A0408', spark: '#FF8A8A' },
  koenigslicht: { label: 'Königslicht · Heilung', core: '#FFE08A', ink: '#2A2008', spark: '#FFFFFF' },
};
/** Reichweite aller Reling-Effekte (m) */
export const RAIL_RANGE = 88;
/** Spezialisierungen (data/classes.ts) → Reling-Archetyp; unbekannte → nach Klasse */
export const SPEC_ARCHETYPE: Record<string, RailArchetype> = {
  kraeftig: 'inferno', grossschwert: 'inferno', feuer: 'inferno',
  schnell: 'sturm', saebel: 'sturm', blitz: 'sturm', wind: 'sturm',
  eis: 'geister', wasser: 'geister', mond: 'geister',
  doppel: 'blut', langschwert: 'blut', schwarzloch: 'blut',
  sonne: 'koenigslicht', priester: 'koenigslicht',
};
export const CLASS_ARCHETYPE: Record<string, RailArchetype> = { faust: 'sturm', schwert: 'blut', faji: 'koenigslicht' };

/** Schmuck: drei Plätze, Wert je Seltenheit aus `RARITY_INFO.trinket` (Prozent) */
export const TRINKET_SLOTS: readonly TrinketSlot[] = ['amulett', 'siegelring', 'talisman'];
export const TRINKET_SLOT_INFO: Record<TrinketSlot, { label: string; stats: readonly TrinketStat[] }> = {
  amulett: { label: 'Amulett', stats: ['railDmg', 'skillCd'] },
  siegelring: { label: 'Siegelring', stats: ['postBonus', 'reload'] },
  talisman: { label: 'Talisman', stats: ['woundTime', 'lootLuck', 'stormResist', 'heal'] },
};
export const TRINKET_STAT_INFO: Record<TrinketStat, { label: string; sign: 1 | -1 }> = {
  railDmg: { label: 'Reling-Schaden', sign: 1 },
  skillCd: { label: 'Abklingzeit der Fähigkeiten', sign: -1 },
  postBonus: { label: 'Posten-Bonus', sign: 1 },
  reload: { label: 'Nachladetempo', sign: 1 },
  woundTime: { label: 'Verwundungszeit', sign: -1 },
  lootLuck: { label: 'Beuteglück', sign: 1 },
  stormResist: { label: 'Orkan-Widerstand', sign: 1 },
  heal: { label: 'Heilung', sign: 1 },
};
export const TRINKET_NAMES: Record<TrinketSlot, readonly string[]> = {
  amulett: ['Haifischzahn-Amulett', 'Bernstein-Anhänger', 'Kompassrosen-Amulett', 'Sturmglas-Amulett', 'Korallenkreuz'],
  siegelring: ['Messing-Siegelring', 'Kapitänsring', 'Ankersiegel', 'Silberner Wappenring', 'Ring der Admiralität'],
  talisman: ['Knochen-Talisman', 'Glückspfennig', 'Walbein-Relikt', 'Leuchtturm-Schlüssel', 'Gezeitenperle'],
};

/** Taverne „Ankerglück“: Rufe, Quoten, Pity, Preise (Gold vor Hafen-Tarif und Truppenpreis) */
export const GACHA = {
  silver: { cost: 350, odds: { gewoehnlich: 0.55, selten: 0.3, episch: 0.12, legendaer: 0.03, mythisch: 0 } as Record<CrewRarity, number> },
  gold: { gold: 2400, odds: { gewoehnlich: 0, selten: 0.66, episch: 0.24, legendaer: 0.088, mythisch: 0.012 } as Record<CrewRarity, number> },
  /** spätestens beim 40. Goldzug ein Legendärer, ab dem 70. steigt Mythisch je Zug um 6 Punkte, der 90. ist sicher Mythisch */
  pity: { legendAt: 40, softFrom: 70, softStep: 0.06, mythicAt: 90 },
  /** ein Zehnerzug enthält mindestens einen Epischen */
  tenFloor: 'episch' as CrewRarity,
  /** Willkommensgeschenk der Migration und jedes neuen Spiels */
  welcomeLetters: 10,
  /** 5.0b Wunsch-Kaperbrief: einer der fünf Mythischen; ein Mythischer ist zu 50 % der Wunsch, nach einem verlorenen 50/50 sicher („Fokus garantiert!“) */
  wish: { pool: ['eisenbart', 'sera', 'torben', 'vex', 'kaelis'] as readonly string[], rate: 0.5 },
  /** 5.0b: Duplikate über ★5 dieser Seltenheiten geben zusätzlich eine Meister-Schmucktruhe (Schmuck derselben Seltenheit) */
  masterChest: ['legendaer', 'mythisch'] as readonly CrewRarity[],
  /** 5.0b: Anteil der Siegel ab Episch, die in der Zeremonie erst niedriger glühen und dann durchbrechen */
  breakK: 0.2,
} as const;

/** Laden der Kaper-Münzen */
export const COIN_SHOP = {
  chest: { coins: 80, label: 'Schmuck-Truhe', desc: 'Ein zufälliges Schmuckstück (Selten oder besser).' },
  bandages: { coins: 15, n: 5, label: 'Verbände ×5', desc: 'Für die Sofortheilung von Offizieren.' },
  rum: { coins: 15, n: 5, label: 'Rum ×5', desc: 'Für Sofortheilung und Rum-Runden.' },
  wish: { coins: 900, label: 'Wunsch-Legendär', desc: 'Ein Legendärer Offizier nach Wahl (Duplikat = Stern).' },
} as const;
/** Truhen-Quoten (Seltenheit des Schmuckstücks) */
export const CHEST_ODDS: Record<CrewRarity, number> = { gewoehnlich: 0, selten: 0.6, episch: 0.3, legendaer: 0.09, mythisch: 0.01 };

/** Matrosen und Offiziere: Preise, Verträge, Verwundung (Sekunden Spielzeit), Moral */
export const CREW_ECON = {
  hire: 120,
  /** 5.0a-3: Verlängern kostet 125 – 140 % des Anheuerns (der Matrose wird bzw. bleibt Veteran) */
  renewK: 1.3,
  /** 5.0a-3: Heilen eines Matrosen kostet 135 – 155 % des Anheuerns, je nach fehlenden HP – plus 1 Verband oder 1 Rum */
  healK: [1.35, 1.55] as const,
  /** Medizinkiste in der Taverne (Verbände für Gold) */
  medKit: { gold: 90, n: 5 },
  /** Sofortheilung eines Offiziers: Gold × Seltenheitsfaktor + 1 Verband oder 1 Rum */
  healOfficer: 150,
  healOfficerK: { gewoehnlich: 1, selten: 1.4, episch: 2, legendaer: 3, mythisch: 4 } as Record<CrewRarity, number>,
  rumRound: 30,
  rumMorale: 15,
  contractDays: 5,
  /** ein See-Tag = ein Tag der Spieluhr (24 min) */
  seaDay: 24 * 60,
  officerWound: [180, 480] as const,
  veteranK: 0.1,
} as const;

/**
 * 5.0a-3 · Feste Lebenspunkte der Crew: Matrose 100, Veteran 130, Offiziere nach Seltenheit und Stufe. Kanonenduelle auf Distanz kosten keine HP;
 * nur Entern, Nahkampf und direkte Gefechte. Matrosen behalten ihre HP nach dem Kampf und fallen bei 0 endgültig; Offiziere sind dann
 * „Schwer verwundet“ und erholen sich auf `officerRecover` der Höchstpunkte.
 */
export const CREW_HP = {
  sailor: 100,
  veteran: 130,
  officer: { gewoehnlich: 140, selten: 160, episch: 185, legendaer: 215, mythisch: 250 } as Record<CrewRarity, number>,
  officerPerLevel: 2,
  officerPerStar: 8,
  officerRecover: 0.35,
  /** Enterkampf: Takt, Trefferchance je Gegner, Schaden je Treffer (vor Gefahr und Enterverlust-Faktor), Anteil der Treffer auf Offiziere */
  board: { tick: 0.5, pPerFoe: 0.06, pMax: 0.85, dmg: [10, 18] as const, levelK: 0.06, officerShare: 0.2 },
  /** Anzeige: „Angeschlagen“ unter dieser Quote */
  hurtBelow: 1,
} as const;

/** Moral 0 … 100 in fünf Stufen; Boni wirken auf Nachladen und Flicken */
export const MORALE_LEVELS = [
  { id: 'meuterisch', label: 'Meuterisch', min: 0, k: 0.85 },
  { id: 'erschoepft', label: 'Erschöpft', min: 18, k: 0.93 },
  { id: 'stabil', label: 'Stabil', min: 38, k: 1 },
  { id: 'begeistert', label: 'Begeistert', min: 64, k: 1.06 },
  { id: 'legendaer', label: 'Legendär', min: 86, k: 1.12 },
] as const;
export type MoraleId = typeof MORALE_LEVELS[number]['id'];
export const MORALE = {
  base: 50,
  /** Annäherung an den Grundwert je Minute */
  driftPerMin: 2,
  sink: 6, victory: 10, fallen: -8, wounded: -2, expired: -4, unpaid: -1,
} as const;

/** Truppenpreis (Talent `troopPrice`): bis −35 % Kosten, Grundmoral +20 × Anteil */
export const TROOP_PRICE_MORALE = 20;

/**
 * Stationen F1 – F5 (5.0a-2: Mann für Mann statt eines globalen Befehls). Jede Taste schickt einen Matrosen an ihre Station (kurz drücken),
 * holt alle hin (halten), Umschalt + Taste schickt einen zurück in die Freiwache. `short` steht auf der Befehlsleiste.
 */
export type CrewOrder = 'feuer' | 'schaden' | 'eimer' | 'segel' | 'entern';
export const CREW_ORDERS: readonly { id: CrewOrder; label: string; short: string; desc: string }[] = [
  { id: 'feuer', label: 'Kanonen', short: 'Kanonen', desc: 'Matrosen an die bestückten Pforten: laden, wischen, feuern mit der Breitseite (bis +35 % Nachladen, +15 % Präzision).' },
  { id: 'schaden', label: 'Lecks', short: 'Lecks', desc: 'Planken und Hammer aus der Kiste, ins Unterdeck, Lecks flicken; ohne Lecks bessern sie den Rumpf aus (bis +0,6 %/min).' },
  { id: 'eimer', label: 'Eimerkette', short: 'Eimer', desc: 'Eimerkette: im Unterdeck schöpfen, rechts die Treppe hinauf, über die Reling gießen – jeder Wurf 120 L.' },
  { id: 'segel', label: 'Segel', short: 'Segel', desc: 'An Belegnägel, Mastfuß und Wanten: Tuch schneller setzen (bis +30 %), wenden (+15 %), Fahrt (+8 %); flicken das Tuch (bis +0,8 %/min).' },
  { id: 'entern', label: 'Entern', short: 'Entern', desc: 'Entermesser gezogen an der Reling, Blick auf den nächsten Feind; weniger Verluste beim Entern (bis −20 %).' },
];

/** Namen der Matrosen (eigene Schöpfungen) */
export const SAILOR_NAMES_M: readonly string[] = ['Jorin', 'Hakon', 'Matthis', 'Ole', 'Bendix', 'Fiete', 'Kalle', 'Ruven', 'Tamme', 'Gesche', 'Lorenz', 'Arvid', 'Eike', 'Henner', 'Joost', 'Malte', 'Nils', 'Piet', 'Sönke', 'Wiebke'];
export const SAILOR_NAMES_F: readonly string[] = ['Anke', 'Frauke', 'Hedda', 'Imke', 'Jelka', 'Liska', 'Marit', 'Nele', 'Rieke', 'Talke', 'Swantje', 'Okka'];
export const SAILOR_SURNAMES: readonly string[] = ['Teerhand', 'Salzbart', 'Kielholer', 'Wantenläufer', 'Pulverkopf', 'Knotenfest', 'Ruderbein', 'Möwenschrei', 'Bootsmann', 'Ankerstock', 'Lotsenkind', 'Spantenklopfer'];

/** Matrosen-Kleidung (Hero-Teile): vier Gewänder, Kopfbedeckungen, Werkzeug */
export const SAILOR_OUTFITS = [
  { id: 'deck', top: 'leinenhemd', legs: 'stoffhose', feet: 'seestiefel', hands: 'bandagen' },
  { id: 'weste', top: 'leder', legs: 'schaerpe', feet: 'seestiefel', hands: 'keiner' },
  { id: 'jacke', top: 'gehrock', legs: 'stoffhose', feet: 'stulpen', hands: 'keiner' },
  { id: 'gezeug', top: 'leder', legs: 'leder', feet: 'stulpen', hands: 'stulpen' },
] as const;
export type SailorHat = 'bandana' | 'dreispitz' | 'stroh' | 'keiner';
export const SAILOR_HATS: readonly SailorHat[] = ['bandana', 'dreispitz', 'stroh', 'keiner'];
export type SailorTool = 'hammer' | 'wischer' | 'fernrohr' | 'entermesser' | 'keins';
