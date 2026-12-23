// 4.9.8c-6: Endgame-Kosmetik der Gold-Master-Schiffe – sieben handgeschnitzte Galionsfiguren (Basis und Zweiton-Mythic-Gold), fünf
// Schiffs-Effekte (physische Flammen, Geisterfeuer, Blitze, Glutschleier, Blutmond) und ihre Beutequellen. Rein: keine three.js-, DOM- oder
// Spielzustands-Zugriffe; Zufall wird übergeben.
//
// Spielstand: Besitz in `ship.cosmetics` (optional, fehlt in alten Ständen = nichts besessen), Auswahl im Aussehen (`ShipLook.fig`,
// `figGold`, `fx`) – beides säubert `cleanCosmetics` beim Laden (nichts Unbekanntes, nichts Ausgerüstetes, das man nicht besitzt).

export const FIGUREHEAD_IDS = ['storm_lion', 'bone_kraken', 'iron_valkyrie', 'ghost_siren', 'leviathan_skull', 'obsidian_phoenix', 'crowned_reaper'] as const;
export type FigureheadCosmeticId = (typeof FIGUREHEAD_IDS)[number];
export const SHIP_EFFECT_IDS = ['hellfire', 'ghostfire', 'storm_lightning', 'royal_embers', 'bloodmoon_abyss'] as const;
export type ShipEffectId = (typeof SHIP_EFFECT_IDS)[number];

/** Beutequelle (eine Spielstelle meldet sie, die Regel entscheidet hier) */
export type CosmeticSource = 'leviathan' | 'raidBoss' | 'ghostFleet' | 'stormBoss' | 'privateerBoss' | 'treasure' | 'kaiser' | 'worldBoss' | 'milestone';

export interface FigureheadDef {
  id: FigureheadCosmeticId;
  name: string;
  /** Beschreibung in der Werft */
  desc: string;
  /** Ganzer Satz für gesperrte Stücke: „Beute von …“ */
  source: string;
  sources: readonly CosmeticSource[];
  /** Farbe der leuchtenden Augen ohne Effekt (Werft-Vorschau, Gold-Fassung) */
  eye: string;
}

export interface ShipEffectDef {
  id: ShipEffectId;
  name: string;
  desc: string;
  source: string;
  sources: readonly CosmeticSource[];
  /** Grundfarbe der Flammen bzw. Bögen (HDR, > 1 blüht im Bloom) und Kernfarbe */
  color: [number, number, number];
  core: [number, number, number];
  /** Farbe der Augen der Galionsfigur */
  eye: [number, number, number];
  /** Umfärbung der Schiffslichter (Anteil 0 … 1 und Zielfarbe, linear) */
  tint: number;
  /** Beim Untergang mit Dampfstoß verlöschen (echtes Feuer); sonst glüht es unter Wasser weiter */
  douse: boolean;
  /** Art: Flammen in den Kohlenbecken, Glut-Schleier oder Lichtbögen */
  kind: 'flame' | 'embers' | 'arc';
  /** dunkler Rauch über den Flammen */
  smoke: boolean;
  /** Bugnebel (Geisterfeuer) */
  mist: boolean;
}

