// 4.9.8c-6b: Endgame-Kosmetik fremder SPIELER-Schiffe (geteilte Welt) – eigenes, kleines Budget neben dem Schiffs-Pool des eigenen Schiffs.
//
// Mitspieler-Schiffe (`EnemyShip.peer.mmo`) zeigen ihre ausgerüstete Galionsfigur und ihren Effekt-Typ, immer in der Hoch-Fassung (1K-WebP) und
// unter eigenem Schlüssel (`<id>~m`, gezählt in `ShipPropSet.peerBytes`, Pool-Bereich `ship:mmo`). KI-Schiffe bekommen nie Kosmetik (die
// Endgame-Beute bleibt Spielern vorbehalten). Rein: keine Szene, kein Laden – die Welt (`MmoLive`) fragt den Plan und baut Schiffe neu, deren
// Zuteilung sich ändert; was kein Schiff mehr hält, entsorgt der Prop-Satz sofort (Safe-Dispose beim Verlassen).
import { CARRIER_PROP_IDS, figPropId, type CosmeticLook, type FigureheadCosmeticId, type ShipEffectId } from '../../data/shipCosmetics';
import { lookCosmetics } from './cosmeticFit';
import { propBytesOf } from './shipProps';

const MB = 1048576;

export const PEER_COSMETICS = {
  /** höchstens so viele fremde Spieler-Schiffe zeigen Kosmetik zugleich */
  maxShips: 4,
  /** Deckel aller Mitspieler-Modelle zusammen (Texturen samt Mip-Stufen plus Geometrie, wie `PROP_BYTES` misst) */
  capBytes: 25 * MB,
  /** Neuplanung je … s (Abstände ändern sich langsam; jeder Wechsel baut ein Schiff neu) */
  replanS: 1,
  /** LRU-Halten: ein Schiff, das schon Kosmetik trägt, zählt beim Ordnen mit diesem Anteil seines Abstands (kein Hin und Her bei gleichen Abständen) */
  keepK: 0.6,
  /** weiter weg bekommt kein Schiff Kosmetik (m; die Figur ist dort ohnehin nur ein paar Pixel groß) */
  maxDist: 900,
} as const;

/** Wunsch eines Mitspieler-Schiffs (Abstand zur Kamera bzw. zum eigenen Schiff) */
export interface PeerCosRequest { id: string; dist: number; look: CosmeticLook; held: boolean }
/** Zuteilung: was das Schiff zeigen darf (Figur, Gold-Fassung, Effekt samt seinen drei Trägern) */
export interface PeerCosGrant { fig: FigureheadCosmeticId | null; gold: boolean; fx: ShipEffectId | null }
export interface PeerCosPlan {
  grants: Map<string, PeerCosGrant>;
  /** Summe der zugeteilten Modelle (jedes einmal, auch wenn es mehrere Schiffe zeigen) */
  bytes: number;
  ships: number;
  /** zugeteilte Modelle (Prop-Kennungen ohne Zusatz) */
  models: string[];
}

export const NO_PEER_GRANT: Readonly<PeerCosGrant> = Object.freeze({ fig: null, gold: false, fx: null });
/** Schlüssel einer Zuteilung (Änderung erkennen; '||' = keine Kosmetik) */
export const peerGrantKey = (g: PeerCosGrant | null | undefined) => (g && (g.fig || g.fx) ? `${g.fig ?? ''}|${g.gold ? 1 : 0}|${g.fx ?? ''}` : '||');
/** Aussehen-Teil einer Zuteilung (für `ShipLook`) */
export function grantLook(g: PeerCosGrant | null | undefined): CosmeticLook {
  const out: CosmeticLook = {};
  if (g?.fig) { out.fig = g.fig; if (g.gold) out.figGold = true; }
  if (g?.fx) out.fx = g.fx;
  return out;
}

/**
 * Zuteilung nach Nähe (LRU-Halten über `keepK`): je Schiff erst Figur + Effekt, sonst nur die Figur, sonst nur der Effekt, sonst nichts; jedes
 * Modell zählt einmal (zwei Freunde mit derselben Figur kosten eine), die drei Effekt-Träger sind für alle Effekte dieselben. Nie über
 * `maxShips` Schiffe oder `capBytes`.
 */
export function planPeerCosmetics(reqs: readonly PeerCosRequest[], bytesOf: (id: string) => number = (id) => propBytesOf(id, false)): PeerCosPlan {
  const C = PEER_COSMETICS;
  const plan: PeerCosPlan = { grants: new Map(), bytes: 0, ships: 0, models: [] };
  const order = reqs
    .filter((r) => r.dist <= C.maxDist)
    .map((r) => ({ r, sel: lookCosmetics(r.look), d: r.held ? r.dist * C.keepK : r.dist }))
    .filter((o) => o.sel.fig || o.sel.fx)
    .sort((a, b) => a.d - b.d || (a.r.id < b.r.id ? -1 : a.r.id > b.r.id ? 1 : 0));
  const have = new Set<string>();
  const extra = (ids: readonly string[]) => { let b = 0; for (const id of ids) if (!have.has(id)) b += bytesOf(id); return b; };
  for (const o of order) {
    if (plan.ships >= C.maxShips) break;
    const figIds = o.sel.fig ? [figPropId(o.sel.fig, o.sel.gold)] : [];
    const fxIds: readonly string[] = o.sel.fx ? CARRIER_PROP_IDS : [];
    const tries: [string[], boolean, boolean][] = [];
    if (figIds.length && fxIds.length) tries.push([[...figIds, ...fxIds], true, true]);
    if (figIds.length) tries.push([figIds, true, false]);
    if (fxIds.length) tries.push([[...fxIds], false, true]);
    for (const [ids, fig, fx] of tries) {
      const b = extra(ids);
      if (plan.bytes + b > C.capBytes) continue;
      plan.bytes += b;
      for (const id of ids) if (!have.has(id)) { have.add(id); plan.models.push(id); }
      plan.grants.set(o.r.id, { fig: fig ? o.sel.fig : null, gold: fig && o.sel.gold, fx: fx ? o.sel.fx : null });
      plan.ships++;
      break;
    }
  }
  return plan;
}
