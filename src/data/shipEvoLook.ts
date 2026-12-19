// 4.9.8c-4: Aussehen der fünf Ausbaustufen eines Gold-Master-Schiffs (rein, ohne three.js): Zonenfarben je Rumpf-Stufe, Ausbau-Teile aus Blender
// (`evo_*`-Knoten, tools/blender/gmship_evo.py), Stückpforten und Bugjagd je Kanonen-Stufe, Segeltuch je Segel-Stufe.
// Farben sind lineare Faktoren auf die Trim-Albedo (wie `TINT` in goldMasterModel.ts), Stufe 1 … 5 = Index 0 … 4.

import { GOLD_MASTER, gmBowOf, gmOpenOf } from './shipGoldMaster';

export type Rgb = readonly [number, number, number];

/** Zonenfarben, die mit der Rumpf-Stufe wechseln (Rumpf-Holz selbst kommt aus `tierHullColor`) */
/**
 * 4.9.8c-4 Farbtiefe: `wood` (Reling, Treppen, Masten), `deck` (Planken), `cream` (Baluster) je Stufe. Ursache des kalkigen Außenbilds war
 * vor allem das grau gebleichte Deck (1,35 / 1,30 / 1,22) und neutrales Holz unter der Welt-Entsättigung; ab Stufe 2 warme Teer-/Walnuss-Eiche.
 */
export const GM_STAGE_ZONES: readonly { gold: Rgb; ochre: Rgb; iron: Rgb; copper: Rgb; tar: Rgb; black: Rgb; wood: Rgb; deck: Rgb; cream: Rgb; frieze: { desat: number; k: number } }[] = [
  // 1: rohes, verwittertes Holz – angelaufenes Messing, ausgeblichenes Band, Rost, bewachsene Wasserlinie
  { gold: [1.05, 0.8, 0.42], ochre: [0.92, 0.7, 0.42], iron: [0.42, 0.3, 0.22], copper: [0.42, 0.5, 0.28], tar: [0.3, 0.27, 0.24], black: [0.2, 0.18, 0.16], wood: [0.95, 0.84, 0.7], deck: [1.22, 1.08, 0.9], cream: [2.6, 2.4, 2.0], frieze: { desat: 0.25, k: 0.55 } },
  // 2: sauberes, geteertes Eichenholz – geschwärztes Eisen, gedecktes Band
  { gold: [1.35, 1.0, 0.48], ochre: [1.25, 0.86, 0.36], iron: [0.2, 0.2, 0.21], copper: [1.3, 0.72, 0.44], tar: [0.17, 0.15, 0.13], black: [0.12, 0.11, 0.1], wood: [0.88, 0.62, 0.42], deck: [1.25, 0.96, 0.66], cream: [2.55, 2.1, 1.45], frieze: { desat: 0.55, k: 0.75 } },
  // 3: Walnuss und Teer, kräftiges Kontrastband (Ocker-Gold und die Farbe der Flagge)
  { gold: [2.3, 1.65, 0.62], ochre: [2.25, 1.42, 0.42], iron: [0.26, 0.26, 0.28], copper: [2.0, 1.1, 0.7], tar: [0.16, 0.14, 0.12], black: [0.11, 0.1, 0.09], wood: [0.82, 0.56, 0.36], deck: [1.22, 0.92, 0.62], cream: [2.55, 2.1, 1.45], frieze: { desat: 0.9, k: 1 } },
  // 4: Stahl und Messing – dunkles Messing an Galerie und Pforten
  { gold: [1.85, 1.3, 0.52], ochre: [2.25, 1.42, 0.42], iron: [0.34, 0.35, 0.38], copper: [2.0, 1.1, 0.7], tar: [0.15, 0.13, 0.11], black: [0.1, 0.09, 0.085], wood: [0.82, 0.56, 0.36], deck: [1.22, 0.92, 0.62], cream: [2.55, 2.1, 1.45], frieze: { desat: 0.9, k: 1 } },
  // 5: schwarzes Mahagoni und Gold
  // 4.9.8c-8: Stufe 5 mit dunklem Teak-Deck und schwarzem Teer in den Fugen (Deck 1,15 → 0,8; Teer 0,12 → 0,08)
  { gold: [3.2, 2.4, 0.9], ochre: [2.6, 1.7, 0.5], iron: [0.16, 0.16, 0.18], copper: [2.0, 1.1, 0.7], tar: [0.08, 0.065, 0.055], black: [0.08, 0.07, 0.065], wood: [0.7, 0.44, 0.28], deck: [0.8, 0.54, 0.33], cream: [2.5, 2.0, 1.3], frieze: { desat: 1, k: 1 } },
];

/** Ausbau-Teile (Knoten aus Blender) und ab welcher Rumpf-Stufe (bis zu welcher) sie sichtbar sind */
export const GM_EVO_NODES: Readonly<Record<string, { from: number; to: number }>> = {
  evo_patch: { from: 1, to: 1 },
  evo_frames: { from: 3, to: 5 },
  evo_knees: { from: 3, to: 5 },
  evo_armor: { from: 4, to: 5 },
  evo_gold: { from: 5, to: 5 },
};

