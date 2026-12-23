// 6.0 – EINE Drop-Tabelle der Socket-Ausrüstung für alle Quellen: Groß-Raids, kleine Überfälle, Enterungen, Schatztruhen, Kaper-Münzen-Kontor und
// Tiefsee-Expeditionen. Rein (der Zufall wird übergeben); Raids und Flotte reichen nur ihre Güten herein (`grantByRarities`), das Spiel schreibt gut.
import type { CrewRarity } from '../crew/crewTypes';
import { SOCKET_PIECES, type SocketDropSource, type SocketPiece } from './catalog';

const ORDER: readonly CrewRarity[] = ['gewoehnlich', 'selten', 'episch', 'legendaer', 'mythisch'];
const rank = (r: CrewRarity) => ORDER.indexOf(r);

export interface DropRow {
  label: string;
  /** Chance je Ereignis (Quellen, die ihre Güte selbst würfeln, rufen direkt `pickSocketPiece`) */
  chance: number;
  /** Güte-Gewichte */
  odds: Readonly<Record<Exclude<CrewRarity, 'gewoehnlich'>, number>>;
}

/** Die Tabelle: Quelle → Chance und Güten. Welches Stück fällt, steuert `SocketPiece.from` (Stücke mit dieser Quelle dreifach gewichtet). */
export const SOCKET_DROPS: Readonly<Record<SocketDropSource, DropRow>> = {
  raidboss: { label: 'Raid-Endboss', chance: 0.45, odds: { selten: 0, episch: 0.42, legendaer: 0.44, mythisch: 0.14 } },
  raid: { label: 'Kleiner Überfall', chance: 0.18, odds: { selten: 0.4, episch: 0.5, legendaer: 0.1, mythisch: 0 } },
  entern: { label: 'Geentertes Schiff', chance: 0.07, odds: { selten: 0.55, episch: 0.36, legendaer: 0.09, mythisch: 0 } },
  truhe: { label: 'Schatztruhe', chance: 0.16, odds: { selten: 0.6, episch: 0.36, legendaer: 0.04, mythisch: 0 } },
  tiefsee: { label: 'Tiefsee-Expedition', chance: 0.25, odds: { selten: 0.3, episch: 0.45, legendaer: 0.2, mythisch: 0.05 } },
  kontor: { label: 'Kaper-Münzen-Kontor', chance: 1, odds: { selten: 0.45, episch: 0.4, legendaer: 0.15, mythisch: 0 } },
};

/** Gold statt eines Stücks, wenn in dieser Güte schon alles gefunden ist */
export const SOCKET_SPARE_GOLD: Readonly<Record<CrewRarity, number>> = { gewoehnlich: 200, selten: 600, episch: 1500, legendaer: 4000, mythisch: 9000 };
/** Preise im Kaper-Münzen-Kontor */
export const SOCKET_COINS: Readonly<Record<CrewRarity, number>> = { gewoehnlich: 90, selten: 180, episch: 360, legendaer: 760, mythisch: 1500 };

/** Güte einer Quelle würfeln (u in [0, 1)) */
export function rollSocketRarity(src: SocketDropSource, u: number): CrewRarity {
  const o = SOCKET_DROPS[src].odds;
  let a = 0;
  for (const r of ['selten', 'episch', 'legendaer', 'mythisch'] as const) { a += o[r]; if (u < a) return r; }
  return 'episch';
}

/**
 * Ein noch nicht gefundenes Stück dieser Güte (Stücke, die zur Quelle gehören, dreifach gewichtet). Ist die Güte leer gesammelt, geht es zur
 * nächstniedrigeren, danach zur nächsthöheren – Mythisches fällt nie aus einer niedrigeren Güte heraus. null = alles Passende gefunden.
 */
export function pickSocketPiece(src: SocketDropSource, rarity: CrewRarity, owned: readonly string[], rnd: () => number): SocketPiece | null {
  const want = Math.max(1, rank(rarity));
  const steps = [want];
  for (let i = want - 1; i >= 1; i--) steps.push(i);
  if (want < 3) for (let i = want + 1; i <= 3; i++) steps.push(i);
  for (const st of steps) {
    const pool = SOCKET_PIECES.filter((p) => rank(p.rarity) === st && !owned.includes(p.id));
    if (!pool.length) continue;
    const w = pool.map((p) => (p.from.includes(src) ? 3 : 1));
    let u = rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) { u -= w[i]; if (u < 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  return null;
}

/** Wurf eines Ereignisses: Chance, Güte, Stück (null = nichts gefallen oder alles gefunden) */
export function rollSocketDrop(src: SocketDropSource, owned: readonly string[], rnd: () => number, chanceK = 1): SocketPiece | null {
  if (rnd() >= SOCKET_DROPS[src].chance * chanceK) return null;
  return pickSocketPiece(src, rollSocketRarity(src, rnd()), owned, rnd);
}

/** Fertige Güten einer Beute (Raids, Expeditionen) in Stücke auflösen: gefundene Stücke und Gold für schon Vollständiges */
export function resolveSocketRarities(src: SocketDropSource, rarities: readonly string[], owned: readonly string[], rnd: () => number): { pieces: SocketPiece[]; gold: number } {
  const have = [...owned], pieces: SocketPiece[] = [];
  let gold = 0;
  for (const r0 of rarities) {
    const r = (ORDER as readonly string[]).includes(r0) ? (r0 as CrewRarity) : 'selten';
    const p = pickSocketPiece(src, r, have, rnd);
    if (p) { pieces.push(p); have.push(p.id); } else gold += SOCKET_SPARE_GOLD[r];
  }
  return { pieces, gold };
}

/** Kleiner deterministischer Zufall (Angebot des Tages: überall gleich, kein Neuladen lohnt sich) */
function mix(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface SocketOffer { piece: SocketPiece; coins: number }
/** Auslage des Kaper-Münzen-Kontors: drei Stücke je Spieltag (nur noch nicht gefundene; Mythisches nie im Laden) */
export function socketOffers(day: number, owned: readonly string[]): SocketOffer[] {
  const rnd = mix(Math.floor(day) * 7919 + 17);
  const list = SOCKET_PIECES.filter((p) => p.rarity !== 'mythisch').map((p) => ({ p, k: rnd() * (p.from.includes('kontor') ? 1 : 2.4) })).sort((a, b) => a.k - b.k).map((x) => x.p);
  return list.slice(0, 6).filter((p) => !owned.includes(p.id)).slice(0, 3).map((piece) => ({ piece, coins: SOCKET_COINS[piece.rarity] }));
}

/** Satz zur Herkunft eines Stücks (Kleiderschrank, Kompendium) */
export const sourceText = (p: SocketPiece): string => p.from.map((s) => SOCKET_DROPS[s].label).join('\u00a0· ');
