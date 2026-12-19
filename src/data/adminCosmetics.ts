// 4.9.8c-7 – Admin-Menü „Schiffe & Kosmetik (Admin)“ (Pausenmenü): reine Regeln ohne three.js und DOM.
//
// Kosmetik: Was das Admin-Menü freischaltet, steht GETRENNT vom Verdienten im Spielstand (`progress.adminCosmetics`, Form wie `ship.cosmetics`).
// Besitz für Werft und Auswahl = Vereinigung beider (`effectiveCosmetics`); Beute und Meilensteine rechnen nur mit dem Verdienten (`ship.cosmetics`),
// darum entfernt „Admin-Freischaltungen zurücksetzen“ genau die Admin-Gaben – alles Verdiente (auch während der Admin-Freischaltung verdient) bleibt.
// Ohne Admin-Menü ändert sich nichts: das Feld fehlt.
//
// Schiffe: Klasse und Ausbaustufen des Admin-Menüs gelten für die laufende Sitzung (wie die Prüf-Schalter `?ship=`/`?evo=`) und landen nie im Stand.
import { FIGUREHEAD_IDS, SHIP_EFFECT_IDS, cleanCosmetics, emptyCosmetics, type CosmeticLook, type FigureheadCosmeticId, type ShipCosmeticsSave, type ShipEffectId } from './shipCosmetics';
import { BRANCH_FIELD, EVO_BRANCHES, clampEvo, evolutionOfTier, type EvoBranch, type ShipEvolution } from './shipEvolution';
import { SHIP_CLASSES } from './ships';

/** Alle Endgame-Kosmetik: 7 Galionsfiguren (Basis und Mythic-Gold) und 5 Schiffs-Effekte */
export const allCosmetics = (): ShipCosmeticsSave => ({ figs: [...FIGUREHEAD_IDS], gold: [...FIGUREHEAD_IDS], fx: [...SHIP_EFFECT_IDS] });

/** Admin-Freischaltungen säubern; `undefined` = keine (leer oder fremd) */
export function cleanAdminCosmetics(raw: unknown): ShipCosmeticsSave | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const c = cleanCosmetics(raw);
  return c.figs.length || c.gold.length || c.fx.length ? c : undefined;
}

/** Besitz für Werft und Auswahl: Verdientes ∪ Admin-Freischaltungen (Gold nur zu einer besessenen Figur) */
export function effectiveCosmetics(earned: ShipCosmeticsSave | undefined, admin: ShipCosmeticsSave | undefined): ShipCosmeticsSave {
  const e = earned ?? emptyCosmetics();
  if (!admin) return { figs: [...e.figs], gold: [...e.gold], fx: [...e.fx] };
  const figs: FigureheadCosmeticId[] = FIGUREHEAD_IDS.filter((f) => e.figs.includes(f) || admin.figs.includes(f));
  const gold: FigureheadCosmeticId[] = FIGUREHEAD_IDS.filter((f) => figs.includes(f) && (e.gold.includes(f) || admin.gold.includes(f)));
  const fx: ShipEffectId[] = SHIP_EFFECT_IDS.filter((x) => e.fx.includes(x) || admin.fx.includes(x));
  return { figs, gold, fx };
}

/** „Alles freischalten“: die Admin-Gaben umfassen alles (das Verdiente bleibt unberührt in `ship.cosmetics`) */
export function adminGrantAll(): ShipCosmeticsSave { return allCosmetics(); }

/** Nur die Stücke, die allein durch das Admin-Menü besessen werden (für Anzeigen: was ein Zurücksetzen wegnimmt) */
export function adminOnly(earned: ShipCosmeticsSave | undefined, admin: ShipCosmeticsSave | undefined): ShipCosmeticsSave {
  const e = earned ?? emptyCosmetics();
  if (!admin) return emptyCosmetics();
  return {
    figs: admin.figs.filter((f) => !e.figs.includes(f)),
    gold: admin.gold.filter((f) => !e.gold.includes(f)),
    fx: admin.fx.filter((x) => !e.fx.includes(x)),
  };
}

/**
 * Auswahl nach dem Zurücksetzen: was nur über das Admin-Menü besessen war, wird abgelegt (Figur, Gold-Fassung, Effekt), Verdientes bleibt gewählt.
 * Gibt eine neue Auswahl zurück, `look` bleibt unverändert.
 */
export function lookAfterAdminReset<T extends CosmeticLook>(look: T, earned: ShipCosmeticsSave | undefined): T {
  const out = { ...look };
  cleanCosmetics(earned ?? emptyCosmetics(), out);
  return out;
}

// ------------------------------------------------------------------------------------------------ Schiffe

/** Schnellwahl der Ausbaustufen: 1/1/1 … 5/5/5 */
export const ADMIN_EVO_PRESETS: readonly { label: string; evo: ShipEvolution }[] = [1, 2, 3, 4, 5].map((t) => ({ label: `${t}/${t}/${t}`, evo: evolutionOfTier(t) }));

/** Ein Zweig (Rumpf, Segel, Kanonen) auf Stufe `tier` (1 … 5), die anderen bleiben */
export function withBranch(evo: ShipEvolution, branch: EvoBranch, tier: number): ShipEvolution {
  return { ...evo, [BRANCH_FIELD[branch]]: clampEvo(tier, evo[BRANCH_FIELD[branch]]) };
}

/** Kurzform „R/S/K“ einer Ausbaustufe (Rumpf/Segel/Kanonen) */
export const evoLabel = (e: ShipEvolution): string => EVO_BRANCHES.map((b) => e[BRANCH_FIELD[b]]).join('/');

/** Die sieben Schiffsklassen des Admin-Menüs (Index = Klasse im Spielstand): Schaluppe … Leviathan */
// 4.9.8c-8: jede Klasse genau einmal (nach Kennung entdoppelt, erste Stelle zählt) und höchstens sieben Einträge
export const ADMIN_SHIP_CLASSES: readonly { tier: number; id: string; name: string }[] = SHIP_CLASSES
  .map((c, tier) => ({ tier, id: c.id, name: c.n }))
  .filter((k, i, all) => all.findIndex((o) => o.id === k.id || o.name === k.name) === i)
  .slice(0, 7);

/** Zeit (Spielstunden 0 … 24) der Knöpfe „Tag“ und „Nacht“ */
export const ADMIN_TIME = { tag: 12, nacht: 0 } as const;
/** „24-h-Orkan“: so viele Spielstunden hält der Orkan, danach klart es auf */
export const ADMIN_ORKAN_HOURS = 24;