export const FIGUREHEADS: Readonly<Record<FigureheadCosmeticId, FigureheadDef>> = {
  storm_lion: { id: 'storm_lion', name: 'Sturmlöwe', desc: 'Brüllender Löwe mit sturmzerzauster Mähne, die Pranken am Bugknie.', source: 'Beute von Kaper-Bossen und aus Schatztruhen', sources: ['privateerBoss', 'treasure'], eye: '#FFB347' },
  bone_kraken: { id: 'bone_kraken', name: 'Knochenkrake', desc: 'Ein Krakenschädel aus gebleichtem Bein, die Fangarme um den Vorsteven geschlungen.', source: 'Beute von Kaper-Bossen und aus Schatztruhen', sources: ['privateerBoss', 'treasure'], eye: '#9FE8FF' },
  iron_valkyrie: { id: 'iron_valkyrie', name: 'Eiserne Walküre', desc: 'Geflügelte Kriegerin in geschmiedeter Rüstung, das Schwert voraus.', source: 'Beute von Kaper-Bossen und aus Schatztruhen', sources: ['privateerBoss', 'treasure'], eye: '#CFE6FF' },
  ghost_siren: { id: 'ghost_siren', name: 'Geistersirene', desc: 'Eine Sirene mit wehendem Haar, halb Holz, halb Nebel.', source: 'Beute von Geisterflotten und Orkan-Bossen', sources: ['ghostFleet', 'stormBoss'], eye: '#7CFFC4' },
  leviathan_skull: { id: 'leviathan_skull', name: 'Leviathan-Schädel', desc: 'Der Schädel eines Tiefsee-Leviathans, Zähne wie Enterhaken.', source: 'Beute vom Tiefsee-Leviathan und von Raid-Endbossen', sources: ['leviathan', 'raidBoss'], eye: '#FF3B30' },
  obsidian_phoenix: { id: 'obsidian_phoenix', name: 'Obsidian-Phönix', desc: 'Ein Phönix aus schwarzem Vulkanglas mit ausgebreiteten Schwingen.', source: 'Beute von Kaper-Bossen und aus Schatztruhen', sources: ['privateerBoss', 'treasure'], eye: '#FF8A2A' },
  crowned_reaper: { id: 'crowned_reaper', name: 'Gekrönter Tod', desc: 'Der Schnitter mit Krone und Sense – nur für Bezwinger der Kaiser.', source: 'Beute von drei besiegten Kaisern', sources: ['milestone'], eye: '#B07CFF' },
};

export const SHIP_EFFECTS: Readonly<Record<ShipEffectId, ShipEffectDef>> = {
  hellfire: {
    id: 'hellfire', name: 'Höllenfeuer', desc: 'Orange-goldene Flammen in den Kohlenbecken, Funkenflug, glühende Augen; die Schiffslichter brennen wärmer.',
    source: 'Beute von Kaper-Bossen und aus Schatztruhen', sources: ['privateerBoss', 'treasure'],
    color: [3.4, 1.25, 0.22], core: [4.2, 2.6, 0.9], eye: [4.5, 1.6, 0.25], tint: 0.45, douse: true, kind: 'flame', smoke: false, mist: false,
  },
  ghostfire: {
    id: 'ghostfire', name: 'Geisterfeuer', desc: 'Smaragdgrüne Geisterflammen, Bugnebel und grüne Augen; das Licht an Bord färbt sich grün.',
    source: 'Beute von Geisterflotten und Orkan-Bossen', sources: ['ghostFleet', 'stormBoss'],
    color: [0.35, 3.1, 1.35], core: [1.4, 4.2, 2.6], eye: [0.6, 4.4, 2.0], tint: 0.6, douse: false, kind: 'flame', smoke: false, mist: true,
  },
  storm_lightning: {
    id: 'storm_lightning', name: 'Sturmkrone-Blitze', desc: 'Blau-weiße Lichtbögen zwischen Mastspitzen, Trophäenhalter, Bugspriet und Galionsfigur – im Orkan entfesselt.',
    source: 'Beute vom ersten besiegten Kaiser', sources: ['milestone'],
    color: [1.6, 2.6, 4.6], core: [3.6, 4.0, 4.8], eye: [2.2, 3.2, 5.0], tint: 0.35, douse: false, kind: 'arc', smoke: false, mist: false,
  },
  royal_embers: {
    id: 'royal_embers', name: 'Königsglut', desc: 'Ein goldener Funkenschleier weht vom Schiff nach achtern, die Kohlenbecken glimmen golden.',
    source: 'Beute von den fünf Kaisern', sources: ['kaiser'],
    color: [3.6, 2.4, 0.6], core: [4.4, 3.6, 1.6], eye: [4.0, 3.0, 0.9], tint: 0.3, douse: true, kind: 'embers', smoke: false, mist: false,
  },
  bloodmoon_abyss: {
    id: 'bloodmoon_abyss', name: 'Blutmond-Abgrund', desc: 'Karmesinrote Glut, dunkler Rauch und rote Augen aus der Tiefe.',
    source: 'Beute vom Tiefsee-Leviathan und von Raid-Endbossen', sources: ['leviathan', 'raidBoss'],
    color: [3.2, 0.32, 0.22], core: [4.2, 1.1, 0.6], eye: [4.6, 0.4, 0.3], tint: 0.55, douse: true, kind: 'flame', smoke: true, mist: false,
  },
};

