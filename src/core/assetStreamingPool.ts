// 4.93A-Fix – AssetStreamingPool: zentrales Laden auf Abruf mit LRU-Cache und sauberem `dispose()`.
//
// Jede Datei, die nicht zum Hauptmenü gehört (Kino-Effekt-Netze, Raid-Boss-Modelle, Bühnen-Teile), lädt über `get(key, load, opts)`:
//  - gleichzeitige Anfragen teilen sich EIN Laden (in-flight), spätere sind Treffer;
//  - jeder Eintrag gehört einem oder mehreren Bereichen (`scope`: 'core', 'vfx', 'raid', 'preview', 'class:<id>', 'scene:<id>' …);
//  - `leaveScope(scope)` gibt den Bereich frei: Einträge, die keinem anderen Bereich mehr gehören und nicht festgehalten sind (`pin`),
//    werden sofort entsorgt (`dispose`: Geometrien, Texturen, Puffer) – beim Klassen- oder Szenenwechsel bleibt nichts liegen;
//  - über dem Speicher-Budget (`budgetBytes`, Handy kleiner) verdrängt `trim` die am längsten unbenutzten freien Einträge (LRU).
// Rein (ohne DOM und ohne three.js-Abhängigkeit im Ablauf; die Entsorgung übergibt der Aufrufer) – getestet in tests/.

export interface PoolOpts<T> {
  /** Bereich des Eintrags (Standard 'core') */
  scope?: string;
  /** nie verdrängen (Startmodelle, gebackene Netze, die Figuren dauerhaft nutzen) */
  pin?: boolean;
  /** geschätzte Größe in Bytes (für das Budget) */
  bytes?: (v: T) => number;
  /** Entsorgung beim Verdrängen bzw. Freigeben */
  dispose?: (v: T) => void;
}

interface Entry {
  key: string;
  value: unknown;
  ready: boolean;
  promise: Promise<unknown>;
  bytes: number;
  scopes: Set<string>;
  pinned: boolean;
  lastUse: number;
  dispose: ((v: unknown) => void) | null;
}

export interface AssetPoolStats {
  hits: number; misses: number; inflightHits: number; loads: number; failed: number; evictions: number; disposed: number;
  bytes: number; peakBytes: number; entries: number; loadMs: number;
}

export class AssetStreamingPool {
  private readonly entries = new Map<string, Entry>();
  private clock = 0;
  readonly stats: AssetPoolStats = { hits: 0, misses: 0, inflightHits: 0, loads: 0, failed: 0, evictions: 0, disposed: 0, bytes: 0, peakBytes: 0, entries: 0, loadMs: 0 };
  /** Zeitquelle (ms; Tests setzen eine feste) */
  now: () => number = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  constructor(public budgetBytes: number) {}

  /** Eintrag laden bzw. aus dem Cache holen; der Bereich wird ergänzt, `pin` gilt dauerhaft */
  get<T>(key: string, load: () => Promise<T>, opts: PoolOpts<T> = {}): Promise<T> {
    const scope = opts.scope ?? 'core';
    const hit = this.entries.get(key);
    if (hit) {
      hit.scopes.add(scope);
      if (opts.pin) hit.pinned = true;
      hit.lastUse = ++this.clock;
      if (hit.ready) this.stats.hits++; else this.stats.inflightHits++;
      return hit.promise as Promise<T>;
    }
    this.stats.misses++;
    const t0 = this.now();
    const e: Entry = { key, value: null, ready: false, promise: Promise.resolve(), bytes: 0, scopes: new Set([scope]), pinned: !!opts.pin, lastUse: ++this.clock, dispose: (opts.dispose as ((v: unknown) => void) | undefined) ?? null };
    e.promise = load().then((v) => {
      // zwischendurch freigegeben (Bereich verlassen): gleich entsorgen, der Aufrufer bekommt den Wert trotzdem
      e.value = v; e.ready = true;
      e.bytes = Math.max(0, opts.bytes ? opts.bytes(v) : 0);
      this.stats.loads++;
      this.stats.loadMs += this.now() - t0;
      if (this.entries.get(key) === e) {
        this.stats.bytes += e.bytes;
        if (this.stats.bytes > this.stats.peakBytes) this.stats.peakBytes = this.stats.bytes;
        this.trim();
      }
      return v;
    }, (err) => {
      this.stats.failed++;
      if (this.entries.get(key) === e) { this.entries.delete(key); this.stats.entries = this.entries.size; }
      throw err;
    });
    this.entries.set(key, e);
    this.stats.entries = this.entries.size;
    return e.promise as Promise<T>;
  }

