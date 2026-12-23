/**
 * Etappe 5.0a – Form der Crew im Spielstand (`SaveData.roster`). Reine, JSON-taugliche Daten: keine Netze, keine Figuren,
 * keine Funktionen. Modular für 5.0b (eigene Flotte, Expeditionen) und 5.0c (Insel-Überfälle, Groß-Raids).
 */

export type CrewRarity = 'gewoehnlich' | 'selten' | 'episch' | 'legendaer' | 'mythisch';
export type OfficerRole = 'kanonier' | 'navigator' | 'zimmermann' | 'enterer' | 'arzt';
export type TrinketSlot = 'amulett' | 'siegelring' | 'talisman';
export type TrinketStat = 'railDmg' | 'skillCd' | 'postBonus' | 'reload' | 'woundTime' | 'lootLuck' | 'stormResist' | 'heal';

/** Schmuckstück (droppt von Feindschiffen und Bossen, liegt im Kaper-Münzen-Laden) */
export interface Trinket {
  uid: string;
  slot: TrinketSlot;
  rarity: CrewRarity;
  stat: TrinketStat;
  /** Anteil (0,08 = 8 %) */
  value: number;
  name: string;
}

/** Ein Offizier (unsterblich): Vorlage aus `OFFICER_DEFS`, Stufe, Sterne, Schmuck, Verwundung */
export interface Officer {
  uid: string;
  def: string;
  level: number;
  xp: number;
  /** ★1 … ★5 durch Duplikate */
  stars: number;
  /** Schmuck je Platz (Amulett, Siegelring, Talisman): uid oder null */
  trinkets: [string | null, string | null, string | null];
  /** „Schwer verwundet“ bis zu diesem Zeitpunkt (Spielzeit in s, 0 = gesund); der Bonus ruht so lange */
  woundedUntil: number;
  /** 5.0a-3: Lebenspunkte (Höchstwert `officerMaxHp`); 0 = „Schwer verwundet“ */
  hp: number;
  /** 5.0b: Kapitän dieses Flottenschiffs (uid in `SaveData.armada`); dann steht er auf keinem Posten des Flaggschiffs */
  ship?: string;
}

/** 5.0a-3: 'verwundet' gibt es nur noch in alten Spielständen (wird beim Laden zu 'fit' mit reduzierten HP) */
export type SailorState = 'fit' | 'verwundet' | 'gefallen';

/** Ein Deck-Matrose (sterblich, Vertrag über See-Tage) */
export interface Sailor {
  uid: string;
  name: string;
  female: boolean;
  /** Aussehen (Gesicht, Haut, Haar, Bart) aus diesem Startwert – nie gespeicherte Netze */
  seed: number;
  /** Gewand 0 … 3 (`SAILOR_OUTFITS`), Kopfbedeckung (`SAILOR_HATS`) */
  outfit: number;
  hat: number;
  state: SailorState;
  /** alt (bis 5.0a-2): verwundet bis (Spielzeit in s); seit 5.0a-3 immer 0 */
  woundedUntil: number;
  /** 5.0a-3: Lebenspunkte (100, Veteran 130); bleiben nach dem Kampf, bei 0 fällt der Matrose endgültig */
  hp: number;
  /** verbleibende Vertragstage */
  contract: number;
  /** Zahl der Verlängerungen (≥ 1 = Veteran) */
  renewals: number;
  /** 5.0b: fährt auf diesem Flottenschiff (uid in `SaveData.armada`); ohne Eintrag gehört er zum Flaggschiff bzw. zur Reserve */
  ship?: string;
}

/** Zähler der Goldenen Kaperbriefe */
export interface PityState {
  /** Züge seit dem letzten Mythischen (bei 90 sicher) */
  gold: number;
  /** Züge seit dem letzten Legendären oder Mythischen (bei 40 sicher) */
  legend: number;
  /** alle Goldzüge (Anzeige) */
  total: number;
  /** 5.0b: gewählter Wunsch-Mythischer (Kennung aus `GACHA.wish.pool`) */
  wish: string;
  /** 5.0b: nach einem verlorenen 50/50 ist der nächste Mythische sicher der Wunsch */
  focus: boolean;
}

/** Die Bord-Crew eines Kapitäns */
export interface CrewRoster {
  v: 1;
  officers: Officer[];
  /** Offiziers-Posten (uid oder null), Länge 5 – genutzt werden so viele, wie die Klasse Posten hat */
  posts: (string | null)[];
  sailors: Sailor[];
  /** Goldene Kaperbriefe */
  letters: number;
  /** Kaper-Münzen (aus überzähligen Duplikaten) */
  coins: number;
  bandages: number;
  rum: number;
  trinkets: Trinket[];
  pity: PityState;
  /** Moral 0 … 100 */
  morale: number;
  /** Zufall der Crew (Taverne, Verwundungen, neue Matrosen) */
  rng: number;
  /** nächste Kennung */
  next: number;
  /** gespielte Sekunden, die noch keinen ganzen See-Tag ergeben */
  dayAcc: number;
  /** zuletzt gesehene Spielzeit (Verträge laufen mit der Spielzeit) */
  lastT: number;
  /** 6.0: Schalter am Kartentisch – Offiziere und Enter-Trupp begleiten an Land (Standard, fehlt) oder bewachen das Schiff */
  land?: 'begleiten' | 'wache';
}