/** Prop-Kennung der Galionsfigur (Ordner `public/assets/ships/cosmetics/`) */
export const figPropId = (fig: FigureheadCosmeticId, gold: boolean) => `figurehead_${fig}${gold ? '_gold' : ''}` as const;

/** Effekt-Träger an Deck (Ordner `props/`): Kohlenbecken am Bug, Prunk-Becken am Heck, Trophäenhalter */
export const CARRIER_PROP_IDS = ['prop_bow_brazier', 'prop_stern_brazier_ornate', 'prop_deck_trophy_banner_stand'] as const;
/** Palast-Möbel der Großschiffe */
export const PALACE_PROP_IDS = ['prop_palace_war_table', 'prop_captain_throne_chair', 'prop_palace_chandelier', 'prop_weapon_rack_trophy', 'prop_standing_globe_astrolabe'] as const;
export type PalacePropId = (typeof PALACE_PROP_IDS)[number];
/** Klassen mit Palast-Kajüte (alles); die Fregatte bekommt Thronstuhl und Waffenständer, wo Platz ist */
export const PALACE_CLASSES: readonly string[] = ['galeone', 'linienschiff', 'leviathan'];
export const PALACE_LITE_CLASSES: readonly string[] = ['fregatte'];
export function palacePropsOf(klasse: string): readonly PalacePropId[] {
  if (PALACE_CLASSES.includes(klasse)) return PALACE_PROP_IDS;
  if (PALACE_LITE_CLASSES.includes(klasse)) return ['prop_captain_throne_chair', 'prop_weapon_rack_trophy'];
  return [];
}

// ------------------------------------------------------------------------------------------------ Spielstand

export interface ShipCosmeticsSave {
  /** besessene Basis-Figuren und Gold-Fassungen, besessene Effekte */
  figs: FigureheadCosmeticId[];
  gold: FigureheadCosmeticId[];
  fx: ShipEffectId[];
}

export const emptyCosmetics = (): ShipCosmeticsSave => ({ figs: [], gold: [], fx: [] });

const isFig = (v: unknown): v is FigureheadCosmeticId => typeof v === 'string' && (FIGUREHEAD_IDS as readonly string[]).includes(v);
const isFx = (v: unknown): v is ShipEffectId => typeof v === 'string' && (SHIP_EFFECT_IDS as readonly string[]).includes(v);
export const isFigureheadId = isFig;
export const isShipEffectId = isFx;

/** Auswahl im Aussehen (Teil von `ShipLook`) */
export interface CosmeticLook { fig?: string; figGold?: boolean; fx?: string }

/**
 * Besitz säubern (nur bekannte Kennungen, keine Doppelten; Gold nur zu besessener Basis) und die Auswahl im Aussehen daran anpassen:
 * was man nicht besitzt, wird abgelegt. Gibt den sauberen Besitz zurück und ändert `look` an Ort und Stelle.
 */
export function cleanCosmetics(raw: unknown, look?: CosmeticLook | null): ShipCosmeticsSave {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const uniq = <T extends string>(a: unknown, ok: (v: unknown) => v is T): T[] => {
    const out: T[] = [];
    if (Array.isArray(a)) for (const v of a) if (ok(v) && !out.includes(v)) out.push(v);
    return out;
  };
  const figs = uniq(r.figs, isFig);
  const gold = uniq(r.gold, isFig).filter((f) => figs.includes(f));
  const fx = uniq(r.fx, isFx);
  const out: ShipCosmeticsSave = { figs, gold, fx };
  if (look) {
    if (look.fig !== undefined && (!isFig(look.fig) || !figs.includes(look.fig))) delete look.fig;
    if (look.figGold !== undefined && (typeof look.figGold !== 'boolean' || !look.fig || !gold.includes(look.fig as FigureheadCosmeticId))) delete look.figGold;
    if (look.figGold === false) delete look.figGold;
    if (look.fx !== undefined && (!isFx(look.fx) || !fx.includes(look.fx))) delete look.fx;
  }
  return out;
}