  /** Geladener Wert (null = nicht geladen oder noch unterwegs) – zählt als Benutzung */
  peek<T>(key: string): T | null {
    const e = this.entries.get(key);
    if (!e || !e.ready) return null;
    e.lastUse = ++this.clock;
    return e.value as T;
  }

  has(key: string): boolean { const e = this.entries.get(key); return !!e && e.ready; }
  /** Bereiche eines Eintrags (Prüfungen) */
  scopesOf(key: string): string[] { const e = this.entries.get(key); return e ? [...e.scopes] : []; }

  /** 4.9.8c-6: Größe eines geladenen Eintrags nachführen (der Schiffs-Kit wächst und schrumpft mit seinen Props auf Abruf) */
  resize(key: string, bytes: number) {
    const e = this.entries.get(key);
    if (!e || !e.ready) return;
    const b = Math.max(0, Math.round(bytes));
    this.stats.bytes += b - e.bytes;
    e.bytes = b;
    if (this.stats.bytes > this.stats.peakBytes) this.stats.peakBytes = this.stats.bytes;
  }

  /** Eintrag festhalten bzw. lösen */
  pin(key: string, on = true) { const e = this.entries.get(key); if (e) e.pinned = on; if (!on) this.trim(); }

  /**
   * Bereich verlassen (Klassen-, Szenen- oder Bühnenwechsel): der Bereich fällt von allen Einträgen ab; was dann keinem Bereich mehr gehört
   * und nicht festgehalten ist, wird sofort entsorgt. Gibt die Zahl der entsorgten Einträge zurück.
   */
  leaveScope(scope: string): number {
    let n = 0;
    for (const e of [...this.entries.values()]) {
      if (!e.scopes.delete(scope)) continue;
      if (e.scopes.size === 0 && !e.pinned) { this.drop(e); n++; }
    }
    return n;
  }

  /** Über dem Budget: am längsten unbenutzte freie Einträge (ohne Bereich bzw. nur im Bereich 'lru') verdrängen */
  trim(): number {
    let n = 0;
    while (this.stats.bytes > this.budgetBytes) {
      let victim: Entry | null = null;
      for (const e of this.entries.values()) {
        if (!e.ready || e.pinned) continue;
        if (e.scopes.size > 1 || (e.scopes.size === 1 && !e.scopes.has('lru'))) continue;
        if (!victim || e.lastUse < victim.lastUse) victim = e;
      }
      if (!victim) break;
      this.drop(victim);
      this.stats.evictions++;
      n++;
    }
    return n;
  }

  /** Eintrag sofort entsorgen (egal in welchem Bereich) */
  evict(key: string): boolean {
    const e = this.entries.get(key);
    if (!e) return false;
    this.drop(e);
    this.stats.evictions++;
    return true;
  }

  private drop(e: Entry) {
    this.entries.delete(e.key);
    this.stats.entries = this.entries.size;
    if (e.ready) {
      this.stats.bytes -= e.bytes;
      if (e.dispose && e.value !== null) { try { e.dispose(e.value); } catch { /* Entsorgung darf das Spiel nie anhalten */ } this.stats.disposed++; }
    } else {
      // noch unterwegs: nach dem Laden entsorgen (der Eintrag steht schon nicht mehr im Cache)
      const d = e.dispose;
      void e.promise.then((v) => { if (d) { try { d(v); } catch { /* ebenso */ } this.stats.disposed++; } }, () => {});
    }
  }

  /** Alles entsorgen (Seitenwechsel, Tests) */
  clear() { for (const e of [...this.entries.values()]) this.drop(e); }

  /** Bytes je Bereich (Prüfungen, Speicheranzeige) */
  bytesByScope(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of this.entries.values()) for (const s of e.scopes) out[s] = (out[s] ?? 0) + e.bytes;
    return out;
  }
}

/** Speicher-Budget des Pools: Handys kleiner (gesamter Prozess bleibt unter 900 MB), PCs größer */
export const ASSET_BUDGET = { mobile: 96 * 1024 * 1024, desktop: 384 * 1024 * 1024 } as const;
/** Obergrenze des Arbeitsspeichers des Spiels (JS-Halde + geschätzter Grafikspeicher der Pools), gemessen in den Prüfungen */
export const RAM_LIMIT_MB = 900;

export const isMobile = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

/** Der eine Pool des Spiels */
export const assetPool = new AssetStreamingPool(isMobile() ? ASSET_BUDGET.mobile : ASSET_BUDGET.desktop);

/** Bytes einer Geometrie (Attribute + Index) bzw. mehrerer */
export function geometryBytes(g: { attributes: Record<string, { array: { byteLength: number } }>; index: { array: { byteLength: number } } | null }): number {
  let b = 0;
  for (const k in g.attributes) b += g.attributes[k].array.byteLength;
  if (g.index) b += g.index.array.byteLength;
  return b;
}
