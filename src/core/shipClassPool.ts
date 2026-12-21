// 4.9.8c-1: Schiffs-Modelle auf Abruf, je Klasse ein Eintrag `ship:<klasse>` im AssetStreamingPool.
//
// Regeln (Vorbereitung für die Blender-Schiffe ab Etappe 2; der Hafenstart lädt nichts davon, 0 B zusätzlich):
//  - höchstens `SHIP_POOL.maxClasses` (3) Klassen gleichzeitig geladen; die vierte verdrängt die am längsten unbenutzte Klasse (LRU) und
//    entsorgt sie vollständig (`dispose`: Geometrien, Materialien, Texturen);
//  - je Klasse ein Speicher-Deckel nach Grafikstufe (Kino Ultra 420 MB mit 4K-Spielerschiff, Hoch 120 MB, Mobil 110 MB; 4.9.8c-4: dazu die 14
//    Hero-Props der Ausstattung, Ultra rund 105 MB, Hoch/Mobil rund 46 MB): ein Modell darüber
//    wird nicht behalten, sondern sofort entsorgt und abgelehnt (`ShipBudgetError`) – der Aufrufer fällt auf den prozeduralen Rumpf zurück;
//  - Klassen, die gerade sichtbar sind, hält `hold`/`release` (nie verdrängen, solange ein Schiff dieser Klasse in der Szene steht).
//  - 4.9.8c-5: Trim-Texturen, Materialien und Hero-Props teilen alle Klassen über den Kit (`ship:kit:<stufe>`, goldMasterModel.ts); der Deckel
//    gilt für Klasse + Kit (`budget`), gezählt im Pool wird nur der eigene Teil (`bytes`). Kino Ultra 335 MB, Hoch 115 MB, Mobil 110 MB (4.9.8c-8).
// Rein (ohne three.js): die Entsorgung übergibt der Aufrufer.
import type { AssetStreamingPool } from './assetStreamingPool';
import type { QualityTier } from '../data/qualityTiers';

export const SHIP_POOL = {
  maxClasses: 3,
  /** Speicher-Deckel je Klasse in MB (Grafik- plus Arbeitsspeicher des Modells) */
  capMb: { ultra: 335, high: 115, mobile: 110 } as Record<QualityTier, number>,
} as const;

export const shipPoolKey = (klasse: string) => `ship:${klasse}`;

export class ShipBudgetError extends Error {
  readonly klasse: string;
  readonly bytes: number;
  readonly cap: number;
  constructor(klasse: string, bytes: number, cap: number) {
    super(`Schiffsmodell ${klasse}: ${(bytes / 1048576).toFixed(1)} MB über dem Deckel von ${(cap / 1048576).toFixed(0)} MB`);
    this.klasse = klasse; this.bytes = bytes; this.cap = cap;
  }
}

export interface ShipLoad<T> {
  load: () => Promise<T>;
  bytes: (v: T) => number;
  /** Größe für den Deckel (Standard `bytes`; Gold-Master: Klasse + geteilter Kit) */
  budget?: (v: T) => number;
  dispose: (v: T) => void;
}

export class ShipClassPool {
  /** geladene bzw. ladende Klassen, zuletzt benutzte hinten */
  private order: string[] = [];
  private holds = new Map<string, number>();
  readonly stats = { loads: 0, evictions: 0, rejected: 0 };
  readonly pool: AssetStreamingPool;
  capBytes: number;
  readonly maxClasses: number;

  constructor(pool: AssetStreamingPool, tier: QualityTier, maxClasses: number = SHIP_POOL.maxClasses) {
    this.pool = pool;
    this.capBytes = SHIP_POOL.capMb[tier] * 1048576;
    this.maxClasses = maxClasses;
  }

  setTier(tier: QualityTier) { this.capBytes = SHIP_POOL.capMb[tier] * 1048576; }

  /** Geladene Klassen (älteste zuerst) */
  loaded(): string[] { return this.order.slice(); }

  /** Modell einer Klasse holen; lädt bei Bedarf und verdrängt dafür die am längsten unbenutzte, nicht gehaltene Klasse */
  get<T>(klasse: string, src: ShipLoad<T>): Promise<T> {
    const key = shipPoolKey(klasse);
    const at = this.order.indexOf(klasse);
    if (at >= 0) { this.order.splice(at, 1); this.order.push(klasse); }
    else {
      while (this.order.length >= this.maxClasses) {
        // 4.9.8c-8: nie eine Klasse verdrängen, die noch lädt (sonst kam ein schon entsorgtes Modell beim Anforderer an)
        const victim = this.order.find((k) => !(this.holds.get(k) ?? 0) && this.pool.has(shipPoolKey(k)));
        if (!victim) break;
        this.drop(victim);
      }
      this.order.push(klasse);
      this.stats.loads++;
    }
    const cap = this.capBytes;
    return this.pool.get(key, () => src.load().then((v) => {
      const b = (src.budget ?? src.bytes)(v);
      if (b > cap) {
        try { src.dispose(v); } catch { /* Entsorgung darf nie werfen */ }
        throw new ShipBudgetError(klasse, b, cap);
      }
      return v;
    }), { scope: key, bytes: src.bytes, dispose: src.dispose }).catch((e: unknown) => {
      if (e instanceof ShipBudgetError) this.stats.rejected++;
      const i = this.order.indexOf(klasse);
      if (i >= 0 && !this.pool.has(key)) this.order.splice(i, 1);
      throw e;
    });
  }

  /** Klasse ist in der Szene sichtbar: nicht verdrängen */
  hold(klasse: string) { this.holds.set(klasse, (this.holds.get(klasse) ?? 0) + 1); }
  release(klasse: string) {
    const n = (this.holds.get(klasse) ?? 0) - 1;
    if (n > 0) this.holds.set(klasse, n); else this.holds.delete(klasse);
  }

  /** 4.9.8c-13: Zahl der Schiffe, die das Modell dieser Klasse gerade in der Szene halten */
  holdCount(klasse: string): number { return this.holds.get(klasse) ?? 0; }

  /** Klasse sofort entsorgen */
  drop(klasse: string): boolean {
    const i = this.order.indexOf(klasse);
    if (i >= 0) this.order.splice(i, 1);
    this.holds.delete(klasse);
    const gone = this.pool.leaveScope(shipPoolKey(klasse)) > 0 || this.pool.evict(shipPoolKey(klasse));
    if (gone) this.stats.evictions++;
    return gone;
  }

  /** Alles entsorgen (Szenenwechsel, Tests) */
  clear() { for (const k of this.order.slice()) this.drop(k); }
}