/** Fremde Auswahl (Mitspieler, QA-Schalter) prüfen, ohne Besitz: nur bekannte Kennungen */
export function sanitizeCosmeticLook(v: CosmeticLook): CosmeticLook {
  const out: CosmeticLook = {};
  if (isFig(v.fig)) { out.fig = v.fig; if (v.figGold === true) out.figGold = true; }
  if (isFx(v.fx)) out.fx = v.fx;
  return out;
}

/** 4.9.8c-6: Auswahl eines Mitspielers aus seinem Steckbrief (`PlayerProfile.figureheadId/figureheadGold/shipEffectId`) – nur bekannte Kennungen */
export function profileCosmetics(p: { figureheadId?: string; figureheadGold?: boolean; shipEffectId?: string }): CosmeticLook {
  return sanitizeCosmeticLook({ fig: p.figureheadId, figGold: p.figureheadGold, fx: p.shipEffectId });
}

/** Schlüssel einer Auswahl (Änderung erkennen: Steckbrief neu senden, Mitspieler-Schiff neu bauen) */
export const cosmeticKey = (l: CosmeticLook | null | undefined): string => (l ? `${l.fig ?? ''}|${l.figGold ? 1 : 0}|${l.fx ?? ''}` : '||');

// ------------------------------------------------------------------------------------------------ Beute

/** Gewinn aus einer Beutequelle */
export type CosmeticGrant =
  | { kind: 'fig'; id: FigureheadCosmeticId }
  | { kind: 'gold'; id: FigureheadCosmeticId }
  | { kind: 'fx'; id: ShipEffectId };

/** Chancen je Quelle: Basis-Stück, Effekt, Gold-Fassung (einer besessenen Figur) – harte Bosse geben Gold */
export const COSMETIC_DROP: Readonly<Record<CosmeticSource, { fig: number; fx: number; gold: number }>> = {
  leviathan: { fig: 0.6, fx: 0.45, gold: 0.35 },
  raidBoss: { fig: 0.25, fx: 0.2, gold: 0.25 },
  ghostFleet: { fig: 0.18, fx: 0.14, gold: 0 },
  stormBoss: { fig: 0.4, fx: 0.3, gold: 0.15 },
  privateerBoss: { fig: 0.2, fx: 0.12, gold: 0 },
  treasure: { fig: 0.08, fx: 0.05, gold: 0 },
  kaiser: { fig: 0, fx: 1, gold: 1 },
  worldBoss: { fig: 0, fx: 0, gold: 0.35 },
  milestone: { fig: 0, fx: 0, gold: 0 },
};

/** Was eine Quelle hergeben kann (Basis-Figuren und Effekte, deren `sources` sie nennen) */
export function cosmeticPool(src: CosmeticSource): { figs: FigureheadCosmeticId[]; fx: ShipEffectId[] } {
  return {
    figs: FIGUREHEAD_IDS.filter((f) => FIGUREHEADS[f].sources.includes(src)),
    fx: SHIP_EFFECT_IDS.filter((e) => SHIP_EFFECTS[e].sources.includes(src)),
  };
}

/**
 * Höchstens ein Gewinn je Ereignis (Wurf `r1` wählt die Art, `r2` das Stück): zuerst fehlende Figur, dann fehlender Effekt, dann eine Gold-Fassung
 * einer besessenen Figur ohne Gold. Bereits Besessenes fällt nie zweimal. `kaiser` gibt den Effekt der Quelle bzw. sonst garantiert Gold.
 */