export const evoNodeOn = (name: string, hullTier: number): boolean => {
  // 4.9.8c-7: Goldkronen auf den Flaggenknöpfen (`evo_gold_krone<i>` bzw. `…r` auf dem Royal-Pfahl) wie das übrige Gold nur auf Stufe 5
  const d = GM_EVO_NODES[name.startsWith('evo_gold_krone') ? 'evo_gold' : name];
  return !d || (hullTier >= d.from && hullTier <= d.to);
};

/** Farben der Ausbau-Teile je Stufe (überschreiben einzelne Zonen nur in diesem Knoten); `metal`: Holz-Teile als Metall zeichnen */
export function evoNodeLook(name: string, hullTier: number): { zones: Partial<Record<'wood' | 'black' | 'iron' | 'copper' | 'gold', Rgb>>; metal?: boolean } {
  const t = Math.max(1, Math.min(5, Math.round(hullTier)));
  switch (name) {
    // alte, ausgebleichte Flickbretter mit rostigen Klammern
    case 'evo_patch': return { zones: { wood: [0.62, 0.55, 0.47], copper: [0.46, 0.27, 0.16] } };
    // Pfortenrahmen: Stufe 3 dunkles Holz, 4 Messing, 5 Gold
    case 'evo_frames': return t >= 4 ? { zones: { black: t >= 5 ? [3.2, 2.4, 0.9] : [1.85, 1.3, 0.52] }, metal: true } : { zones: { black: [0.16, 0.11, 0.08] } };
    case 'evo_armor': return { zones: { iron: t >= 5 ? [0.13, 0.13, 0.15] : [0.42, 0.44, 0.48] } };
    default: return { zones: {} };
  }
}

/**
 * Stückpforten je Seite (Index in `goldMasterLayout(c).ports`, 0 = achtern … vorn) je Kanonen-Stufe – seit 4.9.8c-5 je Klasse aus dem Bauplan
 * (`GOLD_MASTER[klasse].open`, Stufe 1 immer genau eine offene Pforte je Seite, alle übrigen bleiben vernagelt). Ohne Klasse: Fregatte.
 */
export const GM_OPEN_PORTS: readonly (readonly number[])[] = GOLD_MASTER.fregatte.open;
/** Buggeschütze (Jagdstücke auf der Back) je Kanonen-Stufe, Fregatte (Tabelle 4.9.8c-5: +2 ab Stufe 3) */
export const GM_BOW_GUNS: readonly number[] = GOLD_MASTER.fregatte.bow;

export const gmOpenPorts = (cannonTier: number, klasse = 'fregatte'): readonly number[] => gmOpenOf(klasse, cannonTier);
export const gmBowGuns = (cannonTier: number, klasse = 'fregatte'): number => gmBowOf(klasse, cannonTier);

/**
 * Schaden je Kugel einer Gold-Master-Breitseite: die Gesamtwirkung bleibt die der Balance (`oldBalls` = bisherige Kugelzahl nach
 * `activePorts`), verteilt auf die sichtbar offenen Geschütze. Die Stärke der Salve wächst damit wie bisher mit der Stufe.
 */
export const gmSalvoK = (oldBalls: number, openGuns: number): number => (openGuns > 0 ? oldBalls / openGuns : 0);

/**
 * 4.9.8c-4 Prüf-Schalter in der Adresse: `?evo=4` setzt Rumpf, Segel und Kanonen des eigenen Schiffs auf Stufe 4, `?evo=1,3,5` je Zweig
 * (Rumpf, Segel, Kanonen). Wirkt nur auf das sichtbare und gespielte Schiff dieser Sitzung, nie auf den Spielstand.
 */
export const EVO_QA: { evo: { hullTier: 1 | 2 | 3 | 4 | 5; sailTier: 1 | 2 | 3 | 4 | 5; cannonTier: 1 | 2 | 3 | 4 | 5 } | null } = { evo: null };

/** 4.9.8c-5: Prüf-Schalter `?ship=<klasse>` (Kennung aus SHIP_CLASSES): diese Sitzung fährt die Klasse, der Spielstand behält die eigene */
export const SHIP_QA: { cls: string | null } = { cls: null };
export function readShipParam(search: string, ids: readonly string[]): string | null {
  const m = /[?&]ship=([a-z]+)(?:&|$)/.exec(search);
  return m && ids.includes(m[1]) ? m[1] : null;
}

export function readEvoParam(search: string): typeof EVO_QA.evo {
  const m = /[?&]evo=([1-5](?:,[1-5]){0,2})(?:&|$)/.exec(search);
  if (!m) return null;
  const v = m[1].split(',').map((n) => Number(n) as 1 | 2 | 3 | 4 | 5);
  const [h, s = h, c = s] = v.length === 1 ? [v[0], v[0], v[0]] : v;
  return { hullTier: h, sailTier: s, cannonTier: c };
}