export function rollCosmetic(src: CosmeticSource, own: ShipCosmeticsSave, r1: number, r2: number): CosmeticGrant | null {
  const ch = COSMETIC_DROP[src];
  const pool = cosmeticPool(src);
  const figs = pool.figs.filter((f) => !own.figs.includes(f));
  const fx = pool.fx.filter((e) => !own.fx.includes(e));
  const gold = own.figs.filter((f) => !own.gold.includes(f));
  const pick = <T>(a: T[]): T => a[Math.min(a.length - 1, Math.floor(r2 * a.length))];
  let u = r1;
  if (figs.length && ch.fig > 0) { if (u < ch.fig) return { kind: 'fig', id: pick(figs) }; u = (u - ch.fig) / Math.max(1e-6, 1 - ch.fig); }
  if (fx.length && ch.fx > 0) { if (u < ch.fx) return { kind: 'fx', id: pick(fx) }; u = (u - ch.fx) / Math.max(1e-6, 1 - ch.fx); }
  if (gold.length && ch.gold > 0 && u < ch.gold) return { kind: 'gold', id: pick(gold) };
  return null;
}

/** Endgame-Meilensteine: erster Kaisersieg → Sturmkrone-Blitze, drei Kaiser → Gekrönter Tod (rückwirkend aus der Zahl der Kaisersiege) */
export const MILESTONE_COSMETICS: readonly { kaiser: number; grant: CosmeticGrant }[] = [
  { kaiser: 1, grant: { kind: 'fx', id: 'storm_lightning' } },
  { kaiser: 3, grant: { kind: 'fig', id: 'crowned_reaper' } },
];
export function milestoneCosmetics(kaiserDefeated: number, own: ShipCosmeticsSave): CosmeticGrant[] {
  return MILESTONE_COSMETICS.filter((m) => kaiserDefeated >= m.kaiser && !owns(own, m.grant)).map((m) => m.grant);
}

export function owns(own: ShipCosmeticsSave, g: CosmeticGrant): boolean {
  return g.kind === 'fig' ? own.figs.includes(g.id) : g.kind === 'gold' ? own.gold.includes(g.id) : own.fx.includes(g.id);
}

/** Gewinn eintragen (true = neu) */
export function grantCosmetic(own: ShipCosmeticsSave, g: CosmeticGrant): boolean {
  if (owns(own, g)) return false;
  if (g.kind === 'fig') own.figs.push(g.id);
  else if (g.kind === 'gold') { if (!own.figs.includes(g.id)) own.figs.push(g.id); own.gold.push(g.id); }
  else own.fx.push(g.id);
  return true;
}

/** Name eines Gewinns für Meldungen */
export function grantName(g: CosmeticGrant): string {
  if (g.kind === 'fx') return `Schiffs-Effekt „${SHIP_EFFECTS[g.id].name}“`;
  return g.kind === 'gold' ? `Galionsfigur „${FIGUREHEADS[g.id].name}“ (Mythic-Gold)` : `Galionsfigur „${FIGUREHEADS[g.id].name}“`;
}

// ------------------------------------------------------------------------------------------------ QA-Schalter

/** `?figurehead=<id>&gold=0|1&effect=<id>` (kombinierbar mit `?ship=&evo=&schaden`); ohne Schalter gilt der Spielstand */
/** Prüf-Schalter der Sitzung (`?figurehead=<id>&gold=0|1&effect=<id>`, gesetzt in main.ts): ersetzt die Kosmetik des eigenen Schiffs, nie den Spielstand */
export const COSMETIC_QA: { look: CosmeticLook | null } = { look: null };

export function cosmeticQuery(search: string): CosmeticLook | null {
  let q: URLSearchParams;
  try { q = new URLSearchParams(search); } catch { return null; }
  if (!q.has('figurehead') && !q.has('effect')) return null;
  const out: CosmeticLook = {};
  const f = q.get('figurehead');
  if (f && f !== 'none' && isFig(f)) { out.fig = f; if (q.get('gold') === '1') out.figGold = true; }
  const e = q.get('effect');
  if (e && e !== 'none' && isFx(e)) out.fx = e;
  return out;
}
